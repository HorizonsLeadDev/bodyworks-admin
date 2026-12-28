// BodyWorks admin page. The server decides what each role can see; this page only draws it.
// The owner is in her 90s, so her screens use big text, few words and one thing per screen.
const $ = s => document.querySelector(s);
const esc = v => String(v ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const peso = n => "₱" + Math.round(n).toLocaleString("en-PH");
// The cash drawer always starts the day with this much petty cash, so it should hold this plus the day's cash sales
const PETTY = 2000;
const PAY = { cash: "Cash", gcash: "GCash", card: "Card", gift: "Gift certificate" };
const DISC = { senior: "Senior/PWD", pwd: "PWD", student: "Student" }; // "pwd" is only on sales from before senior and PWD were merged
const RATE = { senior: 0.1, student: 0.05 }; // same as the server (Marco, 2026-12-20)
const WHERE = { shop: "In house", outbound: "Outbound service" }; // outbound = home or hotel
const ROLE = { in: ["Stay-in therapist", "40% of each service"], out: ["Stay-out therapist", "30% of each service + ₱150 a day"], cashier: ["Cashier", "₱700 a day"], misc: ["Miscellaneous", "₱2,000 a month"] };
// Line icons (24px grid, drawn in the text colour) instead of emoji, so they match the brand
const ICONS = {
  today: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  pay: '<rect x="3" y="6" width="18" height="12" rx="2"/><circle cx="12" cy="12" r="2.5"/><path d="M6 9v6M18 9v6"/>',
  expense: '<path d="M5 3h14v18l-3-2-2 2-2-2-2 2-2-2-3 2zM9 8h6M9 12h6M9 16h3"/>',
  staff: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0"/><circle cx="17" cy="9" r="2.5"/><path d="M16.5 14.5a5 5 0 0 1 5 5.5"/>',
  reports: '<path d="M4 20h16M7 16v-5M12 16V6M17 16V9"/>',
  settings: '<path d="M4 7h10M18 7h2M4 17h4M12 17h8"/><circle cx="16" cy="7" r="2"/><circle cx="10" cy="17" r="2"/>',
  shirt: '<path d="M8 3 3 6l2 4 3-1v12h8V9l3 1 2-4-5-3a4 4 0 0 1-8 0z"/>',
  bolt: '<path d="M13 2 4 14h7l-1 8 9-12h-7z"/>',
  drop: '<path d="M12 3s6 6.5 6 11a6 6 0 0 1-12 0c0-4.5 6-11 6-11z"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  broom: '<path d="m15 2-4 9M6 11h9l2 10H4zM8 15v6M12 15v6"/>',
  bottle: '<path d="M10 2h4v4l2 3v12H8V9l2-3zM8 13h8"/>',
  house: '<path d="m3 11 9-8 9 8M5 9.5V21h14V9.5M10 21v-6h4v6"/>',
  wrench: '<path d="M14.5 3.5a5 5 0 0 0-4 7L3 18l3 3 7.5-7.5a5 5 0 0 0 7-4l-3 2-3-3 2-3z"/>',
  bed: '<path d="M3 5v15M3 13h18v7M21 13a4 4 0 0 0-4-4h-7v4"/><circle cx="6.5" cy="10.5" r="1.5"/>',
  car: '<path d="M5 17H3v-5l2-5h14l2 5v5h-2M3 12h18M9.5 17h5"/><circle cx="7.5" cy="17" r="2"/><circle cx="16.5" cy="17" r="2"/>',
  mega: '<path d="M3 10v4h3l8 5V5l-8 5zM18 9a4 4 0 0 1 0 6M7 14l1 6h3l-1-5"/>',
  pencil: '<path d="m4 20 1-5L16 4l4 4L9 19zM14 6l4 4"/>',
  records: '<path d="M4 4h16v4H4zM6 8v12h12V8M10 12h4"/>',
  more: '<circle cx="5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/>',
  rsv: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4M8 14h2M14 14h2M8 17h2"/>',
  check: '<path d="m5 12.5 4.5 4.5L19 7"/>',
};
const ic = k => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true">${ICONS[k]}</svg>`;
// Expense buttons for the owner. cat is what the reports show; amount pre-fills the usual figure.
const EXP = [
  { cat: "Laundry", icon: "shirt" }, { cat: "Electricity", icon: "bolt", note: "VECO" }, { cat: "Water", icon: "drop", note: "MCWD" },
  { cat: "Receptionist", icon: "user", amount: 700, note: "Daily pay" }, { cat: "Cleaner", icon: "broom", amount: 2000, note: "Monthly pay" },
  { cat: "Supplies", icon: "bottle", note: "Oil, detergent" }, { cat: "Rent", icon: "house" }, { cat: "Repairs", icon: "wrench" },
  { cat: "Equipment", icon: "bed" }, { cat: "Transport", icon: "car" }, { cat: "Marketing", icon: "mega" }, { cat: "Other", icon: "pencil" },
];
// The menu on bodyworkscebu.com, loaded once from Settings
const MENU = [["Swedish massage", 500, "One hour"], ["Dry body massage", 550, "One hour"], ["Aromatherapy massage", 550, "One hour"], ["Foot massage", 500, "One hour"], ["Foot scrub", 550, "One hour"],
  ["Ventosa massage", 1000, "Specialty"], ["Hot stone massage", 1000, "Specialty"], ["Herbal massage", 1000, "Specialty"], ["BodyWorks foot treatment", 750, "Packages"], ["BodyWorks whole body treatment", 1100, "Packages"]];

let version, stale = false; // the deploy this page came from, and whether a newer one is live
async function api(method, path, body) {
  const r = await fetch("/api/" + path, { method, headers: body ? { "content-type": "application/json" } : {}, body: body && JSON.stringify(body) });
  const v = r.headers.get("x-version"); if (v) { version ||= v; stale = v !== version; }
  if (r.status === 401 && path !== "login") { login(); throw new Error("Please sign in again"); }
  if (!r.ok) throw Object.assign(new Error((await r.text()) || r.statusText), { status: r.status });
  return r.status === 204 ? null : r.json();
}
const slug = s => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || crypto.randomUUID();
const bizDay = (back = 0) => new Date(Date.now() + 2 * 3600e3 - back * 864e5).toISOString().slice(0, 10); // 6 AM to 6 AM Manila, like the server
const longDate = d => new Date(d + "T12:00:00Z").toLocaleDateString("en-PH", { weekday: "long", month: "long", day: "numeric", timeZone: "UTC" });
const monthOf = d => d.slice(0, 7), lastDay = m => { const [y, n] = m.split("-").map(Number); return `${m}-${String(new Date(Date.UTC(y, n, 0)).getUTCDate()).padStart(2, "0")}`; };

let me, tab;
async function start() {
  try { me = await api("GET", "me"); } catch { return; }
  document.body.classList.toggle("big", me.role === "owner"); document.body.classList.toggle("own", me.role === "owner");
  if (me.role === "cashier") {
    // The cashier's top bar: the two POS tabs, the time, today's customers and sales, and Sign out tucked in a menu
    document.body.classList.add("pos");
    $("#ctabs")?.remove(); // start() can run twice (for example a double tap on Sign in), so never add the tabs twice
    $(".top h1").insertAdjacentHTML("afterend", `<nav class="ctabs" id="ctabs" aria-label="POS"><button data-ct="pos">New sale</button><button data-ct="sales">Today's sales</button><button data-ct="rsv">Bookings<span id="newn" role="status"></span></button><button data-ct="att">Attendance</button></nav>`);
    $("#ctabs").onclick = e => { const b = e.target.closest("[data-ct]"); if (b) show(b.dataset.ct); };
    $("#who").innerHTML = `<span class="stats"><span><small id="cdate"></small><strong id="ctime" class="n"></strong></span><span><small>Customers</small><strong id="ccust" class="n">–</strong></span><span><small>Sales today</small><strong id="csales" class="n">–</strong></span></span>
      <details class="menu"><summary aria-label="Menu">☰</summary><div><span class="muted">Signed in as cashier</span><button class="btn ghost" id="out">Sign out</button></div></details>`;
    tick();
  } else $("#who").innerHTML = `<button class="link" id="out">Sign out</button>`;
  $("#out").onclick = async () => { if (!confirmTap($("#out"), "Tap again to sign out")) return; await api("POST", "logout", {}); location.reload(); };
  if (me.role === "owner") {
    const tabs = [["today", "Today"], ["expense", "Expenses"], ["pay", "Payday"], ["staff", "Employees"], ["rsv", "Bookings"], ["records", "Records"], ["reports", "Analytics"], ["settings", "Settings"], ["more", "More"]]; // a phone has room for six, so Records, Analytics and Settings sit behind More there
    $("#tabs").hidden = false;
    $("#tabs").innerHTML = tabs.map(([k, l]) => `<button data-tab="${k}">${ic(k)}${l}</button>`).join("");
    $("#tabs").onclick = e => { const b = e.target.closest("[data-tab]"); if (b) show(b.dataset.tab); };
    show(location.hash.slice(1) || "today");
  } else {
    show("pos");
    // Gets the face scanner's files onto the tablet before anyone needs them. If it fails, Attendance gets them itself
    setTimeout(() => import("./face.js").then(F => F.prefetch()).catch(() => {}), 5000);
  }
}
function show(t) {
  // Changing tabs keeps the order being made: what is typed in its boxes is put back by posView
  if (tab === "pos" && $("#cname")) kept = busyOrder() ? { gift: $("#gift").value, idno: $("#idno").value, cname: $("#cname").value } : null;
  if (tab === "att") att?.stop();
  tab = t; if (me.role === "owner") history.replaceState(null, "", "#" + t);
  const lit = ["records", "reports", "settings"].includes(t) ? "more" : t === "fix" ? "staff" : t;
  document.querySelectorAll("#tabs button").forEach(b => b.dataset.tab === lit || b.dataset.tab === t ? b.setAttribute("aria-current", "page") : b.removeAttribute("aria-current"));
  document.querySelectorAll("#ctabs button").forEach(b => b.setAttribute("aria-current", b.dataset.ct === t ? "page" : "false"));
  $("#main").onclick = $("#main").onchange = null;
  scrollTo(0, 0);
  ({ today: todayView, expense: expenseView, pay: payView, staff: staffView, records: recordsView, reports: reportsView, settings: settingsView, more: moreView, pos: posView, sales: salesView, rsv: reservationsView, att: attView, fix: fixView })[t]();
}
// The cashier's Attendance tab has its own file, with the camera; it loads the first time the tab opens
let att, addSeen;
async function attView() {
  if (!att) { $("#main").innerHTML = `<p class="muted" style="padding:20px">Loading…</p>`; att = await import("./attend.js"); }
  if (tab === "att") await att.home();
}
// Anything that fails to load (for example the shop wifi drops) shows a plain message with a Try again button
$("#retry").onclick = () => location.reload();
addEventListener("unhandledrejection", e => {
  if (/sign in/i.test(e.reason?.message || "")) return;
  $("#oops").hidden = false;
});
// Risky buttons need a second tap within 4 seconds; no pop-ups
function confirmTap(b, text) {
  if (b.dataset.armed) return true;
  const old = b.textContent; b.dataset.armed = 1; b.textContent = text;
  setTimeout(() => { delete b.dataset.armed; b.textContent = old; }, 4000);
  return false;
}

function login() {
  att?.stop(); tab = null; $("#main").onclick = $("#main").onchange = null; // nothing from the old screen may draw over the sign-in form
  $("#tabs").hidden = true; $("#who").textContent = ""; $("#ctabs")?.remove(); document.body.classList.remove("pos", "own");
  document.body.classList.add("big");
  $("#main").innerHTML = `<form class="center card" id="lf"><img class="mark" src="/img/logo.png" alt="BodyWorks Massage" width="260" height="86"><h2>Welcome</h2><label for="pw">Password</label>
    <input id="pw" type="password" autocomplete="current-password" required autofocus>
    <label class="check"><input type="checkbox" id="showpw"> Show password</label>
    <p class="msg err" id="lerr" role="alert"></p><button class="btn wide">Sign in</button></form>`;
  $("#showpw").onchange = e => $("#pw").type = e.target.checked ? "text" : "password";
  $("#lf").onsubmit = async e => {
    e.preventDefault(); $("#lerr").textContent = "";
    try { await api("POST", "login", { password: $("#pw").value }); start(); }
    catch (err) { $("#lerr").textContent = err.message === "Wrong password" ? "That password is not right. Please try again." : err.message; }
  };
}

// ---------- Owner: Today ----------
// Three big numbers, anything that needs a look, who is busy right now, and one line per sale (tap for details)
// The Records tab keeps every day from when the record began (Marco, Dec 20 2026)
const RECORD_FROM = "2026-12-20";
let recAll = false; // a phone or tablet shows the last 5 sales until she taps "Show all"
// Voided sales, cancelled massages and sales paid differently than started: [time, what, why]
const lookOf = r => [
    ...r.sales.filter(s => s.void).map(s => [s.voidAt || s.at, `<b>Voided</b> ${esc(s.service)} · ${esc(s.therapist)} · ${peso(s.price)}`, s.voidReason ? `“${esc(s.voidReason)}”` : "No reason given"]),
    ...(r.cancelled || []).map(c => [c.at, `<b>Cancelled</b> ${esc(c.items.map(i => i.name).join(", "))} · ${esc(c.items.map(i => i.who).join(", "))}`, `Started ${clock(c.start)}, cancelled ${clock(c.at)}`]),
    ...r.sales.filter(s => s.startedAs && !s.void).map(s => [s.at, `<b>Changed</b> ${esc(s.service)} · ${esc(s.therapist)} · ${peso(s.price)}`, `Started as ${esc(s.startedAs)}`]),
  ].sort((x, z) => x[0] < z[0] ? 1 : -1);
// One line per order; tap to see the details
const ordersOf = sales => Object.values([...sales].sort((x, z) => x.at < z.at ? 1 : -1).reduce((o, s) => ((o[s.order || s.id] ||= []).push(s), o), {}));
const saleLine = l => { const s = l[0], v = l.every(x => x.void), total = l.reduce((a, x) => a + x.price, 0);
  return `<details class="sale${v ? " void" : ""}"><summary><span class="t n">${clock(s.at)}</span><span class="what"><b>${esc([...new Set(l.map(x => x.service))].join(", "))}</b></span><span class="by">${esc([...new Set(l.map(x => x.therapist))].join(", "))}</span><span class="cu">${esc(l.map(x => x.customer).filter(Boolean).join(", "))}${l.some(x => x.disc) ? ` <span class="tag">${DISC[l.find(x => x.disc).disc]}</span>` : ""}</span><span class="how">${v ? "Voided" : PAY[s.pay]}</span><span class="amt n">${peso(total)}</span></summary>
      <div class="more">${l.map(x => `<div>${x.customer ? `<b>${esc(x.customer)}</b> · ` : ""}${esc(x.service)} with ${esc(x.therapist)} · ${WHERE[x.where || "shop"]} · commission ${peso(x.commission || 0)}${x.disc ? ` · ${DISC[x.disc] || x.disc} ID ${esc(x.idNo)}, was ${peso(x.list)}` : ""}${x.void ? ` · voided${x.voidReason ? ": " + esc(x.voidReason) : ""}` : ""}</div>`).join("")}<div class="muted">${s.start ? `Time in ${clock(s.start)} · time out ${clock(s.at)}` : `Paid ${clock(s.at)}`}</div></div></details>`;
};
async function todayView(quiet) {
  const d = bizDay();
  if (!quiet) $("#main").innerHTML = `<p class="muted">Loading…</p>`;
  // Everyone is paid on Sunday for the week Monday to Sunday
  const mon = addD(d, -((new Date(d + "T12:00:00Z").getUTCDay() + 6) % 7)), sun = addD(mon, 6), payday = d === sun;
  const [r, wk, p, times] = await Promise.all([api("GET", `report?from=${d}&to=${d}`), api("GET", `report?from=${mon}&to=${sun}`), api("GET", "pos"), api("GET", `clock?from=${addD(d, -13)}&to=${d}`)]);
  if (tab !== "today") return; // someone moved on while this was loading
  const sum = r => { const live = r.sales.filter(s => !s.void), add = (l, k) => l.reduce((a, x) => a + (+x[k] || 0), 0);
    const sales = add(live, "price") + add(r.history, "sales"), spent = add(r.expenses, "amount"), staff = add(r.pay, "total");
    return { sales, people: live.length + add(r.history, "clients"), spent, staff, left: sales - spent - staff, by: k => add(live.filter(s => s.pay === k), "price") }; };
  const a = sum(r), now = Date.now();

  // Needs a look: voided sales, cancelled massages and sales paid differently than started
  const look = lookOf(r);

  // Attendance that needs her: times waiting for a yes, people with no Time Out, and scans someone took back
  const dayName = x => x === d ? "" : x === bizDay(1) ? " yesterday" : " on " + fmt(x, { month: "short", day: "numeric" }), fixBtn = c => `<button class="btn ghost small" data-fix="${esc(c.emp)}" data-day="${c.day}">Fix time</button>`;
  const wait = times.sort((x, z) => x.day < z.day ? 1 : -1).flatMap(c => [
    ...Object.entries(c.ask || {}).map(([k, at]) => [`<b>${esc(c.name)}</b> asks to time ${k} at ${clock(at)}${dayName(c.day)}`, k === "out" && Date.parse(at) < (p.staff.find(s => s.id === c.emp)?.shift === "early" ? closesAt(c.day) - 5 * 36e5 : closesAt(c.day)) ? "Leaving before their shift ends." : k === "in" && c.day === d && p.staff.some(s => s.id === c.emp && s.off) ? "Today is their day off." : "Without a face scan.",
      `<button class="btn small" data-yes="1" data-emp="${esc(c.emp)}" data-day="${c.day}" data-kind="${k}">Approve</button><button class="btn danger small" data-yes="" data-emp="${esc(c.emp)}" data-day="${c.day}" data-kind="${k}">Reject</button>`]),
    ...(c.day < d && c.in && !c.out && !c.ask?.out ? [[`<b>${esc(c.name)}</b> has no Time Out${dayName(c.day)}`, `Timed in at ${clock(c.in.at)}.`, fixBtn(c)]] : []),
    ...(c.day >= bizDay(1) ? (c.log || []).filter(l => l.why === "Not me").map(l => [`Someone tapped “Not me” after a scan as <b>${esc(c.name)}</b>`, `Time ${l.kind} ${clock(l.from)} was taken back${dayName(c.day)}.`, fixBtn(c)]) : []),
  ]), inNow = times.filter(c => c.day === d && c.in && !c.out).sort((x, z) => x.in.at < z.in.at ? -1 : 1), gone = times.filter(c => c.day === d && c.out).map(c => c.name);

  // The team now: who is with a customer, who is free, and who is not here
  const busy = new Set(), live = p.open.flatMap(o => o.items.map(it => { busy.add(it.who); const end = Date.parse(o.start) + it.mins * 6e4; return { ...it, end, done: now >= end }; }));
  const marked = r.attendance[0]?.names || [], tin = n => inNow.find(c => c.name === n), rest = p.staff.filter(s => !busy.has(s.name) && !gone.includes(s.name)), here = rest.filter(s => tin(s.name) || marked.includes(s.name));
  const away = (label, l) => l.length ? `<p class="away"><b>${label}:</b> ${esc(l.join(", "))}</p>` : "", since = n => tin(n) ? `in since ${clock(tin(n).in.at)}` : "";
  const team = [...live.sort((x, z) => x.end - z.end).map(x => [x.who, `${esc(x.name)}, ${x.done ? "finished" : "until"} ${clock(x.end)}`, x.done ? "r" : "w", x.done ? "Not paid yet" : "Busy"]),
    ...here.sort((x, z) => x.job < z.job ? 1 : x.job > z.job ? -1 : 0).map(s => [s.name, since(s.name), s.job === "Therapist" ? "g" : "", s.job === "Therapist" ? "Free" : "Reception"])];
  const coming = p.reservations.filter(x => !x.cancelled).sort((x, z) => slotKey(x.time) - slotKey(z.time));

  const orders = ordersOf(r.sales);
  $("#main").innerHTML = `
    <div class="phead2"><h2 class="ask">${longDate(d)}<small class="muted">Updated ${clock(now)}, refreshes by itself</small></h2>
      <div class="acts"><button class="btn ghost" id="gopay">${payday ? "Payday today" : "Payday is Sunday"}: ${peso(wk.pay.reduce((a, p) => a + p.total, 0))} so far</button><button class="btn" id="addexp">＋ Add an expense</button></div></div>
    ${look.length + wait.length ? `<section class="card look"><h2>Needs a look (${look.length + wait.length})</h2><p class="msg err" id="lmsg" role="alert"></p><ul class="list">${wait.map(([what, why, btns]) => `<li class="ask1"><div class="grow">${what}<br><span class="muted">${why}</span></div><span class="abtns">${btns}</span></li>`).join("")}${look.map(([, what, why]) => `<li><div class="grow">${what}<br><span class="muted">${why}</span></div></li>`).join("")}</ul></section>` : ""}
    <section class="sum${a.left < 0 ? " loss" : ""}" aria-label="Money today">
      <div><span>Sales today</span><b class="n">${peso(a.sales)}</b><small>${a.people} ${a.people === 1 ? "customer" : "customers"}</small></div><i aria-label="minus">−</i>
      <div><span>Expenses today</span><b class="n">${peso(a.spent)}</b><small>${esc([...new Set(r.expenses.map(e => e.cat))].join(", ")) || "None yet"}</small></div><i aria-label="minus">−</i>
      <div><span>Therapists' pay</span><b class="n">${peso(a.staff)}</b><small>For today</small></div><i aria-label="equals">=</i>
      <div class="res"><span>${a.left < 0 ? "Loss" : "Profit"} today</span><b class="n">${peso(Math.abs(a.left))}</b><small>What is left</small></div>
    </section>
    <div class="day3">
      <section class="card sl2${recAll ? "" : " short"}" id="record"><div class="slhead"><h2>Sales today</h2><button class="btn ghost small" id="older">Older days</button></div>
      ${orders.length ? orders.map(saleLine).join("") + `${!recAll && orders.length > 5 ? `<button class="btn ghost wide" id="recall">Show all ${orders.length} sales</button>` : ""}<div class="foot"><span>${a.people} ${a.people === 1 ? "customer" : "customers"}</span><span class="n">${peso(a.sales)}</span></div>` : `<p class="muted">No sales yet today.</p>`}</section>
      <section class="card now"><h2>Team now</h2>${team.length ? `<ul class="list">${team.map(([n, sub, cls, l]) => `<li><div class="grow"><b>${esc(n)}</b>${sub ? `${cls === "w" || cls === "r" ? "<br>" : " "}<span class="muted">${sub}</span>` : ""}</div><span class="st ${cls || "navy"}">${l}</span></li>`).join("")}</ul>` : ""}
        ${away("No Time In yet", rest.filter(s => !s.off && !here.includes(s)).map(s => s.name))}${away("Day off", rest.filter(s => s.off && !here.includes(s)).map(s => s.name))}${away("Went home", gone)}${p.staff.length ? "" : `<p class="muted">No employees yet.</p>`}</section>
      <div class="col">
        <section class="card drawer"><h2>Cash drawer should have</h2><p class="dr n">${peso(PETTY + a.by("cash"))}</p><p class="muted">₱2,000 petty cash + ${peso(a.by("cash"))} cash sales</p>
          <dl class="sums"><div><dt>GCash today</dt><dd class="n">${peso(a.by("gcash"))}</dd></div><div><dt>Card today</dt><dd class="n">${peso(a.by("card"))}</dd></div></dl></section>
        <section class="card bktoday"><h2>Bookings today</h2>${coming.length ? `<ul class="list">${coming.map(x => `<li><span class="tm n">${hhmm(x.time)}</span><div class="grow"><b>${esc(x.customer)}</b>${x.people > 1 ? ` (${x.people})` : ""}<br><span class="muted">${esc(x.serviceName)}</span></div></li>`).join("")}</ul>` : `<p class="muted">No bookings today.</p>`}</section>
      </div>
    </div>`;
  $("#addexp").onclick = () => show("expense"); $("#gopay").onclick = () => show("pay");
  $("#older").onclick = () => { rec = { ...rec, sub: "sales", by: "day", at: addD(d, -1) }; show("records"); };
  $("#main").onclick = async e => {
    const f = e.target.closest("[data-fix]"); if (f) return fixTime(f.dataset.fix, f.dataset.day, "today");
    const y = e.target.closest("[data-yes]"); if (!y || (!y.dataset.yes && !confirmTap(y, "Tap again to reject"))) return;
    y.parentNode.querySelectorAll("button").forEach(b => b.disabled = true);
    try { await api("POST", `clock/${y.dataset.emp}/answer`, { day: y.dataset.day, kind: y.dataset.kind, yes: !!y.dataset.yes }); todayView(true); }
    catch (err) { $("#lmsg").textContent = "Not saved. " + err.message; y.parentNode.querySelectorAll("button").forEach(b => b.disabled = false); }
  };
  if ($("#recall")) $("#recall").onclick = () => { recAll = true; $("#record").classList.remove("short"); $("#recall").remove(); };
}

// ---------- Owner: records ----------
// Every sale, Time In, Time Out and expense, one by one, for a day, week or month. Analytics has the totals.
let rec = { sub: "sales", by: "day", at: null, who: "" };
async function recordsView() {
  const now = bizDay(), at = rec.at && rec.at < now ? rec.at : now, [from, last] = rec.by === "day" ? [at, at] : span(rec.by, at), to = last > now ? now : last, one = rec.by === "day";
  const [r, emps] = await Promise.all([api("GET", `report?from=${from}&to=${to}`), api("GET", "employees")]);
  if (tab !== "records") return;
  const days = []; for (let x = to; x >= from && x >= RECORD_FROM; x = addD(x, -1)) days.push(x);
  const who = rec.sub === "expenses" ? "" : rec.who, date = x => fmt(x, { weekday: "short", month: "short", day: "numeric" }), sum = (l, k) => l.reduce((a, x) => a + (+x[k] || 0), 0), many = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;
  const strip = l => `<section class="sum pays3 rs" aria-label="Totals">${l.map(([k, v], i) => `<div class="${i === 2 ? "res" : ""}"><span>${k}</span><b class="n">${v}</b></div>`).join("")}</section>`;
  // A week or month folds each day (or person) into one line; tap to open it
  const fold = (title, right, body) => one ? body : `<details class="fold"><summary><b>${title}</b><span class="n">${right}</span></summary>${body}</details>`;
  let html, csv;
  if (rec.sub === "sales") {
    const all = r.sales.filter(s => !who || s.therapist === who), live = all.filter(s => !s.void), by = k => peso(sum(live.filter(s => s.pay === k), "price"));
    html = strip([["Customers", live.length], ["Commissions", peso(sum(live, "commission"))], ["Sales", peso(sum(live, "price"))]]) + `<section class="card sl2"><p class="muted">Cash ${by("cash")}, GCash ${by("gcash")}, Card ${by("card")}, Gift certificate ${by("gift")}</p>${days.map(d => {
      const l = all.filter(s => s.day === d), ok = l.filter(s => !s.void), odd = lookOf({ sales: l, cancelled: (r.cancelled || []).filter(c => c.day === d && (!who || c.items.some(i => i.who === who))) });
      return !l.length && !odd.length ? (one ? `<p class="muted">No sales this day.</p>` : "") : fold(date(d), `${many(ok.length, "customer")}, ${peso(sum(ok, "price"))}`, ordersOf(l).map(saleLine).join("") + (odd.length ? `<ul class="list odd">${odd.map(([, what, why]) => `<li><div class="grow">${what}<br><span class="muted">${why}</span></div></li>`).join("")}</ul>` : "")); }).join("") || `<p class="muted">No sales in these days.</p>`}</section>`;
    csv = [["Day", "Time in", "Paid", "Service", "Therapist", "Customer", "Where", "Payment", "Discount", "ID number", "Price", "Commission", "Voided", "Void reason"], ...all.sort((a, b) => a.at < b.at ? -1 : 1).map(s => [s.day, s.start ? hm(s.start) : "", hm(s.at), s.service, s.therapist, s.customer, WHERE[s.where || "shop"], PAY[s.pay] || s.pay, DISC[s.disc] || "", s.idNo, s.price, s.commission || 0, s.void ? "Yes" : "", s.voidReason])];
  } else if (rec.sub === "att") {
    // The times, plus the days the owner counted someone in without times
    const idOf = n => emps.find(e => e.name === n)?.id, rows = [...r.clock.filter(c => c.in || c.out || Object.keys(c.ask || {}).length).map(c => ({ ...c })), ...r.attendance.flatMap(a => (a.names || []).filter(n => !r.clock.some(c => c.day === a.day && c.name === n && c.in)).map(n => ({ day: a.day, emp: idOf(n), name: n, marked: true })))].filter(c => !who || c.name === who);
    const how = c => c.marked ? ["You counted this day", "w"] : Object.keys(c.ask || {}).length ? ["Waiting for you", "r"] : HOW[[c.out?.how, c.in?.how].find(h => h && h !== "face") || c.in?.how] || ["", ""];
    const open = c => c.in && !c.out && (c.day < now), times = c => c.marked ? "No times" : `${c.in ? clock(c.in.at) : "No Time In"} to ${c.out ? clock(c.out.at) : open(c) ? "no Time Out" : "still in"}`;
    const line = (c, label) => `<li><div class="grow"><b>${label}</b><br><span class="muted n">${times(c)}</span></div>${open(c) ? `<span class="st r">No Time Out</span>` : how(c)[0] ? `<span class="st ${how(c)[1]}">${how(c)[0]}</span>` : ""}${c.emp ? `<button class="btn ghost small" data-fix="${esc(c.emp)}" data-day="${c.day}">Fix time</button>` : ""}</li>`;
    const names = [...new Set(rows.map(c => c.name))].sort(), inDay = c => c.in || c.marked, off = one ? emps.filter(e => e.active !== false && isOff(e, at) && !names.includes(e.name) && (!who || e.name === who)).map(e => e.name) : [];
    const missing = one ? emps.filter(e => e.active !== false && clocksIn(e) && !names.includes(e.name) && !off.includes(e.name) && (!who || e.name === who)).map(e => e.name) : [];
    html = strip([one ? ["Day off", off.length] : ["People", names.length], ["No Time Out", rows.filter(open).length], [one ? "Came in" : "Days in", rows.filter(inDay).length]]) + `<section class="card">${one ? (rows.length ? `<ul class="list">${rows.sort((a, b) => (a.in?.at || "~") < (b.in?.at || "~") ? -1 : 1).map(c => line(c, esc(c.name))).join("")}</ul>` : `<p class="muted">No times this day.</p>`) + (missing.length ? `<p class="away"><b>No times:</b> ${esc(missing.join(", "))}</p>` : "") + (off.length ? `<p class="away"><b>Day off:</b> ${esc(off.join(", "))}</p>` : "")
      : names.map(n => { const l = rows.filter(c => c.name === n).sort((a, b) => a.day < b.day ? 1 : -1), bad = l.filter(open).length; return fold(esc(n), `${many(l.filter(inDay).length, "day")} in${bad ? `, ${bad} with no Time Out` : ""}`, `<ul class="list">${l.map(c => line(c, date(c.day))).join("")}</ul>`); }).join("") || `<p class="muted">No times in these days.</p>`}</section>`;
    csv = [["Day", "Name", "Time in", "Time out", "Checked by"], ...rows.sort((a, b) => a.day < b.day ? -1 : a.day > b.day ? 1 : a.name.localeCompare(b.name)).map(c => [c.day, c.name, hm(c.in?.at), hm(c.out?.at), how(c)[0]])];
  } else {
    const cats = Object.entries(r.expenses.reduce((o, e) => (o[e.cat] = (o[e.cat] || 0) + (+e.amount || 0), o), {})).sort((a, b) => b[1] - a[1]);
    html = strip([["Entries", r.expenses.length], ["Biggest", cats[0] ? esc(cats[0][0]) : "–"], ["Expenses", peso(sum(r.expenses, "amount"))]]) + `<section class="card">${days.map(d => { const l = r.expenses.filter(e => e.day === d); return !l.length ? (one ? `<p class="muted">No expenses this day.</p>` : "") : fold(date(d), peso(sum(l, "amount")), `<ul class="list">${l.map(e => `<li><div class="grow"><b>${esc(e.cat)}</b>${e.note ? `<br><span class="muted">${esc(e.note)}</span>` : ""}</div><b class="n">${peso(e.amount)}</b></li>`).join("")}</ul>`); }).join("") || `<p class="muted">No expenses in these days.</p>`}</section>`;
    csv = [["Day", "Expense", "Note", "Amount"], ...r.expenses.sort((a, b) => a.day < b.day ? -1 : 1).map(e => [e.day, e.cat, e.note, e.amount])];
  }
  const seg = (k, cur, l) => l.map(([v, t]) => `<button type="button" data-${k}="${v}" aria-pressed="${v === cur}">${t}</button>`).join("");
  const people = [...new Set([...emps.filter(e => rec.sub === "sales" ? e.role === "in" || e.role === "out" : clocksIn(e)).map(e => e.name), ...(rec.who ? [rec.who] : [])])].sort();
  $("#main").innerHTML = `<div class="phead2"><h2 class="ask">Records</h2><button class="btn ghost small" id="rcsv" ${csv.length > 1 ? "" : "disabled"}>Download</button><div class="subtabs" role="group" aria-label="Kind of record">${seg("sub", rec.sub, [["sales", "Sales"], ["att", "Attendance"], ["expenses", "Expenses"]])}</div></div>
    <div class="recbar"><div class="seg tri3" role="group" aria-label="Show">${seg("by", rec.by, [["day", "Day"], ["week", "Week"], ["month", "Month"]])}</div>
      <div class="monthnav"><button class="btn ghost" data-mv="-1" aria-label="Earlier" ${from <= RECORD_FROM ? "disabled" : ""}>‹</button><h2 aria-live="polite">${one ? (at === now ? "Today, " : at === bizDay(1) ? "Yesterday, " : "") + fmt(at, { weekday: at < bizDay(1) ? "long" : undefined, month: "long", day: "numeric" }) : spanLabel(rec.by, [from, last])}</h2><button class="btn ghost" data-mv="1" aria-label="Later" ${last >= now ? "disabled" : ""}>›</button></div>
      ${one ? `<input type="date" id="rday" aria-label="Go to a date" min="${RECORD_FROM}" max="${now}" value="${at}">` : ""}
      ${rec.sub === "expenses" ? "" : `<select id="rwho" aria-label="Show one person"><option value="">Everyone</option>${people.map(n => `<option${n === rec.who ? " selected" : ""}>${esc(n)}</option>`).join("")}</select>`}</div>${html}`;
  const go = x => { rec = { ...rec, ...x }; if (rec.at && rec.at < RECORD_FROM) rec.at = RECORD_FROM; return recordsView(); };
  $("#main").onclick = e => { const b = e.target.closest("button"); if (!b) return;
    if (b.dataset.fix) return fixTime(b.dataset.fix, b.dataset.day, "records");
    if (b.dataset.sub) return go({ sub: b.dataset.sub, who: "" });
    if (b.dataset.by) return go({ by: b.dataset.by });
    if (b.dataset.mv) return go({ at: addD(b.dataset.mv < 0 ? from : last, +b.dataset.mv) });
    if (b.id === "rcsv") { // the mark at the start makes Excel read ₱ and ñ; a cell that starts like a formula gets a quote so it stays text
      const cell = v => { v = String(v ?? ""); if (/^[=+\-@\t\r]/.test(v)) v = "'" + v; return /[",\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v; };
      const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(new Blob(["\ufeff" + csv.map(l => l.map(cell).join(",")).join("\r\n")], { type: "text/csv" })), download: `bodyworks-${{ sales: "sales", att: "attendance", expenses: "expenses" }[rec.sub]}-${from}${one ? "" : "-to-" + to}.csv` });
      a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60e3); } };
  $("#main").onchange = e => { if (e.target.id === "rday" && e.target.value) go({ at: e.target.value }); if (e.target.id === "rwho") go({ who: e.target.value }); };
}

