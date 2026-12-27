/**
 * title.js - the door.
 *
 * The first thing on screen at every launch, so nothing it needs may sit behind
 * an await. It says what the game is by showing it: evening over the ruins, the
 * bunker with its lamps on, and then a slow drift down past level after level
 * of people getting on with things.
 *
 * The silo behind the name is made up rather than loaded: a fixed arrangement
 * of floors, rooms and people in the shape the renderer reads, handed to the
 * same drawing the game uses, so the two can never look different. It takes
 * about a millisecond. It is never dispatched to and never saved, and its clock
 * stands at cycle -1 so the renderer's caches let go of it when the real silo
 * takes over.
 */

import { BAL } from '../config/balance.js';
import { ROOMS, getRoom } from '../data/rooms.js';
import { FLOOR_H, SLOTS, WORLD_W, syncPaletteFromCSS } from '../render/canvas.js';
import { drawSilo } from '../render/floors.js';
import { drawCitizens, citizensInView } from '../render/citizens.js';
import * as scene from '../render/scene.js';
import * as art from '../render/art.js';
import { DIFFICULTIES } from '../data/briefing.js';
import { el, button } from './dom.js';

const TOTAL = BAL.silo.totalFloors;

/** World units a second on the way down: a little over half a level. */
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

/**
 * Open the title screen.
 *
 * Returns immediately with a handle; the first frame is painted on the next
 * animation frame, before the caller has loaded anything.
 *
 *   handle.firstPaint      a promise, for anybody measuring
 *   handle.setSave(s)      what `loadGame` found (or null), fills the menu in
 *   handle.setReducedMotion(b)
 *   handle.ready(opts)     the game is built; wire Settings up
 *   handle.choice()        resolves 'continue' | 'new' when the player picks
 *   handle.difficulty()    what was picked for a new silo
 *   handle.close()         fades out and removes; resolves when it is gone
 */
