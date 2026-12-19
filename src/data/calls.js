/**
 * calls.js — the things that get as far as the mayor's door.
 *
 * A crisis (data/events.js) happens to the silo and tells you about it. A call
 * is the other thing: somebody is standing in front of the desk, it cannot be
 * both, and they are waiting. Every one of these has two or three answers and
 * no right one, because a question with a right answer never reaches a mayor.
 *
 * Rules for writing one:
 *
 *   Somebody in it has a name. `cast` binds real residents, so the person you
 *   decide about is the person you tapped on yesterday.
 *   Every answer costs. `hint` says what, in the plainest words that fit, and
 *   it is true: anything rolled is shown as odds and the same number is rolled.
 *   Short. The whole card fits on a phone without scrolling.
 *   Saying nothing is an answer, and the silo hears it.
 *
 * `do` returns { actions, text, later? }. `text` is what happened, `later`
 * queues another call some shifts from now with the same cast, which is how a
 * decision comes back.
 */

import { fullName } from '../sim/population.js';
import { nextFloorToExcavate } from '../sim/build.js';

// ------------------------------------------------------------- vocabulary ---

const res = (deltas) => ({ type: 'RESOURCE_DELTA', deltas });
const order = (amount, reason) => ({ type: 'ORDER_DELTA', amount, reason });
const morale = (amount) => ({ type: 'MORALE_ALL', amount });
const note = (c, text) => ({ type: 'CITIZEN_HISTORY', id: c.id, text });
const feel = (c, d) => ({ type: 'CITIZENS_PATCH', patches: [{ id: c.id, morale: clamp(c.morale + d) }] });
const hurt = (c, d) => ({ type: 'CITIZENS_PATCH', patches: [{ id: c.id, health: Math.max(8, c.health - d) }] });
const dose = (c, d) => ({ type: 'CITIZENS_PATCH', patches: [{ id: c.id, radiation: clamp(c.radiation + d) }] });
const die = (c, cause, text) => ({ type: 'CITIZEN_DIE', id: c.id, cause, text });
const clamp = (v) => Math.max(0, Math.min(100, v));
const first = (c) => c.firstName;
const pct = (p) => `${Math.round(p * 100)}%`;

// ------------------------------------------------------------------- cast ---

const living = (s) => s.citizenIds.map((id) => s.citizens[id]).filter((c) => c && c.status !== 'dead');
const inside = (s) => living(s).filter((c) => c.status !== 'expedition' && c.squadId == null);
const adults = (s) => inside(s).filter((c) => c.age >= 18 && c.age < 62);
const children = (s) => inside(s).filter((c) => c.age >= 6 && c.age < 16);
const elders = (s) => inside(s).filter((c) => c.age >= 55);
const running = (s, type) =>
  Object.values(s.silo.rooms).filter((r) => r.type === type && !r.found && r.staff.length > 0);

/** `n` different people out of a pool, or null when there are not that many. */
function some(rng, pool, n, not = []) {
  const left = pool.filter((c) => !not.includes(c));
  if (left.length < n) return null;
  const out = [];
  while (out.length < n) out.push(left.splice(Math.floor(rng.next() * left.length), 1)[0]);
  return out;
}
const cast = (names, people) =>
  people ? Object.fromEntries(names.map((k, i) => [k, people[i].id])) : null;

/** How somebody does on a run up the hatch. Agile people come back. */
const hatchOdds = (c) =>
  Math.max(0.35, Math.min(0.93, 0.42 + (c.stats.agi || 4) * 0.055 + (c.health - 70) * 0.003 - Math.max(0, c.age - 40) * 0.006));
/** And strong people come back with more. */
const hatchLoad = (c) => 18 + Math.round((c.stats.str || 4) * 5.5);

