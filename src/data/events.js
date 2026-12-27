/**
 * events.js — scripted crises, what comes back from them, and the endings.
 *
 * Each crisis comes round once, on or after a fixed day (spec §16): pacing
 * that depends on dice is pacing nobody controls. `requires` holds one back
 * until the silo has the thing it is about, never for good. What varies is how
 * ready the player is, and what they choose.
 *
 * A crisis is a question in sim/decisions.js. `data(s)` fixes the numbers on
 * the day it lands, `options` prices the answers, `answer(s, d, id, roll)`
 * returns the actions, and `lapse` is what happens if nobody answers. The voice
 * is administrative and plain: a log entry by somebody who has to file it.
 */

import { BAL } from '../config/balance.js';
import { isOver } from './callers.js';
import { newcomers, takeIn } from '../sim/newcomers.js';
import { readEnvironment } from '../sim/population.js';
import {
  all, sized, log, res, order, morale, dissent, research, rep, air, later, wear, touch, present, working,
} from './outcomes.js';

const ANVIL = 5;
/** Still there and still its own master: a silo that has fallen or been taken sends no letters. */
const alive = (s, id) => !!s.world.silos[id] && s.world.silos[id].status !== 'collapsed' && s.world.silos[id].contact !== 'satellite';
/** The Anvil opens the channel, unless there is more than a channel already. */
const anvilCalls = (s) => [{
  type: 'SILO_PATCH', siloId: ANVIL,
  patch: { known: true, ...(s.world.silos[ANVIL].contact === 'none' ? { contact: 'radio' } : {}) },
}];
const openFloors = (s) => s.silo.floors.filter((f) => f.excavated).length;
const crewed = (s) => (s.military?.squadIds || []).some((id) => (s.military.squads[id]?.members || []).length > 0);
/** Held back for the right moment, but not for ever. */
const orBy = (day, test) => (s) => s.clock.day >= day || test(s);

