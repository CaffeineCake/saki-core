// The one door into the core. The caller keeps the talk; the core files it, searches it and hands out the daily tidying
//   In one process:  run(dir, q) for lines, search, tidy · day(dir, q) for the daily tidying
//   As a program:    one JSON on stdin → one JSON on stdout, folder = SAKI_CORE_DIR. No model calls, no network
//   {op:'lines', talk:'app|code|older|mine', lines:[{ref,text,at,by,forget,again,undo,said,part}]}   store lines (the same ref only once; by = who said it, may be left out)
//   {op:'search', add:[{ref,text,at}], mine, question, words, exact}         store new lines and search
//   {op:'tidy', add, mine, action:'take'|'put', batch, answer}               store new lines, then hand out a batch for cards / take its answer
//   {op:'day', add, mine, action, …}                                         store new lines, then one step of the daily tidying (dayrun.mjs)
//   every answer has pending = lines without a card, and notes = sentences for the person when a file had to be moved aside
//   tz and name may be given with every call (options.mjs)
// A line with forget: ['○○'] hides earlier lines with ○○ in them, and itself, with the core's own forgetting. again: ['○○'] brings them back, undo: ref takes back one request as a whole (asked.mjs). The wording of a request, saved a second time, is only hidden: part: true on that line, or said: ref on the request if that line came first
import { join } from 'node:path';
import { appendInbox, drawersOf, intake, load, readSources, save, writeSources } from './store.mjs';
import { withLock } from './files.mjs';
import { hits, standing } from './asked.mjs';
import { answers } from './replies.mjs';
import { configure, options } from './options.mjs';
export { hits, standing } from './asked.mjs';
import { gateOf, searchText } from './search.mjs';
import * as R from './parts/eventcode.js';
import * as F from './parts/fade.js';
import * as M from './parts/memsteps.js';
import { dayOf } from './parts/when.js';

const LIVE = 'main', OLD = 'older', MINE = 'mine'; // mine = what the AI itself said (kept apart, never used as facts about the person) · older = lines brought in from somewhere else
const DRAWER = { app: LIVE, code: LIVE, older: OLD, mine: MINE };
// These lines have no memory cards (tidying) yet, so the core leaves out lines matching a single word → add only the missed lines by word. Rarer words first, then newer lines
const dayAt = (t) => dayOf(t, options.tz);
function more(store, now, words, seen) {
  const ws = [...new Set((Array.isArray(words) ? words : []).flatMap((w) => String(w).toLowerCase().split(/\s+/)).filter((w) => [...w].length >= 2))].slice(0, 20);
  const rows = F.readView(store, now, { tz: options.tz }).raws.filter((r) => !r.deleted && !r.dropped).map((r) => ({ r, hit: ws.filter((w) => r.text.toLowerCase().replace(/\s+/g, '').includes(w)) })).filter((x) => x.hit.length);
  const df = new Map(ws.map((w) => [w, rows.filter((x) => x.hit.includes(w)).length]));
  const score = (x) => x.hit.reduce((n, w) => n + 2 + Math.log(1 + store.raws.length / df.get(w)), 0);
  return rows.filter((x) => !new RegExp(`\\b${x.r.rawId}\\b`).test(seen)).sort((a, b) => score(b) - score(a) || b.r.at - a.r.at).slice(0, 25).sort((a, b) => a.r.at - b.r.at)
    .map((x) => `- user (${dayAt(x.r.at)}): "${x.r.text.replace(/\s+/g, ' ').slice(0, 260)}"`);
}

