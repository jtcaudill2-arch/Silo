/**
 * homes.js: where people live, and how Homes grow. Nobody is told: a household
 * takes the nicest home that has room for it, and moves when there is somewhere
 * clearly better.
 *
 * The level of Homes is not bought. It is 1, and 1 more for each different nice
 * place that reaches them, and 1 less for a noisy neighbor. When that has been
 * more than they have for two mornings, they grow: free, one Homes in the silo a
 * morning, the lowest level first. They only go back if the player has taken a
 * nice place away or brought noise: not for anything raiders, the dark or empty
 * jobs do, slowly, and never while anybody would lose a bed over it.
 */
import { BAL } from '../config/balance.js';
import { reckon, roomOn, inUse, isBusy, bedsIn, bedsAt, staysAt, isNear, reachOf } from './reckon.js';
import { comforts } from './comfort.js';
import { theRoom, aRoom, CHOICES } from '../data/rooms.js';
import { theFamily } from '../data/names.js';
import { isOpenTo } from './build.js';
import { everybody, isChild, partnerOf, childrenOf, apart, named } from './people.js';

const M = BAL.moving, H = BAL.homes;

/** Everybody who lives together: a couple, or one person, with the children they look after. A child on its own is a household too. */
export function households(state) {
  const seen = new Set(), out = [], people = everybody(state);
  const take = (p, list) => { if (p && !seen.has(p.id)) { seen.add(p.id); list.push(p); } };
  for (const p of people) {
    if (seen.has(p.id) || isChild(p)) continue;
    const list = [];
    take(p, list); take(partnerOf(state, p), list);
    for (const a of [...list]) for (const c of childrenOf(state, a)) if (isChild(c)) take(c, list);
    out.push(list);
  }
  for (const p of people) if (!seen.has(p.id)) out.push([p]);
  return out;
}

/** "The Lunds", "Gerda and Patrick", "Milly, Alma and the children", or somebody's name. */
export function called(who, alone = who[0].firstName) {
  const [a, b] = who, one = who.every((p) => p.lastName === a.lastName);
  return !b ? alone : one ? theFamily(a.lastName) : who.length === 2 ? apart(who).join(' and ') : `${a.firstName}${isChild(b) ? '' : `, ${apart([a, b])[1]}`} and the children`;
}

/**
 * {actions, news}: whoever has no bed finds one, and, unless `only` those, a few
 * households move somewhere better. One of them, each morning, says why.
 */
export function findHomes(state, { only = false } = {}) {
  const r = reckon(state), c = comforts(state), actions = [], news = [];
  if (!r.homes.length || (only && !r.homeless.length)) return null;
  const room = new Map(r.homes.map((h) => [h.id, bedsIn(h) - r.living.get(h.id).length])), value = (h) => c.homes.get(h.id).value;
  /** The nicest home with room for so many. */
  const best = (need, from = null) => r.homes.filter((h) => h.id !== from && room.get(h.id) >= need).sort((a, b) => value(b) - value(a) || a.floor - b.floor)[0] || null;
  const go = (who, h) => {
    for (const p of who) { if (room.has(p.home)) room.set(p.home, room.get(p.home) + 1); actions.push({ type: 'HOME', who: p.id, floor: h.floor }); }
    room.set(h.id, room.get(h.id) - who.length);
  };
  const all = r.homeless.length || !only ? households(state) : [], out = all.filter((who) => who.some((p) => !room.has(p.home)));
  for (const who of out.sort((a, b) => b.length - a.length)) {
    // Beside the family if there is a bed there, or all of them somewhere together, or else each where there is one.
    const lost = who.filter((p) => !room.has(p.home)), kin = who.find((p) => room.has(p.home)), beside = kin && r.homes.find((h) => h.id === kin.home);
    if (beside && room.get(beside.id) >= lost.length) { go(lost, beside); continue; }
    // Right after a choice nobody leaves a bed they have: the player may still take it back. They come together within the day.
    const them = only ? lost : who, to = best(them.length);
    if (to) { go(them, to); continue; }
    for (const p of lost) { const one = best(1); if (one) go([p], one); }
  }
  if (only) return actions.length ? { actions } : null;

  // The keenest first, and before them families who live apart.
  const [least, share] = M.homes, keen = [], morning = state.clock.shift === 0;
  for (const who of all) {
    if (out.includes(who)) continue;
    const at = state.silo.rooms[who[0].home], split = who.some((p) => p.home !== at.id), to = best(who.length, at.id), more = to ? value(to) - value(at) : 0;
    if (to && (split || more >= M.better)) keen.push({ who, to, more, split });
  }
  keen.sort((a, b) => b.split - a.split || b.more - a.more || a.who[0].id - b.who[0].id);
  let n = least + Math.floor(all.length * share), told = false;
  for (const k of keen) {
    if (n <= 0) break;
    // Somebody else may have had the bed they wanted: then the next best, if that is still worth it.
    const at = state.silo.rooms[k.who[0].home], to = room.get(k.to.id) >= k.who.length ? k.to : best(k.who.length, at.id), more = to ? value(to) - value(at) : 0;
    if (!to || (!k.split && more < M.better)) continue;
    go(k.who, to); n--;
    if (told || k.split || !morning) continue;
    const near = r.reaching(at.floor), nice = Object.values(r.reaching(to.floor)).find((x) => !near[x.type]);
    told = true;
    news.push({ kind: 'moved', tone: 'good', who: k.who.map((p) => p.id), floor: to.floor, text: `${called(k.who)} moved to ${to.name && `${to.name}, `}floor ${to.floor}.${nice ? ` It is near ${theRoom(nice)}.` : ''}` });
  }
  return actions.length ? { actions, news } : null;
}

