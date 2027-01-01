/**
 * squads.js: who guards the Gate, what they carry, and who is coming.
 *
 * Whether it would hold is said here the one way it is said anywhere: a bar, a
 * sentence, and behind Why at most four lines (`tells`). The rules know the
 * numbers; no screen shows them.
 */
import { getRoom, aRoom } from '../data/rooms.js';
import { squads, squadsBy, upper, squadName as called } from '../sim/fights.js';
import { whoText } from '../sim/raids.js';
import { asks, asked, hold, quiet, whatHelps } from '../sim/gate.js';
import { underWay, readyWhen } from '../sim/needs.js';
import { gearOf } from '../sim/gear.js';
import { homeAt, tripAt, whichSquads } from '../sim/outside.js';
import { theSilo } from '../data/silos.js';
import { placesIn, starsAt } from '../sim/reckon.js';
import { most } from '../sim/build.js';
import { hurtPeople, nameOf } from '../sim/people.js';
import { el, openSheet, head, act, faceOf, note, bar, emblem, framed } from './kit.js';
import { threatPicture } from './pictures.js';
import { ui } from './ctx.js';
import { registerPanel } from './nav.js';
import { many, names, people } from './words.js';
import { soonText } from './today.js';
import { openPicker, openPerson } from './people.js';
import { openLevel } from './level.js';
import { openBuild } from './build.js';
import { openSilo, bannerOf } from './otherSilo.js';
import { openNextUp } from './needPages.js';
import { openDoor } from './defences.js';
import { troop, tiles, openGear, openGets, waitingSets } from './gearPage.js';

export { upper, openGear, openGets };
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

/** "tomorrow morning": when somebody walks in, as homeAt() in outside.js says it; and the same for a trip. */
export const homeWhen = (s, at) => soonText(s.clock, at - s.clock.cycle);
export const backWhen = (s, trip) => homeWhen(s, homeAt(s, trip));
/** "this evening" */
export const raidWhen = (s) => (s.raids.coming.day <= s.clock.day ? 'this evening' : 'tomorrow evening');

/** How far they are: on the way, there, or how it went. That stands wherever they are spoken of, until they are home. */
const there = (s, t) => (t.fought ? (!t.won ? `lost ${tripAt(t)}` : t.take ? `took ${theSilo(t.silo)}` : `won ${tripAt(t)}`) : s.fight?.trip === t.id || !t.silo ? tripAt(t) : `on the way to ${theSilo(t.silo)}`);
/** "On the way to Hollis, home tomorrow morning", "Won at Hollis, home this evening" */
export function whereIs(s, q) {
  const trip = q.away && s.trips.find((t) => t.id === q.away);
  if (!trip) return q.who.length ? 'Guarding the Gate' : Object.values(s.people).some((p) => p.hurt && p.last === q.id) ? 'Everybody in it is hurt' : 'Nobody is in it yet';
  return `${upper(there(s, trip))}, home ${backWhen(s, trip)}`;
}
/** The same about a silo, for its own page: "The Bells lost at Hollis. Home tomorrow morning.", or '' while nobody of us is out there. */
export function outThere(s, silo) {
  const t = s.trips.find((x) => x.silo === silo);
  return t ? `${upper(whichSquads(s, t.squads))} ${t.fought ? '' : 'are '}${there(s, t)}. Home ${backWhen(s, t)}.` : '';
}

/** One of them, for beside a sentence. Raiders on their way wear the colour of their silo here too. */
export function foePicture(enemy, size = 72) {
  const raid = ui.state.raids.coming, silo = raid?.enemy === enemy ? raid.from ?? null : null;
  return framed(`foe ${enemy} ${size} ${silo}`, 'foe', () => threatPicture(enemy, { size, silo }));
}

/** How it would go: `h` is what hold() or odds() answered. The same bar and the same words on every screen. */
export const tells = (h, open) => el(`button.tells.${h.tone}`, { type: 'button', onclick: open || (() => openWhy(() => h)) }, bar(h.share, h.tone), el('span', el('b', h.words), el('i', 'Why?')));
/** What speaks for us and what against us, the biggest first. */
export const because = (h) => el('div.because', h.why.map((x) => el(`p.${x.n > 0 ? 'for' : 'against'}`, emblem(x.n > 0 ? 'up' : 'down', 24), el('span', x.text))));
/** `ask` answers again whenever the page is drawn. */
export const openWhy = (ask, name = 'How it would go') => openSheet('sum', () => { const h = ask(); return [head(h.words, name), bar(h.share, h.tone), because(h)]; }, { label: 'Why' });
/** What the bar for the Gate is about, "Raiders from Hollis, this evening" or "With everybody home" while some are outside, stands over it in gate.js's own words. */
export const openHold = () => openWhy(() => hold(ui.state), asked(ui.state));

