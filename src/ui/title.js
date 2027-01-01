/**
 * title.js: the door.
 *
 * The first thing on screen at every launch, so nothing it needs may sit behind
 * an await. It says what the game is by showing it: evening over the ruins, the
 * bunker with its lamps on, and then a slow drift down past floor after floor
 * of people getting on with things.
 *
 * The silo behind the name is made up rather than loaded: a new one with most
 * of its doors already open and people at work, handed to the same drawing the
 * game uses, so the two can never look different. It is never dispatched to and
 * never saved.
 */

import { BAL } from '../config/balance.js';
import { getRoom } from '../data/rooms.js';
import { Rng } from '../core/rng.js';
import { on } from '../core/events.js';
import { createNewGame } from '../core/newgame.js';
import { addRoom, apply } from '../core/reducers.js';
import { findHomes } from '../sim/homes.js';
import { makePerson } from '../sim/people.js';
import { placesIn } from '../sim/reckon.js';
import { WORLD_W, syncFonts } from '../render/canvas.js';
import { inSight, floorAt, middleOf, endOf } from '../render/decks.js';
import { drawSilo } from '../render/floors.js';
import { drawCitizens, citizensInView } from '../render/citizens.js';
import * as scene from '../render/scene.js';
import * as art from '../render/art.js';
import { DIFFICULTIES } from '../data/briefing.js';
import { el } from './dom.js';
import { people } from './words.js';
import { keepNew } from './homeScreen.js';

const TOTAL = BAL.silo.totalFloors;

/** World units a second on the way down: a little over half a storey. */
const DRIFT = 28;
/** How long the view rests on the bunker first, and how long it takes to get going. */
const REST_MS = 2600, SETTLE_MS = 2400;
/** How long the bottom of the silo is held before the descent starts again. */
const HOLD_MS = 2600;
const WRAP_FADE_MS = 900;
/** The painted name. The heading keeps the word as text for whoever cannot see it. */
const NAME_ART = './assets/pics/title.webp';
/** The evening the pictures fade up out of. */
const DUSK = ['#343672', '#8a4c80', '#ea6f4e', '#3a2430'];
const VEIL_MS = 700, VEIL_WAIT_MS = 1800;
const SAVED = 'Saved. Save it again';

/**
 * Open the title screen.
 *
 * Returns immediately with a handle; the first frame is painted on the next
 * animation frame, before the caller has loaded anything.
 *
 *   handle.firstPaint      a promise, for anybody measuring
 *   handle.setSave(s, soon, now) what `loadGame` found (or null), and a few lines of what comes next in it, or what goes on `now`
 *   handle.setOld(old, onExport) a silo from before the rules we play by now is kept
 *   handle.setUnreached(again) there may be a silo on this phone, and the phone does not say
 *   handle.setReducedMotion(b)
 *   handle.ready(opts)     the game is built; wire Settings up
 *   handle.choice()        resolves 'continue' | 'new' when the player picks
 *   handle.difficulty()    what was picked for a new silo
 *   handle.close()         fades out and removes; resolves when it is gone
 */
