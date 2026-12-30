// Tidying through the front door, without a nature text (the way it is after installing) and with one
import assert from 'node:assert/strict'; import { after, test } from 'node:test'; import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'; import { join } from 'node:path';
import { closeAll, room, row, start, tidy } from './help.mjs';
after(closeAll);
const at = (daysAgo, h, m = 0) => { const d = new Date(); d.setDate(d.getDate() - daysAgo); d.setHours(h, m, 0, 0); return Math.floor(d / 1000); };
function past(dir, list) { mkdirSync(dir, { recursive: true }); writeFileSync(join(dir, 'lines.jsonl'), `${[{ v: 1 }, ...list.map(([days, h, m, kind, body], i) => ({ id: i + 1, speaker: kind === 'mine' ? 'ai1' : 'user1', kind, at: at(days, h, m), body }))].map((x) => JSON.stringify(x)).join('\n')}\n`); }
const TALK = [[2, 20, 0, 'talk', '나는 하린이야'], [2, 20, 1, 'mine', '반가워 하린'], [2, 20, 2, 'talk', '고양이 두부 키워'], [2, 20, 3, 'mine', '두부 이름 귀엽다, 나도 보고 싶어'], [2, 20, 4, 'talk', '치과 가는 거 무서워'], [1, 21, 0, 'talk', '오늘 등산 갔다 왔어, 신났어'], [1, 21, 1, 'mine', '좋았겠다'], [0, 0, 0, 'talk', '오늘 한 말은 아직이야']];
const id = (m, w) => m.match(new RegExp(`^(?:- )?(m\\d+) [^\\n]*${w}`, 'm'))?.[1];
const brain = { 'tidy day': (m) => ({ new: m.includes('하린이야') ? [row({ line: '하린의 이름은 하린이다.', kind: 'name', sources: ['r1'] }), row({ line: '하린은 고양이 두부를 키운다.', kind: 'relation', sources: ['r3'] }), row({ line: '모모는 두부를 보고 싶어 했다.', section: 'self', kind: 'shared', sources: ['r4', 'r3'], accepted: 'r5' }), row({ line: '하린은 치과 가는 걸 무서워한다.', kind: 'bond', sources: ['r5'] }), row({ line: '근거 없는 줄이다.', sources: ['r99'] })] : [], ...(m.includes('등산') ? { new: [row({ line: '하린은 등산을 다녀와서 신났다.', kind: 'bond', sources: ['r6'] })] } : {}) }),
  weigh: (m) => { const c = id(m, '등산'); return { add: c ? [{ id: c, why: '신난 얘기라서', sources: [c] }] : [], drop: [] }; } };

