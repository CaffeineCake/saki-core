// The tools over one memory folder. Every call holds the folder's lock from start to end, so two chats (or two apps) can never write at the same time
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { day, hits, run, standing } from '../core/door.mjs';
import { readJson, withLockAsync, writeAtomic } from '../core/files.mjs';
import { mask as maskAll } from '../core/mask.mjs';
import { AI, configure, ONE } from '../core/options.mjs';
import { localTime } from '../core/parts/time.js';
import { people, persona, prepare, rename } from './folder.mjs';
import { Lines } from './lines.mjs';
import * as T from './texts.mjs';
import { SAME, SOUNDS, SOUNDS_BACK, tight, wording } from './wording.mjs';
const LOG_MAX = 4000, LOG_PARTS = 3, LOG_DAY = 2000, NOTE_DAY = 100, DAY = 86400; // characters of one saved line · a longer message is saved as up to this many lines · saved lines and remembered lines in 24 hours
const LONG = 10; // a line longer than this, equal to the one before it within 10 minutes, was sent twice. Short ones ("ok", "ㅋㅋ") people really do repeat
const ACROSS_MAX = 2000, ACROSS_ROWS = 500, META_SHAPE = 1;
export class Say extends Error {} // a sentence for the AI, not a fault
export class Full extends Say {} // nothing was saved, because the most for 24 hours is reached

const chars = (s) => [...s], cut = (s, n) => (s.length <= n ? s : chars(s).slice(0, n).join('')), len = (s) => chars(s).length, flat = (s) => s.replace(/[\s\u0085]+/gu, ' ').trim(), str = (v) => (typeof v === 'string' ? v : '');
const pad = (n) => String(n).padStart(2, '0'), clock = (sec) => { const t = localTime(sec * 1000, 'local'); return `${t.year}-${pad(t.month)}-${pad(t.day)} ${pad(t.hour)}:${pad(t.minute)}`; };

export const mask = (t) => maskAll(t).text; // before anything is saved
// A long message in pieces of up to LOG_MAX characters, cut at a space when there is one near the end, so no word is torn. Everything up to LOG_PARTS × LOG_MAX fits
const pieces = (s) => { const out = []; let c = chars(s); for (let left = LOG_PARTS; left > 0 && c.length; left--) { let at = Math.min(LOG_MAX, c.length); if (at < c.length) for (let i = at, min = Math.max(at - 200, Math.min(at, c.length - (left - 1) * LOG_MAX)); i >= min; i--) if (/\s/u.test(c[i])) { at = i; break; } const p = c.slice(0, at).join('').trim(); if (p) out.push(p); c = chars(c.slice(at).join('').trimStart()); } return out; };

const WORDS = 12, wordList = (v) => [...new Set((Array.isArray(v) ? v : typeof v === 'string' ? [v] : []).filter((w) => typeof w === 'string').map((w) => cut(flat(mask(w)), 40)).filter((w) => /[\p{L}\p{N}]/u.test(w) || w === '*'))].slice(0, WORDS);

