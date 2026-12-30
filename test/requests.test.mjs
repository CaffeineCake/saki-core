// Requests to forget, one after another, taken back, said twice, with other things in the same message; long messages. Every sentence is made up
//   standing-cases.json: hits = is one of the words in the line · together = lines in order, and the numbers that must not come up at the end. Another server with the same tools is checked with the same table
import assert from 'node:assert/strict'; import { test } from 'node:test'; import { mkdirSync, readFileSync } from 'node:fs'; import { join } from 'node:path';
import { room } from './help.mjs'; import { Memory } from '../server/memory.mjs'; import { hits, run } from '../core/door.mjs'; import { load } from '../core/store.mjs';
const { hits: H, together: T } = JSON.parse(readFileSync(new URL('standing-cases.json', import.meta.url), 'utf8')), T0 = 1_800_000_000;
const open = () => { let t = T0; const m = new Memory(room(), { now: () => t }), log = (user, last_reply = '') => m.call('memory_log', { user, last_reply }), rem = (a) => m.call('memory_remember', a), read = () => m.call('memory_read'), find = (w) => m.call('memory_search', { question: w, words: [w] }); return { m, log, read, find, wait: (s = 5) => { t += s; }, away: (text, ...forget) => rem({ text, forget }), back: (text, ...remember_again) => rem({ text, remember_again }), both: async (w) => [await read(), await find(w)] }; };
const bodies = (o, kind) => o.m.lines.rows.filter((r) => r.kind === kind).map((r) => r.body);

