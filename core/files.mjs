// Everything that touches the disk goes through here: one lock per folder, whole-file writes that survive a power cut,
// a line file that repairs its own torn end, and a shape number in every file.
//   - A file with a newer shape number than this version knows is never touched: NewerShape is thrown and the caller says so.
//   - A file with an older number is brought up step by step (up), and the file as it was is kept next to it.
//   - A file that cannot be read as JSON is moved aside, never deleted, and a note is left for the person.
import { closeSync, copyFileSync, existsSync, fstatSync, fsyncSync, mkdirSync, openSync, readFileSync, readSync, renameSync, rmSync, statSync, writeSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { randomBytes } from 'node:crypto';

const BUSY = ['EPERM', 'EBUSY', 'EACCES'], sleep = (ms) => { try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms); } catch { const end = Date.now() + ms; while (Date.now() < end); } };
// On Windows a virus scanner or a sync program can hold a file for a moment
const retry = (fn) => { for (let i = 0; ; i++) { try { return fn(); } catch (e) { if (i >= 20 || !BUSY.includes(e?.code)) throw e; sleep(50); } } };
const syncDir = (dir) => { if (process.platform === 'win32') return; let fd; try { fd = openSync(dir, 'r'); fsyncSync(fd); } catch { /* some file systems cannot do this */ } finally { if (fd !== undefined) closeSync(fd); } };
const writeAll = (fd, buf) => { for (let at = 0; at < buf.length;) at += writeSync(fd, buf, at, buf.length - at); };

// Whole file: written next to it, forced to the disk, then swapped in. A reader sees the old file or the new one, never half of one
export function writeAtomic(file, text) {
  mkdirSync(dirname(file), { recursive: true }); const tmp = `${file}.${process.pid}.${randomBytes(4).toString('hex')}.tmp`;
  try { const fd = openSync(tmp, 'wx', 0o600); try { writeAll(fd, Buffer.from(text, 'utf8')); fsyncSync(fd); } finally { closeSync(fd); } retry(() => renameSync(tmp, file)); }
  catch (e) { rmSync(tmp, { force: true }); throw e; }
  syncDir(dirname(file));
}

// Adds lines at the end. If the last write was cut off, its broken line is closed first, so the next line does not stick to it. Call it only while holding the lock
export function appendLines(file, rows) {
  if (!rows.length) return; mkdirSync(dirname(file), { recursive: true });
  const fresh = !existsSync(file), fd = retry(() => openSync(file, 'a+', 0o600));
  try {
    const size = fstatSync(fd).size, last = Buffer.alloc(1); let torn = false; if (size) { readSync(fd, last, 0, 1, size - 1); torn = last[0] !== 0x0a; }
    writeAll(fd, Buffer.from(`${torn ? '\n' : ''}${rows.map((r) => JSON.stringify(r)).join('\n')}\n`, 'utf8')); fsyncSync(fd);
  } finally { closeSync(fd); }
  if (fresh) syncDir(dirname(file));
}
// Complete lines after a byte position. A last line without its end is left for later
export function readLines(file, from = 0) {
  if (!existsSync(file)) return { lines: [], next: from, size: 0 }; const fd = retry(() => openSync(file, 'r'));
  try {
    const size = fstatSync(fd).size; if (size <= from) return { lines: [], next: from, size };
    const buf = Buffer.alloc(size - from); let got = 0; while (got < buf.length) { const n = readSync(fd, buf, got, buf.length - got, from + got); if (!n) break; got += n; }
    const end = buf.subarray(0, got).lastIndexOf(0x0a); if (end < 0) return { lines: [], next: from, size };
    return { lines: buf.subarray(0, end).toString('utf8').split('\n').filter((l) => l.trim()), next: from + end + 1, size };
  } finally { closeSync(fd); }
}

