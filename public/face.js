// Finds, checks and recognizes a face, all on this device. No picture and no face data ever leaves it.
// Three small free models (see face/v1/LICENSES.txt): find (YuNet), know (SFace), live (MiniFAS photo check).
import * as ort from "./face/v1/ort.wasm.min.mjs";

const DIR = "/face/v1/", SIZE = 320;
// Scores that decide a match. ponytail: starting values; set them from the real camera test in the shop.
export const RULES = { same: 0.42, gap: 0.05, live: 0.5, turn: 0.22, straight: 0.12, minFace: 110 };

let find, know, live;
export async function load(onStep = () => {}) {
  ort.env.wasm.wasmPaths = DIR; ort.env.logLevel = "error";
  ort.env.wasm.numThreads = self.crossOriginIsolated ? Math.min(4, navigator.hardwareConcurrency || 1) : 1;
  const open = f => ort.InferenceSession.create(DIR + f, { executionProviders: ["wasm"] });
  onStep(1); find ||= await open("find.onnx");
  onStep(2); know ||= await open("know.onnx");
  onStep(3); live ||= await open("live.onnx");
  return ort.env.wasm.numThreads;
}

const canvas = (w, h) => { const c = document.createElement("canvas"); c.width = w; c.height = h; return c.getContext("2d", { willReadFrequently: true }); };
const cFind = canvas(SIZE, SIZE), cKnow = canvas(112, 112), cLive = canvas(128, 128);
// Pixels to the planar numbers the models read. bgr: blue first. div: 255 for 0..1 values
function planar(ctx, bgr, div = 1) {
  const n = ctx.canvas.width, px = ctx.getImageData(0, 0, n, n).data, a = n * n, out = new Float32Array(3 * a), r = bgr ? 2 : 0;
  for (let i = 0; i < a; i++) { out[i + a * r] = px[i * 4] / div; out[i + a] = px[i * 4 + 1] / div; out[i + a * (2 - r)] = px[i * 4 + 2] / div; }
  return new ort.Tensor("float32", out, [1, 3, n, n]);
}
const run = async (s, t) => s.run({ [s.inputNames[0]]: t });

// Every face in the picture, biggest first: { x, y, w, h, score, pts: [right eye, left eye, nose, right mouth, left mouth] }
export async function faces(src, W, H) {
  const k = SIZE / Math.max(W, H);
  cFind.fillStyle = "#000"; cFind.fillRect(0, 0, SIZE, SIZE); cFind.drawImage(src, 0, 0, W * k, H * k);
  const o = await run(find, planar(cFind, true)), hits = [];
  for (const s of [8, 16, 32]) {
    const cls = o["cls_" + s].data, obj = o["obj_" + s].data, box = o["bbox_" + s].data, kp = o["kps_" + s].data, cols = SIZE / s;
    for (let i = 0; i < cls.length; i++) {
      const score = Math.sqrt(Math.min(1, Math.max(0, cls[i])) * Math.min(1, Math.max(0, obj[i]))); if (score < 0.7) continue;
      const c = i % cols, r = Math.floor(i / cols), w = Math.exp(box[i * 4 + 2]) * s, h = Math.exp(box[i * 4 + 3]) * s;
      const pts = [0, 1, 2, 3, 4].map(j => [(kp[i * 10 + j * 2] + c) * s / k, (kp[i * 10 + j * 2 + 1] + r) * s / k]);
      hits.push({ x: ((c + box[i * 4]) * s - w / 2) / k, y: ((r + box[i * 4 + 1]) * s - h / 2) / k, w: w / k, h: h / k, score, pts });
    }
  }
  // The same face is found several times: keep the surest one
  hits.sort((a, b) => b.score - a.score); const keep = [];
  for (const f of hits) if (!keep.some(g => overlap(f, g) > 0.3)) keep.push(f);
  return keep.sort((a, b) => b.w - a.w);
}
function overlap(a, b) {
  const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x), h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  if (w <= 0 || h <= 0) return 0; return w * h / (a.w * a.h + b.w * b.h - w * h);
}

// How far the head is turned: about 0 is straight, plus is the person's own left, minus their right
export function turn({ pts: [r, l, n] }) {
  const dx = l[0] - r[0], dy = l[1] - r[1], d2 = dx * dx + dy * dy;
  return ((n[0] - (r[0] + l[0]) / 2) * dx + (n[1] - (r[1] + l[1]) / 2) * dy) / d2;
}

// The 128 numbers that describe a face, scaled to length 1
const SPOTS = [[38.2946, 51.6963], [73.5318, 51.5014], [56.0252, 71.7366], [41.5493, 92.3655], [70.7299, 92.2041]];
export async function describe(src, f) {
  // Turn, scale and move the face so the eyes, nose and mouth land where the model expects them (least squares)
  const mean = p => p.reduce((a, q) => [a[0] + q[0] / 5, a[1] + q[1] / 5], [0, 0]), [mx, my] = mean(f.pts), [ux, uy] = mean(SPOTS);
  let a = 0, b = 0, v = 0;
  f.pts.forEach(([x, y], i) => { x -= mx; y -= my; const X = SPOTS[i][0] - ux, Y = SPOTS[i][1] - uy; a += x * X + y * Y; b += x * Y - y * X; v += x * x + y * y; });
  a /= v; b /= v;
  cKnow.setTransform(1, 0, 0, 1, 0, 0); cKnow.fillStyle = "#000"; cKnow.fillRect(0, 0, 112, 112);
  cKnow.setTransform(a, b, -b, a, ux - a * mx + b * my, uy - b * mx - a * my); cKnow.drawImage(src, 0, 0);
  const o = await run(know, planar(cKnow, false));
  return unit(o[know.outputNames[0]].data);
}
export const unit = v => { const n = Math.hypot(...v); return Float32Array.from(v, x => x / n); };
export const alike = (a, b) => a.reduce((s, x, i) => s + x * b[i], 0);
export const average = list => unit(list[0].map((_, i) => list.reduce((s, v) => s + v[i], 0)));

// 0 to 1: how sure the photo check is that this is a live person and not a printed photo or a screen
export async function real(src, f, W, H) {
  const n = Math.max(f.w, f.h) * 1.5, x = f.x + f.w / 2 - n / 2, y = f.y + f.h / 2 - n / 2, k = 128 / n;
  cLive.setTransform(1, 0, 0, 1, 0, 0); cLive.imageSmoothingQuality = "high";
  // Where the face is near the edge, fill in with a mirror image of the picture, as the model was trained
  for (const [sx, ox] of [[-1, 0], [-1, 2 * W], [1, 0]]) for (const [sy, oy] of [[-1, 0], [-1, 2 * H], [1, 0]]) {
    cLive.setTransform(sx * k, 0, 0, sy * k, (ox - x) * k, (oy - y) * k); cLive.drawImage(src, 0, 0, W, H);
  }
  const o = await run(live, planar(cLive, false, 255)), [yes, no] = o[live.outputNames[0]].data;
  return 1 / (1 + Math.exp(no - yes));
}

// Who is it? people: [{ name, faces: [description, ...] }]. sure is true only for a strong match clearly ahead of the next person
export function who(d, people, rules = RULES) {
  const [a, b] = people.map(p => ({ p, score: Math.max(...p.faces.map(f => alike(d, f))) })).sort((x, y) => y.score - x.score);
  const score = a?.score ?? 0, next = b?.score ?? 0;
  return { person: a?.p, score, next, sure: !!a && score >= rules.same && score - next >= rules.gap };
}