export class Memory {
  // plain: for the door that programs use (http.mjs). Numbers and states come next to the text instead of inside it, and a turn is handed over as (what they said, what was answered to it)
  // turn: runs the work once the folder is ours. With several folders in one process it must do one at a time, because the core keeps the name of the AI in one place (options.mjs); waiting for a folder is not part of it
  constructor(dir, { now = () => Math.floor(Date.now() / 1000), plain = false, turn = (f) => f() } = {}) { this.dir = dir; this.plain = plain; this.turn = turn; this.core = join(dir, 'core'); this.now = now; this.lines = new Lines(dir); this.queue = Promise.resolve(); this.notes = []; }
  // One call after another, in this process and across processes
  call(name, args = {}) {
    const work = async () => {
      prepare(this.dir);
      return withLockAsync(this.dir, () => this.turn(async () => {
        this.lines.refresh(); this.notes = []; this.lost = []; this.extra = {}; this.saved = readJson(join(this.dir, 'meta.json'), { shape: META_SHAPE, notes: this.notes }); await this.check(); this.know();
        const text = await this.tool(name, args), tell = [...this.lost, ...new Set(this.notes), ...(this.notes.length && !this.lost.length ? ['Nothing that was said is lost: it is all in lines.jsonl.'] : [])]; if (this.plain) return { text: text.trim(), ...this.extra, notes: tell }; return tell.length ? `${text}\n\n(Please tell the person: ${tell.join(' ')})` : text;
      }), 20_000, 'memory.lock');
    };
    const out = this.queue.then(work, work); this.queue = out.catch(() => {}); return out;
  }
  tool(name, a) {
    if (name === 'memory_read') return this.read(); // read and log on their own: for programs (http.mjs). The Claude app has memory_turn, which is both
    if (['memory_turn', 'memory_log', 'memory_remember'].includes(name) && this.tidyTalk(a.user ?? a.text)) return 'This is a tidying conversation, so nothing is saved. Just go on tidying.';
    if (name === 'memory_log') return this.log(a);
    if (name === 'memory_turn') return this.turnOf(a);
    if (name === 'memory_search') return this.search(a);
    if (name === 'memory_remember') return this.remember(a);
    if (name === 'memory_tidy') return this.tidy(a);
    throw new Say('Unknown tool');
  }
  mark(n) { if (!this.plain) return `[seen=${n}]`; this.extra.seen = n; return ''; } // up to which line this chat knows everything
  meta(change) { this.saved = { ...this.saved, ...change, v: META_SHAPE }; writeAtomic(join(this.dir, 'meta.json'), JSON.stringify(this.saved)); }
  // Is everything still there that was there last time? meta.json keeps the highest number given out (upto) and how many broken lines were already told
  async check() {
    if (!this.saved) { this.saved = { v: META_SHAPE }; if (existsSync(join(this.core, 'day', 'state.json'))) { const r = await day(this.core, { action: 'look' }); this.notes.push(...r.notes); this.saved.block = r.day.block ?? ''; } } // the lasting memories are kept in the core as well
    const upto = Math.max(this.saved.upto ?? 0, this.saved.coreUpto ?? 0), gone = upto - this.lines.last, bad = this.lines.bad - (this.saved.badTold ?? 0);
    if (gone > 0 && !this.saved.lostTold) { this.lost.push(T.LOST(gone)); this.meta({ upto, lostTold: true }); } else if (gone <= 0 && this.saved.lostTold) this.meta({ lostTold: false });
    if (bad !== 0) { if (bad > 0) this.lost.push(T.BROKEN(bad)); this.meta({ badTold: this.lines.bad }); }
  }
  add(items) { const ids = this.lines.add(items, Math.max(this.saved.upto ?? 0, this.saved.coreUpto ?? 0)); this.meta({ upto: this.lines.last }); this.stand(); return ids; }
  // The forget requests as they stand now. part = lines of talk that are the wording of a request, saved next to it by memory_log: they would name what was put away
  stand() { const said = this.lines.rows.filter((r) => r.kind !== 'mine'); this.st = standing(said); this.part = new Set(said.flatMap((r) => [...(r.asked != null ? [r.id] : []), ...(r.said != null ? [r.said] : [])])); }
  // The requests memory_remember saved just before this line of talk: remembered lines after the last ordinary line of talk, newest first. how = what wording() says; 0 = something was put away or taken back within the last minute, but this line is not surely the wording of it
  askedNow(line) {
    const out = [];
    for (const r of this.lines.rows.filter((x) => x.kind !== 'mine').slice(-12).reverse()) {
      if (r.kind === 'talk') { if (r.asked != null) continue; break; } if (!(r.forget || r.again || r.undo != null) || r.said != null || (r.forget && !this.req(r)) || this.lines.rows.some((x) => x.asked === r.id)) continue; // taken back in the meantime: this line asks anew
      const apart = Math.abs(this.now() - r.at), how = wording(r.body, r.forget ?? [], line, apart); if (how || apart <= 60) out.push({ id: r.id, body: r.body, forget: r.forget, words: r.forget ?? r.again ?? [], how });
    }
    return out;
  }
  request(r) { return this.st.of.has(r.id) || this.part.has(r.id); }
  req(r) { return this.st.of.get(r.id) ?? null; }
  // Who is who. A name they asked to forget is no longer shown among the earlier names
  know() {
    this.people = people(this.dir, this.notes); this.you = this.people.find((x) => x.id === AI); this.stand(); const gone = [...this.st.of.values()].flatMap((f) => f?.words ?? []).map((w) => w.toLowerCase()), show = (id) => { const p = this.people.find((x) => x.id === id); return { ...p, also: p.also.filter((n) => !gone.includes(n.toLowerCase())) }; };
    this.them = show(ONE); this.you = show(AI); const p = persona(this.dir), own = [this.you.name && T.YOUR_NAME(this.you), p.self].filter(Boolean).join('\n'); this.who = { nature: p.nature, self: own ? `[Who you are]\n${own}` : '' }; configure({ tz: 'local', name: this.you.name || 'Claude', also: this.you.also });
  }
  // In the first chat, and once more a day or more later
  askNames(first) {
    const you = !this.you.name, them = !this.them.name, now = this.now(), a = this.saved.askedNames ?? []; if (!you && !them) return '';
    if (first || !a.length) { if (!a.length) this.meta({ askedNames: [now] }); return `\n\n${T.ASK_NAMES(you, them)}`; }
    if (a.length > 1 || now - a[0] < DAY) return ''; this.meta({ askedNames: [a[0], now] }); return `\n\n${T.ASK_AGAIN(you, them)}`;
  }
  // The text of a schedule, with the mark or without it
  tidyTalk(t) { if (typeof t !== 'string') return false; if (t.includes(T.MARK)) return true; const bare = (s) => s.replace(/[^\p{L}\p{N}]+/gu, ''); return bare(t).startsWith(bare(T.ASK.replace(T.MARK, '')).slice(0, 30)); }