// On a phone, Records, Analytics and Settings sit behind More
function moreView() {
  $("#main").innerHTML = `<h2 class="ask">More</h2><div class="tiles two-tiles"><button class="tile" data-go="records">${ic("records")}<b>Records</b><small>Every sale and Time In</small></button><button class="tile" data-go="reports">${ic("reports")}<b>Analytics</b><small>Weeks, months, years</small></button><button class="tile" data-go="settings">${ic("settings")}<b>Settings</b><small>Prices, passwords, backup</small></button></div>`;
  $("#main").onclick = e => { const b = e.target.closest("[data-go]"); if (b) show(b.dataset.go); };
}

// ---------- Owner: add an expense, one step per screen ----------
async function expenseView(step = 1, pick = {}) {
  if (step === 1) {
    const recent = (await api("GET", "expenses")).filter(e => e.day >= bizDay(1)).sort((a, b) => a.day < b.day ? 1 : -1);
    if (tab !== "expense") return;
    const list = (label, day) => { const l = recent.filter(e => e.day === day), sum = l.reduce((a, e) => a + (+e.amount || 0), 0);
      return `<section class="card"><div class="slhead"><h2>${label}</h2><b class="n">${peso(sum)}</b></div>${l.length ? `<ul class="list">${l.map(e => `<li><div class="grow"><b>${esc(e.cat)}</b>${e.note ? `<br><span class="muted">${esc(e.note)}</span>` : ""}</div><b class="n">${peso(e.amount)}</b><button class="btn danger small" data-del="${e.id}" aria-label="Remove ${esc(e.cat)} ${peso(e.amount)}">Remove</button></li>`).join("")}</ul>` : `<p class="muted">Nothing yet.</p>`}</section>`; };
    $("#main").innerHTML = `<h2 class="ask">What did you pay for?</h2><div class="exp2">
      <div class="tiles">${EXP.map((x, i) => `<button class="tile" data-i="${i}">${ic(x.icon)}<b>${x.cat}</b>${x.note ? `<small>${x.note}</small>` : ""}</button>`).join("")}</div>
      <div class="col">${list("Today", bizDay())}${list("Yesterday", bizDay(1))}</div></div>`;
    $("#main").onclick = async e => {
      const t = e.target.closest(".tile"); if (t) return expenseView(2, { ...EXP[t.dataset.i], day: bizDay() });
      const d = e.target.closest("[data-del]"); if (d && confirmTap(d, "Tap again to remove")) { await api("DELETE", "expenses/" + d.dataset.del); expenseView(); }
    };
    return;
  }
  $("#main").onclick = null;
  if (step === 2) {
    $("#main").innerHTML = `<button class="btn ghost" id="back">‹ Back</button>
      <h2 class="ask">${ic(pick.icon)} ${pick.cat}</h2>
      <form id="ef" class="slim"><label for="amt" class="ask-sub">How much?</label>
        <div class="money"><span aria-hidden="true">₱</span><input id="amt" type="number" inputmode="decimal" min="1" step="0.01" required value="${pick.amount || ""}" autofocus></div>
        ${pick.cat === "Other" ? `<label for="note" class="ask-sub">What was it for?</label><input id="note" required maxlength="100">` : ""}
        <p class="ask-sub">When?</p>
        <div class="seg" role="group" aria-label="When"><button type="button" data-day="${bizDay()}">Today</button><button type="button" data-day="${bizDay(1)}">Yesterday</button></div>
        <p class="msg err" id="eerr" role="alert"></p>
        <button class="btn huge">Save</button></form>`;
    const paint = () => document.querySelectorAll(".seg button").forEach(b => b.setAttribute("aria-pressed", b.dataset.day === pick.day));
    paint();
    $(".seg").onclick = e => { if (e.target.dataset.day) { pick.day = e.target.dataset.day; paint(); } };
    $("#back").onclick = () => expenseView();
    $("#ef").onsubmit = async e => {
      e.preventDefault();
      const amount = +$("#amt").value;
      try { await api("PUT", "expenses/" + crypto.randomUUID(), { day: pick.day, cat: pick.cat, amount, note: $("#note")?.value.trim() || "" }); expenseView(3, { ...pick, amount }); }
      catch (err) { $("#eerr").textContent = "Not saved. Please try again. (" + err.message + ")"; }
    };
    return;
  }
  $("#main").innerHTML = `<div class="done" role="status"><span class="tick">${ic("check")}</span><h2>Saved</h2><p>${pick.cat} · <b class="n">${peso(pick.amount)}</b><br>${pick.day === bizDay() ? "Today" : "Yesterday"}</p>
    <button class="btn huge" id="again">Add another expense</button><button class="btn ghost wide" id="home">Back to today</button></div>`;
  $("#again").onclick = () => expenseView(); $("#home").onclick = () => show("today");
}