test('the table: words in a line, and what is hidden at the end, in the page and in the search', () => {
  for (const c of H) assert.equal(hits(c.line, c.words), c.want, `${c.line} / ${c.words}`);
  for (const [i, { rows, gone }] of T.entries()) {
    const m = new Memory(room()); mkdirSync(m.dir, { recursive: true }); m.lines.add(rows.map(({ id, text, ...r }) => ({ ...r, at: T0 + id * 60, body: text }))); m.stand(); const see = new Set(m.fresh(0).rows.map((r) => r.id)); assert.deepEqual(rows.map((r) => r.id).filter((x) => !see.has(x)), gone, `page ${i}`);
    for (const each of [false, true]) { const dir = join(room(), 'core'); mkdirSync(dir, { recursive: true }); for (const g of each ? rows.map((r) => [r]) : [rows]) run(dir, { op: 'lines', talk: 'app', lines: g.map(({ id, kind, asked, ...r }) => ({ ref: id, at: (T0 + id * 60) * 1000, ...r, ...(asked ? { part: true } : {}) })) }); const s = load(dir, 'main').store, ref = new Map(s.raws.map((r) => [r.rawId, Number(r.ref.slice(4))])); assert.deepEqual([...new Set((s.hidden ?? []).flatMap((h) => h.raws).map((x) => ref.get(x)))].sort((a, b) => a - b), gone, `search ${i} ${each}`); }
  }
});
test('what was said just before a request is not the wording of it: it is counted, put away, and comes back', async () => {
  for (const [before, ask, w, back, piece, find] of [['형이 내 생일을 잊어버렸어 진짜 서운해', '형 얘기는 꺼내지 말아 줘', '형', '형 얘기 이제 해도 돼', /생일을 잊어버렸어/, '생일'], ['팀장이 회식 얘기 하지 말랬어', '회식 얘기는 꺼내지 마', '회식', '회식 얘기 해도 돼', /하지 말랬어/, '팀장'], ['I will never forget my ex and that summer', "don't bring up my ex", 'my ex', 'you can talk about my ex again', /that summer/, 'summer'], ['아빠가 빚 얘기 꺼내지 마 하셨어', '빚 얘기는 꺼내지 마', '빚', '빚 얘기 해도 돼', /마 하셨어/, '아빠']])
    for (const first of [false, true]) { // which of the two tools came first
      const o = open(); await o.log(before); o.wait(); if (first) await o.log(ask); assert.match(await o.away(ask, w), /^Done\.[\s\S]*1 earlier thing /, ask); if (!first) assert.equal((await o.log(ask)).split('\n')[0], 'Saved.'); for (const t of await o.both(find)) assert.doesNotMatch(t, piece);
      o.wait(); assert.match(await o.back(back, w), /can come up again: 1 earlier thing/); for (const t of await o.both(find)) { assert.match(t, piece); assert.ok(!t.includes(`: ${ask}`), 'the request itself stays out'); }
    }
});
test('a request with other things in the same message: hidden together, back together', async () => {
  for (const first of [false, true]) { const o = open(), all = '옆집이 밤새 시끄러워서 한숨도 못 잤어. 옆집 얘기는 꺼내지 마'; if (first) await o.log(all); await o.away('옆집 얘기는 꺼내지 마', '옆집'); if (!first) assert.equal((await o.log(all)).split('\n')[0], 'Saved.'); for (const t of await o.both('옆집')) assert.doesNotMatch(t, /한숨도/); o.wait(); await o.back('방금 거 취소', '*'); for (const t of await o.both('옆집')) assert.match(t, /한숨도/); }
});
test('several requests, one after another', async () => {
  let o = open(); await o.log('바둑 졌어'); await o.log('장기 이겼어'); await o.away('바둑 얘기는 잊어 줘', '바둑'); await o.away('장기 얘기는 잊어 줘', '장기'); for (const t of ['바둑 얘기는 잊어 줘', '장기 얘기는 잊어 줘']) assert.equal((await o.log(t)).split('\n')[0], 'Saved.'); for (const w of ['바둑', '장기']) for (const t of await o.both(w)) assert.ok(!t.includes(w), w);
  o = open(); await o.log('바둑 졌어'); await o.log('장기 이겼어'); await o.away('바둑 얘기는 잊어 줘', '바둑'); await o.away('장기 얘기도 잊어 줘', '장기'); assert.equal((await o.log('바둑 얘기는 잊어 줘. 장기 얘기도 잊어 줘')).split('\n')[0], 'Saved.'); assert.doesNotMatch(await o.read(), /바둑|장기/, 'both in one message');
  o.wait(); await o.back('방금 거 취소', '*'); let t = await o.read(); assert.match(t, /장기 이겼어/); assert.doesNotMatch(t, /바둑/, 'only the last one is back');
});
test('"take that back" sent twice takes back one request only', async () => {
  const o = open(); await o.log('치아 교정 시작했어'); await o.log('수제비 끓였어'); await o.away('치아 얘기 하지 마', '치아'); await o.away('수제비 얘기 하지 마', '수제비'); assert.match(await o.back('방금 거 취소', '*'), /can come up again: 1 earlier thing/); const n = o.m.lines.last;
  for (const t of ['방금 거 취소', '아까 그거 취소라고']) { o.wait(); assert.match(await o.back(t, '*'), /^Done\. The last thing[\s\S]*already done a moment ago/); } assert.equal(o.m.lines.last, n); let t = await o.read(); assert.match(t, /수제비 끓였어/); assert.doesNotMatch(t, /치아 교정/);
  await o.away('수제비 얘기 하지 마', '수제비'); await o.back('방금 거 취소', '*'); assert.match(await o.read(), /수제비 끓였어/, 'after a new request it takes back that one'); await o.back('치아 얘기 해도 돼', '치아'); assert.match(await o.back('치아 얘기 해도 돼', '치아'), /already done/); assert.match(await o.read(), /치아 교정/);
  await o.away('수제비 얘기 하지 마', '수제비'); o.wait(); await o.back('수제비 얘기 해도 돼', '수제비'); o.wait(); assert.match(await o.log('수제비 얘기 하지 마'), /What you did with memory_remember a moment ago is done\. Only if they are now asking/, 'asked for again right after it was taken back, without the words: the AI is asked');
});
test('a long message is saved in up to three lines, cut between words; what does not fit is said once', async () => {
  const o = open(), first = async (t, r = '') => (await o.log(t, r)).split('\n')[0], size = (k, n) => bodies(o, k).slice(-n).map((b) => [...b].length); assert.equal(await first('가'.repeat(4000)), 'Saved.'); assert.equal(await first('나'.repeat(4001), '다'.repeat(4500)), 'Saved.'); assert.deepEqual([size('talk', 2), size('mine', 2)], [[4000, 1], [4000, 500]]);
  const long = Array.from({ length: 1500 }, (_, i) => `말${i}번😀`).join(' '); assert.equal(await first(long), 'Saved.'); assert.equal(bodies(o, 'talk').slice(-3).join(' '), long); const n = o.m.lines.last; assert.equal(await first(long), 'Saved.'); assert.equal(o.m.lines.last, n, 'sent twice'); assert.match(await o.find('말1499번😀'), /말1499번/, 'the end of it can be found');
  assert.equal(await first('라'.repeat(12000)), 'Saved.'); assert.match(await first('마'.repeat(12500)), /^What they said was very long: only about the first 12000 of 12500 characters were saved\. Tell them so/); assert.equal(await first('마'.repeat(12500)), 'Saved.', 'said once'); assert.match(await first('짧은 말', '바'.repeat(12500)), /^Saved\. Your previous reply was very long/);
  await o.log(`형이 이사 간대. ${'하 '.repeat(4100)}형 얘기는 꺼내지 마`); await o.away('형 얘기는 꺼내지 마', '형'); assert.doesNotMatch(await o.read(), /이사 간대|꺼내지/);
});
