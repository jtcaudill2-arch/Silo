/**
 * squads.js: who guards the door, how strong they are, and who is coming.
 * Nothing is decided here about a raid: the plan is chosen when they arrive.
 */
import { BAL } from '../config/balance.js';
import { getSilo } from '../data/silos.js';
import { getRoom } from '../data/rooms.js';
import { PLACES } from '../data/enemies.js';
import { squads, squadsHome, strengthOf, guns, upper, squadName as called } from '../sim/fights.js';
import { placesIn } from '../sim/reckon.js';
import { emptyPlaces, fixesFor, roomsOf } from '../sim/fixes.js';
import { hurtPeople } from '../sim/people.js';
import { threatKind } from '../render/battleScene.js';
import { drawFigure } from '../render/person.js';
import { CREATURES } from '../render/creatures.js';
import { lookOf } from '../render/look.js';
import { el, openSheet, head, act, faceOf, note, sum, emblem, framed } from './kit.js';
import { canvas, threatPicture } from './pictures.js';
import { ui } from './ctx.js';
import { registerPanel } from './nav.js';
import { many, names, whenText } from './words.js';
import { openPicker, openPerson } from './people.js';
import { goTo } from './shell.js';

const GUNS = ['gear_pipe_gun', 'gear_service_rifle', 'gear_mag_rifle', 'gear_slag_autogun'];

export { upper };
export const squadName = (q) => called(q.name);

/** The morning a trip is over, in words. */
export const backWhen = (s, back) => whenText(s.clock, (back - 1) * BAL.time.CYCLES_PER_DAY);

/** "In the Waste, home tomorrow morning" */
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
  const s = ui.state, list = squads(s);
  return [
    head('Squads', list.length ? 'They guard the door, or go outside for you.' : 'Nobody guards the door.'),
    s.raids.coming ? coming(s) : null,
    ...(list.length ? list.map((q) => card(s, q)) : noSquad(s)),
  ];
}, { label: 'Squads' });

function coming(s) {
  const raid = s.raids.coming, home = squadsHome(s), us = Math.round(strengthOf(s, home).strength);
  return el('div.raid', { role: 'status' },
    foePicture(raid.enemy),
    el('p', el('b', `${raid.count} raiders from ${getSilo(raid.from).name}`), `At the door ${raid.day <= s.clock.day ? 'this evening' : 'tomorrow evening'}.`),
    el('div.versus', el('span', el('b', String(us)), 'You'), el('span', el('b', String(raid.strength)), 'Them')),
    home.length || !squads(s).length ? null : el('p.raid-none', 'Nobody is at home to stop them.'));
}

function card(s, q) {
  const gaps = q.away ? 0 : Math.max(0, placesIn(q.room) - q.who.length), hurt = hurtPeople(s).filter((p) => p.last === q.id);
  return el('section.squad',
    el('div.squad-top',
      el('div', el('h3', upper(squadName(q))), el('p', `${whereIs(s, q)}.`)),
      q.who.length ? el('button.figure', { type: 'button', onclick: () => openStrength(q.id) }, el('b', `Strength ${Math.round(q.strength)}`), el('span', 'Why?')) : null),
    el('div.crew-faces',
      q.who.map((id) => s.people[id]).map((p) => faceOf(p, s, { cls: p.talent === getRoom('barracks').talent ? '.good' : '', title: `${p.firstName} ${p.lastName}`, onclick: () => openPerson(p.id) })),
      Array.from({ length: gaps }, () => el('button.gap', { type: 'button', 'aria-label': 'Send somebody', onclick: () => openPicker(q.id) }, '+'))),
    hurt.length ? note(`${names(hurt.map((p) => p.firstName))} ${hurt.length === 1 ? 'is' : 'are'} hurt, and will be back in ${many(Math.max(...hurt.map((p) => Math.ceil(p.hurt))), 'day')}.`, 'close') : null,
    q.who.length ? el('p.squad-guns', emblem(GUNS[guns(s, q.armed).level], 34), el('span', `${guns(s, q.armed).name}. ${armoury(s, q)}`)) : act('Choose who joins', { id: 'join', onclick: () => openPicker(q.id) }));
}

/** What would give them better guns. */
function armoury(s, q) {
  if (q.armed) return '';
  const better = guns(s, true).name.toLowerCase(), lit = roomsOf(s, 'armory').some((r) => r.lit);
  return `${!lit ? 'An Armory' : emptyPlaces(s, 'armory').length ? 'One more person in the Armory' : 'Another Armory'} would give them ${better}.`;
}

/** A squad's strength as a sum anybody can check. */
export function openStrength(id) {
  return openSheet('sum', () => {
    const q = squads(ui.state).find((x) => x.id === id);
    if (!q) return [head('That squad is gone')];
    return [head(upper(squadName(q)), 'How strong they are together.'), sum(q.parts, q.strength), note(`Each person counts ${BAL.fight.person}. Somebody good in a fight counts ${BAL.fight.talent} more.`)];
  }, { label: 'Why' });
}

/** What to say when there is no squad at all. */
export function noSquad(s) {
  const p = pointAt(s, 'barracks');
  return [note(`A Barracks makes a squad. ${p.why}`), p.button];
}

/**
 * Where to go for a room of a kind: {why, button}. One that is lit and empty
 * comes first, even when everybody has a job, since somebody can be moved.
 */
export function pointAt(s, type) {
  const open = emptyPlaces(s, type).find((r) => !r.staff.length), fix = fixesFor(s, type), to = open ? { room: open.id } : fix.targets[0];
  const what = to?.room != null ? getRoom(s.silo.rooms[to.room].type).name : 'door';
  return { why: open ? `The ${what} on level ${open.floor} is empty.` : fix.why, button: to ? act(`Show me the ${what}`, { id: 'show', onclick: () => goTo(to) }) : null };
}
