import { DAY, HOUR } from './time.js';
export function baseActivation(eventTimes, now, a) {
    let sum = 0;
    for (const at of eventTimes) {
        if (at > now)
            continue;
        sum += Math.max((now - at) / HOUR, a.tMinHours) ** -a.decay;
    }
    return sum > 0 ? Math.log(sum) : -Infinity;
}
export function retrieval(activation, a, tauOffset = 0) {
    if (activation === -Infinity)
        return 0;
    return 1 / (1 + Math.exp(-(activation - (a.tau + tauOffset)) / a.s));
}
export function gradeOf(p, a) {
    return p >= a.gradeHigh ? 'high' : p >= a.gradeMid ? 'mid' : 'low';
}
export function bump(grade) {
    return grade === 'low' ? 'mid' : 'high';
}
export function storageStrength(parts, w) {
    return w.feeling * parts.feeling + w.rehearsal * parts.rehearsals + (parts.pinned ? w.pinned : 0) + (parts.firstTime ? w.firstTime : 0);
}
export function recallScore(match, p, d, spread) {
    return Math.max(0, match) * Math.max(0, p) * (1 + Math.max(0, d)) + Math.max(0, spread);
}
export function halve(value, elapsedMs, halfLifeDays) {
    if (halfLifeDays <= 0 || elapsedMs <= 0)
        return value;
    return value * 0.5 ** (elapsedMs / (halfLifeDays * DAY));
}