// ---------- POS (cashier) ----------
// Landscape tablet: choices on the left, the order on the right. A massage is started when it begins
// (so the therapist shows as busy) and paid at the end; a sale can also be recorded straight away.
let pos, pick = {}, order = [], openId = null, cashIn = null;
// Longer massages: 30 more minutes cost ext30 (set per service), up to 2.5 hours
const ext30Of = s => s.ext30 != null && s.ext30 !== "" ? +s.ext30 || 0 : /ventosa|hot stone|herbal|specialty/i.test(s.name + " " + (s.group || "")) ? Math.round((+s.price || 0) * 0.35) : Math.round((+s.price || 0) * 30 / minsOf(s)); // same as the server
const hrsLabel = m => `${m / 60} ${m === 60 ? "hr" : "hrs"}`;
const lengths = svc => svc.ext30 ? Array.from({ length: Math.max(0, Math.floor((150 - svc.mins) / 30)) + 1 }, (_, k) => k * 30) : [0];
const minsOf = s => +s.mins || (/one hour/i.test(s.group || "") ? 60 : /whole body/i.test(s.name || "") ? 120 : 90); // same default as the server
const clock = t => new Date(t).toLocaleTimeString("en-PH", { hour: "numeric", minute: "2-digit", timeZone: "Asia/Manila" });
// When each therapist is free again: start of their in-progress massage plus its length
function busy() {
  const b = {};
  for (const o of pos.open) for (const it of o.items) b[it.therapist] = Math.max(b[it.therapist] || 0, Date.parse(o.start) + it.mins * 60e3);
  return b;
}
async function posView() {
  pos = await api("GET", "pos"); pos.services.sort((a, b) => a.price - b.price);
  stats();
  const groups = [...new Set(pos.services.map(s => s.group))];
  $("#main").innerHTML = `<div class="posgrid"><section class="posleft">
    <div id="booked"></div>
    <div id="inprog"></div>
    ${!pos.services.length ? `<div class="card">No services yet. Ask the owner to add them.</div>` : ""}
    <h2 class="stp" id="s1"><span class="num" id="n1">1</span>Service</h2>
    ${groups.map(g => `${g ? `<p class="grp">${esc(g)}</p>` : ""}<div class="grid" role="group" aria-labelledby="s1">${pos.services.filter(s => s.group === g).map(s =>
      `<button class="pick svc" data-k="service" data-v="${esc(s.id)}"><b>${esc(s.name)}</b><span class="n p">${peso(s.price)}</span></button>`).join("")}</div>`).join("")}
    <h2 class="stp" id="s2"><span class="num" id="n2">2</span>Therapist</h2>
    <div class="ths" id="ths" role="group" aria-labelledby="s2"></div>
  </section>
  <aside class="panel" aria-label="This order">
    <div class="phead"><h2 id="ptitle">This order</h2><button class="link dark" id="clear" hidden>Clear</button></div>
    <ul class="lines" id="lines"></ul>
    <button class="addbtn" id="more">＋ Add</button>
    <div id="namebox"><label for="cname">Customer name <span class="muted">(if they give it)</span></label><input id="cname" autocomplete="off" maxlength="60"></div>
    <div class="prow"><span>Discount</span><span class="tog" role="group" aria-label="Discount">${Object.entries({ "": "None", senior: "Senior/PWD 10%", student: "Student 5%" }).map(([k, l]) => `<button data-k="disc" data-v="${k}">${l}</button>`).join("")}</span></div>
    <div id="idbox" hidden><label for="idno">ID number (senior, PWD or student)</label><input id="idno" autocomplete="off" maxlength="30"></div>
    <div class="prow"><span>Where</span><span class="tog" role="group" aria-label="Where">${Object.entries(WHERE).map(([k, l]) => `<button data-k="where" data-v="${k}">${l.replace(" service", "")}</button>`).join("")}</span></div>
    <div id="hrsrow"></div>
    <p class="plabel" id="s3">Payment</p>
    <div class="pays" role="group" aria-labelledby="s3">${Object.entries(PAY).map(([k, l]) => `<button class="pick" data-k="pay" data-v="${k}">${l}</button>`).join("")}</div>
    <div id="giftbox" hidden><label for="gift">Gift certificate code</label><input id="gift" placeholder="e.g. C12" autocapitalize="characters" autocomplete="off"></div>
    <div class="cash" id="cashbox" hidden><b>Cash received</b><div class="q" id="quick"></div><div class="chg" id="change"></div></div>
    <div class="grow"></div>
    <div class="actions"><div class="tot"><span>Total</span><b class="n" id="total">₱0</b></div>
      <p class="msg err" id="pmsg" role="alert"></p>
      <div class="btns"><button class="btn ghost" id="startbtn">Start massage</button><button class="btn" id="sell" disabled>Pick a service</button></div></div>
  </aside></div>`;
  $("#main").onclick = async e => {
    const b = e.target.closest("[data-k]");
    if (b) {
      pick[b.dataset.k] = b.dataset.v;
      if (b.dataset.k === "pay") cashIn = null;
      if (b.dataset.k === "service") pick.ext = "0";
      paint();
      if (b.dataset.k === "service" && !pick.therapist) $("#s2").scrollIntoView({ behavior: "smooth", block: "start" });
      if (b.dataset.k === "pay" && pick.pay === "gift") $("#gift").focus();
      return;
    }
    const q = e.target.closest("[data-cash]"); if (q) { cashIn = +q.dataset.cash; $("#cashin").value = ""; return paint(); }
    if (e.target.closest("#more")) { order.push(cur()); delete pick.service; delete pick.therapist; pick.disc = ""; pick.ext = "0"; $("#idno").value = $("#cname").value = ""; paint(); return $("#s1").scrollIntoView({ behavior: "smooth" }); }
    const x = e.target.closest("[data-drop]"); if (x) { const i = +x.dataset.drop; i < order.length ? order.splice(i, 1) : (delete pick.service, delete pick.therapist); return paint(); }
    const o = e.target.closest("[data-open]"); if (o) return loadOpen(pos.open.find(v => v.id === o.dataset.open));
    // Add-on: more time on a line; on a started massage it is saved right away so "Busy until" moves
    const ad = e.target.closest("[data-addon]"); if (ad) { const it = order[+ad.dataset.line], ext = (+it.ext || 0) === +ad.dataset.addon ? 0 : +ad.dataset.addon;
      if (openId && it.oi != null) try { ad.disabled = true; await api("POST", `open/${openId}/hours`, { item: it.oi, ext }); pos.open = (await api("GET", "pos")).open; } catch (err) { $("#pmsg").textContent = err.message; return paint(); }
      if (ext) it.ext = ext; else delete it.ext; return paint(); }
    // Tapping a booking fills in its service, therapist and name
    const bk = e.target.closest("[data-book]"); if (bk) { const r = pos.reservations.find(v => v.id === bk.dataset.book); if (!r) return;
      if (!svcOf(r.service)) return; reset();
      // A group: each person with a named therapist goes on the order; the rest wait in the picker for the cashier to choose
      const ts = (r.therapists || [r.therapist ? { id: r.therapist } : null]).map(t => t && thOf(t.id) ? t.id : "");
      const named = ts.filter(Boolean), open = ts.length - named.length;
      for (const id of open ? named : named.slice(0, -1)) order.push({ service: r.service, therapist: id, customer: r.customer });
      pick.service = r.service; if (!open) pick.therapist = named.at(-1); $("#cname").value = r.customer; return paint(); }
    if (e.target.closest("#clear")) {
      if (openId) { if (!confirmTap($("#clear"), "Tap again to cancel it")) return; await api("DELETE", "open/" + openId); return posView(); }
      return reset();
    }
    if (e.target.closest("#startbtn")) return startMassage();
    if (e.target.closest("#sell")) return sell();
  };
  $("#gift").oninput = $("#idno").oninput = $("#cname").oninput = paint;
  const k = kept; kept = null;
  // Back from another tab: carry on with the order, unless something in it was removed or already paid meanwhile
  if (!k || (openId && !pos.open.some(o => o.id === openId)) || [...order, pick].some(it => (it.service && !svcOf(it.service)) || (it.therapist && !thOf(it.therapist)))) return reset();
  for (const id in k) $("#" + id).value = k[id];
  paint();
}
let kept = null;
const busyOrder = () => !!(order.length || pick.service || pick.therapist || openId || $("#cname")?.value.trim());
function reset() { pick = { where: "shop", disc: "" }; order = []; openId = null; cashIn = null; $("#gift").value = $("#idno").value = $("#cname").value = ""; $("#pmsg").textContent = ""; paint(); }
// Paying at the end for a massage that was started
function loadOpen(o) {
  if (!o) return;
  reset(); openId = o.id; pick.where = o.where || "shop";
  order = o.items.map((it, oi) => ({ ...it, oi })).filter(it => svcOf(it.service) && thOf(it.therapist)).map(({ service, therapist, customer, disc, idNo, ext, oi }) => ({ service, therapist, oi, ...(ext && { ext }), ...(customer && { customer }), ...(disc && { disc, idNo }) }));
  paint(); $(".panel").scrollIntoView({ behavior: "smooth", block: "nearest" });
}
const svcOf = id => pos.services.find(s => s.id === id), thOf = id => pos.therapists.find(t => t.id === id);
// What will be saved: the services already added, plus the one being picked if it has a therapist
const cur = () => ({ service: pick.service, therapist: pick.therapist, ...(+pick.ext && { ext: +pick.ext }), ...($("#cname").value.trim() && { customer: $("#cname").value.trim() }), ...(pick.disc && { disc: pick.disc, idNo: $("#idno").value.trim() }) });
const items = () => [...order, ...(pick.service && pick.therapist ? [cur()] : [])];
const listOf = (svc, ext = 0) => svc.price + svc.ext30 * ext / 30;
const priceOf = it => { const l = listOf(svcOf(it.service), it.ext); return it.disc ? Math.round(l * (1 - (RATE[it.disc] || 0))) : l; }; // same as the server
const nameOf = it => svcOf(it.service).name + (it.ext ? " · " + hrsLabel(svcOf(it.service).mins + it.ext) : "");
// Add-on for a line (a started massage too): +30, +60, +90 or +120 minutes at that massage's rate; tap the chosen one again to take it off
const hrsSel = (it, i) => { const svc = svcOf(it.service), e = +it.ext || 0; if (!svc.ext30) return "";
  return `<span class="addl">Add-on minutes</span><span class="tog addon" role="group" aria-label="Add-on minutes">${[30, 60, 90, 120].map(m => `<button data-addon="${m}" data-line="${i}" aria-pressed="${e === m}" aria-label="${m} more minutes">＋${m}<small>${peso(svc.ext30 * m / 30)}</small></button>`).join("")}</span>`; };
