/**
 * questions.js: what people come to you with. One at a time, never two days
 * running, and every one can be ignored.
 *
 *   id
 *   from      earliest day (6 if left out)
 *   when(s)   anything else that has to be true
 *   who       'anybody' | 'worker' | 'child' | 'old' | 'pair' (two who are close) |
 *             'talent:machines' | 'room:hydroponics' | 'newcomer', or a function (s, rng) => person
 *             A pair also fills {b}. Left out: nobody, and `icon` is the picture.
 *   silo      a function (s, rng) => id, when it is about another silo: {silo} in the words, {Silo} where a sentence begins
 *   soon      it is about something that has just happened, and comes before the others
 *   text      at most 35 words. {a} is their first name, {b} the other's, {home} the silo {a} came from.
 *   answers   two, or three when there are three things somebody would really do: {
 *       label   at most 6 words
 *       cost    {scrap: 5}: what it takes, shown on the button. Every amount of
 *               scrap here is for a silo of forty people and grows with it
 *               (sim/questions.js), so the words never name a number of it.
 *       unless  a function (s, open) => why it cannot be done, or ''
 *       effect  see sim/questions.js
 *       say     what happened, one or two sentences, in the past tense
 *       risk    {in10: 3, effect, say}: how often it goes the other way, shown on the button
 *       later   {days: 3, effect, say}: told in the news some mornings later
 *     }
 *
 * `say` stays on that person's page for good. What is said later does not, so a
 * `later` about somebody also has a `note` for their page.
 */
import { reckon, anyRunning } from '../sim/reckon.js';
import { everybody, hurtPeople, isChild } from '../sim/people.js';
import * as rivals from '../sim/rivals.js';
import { couldLeave } from '../sim/guests.js';
import { getRoom } from './rooms.js';
import { SILOS } from './silos.js';

// ------------------------------------------------- what has to be true first ---
const all = (...tests) => (s) => tests.every((t) => t(s));
const once = (id) => (s) => !s.questions.asked[id];
const beds = (n) => (s) => reckon(s).freeBeds >= n;
const has = (type) => (s) => anyRunning(s, type);
const kids = (s) => everybody(s).filter((p) => isChild(p) && p.age > 5 && !p.hurt);
/** On the radio, and willing to talk: a silo that was robbed listens again after a gift. */
const talks = (id) => (s) => rivals.talks(s, id) && !s.silos[id].taken && rivals.listens(s, id);
const onRadio = (more = () => true) => (s, rng) => rng.pick(SILOS.filter((x) => talks(x.id)(s) && more(s, x)))?.id ?? null;
/** Came from another silo, and there is somebody left there to miss. */
const fromElsewhere = (more = () => true) => (s, rng) => rng.pick(grown(s).filter((p) => p.came && !p.legend && !s.silos[p.came].taken && more(s, p)));
const lately = (s, day, days) => !!day && s.clock.day - day <= days;
/** Squads who have just won at another silo that is not ours: {silo, who}, those of them the news of it named who are up and about. Only one goes out at a time, so it is the silo they were sent to last. */
const cameBack = (s) => {
  const news = (s.diary || []).flatMap((d) => d.news).findLast((n) => n.kind === 'home'), x = SILOS.map((y) => s.silos[y.id]).sort((a, b) => b.robbed - a.robbed)[0];
  return news?.tone === 'good' && !s.trips.length && !x.taken && lately(s, x.robbed, 9) ? { silo: x.id, who: news.who.map((id) => s.people[id]).filter((p) => p && !p.hurt && !p.out) } : null;
};

const grown = (s) => everybody(s).filter((p) => !isChild(p) && !p.hurt && !p.out);
const oldest = (s) => grown(s).filter((p) => p.age > 55).sort((a, b) => b.age - a.age)[0];
/** Nobody here would be left behind: no partner, no child, no parent. */
const alone = (s, rng) => rng.pick(grown(s).filter((p) => !p.legend && !Object.values(p.bonds).some((k) => k !== 'friend')));
/** Works somewhere that has no use for what they are good at, so learning something new loses nothing. */
const wasted = (s, rng) => rng.pick(grown(s).filter((p) => !p.legend && p.room != null && p.talent !== 'medicine' && getRoom(s.silo.rooms[p.room]?.type)?.talent !== p.talent));

