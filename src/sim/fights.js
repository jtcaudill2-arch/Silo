/**
 * fights.js: strength, who wins, and what it costs.
 *
 * A fight waits in `state.fight` until the player has said how hard to push.
 * The answer is fixed by the seed and that, so watching it again, or closing the
 * game in the middle, never rolls the dice twice.
 *
 *   {id, where: 'door' | 'silo', place, who: [ids], enemy: {id, count, strength}, story,
 *    push: null until it is chosen, then 'hard' | 'steady' | 'cover',
 *    from: the silo it is about, or null, trip, take, soft: the first raid of all,
 *    quiet: true, until: tick}   // far away: nobody has to look. It goes on by itself at that tick
 *
 *   squads(state)               every squad: {id, room, name, wins, gun, wear, who, away, strength, parts}
 *   strengthOf(state, list, kind)  {strength, parts: [{n, text}]} against 'many', 'tough', or null for either
 *   chosen(state, list, kind)   of these squads, whoever fights: the 24 best people of all of them, back in their squads, the strongest squad first
 *   best(list, of)              the ones of a list there is room for in a fight, by what each adds. The rule for it stands only here
 *   squadsHome(state), squadsBy(state, day)  the squads who are at home, and those who are or will be by the evening of `day`: back from outside, and up again
 *   doorStrength(state, kind, day)  whoever would meet raiders now, or on that evening, with the door and what stands beside it: {who, strength, parts, squads}
 *   ourSide(state, fight)       the same for a fight that waits. `parts` are [{n, text, what}], `what`: 'people', 'stars', a kind of gear, or as in adds() of gate.js
 *   winChance(us, them)         how often we win. From BAL.fight.words.sure on it is always: "You would hold." is a promise
 *   forecast(state, fight, push)  {share: 0..1, tone, words, why: [{n, text}], costs: [sentence, sentence?], hurt: [least, most]}, and for the rules {chance, us, them, dies: how often somebody does}
 *                               costs: what it costs, for both ends of it: "1 to 3 hurt." on a full bar, else "If you hold: 1 to 3 hurt." and "If they get in: 4 to 8, and somebody may die."
 *   wouldTake(state, fight)     the sentence for when nobody is there to stop them: the scrap, the floors, and who pays for it
 *   resolve(state, fight, push)   {won, how: 'won' | 'little' | 'badly', push, hurt: [ids], dead: [ids], spared: by Sandbags, chance, us, them}
 *   shown(state, fight)         the ids of those who are drawn, 14 at most
 *   script, pulled              the film, and the end of it once they are pulled back: film.js
 *   pullOut(state, fight, res, film, t)  it is lost from second t on: another `res`. Never worse than fighting on, and the sooner the fewer are hurt
 *   headcount(enemy, strength, most)  how many of them there are
 *   settle(state, fight, res)   everything it did: {actions, lines: [{tone, text, is}], news, floors, scrap, coils, stop, reason, wish, good}. `is`: 'reason', 'wish' or 'good' for those three, one sentence each and '' for none
 *   getIn(state, fight, res)    what raiders do inside; path(state)  the floors they could get to, in order, and never past a Sheriff. They run past the first few of them
 *   autoFight(state)            the actions, when nobody is at the screen
 */
import { BAL, TIME } from '../config/balance.js';
import { streamFor } from '../core/rng.js';
import { getEnemy, kindOf, PUSH } from '../data/enemies.js';
import { getSilo, theSilo } from '../data/silos.js';
import { theRoom, getRoom } from '../data/rooms.js';
import { getTreasure, SPOTS } from '../data/treasures.js';
import { reckon, inUse, isRunning, mendable, bedDays, placesIn } from './reckon.js';
import { apart, canWork, everybody, nameOf, named } from './people.js';
import { adds, spotsOf, standing } from './gate.js';
import { gearOf, gearName } from './gear.js';
import { whoText, bringsMore } from './raids.js';
import { homeAt, watching } from './outside.js';
import { whyLost, whyWon } from './whys.js';
import { word } from './film.js';

export { script, pulled } from './film.js';

