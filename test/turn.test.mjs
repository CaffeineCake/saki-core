// memory_turn: opening the memory and saving the message are one call, so neither can be left out
import assert from 'node:assert/strict'; import { after, test } from 'node:test'; import { existsSync, readFileSync, writeFileSync } from 'node:fs'; import { join } from 'node:path';
import * as T from '../server/texts.mjs'; import { closeAll, room, seen, start } from './help.mjs';
after(closeAll);
const said = (dir) => (existsSync(join(dir, 'lines.jsonl')) ? readFileSync(join(dir, 'lines.jsonl'), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)).filter((r) => r.kind).map((r) => `${r.kind}: ${r.body}`) : []);

test('the first call brings the whole memory and saves the message; later calls are short', async () => {
  const dir = room(); let s = start(dir); const turn = (a) => s.call('memory_turn', a); let t = await turn({ user: '나 고수 못 먹어' });
  assert.match(t, /^There are no memories yet[\s\S]*\[Names\][\s\S]*\n\nSaved\.\n\[seen=1\]$/); assert.ok(!t.includes('고수')); assert.deepEqual(said(dir), ['talk: 나 고수 못 먹어']);
  t = await turn({ user: '오늘 야근했어', last_reply: '고수는 빼 둘게', seen: seen(t) }); assert.equal(t, 'Saved.\n[seen=3]'); assert.deepEqual(said(dir).slice(1), ['mine: 고수는 빼 둘게', 'talk: 오늘 야근했어']);
  assert.equal(await turn({ user: '이제 누울래', last_reply: '푹 쉬어', seen: String(seen(t)) }), 'Saved.\n[seen=5]', 'the number as text'); await s.end();
  await (s = start(dir)).call('memory_remember', { text: '네 이름은 모모야', your_name: '모모' }); const page = await s.call('memory_read'); t = await turn({ user: '나 왔어, 저녁 뭐 먹지?' }); // another chat
  assert.match(t, /고수 못 먹어[\s\S]*오늘 야근했어[\s\S]*\n\nSaved\.\n\[seen=7\]\n\n\[Who you are\]\nName: 모모$/); assert.ok(!t.includes('저녁 뭐 먹지')); assert.equal(said(dir).at(-1), 'talk: 나 왔어, 저녁 뭐 먹지?');
  const only = (x) => x.replace(/Saved\.\n/, '').replace(/\[seen=\d+\]/, '').replace(/\d\d:\d\d/g, ''); assert.equal(only(t), only(page), 'the page is the one programs read'); await s.end();
});
test('without a number of this chat it is a first call: nothing, 0, one that was never given out', async () => {
  const s = start(room()), turn = (a) => s.call('memory_turn', a); await turn({ user: '화분에 물 줬어' }); let i = 0;
  for (const x of [{}, { seen: 0 }, { seen: 999 }, { seen: null }, { seen: 'x' }, { seen: -1 }]) assert.match(await turn({ user: `그다음 이야기 ${++i}번째`, ...x }), /^It is now [\s\S]*화분에 물 줬어[\s\S]*Saved\.\n\[seen=\d+\]$/, JSON.stringify(x)); await s.end();
});
test('a new chat that sends a number by mistake still gets the whole memory: it has no previous reply', async () => {
  const dir = room(), s = start(dir), turn = (a) => s.call('memory_turn', a); await turn({ user: '화분에 물 줬어' }); let n = 1;
  for (const x of [{}, { last_reply: '' }, { last_reply: '  ' }, { last_reply: null }]) { assert.match(await turn({ user: '새 창이야', seen: 1, ...x }), /^It is now [\s\S]*화분에 물 줬어[\s\S]*Saved\.\n\[seen=\d+\]$/, JSON.stringify(x)); assert.equal(said(dir).length, ++n); }
  assert.match(await turn({ user: '이어서 말할게', last_reply: '안녕', seen: n }), /^Saved\.\n\[seen=\d+\]$/); await s.end();
});
test('two chats: each hears what was said in the other', async () => {
  const s = start(room()), turn = (a) => s.call('memory_turn', a), a = await turn({ user: '첫 창에서 인사할게' }), b = await turn({ user: '둘째 창에서 인사할게' }); assert.match(b, /첫 창에서/);
  assert.match(await turn({ user: '새잎이 났더라', last_reply: '반가워', seen: seen(a) }), /^Saved\.\n\n\[You two talked about this earlier[\s\S]*them: 둘째 창에서 인사할게\n\n\[seen=4\]$/); await s.end();
});
test('no words, a request to forget, a tidying chat, a full day', async () => {
  const dir = room(), s = start(dir), turn = (a) => s.tell('memory_turn', a); await turn({ user: '치과 다녀왔어' }); const n = said(dir).length;
  let r = await turn({ user: ' ' }); assert.equal(r.bad, false); assert.match(r.text, /치과 다녀왔어[\s\S]*\n\n\[seen=1\]$/); assert.equal((await turn({ user: ' ', last_reply: '잘했네', seen: 1 })).bad, true); assert.equal(said(dir).length, n, 'nothing to save');
  r = await turn({ user: T.ASK }); assert.match(r.text, /^This is a tidying conversation, so nothing is saved/); assert.equal(said(dir).length, n);
  r = await turn({ user: '치과 얘기는 잊어 줘' }); assert.match(r.text, /Saved\. Nothing was put away\. Only if/); await s.call('memory_remember', { text: '치과 얘기는 잊어 줘', forget: ['치과'] }); assert.ok(!(await turn({ user: '안녕 또 왔어' })).text.includes('치과')); await s.end();
  const at = Math.floor(Date.now() / 1000) - 600; writeFileSync(join(dir, 'lines.jsonl'), `${[{ v: 1 }, ...Array.from({ length: 2000 }, (_, i) => ({ id: i + 1, speaker: 'user1', kind: 'talk', at, body: `말 ${i}` }))].map((x) => JSON.stringify(x)).join('\n')}\n`);
  const f = start(dir); assert.match(await f.call('memory_turn', { user: '하나 더 말할게' }), /말 1999[\s\S]*Not saved: too much was saved/); assert.equal(said(dir).length, 2000); await f.end();
});
test('the two earlier tools are gone, also from everything the AI reads', async () => {
  const s = start(room()); for (const name of ['memory_read', 'memory_log']) assert.equal((await s.ask('tools/call', { name, arguments: { user: '안녕' } })).error.code, -32602); const { tools } = (await s.ask('tools/list')).result; assert.ok(tools.every((t) => t._meta['anthropic/alwaysLoad'] === true)); await s.end();
  assert.ok(!/memory_(read|log)\b/.test(JSON.stringify(T) + T.STEP({ how: '', batch: 'b', kind: 'k', instruction: '', input: '' }))); assert.match(T.INSTRUCTIONS, /memory_turn/);
  const listed = JSON.parse(readFileSync(new URL('../manifest.json', import.meta.url), 'utf8')).tools.map((t) => t.name); assert.deepEqual(listed, T.TOOLS.map((t) => t.name));
});