export const QUESTIONS = [
  // ------------------------------------------------------------- small things ---
  {
    id: 'cake', who: oldest, when: once('cake'),
    text: '{a} is the oldest person here and has never had a birthday cake. Nobody knows the right day. The neighbors say today would do.',
    answers: [
      { label: 'Bake the cake', cost: { scrap: 12 }, effect: { mood: [4, 'Cake for the oldest person here', 3] }, say: '{a} blew out one candle, because nobody dared to count. There was no cake left by supper.' },
      { label: 'Only sing', effect: { mood: [2, 'Singing at somebody’s door', 2] }, say: 'Everybody sang at {a}’s door. {a} shouted that it was far too late, and then asked for another one.' },
    ],
  },
  {
    id: 'wedding', from: 8, who: 'pair:partner', when: once('wedding'),
    text: '{a} and {b} want to be married on the stair, with everybody there and a second helping each. They have been practising the walk.',
    answers: [
      { label: 'Everybody comes, everybody eats', cost: { scrap: 25 }, effect: { mood: [6, 'A wedding, with second helpings', 4] }, say: '{a} and {b} were married halfway down the stair. {b} cried first, and still says it was dust.' },
      { label: 'Keep it small', cost: { scrap: 5 }, effect: { mood: [2, 'A small wedding', 3] }, say: '{a} and {b} were married with two friends and one bun, cut in four. {a} kept the paper it came in.' },
    ],
  },
  {
    id: 'spoon', who: 'pair:friend',
    text: '{a} and {b} are best friends and have not spoken since breakfast, which has never happened before. It began with a borrowed spoon. Each wants you to take their side.',
    answers: [
      { label: 'Make a second spoon', cost: { scrap: 10 }, effect: { mood: [2, 'Two friends made up', 2] }, say: '{a} and {b} each say the new spoon is the worse one. They argue about it every night, at the same table.' },
      {
        label: 'Leave them alone together', effect: { mood: [4, 'Two friends laughing', 3] }, say: 'There was shouting, then nothing, then laughing. {a} and {b} will not say what was funny.',
        risk: { in10: 3, effect: { mood: [-3, 'Two friends not speaking', 3] }, say: 'There was shouting, and then a great deal of nothing. {a} and {b} ate supper at opposite ends of the stair.' },
      },
    ],
  },
  {
    id: 'boot_beans', who: 'anybody',
    text: '{a} has planted beans in old boots, one on every step of the stair. People keep tripping over them. The beans are coming up beautifully.',
    answers: [
      {
        label: 'Let the beans grow', say: 'People learned to step over the beans. {a} gave every boot a name.',
        later: { days: 4, effect: { mood: [5, 'Beans from the stair', 3], note: 'The beans were ready. There was a bowl for everybody.' }, say: '{a}’s beans were ready this morning. There was a bowl for everybody, and nobody has asked for the boots back.' },
        risk: { in10: 3, effect: { mood: [-3, 'Boots all over the stair', 2] }, say: 'Somebody came down in the dark, met six boots, and woke the whole silo. {a} had cleared the stair by breakfast.' },
      },
      { label: 'Move them to the Farm', effect: { mood: [2, 'A clear stair', 3] }, say: '{a} carried the boots to the Farm two at a time. The Farm says they are the best beans it has.' },
    ],
  },
  {
    id: 'stair_song', who: 'anybody', when: has('recycling'),
    text: 'Every night when the lights go down, {a} sings on the stair. Half the silo loves it. The other half would love some sleep. Both halves have come to see you.',
    answers: [
      { label: 'Let {a} sing', effect: { mood: [4, 'Singing on the stair', 3] }, say: '{a} sang until late. Two people came to breakfast with pillows still tied over their ears.' },
      { label: 'Nights are for sleeping', effect: { stores: { scrap: 20 } }, say: 'Everybody slept, and the Scrapyard had its best morning yet. {a} only hums now, and thinks nobody hears.' },
    ],
  },
  {
    id: 'clock', who: (s, rng) => rng.pick(kids(s).filter((p) => p.talent !== 'machines')), when: (s) => kids(s).length > 1,
    text: '{a} took a clock to pieces this morning and put it back together by lunch. It works now. It never worked before. {a} would like another one.',
    answers: [
      { label: 'Find {a} another clock', cost: { scrap: 10 }, effect: { talent: 'machines' }, say: '{a} mended four clocks and is good with machines now. All four tell different times, and {a} can explain why.' },
      { label: 'Send {a} out to play', effect: { mood: [3, 'Children racing everywhere', 3] }, say: '{a} taught the other children to slide down the rail. Nobody on the stair is safe, and nobody minds.' },
    ],
  },
  {
    id: 'rain', who: 'child', when: once('rain'),
    text: '{a} wants to know what rain is. {a} has asked nine people, had nine different answers, and would like to feel it, please, just once.',
    answers: [
      { label: 'Make it rain', cost: { scrap: 15 }, effect: { mood: [5, 'Rain, indoors', 3] }, say: 'Fifteen buckets went down the middle of the stair. {a} stood underneath with both arms out and asked for it again.' },
      { label: 'Ask all nine to draw it', effect: { mood: [2, 'Pictures of rain on the wall', 3] }, say: 'Nine pictures of rain went up outside {a}’s door. In one of them it has teeth.' },
    ],
  },
  {
    id: 'mouse', who: 'child', when: once('mouse'),
    text: '{a} has found a mouse, named it Captain, and taught it to sit up. It eats as much as {a} does. {a} says Captain is a growing boy.',
    answers: [
      {
        label: 'Captain can stay', effect: { mood: [4, 'A mouse called Captain', 4] }, say: 'Captain sleeps in {a}’s left boot. People who never used to stop and talk now stop to ask after him.',
        risk: { in10: 3, effect: { stores: { scrap: -15 } }, say: 'Captain turned out to be somebody’s mother. {a} had eleven mice by morning, and they had eaten a good many wires.' },
      },
      { label: 'Swap Captain for a ball', cost: { scrap: 10 }, effect: { mood: [2, 'A ball that gets everywhere', 3] }, say: '{a} thought about it for an hour and shook your hand. The ball went down every stair there is, and into somebody’s soup.' },
    ],
  },
  {
    id: 'stay_in_bed', who: (s, rng) => rng.pick(hurtPeople(s).filter((p) => !isChild(p))), when: has('clinic'),
    text: '{a} is meant to be in bed. {a} has been caught on the stair twice, carrying other people’s buckets, and says that lying down is the part that hurts.',
    answers: [
      { label: 'Give {a} the strong medicine', cost: { scrap: 4 }, effect: { heal: 'a' }, say: '{a} was up by supper, and carried ten buckets to make a point.' },
      { label: 'Take away {a}’s boots', effect: { mood: [2, 'Visitors around a bed', 3] }, say: '{a} stayed in bed with no boots and had a dozen visitors. One of them brought a bucket, to be kind.' },
    ],
  },
  {
    id: 'giving_away', who: 'old', when: once('giving_away'),
    text: '{a} is giving away everything, one thing a day. {a} is not ill, only tired of dusting. Today it is your turn: a brass bed, or a bag of seeds.',
    answers: [
      { label: 'Take the brass bed', effect: { stores: { scrap: 25 } }, say: 'The brass bed made more scrap than anybody expected. {a} sleeps on the floor and says it is wonderful.' },
      {
        label: 'Take the bag of seeds', say: '{a} gave you a bag of seeds, would not say what they were, and smiled a great deal.',
        later: { days: 5, effect: { mood: [6, 'More pumpkins than anybody can eat', 4], note: 'The seeds came up. They were pumpkins.' }, say: 'The seeds {a} gave you have come up. They are pumpkins, and there is no stopping them.' },
      },
    ],
  },
  {
    id: 'haircut', who: 'anybody',
    text: '{a} has found a pair of scissors and would like to cut hair. {a} has never cut hair. Four people are already sitting down.',
    answers: [
      {
        label: 'Let {a} cut hair', effect: { mood: [4, 'Everybody looks very smart', 3] }, say: 'By supper there was a line down two floors. {a} only knows one haircut, and it suited nearly everybody.',
        risk: { in10: 4, effect: { mood: [-2, 'Four terrible haircuts', 3] }, say: 'All four have asked for hats. {a} says that hair grows, and has put the scissors somewhere safe.' },
      },
      { label: 'The Farm needs the scissors', effect: { mood: [2, 'Very tidy beans', 3] }, say: '{a} trimmed beans all afternoon. They had never looked so tidy, and two of them had a parting.' },
    ],
  },
  {
    id: 'love_letter', who: 'anybody',
    text: '{a} has written a love letter and dropped it somewhere on the stair. Somebody will pick it up by morning. {a} will not say who it is for.',
    answers: [
      { label: 'Stop work and look for it', cost: { scrap: 15 }, effect: { mood: [3, 'Everybody helped with a secret', 3] }, say: 'The letter was found in an hour. Everybody swears they did not read it, and everybody is being very nice to {a}.' },
      {
        label: 'Let somebody find it', effect: { mood: [4, 'A love letter got there', 3] }, say: 'The right person found the letter. {a} has walked into two doors since, smiling.',
        risk: { in10: 4, effect: { mood: [-2, 'Somebody laughed at a love letter', 2] }, say: 'The wrong person found the letter and read it out at supper. {a} finished eating, very calmly, and went to bed.' },
      },
    ],
  },
  {
    id: 'eats_alone', who: 'newcomer',
    text: '{a} is new here and eats alone on the stair every night. {a} says it is fine. It does not look fine.',
    answers: [
      { label: 'Ask {a} to cook for everybody', cost: { scrap: 15 }, effect: { mood: [4, 'A supper nobody could name', 3] }, say: '{a} cooked something from memory. Nobody knew what it was, and nobody left any.' },
      {
        label: 'Give {a} time', say: '{a} sat on the same step again. Somebody had left a cushion on it.',
        later: { days: 3, effect: { mood: [3, 'Supper with everybody', 3], note: 'Did not eat alone. There were seven of them on one step.' }, say: '{a} did not eat alone last night. There were seven of them on one step, and nobody could get past.' },
        risk: { in10: 2, effect: { leave: 'a' }, say: 'In the morning {a}’s bed was made and {a} was gone. There was a note that said thank you.' },
      },
    ],
  },
  {
    id: 'snores', who: 'anybody',
    text: '{a} snores. Everybody who sleeps nearby has signed a letter about it. {a} signed it too, and would like to know what you mean to do.',
    answers: [
      { label: 'Build {a} a thick wall', cost: { scrap: 25 }, effect: { mood: [4, 'Quiet nights', 4] }, say: '{a} sleeps behind the thickest wall in the silo now. If you put a cup to it, it still hums.' },
      {
        label: 'Give out bits of cloth', effect: { mood: [2, 'A good night’s sleep', 3] }, say: 'Everybody slept with cloth in their ears. {a} asked for some too, and says the noise had been terrible.',
        risk: { in10: 3, effect: { stores: { scrap: -10 } }, say: 'Everybody slept with cloth in their ears, so nobody heard {a} shouting that a pan was on fire.' },
      },
    ],
  },

  // ----------------------------------------------------------- work and rooms ---
  {
    id: 'stay_late', from: 16, who: 'room:recycling',
    text: '{a} says the Scrapyard could make a lot more tonight, if people stayed late and nobody minded.',
    answers: [
      {
        label: 'Stay late', effect: { stores: { scrap: 40 } }, say: 'They worked until the lamps went down, and there was a great deal more scrap. {a} fell asleep in the wheelbarrow and was wheeled home.',
        risk: { in10: 3, effect: { stores: { scrap: 40 }, hurt: 'a' }, say: 'There was a great deal more scrap. {a} was tired, and caught a hand in the belt.' },
      },
      { label: 'Go home on time', effect: { mood: [3, 'Early to bed', 2] }, say: 'Everybody was home for supper. {a} won at cards, and then lost at cards.' },
    ],
  },
  {
    id: 'farm_corner', who: 'room:hydroponics',
    text: 'One corner of the Farm grows twice as fast as the rest, and nobody knows why. {a} wants to dig it up and find out.',
    answers: [
      {
        label: 'Dig it up', effect: { stores: { scrap: 30 } }, say: '{a} found a warm pipe under the corner, and a chest of old tools leaning on it. The chest made good scrap, and the pipe is still warm.',
        risk: { in10: 4, say: 'There was only dirt under the corner. It grows as slowly as the rest now, and {a} has said sorry to it.' },
      },
      { label: 'Leave it alone', effect: { mood: [3, 'A lucky corner of the Farm', 3] }, say: 'The corner got a little fence of its own. {a} says good morning to it.' },
    ],
  },
  {
    id: 'drip', who: 'room:water_reclaimer',
    text: 'A pipe in the Water Plant drips into {a}’s bucket all day. It would take scrap to mend. {a} has got used to the tune, and says so.',
    answers: [
      {
        label: 'Mend the pipe', cost: { scrap: 20 }, say: '{a} mended the pipe in an hour, and then sat for a while and listened to nothing.',
        later: { days: 3, effect: { stores: { scrap: 40 }, note: 'Misses the drip, and taps the tune out on the rail.' }, say: 'With the pipe mended, {a} could take the old pump apart, and it made a cartload of scrap. {a} misses the tune, and taps it out on the rail.' },
      },
      { label: 'Get a bigger bucket', effect: { mood: [2, 'A tune in the Water Plant', 3] }, say: '{a} has three buckets now, all different sizes. On a good day it is nearly a song.' },
    ],
  },
  {
    id: 'yellow', who: 'room:generator_hall', when: once('yellow'),
    text: '{a} wants to paint the Generator yellow. It will not run any better. {a} says people take care of a thing that somebody has painted.',
    answers: [
      { label: 'Paint it yellow', cost: { scrap: 15 }, effect: { mood: [4, 'A yellow Generator', 4] }, say: 'The Generator is very yellow. {a} also got some on the floor, the ceiling and two other people.' },
      { label: 'Melt the paint cans down', effect: { stores: { scrap: 15 } }, say: '{a} handed over the paint cans. One was already open, and there is a small yellow patch around the back.' },
    ],
  },
  {
    id: 'peaches', who: 'worker', when: all(once('peaches'), has('recycling')),
    text: '{a} has found a cupboard that nobody knew about. There are thirty tins in it, and {a} has counted them twice. The labels all say PEACHES.',
    answers: [
      { label: 'Open them tonight', effect: { mood: [5, 'Peaches', 3] }, say: 'Nobody here had ever eaten a peach. {a} washed out one of the tins and keeps pencils in it.' },
      { label: 'Trade them for scrap', effect: { stores: { scrap: 30 } }, say: 'The peaches went out through the Gate, and a cart of scrap came back. {a} kept one tin, and goes and looks at it sometimes.' },
    ],
  },
  {
    id: 'piano', from: 8, who: 'room:recycling', when: once('piano'),
    text: '{a} has found a piano in the scrap heap. It has most of its keys. Melted down, it is worth a good deal. {a} has already played you something.',
    answers: [
      { label: 'Keep the piano', effect: { mood: [6, 'A piano that nearly works', 4] }, say: 'It takes six people to move the piano, and they have moved it four times. {a} knows three songs, and one of them is good.' },
      { label: 'Melt it down', effect: { stores: { scrap: 40 } }, say: 'The piano made a lot of scrap and one last long note. {a} kept one white key, and carries it everywhere.' },
    ],
  },
  {
    id: 'night_school', from: 12, who: wasted, when: has('clinic'),
    text: '{a} wants to learn medicine at night, after work, from an old book with the last chapter missing. It takes practice, and practice uses up bandages.',
    answers: [
      { label: 'Lend {a} the Clinic', cost: { scrap: 4 }, effect: { talent: 'medicine' }, say: '{a} can stitch a cut and set a bone, and is good at medicine now. Nobody knows what was in the last chapter.' },
      { label: 'Sleep is worth more', effect: { stores: { scrap: 20 } }, say: '{a} slept well and did the work of two people. The book is still under the pillow.' },
    ],
  },
  {
    id: 'not_soup', from: 18, who: 'room:cafeteria',
    text: '{a} has made soup every day since the Canteen opened, and would like, just once, to make something else. It needs a great deal of flour.',
    answers: [
      { label: 'Let {a} loose', cost: { scrap: 25 }, effect: { mood: [5, 'Something that was not soup', 3] }, say: 'It had layers. {a} stood at the Canteen door and watched everybody take the first bite.' },
      { label: 'People like soup', effect: { mood: [1, 'Very good soup', 2] }, say: '{a} made soup. It was very good soup, and it was put down quite hard.' },
    ],
  },

  // ------------------------------------------------------------ a real risk ---
  {
    id: 'knocking', from: 16, who: 'anybody', when: beds(3),
    text: 'Something behind the wall knocks three times, and stops, and knocks again. {a} says it is only a pipe. {a} also says that pipes do not usually wait for an answer.',
    answers: [
      {
        label: 'Cut a hole in the wall', cost: { scrap: 15 }, effect: { join: 1, how: 'Came out of a wall, after a wrong turn.' }, say: 'Somebody was in there, two days into a wrong turn on the way to our Gate. {a} gave them soup and drew them a map.',
        risk: { in10: 4, effect: { stores: { scrap: -20 } }, say: 'It was only a pipe. It is two pipes now, and {a} is very wet.' },
      },
      { label: 'Knock back', effect: { mood: [2, 'A friendly knock in the wall', 3] }, say: 'You knocked three times, and it knocked four. {a} has moved to a bed by the stair.' },
    ],
  },
  {
    id: 'light_outside', from: 17, who: 'anybody', when: beds(3),
    text: '{a} has seen a light in the ruins three nights running, always at the same time. {a} wants to walk out alone, look, and be back by supper.',
    answers: [
      {
        label: 'Let {a} go', effect: { join: 1, how: 'Was found in the ruins, lighting a lamp every night.' }, say: '{a} was back by supper, with the lamp, and with the person who had been lighting it.',
        risk: { in10: 3, effect: { hurt: 'a' }, say: '{a} came back late, on one good foot. The light was a broken window with the moon in it.' },
      },
      {
        label: 'Hang a lamp at the Gate', cost: { scrap: 10 }, say: '{a} hung a lamp at the Gate, facing the ruins, and sat under it until bedtime.',
        later: { days: 3, effect: { mood: [4, 'A light that answered', 3], note: 'The light in the ruins blinked twice. Blinked back.' }, say: 'Last night the light in the ruins blinked twice. {a} blinked ours twice back.' },
      },
    ],
  },
  {
    id: 'the_sea', from: 18, who: alone, when: once('the_sea'),
    text: '{a} wants to walk to the sea. Nobody knows how far it is, or if it is still there. {a} has packed a bag, and has come to ask you properly.',
    answers: [
      { label: 'Let {a} go, with food', cost: { scrap: 10 }, effect: { leave: 'a', mood: [6, 'Somebody set off for the sea', 4] }, say: '{a} set off at first light and turned round to wave twice. Everybody had put something in the bag.' },
      {
        label: 'Ask {a} to stay', effect: { mood: [2, 'The sea, painted on a wall', 4] }, say: '{a} unpacked, and painted the sea on the stair wall instead. People have started to walk past it slowly.',
        risk: { in10: 4, effect: { leave: 'a', mood: [-4, 'Somebody left without a goodbye', 3] }, say: '{a} was gone by morning. The bed was made, and there was a drawing of the sea on the pillow.' },
      },
    ],
  },
  {
    id: 'lever', from: 14, who: 'anybody', when: once('lever'),
    text: '{a} has found a lever under a lot of old paint. There is no label. {a} has cleaned it, and is standing there with one hand on it.',
    answers: [
      {
        label: 'Pull it', effect: { stores: { scrap: 45 } }, say: 'Something deep down woke up, and a hatch came open with a cartload of pipe behind it. {a} has tied a ribbon on the lever.',
        risk: { in10: 4, effect: { stores: { scrap: -25 } }, say: 'Something deep down fell off, and it took a day and a lot of scrap to mend. {a} has painted over the lever again, twice.' },
      },
      { label: 'Take it off the wall', effect: { stores: { scrap: 15 } }, say: 'The lever made good scrap. {a} says that the hole it left is humming.' },
    ],
  },
  {
    id: 'rattling_box', from: 14, icon: 'crate', when: has('clinic'),
    text: 'Somebody with a cart is at the Gate. They have one box, nailed shut. They swear it is medicine, and want a good price for it. It rattles.',
    answers: [
      {
        label: 'Buy the box', cost: { scrap: 30 }, effect: { mood: [6, 'Good medicine for everybody', 4] }, say: 'It was medicine, and good medicine. It was packed in buttons, which explained the rattle.',
        risk: { in10: 4, effect: { mood: [2, 'A box of buttons', 3] }, say: 'It was four hundred buttons, all different. The children say it was the best day of the year.' },
      },
      {
        label: 'Give them supper instead', cost: { scrap: 5 }, say: 'They ate two bowls and fell asleep in the chair. By morning they had swept the whole Gate, and gone.',
        later: { days: 4, effect: { stores: { scrap: 25 } }, say: 'The cart came past again in the night. There was a crate of scrap at the Gate this morning, with SOUP written on it.' },
      },
    ],
  },
  {
    id: 'long_drop', from: 17, who: 'anybody', when: once('long_drop'),
    text: '{a} has found a gap in the wall, a long drop, and crates at the bottom. Only somebody thin could get down there. {a} is already tying the rope.',
    answers: [
      {
        label: 'Let {a} go down', effect: { stores: { scrap: 60 } }, say: '{a} sent up five crates of scrap and came up last, wearing a hat. The hat is not for sale.',
        risk: { in10: 3, effect: { hurt: 'a' }, say: 'The rope held, but the knot did not. {a} landed badly, and says there were at least six crates.' },
      },
      { label: 'Fish for them with a hook', effect: { stores: { scrap: 25 } }, say: 'It took all day, with half the silo holding the rope. {a} caught two crates and a boot.' },
    ],
  },

  // ------------------------------------------------- the answer comes back later ---
  {
    id: 'extra_supper', who: 'anybody', when: beds(3),
    text: '{a} asks for one extra supper every night, and will not say who it is for.',
    answers: [
      {
        label: 'Let {a} have it', cost: { scrap: 6 }, say: '{a} said thank you and was gone before you could ask again.',
        later: { days: 3, effect: { join: 1, how: 'Was hidden here for a while, on one extra supper a night.', note: 'Had been hiding somebody. They came out and asked for work.' }, say: '{a} has been hiding somebody. They came out this morning, said sorry, and asked for work.' },
      },
      {
        label: 'Follow {a} tonight', effect: { join: 1, how: 'Was found asleep in a cupboard, holding a spoon.' }, say: '{a} led you to a cupboard with somebody asleep in it, holding a spoon. They start work tomorrow.',
        risk: { in10: 4, effect: { mood: [-3, 'You were seen following somebody', 3] }, say: '{a} walked around the silo for two hours, ate the supper on the stair, and said good night to you by name.' },
      },
    ],
  },
  {
    id: 'balloon', from: 12, who: 'anybody', when: all(once('balloon'), beds(4)),
    text: '{a} has sewn a balloon out of old shirts and wants to send a letter off in it. It would say who we are, and that we are well.',
    answers: [
      {
        label: 'Say where we are, too', cost: { scrap: 15 }, say: '{a}’s balloon went up past the top of the ruins, and got smaller for a long time.',
        later: { days: 5, effect: { join: 2, how: 'Followed a letter that came down on a balloon.', note: 'Two people walked in, carrying the letter from the balloon.' }, say: 'Two people walked in this morning with {a}’s letter. They had folded it very small, and carried it for days.' },
      },
      {
        label: 'Do not say where we are', say: '{a} crossed out the address and let the balloon go. It went up and up, and then there was only sky.',
        later: { days: 5, effect: { mood: [4, 'A letter came back', 4], note: 'A balloon came back. It said that they were well too.' }, say: 'A balloon came down by the Gate this morning, with a letter for {a}. They are well too, and do not say where.' },
      },
    ],
  },
  {
    id: 'reading_class', from: 8, who: 'anybody', when: all(once('reading_class'), has('recycling'), (s) => !has('schoolhouse')(s) && kids(s).length > 1),
    text: '{a} wants to teach the children to read, every morning, in the quiet end of the Scrapyard. They would need a lamp and a lot of old paper.',
    answers: [
      {
        label: 'Give {a} the lamp', cost: { scrap: 20 }, say: '{a} got the lamp, the paper, and a row of children sitting on crates. The first word they wanted to spell was BOTTOM.',
        later: { days: 4, effect: { mood: [5, 'A letter from the children', 4], note: 'The class wrote its first letter. It was about the stairs.' }, say: '{a}’s class has written you a letter. It says thank you, and that the stairs are too big.' },
      },
      { label: 'The children can pick beans', effect: { mood: [2, 'Children in the bean rows', 3] }, say: 'The children picked beans all morning and ate half of them. {a} taught them to count the rest.' },
    ],
  },
  {
    id: 'wheels', from: 9, who: 'talent:machines', when: once('wheels'),
    text: '{a} wants three days off to build something. {a} will not say what it is, only that it has wheels, and that you will like it.',
    answers: [
      {
        label: 'Give {a} three days', cost: { scrap: 20 }, say: 'There was hammering all afternoon. Somebody saw {a} carry in four wheels, and then a fifth.',
        later: { days: 3, effect: { stores: { scrap: 60 }, note: 'Built a cart. It does not have brakes yet.' }, say: '{a} has built a cart that carries more scrap than ten people can. It does not have brakes yet.' },
      },
      { label: 'Ask {a} to mend chairs', effect: { mood: [3, 'No more wobbly chairs', 3] }, say: '{a} mended nineteen chairs in a day. One of them, if you look underneath, has wheels.' },
    ],
  },
  {
    id: 'borrow', from: 9, who: 'anybody', when: once('borrow'),
    text: '{a} would like to borrow some scrap, and will pay back more. {a} will not say what it is for, and has a very honest face.',
    answers: [
      {
        label: 'Lend {a} the scrap', cost: { scrap: 30 }, say: '{a} wrote it down, signed it twice, and asked if you had a bigger bag.',
        later: { days: 4, effect: { stores: { scrap: 45 }, note: 'Paid it all back, and more. It was a bet about pies.' }, say: '{a} has paid you back, and a good bit more. It was a bet about pies, and {a} won.' },
      },
      { label: 'Give {a} a little, to keep', cost: { scrap: 10 }, effect: { mood: [3, 'You gave somebody a present', 3] }, say: '{a} looked at you for a while and said that this was not how borrowing works. There was pie at your door by supper.' },
    ],
  },
  {
    id: 'sore_feet', from: 13, icon: 'people', when: all(has('clinic'), beds(5)),
    text: 'Four people are at the Gate with very sore feet. They have a sister two days away. They ask for two nights and a wash, and then they will walk on.',
    answers: [
      {
        label: 'Two nights, and a bath', cost: { scrap: 14 }, say: 'They slept for twelve hours. The bath water had to be carried out by two people, who would not talk about it.',
        later: { days: 3, effect: { stores: { scrap: 10 } }, say: 'The four with sore feet have gone on to their sister. They left the blankets folded, and a bag of good screws on top.' },
      },
      {
        label: 'Ask them to stay for good', cost: { scrap: 10 }, effect: { join: 4, how: 'Came in with sore feet, and stayed.' }, say: 'They talked about it all night. In the morning they asked which beds were theirs, and if the sister could write.',
        risk: { in10: 4, say: 'They thanked you, and looked at the stair for a long time. Then they put their boots on and went to find the sister.' },
      },
    ],
  },

  // -------------------------------------------------------------- other silos ---
  {
    id: 'selby_door', who: 'talent:machines', when: talks(6),
    text: 'Selby has left its front door open again. Anne Fole says it is friendly. {a} says it is asking to be robbed, and would like to fit a lock.',
    answers: [
      { label: 'Send {a} with a lock', cost: { scrap: 25 }, effect: { liking: [6, 12] }, say: '{a} fitted the lock and came home from Selby with six pies. Selby has left the key in it.' },
      { label: 'Help yourself to some scrap', effect: { stores: { scrap: 40 }, liking: [6, -10], mood: [-2, 'You took scrap from Selby', 2] }, say: '{a} carried four sacks out through the open door. Somebody in Selby held it for them.' },
    ],
  },
  {
    id: 'hollis_mayors', icon: 'radio', when: talks(17),
    text: 'Hollis has two mayors. Each has written to ask you to sign a paper saying that the other one is not real. Both letters are very polite.',
    answers: [
      {
        label: 'Sign both papers', effect: { liking: [17, 12] }, say: 'Both mayors of Hollis have your paper in a frame. Each of them thinks it is the only one.',
        risk: { in10: 4, effect: { liking: [17, -10] }, say: 'The two mayors of Hollis compared papers. It is the first thing they have done together in years.' },
      },
      { label: 'Send each a basket instead', cost: { scrap: 20 }, effect: { liking: [17, 8] }, say: 'You sent the same basket to each. They have stopped arguing about who is real, and argue about who got more bread.' },
    ],
  },
  {
    id: 'brackwater_pump', who: 'room:radio_room', when: talks(4),
    text: 'Tomas Rhee of Brackwater has talked on the radio for an hour about nothing. {a} thinks it is really about borrowing a pump.',
    answers: [
      {
        label: 'Send a pump, say nothing', cost: { scrap: 40 }, effect: { liking: [4, 15] }, say: 'The pump went off on a cart. The radio was quiet for a long time, and then it said good night to {a}.',
        later: { days: 4, effect: { stores: { scrap: 50 }, note: 'Brackwater sent scrap. It said this was not a thank you.' }, say: 'Six barrels of scrap came from Brackwater. The note to {a} says that they are not a thank you.' },
      },
      {
        label: 'Wait to be asked', say: '{a} talked about our stairs for an hour, to be good company.',
        later: { days: 3, effect: { liking: [4, 6], note: 'Tomas Rhee asked for the pump. It took eleven minutes.' }, say: 'Tomas Rhee has asked for a pump, which took eleven minutes. {a} said yes after two of them.' },
      },
    ],
  },
  {
    id: 'quill_dreams', who: 'anybody', when: talks(18),
    text: 'Quill will pay for a week of {a}’s dreams, written down every morning. They will not say why. {a} does not mind, but is asking you.',
    answers: [
      { label: 'Sell the dreams', effect: { stores: { scrap: 30 }, liking: [18, 4] }, say: 'Quill sent a crate of scrap, and one question: who is it on the ladder? {a} has not dreamed about the ladder since.' },
      { label: 'Dreams are not for sale', effect: { mood: [4, 'Some things are not for sale', 3] }, say: '{a} reads the dreams out at breakfast instead. The one about the goat is very good.' },
    ],
  },
  {
    id: 'ferrous_squeak', icon: 'radio', when: talks(19),
    text: 'Foreman Karst of Ferrous can hear our stair squeak over the radio. Karst will send somebody to mend it, for a price, and cannot think about anything else.',
    answers: [
      { label: 'Pay the price', cost: { scrap: 30 }, effect: { liking: [19, 12], mood: [3, 'The stair does not squeak', 4] }, say: 'Somebody came from Ferrous with an oil can. It took them four minutes, and they stayed for supper.' },
      { label: 'Say that we like it', effect: { liking: [19, -6], mood: [2, 'A stair with its own tune', 3] }, say: 'There was a long silence. Since then Karst has asked twice, quite lightly, if it is still doing it.' },
    ],
  },
  {
    id: 'ninefold_wave', who: 'anybody', when: talks(11),
    text: 'Nine days ago {a} saw somebody from Ninefold in the ruins, and waved. Today the Council of Nine has written. It has decided to wave back.',
    answers: [
      { label: 'Invite all nine to supper', cost: { scrap: 35 }, effect: { liking: [11, 15], mood: [3, 'Nine guests at supper', 3] }, say: 'The nine of them took an hour to agree where to sit. {a} was put in the middle, and was asked nine questions.' },
      {
        label: 'Wave again', effect: { liking: [11, 3] }, say: '{a} went out to the same spot and waved at nobody, very politely.',
        later: { days: 9, effect: { stores: { scrap: 20 }, liking: [11, 4], note: 'Ninefold waved back again. It took nine days.' }, say: 'The Council of Nine has met, and waves back to {a}. It has sent a barrel of scrap, in case waving is hard on the arms.' },
      },
    ],
  },

  // ---------------------------------------------- squads, and who came with them ---
  {
    id: 'banner', soon: true, who: (s, rng) => rng.pick(cameBack(s)?.who || []), silo: (s) => cameBack(s)?.silo ?? null,
    text: '{a} came home from {silo} with their banner under one arm. It is very large. {a} says nobody told them not to.',
    answers: [
      { label: 'Hang it over the stair', effect: { mood: [5, 'Their banner over our stair', 4] }, say: 'It hangs over the stair now, and people take the long way to walk under it. {a} straightens it every morning.' },
      { label: 'Send it back, washed', effect: { liking: ['silo', 25] }, say: '{a} walked it back to {silo}, folded. They looked at it for a long time, and then they gave {a} soup.' },
      { label: 'Cut it into blankets', effect: { stores: { scrap: 30 }, liking: ['silo', -10] }, say: 'It made nine blankets, and the pole made scrap. {a} has the one corner that was left.' },
    ],
  },
  {
    id: 'child_letter', soon: true, icon: 'talk', silo: (s) => SILOS.find((x) => s.silos[x.id].stance === 'enemy' && lately(s, s.silos[x.id].robbed, 10) && s.silos[x.id].wins && s.won[x.treasure])?.id ?? null,
    text: 'There is a letter from {silo}, in very large writing. A child there wants to know if we have finished with what our squad took, and if they could have it back then.',
    answers: [
      { label: 'Write back, with a present', cost: { scrap: 30 }, effect: { liking: ['silo', 30] }, say: 'Eleven people helped with the letter. The box had a ball in it, and pencils, and a good many other things nobody will talk about.' },
      { label: 'Say that we still need it', effect: { liking: ['silo', 5] }, say: 'It was a short letter, and it took all evening. {Silo} has not answered, but somebody there has stopped shouting on the stair.' },
    ],
  },
  {
    id: 'cousin', soon: true, who: fromElsewhere((s, p) => s.silos[p.came].met && couldLeave(s, p.came) > 0 && s.clock.day - p.joined > 1), when: all((s) => !s.flags.cousin || !s.people[s.flags.cousin.of] || s.silos[s.flags.cousin.silo].taken, beds(1)), // one cousin at a time
    text: '{a} has a cousin in {home} who would come at once, if anybody asked. {a} has been keeping half of every supper for them, just in case.',
    answers: [
      { label: 'Ask for them by radio', cost: { scrap: 20 }, unless: (s, open) => { const id = s.people[open.a]?.came; return !id || talks(id)(s) ? '' : rivals.talks(s, id) ? 'They are too angry to listen. A gift would help.' : 'No Radio Room can reach them.'; }, effect: { cousin: 'radio' }, say: 'It took all evening to find the right cousin. They are packing, and want to know if there are really lamps.' },
      { label: 'Fetch them with the squad', effect: { cousin: 'raid' }, say: '{a} has given the squad a drawing of the cousin, with arrows. The next time somebody of ours goes to {home}, they will look.' },
      { label: 'Not now', say: '{a} nodded, and ate both halves.' },
    ],
  },
  {
    id: 'left_behind', soon: true, who: fromElsewhere((s, p) => s.clock.day - p.joined < 12 && !Object.values(p.bonds).includes('child')),
    text: '{a} left something under a floor board in {home}, and cannot sleep for thinking of it. {a} could be there and back in two days, alone, and very quietly.',
    answers: [
      {
        label: 'Let {a} go and get it', say: '{a} left before the lamps came on, in somebody else’s soft shoes.',
        later: { days: 2, effect: { stores: { scrap: 60 }, note: 'Went back for a tin box, and brought half of it to share.' }, say: '{a} is back with a tin box. Half of what was in it is for all of us. The other half is a photograph.' },
        risk: { in10: 2, effect: { leave: 'a' }, say: '{a} went, and has written to say that the bed there was still made. There was a little drawing of our stair at the bottom.' },
      },
      { label: 'Give {a} a floor board here', cost: { scrap: 10 }, effect: { mood: [3, 'A place to keep things', 3] }, say: '{a} has a loose board of their own now, and has already put something under it. Three neighbors have asked for one too.' },
    ],
  },
  {
    id: 'own_corner', who: fromElsewhere((s, p) => grown(s).filter((x) => x.came === p.came).length > 5), when: once('own_corner'),
    text: '{a} and the others from {home} eat together, sing songs nobody here knows, and have hung up a lamp of their own. It is a good lamp. Some people mind it.',
    answers: [
      {
        label: 'Let them have their corner', effect: { mood: [5, 'New songs on the stair', 3] }, say: 'By the end of the week there were more of us in the corner than of them. {a} is teaching everybody the second verse.',
        risk: { in10: 3, effect: { mood: [-3, 'Two ends of one table', 3] }, say: 'Somebody took the lamp down in the night, and nobody will say who. {a} hung it up again, a little higher.' },
      },
      { label: 'One long table for all', cost: { scrap: 20 }, effect: { mood: [4, 'One very long table', 4] }, say: 'The table had to be built in three parts, and nobody can find the end of it. {a} sits in the middle, under the lamp.' },
    ],
  },
  {
    id: 'night_watch', soon: true, who: 'room:barracks', when: (s) => s.raids.count > 0 && s.moods.some((m) => m.text === 'Raiders got in'),
    text: '{a} has stood at the Gate every night since raiders got in, and will not come down. {a} says that somebody has to, and that it may as well be somebody who is awake.',
    answers: [
      { label: 'Stand there too', effect: { mood: [5, 'You stood at the Gate yourself', 3] }, say: 'You talked about soup until it got light. By then there were nine of you, and somebody had brought chairs.' },
      { label: 'Let {a} teach the others', effect: { star: 'a' }, unless: (s, open) => (s.people[open.a]?.stars < 5 ? '' : 'They know everything there is to know.'), say: '{a} showed the whole squad where they had stood, and where they should have. {a} slept until noon after that.' },
    ],
  },

  // ----------------------------------------------------------- the new places ---
  {
    id: 'four_dogs', soon: true, who: 'anybody', when: (s) => !!s.won.dogs,
    text: 'The four dogs sleep wherever they like. Last night that was on {a}, all four of them. {a} has come to ask whose dogs they are, and has brought them along.',
    answers: [
      { label: 'They are everybody’s', effect: { mood: [4, 'Dogs in and out of every door', 4] }, say: 'There is a list on the stair now of whose turn it is. The dogs have not read it, and went home with {a} again.' },
      { label: 'They guard the scrap at night', effect: { stores: { scrap: 40 } }, say: 'Nobody has been near the scrap since, and a good deal of it has turned up again. The dogs are asleep on top of it, with {a}.' },
    ],
  },
  {
    id: 'tin_badge', soon: true, who: 'child', when: has('sheriff'),
    text: '{a} has made a badge out of a tin lid and would like to be a deputy. {a} has already written down four people for running on the stair.',
    answers: [
      {
        label: 'Make {a} a deputy', effect: { mood: [5, 'The smallest deputy there is', 4] }, say: '{a} stood very straight for the whole of it. People have started to walk on the stair, and to salute.',
        risk: { in10: 3, effect: { mood: [-2, 'Everybody has been written down', 3] }, say: '{a} has filled two books by now. You are on the first page, twice.' },
      },
      { label: 'Read the list', effect: { stores: { scrap: 30 } }, say: 'One of the four was running because of what was in the sack. The Sheriff has the sack, and {a} has a biscuit.' },
    ],
  },
  {
    id: 'jumping', soon: true, who: 'anybody', when: has('pool'),
    text: '{a} jumps into the Pool from the top rail every evening, and shouts first. Some people come to watch. Some people only came to swim.',
    answers: [
      {
        label: 'An hour for jumping', effect: { mood: [6, 'The jumping hour', 3] }, say: 'The first hour had thirty people in it, and most of the water was on the floor after. {a} was given a towel to keep.',
        risk: { in10: 3, effect: { hurt: 'a', mood: [2, 'The jumping hour', 2] }, say: '{a} went first, and landed on somebody’s rubber boat. The boat is fine.' },
      },
      { label: 'Swimming lessons instead', cost: { scrap: 20 }, effect: { mood: [4, 'Everybody can swim', 5] }, say: '{a} teaches them, standing in the water with both arms out. The oldest one in the class had never been in water above the knee.' },
    ],
  },
  {
    id: 'first_apples', soon: true, who: 'room:orchard', silo: onRadio((s, x) => x.treasure !== 'orchard'), when: has('orchard'), // not the silo the trees came from
    text: 'The first apples are ripe. There is one crate of them, and {a} has counted: one each, or a crate for {silo}, who have told us on the radio that they have never seen one.',
    answers: [
      { label: 'One each', effect: { mood: [6, 'The first apples', 3] }, say: 'Nobody spoke for a whole minute. {a} went round afterwards and asked for the seeds back.' },
      { label: 'Send the crate to {silo}', effect: { liking: ['silo', 25] }, say: '{Silo} kept one of the apples in a glass box. The rest were gone before {a} had put the crate down.' },
      { label: 'Plant all of them', say: '{a} dug a hundred little holes, and will not let anybody walk there.', later: { days: 6, effect: { stores: { scrap: 50 }, mood: [3, 'Little apple trees for everybody', 3], note: 'Planted the first apples, and traded half of the little trees.' }, say: '{a}’s little trees have come up. There is one for every door that wants one, and the others went for a cart of scrap.' } },
    ],
  },
  {
    id: 'wrong_train', soon: true, icon: 'talk', silo: (s) => (s.line && s.flags.train ? s.line.silo : null), when: all(has('station'), beds(1)),
    text: 'Somebody was still on the train from {silo} when the lamps went out, fast asleep, with a very big drum. They have never heard of us. They like the stair.',
    answers: [
      { label: 'Give them a bed', effect: { join: 1, came: true, how: 'Fell asleep on the train from {silo}, and stayed.' }, say: 'They asked if anybody would mind the drum. Everybody said no at once, and it turned out that some of them did.' },
      { label: 'Wake them for the next train', cost: { scrap: 5 }, effect: { liking: ['silo', 10] }, say: 'They had breakfast, waved from the last window, and could be heard for quite a while. {Silo} says thank you, and that it had been so quiet.' },
    ],
  },
  {
    id: 'asks_help', soon: true, who: 'room:radio_room', silo: onRadio((s, x) => x.mood !== 'Happy'),
    text: '{a} has {silo} on the radio. Their pumps have stopped, and they need a cart of pipe before tonight. You can hear how much they hate to ask.',
    answers: [
      { label: 'Send the cart', cost: { scrap: 40 }, effect: { liking: ['silo', 25] }, say: 'The cart went off at a run. Late that night the radio came on, and it was only the sound of water. {a} left it on.' },
      {
        label: 'Send {a} with a wrench', effect: { liking: ['silo', 10] }, say: '{a} was there and back by breakfast, and wet to the neck. The pumps run, and somebody there held the lamp all night.',
        later: { days: 3, effect: { join: 1, came: true, how: 'Held the lamp while {a} mended the pumps in {silo}.', note: 'Mended the pumps in {silo}, in one night.' }, say: 'Whoever held the lamp for {a} in {silo} is at the Gate, with the lamp, and wants to know if we have pumps too.' },
        risk: { in10: 3, effect: { liking: ['silo', 25], hurt: 'a' }, say: '{a} mended three pumps, and the fourth one fell over. They carried {a} home to us, all of them, singing.' },
      },
      { label: 'Say that we cannot', effect: { liking: ['silo', -10] }, say: 'There was a long silence, and then somebody in {silo} said that it was all right. {a} says it did not sound all right.' },
    ],
  },
];
export const getQuestion = (id) => QUESTIONS.find((q) => q.id === id) || null;
