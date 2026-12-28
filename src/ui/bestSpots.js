/**
 * bestSpots.js: the button that puts everybody where they do the most good,
 * what it did, and the way back.
 */
import { SUPPLIES, getRoom } from '../data/rooms.js';
import { spotsFor, bestSpots, undoSpots } from '../sim/spots.js';
import { reckon, starsAt } from '../sim/reckon.js';
import { pinned } from '../sim/build.js';
import { doorStrength } from '../sim/fights.js';
import { el, openSheet, head, emblem, personRow, note } from './kit.js';
import { ui, choose } from './ctx.js';
import { people, signed } from './words.js';
import { openPerson } from './people.js';

const GLOWS_FROM = 4; // moves

/** What it helps most, {name, from, to, each}: the door with raiders on the way, or else a supply, or else the door again. Nothing when it is all about study. */
function helps(s, after) {
  if (!after) return null;
  const was = doorStrength(s).strength, door = Math.round(after.door) > Math.round(was) ? { name: 'Strength at the door', short: 'Door', from: Math.round(was), to: Math.round(after.door), each: '' } : null;
  if (door && s.raids.coming) return door;
  const r = reckon(s), now = { food: r.food.net, water: r.water.net, power: r.spare, scrap: r.scrap.net };
  const [key] = Object.keys(now).filter((k) => s.shown[k] || now[k] < 0).sort((a, b) => after[b] - now[b] - after[a] + now[a]);
  return key && Math.round(after[key]) > Math.round(now[key]) ? { name: SUPPLIES[key].name, from: Math.round(now[key]), to: Math.round(after[key]), each: ' a day' } : door;
}

/** What the button says just now: {moves, text, glow}. How many would move is on the star. */
export function spotsNow() {
  const s = ui.state, { moves, after } = spotsFor(s), r = reckon(s), kept = pinned(s).length, best = helps(s, after);
  if (!moves.length) return { moves: 0, text: kept > 2 ? `${kept} stay where you put them` : 'All in place', glow: false };
  return { moves: moves.length, text: best ? `${best.short || best.name} ${signed(best.to - best.from)}${best.each}` : `${moves.length} would move`, glow: moves.length >= GLOWS_FROM || r.food.net < 0 || r.water.net < 0 || r.spare < 0 };
}

/** The button. `id` keeps one drawing of it the same as the last. */
export function spotsButton({ id = 'spots', wide = false } = {}) {
  const now = spotsNow();
  return el(`button.spots-btn${now.moves ? '' : '.done'}${now.glow ? '.glow' : ''}${wide ? '.wide' : ''}`, { type: 'button', id, 'aria-disabled': now.moves ? undefined : 'true', onclick: press, 'aria-label': `Best spots. ${now.moves ? `${now.moves} would move. ` : ''}${now.text}` },
    el('span.spots-star', emblem('star', 26), now.moves ? el('em', String(now.moves)) : null), el('span', el('b', 'Best spots'), el('small', now.text)));
}

let last = null; // what the last press moved, until something else is pressed
export function press() {
  const s = ui.state, answer = bestSpots(s), best = helps(s, spotsFor(s).after);
  if (!choose(answer, { title: `${people(answer.moves.length)} moved.`, line: best ? `${best.name} ${best.short ? best.from : signed(best.from)} → ${best.short ? best.to : signed(best.to)}${best.each}.` : 'Everybody is where they do the most good.', first: 'best', buttons: [['Undo', undo], ['Who moved', openMoved]] })) return;
  last = { moves: answer.moves };
}
function undo() {
  if (!last) return;
  if (choose(undoSpots(ui.state, last.moves), { title: 'Everybody is back where they were.', line: 'Press Best spots again whenever you like.' })) last = null;
}

function openMoved() {
  if (!last) return null;
  const { moves } = last;
  return openSheet('moved', () => {
    const s = ui.state, name = (id) => (id == null ? 'Nothing to do' : getRoom(s.silo.rooms[id].type).name);
    return [
      head(`${people(moves.length)} moved`, 'Anybody you move yourself stays where you put them.'),
      el('div.people-list', moves.map((m) => ({ ...m, p: s.people[m.who] })).filter((m) => m.p).map(({ p, from, to }) => personRow(p, s, {
        line: `${name(from)} → ${name(to)}`, good: to != null && starsAt(p, s.silo.rooms[to].type) > 0, onclick: () => openPerson(p.id),
      }))),
      moves.length ? null : note('Nobody.'),
    ];
  }, { label: 'Who moved' });
}


