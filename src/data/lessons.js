/**
 * lessons.js: every new thing in the game, in the order it arrives.
 *
 * At most one a day, on the morning card, and only once the one before has been
 * used. If the player gets there first, it counts as done and is never said.
 *
 *   day     the earliest morning for it
 *   ready   what else has to be true
 *   title, text  on the morning card, under NEW
 *   need, why, targets  on the orange card until it is done
 *   done    the player has used it
 *   urgent  it does not wait its turn
 *   early   it can be ticked off before its day
 *   shows   numbers and buttons that appear with it
 *   met     said the next morning instead, if the player had done it before being told
 */
import { reckon, inUse, placesIn, helper } from '../sim/reckon.js';
import { fixesFor, roomsOf, darkRooms, spareRoom } from '../sim/fixes.js';
import { hurtPeople, freePeople, count } from '../sim/people.js';
import { nextLevel, levelCost } from '../sim/build.js';
import { getRoom, SUPPLIES } from './rooms.js';

const opened = (s, n) => s.silo.floors[n - 1].open;
const lit = (s, type) => roomsOf(s, type).filter((r) => r.lit);
/** The rooms meant for it, or whatever else would help if the player has done something else with them. */
const orElse = (s, list, type) => (list.length ? list.map((r) => ({ room: r.id })) : fixesFor(s, type).targets);
/** The one just lit, while it still has places to fill. */
const newFarm = (s) => lit(s, 'hydroponics').find((r) => r.staff.length < placesIn(r));
const any = (s, fn) => Object.values(s.silo.rooms).some(fn);

