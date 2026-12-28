/**
 * fights.js: strength, the plan, who wins, and what it costs.
 *
 * A fight waits in `state.fight` until the player has chosen how to fight it.
 * The answer is fixed by the seed and the plan, so watching it again, or
 * closing the game in the middle, never rolls the dice twice.
 *
 *   {id, where, place, who:[ids], enemy:{id, count, strength}, story,
 *    from, trip, floor, rob, take, pay, soft, tactic}
 */
import { BAL } from '../config/balance.js';
import { streamFor } from '../core/rng.js';
import { getEnemy, getTactic, TACTICS, KINDS } from '../data/enemies.js';
import { getSilo } from '../data/silos.js';
import { getRoom } from '../data/rooms.js';
import { getLegend, legendName } from '../data/legends.js';
import { reckon, has, inUse } from './reckon.js';
import { canWork, nameOf, legendHere } from './people.js';

const F = BAL.fight;
const dial = (state) => BAL.difficulty[state.meta.difficulty] || BAL.difficulty.standard;

// ------------------------------------------------------------ the squads ---

/** Every squad: {id, room, name, wins, who, away, armed, strength, parts}. The best armed are the first Barracks from the top. */
export function squads(state) {
  const arms = reckon(state).arms;
  return Object.values(state.silo.rooms)
    .filter((r) => r.type === 'barracks' && inUse(state, r))
    .sort((a, b) => a.floor - b.floor || a.slot - b.slot)
    .map((room, i) => {
      const all = room.staff.map((id) => state.people[id]).filter(Boolean);
      const away = all.find((p) => p.out)?.out ?? null;
      const s = { id: room.id, room, name: state.squads[room.id]?.name || 'Squad', wins: state.squads[room.id]?.wins || 0, who: all.map((p) => p.id), away, armed: i < arms };
      return { ...s, ...strengthOf(state, [s]) };
    });
}
export const squadsHome = (state) => squads(state).filter((s) => !s.away && s.who.length);

/** What an armed squad carries: {level, each, name}. */
export function guns(state, armed) {
  const level = !armed ? 0 : has(state, 'fight_5') ? 3 : has(state, 'fight_1') ? 2 : 1;
  return { level, each: F.guns[level], name: ['Pipe guns', 'Rifles', 'Magnetic rifles', 'Slag autoguns'][level] };
}

/** Strength as a sum in words: {strength, parts:[{n, text}]}. */
export function strengthOf(state, list) {
  const parts = [];
  const add = (n, text) => { if (n) parts.push({ n, text }); };
  let people = 0, stars = 0, arms = 0, better = 0, wins = 0, name = '';
  for (const s of list) {
    const who = s.who.map((id) => state.people[id]).filter((p) => p && !p.hurt && (canWork(p) || p.out));
    const g = guns(state, s.armed), room = state.silo.rooms[s.id];
    people += who.length;
    stars += who.reduce((n, p) => n + (p.talent === 'fighting' ? p.stars : 0), 0);
    better += who.length * ((room?.rank || 1) - 1);
    arms += g.each * who.length; if (g.each) name = g.name;
    wins += Math.min(F.mostWins, s.wins * F.perWin) * (who.length ? 1 : 0);
  }
  add(people * F.person, `${people} ${people === 1 ? 'person' : 'people'}`);
  add(stars * F.star, `${stars} ${stars === 1 ? 'star' : 'stars'} in a fight`);
  add(arms, name);
  add(wins, 'Fights won before');
  add(better * F.person, 'Better Barracks');
  return { strength: parts.reduce((n, p) => n + p.n, 0), parts };
}

/** The Wall stands at the door whatever else she is doing. */
function atTheDoor(state, side) {
  if (!legendHere(state, 'wall')) return side;
  side.parts.push({ n: BAL.legends.door, text: legendName(getLegend('wall')) });
  side.strength += BAL.legends.door;
  return side;
}
/** Everybody who would meet raiders: {strength, parts}. */
export const doorStrength = (state) => atTheDoor(state, strengthOf(state, squadsHome(state)));

/** Our side of a fight that is waiting. */
export function ourSide(state, fight = state.fight) {
  const list = squads(state).map((s) => ({ ...s, who: s.who.filter((id) => fight.who.includes(id)) })).filter((s) => s.who.length);
  const all = strengthOf(state, list);
  if (fight.where === 'door') atTheDoor(state, all);
  return { squads: list, ...all };
}

// --------------------------------------------------------------- the odds ---

export const suits = (tactic, enemyId) => getTactic(tactic).right === getEnemy(enemyId).kind;
const careful = (tactic) => (getTactic(tactic).safe ? F.safe : 1);
export const bestTactic = (enemyId) => TACTICS.find((t) => t.right === getEnemy(enemyId).kind).id;
const times = (tactic, enemyId) => (suits(tactic, enemyId) ? F.right : 1);

