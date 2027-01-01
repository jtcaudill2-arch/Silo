/**
 * balance.js: every tunable number in Deepwater. The ones about raids and
 * fights are in raids.js, and are read in here.
 *
 * The rules are meant to be done in the head: small whole numbers, all of them
 * for one day, and bonuses that are added, never multiplied. If a number
 * changes how the game plays, it lives here and nowhere else.
 */

import { RAIDS } from './raids.js';

export const BAL = {
  ...RAIDS,

  meta: {
    nameLength: 18, // of a place, or of the silo
    autosaveEveryTicks: 15,
    saveSoonMs: 1000, // how long after a fight, an answer or a purchase
    saveAnswerMs: 5000, // how long the database may take before it is asked again on a new connection
    diaryDays: 10, // days kept to look back on, as many as the page of the day shows
    newsADay: 16, // lines kept for one of them
    historyLines: 6, // things remembered on a person's page: how they came, and the last ones
    graves: 40, // and of those who died, the last ones. How many it were is in stats.died
  },

  time: {
    TICK_MS: 1000,
    TICKS_PER_CYCLE: 60, // a part of the day: morning, afternoon, evening, night
    CYCLES_PER_DAY: 4, // so a day is four minutes, and the next one follows straight on
    maxFrameMs: 250, // a picture never moves on further than this at once
    lateFrameMs: 1000, // a slow phone is still in time after a frame as late as this. Beyond it the page was asleep, and none of that was played
    speeds: [0, 1, 3, 8], // the buttons at the bottom
    awayMs: 360000, // nobody has touched the glass for this long: the clock waits for them
    lifeSpeed: 2, // people never walk faster than this, however fast the clock runs
    waitAfterMs: 1200, // the clock starts again this long after a sheet closes
  },

  // ------------------------------------------------------------ the silo ---
  silo: {
    totalFloors: 40,
    // What stands on the first floors of a new silo; the ones between are open and empty.
    start: { 1: 'airlock', 3: 'residences', 6: 'recycling', 7: 'generator_hall' }, startOpen: 7,
    buildParts: 1, // parts of a day it takes to build on a floor, whether it has to be opened first or not
    ranks: 5, // how good a place can be. In the code the level of a place is its rank, and the Gate has four of its own: raids.js
    unfinished: 2, // up to this level the upper half of a place is a dark hall that nobody has finished
    tiers: [
      { id: 'upper', name: 'Upper floors', from: 1, to: 10 },
      { id: 'mids', name: 'Middle floors', from: 11, to: 20 },
      { id: 'deeps', name: 'Deep floors', from: 21, to: 30 },
      { id: 'foundations', name: 'Foundations', from: 31, to: 40 },
    ],
  },

  // What a thing costs, in scrap, and in coils. There is no other price in the game.
  // The price of a place itself is in data/rooms.js, and every place goes up by the same list.
  cost: {
    floor: { times: 3, over: 6, least: 20, round: 10 }, // to open floor n: 3 x (n - 6) x (n - 6), and never less than 20
    level: [0, 150, 400, 1000, 2500], coils: [0, 0, 1, 4, 10], // to reach each level. Turned into another place, a floor gives its coils back
    swap: 20, // two floors change places
    mend: { share: 0.25, least: 50 }, // of what its last level cost
  },

  // How many people work in a place, by its level. Each makes what data/rooms.js
  // says, and more for every star in their own trade: so many times that, by the level.
  work: {
    many: [6, 9, 12, 16, 20], few: [4, 6, 8, 10, 12],
    educated: [0, 0, 2, 5, 10], // people at work in it who went to School, or it works like a lower level. A place without jobs needs none
    better: [1, 1.3, 1.6, 1.9, 2.2], // times as much from everybody at work in it, by its level
    taught: 1.25, // times as much from somebody who went to School, where food, water, power or scrap is made
    openWith: 0.5, // a place people go to is open with this share of the jobs in a plain one taken
    starDays: [2, 6, 14, 30], // days at their own trade for the second star, the third, the fourth and the fifth
    market: 0.5, // scrap a day from each person who lives near a Market
    radio: [4, 6, 9, 12, 15], // other silos a Radio Room talks to
  },
  beds: [24, 32, 48, 64, 80],

  // What is near what, in floors up and down. A nice place reaches as many as its level; `far` in data/rooms.js is so many more.
  reach: { noise: 1 },

  // The level of Homes is not bought: 1, and 1 more for each different nice place that reaches them, and 1 less for a noisy neighbor.
  homes: { up: 2, down: 4, scaffold: 1 }, // mornings in a row it has been so before they grow, or go back; and parts of a day it takes

  // How nice it is at home, from 0 to 100: a sum, and the page of the Homes shows it.
  comfort: {
    start: 50, lamp: 10, noise: -10, // for each nice place, and for noise: what either is worth as a level
    hungry: -30, thirsty: -30, worst: 0.2, little: -5, // when this share of the people goes without; less for fewer, and at least this
    dark: -15, cook: 5,
    homeless: 10, // how somebody with no bed feels
    happy: 70, unhappy: 40, // from here on, and below here: a home, and the silo as a whole
    lovely: 90, // the silo as a whole, from here on: that is told far and wide
  },

  // The bars at the top: when one is full, tight or short.
  needs: {
    full: 1.25, // times what is needed fills the bar
    bedsLow: 4, bedsShare: 0.06, spare: 1.1, powerLow: 3,
    idle: 0.05, // of the workers with nothing to do, and there should be more places to work
    safe: 1.15, // times the raiders: how strong people see to it by themselves that the Gate is. You would most likely hold then
    hands: 0.7, // of those who come to live here are old enough to work, as good as always
    guards: 30, // people to each Barracks, at the least, that Safety asks for
    leave: 0, // days of scrap that an arrow for what would only be more leaves in the stores
    lean: 5, // fewer days of scrap than this lie about, and one more Scrapyard is never wrong
    yards: 5, // with fewer Scrapyards than this neither
    plenty: 10, // with so many days of scrap in the stores more of it is no use to anybody: no arrow for a Scrapyard, and nothing from friends
    jobs: 6, // more open jobs than this, and nobody would be there for a second squad
    worth: 0.1, // of those with nothing to do have to find work in a better place, or it is not worth a word
    near: 0.25, // of the people live out of reach of a kind of nice place, and it is worth a word
  },

  // People find their own homes and jobs, a few of them in each part of the day.
  moving: {
    spare: 1.1, // food, water and power: this much more than is needed, and nobody else is called in for it
    plenty: 1.35, // past this, whoever can be spared does something else
    scrap: 3, // so many work in the Scrapyards before the squads are more than four: without scrap nothing gets better again
    jobs: [2, 0.04], // at most so many change their work in a part of a day: this many, and this share of everybody
    homes: [1, 0.02], // households that move
    better: 10, // a home has to be this much better to be worth the move
    swapFor: 2, // this many more stars, and somebody takes the place of somebody
  },

  stores: { start: 240 },

  // The one place that makes coils (data/rooms.js), and the raids they come from (raids.js).
  workshop: {
    days: [5, 4, 3, 2, 1], // for a coil, by its level
    night: 600, // scrap for one more, as often a day as the Workshop has levels
  },

  people: {
    start: 20,
    startChildren: 4, startOld: [64, 68], startEducated: 3, // the first two are old, and the next three went to School: enough for one place of the third level
    arrive: [18, 58], // how old those who come are, but for children and the old
    full: 500, // as many as one silo can look after: no more babies
    keep: 20, // of those places are kept for children: no group comes to them
    worksFrom: 16, // a child grows up on this birthday
    hurtDays: 4, // days in bed; fewer with a Clinic, by its level, and a day less with the Surgeon
    clinic: [1, 1.5, 2, 2.5, 3],

    // Not enough food or water. Days it has been so, counted from the first.
    hungryFrom: 1, // the mood falls
    leaveFrom: 3, leaveShare: 0.05, // so many leave each morning
    dieFrom: 6, // and somebody dies each morning
    leavesFrom: 12, // an unhappy silo of at least this many loses one a day

    // A group at the Gate. Nobody comes in without a yes, and nobody minds a no.
    // The mornings of the first and the second. Days between the others, until day `early` and after it. How many: some, and a share of the people here, more or less; the least and the most.
    // `word`: word gets round, so it is as many times that, by the mood here: Unhappy, Fine, Happy, and from comfort.lovely on.
    // Parts of a day they wait, and those from somewhere else: another silo, the radio, the train.
    group: { first: [2, 4], every: [3, 4], early: 20, base: 4, share: 0.035, spread: [0.8, 1.2], least: 4, most: 20, word: [0.5, 2 / 3, 1, 1.2], waits: 8, guestsWait: 16, somebody: 0.5, somebodyStars: 3, family: 0.4 }, // from another silo: how often one of them is somebody, how good they are, and how often it is a big family if there is one
    visitorStars: [[1, 60], [2, 30], [3, 10]], // stars, and how many in 100 have that many
    visitorAge: [19, 48], visitorOld: [61, 68], oldIn: 1 / 16, educatedIn: 1 / 16, // of those who come are over 60, and went to School
    childIn: 1 / 3, // of a group are children
    trades: { growing: 5, machines: 5, fighting: 3, science: 2, medicine: 1 }, // how often somebody is good at each
    wanted: 2, // how much likelier for each open job in it that nobody good has taken, as a share of all the open jobs
    grownAge: 18, // how old they are from then on

    // A life. Children are quick, and the grown-ups take their time.
    grownIn: 32, // parts of a day from the cradle to the first day at work
    grownSooner: 4, // fewer, with the First of Ours about
    yearIn: 12, // parts of a day to a year, for everybody who is grown up
    gettingOn: 55, rests: 70, // called Getting on; and Old: no more work and no squad
    dies: [[72, 0.03], [78, 0.08], [84, 0.2]], diesMost: 3, // of old age, each morning from that age on; and never more of them than this in one
    told: 3, // the first so many are each told at once

    // A baby, for each couple in each day, by the level of their Homes. Only with a free bed, and food and water to spare.
    baby: { each: [0.01, 0.015, 0.02, 0.025, 0.03], after: 0.5, spare: 2, first: [8, 15] }, // `after`: when somebody died of old age and one couple hopes for a child; `spare`: more people there must be food and water for; and the first of all is not left to luck: it comes in one of these parts of a silo's life, or as soon after as a couple can have one
    parentsTo: 46, childrenEach: 3, apart: 4, // how old they may be, how many they have, and years between them: a child's are quick
    // Two single people who meet: at work, at home, or wherever people go in the evening.
    pair: { share: 0.03, music: 2, years: 15 }, // of the single people in each evening, this many times as many where a Music hall reaches, and never so many years apart
    pairAfter: 1, // days they have to have been here
  },

  legends: {
    gap: 3, // days between one and the next
    yard: 30, stoke: 10, door: 10, lock: 40, map: 100, study: 1, // what each adds: data/legends.js says it in words
  },

  // What has happened lately, in every home.
  mood: { death: -4, deathMost: -12, deathDays: 3, won: 6, wonDays: 3, lost: -10, home: 3, homeDays: 2, train: 3, trainDays: 3 }, // home: a squad brought a treasure; train: the first one

  thieves: { from: 8, chance: 0.01, gap: 3, takes: 0.5, staysFor: 3 }, // the first day; chance each morning for every floor that is not finished upstairs; days from one to the next; scrap for each person here; days before they move on

  questions: { from: 6, every: 5, waits: 2, again: 24, size: 40, little: 4 }, // days; and the people an amount of scrap in data/questions.js is meant for: it grows with the silo. A mood of less than `little` makes people "a little happier"

  // Easier or harder changes three things only: raiders and what they do, the scrap you start with, and how long people put up with being hungry.
  difficulty: {
    calm: { raid: 0.6, stores: 1.4, dies: 0, wrecks: 1, short: 2 }, // raiders wreck no more floors than this
    standard: { raid: 1, stores: 1, dies: 1, short: 1 },
    hard: { raid: 1.3, stores: 0.8, dies: 1.3, short: 1 }, // so that in the first 60 days they get in about 4, 10 and 22 times in 100, if somebody sees to the Gate
  },

  // ------------------------------------------------- what is on the glass ---
  screen: {
    newsMs: 6000, newsHurryMs: 4000, // a line of news stays up, and less long when one that matters waits behind it
    newsGapMs: 60000, // and there is at most one of the ordinary ones in this long
    newsOldMs: 90000, // an ordinary one that has waited this long is only in Today
    firstBabies: 3, // so many of them are each told at once, by name
    updateMs: 1800000, // at most this often does it look for a new version of itself
    takeOverMs: 40000, // and one that is ready is asked this often to take over, while the title is up: some browsers let the one in use go only after half a minute with nothing to do
    titleSoon: 3, // lines about what comes next, behind the door
    rollMs: 800, rollEachMs: 60, rollMostMs: 2600, // a number at the top runs to its new value: people are counted in, so many a moment
    undoMs: 12000, // Undo stands at the thumb for so long, and a line with a button of its own stays as long
    saidMs: 6000, // "The Farm is level 2." stays on the card
    newDays: 4, // until this day the face of whoever is at the Gate says so in words too
    cueMs: 5000, // the same moment makes its sound again after this long at the soonest
    helloMs: 9000, helloLostMs: 1500, // what somebody says hangs over their head, and goes when they have been out of sight
    shellMs: 200, // how often the clock's own bits are looked at
  },

  feel: {
    bayWidth: 138, // css pixels across one bay when standing close
    signScale: 1.35, // css pixels per world unit above which rooms get words on them
    tapBox: 44,
    zoomMs: 340, // stepping back or in
    leastClose: 1.6, // two taps go at least this much nearer, on a wide screen too
    nearlyWhole: 1.15, // a pinch that ends this near to whole floors goes all the way
    tapMs: 600, // a finger down for longer than this meant something else
    doubleMs: 230, // how long a tap waits for a second one, which goes close or steps back
    doublePx: 40,
    pressMs: 420, // the floor under a tap lights up this long
    dragAfter: 8, // css pixels a finger moves on the depth strip before the silo goes with it
    twiceMs: 400, // two taps this close together, in one spot, press one thing and not whatever the first one opened
    twicePx: 24,
    strayMs: 600, // a sheet that opens by itself takes no taps for this long
    steadyMs: 350, // an arrow on a floor has to have been in its place for this long before it can be pressed: a thumb may have been on its way to something else
    holdMs: 280, // a finger held on somebody this long picks them up
    carryEdge: 64, // holding them this near an edge scrolls the silo
    carryScroll: 0.16, // world units per ms
    focusAt: 0.25, // how far down the glass a room it is sent to ends up: a sheet may cover the lower 60%
    levelAt: 0.42, // and a whole floor
    lastAt: 0.2, // and the bottom of the last floor there is, at the highest
    below: 2, // sealed floors to be seen under the last open one, no more
    rockBeside: 48, // world units of rock to be seen beside the silo, close up: enough to have the last bay in the middle
    peek: 38, // world units of sky left showing above floor 1
  },

  render: {
    // ---- the measures of the drawing: world units, and one bay is 64 ----
    floorWidth: 384, // 6 bays
    slotWidth: 64,
    floorHeight: 48,
    roomTop: 2, // the slab above a room's picture
    roomHeight: 44, // the picture itself; two more units of slab below it
    stairWidth: 26, // over the wall between bays 3 and 4, in front of the rooms (tools/art3d/stair.py)
    personHeight: 24, // a grown adult standing at the glass
    maxZoom: 3, // times a whole floor across the screen
    leastScale: 0.42, mostScale: 1.6, // css pixels to a world unit with whole floors on the glass: a tablet has rock at the sides

    // ---- children, by their age in years: a year is a minute ----
    growing: {
      crawls: 1, stands: 2.5, teen: 13, grown: 18, // in a cot until the first, then on hands and knees, then walking
      ownHair: 4, // before that there is not enough of it to tell
      longTrousers: 10,
      crawlSpeed: 5, // world units a second
      // [age, share of a grown adult's]: how tall they are altogether, and how much of that is head and leg.
      height: [[0, 0.4], [2, 0.5], [4, 0.6], [8, 0.74], [12, 0.88], [15, 0.97], [18, 1]],
      head: [[0, 1.5], [3, 1.42], [8, 1.22], [13, 1.08], [18, 1]],
      legs: [[0, 0.6], [3, 0.7], [8, 0.84], [13, 0.96], [18, 1]],
    },

    // ---- the people: where everybody goes, and how fast ----
    // Seconds here are the time people live in, which never runs at more than time.lifeSpeed, and distances are world units.
    maxSpritesPerFrame: 400,
    door: { at: 264, waveEvery: 6, waveFor: 1.9, tap: 13 }, // one of the few, waiting to be let in: where in the Gate, and a wave now and then
    crowd: {
      // On a floor.
      speed: 21, childSpeed: 29, hurtSpeed: 11, own: 0.18, // a second; and each is up to this much quicker or slower than that
      stride: 13, // ground covered by two steps
      rows: [45.6, 43.6], lanes: 1.3, // where feet go: the front of the floor and a little behind it, and how far apart people walk
      steps: 5, turnIn: 9, // higher than this is climbed; and this near to it they turn towards a place that is further back
      elbow: 10.5, squeeze: 8.6, apart: 7, chat: 10.5, earshot: 24, lineGap: 9.5, // from one person to the next: standing, in a crush, at the least, talking, still within hearing, in a line
      visitors: 30, // the most places on a storey for people who do not work there
      bedside: { x: 10, y: 8 }, bed: { x: 1.6, y: 2.3 }, // nearer than that to a bed is in front of it; and from the outside of a bed to the inside
      // On the stair. One turn is one storey.
      floorSeconds: 2, tripSeconds: 26, quickest: 0.95, // a storey at an easy pace; a long way is hurried to take about this; and nobody is quicker
      gap: 0.15, radius: [5, 7], strides: 4, stairSize: 0.92, // between two going the same way, in storeys; how far from the pole they go up and down
      unseen: 3, fastest: 3.1, // times as quick where nobody is looking, and still less than a step from one frame to the next
      // Passing somebody.
      meet: { near: 0.45, across: 30, friendsStop: 0.5, stop: 0.07, stopHere: 0.5, nod: 0.35, hailFor: 0.9 }, // how near, on the stair and along a floor; and the share who stop: friends, strangers on the stair, and on a level
      word: { near: 72, beside: 48, waits: 9, lasts: [4, 8], again: 40 }, // a word: how far off the stair, or from where they met on a floor, and how long
      // How long people stay as they are.
      atPost: [9, 20], offPost: [4, 9], getUp: 0.55, crated: 0.3, crates: ['hydroponics', 'water_reclaimer', 'recycling', 'generator_hall', 'market', 'cafeteria', 'park'],
      stayFor: [9, 24], childStays: [2.5, 8], dances: [14, 30], served: 3.2, linger: 0.55, nurses: 0.4,
      turn: 3.4, // talking, before it is somebody else's turn
      // The day, as shares of a part of it. Each has their own time between the two.
      partSeconds: 60,
      day: {
        wake: [0, 0.1], breakfast: 0.12, atWork: [0.3, 0.85], aFloor: 0.04, // when they are at work by, and how much sooner they leave for each floor between
        toSchool: [0.12, 0.3], schoolOut: [0.7, 0.9], schoolAge: 4,
        lunchers: 0.45, lunch: [0.04, 0.42], lunchFor: 0.42, outByDay: 0.65, outByRound: 0.85,
        errands: { share: 0.3, patrols: 0.6, from: [0.02, 0.62], lasts: 0.32, floors: 5 }, // of those at work at midday: business on another floor, and guards looking round
        offWork: [0, 0.42], openLate: 0.35, shutAt: [0.82, 0.98], // and the places people go in the evening open later, and shut later
        friends: 0.6, friendsNear: 6,
        farther: { floors: 6, share: 0.3 }, // with nothing near home, some go this much further for it
        toBed: [0.02, 0.32], late: 0.08, lateTo: [0.45, 0.85], watch: ['generator_hall', 'water_reclaimer', 'barracks', 'clinic'],
        gardeners: 3, gardenFrom: 3, // to a Park, and from how many floors off
        benchNear: 8, benchTo: [0.6, 1], // the old go that far for a bench in one, and sit there until then at midday
      },
      // Rounds, for when the clock is too fast to walk by: seconds at home, at work, and somewhere nice.
      legs: [[18, 40], [34, 62], [20, 40]], catchUp: 9, heldFor: 4,
      crew: { most: 6, least: 3, lent: 2, keeps: 3, room: 50, clear: 9 }, hurry: 1.7, // how many one place lends and keeps; how far apart the doors of a cut are before they go down into it, and how near them they stand
      ladder: { wide: 5, rung: 4, on: 4 }, // down into the cut; and how quickly somebody is on it, per second
      movers: { age: 7, packs: 2.6 }, // who carries a box, and how long it takes to fill one
      gate: { door: 96, apart: 0.8 }, // the big door, and one after another
      fade: 0.45, griefFor: 90,
      thinkEvery: 0.5, step: 0.1, warmUp: 14, warmStep: 0.2, leap: 0.4, away: 1.5, // how the crowd is stepped; how far the clock has to leap for it to be made again from the timetable; and after a while behind a page they go on from there
    },
    // A name, a star, a heart or a sparkle over a head. Real milliseconds.
    moments: { atOnce: 3, waiting: 10, waitMs: 60000, gapMs: 450, nameMs: 2000, starMs: 4200, heartMs: 3200, jumpMs: 2200 },

    // What somebody has on their mind, in a small bubble over their head. Real milliseconds.
    thoughts: { atOnce: 3, everyMs: 1500, lastsMs: 2600, againMs: 24000 },

    raidersAt: 1.5, // in parts of the day: they gather from the middle of the afternoon
    doorLamp: { size: 34, end: 24, apart: 22 }, // for somebody old: how big the lamp is, how far from the door at the end of the floor, and from the next one
    maxDeathMarks: 6, // graves waiting to be tapped, newest first. Clearing one brings the next up
    deathMarkTapRadius: 14, // world units, bigger than the drawing so a thumb can hit it
    citizenTapMargin: 2, // more, and somebody in the middle of a room takes every tap meant for the room

    // ---- the camera ----
    cameraLerp: 0.18,
    // Letting go mid-drag coasts. Speeds are world units a millisecond, smoothed over the last few moves.
    flingVelocitySmoothing: 0.35,
    flingStaleMs: 90, // a finger that came to rest this long before lifting coasts nothing
    flingMinVelocity: 0.02,
    flingDecayPerMs: 0.995,

    // ---- the strip down the left edge, css pixels ----
    gauge: {
      most: 26, // for one open floor, when there are few of them
      least: 3, // and for a sealed one, at the least
      pad: 7, side: 3,
      dot: 3.4, // half of a red one
      easeMs: 260,
    },
    gaugeFocusMs: 2200, // a bracket round the floor you were just sent to

    // ---- keeping up ----
    // A phone that cannot draws at two dots to the point and not three, unless
    // that turns out not to help (a phone saving power runs at half speed).
    slowFrameMs: 25,
    slowFrameWindow: 150, // frames watched before deciding
    roomPictureBytes: 72e6, // decoded room pictures held in memory
    people: { wholeUnder: 80, bytes: 50e6, idleMs: 15000, newAFrame: 1.5 }, // device pixels tall, under which somebody is one picture and not live limbs; what those may take up; how long one nobody has drawn is kept; and the milliseconds a frame may spend making more
    menuPictureBytes: 16e6, // and pictures the menus have drawn and may want again
    artWaitMs: 1500, // longest the title waits for pictures and fonts
    artRetryMs: 4000, // before a picture that did not arrive is asked for again

    // ---- light, particles and the numbers that rise off a room ----
    flickerAmplitude: 0.06,
    flickerSpeed: 0.9,
    fx: {
      maxParticles: 260,
      maxFloats: 24,
      paidAtOnce: 6, // rooms that show what they made, each part of the day
      floatMs: 1900, // how long a "+14" stays up
      floatRise: 9, // world units it climbs, from head height to the ceiling
      newsMs: 2500, newsRise: 24, newsPx: 27, // the same for "Feeds 63 → 96", and how large that is
      flyMs: 1000, // a heart on its way from one floor to another
      lightUpMs: 1100, // a lamp catching after the power was out
      restoredMs: 2600, // and the longer moment for a room just lit
      lampStepMs: 140, // one flicker of a lamp catching; three a second at most
      burst: 26, // sparks when a room comes on
      standbyLamp: 0.35, // lit, and nobody in it
      homesAtNight: 0.3, // how much of the light goes out in Homes at night
      gloom: 0.6, // how much of the dark of a place with no power falls on whoever is on it
    },
    light: {
      rushFrom: 5, heldAt: 1.2, easeMs: 900, // from this speed up the sky stays at the middle of the day; and how it gets there
      indoors: 0.26, byNight: 0.52, // how much of the light outside is felt on the floors, by day and in the dead of night
    },
    // ---- a place being thought about: plan.js ----
    plan: {
      veil: 0.62, // how far the rest of the silo steps back
      fadeMs: 240, glideMs: 90, // coming and going, and following the finger to another floor
      markMs: 110, stepMs: 55, // a heart coming up, and how much later on each floor further off
      waveSeconds: 2.6, // the warmth going out from it, once
      sidePx: 15, // css pixels kept free for the bracket
    },
    // ---- the crew, and what is finished ----
    works: {
      gapFrom: 12, // world units from the stair to each door when the crew starts to cut
      dust: 3, sparks: 7, // a second, on each storey being worked on
      ring: 30, // puffs of dust when something is done
      blocks: 24, // a storey goes up in so many pieces
      nameAt: 0.12, // how far through it the name comes up
      thanksAfter: 1900, thanksEach: 170, // then what has become more, and a heart for each Homes it is nice for, each a little later
      apart: 450, // between the beginnings of two such moments
      loadMs: 1500, // and so long it waits for its pictures, when a floor has just come onto the glass
      better: { // a place a level better: what happens when, in ms from the first of them
        dips: 300, low: 0.55, // the lamps are down, and how dark that is
        there: 620, stroke: 430, sparks: 9, // the crew is at work, one stroke of a hammer after another, with so many sparks from each
        light: [1500, 2550], band: 80, // it sets out from the stair, and is past the walls; and how wide it is
        sheets: [260, 620], // so long after it the dust sheets come off, and how long one takes
        catches: [2450, 3250], lamps: 8, // along a storey that has just been finished
        front: [1550, 3150], runs: [2950, 4200], // the brass goes up, and lights run round it
        hearts: 2300, comes: 1250, // when the first heart is at the Homes it goes to, and when it is at Homes that grow
        leaves: 3350, sign: 3300, ring: 700, // the crew goes, the number on the sign changes, and the ring round it
      },
      showMs: { built: 3200, mended: 2400, raised: 4200, moved: 300 },
      waitMs: 120000, // something finished off the glass waits this long to be looked at
      fightWaits: 2000, // and so long at the most the page of a fight waits for what is just being shown
    },
  },
};

/** Time, worked out once. */
export const TIME = {
  ticksPerCycle: BAL.time.TICKS_PER_CYCLE,
  cyclesPerDay: BAL.time.CYCLES_PER_DAY,
};