const F = BAL.fight;
const dial = (state) => BAL.difficulty[state.meta.difficulty] || BAL.difficulty.standard;

// ------------------------------------------------------------ the squads ---

/** Every squad, from the top of the silo down. */
export function squads(state) {
  return Object.values(state.silo.rooms)
    .filter((r) => r.type === 'barracks' && inUse(state, r))
    .sort((a, b) => a.floor - b.floor)
    .map((room) => {
      const all = room.staff.map((id) => state.people[id]).filter(Boolean), q = state.squads[room.id];
      const away = all.find((p) => p.out)?.out ?? null;
      const s = { id: room.id, room, name: q?.name || 'Squad', wins: q?.wins || 0, gun: q?.gun || null, wear: q?.wear || null, who: all.map((p) => p.id), away };
      return { ...s, ...strengthOf(state, [s]) };
    });
}
export const squadsHome = (state) => squads(state).filter((s) => !s.away && s.who.length);
/** And those who will be there on the evening of `day`: home again, and with whoever is up by then. They go back to their squad, and whoever stood in for them and is no fighter leaves. */
export const squadsBy = (state, day) => squads(state).map((s) => {
  const up = everybody(state).filter((p) => p.hurt && p.last === s.id && state.clock.day + Math.floor(p.hurt) <= day);
  return up.length ? { ...s, by: day, who: [...s.who.map((id) => state.people[id]), ...up].sort((a, b) => worth(b) - worth(a)).slice(0, placesIn(s.room)).map((p) => p.id) } : s;
}).filter((s) => s.who.length && (!s.away || state.trips.some((t) => t.id === s.away && homeBy(state, t, day))));
/** Is whoever is on this trip back before raiders fight on the evening of `day`? With a train they walk in that same evening, a moment sooner. */
export const homeBy = (state, trip, day) => homeAt(state, trip) <= (day - 1) * TIME.cyclesPerDay + 2;

/** What a weapon adds for each person: against one kind, or on average. */
export const gunFor = (gun, kind) => { const g = BAL.gear[gun]; return !g ? 0 : kind ? g[kind] : (g.many + g.tough) / 2; };
/** And armor. */
const wearFor = (shown) => BAL.gear[shown]?.adds || 0;
/** Who of them can fight. `by`: a day by which those who are in it from their beds are up (squadsBy). */
const able = (state, s) => s.who.map((id) => state.people[id]).filter((p) => p && (p.hurt ? s.by : canWork(p) || p.out));
const worth = (p) => F.person + (p.talent === 'fighting' ? F.star * p.stars : 0);
/** What somebody adds to the squad in Barracks `id`. */
export const addsTo = (state, id, p, kind = null) => { const g = gearOf(state, id); return worth(p) + gunFor(g.gun, kind) + wearFor(g.shown); };

/** Strength as a sum in words. */
export function strengthOf(state, list, kind = null) {
  const parts = [], arms = new Map(), add = (n, text, what) => { if (n) parts.push({ n: Math.round(n), text, what }); };
  let people = 0, stars = 0;
  for (const s of list) {
    const who = able(state, s), g = gearOf(state, s.id), of = (n, id) => { if (n && who.length) arms.set(id, (arms.get(id) || 0) + n); };
    people += who.length;
    stars += who.reduce((n, p) => n + (p.talent === 'fighting' ? p.stars : 0), 0);
    of(who.length * gunFor(g.gun, kind), g.gun);
    of(who.length * wearFor(g.shown), g.shown);
  }
  add(people * F.person, 'Your people', 'people'); // no numbers: nobody should have to add up
  add(stars * F.star, 'Stars in a fight', 'stars');
  for (const [id, n] of arms) add(n, gearName(id), id);
  return { strength: parts.reduce((n, p) => n + p.n, 0), parts };
}

/** Of everybody on `list` the ones there is room for: whoever is best at it, and with two as good whoever stands first. */
export const best = (list, of) => [...list].sort((a, b) => of(b) - of(a)).slice(0, F.most);
/**
 * At most so many of us fight, and it is the best of all squads, not the best
 * squads: or a bigger squad of beginners would push out people with stars.
 */
