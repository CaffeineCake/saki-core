// lines.jsonl: everything that was saved, word for word, one line each. It only ever grows, and everything else can be made again from it
//   first line {"v":1,"what":"…"} · then {"id":1,"speaker":"user1","kind":"talk","at":1767225600,"body":"…"}   at = seconds
//   speaker: who said it, as a number that never changes (names are in people.json): user1 = the person, ai1 = the AI. There is one person for now
//   kind: talk = what the person said · mine = what the AI said · note = what they asked to remember or forget
//   a note may carry forget: [words to put away] · again: [words that may come up again] · undo: number of one request to take back · said: number of the line of talk that is the wording of this request. A line of talk may carry asked: number of the request it is the wording of
import { appendFileSync, closeSync, fsyncSync, openSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { appendLines, checkShape, readLines } from '../core/files.mjs';
import { AI, ONE } from '../core/options.mjs';
export const LINES_SHAPE = 1;
export class Lines {
  constructor(dir) { this.file = join(dir, 'lines.jsonl'); this.clear(); }
  clear() { this.rows = []; this.next = 0; this.ino = null; this.bad = 0; }
  // Reads what other conversations added since last time. Call it while holding the lock
  refresh() {
    let st = null; try { st = statSync(this.file); } catch (e) { if (e?.code !== 'ENOENT') throw e; }
    if (!st || st.size < this.next || st.ino !== this.ino) this.clear(); if (!st) return this; this.ino = st.ino; // emptied, or put back from a backup
    let got = readLines(this.file, this.next);
    if (got.next < got.size) { const fd = openSync(this.file, 'a'); try { appendFileSync(fd, '\n'); fsyncSync(fd); } finally { closeSync(fd); } got = readLines(this.file, this.next); } // the last line has no end (a power cut, or an editor left it out). Close it, so that it is read now and its number is not given out again
    for (const l of got.lines) {
      let o = null; try { o = JSON.parse(l); } catch { /* a line cut off by a power cut */ }
      if (o && o.v !== undefined && o.id === undefined) { checkShape(this.file, o.v, LINES_SHAPE); continue; }
      if (!o || !Number.isInteger(o.id) || typeof o.body !== 'string' || !Number.isFinite(o.at)) { this.bad++; continue; }
      if (o.id > this.last) this.rows.push(o); else this.bad++;
    }
    this.next = got.next; return this;
  }
  get last() { return this.rows.at(-1)?.id ?? 0; }
  add(items, above = 0) { // above: the highest number ever given out. If an older lines.jsonl was put back alone, they are not given out twice
    let id = Math.max(this.last, above); const rows = items.map((x) => ({ id: ++id, speaker: x.kind === 'mine' ? AI : ONE, ...x }));
    appendLines(this.file, this.next === 0 ? [{ v: LINES_SHAPE, what: 'SAKi Core: saved lines. Please do not edit while the app is open' }, ...rows] : rows); this.refresh(); return rows.map((r) => r.id);
  }
}
