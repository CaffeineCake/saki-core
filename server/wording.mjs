// What to put away is told by the AI in the call itself (forget, remember_again of memory_remember); it is never guessed from the wording. What is here only decides
//   whether to add a reminder to an answer (SOUNDS, SOUNDS_BACK), and whether a saved line is the wording of a request that was made (wording)
import { hits } from '../core/asked.mjs';
export const SAME = 600; // seconds: within them, a line equal to the one before it was sent twice
export const tight = (s) => s.replace(/[^\p{L}\p{N}]+/gu, '').toLowerCase();
export const SOUNDS = /잊어|잊으|잊고|지워|지우|삭제|꺼내지|(?:얘기|이야기|말|언급)[^\n]{0,6}하지 ?(?:마|말)|기억하지 ?(?:마|말)|없던 (?:일|걸로)|forget|erase|delete|(?:don'?t|do not|never|stop) (?:\w+ ){0,2}(?:bring|mention|talk|remember)|忘れ|olvid|oubli/iu, SOUNDS_BACK = /다시|취소|꺼내도|again|after all|undo/iu;
// A sentence that asks for it right now. Not one that tells about forgetting ("형이 내 생일을 잊어버렸어") or about what somebody else said ("회식 얘기 하지 말랬어")
const ASKS = /(?:잊어 ?(?:줘|주라|주세요|줄래|버려라?)|기억에서 ?(?:지워|빼)(?: ?(?:줘|주세요|버려))?|(?:얘기|이야기|얘긴|말|거|건|일)[^\n.!?]{0,12}(?:꺼내지|하지) ?(?:마(?:라|세요|십시오)?|말아|말자)(?: ?(?:줘|주라|주세요))?)요?(?![가-힣])(?!['"”’]? ?(?:그랬|그러|했|하더|라고|래))|(?:^|[.!?,\n]\s*|please |(?:can|could|would) you )(?:(?:don'?t|do not|never|stop) (?:\w+ ){0,2}(?:bring|mention|talk|remember)|forget (?:about|what|that|my|the|it)\b)/iu;
// "생일 절대 안 잊어", "잊어 버리지 마" and "엄마한테 말하지 마" are not requests to forget
const NOT = /잊어 ?(?:줘|주|버려)[^\n]{0,6}(?:말|지 ?마)|(?:안|못) ?잊|(?:(?:한테|에게|께|앞에서)(?:는|도|만|선)?|한텐|에겐) [^\n]{0,20}?(?:얘기|이야기|얘긴|말)[^\n]{0,12}?(?:하지|꺼내지) ?(?:마|말)|(?:(?:한테|에게|께|앞에서)(?:는|도|만|선)?|한텐|에겐) ?(?:얘기|이야기|말) ?하지 ?(?:마|말)/u;
const size = (s) => [...s].length;
// Is this line of talk the wording of that request? The same words are saved twice, by memory_remember and by memory_turn, and would name what was put away
//   0 = no, or not sure: an ordinary line
//   1 = the request and nothing else: stays hidden for good
//   2 = the request with other things in the same message: an ordinary line, which the words put away and which comes back when they are taken back
export function wording(ask, words, line, apart) {
  const own = tight(ask), t = tight(line); if (!own || !t || apart >= SAME) return 0; if (t === own) return 1;
  if (size(own) >= 4 && t.includes(own)) return size(t) <= size(own) + 6 ? 1 : 2;
  if (apart > 60 || !ASKS.test(line) || NOT.test(line)) return 0; if (!hits(line, words) && !(size(t) >= 4 && own.includes(t))) return 0;
  return size(t) <= 25 && !line.split(/[.!?…\n]+/u).some((s) => size(tight(s)) >= 4 && !ASKS.test(s)) ? 1 : 2;
}