export const CALLS = [
  // ------------------------------------------------ the first two sessions --
  {
    id: 'knocking',
    once: true,
    first: true,
    weight: 100,
    title: 'Knocking',
    when: (s) => { const n = nextFloorToExcavate(s); return n != null && n >= 5 && n <= 20; },
    cast: (s, rng) => cast(['a'], some(rng, adults(s), 1)),
    text: ({ a, s }) =>
      `${fullName(a)} has come up the stair two steps at a time. Three knocks, a pause, three more, ` +
      `from behind the seal on level ${nextFloorToExcavate(s)}. Nobody has been down there in forty years.`,
    options: [
      {
        label: 'Cut it open tonight',
        hint: '−35 scrap. Whoever it is, let them in.',
        need: { scrap: 35 },
        do: ({ s, rng, people }) => ({
          actions: [res({ scrap: -35 }), ...people(3, 'behind the seal', rng), morale(4), order(2, 'the rescue')],
          text: 'Three people, grey with dust, holding on to each other. They had been living in the cable run ' +
            'and had worked out the shift bell. They thought you were the ones who were lost.',
        }),
      },
      {
        label: 'Knock back, and wait',
        hint: 'Costs nothing. Today.',
        do: () => ({
          actions: [order(-1, 'the knocking')],
          text: 'Three knocks. The answer comes straight away, and faster. The crew will not work near that door.',
          later: { id: 'knocking_stops', in: 7 },
        }),
      },
      {
        label: 'Weld a plate across it',
        hint: 'Order up. Some people will not forgive it.',
        do: ({ a }) => ({
          actions: [order(6, 'the plate'), morale(-7), feel(a, -20), note(a, 'Heard the knocking. Held the plate while it was welded.')],
          text: 'It takes one shift. You can hear it through the plate for two more.',
        }),
      },
    ],
  },
  {
    id: 'knocking_stops',
    follow: true,
    title: 'The knocking has stopped',
    cast: (s, rng) => cast(['a'], some(rng, adults(s), 1)),
    text: ({ a }) =>
      `${fullName(a)} has sat by the door since you knocked back. An hour ago it went quiet. ` +
      'They would like to open it. They would like you to be there.',
    options: [
      {
        label: 'Open it',
        hint: '−35 scrap.',
        need: { scrap: 35 },
        do: ({ rng, people }) => ({
          actions: [res({ scrap: -35 }), ...people(1, 'behind the seal', rng), morale(-3)],
          text: 'One of them is still breathing. There were three. She asks what took you so long, and she is not angry, which is worse.',
        }),
      },
      {
        label: 'Leave it shut',
        hint: 'Everybody will know.',
        do: ({ a }) => ({
          actions: [morale(-6), feel(a, -25), note(a, 'Asked you to open the door. You did not.')],
          text: 'Nobody says anything. They take the long way round on that landing now.',
        }),
      },
    ],
  },
  {
    id: 'hatch',
    first: true,
    weight: 60,
    cool: 22,
    title: 'The hatch on level one',
    when: (s) => adults(s).length >= 8,
    cast: (s, rng) => {
      const fast = adults(s).sort((x, y) => hatchOdds(y) - hatchOdds(x)).slice(0, 5);
      const a = some(rng, fast, 1);
      const strong = a && adults(s).filter((c) => c !== a[0]).sort((x, y) => hatchLoad(y) - hatchLoad(x)).slice(0, 5);
      const b = strong && some(rng, strong, 1, a);
      return b ? { a: a[0].id, b: b[0].id } : null;
    },
    text: () =>
      'There is a maintenance hatch on level one, and a crate truck on its side forty yards past it. ' +
      'You can see it through the glass. The air up there gives a person fifty minutes. Two people have their hands up.',
    options: [
      {
        who: 'a',
        label: ({ a }) => `Send ${first(a)}`,
        hint: ({ a }) => `Quick. ${pct(hatchOdds(a))} to make it back, about ${hatchLoad(a)} scrap and some parts.`,
        do: ({ a, rng, s }) => hatchRun(a, rng, s),
      },
      {
        who: 'b',
        label: ({ b }) => `Send ${first(b)}`,
        hint: ({ b }) => `Strong. ${pct(hatchOdds(b))} to make it back, about ${hatchLoad(b)} scrap and some parts.`,
        do: ({ b, rng, s }) => hatchRun(b, rng, s),
      },
      {
        label: 'Nobody goes',
        hint: 'Nobody dies. Nothing comes in.',
        do: () => ({
          actions: [order(1, 'keeping the hatch shut')],
          text: 'Two hands go down. One of them looks relieved and the other does not.',
        }),
      },
    ],
  },
  {
    id: 'two_rooms',
    first: true,
    weight: 45,
    cool: 30,
    title: 'One breaker, two rooms',
    when: (s) => running(s, 'hydroponics').length > 0 && s.resources.food > 80,
    cast: (s, rng) => cast(['a'], some(rng, adults(s), 1)),
    text: ({ a }) =>
      `A relay has gone in the main board. ${fullName(a)} can keep the crop lamps on tonight or the heat in the bunks. ` +
      'Not both. They are holding the wire while they ask you.',
    options: [
      {
        label: 'The crop',
        hint: 'A cold night. Morale down.',
        do: () => ({
          actions: [morale(-5)],
          text: 'People sleep four to a bunk with their coats on. In the morning the racks are green and nobody thanks you.',
        }),
      },
      {
        label: 'The bunks',
        hint: 'Lose part of the crop. About 60 food.',
        do: () => ({
          actions: [res({ food: -60 }), morale(3)],
          text: 'The bunks are warm. The bottom two racks go soft by morning and the smell gets into everything.',
        }),
      },
      {
        label: 'Burn the spare fuses',
        hint: '−10 parts. Both stay on.',
        need: { parts: 10 },
        do: ({ a }) => ({
          actions: [res({ parts: -10 }), feel(a, 8)],
          text: 'Both stay on. There are no spare fuses now, which is a thing only you and one other person know.',
        }),
      },
    ],
  },
  {
    id: 'old_files',
    once: true,
    first: true,
    weight: 40,
    title: "The last mayor's safe",
    when: (s) => s.clock.day >= 1,
    cast: (s, rng) => cast(['a'], some(rng, adults(s), 1)),
    text: ({ a }) =>
      `${fullName(a)} got the safe open. One folder. It says the outer door was sealed from the inside, ` +
      'on a vote, by people who were told the air was fine. Only two of you have read it.',
    options: [
      {
        label: 'Read it out at dinner',
        hint: 'Trust up. Order down, hard.',
        do: () => ({
          actions: [order(-9, 'the folder'), morale(8), { type: 'FLAG_SET', flags: { toldTheTruth: true } }],
          text: 'You read all of it. Somebody laughs, somebody leaves, and then the questions start, and they do not stop.',
        }),
      },
      {
        label: 'Put it back',
        hint: 'Nothing changes. Two people know.',
        do: ({ a }) => ({
          actions: [note(a, 'Opened the safe. Was asked to forget it.')],
          text: ({ a: who }) => `${first(who)} nods, a bit too quickly. The safe shuts with a very ordinary sound.`,
          later: { id: 'secret_out', in: 26 },
        }),
      },
      {
        label: 'Burn it',
        hint: 'Order up. It can never be used again.',
        do: ({ a }) => ({
          actions: [order(5, 'a quiet week'), feel(a, -18), note(a, 'Watched you burn the folder.')],
          text: 'It goes up fast, the way old paper does. For a moment the office smells like outside, or like what you imagine outside smells like.',
        }),
      },
    ],
  },
  {
    id: 'secret_out',
    follow: true,
    title: 'It got out',
    cast: (s, rng) => cast(['a'], some(rng, adults(s), 1)),
    text: () =>
      'Somebody has copied the folder onto the stairwell wall, four levels of it, in good handwriting. ' +
      'A crowd is reading it out loud to the people who cannot see.',
    options: [
      {
        label: 'Go down and say it is true',
        hint: 'Order down. They will remember you came.',
        do: () => ({
          actions: [order(-5, 'the folder'), morale(6), { type: 'FLAG_SET', flags: { toldTheTruth: true } }],
          text: 'It is the longest walk in the building. At the bottom somebody hands you the chalk and asks you to sign it. You do.',
        }),
      },
      {
        label: 'Have it scrubbed',
        hint: 'Order up now. It will not come off.',
        do: () => ({
          actions: [order(3, 'the clean wall'), morale(-8), { type: 'DISSENT_BUMP', amount: 3 }],
          text: 'The wall is clean by the night shift. By the morning it is written on two others.',
        }),
      },
    ],
  },
  // ------------------------------------------------------ the running of it --
  {
    id: 'ration_theft',
    weight: 30,
    cool: 34,
    title: 'Nine tins',
    when: (s) => children(s).length > 0,
    cast: (s, rng) => {
      const a = some(rng, adults(s), 1);
      const k = some(rng, children(s), 1);
      return a && k ? { a: a[0].id, k: k[0].id } : null;
    },
    text: ({ a, k }) =>
      `${fullName(a)} was stopped on the stair with nine tins under their coat. They say it was for ${first(k)}, ` +
      'who is small for their age and is standing right there, looking at the floor.',
    options: [
      {
        label: 'Let them keep it',
        hint: '−12 food. Order down a little.',
        do: ({ a, k }) => ({
          actions: [res({ food: -12 }), order(-4, 'the tins'), feel(a, 20), feel(k, 20), morale(2)],
          text: ({ k: kid }) => `${first(kid)} eats the first one cold, on your office floor, with a stylus.`,
        }),
      },
      {
        label: 'Take it back. Half rations.',
        hint: 'Order up. One family hates you.',
        do: ({ a, k }) => ({
          actions: [order(5, 'the rule'), feel(a, -30), feel(k, -25), note(a, 'Was put on half rations over nine tins.')],
          text: 'The rule is the rule. The whole queue watches them go to the back of it.',
        }),
      },
      {
        label: 'Take it out of your own',
        hint: 'Order down a touch. Word gets round.',
        do: ({ a }) => ({
          actions: [order(-1, 'the tins'), morale(4), feel(a, 14)],
          text: 'You do not mention it. By the next shift everybody on the stair has heard you skipped dinner.',
        }),
      },
    ],
  },
  {
    id: 'one_course',
    weight: 34,
    cool: 40,
    title: 'One course left',
    when: (s) => elders(s).length > 0 && adults(s).length > 6,
    cast: (s, rng) => {
      const a = some(rng, elders(s), 1);
      const b = some(rng, adults(s).filter((c) => c.age < 35), 1);
      return a && b ? { a: a[0].id, b: b[0].id } : null;
    },
    text: ({ a, b }) =>
      `Two people with the same fever and one course of the good medicine. ${fullName(a)}, ${Math.floor(a.age)}, ` +
      `knows where every pipe in this building goes. ${fullName(b)} is ${Math.floor(b.age)}.`,
    options: [
      {
        who: 'a',
        label: ({ a }) => `Treat ${first(a)}`,
        hint: ({ b }) => `${first(b)} fights it alone. ${pct(0.7)} they pull through.`,
        do: ({ a, b, rng }) => fever(a, b, 0.7, rng),
      },
      {
        who: 'b',
        label: ({ b }) => `Treat ${first(b)}`,
        hint: ({ a }) => `${first(a)} fights it alone. ${pct(0.45)} they pull through.`,
        do: ({ a, b, rng }) => fever(b, a, 0.45, rng),
      },
      {
        label: 'Split it',
        hint: `Both get half. ${pct(0.75)} each.`,
        do: ({ a, b, rng }) => {
          const out = [];
          const lost = [];
          for (const c of [a, b]) {
            if (rng.next() < 0.75) out.push(hurt(c, 22));
            else { lost.push(c); out.push(die(c, 'a fever', `${fullName(c)} had half a course, and it was not enough.`)); }
          }
          return {
            actions: out,
            text: lost.length
              ? `Half was not enough for ${lost.map(first).join(' or ')}.`
              : 'Both of them come out the other side, thinner and very rude about the food.',
          };
        },
      },
    ],
  },
  {
    id: 'writing',
    weight: 26,
    cool: 45,
    title: 'On the stairwell wall',
    when: (s) => s.clock.day >= 1,
    cast: (s, rng) => cast(['a'], some(rng, adults(s), 1)),
    text: () =>
      'OPEN THE DOOR. Red paint, letters a metre high, across the landing everybody has to use. ' +
      'It went up in the one hour nobody was on the stair.',
    options: [
      {
        label: 'Paint over it',
        hint: 'Order up. The writer takes note.',
        do: () => ({
          actions: [order(4, 'the clean wall'), morale(-3), { type: 'DISSENT_BUMP', amount: 1 }],
          text: 'You can still read it when the light is low. Everybody has tried.',
        }),
      },
      {
        label: 'Leave it up',
        hint: 'Order down. People talk.',
        do: () => ({
          actions: [order(-4, 'the wall'), morale(5)],
          text: 'By the end of the week there are eleven replies underneath it. Two of them are funny.',
        }),
      },
      {
        label: 'Find out who',
        hint: ({ a }) => `Somebody has already said ${first(a)}.`,
        do: ({ a, rng }) => {
          const right = rng.next() < 0.5;
          return {
            actions: right
              ? [order(6, 'an answer'), feel(a, -15)]
              : [order(-3, 'the wrong name'), feel(a, -35), note(a, 'Was accused of painting the wall. It was not them.')],
            text: right
              ? `${fullName(a)} still has paint under their nails, and looks almost glad to be asked.`
              : `It was not ${first(a)}. You find that out after everybody else does.`,
          };
        },
      },
    ],
  },
  {
    id: 'bearing',
    weight: 28,
    cool: 36,
    title: 'A noise in the hall',
    when: (s) => running(s, 'generator_hall').length > 0,
    cast: (s, rng) => {
      const hall = running(s, 'generator_hall')[0];
      const crew = hall.staff.map((id) => s.citizens[id]).filter((c) => c && c.status !== 'dead');
      const a = some(rng, crew, 1);
      return a ? { a: a[0].id, room: hall.id } : null;
    },
    text: ({ a, room }) =>
      `${fullName(a)} wants you to come and listen. It is a bearing, on floor ${room.floor}, and it is telling anybody who ` +
      'knows how to hear it that it has about a week. Or an afternoon.',
    options: [
      {
        label: 'Fix it now',
        hint: '−14 parts.',
        need: { parts: 14 },
        do: ({ room, a }) => ({
          actions: [res({ parts: -14 }), { type: 'ROOM_PATCH', id: room.id, patch: { condition: Math.min(100, room.condition + 18) } }, feel(a, 10)],
          text: 'The old one comes out in two pieces. You keep the smaller half on your desk.',
        }),
      },
      {
        label: 'Run it till it goes',
        hint: `Free. ${pct(0.5)} it takes the hall with it.`,
        do: ({ room, a, rng }) => {
          const ok = rng.next() < 0.5;
          return ok
            ? { actions: [feel(a, -6)], text: 'It holds. It is still holding. Nobody in the hall has stopped listening.' }
            : {
                actions: [
                  { type: 'ROOM_PATCH', id: room.id, patch: { condition: Math.max(12, room.condition - 45) } },
                  hurt(a, 30), note(a, 'Was beside the bearing when it went.'),
                ],
                text: `It goes at the start of the night shift. ${first(a)} was standing next to it.`,
              };
        },
      },
    ],
  },
  {
    id: 'cough',
    weight: 28,
    cool: 40,
    title: 'A cough in the bunks',
    when: (s) => adults(s).length >= 10,
    cast: (s, rng) => cast(['a', 'b', 'c'], some(rng, adults(s), 3)),
    text: ({ a, b, c }) =>
      `${first(a)}, ${first(b)} and ${first(c)} share a wall and a cough. It is probably dust. ` +
      'The last time it was not dust, the silo lost a level.',
    options: [
      {
        label: 'Shut them in for a week',
        hint: '−30 food. Three unhappy people.',
        do: ({ a, b, c }) => ({
          actions: [res({ food: -30 }), feel(a, -14), feel(b, -14), feel(c, -14), order(2, 'the quarantine')],
          text: 'They play cards through the gap under the door. It was dust. You will never be completely sure it was dust.',
        }),
      },
      {
        label: 'Keep them working',
        hint: `${pct(0.6)} it is nothing. Otherwise it spreads.`,
        do: ({ s, rng, a, b, c }) => {
          if (rng.next() < 0.6) return { actions: [morale(1)], text: 'It was dust.' };
          const more = some(rng, adults(s).filter((x) => ![a, b, c].includes(x)), 3) || [];
          return {
            actions: [a, b, c, ...more].map((x) => hurt(x, 32)).concat([morale(-4)]),
            text: `It was not dust. ${3 + more.length} people are flat on their backs and the clinic smells of vinegar.`,
          };
        },
      },
    ],
  },
  {
    id: 'wants_out',
    weight: 24,
    cool: 60,
    title: 'Somebody would like to see it',
    when: (s) => adults(s).length >= 12,
    cast: (s, rng) => cast(['a'], some(rng, adults(s).filter((c) => c.squadId == null), 1)),
    text: ({ a }) =>
      `${fullName(a)} wants to go outside. Not for salvage, and not as a punishment. They have thought about it ` +
      'for a year and they would like your permission, though they have not said they need it.',
    options: [
      {
        label: 'Open the hatch for them',
        hint: ({ a }) => `${pct(hatchOdds(a) * 0.7)} you see them again.`,
        do: ({ a, rng }) => {
          if (rng.next() < hatchOdds(a) * 0.7) {
            return {
              actions: [dose(a, 22), feel(a, 40), morale(5), note(a, 'Went outside, to look. Came back.')],
              text: `Fifty-one minutes. ${first(a)} comes back in with one hand full of dirt and will not say what it was like, only that you should go.`,
            };
          }
          return {
            actions: [die(a, 'the surface', `${fullName(a)} went up the hatch to look, and kept walking.`), morale(-3)],
            text: 'You can see them through the glass for a long time. They never look back at the hatch, not once, and they are smiling. You are nearly sure.',
          };
        },
      },
      {
        label: 'Say no',
        hint: 'They stay. They do not forget.',
        do: ({ a }) => ({
          actions: [feel(a, -30), order(2, 'the rule'), { type: 'DISSENT_BUMP', amount: 1 }, note(a, 'Asked to go outside. You said no.')],
          text: 'They thank you for your time. It is the thanking that you keep thinking about.',
        }),
      },
    ],
  },
  {
    id: 'wedding',
    weight: 22,
    cool: 50,
    title: 'They want the canteen',
    when: (s) => adults(s).length >= 8 && s.resources.food > 120,
    cast: (s, rng) => cast(['a', 'b'], some(rng, adults(s), 2)),
    text: ({ a, b }) =>
      `${fullName(a)} and ${fullName(b)} want to get married, in front of everybody, with the lights up and a second helping. ` +
      'They know what they are asking.',
    options: [
      {
        label: 'Second helpings',
        hint: '−45 food. The whole silo lifts.',
        need: { food: 45 },
        do: ({ a, b }) => ({
          actions: [res({ food: -45 }), morale(9), feel(a, 25), feel(b, 25), note(a, 'Married, with second helpings.'), note(b, 'Married, with second helpings.')],
          text: 'Somebody has a fiddle. Nobody knew there was a fiddle. You are made to dance, and you are terrible at it.',
        }),
      },
      {
        label: 'Yes, at normal rations',
        hint: 'A nice evening. Free.',
        do: ({ a, b }) => ({
          actions: [morale(3), feel(a, 10), feel(b, 10)],
          text: 'It is short and it is sweet, and everybody is back at their post by the second bell.',
        }),
      },
    ],
  },
  {
    id: 'double_shift',
    weight: 28,
    cool: 38,
    title: 'Twelve people in the corridor',
    when: (s) => running(s, 'recycling').length > 0,
    cast: (s, rng) => cast(['a'], some(rng, adults(s).filter((c) => c.job), 1)),
    text: ({ a }) =>
      `${fullName(a)} is doing the talking. They have worked double for nine days. They are not shouting. ` +
      'They have simply stopped, and they are sitting down, all the way along the corridor outside your door.',
    options: [
      {
        label: 'Give them two days',
        hint: '−45 scrap of lost work. Morale up.',
        do: () => ({ actions: [res({ scrap: -45 }), morale(6)], text: 'Most of them are asleep before they reach the bunks.' }),
      },
      {
        label: 'Back to work',
        hint: 'Nothing lost today. Order up, morale down.',
        do: ({ a }) => ({
          actions: [order(3, 'the corridor'), morale(-7), feel(a, -20)],
          text: 'They get up. It takes them a while, and they make sure that you watch.',
        }),
      },
      {
        label: 'Take a shift yourself',
        hint: 'Half the cost. You miss something.',
        do: () => ({
          actions: [res({ scrap: -20 }), morale(5), order(-3, 'an empty office')],
          text: 'You sort copper for ten hours beside people who do not slow down for you. Upstairs, nobody is in charge, and two people notice.',
        }),
      },
    ],
  },
  {
    id: 'outer_door',
    weight: 30,
    cool: 48,
    title: 'Somebody is at the outer door',
    when: (s) => s.clock.day >= 3 && adults(s).length >= 10 && !s.world.pendingRaid,
    cast: (s, rng) => {
      const tough = adults(s).sort((x, y) => (y.skills.combat || 0) - (x.skills.combat || 0)).slice(0, 4);
      return cast(['a', 'b'], some(rng, tough, 2));
    },
    text: () =>
      'Four of them, with a cutting torch, taking turns. They are not going to get through it today. ' +
      'They have brought chairs.',
    options: [
      {
        label: 'Every light, every bell',
        hint: `${pct(0.6)} they decide there are more of you.`,
        do: ({ rng }) =>
          rng.next() < 0.6
            ? { actions: [morale(4), order(2, 'the lights')], text: 'Everybody stamping on every landing at once. They leave one of the chairs.' }
            : { actions: [res({ scrap: -70, food: -40 }), morale(-5)], text: 'They listen politely, and then they cut faster. They take what they can carry and they shut the door behind them.' },
      },
      {
        label: 'Leave a crate outside',
        hint: '−50 scrap, −30 food. They go away. They will be back.',
        do: () => ({
          actions: [res({ scrap: -50, food: -30 }), order(-3, 'the crate')],
          text: 'One of them waves. It is the waving that makes people angry.',
        }),
      },
      {
        who: 'a',
        label: ({ a, b }) => `Send ${first(a)} and ${first(b)} up`,
        hint: ({ a, b }) => `${pct(fightOdds(a, b))} they win. If not, one does not come back.`,
        do: ({ a, b, rng }) => {
          if (rng.next() < fightOdds(a, b)) {
            return {
              actions: [res({ parts: 18, ammo: 40, alloy: 8 }), morale(6), order(3, 'the door'), note(a, 'Held the outer door.'), note(b, 'Held the outer door.')],
              text: `It is over very quickly. ${first(a)} comes down with a cutting torch and a chair.`,
            };
          }
          return {
            actions: [die(b, 'the outer door', `${fullName(b)} was killed at the outer door.`), hurt(a, 40), morale(-6)],
            text: `${first(a)} comes down the stair alone and sits on the bottom step. The door held. That is the most anybody says about it.`,
          };
        },
      },
    ],
  },
  {
    id: 'vote',
    weight: 22,
    cool: 80,
    title: 'They want a vote',
    when: (s) => s.clock.day >= 4,
    cast: (s, rng) => cast(['a'], some(rng, adults(s), 1)),
    text: ({ a }) =>
      `A petition, with more names on it than you have people. ${fullName(a)} is standing against you. ` +
      'They would like to know when.',
    options: [
      {
        label: 'Tonight',
        hint: ({ s }) => `${pct(voteOdds(s))} you win it. It is how things have been going.`,
        do: ({ s, a, rng }) =>
          rng.next() < voteOdds(s)
            ? { actions: [order(13, 'winning the vote'), morale(4), feel(a, -10)], text: 'You win it. Not by a lot. You find you did want to.' }
            : { actions: [order(-12, 'losing the vote'), morale(2), feel(a, 25)], text: ({ a: w }) => `You lose. ${first(w)} looks at the desk, and the list on it, for a long moment, and asks if you would mind staying on.` },
      },
      {
        label: 'When the silo is safe',
        hint: 'Order down. Everybody knows what that means.',
        do: () => ({ actions: [order(-5, 'no vote'), morale(-4), { type: 'DISSENT_BUMP', amount: 1 }], text: 'Nobody asks when that will be.' }),
      },
    ],
  },
  {
    id: 'locked_store',
    weight: 26,
    cool: 44,
    title: 'A store nobody listed',
    when: (s) => s.silo.floors.filter((f) => f.excavated).length >= 5,
    cast: (s, rng) => cast(['a'], some(rng, adults(s), 1)),
    text: ({ a }) =>
      `${fullName(a)} moved a shelf and found a door. Ninety tins, forty years old and perfect. ` +
      'So far they have told you, and only you, and they said it very quietly.',
    options: [
      {
        label: 'Share it out tonight',
        hint: '+30 food, and the best night in months.',
        do: () => ({ actions: [res({ food: 30 }), morale(7)], text: 'Peaches. Most of them have never had a peach. One man has to go and stand in the corridor.' }),
      },
      {
        label: 'Into the stores, quietly',
        hint: `+95 food. ${pct(0.35)} it gets out.`,
        do: ({ rng }) =>
          rng.next() < 0.35
            ? { actions: [res({ food: 95 }), order(-7, 'the peaches'), morale(-4)], text: 'It takes a day and a half for everybody to know, and it is the word “quietly” that they know.' }
            : { actions: [res({ food: 95 })], text: 'The count goes up by ninety and nobody asks why. You have started counting who does not ask.' },
      },
    ],
  },
  {
    id: 'kids_on_the_stair',
    weight: 24,
    cool: 46,
    title: 'What the children found',
    when: (s) => children(s).length >= 1 && nextFloorToExcavate(s) != null,
    cast: (s, rng) => cast(['k'], some(rng, children(s), 1)),
    text: ({ k, s }) =>
      `${fullName(k)} is small enough to fit through the vent on level ${nextFloorToExcavate(s)}, has been doing it for weeks, ` +
      'and has put a handful of brass fittings on your desk. There is a whole room of them, apparently.',
    options: [
      {
        label: 'Ask for one more trip',
        hint: `+35 parts. ${pct(0.82)} nothing goes wrong.`,
        do: ({ k, rng }) =>
          rng.next() < 0.82
            ? { actions: [res({ parts: 35 }), feel(k, 25), order(-1, 'the vent')], text: ({ k: kid }) => `${first(kid)} makes nine trips and wants to be paid in tins. You pay in tins.` }
            : { actions: [hurt(k, 45), morale(-8), order(-5, 'the vent'), note(k, 'Got stuck in the vent. You had sent them.')], text: 'It takes a shift and a half to get them out. They are fine. Nobody who was there is fine.' },
      },
      {
        label: 'Weld the vent shut',
        hint: '+6 parts, already on your desk.',
        do: ({ k }) => ({ actions: [res({ parts: 6 }), feel(k, -10), morale(2)], text: 'You are the worst mayor there has ever been, and are told so.' }),
      },
    ],
  },
  {
    id: 'voice',
    once: true,
    weight: 30,
    title: 'A voice on the old set',
    when: (s) => s.clock.day >= 2,
    cast: (s, rng) => cast(['a'], some(rng, adults(s), 1)),
    text: ({ a }) =>
      `${fullName(a)} was using the old radio as a shelf. Tonight it spoke. “Silo Twelve. We can see your vents ` +
      'are running. We had you down as dead.” It is waiting for an answer.',
    options: [
      {
        label: 'Answer',
        hint: 'Somebody out there knows you are alive.',
        do: () => ({
          actions: [morale(6), { type: 'SILO_PATCH', siloId: 9, patch: { known: true } }, { type: 'FLAG_SET', flags: { answeredTheVoice: true } }],
          text: 'You say the only thing you can think of, which is “not yet.” There is a long pause, and then somebody a very long way away laughs.',
        }),
      },
      {
        label: 'Say nothing. Listen.',
        hint: '+14 research. Learn who they are first.',
        do: () => ({
          actions: [{ type: 'RESEARCH_POINTS', amount: 14 }],
          text: 'It calls every hour for a day and then it stops. In between it talks to somebody else. You write down all of it.',
        }),
      },
      {
        label: 'Pull the plug',
        hint: 'Order up. A little less hope.',
        do: ({ a }) => ({ actions: [order(4, 'silence'), feel(a, -16), morale(-3)], text: 'It is a shelf again.' }),
      },
    ],
  },
  {
    id: 'the_dead',
    weight: 26,
    cool: 60,
    title: 'Where to put them',
    when: (s) => s.stats.deaths >= 2 && running(s, 'hydroponics').length > 0,
    cast: (s, rng) => cast(['a'], some(rng, adults(s), 1)),
    text: ({ a }) =>
      `The cold room is full. ${fullName(a)}, who runs the racks, says what nobody has said: that soil is soil, ` +
      'and the crop is hungry too.',
    options: [
      {
        label: 'The gardens',
        hint: '+70 food over the season. Not everybody eats.',
        do: () => ({ actions: [res({ food: 70 }), morale(-7)], text: 'There is a very good crop. Some people ask which rack it came from, and some people ask you never to tell them.' }),
      },
      {
        label: 'A wall, with names on it',
        hint: '−25 scrap. Morale up.',
        need: { scrap: 25 },
        do: () => ({ actions: [res({ scrap: -25 }), morale(6)], text: 'There is a lot of empty wall. Whoever made it left the space on purpose.' }),
      },
    ],
  },
];

