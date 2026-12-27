/**
 * tutorial.js — the first ten minutes, as content.
 *
 * Seven steps, each one a real control and a real consequence: look at a room,
 * open the next level, restore what is behind it, wake whoever is asleep
 * there, crew the rooms, watch the lights come on and take a crate, see the
 * goal. The engine in ui/tutorial.js owns the spotlight, the
 * clock and the persistence; this file owns what is taught and in what order.
 *
 * Every step asks the silo whether it is done and never counts taps, so the
 * guide picks up in the right place after a reload, and on a silo that is
 * already running it walks straight past what the player has already done.
 *
 * Step shape:
 *
 *   target   CSS selector, or (ctx) => Element | rect | null. A rect is a place
 *            on the cross-section, which has no elements to point at.
 *   copy     what the card says, or (ctx) => string.
 *   done     (ctx) => boolean, asked of the game.
 *   tap      true: a press-and-release on the target also completes it.
 *   prefer   'above' | 'below', the side of the target the card wants.
 *   order    (state) => a standing order for the bar while the step is up, so
 *            the lesson and the order bar never ask for different things.
 *   enter    (ctx) => void, once when the step starts.
 *   each     (ctx) => void, every look at the step, before `target` and `done`.
 *   mark     (ctx) => any, captured on entry and handed back as `ctx.mark`.
 *   fast     (ctx) => boolean, run the clock quickly instead of holding it.
 *   overModal true: the step carries on while a room or a card is open.
 *
 * `ctx` is { state, store, shell, el, mark, roomRect, signRect, personRect }.
 */

import { BAL } from '../config/balance.js';
import { getRoom } from './rooms.js';
import { autoAssign, employmentSummary, openSlots } from '../sim/jobs.js';
import { canExcavate, canRepair, describeCost, excavationCost, nextFloorToExcavate } from '../sim/build.js';
import { inService, powerLedger, roomDraw, staffSlots } from '../sim/economy.js';
import { levelsAsleep } from '../sim/sleepers.js';

/** How long a shift is in real seconds. Derived, so no sentence can disagree. */
export const SHIFT_SECONDS = Math.round((BAL.time.TICKS_PER_CYCLE * BAL.time.TICK_MS) / 1000);

const START = BAL.silo.startExcavatedFloors;
const rooms = (state) => Object.values(state.silo.rooms);
const nameOf = (room) => getRoom(room.type)?.name || 'room';
const visible = (sel) => [...document.querySelectorAll(sel)].find((n) => n.getClientRects().length > 0) || null;
const orderButton = () => visible('#directive .act-btn') || visible('#directive');
const showing = (state, view) =>
  state.ui.view === view && document.getElementById('panel-host')?.hidden === false;

/** A lit room with people in it: the first thing worth looking inside. */
const litRoom = (state) =>
  rooms(state).filter((r) => inService(r) && r.powered && r.staff.length)
    .sort((a, b) => (b.type === 'hydroponics') - (a.type === 'hydroponics') || a.floor - b.floor)[0] || null;

/** What a dark room would draw once it was lit and crewed. */
const drawOf = (state, r) => Math.round(roomDraw(state, { ...r, found: false }, r.width));

/**
 * What to restore first: something the stores can pay for that the lights can
 * stand. The silo starts with next to no power to spare, and a first lesson
 * that turns the farm off is a bad lesson, so a plant goes before anything.
 */
export function lessonRoom(state) {
  const left = Math.max(0, spare(state));
  return rooms(state)
    .filter((r) => {
      if (!r.found || r.occupied || !state.silo.floors[r.floor - 1]?.excavated) return false;
      const can = canRepair(state, r.id);
      return can.ok && !can.partial;
    })
    .map((r) => ({ r, plant: !!getRoom(r.type).produces?.power, draw: drawOf(state, r), posts: staffSlots(getRoom(r.type), r) }))
    .map((x) => ({ ...x, dark: x.draw > left }))
    .sort((a, b) => b.plant - a.plant || a.dark - b.dark || (a.dark ? a.draw - b.draw : b.posts - a.posts) || a.r.floor - b.r.floor)[0]?.r || null;
}

/**
 * The room left empty on the first morning, for the player to crew. Never one
 * of the four that keep people alive.
 */
