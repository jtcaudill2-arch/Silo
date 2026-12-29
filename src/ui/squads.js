/**
 * squads.js: who guards the Gate, how strong they are, and who is coming.
 * Nothing is decided here about a raid: the plan is chosen when they arrive.
 */
import { BAL } from '../config/balance.js';
import { theSilo } from '../data/silos.js';
import { getRoom, aRoom } from '../data/rooms.js';
import { squads, squadsHome, doorStrength, guns, upper, squadName as called } from '../sim/fights.js';
import { nextRaid } from '../sim/raids.js';
import { tripAt } from '../sim/outside.js';
import { placesIn, starsAt } from '../sim/reckon.js';
import { most } from '../sim/build.js';
import { hurtPeople, nameOf } from '../sim/people.js';
import { threatKind } from '../render/battleScene.js';
import { drawFigure } from '../render/person.js';
import { CREATURES } from '../render/creatures.js';
import { lookOf } from '../render/look.js';
import { el, openSheet, head, act, faceOf, note, sum, emblem, framed } from './kit.js';
import { canvas, threatPicture } from './pictures.js';
import { ui } from './ctx.js';
import { registerPanel } from './nav.js';
import { many, names } from './words.js';
import { soonText } from './today.js';
import { openPicker, openPerson } from './people.js';
import { openLevel } from './level.js';
import { openBuild } from './build.js';
import { openNextUp } from './needPages.js';

const GUNS = ['gear_pipe_gun', 'gear_service_rifle', 'gear_mag_rifle', 'gear_slag_autogun'];

export { upper };
export const squadName = (q) => called(q.name);

/**
 * Somebody at their work: a face, a name, and the stars they bring to a room of
 * this kind. An empty star is somebody who is good at another thing.
 */
export function worker(p, s, type, { small = false } = {}) {
  const n = starsAt(p, type);
  return el(`button.worker${n ? '' : '.other'}${p.legend ? '.famous' : ''}${p.out ? '.out' : ''}${small ? '.small' : ''}`, { type: 'button', 'aria-label': `${nameOf(p)}, ${n ? many(n, 'star') : 'not good at this'}`, onclick: () => openPerson(p.id) },
    faceOf(p, s), el(p.firstName.length > 6 ? 'b.long' : 'b', p.firstName), el('span.star-n', el('i'), n ? String(n) : null));
}
/** A place with nobody in it. */
export const emptyPlace = (room) => el('button.worker.empty', { type: 'button', 'aria-label': 'Put somebody here', onclick: () => openPicker(room) }, el('span.gap', '+'));
/** Everybody who works in a room, and a "+" for each empty place. */
export const crewRow = (who, s, room, gaps) => el('div.workers', who.map((p) => worker(p, s, room.type)), Array.from({ length: Math.max(0, gaps) }, () => emptyPlace(room.id)));

/** When a trip that is back on day `back` walks in, in words: "tomorrow morning". */
export const backWhen = (s, back) => soonText(s.clock, (back - 1) * BAL.time.CYCLES_PER_DAY - s.clock.cycle);
/** "this evening" */
export const raidWhen = (s) => (s.raids.coming.day <= s.clock.day ? 'this evening' : 'tomorrow evening');

/** "In the Waste, home tomorrow morning" */
export function whereIs(s, q) {
  const trip = q.away && s.trips.find((t) => t.id === q.away);
  if (!trip) return q.who.length ? 'Guarding the Gate' : 'Nobody is in it yet';
  return `${upper(tripAt(trip))}, home ${backWhen(s, trip.back)}`;
}

/** One of them, for beside a sentence: a creature whole, a person from the belt up. */
export const foePicture = (enemy, size = 72) => framed(`foe ${enemy} ${size}`, 'foe', () => {
  const kind = threatKind(enemy);
  if (CREATURES[kind]) return threatPicture(kind, { size });
  return canvas(size, size, '', (ctx) => {
    ctx.translate(size / 2, size * 1.62);
    drawFigure(ctx, { look: lookOf({ portraitSeed: 7919, age: 34, gender: 'm' }), role: kind, action: 'idle', t: 1, seed: 1, size: size * 1.36 });
  });
});

registerPanel('squads', () => {
  const s = ui.state, list = squads(s), us = doorStrength(s);
  return [
    head('Squads', list.length ? 'They guard the Gate, or go outside for you.' : 'Nobody guards the Gate.'),
    s.raids.coming ? coming(s) : list.length ? quiet(s, us) : null,
    ...(list.length ? list.map((q) => card(s, q)) : noSquad(s)),
  ];
}, { label: 'Squads' });

