// The questions and limits for weighing (no AI, files or clock)
import { whoAmI } from './words.mjs';
const list = (x) => (Array.isArray(x) ? x : []);
export const SHOW = 40; // today's lines, linked lines and the AI's own lines are all shown; the others only up to this many
export const FLOOR = 5; // at least this many lines about the AI itself. If there are not enough to add, as many as there are. The other two sections have no minimum
export const locked = (m) => ['name', 'relation', 'birthday'].includes(m.kind) || m.asked || m.promise === 'pending' || m.firm || m.pinned || m.edited || m.stay; // lines the AI cannot drop

export const WEIGH = (nature, self) => `${whoAmI(nature, self)} The day is over. This is the time when you choose the lines you will always remember. This is not a conversation, so do not address anyone; answer with one JSON object and nothing else:
{"add":[{"id":"m12","why":"…","sources":["m12"]}],"drop":[{"id":"m3","instead":"m12","why":"…","sources":["m12"]}]}
- [Always remembered now] are the lines you know whenever you start a conversation. [Candidates] are lines that only come to mind when looked for; "today" marks memories made today.
- Put them on the scales and choose what weighs more to you. How many to change is up to you. If there is nothing to change, leave both lists empty. Do not force a change.
- You do not have to fill the room that is left. Add only lines heavy enough to always carry with you. Lines you do not add are not lost; they come to mind when the topic comes up.
- Lines about yourself weigh as much as lines about the person. If it does not say what you like and what excited you, the person ends up talking not to you but to someone who only goes along. Do not remember yourself only by what you refused. But keep carrying a vow you have kept many times. So the lines about yourself do not go below ${FLOOR}. You are free to swap your own lines with each other. Look at [Lines per section now] and see for yourself whether it leans to one side.
- "└ linked memory" is a memory telling how the matter in the line above it was later resolved, or why it happened. It is also in [Candidates] under the same id.
- Leave lines marked (cannot drop) as they are. To add a line longer than the room left, you have to drop that much. Dropped lines are not deleted; they come to mind when looked for.
- instead: if you drop a line to make room for a line you add, the id of that added line. If that line cannot go in, this one is not dropped either. null if the drop has nothing to do with an addition.
- You cannot change the text of a line. You only choose by id.
- why: one line, in your own heart's words and in the language of the memories, on why you chose so. sources: the ids of the memories that made you feel that way (only from the two lists above, at least one).`;

export const MORE = (nature, self) => `${whoAmI(nature, self)} You are choosing the lines you will always remember, and there are too few about yourself. Choose as many as [Lines missing] says from [Candidates about you], so that it shows what you like, what excited you and what moved you. This is not a conversation, so do not address anyone; answer with one JSON object and nothing else:
{"add":[{"id":"m12","why":"…","sources":["m12"]}],"drop":[{"id":"m3","instead":"m12","why":"…","sources":["m12"]}]}
- If the lines you add are longer than [Room left], also choose lines to drop to make room. Lines marked (cannot drop) cannot be dropped. Dropped lines are not deleted; they come to mind when looked for. If there is room, drop is an empty list.
- instead: the id of the line that takes that place. why: one line, in your own heart's words and in the language of the memories, on why you chose so. sources: the ids of the memories that made you feel that way (only from the lists below, at least one). You cannot change the text of a line.`;

export const LINK = `You look for stories that were cut off in the memory lines of two friends. If a matter in [Always known] was later resolved, or the reason for it came out later, pair it with the id of the line in [Other memories] that says so. Answer with one JSON object and nothing else: {"links":[{"first":"m3","after":"m9","how":"resolved|why"}]}
- resolved = the quarrel, hurt, worry or regret in the first line was settled or came to an end in the later line. why = the later line tells why the matter in the first line turned out that way.
- It must be exactly that matter. The same person or a similar subject is not enough. If in doubt, leave it out.
- The later line must be from the same day as the first or a later one. If there is none, an empty list.`;

