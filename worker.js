// BodyWorks admin: the cashier's POS and the owner's dashboard, on one small JSON API backed by D1.
// Login is Cloudflare Access (One-time PIN) in front of admin.bodyworkscebu.com; the API also checks the Access token itself.
// Access proves the email; the "users" collection decides the role:
//   owner   - everything: dashboard, money totals, commissions, expenses, setup.
//   cashier - only the POS: record a sale, see and void today's sales. Never commissions, expenses, history or other days.
// The first person to sign in when no owner exists becomes the owner. Anyone else asks; the owner approves them as cashier.

// Owner-only collections, read and written as-is by the owner
const OWNER_COLS = new Set(["services", "therapists", "gifts", "expenses", "history"]);
const PAYS = ["cash", "gcash", "card", "gift"];

// Same Access check as horizons-dashboard: data stays closed even if the Access app is ever misconfigured.
let keys = [], keysAt = 0;
async function verifyAccess(req, env) {
  const token = req.headers.get("cf-access-jwt-assertion");
  if (!token || !env.ACCESS_TEAM || !env.ACCESS_AUD) return null;
  const [h, p, sig] = token.split(".");
  const dec = s => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), c => c.charCodeAt(0));
  try {
    const header = JSON.parse(new TextDecoder().decode(dec(h))), claims = JSON.parse(new TextDecoder().decode(dec(p)));
    if (Date.now() - keysAt > 3600e3 || (!keys.some(k => k.kid === header.kid) && Date.now() - keysAt > 60e3)) {
      keys = (await (await fetch(`https://${env.ACCESS_TEAM}.cloudflareaccess.com/cdn-cgi/access/certs`)).json()).keys; keysAt = Date.now();
    }
    const jwk = keys.find(k => k.kid === header.kid);
    if (!jwk) return null;
    const key = await crypto.subtle.importKey("jwk", jwk, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
    const ok = await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, dec(sig), new TextEncoder().encode(h + "." + p));
    const aud = [].concat(claims.aud);
    return ok && aud.includes(env.ACCESS_AUD) && claims.exp * 1000 > Date.now() && typeof claims.email === "string" ? claims : null;
  } catch { return null; }
}

const json = (data, status = 200) => Response.json(data, { status });
const ok = () => new Response(null, { status: 204 });
const fail = (msg, status) => new Response(msg, { status });
const all = async (env, col) => (await env.DB.prepare("SELECT id, data FROM docs WHERE col = ?").bind(col).all()).results.map(r => ({ id: r.id, ...JSON.parse(r.data) }));
const byDay = async (env, col, from, to) => (await env.DB.prepare("SELECT id, data FROM docs WHERE col = ? AND json_extract(data, '$.day') BETWEEN ? AND ?").bind(col, from, to).all()).results.map(r => ({ id: r.id, ...JSON.parse(r.data) }));
const get = async (env, col, id) => { const r = await env.DB.prepare("SELECT data FROM docs WHERE col = ? AND id = ?").bind(col, id).first(); return r ? JSON.parse(r.data) : null; };
const put = (env, col, id, data) => env.DB.prepare("INSERT INTO docs (col, id, data) VALUES (?, ?, ?) ON CONFLICT (col, id) DO UPDATE SET data = excluded.data").bind(col, id, JSON.stringify({ ...data, id: undefined })).run();
const del = (env, col, id) => env.DB.prepare("DELETE FROM docs WHERE col = ? AND id = ?").bind(col, id).run();
const userId = async email => [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(email.trim().toLowerCase())))].slice(0, 16).map(b => b.toString(16).padStart(2, "0")).join("");
const str = (v, max) => typeof v === "string" ? v.trim().slice(0, max) : "";
const isDay = s => /^\d{4}-\d{2}-\d{2}$/.test(s || "");
// The shop is open noon to 2 AM, so a business day runs 6 AM to 6 AM Manila time (UTC+8, minus 6 hours = UTC+2)
export const businessDay = (now = Date.now()) => new Date(now + 2 * 3600e3).toISOString().slice(0, 10);

async function whoAmI(env, email) {
  const id = await userId(email), me = await get(env, "users", id);
  if (me) return { id, ...me };
  if (!(await all(env, "users")).some(u => u.role === "owner")) {
    const owner = { email, name: "Owner", role: "owner", status: "active", since: businessDay() };
    await put(env, "users", id, owner);
    return { id, ...owner };
  }
  return { id, email, status: "new" };
}

// What the cashier may see of a sale: no commission
const cashierSale = s => ({ id: s.id, at: s.at, service: s.service, price: s.price, therapist: s.therapist, pay: s.pay, gift: s.gift || "", void: !!s.void });