export function openTitle({ onFirstPaint } = {}) {
  syncPaletteFromCSS();

  const state = buildSilo();
  const root = el('div.title', { id: 'title', role: 'dialog', 'aria-label': 'Deepwater' });
  const canvas = el('canvas.title-canvas', { 'aria-hidden': 'true' });
  const level = el('div.title-level', `LEVELS 001–${TOTAL}`);

  const plate = el(
    'div.title-plate',
    el('div.title-eyebrow', "Mayor's office · Silo 12"),
    nameplate(),
    el('div.title-sub', `${TOTAL} levels, and only ${BAL.silo.startExcavatedFloors} with the lights on.`)
  );

  const menu = el('div.title-menu');

  root.append(canvas, el('div.title-scrim', { 'aria-hidden': 'true' }), level, plate, menu);
  document.body.appendChild(root);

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
  fresh.append(
    el('span.title-btn-label', 'New silo'),
    el(
      'span.title-btn-sub',
      `${BAL.citizens.startPopulation} people, ${BAL.silo.startExcavatedFloors} of ${BAL.silo.totalFloors} levels lit.`
    )
  );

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

  primary.addEventListener('click', () => (save ? pick('continue') : pick('new')));
  fresh.addEventListener('click', () => confirmReplace());
  settingsBtn.addEventListener('click', () => onSettings?.());

  /**
   * Replacing a silo that exists is the only destructive thing on this screen,
   * so it asks, in the menu, in the game's own voice, rather than in a dialog
   * that would have to fight this screen for the top of the stack.
   */
  function confirmReplace() {
    if (settled || !save) return;
    root.classList.add('is-full');
    menu.replaceChildren(
      el(
        'div.title-confirm',
        el('div.title-confirm-q', 'Replace the silo in the slot?'),
        el(
          'div.title-confirm-a',
          `Day ${save.day}, ${save.population} resident${save.population === 1 ? '' : 's'}. ` +
            'There is no way back to it afterwards.'
        )
      ),
      hardness
    );
    const keep = el('button.title-btn', { type: 'button' });
    keep.append(el('span.title-btn-label', 'Keep it'));
    keep.addEventListener('click', () => restoreMenu());
    const replace = el('button.title-btn.warn', { type: 'button' });
    replace.append(el('span.title-btn-label', 'Replace it'));
    replace.addEventListener('click', () => pick('new'));
    menu.append(keep, replace);
    replace.focus?.();
  }

  function restoreMenu() {
    root.classList.toggle('is-full', !kept.hidden); // a card over the buttons: the name makes room
    if (save) menu.replaceChildren(kept, primary, fresh, settingsBtn);
    else menu.replaceChildren(kept, hardness, primary, settingsBtn);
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
      pick(save ? 'continue' : 'new');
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
      const top = this.camY;
      const bottom = this.camY + this.viewWorldH();
      return {
        from: Math.max(1, Math.floor(top / FLOOR_H)),
        to: Math.min(TOTAL, Math.ceil(bottom / FLOOR_H) + 1),
      };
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
    // Close enough to see faces: about four bays across a phone.
    cam.scale = Math.max(0.9, Math.min(2.4, cam.w / 284, cam.h / 330));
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

  const bottomY = () => Math.max(0, TOTAL * FLOOR_H - cam.viewWorldH());
  const topY = () => surfaceY;

  const parkedY = () => Math.min(bottomY(), Math.max(topY(), (parked - 1) * FLOOR_H - cam.viewWorldH() / 2 + FLOOR_H / 2));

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
    cam.drawn = 0;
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

    const { from, to } = levelsInView();
    const text = `LEVELS ${pad3(from)}–${pad3(to)}`;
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

  /** Which levels are on the glass, top to bottom. Both ends, because the bottom one is the point. */
  function levelsInView() {
    const from = Math.max(1, Math.min(TOTAL, Math.floor(cam.camY / FLOOR_H) + 1));
    const to = Math.max(from, Math.min(TOTAL, Math.ceil((cam.camY + cam.viewWorldH()) / FLOOR_H)));
    return { from, to };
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

  // The pictures come in one at a time; a still screen has to be told.
  const offArt = art.onArt(() => { dirty = true; });
  art.loadArt();

  resize();
  raf = requestAnimationFrame(step);

  // ---- handle --------------------------------------------------------------
  let closed = false;
  return {
    node: root,
    firstPaint,
    state,
    choice: () => chosen,
    difficulty: () => difficulty,

    setSave(summary) {
      save = summary || null;
      if (save) {
        // `gameOver` is also set by an ending that was won, until it is seen.
        const lost = save.gameOver === 'deposed' || save.gameOver === 'extinction';
        primaryLabel.textContent = lost ? 'Read the last log' : 'Continue';
        primarySub.textContent = lost ? `${save.siloName || 'Silo 12'} was lost on day ${save.day}`
          : `${save.siloName || 'Silo 12'} · Day ${save.day} · ` +
            `${save.population} resident${save.population === 1 ? '' : 's'}`;
        primarySub.hidden = false;
        fresh.hidden = false;
        fresh.disabled = false;
      } else {
        primaryLabel.textContent = 'New silo';
        primarySub.textContent =
          `${BAL.citizens.startPopulation} people, ${BAL.silo.startExcavatedFloors} of ${BAL.silo.totalFloors} levels lit.`;
        primarySub.hidden = false;
        fresh.hidden = true;
      }
      restoreMenu();
      primary.disabled = false;
      primary.focus?.();
    },

    /** There is a save here this version cannot open. `another` is whether it could open one. */
    setKept(onExport, another) {
      kept.replaceChildren(
        el('div.title-confirm-a', `${another ? 'Another save' : 'Your silo'} could not be opened by this version. It has been kept.`),
        button('Export', { onclick: onExport })
      );
      kept.hidden = false;
      root.classList.add('is-full');
    },

    setReducedMotion(on) {
      state.settings.reducedMotion = !!on;
      dirty = true;
      writeReducedMotionHint(!!on);
    },

    /**
     * Hold the descent on one level, or `null` to let it fall again. For
     * screenshots and for anything that needs a frame it can compare: the
     * scroll is otherwise a function of the wall clock and never repeats.
     */
    park(floorN) {
      parked = floorN == null ? null : Math.max(1, Math.min(TOTAL, floorN));
      dirty = true;
    },

    /** Which levels are on the glass right now, as the counter reads them. */
    inView: levelsInView,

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
      window.removeEventListener('resize', onResize);
      window.removeEventListener('orientationchange', onResize);
      const instant = state.settings.reducedMotion;
      root.classList.add('is-out');
      return new Promise((res) => {
        const done = () => {
          root.remove();
          res();
        };
        if (instant) done();
        else setTimeout(done, 320);
      });
    },
  };
}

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

/**
 * A hundred and forty-four levels of somewhere.
 *
 * Built to be read on the way past rather than to be played: the head of the
 * silo is dense and lit, the middle thins out, and the bottom is mostly shut
 * doors with the occasional light still burning in them. That gradient is the
 * whole argument the screen is making: it gets deeper, and it gets darker,
 * and there are still people down there.
 */
function buildSilo() {
  const rnd = seeded(0xdeb9a7e5);
  const floors = [];
  const rooms = {};
  const citizens = {};
  const citizenIds = [];
  let nextRoom = 1;
  let nextCitizen = 1;

  for (let n = 1; n <= TOTAL; n++) {
    const d = (n - 1) / (TOTAL - 1);
    // Eased rather than linear. A straight ramp had the first screenful
    // already halfway to derelict, and the head of the silo is the part that
    // has to look inhabited: it is what is behind the name, in the three
    // seconds most people give a title screen.
    const e = Math.pow(d, 0.75);
    // Sealed levels: none at the top, common at the bottom. Floor 144 is
    // always dug so the shaft is drawn the whole way down.
    const sealChance = n <= 8 || n === TOTAL ? 0 : Math.min(0.5, Math.max(0, e - 0.08) * 0.62);
    const excavated = rnd() >= sealChance;
    const floor = {
      excavated,
      slots: new Array(SLOTS).fill(null),
      shored: true,
      integrity: 100,
      dugOnDay: 0,
    };
    floors.push(floor);
    if (!excavated) continue;

    // Dug, and nothing on it. Rhythm: a run of built floors reads as a silo,
    // an unbroken column of them reads as a wall of machinery.
    if (n > 6 && rnd() < 0.06 + e * 0.26) continue;

    const fill = 0.76 - e * 0.48;
    const litChance = 0.72 - e * 0.6;
    // Every so often, deep down, one room that is definitely still running.
    // An unbroken hundred floors of dark is a ruin; this is an inhabited silo.
    const beacon = n > 60 && n % 13 === 0;

    let slot = 0;
    while (slot < SLOTS) {
      if (rnd() > fill) {
        slot += 1;
        continue;
      }
      const type = pickType(rnd, d);
      const def = getRoom(type);
      const width = Math.min(def.width || 1, SLOTS - slot);
      const lit = beacon && slot === 0 ? true : rnd() < litChance;
      const id = String(nextRoom++);
      const room = {
        id,
        type,
        floor: n,
        slot,
        width,
        level: 1 + (rnd() < 0.25 ? 1 : 0) + (rnd() < 0.08 ? 1 : 0),
        condition: lit ? 70 + rnd() * 30 : 30 + rnd() * 55,
        staff: [],
        powered: lit,
        contaminated: false,
        buildingUntilCycle: -1, // this screen's clock stands at -1
        upgradingUntilCycle: -1,
      };
      rooms[id] = room;
      for (let s = slot; s < slot + width; s++) floor.slots[s] = id;
      slot += width;

      // Crew for the rooms that are running, so the lights have somebody in
      // them. `roomCapability` reads these, and a room with nobody at the post
      // draws as a dark shell however much power it has.
      if (lit && def.staff) {
        const crew = 2 + Math.floor(rnd() * Math.min(3, width * 2));
        for (let i = 0; i < crew; i++) {
          const c = makePerson(nextCitizen++, rnd, {
            status: 'working',
            job: { roomId: id, skill: def.staff.skill },
            skill: def.staff.skill,
          });
          citizens[c.id] = c;
          citizenIds.push(c.id);
          room.staff.push(c.id);
        }
      }
    }
  }

  // Everybody who is not on shift. `idleFloor` deals them across every floor
  // with a bed or a canteen on it, which is why those were scattered up there
  // rather than stacked at the top.
  // A few, or the canteen at the top is a crush.
  const offShift = Math.round(citizenIds.length * 0.3);
  for (let i = 0; i < offShift; i++) {
    const c = makePerson(nextCitizen++, rnd, { status: 'idle', job: null });
    citizens[c.id] = c;
    citizenIds.push(c.id);
  }

  return {
    meta: { siloName: 'Silo 12', seed: 0, gameOver: null },
    // Cycle -1 and not 0: the render layer keeps two caches keyed on the cycle
    // number, and a real silo opens on cycle 0. Sharing it would hand the game
    // this screen's bed and canteen floors on its first frame.
    clock: { tick: 3, cycle: -1, shift: 6, day: 1, year: 0 }, // early evening, and fine
    settings: { reducedMotion: false },
    ui: { selectedRoom: null, cameraFloor: 1 },
    silo: { floors, rooms, nextRoomId: nextRoom, powerPriority: [], excavating: null, shoring: {} },
    citizens,
    citizenIds,
    world: {},
    resources: {},
    flows: {},
  };
}

/**
 * What tends to be on a level, by how far down it is.
 *
 * Weighted by repetition, and weighted warm on purpose. Sodium amber is what
 * an ordinary running room looks like in this game; verdigris belongs to the
 * few rooms that grow or mend things, and a silo drawn mostly out of clinics
 * and hydroponics racks comes out green, which is the wrong silo.
 */
const BANDS = [
  {
    to: 0.06,
    types: ['airlock', 'suit_bay', 'sheriffs_office', 'radio_room', 'residences', 'cafeteria',
      'storage_depot', 'schoolhouse'],
  },
  {
    to: 0.2,
    types: ['residences', 'residences', 'residences', 'cafeteria', 'cafeteria', 'workshop',
      'schoolhouse', 'storage_depot', 'sheriffs_office', 'recycling', 'clinic', 'hydroponics',
      'generator_hall', 'water_reclaimer'],
  },
  {
    to: 0.5,
    types: ['residences', 'residences', 'workshop', 'workshop', 'recycling', 'foundry',
      'storage_depot', 'storage_depot', 'barracks', 'armory', 'training_yard', 'cafeteria',
      'maintenance_bay', 'munitions', 'air_filtration', 'hydroponics'],
  },
  {
    to: 0.78,
    types: ['foundry', 'foundry', 'recycling', 'heat_exchange', 'storage_depot', 'storage_depot',
      'maintenance_bay', 'maintenance_bay', 'munitions', 'barracks', 'holding_cells', 'workshop',
      'reactor'],
  },
  {
    to: 1.01,
    types: ['deep_mine', 'deep_mine', 'deep_mine', 'heat_exchange', 'storage_depot',
      'storage_depot', 'maintenance_bay', 'maintenance_bay', 'foundry', 'reactor'],
  },
];

function pickType(rnd, d) {
  const band = BANDS.find((b) => d <= b.to) || BANDS[BANDS.length - 1];
  const list = band.types.filter((t) => ROOMS[t]);
  return list[Math.floor(rnd() * list.length)] || 'storage_depot';
}

/**
 * The fields the render layer actually reads off a citizen, and nothing else.
 *
 * Deliberately not `makeCitizen`: that rolls a name, seven skills, five stats
 * and traits for every one of a few hundred people, all of which are for
 * screens this one never opens. What they look like comes from the seed.
 */
function makePerson(id, rnd, { status, job, skill }) {
  const r = rnd();
  const age = status === 'working'
    ? 19 + rnd() * 42
    : r < 0.17
      ? 4 + rnd() * 12
      : r < 0.29
        ? 58 + rnd() * 24
        : 18 + rnd() * 38;
  return {
    id,
    portraitSeed: Math.floor(rnd() * 4294967296),
    gender: rnd() < 0.5 ? 'm' : 'f',
    age,
    status,
    job,
    squadId: null,
    health: 72 + rnd() * 28,
    vitality: 70 + rnd() * 30,
    morale: 50 + rnd() * 40,
    radiation: 0,
    traits: [],
    skills: skill ? { [skill]: 35 + rnd() * 55 } : {},
    deathTick: null,
    deathSeen: true,
  };
}

const pad3 = (n) => String(n).padStart(3, '0');

/** mulberry32: small, fast, and the same silo every launch. */
function seeded(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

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

export default openTitle;
