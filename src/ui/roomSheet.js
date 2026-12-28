/**
 * roomSheet.js: one room. What it does, who is in it, and at most three things
 * to do about it. Every button says what it would change before it is pressed.
 */
import { BAL } from '../config/balance.js';
import { getRoom, ROOMS } from '../data/rooms.js';
import { RESEARCH } from '../data/research.js';
import { getEnemy } from '../data/enemies.js';
import { LEGENDS, getLegend, legendName } from '../data/legends.js';
import { light, refit, refitCost, refitChoices, undoRefit, raise, mend } from '../sim/build.js';
import { reckon, working, powerFor, placesIn, isBusy, shareOf, starsAt, extraFrom, crewOf, moodOf } from '../sim/reckon.js';
import { hurtPeople, legendHere } from '../sim/people.js';
import { nobodyComes, atDoor } from '../sim/lives.js';
import { squads, upper } from '../sim/fights.js';
import * as study from '../sim/research.js';
import { el, openSheet, backOne, head, act, turns, faceOf, note, bar, dots, roomThumb, sum, emblem, label } from './kit.js';
import { ui, choose, would } from './ctx.js';
import { does, many, people, names, aA, theIs } from './words.js';
import { soonText } from './today.js';
import { openPicker, openPerson } from './people.js';
import { openLevel } from './levelSheet.js';
import { openStrength, squadName, whereIs, worker, crewRow, coming, pointAt } from './squads.js';
import { families } from './families.js';
import { openMeet } from './legends.js';
import { openPanel } from './nav.js';

/** The number that a room is for. */
const watch = (type) => getRoom(type).makes || { beds: 'freeBeds', room: 'room', meals: 'meals', arms: 'arms', study: 'study', silos: 'silos', search: 'search', strength: 'strength' }[getRoom(type).does] || null;
const roomNow = (id) => ui.state.silo.rooms[id];

export function openRoom(id) {
  if (!roomNow(id)) return null;
  ui.renderer.focusRoom(roomNow(id));
  ui.renderer.point(null);
  return openSheet('room', () => build(id), { label: getRoom(roomNow(id).type).name, onClose: () => { if (ui.state.ui.selectedRoom === id) ui.store.dispatch({ type: 'UI', patch: { selectedRoom: null } }); } });
}

function build(id) {
  const s = ui.state, room = roomNow(id), def = getRoom(room.type), floor = s.silo.floors[room.floor - 1];
  const top = head(def.name, def.line, { where: `level ${room.floor}`, right: room.lit && !def.fixed && s.shown.scrap ? dots(room.rank, 3) : null });
  if (floor.lodgers) return [top, note(`${floor.lodgers.count} ${getEnemy(floor.lodgers.id).name.toLowerCase()} live on this level. Nothing here is any use to you until they go.`, 'bad'), act(`See level ${room.floor}`, { onclick: () => openLevel(room.floor) })];
  if (isBusy(s, room)) {
    const share = (s.clock.cycle + s.clock.tickOfCycle / BAL.time.TICKS_PER_CYCLE - room.busySince) / Math.max(1, room.busyUntil - room.busySince);
    return [top, note(`The crew is turning this into ${aA(def.name)}. Ready ${soonText(s.clock, room.busyUntil - s.clock.cycle)}.`), bar(share),
      act('Change it back', { id: 'undo', kind: 'plain', sub: `You get your ${room.was?.paid ?? 0} scrap back.`, onclick: () => { if (choose(undoRefit(ui.state, id), { title: 'Back as it was.', line: 'The scrap is in your stores again.' })) backOne(); } })];
  }
  if (room.wrecked) return [top, note('Raiders wrecked it. Nothing works in here.', 'bad'), mendAct(id), changeAct(id)];
  if (!room.lit) return [top, dark(id), changeAct(id)];
  return [top, lit(id, room, def), changeAct(id)];
}

// ------------------------------------------------------------- a dark room ---

