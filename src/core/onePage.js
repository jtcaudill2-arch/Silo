/**
 * onePage.js: a silo is played in one page at a time. A link tapped again on a
 * phone opens the game in a second tab, and the first, gone back to days later,
 * would write its old silo over the new one. So whichever page was entered last
 * has the silo, and any other stops, and writes nothing more.
 */
const KEY = 'deepwater:page';
const me = `${Date.now()}-${performance.now()}`;
let sure = false; // with no storage to leave a name in, nobody can be told anything

/** This page has the silo from now on. `lost` is called once if another page takes it. */
export function takeSilo(lost) {
  try {
    localStorage.setItem(KEY, me);
    sure = true;
  } catch { return; }
  const look = () => {
    if (haveSilo()) return;
    window.removeEventListener('storage', look);
    document.removeEventListener('visibilitychange', look);
    lost();
  };
  window.addEventListener('storage', look);
  document.addEventListener('visibilitychange', look); // a page that was asleep hears nothing until it wakes
}

/** Has nobody else taken it since? */
export function haveSilo() {
  try {
    return !sure || [me, null].includes(localStorage.getItem(KEY));
  } catch { return true; }
}
