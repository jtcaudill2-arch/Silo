/**
 * world.js: every silo anybody here has heard of, by its banner and by what it
 * has. Whoever was at the Gate lately, or has our scrap, comes first, then
 * whoever was only just heard of, then those we would beat. Two small marks
 * say where we would win and who would come here if they were asked. Below
 * them hang the banners nobody knows yet, in the dark.
 */
import { BAL } from '../config/balance.js';
import { SILOS, theSilo } from '../data/silos.js';
import { getTreasure } from '../data/treasures.js';
import { squads } from '../sim/fights.js';
import { senders } from '../sim/raids.js';
import { takes, tripAt, watching } from '../sim/outside.js';
import { allOf } from '../sim/helpsThere.js';
import { known, heard as hears, sendsUs } from '../sim/rivals.js';
import { has, treasureOf } from '../sim/treasure.js';
import { mood, livesIn, invite, gateOn } from '../sim/guests.js';
import { ROADS } from '../sim/endings.js';
import { most } from '../sim/build.js';
import { getRoom } from '../data/rooms.js';
import { el, head, act, note, label, bar, emblem, faceOf } from './kit.js';
import { ui } from './ctx.js';
import { registerPanel } from './nav.js';
import { names, people } from './words.js';
import { openLevel } from './level.js';
import { openBuild } from './build.js';
import { openNextUp } from './needPages.js';
import { watchFar } from './fightView.js';
import { squadName, upper, whereIs, backWhen, raidWhen, pointAt } from './squads.js';
import { openSilo, bannerOf, treasureCard, inShort, holding } from './otherSilo.js';

export { openSilo };
const LATELY = 6; // days somebody who was at the Gate stays at the top of the list

/** Who has been heard of since this page was last open. In a silo that never opened it, everybody is. */
export const justHeard = (s) => { const list = known(s).map((x) => x.id), knew = s.flags.knew; return knew ? list.filter((id) => !knew.includes(id)) : list.length > 2 ? [] : list; };
let fresh = []; // who is marked for as long as the page is open

registerPanel('world', () => {
  const s = ui.state, list = known(s), can = new Map(list.map((x) => [x.id, chances(s, x)])), any = (k) => [...can.values()].some((c) => c[k]);
  for (const id of justHeard(s)) if (!fresh.includes(id)) fresh.push(id);
  return [
    head('World', list.length ? list.some((x) => has(s, x.id)) ? 'What do you want most?' : 'You have all that they had.' : 'You do not know of any other silo yet.'),
    ...s.trips.map((t) => tripRow(s, t)),
    ...s.guests.map((g) => el('div.w-trip', bannerOf(g.silo, 34, 46), el('span', el('b', `${people(g.count)} from ${theSilo(g.silo)}`), atGate(s, g)))),
    any('win') || any('come') ? el('p.w-marks', any('win') ? el('span', mark('win'), SAYS.win[1]) : null, any('come') ? el('span', mark('come'), SAYS.come[1]) : null) : null,
    list.length ? el('div.choices', inOrder(s, list, can).map((x) => row(s, x, can.get(x.id)))) : null,
    ...(list.length < SILOS.length ? moreSilos(s, list) : []),
    roads(s),
  ];
}, { label: 'World', onClose: () => { fresh = []; if (justHeard(ui.state).length || !ui.state.flags.knew) ui.store.dispatch({ type: 'FLAG', flags: { knew: known(ui.state).map((x) => x.id) } }); } });

/** When whoever is on the way here is at the Gate. Nobody can say when, while others are to be seen to first. */
function atGate(s, g) {
  const day = gateOn(s, g), { day: now } = s.clock;
  return day == null ? 'They come in after the others at the Gate.' : `At the Gate ${day === now ? 'today' : day === now + 1 ? 'tomorrow' : `on day ${day}`}.`;
}

// ------------------------------------------------------------- squads outside ---

function tripRow(s, t) {
  const list = squads(s).filter((q) => t.squads.includes(q.id)), here = s.fight?.quiet && s.fight.trip === t.id, out = list.find((q) => q.away === t.id);
  const how = here ? 'They are fighting now. Watch them.' : out ? `${whereIs(s, out)}.` : `${t.fought && list.length ? `They ${t.won ? 'won' : 'lost'}, and everybody is hurt. ` : ''}Home ${backWhen(s, t)}.`; // whoever is hurt is in bed already
  return el(here ? 'button.w-trip' : 'div.w-trip', here ? { type: 'button', dataset: { act: 'watch' }, onclick: watchFar } : {}, t.silo ? bannerOf(t.silo, 34, 46) : el('div.crew-faces.small', t.who.map((id) => s.people[id]).filter(Boolean).slice(0, 3).map((p) => faceOf(p, s))),
    el('span', el('b', list.length ? upper(names(list.map(squadName))) : upper(tripAt(t))), how));
}

// ------------------------------------------------------------------ the list ---