export function openTitle({ onFirstPaint } = {}) {
  syncFonts();

  const state = buildSilo();
  const root = el('div.title', { id: 'title', role: 'dialog', 'aria-label': 'Deepwater' });
  const canvas = el('canvas.title-canvas', { 'aria-hidden': 'true' });
  const level = el('div.title-level', `FLOORS 01–${TOTAL}`);

  const line = el('div.title-sub', `${TOTAL} floors, and only ${BAL.silo.startOpen} with the lights on.`);
  const soon = el('div.title-soon', { hidden: true }); // what is about to happen to the people in there
  const plate = el('div.title-plate', nameplate(), line, soon);

  const menu = el('div.title-menu');

  root.append(canvas, el('div.title-scrim', { 'aria-hidden': 'true' }), level, plate, menu);
  document.body.appendChild(root);
  document.body.classList.add('at-door'); // sheets opened from here land on top of it

  // ---- the menu ------------------------------------------------------------
  // Nothing is offered until the save layer has answered. The gap is a few
  // milliseconds, and the alternative is a returning player being able to tap
  // "New silo" in the window before the game knows they have one.
  let resolveChoice = null;
  const chosen = new Promise((res) => (resolveChoice = res));
  let settled = false;
  let onSettings = null;
  let save = undefined; // undefined = still asking; null = nothing there
  const kept = el('div.title-kept', { hidden: true }); // about a save that would not open

  const primary = el('button.title-btn.primary', { id: 'title-primary', type: 'button', disabled: true });
  const primaryLabel = el('span.title-btn-label', 'Loading…');
  const primarySub = el('span.title-btn-sub');
  primary.append(primaryLabel, primarySub);

  const fresh = el('button.title-btn', { id: 'title-new', type: 'button', disabled: true, hidden: true });
  fresh.append(el('span.title-btn-label', 'New silo'));

  const settingsBtn = el('button.title-btn.ghost', { id: 'title-settings', type: 'button', disabled: true });
  settingsBtn.append(el('span.title-btn-label', 'Settings'));

  // How hard, asked wherever a new silo is about to be started.
  let difficulty = 'standard';
  const hardness = el('div.title-diff', { role: 'radiogroup', 'aria-label': 'Difficulty' },
    el('div.title-diff-q', 'Difficulty'),
    DIFFICULTIES.map((d) => el('button.title-diff-row',
      { type: 'button', role: 'radio', dataset: { difficulty: d.id }, onclick: () => choose(d.id) },
      el('span.title-diff-name', d.name), el('span.title-diff-line', d.line))));
  const choose = (id) => {
    difficulty = id;
    for (const b of hardness.querySelectorAll('button')) {
      b.classList.toggle('on', b.dataset.difficulty === id);
      b.setAttribute('aria-checked', String(b.dataset.difficulty === id));
    }
  };
  choose(difficulty);

  menu.append(primary, fresh, settingsBtn);

  const pick = (what) => {
    if (settled) return;
    settled = true;
    for (const b of menu.querySelectorAll('button')) b.disabled = true;
    resolveChoice(what);
  };

  /** What the big button does. Whoever has just been told about a silo they had is asked how hard the new one should be on the next page, and not on top of it. */
  const go = () => { if (save) pick('continue'); else if (kept.hidden) pick('new'); else { kept.hidden = true; restoreMenu(); } };
  primary.addEventListener('click', go);
  fresh.addEventListener('click', () => confirmReplace());
  settingsBtn.addEventListener('click', () => onSettings?.());

  /**
   * Replacing a silo that exists is the only thing on this screen that cannot
   * be taken back, so it asks, in the menu, where the finger already is.
   */
  function confirmReplace() {
    if (settled || !save) return;
    root.classList.add('is-full');
    menu.replaceChildren(
      el(
        'div.title-confirm',
        el('div.title-confirm-q', 'Start a new silo?'),
        el('div.title-confirm-a', lost(save) ? 'The one you lost goes for good.' : `${start(dayOf(save))}. All of it goes for good.`)
      ),
      hardness
    );
    const keep = el('button.title-btn', { type: 'button' });
    keep.append(el('span.title-btn-label', 'Keep my silo'));
    keep.addEventListener('click', () => restoreMenu());
    const replace = el('button.title-btn.warn', { type: 'button' });
    replace.append(el('span.title-btn-label', 'Start a new one'));
    replace.addEventListener('click', () => pick('new'));
    menu.append(keep, replace);
    replace.focus?.();
  }

  /** A card over the buttons, with one of its own: it says so once it has done what it says. */
  function tell(what, text, button, onclick, done) {
    const b = el('button.title-export', { type: 'button', onclick: async () => { if (await onclick() && done) b.textContent = done; } }, button);
    kept.replaceChildren(el('div.title-confirm-q', what), el('div.title-confirm-a', text), b);
    kept.hidden = false;
    restoreMenu();
  }

  function restoreMenu() {
    root.classList.toggle('is-full', !kept.hidden); // a card over the buttons: the name makes room
    if (save) menu.replaceChildren(kept, primary, fresh, settingsBtn);
    else menu.replaceChildren(kept.hidden ? hardness : kept, primary, settingsBtn);
  }

  // A tap anywhere that is not a control carries on with the silo there is. A
  // player coming back should never have to aim at anything; one starting out
  // has a question to answer first.
  root.addEventListener('pointerdown', (e) => {
    if (settled || !save) return;
    if (e.target.closest('button')) return;
    if (menu.querySelector('.title-confirm')) return; // a question is on screen
    pick('continue');
  });
  root.addEventListener('keydown', (e) => {
    root.classList.add('has-keys'); // the focus ring is for whoever is using them
    if (e.key === 'Enter' || e.key === ' ') {
      if (e.target.closest('button')) return;
      e.preventDefault();
      if (settled || save === undefined || menu.querySelector('.title-confirm')) return;
      go();
    }
  });

  // ---- the backdrop --------------------------------------------------------
  const ctx = canvas.getContext('2d', { alpha: false });
  const cam = {
    state,
    camY: -scene.SKY_H,
    camX: WORLD_W / 2,
    xL: 0,
    time: 0,
    worldTime: 0,
    isClose: false,
    drawn: 0,
    scale: 1,
    dpr: 1,
    w: 0,
    h: 0,
    viewWorldH() {
      return this.h / this.scale;
    },
    visibleFloorRange() {
      return inSight(this.camY, this.camY + this.viewWorldH());
    },
  };

  let surfaceY = -scene.SKY_H;
  function resize() {
    const rect = canvas.getBoundingClientRect();
    cam.dpr = Math.min(window.devicePixelRatio || 1, 2);
    cam.w = Math.max(1, Math.round(rect.width));
    cam.h = Math.max(1, Math.round(rect.height));
    canvas.width = Math.round(cam.w * cam.dpr);
    canvas.height = Math.round(cam.h * cam.dpr);
    // Whole floors from wall to wall, as in the game.
    cam.scale = Math.max(0.9, Math.min(2.4, cam.w / WORLD_W, cam.h / 330));
    // On a wide screen the name and the menu stand to the left of the silo.
    const wide = cam.w >= 900;
    cam.camX = WORLD_W / 2 - (wide ? (cam.w * 0.16) / cam.scale : 0);
    cam.xL = cam.camX - cam.w / cam.scale / 2;
    // Start with the bunker's mast just under the name.
    const under = plate.getBoundingClientRect().bottom - rect.top;
    surfaceY = Math.min(-scene.SKY_H, -126 - (wide ? cam.h * 0.12 : Math.min(under + 10, cam.h * 0.45)) / cam.scale);
    if (resting) cam.camY = surfaceY;
    dirty = true;
  }

  let dirty = true;
  let last = 0;
  let resting = true, rested = 0; // still looking at the surface
  let hold = 0;
  let veil = 1; // fades once the pictures are in
  let parked = null;
  let wrapFade = 0;
  let raf = 0;
  let painted = false;
  let firstPaintResolve;
  const firstPaint = new Promise((res) => (firstPaintResolve = res));

  const bottomY = () => Math.max(0, endOf(TOTAL) - cam.viewWorldH());
  const topY = () => surfaceY;

  const parkedY = () => Math.min(bottomY(), Math.max(topY(), middleOf(parked) - cam.viewWorldH() / 2));

  function step(now) {
    raf = requestAnimationFrame(step);
    const dt = last ? Math.min(64, now - last) : 16;
    last = now;

    if (state.settings.reducedMotion) {
      // One frame of the bunker at dusk, held. Nothing is redrawn until
      // something actually changes.
      const want = parked != null ? parkedY() : topY();
      if (cam.camY !== want) {
        cam.camY = want;
        dirty = true;
      }
      if (!dirty) return;
      dirty = false;
      veil = 0;
      draw();
      return;
    }

    cam.time += dt;
    cam.worldTime = cam.time;
    if (veil > 0 && (art.pic('hatch') || cam.time > VEIL_WAIT_MS)) veil = Math.max(0, veil - dt / VEIL_MS);
    if (parked != null) {
      cam.camY = parkedY();
      draw();
      return;
    }
    if (resting) {
      rested += veil > 0 ? 0 : dt;
      if (rested > REST_MS) resting = false;
    } else if (hold > 0) {
      hold -= dt;
      if (hold <= 0) wrapFade = WRAP_FADE_MS;
    } else if (wrapFade > 0) {
      // Fade down, cut back to the top at the darkest point, fade up.
      const before = wrapFade;
      wrapFade -= dt;
      if (before > WRAP_FADE_MS / 2 && wrapFade <= WRAP_FADE_MS / 2) cam.camY = topY();
      if (wrapFade <= 0) { wrapFade = 0; resting = true; rested = 0; }
    } else {
      rested += dt;
      const k = Math.min(1, (rested - REST_MS) / SETTLE_MS);
      cam.camY += (DRIFT * k * k * (3 - 2 * k) * dt) / 1000;
      if (cam.camY >= bottomY()) {
        cam.camY = bottomY();
        hold = HOLD_MS;
      }
    }
    draw();
  }

  function draw() {
    if (!cam.w || !cam.h) return;
    ctx.save();
    ctx.setTransform(cam.dpr, 0, 0, cam.dpr, 0, 0);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.fillStyle = DUSK[3];
    ctx.fillRect(0, 0, cam.w, cam.h);

    // Land the drawn edge on a whole device pixel, as canvas.js does, or the
    // whole cross-section shimmers on the way past.
    const k = cam.scale * cam.dpr;
    const drawnY = k > 0 ? Math.round(cam.camY * k) / k : cam.camY;
    ctx.scale(cam.scale, cam.scale);
    ctx.translate(-cam.xL, -drawnY);

    const range = cam.visibleFloorRange(), xR = cam.xL + cam.w / cam.scale;
    const flicker = state.settings.reducedMotion ? 1 : flickerAt(cam.time);

    scene.drawSurface(ctx, state, cam, cam.xL);
    scene.drawRock(ctx, range, cam.xL, xR);
    scene.drawGround(ctx, state, cam);
    cam.people = citizensInView(state, cam);
    drawSilo(ctx, state, cam, range, { flicker, people: drawCitizens });
    ctx.restore();

    if (veil > 0) {
      ctx.save();
      ctx.setTransform(cam.dpr, 0, 0, cam.dpr, 0, 0);
      ctx.globalAlpha = veil * veil * (3 - 2 * veil);
      const g = ctx.createLinearGradient(0, 0, 0, cam.h);
      DUSK.forEach((c, i) => g.addColorStop([0, 0.25, 0.5, 0.72][i], c));
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, cam.w, cam.h);
      ctx.restore();
    }
    if (wrapFade > 0) {
      // A triangle: 1 at the cut, 0 at both ends.
      const t = 1 - Math.abs(wrapFade - WRAP_FADE_MS / 2) / (WRAP_FADE_MS / 2);
      ctx.save();
      ctx.setTransform(cam.dpr, 0, 0, cam.dpr, 0, 0);
      ctx.globalAlpha = Math.max(0, Math.min(1, t));
      ctx.fillStyle = '#1c1019';
      ctx.fillRect(0, 0, cam.w, cam.h);
      ctx.restore();
    }

    const { from, to } = floorsInView();
    const text = `FLOORS ${two(from)}–${two(to)}`;
    if (level.textContent !== text) level.textContent = text;

    if (!painted) {
      painted = true;
      try {
        performance.mark?.('deepwater:title-first-paint');
      } catch {}
      onFirstPaint?.();
      firstPaintResolve(performance.now());
    }
  }

  /** Which floors are on the glass, top to bottom. Both ends, because the bottom one is the point. */
  function floorsInView() {
    const at = (y) => Math.max(1, Math.min(TOTAL, floorAt(Math.max(0, y))));
    return { from: at(cam.camY), to: at(cam.camY + cam.viewWorldH() - 1) };
  }

  /** The same sodium flicker the silo uses, off the same balance numbers. */
  function flickerAt(t) {
    const s = t * 0.001 * BAL.render.flickerSpeed;
    const n = Math.sin(s * 2.1) * 0.5 + Math.sin(s * 5.7) * 0.3 + Math.sin(s * 11.3) * 0.2;
    return 1 + n * BAL.render.flickerAmplitude;
  }

  const onResize = () => resize();
  window.addEventListener('resize', onResize);
  window.addEventListener('orientationchange', onResize);

  // The OS preference is known before anything is loaded; the player's own
  // setting is in the save and arrives a moment later. Last launch's answer is
  // remembered so somebody who turned it on by hand gets a still screen from
  // the first frame rather than a second of scroll they asked not to have.
  state.settings.reducedMotion =
    (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false) ||
    readReducedMotionHint();

  // Settings can be opened from here, and has to be obeyed here.
  const offSet = on('action:SETTING_SET', (a) => { if ('reducedMotion' in a.settings) handle.setReducedMotion(a.settings.reducedMotion); });

  // The pictures come in one at a time; a still screen has to be told.
  const offArt = art.onArt(() => { dirty = true; });
  art.loadArt();

  resize();
  raf = requestAnimationFrame(step);

  // ---- handle --------------------------------------------------------------
  let closed = false;
  const handle = {
    node: root,
    firstPaint,
    state,
    choice: () => chosen,
    difficulty: () => difficulty,

    setSave(summary, next = [], now = false) {
      save = summary || null;
      primaryLabel.textContent = !save ? 'New silo' : lost(save) ? 'How it ended' : 'Continue';
      primarySub.textContent = !save ? '' : lost(save) ? `Lost on day ${save.day}` : start(dayOf(save));
      fresh.hidden = fresh.disabled = !save;
      soon.hidden = !save || lost(save) || !next.length;
      soon.replaceChildren(el('b', now ? 'Now' : 'Soon'), ...next.map((text) => el('span', text)));
      if (!save && keepNew) line.textContent = keepNew;
      if (save?.floors) line.textContent = `${save.siloName}. You have opened ${save.floors} of its ${TOTAL} floors.`;
      restoreMenu();
      primary.disabled = false;
      primary.focus?.();
    },

    /** `old`: {day, people, loose} of a silo from before the rules we play by now. It is not played any more, and it is kept; or, `loose`, it is still there, and there was no room to put it in a place of its own. */
    setOld(old, onExport) {
      const which = !old.day ? '' : old.people ? `${start(dayOf(old))}. ` : `Day ${old.day}. `, why = 'The silo has been rebuilt with fewer and bigger floors, so the old one cannot go on here.';
      tell(old.loose ? 'Your old silo is still here.' : 'Your old silo is kept.', `${which}${why}${old.loose ? ' This phone may be full: make some room on it, and save the old one as a file.' : ''}`, 'Save it as a file', onExport, SAVED);
    },

    /** There is a save here this version cannot open. `another` is whether it could open one. */
    setKept(onExport, another) {
      tell(`${another ? 'An older silo' : 'Your silo'} could not be opened.`, 'It is still here, and safe.', 'Save it as a file', onExport, SAVED);
    },

    setUnreached(again) {
      tell('Your silo cannot be reached right now.', 'Close the game and open it again.', 'Try again', again);
    },

    setReducedMotion(on) {
      state.settings.reducedMotion = !!on;
      dirty = true;
      writeReducedMotionHint(!!on);
    },

    /**
     * Hold the descent on one floor, or `null` to let it fall again. For
     * screenshots and for anything that needs a frame it can compare: the
     * scroll is otherwise a function of the wall clock and never repeats.
     */
    park(floorN) {
      parked = floorN == null ? null : Math.max(1, Math.min(TOTAL, floorN));
      dirty = true;
    },

    /** Which floors are on the glass right now, as the counter reads them. */
    inView: floorsInView,

    /** The game behind this is built. Settings can be opened for real now. */
    ready(opts = {}) {
      onSettings = opts.onSettings || null;
      settingsBtn.disabled = !onSettings;
    },

    close() {
      if (closed) return Promise.resolve();
      closed = true;
      cancelAnimationFrame(raf);
      offArt();
      offSet();
      window.removeEventListener('resize', onResize);
      window.removeEventListener('orientationchange', onResize);
      const instant = state.settings.reducedMotion;
      root.classList.add('is-out');
      return new Promise((res) => {
        const done = () => {
          root.remove();
          document.body.classList.remove('at-door');
          res();
        };
        if (instant) done();
        else setTimeout(done, 320);
      });
    },
  };
  return handle;
}