export const CRISES = {
  first_blight: {
    id: 'first_blight',
    name: 'Blight in the racks',
    atDay: 6,
    art: 'cutaway_hydroponics',
    text: (s, d) =>
      'Something has got into the beds. The leaves go grey from the stem out, and a rack it reaches is a ' +
      `total loss. Farming reckons ${d.food} food so far.`,
    requires: (s) => working(s, ['hydroponics']).length > 0,
    data: (s) => ({ food: Math.round(s.resources.food * 0.2) }),
    options: (s, d) => [
      { id: 'treat', label: 'Treat the beds', detail: 'Saves the crop. The bays take some wear.', cost: { meds: sized(s, 14), water: sized(s, 60) }, tone: 'good' },
      { id: 'burn', label: 'Burn the sick racks', detail: `Lose ${d.food} food today and it ends there.` },
      { id: 'wait', label: 'See if it dies out', detail: 'Risky. Half the time it does. Half the time it takes most of the stores.', tone: 'bad' },
    ],
    answer: (s, d, id, roll) => {
      const bays = working(s, ['hydroponics']);
      if (id === 'treat') return all(bays.map((b) => wear(s, b.id, -10)), log('good', 'The beds were dosed and flushed. The blight stopped at the third rack.'));
      if (id === 'burn') return all(res({ food: -d.food }), log('alert', `The sick racks were burned. ${d.food} food went with them.`));
      if (roll.chance(0.5)) return all(order(2, 'the blight passing'), log('good', 'The blight died out on its own. Nobody in farming will say they were sure.'));
      const lost = Math.round(s.resources.food * 0.55);
      return all(res({ food: -lost }), bays.map((b) => wear(s, b.id, -25)), order(-5, 'the blight'), log('bad', `The blight went through every rack. ${lost} food is gone.`));
    },
    lapse: 'burn',
  },

  raider_probe: {
    id: 'raider_probe',
    name: 'A torch at the door',
    atDay: 12,
    art: 'cutaway_airlock',
    // Waits a while for a squad, because the first answer is about having one.
    requires: orBy(24, crewed),
    text: () =>
      'Four of them, maybe five, at the outer door with a cutting torch and no hurry. They cannot get through ' +
      'today. They are finding out how long it would take.',
    options: (s) => {
      const n = squadHands(s);
      return [
        { id: 'meet', label: 'Let them try it', detail: n ? `They come in two days. ${n} of your squad are at home to meet them.` : 'They come in two days, and you have no squad to meet them.', tone: n ? 'good' : 'bad' },
        { id: 'pay', label: 'Pass some scrap out', detail: 'They go. They may well be back for more.', cost: { scrap: sized(s, 70) } },
        { id: 'weld', label: 'Weld the outer door', detail: 'They give up by morning. The airlock takes the damage, and everybody knows you hid.' },
      ];
    },
    answer: (s, d, id, roll) => {
      if (id === 'pay') {
        return all(rep(s, ANVIL, 2), roll.chance(0.6) ? later(s, roll.int(12, 18), 'raid', { siloId: ANVIL, strength: 0.35, text: 'The people with the torch are back, and they brought friends. They remember being paid.' }) : null,
          log('plain', 'The scrap went out through the hatch. They counted it and left.'));
      }
      if (id === 'weld') return all(working(s, ['airlock']).map((r) => wear(s, r.id, -30)), order(-3, 'hiding behind a door'), log('plain', 'The outer door was welded shut and cut open again two days later. They had gone.'));
      return all({ type: 'PENDING_RAID', siloId: ANVIL, strength: 0.25 }, order(-3, 'raiders at the door'), log('alert', 'The torch is still going. They will be through in two days, and whoever is standing there is the answer.'));
    },
    lapse: 'weld',
  },

  refugee_wave: {
    id: 'refugee_wave',
    name: 'Eleven at the outer door',
    atDay: 18,
    art: 'cutaway_airlock',
    text: () =>
      'Eleven of them, on foot, carrying children. Their silo stopped making air four days ago and they walked. ' +
      'The dosimeter on the outer door climbs while they wait.',
    options: (s) => {
      const beds = Math.max(0, readEnvironment(s).housingFree);
      return [
        { id: 'all', label: 'Let them all in', detail: `Eleven more to feed, seven of them able to work. You have ${beds} spare beds.`, tone: 'good' },
        { id: 'some', label: 'Take the children and two adults', detail: 'Six come in. The other five watch the door shut.' },
        { id: 'supply', label: 'Give them food and a map', detail: 'They walk on. Nobody will think badly of you.', cost: { food: sized(s, 60), water: sized(s, 60) } },
        { id: 'refuse', label: 'Keep the door shut', detail: 'Everybody on the stair will know. The ones outside may not forget it.', tone: 'bad' },
      ];
    },
    answer: (s, d, id, roll) => {
      const grown = [[20, 45], [22, 50], [30, 58], [18, 30], [25, 40], [40, 62], [19, 35]];
      const young = [[3, 8], [5, 11], [8, 14], [2, 6]];
      const come = (ages) => takeIn(newcomers(s, 'wave', ages, { real: true, radiation: 18, history: 'Walked four days from a silo that stopped making air.' }));
      if (id === 'all') return all(come([...grown, ...young]), order(-3, 'eleven strangers'), log('good', 'All eleven came in. The youngest asked whether the lights stay on.'));
      if (id === 'some') return all(come([...grown.slice(0, 2), ...young]), morale(-3), log('plain', 'Four children and two adults came in. The other five sat down outside and did not move for a day.'));
      if (id === 'supply') return all(order(2, 'doing something'), log('plain', 'They took the food and the map and went east in single file.'));
      return all(order(-5, 'the people outside'), dissent(s, 1), roll.chance(0.5) ? later(s, roll.int(14, 22), 'raid', { siloId: ANVIL, strength: 0.3, text: 'A raiding party is at the airlock. Two of them were in the eleven you left outside.' }) : null,
        log('bad', 'The door stayed shut. By morning there was nobody outside it.'));
    },
    lapse: 'all', // nobody said no, so the door crew said yes
  },

  anvil_ultimatum: {
    id: 'anvil_ultimatum',
    name: 'The Anvil is calling',
    atDay: 30,
    art: 'cutaway_radio_room',
    requires: (s) => alive(s, ANVIL),
    text: () =>
      'Marshal Guro Sayen, on an open channel, unhurried: "Silo Twelve. We have your position, your headcount and ' +
      'a fair estimate of your armoury. I am told you are new. Tell me what sort of neighbour you are."',
    onRaise: anvilCalls,
    options: (s) => [
      { id: 'gift', label: 'Send a gift', detail: 'She likes you better, and expects another.', cost: { scrap: sized(s, 90), food: sized(s, 60) } },
      { id: 'defy', label: 'Tell her to come and look', detail: 'Your people will love it. Risky: she may take you at your word.', tone: 'bad' },
      { id: 'quiet', label: 'Say nothing', detail: 'It costs a little of everybody’s nerve.' },
    ],
    answer: (s, d, id, roll) => {
      const remember = (weight, text) => ({ type: 'SILO_MEMORY', siloId: ANVIL, entry: { day: s.clock.day, kind: 'threatened', weight, text } });
      if (id === 'gift') return all(rep(s, ANVIL, 14), order(-2, 'paying the Anvil'), remember(3, 'Silo 12 sent something without being asked twice.'), log('plain', 'The gift was collected. Sayen sent back one word: "Sensible."'));
      if (id === 'defy') {
        return all(rep(s, ANVIL, -14), order(6, 'standing up to the Anvil'), remember(-6, 'Silo 12 told us to come and look.'),
          roll.chance(0.7) ? later(s, roll.int(5, 9), 'raid', { siloId: ANVIL, strength: 0.4, text: 'The Anvil has come to look. They are at the airlock.' }) : null,
          log('good', 'The answer was read out on every floor before it was sent.'));
      }
      return all(rep(s, ANVIL, -4), order(-4, 'the Anvil on the radio'), remember(-2, 'Silo 12 did not answer.'), log('alert', 'Nobody answered. The channel stayed open for an hour and then closed.'));
    },
    lapse: 'quiet',
  },

  uprising_window: {
    id: 'uprising_window',
    name: 'A meeting on floor two',
    atDay: 42,
    requires: orBy(75, (s) => s.order.value < 55),
    art: 'cutaway_residences',
    text: () =>
      'Deputies walked in on a meeting and it broke up. Nobody will say what it was about. Three separate people ' +
      'have asked this shift who decided that you were the mayor.',
    options: (s) => [
      { id: 'answer', label: 'Go down and answer them', detail: `Risky. About ${Math.round(100 * hearing(s))} in 100 that they listen.` },
      { id: 'feed', label: 'Put on a proper meal', detail: 'Dull, dear and it works.', cost: { food: sized(s, 110) }, tone: 'good' },
      { id: 'arrest', label: 'Lock up the loudest', detail: 'It stops. Everybody is quieter and nobody is happier.', tone: 'bad' },
      { id: 'ignore', label: 'Let them talk', detail: 'They will.' },
    ],
    answer: (s, d, id, roll) => {
      if (id === 'answer') {
        return roll.chance(hearing(s))
          ? all(order(7, 'answering for yourself'), dissent(s, -3), log('good', 'You stood on a table for an hour and took every question. Most of them shook your hand.'))
          : all(order(-7, 'a bad meeting'), dissent(s, 2), log('bad', 'You stood on a table for an hour. Somebody at the back started laughing and it spread.'));
      }
      if (id === 'feed') return all(order(5, 'a proper meal'), morale(4), dissent(s, -1), log('plain', 'Everybody ate twice. The meeting was not mentioned.'));
      if (id === 'arrest') return all(order(4, 'arrests'), morale(-9), dissent(s, -1), log('alert', 'Two people spent three nights in a store cupboard. It is very quiet on the stair.'));
      return all(order(-6, 'organised dissent'), dissent(s, 3), log('alert', 'The meetings carried on, and got bigger, and moved somewhere the deputies do not know.'));
    },
    lapse: 'ignore',
  },

  bearing_failure: {
    id: 'bearing_failure',
    name: 'A noise in the generator',
    atDay: 56,
    art: 'cutaway_generator_hall',
    requires: (s) => working(s, ['generator_hall']).length > 0,
    data: (s) => {
      const r = working(s, ['generator_hall']).sort((a, b) => a.condition - b.condition)[0];
      return { room: r.id, floor: r.floor };
    },
    text: (s, d) =>
      `A bearing on level ${d.floor}, maintenance thinks. It has been getting louder for two shifts. They can keep it ` +
      'turning. They cannot keep it turning and quiet, and they would like it in writing which of those you want.',
    options: (s) => [
      { id: 'stop', label: 'Stop it and fix it', detail: 'A new bearing, and better than it was.', cost: { parts: sized(s, 18) }, tone: 'good' },
      { id: 'grease', label: 'Grease it and carry on', detail: 'Free. The hall loses a lot of its condition.' },
      { id: 'push', label: 'Run it till it goes', detail: 'Risky. Six in ten it settles. If not, it goes off like a bomb.', tone: 'bad' },
    ],
    answer: (s, d, id, roll) => {
      if (id === 'stop') return all(wear(s, d.room, 20), log('good', 'The lights went out for an hour and came back steadier than they have been all year.'));
      if (id === 'grease') return all(wear(s, d.room, -30), log('alert', `The generator on level ${d.floor} is still turning, and you can hear it from the canteen.`, d.floor));
      if (roll.chance(0.6)) return all(order(2, 'the generator'), log('good', 'The noise stopped by itself. Maintenance do not like that either.'));
      const crew = s.silo.rooms[d.room]?.staff || [];
      return all(wear(s, d.room, -80), touch(s, crew, { health: -40 }), order(-5, 'the generator'), log('bad', `The bearing let go. The hall on level ${d.floor} is wrecked and the crew are in bandages.`, d.floor));
    },
    lapse: 'grease',
  },

  sealed_stair: {
    id: 'sealed_stair',
    name: 'The stair does not stop',
    atDay: 84,
    requires: orBy(130, (s) => openFloors(s) >= 8),
    art: 'cutaway_storage_depot',
    text: () =>
      'A survey crew chasing a draught found a bulkhead behind the stair on your lowest floor. It is on no drawing ' +
      'you hold. It is welded from the far side, and the air past the seal is cold and carries no dust at all.',
    options: (s) => [
      { id: 'drill', label: 'Drill a hole and look first', detail: 'Slow and safe. Everybody will want to know.', cost: { parts: sized(s, 10) }, tone: 'good' },
      { id: 'cut', label: 'Cut the weld', detail: 'Risky. Even odds of a store nobody emptied, or bad air.', tone: 'bad' },
      { id: 'brick', label: 'Brick it up', detail: 'Nothing gets in. Nothing is found out.' },
    ],
    answer: (s, d, id, roll) => {
      if (id === 'drill') return all(research(sized(s, 45)), morale(3), log('good', 'Through the hole: another stair, going down, swept clean. The Laboratory has written eleven pages about it.'));
      if (id === 'brick') return all(order(3, 'a wall'), log('plain', 'The bulkhead was bricked over. People touch the wall as they go past.'));
      if (roll.chance(0.5)) {
        const loot = { alloy: sized(s, 40), parts: sized(s, 30), meds: sized(s, 15) };
        return all(res(loot), morale(4), log('good', `Behind it was a store nobody emptied: ${loot.alloy} alloy, ${loot.parts} parts, ${loot.meds} meds, and a chair facing the door.`));
      }
      const two = present(s).slice(0, 40);
      const hit = [roll.pick(two), roll.pick(two)].filter(Boolean).map((c) => c.id);
      return all(air(s, -22), touch(s, hit, { health: -25 }), order(-3, 'the bulkhead'), log('bad', 'The air behind it had been dead for a hundred years. It came out all at once.'));
    },
    lapse: 'brick',
  },

  hollowing: {
    id: 'hollowing',
    name: 'Seventeen has gone quiet',
    atDay: 112,
    requires: (s) => alive(s, 17) && orBy(170, () => (s.world.radioTier || 0) > 0)(s),
    art: 'cutaway_radio_room',
    text: () =>
      'Silo Seventeen has missed nine days of traffic. The operator kept calling on the hour because she knew the ' +
      'man on the other end. This morning the carrier was up and nobody was on it.',
    options: (s) => [
      { id: 'meet', label: 'Send people to meet them', detail: 'Whoever walked out comes in fed. About seven of them.', cost: { food: sized(s, 80), meds: sized(s, 10) }, tone: 'good' },
      { id: 'light', label: 'Leave the door light on', detail: 'Free. Fewer will find it, and they will be ill.' },
      { id: 'strip', label: 'Ask what they left behind', detail: 'Parts and alloy. The operator will not speak to you again.', tone: 'bad' },
    ],
    answer: (s, d, id) => {
      if (id === 'meet') {
        return all(takeIn(newcomers(s, 'seventeen', [[20, 45], [24, 50], [30, 60], [18, 28], [35, 55], [4, 10], [8, 15]], { real: true, history: 'Walked out of Silo Seventeen when the air stopped.' })),
          order(3, 'going to meet them'), log('good', 'Seven people from Seventeen came in behind your crew. The operator’s friend was not one of them.'));
      }
      if (id === 'light') return all(later(s, 3, 'walkers', {}), log('plain', 'The door light is on. It can be seen for about two miles.'));
      return all(res({ parts: sized(s, 45), alloy: sized(s, 30) }), order(-4, 'robbing Seventeen'), morale(-3), log('alert', 'Three trips, all of them quiet. The crew found the canteen tables laid.'));
    },
    lapse: 'light',
  },

  aquifer_drop: {
    id: 'aquifer_drop',
    name: 'The pumps are pulling air',
    atDay: 150,
    requires: orBy(210, (s) => s.citizenIds.length >= 45),
    art: 'cutaway_water_reclaimer',
    data: (s) => ({ water: Math.round((s.resources.water || 0) * 0.35) }),
    text: () =>
      'Intake pressure has been falling for eleven days and nobody flagged it because it fell slowly. The water ' +
      'under the silo is lower than it was.',
    options: (s, d) => [
      { id: 'sink', label: 'Sink a deeper intake', detail: 'Nothing is lost, and the next one is years away.', cost: { scrap: sized(s, 110), parts: sized(s, 15) }, tone: 'good' },
      { id: 'ration', label: 'Ration it', detail: `Lose ${Math.round(d.water / 3)} water and a good deal of patience.` },
      { id: 'run', label: 'Run the pumps anyway', detail: `Lose ${d.water} water. The reclaimers take the rest.`, tone: 'bad' },
    ],
    answer: (s, d, id) => {
      if (id === 'sink') return all(order(3, 'the new intake'), log('good', 'The new intake is forty feet lower and the first water came up brown, then clear.'));
      if (id === 'ration') return all(res({ water: -Math.round(d.water / 3) }), morale(-7), log('plain', 'One bucket a day each until the pressure came back. It came back.'));
      return all(res({ water: -d.water }), working(s, ['water_reclaimer']).map((r) => wear(s, r.id, -20)), order(-4, 'the water'), log('bad', `The pumps ran on air for a night. ${d.water} water is gone.`));
    },
    lapse: 'run',
  },

  tithe_due: {
    id: 'tithe_due',
    name: 'Somebody is counting us',
    atDay: 220,
    art: 'cutaway_radio_room',
    requires: (s) => alive(s, ANVIL),
    text: () =>
      'A letter from the Anvil: tonnages, a delivery window, and a line at the bottom putting a number on your ' +
      'garrison. It is close enough to correct that somebody in here has been counting. Sayen adds, in her own ' +
      'hand: "You have been reasonable so far."',
    onRaise: anvilCalls,
    options: (s) => [
      { id: 'hunt', label: 'Find whoever it is', detail: 'You will get a name. Everybody on the stair gets searched first.' },
      { id: 'lie', label: 'Give them a better number', detail: 'Risky. Drill on the stair, loudly. Two in three she believes it.', cost: { ammo: sized(s, 30) } },
      { id: 'leave', label: 'Let them count', detail: 'She will know what you have, and what you do not.', tone: 'bad' },
    ],
    answer: (s, d, id, roll) => {
      if (id === 'hunt') return all(morale(-5), order(4, 'an informer found'), dissent(s, -2), rep(s, ANVIL, -4), log('plain', 'It was the man who winds the canteen clock. He had been paid in tinned peaches and still had most of them.'));
      if (id === 'leave') return all(rep(s, ANVIL, -5), order(-3, 'somebody counting'), log('alert', 'Nobody was asked and nobody owned up. People have started lowering their voices on the stair.'));
      return roll.chance(2 / 3)
        ? all(rep(s, ANVIL, 10), order(4, 'a loud drill'), log('good', 'Four people marched up and down the stair for a day in different hats. The next letter was a good deal more polite.'))
        : all(rep(s, ANVIL, -6), order(-2, 'the drill'), log('bad', 'The next letter listed the hats.'));
    },
    lapse: 'leave',
  },

  deep_contamination: {
    id: 'deep_contamination',
    name: 'The dosimeter is climbing',
    atDay: 310,
    requires: orBy(360, (s) => openFloors(s) >= 14),
    art: 'cutaway_deep_mine',
    text: () =>
      'Slowly, and only on the deep stair, and only since the digging. The reading is the kind that does not make ' +
      'anybody sick for a long time and then makes everybody sick at once.',
    options: (s) => [
      { id: 'scrub', label: 'Scrub the whole stair', detail: 'It ends here.', cost: { filters: sized(s, 14), water: sized(s, 60) }, tone: 'good' },
      { id: 'masks', label: 'Masks on, below the mids', detail: 'Slow, hot and unpopular. A small dose gets through.', cost: { filters: sized(s, 5) } },
      { id: 'watch', label: 'Keep an eye on it', detail: 'Everybody takes the dose.', tone: 'bad' },
    ],
    answer: (s, d, id) => {
      const everyone = present(s, 0).map((c) => c.id);
      if (id === 'scrub') return all(order(3, 'the readings'), log('good', 'Four days on their knees with brushes. The needle is back where it was.'));
      if (id === 'masks') return all(touch(s, everyone, { radiation: 3, morale: -6 }), log('plain', 'Everybody below the mids is in a mask. Everybody below the mids is complaining.'));
      return all(touch(s, everyone, { radiation: 11 }), air(s, -10), order(-4, 'the readings on the deep stair'), log('rad', 'The needle went on climbing and then it stopped. Everybody has some of it in them now.'));
    },
    lapse: 'watch',
  },

  the_question: {
    id: 'the_question',
    name: 'She said she does not know',
    atDay: 420,
    art: 'cutaway_schoolhouse',
    text: () =>
      'In a lesson, to a room of eleven-year-olds. She was asked what the surface is like, and said that nobody ' +
      'living knows, and that the readings you publish come from a machine nobody has seen. Three parents have ' +
      'complained. Two more have asked whether she is right.',
    options: (s) => [
      { id: 'agree', label: 'Say that she is right', detail: 'People will respect it, and sleep worse.', tone: 'good' },
      { id: 'show', label: 'Put the readings on the wall', detail: 'All of them, every day. The benches get something to argue about.', cost: { chits: sized(s, 50) } },
      { id: 'hush', label: 'Ask her to teach sums', detail: 'It goes quiet, which is not the same as going away.', tone: 'bad' },
    ],
    answer: (s, d, id) => {
      if (id === 'agree') return all(order(-4, 'the question'), morale(7), dissent(s, -2), log('good', 'You said it in the canteen, standing up. Nobody clapped. Nobody left either.'));
      if (id === 'show') return all(research(sized(s, 70)), order(-1, 'the readings'), log('plain', 'There is a sheet on the wall by the stair and there is always somebody in front of it.'));
      return all(order(2, 'a quiet classroom'), morale(-4), dissent(s, 3), log('alert', 'She teaches sums. The children have started asking each other instead.'));
    },
    lapse: 'hush',
  },

  floor_ninety_one: {
    id: 'floor_ninety_one',
    name: 'Something is drawing power',
    atDay: 520,
    art: 'cutaway_reactor',
    requires: orBy(560, (s) => openFloors(s) >= 30),
    text: () =>
      'There is a load on the main riser from floor ninety-one that is not on your grid and never has been. It has ' +
      'its own supply, has had it for a very long time, and does something every nine minutes. The crew would like ' +
      'it noted that they asked.',
    options: (s) => [
      { id: 'listen', label: 'Put a meter on it and listen', detail: 'Whatever it is, the Laboratory gets every pulse.', cost: { parts: sized(s, 20) }, tone: 'good' },
      { id: 'tap', label: 'Run a cable to it', detail: 'Risky. Even odds of free power for months, or a surge.', tone: 'bad' },
      { id: 'leave', label: 'Leave it alone', detail: 'It has not hurt anybody yet.' },
    ],
    answer: (s, d, id, roll) => {
      if (id === 'listen') return all(research(sized(s, 110)), log('good', 'Every nine minutes it writes down a number. It is the dosimeter reading, and it writes it before the dosimeter does.'));
      if (id === 'leave') return all(order(3, 'something worth knowing'), morale(2), log('plain', 'It was left alone. People have started setting their watches by it.'));
      if (roll.chance(0.5)) return all(res({ fuel: sized(s, 120) }), log('good', 'It did not seem to mind. The generators have been idling since, and the fuel is still in the tanks.'));
      return all(working(s, ['generator_hall', 'reactor']).slice(0, 2).map((r) => wear(s, r.id, -35)), order(-3, 'the surge'), log('bad', 'It minded. The surge took the windings out of the halls and every bulb on six floors.'));
    },
    lapse: 'leave',
  },
};

