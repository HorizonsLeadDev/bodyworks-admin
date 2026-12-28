// Comparing faces, as numbers. Used by the tablet (camera) and by worker.js, which decides who it is.
// Scores that decide a match. ponytail: starting values; tune them from the scores saved with each scan.
// maybe: the limit the model's makers publish (0.363). Such a scan counts only when it is far ahead of the next person (clear).
// straight and turn are loose because the tablet's camera sits at its side when held upright, so nobody looks right into it.
export const RULES = { same: 0.42, gap: 0.05, maybe: 0.363, clear: 0.12, turn: 0.18, straight: 0.25, minFace: 80 };

export const unit = v => { const n = Math.hypot(...v); return Float32Array.from(v, x => x / n); };
export const alike = (a, b) => a.reduce((s, x, i) => s + x * b[i], 0);
export const average = list => unit(list[0].map((_, i) => list.reduce((s, v) => s + v[i], 0)));

// Who is it? people: [{ name, faces: [description, ...] }]. sure is true only for a match clearly ahead of the next person; the weaker the match, the further ahead
export function who(d, people, rules = RULES) {
  const [a, b] = people.map(p => ({ p, score: Math.max(...p.faces.map(f => alike(d, f))) })).sort((x, y) => y.score - x.score);
  const score = a?.score ?? 0, next = b?.score ?? 0;
  return { person: a?.p, score, next, sure: !!a && (score >= rules.same ? score - next >= rules.gap : score >= rules.maybe && score - next >= rules.clear) };
}