  // ── Read
  // What the person said after a line, without forget requests and without earlier lines on the same topic. words = everything asked to be forgotten there
  fresh(after) {
    let all = this.lines.rows.filter((r) => r.id > after && r.kind !== 'mine'); const cutAt = all.length - 500; if (cutAt > 0) all = [...all.slice(0, cutAt).filter((r) => r.kind === 'note').slice(-2000), ...all.slice(cutAt)]; // remembered lines are not cut off when there is a lot of talk
    const said = all.map((r) => this.req(r));
    return { rows: all.filter((r, i) => !this.request(r) && !said.some((f, k) => k > i && f && hits(r.body, f.words))), words: said.flatMap((f) => f?.words ?? []) };
  }
  tail(rows, max) { const out = []; let n = 0; for (const r of [...rows].reverse()) { const l = `- ${clock(r.at)}: ${cut(flat(r.body), 300)}`; if ((n += len(l) + 1) > max) break; out.push(l); } return out.reverse().join('\n'); } // the newest that fit, oldest first. Each on one line, so nothing they typed can look like a heading of this text
  // The long-term memory chosen while tidying. A forget request made after that works here at once
  block() { const b = str(this.saved.block), words = b ? this.fresh(this.saved.blockUpto ?? 0).words : []; return words.length ? b.split('\n').filter((l) => !l.startsWith('- ') || !hits(l, words)).join('\n') : b; }
  // save: what memory_turn does once the page is made, so the page holds everything up to this message and not the message itself
  read(save = () => this.mark(this.lines.last)) {
    const f = this.fresh(0), self = this.who.self.split('\n').filter((l, i) => i < (this.you.name ? 2 : 1) || !hits(l, f.words)).join('\n'), block = this.block(), end = () => { const last = save(); return `${this.plain ? '' : `\n\n${T.TAIL_NOTE}\n\n${last}`}${self ? `\n\n${self}` : ''}`; };
    if (!f.rows.length && !block) return `${T.NOTHING_YET}${this.them.name ? `\n\n${T.THEIR_NAME(this.them)}` : ''}${this.askNames(true)}${end()}`;
    const notes = f.rows.filter((r) => r.kind !== 'talk'), talk = f.rows.filter((r) => r.kind === 'talk');
    return `It is now ${clock(this.now())} (the time on this computer).${this.them.name ? ` ${T.THEIR_NAME(this.them)}` : ''}${block ? `\n\n${block}` : ''}${notes.length ? `\n\n[What they asked you to remember until just now. If it differs from the above, this is right]\n${this.tail(notes, 2000)}` : ''}${talk.length ? `\n\n[What the person said in your talks until just now, newest at the bottom. People and examples that were only inside work they asked for stay there unless they ask about it]\n${this.tail(talk, 3000)}` : ''}${this.askNames(false)}${end()}`;
  }

  // ── One turn of the Claude app: opening and saving are one call, because an app that only opens the memory leaves the message out (seen in the real app). Without a number from this chat, or without a previous reply (a new chat has none, whatever number it sends), it is the first call and brings the whole memory
  turnOf(a) {
    const n = Number(a.seen); if (n > 0 && n <= this.lines.last && str(a.last_reply).trim()) return this.log(a);
    return this.read(() => (str(a.user).trim() ? this.log({ ...a, seen: undefined }) : this.mark(this.lines.last))); // only a picture, say: nothing to save, but the memory opens
  }

