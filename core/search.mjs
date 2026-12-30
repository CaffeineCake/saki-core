// One question over one drawer
import { options } from './options.mjs';
import * as R from './parts/eventcode.js';
import * as M from './parts/memsteps.js';
import * as F from './parts/fade.js';
import * as LR from './parts/lineread.js';
export const GIVEN_MAX = 10000;
function capGiven(given, keepHead, max = GIVEN_MAX) {
  if (given.length <= max || !given.startsWith(keepHead)) return given;
  const out = []; let len = keepHead.length; for (const b of given.slice(keepHead.length).split(/\n\n(?=\[)/)) { if (len + b.length + 2 > max) break; out.push(b); len += b.length + 2; }
  return keepHead + out.join('\n\n');
}
export function gateOf(args = {}) {
  const words = Array.isArray(args.words) ? args.words.map((w) => String(w).trim()).filter(Boolean).slice(0, 12) : [], g = { kind: 'search', words, exact: args.exact === true, you: args.you === true, us: args.us === true };
  return words.length || g.exact || g.you || g.us ? g : null;
}
export function searchText(store, question, now, gate = null) {
  const tz = options.tz, view = F.readView(store, now, { tz, exact: M.exactOf(gate) }), index = R.buildEventIndex(view), q = LR.readQuestionLite(question), gq = gate ? LR.readQuestionLite(M.gateQueryText(question, gate)) : null;
  const found = M.findNotes(view, index, question, null, q, gq, now, [], tz), about = M.aboutOf(store, store.table ?? '', tz), { given } = M.assembleGiven(view, found.hit, found.notes, false, gate, question, about, tz, true);
  return capGiven(given, about ? `${about}\n\n${found.notes}` : found.notes);
}
