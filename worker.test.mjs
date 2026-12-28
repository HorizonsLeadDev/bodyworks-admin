import worker, { businessDay, commission, pay, ext30Of, shiftOf } from "./worker.js";
import { who } from "./public/match.js";
// Extra 30 minutes follow each service's own rate (Marco's price list)
assert.deepEqual([{ name: "Swedish massage", price: 500, mins: 60 }, { name: "Aromatherapy massage", price: 550, mins: 60 }, { name: "Ventosa massage", price: 1000, mins: 90 }, { name: "BodyWorks foot treatment", price: 750, mins: 90 }, { name: "Swedish massage", price: 500, mins: 60, ext30: 0 }].map(ext30Of), [250, 275, 350, 250, 0]);
import assert from "node:assert";
import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";

// Real SQLite behind the same calls D1 offers (prepare/bind/all/first/run)
const sql = new DatabaseSync(":memory:"); sql.exec(readFileSync(new URL("./schema.sql", import.meta.url), "utf8"));
const DB = { prepare: q => ({ bind: (...a) => ({ all: async () => ({ results: sql.prepare(q).all(...a) }), first: async () => sql.prepare(q).get(...a) ?? null, run: async () => sql.prepare(q).run(...a) }) }) };
const env = { DB, OWNER_PASSWORD: "lola-secret-1" };
const raw = (m, path, cookie, body, ip = "1.1.1.1") => worker.fetch(new Request("https://a.example/api/" + path, { method: m, body: body && JSON.stringify(body), headers: { "cf-connecting-ip": ip, ...(cookie && { cookie }), ...(body && { "content-type": "application/json" }) } }), env);
const st = async (...a) => (await raw(...a)).status;
const get = async (path, c) => { const r = await raw("GET", path, c); assert.equal(r.status, 200, path); return r.json(); };
const signIn = async (password, ip) => { const r = await raw("POST", "login", null, { password }, ip); assert.equal(r.status, 200, "login " + password); const sc = r.headers.get("set-cookie"); assert.match(sc, /HttpOnly; Secure; SameSite=Strict/); return sc.split(";")[0]; };

// Pay rules
assert.equal(commission(1000, "in", "shop"), 400);
assert.equal(commission(1000, "out", "shop"), 300);
assert.equal(commission(1000, "out", "outbound"), 500);
assert.equal(commission(550, "in", "outbound"), 275);
const p = pay([
  { day: "d1", therapist: "Ana", price: 1000, commission: 300 }, { day: "d1", therapist: "Ana", price: 500, commission: 150 }, { day: "d2", therapist: "Ana", price: 1000, commission: 500 },
  { day: "d1", therapist: "Bea", price: 500, commission: 200 }, { day: "d1", therapist: "Bea", price: 500, commission: 200, void: true },
], [{ therapist: "Bea", amount: 150 }], [{ name: "Ana", role: "out" }, { name: "Bea", role: "in" }]);
assert.deepEqual(p.map(r => [r.name, r.clients, r.commission, r.allowance, r.penalties, r.total]), [["Ana", 3, 950, 300, 0, 1250], ["Bea", 1, 200, 0, 150, 50]]);
// Marked in with no customer still earns the stay-out allowance; d1 is not counted twice
const pa = pay([{ day: "d1", therapist: "Ana", price: 500, commission: 150 }], [], [{ name: "Ana", role: "out", active: true }, { name: "Cy", role: "out" }],
  [{ day: "d1", names: ["Ana"] }, { day: "d3", names: ["Ana", "Cy"] }]);
assert.deepEqual(pa.map(r => [r.name, r.days, r.allowance, r.total]), [["Ana", 2, 300, 450], ["Cy", 1, 150, 150]]);

// Business day rolls at 6 AM Manila: 1:30 AM on the 14th still counts as the 13th
assert.equal(businessDay(Date.parse("2026-12-13T17:30:00Z")), "2026-12-13");
assert.equal(businessDay(Date.parse("2026-12-13T22:00:00Z")), "2026-12-14");
console.log("rules ok");

// Sign-in
assert.equal(await st("GET", "pos"), 401);
assert.equal(await st("GET", "pos", "bw=" + "x".repeat(40)), 401);
assert.equal(await st("POST", "login", null, { password: "nope" }), 401);
assert.equal(await st("POST", "login", null, { password: "" }), 401); // no cashier password set yet, empty never matches
const boss = await signIn("lola-secret-1");
assert.equal((await get("me", boss)).role, "owner");
// Too many wrong passwords from one address locks it for a while; other addresses still work
for (let i = 0; i < 8; i++) await raw("POST", "login", null, { password: "guess" + i }, "6.6.6.6");
assert.equal(await st("POST", "login", null, { password: "lola-secret-1" }, "6.6.6.6"), 429);
await signIn("lola-secret-1", "7.7.7.7");
console.log("login ok");

