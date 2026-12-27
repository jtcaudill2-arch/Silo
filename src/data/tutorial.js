/**
 * tutorial.js — the first ten minutes, as content.
 *
 * Six steps, each one a real control and a real consequence: look at a room,
 * open the next level, restore what is behind it, answer the door, crew the
 * room, see the goal. The engine in ui/tutorial.js owns the spotlight, the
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
 *   mark     (ctx) => any, captured on entry and handed back as `ctx.mark`.
 *   fast     (ctx) => boolean, run the clock quickly instead of holding it.
 *   overModal true: the step carries on while a room or a card is open.
 *
 * `ctx` is { state, store, shell, el, mark, roomRect }.
 */

import { BAL } from '../config/balance.js';
import { getRoom } from './rooms.js';
import { autoAssign, employmentSummary, openSlots } from '../sim/jobs.js';
import { canExcavate, canRepair, describeCost, excavationCost, nextFloorToExcavate } from '../sim/build.js';
import { inService, roomDraw, staffSlots } from '../sim/economy.js';
import { raise, open as openQuestions } from '../sim/decisions.js';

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
 * stand. The silo starts with no power to spare, and a first lesson that turns
 * the farm off is a bad lesson.
 */
export function lessonRoom(state) {
  const spare = (state.power?.generation || 0) - (state.power?.demand || 0);
  return rooms(state)
    .filter((r) => {
      if (!r.found || r.occupied || !state.silo.floors[r.floor - 1]?.excavated) return false;
      const can = canRepair(state, r.id);
      return can.ok && !can.partial;
    })
    .map((r) => ({ r, draw: drawOf(state, r), posts: staffSlots(getRoom(r.type), r) }))
    .map((x) => ({ ...x, dark: x.draw > Math.max(0, spare) }))
    .sort((a, b) => a.dark - b.dark || (a.dark ? a.draw - b.draw : b.posts - a.posts) || a.r.floor - b.r.floor)[0]?.r || null;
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
const restored = (state) => rooms(state).some((r) => r.floor > START && inService(r));
const atTheDoor = (state) => openQuestions(state).some((d) => d.kind === 'arrivals');

/** @type {object[]} */
export const TUTORIAL = [
  {
    id: 'look',
    overModal: true,
    prefer: 'below',
    order: note('Look inside a room', 'The clock is stopped. Nothing happens while you read.'),
    enter: ({ state, shell }) => shell.focusFloor(litRoom(state)?.floor),
    mark: () => ({ seen: false }),
    target: ({ state, mark, roomRect }) => {
      if (document.querySelector('.modal')) {
        if (state.ui.selectedRoom) mark.seen = true;
        return [...document.querySelectorAll('.modal-foot .btn')].find((b) => b.textContent === 'Close') || null;
      }
      const room = litRoom(state);
      return room && roomRect(room);
    },
    done: ({ state, mark }) => (mark.seen && !document.querySelector('.modal')) || !litRoom(state),
    copy: ({ state, mark }) =>
      mark.seen
        ? 'Who works here, what it makes and how worn it is. Close it when you have looked.'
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
    done: ({ state }) => !digging(state) && (restored(state) || !lessonRoom(state)),
    copy: ({ state }) =>
      digging(state)
        ? 'The crew is cutting through. A dig takes two shifts, so this one is sped up.'
        : 'Every sealed level has old rooms in it. Restore the ones you have power and people for.',
  },
  {
    id: 'door',
    prefer: 'below',
    order: note('Answer the door', 'Who comes in is always your decision.'),
    enter: ({ state, store }) => {
      if (state.flags.guideDoor) return;
      store.dispatch({ type: 'FLAG_SET', flags: { guideDoor: true } });
      if (!atTheDoor(state)) store.dispatchAll(raise(state, 'arrivals', { party: 'pair', n: 'guide', dirty: false }));
    },
    target: '.inbox-card',
    done: ({ state }) => !atTheDoor(state),
    copy: 'Somebody is at the door. Tap the card and decide. People are hands, and they also eat.',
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
    copy: 'A room with nobody in it makes nothing. Crew puts free people where their skills fit best.',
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
    target: '#change-line',
    prefer: 'below',
    tap: true,
    done: ({ state }) => showing(state, 'log'),
    copy: `Every ${SHIFT_SECONDS} seconds a shift ends, and this line says what changed most. Tap it for the rest.`,
  },
];

/** And the first alert, for the same reason. main.js arms both. */
export const ALERT_COACH = [
  {
    id: 'alert',
    target: () => document.querySelector('#alert-rail .alert'),
    prefer: 'below',
    tap: true,
    done: ({ el }) => !el,
    copy: 'An alert is something that cannot wait. Tap it once for the reason, and again to go there.',
  },
];

export default TUTORIAL;