// ── Shape numbers
export class NewerShape extends Error {
  constructor(file, has, knows) { super(`"${basename(file)}" was written by a newer version (shape ${has}, this version knows up to ${knows}). Nothing was changed. Please install the newest version.`); this.code = 'NEWER_SHAPE'; }
}
export function checkShape(file, has, knows) { if (Number(has) > knows) throw new NewerShape(file, has, knows); }
const stamp = () => new Date().toISOString().replace(/[-:]|\.\d+Z$/g, '').replace('T', '-');
export function setAside(file, why = 'unreadable') { const to = `${file}.${why}-${stamp()}-${randomBytes(2).toString('hex')}`; retry(() => renameSync(file, to)); return to; }
// notes = list that receives a sentence for the person when a file had to be moved aside · up = { 1: (value) => value in shape 2, … }
// Only broken JSON counts as unreadable. An error of the disk itself is thrown, so a file is never moved because of a passing problem
export function readJson(file, { shape, up = {}, notes = [], missing = null } = {}) {
  if (!existsSync(file)) return missing; const text = retry(() => readFileSync(file, 'utf8')); let v;
  try { v = JSON.parse(text); if (!v || typeof v !== 'object' || Array.isArray(v)) throw new Error('not an object'); }
  catch { const to = setAside(file); notes.push(`"${basename(file)}" could not be read. It was not deleted: it is now "${basename(to)}".`); return missing; }
  if (shape === undefined) return v; let has = Number(v.v ?? shape); checkShape(file, has, shape);
  if (has < shape) {
    for (let n = has; n < shape; n++) if (!up[n]) throw Object.assign(new Error(`"${basename(file)}" has an old shape (${has}) that this version cannot read. Nothing was changed.`), { code: 'OLD_SHAPE' });
    copyFileSync(file, `${file}.shape-${has}`); for (; has < shape; has++) v = { ...up[has](v), v: has + 1 }; writeAtomic(file, JSON.stringify(v));
  }
  return v;
}

// ── One at a time: a lock file with the process number of its owner
const DEAD = 2000, TOO_LONG = 5 * 60_000; // an owner that is gone is noticed after 2 seconds. No call takes 5 minutes, so an older lock is left over even if its process number is in use again
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e?.code === 'EPERM'; } };
const look = (file) => { try { return { text: readFileSync(file, 'utf8'), age: Date.now() - statSync(file).mtimeMs }; } catch { return null; } };
const stale = (l) => l.age > TOO_LONG || (l.age > DEAD && !(Number(l.text.split(' ')[0]) > 0 && alive(Number(l.text.split(' ')[0]))));
const tryLock = (file, mine) => { let fd; try { fd = openSync(file, 'wx', 0o600); } catch (e) { if (e?.code === 'EEXIST' || BUSY.includes(e?.code)) return false; throw e; } try { writeSync(fd, mine); } finally { closeSync(fd); } return true; };
function clearStale(file) { // only one process at a time may clear, and it looks again first: the lock may have a new owner by now
  const l = look(file); if (!l || !stale(l)) return; const gate = `${file}.clearing`, g = look(gate); if (g && g.age > 10_000) rmSync(gate, { force: true });
  if (!tryLock(gate, `${process.pid}`)) return; try { const now = look(file); if (now && now.text === l.text && stale(now)) rmSync(file, { force: true }); } finally { rmSync(gate, { force: true }); }
}
// Windows also says "no access" for a moment while a lock is being deleted. If it keeps saying so and there is no lock file, the folder cannot be written to
const CLOSED = 1500, closed = (file, since) => { if (existsSync(file) || Date.now() - since < CLOSED) return; try { const fd = openSync(`${file}.try`, 'w', 0o600); closeSync(fd); rmSync(`${file}.try`, { force: true }); } catch (e) { throw Object.assign(new Error(`cannot write in ${dirname(file)}`), { code: BUSY.includes(e?.code) ? 'EACCES' : e?.code }); } };
const release = (file, mine) => { if (look(file)?.text === mine) try { retry(() => rmSync(file, { force: true })); } catch { /* it will be cleared as left over */ } };
const token = () => `${process.pid} ${Date.now()} ${randomBytes(4).toString('hex')}`, TAKEN = 'The memory folder is in use by another conversation. Please try again in a moment.';
export function withLock(dir, fn, wait = 8000, name = 'core.lock') {
  mkdirSync(dir, { recursive: true }); const file = join(dir, name), mine = token(), end = Date.now() + wait;
  while (!tryLock(file, mine)) { clearStale(file); closed(file, end - wait); if (Date.now() > end) throw Object.assign(new Error(TAKEN), { code: 'IN_USE' }); sleep(25); }
  try { return fn(); } finally { release(file, mine); }
}
export async function withLockAsync(dir, fn, wait = 8000, name = 'core.lock') {
  mkdirSync(dir, { recursive: true }); const file = join(dir, name), mine = token(), end = Date.now() + wait;
  while (!tryLock(file, mine)) { clearStale(file); closed(file, end - wait); if (Date.now() > end) throw Object.assign(new Error(TAKEN), { code: 'IN_USE' }); await new Promise((ok) => setTimeout(ok, 25)); }
  try { return await fn(); } finally { release(file, mine); }
}
