import { baseActivation, retrieval } from './numbers.js';
import { DAY } from './time.js';
import { dayOf } from './when.js';
import { ASSISTANT_CAT, clearForgotten, forgetInTable, isGone, setRank, viewOf } from './eventcode.js';
export const FADE_DEFAULT = { fadeDays: 180, dropDays: 365 };
export const CLEAR_P = 0.2;
const DECAY = 0.5;
const S = 0.5;
const T_MIN_HOURS = 0.1;
const act = (tau) => ({ tMinHours: T_MIN_HOURS, decay: DECAY, tau, s: S, gradeHigh: 0.6, gradeMid: CLEAR_P, fieldTauOffset: { names: 0, quote: 0, story: 0, feeling: 0 } });
export function tauFor(days) {
    const b = baseActivation([0], days * DAY, act(0));
    return b + S * Math.log(1 / CLEAR_P - 1);
}
export function recallP(times, now, days) {
    return retrieval(baseActivation(times, now, act(tauFor(days))), act(tauFor(days)));
}
function perDay(ats, tz) {
    const first = new Map();
    for (const at of ats) {
        const d = dayOf(at, tz);
        const f = first.get(d);
        if (f === undefined || at < f)
            first.set(d, at);
    }
    return [...first.values()].sort((a, b) => a - b);
}
const cardRaws = (r, byId) => [r.id, ...(r.same ?? [])].flatMap((id) => byId.get(id)?.rawIds ?? []);
export function fadeContext(store, tz = 0) {
    const rawAt = new Map(store.raws.map((r) => [r.rawId, r.at]));
    const person = new Set(store.raws.filter((r) => r.speaker === 'person' && !isGone(r)).map((r) => r.rawId));
    const byId = new Map(store.records.map((r) => [r.id, r]));
    const cardTimes = new Map();
    const userTimes = new Map();
    for (const r of store.records) {
        const ids = cardRaws(r, byId);
        const ats = ids.map((x) => rawAt.get(x)).filter((x) => x !== undefined);
        cardTimes.set(r.id, perDay(ats.length ? ats : [r.recordedAt], tz));
        userTimes.set(r.id, perDay(ids.filter((x) => person.has(x)).map((x) => rawAt.get(x)), tz));
    }
    const acc = new Map();
    for (const r of store.records) {
        const k = r.object?.dictId;
        if (k)
            acc.set(k, [...(acc.get(k) ?? []), ...userTimes.get(r.id)]);
    }
    const itemTimes = new Map([...acc].map(([k, v]) => [k, perDay(v, tz)]));
    return { store, tz, rawAt, cardTimes, userTimes, itemTimes };
}
export const cardDays = (ctx, r) => ctx.cardTimes.get(r.id) ?? perDay([r.recordedAt], ctx.tz);
export function mentionDays(ctx, r) {
    const own = ctx.userTimes.get(r.id) ?? [];
    const k = r.object?.dictId;
    const days = perDay([...(k ? ctx.itemTimes.get(k) ?? [] : []), ...own], ctx.tz);
    return days.length ? days : cardDays(ctx, r);
}
const isUs = (r) => r.object?.cat === ASSISTANT_CAT || r.place?.cat === ASSISTANT_CAT;
export function firstUsCards(store, n = 3) {
    const v = viewOf(store);
    const live = new Map(v.raws.filter((r) => !isGone(r)).map((r) => [r.rawId, r]));
    return v.records.filter((r) => isUs(r) && r.rawIds.some((id) => live.get(id)?.speaker === 'person')).sort((a, b) => a.recordedAt - b.recordedAt).slice(0, n);
}
const pinnedCard = (r, pins) => r.rawIds.some((id) => pins.has(id));
const pinSet = (store) => new Set(store.raws.filter((r) => r.pinned && !r.deleted).map((r) => r.rawId));
const tableRaws = (store) => new Set((store.about ?? []).flatMap((n) => n.rawIds));
export function fadeRead(store, now, opt = {}) {
    const cfg = opt.cfg ?? FADE_DEFAULT;
    const v = viewOf(store);
    const ctx = fadeContext(v, opt.tz ?? 0);
    const pins = pinSet(v);
    const table = tableRaws(v);
    const firstUs = new Set(firstUsCards(v).map((r) => r.id));
    const fuzzy = new Set();
    const rank = new Map();
    for (const r of v.records) {
        const p = recallP(cardDays(ctx, r), now, cfg.fadeDays);
        const keep = pinnedCard(r, pins) || firstUs.has(r.id) || r.rawIds.some((id) => table.has(id));
        if (!keep && p < CLEAR_P)
            fuzzy.add(r.id);
        const strength = 0.5 * (mentionDays(ctx, r).length - 1) + (isUs(r) ? 1 : 0) + (pinnedCard(r, pins) ? 1 : 0);
        rank.set(r.id, p * (1 + strength));
    }
    const hideRaws = new Set();
    if (!opt.exact) {
        const clearUse = new Set([...table, ...pins]);
        const used = new Set();
        for (const r of v.records)
            for (const id of r.rawIds) {
                used.add(id);
                if (!fuzzy.has(r.id))
                    clearUse.add(id);
            }
        for (const r of v.records)
            if (fuzzy.has(r.id))
                for (const id of r.rawIds)
                    if (!clearUse.has(id))
                        hideRaws.add(id);
        const edge = now - cfg.fadeDays * DAY;
        for (const r of v.raws)
            if (!used.has(r.rawId) && !clearUse.has(r.rawId) && r.at < edge)
                hideRaws.add(r.rawId);
    }
    return { fuzzy: opt.exact ? new Set() : fuzzy, hideRaws, rank };
}
const NUM = /\d[\d,.:/-]*/g;
export function fadeCard(r) {
    const word = (w) => w.replace(NUM, '…').replace(/\s+/g, ' ').trim();
    return { ...r, object: r.object ? { ...r.object, word: word(r.object.word) } : null, qty: [], place: null, extra: [], occurredAt: r.occurredAt ? r.occurredAt.slice(0, 7) : null, history: undefined, unsure: true };
}
export function readView(store, now, opt = {}) {
    const v = viewOf(store);
    const f = fadeRead(v, now, opt);
    const out = {
        ...v,
        hidden: [],
        records: v.records.map((r) => (f.fuzzy.has(r.id) ? fadeCard(r) : r)),
        raws: v.raws.map((r) => (f.hideRaws.has(r.rawId) ? { ...r, faded: true } : r)),
    };
    setRank(out, f.rank);
    return out;
}
export function pin(store, rawIds, at) {
    const want = new Set(rawIds);
    return { ...store, raws: store.raws.map((r) => (want.has(r.rawId) && !r.deleted && !r.dropped ? { ...r, pinned: at } : r)) };
}
export function unpin(store, rawIds) {
    const want = new Set(rawIds);
    return { ...store, raws: store.raws.map((r) => { if (!want.has(r.rawId) || !r.pinned)
            return r; const { pinned: _p, ...rest } = r; return rest; }) };
}
export function dropOld(store, now, opt = {}) {
    const cfg = opt.cfg ?? FADE_DEFAULT;
    const tz = opt.tz ?? 0;
    let s = store.table ? { ...store, table: forgetInTable(store.table, { ...store, hidden: [] }) } : store;
    const forgotLines = s.raws.filter((r) => r.deleted && r.text).length;
    s = { ...s, raws: s.raws.map((r) => (r.deleted && r.text ? clearForgotten(r) : r)) };
    const core = new Set([...tableRaws(s), ...pinSet(s), ...s.records.flatMap((r) => r.rawIds)]);
    const keep = new Set(core);
    s.raws.forEach((r, i) => {
        if (!core.has(r.rawId))
            return;
        for (const j of [i - 1, i + 1]) {
            const n = s.raws[j];
            if (n && dayOf(n.at, tz) === dayOf(r.at, tz))
                keep.add(n.rawId);
        }
    });
    const edge = now - cfg.dropDays * DAY;
    const cleared = new Set();
    const raws = s.raws.map((r) => {
        if (keep.has(r.rawId) || !r.text || r.dropped || r.at >= edge)
            return r;
        cleared.add(r.rawId);
        const { read: _read, ...rest } = r;
        return { ...rest, text: '', dropped: true };
    });
    const pending = s.pending.filter((id) => !cleared.has(id));
    return { store: { ...s, raws, pending }, lines: cleared.size, forgotLines };
}
export function usLine(store, tz = 0, max = 400) {
    const v = viewOf(store);
    const live = new Map(v.raws.filter((r) => !isGone(r)).map((r) => [r.rawId, r]));
    const head = '[Between us — the first things the user said about you]';
    const out = [head];
    let len = head.length;
    const seen = new Set();
    for (const r of firstUsCards(v))
        for (const id of r.rawIds) {
            const x = live.get(id);
            if (!x || x.speaker !== 'person' || seen.has(id))
                continue;
            const t = x.text.replace(/\s+/g, ' ').trim();
            const line = `- ${dayOf(x.at, tz)} user: "${t.length > 120 ? `${t.slice(0, 120)}…` : t}"`;
            if (len + line.length + 1 > max)
                continue;
            seen.add(id);
            out.push(line);
            len += line.length + 1;
        }
    return out.length > 1 ? out.join('\n') : '';
}
