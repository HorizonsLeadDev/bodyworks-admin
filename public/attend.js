// The POS Attendance tab: Time In, Time Out, asking the owner, and adding a face.
// Loaded by app.js the first time the tab opens; $, api, esc, clock, tab and pos are app.js's own.
// The camera picture stays on the tablet. Only the numbers that describe the face go to our server, which decides who it is.
import * as F from "./face.js";
import { RULES as R, alike, average } from "./match.js";

const LIMIT = 45e3; // for up to four looks; Cancel and Ask the owner stay on the screen
const SHIFT = { early: ["Early shift", "12 noon to 9 PM", "9:00 PM"], late: ["Late shift", "5 PM to 2 AM", "2:00 AM"] }; // name, hours, when Time Out opens
const I = {
  in: '<path d="M14 4h5v16h-5M3 12h11M10 8l4 4-4 4"/>', out: '<path d="M10 4H5v16h5M9 12h11M16 8l4 4-4 4"/>',
  lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4M12 15v2"/>', check: '<path d="m5 12.5 4.5 4.5L19 7"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>', face: '<path d="M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3M9 9v1M15 9v1M9 15a4 4 0 0 0 6 0"/>',
};
const ic = k => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true">${I[k]}</svg>`;
const label = k => k === "in" ? "Time In" : "Time Out";

// Each screen is a new `cur`; anything still running for an older one sees that and stops
let cur, timer, models, last = Promise.resolve();
const screen = (name, html) => { clearTimeout(timer); const s = cur = { name }; $("#main").innerHTML = html; $("#main").scrollTop = 0; return s; };
// The tablet stays sideways in the kiosk app, but people hold it upright to scan (Marco). So on a sideways touch screen the camera
// screens are drawn turned: how many degrees, so that the top is the tablet's own top (90 to the left when it does not say).
// `held` is how the camera last saw them hold it, so the words are the right way up whichever way that is.
let held = null;
const sideways = () => innerWidth > innerHeight && innerWidth >= 900 && matchMedia("(pointer:coarse)").matches;
const turned = () => !sideways() ? 0 : held ?? (window.screen.orientation?.angle % 180 ? -window.screen.orientation.angle : -90);
const fit = () => {
  if (!cur?.upright) return;
  const el = $("#main").firstElementChild, r = turned();
  el.style.setProperty("--r", r + "deg"); el.classList.toggle("attup", !!r); el.classList.toggle("atttall", !!r || (innerHeight > innerWidth && innerWidth >= 600));
};
addEventListener("resize", fit);
export const busy = () => !!cur && cur.name !== "home";
export const stop = () => { clearTimeout(timer); cur = null; };
const load = () => models ||= F.load().catch(e => { models = null; throw e; });
const refetch = async () => { const s = cur, p = await api("GET", "pos"); if (cur !== s || tab !== "att") return false; pos = p; stats(); return true; };

