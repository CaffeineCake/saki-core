// What the AI answered is found with the line it answered, however much later it was saved
import test from 'node:test'; import assert from 'node:assert/strict'; import { mkdirSync, writeFileSync } from 'node:fs'; import { join } from 'node:path';
import { answers } from '../core/replies.mjs'; import { closeAll, room, start } from './help.mjs';
test.after(closeAll);
// Lines saved on earlier days: [days ago, seconds, kind, body, more]
function past(list) { const dir = room(), t0 = Math.floor(Date.now() / 1000); mkdirSync(dir, { recursive: true }); writeFileSync(join(dir, 'lines.jsonl'), `${[{ v: 1 }, ...list.map(([days, s, kind, body, more], i) => ({ id: i + 1, speaker: kind === 'mine' ? 'ai1' : 'user1', kind, at: t0 - days * 86400 + s, body, ...more }))].map((x) => JSON.stringify(x)).join('\n')}\n`); return dir; }
const yours = (t) => t.split('What you said back then')[1] ?? '';

test('a reply saved with the next message, also days later, comes with the line it answered', async () => {
  const s = start(past([
    [9, 0, 'talk', '주말에 볼 만한 거 추천해 줘'], [6, -1, 'mine', '그럼 바닷가 등대 산책 어때'], [6, 0, 'talk', '오늘은 좀 피곤하네'], [6, 59, 'mine', '일찍 자자'],
    [6, 60, 'talk', '저녁 메뉴 추천해 줘'], [6, 70, 'note', '매운 건 못 먹어'], [6, 99, 'mine', '맑은 우동이 좋겠다'], [6, 100, 'talk', '좋아 그걸로'],
  ])), find = async (question, words) => String(await s.call('memory_search', { question, words }));
  const a = await find('나한테 뭐 추천해 줬지?', ['추천']); assert.match(yours(a), /등대 산책/); assert.match(yours(a), /맑은 우동/, 'something was remembered in between'); assert.ok(!/일찍 자자/.test(a), 'the reply to another line does not come');
  const day = (re) => a.match(re)?.[1]; assert.equal(day(/- you \((\d{4}-\d\d-\d\d)\): "그럼 바닷가/), day(/- user \((\d{4}-\d\d-\d\d)[^)]*\): "주말에 볼/), 'with the day of the question, not of the next message');
  assert.ok(!/등대|우동/.test(a.split('What you said back then')[0]), 'kept apart from what the person said');
  await s.call('memory_log', { user: '심심한데 게임 하나 골라 줘' }); await s.call('memory_log', { user: '오 재밌겠다', last_reply: '별 모으는 퍼즐 해 봐' }); assert.match(yours(await find('무슨 게임 골라 줬더라?', ['게임'])), /별 모으는 퍼즐/); await s.end();
});

test('put away: the reply goes with it even without the word, and comes back with it. Later replies stay', async () => {
  const s = start(past([[5, 0, 'talk', '화요일에 치과 예약했어'], [5, 59, 'mine', '끝나면 얼음찜질 꼭 해'], [5, 60, 'talk', '응 알겠어'], [5, 119, 'mine', '간식은 푸딩으로 하자'], [4, 0, 'talk', '화분을 새로 샀어'], [4, 59, 'mine', '햇빛 드는 창가에 둬'], [4, 60, 'talk', '그럴게']])), find = async (question, words) => String(await s.call('memory_search', { question, words }));
  assert.match(await find('얼음찜질 하라고 했나?', ['얼음찜질']), /얼음찜질 꼭 해/); assert.match(await find('치과 어떻게 하랬지?', ['치과']), /얼음찜질/);
  await s.call('memory_remember', { text: '치과 얘기는 잊어 줘', forget: ['치과'] }); await s.call('memory_log', { user: '치과 얘기는 잊어 줘' });
  for (const [q, w] of [['얼음찜질 하라고 했나?', ['얼음찜질']], ['치과 어떻게 하랬지?', ['치과', '화요일', '예약']]]) assert.ok(!/얼음찜질|치과/.test(await find(q, w)), q);
  assert.match(await find('화분 어디 두라고 했지?', ['화분']), /창가에 둬/);
  await s.call('memory_log', { user: '방 정리 좀 도와줘' }); await s.call('memory_log', { user: '고마워', last_reply: '책상 서랍부터 비우자' }); assert.match(yours(await find('정리 뭐부터 하랬지?', ['정리'])), /책상 서랍/, 'the first reply after a request');
  await s.call('memory_remember', { text: '치과 다시 기억해', remember_again: ['치과'] }); assert.match(await find('치과 어떻게 하랬지?', ['치과']), /얼음찜질/); await s.end();
});

test('pairing by line number: messages in pieces, two chats, lines without a number', () => {
  const l = (...x) => x.map(([id, n, at, more]) => ({ id, n, at, more })), of = (live, mine) => Object.fromEntries([...answers(l(...live), l(...mine))].map(([k, v]) => [k, `${v.to.join()}/${v.near.join()}`]));
  assert.deepEqual(of([['a', 1, 0, true], ['b', 2, 0, true], ['c', 3, 0], ['d', 5, 9e6]], [['x', 4, 9e6 - 1], ['y', 6, 9.1e6]]), { x: 'a,b,c/a,b,c', y: 'd/d' }, 'a long message in three pieces');
  assert.deepEqual(of([['a', 1, 0], ['b', 3, 2e6], ['c', 5, 3e6]], [['r0', 2, 2e6 - 1], ['r1', 4, 3e6 - 1]]), { r0: 'a/a', r1: 'b/b' }, 'each message has its reply: nothing further is looked at');
  assert.deepEqual(of([['a', 1, 0], ['b', 2, 1e6], ['c', 4, 2e6], ['d', 6, 3e6], ['e', 8, 9e7]], [['ra', 3, 2e6 - 1], ['rb', 5, 3e6 - 1], ['rb2', 5.5, 3e6 - 1], ['rc', 7, 9e7 - 1], ['rd', 9, 9.1e7]]), { ra: 'b/b,a', rb: 'c/c,b', rb2: 'c/c,b', rc: 'd/d,c', rd: 'e/e' }, 'two chats taking turns: one message further, until much later');
  assert.deepEqual(of([['a', 1, 0], ['b', 2, 5e6]], [['x', 3, 6e6]]), { x: 'b/b,a' }, 'a chat that ended without its last reply does not take the next one');
  assert.deepEqual(of([['a', NaN, 7], ['b', NaN, 8]], [['x', NaN, 8], ['y', NaN, 9]]), { x: 'b/b' }, 'the same second'); assert.deepEqual(of([], [['x', 1, 1]]), {});
});
test('everything in the same second: only the reply to what was put away goes', async () => {
  const s = start(past([[3, 0, 'talk', '화요일에 치과 예약했어'], [3, 0, 'mine', '얼음찜질 해'], [3, 0, 'talk', '화분을 샀어'], [3, 0, 'mine', '창가에 둬'], [3, 0, 'talk', '고마워'], [3, 0, 'note', '치과 얘기는 잊어 줘', { forget: ['치과'] }], [3, 0, 'talk', '우산을 잃어버렸어'], [3, 0, 'mine', '접이식으로 사']])), find = async (question, words) => String(await s.call('memory_search', { question, words }));
  assert.match(yours(await find('우산 뭐 사랬지?', ['우산'])), /접이식/); assert.ok(!/얼음찜질/.test(await find('찜질?', ['얼음찜질']))); await s.end();
});