  // ── Save
  // The numbers of the lines, if exactly this was the last thing saved (parts = the pieces of a long message). null = it is new, also when it is said again after it was put away
  repeated(kind, ...parts) {
    const last = this.lines.rows.filter((r) => r.kind === kind).slice(-parts.length); if (last.length < parts.length || last.some((r, i) => r.body !== parts[i])) return null; if (kind !== 'note' && ((parts.length === 1 && len(parts[0]) <= LONG) || this.now() - last[0].at >= SAME)) return null;
    return this.lines.rows.some((r) => r.id > last.at(-1).id && parts.some((p) => hits(p, this.req(r)?.words ?? []))) ? null : last.map((r) => r.id);
  }
  // A reply is not saved right after a forget request, or when it holds a word asked to be forgotten within a day ("sure, I'll forget the dentist" would save the dentist again)
  // If the line now being saved is the wording of that request, the reply came before it
  replyOk(reply, user = '') { const said = this.lines.rows.filter((r) => r.kind !== 'mine'); const l = said.at(-1); if (l && this.request(l) && !(l.forget && tight(user).includes(tight(l.body)))) return false; return !this.names(reply); }
  names(reply) { return this.lines.rows.filter((r) => r.kind !== 'mine' && r.at > this.now() - DAY).slice(-5000).some((r) => hits(reply, this.req(r)?.words ?? [])); }
  // plain: the request of this turn was saved just before it, so it is the last line now (a request moved behind an earlier message is not of this turn)
  replyOkAfter(reply) { const l = this.lines.rows.findLast((r) => r.kind !== 'mine'); return !(l?.kind === 'note' && this.request(l) && !(l.undo != null && l.forget)) && !this.names(reply); }
  // plain: the reply was given to this very line, so it is saved behind it; a request in this turn was saved before both, and then the reply to it is left out
  log(a) {
    const after = this.plain, all = mask(str(a.user ?? a.text).trim()), said = mask(flat(str(a.last_reply))), user = pieces(all), reply = pieces(said), put = { ids: [], user: user[0], reply: reply[0] ?? '' }, max = LOG_MAX * LOG_PARTS; if (!all) throw new Say('There is nothing to save.');
    const now = this.now(), end = (t) => { const x = `${t}${this.across(a.seen, put)}`; if (after) Object.assign(this.extra, { lines: put.ids, cut: [len(all) > max && 'user', len(said) > max && 'reply'].filter(Boolean) }); return x; };
    const made = this.askedNow(all), sent = after ? this.turnAgain(user, reply) : null; if (!sent && this.lines.rows.filter((r) => r.kind === 'talk' && r.at > now - DAY).length >= LOG_DAY) { const no = 'Not saved: too much was saved in the last 24 hours. Tell them.'; if (after) throw new Full(no); return end(no); }
    const again = after ? null : this.repeated('talk', ...user); if (sent) { put.ids = [...sent.ids, ...(sent.reply && this.replyOkAfter(said) ? this.add(reply.map((x) => ({ kind: 'mine', at: now, body: x }))) : [])]; return end(''); } if (again && user.length > 1) { put.ids = again; return end('Saved.'); } // sent again: nothing is saved twice, and nothing is said twice
    if (!again) {
      const add = [], own = user.length === 1 ? made.find((x) => x.forget && x.how === 1) : null; const keep = reply.length && (after ? this.replyOkAfter(said) : this.replyOk(said, all)) && (after || !this.repeated('mine', ...reply)); if (keep && !after) for (const x of reply) add.push({ kind: 'mine', at: now - 1, body: x }); // the reply belongs to the turn before, so it is one second earlier
      for (const x of user) add.push({ kind: 'talk', at: now, body: x, ...(own ? { asked: own.id } : {}) });
      // The request came with other things in the same message, and was saved before it: it is moved behind the message, so the words cover the message too and it comes back with the rest
      if (!own) for (const x of [...made].reverse()) if (x.forget && x.how && hits(all, x.words)) add.push({ kind: 'note', at: now, body: x.body, undo: x.id, forget: x.words });
      if (keep && after) for (const x of reply) add.push({ kind: 'mine', at: now, body: x });
      put.ids = this.add(add);
    }
    const long = [len(all) > max && T.CUT(len(all), max, 'they'), len(said) > max && T.CUT(len(said), max, 'you')].filter(Boolean);
    const ask = made.some((x) => x.how || (x.forget && hits(all, x.words))) ? '' : this.reminder(all); // something was put away a moment ago: "nothing was put away" would be wrong
    return end([len(all) > max || after ? '' : 'Saved.', ...long, ask && made.length ? T.WAS_IT_MORE : ask].filter(Boolean).join(' '));
  }
  // plain: the same turn handed over twice, because its answer got lost on the way. ids = its lines · reply = the reply is still missing and belongs there (it was not left out on purpose). A short turn ("ok" – "ok") people really do have twice
  turnAgain(user, reply) {
    const said = this.lines.rows.filter((r) => r.kind !== 'note'), moved = (r) => r.undo != null && Boolean(r.forget), long = (l) => l.some((b) => len(b) > LONG);
    const at = (want) => { const l = said.slice(-want.length); return l.length === want.length && want.every(([k, b], i) => l[i].kind === k && l[i].body === b) && this.now() - l[0].at < SAME && !this.lines.rows.some((r) => r.id > l.at(-1).id && !moved(r) && want.some(([, b]) => hits(b, this.req(r)?.words ?? []))) ? l : null; };
    const u = user.map((b) => ['talk', b]), whole = long([...user, ...reply]) ? at([...u, ...reply.map((b) => ['mine', b])]) : null; if (whole) return { ids: whole.map((r) => r.id), reply: false };
    const l = reply.length && long(user) ? at(u) : null; return l && { ids: l.map((r) => r.id), reply: !this.request(l.at(-1)) && !this.lines.rows.some((r) => r.id > l.at(-1).id && moved(r)) };
  }
  // It sounded like a request, and no words came with it: the AI is asked once more
  reminder(user) { return [SOUNDS.test(user) && T.WAS_IT_FORGET, this.st.live.length && SOUNDS_BACK.test(user) && T.WAS_IT_BACK].filter(Boolean).join(' '); }
  away() { return [...new Set([...this.st.of.values()].flatMap((f) => f?.words ?? []))]; }
  // Earlier lines of the person that are put away right now. One thing saved twice, as talk and as a remembered line, is one
  hiddenNow(before) {
    const asks = this.lines.rows.filter((r) => this.req(r)), l = this.lines.rows.filter((x) => x.id < before && x.kind !== 'mine' && !this.request(x) && !x.again && x.undo == null && asks.some((r) => r.id > x.id && hits(x.body, this.req(r).words)));
    return new Map(l.filter((x) => !(x.kind === 'note' && l.some((y) => y.kind === 'talk' && Math.abs(y.at - x.at) < SAME && tight(y.body).includes(tight(x.body))))).map((x) => [x.id, x]));
  }
  remember(a) {
    const name = (v) => cut(flat(str(v)), 40), of = [[ONE, name(a.their_name)], [AI, name(a.your_name)]].filter(([, n]) => n && mask(n) === n); let t = flat(str(a.text)); if (!t) throw new Say('There is nothing to save.'); if (len(t) > T.NOTE_MAX) throw new Say('Too long. Keep it under 500 characters.'); t = mask(t);
    if (this.lines.rows.filter((r) => r.kind === 'note' && r.at > this.now() - DAY).length >= NOTE_DAY) throw new Full('No more can be saved today.');
    const forget = wordList(a.forget).filter((w) => w !== '*'), again = wordList(a.remember_again), asked = forget.length || again.length; if (forget.length && again.length) throw new Say('Nothing was changed: put away and take back in two separate calls. If it is not clear which one they mean, ask them.');
    const renamed = of.filter(([id, n]) => rename(this.dir, this.people, id, n)).length > 0, how = renamed && !this.saved.toldHow; if (how) this.meta({ toldHow: true });
    if (asked) { // what really changed is counted before and after
      const rows = this.lines.rows, more = { forget }, low = (l) => l.map((w) => w.toLowerCase()), end = (...out) => [...out, renamed && 'The name is saved too.'].filter(Boolean).join(' ');
      if (again.length) {
        const all = again.includes('*'), l = rows.findLast((r) => r.kind === 'note'), gone = this.away(), known = low(gone); delete more.forget;
        if (l && !l.forget && this.now() - l.at < SAME && (all ? l.undo != null : l.again?.length && low(l.again).every((w) => low(again).includes(w)))) return end(T.BACK_ALREADY(l.undo != null ? null : l.again)); // the same call once more (its answer got lost): "the last one" must not reach for the one before it
        if (all && this.st.live.length) more.undo = this.st.live.at(-1); else more.again = again.filter((w) => known.includes(w.toLowerCase())); if (!all && !more.again.length || !gone.length) return end(T.NOT_AWAY(gone));
      } else { // memory_log came first. Only the very same words: a line that differs at all may be what somebody else said ("아빠가 빚 얘기 꺼내지 마 하셨어"), so it counts as an ordinary line and comes back with the rest
        const l = rows.findLast((r) => r.kind === 'talk'), own = tight(t); if (l && l.asked == null && own && tight(l.body) === own && this.now() - l.at < SAME) more.said = l.id;
      }
      const next = this.lines.last + 1, was = this.hiddenNow(next), [id] = this.add([{ kind: 'note', at: this.now(), body: t, ...more }]), is = this.hiddenNow(next), out = [], first = !this.saved.toldBack;
      if (again.length) out.push(T.BROUGHT_BACK(this.st.back.get(id), [...was.keys()].filter((x) => !is.has(x)).length));
      if (forget.length) { const all = [...is.values()].filter((x) => hits(x.body, forget)), n = all.filter((x) => !was.has(x.id)).length, none = forget.filter((w) => !all.some((x) => hits(x.body, [w]))); out.push(n ? T.PUT_AWAY(forget.filter((w) => !none.includes(w)), n, first, all.filter((x) => !was.has(x.id)).slice(-3).map((x) => { const l = flat(x.body); return len(l) > 24 ? `${cut(l, 23)}…` : l; })) : all.length ? T.ALREADY_AWAY(forget) : T.NOTHING_THERE(forget)); if (n && first) this.meta({ toldBack: true }); }
      return end(...out);
    }
    if (!this.repeated('note', t)) this.add([{ kind: 'note', at: this.now(), body: t }]);
    const sounds = this.reminder(t); return sounds ? `Saved. ${sounds}` : renamed ? `Saved, with the name. You will know it in other chats too.${how ? ` ${T.HOW}` : ''}` : 'Saved. You will know it in other chats too.';
  }

