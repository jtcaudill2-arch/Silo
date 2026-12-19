/**
 * tutorial.js — the guided first session, as content.
 *
 * Six steps, each one a real control and a real consequence. Nothing here
 * simulates the game or narrates it: every step points at something that is
 * already on the screen, says one sentence about it, and waits. The engine in
 * `ui/tutorial.js` owns the spotlight, the anchoring and the persistence; this
 * file owns what is taught and in what order.
 *
 * The order is the first session, in the order the silo asks for it: cut the
 * seal, take what the rooms have put by while you wait, light something, wake
 * somebody, put them where they are good, and answer the door. Four of the old
 * nine steps were about panels, and a player who has lit a room does not need
 * to be told there is a panel.
 *
 * Two surfaces answer questions rather than give orders: the shift report under
 * the standing order, and an alert card. They are one-card coaches below, fired
 * the first time each thing actually happens, because neither exists to point
 * at on the first morning.
 *
 * The voice is the silo's: administrative, specific, second person, and never
 * congratulatory. Nothing here says "great job" because nothing in this game
 * ever does.
 *
 * One name per thing, and it is the name the screen already uses: the room
 * definition's own name for a room, the label on the button for a panel. The
 * guide is read two inches under the controls it is describing and cannot
 * afford a second vocabulary.
 *
 * Step shape — all of it optional except `target` and `copy`:
 *
 *   target   CSS selector, or (ctx) => Element|null when the control has to be
 *            found by what it says rather than by what it is.
 *   copy     one sentence, or (ctx) => string when it has to name a real room.
 *   prefer   'above' | 'below' — which side of the target the card wants. A
 *            target too tall to sit outside of gets the card on that inside
 *            edge instead.
 *   tap      true: a real pointer press-and-release on the target completes it.
 *   done     (ctx) => boolean, a predicate on game state. Checked before `back`.
 *   back     (ctx) => boolean, true when the player has undone the step before
 *            it — cancelling a placement, closing a panel — and the guide
 *            should follow them back rather than point at nothing.
 *   mark     (ctx) => any, captured when the step is entered and handed back as
 *            `ctx.mark`, for steps that mean "more of this than there was".
 *   after    (ctx) => void, run once when the step is completed — never on the
 *            way back and never on a skip. For a step that moved something on
 *            the player's behalf and has to put it back.
 *
 * `ctx` is { state, shell, el, mark, directive } — `directive` is the live top
 * standing order, computed once per evaluation.
 */

import { BAL } from '../config/balance.js';

/**
 * How long a shift actually is, in real seconds.
 *
 * Derived, not written down. Three separate places used to assert that a shift
 * was a minute; `TICKS_PER_CYCLE` had been raised to 90 to give the player time
 * to read a shift before the next one landed, and none of the prose moved with
 * it. A figure the player can time with a wristwatch is not a figure to keep a
 * second copy of.
 */
export const SHIFT_SECONDS = Math.round(
  (BAL.time.TICKS_PER_CYCLE * BAL.time.TICK_MS) / 1000
);

/**
 * Is this panel actually open?
 *
 * `ui.view` alone is not that. It is persisted, and the shell does not reopen
 * a panel on boot, so a save closed with Construction on top comes back
 * reading `view: 'build'` with nothing on screen. A step that trusted it would
 * complete against a panel that isn't there — and the step after would step
 * straight back, forever. The host element is the honest answer.
 */
const showing = (state, view) =>
  state.ui.view === view && document.getElementById('panel-host')?.hidden === false;

/**
 * A sign on the cross-section, as something the guide can ring.
 *
 * The tutorial engine rings elements, and a canvas is one element however many
 * things are drawn on it. The renderer already knows the box of every sign it
 * drew (render/overlay.js), so this hands the engine something shaped like an
 * element that sits exactly where the sign is.
 */
function sign(shell, kind, which = () => true) {
  const r = shell.renderer;
  const tag = r?.tags.find((t) => t.kind === kind && t.box && t.ok !== false && which(t));
  if (!tag) return null;
  const c = r.canvas.getBoundingClientRect();
  const b = tag.box;
  const left = Math.max(c.left, c.left + b.x);
  const top = Math.max(c.top, c.top + b.y);
  return {
    isConnected: true,
    getBoundingClientRect: () => ({
      left, top, width: b.w, height: b.h, right: left + b.w, bottom: top + b.h,
    }),
    contains: (node) => node === r.canvas,
    scrollIntoView() {},
  };
}

const open = (state) => state.silo.floors.filter((f) => f.excavated).length;
const START = BAL.silo.startExcavatedFloors;

