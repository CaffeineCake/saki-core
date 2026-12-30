// Hands out one day of tidying step by step. The core never calls an AI: the connected chat answers each step. Touches no files and no clock
//   There is no separate step list. It runs the code from the start, stops at the first question without an answer, and hands that question out. Answers are stored and the run starts over → wherever it is cut off, the answers so far remain
//   Order: ① check (hold the earlier picks against its nature, then change the core) → ② rewrite (if a line was blocked) → ③ tidy the finished days → look over → join → weigh → store the picks and stop
//   A conversation cannot check its own picks: each one gets a ticket, and a ticket that picked or rewrote gets no check. Calling again without a ticket gets none either until GAP has passed
//   Without a nature text there is nothing to hold the picks against: they go in at once, in the same conversation
//   State only changes when a whole group of steps (①, ②, ③) is finished. If cut off before that, yesterday's core stays
// Choosing and refusing is done by the code in weigh.mjs. The AI answers with ids and reasons only; the rewrite step is the only one that takes new text
import { createHash } from 'node:crypto';
import { apply } from './edits.mjs';
import { picker, ROOM } from './pick.mjs';
import { firmUp, keep, KEPT } from './vows.mjs';
import { blank, judged, MIRROR, mirror, ONLY, REDO, rest, rewrite, start as wear1, TRUE, truth, wear } from './redo.mjs';
import { CHANGED, CLASH, clash as findClash, FIXED, GROUP, group } from './group.mjs';
import { around, CEIL, RECENT } from './around.mjs';
import { look, LOOK } from './look.mjs';
import { FORGET } from './forget.mjs';
import { join, JOIN } from './join.mjs';
import { bare, FLAG } from './words.mjs';
import { hits } from '../asked.mjs';
import { localTime, parseLocal } from '../parts/time.js';
import { cutDay, FIND, TIDY, tidier } from './tidy.mjs';
import { candidates, changeRow, fillOwn, FLOOR, goodLinks, GUARD, guardText, LINK, linkText, MORE, moreText, mustWhy, needOwn, own, settle, shown, tidy, WEIGH, weighText } from './weigh.mjs';

const list = (x) => (Array.isArray(x) ? x : []), DAY = 864e5, copy = (x) => structuredClone(x);
export const PARTS = 4; // batches of talk tidied in one conversation (one per ordinary day). If many days are waiting, the next conversation goes on
export const GAP = 10 * 6e4; // a check is handed out only this long after the picks, so the same conversation cannot get it by calling again without its ticket
export const FAILS = 3; // after this many unreadable answers to one step the conversation ends. The next one starts at that step
export const STATE_SHAPE = 3; // number of the saved shape. Raise it when a field changes its name or meaning, and add a step to UP in dayrun.mjs
export const keyOf = (s, i) => createHash('sha1').update(`${s}\0${i}`).digest('hex').slice(0, 12);
export const blankDay = () => ({ v: STATE_SHAPE, through: null, upto: null, longterm: null, looked: {}, grouped: null, clashed: [], joined: [], firmed: [], vowsKept: {}, edited: [], core: null, rewrites: blank(), line: {}, chosen: null, blocked: null, again: [], shown: '', doing: { answers: {}, ticket: [], question: null }, order: 0, ticket: null, closed: [], log: [], steps: [] });
const kinds = (nature, self) => new Map([[TIDY, 'tidy day'], [TIDY + FIND, 'tidy day'], [FORGET, 'forget linked'], [LOOK, 'look over'], [KEPT, 'vow kept'], [JOIN, 'join'], [LINK, 'link'], [WEIGH(nature, self), 'weigh'], [MORE(nature, self), 'weigh more'], [ONLY, 'reason check'], [MIRROR(nature, self), 'ask back'], [REDO(nature, self), 'rewrite'], [TRUE, 'source check'], [GUARD(nature), 'nature check']]);

const HEAD = { person: '[About the person]', self: '[About you]', both: '[Between you and the person]' };
export const blockOf = (rows) => (rows.length ? ['[Lasting memories. These are not the person\'s exact words, so do not quote them. Do not list them on your own; use one when the topic comes up. If one differs from what the person said themselves, what they said is right. Do not bring up a line marked (keep to yourself) before the person does]', ...Object.entries(HEAD).flatMap(([k, h]) => { const x = rows.filter((m) => m.section === k); return x.length ? [h, ...x.map((m) => `- ${m.text}`)] : []; })].join('\n') : '');