const totalOf = () => items().reduce((a, it) => a + priceOf(it), 0);
// The next bookings today (from 30 minutes ago on), at the top of New sale
function booked() {
  const t = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Manila", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date()), h = +t.slice(0, 2);
  const nowKey = h >= 6 && h < 12 ? 0 : slotKey(t) - 30, next = (pos.reservations || []).filter(r => !r.cancelled && slotKey(r.time) >= nowKey).sort((a, b) => slotKey(a.time) - slotKey(b.time)).slice(0, 3);
  $("#booked").innerHTML = next.length ? `<h2 class="stp"><span class="num bkn">${next.length}</span>Booked today</h2><div class="inprog">${next.map(r => `<button class="ip bk" data-book="${esc(r.id)}"><b>${hhmm(r.time)} · ${esc(r.customer)}${r.people > 1 ? ` (${r.people})` : ""}</b><span>${esc(r.serviceName)}</span><small>${r.who ? esc(r.who) : "Any therapist"}${r.note ? " · " + esc(r.note) : ""}</small></button>`).join("")}</div>` : "";
}
function paint() {
  booked();
  document.querySelectorAll("#main [data-k]").forEach(b => b.setAttribute("aria-pressed", (pick[b.dataset.k] ?? "") === b.dataset.v));
  // In progress: who is with a customer, and since when
  const now = Date.now();
  $("#inprog").innerHTML = pos.open.length ? `<h2 class="stp"><span class="num busyn">${pos.open.length}</span>In progress</h2><div class="inprog">${pos.open.map(o => {
    const end = Math.max(...o.items.map(it => Date.parse(o.start) + it.mins * 60e3)), done = end <= now;
    return `<button class="ip${o.id === openId ? " on" : ""}${done ? " due" : ""}" data-open="${esc(o.id)}"><b>${o.items.map(it => esc(it.who)).join(", ")}</b><span>${o.items.map(it => esc(it.name)).join(", ")}</span>
      <small>${done ? `Finished ${clock(end)} · tap to pay` : `Started ${clock(o.start)} · until ${clock(end)}`}</small></button>`; }).join("")}</div>` : "";
  const b = busy();
  $("#ths").innerHTML = pos.therapists.map(t => { const until = b[t.id], on = pick.therapist === t.id, off = !until && pos.staff.some(s => s.id === t.id && s.off && !s.in);
    return `<button class="th${(until || off) && !on ? " busy" : ""}" data-k="therapist" data-v="${esc(t.id)}" aria-pressed="${on}"><b>${esc(t.name)}</b><small>${until ? (until > now ? "Busy until " + clock(until) : "Finishing up") : off ? "Day off" : "Free"}</small></button>`; }).join("") || `<span class="muted">No therapists yet.</span>`;
  $("#n1").classList.toggle("fin", !!(pick.service || order.length)); $("#n2").classList.toggle("fin", !!(pick.therapist || order.length));
  // The order panel
  const half = pick.service && !pick.therapist, list = items(), total = totalOf(), needId = pick.disc && !$("#idno").value.trim();
  const o = openId && pos.open.find(v => v.id === openId);
  $("#ptitle").textContent = o ? `Started ${clock(o.start)}` : "This order";
  $("#clear").hidden = !openId && !list.length && !pick.service; $("#clear").textContent = openId ? "Cancel massage" : "Clear";
  $("#lines").innerHTML = [...list.map((it, i) => `<li><div class="grow"><b>${esc(nameOf(it))}</b><small>${it.customer ? esc(it.customer) + " · " : ""}${esc(thOf(it.therapist).name)}${it.disc ? ` · ${DISC[it.disc]} −${RATE[it.disc] * 100}%` : ""}</small>${i < order.length ? hrsSel(it, i) : ""}</div><b class="n">${peso(priceOf(it))}</b><button class="x" data-drop="${i}" aria-label="Take out ${esc(nameOf(it))}">✕</button></li>`),
    half ? `<li class="next"><div class="grow"><b>${esc(svcOf(pick.service).name)}</b><small>Pick a therapist</small></div><b class="n">${peso(svcOf(pick.service).price)}</b><button class="x" data-drop="${order.length}" aria-label="Take out">✕</button></li>` : ""].join("")
    || `<li class="empty">Pick a service and a therapist.</li>`;
  $("#more").disabled = !(pick.service && pick.therapist) || needId;
  $("#idbox").hidden = !pick.disc;
  // Hours, under Where: how long the massage being picked runs, with its price
  const ps = pick.service && svcOf(pick.service), ls = ps ? lengths(ps) : [];
  $("#hrsrow").innerHTML = ls.length > 1 ? `<div class="prow"><span>Hours</span><span class="tog hrs" role="group" aria-label="Hours">${ls.map(e => `<button data-k="ext" data-v="${e}" aria-pressed="${(+pick.ext || 0) === e}">${hrsLabel(ps.mins + e)}<small>${peso(listOf(ps, e))}</small></button>`).join("")}</span></div>` : "";
  $("#giftbox").hidden = pick.pay !== "gift";
  // Cash: quick amounts the customer is likely to hand over, and the change to give back
  $("#cashbox").hidden = pick.pay !== "cash" || !total;
  if (pick.pay === "cash" && total) {
    const quick = [total, ...[100, 500, 1000].map(n => Math.ceil(total / n) * n).filter((v, i, a) => v > total && a.indexOf(v) === i)].slice(0, 3);
    // Keep what the cashier typed when the panel redraws
    const focused = document.activeElement?.id === "cashin", typed = focused ? $("#cashin").value : cashIn != null && !quick.includes(cashIn) ? String(cashIn) : "";
    $("#quick").innerHTML = quick.map((v, i) => `<button data-cash="${v}" aria-pressed="${cashIn === v}">${i ? peso(v) : "Exact"}</button>`).join("") + `<input id="cashin" class="amt" inputmode="numeric" placeholder="₱ Amount" aria-label="Cash received" value="${typed}">`;
    const ci = $("#cashin"); ci.oninput = () => { cashIn = +ci.value.replace(/\D/g, "") || null; paintChange(); };
    if (focused) { ci.focus(); ci.setSelectionRange(typed.length, typed.length); }
    paintChange();
  }
  $("#total").textContent = peso(total);
  const ready = list.length && !half && !needId && pick.pay && (pick.pay !== "gift" || $("#gift").value.trim());
  $("#sell").disabled = !ready;
  $("#sell").textContent = half ? "Pick a therapist" : needId ? "Enter the ID number" : !list.length ? "Pick a service" : !pick.pay ? "Pick a payment" : !ready ? "Enter the gift code" : `Record sale · ${peso(total)}`;
  $("#startbtn").hidden = !!openId; $("#startbtn").disabled = !list.length || half || needId;
}
function paintChange() {
  const total = totalOf(), c = $("#change");
  c.className = "chg" + (cashIn != null && cashIn < total ? " short" : "");
  c.innerHTML = cashIn == null ? "" : cashIn < total ? `<span>Short by</span><b class="n">${peso(total - cashIn)}</b>` : `<span>Change to give</span><b class="n">${peso(cashIn - total)}</b>`;
  document.querySelectorAll("[data-cash]").forEach(b => b.setAttribute("aria-pressed", cashIn === +b.dataset.cash && !$("#cashin").value));
}
// A big confirmation that goes away by itself, so the cashier knows it worked
$("#done").onclick = () => $("#done").hidden = true;
function done(title, detail) {
  $("#donet").textContent = title; $("#doned").innerHTML = detail; $("#done").hidden = false;
  clearTimeout(done.t); done.t = setTimeout(() => $("#done").hidden = true, 2600);
}
async function startMassage() {
  const list = items(); $("#startbtn").disabled = true;
  try {
    await api("POST", "open", { items: list, where: pick.where });
    done("Massage started", list.map(it => `${esc(thOf(it.therapist).name)} until ${clock(Date.now() + minsOf(svcOf(it.service)) * 60e3)}`).join("<br>"));
    posView();
  } catch (e) { $("#pmsg").textContent = e.message; paint(); }
}
async function sell() {
  const list = items(), total = totalOf(), change = pick.pay === "cash" && cashIn > total ? cashIn - total : 0; $("#sell").disabled = true;
  try {
    await api("POST", "sales", { items: list, where: pick.where, pay: pick.pay, gift: $("#gift").value, ...(openId && { open: openId }) });
    done("Sale recorded", `${list.map(it => esc(svcOf(it.service).name)).join(", ")} · ${peso(total)} ${PAY[pick.pay].toLowerCase()}${change ? `<br><b>Give ${peso(change)} change</b>` : ""}`);
    posView();
  } catch (e) { $("#pmsg").textContent = e.message; paint(); }
}
// Customers and sales so far today, in the top bar
// The red count on the corner of the cashier's Bookings tab. It stays until someone taps "Got it" on the Bookings screen.
// Kept on this tablet as the time of the newest booking seen (the server's time, so a wrong tablet clock can't hide one).
const unseen = () => (pos?.booked || []).filter(r => r.created > (localStorage.bookingsSeen || "")).sort((a, b) => a.created < b.created ? 1 : -1);
function badge() {
  const b = $("#newn"), n = unseen().length; if (!b || b.dataset.n === String(n)) return;
  b.dataset.n = n; b.innerHTML = n ? `<b>${n > 9 ? "9+" : n}</b><span class="sr"> new booking${n > 1 ? "s" : ""}</span>` : "";
}
function stats() {
  badge();
  const live = pos.sales.filter(s => !s.void);
  $("#ccust").textContent = live.length; $("#csales").textContent = peso(live.reduce((a, s) => a + s.price, 0));
}
function tick() {
  if (!$("#ctime")) return;
  $("#ctime").textContent = clock(Date.now());
  $("#cdate").textContent = new Date().toLocaleDateString("en-PH", { weekday: "short", month: "short", day: "numeric", timeZone: "Asia/Manila" });
}
setInterval(() => { tick(); if (tab === "pos" && pos && $("#ths")) paint(); }, 20e3);
// Today's sales tab: totals by payment, each order once (a group order has one Void for everyone), customers per therapist
async function salesView() {
  pos = await api("GET", "pos"); stats();
  const live = pos.sales.filter(s => !s.void), sum = l => l.reduce((a, s) => a + s.price, 0), by = k => sum(live.filter(s => s.pay === k));
  const orders = Object.values(pos.sales.reduce((a, s) => ((a[s.order] ||= []).push(s), a), {}));
  const per = {}; for (const s of live) per[s.therapist] = (per[s.therapist] || 0) + 1;
  const tile = (l, v) => `<div class="tile"><small>${l}</small><b class="n">${v}</b></div>`;
  $("#main").innerHTML = `<div class="salesv">
    <div class="tiles">${tile("Customers", live.length)}${tile("Total sales", peso(sum(live)))}${tile("Cash", peso(by("cash")))}${tile("Petty cash", peso(PETTY))}${tile("GCash", peso(by("gcash")))}${tile("Card", peso(by("card")))}${by("gift") ? tile("Gift certificate", peso(by("gift"))) : ""}</div>
    <div class="scols"><div class="card"><h2>Sales, newest first</h2>${!orders.length ? `<p class="muted">No sales yet today.</p>` : `<ul class="list srows">${orders.map(l => {
      const s = l[0], v = l.every(x => x.void), names = [...new Set(l.map(x => x.service))], tags = [l.length > 1 && `${l.length} people`, ...new Set(l.map(x => x.disc && DISC[x.disc])), s.where === "outbound" && "Outbound"].filter(Boolean);
      return `<li class="${v ? "void" : ""}"><span class="t n">${clock(s.at)}</span><div class="grow"><b>${esc(names.length === 1 && l.length > 1 ? `${names[0]} ×${l.length}` : names.join(", "))}</b>${tags.map(t => `<span class="tag">${esc(t)}</span>`).join("")}
        <small>${l.some(x => x.customer) ? esc(l.map(x => x.customer).filter(Boolean).join(", ")) + " · " : ""}${esc([...new Set(l.map(x => x.therapist))].join(", "))} · ${PAY[s.pay]}${s.gift ? " " + esc(s.gift) : ""}${v ? " · voided" : ""}</small></div><b class="n amt">${peso(sum(l))}</b>
        ${v ? "<span></span>" : `<button class="btn danger small" data-void="${l.filter(x => !x.void).map(x => x.id).join(",")}" aria-label="Void ${esc(names.join(", "))}">Void</button>`}</li>`; }).join("")}</ul>`}</div>
    <div class="card"><h2>Customers per therapist</h2>${Object.keys(per).length ? `<ul class="list">${Object.entries(per).sort((a, b) => b[1] - a[1]).map(([n, c]) => `<li><span class="grow">${esc(n)}</span><b class="n">${c}</b></li>`).join("")}</ul>` : `<p class="muted">None yet.</p>`}
      <p class="muted small">Voided sales are left out of every total.</p></div></div></div>`;
  // Void asks the cashier to type why; the owner sees the reason on her sales list
  $("#main").onclick = e => {
    const b = e.target.closest("[data-void]"); if (!b || b.closest("li").querySelector(".vr")) return;
    b.closest("li").insertAdjacentHTML("beforeend", `<form class="vr"><label class="sr" for="vr${b.dataset.void.slice(0, 8)}">Why void it?</label><input id="vr${b.dataset.void.slice(0, 8)}" required maxlength="100" placeholder="Why void it? e.g. wrong service" autocomplete="off"><button class="btn danger small">Void</button><p class="msg err" role="alert"></p></form>`);
    const f = b.closest("li").querySelector(".vr"); f.querySelector("input").focus();
    f.onsubmit = async ev => { ev.preventDefault(); f.querySelector("button").disabled = true;
      try { for (const id of b.dataset.void.split(",")) await api("POST", `sales/${id}/void`, { reason: f.querySelector("input").value }); salesView(); }
      catch (err) { f.querySelector(".msg").textContent = err.message; f.querySelector("button").disabled = false; } };
  };
}

