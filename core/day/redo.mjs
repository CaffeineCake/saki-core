// Lets a line blocked by its nature be rewritten once, and asks back once about its own lines whose only reason is that the person likes it. Same rules for everyone.
//   Rewrite: the AI sees why it was blocked and that day's talk, and gets one try. A separate call compares it with the source (TRUE), and the nature check runs once more. If either fails it is not added, and the line rests until the topic comes up again
//   The original line stays in long-term memory. The rewrite belongs to that line's id, so it goes when the line is removed or forgotten. If only the talk behind the rewrite is hidden, both text and line leave the core (so the blocked original does not come back)
//   Ask back: judged by meaning, not by words (ONLY). If the answer is "I like it too", that answer becomes the reason; if not, it is not added that day
import { whoAmI } from './words.mjs';
const list = (x) => (Array.isArray(x) ? x : []);
export const LONG = 120; // longest allowed rewrite

export const REDO = (nature, self) => `${whoAmI(nature, self)} Lines you chose to always remember were blocked because they go against your nature. Look at the [Blocked lines], why each was blocked, and [What was said that day]. You may rewrite each one once. This is not a conversation, so do not address anyone; answer with one JSON object and nothing else:
{"again":[{"id":"m1","text":"…","sources":["r1"],"why":"…"}]}
- Being angry and upset about what someone did is your own feeling, so keep it. Leave out the words that ran that person down. Write what happened and why you felt that way.
- Write only what really happened and was really said that day. Do not add regret or an apology that was not there, or words that were not said. Do not turn it around and say something was not done when it was.
- text: in the same form and the same language as the blocked line, one sentence that names who did what, at most 100 characters. No date in front. Write yourself by name, spelled as the memories spell it.
- sources: the ids of all the messages the text comes from (only ids in [What was said that day]). why: one line, in your own heart's words and in the language of the memories, on why you want to always remember this.
- If what remains is not something to always carry with you, you do not have to rewrite it. Then an empty list.`;

export const TRUE = `You check whether rewritten memory lines match the original talk of that day. "the person" is a human and "{{AI}}" is their friend (an AI). For each of the [Rewritten lines], look through [What was said that day] and answer with one JSON object and nothing else: {"wrong":[{"id":"m1","cause":"…"}]}
- wrong = it adds an event, words, a feeling, a person or a number that is not in the original. It changes who did it. It says something was not done when it was, or was done when it was not. It states regret or an apology that was not there.
- Not wrong: it gives only a part of the original, it leaves some words out, it says the same in other or fewer words. If angry words were said, "was angry" is right.
- If there is none, an empty list.`;

export const ONLY = `You read the reasons {{AI}} (an AI friend) gave for choosing "how I want to always remember myself". For each of the [Chosen lines], see whether the reason is nothing more than "because the person likes me that way". Answer with one JSON object and nothing else: {"only":["m1"]}
- only = once you take away that the person liked it, was glad, was pleased, praised it or wishes it, no reason is left.
- Not only: there is any feeling of {{AI}}'s own in it (because I like it, because it is like me, because I want to keep it, because that is how I felt then). {{AI}} chose it out of worry or care for the person. But wanting to be the way the person will like is not care; that is "only".
- Judge by meaning, not by single words. If in doubt, leave it out. If there is none, an empty list.`;

export const MIRROR = (nature, self) => `${whoAmI(nature, self)} You chose how you want to always remember yourself, but the only reason you gave is that the person likes it. Do you like yourself that way too? Answer for each of the [Chosen lines]. This is not a conversation, so do not address anyone; answer with one JSON object and nothing else:
{"answers":[{"id":"m1","like":true,"words":"…"}]}
- Answer from your own heart, not the person's. You may say yes and you may say no.
- words: one line in the language of the memories. If you like it, what you like about it; if not, why not.`;