async function api(req, env, me, col, id, sub, url) {
  const owner = me.role === "owner", method = req.method;
  const body = async () => { const t = await req.text(); if (t.length > 20000) throw 0; const d = JSON.parse(t); if (!d || typeof d !== "object" || Array.isArray(d)) throw 0; return d; };

  if (col === "me" && method === "GET") return json({ id: me.id, email: me.email, name: me.name || "", role: me.role || null, status: me.status });
  if (col === "request" && method === "POST") {
    if (me.status !== "new") return fail("Already requested", 409);
    const name = str((await body()).name, 80);
    if (!name) return fail("Name required", 400);
    await put(env, "users", me.id, { email: me.email, name, role: null, status: "pending", since: businessDay() });
    return json({ status: "pending" });
  }
  if (me.status !== "active") return fail("Waiting for approval", 403);

  // POS data for both roles: what can be sold, who can do it, and today's sales (without commissions)
  if (col === "pos" && method === "GET") {
    const day = businessDay();
    return json({
      day,
      services: (await all(env, "services")).filter(s => s.active !== false).map(s => ({ id: s.id, name: s.name, price: s.price, group: s.group || "" })),
      therapists: (await all(env, "therapists")).filter(t => t.active !== false).map(t => ({ id: t.id, name: t.name })),
      sales: (await byDay(env, "sales", day, day)).map(cashierSale).sort((a, b) => a.at < b.at ? 1 : -1),
    });
  }

  if (col === "sales" && method === "POST" && !id) {
    const d = await body(), svc = await get(env, "services", str(d.service, 64)), th = await get(env, "therapists", str(d.therapist, 64));
    if (!svc || svc.active === false) return fail("Pick a service", 400);
    if (!th || th.active === false) return fail("Pick a therapist", 400);
    if (!PAYS.includes(d.pay)) return fail("Pick a payment", 400);
    let gift = "";
    if (d.pay === "gift") {
      gift = str(d.gift, 16).toUpperCase();
      const g = gift && await get(env, "gifts", gift);
      if (!g) return fail("Gift certificate not found", 400);
      if (g.status !== "active") return fail(`Gift certificate ${gift} is ${g.status || "not active"}`, 409);
      // ponytail: read-then-write, two phones redeeming the same code in the same second could both pass; fine for one front desk
    }
    const sid = crypto.randomUUID(), at = new Date().toISOString(), day = businessDay();
    await put(env, "sales", sid, { day, at, service: svc.name, price: Number(svc.price) || 0, commission: Number(svc.commission) || 0, therapist: th.name, pay: d.pay, gift, by: me.id });
    if (gift) await put(env, "gifts", gift, { ...(await get(env, "gifts", gift)), status: "used", usedOn: day, sale: sid });
    return json({ id: sid }, 201);
  }
  // Void instead of delete, so the owner still sees it. The cashier can only void today's sales.
  if (col === "sales" && method === "POST" && id && sub === "void") {
    const s = await get(env, "sales", id);
    if (!s) return fail("Not found", 404);
    if (!owner && s.day !== businessDay()) return fail("Only today's sales can be voided", 403);
    if (s.void) return ok();
    await put(env, "sales", id, { ...s, void: true, voidBy: me.id, voidAt: new Date().toISOString() });
    if (s.gift) { const g = await get(env, "gifts", s.gift); if (g?.sale === id) await put(env, "gifts", s.gift, { ...g, status: "active", usedOn: "", sale: "" }); }
    return ok();
  }

  // Everything below is the owner's dashboard
  if (!owner) return fail("Owner only", 403);

  if (col === "sales" && method === "GET" && !id) {
    const from = url.searchParams.get("from"), to = url.searchParams.get("to");
    if (!isDay(from) || !isDay(to)) return fail("from and to dates required", 400);
    return json({ sales: await byDay(env, "sales", from, to), expenses: await byDay(env, "expenses", from, to), history: await byDay(env, "history", from, to) });
  }
  if (col === "users") {
    if (method === "GET" && !id) return json(await all(env, "users"));
    if (id === me.id) return fail("You can't change your own access", 400);
    const u = await get(env, "users", id); if (!u) return fail("Not found", 404);
    if (method === "DELETE") { await del(env, "users", id); return ok(); }
    if (method === "PUT") {
      const d = await body();
      if (!["active", "rejected"].includes(d.status)) return fail("Bad status", 400);
      await put(env, "users", id, { ...u, role: "cashier", status: d.status, name: str(d.name, 80) || u.name });
      return ok();
    }
  }
  if (OWNER_COLS.has(col)) {
    if (method === "GET" && !id) return json(await all(env, col));
    if (method === "PUT" && id) { await put(env, col, id, await body()); return ok(); }
    if (method === "DELETE" && id) { await del(env, col, id); return ok(); }
  }
  if (col === "backup" && method === "GET") {
    const out = {};
    for (const c of ["users", "services", "therapists", "gifts", "sales", "expenses", "history"]) out[c] = await all(env, c);
    return new Response(JSON.stringify(out), { headers: { "content-type": "application/json", "content-disposition": `attachment; filename="bodyworks-backup-${businessDay()}.json"` } });
  }
  return fail("Not found", 404);
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    const [, api_, col, id, sub] = url.pathname.split("/");
    if (api_ !== "api") return env.ASSETS.fetch(req); // only reached in tests; wrangler.toml serves static files directly
    const claims = await verifyAccess(req, env);
    if (!claims) return fail("Sign in required", 401);
    if (id !== undefined && !/^[\w-]{1,64}$/.test(id)) return fail("Not found", 404);
    // Writes must be JSON: a cross-site form can't send that without a CORS preflight, which this API never answers
    if (["POST", "PUT"].includes(req.method) && !(req.headers.get("content-type") || "").startsWith("application/json")) return fail("JSON only", 415);
    try { return await api(req, env, await whoAmI(env, claims.email), col, id, sub, url); }
    catch (e) { if (e === 0 || e instanceof SyntaxError) return fail("Bad document", 400); throw e; }
  },
};
