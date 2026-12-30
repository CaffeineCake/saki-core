// The daily tidying: hands out one step and takes the answers. The rules live in day/; this file gathers the stored lines and keeps the progress in a file.
// No model calls, no network
//   Progress = day/state.json inside the memory folder. The long-term memory is in there, so it is never overwritten by something empty:
//   a newer shape stops everything, an unreadable file is moved aside and the talk is tidied again from the start
//   {action:'take'}  a new conversation starts · {action:'put', batch, answer}  send an answer, get the next step · {action:'drop', id}  remove one line · {action:'look'}  current state · {action:'wipe'}  clear the progress
import { rmSync } from 'node:fs';
import { join } from 'node:path';
import { drop, put, STATE_SHAPE, step, take } from './day/day.mjs';
import { readJson, withLockAsync, writeAtomic } from './files.mjs';
import { AI, ONE, options } from './options.mjs';
import * as R from './parts/eventcode.js';
import * as F from './parts/fade.js';
import { dayOf } from './parts/when.js';
export const UP = {}; // steps that bring an older state.json up: { 3: (state) => state in shape 4 }. Shapes 1 and 2 were never released

// Stored lines → the talk that tidying reads. Talk from the app keeps the caller's line number (r12); talk from elsewhere gets a c number. The drawer of older lines is not used yet
// stand = the forget requests as they stand (asked.mjs): a request that was taken back is no request any more
export function gather(boxes, stand) {
  const raws = [], hidden = new Set();
  for (const [d, store] of boxes) {
    const open = new Set(R.sendable(store, store.raws).map((r) => r.rawId));
    for (const r of store.raws) {
      const ref = String(r.ref ?? ''), app = ref.match(/^(?:app#|mine#m)(\d+)$/), rawId = app ? `r${app[1]}` : `${d === 'mine' ? 'k' : 'c'}${String(r.rawId).slice(1)}`;
      raws.push({ rawId, at: r.at, speaker: d === 'mine' ? 'friend' : 'person', by: r.by ?? (d === 'mine' ? AI : ONE), text: r.text, forget: (d === 'live' && stand.get(r.rawId)) || null, n: app ? Number(app[1]) : 0 }); if (!open.has(r.rawId)) hidden.add(rawId);
    }
  }
  raws.sort((a, b) => a.at - b.at || a.n - b.n);
  return { raws, hidden };
}

export const stateFile = (dir) => join(dir, 'day', 'state.json');
// got = { raws, hidden, topic, notes } · q.nature and q.self may be empty · q.file = another place for the state file
export async function runDay(dir, q, got, now = Date.now()) {
  const file = q.file ?? stateFile(dir);
  return withLockAsync(join(file, '..'), async () => {
    if (q.action === 'wipe') { rmSync(file, { force: true }); return { block: '' }; }
    const save = (s) => writeAtomic(file, JSON.stringify(s));
    let state = readJson(file, { shape: STATE_SHAPE, up: UP, notes: got.notes });
    const o = () => ({ state, raws: got.raws, hidden: got.hidden, now, nature: String(q.nature ?? ''), self: String(q.self ?? ''), name: options.name, also: options.also, parts: { R, F, dayOf, topic: got.topic, TZ: options.tz }, ...(Number.isFinite(q.gap) ? { gap: q.gap } : {}), ...(Number.isFinite(q.ceil) ? { ceil: q.ceil } : {}) });
    if (q.action === 'look') { const s = state; return { block: s?.shown ?? '', state: s && { through: s.through, core: s.core, line: s.line, chosen: s.chosen && { day: s.chosen.day, add: s.chosen.picks.add.length, drop: s.chosen.picks.drop.length, must: s.chosen.must.length, again: s.chosen.again.length }, blocked: s.blocked?.length ?? 0, waiting: s.doing.question?.job ?? null, resting: Object.keys(s.rewrites.resting), log: s.log, steps: s.steps } }; }
    if (q.action === 'drop') { const s = drop(state, String(q.id ?? ''), now); if (!s) return { missing: true }; state = s; const r = await step({ ...o(), state: { ...s, ticket: null } }); save({ ...r.state, ticket: s.ticket, doing: { ...r.state.doing, question: r.need ? r.state.doing.question : null } }); return { block: r.state.shown, dropped: true }; }
    let how = '';
    if (q.action === 'take') state = take(state);
    else if (q.action === 'put') { const p = put(state, q.batch, q.answer, now); state = p.state; how = p.how; if (how === 'skipped' || how === 'gave_up') { save(state); return { how }; } /* no block: it was not drawn again, so a forget request made meanwhile is not in it */ }
    else throw new Error('action must be take or put');
    const r = await step(o()); save(r.state);
    return { block: r.state.shown, how, ...(r.need ? { batch: `${r.state.ticket}.${r.need.key}`, kind: r.need.job, instruction: r.need.system, input: r.need.input } : { done: r.done }) };
  }, 8000, 'state.lock');
}
