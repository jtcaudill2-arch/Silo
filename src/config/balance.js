/**
 * balance.js: every tunable number in Deepwater.
 *
 * The rules are meant to be done in the head: small whole numbers, all of them
 * for one day, and bonuses that are added, never multiplied. If a number
 * changes how the game plays, it lives here and nowhere else.
 */

export const BAL = {
  meta: {
    saveSlots: 3,
    autosaveEveryTicks: 15,
    saveSoonMs: 1000, // how long after a fight, an answer or a purchase
    saveAnswerMs: 5000, // how long the database may take before it is asked again on a new connection
    diaryDays: 30, // days kept to look back on
    newsADay: 24, // lines kept for one of them
    historyLines: 12, // things remembered on a person's page
  },

  time: {
    TICK_MS: 1000,
    TICKS_PER_CYCLE: 60, // a part of the day: morning, afternoon, evening, night
    CYCLES_PER_DAY: 4, // so a day is four minutes, and the next one follows straight on
    maxFrameMs: 250, // a page that was asleep hands back one enormous frame; none of it was played
    skipSpeed: 8, // "Skip ahead", to the next thing that is certain to happen
    awayMs: 360000, // nobody has touched the glass for this long: the clock waits for them
    lifeSpeed: 2, // people never walk faster than this, however fast the clock runs
    waitAfterMs: 1200, // the clock starts again this long after a sheet closes
  },

  // ------------------------------------------------------------ the silo ---
  silo: {
    totalFloors: 144,
    slotsPerFloor: 6,
    startFloors: 3,
    refitShifts: 1,
    // Every door has something behind it that is yours at once: people asleep, or else one of the finds, in these shares.
    asleep: { chance: 0.45, count: [2, 3] },
    finds: { scrap: 5, stores: 3, medicine: 2 },
    tiers: [
      { id: 'upper', name: 'Upper levels', from: 1, to: 20 },
      { id: 'mids', name: 'Middle levels', from: 21, to: 48 },
      { id: 'deeps', name: 'Deep levels', from: 49, to: 100 },
      { id: 'foundations', name: 'Foundations', from: 101, to: 144 },
    ],
    // How far down each piece of research lets you go.
    depth: { start: 10, dig_1: 20, dig_2: 48, dig_3: 100, dig_4: 144 },
    digShifts: [[10, 1], [20, 2], [144, 4]], // [down to this level, parts of a day]
  },

  // What a thing costs, in scrap. There is no other price in the game.
  cost: {
    // A door is twice its level times itself, to the nearest 10: level 5 is 50, level 10 is 200, level 20 is 800. Below that, 100 more each.
    levelSquare: 2, levelTo: 20, levelThen: 100,
    refitPerBay: 20,
    rankPerBay: { 2: 60, 3: 150 },
    mendPerBay: 10,
  },

  // Two people work in each bay. Each does the room's rate, and the rate again
  // for every star if it is the thing they are good at. Each rank above the
  // first is one more share for everybody who works there.
  work: {
    flatRank: { 1: 0, 2: 0.5, 3: 1 }, // rooms nobody works in: this much more
    starDays: [2, 6, 14, 30], // days at their own trade for the second star, the third, the fourth and the fifth
  },

  // Best spots. Food, water and power should each make what is used, this much more, and one more for every so many people.
  spots: {
    spare: 2, perPeople: 10,
    plenty: 12, // past this much more, whoever can be spared does something else
    guards: 1.1, // how much stronger than the raiders is enough
    gapsForDoor: 3, // with more empty places than this, the card does not suggest another door, unless there are people asleep behind it
    looks: 8, // times one press goes over it, until nobody would move
    swapFor: 2, // this many more stars, and somebody in the wrong job takes the place of somebody in the right one
    // Where somebody new goes by themselves: the empty place with the most points.
    first: { short: 100, enough: -30, star: 10, door: 13, empty: 5, order: 0.1 },
  },

  stores: {
    start: { food: 60, water: 60, scrap: 120, medicine: 10 },
    base: 200, // held with no store room at all
    found: 200, // behind the old goals board, once, by a silo from before people had stars
    lowScrap: 40, // under this, with none being made, and the card says so
    lowDays: 3, // this near to empty and the number turns red
  },

  people: {
    start: 20,
    startChildren: 4,
    worksFrom: 16,
    bedsPerBay: 6,
    hurtDays: 3, // days in bed with one medicine a day
    healsAlone: 3, // with no medicine they still mend, but only every so many days
    hungryDeathFrom: 3, // mornings with none before somebody dies, one each morning after that
    thirstyDeathFrom: 2,
    leavesFrom: 6, // an unhappy silo of at least this many loses one a day

    // Who comes to the door: one person, every so many mornings, with a bed free and food and water to spare.
    visitEvery: 2, visitRadio: 1, // or every day, with somebody in a Radio Room
    visitSpare: 1,
    visitorStars: [[1, 60], [2, 30], [3, 10]], // stars, and how many in 100 have that many; one more in a happy silo
    visitorAge: [19, 48],
    trades: { growing: 5, machines: 5, fighting: 4, science: 4, medicine: 2 }, // how often somebody is good at each: about as often as there is work for it
    wanted: { none: 0.25, some: 1, place: 2 }, // somebody new is likelier to be good at what there is work for: no room for it at all, a room, and for each place with nobody good at it
    wantedTo: 10, // and at food, water or power only while there is no more than this to spare
    grownAge: 18, // how old they are from then on

    // Children and families.
    grownIn: 16, // parts of a day from the cradle to the first day at work: a year a minute
    grownSooner: 4, // less, with the First of Ours about
    homeFor: 4, // parts of a day a couple stays at home
    atHome: 1, // couples at a time
    childrenEach: 2,
    pairEvery: 4, // days between two people falling for each other
    pairAfter: 5, // and they have to have been here this long
  },

  legends: {
    gap: 3, // days between one and the next
    waits: 4, // parts of a day they stand at the door before they come in by themselves
    yard: 10, stoke: 10, door: 40, lock: 150, meals: 40, map: 60, study: 6, swap: 20, // what each adds: data/legends.js says it in words
  },

  mood: {
    start: 50, happy: 65, unhappy: 35,
    canteen: 20, hungry: -30, thirsty: -30, noBed: -2, noBedMost: -20,
    death: -8, deathDays: 3, won: 6, wonDays: 3, lost: -10, thief: -4,
    from: 14, // people care about hot meals once the silo is this many days old
  },

  // Strength is a sum too: five for each person, five for each star in a fight, and what they carry on top.
  fight: {
    person: 5, star: 5, perWin: 1, mostWins: 5,
    guns: { 0: 0, 1: 5, 2: 10, 3: 20 }, // pipe guns; then what an Armory gives; then research
    right: 1.4, // the plan that suits them makes us this much stronger
    safe: 0.5, // holding the line: this share of the usual people hurt
    steep: 5.2, // how sharply the stronger side wins: twice as strong is 97 in 100
    // Of those who fought, how many are hurt: [least, most] of them, times how close it was.
    hurtWon: [0.2, 0.7], hurtLost: [0.5, 1],
    diesWon: 0.05, diesLost: 0.25, // each hurt person, on Standard
    pullOutHurt: 0.35, // of those who would still have been hurt, when they are pulled out
    seconds: { easy: 8, close: 20 }, // a fight that is never in doubt, and one that is
    mostShown: 14, shotEvery: [0.16, 0.42], flee: 0.35,
  },

  raids: {
    firstWarning: 7, // the morning; they come on the evening of the day after
    every: 6, // days from one to the next
    // How strong the next one is, by how many have been beaten. Losing never makes it worse.
    strength: [30, 80, 170, 300, 450, 650, 850], more: 200,
    spread: 0.1,
    carried: 1.1, // a fight that was on when an older silo is brought over: they are at most this many times as strong as us
    takeShare: 0.25, takeMost: 150, // of the food and scrap, if they get in
    payPer: 1.5, payRound: 10, // scrap for each point of their strength to make them go away
    from: { near: 4, far: 8 }, // raids beaten before the harder silos start to come
  },

  // Outside. A trip is a walk, one fight, and what they can carry home.
  outside: {
    places: {
      near: { days: 1, strength: [18, 34], eachTrip: 3, haul: { scrap: [60, 120] }, joins: 0.35 },
      waste: { days: 2, strength: [120, 180], haul: { scrap: [180, 280], medicine: [5, 15] }, joins: 0.35, needs: 'fight_2' },
      scar: { days: 3, strength: [260, 340], haul: { scrap: [350, 500] }, pages: 1, joins: 0, needs: 'fight_4' },
    },
    silo: { days: 1, robShare: 0.6, haul: [80, 200], takenGives: 15 },
  },

  silos: {
    friend: 40, enemy: -40, // liking, from -100 to 100
    trade: 5, gift: 15, rob: -60, take: -100, robOthers: -5, takeOthers: -15,
    give: 40, get: 60, friendGet: 80, giftCost: 50,
    friendSends: 0.15, friendGift: 30, // a morning; what they send
    toWin: { friends: 8, taken: 3 },
  },

  thieves: { from: 22, chance: 0.15, gap: 5, takes: 10, searchFor: 8 },
  lodgers: { fromLevel: 11, fromDay: 24, chance: 0.22, strength: [20, 4], count: [3, 6], saidFor: 3 }, // strength: at least, and for each level; days the card puts them before anything else

  lessons: {
    wait: 3, // days a new thing stays on the orange card if nobody takes it up
    everyDayTo: 5, // one a day at first, and after that never two days running
    gap: 2,
  },

  questions: { from: 6, every: 2, waits: 2, again: 24 }, // days

  research: { pointsPerDay: 8 }, // one full laboratory works eight points a day

  // Easier or harder changes two things only: raiders, and the first stores.
  difficulty: {
    calm: { raid: 0.7, stores: 1.4, dies: 0.35 },
    standard: { raid: 1, stores: 1, dies: 1 },
    hard: { raid: 1.3, stores: 0.8, dies: 1.3 },
  },

  // ------------------------------------------------- what is on the glass ---
  screen: {
    newsMs: 6000, // a line of news stays on the card
    readMs: 5000, // whatever the orange card has just begun to say is left alone this long
    newsGapMs: 60000, // and there is at most one in this long
    updateMs: 1800000, // at most this often does it look for a new version of itself
    titleSoon: 3, // lines about what comes next, behind the door
    newsWaiting: 3, // more than this and the least of them goes straight to Today
    rollMs: 800, // a number at the top runs to its new value
    undoMs: 12000, // and with Undo beside it, for longer
    saidMs: 6000, // "Done. Food −8 → +16 a day." stays on the card
    shellMs: 200, // how often the clock's own bits are looked at
  },

  feel: {
    bayWidth: 138, // css pixels across one bay when standing close
    signScale: 1.35, // css pixels per world unit above which rooms get words on them
    tapBox: 44,
    zoomMs: 300, // stepping back or in
    dragAfter: 8, // css pixels a finger moves on the depth strip before the silo goes with it
    twiceMs: 400, // two taps this close together, in one spot, press one thing and not whatever the first one opened
    twicePx: 24,
    strayMs: 600, // a sheet that opens by itself takes no taps for this long
    holdMs: 280, // a finger held on somebody this long picks them up
    carryEdge: 64, // holding them this near an edge scrolls the silo
    carryScroll: 0.16, // world units per ms
    focusAt: 0.25, // how far down the glass a room it is sent to ends up: a sheet may cover the lower 60%
    levelAt: 0.42, // and a level
    peek: 38, // world units of sky left showing above level 1
    pointDim: 0.42, // how dark everything else goes when the card points at something
    pointMs: 260, // how long that takes to come and go
    pointBounce: 6, // css pixels the arrow over it moves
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
    maxZoom: 3, // times the whole silo across the screen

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

    // ---- how many people are drawn ----
    // Every resident of a level would be a wall of overlapping heads; a handful, well spaced, says busy better.
    maxSpritesPerFrame: 400,
    maxCitizensPerRoom: 8, // at work
    maxIdleCitizensPerRoom: 12,
    idlePerBay: 5, // people with nothing to do drawn to a bay before it is a crush
    cotsPerBay: 1,

    // ---- what they do ----
    // A while at one place, across the room, a while at another, and back.
    // Everybody's is a different length within these. Under six seconds at work looks agitated.
    postDwellSeconds: [7, 17],
    idleDwellSeconds: [9, 26],
    childDwellSeconds: [3, 9],
    walkSpeed: 15, // world units a second
    childSpeed: 24, // children run
    strideLength: 13, // ground covered by two steps
    elbowRoom: 12.5, // between two people standing in a room
    talkWithinPx: 26, // two people this near each other may talk
    talkPairFraction: 0.55, // and this many pairs do: every pair looked like a crowd scene
    drillSeconds: 6, // a squad holds its guns up this long, then down
    // The stair: a share of everybody's time is spent on it, going to eat or to bed.
    stairTravellerFraction: 0.1,
    postedTravellerFraction: 0.03, // somebody at work, much less: the rooms are the point
    stairRadius: 6.6, // how far from the pole people walk
    stairStridesPerFloor: 4,
    stairSecondsPerFloor: 4.2,
    stairJourneySeconds: 45, // the longest a trip takes, however far it is

    // ---- somebody new ----
    // One of the few, waiting to be let in: world x, at the end of the Airlock that shows from the stair, and a wave now and then.
    door: { at: 264, waveEvery: 6, waveFor: 1.9, tap: 13 },
    // Walking in when they join. Seconds and world units, of the time people live in.
    comings: {
      atOnce: 12, // the rest are just there
      from: 298, // out of the big door in the Airlock
      speed: 24,
      apart: 0.9, // one after another
      floorSeconds: 1.1, stairSeconds: 11, // a level of the stair, and all of it however deep
      riseSeconds: 1.6, // somebody woken stretches first
      longest: 45, // whatever happens
      staleMs: 9000, // nobody saw them set off, so there is nothing to show
    },
    // A star, a heart or a sparkle over a head. Real milliseconds.
    moments: { atOnce: 3, waiting: 10, waitMs: 60000, gapMs: 450, starMs: 4200, heartMs: 3200, jumpMs: 2200 },

    raidersAt: 1.5, // in parts of the day: they gather from the middle of the afternoon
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

    // ---- the gauge down the left edge ----
    depthGaugeBarHeight: 3,
    gaugeFlagMs: 9000,
    gaugeFocusMs: 2200, // a bracket round the level you were just sent to

    // ---- keeping up ----
    // A phone that cannot draws at two dots to the point and not three, unless
    // that turns out not to help (a phone saving power runs at half speed).
    slowFrameMs: 25,
    slowFrameWindow: 150, // frames watched before deciding
    roomPictureBytes: 72e6, // decoded room pictures held in memory
    menuPictureBytes: 16e6, // and pictures the menus have drawn and may want again
    artWaitMs: 1500, // longest the title waits for pictures and fonts
    artRetryMs: 4000, // before a picture that did not arrive is asked for again

    // ---- light, particles and the numbers that rise off a room ----
    flickerAmplitude: 0.06,
    flickerSpeed: 0.9,
    fx: {
      maxParticles: 160,
      maxFloats: 24,
      paidAtOnce: 6, // rooms that show what they made, each part of the day
      floatMs: 1900, // how long a "+14" stays up
      floatRise: 9, // world units it climbs, from head height to the ceiling
      lightUpMs: 1100, // a lamp catching after the power was out
      restoredMs: 2600, // and the longer moment for a room just lit
      lampStepMs: 140, // one flicker of a lamp catching; three a second at most
      burst: 26, // sparks when a room comes on
      standbyLamp: 0.35, // lit, and nobody in it
      homesAtNight: 0.45, // how much of the light goes out in Homes at night
      nightWash: 0.13, // the blue over every open level in the dead of night
      barWidth: 42, // progress bar, world units
      barTop: 6,
    },
  },

  audio: {},
};

/** Time, worked out once. */
export const TIME = {
  ticksPerCycle: BAL.time.TICKS_PER_CYCLE,
  cyclesPerDay: BAL.time.CYCLES_PER_DAY,
  ticksPerDay: BAL.time.TICKS_PER_CYCLE * BAL.time.CYCLES_PER_DAY,
};

export default BAL;
