/**
 * level.js: the page of one level. A window on it, what it does here in one or
 * two sentences, and who is in it. Then what can be done with it, the small
 * things last.
 *
 * Homes are in levelHomes.js, a level with nothing on it in levelShut.js, and
 * making one better, swapping it and naming it in levelActs.js.
 */
import { BAL } from '../config/balance.js';
import { getRoom, titleOf, theRoom } from '../data/rooms.js';
import { roomOn, reckon, isBusy, placesIn, crewOf, isNear, niceOf, fullMakes, toOpen } from '../sim/reckon.js';
import { mend, mendCost } from '../sim/build.js';
import { isChild, hurtPeople } from '../sim/people.js';
import { squads, doorStrength } from '../sim/fights.js';
import { waiting } from '../sim/groups.js';
import { openSheet, act, bar, el, emblem } from './kit.js';
import { ui, choose } from './ctx.js';
import { openPanel } from './nav.js';
import { openBuild, takeBack, freeLevels } from './build.js';
import { worker, emptyPlace, coming, squadName, whereIs, upper, openStrength, openDoorSum } from './squads.js';
import { many, people, names } from './words.js';
import { soonText } from './today.js';
import { windowOn, plate, above } from './strip.js';
import { homesPage } from './levelHomes.js';
import { shutPage } from './levelShut.js';
import { better, allBetter, smallActs, openRename } from './levelActs.js';
import { openGate } from './gate.js';

const FEW = 8; // faces, before "All 12"

export function openLevel(n) {
  const s = ui.state;
  if (!s.silo.floors[n - 1]) return null;
  if (freeLevels(s).includes(n) && !s.silo.floors[n - 1].thief && !s.silo.floors[n - 1].asleep) return openBuild({ floor: n });
  const opts = { all: false };
  const sheet = openSheet('level', (sheet) => {
    const now = ui.state, room = roomOn(now, n);
    return room ? page(now, sheet, room, opts) : shutPage(now, sheet, n);
  }, { label: `Level ${n}` });
  above(n);
  return sheet;
}

/** The list of levels a thing is about: "levels 3, 5 and 6". */
const levels = (list) => `level${list.length > 1 ? 's' : ''} ${names(list.map(String))}`;

function page(s, sheet, room, opts) {
  const r = reckon(s), def = getRoom(room.type), busy = isBusy(s, room), dark = r.dark.has(room.id);
  return [
    el('div.level-window', windowOn(s, room, { dark: dark || room.wrecked || busy }), plate(room.floor)),
    title(room),
    busy ? working(s, room) : room.wrecked ? broken(s, room) : dark ? noPower(room) : null,
    ...(busy || room.wrecked ? [] : room.type === 'residences' ? homesPage(s, sheet, room, opts) : room.type === 'airlock' ? theGate(s) : [facts(s, room), crew(s, sheet, room, opts)]),
    ...(busy || room.wrecked ? [] : [better(s, room, opts), allBetter(s, room.type, room.rank)]),
    busy || def.fixed ? null : smallActs(s, room),
  ];
}

/** Its name, and a pencil beside it: it can be called anything. */
function title(room) {
  const kind = titleOf({ ...room, name: '' });
  return el('header.level-title', el('button.level-name', { type: 'button', dataset: { act: 'rename' }, 'aria-label': `${titleOf(room)}. Give it another name`, onclick: () => openRename(room.floor) }, el('h2', titleOf(room)), emblem('pencil', 22)), room.name ? el('p', kind) : null);
}

// ------------------------------------------------------ what is going on in it ---