// ---------- Owner: Payday ----------
// Every therapist is paid on Sunday for Monday to Sunday. One row each with a pay slip, and Mark as paid once the money is handed over.
let payWeek = 0; // 0 = this week, 1 = last week
async function payView() {
  const monOf = x => addD(x, -((new Date(x + "T12:00:00Z").getUTCDay() + 6) % 7));
  const mon = monOf(addD(bizDay(), -7 * payWeek)), sun = addD(mon, 6), short = x => fmt(x, { month: "short", day: "numeric" });
  $("#main").innerHTML = `<p class="muted">Loading…</p>`;
  const [r, paid] = await Promise.all([api("GET", `report?from=${mon}&to=${sun}`), api("GET", "payouts")]);
  const done = Object.fromEntries(paid.filter(x => x.week === mon).map(x => [x.name, x]));
  const total = r.pay.reduce((a, p) => a + p.total, 0), nPaid = r.pay.filter(p => done[p.name]).length;
  // Pay slip: each day's customers and commission, plus the allowance on days in
  const slip = p => { const ds = {}; for (const s of r.sales) if (!s.void && s.therapist === p.name) { const d = ds[s.day] ||= { n: 0, v: 0, c: 0 }; d.n++; d.v += s.price; d.c += s.commission || 0; }
    for (const a of r.attendance) if ((a.names || []).includes(p.name)) ds[a.day] ||= { n: 0, v: 0, c: 0 };
    if (p.role === "out") for (const c of r.clock) if (c.in && c.out && c.name === p.name) ds[c.day] ||= { n: 0, v: 0, c: 0 };
    return table(["Day", "Customers", "Sales", "Commission"], Object.keys(ds).sort().map(k => [fmt(k, { weekday: "short", month: "short", day: "numeric" }), ds[k].n, peso(ds[k].v), peso(ds[k].c)])); };
  // Time Out opens at 2 AM, after payday, so on payday the ₱150 of people still in is not counted yet
  const today = bizDay(), later = r.clock.filter(c => c.day === today && c.in && !c.out && r.stayOut.includes(c.emp) && !r.sales.some(s => !s.void && s.day === today && s.therapist === c.name) && !r.attendance.some(a => a.day === today && a.names?.includes(c.name))).map(c => c.name);
  $("#main").innerHTML = `
    <div class="phead2"><h2 class="ask">Payday, Sunday ${fmt(sun, { month: "long", day: "numeric" })}<small class="muted">For ${short(mon)} to ${short(sun)}. Tap Mark as paid after handing over the money.</small></h2>
    <div class="seg" role="group" aria-label="Week"><button type="button" data-w="0" aria-pressed="${!payWeek}">This week</button><button type="button" data-w="1" aria-pressed="${!!payWeek}">Last week</button></div></div>
    ${r.pay.length ? `<section class="sum pays3" aria-label="This payday"><div><span>Total pay</span><b class="n">${peso(total)}</b></div><div><span>Paid already</span><b class="n">${nPaid} of ${r.pay.length}</b></div><div class="res"><span>Still to pay</span><b class="n">${peso(r.pay.filter(p => !done[p.name]).reduce((a, p) => a + p.total, 0))}</b></div></section>` : ""}
    ${later.length ? `<p class="card"><b>${esc(later.join(", "))}</b>: today's ₱150 is added after they time out at 2 AM. To pay it now, open their name on the Employees page and tap “Count today as a day in” first.</p>` : ""}
    ${r.pay.length ? `<section class="card"><table class="payt"><thead><tr><th>Name</th><th class="r">Customers</th><th class="r">Commission</th><th class="r">Allowance</th><th class="r">Penalty</th><th class="r">To pay</th><th></th></tr></thead><tbody>${r.pay.map((p, i) => { const x = done[p.name], cell = (l, v, c = "") => `<td class="r ${c}" data-l="${l}">${v}</td>`; return `<tr data-name="${esc(p.name)}" class="${x ? "paid" : ""}">
        <td><b>${esc(p.name)}</b><small>${p.role === "out" ? "Stay-out" : "Stay-in"}</small><small class="ph">${p.clients} ${p.clients === 1 ? "customer" : "customers"}, ${peso(p.sales)} sales<br>Commission ${peso(p.commission)}${p.allowance ? `, allowance ${peso(p.allowance)}` : ""}${p.penalties ? `, <span class="neg">penalty ${peso(p.penalties)}</span>` : ""}</small></td>${cell("Customers", `${p.clients}<small>${peso(p.sales)} sales</small>`)}${cell("Commission", peso(p.commission))}${cell("Allowance", p.allowance ? `${peso(p.allowance)}<small>${p.days} ${p.days === 1 ? "day" : "days"} in</small>` : "–", p.allowance ? "" : "no")}${cell("Penalty", p.penalties ? "− " + peso(p.penalties) : "–", p.penalties ? "neg" : "no")}
        <td class="r pay" data-l="To pay"><b>${peso(p.total)}</b>${x && x.amount !== p.total ? `<small class="neg">Paid ${peso(x.amount)}, pay changed by ${p.total > x.amount ? "+" : "−"}${peso(Math.abs(p.total - x.amount))}</small>` : ""}</td>
        <td class="r act"><button class="btn ghost small" data-slip aria-expanded="false" aria-controls="slip${i}">Pay slip</button>${x ? `<span class="st g">✓ Paid ${fmt(x.at.slice(0, 10), { month: "short", day: "numeric" })}</span><button class="btn ghost small" data-undo="${esc(x.id)}">Undo</button>` : `<button class="btn small" data-paid>Mark as paid</button>`}</td></tr>
        <tr class="slip" id="slip${i}" hidden><td colspan="7">${slip(p)}</td></tr>`; }).join("")}</tbody></table></section>`
      : `<p class="muted">No customers this week yet.</p>`}`;
  $("#main").onclick = async e => {
    const w = e.target.closest("[data-w]"); if (w) { payWeek = +w.dataset.w; return payView(); }
    const b = e.target.closest("button"), card = b?.closest("[data-name]"); if (!card) return;
    const p = r.pay.find(x => x.name === card.dataset.name);
    if ("slip" in b.dataset) { const s = card.nextElementSibling; s.hidden = !s.hidden; b.setAttribute("aria-expanded", !s.hidden); return; }
    if ("paid" in b.dataset && confirmTap(b, `Tap again: ${peso(p.total)}`)) { await api("PUT", `payouts/${mon}-${slug(p.name)}`, { week: mon, day: sun, name: p.name, amount: p.total, at: new Date().toISOString() }); payView(); }
    if (b.dataset.undo && confirmTap(b, "Tap again to undo")) { await api("DELETE", "payouts/" + b.dataset.undo); payView(); }
  };
}

// ---------- Owner: employees ----------
let timesDay = null, openEmp = null, shiftWeek = 0; // the day shown in the table (null = today), and who is open beside it: an employee id, "new" or null
async function staffView(note) {
  // ponytail: loads every attendance day to find today's; one small doc a day, filter by day on the server if it ever gets slow
  const day = bizDay(), td = timesDay && timesDay < day ? timesDay : day, [all, att, times, faces, shifts] = await Promise.all([api("GET", "employees"), api("GET", "attendance"), api("GET", `clock?from=${td}&to=${td}`), api("GET", "faces"), api("GET", "shifts")]);
  if (tab !== "staff") return;
  const here = att.find(a => a.id === day)?.names || [], byRole = (a, b) => ROLES.indexOf(a.role) - ROLES.indexOf(b.role) || a.name.localeCompare(b.name), now = all.filter(e => e.active !== false).sort(byRole), past = all.filter(e => e.active === false);
  const th = e => e.role === "in" || e.role === "out", ths = now.filter(th), cur = openEmp === "new" ? "new" : now.find(e => e.id === openEmp), ahead = e => (e.offDates || []).filter(x => x >= day).sort();
  const roleBtns = (r0, name) => `<div class="roles" role="group" aria-label="${name}">${ROLES.map(r => `<button type="button" data-role="${r}" aria-pressed="${r === r0}"><b>${ROLE[r][0]}</b><small>${ROLE[r][1]}</small></button>`).join("")}</div>`;
  const alikeTo = e => now.find(x => x.id === faces.find(f => f.id === e.id)?.like); // the face was refused because it looks like this person's
  const row = e => { const c = times.find(c => c.emp === e.id) || {}, how = HOW[[c.out?.how, c.in?.how].find(h => h && h !== "face") || c.in?.how], week = DAYS.filter(([n]) => e.off?.includes(n)).map(x => x[1]).join(", ");
    return `<tr class="${cur === e ? "on" : ""}"><td><b>${esc(e.name)}</b><small>${ROLE[e.role]?.[0] || ""}${clocksIn(e) && !isOff(e, td) ? ` · ${(c.shift || shiftOf(shifts, e.id, td)) === "early" ? "Early" : "Late"} shift` : ""}</small></td>
      ${clocksIn(e) ? `<td class="n tm">${c.in ? `${clock(c.in.at)}${c.out ? ` to ${clock(c.out.at)}` : td === day ? " <small>Still in</small>" : ""}` : isOff(e, td) ? "Day off" : td === day ? "Not in yet" : "No times"}${c.in && !c.out && td !== day ? ` <span class="st r">No Time Out</span>` : ""}</td><td class="hw">${Object.keys(c.ask || {}).length ? `<span class="st r">Waiting for you</span>` : how ? `<span class="st ${how[1]}">${how[0]}</span>` : ""}</td><td class="dof">${week || "–"}</td><td class="fc">${alikeTo(e) ? `<span class="st w">Looks like ${esc(alikeTo(e).name)}</span>` : faces.some(f => f.id === e.id && f.at) ? "Saved" : "Not yet"}</td>` : `<td class="tm"></td><td class="hw"></td><td class="dof"></td><td class="fc"></td>`}
      <td class="r act">${clocksIn(e) ? `<button class="btn ghost small" data-fix="${esc(e.id)}">Fix time</button>` : ""}<button class="btn ghost small" data-open="${esc(e.id)}" aria-label="Edit ${esc(e.name)}">Edit</button></td></tr>`; };
  const person = e => { const f = faces.find(f => f.id === e.id && f.at), o = alikeTo(e);
    return `<section class="card side" data-id="${esc(e.id)}"><div class="slhead"><h2>${esc(e.name)}</h2><button class="btn ghost small" data-close>Close</button></div><p class="msg" id="fmsg" role="status"></p>
      ${th(e) ? `<h3>Weekly day off</h3><p class="muted">No Time In and no ₱150 that day, unless you approve one.</p><div class="offd" role="group" aria-label="Weekly day off of ${esc(e.name)}">${DAYS.map(([n, l]) => `<button type="button" data-off="${n}" aria-pressed="${!!e.off?.includes(n)}">${l}</button>`).join("")}</div>
        <form class="row" id="offf"><div><label for="od">Off on one date only</label><input id="od" type="date" min="${day}" required></div><button class="btn small">Add</button></form>
        ${ahead(e).length ? `<ul class="list">${ahead(e).map(x => `<li><span class="grow">${longDate(x)}</span><button class="btn danger small" data-offdel="${x}">Remove</button></li>`).join("")}</ul>` : ""}` : ""}
      ${clocksIn(e) ? `<h3>Face for Time In</h3><p class="muted">${f ? `Saved ${fmt(f.at.slice(0, 10), { month: "short", day: "numeric" })}.` : "Not saved yet. The Attendance tab on the POS tablet opens the camera for them."}</p>${o ? `<p class="attn gapb">The last scan was not saved, because it looks like ${esc(o.name)}'s face. If they are two different people, allow it and scan again. If ${esc(e.name)} was scanned as ${esc(o.name)} by mistake, delete ${esc(o.name)}'s face and add both again.</p>` : ""}<div class="abtns">${o ? `<button class="btn small" data-face data-apart="${esc(o.id)}">They are two different people</button>` : ""}<button class="btn small${f || o ? " ghost" : ""}" data-face>${f ? "Scan again" : "Add face"}</button>${f ? `<button class="btn danger small" data-unface>Delete face</button>` : ""}</div>` : ""}
      ${th(e) ? `<h3>Came in today without a Time In?</h3><button type="button" class="btn ghost small" data-in="${esc(e.name)}" aria-pressed="${here.includes(e.name)}">${here.includes(e.name) ? "✓ Today counts as a day in" : "Count today as a day in"}</button>` : ""}
      <h3>Role</h3>${roleBtns(e.role, "Role of " + esc(e.name))}<button class="btn danger small" data-rm>Remove ${esc(e.name)}</button></section>`; };
  const adding = `<form class="card side" id="adde"><div class="slhead"><h2>Add an employee</h2><button type="button" class="btn ghost small" data-close>Close</button></div><label for="en">Name</label><input id="en" required maxlength="60" autocomplete="off">
      <h3>Role</h3>${roleBtns("", "Role")}<p class="msg err" id="aerr" role="alert"></p><button class="btn wide">Add employee</button></form>`;
  const single = ths.flatMap(e => ahead(e).map(x => [e.name, x])).sort((a, b) => a[1] < b[1] ? -1 : 1);
  const offs = `<section class="card side offs"><h2>Day offs</h2>${ths.some(e => e.off?.length) || single.length ? `<dl class="sums">${DAYS.map(([n, l]) => [l, ths.filter(e => e.off?.includes(n)).map(e => e.name)]).filter(x => x[1].length).map(([l, names]) => `<div><dt>Every ${l}</dt><dd>${esc(names.join(", "))}</dd></div>`).join("")}${single.map(([n, x]) => `<div><dt>${fmt(x, { weekday: "short", month: "short", day: "numeric" })}</dt><dd>${esc(n)}</dd></div>`).join("")}</dl>` : `<p class="muted">None set yet.</p>`}<p class="muted">To change a day off, tap Edit beside the name.</p></section>`;
  // Shifts: one row per person who times in, a tap per day switches Early and Late. Saving writes the whole week.
  const mon = addD(mondayOf(day), 7 * shiftWeek), wk = [0, 1, 2, 3, 4, 5, 6].map(i => addD(mon, i)), sp = now.filter(clocksIn), short = x => fmt(x, { month: "short", day: "numeric" });
  const grid = sp.length ? `<section class="card shifts"><div class="slhead"><h2>Shifts<small>${shiftWeek === 0 ? "This week, " : shiftWeek === 1 ? "Next week, " : ""}${short(wk[0])} to ${short(wk[6])}</small></h2><div class="daynav"><button class="btn ghost" data-sw="-1" aria-label="Week before" ${shiftWeek <= -4 ? "disabled" : ""}>‹</button><button class="btn ghost" data-sw="1" aria-label="Next week" ${shiftWeek >= 4 ? "disabled" : ""}>›</button></div></div>
    <p class="shkey"><span><span class="sh early">Early</span> 12 noon to 9 PM</span><span><span class="sh late">Late</span> 5 PM to 2 AM</span></p>
    <div class="shwrap"><table class="shg"><thead><tr><th>Name</th>${wk.map(x => `<th class="${x === day ? "today" : ""}">${fmt(x, { weekday: "short" })} <small>${+x.slice(8)}</small></th>`).join("")}</tr></thead><tbody>
    ${sp.map(e => `<tr><th>${esc(e.name)}</th>${wk.map((x, i) => isOff(e, x) ? `<td class="${x === day ? "today" : ""}"><span class="sh off">Off</span></td>` : `<td class="${x === day ? "today" : ""}"><button class="sh ${shiftOf(shifts, e.id, x)}" data-sh="${esc(e.id)}" data-i="${i}" aria-label="${esc(e.name)}, ${longDate(x)}: ${shiftOf(shifts, e.id, x) === "early" ? "Early" : "Late"} shift. Tap to switch.">${shiftOf(shifts, e.id, x) === "early" ? "Early" : "Late"}</button></td>`).join("")}</tr>`).join("")}
    </tbody></table></div><p class="muted fine">Tap a day to switch it. A new week starts the same as the week before. On the POS, each person taps their shift's Time In.</p><p class="msg" id="shmsg" role="status"></p></section>` : "";
  $("#main").innerHTML = `
    <div class="phead2"><h2 class="ask">Employees</h2><div class="acts"><button class="btn" data-open="new">＋ Add an employee</button></div></div>
    <div class="emp2${cur ? " has" : ""}"><section class="card tl"><div class="slhead"><h2>${td === day ? "Today" : td === bizDay(1) ? "Yesterday" : "Times that day"}<small>${longDate(td)}</small></h2><div class="daynav"><button class="btn ghost" data-td="-1" aria-label="Day before">‹</button><button class="btn ghost" data-td="1" aria-label="Next day" ${td >= day ? "disabled" : ""}>›</button></div></div>
      ${now.length ? `<table class="times"><thead><tr><th>Name</th><th>Time in and out</th><th>Checked by</th><th>Day off</th><th>Face</th><th></th></tr></thead><tbody>${now.map(row).join("")}</tbody></table>
      <p class="muted fine">A stay-out therapist with a Time In and a Time Out gets the ₱150 allowance, even with no customer.</p>` : `<p class="muted">No employees yet.</p>`}
      ${past.length ? `<details><summary>Past employees (${past.length})</summary><ul class="list">${past.map(e => `<li data-id="${esc(e.id)}"><div class="grow"><b>${esc(e.name)}</b><br><span class="muted">${ROLE[e.role]?.[0] || ""}</span></div><button class="btn ghost small" data-back>Bring back</button></li>`).join("")}</ul></details>` : ""}</section>
    ${cur === "new" ? adding : cur ? person(cur) : offs}</div>${grid}`;
  const say = (text, bad) => { const m = $("#fmsg"); if (m) { m.className = "msg " + (bad ? "err" : "ok"); m.textContent = text; } };
  if (note) say(note);
  // Saves one change, then draws the page again; a failed save says so in the open panel
  const put = async (e, note) => { try { await api("PUT", "employees/" + e.id, e); await staffView(note); } catch (err) { say("Not saved. " + err.message, true); } };
  $("#main").onclick = async ev => {
    const b = ev.target.closest("button"); if (!b) return;
    if (b.dataset.td) { timesDay = addD(td, +b.dataset.td); return staffView(); }
    if (b.dataset.sw) { shiftWeek += +b.dataset.sw; return staffView(); }
    if (b.dataset.sh) { b.disabled = true;
      const set = Object.fromEntries(sp.map(e => [e.id, wk.map(x => shiftOf(shifts, e.id, x))])), i = +b.dataset.i;
      set[b.dataset.sh][i] = set[b.dataset.sh][i] === "early" ? "late" : "early";
      try { await api("PUT", "shifts/" + mon, { set }); await staffView(); $(`[data-sh="${CSS.escape(b.dataset.sh)}"][data-i="${i}"]`)?.focus(); } catch (err) { b.disabled = false; $("#shmsg").className = "msg err"; $("#shmsg").textContent = "Not saved. " + err.message; }
      return; }
    if (b.dataset.fix) return fixTime(b.dataset.fix, td, "staff");
    if (b.dataset.open || "close" in b.dataset) { const was = openEmp; openEmp = b.dataset.open || null; await staffView(); if (openEmp) { scrollTo(0, 0); (openEmp === "new" ? $("#en") : $("[data-close]")).focus(); } else $(`[data-open="${CSS.escape(was)}"]`)?.focus(); return; }
    if (b.dataset.role && b.closest("#adde")) { b.parentNode.querySelectorAll("button").forEach(x => x.setAttribute("aria-pressed", x === b)); return; }
    const emp = all.find(x => x.id === b.closest("[data-id]")?.dataset.id); if (!emp) return;
    const flip = (l = [], v) => l.includes(v) ? l.filter(x => x !== v) : [...l, v];
    if (b.dataset.off) return put({ ...emp, off: flip(emp.off, +b.dataset.off) }, "Saved");
    if (b.dataset.offdel) { if (confirmTap(b, "Tap again")) return put({ ...emp, offDates: flip(emp.offDates, b.dataset.offdel) }, "Saved"); return; }
    if ("face" in b.dataset) { b.disabled = true;
      try { await api("POST", `faces/${emp.id}/ask`, { apart: b.dataset.apart }); await staffView(`Now go to the POS tablet with ${emp.name}. The Attendance tab asks for the face. This works for 30 minutes.`); } catch (err) { say(err.message, true); }
      b.disabled = false; return; }
    if ("unface" in b.dataset) { if (confirmTap(b, "Tap again to delete")) { await api("DELETE", "faces/" + emp.id); staffView("Face deleted"); } return; }
    if (b.dataset.in) { await api("PUT", "attendance/" + day, { day, names: flip(here, b.dataset.in) }); return staffView("Saved"); }
    if (b.dataset.role) return put({ ...emp, role: b.dataset.role }, "Saved");
    if ("rm" in b.dataset) { if (confirmTap(b, "Tap again to remove " + emp.name)) { openEmp = null; return put({ ...emp, active: false }); } return; }
    if ("back" in b.dataset) return put({ ...emp, active: true });
  };
  if ($("#offf")) $("#offf").onsubmit = ev => { ev.preventDefault(); put({ ...cur, offDates: [...new Set([...(cur.offDates || []), $("#od").value])] }, "Saved"); };
  if ($("#adde")) $("#adde").onsubmit = async ev => {
    ev.preventDefault();
    const role = $("#adde [aria-pressed=true]")?.dataset.role, name = $("#en").value.trim(), id = slug(name) + "-" + Date.now().toString(36);
    if (!role) { $("#aerr").textContent = "Please pick a role."; return; }
    try { await api("PUT", "employees/" + id, { id, name, role }); openEmp = id; await staffView(`${name} added`); } catch (err) { $("#aerr").textContent = "Not saved. " + err.message; }
  };
}
const ROLES = ["in", "out", "cashier", "misc"];
const isOff = (e, day) => (e.role === "in" || e.role === "out") && !!(e.off?.includes(new Date(day + "T12:00:00Z").getUTCDay()) || e.offDates?.includes(day)); // same as the server
// Same as the server: the last week set on or before this one, else late
const mondayOf = x => addD(x, -((new Date(x + "T12:00:00Z").getUTCDay() + 6) % 7));
const shiftOf = (shifts, emp, day) => { const w = shifts.filter(s => s.id <= mondayOf(day) && s.set?.[emp]).sort((a, b) => a.id < b.id ? 1 : -1)[0]; return w?.set[emp][(new Date(day + "T12:00:00Z").getUTCDay() + 6) % 7] === "early" ? "early" : "late"; };
const DAYS = [[1, "Mon"], [2, "Tue"], [3, "Wed"], [4, "Thu"], [5, "Fri"], [6, "Sat"], [0, "Sun"]];
const clocksIn = e => ["in", "out", "cashier"].includes(e.role); // attendance is for therapists and receptionists
const HOW = { face: ["Face scan", "g"], approved: ["You approved", "w"], owner: ["You set it", "w"] };
const closesAt = day => Date.parse(day + "T18:00:00Z"); // 2 AM Manila, like the server
const hm = iso => iso ? new Date(Date.parse(iso) + 8 * 3600e3).toISOString().slice(11, 16) : "";