function dark(id) {
  const s = ui.state, room = roomNow(id), def = getRoom(room.type), a = light(s, id), who = (a.who || []).map((x) => s.people[x]);
  const knowsThief = room.thief && (s.lessons.done.thief || s.lessons.now === 'thief');
  // Power is not spoken of before the player has met it.
  const uses = s.shown.power && powerFor(room), moves = would(a).filter((c) => !(uses && c.key === 'power' && c.to >= 0)); // it is in the line above them
  const says = ['Free.', who.length ? `${people(who.length)} ${who.length === 1 ? 'goes' : 'go'} in.` : '', uses ? `Uses ${uses} power.` : ''].filter(Boolean).join(' ');
  return [
    knowsThief ? note('Somebody is hiding in here. Light it and they run.', 'bad') : null,
    who.length ? el('div.workers.come', { role: 'img', 'aria-label': `${names(who.map((p) => p.firstName))} would go in` }, who.map((p) => worker(p, s, room.type))) : null,
    act('Light it', {
      id: 'light', off: a.ok ? '' : a.why, sub: a.ok ? [el('span.act-line', says), turns(moves, watch(room.type))] : null,
      onclick: () => {
        const answer = light(ui.state, id), n = answer.who?.length || 0;
        if (choose(answer, { title: `${theIs(def)} lit.${n ? ` ${people(n)} went in.` : ''}`, first: watch(room.type), sound: 'restore' })) { ui.renderer.focusRoom(roomNow(id)); backOne(); }
      },
    }),
    a.needs === 'power' ? wayOut(pointAt(s, 'generator_hall', 'plain')) : a.needs === 'people' ? wayOut(morePeople(s)) : null,
  ];
}
const wayOut = ({ why, button }) => [why ? note(why) : null, button];

/** Everybody is doing something that matters: where another pair of hands could come from. */
function morePeople(s) {
  const asleep = s.silo.floors.find((f) => f.open && f.asleep && !f.lodgers), beds = reckon(s).freeBeds;
  if (asleep && beds > 0) return { why: `${asleep.asleep === 1 ? '1 person is' : `${asleep.asleep} people are`} asleep on level ${asleep.n}.`, button: act('Wake them up', { id: 'show', kind: 'plain', onclick: () => openLevel(asleep.n) }) };
  if (beds <= 0) { const p = pointAt(s, 'residences', 'plain'); return { why: `Nobody new can come, because the beds are full. ${p.why}`, button: p.button }; }
  const homes = s.lessons.done.family && Object.values(s.silo.rooms).find((r) => r.type === 'residences' && r.lit);
  if (homes) return { why: `You have ${many(beds, 'free bed')}. A family could fill one.`, button: act('Go to the Homes', { id: 'show', kind: 'plain', onclick: () => openRoom(homes.id) }) };
  return { why: 'Somebody has to leave another room first.', button: s.shown.people ? act('See everybody', { id: 'show', kind: 'plain', onclick: () => openPanel('people') }) : null };
}

// -------------------------------------------------------------- a lit room ---

function lit(id, room, def) {
  const s = ui.state;
  if (!def.crew) return [flat(room, def), betterAct(id)];
  // Its people first, whatever else is wrong with it.
  const crew = room.staff.map((x) => s.people[x]).filter(Boolean), gaps = placesIn(room) - room.staff.length;
  const row = crewRow(crew, s, room, gaps);
  if (reckon(s).dark.has(id)) { const p = pointAt(s, 'generator_hall'); return [row, note(`There is no power for it, so nothing happens in here. ${p.why}`, 'bad'), p.button]; }

  // A squad is worth more than its people: guns and fights won count too. One number, wherever it is shown.
  const squad = room.type === 'barracks' && squads(s).find((x) => x.id === id), all = working(s, room).all;
  const figure = squad ? squad.who.length && does('barracks', squad.strength) : all && does(room.type, all);
  const better = crew.length ? betterAct(id) : null; // of no use to an empty room
  return [
    row,
    figure ? el('button.room-does', { type: 'button', onclick: () => (squad ? openStrength(id) : openRoomSum(id)) }, el('b', upper(figure)), el('u', 'Why?')) : note('Nobody works in here yet.', 'close'),
    extras(room),
    gaps > 0 ? act('Put somebody here', { id: 'pick', kind: crew.length && better?.classList.contains('main') ? 'plain' : 'main', sub: `${many(gaps, 'empty place')}. You choose who.`, onclick: () => openPicker(id) }) : null,
    better,
  ];
}

/** Rooms nobody works in: what they give, in a line. */
function flat(room, def) {
  const s = ui.state, r = reckon(s), n = Math.round(working(s, room).all);
  if (room.type === 'residences') {
    const hurt = hurtPeople(s), homes = families(s);
    return [
      el('div.room-does', el('b', many(n, 'bed')), el('span', r.freeBeds > 0 ? `${r.freeBeds} free in the silo` : 'None free in the silo')),
      s.families.length ? note(s.families.length === 1 ? '1 bed is kept for a baby on the way.' : `${s.families.length} beds are kept for babies on the way.`) : null,
      s.shown.people && nobodyComes(s) ? note(nobodyComes(s), 'close') : null,
      hurt.length ? el('div.in-bed', hurt.slice(0, 6).map((p) => faceOf(p, s, { title: `${p.firstName}, hurt`, onclick: () => openPerson(p.id) })), el('span', `${people(hurt.length)} hurt, in bed`)) : null,
      ...homes,
    ];
  }
  if (room.type === 'storage_depot') return el('div.room-does', el('b', `Holds ${n} more`), el('span', `${r.cap} of each thing in all`));
  // The door.
  const d = atDoor(s);
  return [
    d ? el('div.at-the-door', faceOf(d.person, s), el('p', `${legendName(d.legend)}, is at your door.`)) : null,
    d ? act('Meet them', { id: 'meet', onclick: openMeet }) : null,
    s.raids.coming ? [coming(s), s.shown.squads ? act('See your squads', { kind: d ? 'plain' : 'main', onclick: () => openPanel('squads') }) : null] : d ? null : note(s.trips.length ? 'A squad is out. They come home through here.' : 'All quiet outside.'),
    s.shown.world ? act('Look outside', { kind: 'plain', onclick: () => openPanel('world') }) : null,
  ];
}

