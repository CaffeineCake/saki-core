import { dayOf } from './when.js';
import { DAY, parseLocal } from './time.js';
import { EN_STOP, enStem, wordTokens, words } from './text.js';
import { ACTIONS, categoryList, midOf, validCategory, whoOf } from './records.js';
import { buildLineIndex, lineSearch } from './lineread.js';
export const emptyEventStore = () => ({ raws: [], records: [], dict: {}, pending: [], next: 1, nextDict: 1, about: [] });
export const readEventStore = (value) => ({ ...emptyEventStore(), ...value, dict: value.dict ?? {}, pending: value.pending ?? [], about: value.about ?? [] });
export const tokens = (text) => {
    const out = new Set();
    for (const w of words(text))
        if (/^[a-z][a-z0-9']+$/.test(w) && w.length >= 3 && !EN_STOP.has(w)) {
            out.add(w.replace(/'/g, ''));
            out.add(enStem(w));
        }
    for (const t of wordTokens([text], new Set()))
        if (!t.startsWith('~'))
            out.add(t);
    return [...out].filter((t) => t.length >= 2 && !EN_STOP.has(t));
};
const norm = (w) => w.toLowerCase().replace(/\s+/g, ' ').trim();
export const LABEL_INSTRUCTION = [
    '#task: label',
    'You turn a conversation into event records for a general memory store. Read the natural conversation lines as they are.',
    'Output ONLY a JSON array, one object per event. One line with two events ("got a cup and gave a book") = two objects.',
    'Keys: "op" ("add"; "update" + "id" of an [existing records] entry ONLY when the line clearly corrects or replaces that same fact, e.g. "not 30 any more, now 20"; "delete" + "id" only to drop a record that duplicates another record),',
    '"r": [line ids], "a": who did it ("user", "assistant", or a name as written; null if unclear), "t": to/with whom (null if none or unclear),',
    '"a" is the one who actually did it or whose state it is. When another person or a pet did it or is in that state (came, said, promised, will do, is sick, scratched), "a" is that name, never "user", and "t" is "user" only if it was done to or for the user. When the user did it together with someone (went with, ate with), "a" stays "user" and "t" is that person.',
    '"act": one fixed action, "st": "done" | "not" | "plan",',
    '"o": [object word as written, category id or null, broader word or null] (e.g. ["sweet potato latte", "food.drink", "latte"]),',
    '"p": [place word as written, category id or null, broader place or null] or null,',
    '"q": [[number as written, unit or null, what is counted or null], ...] for every quantity, price, count, duration, size or score in the line (e.g. [["20", "dozen", "eggs"]]),',
    '"x": [other exact details: names, titles, brands, breeds, models, colors, ranks],',
    '"when": "YYYY-MM-DD" or "YYYY-MM" only if the line states the day or a relative day you can resolve from the line date ("today" = the line date, "yesterday", "last Saturday"); null if not said ("before", "once" = null). Future days are allowed.',
    'Category ids MUST come from the fixed list; never invent one (null if none fits). Fill a field only when the line supports it — unknown stays null.',
    'Record facts about the user (did, has, likes, plans, owns, said), what the people and pets in the user\'s life did or how they are when the user tells it, and concrete facts or recommendations the assistant gave. Skip greetings and filler. Keep words in the conversation language.',
    'A correction is ONE event, never two ("I bought a road bike... oh wait, it was a mountain bike" = one purchase): if the wrong value is in [existing records], use "update" with its id; if both the wrong and the right value are in these lines, output only one object with the right value. In an update, leave fields the correction does not mention null — the old values are kept.',
    'A feeling is one event about WHAT made the user feel it: put the feeling in "o" and, in "t" and "x", who was involved and what happened, read from this line and the 1-2 lines before it (e.g. "o": ["relief"], "t": "Alex", "x": ["after the talk with Alex", "had expected worse"]).',
    'What the USER says ABOUT the one they are talking to or about the two of them (how they see you, what they want you two to be, thanks with a reason, a complaint about you) is one event: "a": "user", "t": "assistant", "act": "say", "o": [the user\'s words, "person.assistant", null] — not their opinions or feelings about anything else, even though said to you. "assistant" is only the speaker of the assistant lines (whatever the user calls them); another AI or character the user pasted or talks about keeps its own name. USER lines only; no score; skip a bare thanks or reaction ("고마워", "ㅋㅋ").',
    'Assistant lines: record only concrete advice, suggestions or promises the assistant gave ("a": "assistant", "act": "say", "o": the advice in the line\'s own words, "x": the situation it answered). Skip agreement, sympathy, questions and small talk.',
    'An "id" in "update" must be an [existing records] id (e1, e2, …), never a line id; update only when it is the SAME event (same thing or plan), otherwise "add" a new one.',
].join('\n');
export function earlierWho(r, h) {
    const parts = [];
    if (h.actor && h.actor !== r.actor)
        parts.push(`by ${h.actor}`);
    if (h.target && h.target !== r.target)
        parts.push(`to/with ${h.target}`);
    if (h.place?.word && h.place.word !== r.place?.word)
        parts.push(`at ${h.place.word}`);
    return parts.length ? ` (${parts.join(', ')})` : '';
}
export const ABOUT_RECORD_LINE = [
    'ALSO in the same array: when a USER line shows that one of the user\'s always-known facts is new, changed or ended, add one extra object',
    '{"about": "name" | "rel" | "work" | "home" | "pet", "change": "new" | "changed" | "ended", "v": value as written, "rel": relation word as written (only for "rel"), "when": "YYYY-MM-DD" | null, "how": "told" | "passing", "r": [user line ids]}.',
    '"name" = the user\'s own name as the USER says it. "rel" = a person in the user\'s life: "v" is that person\'s name (or the relation word if no name is said), "rel" is how they relate to the user (mother, cousin, neighbour, classmate …).',
    '"work" = the user\'s workplace or job name. "home" = the neighborhood or address the user lives in. "pet" = the user\'s pet\'s name.',
    '"ended" = a USER line says that relation is over (broke up, split, cut ties, divorced, passed away), the user left that job, moved out of that home, or the pet is gone. Contact getting rare, no reply, a changed or dead number, drifting apart or feeling hurt is NOT ended: write nothing for it. Plans are not changes: write "home"/"work" only when it has happened. Never guess; skip it when unsure.',
    '"changed" for "rel" = the relation itself became something else (neighbour -> friend, friend -> partner); put the NEW relation word in "rel".',
    '"r": only user lines, never assistant lines (an assistant calling the user by name is not evidence). "when": the day it HAPPENED, only if the line itself tells it ("오늘" = that line\'s date, "어제" = the day before, or a written date); otherwise null — never the day it was said by default.',
    '"how": "told" when the user is announcing this very fact ("나 이사했어", "헤어졌어"); "passing" when the user only mentions it in passing while talking about something else.',
    'If a [current always-known table] is given: do NOT write a fact already in it (a repeat, a shorter form of a name, or a broader place like a city that contains the listed neighborhood). For a person already in it, write again only when the relation itself changed or ended. Write a person\'s name exactly as the table has it.',
].join('\n');
export const aboutTableHead = (table) => (table ? `[current always-known table]\n${table.split('\n').slice(1).join('\n')}\n\n` : '');
export function labelInput(lines, existing, offsetMinutes, maxChars) {
    const head = [`[fixed actions]\n${ACTIONS.join(' ')}`, `[fixed categories]\n${categoryList()}`];
    if (existing.length > 0)
        head.push(`[existing records]\n${existing.map((r) => `${r.id}: ${decodeEvent(r)}`).join('\n')}`);
    const body = lines.map((l) => `${l.rawId} (${dayOf(l.at, offsetMinutes)}) ${whoOf(l, 'assistant')}: ${l.text.length > maxChars ? `${l.text.slice(0, maxChars)}…` : l.text}`).join('\n');
    return `${head.join('\n\n')}\n\n[conversation]\n${body}`;
}
export function jsonObjects(answer) {
    const start = answer.indexOf('[');
    if (start < 0)
        return null;
    try {
        const whole = JSON.parse(answer.slice(start, answer.lastIndexOf(']') + 1));
        if (Array.isArray(whole))
            return whole;
    }
    catch { }
    const out = [];
    let depth = 0;
    let from = -1;
    let inStr = false;
    let esc = false;
    for (let i = start + 1; i < answer.length; i++) {
        const c = answer[i];
        if (inStr) {
            if (esc)
                esc = false;
            else if (c === '\\')
                esc = true;
            else if (c === '"')
                inStr = false;
            continue;
        }
        if (c === '"')
            inStr = true;
        else if (c === '{') {
            if (depth === 0)
                from = i;
            depth++;
        }
        else if (c === '}') {
            depth--;
            if (depth === 0 && from >= 0) {
                try {
                    out.push(JSON.parse(answer.slice(from, i + 1)));
                }
                catch { }
                from = -1;
            }
        }
    }
    return out.length > 0 ? out : null;
}
const str = (v) => (typeof v === 'number' ? String(v) : typeof v === 'string' && v.trim() && !/^(null|none|unknown)$/i.test(v.trim()) ? v.trim() : null);
const whenText = (v) => (v && /^\d{4}-\d{2}(-\d{2})?$/.test(v) ? v : null);
const wholeArray = (answer) => { const a = answer.indexOf('['); if (a < 0)
    return false; try {
    return Array.isArray(JSON.parse(answer.slice(a, answer.lastIndexOf(']') + 1)));
}
catch {
    return false;
} };
export const ASSISTANT_CAT = 'person.assistant';
function fitAssistantCard(rec, lineById) {
    const slots = [rec.object, rec.place].filter((s) => !!s && s.cat === ASSISTANT_CAT);
    if (!slots.length)
        return rec;
    const t = rec.target?.trim() ?? '';
    if (t && t !== 'assistant') {
        for (const s of slots)
            s.cat = null;
        for (const u of rec.ups)
            if (u.cat === ASSISTANT_CAT)
                u.cat = null;
        return rec;
    }
    rec.target = 'assistant';
    if (!lineById)
        return rec;
    const userText = rec.rawIds.map((id) => lineById.get(id)).filter((l) => !!l && l.speaker === 'person').map((l) => l.text);
    if (!userText.length)
        return null;
    rec.qty = rec.qty.filter((q) => userText.some((x) => x.includes(q.n)));
    return rec;
}
export function readLabel(answer, lineIds, recordedAt, lines) {
    const lineById = lines ? new Map(lines.map((l) => [l.rawId, l])) : undefined;
    const list = jsonObjects(answer);
    if (list === null)
        return { readable: /^\s*\[\s*\]\s*$/.test(answer), ops: [] };
    const ops = [];
    const about = [];
    for (const item of list) {
        if (!item || typeof item !== 'object')
            continue;
        const o = item;
        if (typeof o.about === 'string') {
            const slot = o.about.trim().toLowerCase();
            const change = String(o.change ?? 'new').trim().toLowerCase();
            const value = str(o.v);
            const ids = (Array.isArray(o.r) ? o.r : [o.r]).map((x) => String(x ?? '').trim()).map((x) => (/^\d+$/.test(x) ? `r${x}` : x)).filter((x) => lineIds.has(x));
            const how = String(o.how ?? '').trim().toLowerCase();
            if (/^(name|rel|work|home|pet)$/.test(slot) && value && ids.length)
                about.push({ slot: slot, change: change === 'ended' ? 'ended' : change === 'changed' ? 'changed' : 'new', value, rel: str(o.rel), rawIds: ids, at: recordedAt, when: whenText(str(o.when)), how: how === 'passing' ? 'passing' : 'told' });
            continue;
        }
        const op = o.op === 'update' || o.op === 'delete' ? o.op : 'add';
        const id = str(o.id) ?? undefined;
        if (op === 'delete') {
            if (id)
                ops.push({ op, id });
            continue;
        }
        const rawIds = (Array.isArray(o.r) ? o.r : [o.r]).map((x) => String(x ?? '').trim()).map((x) => (/^\d+$/.test(x) ? `r${x}` : x)).filter((x) => lineIds.has(x));
        if (rawIds.length === 0)
            continue;
        const slot = (v) => {
            const arr = Array.isArray(v) ? v : [v];
            const word = str(arr[0]);
            return word ? { s: { word, cat: validCategory(arr[1]) ? arr[1] : null, dictId: null }, up: str(arr[2]) } : { s: null, up: null };
        };
        const obj = slot(o.o);
        const pl = slot(o.p);
        const qty = (Array.isArray(o.q) ? o.q : []).flatMap((x) => { const a = Array.isArray(x) ? x : [x]; const n = str(a[0]); return n ? [{ n, unit: str(a[1]), of: str(a[2]) }] : []; }).slice(0, 8);
        const extra = (Array.isArray(o.x) ? o.x : []).map(str).filter((x) => x !== null).slice(0, 8);
        const ups = [obj, pl].filter((x) => x.s).map((x) => ({ word: x.s.word, up: x.up, cat: x.s.cat }));
        const record = {
            rawIds, recordedAt, occurredAt: whenText(str(o.when)), actor: str(o.a), target: str(o.t),
            action: typeof o.act === 'string' && ACTIONS.includes(o.act) ? o.act : 'do', status: (o.st === 'not' || o.st === 'plan' ? o.st : 'done'),
            object: obj.s, place: pl.s, qty, extra, ups,
        };
        if (!fitAssistantCard(record, lineById))
            continue;
        ops.push(op === 'update' && id ? { op, id, record, ...(o.st === undefined || o.st === null ? { keepStatus: true } : {}) } : { op: 'add', record });
    }
    return { readable: true, ops, truncated: !wholeArray(answer), about };
}
export function unreadTail(lines, ops) {
    const touched = new Set(ops.flatMap((o) => o.record?.rawIds ?? []));
    let last = -1;
    lines.forEach((l, i) => { if (touched.has(l.rawId))
        last = i; });
    return lines.slice(last + 1).map((l) => l.rawId);
}
function entryFor(dict, next, word, up, cat) {
    const w = norm(word);
    const found = Object.values(dict).find((e) => norm(e.word) === w || e.same.some((s) => norm(s) === w));
    if (found) {
        if (!found.up && up)
            found.up = up;
        if (!found.cat && cat)
            found.cat = cat;
        return found.id;
    }
    const id = `d${next.n++}`;
    dict[id] = { id, word, same: [], up: up && norm(up) !== w ? up : null, cat };
    return id;
}
export function applyEventOps(store, ops) {
    const dict = Object.fromEntries(Object.entries(store.dict).map(([k, v]) => [k, { ...v, same: [...v.same] }]));
    const records = store.records.map((r) => ({ ...r }));
    const raws = store.raws.map((r) => ({ ...r }));
    const nd = { n: store.nextDict };
    let next = store.next;
    for (const op of ops) {
        const at = op.id ? records.findIndex((r) => r.id === op.id) : -1;
        if (op.op === 'delete') {
            if (at < 0)
                continue;
            records.splice(at, 1);
            continue;
        }
        if (!op.record)
            continue;
        const { ups, ...rec } = op.record;
        const withId = (s) => { if (!s)
            return null; const u = ups.find((x) => x.word === s.word); return { ...s, dictId: entryFor(dict, nd, s.word, u?.up ?? null, s.cat) }; };
        const fresh = { ...rec, object: withId(rec.object), place: withId(rec.place) };
        if (op.op === 'update' && at >= 0) {
            const old = records[at];
            const keep = (a, b) => (a ?? b);
            Object.assign(fresh, {
                occurredAt: keep(fresh.occurredAt, old.occurredAt), actor: keep(fresh.actor, old.actor), target: keep(fresh.target, old.target),
                object: keep(fresh.object, old.object), place: keep(fresh.place, old.place),
                qty: fresh.qty.length ? fresh.qty : old.qty, extra: fresh.extra.length ? fresh.extra : old.extra,
                action: fresh.action === 'do' && old.action !== 'do' ? old.action : fresh.action,
                status: op.keepStatus ? old.status : fresh.status,
            });
            records[at] = { ...fresh, ...(old.same ? { same: old.same } : {}), id: old.id, rawIds: [...new Set([...old.rawIds, ...fresh.rawIds])], history: [...(old.history ?? []), { recordedAt: old.recordedAt, object: old.object, qty: old.qty, extra: old.extra, occurredAt: old.occurredAt, actor: old.actor, target: old.target, place: old.place }] };
            continue;
        }
        records.push({ ...fresh, id: `e${next++}` });
    }
    return { ...store, raws, records, dict, next, nextDict: nd.n };
}
export const isGone = (r) => !!(r.deleted || r.muted || r.faded || r.dropped);
const rankCache = new WeakMap();
export const setRank = (store, rank) => { rankCache.set(store, rank); };
export const rankOf = (store) => rankCache.get(store);
const byRank = (rank, a, b) => (rank ? (rank.get(b.id) ?? 0) - (rank.get(a.id) ?? 0) : 0);
const recordText = (r) => [r.actor, r.target, r.object?.word, r.place?.word, ...r.extra].filter(Boolean).join(' ');
const cleanV = (v) => v.replace(/\s+/g, ' ').trim();
const hasValue = (text, value) => { const v = cleanV(value); return v.length >= 1 && text.includes(v); };
export function forgottenValue(store, value) {
    const v = cleanV(value);
    for (const f of store.forgotten ?? []) {
        if (!v || !(v.includes(f.value) || f.value.includes(v)))
            continue;
        if (!store.raws.some((r) => !isGone(r) && r.speaker === 'person' && r.at > f.at && r.text.includes(f.value)))
            return true;
    }
    return false;
}
export function noteForgotten(store, n) {
    const del = new Set(store.raws.filter((r) => r.deleted).map((r) => r.rawId));
    return n.rawIds.some((id) => del.has(id)) || (store.forgotten ?? []).some((f) => n.at <= f.at && (cleanV(n.value).includes(f.value) || f.value.includes(cleanV(n.value))));
}
export const liveAbout = (store) => (store.about ?? []).filter((n) => !noteForgotten(store, n));
export function forget(store, ask) {
    if (ask.mode === 'hide')
        return { ...store, hidden: [...(store.hidden ?? []).filter((h) => h.id !== ask.id), ask] };
    return applyForget(store, ask, true);
}
export const unhide = (store, id) => ({ ...store, hidden: (store.hidden ?? []).filter((h) => h.id !== id) });
export function confirmHidden(store, id) {
    const h = (store.hidden ?? []).find((x) => x.id === id);
    return h ? applyForget(unhide(store, id), { ...h, mode: 'confirm' }, true) : store;
}
function applyForget(store, ask, clear = false) {
    const values = (ask.values ?? []).map(cleanV).filter(Boolean);
    const partial = (ask.cards?.length ?? 0) > 0 || values.length > 0;
    const whole = new Set([...(partial ? [] : ask.raws), ...(ask.ask ? [ask.ask] : [])]);
    const mute = new Set(partial ? ask.raws.filter((id) => !whole.has(id)) : []);
    const raws = store.raws.map((r) => (whole.has(r.rawId) ? { ...r, deleted: true } : mute.has(r.rawId) ? { ...r, muted: true } : r));
    const goneIds = new Set(raws.filter(isGone).map((r) => r.rawId));
    const reread = [];
    const records = store.records.filter((r) => {
        const drop = r.rawIds.some((id) => whole.has(id)) || (ask.cards ?? []).includes(r.id) || (r.rawIds.some((id) => mute.has(id)) && values.some((v) => hasValue(recordText(r), v)));
        if (drop)
            for (const id of r.rawIds)
                if (!goneIds.has(id))
                    reread.push(id);
        return !drop;
    });
    const about = (store.about ?? []).filter((n) => !n.rawIds.some((id) => whole.has(id)) && !values.includes(cleanV(n.value)));
    const used = new Set(records.flatMap((r) => [r.object?.dictId, r.place?.dictId]).filter((x) => !!x));
    const dict = Object.fromEntries(Object.entries(store.dict).filter(([id]) => used.has(id)));
    const pending = [...new Set([...store.pending, ...reread])].filter((id) => !goneIds.has(id));
    const out = { ...store, raws, records, about, dict, pending, forgotten: [...(store.forgotten ?? []), ...values.map((value) => ({ value, at: ask.at }))] };
    const tabled = store.table ? { ...out, table: forgetInTable(store.table, { ...out, hidden: [] }) } : out;
    return clear ? { ...tabled, raws: tabled.raws.map((r) => (whole.has(r.rawId) && r.text ? clearForgotten(r) : r)) } : tabled;
}
const fnv = (t) => { let h = 0x811c9dc5; for (let i = 0; i < t.length; i++) {
    h ^= t.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
} return h.toString(36); };
export function clearForgotten(r) {
    const keys = new Set();
    for (const run of r.text.match(/[가-힣A-Za-z]{2,}/g) ?? [])
        for (let a = 0; a < run.length; a++)
            for (let b = a + 2; b <= Math.min(run.length, a + 16); b++)
                keys.add(fnv(run.slice(a, b)));
    const { pinned: _pin, read: _read, ...rest } = r;
    return { ...rest, text: '', goneKeys: [...keys] };
}
const viewCache = new WeakMap();
export function viewOf(store) {
    if (!store.hidden?.length)
        return store;
    const hit = viewCache.get(store);
    if (hit)
        return hit;
    let v = { ...store, hidden: [] };
    for (const h of store.hidden)
        v = applyForget(v, { ...h, ask: null, mode: 'confirm' });
    viewCache.set(store, v);
    return v;
}
export function sendable(store, lines) {
    const v = viewOf(store);
    const gone = new Set(v.raws.filter(isGone).map((r) => r.rawId));
    return lines.filter((l) => !gone.has(l.rawId) && !isGone(l));
}
export function forgetInTable(table, store) {
    store = viewOf(store);
    const goneRaws = store.raws.filter((r) => r.deleted && r.speaker === 'person');
    const gone = goneRaws.map((r) => r.text).filter(Boolean);
    const goneKeys = new Set(goneRaws.flatMap((r) => r.goneKeys ?? []));
    if (!table || (!goneRaws.length && !store.forgotten?.length))
        return table;
    const FILLER = /^(전엔|끝남|관계|없음|이사|예정이라|계약)$/;
    const forgotten = (item) => (item.replace(/\d{4}-\d{2}(-\d{2})?/g, ' ').match(/[가-힣A-Za-z]{2,}/g) ?? [])
        .some((w) => !FILLER.test(w) && (gone.some((t) => t.includes(w)) || goneKeys.has(fnv(w)) || forgottenValue(store, w)));
    const out = table.split('\n').flatMap((line, i) => {
        const m = /^([^:]{1,10}):\s(.*)$/.exec(line);
        if (i === 0 || !m)
            return [line];
        const items = m[2].split(' · ').filter((x) => !forgotten(x));
        if (!items.length || items.every((x) => /^(전엔|없음)/.test(x)))
            return items.some((x) => /^전엔/.test(x)) ? [`${m[1]}: 없음 · ${items.filter((x) => /^전엔/.test(x)).join(' · ')}`] : [];
        return [`${m[1]}: ${items.join(' · ')}`];
    });
    return out.length > 1 ? out.join('\n') : '';
}
export function settleUpdates(store, ops) {
    const words = (o) => {
        const out = new Set();
        const add = (w) => { for (const t of tokens(w ?? ''))
            if (!/^\d+$/.test(t))
                out.add(t); };
        add(o.object?.word);
        if ('ups' in o && o.ups)
            for (const u of o.ups)
                add(u.up);
        if (o.object?.dictId) {
            const e = store.dict[o.object.dictId];
            add(e?.up);
            for (const x of e?.same ?? [])
                add(x);
        }
        return out;
    };
    const same = (rec, r) => { const a = words(rec); const b = words(r); return [...a].some((t) => b.has(t)); };
    return ops.map((op) => {
        if (op.op !== 'update' || !op.record)
            return op;
        const rec = op.record;
        if (words(rec).size === 0 && op.id && /^e\d+$/.test(op.id)) {
            const t = store.records.find((r) => r.id === op.id);
            if (t && (rec.action === 'do' || rec.action === t.action) && (!rec.actor || !t.actor || rec.actor === t.actor) && (!rec.target || rec.target === t.target) && (!rec.place || rec.place.word === t.place?.word))
                return op;
        }
        let target = store.records.find((r) => r.id === op.id);
        if (!target && op.id && /^r\d+$/.test(op.id))
            target = store.records.find((r) => r.rawIds.includes(op.id) && same(rec, r));
        if (target && !same(rec, target))
            target = undefined;
        if (!target)
            target = [...store.records].reverse().find((r) => r.actor === rec.actor && same(rec, r));
        return target ? { ...op, id: target.id } : { op: 'add', record: rec };
    });
}
export function broadAsk(q, slot) {
    if (slot === 'count')
        return true;
    if (slot !== 'object' && slot !== 'fact')
        return false;
    if (/\b\d+(st|nd|rd|th)\b|\b(first|second|third|fourth|fifth|last)\b|번째/i.test(q))
        return false;
    return /\b(what|which)\s+(kinds?\s+of\s+|types?\s+of\s+)?\w+(\s+\w+)?\s+(do|did|have)\s+i\s+(have|own|got|bought|buy|tried|try|use|used|collect(ed)?)\b|\blist\s+(all|my|every)\b|\ball\s+(the|my)\b|\bwhat\s+are\s+(all\s+)?(the|my)\b|뭐\s*있|뭐뭐|다\s*(말해|알려)|목록/i.test(q);
}
const CATEGORY_WORDS = {
    'thing.clothing': ['clothes', 'clothing', 'outfit', 'outfits', 'garment', '옷'], 'thing.device': ['device', 'devices', 'gadget', 'gadgets', 'electronics', '기기'],
    'thing.vehicle': ['vehicle', 'vehicles', 'car', 'cars', '차량'], 'thing.furniture': ['furniture', '가구'], 'thing.tool': ['tool', 'tools', '공구', '도구'],
    'thing.gift': ['gift', 'gifts', 'present', 'presents', '선물'], 'thing.collection': ['collection', 'collections', 'collectible', 'collectibles', '수집'],
    'thing.plant': ['plant', 'plants', 'houseplant', 'houseplants', '식물'], 'person.pet': ['pet', 'pets', '반려동물'],
    'media.book': ['book', 'books', 'novel', 'novels', '책'], 'media.movie': ['movie', 'movies', 'film', 'films', '영화'], 'media.show': ['show', 'shows', 'series', '드라마'],
    'media.game': ['game', 'games', 'video games', '게임'], 'media.podcast': ['podcast', 'podcasts', '팟캐스트'], 'media.music': ['album', 'albums', 'songs', '노래'],
    'activity.sport': ['sport', 'sports', 'sports equipment', 'sporting', '스포츠', '스포츠용품', '운동'], 'activity.hobby': ['hobby', 'hobbies', '취미'],
    'activity.class': ['class', 'classes', 'course', 'courses', '수업', '강좌'], 'activity.craft': ['craft', 'crafts', 'crafting'], 'activity.travel': ['trip', 'trips', 'travel', '여행'],
    'food.restaurant': ['restaurant', 'restaurants', '식당', '맛집'], 'food.drink': ['drink', 'drinks', 'beverage', 'beverages', '음료'], 'food.dish': ['dish', 'dishes', 'recipe', 'recipes', '요리'],
    'health.fitness': ['workout', 'workouts', 'exercise', 'exercises', 'fitness'],
};
export function categoryWords(q) {
    const low = q.toLowerCase();
    return Object.entries(CATEGORY_WORDS).filter(([, ws]) => ws.some((w) => (/[가-힣]/.test(w) ? low.includes(w) : new RegExp(`\\b${w}\\b`).test(low)))).map(([c]) => c);
}
function eventTokens(r, dict) {
    const names = [r.object, r.place].flatMap((s) => (s ? [s.word, ...(s.dictId ? dict[s.dictId]?.same ?? [] : [])] : []));
    return new Set(tokens([...names, r.actor ?? '', r.target ?? '', ...r.extra, ...r.qty.flatMap((q) => [q.n, q.unit ?? '', q.of ?? ''])].join(' ')));
}
export function buildEventIndex(store) {
    store = viewOf(store);
    const byDict = new Map();
    const byRaw = new Map();
    const byToken = new Map();
    const push = (m, k, r) => { const l = m.get(k); if (l)
        l.push(r);
    else
        m.set(k, [r]); };
    const rawById = new Map(store.raws.filter((r) => !isGone(r)).map((r) => [r.rawId, r]));
    const live = store.records;
    for (const r of live) {
        for (const s of [r.object, r.place])
            if (s?.dictId)
                push(byDict, s.dictId, r);
        for (const id of r.rawIds)
            push(byRaw, id, r);
        for (const t of eventTokens(r, store.dict)) {
            let set = byToken.get(t);
            if (!set)
                byToken.set(t, (set = new Set()));
            set.add(r.id);
        }
    }
    return { byDict, byRaw, byToken, rawById, recById: new Map(live.map((r) => [r.id, r])), size: live.length };
}
export function askedSlot(q) {
    if (/\b(\w+)\s+or\s+(the\s+)?(\w+)/i.test(q) && /\b(first|earlier|before|after|later|more|less|older|newer|bigger|which)\b/i.test(q))
        return 'compare';
    if (/\bhow\s+many\b|몇\s*(번|개|명|대|곳)/i.test(q))
        return /\bhow\s+many\s+(days?|weeks?|months?|years?|hours?|minutes?)\b/i.test(q) ? 'when' : 'count';
    if (/\bhow\s+(much|long)\b|얼마/i.test(q))
        return 'qty';
    if (/\bwhen\b|\bwhat\s+(date|day|month|year|time)\b|\bago\b|언제|며칠/i.test(q))
        return 'when';
    if (/\bwhere\b|어디/i.test(q))
        return 'place';
    if (/\bwho\b|\bwhose\b|누구/i.test(q))
        return 'who';
    if (/\bwhat\b|\bwhich\b|뭐|무슨|어떤/i.test(q))
        return 'object';
    return 'fact';
}
function fills(r, slot, raw) {
    switch (slot) {
        case 'place': return r.place !== null || /\b(at|in|to)\s+[A-Z]/.test(raw);
        case 'when': return r.occurredAt !== null || /\b(today|yesterday|ago|last\s+\w+|on\s+\w+day|\d{1,2}(st|nd|rd|th)|january|february|march|april|may|june|july|august|september|october|november|december)\b/i.test(raw);
        case 'qty': return r.qty.length > 0 || /\d/.test(raw);
        case 'who': return r.actor !== null || r.target !== null;
        case 'object': return r.object !== null;
        default: return true;
    }
}
export const questionLabelInput = (question) => `[fixed actions]\n${ACTIONS.join(' ')}\n\n[fixed categories]\n${categoryList()}\n\n[question]\n${question}`;
export function readQuestionLabel(answer) {
    const m = /\{[\s\S]*\}/.exec(answer);
    if (!m)
        return null;
    try {
        const o = JSON.parse(m[0]);
        return { cats: (Array.isArray(o.cats) ? o.cats : []).filter(validCategory).slice(0, 3), words: (Array.isArray(o.words) ? o.words : []).map(str).filter((x) => x !== null).slice(0, 8), act: typeof o.act === 'string' && ACTIONS.includes(o.act) ? o.act : null, st: o.st === 'done' || o.st === 'not' || o.st === 'plan' ? o.st : null };
    }
    catch {
        return null;
    }
}
const ASK_ASSISTANT = /\byou\s+(said|told|wrote|recommended|suggested|mentioned|gave|listed|provided|shared|made)\b|\b(our|the|that)\s+(previous|earlier|last)\s+(chat|conversation)\b|\byou\b[^?]*\b(script|list|recipe|story|poem|itinerary|plan)\b/i;
const GATHER_Q = /\b(total|in\s+total|altogether|combined|order\s+of|how\s+many|the\s+most|most\s+\w+|all\s+(the|my)|each|every|so\s+far|since\s+the\s+start)\b|\bhow\s+much\b[^?]*\b(spent|spend|total|all)\b/i;
export const asksAboutMe = (q) => !ASK_ASSISTANT.test(q);
export const gatherAsk = (q) => GATHER_Q.test(q);
export const wideAsk = (q, slot) => slot === 'count' || gatherAsk(q) || /\b(total|in\s+total|altogether|combined|in\s+all|sum|order\s+of|from\s+(the\s+)?earliest|chronolog\w*|all\s+the)\b/i.test(q);
export function mergeSame(list) {
    if (!list.some((r) => r.same?.length))
        return list;
    const pos = new Map(list.map((r, i) => [r.id, i]));
    const parent = list.map((_, i) => i);
    const root = (i) => { while (parent[i] !== i) {
        parent[i] = parent[parent[i]];
        i = parent[i];
    } return i; };
    list.forEach((r, i) => { for (const id of r.same ?? []) {
        const j = pos.get(id);
        if (j !== undefined) {
            const a = root(i), b = root(j);
            if (a !== b)
                parent[Math.max(a, b)] = Math.min(a, b);
        }
    } });
    const groups = new Map();
    list.forEach((r, i) => { const g = root(i); (groups.get(g) ?? groups.set(g, []).get(g)).push(r); });
    const rich = (r) => r.qty.length * 2 + (r.occurredAt ? 1 : 0) + r.extra.length;
    const out = [];
    list.forEach((_, i) => {
        if (root(i) !== i)
            return;
        const g = groups.get(i);
        if (g.length === 1) {
            out.push(g[0]);
            return;
        }
        const rep = g.reduce((a, b) => (rich(b) > rich(a) ? b : a));
        const qty = [...rep.qty];
        for (const r of g)
            for (const q of r.qty)
                if (!qty.some((x) => x.n === q.n && x.of === q.of))
                    qty.push(q);
        out.push({ ...rep, rawIds: [...new Set(g.flatMap((r) => r.rawIds))], occurredAt: rep.occurredAt ?? g.find((r) => r.occurredAt)?.occurredAt ?? null, qty: qty.slice(0, 8), extra: [...new Set(g.flatMap((r) => r.extra))].slice(0, 8) });
    });
    return out;
}
export function findEvents(store, index, question, label, opt = {}) {
    store = viewOf(store);
    const rank = rankOf(store);
    const slot = askedSlot(question);
    const q = new Set([...tokens(question), ...(label?.words ?? []).flatMap((w) => tokens(w))]);
    const idf = (t) => Math.log(1 + Math.max(1, index.size) / (1 + (index.byToken.get(t)?.size ?? 0)));
    const paths = [];
    let read = 0;
    const score = new Map();
    const add = (r, s) => { read += 1; score.set(r.id, (score.get(r.id) ?? 0) + s); };
    const entries = Object.values(store.dict);
    const hitEntries = entries.filter((e) => [e.word, ...e.same].some((w) => { const tk = tokens(w); return tk.length > 0 && tk.every((t) => q.has(t)); }) || tokens(e.word).some((t) => q.has(t) && idf(t) > 2));
    for (const e of hitEntries)
        for (const r of index.byDict.get(e.id) ?? [])
            add(r, 2);
    for (const t of q)
        for (const id of index.byToken.get(t) ?? []) {
            const r = index.recById.get(id);
            if (r)
                add(r, idf(t));
        }
    if (label?.act)
        for (const id of score.keys())
            if (index.recById.get(id)?.action === label.act)
                score.set(id, (score.get(id) ?? 0) + 0.5);
    if (score.size > 0)
        paths.push('direct');
    const content = tokens(question).filter((t) => !/^\d+$/.test(t));
    const covers = (r) => {
        const own = new Set([...eventTokens(r, store.dict), ...r.rawIds.flatMap((id) => tokens(index.rawById.get(id)?.text ?? ''))]);
        return content.length === 0 ? 1 : content.filter((t) => own.has(t)).length / content.length;
    };
    const rawText = (r) => r.rawIds.map((id) => index.rawById.get(id)?.text ?? '').join(' ');
    const answers = (r) => fills(r, slot, rawText(r)) && covers(r) >= 0.5;
    const aboutMe = asksAboutMe(question);
    const aiList = (r) => r?.actor === 'assistant' && r.action === 'say';
    const w8 = (id) => { const r = index.recById.get(id); if (r?.actor !== 'assistant')
        return 1; if (aboutMe)
        return aiList(r) ? 0 : 0.3; return 1.5; };
    const numAsk = opt.numFirst !== false && (slot === 'qty' || slot === 'count' || slot === 'when' || slot === 'compare');
    const numW = (id) => { const r = index.recById.get(id); return numAsk && r?.actor === 'user' && (r.qty.length > 0 || r.occurredAt !== null) ? 1.5 : 1; };
    const ranked = () => [...score.entries()].filter(([id]) => w8(id) > 0).sort((a, b) => b[1] * w8(b[0]) * numW(b[0]) - a[1] * w8(a[0]) * numW(a[0])).map(([id]) => index.recById.get(id)).filter((r) => r !== undefined);
    let list = ranked();
    if (!list.some(answers) && hitEntries.length > 0) {
        const words = new Set(hitEntries.flatMap((e) => [norm(e.word), ...(e.up ? [norm(e.up)] : [])]));
        const kin = entries.filter((e) => !hitEntries.includes(e) && ((e.up && words.has(norm(e.up))) || words.has(norm(e.word))));
        for (const e of kin)
            for (const r of index.byDict.get(e.id) ?? [])
                add(r, 1);
        if (kin.length > 0) {
            paths.push('dict');
            list = ranked();
        }
    }
    const broad = broadAsk(question, slot);
    const broadIds = new Set();
    if (broad) {
        const heads = new Set(hitEntries.map((e) => norm(e.word)));
        const cats = new Set(categoryWords(question));
        const upChain = (e) => { const out = []; let cur = e; for (let i = 0; cur?.up && i < 6; i++) {
            out.push(norm(cur.up));
            cur = entries.find((x) => norm(x.word) === norm(cur.up));
        } return out; };
        const under = entries.filter((e) => upChain(e).some((u) => heads.has(u) || tokens(u).some((t) => q.has(t) && idf(t) > 1)) || (e.cat !== null && cats.has(e.cat)));
        for (const e of under)
            for (const r of index.byDict.get(e.id) ?? []) {
                add(r, 1.5);
                broadIds.add(r.id);
            }
        for (const r of index.recById.values())
            if (r.object?.cat && cats.has(r.object.cat)) {
                add(r, 1.5);
                broadIds.add(r.id);
            }
        if (broadIds.size > 0) {
            paths.push('broad');
            list = ranked();
        }
    }
    const k = opt.k ?? 15;
    list = mergeSame(list);
    const seen = new Set();
    const dedup = list.filter((r) => { const key = `${r.object?.dictId ?? r.object?.word ?? ''}|${r.rawIds.join(',')}|${r.action}`; if (seen.has(key))
        return false; seen.add(key); return true; });
    const answering = dedup.filter((r) => answers(r) || broadIds.has(r.id)).slice(0, slot === 'count' || broad ? 30 : k);
    const wide = opt.wide !== false && wideAsk(question, slot);
    const rest = dedup.filter((r) => !answering.includes(r));
    const partial = wide ? rest.filter((r) => r.actor === 'user').slice(0, 16) : rest.slice(0, Math.max(0, k - answering.length));
    let related = [];
    if (answering.length === 0) {
        const mids = new Set([...(label?.cats ?? []), ...partial.flatMap((r) => [midOf(r.object?.cat), midOf(r.place?.cat)])].filter((c) => c !== null));
        const taken = new Set(partial.map((r) => r.id));
        related = [...index.recById.values()].filter((r) => !taken.has(r.id) && w8(r.id) > 0 && [r.object?.cat, r.place?.cat].some((c) => c && mids.has(c))).sort((a, b) => byRank(rank, a, b) || b.recordedAt - a.recordedAt).slice(0, opt.relatedK ?? 8);
        read += related.length;
        if (related.length > 0)
            paths.push('related');
    }
    const pendAll = store.pending.map((id) => index.rawById.get(id)).filter((r) => r !== undefined);
    const pendK = opt.pendingK ?? 6;
    const pendingLines = pendAll
        .map((r) => ({ r, hits: tokens(r.text).filter((t) => q.has(t)).reduce((s, t) => s + idf(t), 0) })).filter((x) => x.hits > 0).sort((a, b) => b.hits - a.hits).slice(0, pendK).map((x) => x.r);
    if (pendingLines.length < pendK) {
        const have = new Set(pendingLines.map((r) => r.rawId));
        pendingLines.push(...pendAll.filter((r) => !have.has(r.rawId)).sort((a, b) => b.at - a.at).slice(0, pendK - pendingLines.length));
    }
    if (pendingLines.length > 0)
        paths.push('pending');
    let codeLines = [];
    if (opt.lineQuery) {
        const shown = new Set([...answering, ...partial].flatMap((r) => r.rawIds));
        const li = buildLineIndex(store.raws);
        codeLines = lineSearch(li, opt.lineQuery, opt.linesK ?? 8, shown).map((x) => index.rawById.get(x.rawId)).filter((r) => r !== undefined);
        if (opt.meaningLines?.length) {
            const have = new Set([...shown, ...codeLines.map((r) => r.rawId)]);
            codeLines = [...codeLines, ...opt.meaningLines.filter((id) => !have.has(id)).map((id) => index.rawById.get(id)).filter((r) => !!r && r.speaker === 'person').slice(0, 4)];
        }
        if (codeLines.length)
            paths.push('lines');
    }
    if (label)
        paths.push('qlabel');
    return { answering, partial, related, pendingLines, codeLines, slot, paths, read, partialCap: wide ? 16 : 8 };
}
const coreToks = (text) => tokens(text).filter((t) => !/^\d+$/.test(t) && !['day', 'days', 'week', 'weeks', 'month', 'months', 'time', 'new', 'passed', 'pass', 'many'].includes(t));
const NUMW = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, couple: 2, few: 3 };
const UNIT_DAYS = { day: 1, week: 7, month: 30, year: 365 };
export function relDate(text, at, tz) {
    const t = text.toLowerCase();
    let m;
    if ((m = /\b(today|this morning|tonight|this afternoon|this evening)\b/.exec(t)) && !/\bwhat\b[^.?]*\btoday\b/.test(t))
        return { said: m[1], day: dayOf(at, tz) };
    if ((m = /\b(?:i|we)(?:'ve| have)?\s+just\s+(?!wanted|want|need|wondering|thought|think)\w+/.exec(t)))
        return { said: m[0], day: dayOf(at, tz) };
    if ((m = /\byesterday\b/.exec(t)))
        return { said: 'yesterday', day: dayOf(at - DAY, tz) };
    if ((m = /\b(?:about\s+|around\s+|roughly\s+)?(\d+|a|an|one|two|three|four|five|six|seven|eight|nine|ten|couple of|few)\s+(day|week|month|year)s?\s+ago\b/.exec(t))) {
        const nw = m[1].replace(/ of$/, '');
        const n = /^\d+$/.test(nw) ? Number(nw) : NUMW[nw] ?? 1;
        return { said: m[0], day: dayOf(at - n * (UNIT_DAYS[m[2]] ?? 1) * DAY, tz) };
    }
    if ((m = /\blast\s+(week|weekend|month)\b/.exec(t)))
        return { said: m[0], day: dayOf(at - (m[1] === 'month' ? 30 : 7) * DAY, tz) };
    return null;
}
const ACT_WORD = { see: 'saw/watched', do: 'did', eat: 'ate', drink: 'drank', go: 'went to', give: 'gave', receive: 'got', buy: 'bought', meet: 'met', work: 'worked on', have: 'has', like: 'likes', learn: 'learned', make: 'made', use: 'used', say: 'said' };
export function decodeEvent(r) {
    const verb = r.status === 'done' ? ACT_WORD[r.action] ?? r.action : `${r.status === 'not' ? 'did NOT' : 'planned to'} ${r.action}`;
    const parts = [`${r.actor ?? '(someone)'} ${verb}`];
    if (r.object)
        parts.push(r.object.word);
    if (r.target)
        parts.push(`(to/with ${r.target})`);
    if (r.place)
        parts.push(`at ${r.place.word}`);
    if (r.qty.length)
        parts.push(`[${r.qty.map((q) => [q.n, q.unit, q.of].filter(Boolean).join(' ')).join('; ')}]`);
    if (r.extra.length)
        parts.push(`{${r.extra.join('; ')}}`);
    if (r.unsure)
        parts.push('(hazy: details faded)');
    return parts.join(' ');
}
function dateOf(r, askAt, tz) {
    const said = dayOf(r.recordedAt, tz);
    if (!r.occurredAt)
        return `happened: unknown (said on: ${said})`;
    const at = parseLocal(r.occurredAt.length === 7 ? `${r.occurredAt}-15` : r.occurredAt, tz);
    const days = at === null ? null : Math.round((askAt - at) / DAY);
    const rel = days === null ? '' : days >= 0 ? `, ${days} days before today` : `, ${-days} days after today`;
    return `happened: ${r.occurredAt}${r.occurredAt.length === 7 ? ' (month only)' : ''}${rel} (said on: ${said})`;
}
export function tableRows(text, q, maxRows = 3) {
    const lines = text.split('\n');
    const out = [];
    for (let i = 0; i < lines.length; i++) {
        if (!/^\s*\|.*\|\s*$/.test(lines[i] ?? ''))
            continue;
        let j = i;
        while (j < lines.length && /^\s*\|.*\|\s*$/.test(lines[j] ?? ''))
            j++;
        const block = lines.slice(i, j).map((l) => l.trim()).filter((l) => !/^\|[\s|:-]+\|$/.test(l));
        i = j;
        if (block.length < 2)
            continue;
        const [head, ...rows] = block;
        const hit = (l) => new Set(tokens(l).filter((t) => q.has(t))).size;
        const scored = rows.map((l) => ({ l, n: hit(l) })).filter((x) => x.n > 0);
        if (!scored.length)
            continue;
        const top = Math.max(...scored.map((x) => x.n));
        const pick = (top >= 2 ? scored.filter((x) => x.n === top) : scored).slice(0, maxRows).map((x) => x.l);
        out.push([head, ...pick].join(' / '));
    }
    return out.length ? out.join(' // ') : null;
}
export function cleanExcerpt(text, q, max) {
    const table = text.length > max ? tableRows(text, q) : null;
    const base = cleanExcerptFlat(text, q, max);
    return table ? `${base} [table header + matching rows: ${table}]` : base;
}
function cleanExcerptFlat(text, q, max) {
    const flat = text.replace(/\s+/g, ' ').trim();
    if (flat.length <= max)
        return flat;
    const low = flat.toLowerCase();
    const spots = [];
    for (const w of new Set(words(flat)))
        if (tokens(w).some((t) => q.has(t))) {
            let i = low.indexOf(w);
            while (i >= 0) {
                spots.push(i);
                i = low.indexOf(w, i + w.length);
            }
        }
    const spotW = [];
    for (const w of new Set(words(flat)))
        if (tokens(w).some((t) => q.has(t))) {
            let i = low.indexOf(w);
            while (i >= 0) {
                spotW.push({ at: i, w });
                i = low.indexOf(w, i + w.length);
            }
        }
    const freq = new Map();
    for (const x of spotW)
        freq.set(x.w, (freq.get(x.w) ?? 0) + 1);
    let start = 0;
    let best = -1;
    for (const s of spots) {
        const from = Math.max(0, Math.min(s - Math.floor(max / 4), flat.length - max));
        const inWin = new Set(spotW.filter((x) => x.at >= from && x.at < from + max).map((x) => x.w));
        const n = [...inWin].reduce((a, w) => a + 1 / (freq.get(w) ?? 1), 0);
        if (n > best) {
            best = n;
            start = from;
        }
    }
    while (start > 0 && !/\s/.test(flat[start - 1] ?? ' '))
        start--;
    let end = Math.min(flat.length, start + max);
    while (end < flat.length && !/\s/.test(flat[end] ?? ' '))
        end++;
    return `${start > 0 ? '…' : ''}${flat.slice(start, end)}${end < flat.length ? '…' : ''}`;
}
const ORDINAL_WORDS = { first: 1, second: 2, third: 3, fourth: 4, fifth: 5, sixth: 6, seventh: 7, eighth: 8, ninth: 9, tenth: 10 };
export function ordinalAsked(q) {
    const m = /\b(\d{1,3})(?:st|nd|rd|th)\b/i.exec(q);
    if (m)
        return Number(m[1]);
    const w = /\b(first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth)\s+(?!time\b)\w+/i.exec(q);
    return w ? ORDINAL_WORDS[w[1].toLowerCase()] ?? null : null;
}
const itemAt = (text, n) => {
    const m = new RegExp(`(?:^|\\n|\\s)(?:\\*\\*)?${n}[.)]\\s+(.+?)(?=\\s(?:\\*\\*)?${n + 1}[.)]\\s|\\n|$)`).exec(text);
    return m ? m[1].replace(/\*\*/g, '').trim().slice(0, 300) : null;
};
export function keyPassages(index, found, question, tz, max = 3) {
    const who = (r) => (whoOf(r, 'assistant'));
    const out = [];
    const n = ordinalAsked(question);
    if (n !== null && n > 0) {
        const lists = [...index.rawById.values()].filter((r) => r.speaker === 'friend' && itemAt(r.text, n) !== null && (itemAt(r.text, n - 1) !== null || itemAt(r.text, n + 1) !== null || n === 1));
        for (const r of lists.slice(0, 3)) {
            const items = [n - 1, n, n + 1].map((k) => (k > 0 ? itemAt(r.text, k) : null)).map((t, i) => (t ? `#${n - 1 + i}${i === 1 ? ' ←' : ''} ${t}` : null)).filter(Boolean);
            out.push(`- ${who(r)} (${dayOf(r.at, tz)}, ${r.rawId}) numbered list, items around #${n}: ${items.join(' | ')}`);
        }
    }
    const ids = new Set([...found.answering, ...found.partial, ...found.related].flatMap((r) => r.rawIds));
    for (const r of [...(found.codeLines ?? []), ...found.pendingLines])
        ids.add(r.rawId);
    const pool = [...ids].map((id) => index.rawById.get(id)).filter((r) => r !== undefined);
    const mine = asksAboutMe(question) ? 'person' : 'friend';
    const sents = [];
    for (const r of pool)
        for (const t of r.text.replace(/\s+/g, ' ').split(/(?<=[.!?])\s+(?=[A-Z"(])|\s(?=\d{1,3}[.)]\s)/))
            if (t.length > 15)
                sents.push({ r, text: t.trim(), toks: new Set(tokens(t)) });
    const q = new Set(coreToks(question).filter((t) => !['remind', 'remember', 'mention', 'mentioned', 'conversation', 'previous', 'earlier', 'talk', 'talked', 'told', 'tell', 'look', 'looking', 'back', 'wondering'].includes(t)));
    const df = new Map();
    for (const s of sents)
        for (const t of s.toks)
            if (q.has(t))
                df.set(t, (df.get(t) ?? 0) + 1);
    const score = (s) => [...s.toks].filter((t) => q.has(t)).reduce((a, t) => a + 1 / (df.get(t) ?? 1), 0) * (s.r.speaker === mine ? 1 : 0.5);
    const seen = new Set();
    const top = sents.map((s) => ({ s, v: score(s) })).filter((x) => x.v > 0 && [...x.s.toks].filter((t) => q.has(t)).length >= (q.size >= 3 ? 2 : 1)).sort((a, b) => b.v - a.v || a.s.r.at - b.s.r.at);
    const best = top[0]?.v ?? 0;
    for (const { s, v } of top) {
        if (v < best * 0.5)
            break;
        if (out.length >= max + (n !== null ? 3 : 0) || seen.has(s.text))
            continue;
        seen.add(s.text);
        out.push(`- ${who(s.r)} (${dayOf(s.r.at, tz)}, ${s.r.rawId}): "${s.text.length > 300 ? `${s.text.slice(0, 300)}…` : s.text}"`);
    }
    return out.length ? ['[Key passages — original sentences closest to the question, with who said it and when. Read these first]', ...out] : [];
}
export function renderFound(store, index, found, question, askAt, tz, excerptChars = 400, notesV2 = false) {
    store = viewOf(store);
    const q = new Set(tokens(question));
    const shownRaw = new Set();
    const src = (r) => r.rawIds.flatMap((id) => {
        if (shownRaw.has(id))
            return [`    source: (same line as above, ${id})`];
        const raw = index.rawById.get(id);
        if (!raw)
            return [];
        shownRaw.add(id);
        return [`    source ${id} ${whoOf(raw, 'assistant')} (${dayOf(raw.at, tz)}${relNote(raw)}): "${cleanExcerpt(raw.text, q, excerptChars)}"`];
    }).slice(0, 2);
    const relNote = (raw) => { if (raw.speaker !== 'person')
        return ''; const d = relDate(raw.text, raw.at, tz); return d && d.day !== dayOf(raw.at, tz) || (d && d.said !== 'yesterday') ? `; "${d.said}" here = ${d.day}` : ''; };
    const line = (r, note = '') => lineInner(r, note);
    const lineInner = (r, note = '') => [`- ${decodeEvent(r)} — ${dateOf(r, askAt, tz)}${note}`, ...(r.history ?? []).map((h) => `    earlier value: ${h.object?.word ?? ''} ${h.qty.map((x) => [x.n, x.unit, x.of].filter(Boolean).join(' ')).join('; ')}${earlierWho(r, h)} (said on ${dayOf(h.recordedAt, tz)})`), ...src(r)].join('\n');
    const out = [];
    const ans = found.answering;
    const latest = new Map();
    for (const r of ans) {
        const key = r.object?.dictId;
        if (key && (!latest.get(key) || latest.get(key).recordedAt < r.recordedAt))
            latest.set(key, r);
    }
    const multi = new Set([...latest.keys()].filter((key) => ans.filter((r) => r.object?.dictId === key).length > 1));
    const mark = (r) => (r.object?.dictId && multi.has(r.object.dictId) && latest.get(r.object.dictId) === r ? '  ← most recent mention of this (current value)' : '');
    if (notesV2)
        out.push(...keyPassages(index, found, question, tz));
    const timeSort = found.slot === 'when' || found.slot === 'compare';
    const order = timeSort ? [...ans].sort((a, b) => String(a.occurredAt ?? '9').localeCompare(String(b.occurredAt ?? '9')) || a.recordedAt - b.recordedAt) : ans;
    out.push('[Records that answer the question]', ...(order.length ? order.map((r) => line(r, mark(r))) : [notesV2 ? '(no record card — see the key passages and source lines)' : '(none — nothing in memory fills what was asked)']));
    if (found.partial.length)
        out.push(notesV2 ? '[Other found records — check each against the question]' : '[Found but does NOT fill what was asked — do not treat as the answer]', ...found.partial.slice(0, found.partialCap ?? 8).map((r) => line(r)));
    if (found.related.length)
        out.push(notesV2 ? '[Related records — same category one level up]' : '[Related candidates — same category one level up, NOT direct matches; never state them as the answer]', ...found.related.map((r) => line(r)));
    const prevAsk = (() => { const order = store.raws.filter((x) => !isGone(x)); const pos = new Map(order.map((x, i) => [x.rawId, i])); return (r) => { const i = pos.get(r.rawId); const p = i ? order[i - 1] : undefined; return r.speaker === 'person' && p && p.speaker !== 'person' && dayOf(p.at, tz) === dayOf(r.at, tz) && p.text.length <= 160 && /\?\s*$/.test(p.text.trim()) ? p : null; }; })();
    if (found.codeLines?.length)
        out.push(notesV2 ? '[Source lines found by the word index — original words]' : '[Source lines found by the word index — original words, no record card; check they really answer]', ...[...found.codeLines].sort((a, b) => a.at - b.at).map((r) => { const p = notesV2 ? prevAsk(r) : null; return `${p ? `- (asked just before, ${p.rawId}) assistant: "${cleanExcerpt(p.text, q, 160)}"\n` : ''}- ${whoOf(r, 'assistant')} (${dayOf(r.at, tz)}, ${r.rawId}${relNote(r)}): "${cleanExcerpt(r.text, q, excerptChars)}"`; }));
    if (found.pendingLines.length)
        out.push('[Unprocessed raw lines (not yet coded)]', ...found.pendingLines.sort((a, b) => a.at - b.at).map((r) => `- ${whoOf(r, 'assistant')} (${dayOf(r.at, tz)}): "${cleanExcerpt(r.text, q, excerptChars)}"`));
    return out.join('\n');
}
export function topDayRaws(store, found, tz, max = 2500, days = 3, prefer = [], near = 0) {
    store = viewOf(store);
    const score = new Map();
    const hitIds = new Set();
    const add = (ids, w) => { for (const id of ids) {
        hitIds.add(id);
        score.set(id, (score.get(id) ?? 0) + w);
    } };
    for (const r of found.answering)
        add(r.rawIds, 2);
    for (const r of found.partial)
        add(r.rawIds, 1);
    add([...(found.codeLines ?? []), ...found.pendingLines].map((r) => r.rawId), 1);
    const raws = store.raws.filter((r) => !isGone(r));
    const pos = new Map(raws.map((r, i) => [r.rawId, i]));
    const dayScore = new Map();
    for (const [id, w] of score) {
        const i = pos.get(id);
        if (i === undefined)
            continue;
        const d = dayOf(raws[i].at, tz);
        dayScore.set(d, (dayScore.get(d) ?? 0) + w);
    }
    const ranked = [...dayScore.entries()].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? 1 : -1)).map(([d]) => d);
    const preferDay = new Map();
    for (const id of prefer) {
        const i = pos.get(id);
        if (i === undefined)
            continue;
        hitIds.add(id);
        const d = dayOf(raws[i].at, tz);
        preferDay.set(d, (preferDay.get(d) ?? 0) + 1);
    }
    const first = [...preferDay.entries()].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? 1 : -1)).slice(0, 2).map(([d]) => d);
    const top = [...first, ...ranked.filter((d) => !first.includes(d))].slice(0, days).sort();
    if (!top.length)
        return '';
    const lineOf = (r) => `${r.rawId} ${whoOf(r, 'you')}: ${r.text.replace(/\s+/g, ' ').slice(0, 300)}`;
    const out = ['[Raw conversation of the days the found lines come from]'];
    let left = max - out[0].length;
    top.forEach((d, n) => {
        const budget = Math.floor(left / (top.length - n));
        const day = raws.filter((r) => dayOf(r.at, tz) === d);
        const keep = new Set();
        let used = 0;
        const take = (i) => { if (i < 0 || i >= day.length || keep.has(i))
            return true; const c = lineOf(day[i]).length + 1; if (used + c > budget)
            return false; keep.add(i); used += c; return true; };
        const seeds = day.map((r, i) => (hitIds.has(r.rawId) ? i : -1)).filter((i) => i >= 0);
        for (const i of seeds)
            take(i);
        for (const i of seeds)
            for (let k = -near; k <= near; k++)
                if (i + k >= 0 && i + k < day.length && !keep.has(i + k)) {
                    keep.add(i + k);
                    used += lineOf(day[i + k]).length + 1;
                }
        for (let k = 1; k < day.length; k++) {
            const before = keep.size;
            for (const i of seeds) {
                take(i - k);
                take(i + k);
            }
            if (keep.size === before && used >= budget - 120)
                break;
        }
        const idx = [...keep].sort((a, b) => a - b);
        if (!idx.length)
            return;
        const lines = [`== ${d} ==`];
        let prev = -2;
        for (const i of idx) {
            if (prev >= 0 && i > prev + 1)
                lines.push('…');
            lines.push(lineOf(day[i]));
            prev = i;
        }
        const block = lines.join('\n');
        out.push(block);
        left -= block.length + 1;
    });
    if (near > 0) {
        const strong = new Set([...found.answering.flatMap((r) => r.rawIds), ...prefer]);
        const byDay = new Map();
        raws.forEach((r, i) => { if (!strong.has(r.rawId))
            return; const d = dayOf(r.at, tz); if (top.includes(d))
            return; const set = byDay.get(d) ?? new Set(); for (let k = -near; k <= near; k++) {
            const j = i + k;
            if (j >= 0 && j < raws.length && dayOf(raws[j].at, tz) === d)
                set.add(j);
        } byDay.set(d, set); });
        let extra = 0;
        const blocks = [];
        for (const d of [...byDay.keys()].sort()) {
            const idx = [...byDay.get(d)].sort((a, b) => a - b);
            const lines = [`== ${d} (next to found lines) ==`];
            let prev = -2;
            for (const i of idx) {
                if (prev >= 0 && i > prev + 1)
                    lines.push('…');
                lines.push(lineOf(raws[i]));
                prev = i;
            }
            const block = lines.join('\n');
            if (extra + block.length > 1200)
                break;
            blocks.push(block);
            extra += block.length + 1;
        }
        if (blocks.length)
            out.push(...blocks);
    }
    return out.length > 1 ? out.join('\n') : '';
}
export function aboutFromNotes(store, _tz, max = 500) {
    store = viewOf(store);
    const person = new Set(store.raws.filter((r) => r.speaker === 'person' && !r.deleted).map((r) => r.rawId));
    const notes = liveAbout(store)
        .map((n) => ({ ...n, rawIds: n.rawIds.filter((id) => person.has(id)) }))
        .filter((n) => n.rawIds.length > 0)
        .sort((a, b) => a.at - b.at);
    if (!notes.length)
        return '';
    const clean = (v) => v.replace(/\s+/g, ' ').trim().slice(0, 30);
    const told = (n) => n.how !== 'passing';
    const of = (slot) => notes.filter((n) => n.slot === slot && clean(n.value));
    const same = (a, b) => a === b || (Math.min(a.length, b.length) >= 2 && (a.includes(b) || b.includes(a)));
    let name = null;
    for (const n of of('name')) {
        const v = clean(n.value);
        if (n.change === 'ended')
            continue;
        if (name === null)
            name = v;
        else if (same(name, v)) {
            if (v.length > name.length)
                name = v;
        }
        else if (n.change === 'changed' && told(n))
            name = v;
    }
    const people = [];
    const find = (who, rel) => people.find((p) => same(p.who, who) || (rel && who === rel && p.rel === rel) || (p.who === p.rel && p.rel === rel && rel !== ''));
    for (const n of of('rel')) {
        const who = clean(n.value);
        const rel = n.rel ? clean(n.rel) : '';
        const p = find(who, rel);
        if (!p) {
            people.push({ who, rel, ended: n.change === 'ended', endWhen: n.change === 'ended' ? n.when ?? null : null });
            continue;
        }
        if (who.length > p.who.length && p.who !== p.rel)
            p.who = who;
        else if (p.who === p.rel && who !== rel)
            p.who = who;
        if (n.change === 'ended') {
            if (!p.ended) {
                p.ended = true;
                p.endWhen = n.when ?? null;
            }
            else if (!p.endWhen && n.when)
                p.endWhen = n.when;
            continue;
        }
        if (n.change === 'changed' && rel && rel !== who) {
            p.rel = rel;
            if (p.ended) {
                p.ended = false;
                p.endWhen = null;
            }
        }
        else if (!p.rel && rel)
            p.rel = rel;
    }
    const one = (v) => (v.rel && v.rel !== v.who && !same(v.rel, v.who) ? `${v.rel} ${v.who}` : v.who.length >= v.rel.length ? v.who : v.rel);
    const rel = people.slice(0, 12).map((v) => (v.ended ? `${v.who}(전엔 ${v.rel && !same(v.rel, v.who) ? v.rel : '관계'}${v.endWhen ? `, ${v.endWhen} 끝남` : ', 끝남'})` : one(v)));
    const seq = (slot) => {
        const list = [];
        const at = (v) => list.findIndex((x) => same(x.v, v));
        for (const n of of(slot)) {
            const v = clean(n.value);
            const i = at(v);
            if (n.change === 'ended') {
                if (i >= 0)
                    list[i].ended = true;
                continue;
            }
            if (i >= 0) {
                if (!list[i].ended && v.length > list[i].v.length && list[i].v.length >= 2 && v.includes(list[i].v))
                    list[i].v = v;
                if (!list[i].when && n.when && n.change === 'changed')
                    list[i].when = n.when;
                continue;
            }
            const cur = list.filter((x) => !x.ended);
            if (cur.length === 0 || (n.change === 'changed' && told(n))) {
                for (const x of cur)
                    x.ended = true;
                list.push({ v, when: n.change === 'changed' ? n.when ?? null : null, ended: false });
            }
        }
        const now = [...list].reverse().find((x) => !x.ended);
        const prev = [...list].reverse().find((x) => x !== now);
        return now ? `${now.v}${now.when ? ` (${now.when})` : ''}${prev ? ` · 전엔 ${prev.v}` : ''}` : prev ? `없음 · 전엔 ${prev.v}` : '';
    };
    const pets = [];
    for (const n of of('pet')) {
        const v = clean(n.value);
        const p = pets.find((x) => same(x.v, v));
        if (!p) {
            if (n.change !== 'ended')
                pets.push({ v, gone: false });
        }
        else if (n.change === 'ended')
            p.gone = true;
    }
    const petNow = pets.filter((p) => !p.gone).map((p) => p.v);
    const petGone = pets.filter((p) => p.gone).map((p) => p.v);
    const lines = ['[Always-known table (from memory notes; first known value kept)]'];
    if (name)
        lines.push(`이름: ${name}`);
    if (rel.length)
        lines.push(`관계: ${rel.join(' · ')}`);
    const work = seq('work');
    if (work)
        lines.push(`직장: ${work}`);
    const home = seq('home');
    if (home)
        lines.push(`사는 곳: ${home}`);
    if (pets.length)
        lines.push(`반려동물: ${petNow.length ? petNow.join(' · ') : '없음'}${petGone.length ? ` (전엔 ${petGone.join(' · ')})` : ''}`);
    return lines.length > 1 ? lines.join('\n').slice(0, max) : '';
}
export function linkedCards(store, given, tz, max = 1500) {
    store = viewOf(store);
    const shown = new Set(given.match(/\br\d+\b/g) ?? []);
    const byId = new Map(store.raws.filter((r) => !isGone(r)).map((r) => [r.rawId, r]));
    const out = ['[Cards linked to the lines above, with their other source lines]'];
    let len = out[0].length;
    for (const r of store.records) {
        if (r.rawIds.length < 2 || !r.rawIds.some((id) => shown.has(id)))
            continue;
        const others = r.rawIds.filter((id) => !shown.has(id) && byId.get(id));
        if (!others.length)
            continue;
        const block = [`- ${r.occurredAt ?? dayOf(r.recordedAt, tz)} ${decodeEvent(r)} (from ${r.rawIds.join(',')})`, ...others.map((id) => { const x = byId.get(id); return `  ${id} ${dayOf(x.at, tz)} ${whoOf(x, 'you')}: ${x.text.replace(/\s+/g, ' ').slice(0, 200)}`; })].join('\n');
        if (len + block.length + 1 > max)
            break;
        out.push(block);
        len += block.length + 1;
        for (const id of others)
            shown.add(id);
    }
    return out.length > 1 ? out.join('\n') : '';
}
const GEO_CATS = ['place.city', 'place.country'];
const GATHER_FILLER = /^(올해|작년|요즘|최근|오늘|어제|언제|어디|어디어디|뭐|뭐였지|얘기|얘기했|몇\s*번|횟수|장소|이유|이유들|같이|담당|맡은|회사|직장|정리|기록|과거|전에)$/;
export const GATHER_KO = /어떻게\s*\S{0,4}(올라|내려|늘었|줄었|바뀌|변했)|언제\s*\S{0,6}(올라|바뀌|변했)|순서|차례|다\s*(뭐|어디|누구|몇)|몇\s*번|어디\s*어디|뭐\s*뭐|누구\s*누구|어떻게\s*(변|바뀌)|변화|바뀌어\s*왔|제일|가장|최고|모두|전부|여태|지금까지|두\s*(개|가지|번|곳)|세\s*(개|가지|번|곳)/;
export function gatherCards(store, _found, question, tz, k = 20, topicWords = [], force = false, max = 1500, opt = {}) {
    store = viewOf(store);
    if (!force && !GATHER_KO.test(question) && !GATHER_Q.test(question))
        return '';
    const rank = rankOf(store);
    const bg = opt.background ?? '';
    const topics = [...new Set(topicWords.map((w) => w.trim()).filter((w) => w.length >= 2 && !GATHER_FILLER.test(w) && !(bg && bg.includes(w))))];
    const act = typeof opt.act === 'string' && opt.act ? opt.act : null;
    const cats = new Set((opt.cats ?? []).filter((c) => typeof c === 'string'));
    const moneyAsked = [...cats].some((c) => c.startsWith('money.'));
    const geoAsked = GEO_CATS.some((c) => cats.has(c));
    const slotted = !!act || cats.size > 0;
    if (!topics.length && !slotted)
        return '';
    const byId = new Map(store.raws.filter((r) => !isGone(r)).map((r) => [r.rawId, r]));
    const day = (r) => r.occurredAt ?? dayOf(r.recordedAt, tz);
    const textOf = (r) => [r.object?.word ?? '', r.place?.word ?? '', ...r.extra, ...r.qty.map((q) => `${q.n} ${q.unit ?? ''} ${q.of ?? ''}`)].join(' ');
    const cards = store.records.filter((r) => r.actor !== 'assistant');
    const wide = Math.max(30, Math.ceil(cards.length * 0.1));
    const narrow = topics.filter((w) => cards.filter((r) => textOf(r).includes(w)).length <= wide);
    if (!narrow.length && !slotted)
        return '';
    const core = narrow.filter((w) => question.includes(w));
    const need = new Set(opt.need ?? []);
    const slotOf = (r) => Number((need.has('place') && !!r.place) || (need.has('when') && !!r.occurredAt) || ((need.has('count') || need.has('qty')) && r.qty.length > 0));
    const qWords = core.length ? core : narrow;
    const rawOf = (r) => r.rawIds.map((id) => byId.get(id)?.text ?? '').join(' ');
    const countPlace = need.has('count') || need.has('place');
    const scored = cards.map((r) => {
        const t = textOf(r);
        const c = core.filter((w) => t.includes(w)).length;
        const s = narrow.filter((w) => t.includes(w)).length;
        const A = !!act && r.action === act;
        const C = (!!r.object?.cat && cats.has(r.object.cat)) || (!!r.place?.cat && cats.has(r.place.cat)) || (moneyAsked && r.qty.some((q) => /원/.test(q.unit ?? ''))) || (geoAsked && GEO_CATS.includes(r.place?.cat ?? ''));
        const obj = r.object?.word ?? '';
        const wx = A || C ? c + qWords.filter((w) => rawOf(r).includes(w)).length + (obj.length >= 2 && qWords.some((w) => w !== obj && w.startsWith(obj)) ? 1 : 0) : c;
        const tier = (A || C) && wx > 0 ? 4 : A && C ? 3 : c > 0 ? 2 : 0;
        return { r, c, s, tier, mine: Number(r.actor === 'user' && r.status === 'done') };
    }).filter((x) => x.s > 0 || x.tier >= 3);
    const picked = scored.sort((a, b) => Math.min(b.tier, 3) - Math.min(a.tier, 3) || (countPlace ? b.mine - a.mine : 0) || b.tier - a.tier || b.c - a.c || slotOf(b.r) - slotOf(a.r) || b.s - a.s || byRank(rank, a.r, b.r) || b.r.recordedAt - a.r.recordedAt).slice(0, k);
    const slotFit = new Set(picked.filter((x) => x.tier >= 3).map((x) => x.r.id));
    const head = '[Cards on the asked topic, in time order (for "all / how many / changes / order / the most" questions), each with its source line]';
    const pack = (per, cut) => {
        let len = head.length;
        const seen = new Set();
        const kept = [];
        for (const { r } of picked) {
            const raws = (per === 1 ? r.rawIds.slice(0, 1) : r.rawIds).map((id) => byId.get(id)).filter((x) => x !== undefined && !seen.has(x.rawId)).slice(0, per);
            const block = `- ${day(r)} ${decodeEvent(r)} (${r.rawIds.join(',')})${raws.map((raw) => `\n  ${raw.rawId} ${whoOf(raw, 'you')}: ${raw.text.replace(/\s+/g, ' ').slice(0, cut)}`).join('')}`;
            if (len + block.length + 1 > max)
                continue;
            for (const raw of raws)
                seen.add(raw.rawId);
            kept.push({ r, block });
            len += block.length + 1;
        }
        return kept;
    };
    const allFit = (list) => [...slotFit].every((id) => list.some((x) => x.r.id === id));
    let kept = pack(opt.rawsPer ?? 3, 160);
    if (!allFit(kept))
        kept = pack(1, 100);
    if (!allFit(kept))
        kept = pack(0, 0);
    kept.sort((a, b) => (day(a.r) < day(b.r) ? -1 : day(a.r) > day(b.r) ? 1 : a.r.recordedAt - b.r.recordedAt));
    const out = [head, ...kept.map((x) => x.block)];
    return out.length > 1 ? out.join('\n') : '';
}
export function nextReplies(store, given, tz, max = 1200) {
    store = viewOf(store);
    const shown = new Set(given.match(/\br\d+\b/g) ?? []);
    const raws = store.raws;
    const out = ['[What you (the assistant) replied right after those user lines]'];
    let len = out[0].length;
    raws.forEach((r, i) => {
        const nx = raws[i + 1];
        if (isGone(r) || r.speaker !== 'person' || !shown.has(r.rawId) || !nx || isGone(nx) || nx.speaker === 'person' || shown.has(nx.rawId) || dayOf(nx.at, tz) !== dayOf(r.at, tz))
            return;
        const line = `${nx.rawId} ${dayOf(nx.at, tz)} you (after ${r.rawId}): ${nx.text.replace(/\s+/g, ' ').slice(0, 300)}`;
        if (len + line.length + 1 > max)
            return;
        out.push(line);
        len += line.length + 1;
        shown.add(nx.rawId);
    });
    return out.length > 1 ? out.join('\n') : '';
}
export function aboutUsCards(store, tz, max = 1200) {
    store = viewOf(store);
    const byId = new Map(store.raws.filter((r) => !isGone(r)).map((r) => [r.rawId, r]));
    const cards = store.records
        .filter((r) => (r.object?.cat === ASSISTANT_CAT || r.place?.cat === ASSISTANT_CAT) && r.rawIds.some((id) => byId.get(id)?.speaker === 'person'))
        .sort((a, b) => a.recordedAt - b.recordedAt);
    const pick = [...new Set([...cards.slice(0, 3), ...cards.slice(-5)])];
    const head = '[What the user has said about you, oldest first]';
    let len = head.length;
    const kept = [];
    for (const r of pick) {
        const src = r.rawIds.map((id) => byId.get(id)).filter((x) => !!x && x.speaker === 'person');
        const block = [`- ${r.occurredAt ?? dayOf(r.recordedAt, tz)} ${decodeEvent(r)} (from ${r.rawIds.join(',')})`, ...src.map((x) => `  ${x.rawId} ${dayOf(x.at, tz)} user: ${x.text.replace(/\s+/g, ' ').slice(0, 200)}`)].join('\n');
        if (len + block.length + 1 > max)
            continue;
        kept.push({ at: r.recordedAt, block });
        len += block.length + 1;
    }
    return kept.length ? [head, ...kept.sort((a, b) => a.at - b.at).map((k) => k.block)].join('\n') : '';
}
export function aboutEvidence(store, words, given, tz, max = 1200) {
    store = viewOf(store);
    const shown = new Set(given.match(/\br\d+\b/g) ?? []);
    const squash = (x) => x.replace(/\s+/g, '').toLowerCase();
    const text = squash(words.join(' '));
    const hit = (x) => { const v = squash(x ?? ''); return v.length >= 2 && text.includes(v); };
    const byId = new Map(store.raws.filter((r) => !isGone(r)).map((r) => [r.rawId, r]));
    const out = ['[Source lines of the always-known facts named in the question]'];
    let len = out[0].length;
    for (const n of liveAbout(store)) {
        if (!hit(n.value) && !hit(n.rel))
            continue;
        for (const id of n.rawIds) {
            const r = byId.get(id);
            if (!r || r.speaker !== 'person' || shown.has(id))
                continue;
            const line = `${id} ${dayOf(r.at, tz)} user: ${r.text.replace(/\s+/g, ' ').slice(0, 300)}`;
            if (len + line.length + 1 > max)
                break;
            out.push(line);
            len += line.length + 1;
            shown.add(id);
        }
    }
    return out.length > 1 ? out.join('\n') : '';
}
export const TIDY_INSTRUCTION = [
    '#task: tidy',
    'You keep a small always-known table about the USER: name, people (with relation), workplace, home, pet.',
    'Below are candidate notes (written earlier, chunk by chunk; they can be wrong or missing) and memory cards about home, work, pets and people, each with its source lines, in time order.',
    'Decide the table as it stands at the end. Rules:',
    '- Use only USER lines as evidence (lines marked "user"). Never the assistant\'s guesses.',
    '- A change (moved, started a new job, new pet) only when a line says it actually happened. An interview, an offer, a contract, a plan or a wish is not a change yet.',
    '- A relation is ended only when a USER line says it is over (broke up, cut ties, divorced, passed away). Drifting apart, rare contact or no reply is not ended.',
    '- The relation word is the latest state of the relation. For an ended relation, write the relation word it had right before it ended.',
    '- People: only people whose relation to the user the user told. Each person once.',
    '- A bare title or common word with no name (선배, 동료, 친구, 언니, 그 사람) said in passing is not a person: leave it out. Keep a title when two or more user lines use it for the same one person (a boss always called by title). A family member called only by the family word (아버지, 형, 할머니) is one specific person: keep it. If unsure about a non-family title, leave it out.',
    '- Drop a candidate whose source line does not mean it. Add a fact the cards and lines show clearly even if no candidate has it.',
    '- Value forms: a pet is its name only; a home is the neighborhood name only; a workplace is the company and department name only.',
    '- Write every value exactly as it is written in its source line, in the original language. Use the fullest form of the name that appears (surname + given name if a line has it). Never romanize.',
    '- Dates: only when a line shows the day the thing happened (each line starts with the day it was said; "today", "yesterday" or a written date count). The day the user merely mentioned it is not a date. Same for the day a relation ended. Otherwise null.',
    '- For each value give the USER line ids (r123) that show it.',
    'Answer only one JSON object:',
    '{"name":{"value":"…","raws":["r1"]} or null,',
    ' "people":[{"who":"name as written","rel":"relation word as written","ended":false,"endWhen":"YYYY-MM-DD or null","raws":["r1"]}],',
    ' "work":{"now":{"value":"…","when":"YYYY-MM-DD or null","raws":["r1"]} or null,"before":{"value":"…","raws":["r1"]} or null},',
    ' "home":{"now":{"value":"…","when":"YYYY-MM-DD or null","raws":["r1"]} or null,"before":{"value":"…","raws":["r1"]} or null},',
    ' "pets":[{"value":"…","gone":false,"raws":["r1"]}]}',
].join('\n');
const TIDY_CATS = /^(place\.home|place\.workplace|work\.|home\.moving|person\.pet)/;
export function tidyInputInfo(store, tz, opt = {}) {
    store = viewOf(store);
    const useCand = opt.candidates !== false;
    const max = opt.max ?? 24000;
    const raws = store.raws.filter((r) => !isGone(r));
    const all = store.raws;
    const pos = new Map(all.map((r, i) => [r.rawId, i]));
    const live = (r) => (r && !isGone(r) ? r : undefined);
    const line = (r) => `${r.rawId} ${dayOf(r.at, tz)} ${whoOf(r, 'you')}: ${r.text.replace(/\s+/g, ' ').slice(0, 260)}`;
    const withAsk = (id) => {
        const i = pos.get(id);
        if (i === undefined || !live(all[i]))
            return [];
        const r = all[i];
        const prev = live(all[i - 1]);
        const prev2 = prev ? live(all[i - 2]) : undefined;
        if (r.speaker === 'person' && prev && prev.speaker !== 'person' && /[?？]/.test(prev.text))
            return [...(prev2 && prev2.speaker === 'person' ? [prev2] : []), prev, r];
        return [r];
    };
    const items = [];
    if (useCand)
        for (const n of liveAbout(store))
            items.push({ at: n.at, text: `note ${n.slot} ${n.change}: ${n.value}${n.rel ? ` (rel: ${n.rel})` : ''}${n.when ? ` when ${n.when}` : ''}`, ids: n.rawIds, card: false });
    const firstPerson = new Set();
    for (const r of [...store.records].sort((a, b) => a.recordedAt - b.recordedAt)) {
        const cats = [r.object?.cat, r.place?.cat].filter((c) => typeof c === 'string');
        let take = cats.some((c) => TIDY_CATS.test(c));
        if (!take) {
            const who = [r.target, r.actor && r.actor !== 'user' ? r.actor : null].find((w) => typeof w === 'string' && w.trim().length >= 2 && w !== 'user' && w !== 'assistant');
            if (who && !firstPerson.has(who)) {
                firstPerson.add(who);
                take = true;
            }
        }
        if (take)
            items.push({ at: r.recordedAt, text: `card ${r.action} ${r.status}: ${decodeEvent(r)}`, ids: r.rawIds, card: true });
    }
    if (useCand) {
        const done = new Set();
        for (const n of liveAbout(store).filter((x) => x.slot === 'rel' && x.rel)) {
            const v = n.value.trim();
            const rel = (n.rel ?? '').trim();
            if (v.length < 2 || done.has(v) || !(rel.includes(v) || v.includes(rel)))
                continue;
            done.add(v);
            const byDay = new Map();
            for (const r of raws)
                if (r.speaker === 'person' && r.text.includes(v)) {
                    const d = dayOf(r.at, tz);
                    if (!byDay.has(d))
                        byDay.set(d, r);
                }
            const days = [...byDay.values()];
            const pick = days.length <= 4 ? days : [days[0], ...days.slice(-3)];
            if (pick.length)
                items.push({ at: pick[0].at, text: `user lines saying "${v}" (one per day, first + latest)`, ids: pick.map((r) => r.rawId), card: false });
        }
    }
    const names = useCand ? liveAbout(store).filter((n) => n.slot === 'name').map((n) => n.value.trim()).filter((v) => v.length >= 2) : [];
    for (const r of raws.filter((r) => r.speaker === 'person' && names.some((v) => r.text.includes(v))).slice(0, 8))
        items.push({ at: r.at, text: 'line naming the user', ids: [r.rawId], card: false });
    items.sort((a, b) => a.at - b.at);
    const render = (list) => {
        const shown = new Set();
        const out = [];
        for (const it of list) {
            out.push(`- ${it.text}`);
            for (const id of it.ids)
                for (const r of withAsk(id)) {
                    if (shown.has(r.rawId)) {
                        if (r.rawId === id)
                            out.push(`    (${id} above)`);
                        continue;
                    }
                    out.push(`    ${line(r)}`);
                    shown.add(r.rawId);
                }
        }
        return out.join('\n');
    };
    let list = items;
    let text = render(list);
    let cut = 0;
    while (text.length > max) {
        const i = list.findIndex((x) => x.card);
        if (i < 0)
            break;
        list = [...list.slice(0, i), ...list.slice(i + 1)];
        cut += 1;
        text = render(list);
    }
    return { text, cut, cards: list.filter((x) => x.card).length };
}
export const tidyInput = (store, tz, opt = {}) => tidyInputInfo(store, tz, opt).text;
export function readTidy(answer, store) {
    store = viewOf(store);
    const a = answer.indexOf('{');
    const b = answer.lastIndexOf('}');
    let obj;
    try {
        const o = a >= 0 && b > a ? JSON.parse(answer.slice(a, b + 1)) : null;
        if (o && typeof o === 'object' && !Array.isArray(o))
            obj = o;
    }
    catch {
        obj = undefined;
    }
    if (!obj)
        return null;
    const person = new Map(store.raws.filter((r) => r.speaker === 'person' && !r.deleted).map((r) => [r.rawId, r.text]));
    const dropped = [];
    const said = [...person.values()];
    const ids = (v) => (Array.isArray(v) ? v.map((x) => String(x).trim()).map((x) => (/^\d+$/.test(x) ? `r${x}` : x)).filter((x) => person.has(x)) : []);
    const s = (v) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : '');
    const day = (v) => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null);
    const checked = (v, what) => {
        if (!v || typeof v !== 'object')
            return null;
        const value = s(v.value);
        const raws = ids(v.raws);
        if (!value)
            return null;
        if (!said.some((t) => t.includes(value))) {
            dropped.push(`${what}: ${value}`);
            return null;
        }
        if (forgottenValue(store, value)) {
            dropped.push(`${what} forgotten: ${value}`);
            return null;
        }
        return { value, when: day(v.when), raws };
    };
    const first = (value) => said.findIndex((t) => t.includes(value));
    const pair = (v, what) => {
        const nowRaw = s(v?.now?.value);
        const beforeRaw = s(v?.before?.value);
        const now = checked(v?.now, `${what} now`);
        const before = checked(v?.before, `${what} before`);
        if (nowRaw && !now)
            return { now: null, before: null, cut: true };
        if (now && before && now.value !== before.value && first(now.value) < first(before.value)) {
            dropped.push(`${what} order: ${now.value} before ${before.value}`);
            return { now: null, before: null, cut: true };
        }
        return { now, before: beforeRaw && !before ? null : before };
    };
    const people = (Array.isArray(obj.people) ? obj.people : []).flatMap((p) => {
        const who = s(p?.who);
        if (!who)
            return [];
        if (!said.some((t) => t.includes(who))) {
            dropped.push(`person: ${who}`);
            return [];
        }
        if (forgottenValue(store, who)) {
            dropped.push(`person forgotten: ${who}`);
            return [];
        }
        return [{ who, rel: s(p?.rel), ended: p?.ended === true, endWhen: day(p?.endWhen), raws: ids(p?.raws) }];
    });
    const pets = (Array.isArray(obj.pets) ? obj.pets : []).flatMap((p) => { const c = checked(p, 'pet'); return c ? [{ value: c.value, gone: p?.gone === true, raws: c.raws }] : []; });
    return { name: checked(obj.name, 'name'), people, work: pair(obj.work, 'work'), home: pair(obj.home, 'home'), pets, dropped };
}
export function tidyTable(t, max = 700) {
    const lines = ['[Always-known table (tidied once from memory notes and cards)]'];
    if (t.name)
        lines.push(`이름: ${t.name.value}`);
    const seen = new Set();
    const rel = t.people.filter((p) => { if (seen.has(p.who))
        return false; seen.add(p.who); return true; }).slice(0, 14)
        .map((p) => (p.ended ? `${p.who}(전엔 ${p.rel && p.rel !== p.who ? p.rel : '관계'}${p.endWhen ? `, ${p.endWhen} 끝남` : ', 끝남'})` : p.rel && p.rel !== p.who && !p.who.includes(p.rel) ? `${p.rel} ${p.who}` : p.who));
    if (rel.length)
        lines.push(`관계: ${rel.join(' · ')}`);
    const pair = (label, v) => {
        if (v.cut || (!v.now && !v.before))
            return;
        const before = v.before && !(v.now && v.now.value === v.before.value) ? ` · 전엔 ${v.before.value}` : '';
        lines.push(`${label}: ${v.now ? `${v.now.value}${v.now.when ? ` (${v.now.when})` : ''}` : '없음'}${before}`);
    };
    pair('직장', t.work);
    pair('사는 곳', t.home);
    if (t.pets.length) {
        const now = t.pets.filter((p) => !p.gone).map((p) => p.value);
        const gone = t.pets.filter((p) => p.gone).map((p) => p.value);
        lines.push(`반려동물: ${now.length ? now.join(' · ') : '없음'}${gone.length ? ` (전엔 ${gone.join(' · ')})` : ''}`);
    }
    return lines.length > 1 ? lines.join('\n').slice(0, max) : '';
}