let later = 0; // the add-a-face request someone put off with "Not now"
export async function home() {
  if (cur?.name !== "home") screen("home", `<p class="muted attl">Loading…</p>`);
  if (!await refetch()) return;
  load().catch(() => {}); // gets the face models ready while people read the screen; a failure shows when they scan
  if (pos.addFace && pos.addFace.until !== later) return consent(pos.addFace);
  const now = pos.staff.filter(p => p.in && !p.out).sort((a, b) => a.in < b.in ? -1 : 1), c = pos.closed;
  // One column per shift, each with its own Time In and Time Out (Marco): Time Out opens when that shift ends
  const outOpen = { early: pos.outOpen, late: c };
  const big = (k, sh, open, sub) => `<button class="attb ${open ? k : "shut"}" data-t="${k}" data-s="${sh}" aria-label="${label(k)}, ${SHIFT[sh][0]}">${ic(open ? k : "lock")}<b>${label(k)}</b><span>${sub}</span></button>`;
  const col = sh => `<div class="attsh ${sh}"><h3>${SHIFT[sh][0]}<small>${SHIFT[sh][1]}</small></h3><div class="attbs">${big("in", sh, !c, c ? "The spa is closed" : "Starting work")}${big("out", sh, outOpen[sh], outOpen[sh] ? "Going home" : `Opens at ${SHIFT[sh][2]}`)}</div></div>`;
  screen("home", `<div class="posgrid attg"><section class="posleft attl"><h2>Attendance</h2><p class="muted">Tap your shift's button, then look at the camera.</p>
    <div class="attcols">${col("early")}${col("late")}</div>
    <div class="grow"></div><button class="btn ghost" data-ask="${c ? "out" : "in"}">Can't scan? Ask the owner</button></section>
    <aside class="panel" aria-label="In now"><div class="phead"><h2>In now (${now.length})</h2></div>
      ${now.length ? `<ul class="list">${now.map(p => `<li><div class="grow"><b>${esc(p.name)}</b><br><small class="muted">${p.job} · ${SHIFT[p.shift]?.[0] || ""}</small></div><span class="n">${clock(p.in)}</span></li>`).join("")}</ul>` : `<p class="muted">Nobody has timed in yet.</p>`}
      <div class="grow"></div>${pos.addFace ? `<button class="btn ghost" data-add>Add ${esc(pos.addFace.name)}'s face</button>` : ""}${kept ? `<p class="attn">There is an unfinished order in New sale. It is kept while you are here.</p>` : ""}</aside></div>`);
  $("#main").onclick = e => {
    const b = e.target.closest("[data-t]"), a = e.target.closest("[data-ask]");
    if (a) return ask(a.dataset.ask);
    if (e.target.closest("[data-add]")) return consent(pos.addFace);
    if (b) (b.dataset.t === "out" ? outOpen[b.dataset.s] : !c) ? scan(b.dataset.t, b.dataset.s) : locked(b.dataset.t, b.dataset.s);
  };
}

// One message in the middle of the screen. buttons: [[text, what it does, style]]; the first one closes it after `secs`
function message(icon, tone, title, line, small, buttons, secs) {
  const upright = ["scan", "enroll"].includes(cur?.name); // they still hold the tablet upright
  const s = screen("message", `<div class="attm" role="status"><span class="c ${tone}">${ic(icon)}</span><h2>${esc(title)}</h2>${line ? `<p class="big ${tone}">${esc(line)}</p>` : ""}<p class="muted">${esc(small)}</p>
    <div class="btns">${buttons.map(([t, , c = ""], i) => `<button class="btn ${c}" data-b="${i}">${t}</button>`).join("")}</div></div>`);
  s.upright = upright; fit();
  $("#main").onclick = e => { const b = e.target.closest("[data-b]"); if (b) buttons[b.dataset.b][1](); };
  if (secs) timer = setTimeout(() => cur === s && buttons[0][1](), secs * 1000);
}
const locked = (kind, sh) => kind === "out"
  ? message("lock", "navy", `${SHIFT[sh][0]}: Time Out opens at ${SHIFT[sh][2]}`, "", "To leave early, ask the owner.", [["Back", home], ["Ask the owner", () => ask("out"), "ghost"]])
  : message("lock", "navy", "The spa is closed", "", "Time In opens again at 6:00 AM. If you started work already, the owner has to approve your time.", [["Back", home], ["Ask the owner", () => ask("in"), "ghost"]]);

// ---------- Ask the owner: tap your name, and the time waits for her ----------
function ask(kind, who = "") {
  const state = p => p.out ? `Out at ${clock(p.out)}` : p.ask.includes(kind) ? "Waiting for the owner" : p.in ? `In since ${clock(p.in)}` : p.ask.includes("in") ? "Time In is waiting for the owner" : p.off ? "Day off today" : "Not in yet";
  const can = p => !p.ask.includes(kind) && !p.out && (kind === "in" ? !p.in : p.in || p.ask.includes("in")), pick = pos.staff.find(p => p.id === who && can(p));
  screen("ask", `<div class="attl attask"><h2>Tap your name</h2>
    <div class="seg" role="group" aria-label="Time In or Time Out">${["in", "out"].map(k => `<button data-kind="${k}" aria-pressed="${k === kind}">${label(k)}</button>`).join("")}</div>
    <div class="attn3" role="group" aria-label="Your name">${pos.staff.map(p => `<button data-who="${esc(p.id)}" aria-pressed="${p === pick}" ${can(p) ? "" : "disabled"}><b>${esc(p.name)}</b><small>${state(p)}</small></button>`).join("") || "No employees yet."}</div>
    <div class="grow"></div><p class="msg err" id="amsg" role="alert"></p><div class="btns right"><button class="btn ghost" data-back>Back</button><button class="btn" data-send ${pick ? "" : "disabled"}>Confirm</button></div></div>`);
  $("#main").onclick = async e => {
    const b = e.target.closest("button"); if (!b) return;
    if (b.dataset.kind) return ask(b.dataset.kind, who);
    if (b.dataset.who) return ask(kind, b.dataset.who);
    if ("back" in b.dataset) return home();
    b.disabled = true; const s = cur;
    try { const r = await api("POST", "clock", { act: "ask", kind, employee: pick.id }); if (cur === s) message("clock", "amber", pick.name, `${label(kind)} ${clock(r.at)} sent to the owner`, `Your ${label(kind)} counts once the owner approves it.`, [["Done", home]], 8); }
    catch (err) { if (cur === s) { $("#amsg").textContent = plain(err); b.disabled = false; } }
  };
}
const plain = e => e.name === "TypeError" ? "No internet, so nothing was saved. Please try again." : e.message;

// ---------- Camera ----------
const STOP = Symbol();
const wait = t => new Promise(r => setTimeout(r, t));
const still = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
const straight = t => Math.abs(t) < R.straight;
const hint = (t, tone = "") => { $("#hint").textContent = t; $(".attcam").className = "attcam " + tone; };
const camera = (head, steps, foot) => `<div class="attscan"><div class="attcam"><video id="v" playsinline muted></video><i></i><p id="hint">Getting ready…</p></div>
  <section class="attl">${head}<h2 id="say" role="status">Look straight at the camera</h2><ul class="atts">${steps.map(t => `<li>${ic("face")}${t}</li>`).join("")}</ul><div class="grow"></div><div class="btns">${foot}</div></section></div>`;
const step = n => document.querySelectorAll(".atts li").forEach((li, i) => { li.className = i < n ? "ok" : i === n ? "on" : ""; if (i < n) li.querySelector("svg").innerHTML = I.check; });

// Draws the camera picture turned by `deg` and finds the faces in it
async function find(v, deg) {
  const vw = v.videoWidth, vh = v.videoHeight, side = Math.round(deg / 90) % 2, W = still.canvas.width = side ? vh : vw, H = still.canvas.height = side ? vw : vh;
  still.translate(W / 2, H / 2); still.rotate(deg * Math.PI / 180); still.drawImage(v, -vw / 2, -vh / 2);
  const [f, g] = await F.faces(still.canvas, W, H);
  return { f, g, W, H, deg };
}
// Finding is quick, describing is slow and goes wrong on a tilted face (20 degrees costs a quarter of the match, 30 most of it).
// So first turn the picture until the face stands up: try the four ways to hold the tablet, then correct the tilt bit by bit.
let up = 0; // degrees that made the last face stand up
async function upright(v) {
  let s = await find(v, up), now = s; // now: the picture on the canvas
  if (!(s.f?.score > 0.85)) { // a sideways face can look like a poor upright one, so the surest of the four wins
    const quarter = Math.round(up / 90) * 90;
    for (const q of [0, 90, 180, 270]) { const o = now = await find(v, quarter + q); if ((o.f?.score || 0) > (s.f?.score || 0)) s = o; }
  }
  for (let i = 0; i < 4 && s.f && Math.abs(F.tilt(s.f)) > 2.5; i++) {
    const o = now = await find(v, s.deg - Math.max(-12, Math.min(12, F.tilt(s.f) * 2.5)));
    if (!o.f || o.f.score < s.f.score - 0.05) break;
    s = o;
  }
  up = s.f ? s.deg % 360 : Math.round(up / 90) * 90;
  return s.f && now !== s ? find(v, up) : s; // the canvas has to hold the picture that was chosen
}

// Opens the camera for `job(look)` and always closes it again. look(ask, good, check) waits for a face that fits and describes it
async function film(s, limit, job) {
  const before = last; let free; last = new Promise(r => free = r); // the models can do one thing at a time
  let stream;
  try {
    await before;
    if (cur !== s) throw STOP;
    load().catch(() => {}); // the camera opens while the models get ready; a failure shows at the await below
    stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "user", width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false });
    if (cur !== s) throw STOP;
    const v = $("#v"); v.srcObject = stream; await v.play();
    const slow = setTimeout(() => cur === s && hint("Getting the face scanner ready. The first time can take a minute."), 600);
    try { await load(); } finally { clearTimeout(slow); }
    if (cur !== s) throw STOP;
    const end = performance.now() + limit; up = turned(); let seen = 0;
    return await job(async (ask, good, check) => {
      if (cur === s) $("#say").textContent = ask;
      for (;;) {
        if (cur !== s) throw STOP;
        if (performance.now() > end) throw new Error("We could not see a face clearly");
        const { f, g, W, H, deg } = await upright(v);
        await wait(0); // lets the screen redraw and the buttons work
        if (cur !== s) throw STOP;
        // They hold the tablet another way than the words are drawn: turn the words to them
        const way = -(((-Math.round(deg / 90) * 90) % 360 + 360) % 360);
        seen = f && way !== -180 && way !== turned() && sideways() ? seen + 1 : 0;
        if (seen === 2) { held = way; seen = 0; fit(); }
        if (!f) hint("Put your face inside the oval");
        else if (g?.w > f.w * 0.6) hint("One person at a time, please", "warn");
        else if (f.w < R.minFace * Math.max(W, H) / 640) hint("Come a little closer", "warn");
        else if (!good(F.turn(f))) hint("Keep your face inside the oval", "good");
        else { hint("Keep your face inside the oval", "good"); return { t: F.turn(f), d: await F.describe(still.canvas, f), live: check ? await F.real(still.canvas, f, W, H) : 0 }; }
      }
    });
  } finally { stream?.getTracks().forEach(t => t.stop()); free(); }
}
const trouble = e => e.name === "NotAllowedError" ? "The camera is blocked on this tablet." : e.name === "NotFoundError" ? "This device has no camera." : e.name === "NotReadableError" ? "Another app is using the camera." : /allocat|memory/i.test(e.message) ? "The tablet is low on memory. Restart the tablet, then try again." : plain(e);
const numbers = d => Array.from(d, x => +x.toFixed(4));

