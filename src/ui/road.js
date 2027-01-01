/**
 * road.js: what the next people bring. A road down the page, from what opened
 * last, past where the silo is now, to the end.
 */
import { BAL } from '../config/balance.js';
import { getRoom, aRoom, CHOICES } from '../data/rooms.js';
import { TREASURES } from '../data/treasures.js';
import { most } from '../sim/build.js';
import { reckon, isFull } from '../sim/reckon.js';
import { nobodyComes } from '../sim/groups.js';
import { bedsLeft } from '../sim/needs.js';
import { openSheet, head, el, emblem, note } from './kit.js';
import { ui } from './ctx.js';
import { many } from './words.js';
import { strip } from './strip.js';

const cap = (t) => t[0].toUpperCase() + t.slice(1), FEW = 4;

/** Everything that growing gives, in order: {at, name, line, type or icon}. */
const all = () => [
  ...CHOICES.filter((t) => getRoom(t).at && !getRoom(t).opens).map((type) => ({ at: getRoom(type).at, name: cap(aRoom(type)), line: getRoom(type).line, type })),
  { at: BAL.people.full - BAL.people.keep, name: 'A full silo', line: `Nobody comes from outside any more. The last ${BAL.people.keep} places are for children.`, icon: 'flag' },
].sort((a, b) => a.at - b.at || !!b.type - !!a.type);

export function openNextUp() {
  let more = false;
  return openSheet('road', (sheet) => {
    const s = ui.state, n = reckon(s).people, top = most(s), list = all(), past = list.filter((x) => x.at <= top), next = list.filter((x) => x.at > top), shown = more ? next : next.slice(0, FEW);
    const stop = (x, cls) => el(`li.stop${cls}`, el('i.stop-at', String(x.at)), el('div', x.type ? strip(x.type) : null, el('p', x.icon ? emblem(x.icon, 26) : null, el('b', x.name)), x.line ? el('span', x.line) : null));
    return [
      head('What comes next', next.length ? `${many(next[0].at - n, 'more person', 'more people')}, and ${!next[0].type ? 'the silo is full' : next[1]?.at === next[0].at ? 'two new things open' : 'something new opens'}.` : 'Everything there is has opened.'),
      el('ol.road-down', past.slice(-1).map((x) => stop(x, '.been')), el('li.stop.here', el('i.stop-at', String(n)), el('div', el('p', el('b', `${n === 1 ? '1 person lives' : `${n} people live`} here`)), el('span', isFull(s) ? `${BAL.people.full} are as many as one silo can look after.` : nobodyComes(s) || bedsLeft(s).line))), shown.map((x, i) => stop(x, i ? '' : '.soonest'))),
      shown.length < next.length ? el('button.more', { type: 'button', dataset: { act: 'all' }, onclick: () => { more = true; sheet.refresh(); } }, 'Show all of it') : null,
      TREASURES.some((x) => x.kind === 'place' && !s.won[x.id]) && Object.values(s.silos).some((x) => x.met) ? note('And some kinds of place only other silos know how to build.') : null,
      next.length ? null : note('What the silo becomes now is up to you.'),
    ];
  }, { label: 'What comes next' });
}
