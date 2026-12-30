// Nothing is lost: power cuts, two programs at once, files of another version, files that cannot be read
import assert from 'node:assert/strict'; import { after, test } from 'node:test'; import { appendFileSync, cpSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'; import { join } from 'node:path';
import { closeAll, room, row, seen, start, tidy } from './help.mjs'; import { appendLines, readJson, readLines, writeAtomic } from '../core/files.mjs'; import { Memory } from '../server/memory.mjs';
after(closeAll);
const log = (s, user, last_reply = '') => s.tell('memory_turn', { user, last_reply }), rows = (dir) => readFileSync(join(dir, 'lines.jsonl'), 'utf8').split('\n').filter(Boolean).slice(1);

test('switched off and on again', async () => { const dir = room(); let s = start(dir); await log(s, '고양이 이름은 나비야'); await s.end(); s = start(dir); assert.match(await s.call('memory_read'), /나비야/); assert.match(await s.call('memory_search', { question: '고양이', words: ['고양이'] }), /나비야/); await s.end(); });
test('a line cut in half by a power cut does not swallow the next one', async () => {
  const dir = room(); let s = start(dir); await log(s, '첫째 말이야'); await s.end(); appendFileSync(join(dir, 'lines.jsonl'), Buffer.from('{"id":2,"speaker":"user1","kind":"talk","at":1,"body":"반쪽만 적힌 말', 'utf8').subarray(0, -1));
  s = start(dir); assert.equal((await log(s, '둘째 말이야')).bad, false); let t = await s.call('memory_read'); assert.match(t, /첫째 말이야/); assert.match(t, /둘째 말이야/); assert.ok(!/반쪽/.test(t)); await s.end(); assert.equal(rows(dir).length, 3, 'the half line is still in the file'); s = start(dir); assert.match(await s.call('memory_read'), /둘째 말이야/); await s.end();
});
test('killed while writing, twenty times: every line that was answered is there', async () => {
  const dir = room(), told = []; for (let k = 0; k < 20; k++) { const s = start(dir); assert.equal((await log(s, `판${k}을 시작하는 첫 이야기`)).bad, false); let i = 0, go = true; const work = (async () => { while (go) { const w = `판${k}의 ${i++}째 이야기를 적어 둔다`, r = await Promise.race([log(s, w), new Promise((ok) => s.p.once('exit', () => setTimeout(ok, 5, null)))]); if (r && !r.bad) told.push(w); } })(); await new Promise((ok) => setTimeout(ok, 40 + (k * 7.3) % 45)); await s.kill(); go = false; await work; }
  const s = start(dir); assert.equal((await log(s, '마지막 말')).bad, false); await s.end(); const have = new Set(rows(dir).map((l) => { try { return JSON.parse(l).body; } catch { return null; } })); assert.ok(told.length > 50, `answered ${told.length}`); assert.deepEqual(told.filter((w) => !have.has(w)), []); const ids = rows(dir).flatMap((l) => { try { return [JSON.parse(l).id]; } catch { return []; } }); assert.equal(new Set(ids).size, ids.length, 'no number twice');
});
test('four programs writing at once: no line lost, no number twice', async () => {
  const dir = room(), all = [0, 1, 2, 3].map(() => start(dir)), got = await Promise.all(all.map(async (s, k) => { const o = []; for (let i = 0; i < 25; i++) o.push(await log(s, `창${k}에서 한 ${i}째 이야기 ${'길게 '.repeat(i * 20)}`)); return o; })); assert.ok(got.flat().every((r) => !r.bad)); const l = rows(dir).map((x) => JSON.parse(x)); assert.equal(l.length, 100); assert.deepEqual(l.map((x) => x.id), Array.from({ length: 100 }, (_, i) => i + 1)); await Promise.all(all.map((s) => s.end()));
});
test('a lock left behind by a killed program goes away', async () => { const dir = room(); mkdirSync(dir, { recursive: true }); writeFileSync(join(dir, 'memory.lock'), '999999 1 x'); const s = start(dir), t0 = Date.now(); assert.equal((await log(s, '잠긴 뒤의 말')).bad, false); assert.ok(Date.now() - t0 < 6000); await s.end(); });
test('files of a newer version are left alone', async () => {
  const dir = room(); let s = start(dir); await log(s, '새 판이 적은 말'); await s.call('memory_search', { question: '말', words: ['말'] }); await s.call('memory_tidy', { action: 'take' }); await s.end();
  for (const [f, change, tool, args] of [['lines.jsonl', (t) => t.replace('{"v":1', '{"v":9'), 'memory_log', { user: '안녕', last_reply: '' }], ['meta.json', (t) => t.replace('"v":1', '"v":9'), 'memory_turn', { user: '안녕' }], ['core/drawers/main.json', (t) => t.replace('"v":2', '"v":9'), 'memory_search', { question: '말', words: ['말'] }], ['core/day/state.json', (t) => t.replace('"v":3', '"v":9'), 'memory_tidy', { action: 'take' }]]) {
    const p = join(dir, f), was = readFileSync(p, 'utf8'), now = change(was); assert.notEqual(now, was, f); writeFileSync(p, now); s = start(dir); const r = await s.tell(tool, args); assert.equal(r.bad, true, f); assert.match(r.text, /newer version .*Nothing was changed/, f); await s.end(); assert.equal(readFileSync(p, 'utf8'), now, `${f} untouched`); writeFileSync(p, was);
  }
});
test('files that cannot be read are moved aside and made again, and the person is told', async () => {
  const dir = room(); let s = start(dir); await log(s, '고양이 이름은 나비야'); await s.call('memory_remember', { text: '치과 얘기는 잊어 줘', forget: ['치과'] }); await s.call('memory_search', { question: '고양이', words: ['고양이'] }); await s.call('memory_tidy', { action: 'take' }); await s.end();
  for (const f of ['meta.json', 'core/sources.json', 'core/drawers/main.json', 'core/day/state.json']) { const p = join(dir, f); writeFileSync(p, '\0\0\0{half'); s = start(dir); const r = f.includes('state') ? await s.tell('memory_tidy', { action: 'take' }) : await s.tell('memory_search', { question: '고양이', words: ['고양이'] }); assert.equal(r.bad, false, f); assert.match(r.text, /Please tell the person: .*could not be read/, f); if (!f.includes('state')) assert.match(r.text, /나비야/, f); assert.ok(readdirSync(join(p, '..')).some((x) => x.startsWith(`${f.split('/').at(-1)}.unreadable-`)), f); assert.doesNotThrow(() => JSON.parse(readFileSync(p, 'utf8'))); await s.end(); }
});
test('the search core can be thrown away; a backup can be put back while the program runs', async () => {
  const dir = room(); const s = start(dir); await log(s, '고양이 이름은 나비야'); await s.call('memory_search', { question: '고양이', words: ['고양이'] }); renameSync(join(dir, 'core'), join(dir, 'core-gone')); assert.match(await s.call('memory_search', { question: '고양이', words: ['고양이'] }), /나비야/);
  cpSync(join(dir, 'lines.jsonl'), join(dir, 'copy')); await log(s, '이건 백업 뒤의 말'); renameSync(join(dir, 'lines.jsonl'), join(dir, 'gone')); renameSync(join(dir, 'copy'), join(dir, 'lines.jsonl')); const t = await s.call('memory_read'); assert.match(t, /나비야/); assert.ok(!/백업 뒤/.test(t)); assert.equal(seen(t), 1); await s.call('memory_search', { question: '고양이', words: ['고양이'] }); await s.end();
  const m = JSON.parse(readFileSync(join(dir, 'meta.json'), 'utf8')); writeFileSync(join(dir, 'meta.json'), JSON.stringify({ ...m, coreUpto: 7 })); const b = start(dir); await log(b, '되돌린 뒤의 새 이야기'); assert.equal(JSON.parse(rows(dir).at(-1)).id, 8, 'numbers the core knows are not used again'); assert.match(await b.call('memory_search', { question: '되돌린 이야기', words: ['되돌린'] }), /되돌린 뒤의/); await b.end();
});
test('cut off while the search core is filled again: nothing is left out afterwards', async () => {
  const dir = room(); mkdirSync(dir, { recursive: true }); const at = Math.floor(Date.now() / 1000) - 3 * 86400, line = (id, kind, body) => ({ id, speaker: kind === 'mine' ? 'ai1' : 'user1', kind, at: at + id, body }), ask = { question: '고양이', words: ['고양이'] };
  writeFileSync(join(dir, 'lines.jsonl'), `${[{ v: 1 }, ...Array.from({ length: 1200 }, (_, i) => line(i + 1, 'mine', `평범한 대답 ${i}`)), line(1201, 'talk', '고양이 이름은 나비야')].map((x) => JSON.stringify(x)).join('\n')}\n`); assert.match(await new Memory(dir).call('memory_search', ask), /나비야/);
  renameSync(join(dir, 'core'), join(dir, 'core-gone')); const m = new Memory(dir); await m.call('memory_read'); await assert.rejects(m.feed(() => { throw new Error('cut off'); }), /cut off/); assert.ok(readdirSync(join(dir, 'core')).includes('drawers')); assert.match(await new Memory(dir).call('memory_search', ask), /나비야/);
});
test('the pieces: torn line files, whole-file writes, shape numbers', () => {
  const dir = room(), f = join(dir, 'x.jsonl'), j = join(dir, 'x.json'); appendLines(f, [{ a: 1 }]); appendFileSync(f, '{"a":2'); assert.equal(readLines(f).lines.length, 1); appendLines(f, [{ a: 3 }]); assert.deepEqual(readLines(f).lines, ['{"a":1}', '{"a":2', '{"a":3}']);
  writeAtomic(j, '{"v":1,"old":5}'); assert.deepEqual(readJson(j, { shape: 3, up: { 1: (v) => ({ mid: v.old }), 2: (v) => ({ now: v.mid }) } }), { now: 5, v: 3 }); assert.equal(readFileSync(`${j}.shape-1`, 'utf8'), '{"v":1,"old":5}', 'the old file is kept'); assert.throws(() => readJson(j, { shape: 2 }), /newer version/); assert.throws(() => readJson(j, { shape: 4 }), /old shape/); assert.deepEqual(JSON.parse(readFileSync(j, 'utf8')), { now: 5, v: 3 }); assert.ok(!readdirSync(dir).some((x) => x.endsWith('.tmp')));
});
test('where the memory goes', async () => {
  const { memoryFolder } = await import('../server/folder.mjs'), { homedir } = await import('node:os'), home = join(homedir(), 'SAKiCore'); for (const v of [undefined, '', '  ', '${user_config.memory_folder}']) assert.equal(memoryFolder({ SAKI_CORE_FOLDER: v }), home); assert.equal(memoryFolder({ SAKI_CORE_FOLDER: '~/other' }), join(homedir(), 'other')); assert.throws(() => memoryFolder({ SAKI_CORE_FOLDER: 'relative/place' }), /full path/); assert.ok(!existsSync('relative'));
});
// README says anyone can check that nothing is sent, and how. That has to stay true
test('nothing in it can reach the internet or start another program', () => {
  const root = new URL('../', import.meta.url), walk = (d) => readdirSync(new URL(`${d}/`, root), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(`${d}/${e.name}`) : [`${d}/${e.name}`])), FINE = ['node:crypto', 'node:fs', 'node:os', 'node:path'];
  for (const f of [...walk('core'), ...walk('server')].filter((x) => /\.m?js$/.test(x))) {
    const text = readFileSync(new URL(f, root), 'utf8'), used = [...text.matchAll(/\b(?:from|import)\s*\(?\s*['"]([\w.@][\w:.\/@-]*)['"]/g)].map((m) => m[1]).filter((x) => !x.startsWith('.') && !FINE.includes(x) && !(f === 'server/http.mjs' && x === 'node:http'));
    assert.deepEqual(used, [], f); assert.doesNotMatch(text, /\bfetch\b|WebSocket|EventSource|child_process|getBuiltinModule|\brequire\(|\beval\(|\bhttps?\.(?:get|request)\b/, f);
  }
});