  // ── Talk from another chat: a chat reads its memory once, so an open chat does not know what was said in another one since.
  // memory_turn hands out [seen=number]; the AI sends it back, and lines saved after it that are not this chat's own come from another chat
  across(given, put) {
    const seen = Number.isInteger(given) || /^\d{1,15}$/.test(given ?? '') ? Number(given) : -1, last = this.lines.last, only = (n) => { const m = this.mark(n); return m && `\n${m}`; }; if (seen < 0 || seen > last) return only(last);
    const later = this.lines.rows.filter((r) => r.id > seen), more = Math.max(0, later.length - ACROSS_ROWS); if (more && seen === 0) return only(last); // 0 is right only for a chat opened when nothing was saved yet
    const all = [...(more ? [] : this.lines.rows.filter((r) => r.id <= seen).slice(-12)), ...later.slice(-ACROSS_ROWS)], says = all.flatMap((r, i) => (r.kind === 'mine' ? [] : [i])), hide = new Set(), ask = new Set(), own = new Set();
    says.forEach((i, k) => { if (this.request(all[i])) ask.add(i); const f = this.req(all[i]); if (!f) return; if (f.words.length) for (let j = 0; j < i; j++) if (hits(all[j].body, f.words)) hide.add(j); });
    all.forEach((r, j) => { if (r.kind === 'mine') for (const i of says.filter((x) => x < j).slice(-2)) if (hide.has(i) && !ask.has(i)) hide.add(j); }); // what was answered to a hidden line goes too
    all.forEach((r, j) => { if (put.ids.includes(r.id)) own.add(j); });
    if (!this.plain) says.forEach((i, k) => { // the same turn sent again
      const r = all[i]; if (own.has(i) || r.kind !== 'talk' || r.body !== put.user || this.now() - r.at >= SAME) return; const before = []; for (let j = i - 1; j >= 0 && all[j].kind === 'mine' && all[j].at === r.at - 1; j--) before.push(j);
      const same = before.filter((j) => all[j].body === put.reply); if (same.length || (!before.length && (put.reply === '' || (k > 0 && ask.has(says[k - 1])) || !this.replyOk(put.reply)))) for (const j of [i, ...same]) own.add(j);
    });
    for (const i of says) if (all[i].kind === 'note' && says.some((j) => all[j].kind === 'talk' && Math.abs(all[j].at - all[i].at) < SAME && tight(all[j].body).includes(tight(all[i].body)))) own.add(i); // a remembered line that is also in a saved line says nothing new
    const rows = all.filter((r, j) => r.id > seen && !hide.has(j) && !ask.has(j) && !own.has(j)), out = []; let n = 0;
    for (const r of [...rows].reverse()) { const t = flat(r.body), l = `- ${clock(r.at)}${r.kind === 'mine' ? ' you: ' : ' them: '}${len(t) > 300 ? `${cut(t, 299)}…` : t}`; if ((n += len(l) + 1) > ACROSS_MAX) break; out.push(l); }
    if (!out.length) return only(last); const left = rows.length - out.length + more;
    return `\n\n${T.HEAD_ACROSS}\n${out.reverse().join('\n')}${left > 0 ? `\n(${left} older lines of it are not shown and will not come again. If they matter, look them up with memory_search.)` : ''}${this.plain ? only(last) : `\n\n${this.mark(last)}`}`;
  }