// Owner sets up the shop and the cashier password
assert.equal(await st("PUT", "services/swedish", boss, { name: "Swedish massage", price: 500, ext30: 250 }), 204);
assert.equal(await st("PUT", "services/old", boss, { name: "Old", price: 1, active: false }), 204);
assert.equal(await st("PUT", "employees/ana", boss, { name: "Ana", role: "out" }), 204);
assert.equal(await st("PUT", "employees/bea", boss, { name: "Bea", role: "in" }), 204);
assert.equal(await st("PUT", "employees/cy", boss, { name: "Cy", role: "cashier" }), 204);
assert.equal(await st("PUT", "employees/dan", boss, { name: "Dan", role: "misc" }), 204);
assert.equal(await st("PUT", "employees/eve", boss, { name: "Eve", role: "in", active: false }), 204);
assert.equal(await st("PUT", "employees/x", boss, { name: "X", role: "boss" }), 400);
assert.equal(await st("PUT", "employees/x", boss, { role: "in" }), 400);
assert.equal(await st("PUT", "gifts/C1", boss, { type: "Classic", value: 400, status: "active" }), 204);
assert.equal(await st("PUT", "secrets/x", boss, {}), 404);
assert.equal(await st("PUT", "services/x", boss, [1]), 400);
assert.equal((await worker.fetch(new Request("https://a.example/api/services/x", { method: "PUT", body: "{}", headers: { cookie: boss, "content-type": "text/plain" } }), env)).status, 415);
assert.equal(await st("PUT", "cashier-password", boss, { password: "123" }), 400);
assert.equal(await st("PUT", "cashier-password", boss, { password: "shop2026" }), 204);
const cash = await signIn("shop2026");
assert.equal((await get("me", cash)).role, "cashier");

// The cashier only gets the POS
const pos = await get("pos", cash);
assert.deepEqual(pos.services, [{ id: "swedish", name: "Swedish massage", price: 500, group: "", mins: 90, ext30: 250 }]);
assert.deepEqual(pos.open, []);
assert.deepEqual(pos.therapists.map(t => t.name).sort(), ["Ana", "Bea"]); // only active therapists, not cashier, misc or removed
assert.deepEqual(pos.therapists.map(t => Object.keys(t)), [["id", "name"], ["id", "name"]]); // no role, so no pay rate
for (const path of ["report?from=2026-01-01&to=2026-12-31", "services", "employees", "gifts", "expenses", "history", "penalties", "backup"])
  assert.equal(await st("GET", path, cash), 403, path);
assert.equal(await st("PUT", "services/swedish", cash, { name: "Swedish massage", price: 1 }), 403);
assert.equal(await st("PUT", "cashier-password", cash, { password: "takeover" }), 403);
console.log("cashier locked out ok");

// Selling: price comes from the menu and commission from the pay rules, never from the phone
assert.equal(await st("POST", "sales", cash, { service: "old", therapist: "ana", pay: "cash" }), 400);
assert.equal(await st("POST", "sales", cash, { service: "swedish", therapist: "nobody", pay: "cash" }), 400);
assert.equal(await st("POST", "sales", cash, { service: "swedish", therapist: "ana", pay: "bitcoin" }), 400);
const s1 = (await (await raw("POST", "sales", cash, { service: "swedish", therapist: "ana", pay: "gcash", price: 1, commission: 0 })).json()).id;
await raw("POST", "sales", cash, { service: "swedish", therapist: "ana", pay: "cash", where: "outbound" });
assert.equal(await st("POST", "sales", cash, { service: "swedish", therapist: "cy", pay: "cash" }), 400); // cashier is not a therapist
assert.equal(await st("POST", "sales", cash, { service: "swedish", therapist: "eve", pay: "cash" }), 400); // removed
assert.equal(await st("POST", "sales", cash, { service: "swedish", therapist: "bea", pay: "gift", gift: "C9" }), 400);
const s3 = (await (await raw("POST", "sales", cash, { service: "swedish", therapist: "bea", pay: "gift", gift: "c1" })).json()).id;
assert.equal(await st("POST", "sales", cash, { service: "swedish", therapist: "bea", pay: "gift", gift: "C1" }), 409);
// Couple booking: two services, two therapists, one order
assert.equal(await st("POST", "sales", cash, { items: [], pay: "cash" }), 400);
assert.equal(await st("POST", "sales", cash, { items: [{ service: "swedish", therapist: "ana" }, { service: "swedish", therapist: "cy" }], pay: "cash" }), 400);
const couple = await (await raw("POST", "sales", cash, { items: [{ service: "swedish", therapist: "ana" }, { service: "swedish", therapist: "bea" }], pay: "card" })).json();
assert.equal(couple.ids.length, 2);
// Senior/PWD: 10% off, ID number required, commission on the discounted price
assert.equal(await st("POST", "sales", cash, { items: [{ service: "swedish", therapist: "bea", disc: "senior" }], pay: "cash" }), 400);
const sen = await (await raw("POST", "sales", cash, { items: [{ service: "swedish", therapist: "bea", disc: "senior", idNo: "SC-12345" }], pay: "cash" })).json();
const senSale = (await get(`report?from=${businessDay()}&to=${businessDay()}`, boss)).sales.find(s => s.id === sen.id);
assert.deepEqual([senSale.price, senSale.list, senSale.commission, senSale.disc, senSale.idNo], [450, 500, 180, "senior", "SC-12345"]);
assert.equal(await st("POST", `sales/${sen.id}/void`, cash, {}), 400); // the cashier must say why
assert.equal(await st("POST", `sales/${sen.id}/void`, cash, { reason: "Wrong service" }), 204); // keep the rest of the test's totals unchanged
const today = (await get("pos", cash)).sales;
assert.equal(today.length, 6); // includes the voided senior sale
assert.equal(sql.prepare("SELECT json_extract(data, '$.voidReason') r FROM docs WHERE id = ?").get(sen.id).r, "Wrong service");
assert.equal(today.filter(s => s.order === couple.order).length, 2);
assert.ok(today.every(s => !("commission" in s)));