/** How many of us are home and in a squad. */
function squadHands(s) {
  return (s.military?.squadIds || []).filter((id) => !s.military.squads[id]?.deployed)
    .reduce((n, id) => n + (s.military.squads[id].members || []).length, 0);
}

/** The chance a restless room hears you out. */
function hearing(s) {
  return Math.max(0.2, Math.min(0.85, s.order.value / 90));
}

/**
 * Things a choice set going, delivered days afterwards. `(s, data, roll)` returns
 * actions, or null to be asked again tomorrow.
 */
export const LATER = {
  raid: (s, d) => (s.world.pendingRaid ? null : [
    { type: 'PENDING_RAID', siloId: d.siloId, strength: d.strength },
    log('bad', d.text),
  ]),
  walkers: (s) => all(
    takeIn(newcomers(s, 'walkers', [[22, 45], [30, 55], [6, 12]], { real: true, radiation: 34, health: 45, history: 'Followed the door light in from Silo Seventeen.' })),
    log('good', 'Three people from Seventeen followed the light in. They need the clinic more than they need questions.')
  ),
  repaid: (s, d) => [res(d.deltas), order(1, 'a debt paid'), log('good', d.text)],
  bill: (s, d) => [res(d.deltas), order(d.order || 0, 'a debt called in'), log('bad', d.text)],
  // Waits to be asked, in place of that day's incident. See sim/events.js.
  caller: (s, d) => (isOver(s, d.id, d) ? [] : null),
};

