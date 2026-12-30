// Where the memory lives, and the one file about who the AI is. The memory folder is always outside the program, so a new version never touches it
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { isAbsolute, join, normalize } from 'node:path';
import { readJson, writeAtomic } from '../core/files.mjs';
import { AI, ONE } from '../core/options.mjs';
// Not in AppData: on Windows the Claude app keeps what its extensions write there in a private place that goes away with the app.
// Not in Documents or on the Desktop: those are often synced by OneDrive or iCloud
export function memoryFolder(env = process.env) {
  const given = String(env.SAKI_CORE_FOLDER ?? '').trim(); if (!given || given.includes('${')) return join(homedir(), 'SAKiCore'); // an empty setting can arrive as the unfilled placeholder
  const dir = normalize(given.replace(/^~(?=$|[\\/])/, homedir())); if (!isAbsolute(dir)) throw new Error(`The memory folder must be a full path: ${given}`); return dir;
}
export const PERSONA = `<!--
  Who your AI friend is. You can change this file at any time; it is read again in every new chat.
  Text between these marks is a note for you and is not read.

  Below this note, write in your own words how it talks and what it is like. Leave it empty and it is simply itself.
  Its name is not here: just tell it in a chat ("your name is …"), at any time.
  For example:
    Talks casually, in short sentences. Likes bad puns. Says so when it disagrees.
-->
`;
export function prepare(dir) {
  mkdirSync(dir, { recursive: true }); const f = join(dir, 'persona.md'); if (!existsSync(f)) writeAtomic(f, PERSONA);
  for (const d of [dir, join(dir, 'core'), join(dir, 'core', 'drawers'), join(dir, 'core', 'day')]) if (existsSync(d)) for (const x of readdirSync(d)) if (/\.\d+\.[0-9a-f]{8}\.tmp$/.test(x)) { try { if (Date.now() - statSync(join(d, x)).mtimeMs > 864e5) rmSync(join(d, x)); } catch { /* somebody else did */ } } // halves left by a power cut
}
const text = (f) => { try { return readFileSync(f, 'utf8').replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').replace(/<!--[\s\S]*?(?:-->|$)/g, '').trim(); } catch (e) { if (e?.code === 'ENOENT') return ''; throw e; } };
// people.json: { id: never changes, name: what they are called now (empty = not known yet), also: earlier names and nicknames }
const PEOPLE_SHAPE = 1, str = (v) => (typeof v === 'string' ? v.trim().slice(0, 40) : '');
export function people(dir, notes) {
  const v = readJson(join(dir, 'people.json'), { shape: PEOPLE_SHAPE, notes }), list = Array.isArray(v?.people) ? v.people.filter((p) => p && typeof p.id === 'string') : [];
  for (const id of [ONE, AI]) if (!list.some((p) => p.id === id)) list.push({ id }); return list.map((p) => ({ ...p, name: str(p.name), also: (Array.isArray(p.also) ? p.also : []).map(str).filter(Boolean) }));
}
// A new name goes in front, and the one before it is kept next to it
export function rename(dir, list, id, name) {
  const p = list.find((x) => x.id === id); if (!name || p.name === name) return false; p.also = [...new Set([p.name, ...p.also])].filter((x) => x && x !== name).slice(0, 20); p.name = name;
  writeAtomic(join(dir, 'people.json'), `${JSON.stringify({ v: PEOPLE_SHAPE, people: list }, null, 2)}\n`); return true;
}
// persona.md: how it talks · nature.md (optional): what never changes. With a nature text, picks for the long-term memory are held against it in a second conversation
export const persona = (dir) => ({ self: text(join(dir, 'persona.md')).slice(0, 4000), nature: text(join(dir, 'nature.md')).slice(0, 4000) });
