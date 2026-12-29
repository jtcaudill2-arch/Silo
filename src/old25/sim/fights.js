/** fights.js: how strong the squads were, by the rules of schema 25. */
import { BAL } from '../config/balance.js';
import { getEnemy } from '../data/enemies.js';
import { reckon, has, inUse } from './reckon.js';
import { canWork, legendHere } from './people.js';

const F = BAL.fight;

/** Every squad: {id, room, name, wins, who, away, armed, strength}. The best armed are the first Barracks from the top. */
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

/** What somebody in an armed squad adds by what they carry. */
const guns = (state, armed) => F.guns[!armed ? 0 : has(state, 'fight_5') ? 3 : has(state, 'fight_1') ? 2 : 1];

/** Five for each person and each star, what they carry, better Barracks and fights won before. */
export function strengthOf(state, list) {
  let strength = 0;
  for (const s of list) {
    const who = s.who.map((id) => state.people[id]).filter((p) => p && !p.hurt && (canWork(p) || p.out));
    const stars = who.reduce((n, p) => n + (p.talent === 'fighting' ? p.stars : 0), 0), better = (state.silo.rooms[s.id]?.rank || 1) - 1;
    strength += who.length * (F.person * (1 + better) + guns(state, s.armed)) + stars * F.star + (who.length ? Math.min(F.mostWins, s.wins * F.perWin) : 0);
  }
  return { strength };
}

/** The Wall stands at the door whatever else she is doing. */
const atTheDoor = (state, side) => { if (legendHere(state, 'wall')) side.strength += BAL.legends.door; return side; };
/** Everybody who would meet raiders: {strength}. */
export const doorStrength = (state) => atTheDoor(state, strengthOf(state, squadsHome(state)));

/** Our side of a fight that is waiting. */
export function ourSide(state, fight = state.fight) {
  const list = squads(state).map((s) => ({ ...s, who: s.who.filter((id) => fight.who.includes(id)) })).filter((s) => s.who.length);
  const all = strengthOf(state, list);
  if (fight.where === 'door') atTheDoor(state, all);
  return { squads: list, ...all };
}

/** How many of them there are. */
export const headcount = (enemyId, strength) => (getEnemy(enemyId).one ? 1 : Math.max(2, Math.round(strength / getEnemy(enemyId).each)));
