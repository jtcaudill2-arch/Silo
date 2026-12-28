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
    diaryDays: 30, // mornings kept to look back on
    historyLines: 12, // things remembered on a person's page
  },

  time: {
    TICK_MS: 1000,
    TICKS_PER_CYCLE: 60, // a part of the day: morning, afternoon, evening, night
    CYCLES_PER_DAY: 4, // so a day is four minutes, and it stops every morning
    DAYS_PER_YEAR: 24, // how fast people age
    maxFrameMs: 250, // a page that was asleep hands back one enormous frame; none of it was played
    skipSpeed: 8, // "Skip to morning": the longest day over in half a minute
    firstDaySpeed: 4, // the first day is over in one minute
    lifeSpeed: 2, // people never walk faster than this, however fast the clock runs
    waitAfterMs: 1200, // the clock starts again this long after a sheet closes
  },

  // ------------------------------------------------------------ the silo ---
  silo: {
    totalFloors: 144,
    slotsPerFloor: 6,
    startFloors: 3,
    refitShifts: 1,
    tiers: [
      { id: 'upper', name: 'Upper levels', from: 1, to: 20 },
      { id: 'mids', name: 'Middle levels', from: 21, to: 48 },
      { id: 'deeps', name: 'Deep levels', from: 49, to: 100 },
      { id: 'foundations', name: 'Foundations', from: 101, to: 144 },
    ],
    // How far down each piece of research lets you go.
    depth: { start: 10, dig_1: 20, dig_2: 48, dig_3: 100, dig_4: 144 },
    digShifts: [[10, 1], [48, 2], [144, 4]], // [down to this level, parts of a day]
  },

  // What a thing costs, in scrap. There is no other price in the game.
  cost: {
    levelTimes: 10, // opening level 7 is 70
    lightPerBay: 20, // levels 1 to 10
    lightDeeper: 10, // more for each ten levels below that
    refitExtraPerBay: 10,
    rankPerBay: { 2: 60, 3: 150 },
    mendPerBay: 10,
  },

  // Two people work in each bay. A room does its rate for each person in it, and
  // half as much again for each who is good at it. A friendly room next door is
  // worth one more person, and each rank is worth one more in every bay.
  work: { talent: 0.5, hungry: 0.5, flatRank: { 1: 0, 2: 0.5, 3: 1 } },

  stores: {
    start: { food: 60, water: 60, scrap: 100, medicine: 10 },
    base: 200, // held with no store room at all
    lowScrap: 40, // under this, with none being made, and the card says so
    lowDays: 3, // this near to empty and the number turns red
  },

  people: {
    start: 20,
    startChildren: 4,
    worksFrom: 16,
    bedsPerBay: 6,
    arrive: { Happy: [2, 4], Fine: [1, 3] }, // how many walk in at once
    arriveEvery: 2, // mornings
    hurtDays: 3, // days in bed with one medicine a day
    healsAlone: 3, // with no medicine they still mend, but only every so many days
    hungryDeathFrom: 3, // mornings with none before somebody dies, one each morning after that
    thirstyDeathFrom: 2,
    oldAge: 78,
    oldAgeChance: 0.2, // each birthday past that
    childFrom: 20, // no babies in a silo smaller than this
    childChance: 0.05, // each morning, with a bed free and nobody unhappy
  },

  mood: {
    start: 50, happy: 65, unhappy: 35,
    canteen: 20, hungry: -30, thirsty: -30, noBed: -2, noBedMost: -20,
    death: -8, deathDays: 3, won: 6, wonDays: 3, lost: -10, thief: -4,
    from: 14, // people care about hot meals once the silo is this many days old
  },

  // Strength is a sum too: ten for each person, and what they carry on top.
  fight: {
    person: 10, talent: 5, friend: 2, perWin: 1, mostWins: 5,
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
    strength: [24, 38, 52, 70, 90, 110, 130], more: 20,
    spread: 0.1,
    takeShare: 0.25, takeMost: 150, // of the food and scrap, if they get in
    payPer: 1.5, payRound: 10, // scrap for each point of their strength to make them go away
    from: { near: 4, far: 8 }, // raids beaten before the harder silos start to come
  },

  // Outside. A trip is a walk, one fight, and what they can carry home.
  outside: {
    places: {
      near: { days: 1, strength: [18, 34], eachTrip: 2, haul: { scrap: [60, 120] }, joins: 0.35 },
      waste: { days: 2, strength: [60, 90], haul: { scrap: [180, 280], medicine: [5, 15] }, joins: 0.35, needs: 'fight_2' },
      scar: { days: 3, strength: [130, 170], haul: { scrap: [350, 500] }, pages: 1, joins: 0, needs: 'fight_4' },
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

  thieves: { from: 22, perDark: 0.05, most: 0.4, gap: 5, roomsEach: 12, max: 3, takes: 10, searchFor: 8 },
  lodgers: { fromLevel: 11, fromDay: 24, chance: 0.22, strength: [20, 1.6], count: [3, 6] }, // strength: at least, and for each level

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
    rollMs: 800, // a number at the top runs to its new value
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

    // ---- how many people are drawn ----
    // Every resident of a level would be a wall of overlapping heads; a handful, well spaced, says busy better.
    maxSpritesPerFrame: 400,
    maxCitizensPerRoom: 8, // at work
    maxIdleCitizensPerRoom: 12,
    idlePerBay: 5, // people with nothing to do drawn to a bay before it is a crush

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
  daysPerYear: BAL.time.DAYS_PER_YEAR,
};

export default BAL;
