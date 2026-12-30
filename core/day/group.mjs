// Compares the extracted lines: find lines that clash (kept as something to ask, not decided) → group lines on the same topic. Same rules for everyone. The AI answers with ids only and changes no text
import { around, CEIL, heavy, mix, parts } from './around.mjs';
const list = (x) => (Array.isArray(x) ? x : []);

export const FIXED = ['name', 'relation', 'birthday', 'home', 'workplace', 'jobTitle']; // always known. These kinds are grouped only with their own kind (so a name does not vanish under a workplace line)
export const GROUP = `You group memory lines of two friends that are about the same thing. You do not change any text. Answer with one JSON object: {"groups":[{"lead":"o1","line":["o1","m2"]}],"turning":["o3"]}
- One group = lines that record the same event more than once, or lines about the same hobby, the same thing they like or the same habit, or lines saying who the same person (or people) is. Lines from different days are grouped too.
- Do not group: lines whose names or birthdays differ, different events on a similar subject, different events with the same person in them. "Who that person is" and "what they did with that person" also stay apart. Even for the same event, keep a line apart if it is the only one that says what {{AI}} chose or whose side {{AI}} took.
- lead = the line that tells most completely what it is about when read alone. For a person, the one with the name. If the values differ, the later one. If both are complete, the one that also has the feeling at the time.
- A line belongs to one group only. List only groups of two or more.
- turning = the ids of events where things between the person and {{AI}} really changed. First meeting, parting or meeting again, deciding to stay together, a big quarrel and making up, a change in {{AI}}'s name or situation. Up to six, most important first. If several lines are the same event, only the lead. Something that was merely fun or nice is not one.`;
export const CHANGED = `\nIf the lines are split into [New lines] and [Old lines], add "changed":[{"old":"m3","new":"m90"}] to the JSON. changed = an [Old line] that is no longer true because of a [New line]. Only when both cannot be true now: a habit or activity given up, a taste, place, job or plan that changed. An addition, a passing mood, or an old line that records something that happened back then is not a change. If there is none, an empty list.`;
// memo = earlier groups { seen: [id], groups: [{ lead, line }], turning: [id] }. While memory fits under the ceiling, everything is read and grouped afresh. Above it, only new lines and their surroundings are asked about and joined to the earlier groups. Returns changed values [{ old, new }]
export async function group({ mems, ask, open, spoke, memo = null, ceil = CEIL }) { // only the lead line of a topic can reach the core, and it inherits the days the topic came up. The others stay in long-term memory
  const rows = mems.filter(open), by = new Map(rows.map((m) => [m.id, m])), done = new Set(); if (rows.length < 2) return [];
  const row = (m) => `${m.id} [${m.section}] ${m.day}: ${m.line}`; let got, changed = [];
  if (!memo || !heavy(rows, ceil)) got = await ask(GROUP, rows.map(row).join('\n'), 'medium');
  else {
    const old = new Set(memo.seen), was = list(memo.groups).map((x) => ({ lead: x.lead, line: x.line.filter((id) => by.has(id)) })).filter((x) => x.line.length > 1), under = new Set(was.flatMap((x) => (by.has(x.lead) ? x.line.filter((id) => id !== x.lead) : x.line.slice(1)))), found = new Set(rows.flatMap((m) => (old.has(m.id) ? [] : list(m.unseen)))), top = rows.filter((m) => old.has(m.id) && (!under.has(m.id) || found.has(m.id)));
    got = { groups: [], turning: [] }; for (const some of parts(rows.filter((m) => !old.has(m.id)), ceil / 2)) { if (!some.length) break; const near = around(top, { order: mix(some.map((x) => list(x.unseen).map((id) => by.get(id)).filter((m) => top.includes(m)))), query: some.map((m) => `${m.line} ${list(m.recall).join(' ')}`).join('\n'), ceil: ceil / 2 }), g = await ask(GROUP + CHANGED, `[New lines]\n${some.map(row).join('\n')}\n\n[Old lines]\n${near.map(row).join('\n') || '(none)'}`, 'medium'), a = new Set(some.map((m) => m.id)), b = new Set(near.map((m) => m.id)); got.groups.push(...list(g.groups)); got.turning.push(...list(g.turning).filter((id) => a.has(id))); changed.push(...list(g.changed).filter((x) => a.has(x?.new) && b.has(x?.old) && by.get(x.old).day <= by.get(x.new).day)); }
    const all = was.map((x) => ({ lead: x.line.includes(x.lead) ? x.lead : x.line[0], line: [...x.line] })); for (const x of got.groups) { const ids = new Set(list(x?.line).filter((id) => by.has(id))), hit = all.filter((y) => y.line.some((id) => ids.has(id))); if (ids.size < 2) continue; for (const y of hit) { y.line.forEach((id) => ids.add(id)); all.splice(all.indexOf(y), 1); } all.push({ lead: x.lead, line: [...ids] }); }
    got.groups = all; got.turning = [...new Set([...list(memo.turning).filter((id) => by.has(id)), ...got.turning])].slice(0, 6);
  }
  if (memo) { memo.seen = rows.map((m) => m.id); memo.groups = list(got.groups).filter((x) => list(x?.line).length > 1).map((x) => ({ lead: x.lead, line: list(x.line) })); memo.turning = list(got.turning); }
  for (const id of list(got.turning).slice(0, 6)) { const m = by.get(id); if (m && m.section !== 'person') m.turning = true; }
  for (const x of list(got.groups)) {
    const all = [...new Set(list(x?.line))].map((id) => by.get(id)).filter((m) => m && !done.has(m.id)), said = all.find((m) => m.id === x.lead); if (all.length < 2 || !said) continue;
    const mine = all.find((m) => m.pinned) ?? all.find((m) => m.edited) ?? all.find((m) => m.stay) ?? all.find((m) => m.stance), top = mine ?? (said.section === 'person' && said.kind === 'fact' ? all.find((m) => m.section !== 'person' && m.kind === 'shared') ?? said : said); // the lead is a line the person corrected, if there is one, otherwise one written as something the two went through
    const g = all.filter((m) => m === top || (!m.pinned && !((m.selfChose && !top.selfChose) || (m.stance && !top.stance) || ((m.promise === 'pending' || m.firm) && top.promise !== 'pending' && !top.firm)) && (m.kind === top.kind || (!FIXED.includes(m.kind) && !FIXED.includes(top.kind))))); if (g.length < 2) continue; // not grouped if the lead line lacks what the AI chose or stood by. Open promises and rules the two agreed on are not buried under a line about the past
    g.forEach((m) => done.add(m.id)); top.groupDays = [...new Set(g.flatMap(spoke))].sort(); for (const m of g) if (m !== top) { m.dupOf = top.id; if (m.firstMeet) top.firstMeet = true; if (m.turning) top.turning = true; if (m.asked) top.asked = true; }
    if (top.old) top.doors = [...new Set([...(top.doors ?? []), ...g.flatMap((m) => m.doors ?? []).filter((k) => k !== 1), ...(top.asked ? [2] : [])])];
  }
  return changed;
}

