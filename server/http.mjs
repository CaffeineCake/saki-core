// SAKi Core for programs: five calls to the same memory the Claude app uses, over HTTP on this computer only. Node alone, nothing to install
//   POST /v1/{room}/read|log|search|remember|tidy   GET /v1/health
//   SAKI_CORE_API_FOLDER  where the rooms are kept (SAKiCoreAPI in the home folder; not the folder of the Claude app)
//   SAKI_CORE_API_PORT    4627; 0 = any free one
//   SAKI_CORE_API_KEY     made once and kept in key.txt in that folder, unless it is given here
// One room = one person and one character. Your own server decides which room a player gets, never the player
// When it is ready it prints one line of JSON: {"url":"http://127.0.0.1:4627","key_file":"…"}
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { withLock, writeAtomic } from '../core/files.mjs';
import { codeOf, explain } from './faults.mjs';
import { memoryFolder } from './folder.mjs';
import { Full, Memory, Say } from './memory.mjs';
const BIG = 1024 * 1024, OPEN = 100; // bytes in one request · rooms kept in memory at a time
const stop = (why) => { process.stderr.write(`saki-core: ${why}\n`); process.exit(1); };
const env = (n) => String(process.env[n] ?? '').trim();

let folder; try { folder = env('SAKI_CORE_API_FOLDER') ? memoryFolder({ SAKI_CORE_FOLDER: env('SAKI_CORE_API_FOLDER') }) : join(homedir(), 'SAKiCoreAPI'); } catch (e) { stop(e.message); }
const port = env('SAKI_CORE_API_PORT') || '4627'; if (!/^\d{1,5}$/.test(port) || Number(port) > 65535) stop('SAKI_CORE_API_PORT must be a number from 0 to 65535 (0 = any free one).');
const KEY_FILE = join(folder, 'key.txt'), FINE = /^[\x21-\x7e]{16,200}$/;
function ownKey() { // made once. Two programs starting together get the same one
  return withLock(folder, () => { if (!existsSync(KEY_FILE)) writeAtomic(KEY_FILE, `${randomBytes(32).toString('base64url')}\n`); const k = readFileSync(KEY_FILE, 'utf8').replace(/^\uFEFF/, '').trim(); if (!FINE.test(k)) stop('key.txt does not hold a key. Delete it and start again to get a new one.'); return k; }, 8000, 'key.lock');
}
let key = env('SAKI_CORE_API_KEY'); if (key && !FINE.test(key)) stop('SAKI_CORE_API_KEY must be 16 to 200 letters, digits or signs, without spaces.'); const given = Boolean(key);
if (!given) try { key = ownKey(); } catch (e) { stop(explain(e)); }
const sha = (s) => createHash('sha256').update(s).digest(), KEY = sha(key), knows = (h) => { const m = /^Bearer (\S+)$/i.exec(h ?? ''); return Boolean(m) && timingSafeEqual(sha(m[1]), KEY); };

class No extends Error { constructor(status, error, text) { super(text); this.status = status; this.error = error; } }
const bad = (text) => new No(400, 'bad_request', text), WINDOWS = /^(?:con|prn|aux|nul|com\d|lpt\d)$/;
const text = (b, name, must) => { const v = b[name]; if (v === undefined || v === null) { if (must) throw bad(`"${name}" is missing.`); return ''; } if (typeof v !== 'string') throw bad(`"${name}" must be text.`); return v; };
const list = (b, name) => { const v = b[name]; if (v !== undefined && v !== null && !(Array.isArray(v) && v.every((x) => typeof x === 'string'))) throw bad(`"${name}" must be a list of words.`); return v ?? undefined; };
const CALLS = {
  read: () => ['memory_read', {}],
  log: (b) => { if ('last_reply' in b) throw bad('There is no "last_reply" here. Send what the person said (user) and what was answered to it (reply), both of this turn.'); if (b.seen != null && !Number.isInteger(b.seen)) throw bad('"seen" must be the number from the last answer.'); return ['memory_log', { user: text(b, 'user', true), last_reply: text(b, 'reply'), ...(b.seen != null ? { seen: b.seen } : {}) }]; },
  search: (b) => ['memory_search', { question: text(b, 'question', true), words: list(b, 'words') }],
  remember: (b) => ['memory_remember', { text: text(b, 'text', true), forget: list(b, 'forget'), remember_again: list(b, 'remember_again'), their_name: text(b, 'their_name'), your_name: text(b, 'your_name') }],
  tidy: (b) => (b.batch || b.answer ? ['memory_tidy', { action: 'put', batch: text(b, 'batch', true), answer: text(b, 'answer', true) }] : ['memory_tidy', { action: 'take' }]),
};
const rooms = new Map(); let line = Promise.resolve(); // the core works on one memory at a time, over all rooms. A room that waits for its folder does not hold up the others
const turn = (f) => { const out = line.then(f); line = out.catch(() => {}); return out; };
const room = (name) => { const m = rooms.get(name) ?? Object.assign(new Memory(join(folder, 'rooms', name), { plain: true, turn }), { calls: 0 }); rooms.delete(name); rooms.set(name, m); if (rooms.size > OPEN) for (const [n, o] of rooms) if (!o.calls && o !== m) { rooms.delete(n); break; } return m; };
async function call(name, tool, args) { const m = room(name); m.calls++; try { return await m.call(tool, args); } finally { m.calls--; } } // calls of one room keep their order