export function chosen(state, list, kind = null) {
  const strong = (s) => ({ ...s, ...strengthOf(state, [s], kind) }), down = (a, b) => b.strength - a.strength || a.id - b.id;
  const teams = list.map(strong).sort(down), go = best(teams.flatMap((s) => able(state, s).sort((a, b) => worth(b) - worth(a) || a.id - b.id).map((p) => ({ s, id: p.id, n: addsTo(state, s.id, p, kind) }))), (x) => x.n);
  return teams.map((s) => ({ ...s, who: go.filter((x) => x.s === s).map((x) => x.id) })).filter((s) => s.who.length).map(strong).sort(down);
}

/** Everybody who would meet raiders now, or on the evening of `day`, and what the Gate does for them. */
export function doorStrength(state, kind = null, day = null, from = day ? squadsBy(state, day) : squadsHome(state)) {
  const list = chosen(state, from, kind), us = strengthOf(state, list, kind), parts = [...us.parts, ...adds(state, kind, day || undefined)];
  return { squads: list, who: list.flatMap((s) => s.who), parts, strength: parts.reduce((n, p) => n + p.n, 0) };
}

/** Our side of a fight that is waiting: whoever of `fight.who` is still there and can stand. Somebody may have died, left or been hurt since it began. */
export function ourSide(state, fight = state.fight) {
  const kind = kindOf(fight.enemy.id), list = squads(state).map((s) => ({ ...s, who: able(state, s).map((p) => p.id).filter((id) => fight.who.includes(id)) })).filter((s) => s.who.length);
  const us = strengthOf(state, list, kind), parts = [...us.parts, ...(fight.where === 'door' ? adds(state, kind) : [])];
  return { squads: list, who: list.flatMap((s) => s.who), parts, strength: parts.reduce((n, p) => n + p.n, 0) };
}

// --------------------------------------------------------------- the odds ---

/** How often. From `sure` on it is always, for everybody who asks: what is said to be sure is sure. */
export function winChance(us, them) {
  if (us <= 0) return 0;
  const a = us ** F.steep, b = them ** F.steep, k = a / (a + b);
  return k >= F.words.sure ? 1 : k;
}
const DOOR = ['You would hold.', 'You would most likely hold.', 'It could go either way.', 'They would most likely get in.'];
const WORDS = { // the last one is for an empty bar: that is as sure as a full one
  door: [...DOOR, 'They will get in.'], if: [...DOOR, 'They would get in.'], // `if` while nobody is on the way
  out: ['You would win.', 'You would most likely win.', 'It could go either way.', 'You would most likely lose.', 'You would lose.'],
};
const TONES = ['good', 'good', 'close', 'bad', 'bad'];
export const NOBODY = 'Nobody is there to stop them'; // a door and a Turret alone stop nobody
/** The one way it is ever said: a bar, a sentence, and at most four reasons. Whoever is against us is always one of them. */
export function told(chance, where, parts) {
  const { likely, even } = F.words, k = chance >= 1 ? 0 : chance >= likely ? 1 : chance >= even ? 2 : chance > 0 ? 3 : 4, big = (list) => list.sort((a, b) => Math.abs(b.n) - Math.abs(a.n)), them = parts.filter((p) => p.n < 0);
  return { share: chance, chance, tone: TONES[k], words: (WORDS[where] || WORDS.out)[k], why: big([...them, ...big(parts.filter((p) => p.n > 0)).slice(0, 4 - them.length)]).map(({ n, text }) => ({ n, text })) };
}
/** Who it is, as one of the reasons: "Raiders from Hollis", "Rippers", "The guards of Hollis". */
export const against = (where, enemy, from, strength) => ({ n: -Math.round(strength), text: where === 'door' ? whoText({ from, enemy }) : from ? `The guards of ${theSilo(from)}` : upper(getEnemy(enemy).name) });

/** Of ten who would be hurt, how many are spared by armor and by sandbags. */
function spared(state, fight, side, bags = true) {
  const n = side.who.length || 1, armor = side.squads.reduce((k, s) => k + (BAL.gear[gearOf(state, s.id).shown]?.spare || 0) * s.who.length, 0) / n;
  return Math.min(F.spareMost, armor + (bags && fight.where === 'door' ? standing(state, 'bags') * BAL.gate.spare : 0));
}

