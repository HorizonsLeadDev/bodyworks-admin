import worker, { businessDay } from "./worker.js";
import assert from "node:assert";
import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";

// Real SQLite behind the same calls D1 offers (prepare/bind/all/first/run)
const sql = new DatabaseSync(":memory:"); sql.exec(readFileSync(new URL("./schema.sql", import.meta.url), "utf8"));
const DB = { prepare: q => ({ bind: (...a) => ({ all: async () => ({ results: sql.prepare(q).all(...a) }), first: async () => sql.prepare(q).get(...a) ?? null, run: async () => sql.prepare(q).run(...a) }) }) };

const { privateKey, publicKey } = await crypto.subtle.generateKey({ name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1,0,1]), hash: "SHA-256" }, true, ["sign","verify"]);
const jwk = { ...(await crypto.subtle.exportKey("jwk", publicKey)), kid: "k1" };
globalThis.fetch = async () => ({ json: async () => ({ keys: [jwk] }) });
const b64 = x => Buffer.from(x).toString("base64url");
const tok = async (email, aud = "aud1", exp = Date.now()/1000 + 600) => { const h = b64(JSON.stringify({ alg: "RS256", kid: "k1" })), p = b64(JSON.stringify({ aud: [aud], exp, email }));
  return h + "." + p + "." + b64(new Uint8Array(await crypto.subtle.sign("RSASSA-PKCS1-v1_5", privateKey, new TextEncoder().encode(h + "." + p)))); };
const env = { DB, ACCESS_TEAM: "t", ACCESS_AUD: "aud1" };
const call = (m, path, t, body) => worker.fetch(new Request("https://a.example" + path, { method: m, body: body && JSON.stringify(body), headers: { ...(t && { "cf-access-jwt-assertion": t }), ...(body && { "content-type": "application/json" }) } }), env);
const get = async (path, t) => { const r = await call("GET", path, t); assert.equal(r.status, 200, path); return r.json(); };
const st = async (...a) => (await call(...a)).status;

// Business day rolls at 6 AM Manila: 1:30 AM on the 14th still counts as the 13th
assert.equal(businessDay(Date.parse("2026-12-13T17:30:00Z")), "2026-12-13"); // 01:30 Manila, 14th
assert.equal(businessDay(Date.parse("2026-12-13T22:00:00Z")), "2026-12-14"); // 06:00 Manila, 14th

// Sign-in checks
const boss = await tok("boss@example.com");
assert.equal(await st("GET", "/api/pos"), 401);
assert.equal(await st("GET", "/api/pos", await tok("boss@example.com", "other")), 401);
assert.equal(await st("GET", "/api/pos", await tok("boss@example.com", "aud1", 1)), 401);
assert.equal(await st("GET", "/api/pos", boss.slice(0, -4) + "AAAA"), 401);

// First sign-in is the owner, who sets up the menu, therapists and gift certificates
assert.equal((await get("/api/me", boss)).role, "owner");
assert.equal(await st("PUT", "/api/services/swedish", boss, { name: "Swedish massage", price: 500, commission: 150 }), 204);
assert.equal(await st("PUT", "/api/services/old", boss, { name: "Old", price: 1, active: false }), 204);
assert.equal(await st("PUT", "/api/therapists/ana", boss, { name: "Ana" }), 204);
assert.equal(await st("PUT", "/api/gifts/C1", boss, { type: "Classic", value: 400, status: "active" }), 204);
assert.equal(await st("PUT", "/api/expenses/e1", boss, { day: "2026-12-01", cat: "laundry", amount: 589 }), 204);
assert.equal(await st("PUT", "/api/secrets/x", boss, {}), 404);
assert.equal(await st("PUT", "/api/services/x", boss, [1]), 400);
assert.equal((await worker.fetch(new Request("https://a.example/api/services/x", { method: "PUT", body: "{}", headers: { "cf-access-jwt-assertion": boss, "content-type": "text/plain" } }), env)).status, 415);
console.log("owner setup ok");

