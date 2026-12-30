// The core as a program of its own: one question as JSON on stdin, one answer on stdout. For the tests and for trying things; the install file does not have it
import { readFileSync } from 'node:fs'; import { day, run } from './door.mjs'; import { memDir } from './store.mjs';
let out; try { const q = JSON.parse(readFileSync(0, 'utf8')); out = q.op === 'day' ? await day(memDir(), q) : run(memDir(), q); } catch (e) { out = { ok: false, error: String(e?.message ?? e).slice(0, 300) }; }
process.stdout.write(JSON.stringify(out));
