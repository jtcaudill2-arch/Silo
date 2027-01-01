/**
 * raids.js: every number of raids, the Gate, what squads carry, and the other silos.
 *
 * Strength is a sum of small whole numbers that can be done in the head: people,
 * stars, weapons, the door, and what stands round it. balance.js reads this in as
 * BAL.fight, BAL.gate, BAL.gear, BAL.raids, BAL.outside, BAL.silos and BAL.places.
 *
 * The player never sees a strength as a number: only a bar, one of four
 * sentences, and at most four reasons.
 */
export const RAIDS = {
  // ------------------------------------------------------------- a fight ---
  fight: {
    person: 1, star: 1, // each person, and each star in a fight
    most: 24, // of ours in any fight, at the Gate and outside: whoever is best at it, whatever squad they are in
    steep: 5, // how sharply the stronger side wins: as strong is 50 in 100, a quarter stronger 75, half as strong again 88, twice 97
    // How hard do you push: how strong we are then, and how many are hurt.
    push: { hard: { times: 1.1, hurt: 2 }, steady: { times: 1, hurt: 1 }, cover: { times: 0.95, hurt: 0.5 } },
    // The bar shows the chance itself, from 0 to 1. From here on it says: You would hold; You would most likely hold; It could go either way. Below: They would most likely get in.
    // The first of them is a promise: from there on the bar is full and nobody loses. Somebody who loses after it feels cheated, however fair the dice are.
    words: { sure: 0.95, likely: 0.65, even: 0.35 },
    // Of those who fight, how many are hurt: [least, most] of them. In a won one times how close it was. A squad is a fifth of a young silo:
    // with more of them in bed than this it makes less scrap for a week after each raid, won or lost, and nothing gets built between days 20 and 35.
    // And half of the most of a lost one is no more than the most of a won one: in cover never more are hurt than without.
    hurtWon: [0.15, 0.3], hurtLost: [0.35, 0.6], spareMost: 0.8, // armor and Sandbags spare people, added up, and never more of them than this
    diesWon: 0.01, diesLost: 0.12, // each hurt person
    mayDie: 0.1, // from so many won fights in which somebody would die it is said before; and where it is not said, nobody does
    dead: { won: [0, 1], little: [0, 2], badly: [1, 3] }, // raiders get in seldom, and then it is meant to hurt: the fewest and the most in one fight: won, lost by a little, lost badly
    little: 0.8, // lost by a little: we had at least this share of their strength
    pullOutHurt: 0.35, // of those who would still have been hurt, when they are pulled back
    countMost: 60, // more of them than this are never counted or named: they are tougher ones then
    seconds: { easy: 8, close: 20 }, // a fight that is never in doubt, and one that is
    named: 4, // of those who are hurt, in the report; the others are counted
    mostShown: 14, shotEvery: [0.16, 0.42], flee: 0.35, // to look at: how many are drawn, seconds between two shots, how many of them run away
    waits: 30, // ticks a fight far away waits when there is no screen: half a part of the day
    waitsMs: 12000, // and with one: so long in real time, however fast the silo runs, for somebody to come and watch
  },

  // ------------------------------------------------------------ the Gate ---
  // In each list: Old door, Steel door, Heavy door, Blast door.
  gate: {
    door: [0, 10, 20, 30], // what the door itself adds
    price: [0, 300, 1200, 3000], opens: [null, null, 'heavy', 'blast'], // scrap; and the treasure that has to be won first
    spots: [1, 2, 3, 3],
    right: [15, 40, 70, 90], wrong: [5, 10, 15, 20], // a Turret against Many or a Trap against Tough, and the other way round
    bags: [10, 20, 35, 45], watch: [5, 10, 15, 20], // Sandbags (half the right thing) and a Watch post (as the wrong thing), against anybody
    spot: [60, 100, 400, 1000], free: 1, // scrap for one thing, put up or changed; and the first ever costs nothing
    spare: 0.25, // for each Sandbags: so many fewer of ours are hurt at the Gate
    notice: 1, // days sooner raiders are heard of, with a Watch post
    mend: 0.5, // of its price, for a broken one
    helps: { most: 3, free: 0.35, enough: 0.01 }, // what would help: never more than so many; days of scrap that even something free is taken to cost, for a choice is a choice; and less than this on the bar cannot be seen
    ready: 1, // days until something new stands there: the next morning
  },

  // ------------------------------------------------- what a squad carries ---
  // Weapons: for each person, against Many and against Tough. The second thing: armor adds for each person and spares this share of the hurt;
  // with a bag nobody in the squad dies, and they are up this many days sooner. The price is for one more set, made in the Armory.
  gear: {
    rifles: { many: 2, tough: 2, price: 300 }, magnetic: { many: 1, tough: 4, price: 1500 }, autoguns: { many: 4, tough: 1, price: 1500 },
    armor: { adds: 1, spare: 0.2, price: 300 }, plate: { adds: 2, spare: 0.4, price: 1500 },
    bag: { sooner: 1, spare: 0, price: 300 }, bags: { sooner: 2, spare: 0.2, price: 1500 },
    days: 1, // to make one
  },

  // ------------------------------------------------------------- raiders ---
  raids: {
    firstWarning: [7, 12], notice: 4, // the first are heard of this many days after a Barracks has been on offer, on the first of these mornings at the soonest and on the second at the latest, whoever they find; they come on the evening of the next day
    every: 6, rest: 9, // days from one to the next, and after they got in (if somebody stood there)
    // How strong: the middle between what the Gate of this silo is worth with everybody well and at home, and what such a silo has coming to it: `start`, so much
    // for every raid it has beaten, and the guards of the hardest silo it has beaten, as far as they are more than `over`: an easy win changes little. How many people live here counts for nothing: whoever grows fast is not
    // punished for it, and whoever builds more round the Gate than they have to loses less often. `match`: how much of it is the first of the two.
    // `most`: what is coming to a silo never grows past that, or whoever goes on winning would meet stronger ones without end, and lose more often for it.
    match: 0.42, start: 18, beaten: 8, hardest: { times: 1.1, over: 35 }, most: 240, times: 0.88, least: 10,
    eased: 0.8, // times that, right after they got in
    spread: 0.2, first: 0.75, // more or less by so much; and the very first ones are this strong
    angry: 1.1, angryDays: 10, // times as strong while a robbed silo has not forgotten it, for so long
    from: { near: 2, far: 4 }, // raids beaten in all before the harder silos start to come: `raids` 2 and 3 in data/silos.js
    many: 0.5, enemy: 3, // how often they are Many once everybody has been here; and an enemy is so much likelier to be the one who comes
    creatures: { from: 4, every: 3 }, // the fourth attack, and every third one after it
    floors: { little: 1, badly: 2, wander: 8, from: 15 }, // they wreck, and badly is also when nobody stood there. In a silo with `from` floors open they first run past some, up to one for each `wander` that are open, or it would be the same ones every time
    takes: 1, takeMost: 0.5, takeFirst: 0.5, // days of scrap for each floor, never more than this share of what is there; and the first ones, who wreck nothing
    inTheWay: 3, // people hurt when nobody stood at the Gate
    coils: 1, // in what they leave behind when they are beaten
    leaves: 4, // scrap they drop for each point of their strength when they are beaten: about what the silo makes in a day. What they take when they get in is about as much
    payDays: 2, payLeast: 0.5, payRound: 10, // days of scrap to make them go away: what there is in the stores, but not less than payLeast days of it and not more than payDays
  },

  // ------------------------------------------------------------- outside ---
  outside: {
    days: 2, // there and back
    wary: 10, // days a raided silo watches its door, and nobody can raid it
    half: 0.5, halfFor: 5, // of its guards are left when it was beaten at our Gate, for so many days
    coils: 2, // for a raid that was won
    haul: 2, // scrap for each person here: a day of it while the silo is small, and less once it is big, when it is for what else they bring
    take: 1.5, takeFrom: 250, takenGives: 0.6, // times its guards to take one; the people it needs; and scrap a day for each person here
  },
  silos: {
    friend: 40, enemy: -40, // liking, from -100 to 100
    gift: 15, rob: -60, take: -100, invite: { liking: -20, days: 2, every: 4, again: 10 }, // a call by radio: what it costs, when they are here, when anybody can be asked again, and when that silo can
    giftEach: 1.5, // scrap for each person here, for a present
    friendSends: 0.15, friendGift: 1.5, // a morning; scrap for each person here
    toWin: { friends: 8, taken: 3, pages: 3 }, // the three endings
    guests: { raid: [0.1, 0.2, 0.3], radio: [0, 1.1, 1.3], most: 20, stay: 1 / 3 }, // who comes home with a squad or when asked: so much of an ordinary group at the Gate, when we are no happier than they are, one step happier, or two (Unhappy, Fine, Happy). By radio more than one, because they come in place of the next. And so many of a silo never leave it
  },

  // ---------------------------------------------------------- new places ---
  // By the level of the place, where there are five of something.
  places: {
    armory: { share: [1, 0.9, 0.75, 0.6, 0.5] }, // of its price is what a set costs
    sheriff: { reach: [1, 2, 3, 4, 5] }, // floors without thieves; raiders do not get past it
    pool: { far: 2 }, // floors it reaches more than its level
    orchard: { share: 0.75 }, // of what a Farm grows
    laboratory: { share: [6, 5, 4, 3, 2] }, // days to work out one treasure
    station: { every: 3, share: [[5, 8], [5, 10], [6, 12], [7, 14], [8, 16]] }, // days from one train to the next, and who gets off
    dogs: 2, // how much nicer every home is with the dogs about
  },
};
