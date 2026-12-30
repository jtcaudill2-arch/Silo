/**
 * whys.js: what decided a fight, said in one sentence.
 *
 *   whyLost(state, fight, res)  {reason, remedy}: what would have changed it most, and what that would have done to it. '' when it would not have made one of the four sentences better: nobody is told what they had before
 *   whyWon(state, fight, res)   what was good about it, or '' when there is nothing to say
 *
 * Neither guesses. Each thing that could have been otherwise is put into the sum
 * of the fight that was fought, one step at a time (one thing beside the door,
 * one squad, weapons for one squad, the next door), and whatever would have made
 * the biggest difference is the reason.
 */
import { BAL } from '../config/balance.js';
import { streamFor } from '../core/rng.js';
import { kindOf, KINDS } from '../data/enemies.js';
import { DOORS, SPOTS } from '../data/treasures.js';
import { everybody, named } from './people.js';
import { jobsAt } from './reckon.js';
import { door, spotsOf } from './gate.js';
import { gearOf } from './gear.js';
import { squads, ourSide, chosen, strengthOf, winChance, squadName, upper } from './fights.js';
import { tally, word } from './film.js';

const F = BAL.fight, G = BAL.gate;
const NOT_YET = 0.35; // a door nobody could have had yet is a reason only when nothing else comes near it
/** The thing for this kind of raiders: a Turret for Many, a Trap for Tough. */
export const rightFor = (kind) => (kind === 'many' ? 'turret' : 'trap');
/** What one thing beside a door of this step adds against `kind`. */
export const spotAdds = (what, kind, step) => (what === 'bags' ? G.bags : what === 'watch' ? G.watch : rightFor(kind) === what ? G.right : G.wrong)[step - 1] || 0;
const are = (names) => (names.length > 1 || /s$/.test(names[0]) ? 'were' : 'was');

/** Everything that could have been otherwise: [{n: strength it would have added, reason, would}]. */
function could(state, fight) {
  const kind = kindOf(fight.enemy.id), side = ourSide(state, fight), { who } = side, room = Math.max(0, F.most - who.length), out = [], add = (n, reason, would, counts = 1) => { if (n > 0.5) out.push({ n, reason, would, counts }); };
  const all = squads(state), here = fight.where === 'door', { name } = KINDS[kind], inBed = (s) => everybody(state).filter((p) => p.hurt && p.last === s.id && !who.includes(p.id));
  const sum = (list) => strengthOf(state, chosen(state, list, kind), kind).strength, worth = (list) => sum([...side.squads, ...list.map((s) => ({ ...s, by: 1 }))]) - sum(side.squads); // the best of all of them fight

  const away = all.filter((s) => s.away && !s.who.some((id) => who.includes(id))), home = all.filter((s) => !s.away && s.who.length && !s.who.some((id) => who.includes(id)));
  const say = (list) => named(list.map((s) => squadName(s.name)), 2), names = (list) => list.map((s) => squadName(s.name));
  if (!here && home.length) add(worth(home), `${upper(say(home))} stayed at home.`, `With ${say(home)} along`);
  const beds = all.map((s) => ({ ...s, who: inBed(s).map((p) => p.id) })).filter((s) => s.who.length), ill = beds.reduce((n, s) => n + s.who.length, 0);
  const both = here && away.length && ill && `${upper(say(away))} ${are(names(away))} outside, and the others were in bed.`;
  if (here && away.length) add(worth(away), who.length ? `${upper(say(away))} ${are(names(away))} outside when they came.` : both || `${upper(say(away))} ${are(names(away))} outside, and nobody else was there to stop them.`, `With ${say(away)} at home`);
  if (ill) add(worth(beds), both && !who.length ? both : who.length ? `${upper(word(ill))} of your fighters ${ill === 1 ? 'was' : 'were'} in bed.` : 'Everybody who could have stopped them was in bed.', 'With everybody out of bed');
  if (room) add(Math.min(room, jobsAt('barracks')) * F.person, who.length ? (here ? `There were only ${word(who.length)} of you at the Gate.` : `There were only ${word(who.length)} of you.`) : all.length ? 'There was nobody in your squads.' : 'You have no squad to stop them.', who.length ? 'With one more squad' : 'With a squad at the Gate');
  if (!who.length) return out; // a door and a Turret alone stop nobody

  // Weapons: the squad that would gain most by rifles, or by what the others carry.
  const none = (slot) => side.squads.length > 1 && side.squads.every((s) => !gearOf(state, s.id)[slot]);
  if (none('gun')) add(who.length * BAL.gear.rifles[kind], 'Your squads had only pipe guns.', 'With rifles for everybody');
  if (none('wear')) add(who.length * BAL.gear.armor.adds, 'Nobody had armor.', 'With armor for everybody');
  for (const s of side.squads) {
    const { gun, shown } = gearOf(state, s.id), g = BAL.gear[gun], other = kind === 'many' ? 'tough' : 'many', the = squadName(s.name);
    if (!g) add(s.who.length * BAL.gear.rifles[kind], `${upper(the)} had only pipe guns.`, `With rifles for ${the}`);
    else if (g[kind] < g[other]) add(s.who.length * (BAL.gear.rifles[kind] - g[kind]), `They were ${name}, and ${the} had the weapon for ${KINDS[other].name}.`, `With rifles for ${the}`);
    if (!shown) add(s.who.length * BAL.gear.armor.adds, `${upper(the)} had no armor.`, `With armor for ${the}`);
  }
  if (!here) return out;

  const now = door(state), right = rightFor(kind), spots = spotsOf(state).filter((x) => x.open), works = (x) => x.what && !x.building && !x.broken, has = spots.some((x) => works(x) && x.what === right);
  const best = spotAdds(right, kind, now.step), thing = SPOTS[right].name;
  for (const x of spots) {
    if (x.broken) add(spotAdds(x.what, kind, now.step), `The ${SPOTS[x.what].name} ${SPOTS[x.what].many ? 'were' : 'was'} broken.`, `With the ${SPOTS[x.what].name} mended`);
    if (x.next) add(spotAdds(x.next, kind, now.step) - (x.broken ? 0 : spotAdds(x.what, kind, now.step)), `The ${SPOTS[x.next].name} ${SPOTS[x.next].many ? 'were' : 'was'} not ready yet.`, `With the ${SPOTS[x.next].name} ready`);
    if (x.building) add(spotAdds(x.what, kind, now.step), `The ${SPOTS[x.what].name} ${SPOTS[x.what].many ? 'were' : 'was'} not ready yet.`, `With the ${SPOTS[x.what].name} ready`);
    if (!x.what) add(best, has ? 'There was still room beside the door, and nothing stood there.' : `They were ${name}, and there was no ${thing} beside the door.`, `With ${has ? 'one more' : 'a'} ${thing}`);
    else if (works(x) && x.what !== right) add(best - spotAdds(x.what, kind, now.step), has ? `They were ${name}, and the ${SPOTS[x.what].name} ${SPOTS[x.what].many ? 'do' : 'does'} little against ${name}.` : `They were ${name}, and there was no ${thing} beside the door.`, `With a ${thing} instead of the ${SPOTS[x.what].name}`);
  }
  if (DOORS[now.step + 1]) {
    const more = spots.filter(works).reduce((n, x) => n + spotAdds(x.what, kind, now.step + 1) - spotAdds(x.what, kind, now.step), G.door[now.step] - G.door[now.step - 1]);
    add(more, `The ${now.name} was too weak.`, `With a ${DOORS[now.step + 1].name}`, now.needs ? NOT_YET : 1);
  }
  return out;
}