/**
 * How it would go. A won fight costs somebody their life so seldom that it is
 * hardly ever worth a word: where the words do not say it, nobody dies (mayWon).
 */
export function forecast(state, fight, push = PUSH) {
  const side = ourSide(state, fight), how = F.push[push] || F.push.steady, n = side.who.length, us = n ? side.strength * how.times : 0, them = fight.enemy.strength, foe = against(fight.where, fight.enemy.id, fight.from, them);
  const out = told(winChance(us, them), fight.where, n ? [...side.parts, foe] : [{ ...foe, text: NOBODY }]), close = Math.min(1, them / Math.max(1, us));
  // Whoever is hurt, as resolve() counts them: when it is won, and when it is lost.
  const share = how.hurt * (1 - spared(state, fight, side)), some = (of, times, most) => of.map((x, i) => Math.max(0, Math.min(most, (i ? Math.ceil : Math.floor)(n * x * times * share)))), won = some(F.hurtWon, close, n - 1), lost = some(F.hurtLost, 1, n);
  // How often somebody dies in a fight like this one: in the ones that are won, and in the ones that are lost.
  const bags = new Set(side.squads.filter((s) => gearOf(state, s.id).wear === 'bag').flatMap((s) => s.who)), may = n ? side.who.filter((id) => !state.people[id]?.legend && !bags.has(id)).length / n : 0;
  const rate = fight.soft ? 0 : dial(state).dies, kills = !!rate && !!may, one = ([lo, hi], times, each) => 1 - (1 - Math.min(1, each * rate)) ** (n * may * share * times * (lo + hi) / 2);
  const inWon = kills ? one(F.hurtWon, close, F.diesWon) : 0, mayWon = inWon >= F.mayDie, inLost = !kills ? 0 : us >= them * F.little || !F.dead.badly[0] ? one(F.hurtLost, 1, F.diesLost) : 1;
  const dies = out.chance * (mayWon ? inWon : 0) + (1 - out.chance) * inLost;
  return { ...out, us, them, parts: side.parts, hurt: out.chance >= 0.5 ? won : lost, dies, mayWon, costs: n ? costs(fight, out.chance, won, mayWon, lost, kills) : fight.where === 'door' ? [wouldTake(state, fight)] : [] };
}
/** "Nobody hurt.", "1 to 3 hurt.", "1 to 3 hurt, and somebody may die." `after`: the word stood in the sentence before: "4 to 8, and somebody may die." */
function cost([lo, hi], dies, after = false) {
  const n = !hi ? 'nobody' : !lo ? (hi === 1 ? 'maybe 1' : `up to ${hi}`) : lo === hi ? `${hi}` : `${lo} ${hi === lo + 1 ? 'or' : 'to'} ${hi}`;
  return `${n}${after && dies ? '' : ' hurt'}${dies ? ', and somebody may die' : ''}.`;
}
/** Both ends of it, or the one there is: a number that is only true when it goes well is said as just that. */
function costs(fight, chance, won, mayWon, lost, kills) {
  if (chance >= 1) return [upper(cost(won, mayWon))];
  const [good, bad] = fight.where === 'door' ? ['If you hold', 'If they get in'] : ['If you win', 'If you lose'];
  return [`${good}: ${cost(won, mayWon)}`, `${bad}: ${cost(lost, kills, true)}`];
}

/** What it costs when nobody is there to stop them, all of it, to be read before they are let in. */
export function wouldTake(state, fight) {
  const { scrap, floors, hurt, dead } = getIn(state, fight), n = floors.length, does = [scrap && `take ${scrap} scrap`, n && `wreck ${n === 1 ? 'a floor' : `${word(n)} floors`}`].filter(Boolean).join(' and ');
  const took = does ? `They will ${does}.` : 'There is nothing here for them to take.';
  const pay = [dead.length && 'will die', hurt.length && 'will be hurt'], say = [dead.length, hurt.length].map((k, i) => (k ? `${word(k)}${i && dead.length ? '' : ' of you'} ${pay[i]}` : '')).filter(Boolean);
  return say.length ? `${took} ${upper(say.join(' and '))} trying to stop them.` : took;
}

