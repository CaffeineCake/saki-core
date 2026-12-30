// Choosing which lines go into one question once there is a lot of memory. If everything fits under the ceiling, everything goes in. It only trims above that, and never deletes a line
//   must = never left out (open promises, firm vows, the current core, earlier picks) → order = goes in first (up to 70% of the ceiling) → the rest goes to lines that share words with the day's talk (up to CLOSE lines)
export const CEIL = 24000, CLOSE = 100, RECENT = 14; // characters, lines, days
export const grams = (t) => { const o = new Set(); for (const w of String(t).match(/[가-힣]+|[a-zA-Z0-9]+/g) ?? []) for (let i = 0; i + 2 <= w.length; i++) o.add(w.slice(i, i + 2)); return o; };
export function finder(rows) { // Finds lines by shared words. Rarer words count more
  const has = new Map(); rows.forEach((m, i) => { for (const x of grams(m.line)) has.has(x) ? has.get(x).push(i) : has.set(x, [i]); });
  return (query) => { const s = new Map(); for (const x of grams(query)) { const at = has.get(x) ?? [], w = Math.log(1 + rows.length / (at.length || 1)); for (const i of at) s.set(i, (s.get(i) ?? 0) + w); } return [...s].sort((a, b) => b[1] - a[1] || b[0] - a[0]).map(([i]) => rows[i]); };
}
export const close = (rows, query) => finder(rows)(query);
export const mix = (lists) => { const out = new Set(); for (let i = 0; lists.some((x) => i < x.length); i++) for (const x of lists) if (i < x.length) out.add(x[i]); return [...out]; }; // take turns, one each
export const RECALL = 12; // how many unseen old lines to look up for one new line
const sizeOf = (m) => m.line.length + 28; // includes the id, day and section
export const heavy = (rows, ceil = CEIL, size = sizeOf) => rows.reduce((n, m) => n + size(m), 0) > ceil;
export function around(rows, { must = () => false, order = [], query = '', ceil = CEIL, size = sizeOf } = {}) {
  if (!heavy(rows, ceil, size)) return rows;
  const pick = new Set(rows.filter(must)); let n = [...pick].reduce((a, m) => a + size(m), 0);
  const add = (list, to) => { for (const m of list) { if (pick.has(m)) continue; if (n + size(m) > to) break; pick.add(m); n += size(m); } }, near = query ? close(rows.filter((m) => !pick.has(m)), query).slice(0, CLOSE) : [];
  add(order, near.length ? ceil * 0.7 : ceil); add(near, ceil); add(order, ceil); return rows.filter((m) => pick.has(m));
}
// For what must be seen in full (forget requests): split, never trimmed
export function parts(rows, ceil = CEIL, size = sizeOf) { const out = [[]]; let n = 0; for (const m of rows) { if (n && n + size(m) > ceil) { out.push([]); n = 0; } out.at(-1).push(m); n += size(m); } return out; }
