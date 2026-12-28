/**
 * levelSheet.js: a level. What is behind a door and what it costs, who is
 * asleep there, and who has moved in.
 */
import { BAL } from '../config/balance.js';
import { getRoom } from '../data/rooms.js';
import { getEnemy, KINDS } from '../data/enemies.js';
import { levelPlan, asleepOn } from '../data/levels.js';
import { open as openDoor, nextLevel, levelCost, wake } from '../sim/build.js';
import { reckon } from '../sim/reckon.js';
import { clear as fightFor, invite } from '../sim/thieves.js';
import { squadsHome, strengthOf } from '../sim/fights.js';
import { el, openSheet, closeSheets, head, act, turns, note, bar, roomThumb } from './kit.js';
import { ui, choose, would } from './ctx.js';
import { people, whenText, does, many } from './words.js';
import { openRoom } from './roomSheet.js';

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
    head(`Level ${n}`, floor.asleep ? `${people(floor.asleep)} asleep here since the silo was shut.` : ''),
    floor.asleep ? sleepers(n) : null,
    el('div.choices', rooms.map((r) => el('button.choice', { type: 'button', onclick: () => openRoom(r.id) }, roomThumb(r), el('span.choice-words', el('b', getRoom(r.type).name), el('span', r.wrecked ? 'Wrecked' : !r.lit ? 'Dark' : getRoom(r.type).line))))),
  ];
}

/** The next door down, or one below it. */
function sealed(n) {
  const s = ui.state, next = nextLevel(s), dig = s.silo.digging;
  if (dig?.floor === n) {
    const share = (s.clock.cycle + s.clock.tickOfCycle / BAL.time.TICKS_PER_CYCLE - dig.since) / Math.max(1, dig.until - dig.since);
    return [head(`Level ${n}`, `The crew is cutting the door open. They will be through ${whenText(s.clock, dig.until)}.`), bar(share)];
  }
  if (n !== next) return [head(`Level ${n}`, `Sealed and dark. Level ${next} comes first.`), act(`See level ${next}`, { kind: 'plain', onclick: () => { closeSheets(); openLevel(next); } })];
  const a = openDoor(s), plan = levelPlan(n, s.meta.seed), asleep = asleepOn(n, s.meta.seed), shifts = BAL.silo.digShifts.find(([to]) => n <= to)[1];
  return [
    head(`Level ${n}`, 'Behind the door, by the old plans:'),
    el('div.behind', plan.map((r) => el('span.behind-room', roomThumb({ ...r, lit: false, rank: 1 }, 'thumb', 92, 60), el('b', getRoom(r.type).name), s.met[r.type] ? null : el('i', 'New')))),
    asleep ? note(`${people(asleep)} ${asleep === 1 ? 'is' : 'are'} asleep down there.`, 'good') : null,
    act(`Open level ${n}`, {
      id: 'open', cost: { scrap: levelCost(n) }, off: a.ok ? '' : a.why, sub: `The crew will be through ${whenText(s.clock, s.clock.cycle + shifts)}. Rooms there start dark.`,
      onclick: () => { if (choose(openDoor(ui.state), { title: `The crew is cutting level ${n} open.`, line: `They will be through ${whenText(ui.state.clock, ui.state.clock.cycle + shifts)}.`, sound: 'excavate' })) closeSheets(); },
    }),
  ];
}

function sleepers(n) {
  const s = ui.state, a = wake(s, n), floor = s.silo.floors[n - 1], count = a.actions[0]?.count || 0, free = Math.max(0, reckon(s).freeBeds);
  return act(count && count < floor.asleep ? `Wake ${count} of them` : floor.asleep === 1 ? 'Wake them' : `Wake all ${floor.asleep}`, {
    id: 'wake', off: a.ok ? '' : a.why, sub: turns(would(a), 'freeBeds', 3),
    onclick: () => { if (choose(wake(ui.state, n), { title: `${people(count)} woke up.`, first: 'freeBeds', line: `${many(free, 'bed')} were free.`, sound: 'birth' })) closeSheets(); },
  });
}

/** Somebody already lives here. */
function lodgers(n, floor) {
  const s = ui.state, l = floor.lodgers, who = getEnemy(l.id), ours = squadsHome(s), us = Math.round(strengthOf(s, ours).strength);
  const talk = invite(s, n), fight = fightFor(s, n);
  if (!s.flags.metLodgers) queueMicrotask(() => ui.store.dispatch({ type: 'FLAG', flags: { metLodgers: true } }));
  return [
    head(`Level ${n}`, l.story),
    el('div.versus', el('span', el('b', String(us)), 'you'), el('span', el('b', String(l.strength)), who.name.replace(/^the /, ''))),
    note(`${KINDS[who.kind].line} ${floor.asleep ? `${people(floor.asleep)} are asleep behind them.` : ''}`),
    l.id === 'squatters' ? act(`Ask them up to live with you`, { id: 'invite', off: talk.ok ? '' : talk.why, sub: turns(would(talk), 'freeBeds', 2), onclick: () => { if (choose(invite(ui.state, n), { title: `${people(talk.count)} moved in.`, first: 'freeBeds', sound: 'birth' })) closeSheets(); } }) : null,
    act('Fight for it', { id: 'clear', kind: l.id === 'squatters' ? 'plain' : 'main', off: fight.ok ? '' : fight.why, sub: 'Everybody at home in a squad goes. You choose how.', onclick: () => { const a = fightFor(ui.state, n); closeSheets(); choose(a, { quiet: true }); } }),
    note('Or leave them be. They stay on their own level.'),
  ];
}

export { does };
