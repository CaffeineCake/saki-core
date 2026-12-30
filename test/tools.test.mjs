// The tools, spoken to the way an app does
import assert from 'node:assert/strict'; import { after, test } from 'node:test'; import { readFileSync } from 'node:fs'; import { join } from 'node:path';
import { closeAll, room, seen, start } from './help.mjs'; import { Memory } from '../server/memory.mjs';
after(closeAll);
const later = () => new Promise((ok) => setTimeout(ok, 1100)); // the next second

test('protocol', async () => {
  const s = start(room()); const r = await s.ask('initialize', { protocolVersion: '2025-06-18' }); assert.equal(r.result.protocolVersion, '2025-06-18'); assert.deepEqual(r.result.capabilities, { tools: {} });
  assert.deepEqual((await s.ask('tools/list')).result.tools.map((t) => t.name), ['memory_turn', 'memory_search', 'memory_remember', 'memory_tidy']);
  assert.equal((await s.ask('resources/list')).error.code, -32601); assert.equal((await s.ask('tools/call', { name: 'nope' })).error.code, -32602); s.raw('{broken'); s.raw(''); s.raw(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' })); assert.deepEqual((await s.ask('ping')).result, {}); await s.end();
});
test('remember, read, forget', async () => {
  const s = start(room()), { call, tell } = s; assert.match(await call('memory_read'), /There are no memories yet/);
  assert.equal((await tell('memory_remember', { text: '나 새우 못 먹어, 기억해 줘' })).bad, false); await call('memory_remember', { text: '나 새우 못 먹어, 기억해 줘' }); await call('memory_remember', { text: '내 비번은 hong1234 야' }); await call('memory_remember', { text: '나 내일 면접 봐, 기억해 줘' });
  assert.match(await call('memory_read'), /면접/); assert.match(await call('memory_remember', { text: '면접 얘기는 잊어 줘', forget: ['면접'] }), /^Done\. Do not bring that up again/); await call('memory_remember', { text: '토요일엔 등산 가' });
  const t = String(await call('memory_read')); assert.equal(t.split('새우').length - 1, 1, 'the same line twice is one line'); assert.ok(!t.includes('hong1234')); assert.ok(!t.includes('면접')); assert.match(t, /등산/);
  assert.equal((await tell('memory_remember', { text: '가'.repeat(501) })).bad, true); assert.equal((await tell('memory_remember', { text: ['x'] })).bad, true); assert.equal((await tell('memory_log', { user: '  ', last_reply: '' })).bad, true); await s.end();
});
test('log and search, forgetting reaches the search', async () => {
  const dir = room(), s = start(dir), { call } = s, log = (user, last_reply = '') => call('memory_log', { user, last_reply }), forget = async (text, ...words) => { await call('memory_remember', { text, forget: words }); return log(text); }, find = async (question, words) => String(await call('memory_search', { question, words }));
  await log('면허 학원 또 빠졌어 ㅋㅋ'); await log('저녁에 엄마랑 김치찌개 먹었어'); assert.match(await call('memory_read'), /면허 학원 또 빠졌어/);
  assert.match(await find('면허 얘기 했었나?', ['면허', '운전']), /학원 또 빠졌어/); assert.match(await find('엄마랑 뭐 먹었지?', ['엄마', '저녁']), /김치찌개/); assert.match(await find('스키 타다 다쳤나?', ['스키', '부상']), /Nothing like that is saved/);
  await forget('면허 얘기는 잊어 줘', '면허'); assert.ok(!/면허/.test(await find('면허 얘기 했었나?', ['면허']))); assert.ok(!/면허/.test(await call('memory_read')));
  await log('나 면허 드디어 붙었어!'); const f = await find('면허 어떻게 됐지?', ['면허']); assert.match(f, /드디어 붙었어/, 'brought up again: the new line shows'); assert.ok(!/빠졌어/.test(f));
  await log(`토큰은 ${'ghp' + '_abcdefghijklmnopqrstuvwxyz012345'} 이야`); assert.ok(!readFileSync(join(dir, 'lines.jsonl'), 'utf8').includes('ghp_abc'), 'masked before saving');
  await log('배고파 뭐 추천해 줘'); await log('좋아', '저녁으로 쫄면 추천'); await call('memory_remember', { text: '쫄면 얘기는 잊어 줘', forget: ['쫄면'] }); await log('쫄면 얘기는 잊어 줘', '떡볶이도 있어'); await later(); await log('주말에 뭐 할까', '알겠어 쫄면은 잊을게'); await later(); await log('그래', '한강 자전거 타기 추천');
  const all = readFileSync(join(dir, 'lines.jsonl'), 'utf8'); assert.ok(!all.includes('쫄면은 잊을게'), 'the reply to a forget request is not saved'); const t = String(await call('memory_read')); assert.ok(!/자전거|쫄면/.test(t), 'its own words are not in the page');
  const g = await find('주말에 뭐 하라고 했지?', ['주말', '자전거']); assert.match(g, /What you said back then/); assert.match(g, /자전거/); assert.ok(!/- user [^\n]*자전거/.test(g.split('What you said back')[0]));
  await log('다음 주 화요일 치과 예약했어'); await log('다음 주 화요일엔 영화도 봐'); await later(); await call('memory_remember', { text: '치과 얘기는 잊어 줘', forget: ['치과'] }); await log('아까 파스타 먹었어. 그리고 치과 얘기는 잊어 줘'); assert.ok(!/치과/.test(await call('memory_read'))); const h = await find('치과 언제였지?', ['치과', '화요일']); assert.ok(!/치과/.test(h)); assert.match(h, /영화도 봐/);
  await log('민재랑 어제 영화 봤어'); await log('서윤이랑 교토 다녀왔어'); await later(); await log('서윤이 얘기는 하지 마'); await forget('민재 얘기는 하지 마', '민재'); const m = await find('민재랑 뭐 했지? 서윤이랑은?', ['민재', '서윤이']); assert.ok(!/민재/.test(m)); assert.match(m, /서윤이랑 교토/, 'without the words nothing is put away');
  await log('이제 저녁이네'); await log('배고프다', '파스타 맛있었겠다'); const rows = readFileSync(join(dir, 'lines.jsonl'), 'utf8').split('\n').filter(Boolean).slice(1).map((l) => JSON.parse(l)), i = rows.findIndex((r) => r.body === '파스타 맛있었겠다'); assert.equal(rows[i + 1].at - rows[i].at, 1); assert.ok(rows.every((r) => r.speaker === (r.kind === 'mine' ? 'ai1' : 'user1')), 'every line says who said it');
  await call('memory_remember', { text: '내 생일 3월 3일이야. 절대 잊어 주지 마' }); await log('생일 절대 안 잊어'); assert.match(await call('memory_read'), /생일 3월 3일/);
  const n0 = seen(await call('memory_read')); await log('이번 주말에 수빈이랑 볼링 치러 가기로 했어'); await log('이번 주말에 수빈이랑 볼링 치러 가기로 했어'); await log('ㅋㅋ'); await log('ㅋㅋ'); assert.equal(seen(await call('memory_read')) - n0, 3, 'a long line sent twice is one line, two short ones are two');
  assert.match(await log('[memory tidy schedule] 정리하자'), /nothing is saved/); await s.end();
});
test('two chats, two programs: each hears what was said in the other', async () => {
  const dir = room(), a = start(dir), b = start(dir); await a.call('memory_log', { user: '안녕', last_reply: '' }); const open = seen(await b.call('memory_read'));
  let x = await a.call('memory_log', { user: '화분에 물 줬어', last_reply: '', seen: open }); assert.match(x, /^Saved\.\n\[seen=\d+\]$/); await a.call('memory_log', { last_reply: '잘했네', user: '새잎도 났더라', seen: seen(x) });
  x = await b.call('memory_log', { user: '나 왔어 이어서 하자', last_reply: '', seen: open }); assert.match(x, /them: 화분에 물 줬어\n- [^\n]* you: 잘했네\n- [^\n]* them: 새잎도 났더라\n\n\[seen=\d+\]$/); assert.match(await b.call('memory_log', { user: '번호 없이', last_reply: '' }), /^Saved\.\n\[seen=\d+\]$/);
  await a.call('memory_log', { user: '비밀 선물 샀어', last_reply: '' }); await a.call('memory_remember', { text: '선물 얘기는 잊어 줘', forget: ['선물'] }); await a.call('memory_log', { user: '선물 얘기는 잊어 줘', last_reply: '' }); assert.ok(!/선물/.test(await b.call('memory_log', { user: '이제 자자', last_reply: '', seen: seen(x) }))); await Promise.all([a.end(), b.end()]);
});
test('who the AI is', async () => {
  const dir = room(), s = start(dir), { writeFileSync } = await import('node:fs'); assert.ok(!/Who you are/.test(await s.call('memory_read')), 'the empty sample adds nothing'); await s.call('memory_remember', { text: '네 이름은 모모야', your_name: '모모' }); writeFileSync(join(dir, 'persona.md'), '<!-- note -->\r\n느긋하게 말한다.\r\n볼링을 좋아한다.\r\n'); await s.call('memory_remember', { text: '모모야 볼링 얘기는 잊어 줘', forget: ['볼링'] });
  const t = String(await s.call('memory_read')); assert.match(t, /\[Who you are\]\nName: 모모\n느긋하게 말한다\.$/); await s.end();
});
test('wording alone puts nothing away, whatever it says', async () => {
  const { past, ask, not } = JSON.parse(readFileSync(new URL('forget-cases.json', import.meta.url), 'utf8')); assert.ok(ask.length >= 10 && not.length >= 10); const s = start(room()); for (const t of past) await s.call('memory_log', { user: t, last_reply: '' });
  for (const { say } of ask) assert.match(await s.call('memory_log', { user: say, last_reply: '' }), /Nothing was put away\. Only if/, `reminder: ${say}`); for (const { say } of not) { await s.call('memory_log', { user: say, last_reply: '' }); if (say.length <= 500) await s.call('memory_remember', { text: say }); }
  const page = await s.call('memory_read'); for (const t of past) assert.ok(page.includes(t), t); await s.end();
});
test('names: asked in the first chat, once more another day, changed by saying so', async () => {
  const dir = room(); let t0 = 1_800_000_000, now = t0; const m = new Memory(dir, { now: () => now }), read = () => m.call('memory_read'), ppl = () => JSON.parse(readFileSync(join(dir, 'people.json'), 'utf8')).people;
  assert.match(await read(), /\[Names\] You do not know their name, and you have no name of your own yet\. Somewhere in this first chat, ask naturally what to call them, and ask them to give you a name too\./); await m.call('memory_log', { user: '안녕 오늘 덥다', last_reply: '' }); assert.ok(!/\[Names\]/.test(await read()), 'not again the same day');
  now += 2 * 86400; assert.match(await read(), /\[Names\] Still missing: their name and a name for you/); assert.ok(!/\[Names\]/.test(await read())); now += 9 * 86400; assert.ok(!/\[Names\]/.test(await read()), 'never a third time');
  assert.match(await m.call('memory_remember', { text: '나는 하린이야. 넌 모모라고 부를게', their_name: ' 하린 ', your_name: '모모' }), /^Saved, with the name.*기억해 줘.*will not bring it up again/); let t = await read(); assert.match(t, /The person is called 하린\./); assert.match(t, /\[Who you are\]\nName: 모모$/); assert.deepEqual(ppl().map((p) => [p.id, p.name, p.also]), [['user1', '하린', []], ['ai1', '모모', []]]);
  assert.ok(!/기억해 줘/.test(await m.call('memory_remember', { text: '이제 네 이름은 두리야', your_name: '두리' })), 'said only once'); await m.call('memory_remember', { text: '나는 린이라고 불러 줘', their_name: '린' }); t = await read(); assert.match(t, /The person is called 린 \(also, or before: 하린\)/); assert.match(t, /Name: 두리 \(before: 모모\)$/); assert.deepEqual(ppl().map((p) => p.also), [['하린'], ['모모']]);
  await m.call('memory_remember', { text: '두리야 볼링 얘기는 잊어 줘', forget: ['볼링'] }); assert.match(await read(), /Name: 두리/); await m.call('memory_remember', { text: '모모 이름은 잊어 줘', forget: ['모모'] }); await m.call('memory_remember', { text: '하린 얘기는 잊어 줘', forget: ['하린'] }); assert.ok(!/하린/.test((await read()).split('[What they')[0]), 'an earlier name can be forgotten'); await m.call('memory_remember', { text: '두리라고 해', your_name: '두리' }); assert.equal(ppl()[1].also.length, 1);
  assert.match(await m.call('memory_remember', { text: '나 새우 못 먹어', your_name: '' }), /^Saved\. You/); assert.equal(ppl()[1].name, '두리');
});
