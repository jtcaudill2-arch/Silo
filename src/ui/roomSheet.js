/**
 * roomSheet.js: one room. What it does, who is in it, and what you could do
 * about it. Every button says what it would change before it is pressed.
 */
import { BAL } from '../config/balance.js';
import { getRoom, ROOMS } from '../data/rooms.js';
import { RESEARCH } from '../data/research.js';
import { getEnemy } from '../data/enemies.js';
import { getSilo } from '../data/silos.js';
import { light, lightCost, refit, refitCost, refitChoices, undoRefit, raise, mend } from '../sim/build.js';
import { reckon, working, placesIn, isBusy, helper, shareOf, crewOf, has, moodOf } from '../sim/reckon.js';
import { freePeople, bestFor, hurtPeople } from '../sim/people.js';
import { squads, squadName, upper } from '../sim/fights.js';
import * as study from '../sim/research.js';
import { el, openSheet, topSheet, closeSheets, head, act, turns, faceOf, note, bar, dots, price, roomThumb, sum, emblem } from './kit.js';
import { ui, choose, would } from './ctx.js';
import { does, many, people, whenText, label, aA, theIs } from './words.js';
import { openPicker, openPerson } from './people.js';
import { openLevel } from './levelSheet.js';
import { openStrength } from './squads.js';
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
  const top = head(def.name, def.line, { where: `level ${room.floor}`, right: s.research.done.includes('home_2') && room.lit && !def.fixed ? dots(room.rank, 3) : null });
  if (floor.lodgers) return [top, note(`${floor.lodgers.count} ${getEnemy(floor.lodgers.id).name.toLowerCase()} live on this level. Nothing here is any use to you until they go.`, 'bad'), act('See level ' + room.floor, { onclick: () => openLevel(room.floor) })];
  if (isBusy(s, room)) {
    const share = (s.clock.cycle + s.clock.tickOfCycle / BAL.time.TICKS_PER_CYCLE - room.busySince) / Math.max(1, room.busyUntil - room.busySince);
    return [top, note(`The crew is turning this into ${aA(def.name)}. It is ready ${whenText(s.clock, room.busyUntil)}.`), bar(share),
      act('Change it back', { id: 'undo', kind: 'plain', sub: `You get your ${room.was?.paid ?? 0} scrap back.`, onclick: () => { if (choose(undoRefit(ui.state, id), { title: 'Back as it was.', line: 'The scrap is in your stores again.' })) closeSheets(); } })];
  }
  if (room.wrecked) return [top, note('Raiders wrecked it. Nothing works in here.', 'bad'), mendAct(id), changeAct(id)];
  if (!room.lit) return [top, dark(id), changeAct(id)];
  return [top, lit(id, room, def), betterAct(id), changeAct(id)];
}

// ------------------------------------------------------------- a dark room ---

/** The very first room: the player says who goes in, so lighting it does not. */
const leaveEmpty = () => !ui.state.lessons.done.crew;

function dark(id) {
  const s = ui.state, room = roomNow(id), def = getRoom(room.type);
  const a = light(s, id, { crew: !leaveEmpty() });
  const goes = a.actions.filter((x) => x.type === 'PLACE').length, moved = would(a);
  const knowsThief = room.thief && (s.lessons.done.thief || s.lessons.now === 'thief');
  return [
    knowsThief ? note('Somebody is hiding in here. Light it and they run.', 'bad') : null,
    act('Light it', {
      id: 'light', cost: { scrap: lightCost(room), ...(def.makes === 'power' || !s.shown.power ? {} : { power: room.width }) }, off: a.ok ? '' : a.why, sub: leaveEmpty() ? 'Then you choose who works in it.' : turns(moved, watch(room.type)),
      onclick: () => {
        const answer = light(ui.state, id, { crew: !leaveEmpty() });
        const empty = def.crew && !answer.actions.some((x) => x.type === 'PLACE');
        if (choose(answer, { title: `${theIs(def)} lit.${empty ? ' Now it needs people.' : ''}`, first: watch(room.type), line: !def.crew || empty ? '' : `${people(answer.actions.filter((x) => x.type === 'PLACE').length)} went in.`, sound: 'restore' })) { ui.renderer.focusRoom(roomNow(id)); if (leaveEmpty()) topSheet()?.refresh(); else closeSheets(); }
      },
    }),
    a.ok && def.crew && !leaveEmpty() ? note(goes ? `${people(goes)} will go in.` : a.note, goes ? '' : 'close') : null,
  ];
}

