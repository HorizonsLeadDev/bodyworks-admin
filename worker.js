// BodyWorks admin: the cashier's POS and the owner's dashboard, on one small JSON API backed by D1.
// Login is a password, checked here (no email needed):
//   owner   - password is the OWNER_PASSWORD secret in Cloudflare. Everything: dashboard, money, pay, expenses, settings.
//   cashier - password is set by the owner under Settings. Only the POS: record a sale, see and void today's sales.
//             Never commissions, expenses, pay, history or other days.
// A login gives an HttpOnly cookie that lasts 60 days, so the shop phone and the owner's device stay signed in.
// Changing the cashier password signs out every cashier device.

// attendance: one doc per day, { day, names } = who came in. payouts: one per therapist per week, saved when Lola pays them.
const OWNER_COLS = new Set(["services", "employees", "gifts", "expenses", "history", "penalties", "attendance", "payouts"]);
// Employee roles. Only therapists (stay-in, stay-out) show in the POS and earn commission.
export const ROLES = ["in", "out", "cashier", "misc"];
const isTherapist = e => e && e.active !== false && (e.role === "in" || e.role === "out");
const WHERES = ["shop", "outbound"]; // outbound = home or hotel service
const PAYS = ["cash", "gcash", "card", "gift"];
// Pay rules from the owner (Dec 2026): stay-in therapist 40%, stay-out 30% plus a daily allowance, home or hotel service 50% for either.
// Cashier (P700 a day) and miscellaneous staff (P2,000 a month) are paid as expenses.
export const RATE = { in: 0.4, out: 0.3, outbound: 0.5 };
export const ALLOWANCE = 150;
// Discounts (Marco, 2026-12-20): senior citizen or PWD 10%, student 5%, with the ID number kept on the sale. Commission is on the discounted price.
// "pwd" is only on sales from before senior and PWD were merged.
export const DISCOUNTS = { senior: 0.1, student: 0.05 };
const SESSION_DAYS = 60, MAX_FAILS = 8, MAX_FAILS_ALL = 40, LOCK_MIN = 15;

const json = (data, status = 200, headers = {}) => Response.json(data, { status, headers });
const ok = () => new Response(null, { status: 204 });
const fail = (msg, status) => new Response(msg, { status });
const all = async (env, col) => (await env.DB.prepare("SELECT id, data FROM docs WHERE col = ?").bind(col).all()).results.map(r => ({ id: r.id, ...JSON.parse(r.data) }));
const byDay = async (env, col, from, to) => (await env.DB.prepare("SELECT id, data FROM docs WHERE col = ? AND json_extract(data, '$.day') BETWEEN ? AND ?").bind(col, from, to).all()).results.map(r => ({ id: r.id, ...JSON.parse(r.data) }));
const get = async (env, col, id) => { const r = await env.DB.prepare("SELECT data FROM docs WHERE col = ? AND id = ?").bind(col, id).first(); return r ? JSON.parse(r.data) : null; };
const put = (env, col, id, data) => env.DB.prepare("INSERT INTO docs (col, id, data) VALUES (?, ?, ?) ON CONFLICT (col, id) DO UPDATE SET data = excluded.data").bind(col, id, JSON.stringify({ ...data, id: undefined })).run();
const del = (env, col, id) => env.DB.prepare("DELETE FROM docs WHERE col = ? AND id = ?").bind(col, id).run();
const hex = buf => [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, "0")).join("");
const sha = async s => hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)));
const pbkdf2 = async (pw, salt) => hex(await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: new TextEncoder().encode(salt), iterations: 100000 }, await crypto.subtle.importKey("raw", new TextEncoder().encode(pw), "PBKDF2", false, ["deriveBits"]), 256));
// Constant-time compare of two equal-length hex strings
const same = (a, b) => a.length === b.length && [...a].reduce((x, c, i) => x | (c.charCodeAt(0) ^ b.charCodeAt(i)), 0) === 0;
const str = (v, max) => typeof v === "string" ? v.trim().slice(0, max) : "";
const isDay = s => /^\d{4}-\d{2}-\d{2}$/.test(s || "");
// The shop is open noon to 2 AM, so a business day runs 6 AM to 6 AM Manila time (UTC+8, minus 6 hours = UTC+2)
export const businessDay = (now = Date.now()) => new Date(now + 2 * 3600e3).toISOString().slice(0, 10);
// How long a service takes, for "Busy until" on the POS. The owner can set minutes per service in Settings.
// Longer massages (Marco, 2026-12-20): each extra 30 minutes follows the service's own rate: price per 30 minutes of its normal
// length (Swedish 500/hr -> 250, aromatherapy 550/hr -> 275), and specialties 35% of their 1.5-hour price (1000 -> 350).
// Add-ons go up to 120 extra minutes. The owner can change the price per service in Settings (0 means only the normal length).
export const MAX_EXT = 120;
export const ext30Of = s => s.ext30 != null && s.ext30 !== "" ? +s.ext30 || 0 : /ventosa|hot stone|herbal|specialty/i.test(s.name + " " + (s.group || "")) ? Math.round((+s.price || 0) * 0.35) : Math.round((+s.price || 0) * 30 / minsOf(s));
export const hrsLabel = m => `${m / 60} ${m === 60 ? "hr" : "hrs"}`;
export const minsOf = s => +s.mins || (/one hour/i.test(s.group || "") ? 60 : /whole body/i.test(s.name || "") ? 120 : 90);
export const commission = (price, role, where) => Math.round(price * (where === "outbound" ? RATE.outbound : RATE[role] ?? RATE.in));