export function winChance(us, them) {
  if (us <= 0) return 0;
  const a = us ** F.steep, b = them ** F.steep;
  return a / (a + b);
}

/** What the player is told about a plan: {us, base, them, chance, tone, words, hurt:[low, high]}. */
export function forecast(state, fight, tactic) {
  const side = ourSide(state, fight), us = Math.round(side.strength * times(tactic, fight.enemy.id)), them = fight.enemy.strength;
  const chance = winChance(us, them), n = fight.who.length, close = Math.min(1, them / Math.max(1, us));
  const ten = Math.max(1, Math.min(9, Math.round(chance * 10)));
  const words = chance > 0.95 ? 'You will win.' : chance < 0.06 ? 'You will lose.' : chance >= 0.5 ? `You win about ${ten} times in 10.` : `You lose about ${10 - ten} times in 10.`;
  return {
    us, base: side.strength, them, chance, parts: side.parts, suits: suits(tactic, fight.enemy.id),
    tone: chance >= 0.75 ? 'good' : chance >= 0.45 ? 'close' : 'bad', words,
    hurt: (chance >= 0.5 ? F.hurtWon.map((x) => x * close) : F.hurtLost).map((x, i) => Math.min(n, (i ? Math.ceil : Math.round)(n * x * careful(tactic)))),
  };
}

// ------------------------------------------------------------- the result ---

/** Who wins with this plan, who is hurt, who dies. Always the same for the same plan. */
export function resolve(state, fight, tactic) {
  const rng = streamFor(state.meta.seed, 'fight', fight.id, tactic);
  const f = forecast(state, fight, tactic);
  const won = rng.chance(f.chance); // with nobody there it is none in ten, unless the Wall is
  const n = fight.who.length, [lo, hi] = won ? F.hurtWon : F.hurtLost;
  const close = won ? Math.min(1, f.them / Math.max(1, f.us)) : 1;
  const hurt = rng.shuffle([...fight.who]).slice(0, Math.min(won ? Math.max(0, n - 1) : n, Math.round(n * rng.float(lo, hi) * close * careful(tactic))));
  const dies = (won ? F.diesWon : F.diesLost) * dial(state).dies;
  const dead = fight.soft ? [] : hurt.filter((id) => rng.chance(dies) && !state.people[id]?.legend);
  return { won, tactic, hurt, dead, chance: f.chance, us: f.us, them: f.them };
}

/** The fight as something to watch: a list of timed beats, for render/battleScene.js. */
export function script(state, fight, res) {
  const rng = streamFor(state.meta.seed, 'watch', fight.id);
  const enemy = getEnemy(fight.enemy.id), count = fight.enemy.count, foes = Math.min(F.mostShown, count);
  const doubt = 1 - Math.abs(res.chance - 0.5) * 2;
  const length = F.seconds.easy + (F.seconds.close - F.seconds.easy) * doubt;
  const beats = [], add = (t, kind, data = {}) => beats.push({ t: Math.min(t, length), kind, ...data });
  const outAt = new Map();
  add(0.3, 'line', { text: fight.story || KINDS[enemy.kind].line });
  res.hurt.forEach((id, i) => {
    const t = length * (0.28 + 0.6 * ((i + rng.next()) / res.hurt.length)), dead = res.dead.includes(id), p = state.people[id];
    add(t, 'down', { id, dead });
    add(t, 'line', { text: dead ? rng.pick([`${nameOf(p)} went down and stayed down.`, `They could not reach ${nameOf(p)}. They tried twice.`]) : rng.pick([`${nameOf(p)} is hit and off their feet.`, `${nameOf(p)} is down. Somebody has them by the collar.`]) });
    outAt.set(`u${id}`, t);
  });
  const beaten = res.won ? foes : Math.max(0, Math.min(foes - 1, Math.round(foes * rng.float(0.2, 0.6) * Math.min(1, res.us / Math.max(1, res.them)))));
  for (let i = 0; i < beaten; i++) {
    const t = length * (0.15 + 0.8 * ((i + rng.next() * 0.9) / beaten));
    outAt.set(`f${i}`, t);
    add(t, 'foe', { i, fled: !!(enemy.human && res.won && i >= beaten * (1 - F.flee)) });
  }
  const up = (key, t) => (outAt.get(key) ?? Infinity) > t;
  const ours = fight.who.map((id) => `u${id}`), theirs = Array.from({ length: foes }, (_, i) => `f${i}`);
  for (let t = 0.8; t < length - 0.4; t += rng.float(...F.shotEvery)) {
    const us = rng.chance(ours.length / (ours.length + theirs.length * 0.7));
    const from = rng.pick((us ? ours : theirs).filter((k) => up(k, t))), to = rng.pick((us ? theirs : ours).filter((k) => up(k, t)));
    if (from && to) add(t, 'shot', { side: us ? 'us' : 'them', from, to, hit: rng.chance(0.55) });
  }
  add(length, 'line', { text: res.won ? (enemy.human ? 'They break and run.' : 'Nothing is moving any more.') : 'There are too many. They fall back.' });
  add(length, 'end');
  beats.sort((a, b) => a.t - b.t);
  return { length, foes, count, beats };
}