/** "day 12, 34 people" */
const dayOf = (save) => `day ${save.day}, ${people(save.people)}`;
const start = (text) => text[0].toUpperCase() + text.slice(1);
/** Nobody is left in it. `gameOver` is also set by an ending that was won, until it has been seen. */
const lost = (save) => save.gameOver?.reason === 'empty';

/** The name, in riveted enamel. Until the picture is there, or if it never comes, the word itself. */
function nameplate() {
  const word = el('span.title-word-text', 'DEEPWATER');
  const img = el('img.title-word-art', { src: NAME_ART, alt: '', width: 1094, height: 554, decoding: 'async' });
  const h1 = el('h1.title-word', img, word);
  const plain = () => h1.classList.add('is-plain');
  const late = setTimeout(plain, 900);
  img.addEventListener?.('load', () => { clearTimeout(late); h1.classList.remove('is-plain'); });
  img.addEventListener?.('error', plain);
  return h1;
}

// ---------------------------------------------------------------- the silo --

const SEED = 0xdeb9a7e5;
/** The first screenful, which is what is behind the name, and what may be further down. */
const HEAD = ['airlock', 'residences', 'park', 'market', 'residences', 'cafeteria', 'hydroponics', 'music_hall', 'generator_hall', 'schoolhouse', 'water_reclaimer'];
const KINDS = ['residences', 'residences', 'residences', 'hydroponics', 'water_reclaimer', 'recycling', 'cafeteria', 'park', 'market', 'schoolhouse', 'music_hall', 'clinic', 'radio_room', 'barracks'];
/** Early evening of a clear day, long before or after any the player will see. */
const CLOCK = { day: 1, shift: 2, cycle: 2, tickOfCycle: 33, tick: 153 };