function fightOdds(a, b) {
  const c = ((a.skills.combat || 0) + (b.skills.combat || 0)) / 2;
  return Math.max(0.35, Math.min(0.9, 0.42 + c * 0.006 + ((a.stats.str || 4) + (b.stats.str || 4)) * 0.012));
}

function voteOdds(s) {
  return Math.max(0.12, Math.min(0.94, 0.5 + (s.order.value - 52) * 0.02));
}

function fever(saved, left, odds, rng) {
  const lived = rng.next() < odds;
  return {
    actions: [
      note(saved, 'Was given the last course.'),
      ...(lived
        ? [hurt(left, 30), feel(left, -18), note(left, `Had the fever without medicine. ${first(saved)} got the medicine.`)]
        : [die(left, 'a fever', `${fullName(left)}, ${Math.floor(left.age)}, died of a fever the silo had medicine for.`), feel(saved, -20)]),
    ],
    text: lived
      ? `${first(left)} pulls through without it, and knows exactly who decided.`
      : `${first(saved)} is up in three days. ${first(left)} is not. ${first(saved)} asks you not to tell them who was in the next bed.`,
  };
}

function hatchRun(c, rng, s) {
  const p = hatchOdds(c);
  const load = hatchLoad(c);
  if (rng.next() < p) {
    const extra = rng.next();
    const bonus = extra < 0.25 ? { meds: 14 } : extra < 0.5 ? { alloy: 8 } : extra < 0.75 ? { filters: 8 } : { food: 30 };
    const what = Object.keys(bonus)[0];
    return {
      actions: [
        res({ scrap: load, parts: 4 + Math.round(load / 6), ...bonus }), dose(c, 9), feel(c, 18), morale(3),
        note(c, 'Went up the hatch for the crate truck and came back.'),
        { type: 'STAT_BUMP', stats: { hatchRuns: 1 } },
      ],
      text: `Thirty-eight minutes. ${first(c)} comes down the ladder grey to the elbows with ${load} scrap and some ${what}, and cannot stop talking.`,
    };
  }
  if (rng.next() < 0.45) {
    return {
      actions: [hurt(c, 48), dose(c, 30), note(c, 'Went up the hatch. Was carried back down it.'), morale(-2)],
      text: `${first(c)} gets back to the ladder, and no further. They are carried the rest of the way. They did not bring anything. They are alive.`,
    };
  }
  return {
    actions: [die(c, 'the surface', `${fullName(c)}, ${Math.floor(c.age)}, went up the hatch and did not come back.`), morale(-5)],
    text: `Fifty minutes. Then sixty. Somebody has to be the one to close the hatch, and they are all looking at you.`,
  };
}

const BY_ID = new Map(CALLS.map((c) => [c.id, c]));
export function getCall(id) {
  return BY_ID.get(id) || null;
}
export default CALLS;