async function scan(kind, sh) {
  const s = screen("scan", camera(`<span class="st${kind === "in" ? "" : " navy"}">${label(kind)} · ${SHIFT[sh][0]}</span>`, ["Face found", "Turn your head", "Save the time"], `<button class="btn ghost" data-back>Cancel</button><button class="btn ghost" data-ask>Can't scan? Ask the owner</button>`));
  s.upright = true; fit(); let live;
  $("#main").onclick = e => { if (e.target.closest("[data-back]")) home(); else if (e.target.closest("[data-ask]")) ask(kind); };
  try {
    // Not sure who it is? Look again by itself, a little longer each time, and only then give up
    const r = await film(s, LIMIT, async look => {
      for (let go = 0; ; go++) {
        step(0);
        const l = []; for (let i = 0; i < 2 + go; i++) l.push(await look(go ? "Checking again. Look at the camera" : "Look at the camera", straight, !go && !i)); // the photo check only scores, it refuses nobody
        step(1); const from = l.reduce((n, x) => n + x.t, 0) / l.length;
        const side = await look("Turn your head a little", t => Math.abs(t - from) > R.turn); // either way
        step(2); $("#say").textContent = "One moment…"; hint("", "good");
        live ??= l[0].live;
        try { return await api("POST", "clock", { act: "scan", kind, shift: sh, face: numbers(average(l.map(x => x.d))), side: numbers(side.d), live }); }
        catch (e) { if (e.status !== 404 || go === 3) throw e; }
      }
    });
    if (cur !== s) return;
    const mins = r.in ? Math.floor((Date.parse(r.at) - Date.parse(r.in)) / 6e4) : 0;
    const small = kind === "in" ? "Have a good shift." : r.in ? `In since ${clock(r.in)}. That is ${Math.floor(mins / 60)} hours ${mins % 60} minutes.` : "Your Time In is still waiting for the owner.";
    message("check", kind === "in" ? "green" : "navy", r.name, `${r.already ? "Already timed" : "Timed"} ${kind} at ${clock(r.at)}`, small, [["Done", home], ["Next person", () => scan(kind, sh), "ghost"], ["Not me", async () => {
      clearTimeout(timer); const m = cur;
      try { if (!r.already) await api("POST", "clock", { act: "undo", employee: r.id }); if (cur === m && await refetch()) ask(kind); }
      catch (e) { if (cur === m) message("clock", "amber", "Not taken back", "", plain(e), [["Done", home]]); }
    }, "danger"]], 8);
  } catch (e) {
    if (e === STOP || cur !== s) return;
    if (e.status && e.status !== 404) return message("clock", "amber", `${label(kind)} not saved`, "", e.message, [["Back", home], ["Ask the owner", () => ask(kind), "ghost"]]); // knew the person; scanning again won't help
    message("face", "amber", e.status ? "We could not tell who you are" : "That did not work", "", e.status ? "Face the light and hold the tablet straight in front of you, or ask the owner to approve your time." : trouble(e), [["Try again", () => scan(kind, sh)], ["Ask the owner", () => ask(kind), "ghost"], ["Back", home, "ghost"]]);
  }
}

