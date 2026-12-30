import { DAY, localTime, parseLocal } from './time.js';
const pad = (n) => String(n).padStart(2, '0');
const daysIn = (year, month) => (month === 2 ? (year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0) ? 29 : 28) : [4, 6, 9, 11].includes(month) ? 30 : 31);
const WEEK_KO = ['일', '월', '화', '수', '목', '금', '토'];
export const ASK_TIME = /언제|며칠|몇\s*(달|주|년|일|개월|시간|주일)|얼마나\s*(지났|됐|전|오래|걸렸|했|있었)|날짜|무슨\s*요일|먼저|나중|순서|전에|후에|지난주|지난달|작년|\bwhen\b|\bhow\s+(many|much)\s+(days?|weeks?|months?|years?|hours?|minutes?|time)\b|\bhow\s+long\b|\b(ago|first|earlier|later|before|after|since|order|last\s+(week|month|year|weekend))\b|\bwhat\s+(date|day|month|year|time)\b/i;
export const AGG_QUESTION = /총|다\s*합(쳐|치면|해서)|모두|전부|합계|몇\s*번|몇\s*군데|몇\s*개|\bhow\s+many\s+(times|different|total)\b|\b(in\s+total|total|altogether|combined|all\s+(the|of)|sum)\b/i;
export function dayOf(at, offsetMinutes) {
    const t = localTime(at, offsetMinutes);
    return `${t.year}-${pad(t.month)}-${pad(t.day)}`;
}
function shift(day, days, offsetMinutes) {
    const at = parseLocal(day, offsetMinutes);
    return at === null ? day : dayOf(at + days * DAY + 12 * 3_600_000, offsetMinutes);
}
const NUM_WORD = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, 한: 1, 두: 2, 세: 3, 네: 4, 다섯: 5, 여섯: 6, 일곱: 7, 여덟: 8, 아홉: 9, 열: 10, 하루: 1, 이틀: 2, 사흘: 3, 나흘: 4 };
const num = (text) => (/^\d+$/.test(text) ? Number(text) : NUM_WORD[text.toLowerCase()] ?? NaN);
function lastWeek(said, offsetMinutes) {
    const at = parseLocal(said, offsetMinutes) ?? 0;
    const wd = localTime(at, offsetMinutes).weekday;
    const monday = shift(said, -((wd + 6) % 7) - 7, offsetMinutes);
    return { kind: 'fuzzy', from: monday, to: shift(monday, 6, offsetMinutes) };
}
function lastMonth(said) {
    const [y, m] = said.split('-').map(Number);
    const py = m === 1 ? y - 1 : y;
    const pm = m === 1 ? 12 : m - 1;
    const days = daysIn(py, pm);
    return { kind: 'fuzzy', from: `${py}-${pad(pm)}-01`, to: `${py}-${pad(pm)}-${pad(days)}` };
}
const SIGNALS = [
    { re: /그저께|그제|\bthe\s+day\s+before\s+yesterday\b/i, make: (_m, s, tz) => ({ kind: 'day', from: shift(s, -2, tz) }) },
    { re: /어제|어젯밤|\byesterday\b|\blast\s+night\b/i, make: (_m, s, tz) => ({ kind: 'day', from: shift(s, -1, tz) }) },
    { re: /(\d+|한|두|세|네|다섯|여섯|일곱)\s*일\s*전|\b(\d+|two|three|four|five|six|seven|eight|nine|ten)\s+days?\s+ago\b|(이틀|사흘|나흘)\s*전/i, make: (m, s, tz) => { const n = num(m[1] ?? m[2] ?? m[3] ?? ''); return Number.isFinite(n) ? { kind: 'day', from: shift(s, -n, tz) } : null; } },
    { re: /지난\s*주|저번\s*주|\blast\s+week(end)?\b/i, make: (_m, s, tz) => lastWeek(s, tz) },
    { re: /지난\s*달|저번\s*달|\blast\s+month\b/i, make: (_m, s) => lastMonth(s) },
    { re: /오늘|방금|아까|\btoday\b|\btonight\b|\bthis\s+(morning|afternoon|evening)\b|\bearlier\s+today\b|\bjust\s+(got|came|finished|returned|went|had|attended|saw|watched|bought)\b/i, make: (_m, s) => ({ kind: 'day', from: s }) },
    { re: /예전에?|옛날|언젠가|오래\s*전|한참\s*전|몇\s*(년|달|주)\s*전|\ba\s+while\s+(ago|back)\b|\b(years|months|weeks)\s+ago\b|\bsome\s+time\s+ago\b|\bback\s+in\b|\bonce\b|\bused\s+to\b/i, make: () => ({ kind: 'unknown' }) },
];
export function occurredIn(text, at, offsetMinutes) {
    const said = dayOf(at, offsetMinutes);
    let best = null;
    for (const signal of SIGNALS) {
        const m = signal.re.exec(text);
        if (!m)
            continue;
        const out = signal.make(m, said, offsetMinutes);
        if (out && (!best || m.index < best.index))
            best = { index: m.index, out };
    }
    return best?.out ?? null;
}
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const MONTH = /^\d{4}-\d{2}$/;
export function validWhen(text) {
    const t = text.trim();
    if (DATE.test(t))
        return true;
    const range = /^(\d{4}-\d{2}-\d{2})(~|\.\.)(\d{4}-\d{2}-\d{2})$/.exec(t);
    if (range)
        return range[1] <= range[3];
    if (/^\d{4}-\d{2}(-\d{2})?~$/.test(t))
        return true;
    return Array.from(t).length >= 2 && Array.from(t).length <= 12 && !/\d{4}/.test(t);
}
export function occurredOf(text) {
    const t = text.trim();
    if (DATE.test(t))
        return { kind: 'day', from: t };
    const range = /^(\d{4}-\d{2}-\d{2})(~|\.\.)(\d{4}-\d{2}-\d{2})$/.exec(t);
    if (range)
        return range[2] === '~' ? { kind: 'day', from: range[1], to: range[3] } : { kind: 'fuzzy', from: range[1], to: range[3] };
    const open = /^(\d{4}-\d{2})(-\d{2})?~$/.exec(t);
    if (open)
        return { kind: 'day', from: `${open[1]}${open[2] ?? '-01'}` };
    if (MONTH.test(t))
        return { kind: 'fuzzy', from: `${t}-01`, to: `${t}-28` };
    return { kind: 'unknown' };
}
const UNIT_OF = { 분: 'min', 시간: 'h', 일: 'd', 주: 'w', 주일: 'w', 달: 'mo', 개월: 'mo', 년: 'y', minute: 'min', hour: 'h', day: 'd', week: 'w', month: 'mo', year: 'y' };
export const SPAN_UNIT = /\((\d+)(min|h|d|w|mo|y)\)/;
export function spanIn(text) {
    const night = /(\d+)\s*박\s*(\d+)\s*일/.exec(text);
    if (night)
        return `${night[1]}박 ${night[2]}일 (${night[2]}d)`;
    const ko = /(\d+|한|두|세|네|다섯|여섯|일곱|여덟|아홉|열|이틀|사흘|나흘)\s*(분|시간|일|주일|주|달|개월|년)?\s*(동안|간|짜리|내내)/.exec(text);
    if (ko) {
        const word = ko[1];
        const n = num(word);
        const unit = ko[2] ? UNIT_OF[ko[2]] : ['이틀', '사흘', '나흘'].includes(word) ? 'd' : undefined;
        if (Number.isFinite(n) && unit)
            return `${ko[0].trim()} (${n}${unit})`;
    }
    const W = '(\\d+|one|two|three|four|five|six|seven|eight|nine|ten)';
    const W2 = '(\\d+|a|an|one|two|three|four|five|six|seven|eight|nine|ten)';
    const U = '(minute|hour|day|week|month|year)s?';
    const en = new RegExp(`\\b${W}-${U}(?:-long)?\\b|\\bfor\\s+(?:about\\s+|almost\\s+|over\\s+)?${W2}\\s+${U}\\b(?!\\s+(?:ago|old|later|before|after))`, 'i').exec(text);
    if (en) {
        const n = num((en[1] ?? en[3]));
        const unit = UNIT_OF[(en[2] ?? en[4]).toLowerCase()];
        if (Number.isFinite(n) && unit)
            return `${en[0].trim()} (${n}${unit})`;
    }
    return null;
}
export function validSpan(text) {
    const t = text.trim();
    return Array.from(t).length <= 40 && SPAN_UNIT.test(t) && !/\(\d+m\)/.test(t);
}
function daysBetween(a, b, offsetMinutes) {
    const x = parseLocal(a, offsetMinutes);
    const y = parseLocal(b, offsetMinutes);
    return x === null || y === null ? NaN : Math.round((y - x) / DAY);
}
function monthsBetween(a, b) {
    const [ay, am, ad] = a.split('-').map(Number);
    const [by, bm, bd] = b.split('-').map(Number);
    return (by - ay) * 12 + (bm - am) - (bd < ad ? 1 : 0);
}
function agoText(n, from, ask) {
    if (n < 0)
        return `질문한 날보다 ${-n}일 뒤`;
    if (n === 0)
        return '질문한 날 당일';
    const weeks = Math.floor(n / 7);
    const months = monthsBetween(from, ask);
    return `질문한 날 기준 ${n}일 전${weeks >= 1 ? ` (${weeks}주${n % 7 ? ` ${n % 7}일` : ''}` : ''}${weeks >= 1 && months >= 1 ? ` · 달력으로 ${months}달${months >= 12 ? `, ${Math.floor(months / 12)}년` : ''})` : weeks >= 1 ? ')' : ''}`;
}
const weekdayOf = (day, offsetMinutes) => WEEK_KO[localTime(parseLocal(day, offsetMinutes) ?? 0, offsetMinutes).weekday] ?? '';
export function occurredOfLines(lines, offsetMinutes) {
    for (const line of lines) {
        const found = occurredIn(line.text, line.at, offsetMinutes);
        if (found)
            return found;
    }
    return lines.some((line) => spanIn(line.text) !== null) ? { kind: 'unknown' } : null;
}
export function whenLine(occurred, saidAt, askAt, offsetMinutes, span) {
    const said = dayOf(saidAt, offsetMinutes);
    const ask = dayOf(askAt, offsetMinutes);
    const o = occurred ?? { kind: 'day', from: said };
    const parts = [];
    if (o.kind === 'unknown' || !o.from)
        parts.push(`일어난 날 모름 (이 얘기를 한 날 ${said}, 그보다 전 일)`);
    else if (o.kind === 'fuzzy' && o.to) {
        const far = daysBetween(o.from, ask, offsetMinutes);
        const near = daysBetween(o.to, ask, offsetMinutes);
        parts.push(`일어난 날 ${o.from}..${o.to} 중 하루 (정확한 날 모름) · 질문한 날 기준 ${near}~${far}일 전`);
    }
    else {
        const n = daysBetween(o.from, ask, offsetMinutes);
        const tail = o.from === said ? ' (이 얘기를 한 날)' : ` (이 얘기를 한 날 ${said})`;
        parts.push(`일어난 날 ${o.from} ${weekdayOf(o.from, offsetMinutes)}${o.to ? `~${o.to}` : ''}${tail} · ${agoText(n, o.from, ask)}`);
    }
    if (span)
        parts.push(`기간 ${span}`);
    return parts.join(' · ');
}
export function askedPeriod(utterance, askAt, offsetMinutes) {
    const ask = dayOf(askAt, offsetMinutes);
    if (/지난\s*주|저번\s*주|\blast\s+week\b/i.test(utterance)) {
        const w = lastWeek(ask, offsetMinutes);
        return { from: w.from, to: w.to };
    }
    if (/지난\s*달|저번\s*달|\blast\s+month\b/i.test(utterance)) {
        const m = lastMonth(ask);
        return { from: m.from, to: m.to };
    }
    const EN_MONTH = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
    const en = /\bin\s+(january|february|march|april|may|june|july|august|september|october|november|december)\b/i.exec(utterance);
    const ko = /(\d{1,2})\s*월(에|달|쯤|중)/.exec(utterance);
    const month = en ? EN_MONTH.indexOf(en[1].toLowerCase()) + 1 : ko ? Number(ko[1]) : 0;
    if (month >= 1 && month <= 12) {
        const [ay, am] = ask.split('-').map(Number);
        const year = month > am ? ay - 1 : ay;
        const days = daysIn(year, month);
        return { from: `${year}-${pad(month)}-01`, to: `${year}-${pad(month)}-${pad(days)}` };
    }
    return null;
}
export function outside(occurred, period) {
    if (!occurred || occurred.kind === 'unknown' || !occurred.from)
        return false;
    const end = occurred.to ?? occurred.from;
    return end < period.from || occurred.from > period.to;
}
export function usedAt(records, episodeId) {
    return records.filter((record) => record.type === 'use' && record.episodeId === episodeId && record.mode !== 'implicit').map((record) => record.at).sort((a, b) => a - b);
}
