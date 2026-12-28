/**
 * levelSheet.js: a level. What is behind a door and what it costs, who is
 * asleep there, and who has moved in.
 */
import { BAL } from '../config/balance.js';
import { getRoom, SUPPLIES, TALENTS } from '../data/rooms.js';
import { getEnemy, KINDS } from '../data/enemies.js';
import { getLegend, legendName } from '../data/legends.js';
import { levelPlan } from '../data/levels.js';
import { open as openDoor, nextLevel, levelCost, wake } from '../sim/build.js';
import { reckon, working, extraFrom, placesIn } from '../sim/reckon.js';
import { behind } from '../sim/behind.js';
import { shutDoor } from '../sim/fixes.js';
import { everybody, canWork, legendHere } from '../sim/people.js';
import { clear as fightFor, invite, lodgersOn } from '../sim/thieves.js';
import { squadsHome, strengthOf } from '../sim/fights.js';
import { drawSleeperPod } from '../render/scene.js';
import { el, openSheet, closeSheets, backOne, head, act, turns, note, bar, roomThumb, emblem, framed } from './kit.js';
import { canvas } from './pictures.js';
import { ui, choose, would } from './ctx.js';
import { people, does, many, PICS } from './words.js';
import { soonText } from './today.js';
import { openRoom } from './roomSheet.js';
import { pointAt } from './squads.js';
import { openPanel } from './nav.js';

export function openLevel(n) {
  ui.renderer.focusFloor(n);
  ui.renderer.point(null);
  return openSheet('level', () => build(n), { label: `Level ${n}` });
}

function build(n) {
  const s = ui.state, floor = s.silo.floors[n - 1];
  if (!floor.open) return sealed(n);
  if (floor.lodgers) return lodgers(n, floor);
  const rooms = [...new Set(floor.slots.filter((x) => x != null))].map((id) => s.silo.rooms[id]);
  return [
    head(`Level ${n}`, floor.asleep ? '' : 'Everything on this level is yours.'),
    floor.asleep ? sleepers(n) : null,
    el('div.choices', rooms.map((r) => el('button.choice', { type: 'button', onclick: () => openRoom(r.id) }, roomThumb(r), el('span.choice-words', el('b', getRoom(r.type).name), el('span', stateOf(s, r))), emblem('chevron', 20)))),
  ];
}

/** A room on an open level, in one line. */
function stateOf(s, r) {
  const def = getRoom(r.type), all = working(s, r).all;
  if (def.fixed) return def.line;
  if (r.wrecked) return 'Wrecked.';
  if (!r.lit) return def.crew ? `Dark. ${many(placesIn(r), 'job')} in here.` : 'Dark.';
  if (r.busyUntil) return `Ready ${soonText(s.clock, r.busyUntil - s.clock.cycle)}.`;
  if (reckon(s).dark.has(r.id)) return 'No power.';
  const what = does(r.type, all), text = what && all ? `${what[0].toUpperCase()}${what.slice(1)}.` : '';
  return def.crew ? r.staff.length ? `${text} ${r.staff.length} of ${placesIn(r)} people.` : 'Nobody works in here.' : text;
}

// ----------------------------------------------------------- a sealed door ---

/** People asleep in their berths, side by side, as they stand on the level itself. */
const berthPicture = (n) => framed(`berths ${n}`, 'berths', () => canvas(n * 30 + 8, 58, '', (ctx) => {
  ctx.scale(2.1, 2.1);
  for (let i = 0; i < n; i++) drawSleeperPod(ctx, { x: (19 + i * 30) / 2.1, foot: 26.6, i });
  return true;
}));

/** What is yours as soon as the door is open: people first, or things. */
function finds(b) {
  if (b.asleep) return el('div.find.asleep', berthPicture(b.asleep), el('div', el('b', people(b.asleep)), el('span', 'asleep, waiting to be woken')));
  if (b.find) return el('div.find', ...Object.entries(b.find).map(([k, n]) => el('div.find-one', emblem(PICS[k], 40), el('b', `${n} ${SUPPLIES[k].name.toLowerCase()}`))), el('span', 'left behind'));
  return null;
}

/** One room by the old plans: its picture, and whether there is any light in it. */
function planned(s, r) {
  const def = getRoom(r.type), ready = !def.crew;
  return el('span.behind-room', roomThumb({ ...r, lit: ready, rank: 1 }, 'thumb', 108, 66), s.met[r.type] ? null : el('i', 'New'), el('b', def.name),
    ...(ready ? [el('span', does(r.type, r.width * (def.rate + extraFrom(s, r.type)), { short: true })), el('u.lit', 'already lit')] : [el('u', `dark, ${many(r.width * def.crew, 'job')}`)]));
}

/** "You have 2 people good in a fight with no place to work." Somebody whose trade is down there and nowhere up here. */
function trades(s, types) {
  const here = Object.values(s.silo.rooms).filter((r) => getRoom(r.type).crew && !r.wrecked && !s.silo.floors[r.floor - 1].lodgers), said = [];
  for (const t of new Set(types.map((x) => getRoom(x).talent))) {
    const lost = everybody(s).filter((p) => canWork(p) && p.talent === t && getRoom(s.silo.rooms[p.room]?.type)?.talent !== t).length;
    const room = here.filter((r) => getRoom(r.type).talent === t).reduce((n, r) => n + placesIn(r) - r.staff.length, 0);
    if (lost - room > 0) said.push({ n: lost - room, good: TALENTS[t].good.toLowerCase() });
  }
  const best = said.sort((a, b) => b.n - a.n)[0];
  return best ? `You have ${people(best.n)} ${best.good} with no place to work.` : '';
}