// -------------------------------------------------------------- a lit room ---

function lit(id, room, def) {
  const s = ui.state, r = reckon(s), idle = r.dark.has(id);
  const out = [];
  if (idle) out.push(note('No power today, so nothing happens in here. Make more, or this stays dark.', 'bad'));
  if (!def.crew) return [...out, ...flat(room, def)];

  const crew = crewOf(s, room), places = placesIn(room), gaps = places - room.staff.length, w = working(s, room);
  const some = w.all && !idle;
  // A squad is worth more than its people: guns, fights won and the room next door count too. One number, wherever it is shown.
  const squad = room.type === 'barracks' && squads(s).find((x) => x.id === id);
  const figure = squad ? does('barracks', squad.strength) : some ? does(room.type, w.all * (r.hungry && def.makes && def.makes !== 'power' ? BAL.work.hungry : 1)) : '';
  out.push(el(`div.crew${places > 4 ? '.many' : ''}`,
    el('div.crew-faces',
      crew.map((p) => faceOf(p, s, { cls: p.talent === def.talent ? '.good' : '', title: `${p.firstName} ${p.lastName}`, onclick: () => openPerson(p.id) })),
      Array.from({ length: Math.max(0, gaps) }, () => el('button.gap', { type: 'button', 'aria-label': 'Send somebody', onclick: () => openPicker(id) }, '+'))),
    some ? el('button.figure', { type: 'button', onclick: () => (squad ? openStrength(id) : openRoomSum(id)) }, el('b', figure), el('span', 'Why?')) : null));
  const next = helper(s, room);
  if (next) out.push(note(`The ${getRoom(next.type).name} next door is helping.`, 'good'));
  out.push(...extras(room, def));

  const free = freePeople(s).length, n = Math.min(gaps, free);
  if (gaps > 0 && n) {
    const send = () => ({ ok: true, actions: bestFor(ui.state, def.talent, n).map((p) => ({ type: 'PLACE', who: p.id, room: id })) });
    const a = send();
    // The first time, the player picks who goes.
    if (leaveEmpty()) out.push(act('Choose who goes', { id: 'pick', sub: `${people(free)} ${free === 1 ? 'is' : 'are'} free.`, onclick: () => openPicker(id) }));
    else out.push(act(`Send ${people(n)}`, { id: 'send', sub: turns(would(a), watch(room.type)), onclick: () => choose(send(), { title: `${people(n)} went in.`, first: watch(room.type) }) }));
  } else if (gaps > 0) out.push(act('Move somebody here', { id: 'pick', kind: 'plain', sub: 'Nobody is free. They would leave another room.', onclick: () => openPicker(id) }));
  return out;
}

