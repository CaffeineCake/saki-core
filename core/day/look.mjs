// Looks over each memory line once before choosing what goes into the core. Same rules for everyone.
// The AI answers only with marks and the words to trim, and code removes exactly those characters. Long-term memory text does not change, only the text shown in the core (coreText) gets shorter. A line looked over once is not asked about again (memo)
import { createHash } from 'node:crypto';
const list = (x) => (Array.isArray(x) ? x : []);
export const SEEN = ['inner', 'body', 'mutual', 'likes', 'feeling', 'minor', 'selfChose', 'advice', 'stance', 'othersWords', 'vow'];
export const LOOK = `You look over the memory lines of two friends one by one. "the person" is a human and "{{AI}}" is their friend, an AI{{ALSO}}. You do not change any text. Answer with one JSON object and nothing else: {"looks":[{"id":"m1","marks":["feeling"],"trim":["(…)"]}]}
Do not list lines that have neither a mark nor anything to trim. Go only by what the line says; do not guess.

marks (all that apply):
- inner: the person themselves opened up about what kind of person they are, the nature they were born with, or a feeling they always carry. Not a passing mood, an opinion, boasting, or how others see them.
- body: the person's physical condition and what to be careful with. A lasting illness or discomfort, after-effects of surgery, allergies, food they cannot eat. Not a cold that will pass or being tired that day.
- mutual: the person and {{AI}} told each other in words that they like each other or like being together. Not if only one said it, or if it is about liking something else.
- likes: the line says what the person or {{AI}} likes or dislikes.
- feeling: the line puts into words how the person or {{AI}} felt about something or in a situation (was sad, was glad, felt hurt, was embarrassed).
- minor: the point of the line is a small accident, mistake or mishap that was over the same day and left nothing behind. Not if someone was badly hurt or lost something, not if it changed things between people, and not a line that says who someone is.
- selfChose: the line records that {{AI}} chose something, took a side, objected or stated a thought on its own.
- advice: the point of the line is that {{AI}} should be a certain way or that something matters for {{AI}}. It is advice even when told as a past event ("the person said … is important", "{{AI}} decided to fix …").
- stance: the point of the line is that {{AI}} was stubborn, or held to its own view while disagreeing with the person or refusing a request, or that they clashed over it. It counts even if the line also says that it was settled or allowed later. Not a line that only states an opinion or a taste, or playful sulking.
- vow: a line where {{AI}} decided and said on its own that from now on it will never do something, or will always do it this way. Not if {{AI}} only refused what the person suggested at that moment, only said it likes or dislikes something, spoke of something finished once done, or if the person decided it for {{AI}}.
- othersWords: a line in the [self] section whose point is the person's taste, something the person said, or something the person decided for {{AI}}, with nothing {{AI}} did, said or felt.

trim: side remarks that only tell when something was heard or how it came to be told. Copy the exact characters from the line.
- Only one whole bracket or one whole sentence. What is left must still be a complete statement.
- When the event happened, the feeling at the time, names and reasons are not side remarks. Do not trim lines whose point is what the two said to each other or went through together. If in doubt, do not trim.`;

const clean = (t) => t.replace(/\s+/g, ' ').replace(/ ([.,!?])/g, '$1').trim();
export function cutOut(text, piece) { // only when trimming one whole bracket or one whole sentence, otherwise null
  const p = String(piece ?? '').trim(), i = p ? text.indexOf(p) : -1; if (i < 0 || text.indexOf(p, i + 1) >= 0) return null;
  const whole = /^\([^()]*\)$/.test(p) || ((i === 0 || /[.!?]\s*$/.test(text.slice(0, i))) && /[.!?]$/.test(p)); if (!whole) return null;
  const left = clean(text.slice(0, i) + text.slice(i + p.length)); return left.length >= 8 && /[.!?다어해야래지대]$/.test(left) ? left : null;
}
export const keyOf = (s) => createHash('sha1').update(s).digest('hex').slice(0, 16);
export async function look({ mems, ask, open, memo }) {
  const ver = keyOf(LOOK); if (memo.version !== ver) Object.assign(memo, { version: ver, line: {} });
  const rows = mems.filter(open), fresh = rows.filter((m) => !memo.line[keyOf(m.line)]), parts = []; for (let i = 0; i < fresh.length; i += 70) parts.push(fresh.slice(i, i + 70));
  await Promise.all(parts.map(async (part) => {
    const got = await ask(LOOK, part.map((m) => `${m.id} [${m.section}] ${m.day}${m.who ? ` (about ${m.who})` : ''}: ${m.line}`).join('\n'), 'medium'), by = new Map(list(got.looks).map((x) => [x?.id, x]));
    for (const m of part) { const x = by.get(m.id); memo.line[keyOf(m.line)] = { marks: list(x?.marks).filter((k) => SEEN.includes(k)), trim: list(x?.trim).map(String) }; }
  }));
  for (const m of rows) {
    const x = memo.line[keyOf(m.line)]; for (const k of x.marks) m[k] = true;
    if (m.section === 'self' && m.othersWords) m.section = 'both'; else if (m.section === 'both' && m.stance && !['promise', 'name'].includes(m.kind)) m.section = 'self'; // what the person said goes between the two; what the AI stood firm on goes to the AI itself
    if (m.section === 'person') { let t = m.line; for (const p of x.trim) t = cutOut(t, p) ?? t; if (t !== m.line) m.coreText = t; }
  }
}