const day = businessDay(), report = await get(`report?from=${day}&to=${day}`, boss);
assert.deepEqual(report.sales.filter(s => !s.void).map(s => [s.price, s.commission, s.where]).sort(), [[500, 150, "shop"], [500, 150, "shop"], [500, 200, "shop"], [500, 200, "shop"], [500, 250, "outbound"]]);
assert.deepEqual(report.pay.find(r => r.name === "Ana"), { name: "Ana", role: "out", days: 1, clients: 3, sales: 1500, commission: 550, allowance: 150, penalties: 0, total: 700 });
assert.equal((await get("gifts", boss))[0].status, "used");
// Marking someone in on a day with no customer pays the stay-out allowance; only the owner can
assert.equal(await st("PUT", "attendance/" + day, cash, { day, names: ["Ana"] }), 403);
assert.equal(await st("PUT", "attendance/2026-01-05", boss, { day: "2026-01-05", names: ["Ana"] }), 204);
assert.equal((await get("report?from=2026-01-05&to=2026-01-05", boss)).pay[0].allowance, 150);

// Void frees the gift certificate; the cashier can't void another day's sale
assert.equal(await st("POST", `sales/${s3}/void`, cash, { reason: "Customer left" }), 204);
assert.equal((await get("gifts", boss))[0].status, "active");
sql.prepare("UPDATE docs SET data = json_set(data, '$.day', '2026-01-01') WHERE id = ?").run(s1);
assert.equal(await st("POST", `sales/${s1}/void`, cash, { reason: "x" }), 403);
assert.equal(await st("POST", `sales/${s1}/void`, boss, {}), 204);
// Start a massage, then pay at the end: in progress until paid, with the service time for "Busy until"
assert.equal(await st("POST", "open", cash, { items: [{ service: "swedish", therapist: "cy" }] }), 400);
// The customer's name rides along from the started massage to the sale
const opn = (await (await raw("POST", "open", cash, { items: [{ service: "swedish", therapist: "ana", customer: "  Mrs. Tan " }] })).json()).id;
assert.equal((await get("pos", cash)).open[0].items[0].customer, "Mrs. Tan");
assert.equal(await st("DELETE", "open/" + opn, cash), 204);
const named = (await (await raw("POST", "sales", cash, { items: [{ service: "swedish", therapist: "ana", customer: "Mr. Cruz" }], pay: "card" })).json()).id;
assert.equal((await get("pos", cash)).sales.find(s => s.id === named).customer, "Mr. Cruz");
assert.equal(await st("POST", `sales/${named}/void`, cash, { reason: "test" }), 204);
const op = (await (await raw("POST", "open", cash, { items: [{ service: "swedish", therapist: "ana" }], where: "outbound" })).json()).id;
const inprog = (await get("pos", cash)).open;
assert.deepEqual(inprog.map(o => [o.id, o.where, o.items[0].who, o.items[0].mins]), [[op, "outbound", "Ana", 90]]);
assert.equal(await st("POST", "sales", cash, { items: inprog[0].items, where: "outbound", pay: "cash", open: op }), 201);
assert.deepEqual((await get("pos", cash)).open, []);
assert.equal(sql.prepare("SELECT json_extract(data, '$.start') s FROM docs WHERE col = 'sales' AND json_extract(data, '$.start') IS NOT NULL").all().length, 1); // keeps when it started
const op2 = (await (await raw("POST", "open", cash, { items: [{ service: "swedish", therapist: "bea" }] })).json()).id;
assert.equal(await st("DELETE", "open/" + op2, cash), 204); // cancelled
// Longer massages: Swedish +30 min costs 250, add-ons up to +120 min; a started one can be made longer, and is paid at that length
assert.equal(await st("POST", "open", cash, { items: [{ service: "swedish", therapist: "ana", ext: 150 }] }), 400); // more than +120 min
const opL = (await (await raw("POST", "open", cash, { items: [{ service: "swedish", therapist: "ana", ext: 30 }] })).json()).id;
assert.equal((await get("pos", cash)).open.find(o => o.id === opL).items[0].mins, 120);
assert.equal(await st("POST", `open/${opL}/hours`, cash, { item: 0, ext: 60 }), 204);
assert.equal(await st("POST", `open/${opL}/hours`, cash, { item: 0, ext: 45 }), 400);
const lo = (await get("pos", cash)).open.find(o => o.id === opL);
assert.deepEqual([lo.items[0].mins, lo.items[0].ext], [150, 60]);
const long = await (await raw("POST", "sales", cash, { items: lo.items, pay: "cash", open: opL })).json();
const longSale = (await get(`report?from=${businessDay()}&to=${businessDay()}`, boss)).sales.find(s => s.id === long.id);
assert.deepEqual([longSale.service, longSale.price, longSale.startedAs || ""], ["Swedish massage · 2.5 hrs", 1000, ""]);
assert.equal(await st("POST", `sales/${long.id}/void`, cash, { reason: "test" }), 204);
// Student: 5% off on the longer price, ID needed
const stu = await (await raw("POST", "sales", cash, { items: [{ service: "swedish", therapist: "ana", ext: 30, disc: "student", idNo: "USC-1" }], pay: "cash" })).json();
assert.equal((await get("pos", cash)).sales.find(s => s.id === stu.id).price, 713); // 750 less 5%
assert.equal(await st("POST", `sales/${stu.id}/void`, cash, { reason: "test" }), 204);
assert.deepEqual((await get("pos", cash)).open, []);
// A cancelled massage stays on the owner's report, with who cancelled it
assert.deepEqual((await get(`report?from=${day}&to=${day}`, boss)).cancelled.filter(c => c.id === op2).map(c => [c.id, c.by, c.items[0].who]), [[op2, "cashier", "Bea"]]);
// Paid the same as started: no flag. Paid as something else (here another therapist): the sale says what it started as
const flagged = () => sql.prepare("SELECT json_extract(data, '$.startedAs') a FROM docs WHERE col = 'sales' AND json_extract(data, '$.startedAs') IS NOT NULL").all().map(r => r.a);
assert.deepEqual(flagged(), []);
const op3 = (await (await raw("POST", "open", cash, { items: [{ service: "swedish", therapist: "ana" }] })).json()).id;
assert.equal(await st("POST", "sales", cash, { items: [{ service: "swedish", therapist: "bea" }], pay: "cash", open: op3 }), 201);
assert.deepEqual(flagged(), ["Swedish massage (Ana)"]);
assert.equal(await st("GET", "open", cash), 403);
// Reservations: the owner books, the cashier only reads
const rv = { day: "2026-12-24", time: "15:30", customer: "Mrs. Lim", service: "swedish", therapist: "ana", people: 2, note: "Couple" };
assert.equal(await st("PUT", "reservations/r1", cash, rv), 403);
assert.equal(await st("PUT", "reservations/r1", boss, { ...rv, time: "3pm" }), 400);
assert.equal(await st("PUT", "reservations/r1", boss, rv), 204);
assert.deepEqual((await get("reservations?from=2026-12-01&to=2026-12-31", cash)).map(r => [r.customer, r.time, r.serviceName, r.who, r.people]), [["Mrs. Lim", "15:30", "Swedish massage", "Ana", 2]]);
// The red count on the POS: bookings from today on carry when they were made; cancelled and past ones don't ring
const ahead = businessDay(Date.now() + 5 * 864e5), bk = async () => (await get("pos", cash)).booked.map(r => r.id);
assert.equal(await st("PUT", "reservations/n1", boss, { ...rv, day: ahead }), 204);
assert.equal(await st("PUT", "reservations/n2", boss, { ...rv, day: "2020-01-01" }), 204);
assert.ok((await bk()).includes("n1") && !(await bk()).includes("n2"));
assert.ok(Date.parse((await get("pos", cash)).booked.find(r => r.id === "n1").created) > Date.now() - 6e4);
assert.equal(await st("POST", "reservations/n1/cancel", boss, {}), 204);
assert.ok(!(await bk()).includes("n1"));
// ---------- Attendance ----------
{
  // Who is it: a weak match counts only when it is far ahead of the next person
  const v = (x, y = 0) => [x, y, Math.sqrt(1 - x * x - y * y)], ask = (x, y) => who([1, 0, 0], [{ faces: [v(x)] }, { faces: [v(y)] }]).sure;
  assert.deepEqual([ask(0.45, 0.39), ask(0.45, 0.42), ask(0.38, 0.2), ask(0.38, 0.3), ask(0.35, 0)], [true, false, true, false, false]);
  const realNow = Date.now, at = iso => { Date.now = () => Date.parse(iso); }; // Manila is +08:00
  const D = "2027-02-10", E = "2027-02-11"; // two business days; sessions last 60 days, so still signed in
  const face = n => Array.from({ length: 128 }, (_, i) => Math.sin((i + 1) * (n + 1) * 1.7)); // made-up faces that don't resemble each other
  const near = (n, k = 0.1) => face(n).map((x, i) => x + k * Math.cos(i * 3.1)); // the same person, seen again
  const clock = (c, b) => raw("POST", "clock", c, b), code = async (c, b) => (await clock(c, b)).status;
  const scan = (kind, n, side = near(n, 0.3)) => ({ act: "scan", kind, face: near(n), side, live: 0.7 });
  const docs = async (from = D, to = from) => Object.fromEntries((await get(`clock?from=${from}&to=${to}`, boss)).map(c => [c.name + (from === to ? "" : c.day), c]));
  at(`${D}T12:00:00+08:00`);
  // Adding a face: only the person the owner picked, only for 30 minutes, never someone else's face
  assert.equal(await st("PUT", "faces/ana", cash, { faces: [face(1), near(1), near(1)] }), 403);
  assert.equal(await st("POST", "faces/ana/ask", cash, {}), 403);
  assert.equal(await st("POST", "faces/dan/ask", boss, {}), 400); // cleaner: no attendance
  assert.equal(await st("POST", "faces/ana/ask", boss, {}), 204);
  assert.deepEqual([(await get("pos", cash)).addFace.id, (await get("pos", cash)).addFace.name], ["ana", "Ana"]);
  assert.equal(await st("PUT", "faces/bea", cash, { faces: [face(1), near(1), near(1)] }), 403);
  assert.equal(await st("PUT", "faces/ana", cash, { faces: [[1, 2], [3], []] }), 400);
  assert.equal(await st("PUT", "faces/ana", cash, { faces: [face(1), near(1), near(1)] }), 204);
  assert.equal((await get("pos", cash)).addFace, null);
  assert.equal(await st("PUT", "faces/ana", cash, { faces: [face(2), near(2), near(2)] }), 403); // used up
  assert.equal(await st("POST", "faces/bea/ask", boss, {}), 204);
  assert.equal(await st("PUT", "faces/bea", cash, { faces: [near(1), near(1), near(1)] }), 409); // Ana's face again
  // Two people who look alike: the owner sees who it looked like and allows that one pair, only that pair
  assert.equal((await get("faces", boss)).find(f => f.id === "bea").like, "ana"); assert.equal((await get("faces", boss)).find(f => f.id === "bea").at, undefined);
  assert.equal(await st("POST", "faces/bea/ask", cash, { apart: "ana" }), 403); assert.equal(await st("POST", "faces/bea/ask", boss, { apart: "cy" }), 409);
  const twin = near(1, 0.6); // like Ana, but not the same numbers
  assert.equal(await st("POST", "faces/bea/ask", boss, {}), 204); assert.equal(await st("PUT", "faces/bea", cash, { faces: [twin, twin, twin] }), 409); // a plain new try stays refused
  assert.equal(await st("POST", "faces/bea/ask", boss, { apart: "ana" }), 204); assert.equal(await st("PUT", "faces/bea", cash, { faces: [twin, twin, twin] }), 204);
  assert.equal((await get("faces", boss)).find(f => f.id === "bea").like, undefined);
  assert.equal((await (await clock(cash, { act: "scan", kind: "in", face: twin, side: twin })).json()).id, "bea"); assert.equal(await st("POST", "clock", cash, { act: "undo", employee: "bea" }), 204);
  assert.equal((await (await clock(cash, scan("in", 1))).json()).id, "ana"); assert.equal(await st("POST", "clock", cash, { act: "undo", employee: "ana" }), 204);
  assert.equal(await st("DELETE", "faces/bea", boss), 204); assert.equal(await st("POST", "faces/bea/ask", boss, {}), 204);
  at(`${D}T12:31:00+08:00`); assert.equal(await st("PUT", "faces/bea", cash, { faces: [face(2), near(2), near(2)] }), 403); // too late
  assert.equal(await st("POST", "faces/bea/ask", boss, {}), 204); assert.equal(await st("POST", "faces/bea/no", cash, {}), 204); // said no
  assert.equal((await get("pos", cash)).addFace, null);
  for (const [id, n] of [["bea", 2], ["cy", 3]]) { await raw("POST", `faces/${id}/ask`, boss, {}); assert.equal(await st("PUT", "faces/" + id, cash, { faces: [face(n), near(n), near(n)] }), 204); }
  // Saved faces never leave the server
  assert.deepEqual((await get("faces", boss)).map(f => Object.keys(f)), [["id", "at"], ["id", "at"], ["id", "at"]]);
  assert.equal(await st("GET", "faces", cash), 403); assert.equal(await st("GET", `clock?from=${D}&to=${D}`, cash), 403);
  assert.ok(!("faces" in await get("backup", boss)) && "clock" in await get("backup", boss));
  assert.deepEqual((await get("pos", cash)).staff.map(p => [p.name, p.job]), [["Ana", "Therapist"], ["Bea", "Therapist"], ["Cy", "Receptionist"]]);

  // Time In: the server says who it is and when
  const r1 = await clock(cash, { ...scan("in", 1), at: "2020-01-01" }); assert.equal(r1.status, 201);
  assert.deepEqual(await r1.json(), { id: "ana", name: "Ana", at: `${D}T04:31:00.000Z`, in: `${D}T04:31:00.000Z` });
  at(`${D}T13:00:00+08:00`);
  assert.deepEqual((await (await clock(cash, scan("in", 1))).json()), { id: "ana", name: "Ana", at: `${D}T04:31:00.000Z`, already: true }); // first in
  assert.equal(await code(cash, scan("in", 9)), 404); // a stranger
  assert.equal(await code(cash, scan("in", 2, near(3))), 404); // the face changed between the two looks
  assert.equal(await code(cash, { ...scan("in", 2), face: "x" }), 400);
  assert.equal(await code(cash, { act: "in", employee: "bea" }), 400);
  // "Not me" within a minute takes it back and stays on record
  assert.equal(await code(cash, scan("in", 2)), 201);
  assert.equal(await code(cash, { act: "undo", employee: "bea" }), 204);
  assert.equal((await docs()).Bea.in, undefined); assert.equal((await docs()).Bea.log[0].why, "Not me");
  assert.equal(await code(cash, { act: "undo", employee: "ana" }), 409); // too late
  // The scan failed: the time waits, and counts from when they asked
  assert.equal(await code(cash, { act: "ask", kind: "in", employee: "dan" }), 400);
  assert.equal(await code(cash, { act: "ask", kind: "out", employee: "bea" }), 409); // not in
  assert.equal(await code(cash, { act: "ask", kind: "in", employee: "bea" }), 201);
  assert.equal(await st("POST", "clock/bea/answer", cash, { day: D, kind: "in", yes: true }), 403);
  assert.equal(await st("PUT", "clock/bea", cash, { day: D, in: "12:00", why: "x" }), 403);
  at(`${D}T15:00:00+08:00`);
  assert.equal(await st("POST", "clock/bea/answer", boss, { day: D, kind: "in", yes: true }), 204);
  assert.equal(await st("POST", "clock/bea/answer", boss, { day: D, kind: "in", yes: true }), 409);
  assert.deepEqual((await docs()).Bea.in, { at: `${D}T05:00:00.000Z`, how: "approved" });

  // Two shifts: Time Out opens at 9 PM for the early shift, at 2 AM for the late shift (no shift set = late)
  at(`${D}T20:59:00+08:00`); assert.equal(await code(cash, scan("out", 2)), 403); assert.equal((await get("pos", cash)).outOpen, false);
  at(`${D}T21:30:00+08:00`); assert.equal((await get("pos", cash)).outOpen, true);
  assert.equal(await code(cash, scan("out", 2)), 403); // Bea is on the late shift
  // D is a Wednesday. The owner puts Bea on the early shift that day, for the week of Monday 2027-02-08
  const week = l => ({ set: { bea: l } }), late7 = Array(7).fill("late");
  assert.equal(await st("PUT", "shifts/2027-02-08", cash, week(late7)), 403); // only the owner
  assert.equal(await st("PUT", "shifts/2027-02-01", boss, week(["late", "late", "early", "late", "late", "late", "late"])), 204); // an earlier week, copied forward
  assert.equal((await get("pos", cash)).staff.find(p => p.id === "bea").shift, "early");
  assert.equal(await st("PUT", "shifts/2027-02-08", boss, week(late7)), 204); // this week set: it wins
  assert.equal((await get("pos", cash)).staff.find(p => p.id === "bea").shift, "late");
  assert.equal(await st("PUT", "shifts/2027-02-08", boss, week(["late", "late", "early", "late", "late", "late", "late"])), 204);
  assert.equal(await code(cash, scan("out", 1)), 403); // Ana: nothing set, so late
  assert.equal(await code(cash, { ...scan("out", 2), shift: "late" }), 403); // the late shift's Time Out is still locked
  assert.equal(await code(cash, { ...scan("out", 2), shift: "early" }), 201);
  assert.equal(await code(cash, { act: "undo", employee: "bea" }), 204);
  assert.equal(await st("PUT", "shifts/2027-02-08", boss, week(late7)), 204);
  assert.equal(shiftOf([{ id: "2027-02-08", set: { bea: ["early", "late", "late", "late", "late", "late", "late"] } }], "bea", "2027-02-15"), "early"); // a later Monday copies it
  assert.equal(shiftOf([], "bea", "2027-02-15"), "late");
  // Time Out is locked until 2 AM; leaving early asks the owner; Time In is locked after closing
  at(`${E}T01:59:00+08:00`);
  assert.equal(await code(cash, scan("out", 1)), 403); assert.equal((await get("pos", cash)).closed, false);
  assert.equal(await code(cash, { act: "ask", kind: "out", employee: "bea" }), 201);
  assert.equal(await st("POST", "clock/bea/answer", boss, { day: D, kind: "out", yes: false }), 204);
  assert.equal((await docs()).Bea.out, undefined); assert.equal((await docs()).Bea.log.at(-1).why, "Rejected");
  const allowance = async (from, to = from) => (await get(`report?from=${from}&to=${to}`, boss)).pay.find(p => p.name === "Ana")?.allowance || 0;
  assert.equal(await allowance(D), 0); // in but not out: no allowance yet
  at(`${E}T02:00:00+08:00`);
  assert.equal(await code(cash, scan("in", 3)), 403); assert.equal((await get("pos", cash)).closed, true);
  assert.equal(await code(cash, scan("out", 3)), 409); // Cy never timed in
  assert.equal(await code(cash, scan("out", 1)), 201);
  at(`${E}T02:10:00+08:00`); assert.equal(await code(cash, { ...scan("out", 1), shift: "early" }), 201); // last out; tapping the other shift's button is fine once their own shift is over
  assert.equal((await docs()).Ana.out.at, `${D}T18:10:00.000Z`);
  assert.equal(await allowance(D), 150); // no customer that day, a correct Time In and Time Out
  // Not doubled by the owner's own mark, and a stay-in therapist gets none
  await raw("PUT", "attendance/" + D, boss, { day: D, names: ["Ana"] }); assert.equal(await allowance(D), 150); await raw("DELETE", "attendance/" + D, boss);
  // "Not me" on the second Time Out goes back to the first
  assert.equal(await code(cash, { act: "undo", employee: "ana" }), 204); assert.equal((await docs()).Ana.out.at, `${D}T18:00:00.000Z`);

  // Asked to leave early, then stayed and scanned: the old request is gone. A rejected Time In takes its Time Out request along
  at(`${E}T12:00:00+08:00`); assert.equal(await code(cash, { ...scan("in", 2), shift: "early" }), 201);
  { const b = (await get("pos", cash)).staff.find(p => p.id === "bea"); assert.deepEqual([b.shift, b.plan], ["early", "late"]); } // what she tapped wins over the plan
  assert.equal(await code(cash, { act: "ask", kind: "in", employee: "cy" }), 201);
  at(`${E}T23:00:00+08:00`); for (const employee of ["bea", "cy"]) assert.equal(await code(cash, { act: "ask", kind: "out", employee }), 201);
  assert.equal(await st("POST", "clock/cy/answer", boss, { day: E, kind: "out", yes: true }), 409);
  assert.equal(await st("POST", "clock/cy/answer", boss, { day: E, kind: "in", yes: false }), 204); assert.deepEqual((await docs(E)).Cy.ask, {});
  at("2027-02-12T02:05:00+08:00"); assert.equal(await code(cash, scan("out", 2)), 201); assert.deepEqual((await docs(E)).Bea.ask, {});
  assert.equal(await st("POST", "clock/bea/answer", boss, { day: E, kind: "out", yes: true }), 409);
  // The owner corrects a time; the old one, the new one and why are kept
  at("2027-02-12T14:00:00+08:00");
  const fix = b => st("PUT", "clock/ana", boss, { day: D, why: "Wrong time", ...b });
  assert.equal(await fix({ in: "11:42", out: "02:05", why: "" }), 400);
  assert.equal(await fix({ in: "", out: "02:05" }), 400);
  assert.equal(await fix({ in: "03:00", out: "13:00" }), 400); // 3 AM is the end of that day
  assert.equal(await fix({ in: "25:00" }), 400);
  assert.equal(await fix({ in: "15:00", day: "2027-02-12" }), 400); // not yet
  assert.equal(await fix({ in: "12:31", out: "02:05" }), 204);
  let a1 = (await docs()).Ana; assert.equal(a1.in.how, "face"); // untouched times stay as scanned
  assert.deepEqual([a1.out, a1.log.at(-1).from, a1.log.at(-1).to, a1.log.at(-1).by], [{ at: `${D}T18:05:00.000Z`, how: "owner" }, `${D}T18:00:00.000Z`, `${D}T18:05:00.000Z`, "owner"]);
  assert.equal(await fix({ in: "12:31", out: "" }), 204); assert.equal(await allowance(D), 0);
  assert.equal(await st("PUT", "clock/nobody", boss, { day: D, in: "12:00", why: "x" }), 400);
  // Day off: no Time In by scan, so no allowance, unless the owner approves. Pay already earned stays. 2027-02-12 is a Friday (5)
  const W = "2027-02-12", ana = b => st("PUT", "employees/ana", boss, { name: "Ana", role: "out", ...b });
  assert.equal(await fix({ in: "12:31", out: "02:05" }), 204);
  assert.equal(await ana({ off: [5, 5, 9, "x", 3], offDates: ["nope", W] }), 204);
  assert.deepEqual((await get("employees", boss)).find(e => e.id === "ana").off, [5, 3]); // 3: Wednesday, the day already worked
  assert.equal(await allowance(D), 150);
  assert.equal((await get("pos", cash)).staff.find(s => s.id === "ana").off, true);
  assert.equal(await code(cash, scan("in", 1)), 403); assert.equal(await allowance(W), 0);
  assert.equal(await ana({ off: [4], offDates: [W] }), 204); assert.equal(await code(cash, scan("in", 1)), 403); // a single date
  assert.equal(await st("PUT", "employees/ana", cash, { name: "Ana", role: "out" }), 403);
  assert.equal(await code(cash, { act: "ask", kind: "in", employee: "ana" }), 201);
  assert.equal(await st("POST", "clock/ana/answer", boss, { day: W, kind: "in", yes: true }), 204);
  at("2027-02-13T02:05:00+08:00"); assert.equal(await code(cash, scan("out", 1)), 201); assert.equal(await allowance(W), 150);
  at("2027-02-13T02:06:00+08:00"); assert.equal(await ana({}), 204); assert.equal((await get("pos", cash)).staff.find(s => s.id === "ana").off, false);
  at("2027-02-13T14:00:00+08:00");
  // Someone who leaves has their face deleted, but keeps the pay already earned
  assert.equal(await fix({ in: "12:31", out: "02:05" }), 204);
  assert.equal(await st("PUT", "employees/ana", boss, { name: "Ana", role: "out", active: false }), 204);
  assert.deepEqual((await get("faces", boss)).map(f => f.id).sort(), ["bea", "cy"]); assert.equal(await allowance(D), 150);
  assert.equal(await code(cash, scan("in", 1)), 404);
  assert.equal(await st("PUT", "employees/ana", boss, { name: "Ana", role: "out" }), 204);
  Date.now = realNow;
  console.log("attendance ok");
}
// Every answer names the running deploy, so open screens can reload after an update
env.VERSION = { id: "v1" }; assert.equal((await raw("GET", "me", cash)).headers.get("x-version"), "v1"); delete env.VERSION;
assert.equal(await st("POST", "reservations/r1/cancel", cash, { reason: "x" }), 403);
assert.equal(await st("PUT", "reservations/r2", boss, { ...rv, therapist: undefined, therapists: ["ana", "", "bea"], people: 3 }), 204);
assert.deepEqual((await get("reservations?from=2026-12-24&to=2026-12-24", cash)).find(r => r.id === "r2").who, "Ana, any, Bea");
assert.equal(await st("POST", "reservations/r1/cancel", boss, { reason: "Customer called" }), 204);
assert.equal((await get("reservations?from=2026-12-01&to=2026-12-31", cash)).find(r => r.id === "r1").cancelled.reason, "Customer called");
assert.equal(await st("POST", "reservations/nope/cancel", boss, {}), 404);
console.log("sales ok");

