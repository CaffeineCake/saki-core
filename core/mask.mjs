// Keys, passwords, card, phone and account numbers. The one set of rules: whoever saves a line uses it before writing
// The edges are ASCII letters and digits only, so a number with a particle right after it (…-0000이야) is found too
// next = right after "비밀번호를", "비번을", "password is": only a word with both letters and digits in it. Times, dates and plain numbers stay. Cases: test/mask-cases.json
// A resident number or an account number without dashes cannot be told from a parcel, bar code or order number, and what is masked cannot be brought back, so those stay. A 15-digit card only if its check digit is right, an area code only with a dash or in brackets
const AREA = '0(?:2|3[1-3]|4[1-4]|5[1-5]|6[1-4])', checkDigit = (s) => [...s.replace(/\D/g, '')].reverse().reduce((n, d, i) => n + (i % 2 ? (d * 2 > 9 ? d * 2 - 9 : d * 2) : Number(d)), 0) % 10 === 0;
const RULES = [
    ['key', /\b(?:sk-[A-Za-z0-9_\-]{16,}|sk-ant-[A-Za-z0-9_\-]{10,}|gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|AKIA[0-9A-Z]{16}|AIza[0-9A-Za-z_\-]{30,}|xox[bpas]-[A-Za-z0-9\-]{10,}|eyJ[A-Za-z0-9_\-]{10,}\.[A-Za-z0-9_\-]{10,}\.[A-Za-z0-9_\-]{5,})/g],
    ['labeled', /((?:비번|비밀번호|패스워드|password|passwd|pw|토큰|token|api[_ ]?key|secret|시크릿|키값)\s*[:=은는]\s*)([A-Za-z0-9_\-+/=!@#$%^&*]{8,})/gi],
    ['said', /((?:비번|비밀번호|암호|패스워드|password|passwd|토큰|token|api[_ ]?key|secret)(?:은|는|이|가|:|=)?(?:\s*[:=])?\s*)(?=\S*\d)\S{4,}/giu],
    ['next', /((?:비번을|(?:비밀번호|암호|패스워드)를)\s*["'“‘「(]?|(?<![A-Za-z])password\s+is\s+["'“‘(]?)(?!(?:\d{1,2}(?:[:.]\d{2})?(?:am|pm)|\d+(?:st|nd|rd|th))(?![A-Za-z0-9])|https?:\/\/|\d{4}-\d\d-\d\dT\d)(?=[A-Za-z0-9!@#$%^&*_+=.\/?~:\-]*[A-Za-z])(?=[A-Za-z0-9!@#$%^&*_+=.\/?~:\-]*\d)[A-Za-z0-9!@#$%^&*_+=.\/?~:\-]{3,}[A-Za-z0-9!@#$%^&*_+=~\-]/giu],
    ['ssh', /ssh-(?:rsa|ed25519|ecdsa[\w-]*)\s+[A-Za-z0-9+/=]{40,}/g],
    ['bearer', /Bearer\s+[A-Za-z0-9._~+/=\-]{16,}/g],
    ['urlpw', /(?<=:\/\/)[^/\s:@]+:[^/\s@]+(?=@)/g],
    ['hex32', /(?<![0-9A-Fa-f])(?:[0-9a-fA-F]{32,39}|[0-9a-fA-F]{41,})(?![0-9A-Fa-f])/g],
    ['card15', /\b3[47]\d{2}[- ]?\d{6}[- ]?\d{5}\b/g, checkDigit],
    ['card', /\b\d{4}[- ]?\d{4}[- ]?\d{4}[- ]?\d{4}\b/g],
    ['rrn', /\b\d{6}-[1-8]\d{6}\b/g],
    ['phone82', /(?<![A-Za-z0-9_])\+82[- .]?(?:\(0\)|0)?[- .]?1[016789][- .]?\d{3,4}[- .]?\d{4}\b/g],
    ['phone', /(?<![A-Za-z0-9_])01[016789][- .]?\d{3,4}[- .]?\d{4}\b/g],
    ['area', new RegExp(`(?<![A-Za-z0-9_-])(?:\\(${AREA}\\) ?|${AREA}-)\\d{3,4}-\\d{4}(?![A-Za-z0-9_-])`, 'g')],
    ['account', /(?<![\d-])\d{2,6}-\d{2,6}-\d{6,8}(?![\d-])/g],
    ['longtok', /(?<![A-Za-z0-9/_\-.])(?!cmsg_|term_|claude|session_|cse_|trig_|file_|user_|toolu_)(?![0-9a-f]{40}\b)(?=[A-Za-z0-9_\-]*\d)(?=[A-Za-z0-9_\-]*[A-Za-z])[A-Za-z0-9_\-]{32,}(?![A-Za-z0-9/_\-.])/g],
];
export function mask(text) {
    let t = String(text);
    let n = 0;
    for (const [name, rx, sure] of RULES) {
        t = t.replace(rx, (...m) => { if (sure && !sure(m[0])) return m[0]; n += 1; return ['labeled', 'said', 'next'].includes(name) ? `${m[1]}[hidden]` : '[hidden]'; });
    }
    return { text: t, n };
}
