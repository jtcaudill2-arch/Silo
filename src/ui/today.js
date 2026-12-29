/**
 * today.js: what is coming, and what has happened. Opened from the day at the
 * top. Also the two pages that come up by themselves: what is new, once, in a
 * silo from before levels were chosen, and the one that waits for whoever has
 * put the phone down.
 */
import { TIME } from '../config/balance.js';
import { nextThings } from '../sim/lives.js';
import { el, openSheet, closeSheets, head, act, emblem, note, faceOf, label, roomThumb } from './kit.js';
import { ui } from './ctx.js';
import { PICS, TIMES } from './words.js';

const ICONS = { ...PICS, raid: 'siren', grown: 'population', born: 'heart', visitor: 'population', group: 'population', star: 'star', home: 'squad', door: 'levels', well: 'meds', room: 'build', legend: 'crown', came: 'crown', opens: 'build', wish: 'bed', short: 'warning', moved: 'bed', pair: 'heart', died: 'skull', left: 'population', thief: 'lock', gift: 'gift', later: 'talk', fight: 'sword' };
const iconFor = (kind) => emblem(ICONS[kind] || 'info', 32);
/** Somebody who lives here, or did. */
const someone = (s, id) => (id == null ? null : s.people[id] || s.graves.find((g) => g.id === id) || null);

/** What a line is about, as a picture: a place, a face, or the kind of thing it is. */
export function pictureFor(s, { kind, who, build, floor, need }) {
  const p = someone(s, Array.isArray(who) ? who[0] : who), room = floor && kind !== 'door' ? s.silo.rooms[floor] : null;
  if (build) return roomThumb({ type: build }, 'thumb', 60, 45);
  if (need) return emblem(PICS[need], 34);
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

/** Said once, to somebody whose silo is from before levels were chosen. */
export function openWhatsNew(then) {
  return openSheet('whatsnew', () => [
    head('It is a city now', 'Everybody is still here.'),
    newLine(roomThumb({ type: 'park' }), el('b', 'Every level is one place, '), 'and you decide what goes on it.'),
    newLine([sample('good', 96), sample('short', 46)], el('b', 'The bars at the top '), 'say if there is enough for everybody today. Up to the line is enough. Only scrap is kept.'),
    newLine(emblem('bed', 44), el('b', 'Homes near a Park are nicer. '), 'Homes next to a Generator are noisy. People choose where they live and work.'),
    newLine(emblem('population', 46), el('b', 'People come in groups '), 'and wait at the Gate for two days. They need beds.'),
    newLine(emblem('faster', 40), el('b', 'Run it as fast as you like. '), 'It slows down for raiders, and when a bar turns red.'),
    el('div.sheet-foot', act('Carry on', { id: 'ok', onclick: () => { closeSheets(true); then(); } })),
  ], { still: true, label: 'What is new' });
}

/** Nobody has touched the glass for a while, so the clock is waiting. */
export function openAway(then) {
  return openSheet('away', () => [
    head('Still there?', 'The clock has stopped. Nothing happens while you are away.'),
    el('div.sheet-foot', act('Go on', { id: 'ok', onclick: () => { closeSheets(true); then(); } })),
  ], { still: true, label: 'Paused' });
}