// ---------- Owner: fix one person's times on one day ----------
let fixing = null; // { emp, day, back }
const fixTime = (emp, day, back) => { fixing = { emp, day, back }; show("fix"); };
async function fixView() {
  if (!fixing) return show("staff");
  const { emp, day, back } = fixing, [all, list] = await Promise.all([api("GET", "employees"), api("GET", `clock?from=${day}&to=${day}`)]);
  const e = all.find(x => x.id === emp), c = list.find(x => x.emp === emp) || {}, WHY = ["Forgot to time out", "Scan did not work", "Wrong time", "Other"];
  let why = "";
  const from = t => t ? clock(t) : "no time", seen = [c.in, c.out].filter(x => x?.how === "face");
  $("#main").innerHTML = `<button class="btn ghost" id="back">‹ Back</button>
    <form class="card" id="ff" style="margin-top:14px"><p class="ask" style="margin:0">${esc(e.name)}, ${longDate(day)}</p><p class="muted">Set the correct time, then tap Save. After midnight still counts as this day.</p>
      <div class="row2"><div><label for="fi">Time in</label><input id="fi" type="time" value="${hm(c.in?.at || c.ask?.in)}"></div><div><label for="fo">Time out</label><input id="fo" type="time" value="${hm(c.out?.at || c.ask?.out)}"></div></div>
      <p class="ask-sub">Why?</p><div class="chk" role="group" aria-label="Why">${WHY.map(w => `<button type="button" data-why="${w}" aria-pressed="false">${w}</button>`).join("")}</div>
      <p class="msg err" id="ferr" role="alert" style="margin-top:12px"></p><button class="btn huge">Save</button></form>
    <section class="card"><h2>Changes to this day</h2>${c.log?.length ? `<ul class="list">${c.log.map(l => `<li><div class="grow"><b>Time ${l.kind}: ${from(l.from)} to ${from(l.to)}</b><br><span class="muted">${esc(l.why)} · ${fmt(l.at.slice(0, 10), { month: "short", day: "numeric" })}, ${clock(l.at)}${l.by === "pos" ? " · on the POS" : ""}</span></div></li>`).join("")}</ul>` : `<p class="muted">Nothing changed yet. Every change is listed here with the old time, the new time and the reason.</p>`}
      ${seen.length ? `<p class="muted small">Face match ${seen.map(x => Math.round(x.score * 100)).join(" and ")} (42 or more is a strong match). Photo check ${seen.map(x => Math.round(x.live * 100)).join(" and ")} out of 100. The photo check is only a hint.</p>` : ""}</section>`;
  $("#back").onclick = () => show(back);
  $(".chk").onclick = ev => { const b = ev.target.closest("[data-why]"); if (b) { why = b.dataset.why; document.querySelectorAll("[data-why]").forEach(x => x.setAttribute("aria-pressed", x === b)); } };
  $("#ff").onsubmit = async ev => {
    ev.preventDefault(); if (!why) return $("#ferr").textContent = "Please tap why.";
    try { await api("PUT", "clock/" + emp, { day, in: $("#fi").value, out: $("#fo").value, why }); done("Saved", `${esc(e.name)} · ${longDate(day)}`); show(back); }
    catch (err) { $("#ferr").textContent = "Not saved. " + err.message; }
  };
}