/** Lost though it should not have been: nobody could have done much better, so it says no more than that, and not the same every time. */
const NO_LUCK = [() => 'You were the stronger ones, and had no luck.', (verb) => `On most days you would have ${verb}.`, () => 'You were stronger, and this time it went their way.'];
export function whyLost(state, fight, res) {
  const best = could(state, fight).sort((a, b) => b.n * b.counts - a.n * a.counts)[0], us = ourSide(state, fight), { times } = F.push[res.push] || F.push.steady, verb = fight.where === 'door' ? 'held' : 'won';
  const { likely, even } = F.words, step = (chance) => (chance >= 1 ? 3 : chance >= likely ? 2 : chance >= even ? 1 : 0), then = best ? step(winChance((us.who.length ? us.strength : 0) * times + best.n * times, fight.enemy.strength)) : 0;
  const remedy = then > step(res.chance) ? `${best.would} ${['', 'it could have gone either way', `you would most likely have ${verb}`, `you would have ${verb}`][then]}.` : '';
  if (res.pulledOut) return { reason: 'You pulled them back.', remedy };
  if (res.chance >= likely) return { reason: streamFor(state.meta.seed, 'no-luck', fight.id).pick(NO_LUCK)(verb), remedy };
  if (res.chance >= even && !remedy) return { reason: 'It was close. This time it went their way.', remedy };
  return { reason: best?.reason || 'They were stronger than you.', remedy };
}

export function whyWon(state, fight, res) {
  const got = tally(state, fight, res), n = (k) => (k === 1 ? 'one' : word(k));
  if (fight.where === 'door') {
    if (got.trap > 1 && got.trap >= got.turret) return `The Trap got ${n(got.trap)} of them.`;
    if (got.turret > 1) return `The Turret got ${n(got.turret)} of them.`;
    if (got.quick) return 'Only a few of them got in, through a gap in the door.';
    if (res.spared) return `The Sandbags kept ${n(res.spared)} more of you from being hurt.`;
  }
  return res.chance < F.words.even ? 'Nobody would have bet on you.' : res.chance < F.words.likely ? 'It was a close one.' : '';
}