// o = { state, raws: all talk [{ rawId, at, speaker, text, forget }] (in time order), hidden: ids hidden by forget requests, now, nature, self, name: what the AI is called, parts: { R, F, dayOf, topic, TZ }, gap }
// returns { state, need: { key, job, system, input } } or { state, done: 'nothing' | 'next_chat' | 'pending' | 'more' }
export async function step(o) {
  const { raws, hidden, now, nature = '', self = '', name = 'Claude', also = [], gap = GAP, ceil = CEIL } = o, checked = nature.trim() !== '', named = (t) => t.replaceAll('{{ALSO}}', also.length ? ` (the older name${also.length > 1 ? 's' : ''} ${also.map((x) => `"${x}"`).join(' and ')} also mean${also.length > 1 ? '' : 's'} {{AI}})` : '').replaceAll('{{AI}}', name), { R, F, dayOf, topic, TZ } = o.parts, KIND = kinds(nature, self), rawOf = new Map(raws.map((r) => [r.rawId, r])), dayAt = (r) => dayOf(r.at, TZ), today = dayOf(now, TZ);
  const line = (r) => `${r.rawId} ${dayAt(r)} ${r.speaker === 'person' ? 'the person' : name}: ${r.text.replace(/\s+/g, ' ')}`;
  let state = copy({ ...blankDay(), ...o.state }), need = null; // fields missing from an older saved state start empty
  const ask = async (system, input) => {
    const key = keyOf(system, input), have = state.doing.answers[key]; if (have !== undefined) return copy(have);
    need ??= { key, job: KIND.get(system) ?? (system === GROUP || system === GROUP + CHANGED ? 'group' : system === CLASH ? 'clash check' : 'removed check'), system: named(system), input }; throw new Error('waiting for an answer');
  };
  // Removed or asked to forget in the meantime. A request made after the last tidied day already works here, before that day is tidied
  const lateOf = (s) => {
    const was = new Set(s.longterm?.hid), gone = new Set([...hidden].filter((id) => !was.has(id))), words = raws.filter((r) => r.speaker === 'person' && (!s.through || dayAt(r) > s.through)).flatMap((r) => topic(r)?.words ?? []), cut = new Set(s.edited.filter((e) => e.job === 'remove').flatMap((e) => [...e.line, ...list(e.under)]).map((x) => x.text));
    return (m, textMap = m.text ?? '') => cut.has(m.line) || m.sources.some((id) => gone.has(id) || !rawOf.has(id)) || hits(bare(`${m.line}\n${textMap}`), words);
  };
  const talkOf = (upto) => { const no = new Set([...hidden, ...list(state.longterm?.hid), ...list(state.longterm?.dropped)]); return (m) => raws.flatMap((r, n) => ((dayAt(r) === m.day || m.sources.includes(r.rawId)) && dayAt(r) <= upto && !no.has(r.rawId) ? [{ id: r.rawId, n, text: line(r) }] : [])); };
  const paint = (s) => { const gone = lateOf(s); s.shown = blockOf(list(s.core).map((id) => s.line[id]).filter((m) => m && !gone(m))); };
  const sizeIn = (lineMap) => (id) => lineMap[id].text.length + 3, textIn = (lineMap) => Object.fromEntries(Object.entries(lineMap).map(([id, m]) => [id, m.text])), mapIn = (lineMap) => new Map(Object.entries(lineMap)), sum = (ids, size) => ids.reduce((n, id) => n + size(id), 0);

  // ① Check: hold the earlier picks and the rewrites against its nature, then change the core after the code has checked the limits
  async function judge(s) {
    const p = s.chosen, gone = lateOf(s), lineMap = Object.fromEntries(Object.entries(s.line).filter(([, m]) => !gone(m))), by = mapIn(lineMap), again = p.again.filter((x) => by.has(x.num) && !x.sources.some((id) => !rawOf.has(id) || hidden.has(id))), size = sizeIn(lineMap), room = ROOM;
    for (const x of again) lineMap[x.num] = { ...lineMap[x.num], text: wear(lineMap[x.num].text, x.text) }; for (const x of again) by.set(x.num, lineMap[x.num]); const textMap = textIn(lineMap);
    const base = s.core.filter((id) => by.has(id)), must = p.must.filter((id) => by.has(id) && !base.includes(id)), known = (x) => by.has(x.id), fits = (ids) => sum(ids, size) <= room;
    const drops = [...p.picks.drop, ...again.flatMap((x) => x.drop)].filter((x, i, a) => known(x) && base.includes(x.id) && a.findIndex((y) => y.id === x.id) === i), adds = [...p.picks.add.filter(known), ...again.map((x) => ({ id: x.num, why: x.why, sources: [x.num] }))];
    const can = new Set([...p.candidates, ...again.map((x) => x.num)].filter((id) => by.has(id))), t = (bad) => tidy(base, [...by.values()], must.filter((id) => !bad.has(id)), fits, p.order), all = (bad) => { const t1 = t(bad); return [t1, settle({ core: t1.core, picked: { add: adds, drop: drops }, by, can, size, room, wrong: bad, floor: FLOOR })]; };
    const rows = [...must.map((id) => ['add', { id, why: p.why?.[id] ?? mustWhy(by.get(id)) }]), ...adds.map((x) => ['add', x]), ...drops.map((x) => ['drop', x])], wrong = new Map(); let overall = null;
    if (rows.length && checked) { const g = await ask(GUARD(nature), guardText(rows.map(([k, x]) => changeRow(k, x, by, textMap)), [...new Set([...all(new Set())[1].core, ...again.map((x) => x.num)])], by, textMap)); for (const x of list(g.clash)) if (rows.some(([, y]) => y.id === x?.id)) wrong.set(x.id, String(x.cause ?? '')); if (typeof g.overall === 'string') overall = g.overall; }
    const wrongs = again.length ? await truth({ rows: again, by, talk: talkOf(s.through), ask }) : new Map(), natureBlocked = [...wrong].map(([id, cause]) => ({ num: id, line: textMap[id], cause }));
    for (const x of again) { judged(x, wrongs.get(x.num), wrong.get(x.num)); if (x.failed) { wrong.set(x.num, x.failed); rest(s.rewrites, by.get(x.num)); lineMap[x.num] = s.line[x.num]; } else s.rewrites.text[x.num] = { original: by.get(x.num).line, text: x.text, sources: x.sources, why: x.why, day: p.day }; }
    const [t1, got] = all(new Set(wrong.keys())), before = s.core; s.core = got.core; s.line = { ...s.line, ...lineMap };
    s.blocked = [...must.filter((id) => p.why?.[id]).map((id) => ({ id })), ...p.picks.add].filter((x) => known(x) && wrong.has(x.id) && !again.some((y) => y.num === x.id)).flatMap((x) => { if (s.rewrites.text[x.id]) { rest(s.rewrites, by.get(x.id)); return []; } return [{ id: x.id, cause: wrong.get(x.id), drop: p.picks.drop.filter((d) => list([].concat(d.instead)).includes(x.id)).map((d) => ({ ...d, instead: x.id })) }]; }); if (!s.blocked.length) s.blocked = null; // a line that was rewritten once and is blocked again rests. Lines first picked by the rules can be rewritten too (requests, promises and firm vows are simply left out when blocked)
    s.log.push({ day: p.day, time: now, before: before, after: got.core, added: got.added.map((x) => ({ ...x, line: textMap[x.num] })), dropped: got.dropped.map((x) => ({ ...x, line: textMap[x.num] })), must: t1.came, autoDropped: t1.gone, refused: [...p.refused, ...got.refused], natureBlocked, overall, rewritten: again.map(({ drop: drops2, ...x }) => x), askedBack: p.askedBack, pickTicket: p.ticket, checkTicket: s.doing.ticket, vanished: Object.keys(s.line).filter((id) => gone(s.line[id])) }); s.log = s.log.slice(-60);
    s.chosen = null;
  }

  // ② Rewrite: once, looking at that day's talk. The next conversation checks it
  async function redoing(s) {
    const gone = lateOf(s), rows = s.blocked.filter((x) => s.line[x.id] && !gone(s.line[x.id])), by = mapIn(s.line), out = await rewrite({ rows, by, text: textIn(s.line), talk: talkOf(s.through), ask, nature, self });
    for (const x of out) if (x.failed) { rest(s.rewrites, by.get(x.num)); s.log.at(-1)?.rewritten.push(x); } else s.again.push({ ...x, drop: rows.find((y) => y.id === x.num).drop });
    s.blocked = null; if (s.again.length) s.againTickets = [...new Set([...list(s.againTickets), ...s.doing.ticket])];
  }

  // ③ Tidy the finished days → weigh. Returns whether there was anything to do
  async function daily(s) {
    const byDay = new Map(); for (const r of raws) { const d = dayAt(r); if (d < today && (s.upto ? r.at > s.upto : !s.through || d > s.through)) byDay.set(d, [...(byDay.get(d) ?? []), r]); }
    const days = []; let n = 0; for (const [d, rows] of byDay) { const parts = cutDay(rows); if (days.length && n + parts.length > PARTS) break; n += parts.length; days.push([d, parts]); }
    const hold = () => { s.chosen = { day: s.through, time: now, ticket: [...new Set([...s.doing.ticket, ...list(s.againTickets), s.ticket].filter(Boolean))], must: [], picks: { add: [], drop: [] }, candidates: [], order: [], refused: [], askedBack: [], again: s.again }; s.again = []; s.againTickets = []; };
    if (!days.length) { if (!s.again.length) return false; hold(); return true; } // no new day, only rewrites: leave just those for the next conversation
    const D = days.at(-1)[0], picked = new Set(days.map(([d]) => d)), at = Math.min(now, parseLocal(`${D} 00:05`, TZ) + DAY), first = !s.core;
    const have = (id) => rawOf.has(id), clean = (m) => { m.mentions = m.mentions.filter(have); if (!have(m.accepted)) m.accepted = null; return m; }, saved = s.longterm && { ...s.longterm, mems: s.longterm.mems.filter((m) => m.sources.every(have)).map(clean) }; // lines made from deleted talk go with it
    // above the ceiling, show a selection (around.mjs): always = open promises, firm vows, the current core; first = recent lines and people, names, home, workplace (the longest unmentioned drop out first); the rest = lines sharing words
    const last = (m) => [m.day, ...m.mentions.map((id) => rawOf.get(id)).filter(Boolean).map(dayAt)].sort().at(-1), newest = (rows) => rows.map((m) => [last(m), m]).sort((a, b) => b[0].localeCompare(a[0])).map(([, m]) => m), firm = new Set(s.firmed), onCore = new Set(s.core);
    const view = (rows, query, hid, when) => { const since = dayOf(when - RECENT * DAY, TZ); return around(rows, { ceil, query, must: (m) => m.promise === 'pending' || firm.has(m.id) || onCore.has(m.id) || m.sources.some((id) => hid.has(id)), order: newest(rows.filter((m) => FIXED.includes(m.kind) || last(m) >= since)) }); };
    const t = tidier({ view, ceil, R, topic, dayOf, TZ, raws, rawOf, ask, line, onPage: () => list(s.core), saved, skip: hidden }); for (const [, parts] of days) for (const rows of parts) await t.day(rows, true);
    s.through = D; s.upto = Math.max(...days.flatMap(([, parts]) => parts.flat().map((r) => r.at))); s.longterm = copy(t.state()); for (const m of s.longterm.mems) { delete m.recall; delete m.unseen; } const mems = copy(t.mems), hid = new Set(t.hid), gone = lateOf(s);
    const { days: _, passed, barred, spokenDays, doors, when, show, pick } = picker({ rawOf, dayOf, fade: F, tz: TZ, nowYear: at }), live = (m) => !m.ended && !passed(m, at);
    await look({ mems, ask, open: live, memo: s.looked });
    await apply({ edits: s.edited, mems, ask, open: (m) => live(m) && !barred(m), memo: s.looked, rawOf, hid, words: (when0) => [...t.asked].map((id) => rawOf.get(id)).filter((r) => r && r.at > when0).flatMap((r) => topic(r)?.words ?? []), FLAG });
    for (const m of mems) if (gone(m)) m.removed = true;
    const talk = new Map(); for (const r of raws) { const d = dayAt(r); if (picked.has(d) && !hid.has(r.rawId) && !hidden.has(r.rawId) && !t.dropped.has(r.rawId)) talk.set(d, [...(talk.get(d) ?? []), r]); }
    await keep({ mems, talk, ask, open: (m) => live(m) && !m.removed, line }); // ask only about newly finished days, and add to the kept days already stored
    for (const m of mems) if (m.vow && m.keptDays) { firmUp(m, [...list(s.vowsKept[m.id]), ...m.keptDays].filter((x) => x.day > m.day && x.sources.every((id) => have(id) && !hid.has(id)))); s.vowsKept[m.id] = m.keptDays.filter((x) => x.day > m.day); }
    s.clashed = (await findClash({ mems, ask, live: (m) => live(m) && !m.removed, view: (rows) => around(rows, { ceil, must: (m) => s.clashed.includes(m.id) || picked.has(m.day), order: newest(rows) }) })).flatMap((x) => x.line.map((m) => m.id));
    s.grouped ??= { seen: [], groups: [], turning: [] }; const changed = await group({ memo: s.grouped, ceil, mems, ask, open: (m) => live(m) && !m.question && !barred(m) && !m.removed && !m.dupOf, spoke: (m) => spokenDays(m) });
    for (const x of changed) { // a new line, written without seeing the old one, changed an old value: end the old line, just like "replaces" in the day's tidying. Only if the person said it themselves
      const [a, b] = [x.old, x.new].map((id) => mems.find((m) => m.id === id)), said = b.sources.find((id) => rawOf.get(id)?.speaker === 'person'); if (a.ended || a.edited || a.pinned || a.stay || (!said && a.section !== 'self')) continue;
      const ended = { sources: said ?? b.sources[0], day: b.day }; for (const m of [a, s.longterm.mems.find((m) => m.id === a.id)]) m.ended = ended; for (const m of [b, s.longterm.mems.find((m) => m.id === b.id)]) { m.mentions = [...new Set([...a.mentions, ...m.mentions])]; m.oldDays = [...a.oldDays, ...m.oldDays]; } delete a.dupOf; for (const m of mems) if (m.dupOf === a.id) m.dupOf = b.id; if (b.dupOf === b.id) delete b.dupOf;
    }
    const order0 = [], rule = pick(mems, at, ROOM, order0).map((m) => m.id), order = order0.map((m) => m.id), broad = mems.filter((m) => live(m) && !barred(m) && !m.removed && !m.dupOf && !m.question).map((m) => m.id);
    // put the rewrites onto their lines, and take a line down entirely if the talk behind its rewrite is gone
    for (const m of mems) Object.assign(m, { num: m.id, mentionedIn: m.mentions, past: passed(m, at) }); const by = new Map(mems.map((m) => [m.id, m])), text0 = Object.fromEntries(mems.map((m) => [m.id, show(m).slice(2)])), faded = wear1({ mark: s.rewrites, by, text: text0, hidden: new Set([...hid, ...t.dropped, ...hidden]) });
    for (const [id, x] of Object.entries(s.rewrites.text)) Object.assign(by.get(id), { coreText: x.text, rewritten: true });
    const resting = new Set([...Object.keys(s.rewrites.resting), ...s.again.map((x) => x.num)]), core0 = (first ? rule : s.core).filter((id) => !faded.includes(id)), inPage = core0.map((id) => by.get(id)).filter((m) => m && live(m) && !m.removed), size0 = (m) => show(m).length + 1; for (const m of mems) if (s.rewrites.resting[m.id]) m.resting = true;
    await join({ view: (rows) => around(rows, { ceil: ceil / 2, must: (m) => s.joined.includes(m.id) || picked.has(m.day), order: newest(rows), query: inPage.map((m) => m.line).join('\n') }), core: inPage, left: ROOM - inPage.reduce((k, m) => k + size0(m), 0), mems, ask, open: (m) => live(m) && !barred(m) && !m.removed && !m.dupOf && !m.question && !resting.has(m.id), sources: (m) => m.sources.filter((id) => !hid.has(id)).map((id) => line(rawOf.get(id))), when });
    const textMap = Object.fromEntries(mems.map((m) => [m.id, show(m).slice(2)])), size = (id) => textMap[id].length + 3, fits = (ids) => sum(ids, size) <= ROOM, was = new Set(core0), sure = (m) => ['name', 'relation', 'birthday'].includes(m.kind) && !m.asked && m.promise !== 'pending' && !m.firm;
    const heirs = [...new Set([...rule, ...broad.filter((id) => by.get(id).firm)])].filter((id) => !was.has(id) && (sure(by.get(id)) || by.get(id).asked || by.get(id).promise === 'pending' || by.get(id).firm)), names = heirs.filter((id) => sure(by.get(id)));
    const t0 = tidy(core0, mems, heirs, fits, order), c0 = first ? { core: t0.core.filter((id) => sure(by.get(id)) || by.get(id).section === 'person'), gone: [], came: [] } : tidy(core0, mems, names, fits, order); // t0 = the core used for weighing, c0 = what changes at once without a check (names, relations and birthdays go in; ended, removed and forgotten lines come out)
    const cand = candidates({ order, broad, core: t0.core, by, skip: (id) => resting.has(id) || faded.includes(id) }), fresh = cand.filter((id) => picked.has(by.get(id).day) || by.get(id).mentions.some((r) => picked.has(dayAt(rawOf.get(r)))));
    const links = cand.length && t0.core.length ? goodLinks(await ask(LINK, linkText(t0.core, around(cand.map((id) => by.get(id)), { ceil: ceil / 2, must: (m) => s.joined.includes(m.id) || fresh.includes(m.id), order: newest(cand.map((id) => by.get(id))), query: t0.core.map((id) => by.get(id).line).join('\n') }).map((m) => m.id), textMap)), { core: t0.core, cand, by }) : [];
    const can0 = shown({ cand, fresh, links, by }).map((id) => by.get(id)), half = newest(can0), byRule = new Map(order.map((id, i) => [id, i])), rank = [...can0].sort((a, b) => (byRule.get(a.id) ?? 1e9) - (byRule.get(b.id) ?? 1e9)), can = around(can0, { ceil: ceil / 2, must: (m) => fresh.includes(m.id) || links.some((x) => x.after === m.id), order: rank.flatMap((m, i) => [m, half[i]]) }).map((m) => m.id); // if there are many, alternate between rule order and most recent
    s.joined = [...new Set([...links.map((x) => x.after), ...mems.filter((m) => m.follow).map((m) => m.follow)])]; s.firmed = mems.filter((m) => m.firm).map((m) => m.id);
    const refused = [], askedBack = [], off = new Set(), picks = { add: [], drop: [] }, weigh = async (part) => { // ask back about the picks and check the limits (its nature is left to the next conversation). Refused ones drop out here
      const adds = [...new Map(list(part.picked.add).filter((x) => x && part.can.has(x.id) && !part.core.includes(x.id)).reverse().map((x) => [x.id, x])).values()], back = await mirror({ rows: adds.filter((x) => own(by)(x.id) && x.why), text: textMap, ask, nature, self }); askedBack.push(...back.log); back.declined.forEach((id) => off.add(id)); for (const x of adds) if (back.changed.has(x.id)) x.why = back.changed.get(x.id);
      const got = settle({ ...part, wrong: off }); refused.push(...got.refused.map((x) => (off.has(x.num) ? { ...x, cause: 'said it does not like it itself' } : x))); const mine = (k, done) => list(part.picked[k]).filter((x, i, a) => x && done.some((y) => y.num === x.id) && a.findIndex((y) => y?.id === x.id) === i).map((x) => ({ id: x.id, why: String(x.why), sources: list(x.sources).map(String), ...(k === 'drop' ? { instead: x.instead ?? null } : {}) })); picks.add.push(...mine('add', got.added)); picks.drop.push(...mine('drop', got.dropped)); return got;
    };
    const lines = { core: t0.core, by, can: new Set(can), size, room: ROOM, floor: FLOOR }, chose = await ask(WEIGH(nature, self), weighText({ day: D, left: ROOM - sum(t0.core, size), core: t0.core, can, by, text: textMap, links, fresh })), got = await weigh({ ...lines, picked: chose }), mineIn = (ids) => ids.filter(own(by)).length; let core = got.core;
    if (mineIn(core) < needOwn({ ...lines, core, wrong: off })) {
      const left = can.filter((id) => own(by)(id) && !core.includes(id) && !off.has(id)), base = { ...lines, core, can: new Set(left) }, again = await ask(MORE(nature, self), moreText({ day: D, lack: needOwn({ ...lines, core, wrong: off }) - mineIn(core), left: ROOM - sum(core, size), core, mine: left, by, text: textMap })); core = (await weigh({ ...base, picked: again })).core;
      const f = fillOwn({ ...base, core, order: order, wrong: off }), why = 'filled: too few lines about itself'; picks.add.push(...f.added.map((id) => ({ id, why, sources: [id] }))); picks.drop.push(...f.dropped.map((id) => ({ id, why, sources: [...core], instead: f.added[0] }))); core = f.core;
    }
    s.core = c0.core; const musts = t0.core.filter((id) => !c0.core.includes(id)), keepIds = new Set([...c0.core, ...t0.core, ...can, ...s.again.map((x) => x.num)]);
    s.line = Object.fromEntries(mems.filter((m) => keepIds.has(m.id)).map((m) => [m.id, { num: m.id, about: m.about, section: m.section, kind: m.kind, day: m.day, line: m.line, sources: m.sources, mentionedIn: m.mentions, text: textMap[m.id], ...Object.fromEntries(['asked', 'promise', 'firm', 'pinned', 'edited', 'stay', 'dupOf', 'removed', 'past', 'ended'].filter((k) => m[k]).map((k) => [k, m[k]])) }]));
    hold(); Object.assign(s.chosen, { must: musts, picks, candidates: can, order, refused, askedBack, why: Object.fromEntries(musts.filter((id) => !by.get(id).asked && by.get(id).promise !== 'pending' && !by.get(id).firm).map((id) => [id, 'first pick by the rules'])) });
    s.log.push({ day: D, time: now, direct: { added: c0.came, dropped: [...faded.map((num) => ({ num, cause: 'the talk behind the rewrite is hidden' })), ...c0.gone] }, candidates: can.length, tidiedDays: [...picked] }); return true;
  }

  const end = (done) => { paint(state); state.doing.question = null; return { state, done }; };
  for (;;) {
    const p = state.chosen; if (checked) { if (p?.ticket.includes(state.ticket)) return end('next_chat'); if (p && now - p.time < gap) return end('pending'); }
    else if (!p && state.ticket && state.passed === state.ticket) return end(raws.some((r) => r.at > (state.upto ?? 0) && dayAt(r) < today) ? 'more' : 'nothing'); // one pass per conversation
    const work = copy(state); let any = true;
    try { if (p) await judge(work); else if (state.blocked) await redoing(work); else any = await daily(work); }
    catch (e) { if (!need) throw e; paint(state); state.doing.question = { ...(state.doing.question?.key === need.key ? state.doing.question : { fails: 0 }), key: need.key, job: need.job, sentChars: need.system.length + need.input.length, time: now }; return { state, need }; }
    if (!any) return end('nothing'); if (!checked && work.chosen) work.passed = work.ticket;
    work.doing = { answers: {}, ticket: [], question: null }; state = work;
  }
}

