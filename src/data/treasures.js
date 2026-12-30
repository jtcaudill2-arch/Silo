/**
 * treasures.js: what the other silos have and you have not, what stands at your
 * Gate, and what a squad carries. All of it in words short enough to remember.
 *
 * A treasure comes home once. `state.won` knows the day.
 *   kind    'set'     a weapon for one squad, and the Armory can make more of it
 *           'better'  takes the place of the plain one for every squad at once
 *           'door'    the next door for the Gate can be bought
 *           'place'   one more kind of place can be built (data/rooms.js says `opens`)
 *           'page'    one of the three pages of the Record
 *           'dogs'    four of them
 *   silo    who has it
 *   line    what it is good for
 *   won     what is said when it comes home
 *   pic     the name of its picture
 */
export const TREASURES = [
  { id: 'rifles', name: 'Rifles', line: 'Better against anybody.', kind: 'set', silo: 17, pic: 'rifles', won: 'Rifles for one squad.' },
  { id: 'pool', name: 'The drawings of a Pool', line: 'You could build one.', kind: 'place', silo: 4, pic: 'pool', won: 'The drawings of a Pool. Now you can build one.' },
  { id: 'laboratory', name: 'A microscope', line: 'You could build a Laboratory.', kind: 'place', silo: 18, pic: 'laboratory', won: 'A microscope. Now you can build a Laboratory.' },
  { id: 'orchard', name: 'Young fruit trees', line: 'You could plant an Orchard.', kind: 'place', silo: 6, pic: 'orchard', won: 'Young fruit trees. Now you can plant an Orchard.' },
  { id: 'station', name: 'A map of the old railway', line: 'You could build a Station.', kind: 'place', silo: 8, pic: 'station', won: 'A map of the old railway. Now you can build a Station.' },
  { id: 'heavy', name: 'A Heavy door', line: 'Much harder to break.', kind: 'door', silo: 19, pic: 'door_3', won: 'A Heavy door. The Gate can have it now.' },
  { id: 'bags', name: 'Doctor’s bags', line: 'Fewer are hurt, and they are up sooner.', kind: 'better', silo: 10, pic: 'bags', won: 'Doctor’s bags, for every squad with a bag.' },
  { id: 'magnetic', name: 'Magnetic rifles', line: 'Best against Tough.', kind: 'set', silo: 3, pic: 'magnetic', won: 'Magnetic rifles for one squad.' },
  { id: 'dogs', name: 'Four dogs', line: 'Everybody is happier with them.', kind: 'dogs', silo: 14, pic: 'dogs', won: 'Four dogs. They live here now.' },
  { id: 'page_1', name: 'A page of the Record', line: 'Three of them say how all this began.', kind: 'page', silo: 2, pic: 'page', won: 'A page of the Origin Record.' },
  { id: 'page_2', name: 'A page of the Record', line: 'Three of them say how all this began.', kind: 'page', silo: 11, pic: 'page', won: 'A page of the Origin Record.' },
  { id: 'page_3', name: 'A page of the Record', line: 'Three of them say how all this began.', kind: 'page', silo: 9, pic: 'page', won: 'A page of the Origin Record.' },
  { id: 'plate', name: 'Plate armor', line: 'Much stronger, and fewer are hurt.', kind: 'better', silo: 15, pic: 'plate', won: 'Plate armor, for every squad with armor.' },
  { id: 'autoguns', name: 'Autoguns', line: 'Best against Many.', kind: 'set', silo: 16, pic: 'autoguns', won: 'Autoguns for one squad.' },
  { id: 'blast', name: 'A Blast door', line: 'There is nothing stronger.', kind: 'door', silo: 5, pic: 'door_4', won: 'A Blast door. The Gate can have it now.' },
];
const BY_ID = Object.fromEntries(TREASURES.map((t) => [t.id, t]));
export const getTreasure = (id) => BY_ID[id] || null;

/** The door of the Gate, by its step from 1. What it takes to have each is in BAL.gate. */
export const DOORS = [
  null,
  { step: 1, name: 'Old door', line: 'It has been here longer than anybody.', pic: 'door_1' },
  { step: 2, name: 'Steel door', line: 'Harder to break. And room for a second thing beside it.', pic: 'door_2' },
  { step: 3, name: 'Heavy door', line: 'Much harder to break. And room for a third thing beside it.', pic: 'door_3' },
  { step: 4, name: 'Blast door', line: 'There is nothing stronger.', pic: 'door_4' },
];

/** What can stand beside it. `pic`: its icon. On level 1 it is drawn by its id. */
export const SPOTS = {
  turret: { id: 'turret', name: 'Turret', line: 'Best against Many.', pic: 'turret' },
  trap: { id: 'trap', name: 'Trap', line: 'Best against Tough.', pic: 'trap' },
  bags: { id: 'bags', name: 'Sandbags', line: 'Fewer of you are hurt.', pic: 'bags_sand', many: true },
  watch: { id: 'watch', name: 'Watch post', line: 'You hear of raiders a day sooner, in time to put up the right thing.', pic: 'watch' },
};

/**
 * What a squad carries, by what it is called in the state. `slot` is `gun` or
 * `wear`. Armor and bags have a better one that takes their place once it is
 * won, everywhere at once: `better` is what that is called. `drawn` is the gun
 * in their hands, a key of GUNS in render/person.js; its icon is `gear_<drawn>`.
 */
export const GEAR = {
  pipe: { id: 'pipe', name: 'Pipe guns', line: 'What everybody starts with.', slot: 'gun', pic: 'pipe', drawn: 'pipe_gun' },
  rifles: { id: 'rifles', name: 'Rifles', line: 'Better against anybody.', slot: 'gun', pic: 'rifles', drawn: 'service_rifle' },
  magnetic: { id: 'magnetic', name: 'Magnetic rifles', line: 'Best against Tough.', slot: 'gun', pic: 'magnetic', drawn: 'mag_rifle' },
  autoguns: { id: 'autoguns', name: 'Autoguns', line: 'Best against Many.', slot: 'gun', pic: 'autoguns', drawn: 'slag_autogun' },
  armor: { id: 'armor', name: 'Padded armor', line: 'Stronger, and fewer are hurt.', slot: 'wear', better: 'plate', pic: 'armor' },
  plate: { id: 'plate', name: 'Plate armor', line: 'Much stronger, and fewer are hurt.', slot: 'wear', pic: 'plate' },
  bag: { id: 'bag', name: 'A bag of bandages', line: 'Nobody in this squad dies.', slot: 'wear', better: 'bags', pic: 'bag' },
  bags: { id: 'bags', name: 'A doctor’s bag', line: 'Nobody in this squad dies, and fewer are hurt.', slot: 'wear', pic: 'bags' },
};
/** The gun to draw for what a squad has, or for null. */
export const gunOf = (gun) => GEAR[gun || 'pipe'].drawn;
/** What is owned in sets and can be handed from one squad to another. */
export const SETS = ['rifles', 'magnetic', 'autoguns', 'armor', 'bag'];
