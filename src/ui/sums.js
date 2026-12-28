/** sums.js: tap a number at the top and see where it comes from and where it goes, a line for each thing. */
import { getRoom, SUPPLIES } from '../data/rooms.js';
import { reckon, daysLeft, powerFor } from '../sim/reckon.js';
import { hurtPeople } from '../sim/people.js';
import { openSheet, closeSheets, head, sum, note } from './kit.js';
import { ui } from './ctx.js';
import { many, whole } from './words.js';

/** "They last 3 days." */
const lasts = (d) => (d < 1 ? 'It runs out today.' : `It lasts ${many(Math.floor(d), 'day')}.`);

/** What the lit rooms take, by kind of room: twenty lines of −2 say nothing. The same rooms as in reckon(). */
function powerUsed(s) {
  const kinds = new Map();
  for (const room of Object.values(s.silo.rooms)) {
    const n = room.lit && !room.wrecked ? powerFor(room) : 0;
    if (n) { const k = kinds.get(room.type) || { rooms: 0, n: 0 }; kinds.set(room.type, { rooms: k.rooms + 1, n: k.n + n }); }
  }
  return [...kinds].sort((a, b) => b[1].n - a[1].n).map(([type, k]) => ({ n: -k.n, text: getRoom(type).many || k.rooms === 1 ? `${getRoom(type).name}${k.rooms > 1 ? `, ${k.rooms} of them` : ''}` : `${k.rooms} ${plural(getRoom(type).name)}` }));
}
const plural = (name) => (name.endsWith('y') ? `${name.slice(0, -1)}ies` : name.endsWith('s') ? name : `${name}s`);

const TAKES = { food: ['person eats', 'people eat'], water: ['person drinks', 'people drink'], medicine: ['hurt person needs', 'hurt people need'] };

export function openSum(key) {
  return openSheet('sum', () => {
    const s = ui.state, r = reckon(s), d = r[key], def = SUPPLIES[key];
    const open = (room) => () => { closeSheets(); import('./roomSheet.js').then((m) => m.openRoom(room)); };
    const parts = d.from.map(({ room, n }) => ({ room: s.silo.rooms[room], n })).sort((a, b) => a.room.floor - b.room.floor || a.room.slot - b.room.slot)
      .map(({ room, n }) => ({ n, text: `${getRoom(room.type).name}, level ${room.floor}`, onclick: open(room.id) }));
    if (key === 'power') parts.push(...powerUsed(s));
    else if (d.used) parts.push({ n: -d.used, text: `${many(d.used, ...TAKES[key])} 1${d.used === 1 ? '' : ' each'}` });
    const line = key === 'power'
      ? (d.net < 0 ? `You are short, so ${many(r.dark.size, 'room has', 'rooms have')} no power.` : 'Power cannot be stored. What is spare can light more rooms.')
      : `You have ${whole(s.stores[key])}. Your stores hold ${r.cap}.${d.net < 0 && s.stores[key] >= 1 ? ` ${lasts(daysLeft(s, key))}` : ''}`;
    return [head(def.name, line), sum(parts, d.net, key === 'power' ? ' spare' : ' a day'),
      key === 'scrap' ? note('Scrap opens doors and makes rooms better.') : null,
      key === 'medicine' && !hurtPeople(s).length ? note('Nobody is hurt.', 'good') : null,
      (key === 'food' || key === 'water') && s.stores[key] < 1 && d.net < 0 ? note(key === 'food' ? 'There is not enough to eat, and people are getting unhappy.' : 'There is not enough to drink, and people are getting unhappy.', 'bad') : null];
  }, { label: SUPPLIES[key].name });
}
