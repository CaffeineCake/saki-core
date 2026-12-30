// What the person took out or corrected themselves. Changes are kept in the tidy state; the text of the long-term memory is not touched
import { keyOf } from './look.mjs';
import { hits } from '../asked.mjs';
import { ONE } from '../options.mjs';
const list = (x) => (Array.isArray(x) ? x : []);

const share = (a, b) => a.sources.filter((id) => b.sources.includes(id)).length / new Set([...a.sources, ...b.sources]).size;

export const SAME = `A person asked for some things to be taken out of what is "always known". You watch that they do not come back as another line. Compare [Removed] with [Memory lines] and pick the ids of the memory lines that tell a removed thing again. Answer with one JSON object and nothing else: {"same":[{"item":"x1","line":["m3"]}]}
- The same thing = a line telling the same event or the same fact. It is the same even if it is worded differently, shorter or more detailed. Only lines where the removed thing is the point.
- Not the same: the same person or object but a different event, something new that happened later, a line where the removed thing is only mentioned in passing and something else is the point.
- If there is none, an empty list.`;
// Puts the changes onto the memory lines. A change touching a forgotten topic is not used. Only marks change (removed, pinned, coreText, dupOf), never the text or the long-term memory
export async function apply({ edits, mems, ask, open, memo, rawOf, hid, words, FLAG }) {
  const n = { remove: 0, part: 0, add: 0, replace: 0, stay: 0, resting: 0, sameTopic: 0 }, gone = [], byRef = new Map(mems.filter((m) => m.old).map((m) => [m.old.ref, m]));
  const find = (x) => (x.ref ? byRef.get(x.ref) : mems.find((m) => m.line === x.text)) ?? null; // looked up each time so that a replaced line can be changed again
 
  const lost = (x) => (x.ref ? !byRef.has(x.ref) : x.sources.some((id) => hid.has(id) || !rawOf.has(id))); // a line gone because of a forget request
  const near = (x) => find(x) ?? mems.filter((m) => !m.old && !x.ref && m.section === x.section).map((m) => ({ m, p: share(m, x) + (m.kind === x.kind ? 0.1 : 0) })).filter((y) => y.p >= 0.4).sort((a, b) => b.p - a.p)[0]?.m; // a line written again in slightly different words
  const make = (id, section, kind, text, from) => { const day = from.map((x) => x.day).sort().at(-1), sources = [...new Set(from.flatMap((x) => find(x)?.sources ?? x.sources))]; const m = { id, about: find(from[0])?.about ?? [ONE], line: text, section, kind, day: day, sources, mentions: [], ...Object.fromEntries(FLAG.map((k) => [k, false])), accepted: null, promise: null, date: null, short: null, searched: 0, ended: null, oldDays: [], pinned: true, edited: true }; mems.push(m); return m; };
  const again = (e, text) => { const x = e.line[0], m = near(x); if (m?.ended) return; const mine = make(e.id, x.section, x.kind, text, [x]); if (m) m.dupOf = mine.id; }; // if it was written again in other words, use the text the person saw
  for (const e of edits) {
    const said = [...e.line.map((x) => x.text), e.text ?? ''].join(' '); if (e.line.some(lost) || list(e.sources).some((id) => hid.has(id) || !rawOf.has(id)) || hits(said, words(Date.parse(e.when)))) { n.resting++; continue; }
    const now = e.line.map(e.job === 'replace' ? near : find); n[e.job]++;
    if (e.job === 'remove') { if (now[0]) now[0].removed = true; for (const x of list(e.under)) { const m = near(x); if (m && !m.pinned && !m.edited && !m.stay) m.removed = true; } gone.push({ e, text: e.line[0].text }); }
    if (e.job === 'stay') { const x = e.line[0], m = near(x); if (!m) Object.assign(make(e.id, x.section, x.kind, x.text, [x]), { pinned: false, edited: false, stay: true }); else if (!m.ended) { m.stay = true; if (m.line !== x.text && !m.pinned) m.coreText = x.text; } else n.stay--; } // even if tidying worded it differently, keep the text they read
    if (e.job === 'part') { if (now[0]) Object.assign(now[0], { coreText: e.text, edited: true, pinned: !now[0].ended }); else again(e, e.text); // a line they corrected is one they want kept, so it always stays
      gone.push({ e, text: e.cut.replace(/^\(|\)$/g, '') }); }
    if (e.job === 'add') { if (now[0]) { now[0].pinned = !now[0].ended; delete now[0].coreText; } else again(e, e.line[0].text); }
    if (e.job === 'replace') { const m = make(e.id, e.section, 'shared', e.text, e.line); m.groupDays = [...new Set(e.line.map((x) => x.day))].sort(); if (e.quiet) m.hard = true; if (e.promise) Object.assign(m, { kind: 'promise', promise: 'pending', date: typeof e.promise === 'string' ? e.promise : null }); if (e.sources) m.sources = [...new Set([...m.sources, ...e.sources])]; for (const x of now) if (x) Object.assign(x, { dupOf: m.id, pinned: false }); gone.push({ e, text: e.text, instead: m }); }
  }
  const ver = keyOf(SAME); if (memo.sameVerdicts !== ver) Object.assign(memo, { sameVerdicts: ver, same: {} });
  const rows = mems.filter((m) => open(m) && !m.pinned && !m.edited && !m.stay && !m.removed && !m.dupOf), todo = gone.map((g) => ({ ...g, seen: (memo.same[g.e.id] ??= { viewed: [], right: [] }) })), fresh = rows.filter((m) => todo.some((g) => !g.seen.viewed.includes(keyOf(m.line))));
  if (todo.length && fresh.length) {
    const parts = []; for (let i = 0; i < fresh.length; i += 100) parts.push(fresh.slice(i, i + 100));
    await Promise.all(parts.map(async (part) => { const got = await ask(SAME, `[Removed]\n${todo.map((g, i) => `x${i + 1}: ${g.text}`).join('\n')}\n\n[Memory lines]\n${part.map((m) => `${m.id} ${m.day}: ${m.line}`).join('\n')}`, 'medium'), by = new Map(part.map((m) => [m.id, m])); for (const x of list(got.same)) { const g = todo[Number(String(x?.item).slice(1)) - 1]; if (g) for (const id of list(x.line)) if (by.has(id)) g.seen.right.push(keyOf(by.get(id).line)); } }));
    for (const g of todo) g.seen.viewed = [...new Set([...g.seen.viewed, ...fresh.map((m) => keyOf(m.line))])];
  }
  for (const m of rows) for (const g of todo) if (!m.removed && !m.dupOf && g.seen.right.includes(keyOf(m.line))) { n.sameTopic++; if (g.instead) m.dupOf = g.instead.id; else m.removed = true; }
  return n;
}