// A new conversation starts: it gets a new ticket and goes on with any step the last one left open (whose ticket stops working)
export const take = (state) => { const s = copy(state ?? blankDay()); s.order++; s.ticket = `t${s.order}`; return s; };
// Stores one answer. Returns { state, how: 'ok' | 'again' | 'already' | 'skipped' | 'gave_up' }
export function put(state, batch, text, now) {
  const s = copy(state ?? blankDay()), [turn, key] = String(batch).split('.'), q = s.doing.question;
  if (!turn || turn !== s.ticket) return { state: s, how: 'skipped' };
  if (!q || q.key !== key) return { state: s, how: s.closed.includes(key) ? 'already' : 'skipped' };
  let v = null; try { const t = String(text); v = JSON.parse(t.slice(t.indexOf('{'), t.lastIndexOf('}') + 1)); } catch { v = null; }
  if (!v || typeof v !== 'object' || Array.isArray(v)) { q.fails++; const stop = q.fails >= FAILS; if (stop) { q.fails = 0; s.ticket = null; } return { state: s, how: stop ? 'gave_up' : 'again' }; }
  s.doing.answers[key] = v; if (!s.doing.ticket.includes(turn)) s.doing.ticket.push(turn); s.closed = [...s.closed, key].slice(-5); s.steps = [...s.steps, { ticket: turn, job: q.job, time: now, seconds: Math.round((now - q.time) / 1000), sentChars: q.sentChars, gotChars: String(text).length }].slice(-400); s.doing.question = null;
  return { state: s, how: 'ok' };
}
// The person removes a line: it disappears at once, and the same topic does not come back as another line (edits.mjs)
export function drop(state, id, now) {
  const s = copy(state ?? blankDay()), m = s.line[id]; if (!m) return null;
  const row = (x) => ({ text: x.line, section: x.section, kind: x.kind, day: x.day, sources: x.sources }); s.edited.push({ id: `g${keyOf('remove', m.line).slice(0, 8)}`, job: 'remove', line: [row(m)], under: Object.values(s.line).filter((x) => x.dupOf === id).map(row), who: 'the person', when: new Date(now).toISOString() }); return s;
}
