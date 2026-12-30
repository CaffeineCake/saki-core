// What went wrong, in one sentence for the AI or the program that called. What was said is never part of it
import { Say } from './memory.mjs';
const PLAIN = ['NEWER_SHAPE', 'OLD_SHAPE', 'IN_USE'];
const CANNOT = { EACCES: 'this program is not allowed to write in the memory folder', EPERM: 'this program is not allowed to write in the memory folder', EROFS: 'the memory folder is on a disk that can only be read', ENOSPC: 'the disk is full', ENOENT: 'the memory folder is not there (is the drive connected?)', ENOTDIR: 'the place chosen for the memory folder is a file, not a folder', EEXIST: 'the place chosen for the memory folder is a file, not a folder', EIO: 'the disk could not be read or written' };
export const codeOf = (e) => e?.code ?? e?.name ?? 'error';
export const explain = (e, where = '') => (e instanceof Say || PLAIN.includes(e?.code) || (!e?.code && /^The memory folder/.test(e?.message ?? '')) ? e.message : `Not saved and not read: ${CANNOT[e?.code] ?? 'memory is not available right now'} (${codeOf(e)}).${where}`);
