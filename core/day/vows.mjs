// Counts on how many days the AI kept a vow it made itself. Same rules for everyone.
// A vow made once is an ordinary line that the AI may drop. Kept on other days until it reaches FIRM days, it becomes firm: from then on it cannot be dropped, and goes back in if it is missing from the core
// The AI answers with ids only. Code checks that the AI said it, that it is after the day of the vow, and that a day is not counted twice
export const FIRM = 2; // firm once kept on this many days, counting the day of the vow
const list = (x) => (Array.isArray(x) ? x : []), one = (x) => (Array.isArray(x) ? x[0] : x);
export const KEPT = `You find the times when {{AI}} (an AI friend) kept a vow it made on its own. "the person" is a human and "{{AI}}" is their friend. Look at the [Vows] and at the [Talk] of one later day, and answer with one JSON object and nothing else: {"kept":[{"id":"m1","sources":"r1"}]}
- kept = when something the vow is about came up, {{AI}} spoke as it had vowed, refused what goes against the vow, or stated the same vow again. sources is the id of the message in which {{AI}} did so.
- Not if the person merely brought it up again. Not if {{AI}} went along with it, stayed vague or changed the subject.
- It must be exactly that vow. A similar subject, or refusing something else, does not count. If in doubt, leave it out.
- If the same vow is on several lines, answer only with the id of the line that comes first in [Vows]. If there is none, an empty list.`;

export const firmUp = (m, kept) => { // kept = [{ day, sources }] talk after the vow in which it was kept
  const days = new Map([[m.day, null]]); for (const x of [...kept].sort((a, b) => a.day.localeCompare(b.day))) if (x.day > m.day && !days.has(x.day)) days.set(x.day, x.sources);
  m.keptDays = [...days].map(([day, sources]) => ({ day, sources: sources ?? m.sources })); m.firm = m.keptDays.length >= FIRM;
};
export async function keep({ mems, talk, ask, open, line }) { // talk = day → that day's talk (finished days only, without forgotten talk)
  const vows = mems.filter((m) => m.vow && !m.old && open(m)), kept = new Map(vows.map((m) => [m.id, []])); if (!vows.length) return;
  const left = [...talk]; // at most five calls at once
  const oneDay = async ([d, rows]) => {
    const due = vows.filter((m) => m.day < d), said = new Set(rows.filter((r) => r.speaker === 'friend').map((r) => r.rawId)); if (!due.length || !said.size) return;
    const got = await ask(KEPT, `[Vows]\n${due.map((m) => `${m.id} ${m.day} ${m.line}`).join('\n')}\n\n[Talk]\n${rows.map(line).join('\n')}`, 'medium');
    for (const x of list(got.kept)) if (said.has(one(x?.sources)) && due.some((m) => m.id === x.id)) kept.get(x.id).push({ day: d, sources: [one(x.sources)] });
  };
  await Promise.all(Array.from({ length: 5 }, async () => { while (left.length) await oneDay(left.shift()); }));
  for (const m of vows) firmUp(m, kept.get(m.id));
}
