// What the person asked not to bring up, and what they took back. The core does not guess this from the wording: whoever talks with the person understands it, and says so with the line
//   line.forget = words to put away: every earlier line with one of them stays out. line.again = words that may come up again (an empty list, only in files of the first beta = the last request). line.undo = one request taken back as a whole, by its id
// Everything is worked out from the lines themselves, so nothing more has to be stored about it. Hidden, never deleted

// Is one of the words in the text? A word of one letter must stand on its own, with or without an ending: 형이 and 형은 are 형, 형광등 is not. A few words in one item ("형 싸") must all be in the same line; there, one letter may also be the start of a word (싸웠어)
const E1 = '(?:이랑|랑|하고|와|과|이|가|은|는|을|를|도|만|의|에게서|한테서|에게|한테|께서|께|에서|에|까지|부터|으로|로|처럼|보다|이나|나|이라도|라도|마저|조차|밖에|때문에|땜에|같은|같이|이라서|이라고|라고|이라|이란|란|이야|야|인데|이에요|예요|이요|요|입니다|이니까|이면|이고|(?:이었|였)\\p{L}*)', E2 = '(?:은|는|도|만|이|가|요|의|야)', ONE_LETTER = new Map();
const alone = (w) => { if (!ONE_LETTER.has(w)) ONE_LETTER.set(w, new RegExp(`(?<![\\p{L}\\p{N}])${w}(?:들|님|네)?(?:${E1}${E2}?)?(?![\\p{L}\\p{N}])`, 'u')); return ONE_LETTER.get(w); };
const start = (w, t) => new RegExp(`(?<![\\p{L}\\p{N}])${w}`, 'u').test(t), inside = (t, w, several) => (/^\p{L}$/u.test(w) ? alone(w).test(t) || (several && start(w, t)) : t.includes(w));
export const hits = (text, words) => { if (!words.length) return false; const t = text.toLowerCase(); return words.some((w) => { const all = w.toLowerCase().split(/\s+/).filter(Boolean); return all.length > 0 && all.every((x) => inside(t, x, all.length > 1)); }); };

// What stands of all requests, read from the oldest line to the newest. rows = [{ id, forget, again, undo }]
// of: id → { words } as it stands now, null if it was taken back · back: id → the words it brought back · live: ids of the requests that still hide something, oldest first
export function standing(rows) {
  const of = new Map(), back = new Map(); let live = [];
  for (const r of rows) {
    if (r.again || r.undo != null) {
      const want = (r.again ?? []).map((w) => w.toLowerCase()), whole = r.undo ?? (want.length ? null : live.at(-1)?.id), got = new Set(); // exactly the words named: a request about something else stays
      for (const x of live) { const left = x.id === whole ? [] : x.words.filter((w) => !want.includes(w.toLowerCase())); for (const w of x.words) if (!left.includes(w)) got.add(w); if (left.length < x.words.length) { x.words = left; of.set(x.id, left.length ? { words: left } : null); } }
      live = live.filter((x) => x.words.length); back.set(r.id, [...got]);
    }
    if (r.forget?.length) { of.set(r.id, { words: r.forget }); live.push({ id: r.id, words: r.forget }); }
  }
  return { of, back, live: live.map((x) => x.id) };
}