/** Rooms nobody works in: what they give, in a line. */
function flat(room, def) {
  const s = ui.state, r = reckon(s), n = Math.round(working(s, room).all);
  if (room.type === 'residences') {
    const hurt = hurtPeople(s).slice(0, 6);
    return [
      el('div.crew', el('div.crew-words', r.freeBeds > 0 ? `${many(r.freeBeds, 'bed is', 'beds are')} free. New people come while there are.` : 'Every bed in the silo is taken.'), el('span.figure', el('b', many(n, 'bed')))),
      hurt.length ? el('div.crew-faces.small', hurt.map((p) => faceOf(p, s, { title: `${p.firstName}, hurt`, onclick: () => openPerson(p.id) })), el('span.crew-words', `${people(hurtPeople(s).length)} hurt, in bed`)) : null,
    ];
  }
  if (room.type === 'storage_depot') return [el('div.crew', el('div.crew-words', `Your stores hold ${r.cap} of each thing.`), el('span.figure', el('b', `+${n}`)))];
  // The door.
  const raid = s.raids.coming, out = [];
  if (raid) out.push(note(`${raid.count} raiders from ${getSilo(raid.from).name} will be here ${raid.day <= s.clock.day ? 'this evening' : 'tomorrow evening'}.`, 'bad'), act('See your squads', { onclick: () => openPanel('squads') }));
  else out.push(note(s.trips.length ? 'A squad is out. They come home through here.' : 'All quiet outside.'));
  if (s.shown.world) out.push(act('Look outside', { kind: 'plain', onclick: () => openPanel('world') }));
  return out;
}

/** What some rooms open onto. */
function extras(room, def) {
  const s = ui.state;
  if (room.type === 'barracks') {
    const q = squads(s).find((x) => x.id === room.id);
    if (!q) return [];
    return [note(q.away ? `${upper(squadName(q.name))} are out.` : `${upper(squadName(q.name))} live here.`), s.shown.squads ? act('See your squads', { kind: 'plain', onclick: () => openPanel('squads') }) : null];
  }
  if (room.type === 'laboratory' && s.shown.research) {
    const now = study.now(s);
    return [now ? el('div.studying', note(`${now.name}: ${now.stopped ? 'stopped, nobody is working on it' : `${many(now.days, 'more day', 'more days')}`}.`), bar(now.done)) : null,
      act(now ? 'See the research' : 'Pick something to research', { kind: now ? 'plain' : 'main', onclick: () => openPanel('research') })];
  }
  if (room.type === 'radio_room' && s.shown.world) return [act('Talk to other silos', { kind: 'plain', onclick: () => openPanel('world', { tab: 'silos' }) })];
  if (room.type === 'cafeteria' && s.shown.mood) return [note(`The silo is ${moodOf(s).word.toLowerCase()}.`)];
  if (room.type === 'sheriffs_office') {
    const n = Object.values(s.silo.rooms).filter((x) => x.thief).length;
    return [note(n ? 'They are looking for a thief.' : 'Nobody is hiding, as far as they know.')];
  }
  return [];
}

// ------------------------------------------------------------- the changes ---

function mendAct(id) {
  const a = mend(ui.state, id), def = getRoom(roomNow(id).type);
  return act('Mend it', { id: 'mend', cost: { scrap: a.cost }, off: a.ok ? '' : a.why, sub: turns(would(a), watch(roomNow(id).type)), onclick: () => { if (choose(mend(ui.state, id), { title: `The ${def.name} works again.`, first: watch(def.id), sound: 'restore' })) closeSheets(); } });
}

/** Rank 2 and 3, once the research for them is done. */
function betterAct(id) {
  const s = ui.state, room = roomNow(id), def = getRoom(room.type), next = room.rank + 1;
  if (def.fixed || !has(s, 'home_2') || next > 3) return null;
  const a = raise(s, id), needs = Object.values(RESEARCH).find((x) => x.rank === next);
  if (!has(s, needs.id)) return null;
  return act(`Raise it to rank ${next}`, { id: 'raise', kind: 'plain', cost: { scrap: a.cost }, off: a.ok ? '' : a.why, sub: turns(would(a), watch(room.type)), onclick: () => { if (choose(raise(ui.state, id), { title: `The ${def.name} is rank ${next}.`, first: watch(room.type), sound: 'complete' })) closeSheets(); } });
}