/** Somewhere else this room leads: a row, so that the buttons are only ever about the room. */
const way = (icon, title, line, onclick) => el('button.choice.way', { type: 'button', onclick }, el('span.icon-tile', emblem(icon, 32)), el('span.choice-words', el('b', title), line ? el('span', line) : null), emblem('chevron', 20));
/** What one of the few adds to a kind of room without standing in it. */
const helps = (s, id, text) => (legendHere(s, id) ? note(`${legendName(getLegend(id))}, ${text}`, 'gold') : null);

/** What some rooms open onto, or count for. */
function extras(room) {
  const s = ui.state, r = reckon(s);
  if (room.type === 'barracks') {
    const q = squads(s).find((x) => x.id === room.id);
    return q && s.shown.squads ? way('squad', upper(squadName(q)), `${whereIs(s, q)}.`, () => openPanel('squads')) : null;
  }
  if (room.type === 'laboratory') {
    const now = study.now(s);
    return [helps(s, 'reader', `adds ${BAL.legends.study} more.`),
      s.shown.research ? now ? way('research', now.name, now.stopped ? 'Stopped, because nobody is working on it.' : `${many(now.days, 'more day', 'more days')}.`, () => openPanel('research')) : way('research', 'Pick something to research', 'The people in here have nothing to work on.', () => openPanel('research')) : null];
  }
  if (room.type === 'radio_room' && s.shown.world) return way('radio', 'Other silos', 'Talk to them and swap with them.', () => openPanel('world', { tab: 'silos' }));
  if (room.type === 'cafeteria' && r.meals) return [helps(s, 'cook', `cooks ${BAL.legends.meals} more.`), note(`${r.meals >= r.people ? 'There are hot meals for everybody.' : `Hot meals for ${Math.floor(r.meals)} of the ${r.people} people here.`}${s.shown.mood ? ` The silo is ${moodOf(s).word.toLowerCase()}.` : ''}`)];
  if (room.type === 'clinic' && hurtPeople(s).length) return [note(`${hurtPeople(s).length === 1 ? 'One person is' : `${hurtPeople(s).length} people are`} hurt. You have ${Math.floor(s.stores.medicine)} medicine.`), helps(s, 'surgeon', 'has them up in a day.')];
  if (room.type === 'armory' && s.shown.squads && squads(s).length) { const all = squads(s), n = all.filter((q) => q.armed).length; return note(n >= all.length ? 'Every squad of yours has better guns.' : `${n} of your ${all.length} squads ${n === 1 ? 'has' : 'have'} better guns.`); }
  if (room.type === 'sheriffs_office') return note(Object.values(s.silo.rooms).some((x) => x.thief) ? 'They are looking for a thief now.' : 'Nobody is hiding, as far as they know.');
  return null;
}

// ------------------------------------------------------------- the changes ---

function mendAct(id) {
  const a = mend(ui.state, id), def = getRoom(roomNow(id).type);
  return act('Mend it', { id: 'mend', cost: { scrap: a.cost }, off: a.ok ? '' : a.why, sub: turns(would(a), watch(def.id)), onclick: () => { if (choose(mend(ui.state, id), { title: `The ${def.name} ${def.many ? 'work' : 'works'} again.`, first: watch(def.id), sound: 'restore' })) backOne(); } });
}

/** One rank up. Not before scrap has been met, and research is not spoken of before that has. */
function betterAct(id) {
  const s = ui.state, room = roomNow(id), def = getRoom(room.type), next = room.rank + 1;
  if (def.fixed || next > 3 || !s.shown.scrap) return null;
  const a = raise(s, id);
  if (!s.shown.research && !a.actions.length) return null;
  const moved = turns(would(a), watch(room.type));
  return act('Make it better', {
    id: 'raise', kind: a.ok && moved.length && s.lessons.now !== 'refit' ? 'main' : 'plain', cost: { scrap: a.cost }, off: a.ok ? '' : a.why,
    sub: moved.length ? [moved, def.crew ? el('span.act-line', 'Nobody extra needed.') : null] : 'It would change nothing today.',
    onclick: () => { if (choose(raise(ui.state, id), { title: `The ${def.name} on level ${room.floor} ${def.many ? 'are' : 'is'} better.`, first: watch(room.type), line: 'Whoever works there will do more.', sound: 'complete' })) backOne(); },
  });
}