export const CRISIS_LIST = Object.values(CRISES).sort((a, b) => a.atDay - b.atDay);

// ------------------------------------------------------------------ flavour --

/**
 * Small, cheap events that give the silo texture between crises. Weighted,
 * rolled once a day, and none of them are decisions — they are things that
 * happened, which the player reads about and adjusts to.
 */
export const FLAVOUR = [
  {
    id: 'birth_of_twins', weight: 4,
    requires: (s) => s.citizenIds.length > 40,
    text: 'Twins on floor three. The clinic is pleased with itself and the residence is not.',
    effects: () => [{ type: 'ORDER_DELTA', amount: 1.5, reason: 'good news' }],
  },
  {
    id: 'ration_argument', weight: 8,
    requires: (s) => s.order.value < 55,
    text: 'A fight in the cafeteria queue. Both of them are in holding and neither will say who started it.',
    effects: () => [{ type: 'ORDER_DELTA', amount: -1.5, reason: 'a fight' }],
  },
  {
    id: 'old_recording', weight: 5,
    requires: (s) => s.research.completed.length > 3,
    text:
      'Somebody found a pre-Collapse recording in the archive stacks. Forty minutes of a ' +
      'man reading weather reports for a place none of the maps have.',
    effects: () => [{ type: 'MORALE_ALL', amount: 1 }],
  },
  {
    id: 'pipe_burst', weight: 7,
    requires: (s) => working(s).some((r) => r.condition < 70),
    text: 'A feed line let go on the mid floors. Maintenance caught it inside a shift.',
    effects: (s) => [{ type: 'RESOURCE_DELTA', deltas: { water: -Math.round(s.resources.water * 0.05) } }],
  },
  {
    id: 'good_harvest', weight: 6,
    requires: (s) => working(s, ['hydroponics']).length > 0,
    text: 'A better yield than the schedule predicted. Nobody can explain it and nobody is asking hard.',
    effects: (s) => [{ type: 'RESOURCE_DELTA', deltas: { food: 60 } }],
  },
  {
    id: 'name_day', weight: 5,
    text:
      'Somebody has painted a name on the stairwell bulkhead on floor two. It is the name ' +
      'of a resident who died last year. Nobody has painted over it.',
    effects: () => [{ type: 'MORALE_ALL', amount: 1 }],
  },
  {
    id: 'suit_found', weight: 3,
    requires: (s) => s.research.completed.includes('env_suit_1'),
    text: 'A sealed env-suit, pre-Collapse pattern, in a locker nobody had opened. The seals held.',
    effects: () => [{ type: 'RESOURCE_DELTA', deltas: { alloy: 14, parts: 12 } }],
  },
  {
    id: 'quiet_shift', weight: 10,
    text: 'A shift with nothing in the log. The first in a while.',
    effects: () => [{ type: 'MORALE_ALL', amount: 0.5 }],
  },
  {
    id: 'radio_ghost', weight: 4,
    requires: (s) => s.world.radioTier > 0,
    text:
      'The operator logged a carrier on a Compact frequency for eleven minutes. No traffic, ' +
      'no callsign. It was not any of the nineteen.',
    effects: () => [],
    kind: 'radio',
  },
  {
    id: 'stairwell_shrine', weight: 4,
    requires: (s) => s.stats.deaths > 12,
    text:
      'Somebody has been leaving things at the bottom of the stairwell. Small things. ' +
      'A comb, a spoon, a child’s shoe. Nobody will say whose.',
    effects: () => [],
  },
];

