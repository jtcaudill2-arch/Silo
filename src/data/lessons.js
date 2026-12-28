/**
 * lessons.js: every new thing in the game, in the order it arrives.
 *
 * At most one a day, on the orange card, and only once the one before has been
 * used. If the player gets there first, it counts as done and is never taught.
 *
 *   day     the earliest day for it
 *   ready   what else has to be true
 *   title, text  on the card at first, under NEW
 *   need, why, targets  on it once the player has looked, until it is done
 *   done    the player has used it
 *   first   it is said before anything the silo needs
 *   urgent  it does not wait its turn: true, or when
 *   early   it can be ticked off before its day
 *   shows   numbers and buttons that appear with it
 *   met     said in the news instead, if the player had done it before being told
 */
import { reckon } from '../sim/reckon.js';
import { fixesFor, roomsOf, darkRooms, spareRoom, betterRoom } from '../sim/fixes.js';
import { hurtPeople, count } from '../sim/people.js';
import { nextLevel, levelCost, digNeeds } from '../sim/build.js';
import { behindWords } from '../sim/behind.js';
import { spotsFor } from '../sim/spots.js';
import { readyCouples } from '../sim/lives.js';
import { getRoom, SUPPLIES } from './rooms.js';

const opened = (s, n) => s.silo.floors[n - 1].open;
const lit = (s, type) => roomsOf(s, type).filter((r) => r.lit);
const staffed = (s, type) => lit(s, type).some((r) => r.staff.length);
/** There is one of these. Until then nobody is told about it: all the card could say is to open doors until one turns up. */
const here = (s, type) => roomsOf(s, type).length > 0;
const any = (s, fn) => Object.values(s.silo.rooms).some(fn);
/** The rooms meant for it, or whatever else would help if the player has done something else with them. */
const orElse = (s, list, type) => (list.length ? list.map((r) => ({ room: r.id })) : fixesFor(s, type).targets);
const why = (type) => (s) => fixesFor(s, type).why;
const targets = (type) => (s) => fixesFor(s, type).targets;

