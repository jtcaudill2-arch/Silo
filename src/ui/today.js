/**
 * today.js: what is coming, and what has happened. Opened from the day at the
 * top; nothing here opens by itself but the one card that says what is new in
 * a silo from before this version.
 */
import { TIME } from '../config/balance.js';
import { nextThings } from '../sim/lives.js';
import { el, openSheet, closeSheets, head, act, emblem, note, faceOf, label } from './kit.js';
import { ui } from './ctx.js';
import { PICS, TIMES, many } from './words.js';

const ICONS = { ...PICS, raid: 'siren', grown: 'population', born: 'heart', visitor: 'door', star: 'star', home: 'squad', door: 'door', well: 'meds', room: 'build', legend: 'crown', came: 'crown', new: 'info', pair: 'heart', died: 'skull', left: 'population', thief: 'lock', gift: 'gift', later: 'talk', woken: 'bed', research: 'research', fight: 'sword' };
export const iconFor = (kind) => emblem(ICONS[kind] || 'info', 32);
/** Somebody who lives here, or did. */
export const someone = (s, id) => (id == null ? null : s.people[id] || s.graves.find((g) => g.id === id) || null);
/** Their face, or a picture of the kind of thing it is. */
export const pictureFor = (s, { kind, who }) => { const p = someone(s, Array.isArray(who) ? who[0] : who); return p ? faceOf(p, s) : iconFor(kind); };

/** "in 3 minutes": a part of the day is a minute at the usual speed. */
export function soonText(clock, parts) {
  const left = parts * TIME.ticksPerCycle - clock.tickOfCycle;
  return left < 60 ? 'in less than a minute' : `in ${many(Math.round(left / 60), 'minute')}`;
}

export function openToday() {
  return openSheet('today', () => {
    const s = ui.state, soon = nextThings(s).slice(0, 4), days = [...s.diary].reverse().slice(0, 14);
    return [
      head(`Day ${s.clock.day}`, `${TIMES[s.clock.shift]}.`),
      soon.length ? [label('Soon'), el('div.soon', soon.map((x) => el(`div.morn-line${x.kind === 'raid' ? '.bad' : ''}`, pictureFor(s, x), el('span', el('b', x.text), el('small', soonText(s.clock, x.parts))))))] : null,
      label('What happened'),
      days.length ? el('div.history', days.map((d) => el('div', el('i', `Day ${d.day}`), el('span', d.news.map((n) => el(`span.did${n.tone === 'bad' ? '.bad' : ''}`, n.text)))))) : note('Nothing yet.'),
    ];
  }, { label: 'Today' });
}

const line = (icon, ...text) => el('div.morn-line', emblem(icon, 32), el('span', text));

/** Said once, to somebody whose silo was made before people had stars. */
export function openWhatsNew(then) {
  const { flags } = ui.state, older = flags.simpler, found = flags.news25;
  return openSheet('whatsnew', () => [
    head('What is new', older ? `Everybody is still here.${flags.lessRoom ? ' Your stores hold less now, so some of what you had is gone.' : ''}` : 'Everybody is still here, and each has gone to their best spot.'),
    older ? line('food', 'There are only five things to keep: food, water, power, scrap and medicine. Every room does one plain thing.') : null,
    line('star', 'Everybody has ', el('b', 'stars'), ' for the one thing they are good at, and earns more by doing it.'),
    line('population', el('b', 'Best spots'), ' puts everybody where they do the most good. Press it when its star shows a number. New people find a job by themselves.'),
    line('heart', 'Couples can start a ', el('b', 'family'), '. Children grow up in minutes.'),
    line('crown', el('b', 'Legends'), ' may come to your door, each with something only they can do.', ui.state.shown.people ? ' See People.' : ''),
    line('sun', 'The days run on. Nothing stops in the morning.'),
    found > 0 ? line('scrap', `Somebody found ${found} scrap behind the old goals board.`) : null,
    el('div.sheet-foot', act('Carry on', { id: 'ok', onclick: () => { closeSheets(true); then(); } })),
  ], { still: true, label: 'What is new' });
}

/** Nobody has touched the glass for a while, so the clock is waiting. */
export function openAway(then) {
  return openSheet('away', () => [
    head('Still there?', 'The silo has stopped to wait for you.'),
    el('div.sheet-foot', act('Go on', { id: 'ok', onclick: () => { closeSheets(true); then(); } })),
  ], { still: true, label: 'Paused' });
}