// ------------------------------------------------------------- the result ---

/** Who wins, who is hurt, who dies. Always the same for the same push. */
export function resolve(state, fight, push = PUSH) {
  const rng = streamFor(state.meta.seed, 'fight', fight.id, push), f = forecast(state, fight, push), side = ourSide(state, fight), n = side.who.length;
  const won = rng.chance(f.chance), how = won ? 'won' : f.us >= f.them * F.little ? 'little' : 'badly', [lo, hi] = won ? F.hurtWon : F.hurtLost, close = won ? Math.min(1, f.them / Math.max(1, f.us)) : 1;
  const most = won ? n - 1 : n, all = n * rng.float(lo, hi) * close * F.push[push].hurt, many = (bags) => Math.max(0, Math.min(most, Math.round(all * (1 - spared(state, fight, side, bags)))));
  const hurt = rng.shuffle([...side.who]).slice(0, many(true));
  const safe = new Set(side.squads.filter((s) => gearOf(state, s.id).wear === 'bag').flatMap((s) => s.who)), dies = (won ? F.diesWon : F.diesLost) * dial(state).dies;
  const [least, worst] = fight.soft || !dial(state).dies || (won && !f.mayWon) ? [0, 0] : F.dead[how], may = hurt.filter((id) => !state.people[id]?.legend && !safe.has(id));
  const dead = may.filter(() => rng.chance(dies)).slice(0, worst);
  for (const id of may) if (dead.length < least && !dead.includes(id)) dead.push(id);
  return { won, how, push, hurt, dead, spared: many(false) - many(true), chance: f.chance, us: f.us, them: f.them };
}

/** Everybody there, as far as there is room for them: some of each squad. */
export function shown(state, fight) {
  const teams = ourSide(state, fight).squads.map((s) => [...s.who]), out = [];
  while (out.length < F.mostShown && teams.some((x) => x.length)) for (const x of teams) if (x.length && out.length < F.mostShown) out.push(x.shift());
  return out;
}

/** Pull them out at second `t`: it is lost, and most of those still standing stay that way. Each of the others has one throw of the dice, whenever it is: waiting longer is never better. */
export function pullOut(state, fight, res, film, t) {
  const already = new Set(film.beats.filter((b) => b.kind === 'down' && b.t <= t).map((b) => b.id));
  const hurt = res.hurt.filter((id) => already.has(id) || streamFor(state.meta.seed, 'pull-out', fight.id, id).chance(F.pullOutHurt));
  return { ...res, won: false, how: res.how === 'badly' ? 'badly' : 'little', pulledOut: true, hurt, dead: res.dead.filter((id) => already.has(id)) };
}

// -------------------------------------------------------- what comes of it ---