export const LESSONS = [
  {
    id: 'food', day: 1, first: true, shows: ['food'],
    title: 'Food', text: 'Everybody eats 1 a day. There is a dark Farm on level 2.',
    need: 'Food is falling.',
    why: (s) => `${count(s)} people eat ${count(s)} a day, and the Farm grows ${Math.round(reckon(s).food.made)}. There is another one, in the dark.`,
    targets: (s) => orElse(s, darkRooms(s, 'hydroponics').slice(0, 1), 'hydroponics'),
    done: (s) => lit(s, 'hydroponics').length > 1 || !darkRooms(s, 'hydroponics').length, watch: 'food', // or the clock would wait for a Farm that is something else by now
  },
  {
    id: 'spots', day: 1, first: true, shows: ['scrap', 'spots'], ready: (s) => !!s.lessons.done.food || lit(s, 'hydroponics').length > 1,
    title: 'Best spots', text: 'Everybody is good at one thing, and hardly anybody is doing it. One press puts them right.',
    need: 'People are in the wrong jobs.',
    why: 'Press Best spots, and everybody goes where they do the most good.',
    targets: () => [{ button: 'spots' }],
    done: (s) => (s.stats.spots || 0) > 0 || (lit(s, 'hydroponics').length > 1 && !spotsFor(s).moves.length), watch: 'food',
  },
  {
    id: 'dig', day: 1, early: true, shows: ['scrap'], ready: (s) => !!s.lessons.done.spots,
    title: 'The door below', text: '141 more levels are under you, all of them dark. Scrap opens the next door.',
    met: 'New at the top: scrap. It opens doors and makes rooms better.',
    need: 'Open the next door.',
    why: (s) => (nextLevel(s) ? `Level ${nextLevel(s)} costs ${levelCost(nextLevel(s), s)} scrap. Behind it: ${behindWords(s, nextLevel(s))}.` : ''),
    targets: (s) => [{ door: nextLevel(s) }],
    done: (s) => opened(s, 4) || !!s.silo.digging, watch: null,
  },
  {
    id: 'beds', day: 1, early: true, shows: ['people'], ready: (s) => opened(s, 4),
    title: 'People asleep', text: 'Four people have been asleep on level 4 since before you were born. Each needs a bed.',
    met: 'New at the bottom: People. See who lives here and what they are good at.',
    need: 'Wake them up.',
    why: (s) => `Four people are asleep on level 4. You have ${Math.max(0, reckon(s).freeBeds)} free beds.`,
    targets: (s) => (reckon(s).freeBeds > 0 ? [{ floor: 4 }] : fixesFor(s, 'residences').targets),
    done: (s) => opened(s, 4) && s.silo.floors[3].asleep < 4, watch: 'freeBeds',
  },
  {
    id: 'family', day: 2, shows: ['people'], ready: (s) => readyCouples(s).length > 0 && reckon(s).freeBeds > 0,
    title: 'Families', text: 'A couple can stay home for a day and start a family. Children grow up in 16 minutes.',
    need: 'Start a family.',
    why: 'Homes list the couples. Give two of them a day at home, and a baby comes.',
    targets: (s) => lit(s, 'residences').slice(0, 1).map((r) => ({ room: r.id })),
    done: (s) => (s.stats.families || 0) > 0, watch: null,
  },
  {
    id: 'power', day: 4, shows: ['power'], ready: (s) => opened(s, 4),
    title: 'Power', text: 'Rooms where people work use power. The number at the top is what you have to spare.',
    met: 'New at the top: power to spare. Rooms where people work use it.',
    need: (s) => (reckon(s).spare > 0 ? 'Make more power.' : 'No power to spare.'),
    why: (s) => fixesFor(s, 'generator_hall').why || 'A Generator makes power for the rest.',
    targets: targets('generator_hall'),
    done: (s) => lit(s, 'generator_hall').length > 1, watch: 'power',
  },
  {
    id: 'water', day: 5, shows: ['water'], ready: (s) => reckon(s).water.net < 2 || s.clock.day > 7,
    title: 'Water', text: 'Everybody drinks 1 a day. When more people come, you need more of it.',
    met: 'New at the top: water. Everybody drinks 1 a day.',
    need: (s) => (reckon(s).water.net < 0 ? 'Water is falling.' : 'Make more water.'),
    why: why('water_reclaimer'), targets: targets('water_reclaimer'),
    done: (s) => lit(s, 'water_reclaimer').length > 1 || (s.clock.day > 7 && reckon(s).water.net >= 2), watch: 'water', // plenty of it: the number just appears
  },
  {
    id: 'ask', day: 6, ready: (s) => !!s.questions.open,
    title: 'Somebody wants a word', text: 'Tap the face at the edge of the screen when you have a minute.',
    need: 'Somebody wants a word.',
    why: 'Tap the face at the edge of the screen when you have a minute.',
    targets: () => [{ button: 'ask' }],
    done: (s) => Object.keys(s.questions.asked).length > (s.questions.open ? 1 : 0), watch: null, // one has been answered
  },
  {
    id: 'raid', day: 7, urgent: true, shows: ['squads'], ready: (s) => opened(s, 5) && !!s.raids.coming,
    title: 'Raiders', text: 'Another silo has seen your lights. A squad in a Barracks can meet them at the door.',
    met: 'New at the bottom: Squads. They guard the door.',
    need: 'Nobody guards the door.',
    why: why('barracks'), targets: targets('barracks'),
    done: (s) => s.raids.count > 0 || staffed(s, 'barracks'), watch: null,
  },
  {
    id: 'medicine', day: 8, shows: ['medicine'], ready: (s) => hurtPeople(s).length > 0 || s.clock.day > 12,
    title: 'Hurt people', text: 'A hurt person stays in bed for 3 days and needs 1 medicine each day.',
    met: 'New at the top: medicine. A hurt person needs 1 a day.',
    need: 'Make some medicine.',
    why: (s) => `You have ${Math.floor(s.stores.medicine)}, and nobody makes any. ${fixesFor(s, 'clinic').why}`,
    targets: targets('clinic'),
    done: (s) => staffed(s, 'clinic'), watch: 'medicine',
  },
  {
    id: 'rank', day: 9, ready: (s) => s.stores.scrap >= 60 && !!betterRoom(s),
    title: 'Better rooms', text: 'Any lit room can be made better. Everybody who works there does more, and you need nobody extra.',
    need: 'Make a room better.',
    why: 'Pick the room whose number you want to grow.',
    targets: (s) => ['hydroponics', 'recycling', 'generator_hall'].map((t) => betterRoom(s, t)).filter(Boolean).map((r) => ({ room: r.id })),
    done: (s) => any(s, (r) => r.rank > 1), watch: null,
  },
  {
    id: 'radio', day: 11, ready: (s) => opened(s, 6) && here(s, 'radio_room'),
    title: 'The radio', text: 'People on the road listen for it. With somebody in the Radio Room, somebody comes to your door every day.',
    need: 'Put somebody on the radio.',
    why: why('radio_room'), targets: targets('radio_room'),
    done: (s) => staffed(s, 'radio_room'), watch: null,
  },
  {
    id: 'research', day: 8, urgent: (s) => !!digNeeds(s), shows: ['research'], ready: (s) => opened(s, 7) && (s.clock.day >= 13 || !!digNeeds(s)), // sooner when the next door waits for it
    title: 'Research', text: 'A Laboratory works out one new thing at a time. You pick which.',
    met: 'New at the bottom: Research. Pick what the Laboratory works on.',
    need: (s) => (lit(s, 'laboratory').length ? 'Pick something to research.' : 'Light the Laboratory.'),
    why: (s) => (lit(s, 'laboratory').length ? 'Three things are on offer. Each changes something you can see.' : fixesFor(s, 'laboratory').why),
    targets: (s) => (lit(s, 'laboratory').length ? [{ button: 'research' }] : fixesFor(s, 'laboratory').targets),
    done: (s) => !!s.research.now || s.research.done.length > 0, watch: null,
  },
  {
    id: 'outside', day: 15, shows: ['world'], ready: (s) => staffed(s, 'barracks') && !s.raids.coming,
    title: 'Outside', text: 'There are ruins an hour from your door. A squad can go and be home tomorrow, but it cannot guard the door while it is away.',
    need: 'Send a squad out.',
    why: 'They bring back scrap, and sometimes people.',
    targets: () => [{ button: 'world' }],
    done: (s) => s.stats.trips > 0 || s.trips.length > 0, watch: null,
  },
  {
    id: 'guns', day: 17, ready: (s) => s.raids.count > 0 && opened(s, 7) && here(s, 'armory'),
    title: 'Better guns', text: 'Your squad carries pipe guns. Each person in an Armory gives one squad better ones.',
    need: 'Arm your squad.',
    why: why('armory'), targets: targets('armory'),
    done: (s) => staffed(s, 'armory'), watch: null,
  },
  {
    id: 'refit', day: 19,
    title: 'Any room can change', text: 'If you do not need a room, turn it into one you do. It is ready in a minute.',
    need: 'Turn a room into another.',
    why: (s) => {
      const r = spareRoom(s), now = reckon(s), low = ['water', 'food'].find((k) => now[k].net < 0);
      if (!r) return 'See what a room could be.';
      const it = `the ${getRoom(r.type).name} on level ${r.floor}`;
      return low ? `${SUPPLIES[low].name} is falling. Turn ${it} into a ${getRoom(SUPPLIES[low].from).name}.` : `You may not need ${it}. See what it could be.`;
    },
    targets: (s) => { const r = spareRoom(s); return r ? [{ room: r.id }] : []; },
    done: (s) => s.stats.refits > 0, watch: null,
  },
  {
    id: 'mood', day: 21, early: true, shows: ['mood'], ready: (s) => opened(s, 8) && here(s, 'cafeteria'),
    title: 'Mood', text: 'Better people come to a happy silo. An unhappy one loses somebody every morning. Hot meals help more than anything.',
    met: 'New on the People page: how happy everybody is, and why.',
    need: 'Light a Canteen.',
    why: why('cafeteria'), targets: targets('cafeteria'),
    done: (s) => staffed(s, 'cafeteria'), watch: 'mood',
  },
  {
    id: 'thief', day: 22, ready: (s) => any(s, (r) => r.thief) && here(s, 'sheriffs_office'),
    title: 'A thief', text: 'Somebody is hiding in one of your rooms and taking 10 scrap or food a night. A Sheriff can find them.',
    need: 'A thief is hiding.',
    why: (s) => (staffed(s, 'sheriffs_office') ? 'The Sheriff is looking for them.' : `A Sheriff can find them. ${fixesFor(s, 'sheriffs_office').why}`),
    targets: targets('sheriffs_office'),
    done: (s) => s.stats.thieves > 0 || staffed(s, 'sheriffs_office'), watch: null,
  },
  {
    id: 'lodgers', day: 24, ready: (s) => s.silo.floors.some((f) => f.lodgers),
    title: 'Somebody lives here', text: 'A level you opened was not empty. You can fight for it, or leave it alone.',
    need: 'Somebody is on that level.',
    why: (s) => `Level ${s.silo.floors.find((f) => f.lodgers)?.n} is taken. Its rooms are no use to you until they go.`,
    targets: (s) => { const f = s.silo.floors.find((x) => x.lodgers); return f ? [{ floor: f.n }] : []; },
    done: (s) => !!s.flags.metLodgers, watch: null,
  },
];

export const getLesson = (id) => LESSONS.find((l) => l.id === id) || null;