/** Pull them out at second `t`: it is lost, and most of those still standing stay that way. */
export function pullOut(state, fight, res, film, t) {
  const rng = streamFor(state.meta.seed, 'pull-out', fight.id);
  const already = new Set(film.beats.filter((b) => b.kind === 'down' && b.t <= t).map((b) => b.id));
  const hurt = res.hurt.filter((id) => already.has(id) || rng.chance(F.pullOutHurt));
  return { ...res, won: false, pulledOut: true, hurt, dead: res.dead.filter((id) => already.has(id)) };
}

// -------------------------------------------------------- what comes of it ---

/** Everything the fight did: {actions, lines:[{tone, text}]}. The lines are the report. */
export function settle(state, fight, res) {
  const actions = [], lines = [], enemy = getEnemy(fight.enemy.id), silo = fight.from ? getSilo(fight.from) : null;
  const against = silo && fight.where === 'door' ? `raiders from ${silo.name}` : silo ? `the guards of ${silo.name}` : enemy.name;
  for (const id of res.hurt) if (!res.dead.includes(id)) actions.push({ type: 'HURT', who: id, how: `Hurt fighting ${against}.` });
  for (const id of res.dead) actions.push({ type: 'DIE', who: id, cause: `Killed by ${against}` });
  if (res.won) for (const s of ourSide(state, fight).squads) actions.push({ type: 'SQUAD', id: s.id, patch: { wins: s.wins + 1 } });
  actions.push({ type: 'STAT', key: res.won ? 'won' : 'lost' });
  const say = (tone, text) => lines.push({ tone, text });
  const gain = (add) => actions.push({ type: 'STORES', add });

  if (fight.where === 'door') {
    actions.push({ type: 'RAIDS', patch: { coming: null, next: state.clock.day + BAL.raids.every, count: state.raids.count + 1, [res.won ? 'won' : 'lost']: state.raids[res.won ? 'won' : 'lost'] + 1 } });
    if (res.won) { say('good', 'They ran. Nothing was taken.'); actions.push({ type: 'MOOD', n: BAL.mood.won, text: 'Raiders beaten', days: BAL.mood.wonDays }); }
    else { const got = getIn(state, fight); actions.push(...got.actions); lines.push(...got.lines); }
  } else if (fight.where === 'level') {
    if (res.won) { actions.push({ type: 'FLOOR', floor: fight.floor, patch: { lodgers: null } }); say('good', `Level ${fight.floor} is yours.`); } else say('bad', `They still have level ${fight.floor}. You can try again.`);
  } else {
    const trip = state.trips.find((t) => t.id === fight.trip);
    if (res.won && fight.take) {
      actions.push({ type: 'SILO', id: silo.id, patch: { taken: true, stance: 'taken' } }, { type: 'STAT', key: 'taken' });
      say('good', `${silo.name} is yours. It sends you ${BAL.outside.silo.takenGives} ${silo.has} every day.`);
    } else if (res.won) { gain({}); actions.push({ type: 'TRIP_SET', id: trip.id, patch: { fought: true, won: true } }); say('good', `They are bringing home ${haulWords(haulOf(state, trip))}.`); }
    else say('bad', 'They are coming home with nothing.');
    if (!res.won || fight.take) actions.push({ type: 'TRIP_SET', id: trip.id, patch: { fought: true, won: res.won, haul: res.won ? trip.haul : {} } });
  }
  const names = (ids) => ids.map((id) => state.people[id].firstName).join(', ');
  const only = res.hurt.filter((id) => !res.dead.includes(id));
  if (res.dead.length) say('bad', `${names(res.dead)} ${res.dead.length === 1 ? 'is' : 'are'} dead.`);
  if (only.length) say('close', `${names(only)} ${only.length === 1 ? 'is' : 'are'} hurt. ${legendHere(state, 'surgeon') ? 'A day' : `${BAL.people.hurtDays} days`} in bed.`);
  else if (!res.dead.length && fight.who.length) say('good', 'Nobody was hurt.');
  // For the days to look back on.
  const what = fight.where === 'door' ? (res.won ? `You held the door against ${silo.name}.` : `Raiders from ${silo.name} got in.`)
    : fight.where === 'level' ? (res.won ? `You took level ${fight.floor}.` : `You could not take level ${fight.floor}.`)
      : silo ? (res.won ? `You beat the guards of ${silo.name}.` : `The guards of ${silo.name} beat you.`) : `Your squad ${res.won ? 'beat' : 'was beaten by'} ${enemy.name}.`;
  actions.push({ type: 'JOT', kind: 'fight', tone: res.won ? 'good' : 'bad', who: res.hurt.filter((id) => !res.dead.includes(id)).slice(0, 2), text: [what, res.dead.length ? `${names(res.dead)} died.` : '', only.length ? `${names(only)} ${only.length === 1 ? 'was' : 'were'} hurt.` : ''].filter(Boolean).join(' ') });
  if (state.wait === 'fight') actions.push({ type: 'WAIT', for: null }); // first: the silo is saved the moment the fight is over
  actions.push({ type: 'FIGHT', fight: null });
  return { actions, lines };
}