// ---------- Owner: Analytics (details for whoever helps her) ----------
// Analytics: how the business did over a week, month, year or its whole life, next to the same stretch a year before.
// Days before the app come from the old Google Sheet (sales and clients only), stored in the "history" collection.
const START = "2025-01-01"; // history starts here: the first full year in the old sheet with sales, clients and expenses
const addD = (x, n) => new Date(Date.parse(x + "T12:00:00Z") + n * 864e5).toISOString().slice(0, 10);
const yearBack = x => (+x.slice(0, 4) - 1) + x.slice(4).replace("02-29", "02-28");
const fmt = (x, o) => new Date(x + "T12:00:00Z").toLocaleDateString("en-PH", { timeZone: "UTC", ...o });
const WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
let rp = { by: "month", at: bizDay(), sub: "ov" };
function span(by, at) {
  if (by === "week") { const f = addD(at, -((new Date(at + "T12:00:00Z").getUTCDay() + 6) % 7)); return [f, addD(f, 6)]; }
  if (by === "month") return [at.slice(0, 7) + "-01", lastDay(at.slice(0, 7))];
  if (by === "year") return [at.slice(0, 4) + "-01-01", at.slice(0, 4) + "-12-31"];
  return [START, bizDay()];
}
function spanLabel(by, [f, t]) {
  if (by === "week") return `${fmt(f, { month: "short", day: "numeric" })} to ${fmt(t, { month: "short", day: "numeric", year: "numeric" })}`;
  if (by === "month") return fmt(f, { month: "long", year: "numeric" });
  return by === "year" ? f.slice(0, 4) : "All time";
}
// One row per day: POS sales and sheet history added together. known = the number of clients is on record that day.
function daysOf(d) {
  const m = {}, at = k => m[k] ||= { day: k, sales: 0, clients: 0, exp: 0, known: true, hist: false, costs: true };
  for (const s of d.sales) if (!s.void) { const x = at(s.day); x.sales += s.price; x.clients++; }
  // Sheet days from 2025 carry "spent": all costs that day, staff pay included. Earlier sheet days have no costs.
  for (const h of d.history) { const x = at(h.day); x.hist = true; x.sales += +h.sales || 0; if (h.clients == null) x.known = false; else x.clients += +h.clients; if (h.spent == null) x.costs = false; else x.exp += +h.spent; }
  for (const e of d.expenses) at(e.day).exp += +e.amount || 0;
  return m;
}
const add = (v, k) => v.reduce((a, x) => a + x[k], 0);
function totals(m) {
  const v = Object.values(m), k = v.filter(x => x.known && x.clients);
  return { sales: add(v, "sales"), clients: add(v, "clients"), exp: add(v, "exp"), per: k.length ? add(k, "sales") / add(k, "clients") : 0, open: v.filter(x => x.sales).length };
}
const change = (now, then, what) => then > 0 ? `<small class="${now >= then ? "up" : "down"}">${now >= then ? "▲" : "▼"} ${Math.abs(Math.round((now / then - 1) * 100))}% vs ${what}</small>` : "";
async function reportsView() {
  const [from, to] = span(rp.by, rp.at), now = bizDay(), isNow = to >= now;
  $("#main").innerHTML = `<div class="rhead"><div class="seg four" role="group" aria-label="Show">${[["week", "Week"], ["month", "Month"], ["year", "Year"], ["all", "All time"]].map(([k, l]) => `<button type="button" data-by="${k}" aria-pressed="${rp.by === k}">${l}</button>`).join("")}</div>
    <div class="monthnav">${rp.by === "all" ? "" : `<button class="btn ghost" data-m="-1" aria-label="Earlier" ${from <= START ? "disabled" : ""}>‹</button>`}<h2 aria-live="polite">${spanLabel(rp.by, [from, to])}</h2>${rp.by === "all" ? "" : `<button class="btn ghost" data-m="1" aria-label="Later" ${isNow ? "disabled" : ""}>›</button>`}</div></div><div class="subtabs" role="group" aria-label="Section">${[["ov", "Overview"], ["staff", "Staff"], ["svc", "Services"], ["money", "Money"]].map(([k, l]) => `<button type="button" data-sub="${k}" aria-pressed="${rp.sub === k}">${l}</button>`).join("")}</div><div id="dash" data-sub="${rp.sub}"><p class="muted">Loading…</p></div>`;
  $("#main").onclick = e => {
    const by = e.target.closest("[data-by]"), mv = e.target.closest("[data-m]");
    const sb = e.target.closest("[data-sub]");
    if (sb) { rp.sub = sb.dataset.sub; $("#dash").dataset.sub = rp.sub; document.querySelectorAll(".subtabs button").forEach(x => x.setAttribute("aria-pressed", x === sb)); }
    if (by) { rp = { ...rp, by: by.dataset.by, at: now }; reportsView(); }
    if (mv) { const dir = +mv.dataset.m, [y, m] = rp.at.split("-").map(Number);
      rp.at = rp.by === "week" ? addD(rp.at, 7 * dir) : rp.by === "month" ? new Date(Date.UTC(y, m - 1 + dir, 1)).toISOString().slice(0, 10) : `${y + dir}-01-01`; reportsView(); }
  };
  // Compare with the same days a year before; for a stretch still running, only up to today
  const end = isNow ? now : to, compare = rp.by !== "all";
  const [d, b] = await Promise.all([api("GET", `report?from=${from}&to=${to}`), compare ? api("GET", `report?from=${yearBack(from)}&to=${yearBack(end)}`) : null]);
  const days = daysOf(d), t = totals(days), before = b && totals(daysOf(b)), what = isNow ? "same days last year" : "a year before";
  const sales = d.sales.filter(s => !s.void), staff = d.pay.reduce((a, p) => a + p.total, 0);
  const app = sales.length > 0 || d.expenses.length > 0, costed = Object.values(days).filter(x => x.costs), left = add(costed, "sales") - add(costed, "exp") - staff;
  const costs = app || Object.values(days).some(x => x.hist && x.costs), gaps = Object.values(days).some(x => !x.costs);
  // Bars: days for a week or month, months for a year or all time
  let bars;
  // Each bar carries its details for the hover/tap box: sales, clients, per client, expenses, left over
  const info = (title, x) => ({ title, rows: [["Sales", peso(x.sales)], ["Clients", x.known === false || x.unknown ? "–" : x.clients], ["Per client", x.clients && !x.unknown && x.known !== false ? peso(x.sales / x.clients) : "–"],
    ...(x.exp ? [["Expenses", peso(x.exp)], ["Profit", peso(x.sales - x.exp)]] : [])] });
  if (rp.by === "week" || rp.by === "month") {
    const n = rp.by === "week" ? 7 : +to.slice(8);
    bars = Array.from({ length: n }, (_, i) => { const k = addD(from, i), x = days[k] || { sales: 0, clients: 0, exp: 0 };
      return { v: x.sales, label: rp.by === "week" ? fmt(k, { weekday: "short" }) : (i % 5 === 0 || i === n - 1 ? String(i + 1) : ""), ...info(fmt(k, { weekday: "long", month: "long", day: "numeric", year: "numeric" }), x) }; });
  } else {
    const months = {}; for (const x of Object.values(days)) { const r = months[x.day.slice(0, 7)] ||= { sales: 0, clients: 0, exp: 0, unknown: false, open: 0 }; r.sales += x.sales; r.clients += x.clients; r.exp += x.costs ? x.exp : 0; if (!x.known) r.unknown = true; if (x.sales) r.open++; }
    const list = []; for (let m = from.slice(0, 7); m <= to.slice(0, 7); m = new Date(Date.UTC(+m.slice(0, 4), +m.slice(5), 1)).toISOString().slice(0, 7)) list.push(m);
    bars = list.map(m => { const x = months[m] || { sales: 0, clients: 0, exp: 0, open: 0 }, b = info(fmt(m + "-01", { month: "long", year: "numeric" }), x);
      if (x.open) b.rows.splice(1, 0, ["Per open day", peso(x.sales / x.open)]);
      return { v: x.sales, label: rp.by === "year" ? MONTHS[+m.slice(5) - 1][0] : (m.endsWith("-01") ? m.slice(0, 4) : ""), ...b }; });
  }
  // Average sales on each day of the week (open days only)
  const wk = WEEKDAYS.map(() => [0, 0]);
  for (const x of Object.values(days)) if (x.sales) { const w = (new Date(x.day + "T12:00:00Z").getUTCDay() + 6) % 7; wk[w][0] += x.sales; wk[w][1]++; }
  const wkAvg = wk.map(([v, n]) => n ? v / n : 0), wkMax = Math.max(...wkAvg);
  // Busiest hours, from the POS (the old sheet has no times)
  const hrs = {}; for (const s of sales) if (s.at) { const h = (new Date(s.at).getUTCHours() + 8) % 24; hrs[h] = (hrs[h] || 0) + 1; }
  const hrMax = Math.max(0, ...Object.values(hrs)), hour = h => `${h % 12 || 12} ${h < 12 ? "AM" : "PM"}`;
  const meter = (label, v, max, text, best) => `<li class="meter${best ? " best" : ""}"><span>${label}</span><i style="--w:${max ? v / max * 100 : 0}%"></i><b class="n">${text}</b></li>`;
  const group = key => Object.entries(sales.reduce((o, s) => { const r = o[s[key] || "shop"] ||= { n: 0, v: 0 }; r.n++; r.v += s.price; return o; }, {})).sort((a, b) => b[1].v - a[1].v);
  const cats = Object.entries(d.expenses.reduce((o, e) => (o[e.cat] = (o[e.cat] || 0) + (+e.amount || 0), o), {})).sort((a, b) => b[1] - a[1]);
  let years = "";
  if (rp.by === "all") {
    const y = {}; for (const x of Object.values(days)) { const r = y[x.day.slice(0, 4)] ||= { sales: 0, clients: 0, gap: false, exp: 0, cs: 0, nocost: false }; r.sales += x.sales; r.clients += x.clients; if (!x.known) r.gap = true; if (x.costs) { r.exp += x.exp; r.cs += x.sales; } else r.nocost = true; }
    for (const s of sales) if (y[s.day.slice(0, 4)]) y[s.day.slice(0, 4)].exp += s.commission || 0; // ponytail: commission only, the stay-out allowance is left out of the yearly table
    const ks = Object.keys(y).sort();
    years = `<div class="card scroll" data-sec="ov"><h2>Year by year</h2>${table(["Year", "Clients", "Sales", "Change", "Expenses", "Profit"], ks.map((k, i) => [k + (k === now.slice(0, 4) ? " (so far)" : ""), y[k].clients ? y[k].clients.toLocaleString("en-PH") + (y[k].gap ? "*" : "") : "–", peso(y[k].sales), i && y[ks[i - 1]].sales && k !== now.slice(0, 4) && ks[i - 1] !== START.slice(0, 4) ? `${y[k].sales >= y[ks[i - 1]].sales ? "+" : "−"}${Math.abs(Math.round((y[k].sales / y[ks[i - 1]].sales - 1) * 100))}%` : "–", y[k].exp ? peso(y[k].exp) + (y[k].nocost ? "*" : "") : "–", y[k].exp ? peso(y[k].cs - y[k].exp) : "–"]))}</div>`;
  }
  $("#dash").innerHTML = `
    <div class="kpis">
      <div class="kpi"><span>Sales</span><b class="n">${peso(t.sales)}</b>${compare ? change(t.sales, before.sales, what) : ""}</div>
      <div class="kpi"><span>Clients</span><b class="n">${t.clients.toLocaleString("en-PH")}</b>${compare ? change(t.clients, before.clients, what) : ""}</div>
      <div class="kpi"><span>Per client</span><b class="n">${t.per ? peso(t.per) : "–"}</b>${compare ? change(t.per, before.per, what) : ""}</div>
      <div class="kpi"><span>Per open day</span><b class="n">${t.open ? peso(t.sales / t.open) : "–"}</b></div>
      ${costs ? `<div class="kpi"><span>Expenses</span><b class="n">${peso(t.exp)}</b>${compare && before.exp ? change(t.exp, before.exp, what) : ""}</div>
      ${app ? `<div class="kpi"><span>Therapists' pay</span><b class="n">${peso(staff)}</b></div>` : ""}
      <div class="kpi"><span>Profit${gaps ? "*" : ""}</span><b class="n ${left < 0 ? "neg" : ""}">${peso(left)}</b></div>` : ""}
    </div>
    <div class="ov3" data-sec="ov"><div class="card"><h2>Sales by ${rp.by === "week" || rp.by === "month" ? "day" : "month"}</h2>${chart(bars)}</div>
      ${rp.by === "week" ? "" : `<div class="card"><h2>Best days of the week</h2><p class="muted">Average sales on an open day</p><ul class="meters">${WEEKDAYS.map((n, i) => meter(n, wkAvg[i], wkMax, wkAvg[i] ? peso(wkAvg[i]) : "–", wkAvg[i] === wkMax && wkMax > 0)).join("")}</ul></div>`}
      ${hrMax ? `<div class="card"><h2>Busiest hours</h2><p class="muted">Customers by the hour they paid</p><ul class="meters">${Object.keys(hrs).map(Number).sort((a, b) => ((a + 18) % 24) - ((b + 18) % 24)).map(h => meter(hour(h), hrs[h], hrMax, hrs[h], hrs[h] === hrMax)).join("")}</ul></div>` : ""}
    </div>
    ${years}
    ${app ? `<div class="card scroll" data-sec="staff"><h2>Therapists</h2>${table(["Therapist", "Clients", "Sales", "Commission", "Allowance", "Penalties", "Pay"], d.pay.map(p => [`${p.name} (${p.role === "out" ? "stay-out" : "stay-in"})`, p.clients, peso(p.sales), peso(p.commission), peso(p.allowance), p.penalties ? "−" + peso(p.penalties) : "–", peso(p.total)]))}</div>
    <div class="split tri">
      <div class="card scroll" data-sec="svc"><h2>By service</h2>${table(["Service", "Count", "Sales"], group("service").map(([k, r]) => [k, r.n, peso(r.v)]))}</div>
      <div class="card scroll" data-sec="money"><h2>Expenses</h2>${table(["Category", "Amount"], cats.map(([k, v]) => [k, peso(v)]))}</div>
      <div class="card scroll" data-sec="money"><h2>By payment</h2>${table(["Payment", "Count", "Amount"], group("pay").map(([k, r]) => [PAY[k] || k, r.n, peso(r.v)]))}</div>
      <div class="card scroll" data-sec="svc"><h2>Discounts</h2>${table(["Type", "Count", "Discount given"], group("disc").filter(([k]) => k !== "shop").map(([k, r]) => [DISC[k] || k, r.n, peso(sales.filter(s => s.disc === k).reduce((a, s) => a + (s.list - s.price), 0))]))}</div>
      <div class="card scroll" data-sec="svc"><h2>In house or outbound</h2>${table(["Where", "Count", "Amount"], group("where").map(([k, r]) => [WHERE[k] || k, r.n, peso(r.v)]))}</div>
    </div>` : `<p class="muted" data-sec="staff svc">Services, payments, expenses and therapists' pay show from when the app started.</p>`}
    ${rp.by === "week" || rp.by === "month" ? `<div class="card scroll" data-sec="money"><h2>Day by day</h2>${table(["Day", "Clients", "Sales", "Expenses"], Object.values(days).sort((a, b) => a.day < b.day ? -1 : 1).map(x => [x.day.slice(5), x.known ? x.clients : "–", peso(x.sales), peso(x.exp)]))}</div>` : ""}
    <p class="muted fine">Profit is sales minus expenses and therapists' pay. In the old Google Sheet (to July 2026), expenses already include staff pay and rent.${gaps ? " *Days with no expense record are left out of Profit." : ""} Voided sales are left out.</p>`;
}
// Bar chart. Hover (or tap on a phone) shows that bar's details in a box; each bar's hit area is its full column.
function chart(items) {
  const W = 620, H = 200, pad = 28, max = Math.max(...items.map(d => d.v), 1), bw = (W - pad) / items.length;
  const bars = items.map((d, i) => { const h = d.v / max * (H - 46);
    return `<g data-i="${i}"><rect class="hit" x="${pad + i * bw}" y="0" width="${bw}" height="${H - 20}"/>${d.v ? `<rect class="b" x="${pad + i * bw + 1}" y="${H - 20 - h}" width="${Math.max(bw - 2, 2)}" height="${h}" rx="3"/>` : ""}</g>`; }).join("");
  const ticks = items.map((d, i) => d.label ? `<text x="${pad + i * bw + bw / 2}" y="${H - 4}" text-anchor="middle">${d.label}</text>` : "").join("");
  chart.items = items;
  return `<div class="chartbox"><svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Sales, highest ${peso(max)}"><line x1="${pad}" x2="${W}" y1="${H - 20}" y2="${H - 20}"/><text x="0" y="16">${peso(max)}</text>${bars}${ticks}</svg><div class="tip" hidden></div></div>`;
}
function chartTip(e) {
  const box = e.target.closest?.(".chartbox"), g = e.target.closest?.("g[data-i]");
  document.querySelectorAll(".chartbox g.on").forEach(x => x !== g && x.classList.remove("on"));
  if (!box) return document.querySelectorAll(".chartbox .tip").forEach(t => t.hidden = true);
  const tip = box.querySelector(".tip");
  if (!g) { tip.hidden = true; return; }
  const d = chart.items[+g.dataset.i]; g.classList.add("on");
  tip.innerHTML = `<b>${esc(d.title)}</b>${d.rows.map(([k, v]) => `<div><span>${k}</span><span class="n">${v}</span></div>`).join("")}`;
  tip.hidden = false;
  const r = g.getBoundingClientRect(), br = box.getBoundingClientRect(), x = r.left - br.left + r.width / 2;
  tip.style.left = Math.min(Math.max(x - tip.offsetWidth / 2, 0), br.width - tip.offsetWidth) + "px";
}
addEventListener("pointermove", chartTip); addEventListener("click", chartTip);
function table(head, rows) {
  if (!rows.length) return `<p class="muted">Nothing yet for this period.</p>`;
  return `<table><thead><tr>${head.map((h, i) => `<th class="${i ? "r" : ""}">${h}</th>`).join("")}</tr></thead><tbody>${rows.map(r => `<tr>${r.map((c, i) => `<td class="${i ? "r" : ""}">${esc(c)}</td>`).join("")}</tr>`).join("")}</tbody></table>`;
}
// One series, so one hue and no legend. Each bar has a hover/long-press title; the Day by day table is the text view.

