/**
 * levelHomes.js: the page of a level people live on. How it is to live there in
 * one word and why, how full it is, and the families.
 */
import { BAL } from '../config/balance.js';
import { getRoom, aRoom, CHOICES } from '../data/rooms.js';
import { reckon, bedsIn, roomOn } from '../sim/reckon.js';
import { comfortAt } from '../sim/comfort.js';
import { isOpenTo } from '../sim/build.js';
import { households } from '../sim/homes.js';
import { el, emblem, label } from './kit.js';
import { openLevel } from './level.js';
import { openBuild, freeLevels } from './build.js';
import { openPerson } from './people.js';
import { PICS, many, signed } from './words.js';
import { plate } from './strip.js';
import { FACES } from './where.js';
import { plates } from './families.js';

const C = BAL.comfort, FEW = 9; // people, before "Show all 24"
const MEANS = { Lovely: 'People move here first, and more babies are born.', Plain: 'People are content here.', Rough: 'Nobody new moves in, and no babies are born here.' };

export function homesPage(s, sheet, room, opts) {
  const r = reckon(s), who = r.living.get(room.id) || [], beds = bedsIn(room), c = comfortAt(s, room.floor, room.rank);
  return [
    comfort(s, room, c, who.length),
    el('section.beds', el('h3.label', `${who.length} of ${beds} beds are taken`), berths(who.length, beds)),
    who.length ? families(s, sheet, who, opts) : null,
  ];
}

/** A bed for each: somebody in it, or nobody. */
const berths = (n, of) => el('div.berth-row', { role: 'presentation', style: { gridTemplateColumns: `repeat(${of % 16 ? 12 : 16}, minmax(0, 1fr))` } }, Array.from({ length: of }, (_, i) => el(`i${i < n ? '.on' : ''}`)));

/** Where these Homes stand between Rough and Lovely, and every reason why. A face only where somebody lives. */
function comfort(s, room, c, who) {
  const share = Math.max(0.02, Math.min(0.98, c.value / 100));
  return el(`section.comfort.${c.word.toLowerCase()}`,
    el('div.comfort-top', emblem(who ? FACES[c.word] : PICS.homes, 40), el('div', el('b', `${c.word} to live in`), el('span', MEANS[c.word]))),
    el('div.scale', { role: 'img', 'aria-label': `${c.value} of 100` }, el('i.rough', { style: { flex: String(C.rough) } }, 'Rough'), el('i.plain', { style: { flex: String(C.lovely - C.rough) } }, 'Plain'), el('i.lovely', { style: { flex: String(100 - C.lovely) } }, 'Lovely'), el('u', { style: { left: `${share * 100}%` } })),
    c.why.length ? el('div.whys', c.why.map((w) => why(s, w))) : null,
    wishes(s, room));
}
function why(s, { n, text, room }) {
  const at = room && s.silo.rooms[room], inside = [emblem(n > 0 ? 'up' : 'down', 22), el('span', text.replace(/ on level \d+$/, '')), at ? plate(at.floor) : null, el(`b${n > 0 ? '.up' : '.down'}`, signed(n))];
  return at ? el('button.why-line', { type: 'button', dataset: { floor: String(at.floor) }, onclick: () => openLevel(at.floor) }, inside) : el('div.why-line', inside);
}

/** What there is none of near here. Tapping one opens Build on the nearest free level, with it marked. */
function wishes(s, room) {
  const near = reckon(s).reaching(room.floor), not = CHOICES.filter((t) => getRoom(t).nice && isOpenTo(s, t) && !near[t] && roomOn(s, room.floor).type !== t);
  if (!not.length) return null;
  const at = [...freeLevels(s)].sort((a, b) => Math.abs(a - room.floor) - Math.abs(b - room.floor))[0];
  return el('div.wishes', el('span', 'It would be nicer near'), not.map((t) => el('button.wish', { type: 'button', dataset: { type: t }, 'aria-label': `Build ${aRoom(t)}`, onclick: () => openBuild({ floor: at, helps: [t], need: 'homes' }) }, emblem(`room_${t}`, 26), getRoom(t).name)));
}

function families(s, sheet, who, opts) {
  const here = new Set(who.map((p) => p.id)), list = households(s).map((h) => h.filter((p) => here.has(p.id))).filter((h) => h.length), all = opts.all || who.length <= FEW + 3;
  return el('section.at-home', label('Who lives here'), plates(s, list, { few: all ? Infinity : FEW, open: (p) => openPerson(p.id) }),
    all ? null : el('button.more', { type: 'button', dataset: { act: 'all' }, onclick: () => { opts.all = true; sheet.refresh(); } }, `Show all ${many(who.length, 'person', 'people')}`));
}
