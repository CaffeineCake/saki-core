// Which message of the person each thing the AI said was an answer to
// The Claude app hands over a reply together with the next message, so it is saved later than the line it answers, sometimes by days. Its line number still comes after that line
//   live, mine: [{ id, n, at, more }]   n = the caller's line number, null for lines brought in from elsewhere (those pair by the same second) · more = so long that the next line may be the rest of the same message
//   → Map reply id → { to: the lines it answers, near: what it may be an answer to }
// to = what a search may show it with · near = what hides it when it is put away. When two chats take turns, another line can stand in between, so near looks one message further, but only while an earlier message is still without a reply
const SOON = 120_000, LONG_AGO = 6 * 3600_000; // something remembered in the middle of an answer is saved between the message and the reply to it, within this time · a message without a reply is not waited for any longer than this
export function answers(live, mine) {
  const out = new Map(), numbered = (l) => l.filter((r) => Number.isFinite(r.n)).sort((a, b) => a.n - b.n), said = numbered(mine); let open = 0, last = null, was = null, prev = null; // the newest message, the one before it, the newest line (of either)
  const rows = [...numbered(live).map((r) => ({ r, live: true })), ...said.map((r) => ({ r }))].sort((a, b) => a.r.n - b.r.n || (a.live ? 1 : -1));
  for (const x of rows) {
    const { r } = x;
    if (x.live) {
      if (prev?.live && prev.r.more && prev.r.at === r.at) last.ids.push(r.id); // the next piece of a long message
      else { if (last && r.at - last.at > LONG_AGO) open = 0; was = last; last = { at: r.at, ids: [r.id], alone: prev?.live === true }; open += 1; } // alone: the message before it got no reply of its own
    } else if (last) {
      if (prev?.live) { last.near = open > 1; open -= 1; } // a long reply is several lines too: they are one
      out.set(r.id, { to: [...last.ids, ...(was && last.alone && last.at - was.at < SOON ? was.ids : [])], near: [...last.ids, ...(last.near && was ? was.ids : [])] });
    }
    prev = x;
  }
  const at = new Map(); for (const r of live) if (!Number.isFinite(r.n)) at.set(r.at, [...(at.get(r.at) ?? []), r.id]);
  for (const r of mine) { const ids = at.get(r.at); if (!ids) continue; const p = out.get(r.id) ?? { to: [], near: [] }; out.set(r.id, { to: [...p.to, ...ids], near: [...p.near, ...ids] }); }
  return out;
}