/** The one thing to say about a silo besides what it is like: [words, tone, does it stand out]. */
function about(s, x) {
  const coming = s.raids.coming?.from === x.id;
  if (x.taken) return [`It sends you ${sendsUs(s, x.id)} scrap a day.`, 'good'];
  if (coming) return [`At your Gate ${raidWhen(s)}.`, 'bad', true];
  if (x.holds) return x.stance === 'friend' ? [holding(x), 'good'] : [holding(x), 'bad', true];
  if (x.raided && s.clock.day - x.raided <= LATELY) return [`They were at your Gate on day ${x.raided}.`, 'bad', true];
  if (s.raids.count && senders(s).some((q) => q.id === x.id)) return ['They raid you.', 'bad'];
  return x.stance === 'friend' ? ['A friend.', 'good'] : null;
}
/** Would we win there with whoever is at home, and would anybody come if we asked them now? */
function chances(s, x) {
  const win = !x.taken && x.stance !== 'friend' && !watching(s, x.id) && (has(s, x.id) || !takes(s, x.id)) && allOf(s, x.id, !takes(s, x.id));
  return { win: !!win && win.tone === 'good', come: invite(s, x.id).ok };
}
const SAYS = { win: ['sword', 'You would most likely win'], come: ['population', 'Some would come'] };
const mark = (k) => el(`i.w-mark.${k}`, { role: 'img', 'aria-label': SAYS[k][1] }, emblem(SAYS[k][0], 18));

/** Those who want something from us, then who is new, then who still has something, the ones we would beat before the others, and last whoever has nothing left to give. */
const inOrder = (s, list, can) => { const place = (x) => (x.taken ? 5 : about(s, x)?.[2] ? 0 : fresh.includes(x.id) ? 1 : has(s, x.id) ? (can.get(x.id).win ? 2 : 3) : 4); return [...list].sort((a, b) => place(a) - place(b)); };

function row(s, x, can) {
  const t = getTreasure(has(s, x.id)), more = about(s, x), isNew = fresh.includes(x.id), gone = treasureOf(x.id);
  return el(`button.choice.w-row${more?.[2] ? '.out' : ''}${isNew ? '.fresh' : ''}`, { type: 'button', dataset: { silo: String(x.id) }, onclick: () => openSilo(x.id) },
    bannerOf(x.id),
    el('span.choice-words', el('b', x.name, isNew ? el('i.w-new', 'New') : null), el('span', `${people(livesIn(s, x.id))}. ${mood(s, x.id)}.`), more ? el(`span.${more[1]}`, more[0]) : null),
    el(`span.w-has${t ? '' : '.gone'}`, treasureCard((t || gone).id, 100, 70), el('span', t ? inShort(t) : 'You have it'), t ? null : emblem('check', 22)), can.win || can.come ? el('span.w-can', can.win ? mark('win') : null, can.come ? mark('come') : null) : null);
}

/** The banners nobody here knows yet, in the dark, and how to find out whose they are: a Radio Room, one that works at all, or a better one. */
function moreSilos(s, list) {
  const room = Object.values(s.silo.rooms).filter((r) => r.type === 'radio_room').sort((a, b) => b.rank - a.rank)[0], def = getRoom('radio_room'), soon = most(s) >= def.at;
  const dark = el('div.w-dark', { role: 'img', 'aria-label': `${SILOS.length - list.length} silos nobody here knows yet` }, SILOS.filter((x) => !list.some((y) => y.id === x.id)).map((x) => bannerOf(x.id)));
  if (room && !hears(s)) return [dark, ...pointAt(s, 'radio_room')];
  if (room) return [dark, room.rank < BAL.silo.ranks ? act('Hear more of them', { id: 'radio', kind: 'plain', sub: 'A better Radio Room reaches further.', onclick: () => openLevel(room.floor) }) : null];
  return [dark, note(`A Radio Room finds ${list.length ? 'the others' : 'them'}.${soon ? '' : ` You can build one at ${def.at} people.`}`), soon ? act('Build a Radio Room', { id: 'show', onclick: () => openBuild({ type: 'radio_room' }) }) : act('What comes next', { id: 'show', kind: 'plain', onclick: openNextUp })];
}

/** The three ways the story can end, once there is a first step on any of them. */
function roads(s) {
  if (!Object.values(s.silos).some((x) => x.taken || x.stance === 'friend') && !s.pages) return null;
  return el('div.w-roads', label('How this could end'), ROADS.map((r) => {
    const have = Math.min(r.want, r.have(s)), day = s.flags[`ended_${r.id}`];
    if (s.meta.endings.includes(r.id)) return el('div.w-road.seen', el('b', r.name), el('i', emblem('check', 20), day ? `Day ${day}` : 'Seen'), el('span', r.line));
    return el('div.w-road', el('b', r.name), el('i', `${have} of ${r.want}`), el('span', r.line), bar(have / r.want));
  }));
}