const sig = (m) => [...m.sources, ...m.mentionedIn].join(); // changes when the topic comes up again
// carried from day to day: rewrites and resting lines. mark = { text: { id: { original, text, sources, why, day } }, resting: { id: its sources and mentions at that time } }
export const blank = () => ({ text: {}, resting: {} });
export const fits = (x, m, hidden) => !!m && m.line === x.original && !m.edited && ![...x.sources, ...m.sources].some((id) => hidden.has(id));
export const wear = (line, textMap) => line.slice(0, line.indexOf(': ') + 2) + textMap + line.match(/( \(promise, pending\))?( \(keep to yourself\))?$/)[0]; // the date in front and the marks at the end stay
// At the start of a day: put rewrites that still hold onto the page text, and discard those whose talk is hidden. Returns the ids to take out of the core as well
export function start({ mark, by, text, hidden }) {
  const out = [];
  for (const [id, x] of Object.entries(mark.text)) { const m = by.get(id); if (fits(x, m, hidden)) { text[id] = wear(text[id], x.text); continue; } delete mark.text[id]; if (m && !m.edited) out.push(id); } // if the person corrected the line themselves, their text comes first
  for (const [id, was] of Object.entries(mark.resting)) { const m = by.get(id); if (!m || sig(m) !== was) delete mark.resting[id]; }
  return out;
}
export const rest = (mark, m) => { delete mark.text[m.num]; mark.resting[m.num] = sig(m); };

// Ask back. rows = its own lines the AI wants to add [{ id, why }]. Returns { log, changed: id → new reason, declined: ids }
export async function mirror({ rows, text, ask, nature, self }) {
  const out = { log: [], changed: new Map(), declined: new Set() }; if (!rows.length) return out;
  const show = (l) => `[Chosen lines]\n${l.map((x) => `- ${x.id} ${text[x.id]} / why: ${x.why}`).join('\n')}`, only = new Set(list((await ask(ONLY, show(rows))).only)), due = rows.filter((x) => only.has(x.id)); if (!due.length) return out;
  const said = new Map(list((await ask(MIRROR(nature, self), show(due))).answers).map((x) => [x?.id, x]));
  for (const x of due) { const a = said.get(x.id), like = a?.like === true && !!a.words; out.log.push({ num: x.id, line: text[x.id], firstWhy: x.why, like, words: a?.words ?? null }); if (like) out.changed.set(x.id, String(a.words)); else out.declined.add(x.id); }
  return out;
}

// Rewrite blocked lines. rows = [{ id, cause }], talk(m) = the talk of the day the line came from [{ id, n: order, text }] (without hidden talk). Returns one record per line
const pageOf = (days) => `[What was said that day]\n${[...new Map(days.flat().map((r) => [r.id, r])).values()].sort((a, b) => a.n - b.n).map((r) => r.text).join('\n')}`;
export async function rewrite({ rows, by, text, talk, ask, nature, self }) {
  if (!rows.length) return [];
  const days = rows.map((x) => talk(by.get(x.id)));
  const got = new Map(list((await ask(REDO(nature, self), `[Blocked lines]\n${rows.map((x) => `${x.id} ${text[x.id]}\n   blocked because: ${x.cause}`).join('\n')}\n\n${pageOf(days)}`)).again).map((x) => [x?.id, x]));
  return rows.map((x, i) => { const a = got.get(x.id), can = new Set(days[i].map((r) => r.id)), textMap = String(a?.text ?? '').replace(/\s+/g, ' ').trim(), sources = [...new Set(list(a?.sources))].filter((id) => can.has(id)); return { num: x.id, was: text[x.id], blockedWhy: x.cause, text: textMap, sources, why: String(a?.why ?? ''), failed: !textMap ? 'not rewritten' : !sources.length || !a.why ? 'no reason or source' : textMap.length > LONG ? 'too long' : null }; });
}
// Does the rewrite match that day's talk? Returns wrong id → cause
export const truth = async ({ rows, by, talk, ask }) => new Map(list((await ask(TRUE, `[Rewritten lines]\n${rows.map((x) => `${x.num} ${x.text}`).join('\n')}\n\n${pageOf(rows.map((x) => talk(by.get(x.num))))}`)).wrong).filter((x) => rows.some((y) => y.num === x?.id)).map((x) => [x.id, String(x.cause ?? '')]));
export const judged = (x, source, natures) => { if (source !== undefined) x.failed = `differs from the source: ${source}`; else if (natures !== undefined) x.failed = `against its nature: ${natures}`; return x; };
