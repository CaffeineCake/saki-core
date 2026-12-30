// A friend that remembers, in the terminal. Nothing to install: Node 20 or newer, and your own Claude API key (each message costs a little; so does /tidy, about ten calls)
//   ANTHROPIC_API_KEY=…  node examples/chat/chat.mjs      type to talk · /tidy tidies the finished days · /quit
import { spawn } from 'node:child_process'; import { readFileSync } from 'node:fs'; import { createInterface } from 'node:readline'; import { fileURLToPath } from 'node:url';
const { ANTHROPIC_API_KEY: AI_KEY, ANTHROPIC_BASE_URL: AI_URL = 'https://api.anthropic.com', MODEL = 'claude-opus-5-6' } = process.env;
if (!AI_KEY) { console.error('Set ANTHROPIC_API_KEY first.'); process.exit(1); }

// ── The memory: started on any free port, closed when this program ends
const program = spawn(process.execPath, [fileURLToPath(new URL('../../server/http.mjs', import.meta.url))], { env: { ...process.env, ANTHROPIC_API_KEY: '', SAKI_CORE_API_PORT: '0' }, stdio: ['ignore', 'pipe', 'inherit'] });
const ready = await new Promise((ok, no) => { program.stdout.once('data', (d) => ok(JSON.parse(d))); program.once('exit', () => no(new Error('The memory did not start.'))); });
const KEY = process.env.SAKI_CORE_API_KEY || readFileSync(ready.key_file, 'utf8').trim(), ROOM = 'me'; // one room = one person and one character. In a game your server picks it from who is logged in
async function memory(what, body = {}) {
  const r = await fetch(`${ready.url}/v1/${ROOM}/${what}`, { method: 'POST', headers: { authorization: `Bearer ${KEY}`, 'content-type': 'application/json' }, body: JSON.stringify(body) }), v = await r.json();
  for (const n of v.notes ?? []) console.log(`(memory: ${n})`); return v; // { ok, text, … }. If ok is false, text says why
}

// ── The AI
async function ai(request) {
  const r = await fetch(`${AI_URL}/v1/messages`, { method: 'POST', headers: { 'x-api-key': AI_KEY, 'anthropic-version': '2023-06-01', 'anthropic-beta': 'server-side-fallback-2026-07-01', 'content-type': 'application/json' }, body: JSON.stringify({ model: MODEL, max_tokens: 16000, fallbacks: 'default', ...request }) });
  const v = await r.json(); if (!r.ok) throw new Error(`The AI answered ${r.status}: ${v.error?.message ?? ''}`); return v;
}
const words = { type: 'array', items: { type: 'string' } }, name = { type: 'string' };
const TOOLS = [
  { name: 'memory_search', description: 'Look back for something they or you said before that is not in front of you. Try it before saying you do not remember. If nothing fits, you do not remember.', input_schema: { type: 'object', properties: { question: { type: 'string' }, words: { ...words, description: '1 to 10 short words to look for, in their language, with similar ones too' } }, required: ['question', 'words'] } },
  { name: 'memory_remember', description: 'Only when they ask you to remember something, ask you to forget it or not to bring it up (fill forget), take that back (fill remember_again), or tell you their name or give you one. Without forget nothing is put away, so do not say you will not bring it up.', input_schema: { type: 'object', properties: { text: { type: 'string', description: 'Their own words, unchanged' }, forget: { ...words, description: 'The words that find what to put away, copied from what they said about it, as narrow as the topic' }, remember_again: { ...words, description: 'The words that may come up again; ["*"] = their last request' }, their_name: name, your_name: name }, required: ['text'] } },
];
const said = (v) => v.content.filter((b) => b.type === 'text').map((b) => b.text).join('\n').trim();

const start = await memory('read'); let { seen } = start, aside = ''; // what is remembered goes into the system prompt once, at the start of a chat
const system = `You are a close friend of this person. Talk briefly and casually, in their language. What is below is your memory of them: simply know it, do not recite it.\n\n${start.text}`, messages = [];
async function talk(user) {
  const from = messages.length; try { await turn(user); } catch (e) { messages.length = from; throw e; } // a turn that failed is taken back whole
}
async function turn(user) {
  messages.push({ role: 'user', content: user }); if (aside) messages.push({ role: 'system', content: aside }); let v;
  for (;;) {
    v = await ai({ system, messages, tools: TOOLS, cache_control: { type: 'ephemeral' } }); if (v.stop_reason === 'refusal') throw new Error('The AI declined to answer.'); messages.push({ role: 'assistant', content: v.content }); if (v.stop_reason !== 'tool_use') break;
    messages.push({ role: 'user', content: await Promise.all(v.content.filter((b) => b.type === 'tool_use').map(async (b) => { const m = await memory(b.name.replace('memory_', ''), b.input); return { type: 'tool_result', tool_use_id: b.id, content: m.text, is_error: !m.ok }; })) });
  }
  const reply = said(v); aside = ''; console.log(`\n${reply || '(no answer)'}\n`);
  const m = await memory('log', { user, reply, seen }); if (m.ok) ({ seen, text: aside } = m); else console.log(`(not saved: ${m.text})`); // this turn: what they said, then what was answered. text is for the AI, with their next message
}
// Every step is a question of its own, without the chat around it
async function tidy() { let m = await memory('tidy'); while (m.state === 'step') { process.stdout.write('.'); m = await memory('tidy', { batch: m.batch, answer: said(await ai({ messages: [{ role: 'user', content: m.text }] })) || '-' }); } console.log(`\n${m.text}\n`); }

const lines = createInterface({ input: process.stdin }); console.log('Say something. (/tidy, /quit)');
for await (const line of lines) { const t = line.trim(); if (t === '/quit') break; try { if (t === '/tidy') await tidy(); else if (t) await talk(t); } catch (e) { console.log(`(${e.message})`); } }
lines.close(); program.kill();