// --------------------------------------------------------- how they grow ---

/**
 * Everything there is to say about the Homes on floor `n`, or about Homes that might be there:
 * {level, lamps: [the places that reach them, today], missing: [kinds of nice place that do not, and could be built],
 *  shut: [{type, floor, why: 'dark' | 'wrecked' | 'hands'}] near enough, and no use to them as it is: 'hands' is too few people at work in it, or too few who went to School,
 *  coming: [{type, floor}] near enough, and still being built,
 *  noise: the place next door, or null, then: the level they would grow to as it is today, stays: the one they keep,
 *  lack: how many more nice places it takes until they grow, and one of them may only make good the noise,
 *  growing: parts of a day until they are done, or 0, beds, more: beds one level up}
 */
export function homesAt(state, n) {
  const r = reckon(state), room = roomOn(state, n), level = room?.type === 'residences' ? room.rank : 0, near = r.reaching(n), noise = r.around(n).find((x) => x.n < 0), dig = state.silo.digging;
  const close = Object.values(state.silo.rooms).filter((x) => isNear(x.type) && !near[x.type] && x.floor !== n && Math.abs(x.floor - n) <= reachOf(x.type, x.rank)), once = (list) => list.filter((x, i) => list.findIndex((y) => y.type === x.type) === i);
  return {
    shut: once(close.filter((x) => !isBusy(state, x)).map((x) => ({ type: x.type, floor: x.floor, why: x.wrecked ? 'wrecked' : r.dark.has(x.id) ? 'dark' : 'hands' })).sort((a, b) => WHY.indexOf(a.why) - WHY.indexOf(b.why))),
    coming: once([...close.filter((x) => isBusy(state, x)), ...(dig && isNear(dig.to) && !near[dig.to] && Math.abs(dig.floor - n) <= reachOf(dig.to) ? [{ type: dig.to, floor: dig.floor }] : [])].map(({ type, floor }) => ({ type, floor }))),
    level, lamps: Object.values(near).sort((a, b) => CHOICES.indexOf(a.type) - CHOICES.indexOf(b.type)), missing: CHOICES.filter((t) => isNear(t) && !near[t] && isOpenTo(state, t)),
    noise: noise ? state.silo.rooms[noise.room] : null, then: r.levelAt(n), lack: Math.max(0, level - Object.keys(near).length + !!noise), stays: staysAt(Object.values(state.silo.rooms), n, state.clock.cycle),
    growing: level ? Math.max(0, room.growing - state.clock.cycle) : 0, beds: level ? bedsIn(room) : 0, more: bedsAt('residences', Math.min(BAL.silo.ranks, level + 1)) - (level ? bedsIn(room) : 0),
  };
}

const WHY = ['hands', 'dark', 'wrecked']; // of two of a kind the one that is the easiest to put right

