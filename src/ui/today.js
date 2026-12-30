/**
 * today.js: what is coming, and what has happened. Opened from the day at the
 * top. Also the pages that come up by themselves: what is new, once, in a silo
 * from before that, and the one that waits for whoever has put the phone down.
 */
import { TIME } from '../config/balance.js';
import { aRoom } from '../data/rooms.js';
import { GEAR, TREASURES, getTreasure } from '../data/treasures.js';
import { squadName, upper, low } from '../sim/fights.js';
import { nextThings } from '../sim/lives.js';
import { named } from '../sim/people.js';
import { el, openSheet, closeSheets, head, act, emblem, note, faceOf, label, roomThumb } from './kit.js';
import { ui } from './ctx.js';
import { PICS, TIMES } from './words.js';
import { treasureCard } from './otherSilo.js';

const ICONS = { ...PICS, raid: 'siren', grown: 'population', born: 'heart', visitor: 'population', group: 'population', star: 'star', home: 'squad', door: 'levels', well: 'meds', room: 'build', legend: 'crown', came: 'crown', opens: 'build', wish: 'bed', short: 'warning', moved: 'bed', pair: 'heart', died: 'skull', left: 'population', thief: 'lock', gift: 'gift', later: 'talk', fight: 'sword', far: 'sword', gear: 'shield', train: 'population' };
const iconFor = (kind) => emblem(ICONS[kind] || 'info', 32);
/** Somebody who lives here, or did. */
const someone = (s, id) => (id == null ? null : s.people[id] || s.graves.find((g) => g.id === id) || null);

/** What a line is about, as a picture: a place, a face, or the kind of thing it is. */
export function pictureFor(s, { kind, who, build, floor, need, set, treasure }) {
  const p = someone(s, Array.isArray(who) ? who[0] : who), room = floor && kind !== 'door' ? s.silo.rooms[floor] : null;
  if (build) return roomThumb({ type: build }, 'thumb', 60, 45);
  if (need) return emblem(PICS[need], 34);
  if (treasure || set) return emblem((getTreasure(treasure) || GEAR[set]).pic, 34);
  if (p) return faceOf(p, s);
  return room ? roomThumb(room, 'thumb', 60, 45) : iconFor(kind);
}

/** "this evening", "tomorrow morning", "in 3 days": when so many parts of a day are over. True at any speed. */
export function soonText(clock, parts) {
  const at = clock.shift + Math.max(1, Math.ceil(parts)), days = Math.floor(at / TIME.cyclesPerDay), part = TIMES[at % TIME.cyclesPerDay].toLowerCase();
  if (days > 1) return `in ${days} days`;
  return days ? `tomorrow ${part}` : part === 'night' ? 'tonight' : `this ${part}`;
}

const DAYS = 10; // how far back the list goes

export function openToday() {
  return openSheet('today', () => {
    const s = ui.state, soon = nextThings(s).slice(0, 4), days = [...s.diary].reverse().slice(0, DAYS);
    return [
      head(`Day ${s.clock.day}`, `${TIMES[s.clock.shift]}.`),
      soon.length ? [label('Soon'), el('div.soon', soon.map((x) => el(`div.morn-line${x.kind === 'raid' ? '.bad' : ''}`, pictureFor(s, x), el('span', el('b', x.text), el('small', soonText(s.clock, x.parts))))))] : null,
      label('What happened'),
      days.length ? el('div.history', days.map((d) => el('div', el('i', `Day ${d.day}`), el('span', [...d.news].reverse().map((n) => el(`span.did${n.tone === 'bad' ? '.bad' : ''}`, n.text)))))) : note('Nothing yet.'),
    ];
  }, { label: 'Today' });
}

/** A bar as it is at the top of the screen, to point at. */
const sample = (level, share) => el(`span.need.sample.${level}`, el('span.need-bar', el('i', { style: { width: `${share}%` } })));
const newLine = (pic, ...text) => el('div.new-line', el('span.new-pic', pic), el('span', text));
/** Two things there are to win, side by side. */
const prizes = (ids) => el('span.new-both', ids.map((id) => treasureCard(id, 40, 54)));

/**
 * What a silo from before raids is told about them, and only what is true for
 * it: [{id, first, rest, show}], four at most. A young one hears of its Gate, and
 * the rest comes one thing at a time, like anywhere (sim/guide.js).
 */
