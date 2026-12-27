/**
 * incidents.js — small things that go wrong, or nearly right, on ordinary days.
 *
 * About one a day, never the same one twice in a fortnight. Each entry:
 *   weight               how often it comes up against the others
 *   setup(s, rng)        the people, room and numbers it is about, as plain
 *                        JSON, or null when today is the wrong day for it
 *   where, title, text, art, people    as in data/decisions.js
 *   options(s, d)        two or three answers with different prices
 *   answer(s, d, id, roll)  the actions; `roll` is seeded on the answer
 *   lapse                what happens if nobody answers. Always free, never deadly.
 * An option that rolls dice says "Risky" and gives the odds.
 */

import { getRoom } from './rooms.js';
import {
  all, sized, log, res, order, morale, dissent, rep, air, crime, later, wear, touch, present,
  working, pickRoom, who, first,
} from './outcomes.js';
import { inService } from '../sim/economy.js';

export const roomName = (s, id) => getRoom(s.silo.rooms[id]?.type)?.name || 'the room';
const cutaway = (s, d) => `cutaway_${s.silo.rooms[d.room]?.type || d.type || 'storage_depot'}`;
const on = (s, d) => `Level ${d.floor}`;
const place = (r) => ({ room: r.id, floor: r.floor });

/** Two adults with no family tie, or null. */
function twoAdults(s, rng) {
  const pool = present(s, 20, 60);
  const a = rng.pick(pool);
  const b = rng.pick(pool.filter((c) => c.id !== a?.id && c.lastName !== a?.lastName));
  return a && b ? { a: a.id, b: b.id } : null;
}
const pair = (s, d) => [s.citizens[d.a], s.citizens[d.b]].filter(Boolean);
const one = (s, d) => [s.citizens[d.who]].filter(Boolean);

/** What a producing room makes, and a few shifts' worth of it. */
export function output(s, r, shifts) {
  const [key, per] = Object.entries(getRoom(r.type)?.produces || {}).find(([k]) => k in s.resources) || [];
  return key && key !== 'power' ? { key, n: Math.max(4, Math.round(per * r.width * shifts)) } : null;
}