/** A row about another silo, under its banner. It leads there. */
export const theirs = (silo, text, line, onclick = () => openSilo(silo)) => el('button.theirs', { type: 'button', dataset: { act: 'silo' }, onclick }, bannerOf(silo, 38, 50), el('span', el('b', text), line), emblem('chevron', 22));

registerPanel('squads', () => {
  const s = ui.state, list = squads(s);
  return [
    head('Squads', list.length ? 'They guard the Gate, or go outside for you.' : 'Nobody guards the Gate.'),
    s.raids.coming ? coming(s) : list.length ? el('div.raid.quiet', toGate(asks(s), quiet(s)), tells(hold(s), openHold)) : null,
    ...waitingSets(s),
    ...(list.length ? list.map((q) => card(s, q)) : noSquad(s)),
  ];
}, { label: 'Squads' });

/** What is said about the Gate elsewhere leads there. */
const toGate = (name, line) => el('button.raid-go', { type: 'button', dataset: { act: 'door' }, onclick: () => openDoor() }, el('span', el('b', name), line), emblem('chevron', 20));

/** Who is on the way, and how you would stand if they were here now. */
export function coming(s) {
  const raid = s.raids.coming;
  return el('div.raid', { role: 'status' },
    foePicture(raid.enemy), toGate(whoText(raid), `At the Gate ${raidWhen(s)}.`),
    tells(hold(s), openHold),
    squadsBy(s, raid.day).length ? null : el('p.raid-none', squads(s).length ? 'No squad is at home to stop them.' : 'You have no squad to stop them.'));
}

/** One squad: everybody in it as they stand there now, what it is called, and what they carry. */
function card(s, q) {
  const gaps = q.away ? 0 : placesIn(q.room) - q.who.length, hurt = hurtPeople(s).filter((p) => p.last === q.id), up = Math.max(...hurt.map((p) => Math.ceil(p.hurt)));
  return el(`section.squad${q.away ? '.away' : ''}`,
    el('button.squad-line', { type: 'button', dataset: { act: 'line' }, 'aria-label': `${upper(squadName(q))}, floor ${q.room.floor}`, onclick: () => openLevel(q.room.floor) },
      q.who.length ? troop(s, q.who, { gun: q.gun, wear: gearOf(s, q.id).shown, h: 84 }) : null, el('b', upper(squadName(q))), el('span', q.away || !q.who.length ? `${whereIs(s, q)}.` : people(q.who.length))),
    gaps ? el('button.squad-gap', { type: 'button', dataset: { act: 'join' }, onclick: () => openPicker(q.id) }, emblem('plus', 20), gaps === 1 ? '1 free place' : `${gaps} free places`) : null,
    hurt.length ? note(`${names(hurt.map((p) => p.firstName))} ${hurt.length === 1 ? 'is' : 'are'} hurt, and up again ${up === 1 ? 'tomorrow' : `in ${many(up, 'day')}`}.`, 'close') : null,
    q.who.length ? tiles(s, q) : null);
}

/** What to say when there is no squad at all. */
export const noSquad = (s) => pointAt(s, 'barracks');
export const NOT_TODAY = 'Not in time for these, but for the ones after.';
/** They come today, and a Barracks built now would not stop them. */
const tooLate = (s) => s.raids.coming?.day === s.clock.day && !whatHelps(s).some((x) => x.act.kind === 'barracks' && !x.late);
/** What is missing is a kind of place: where it is, when it will be ready, a way to build it, or when it opens. */
export function pointAt(s, type) {
  const at = Object.values(s.silo.rooms).find((r) => r.type === type), def = getRoom(type), what = def.many ? def.name : aRoom(type), have = most(s), show = (n) => act(`Go to floor ${n}`, { id: 'show', onclick: () => openLevel(n) }), soon = at?.staff.length ? null : underWay(s, type)[0];
  if (soon) return [note(`${upper(aRoom(type))} will be ready ${readyWhen(s, soon)}.`), show(soon.floor)];
  if (at) return [note(`The ${def.name} on floor ${at.floor} ${at.staff.length ? 'will be ready soon' : 'has nobody in it yet'}.`), show(at.floor)];
  if (have < def.at) return [note(`You need ${what}. You can build ${def.many ? 'them' : 'one'} at ${def.at} people, and the most you have had is ${have}.`), act('What comes next', { id: 'show', kind: 'plain', onclick: openNextUp })];
  return [note(`You need ${what}.`), act(`Build ${what}`, { id: 'show', onclick: () => openBuild({ type }) }), type === 'barracks' && tooLate(s) ? note(NOT_TODAY, 'close') : null];
}