// ---------- Reservations (owner books, cashier sees) ----------
// A month calendar with the number of bookings per day; tap a day to see its time slots.
// Times run from noon to 1:30 AM, and a time after midnight belongs to the same business day.
const SLOTS = Array.from({ length: 28 }, (_, i) => { const m = 12 * 60 + i * 30, h = Math.floor(m / 60) % 24; return `${String(h).padStart(2, "0")}:${m % 60 ? "30" : "00"}`; });
const slotKey = t => (+t.slice(0, 2) + 12) % 24 * 60 + +t.slice(3); // noon first, 1:30 AM last
const hhmm = t => { const h = +t.slice(0, 2); return `${h % 12 || 12}:${t.slice(3)} ${h < 12 ? "AM" : "PM"}`; };
let rsvDay = null;
async function reservationsView() {
  const owner = me.role === "owner", today = bizDay(), sel = rsvDay || today, m = sel.slice(0, 7), from = m + "-01", to = lastDay(m);
  const [list, svcs, emps] = await Promise.all([api("GET", `reservations?from=${from}&to=${to}`), owner ? api("GET", "services") : null, owner ? api("GET", "employees") : null, owner ? null : api("GET", "pos").then(p => { pos = p; stats(); })]);
  const fresh = owner ? [] : unseen();
  const per = list.filter(r => !r.cancelled).reduce((o, r) => ((o[r.day] ||= []).push(r), o), {}), lead = (new Date(from + "T12:00:00Z").getUTCDay() + 6) % 7, n = +to.slice(8);
  const cells = [...Array(lead).fill(""), ...Array.from({ length: n }, (_, i) => `${m}-${String(i + 1).padStart(2, "0")}`)];
  const day = list.filter(r => r.day === sel).sort((a, b) => slotKey(a.time) - slotKey(b.time));
  const move = k => new Date(Date.UTC(+m.slice(0, 4), +m.slice(5) - 1 + k, 1)).toISOString().slice(0, 10);
  $("#main").innerHTML = `${fresh.length ? `<section class="card newbk"><div class="row"><h2>${fresh.length} new booking${fresh.length > 1 ? "s" : ""}</h2><button class="btn" id="gotit">Got it</button></div>
    ${fresh.map(r => `<button class="nb" data-day="${esc(r.day)}"><b>${esc(r.customer)}${r.people > 1 ? ` (${r.people})` : ""}</b><span>${fmt(r.day, { weekday: "short", month: "short", day: "numeric" })}, ${hhmm(r.time)} · ${esc(r.serviceName)}</span></button>`).join("")}</section>` : ""}<div class="rsv">
    <section class="card cal"><div class="monthnav"><button class="btn ghost" data-mv="${move(-1)}" aria-label="Month before">‹</button><h2 aria-live="polite">${fmt(from, { month: "long", year: "numeric" })}</h2><button class="btn ghost" data-mv="${move(1)}" aria-label="Month after">›</button></div>
      <div class="grid7">${["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map(w => `<span class="wd">${w}</span>`).join("")}
      ${cells.map(c => c ? `<button class="dc${c === sel ? " on" : ""}${c === today ? " today" : ""}${c < today ? " past" : ""}" data-day="${c}" aria-pressed="${c === sel}" aria-label="${fmt(c, { weekday: "long", month: "long", day: "numeric" })}${per[c] ? ", " + per[c].length + " booked" : ""}"><b>${+c.slice(8)}</b>${per[c] ? `<i>${per[c].length}</i>` : ""}</button>` : "<span></span>").join("")}</div></section>
    <section class="card"><h2>${sel === today ? "Today, " : ""}${longDate(sel)}</h2>
      ${day.length ? `<ul class="list slots">${day.map(r => `<li${r.cancelled ? ' class="cx"' : ""}><span class="tm n">${hhmm(r.time)}</span><div class="grow"><b>${esc(r.customer)}</b>${r.people > 1 ? ` <span class="tag">${r.people} people</span>` : ""}<br><span class="muted">${esc(r.serviceName)} · ${hhmm(r.time)} to ${clock(Date.parse(`2000-01-01T${r.time}:00+08:00`) + r.mins * 6e4)} · ${r.who ? esc(r.who) : "any therapist"}${r.phone ? " · " + esc(r.phone) : ""}</span>${r.note ? `<br><span class="muted">${esc(r.note)}</span>` : ""}${r.cancelled ? `<br><b class="cxr">Cancelled${r.cancelled.reason ? ": " + esc(r.cancelled.reason) : ""}</b>` : ""}</div>${owner && !r.cancelled ? `<button class="btn danger small" data-cx="${esc(r.id)}">Cancel</button>` : ""}</li>`).join("")}</ul>` : `<p class="muted">No bookings this day.</p>`}</section>
    ${owner ? `<form class="card" id="rf"><h2>Add a booking on ${fmt(sel, { month: "long", day: "numeric" })}</h2>
      <div class="rfg"><div><label for="rc">Reservation under</label><input id="rc" required maxlength="60" autocomplete="off"></div>
      <div><label for="rp">Phone (if any)</label><input id="rp" type="tel" maxlength="30" autocomplete="off"></div>
      <div><label for="rt">Time</label><select id="rt" required>${SLOTS.map(t => `<option value="${t}"${t === "15:00" ? " selected" : ""}>${hhmm(t)}</option>`).join("")}</select></div>
        <div><label for="rn">People</label><select id="rn">${[1, 2, 3, 4, 5, 6].map(x => `<option>${x}</option>`).join("")}</select></div>
      <div class="w2"><label for="rs">Service</label><select id="rs" required>${svcs.filter(s => s.active !== false).sort((a, b) => a.price - b.price).map(s => `<option value="${esc(s.id)}">${esc(s.name)} · ${peso(s.price)}</option>`).join("")}</select></div>
      <div id="rws"></div>
      <div class="w2"><label for="rnote">Note</label><input id="rnote" maxlength="200" placeholder="e.g. hotel room 1204" autocomplete="off"></div></div>
      <p class="msg err" id="rerr" role="alert"></p><button class="btn huge">Save booking</button></form>` : ""}</div>`;
  $("#main").onclick = async e => {
    if (e.target.id === "gotit") { localStorage.bookingsSeen = fresh[0].created; return reservationsView(); }
    const b = e.target.closest("[data-day],[data-mv]"); if (b) { rsvDay = b.dataset.day || b.dataset.mv; return reservationsView(); }
    // Cancel asks why; the booking stays on the calendar, crossed out
    const x = e.target.closest("[data-cx]"); if (!x || x.closest("li").querySelector(".vr")) return;
    x.closest("li").insertAdjacentHTML("beforeend", `<form class="vr"><label class="sr" for="cx${esc(x.dataset.cx.slice(0, 8))}">Why cancel it?</label><input id="cx${esc(x.dataset.cx.slice(0, 8))}" maxlength="100" placeholder="Why? e.g. customer called, sick" autocomplete="off"><button class="btn danger small">Cancel booking</button><p class="msg err" role="alert"></p></form>`);
    const f = x.closest("li").querySelector(".vr"); f.querySelector("input").focus();
    f.onsubmit = async ev => { ev.preventDefault(); f.querySelector("button").disabled = true;
      try { await api("POST", `reservations/${x.dataset.cx}/cancel`, { reason: f.querySelector("input").value }); reservationsView(); }
      catch (err) { f.querySelector(".msg").textContent = err.message; f.querySelector("button").disabled = false; } };
  };
  // One therapist picker per person, so a couple or group can each have their own
  const ths = owner && emps.filter(e => e.active !== false && (e.role === "in" || e.role === "out"));
  const pickers = () => { const n = +$("#rn").value, keep = [...document.querySelectorAll("#rws select")].map(x => x.value);
    $("#rws").innerHTML = Array.from({ length: n }, (_, i) => `<label for="rw${i}">Therapist${n > 1 ? " for person " + (i + 1) : ""}</label><select id="rw${i}"><option value="">Any therapist</option>${ths.map(t => `<option value="${esc(t.id)}"${keep[i] === t.id ? " selected" : ""}>${esc(t.name)}${isOff(t, sel) ? " (day off)" : ""}</option>`).join("")}</select>`).join(""); };
  if (owner) { pickers(); $("#rn").onchange = pickers; }
  if (owner) $("#rf").onsubmit = async e => {
    e.preventDefault();
    try { await api("PUT", "reservations/" + crypto.randomUUID(), { day: sel, time: $("#rt").value, customer: $("#rc").value, phone: $("#rp").value, people: +$("#rn").value, service: $("#rs").value, therapists: [...document.querySelectorAll("#rws select")].map(x => x.value), note: $("#rnote").value });
      done("Booking saved", `${esc($("#rc").value)} · ${fmt(sel, { month: "short", day: "numeric" })}, ${hhmm($("#rt").value)}`); reservationsView(); }
    catch (err) { $("#rerr").textContent = err.message; }
  };
}

// ---------- Owner: settings ----------
async function settingsView() {
  const [services, employees, gifts, penalties] = await Promise.all(["services", "employees", "gifts", "penalties"].map(c => api("GET", c)));
  const therapists = employees.filter(e => e.active !== false && (e.role === "in" || e.role === "out"));
  services.sort((a, b) => (a.group || "").localeCompare(b.group || "") || a.price - b.price);
  const recentPen = penalties.filter(p => p.day >= bizDay(31)).sort((a, b) => a.day < b.day ? 1 : -1);
  $("#main").innerHTML = `<h2 class="ask">Settings</h2><div class="set2"><div class="col">
    <div class="card"><h2>Cashier password</h2><p class="muted">The cashier signs in on the shop phone with this. Changing it signs out every cashier phone.</p>
      <form class="row" id="cpw"><div><label for="np">New cashier password</label><input id="np" minlength="6" required autocomplete="off"></div><button class="btn">Save</button></form><p class="msg" id="cpwmsg" role="status"></p></div>
    <div class="card"><h2>Penalties</h2><p class="muted">Taken off the therapist's pay for absence or another violation. </p>
      <form class="row" id="addpen"><div><label for="pt">Therapist</label><select id="pt">${therapists.map(t => `<option>${esc(t.name)}</option>`).join("")}</select></div>
        <div><label for="pd">Date</label><input id="pd" type="date" value="${bizDay()}" required></div><div><label for="pa">Amount</label><input id="pa" type="number" min="1" value="150" required></div>
        <div><label for="pr">Reason</label><select id="pr"><option>Absent</option><option>Violation</option></select></div><button class="btn">Add</button></form>
      ${recentPen.length ? `<ul class="list">${recentPen.map(p => `<li><div class="grow"><b>${esc(p.therapist)}</b><br><span class="muted">${p.day} · ${esc(p.reason)}</span></div><span class="n">${peso(p.amount)}</span><button class="btn danger small" data-pen="${p.id}">Remove</button></li>`).join("")}</ul>` : ""}</div>
    <div class="card"><h2>Gift certificates</h2><p class="muted n">${gifts.filter(g => g.status === "active").length} active · ${gifts.filter(g => g.status === "used").length} used</p>
      <form class="row" id="addgc"><div><label for="gt">Type</label><select id="gt"><option value="C|Classic|400">Classic ₱400</option><option value="P|Premium|800">Premium ₱800</option><option value="L|Luxury|1000">Luxury ₱1,000</option></select></div><div><label for="gf">From no.</label><input id="gf" type="number" min="1" required></div><div><label for="gto">To no.</label><input id="gto" type="number" min="1" required></div><button class="btn">Add codes</button></form>
      <details style="margin-top:10px"><summary>See all codes</summary><div class="scroll">${table(["Code", "Type", "Status", "Used on"], gifts.sort((a, b) => a.id.localeCompare(b.id, "en", { numeric: true })).map(g => [g.id, g.type, g.status, g.usedOn || ""]))}</div></details></div>
    <p><a class="btn ghost" href="/api/backup">Download a backup</a></p></div>
    <div class="card"><h2>Services and prices</h2><p class="muted">Minutes is how long a service takes. The POS uses it to show when a therapist is free again. Extra 30 min is the price of each 30 minutes more on that massage, up to 2½ hours (0 means only the normal length).</p>
      ${services.length ? "" : `<button class="btn ghost" id="menu">Load the menu from the website</button>`}
      <div class="scroll"><table><thead><tr><th>Service</th><th class="r">Price</th><th class="r">Minutes</th><th class="r">Extra 30 min</th><th>On sale</th></tr></thead><tbody>
      ${services.map(s => `<tr data-svc="${esc(s.id)}"><td>${esc(s.name)}<br><span class="muted" style="font-size:.85rem">${esc(s.group || "")}</span></td><td class="r"><input aria-label="Price of ${esc(s.name)}" type="number" inputmode="numeric" min="0" value="${s.price}" data-f="price" style="width:96px"></td><td class="r"><input aria-label="Minutes for ${esc(s.name)}" type="number" inputmode="numeric" min="15" step="15" value="${minsOf(s)}" data-f="mins" style="width:84px"></td><td class="r"><input aria-label="Price of 30 more minutes on ${esc(s.name)}" type="number" inputmode="numeric" min="0" value="${ext30Of(s)}" data-f="ext30" style="width:84px"></td><td><input aria-label="${esc(s.name)} on sale" type="checkbox" data-f="active" ${s.active !== false ? "checked" : ""} class="box"></td></tr>`).join("")}
      </tbody></table></div>
      <form class="row" id="addsvc" style="margin-top:12px"><div><label for="sn">New service</label><input id="sn" required maxlength="80"></div><div><label for="sp">Price</label><input id="sp" type="number" min="0" required></div><div><label for="sg">Group</label><input id="sg" maxlength="40" placeholder="One hour"></div><button class="btn">Add</button></form></div></div>`;

  const m = $("#main");
  m.onchange = async e => {
    const tr = e.target.closest("[data-svc]"); if (!tr) return; const s = services.find(x => x.id === tr.dataset.svc), f = e.target.dataset.f;
    s[f] = f === "active" ? e.target.checked : +e.target.value; await api("PUT", "services/" + s.id, s);
  };
  m.onclick = async e => {
    const b = e.target.closest("button"); if (!b) return;
    if (b.id === "menu") { for (const [name, price, group] of MENU) await api("PUT", "services/" + slug(name), { name, price, group }); return settingsView(); }
    if (b.dataset.pen && confirmTap(b, "Tap again")) { await api("DELETE", "penalties/" + b.dataset.pen); return settingsView(); }
  };
  $("#cpw").onsubmit = async e => { e.preventDefault(); try { await api("PUT", "cashier-password", { password: $("#np").value }); $("#cpwmsg").className = "msg ok"; $("#cpwmsg").textContent = "Saved. Give the new password to the cashier."; $("#np").value = ""; } catch (err) { $("#cpwmsg").className = "msg err"; $("#cpwmsg").textContent = err.message; } };
  $("#addpen").onsubmit = async e => { e.preventDefault(); await api("PUT", "penalties/" + crypto.randomUUID(), { therapist: $("#pt").value, day: $("#pd").value, amount: +$("#pa").value, reason: $("#pr").value }); settingsView(); };
  $("#addsvc").onsubmit = async e => { e.preventDefault(); await api("PUT", "services/" + slug($("#sn").value), { name: $("#sn").value.trim(), price: +$("#sp").value, group: $("#sg").value.trim() }); settingsView(); };
  $("#addgc").onsubmit = async e => { e.preventDefault(); const [p, type, value] = $("#gt").value.split("|"), a = +$("#gf").value, z = +$("#gto").value;
    const have = new Set(gifts.map(g => g.id));
    for (let i = a; i <= Math.min(z, a + 199); i++) if (!have.has(p + i)) await api("PUT", "gifts/" + p + i, { type, value: +value, status: "active" });
    settingsView(); };
}

// Every screen that shows shared data fetches it again every 30 seconds and when the app comes back to the front,
// so new sales and bookings show on every device without reloading. A screen where someone is typing is left alone.
// After an update goes live the screen reloads itself too, but never in the middle of an order or while someone is typing.
async function refresh() {
  if (document.hidden || !me || !tab) return;
  const typing = document.activeElement?.matches("input, select, textarea") || $("details[open]");
  if (stale && !typing && tab !== "fix" && !(tab === "att" && att?.busy()) && !(tab === "pos" ? busyOrder() : kept)) return location.reload();
  if (tab === "pos" && pos) { const t = tab, p = await api("GET", "pos"); if (tab !== t) return; p.services.sort((a, b) => a.price - b.price); pos = p; stats();
    // The owner picked someone to add: open the camera screen for them, once
    if (p.addFace && p.addFace.until !== addSeen && !typing && !busyOrder()) { addSeen = p.addFace.until; return show("att"); }
    return paint(); }
  if (tab === "att") return att && !att.busy() ? att.home() : undefined;
  if (document.activeElement?.matches("input, select, textarea") || $("#main details[open]")) return;
  if (tab === "today") todayView(true); else if (tab === "sales") salesView(); else if (tab === "rsv") reservationsView();
}
setInterval(() => refresh().catch(() => {}), 30e3);
document.addEventListener("visibilitychange", () => refresh().catch(() => {}));

start();