/** What a trip that was won carries home. The Mapmaker knows where to look. */
export const haulOf = (state, trip) => (!trip.take && legendHere(state, 'mapmaker') ? { ...trip.haul, scrap: (trip.haul.scrap || 0) + BAL.legends.map } : trip.haul);
/** "the Lanterns" */
export const squadName = (name) => (/^(squad|the) /i.test(name) ? name : `the ${name}${name.endsWith('s') ? '' : 's'}`);
export const upper = (text) => text.charAt(0).toUpperCase() + text.slice(1);
export const haulWords = (haul) => Object.entries(haul || {}).filter(([, n]) => n).map(([k, n]) => `${n} ${k}`).join(' and ') || 'nothing';

/** They are through the door: a quarter of the food and scrap, one room, and somebody who was in the way. */
export function getIn(state, fight) {
  const R = BAL.raids, rng = streamFor(state.meta.seed, 'got-in', fight.id), actions = [], lines = [];
  const add = {};
  for (const k of ['food', 'scrap']) { const n = Math.min(R.takeMost, Math.floor(state.stores[k] * R.takeShare)); if (n) add[k] = -n; }
  if (Object.keys(add).length) { actions.push({ type: 'STORES', add }); lines.push({ tone: 'bad', text: `They took ${Object.entries(add).map(([k, n]) => `${-n} ${k}`).join(' and ')}.` }); }
  const near = Object.values(state.silo.rooms).filter((r) => r.lit && !r.wrecked && !getRoom(r.type).fixed && r.type !== 'residences' && r.type !== 'generator_hall' && !r.staff.some((id) => state.people[id]?.out)).sort((a, b) => a.floor - b.floor).slice(0, 6);
  const room = !fight.soft && rng.pick(near);
  if (room) {
    actions.push({ type: 'ROOM', id: room.id, patch: { wrecked: true } });
    lines.push({ tone: 'bad', text: `They wrecked the ${getRoom(room.type).name} on level ${room.floor}.` });
  }
  const inTheWay = !fight.who.length && !fight.soft && rng.pick(Object.values(state.people).filter((p) => canWork(p)));
  if (inTheWay) { actions.push({ type: 'HURT', who: inTheWay.id, how: 'Hurt when raiders got in.' }); lines.push({ tone: 'bad', text: `${inTheWay.firstName} was hurt trying to stop them.` }); }
  actions.push({ type: 'MOOD', n: BAL.mood.lost, text: 'Raiders got in', days: BAL.mood.wonDays });
  return { actions, lines };
}

/** What it would cost to make raiders go away, and the actions that do it. */
export function payOff(state, fight) {
  const cost = Math.ceil((fight.enemy.strength * BAL.raids.payPer) / BAL.raids.payRound) * BAL.raids.payRound;
  const ok = state.stores.scrap >= cost;
  return {
    ok, cost, why: ok ? '' : `You have ${Math.floor(state.stores.scrap)} scrap.`,
    actions: ok ? [
      { type: 'STORES', add: { scrap: -cost } },
      { type: 'RAIDS', patch: { coming: null, next: state.clock.day + BAL.raids.every, count: state.raids.count + 1 } },
      ...(state.wait === 'fight' ? [{ type: 'WAIT', for: null }] : []), { type: 'FIGHT', fight: null },
    ] : [],
  };
}

/** How many of them there are. */
export const headcount = (enemyId, strength) => (getEnemy(enemyId).unique ? 1 : Math.max(2, Math.round(strength / getEnemy(enemyId).each)));

/** Nobody is at the screen: the right plan, straight away. */
export function autoFight(state) {
  const fight = state.fight;
  return settle(state, fight, resolve(state, fight, bestTactic(fight.enemy.id))).actions;
}