// A new cashier password signs out old cashier devices, not the owner; logout ends a session
assert.equal(await st("PUT", "cashier-password", boss, { password: "newpass99" }), 204);
assert.equal(await st("GET", "pos", cash), 401);
assert.equal(await st("POST", "login", null, { password: "shop2026" }, "2.2.2.2"), 401);
assert.equal(await st("GET", "pos", boss), 200);
const boss2 = await signIn("lola-secret-1", "3.3.3.3");
assert.equal(await st("POST", "logout", boss2, {}), 204);
assert.equal(await st("GET", "me", boss2), 401);
// Changing the OWNER_PASSWORD secret signs out owner devices
env.OWNER_PASSWORD = "changed-pass";
assert.equal(await st("GET", "me", boss), 401);
// API answers are never cached
assert.equal((await raw("GET", "me", boss2)).headers.get("cache-control"), null); // signed out: plain 401
{ const b = await signIn("changed-pass", "4.4.4.4"), r = await raw("GET", "me", b); assert.equal(r.headers.get("cache-control"), "no-store");
  // Guesses spread over many addresses still hit a shared limit; signed-in devices keep working
  for (let i = 0; i < 40; i++) await raw("POST", "login", null, { password: "spray" + i }, "9.9." + i + ".1");
  assert.equal(await st("POST", "login", null, { password: "changed-pass" }, "5.5.5.5"), 429);
  assert.equal(await st("GET", "me", b), 200); }