  // ── Search and tidy: hands the core the lines it does not have yet, then the question
  async feed(work) {
    let kept = existsSync(join(this.core, 'drawers')) ? this.saved.coreUpto ?? 0 : 0; // if the core folder is gone, it is filled again from the beginning
    if (!kept && this.saved.coreUpto) { this.saved.upto = Math.max(this.saved.upto ?? 0, this.saved.coreUpto); this.saved.coreUpto = 0; this.meta({}); } // and counted from there: with the old high number, being cut off once would leave out all the rest
    for (;;) {
      const rows = this.lines.rows.filter((r) => r.id > kept).slice(0, 1000), of = (mine) => rows.filter((r) => (r.kind === 'mine') === mine).map((r) => ({ ref: mine ? `m${r.id}` : r.id, text: r.body, at: r.at * 1000, by: r.speaker, ...(r.forget ? { forget: r.forget } : {}), ...(r.again ? { again: r.again } : {}), ...(r.undo != null ? { undo: r.undo } : {}), ...(r.said != null ? { said: r.said } : {}), ...(this.part.has(r.id) ? { part: true } : {}) })), more = rows.length === 1000; let r;
      if (more) { r = run(this.core, { op: 'lines', talk: 'app', lines: of(false) }); this.notes.push(...r.notes); r = run(this.core, { op: 'lines', talk: 'mine', lines: of(true) }); } else r = await work({ add: of(false), mine: of(true) });
      this.notes.push(...r.notes); if (rows.length) { kept = rows.at(-1).id; this.saved.coreUpto = Math.max(kept, this.saved.coreUpto ?? 0); this.meta({}); } if (!more) return r;
    }
  }
  async search(a) {
    const words = (Array.isArray(a.words) ? a.words : []).filter((w) => typeof w === 'string').slice(0, 12), question = str(a.question).trim() || words.join(' '); if (!question) throw new Say('There is nothing to search for.');
    const found = str((await this.feed((q) => run(this.core, { op: 'search', question, words, ...q }))).text).trim();
    return `${found ? `${T.SEARCH_HEAD}\n\n${cut(found, 9000)}` : T.NOT_FOUND}${this.plain ? '' : `\n\n${T.TAIL_NOTE}`}`;
  }
  async tidy(a) {
    const put = a.action === 'put'; if (!put && a.action !== 'take') throw new Say('action must be take or put.'); if (put && (!str(a.batch) || !str(a.answer).trim())) throw new Say('Send batch and answer together.');
    const r = (await this.feed((q) => day(this.core, { action: a.action, ...(put ? { batch: cut(a.batch, 40), answer: cut(a.answer, 60_000) } : {}), nature: this.who.nature, self: this.who.self, ...q }))).day;
    if (r.block != null) this.meta({ block: r.block, blockUpto: this.saved.coreUpto ?? 0 }); if (this.plain) { const s = r.batch ? { state: 'step', batch: r.batch, text: T.STEP_TEXT(r) } : T.ENDED_PLAIN(r); this.extra = { state: s.state, batch: s.batch ?? '' }; return s.text; } return r.batch ? T.STEP(r) : T.ENDED(r, put);
  }
}
