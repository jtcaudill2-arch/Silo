/**
 * morning.js: the one card that opens by itself. What happened in the night, at
 * most one new thing, and whoever is on their way to the door.
 */
import { getSilo } from '../data/silos.js';
import { squadsHome, strengthOf } from '../sim/fights.js';
import { advice } from '../sim/advice.js';
import { el, openSheet, closeSheets, head, act, emblem, note, faceOf } from './kit.js';
import { threatPicture } from './pictures.js';
import { threatKind } from '../render/battleScene.js';
import { framed } from './dom.js';
import { ui } from './ctx.js';
import { openPanel } from './nav.js';
import { PICS } from './words.js';

const ICONS = { ...PICS, people: 'population', goal: 'goals', squad: 'squad', world: 'world', research: 'research', medicine: 'meds' };
const someone = (s, id) => s.people[id] || s.graves.find((g) => g.id === id) || null;

/** `on` is what the buttons do: {show(), start(), stay()}. */
export function openMorning(on) {
  return openSheet('morning', () => {
    const s = ui.state, m = s.morning;
    if (!m) return [];
    const raid = s.raids.coming, worry = advice(s), bad = worry?.tone === 'bad' && !m.lesson;
    const quiet = !m.lines.length && !m.people.length && !m.lesson && !raid && !bad;
    const home = raid ? Math.round(strengthOf(s, squadsHome(s)).strength) : 0, enemy = raid?.enemy;
    return [
      el('div.morn-day', emblem('sun', 38), `Day ${m.day}`),
      m.people.slice(0, 4).map((p) => { const who = someone(s, p.id); return el(`div.morn-line.${p.tone || 'good'}`, who ? faceOf(who, s) : emblem('people', 32), el('span', p.text)); }),
      m.lines.slice(0, 4).map((l) => el(`div.morn-line.${l.tone || 'good'}`, emblem(ICONS[l.icon] || 'info', 32), el('span', l.text))),
      bad && !worry.id.startsWith('raid') ? el('div.morn-line.bad', emblem(PICS[worry.watch] || 'info', 32), el('span', worry.need)) : null,
      quiet ? note('A quiet night. Nobody came and nothing broke.') : null,
      raid ? el('div.morn-warn', enemy ? framed(`threat ${enemy} 58`, 'morn-foe', () => threatPicture(threatKind(enemy), { size: 58 })) : emblem('siren', 40),
        el('span', el('b', `${raid.count} raiders from ${getSilo(raid.from).name} will be here ${raid.day <= s.clock.day ? 'this evening' : 'tomorrow evening'}. `), home ? `They are ${raid.strength} strong. Your squads are ${home}.` : 'You have no squad to meet them.')) : null,
      m.lesson ? el('div.morn-new', el('i', 'New'), el('b', m.lesson.title), el('span', m.lesson.text)) : null,
      el('div.sheet-foot',
        m.lesson || bad ? act('Show me', { id: 'show', onclick: on.show }) : act('Start the day', { id: 'start', onclick: on.start }),
        m.lesson || bad ? act('Start the day', { id: 'start', kind: 'plain', onclick: on.start })
          : raid && s.shown.squads ? act('See your squads', { id: 'squads', kind: 'plain', onclick: () => { closeSheets(true); openPanel('squads'); } })
            : act('Look round first', { id: 'stay', kind: 'plain', onclick: on.stay })),
    ];
  }, { still: true, label: 'Morning' });
}

/** The last days, newest first. Opened from the day at the top, and from Settings. */
export function openDiary() {
  return openSheet('diary', () => {
    const days = [...ui.state.diary].reverse().slice(0, 14);
    return [head('What happened'), days.length ? el('div.history', days.map((d) => el('div', el('i', `Day ${d.day}`), el('span', [...d.people, ...d.lines].join(' ') || 'A quiet night.')))) : note('Nothing has happened yet.')];
  }, { label: 'What happened' });
}

/** Said once, to somebody whose silo was made before the rules were cut down. */
export function openSimpler(then) {
  return openSheet('simpler', () => [
    head('Your silo is simpler now', `Everybody is still here.${ui.state.flags.lessRoom ? ' Your stores hold less now, so some of what you had is gone.' : ''}`),
    el('div.morn-line', emblem('food', 32), el('span', 'There are only five things to keep: food, water, power, scrap and medicine.')),
    el('div.morn-line', emblem('levels', 32), el('span', 'Every room does one plain thing. Rooms that are gone have become the nearest kind.')),
    el('div.morn-line', emblem('sun', 32), el('span', 'The clock stops every morning, and whenever you open something.')),
    el('div.morn-line', emblem('goals', 32), el('span', 'The orange card says what is needed and shows you where. You do it.')),
    note('To be shown it all one thing at a time, start a new silo from Settings.'),
    el('div.sheet-foot', act('Show me my silo', { id: 'ok', onclick: () => { closeSheets(true); then(); } })),
  ], { still: true, label: 'Your silo is simpler now' });
}
