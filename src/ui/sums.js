/** sums.js: tap a number at the top and see where it comes from, room by room. */
import { getRoom, SUPPLIES } from '../data/rooms.js';
import { reckon, daysLeft } from '../sim/reckon.js';
import { hurtPeople } from '../sim/people.js';
import { openSheet, closeSheets, head, sum, note } from './kit.js';
import { ui } from './ctx.js';
import { many, whole, daysText } from './words.js';

export function openSum(key) {
  return openSheet('sum', () => {
    const s = ui.state, r = reckon(s), d = r[key], def = SUPPLIES[key], parts = [];
    const open = (room) => () => { closeSheets(); import('./roomSheet.js').then((m) => m.openRoom(room)); };
    const rooms = d.from.map(({ room, n }) => ({ room: s.silo.rooms[room], n })).sort((a, b) => a.room.floor - b.room.floor || a.room.slot - b.room.slot);
    for (const { room, n } of rooms) parts.push({ n, text: `${getRoom(room.type).name}, level ${room.floor}`, onclick: open(room.id) });
    if (key === 'food') parts.push({ n: -d.used, text: `${many(d.used, 'person eats', 'people eat')} 1 each` });
    if (key === 'water') parts.push({ n: -d.used, text: `${many(d.used, 'person drinks', 'people drink')} 1 each` });
    if (key === 'medicine' && d.used) parts.push({ n: -d.used, text: `${many(d.used, 'hurt person needs', 'hurt people need')} 1 each` });
    if (key === 'power') parts.push({ n: -d.used, text: 'Your lit rooms use' });
    const line = key === 'power'
      ? (d.net < 0 ? `You are short, so ${many(r.dark.size, 'room has', 'rooms have')} gone dark.` : 'Power cannot be stored. This is what you have to spare for lighting more rooms.')
      : `You have ${whole(s.stores[key])}. Your stores hold ${r.cap}.${d.net < 0 && s.stores[key] >= 1 ? ` It lasts ${daysText(daysLeft(s, key))}.` : ''}`;
    return [head(def.name, line), sum(parts, d.net, key === 'power' ? ' spare' : ' a day'),
      key === 'scrap' ? note('Scrap pays for lights, doors and changing rooms.') : null,
      key === 'medicine' && !hurtPeople(s).length ? note('Nobody is hurt.', 'good') : null,
      r.hungry && key !== 'power' ? note('People are hungry or thirsty, so every room makes half.', 'bad') : null];
  }, { label: SUPPLIES[key].name });
}