function working(s, room) {
  const total = BAL.silo.buildParts, left = room.busyUntil - s.clock.cycle;
  return el('div.going', el('p', el('b', `${getRoom(room.type).many ? 'They are' : 'It is'} being built.`), ` Ready ${soonText(s.clock, left)}.`), bar(1 - (left - s.clock.tickOfCycle / BAL.time.TICKS_PER_CYCLE) / total),
    room.fresh ? act('Change your mind', { id: 'undo', kind: 'plain', sub: `It will be as it was${room.paid ? ', and all of the scrap comes back' : ''}.`, onclick: () => takeBack(room.floor) }) : null);
}
function broken(s, room) {
  const a = mend(s, room.floor);
  return el('div.going.bad', el('p', el('b', 'Raiders wrecked it.'), ' Nobody can use it like this.'), act('Mend it', { id: 'mend', cost: mendCost(room), off: a.ok ? '' : a.why, onclick: () => choose(mend(ui.state, room.floor), { title: `${upper(theRoom(room))} is as good as new.`, sound: 'restore' }) }));
}
const noPower = (room) => el('div.going.bad', el('p', el('b', 'It is dark.'), ` There is not enough power for ${room.type === 'residences' ? 'these Homes' : 'this level'}.`), act('Build a Generator', { id: 'power', kind: 'plain', onclick: () => openBuild({ helps: ['generator_hall'], need: 'power' }) }));

// ------------------------------------------------------------- what it does here ---

const fact = (icon, text, tone = '', line = null) => el(`div.level-fact${tone ? `.${tone}` : ''}`, emblem(icon, 28), el('p', el('b', text), line ? el('span', line) : null));

function facts(s, room) {
  const r = reckon(s), def = getRoom(room.type), out = [], n = r.makes.get(room.id) || 0, at = crewOf(s, room).length, places = placesIn(room), dark = r.dark.has(room.id) || room.wrecked;
  const near = isNear(room.type) ? r.homes.filter((h) => r.reaching(h.floor)[room.type] === room) : [], who = near.flatMap((h) => r.living.get(h.id));
  const shut = !!places && def.jobs === 'few' && !r.open.has(room.id) && !dark;
  if (shut) { const need = toOpen(room.type); out.push(fact('no_crew', 'It is shut.', 'bad', `It opens when ${need} work here. ${at ? `${at} ${at === 1 ? 'does' : 'do'} now` : 'Nobody does now'}.`)); }
  if (def.each && !dark) {
    const [icon, now] = { food: ['food', `Feeds ${people(Math.floor(n))}.`], water: ['water', `Water for ${people(Math.floor(n))}.`], power: ['power', `Power for ${many(Math.floor(n), 'level')}.`], scrap: ['scrap', `Makes ${Math.floor(n)} scrap a day.`] }[def.makes];
    const full = Math.floor(n + (places - at) * (fullMakes(s, room.type, room.rank) / jobsOf(room)));
    out.push(fact(icon, now, '', at < places ? `With all ${places} at work it would be about ${full}.` : null));
  }
  if (isNear(room.type) && !shut && !dark) {
    out.push(who.length ? fact('population', `${people(who.length)} ${who.length === 1 ? 'lives' : 'live'} near it.`, 'good', `The Homes on ${levels(near.map((h) => h.floor))} are ${niceOf(room.type, room.rank, room.grand) >= 15 ? 'much nicer' : 'nicer'} for it.`)
      : fact('population', near.length ? 'The Homes near it are empty.' : 'Nobody lives near it.', '', near.length ? null : `It reaches ${room.grand ? BAL.grand.reach : BAL.reach.near} levels up and down.`));
    const kids = who.filter(isChild).length;
    if (room.type === 'market' && n) out.push(fact('scrap', `They bring in ${Math.floor(n)} scrap a day.`));
    if (room.type === 'schoolhouse' && kids) out.push(fact('star', `${many(kids, 'child learns', 'children learn')} here.`, '', 'They grow up with one more star.'));
    if (room.type === 'music_hall' && who.length) out.push(fact('heart', 'More couples meet here.'));
  }
  if (def.noisy) {
    const loud = r.homes.filter((h) => h.floor !== room.floor && Math.abs(h.floor - room.floor) <= BAL.reach.noise), hear = loud.reduce((k, h) => k + r.living.get(h.id).length, 0);
    out.push(hear ? fact('sound', `${people(hear)} ${hear === 1 ? 'hears' : 'hear'} it at home.`, 'bad', `On ${levels(loud.map((h) => h.floor))}.`) : loud.length ? fact('sound', 'It is loud in the Homes next to it.', '', `Nobody lives on ${levels(loud.map((h) => h.floor))} now.`) : fact('mute', 'Nobody hears it at home.'));
  }
  if (room.type === 'clinic' && !shut) { const hurt = hurtPeople(s); out.push(hurt.length ? fact('wound', `${people(hurt.length)} ${hurt.length === 1 ? 'is' : 'are'} hurt.`, '', `All of them are up in ${many(Math.max(...hurt.map((p) => Math.ceil(p.hurt))), 'day')}, sooner than without a Clinic.`) : fact('heart', 'Nobody is hurt.', 'good')); }
  if (room.type === 'radio_room' && !shut) out.push(fact('radio', `It reaches ${many(BAL.work.radio[room.rank - 1], 'other silo')}.`), act('Listen in', { id: 'world', kind: 'plain', onclick: () => openPanel('world') }));
  if (room.type === 'barracks') out.push(...squadHere(s, room));
  return el('div.level-facts', out);
}
const jobsOf = (room) => Math.max(1, placesIn(room));