/**
 * The first session, on the real controls.
 *
 * Six things, in the order the silo asks for them, and every one of them is a
 * verb: cut, take, light, wake, carry, answer. It used to be nine, and four of
 * those were about panels.
 *
 * @type {object[]}
 */
export const TUTORIAL = [
  {
    id: 'seal',
    target: '#directive .act-btn',
    prefer: 'below',
    done: ({ state }) => !!state.silo.excavating || open(state) > START,
    copy: 'This line is always the one thing most worth doing. Right now it is a door. Tap the button.',
  },
  {
    id: 'haul',
    target: ({ shell }) => sign(shell, 'haul') || document.getElementById('silo-canvas'),
    prefer: 'below',
    // Whatever happens first: they take one, or the door opens and there is
    // something better to look at.
    done: ({ state }) => (state.stats.hauls || 0) > 0 || open(state) > START,
    copy: 'They are cutting. While you wait: working rooms set things aside for you. Tap a round crate to take it.',
  },
  {
    id: 'light',
    target: ({ shell, state }) => sign(shell, 'restore', (t) => state.silo.rooms[t.roomId]?.type === 'generator_hall') || document.getElementById('silo-canvas'),
    prefer: 'below',
    done: ({ state }) => Object.values(state.silo.rooms).some((r) => r.floor > START && r.type === 'generator_hall' && !r.found),
    copy: ({ state }) => (open(state) > START
      ? 'Everything on this level is standing and nothing is running. Power first: tap LIGHT on the Generator Hall.'
      : 'Nearly through. The level opens on the shift bell.'),
  },
  {
    id: 'wake',
    target: ({ shell }) => sign(shell, 'wake') || document.getElementById('silo-canvas'),
    prefer: 'above',
    tap: true,
    done: ({ state }) => (state.stats.woken || 0) > 0 ||
      !state.silo.floors.some((f) => f.excavated && f.sleepers > 0),
    copy: 'There are people asleep behind that door. They cost you nothing until you wake them. Tap WAKE when you want the hands.',
  },
  {
    id: 'carry',
    target: '#silo-canvas',
    prefer: 'below',
    // A knock outranks a lesson: the card at the door is where this one sits.
    done: ({ state }) => (state.stats.carried || 0) > 0 || !!state.calls?.pending,
    tap: true,
    copy: 'Hold a finger on somebody to pick them up, and drop them in a room. The number is how good they are at it.',
  },
  {
    id: 'door',
    target: '#door',
    prefer: 'above',
    done: ({ state }) => (state.calls?.answered || 0) > 0,
    tap: true,
    copy: 'Sooner or later somebody knocks. It shows up here, it waits a while, and there is never a right answer.',
  },
];

/**
 * The shift report, taught when there is a shift report.
 *
 * This was the tenth step of the guide and it could not work there. The bar
 * only exists once a shift has ended *with something to put in it*, and the
 * thing the guide has just had the player do — order a room — does not report
 * until that room comes online. Measured on a real first session: the card was
 * reached with `clock.cycle` at 0 and the line did not land until cycle 3, so
 * at 1× the guide spent its last twelve seconds saying "the silo files one
 * line here… Tap it" over an empty strip of screen with no ring under it, then
 * timed out. The final impression of the guided session was a sentence
 * pointing at nothing.
 *
 * Waiting longer is not the fix — three shifts is four and a half minutes at
 * 1×, and a card that sits on the screen that long has stopped being a guide.
 * So this uses the same shape as the alert coach below, for the same reason:
 * some things cannot be taught before they happen, and the honest moment to
 * say one sentence about the shift report is the shift it first appears.
 */
export const REPORT_COACH = [
  {
    id: 'report',
    target: '#change-line',
    prefer: 'below',
    tap: true,
    done: ({ state }) => showing(state, 'log'),
    copy:
      `That line is the shift report. Every ${SHIFT_SECONDS} seconds the silo files one: the ` +
      'loudest thing that changed, and a count of what is queued behind it. Tap it for the rest.',
  },
];

/**
 * The one card that is not part of the guide.
 *
 * Alerts are the fourth surface and the only one that cannot be taught in
 * advance, because there is nothing to point at until the silo has something to
 * interrupt you about. So this waits: `main.js` arms it when the guide is
 * finished and fires it on the first alert of that session. One card, once.
 */
export const ALERT_COACH = [
  {
    id: 'alert',
    target: () => document.querySelector('#alert-rail .alert'),
    prefer: 'below',
    tap: true,
    // The card expires on its own after a few seconds. When it goes, so does
    // this — there is no point ringing an empty corner of the screen.
    done: ({ el }) => !el,
    copy:
      'That card is the silo interrupting you: something that could not wait for the shift ' +
      'report. Tap it once for the reason it happened, again to go to the floor it happened on.',
  },
];

export default TUTORIAL;