test('no nature text: one conversation is enough, and it is all there the next time', async () => {
  const dir = room(); past(dir, TALK); let s = start(dir); let t = await tidy(s.call, brain); assert.match(t.end, /^Done\. Everything up to yesterday is tidied/); assert.ok(!t.log.includes('nature check')); let page = await s.call('memory_read'); for (const w of [/이름은 하린/, /두부를 키운다/, /치과 가는 걸/]) assert.match(page, w); assert.ok(!/근거 없는/.test(page)); console.log(t.log.join(' → '));
  assert.match((await tidy(s.call, brain)).end, /There is nothing to tidy/); await s.end(); s = start(dir); page = await s.call('memory_read'); assert.match(page, /\[Lasting memories/); const mems = JSON.parse(readFileSync(join(dir, 'core/day/state.json'), 'utf8')).longterm.mems; assert.ok(mems.every((m) => Array.isArray(m.about) && m.about[0] === 'user1'), 'every memory says whom it is about');
  await s.call('memory_remember', { text: '치과 얘기는 잊어 줘', forget: ['치과'] }); page = await s.call('memory_read'); assert.ok(!/치과/.test(page), 'forgetting reaches the lasting memories at once'); assert.match(page, /두부/); await s.end();
});
test('cut off in the middle: yesterday stays, and the next conversation goes on', async () => {
  const dir = room(); past(dir, TALK); let s = start(dir); const cut = await tidy(s.call, brain, { stop: 'group' }); assert.equal(cut.end, 'stopped'); assert.ok(!/Lasting/.test(await s.call('memory_read'))); await s.kill(); s = start(dir); const t = await tidy(s.call, brain); assert.equal(t.log[0], 'group'); assert.match(await s.call('memory_read'), /이름은 하린/); assert.match(await s.call('memory_tidy', { action: 'put', batch: cut.batch, answer: '{}' }), /Another conversation has taken over/); await s.end();
});
test('many days waiting: one conversation does a part, the next goes on', async () => {
  const dir = room(); past(dir, Array.from({ length: 12 }, (_, i) => [12 - i, 20, 0, 'talk', `${i + 1}번째 화분을 샀어`])); const s = start(dir), ends = []; for (let i = 0; i < 4; i++) ends.push((await tidy(s.call, { 'tidy day': (m) => ({ new: [...m.matchAll(/^(r\d+) \S+ the person: (.*)$/gm)].map((x) => row({ line: x[2], sources: [x[1]] })) }) })).end.slice(0, 22)); assert.deepEqual(ends, ['Done for now. More day', 'Done for now. More day', 'Done. Everything up to', 'Done. There is nothing']); assert.equal(JSON.parse(readFileSync(join(dir, 'core/day/state.json'), 'utf8')).longterm.mems.length, 12, 'every day exactly once'); await s.end();
});
test('with a nature text the picks wait for a second conversation', async () => {
  const dir = room(); past(dir, TALK); writeFileSync(join(dir, 'nature.md'), '깎아내리는 얘기엔 끼지 않는다.\n'); const s = start(dir); assert.match((await tidy(s.call, brain)).end, /A new conversation will check what was chosen/); assert.match(await s.call('memory_tidy', { action: 'take' }), /Something was chosen just now/); await s.end();
});
test('forgetting between two tidying conversations: a late answer or three unreadable ones do not bring it back', async () => {
  for (const how of ['late', 'unreadable']) {
    const dir = room(); past(dir, TALK.slice(0, 5)); const s = start(dir), take = async () => (await s.call('memory_tidy', { action: 'take' })).match(/^batch: (\S+)/m)[1], put = (batch, answer) => s.call('memory_tidy', { action: 'put', batch, answer }); await tidy(s.call, brain); assert.match(await s.call('memory_read'), /치과 가는 걸 무서워한다/); await s.end();
    appendFileSync(join(dir, 'lines.jsonl'), `${JSON.stringify({ id: 6, speaker: 'user1', kind: 'talk', at: at(1, 21), body: '어제는 산책했어' })}\n`); const s2 = start(dir); s.call = s2.call; const a = await take(); if (how === 'late') await take(); else for (let i = 0; i < 2; i++) await put(a, '음');
    await s.call('memory_remember', { text: '치과 얘기는 잊어 줘', forget: ['치과'] }); assert.ok(!/치과/.test(await s.call('memory_read'))); assert.match(await put(a, how === 'late' ? '{}' : '음'), how === 'late' ? /taken over/ : /three times/); const page = await s.call('memory_read'); assert.ok(!/치과/.test(page), how); assert.match(page, /이름은 하린/, 'the rest stays'); await s2.end();
  }
});
test('the day of a forget request: a line that names it again from the talk before is left out', async () => {
  const dir = room(); past(dir, [[1, 20, 0, 'talk', '민재랑 크게 싸웠어'], [1, 20, 1, 'talk', '걔가 문을 쾅 닫고 나갔어']]); const f = join(dir, 'lines.jsonl'), more = (x) => appendFileSync(f, `${JSON.stringify({ speaker: 'user1', ...x })}\n`); more({ id: 3, kind: 'note', at: at(1, 20, 2), body: '민재 얘기는 이제 꺼내지 마', forget: ['민재'] }); more({ id: 4, kind: 'talk', at: at(1, 20, 4), body: '기타를 배우기 시작했어' });
  const s = start(dir); await tidy(s.call, { 'tidy day': () => ({ new: [row({ line: '민재가 싸우다 문을 쾅 닫고 나갔다.', kind: 'relation', sources: ['r2'] }), row({ line: '하린은 기타를 배우기 시작했다.', kind: 'relation', sources: ['r4'] })] }) }); const page = await s.call('memory_read'); assert.match(page, /기타를 배우기 시작했다/); assert.ok(!/민재/.test(page), page); assert.ok(!/민재/.test(JSON.stringify(JSON.parse(readFileSync(join(dir, 'core/day/state.json'), 'utf8')).longterm.mems))); await s.end();
});
test('an answer that cannot be read three times ends the conversation', async () => {
  const dir = room(); past(dir, TALK); const s = start(dir), b = (await s.call('memory_tidy', { action: 'take' })).match(/^batch: (\S+)/)[1], bad = () => s.call('memory_tidy', { action: 'put', batch: b, answer: '글쎄' }); assert.match(await bad(), /could not be read/); await bad(); assert.match(await bad(), /could not be read three times/); await s.end();
});
