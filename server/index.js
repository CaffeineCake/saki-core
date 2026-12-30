// SAKi Core as a local MCP server: one JSON message per line on stdin and stdout. It opens no network connection and starts no other program
import { readFileSync } from 'node:fs';
import { memoryFolder } from './folder.mjs';
import { codeOf, explain } from './faults.mjs';
import { Memory, Say } from './memory.mjs';
import { INSTRUCTIONS, TOOLS } from './texts.mjs';
const { version } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')), VERSIONS = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'];
let memory = null; const send = (m) => process.stdout.write(`${JSON.stringify(m)}\n`);
const where = () => { try { return ` The memory folder is ${memoryFolder()}. Tell the person in plain words.`; } catch { return ' Tell the person in plain words.'; } };
async function answer(m) {
  if (!m || typeof m !== 'object' || Array.isArray(m) || typeof m.method !== 'string') return m && typeof m === 'object' && ('result' in m || 'error' in m) ? null : { jsonrpc: '2.0', id: null, error: { code: -32600, message: 'Invalid Request' } };
  if (m.id === undefined) return null; const ok = (result) => ({ jsonrpc: '2.0', id: m.id, result }), fail = (code, message) => ({ jsonrpc: '2.0', id: m.id, error: { code, message } });
  if (m.method === 'initialize') return ok({ protocolVersion: VERSIONS.includes(m.params?.protocolVersion) ? m.params.protocolVersion : '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'saki-core', title: 'SAKi Core', version }, instructions: INSTRUCTIONS });
  if (m.method === 'ping') return ok({}); if (m.method === 'tools/list') return ok({ tools: TOOLS }); if (m.method !== 'tools/call') return fail(-32601, 'Method not found');
  const name = m.params?.name, args = m.params?.arguments; if (!TOOLS.some((t) => t.name === name)) return fail(-32602, 'Unknown tool');
  try { memory ??= new Memory(memoryFolder()); return ok({ content: [{ type: 'text', text: await memory.call(name, args && typeof args === 'object' && !Array.isArray(args) ? args : {}) }], isError: false }); }
  catch (e) { // what was said is never written to the app's log, only the kind of fault
    if (!(e instanceof Say)) process.stderr.write(`saki-core: ${name}: ${codeOf(e)}\n`);
    return ok({ content: [{ type: 'text', text: explain(e, where()) }], isError: true });
  }
}
process.stdout.on('error', () => process.exit(0));
// Lines end with \n and nothing else: pasted text can hold other line marks (U+2028), and those are part of what was said
let rest = ''; const lines = (d) => { const all = (rest + d).split('\n'); rest = all.pop(); for (const l of all) take(l); };
process.stdin.setEncoding('utf8').on('data', lines).on('end', () => { if (rest.trim()) lines('\n'); });
async function take(line) { if (!line.trim()) return; let m; try { m = JSON.parse(line); } catch { return send({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }); } const out = await answer(m); if (out) send(out); }
