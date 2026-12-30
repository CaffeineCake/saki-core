// What the caller may set. The core itself knows no names, no places and no time zone
//   tz   'local' = the time zone of this computer, or minutes ahead of UTC
//   name what the AI is called: the tidying steps speak of the AI by this name
//   also names it had before: older memory lines still use them
// People are written as numbers that never change, never as names. A line of talk says who said it (by), a line of memory says whom it is about (about, a list): the two can differ.
// For now there is one person, so it is always ONE; the fields are there so that no file has to be made again when there are more
export const ONE = 'user1', AI = 'ai1';
export const options = { tz: 'local', name: 'Claude', also: [] };
export function configure({ tz, name, also } = {}) {
  if (tz === 'local' || Number.isFinite(tz)) options.tz = tz;
  if (typeof name === 'string' && name.trim()) options.name = name.trim().slice(0, 40);
  if (Array.isArray(also)) options.also = also.filter((x) => typeof x === 'string' && x.trim());
}
