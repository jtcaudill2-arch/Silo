/**
 * squads.js: who guards the door, how strong they are, and who is coming.
 * Nothing is decided here about a raid: the plan is chosen when they arrive.
 */
import { BAL } from '../config/balance.js';
import { getSilo } from '../data/silos.js';
import { getRoom } from '../data/rooms.js';
import { PLACES } from '../data/enemies.js';
import { squads, squadsHome, doorStrength, guns, upper, squadName as called } from '../sim/fights.js';
import { placesIn, starsAt } from '../sim/reckon.js';
import { emptyPlaces, fixesFor, roomsOf } from '../sim/fixes.js';
import { hurtPeople, nameOf } from '../sim/people.js';
import { threatKind } from '../render/battleScene.js';
import { drawFigure } from '../render/person.js';
import { CREATURES } from '../render/creatures.js';
import { lookOf } from '../render/look.js';
import { el, openSheet, head, act, faceOf, note, sum, emblem, framed } from './kit.js';
import { canvas, threatPicture } from './pictures.js';
import { ui } from './ctx.js';
import { registerPanel, openPanel, BUTTONS } from './nav.js';
import { many, names } from './words.js';
import { soonText } from './today.js';
import { openPicker, openPerson } from './people.js';
import { openRoom } from './roomSheet.js';
import { openLevel } from './levelSheet.js';

const GUNS = ['gear_pipe_gun', 'gear_service_rifle', 'gear_mag_rifle', 'gear_slag_autogun'];

export { upper };
export const squadName = (q) => called(q.name);

/**
 * Somebody at their work: a face, a name, and the stars they bring to a room of
 * this kind. An empty star is somebody who is good at another thing.
 */
export function worker(p, s, type, { small = false } = {}) {
  const n = starsAt(p, type);
  return el(`button.worker${n ? '' : '.other'}${p.legend ? '.legend' : ''}${p.out ? '.out' : ''}${small ? '.small' : ''}`, { type: 'button', 'aria-label': `${nameOf(p)}, ${n ? many(n, 'star') : 'not good at this'}`, onclick: () => openPerson(p.id) },
    faceOf(p, s), el('b', p.firstName), el('span.star-n', el('i'), n ? String(n) : null));
}
/** A place with nobody in it. */
export const emptyPlace = (room) => el('button.worker.empty', { type: 'button', 'aria-label': 'Put somebody here', onclick: () => openPicker(room) }, el('span.gap', '+'));
/** Everybody who works in a room, and a "+" for each empty place. */
export const crewRow = (who, s, room, gaps) => el('div.workers', who.map((p) => worker(p, s, room.type)), Array.from({ length: Math.max(0, gaps) }, () => emptyPlace(room.id)));

/** When a trip that is back on day `back` walks in, in words: "in 3 minutes". */
export const backWhen = (s, back) => soonText(s.clock, (back - 1) * BAL.time.CYCLES_PER_DAY - s.clock.cycle);
/** "this evening" */
export const raidWhen = (s) => (s.raids.coming.day <= s.clock.day ? 'this evening' : 'tomorrow evening');

/** "In the Waste, home in 6 minutes" */
export function whereIs(s, q) {
  const trip = q.away && s.trips.find((t) => t.id === q.away);
  if (!trip) return q.who.length ? 'Guarding the door' : 'Nobody is in it yet';
  const at = trip.place ? `In the ${PLACES[trip.place].name.replace(/^The /, '').replace(/^Near/, 'near')}` : `At ${getSilo(trip.silo).name}`;
  return `${at}, home ${backWhen(s, trip.back)}`;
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
    head('Squads', list.length ? 'They guard the door, or go outside for you.' : 'Nobody guards the door.'),
    s.raids.coming ? coming(s) : us.strength ? el('button.at-door', { type: 'button', onclick: openDoorSum }, emblem('shield', 34), el('span', 'At the door'), el('b', String(Math.round(us.strength))), el('u', 'Why?')) : null,
    ...(list.length ? list.map((q) => card(s, q)) : noSquad(s)),
  ];
}, { label: 'Squads' });

/** Who is on the way, and how you would stand if they were here now. */
export function coming(s) {
  const raid = s.raids.coming, us = Math.round(doorStrength(s).strength), tone = us >= raid.strength ? '.good' : us * 1.5 >= raid.strength ? '.close' : '.bad';
  return el('div.raid', { role: 'status' },
    foePicture(raid.enemy),
    el('p', el('b', `${raid.count} raiders from ${getSilo(raid.from).name}`), `At the door ${raidWhen(s)}.`),
    el('div.versus', el('button', { type: 'button', onclick: openDoorSum }, el(`b${tone}`, String(us)), 'You, at the door'), el('span', el('b', String(raid.strength)), 'Them')),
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
    q.who.length ? el('p.squad-guns', emblem(GUNS[guns(s, q.armed).level], 34), el('span', `${guns(s, q.armed).name}. ${armoury(s, q)}`)) : act('Choose who joins', { id: 'join', onclick: () => openPicker(q.id) }));
}

/** What would give them better guns. */
function armoury(s, q) {
  if (q.armed || !s.met.armory) return '';
  const better = guns(s, true).name.toLowerCase(), lit = roomsOf(s, 'armory').some((r) => r.lit);
  return `${!lit ? 'An Armory' : emptyPlaces(s, 'armory').length ? 'One more person in the Armory' : 'Another Armory'} would give them ${better}.`;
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
    return [head('At the door', 'Everybody who would meet raiders now.'), sum(us.parts, us.strength), each(), out.length ? note(`${upper(names(out.map(squadName)))} ${out.length > 1 || /s$/.test(out[0].name) ? 'are' : 'is'} outside, and not counted.`, 'close') : null];
  }, { label: 'Why' });
}
const each = () => note(`Each person counts ${BAL.fight.person}, and ${BAL.fight.star} more for every star in a fight.`);

/** What to say when there is no squad at all. */
export function noSquad(s) {
  const p = pointAt(s, 'barracks');
  return [note(`A Barracks makes a squad. ${p.why}`), p.button];
}

/** Open the place a need points at: {room}, {door}, {floor} or {button}. The way back is one arrow. */
const visit = (to) => (to.room != null ? openRoom(to.room) : to.button ? openPanel(to.button) : openLevel(to.door || to.floor));

/**
 * Where to go for a room of a kind: {why, button}. One that is lit and empty
 * comes first, even when everybody has a job, since somebody can be moved.
 */
export function pointAt(s, type, kind = 'main') {
  const open = emptyPlaces(s, type).find((r) => !r.staff.length), fix = fixesFor(s, type), to = open ? { room: open.id } : fix.targets[0];
  const what = !to ? '' : to.room != null ? `the ${getRoom(s.silo.rooms[to.room].type).name}` : to.button ? BUTTONS.find((b) => b.id === to.button)?.name || '' : `level ${to.door || to.floor}`;
  return { why: open ? `The ${getRoom(type).name} on level ${open.floor} is empty.` : fix.why, button: to ? act(`Go to ${what}`, { id: 'show', kind, onclick: () => visit(to) }) : null };
}
