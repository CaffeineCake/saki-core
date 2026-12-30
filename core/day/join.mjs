// Makes the chosen core lines agree and links them. Same rules for everyone.
//   fixes = when two lines about the same thing disagree, go with the original talk. The AI gives only the words to change and the new words, and code replaces exactly those · follow = when something regrettable was resolved later, the resolving line is attached after it as it is (no new text)
// long-term memory text does not change, only the text shown in the core (coreText). Lines the person corrected (edited) are left alone
const list = (x) => (Array.isArray(x) ? x : []);
export const JOIN = `You make lines that disagree in the "always known memories" of two friends agree, and connect stories that were cut off. "{{AI}}" is the friend (an AI) and the other one is "the person". In [Always known], lines may have their original talk attached. [Other memories] are lines that only come up when looked for.
Answer with one JSON object and nothing else: {"fixes":[{"id":"o1","from":"everyone","to":"everyone but Minji","why":"o2"}],"follow":[{"first":"o3","resolved":"m4"}]}

fixes: only when two lines in [Always known] record the same event and cannot both be right.
- If the original talk or a more detailed line makes clear which is right, change only the wrong words in the wrong line, as few as possible. from = exactly the characters in that line, to = at most 20 characters, in the language of the line. why = the id of the correct line.
- Lines whose numbers or people differ do disagree, such as one saying "everyone" and one saying "everyone except one". If one is only less detailed, they do not disagree. If it is not clear, leave it out.
follow: only when a line in [Always known] ends in regret, hurt, worry, loneliness or a quarrel, and a line with a later date records that exactly this matter, or exactly this regret, was resolved.
- "felt empty with nobody to tell" and a later "is glad to have someone to tell" are connected. A later good mood, or an event that only shares the subject, is not.
- If the first line already says how it was resolved, leave it out. Only one per line.
If there is nothing, empty lists.`;

export async function join({ core, mems, ask, open, sources, when, left = Infinity, view = (x) => x }) { // left = how many characters may still be attached
  const n = { fixes: 0, follow: 0 }; if (core.length < 2) return n;
  const by = new Map(mems.map((m) => [m.id, m])), here = new Set(core.map((m) => m.id)), text = (m) => m.coreText ?? m.line;
  const more = view(mems.filter((m) => open(m) && !here.has(m.id) && (m.feeling || m.mutual || ['bond', 'shared'].includes(m.kind))));
  const got = await ask(JOIN, `[Always known]\n${core.map((m) => `${m.id} ${m.day}: ${text(m)}${sources(m).slice(0, 4).map((x) => `\n    original ${x.slice(0, 200)}`).join('')}`).join('\n')}\n\n[Other memories]\n${more.map((m) => `${m.id} ${m.day}: ${m.line}`).join('\n') || '(none)'}`, 'medium');
  for (const x of list(got.fixes)) {
    const m = by.get(x?.id), a = String(x?.from ?? ''), b = String(x?.to ?? ''); if (!m || !here.has(x.id) || !by.has(x.why) || x.why === x.id || m.edited || m.rewritten /* already checked against the original talk */ || !a || !b || b.length > 20 || text(m).split(a).length !== 2) continue;
    m.coreText = text(m).replace(a, () => b); m.fixes = x.why; n.fixes++;
  }
  for (const x of list(got.follow)) {
    const a = by.get(x?.first), b = by.get(x?.resolved); if (!a || !b || !here.has(a.id) || a.edited || a.follow || b.pinned || b.stay || b.follow || b.promise === 'pending' || b.firm /* a promise still to be kept stays a line of its own */ || a.id === b.id || b.day <= a.day || !(open(b) || here.has(b.id))) continue;
    const tail = ` → ${when(b)}: ${text(b)}`; if (tail.length > left) continue; left -= tail.length; a.coreText = text(a) + tail; a.follow = b.id; b.dupOf = a.id; n.follow++;
  }
  return n;
}