/** Nobody is on the way. How strong you are at the Gate, beside whoever comes next. */
function quiet(s, us) {
  const mine = Math.round(us.strength), them = Math.round(nextRaid(s));
  return el('div.raid.quiet', el('p', el('b', mine >= them ? 'You are ready for the next raid' : 'The next raid is stronger than you'), mine >= them ? 'Nobody is on the way.' : 'Nobody is on the way yet. More Barracks, or better ones, would help.'),
    versus(mine, them, 'Them, about'), mine >= them ? null : act('Build a Barracks', { id: 'more', kind: 'plain', onclick: () => openBuild({ type: 'barracks' }) }));
}
const toneOf = (us, them) => (us >= them ? '.good' : us * 1.5 >= them ? '.close' : '.bad');
const versus = (us, them, name) => el('div.versus', el('button', { type: 'button', onclick: openDoorSum }, el(`b${toneOf(us, them)}`, String(us)), 'You, at the Gate'), el('span', el('b', String(them)), name));

/** Who is on the way, and how you would stand if they were here now. */
export function coming(s) {
  const raid = s.raids.coming, us = Math.round(doorStrength(s).strength);
  return el('div.raid', { role: 'status' },
    foePicture(raid.enemy),
    el('p', el('b', `${raid.count} raiders from ${theSilo(raid.from)}`), `At the Gate ${raidWhen(s)}.`),
    versus(us, raid.strength, 'Them'),
    squadsHome(s).length ? null : el('p.raid-none', squads(s).length ? 'No squad is at home to stop them.' : 'You have no squad to stop them.'));
}

function card(s, q) {
  const gaps = q.away ? 0 : placesIn(q.room) - q.who.length, hurt = hurtPeople(s).filter((p) => p.last === q.id);
  return el('section.squad',
    el('div.squad-top',
      el('div', el('h3', upper(squadName(q))), el('p', `${whereIs(s, q)}.`)),
      q.who.length ? el('button.figure', { type: 'button', onclick: () => openStrength(q.id) }, el('b', `Strength ${Math.round(q.strength)}`), el('span', 'Why?')) : null),
    q.who.length || gaps ? crewRow(q.who.map((id) => s.people[id]), s, q.room, gaps) : null,
    hurt.length ? note(`${names(hurt.map((p) => p.firstName))} ${hurt.length === 1 ? 'is' : 'are'} hurt, and will be back in ${many(Math.max(...hurt.map((p) => Math.ceil(p.hurt))), 'day')}.`, 'close') : null,
    q.who.length ? el('p.squad-guns', emblem(GUNS[guns(q.room).level], 34), el('span', `${guns(q.room).name}.`)) : act('Choose who joins', { id: 'join', onclick: () => openPicker(q.id) }));
}

/** A squad's strength as a sum anybody can check. */
export function openStrength(id) {
  return openSheet('sum', () => {
    const q = squads(ui.state).find((x) => x.id === id);
    if (!q) return [head('That squad is gone')];
    return [head(upper(squadName(q)), 'How strong they are together.'), sum(q.parts, q.strength), each()];
  }, { label: 'Why' });
}
/** And that of everybody who would meet raiders. */
export function openDoorSum() {
  return openSheet('sum', () => {
    const s = ui.state, us = doorStrength(s), out = squads(s).filter((q) => q.away);
    return [head('At the Gate', 'Everybody who would meet raiders now.'), sum(us.parts, us.strength), each(), out.length ? note(`${upper(names(out.map(squadName)))} ${out.length > 1 || /s$/.test(out[0].name) ? 'are' : 'is'} outside, and not counted.`, 'close') : null];
  }, { label: 'Why' });
}
const each = () => note(`Each person counts ${BAL.fight.person}, and ${BAL.fight.star} more for every star in a fight.`);

/** What to say when there is no squad at all. */
export const noSquad = (s) => pointAt(s, 'barracks');
/** What is missing is a kind of place: where it is, a way to build it, or when it opens. */
export function pointAt(s, type) {
  const at = Object.values(s.silo.rooms).find((r) => r.type === type), def = getRoom(type), what = def.many ? def.name : aRoom(type), have = most(s);
  if (at) return [note(`The ${def.name} on level ${at.floor} ${at.staff.length ? 'will be ready soon' : 'has nobody in it yet'}.`), act(`Go to level ${at.floor}`, { id: 'show', onclick: () => openLevel(at.floor) })];
  if (have < def.at) return [note(`You need ${what}. You can build ${def.many ? 'them' : 'one'} at ${def.at} people, and the most you have had is ${have}.`), act('What comes next', { id: 'show', kind: 'plain', onclick: openNextUp })];
  return [note(`You need ${what}.`), act(`Build ${what}`, { id: 'show', onclick: () => openBuild({ type }) })];
}