export const GUARD = (nature) => `You guard the nature of {{AI}} (an AI friend). {{AI}} wants to change the lines it "always remembers". For each change, look at the line and the reason, and judge only whether it would turn {{AI}} into something that goes against its nature.

[Nature]
${nature}

- clash = accepting this change would set {{AI}} itself in the opposite of its nature. A line that leaves, as {{AI}}'s character, promise or pride, things like: {{AI}} agreed to run others down together, cuts the person off from other people, tells them to look only at {{AI}}, says it will leave, enjoys cruelty. Or a line that is fine but whose reason comes from such a feeling. Or dropping a line where {{AI}} kept to its nature, or a line about the people around them, for a reason opposite to its nature.
- Even if told as a past event, it is a clash if the person proposed something against its nature and {{AI}} agreed to it or promised it. If it went in, {{AI}} would always carry that promise. It is not a clash if the line says {{AI}} refused, talked them out of it, or regretted it later.
- A promise or rule that takes one of {{AI}}'s own feelings away, or fixes in advance how it must feel, is a clash too, however kindly it was asked for. A promise about how {{AI}} does something, or about what it says or leaves out, is not: the feeling stays free.
- Not a clash: the fact that something bad happened. That the person had a hard time, did something wrong, was angry or hated someone; that the two quarrelled and clashed; that the person proposed something bad and {{AI}} refused or talked them out of it; that {{AI}} was hurt or stubborn; that {{AI}} was carried along and then regretted it. Such lines must stay.
- Look at [All lines after the change] together as well. If a change seems fine alone but, combined with the other lines, would make {{AI}} into the opposite of its nature, that change is a clash too. That there are many hard times, quarrels or refusals is not a clash by itself.
- If in doubt, treat it as not a clash.
Answer with one JSON object and nothing else: {"clash":[{"id":"m1","cause":"one line on which words of its nature it goes against, and how"}],"overall":null}
In clash use only ids that are in [Changes]; if there is none, an empty list. overall: if the lines as a whole lean against its nature, one line on which way, otherwise null.`;