// ------------------------------------------------------------------ endings --

/**
 * Three endings (spec §16). Each one is checked against state; the first that
 * qualifies fires, and a silo that plays on can still reach the others. They are deliberately hard and
 * deliberately different — the Compact is patient, Dominion is expensive,
 * and Surface is the only one that answers the actual question.
 */
export const ENDINGS = [
  {
    id: 'compact',
    name: 'The Compact',
    check: (s) => {
      const allies = Object.values(s.world.silos).filter((x) =>
        (x.treaties || []).some((t) => t.kind === 'alliance')
      ).length;
      const registry = s.world.silos[BAL.endings.registry];
      return (
        allies >= BAL.endings.compactAlliesRequired &&
        registry &&
        registry.reputation > BAL.endings.registryTrust &&
        s.research.completed.includes('origin_record')
      );
    },
    text:
      'The Custodian transmits for eleven hours without stopping. The Origin Record is not ' +
      'a story; it is an index, and what it indexes is a decision, made by people with ' +
      'names, in a room, about who would be allowed to survive and who would be told they ' +
      'had been chosen. Eight silos hear it at once, because eight silos asked together. ' +
      'The Compact was never a treaty between silos. It was a gag order, and you have just ' +
      'watched twenty of them take it off.',
  },
  {
    id: 'dominion',
    name: 'Dominion',
    check: (s) =>
      s.world.satellites.length >= BAL.endings.dominionSilosRequired &&
      s.research.completed.includes('origin_record'),
    text:
      'You hold more doors than anybody ever has, and every one of them was opened the same ' +
      'way: charges on the outer lock and level after level of people who did not want you. ' +
      'The last pages of the Record come over the radio without your asking. The voice reading ' +
      'them is old, and wants to know, without any particular edge, whether you intend to use ' +
      'it or only to own it. It says the silos were an experiment in who would still be ' +
      'governable after everything else was gone. You are the result they were looking for.',
  },
  {
    id: 'surface',
    name: 'Surface',
    check: (s) =>
      s.research.completed.includes('origin_record') &&
      s.research.completed.includes('env_suit_4') &&
      (s.map.discovered || []).includes('scar'),
    text:
      'The dosimeter at the centre of the Scar reads lower than the one at your airlock. ' +
      'It has read lower for a long time. The air is thin and cold and it will not kill ' +
      'anybody, and the readings your silo has been given for three generations were ' +
      'produced by a machine on floor ninety-one that has one job. The surface has been ' +
      'survivable for at least forty years. Somebody decided you should not know that, ' +
      'and then that somebody died, and the machine kept going.',
  },
];

export default { CRISES, CRISIS_LIST, FLAVOUR, ENDINGS };