function squadHere(s, room) {
  const q = squads(s).find((x) => x.room === room);
  if (!q || !q.who.length) return [fact('squad', 'There is no squad yet.', '', 'Whoever works here is in it.')];
  return [fact('squad', `${upper(squadName(q))}.`, '', `${whereIs(s, q)}.`),
    el('div.level-pair', act(`Strength ${Math.round(q.strength)}`, { id: 'strength', kind: 'plain', onclick: () => openStrength(q.id) }), act('All squads', { id: 'squads', kind: 'plain', onclick: () => openPanel('squads') }))];
}

// ------------------------------------------------------------- who works in it ---

function crew(s, sheet, room, opts) {
  const places = placesIn(room), who = room.staff.map((id) => s.people[id]).filter(Boolean), gaps = places - who.length;
  if (!places) return null;
  const shown = opts.all || who.length <= FEW + 1 ? who : who.slice(0, FEW), rest = who.length - shown.length;
  const free = emptyPlace(room.id);
  free.append(el('b', gaps === 1 ? '1 free' : `${gaps} free`)); free.dataset.act = 'put';
  return el('section.level-crew', el('h3.label', who.length ? `${who.length} of ${places} work here` : 'Nobody works here'),
    el('div.workers', shown.map((p) => { const w = worker(p, s, room.type); w.dataset.person = String(p.id); return w; }), rest ? el('button.worker.rest', { type: 'button', dataset: { act: 'all' }, onclick: () => { opts.all = true; sheet.refresh(); } }, el('span.gap', `+${rest}`), el('b', 'Show all')) : null, gaps > 0 ? free : null));
}

// ----------------------------------------------------------------- level 1 ---

function theGate(s) {
  const w = waiting(s), us = Math.round(doorStrength(s).strength), out = [];
  if (s.door || w) out.push(act(s.door ? 'Somebody is waiting' : `${people(w.people.length)} ${w.people.length === 1 ? 'is' : 'are'} waiting`, { id: 'gate', sub: s.door ? 'Everybody has heard of them.' : w.from === 'asleep' ? null : 'With their bags.', onclick: () => openGate() }));
  if (s.raids.coming) out.push(coming(s));
  else out.push(us ? el('button.at-door', { type: 'button', onclick: openDoorSum }, emblem('shield', 34), el('span', 'Strength at the Gate'), el('b', String(us)), el('u', 'Why?')) : fact('shield', 'Nobody is guarding the Gate.', '', s.met.barracks ? 'A Barracks would give you a squad.' : null));
  return out;
}
