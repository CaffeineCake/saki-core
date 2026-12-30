// Loaded before the program (--import): every write into the memory folder is refused, as on a folder without write access
import fs from 'node:fs'; import { syncBuiltinESMExports } from 'node:module';
const open = fs.openSync, no = () => { throw Object.assign(new Error('EPERM'), { code: 'EPERM' }); };
fs.openSync = (f, flags = 'r', ...a) => (String(f).startsWith(process.env.SAKI_CORE_FOLDER) && flags !== 'r' ? no() : open(f, flags, ...a)); syncBuiltinESMExports();
