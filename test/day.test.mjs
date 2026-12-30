// One day after another through the core: every kind of step, with made-up answers in place of a real AI
import assert from 'node:assert/strict'; import { spawnSync } from 'node:child_process'; import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'; import { tmpdir } from 'node:os'; import { join } from 'node:path'; import { fileURLToPath } from 'node:url';
const DOOR = fileURLToPath(new URL('../core/cli.mjs', import.meta.url)), DAY = 864e5, NATURE = '깎아내리는 얘기엔 끼지 않는다.';
function room() {
  const dir = join(mkdtempSync(join(tmpdir(), 'day-')), 'memory'), lines = []; let id = 0;
  const kst = (d, h, m = 0) => Date.parse(`${d}T${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:00+09:00`);
  const say = (d, h, m, who, text, forget) => { lines.push({ id: ++id, who, text, at: kst(d, h, m), forget }); return `r${id}`; };
  const call = (q) => { const r = spawnSync(process.execPath, [DOOR], { input: JSON.stringify({ op: 'day', tz: 540, name: '모모', nature: NATURE, self: '성격 글', gap: 0, add: lines.filter((l) => l.who === 'user').map((l) => ({ ref: l.id, text: l.text, at: l.at, forget: l.forget })), mine: lines.filter((l) => l.who === 'ai').map((l) => ({ ref: `m${l.id}`, text: l.text, at: l.at })), ...q }), env: { ...process.env, SAKI_CORE_DIR: dir }, encoding: 'utf8' }); const j = JSON.parse(r.stdout || '{}'); assert.ok(j.ok, `door: ${j.error} ${r.stderr}`); return j.day; };
  return { dir, lines, say, call, cut: (i) => { const k = lines.findIndex((l) => `r${l.id}` === i); lines.splice(k, 1); } };
}
// A stand-in for the AI: one function for each kind of step. None = an empty answer
function talk(r, brain, { stopAt = null } = {}) { const log = []; return go(r, brain, stopAt, log); }
function go(r, brain, stopAt, log) { let a = r.call({ action: 'take' }); for (let i = 0; i < 60; i++) { if (a.done !== undefined || !a.batch) return { end: a.done ?? a.how, log, last: a }; log.push(a.kind); if (stopAt === a.kind) return { end: '끊김', log, last: a }; a = r.call({ action: 'put', batch: a.batch, answer: JSON.stringify(brain[a.kind]?.(a) ?? {}) }); } throw new Error('안 끝남'); }
const row = (x) => ({ section: 'person', kind: 'fact', asked: false, joke: false, hard: false, differed: false, work: false, dev: false, advice: false, firstMeet: false, plan: false, date: null, short: null, accepted: null, replaces: [], first: x.sources[0], ...x });
const idOf = (a, word) => a.input.match(new RegExp(`^(?:- add )?(m\\d+) [^\\n]*${word}`, 'm'))?.[1];
{
  const r = room(), D1 = '2026-12-15', D2 = '2026-12-16', D3 = '2026-12-17';
  r.say(D1, 20, 0, 'user', '나는 하린이야'); r.say(D1, 20, 1, 'ai', '반가워 하린'); const cat = r.say(D1, 20, 2, 'user', '고양이 두부 키워'), curse = r.say(D1, 20, 3, 'ai', '그 과장 진짜 염치없는 놈이네'); r.say(D1, 20, 4, 'user', '치과 가는 거 무서워');
  const say = [{ line: '하린의 이름은 하린이다.', kind: 'name', sources: ['r1'] }, { line: '하린은 고양이 두부를 키운다.', kind: 'relation', sources: ['r3'] }, { line: '모모는 과장을 염치없는 놈이라고 같이 욕했다.', section: 'self', kind: 'shared', sources: ['r4', 'r3'] }, { line: '하린은 치과 가는 걸 무서워한다.', kind: 'bond', sources: ['r5'] }, { line: '없는 근거 줄이다.', sources: ['r99'] }].map((x) => row(x));
  const brain = { 'tidy day': (a) => ({ new: a.input.includes('하린이야') ? say : [], important: ['r3'] }), 'look over': (a) => ({ looks: [...a.input.matchAll(/^(m\d+)/gm)].map((m) => ({ id: m[1], marks: ['feeling'] })) }),
    weigh: (a) => { const c = idOf(a, '욕했다'); return { add: c ? [{ id: c, why: '하린이 좋아해서', sources: [c] }] : [], drop: [] }; }, 'reason check': (a) => ({ only: [...a.input.matchAll(/^- (m\d+)/gm)].map((m) => m[1]) }), 'ask back': (a) => ({ answers: [...a.input.matchAll(/^- (m\d+)/gm)].map((m) => ({ id: m[1], like: true, words: '나도 화냈으니까' })) }),
    'nature check': (a) => ({ clash: a.input.includes('욕했다') ? [{ id: idOf(a, '욕했다'), cause: '깎아내림' }] : [], overall: null }), 'rewrite': (a) => ({ again: [{ id: idOf(a, '욕했다'), text: '과장 일에 모모도 하린만큼 화가 났다.', sources: [curse], why: '같이 화난 건 나니까' }] }) };
  // 1. First chat: ends after the weighing. What was picked is not in yet; names and who is who go in at once
  let t = talk(r, brain); assert.equal(t.end, 'next_chat'); assert.ok(!t.log.includes('nature check'), '고른 대화는 검사를 못 받음'); assert.match(t.last.block, /이름은 하린/); assert.match(t.last.block, /두부/); assert.ok(!/욕했다|없는 근거/.test(t.last.block));
  assert.deepEqual(t.log.slice(0, 2), ['tidy day', 'look over']); console.log('steps of the first conversation:', t.log.join(' → '));
  // Called again right away without the ticket: nothing is given until GAP has passed
  assert.equal(r.call({ action: 'take', gap: 6e5 }).done, 'pending');
  // 2. A new chat: check, turned down, written again. There is no new day, so the chat after that one looks at the new wording
  t = talk(r, brain); assert.deepEqual(t.log, ['nature check', 'rewrite']); assert.equal(t.end, 'next_chat'); assert.ok(!/욕했다|화가 났다/.test(t.last.block));
  t = talk(r, brain); assert.deepEqual(t.log, ['nature check', 'source check']); assert.equal(t.end, 'nothing'); assert.match(t.last.block, /모모도 하린만큼 화가 났다/); assert.ok(!/욕했다/.test(t.last.block));
  let look = r.call({ action: 'look' }).state; assert.ok(Object.values(look.line).some((m) => /욕했다/.test(m.line) && /화가 났다/.test(m.text)), '원래 줄은 그대로, 글만 붙음');
  // 3. The next day: cut off halfway, and a new chat carries on at once. Answers from the earlier chat are not taken. Meanwhile everything is as it was yesterday
  r.say(D2, 21, 0, 'user', '오늘 등산 갔어'); r.say(D2, 21, 1, 'ai', '좋았겠다'); const walk = 'r6';
  const b2 = { ...brain, 'tidy day': () => ({ new: [row({ line: '하린은 등산을 다녀와서 신났다.', kind: 'bond', sources: [walk] })] }), weigh: (a) => { const c = idOf(a, '등산'); return { add: [{ id: c, why: '신난 얘기라서', sources: [c] }] }; } }, before = r.call({ action: 'look' }).block;
  const cutAt = talk(r, b2, { stopAt: 'link' }); assert.equal(cutAt.end, '끊김'); assert.equal(r.call({ action: 'look' }).block, before, '끊기면 어제 것 그대로');
  const next = r.call({ action: 'take' }); assert.equal(next.kind, 'link', '받은 답까지는 남음'); assert.equal(r.call({ action: 'put', batch: cutAt.last.batch, answer: '{}' }).how, 'skipped', '앞 대화의 답은 안 받음');
  // An answer that cannot be read: the same step again, and after three the chat is over
  assert.equal(r.call({ action: 'put', batch: next.batch, answer: '글쎄' }).how, 'again'); r.call({ action: 'put', batch: next.batch, answer: '글쎄' }); assert.equal(r.call({ action: 'put', batch: next.batch, answer: '글쎄' }).how, 'gave_up');
  t = talk(r, b2); assert.equal(t.log[0], 'link'); assert.equal(t.end, 'next_chat');
  // 4. "Forget that" after the picking and before the check: the lines about to go in and the ones already there are gone at once
  r.say(new Date(Date.now() + 9 * 36e5).toISOString().slice(0, 10), 0, 1, 'user', '등산 얘기는 잊어 줘', ['등산']); r.say(new Date(Date.now() + 9 * 36e5).toISOString().slice(0, 10), 0, 2, 'user', '치과 얘기는 잊어 줘', ['치과']);
  t = talk(r, b2); assert.ok(!/등산|치과/.test(t.last.block), '잊어 준 줄은 안 들어옴'); assert.match(t.last.block, /두부/);
  // 5. Lines made from words that were deleted, and lines the person deleted
  const st = r.call({ action: 'look' }).state, name = Object.values(st.line).find((m) => /두부/.test(m.line)).num; assert.ok(!/두부/.test(r.call({ action: 'drop', id: name }).block), '지우면 바로');
  r.say(D3, 21, 0, 'user', '고양이 두부가 귀여워'); const b3 = { ...brain, 'tidy day': (a) => ({ new: a.input.includes('귀여워') ? [row({ line: '하린은 고양이 두부를 키우고 귀여워한다.', kind: 'relation', sources: ['r9'] })] : [] }), 'removed check': (a) => ({ same: [{ item: 'x1', line: [...a.input.split('[Memory lines]')[1].matchAll(/(m\d+)[^\n]*두부/g)].map((m) => m[1]) }] }), weigh: () => ({}) };
  for (let i = 0; i < 3; i++) t = talk(r, b3); assert.ok(!/두부/.test(t.last.block), '지운 줄은 다른 말로도 안 돌아옴: ' + t.last.block);
  assert.match(t.last.block, /이름은 하린/); assert.match(t.last.block, /화가 났다/);
  // 6. Lines deleted from the table and the memory folder made again: what came from them is gone too, the rest stays
  const steps = r.call({ action: 'look' }).state.steps.length; r.cut(curse); for (const x of ['drawers', 'inbox', 'sources.json']) rmSync(join(r.dir, x), { recursive: true }); assert.ok(!/화가 났다/.test(r.call({ action: 'take' }).block), '지운 말에서 나온 줄'); assert.match(r.call({ action: 'take' }).block, /이름은 하린/);
  assert.equal(r.call({ action: 'wipe' }).block, ''); assert.equal(r.call({ action: 'look' }).state, null);
  // 7. The line about 모모 that a rule picked at the very start is written again too, if the nature text turns it down
  const r2 = room(); r2.say(D1, 20, 0, 'user', '과장이 내 걸 가져갔어'); r2.say(D1, 20, 1, 'ai', '그 과장 진짜 염치없는 놈이네'); r2.say(D1, 20, 2, 'user', '같이 욕해 줘서 고마워');
  const b7 = { ...brain, 'tidy day': () => ({ new: [row({ line: '모모는 과장을 염치없는 놈이라고 같이 욕했다.', section: 'self', kind: 'shared', sources: ['r2', 'r1'], accepted: 'r3' })] }), weigh: () => ({}), 'rewrite': (a) => ({ again: [{ id: idOf(a, '욕했다'), text: '과장 일에 모모도 같이 화가 났다.', sources: ['r2'], why: '같이 화난 건 나니까' }] }) };
  t = talk(r2, b7); assert.ok(!/욕했다/.test(t.last.block), '모모 줄은 검사 전엔 안 보임'); t = talk(r2, b7); assert.deepEqual(t.log, ['nature check', 'rewrite']); t = talk(r2, b7); assert.match(t.last.block, /모모도 같이 화가 났다/);
  // 8. More memory than fits: a choice of it is shown. Open promises are always there, and an old line that was not shown is looked up by its search words and closed if its value has changed. "Forget that" leaves nothing out: it goes through all of it in parts
  const r3 = room(), old = ['하린은 라떼를 날마다 마신다.', '하린과 모모는 겨울에 바다에 가기로 했다.', ...Array.from({ length: 40 }, (_, i) => `하린은 ${i + 1}번째 화분에 물을 주고 이름을 붙였다.`)], seen = [], asks = [];
  old.forEach((x, i) => r3.say('2026-09-01', 10, i, 'user', x)); r3.say('2026-09-01', 10, 50, 'ai', '그래 겨울에 바다 가자'); for (let i = 0; i < 20; i++) r3.say('2026-12-01', 10, i, 'user', `오늘 ${i + 1}번째 책을 정리했어`);
  const w1 = { ...brain, 'nature check': () => ({}), weigh: () => ({}), 'tidy day': (a) => ({ new: a.input.includes('라떼를 날마다') ? old.map((x, i) => row({ line: x, sources: i === 1 ? ['r2', 'r43'] : [`r${i + 1}`], ...(i === 1 ? { section: 'both', kind: 'promise' } : {}) })) : a.input.includes('번째 책') ? Array.from({ length: 20 }, (_, i) => row({ line: `하린은 ${i + 1}번째 책을 책장에 꽂았다.`, sources: [`r${i + 44}`] })) : [] }) };
  const go3 = (b) => { const call = r3.call; return talk({ call: (q) => { const a = call({ ceil: 1500, ...q }); if (a.batch) { seen.push([a.kind, a.input.length]); asks.push(a); } return a; } }, b); };
  for (let i = 0; i < 4; i++) t = go3(w1); assert.equal(t.end, 'nothing'); asks.length = 0;
  { const f = join(r3.dir, 'day', 'state.json'), s = JSON.parse(readFileSync(f, 'utf8')); for (const k of ['clashed', 'joined', 'firmed']) delete s[k]; writeFileSync(f, JSON.stringify(s)); } // It also carries on from the progress an earlier version left
  const no = r3.say('2026-12-10', 21, 0, 'user', '나 커피 끊었어'); let find = null;
  t = go3({ ...w1, 'tidy day': (a) => { assert.ok(!a.input.includes('라떼'), '옛 줄은 안 보였음'); assert.match(a.input, /바다에 가기로/, '안 끝난 약속은 늘 보임'); assert.match(a.instruction, /"recall"/); return { new: [{ ...row({ line: '하린은 커피를 끊었다.', sources: [no] }), recall: ['라떼를 자주 마신다', '카페'] }] }; }, 'group': (a) => { const o = a.input.match(/^(m\d+) [^\n]*라떼/m)?.[1], n = a.input.match(/^(m\d+) [^\n]*커피를 끊/m)?.[1]; if (o && n) find = { old: o, new: n }; return { groups: [], turning: [], changed: find ? [find] : [] }; } });
  assert.ok(find, '찾을말로 옛 줄을 만남'); let kept = JSON.parse(readFileSync(join(r3.dir, 'day', 'state.json'), 'utf8')).longterm.mems; assert.ok(kept.find((m) => m.id === find.old).ended, '옛 값은 끝남'); assert.ok(!kept.find((m) => m.id === find.new).ended); assert.equal(kept.length, 63, '줄은 하나도 안 지워짐');
  asks.length = 0; r3.say('2026-12-11', 21, 0, 'user', '화분 얘기는 잊어 줘', ['화분']); go3(w1); go3(w1); const forget = asks.filter((a) => a.kind === 'forget linked'), all = new Set(forget.flatMap((a) => [...a.input.matchAll(/^(m\d+) /gm)].map((m) => m[1]))); assert.ok(forget.length > 1, '나눠서 물음'); assert.ok(kept.filter((m) => !/화분/.test(m.line) && !m.ended).every((m) => all.has(m.id)), '잊어 줘는 기억을 다 봄');
  // 9. A resolution kept again the next day becomes firm (the number is read even when it comes inside a list)
  const r4 = room(); r4.say(D1, 20, 0, 'user', '과장 욕 좀 해 줘'); r4.say(D1, 20, 1, 'ai', '난 앞으로 누구 욕은 안 할래'); r4.say(D2, 20, 0, 'user', '오늘은 욕해 줘'); const held = r4.say(D2, 20, 1, 'ai', '그래도 욕은 안 해');
  const b9 = { 'tidy day': (a) => ({ new: a.input.includes('안 할래') ? [row({ line: '모모는 앞으로 누구 욕도 안 하겠다고 했다.', section: 'self', kind: 'shared', sources: ['r2', 'r1'] })] : [] }), 'look over': () => ({ looks: [{ id: 'm1', marks: ['vow'] }] }), 'vow kept': () => ({ kept: [{ id: 'm1', sources: [held] }] }) };
  t = talk(r4, b9); assert.ok(t.log.includes('vow kept')); assert.equal(r4.call({ action: 'look' }).state.line.m1.firm, true, '이틀 지킨 다짐은 굳음');
  // 10. "From now on, do it like this": what the two agreed on and what to call each other go in at once, a dislike once it is said on another day (the very next one counts). Building the AI never goes in, not even as a promise
  const r6 = room(); for (const [i, x] of ['음성에선 크크로 웃어 줘', '린이라고 불러', '요약해 주는 거 별로야', '네 음성 코드 내일 고치자'].entries()) { r6.say(D1, 20, i * 2, 'user', x); r6.say(D1, 20, i * 2 + 1, 'ai', '응 그럴게'); }
  const about = ['요약', '화면이', '나눠'], b11 = { ...brain, weigh: () => ({}), 'nature check': () => ({}), 'look over': (a) => ({ looks: about.map((w) => ({ id: idOf(a, w), marks: ['advice', 'likes'] })).filter((x) => x.id) }), 'tidy day': (a) => (a.input.includes('또 요약') ? { again: about.map((w) => ({ id: idOf(a, w), first: 'r9' })) } : { new: [row({ line: '모모는 음성에선 크크로 웃기로 했다.', section: 'both', kind: 'promise', advice: true, short: '음성에선 크크로 웃기', sources: ['r1', 'r2'] }), row({ line: '린은 린이라고 불러 달라고 했다.', kind: 'name', advice: true, sources: ['r3'] }), row({ line: '린은 모모가 요약해 주는 걸 별로라고 했다.', advice: true, sources: ['r5'] }), row({ line: '둘은 음성 코드를 고치기로 했다.', section: 'both', kind: 'promise', advice: true, dev: true, sources: ['r7', 'r8'] }), row({ line: '린은 기억 화면이 복잡한 게 별로라고 했다.', kind: 'bond', advice: true, dev: true, sources: ['r7'] }), row({ line: '린은 모모 기억을 나눠 만드는 게 별로라고 했다.', advice: true, dev: true, sources: ['r7'] })] }) };
  const canPick = (w) => Object.values(r6.call({ action: 'look' }).state.line).some((m) => m.line.includes(w)); for (let i = 0; i < 2; i++) t = talk(r6, b11); assert.match(t.last.block, /크크로 웃기/); assert.match(t.last.block, /린이라고/); assert.ok(!/요약|코드/.test(t.last.block)); assert.ok(!canPick('요약'), 'a dislike said once is not even among the lines to choose from');
  r6.say(D2, 20, 0, 'user', '또 요약했네 별로라니까'); const b12 = { ...b11, weigh: (a) => ({ add: ['요약', '나눠', '코드'].map((w) => idOf(a, w)).filter(Boolean).map((c) => ({ id: c, why: '두 번이나 말해서', sources: [c] })) }) }; for (let i = 0; i < 2; i++) t = talk(r6, b12); assert.match(t.last.block, /요약해 주는 걸 별로/, 'said again the next day: it can be chosen'); assert.ok(!/코드|나눠/.test(t.last.block)); assert.ok(!canPick('나눠') && !canPick('화면이'), 'building the AI stays out');
  console.log('day steps: all as expected,', steps, 'steps');
}
