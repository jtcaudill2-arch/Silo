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
      { id: 'contact2', title: 'Speak to 2 silos', metric: 'contacts', need: 2, go: 'radio', hint: 'Crew the Radio Room on level 9, then hail them.', reward: { chits: 150, filters: 30 } },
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
      { id: 'bond1', title: 'Sign a pact, or take a silo', metric: 'bonds', need: 1, go: 'radio', hint: 'Friends need trust. A silo needs three or four hard runs.', reward: { chits: 300, alloy: 80 } },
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
      { id: 'deep1', title: 'Come home from the Deep waste', metric: 'reach', need: 3, go: 'airlock', hint: 'Tier-three suits. Five days, most of them bad.', reward: { alloy: 120, meds: 80 } },
      { id: 'people150', title: 'Reach 150 people', metric: 'people', need: 150, go: 'population', hint: 'Children count.', reward: { food: 500, chits: 200 } },
    ],
    bonus: { scrap: 500, parts: 100, text: 'The old stores behind level 32 are yours.' },
  },
  {
    id: 'record',
    title: 'The Record',
    text: 'Somebody decided who would live down here. It is written down.',
    goals: [
      { id: 'halfway', title: 'Get halfway down one road', metric: 'road', need: 50, unit: '%', go: 'log', hint: 'The Compact, Dominion or the Surface. Pick one.', reward: { scrap: 600, alloy: 100 } },
      { id: 'origin', title: 'Read the Origin Record', metric: 'origin', need: 1, go: 'research', hint: 'It is at the end of the Surface branch.', reward: { chits: 400 } },
      { id: 'ending', title: 'Reach the end of a road', metric: 'road', need: 100, unit: '%', go: 'log', hint: 'Ally with them, rule them, or walk out.', reward: {} },
    ],
    bonus: { text: 'It is finished.' },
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
  { id: 'lit', title: 'Levels lit', metric: 'lit', steps: [10, 25, 60] },
  { id: 'fights', title: 'Fights won', metric: 'fights', steps: [5, 20, 60] },
  { id: 'crowd', title: 'Biggest crowd', metric: 'crowd', steps: [50, 100, 200] },
  { id: 'jobs', title: 'Jobs done', metric: 'jobsDone', steps: [5, 20, 60] },
];

export default { CHAPTERS, GOALS, JOBS, JOB_PAY, RECORDS };