// Therapist pay for a set of sales: commission, plus the allowance for each day a stay-out therapist was in, minus penalties.
// A day counts as in when the therapist had a customer or was marked in on "Who's in today".
export function pay(sales, penalties, employees, attendance = []) {
  const out = {};
  const row = name => out[name] ||= { name, clients: 0, sales: 0, commission: 0, days: new Set(), penalties: 0 };
  for (const s of sales) if (!s.void) { const r = row(s.therapist); r.clients++; r.sales += s.price; r.commission += s.commission || 0; r.days.add(s.day); }
  for (const p of penalties) row(p.therapist).penalties += +p.amount || 0;
  for (const a of attendance) for (const n of a.names || []) if (isTherapist(employees.find(t => t.name === n))) row(n).days.add(a.day);
  return Object.values(out).map(r => {
    const t = employees.find(t => t.name === r.name), allowance = t?.role === "out" ? r.days.size * ALLOWANCE : 0;
    return { name: r.name, role: t?.role || "in", days: r.days.size, clients: r.clients, sales: r.sales, commission: r.commission, allowance, penalties: r.penalties, total: r.commission + allowance - r.penalties };
  }).sort((a, b) => b.sales - a.sales);
}

const tokenOf = req => /(?:^|;\s*)bw=([\w-]{20,})/.exec(req.headers.get("cookie") || "")?.[1];
// ponytail: expired sessions stay in D1; a handful of devices, so no cleanup job
const cookie = (token, maxAge) => `bw=${token}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${maxAge}`;
async function session(req, env) {
  const token = tokenOf(req);
  const s = token && await get(env, "sessions", await sha(token));
  if (!s || s.exp < Date.now()) return null;
  // Changing a password signs out the devices that used the old one
  if (s.role === "cashier" && s.gen !== ((await get(env, "settings", "cashier"))?.gen || 0)) return null;
  if (s.role === "owner" && s.gen !== (await sha("gen:" + env.OWNER_PASSWORD)).slice(0, 12)) return null;
  return s;
}
async function login(req, env) {
  // Says so plainly when the secret is missing, instead of a confusing "wrong password"
  if (!env.OWNER_PASSWORD) return fail("The owner password is not set up in Cloudflare yet (OWNER_PASSWORD secret).", 503);
  const ip = req.headers.get("cf-connecting-ip") || "local", tid = (await sha("ip:" + ip)).slice(0, 32);
  // Per device, plus a cap across all devices so guesses spread over many IPs are slowed too. Signed-in devices are not affected.
  const t = await get(env, "throttle", tid) || { fails: 0, since: 0 }, g = await get(env, "throttle", "all") || { fails: 0, since: 0 };
  const locked = x => Date.now() - x.since < LOCK_MIN * 60e3;
  if ((t.fails >= MAX_FAILS && locked(t)) || (g.fails >= MAX_FAILS_ALL && locked(g))) return fail(`Too many wrong passwords. Try again in ${LOCK_MIN} minutes.`, 429);
  let pw; try { pw = str(JSON.parse(await req.text()).password, 200); } catch { return fail("Bad document", 400); }
  let role = null, gen = 0;
  if (env.OWNER_PASSWORD && pw && same(await sha(pw), await sha(env.OWNER_PASSWORD))) { role = "owner"; gen = (await sha("gen:" + env.OWNER_PASSWORD)).slice(0, 12); }
  else { const c = await get(env, "settings", "cashier"); if (c?.hash && pw && same(await pbkdf2(pw, c.salt), c.hash)) { role = "cashier"; gen = c.gen || 0; } }
  if (!role) {
    const bump = x => locked(x) ? { fails: x.fails + 1, since: x.since } : { fails: 1, since: Date.now() };
    await put(env, "throttle", tid, bump(t)); await put(env, "throttle", "all", bump(g));
    return fail("Wrong password", 401);
  }
  await del(env, "throttle", tid);
  const token = crypto.randomUUID() + crypto.randomUUID();
  await put(env, "sessions", await sha(token), { role, gen, exp: Date.now() + SESSION_DAYS * 864e5 });
  return json({ role }, 200, { "set-cookie": cookie(token, SESSION_DAYS * 86400) });
}

