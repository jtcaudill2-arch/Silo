/**
 * guide.js: the few words of help there are.
 *
 * The first minutes: a card or two, and then never again. New kinds of place
 * are announced once, when they open. And `suggest` is what the
 * help button says: one thing worth doing now, and only when it is asked.
 */
import { BAL } from '../config/balance.js';
import { getRoom, aRoom, theRoom, isOrAre, CHOICES } from '../data/rooms.js';
import { reckon, inUse, isBusy, isEmpty, isNear, niceOf, reachOf, fullMakes, emptyLevels } from './reckon.js';
import { needs, mostWanted } from './needs.js';
import { canDo } from './hands.js';
import { NEEDED } from './spots.js';
import { wants, comforts, moodOf } from './comfort.js';
import { upper } from './fights.js';
import { waiting } from './groups.js';
import { isOpenTo, priceOf, bestLevels, spareLevel, forNothing, nextLevels, levelCost, raise, raiseCost, mendCost, rankFrom, most, wouldReach, grandsLeft, has, firstLeft, swap, build } from './build.js';

// -------------------------------------------------------- the first minutes ---

/** The card of the first minutes, or null: {id, title, line, build: [types], ok}. `ok`: a button that only says it has been read. */
export function firstCard(state) {
  if (state.guide.done) return null;
  const left = firstLeft(state);
  if (left.length === 2) return { id: 'both', build: left, title: 'People need food and water.', line: 'Put a Farm and a Water Plant on any two of the empty levels.' };
  if (left.length) return { id: left[0], build: left, title: left[0] === 'hydroponics' ? 'Now a Farm.' : 'Now a Water Plant.', line: 'Any empty level will do.' };
  const soon = Object.values(state.silo.rooms).some((r) => isBusy(state, r));
  return { id: 'yours', ok: true, title: soon ? 'Both are on their way.' : 'There is food and water now.', line: 'The bars at the top show what people need. What you build next, and where, is up to you.' };
}
/** The clock starts once there will be something to eat and drink. */
export const started = (state) => !firstLeft(state).length;

// ----------------------------------------------------- what has just opened ---

/** Kinds of place, and ranks, the silo has grown big enough for. */
export function opened(state) {
  const actions = [], news = [], n = most(state);
  for (const type of CHOICES) {
    if (state.met[type] || !isOpenTo(state, type)) continue;
    actions.push({ type: 'MET', key: type });
    news.push({ kind: 'opens', tone: 'good', who: [], build: type, text: `There are enough of you for ${aRoom(type)} now.` });
  }
  for (const rank of [2, 3]) if (!state.met[`rank_${rank}`] && n >= rankFrom(rank)) {
    actions.push({ type: 'MET', key: `rank_${rank}` });
    news.push({ kind: 'opens', tone: 'good', who: [], text: `There are enough of you now to make a level ${rank === 2 ? 'better' : 'the best of its kind'}. Tap one.` });
  }
  for (const at of BAL.grand.at) if (n >= at && !state.met[`grand_${at}`]) {
    actions.push({ type: 'MET', key: `grand_${at}` });
    news.push({ kind: 'opens', tone: 'good', who: [], text: 'There are enough of you now to make one place Grand, once it is the best of its kind.' });
  }
  return actions.length ? { actions, news } : null;
}

// ------------------------------------------------------- where it would reach ---

/** What could be made Grand next: the place the most people would live near, and first of all one that is the best of its kind already. Null when there is none, or none to be had. */
export function grandSpot(state) {
  if (grandsLeft(state) <= 0) return null;
  const near = (x) => wouldReach(state, x.floor, x.type, { rank: 3, grand: true }).near;
  return Object.values(state.silo.rooms).filter((x) => !x.grand && isNear(x.type) && inUse(state, x)).map((x) => ({ x, n: near(x) })).sort((a, b) => (b.x.rank > 2) - (a.x.rank > 2) || b.n - a.n)[0]?.x || null;
}

