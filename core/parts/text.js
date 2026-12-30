const PUNCT = /[\s.,!?~…·:;"'“”‘’()[\]{}<>「」『』《》\-_/\\|*^=+`#@&%$]+/u;
export function normalize(text) {
    return text.toLowerCase().split(PUNCT).join('');
}
export function words(text) {
    return text.toLowerCase().split(PUNCT).filter((word) => word.length > 0);
}
const LATIN = /^[a-z0-9']+$/;
export const isLatinWord = (word) => LATIN.test(word) && /[a-z]/.test(word);
export const EN_STOP = new Set([
    'a', 'an', 'the', 'and', 'or', 'but', 'if', 'of', 'to', 'in', 'on', 'at', 'by', 'for', 'with', 'from', 'about', 'into', 'as', 'than', 'then',
    'i', 'me', 'my', 'mine', 'we', 'us', 'our', 'you', 'your', 'he', 'him', 'his', 'she', 'her', 'it', 'its', 'they', 'them', 'their', 'this', 'that', 'these', 'those',
    'is', 'am', 'are', 'was', 'were', 'be', 'been', 'being', 'do', 'does', 'did', 'done', 'have', 'has', 'had', 'will', 'would', 'can', 'could', 'should', 'shall', 'may', 'might', 'must',
    'what', 'which', 'who', 'whom', 'whose', 'when', 'where', 'why', 'how', 'there', 'here', 'not', 'no', 'yes', 'so', 'too', 'very', 'just', 'also', 'any', 'some', 'all',
    'much', 'many', 'remember', 'recall', 'previous', 'previously', 'mentioned', 'said', 'told', 'tell', 'talk', 'talked', 'chat', 'conversation', 'again', 'ago', 'last', 'before',
]);
export function enStem(word) {
    let w = word.replace(/'s$|'$/, '').replace(/'/g, '');
    const n = w.length;
    if (n <= 3)
        return w;
    if (w.endsWith('ies') && n > 4)
        return `${w.slice(0, -3)}y`;
    if (/(ss|us|is)$/.test(w))
        return w;
    if (/(sses|xes|zes|ches|shes)$/.test(w))
        return w.slice(0, -2);
    if (w.endsWith('s'))
        return w.slice(0, -1);
    const undouble = (rest) => (rest.length > 3 && /([bdfgklmnprtz])\1$/.test(rest) ? rest.slice(0, -1) : rest);
    if (w.endsWith('ing') && n > 5) {
        w = w.slice(0, -3);
        return undouble(w);
    }
    if (w.endsWith('ied') && n > 4)
        return `${w.slice(0, -3)}y`;
    if (w.endsWith('ed') && n > 4) {
        w = w.slice(0, -2);
        return undouble(w);
    }
    return w;
}
const ENDINGS = [
    '었었어', '았었어', '습니다', '었는데', '았는데', '었어요', '았어요', '는데', '었어', '았어', '였어', '어요', '아요', '을까', '을게', '니까', '으면', '어서', '아서', '지만', '는다', '었다', '았다', '었고', '았고', '면서',
    '던', '는', '은', '을', '다', '기', '고', '까', '자', '지', '요', '어', '아', '게', '며', '면', '서', '네', '냐', '니',
].sort((a, b) => b.length - a.length);
const HANGUL_BASE = 0xac00;
const HANGUL_LAST = 0xd7a3;
const DROP_FINALS = new Set([4, 8, 20]);
export function stem(word) {
    let rest = word;
    const ending = ENDINGS.find((end) => rest.length > end.length && rest.endsWith(end));
    if (ending)
        rest = rest.slice(0, rest.length - ending.length);
    const chars = Array.from(rest);
    const last = chars[chars.length - 1];
    if (last !== undefined && (ending !== undefined || chars.length === 1)) {
        const code = last.codePointAt(0) ?? 0;
        if (code >= HANGUL_BASE && code <= HANGUL_LAST) {
            const final = (code - HANGUL_BASE) % 28;
            if (DROP_FINALS.has(final))
                chars[chars.length - 1] = String.fromCodePoint(code - final);
        }
    }
    if (chars[chars.length - 1] === '해')
        chars[chars.length - 1] = '하';
    const out = chars.join('');
    return out.length > 0 && out !== word ? out : null;
}
export function grams(texts) {
    const out = [];
    for (const text of texts) {
        for (const word of words(text)) {
            if (isLatinWord(word)) {
                if (!EN_STOP.has(word))
                    out.push(enStem(word));
                continue;
            }
            const chars = Array.from(word);
            if (chars.length === 1)
                out.push(word);
            for (const n of [2, 3]) {
                for (let i = 0; i + n <= chars.length; i++)
                    out.push(chars.slice(i, i + n).join(''));
            }
            const root = stem(word);
            if (root)
                out.push(`~${root}`);
        }
    }
    return out;
}
const PARTICLES = ['에서는', '에서도', '으로는', '한테는', '이라고', '라고', '에서', '에게', '한테', '으로', '까지', '부터', '처럼', '보다', '이랑', '이나', '에는', '에도', '은', '는', '이', '가', '을', '를', '에', '도', '만', '의', '와', '과', '랑', '로', '나'].sort((a, b) => b.length - a.length);
export function bare(word) {
    const particle = PARTICLES.find((end) => word.length > end.length + 1 && word.endsWith(end));
    return particle ? word.slice(0, word.length - particle.length) : word;
}
export function wordTokens(texts, stop) {
    const out = [];
    for (const text of texts) {
        for (const word of words(text)) {
            if (isLatinWord(word)) {
                const en = enStem(word);
                if (en.length >= 2 && !EN_STOP.has(word) && !stop.has(en))
                    out.push(en);
                continue;
            }
            const noun = bare(word);
            if (Array.from(noun).length >= 2 && !stop.has(noun))
                out.push(noun);
            const root = stem(word);
            if (root && !stop.has(root))
                out.push(`~${root}`);
        }
    }
    return out;
}
export function nameTokens(texts, stop) {
    const out = [];
    for (const text of texts) {
        for (const word of words(text)) {
            if (isLatinWord(word)) {
                const en = enStem(word);
                if (en.length >= 2 && !EN_STOP.has(word) && !stop.has(en))
                    out.push(en);
                continue;
            }
            const noun = bare(word);
            if (Array.from(noun).length >= 2 && !stop.has(noun) && !noun.endsWith('다'))
                out.push(noun);
        }
    }
    return out;
}
export function gramSet(texts) {
    return new Set(grams(texts));
}
export function sharedCount(a, b) {
    let count = 0;
    for (const token of a)
        if (b.has(token))
            count++;
    return count;
}
export function containment(a, b) {
    return a.size === 0 ? 0 : sharedCount(a, b) / a.size;
}
export function sentences(text) {
    return text
        .split(/(?<=[.!?…~\n])/u)
        .map((sentence) => sentence.trim())
        .filter((sentence) => sentence.length > 0);
}
function trigrams(text) {
    const chars = Array.from(normalize(text));
    const out = new Set();
    for (let i = 0; i + 3 <= chars.length; i++)
        out.add(chars.slice(i, i + 3).join(''));
    return out;
}
export function trigramOverlap(a, b) {
    const ta = trigrams(a);
    const tb = trigrams(b);
    if (ta.size === 0 || tb.size === 0)
        return 0;
    const shared = sharedCount(ta, tb);
    return shared / (ta.size + tb.size - shared);
}
export function trigramContainment(a, b) {
    const ta = trigrams(a);
    return ta.size === 0 ? 0 : sharedCount(ta, trigrams(b)) / ta.size;
}
export function opening(text, n) {
    const parts = words(text);
    return parts.length < n ? null : parts.slice(0, n).join(' ');
}
export function uniqueSorted(items) {
    return Array.from(new Set(items)).sort();
}
export function sameSet(a, b) {
    const sa = uniqueSorted(a);
    const sb = uniqueSorted(b);
    return sa.length === sb.length && sa.every((item, i) => item === sb[i]);
}
export function isSubset(a, b) {
    const set = new Set(b);
    return a.every((item) => set.has(item));
}
export function extractJson(text) {
    const start = text.indexOf('{');
    const end = text.lastIndexOf('}');
    if (start < 0 || end <= start)
        return null;
    try {
        return JSON.parse(text.slice(start, end + 1));
    }
    catch {
        return null;
    }
}
export const EN_LANGUAGE_NOTE = '[LANGUAGE] This conversation is in English. Write every free-text field (story, quote, names, cues, aids, unconfirmed, friendDid, personReaction, piece names) in English, as the user said it. Do not translate into Korean. In English write "the user" for the person and "I" for me. Only fixed keys/axes/roles stay as given.';
export function talkLanguage(texts) {
    let ko = 0;
    let en = 0;
    for (const text of texts)
        for (const ch of text) {
            if (/[가-힣]/.test(ch))
                ko += 1;
            else if (/[A-Za-z]/.test(ch))
                en += 1;
        }
    if (ko + en === 0)
        return null;
    return en >= 4 * ko ? 'en' : ko * 2 >= en ? 'ko' : null;
}