/** Everything the fight did. The lines are the report. Whoever is no longer here cannot be hurt any more. */
export function settle(state, fight, res) {
  const actions = [], lines = [], enemy = getEnemy(fight.enemy.id), silo = fight.from ? getSilo(fight.from) : null, name = silo && theSilo(silo.id), { day } = state.clock, us = ourSide(state, fight), side = us.squads;
  const they = silo && fight.where === 'door' ? `raiders from ${name}` : silo ? `the guards of ${name}` : enemy.name, here = (ids) => ids.filter((id) => state.people[id]), dead = here(res.dead), only = here(res.hurt).filter((id) => !dead.includes(id));
  const sooner = (id) => { const s = side.find((q) => q.who.includes(id)); return (s && BAL.gear[gearOf(state, s.id).shown]?.sooner) || 0; }, bed = (id) => Math.max(1, bedDays(state) - sooner(id));
  for (const id of only) actions.push({ type: 'HURT', who: id, days: bed(id), how: `Hurt fighting ${they}.` });
  for (const id of dead) actions.push({ type: 'DIE', who: id, cause: `Killed by ${they}` });
  if (res.won) { for (const s of side) actions.push({ type: 'SQUAD', id: s.id, patch: { wins: s.wins + 1 } }); actions.push({ type: 'STAT', key: 'won' }); }
  const say = (tone, text, is = null) => { if (text) lines.push(is ? { tone, text, is } : { tone, text }); };
  const good = res.won ? whyWon(state, fight, res) : '', { reason, remedy } = res.won ? { reason: '', remedy: '' } : whyLost(state, fight, res);
  const next = 'They will be more next time.'; // or the bar that falls after a win, or after the gentle first one, looks like a mistake
  let more = {}, wish = remedy, coils = 0; // more: what raiders did inside, for the card and the picture

  if (fight.where === 'door') {
    const { raids } = state, there = us.who.length > 0;
    if (silo) actions.push({ type: 'SILO', id: silo.id, patch: { met: true, raided: day, ...(res.won ? { beaten: day } : {}) } }); // whoever has been at the Gate is known from then on
    actions.push({ type: 'RAIDS', patch: { coming: null, next: day + (res.won || !there ? BAL.raids.every : BAL.raids.rest), count: raids.count + 1, won: raids.won + (res.won ? 1 : 0), row: res.won ? raids.row + 1 : 0 } });
    if (res.won) {
      const left = Math.round(fight.enemy.strength * BAL.raids.leaves);
      coils = BAL.raids.coils; // in the wrecks of whatever they came with, whoever they were
      say('good', enemy.human ? `They ran, and left ${left} scrap and ${aCoil(coils)}.` : `They are gone. Nothing was taken, and there was ${aCoil(coils)} in what they dug up.`);
      actions.push({ type: 'STORES', add: { scrap: enemy.human ? left : 0, coils } });
      if (fight.soft || !raids.won) say('close', next);
      if (silo && !watching(state, silo.id)) say('good', `${silo.name} has fewer guards for a few days.`); // while they watch their door nobody can go there anyway
      actions.push({ type: 'MOOD', n: BAL.mood.won, text: 'Raiders beaten', days: BAL.mood.wonDays });
    } else {
      more = getIn(state, fight, res); actions.push(...more.actions); lines.push(...more.lines);
      if (silo && more.scrap) wish = `${silo.name} has your ${more.scrap} scrap.`; // and then nobody says a second time that it was taken
      else if (more.scrap) lines.unshift({ tone: 'bad', text: `They took ${more.scrap} scrap.` });
    }
  } else {
    const trip = state.trips.find((t) => t.id === fight.trip);
    actions.push({ type: 'TRIP_SET', id: fight.trip, patch: res.won ? { fought: true, won: true } : { fought: true, won: false, treasure: null, guests: 0, scrap: 0, coils: 0 } });
    if (res.won && fight.take) { actions.push({ type: 'SILO', id: silo.id, patch: { taken: true, stance: 'taken' } }); say('good', `${silo.name} is yours. It sends you scrap every day.`); }
    if (res.won && trip) say('good', `They are bringing it home: ${named([trip.treasure && low(getTreasure(trip.treasure).name), trip.scrap && `${trip.scrap} scrap`, trip.coils && aCoil(trip.coils), trip.guests && (trip.guests === 1 ? 'one person' : `${trip.guests} people`)].filter(Boolean), 3)}.`);
    if (res.won && silo && bringsMore(state, silo.id)) say('close', 'From now on stronger raiders come to your Gate.');
    if (!res.won) { say('bad', 'They are coming home with nothing.'); if (silo && trip?.treasure) wish = `${silo.name} still has ${low(getTreasure(trip.treasure).name)}.`; }
  }
  const names = (ids) => named(apart(ids.map((id) => state.people[id])), F.named), full = (ids) => named(ids.map((id) => nameOf(state.people[id])), F.named), days = only.length ? Math.max(...only.map(bed)) : 0;
  say('good', good, 'good');
  if (dead.length) say('bad', `${full(dead)} ${dead.length === 1 ? 'was' : 'were'} killed by ${they}.`);
  if (only.length) say('close', `${names(only)} ${only.length === 1 ? 'is' : 'are'} hurt. ${days === 1 ? 'A day' : `${days} days`} in bed.`);
  else if (!dead.length && us.who.length) say('good', 'Nobody was hurt.');
  if (!res.won && fight.where === 'door' && us.who.length) say('close', enemy.human ? 'They have what they came for, and stay away for a while.' : 'They will stay away for a while.');
  if (!res.won && fight.soft) say('close', next);
  say('close', reason, 'reason'); say('close', wish, 'wish');
  // For the days to look back on.
  const what = fight.where === 'door' ? (res.won ? `You held the Gate against ${silo ? name : enemy.name}.` : `${silo ? `Raiders from ${name}` : upper(enemy.name)} got in.`)
    : res.won ? (fight.take ? `You took ${name}.` : `You beat the guards of ${name}.`) : `The guards of ${name} beat you.`;
  const news = { kind: 'fight', tone: res.won ? 'good' : 'bad', who: only.slice(0, 2), silo: silo?.id ?? null, where: fight.where, text: [what, dead.length ? `${names(dead)} died.` : '', only.length ? `${names(only)} ${only.length === 1 ? 'was' : 'were'} hurt.` : ''].filter(Boolean).join(' ') };
  actions.push({ type: 'JOT', ...news });
  if (state.wait === 'fight') actions.push({ type: 'WAIT', for: null }); // first: the silo is saved the moment the fight is over
  actions.push({ type: 'FIGHT', fight: null });
  return { actions, lines, news, floors: more.floors || [], scrap: more.scrap || 0, coils, stop: more.stop ?? null, reason, wish, good };
}
/** "a coil", "2 coils" */
export const aCoil = (n) => (n === 1 ? 'a coil' : `${n} coils`);

