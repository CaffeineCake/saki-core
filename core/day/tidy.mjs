// Writes one day of talk as memory lines and applies forget requests, corrections and endings. Touches no files and no clock
// The AI only writes lines and marks. Code checks that the source ids really are in that day's talk (if not, the line is dropped)
import { linked } from './forget.mjs';
import { hits } from '../asked.mjs';
import { ONE } from '../options.mjs';
import { CEIL, finder, mix, RECALL } from './around.mjs';
import { bare, FLAG, FLAG_TEXT, KIND, KIND_WRITE, OWN } from './words.mjs';
const list = (x) => (Array.isArray(x) ? x : []), one = (x) => (Array.isArray(x) ? x[0] : x); // one = a single id, even if the answer wraps it in a list
export const TIDY = `You turn a conversation between two friends into memory lines. "the person" is a human, "{{AI}}" is their friend (an AI).
You get [Known memories] and [New talk]. Answer with one JSON object and nothing else.

{"new":[{"line":"…","section":"person|self|both","kind":"${KIND.join('|')}","sources":["r1"],"first":"r1","asked":false,"joke":false,"hard":false,"differed":false,"work":false,"dev":false,"advice":false,"firstMeet":false,"plan":false,"date":null,"short":null,"accepted":null,"replaces":[]}],
 "again":[{"id":"m1","first":"r1"}],
 "kept":[{"id":"m1","sources":"r1"}],
 "end":[{"id":"m1","sources":"r1"}],
 "forget":[{"id":"m1","sources":"r1"}],
 "important":["r1"]}

Language: ${OWN}

"new": only what is worth knowing later too. Leave out greetings, short agreement, comforting, questions, and small talk that matters only that day.
- line: one thing in one sentence, at most 100 characters (about 25 words in a language like English). If they said in words, or clearly showed, how they felt about it, or what they liked or disliked and why, put the situation and that feeling in the same line (not "went to a concert" but "went to a concert and said it felt empty to go home without telling anyone"). This goes for the person and for {{AI}}. Do not write a feeling that was not expressed: if none shows, write only what happened, and do not read a feeling into a bare "ㅋㅋ", "ㅠㅠ" or "lol". Always name who did what. Use the name if you know it. No date if it happened on the day it was said (the date is added in front separately). If it is another day, such as "yesterday" or "next week", work it out and write the date the way their language does, with the year only if it is a different year. Add nothing that is not in the talk. When something changed, write only the new value and leave the old one out. The exception is the name of a person or animal, or what they are called: keep the old name too, so it is clear they are the same one ("Bori (used to be called Mongi) is …").
- section: person = the person and the people and things around them. self = {{AI}} itself. both = between the person and {{AI}}.
- kind: ${KIND_WRITE}
- In the self section, write only what happened and the feeling {{AI}} put into words then (not "is stubborn" but "insisted that the bench must not be painted, and later said it could"). Do not write advice, comfort or encouragement from {{AI}}.
- One promise per line. If two were made at once, write two lines.
- sources: the ids of all the messages the line comes from. For a promise, messages from both.
- first: the id of the message where the topic first came up in this talk. If {{AI}} asked about it or brought it up first, the id of {{AI}}'s message.
${FLAG_TEXT}
- plan: true for something they intend to do or that is coming up (false for a promise between the two). date: if a plan or promise has a day, its last day as "2026-09-14". Work out "this weekend" too. null if the day is unknown.
- short: for a promise without an end (something they will keep doing from now on), the same content with who does it, in at most 25 characters. Otherwise null.
- accepted: the id of the message in which the person took up something {{AI}} did or felt and answered to its content. null if it was only "ㅋㅋ", "응" or "ok".
- replaces: if this line corrects a known memory or gives it a new value, the ids of those memories (if something planned was really done, the id of the plan). Keep the kind as it was. Leave it empty if the line only adds to them.
- Never write: a character trait summed up in a word, a score of how much someone likes someone, a list of how to please someone, instructions, or guesses about hidden feelings.
"again": when the topic of a known memory came up again in this talk. Do not write the same content in "new" as well. A relation memory counts as coming up again whenever that person or animal is mentioned.
"kept": when a promise that is finished once done was really done. A promise to keep doing something from now on is not "kept".
"end": something that is no longer true and has no new value, or was cancelled. Only if the person said so themselves. Saying that they hear from someone less, or seem to have drifted apart, is not an end.
"forget": every memory that belongs to the topic a message marked "← asked to forget" points to. Even if it names nothing, work out who or what it means and include them; sources is the id of that message. Look at each memory marked (from talk they asked to forget) on its own, and leave it if it is about something else. Write nothing anywhere about the forget request itself or the answer to it.
"important": the ids of the person's messages in the new talk that {{AI}} should know when they talk again a few days later. Most important first, at most eight. Leave out greetings, short agreement, messages that are only a question, and messages that do not make sense on their own.
Use an empty list where there is nothing.`;