/** Could the silo do without it? Only a plain one, of a kind there is another of, and nobody would go short or lose it near home. */
function spared(state, x) {
  const r = reckon(state), def = getRoom(x.type), all = Object.values(state.silo.rooms).filter((y) => y.type === x.type && inUse(state, y));
  if (x.rank > 1 || x.type === 'residences' || x.type === 'barracks' || all.length < 2) return false;
  if (NEEDED[x.type]) return canDo(state)[def.makes] - fullMakes(state, x.type) >= r[def.makes].used * BAL.needs.spare;
  return !isNear(x.type) || r.homes.every((h) => r.reaching(h.floor)[x.type] !== x || !r.living.get(h.id).length || all.some((y) => y !== x && Math.abs(y.floor - h.floor) <= reachOf(y)));
}

/** Would as many people be happy as now with `x` on level `to`? Some may be happy only because it is near. */
function asHappy(state, x, to) {
  const r = reckon(state), { homes } = comforts(state), same = Object.values(state.silo.rooms).filter((y) => y.type === x.type && r.open.has(y.id)), happy = (n) => n >= BAL.comfort.happy;
  /** How much nicer the best of its kind makes level `n`, with each of them on the level `on` says. */
  const best = (n, on) => Math.max(0, ...same.filter((y) => Math.abs(on(y) - n) <= reachOf(y)).map((y) => niceOf(y.type, y.rank, y.grand)));
  let more = 0;
  for (const h of r.homes) {
    const now = homes.get(h.id).value, then = now - best(h.floor, (y) => y.floor) + best(h.floor, (y) => (y === x ? to : y.floor));
    more += r.living.get(h.id).length * (happy(then) - happy(now));
  }
  return more >= 0;
}

/**
 * Where a place could go that people want near home, when it would be near twice
 * as many as on `floor`, the best of the empty levels, or on the next to be
 * opened. {floor, with}: what stands there would change places with level
 * `with`, which is empty, or has one of them that hardly anybody lives near.
 * {floor}: what stands there could be this instead. Null when there is nothing
 * better, and `far` when the empty levels are no good to anybody.
 */
function nearer(state, type, floor) {
  const r = reckon(state), near = (n) => wouldReach(state, n, type).near, here = Math.max(0, ...(floor ? [floor] : nextLevels(state)).map(near)), least = Math.max(2 * here, r.people * 0.1);
  const uses = (y) => r.homes.reduce((n, h) => n + (r.reaching(h.floor)[type] === y ? r.living.get(h.id).length : 0), 0);
  const lost = Object.values(state.silo.rooms).filter((y) => y.type === type && !y.grand && inUse(state, y)).map((y) => ({ y, n: uses(y) })).sort((a, b) => a.n - b.n)[0];
  const homesBy = (n) => Object.values(state.silo.rooms).some((h) => h.type === 'residences' && Math.abs(h.floor - n) <= BAL.reach.noise);
  const fits = (a) => a.ok || a.short, anywhere = (x, to) => !isNear(x.type) && x.type !== 'residences' && !(getRoom(x.type).noisy && homesBy(to)) && fits(swap(state, x.floor, to));
  const list = Object.values(state.silo.rooms).filter((x) => x.type !== type && inUse(state, x)).map((x) => ({ x, n: near(x.floor) })).filter((a) => a.n > least).sort((a, b) => b.n - a.n || a.x.floor - b.x.floor).map((a) => a.x);
  for (const to of [lost && near(list[0]?.floor || 1) > 2 * lost.n && lost.y.floor, floor && isEmpty(state, floor) && floor]) {
    const x = to && list.find((y) => anywhere(y, to) && (to !== lost?.y.floor || asHappy(state, lost.y, y.floor)));
    if (x) return { floor: x.floor, with: to };
  }
  const old = list.find((x) => spared(state, x) && fits(build(state, x.floor, type)));
  return old ? { floor: old.floor } : here ? null : { far: true };
}