export function newForRaids(s) {
  const { raids, clock: { day } } = s, squads = Object.values(s.squads), out = [], add = (id, first, rest, show) => out.push({ id, first, rest, show });
  const door = 'Tap level 1 for a better door, and for what stands beside it.', soft = 'They only want scrap, and nobody can die.', days = raids.next - day, at = s.fight?.where === 'door';
  if (!raids.count && !at && !squads.length) { add('gate', raids.next == null ? 'Some day raiders will come.' : `The first raiders come in ${days} days.`, raids.next == null ? door : `${soft} ${door}`); return out; }
  add('gate', 'Raiders can get in now.', `${door} Whatever they wreck can be mended.`);
  if (at) add('raid', 'Some are at the Gate now.', soft);
  else if (raids.next != null) add('raid', `The ${raids.count ? 'next' : 'first'} raiders come in ${days} days.`, squads.length ? soft : `${soft} A Barracks would help.`);
  const had = TREASURES.filter((t) => s.silos[t.silo].taken), places = had.filter((t) => t.kind === 'place');
  if (had.length) add('yours', 'What the silos you took had is yours now.', `${upper(named(had.map((t) => (t.kind === 'place' ? aRoom(t.id) : low(t.name))), 3))}.${places.length ? ' Look in Build.' : ''}`, had.slice(0, 2).map((t) => t.id));
  else if (Object.values(s.silos).some((x) => x.met)) add('others', 'Other silos have things you do not have.', `${squads.length ? 'Squads can bring them home' : 'With a Barracks a squad could bring them home'}, and people come with them.`, ['orchard', 'autoguns']); // and World is there, to look at them
  const ruins = s.trips.filter((t) => t.silo == null).flatMap((t) => t.squads).map((id) => s.squads[id]?.name).filter(Boolean);
  if (ruins.length) add('ruins', 'Nobody goes to the ruins any more.', `${upper(named(ruins.map(squadName), 3))} still come home from there. Squads go to other silos now.`);
  else if (s.stats.trips) add('ruins', 'Nobody goes to the ruins any more.', 'Squads guard the Gate, or go to other silos. You decide what they carry.');
  else if (squads.length) add('squads', 'Squads carry things.', 'A weapon, and armor or a bag. You decide who gets what.');
  return out;
}
const PIC = {
  gate: () => emblem('door_3', 58), raid: () => emblem('siren', 46), yours: prizes, others: prizes, ruins: () => emblem('squad', 54),
  squads: () => el('span.new-both', emblem(GEAR.rifles.pic, 38), emblem(GEAR.armor.pic, 32)),
};

/**
 * What is new, said once to a silo from before it, on one page: with `city`
 * for one in which levels were not chosen yet, and then the raids are only a
 * part of it. `scrap`: what its old things came to.
 */
export function openWhatsNew({ city = false, scrap = 0 }, then) {
  const raids = newForRaids(ui.state).filter((x) => !city || ['gate', 'raid'].includes(x.id)); // the rest comes one thing at a time
  return openSheet('whatsnew', () => [
    head(city ? 'It is a city now' : 'Look at your Gate', scrap > 1 ? `Everybody is still here. Your old things are ${scrap} scrap now.` : 'Everybody is still here.'),
    ...(city ? [
      newLine(roomThumb({ type: 'park' }), el('b', 'Every level is one place, '), 'and you decide what goes on it.'),
      newLine([sample('good', 96), sample('short', 46)], el('b', 'The bars at the top '), 'say if there is enough for everybody today. Up to the line is enough.'),
      newLine(emblem('bed', 48), el('b', 'Homes near a Park are nicer. '), 'Next to a Generator they are noisy. People choose where they live and work.'),
      newLine(emblem('population', 50), el('b', 'People come in groups '), 'and wait at the Gate for two days. They need beds.'),
    ] : []),
    ...raids.map((x) => newLine(PIC[x.id](x.show), el('b', `${x.first} `), x.rest)),
    el('div.sheet-foot', act('Carry on', { id: 'ok', onclick: () => closeSheets(true) })),
  ], { still: true, label: 'What is new', onClose: then }); // however it is shut, the game goes on
}

/** Nobody has touched the glass for a while, so the clock is waiting. */
export function openAway(then) {
  return openSheet('away', () => [
    head('Still there?', 'The clock has stopped. Nothing happens while you are away.'),
    el('div.sheet-foot', act('Go on', { id: 'ok', onclick: () => { closeSheets(true); then(); } })),
  ], { still: true, label: 'Paused' });
}
