/**
 * balance.js — EVERY tunable number in Deepwater.
 *
 * Rule from the spec: zero magic numbers in sim code. If a number changes how
 * the game plays, it lives here. Sim modules import BAL and read from it.
 *
 * Organised by system so a balance pass can be done section by section.
 */

export const BAL = {
  // ---------------------------------------------------------------- meta ---
  meta: {
    // NOTE: schema version lives in core/migrations.js, not here.
    defaultSeed: 0x5110c12,
    saveSlots: 3,
    autosaveEveryTicks: 15,
    saveSoonMs: 1000, // how long after a fight, an answer or a purchase
    logMaxEntries: 600,
  },

  // ---------------------------------------------------------------- time ---
  time: {
    TICK_MS: 1000, // 1 real second
    // Every rate in this file is per cycle or per day, so this number sets how
    // much real time a day takes and changes no balance at all. Fifteen makes a
    // day two minutes: time only passes while somebody is playing, so a day has
    // to be short enough to be something you play rather than wait for.
    TICKS_PER_CYCLE: 15, // 1 cycle  = 1 shift  = 15 seconds real
    CYCLES_PER_DAY: 8, // 1 day    = 2 minutes real
    DAYS_PER_YEAR: 12, // 1 year   = 24 minutes real
    // The longest a single frame may be. A backgrounded tab hands back one
    // enormous frame when it returns, and none of that time was played.
    maxFrameMs: 250,
    worldTickEveryDays: 1,
    diplomacyTickEveryDays: 3,
  },

  // ----------------------------------------------------------------- silo ---
  silo: {
    // The silo is 144 levels. All of them exist from the first morning and all
    // of them are drawn — the point of the number is the scale of what is under
    // you, not how much of it you can currently open.
    totalFloors: 144,
    // How far down the stair goes. The bands now cover all 144, so this is the
    // whole silo — it stays a separate number because it is the guard that
    // stops `tierForFloor`'s out-of-range fallback (the *first* tier) from
    // quietly pricing the bottom of the silo like the top.
    lockPerBay: 9, // scrap, to bar the door of a dark room
    reachableFloors: 144,
    slotsPerFloor: 6,
    // Three: the levels the twenty people who are left have been living on —
    // bunks and a canteen, the crop and the water, the generator and the air.
    // Everything below is sealed and furnished and dark.
    //
    // It was six, and before that fourteen, back when a floor arrived empty and
    // the player filled it. Empty floors were a resource then, so the question
    // was how many to hand over; now a floor arrives with a Foundry in it and
    // the question is the opposite — how little the silo can see at once. Three
    // levels is one screen, seven rooms and twenty people, which is a first
    // morning somebody can read in a minute instead of a menu of twenty-nine
    // rooms over a hundred and forty-four empty floors.
    startExcavatedFloors: 3,
    // What rank the control silo's generator halls stand at. See the sweep in
    // core/newgame.js: the builders' plan is generation-sparse — halls on
    // floors 3, 9 and 15 and nothing between — so a silo standing on the first
    // nine floors is browned out from the first morning at rank 1, and every
    // fixture built on it inherits a dark airlock.
    sufficientPlantRank: 5,

    // Six bands across 144. Five stretched over that depth would put thirty
    // levels behind each gate, which is a long time between arrivals — the
    // bands are what make going down feel like getting somewhere, so there is
    // one more of them and none is longer than twenty-eight levels.
    tiers: [
      { key: 'upper', name: 'Upper', from: 1, to: 20, gate: null },
      { key: 'mids', name: 'Mids', from: 21, to: 48, gate: 'deep_excavation_1' },
      { key: 'lowers', name: 'Lowers', from: 49, to: 76, gate: 'deep_excavation_2' },
      { key: 'deeps', name: 'Deeps', from: 77, to: 104, gate: 'deep_excavation_3' },
      { key: 'foundations', name: 'Foundations', from: 105, to: 124, gate: 'deep_excavation_4' },
      { key: 'shaft', name: 'Shaft Floor', from: 125, to: 144, gate: 'shaft_seals' },
    ],
    // Nobody opens a level the silo has not the people to hold. This many live
    // here before level n opens: base + each x n, and `deepEach` for every one
    // past `deepFrom`. Level 12 wants 30, 20 wants 70, 40 wants 170, 144 wants 480.
    crowd: { base: -30, each: 5, deepFrom: 40, deepEach: 3, roundTo: 5 },
    excavation: {
      // About the price of the first room behind it. At 40 a silo that followed
      // its orders stood on floor 30 by day 22 with half of it dark.
      baseScrap: 60,
      // Labour is dig time and nothing else — `shortfall` skips it and the
      // cost line never prints it, so this constant sets how many shifts a
      // floor takes and touches no other price in the game.
      //
      // It was 30, which put 409 days of pure digging between the top of the
      // silo and the bottom of the shaft: floor 110 was four and a half days
      // with the crew committed, floor 143 was nine. Even a silo that was
      // never once blocked on money, alloy or research could not reach the
      // Shaft Floor inside a 900-day campaign, which made the deepest twenty
      // levels — and the Reactor and the Deep Bench standing on them —
      // scenery. Measured against the same autopilot, digging was only 26% of
      // where the descent's time actually went, so this is a real cut and not
      // the whole answer; the research ladder above was the larger half.
      //
      // At 18 the same descent is 245 days of digging, the bottom floor is
      // five and a half days rather than nine, and the shape is untouched: a
      // floor still costs more time than the one above it and a tier boundary
      // is still a step.
      baseLabor: 18,
      // Per floor of absolute depth, so the cost only ever rises — see
      // excavationCost() for what resetting it per tier did.
      //
      // This one is time and alloy. Scrap has its own curve below.
      growth: 1.012,
      // Scrap a level: 130 at ten, 330 at twenty, 700 at thirty, 1,800 at
      // fifty, 4,600 at eighty. A silo's salvage grows on much the same curve,
      // so a level is about a day and a half of saving all the way down. When
      // it was a few hundred at any depth the stores held 100,000 by day 100.
      scrapByDepth: 1.3,
      scrapDepthPower: 1.8,
      scrapTierStep: 1.1,
      // From here down the crew has to make hinges as well as cut them. It is
      // what a silo with every room at the top rank still needs parts for.
      partsFromFloor: 10,
      partsShare: 0.05, // of the scrap
      // The step on crossing into a new tier, on top of the depth growth. Each
      // boundary is also a research gate, so this is what makes the first
      // floor of the Mids feel like arriving somewhere rather than like the
      // next floor of the Uppers.
      tierMultiplier: 1.35,
      // Time is the first of the two real costs. Labour scales on the same
      // curve, so a shallow floor is a few shifts and a floor in the Shaft
      // Floor is over a week of game time with the crew committed to it.
      maxDigCycles: 120,
      ticksPerLaborHour: 1,
      shoringRequiredBelowFloor: 35,
      // Alloy is the second, and the one that bites. It was a flat 6 a floor,
      // which is a rounding error by the time a silo is deep enough to need
      // it. It now scales with the same tier step, so the deep bands cost
      // twenty to thirty alloy a level — and alloy is the same resource the
      // surface chain wants for suits. A silo cannot outfit a squad and drive
      // for the bottom at the same time, which is the decision the descent was
      // missing.
      shoringAlloyPerFloor: 6,
    },
    // What it costs to keep the deep, rather than to reach it.
    //
    // Until this existed the bottom of the silo was dangerous for exactly one
    // day — the day the seal came off — and safe for ever after. A player who
    // survived the dig owned the floor outright, which made a hundred and
    // forty-four levels a list of things you had done rather than a place you
    // were holding.
    //
    // The rock does not stop. Below the shoring line every floor works against
    // its own supports, and what it works against them with is the weight you
    // put on it: an empty level holds itself indefinitely and is not tracked
    // at all, and a level carrying six bays of machinery is the one that needs
    // watching. That is deliberate — the danger should be proportional to what
    // the player decided to put down there, so the Reactor on floor 136 is a
    // commitment to floor 136 and not just a good afternoon.
    strain: {
      // The base rate the load factor below multiplies, at the first strained
      // tier and with the shoring intact. Everything else multiplies this.
      //
      // Sized against the levels it is meant to bite. A fully built floor runs
      // down in about 140 days in the Foundations, 104 on the Shaft Floor and
      // 345 in the Mids — so the top of the strained range is a formality and
      // the bottom is a standing commitment. Two bays on a deep floor last
      // about 390 days, which is the point: holding less costs less.
      decayPerDayPerSlot: 0.13,
      // A floor in use carries a burden of its own, before anything is counted
      // by the bay: it is lit, it has people walking it, and it is being held
      // open. Empty floors are still skipped entirely, so this is not a tax on
      // depth — it is the difference between a level the silo uses and one it
      // merely owns.
      //
      // It is here because the first cut was purely per-slot, and measured
      // against a real campaign that made the whole system inert: a played
      // silo does not build six bays on floor 108, it restores the one room
      // the dig turned up there. Nine hundred days, twelve loaded deep floors,
      // not one warning and not one collapse. A mechanic the player never
      // meets is a mechanic that does not exist, so a lightly used deep floor
      // now drifts to the warning line in a couple of hundred days rather than
      // a couple of thousand. A fully built one moves too, but barely: its load
      // factor goes from 6.0 to 1.5 + 6x0.85 = 6.6, a tenth faster.
      occupiedFloorBase: 1.5,
      perSlot: 0.85,
      // The tier step, same shape as the dig price. Depth is the difficulty
      // dial everywhere else in the descent; it would be strange here alone
      // for the Foundations to strain like the Mids.
      tierMultiplier: 1.35,
      // What intact shoring buys. Large, because shoring is the whole lever:
      // a floor whose supports have gone runs down four times as fast, which
      // turns a collapse into a countdown rather than a coin toss.
      shoredMultiplier: 0.25,
      // The floor starts saying so. At the fastest strain in the game — six
      // bays on the Shaft Floor, shoring intact — a sound floor reaches this
      // line after about 47 days, and from here the player has 26 days before
      // the structure starts eating the rooms and 57 before the floor gives.
      // If the shoring has already failed those become 6 and 14: that is what
      // makes re-shoring urgent rather than merely advisable.
      warnBelow: 55,
      // Below this the structure starts working on the rooms themselves,
      // scaling to `roomWearPerDay` as integrity reaches zero. A floor eating
      // its own machinery is the last warning before it goes.
      strainBelow: 30,
      roomWearPerDay: 1.2,
      // At zero the floor gives way: the shoring is gone, everything standing
      // on it is breached, and some of the crew do not get clear.
      crewLostChance: 0.35,
      // Re-shoring an open floor. Alloy on top of the dig's own shoring bill,
      // because this is the same job done again in a working silo with rooms
      // in the way, plus the scrap for the timber and plate.
      reshoreAlloyMultiplier: 1.5,
      reshoreScrapPerFloor: 40,
    },
    merge: {
      maxWidth: 3,
      efficiencyPerStep: 0.15, // +15% output per merge step
      powerDiscountPerStep: 0.12, // -12% power draw per merge step
    },
    /**
     * Building on a level the builders fitted for that kind of work — see
     * data/sections.js.
     *
     * A bonus with no matching penalty: a room out of place is built at the
     * ordinary price to the ordinary width, so nothing that was standing
     * before this existed became worse, and a player who never notices the
     * designations plays the game they played before.
     *
     * ONE LEVER, AND IT USED TO BE TWO. A `buildDiscount` sat here as well, on
     * the reasoning that a quarter off is enough to break a tie between two
     * floors and not enough to decide the placement by itself. Measured on the
     * pacing run, that was wrong twice over: at 0.75 the campaign never got an
     * expedition home in 300 days and never reached the Lowers, at 0.85 it
     * still lost the Lowers, and only 0.9 held. What it actually moved was not
     * where rooms go but how much scrap the silo is holding at any moment —
     * cheaper rooms mean the treasury never reaches the level where descending
     * looks affordable, so the silo builds out and stops going down. That is a
     * treasury effect wearing a placement costume, and a lever whose next notch
     * kills the endgame is not a tie-breaker. `extraWidth` measured exactly
     * neutral on the same run (d82 / d95 / d300, to the day) because it changes
     * what a well-placed room is worth rather than what the silo can afford.
     */
    section: {
      extraWidth: 1,
    },
    /**
     * What is behind a seal — see data/sections.js.
     *
     * Silo 12 is abandoned rather than empty: every level was fitted out and
     * every level is still fitted, dark and seized. These numbers say how badly
     * the dark treated it.
     *
     * `conditionTop` to `conditionDeep` is the band a level arrives in, worst
     * at the bottom of the shaft, because the seals nearest the Foundations are
     * the ones that most needed sealing. All of it sits under
     * `repair.commissionBelow`, so nothing behind a seal can ever be mistaken
     * for a room that works.
     */
    derelict: {
      conditionTop: 34,
      conditionDeep: 10,
      conditionSpread: 12,
      conditionFloor: 6,
      // Bays at the end of a level that are not its own kind of work, and how
      // often the last of them is bare rock with room to build in.
      sideBays: 2,
      bareBayPercent: 50,
      // A level was left at some rank between one and this. The deep levels
      // being better-built is deliberate: it is what makes a Foundations
      // restoration worth the alloy it costs to reach.
      maxFoundLevel: 3,
      // The three levels the silo is still living on. Worn, not dead: the
      // people who are left have been keeping them running, so the first
      // useful thing a mayor can do is fix something they can see working.
      //
      // It also sets how much power the opening has, which is what decides
      // whether the silo can afford to switch anything on: generation scales
      // with the hall's condition, and the salvage press on level 3 costs four
      // power the plant did not previously have to find.
      //
      // Swept over ten seeds at 300 days, obedient at three actions a day:
      //
      //   70   mean 259 days, 4 of 10 alive at 300, 15 research nodes
      //   78   mean 269 days, 3 of 10 alive,        14 nodes
      //   85   mean 265 days, 3 of 10 alive,        11 nodes
      //   92   mean 276 days, 4 of 10 alive,        10 nodes
      //
      // Survival rises with condition and RESEARCH FALLS, which is the reason
      // to take the low end rather than the high one. A silo that starts less
      // worn generates more, so it restores more, so it spreads its sixteen
      // adults thinner — it lives longer and does less. Research is the gate on
      // every system below the Uppers, so fifteen nodes at 259 days beats ten
      // at 276. It is also the number that still reads as a silo scraping by.
      openingCondition: 70,
    },
    condition: {
      start: 100,
      decayPerCycleWorking: 0.055,
      decayPerCycleIdle: 0.012,
      penaltyBelow: 40, // output penalty starts scaling below this
      failAt: 0,
      breachChancePerDayAtZero: 0.06,
      maintenanceRestorePerCyclePerCrew: 2.6,
      maintenanceTargets: 6, // how many of the worst rooms a crew covers
    },
    repair: {
      // Fraction of the room's build cost charged to restore it fully. Always
      // cheaper than rebuilding, and scales with the room's value.
      //
      //
      // At 0.30 a two-bay room comes back for 60 to 110 scrap, which is one or
      // two days of a small silo's salvage: something to buy most days rather
      // than something to save for. Only scrap is charged on a room already in
      // service (see repairCost).
      fractionOfBuildCost: 0.30,
      // What stripping a room out gives back: this share of its scrap, less the
      // wear on it, and none of the parts or alloy. No dark room is in better
      // condition than `commissionBelow`, so restoring one costs at least 0.18
      // of its scrap. Pay more than that here and lighting dark rooms to strip
      // them out is a living.
      stripShare: 0.15,
      scrapOnly: ['generator_hall', 'water_reclaimer', 'air_filtration', 'hydroponics', 'recycling', 'workshop'],
      // Nothing behind a seal may arrive above this, or a level would open
      // with something on it that looks like it already works. `derelict`
      // above keeps every manifest under it; this is the line that says so.
      commissionBelow: 40,
    },
    upgrade: {
      maxLevel: 5,
      scrapBase: 70,
      scrapGrowth: 2.3,
      // Parts, not chits: nothing at home earns a chit. A seventh of the scrap
      // at first and a fifth by the last rank. At a fourteenth, one Workshop
      // paid for every rank in the silo and the store stood full from day 20.
      partsBase: 10,
      partsGrowth: 2.6,
      downtimeCycles: 6, // shifts the work takes; the room runs throughout
      outputPerLevel: 0.35, // +35% of base output per level above 1, same crew
    },
  },

  // ------------------------------------------------------------ resources ---
  resources: {
    // Starting stockpiles for a new game.
    start: {
      power: 0,
      water: 400,
      food: 520,
      meds: 60,
      scrap: 700,
      // Enough alloy to actually open the door with. Nothing in the silo
      // makes alloy until the Foundry, the Foundry needs alloy_refining, and
      // at forty-four residents that node lands around day 125 — so whatever
      // is in the store on the first morning is the whole budget until then.
      // The surface chain costs 14 for the Airlock, 18 for the Suit Bay and
      // 6 a suit for a four-person squad: 56 before anybody steps outside.
      // At 40 the arithmetic simply did not close, and it failed in the least
      // legible way possible — the airlock and the suit bay both went up, the
      // squad formed, and then four people stood in a finished suit bay for
      // sixty days while the alloy dribbled in two at a time. 90 pays for the
      // chain, the squad and one replacement suit, and no more: a second
      // squad or a tier-2 suit still waits on a Foundry.
      alloy: 90,
      ammo: 120,
      chits: 250,
      filters: 40,
      parts: 60,
      fuel: 260,
      ore: 0,
      coolant: 0,
    },
    baseCaps: {
      power: 200, // battery capacity; power is mostly flow, not stock
      water: 800,
      food: 900,
      meds: 200,
      scrap: 900,
      alloy: 300,
      ammo: 600,
      chits: Infinity,
      filters: 250,
      parts: 300,
      fuel: 700,
      ore: 400,
      coolant: 200,
    },
    // For each bay, for each rank. A third of the levels have a depot on them,
    // so at twice this the store was never full and never a decision.
    depotCapBonus: {
      water: 200,
      food: 250,
      scrap: 250,
      alloy: 60,
      ammo: 150,
      meds: 50,
      filters: 60,
      parts: 80,
      fuel: 150,
      ore: 120,
      coolant: 60,
    },
    perCitizen: {
      foodPerDay: 1.0,
      waterPerDay: 1.2,
      airLoadPerCitizen: 1.0,
    },
    // Shortage consequences, applied per game day. Health goes by the share of
    // people nothing was made for, and `least` is the smallest it gets.
    shortage: {
      least: 0.2,
      starvation: { healthPerDay: -8, orderPerDay: -5, moralePerDay: -6 },
      dehydration: { healthPerDay: -11, orderPerDay: -4, moralePerDay: -5 },
      noMeds: { injuryHealMult: 0.15, radPermanentChance: 0.5 },
      brownoutMoralePerDay: -2,
    },
  },

  // ------------------------------------------------- what is behind the door ---
  // Opening a sealed floor used to produce the same sentence every time, which
  // made digging a purchase rather than a decision. These are the two things
  // depth now buys: more worth finding, and more that can go wrong. Each array
  // is indexed by tier — [Uppers, Mids, Lowers, Deeps, Foundations, Shaft Floor].
  // Six entries, one per band: these are read as `array[tierIndex]`, so a
  // five-entry array does not clamp, it returns undefined and poisons the
  // arithmetic with NaN the moment a silo opens level 125.
  excavationFinds: {
    // Scrap from an untouched storeroom (parts come out at a sixth of it).
    // The Uppers were lived in and stripped; the Foundations were not.
    storesPerTier: [70, 130, 210, 320, 460, 620],
    // A half-flooded level, which is water the reclaimers did not have to make.
    cisternPerTier: [60, 110, 170, 230, 300, 360],
    // Alloy from a sealed cache. Nothing else in the early silo makes alloy,
    // so this is the reason to go down before the Foundry exists.
    cacheAlloyPerTier: [0, 14, 26, 40, 58, 80],
    // Chance a cache also holds something the Laboratory can work on. The
    // research tree turns artifact-gated below the Mids, and this is the
    // second source besides the surface — a silo that never digs and never
    // opens its airlock cannot finish the tree at all.
    artifactChance: 0.45,
    // Above this level a dig always turns something up, so the first ones pay
    // towards the next.
    neverBareAbove: 11,
    // Condition taken off a room on the floor above when a seal gives way.
    collapseConditionPerTier: [12, 20, 30, 40, 52, 68],
    // Air quality lost when whatever was sealed in there is still leaking.
    contaminationAirPerTier: [4, 8, 13, 18, 24, 32],
    // What the alloy spent on shoring actually buys: collapses become roughly
    // a third as likely. Below `shoringRequiredBelowFloor` the dig is charged
    // for it whether or not the player thinks about it, so the premium is
    // visible in the cost and the payout is visible here.
    shoredCollapseMultiplier: 0.35,
  },

  // ------------------------------------------------------------------ air ---
  air: {
    start: 92,
    max: 100,
    min: 0,
    // Air quality drifts toward capacity/load ratio each cycle.
    driftPerCycle: 0.9,
    healthDecayBelow: 60,
    healthDecayPerDay: -4,
    massCasualtyBelow: 30,
    massCasualtyChancePerDay: 0.05,
    massCasualtyFraction: 0.04,
    // A filtration bay's filter draw is *not* here. It is
    // `air_filtration.consumes.filters` in src/data/rooms.js, alongside the
    // power the same bay draws, because the economy charges every room's
    // upkeep from its own definition and never asks this file about it. There
    // was a `filterConsumptionPerBayPerCycle: 0.05` sitting in this block that
    // nothing had ever read; two comments elsewhere then cited it as the knob,
    // which is how a dead number becomes a wrong one. Deleted rather than
    // wired up: one room type consuming one resource is room data, and putting
    // it here would mean the same figure in two places.
  },

  // --------------------------------------------------------------- power ---
  power: {
    // Brownout: rooms shut off from the bottom of the priority list up.
    brownoutMoraleHit: -2,
    batteryDischargePerCycle: 12,
    batteryChargePerCycle: 8,
    defaultPriority: [
      // What gets switched off when the lights start to go, bottom first.
      // This list has exactly one job now. It used to have two — it was also
      // the order posts were *crewed* in, because jobs.js read it — and the
      // Laboratory's position was a compromise between them: high enough that
      // somebody would eventually be posted to a bench, low enough that the
      // cafeteria and the clinic did not lose their crews to it. Crewing has
      // its own list in `jobs.staffingPriority` now, so neither half of that
      // trade has to be paid any more and this one can be read as what it
      // says: shed order, and nothing else.
      //
      // Life support, then generation, then *income*. Recycling and the
      // Workshop sit this high because they are the way out of a brownout,
      // not a luxury to be shed during one: they were tenth and ninth, below
      // the residences and the cafeteria, which produced a spiral with no
      // exit — demand passes generation, the salvage plants are the first
      // things cut, scrap income stops, and the Generator Hall that would end
      // it can never be afforded. An obedient player sat on "Build a Generator
      // Hall" for 49 days and starved with the answer written on the screen.
      //
      // So the Laboratory moves back down the shed order — nineteenth as the
      // list now stands: below the surface
      // chain, above the sheriff, the barracks, the yard and the archive.
      // That is where it belongs on the only question this list still answers.
      // A shift of lost bench time costs points; everything above it costs
      // water, air, food, income, medicine, or the door to the surface.
      //
      // The move is free, and that is worth recording because the last pass
      // could not have known it. Swept over twelve seeds at 300 days with the
      // Laboratory at twelfth, seventeenth and twenty-second, research lands
      // at 157 nodes at all three — the position does not decide whether the
      // tree moves at all. The reason is in the same runs: the Laboratory is
      // dark on 98%, 99% and 100% of brownout cycles respectively, because a
      // real brownout is short of far more than one room's six power and sheds
      // it wherever it sits. What decided research was never the shed rank.
      // It was whether anybody was standing in the room, and that is now
      // `jobs.staffingPriority`'s question to answer.
      //
      // Re-measured after the expedition and crewing work, because a claim
      // that stops anyone touching this list has to still be true. Fifteen
      // seeds at 400 days, Laboratory at nineteenth against thirteenth:
      // research 268 nodes against 270, and eleven of the fifteen campaigns
      // finish on exactly the same number. Population moves 2704 to 2739. Both
      // are noise, and the first ten seeds of that sweep read +1.8% research
      // on their own — which is what fifteen are for.
      //
      // The one figure that does move is brownout-days, 612 down to 499, and
      // it is not the improvement it looks like. A brownout is flagged when a
      // room with crew in it goes unpowered; raising the Laboratory pushes the
      // shedding onto the depot, the suit bay and the airlock, which are
      // often uncrewed and so never register. The silo is exactly as short of
      // power either way. It just stops saying so, which is the opposite of
      // what this project wants.
      //
      // While measuring: brownouts land on 14% of days across those campaigns
      // at a mean generation-to-demand of 1.19, so the plant is not undertuned
      // either — but the spread runs from 0 days to 172, and day 201-300 is
      // the crunch at 29% against 8-10% on both sides of it. A per-campaign
      // situation rather than a number that is wrong, which is the case for
      // telling the player when their labs go dark rather than retuning under
      // them. `directives.js:research_stalled` and the launch screen's
      // "what the silo gives up" are that.
      'water_reclaimer',
      'air_filtration',
      'hydroponics',
      'generator_hall',
      'reactor',
      // Part of the plant, not a customer of it. The Heat Exchange is the only
      // source of the coolant the Reactor burns, so shedding it to keep the
      // Reactor lit starves the Reactor a shift later — the same shape as
      // cutting the salvage plants to survive a brownout and then never being
      // able to afford the Generator Hall that would end it.
      'heat_exchange',
      'recycling',
      'workshop',
      // Ninth, and it was nowhere at all: `maintenance_bay` was the one room
      // type of twenty-nine missing from this list, and `defaultRank()` gives
      // anything unlisted 999 against a list that sorts ascending — so the only
      // room in the silo that restores condition was the *first* thing shed in
      // every brownout ever run. That is the exact crisis it exists for: a
      // brownout is the plant at its limit, the plant at its limit is the
      // generator hall wearing out fastest, and a room that reaches zero
      // condition stops. Shedding the repair crew to save three power — the
      // smallest draw of anything below life support — buys one cycle and
      // costs the hall.
      //
      // Here rather than higher because it is a rate, not a floor: the bay
      // restores condition over shifts, so one dark shift is recoverable in a
      // way that a dark reclaimer is not. Here rather than lower because
      // everything under it is comfort, security or storage, and none of those
      // keep the generation running.
      'maintenance_bay',
      'residences',
      'clinic',
      'cafeteria',
      'chem_lab',
      'foundry',
      'munitions',
      'storage_depot',
      'suit_bay',
      'airlock',
      'laboratory',
      'sheriffs_office',
      'holding_cells',
      'barracks',
      'training_yard',
      'armory',
      'schoolhouse',
      'radio_room',
      'archive',
      'protein_vats',
      'deep_mine',
    ],
  },

  // ------------------------------------------------------------ citizens ---
  citizens: {
    // How likely each skill is to be somebody's speciality.
    //
    // It used to be a flat `rng.sample(SKILLS, 1..2)` — every skill equally
    // likely — against demand that is nothing like flat. When this table was
    // written, engineering was wanted by eight room types and combat by one,
    // and the opening forty-four came out with three engineers and two
    // mechanics against fifteen farmers and nine soldiers. Recycling, the
    // Workshop, the Foundry, the Heat Exchange, the Suit Bay, the Armory,
    // Munitions and the Deep Mine were all in one queue and it simply ran out
    // of people: over 300 days the Suit Bay was built on day 79 and ran on
    // none of the 222 days it stood there, and the Armory was dark for 225 of
    // 265. Promoting either up the crewing order moved nothing, because there
    // was nobody to promote — which is the tell that a shortage is in the
    // population and not in the ordering.
    //
    // The catalogue has moved since, and these weights have not been re-derived
    // from it, so what the counts are *now* is worth writing down: engineering
    // 5 and mechanics 5, admin 4, combat 3, farming 3, medicine 2, science 2.
    // Engineering shed three — both weapons benches went to combat crews and
    // the Suit Bay turned out to need no crew at all — which is why engineering
    // is weighted well above its five rooms and combat above its three. Both
    // are still where the demand is; if the catalogue moves again, re-measure
    // before trusting the ratio.
    //
    // Two deliberate departures from a straight room count, both about what a
    // skill unlocks rather than how many rooms want it.
    //
    // Combat staffs three rooms, but it also fills every squad and every
    // expedition, and the people outside are not available to work — so it is
    // weighted to a fifth of the population rather than the seventh a flat roll
    // gave it. Measured on the way down: at 3.5 it fell to a ninth, squads went
    // into the same fights weaker, and battles ran nine rounds against a
    // readable limit of eight. The point of this table is to stop starving
    // engineering, not to start starving anything else.
    //
    // Science is wanted by two, and sits level with mechanics anyway, because
    // the Laboratory is the one bench the entire research tree runs through.
    // This is measured, not asserted: the first cut of these weights set
    // science at 3 and the opening silo came out with one or two scientists,
    // which slowed the research spine enough to push the Surface panel — the
    // hinge of the early game — out to day 65 on one of the three unlock
    // seeds. Nothing else in the game makes a research point, so a shortage
    // there is not one system running slowly, it is all of them.
    skillWeights: {
      engineering: 8,
      mechanics: 5,
      science: 5,
      admin: 4,
      combat: 7,
      farming: 3,
      medicine: 3,
    },
    // A silo you can hold in your head. 180 was the full-strength population
    // and it needed eight staffed rooms on the first morning just to stand
    // still, which is most of the game's systems running before the player has
    // met any of them. Starting small turns the climb back to a full silo into
    // the arc rather than the prologue.
    //
    // Not *too* small, though. Room output scales by the fraction of its posts
    // that are crewed, so a population that cannot staff the rooms it builds
    // browns out rather than growing: at 28 the generator ran half-crewed at
    // 35 of a possible 70 power, which unpowered the recycling, which stopped
    // the scrap income, which meant no second generator could ever be
    // afforded. 44 crews the opening five rooms and the three a player adds
    // next, with people spare.
    // Twenty-two, and the two extra are the salvage press.
    //
    // The opening was sized at twelve posts for sixteen working adults — four
    // spare, and the slack is the point: `crewed()` refuses any order the silo
    // has no hands for, so at zero spare every order in the game is filtered
    // out and the standing order reads "wait for people" for the rest of the
    // campaign. Adding the press to floor 3 took the posts to fourteen and the
    // slack with them; measured on seed 0xa17c the opening had exactly one
    // unposted adult, and it was a seventy-year-old.
    //
    // Swept over ten seeds at 300 days, obedient at three actions a day:
    //
    //   20   mean 259 days, 4 of 10 alive at 300, 15 research nodes
    //   22   mean 267 days, 4 of 10 alive,        21 nodes
    //   24   mean 262 days, 4 of 10 alive,        21 nodes
    //   26   mean 235 days, 3 of 10 alive,        11 nodes
    //
    // Twenty-six is past the wall the old comment below describes and lands
    // exactly where it says: more people than the plant can carry. Twenty-two
    // buys back the slack the press cost and forty per cent more research than
    // twenty, and it is still the "about twenty people" the opening is for.
    startPopulation: 22,
    // The tests' control silo: as many people as nine levels' worth of rooms
    // feeds with something over. At 120 it starved in a month.
    sufficientPopulation: 60,
    statMin: 1,
    statMax: 10,
    birthStatRoll: { min: 2, max: 6 },
    skillMax: 100,
    skillGrowthBase: 0.4,
    skillGrowthIntDivisor: 20, // + int/20 per game day
    skillDiminishingAbove: 70,
    skillDiminishingMult: 0.4,
    schoolGrowthMult: 2.2,
    schoolMinAge: 6,
    schoolMaxAge: 17,
    // What a soldier gains in combat skill per day under Hard School, before
    // the node's own multiplier. At 1.6 that is 0.6 x this a day: about nine
    // points over two hundred days, which turns a fresh recruit into somebody
    // worth standing next to over the course of a campaign without ever
    // reaching what a career veteran starts with.
    soldierSkillPerDay: 0.08,
    workingAgeMin: 16,
    // The chance each day that grief lifts. At 0.012 the median is about
    // fifty-eight days and the tail runs past two hundred, which is what
    // "it will pass, or it will not" should feel like — and it stops the
    // trait accreting across the whole silo, which is what it did when
    // nothing removed it at all.
    griefPassChance: 0.012,
    workingAgeMax: 999,

    vitality: {
      flatUntilAge: 40,
      declineStartAge: 40,
      declinePerYearEarly: 1.5, // 40 -> 60
      declineSteepAge: 60,
      declinePerYearLate: 4.0,
      childRampAge: 18, // below this, vitality ramps up with age
      childMin: 45,
    },
    death: {
      vitalityThreshold: 30,
      divisor: 400, // P = (30 - vitality) / 400 per game day
      healthFactor: 0.9, // low health multiplies death chance
      radiationFactor: 1.6,
      clinicMitigationPerLevel: 0.12,
    },
    health: {
      start: 100,
      max: 100,
      // A bad wound is about ten days in bed, or half that with a clinic. A
      // squad has to be fit again before the next raid.
      regenPerDayFed: 6,
      regenClinicPerLevel: 5,
      unwellBelow: 95, // who the clinic counts as a patient
      injuryFloor: 5,
      deathAtZero: true,
    },
    morale: {
      start: 62,
      max: 100,
      min: 0,
      driftToward: 55, // baseline morale gravity
      driftRate: 0.35,
      cafeteriaBonusPerLevel: 0.6, // morale/day per level
      overcrowdPenaltyPerOver: 0.25,
      idlePenaltyPerDay: -1.2,
      overworkPenaltyPerDay: -3,
      overworkHealthPerDay: -1,
      overworkShiftThreshold: 6,
      friendDeathHit: -12,
      acquaintanceDeathHit: -4,
    },
    radiation: {
      max: 100,
      sicknessThreshold: 45,
      sicknessHealthPerDay: -3,
      cancerThreshold: 70,
      cancerChancePerDay: 0.012,
      clinicTreatPerDayPerLevel: 0.9,
      medsPerRadPoint: 0.35,
    },
    birth: {
      minAge: 18,
      maxAge: 45,
      relationshipThreshold: 60,
      requiredOrder: 40,
      // Days of food in the larder before anybody starts a family. Per
      // head, deliberately: the old rule wanted 40 units of surplus in
      // absolute terms, which a silo of two hundred and a silo of two
      // thousand both satisfy from a full larder — so it read like a brake
      // and was nothing of the kind. Because the food cap only rises when
      // you build depots, this makes storage the real ceiling on population
      // and makes growing the silo a decision rather than a certainty.
      foodDaysRequired: 4,
      // Free beds at which the birth rate is at full strength. Below this
      // it tapers to nothing rather than switching off at exactly zero, so
      // a silo slows as it fills instead of running flat into the wall.
      roomyBeds: 14,
      gestationDays: 12, // ~1 game year
      // Growth is the arc now. The opening is a quarter of the silo it used
      // to be, and everything downstream — labs staffed, squads fielded, the
      // research tree, the surface — is priced in absolute numbers, so at the
      // old 0.022 a 44-person silo reached 92 in 300 days and simply never
      // got there: 7 nodes of the tree and no expedition ever launched.
      //
      // 0.045 overcorrected, and the reason is that a birth is not a worker
      // for sixteen years, which at twelve days to the year is 192 days —
      // more than half the length of the pacing run. At that rate the silo
      // doubled every ~125 days, so it outran its own nursery: measured, the
      // working fraction fell from 80% on the first morning to 26–34% and
      // stayed there, and because auto-assign only posts people who have no
      // job, the silo ran at zero spare labour permanently. Population 357 by
      // day 400 with 116 adults in it — every extra birth was a mouth, a bed
      // and an air load, and no pair of hands inside the campaign. The rooms
      // at the bottom of the crewing order paid for it: 7 research nodes at
      // day 300 against 20 at this rate.
      //
      // 0.030 keeps the climb — 44 to ~525 over 700 days, still the arc —
      // while growth stays slower than maturation, so the working fraction
      // holds around 40% mid-campaign instead of collapsing. Measured across
      // 0.028/0.030/0.032 the silo survives 700 days at all three with 37–42
      // nodes and 73–76 expeditions, which is a plateau rather than a knife
      // edge. The food-days rule and the bed taper above still throttle it,
      // so this is a ceiling on pace, not a guarantee of it.
      chancePerDayPerCouple: 0.030,
      nameTries: 20, // first names drawn before a newborn may share somebody's
      housingRequired: true,
    },
    relationships: {
      min: -100,
      max: 100,
      sameRoomGrowthPerDay: 1.1,
      cafeteriaGrowthPerDay: 0.5,
      randomPairsPerDay: 6,
      // Neighbours. Without these the only bond in the silo is a shift
      // roster, which makes every unemployed citizen socially inert and
      // pins the birth rate to the job count instead of the headcount —
      // a silo of four hundred then produces exactly as many couples as a
      // silo of two hundred, and the population curve flattens. The groups
      // are stable, so the same faces recur and a bond can actually climb;
      // random strangers across four hundred people never meet twice.
      neighbourhoodSize: 6,
      neighbourGrowthPerDay: 0.8,
      friendThreshold: 55,
      rivalThreshold: -45,
      decayPerDay: 0.05,
    },
    housing: {
      slotsPerResidenceLevel: 6,
      overcrowdOrderPerOver: 0.35,
    },
  },

  // ------------------------------------------------------------ traits ---
  traits: {
    // chance a newborn / recruit rolls a trait at all
    rollChance: 0.42,
    maxAtBirth: 2,
  },

  // -------------------------------------------------------------- jobs ---
  jobs: {
    matchedSkillOutput: 1.0,
    mismatchedOutput: 0.4,
    skillOutputCurve: 0.55, // output = base * (0.45 + skill/100 * curve_scale)
    skillOutputFloor: 0.45,
    vitalityWeight: 1.0,
    healthWeight: 1.0,
    moraleWeight: 0.35, // morale contributes this fraction of output swing
    slowBelow: 0.8, // health, age or mood taking more than this off is worth a word
    idleFoodMult: 1.0,
    idleDissentPerCitizenPerDay: 0.012,
    calledOut: 0.5, // what somebody in a squad counts for in a room the silo lives off
    assignRounds: 12, // moves made one after another by a single press of an order
    shiftsPerDay: 8,
    restShiftsRequired: 2,
    // What everybody at a post pays in. The only steady source of chits, and
    // a silo of thirty earns about seven a day.
    chitsPerWorkerPerCycle: 0.03,
    // Under `handSalvageBelow` scrap people strip dark rooms by hand, so a silo
    // that has spent everything still has a way back.
    handSalvageBelow: 60,
    handSalvagePerCycle: 3,

    // ---- crewing order ---------------------------------------------------
    // Who gets posted where, when there is somebody spare to post. This was
    // `power.defaultPriority` until now, which is the order rooms are *shed*
    // in during a brownout — a different question with a different answer.
    // You cut the Laboratory before the water plant; you do not crew the
    // water plant's twelfth post before the Laboratory's first.
    //
    // The order below is "what stops if nobody is standing here":
    //  - Water, food and power first. Nothing else is a question until these
    //    are answered.
    //  - Recycling above Air Filtration, which looks wrong and is not. A
    //    filtration bay with no crew still delivers 55% of its capacity
    //    (economy.js pays uncrewed passive provision at that rate), so the
    //    first mechanic posted to one buys 45% of a bay. The first engineer
    //    posted to a recycling plant buys 100% of the scrap and fuel it
    //    makes, and the fuel is what the generators burn.
    //  - The Laboratory eighth, above every comfort and every military room.
    //    Nothing else in the game makes a research point; power_efficiency,
    //    the yields, decon and all four suit tiers are behind one. Under the
    //    old shared list it was twenty-second, then twelfth, and at neither
    //    position did a small silo reliably get anybody into it — measured,
    //    one scientist at day 275 and nobody through most of the two hundreds.
    //  - Then the surface chain, then order, comms and schooling, then the
    //    rooms whose absence costs nothing this month.
    staffingPriority: [
      'water_reclaimer',
      'hydroponics',
      'generator_hall',
      'reactor',
      'recycling',
      'air_filtration',
      'workshop',
      'laboratory',
      // The Foundry, on exactly the argument that put the Laboratory above it.
      // Nothing else in the game *makes* alloy. Sealed caches and surface
      // salvage turn some up, which is what carries a silo before the first
      // Foundry, but neither is something a player can plan around: the
      // Foundry is the only tap you can open. Two whole progressions run
      // through it: every floor below the shoring line is bought with it, and
      // so is every tier of env-suit. It sat thirteenth, below the canteen and
      // the maintenance bench, which meant the one room that unlocks both
      // halves of the late game was the first bench to stand empty whenever
      // people were short.
      //
      // Measured over a 900-day campaign: the Foundry existed for 821 days and
      // was uncrewed for 277 of them — a third of its life — while the silo
      // spent 221 days unable to afford the alloy a floor costs to shore — 8
      // in the Mids rising to 27 on the Shaft Floor.
      // Not a supply problem. The same run finished with 3,119 alloy banked
      // and 9,309 smelted; it was starved in the middle and drowning at the
      // end, because the bench only got people once everything else had them.
      'foundry',
      // Immediately below it, and for the same reason one step further on:
      // nothing else makes coolant, and an uncrewed Heat Exchange is a dark
      // Reactor, which is four generator halls' worth of power standing still.
      'heat_exchange',
      'chem_lab',
      // Ammunition, on the same argument as the three rooms above it: nothing
      // else in the game makes any at a rate that matters, and every
      // expedition the silo will ever run carries two rounds per person per
      // day. Only what is fired is spent — the rest comes home — but a squad
      // that meets something spends it all. At sixteenth it was built on day 134 and then
      // crewed on two of the next 167 days, which is a room the silo paid 280
      // scrap and 16 alloy for and never once used.
      'munitions',
      'clinic',
      'maintenance_bay',
      'cafeteria',
      // No 'suit_bay'. It has no `staff` block — see the note on the room —
      // and `openSlots` skips anything without one, so a rank for it is never
      // read. A dead entry in a hand-ordered list reads as a decision.
      'armory',
      'sheriffs_office',
      'radio_room',
      'schoolhouse',
      'training_yard',
      'archive',
      'deep_mine',
      'protein_vats',
      'holding_cells',
    ],
    // How many places down the list a room slides for each post it has
    // already filled. Output scales with the crewed fraction and a room at
    // zero crew produces nothing at all, so the first post of an important
    // room is worth more than the fourth post of a slightly more important
    // one — but not infinitely more, which is what a pure breadth-first fill
    // assumes. At 0 this is the old behaviour: saturate each room in list
    // order before starting the next.
    //
    // Six puts one person in the Laboratory, the Armory and the Radio Room
    // before a fourth in the greenhouse. With people arriving every other day a
    // silo is always short of hands, and a new room nobody ever stands in is
    // the same as no new room.
    staffingDepthPenalty: 6,
    // How far past demand generation has to be before a hall stops attracting
    // crew. Not zero: the plant has to lead the load, because a restored room
    // draws the moment it lights and a hall crewed to exactly today's demand
    // browns out tomorrow's. A fifth is about one restoration of headroom.
    powerSlack: 0.2,
    // And how far down the crewing order a hall with that surplus goes: two
    // people's worth of depth, below salvage, air, the workshop and the benches.
    surplusRankPenalty: 12,
    // The same for food and water: this many days in store, and still filling.
    surplusDays: 7,
    surplusScrap: 0.5, // the same for salvage, as a share of what the stores hold
    // How much further down the list a post has to be before its holder is
    // moved to a room with nobody in it.
    moveGap: 5,
    // Water or food this close to gone pulls people off other work, as a
    // brownout does for the halls.
    shortDays: 8,
  },

  // ---------------------------------------------------------- research ---
  research: {
    // Per fully crewed bay per shift. At two minutes a day and two or three
    // scientists, 6 finishes the first node about three days after the first
    // Laboratory is lit and one more every three to six days after that.
    pointsPerLabPerCycleBase: 6,
    scientistSkillWeight: 0.9,
    archiveBonus: 0.25,
    openArchivesBonus: 0.2,
    maxQueue: 5,
    // Points to work out where one lost part is, by the reward tier of the
    // ground it lies on. The next trip there brings it home.
    traceCost: { 2: 3000, 3: 6000, 4: 12000 },
  },

  // ------------------------------------------------------------- order ---
  order: {
    start: 64,
    max: 100,
    min: 0,
    driftToward: 50,
    // The line below which the Order figure is drawn as a warning rather than
    // as normal. It sits under `driftToward`, so reaching it means the silo is
    // genuinely losing its grip rather than merely drifting: deaths,
    // overcrowding, idle hands, an execution.
    //
    // It lived in the `unlocks` block, as the level that opened the Order
    // panel. That gate was rewritten to read only things the reducers
    // increment — a gate under the drift attractor opened the panel and then
    // closed it again two days later — which left this number with no reader
    // at all, while `ui/panels/policy.js` had grown its own inline `45`
    // alongside it. One number, two homes, neither of them right.
    warnBelow: 45,
    driftRate: 0.25,
    kiaPenalty: -3,
    birthBonus: 1.5,
    executionPenalty: -6,
    victoryBonus: 4,
    tradeBonus: 1,
    surplusFoodBonus: 0.8,
    sheriffBonusPerLevel: 1.6,
    deputyBonus: 0.7,
    dissidentMultiplier: 1.35,
    dissentKept: 0.8, // of yesterday's, when nothing new feeds it
    uprisingThreshold: 25,
    uprisingConsecutiveDays: 3,
    uprisingChancePerDay: 0.34,
    // The mayor's one quick answer to an angry silo, and somewhere for a full
    // larder to go: days of food for everybody in one night.
    feast: { foodEach: 4, everyDays: 6, order: 10, morale: 8 },
    maxPoliciesBase: 2,
    policyPerAdminSkill: 40, // 2 + floor(adminSkill / 40)
    crime: {
      baseChancePerDay: 0.05,
      /**
       * WHAT LIVES IN THE ROOMS YOU NEVER TURNED ON.
       *
       * Silo 12 is inherited, and opening a level hands the silo five rooms it
       * has not paid for and cannot yet crew. Without a cost to that, the whole
       * game is "open the next level", because a seal is cheap and what is
       * behind it is free — a hundred and forty levels of dark rooms nobody
       * has any reason not to unseal.
       *
       * So the dark is not empty. People who do not want to be found live in
       * the parts of the building nobody has switched on, and the more of it
       * there is the more of them there are. It gives depth a running cost
       * rather than a one-off price, and it makes restoring a room and
       * stripping one out into two answers to the same question — both of them
       * remove a hideout, and which is right depends on whether the silo can
       * crew what is in there.
       *
       * `perHideout` is per seized room per day, on top of the base rate.
       * Measured at 0.004 on a silo four levels down carrying sixteen unlit
       * rooms: 24 crimes in 400 days becomes 47, the dark adding 139% to a base
       * rate of about 0.05. That is a pressure a player can feel without being
       * a death sentence — order scaling alone can already swing the same
       * number by 90% — and it is measured, not asserted: see wiring §82, which
       * rolls the same four hundred days against the same silo with the seized
       * rooms taken out of it.
       */
      perHideout: 0.004,
      // No matter how much of the building is dark. Past this the silo is
      // telling the player something they have already been told, and a
      // certainty every day is a metronome rather than a threat. It binds at 55
      // seized rooms — eleven levels opened and never switched on — so it is a
      // backstop rather than a working number: obedient campaigns peak around
      // twenty to thirty.
      hideoutChanceCap: 0.22,
      orderScaling: 0.9, // lower order -> more crime
      curfewMult: 0.5,
      theftFraction: 0.05,
      sabotageConditionHit: -45,
      investigationDays: 3,
      wrongVerdictOrder: -8,
      rightVerdictOrder: 5,
      // Evidence points at the culprit on average and at an innocent often
      // enough that a verdict is a real decision, not a formality.
      evidenceSignal: 0.5,
      evidenceNoise: 0.38,
      evidencePerDeputy: 0.05,
    },
  },

  // --------------------------------------------------- standing orders ---
  // `sim/directives.js` ranks every order that applies by weight and shows the
  // top one. Bands: 85+ people die of it, 70-84 the silo stops growing without
  // it, 41-69 the next new thing, under 41 ordinary growth.
  directives: {
    weight: {
      raid: 97,
      raid_held: 43, // one the squad should turn away
      power: 92,
      air: 90,
      decon: 89,
      housing: 88,
      shore: 88, // minus the floor's integrity
      repair: 85, // minus the room's condition
      satellite_order: 80,
      staff: 78,
      staff_more: 41, // second and third pairs of hands
      research: 62,
      margin: 61,
      power_soon: 70, // a brownout too small to hurt yet
      scrap_income: 75,
      parts_income: 74,
      alloy_income: 45, // the next level is waiting for it
      squad: 60,
      squad_fill: 59,
      squad_more: 42,
      breach_kit: 56,
      arm: 55,
      suits: 54,
      train: 46,
      doctrine: 45,
      issue_loot: 44,
      restore: 40,
      launch: 39,
      trace: 41, // before the trip it is for
      wear: 47, // another maintenance crew
      unrest: 91, // three days of it and the mayor can be gone
      unrest_soon: 63,
      relief: 39, // so that a launch can follow
      sortie: 26, // under the next seal: something for a squad to do on a quiet day
      call: 35,
      wake: 58, // hands for every other order on the list
      kit: 43, // the next rung of guns, plate and suits
      trade: 38,
      pact: 37,
      talk: 36,
      sweep: 36,
      upgrade: 34,
      hideouts: 32,
      excavate: 30,
      policy: 28,
      conquest: 26,
      refit: 22,
      excavate_later: 20, // with this many dark rooms the next seal can wait
    },
    // The first of each kind a silo should light, best first.
    first: {
      recycling: 79, workshop: 77, laboratory: 76, armory: 65, airlock: 64, suit_bay: 63,
      radio_room: 57, clinic: 53, training_yard: 52, maintenance_bay: 51, sheriffs_office: 48,
      schoolhouse: 47, chem_lab: 46, cafeteria: 43, barracks: 42, foundry: 41, munitions: 41,
    },
    lifeSupportTop: 95, // minus the days left, down to runwayFloor
    runwayFloor: 60,
    // A shortage further off than this is not an order yet.
    horizonDays: { water: 20, food: 20, fuel: 10, filters: 8 },
    alarmDays: 5, // with nothing to press about it, it is only said this close
    thinMargin: 0.12, // food or water made, over what is used
    enoughMargin: 0.2, // past this another room of it is waste
    airMargin: 0.08,
    brownoutBad: 1.1, // wanted over made, past which it outranks everything
    // What salvage and parts should bring in a shift before growth comes first.
    scrapWanted: { base: 8, perHead: 0.12 },
    partsWanted: { base: 0.8, perHead: 0.02, stock: 80 },
    bedsSpare: 3, // fewer than this and the next arrivals sleep on the floor
    bedsPlenty: 12,
    wornBelow: 50, // where a running room is worth patching before a new one
    feastKeeps: 2, // days of food still on the shelf after a feast
    wornMany: 5, // this many below it is more than the crews can keep up with
    lookahead: 4, // levels down the plan an order may point at
    darkEnough: 8, // dark rooms past which the next seal can wait
    postsOpen: { least: 6, share: 0.12 }, // empty posts, with nobody free, past which no more are wanted
    savingDays: 8, // a price further off than this is not something being saved for
    sleepersWithin: 3, // levels down, that a silo short of hands is told to dig for people
    talkEveryDays: 5,
    launchLeast: 1, // the worst of the forecast for the near ruins, below which nobody is told to go
    launchOdds: 1.1, // the same for anywhere further out
    shelves: { digs: 1.6, days: 6 }, // room for this many levels' price, and this many days of food and water
    most: 12, // of one kind of room, past which another is not suggested
    squadsAt: [120, 300], // people here before a second squad is worth having, and a third
    launchEveryDays: 4, // a squad wants a few nights in its own bed
    // A sortie is a day trip, so it is asked for more often, and only of people
    // who are nearly whole, against somebody they should beat.
    sortie: { everyDays: 2, odds: 1.4, health: 75 },

    healthyEnough: 50, // squad health to be sent outside
    doseLimit: 30,
    // Parts left alone by guns, suits and ranks, so there are always some to
    // light the next room with. More of them before a Workshop is running.
    partsKept: { without: 35, with: 12 },
    gateAhead: 8, // levels before a tier gate to start on the research for it
    filtersKept: 12, // left in the store after washing a squad down
    // A big order somebody is close to affording holds back what would spend
    // the same stores.
    holdAbove: 50,
    holdDays: 1,
    unaffordablePenalty: 40,
    waitPenalty: 45, // an order with no button never hides one that has one
    capPressure: 0.8,
    satelliteWarnOrder: 45,
    hideoutWarnAt: 10,
    hideoutFromFloor: 20, // stripping rooms out is not advice for a young silo
  },

  // ---------------------------------------------------------- military ---
  military: {
    missedAtHome: 0.75, // what a fighter who runs the water, food, air, power or salvage counts for
    squadMin: 4,
    squadMax: 8,
    maxSquads: 6,
    trainingSkillPerDay: 1.5,
    trainingAmmoPerDay: 2,
    // The combat skill at which a garrison stops being four people standing in
    // a corridor. Below it, `directives.js` raises a standing order to train,
    // because nothing else in the game ever mentions that the Training Yard or
    // the training assignment exist — measured, a 223-person silo fifty
    // expeditions deep had exactly one person above 40.
    //
    // 40 rather than a rounder number because it is where the raid table above
    // starts to bend: it is roughly the skill at which four defenders on home
    // ground stop losing to Dust Runners, which is the second of the four
    // bands and the first one a peaceful silo is likely to meet. Reaching it
    // from a green squad is about twenty days of training at 1.5 a day, which
    // is a real commitment of ammunition and of four people who are then not
    // outside earning.
    trainedEnough: 40,
    barracksFoodPerSoldierPerDay: 0.4,
    garrisonOrderBonusPerSquad: 2.5,
    readinessWeights: { training: 0.3, equipment: 0.3, health: 0.2, morale: 0.1, ammo: 0.1 },
    stipendChitsPerSoldierPerDay: 0.5,
  },

  // -------------------------------------------------------------- gear ---
  gear: {
    durabilityMax: 100,
    // Charged per surviving member per fight, from `applyResolution`. This sat
    // here read by nothing for the project's whole history — `GEAR_WEAR` had a
    // reducer and no dispatcher — so every weapon in every campaign finished
    // at 100 and the Armory's repair loop never ran. Measured at 6: five
    // unrepaired fights cost 16 points against a Warband at the door. See the
    // table in combat.js.
    durabilityLossPerCombat: 6,
    // STILL READ BY NOTHING, and left that way on purpose rather than wired
    // in the same pass. Per-combat wear alone already takes a weapon down 30
    // points across a five-floor hold, and a second, unmeasured source on top
    // of it would make the balance question "is gear wear right?" impossible
    // to answer — two variables, one measurement. Wire it, or delete it, but
    // do it against its own numbers.
    durabilityLossPerExpeditionDay: 1.5,
    repairPerCyclePerQuartermaster: 2.2,
    repairScrapPerPoint: 0.35,
    suit: {
      integrityMax: 100,
      repairAlloyPerPoint: 0.2,
      repairPartsPerPoint: 0.1,
      // `degradePerHourOutside` was one array doing two jobs — the dose
      // multiplier and the integrity burn — for four suits. Both now live on
      // the item, as `stats.shielding` and `stats.wear`, at the same values
      // the array held. Splitting them is what lets the Registry Skin be a
      // better suit: dose already clamps at 100 on every band a tier-4 suit
      // can reach, so a suit that only shielded better would be a stat the
      // player cannot see.
      //
      // What fraction of an hour outside actually lands on the seals. This was
      // an inline 0.35 in expedition.js and a second inline 0.35 in
      // conquest.js — two copies of one tunable, in a project whose rule is
      // that every tunable lives here. Both now read this.
      wearHoursFraction: 0.35,
      degradePerCombatHit: 5,
      breachRadPerHour: 12,
      breachHealthPerHour: 1.5,
    },
  },

  // -------------------------------------------------------- expeditions ---
  expedition: {
    // Never more than `every` trips from reward tier `from` or better without one.
    // The next suits need these, and at their odds alone some silos waited 100 days.
    sure: { suit_weave: { from: 2, every: 2 }, reactor_core: { from: 3, every: 4 } },
    hoursPerDay: 24,
    decon: {
      shiftsPerMember: 1,
      // Filters to hose down one returning body. The Chem Lab is the only
      // thing in the silo that makes filter media, and it makes 0.6 a shift
      // against an air plant that burns 0.05 a shift per filtration bay — both
      // figures from the room definitions in src/data/rooms.js, which is where
      // a room's own upkeep lives — so a silo large enough to need six bays and
      // small enough to staff exactly one Chem Lab is running 0.6 against 0.3,
      // a two-to-one surplus on paper. On paper is the whole of it: the Chem
      // Lab is 13th in `power.defaultPriority` and 11th in
      // `jobs.staffingPriority`, so it is among the first rooms a silo at the
      // edge of its generation stops running, and the airlock burns another
      // 0.05 a shift on top. At 2 a head a four-person decon cost 8 filters,
      // and measured, the squad was suited, armed and standing at the airlock
      // from day 172 and did not get through it until day 284. 1 halves the fare without
      // making decon free — it is still the reason a Chem Lab is on the
      // critical path, and skipping it still spreads the dose through the
      // whole silo.
      filtersPerMember: 1,
      radRemovedFraction: 0.75,
      skipRadSpreadFraction: 0.3, // fraction of squad rad pushed into the silo
      skipOrderPenalty: -4,
    },
    supplies: {
      foodPerMemberPerDay: 1.4,
      waterPerMemberPerDay: 1.6,
      medsPerMemberPerDay: 0.2,
      ammoPerMemberPerDay: 2,
    },
    bands: [
      {
        key: 'near',
        name: 'Near ruins',
        travelDays: 1,
        radPerHour: 2,
        rewardTier: 1,
        suitTier: 1,
        encounterWeightShift: 0,
      },
      {
        key: 'mid',
        name: 'Mid waste',
        travelDays: 3,
        travelDaysMin: 2,
        radPerHour: 5,
        rewardTier: 2,
        suitTier: 2,
        encounterWeightShift: 1,
      },
      {
        key: 'deep',
        name: 'Deep waste',
        travelDays: 5,
        travelDaysMin: 4,
        radPerHour: 9,
        rewardTier: 3,
        suitTier: 3,
        encounterWeightShift: 2,
      },
      {
        key: 'approach',
        name: 'Silo approach',
        travelDays: 6,
        travelDaysMin: 5,
        radPerHour: 7,
        rewardTier: 3,
        suitTier: 3,
        encounterWeightShift: 2,
      },
      {
        key: 'scar',
        name: 'The Scar',
        travelDays: 10,
        travelDaysMin: 8,
        radPerHour: 15,
        rewardTier: 4,
        suitTier: 4,
        encounterWeightShift: 3,
      },
    ],
    encountersPerTravelDay: 1,
    survivorRecruitChance: 0.55,
    survivorRadRange: [5, 45],
    survivorDissidentChance: 0.18,
  },

  // ----------------------------------------------------------- mutation ---
  mutation: {
    levels: [1.0, 1.35, 1.8],
    // level chance shifts with distance band + total elapsed days
    baseWeights: [0.72, 0.22, 0.06],
    bandShift: 0.09, // per band index, moves weight to higher levels
    dayShiftPer100Days: 0.11,
    modifiers: [
      { key: 'irradiated', name: 'Irradiated', radOnHit: 4 },
      { key: 'carapaced', name: 'Carapaced', incomingMult: 0.7 },
      { key: 'frenzied', name: 'Frenzied', damageMult: 1.5, healthMult: 0.7 },
    ],
    modifierChance: 0.35,
  },

  // ------------------------------------------------------------ combat ---
  combat: {
    weights: { str: 0.3, agi: 0.2, combat: 0.5 },
    // What a weapon tier used to be worth, and what a tier of armour used to
    // add, both now live on the item: `items[].stats.power` and
    // `items[].stats.dr`. The crafted four carry exactly the numbers that were
    // here — [1.0, 1.4, 1.9, 2.5] and 1 + tier * 0.12 — so nothing tuned
    // against them moved. A tier is a rank; a stat is a trade-off, and the
    // looted kit needed to be able to say "harder-hitting and hungrier",
    // which one array indexed by tier cannot.
    //
    // What is left here is the one case with no item to hang it on.
    unarmedPower: 0.8, // bare hands, and a weapon nobody has heard of
    // Party size at or below which Spearhead pays. `squadMin` is 4, so this
    // is "a squad at its smallest" — a player who takes Spearhead is choosing
    // to run under-strength on purpose, and paying for it in headcount at the
    // door.
    // Commending a soldier: what it costs and what it gives.
    //
    // The tree has seven slots and a fixed total price of 142, so a silo that
    // plays well runs out of things to buy with about a third of the campaign
    // left — measured, the best seeds earn 285 and can spend 142, and the
    // Scar, the ground that pays four a run, opens *after* most seeds have
    // already filled the tree. The richest ground in the game was paying in a
    // currency that had stopped meaning anything.
    //
    // This is the sink, and it is the thematically exact one: a commendation
    // is a thing you give a soldier. It also answers a real gap — nothing else
    // in the game makes anyone better at fighting, and a militia's mean combat
    // skill *falls* across a campaign because recruits arrive worse than the
    // veterans they replace. Turnover never stops, so neither does the sink.
    commendCost: 8,
    commendSkill: 3,
    spearheadMaxParty: 4,
    ammoFactorFull: 1.0,
    ammoFactorEmpty: 0.45,
    moraleModBase: 0.8,
    moraleModRange: 0.4,
    sizeModPerLog2: 0.08,
    ambushSwing: 0.25,
    terrainSwing: 0.15,
    suitIntegrityMin: 0.7,
    // One die for the whole fight: strength is multiplied by e^(luck x normal).
    // Every percentage the player is shown is worked out from this number, so
    // the fight and the forecast cannot drift apart. See outcomeOdds in battle.js.
    luck: 0.5,
    luckClamp: 2.5, // in units of `luck`: past about 3.3 to 1 a fight is safe
    leaderChaDivisor: 50,
    leaderCombatDivisor: 100,
    raiderFleeLossFraction: 0.4,
    // `cas` is the share of them who go down, `dies` the chance that somebody
    // who goes down is dead. The rest are carried home badly hurt.
    outcomes: [
      { min: 2.0, key: 'decisive', name: 'Decisive victory', cas: [0.0, 0.05], dies: 0.1, loot: 1.3, win: true },
      { min: 1.35, key: 'victory', name: 'Victory', cas: [0.08, 0.18], dies: 0.12, loot: 1.0, win: true },
      { min: 0.95, key: 'costly', name: 'Costly victory', cas: [0.2, 0.35], dies: 0.15, loot: 0.8, win: true },
      { min: 0.75, key: 'stalemate', name: 'Stalemate', cas: [0.15, 0.3], dies: 0.15, loot: 0.2, win: false },
      { min: 0.45, key: 'defeat', name: 'Defeat', cas: [0.35, 0.6], dies: 0.2, loot: 0, win: false, gearLost: true },
      { min: -Infinity, key: 'rout', name: 'Rout', cas: [0.6, 0.9], dies: 0.35, loot: 0, win: false, gearLost: true },
    ],
    injury: {
      scratch: [3, 16], // health lost by somebody still standing at the end
      wound: [35, 60], // and by somebody who went down and lived
      // What stays with them for life. Only for those who went down, and never
      // in a fight that was won easily.
      permanentTraitChance: 0.25,
      permanentTraits: { scarred: 5, shellshocked: 3, crippled: 2 },
    },
    casualtyWeightExponent: 1.6, // weak members die first, inversely to unitPower
  },

  // ------------------------------------------------------------ battle ---
  // The player's half of a fight: sim/battle.js. A fight nobody planned is
  // fought with the plan the screen would have opened with.
  battle: {
    frontShare: 0.5, // how much of a squad may stand in front
    frontPower: 1.12, // in front you are closer and you hit harder...
    frontRisk: 1.9, // ...and you are far likelier to be the one who falls
    backRisk: 0.55,
    goodPower: 1.45, // the tactic suits this enemy
    goodLosses: 0.75,
    badPower: 0.72, // the tactic plays into their hands
    badLosses: 1.25,
    maxCarry: 3, // of each kind of kit, per fight
    grenadePower: 0.05,
    grenadePowerCrowd: 0.1,
    medkitSaveChance: 0.4,
    withdrawSaveChance: 0.75, // for each of them who was still to go down
    withdrawWound: [8, 20],
    badlyHurt: 50, // health at which somebody counts as badly hurt in a report
    // ---- the forecast ----
    // Words by the real chance of winning.
    verdicts: [
      { min: 0.97, tone: 'good', text: 'Your side should win easily.' },
      { min: 0.75, tone: 'good', text: 'In your favour.' },
      { min: 0.58, tone: 'warn', text: 'A little in your favour.' },
      { min: 0.43, tone: 'warn', text: 'Even.' },
      { min: 0.03, tone: 'bad', text: 'Against you.' },
      { min: -1, tone: 'bad', text: 'Your side will lose this.' },
    ],
    // ---- the watching ----
    maxFoesShown: 14,
    baseSeconds: 14,
    secondsPerFoe: 0.7,
    maxSeconds: 24,
    shotEvery: [0.1, 0.34],
    fleeShare: 0.4, // of the last people standing on a losing human side
    hurtShownAt: 10,
  },

  // ---------------------------------------------------------- arrivals ---
  // People at the airlock: the way a silo gets a workforce.
  arrivals: {
    firstDay: 1,
    everyDays: 1.5,
    dirtyChance: 0.25,
    cleanMeds: 6,
    admitOrder: 1,
    refuseOrder: -2,
    lowOrder: 35,
    lowOrderSlower: 2,
    crowdAt: 80, // past this many people, word stops travelling so far
    crowdSlowsEvery: 60,
    // Spare beds are what people ask about first.
    bedsWanted: 8,
    bedsFaster: 0.75, // the wait, with that many free
    noBedsSlower: 1.6, // and with none
    // Calling for settlers over the radio: the price at a hundred people, how
    // fast it rises with more, and how long before anybody listens again.
    call: { food: 150, scrap: 450, grows: 1.5, everyDays: 6, foodDaysKept: 4, parties: ['crew', 'caravan'] },
  },

  // ------------------------------------------- crates: what a crew puts aside (sim/crates.js) ---
  crates: {
    share: 0.18, // taking every crate adds this much to what the rooms make
    everyShifts: 2,
    most: 4, // waiting at once; after that nobody packs another
    fullAt: 0.95, // a store this full gets no crates
    least: { scrap: 5, food: 6, water: 8, research: 2, other: 2 },
    till: { cafeteria: 2 }, // rooms that sell rather than make: chits per bay a shift
  },

  // ------------------------------------- sleepers: people behind the seals (sim/sleepers.js) ---
  sleepers: {
    foodEach: 8,
    waterEach: 8,
    ages: [18, 44],
    morale: 58,
    // Below the first ten levels: the share of levels with anybody on them, and how many.
    percent: 26,
    count: [2, 4],
  },

  // --------------------------------------------------------- city: refit rooms and neighbours ---
  city: {
    goodNeighbour: 0.2, // a good partner next door: this much more, each side
    badNeighbour: -0.2,
    // How long a refit takes: a bay's price over this, plus a shift per extra bay.
    pricePerShift: 70,
    minShifts: 2,
    maxShifts: 6,
    shortlist: 6, // rooms on the refit sheet before "All rooms"
    // How the refit sheet ranks rooms. Points for one more of a thing a shift.
    worth: {
      food: 1.2, water: 0.7, scrap: 1.1, parts: 3, fuel: 1.6, meds: 3, filters: 3,
      alloy: 5, ammo: 0.8, ore: 0.4, coolant: 2,
      power: 0.5, // each unit of spare power, up to sparePower of it
      research: 9,
      wear: 2.5, // each point of condition put back
    },
    pointsPlenty: 900, // research waiting to be spent, past which another lab adds nothing
    sparePower: 12,
    worryDays: 12, // a store that runs out sooner than this counts for more
    shortMult: 2.5, // ...this much more
    plentyMult: 0.35, // a store that is growing already counts for this much
    peopleRoom: 8, // spare beds and spare air worth having
    perBed: 1.2,
    perBreath: 0.8,
    brownout: 1.2, // points lost for each unit of power the plant cannot make
    // The first working room of its kind, for rooms with no number to show.
    firstOf: {
      laboratory: 12, clinic: 9, cafeteria: 7, sheriffs_office: 6, airlock: 6, workshop: 6,
      recycling: 6, radio_room: 5, maintenance_bay: 4, schoolhouse: 4, armory: 4, suit_bay: 3,
      barracks: 3, training_yard: 2, holding_cells: 1,
    },
    perScrap: 0.012, // points lost for each scrap it costs
    noCrew: 0.25, // a room with no crew or no power is worth this much of itself
    shelvesNeeded: 0.6, // stores fuller than this and no depot is called spare
  },

  // --------------------------------------------------------- goals, incidents, difficulty ---
  goals: {
    leftBehind: 1, // goals of a chapter that may be open when the next one starts
    // People who try the door while a goal is asking for a fight, a squad is
    // there to meet them, and nobody else has started one for this many days.
    doorstep: { everyDays: 9, strength: 0.1, strengthPerChapter: 0.06, strengthMax: 0.45 },
    guestDays: 4, // how long people sent by a reward wait at the door
    // Jobs asked for by residents and, later, by other silos.
    jobs: {
      firstDay: 1,
      slots: 2,
      slotsLater: 3, // once the other silos have started asking
      gapDays: 1, // between one job ending and the next being asked
      days: [5, 8],
      bankOver: [1.15, 1.45], // of what is in the store
      bankCap: 0.85, // and never more than this share of what fits
      sendCap: 0.7, // never ask for more than this share of the store
      payPerHead: 0.022, // jobs ask more and pay more as the silo grows
      payFrom: 25, // people
      payMax: 9,
      payFull: 0.85, // nobody pays in what your stores have no room for
      sendWorth: 1.5, // what goods sent to another silo are paid at, against what they are worth
      reputation: 7,
      order: 1,
      friendly: 0.65, // silos more aggressive than this do not ask
    },
  },
  // Questions between the scripted crises. The deck is data/incidents.js and data/callers.js.
  incidents: {
    firstDay: 2,
    chancePerDay: 0.9,
    repeatAfter: 14, // days before the same one can come round again
    maxOpen: 3, // with this many questions waiting, nothing new is asked
    days: 2, // how long one waits for an answer
    crisisDays: 2,
    sizePer: 35, // amounts are written for this many people...
    sizeMax: 5, // ...and grow with the silo up to this many times
    healthFloor: 12, // an incident can put somebody in bed, never in the ground
    roomFloor: 12,
    intelResearch: 30, // what a squad learns on the road is worth to the Laboratory
  },
  // People at the mayor's door, data/callers.js. Chances are rounded to a tenth
  // before they are rolled, so the card can say exactly what they are.
  callers: {
    least: 0.1,
    most: 0.9,
    // A run up the hatch: the quick come back, and the strong come back with more.
    hatch: { base: 0.42, agility: 0.055, health: 0.003, healthFrom: 70, oldFrom: 40, perYear: 0.006, scrap: 18, strength: 5.5, partsPer: 6, dies: 0.5 },
    walk: 0.7, // of the hatch chance, for somebody who only wants to look
    fight: { base: 0.42, combat: 0.006, strength: 0.012, tollAgain: -0.1 },
    vote: { base: 0.5, order: 0.02, orderFrom: 52 },
    draughts: { base: 0.3, wits: 0.07 },
  },
  // Multipliers read through sim/difficulty.js. 1 is Standard.
  //   raid      how strong the people who come for you are
  //   drain     what the silo eats and drinks
  //   decay     how fast rooms wear
  //   arrivals  days between people at the door
  //   income    what rooms make
  difficulty: {
    calm: { start: 1.3, raid: 0.7, drain: 0.85, decay: 0.7, arrivals: 0.8, income: 1.15 },
    standard: { start: 1, raid: 1, drain: 1, decay: 1, arrivals: 1, income: 1 },
    hard: { start: 0.75, raid: 1.35, drain: 1.2, decay: 1.4, arrivals: 1.35, income: 0.88 },
  },

  // --------------------------------------------------------- rivals: the other silos as opponents ---
  rivals: {
    // They start below the figures in data/silos.js and grow into them.
    startShare: [0.52, 0.68], // rolled per silo, so no two worlds open alike
    growShare: 1.15, // of the table figure: the ceiling they grow towards
    ceilingPerDay: 0.05, // and the ceiling itself creeps up
    // Points a day: [base, extra at full aggression or greed].
    military: [0.12, 0.34],
    economy: [0.1, 0.16],
    population: [0.12, 0.1],
    // One number for the league table. Same weights for them and for you.
    strength: { military: 0.45, economy: 0.3, population: 0.15, science: 0.1 },
    newsEveryDays: 8, // the same silo passing you back and forth is news once
    // Wars between other silos.
    minLiving: 12,
    warDays: [18, 34],
    warClashEveryDays: 7,
    warSpoils: 0.14, // of the loser's arms and stores
    holdingEconomy: 4,
    economyPerHolding: 40, // outposts at the start: one for every so many points
    // Wars with you stop when nothing has happened for this long.
    warFizzlesAfterDays: 26,
    declareWarReputation: -55,
    declareWarChance: 0.04,

    // ---- raids on you ----
    firstRaidDay: [5, 6],
    firstRaidCount: [2, 3],
    leadDays: [2, 4],
    gapDays: [10, 14],
    gapAfterLoss: 2.2, // they got what they came for
    gapAfterPaying: 1.4,
    gapAfterCostly: 1.15, // you turned them back and buried somebody for it
    gapAtWar: 0.65,
    gapEase: 1, // the more often they have hurt you, the longer they stay away
    gapPerEnemy: 0.08,
    reach: 6, // silos away on the first day
    reachPerDay: 0.12,
    warlike: 0.4, // aggression at which a silo comes without a reason
    grudgeReputation: -20,
    // Points of force: base + perDay x day, times who is coming, times how
    // much you have worth taking, times the difficulty.
    // Nobody sends an army for twenty people: under `people` of yours the
    // party shrinks with you, down to `smallest`.
    force: { base: 12, perDay: 1.7, military: [0.7, 0.6], wealth: [0.5, 1], people: 50, bySize: 1.5, smallest: 0.2, max: 12000 },
    // How hard a raid is once the door has been made ready. They want you to be
    // this many times as strong as they are and no more: `early` on the first
    // day, falling to `ratio`. `answer` is how much of the gap they make up; at
    // 1 nothing you built would matter. `dial` is how far the difficulty moves
    // it. To make every raid harder or easier, turn `ratio` first.
    scouted: { early: 8, falls: 0.95, ratio: 0.8, answer: 0.9, dial: 1.7 },
    storySize: 2, // a story's raid, as a share of an announced one: its strength times this
    leaveAloneUnder: 14, // people: a silo this empty has nothing left to rob
    // They bring as many as they think they need. A good deal fewer after a win,
    // which is what stops one lost raid turning into three, and a little more
    // each time you turn them away: least when it cost you somebody.
    nerve: { afterWin: 0.7, afterCostly: 0.05, afterLoss: 0.12, min: 0.5, max: 1.1 },
    bandForce: [55, 190, 420], // which of the four raider bands that force is made of
    maxCount: 40, // past this they come better armed, not in greater numbers
    payPerForce: 6,
    payMost: 0.34, // of the stores, for the first price: what they take from an empty door
    paySplit: { scrap: 0.6, food: 0.4 },
    paidAgain: 1.35, // each time you pay, the next price is higher
    volunteers: [4, 8], // at least this many besides a squad; with nobody else there, two more than are coming
    volunteerAge: [16, 60],
    hurtUnder: 75, // people still mending are called after everybody who is not
    hurtPenalty: 60,
    postPenalty: 20, // how much better a hand at work must be to be called; double for power, air and water
    bracedDoor: 0.5, // on top of everything the rooms add
    allyAtDoor: { defense: 0.12, alliance: 0.2 }, // likewise, for each silo sworn to come
    allyMost: 0.4,
    restDays: 14, // a silo that has just fought is much less likely to come next
    heatPerSortie: 0.5, // how much likelier they are to come after you hit them
    heatDecay: 0.96,
    lossOnRepelled: 5, // arms they do not get back

    // The Anvil's tithe, after its ultimatum.
    titheEveryDays: 20,
    titheRefusedDays: 40,
    titheForce: 4,
    titheRefusedSize: 1.25,

    callDays: 3,
    callReputation: 22,
  },

  // --------------------------------------------------------- people: the law, and what the card says ---
  people: {
    sentenceDays: 20, // in holding, for a charge
    holdLongerDays: 10,
    holdLongerOrder: -2,
    caseDays: 4, // how long a finished case waits for a verdict
    coldCaseOrder: -3,
    // Morale at and above which each word is used, best first.
    moods: [[75, 'in good spirits'], [55, 'content'], [40, 'getting by'], [25, 'unhappy'], [0, 'close to breaking']],
    unhappyBelow: 40,
    postsShown: 5, // on the card, before "show all"
  },

  // --------------------------------------------------------- sorties and occupied levels ---
  sorties: {
    targets: [3, 5],
    refreshDays: 5,
    lastDays: [4, 7],
    // Against the raid force for the same day: a convoy has guards, an outpost
    // has a garrison.
    force: { convoy: 0.7, outpost: 1.15, ambush: 0.85, aid: 1 },
    ambush: { convoy: 0.4, outpost: 0, ambush: 0.6, aid: 0.2 },
    // How many times as strong as them your best squad is, at the hardest and
    // the easiest: a convoy is a safe bet, an outpost has to be planned. They
    // guard what they have as well as they have to, so a stronger squad finds
    // stronger targets, and those carry more. `early` is how much kinder the
    // first days are, and `falls` how fast that wears off.
    match: { convoy: [2, 3.2], ambush: [1.4, 2.4], outpost: [1.05, 1.8], aid: [1.3, 2.2], answer: 0.9, early: 2.5, falls: 0.93 },
    // Loot, in stores worth about one scrap each.
    loot: { base: 60, perForce: 3, convoy: 1, outpost: 1.7, ambush: 0.8, aid: 0.5 },
    lootMax: 4000,
    reputation: { convoy: -12, outpost: -20, ambush: -6, aid: 0 },
    enemyOfMyEnemy: 4,
    dose: { convoy: [3, 6], outpost: [4, 9], ambush: [2, 4], aid: [4, 8] },
    noSuitDose: 1.5,
    order: 2,
  },

  // ------------------------------------------------- levels somebody lives on ---
  occupied: {
    firstFloor: 5, // nothing lives above this
    firstChance: 0.5, // until one has been met...
    sureBy: 6, // ...and by this level one has been
    chance: 0.26,
    first: { enemy: 'squatters', count: [2, 3] },
    // Who, by depth. Weights; counts are the enemy's own range times `size`.
    depths: [
      { from: 5, size: 0.7, who: { squatters: 6, scrappers: 3, husks: 4 } },
      { from: 12, size: 1.1, who: { squatters: 4, scrappers: 5, husks: 3, shamblers: 3 } },
      { from: 21, size: 1.7, who: { squatters: 2, scrappers: 3, dust_runners: 4, shamblers: 4, rippers: 3 } },
      { from: 49, size: 1.9, who: { dust_runners: 3, slag_crews: 4, rippers: 4, bloats: 4 } },
      { from: 77, size: 2, who: { slag_crews: 4, bloats: 4, hulks: 3 } },
      { from: 105, size: 2, who: { warband: 2, hulks: 4, bloats: 3, broodmother: 1 } },
    ],
    scratchSize: 4,
    scratchHealth: 45, // nobody below this is asked
    terrain: 0, // they know the rooms, you know the stairs
    orderAtRatio: 2.5, // only told to go when it should cost nobody
    orderWeight: 60,
    crimePerFloor: 0.05, // added to the daily chance of a crime
    crimeCap: 0.2,
    theftEvery: 3, // days between raids on your stores, per level
    theftFraction: 0.03,
    theftMax: 30,
    // Salvage for a level cleared: base plus a bit for every floor of depth.
    salvage: { scrap: [40, 4], parts: [5, 0.5], meds: [2, 0.2], ammo: [6, 0.6] },
    hiderChance: 0.3, // somebody was hiding from them and comes out
    // Squatters can be talked to.
    joinOrder: -2,
    joinThief: 0.25, // one of them carries on stealing
    evictBase: 0.35, // chance that being told to go is enough
    evictPerRatio: 0.08, // better odds in a fight are more persuasive
    evictMax: 0.8,
    evictOrder: -1,
  },

  // ------------------------------------------------------------- world ---
  world: {
    daysPerTick: 1,
    stabilityDrift: 0.06,
    collapseAtStability: 0,
    collapseRefugeeChance: 0.45,
    collapseRaiderHostChance: 0.3,
    warChancePerDayPerPair: 0.016,
    warStabilityDrain: 0.5,
    warMilitaryDrain: 0.45,
    radioIntelChancePerDay: 0.3,
  },

  // -------------------------------------------------------- diplomacy ---
  diplomacy: {
    evaluateEveryDays: 3,
    reputationWeight: 0.6,
    offerWeight: 120, // how much a generous offer is worth in accept-score
    offerFloor: 25, // stops tiny asks producing enormous ratios
    needDiscount: 0.4, // offering what they need is worth up to 40% more
    fearBonus: 25,
    aggressionPenaltyWeight: 40,
    honestyWeight: 8,
    honestyDeals: 5, // how many kept deals count: after that they know you
    paranoiaWeight: 40,
    memoryDecayPer10Days: 1,

    memoryFloorFraction: 0.15, // never fully forgets
    thresholds: {
      merchant: 12,
      technocrat: 22,
      isolationist: 40,
      warlord: 40,
      agrarian: 6,
      opportunist: 16,
      archivist: 44,
      theocratic: 34,
      democratic: 18,
      nomadic: 12,
      militarized: 30,
      slaver: 18,
      fractured: 12,
      scientific: 16,
      industrial: 24,
      unknown: 95,
    },
    // A silo answers one message of a kind at a time.
    cooldownDays: {
      hail: 1, gift: 3, trade: 4, share_intel: 3, trade_agreement: 6, nap: 6,
      defense_pact: 6, alliance: 8, tribute: 8, threaten: 5, war: 0, peace: 3,
    },
    intelReputation: 6,
    maxAskRatio: { ally: 1.5, other: 1.1 }, // nobody sends more than this many times what you offer
    maxReputationPerDay: 12,
    callToArmsChance: 0.05, // per ally, every time the diplomacy day comes round
    allyCallToArmsRefusalRep: -40,
    allyCallToArmsBroadcastRep: -10,
    treatyBreakRep: -35,
    giftRepPerValue: 0.05,
    giftsUpTo: 55, // standing a gift can still raise. Past it they want deeds: trades, jobs, help at their door
    tradeRepPerDeal: 2,
    sweepPower: 8, // what turning the dish takes out of the battery
    radioRangeTiers: [6, 12, 19], // how many silos each radio tier can reach
  },

  // ---------------------------------------------------------- alerts ---
  alerts: {
    // Things whose exhaustion kills people, watched by days-of-runway rather
    // than by level — a full tank with a negative flow reads as safe and is
    // not, and by the time the number visibly moves there are days left.
    runwayWatch: ['water', 'food', 'fuel'],
    runwayWarnDays: 8,
    runwayCriticalDays: 3,
    // A room wears out silently and then stops, and if it was the generator
    // hall the whole silo stops with it — production ends, the tanks drain in
    // three days, and the first the log says about it is "has failed
    // completely", which by then is an obituary rather than a warning.
    conditionWarnAt: 35,
    conditionCriticalAt: 18,
    // Salvage throughput the silo should be running, per hundred residents.
    // Scrap is the universal currency — rooms, repairs and excavation are all
    // priced in it — so a silo whose income is below this cannot act on its
    // own advice, and every order it is given is one it cannot pay for.
    // There is a floor as well as a rate. Costs are not proportional to
    // population — a Generator Hall is 180 scrap whether forty people or four
    // hundred need it — so a purely per-head target reads "income is fine" in
    // a small silo that in fact cannot afford a single room. At forty-four
    // residents the old figure asked for 2 scrap a shift, which is eleven days
    // of total income per generator; the standing order sat on "Build a
    // Generator Hall" for 49 days running and never once became payable. These
    // match the thresholds the autopilot uses, which is the heuristic that
    // survives 200 days.
    scrapBasePerCycle: 5,
    scrapPerCyclePerHundred: 3.3,
    partsBasePerCycle: 1.5,
    partsPerCyclePerHundred: 0.6,
    // Labs bank points whether or not anything is being researched, and the
    // only signal was a badge on a nav button that looks the same on day one
    // as on day two hundred. A silo can run a staffed laboratory for most of
    // a year and complete nothing.
    idleResearchDays: 4,
  },

  // ------------------------------------------------------------ raid ---
  //
  // What happens when somebody comes to *you*. Until this existed the world
  // could put a raiding party on the airlock, write a line in the log, and
  // then do nothing at all: `PENDING_RAID` wrote `world.pendingRaid` and
  // nothing in the game ever read it. The coaching line in shell.js said
  // "Squads defend the silo; without one, the raid takes what it wants",
  // which was the clearest statement of a mechanic this game did not have.
  //
  // It is the only fight the player does not choose. Everything else in the
  // military layer is opt-in — you decide to open the airlock — so this is
  // what makes an Armory worth building for a reason other than leaving.
  raid: {
    // The beat between the alert and the assault. One day, so the warning is
    // a warning rather than a result: long enough to recall nobody (a squad
    // outside is days away and stays outside, which is the point) and long
    // enough for the player to see the alert before the outcome lands.
    graceDays: 1,
    // Defending ground you know, into combat's `terrainSwing`. +1 is the top
    // of that scale, and a silo corridor against people who have never seen
    // the inside of it is as one-sided as terrain gets in this game.
    homeTerrain: 1,
    // Raiders come as one of the four human bands in data/encounters.js. An
    // announced raid says which band and how many; one with only a strength
    // is read off this ladder and sized by `sizeScale`.
    bandByStrength: [0.25, 0.45, 0.7],
    // The bands are sized as roving forces met in the open. A raiding party is
    // a detachment of one.
    sizeScale: 0.5,
    // What the silo itself adds to whoever is standing there, per level of each
    // room in service. A share of their strength, and the forecast lists it.
    defence: {
      airlock: 0.06, armory: 0.1, training_yard: 0.07, sheriffs_office: 0.06, holding_cells: 0.03,
      maxLevels: 5, // of one kind, all its rooms together
      reservesPerBarracksLevel: 2,
      maxReserves: 8,
    },
    // What they carry off. Portable things only — nobody walks out with a
    // reclaimer, and power and water are not in barrels. Ammunition is on the
    // list on purpose: losing a raid makes the *next* one harder to fight,
    // which is what stops a sacked silo from shrugging it off.
    theftKeys: ['scrap', 'parts', 'food', 'meds', 'ammo', 'alloy', 'fuel'],
    // What they never find: enough to mend the scrubbers and eat for a week.
    theftKeeps: { scrap: 60, parts: 15, food: 120, meds: 8, fuel: 30 },
    // With nobody standing in the way they take a third of the stores. Enough
    // to hurt a silo that ignored the warning, not enough to end it — this is
    // a setback, and a game that deletes a campaign for one missed alert
    // teaches the player to distrust the alert rather than to act on it.
    undefendedTheft: 0.34,
    // Beaten defenders slow them down even when they lose.
    theftOnLoss: { stalemate: 0.08, withdrew: 0.15, defeat: 0.18, rout: 0.24 },
    // And they break something on the way out: condition off one room near the
    // door, but never enough to put it out of use. Not when they are held.
    // The more of them there were, the more rooms.
    damage: [45, 70],
    damageEvery: 14,
    damageFloor: 20,
    damageDepth: 4, // how many of the top levels that are running they get to
    // A raid turned back costs no stores and leaves some behind: this much for
    // each of them who does not go home.
    leftBehind: { scrap: 6, ammo: 3, parts: 1 },
    // Nobody armed, nobody trained, and a door that opens. Deaths are drawn
    // from whoever was nearest, which is not a squad and not a choice.
    undefendedDeathChance: 0.55,
    undefendedDeathsMax: 3,
    orderOnRepelled: 6,
    orderOnSacked: -14,
    // What the attacker thinks of you afterwards. Positive on a repulse
    // deliberately: see the note at the dispatch site in sim/raid.js for why a
    // symmetric penalty made the grudge path inescapable.
    //
    // +6 against -20 is not forgiveness. It takes four clean repulses to undo
    // one sacking, so a silo that keeps beating you off eventually stops
    // bothering, and one that gets through keeps coming.
    reputationOnRepelled: 6,
    reputationOnSacked: -20,
  },

  // -------------------------------------------------------- conquest ---
  conquest: {
    scoutRunsRequired: 2,
    scoutFailAlertRep: -12,
    undermineDefenseReduction: 0.25,
    breachSquadsRequired: 2,
    breachSuitTier: 3,
    // What it takes to get through somebody else's door.
    //
    // The ladder gated the breach on charges, two squads and tier-3 suits, and
    // on nothing the squad was *carrying*. So a party could walk up to a
    // sealed silo with pipe guns — power 1, pierce 1, twenty-two scrap and
    // four parts apiece — and the game would let them try.
    //
    // `pierce` is the stat the weapon table already scales for exactly this,
    // and the Breaching Carbine is named for the job: tier 3, pierce 3,
    // "short, heavy, and unpleasant to be in front of at any range". It and
    // the Breacher Plate — "built for standing in a doorway somebody else is
    // shooting at" — were craftable, described in those words, and required by
    // nothing.
    //
    // 2.5 is the line, and it is deliberately between the tiers rather than on
    // one. A squad of Service Rifles (pierce 2) cannot force a door however
    // many of them there are; a squad of Breaching Carbines (3) can; and a
    // mixed party gets through if most of it is carrying the right thing,
    // which is what the mean rather than the minimum is for. Nobody has to
    // re-equip the whole squad to move the ladder one stage.
    //
    // It is reachable two ways, which is the point of putting it on a stat
    // rather than on an item id: craft it behind Firearms III, or bring back a
    // Garrison Rifle or a Rail-Carbine (pierce 4) from the surface. Salvage is
    // a route to the door, not just to a better damage number.
    breachPierce: 2.5,
    holdCombats: 2,
    holdGarrisonDays: 30,
    // ---- how hard they fight back ----
    //
    // Taking a silo is meant to be the hardest thing in the game: harder than
    // holding your own door on the same day. Everybody defends their own home,
    // so even the weakest silo has `garrison[0]` to put on the door, and
    // `garrison[1]` more for each point of its military rating. The difficulty
    // setting moves it the same way it moves raids.
    //
    // For scale, four ordinary soldiers of day 110 against defences already
    // undermined, as your strength over theirs: about 1.5 at the softest silo,
    // 1.2 in the middle of the table, 1 at the Anvil, and there are three
    // fights to win. Their own door that day stands at about 1.5, once. To make every silo easier or harder to take,
    // turn `garrison[0]`.
    garrison: [380, 2.9],
    // They answer the force at the door, and it is less than linear: a party
    // twice as strong meets a garrison only 1.41 times as heavy, so bringing
    // more and training them is always worth doing. The reference is a minimum
    // squad in decent kit; below it the answer would weaken them, so it stops.
    garrisonResponse: 0.5,
    garrisonReferenceForce: 130,
    garrisonEach: 45, // force to a head, for how many are seen at the door

    // ---- what taking a silo is actually worth ----
    //
    // Conquest paid nothing at all. `resolveRun` had no loot pipeline, so five
    // sorties and a month of fighting returned the satellite stream and
    // literally nothing else — measured against salvage on the same band with
    // the same squad over 330 days: +950 stores and 0 artifacts, against
    // +4,257 and 25. Since eleven of the forty-eight research nodes and all
    // three endings are artifact-gated, that is not a weaker option, it is a
    // strictly dominated one, and a strictly dominated option is dead content
    // whatever else is true of it.
    //
    // The fix is deliberately not "make conquest pay like salvage". It pays
    // for different things, so that the two are a choice:
    //
    //   salvage    a steady, repeatable, artifact-rich trickle off the ground
    //   conquest   one large sack, a shot at what is in their archive, and
    //              then a permanent share of everything they make
    //
    // Both figures come off the world table's own columns, which is the other
    // thing this buys: `power.economy` and `power.science` have decided almost
    // nothing for the player until now. A rich silo is worth robbing and a
    // clever one is worth reading, and the table has been saying which is
    // which for six phases.
    sack: {
      // Units of stores per point of the target's `power.economy`, split
      // across what a storeroom actually holds. Ferrous, the richest silo in
      // the table at economy 90, gives 990 — under a quarter of what 330 days
      // of salvage returns, but
      // arriving at once, and on top of the satellite.
      perEconomy: 11,
      keys: ['scrap', 'parts', 'alloy', 'food', 'meds', 'ammo', 'fuel'],
      // The breach opens the storerooms; the hold is what lets you empty them.
      breachShare: 0.35,
      // Chance per artifact on their table, per point of `power.science`. At
      // science 66 that is a 33% shot at each. This is the only reason to
      // choose a clever target over a rich one, and the only artifact source
      // in the game that is not a dice roll on the wasteland.
      artifactChancePerScience: 0.005,
      // Which table they are drawn from. Tier 3 is the deep band's — a silo
      // that has been standing since the collapse has the same class of thing
      // in it as the deep ruins, which is the fiction and also keeps
      // `origin_shard` (tier 4, the Scar) as something you have to walk to.
      artifactTier: 3,
      // What comes off their armoury racks, per point of `power.military` —
      // the column that until now decided only how hard the fight was, and
      // paid nothing for having been hard. At The Anvil's 95 that is 0.95 a
      // piece per sack against Selby's 0.20, so a hard silo is worth roughly
      // five times a soft one. Split across the breach and the hold on
      // `breachShare`, like the stores and the archive.
      //
      // Neither of these is craftable. Beating somebody who had a Garrison
      // Rifle is the only way to hold one.
      gearChancePerMilitary: 0.010,
      gearTable: ['garrison_rifle', 'slag_plate'],
      // The hardest silos keep something the benches cannot make.
      //
      // Tier-5 otherwise exists only behind `env_suit_4`, which lands with a
      // hundred and twenty days left in a campaign, so the top of the ladder
      // was reachable by exactly one route through a closing door. This is
      // the second one, and it is the one the player asked for: the harder
      // the target, the better what is on its racks. Below `sackEliteMinimum`
      // it pays nothing at all, so softening up Selby is not a farm.
      // 50, because 60 was unreachable. Measured across six campaigns the
      // reference player takes nineteen silos and the hardest is rated 58, so
      // a threshold of 60 meant this branch never once executed — priced
      // content behind a door nothing opens, which is the exact fault this
      // branch has spent its life removing. At 50 it fires on the top few
      // targets and can be measured; a player who deliberately goes after The
      // Anvil at 95 gets roughly twice the yield of one who takes a mid silo,
      // which is the gradient the whole idea is for.
      sackEliteMinimum: 50,
      sackEliteChancePerMilitary: 0.008,
      sackEliteTable: ['rail_carbine', 'compact_cuirass'],
    },

    // ---- what a stage costs to actually attempt ----
    //
    // The four stages were a status readout and nothing else: `canAdvance`
    // was read only by the radio panel to draw a reason string, and
    // `CONQUEST_PATCH` was dispatched from nowhere in src/ — only by
    // test/conquest.mjs, driving the reducer by hand. The panel's own note
    // said "Four stages, each a separate expedition", and the expedition
    // record has carried unused `target` and `purpose` fields since Phase 5.
    // These are the numbers that make that sentence true.
    band: 'approach', // which expedition band a conquest run goes out on
    // A scout run that goes badly tells them you were looking. That is the
    // stated cost of failure in CONQUEST_STAGES, and `scoutFailAlertRep` is
    // what it is worth; this is the ratio below which a run counts as seen.
    scoutSpottedBelowRatio: 1,
    // How hard the two non-combat stages are to pass, against the root of the
    // target's military rating. See `contest` in sim/conquest.js for why it is
    // the root and not the rating itself. Undermining is the harder of the
    // two because it has to touch something rather than just look at it.
    // Measured, 60 seeds a cell, against silo military ratings across the
    // world table's real spread (20 / 48 / 66 / 95), with a party of four:
    //
    //                 tier-2 kit          tier-4 kit
    //   scout         26 / 7 / 2 / 0      59 / 52 / 43 / 41  (of 60)
    //   undermine      8 / 0 / 0 / 0      54 / 43 / 33 / 26
    //
    // 1.6 was the first value and it made the scout stage a formality for
    // anyone holding good weapons — 53 of 60 against the hardest silo in the
    // game — which quietly killed `scoutFailAlertRep`. A cost that never
    // lands is not a cost, and "Failure alerts them" is the only thing the
    // stage risks. At 2.6 a well-equipped party still scouts the soft targets
    // almost every time and gets caught on The Anvil about a third of the
    // time, which is what makes sending them a decision.
    scoutDetection: 2.6,
    undermineDetection: 3.6,
    // What each body over `squadMin` costs an approach run. A stealth job is
    // one a small team does better, which is the only thing making the size
    // of a conquest party a decision rather than "always send everyone".
    approachSizePenalty: 0.09,
    // The breach is one fight against everybody they can put at the door. Then
    // two more inside, each against most of them, with what is left of the
    // squad and of what it carried in: no resupply, which is the difficulty of
    // the stage.
    breachGarrisonScale: 1,
    holdGarrisonScale: 0.8,
    holdAmmoDecayPerFight: 0.25,
    // Losing the breach or the hold is not a reset to zero. The stage stands
    // and can be tried again; what it costs is the squad that tried it. There
    // is no `holdFailuresAllowed` — there was one, read by nothing, and a
    // constant that describes a rule the code does not have is the exact
    // defect this module was written to remove.
    // What a silo's own order reads the day it is taken, and the number that
    // makes `holdGarrisonDays` mean something.
    //
    // It was 5, against a `revoltOrderThreshold` of 20 — so an ungarrisoned
    // satellite was already below the line before the first day's decay was
    // applied, and revolted immediately, every time. That made
    // `satelliteDecayPerDay` dead weight: its value could be -0.001 and
    // nothing would change. It also made the `hold` stage's own description —
    // "then 30 days of garrison or they revolt" — wrong by thirty times and
    // wrong in shape: it described a slide and delivered a cliff.
    //
    // 62 is derived, not picked: (62 - 20) / 1.4 is exactly
    // `holdGarrisonDays`. A silo you take and walk away from throws you out a
    // month later, which is the sentence the panel has always shown the
    // player. Garrisoned, it warms from 62 at `satelliteWarmPerDay`.
    conqueredStartOrder: 62,
    satelliteEfficiency: 0.4,
    satelliteOrderPerDay: -1, // what each satellite costs *your* order, daily
    // What a held silo sends home each day, before the three scalings below
    // it. These were literals in sim/world.js — 18 and 10 — which is both
    // against the rule that every tunable lives here and the reason nobody
    // noticed a satellite was running at a loss.
    //
    // The arithmetic, at the old numbers. Yield is
    // `base * (economy/100) * satelliteEfficiency * (order/100)`, so Selby at
    // economy 97 and the starting order of 62 scaled to 0.24: 4.3 of its
    // specialty and 2.4 chits, 6.7 a day. Measured across every satellite-day
    // of two full campaigns the average was 4.05. Its garrison is six
    // soldiers at `barracksFoodPerSoldierPerDay` 0.4 and
    // `stipendChitsPerSoldierPerDay` 0.5 — 5.4 a day — before the six
    // foregone jobs and the Order. A holding cost more to keep than it sent
    // back, which is not "a permanent share of everything they make"; it is a
    // tax on winning.
    //
    // At 60/30 the same silo sends 14.4 and 7.2, about 22 a day. Against a
    // mature silo's measured 242-293 a day of gross production that is 8% —
    // visible on the counters, worth the garrison, and nowhere near enough to
    // replace the surface programme. Three of them is a quarter of a second
    // economy, which is what taking a third of the world should feel like.
    satelliteYieldPerDay: 60,
    satelliteChitsPerDay: 30,
    // What happens to the occupied silo's own order. Warming needs a squad
    // sitting on it; without one the place slides toward throwing you out.
    // One garrison squad per satellite is the real price of Dominion — six
    // silos means six squads standing still, fed and paid, forever.
    satelliteWarmPerDay: 0.6,
    satelliteDecayPerDay: -1.4,
    revoltOrderThreshold: 20,
  },

  // ---------------------------------------------------------- render ---
  // ---------------------------------------------- feel: how the silo sits in the hand ---
  feel: {
    bayWidth: 138, // css pixels across one bay when standing close
    signScale: 1.35, // css pixels per art pixel above which rooms get words on them
    tapBox: 44,
    zoomMs: 300, // stepping back or in
    holdMs: 280, // a finger held on somebody this long picks them up
    carryEdge: 64, // holding them this near an edge scrolls the silo
    carryScroll: 0.16, // world units per ms
    goodFit: 70, // percent at a post; under okFit is a waste of them
    okFit: 50,
    focusAt: 0.42, // how far down the glass a floor it is sent to ends up: over the middle, room for a card under
    peek: 38, // world pixels of sky left showing above floor 1
  },

  render: {
    // Below this health a citizen is drawn limping rather than walking. It is
    // a rendering threshold, not a simulation one, but it decides what the
    // player sees and so it lives here like everything else that does.
    injuredBelowHealth: 45,
    // How many people are drawn at one post, and loose on one floor. A silo of
    // two hundred and fifty has forty residents on a residential floor, and
    // drawing all forty produces a wall of overlapping heads that reads as a
    // rendering fault rather than as a crowd. A handful, well spaced, says
    // "busy" far better — the roster is where the real headcount lives.
    maxCitizensPerRoom: 5,
    // Off-shift people per floor. Raised from 8 once `idleFloor` stopped
    // stacking the entire off-shift population onto two floors: with everyone
    // dealt across the residential floors instead, 12 is a busy corridor
    // rather than a smear, and the lanes in `citizenX` keep them apart.
    maxIdleCitizensPerFloor: 12,
    // ---- the great stair --------------------------------------------------
    //
    // The silo has had a "central stairwell" since the first cutaway and it
    // was six pixels of translucent grey behind the rooms — a line, not a
    // building. It is the one piece of architecture that ties a hundred and
    // forty-four floors into a single place, and nothing used it: no citizen
    // has ever been drawn anywhere but on a floor.
    //
    // 22 wide, at the boundary between slot 2 and slot 3 (WORLD_W / 2), so it
    // lands between bays rather than through the middle of one. It draws over
    // the rooms rather than behind them, because a stairwell in a cutaway is a
    // shaft the floors open onto — hiding it behind the nearest bay is what
    // made it read as a scratch on the glass.
    stairWidth: 22,
    // Switchback flights: one leg per floor, alternating direction, which is
    // what reads as a staircase at this size. A true spiral needs more pixels
    // across than the shaft has.
    stairStepsPerFlight: 5,
    // ---- who is on it -----------------------------------------------------
    //
    // Off-shift people go places. Each one is given a slow deterministic
    // journey — the same id-and-time arithmetic as every other position in the
    // renderer, so a paused silo and a resumed one draw the same frame — and
    // spends this share of it on the stair rather than on a floor.
    //
    // A tenth keeps the shaft busy without emptying the floors. Measured over
    // two minutes of a day-220 silo of 99: 8.6 people on the stair in an
    // average frame against 91 drawn in total, 35 different people over the
    // run, each covering a median of eleven floors. That is one person every
    // couple of landings — traffic rather than a procession.
    stairTravellerFraction: 0.1,
    // And the share for somebody who is posted, which has to be much smaller.
    //
    // A silo at full employment has almost nobody off shift — measured over
    // eight hundred frames of a day-150 silo, sixteen people used the stair,
    // one was an adult and none held a post — so a hundred and forty-four
    // floors of building had the school run and nothing else moving between
    // them. Letting workers travel is what fills the shaft; the fraction is
    // what stops it emptying the rooms.
    //
    // 0.03 against 0.1: three workers in a hundred are between floors at any
    // instant, which reads as a building with people going about their day and
    // leaves the bays at ninety-seven per cent of what they were. The rooms
    // are the point; the stair is the seasoning.
    postedTravellerFraction: 0.03,
    // How long one journey takes, end to end, in seconds. Long enough to see
    // somebody arrive, short enough that the shaft is never the same two
    // people for a minute.
    stairJourneySeconds: 26,
    // Morale at or below which somebody off shift heads for the mess rather
    // than a bunk. Not a simulation threshold — nothing in population.js reads
    // it — but the difference between a silo whose traffic is random and one
    // where a bad week visibly fills the cafeteria.
    //
    // 55 rather than the 25 the roster flags as "low morale": by the time
    // somebody is flagged they are an emergency, and the point of this is the
    // ordinary drift of people who are merely fed up.
    //
    // It rarely decides anything today, and that is worth writing down rather
    // than discovering later: measured across two silos, everybody on the
    // stair is either a schoolchild or somebody with nowhere particular to be,
    // because every adult with a partner or a trade has a post and people at
    // posts do not travel. The clause is right and its turn has not come.
    messBelowMorale: 55,
    tileSize: 32,
    floorHeight: 40,
    floorWidth: 384, // 6 slots * 64
    slotWidth: 64,
    maxSpritesPerFrame: 400,

    /**
     * How far in a pinch can go, as a multiple of "the whole silo across the
     * screen".
     *
     * There was no zoom at all. On a phone the cross-section is six slots in
     * about 380 pixels, so a citizen is twelve pixels tall and a room fixture
     * forty — every one of the 522 baked frames drawn too small to look at.
     * Three is the point where a single floor fills the view and a citizen is
     * a person rather than a mark, which is what makes the art worth having
     * and the silo worth leaning into.
     */
    maxZoom: 3,
    citizenFloorsRendered: 3,
    // ---- what people are doing when they are not at a post ----------------
    //
    // Before these, every off-duty citizen in the silo was drawn walking, for
    // ever, because the only question the renderer asked was "do they have a
    // post". Measured over a 200-day campaign the game used two of its five
    // animations; idle and sleep were unreachable and 110 baked frames were
    // never displayed.
    //
    // An off-duty citizen alternates between wandering and standing still on a
    // cycle seeded from their id, so a corridor has people moving through it
    // and people loitering in it rather than a procession.
    idleWanderSeconds: 11,
    idleStandFraction: 0.45,
    // ---- what people are doing *at* a post --------------------------------
    //
    // Somebody at a post used to be pinned to a mark. `citizens.js` read
    // `still = onDuty(c) ? !!room : …`, so a citizen with a room never moved a
    // pixel — the walk cycle in the atlas, six frames of it, was drawn for
    // off-duty people and for nobody else. A working silo rendered as rows of
    // figures standing to attention, which is the one thing a working silo is
    // not.
    //
    // So a post is two places now, not one: the lane the crewing code deals
    // them, and a second station somewhere else in the same room. They work at
    // one, cross to the other, work there, cross back. The lanes still decide
    // where people *stop*, which is what stops a crowded post reading as a
    // pile of overlapping heads; what changed is that stopping is no longer
    // the whole of the job.
    //
    // The period is per-citizen (see `shiftPhase`), spread across this range,
    // so eight people at one post are on eight different rhythms rather than
    // marching. Under six seconds a post reads as agitated rather than busy.
    postCycleSeconds: [9, 21],
    // The share of a cycle spent standing at a station rather than crossing
    // between them. Split across the two stations, so at 0.72 a citizen is
    // working about a third of the time at each end and walking the rest.
    postDwellFraction: 0.72,
    // How far the second station sits from the first, as a share of the room's
    // usable width. Kept off 0.5 so two people who happen to share a rhythm
    // do not converge on the same middle.
    postStationSpread: [0.28, 0.62],
    // Two people standing near each other talk. The pairing is by adjacent
    // lane and costs nothing to compute, but pairing *every* neighbour made a
    // floor look like a staged crowd scene, so only some pairs strike up.
    talkWithinPx: 26,
    talkPairFraction: 0.55,
    // Night. Off-duty people on a floor with beds sleep through these shifts,
    // which is what finally makes the sleep frames reachable.
    nightShifts: [0, 1, 7],
    // The most unacknowledged deaths that can be marked at once, newest first.
    //
    // Marks wait to be tapped rather than expiring, which is the point of
    // them — but a campaign kills people steadily, and a day-220 silo had
    // fifteen skulls standing in it at the same time. That is a graveyard the
    // player has to clear by hand before they can read their own floors, and
    // it buries the living. The older ones are not dismissed, only hidden:
    // clear one and the next comes up, so nothing is lost and the
    // cross-section never fills.
    maxDeathMarks: 6,
    // How close a tap has to land to clear a death mark, in world units. A
    // skull is 16 world units and test/mobile.mjs holds every control to 30
    // screen px, so the box is deliberately larger than the sprite.
    deathMarkTapRadius: 14,

    /**
     * How much bigger than a citizen the box that catches a tap on them is.
     *
     * The dead could be tapped and the living could not: the cross-section
     * answered to a room and to a grave, and everybody walking about on it was
     * scenery. A sprite is 12x16, which is under four millimetres on a phone
     * and moving, so the box it is caught by wants to be generous.
     *
     * But not this generous. At 5 the box is 22x26 in a 64x40 bay — a third of
     * the room — and a person standing anywhere near the middle of one took
     * every tap meant for it. The browser suite caught it immediately: the
     * check that taps a room to open its panel opened somebody's citizen card
     * instead. 2 keeps the box close to the figure, so a person wins when the
     * finger is on them and the room wins when it is not, which is the only
     * division a player will read as fair.
     */
    citizenTapMargin: 2,
    depthGaugeBarHeight: 3,
    cameraLerp: 0.18,
    // ---- flick to scroll ----
    // Letting go mid-drag used to stop the silo dead under the finger, which
    // reads as the gesture having been dropped rather than finished. These
    // give it a coast, in world units per millisecond.
    //
    // Velocity is smoothed across recent moves so one stray sample at the end
    // of a slow drag cannot launch the view; 0.35 keeps roughly the last three
    // moves. A release more than flingStaleMs after the last movement is a
    // finger that came to rest before lifting, and coasts nothing.
    flingVelocitySmoothing: 0.35,
    flingStaleMs: 90,
    flingMinVelocity: 0.02,
    // Per millisecond, so the coast lasts the same wall-clock time whatever
    // the frame rate: 0.995 sheds half the speed every ~140ms and settles in
    // about half a second, which is a coast rather than a slide.
    flingDecayPerMs: 0.995,
    flickerAmplitude: 0.06,
    flickerSpeed: 0.9,

    // ---- light, particles and the numbers that rise off a room ----
    fx: {
      maxParticles: 160,
      maxFloats: 24,
      floatMs: 1900, // how long a "+14" stays up
      floatRise: 9, // world px it climbs, from head height to the ceiling
      lightUpMs: 1100, // a lamp catching after a power cut
      restoredMs: 2600, // and the longer moment for a room just restored
      lampStepMs: 140, // one flicker of a lamp catching; three a second at most
      burst: 26, // sparks when a room comes back
      standbyLamp: 0.35, // powered, nobody at the post
      brownoutLamp: 0.6,
      brownoutDipSpeed: 7, // radians a second: about one dip a second
      darkFound: 0.62, // how black a room nobody has restored is
      darkOff: 0.5, // and one that has only lost its power
      barWidth: 42, // progress bar, world px
      barTop: 6,
    },
  },

  // -------------------------------------------------------- pacing ---
  pacing: {
    flavourChancePerDay: 0.3,
    // When each scripted crisis fires is *not* here. It is `atDay` on the
    // crisis itself in src/data/events.js, which is what sim/events.js reads
    // and what test/pacing.mjs checks against. There was a second copy of the
    // schedule in this block — same five keys, same five times — that nothing
    // had ever read, so moving a crisis meant editing one of two lists with no
    // way to tell which. The times belong beside the prose and the resolution
    // they schedule; a duplicate that cannot disagree loudly is worse than no
    // duplicate at all.
  },

  // ------------------------------------------------------- endings ---
  endings: {
    compactAlliesRequired: 8,
    registry: 9, // the silo that keeps the Record
    registryTrust: 60,
    apartDays: 6, // from one ending to the next
    // Held at once, not taken over a campaign — `events.js` reads
    // `world.satellites.length`, and a holding that revolts or collapses
    // leaves that list.
    //
    // This was 6, and 6 was unreachable by playing well rather than merely
    // hard. Two things made it so. Each holding needs a garrison squad
    // standing still on it for ever, so six means six squads fed, paid and
    // doing nothing else; and the neighbours are on a collapse timer the
    // player cannot touch. Measured across three 900-day campaigns: takeable
    // silos fall from 14 at day 100 to between 2 and 5 by day 700, while
    // `breaching_charges` — deliberately last in the research order — does
    // not land until day 423-514. By the time the door opens the room is
    // emptying, and two of those three campaigns ended with *no* standing
    // neighbours at all.
    //
    // The reference player peaks at 2, 1 and 1 concurrent holdings on the
    // three seeds. Three is therefore still beyond it: reaching Dominion
    // means deliberately building garrison squads it does not build and
    // taking silos it does not bother with, which is what an ending should
    // ask for. Six asked for a world that had stopped existing.
    dominionSilosRequired: 3,
    surfaceResearchRequired: 'origin_record',
  },

  // ------------------------------------------------------- unlocks ---
  // How much of itself the silo shows, and when. The gates themselves — which
  // panel arrives after which, and on what evidence — live in
  // src/sim/unlocks.js; only the numbers they read are here.
  unlocks: {
    // A resource earns a counter on the strip when the rooms the player has
    // built draw at least this much of it per cycle, summed at base rate.
    // Set above the two trickles the opening silo already runs — a generator
    // hall rated at 0.3 fuel a shift and a filtration bay at 0.05 filters,
    // both from their room definitions in src/data/rooms.js — because neither
    // is a decision for the first fifty days, and there is nothing in the
    // catalogue on the first morning that changes either figure. A number that
    // cannot be acted on teaches the player to stop reading the strip it sits
    // on.
    resourceDrawPerCycle: 0.5,
    // A trickle is not worth a counter: the opening salvage press makes 0.4
    // parts a shift, and the strip fits four numbers on the first morning.
    resourceMakePerCycle: 0.5,
    // ...and regardless of that, when the stock will be gone inside this many
    // days at the current rate. This is the safety net under the rule above:
    // it is what puts fuel and filters up before they stop the generators and
    // the scrubbers, whether or not the player ever builds something that
    // makes them. Deliberately wide, so a counter that appears does not
    // vanish again next cycle — closing a thirty-day gap means building a
    // producer, and building one puts the counter up permanently anyway.
    resourceRunwayDays: 30,
  },

  // ---------------------------------------------------- legibility ---
  // What the silo says about itself while you are watching it: the shift
  // report under the standing order, the flash on a counter that moved, and
  // how long an alert stays up. None of these change what happens; they
  // change whether you can tell what happened. Appended as its own section
  // because the numbers above were tuned against a green suite.
  legibility: {
    // How many shift-report lines the shell keeps for the Log panel's
    // Changes tab. Deliberately small: this is "what just happened", and the
    // permanent record is the log itself.
    changeLogMax: 40,
    // How long the line over the dock stands before it gets out of the way.
    // Everything it says is also in the Log, under Changes.
    changeShowMs: 6000,
    // How long a card that opened by itself takes no notice of taps.
    cardSettleMs: 600,
    // A store this many days from empty turns amber on the strip.
    lowStockDays: 3,
    // A resource whose net flow crosses zero is the single most useful thing
    // to say out loud — it is the moment a full tank starts emptying — but
    // during a brownout rooms shed and pick back up cycle by cycle and the
    // sign chatters. The deadband ignores rounding noise; the quiet period
    // stops the same resource being reported twice in a day.
    flowFlipDeadband: 0.25,
    changeQuietCycles: 8,
    // How long a counter that moved stays marked, and how far a stockpile
    // has to move in one shift before it counts as having moved at all —
    // whichever of the two is larger, so small stores are not permanently lit
    // and large ones are not silent.
    // How a counter moves to its new value.
    //
    // `counterEase` is the fraction of the remaining gap closed each paint, so
    // the roll always converges even though the target moves — a store both
    // fills and drains every cycle, and a fixed-duration tween restarts on
    // every change and never arrives. `counterSnapAt` stops it crawling the
    // last fraction for ever; `counterSnapAbove` skips the roll entirely for a
    // jump that is not a trickle, because rolling a counter from 300 to 4,000
    // after a catch-up is a slot machine rather than a readout.
    counterEase: 0.22,
    counterRollMs: 420,
    counterSnapAt: 0.5,
    counterSnapAbove: 120,
    counterFlashMs: 2600,
    stockMoveFraction: 0.04,
    stockMoveMin: 5,
    // The alert rail: how many cards stand at once, how long one lasts, and
    // how long a card that has been opened for its reason lasts. Both were
    // literals in shell.js.
    // One card stands at a time. Three did, and on an ordinary day eleven —
    // a brownout, a water warning and a worn room — the rail covered floors
    // one to seven, which was every room the silo had. The two-tap card is
    // worth reading; three of them at once are a blindfold. The rest of the
    // stack collapses to a count, and the player opens it when they want it.
    alertMaxCards: 1,
    // How many are kept behind that count before the oldest is let go.
    alertStackMax: 4,
    alertDwellMs: 7000,
    alertOpenedDwellMs: 14000,
    // Rooms named per side in a resource's own explanation. Beyond a handful
    // the list stops being an answer and becomes an inventory.
    resourceRoomsShown: 6,
    // How long the depth gauge marks a floor the player was just sent to, so
    // the eye can follow a jump made from a line of text.
    gaugeFocusMs: 2200,
  },

  // ---------------------------------------------------- wayfinding ---
  // Appended as its own section by the navigation/placement pass, so nothing
  // above it had to move. Everything here answers the same question from a
  // different angle: on a 390px screen, which of the things the silo could
  // show you right now is the one you are supposed to be looking at.
  wayfinding: {
    // ---- when the Order panel arrives ----
    // The old line was a live reading of `order.value`, which is pulled back
    // toward `order.driftToward` every day — so the gate could, and did,
    // close again two days after it opened. These two replace it with the
    // wreckage low order leaves behind, both of which are counters the
    // reducers only ever increment. See src/sim/unlocks.js.
    //
    // Two crimes rather than one: a single theft on day twenty is an
    // incident, and crime scales with disorder, so a badly run silo reaches
    // the second one sooner. Measured on three autopilot seeds, it trips on
    // days 45, 32 and 49 — fourth, third and fourth of the five panels. It is
    // not last and was never meant to be: the day-32 one is a murder with a
    // verdict waiting, and a panel the player is required to use has to be
    // there when the verdict is.
    orderCrimesBefore: 2,
    // …and the silo that is failing quietly rather than criminally. Six
    // funerals is well past what a stable silo of forty-four buries in the
    // first two months, and `stats.deaths` never travels backwards.
    orderDeathsBefore: 6,

    // ---- the catalogue ----
    // Twenty-nine rows, thirteen of them greyed, is three thousand pixels of
    // scrolling on a phone to find the sixteen things that can actually be
    // built. The locked ones are still worth *knowing about* — they are the
    // shape of the game ahead — so they were kept, collapsed behind one line
    // that said how many there were and what they were waiting on.
    //
    // Open now, because the player asked for it in as many words: "on
    // construction I still want to see what we can build, just have something
    // at the bottom that shows why it can't be built". That is what a locked
    // row already is — `catalogueRow` puts the reason under the name — and the
    // fold was hiding the answer along with the question. The scrolling cost is
    // real and was measured honestly; it is a price worth paying for a
    // catalogue that reads as the whole game rather than as sixteen things and
    // a closed door.
    lockedRowsCollapsed: false,
    // A room that has more free bays than this is not interesting enough to
    // print a number for; below it, the count is a warning that the silo
    // needs digging. It used to print "24 bays free" on every row,
    // identically, which is the definition of a chip nobody reads.
    baysChipBelow: 12,
  },
};

/** Derived, read-only helpers so sim code never re-derives time math. */
export const TIME = {
  ticksPerCycle: BAL.time.TICKS_PER_CYCLE,
  ticksPerDay: BAL.time.TICKS_PER_CYCLE * BAL.time.CYCLES_PER_DAY,
  ticksPerYear: BAL.time.TICKS_PER_CYCLE * BAL.time.CYCLES_PER_DAY * BAL.time.DAYS_PER_YEAR,
  cyclesPerDay: BAL.time.CYCLES_PER_DAY,
  cyclesPerYear: BAL.time.CYCLES_PER_DAY * BAL.time.DAYS_PER_YEAR,
  daysPerYear: BAL.time.DAYS_PER_YEAR,
};

export default BAL;
