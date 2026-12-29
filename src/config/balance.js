/**
 * balance.js: every tunable number in Deepwater.
 *
 * The rules are meant to be done in the head: small whole numbers, all of them
 * for one day, and bonuses that are added, never multiplied. If a number
 * changes how the game plays, it lives here and nowhere else.
 */

export const BAL = {
  meta: {
    nameLength: 18, // of a level, or of the silo
    autosaveEveryTicks: 15,
    saveSoonMs: 1000, // how long after a fight, an answer or a purchase
    saveAnswerMs: 5000, // how long the database may take before it is asked again on a new connection
    diaryDays: 20, // days kept to look back on
    newsADay: 16, // lines kept for one of them
    historyLines: 12, // things remembered on a person's page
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
    totalFloors: 144,
    // What stands on the first levels of a new silo; the three between are open and empty.
    start: { 1: 'airlock', 2: 'residences', 3: 'residences', 7: 'recycling', 8: 'generator_hall' }, startOpen: 8,
    atOnce: 3, // levels opened together, so that there is always a choice of where
    digParts: 1, buildParts: 1, // parts of a day it takes to open them, and to build on one
    ranks: 3,
    together: 3, // so many of a kind can be made better all at once
    // Behind a door there may be something that is yours at once: people asleep, or scrap.
    asleep: { from: 11, chance: 0.05, count: [4, 0.06, 16] }, // at least, and this share of the silo more, and at most
    finds: { chance: 0.2, share: 0.4, sure: [9, 12, 15] }, // of what it cost to open them; and always behind the first three doors
    tiers: [
      { id: 'upper', name: 'Upper levels', from: 1, to: 20 },
      { id: 'mids', name: 'Middle levels', from: 21, to: 48 },
      { id: 'deeps', name: 'Deep levels', from: 49, to: 100 },
      { id: 'foundations', name: 'Foundations', from: 101, to: 144 },
    ],
  },

  // What a thing costs, in scrap. There is no other price in the game.
  cost: {
    level: { each: 10, till: 20, after: 25 }, // to open the next levels: this for each level down, and so much for each one below the twentieth
    more: 0.25, // each further place of the same kind costs this much of its price more
    rank: [1, 4, 12], // times the price of the place (data/rooms.js): to build it, and to make it Better, and Best
    swap: 20, // two levels change places
    mend: 0.5, // of its price
    round: 5,
  },

  // How many people work on a level, by its rank. Each makes what data/rooms.js
  // says, more for every star in their own trade, and more for every rank above the first.
  work: {
    many: [6, 9, 12], few: [4, 6, 8],
    openWith: 0.5, // a place people go to is open with this share of the jobs in a plain one taken
    starDays: [2, 6, 14, 30], // days at their own trade for the second star, the third, the fourth and the fifth
    market: 0.5, // scrap a day from each person who lives near a Market
    radio: [4, 8, 15], // other silos a Radio Room talks to
  },
  beds: [16, 24, 32],
  ranksFrom: [0, 30, 120], // the most people the silo has ever had, for each rank to be on offer
  // One place each time so many have lived here can be made Grand: it reaches further and counts for more, for good.
  grand: { at: [150, 250, 350, 500], reach: 6, nice: 10 },

  // What is near what. Levels up and down.
  reach: { near: 3, noise: 1 },

  // How comfortable a Homes level is, from 0 to 100: a sum, and the page of the level shows it.
  comfort: {
    start: 50, rank: [0, 8, 16], noise: -25,
    hungry: -30, thirsty: -30, worst: 0.2, little: -5, // when this share of the people goes without; less for fewer, and at least this
    dark: -15, cook: 5,
    big: [[100, -5], [200, -10], [350, -15]], // from so many people on, everybody wants this much more of home; it never makes Homes Rough
    homeless: 10, // how somebody with no bed feels
    lovely: 70, rough: 40, // Homes are Lovely from here on, and Rough below here: nobody new moves in, and no babies
    happy: 70, unhappy: 40, // the silo as a whole
  },

  // The bars at the top: when one is full, tight or short.
  needs: {
    full: 1.25, // times what is needed fills the bar
    bedsLow: 4, bedsShare: 0.06, spare: 1.1, powerLow: 3,
    idle: [0.05, 0.2], // of the workers with nothing to do are too many, and far too many
    safe: 1.1, safeLow: 0.85, // times the raiders
    hands: 0.7, // of those who come to live here are old enough to work, as good as always
  },

  // People find their own homes and jobs, a few of them in each part of the day.
  moving: {
    spare: 1.1, // food, water and power: this much more than is needed, and nobody else is called in for it
    plenty: 1.35, // past this, whoever can be spared does something else
    jobs: [2, 0.04], // at most so many change their work in a part of a day: this many, and this share of everybody
    homes: [1, 0.02], // households that move
    better: 10, // a home has to be this much better to be worth the move
    rough: 1, // and so many a day leave Rough homes for any that are not
    swapFor: 2, // this many more stars, and somebody takes the place of somebody
  },

  stores: { start: 240 },

  // A silo from before every level was one place: core/to26.js.
  carried: {
    room: [0.35, 14], work: [0.15, 18], // it is made ready for this share more people than live there, and this many: about what comes in five days. And jobs, more than there are people for
    scrapFor: { food: 0.25, water: 0.25, medicine: 0.75 }, // what is left of each, in scrap: nothing but scrap is kept now
    near: 0.6, // what had been spent on a level is enough for a rank from this share of what it costs
    oneFor: { recycling: 45, park: 40, cafeteria: 90, market: 200, schoolhouse: 200, music_hall: 200, clinic: 300, radio_room: 500 }, // more than one for each so many people, and the others can be turned into something else
    power: 1, // to spare, over what the top bar calls enough
    squad: 1.3, // times the raiders: how strong the squads are to be on the first morning
    squadFor: 12, // people living here to each squad that keeps its name, at least
    yard: 3, // people in a Scrapyard on the first morning, at least
    abed: 0.4, // of the grown-ups may be in bed, and the rest are well again
    few: 10, // with fewer people than this somebody is found asleep, or it would soon be nobody
    group: 4, // days until the first group is at the Gate
    fight: 0.9, // a fight that was on: they are at most this many times as strong as us
    // Where things go, in points: what a level was, for each bay of it; Homes with a noise next door; Homes with nowhere nice near; and each ten of comfort.
    move: { bay: 3, noise: 12, bare: 5, comfort: 1.5 },
    bare: 0.25, // no more than this share of the Homes with nowhere nice near, if there are levels for it
  },

  people: {
    start: 20,
    startChildren: 4,
    full: 500, // as many as one silo can look after: nobody else comes, and no more babies
    worksFrom: 16,
    hurtDays: 4, // days in bed; a day less with a Clinic, and with each rank of it, and with the Surgeon

    // Not enough food or water. Days it has been so, counted from the first.
    hungryFrom: 1, // the mood falls
    leaveFrom: 3, leaveShare: 0.05, // so many leave each morning
    dieFrom: 6, // and somebody dies each morning
    leavesFrom: 12, // an unhappy silo of at least this many loses one a day

    // Who walks in by themselves: so many a day, and this many times as many into a happy silo.
    walkIn: { base: 0.8, happy: 2 },
    // And the groups.
    // The first on the first night. Days between them, until day `early` and after it, and with a Radio Room; how big they are:
    // some, and a share of the people here, times `happy` if they are, more or less; the least and the most; parts of a day they wait.
    group: { every: [3, 5], early: 9, radio: 4, base: 3, share: 0.02, happy: 2, spread: [0.7, 1.5], least: 5, most: 30, waits: 8 },
    visitorStars: [[1, 60], [2, 30], [3, 10]], // stars, and how many in 100 have that many
    visitorAge: [19, 48],
    childIn: 0.25, // of a group are children
    trades: { growing: 5, machines: 5, fighting: 3, science: 2, medicine: 1 }, // how often somebody is good at each
    wanted: 2, // how much likelier for each open job in it that nobody good has taken, as a share of all the open jobs
    grownAge: 18, // how old they are from then on

    // Children and families.
    grownIn: 16, // parts of a day from the cradle to the first day at work: a year a minute
    grownSooner: 4, // less, with the First of Ours about
    // A baby, for each couple in each part of the day: in Plain homes, and in Lovely ones.
    baby: { plain: 0.0042, lovely: 0.0126, first: [8, 15] }, // and the first one of all is not left to luck: it comes in one of these parts of a silo's life, or as soon after as a couple can have one
    childrenEach: 3, apart: 6, // children of one couple, and years between them
    // Two single people who meet: at work, at home, or wherever people go in the evening.
    pair: { share: 0.03, music: 2 }, // of the single people in each evening, and this many times as many where a Music hall reaches
    pairAfter: 1, // days they have to have been here
  },

  legends: {
    gap: 3, // days between one and the next
    waits: 4, // parts of a day they stand at the door before they come in by themselves
    yard: 30, stoke: 10, door: 40, lock: 40, map: 100, study: 1, // what each adds: data/legends.js says it in words
  },

  // What has happened lately, in every home.
  mood: { death: -4, deathMost: -12, deathDays: 3, won: 6, wonDays: 3, lost: -10 },

  // Strength is a sum too: five for each person, five for each star in a fight, and what they carry on top.
  fight: {
    person: 5, star: 5, perWin: 1, mostWins: 5,
    guns: [0, 5, 10], // pipe guns, rifles and magnetic rifles, by the rank of their Barracks
    gate: [0, 40, 100], // what a better Gate adds, by its rank
    right: 1.25, // the plan that suits them makes us this much stronger
    safe: 0.5, // holding the line: this share of the usual people hurt
    steep: 5.2, // how sharply the stronger side wins: twice as strong is 97 in 100
    // Of those who fought, how many are hurt: [least, most] of them, times how close it was.
    hurtWon: [0.2, 0.7], hurtLost: [0.5, 1],
    diesWon: 0.05, diesLost: 0.25, // each hurt person, on Standard
    pullOutHurt: 0.35, // of those who would still have been hurt, when they are pulled out
    seconds: { easy: 8, close: 20 }, // a fight that is never in doubt, and one that is
    named: 4, // of those who are hurt, in the report; the others are counted
    mostShown: 14, shotEvery: [0.16, 0.42], flee: 0.35,
  },

  raids: {
    firstWarning: 7, // the morning; they come on the evening of the day after
    notice: 3, // days a Barracks has to have been on offer before they are seen: time to build one, and for people to go there
    first: 0.6, // the very first ones are this strong: one squad is a match for them
    every: 6, // days from one to the next
    // How strong they are: so much for each person here, more with every raid beaten. Losing never makes it worse.
    each: 1.4, won: 0.2, most: 4, least: 30,
    spread: 0.3, // and more or less by so much
    takeShare: 0.25, takeMost: 600, // of the scrap, if they get in
    payPer: 3, payRound: 10, // scrap for each point of their strength to make them go away
    from: { near: 4, far: 8 }, // raids beaten before the harder silos start to come
  },

  // Outside. A trip is a walk, one fight, and what they can carry home.
  outside: {
    places: {
      near: { days: 1, strength: [0.5, 0.8], haul: [1.5, 2.5], joins: 0.35, from: 0 },
      waste: { days: 2, strength: [1.0, 1.4], haul: [3.5, 5], joins: 0.35, from: 100 },
      scar: { days: 3, strength: [1.6, 2.0], haul: [6, 9], pages: 1, joins: 0, from: 200 },
    }, // strength and scrap for each person in the silo; how many have to have lived here
    least: 20, // the weakest thing out there
    joins: [1, 4], // people who come back with them
    silo: { days: 1, robShare: 0.6, haul: [5, 8], takenGives: 0.6, takeFrom: 250 },
  },

  silos: {
    friend: 40, enemy: -40, // liking, from -100 to 100
    gift: 15, rob: -60, take: -100,
    giftEach: 1.5, // scrap for each person here, for a present
    grow: 1, // how strong they are, for each person in this silo above the first 60: they grow as well
    friendSends: 0.15, friendGift: 1.5, // a morning; scrap for each person here
    toWin: { friends: 8, taken: 3, pages: 3 }, // the three endings
  },

  thieves: { from: 8, empty: 3, chance: 0.15, gap: 3, takes: 0.5, staysFor: 3 }, // days a level has to have been empty; chance for each such level; scrap for each person here; days before they move on
  lodgers: { fromLevel: 11, fromDay: 20, chance: 0.18, strength: [20, 4], count: [5, 12] }, // strength: at least, and for each level

  questions: { from: 6, every: 5, waits: 2, again: 24, size: 40 }, // days; and the people an amount of scrap in data/questions.js is meant for: it grows with the silo

  // Easier or harder changes three things only: raiders, the scrap you start with, and how long people put up with being hungry.
  difficulty: {
    calm: { raid: 0.7, stores: 1.4, dies: 0.35, short: 2 },
    standard: { raid: 1, stores: 1, dies: 1, short: 1 },
    hard: { raid: 1.3, stores: 0.8, dies: 1.3, short: 1 },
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
    undoMs: 12000, // and with Undo beside it, for longer
    saidMs: 6000, // "Done. Food −8 → +16 a day." stays on the card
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
    nearlyWhole: 1.15, // a pinch that ends this near to whole levels goes all the way
    tapMs: 600, // a finger down for longer than this meant something else
    doubleMs: 230, // how long a tap waits for a second one, which goes close or steps back
    doublePx: 40,
    pressMs: 420, // the level under a tap lights up this long
    dragAfter: 8, // css pixels a finger moves on the depth strip before the silo goes with it
    twiceMs: 400, // two taps this close together, in one spot, press one thing and not whatever the first one opened
    twicePx: 24,
    strayMs: 600, // a sheet that opens by itself takes no taps for this long
    holdMs: 280, // a finger held on somebody this long picks them up
    carryEdge: 64, // holding them this near an edge scrolls the silo
    carryScroll: 0.16, // world units per ms
    focusAt: 0.25, // how far down the glass a room it is sent to ends up: a sheet may cover the lower 60%
    levelAt: 0.42, // and a level
    lastAt: 0.2, // and the bottom of the last level there is, at the highest
    below: 5, // sealed levels to be seen under the last open one, no more
    rockBeside: 48, // world units of rock to be seen beside the silo, close up: enough to have the last bay in the middle
    peek: 38, // world units of sky left showing above level 1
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
    maxZoom: 3, // times a whole level across the screen
    leastScale: 0.42, mostScale: 1.6, // css pixels to a world unit with whole levels on the glass: a tablet has rock at the sides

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
      // On a level.
      speed: 21, childSpeed: 29, hurtSpeed: 11, own: 0.18, // a second; and each is up to this much quicker or slower than that
      stride: 13, // ground covered by two steps
      rows: [45.6, 43.6], lanes: 1.3, // where feet go: the front of the floor and a little behind it, and how far apart people walk
      steps: 5, turnIn: 9, // higher than this is climbed; and this near to it they turn towards a place that is further back
      elbow: 10.5, squeeze: 8.6, apart: 7, chat: 10.5, earshot: 24, lineGap: 9.5, // from one person to the next: standing, in a crush, at the least, talking, still within hearing, in a line
      visitors: 30, // the most places on a level for people who do not work there
      bedside: { x: 10, y: 8 }, bed: { x: 1.6, y: 2.3 }, // nearer than that to a bed is in front of it; and from the outside of a bed to the inside
      // On the stair. One turn is one level.
      floorSeconds: 2, tripSeconds: 26, quickest: 0.95, // a level at an easy pace; a long way is hurried to take about this; and nobody is quicker
      gap: 0.15, radius: [5, 7], strides: 4, stairSize: 0.92, // between two going the same way, in levels; how far from the pole they go up and down
      unseen: 3, fastest: 3.1, // times as quick where nobody is looking, and still less than a step from one frame to the next
      // Passing somebody.
      meet: { near: 0.45, across: 30, friendsStop: 0.5, stop: 0.07, stopHere: 0.5, nod: 0.35, hailFor: 0.9 }, // how near, on the stair and along a level; and the share who stop: friends, strangers on the stair, and on a level
      word: { near: 72, beside: 48, waits: 9, lasts: [4, 8], again: 40 }, // a word: how far off the stair, or from where they met on a level, and how long
      // How long people stay as they are.
      atPost: [9, 20], offPost: [4, 9], getUp: 0.55, crated: 0.3, crates: ['hydroponics', 'water_reclaimer', 'recycling', 'generator_hall', 'market', 'cafeteria', 'park'],
      stayFor: [9, 24], childStays: [2.5, 8], dances: [14, 30], served: 3.2, linger: 0.55, nurses: 0.4,
      turn: 3.4, // talking, before it is somebody else's turn
      // The day, as shares of a part of it. Each has their own time between the two.
      partSeconds: 60,
      day: {
        wake: [0, 0.1], breakfast: 0.12, atWork: [0.3, 0.85], aLevel: 0.022, // when they are at work by, and how much sooner they leave for each level between
        toSchool: [0.12, 0.3], schoolOut: [0.7, 0.9], schoolAge: 4,
        lunchers: 0.45, lunch: [0.04, 0.42], lunchFor: 0.42, outByDay: 0.65, outByRound: 0.85,
        errands: { share: 0.3, patrols: 0.6, from: [0.02, 0.62], lasts: 0.32, levels: 9 }, // of those at work at midday: business on another level, and guards looking round
        offWork: [0, 0.42], openLate: 0.35, shutAt: [0.82, 0.98], // and the places people go in the evening open later, and shut later
        friends: 0.6, friendsNear: 12,
        farther: { levels: 12, share: 0.3 }, // with nothing near home, some go this much further for it
        toBed: [0.02, 0.32], late: 0.08, lateTo: [0.45, 0.85], watch: ['generator_hall', 'water_reclaimer', 'barracks', 'clinic'],
        gardeners: 3, gardenFrom: 6, // to a Park, and from how many levels off
      },
      // Rounds, for when the clock is too fast to walk by: seconds at home, at work, and somewhere nice.
      legs: [[18, 40], [34, 62], [20, 40]], catchUp: 9, heldFor: 4,
      crew: { most: 6, least: 3, lent: 2, keeps: 3, room: 50, clear: 9 }, hurry: 1.7, // how many one level lends and keeps; how far apart the doors of a cut are before they go down into it, and how near them they stand
      ladder: { wide: 5, rung: 4, on: 4 }, // down into the cut; and how quickly somebody is on it, per second
      movers: { age: 7, packs: 2.6 }, // who carries a box, and how long it takes to fill one
      gate: { door: 96, apart: 0.8 }, // the big door, and one after another
      rise: 1.6, fade: 0.45, griefFor: 90,
      thinkEvery: 0.5, step: 0.1, warmUp: 14, warmStep: 0.2, leap: 0.4, away: 1.5, // how the crowd is stepped; how far the clock has to leap for it to be made again from the timetable; and after a while behind a page they go on from there
    },
    // A star, a heart or a sparkle over a head. Real milliseconds.
    moments: { atOnce: 3, waiting: 10, waitMs: 60000, gapMs: 450, starMs: 4200, heartMs: 3200, jumpMs: 2200 },

    // What somebody has on their mind, in a small bubble over their head. Real milliseconds.
    thoughts: { atOnce: 3, everyMs: 1500, lastsMs: 2600, againMs: 24000 },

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

    // ---- the strip down the left edge, css pixels ----
    gauge: {
      most: 15, // for one open level, when there are few of them
      least: 1, // and for a sealed one, at the least
      pad: 7, side: 3,
      dot: 3.4, // half of a red one
      easeMs: 260,
    },
    gaugeFocusMs: 2200, // a bracket round the level you were just sent to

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
      homesAtNight: 0.3, // how much of the light goes out in Homes at night
      gloom: 0.6, // how much of the dark of a level with no power falls on whoever is on it
    },
    light: {
      rushFrom: 5, heldAt: 1.2, easeMs: 900, // from this speed up the sky stays at the middle of the day; and how it gets there
      indoors: 0.26, byNight: 0.52, // how much of the light outside is felt on the levels, by day and in the dead of night
    },
    // ---- a place being thought about: plan.js ----
    plan: {
      veil: 0.62, // how far the rest of the silo steps back
      fadeMs: 240, glideMs: 90, // coming and going, and following the finger to another level
      markMs: 110, stepMs: 55, // a heart coming up, and how much later on each level further off
      waveSeconds: 2.6, // the warmth going out from it, once
      sidePx: 15, // css pixels kept free for the bracket
    },
    // ---- the crew, and what is finished ----
    works: {
      gapFrom: 12, // world units from the stair to each door when the crew starts to cut
      dust: 3, sparks: 7, // a second, on each level being worked on
      ring: 30, // puffs of dust when something is done
      blocks: 24, // a level goes up in so many pieces
      nameAt: 0.12, // how far through it the name comes up
      thanksAfter: 1100, thanksEach: 170, // then a heart from each Homes level it is nice for, and how much later on each one further off
      band: 70, // how wide the light is that passes over a level made better
      showMs: { built: 3200, mended: 2400, opened: 2000, raised: 2200, grand: 3600, moved: 300 },
      waitMs: 120000, // something finished off the glass waits this long to be looked at
    },
  },
};

/** Time, worked out once. */
export const TIME = {
  ticksPerCycle: BAL.time.TICKS_PER_CYCLE,
  cyclesPerDay: BAL.time.CYCLES_PER_DAY,
  ticksPerDay: BAL.time.TICKS_PER_CYCLE * BAL.time.CYCLES_PER_DAY,
};