function changeAct(id) {
  const s = ui.state, room = roomNow(id);
  if (getRoom(room.type).fixed || !(s.lessons.done.refit || s.lessons.now === 'refit' || s.stats.refits)) return null;
  return act('Turn it into another room', { id: 'change', kind: s.lessons.now === 'refit' ? 'main' : 'plain', onclick: () => openChange(id) });
}

/** Every room this one could be, what it would do for you, and one price for all of them. */
export function openChange(id) {
  let pick = null;
  return openSheet('change', (sheet) => {
    const s = ui.state, room = roomNow(id), was = getRoom(room.type), list = refitChoices(s, room), ready = soonText(s.clock, BAL.silo.refitShifts);
    const chosen = pick && getRoom(pick), a = pick ? refit(s, id, pick) : null;
    return [
      head('Turn it into', `The ${was.name} on level ${room.floor}. Any of these costs ${refitCost(room)} scrap.`),
      el('div.choices', list.map((type) => {
        const def = ROOMS[type];
        return el(`button.choice${pick === type ? '.picked' : ''}`, { type: 'button', 'aria-pressed': pick === type ? 'true' : 'false', onclick: () => { pick = type; sheet.refresh(); } },
          roomThumb({ type, width: room.width, rank: 1, lit: true }), el('span.choice-words', el('b', def.name), el('span', def.line)));
      })),
      el('div.sheet-foot', act(chosen ? `Make it ${chosen.many ? chosen.name : aA(chosen.name)}` : 'Pick a room', {
        id: 'refit', cost: { scrap: refitCost(room) }, off: !chosen ? 'Tap one to see what it would change.' : a.ok ? '' : a.why, sub: a ? [turns(would(a), watch(pick), 2), el('span.act-line', `Ready ${ready}.`)] : null,
        onclick: () => { if (choose(refit(ui.state, id, pick), { title: `Work has started on the ${chosen.name}.`, first: watch(pick), line: `Ready ${ready}.`, sound: 'build' })) { sheet.close(); backOne(); } },
      })),
    ];
  }, { label: 'Turn it into another room' });
}

// ---------------------------------------------------------- where it comes from ---

/** Who adds to every room of a kind, by which number of theirs is in sim/reckon.js. */
const HELPER = { recycling: 'tinker', generator_hall: 'stoker' };

/** The room's number as a sum anybody can check. The rows always come to the number shown. */
export function openRoomSum(id) {
  return openSheet('sum', () => {
    const s = ui.state, room = roomNow(id), def = getRoom(room.type), w = working(s, room), crew = crewOf(s, room).slice(0, placesIn(room)), extra = extraFrom(s, room.type), parts = [];
    for (const p of crew) { const n = starsAt(p, room.type); parts.push({ n: shareOf(s, room, p) - extra, text: `${p.firstName}, ${n ? many(n, 'star') : 'not good at this'}`, onclick: () => openPerson(p.id) }); }
    if (extra && crew.length) parts.push({ n: extra * crew.length, text: s.research.done.filter((x) => RESEARCH[x]?.more?.[room.type]).map((x) => RESEARCH[x].name).join(' and ') });
    if (w.legend) { const l = LEGENDS.find((x) => x.id === HELPER[room.type]); parts.push({ n: w.legend, text: l ? legendName(l) : 'Somebody everybody has heard of' }); }
    if (w.rank) parts.push({ n: w.rank, text: room.rank > 2 ? 'A better room, twice' : 'A better room' });
    let total = w.all;
    if (reckon(s).dark.has(id)) { parts.push({ n: -total, text: 'No power' }); total = 0; }
    const best = shareOf(s, room, { talent: def.talent, stars: 5 });
    return [head(def.name, parts.length ? '' : 'Nobody is working in here.', { where: `level ${room.floor}` }), sum(parts, total, { power: ' power', undefined: '' }[def.makes] ?? ' a day'),
      room.type === 'sheriffs_office' ? note(`It takes ${BAL.thieves.searchFor} to find a thief.`) : null,
      crew.every((p) => starsAt(p, room.type) === 5) && crew.length ? null : note(`Somebody with 5 stars does ${best}. They earn stars by working here.`)];
  }, { label: 'Why' });
}

export { watch };
