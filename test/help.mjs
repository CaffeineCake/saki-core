// Shared by the tests. Every person and every sentence in the tests is made up
import { spawn } from 'node:child_process'; import { mkdtempSync, readFileSync } from 'node:fs'; import { tmpdir } from 'node:os'; import { join } from 'node:path'; import { fileURLToPath } from 'node:url'; import { Memory } from '../server/memory.mjs';
export const INDEX = fileURLToPath(new URL('../server/index.js', import.meta.url));
export const room = (name = 'SAKi Core 기억 ') => join(mkdtempSync(join(tmpdir(), name)), '내 기억 folder'); // spaces and Korean in every path
// The program as an app starts it: a process of its own, one JSON per line
const open = new Set(); process.on('exit', () => open.forEach((p) => p.kill('SIGKILL')));
export const closeAll = () => { for (const p of open) p.kill('SIGKILL'); }; // a failed test leaves its program open, and the test run would never end
export function start(dir, env = {}) {
  const p = spawn(process.execPath, [INDEX], { env: { ...process.env, SAKI_CORE_FOLDER: dir, ...env }, stdio: ['pipe', 'pipe', 'pipe'] }), wait = new Map(); let buf = '', id = 0, err = ''; open.add(p); p.once('exit', () => open.delete(p));
  p.stdout.setEncoding('utf8'); p.stdout.on('data', (d) => { buf += d; for (let i; (i = buf.indexOf('\n')) >= 0; buf = buf.slice(i + 1)) { const m = JSON.parse(buf.slice(0, i)); wait.get(m.id)?.(m); wait.delete(m.id); } }); p.stderr.on('data', (d) => { err += d; });
  const ask = (method, params) => new Promise((ok) => { const n = ++id; wait.set(n, ok); p.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id: n, method, params })}\n`); });
  // The program has one tool for both, memory_turn. Here memory_log = a later turn of a chat that knows everything so far, memory_read = the page alone, without saving anything (what programs get). A later turn without a reply is only possible for programs, so that one goes the way of programs too
  const last = () => { try { return Math.max(0, ...readFileSync(join(dir, 'lines.jsonl'), 'utf8').split('\n').map((l) => { try { return JSON.parse(l).id ?? 0; } catch { return 0; } })); } catch { return 0; } };
  const tell = async (name, args = {}) => { if (name === 'memory_read') return { text: await new Memory(dir).call(name), bad: false }; if (name === 'memory_log' && !String(args.last_reply ?? '').trim()) { try { return { text: await new Memory(dir).call(name, { seen: last(), ...args }), bad: false }; } catch (e) { return { text: e.message, bad: true }; } } if (name === 'memory_log') { name = 'memory_turn'; args = { seen: last(), ...args }; } const r = await ask('tools/call', { name, arguments: args }); return { text: r.result?.content[0].text ?? r.error?.message, bad: r.result?.isError ?? true }; }, call = async (name, args) => (await tell(name, args)).text;
  return { p, ask, tell, call, raw: (l) => p.stdin.write(`${l}\n`), get err() { return err; }, end: () => new Promise((ok) => { p.once('exit', ok); p.stdin.end(); }), kill: () => new Promise((ok) => { p.once('exit', ok); p.kill('SIGKILL'); }) };
}
export const seen = (t) => Number(String(t).match(/\[seen=(\d+)\]/)?.[1]);
// Goes through one tidying conversation. brain = { kind of step: (material) => answer }
export async function tidy(call, brain, { stop = null } = {}) {
  const log = []; let t = String(await call('memory_tidy', { action: 'take' }));
  for (let i = 0; i < 60; i++) { const m = t.match(/^(?:Your answer[^\n]*\n)?batch: (\S+) \(([^)]+)\)/); if (!m) return { log, end: t }; log.push(m[2]); if (stop === m[2]) return { log, end: 'stopped', batch: m[1] }; t = String(await call('memory_tidy', { action: 'put', batch: m[1], answer: JSON.stringify(brain[m[2]]?.(t.split('=== Material ===')[1], t) ?? {}) })); }
  throw new Error('no end');
}
export const row = (x) => ({ section: 'person', kind: 'fact', asked: false, joke: false, hard: false, differed: false, work: false, dev: false, advice: false, firstMeet: false, plan: false, date: null, short: null, accepted: null, replaces: [], first: x.sources[0], ...x });
