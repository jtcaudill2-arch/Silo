/**
 * harness.mjs: what every suite shares. `ok` says what held and what did not,
 * and `finish` gives the exit code that test/all.mjs reads.
 */
let failed = 0, passed = 0;

export function ok(cond, name, got = '') {
  if (cond) passed++; else failed++;
  console.log(`${cond ? 'ok  ' : 'FAIL'} ${name}${cond || got === '' ? '' : `\n       ${got}`}`);
  return !!cond;
}

/** Nothing on the list is as it should be; anything on it is printed, the first few and how many more. */
export const none = (list, name, most = 6) => ok(!list.length, name, `${list.slice(0, most).join('\n       ')}${list.length > most ? `\n       and ${list.length - most} more` : ''}`);

export function finish() {
  console.log(failed ? `\n${failed} of ${failed + passed} failed.` : `\nAll ${passed} hold.`);
  process.exit(failed ? 1 : 0);
}

/** Run as a program, not imported by another suite. */
export const isMain = (url) => url === new URL(process.argv[1] || '', 'file:').href;