/**
 * Forty floors of somewhere.
 *
 * Built to be read on the way past rather than to be played: the head of the
 * silo is busy and lit, the middle thins out, and the bottom is mostly shut
 * doors with a light still burning here and there. It gets deeper, it gets
 * darker, and there are still people down there.
 */
function buildSilo() {
  const state = createNewGame({ seed: SEED, now: 0 }), rng = new Rng(SEED);
  Object.assign(state.clock, CLOCK);
  state.wait = null;
  state.people = {}; state.silo.rooms = {};
  for (let n = 1; n <= TOTAL; n++) {
    // Eased, so that the first screenful, which is what is behind the name, is
    // still a place where people live.
    const deep = Math.pow((n - 1) / (TOTAL - 1), 0.75);
    if (n > 8 && n < TOTAL && rng.chance(Math.min(0.5, Math.max(0, deep - 0.08) * 0.62))) continue; // still sealed
    state.silo.floors[n - 1].open = true;
    const type = HEAD[n - 1] || (n % 9 === 0 ? 'generator_hall' : rng.pick(KINDS));
    addRoom(state, n, type, type === 'generator_hall' ? 4 : Math.max(1, Math.round(4.3 - deep * 2.8 + rng.float(-0.9, 0.7)))); // better near the top, and some halls nobody has finished further down
  }
  for (const room of Object.values(state.silo.rooms)) crew(state, rng, room);
  // And some who are not at work. A few, or it is a crush.
  const working = Object.keys(state.people).length;
  for (let i = 0; i < working * 0.3; i++) add(state, rng, rng.chance(0.2) ? { age: rng.float(4, 15) } : {});
  state.rev++; // the sums are worked out afresh
  return apply(state, findHomes(state)?.actions);
}

function add(state, rng, more) {
  const p = makePerson(rng, state.nextPerson++, more);
  state.people[p.id] = p;
  return p;
}

/** Somebody at every other post at least, so the lights have people in them. */
function crew(state, rng, room) {
  const places = placesIn(room);
  if (!places) return;
  const n = room.type === 'generator_hall' ? places : rng.int(Math.ceil(places / 2), places);
  while (room.staff.length < n) {
    const p = add(state, rng, { talent: getRoom(room.type).talent });
    p.room = room.id;
    room.staff.push(p.id);
  }
}

const two = (n) => String(n).padStart(2, '0');

// The setting itself lives in the save, which is not loaded yet when the first
// frame goes up. This is a hint, not the truth: it is corrected by
// `setReducedMotion` the moment the real one is known.
const HINT = 'deepwater:stillTitle';

function readReducedMotionHint() {
  try {
    return localStorage.getItem(HINT) === '1';
  } catch {
    return false;
  }
}

function writeReducedMotionHint(on) {
  try {
    if (on) localStorage.setItem(HINT, '1');
    else localStorage.removeItem(HINT);
  } catch {
    /* private mode; the OS preference still applies */
  }
}
