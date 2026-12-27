/**
 * callers.js — people who get as far as the mayor's door.
 *
 * Dealt from the same deck as data/incidents.js and written the same way, with
 * these on top:
 *   cast     the keys of the data that are residents. Their faces are on the
 *            card, and when one of them dies the question goes with them.
 *   faces    (s, d) => people on the card who are not residents yet
 *   stands   (s, d) => false once the thing it is about is over
 *   once     never comes round twice
 *   gap      days before it can, if not the usual
 *   follow   never dealt. It comes back from an earlier answer, by comeBack(),
 *            with the same people in it.
 * Unlike an incident these can kill, and the answer says so before you pick it.
 * Odds are whole tenths, so the number on the card is the number rolled.
 */

import { BAL } from '../config/balance.js';
import { roomName, output } from './incidents.js';
import {
  all, sized, log, res, order, morale, research, rep, crime, later, wear, touch, present, working, who, first,
} from './outcomes.js';
import { newcomers, takeIn } from '../sim/newcomers.js';
import { fullName, topSkill, areKin } from '../sim/population.js';
import { partnerOf } from '../sim/people.js';
import { squadCap } from '../sim/military.js';
import { inService } from '../sim/economy.js';
import { boosts } from '../sim/layout.js';

const K = BAL.callers;

// ---------------------------------------------------------------- odds ---

const tenth = (p) => Math.round(Math.max(K.least, Math.min(K.most, p)) * 10) / 10;
const inTen = (p) => `${Math.round(p * 10)} in 10`;

/** How likely somebody is to get up the hatch and back. */
const hatchRaw = (c) => K.hatch.base + c.stats.agi * K.hatch.agility + (c.health - K.hatch.healthFrom) * K.hatch.health -
  Math.max(0, c.age - K.hatch.oldFrom) * K.hatch.perYear;
const hatchOdds = (c) => tenth(hatchRaw(c));
const walkOdds = (c) => tenth(hatchRaw(c) * K.walk);
const hatchLoad = (c) => {
  const scrap = K.hatch.scrap + Math.round(c.stats.str * K.hatch.strength);
  return { scrap, parts: Math.round(scrap / K.hatch.partsPer) };
};
const fightOdds = (a, b, by = 0) =>
  tenth(K.fight.base + by + ((a.skills.combat || 0) + (b.skills.combat || 0)) / 2 * K.fight.combat + (a.stats.str + b.stats.str) * K.fight.strength);
const voteOdds = (s) => tenth(K.vote.base + (s.order.value - K.vote.orderFrom) * K.vote.order);
const draughtsOdds = (c) => tenth(K.draughts.base + c.stats.int * K.draughts.wits);

// --------------------------------------------------------------- people ---

const age = (s, id) => Math.floor(s.citizens[id]?.age || 0);
/** Grown, at home, and not in a squad. */
const hands = (s, to = 62) => present(s, 18, to).filter((c) => c.squadId == null);
const soldiers = (s) => present(s).filter((c) => c.squadId != null);
const some = (rng, pool, n) => (pool.length >= n ? rng.sample(pool, n).map((c) => c.id) : null);
const note = (id, text) => ({ type: 'CITIZEN_HISTORY', id, text });
const bond = (a, b, by) => ({ type: 'RELATIONSHIP_DELTA', edges: [[a, b, by]] });
/** They stop believing in the office, and take the other side if there is a rising. */
const turn = (id) => ({ type: 'CITIZEN_TRAIT', id, trait: 'dissident' });
const die = (s, id, cause, how) => ({ type: 'CITIZEN_DIE', id, cause, text: `${who(s, id)}, ${age(s, id)}, ${how}` });
const learn = (s, ids, skill, by) => ({
  type: 'CITIZENS_PATCH',
  patches: [ids].flat().map((id) => s.citizens[id]).filter(Boolean)
    .map((c) => ({ id: c.id, skills: { ...c.skills, [skill]: Math.min(BAL.citizens.skillMax, (c.skills[skill] || 0) + by) } })),
});
/** The people who know least about something, who are the ones worth teaching it to. */
const learners = (s, skill, n, not = []) => present(s, 16, 45).filter((c) => !not.includes(c.id))
  .sort((a, b) => (a.skills[skill] || 0) - (b.skills[skill] || 0)).slice(0, n).map((c) => c.id);
const leaveSquad = (s, id) => ({ type: 'SQUAD_MEMBER', squadId: s.citizens[id].squadId, citizenId: id, remove: true });
/** A squad at home with a place in it: their old one if it can be. */
const squadFor = (s, old) => Object.values(s.military.squads)
  .filter((q) => !q.deployed && q.members.length < squadCap(s))
  .sort((a, b) => (b.id === String(old)) - (a.id === String(old)))[0] || null;

// --------------------------------------------------------- places, silos ---

const sealedFloor = (s) => s.silo.floors.find((f) => !f.excavated)?.n ?? null;
const sealed = (s, d) => !s.silo.floors[d.floor - 1]?.excavated;
const onFloor = (s, d) => `Level ${d.floor}`;
const place = (r) => ({ room: r.id, type: r.type, floor: r.floor });
const dark = (s) => Object.values(s.silo.rooms).filter((r) => !inService(r) && !s.silo.floors[r.floor - 1]?.occupied);
const stillDark = (s, d) => dark(s).some((r) => r.id === d.room);
/** Do these two rooms still stand together, and still change one another? */
const beside = (s, id, other) => !!s.silo.rooms[id] && boosts(s, s.silo.rooms[id]).some((b) => b.room.id === other);

const siloName = (s, d) => s.world.silos[d.silo]?.name || 'the other silo';
const talking = (x) => !!x && !['collapsed', 'unknown'].includes(x.status) && x.contact !== 'satellite';
const rivals = (s) => Object.values(s.world.silos).filter((x) => talking(x) && x.known);
const enemyOf = (s, x) => (x.treaties || []).filter((t) => t.kind === 'war').map((t) => s.world.silos[t.with]).find(talking) || null;

/** Bring the same people back to the door in a few days, about what was said today. */
const comeBack = (s, days, id, data) => later(s, days, 'caller', { ...data, id });

/** Who was carrying it all, before they are anybody's resident. */
const quartermaster = (s, d, real) => newcomers(s, `ledger:${d.n}`, [[30, 55]], { real, history: `Left ${siloName(s, d)} with its ledger.` })
  .map((c) => ({ ...c, skills: { ...c.skills, admin: Math.min(BAL.citizens.skillMax, Math.max(50, ...Object.values(c.skills)) + 5) } }));
const hider = (s, d, real) => newcomers(s, `supper:${d.room}`, [[19, 45]], { real, history: `Lived in the dark on level ${d.floor}, on somebody else's supper.` });
const wounded = (s, d, n, real) => newcomers(s, `wounded:${d.n}`, [[19, 30], [22, 45], [25, 50]].slice(0, n), { real, health: 50, history: `Carried in from ${siloName(s, d)}'s war.` });
const knockers = (s, d, n, health) => newcomers(s, `knock:${d.floor}`, [[20, 44], [17, 40], [24, 46]].slice(0, n), { real: true, health, history: `Found behind the seal on level ${d.floor}.` });
const tagName = (s, d) => fullName(newcomers(s, `tag:${d.n}`, [[19, 20]])[0]);

function hatchRun(s, id, roll) {
  const c = s.citizens[id];
  const load = hatchLoad(c);
  if (roll.chance(hatchOdds(c))) {
    return all(res(load), touch(s, id, { radiation: 9, morale: 18 }), note(id, 'Went up the hatch for the crate truck and came back.'), morale(3),
      log('good', `Thirty-eight minutes. ${first(s, id)} came down the ladder grey to the elbows with ${load.scrap} scrap and ${load.parts} parts, and cannot stop talking.`));
  }
  if (roll.chance(K.hatch.dies)) {
    return all(die(s, id, 'exposure on the surface', 'went up the hatch and did not come back.'), morale(-5),
      log('bad', `Fifty minutes, then sixty. ${first(s, id)} is not coming back, and somebody has to be the one to close the hatch.`));
  }
  return all(touch(s, id, { health: -48, radiation: 30 }), note(id, 'Went up the hatch. Was carried back down it.'), morale(-2),
    log('bad', `${first(s, id)} got back to the ladder and no further, and was carried the rest of the way. They brought nothing. They are alive.`));
}
const hatchHint = (c) => `Risky. ${inTen(hatchOdds(c))} back with ${hatchLoad(c).scrap} scrap and ${hatchLoad(c).parts} parts. If not, they are badly hurt, and ${inTen(K.hatch.dies)} it kills them.`;

/** Two of ours against the people in the road. */
const roadHaul = (s) => ({ ammo: sized(s, 30), parts: sized(s, 12) });
function clearTheRoad(s, d, roll, by) {
  const { ammo, parts } = roadHaul(s);
  if (roll.chance(fightOdds(s.citizens[d.a], s.citizens[d.b], by))) {
    return all(res({ ammo, parts }), note(d.a, 'Cleared the road to the outer door.'), note(d.b, 'Cleared the road to the outer door.'), order(3, 'the road'), morale(5),
      log('good', `It was over very quickly. ${first(s, d.a)} came down with ${parts} parts, ${ammo} ammo and a chair.`));
  }
  return all(die(s, d.b, 'a fight on the road', 'was killed in the road outside the outer door.'), touch(s, d.a, { health: -40 }), morale(-6),
    log('bad', `${first(s, d.a)} came down the stair without ${first(s, d.b)} and sat on the bottom step. The door held. That is the most anybody says about it.`));
}
const clearHint = (s, d, by) => `Risky. ${inTen(fightOdds(s.citizens[d.a], s.citizens[d.b], by))} they win, and bring back ${roadHaul(s).ammo} ammo and ${roadHaul(s).parts} parts. If not, ${first(s, d.b)} dies and ${first(s, d.a)} is hurt.`;