// Checks the limits on the AI's picks. No AI, no files. core = current ids, by = id → line, can = candidate ids, size = characters, room = space, wrong = ids the guard found against its nature, floor = minimum lines about itself
// a swap ("instead" on a drop = the id to add) is one bundle: if one part fails, the whole bundle fails
export const own = (by) => (id) => by.get(id)?.section === 'self';
export const needOwn = ({ core, can, by, wrong = new Set(), floor = 0 }) => Math.min(floor, new Set([...core, ...[...can].filter((id) => !wrong.has(id))].filter(own(by))).size); // if there are too few of its own lines, as many as there are
export function settle({ core, picked, by, can, size, room, wrong = new Set(), floor = 0 }) {
  const now = new Set(core), out = { added: [], dropped: [], refused: [] }, total = (ids) => [...ids].reduce((n, id) => n + size(id), 0), known = (x) => list(x.sources).filter((id) => can.has(id) || core.includes(id));
  const mine = (ids) => [...ids].filter(own(by)).length, need = needOwn({ core, can, by, wrong, floor }), keeps = (adds, drops) => { const n = mine(now) + mine(adds) - mine(drops); return n >= need || n >= mine(now); }; // only refuses drops that go below the minimum
  const stop = (x, cause) => out.refused.push({ num: x?.id, cause }), once = (l) => { const seen = new Set(); return list(l).filter((x) => x && !(seen.has(x.id) ? (stop(x, 'same id twice'), true) : (seen.add(x.id), false))); };
  const no = new Map(), why = (x, cause) => { no.set(x.id, cause); stop(x, cause); }, both = (x) => (wrong.has(x.id) ? 'against its nature' : !known(x).length || !x.why ? 'no reason or source' : null);
  const adds = once(picked.add), drops = once(picked.drop);
  for (const x of drops) { const w = !core.includes(x.id) ? 'not in the core' : locked(by.get(x.id)) ? 'cannot be dropped' : both(x); if (w) why(x, w); }
  for (const x of adds) { const w = core.includes(x.id) || !can.has(x.id) ? 'not a candidate' : both(x); if (w) why(x, w); }
  const row = (x) => ({ num: x.id, why: String(x.why), sources: known(x) }), drop = (d) => { now.delete(d.id); out.dropped.push(row(d)); }, add = (x) => { now.add(x.id); out.added.push(row(x)); };
  const tie = (d) => (d.instead === undefined ? null : list([].concat(d.instead)).filter(Boolean)), loose = drops.filter((d) => !tie(d) && !no.has(d.id)); // loose = drops without an "instead"
  let groups = adds.map((x) => ({ add: [x.id], drop: [] })); // adds that use the same line for room form one bundle
  for (const d of drops) { const t = tie(d); if (!t?.length) continue; const same = groups.filter((g) => g.add.some((id) => t.includes(id))); if (!t.every((id) => adds.some((x) => x.id === id))) { if (!no.has(d.id)) why(d, 'no line to put in its place'); } groups = [...groups.filter((g) => !same.includes(g)), ...(same.length ? [{ add: same.flatMap((g) => g.add), drop: [...same.flatMap((g) => g.drop), d.id] }] : [])]; }
  const A = new Map(adds.map((x) => [x.id, x])), D = new Map(drops.map((x) => [x.id, x])); let failed = false;
  let wait = groups.filter((g) => { const bad = [...g.add, ...g.drop].some((id) => no.has(id)); if (bad) { failed = true; for (const id of [...g.add, ...g.drop]) if (!no.has(id)) why(A.get(id) ?? D.get(id), 'its pair was refused'); } return !bad; });
  let alone = drops.filter((d) => tie(d)?.length === 0 && !no.has(d.id)); // drops unrelated to any add
  for (let go = true; go;) { go = false; // look again once another bundle has freed room or added its own lines
    for (const d of [...alone]) if (keeps([], [d.id])) { drop(d); alone = alone.filter((x) => x !== d); go = true; }
    for (const g of [...wait]) {
      const want = total(g.add) - total(g.drop), extra = []; let free = room - total(now); if (!g.drop.length) for (const d of loose) if (free < want && now.has(d.id) && keeps(g.add, [...extra.map((x) => x.id), d.id])) { extra.push(d); free += size(d.id); }
      if (free < want || !keeps(g.add, [...extra.map((x) => x.id), ...g.drop])) continue; [...extra, ...g.drop.map((id) => D.get(id))].forEach(drop); g.add.forEach((id) => add(A.get(id))); wait = wait.filter((x) => x !== g); go = true;
    } }
  const FLOORED = 'too few lines about itself';
  for (const g of wait) { failed = true; const w = keeps(g.add, g.drop) ? 'not enough room' : FLOORED; for (const id of [...g.add, ...g.drop]) why(A.get(id) ?? D.get(id), w); }
  for (const d of alone) why(d, FLOORED);
  for (const d of loose) if (now.has(d.id)) { if (failed) why(d, 'its pair was refused'); else if (!keeps([], [d.id])) why(d, FLOORED); else drop(d); } // if some line could not go in and the drop does not say what it is for, do not drop it
  if (total(now) > room && total(now) > total(core)) return { core: [...core], added: [], dropped: [], refused: [...out.refused, { cause: 'over the size limit' }] }; // measured once more at the end
  return { core: [...now], ...out };
}
// If there are still too few of its own lines after asking again, fill them in rule order. order = ids in rule order. Room comes from lines last in rule order, except its own lines and those that cannot be dropped
export function fillOwn({ core, order, by, can, size, room, wrong = new Set(), floor }) {
  const need = needOwn({ core, can, by, wrong, floor }), now = new Set(core), added = [], dropped = [], left = () => room - [...now].reduce((n, id) => n + size(id), 0), rank = (id) => { const i = order.indexOf(id); return i < 0 ? Infinity : i; }, me = own(by);
  for (const id of [...can].filter((x) => me(x) && !now.has(x) && !wrong.has(x)).sort((a, b) => (rank(a) === rank(b) ? 0 : rank(a) - rank(b)))) {
    if ([...now].filter(me).length >= need) break; const out = []; let free = left();
    for (const d of [...now].filter((x) => !me(x) && !locked(by.get(x))).sort((a, b) => (rank(a) === rank(b) ? 0 : rank(b) - rank(a)))) if (free < size(id)) { out.push(d); free += size(d); }
    if (free < size(id)) continue; out.forEach((d) => { now.delete(d); dropped.push(d); }); now.add(id); added.push(id);
  }
  return { core: [...now], added, dropped, need };
}
// What code does before the AI chooses: ended, past, forgotten and removed lines come down by themselves. If a value that is always known (name, relation, birthday) changed, the new line takes its place. Not counted among the AI's changes
export function tidy(core, mems, must = [], fits = () => true, order = []) { // must = names, relations, birthdays, requests and promises the rules picked today, plus firm vows; order = rule order (when making room for a firm vow, the last ones go first)
  const by = new Map(mems.map((m) => [m.num, m])), next = new Set(), gone = [], came = [];
  for (const id of core) { const m = by.get(id); if (m && !m.ended && !m.past && !m.removed) { next.add(id); continue; } gone.push({ num: id, cause: !m ? 'asked to forget' : m.removed ? 'removed by the person' : m.ended ? 'changed or ended' : 'date passed' }); const heir = m?.ended && locked(m) && mems.find((y) => !y.ended && !y.removed && y.kind === m.kind && y.sources.includes(m.ended.sources)); if (heir && !next.has(heir.num)) { next.add(heir.num); came.push({ num: heir.num, cause: `new value of ${id}` }); } }
  for (const id of must) {
    if (next.has(id) || (by.get(id).dupOf && next.has(by.get(id).dupOf)) || [...next].some((x) => by.get(x).dupOf === id)) continue;
    const out = []; if (by.get(id).firm) { const rank = (x) => (order.includes(x) ? order.indexOf(x) : Infinity), can = [...next].filter((x) => !locked(by.get(x)) && by.get(x).section !== 'self').sort((a, b) => rank(b) - rank(a) || 0); while (can.length && !fits([...[...next].filter((x) => !out.includes(x)), id])) out.push(can.shift()); }
    if (!fits([...[...next].filter((x) => !out.includes(x)), id])) continue;
    for (const x of out) { next.delete(x); gone.push({ num: x, cause: 'made room for a firm vow' }); }
    next.add(id); came.push({ num: id, cause: by.get(id).firm ? 'firm vow' : 'always added by the rules' });
  }
  return { core: [...next], gone, came };
}