/** "the Lanterns" */
export const squadName = (name) => (/^(squad|the) /i.test(name) ? name : `the ${name}${name.endsWith('s') ? '' : 's'}`);
export const upper = (text) => text.charAt(0).toUpperCase() + text.slice(1);
export const low = (text) => text.charAt(0).toLowerCase() + text.slice(1);

/** How many places they may run past before they begin. */
const wanders = (state) => { const { from, wander } = BAL.raids.floors, open = state.silo.floors.filter((f) => f.open).length; return open < from ? 0 : Math.floor(open / wander); };
/**
 * They are through the Gate. They come down the stair, run past a few places in
 * a big silo, and wreck the next ones they get to: never Homes, a Barracks or the last of what nobody can do
 * without, and never past a Sheriff. {actions, lines, floors, scrap, spot, stop: the floor of a Sheriff who held them up, or null}
 * A place keeps its level, whatever they do to it.
 */
export function getIn(state, fight, res = { how: 'badly' }) {
  const R = BAL.raids, rng = streamFor(state.meta.seed, 'got-in', fight.id), actions = [], lines = [], there = ourSide(state, fight).who.length > 0, silo = fight.from && getSilo(fight.from);
  const most = fight.soft ? 0 : Math.min(dial(state).wrecks ?? Infinity, R.floors[there ? res.how : 'badly']), ways = path(state);
  // By the dice of this raid they run past a few first, though never past the last ones there are.
  const skip = Math.min(ways.stop ? Infinity : Math.max(0, ways.length - most), rng.int(0, wanders(state))), floors = ways.slice(skip, skip + most), stop = floors.length < most ? ways.stop : null;
  const scrap = Math.floor(Math.min(state.stores.scrap * R.takeMost, reckon(state).scrap * (fight.soft ? R.takeFirst : R.takes * Math.max(1, floors.length))));
  const broken = breaks(state, fight), next = broken != null && spotsOf(state)[broken].next;
  actions.push({ type: 'RAIDED', from: fight.from || null, enemy: fight.enemy.id, count: fight.enemy.count, floors, spot: next ? null : broken, scrap });
  if (next) actions.push({ type: 'SPOT', spot: broken, thing: { ...state.gate.spots[broken], worn: true } }); // what is to take its place in the morning is not broken with it
  if (floors.length) lines.push({ tone: 'bad', text: `They wrecked ${named(floors.map((n) => `${theRoom(state.silo.rooms[n])} on floor ${n}`), 3)}.` });
  if (stop) lines.push({ tone: 'good', text: `The Sheriff stopped them on floor ${stop}.` });
  if (broken != null) { const { name, many } = SPOTS[spotsOf(state)[broken].what]; lines.push({ tone: 'bad', text: `The ${name} ${many ? 'are' : 'is'} broken.` }); }
  let inWay = [], lost = [];
  if (!there && !fight.soft) {
    // Nobody was at the Gate, so it was whoever stood in the way.
    const hurt = rng.shuffle(Object.values(state.people).filter((p) => canWork(p) && !p.legend)).slice(0, R.inTheWay), [least, most] = dial(state).dies ? F.dead.badly : [0, 0];
    const dead = hurt.slice(0, Math.max(least, Math.min(most, hurt.filter(() => rng.chance(F.diesLost * dial(state).dies)).length)));
    lost = dead; inWay = hurt.filter((p) => !dead.includes(p));
    for (const p of hurt) actions.push(dead.includes(p) ? { type: 'DIE', who: p.id, cause: `Killed when ${silo ? `raiders from ${theSilo(silo.id)}` : getEnemy(fight.enemy.id).name} got in` } : { type: 'HURT', who: p.id, days: bedDays(state), how: 'Hurt when raiders got in.' });
    if (dead.length) lines.push({ tone: 'bad', text: `${named(dead.map(nameOf), F.named)} died trying to stop them.` });
    if (inWay.length) lines.push({ tone: 'bad', text: `${named(apart(inWay), 3)} ${inWay.length === 1 ? 'was' : 'were'} hurt trying to stop them.` });
  }
  actions.push({ type: 'MOOD', n: BAL.mood.lost, text: 'Raiders got in', days: BAL.mood.wonDays });
  return { actions, lines, floors, scrap, spot: broken, stop, hurt: inWay.map((p) => p.id), dead: lost.map((p) => p.id) };
}