export const CALLERS = {
  // ------------------------------------------------------------ the first days ---
  knocking: {
    weight: 14, once: true, cast: ['a'],
    setup: (s, rng) => {
      const floor = sealedFloor(s);
      const a = rng.pick(hands(s));
      return a && floor >= 5 && floor <= 20 && s.silo.excavating?.floor !== floor ? { a: a.id, floor } : null;
    },
    stands: sealed,
    where: 'The stair',
    title: 'Knocking',
    text: (s, d) => `${who(s, d.a)} has come up the stair two steps at a time. Three knocks, a pause, three more, from behind the seal on level ${d.floor}. Nobody has been down there in forty years.`,
    options: (s, d) => [
      { id: 'open', label: 'Cut a way through tonight', detail: 'Whoever it is comes in, stays, and has to be fed.', cost: { scrap: sized(s, 35) }, tone: 'good' },
      { id: 'knock', label: 'Knock back, and wait', detail: 'Order falls a little. They may not be able to wait.' },
      { id: 'plate', label: 'Weld a plate across it', detail: `Order rises. Mood falls a lot, and ${first(s, d.a)} has to hold the plate.`, tone: 'bad' },
    ],
    answer: (s, d, id) => {
      if (id === 'open') return all(takeIn(knockers(s, d, 3, 60)), order(2, 'the rescue'), morale(4), log('good', 'Three people, grey with dust, holding on to each other. They had worked out the shift bell. They thought that you were the ones who were lost.', d.floor));
      if (id === 'plate') return all(touch(s, d.a, { morale: -20 }), note(d.a, 'Heard the knocking. Held the plate while it was welded.'), order(6, 'the plate'), morale(-7), log('bad', 'It took one shift to weld. You could hear it through the plate for two more.', d.floor));
      return all(order(-1, 'the knocking'), comeBack(s, 1, 'knocking_stops', { a: d.a, floor: d.floor }), log('alert', `${first(s, d.a)} knocked three times. The answer came straight away, and faster.`, d.floor));
    },
    lapse: 'knock',
  },
  knocking_stops: {
    follow: true, cast: ['a'], stands: sealed,
    where: onFloor,
    title: 'The knocking has stopped',
    text: (s, d) => `${who(s, d.a)} has sat by the seal on level ${d.floor} since you knocked back. An hour ago it went quiet. They would like to open it. They would like you to be there.`,
    options: (s) => [
      { id: 'open', label: 'Open it', detail: 'Anybody still alive comes in and stays. Mood falls a little.', cost: { scrap: sized(s, 35) } },
      { id: 'leave', label: 'Leave it shut', detail: 'Mood falls a lot. Everybody will know.', tone: 'bad' },
    ],
    answer: (s, d, id) => {
      if (id === 'open') return all(takeIn(knockers(s, d, 1, 30)), touch(s, d.a, { morale: 10 }), morale(-3), log('plain', 'There were three of them. One is still breathing, and asks what took you so long. They are not angry, which is worse.', d.floor));
      return all(touch(s, d.a, { morale: -25 }), note(d.a, 'Asked you to open the door. You did not.'), morale(-6), log('bad', 'Nobody said anything. They take the long way round on that landing now.', d.floor));
    },
    lapse: 'leave',
  },

  hatch: {
    // The way out for a silo that has no airlock yet. With one, squads go instead.
    // That is only the first few days, so it comes up more than most.
    weight: 40, cast: ['a', 'b'],
    setup: (s, rng) => {
      if (s.clock.day < 2 || working(s, ['airlock']).length || hands(s).length < 8) return null;
      const a = rng.pick(hands(s).sort((x, y) => hatchRaw(y) - hatchRaw(x)).slice(0, 5));
      const b = rng.pick(hands(s).filter((c) => c.id !== a.id).sort((x, y) => y.stats.str - x.stats.str).slice(0, 5));
      return { a: a.id, b: b.id };
    },
    stands: (s) => !working(s, ['airlock']).length,
    where: 'Level 1',
    title: 'The hatch on floor one',
    text: () => 'Until there is a working airlock there is only the maintenance hatch. Forty yards past it a crate truck lies on its side. You can see it through the glass. The air up there gives a person fifty minutes and a small dose, and two people have their hands up.',
    options: (s, d) => [
      { id: 'a', label: `Send ${first(s, d.a)}, who is quick`, detail: hatchHint(s.citizens[d.a]) },
      { id: 'b', label: `Send ${first(s, d.b)}, who is strong`, detail: hatchHint(s.citizens[d.b]) },
      { id: 'no', label: 'Nobody goes', detail: 'Nobody dies and nothing comes in. Order rises a little.' },
    ],
    answer: (s, d, id, roll) => {
      if (id === 'no') return all(order(1, 'keeping the hatch shut'), log('plain', `Two hands went down. ${first(s, d.a)} looked relieved and ${first(s, d.b)} did not.`));
      return hatchRun(s, d[id], roll);
    },
    lapse: 'no',
  },

  two_rooms: {
    weight: 7, cast: ['a'],
    setup: (s, rng) => {
      const a = rng.pick(hands(s));
      return a && s.resources.food > 80 && working(s, ['hydroponics'], true).length ? { a: a.id, food: sized(s, 50) } : null;
    },
    where: 'The main board',
    title: 'One breaker, two rooms',
    text: (s, d) => `A relay has gone in the main board. ${who(s, d.a)} can keep the crop lamps on tonight or the heat in the bunks, not both. They are holding the wire while they ask you.`,
    options: (s, d) => [
      { id: 'fuses', label: 'Burn the spare fuses', detail: 'Both stay on.', cost: { parts: sized(s, 8) }, tone: 'good' },
      { id: 'crop', label: 'The crop', detail: 'A cold night for everybody. Mood falls.' },
      { id: 'bunks', label: 'The bunks', detail: `Lose ${d.food} food. Mood rises a little.` },
    ],
    answer: (s, d, id) => {
      if (id === 'fuses') return all(touch(s, d.a, { morale: 8 }), log('good', `Both stayed on. There are no spare fuses now, which is a thing that only you and ${first(s, d.a)} know.`));
      if (id === 'crop') return all(morale(-5), log('plain', 'People slept four to a bunk with their coats on. In the morning the racks were green and nobody thanked you.'));
      return all(res({ food: -d.food }), morale(3), log('plain', 'The bunks were warm. The bottom two racks went soft by morning and the smell got into everything.'));
    },
    lapse: 'crop',
  },

  old_files: {
    weight: 9, once: true, cast: ['a'],
    setup: (s, rng) => { const a = rng.pick(hands(s)); return a && s.clock.day >= 3 ? { a: a.id } : null; },
    where: 'Your office',
    title: 'The last mayor\'s safe',
    text: (s, d) => `${who(s, d.a)} got the safe open. There is one folder in it. It says the outer door was sealed from the inside, on a vote, by people who never asked who had taken the readings. Only two of you have read it.`,
    options: (s, d) => [
      { id: 'read', label: 'Read it out at supper', detail: 'Mood rises a lot. Order falls hard.' },
      { id: 'back', label: 'Put it back', detail: 'Nothing changes today. Two people know, and one of them is not you.' },
      { id: 'burn', label: 'Burn it', detail: `Order rises. ${first(s, d.a)} watches you do it.`, tone: 'bad' },
    ],
    answer: (s, d, id) => {
      if (id === 'read') return all(touch(s, d.a, { morale: 10 }), order(-9, 'the folder'), morale(8), log('alert', 'You read all of it. Somebody laughed, somebody left, and then the questions started, and they have not stopped.'));
      if (id === 'burn') return all(touch(s, d.a, { morale: -18 }), note(d.a, 'Watched you burn the folder.'), order(5, 'a quiet week'), log('plain', 'It went up fast, the way old paper does. For a moment the office smelled of outside, or of what you imagine outside smells of.'));
      return all(note(d.a, 'Opened the safe. Was asked to forget it.'), comeBack(s, 5, 'secret_out', { a: d.a }), log('plain', `${first(s, d.a)} nodded, a bit too quickly. The safe shut with a very ordinary sound.`));
    },
    lapse: 'back',
  },
  secret_out: {
    follow: true, cast: ['a'],
    where: 'The stair',
    title: 'It got out',
    text: (s, d) => `Somebody has copied the folder from the safe onto the stair wall, the whole way down, in good handwriting. A crowd is reading it out to the people who cannot see. ${who(s, d.a)} has chalk on both hands.`,
    options: (s, d) => [
      { id: 'true', label: 'Go down and say it is true', detail: 'Order falls. They will remember that you came.', tone: 'good' },
      { id: 'scrub', label: 'Have it scrubbed off', detail: 'Order rises a little. Mood falls a lot.' },
      { id: 'blame', label: `Say ${first(s, d.a)} made it up`, detail: `Order rises. ${first(s, d.a)} will never take your side again.`, tone: 'bad' },
    ],
    answer: (s, d, id) => {
      if (id === 'true') return all(touch(s, d.a, { morale: 15 }), order(-5, 'the folder'), morale(6), log('good', `It is the longest walk in the silo. At the bottom ${first(s, d.a)} handed you the chalk and asked you to sign it. You did.`));
      if (id === 'scrub') return all(order(2, 'the clean wall'), morale(-7), log('alert', 'The wall was clean by the night shift. By the morning it was written on two others.'));
      return all(touch(s, d.a, { morale: -40 }), turn(d.a), note(d.a, 'Was called a liar in front of the whole stair.'), order(6, 'a name for it'), log('bad', `${first(s, d.a)} did not argue. They looked at you for a while, and wiped their hands, and went back to work.`));
    },
    lapse: 'scrub',
  },

  // -------------------------------------------------------------- the running of it ---
  nine_tins: {
    weight: 7, cast: ['a', 'k'],
    setup: (s, rng) => {
      const k = rng.pick(present(s, 5, 15));
      const a = k && (hands(s).find((c) => k.parents?.includes(c.id)) || rng.pick(hands(s)));
      return a ? { a: a.id, k: k.id, food: sized(s, 12) } : null;
    },
    where: 'The stair',
    title: 'Nine tins',
    text: (s, d) => `${who(s, d.a)} was stopped with nine tins under their coat. They say it was for ${first(s, d.k)}, who is small for ${age(s, d.k)} and is standing right there, looking at the floor.`,
    options: (s, d) => [
      { id: 'keep', label: 'Let them keep it', detail: `Lose ${d.food} food. Order falls.` },
      { id: 'own', label: 'Take it out of your own', detail: 'Order falls a little. Word gets round, and mood rises.', cost: { chits: sized(s, 15) }, tone: 'good' },
      { id: 'back', label: 'Take it back. Half rations.', detail: `Order rises. Both of them go hungry, and ${first(s, d.a)} takes it hard.`, tone: 'bad' },
    ],
    answer: (s, d, id) => {
      if (id === 'keep') return all(res({ food: -d.food }), touch(s, [d.a, d.k], { morale: 20 }), order(-4, 'the tins'), log('plain', `${first(s, d.k)} ate the first one cold, on your office floor, with a ruler.`));
      if (id === 'own') return all(touch(s, d.a, { morale: 14 }), order(-1, 'the tins'), morale(3), log('good', 'You paid for them and did not mention it. By the next shift the whole stair had heard that you skipped supper.'));
      return all(touch(s, [d.a, d.k], { morale: -28, health: -5 }), note(d.a, 'Was put on half rations over nine tins.'), order(5, 'the rule'), log('alert', `The rule is the rule. The whole queue watched ${first(s, d.a)} and ${first(s, d.k)} go to the back of it.`));
    },
    lapse: 'back',
  },

  last_lesson: {
    weight: 7, gap: 30, cast: ['a', 'b'],
    setup: (s, rng) => {
      const a = rng.pick(present(s, 58).filter((c) => c.squadId == null));
      const b = rng.pick(hands(s, 32));
      return a && b ? { a: a.id, b: b.id } : null;
    },
    where: 'The bunks',
    title: 'Where the pipes go',
    text: (s, d) => `${who(s, d.a)} is ${age(s, d.a)}, has a bad heart, and knows where every pipe in the silo goes. They ought to be in bed. They want to walk the stair with ${who(s, d.b)}, who is ${age(s, d.b)} and has a notebook, while they still can.`,
    options: (s, d) => [
      { id: 'plans', label: 'Bring the drawings to the bed', detail: `${first(s, d.b)} learns half of it, and nobody climbs a stair.`, cost: { scrap: sized(s, 20) }, tone: 'good' },
      { id: 'walk', label: 'Let them walk it', detail: `Risky. ${first(s, d.b)} learns all of it. 3 in 10 the stair kills ${first(s, d.a)}.` },
      { id: 'bed', label: 'Keep them in bed', detail: `${first(s, d.a)} gets better. What they know stays with them.` },
    ],
    answer: (s, d, id, roll) => {
      if (id === 'plans') return all(learn(s, d.b, 'engineering', 11), touch(s, d.a, { health: 10, morale: 6 }), log('good', `${first(s, d.a)} corrected the drawings in red. ${first(s, d.b)} says there was a lot of red.`));
      if (id === 'bed') return all(touch(s, d.a, { health: 30, morale: -18 }), log('plain', `${first(s, d.a)} is eating again. ${first(s, d.b)} comes by with the notebook and is told that visiting is over.`));
      const taught = all(learn(s, d.b, 'engineering', 22), note(d.b, `Walked the pipes with ${who(s, d.a)}.`));
      if (roll.chance(0.3)) return all(taught, die(s, d.a, 'a bad heart', 'sat down on the stair to point at a valve and did not get up.'), touch(s, d.b, { morale: -20 }), log('bad', `${first(s, d.a)} got as far as the last valve. ${first(s, d.b)} has forty pages and has not opened them.`));
      return all(taught, touch(s, d.a, { health: -15, morale: 25 }), log('good', `Every landing, top to bottom, with a chair. ${first(s, d.b)} has forty pages of notes and ${first(s, d.a)} has a cough and a grin.`));
    },
    lapse: 'bed',
  },

  news_sheet: {
    weight: 7, gap: 30, cast: ['a'],
    setup: (s, rng) => { const a = rng.pick(hands(s)); return a && s.clock.day >= 5 ? { a: a.id } : null; },
    where: 'Under your door',
    title: 'A page every morning',
    text: (s, d) => `One handwritten page, under every door in the silo. It says what is in the stores, to the tin, and what you said yesterday. All of it is true. People are saying that ${who(s, d.a)} writes it.`,
    options: (s, d) => [
      { id: 'leave', label: 'Read it like everybody else', detail: 'Mood rises. Order falls.' },
      { id: 'stop', label: 'Collect them before breakfast', detail: 'Order rises. Mood falls.' },
      { id: 'ask', label: `Ask ${first(s, d.a)}`, detail: `Risky. 5 in 10 it is them, and order rises. If not, it falls and ${first(s, d.a)} takes it hard.` },
    ],
    answer: (s, d, id, roll) => {
      if (id === 'leave') return all(order(-4, 'the morning page'), morale(5), log('plain', 'It has a weather report now. It says "none", every day, and people laugh every day.'));
      if (id === 'stop') return all(order(4, 'no morning page'), morale(-4), log('alert', 'Every page of it, burned before breakfast. The next one was about that.'));
      if (roll.chance(0.5)) return all(touch(s, d.a, { morale: -10 }), order(6, 'a name for it'), log('plain', `${first(s, d.a)} still had ink on their thumb, and looked almost glad to be asked.`));
      return all(touch(s, d.a, { morale: -30 }), note(d.a, 'Was accused of writing the morning page. It was not them.'), order(-3, 'the wrong name'), log('bad', `It was not ${first(s, d.a)}. You found that out from the next page.`));
    },
    lapse: 'leave',
  },

  stuck_gauge: {
    weight: 7, cast: ['a'],
    setup: (s, rng) => {
      const r = rng.pick(working(s, ['water_reclaimer', 'air_filtration', 'generator_hall'], true));
      const a = r && rng.pick(r.staff.map((id) => s.citizens[id]).filter(Boolean));
      return a ? { a: a.id, ...place(r) } : null;
    },
    where: onFloor,
    title: 'A gauge that never moves',
    text: (s, d) => `${who(s, d.a)} wants you to come and look. The pressure gauge in the ${roomName(s, d.room)} says that everything is fine. It has said exactly the same number for eleven days.`,
    options: (s, d) => [
      { id: 'open', label: 'Stop it and open it up', detail: 'Whatever it is gets mended, and the room is better for it.', cost: { parts: sized(s, 8) }, tone: 'good' },
      { id: 'watch', label: `Have ${first(s, d.a)} sleep beside it`, detail: `Nothing breaks. ${first(s, d.a)} is worn out by the end of it.` },
      { id: 'trust', label: 'Trust the gauge', detail: `Risky. 5 in 10 it is lying. If so the pipe goes, and ${first(s, d.a)} is beside it.`, tone: 'bad' },
    ],
    answer: (s, d, id, roll) => {
      if (id === 'open') return all(wear(s, d.room, 18), touch(s, d.a, { morale: 10 }), log('good', `The needle had been painted on. ${first(s, d.a)} has asked to keep it.`, d.floor));
      if (id === 'watch') return all(touch(s, d.a, { health: -12, morale: -14 }), log('plain', `${first(s, d.a)} slept against the pipe for a week with one hand on it, and says that it was nice to be needed.`, d.floor));
      if (roll.chance(0.5)) return all(wear(s, d.room, -45), touch(s, d.a, { health: -30 }), note(d.a, 'Was beside the pipe when it went.'), log('bad', `The gauge was still reading the same number when they found it, across the room, under ${first(s, d.a)}.`, d.floor));
      return all(touch(s, d.a, { morale: -6 }), log('plain', `It held. ${first(s, d.a)} still taps the glass every time they walk past.`, d.floor));
    },
    lapse: 'watch',
  },

  cough: {
    weight: 7, gap: 25, cast: ['a', 'b', 'c'],
    setup: (s, rng) => {
      const three = hands(s).length >= 10 && some(rng, hands(s), 3);
      return three ? { a: three[0], b: three[1], c: three[2] } : null;
    },
    where: 'The bunks',
    title: 'Three people, one cough',
    text: (s, d) => `${first(s, d.a)}, ${first(s, d.b)} and ${first(s, d.c)} share a wall and a cough. It is probably dust. The last time it was not dust, the silo lost a level.`,
    options: (s) => [
      { id: 'dose', label: 'Dose all three now', detail: 'Nobody ever finds out what it was.', cost: { meds: sized(s, 9) }, tone: 'good' },
      { id: 'shut', label: 'Shut them in for a week', detail: 'Nobody else can catch it. Three unhappy people.' },
      { id: 'work', label: 'Keep them working', detail: 'Risky. 6 in 10 it is dust. If not, six people are flat on their backs, and mood falls.' },
    ],
    answer: (s, d, id, roll) => {
      const three = [d.a, d.b, d.c];
      if (id === 'dose') return all(touch(s, three, { health: 12 }), log('good', 'The coughing stopped. So did the arguing about whether it was dust.'));
      if (id === 'shut') return all(touch(s, three, { morale: -14 }), order(2, 'the quarantine'), log('plain', 'They played cards through the gap under the door. It was dust. You will never be completely sure that it was dust.'));
      if (roll.chance(0.6)) return all(touch(s, three, { morale: 3 }), log('plain', 'It was dust.'));
      const more = roll.sample(hands(s).filter((c) => !three.includes(c.id)), 3).map((c) => c.id);
      return all(touch(s, [...three, ...more], { health: -32 }), morale(-3), log('bad', `It was not dust. ${three.length + more.length} people are in bed and the whole floor smells of vinegar.`));
    },
    lapse: 'shut',
  },

  wants_out: {
    weight: 6, gap: 40, cast: ['a'],
    setup: (s, rng) => { const a = working(s, ['airlock']).length && rng.pick(hands(s)); return a ? { a: a.id } : null; },
    where: 'Your office',
    title: 'They would like to see it',
    text: (s, d) => `${who(s, d.a)} wants to go outside. Not for salvage, and not as a punishment. They have thought about it for a year and they would like your permission. They have not said that they need it.`,
    options: (s, d) => [
      { id: 'no', label: 'Say no', detail: `Order rises a little. ${first(s, d.a)} will never take your side again.` },
      { id: 'glass', label: 'Give them a day at the glass', detail: 'Somebody else is paid to do their shift. Order falls a little.', cost: { chits: sized(s, 20) } },
      { id: 'open', label: 'Open the door for them', detail: `Risky. ${inTen(walkOdds(s.citizens[d.a]))} you see them again, with a dose. If not, they die out there.` },
    ],
    answer: (s, d, id, roll) => {
      if (id === 'no') return all(touch(s, d.a, { morale: -30 }), turn(d.a), note(d.a, 'Asked to go outside. You said no.'), order(2, 'the rule'), log('plain', `${first(s, d.a)} thanked you for your time. It is the thanking that you keep thinking about.`));
      if (id === 'glass') return all(touch(s, d.a, { morale: 15 }), order(-1, 'a queue at the glass'), morale(1), log('plain', `${first(s, d.a)} looked at the hill for nine hours. The queue behind them went down two floors.`));
      if (roll.chance(walkOdds(s.citizens[d.a]))) return all(touch(s, d.a, { radiation: 22, morale: 40 }), note(d.a, 'Went outside, to look. Came back.'), morale(5), log('good', `Fifty-one minutes. ${first(s, d.a)} came in with one hand full of dirt and will not say what it was like, only that you should go.`));
      return all(die(s, d.a, 'exposure on the surface', 'went outside to look, and kept walking.'), morale(-3), log('bad', `You could see ${first(s, d.a)} through the glass for a long time. They never looked back at the door, and they were smiling. You are nearly sure.`));
    },
    lapse: 'no',
  },

  wedding: {
    weight: 7, cast: ['a', 'b'],
    setup: (s, rng) => {
      if (s.resources.food <= 120) return null;
      const free = (c) => !(c.history || []).some((h) => h.text.startsWith('Married '));
      const a = rng.pick(hands(s).filter((c) => { const p = free(c) && partnerOf(s, c); return p && free(p) && !areKin(c, p) && hands(s).includes(p); }));
      return a ? { a: a.id, b: partnerOf(s, a).id } : null;
    },
    where: 'Your office',
    title: 'They want the canteen',
    text: (s, d) => `${who(s, d.a)} and ${who(s, d.b)} want to get married, in front of everybody, with the lights up and a second helping. They know what they are asking.`,
    options: (s) => [
      { id: 'feast', label: 'Second helpings', detail: 'The whole silo lifts.', cost: { food: sized(s, 45) }, tone: 'good' },
      { id: 'plain', label: 'Yes, at normal rations', detail: 'A short evening and a small lift.' },
      { id: 'wait', label: 'Not while there is work', detail: 'Order rises a little. Two people are miserable.' },
    ],
    answer: (s, d, id) => {
      const both = [d.a, d.b];
      if (id === 'wait') return all(touch(s, both, { morale: -18 }), order(1, 'shifts kept'), log('plain', `${first(s, d.a)} and ${first(s, d.b)} went back on shift. They have asked to be told when there is not work.`));
      const wed = all(
        { type: 'CITIZENS_PATCH', patches: [{ id: d.a, partnerId: d.b }, { id: d.b, partnerId: d.a }] }, bond(d.a, d.b, 20),
        note(d.a, `Married ${who(s, d.b)}.`), note(d.b, `Married ${who(s, d.a)}.`));
      if (id === 'feast') return all(wed, touch(s, both, { morale: 25 }), morale(7), log('good', 'Somebody has a fiddle. Nobody knew that there was a fiddle. You were made to dance, and you are terrible at it.'));
      return all(wed, touch(s, both, { morale: 10 }), morale(2), log('good', `${first(s, d.a)} and ${first(s, d.b)} are married. It was short and it was sweet, and everybody was back at their post by the second bell.`));
    },
    lapse: 'plain',
  },

  sump: {
    weight: 6, gap: 30, cast: ['a'],
    setup: (s, rng) => { const a = hands(s).length >= 8 && rng.pick(hands(s).filter((c) => c.job)); return a && s.clock.day >= 6 ? { a: a.id } : null; },
    where: 'Your office',
    title: 'The waders are on your desk',
    text: (s, d) => `Somebody has to go down into the sump and clear the drain. ${who(s, d.a)} has done it every month since the lights came on, because nobody else put a hand up. Today they have brought you the waders.`,
    options: (s, d) => [
      { id: 'pay', label: `Pay ${first(s, d.a)} properly`, detail: 'They pick the waders up again.', cost: { chits: sized(s, 25) }, tone: 'good' },
      { id: 'lots', label: 'Draw lots', detail: 'Order rises. Somebody will hate it, and it could be anybody.' },
      { id: 'you', label: 'Put them on yourself', detail: 'Mood rises. Order falls, with nobody in the office all day.' },
    ],
    answer: (s, d, id, roll) => {
      if (id === 'pay') return all(touch(s, d.a, { morale: 15 }), log('good', `${first(s, d.a)} counted it, put the waders back on and asked where the good brush was.`));
      if (id === 'you') return all(touch(s, d.a, { morale: 18 }), order(-3, 'an empty office'), morale(4), log('good', 'You cleared the drain with half the silo watching from the stair, giving advice. Upstairs nobody was in charge, and two people noticed.'));
      const c = roll.pick(hands(s).filter((x) => x.id !== d.a));
      return all(touch(s, d.a, { morale: 12 }), c ? touch(s, c.id, { morale: -18 }) : null, order(3, 'drawing lots'), log('plain', `${c ? who(s, c.id) : 'Somebody'} drew the short one, held it up to the light, and asked to see the others.`));
    },
    lapse: 'lots',
  },

  toll_table: {
    weight: 6, gap: 40, cast: ['a', 'b'],
    setup: (s, rng) => {
      if (!working(s, ['airlock']).length || s.world.pendingRaid || s.rivals?.attack) return null;
      const two = some(rng, hands(s, 50).sort((x, y) => (y.skills.combat || 0) - (x.skills.combat || 0)).slice(0, 4), 2);
      return two && hands(s).length >= 10 ? { a: two[0], b: two[1], scrap: sized(s, 40), food: sized(s, 30), chits: sized(s, 20) } : null;
    },
    where: 'At the outer door',
    title: 'A table in the road',
    text: (s, d) => `Four people have put a table across the path to your door and are charging anybody who wants to reach you. They have brought chairs. ${first(s, d.a)} and ${first(s, d.b)} have offered to go and talk to them.`,
    options: (s, d) => [
      { id: 'pay', label: 'Buy the table', detail: 'They go away, for now. Order falls a little.', cost: { scrap: sized(s, 45) } },
      { id: 'bells', label: 'Every light, every bell', detail: `Risky. 6 in 10 they decide there are more of you. If not, they take ${d.scrap} scrap and ${d.food} food, and mood falls.` },
      { id: 'send', label: `Send ${first(s, d.a)} and ${first(s, d.b)}`, detail: clearHint(s, d) },
      { id: 'leave', label: 'Leave them to it', detail: `Lose ${d.chits} chits of trade. Order falls a little.`, tone: 'bad' },
    ],
    answer: (s, d, id, roll) => {
      if (id === 'pay') return all(order(-2, 'paying for a table'), comeBack(s, 6, 'toll_again', { a: d.a, b: d.b }), log('plain', 'They counted the scrap, folded the table and waved. It is the waving that makes people angry.'));
      if (id === 'leave') return all(res({ chits: -d.chits }), order(-2, 'a table in the road'), log('alert', 'They sat there for nine days. Two traders paid, and the rest turned round.'));
      if (id === 'send') return clearTheRoad(s, d, roll);
      if (roll.chance(0.6)) return all(order(2, 'the bells'), morale(4), log('good', 'Everybody stamped on every landing at once. They left so quickly that you have one of the chairs.'));
      return all(res({ scrap: -d.scrap, food: -d.food }), morale(-4), log('bad', `They listened politely, and then they came in. ${d.scrap} scrap and ${d.food} food went out, and they shut the door behind them.`));
    },
    lapse: 'leave',
  },
  toll_again: {
    follow: true, cast: ['a', 'b'],
    stands: (s) => !s.world.pendingRaid,
    where: 'At the outer door',
    title: 'The table is back',
    text: (s, d) => `It is a bigger table. The four of them remember you warmly, and they have brought a fifth, and a cash box. ${first(s, d.a)} and ${first(s, d.b)} are already on the stair.`,
    options: (s, d) => [
      { id: 'pay', label: 'Buy this one too', detail: 'Order falls. They say it is the last time.', cost: { scrap: sized(s, 80) } },
      { id: 'round', label: 'Cut a new path round them', detail: 'They keep the table. Nobody has to walk past it.', cost: { parts: sized(s, 10) }, tone: 'good' },
      { id: 'send', label: `Send ${first(s, d.a)} and ${first(s, d.b)}`, detail: clearHint(s, d, K.fight.tollAgain) },
      { id: 'leave', label: 'Leave them to it', detail: 'Order falls. Everybody knows that you paid for the first one.', tone: 'bad' },
    ],
    answer: (s, d, id, roll) => {
      if (id === 'pay') return all(order(-3, 'paying for a second table'), log('plain', 'They kept their word. The five of them have bought a mule.'));
      if (id === 'round') return all(order(2, 'the new path'), morale(2), log('good', 'The new path goes behind the hill. They were still sitting there a week later, all five, with the cash box open.'));
      if (id === 'send') return clearTheRoad(s, d, roll, K.fight.tollAgain);
      return all(order(-5, 'the table in the road'), log('alert', 'They stayed until the wind took the table. People have started calling it your table.'));
    },
    lapse: 'leave',
  },

  vote: {
    weight: 5, gap: 60, cast: ['a'],
    setup: (s, rng) => { const a = s.clock.day >= 14 && rng.pick(hands(s).filter((c) => c.age >= 25)); return a ? { a: a.id } : null; },
    where: 'Your office',
    title: 'They want a vote',
    text: (s, d) => `A petition, with more names on it than you have people. ${who(s, d.a)} is standing against you. They would like to know when.`,
    options: (s, d) => [
      { id: 'tonight', label: 'Tonight', detail: `Risky. ${inTen(voteOdds(s))} you win, and order rises a lot. If not, it falls as far.` },
      { id: 'desk', label: `Give ${first(s, d.a)} a desk instead`, detail: 'Order falls a little. They learn what the job is.', cost: { chits: sized(s, 30) } },
      { id: 'later', label: 'When the silo is safe', detail: 'Order and mood both fall. Everybody knows what that means.', tone: 'bad' },
    ],
    answer: (s, d, id, roll) => {
      if (id === 'later') return all(order(-5, 'no vote'), morale(-4), log('alert', 'Nobody asked when that would be.'));
      if (id === 'desk') return all(learn(s, d.a, 'admin', 14), touch(s, d.a, { morale: 10 }), order(-2, 'a second desk'), log('plain', `${first(s, d.a)} read the list on your desk, all of it, sat down, and asked how long you had been awake.`));
      if (roll.chance(voteOdds(s))) return all(touch(s, d.a, { morale: -10 }), order(10, 'winning the vote'), morale(3), log('good', 'You won it. Not by a lot. You found that you did want to.'));
      return all(touch(s, d.a, { morale: 25 }), order(-10, 'losing the vote'), morale(2), log('bad', `You lost. ${first(s, d.a)} looked at the desk, and the list on it, for a long moment, and asked whether you would mind staying on.`));
    },
    lapse: 'later',
  },

  locked_store: {
    weight: 6, gap: 40, cast: ['a'],
    setup: (s, rng) => { const a = s.silo.floors.filter((f) => f.excavated).length >= 5 && rng.pick(hands(s)); return a ? { a: a.id, food: sized(s, 60) } : null; },
    where: 'Your office',
    title: 'A store nobody listed',
    text: (s, d) => `${who(s, d.a)} moved a shelf and found a door. Shelves of tins, forty years old and perfect. So far they have told you, and only you, and they said it very quietly.`,
    options: (s, d) => [
      { id: 'share', label: 'Open them tonight', detail: `The best night in months, and ${Math.round(d.food / 3)} food left over.`, tone: 'good' },
      { id: 'quiet', label: 'Into the stores, quietly', detail: `Risky. ${d.food} food for certain. 4 in 10 it gets out, and order falls hard.` },
    ],
    answer: (s, d, id, roll) => {
      if (id === 'share') return all(res({ food: Math.round(d.food / 3) }), touch(s, d.a, { morale: 12 }), morale(6), log('good', 'Peaches. Most of them had never had a peach. One person had to go and stand in the corridor.'));
      if (roll.chance(0.4)) return all(res({ food: d.food }), order(-7, 'the peaches'), log('bad', 'It took a day and a half for everybody to know, and it is the word "quietly" that they know.'));
      return all(res({ food: d.food }), log('plain', `The count went up by ${d.food} and nobody asked why. You have started counting who does not ask.`));
    },
    lapse: 'share',
  },

  vent_child: {
    weight: 6, gap: 40, cast: ['k'],
    setup: (s, rng) => {
      const floor = sealedFloor(s);
      const k = rng.pick(present(s, 6, 13));
      return k && floor >= 4 && s.silo.excavating?.floor !== floor ? { k: k.id, floor, parts: sized(s, 20) } : null;
    },
    stands: sealed,
    where: 'Your office',
    title: 'What the children found',
    text: (s, d) => `${who(s, d.k)}, ${age(s, d.k)}, is small enough to fit through the vent on level ${d.floor}, has been doing it for weeks, and has put a handful of brass fittings on your desk. There is a whole room of them, apparently.`,
    options: (s, d) => [
      { id: 'cut', label: 'Cut the vent wider', detail: `${d.parts} parts, fetched by somebody with longer legs.`, cost: { scrap: sized(s, 35) }, tone: 'good' },
      { id: 'more', label: 'Ask for one more trip', detail: `Risky. ${d.parts} parts. 2 in 10 they get stuck and are badly hurt, and order and mood both fall.`, tone: 'bad' },
      { id: 'weld', label: 'Weld the vent shut', detail: `Keep the 3 parts on your desk. ${first(s, d.k)} sulks.` },
    ],
    answer: (s, d, id, roll) => {
      if (id === 'cut') return all(res({ parts: d.parts }), touch(s, d.k, { morale: 6 }), log('good', `${d.parts} parts, and ${first(s, d.k)} standing beside the hole explaining how it is done.`, d.floor));
      if (id === 'weld') return all(res({ parts: 3 }), touch(s, d.k, { morale: -12 }), morale(1), log('plain', 'You are the worst mayor there has ever been, and have been told so.', d.floor));
      if (roll.chance(0.2)) return all(touch(s, d.k, { health: -45 }), note(d.k, 'Got stuck in the vent. You had sent them.'), order(-5, 'the vent'), morale(-6), log('bad', `It took a shift and a half to get ${first(s, d.k)} out. Nobody who was there wants to talk about it.`, d.floor));
      return all(res({ parts: d.parts }), touch(s, d.k, { morale: 20 }), log('good', `${first(s, d.k)} made nine trips and asked to be paid in tins. You paid in tins.`, d.floor));
    },
    lapse: 'weld',
  },

  voice: {
    weight: 9, once: true, cast: ['a'],
    setup: (s, rng) => {
      const a = rng.pick(hands(s));
      const silo = rng.pick(Object.values(s.world.silos).filter((x) => talking(x) && !x.known && x.disposition.aggression < 0.4));
      return a && silo && s.clock.day >= 2 && !(s.world.radioTier > 0) ? { a: a.id, silo: silo.id } : null;
    },
    stands: (s) => !(s.world.radioTier > 0),
    where: 'A dead radio',
    title: 'A voice on the old set',
    text: (s, d) => `${who(s, d.a)} was using the old radio as a shelf. Tonight it spoke. "Silo Twelve, this is ${siloName(s, d)}. We can see that your vents are running. We had you down as dead." It is waiting for an answer.`,
    options: (s, d) => [
      { id: 'speak', label: 'Answer', detail: `${siloName(s, d)} knows that you are alive, and is glad of it.`, tone: 'good' },
      { id: 'listen', label: 'Say nothing. Write it down.', detail: '20 research. They never find out that you were there.' },
      { id: 'plug', label: 'Pull the plug', detail: 'Order rises. Mood falls a little.' },
    ],
    answer: (s, d, id) => {
      if (id === 'speak') return all({ type: 'SILO_DISCOVER', siloId: d.silo, contact: 'radio' }, rep(s, d.silo, 8), morale(4), log('good', `You said the only thing you could think of, which was "not yet". There was a long pause, and then somebody in ${siloName(s, d)} laughed.`));
      if (id === 'listen') return all(research(20), log('plain', 'It called every hour for a day and then it stopped. In between it talked to somebody else, and you wrote down all of it.'));
      return all(touch(s, d.a, { morale: -14 }), order(3, 'silence'), morale(-3), log('plain', 'It is a shelf again.'));
    },
    lapse: 'plug',
  },

  the_dead: {
    weight: 6, gap: 90, cast: ['a'],
    setup: (s, rng) => {
      const r = s.stats.deaths >= 3 && rng.pick(working(s, ['hydroponics'], true));
      const a = r && rng.pick(r.staff.map((id) => s.citizens[id]).filter(Boolean));
      return a ? { a: a.id, food: sized(s, 60) } : null;
    },
    where: 'The cold room',
    title: 'Where to put them',
    text: (s, d) => `The cold room is full. ${who(s, d.a)}, who works the racks, says what nobody has said yet: that soil is soil, and the crop is hungry too.`,
    options: (s, d) => [
      { id: 'wall', label: 'A wall, with their names on it', detail: 'Mood rises.', cost: { scrap: sized(s, 25) }, tone: 'good' },
      { id: 'racks', label: 'The racks', detail: `${d.food} food over the season. Mood falls a lot, and not everybody eats.` },
      { id: 'shaft', label: 'The deep shaft', detail: 'It is quick. Mood and order both fall a little.' },
    ],
    answer: (s, d, id) => {
      if (id === 'wall') return all(morale(5), log('good', 'There is a lot of empty wall. Whoever built it left the space on purpose.'));
      if (id === 'racks') return all(res({ food: d.food }), morale(-7), log('alert', 'It was a very good crop. Some people ask which rack it came from, and some people ask you never to tell them.'));
      return all(order(-2, 'the deep shaft'), morale(-3), log('plain', 'It was done at night. By the morning there were candles at the top of the shaft.'));
    },
    lapse: 'shaft',
  },

  // ------------------------------------------------------------------ room beside room ---
  loud_wall: {
    weight: 8, gap: 25, cast: ['a'],
    setup: (s, rng) => {
      const beds = working(s, ['residences']).map((r) => ({ r, by: boosts(s, r).find((b) => b.bad) })).filter((x) => x.by);
      const hit = rng.pick(beds);
      const a = hit && rng.pick(hands(s));
      return a ? { a: a.id, ...place(hit.r), loud: hit.by.room.id } : null;
    },
    stands: (s, d) => beside(s, d.room, d.loud),
    where: onFloor,
    title: 'A mattress in your office',
    text: (s, d) => `${who(s, d.a)} brought it. The bunks on level ${d.floor} share a wall with the ${roomName(s, d.loud)}, and nobody in them has slept a whole night. Refitting one room or the other is the only real cure.`,
    options: (s, d) => [
      { id: 'felt', label: 'Pack the wall with felt', detail: 'Mood rises a little. The noise is still next door.', cost: { scrap: sized(s, 25) }, tone: 'good' },
      { id: 'slow', label: 'Run it slow at night', detail: `They sleep. The ${roomName(s, d.loud)} takes the wear.` },
      { id: 'tell', label: 'Tell them they will get used to it', detail: 'Mood falls a little. They will not get used to it.', tone: 'bad' },
    ],
    answer: (s, d, id) => {
      if (id === 'felt') return all(touch(s, d.a, { morale: 12 }), morale(2), log('good', `The wall on level ${d.floor} is a foot thick in old coats. Now it only hums.`, d.floor));
      if (id === 'slow') return all(wear(s, d.loud, -15), touch(s, d.a, { morale: 10 }), morale(2), log('plain', `The ${roomName(s, d.loud)} idles from the last bell to the first, and shakes itself loose doing it.`, d.floor));
      return all(touch(s, d.a, { morale: -14 }), morale(-2), log('alert', `${first(s, d.a)} left the mattress. You have been asked to try it.`, d.floor));
    },
    lapse: 'tell',
  },

  hole_in_the_wall: {
    weight: 7, gap: 30, cast: ['a', 'b'],
    setup: (s, rng) => {
      const pairs = working(s, null, true).flatMap((r) => boosts(s, r)
        .filter((x) => x.side === 'right' && !x.bad && x.room.staff.length && inService(x.room))
        .map((x) => [r, x.room]));
      const two = rng.pick(pairs.filter(([l, r]) => output(s, l, 4) || output(s, r, 4)));
      if (!two) return null;
      const [a, b] = two.map((r) => rng.pick(r.staff));
      return { a, b, ...place(two[0]), next: two[1].id, ...(output(s, two[0], 4) || output(s, two[1], 4)) };
    },
    stands: (s, d) => beside(s, d.room, d.next),
    where: onFloor,
    title: 'A hole in the wall',
    text: (s, d) => `${roomName(s, d.room)} and ${roomName(s, d.next)} share a wall. ${who(s, d.a)} works on one side of it, ${who(s, d.b)} on the other, and they have knocked a hole through so that things can be handed across. What gets handed across, so far, is gossip.`,
    options: (s, d) => [
      { id: 'door', label: 'Hang a proper hatch on it', detail: `${d.n} ${d.key} for certain, and two crews who talk.`, cost: { scrap: sized(s, 25) }, tone: 'good' },
      { id: 'leave', label: 'Leave the hole', detail: `Risky. ${d.n} ${d.key} for certain. 4 in 10 the wall comes down on ${first(s, d.a)}.` },
      { id: 'brick', label: 'Brick it up', detail: 'Order rises a little. Both rooms are sounder for it, and quieter.' },
    ],
    answer: (s, d, id, roll) => {
      if (id === 'door') return all(res({ [d.key]: d.n }), touch(s, [d.a, d.b], { morale: 8 }), bond(d.a, d.b, 25), log('good', `${d.n} ${d.key} that would have gone round by the stair. ${first(s, d.a)} and ${first(s, d.b)} have put a bell on the hatch.`, d.floor));
      if (id === 'brick') return all(wear(s, d.room, 8), wear(s, d.next, 8), touch(s, [d.a, d.b], { morale: -10 }), order(1, 'a wall'), log('plain', `The wall on level ${d.floor} is a wall again. Somebody has scratched "hello" on both sides of it.`, d.floor));
      if (roll.chance(0.4)) return all(res({ [d.key]: d.n }), touch(s, d.a, { health: -30 }), wear(s, d.room, -15), wear(s, d.next, -15), log('bad', `The hole got bigger by itself, all at once, with ${first(s, d.a)} halfway through it.`, d.floor));
      return all(res({ [d.key]: d.n }), bond(d.a, d.b, 15), log('good', `${d.n} ${d.key} came through the hole, and most of a wedding cake.`, d.floor));
    },
    lapse: 'brick',
  },

  // ---------------------------------------------------------------------- growing up ---
  first_post: {
    weight: 8, gap: 20, cast: ['k', 'p'],
    setup: (s, rng) => {
      const k = rng.pick(present(s, 15.5, 18).filter((c) => c.squadId == null));
      const kin = k && present(s, 25).find((c) => k.parents?.includes(c.id));
      const p = kin || (k && rng.pick(hands(s).filter((c) => c.age >= 28 && topSkill(c).value >= 20)));
      if (!p) return null;
      const skill = topSkill(p).skill === 'combat' ? 'medicine' : topSkill(p).skill;
      return { k: k.id, p: p.id, kin: !!kin, skill };
    },
    where: 'Your office',
    title: 'Old enough to ask',
    text: (s, d) => `${who(s, d.k)} is ${age(s, d.k)} and has come for a post before anybody gives them one. They want to drill at the outer door. ${who(s, d.p)}, who ${d.kin ? 'raised them' : 'has kept an eye on them'}, is standing behind them shaking their head.`,
    options: (s, d) => [
      { id: 'door', label: 'Let them drill at the door', detail: `${first(s, d.k)} learns to fight. ${first(s, d.p)} does not sleep.` },
      { id: 'trade', label: `Put them with ${first(s, d.p)}`, detail: `${first(s, d.k)} learns ${d.skill}. It is not what they asked for.` },
      { id: 'books', label: 'Send them back to lessons', detail: 'They learn a little of everything, and slam a door. Order rises a little.' },
    ],
    answer: (s, d, id) => {
      const back = (went) => comeBack(s, 6, 'first_post_back', { ...d, went });
      if (id === 'door') return all(learn(s, d.k, 'combat', 14), touch(s, d.k, { morale: 20 }), touch(s, d.p, { morale: -14 }), back('door'), log('plain', `${first(s, d.k)} was at the outer door an hour early. ${first(s, d.p)} was there an hour before that, just passing.`));
      if (id === 'trade') return all(learn(s, d.k, d.skill, 14), touch(s, d.k, { morale: -8 }), touch(s, d.p, { morale: 12 }), back('trade'), log('plain', `${first(s, d.k)} followed ${first(s, d.p)} round all day with their arms folded, and asked one question, and then eleven.`));
      const c = s.citizens[d.k];
      return all({ type: 'CITIZENS_PATCH', patches: [{ id: d.k, skills: Object.fromEntries(Object.entries(c.skills).map(([k, v]) => [k, Math.min(100, v + 3)])) }] }, touch(s, d.k, { morale: -14 }), order(1, 'lessons'), log('plain', `The door did slam. ${first(s, d.k)} was back at a desk by the second bell, reading very loudly.`));
    },
    lapse: 'books',
  },
  first_post_back: {
    follow: true, cast: ['k', 'p'],
    where: 'Your office',
    title: (s, d) => (d.went === 'door' ? 'A bruise and a grin' : 'Better than the teacher'),
    text: (s, d) => (d.went === 'door'
      ? `${who(s, d.k)} has been on the outer door for a week. There is a bruise on their jaw and they cannot stop grinning. They would like a key to the rifle rack. ${first(s, d.p)} would like you to say no.`
      : `${who(s, d.k)} has rewritten the way ${who(s, d.p)} has done the job for twenty years. It is quicker. ${first(s, d.p)} has asked you, stiffly, which way it is to be done from now on.`),
    options: (s, d) => (d.went === 'door' ? [
      { id: 'key', label: 'Give them the key', detail: `Risky. ${first(s, d.k)} learns fast. 2 in 10 the rifle goes off, and ${first(s, d.p)} is standing there.` },
      { id: 'whistle', label: 'Give them a whistle', detail: 'Everybody gets a week of the whistle. Mood rises a little.', cost: { parts: 1 }, tone: 'good' },
      { id: 'no', label: 'Not yet', detail: `${first(s, d.p)} breathes out. ${first(s, d.k)} does not.` },
    ] : [
      { id: 'new', label: `${first(s, d.k)}'s way`, detail: `Three more people learn ${d.skill} from them. ${first(s, d.p)} takes it badly.` },
      { id: 'both', label: 'Make them write it down together', detail: 'They stop speaking, and then they do not stop speaking.', cost: { chits: sized(s, 15) }, tone: 'good' },
      { id: 'old', label: `${first(s, d.p)}'s way`, detail: `Order rises a little. ${first(s, d.k)} stops trying.` },
    ]),
    answer: (s, d, id, roll) => {
      const [k, p] = [first(s, d.k), first(s, d.p)];
      if (id === 'key') {
        const shot = roll.chance(0.2);
        return all(learn(s, d.k, 'combat', 14), touch(s, d.p, shot ? { health: -35 } : { morale: -8 }), touch(s, d.k, { morale: shot ? -25 : 15 }), shot ? note(d.k, `Shot ${who(s, d.p)} in the foot at the rifle rack.`) : null,
          log(shot ? 'bad' : 'good', shot ? `It went off in the rack. ${p} is in bed with a hole in their boot, being very kind about it.` : `${k} can strip it, clean it and hit the third step from the top. ${p} has stopped passing by.`));
      }
      if (id === 'whistle') return all(touch(s, d.k, { morale: 6 }), touch(s, d.p, { morale: 8 }), morale(1), log('good', `${k} blew it at breakfast, at supper and at a moth. It has gone quiet since. ${p} says they know nothing about that.`));
      if (id === 'no') return all(touch(s, d.p, { morale: 12 }), touch(s, d.k, { morale: -12 }), log('plain', `${k} said they understood. ${p} walked them home, two steps behind.`));
      if (id === 'new') return all(learn(s, learners(s, d.skill, 3, [d.k, d.p]), d.skill, 7), touch(s, d.k, { morale: 15 }), touch(s, d.p, { morale: -15 }), log('good', `Three people do it ${k}'s way now. ${p} still does it the old way, slowly, where everybody can see.`));
      if (id === 'both') return all(learn(s, [d.k, d.p], d.skill, 8), touch(s, [d.k, d.p], { morale: 10 }), bond(d.k, d.p, 30), log('good', `It is nine pages long and in two handwritings, and they have both signed it.`));
      return all(touch(s, d.p, { morale: 10 }), touch(s, d.k, { morale: -16 }), order(1, 'the old way'), log('plain', `${k} does it the old way now, exactly, to the letter, which is worse.`));
    },
    lapse: (s, d) => (d.went === 'door' ? 'no' : 'old'),
  },

  the_name: {
    weight: 7, gap: 30, cast: ['p', 'k'],
    setup: (s, rng) => {
      const k = rng.pick(present(s, 0, 1.5).filter((c) => c.parents?.length));
      const p = k && present(s, 16).find((c) => k.parents.includes(c.id));
      const lost = Object.values(s.citizens).filter((c) => c.status === 'dead' && c.causeOfDeath !== 'exiled')
        .sort((a, b) => b.deathDay - a.deathDay).slice(0, 6).filter((c) => c.firstName !== k?.firstName);
      const dead = p && rng.pick(lost);
      return dead ? { p: p.id, k: k.id, dead: dead.id } : null;
    },
    where: 'Your office',
    title: 'A name for the baby',
    text: (s, d) => `${who(s, d.p)} says that ${first(s, d.k)} was only ever a name for the form. They want to change it to ${first(s, d.dead)}, after ${who(s, d.dead)}, who died on day ${s.citizens[d.dead]?.deathDay}. The book is yours, so they have to ask.`,
    options: (s, d) => [
      { id: 'yes', label: `Write ${first(s, d.dead)} in the book`, detail: 'Mood rises a little. Anybody still grieving will hear it called up the stair.' },
      { id: 'both', label: 'Leave the form as it is', detail: 'They can say what they like at home. Nothing changes.' },
      { id: 'no', label: 'One name, one person', detail: `Order rises a little. ${first(s, d.p)} takes it badly.`, tone: 'bad' },
    ],
    answer: (s, d, id) => {
      const name = first(s, d.dead);
      if (id === 'no') return all(touch(s, d.p, { morale: -16 }), order(2, 'the book'), log('plain', `The book says ${first(s, d.k)}. ${first(s, d.p)} says ${name}, a little louder than they need to.`));
      if (id === 'both') return all(touch(s, d.p, { morale: 4 }), note(d.k, `Called ${name} at home.`), log('plain', `The form says ${first(s, d.k)}. The cot says ${name}.`));
      const grieving = present(s).filter((c) => c.id !== d.p && c.traits.includes('bereaved')).map((c) => c.id);
      return all({ type: 'CITIZENS_PATCH', patches: [{ id: d.k, firstName: name }] }, note(d.k, `Named after ${who(s, d.dead)}.`), touch(s, d.p, { morale: 20 }), touch(s, grieving, { morale: -6 }), morale(2),
        log('good', `There is a ${name} in the silo again. They are very small and very cross.`));
    },
    lapse: 'both',
  },

  // ------------------------------------------------------------------- after a fight ---
  on_the_stair: {
    weight: 9, gap: 25, cast: ['a', 'b'],
    setup: (s, rng) => {
      const last = s.goals?.lastFight;
      if (!(last?.n > 0) || s.clock.day - last.day > 4 || soldiers(s).length < 2) return null;
      const a = soldiers(s).sort((x, y) => x.morale + x.health - y.morale - y.health)[0];
      const b = rng.pick(soldiers(s).filter((c) => c.id !== a.id));
      return { a: a.id, b: b.id, squad: a.squadId };
    },
    where: 'The top stair',
    title: 'Not on watch',
    text: (s, d) => `The fight is over and ${who(s, d.a)} is still sitting on the top stair with a rifle across their knees. They are not on watch. They say that somebody ought to be. ${first(s, d.b)} has tried talking to them.`,
    options: (s, d) => [
      { id: 'rest', label: 'Take the rifle and send them to bed', detail: `${first(s, d.a)} heals. The squad is one short until they come back.`, tone: 'good' },
      { id: 'sit', label: 'Sit there with them', detail: 'It takes all night. Order falls a little, with the office shut in the morning.' },
      { id: 'post', label: 'Make it official', detail: `${first(s, d.a)} gets better at it, and no better in themselves.` },
    ],
    answer: (s, d, id) => {
      const back = (went) => comeBack(s, 6, 'on_the_stair_back', { ...d, went });
      if (id === 'sit') return all(touch(s, d.a, { morale: 24 }), order(-2, 'an empty office'), log('good', `Neither of you said much. About four in the morning ${first(s, d.a)} said "all right then", and went to bed.`));
      if (id === 'rest') return all(leaveSquad(s, d.a), touch(s, d.a, { health: 20, morale: 8 }), back('rest'), log('plain', `${first(s, d.a)} handed it over, barrel down, and slept for nineteen hours.`));
      return all(learn(s, d.a, 'combat', 8), touch(s, d.a, { morale: -12 }), back('post'), log('alert', `${first(s, d.a)} has a chair now, and a flask, and has not looked round once.`));
    },
    lapse: 'post',
  },
  on_the_stair_back: {
    follow: true, cast: ['a', 'b'],
    // Still off the squad, or still in it, whichever they were told.
    stands: (s, d) => (s.citizens[d.a].squadId == null) === (d.went === 'rest'),
    where: (s, d) => (d.went === 'rest' ? 'Your office' : 'The top stair'),
    title: (s, d) => (d.went === 'rest' ? 'They want the rifle back' : 'A hole in a sleeve'),
    text: (s, d) => (d.went === 'rest'
      ? `${who(s, d.a)} has slept, and eaten, and shaved, and is here for the rifle. ${who(s, d.b)}, who bunks next door, says there was shouting two nights ago, and that you should ask them about it.`
      : `${who(s, d.a)} has been on the top stair for a week. Last night they fired at a shadow. The shadow was ${who(s, d.b)}, bringing soup, and there is now a hole in ${first(s, d.b)}'s sleeve.`),
    options: (s, d) => (d.went === 'rest' ? [
      { id: 'teach', label: 'Have them teach the new ones', detail: `Three people learn to fight. ${first(s, d.a)} stays off the stair.`, tone: 'good' },
      { id: 'give', label: 'Give it back', detail: `Risky. ${first(s, d.a)} is back in a squad. 3 in 10 they are not over it, and it stays with them.`, blocked: squadFor(s, d.squad) ? null : 'No squad at home has a place.' },
      { id: 'no', label: 'Not yet', detail: `${first(s, d.a)} heals some more, and minds.` },
    ] : [
      { id: 'share', label: `Put ${first(s, d.b)} up there with them`, detail: `Two chairs. ${first(s, d.b)} is not pleased. It helps.`, tone: 'good' },
      { id: 'off', label: 'Take them off the door', detail: `${first(s, d.a)} leaves the squad. They do not argue, which is a bad sign.` },
      { id: 'stay', label: 'Tell people to knock first', detail: `Risky. ${first(s, d.a)} gets better at it. 3 in 10 somebody forgets to knock and is shot, and order falls.`, tone: 'bad' },
    ]),
    answer: (s, d, id, roll) => {
      const [a, b] = [first(s, d.a), first(s, d.b)];
      if (id === 'teach') return all(learn(s, learners(s, 'combat', 3, [d.a]), 'combat', 9), touch(s, d.a, { morale: 14 }), log('good', `Three people can hold a door now. ${a} makes them clean everything twice and has started to laugh at them.`));
      if (id === 'give') {
        const bad = roll.chance(0.3);
        return all({ type: 'SQUAD_MEMBER', squadId: squadFor(s, d.squad).id, citizenId: d.a }, touch(s, d.a, { morale: bad ? -10 : 18 }), bad ? { type: 'CITIZEN_TRAIT', id: d.a, trait: 'shellshocked' } : null,
          log(bad ? 'bad' : 'good', bad ? `${a} took the rifle, and it shook. They have both hands on it. They say that it is the cold.` : `${a} checked it, sighted along it and nodded. ${b} says that it is quiet next door.`));
      }
      if (id === 'no') return all(touch(s, d.a, { health: 15, morale: -12 }), log('plain', `${a} said "when", and you did not have an answer, and they said they would come back when you did.`));
      if (id === 'share') return all(touch(s, d.a, { morale: 22 }), touch(s, d.b, { morale: -8 }), bond(d.a, d.b, 35), log('good', `Two chairs and one flask on the top stair. ${b} talks. ${a} has started to answer.`));
      if (id === 'off') return all(leaveSquad(s, d.a), touch(s, d.a, { health: 12, morale: -6 }), order(1, 'a quieter stair'), log('plain', `${a} put the chair back where it came from and asked what else needed doing.`));
      if (roll.chance(0.3)) return all(touch(s, d.b, { health: -40 }), learn(s, d.a, 'combat', 6), order(-4, 'a shot on the stair'), log('bad', `${b} forgot. They are in bed, bandaged, and ${a} has not let go of their hand.`));
      return all(learn(s, d.a, 'combat', 6), touch(s, d.a, { morale: -6 }), log('plain', 'People knock now, on a stair, three times, and wait. Nobody finds it funny.'));
    },
    lapse: (s, d) => (d.went === 'rest' ? 'no' : 'off'),
  },

  the_tag: {
    weight: 9, gap: 25, cast: ['a'],
    setup: (s, rng) => {
      const silo = rivals(s).filter((x) => s.clock.day - (x.lastClash ?? -99) <= 5).sort((x, y) => y.lastClash - x.lastClash)[0];
      const a = silo && rng.pick(soldiers(s).length ? soldiers(s) : hands(s));
      return a ? { a: a.id, silo: silo.id, n: s.clock.day } : null;
    },
    where: 'The airlock',
    title: 'A tag on the floor',
    text: (s, d) => `${who(s, d.a)} swept up after ${siloName(s, d)}'s people had gone and found a tag on a broken chain. It says ${tagName(s, d)}, and a birthday that makes them nineteen. ${first(s, d.a)} would like to send it home.`,
    options: (s, d) => [
      { id: 'send', label: 'Send it, with a letter', detail: `${siloName(s, d)} thinks better of you. Order falls a little.`, cost: { chits: sized(s, 10) }, tone: 'good' },
      { id: 'wall', label: 'Nail it up by the airlock', detail: `Order rises. ${siloName(s, d)} thinks worse of you.`, tone: 'bad' },
      { id: 'keep', label: `Let ${first(s, d.a)} keep it`, detail: 'Nothing changes. They carry it about with them.' },
    ],
    answer: (s, d, id) => {
      const back = (went) => comeBack(s, 5, 'the_tag_back', { ...d, went });
      if (id === 'send') return all(rep(s, d.silo, 6), touch(s, d.a, { morale: 14 }), order(-1, 'a letter to the enemy'), back('send'), log('plain', `${first(s, d.a)} wrote the letter four times. The one that went is two lines long.`));
      if (id === 'wall') return all(rep(s, d.silo, -6), touch(s, d.a, { morale: -14 }), order(4, 'the tag on the wall'), back('wall'), log('alert', 'It hangs at eye height, on a nail. The children have to walk past it on the way to lessons.'));
      return all(touch(s, d.a, { morale: 3 }), log('plain', `${first(s, d.a)} put it in a pocket and buttoned the pocket.`));
    },
    lapse: 'keep',
  },
  the_tag_back: {
    follow: true, cast: ['a'],
    where: (s, d) => (d.went === 'send' ? 'At the outer door' : 'The airlock'),
    title: (s, d) => (d.went === 'send' ? 'A jar of pears' : 'An empty nail'),
    text: (s, d) => (d.went === 'send'
      ? `A runner from ${siloName(s, d)} is at the door with a jar of pickled pears and one line on a card: "${tagName(s, d).split(' ')[0]} liked these." They have been told to wait and see whether there is an answer. ${first(s, d.a)} is holding the jar.`
      : `Somebody has taken ${tagName(s, d)}'s tag down in the night. There is a nail, and a clean patch round it. ${who(s, d.a)} says that it was not them. They say it very quickly.`),
    options: (s, d) => (d.went === 'send' ? [
      { id: 'send', label: 'Send food back with them', detail: `${siloName(s, d)} thinks a good deal better of you.`, cost: { food: sized(s, 30) }, tone: 'good' },
      { id: 'talk', label: 'Ask what their mayor wants', detail: `Risky. 5 in 10 it is worth 40 research, and ${siloName(s, d)} thinks better of you. If not, they take offence.` },
      { id: 'eat', label: 'Say thank you', detail: `You and ${first(s, d.a)} eat the pears. Mood rises a little.` },
    ] : [
      { id: 'let', label: 'Leave the nail empty', detail: `Order falls a little. ${first(s, d.a)} breathes out.` },
      { id: 'search', label: `Turn out ${first(s, d.a)}'s pockets`, detail: `Order rises. ${first(s, d.a)} will never take your side again.`, tone: 'bad' },
      { id: 'home', label: 'Ask them to finish the job', detail: `${first(s, d.a)} sends it home after all. ${siloName(s, d)} forgives some of it.`, cost: { chits: sized(s, 20) }, tone: 'good' },
    ]),
    answer: (s, d, id, roll) => {
      const [a, them] = [first(s, d.a), siloName(s, d)];
      if (id === 'send') return all(rep(s, d.silo, 12), touch(s, d.a, { morale: 8 }), log('good', `The runner had to make two trips. On the second one they stayed for supper, and ${a} walked them to the hill.`));
      if (id === 'talk') {
        return roll.chance(0.5)
          ? all(research(40), rep(s, d.silo, 6), log('good', `The runner talked for an hour, about pumps, and prices, and who in ${them} is tired of all this. It turns out to be most of them.`))
          : all(rep(s, d.silo, -5), log('alert', `The runner said that they had come about ${tagName(s, d).split(' ')[0]}, not about the war, and took the card home.`));
      }
      if (id === 'eat') return all(touch(s, d.a, { morale: 12 }), morale(1), log('plain', `They were very good pears. ${a} washed the jar and put it on the shelf by the airlock.`));
      if (id === 'let') return all(touch(s, d.a, { morale: 14 }), order(-1, 'an empty nail'), log('plain', 'Nobody has hung anything else on it. Somebody has started to leave a light on underneath.'));
      if (id === 'search') return all(touch(s, d.a, { morale: -35 }), turn(d.a), order(3, 'the tag found'), log('bad', `It was in the pocket, and the pocket was buttoned. It is back on its nail, and ${a} is off the stair.`));
      return all(rep(s, d.silo, 8), touch(s, d.a, { morale: 18 }), log('good', `${a} took it as far as the hill and gave it to a trader who knew the name. ${them} has not said anything. They have stopped saying other things.`));
    },
    lapse: (s, d) => (d.went === 'send' ? 'eat' : 'let'),
  },

  // -------------------------------------------------------------- somebody in the dark ---
  two_suppers: {
    weight: 8, gap: 30, cast: ['a'],
    setup: (s, rng) => {
      const r = dark(s).length >= 2 ? rng.pick(dark(s)) : null;
      const a = r && rng.pick(hands(s));
      return a && s.clock.day >= 5 && s.resources.food > 80 ? { a: a.id, ...place(r), food: sized(s, 15) } : null;
    },
    stands: stillDark,
    where: onFloor,
    faces: (s, d) => hider(s, d),
    title: 'Two suppers',
    text: (s, d) => `${who(s, d.a)} has been carrying two suppers down the stair. One is for ${fullName(hider(s, d)[0])}, who robbed the stores and has been living in the dark ${roomName(s, d.room)} on level ${d.floor} ever since. They would come up, if you gave your word.`,
    options: (s, d) => [
      { id: 'word', label: 'Give your word', detail: 'One more to feed, able to work. Order falls, because everybody knows what they took.' },
      { id: 'week', label: 'Let the suppers go on', detail: `Lose ${d.food} food. See what they do with a week.` },
      { id: 'fetch', label: 'Send people down for them', detail: `Risky. 7 in 10 they are caught, with ${d.food * 2} food. If not, somebody is cut and order falls. ${first(s, d.a)} minds either way.`, tone: 'bad' },
    ],
    answer: (s, d, id, roll) => {
      const name = hider(s, d)[0].firstName;
      if (id === 'week') return all(res({ food: -d.food }), touch(s, d.a, { morale: 6 }), comeBack(s, 5, 'two_suppers_back', d), log('plain', `${first(s, d.a)} went down with two plates and came up with two plates, washed.`, d.floor));
      if (id === 'word') {
        const [x] = hider(s, d, true);
        return all(takeIn([x]), touch(s, d.a, { morale: 20 }), order(-4, 'a thief at supper'), comeBack(s, 6, 'thief_at_supper', { a: d.a, h: x.id }), log('plain', `${fullName(x)} came up blinking, with the blanket folded and every tin they had not opened.`, d.floor));
      }
      if (roll.chance(0.7)) return all(res({ food: d.food * 2 }), touch(s, d.a, { morale: -25 }), order(4, 'a thief caught'), log('plain', `${name} was put outside with a coat and a map. ${d.food * 2} food came up the stair, and ${first(s, d.a)} has not said a word since.`, d.floor));
      const c = roll.pick(hands(s).filter((x) => x.id !== d.a));
      return all(c ? touch(s, c.id, { health: -30 }) : null, touch(s, d.a, { morale: -25 }), order(-2, 'a knife in the dark'), log('bad', `${name} knows that floor and your people do not. ${c ? who(s, c.id) : 'Somebody'} came back up with a cut arm and no lamp.`, d.floor));
    },
    lapse: 'week',
  },
  two_suppers_back: {
    follow: true, cast: ['a'], stands: stillDark,
    where: onFloor,
    faces: (s, d) => hider(s, d),
    title: 'Something for the suppers',
    text: (s, d) => `${fullName(hider(s, d)[0])} has sent something up from the dark with ${who(s, d.a)}: a drawing of level ${d.floor}, every pipe and door on it, and a line underneath. "I can do more than hide."`,
    options: (s, d) => [
      { id: 'up', label: 'Ask them up to do it', detail: 'One more to feed, good with pipes. Order falls a little.', tone: 'good' },
      { id: 'keep', label: 'Keep the drawing and leave them be', detail: '15 research. They stay where they are.' },
      { id: 'light', label: 'Use the drawing to find them', detail: `Order rises. They go outside, and ${first(s, d.a)} will never take your side again.`, tone: 'bad' },
    ],
    answer: (s, d, id) => {
      const name = hider(s, d)[0].firstName;
      if (id === 'up') {
        const [x] = hider(s, d, true);
        x.skills.engineering = Math.min(BAL.citizens.skillMax, (x.skills.engineering || 0) + 25);
        return all(takeIn([x]), touch(s, d.a, { morale: 20 }), order(-1, 'a thief with a trade'), log('good', `${fullName(x)} came up with a pencil behind one ear and asked who had fitted the valves. Nobody owned up.`, d.floor));
      }
      if (id === 'keep') return all(research(15), touch(s, d.a, { morale: 6 }), log('plain', `Two more sheets came up with the empty plates. ${name} has marked every place where a person could hide, except one.`, d.floor));
      return all(touch(s, d.a, { morale: -35 }), turn(d.a), order(4, 'a thief caught'), log('bad', `It was a very good drawing. ${name} was found in under an hour and put outside, and ${first(s, d.a)} has stopped eating in the canteen.`, d.floor));
    },
    lapse: 'keep',
  },
  thief_at_supper: {
    follow: true, cast: ['a', 'h'],
    where: 'The canteen',
    title: 'An empty bench',
    text: (s, d) => `You gave your word, and nobody has laid a hand on ${who(s, d.h)}. Nobody has sat next to them either. ${who(s, d.a)} says that it cannot go on, and that you are the only person here who eats alone as often.`,
    options: (s, d) => [
      { id: 'sit', label: 'Take your tray over', detail: `Order falls a little. ${first(s, d.h)} finds their feet.`, tone: 'good' },
      { id: 'keys', label: 'Give them the keys to the stores', detail: `Risky. 8 in 10 it settles the matter, and order rises. If not, lose ${sized(s, 40)} food.` },
      { id: 'leave', label: 'Let people come round', detail: `Some will. ${first(s, d.h)} eats on the stair.` },
    ],
    answer: (s, d, id, roll) => {
      const h = first(s, d.h);
      if (id === 'sit') return all(touch(s, d.h, { morale: 25 }), bond(d.a, d.h, 20), order(-1, 'where you sit'), morale(1), log('good', `The two of you talked about soup. By the end of the week there was no room on the bench.`));
      if (id === 'leave') return all(touch(s, [d.a, d.h], { morale: -12 }), log('plain', `Somebody left a spoon out for ${h}. Somebody else took it back.`));
      if (roll.chance(0.8)) return all(touch(s, d.h, { morale: 30 }), order(5, 'a straight count'), log('good', `The count has been right to the tin for six days, and ${h} has found out who else was taking them.`));
      return all(res({ food: -sized(s, 40) }), touch(s, d.h, { morale: -10 }), touch(s, d.a, { morale: -20 }), crime(`${sized(s, 40)} food left the stores through the front door, with a key. ${h} says that they were robbed. ${first(s, d.a)} believes them.`));
    },
    lapse: 'leave',
  },

  // ------------------------------------------------------------------ the other silos ---
  the_ledger: {
    weight: 7, gap: 35,
    setup: (s, rng) => {
      const silo = s.world.radioTier > 0 && s.clock.day >= 8 && rng.pick(rivals(s).filter((x) => x.disposition.aggression >= 0.3));
      return silo ? { silo: silo.id, n: s.clock.day } : null;
    },
    where: 'At the outer door',
    faces: (s, d) => quartermaster(s, d),
    title: 'A coat and a ledger',
    text: (s, d) => `${fullName(quartermaster(s, d)[0])} kept the stores in ${siloName(s, d)} until last week, and then walked out with the book. ${siloName(s, d)} has been on the radio, very politely, asking whether anybody has seen them.`,
    options: (s, d) => [
      { id: 'keep', label: 'Take them in', detail: `One more to feed, good with numbers. ${siloName(s, d)} will be angry.`, tone: 'good' },
      { id: 'copy', label: 'Copy the book and send them back', detail: `30 research, and ${siloName(s, d)} is satisfied. Mood falls.`, tone: 'bad' },
      { id: 'walk', label: 'Feed them and point down the road', detail: 'Mood rises a little. Nobody can say that you took a side.', cost: { food: sized(s, 15) } },
      { id: 'say', label: 'Say you have not seen them', detail: 'They wait an hour, and walk on hungry.' },
    ],
    answer: (s, d, id) => {
      const [x] = quartermaster(s, d, id === 'keep');
      const them = siloName(s, d);
      if (id === 'keep') return all(takeIn([x]), rep(s, d.silo, -10), order(1, 'standing by somebody'), comeBack(s, 6, 'the_chair', { a: x.id, silo: d.silo }), log('good', `${fullName(x)} asked for a table, a lamp and a door that locks. ${them} has stopped being polite.`));
      if (id === 'copy') return all(research(30), rep(s, d.silo, 8), morale(-5), log('bad', `Two people from ${them} came to collect ${x.firstName}. They brought their own rope. You have the book by heart.`));
      if (id === 'walk') return all(morale(1), log('plain', `${x.firstName} ate standing up, looked at the hills, and asked which of them had water. They left you the pencil.`));
      return all(log('plain', `You said that you had seen nobody. ${x.firstName} heard you say it through the door.`));
    },
    lapse: 'say',
  },
  the_chair: {
    follow: true, cast: ['a'],
    where: 'At the outer door',
    title: 'A chair for you',
    text: (s, d) => `${siloName(s, d)} has sent a cart. The only thing on it is a chair, a good one, worn on one arm, and a card: "They will want this." ${who(s, d.a)} knows the chair. They have gone very white.`,
    options: (s, d) => [
      { id: 'burn', label: 'Burn it in front of the driver', detail: `Order rises. ${siloName(s, d)} thinks worse of you.` },
      { id: 'page', label: `Let ${first(s, d.a)} send a page of the book`, detail: `Risky. 6 in 10 ${siloName(s, d)} thinks better of all this. If not, they think a good deal worse.` },
      { id: 'sit', label: 'Say thank you, and use it', detail: `Nothing changes out there. ${first(s, d.a)} has to look at it.` },
      { id: 'back', label: `Send ${first(s, d.a)} back with the chair`, detail: `They are gone for good. ${siloName(s, d)} is pleased. Mood falls a lot.`, tone: 'bad' },
    ],
    answer: (s, d, id, roll) => {
      const [a, them] = [first(s, d.a), siloName(s, d)];
      if (id === 'burn') return all(rep(s, d.silo, -6), touch(s, d.a, { morale: 20 }), order(4, 'the chair'), log('good', `It burned very well. ${a} watched until the arm went, and then asked who wanted tea.`));
      if (id === 'sit') return all(touch(s, d.a, { morale: -12 }), log('plain', `It is a comfortable chair. ${a} walks round it.`));
      if (id === 'back') return all({ type: 'CITIZEN_EXILE', id: d.a, text: `${who(s, d.a)} was sent back to ${them} on the cart, sitting in the chair.` }, rep(s, d.silo, 14), morale(-8), log('bad', `${a} did not ask why. They asked you to look after the pencils.`));
      return roll.chance(0.6)
        ? all(rep(s, d.silo, 12), touch(s, d.a, { morale: 10 }), log('good', `${a} sent page forty. Nobody has said what was on it. ${them} has sent its regards, twice.`))
        : all(rep(s, d.silo, -10), touch(s, d.a, { morale: -10 }), log('bad', `${a} sent page forty. ${them} read it out on the radio, all of it, slowly, and then your name.`));
    },
    lapse: 'sit',
  },

  radio_draughts: {
    weight: 8, gap: 35, cast: ['a'],
    setup: (s, rng) => {
      const room = rng.pick(working(s, ['radio_room'], true));
      const a = room && rng.pick(room.staff.map((id) => s.citizens[id]).filter(Boolean));
      const silo = a && rng.pick(rivals(s).filter((x) => !['none', 'war'].includes(x.contact)));
      return silo ? { a: a.id, silo: silo.id } : null;
    },
    where: 'The radio',
    title: 'One move a day',
    text: (s, d) => `${who(s, d.a)} has been playing draughts by radio with the operator in ${siloName(s, d)}, one move a day. It is the last week of it. There is a board chalked on the canteen floor, and people stand on it to be the pieces.`,
    options: (s, d) => [
      { id: 'pride', label: 'Let them finish it', detail: `Mood rises. ${inTen(draughtsOdds(s.citizens[d.a]))} ${first(s, d.a)} wins. Nobody loses anything.`, tone: 'good' },
      { id: 'stake', label: `Put money on ${first(s, d.a)}`, detail: `Risky. ${inTen(draughtsOdds(s.citizens[d.a]))} they win, and ${sized(s, 35)} chits come back as ${sized(s, 35) * 2}.`, cost: { chits: sized(s, 35) } },
      { id: 'stop', label: 'Clear the channel', detail: `Order rises a little. ${siloName(s, d)} thinks a little worse of you.` },
    ],
    answer: (s, d, id, roll) => {
      if (id === 'stop') return all(touch(s, d.a, { morale: -16 }), rep(s, d.silo, -3), order(2, 'a clear channel'), log('plain', 'Somebody has mopped the canteen floor. There is one square that will not come off.'));
      const stake = id === 'stake' ? sized(s, 35) : 0;
      const won = roll.chance(draughtsOdds(s.citizens[d.a]));
      return all(touch(s, d.a, { morale: 8 }), stake ? null : morale(3), comeBack(s, 4, 'last_move', { a: d.a, silo: d.silo, stake, won }),
        log('plain', stake ? `${stake} chits are in a jar on the canteen counter, and nobody can walk past it.` : 'Nobody has talked about anything else all day. Two of the pieces have had a fight.'));
    },
    lapse: 'pride',
  },
  last_move: {
    follow: true, cast: ['a'],
    where: 'The radio',
    title: (s, d) => (d.won ? 'The last move' : 'One square short'),
    text: (s, d) => (d.won
      ? `${who(s, d.a)} has won. The canteen could be heard on every floor. The operator in ${siloName(s, d)} was quiet for a long time, and then said, "Again?" ${d.stake ? `They owe you ${d.stake * 2} chits, and they sound as if they do not have them.` : 'They sound very tired.'}`
      : `${who(s, d.a)} has lost, by one square, to a move that nobody in the canteen saw. ${d.stake ? `The jar with ${d.stake} chits in it is still on the counter.` : 'People went home without a word.'} The operator in ${siloName(s, d)} is asking whether you are still there.`),
    options: (s, d) => (d.won ? [
      { id: 'again', label: d.stake ? 'Let them off, and play again' : 'Play again', detail: `Mood rises. ${siloName(s, d)} thinks a good deal better of you.`, tone: 'good' },
      d.stake
        ? { id: 'take', label: 'Take the money', detail: `${d.stake * 2} chits. ${siloName(s, d)} pays, and thinks a little worse of you.` }
        : { id: 'crow', label: 'Read the score out on the open channel', detail: `Order rises. ${siloName(s, d)} thinks a little worse of you.` },
    ] : [
      { id: 'pay', label: d.stake ? 'Send the jar' : 'Send a jar of something', detail: `${siloName(s, d)} thinks better of you.`, cost: d.stake ? undefined : { food: sized(s, 10) }, tone: 'good' },
      { id: 'teach', label: `Ask ${first(s, d.a)} what went wrong`, detail: 'They show everybody, for an hour. 15 research.', cost: d.stake ? { chits: sized(s, 10) } : undefined },
      { id: 'static', label: 'Blame the radio', detail: `${d.stake ? `Get ${d.stake} chits back. ` : 'Order rises a little. '}${siloName(s, d)} knows better, and thinks worse of you.`, tone: 'bad' },
    ]),
    answer: (s, d, id) => {
      const [a, them] = [first(s, d.a), siloName(s, d)];
      if (id === 'again') return all(rep(s, d.silo, 10), touch(s, d.a, { morale: 15 }), morale(3), log('good', `${a} let them have the first move. The board on the canteen floor has been painted.`));
      if (id === 'take') return all(res({ chits: d.stake * 2 }), rep(s, d.silo, -3), touch(s, d.a, { morale: 10 }), log('good', `${d.stake * 2} chits came, in four parcels, from four different people. ${a} gave a speech.`));
      if (id === 'crow') return all(rep(s, d.silo, -4), touch(s, d.a, { morale: 12 }), order(3, 'a win'), log('good', `You read out all forty-one moves. ${them} has turned its set down.`));
      if (id === 'pay') return all(rep(s, d.silo, 8), touch(s, d.a, { morale: -4 }), log('plain', `It went with a note from ${a}: "Good move." The note that came back said, "I know."`));
      if (id === 'teach') return all(research(15), touch(s, d.a, { morale: 8 }), log('plain', `${a} put the pieces back where they had been and made them stay there. Everybody sees it now. Everybody says that they saw it then.`));
      return all(d.stake ? res({ chits: d.stake }) : order(1, 'a bad line'), rep(s, d.silo, -8), touch(s, d.a, { morale: -14 }), log('alert', `"Bad line," you said. ${them} said that they could hear you perfectly. So could ${a}.`));
    },
    lapse: (s, d) => (d.won ? 'again' : 'static'),
  },

  carried_in: {
    weight: 8, gap: 30,
    setup: (s, rng) => {
      const silo = s.clock.day >= 8 && rng.pick(rivals(s).filter((x) => enemyOf(s, x)));
      return silo ? { silo: silo.id, other: enemyOf(s, silo).id, n: s.clock.day } : null;
    },
    stands: (s, d) => enemyOf(s, s.world.silos[d.silo])?.id === d.other,
    where: 'At the outer door',
    faces: (s, d) => wounded(s, d, 3),
    title: 'Two carrying the third',
    text: (s, d) => `Three people from ${siloName(s, d)}, and one of them is not walking. They have been fighting ${s.world.silos[d.other].name}, and they are losing. ${s.world.silos[d.other].name} has let it be known that anybody who opens a door to them has picked a side.`,
    options: (s, d) => [
      { id: 'in', label: 'Open the door', detail: `Mood rises. ${siloName(s, d)} thinks better of you, ${s.world.silos[d.other].name} worse.`, cost: { meds: sized(s, 10) }, tone: 'good' },
      { id: 'pass', label: 'Pass medicine through the hatch', detail: `They walk on. ${siloName(s, d)} thinks a little better of you.`, cost: { meds: sized(s, 4) } },
      { id: 'shut', label: 'Keep it shut', detail: `Mood falls. ${s.world.silos[d.other].name} is pleased with you. ${siloName(s, d)} is not.`, tone: 'bad' },
    ],
    answer: (s, d, id) => {
      const them = siloName(s, d);
      const other = s.world.silos[d.other].name;
      const third = wounded(s, d, 1)[0].firstName;
      const back = (went) => comeBack(s, 6, 'carried_in_back', { ...d, went });
      if (id === 'in') return all(rep(s, d.silo, 10), rep(s, d.other, -8), morale(2), back('in'), log('good', `The third one is called ${third}, and will keep the leg. ${other} has asked you, on the radio, to spell your name.`));
      if (id === 'pass') return all(rep(s, d.silo, 4), log('plain', `Two hands took the bandages and one hand waved. ${them} is four days' walk from here.`));
      return all(rep(s, d.other, 7), rep(s, d.silo, -6), morale(-4), back('shut'), log('bad', `They sat down outside for an hour. When they got up again there were still two of them carrying ${third}.`));
    },
    lapse: 'shut',
  },
  carried_in_back: {
    follow: true,
    stands: (s, d) => talking(s.world.silos[d.went === 'in' ? d.silo : d.other]),
    where: 'At the outer door',
    faces: (s, d) => (d.went === 'in' ? wounded(s, d, 1) : []),
    title: (s, d) => (d.went === 'in' ? 'Not going home' : 'A crate of boots'),
    text: (s, d) => (d.went === 'in'
      ? `Two of the three have gone back to ${siloName(s, d)}. ${fullName(wounded(s, d, 1)[0])} has not. The leg has mended, they have fixed every hinge on the stair, and they would like to know whether you need somebody. ${siloName(s, d)} would like them back.`
      : `${s.world.silos[d.other].name} has sent a crate, and a card that says "Good neighbours". There are boots in it. They are not new. One pair has been cut down to fit somebody small.`),
    options: (s, d) => (d.went === 'in' ? [
      { id: 'stay', label: 'Say yes', detail: `One more to feed, able to work. ${siloName(s, d)} thinks a little worse of you.` },
      { id: 'home', label: 'Send them home with a full pack', detail: `${siloName(s, d)} owes you one, and says so.`, cost: { food: sized(s, 20) }, tone: 'good' },
      { id: 'no', label: 'Say no', detail: 'They go. Mood falls a little.' },
    ] : [
      { id: 'wear', label: 'Hand them out', detail: `${sized(s, 30)} scrap saved. Mood falls. People look at their feet.`, tone: 'bad' },
      { id: 'back', label: 'Send them back', detail: `Order rises. ${s.world.silos[d.other].name} thinks a good deal worse of you.` },
      { id: 'bury', label: 'Bury them properly', detail: 'Mood rises. Nobody outside has to know.', cost: { fuel: sized(s, 10) }, tone: 'good' },
    ]),
    answer: (s, d, id) => {
      const them = siloName(s, d);
      const other = s.world.silos[d.other].name;
      const [x] = wounded(s, d, 1, id === 'stay');
      if (id === 'stay') return all(takeIn([x]), rep(s, d.silo, -5), log('good', `${fullName(x)} has a bunk, a post and a limp. ${them} has asked for the bandages back.`));
      if (id === 'home') return all(rep(s, d.silo, 9), log('good', `${x.firstName} got as far as the hill, came back to mend one more hinge, and went.`));
      if (id === 'no') return all(morale(-2), log('plain', `${x.firstName} said that it was a good door, and shut it behind them so that it did not squeak.`));
      if (id === 'wear') return all(res({ scrap: sized(s, 30) }), morale(-4), log('alert', 'They are good boots. Nobody took the small pair. It is still by the door.'));
      if (id === 'back') return all(rep(s, d.other, -9), order(4, 'sending the boots back'), log('good', `The crate went back with the card in it. You had written on the card. ${other} has not found it funny.`));
      return all(morale(3), order(1, 'doing it properly'), log('good', 'Nineteen pairs, in a row, by the light of one drum of fuel. Somebody read out the sizes, because there were no names.'));
    },
    lapse: (s, d) => (d.went === 'in' ? 'no' : 'wear'),
  },
};

/** Its people dead, or the thing it is about over: nobody will ever ask this now. */
export const isOver = (s, id, d) => {
  const x = CALLERS[id];
  return !x || (x.cast || []).some((k) => (s.citizens[d[k]]?.status ?? 'dead') === 'dead') || !(x.stands?.(s, d) ?? true);
};
/** And are its people at home to ask it? */
export const canAsk = (s, id, d) => !isOver(s, id, d) &&
  (CALLERS[id].cast || []).every((k) => !['expedition', 'imprisoned'].includes(s.citizens[d[k]].status));

export const CALLER_LIST = Object.entries(CALLERS).map(([id, x]) => Object.assign(x, {
  id,
  people: (s, d) => [...(x.cast || []).map((k) => s.citizens[d[k]]).filter(Boolean), ...(x.faces?.(s, d) || [])],
}));