// ---------- Add a face: only after the owner picked this person ----------
function consent({ id, name, until }) {
  const s = screen("consent", `<div class="attc card"><h2>Hi ${esc(name)}, let's add your face</h2><p class="muted">You do this once. It takes about a minute.</p>
    <ul>${["Your face is saved as numbers, not as a photo.", "It is kept in the BodyWorks system and used only for attendance.", "It is deleted if you leave BodyWorks.", "You can say no. The owner will approve your times instead."].map(t => `<li>${ic("check")}${t}</li>`).join("")}</ul>
    <p class="msg err" id="amsg" role="alert"></p><div class="btns"><button class="btn" data-yes>I agree, start</button><button class="btn ghost" data-no>No, thank you</button><button class="btn ghost" data-later>Not now</button></div></div>`);
  $("#main").onclick = async e => {
    if (e.target.closest("[data-yes]")) return enroll({ id, name });
    if (e.target.closest("[data-later]")) { later = until; return home(); }
    if (e.target.closest("[data-no]")) try { await api("POST", `faces/${id}/no`, {}); if (cur === s) home(); }
      catch (err) { if (cur === s) $("#amsg").textContent = plain(err); }
  };
}
async function enroll(p) {
  const s = screen("enroll", camera(`<p class="muted">Adding ${esc(p.name)}</p>`, ["Look straight", "Look left", "Look right"], `<button class="btn ghost" data-back>Cancel</button>`));
  s.upright = true; fit();
  $("#main").onclick = e => { if (e.target.closest("[data-back]")) home(); };
  try {
    const faces = await film(s, 60e3, async look => {
      const l = []; let from = 0; // turned compared with how they looked at the camera first
      for (const [i, ask, good, n] of [[0, "Look at the camera", straight, 3], [1, "Now look a little to your left", t => t - from > R.turn, 2], [2, "Now look a little to your right", t => from - t > R.turn, 2]]) {
        step(i); for (let k = 0; k < n; k++) { const x = await look(ask, good); l.push(x.d); if (!i) from += x.t / 3; }
      }
      if (l.some(d => alike(d, l[0]) < 0.3)) throw new Error("The face changed. One person only, please.");
      return [average(l.slice(0, 3)), ...l];
    });
    step(3); $("#say").textContent = "Saving…";
    await api("PUT", "faces/" + p.id, { faces: faces.map(numbers) });
    if (cur === s) message("check", "green", p.name, "Your face is added", "From now on, tap Time In or Time Out and look at the camera.", [["Done", home]], 8);
  } catch (e) {
    if (e === STOP || cur !== s) return;
    message("face", "amber", "That did not work", "", trouble(e), [["Try again", () => enroll(p)], ["Back", home, "ghost"]]);
  }
}
document.addEventListener("visibilitychange", () => { if (document.hidden && ["scan", "enroll"].includes(cur?.name)) home().catch(() => {}); }); // never leave the camera on in the background