function changeAct(id) {
  const s = ui.state, room = roomNow(id);
  if (getRoom(room.type).fixed || !(s.lessons.done.refit || s.lessons.now === 'refit' || s.stats.refits)) return null;
  return act('Turn it into another room', { id: 'change', kind: ui.state.lessons.now === 'refit' ? 'main' : 'plain', onclick: () => openChange(id) });
}

/** Every room this one could be, what it would do for you, and one price for all of them. */
export function openChange(id) {
  let pick = null;
  return openSheet('change', (sheet) => {
    const s = ui.state, room = roomNow(id), was = getRoom(room.type), list = refitChoices(s, room);
    const chosen = pick && getRoom(pick), a = pick ? refit(s, id, pick) : null;
    return [
      head('Turn it into', `The ${was.name} on level ${room.floor}. It costs ${refitCost(room)} scrap whatever you pick, and is ready ${whenText(s.clock, s.clock.cycle + BAL.silo.refitShifts)}.`),
      el('div.choices', list.map((type) => {
        const def = ROOMS[type], friend = friendHere(room, type);
        return el(`button.choice${pick === type ? '.picked' : ''}`, { type: 'button', 'aria-pressed': pick === type ? 'true' : 'false', onclick: () => { pick = type; sheet.refresh(); } },
          roomThumb({ type, width: room.width, rank: 1, lit: true }), el('span.choice-words', el('b', def.name), el('span', def.line), friend ? el('span.good', `The ${friend} next door would help.`) : null));
      })),
      el('div.sheet-foot', act(chosen ? `Make it ${aA(chosen.name)}` : 'Pick a room', {
        id: 'refit', cost: { scrap: refitCost(room) }, off: !chosen ? 'Tap one to see what it would change.' : a.ok ? '' : a.why, sub: a ? turns(would(a), watch(pick), 2) : null,
        onclick: () => { if (choose(refit(ui.state, id, pick), { title: `Work has started on the ${chosen.name}.`, first: watch(pick), line: `It is ready ${whenText(ui.state.clock, ui.state.clock.cycle + BAL.silo.refitShifts)}.`, sound: 'build' })) closeSheets(); },
      })),
    ];
  }, { label: 'Turn it into another room' });
}

function friendHere(room, type) {
  const want = getRoom(type).friend, slots = ui.state.silo.floors[room.floor - 1].slots;
  const next = [slots[room.slot - 1], slots[room.slot + room.width]].map((id) => ui.state.silo.rooms[id]).find((r) => r && r.type === want && r.lit && !r.wrecked);
  return next ? getRoom(next.type).name : '';
}

// ---------------------------------------------------------- where it comes from ---

/** The room's number as a sum anybody can check. */
export function openRoomSum(id) {
  return openSheet('sum', () => {
    const s = ui.state, room = roomNow(id), def = getRoom(room.type), w = working(s, room), parts = [];
    const crew = crewOf(s, room);
    for (const p of crew) parts.push({ n: shareOf(s, room, p), text: p.talent === def.talent ? `${p.firstName}, good at this` : p.firstName });
    const next = helper(s, room);
    if (w.friend) parts.push({ n: w.friend, text: `Help from the ${getRoom(next.type).name} next door` });
    if (w.rank) parts.push({ n: w.rank, text: `Rank ${room.rank}` });
    const r = reckon(s);
    let total = w.all;
    if (r.dark.has(id)) { parts.push({ n: -total, text: 'No power' }); total = 0; }
    else if (r.hungry && def.makes && def.makes !== 'power') { parts.push({ n: -total / 2, text: 'People are hungry or thirsty' }); total /= 2; }
    const best = shareOf(s, room, { talent: def.talent });
    return [head(def.name, parts.length ? '' : 'Nobody is working in here.'), sum(parts, total, def.makes && def.makes !== 'power' ? ' a day' : ''),
      crew.some((p) => p.talent !== def.talent) || !crew.length ? note(`Somebody good at this does ${Math.round(best)}.`) : null];
  }, { label: 'Why' });
}

export { watch, label, price, emblem };
