// The camera test from the attendance plan: is this tablet fast and accurate enough? Not linked to attendance records.
import * as F from "./face.js";
const $ = s => document.querySelector(s), R = F.RULES, LIMIT = 20e3;
const v = $("#v"), people = [], tries = [], ms = { find: [], know: [], live: [] };
let stream, stopped, size = "", threads = 1, loadMs = 0;
const say = (t, hint = "", ring = "#fff") => { $("#say").textContent = t; $("#hint").textContent = hint; $(".cam").style.setProperty("--ring", ring); };
const wait = t => new Promise(r => setTimeout(r, t));
const timed = async (k, p) => { const t = performance.now(), r = await p(); ms[k].push(performance.now() - t); return r; };
const mid = a => a.length ? [...a].sort((x, y) => x - y)[a.length >> 1] : 0;

async function camera() {
  stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "user", width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false });
  v.srcObject = stream; await v.play(); size = `${v.videoWidth} × ${v.videoHeight}`;
}
function off() { stream?.getTracks().forEach(t => t.stop()); stream = v.srcObject = null; }

// Looks until `good` accepts a face, saying what to fix meanwhile. Gives up at `end`
async function until(end, ask, good) {
  while (performance.now() < end && !stopped) {
    const W = v.videoWidth, H = v.videoHeight, all = await timed("find", () => F.faces(v, W, H)), f = all[0];
    await wait(0); // lets the screen redraw and the Stop button work
    if (!f) say(ask, "Look at the camera", "#fff");
    else if (all[1]?.w > f.w * 0.6) say("One person at a time, please", "", "#f0b35a");
    else if (f.w < R.minFace * W / 640) say("Come a little closer", "", "#f0b35a");
    else if (good(f, F.turn(f))) return { f, W, H };
    else say(ask, "", "#7fd6c0");
  }
  if (stopped) throw new Error("Stopped"); throw new Error("No clear face in 20 seconds");
}
const straight = (f, t) => Math.abs(t) < R.straight, left = (f, t) => t > R.turn, right = (f, t) => t < -R.turn;
// One look: the face's numbers and, if asked, the photo check, both from the same still picture
const still = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
async function look(end, ask, good, check) {
  for (;;) {
    await until(end, ask, good);
    const W = still.canvas.width = v.videoWidth, H = still.canvas.height = v.videoHeight; still.drawImage(v, 0, 0);
    const f = (await F.faces(still.canvas, W, H))[0]; if (!f || !good(f, F.turn(f))) continue; // moved between the two pictures
    return { d: await timed("know", () => F.describe(still.canvas, f)), live: check ? await timed("live", () => F.real(still.canvas, f, W, H)) : 1 };
  }
}

async function add() {
  const end = performance.now() + 60e3, faces = [], name = "Person " + (people.length + 1);
  for (let i = 0; i < 3; i++) faces.push((await look(end, "Look straight at the camera", straight)).d);
  for (let i = 0; i < 2; i++) faces.push((await look(end, "Turn a little to your left", left)).d);
  for (let i = 0; i < 2; i++) faces.push((await look(end, "Turn a little to your right", right)).d);
  people.push({ name, faces: [F.average(faces.slice(0, 3)), ...faces] });
  say(`${name} is added`, "Now tap Scan a person.", "#7fd6c0");
}

// The photo check only scores here, it refuses nobody: on the shop tablet it called a real person a photo.
// The scores of real people and of tricks, side by side, show what limit works there, if any.
// Five straight looks with the photo check, then a turn to a side picked at random, then the answer
async function scan(trick) {
  const t0 = performance.now(), end = t0 + LIMIT, out = { what: trick ? "Photo or phone" : "Person", score: 0, next: 0 };
  try {
    const s = []; for (let i = 0; i < 5; i++) s.push(await look(end, "Look straight at the camera", straight, true));
    out.live = mid(s.map(x => x.live)); const d = F.average(s.map(x => x.d)), toLeft = Math.random() < 0.5;
    const m = F.who(d, people); out.score = m.score; out.next = m.next;
    const side = await look(end, `Now turn a little to your ${toLeft ? "left" : "right"}`, toLeft ? left : right);
    out.answer = F.alike(d, side.d) < 0.3 ? "The face changed" : m.sure ? m.person.name : "Not sure who";
    out.in = m.sure && out.answer === m.person.name;
  } catch (e) { if (stopped) throw e; out.answer = e.message; out.in = false; }
  out.sec = (performance.now() - t0) / 1000; tries.push(out);
  if (trick) { out.good = !out.in; say(out.in ? "The trick got past the head turn" : "The trick was stopped", out.in ? "Matched as " + out.answer : out.answer, out.in ? "#e06b5f" : "#7fd6c0"); }
  else if (out.in) { say(out.answer + "?", `${out.sec.toFixed(1)} seconds. Is this right?`, "#7fd6c0"); $("#judge").hidden = false; }
  else { out.good = false; say("Not recognized", out.answer, "#f0b35a"); }
}