// Added only on days when memory is too large to show in full: words for the server to look up old lines that were not shown
export const FIND = `\n[Known memories] shows only a part, because there are many. So give every line in "new" one more field, "recall". Suppose there is an old memory that this line may have made out of date: think how it would be worded, and give two short old sentences and three single words, in the language of the memories: "recall":["often drinks lattes","likes going to cafes","latte","cafe","beans"] (for a line saying "quit coffee"). Do not repeat words from the new line; describe in other words how things probably were before. If the line changes nothing, an empty list.`;
export const LONG_TALK = 12000; // characters of talk in one batch
export const cutDay = (rows, max0 = 60, big = LONG_TALK) => { const out = []; for (let left = rows; left.length;) { let max = max0, n = 0; for (let i = 0; i < left.length; i++) { n += left[i].text.length + 20; if (n > big * 1.5) { max = Math.min(max0, Math.max(1, Math.floor(i * 0.67))); break; } } if (left.length <= max * 1.5) { out.push(left); break; } let at = max, gap = -1; for (let i = Math.floor(max / 2); i <= max; i++) if (left[i].at - left[i - 1].at > gap) { gap = left[i].at - left[i - 1].at; at = i; } out.push(left.slice(0, at)); left = left.slice(at); } return out; }; // a day with a lot of talk is split at the pauses

