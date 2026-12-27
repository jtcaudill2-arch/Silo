/**
 * goals.js — the ladder from the first minute to an ending, and the jobs people
 * ask for on the way.
 *
 * A goal is a number to reach: `metric` names a count in sim/goals.js and
 * `need` is how high it has to go. `reward` is resources, `gear` (item ids) and
 * `people` (a party from data/arrivals.js, who turn up at the door). `go` is
 * the panel that gets you there.
 *
 * A chapter opens when all but `BAL.goals.leftBehind` of the goals before it
 * are done, so one stubborn goal never stops the campaign. `bonus` is paid when
 * the whole chapter is finished.
 */

export const CHAPTERS = [
  {
    id: 'lights',
    title: 'Lights on',
    text: 'The people here are used to three lit levels. Show them more.',
    goals: [
      { id: 'light6', title: 'Light 6 levels', metric: 'lit', need: 6, go: 'build', hint: 'Open the next level, then restore a room on it.', reward: { scrap: 120, gear: ['pipe_gun', 'pipe_gun', 'pipe_gun', 'pipe_gun'] } },
      { id: 'squad4', title: 'Put 4 people in a squad', metric: 'squad', need: 4, go: 'military', hint: 'A squad guards the door. The Squads panel forms one.', reward: { ammo: 60, gear: ['padded_vest', 'padded_vest'] } },
      { id: 'fight1', title: 'Win a fight', metric: 'fights', need: 1, go: 'military', hint: 'Once you have a squad, somebody will try your door.', reward: { scrap: 180, meds: 15 } },
      { id: 'people30', title: 'Reach 30 people', metric: 'people', need: 30, go: 'population', hint: 'Answer the people who come to the airlock.', reward: { parts: 30, food: 80 } },
    ],
    bonus: { people: 'crew', text: 'Four people with tools, on their way to your door.' },
  },
  {
    id: 'working',
    title: 'A working silo',
    text: 'Lights are one thing. Rooms that earn their keep are another.',
    goals: [
      { id: 'light9', title: 'Light 9 levels', metric: 'lit', need: 9, go: 'build', hint: 'There is a second Generator Hall on level 4.', reward: { scrap: 200, parts: 20 } },
      { id: 'rooms22', title: 'Run 22 rooms', metric: 'running', need: 22, go: 'build', hint: 'Restore dark rooms. Tap one to see the price.', reward: { parts: 35, filters: 25 } },
      { id: 'lab', title: 'Get a Laboratory running', metric: 'labs', need: 1, go: 'build', hint: 'Level 5 has one. You can also refit a room.', reward: { scrap: 220, meds: 20 } },
      { id: 'people40', title: 'Reach 40 people', metric: 'people', need: 40, go: 'population', hint: 'Beds, food and order bring people in.', reward: { food: 150, water: 150 } },
    ],
    bonus: { scrap: 200, jobs: true, text: 'Word gets out. Other silos start asking you for things.' },
  },
  {
    id: 'outside',
    title: 'Outside',
    text: 'Everything you cannot make is out there.',
    goals: [
      { id: 'research1', title: 'Finish a research project', metric: 'research', need: 1, go: 'research', hint: 'Pick a project, then crew and power the Laboratory.', reward: { scrap: 120, gear: ['suit_1', 'suit_1', 'suit_1', 'suit_1'] } },
      { id: 'trip1', title: 'Bring a squad home', metric: 'trips', need: 1, go: 'airlock', hint: 'Restore the Airlock on level 6 and suit up four people.', reward: { alloy: 60, gear: ['service_rifle', 'service_rifle'] } },
      { id: 'refit2', title: 'Refit 2 rooms', metric: 'refits', need: 2, go: 'build', hint: 'Strip out a room you do not need and put in one you do.', reward: { parts: 40, scrap: 150 } },
      { id: 'fights3', title: 'Win 3 fights', metric: 'fights', need: 3, go: 'military', hint: 'At the door or outside, both count.', reward: { ammo: 120, meds: 25 } },
    ],
    bonus: { people: 'old_hand', gear: ['garrison_rifle'], text: 'An old soldier has heard about you, and has brought a rifle.' },
  },
  {
    id: 'neighbours',
    title: 'The neighbours',
    text: 'Nineteen other silos. Some of them are listening.',
    goals: [
      { id: 'contact2', title: 'Speak to 2 silos', metric: 'contacts', need: 2, go: 'radio', hint: 'Light the Radio Room on level 9. Under World, Silos, sweep the band and hail them.', reward: { chits: 150, filters: 30 } },
      { id: 'trades2', title: 'Make 2 trades', metric: 'trades', need: 2, go: 'radio', hint: 'Offer what they need. It is on their card.', reward: { fuel: 120, parts: 40 } },
      { id: 'light15', title: 'Light 15 levels', metric: 'lit', need: 15, go: 'build', hint: 'Every level is a few more rooms to choose from.', reward: { scrap: 350, alloy: 40 } },
      { id: 'people60', title: 'Reach 60 people', metric: 'people', need: 60, go: 'population', hint: 'More beds, and a kitchen that keeps up.', reward: { food: 250, meds: 30 } },
    ],
    bonus: { gear: ['service_rifle', 'service_rifle', 'plate_harness', 'plate_harness'], text: 'A crate for your squad, no note.' },
  },
  {
    id: 'mids',
    title: 'Below the old floors',
    text: 'Past level 20 the rooms get bigger, and so do the locks.',
    goals: [
      { id: 'light22', title: 'Light 22 levels', metric: 'lit', need: 22, go: 'build', hint: 'Deeper seals cost more. Salvage pays for them.', reward: { scrap: 450, parts: 50 } },
      { id: 'research5', title: 'Finish 5 projects', metric: 'research', need: 5, go: 'research', hint: 'A second scientist is worth more than a second lab.', reward: { alloy: 60, coolant: 40 } },
      { id: 'raids2', title: 'Beat 2 raids at the door', metric: 'raids', need: 2, go: 'military', hint: 'Keep a squad home. Train it.', reward: { ammo: 200, gear: ['plate_harness', 'plate_harness'] } },
      { id: 'trips5', title: 'Bring 5 trips home', metric: 'trips', need: 5, go: 'airlock', hint: 'The near ruins pay in scrap, parts and people.', reward: { scrap: 400, meds: 40 } },
    ],
    bonus: { people: 'family', scrap: 300, text: 'A family who heard the lights were on.' },
  },
  {
    id: 'sides',
    title: 'Choosing sides',
    text: 'You are too big now for the others to ignore.',
    goals: [
      { id: 'bond1', title: 'Sign a pact, or take a silo', metric: 'bonds', need: 1, go: 'radio', hint: 'A pact needs their trust. Taking a silo takes five long runs in Env-Suit III.', reward: { chits: 300, alloy: 80 } },
      { id: 'mid1', title: 'Come home from the Mid waste', metric: 'reach', need: 2, go: 'airlock', hint: 'Tier-two suits, and two or three days out.', reward: { alloy: 80, gear: ['garrison_rifle', 'garrison_rifle'] } },
      { id: 'fights10', title: 'Win 10 fights', metric: 'fights', need: 10, go: 'military', hint: 'The right plan matters more than the numbers.', reward: { ammo: 250, meds: 50 } },
      { id: 'people100', title: 'Reach 100 people', metric: 'people', need: 100, go: 'population', hint: 'A silo of a hundred can run almost anything.', reward: { food: 400, water: 300 } },
    ],
    bonus: { people: 'crew', scrap: 400, text: 'A crew who would rather be on your side.' },
  },
  {
    id: 'deep',
    title: 'The deep',
    text: 'What was built down here was not built for living in.',
    goals: [
      { id: 'light32', title: 'Light 32 levels', metric: 'lit', need: 32, go: 'build', hint: 'Shore up the floors you leave behind you.', reward: { scrap: 700, parts: 80 } },
      { id: 'research12', title: 'Finish 12 projects', metric: 'research', need: 12, go: 'research', hint: 'Some need pieces only found outside.', reward: { alloy: 120, chits: 250 } },
      { id: 'deep1', title: 'Come home from the Deep waste', metric: 'reach', need: 3, go: 'airlock', hint: 'Needs Env-Suit III. Its research takes 2 shielded weave, found in the Mid waste.', reward: { alloy: 120, meds: 80 } },
      { id: 'people150', title: 'Reach 150 people', metric: 'people', need: 150, go: 'population', hint: 'Children count.', reward: { food: 500, chits: 200 } },
    ],
    bonus: { scrap: 500, parts: 100, text: 'The old stores behind level 32 are yours.' },
  },
  {
    id: 'town',
    title: 'A town underground',
    text: 'There are streets down here now, and people who only ever use their own.',
    goals: [
      { id: 'paired12', title: 'Give 12 rooms good neighbours', metric: 'paired', need: 12, go: 'build', hint: 'A Cafeteria beside a Hydroponics Bay helps both. Refit shows what else does.', reward: { parts: 120, alloy: 60 } },
      { id: 'top10', title: 'Raise 10 rooms to rank 5', metric: 'topRank', need: 10, go: 'build', hint: 'Tap a room with a full crew and upgrade it.', reward: { alloy: 150, coolant: 60 } },
      { id: 'people200', title: 'Reach 200 people', metric: 'people', need: 200, go: 'population', hint: 'Children are born when there are free beds and food put by.', reward: { food: 600, meds: 60 } },
      { id: 'light40', title: 'Light 40 levels', metric: 'lit', need: 40, go: 'build', hint: 'Alloy is what holds up the deeper floors. A Foundry makes it.', reward: { scrap: 900, parts: 120 } },
    ],
    bonus: { people: 'caravan', chits: 300, text: 'A caravan that wants to stop walking.' },
  },
  {
    id: 'name',
    title: 'A name out there',
    text: 'People on the surface know whose door this is.',
    goals: [
      { id: 'sorties15', title: 'Win 15 sorties', metric: 'sorties', need: 15, go: 'airlock', hint: 'Convoys, outposts and raiding parties. Home the same day.', reward: { ammo: 400, gear: ['garrison_rifle', 'garrison_rifle'] } },
      { id: 'jobs40', title: 'Do 40 jobs', metric: 'jobsDone', need: 40, hint: 'They are on the Jobs tab, next to this one. The small ones count.', reward: { chits: 500 } },
      { id: 'people240', title: 'Reach 240 people', metric: 'people', need: 240, go: 'population', hint: 'Upgraded Residences sleep more people in the same bays.', reward: { food: 700, water: 500 } },
      { id: 'light46', title: 'Light 46 levels', metric: 'lit', need: 46, go: 'build', hint: 'Shore up the floors above before you go on.', reward: { scrap: 1100, alloy: 150 } },
    ],
    bonus: { gear: ['slag_plate', 'slag_plate', 'slag_autogun'], text: 'Paid in kit, by somebody who would rather you did not call.' },
  },
  {
    id: 'born',
    title: 'Born down here',
    text: 'Some of the children have never asked what a sky is.',
    goals: [
      { id: 'births50', title: 'See 50 children born', metric: 'births', need: 50, go: 'population', hint: 'Couples wait for free beds and four days of food.', reward: { food: 900, meds: 90 } },
      { id: 'fights70', title: 'Win 70 fights', metric: 'fights', need: 70, go: 'military', hint: 'At the door, on the road or on the stairs. They all count.', reward: { ammo: 500, alloy: 150 } },
      { id: 'light54', title: 'Light 54 levels', metric: 'lit', need: 54, go: 'build', hint: 'Salvage pays for the seals, so keep the Recycling Plants crewed.', reward: { scrap: 1300, parts: 180 } },
      { id: 'people290', title: 'Reach 290 people', metric: 'people', need: 290, go: 'population', hint: 'Watch the water. A crowd drinks more than it eats.', reward: { water: 900, chits: 400 } },
    ],
    bonus: { people: 'caravan', alloy: 200, text: 'Another caravan. The first one told them.' },
  },
  {
    id: 'scar',
    title: 'As far as it goes',
    text: 'There is one place on the map that nobody has come back from.',
    goals: [
      { id: 'scar1', title: 'Come home from the Scar', metric: 'reach', need: 4, go: 'airlock', hint: 'Needs Env-Suit IV. Ten days out, and take the best squad you have.', reward: { alloy: 250, gear: ['rail_carbine', 'compact_cuirass'] } },
      { id: 'research40', title: 'Finish 40 projects', metric: 'research', need: 40, go: 'research', hint: 'What is left needs parts from the Deep waste and the Scar.', reward: { alloy: 200, coolant: 120 } },
      { id: 'light58', title: 'Light 58 levels', metric: 'lit', need: 58, go: 'build', hint: 'Thieves hide in dark rooms. Every lit level is one place fewer.', reward: { scrap: 1500, parts: 220 } },
      { id: 'people340', title: 'Reach 340 people', metric: 'people', need: 340, go: 'population', hint: 'Every one of them needs a bed, a meal and something to do.', reward: { food: 1200, chits: 500 } },
    ],
    bonus: { scrap: 1500, alloy: 300, text: 'What the Scar was hiding.' },
  },
  {
    id: 'record',
    title: 'The Record',
    text: 'Somebody decided who would live down here. It is written down.',
    goals: [
      { id: 'halfway', title: 'Get halfway down one road', metric: 'road', need: 50, unit: '%', go: 'log', hint: 'The Compact, Dominion or the Surface. Pick one.', reward: { scrap: 600, alloy: 100 } },
      { id: 'trips30', title: 'Bring 30 trips home', metric: 'trips', need: 30, go: 'airlock', hint: 'Long trips and short ones count the same.', reward: { alloy: 300, gear: ['registry_skin'] } },
      { id: 'jobs60', title: 'Do 60 jobs', metric: 'jobsDone', need: 60, hint: 'The silos you do them for think better of you each time.', reward: { chits: 800, meds: 150 } },
      { id: 'people400', title: 'Reach 400 people', metric: 'people', need: 400, go: 'population', hint: 'A silo this size is a town, and it eats like one.', reward: { food: 1500, water: 1200 } },
    ],
    bonus: { people: 'caravan', chits: 600, text: 'People have started coming here to ask what the Record says.' },
  },
  {
    id: 'road',
    title: 'The end of a road',
    text: 'Make peace with the others, rule them, or walk out into the open.',
    goals: [
      { id: 'light66', title: 'Light 66 levels', metric: 'lit', need: 66, go: 'build', hint: 'Whoever stays will need the room.', reward: { scrap: 2000, parts: 300 } },
      { id: 'origin', title: 'Read the Origin Record', metric: 'origin', need: 1, go: 'research', hint: 'It is at the end of the Surface branch.', reward: { chits: 400 } },
      { id: 'ending', title: 'Reach the end of a road', metric: 'road', need: 100, unit: '%', go: 'log', hint: 'Ally with them, rule them, or walk out.', reward: {} },
    ],
    bonus: { chits: 500, text: 'It is finished. The lights are still on, though, and nobody has gone to bed.' },
  },
  {
    id: 'after',
    title: 'The morning after',
    text: 'You know how it ends. There are still half the levels to light.',
    goals: [
      { id: 'light80', title: 'Light 80 levels', metric: 'lit', need: 80, go: 'build', hint: 'Nobody alive has seen these floors with the lights on.', reward: { scrap: 2500, alloy: 300 } },
      { id: 'first1', title: 'Be the strongest silo', metric: 'first', need: 1, go: 'radio', hint: 'The table is under World, Silos. Soldiers count most, then stores, then people.', reward: { chits: 900, gear: ['slag_autogun', 'slag_plate'] } },
      { id: 'raids25', title: 'Beat 25 raids at the door', metric: 'raids', need: 25, go: 'military', hint: 'They bring better arms every time. So should you.', reward: { ammo: 900, alloy: 250 } },
      { id: 'people450', title: 'Reach 450 people', metric: 'people', need: 450, go: 'population', hint: 'Dark Residences are the cheapest beds there are.', reward: { food: 1800, meds: 200 } },
    ],
    bonus: { people: 'caravan', gear: ['slag_plate', 'slag_plate', 'registry_skin'], text: 'Kit from three silos, and a caravan to wear it.' },
  },
  {
    id: 'other',
    title: 'The road not taken',
    text: 'There were three ways this could go. You have only seen one.',
    goals: [
      { id: 'ending2', title: 'Reach a second ending', metric: 'endings', need: 2, go: 'log', hint: 'The Ends tab in the Log says what each road still needs.', reward: { chits: 1200 } },
      { id: 'light105', title: 'Light 105 levels', metric: 'lit', need: 105, go: 'build', hint: 'Shore up as you go. The rock down here is heavier.', reward: { scrap: 3500, parts: 500 } },
      { id: 'top60', title: 'Raise 60 rooms to rank 5', metric: 'topRank', need: 60, go: 'build', hint: 'A silo that is finished, not only lit.', reward: { alloy: 500, coolant: 200 } },
    ],
    bonus: { people: 'caravan', scrap: 2500, text: 'They walked past two other silos to get to this one.' },
  },
  {
    id: 'bottom',
    title: 'The last level',
    text: 'Three lit levels, somebody told you once. That was all there was.',
    goals: [
      { id: 'light144', title: 'Light all 144 levels', metric: 'lit', need: 144, go: 'build', hint: 'Every one of them was dark when you got here.', reward: { chits: 2000 } },
      { id: 'ending3', title: 'Reach all three endings', metric: 'endings', need: 3, go: 'log', hint: 'Make peace, rule, and walk out. One silo can do all of it.', reward: { chits: 2000 } },
      { id: 'jobs120', title: 'Do 120 jobs', metric: 'jobsDone', need: 120, hint: 'The small ones still count.', reward: { chits: 1500 } },
    ],
    bonus: { text: 'There is nothing below this. It is all yours, and it is all lit.' },
  },
];

