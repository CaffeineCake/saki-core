// The drawers of the search core: lines come in through an inbox file per source and are filed into one drawer file each.
// Everything in here can be rebuilt from the talk the caller keeps, so an unreadable file is moved aside and filled again
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { mask } from './mask.mjs';
import { appendLines, readJson, readLines, writeAtomic } from './files.mjs';
import { AI, ONE, options } from './options.mjs';
import * as R from './parts/eventcode.js';
import * as M from './parts/memsteps.js';
import * as LR from './parts/lineread.js';
export const SOURCES_SHAPE = 1, DRAWER_SHAPE = 2;
export function memDir(dir = process.env.SAKI_CORE_DIR) {
  if (!dir) throw new Error('SAKI_CORE_DIR is not set: give the memory folder as an environment variable');
  mkdirSync(dir, { recursive: true }); return dir;
}
export function safeName(s) {
  const n = String(s ?? '').trim();
  if (!n || n.length > 80 || n.startsWith('.') || /[\\/:*?"<>|\x00-\x1f]/.test(n)) throw new Error(`Not usable as a name: ${JSON.stringify(n)}`);
  return n;
}
const drawerFile = (dir, d) => join(dir, 'drawers', `${safeName(d)}.json`), inboxFile = (dir, t) => join(dir, 'inbox', `${safeName(t)}.jsonl`), sourcesFile = (dir) => join(dir, 'sources.json');
const emptyIntake = () => ({ offsets: {}, refs: [], bad: 0 });
export function readSources(dir, notes) { const s = readJson(sourcesFile(dir), { shape: SOURCES_SHAPE, notes }); return s && { v: SOURCES_SHAPE, talks: Array.isArray(s.talks) ? s.talks : [] }; }
export function writeSources(dir, s) { writeAtomic(sourcesFile(dir), `${JSON.stringify(s, null, 2)}\n`); }
export const drawersOf = (dir) => [...new Set((readSources(dir)?.talks ?? []).map((t) => t.drawer))];
const talksOf = (dir, drawer) => (readSources(dir)?.talks ?? []).filter((t) => t.drawer === drawer).map((t) => t.talk);
export function load(dir, drawer, notes) {
  const raw = readJson(drawerFile(dir, drawer), { shape: DRAWER_SHAPE, notes });
  return { store: R.readEventStore(raw?.store ?? {}), intake: { ...emptyIntake(), ...(raw?.intake ?? {}) } };
}
export const save = (dir, data, drawer) => writeAtomic(drawerFile(dir, drawer), JSON.stringify({ v: DRAWER_SHAPE, store: data.store, intake: data.intake }));
const ASKED = (x) => ({ ...(Array.isArray(x.forget) && x.forget.length ? { forget: x.forget } : {}), ...(Array.isArray(x.again) ? { again: x.again } : {}), ...Object.fromEntries(['undo', 'said'].filter((k) => typeof x[k] === 'string').map((k) => [k, x[k]])), ...(x.part ? { part: true } : {}) }); // asked.mjs
// Lines for the inbox of one source. ref = the number of the line at the caller; the same ref is filed only once
export function appendInbox(dir, talk, items) {
  const rows = []; for (const x of items) { const text = mask(String(x.text ?? '').trim()).text; if (text) rows.push({ who: 'user', by: x.by ?? (talk === 'mine' ? AI : ONE), text, at: Number.isFinite(x.at) ? x.at : Date.now(), ref: `${talk}#${x.ref}`, ...ASKED(x) }); }
  appendLines(inboxFile(dir, talk), rows); return rows.length;
}
const lastNum = (store) => store.raws.reduce((m, r) => Math.max(m, Number(/^r(\d+)$/.exec(r.rawId)?.[1] ?? 0)), 0);
export function intake(dir, data, drawer) {
  const offsets = { ...data.intake.offsets }, refs = new Set(data.intake.refs), raws = []; let n = lastNum(data.store), bad = data.intake.bad, moved = false;
  for (const talk of talksOf(dir, drawer)) {
    const from = offsets[talk] ?? 0, got = readLines(inboxFile(dir, talk), from); if (got.next !== from) { offsets[talk] = got.next; moved = true; }
    for (const l of got.lines) {
      let o; try { o = JSON.parse(l); } catch { bad += 1; continue; }
      if (!o || typeof o.text !== 'string' || !o.text.trim()) { bad += 1; continue; }
      if (o.ref != null) { if (refs.has(String(o.ref))) continue; refs.add(String(o.ref)); }
      raws.push({ rawId: `r${++n}`, at: Number(o.at) || Date.now(), speaker: o.who === 'assistant' ? 'friend' : 'person', by: String(o.by ?? ONE), text: o.text, ...ASKED(o), ...(o.ai ? { ai: String(o.ai) } : {}), talk, ...(o.ref != null ? { ref: String(o.ref) } : {}) });
    }
  }
  if (!moved && !raws.length) return { data, added: 0 }; let store = data.store;
  if (raws.length) store = M.addSessionPending(store, raws, new Map(raws.map((r) => [r.rawId, LR.readLineLite(r.text)])), M.emptyStoreStats(), true, options.tz);
  return { data: { store, intake: { offsets, refs: [...refs], bad } }, added: raws.length };
}