export function leaveOneEmpty(state) {
  const room = rooms(state)
    .filter((r) => inService(r) && r.staff.length && !['generator_hall', 'water_reclaimer', 'air_filtration', 'hydroponics'].includes(r.type))
    .sort((a, b) => a.staff.length - b.staff.length)[0];
  return (room?.staff || []).map((id) => ({ type: 'CITIZEN_ASSIGN', citizenId: id, roomId: null }));
}
const emptyRoom = (state) => {
  const slot = openSlots(state).find((x) => x.free > 0);
  return slot && state.silo.rooms[slot.roomId];
};

/** What the order bar says while the lesson is somewhere else on the screen. */
const note = (text, why) => () => ({ id: 'guide', text, why, wait: true, weight: 50 });

const digging = (state) => state.silo.excavating != null;
const opened = (state) => state.silo.floors.filter((f) => f.excavated).length > START;
const restored = (state) => rooms(state).find((r) => r.floor > START && inService(r)) || null;
const card = () => document.querySelector('.modal');
/** Spare power, worked out and written the way the top bar does it. */
const spare = (state) => Math.floor(powerLedger(state).generation) - Math.ceil(powerLedger(state).demand);
const signed = (n) => (n < 0 ? `−${-n}` : n ? `+${n}` : '0');

/** Is the shift that counts the first room still running? Not for ever: a silo can be short of power. */
const comingOn = (state, mark) => {
  const room = state.silo.rooms[mark.id];
  return !!room && state.clock.cycle < mark.from + (room.powered ? 1 : 2);
};

/** @type {object[]} */
export const TUTORIAL = [
  {
    id: 'look',
    overModal: true,
    prefer: 'below',
    order: note('Look inside a room', 'The clock is stopped. Nothing happens while you read.'),
    enter: ({ state, shell }) => litRoom(state) && shell.focusRoom(litRoom(state)),
    mark: () => ({ seen: false }),
    target: ({ state, mark, roomRect }) => {
      if (card()) {
        if (state.ui.selectedRoom) mark.seen = true;
        return card();
      }
      const room = litRoom(state);
      return room && roomRect(room);
    },
    done: ({ state, mark }) => (mark.seen && !card()) || !litRoom(state),
    copy: ({ state, mark }) =>
      mark.seen
        ? 'This is what the room makes and what it uses. Close it when you have looked.'
        : `These are the lit levels. Tap the ${nameOf(litRoom(state))} to look inside.`,
  },
  {
    id: 'open',
    prefer: 'below',
    order: (state) => ({
      id: 'excavate',
      verb: 'excavate',
      text: `Open level ${nextFloorToExcavate(state)}`,
      why: `${excavationCost(state).scrap} scrap and two shifts. Nobody has been in there for years.`,
      panel: 'build',
      weight: 50,
    }),
    target: orderButton,
    done: ({ state }) => digging(state) || opened(state) || !canExcavate(state).ok,
    copy: 'This bar always shows the most useful thing to do next. Open the level below.',
  },
  {
    id: 'restore',
    prefer: 'below',
    fast: ({ state }) => digging(state),
    order: (state) => {
      if (digging(state)) return note('The dig is under way', 'Two shifts, and then the doors open.')();
      const room = lessonRoom(state);
      return room && {
        id: 'restore',
        verb: 'restore',
        roomId: room.id,
        text: `Restore the ${nameOf(room)}`,
        why: `It costs ${describeCost(canRepair(state, room.id).cost)} and ${drawOf(state, room) ? `draws ${drawOf(state, room)} power` : 'needs no power'}.`,
        panel: 'build',
        weight: 50,
      };
    },
    target: ({ state, roomRect }) =>
      digging(state) ? roomRect({ floor: state.silo.excavating.floor, slot: 0, width: BAL.silo.slotsPerFloor }) : orderButton(),
    done: ({ state }) => !digging(state) && (!!restored(state) || !lessonRoom(state)),
    copy: ({ state }) =>
      digging(state)
        ? 'The crew is cutting through. A dig takes two shifts, so this one is sped up.'
        : 'Every sealed level has old rooms in it. Restore the ones you have power and people for.',
  },
  {
    id: 'wake',
    overModal: true,
    prefer: 'above',
    order: note('Wake the people on the new level', 'They are hands, and they also eat.'),
    enter: ({ state, shell }) => shell.focusFloor(levelsAsleep(state)[0]),
    mark: () => ({ seen: false }),
    target: ({ mark, signRect }) => {
      if (card()) mark.seen = true;
      return document.querySelector('.modal-foot .primary') || signRect('wake');
    },
    done: ({ state, mark }) => !levelsAsleep(state).length || (mark.seen && !card()),
    copy: ({ mark }) => (mark.seen
      ? 'Awake, they work, eat and breathe. You have food and beds to spare, so wake them.'
      : 'People went to sleep down here when the silo closed. Tap the sign.'),
  },
  {
    id: 'crew',
    prefer: 'below',
    order: (state) => {
      const { open, idle } = employmentSummary(state);
      return {
        id: 'staff',
        verb: 'assign',
        text: `Crew the ${emptyRoom(state) ? nameOf(emptyRoom(state)) : 'empty posts'}`,
        why: `${open} post${open === 1 ? ' is' : 's are'} empty and ${idle} ${idle === 1 ? 'person is' : 'people are'} free.`,
        panel: 'population',
        weight: 50,
      };
    },
    target: orderButton,
    done: ({ state }) => !autoAssign(state).length,
    copy: 'A room with nobody in it makes nothing. Assign puts free people where their skills fit best.',
  },
  {
    id: 'crate',
    prefer: 'below',
    order: note('Watch the new room work', 'What it makes and uses is counted when a shift ends.'),
    // The room they paid for, and something on it to take: the first lesson in
    // both of the things a shift brings.
    enter: ({ state, shell }) => restored(state) && shell.focusRoom(restored(state)),
    each: ({ state, store, mark }) => {
      if (mark.given || mark.id == null || comingOn(state, mark)) return;
      mark.given = true;
      store.dispatch({ type: 'ROOM_PATCH', id: mark.id, patch: { crate: { key: 'scrap', amount: BAL.crates.least.scrap } } });
    },
    mark: ({ state }) => ({ id: restored(state)?.id, was: spare(state), from: state.clock.cycle }),
    fast: ({ state, mark }) => comingOn(state, mark),
    target: ({ state, mark, roomRect, signRect }) =>
      (comingOn(state, mark) ? null : signRect('crate', mark.id)) || roomRect(state.silo.rooms[mark.id]),
    done: ({ state, mark }) =>
      (mark.id == null ? !restored(state) : !!mark.given && !state.silo.rooms[mark.id]?.crate),
    copy: ({ state, mark }) =>
      comingOn(state, mark)
        ? 'The lights are on. What a room makes and uses is counted when a shift ends, so this one is sped up.'
        : `Power went from ${signed(mark.was)} to ${signed(spare(state))}. Crews leave crates like this one. Tap it to take it.`,
  },
  {
    id: 'goal',
    prefer: 'below',
    order: note('See what you are working for', 'Goals pay in scrap, weapons and people.'),
    target: '#goal-chip',
    done: ({ state }) => !!state.flags.goalsSeen,
    copy: 'This is what you are working towards. Tap it for the chapter, the jobs and what they pay.',
  },
];

