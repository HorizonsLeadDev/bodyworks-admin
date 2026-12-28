// BodyWorks admin: the cashier's POS and the owner's dashboard, on one small JSON API backed by D1.
// Login is a password, checked here (no email needed):
//   owner   - password is the OWNER_PASSWORD secret in Cloudflare. Everything: dashboard, money, pay, expenses, settings.
//   cashier - password is set by the owner under Settings. Only the POS: record a sale, see and void today's sales.
//             Also attendance: scans and asks for a time, but never sets or approves one.
//             Never commissions, expenses, pay, history or other days.
// A login gives an HttpOnly cookie that lasts 60 days, so the shop phone and the owner's device stay signed in.
// Changing the cashier password signs out every cashier device.

import { who, alike, unit, RULES } from "./public/match.js";

// attendance: one doc per day, { day, names } = who came in. payouts: one per therapist per week, saved when Lola pays them.
const OWNER_COLS = new Set(["services", "employees", "gifts", "expenses", "history", "penalties", "attendance", "payouts", "shifts"]);
// Employee roles. Only therapists (stay-in, stay-out) show in the POS and earn commission.
export const ROLES = ["in", "out", "cashier", "misc"];
// Attendance is for therapists and receptionists (Marco, 2026-12-23)
const clocksIn = e => !!e && e.active !== false && ["in", "out", "cashier"].includes(e.role);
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
// Therapists' day offs, set by the owner: off = weekdays (0 is Sunday), offDates = single days. No Time In that day, so no allowance,
// unless the owner approves one. Commission on a customer they do take is still paid (Marco, 2026-12-26).
export const isOff = (e, day) => isTherapist(e) && !!((e.off || []).includes(new Date(day + "T12:00:00Z").getUTCDay()) || (e.offDates || []).includes(day));
// The spa closes at 2 AM Manila. Time Out is locked until then, and Time In is locked after it (Marco, 2026-12-23).
export const closesAt = day => Date.parse(day + "T18:00:00Z");
// Two shifts (Marco, 2026-12-27): early 12 noon to 9 PM, late 5 PM to 2 AM. Time Out opens when the person's shift ends.
// The owner sets them per week: shifts docs, id = that Monday, { set: { [employee id]: 7 x "early" | "late", Monday first } }.
// A week nobody set copies the last week that was set, and nothing set means late, the only rule before.
// On the POS each person taps their shift's Time In (Marco); that choice is kept on the day (clock.shift) and decides their Time Out.
export const EARLY_OUT = day => Date.parse(day + "T13:00:00Z"); // 9 PM Manila
const mondayOf = day => { const t = Date.parse(day + "T12:00:00Z"); return new Date(t - ((new Date(t).getUTCDay() + 6) % 7) * 864e5).toISOString().slice(0, 10); };
export const shiftOf = (shifts, emp, day) => {
  const mon = mondayOf(day), w = shifts.filter(s => s.id <= mon && s.set?.[emp]).sort((a, b) => a.id < b.id ? 1 : -1)[0];
  return w?.set[emp][(new Date(day + "T12:00:00Z").getUTCDay() + 6) % 7] === "early" ? "early" : "late";
};
const outAt = (shift, day) => shift === "early" ? EARLY_OUT(day) : closesAt(day);
// "HH:MM" on a business day: before 6 AM is still that day's night. Null when it is not a time.
const timeOn = (day, t) => /^([01]\d|2[0-3]):[0-5]\d$/.test(t) ? new Date(Date.parse(`${day}T${t}:00+08:00`) + (t < "06:00" ? 864e5 : 0)).toISOString() : null;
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
// A day counts as in when the therapist had a customer, was marked in by the owner, or has both a Time In and a Time Out
// (Marco, 2026-12-26: a correct Time In and Time Out earns the allowance even with no customer).
export function pay(sales, penalties, employees, attendance = [], clock = []) {
  const out = {};
  const row = name => out[name] ||= { name, clients: 0, sales: 0, commission: 0, days: new Set(), penalties: 0 };
  for (const s of sales) if (!s.void) { const r = row(s.therapist); r.clients++; r.sales += s.price; r.commission += s.commission || 0; r.days.add(s.day); }
  for (const p of penalties) row(p.therapist).penalties += +p.amount || 0;
  for (const a of attendance) for (const n of a.names || []) if (isTherapist(employees.find(t => t.name === n))) row(n).days.add(a.day);
  for (const c of clock) { const t = c.in && c.out && employees.find(t => t.id === c.emp); if (t?.role === "out") row(t.name).days.add(c.day); }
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
    const employees = await all(env, "employees"), shifts = await all(env, "shifts"), times = await byDay(env, "clock", day, day), add = await get(env, "settings", "addface");
    return json({
      day,
      services: (await all(env, "services")).filter(s => s.active !== false).map(s => ({ id: s.id, name: s.name, price: s.price, group: s.group || "", mins: minsOf(s), ext30: ext30Of(s) })),
      // Massages started but not paid yet, oldest first. A therapist is busy until start + service time.
      open: (await all(env, "open")).sort((a, b) => a.start < b.start ? -1 : 1),
      therapists: employees.filter(isTherapist).map(t => ({ id: t.id, name: t.name })),
      // Attendance: who can time in, and their times today. closed: the spa is closed, so Time Out is open.
      staff: employees.filter(clocksIn).map(e => { const c = times.find(c => c.emp === e.id); return { id: e.id, name: e.name, job: e.role === "cashier" ? "Receptionist" : "Therapist", in: c?.in?.at || "", out: c?.out?.at || "", shift: c?.shift || shiftOf(shifts, e.id, day), plan: shiftOf(shifts, e.id, day), off: isOff(e, day), ask: Object.keys(c?.ask || {}) }; }).sort((a, b) => a.name.localeCompare(b.name)),
      closed: Date.now() >= closesAt(day),
      outOpen: Date.now() >= EARLY_OUT(day), // the early shift can time out from 9 PM, the late shift from 2 AM (checked per person)
      addFace: add?.until > Date.now() ? { id: add.emp, name: add.name, until: add.until } : null,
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

  // ---- Attendance: one clock doc per person per business day.
  // { day, emp, name, in: { at, how, score, live }, out: {...}, ask: { in, out } (waiting for the owner), log: [every change] }
  // Times are always this server's clock, never the tablet's. The tablet sends the numbers of the face it sees and
  // the server decides whose it is, so saved faces never leave the server.
  // ponytail: read-then-write, like gift codes: two changes to one person's day in the same second could lose one; fine for one front desk
  const change = (c, kind, to, why, by) => { (c.log ||= []).push({ at: new Date().toISOString(), by, kind, from: c[kind]?.at || "", to: to?.at || "", why }); if (to) c[kind] = to; else delete c[kind]; };
  const isFace = v => Array.isArray(v) && v.length === 128 && v.every(Number.isFinite) && v.some(Boolean);
  const matchFace = async (d, ...skip) => {
    const people = (await all(env, "employees")).filter(e => clocksIn(e) && !skip.includes(e.id)), saved = await all(env, "faces");
    return who(d, people.map(e => ({ id: e.id, name: e.name, emp: e, faces: saved.find(f => f.id === e.id)?.faces })).filter(p => p.faces));
  };
  if (col === "clock" && method === "POST" && !id) {
    const d = await body(), kind = d.kind === "out" ? "out" : "in", now = Date.now(), at = new Date(now).toISOString(), day = businessDay(now), closed = now >= closesAt(day);
    const open = async emp => { const key = `${day}_${emp.id}`; return [key, await get(env, "clock", key) || { day, emp: emp.id, name: emp.name }]; };
    const pick = ["early", "late"].includes(d.shift) ? d.shift : "";
    if (d.act === "scan") {
      if (kind === "out" && now < outAt(pick || "early", day)) return fail(`Time Out opens at ${pick === "late" ? "2:00 AM" : "9:00 PM"}`, 403);
      if (kind === "in" && closed) return fail("The spa is closed, so the owner has to approve a Time In now", 403);
      if (!isFace(d.face) || !isFace(d.side)) return fail("Bad document", 400);
      const face = unit(d.face), m = await matchFace(face);
      // 404 means: look again. The turned face has to fit too: the one just seen, or this person's saved ones, which include turned ones
      if (!m.sure) return fail("We could not tell who you are", 404);
      if (Math.max(...[face, ...m.person.faces].map(f => alike(f, unit(d.side)))) < 0.3) return fail("The face changed during the scan", 404);
      const [key, c] = await open(m.person), mine = { id: m.person.id, name: m.person.name }, shift = c.shift || shiftOf(await all(env, "shifts"), m.person.id, day);
      if (kind === "out" && now < outAt(shift, day)) return fail(`${m.person.name}, the ${shift} shift ends at ${shift === "early" ? "9:00 PM" : "2:00 AM"}. To leave early, tap Ask the owner.`, 403);
      // First in, last out. What the owner set or approved is never changed by a scan.
      if (kind === "in" && c.in) return json({ ...mine, at: c.in.at, already: true });
      if (kind === "in" && isOff(m.person.emp, day)) return fail(`${m.person.name}, today is your day off. If you are working today, ask the owner.`, 403);
      if (kind === "out" && c.out && c.out.how !== "face") return json({ ...mine, at: c.out.at, in: c.in?.at, already: true });
      if (kind === "out" && !c.in && !c.ask?.in) return fail(`${m.person.name}, you have no Time In today. Ask the owner to add your times.`, 409);
      c.undo = { kind, at: now, was: c[kind], shift: c.shift || "" };
      if (kind === "in" && pick) c.shift = pick;
      c[kind] = { at, how: "face", score: +m.score.toFixed(3), live: +(+d.live || 0).toFixed(3) };
      if (kind === "out" && c.ask) delete c.ask.out; // asked to leave early but stayed: the real Time Out counts
      await put(env, "clock", key, c);
      return json({ ...mine, at, in: c.in?.at }, 201);
    }
    const emp = await get(env, "employees", str(d.employee, 64));
    if (!clocksIn(emp)) return fail("Pick your name", 400);
    const [key, c] = await open({ id: str(d.employee, 64), name: emp.name });
    // "Not me": takes the scan back within a minute, and the owner sees that it happened
    if (d.act === "undo") {
      if (!c.undo || now - c.undo.at > 60e3) return fail("Too late to take it back. Tell the owner.", 409);
      change(c, c.undo.kind, c.undo.was, "Not me", "pos"); if (c.undo.shift) c.shift = c.undo.shift; else if (c.undo.kind === "in") delete c.shift; delete c.undo;
      await put(env, "clock", key, c); return ok();
    }
    // The scan didn't work, or leaving early: the time waits for the owner
    if (d.act === "ask") {
      if (kind === "in" && c.in) return fail(`${emp.name} is already in`, 409);
      if (kind === "out" && !c.in && !c.ask?.in) return fail(`${emp.name} has no Time In today`, 409);
      if (kind === "out" && c.out) return fail(`${emp.name} is already out`, 409);
      if (kind === "in" && c.ask?.in) return json({ at: c.ask.in }); // first in
      c.ask = { ...c.ask, [kind]: at }; if (kind === "in" && pick) c.shift = pick;
      await put(env, "clock", key, c); return json({ at }, 201);
    }
    return fail("Bad document", 400);
  }
  // Adding a face works only after the owner picked that person, and for 30 minutes
  if (col === "faces" && id && (method === "PUT" || (method === "POST" && sub === "no"))) {
    const add = await get(env, "settings", "addface"), emp = await get(env, "employees", id);
    if (add?.emp !== id || !(add.until > Date.now()) || !clocksIn(emp)) return fail("Ask the owner to tap Add a face again", 403);
    if (method === "PUT") {
      const { faces } = await body();
      if (!Array.isArray(faces) || faces.length < 3 || faces.length > 10 || !faces.every(isFace)) return fail("Bad document", 400);
      // Too close to someone else's face: the same person under two names, or two people who look alike. Only the owner can say
      // which, so remember who (`like`). `apart` lists the people the owner said are someone else.
      const old = await get(env, "faces", id) || {}, apart = old.apart || [], m = await matchFace(unit(faces[0]), id, ...apart);
      if (m.score >= RULES.same) {
        await put(env, "faces", id, { ...old, like: m.person.id });
        return fail(`This face looks like ${m.person.name}'s, so it was not saved. If you are two different people, ask the owner to open Employees, tap Edit beside ${emp.name} and allow it.`, 409);
      }
      await put(env, "faces", id, { ...(apart.length && { apart }), at: new Date().toISOString(), faces: faces.map(f => Array.from(unit(f), x => +x.toFixed(4))) });
    }
    await del(env, "settings", "addface"); return ok();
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

  if (col === "clock" && method === "GET" && !id) {
    const from = url.searchParams.get("from"), to = url.searchParams.get("to");
    if (!isDay(from) || !isDay(to)) return fail("from and to dates required", 400);
    return json(await byDay(env, "clock", from, to));
  }
  // The owner approves or rejects a time that is waiting, or sets the right times. Every change is kept in the log.
  if (col === "clock" && id && ((method === "POST" && sub === "answer") || (method === "PUT" && !sub))) {
    const d = await body(), emp = await get(env, "employees", id), key = `${d.day}_${id}`;
    if (!isDay(d.day) || d.day > businessDay() || !emp) return fail("Pick a person and a day", 400);
    const c = await get(env, "clock", key) || { day: d.day, emp: id, name: emp.name };
    delete c.undo;
    if (sub === "answer") {
      const kind = d.kind === "out" ? "out" : "in", at = c.ask?.[kind];
      if (!at) return fail("This was already answered", 409);
      if (kind === "out" && d.yes === true && !c.in) return fail("Approve the Time In first", 409);
      delete c.ask[kind];
      if (d.yes === true) change(c, kind, { at, how: "approved" }, "Approved", "owner");
      else c.log = [...(c.log || []), { at: new Date().toISOString(), by: "owner", kind, from: at, to: "", why: "Rejected" }];
      if (kind === "in" && !c.in) delete c.ask.out; // no Time In, so nothing to leave from
    } else {
      const why = str(d.why, 100), t = { in: timeOn(d.day, d.in), out: timeOn(d.day, d.out) };
      if (!why) return fail("Pick why", 400);
      if ((d.in && !t.in) || (d.out && !t.out)) return fail("Type the time again", 400);
      if (t.out && !t.in) return fail("A Time Out needs a Time In", 400);
      if (t.out && t.out <= t.in) return fail("Time Out must be after Time In", 400);
      if (Date.parse(t.out || t.in) > Date.now()) return fail("That time has not come yet", 400);
      // The form has no seconds, so an untouched time stays exactly as scanned
      for (const k of ["in", "out"]) if ((t[k] || "").slice(0, 16) !== (c[k]?.at || "").slice(0, 16)) change(c, k, t[k] && { at: t[k], how: "owner" }, why, "owner");
      delete c.ask;
    }
    await put(env, "clock", key, c); return ok();
  }
  if (col === "faces") {
    if (method === "GET" && !id) return json((await all(env, "faces")).map(({ id, at, like }) => ({ id, at, like }))); // who has one (at) or was refused (like), never the numbers
    if (method === "DELETE" && id) { await del(env, "faces", id); return ok(); }
    if (method === "POST" && id && sub === "ask") {
      const emp = await get(env, "employees", id); if (!clocksIn(emp)) return fail("Pick a therapist or receptionist", 400);
      // "They are two people": the owner allows this pair, and only the one that was refused
      const { apart } = await body().catch(() => ({})), f = await get(env, "faces", id);
      if (apart && f?.like === apart) { const { like, ...rest } = f; await put(env, "faces", id, { ...rest, apart: [...new Set([...(f.apart || []), like])] }); }
      else if (apart) return fail("Open Employees again, this changed", 409);
      await put(env, "settings", "addface", { emp: id, name: emp.name, until: Date.now() + 30 * 60e3 }); return ok();
    }
  }

  if (col === "report" && method === "GET") {
    const from = url.searchParams.get("from"), to = url.searchParams.get("to");
    if (!isDay(from) || !isDay(to)) return fail("from and to dates required", 400);
    const sales = await byDay(env, "sales", from, to), penalties = await byDay(env, "penalties", from, to), attendance = await byDay(env, "attendance", from, to), clock = await byDay(env, "clock", from, to);
    const employees = await all(env, "employees");
    return json({ stayOut: employees.filter(e => e.role === "out").map(e => e.id), sales, penalties, attendance, clock, cancelled: await byDay(env, "cancelled", from, to), expenses: await byDay(env, "expenses", from, to), history: await byDay(env, "history", from, to), pay: pay(sales, penalties, employees, attendance, clock) });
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
    const emp = { name, role: d.role, active: d.active !== false, since: str(d.since, 10) || businessDay() };
    const off = [...new Set(Array.isArray(d.off) ? d.off : [])].filter(n => Number.isInteger(n) && n >= 0 && n <= 6), offDates = [...new Set(Array.isArray(d.offDates) ? d.offDates : [])].filter(isDay).sort().slice(-100);
    if (off.length) emp.off = off;
    if (offDates.length) emp.offDates = offDates;
    await put(env, "employees", id, emp);
    if (!clocksIn(emp)) await del(env, "faces", id); // someone who leaves has their face deleted
    return ok();
  }
  if (OWNER_COLS.has(col)) {
    if (method === "GET" && !id) return json(await all(env, col));
    if (method === "PUT" && id) { await put(env, col, id, await body()); return ok(); }
    if (method === "DELETE" && id) { await del(env, col, id); if (col === "employees") await del(env, "faces", id); return ok(); }
  }
  if (col === "backup" && method === "GET") {
    const out = {}; // no faces: they stay in the database, and adding one again takes a minute
    for (const c of ["services", "employees", "gifts", "sales", "expenses", "penalties", "history", "attendance", "clock", "payouts", "cancelled", "reservations", "shifts"]) out[c] = await all(env, c);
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