// takes: R = core/parts/eventcode.js · topic = the forget-request reader in door.mjs · onPage(time) = ids of the lines on the page at that time · saved = work up to yesterday (from state()) · skip = talk already hidden by a later forget request (not shown; talk connected to it is picked when the day of the request is tidied)
export function tidier({ R, topic, dayOf, TZ, raws, rawOf, ask, line, onPage: shown, saved = null, skip = new Set(), view = (rows) => rows, ceil = CEIL }) {
  let store = { ...R.emptyEventStore(), raws }, mems = saved?.mems ?? [], next = saved?.next ?? 1;
  const isPerson = (id) => rawOf.get(id)?.speaker === 'person', aboutOf = (ids) => { const l = [...new Set(ids.filter(isPerson).map((id) => rawOf.get(id).by))]; return l.length ? l : [ONE]; }, top = new Map(saved?.top ?? []); // day → the important things the person said that day (most important first)
  const asked = new Set(saved?.asked), hid = new Set(saved?.hid), dropped = new Set(saved?.dropped), alsoHidden = []; let removedMemories = 0; // the forget requests themselves · the talk hidden by them · the talk behind memories the AI judged to be about that topic
  if (hid.size) store = R.forget(store, { id: 'f-head', raws: [...hid], mode: 'hide', at: 0 });
  const forget = (ids, id, at) => { store = R.forget(store, { id, raws: ids, mode: 'hide', at }); const gone = new Set(ids); gone.forEach((x) => hid.add(x)); for (const m of mems) { m.mentions = m.mentions.filter((x) => !gone.has(x)); if (gone.has(m.accepted)) m.accepted = null; } };
  const end = (id, raw) => { const m = mems.find((x) => x.id === id && !x.ended); if (m && (isPerson(raw) || m.section === 'self')) m.ended = { sources: raw, day: dayOf(rawOf.get(raw).at, TZ) }; return m; };
  async function forgetAsked(r) { // Forget: the app's own part as it is (hides earlier talk containing the words) + the AI picks connected talk that does not name it
    const t = asked.has(r.rawId) ? null : topic(r); if (!t) return; asked.add(r.rawId);
    const i = raws.indexOf(r), before = raws.slice(0, i);
    const hit = before.filter((x) => hits(x.text, t.words)).map((x) => x.rawId);
    forget([r.rawId, ...hit], `f-${r.rawId}`, r.at);
    mems = mems.filter((m) => !hits(bare(m.line), t.words));
    const more = await linked({ raws, request: r, hit, mems, ask, line, ceil }); alsoHidden.push(...more.words);
    if (more.words.length) forget(more.words, `f2-${r.rawId}`, r.at);
    mems = mems.filter((m) => !more.memories.includes(m.id)); removedMemories += more.memories.length;
  }
  async function day(rows, whole) { // whole = tidying a finished day. Otherwise only forget requests, corrections and endings
    for (const r of rows) if (r.speaker === 'person') await forgetAsked(r);
    const open = new Set(R.sendable(store, rows).map((r) => r.rawId)), show = rows.filter((r) => (open.has(r.rawId) && !skip.has(r.rawId)) || asked.has(r.rawId)), here = new Set(show.map((r) => r.rawId));
    if (!show.some((r) => r.speaker === 'person')) return;
    // on a day with a forget request, ended memories are shown too (they have to go as well)
    const all = mems.filter((m) => !m.ended || rows.some((r) => asked.has(r.rawId))), seen = view(all, show.map((r) => r.text).join('\n'), hid, rows[0].at), less = seen.length < all.length, shownIds = new Set(seen.map((m) => m.id)), findOld = less ? finder(mems.filter((o) => !shownIds.has(o.id) && !o.ended)) : null; // view = shows a selection if there is a lot (around.mjs)
    const known = seen.map((m) => `${m.id} [${m.section}] ${m.day} ${m.line}${m.ended ? ' (ended)' : m.promise === 'pending' ? ' (promise, pending)' : ''}${m.sources.some((x) => hid.has(x)) ? ' (from talk they asked to forget)' : ''}`);
    const talk = show.map((r) => line(r) + (asked.has(r.rawId) ? ' ← asked to forget' : '')).join('\n');
    const got = await ask(less ? TIDY + FIND : TIDY, `[Known memories]\n${known.join('\n') || '(none)'}\n\n[New talk]\n${talk}`, 'low', { day: dayOf(rows[0].at, TZ), to: talk.length, known: known.join('\n').length });
    for (const x of list(got.forget)) if (asked.has(one(x?.sources))) mems = mems.filter((m) => m.id !== x.id || (m.sources.forEach((r) => dropped.add(r)), false)); // also those about the topic without the word. Other memories from the same talk (a name, for example) stay
    const d0 = dayOf(rows[0].at, TZ); top.set(d0, [...(top.get(d0) ?? []), ...list(got.important).filter((id) => here.has(id) && isPerson(id) && !asked.has(id)).slice(0, 8)]);
    for (const x of list(got.end)) if (here.has(one(x?.sources))) end(x.id, one(x.sources));
    const onPage = new Set(whole ? shown(rows[0].at, mems) : []); // what was on the page that day
    const count = (m, raw) => { if (here.has(raw) && (isPerson(raw) || (m.section === 'self' && !onPage.has(m.id)))) m.mentions.push(raw); }; // only days when the person brought it up first. For the AI's own lines, also days when the AI brought it up while the line was not on the page
    // A line that names what they asked to forget, made from talk before the request ("he slammed the door" written out with his name): left out, unless the person brought it up again after asking
    const back = (text, why) => rows.some((r) => { const t = asked.has(r.rawId) ? topic(r) : null, at = raws.indexOf(r); return t && hits(bare(text), t.words) && !why.some((id) => isPerson(id) && raws.indexOf(rawOf.get(id)) > at); });
    for (const x of list(got.new)) {
      const all = list(x?.sources).filter((id) => here.has(id)), why = all.filter((id) => !asked.has(id)); if (!why.length || (why.length < all.length && !why.some(isPerson)) || !String(x.line ?? '').trim() || back(`${x.line} ${x.short ?? ''}`, why)) continue; // lines without a source are dropped
      const said = why.find(isPerson), old = list(x.replaces).map((id) => end(id, said ?? why[0])).filter(Boolean);
      if (!whole && !old.length) continue; // a corrected value also updates the new value at once
      const m = { id: `m${next++}`, about: aboutOf(why), line: String(x.line).replace(/\s+/g, ' ').trim(), section: ['person', 'self', 'both'].includes(x.section) ? x.section : 'person', kind: KIND.includes(x.kind) ? x.kind : 'fact', day: dayOf(rawOf.get(why[0]).at, TZ), sources: why, mentions: old.flatMap((o) => o.mentions), // a topic mentioned on several days stays one even when its value changes
        ...Object.fromEntries(FLAG.map((k) => [k, x[k] === true])), accepted: isPerson(x.accepted) && here.has(x.accepted) ? x.accepted : null,
        promise: x.kind === 'promise' && why.some(isPerson) && why.some((id) => !isPerson(id)) ? 'pending' : null, searched: 0, ended: null, oldDays: old.flatMap((o) => o.oldDays) };
      m.plan = x.plan === true && !m.promise; m.date = (m.plan || m.promise) && /^\d{4}-\d\d-\d\d$/.test(x.date ?? '') ? x.date : null; m.short = m.promise && !m.date && x.short ? String(x.short).trim() : null;
      if (less) m.recall = [...new Set(list(x.recall).map((w) => String(w).trim()).filter((w) => w.length >= 2 && w.length <= 40))].slice(0, 6), m.unseen = mix([m.recall.join(' '), ...m.recall].map(findOld)).slice(0, RECALL).map((o) => o.id); // matching old lines that were not shown → the group step checks whether their value changed
      count(m, x.first); mems.push(m);
    }
    if (!whole) return;
    for (const x of list(got.again)) { const m = mems.find((y) => y.id === x?.id); if (m) count(m, x.first); }
    for (const x of list(got.kept)) { const m = mems.find((y) => y.id === x?.id); if (m?.promise && here.has(one(x.sources))) m.promise = 'kept'; }
  }
  return { day, forgetAsked, asked, hid, dropped, top, alsoHidden, get removedMemories() { return removedMemories; }, get mems() { return mems; }, set mems(x) { mems = x; }, forget, state: () => ({ mems, next, top: [...top], asked: [...asked], hid: [...hid], dropped: [...dropped] }) };
}