/** The next door down, or one below it. */
function sealed(n) {
  const s = ui.state, next = nextLevel(s), dig = s.silo.digging, cutting = dig?.floor === n;
  if (!cutting && n !== next) return [head(`Level ${n}`, `Sealed and dark. Level ${next} comes first.`), act(`See level ${next}`, { kind: 'plain', onclick: () => { closeSheets(); openLevel(next); } })];

  const a = openDoor(s), b = behind(s, n), taken = lodgersOn(s, n), shut = !cutting && shutDoor(s), trade = trades(s, b.dark);
  const shifts = BAL.silo.digShifts.find(([to]) => n <= to)[1], plain = levelCost(n), cost = levelCost(n, s), ready = `Ready ${soonText(s.clock, shifts)}.`;
  const share = cutting && (s.clock.cycle + s.clock.tickOfCycle / BAL.time.TICKS_PER_CYCLE - dig.since) / Math.max(1, dig.until - dig.since);
  return [
    head(`Level ${n}`, cutting ? `The crew is cutting the door open. Ready ${soonText(s.clock, dig.until - s.clock.cycle)}.` : 'What is behind the door:'),
    cutting ? bar(share) : null,
    finds(b),
    el('p.brings', el('b', `+${many(b.beds, 'bed')}`), el('b', `+${many(b.jobs, 'job')}`)),
    el('div.behind', levelPlan(n, s.meta.seed).map((r) => planned(s, r))),
    taken ? note('Somebody is moving about down there. They may not want you.', 'close') : trade ? note(trade, 'good') : null,
    !cutting && cost < plain ? note(`${legendName(getLegend('locksmith'))}, saves you ${plain - cost} scrap.`, 'gold') : null,
    cutting ? null : el('div.sheet-foot',
      act(`Open level ${n}`, {
        id: 'open', cost: { scrap: cost }, off: a.ok ? '' : a.why, sub: ready,
        onclick: () => { if (choose(openDoor(ui.state), { title: `The crew is cutting level ${n} open.`, line: ready, sound: 'excavate' })) closeSheets(); },
      }),
      shut && !a.ok && shut.targets[0] ? (([to]) => act(to.button ? 'Go to Research' : `Go to the ${getRoom(s.silo.rooms[to.room].type).name}`, { id: 'show', kind: 'plain', onclick: () => (to.button ? openPanel(to.button) : openRoom(to.room)) }))(shut.targets) : null),
  ];
}

// ------------------------------------------------------------ an open level ---

function sleepers(n) {
  const s = ui.state, a = wake(s, n), asleep = s.silo.floors[n - 1].asleep, count = a.actions[0]?.count || 0, free = Math.max(0, reckon(s).freeBeds), full = !a.ok && pointAt(s, 'residences', 'plain');
  return [
    el('div.find.asleep', berthPicture(Math.min(6, asleep)), el('div', el('b', people(asleep)), el('span', 'asleep since the silo was shut'))),
    act(!count || count === asleep ? 'Wake them up' : `Wake ${count} of them up`, {
      id: 'wake', off: a.ok ? '' : a.why, sub: a.ok ? [turns(would(a), 'freeBeds', 2), count < asleep ? el('span.act-line', `You have ${many(free, 'free bed')}.`) : null] : null,
      onclick: () => { if (choose(wake(ui.state, n), { title: `${people(count)} woke up.`, first: 'freeBeds', sound: 'birth' })) backOne(); },
    }),
    full ? [full.why ? note(full.why) : null, full.button] : null,
  ];
}

/** Somebody already lives here. */
function lodgers(n, floor) {
  const s = ui.state, l = floor.lodgers, who = getEnemy(l.id), us = Math.round(strengthOf(s, squadsHome(s)).strength);
  const talk = invite(s, n), fight = fightFor(s, n), peaceful = l.id === 'squatters';
  if (!s.flags.metLodgers) queueMicrotask(() => ui.store.dispatch({ type: 'FLAG', flags: { metLodgers: true } }));
  return [
    head(`Level ${n}`, l.story),
    el('div.versus', el('span', el(`b${us >= l.strength ? '.good' : us * 1.5 >= l.strength ? '.close' : '.bad'}`, String(us)), 'Your squads'), el('span', el('b', String(l.strength)), who.name.replace(/^the /, ''))),
    note([KINDS[who.kind].line, floor.asleep ? `${people(floor.asleep)} ${floor.asleep === 1 ? 'is' : 'are'} asleep behind them.` : ''].filter(Boolean).join(' ')),
    peaceful ? act('Ask them up to live with you', { id: 'invite', off: talk.ok ? '' : talk.why, sub: turns(would(talk), 'freeBeds', 2), onclick: () => { if (choose(invite(ui.state, n), { title: `${people(talk.count)} moved in.`, first: 'freeBeds', sound: 'birth' })) closeSheets(); } }) : null,
    act('Fight for it', { id: 'clear', kind: peaceful ? 'plain' : 'main', off: fight.ok ? '' : fight.why, sub: 'Every squad at home goes. You choose how.', onclick: () => { const a = fightFor(ui.state, n); closeSheets(); choose(a, { quiet: true }); } }),
    note('Or leave them be. They stay on their own level.'),
  ];
}