/** What of the things beside the door does not outlast a lost fight: the number of its spot, or null. */
export const breaks = (state, fight) => (fight.soft ? null : streamFor(state.meta.seed, 'breaks', fight.id).pick(spotsOf(state).filter((x) => x.open && x.what && !x.building && !x.broken))?.n ?? null);

/** What there has to be one of, whatever else makes the same: an Orchard is no Farm. */
const NEVER_LAST = ['hydroponics', 'water_reclaimer', 'generator_hall', 'recycling'];
/** The floors raiders could get to, from the top, as far down as they ever get. `stop` on the list: the floor of the Sheriff they do not get past, or null. */
export function path(state) {
  const all = Object.values(state.silo.rooms).sort((a, b) => a.floor - b.floor), stop = all.find((r) => r.type === 'sheriff' && isRunning(state, r))?.floor ?? null, out = [];
  const feeds = (r) => (getRoom(r.type).each ? getRoom(r.type).makes : null), other = (r, like) => all.some((x) => x !== r && like(x) && inUse(state, x) && !out.includes(x.floor));
  for (const r of all) {
    if (stop && r.floor >= stop) break;
    if (!mendable(state, r) || r.type === 'barracks' || r.staff.some((id) => state.people[id]?.out)) continue;
    if (feeds(r) && !other(r, (x) => feeds(x) === feeds(r))) continue; // the last there would be, after the ones above it
    if (NEVER_LAST.includes(r.type) && !other(r, (x) => x.type === r.type)) continue;
    out.push(r.floor);
  }
  return Object.assign(out.slice(0, wanders(state) + BAL.raids.floors.badly), { stop });
}

/** How many of them there are, and no more than `most`: they are tougher ones then. */
export const headcount = (enemyId, strength, most = Infinity) => (getEnemy(enemyId).unique ? 1 : Math.max(2, Math.min(F.countMost, most, Math.round(strength / getEnemy(enemyId).each))));

/** Nobody is at the screen: as it was meant to be fought, straight away. */
export function autoFight(state) {
  const { fight } = state;
  return settle(state, fight, resolve(state, fight, fight.push || PUSH)).actions;
}
