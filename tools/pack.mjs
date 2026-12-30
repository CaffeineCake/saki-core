// Makes dist/saki-core-<version>.mcpb (a zip) without installing anything: node tools/pack.mjs
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'; import { join } from 'node:path'; import { fileURLToPath } from 'node:url'; import { deflateRawSync } from 'node:zlib';
const ROOT = fileURLToPath(new URL('..', import.meta.url)), read = (f) => readFileSync(join(ROOT, f)), { name, version } = JSON.parse(read('manifest.json'));
for (const f of ['package.json', 'core/package.json']) if (JSON.parse(read(f)).version !== version) throw new Error(`${f} has another version than manifest.json`);
// server/http.mjs is for programs, not for the Claude app: the package opens no port. core/cli.mjs is for the tests
const walk = (d) => readdirSync(join(ROOT, d), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(`${d}/${e.name}`) : [`${d}/${e.name}`])), files = ['manifest.json', 'package.json', 'README.md', 'LICENSE', ...walk('core').filter((f) => f !== 'core/cli.mjs'), ...walk('server').filter((f) => f !== 'server/http.mjs')].sort((a, b) => (a === 'manifest.json' ? -1 : b === 'manifest.json' ? 1 : a < b ? -1 : 1));
const TABLE = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; }), crc = (b) => { let c = 0xffffffff; for (const x of b) c = TABLE[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const parts = [], dir = []; let at = 0;
for (const f of files) {
  const raw = Buffer.from(read(f).toString('utf8').replace(/\r\n/g, '\n')), body = deflateRawSync(raw, { level: 9 }), path = Buffer.from(f), head = Buffer.alloc(26);
  head.writeUInt16LE(20, 0); head.writeUInt16LE(0x0800, 2); head.writeUInt16LE(8, 4); head.writeUInt16LE(0, 6); head.writeUInt16LE(0x21, 8); head.writeUInt32LE(crc(raw), 10); head.writeUInt32LE(body.length, 14); head.writeUInt32LE(raw.length, 18); head.writeUInt16LE(path.length, 22); // no real dates: the same files always give the same package
  const start = at, local = Buffer.concat([Buffer.from('PK\x03\x04', 'latin1'), head, path, body]); parts.push(local); at += local.length;
  const tail = Buffer.alloc(14); tail.writeUInt32LE((0o100644 << 16) >>> 0, 6); tail.writeUInt32LE(start, 10); dir.push(Buffer.concat([Buffer.from('PK\x01\x02\x14\x03', 'latin1'), head, tail, path]));
}
const list = Buffer.concat(dir), end = Buffer.alloc(18); end.writeUInt16LE(files.length, 4); end.writeUInt16LE(files.length, 6); end.writeUInt32LE(list.length, 8); end.writeUInt32LE(at, 12);
const out = join(ROOT, 'dist', `${name}-${version}.mcpb`); mkdirSync(join(ROOT, 'dist'), { recursive: true }); writeFileSync(out, Buffer.concat([...parts, list, Buffer.from('PK\x05\x06', 'latin1'), end])); console.log(`${out} (${files.length} files)`);