const AROUND = '[Said right before and after the lines found]';
const own = (t) => [...new Set(t.replace(/\[Said right before and after the lines found\][\s\S]*?(?=\n\n\[|$)/, '').split('\n').filter((l) => /^- user \(/.test(l)).map((l) => l.replace(/^- user \((\d{4}-\d\d-\d\d)[^)]*\)/, '- you ($1)')))].join('\n').slice(0, 2000);
function ready(dir, notes) {
  const s = readSources(dir, notes), have = new Set((s?.talks ?? []).map((t) => t.talk)), miss = Object.entries(DRAWER).filter(([talk]) => !have.has(talk)); // a drawer added in a later version is added to existing folders too
  if (miss.length) writeSources(dir, { v: 1, talks: [...(s?.talks ?? []), ...miss.map(([talk, drawer]) => ({ talk, drawer }))] });
}
const put = (dir, talk, lines) => appendInbox(dir, talk, (Array.isArray(lines) ? lines : []).filter((l) => l && typeof l.text === 'string' && l.text.trim() && l.ref != null).map((l) => ({ ref: String(l.ref), text: l.text.slice(0, 8000), at: Number(l.at), ...(typeof l.by === 'string' ? { by: l.by } : {}), ...Object.fromEntries(['forget', 'again'].filter((k) => Array.isArray(l[k])).map((k) => [k, l[k].filter((w) => typeof w === 'string' && w.trim())])), ...Object.fromEntries(['undo', 'said'].filter((k) => l[k] != null).map((k) => [k, `${talk}#${l[k]}`])), ...(l.part ? { part: true } : {}) }))); // the core drops a second line with the same ref on intake
function open(dir, d, notes) {
  const before = load(dir, d, notes);
  const known = new Set(before.store.raws.map((r) => r.rawId));
  let { data } = intake(dir, before, d);
  return { before, data, fresh: data.store.raws.filter((r) => !known.has(r.rawId)) };
}

// Checks a tidy answer: drops lines with a name (who, to whom, name, relation) that is not in the batch. If the answer cannot be read it is passed on, and the core handles it as "again"
const NOT_NAME = new Set(['user', 'assistant', 'you', 'i', 'me', '사용자', '나', '너']);
export function dropUnseenNames(answer, lines) {
  const a = String(answer ?? ''), i = a.indexOf('['), j = a.lastIndexOf(']');
  let list; try { list = i >= 0 && j > i ? JSON.parse(a.slice(i, j + 1)) : null; } catch { list = null; }
  if (!Array.isArray(list)) return { answer: a, dropped: 0 };
  const flat = lines.map((t) => String(t).replace(/\s+/g, '')).join('\n');
  const seen = (v) => typeof v !== 'string' || !v.trim() || NOT_NAME.has(v.trim().toLowerCase()) || flat.includes(v.replace(/\s+/g, ''));
  const keep = list.filter((o) => !o || typeof o !== 'object' || (typeof o.about === 'string'
    ? (!/^(?:name|rel)$/i.test(o.about.trim()) || seen(o.v)) && seen(o.rel)
    : seen(o.a) && seen(o.t)));
  return { answer: JSON.stringify(keep), dropped: list.length - keep.length };
}
function tidy(b, q, now) {
  let store = b.data.store;
  if (q.action === 'take') {
    const t = M.takeBatch(store, { now, tz: options.tz, by: 'claude' });
    if (t.store.tidyBook !== store.tidyBook) b.data = { ...b.data, store: { ...t.store, raws: store.raws, records: store.records } };
    if (t.taken) return { batch: t.taken.batch.id, lines: t.taken.batch.ids.length, instruction: t.taken.prompt.ins, input: t.taken.prompt.input };
    return t.busy ? { busy: true } : { empty: true };
  }
  if (q.action === 'put') {
    const id = String(q.batch ?? ''), open = (store.tidyBook?.open ?? []).find((x) => x.id === id);
    const pos = new Map(store.raws.map((r) => [r.rawId, r.text]));
    const f = open ? dropUnseenNames(q.answer, [...open.ctx, ...open.ids].map((x) => pos.get(x) ?? '')) : { answer: String(q.answer ?? ''), dropped: 0 };
    const p = M.putBatch(store, id, f.answer, M.emptyStoreStats(), now);
    if (p.store !== store) b.data = { ...b.data, store: p.store };
    return { status: p.status, dropped: f.dropped };
  }
  throw new Error('action must be take or put');
}

export function run(dir, q, now = Date.now()) {
  configure(q); const notes = [];
  return withLock(dir, () => {
    ready(dir, notes);
    if (q.op === 'lines') { if (!Object.hasOwn(DRAWER, q.talk)) throw new Error('unknown source'); put(dir, q.talk, q.lines); }
    else if (q.op === 'search' || q.op === 'tidy' || q.op === 'day') { put(dir, 'app', q.add); put(dir, 'mine', q.mine); }
    else throw new Error('unknown op');
    const boxes = new Map(drawersOf(dir).map((d) => [d, open(dir, d, notes)]));
    // forget requests: only in newly arrived lines (a topic brought up again after being hidden is left alone)
    const liveOf = () => boxes.get(LIVE).data.store.raws, idOf = new Map(liveOf().map((r) => [r.ref, r.rawId])), stand = standing(liveOf().map((r) => ({ id: r.rawId, forget: r.forget, again: r.again, ...(r.undo ? { undo: idOf.get(r.undo) ?? '' } : {}) }))), isNew = new Set(boxes.get(LIVE).fresh.map((r) => r.rawId)), NOTHING = { words: [] };
    const num = (r) => Number(/^(?:app#|[^#]+#m)(\d+)$/.exec(String(r.ref ?? ''))?.[1] ?? NaN), list = (d) => (boxes.get(d)?.data.store.raws ?? []).map((r) => ({ id: r.rawId, n: num(r), at: r.at, more: r.text.length > 3000 })); let made = null; const pairs = () => (made ??= answers(list(LIVE), list(MINE))); // which line each reply answers
    const isAsk = (r) => stand.of.has(r.rawId) || r.part || liveOf().some((x) => x.said && x.said === r.ref);
    const hide = (ask, { words }) => {
      const gone = new Set([ask.at]), lines = new Set(); // seconds and lines that are put away: a reply without a line number goes by the second, the others by the line they answer
      for (const [d, b] of boxes) {
        const mine = b.data.store.raws, at = d === LIVE ? mine.findIndex((r) => r.rawId === ask.rawId) : mine.length; // also looks at line order, so a later line written in the same second is not hidden
        const ids = mine.filter((r, i) => d === LIVE && (r.rawId === ask.rawId || (ask.said && r.ref === ask.said)) || ((r.at < ask.at || (r.at === ask.at && i < at)) && hits(r.text, words)) || (d === MINE && (Number.isFinite(num(r)) ? pairs().get(r.rawId)?.near.some((id) => lines.has(id)) : gone.has(r.at)))).map((r) => r.rawId);
        if (d === LIVE) mine.filter((r) => ids.includes(r.rawId)).forEach((r) => { gone.add(r.at); if (!isAsk(r)) lines.add(r.rawId); });
        if (ids.length) b.data = { ...b.data, store: R.forget(b.data.store, { id: `f${ask.at}-${ask.rawId}`, raws: ids, mode: 'hide', at: now }) };
      }
    };
    // "remember it again" among the new lines: requests it took back are lifted, wholly or for the words it named. The request line itself stays hidden
    if (boxes.get(LIVE).fresh.some((r) => stand.back.has(r.rawId))) for (const ask of liveOf().filter((r) => stand.of.has(r.rawId) && !isNew.has(r.rawId))) {
      const now1 = stand.of.get(ask.rawId), was = ask.forget; if (now1 && now1.words.length === was.length) continue; const id = `f${ask.at}-${ask.rawId}`;
      for (const [, b] of boxes) { let store = b.data.store; for (const h of store.hidden ?? []) if (h.id === id || String(h.id).startsWith(`${id}-`)) store = R.unhide(store, h.id); if (store !== b.data.store) b.data = { ...b.data, store }; }
      hide(ask, now1 ?? NOTHING);
    }
    for (const ask of boxes.get(LIVE).fresh.filter((r) => stand.of.has(r.rawId))) hide(ask, stand.of.get(ask.rawId) ?? NOTHING);
    for (const r of boxes.get(LIVE).fresh.filter((x) => x.part && !stand.of.has(x.rawId))) hide(r, NOTHING);
    // lines arriving late in another drawer are also run once against earlier forget requests, except those applied above
    const asks = liveOf().filter((r) => !isNew.has(r.rawId) && stand.of.get(r.rawId));
    for (const [d, b] of boxes) {
      if (d === LIVE || !b.fresh.length) continue;
      for (const ask of asks) {
        const { words } = stand.of.get(ask.rawId);
        const ids = b.fresh.filter((r) => r.at < ask.at && hits(r.text, words)).map((r) => r.rawId);
        if (ids.length) b.data = { ...b.data, store: R.forget(b.data.store, { id: `f${ask.at}-${ask.rawId}-${now}`, raws: ids, mode: 'hide', at: now }) };
      }
    }
    const tidied = q.op === 'tidy' ? tidy(boxes.get(LIVE), q, now) : null;
    for (const [d, b] of boxes) if (b.data !== b.before) save(dir, b.data, d);
    const count = Object.fromEntries([...boxes].map(([d, b]) => [d, b.data.store.raws.length]));
    const pending = boxes.get(LIVE).data.store.pending.length;
    if (q.op === 'lines') return { ok: true, notes, count, pending };
    if (q.op === 'tidy') return { ok: true, notes, count, pending, tidy: tidied };
    if (q.op === 'day') return { ok: true, notes, count, pending, boxes: [['live', boxes.get(LIVE).data.store], ['mine', boxes.get(MINE)?.data.store]].filter(([, x]) => x), stand: stand.of };
    const question = String(q.question ?? '').slice(0, 500).trim();
    if (!question) throw new Error('question is empty');
    const gate = gateOf({ words: q.words, exact: q.exact });
    // What the AI answered to a line that is found is shown too, even without the word, and what answered a line that was put away is not (replies.mjs)
    const to = pairs(), live = new Map(liveOf().map((r) => [r.rawId, r])), away = new Set((boxes.get(LIVE).data.store.hidden ?? []).flatMap((h) => h.raws).filter((id) => live.has(id) && !isAsk(live.get(id)))); // the requests themselves are hidden as well, but what follows them is not about it
    const clean = (store) => ({ ...store, raws: store.raws.filter((r) => !to.get(r.rawId)?.near.some((id) => away.has(id))) }), found = new Map(), ws = (Array.isArray(q.words) ? q.words : []).map((w) => String(w).toLowerCase().replace(/\s+/g, '')).filter((w) => w.length > 1);
    const pair = (store, had) => { let room = 900; // the replies to the lines with the most words first, then the newest
      const rows = F.readView(store, now, { tz: options.tz }).raws.filter((r) => !r.deleted && !r.dropped).map((r) => ({ r, q: (to.get(r.rawId)?.to ?? []).filter((id) => found.has(id)) })).filter((x) => x.q.length).map((x) => ({ at: live.get(x.q.at(-1)).at, by: x.r.at, hit: Math.max(...x.q.map((id) => found.get(id))), text: x.r.text.replace(/\s+/g, ' ').slice(0, 260) })).filter((x) => !had.includes(x.text));
      return rows.sort((a, b) => b.hit - a.hit || b.by - a.by).filter((x) => (room -= x.text.length + 22) >= 0).sort((a, b) => a.by - b.by).map((x) => `- user (${dayAt(x.at)}): "${x.text}"`).join('\n'); };
    const said = (store) => { const s = clean(store), had = look(s); return own(`${pair(s, had)}\n${had}`); };
    const look = (store, live) => { // pending (recent untidied lines) is already on the memory page, so only lines matching a word appear here
      const t = searchText({ ...store, pending: [] }, question, now, gate).replace(/\[Raw conversation of the days[\s\S]*?(?=\n\n\[|$)/, '').replace(/\[Records that answer the question\]\n\(no record card[^\n]*\)\n?/, '').trim();
      const core = /^- |^r\d+ /m.test(t) ? (t.length > 3000 ? t.slice(0, t.lastIndexOf('\n', 3000)) : t) : '';
      const add = more(store, now, q.words, core);
      const all = F.readView(store, now, { tz: options.tz }).raws.filter((r) => !r.deleted && !r.dropped), near = new Set(); // one line before and after each match (same day only)
      const shown = (r) => core.includes(r.text.slice(0, 60)) || add.some((l) => l.includes(r.text.replace(/\s+/g, ' ').slice(0, 60)));
      all.forEach((r, i) => { if (live && shown(r)) found.set(r.rawId, ws.filter((w) => r.text.toLowerCase().replace(/\s+/g, '').includes(w)).length); if (shown(r)) for (const k of [i - 1, i + 1]) if (all[k] && dayAt(all[k].at) === dayAt(r.at) && !shown(all[k])) near.add(k); });
      const next = [...near].sort((a, b) => a - b).slice(-30).map((k) => `- (${dayAt(all[k].at)}) ${all[k].text.replace(/\s+/g, ' ').slice(0, 120)}`);
      return [core, next.length ? `${AROUND}\n${next.join('\n')}` : '', add.length ? `[Other lines that share a word. They may be about something else]\n${add.join('\n')}` : ''].filter(Boolean).join('\n\n');
    };
    const text = [...boxes].map(([d, b]) => [d, d === MINE ? said(b.data.store) : look(b.data.store, d === LIVE)]).filter(([, t]) => t).map(([d, t]) => `[${d === MINE ? 'What you said back then: answers, suggestions, promises. It does not mean the person did it, and do not use it as a fact about the person. If it differs from what the person said above, the person is right' : d === OLD ? 'Older lines, brought in from somewhere else' : 'What the person said'}]\n${t}`).join('\n\n');
    return { ok: true, notes, count, pending, text };
  }, 8000);
}

// The daily tidying: files the new lines, then one step. An error inside is thrown; nothing is half done (dayrun.mjs)
export async function day(dir, q, now = Date.now()) {
  const { gather, runDay } = await import('./dayrun.mjs'), { boxes, stand, notes, ...rest } = run(dir, { ...q, op: 'day' }, now);
  return { ...rest, notes, day: await runDay(dir, q, { ...gather(boxes, stand), topic: (r) => r.forget, notes }, now) };
}
