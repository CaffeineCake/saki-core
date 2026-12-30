import { talkLanguage } from './text.js';
import { dayOf } from './when.js';
import { codeRead } from './lineread.js';
import { usLine } from './fade.js';
import { whoOf } from './records.js';
import { ABOUT_RECORD_LINE, LABEL_INSTRUCTION, aboutEvidence, aboutFromNotes, aboutTableHead, applyEventOps, buildEventIndex, findEvents, forgetInTable, aboutUsCards, gatherCards, isGone, labelInput, linkedCards, nextReplies, questionLabelInput, readLabel, readQuestionLabel, renderFound, sendable, settleUpdates, tokens, topDayRaws, unreadTail, viewOf, } from './eventcode.js';
export function aboutOf(store, tableText = '', tz = 0) {
    const table = (tableText && forgetInTable(tableText, store)) || aboutFromNotes(store, tz);
    return [table, usLine(store, tz)].filter(Boolean).join('\n\n');
}
export const exactOf = (gate) => gate?.exact === true;
export const gateQueryText = (question, gate) => [question, gate?.find ?? '', ...(gate?.words ?? [])].join(' ');
export function unionFind(store, index, question, label, questionQuery, gateQuery, askAt, meaningLines, tz = 0) {
    const base = findEvents(store, index, question, null, { tz, lineQuery: questionQuery, askAt, meaningLines });
    if (!label && !gateQuery)
        return base;
    const more = findEvents(store, index, question, label, { tz, lineQuery: gateQuery ?? undefined, askAt, meaningLines });
    const uniq = (a, b, key) => { const seen = new Set(a.map(key)); return [...a, ...b.filter((x) => !seen.has(key(x)))]; };
    const rid = (r) => r.id;
    const lid = (r) => r.rawId;
    const answering = uniq(base.answering, more.answering, rid);
    const ans = new Set(answering.map(rid));
    return { ...base, answering, partial: uniq(base.partial, more.partial, rid).filter((r) => !ans.has(r.id)), related: uniq(base.related, more.related, rid).filter((r) => !ans.has(r.id)),
        codeLines: uniq(base.codeLines ?? [], more.codeLines ?? [], lid), pendingLines: uniq(base.pendingLines, more.pendingLines, lid), paths: [...new Set([...base.paths, ...more.paths, 'gate'])], read: base.read + more.read };
}
export function findNotes(store, index, question, label, questionQuery, gateQuery, askAt, meaningLines, tz = 0) {
    const hit = unionFind(store, index, question, label, questionQuery, gateQuery, askAt, meaningLines, tz);
    const notes = renderFound(store, index, hit, question, askAt, tz, 400, true);
    const days = new Set(hit.answering.map((r) => r.occurredAt ?? dayOf(r.recordedAt, tz))).size;
    return { hit, notes, days };
}
export const REFINE_INSTRUCTION = [
    '#task: refine',
    'From the memory notes, copy ONLY the lines needed to answer the question, as exact quotes from the source lines.',
    'Output one line per quote: rID (date, user|assistant): "exact words copied from that source line". Keep code-computed lines that start with "[" (date checks, counts) as they are.',
    'Copy words exactly; never add, merge, paraphrase or guess. Keep every line that could matter (all events for totals, orders or changes; both old and new values). About 1,500 characters at most.',
    'If nothing in the notes bears on the question, output: NONE',
].join('\n');
export const needRefine = (n) => n.notes.length > 4000 || n.days >= 2;
export const refinePrompt = (notes, question) => ({ ins: REFINE_INSTRUCTION, input: `${notes}\n\n[Question]\n${question}` });
const flat = (s) => s.replace(/\s+/g, ' ').trim().toLowerCase();
export function checkQuotes(text, index) {
    if (/^\s*NONE\s*$/i.test(text))
        return { text: '', good: 0, bad: 0, none: true };
    const keep = [];
    let bad = 0;
    let good = 0;
    for (const line of String(text).split('\n')) {
        const m = /\b(r\d+)\b[^"]*"(.+)"\s*$/.exec(line);
        if (!m) {
            if (/^\s*\[/.test(line))
                keep.push(line);
            continue;
        }
        const raw = index.rawById.get(m[1]);
        const quote = flat(m[2].replace(/…|\.\.\./g, ' '));
        const parts = m[2].split(/…|\.\.\./).map(flat).filter((p) => p.length > 3);
        if (raw && (flat(raw.text).includes(quote) || (parts.length && parts.every((p) => flat(raw.text).includes(p))))) {
            keep.push(line);
            good++;
        }
        else
            bad++;
    }
    return { text: keep.join('\n'), good, bad, none: false };
}
function noteSection(notes, head) {
    const lines = notes.split('\n');
    const i = lines.findIndex((l) => l.startsWith(head));
    if (i < 0)
        return '';
    let j = i + 1;
    while (j < lines.length && !/^\[/.test(lines[j]))
        j++;
    return lines.slice(i, j).join('\n');
}
export function refineGiven(answer, notes, index) {
    if (!answer.trim())
        return { given: notes, kind: 'failed', good: 0, bad: 0, len: 0 };
    const ck = checkQuotes(answer, index);
    if (ck.good >= 1 && ck.text)
        return { given: ck.text, kind: 'kept', good: ck.good, bad: ck.bad, len: ck.text.length };
    const rest = [noteSection(notes, '[Key passages'), noteSection(notes, '[Source lines found by the word index')].filter(Boolean).join('\n');
    return { given: rest || '(no relevant memory found)', kind: ck.none ? 'none' : 'dropped', good: ck.good, bad: ck.bad, len: 0 };
}
function shownIn(text, flatText, r) {
    if (!new RegExp(`\\b${r.rawId}\\b`).test(text))
        return false;
    const t = r.text.replace(/\s+/g, ' ').trim();
    if (t.length <= 12)
        return flatText.includes(t);
    for (let k = 0; k + 12 <= Math.min(t.length, 300); k += 12)
        if (flatText.includes(t.slice(k, k + 12)))
            return true;
    return false;
}
const idsIn = (text) => [...new Set(text.match(/\br\d+\b/g) ?? [])];
export function nextToLines(store, given, seeds, tz = 0, max = 1500) {
    const view = viewOf(store);
    const raws = view.raws;
    const pos = new Map(raws.map((r, i) => [r.rawId, i]));
    const flatGiven = given.replace(/\s+/g, ' ');
    const head = '[Lines next to the found lines — same day, up to 2 lines before and after]';
    const lineOf = (r) => `${r.rawId} ${dayOf(r.at, tz)} ${whoOf(r, 'you')}: ${r.text.replace(/\s+/g, ' ').slice(0, 300)}`;
    const picked = new Map();
    let used = head.length;
    for (const id of seeds) {
        const i = pos.get(id);
        if (i === undefined || isGone(raws[i]))
            continue;
        const day = dayOf(raws[i].at, tz);
        for (const off of [1, -1, 2, -2]) {
            const j = i + off;
            const r = raws[j];
            if (!r || isGone(r) || picked.has(j) || dayOf(r.at, tz) !== day || shownIn(given, flatGiven, r))
                continue;
            const line = lineOf(r);
            if (used + line.length + 1 > max)
                continue;
            picked.set(j, line);
            used += line.length + 1;
        }
    }
    return picked.size ? [head, ...[...picked.entries()].sort((a, b) => a[0] - b[0]).map(([, l]) => l)].join('\n') : '';
}
export function assembleGiven(store, hit, given, refined, gate, question, about, tz = 0, notesPassed = !refined) {
    let out = given;
    let parts = null;
    if (hit) {
        const keptIds = refined ? [...new Set(String(out).match(/\br\d+\b/g) ?? [])] : [];
        const dayRaw = topDayRaws(store, hit, tz, 2500, 3, keptIds, 2);
        if (dayRaw)
            out = `${out}\n\n${dayRaw}`;
        const link = linkedCards(store, out, tz, 1500);
        if (link)
            out = `${out}\n\n${link}`;
        const gat = gatherCards(store, hit, question, tz, 20, [...(gate?.words ?? []), ...String(gate?.find ?? '').split(/\s+/)], (gate?.need ?? []).includes('order'), 1500, { background: about, need: gate?.need ?? [], rawsPer: 3, act: typeof gate?.act === 'string' ? gate.act : null, cats: Array.isArray(gate?.cats) ? gate.cats.filter((c) => typeof c === 'string') : [] });
        if (gat)
            out = `${out}\n\n${gat}`;
        const ev = aboutEvidence(store, [question, ...(gate?.words ?? [])], out, tz, 1200);
        if (ev)
            out = `${out}\n\n${ev}`;
        parts = { keptIds, dayRawLen: dayRaw.length, linkLen: link.length, gatherLen: gat.length, aboutEvidLen: ev.length };
        let nx = '';
        if (gate?.you === true) {
            nx = nextReplies(store, out, tz, 1200);
            parts.youLen = nx.length;
            if (nx)
                out = `${out}\n\n${nx}`;
        }
        let us = '';
        if (gate?.us === true) {
            us = aboutUsCards(store, tz, 1200);
            parts.usLen = us.length;
            if (us)
                out = `${out}\n\n${us}`;
        }
        const view = viewOf(store);
        const byId = new Map(view.raws.filter((r) => !isGone(r)).map((r) => [r.rawId, r]));
        const printed = (text, ids) => { const f = text.replace(/\s+/g, ' '); return ids.filter((id) => { const r = byId.get(id); return !!r && shownIn(text, f, r); }); };
        const seeds = [];
        for (const b of [link, gat, ev, nx, us])
            if (b)
                seeds.push(...printed(b, idsIn(b)));
        if (notesPassed)
            seeds.push(...printed(given, [...hit.answering.flatMap((r) => r.rawIds), ...idsIn(noteSection(given, '[Key passages')), ...(hit.codeLines ?? []).map((r) => r.rawId)]));
        const near = nextToLines(store, out, [...new Set(seeds)], tz);
        parts.nextLen = near.length;
        if (near)
            out = `${out}\n\n${near}`;
    }
    if (about)
        out = `${about}\n\n${out}`;
    return { given: out, parts };
}
export const emptyStoreStats = () => ({ calls: 0, retries: 0, unreadable: 0, zero: 0, truncated: 0, tailPending: 0, codeCards: 0, codedLines: 0, indexOnly: 0, haikuLines: 0 });
export function addSession(store, lines, reads, askLines, st, assistantToHaiku, tz = 0) {
    let s = { ...store, raws: [...store.raws, ...lines.map((l) => ({ ...l, read: reads.get(l.rawId) }))] };
    const cr = codeRead(lines, reads, tz, { assistantToHaiku });
    s = applyEventOps(s, cr.ops);
    st.codeCards += cr.ops.length;
    st.codedLines += cr.coded.length;
    st.indexOnly += cr.indexOnly.length;
    st.haikuLines += cr.needHaiku.length;
    lines.forEach((l, i) => {
        if (!cr.needHaiku.includes(l.rawId))
            return;
        const prev = lines[i - 1];
        if (prev && !cr.needHaiku.includes(prev.rawId) && askLines[askLines.length - 1]?.rawId !== prev.rawId)
            askLines.push({ ...prev, text: prev.text.length > 600 ? `${prev.text.slice(0, 600)}…` : prev.text, ctx: true });
        askLines.push(l);
    });
    return s;
}
export function chunkLines(store, lines, lineMax, chunkChars) {
    const out = [];
    let cur = [];
    let size = 0;
    for (const l of sendable(store, lines)) {
        const n = Math.min(l.text.length, lineMax) + 40;
        if (cur.length && size + n > chunkChars) {
            out.push(cur);
            cur = [];
            size = 0;
        }
        cur.push(l);
        size += n;
    }
    if (cur.length)
        out.push(cur);
    return out;
}
export function existingFor(store, part) {
    const idx = buildEventIndex(store);
    const toks = new Set(part.flatMap((l) => tokens(l.text)));
    const near = new Map();
    for (const tok of toks)
        for (const id of idx.byToken.get(tok) ?? [])
            near.set(id, (near.get(id) ?? 0) + 1);
    const own = new Set(part.flatMap((l) => (idx.byRaw.get(l.rawId) ?? []).map((r) => r.id)));
    const nearIds = [...near.entries()].sort((a, b) => b[1] - a[1]).slice(0, 20).map(([id]) => id);
    return [...new Set([...own, ...nearIds])].map((id) => idx.recById.get(id)).filter((r) => !!r);
}
export const assistantHead = (a) => (a?.name?.trim() ? `[the assistant in these lines] ${a.name.trim()}${a.also?.length ? ` (also called: ${a.also.join(', ')})` : ''}\n\n` : '');
export function labelPrompt(store, part, existing, lineMax, tz = 0, assistant) {
    const lang = talkLanguage(part.filter((l) => l.speaker === 'person').map((l) => l.text));
    const note = (lang === 'en' ? '\nThe conversation is in English: keep every word in English.' : lang === 'ko' ? '\nLANGUAGE: the user speaks Korean. Every free-text value ("o" words, broader word, "p", "x", "t", names) MUST be Korean words copied from the line (e.g. ["첫 출근", null, "출근"], ["로드자전거", "thing.vehicle", "자전거"]). English only for the fixed keys, "act", "st" and category ids. Never translate into English.' : '') + '\nSome facts in these lines were already recorded by code (see [existing records] with the same line ids): add only what is missing — who did it, to whom, which thing "it/that" means, people and relations — or "update" a code record when it is wrong.';
    return { ins: `${LABEL_INSTRUCTION}\n${ABOUT_RECORD_LINE}${note}`, input: assistantHead(assistant) + aboutTableHead(aboutFromNotes(store, tz)) + labelInput(part, existing, tz, lineMax) };
}
export const askedIds = (part) => new Set(part.filter((l) => !l.ctx).map((l) => l.rawId));
export function readStoreAnswer(store, answer, ids, part) {
    const atOf = new Map(store.raws.map((r) => [r.rawId, r.at]));
    const got = readLabel(answer, ids, part[part.length - 1].at, store.raws);
    for (const op of got.ops)
        if (op.record)
            op.record.recordedAt = atOf.get(op.record.rawIds[0]) ?? op.record.recordedAt;
    return got;
}
export function applyStoreAnswer(store, got, ids, part, st) {
    if (!got.readable) {
        st.unreadable += 1;
        return { ...store, pending: [...store.pending, ...ids] };
    }
    const atOf = new Map(store.raws.map((r) => [r.rawId, r.at]));
    if (got.ops.length === 0)
        st.zero += 1;
    let s = applyEventOps(store, settleUpdates(store, got.ops));
    if (got.about?.length) {
        st.about = (st.about ?? 0) + got.about.length;
        s = { ...s, about: [...(s.about ?? []), ...got.about.map((a) => ({ ...a, at: atOf.get(a.rawIds[0]) ?? a.at }))] };
    }
    if (got.truncated && got.ops.length > 0) {
        const tail = unreadTail(part, got.ops).filter((id) => ids.has(id));
        st.truncated += 1;
        st.tailPending += tail.length;
        s = { ...s, pending: [...s.pending, ...tail] };
    }
    return s;
}
const emptyBook = () => ({ next: 1, open: [], done: [], fails: {} });
const bookOf = (s) => s.tidyBook ?? emptyBook();
export const TIDY_MAX_FAILS = 3;
export const TIDY_HOLD_MS = 30 * 60 * 1000;
export function addSessionPending(store, lines, reads, st, assistantToHaiku, tz = 0) {
    const ask = [];
    const s = addSession(store, lines, reads, ask, st, assistantToHaiku, tz);
    const have = new Set(s.pending);
    const add = [...askedIds(ask)].filter((id) => !have.has(id));
    return add.length ? { ...s, pending: [...s.pending, ...add] } : s;
}
function batchBlocked(store, b) {
    const pos = new Map(store.raws.map((r) => [r.rawId, r]));
    const all = [...b.ctx, ...b.ids];
    const lines = all.map((id) => pos.get(id)).filter((r) => !!r);
    return lines.length !== all.length || sendable(store, lines).length !== all.length;
}
const closeBatch = (book, id) => ({ ...book, open: book.open.filter((b) => b.id !== id), done: [...book.done, id] });
export function takeBatch(store, opts) {
    const chunkChars = opts.chunkChars ?? 6000;
    const lineMax = opts.lineMax ?? 1200;
    const tz = opts.tz ?? 0;
    const book = bookOf(store);
    const pos = new Map(store.raws.map((r, i) => [r.rawId, i]));
    const view = (b) => {
        const ctx = new Set(b.ctx);
        const part = [...b.ctx, ...b.ids].map((id) => store.raws[pos.get(id) ?? -1]).filter((r) => !!r)
            .sort((a, c) => (pos.get(a.rawId) ?? 0) - (pos.get(c.rawId) ?? 0))
            .map((r) => (ctx.has(r.rawId) ? { ...r, text: r.text.length > 600 ? `${r.text.slice(0, 600)}…` : r.text, ctx: true } : r));
        const sendPart = sendable(store, part);
        return { batch: b, part: sendPart, prompt: labelPrompt(store, sendPart, existingFor(store, sendPart), lineMax, tz, opts.assistant) };
    };
    const live = new Set(store.pending);
    let bookNow = book;
    for (const b of book.open)
        if (batchBlocked(store, b) || opts.now - b.at > TIDY_HOLD_MS)
            bookNow = closeBatch(bookNow, b.id);
    if (bookNow !== book)
        store = { ...store, tidyBook: bookNow };
    const me = opts.by ?? '';
    const mine = (b) => (b.by ?? '') === me;
    const open = bookNow.open.find((b) => mine(b) && b.ids.some((id) => live.has(id)));
    if (open)
        return { store, taken: view(open) };
    const others = bookNow.open.filter((b) => !mine(b) && b.ids.some((id) => live.has(id)));
    const busyIds = new Set(others.flatMap((b) => b.ids));
    const pend = sendable(store, store.pending.filter((id) => !busyIds.has(id)).map((id) => store.raws[pos.get(id) ?? -1]).filter((r) => !!r).sort((a, c) => (pos.get(a.rawId) ?? 0) - (pos.get(c.rawId) ?? 0)));
    const first = chunkLines(store, pend, lineMax, chunkChars)[0];
    if (!first?.length)
        return { store, taken: null, ...(others[0] ? { busy: { by: others[0].by ?? '', at: others[0].at } } : {}) };
    const ids = first.map((l) => l.rawId);
    const idSet = new Set(ids);
    const ctx = [];
    for (const id of ids) {
        const i = pos.get(id);
        const prev = store.raws[i - 1];
        if (prev && !idSet.has(prev.rawId) && !busyIds.has(prev.rawId) && !ctx.includes(prev.rawId) && sendable(store, [prev]).length)
            ctx.push(prev.rawId);
    }
    const batch = { id: `b${bookNow.next}`, ids, ctx, at: opts.now, ...(opts.by ? { by: opts.by } : {}) };
    const s = { ...store, tidyBook: { ...bookNow, next: bookNow.next + 1, open: [...bookNow.open, batch] } };
    return { store: s, taken: view(batch) };
}
export function putBatch(store, batchId, answer, st, now) {
    const book = bookOf(store);
    if (book.done.includes(batchId))
        return { store, status: 'dup' };
    const batch = book.open.find((b) => b.id === batchId);
    if (!batch)
        return { store, status: 'unknown' };
    if (now !== undefined && now - batch.at > TIDY_HOLD_MS)
        return { store: { ...store, tidyBook: closeBatch(book, batchId) }, status: 'late' };
    if (batchBlocked(store, batch))
        return { store: { ...store, tidyBook: closeBatch(book, batchId) }, status: 'closed' };
    const pos = new Map(store.raws.map((r, i) => [r.rawId, i]));
    const part = [...batch.ctx, ...batch.ids].map((id) => store.raws[pos.get(id) ?? -1]).filter((r) => !!r).sort((a, c) => (pos.get(a.rawId) ?? 0) - (pos.get(c.rawId) ?? 0));
    const ids = new Set(batch.ids);
    const got = readStoreAnswer(store, answer, ids, part);
    const open = book.open.filter((b) => b.id !== batchId);
    if (!got.readable) {
        st.unreadable += 1;
        const fails = { ...book.fails };
        for (const id of ids)
            fails[id] = (fails[id] ?? 0) + 1;
        const gaveUp = new Set([...ids].filter((id) => fails[id] >= TIDY_MAX_FAILS));
        return { store: { ...store, pending: store.pending.filter((id) => !gaveUp.has(id)), tidyBook: { ...book, open, done: [...book.done, batchId], fails } }, status: 'again' };
    }
    const base = { ...store, pending: store.pending.filter((id) => !ids.has(id)) };
    const s = applyStoreAnswer(base, got, ids, part, st);
    const seen = new Set();
    const pending = s.pending.filter((id) => (seen.has(id) ? false : (seen.add(id), true)));
    return { store: { ...s, pending, tidyBook: { ...book, open, done: [...book.done, batchId] } }, status: 'done' };
}