async function body(req) {
  const parts = []; let n = 0; for await (const p of req) { if ((n += p.length) > BIG) throw new No(413, 'too_big', 'The request is over 1 MB.'); parts.push(p); }
  let t; try { t = new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(parts)); } catch { throw bad('The request must be UTF-8.'); }
  if (!t.trim()) return {}; let v; try { v = JSON.parse(t); } catch { throw bad('The request is not JSON.'); } if (!v || typeof v !== 'object' || Array.isArray(v)) throw bad('The request must be a JSON object.'); return v;
}
async function answer(req) {
  // Web pages open in a browser on this computer could call it too: a page always says where it comes from (Origin), and a name that was made to point here is not one of these hosts
  const here = server.address().port; if (![`127.0.0.1:${here}`, `localhost:${here}`].includes(String(req.headers.host).toLowerCase()) || req.headers.origin !== undefined) throw new No(403, 'forbidden', 'Only programs on this computer can call this, not web pages.');
  if (req.url === '/v1/health') { if (req.method !== 'GET') throw new No(405, 'method', 'Use GET.'); return {}; }
  if (!knows(req.headers.authorization)) throw new No(401, 'key', 'Send the key as "Authorization: Bearer …".');
  const m = /^\/v1\/([^/?#]*)\/([a-z]+)$/.exec(req.url); if (!m || !Object.hasOwn(CALLS, m[2])) throw new No(404, 'not_found', 'There is no such call.');
  if (!/^[a-z0-9_-]{1,64}$/.test(m[1]) || WINDOWS.test(m[1])) throw new No(400, 'room', 'A room name is 1 to 64 small letters a-z, digits, - or _, and not a name Windows keeps for itself (con, nul, com1 …).');
  if (req.method !== 'POST') throw new No(405, 'method', 'Use POST.'); const [tool, args] = CALLS[m[2]](await body(req));
  try { return await call(m[1], tool, args); }
  catch (e) { // neither the room nor what was said is written to the log, only the call and the kind of fault
    if (e instanceof Full) throw new No(429, 'daily_limit', e.message); if (e instanceof Say) throw new No(422, 'refused', e.message); process.stderr.write(`saki-core: ${m[2]}: ${codeOf(e)}\n`); throw e?.code === 'IN_USE' ? new No(503, 'busy', e.message) : new No(500, 'memory', explain(e));
  }
}
const server = createServer({ requestTimeout: 30_000 }, async (req, res) => {
  let status = 200, out; try { out = { ok: true, ...(await answer(req)) }; } catch (e) { if (!(e instanceof No)) process.stderr.write(`saki-core: ${codeOf(e)}\n`); status = e.status ?? 500; out = { ok: false, error: e.error ?? 'memory', text: e.status ? e.message : 'The request could not be handled.' }; }
  const t = Buffer.from(JSON.stringify(out)); res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'content-length': t.length, 'cache-control': 'no-store', ...(req.complete ? {} : { connection: 'close' }) }); res.end(t, () => { if (!req.complete) req.destroy(); });
});
server.on('error', (e) => stop(e.code === 'EADDRINUSE' ? `Port ${port} is in use. Set SAKI_CORE_API_PORT to another number, or to 0 for any free one.` : `The port could not be opened (${codeOf(e)}).`));
server.listen(Number(port), '127.0.0.1', () => process.stdout.write(`${JSON.stringify({ url: `http://127.0.0.1:${server.address().port}`, ...(given ? {} : { key_file: KEY_FILE }) })}\n`));
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => { server.close(() => process.exit(0)); setInterval(() => server.closeIdleConnections(), 50); setTimeout(() => process.exit(0), 25_000); }); // calls that have begun are finished first