// ------------------------------------------------------------- when asked ---

/**
 * One thing worth doing now: {id, title, line, goes, cost, afford}.
 * `goes` is where "Show me" leads, or null: {to: 'gate' | 'build' | 'level' | 'open' | 'swap', type, floor, with}.
 */
export function suggest(state) {
  const r = reckon(state), scrap = state.stores.scrap, empty = emptyLevels(state), next = nextLevels(state), dig = state.silo.digging, all = Object.values(state.silo.rooms);
  const say = (id, title, line, goes = null, cost = 0) => ({ id, title, line, goes, cost, afford: scrap >= cost });
  const better = (list) => list.map((x) => ({ x, a: raise(state, x.floor) })).filter(({ a }) => a.ok || a.short).sort((p, q) => p.a.cost - q.a.cost)[0]?.x;
  /** Somewhere to put one: an empty level, or better ones of the same, or more levels, whichever is cheapest. */
  const put = (id, type, title, line, keep = `${line} `) => { // `keep`: what of the line is still worth saying when there is more to say
    const floor = bestLevels(state, type)[0], price = priceOf(state, type), same = !isNear(type) && better(all.filter((x) => x.type === type)); // a better Park is no nearer to anybody
    // A better squad is worth two or three plain ones, and takes fewer people from their work. With raiders on the way there is no time to save for it.
    if (type === 'barracks' && same && (raiseCost(same) <= scrap || !state.raids.coming)) return say(id, title, `${line} Making a Barracks better does more than building another.`, { to: 'level', floor: same.floor }, raiseCost(same));
    const other = isNear(type) && nearer(state, type, floor);
    if (other?.far) return null;
    if (other) {
      const { name } = getRoom(state.silo.rooms[other.floor].type), one = getRoom(type).name;
      if (state.silo.rooms[other.with]) return say(id, title, `${keep}Few people live near the ${one} on level ${other.with}. Swap it with the ${name} on level ${other.floor}.`, { to: 'swap', floor: other.with, with: other.floor }, BAL.cost.swap);
      const why = `${keep}${floor ? 'Few people live near the empty levels.' : 'No level is empty.'}`;
      return other.with ? say(id, title, `${why} Swap the ${name} on level ${other.floor} with empty level ${other.with}, and ${aRoom(type)} can go on level ${other.floor}.`, { to: 'swap', floor: other.floor, with: other.with }, BAL.cost.swap)
        : say(id, title, `${why} The ${name} on level ${other.floor} could be ${aRoom(type)} instead. You have another ${name}.`, { to: 'build', type, floor: other.floor }, price);
    }
    if (floor) return say(id, title, line, { to: 'build', type, floor }, price);
    const old = forNothing(state, type) && spareLevel(state, type);
    if (old) return say(id, title, `${line} No level is empty, so it has to go in place of something else.`, { to: 'build', type, floor: old });
    if (same && (!next.length || raiseCost(same) < levelCost(next[0], state) + price)) return say(id, title, `${line} No level is empty, but one you have can be made better.`, { to: 'level', floor: same.floor }, raiseCost(same));
    return next.length && !dig ? say(id, title, `${line} No level is empty. Open some more.`, { to: 'open', floor: next[0] }, levelCost(next[0], state)) : null;
  };
  const soon = (type) => all.some((x) => x.type === type && isBusy(state, x)) || Object.values(dig?.plans || {}).some((p) => p.to === type);

  if (state.door) return say('gate', 'Somebody is at the Gate.', 'Everybody has heard of them.', { to: 'gate' });
  const n = mostWanted(state, needs(state).filter((x) => !x.soon)), seenTo = needs(state).find((x) => x.soon); // what is on its way need not be asked for again
  /** For the bar that is the worst off. */
  const needed = () => {
    const type = n?.build[0];
    if (!type || !isOpenTo(state, type)) return null;
    const { name, many } = getRoom(type);
    if (soon(type)) return say('wait', `${many ? `More ${name}` : `A ${name}`} will be ready soon.`, n.line);
    if (n.hands) { // one more would stand empty too
      const x = better(all.filter((y) => y.type === type));
      return x ? say(n.id, n.line, `${n.more} In a better one everybody makes more.`, { to: 'level', floor: x.floor }, raiseCost(x)) : null;
    }
    return put(n.id, type, n.line, n.more);
  };
  const w = waiting(state), many = w?.people.length, who = many === 1 ? 'Somebody is at the Gate.' : `${many} people are at the Gate.`;
  if (w && w.now >= many) return say('gate', who, many === 1 ? 'You have a bed for them.' : 'You have beds for all of them.', { to: 'gate' });
  const first = (!has(state, 'recycling') && put('scrap', 'recycling', 'Nobody is making any scrap.', 'You need it for everything you build.')) || (n?.level === 'short' && ['food', 'water', 'power'].includes(n.id) && needed());
  if (first) return first;
  if (w && !soon('residences')) { const beds = w.beds ? `You have ${w.beds} free ${w.beds === 1 ? 'bed' : 'beds'}.` : 'You have no free beds.'; return put('beds', 'residences', who, beds) || say('gate', who, beds, { to: 'gate' }); }
  const broken = all.find((x) => x.wrecked);
  if (broken) return say('mend', `${upper(theRoom(broken))} on level ${broken.floor} ${isOrAre(broken)} wrecked.`, 'Mend it and people can use it again.', { to: 'level', floor: broken.floor }, mendCost(broken));
  const now = needed();
  if (now) return now;
  const want = wants(state).find((x) => x.kind === 'near' && !soon(x.type));
  if (want && want.n > r.people * 0.4) { const out = put(`near-${want.type}`, want.type, want.text, getRoom(want.type).line, ''); if (out) return out; }
  const fresh = CHOICES.find((t) => isOpenTo(state, t) && !has(state, t));
  if (fresh) { const out = put(`new-${fresh}`, fresh, `You have no ${getRoom(fresh).name} yet.`, getRoom(fresh).line); if (out) return out; }
  const grand = grandSpot(state);
  if (grand) return grand.rank > 2 ? say('grand', 'You may make a place Grand.', 'It reaches twice as far. Choose well.', { to: 'level', floor: grand.floor })
    : say('best', 'You may make a place Grand.', `It has to be the best of its kind first. The most people would live near ${theRoom(grand)} on level ${grand.floor}.`, { to: 'level', floor: grand.floor }, raiseCost(grand));
  // With beds enough, only a happier silo brings more hands.
  if (want && r.openJobs > r.workers * 0.15 && moodOf(state).word !== 'Happy') { const out = put(`near-${want.type}`, want.type, r.openJobs === 1 ? 'One job has nobody to do it.' : `${r.openJobs} jobs have nobody to do them.`, `More people come to a happy silo, and ${want.text}`); if (out) return out; }
  if (empty.length) return say('empty', `Level ${empty[0]} is empty.`, 'Put something on it. Thieves like levels that stay empty.', { to: 'build', type: null, floor: empty[0] });
  const up = better(all.filter((x) => inUse(state, x) && x.rank < 3));
  if (up) return say('better', `${upper(theRoom(up))} on level ${up.floor} could be better.`, getRoom(up.type).better, { to: 'level', floor: up.floor }, raiseCost(up));
  if (next.length && !dig) return say('open', 'Open some more levels.', 'There is always room for one more place.', { to: 'open', floor: next[0] }, levelCost(next[0], state));
  if (seenTo) return say('wait', 'What people need is on its way.', seenTo.line);
  return say('fine', 'Everybody has what they need.', 'Let it run for a while.');
}
