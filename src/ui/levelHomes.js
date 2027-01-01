/**
 * levelHomes.js: the page of a floor people live on. How big it has grown and
 * why, as a row of little lamps, what would light the next one, and the families.
 */
import { BAL } from '../config/balance.js';
import { getRoom, aRoom, theRoom } from '../data/rooms.js';
import { reckon } from '../sim/reckon.js';
import { swapsFor } from '../sim/build.js';
import { households, homesAt, homesLine } from '../sim/homes.js';
import { nicer } from '../sim/places.js';
import { soonText } from './today.js';
import { act, bar, el, emblem, label, note, way } from './kit.js';
import { ui } from './ctx.js';
import { openLevel } from './level.js';
import { openBuild, buildNow } from './build.js';
import { raiseNow, openSwap, swapNow } from './levelActs.js';
import { openPerson } from './people.js';
import { many } from './words.js';
import { plates } from './families.js';
import { plate } from './strip.js';

const FEW = 9; // people, before "Show all 24"

export function homesPage(s, sheet, room, opts) {
  const who = reckon(s).living.get(room.id) || [], h = homesAt(s, room.floor);
  return [
    el('div.does', el('b', `${h.beds} beds${!who.length ? '. Nobody lives here yet' : who.length > h.beds ? ` for ${who.length} people` : who.length === h.beds ? ', and all of them are taken' : `, and ${h.beds - who.length} of them free`}.`), el('span', homesLine(s, room.floor))),
    lamps(h),
    h.growing ? el('div.going', el('p', el('b', 'They are growing.'), ` ${h.more} more beds ${soonText(s.clock, h.growing)}.`), bar(1 - (h.growing - s.clock.tickOfCycle / BAL.time.TICKS_PER_CYCLE) / BAL.homes.scaffold)) : h.then > h.level || reckon(s).dark.has(room.id) ? null : ways(s, room.floor),
    who.length ? families(s, sheet, who, opts) : null,
  ];
}

/** One for each nice place that reaches them, and the dark ones they could still have. A noisy neighbor takes one away. */
function lamps({ lamps: lit, noise }) {
  const dark = Math.max(0, BAL.silo.ranks - 1 + !!noise - lit.length), one = (cls, pic, name, room) => el(`button.lamp${cls}`, { type: 'button', dataset: { act: 'lamp', floor: String(room.floor) }, onclick: () => openLevel(room.floor) }, el('i', emblem(pic, 28)), name);
  return el('div.lamps', lit.map((x) => one('.on', `room_${x.type}`, getRoom(x.type).name, x)), Array.from({ length: dark }, () => el('span.lamp', el('i'))), noise ? one('.noise', 'sound', 'Noise', noise) : null);
}

/** What one that is shut needs, and its picture: the way to it. */
const SHUT = { dark: ['no_power', 'More light for'], wrecked: ['worn', 'Mend'], hands: ['no_crew', 'More people for'] };

/** What would light the next one: the easiest first, and each of them done with one press, or a way to the floor that is only shut. */
function ways(s, n) {
  const list = nicer(s, n).slice(0, 2), { noise, level, missing, coming } = homesAt(s, n), shut = list.filter((x) => x.how === 'open'), acts = list.filter((x) => x.how !== 'open');
  if (level >= BAL.silo.ranks) return null;
  if (!list.length) return coming.length ? null : [note(noise ? `Without ${theRoom(noise)} next door they would be a level bigger.` : missing.length ? `${missing.slice(0, 2).map(aRoom).join(' or ').replace(/^./, (c) => c.toUpperCase())} would light the next lamp, but no floor near enough is free. You can turn one near them into something else: tap it, and then More.` : 'With more people here there will be more nice places to build.'), swapsFor(s, n)[0]?.beds > 0 ? act('Swap places', { id: 'swap-ways', kind: 'plain', sub: 'With a floor where it is nicer.', onclick: () => openSwap(n) }) : null];
  const words = ({ how, type, floor, a }) => {
    if (how === 'build') return `${a.opens ? `Open floor ${floor} and build` : 'Build'} ${aRoom(type)}${a.opens ? '' : ` on floor ${floor}`}`;
    const x = s.silo.rooms[floor];
    return how === 'swap' ? `Swap ${theRoom(x)} nearer` : [plate(floor), x.rank + 1 < BAL.silo.ranks ? ` Make the ${getRoom(type).name} level ${x.rank + 1}` : ` Make it a Grand ${getRoom(type).name}`];
  };
  return el('div.ways', label('This would light the next lamp'), shut.map(({ type, floor, why }) => way(SHUT[why][0], `${SHUT[why][1]} ${theRoom(s.silo.rooms[floor])} on floor ${floor}.`, () => openLevel(floor), `open-${type}`)), acts.map((x, i) => act(words(x), {
    id: `${x.how}-${x.type}`, kind: i ? 'plain' : 'main', cost: x.a.cost, coils: x.a.coils, educated: x.a.educated, sub: x.a.warn || (x.how === 'swap' ? `Floors ${Math.min(x.floor, x.with)} and ${Math.max(x.floor, x.with)} change places.` : null), off: x.a.ok ? '' : x.a.why,
    onclick: () => { if (x.how === 'build') buildNow(x.floor, x.type); else if (x.how === 'swap') swapNow(x.floor, x.with); else if (raiseNow(x.floor)) ui.renderer.focusFloor(x.floor, false, BAL.feel.levelAt); },
  })), !acts.length ? null : el('button.link', { type: 'button', dataset: { act: 'elsewhere' }, onclick: () => openBuild({ helps: acts.map((x) => x.type), need: 'homes' }) }, 'Something else'));
}

function families(s, sheet, who, opts) {
  const here = new Set(who.map((p) => p.id)), list = households(s).map((h) => h.filter((p) => here.has(p.id))).filter((h) => h.length), all = opts.all || who.length <= FEW + 3;
  return el('section.at-home', label('Who lives here'), plates(s, list, { few: all ? Infinity : FEW, open: (p) => openPerson(p.id) }),
    all ? null : el('button.more', { type: 'button', dataset: { act: 'all' }, onclick: () => { opts.all = true; sheet.refresh(); } }, `Show all ${many(who.length, 'person', 'people')}`));
}