export const INCIDENTS = {
  fire: {
    weight: 9,
    setup: (s, rng) => {
      const r = pickRoom(s, rng, ['cafeteria', 'residences', 'storage_depot', 'hydroponics', 'recycling', 'workshop', 'chem_lab', 'laboratory']);
      return r && place(r);
    },
    where: on,
    art: cutaway,
    title: 'Fire',
    text: (s, d) => `Smoke on level ${d.floor}. Somebody hung washing over a heater in the ${roomName(s, d.room)}, and it has reached the ceiling.`,
    options: (s) => [
      { id: 'flood', label: 'Open the sprinklers', detail: 'Out in a minute. Everything in there gets wet.', cost: { water: sized(s, 50) } },
      { id: 'beat', label: 'Send people in with blankets', detail: 'Saves the room. Two of them get burned.' },
      { id: 'shut', label: 'Shut the door on it', detail: 'Nobody is hurt. The room is gutted.', tone: 'bad' },
    ],
    answer: (s, d, id, roll) => {
      if (id === 'flood') return all(wear(s, d.room, -12), log('plain', `The fire on level ${d.floor} went out under a foot of water.`, d.floor));
      if (id === 'beat') {
        const two = [roll.pick(present(s, 18, 60)), roll.pick(present(s, 18, 60))].filter(Boolean);
        return all(touch(s, two.map((c) => c.id), { health: -22, morale: 6 }), order(2, 'a fire put out'), log('good', `${two[0] ? first(s, two[0].id) : 'Somebody'} went in first. The fire on level ${d.floor} is out and the room is fine.`, d.floor));
      }
      return all(wear(s, d.room, -45), log('bad', `The ${roomName(s, d.room)} on level ${d.floor} burned until there was nothing left in it to burn.`, d.floor));
    },
    lapse: 'beat',
  },

  stolen_crate: {
    weight: 9,
    setup: (s, rng) => {
      const thief = rng.pick(present(s, 16, 60));
      return s.resources.food > 80 && thief ? { n: sized(s, 30), who: thief.id } : null;
    },
    where: 'The stores',
    art: 'cutaway_storage_depot',
    title: 'A crate has gone',
    text: (s, d) => `${d.n} food was on the shelf last night. This morning there is a clean square in the dust where it stood.`,
    options: (s) => [
      { id: 'search', label: 'Turn the rooms over', detail: 'You will find it. Nobody likes being searched.' },
      { id: 'reward', label: 'Offer a reward', detail: 'Risky. Seven in ten somebody talks.', cost: { chits: 20 } },
      { id: 'drop', label: 'Let it go', detail: 'It is one crate. The next one will be easier to take.', tone: 'bad' },
    ],
    answer: (s, d, id, roll) => {
      if (id === 'search') return all(order(-2, 'searching the rooms'), morale(-2), log('plain', `The crate was under ${who(s, d.who)}'s bunk, not even opened.`));
      if (id === 'reward' && roll.chance(0.7)) return all(order(2, 'a crate coming back'), log('good', 'A child turned up with the crate and a very detailed story. The chits were paid.'));
      if (id === 'reward') return all(res({ food: -d.n }), log('plain', 'Four people claimed the reward. None of them had the crate.'));
      return all(res({ food: -d.n }), crime(`${d.n} food was taken from the stores and nobody went looking for it.`));
    },
    lapse: 'drop',
  },

  love_affair: {
    weight: 6,
    setup: (s, rng) => {
      const two = twoAdults(s, rng);
      return two && !s.citizens[two.a].partnerId && !s.citizens[two.b].partnerId ? two : null;
    },
    where: 'Talk on the stair',
    people: pair,
    title: 'Late for the same reason',
    text: (s, d) => `${who(s, d.a)} and ${who(s, d.b)} keep missing the start of the shift. Everybody knows why except, apparently, them.`,
    options: (s) => [
      { id: 'room', label: 'Find them a room together', detail: 'They will be happy and useless for a week.', cost: { scrap: 20 }, tone: 'good' },
      { id: 'split', label: 'Put them on opposite shifts', detail: 'The work gets done. They will not thank you.' },
      { id: 'leave', label: 'Say nothing', detail: 'Risky. One time in three it ends in a row the whole stair hears.' },
    ],
    answer: (s, d, id, roll) => {
      const both = [d.a, d.b];
      if (id === 'room') return all(touch(s, both, { morale: 22 }), { type: 'RELATIONSHIP_DELTA', edges: [[d.a, d.b, 45]] }, log('good', `${first(s, d.a)} and ${first(s, d.b)} have a door that shuts. There was singing.`));
      if (id === 'split') return all(touch(s, both, { morale: -16 }), order(1, 'shifts kept'), log('plain', `${first(s, d.a)} works days now and ${first(s, d.b)} works nights. They wave on the stair.`));
      if (roll.chance(1 / 3)) return all(touch(s, both, { morale: -20 }), { type: 'RELATIONSHIP_DELTA', edges: [[d.a, d.b, -50]] }, order(-2, 'a row on the stair'), log('bad', `It ended at two in the morning on the stair, with an audience, and a saucepan.`));
      return all(touch(s, both, { morale: 10 }), { type: 'RELATIONSHIP_DELTA', edges: [[d.a, d.b, 25]] }, log('plain', `${first(s, d.a)} and ${first(s, d.b)} have started arriving on time, together.`));
    },
    lapse: 'leave',
  },

  sick_child: {
    weight: 7,
    setup: (s, rng) => {
      const c = rng.pick(present(s, 1, 14));
      return c ? { who: c.id } : null;
    },
    where: 'The clinic',
    people: one,
    title: 'A sick child',
    text: (s, d) => `${who(s, d.who)}, ${Math.floor(s.citizens[d.who]?.age || 0)}, has a fever that will not come down. It has been two nights.`,
    options: (s) => [
      { id: 'dose', label: 'Give the good medicine', detail: 'Well by the weekend.', cost: { meds: sized(s, 8) }, tone: 'good' },
      { id: 'sweat', label: 'Blankets and broth', detail: 'Risky. Even odds it breaks. If not, a long bad week.' },
      { id: 'shut', label: 'Shut the family in', detail: 'Nobody else catches it. They will feel forgotten.' },
    ],
    answer: (s, d, id, roll) => {
      const c = s.citizens[d.who];
      const kin = present(s, 16).filter((p) => p.lastName === c?.lastName).map((p) => p.id);
      if (id === 'dose') return all(touch(s, d.who, { health: 30 }), touch(s, kin, { morale: 10 }), log('good', `${first(s, d.who)} is sitting up and asking for pudding.`));
      if (id === 'sweat' && roll.chance(0.5)) return all(touch(s, d.who, { health: 10 }), log('good', `${first(s, d.who)}'s fever broke at four in the morning.`));
      if (id === 'sweat') return all(touch(s, d.who, { health: -30 }), touch(s, kin, { morale: -14 }), log('bad', `${first(s, d.who)} is over it, thin as a rail and very quiet.`));
      return all(touch(s, d.who, { health: -10 }), touch(s, [d.who, ...kin], { morale: -16 }), order(1, 'no fever going round'), log('plain', `Nobody else caught it. ${first(s, d.who)}'s door had food left outside it for five days.`));
    },
    lapse: 'sweat',
  },

  overclock: {
    weight: 9,
    setup: (s, rng) => {
      const r = rng.pick(working(s, null, true).filter((x) => output(s, x, 8)));
      return r ? { ...place(r), ...output(s, r, 6) } : null;
    },
    where: on,
    art: cutaway,
    title: 'It will run hotter',
    text: (s, d) => `The crew in the ${roomName(s, d.room)} have found that if you take the governor off, it runs half as fast again. They have already taken the governor off.`,
    options: (s, d) => [
      { id: 'run', label: 'Run it hot for a day', detail: `Risky. ${d.n} ${d.key} for certain. One time in three it throws a belt at somebody.` },
      { id: 'bearings', label: 'Give it new bearings first', detail: `${Math.round(d.n * 0.7)} ${d.key}, and nothing breaks.`, cost: { parts: sized(s, 6) }, tone: 'good' },
      { id: 'back', label: 'Put the governor back', detail: 'It lasts longer. They will sulk.' },
    ],
    answer: (s, d, id, roll) => {
      if (id === 'bearings') return all(res({ [d.key]: Math.round(d.n * 0.7) }), log('good', `${Math.round(d.n * 0.7)} extra ${d.key} from level ${d.floor}, and it is running quieter than it did.`, d.floor));
      if (id === 'back') return all(wear(s, d.room, 8), touch(s, s.silo.rooms[d.room]?.staff || [], { morale: -4 }), log('plain', `The governor is back on. Level ${d.floor} is sulking and in good repair.`, d.floor));
      const hurt = roll.chance(1 / 3) ? roll.pick(s.silo.rooms[d.room]?.staff || []) : null;
      return all(res({ [d.key]: d.n }), wear(s, d.room, -22), hurt ? touch(s, hurt, { health: -35 }) : null,
        log(hurt ? 'bad' : 'good', hurt ? `${d.n} extra ${d.key}, and ${who(s, hurt)} caught a drive belt across the ribs.` : `${d.n} extra ${d.key} in one day. It smells of burning and everybody is very pleased.`, d.floor));
    },
    lapse: 'back',
  },

  trader: {
    weight: 9,
    setup: (s, rng) => {
      const k = rng.pick([['meds', 14], ['ammo', 35], ['filters', 8], ['fuel', 70], ['alloy', 16]]);
      return s.clock.day >= 3 ? { key: k[0], n: sized(s, k[1]) } : null;
    },
    where: 'At the airlock',
    art: 'cutaway_airlock',
    title: 'A trader at the door',
    text: (s, d) => `One man, one handcart, and a price list painted on the lid. He has ${d.n} ${d.key} and he would like to be gone before dark.`,
    options: (s, d) => [
      { id: 'scrap', label: 'Pay him in scrap', detail: `${d.n} ${d.key}.`, cost: { scrap: sized(s, 30) } },
      { id: 'chits', label: 'Pay him in chits', detail: `${d.n} ${d.key}.`, cost: { chits: sized(s, 30) } },
      { id: 'rob', label: 'Keep the cart', detail: 'Risky. All of it, for nothing. Four in ten he has friends who can count.', tone: 'bad' },
      { id: 'no', label: 'Send him on', detail: 'He shrugs. He will be back.' },
    ],
    answer: (s, d, id, roll) => {
      if (id === 'no') return all(log('plain', 'The trader looked at the door for a while and pushed his cart on.'));
      if (id === 'rob') return all(res({ [d.key]: d.n }), order(-4, 'robbing a trader'), roll.chance(0.4) ? later(s, roll.int(6, 11), 'raid', { siloId: 5, strength: 0.3, text: 'The trader had friends. They are at the airlock and they have brought his price list.' }) : null,
        log('alert', `${d.n} ${d.key}, and a handcart. He did not shout. He wrote something down.`));
      return all(res({ [d.key]: d.n }), log('good', `${d.n} ${d.key} came in and the trader went away with his cart empty.`));
    },
    lapse: 'no',
  },

  rival_rumour: {
    weight: 6,
    setup: (s, rng) => {
      const silos = Object.values(s.world.silos).filter((x) => x.known && x.status !== 'collapsed' && x.status !== 'unknown' && x.id !== 12);
      const a = rng.pick(silos);
      const b = rng.pick(silos.filter((x) => x.id !== a?.id));
      return a && b && s.resources.water > 150 ? { a: a.id, b: b.id, water: sized(s, 60), chits: sized(s, 45) } : null;
    },
    where: 'Word from outside',
    art: 'cutaway_radio_room',
    title: 'A rumour worth something',
    text: (s, d) => `A runner says ${s.world.silos[d.a].name} has a cracked cistern and is hiding it. ${s.world.silos[d.b].name} would pay to know. ${s.world.silos[d.a].name} would pay for water.`,
    options: (s, d) => [
      { id: 'water', label: `Sell ${s.world.silos[d.a].name} the water`, detail: `${d.chits} chits, and they will remember it kindly.`, cost: { water: d.water }, tone: 'good' },
      { id: 'tell', label: `Tell ${s.world.silos[d.b].name}`, detail: `${Math.round(d.chits * 0.7)} chits for a sentence. ${s.world.silos[d.a].name} will know who talked.`, tone: 'bad' },
      { id: 'keep', label: 'Keep it to yourself', detail: 'Nothing gained, nobody crossed.' },
    ],
    answer: (s, d, id) => {
      const [a, b] = [s.world.silos[d.a].name, s.world.silos[d.b].name];
      if (id === 'water') return all(res({ chits: d.chits }), rep(s, d.a, 9), log('good', `${a} paid ${d.chits} chits for the water and did not say what it was for.`));
      if (id === 'tell') return all(res({ chits: Math.round(d.chits * 0.7) }), rep(s, d.b, 6), rep(s, d.a, -12), log('plain', `${b} paid. By the evening ${a} knew exactly who had told them.`));
      return all(log('plain', `Nothing was said about ${a}'s cistern.`));
    },
    lapse: 'keep',
  },

  leak: {
    weight: 8,
    setup: (s, rng) => {
      const r = rng.pick(working(s).filter((x) => x.condition < 90));
      return r ? place(r) : null;
    },
    where: on,
    art: cutaway,
    title: 'Water through the ceiling',
    text: (s, d) => `A feed line has let go above the ${roomName(s, d.room)}. Somebody has put a bucket under it. Somebody else is on their fourth bucket.`,
    options: (s) => [
      { id: 'fix', label: 'Cut in a new length', detail: 'Mended by the evening.', cost: { parts: sized(s, 5) }, tone: 'good' },
      { id: 'shut', label: 'Shut the line off', detail: `Lose ${sized(s, 45)} water out of the riser.` },
      { id: 'bucket', label: 'More buckets', detail: 'The room takes it instead.' },
    ],
    answer: (s, d, id) => {
      if (id === 'fix') return all(log('good', `The line on level ${d.floor} is mended and the buckets have gone back to being buckets.`, d.floor));
      if (id === 'shut') return all(res({ water: -sized(s, 45) }), log('plain', 'The riser was drained to get at the joint. It is dry now, in both senses.', d.floor));
      return all(wear(s, d.room, -8), log('alert', `The ${roomName(s, d.room)} on level ${d.floor} is ankle deep and starting to smell.`, d.floor));
    },
    lapse: 'bucket',
  },

  vermin: {
    weight: 7,
    setup: (s) => (s.resources.food > 120 ? { n: Math.min(sized(s, 40), Math.round(s.resources.food * 0.05)) } : null),
    where: 'The stores',
    art: 'cutaway_storage_depot',
    title: 'Something in the grain',
    text: () => 'Holes in the sacks, and droppings, and a noise behind the wall that stops when you put a light on it.',
    options: (s, d) => [
      { id: 'poison', label: 'Lay poison', detail: 'Gone in a night.', cost: { meds: sized(s, 5) } },
      { id: 'sit', label: 'Sit up with shovels', detail: 'Three people lose a night’s sleep and gain a story.' },
      { id: 'move', label: 'Throw out the bad sacks', detail: `Lose ${d.n} food. The holes are still there.`, tone: 'bad' },
    ],
    answer: (s, d, id, roll) => {
      if (id === 'poison') return all(log('good', 'It has gone quiet behind the wall. Do not ask what the smell is.'));
      if (id === 'sit') {
        const three = [0, 1, 2].map(() => roll.pick(present(s, 18, 60))).filter(Boolean).map((c) => c.id);
        return all(touch(s, three, { health: -8, morale: 5 }), log('plain', `${three.length ? first(s, three[0]) : 'Somebody'} got eleven of them with a shovel and will tell you about each one.`));
      }
      return all(res({ food: -d.n }), log('bad', `${d.n} food went down the chute. Something in the wall watched it go.`));
    },
    lapse: 'move',
  },

  still: {
    weight: 6,
    setup: (s, rng) => { const c = rng.pick(present(s, 25, 70)); return c && s.clock.day >= 4 ? { who: c.id } : null; },
    where: 'Behind the boiler',
    people: one,
    title: 'A still',
    text: (s, d) => `Copper pipe, a stolen pressure pot, and forty bottles with no labels. ${who(s, d.who)} says it is for cleaning parts.`,
    options: (s) => [
      { id: 'smash', label: 'Smash it', detail: 'Order likes it. Nobody else does.' },
      { id: 'tax', label: 'Take a share', detail: `${sized(s, 35)} chits, today. People notice what you allow.` },
      { id: 'open', label: 'Open the bottles', detail: 'Risky. The best night in a year. One time in four somebody is badly hurt.' },
    ],
    answer: (s, d, id, roll) => {
      if (id === 'smash') return all(order(3, 'the still'), morale(-4), log('plain', 'It went down the drain in front of everybody. Several people had to leave the room.'));
      if (id === 'tax') return all(res({ chits: sized(s, 35) }), order(-2, 'the still'), log('plain', `${first(s, d.who)} counted it out on the spot, in full, and offered a bottle on top.`));
      const hurt = roll.chance(0.25) ? roll.pick(present(s, 18, 60)) : null;
      return all(morale(7), hurt ? touch(s, hurt.id, { health: -35 }) : null, order(hurt ? -3 : 0, 'a long night'),
        log(hurt ? 'bad' : 'good', hurt ? `A very good night until ${who(s, hurt.id)} took the stairs all at once.` : 'Nobody remembers all of it. Everybody remembers some of it, and smiles.'));
    },
    lapse: 'tax',
  },

  worn_out: {
    weight: 8,
    setup: (s, rng) => {
      const r = rng.pick(working(s, null, true).filter((x) => output(s, x, 8)));
      return r ? { ...place(r), ...output(s, r, 5) } : null;
    },
    where: on,
    art: cutaway,
    title: 'They are asking for a day off',
    text: (s, d) => `The crew in the ${roomName(s, d.room)} have not stopped since the lights came on. One of them fell asleep standing up, holding a wrench.`,
    options: (s, d) => [
      { id: 'rest', label: 'Give them the day', detail: `Lose ${d.n} ${d.key}. They come back better.`, tone: 'good' },
      { id: 'pay', label: 'Pay them extra', detail: 'They stay on, and feel seen.', cost: { chits: sized(s, 15) } },
      { id: 'push', label: 'Tell them everybody is tired', detail: 'Nothing is lost except their good will.', tone: 'bad' },
    ],
    answer: (s, d, id) => {
      const crew = s.silo.rooms[d.room]?.staff || [];
      if (id === 'rest') return all(res({ [d.key]: -d.n }), touch(s, crew, { health: 12, morale: 14 }), log('good', `Level ${d.floor} slept for eleven hours and came back whistling.`, d.floor));
      if (id === 'pay') return all(touch(s, crew, { morale: 9 }), log('plain', `Level ${d.floor} worked through. The chits were counted twice.`, d.floor));
      return all(touch(s, crew, { health: -5, morale: -9 }), log('alert', `Level ${d.floor} went back to work without a word, which was worse than a word.`, d.floor));
    },
    lapse: 'push',
  },

  sealed_trunk: {
    weight: 6,
    setup: (s, rng) => {
      const r = pickRoom(s, rng, ['residences', 'storage_depot', 'recycling', 'cafeteria']);
      return r ? { ...place(r), parts: sized(s, 16) } : null;
    },
    where: on,
    art: cutaway,
    title: 'A trunk with no key',
    text: (s, d) => `Behind a panel in the ${roomName(s, d.room)}. Sealed with lead, a name scratched off the lid, and something in it that slides.`,
    options: (s, d) => [
      { id: 'open', label: 'Force it', detail: `Risky. Two in three it is ${d.parts} parts or so. Otherwise it was sealed for a reason.` },
      { id: 'xray', label: 'Let the clinic look first', detail: 'Half as much in it once they have finished. Nobody glows.', cost: { meds: 3 }, tone: 'good' },
      { id: 'pass', label: 'Put it back', detail: 'It has waited this long.' },
    ],
    answer: (s, d, id, roll) => {
      if (id === 'pass') return all(morale(1), log('plain', 'The trunk went back behind the panel. There is a betting pool.'));
      if (id === 'xray') return all(res({ parts: Math.round(d.parts / 2), ammo: 10 }), log('good', `The clinic opened it with tongs. ${Math.round(d.parts / 2)} parts, some cartridges and a wedding photograph.`));
      if (roll.chance(2 / 3)) return all(res({ parts: d.parts, ammo: 15 }), log('good', `${d.parts} parts wrapped in oilcloth, a box of cartridges and a letter nobody has read out.`));
      const c = roll.pick(present(s, 18, 60));
      return all(c ? touch(s, c.id, { radiation: 26, health: -15 }) : null, log('rad', `It was full of dust. ${c ? who(s, c.id) : 'Somebody'} got most of it.`));
    },
    lapse: 'pass',
  },

  card_debt: {
    weight: 6,
    setup: twoAdults,
    where: 'The canteen',
    people: pair,
    title: 'A card game',
    text: (s, d) => `${who(s, d.a)} says ${first(s, d.b)} owes thirty chits. ${first(s, d.b)} says the deck had five aces. Both of them have brought witnesses.`,
    options: (s, d) => [
      { id: 'pay', label: 'Pay it yourself', detail: 'Peace, at a price. Word gets about.', cost: { chits: 30 } },
      { id: 'a', label: `Back ${first(s, d.a)}`, detail: `${first(s, d.b)} will not forget it.` },
      { id: 'ban', label: 'Burn the cards', detail: 'Order goes up. So does the length of the evenings.' },
    ],
    answer: (s, d, id) => {
      if (id === 'pay') return all(touch(s, [d.a, d.b], { morale: 6 }), log('plain', 'The debt was paid out of the stores. Two more debts were reported by the end of the shift.'));
      if (id === 'a') return all(touch(s, d.a, { morale: 10 }), touch(s, d.b, { morale: -16 }), { type: 'RELATIONSHIP_DELTA', edges: [[d.a, d.b, -35]] }, order(1, 'a ruling'), log('plain', `${first(s, d.b)} paid, in the smallest coins there are, one at a time.`));
      return all(order(2, 'no more cards'), morale(-2), log('plain', 'The deck was burned. It did have five aces.'));
    },
    lapse: 'ban',
  },

  evening_class: {
    weight: 6,
    setup: (s, rng) => {
      const skill = rng.pick(['mechanics', 'medicine', 'farming', 'engineering', 'combat']);
      const t = present(s, 25).sort((a, b) => (b.skills[skill] || 0) - (a.skills[skill] || 0))[0];
      return t && (t.skills[skill] || 0) >= 25 ? { who: t.id, skill } : null;
    },
    where: 'After the shift',
    people: one,
    title: 'Somebody wants to teach',
    text: (s, d) => `${who(s, d.who)} is good at ${d.skill} and tired of being the only one. They want a room, an hour, and something to take apart.`,
    options: (s) => [
      { id: 'kit', label: 'Give them what they need', detail: 'Five people come away knowing something.', cost: { parts: sized(s, 6), scrap: sized(s, 15) }, tone: 'good' },
      { id: 'talk', label: 'An hour, no tools', detail: 'Two people learn a little. Free.' },
      { id: 'no', label: 'Not while there is work', detail: 'There is always work.' },
    ],
    answer: (s, d, id) => {
      const learners = present(s, 16, 55).filter((c) => c.id !== d.who).sort((a, b) => (a.skills[d.skill] || 0) - (b.skills[d.skill] || 0));
      const teach = (n, by) => {
        const patches = learners.slice(0, n).map((c) => ({ id: c.id, skills: { ...c.skills, [d.skill]: Math.min(100, (c.skills[d.skill] || 0) + by) } }));
        return patches.length ? { type: 'CITIZENS_PATCH', patches } : null;
      };
      if (id === 'kit') return all(teach(5, 9), touch(s, d.who, { morale: 12 }), log('good', `Five people learned ${d.skill} from ${who(s, d.who)}. One of them put it all back together.`));
      if (id === 'talk') return all(teach(2, 5), touch(s, d.who, { morale: 4 }), log('plain', `${first(s, d.who)} drew it on the wall instead. Two people stayed to the end.`));
      return all(touch(s, d.who, { morale: -10 }), log('plain', `${first(s, d.who)} said that was fine, in the way people do.`));
    },
    lapse: 'no',
  },

  voices_below: {
    weight: 8,
    setup: (s, rng) => {
      const dark = Object.values(s.silo.rooms).filter((r) => !inService(r) && !s.silo.floors[r.floor - 1]?.occupied);
      const r = dark.length >= 2 ? rng.pick(dark) : null;
      return r ? { ...place(r), food: sized(s, 25) } : null;
    },
    where: on,
    art: cutaway,
    title: 'A light where there is none',
    text: (s, d) => `Somebody has seen a candle in the ${roomName(s, d.room)} on level ${d.floor}. That room has never been switched on.`,
    options: (s, d) => [
      { id: 'go', label: 'Send two people to look', detail: 'Risky. Two in three they catch a thief and the loot. Otherwise somebody gets a knife.' },
      { id: 'lamps', label: 'Burn lamps all night', detail: 'Whoever it is moves out.', cost: { fuel: sized(s, 20) } },
      { id: 'leave', label: 'Stay out of there', detail: `They will keep taking things. About ${d.food} food.`, tone: 'bad' },
    ],
    answer: (s, d, id, roll) => {
      if (id === 'lamps') return all(order(1, 'lit corridors'), log('plain', `Level ${d.floor} was lit all night. In the morning there was a bedroll and a warm kettle.`, d.floor));
      if (id === 'leave') return all(res({ food: -d.food }), crime(`${d.food} food has gone down to level ${d.floor} and not come back.`));
      if (roll.chance(2 / 3)) return all(res({ food: d.food, scrap: sized(s, 20) }), order(3, 'a thief caught'), log('good', `A thief, a bedroll, ${d.food} of your food and every spoon that has gone missing this year.`, d.floor));
      const c = roll.pick(present(s, 18, 55));
      return all(c ? touch(s, c.id, { health: -32 }) : null, order(-2, 'a knife in the dark'), log('bad', `${c ? who(s, c.id) : 'Somebody'} came back up with a hole in their coat and in themselves.`, d.floor));
    },
    lapse: 'leave',
  },

  founding_day: {
    weight: 4,
    setup: (s) => (s.clock.day >= 8 ? {} : null),
    where: 'The canteen',
    art: 'cutaway_cafeteria',
    title: 'A day worth marking',
    text: () => 'Somebody has worked out from the old calendar that today is the day the silo was sealed. Nobody is sure whether that is a thing you celebrate.',
    options: (s) => [
      { id: 'feast', label: 'Feed everybody properly', detail: 'They will talk about it for months.', cost: { food: sized(s, 70) }, tone: 'good' },
      { id: 'cake', label: 'One cake', detail: 'Thin slices.', cost: { food: sized(s, 20) } },
      { id: 'work', label: 'Work through it', detail: 'It is only a date.' },
    ],
    answer: (s, d, id) => {
      if (id === 'feast') return all(morale(8), order(3, 'the feast'), log('good', 'There were speeches. Two of them were good. Everybody ate until it hurt.'));
      if (id === 'cake') return all(morale(3), log('plain', 'The cake was cut with a ruler. The children got the corners.'));
      return all(morale(-1), log('plain', 'Nobody mentioned the date, all day, very noticeably.'));
    },
    lapse: 'work',
  },

  one_dose: {
    weight: 7,
    setup: (s, rng) => {
      const hurt = present(s).filter((c) => c.health < 65).sort((a, b) => a.health - b.health);
      const a = hurt.find((c) => c.age < 50);
      const b = hurt.find((c) => c.age >= 50 && c.id !== a?.id) || hurt.find((c) => c.id !== a?.id);
      return a && b ? { a: a.id, b: b.id } : null;
    },
    where: 'The clinic',
    people: pair,
    title: 'One dose left',
    text: (s, d) => `One ampoule of the strong stuff, and two people who need it. ${who(s, d.a)} is ${Math.floor(s.citizens[d.a]?.age || 0)}. ${who(s, d.b)} is ${Math.floor(s.citizens[d.b]?.age || 0)}. The clinic would like you to choose.`,
    options: (s, d) => [
      { id: 'a', label: `Give it to ${first(s, d.a)}`, detail: `${first(s, d.b)} gets worse.` },
      { id: 'b', label: `Give it to ${first(s, d.b)}`, detail: `${first(s, d.a)} gets worse.` },
      { id: 'both', label: 'Find more for both', detail: 'Whatever is in the back of the cupboard.', cost: { meds: sized(s, 14) }, tone: 'good' },
    ],
    answer: (s, d, id) => {
      if (id === 'both') return all(touch(s, [d.a, d.b], { health: 35, morale: 8 }), log('good', `${first(s, d.a)} and ${first(s, d.b)} are both out of bed. The cupboard is not what it was.`));
      const [win, lose] = id === 'a' ? [d.a, d.b] : [d.b, d.a];
      return all(touch(s, win, { health: 40 }), touch(s, lose, { health: -18, morale: -15 }), log('plain', `${first(s, win)} got the dose. ${first(s, lose)} said they would have done the same.`));
    },
    lapse: 'a',
  },

  fuel_smell: {
    weight: 7,
    setup: (s, rng) => { const r = pickRoom(s, rng, ['generator_hall']); return r && s.resources.fuel > 40 ? place(r) : null; },
    where: on,
    art: cutaway,
    title: 'Fuel on the floor',
    text: (s, d) => `A seal has gone in the generator hall on level ${d.floor}. There is a rainbow across the whole deck and somebody has already asked who is smoking.`,
    options: (s) => [
      { id: 'mop', label: 'Shut off the tank and mop', detail: `Lose ${sized(s, 15)} fuel. Safe.`, tone: 'good' },
      { id: 'vent', label: 'Blow it out through the vents', detail: 'The hall is clear in an hour. The rest of the silo breathes it.' },
      { id: 'sand', label: 'Throw sand on it', detail: 'Risky. One time in three it finds a spark.', tone: 'bad' },
    ],
    answer: (s, d, id, roll) => {
      if (id === 'mop') return all(res({ fuel: -sized(s, 15) }), log('plain', `Level ${d.floor} has never been so clean.`, d.floor));
      if (id === 'vent') return all(air(s, -12), morale(-2), log('plain', 'The whole silo smelled of diesel for a day and had a headache for two.'));
      if (roll.chance(2 / 3)) return all(log('good', 'Sand, brooms, and no spark. Nobody has told the generator crew how close that was.', d.floor));
      return all(wear(s, d.room, -40), touch(s, s.silo.rooms[d.room]?.staff || [], { health: -25 }), log('bad', `It found a spark. The hall on level ${d.floor} is black to the ceiling.`, d.floor));
    },
    lapse: 'mop',
  },

  past_the_tape: {
    weight: 6,
    setup: (s, rng) => {
      const c = rng.pick(present(s, 6, 15));
      const deepest = s.silo.floors.filter((f) => f.excavated).length;
      return c && deepest >= 4 ? { who: c.id, floor: deepest } : null;
    },
    where: on,
    people: one,
    title: 'Past the tape',
    text: (s, d) => `${who(s, d.who)}, ${Math.floor(s.citizens[d.who]?.age || 0)}, went under the tape on level ${d.floor} on a dare and has not come back. You can hear singing.`,
    options: (s) => [
      { id: 'climb', label: 'Go in after them', detail: 'Quick. Somebody will get cut to pieces on the wreckage.' },
      { id: 'cable', label: 'Run lights and a line in', detail: 'They walk out by themselves.', cost: { fuel: sized(s, 15), parts: 3 }, tone: 'good' },
      { id: 'wait', label: 'Wait for the singing to stop', detail: 'Risky. Even odds of a bad fall. Or of a find.', tone: 'bad' },
    ],
    answer: (s, d, id, roll) => {
      const name = first(s, d.who);
      if (id === 'cable') return all(touch(s, d.who, { morale: 8 }), log('good', `${name} walked out along the lights, very pleased, and was shouted at by eleven people.`, d.floor));
      if (id === 'climb') {
        const c = roll.pick(present(s, 18, 55));
        return all(c ? touch(s, c.id, { health: -24, morale: 6 }) : null, order(1, 'going in after a child'), log('plain', `${c ? who(s, c.id) : 'Somebody'} carried ${name} out and needed stitches.`, d.floor));
      }
      if (roll.chance(0.5)) return all(res({ parts: sized(s, 12) }), log('good', `${name} came back at supper time with a box of ${sized(s, 12)} good parts and no idea what they were.`, d.floor));
      return all(touch(s, d.who, { health: -35 }), morale(-4), log('bad', `${name} was found at the bottom of a shaft with a broken leg, still singing.`, d.floor));
    },
    lapse: 'climb',
  },

  writing_on_the_wall: {
    weight: 8,
    setup: (s) => (s.order.value < 60 ? {} : null),
    where: 'The stair',
    art: 'cutaway_residences',
    title: 'Writing on the stair',
    text: () => 'In red paint, in letters as tall as a child, where everybody has to walk past it: "ASK THEM WHAT THEY EAT."',
    options: (s) => [
      { id: 'paint', label: 'Paint over it', detail: 'Gone by breakfast. Everybody read it anyway.', cost: { scrap: 10 } },
      { id: 'show', label: 'Eat in the canteen for a week', detail: 'Risky. Six in ten it wins them over.' },
      { id: 'leave', label: 'Leave it up', detail: 'Somebody will add to it.', tone: 'bad' },
    ],
    answer: (s, d, id, roll) => {
      if (id === 'paint') return all(order(1, 'a clean wall'), morale(-2), log('plain', 'It was painted over in a colour that does not quite match.'));
      if (id === 'show' && roll.chance(0.6)) return all(order(6, 'eating with everybody'), dissent(s, -1), log('good', 'You had the grey stew seven days running. Somebody painted "FAIR ENOUGH" underneath.'));
      if (id === 'show') return all(order(-3, 'the canteen'), log('alert', 'You sat with your tray and nobody sat with you. It was a long week.'));
      return all(order(-3, 'the writing on the stair'), dissent(s, 1), log('alert', 'By the evening there were four different handwritings.'));
    },
    lapse: 'leave',
  },

  drum_outside: {
    weight: 7,
    setup: (s) => (s.clock.day >= 3 ? { fuel: sized(s, 45) } : null),
    where: 'Up top',
    art: 'cutaway_airlock',
    title: 'A drum by the outer door',
    text: (s, d) => `The wind has rolled a fuel drum to within thirty feet of the hatch. It is full, by the way it moves. About ${d.fuel} fuel.`,
    options: (s) => [
      { id: 'run', label: 'Somebody runs for it', detail: 'Whoever goes takes a dose and a coat of dust.' },
      { id: 'rope', label: 'Hook it with a line', detail: 'Risky. Half the time it rolls away.', cost: { parts: 2 } },
      { id: 'leave', label: 'Leave it', detail: 'There will be other drums.' },
    ],
    answer: (s, d, id, roll) => {
      if (id === 'leave') return all(log('plain', 'The wind took the drum back in the night.'));
      if (id === 'rope') return roll.chance(0.5)
        ? all(res({ fuel: d.fuel }), morale(2), log('good', `Second throw. ${d.fuel} fuel, and somebody has asked for the hook to be framed.`))
        : all(log('plain', 'The hook caught, the drum turned over and the hill did the rest.'));
      const c = roll.pick(present(s, 18, 45));
      return all(res({ fuel: d.fuel }), c ? touch(s, c.id, { radiation: 22, morale: 8 }) : null, log('good', `${c ? who(s, c.id) : 'Somebody'} was outside for ninety seconds. ${d.fuel} fuel, and the dosimeter clicked all the way back.`));
    },
    lapse: 'leave',
  },

  black_filters: {
    weight: 6,
    setup: (s, rng) => { const r = pickRoom(s, rng, ['air_filtration']); return r ? place(r) : null; },
    where: on,
    art: cutaway,
    title: 'The filters are black',
    text: (s, d) => `They came out of the housing on level ${d.floor} like wet soot. They were changed three weeks ago.`,
    options: (s) => [
      { id: 'change', label: 'Change the lot', detail: 'Clean air, better than before.', cost: { filters: sized(s, 5) }, tone: 'good' },
      { id: 'wash', label: 'Wash them and put them back', detail: 'It costs water and it mostly works.', cost: { water: sized(s, 35) } },
      { id: 'bang', label: 'Bang them on the wall', detail: 'Everybody breathes what comes off.', tone: 'bad' },
    ],
    answer: (s, d, id) => {
      if (id === 'change') return all(air(s, 10), log('good', 'The air tastes of nothing at all. People keep remarking on it.', d.floor));
      if (id === 'wash') return all(air(s, -2), log('plain', 'The filters are grey instead of black. It will do.', d.floor));
      return all(air(s, -8), log('alert', 'There is a black patch on the wall and a cough on every floor.', d.floor));
    },
    lapse: 'bang',
  },

  new_people: {
    weight: 7,
    setup: (s) => (s.citizenIds.filter((id) => s.citizens[id]?.origin === 'arrival').length >= 4 ? {} : null),
    where: 'The canteen',
    art: 'cutaway_cafeteria',
    title: 'Two ends of the canteen',
    text: () => 'The people who were here first sit at one end now, and the people who came in sit at the other. Today somebody moved a table to make it clearer.',
    options: (s) => [
      { id: 'supper', label: 'One long table, one big pot', detail: 'It costs a meal and it works.', cost: { food: sized(s, 35) }, tone: 'good' },
      { id: 'mix', label: 'Give everybody a seat number', detail: 'They will hate it together.' },
      { id: 'leave', label: 'Let them sort it out', detail: 'They will not.', tone: 'bad' },
    ],
    answer: (s, d, id) => {
      const newer = s.citizenIds.filter((x) => s.citizens[x]?.origin === 'arrival');
      if (id === 'supper') return all(morale(4), order(3, 'one long table'), log('good', 'It was awkward until somebody dropped a tureen, and then it was not.'));
      if (id === 'mix') return all(order(2, 'seat numbers'), morale(-4), log('plain', 'Everybody has a number and a complaint. The table has gone back.'));
      return all(touch(s, newer, { morale: -6 }), order(-3, 'two ends of the canteen'), log('alert', 'There are two queues now as well.'));
    },
    lapse: 'leave',
  },

  short_count: {
    weight: 6,
    setup: (s, rng) => { const c = rng.pick(present(s, 25, 65)); return c && s.clock.day >= 5 ? { who: c.id, food: sized(s, 40) } : null; },
    where: 'The stores',
    people: one,
    title: 'The count is wrong',
    text: (s, d) => `${who(s, d.who)} keeps the ration book and has been writing it short. Not for themselves, it turns out. For three families with small children.`,
    options: (s, d) => [
      { id: 'back', label: 'Make them give it back', detail: `${d.food} food. You will be the one who asked.` },
      { id: 'legal', label: 'Write it into the rules', detail: 'Children eat first, on paper.', cost: { food: sized(s, 25) }, tone: 'good' },
      { id: 'sack', label: 'Take the book off them', detail: 'Clean books. A long silence.' },
    ],
    answer: (s, d, id) => {
      if (id === 'back') return all(res({ food: d.food }), order(-3, 'taking food from children'), log('alert', `${d.food} food came back in pillowcases. Nobody met your eye.`));
      if (id === 'legal') return all(morale(4), order(2, 'a fair rule'), touch(s, d.who, { morale: 15 }), log('good', `${first(s, d.who)} wrote the rule out in a very neat hand and pinned it up.`));
      return all(order(2, 'clean books'), touch(s, d.who, { morale: -25 }), morale(-2), log('plain', `Somebody else keeps the book now. ${first(s, d.who)} hands it over every morning anyway, out of habit.`));
    },
    lapse: 'sack',
  },

  loan: {
    weight: 5,
    setup: (s, rng) => {
      const silo = rng.pick(Object.values(s.world.silos).filter((x) => x.known && !['collapsed', 'unknown'].includes(x.status) && x.id !== 12 && x.id !== 5));
      return silo && s.clock.day >= 9 ? { silo: silo.id, scrap: sized(s, 60) } : null;
    },
    where: 'Word from outside',
    art: 'cutaway_airlock',
    title: 'A loan, they call it',
    text: (s, d) => `Two runners from ${s.world.silos[d.silo].name} are short of ${d.scrap} scrap for a pump. They will bring back half as much again within two weeks. They have an honest look about them, which is a thing people practise.`,
    options: (s, d) => [
      { id: 'lend', label: 'Lend it', detail: `Risky. Three in four you see ${Math.round(d.scrap * 1.5)} scrap.`, cost: { scrap: d.scrap } },
      { id: 'give', label: 'Give them half, for nothing', detail: `${s.world.silos[d.silo].name} will remember it.`, cost: { scrap: Math.round(d.scrap / 2) }, tone: 'good' },
      { id: 'no', label: 'Say no', detail: 'They thank you for your time.' },
    ],
    answer: (s, d, id, roll) => {
      const name = s.world.silos[d.silo].name;
      const back = Math.round(d.scrap * 1.5);
      if (id === 'lend') {
        return all(rep(s, d.silo, 4), roll.chance(0.75)
          ? later(s, roll.int(9, 14), 'repaid', { deltas: { scrap: back }, text: `${name} sent the loan back, ${back} scrap, with a jar of something pickled.` })
          : later(s, 14, 'bill', { deltas: {}, order: -1, text: `Two weeks. ${name} has not sent the scrap, and says it has never heard of any runners.` }),
        log('plain', `${d.scrap} scrap went out with the runners from ${name}.`));
      }
      if (id === 'give') return all(rep(s, d.silo, 10), order(1, 'a kindness'), log('good', `The runners took half, and one of them came back to shake your hand.`));
      return all(rep(s, d.silo, -2), log('plain', `The runners from ${name} went away with nothing.`));
    },
    lapse: 'no',
  },
};

export const INCIDENT_LIST = Object.entries(INCIDENTS).map(([id, x]) => ({ id, ...x }));