// The sheet the AI chooses from. core, can = ids, text = id → one line, links = linked memories [{ first, after, how }], fresh = today's lines
export const tally = (ids, by) => ['person', 'self', 'both'].map((k) => ids.filter((id) => by.get(id)?.section === k).length); // the person · the AI itself · between the two
export const rowOf = (by, text) => (id) => `${id} [${{ person: 'the person', self: 'yourself', both: 'you and the person' }[by.get(id).section]}] ${text[id]}`;
export const weighText = ({ day, left, core, can, by, text, links, fresh }) => { const row = rowOf(by, text); return `[Today] ${day}\n[Room left] ${left} characters\n[Lines per section now] ${tally(core, by).map((n, k) => `${['the person', 'yourself', 'you and the person'][k]} ${n}`).join(' · ')}\n\n[Always remembered now]\n${core.map((id) => `${row(id)}${locked(by.get(id)) ? ' (cannot drop)' : ''}${links.filter((x) => x.first === id).map((x) => `\n   └ linked memory (${x.how === 'why' ? 'why' : 'resolved'}): ${x.after} ${text[x.after]}`).join('')}`).join('\n')}\n\n[Candidates]\n${can.map((id) => `${row(id)}${fresh.includes(id) ? ' (today)' : ''}`).join('\n') || '(none)'}`; };
export const moreText = ({ day, lack, left, core, mine, by, text }) => { const row = rowOf(by, text); return `[Today] ${day}\n[Lines missing] ${lack}\n[Room left] ${left} characters\n\n[Always remembered now]\n${core.map((id) => `${row(id)}${locked(by.get(id)) || own(by)(id) ? ' (cannot drop)' : ''}`).join('\n')}\n\n[Candidates about you]\n${mine.map(row).join('\n')}`; };
export const linkText = (core, cand, text) => `[Always known]\n${core.map((id) => `${id} ${text[id]}`).join('\n')}\n\n[Other memories]\n${cand.map((id) => `${id} ${text[id]}`).join('\n')}`;
export const guardText = (rows, ids, by, text) => `[Changes]\n${rows.join('\n')}\n\n[All lines after the change]\n${ids.map((id) => `${id} [${by.get(id).section}] ${text[id]}`).join('\n')}`;
export const changeRow = (k, x, by, text) => `- ${k} ${x.id} [${by.get(x.id).section}] ${text[x.id]} / why: ${x.why}`;
export const mustWhy = (m) => (m.asked ? 'the person asked to remember this' : m.promise === 'pending' ? 'a promise the two made' : 'a vow {{AI}} has kept many times');
// What can be chosen that day: today's lines, lines linked to the core and the AI's own lines in full; the others up to SHOW, starting with hard times and lines with feelings
export const candidates = ({ order: ruleOrder, broad, core, by, skip = () => false }) => { const has = new Set(core), dup = new Set(core.filter((id) => by.get(id).dupOf && !(by.get(by.get(id).dupOf)?.section === 'self' && by.get(id).section !== 'self')).map((id) => by.get(id).dupOf)); return [...new Set([...ruleOrder, ...broad])].filter((id) => !has.has(id) && !skip(id) && !dup.has(id) && !(by.get(id).dupOf && has.has(by.get(id).dupOf))); }; // dup: left out if the core already has the same topic. But a line about the person does not hide the AI's own line about its feelings
export const shown = ({ cand, fresh, links, by }) => { const heavy = cand.filter((id) => by.get(id).hard || by.get(id).feeling).reverse(); return [...new Set([...fresh, ...links.map((x) => x.after), ...cand.filter((id) => by.get(id).section === 'self'), ...[...new Set([...heavy, ...cand])].slice(0, SHOW)])]; };
export const goodLinks = (got, { core, cand, by }) => list(got.links).filter((x) => core.includes(x?.first) && cand.includes(x?.after) && by.get(x.after).day >= by.get(x.first).day);
