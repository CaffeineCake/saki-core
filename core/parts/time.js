export const MINUTE = 60_000;
export const HOUR = 3_600_000;
export const DAY = 86_400_000;
function civilFromDays(days) {
    const z = days + 719468;
    const era = Math.floor(z / 146097);
    const doe = z - era * 146097;
    const yoe = Math.floor((doe - Math.floor(doe / 1460) + Math.floor(doe / 36524) - Math.floor(doe / 146096)) / 365);
    const doy = doe - (365 * yoe + Math.floor(yoe / 4) - Math.floor(yoe / 100));
    const mp = Math.floor((5 * doy + 2) / 153);
    const day = doy - Math.floor((153 * mp + 2) / 5) + 1;
    const month = mp < 10 ? mp + 3 : mp - 9;
    return { year: yoe + era * 400 + (month <= 2 ? 1 : 0), month, day };
}
function daysFromCivil(year, month, day) {
    const y = month <= 2 ? year - 1 : year;
    const era = Math.floor(y / 400);
    const yoe = y - era * 400;
    const doy = Math.floor((153 * (month + (month > 2 ? -3 : 9)) + 2) / 5) + day - 1;
    const doe = yoe * 365 + Math.floor(yoe / 4) - Math.floor(yoe / 100) + doy;
    return era * 146097 + doe - 719468;
}
// offsetMinutes = minutes ahead of UTC, or 'local' = the time zone of this computer (summer time included)
export function localTime(at, offsetMinutes) {
    if (offsetMinutes === 'local') {
        const d = new Date(at);
        return { year: d.getFullYear(), month: d.getMonth() + 1, day: d.getDate(), hour: d.getHours(), minute: d.getMinutes(), weekday: d.getDay() };
    }
    const local = at + offsetMinutes * MINUTE;
    const days = Math.floor(local / DAY);
    const rest = local - days * DAY;
    return {
        ...civilFromDays(days),
        hour: Math.floor(rest / HOUR),
        minute: Math.floor((rest % HOUR) / MINUTE),
        weekday: (((days + 4) % 7) + 7) % 7,
    };
}
export function parseLocal(text, offsetMinutes) {
    const m = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2}))?$/.exec(text.trim());
    if (!m)
        return null;
    const [year, month, day, hour, minute] = [m[1], m[2], m[3], m[4] ?? '0', m[5] ?? '0'].map(Number);
    if (month < 1 || month > 12 || day < 1 || day > 31 || hour > 23 || minute > 59)
        return null;
    if (offsetMinutes === 'local')
        return new Date(year, month - 1, day, hour, minute).getTime();
    return daysFromCivil(year, month, day) * DAY + hour * HOUR + minute * MINUTE - offsetMinutes * MINUTE;
}
const pad = (n) => String(n).padStart(2, '0');
const WEEKDAYS = ['일요일', '월요일', '화요일', '수요일', '목요일', '금요일', '토요일'];
export function formatLocal(at, offsetMinutes) {
    const t = localTime(at, offsetMinutes);
    return `${t.year}-${pad(t.month)}-${pad(t.day)} ${pad(t.hour)}:${pad(t.minute)}`;
}
export function partOfDay(hour) {
    if (hour < 5)
        return '새벽';
    if (hour < 11)
        return '아침';
    if (hour < 17)
        return '낮';
    if (hour < 21)
        return '저녁';
    return '밤';
}
export function season(month) {
    if (month >= 3 && month <= 5)
        return '봄';
    if (month >= 6 && month <= 8)
        return '여름';
    if (month >= 9 && month <= 11)
        return '가을';
    return '겨울';
}
export function timeCues(at, offsetMinutes) {
    const t = localTime(at, offsetMinutes);
    return [partOfDay(t.hour), WEEKDAYS[t.weekday] ?? '', season(t.month)];
}
export function describeNow(at, offsetMinutes) {
    const t = localTime(at, offsetMinutes);
    return `${formatLocal(at, offsetMinutes)} ${WEEKDAYS[t.weekday] ?? ''} ${partOfDay(t.hour)}, ${season(t.month)}`;
}
export function dayIndex(at, offsetMinutes, boundaryHour) {
    if (offsetMinutes === 'local') {
        const d = localTime(at - boundaryHour * HOUR, offsetMinutes);
        return daysFromCivil(d.year, d.month, d.day);
    }
    return Math.floor((at + offsetMinutes * MINUTE - boundaryHour * HOUR) / DAY);
}
export function isAnniversary(then, now, offsetMinutes) {
    const a = localTime(then, offsetMinutes);
    const b = localTime(now, offsetMinutes);
    if (a.day !== b.day)
        return false;
    const months = (b.year - a.year) * 12 + (b.month - a.month);
    return months === 1 || months === 12;
}
