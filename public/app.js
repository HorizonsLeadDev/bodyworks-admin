// BodyWorks admin page. The server decides what each role can see; this page only draws it.
const $ = s => document.querySelector(s);
const esc = v => String(v ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const peso = n => "₱" + Math.round(n).toLocaleString("en-PH");
const PAY = { cash: "Cash", gcash: "GCash", card: "Card", gift: "Gift certificate" };
// Expense categories from the owner's sheet
const CATS = ["Salary", "Commission", "Rental", "Electricity (VECO)", "Water (MCWD)", "Laundry", "Detergent", "Consumables", "Equipment", "Hardware materials", "Licensing", "Marketing", "Meetings", "Transportation", "Other"];
// The menu on bodyworkscebu.com, loaded once from Setup
const MENU = [["Swedish massage", 500, "One hour"], ["Dry body massage", 550, "One hour"], ["Aromatherapy massage", 550, "One hour"], ["Foot massage", 500, "One hour"], ["Foot scrub", 550, "One hour"],
  ["Ventosa massage", 1000, "Specialty"], ["Hot stone massage", 1000, "Specialty"], ["Herbal massage", 1000, "Specialty"], ["BodyWorks foot treatment", 750, "Packages"], ["BodyWorks whole body treatment", 1100, "Packages"]];

async function api(method, path, body) {
  const r = await fetch("/api/" + path, { method, headers: body ? { "content-type": "application/json" } : {}, body: body && JSON.stringify(body) });
  if (!r.ok) throw new Error((await r.text()) || r.statusText);
  return r.status === 204 ? null : r.json();
}
const slug = s => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || crypto.randomUUID();

let me, tab;
async function start() {
  try { me = await api("GET", "me"); }
  catch { $("#main").innerHTML = `<div class="center"><h2>Please sign in</h2><p class="muted">Reload the page to get a sign-in code by email.</p></div>`; return; }
  $("#who").textContent = me.email;
  if (me.status === "new") return requestForm();
  if (me.status !== "active") { $("#main").innerHTML = `<div class="center"><h2>Waiting for the owner</h2><p class="muted">The owner needs to approve you. Reload this page after they do.</p></div>`; return; }
  if (me.role === "owner") {
    const tabs = [["sales", "Sales"], ["pos", "POS"], ["expenses", "Expenses"], ["setup", "Setup"]];
    $("#tabs").hidden = false;
    $("#tabs").innerHTML = tabs.map(([k, l]) => `<button data-tab="${k}">${l}</button>`).join("");
    $("#tabs").onclick = e => e.target.dataset.tab && show(e.target.dataset.tab);
    show(location.hash.slice(1) || "sales");
  } else show("pos");
}
function show(t) {
  tab = t; if (me.role === "owner") history.replaceState(null, "", "#" + t);
  document.querySelectorAll("#tabs button").forEach(b => b.dataset.tab === t ? b.setAttribute("aria-current", "page") : b.removeAttribute("aria-current"));
  $("#bar").hidden = t !== "pos"; $("#msg").textContent = "";
  $("#main").onclick = $("#main").onchange = null;
  ({ sales: salesView, pos: posView, expenses: expensesView, setup: setupView })[t]();
}

function requestForm() {
  $("#main").innerHTML = `<form class="center card" id="req"><h2>Ask for access</h2><p class="muted">The owner will see your request.</p><label for="nm">Your name</label><input id="nm" required maxlength="80" autocomplete="name"><p></p><button class="btn">Send request</button></form>`;
  $("#req").onsubmit = async e => { e.preventDefault(); await api("POST", "request", { name: $("#nm").value }); start(); };
}

// ---------- POS (cashier and owner) ----------
let pos, pick = {};
async function posView() {
  pos = await api("GET", "pos"); pos.services.sort((a, b) => a.price - b.price);
  const groups = [...new Set(pos.services.map(s => s.group))];
  $("#main").innerHTML = `
    ${!pos.services.length ? `<div class="card">No services yet. ${me.role === "owner" ? "Add them under Setup." : "Ask the owner to add them."}</div>` : ""}
    <p class="step" id="s1">1. Service</p>
    ${groups.map(g => `${g ? `<h3 class="muted" style="font-size:.9rem;margin:10px 0 6px">${esc(g)}</h3>` : ""}<div class="grid" role="group" aria-labelledby="s1">${pos.services.filter(s => s.group === g).map(s =>
      `<button class="pick" data-k="service" data-v="${esc(s.id)}"><b>${esc(s.name)}</b><span class="n">${peso(s.price)}</span></button>`).join("")}</div>`).join("")}
    <p class="step" id="s2">2. Therapist</p>
    <div class="chips" role="group" aria-labelledby="s2">${pos.therapists.map(t => `<button class="pick" data-k="therapist" data-v="${esc(t.id)}"><b>${esc(t.name)}</b></button>`).join("") || `<span class="muted">No therapists yet.</span>`}</div>
    <p class="step" id="s3">3. Payment</p>
    <div class="chips" role="group" aria-labelledby="s3">${Object.entries(PAY).map(([k, l]) => `<button class="pick" data-k="pay" data-v="${k}"><b>${l}</b></button>`).join("")}</div>
    <div id="giftbox" hidden><label for="gift">Gift certificate code</label><input id="gift" placeholder="e.g. C12" autocapitalize="characters" autocomplete="off"></div>
    <div class="card" style="margin-top:24px"><h2>Today <span class="muted n" style="font-size:.9rem">${pos.day}</span></h2><div id="today"></div></div>`;
  $("#main").onclick = e => {
    const b = e.target.closest(".pick"); if (!b) return;
    pick[b.dataset.k] = b.dataset.v; paint();
  };
  $("#gift").oninput = paint;
  $("#sell").onclick = sell;
  pick = {}; paint(); today();
}
function paint() {
  document.querySelectorAll("#main .pick").forEach(b => b.setAttribute("aria-pressed", pick[b.dataset.k] === b.dataset.v));
  $("#giftbox").hidden = pick.pay !== "gift";
  const svc = pos.services.find(s => s.id === pick.service), ready = svc && pick.therapist && pick.pay && (pick.pay !== "gift" || $("#gift").value.trim());
  $("#sell").disabled = !ready;
  $("#sell").textContent = !svc ? "Pick a service" : !pick.therapist ? "Pick a therapist" : !pick.pay ? "Pick a payment" : !ready ? "Enter the gift code" : `Record sale · ${peso(svc.price)}`;
}
async function sell() {
  const msg = $("#msg"); $("#sell").disabled = true;
  try {
    await api("POST", "sales", { ...pick, gift: $("#gift").value });
    const svc = pos.services.find(s => s.id === pick.service);
    msg.className = "msg ok"; msg.textContent = `Saved: ${svc.name}, ${peso(svc.price)}.`;
    await posView(); scrollTo({ top: 0, behavior: "smooth" });
  } catch (e) { msg.className = "msg err"; msg.textContent = e.message; paint(); }
}
function today() {
  const live = pos.sales.filter(s => !s.void), by = k => live.filter(s => s.pay === k).reduce((a, s) => a + s.price, 0);
  $("#today").innerHTML = !pos.sales.length ? `<p class="muted">No sales yet today.</p>` : `
    <p class="n"><b>${live.length}</b> clients · <b>${peso(live.reduce((a, s) => a + s.price, 0))}</b><br><span class="muted">Cash ${peso(by("cash"))} · GCash ${peso(by("gcash"))} · Card ${peso(by("card"))} · Gift ${peso(by("gift"))}</span></p>
    <ul class="list">${pos.sales.map(s => `<li><div class="grow ${s.void ? "void" : ""}"><b>${esc(s.service)}</b><br><span class="muted">${new Date(s.at).toLocaleTimeString("en-PH", { hour: "numeric", minute: "2-digit", timeZone: "Asia/Manila" })} · ${esc(s.therapist)} · ${PAY[s.pay]}${s.gift ? " " + esc(s.gift) : ""}${s.void ? " · voided" : ""}</span></div>
      <span class="n">${peso(s.price)}</span>${s.void ? "" : `<button class="btn danger small" data-void="${s.id}" aria-label="Void ${esc(s.service)}">Void</button>`}</li>`).join("")}</ul>`;
  // Two taps to void, so a stray tap does nothing
  $("#today").onclick = async e => {
    const b = e.target.closest("[data-void]"); if (!b) return;
    if (b.dataset.armed) { await api("POST", `sales/${b.dataset.void}/void`, {}); posView(); }
    else { b.dataset.armed = 1; b.textContent = "Tap again to void"; setTimeout(() => { delete b.dataset.armed; b.textContent = "Void"; }, 4000); }
  };
}

// ---------- Owner: sales dashboard ----------
const ym = () => new Date(Date.now() + 2 * 3600e3).toISOString().slice(0, 7);
let month = ym();
async function salesView() {
  const [y, m] = month.split("-").map(Number), last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const from = `${month}-01`, to = `${month}-${String(last).padStart(2, "0")}`;
  $("#main").innerHTML = `<div class="row" style="margin-bottom:14px"><div><label for="mo">Month</label><input type="month" id="mo" value="${month}"></div></div><div id="dash"><p class="muted">Loading…</p></div>`;
  $("#mo").onchange = e => { if (e.target.value) { month = e.target.value; salesView(); } };
  const d = await api("GET", `sales?from=${from}&to=${to}`), sales = d.sales.filter(s => !s.void);
  const days = Array.from({ length: last }, (_, i) => ({ day: `${month}-${String(i + 1).padStart(2, "0")}`, sales: 0, clients: 0, exp: 0, comm: 0 }));
  const at = k => days[+k.slice(8) - 1];
  for (const s of sales) { at(s.day).sales += s.price; at(s.day).clients++; at(s.day).comm += s.commission || 0; }
  for (const h of d.history) { at(h.day).sales += +h.sales || 0; at(h.day).clients += +h.clients || 0; } // imported from the old sheet
  for (const e of d.expenses) at(e.day).exp += +e.amount || 0;
  const sum = k => days.reduce((a, x) => a + x[k], 0), total = sum("sales"), clients = sum("clients"), exp = sum("exp"), comm = sales.reduce((a, s) => a + (s.commission || 0), 0);
  const group = (key, val = s => s.price) => Object.entries(sales.reduce((o, s) => { const r = o[s[key]] ||= { n: 0, v: 0, c: 0 }; r.n++; r.v += val(s); r.c += s.commission || 0; return o; }, {})).sort((a, b) => b[1].v - a[1].v);
  // Commission counts as a cost unless the owner already logs it as an expense
  const paidAsExpense = d.expenses.some(e => e.cat === "Commission"), cost = x => x.exp + (paidAsExpense ? 0 : x.comm), profit = total - sum("exp") - (paidAsExpense ? 0 : comm);
  $("#dash").innerHTML = `
    <div class="kpis">
      <div class="kpi"><span>Sales</span><b class="n">${peso(total)}</b></div>
      <div class="kpi"><span>Clients</span><b class="n">${clients}</b></div>
      <div class="kpi"><span>Per client</span><b class="n">${clients ? peso(total / clients) : "–"}</b></div>
      <div class="kpi"><span>Commissions</span><b class="n">${peso(comm)}</b></div>
      <div class="kpi"><span>Expenses</span><b class="n">${peso(exp)}</b></div>
      <div class="kpi"><span>Profit</span><b class="n ${profit < 0 ? "neg" : ""}">${peso(profit)}</b></div>
    </div>
    <div class="card"><h2>Sales by day</h2>${chart(days)}</div>
    <div class="split">
      <div class="card scroll"><h2>By therapist</h2>${table(["Therapist", "Clients", "Sales", "Commission"], group("therapist").map(([k, r]) => [k, r.n, peso(r.v), peso(r.c)]))}</div>
      <div class="card scroll"><h2>By service</h2>${table(["Service", "Count", "Sales"], group("service").map(([k, r]) => [k, r.n, peso(r.v)]))}</div>
      <div class="card scroll"><h2>By payment</h2>${table(["Payment", "Count", "Amount"], group("pay").map(([k, r]) => [PAY[k] || k, r.n, peso(r.v)]))}</div>
      <div class="card scroll"><h2>Day by day</h2>${table(["Day", "Clients", "Sales", "Costs", "Profit"], days.filter(x => x.sales || x.exp).map(x => [x.day.slice(5), x.clients, peso(x.sales), peso(cost(x)), peso(x.sales - cost(x))]))}</div>
    </div>
    <p class="muted" style="font-size:.85rem">Profit is sales minus expenses${paidAsExpense ? "" : " and commissions"}. Voided sales are left out. Days before the POS come from the old sheet.</p>`;
}
function table(head, rows) {
  if (!rows.length) return `<p class="muted">Nothing this month.</p>`;
  return `<table><thead><tr>${head.map((h, i) => `<th class="${i ? "r" : ""}">${h}</th>`).join("")}</tr></thead><tbody>${rows.map(r => `<tr>${r.map((c, i) => `<td class="${i ? "r" : ""}">${esc(c)}</td>`).join("")}</tr>`).join("")}</tbody></table>`;
}
// One series, so one hue and no legend. Each bar has a hover/long-press title; the Day by day table is the text view.
function chart(days) {
  const W = 620, H = 200, pad = 28, max = Math.max(...days.map(d => d.sales), 1), bw = (W - pad) / days.length;
  const bars = days.map((d, i) => { const h = d.sales / max * (H - 30); return d.sales ? `<rect class="b" x="${pad + i * bw + 1}" y="${H - 20 - h}" width="${Math.max(bw - 2, 2)}" height="${h}" rx="3"><title>${d.day}: ${peso(d.sales)}, ${d.clients} clients</title></rect>` : ""; }).join("");
  const ticks = days.map((d, i) => (i % 5 === 0 || i === days.length - 1) ? `<text x="${pad + i * bw + bw / 2}" y="${H - 4}" text-anchor="middle">${i + 1}</text>` : "").join("");
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Daily sales, highest ${peso(max)}"><line x1="${pad}" x2="${W}" y1="${H - 20}" y2="${H - 20}"/><text x="0" y="12">${peso(max)}</text>${bars}${ticks}</svg>`;
}

// ---------- Owner: expenses ----------
async function expensesView() {
  const [y, m] = month.split("-").map(Number), last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const list = (await api("GET", "expenses")).filter(e => e.day?.startsWith(month)).sort((a, b) => a.day < b.day ? 1 : -1);
  $("#main").innerHTML = `
    <form class="card" id="ex"><h2>Add an expense</h2>
      <div class="row"><div><label for="ed">Date</label><input type="date" id="ed" required value="${new Date(Date.now() + 2 * 3600e3).toISOString().slice(0, 10)}"></div>
      <div><label for="ec">Category</label><select id="ec">${CATS.map(c => `<option>${c}</option>`).join("")}</select></div>
      <div><label for="ea">Amount (₱)</label><input id="ea" type="number" inputmode="decimal" min="0" step="0.01" required></div></div>
      <label for="en">Note (optional)</label><input id="en" maxlength="200"><p></p><button class="btn">Add expense</button></form>
    <div class="row" style="margin-bottom:14px"><div><label for="mo">Month</label><input type="month" id="mo" value="${month}"></div></div>
    <div class="card"><h2>${list.length} expenses · <span class="n">${peso(list.reduce((a, e) => a + +e.amount, 0))}</span></h2>
      <ul class="list">${list.map(e => `<li><div class="grow"><b>${esc(e.cat)}</b><br><span class="muted">${e.day}${e.note ? " · " + esc(e.note) : ""}</span></div><span class="n">${peso(e.amount)}</span><button class="btn danger small" data-del="${e.id}" aria-label="Delete ${esc(e.cat)} ${e.day}">Delete</button></li>`).join("")}</ul></div>`;
  $("#mo").onchange = e => { if (e.target.value) { month = e.target.value; expensesView(); } };
  $("#ex").onsubmit = async e => { e.preventDefault(); await api("PUT", "expenses/" + crypto.randomUUID(), { day: $("#ed").value, cat: $("#ec").value, amount: +$("#ea").value, note: $("#en").value.trim() }); expensesView(); };
  $("#main").onclick = async e => { const b = e.target.closest("[data-del]"); if (!b) return; if (b.dataset.armed) { await api("DELETE", "expenses/" + b.dataset.del); expensesView(); } else { b.dataset.armed = 1; b.textContent = "Tap again"; } };
}

// ---------- Owner: setup ----------
async function setupView() {
  const [services, therapists, gifts, users] = await Promise.all(["services", "therapists", "gifts", "users"].map(c => api("GET", c)));
  const pending = users.filter(u => u.status === "pending"), team = users.filter(u => u.role === "cashier");
  services.sort((a, b) => (a.group || "").localeCompare(b.group || "") || a.price - b.price);
  $("#main").innerHTML = `
    ${pending.length ? `<div class="card"><h2>Access requests</h2><ul class="list">${pending.map(u => `<li><div class="grow"><b>${esc(u.name)}</b><br><span class="muted">${esc(u.email)}</span></div><button class="btn small" data-user="${u.id}" data-st="active">Approve as cashier</button><button class="btn danger small" data-user="${u.id}" data-st="rejected">Reject</button></li>`).join("")}</ul></div>` : ""}
    <div class="card"><h2>Services</h2><p class="muted">Commission is what the therapist gets for each one, in pesos.</p>
      ${services.length ? "" : `<button class="btn ghost" id="menu">Load the menu from the website</button>`}
      <div class="scroll"><table><thead><tr><th>Service</th><th class="r">Price</th><th class="r">Commission</th><th>On sale</th></tr></thead><tbody>
      ${services.map(s => `<tr data-svc="${esc(s.id)}"><td>${esc(s.name)}<br><span class="muted" style="font-size:.85rem">${esc(s.group || "")}</span></td><td class="r"><input aria-label="Price of ${esc(s.name)}" type="number" inputmode="numeric" min="0" value="${s.price}" data-f="price" style="width:76px"></td><td class="r"><input aria-label="Commission for ${esc(s.name)}" type="number" inputmode="numeric" min="0" value="${s.commission || 0}" data-f="commission" style="width:76px"></td><td><input aria-label="${esc(s.name)} on sale" type="checkbox" data-f="active" ${s.active !== false ? "checked" : ""} style="width:24px;min-height:24px"></td></tr>`).join("")}
      </tbody></table></div>
      <form class="row" id="addsvc" style="margin-top:12px"><div><label for="sn">New service</label><input id="sn" required maxlength="80"></div><div><label for="sp">Price</label><input id="sp" type="number" min="0" required></div><div><label for="sg">Group</label><input id="sg" maxlength="40" placeholder="One hour"></div><button class="btn">Add</button></form></div>
    <div class="card"><h2>Therapists</h2><ul class="list">${therapists.map(t => `<li><div class="grow ${t.active === false ? "void" : ""}"><b>${esc(t.name)}</b></div><button class="btn ghost small" data-th="${esc(t.id)}">${t.active === false ? "Bring back" : "Remove from POS"}</button></li>`).join("")}</ul>
      <form class="row" id="addth"><div><label for="tn">Add a therapist</label><input id="tn" required maxlength="60"></div><button class="btn">Add</button></form></div>
    <div class="card"><h2>Gift certificates</h2><p class="muted n">${gifts.filter(g => g.status === "active").length} active · ${gifts.filter(g => g.status === "used").length} used</p>
      <form class="row" id="addgc"><div><label for="gt">Type</label><select id="gt"><option value="C|Classic|400">Classic ₱400</option><option value="P|Premium|800">Premium ₱800</option><option value="L|Luxury|1000">Luxury ₱1,000</option></select></div><div><label for="gf">From no.</label><input id="gf" type="number" min="1" required></div><div><label for="gto">To no.</label><input id="gto" type="number" min="1" required></div><button class="btn">Add codes</button></form>
      <details style="margin-top:10px"><summary>See all codes</summary><div class="scroll">${table(["Code", "Type", "Status", "Used on"], gifts.sort((a, b) => a.id.localeCompare(b.id, "en", { numeric: true })).map(g => [g.id, g.type, g.status, g.usedOn || ""]))}</div></details></div>
    <div class="card"><h2>Cashiers</h2>${team.length ? `<ul class="list">${team.map(u => `<li><div class="grow"><b>${esc(u.name)}</b><br><span class="muted">${esc(u.email)} · ${u.status}</span></div><button class="btn danger small" data-rm="${u.id}">Remove</button></li>`).join("")}</ul>` : `<p class="muted">Cashiers open this page on their phone and sign in with their email. Their request shows up here.</p>`}</div>
    <p><a class="btn ghost" href="/api/backup">Download a backup</a></p>`;

  const m = $("#main");
  m.onchange = async e => { const tr = e.target.closest("[data-svc]"); if (!tr) return; const s = services.find(x => x.id === tr.dataset.svc), f = e.target.dataset.f;
    await api("PUT", "services/" + s.id, { ...s, [f]: f === "active" ? e.target.checked : +e.target.value }); s[f] = f === "active" ? e.target.checked : +e.target.value; };
  m.onclick = async e => {
    const b = e.target.closest("button"); if (!b) return;
    if (b.id === "menu") { for (const [name, price, group] of MENU) await api("PUT", "services/" + slug(name), { name, price, group, commission: 0 }); return setupView(); }
    if (b.dataset.user) { await api("PUT", "users/" + b.dataset.user, { status: b.dataset.st }); return setupView(); }
    if (b.dataset.th) { const t = therapists.find(x => x.id === b.dataset.th); await api("PUT", "therapists/" + t.id, { ...t, active: t.active === false }); return setupView(); }
    if (b.dataset.rm) { if (b.dataset.armed) { await api("DELETE", "users/" + b.dataset.rm); return setupView(); } b.dataset.armed = 1; b.textContent = "Tap again to remove"; }
  };
  $("#addsvc").onsubmit = async e => { e.preventDefault(); await api("PUT", "services/" + slug($("#sn").value), { name: $("#sn").value.trim(), price: +$("#sp").value, group: $("#sg").value.trim(), commission: 0 }); setupView(); };
  $("#addth").onsubmit = async e => { e.preventDefault(); await api("PUT", "therapists/" + slug($("#tn").value), { name: $("#tn").value.trim() }); setupView(); };
  $("#addgc").onsubmit = async e => { e.preventDefault(); const [p, type, value] = $("#gt").value.split("|"), a = +$("#gf").value, z = +$("#gto").value;
    const have = new Set(gifts.map(g => g.id));
    for (let i = a; i <= Math.min(z, a + 199); i++) if (!have.has(p + i)) await api("PUT", "gifts/" + p + i, { type, value: +value, status: "active" });
    setupView(); };
}

start();