async function start(job) {
  stopped = false; $("#judge").hidden = true; buttons(true);
  try { await camera(); await job(); }
  catch (e) { say(e.message === "Stopped" ? "Stopped" : e.name === "NotAllowedError" ? "The camera is blocked" : e.name === "NotFoundError" ? "No camera found" : e.message, e.name === "NotAllowedError" ? "The kiosk app may need its new version." : "", "#f0b35a"); }
  off(); buttons(false); draw();
}
function buttons(busy) {
  $("#stop").hidden = !busy; $("#add").disabled = busy; $("#scan").disabled = $("#trick").disabled = busy || !people.length || !$("#judge").hidden;
}
function draw() {
  const real = tries.filter(t => t.what === "Person"), judged = real.filter(t => t.good !== undefined), ok = judged.filter(t => t.good), bad = judged.filter(t => t.in && !t.good), tr = tries.filter(t => t.what !== "Person");
  const lives = a => a.map(t => t.live).filter(x => x !== undefined), rl = lives(ok), tl = lives(tr), range = a => a.length ? `${Math.min(...a).toFixed(2)} to ${Math.max(...a).toFixed(2)}` : "no tries yet";
  const apart = rl.length && tl.length ? Math.min(...rl) > Math.max(...tl) ? "ok" : "no" : "";
  const line = (label, n, of, pass) => `<p>${label}: <span class="${!of ? "" : pass ? "ok" : "no"}">${of ? `${n} of ${of}` : "no tries yet"}</span></p>`;
  $("#sum").innerHTML = line("Recognized", ok.length, judged.length, ok.length >= judged.length * 0.95)
    + line("Under 10 seconds", ok.filter(t => t.sec < 10).length, ok.length, ok.filter(t => t.sec < 10).length >= ok.length * 0.9)
    + line("Wrong person", bad.length, judged.length, !bad.length) + line("Tricks stopped by the head turn", tr.filter(t => t.good).length, tr.length, tr.every(t => t.good))
    + `<p>Photo check, people: <span class="${apart}">${range(rl)}</span> · tricks: <span class="${apart}">${range(tl)}</span></p><p>People added: ${people.length}</p>`;
  $("#log").innerHTML = tries.map((t, i) => `<tr><td>${i + 1}</td><td>${t.what}</td><td class="${t.good === undefined ? "" : t.good ? "ok" : "no"}">${t.answer}</td><td>${t.sec.toFixed(1)}</td><td>${t.score.toFixed(2)}</td><td>${t.next.toFixed(2)}</td><td>${t.live?.toFixed(2) ?? "–"}</td></tr>`).reverse().join("");
  $("#dev").innerHTML = `<p>Find a face ${mid(ms.find).toFixed(0)} ms · recognize ${mid(ms.know).toFixed(0)} ms · photo check ${mid(ms.live).toFixed(0)} ms</p><p>Loaded in ${(loadMs / 1000).toFixed(1)} s · ${threads} at a time · camera ${size || "not opened yet"}</p><p id="ua"></p>`;
  $("#ua").textContent = navigator.userAgent;
}
$("#add").onclick = () => start(add); $("#scan").onclick = () => start(() => scan(false)); $("#trick").onclick = () => start(() => scan(true));
$("#stop").onclick = () => { stopped = true; };
for (const [id, good] of [["#right", true], ["#wrong", false]]) $(id).onclick = () => { tries.at(-1).good = good; $("#judge").hidden = true; say("Ready", "Scan again, or add another person."); buttons(false); draw(); };
document.addEventListener("visibilitychange", () => { if (document.hidden) stopped = true; }); // never leave the camera on in the background

draw();
try {
  const t = performance.now();
  threads = await F.load(i => say("Loading…", `Part ${i} of 3. The first time takes longer.`)); loadMs = performance.now() - t;
  say("Ready", "Start with Add a person. Add 3 to 5 people, then scan each one a few times."); buttons(false); draw();
} catch (e) { say("Could not load", e.message, "#f0b35a"); }
