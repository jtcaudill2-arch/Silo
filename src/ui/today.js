/**
 * today.js: what is coming, and what has happened. Opened from the day at the
 * top. Also the page that waits for whoever has put the phone down.
 */
import { TIME } from '../config/balance.js';
import { GEAR, getTreasure } from '../data/treasures.js';
import { nextThings } from '../sim/lives.js';
import { el, openSheet, closeSheets, head, act, emblem, note, faceOf, label, roomThumb } from './kit.js';
import { ui } from './ctx.js';
import { PICS, TIMES } from './words.js';

const ICONS = { ...PICS, raid: 'siren', grown: 'population', born: 'heart', group: 'population', star: 'star', old: 'skull', homes: 'bed', coil: 'coil', home: 'squad', well: 'meds', room: 'build', legend: 'crown', study: 'room_laboratory', short: 'warning', moved: 'bed', pair: 'heart', died: 'skull', left: 'population', thief: 'lock', gift: 'gift', later: 'talk', fight: 'sword', far: 'sword', gear: 'shield', train: 'population' };
const iconFor = (kind) => emblem(ICONS[kind] || 'info', 32);
/** Somebody who lives here, or did. */
const someone = (s, id) => (id == null ? null : s.people[id] || s.graves.find((g) => g.id === id) || null);

/** What a line is about, as a picture: a place, a face, or the kind of thing it is. */
export function pictureFor(s, { kind, who, build, floor, need, set, treasure, to }) {
  const p = someone(s, Array.isArray(who) ? who[0] : who), room = floor ? s.silo.rooms[floor] : null;
  if (build) return roomThumb({ type: build }, 'thumb', 60, 45);
  if (need) return emblem(PICS[need], 34);
  if (kind === 'opens') return emblem({ gate: 'shield', world: 'world' }[to] || 'coil', 34); // something new to do that is no place to build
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

/** Nobody has touched the glass for a while, so the clock is waiting. */
export function openAway(then) {
  return openSheet('away', () => [
    head('Still there?', 'The clock has stopped. Nothing happens while you are away.'),
    el('div.sheet-foot', act('Go on', { id: 'ok', onclick: () => { closeSheets(true); then(); } })),
  ], { still: true, label: 'Paused' });
}
