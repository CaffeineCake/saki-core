// Follows a forget request to the talk connected to it. Hiding talk that contains the words is still done by the app's own part. Here the AI picks, by id, the nearby talk that goes on without naming it and the memories about it. Hidden, not deleted.
// Same rules for everyone. The AI sees only the talk around the hidden lines, the talk around the request, and the memory lines. Ids that are not there are ignored.
import { CEIL, heavy, parts } from './around.mjs';
const list = (x) => (Array.isArray(x) ? x : []);
const NEAR = 14, GAP = 30 * 6e4; // how many lines to look at on each side, and the longest pause within one sitting

export const FORGET = `You help keep a request to forget something, without leaving gaps. Work out from [Talk around it] what the [Request] points to, and pick the ids of the messages and memories that belong to it. Answer with one JSON object and nothing else: {"words":["r1"],"memories":["m1"]}
Messages marked "← hidden" are hidden already. Use them only to understand what the topic is.
- words (messages to pick): messages connected to the hidden ones that, left on their own, would still show or suggest that it happened. Pick them even if they name nothing, even if they only give a reason, an amount, a result or a mood, even if they are an answer or a question about it, and even if {{AI}} said them. If the answer to the request repeats the topic, pick that too.
- Messages not to pick: talk from the same time about something else. Greetings and short agreement that do not reveal the topic when read alone. Anything the person brought up again themselves after the request.
- If the request covers only a part (someone's money matter, what happened on one day), only that part. Other talk about that person stays.
- memories (to pick): lines in [Memories] that record exactly that topic. If the same person appears but it is about something else, leave it.
- If there is nothing, empty lists.`;

// request = the request itself, hit = ids already hidden by words, mems = current memories. Returns more talk ids to hide and memory ids to remove
export async function linked({ raws, request, hit, mems, ask, line, ceil = CEIL }) {
  const at = new Map(raws.map((r, i) => [r.rawId, i])), words = new Set(), drop = new Set(), seen = new Set();
  let seeds = [request.rawId, ...hit].filter((id) => at.has(id));
  for (let turn = 0; turn < 2 && seeds.length; turn++) { // if a chosen memory came from another day's talk, look there once more
    const show = new Set();
    for (const id of seeds) for (const step of [-1, 1]) for (let i = at.get(id), n = 0; i >= 0 && i < raws.length && n <= NEAR; i += step, n++) { if (n && Math.abs(raws[i].at - raws[i - step].at) > GAP) break; show.add(i); }
    const rows = [...show].sort((a, b) => a - b), gone = new Set([...hit, ...words]);
    const text = (some) => some.map((i, k) => `${k && raws[i].at - raws[some[k - 1]].at > GAP ? '\n' : ''}${line(raws[i])}${raws[i].rawId === request.rawId ? ' ← request' : gone.has(raws[i].rawId) ? ' ← hidden' : ''}`).join('\n'), mem = (some) => some.map((m) => `${m.id} ${m.day}: ${m.line}`).join('\n') || '(none)';
    const left = mems.filter((m) => !drop.has(m.id)), got = { words: [], memories: [] }, put = async (talk, some) => { const g = await ask(FORGET, `[Request]\n${line(request)}\n\n[Talk around it]\n${text(talk)}\n\n[Memories]\n${mem(some)}`, 'medium'); got.words.push(...list(g.words)); got.memories.push(...list(g.memories)); };
    // if there is a lot, split it instead of trimming: put the request and the talk closest to it first and split the memories, then ask about the remaining talk separately
    const talkSize = (i) => raws[i].text.length + 30, sizeAll = (some) => some.reduce((n, i) => n + talkSize(i), 0), here = at.get(request.rawId);
    if (sizeAll(rows) <= ceil && !heavy(left, ceil)) await put(rows, left);
    else {
      const spots = []; rows.forEach((i, k) => (k && raws[i].at - raws[rows[k - 1]].at <= GAP ? spots.at(-1).push(i) : spots.push([i]))); spots.sort((x, y) => Math.min(...x.map((i) => Math.abs(i - here))) - Math.min(...y.map((i) => Math.abs(i - here))));
      const head = [], rest = []; let n = 0; for (const i of spots.flat()) { n += talkSize(i); (n <= ceil / 3 ? head : rest).push(i); } const order = (some) => [...some].sort((x, y) => x - y);
      for (const some of parts(left, ceil * 2 / 3)) await put(order(head), some); for (const some of parts(order(rest), ceil, talkSize)) if (some.length) await put(some, []);
    }
    const can = new Set(rows.map((i) => raws[i].rawId)); for (const id of can) seen.add(id);
    for (const id of list(got.words)) if (can.has(id) && id !== request.rawId) words.add(id);
    const picked = left.filter((m) => list(got.memories).includes(m.id)); picked.forEach((m) => drop.add(m.id));
    seeds = picked.flatMap((m) => m.sources).filter((id) => at.has(id) && !seen.has(id));
  }
  return { words: [...words].filter((id) => !hit.includes(id)), memories: [...drop] };
}