// What the cashier may see of a sale: no commission
const cashierSale = s => ({ id: s.id, customer: s.customer || "", order: s.order || s.id, disc: s.disc || "", at: s.at, service: s.service, price: s.price, therapist: s.therapist, pay: s.pay, where: s.where || "shop", gift: s.gift || "", void: !!s.void });

async function api(req, env, me, col, id, sub, url) {
  const owner = me.role === "owner", method = req.method;
  const body = async () => { const t = await req.text(); if (t.length > 20000) throw 0; const d = JSON.parse(t); if (!d || typeof d !== "object" || Array.isArray(d)) throw 0; return d; };

  if (col === "me" && method === "GET") return json({ role: me.role });

  // POS data for both roles: what can be sold, who can do it, and today's sales (without commissions)
  if (col === "pos" && method === "GET") {
    const day = businessDay(), ahead = await byDay(env, "reservations", day, "9999-12-31");
    return json({
      day,
      services: (await all(env, "services")).filter(s => s.active !== false).map(s => ({ id: s.id, name: s.name, price: s.price, group: s.group || "", mins: minsOf(s), ext30: ext30Of(s) })),
      // Massages started but not paid yet, oldest first. A therapist is busy until start + service time.
      open: (await all(env, "open")).sort((a, b) => a.start < b.start ? -1 : 1),
      therapists: (await all(env, "employees")).filter(isTherapist).map(t => ({ id: t.id, name: t.name })),
      sales: (await byDay(env, "sales", day, day)).map(cashierSale).sort((a, b) => a.at < b.at ? 1 : -1),
      reservations: ahead.filter(r => r.day === day),
      // Every booking still to come, with when it was made: the red count on the POS is the ones nobody has tapped "Got it" on
      booked: ahead.filter(r => r.created && !r.cancelled).map(({ id, created, day, time, customer, people, serviceName }) => ({ id, created, day, time, customer, people, serviceName })),
    });
  }

  // One order can hold several services (a couple booking): items = [{ service, therapist }, ...].
  // Each item is saved as its own sale, sharing the order id, payment and place; a gift certificate covers the order.
  // Each item is a service and the therapist doing it; returns a message string when something is wrong
  const readItems = async d => {
    const list = Array.isArray(d.items) ? d.items.slice(0, 11) : [{ service: d.service, therapist: d.therapist }];
    if (!list.length || list.length > 10) return "Add 1 to 10 services";
    const items = [];
    for (const it of list) {
      const svc = await get(env, "services", str(it?.service, 64)), th = await get(env, "employees", str(it?.therapist, 64));
      if (!svc || svc.active === false) return "Pick a service";
      if (!isTherapist(th)) return "Pick a therapist";
      const disc = DISCOUNTS[it.disc] ? it.disc : "", idNo = str(it.idNo, 30), customer = str(it.customer, 60);
      if (disc && !idNo) return "Enter the ID number for the discount";
      // A longer massage: ext = extra minutes on top of the normal length, in steps of 30
      const ext = +it.ext || 0;
      if (ext && (ext % 30 || ext < 0 || ext > MAX_EXT || !ext30Of(svc))) return `${svc.name} can't be that long`;
      items.push({ svc, th, disc, idNo, customer, ext, sid: str(it.service, 64), tid: str(it.therapist, 64) });
    }
    return items;
  };

  // Start a massage: saved as in progress until the customer pays at the end
  if (col === "open" && method === "POST" && !id) {
    const d = await body(), items = await readItems(d);
    if (typeof items === "string") return fail(items, 400);
    const oid = crypto.randomUUID();
    await put(env, "open", oid, { start: new Date().toISOString(), day: businessDay(), where: WHERES.includes(d.where) ? d.where : "shop",
      items: items.map(({ svc, th, disc, idNo, customer, ext, sid, tid }) => ({ service: sid, therapist: tid, name: svc.name, who: th.name, mins: minsOf(svc) + ext, ...(ext && { ext }), ...(customer && { customer }), ...(disc && { disc, idNo }) })) });
    return json({ id: oid }, 201);
  }
  // Change how long a started massage runs (the customer asks for more time): moves "Busy until"; paid at the end
  if (col === "open" && method === "POST" && id && sub === "hours") {
    const o = await get(env, "open", id), d = await body(), it = o?.items[+d.item], ext = +d.ext || 0;
    const svc = it && await get(env, "services", it.service);
    if (!svc) return fail("Massage not found", 404);
    if (ext && (ext % 30 || ext < 0 || ext > MAX_EXT || !ext30Of(svc))) return fail(`${svc.name} can't be that long`, 400);
    it.mins = minsOf(svc) + ext; if (ext) it.ext = ext; else delete it.ext;
    await put(env, "open", id, o); return ok();
  }
  // Cancelling a started massage keeps a copy for the owner, so a massage can't disappear without a trace
  if (col === "open" && method === "DELETE" && id) {
    const o = await get(env, "open", id);
    if (o) { await put(env, "cancelled", id, { ...o, day: businessDay(), at: new Date().toISOString(), by: me.role }); await del(env, "open", id); }
    return ok();
  }

  if (col === "sales" && method === "POST" && !id) {
    const d = await body(), items = await readItems(d);
    if (typeof items === "string") return fail(items, 400);
    if (!PAYS.includes(d.pay)) return fail("Pick a payment", 400);
    const where = WHERES.includes(d.where) ? d.where : "shop";
    let gift = "";
    if (d.pay === "gift") {
      gift = str(d.gift, 16).toUpperCase();
      const g = gift && await get(env, "gifts", gift);
      if (!g) return fail("Gift certificate not found", 400);
      if (g.status !== "active") return fail(`Gift certificate ${gift} is ${g.status || "not active"}`, 409);
      // ponytail: read-then-write, two phones redeeming the same code in the same second could both pass; fine for one front desk
    }
    const order = crypto.randomUUID(), at = new Date().toISOString(), day = businessDay(), ids = [];
    // Paying for a massage that was started keeps its start time, for the owner's sales list
    const o = d.open ? await get(env, "open", str(d.open, 64)) : null, started = o?.start || "";
    // Paid for something other than what was started (another service, therapist or a discount added): the owner sees what it started as
    const key = l => l.map(x => [x.service, x.therapist, x.disc || "", x.ext || 0].join("|")).sort().join(",");
    const startedAs = o && key(o.items) !== key(items.map(x => ({ service: x.sid, therapist: x.tid, disc: x.disc, ext: x.ext }))) ? o.items.map(x => `${x.name} (${x.who}${x.disc ? ", " + x.disc : ""})`).join(", ") : "";
    for (const [i, { svc, th, disc, idNo, customer, ext }] of items.entries()) {
      const sid = crypto.randomUUID(), list = (Number(svc.price) || 0) + ext30Of(svc) * ext / 30, price = disc ? Math.round(list * (1 - DISCOUNTS[disc])) : list;
      // The gift code sits on the first item, so voiding that item frees it
      await put(env, "sales", sid, { day, at, order, service: ext ? `${svc.name} · ${hrsLabel(minsOf(svc) + ext)}` : svc.name, price, where, commission: commission(price, th.role, where), therapist: th.name, pay: d.pay, gift: i ? "" : gift, by: me.role, ...(!i && startedAs && { startedAs }), ...(started && { start: started }), ...(customer && { customer }), ...(disc && { list, disc, idNo }) });
      ids.push(sid);
    }
    // Paying for a massage that was started: it is no longer in progress
    if (d.open) await del(env, "open", str(d.open, 64));
    if (gift) await put(env, "gifts", gift, { ...(await get(env, "gifts", gift)), status: "used", usedOn: day, sale: ids[0] });
    return json({ id: ids[0], ids, order }, 201);
  }
  // Void instead of delete, so the owner still sees it. The cashier can only void today's sales.
  if (col === "sales" && method === "POST" && id && sub === "void") {
    const s = await get(env, "sales", id), reason = str((await body()).reason, 100);
    if (!s) return fail("Not found", 404);
    if (!owner && !reason) return fail("Type why it is voided", 400);
    if (!owner && s.day !== businessDay()) return fail("Only today's sales can be voided", 403);
    if (s.void) return ok();
    await put(env, "sales", id, { ...s, void: true, voidBy: me.role, voidReason: reason, voidAt: new Date().toISOString() });
    if (s.gift) { const g = await get(env, "gifts", s.gift); if (g?.sale === id) await put(env, "gifts", s.gift, { ...g, status: "active", usedOn: "", sale: "" }); }
    return ok();
  }

  // Reservations: the owner books them, the cashier sees them on the POS calendar
  if (col === "reservations" && method === "GET" && !id) {
    const from = url.searchParams.get("from"), to = url.searchParams.get("to");
    if (!isDay(from) || !isDay(to)) return fail("from and to dates required", 400);
    return json(await byDay(env, "reservations", from, to));
  }

  // Everything below is the owner's
  if (!owner) return fail("Owner only", 403);

  if (col === "reservations" && method === "PUT" && id) {
    const d = await body(), customer = str(d.customer, 60), time = str(d.time, 5), svc = await get(env, "services", str(d.service, 64));
    if (!customer || !isDay(d.day) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time) || !svc) return fail("Name, day, time and service required", 400);
    // One therapist per person; "" means any therapist for that person
    const people = Math.min(Math.max(+d.people || 1, 1), 10), ids = (Array.isArray(d.therapists) ? d.therapists : [d.therapist]).slice(0, people), therapists = [];
    for (const t of ids) { const th = t ? await get(env, "employees", str(t, 64)) : null; therapists.push(isTherapist(th) ? { id: str(t, 64), name: th.name } : null); }
    const who = therapists.some(Boolean) ? therapists.map(t => t?.name || "any").join(", ") : "";
    await put(env, "reservations", id, { created: new Date().toISOString(), day: d.day, time, customer, phone: str(d.phone, 30), service: str(d.service, 64), serviceName: svc.name, mins: minsOf(svc),
      therapists, ...(therapists[0] && { therapist: therapists[0].id }), ...(who && { who }), people, note: str(d.note, 200) });
    return ok();
  }
  // A cancelled booking is kept, crossed out, with the reason
  if (col === "reservations" && method === "POST" && id && sub === "cancel") {
    const r = await get(env, "reservations", id); if (!r) return fail("Booking not found", 404);
    await put(env, "reservations", id, { ...r, cancelled: { at: new Date().toISOString(), reason: str((await body()).reason, 100) } }); return ok();
  }

  if (col === "report" && method === "GET") {
    const from = url.searchParams.get("from"), to = url.searchParams.get("to");
    if (!isDay(from) || !isDay(to)) return fail("from and to dates required", 400);
    const sales = await byDay(env, "sales", from, to), penalties = await byDay(env, "penalties", from, to), attendance = await byDay(env, "attendance", from, to);
    return json({ sales, penalties, attendance, cancelled: await byDay(env, "cancelled", from, to), expenses: await byDay(env, "expenses", from, to), history: await byDay(env, "history", from, to), pay: pay(sales, penalties, await all(env, "employees"), attendance) });
  }
  if (col === "cashier-password" && method === "PUT") {
    const pw = str((await body()).password, 200);
    if (pw.length < 8) return fail("Use at least 8 characters", 400);
    const salt = crypto.randomUUID(), gen = ((await get(env, "settings", "cashier"))?.gen || 0) + 1;
    await put(env, "settings", "cashier", { salt, hash: await pbkdf2(pw, salt), gen, set: businessDay() });
    return ok();
  }
  if (col === "employees" && method === "PUT" && id) {
    const d = await body(), name = str(d.name, 60);
    if (!name || !ROLES.includes(d.role)) return fail("Name and role required", 400);
    await put(env, "employees", id, { name, role: d.role, active: d.active !== false, since: str(d.since, 10) || businessDay() });
    return ok();
  }
  if (OWNER_COLS.has(col)) {
    if (method === "GET" && !id) return json(await all(env, col));
    if (method === "PUT" && id) { await put(env, col, id, await body()); return ok(); }
    if (method === "DELETE" && id) { await del(env, col, id); return ok(); }
  }
  if (col === "backup" && method === "GET") {
    const out = {};
    for (const c of ["services", "employees", "gifts", "sales", "expenses", "penalties", "history", "attendance", "payouts", "cancelled", "reservations"]) out[c] = await all(env, c);
    return new Response(JSON.stringify(out), { headers: { "content-type": "application/json", "content-disposition": `attachment; filename="bodyworks-backup-${businessDay()}.json"` } });
  }
  return fail("Not found", 404);
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    const [, api_, col, id, sub] = url.pathname.split("/");
    if (api_ !== "api") return env.ASSETS.fetch(req); // only reached in tests; wrangler.toml serves static files directly
    if (id !== undefined && !/^[\w-]{1,64}$/.test(id)) return fail("Not found", 404);
    // Writes must be JSON: a cross-site form can't send that without a CORS preflight, which this API never answers
    if (["POST", "PUT"].includes(req.method) && !(req.headers.get("content-type") || "").startsWith("application/json")) return fail("JSON only", 415);
    if (col === "login" && req.method === "POST") return login(req, env);
    if (col === "logout" && req.method === "POST") { const t = tokenOf(req); if (t) await del(env, "sessions", await sha(t)); return new Response(null, { status: 204, headers: { "set-cookie": cookie("", 0) } }); }
    const me = await session(req, env);
    if (!me) return fail("Sign in required", 401);
    let res;
    try { res = await api(req, env, me, col, id, sub, url); }
    catch (e) { if (e === 0 || e instanceof SyntaxError) return fail("Bad document", 400); throw e; }
    // Money data: never kept in a browser or proxy cache
    res.headers.set("cache-control", "no-store"); res.headers.set("x-content-type-options", "nosniff");
    if (env.VERSION?.id) res.headers.set("x-version", env.VERSION.id); // changes with every deploy, so open screens know to reload
    return res;
  },
};