// A cashier asks, sees nothing until approved, then only the POS
const cash = await tok("cashier@example.com");
assert.equal((await get("/api/me", cash)).status, "new");
assert.equal(await st("GET", "/api/pos", cash), 403);
assert.equal(await st("POST", "/api/request", cash, { name: "" }), 400);
assert.equal(await st("POST", "/api/request", cash, { name: "Lyn" }), 200);
assert.equal(await st("POST", "/api/request", cash, { name: "Again" }), 409);
const cid = (await get("/api/users", boss)).find(u => u.email === "cashier@example.com").id;
const bid = (await get("/api/users", boss)).find(u => u.role === "owner").id;
assert.equal(await st("PUT", "/api/users/" + bid, boss, { status: "rejected" }), 400); // can't lock yourself out
assert.equal(await st("PUT", "/api/users/" + cid, boss, { status: "active" }), 204);
assert.equal((await get("/api/me", cash)).role, "cashier");

const pos = await get("/api/pos", cash);
assert.deepEqual(pos.services, [{ id: "swedish", name: "Swedish massage", price: 500, group: "" }]); // no commission, no inactive
assert.deepEqual(pos.therapists, [{ id: "ana", name: "Ana" }]);

// The cashier can't reach anything on the dashboard
for (const p of ["/api/sales?from=2026-01-01&to=2026-12-31", "/api/services", "/api/therapists", "/api/gifts", "/api/expenses", "/api/history", "/api/users", "/api/backup"])
  assert.equal(await st("GET", p, cash), 403, p);
assert.equal(await st("PUT", "/api/services/swedish", cash, { name: "Swedish massage", price: 1 }), 403);
assert.equal(await st("PUT", "/api/users/" + cid, cash, { status: "active" }), 403);
assert.equal(await st("PUT", "/api/users/" + bid, cash, { status: "rejected" }), 403);
console.log("cashier locked out of dashboard ok");

// Selling: price and commission come from the menu, not the phone
assert.equal(await st("POST", "/api/sales", cash, { service: "old", therapist: "ana", pay: "cash" }), 400);
assert.equal(await st("POST", "/api/sales", cash, { service: "swedish", therapist: "nobody", pay: "cash" }), 400);
assert.equal(await st("POST", "/api/sales", cash, { service: "swedish", therapist: "ana", pay: "bitcoin" }), 400);
const s1 = (await (await call("POST", "/api/sales", cash, { service: "swedish", therapist: "ana", pay: "gcash", price: 1, commission: 0 })).json()).id;
assert.equal(await st("POST", "/api/sales", cash, { service: "swedish", therapist: "ana", pay: "gift", gift: "C9" }), 400);
const s2 = (await (await call("POST", "/api/sales", cash, { service: "swedish", therapist: "ana", pay: "gift", gift: "c1" })).json()).id;
assert.equal(await st("POST", "/api/sales", cash, { service: "swedish", therapist: "ana", pay: "gift", gift: "C1" }), 409); // already used
const today = (await get("/api/pos", cash)).sales;
assert.equal(today.length, 2);
assert.ok(today.every(s => !("commission" in s)));

// Owner sees the full record
const day = businessDay(), report = await get(`/api/sales?from=${day}&to=${day}`, boss);
assert.deepEqual(report.sales.map(s => [s.price, s.commission, s.pay]).sort(), [[500, 150, "gcash"], [500, 150, "gift"]]);
assert.equal((await get("/api/gifts", boss))[0].status, "used");

// Void: frees the gift certificate; cashier can't void another day's sale
assert.equal(await st("POST", `/api/sales/${s2}/void`, cash, {}), 204);
assert.equal((await get("/api/gifts", boss))[0].status, "active");
sql.prepare("UPDATE docs SET data = json_set(data, '$.day', '2026-01-01') WHERE id = ?").run(s1);
assert.equal(await st("POST", `/api/sales/${s1}/void`, cash, {}), 403);
assert.equal(await st("POST", `/api/sales/${s1}/void`, boss, {}), 204);
console.log("sales ok");

const backup = await (await call("GET", "/api/backup", boss)).json();
assert.equal(backup.sales.length, 2);
console.log("all ok");