assert.equal(await st("PUT", "cashier-password", null, { password: "short1" }), 401);
console.log("all ok");
// A missing secret says so instead of "wrong password"
{ const r = await worker.fetch(new Request("http://x/api/login", { method: "POST", body: JSON.stringify({ password: "x" }), headers: { "content-type": "application/json" } }), { DB }); if (r.status !== 503) throw new Error("missing secret should be 503, got " + r.status); console.log("missing secret ok"); }
// Cloudflare joins a header that two matching blocks both set, and browsers then apply the stricter one: that blocked the face scan on the live site.
// "! Header" only drops what an earlier block set, and blocks run in the order of their paths, so "/" can't drop anything from "/*"
{ const rules = {}; let at;
  for (const l of readFileSync(new URL("./public/_headers", import.meta.url), "utf8").split("\n")) {
    if (/^[/h]/.test(l)) rules[at = l.trim()] = { sets: [], drops: [] };
    else if (/^\s+! /.test(l)) rules[at].drops.push(l.trim().slice(2).toLowerCase());
    else if (/^\s+\S/.test(l)) rules[at].sets.push(l.trim().split(":")[0].toLowerCase());
  }
  const all = rules["/*"].sets;
  assert.ok(all.includes("content-security-policy") && all.includes("permissions-policy"));
  for (const [path, r] of Object.entries(rules)) if (path !== "/*") assert.deepEqual(r.sets.filter(h => all.includes(h) && !(path > "/*" && r.drops.includes(h))), [], path + " repeats a header of /*");
  console.log("headers ok"); }