/** "A Park and a Canteen reach them. One more nice place, and they grow." For the page of the Homes, and for Build. */
export function homesLine(state, n) {
  const h = homesAt(state, n), room = roomOn(state, n), { lamps, noise, level, then, shut, coming } = h, up = (text) => text.replace(/^./, (c) => c.toUpperCase()), out = [];
  if (lamps.length) out.push(`${up(named(lamps.map((x) => aRoom(x.type)), 9))} ${lamps.length > 1 ? 'reach' : 'reaches'} them.`);
  else if (!shut.length && !coming.length) out.push('No nice place reaches them yet.');
  for (const x of shut.slice(0, 2)) out.push(`${up(theRoom(roomOn(state, x.floor)))} on floor ${x.floor} ${x.why === 'dark' ? 'is dark' : x.why === 'wrecked' ? 'is wrecked' : reckon(state).open.has(String(x.floor)) ? 'needs more educated people' : 'has too few people at work'}.`);
  if (coming.length) out.push(`${up(named(coming.map((x) => aRoom(x.type)), 9))} near them will be ready soon.`);
  if (noise) out.push(`${up(theRoom(noise))} next door is noisy.`);
  if (!level) return out.join(' ');
  if (h.growing) out.push('They are growing.');
  else if (h.stays < level) out.push(`They will go back to level ${h.stays}.`);
  else if (level >= BAL.silo.ranks) out.push('They are as good as they can be.');
  else if (then > level) out.push(needsQuiet(state) ? 'They grow once everybody has enough again.' : reckon(state).dark.has(room.id) ? 'They grow once there is light again.' : 'They will grow soon.');
  else if (h.lack <= coming.length) out.push('Then they grow.');
  else out.push(`${h.lack === 1 ? 'One' : h.lack === 2 ? 'Two' : h.lack} more nice ${h.lack === 1 ? 'place' : 'places'}, and they grow.`);
  return out.join(' ');
}
/** Nobody paints a wall while somebody goes without. */
const needsQuiet = (state) => !!(state.short.food || state.short.water);

/** Is it nice enough there for these Homes to grow, if it stays so? */
export const willGrow = (state, h) => h.type === 'residences' && inUse(state, h) && h.rank < BAL.silo.ranks && reckon(state).levelAt(h.floor) > h.rank && !reckon(state).dark.has(h.id) && !needsQuiet(state);

/** A morning: which Homes have been good enough for how long, and which one of them grows. And at the end of that part of the day, it has. */
export function growHomes(state) {
  const { cycle, shift } = state.clock, r = reckon(state), rooms = Object.values(state.silo.rooms), homes = rooms.filter((h) => h.type === 'residences'), actions = [], news = [];
  const set = (h, patch) => actions.push({ type: 'ROOM', id: h.id, patch }), name = (h) => h.name || `The Homes on floor ${h.floor}`, verb = (h) => (h.name ? 'has' : 'have');
  for (const h of homes) if (h.growing && h.growing <= cycle) {
    set(h, { rank: h.rank + 1, growing: 0, good: 0, bad: 0 });
    news.push({ kind: 'homes', tone: 'good', who: [], floor: h.floor, text: `${name(h)} ${verb(h)} grown to level ${h.rank + 1}, with ${bedsAt(h.type, h.rank + 1) - bedsIn(h)} more beds.` });
  }
  if (shift) return actions.length ? { actions, news } : null;
  const ready = [];
  let spare = r.freeBeds;
  for (const h of homes) {
    if (!inUse(state, h) || h.growing) continue;
    const good = willGrow(state, h) ? h.good + 1 : 0, stays = staysAt(rooms, h.floor, cycle), bad = stays < h.rank ? h.bad + 1 : 0, lose = bedsIn(h) - bedsAt(h.type, h.rank - 1);
    if (good >= H.up) ready.push(h);
    if (bad >= H.down && spare >= lose) {
      spare -= lose;
      set(h, { rank: h.rank - 1, good: 0, bad: 0 });
      for (const p of r.living.get(h.id).slice(bedsAt(h.type, h.rank - 1))) actions.push({ type: 'HOME', who: p.id, floor: null }); // there is a bed for each of them somewhere else
      news.push({ kind: 'homes', tone: 'bad', who: [], floor: h.floor, text: `${name(h)} ${h.name ? 'is' : 'are'} back at level ${h.rank - 1}. It is not as nice there as it was.` });
    } else if (good !== h.good || bad !== h.bad) set(h, { good, bad });
  }
  const next = ready.sort((a, b) => a.rank - b.rank || r.living.get(b.id).length - r.living.get(a.id).length || a.floor - b.floor)[0];
  if (next) set(next, { growing: cycle + H.scaffold });
  return actions.length ? { actions, news } : null;
}
