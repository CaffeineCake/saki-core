import { dayOf } from './when.js';
import { DAY } from './time.js';
import { bare, EN_STOP, enStem, isLatinWord, stem, words } from './text.js';
const ACT_MAP = {
    buy: 'buy', purchase: 'buy', order: 'buy', pick: 'buy',
    go: 'go', visit: 'go', travel: 'go', fly: 'go', move: 'go', attend: 'go',
    watch: 'see', see: 'see', read: 'see', listen: 'see', binge: 'see',
    eat: 'eat', drink: 'drink',
    give: 'give', gift: 'give', send: 'give', donate: 'give', lend: 'give',
    receive: 'receive',
    meet: 'meet',
    work: 'work',
    have: 'have', own: 'have', adopt: 'have',
    like: 'like', love: 'like', enjoy: 'like', prefer: 'like',
    learn: 'learn', study: 'learn',
    make: 'make', bake: 'make', cook: 'make', build: 'make', plant: 'make', knit: 'make', paint: 'make', write: 'make',
    use: 'use', wear: 'use',
    play: 'do', try: 'do', start: 'do', finish: 'do', join: 'do', complete: 'do', run: 'do', practice: 'do', take: 'do',
};
const NOT_A_THING = new Set(['idea', 'ideas', 'suggestion', 'suggestions', 'recommendation', 'recommendations', 'tip', 'tips', 'advice', 'help', 'information', 'info', 'question', 'questions', 'understanding', 'sense', 'feeling', 'way', 'ways', 'time', 'lot', 'bit', 'thing', 'things', 'point', 'look', 'chance', 'option', 'options', 'example', 'examples', 'step', 'steps', 'list', 'response', 'answer', 'guide', 'plan', 'thought', 'thoughts', 'approach', 'concept', 'detail', 'details', 'sound', 'progress', 'issue', 'issues', 'problem', 'problems', 'trouble', 'difference', 'pride', 'world', 'individual', 'individuals', 'scheme', 'method', 'methods', 'technique', 'techniques', 'spot', 'success', 'strategy', 'strategies', 'resource', 'resources', 'tool', 'tools', 'stuff', 'result', 'results', 'mix', 'experience', 'experiences', 'care']);
const CONCRETE_ACTS = new Set(['buy', 'receive', 'give', 'use', 'make', 'have', 'eat', 'drink']);
export const actionOf = (verb) => ACT_MAP[verb.toLowerCase()] ?? null;
const pad = (n) => String(n).padStart(2, '0');
function whenText(c, line, tz) {
    if (!c.when)
        return null;
    if (c.when.kind === 'today')
        return dayOf(line.at, tz);
    if (c.when.kind === 'yesterday')
        return dayOf(line.at - DAY, tz);
    if (c.when.month && c.when.day) {
        const said = dayOf(line.at, tz);
        let year = Number(said.slice(0, 4));
        if (c.when.year)
            return `${c.when.year}-${pad(c.when.month)}-${pad(c.when.day)}`;
        if (c.status === 'done' && `${pad(c.when.month)}-${pad(c.when.day)}` > said.slice(5))
            year -= 1;
        return `${year}-${pad(c.when.month)}-${pad(c.when.day)}`;
    }
    return null;
}
export function codeRead(lines, reads, tz, opt = {}) {
    const out = { ops: [], needHaiku: [], coded: [], indexOnly: [] };
    for (const line of lines) {
        const rd = reads.get(line.rawId);
        if (!rd) {
            out.needHaiku.push(line.rawId);
            continue;
        }
        if (line.speaker === 'friend') {
            if (rd.items.length >= 2) {
                out.ops.push({ op: 'add', record: { rawIds: [line.rawId], recordedAt: line.at, occurredAt: null, actor: 'assistant', target: 'user', action: 'say', status: 'done', object: { word: `list of ${rd.items.length}`, cat: null, dictId: null }, place: null, qty: [], extra: rd.items.slice(0, 12).map((x) => `#${x.n} ${x.text.slice(0, 80)}`), ups: [] } });
                out.coded.push(line.rawId);
            }
            else if (opt.assistantToHaiku)
                out.needHaiku.push(line.rawId);
            else
                out.indexOnly.push(line.rawId);
            continue;
        }
        if (rd.pasted) {
            out.needHaiku.push(line.rawId);
            continue;
        }
        if (rd.lang !== 'en') {
            out.needHaiku.push(line.rawId);
            continue;
        }
        let unsure = rd.relation;
        let any = false;
        for (const c of rd.clauses) {
            if (c.subj !== 'user') {
                if (c.names.length || c.objHead)
                    unsure = true;
                continue;
            }
            if (c.question)
                continue;
            if (((c.objHead && NOT_A_THING.has(c.objHead.toLowerCase())) || (c.objFirst && NOT_A_THING.has(c.objFirst.toLowerCase()))) && !c.place) {
                unsure = true;
                continue;
            }
            if (c.act && CONCRETE_ACTS.has(c.act) && c.objHead && c.objConcrete === false && !c.place) {
                unsure = true;
                continue;
            }
            if (!c.act || c.doubt || c.pronObj || c.status === 'cond' || (!c.objHead && !c.place)) {
                unsure = true;
                continue;
            }
            const word = c.obj ?? c.place ?? '';
            out.ops.push({ op: 'add', record: {
                    rawIds: [line.rawId], recordedAt: line.at, occurredAt: whenText(c, line, tz), actor: 'user', target: null,
                    action: c.act, status: c.status,
                    object: c.obj ? { word: c.obj, cat: null, dictId: null } : null,
                    place: c.place ? { word: c.place, cat: null, dictId: null } : null,
                    qty: c.values.map((v) => ({ n: v.text, unit: v.type.toLowerCase(), of: c.objHead })).slice(0, 8),
                    extra: c.names.filter((n) => !word.includes(n)).slice(0, 8),
                    ups: c.objHead && c.obj && c.objHead !== c.obj ? [{ word: c.obj, up: c.objHead, cat: null }] : [],
                } });
            any = true;
        }
        if (unsure)
            out.needHaiku.push(line.rawId);
        else if (any)
            out.coded.push(line.rawId);
        else
            out.indexOnly.push(line.rawId);
    }
    return out;
}
export function buildLineIndex(raws) {
    const byKey = new Map();
    let size = 0;
    for (const r of raws) {
        if (r.deleted || r.muted || r.faded || r.dropped || !r.read)
            continue;
        size += 1;
        for (const k of new Set(r.read.keys)) {
            let s = byKey.get(k);
            if (!s)
                byKey.set(k, (s = new Set()));
            s.add(r.rawId);
        }
    }
    return { byKey, size };
}
export function lineSearch(idx, q, k = 8, skip = new Set()) {
    const score = new Map();
    const hits = new Map();
    const lem = new Set(q.lemmas);
    for (const key of new Set([...q.lemmas, ...q.keys])) {
        const ids = idx.byKey.get(key);
        if (!ids || ids.size === 0)
            continue;
        const idf = Math.log(1 + idx.size / ids.size);
        if (idf < 0.7)
            continue;
        const w = (lem.has(key) ? 1 : 0.6) * idf;
        for (const id of ids) {
            if (skip.has(id))
                continue;
            score.set(id, (score.get(id) ?? 0) + w);
            const h = hits.get(id) ?? [];
            h.push(key);
            hits.set(id, h);
        }
    }
    return [...score.entries()].filter(([id]) => (hits.get(id)?.length ?? 0) >= Math.min(2, q.lemmas.length)).sort((a, b) => b[1] - a[1]).slice(0, k).map(([rawId, s]) => ({ rawId, score: s, hits: hits.get(rawId) ?? [] }));
}
const HANGUL = /[\uac00-\ud7a3]/g;
export const isKorean = (text) => (String(text).match(HANGUL) ?? []).length >= Math.max(2, String(text).replace(/\s/g, '').length * 0.3);
const KO_STOP = new Set(['그리고', '그래서', '근데', '그런데', '진짜', '정말', '너무', '그냥', '이제', '오늘', '어제', '내일', '나는', '내가', '우리', '그거', '이거', '저거', '뭐야', '있어', '없어', '했어', '해서', '하고', '같아', '것도', '그때', '지금', '나도', '너도', '그래', '응응', '맞아']);
export function koKeys(text) {
    const lemmas = new Set();
    const keys = new Set();
    for (const w of words(text)) {
        if (isLatinWord(w)) {
            const e = enStem(w);
            if (e.length >= 3 && !EN_STOP.has(w)) {
                lemmas.add(e);
                keys.add(e);
            }
            continue;
        }
        if (!/[\uac00-\ud7a3]/.test(w))
            continue;
        const noun = bare(w);
        if (Array.from(noun).length >= 2 && !KO_STOP.has(noun)) {
            lemmas.add(noun);
            keys.add(noun);
        }
        const root = stem(w);
        if (root && Array.from(root).length >= 2 && !KO_STOP.has(root))
            keys.add(root);
        if (Array.from(w).length >= 3) {
            const head = Array.from(w).slice(0, 2).join('');
            if (!KO_STOP.has(head))
                keys.add(head);
        }
    }
    return { lemmas: [...lemmas], keys: [...keys] };
}
export function koValues(text) {
    const out = [];
    for (const m of String(text).matchAll(/(\d[\d,.]*)\s*(원|만원|천원|개|잔|병|번|명|시간|분|일|주|달|개월|년|살|km|kg|권|편|시)?/g))
        out.push({ text: m[0].trim(), type: m[2] ? 'QTY' : 'CARDINAL' });
    return out.slice(0, 20);
}
export function listParts(text) {
    const items = [];
    const rows = [];
    for (const l of text.split('\n')) {
        const m = /^\s*(?:\*\*)?(\d{1,2})[.)]\s+(?:\*\*)?(.+)$/.exec(l);
        if (m)
            items.push({ n: Number(m[1]), text: m[2].replace(/\*\*/g, '').trim() });
        if (/^\s*\|.*\|\s*$/.test(l) && !/^\|[\s|:-]+\|$/.test(l.trim()))
            rows.push(l.trim());
    }
    return { items: items.slice(0, 30), rows: rows.slice(0, 40) };
}
const subtitle = (text) => /\d\d:\d\d:\d\d[,.]\d+\s*-->/.test(text);
export function readKoLine(text) {
    const k = koKeys(text);
    const lp = listParts(text);
    return { lang: 'ko', lemmas: k.lemmas, keys: k.keys, values: koValues(text), items: lp.items, rows: lp.rows, clauses: [], relation: false, pasted: subtitle(text) || text.length > 1500 };
}
export function readLineLite(text) {
    if (isKorean(text))
        return readKoLine(text);
    const k = koKeys(text);
    const lp = listParts(text);
    return { lang: 'other', lemmas: k.lemmas, keys: k.keys, values: koValues(text), items: lp.items, rows: lp.rows, clauses: [], relation: false, pasted: subtitle(text) || text.length > 1500 };
}
export const readQuestionLite = (q) => koKeys(q);