/** The standing order the guide wants on the bar, if it is up and wants one. */
export function lessonOrder(state) {
  const step = TUTORIAL[state.flags?.tutorialStep];
  return step?.order && !step.done({ state, mark: {} }) ? step.order(state) : null;
}

/**
 * The shift report, taught the first time there is one. It only exists once a
 * shift has ended with something in it, so no step of the guide can point at it.
 */
export const REPORT_COACH = [
  {
    id: 'report',
    ready: () => !!visible('#change-line'),
    target: '#change-line',
    prefer: 'below',
    tap: true,
    done: ({ state }) => showing(state, 'log'),
    copy: `Every ${SHIFT_SECONDS} seconds a shift ends, and this line says what changed most. Tap it for the rest.`,
  },
];

/** And the first real alert, for the same reason. main.js arms all three. */
export const ALERT_COACH = [
  {
    id: 'alert',
    target: '#alert-rail .alert:is(.warn, .bad)',
    prefer: 'below',
    tap: true,
    done: ({ el }) => !el,
    copy: 'An alert is something that cannot wait. Tap it once for the reason, and again to go there.',
  },
];

/** People can be picked up. Nothing on the screen says so. */
export const HAND_COACH = [
  {
    id: 'hand',
    ready: () => true,
    prefer: 'below',
    mark: ({ state }) => ({ from: state.stats.carried || 0 }),
    target: ({ personRect }) => personRect(),
    done: ({ state, mark }) => (state.stats.carried || 0) > mark.from,
    copy: 'Hold a finger on somebody to pick them up. Every room shows how good they would be there. Drop them in one.',
  },
];

export default TUTORIAL;