export const GOALS = CHAPTERS.flatMap((c, i) => c.goals.map((g) => ({ ...g, chapter: i })));

/**
 * Jobs. `from: 'home'` is asked by somebody who lives here, `'silo'` by one of
 * the others over the radio. A `metric` job counts from the day it was asked;
 * one with a `stock` is about the stores: `bank` wants that much in them and
 * `send` is paid out of them with a button.
 */
export const JOBS = [
  { id: 'bank', from: 'home', weight: 3, stock: { food: 90, water: 90, scrap: 140, parts: 25 }, title: (n, k) => `Bank ${n} ${k}`, text: 'We have been empty before. I would like to not do that again.' },
  { id: 'open', from: 'home', weight: 3, metric: 'opened', n: [1, 2], title: (n) => (n === 1 ? 'Open the next level' : `Open ${n} more levels`), text: 'There are noises under us. I would sleep better knowing.' },
  { id: 'restore', from: 'home', weight: 4, metric: 'running', n: [2, 4], title: (n) => `Get ${n} more rooms running`, text: 'All those dark rooms. It bothers people more than they say.' },
  { id: 'refit', from: 'home', weight: 2, after: 'light6', metric: 'refits', n: [1, 2], title: (n) => (n === 1 ? 'Refit a room' : `Refit ${n} rooms`), text: 'Whoever laid this place out never had to walk it.' },
  { id: 'people', from: 'home', weight: 2, metric: 'people', n: [3, 5], title: (n) => `Bring in ${n} more people`, text: 'Too many double shifts. We need more hands, whoever they are.' },
  { id: 'train', from: 'home', weight: 2, after: 'squad4', metric: 'soldiers', n: [1, 3], title: (n) => (n === 1 ? 'Put one more in a squad' : `Put ${n} more in squads`), text: 'Four of us on that door is not many.' },
  { id: 'fight', from: 'home', weight: 2, after: 'fight1', metric: 'fights', n: [1, 1], title: () => 'Win another fight', text: 'They will be back. I want them to know what is behind that door.' },
  { id: 'trip', from: 'home', weight: 3, needs: 'airlock', metric: 'trips', n: [1, 1], title: () => 'Send a squad out and back', text: 'My sister was on the last crew that went out. Look for her name.' },
  { id: 'study', from: 'home', weight: 2, needs: 'lab', metric: 'research', n: [1, 1], title: () => 'Finish a research project', text: 'Give the lab something to do before they start on the kettle.' },
  { id: 'send', from: 'silo', weight: 5, stock: { food: 70, water: 80, scrap: 110, parts: 20, meds: 14, ammo: 45, fuel: 50, alloy: 18, filters: 14, chits: 60 }, title: (n, k) => `Send them ${n} ${k}`, text: 'We are short, and we will not forget who helped.' },
  { id: 'raiders', from: 'silo', weight: 2, metric: 'fights', n: [1, 2], title: (n) => (n === 1 ? 'Beat a raiding party' : `Win ${n} fights`), text: 'The same people have been at our door. Thin them out.' },
  { id: 'search', from: 'silo', weight: 2, needs: 'airlock', metric: 'trips', n: [1, 2], title: (n) => (n === 1 ? 'Search the ruins for them' : `Make ${n} trips outside`), text: 'We lost a party out there. Tell us what you find.' },
];

/** What a job pays, before `BAL.goals.jobPay` scales it. One line is picked. */
export const JOB_PAY = {
  home: [{ scrap: 90 }, { parts: 18 }, { meds: 12, food: 40 }, { filters: 14, scrap: 40 }, { ammo: 45, scrap: 30 }],
  silo: [{ chits: 90 }, { alloy: 18 }, { fuel: 80, parts: 10 }, { parts: 26 }, { alloy: 10, ammo: 60 }],
};

/** Numbers worth being proud of. A medal at each step. */
export const RECORDS = [
  { id: 'lit', title: 'Levels lit', metric: 'lit', steps: [10, 40, 100] },
  { id: 'fights', title: 'Fights won', metric: 'fights', steps: [5, 30, 100] },
  { id: 'crowd', title: 'Biggest crowd', metric: 'crowd', steps: [50, 150, 400] },
  { id: 'jobs', title: 'Jobs done', metric: 'jobsDone', steps: [5, 25, 80] },
];

export default { CHAPTERS, GOALS, JOBS, JOB_PAY, RECORDS };
