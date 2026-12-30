// Picks the core memory: code chooses from the long-term lines. Uses no AI, files or clock
// takes: rawOf = map from id → { at, speaker } · dayOf = parts/when.js · fade = parts/fade.js · tz = minutes, or 'local' · nowYear = the time used to tell the current year
import { localTime } from '../parts/time.js';
const DAY = 864e5;
export const ROOM = 2700, SHARE = { differed: 300, person: 1100, self: 650, both: 650 }; // each section has its own room, and only what is left over is shared
const WHO = ['name', 'relation', 'birthday'], WORK = ['home', 'workplace', 'jobTitle'], WORK_MAX = 3; // home, workplace and job title one each, and at most three lines about work in all
export function picker({ rawOf, dayOf, fade: F, tz, nowYear }) {
  const isPerson = (id) => rawOf.get(id)?.speaker === 'person';
  const days = (ids) => new Set(ids.map((id) => dayOf(rawOf.get(id).at, tz))).size; // once per day
  const lastAt = (m) => Math.max(...[...m.sources, ...m.mentions].map((id) => rawOf.get(id).at));
  const passed = (m, now) => (m.date ? m.date < dayOf(now, tz) : m.plan && now - lastAt(m) > 30 * DAY); // plans and promises past their date, and undated plans not mentioned for over a month
  const spokenDays = (m) => [...new Set([...m.mentions.filter(isPerson).map((id) => dayOf(rawOf.get(id).at, tz)), ...m.oldDays])];
  const vow = (m) => m.promise === 'pending' || m.firm; // still to be kept: a promise between the two, or a vow the AI has kept on several days
  const own = (m) => vow(m) || (m.vow && !m.old); // a vow made once can still be chosen
  const wish = (m) => own(m) || m.kind === 'name' || (m.likes && !m.dev && m.section !== 'self' && m.sources.some(isPerson) && talkedDays(m) >= 2); // how the AI should be with the person: agreed between the two, what to call each other, or a like or dislike the person spoke of on two days
  const barred = (m) => !m.stay && ((m.advice && !wish(m)) || (m.dev && !['bond', 'shared'].includes(m.kind))); // tasks, settings and tests for building the AI, and talk about how the AI should be, never go in however often they come up. Feelings and things the two went through stay. Promises and rules the two agreed on stay even if they are about how the AI acts
  const talkedDays = (m) => { let n = 0, last = -Infinity; for (const d of [...new Set([...spokenDays(m), ...(m.groupDays ?? [])])].map((x) => Date.parse(x)).sort((a, b) => a - b)) { if (d - last > (m.advice ? 0 : 3) * DAY) n++; last = d; } return n; }; // groupDays = the days of other lines on the same topic. Talk continued within three days counts once (discussing one film for days belongs to recent memory). How the AI should be with them counts again the very next day
  const near = (m) => !m.joke && (m.section === 'person' ? (m.inner || m.body) && m.who !== 'self' : m.mutual) && (m.old || m.sources.some(isPerson)); // character and inner feelings they opened up about, health and things to be careful with, and mutual affection
  const likes = (m) => m.likes && m.section === 'person' && m.who !== 'self' && !m.joke && !m.minor && !m.work; // what the person likes and dislikes: can go in after one mention, but gets room last
  const small = (m) => m.minor && !own(m) && talkedDays(m) < 2; // small things that ended the same day
  function doors(m, now) {
    if (m.removed) return []; if (m.pinned) return m.ended || (m.date && passed(m, now)) ? [] : [5]; // the person's own corrections come first. 5 = a line they asked to add
    if (m.ended || m.question || m.dupOf || barred(m) || passed(m, now)) return [];
    if (m.stay) return [5]; // a line the person read and left as it is
    if (m.old) return m.doors || m.turning || near(m) || likes(m) || m.stance ? [...new Set([...(m.doors ?? []), ...(near(m) || likes(m) ? [1] : []), ...(m.turning || (m.stance && m.section === 'self') ? [4] : []), ...(talkedDays(m) >= 2 ? [3] : [])])].filter((k) => k !== 3 || !m.joke || talkedDays(m) >= 2).sort() : []; // old memories: by the marks the AI gave them
    const firm = m.stance && m.section === 'self' && !m.joke && m.sources.some(isPerson);
    const n = days(m.mentions), out = []; if (m.joke && n < 2) return out; // a joke does not go in after one mention
    const own = (m.section === 'self' || m.kind === 'shared' || !m.sources.some(isPerson)) && (m.accepted || n >= 2); // the AI's own doings, quarrels made up, and lines based only on the AI's words: only if the person responded to them or they came up again another day
    if ([...WHO, ...WORK, 'bond'].includes(m.kind) && (m.sources.some(isPerson) || own) || near(m) || (likes(m) && m.sources.some(isPerson))) out.push(1);
    if (m.asked || vow(m)) out.push(2);
    if (talkedDays(m) >= 2) out.push(3);
    if (['shared', 'bond', 'fact'].includes(m.kind) && own || m.firstMeet || m.turning || firm) out.push(4);
    return out;
}
  const when = (m) => { const [y, , d] = m.day.split('-').map(Number); return y === localTime(nowYear, tz).year && d ? m.day.slice(5) : m.day; };
  const show = (m) => { return `- ${when(m)}: ${m.short && m.promise === 'pending' ? m.short : m.coreText ?? m.line}${m.promise === 'pending' ? ' (promise, pending)' : ''}${m.hard ? ' (keep to yourself)' : ''}`; };
  function pick(mems, now, room = ROOM, order = null) { // order = pass an empty list to receive every eligible line in the order the rules saw it (weigh uses it for candidates)
    const rows = mems.map((m) => ({ m, door: doors(m, now) })).filter((x) => x.door.length);
    const recs = rows.map(({ m }) => ({ id: m.id, rawIds: m.old ? [...m.sources, ...m.mentions] : m.mentions.length ? m.mentions : [m.sources[0]], recordedAt: rawOf.get(m.sources[0]).at })), ctx = F.fadeContext({ raws: [...rawOf.values()], records: recs }, tz);
    const p = new Map(recs.map((r) => [r.id, F.recallP(F.cardDays(ctx, r), now, F.FADE_DEFAULT.fadeDays)])); // recent lines and those mentioned on several days score higher (as the memory part already counts)
    const first = rows.filter((x) => x.m.firstMeet).sort((a, b) => a.m.day.localeCompare(b.m.day))[0]?.m; // one line about their first meeting always goes in
    const firm = new Set(rows.filter((x) => x.m.stance && x.m.section === 'self').sort((a, b) => p.get(b.m.id) - p.get(a.m.id)).slice(0, 2).map((x) => x.m.id)); // so the section about itself is not filled with gentle lines only, up to two times it stood firm or clashed go first. If there are none, leave it
    const warm = (m) => (m.feeling || m.likes ? 0.3 : 0); // at equal rank, lines with likes and feelings come before lines with events only
    const stay = (x) => (x.m.pinned ? 9 : x.m.stay ? Math.max(2.6, by(x) + 0.1) : by(x)); // lines read and left as they are come before new ones (after name, family, home, workplace and requests)
    const by = ({ m }) => ( small(m) ? -1 : m === first ? 6 : WHO.includes(m.kind) ? 5 : WORK.includes(m.kind) ? 4 : m.asked || vow(m) ? 3 : near(m) || firm.has(m.id) ? 2.5 : m.turning ? 2 : ['bond', 'shared'].includes(m.kind) ? 1.5 + warm(m) : warm(m)); // people and birthdays → home, workplace, job title → requests to remember, open promises and rules the two agreed on → things the two went through → the rest
    rows.sort((a, b) => stay(b) - stay(a) || p.get(b.m.id) - p.get(a.m.id) || b.m.searched - a.m.searched);
    const nth = new Map(), seen = {}; for (const x of rows) if ((x.m.pinned || x.m.stay) && x.m.section === 'both') seen[x.m.day] = (seen[x.m.day] ?? 0) + 1; for (const x of rows) if (x.m.section === 'both' && !x.m.pinned && !x.m.stay && x.m !== first && !vow(x.m)) nth.set(x, (seen[x.m.day] = (seen[x.m.day] ?? 0) + 1)); // so the section between the two is not taken up by one day: first one per day, two at most
    rows.sort((a, b) => Math.floor(stay(b)) - Math.floor(stay(a)) || (nth.get(a) ?? 1) - (nth.get(b) ?? 1)); order?.push(...rows.map((x) => x.m)); for (const [x, n] of nth) if (n > 2) rows.splice(rows.indexOf(x), 1);
    const out = [], used = new Set(); let left = room, work = 0; const once = new Set();
    // someone close whom they met at work does not count as work talk
    const fill = (list, max, had = 0) => { let n = had; for (const x of list) { const c = show(x.m).length + 1; if (used.has(x.m.id) || n + c > max || c > left || (!x.m.pinned && x.m.work && ![...WHO, ...WORK].includes(x.m.kind) && work >= WORK_MAX) || once.has(x.m.kind)) continue; used.add(x.m.id); if (WORK.includes(x.m.kind)) once.add(x.m.kind); if (['workplace', 'jobTitle'].includes(x.m.kind) || (x.m.work && !WHO.includes(x.m.kind) && x.m.kind !== 'home')) work++; out.push({ ...x.m, door: x.door }); n += c; left -= c; } };
    fill(rows.filter((x) => x.m.pinned), left); fill(rows.filter((x) => x.m === first), left); // lines they asked to put back and the first meeting always go in, whatever the room
    if (rows.some((x) => x.m.stay)) { fill(rows.filter((x) => stay(x) >= 4 && x.m.section === 'person'), SHARE.person); fill(rows.filter((x) => x.m.stay), left); } // if something was read and left: those lines come right after name, family, home and workplace
    for (const [k, max] of Object.entries(SHARE)) fill(rows.filter((x) => (k === 'differed' ? x.m.differed && x.m.section !== 'person' : x.m.section === k)), Math.floor((max * room) / ROOM), out.filter((m) => m.section === k).reduce((n, m) => n + show(m).length + 1, 0)); // lines put back also count against that section's room
    fill(rows.filter((x) => stay(x) >= 2.5), left); // leftover room also goes by priority first (lines left as they are, requests, inner feelings and health)
    fill(rows.filter((x) => x.door.includes(3)), left); // leftover room starts with topics mentioned on several days (hobbies, likes)
    fill(rows, left);
    const nth0 = new Map([...rawOf.keys()].map((id, i) => [id, i])), at = (m) => nth0.get(m.sources[0]); return out.sort((a, b) => a.day.localeCompare(b.day) || at(a) - at(b)); // on the same day, in the order they came up
}
  return { days, passed, barred, spokenDays, talkedDays, doors, when, show, pick, ROOM };
}
