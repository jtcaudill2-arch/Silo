/** thieves.js: people who hide in the rooms nobody lit, and what lives below. */
import { BAL } from '../config/balance.js';
import { streamFor } from '../core/rng.js';
import { MET } from '../data/enemies.js';
import { getRoom } from '../data/rooms.js';
import { reckon } from './reckon.js';
import { squadsHome, headcount } from './fights.js';
import { makeGroup, crewNames } from './people.js';

const T = BAL.thieves, L = BAL.lodgers;

export function morning(state) {
  const day = state.clock.day, actions = [], people = [], lines = [];
  const rng = streamFor(state.meta.seed, 'thief', day), rooms = Object.values(state.silo.rooms);
  let hiding = rooms.filter((r) => r.thief);
  // The Sheriff looks for a day or two and then has one of them.
  const search = reckon(state).search;
  if (hiding.length && search) {
    const done = (state.flags.search || 0) + search;
    if (done >= T.searchFor) {
      const r = hiding[0], office = rooms.find((x) => x.type === 'sheriffs_office' && x.staff.length);
      hiding = hiding.slice(1);
      actions.push({ type: 'ROOM', id: r.id, patch: { thief: null } }, { type: 'FLAG', flags: { search: 0 } }, { type: 'STAT', key: 'thieves' });
      people.push({ id: office?.staff[0] ?? null, tone: 'good', text: `${crewNames(state, office) || 'The Sheriff'} found the thief, in the dark ${getRoom(r.type).name} on level ${r.floor}.` });
    } else actions.push({ type: 'FLAG', flags: { search: done } });
  }
  let took = { food: 0, scrap: 0 };
  for (const r of hiding) {
    const k = state.stores.food >= state.stores.scrap ? 'food' : 'scrap';
    took[k] += Math.min(T.takes, Math.floor(state.stores[k]));
    if (!r.thiefSince) actions.push({ type: 'ROOM', id: r.id, patch: { thiefSince: day } });
  }
  for (const [k, n] of Object.entries(took)) if (n) { actions.push({ type: 'STORES', add: { [k]: -n } }); lines.push({ icon: k, tone: 'bad', text: `${n} ${k} went missing in the night.` }); }
  const dark = rooms.filter((r) => !r.lit && !r.wrecked && !r.thief && !state.silo.floors[r.floor - 1].lodgers);
  if (day >= T.from && day - (state.flags.thiefAt || 0) >= T.gap && !hiding.length && dark.length && !state.raids.coming && hiding.length < Math.min(T.max, Math.ceil(dark.length / T.roomsEach)) && rng.chance(Math.min(T.most, dark.length * T.perDark))) {
    const r = rng.pick(dark);
    actions.push({ type: 'ROOM', id: r.id, patch: { thief: rng.int(1, 0xffffff), thiefSince: day } }, { type: 'FLAG', flags: { thiefAt: day } });
  }
  return { actions, lines, people };
}

/** Who is already living behind the door of level `n`: {id, strength, count, human} or null. */
export function lodgersOn(state, n) {
  if (n < L.fromLevel || state.clock.day < L.fromDay) return null;
  const rng = streamFor(state.meta.seed, 'lodgers', n);
  if (!rng.chance(L.chance)) return null;
  const [id, story] = rng.pick(MET.level), strength = Math.round(L.strength[0] + n * L.strength[1]);
  return { id, story, strength, count: headcount(id, strength) };
}

/** Fight for the level with everybody who is home. */
export function clear(state, n) {
  const l = state.silo.floors[n - 1]?.lodgers, who = squadsHome(state).flatMap((s) => s.who).filter((id) => !state.people[id].hurt);
  const meet = { type: 'FLAG', flags: { metLodgers: true } };
  if (!l || state.fight) return { ok: false, why: 'There is nobody there.', actions: [] };
  if (!who.length) return { ok: false, why: 'You have no squad at home.', actions: [] };
  return { ok: true, why: '', actions: [meet, { type: 'FIGHT', fight: { where: 'level', place: 'level', floor: n, who, story: l.story, enemy: { id: l.id, count: l.count, strength: l.strength } } }] };
}

/** Squatters are only people. They will come up if there are beds. */
export function invite(state, n) {
  const l = state.silo.floors[n - 1]?.lodgers, count = Math.min(BAL.lodgers.count[1], l?.count || 0);
  if (l?.id !== 'squatters') return { ok: false, why: 'They are not the sort you can talk to.', actions: [], count };
  if (reckon(state).freeBeds < count) return { ok: false, why: `You need ${count} free beds.`, actions: [], count };
  const group = makeGroup(state, streamFor(state.meta.seed, 'squatters', n), count);
  return { ok: true, why: '', count, actions: [{ type: 'FLAG', flags: { metLodgers: true } }, { type: 'FLOOR', floor: n, patch: { lodgers: null } }, { type: 'JOIN', people: group, how: `Was living on level ${n} when you opened it.` }] };
}