export const CLASH = `You look for lines that contradict each other in the memories about one person. Look only at names, what people are called, who the people and animals around them are, birthdays, where they work or study and their job title, and where they live.
Answer with one JSON object: {"clash":[{"id":["m1","o2"],"question":"…"}]}
- clash = two lines that cannot both be true, where the text alone does not tell which one is right now. The same person under different names, or a different age, relation or occupation.
- Not a clash: one line is only more detailed, they are about different people, or a line says that it changed later.
- question: one short, casual sentence to ask the person directly, in the language of the memories (반말 if it is Korean). No ids in it. If there is none, an empty list.`;
export async function clash({ mems, ask, live, more = '', view = (x) => x }) {
  const rows = view(mems.filter((m) => live(m) && !m.dupOf && FIXED.includes(m.kind))); if (rows.length < 2) return [];
  const got = await ask(CLASH + more, rows.map((m) => `${m.id} ${m.day}: ${m.line}`).join('\n'), 'medium'), by = new Map(rows.map((m) => [m.id, m])), out = [];
  for (const x of list(got.clash)) { const two = [...new Set(list(x?.id))].map((id) => by.get(id)).filter(Boolean); if (two.length < 2 || !x.question) continue; two.forEach((m) => (m.question = true)); out.push({ question: String(x.question).trim(), line: two }); }
  return out;
}