export const LESSONS = [
  {
    id: 'food', day: 1, shows: ['food'],
    title: 'Food', text: 'Everybody eats 1 a day.',
    need: 'Food is falling.',
    why: (s) => `${count(s)} people eat ${count(s)} a day. The Farm grows ${Math.round(reckon(s).food.made)}.`,
    targets: (s) => orElse(s, darkRooms(s, 'hydroponics').slice(0, 1), 'hydroponics'),
    done: (s) => lit(s, 'hydroponics').length > 1, watch: 'food',
  },
  {
    id: 'crew', day: 1, shows: ['scrap'], ready: (s) => lit(s, 'hydroponics').length > 1,
    title: 'People', text: 'Each person in a Farm grows 6 food a day.',
    need: (s) => (newFarm(s)?.staff.length ? 'The Farm needs more people.' : 'Nobody works there yet.'),
    why: 'Each person here grows 6 food a day. Tap the Farm and choose who.',
    targets: (s) => orElse(s, lit(s, 'hydroponics').filter((r) => r.staff.length < placesIn(r)), 'hydroponics'),
    done: (s) => lit(s, 'hydroponics').length > 1 && (!newFarm(s) || reckon(s).food.net >= 0), watch: 'food',
  },
  {
    id: 'dig', day: 2, early: true, shows: ['scrap'],
    title: 'The door below', text: '141 more levels are under you, all of them dark. Scrap opens the next door.',
    met: 'New at the top: scrap. It pays for lights, doors and everything you build.',
    need: 'Open the next door.',
    why: (s) => `Level ${nextLevel(s)} costs ${levelCost(nextLevel(s))} scrap. You can see what is behind it.`,
    targets: (s) => [{ door: nextLevel(s) }],
    done: (s) => opened(s, 4) || !!s.silo.digging, watch: null,
  },
  {
    id: 'beds', day: 3, early: true, shows: ['people'], ready: (s) => opened(s, 4),
    title: 'People asleep', text: 'Four people have been asleep on level 4 since before you were born. Each needs a bed.',
    met: 'New at the bottom: People. See who is free, who is hurt and where everybody works.',
    need: 'Wake them up.',
    why: (s) => `Four people are asleep on level 4. You have ${Math.max(0, reckon(s).freeBeds)} free beds.`,
    targets: (s) => (reckon(s).freeBeds > 0 ? [{ floor: 4 }] : fixesFor(s, 'residences').targets),
    done: (s) => opened(s, 4) && s.silo.floors[3].asleep < 4, watch: 'freeBeds',
  },
  {
    id: 'power', day: 4, shows: ['power'], ready: (s) => opened(s, 4),
    title: 'Power', text: 'Lit rooms use power. Bigger rooms use more. The number at the top is what you have to spare.',
    met: 'New at the top: power to spare. Lit rooms use it, and bigger rooms use more.',
    need: (s) => (reckon(s).spare > 0 ? 'Make more power.' : 'No power to spare.'),
    why: (s) => fixesFor(s, 'generator_hall').why || 'A Generator makes power for the rest.',
    targets: (s) => fixesFor(s, 'generator_hall').targets,
    done: (s) => lit(s, 'generator_hall').length > 1, watch: 'power',
  },
  {
    id: 'water', day: 5, shows: ['water'], ready: (s) => reckon(s).water.net < 0 || s.clock.day > 7,
    title: 'Water', text: 'Everybody drinks 1 a day. When more people come, you need more of it.',
    met: 'New at the top: water. Everybody drinks 1 a day.',
    need: (s) => (reckon(s).water.net < 0 ? 'Water is falling.' : 'Make more water.'),
    why: (s) => fixesFor(s, 'water_reclaimer').why,
    targets: (s) => fixesFor(s, 'water_reclaimer').targets,
    done: (s) => lit(s, 'water_reclaimer').length > 1, watch: 'water',
  },
  {
    id: 'ask', day: 6, ready: (s) => !!s.questions.open, quiet: true,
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
    why: (s) => fixesFor(s, 'barracks').why,
    targets: (s) => fixesFor(s, 'barracks').targets,
    done: (s) => s.raids.count > 0 || lit(s, 'barracks').some((r) => r.staff.length), watch: null,
  },
  {
    id: 'medicine', day: 9, shows: ['medicine'], ready: (s) => hurtPeople(s).length > 0 || s.clock.day > 12,
    title: 'Hurt people', text: 'A hurt person stays in bed for 3 days and needs 1 medicine each day.',
    met: 'New at the top: medicine. A hurt person needs 1 a day.',
    need: 'Make some medicine.',
    why: (s) => `You have ${Math.floor(s.stores.medicine)}, and nobody makes any. ${fixesFor(s, 'clinic').why}`,
    targets: (s) => fixesFor(s, 'clinic').targets,
    done: (s) => lit(s, 'clinic').some((r) => r.staff.length), watch: 'medicine',
  },
  {
    id: 'refit', day: 10,
    title: 'Any room can change', text: 'If you do not need a room, turn it into one you do. It is ready in a quarter of a day.',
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
    id: 'research', day: 11, shows: ['research'], ready: (s) => opened(s, 7),
    title: 'Research', text: 'A Laboratory works out one new thing at a time. You pick which.',
    met: 'New at the bottom: Research. Pick what the Laboratory works on.',
    need: (s) => (lit(s, 'laboratory').length ? 'Pick something to research.' : 'Light the Laboratory.'),
    why: (s) => (lit(s, 'laboratory').length ? 'Three things are on offer. Each changes something you can see.' : fixesFor(s, 'laboratory').why),
    targets: (s) => (lit(s, 'laboratory').length ? [{ button: 'research' }] : fixesFor(s, 'laboratory').targets),
    done: (s) => !!s.research.now || s.research.done.length > 0, watch: null,
  },
  {
    id: 'outside', day: 13, shows: ['world'], ready: (s) => lit(s, 'barracks').some((r) => r.staff.length) && !s.raids.coming,
    title: 'Outside', text: 'There are ruins an hour from your door. A squad can go and be home tomorrow, but it cannot guard the door while it is away.',
    need: 'Send a squad out.',
    why: 'They bring back scrap, and sometimes people.',
    targets: () => [{ button: 'world' }],
    done: (s) => s.stats.trips > 0 || s.trips.length > 0, watch: null,
  },
  {
    id: 'guns', day: 15, ready: (s) => s.raids.count > 0 && opened(s, 7), // there is one behind the next door
    title: 'Better guns', text: 'Your squad carries pipe guns. Each person in an Armory gives one squad better ones.',
    need: 'Arm your squad.',
    why: (s) => fixesFor(s, 'armory').why,
    targets: (s) => fixesFor(s, 'armory').targets,
    done: (s) => lit(s, 'armory').some((r) => r.staff.length), watch: null,
  },
  {
    id: 'friends', day: 17, ready: (s) => s.stats.refits > 0,
    title: 'Good neighbours', text: 'Some rooms help the one next door: Farm and Water Plant, Generator and Scrapyard, Canteen and Homes, Clinic and Laboratory, Barracks and Armory.',
    need: 'Put two friends together.',
    why: 'Turn a room into one that helps its neighbour. A green link shows between them.',
    targets: (s) => { const r = Object.values(s.silo.rooms).find((x) => x.lit && x.type === 'storage_depot') || spareRoom(s); return r ? [{ room: r.id }] : []; },
    done: (s) => any(s, (r) => inUse(s, r) && !!helper(s, r)), watch: null,
  },
  {
    id: 'radio', day: 19, ready: (s) => opened(s, 9),
    title: 'Other silos', text: 'You are not the only ones. A Radio Room can talk to them: trade, make friends, or pick a fight.',
    need: 'Light the Radio Room.',
    why: (s) => fixesFor(s, 'radio_room').why,
    targets: (s) => fixesFor(s, 'radio_room').targets,
    done: (s) => lit(s, 'radio_room').some((r) => r.staff.length), watch: null,
  },
  {
    id: 'mood', day: 21, early: true, shows: ['mood'], ready: (s) => opened(s, 9),
    title: 'Mood', text: 'More people come to a happy silo. An unhappy one loses somebody every morning. Hot meals help more than anything.',
    met: 'New on the People page: how happy everybody is, and why.',
    need: 'Light a Canteen.',
    why: (s) => fixesFor(s, 'cafeteria').why,
    targets: (s) => fixesFor(s, 'cafeteria').targets,
    done: (s) => lit(s, 'cafeteria').some((r) => r.staff.length), watch: 'mood',
  },
  {
    id: 'thief', day: 23, ready: (s) => any(s, (r) => r.thief),
    title: 'A thief', text: 'Somebody is hiding in one of your dark rooms and taking 10 scrap or food a night. Light the room, or let a Sheriff find them.',
    need: 'A thief is hiding.',
    why: (s) => { const r = Object.values(s.silo.rooms).find((x) => x.thief); return r ? `Somebody is in the dark ${getRoom(r.type).name} on level ${r.floor}. Light it and they run.` : ''; },
    targets: (s) => [...Object.values(s.silo.rooms).filter((x) => x.thief).map((r) => ({ room: r.id })), ...fixesFor(s, 'sheriffs_office').targets].slice(0, 3),
    done: (s) => s.stats.thieves > 0, watch: null,
  },
  {
    id: 'lodgers', day: 24, ready: (s) => s.silo.floors.some((f) => f.lodgers),
    title: 'Somebody lives here', text: 'A level you opened was not empty. You can fight for it, or leave it alone.',
    need: 'Somebody is on that level.',
    why: (s) => `Level ${s.silo.floors.find((f) => f.lodgers)?.n} is taken. Its rooms are no use to you until they go.`,
    targets: (s) => { const f = s.silo.floors.find((x) => x.lodgers); return f ? [{ floor: f.n }] : []; },
    done: (s) => !!s.flags.metLodgers, watch: null,
  },
  {
    id: 'rank', day: 20, ready: (s) => s.research.done.includes('home_2'),
    title: 'Better rooms', text: 'Any lit room can be raised to rank 2. The same people then do half as much again.',
    need: 'Raise a room.',
    why: 'Pick the room whose number you want to grow.',
    targets: (s) => ['hydroponics', 'recycling', 'generator_hall'].map((t) => lit(s, t)[0]).filter(Boolean).map((r) => ({ room: r.id })),
    done: (s) => any(s, (r) => r.rank > 1), watch: null,
  },
];

export const getLesson = (id) => LESSONS.find((l) => l.id === id) || null;
export const hasFree = (s) => freePeople(s).length > 0;
