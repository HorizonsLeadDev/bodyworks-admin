// Comparing faces, as numbers. Used by the tablet (camera) and by worker.js, which decides who it is.
// Scores that decide a match. ponytail: starting values; tune them from the scores saved with each scan.
export const RULES = { same: 0.42, gap: 0.05, turn: 0.22, straight: 0.12, minFace: 110 };

export const unit = v => { const n = Math.hypot(...v); return Float32Array.from(v, x => x / n); };
export const alike = (a, b) => a.reduce((s, x, i) => s + x * b[i], 0);
export const average = list => unit(list[0].map((_, i) => list.reduce((s, v) => s + v[i], 0)));

// Who is it? people: [{ name, faces: [description, ...] }]. sure is true only for a strong match clearly ahead of the next person
export function who(d, people, rules = RULES) {
  const [a, b] = people.map(p => ({ p, score: Math.max(...p.faces.map(f => alike(d, f))) })).sort((x, y) => y.score - x.score);
  const score = a?.score ?? 0, next = b?.score ?? 0;
  return { person: a?.p, score, next, sure: !!a && score >= rules.same && score - next >= rules.gap };
}
