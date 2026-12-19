/**
 * floors.js — the cutaway itself.
 *
 * Rooms are lit interiors in a dark shaft, and the unexcavated rock below the
 * last dug floor is drawn as solid darkness. That boundary is the visible
 * frontier of the game — it should always be obvious where the silo stops.
 *
 * Room interiors come out of the atlas, one fixture per bay, so a three-wide
 * room reads as three machines rather than one stretched one. The shapes,
 * lighting and category colouring underneath are what a room falls back to
 * when the atlas has not loaded or has no frame for that type — see
 * `missingRoomArt()` for which types those are.
 */

import { BAL } from '../config/balance.js';
import { getRoom } from '../data/rooms.js';
import { suitsSection } from '../data/sections.js';
import { roomCapability } from '../sim/economy.js';
import { PALETTE, SLOT_W, FLOOR_H, SLOTS, WORLD_W } from './canvas.js';
import * as sprites from './sprites.js';

const GAP = 2; // gutter between a room and the floor shell

/** Category → interior tint. Sodium does the ordinary work; toxin is reserved. */
const CATEGORY_TINT = {
  life: 'verdigris',
  production: 'sodium',
  civic: 'sodium',
  security: 'rust',
  science: 'verdigris',
  surface: 'sodium',
  storage: 'concreteLit',
};

export function drawShaft(ctx, state, range, cam) {
  // The dug column: slightly lighter than the void so the silo reads as a
  // shape even where no rooms are built.
  const lastDug = lastExcavatedFloor(state);
  ctx.fillStyle = PALETTE.concreteDeeper;
  ctx.fillRect(-8, (range.from - 1) * FLOOR_H, WORLD_W + 16, (range.to - range.from + 2) * FLOOR_H);

  ctx.fillStyle = PALETTE.concreteDeep;
  const dugTop = 0;
  const dugBottom = lastDug * FLOOR_H;
  const visTop = Math.max(dugTop, (range.from - 1) * FLOOR_H);
  const visBottom = Math.min(dugBottom, range.to * FLOOR_H);
  if (visBottom > visTop) ctx.fillRect(-6, visTop, WORLD_W + 12, visBottom - visTop);

  // The void behind the stair, so the shaft has a back wall to be cut into
  // rather than floating over whatever room is behind it. The stair itself is
  // drawn after the rooms — see `drawStair`.
  if (visBottom > visTop) {
    ctx.fillStyle = PALETTE.concreteDeeper;
    ctx.fillRect(stairLeft(), visTop, BAL.render.stairWidth, visBottom - visTop);
  }
}

/**
 * What is over it.
 *
 * A strip of the outside along the top of the building, because a silo whose
 * roof is the edge of the canvas is not under anything. The hatch everybody
 * talks about is on it, with a light over it that somebody keeps changing.
 */
export function drawSurface(ctx, state, cam) {
  if ((cam._drawnCamY ?? cam.camY) >= 0) return;
  const top = -FLOOR_H * 2.4;
  ctx.fillStyle = '#24221c';
  ctx.fillRect(-WORLD_W, top, WORLD_W * 3, -top);
  const sky = sprites.frame('skyline');
  if (sky) {
    // Half size, because it is a long way off.
    const w = sky.w / 2;
    const h = sky.h / 2;
    for (let x = -w; x < WORLD_W + w; x += w) sprites.draw(ctx, 'skyline', x, -h - 3, w, h);
    ctx.fillStyle = 'rgba(30, 24, 16, 0.45)';
    ctx.fillRect(-WORLD_W, top, WORLD_W * 3, -top);
  }
  // Ground, then the cap of the silo itself.
  ctx.fillStyle = '#3a332a';
  ctx.fillRect(-WORLD_W, -6, WORLD_W * 3, 6);
  ctx.fillStyle = '#4d453a';
  ctx.fillRect(-WORLD_W, -6, WORLD_W * 3, 1);
  ctx.fillStyle = PALETTE.concrete;
  ctx.fillRect(-4, -3, WORLD_W + 8, 3);
  // The hatch, over the stair.
  const m = stairX();
  ctx.fillStyle = '#59646a';
  ctx.fillRect(m - 13, -13, 26, 8);
  ctx.fillStyle = '#79848a';
  ctx.fillRect(m - 11, -16, 22, 3);
  ctx.fillRect(m - 2, -19, 4, 3);
  ctx.fillStyle = '#2b3134';
  ctx.fillRect(m - 13, -6, 26, 1);
  const on = state.settings.reducedMotion || Math.sin((cam.time || 0) / 900) > -0.55;
  ctx.fillStyle = on ? PALETTE.sodium : '#5a4420';
  ctx.fillRect(m + 16, -15, 2, 2);
  ctx.fillStyle = '#59646a';
  ctx.fillRect(m + 16, -13, 1, 8);
  if (on) {
    const g = ctx.createRadialGradient(m + 17, -14, 0.5, m + 17, -14, 18);
    g.addColorStop(0, 'rgba(232, 163, 61, 0.4)');
    g.addColorStop(1, 'rgba(232, 163, 61, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(m - 2, -33, 38, 33);
  }
}

/** Where the shaft starts, in world units. Between slot 2 and slot 3. */
export function stairLeft() {
  return Math.round(WORLD_W / 2 - BAL.render.stairWidth / 2);
}

/** The centre line people walk down. */
export function stairX() {
  return stairLeft() + BAL.render.stairWidth / 2;
}

/**
 * The great stair.
 *
 * Drawn *over* the rooms, and that is the whole of what makes it read as
 * architecture. It used to be six translucent pixels behind them, which meant
 * that on any floor with a room across the middle — most floors — it was not
 * there at all, and where it was visible it read as a scratch on the glass.
 * A stairwell in a cutaway is a shaft the floors open onto; it occludes what
 * it passes, the way the real thing would.
 *
 * Switchbacks rather than a spiral. A spiral seen side-on needs more pixels
 * across than a 22-unit shaft has, and what it degrades into at this size is
 * noise; alternating flights read as stairs immediately. Which way a flight
 * leans is decided by the floor number, so the zigzag is continuous down the
 * whole silo rather than random per floor.
 *
 * Only across dug floors: the stair does not exist in rock nobody has cut yet,
 * and drawing it there would say the silo is deeper than it is.
 */
export function drawStair(ctx, state, range) {
  const R = BAL.render;
  const left = stairLeft();
  const w = R.stairWidth;
  const lastDug = lastExcavatedFloor(state);
  const from = Math.max(1, range.from);
  const to = Math.min(lastDug, range.to);
  if (to < from) return;

  const top = (from - 1) * FLOOR_H;
  const height = (to - from + 1) * FLOOR_H;

  // Opaque, and that is the point. The first version of this drew two
  // translucent walls over the rooms and the room art carried on between them,
  // so the whole thing read as a pair of scratches on the glass — which is
  // exactly what the six-pixel bar it replaced looked like. A shaft is a hole
  // through the building. It has to be dark inside and it has to cover what it
  // passes in front of.
  ctx.fillStyle = PALETTE.concreteDeeper;
  ctx.fillRect(left, top, w, height);
  ctx.fillStyle = PALETTE.concrete;
  ctx.fillRect(left, top, 1, height);
  ctx.fillRect(left + w - 1, top, 1, height);

  const steps = R.stairStepsPerFlight;
  const rise = FLOOR_H / steps;
  const run = (w - 6) / steps;
  for (let n = from; n <= to; n++) {
    const fTop = (n - 1) * FLOOR_H;
    // The flight: `stairStepsPerFlight` treads crossing the shaft. Even floors
    // lean one way and odd floors the other, so it switches back at every
    // landing the way a real stairwell does, and the zigzag is continuous down
    // the whole silo rather than random per floor.
    const leftward = n % 2 === 0;
    for (let i = 0; i < steps; i++) {
      const y = Math.round(fTop + i * rise);
      const x = leftward
        ? Math.round(left + 3 + (steps - 1 - i) * run)
        : Math.round(left + 3 + i * run);
      const tread = Math.max(3, Math.round(run) + 1);
      // The tread, then the riser under its leading edge — two tones, because
      // a single line of one colour at this size reads as a dash rather than
      // as a step.
      ctx.fillStyle = PALETTE.concreteLit;
      ctx.fillRect(x, y, tread, 1);
      ctx.fillStyle = withAlpha(PALETTE.concrete, 0.9);
      ctx.fillRect(leftward ? x : x + tread - 1, y, 1, Math.round(rise));
    }
    // The landing, which is what the floor's corridor actually opens onto.
    ctx.fillStyle = PALETTE.concreteLit;
    ctx.fillRect(left + 1, Math.round(fTop + FLOOR_H) - 2, w - 2, 1);
  }
}

export function drawFloor(ctx, floor, n, cam) {
  const y = (n - 1) * FLOOR_H;

  if (!floor.excavated) {
    // A sealed level, and it has to read as sealed rather than as nothing.
    //
    // This was a single hairline at 14% alpha, which was right when eight
    // undug floors sat below the player. There are now a hundred and thirty
    // eight, and at that count a hairline is not a closed door, it is void —
    // the silo appeared to simply stop a few floors down. So: a face slightly
    // above the black of the shaft, a lintel line, and the seam of the door
    // itself down the middle. Quiet enough that a hundred of them stacked do
    // not compete with the lit silo above; present enough to say there is
    // something there and it is shut.
    ctx.fillStyle = withAlpha(PALETTE.concrete, 0.09);
    ctx.fillRect(0, y + 1, WORLD_W, FLOOR_H - 2);
    ctx.fillStyle = withAlpha(PALETTE.concrete, 0.22);
    ctx.fillRect(0, y + FLOOR_H - 1, WORLD_W, 1);
    const mid = Math.round(WORLD_W / 2);
    ctx.fillStyle = withAlpha(PALETTE.concrete, 0.3);
    ctx.fillRect(mid - 1, y + 6, 2, FLOOR_H - 13);
    return;
  }

  // Floor plate.
  ctx.fillStyle = PALETTE.concrete;
  ctx.fillRect(0, y + FLOOR_H - 3, WORLD_W, 3);

  // Empty slots read as dark bays, so open space is legible as buildable.
  for (let s = 0; s < SLOTS; s++) {
    if (floor.slots[s] != null) continue;
    ctx.fillStyle = withAlpha(PALETTE.concreteDeeper, 0.85);
    ctx.fillRect(s * SLOT_W + GAP, y + GAP, SLOT_W - GAP * 2, FLOOR_H - 3 - GAP * 2);
  }

  // What the rock is doing to this floor, read straight off its integrity.
  //
  // It used to be one bit — shored or not — which drew the same mark on a
  // floor with two hundred days in it as on one about to come down. The
  // standing order names a floor number; this is what makes that number
  // findable by scrolling, so the hatching thickens as the floor runs down and
  // goes solid once the shoring has actually failed.
  if (n >= BAL.silo.excavation.shoringRequiredBelowFloor) {
    const S = BAL.silo.strain;
    const integrity = Number.isFinite(floor.integrity) ? floor.integrity : 100;
    const gone = !floor.shored;
    if (gone || integrity < S.warnBelow) {
      const t = gone ? 1 : Math.min(1, (S.warnBelow - integrity) / S.warnBelow);
      ctx.fillStyle = withAlpha(PALETTE.rust, 0.4 + 0.6 * t);
      const step = gone ? 12 : 24;
      const dash = gone ? 10 : 8;
      for (let x = 4; x < WORLD_W; x += step) ctx.fillRect(x, y + 1, dash, gone ? 2 : 1);
    }
  }
}

export function drawRoom(ctx, room, state, cam, flicker) {
  const def = getRoom(room.type);
  if (!def) return;
  const x = room.slot * SLOT_W + GAP;
  const y = (room.floor - 1) * FLOOR_H + GAP;
  const w = room.width * SLOT_W - GAP * 2;
  const h = FLOOR_H - 3 - GAP * 2;

  const cap = roomCapability(state, room);
  const running = room.powered && cap > 0;
  const building = room.buildingUntilCycle > state.clock.cycle;

  // Interior. Lit rooms glow; dark rooms are just a shell.
  const tintKey = CATEGORY_TINT[def.category] || 'sodium';
  const tint = PALETTE[tintKey] || PALETTE.sodium;

  if (room.found) { drawDerelict(ctx, room, def, x, y, w, h, state, cam); return; }

  ctx.fillStyle = running ? mix(PALETTE.concreteDeeper, tint, 0.16 * flicker) : PALETTE.concreteDeeper;
  ctx.fillRect(x, y, w, h);

  // Floor of the room + a light bar along the ceiling.
  if (running) {
    ctx.fillStyle = withAlpha(tint, 0.55 * flicker);
    ctx.fillRect(x + 2, y + 1, w - 4, 1);
    ctx.fillStyle = withAlpha(tint, 0.1 * flicker);
    ctx.fillRect(x + 1, y + 2, w - 2, 4);
  }

  // Atlas fixture if we have one, procedural blocks if we don't. The game
  // must never fail to draw a room because an image didn't load.
  if (!drawFixture(ctx, room, def, x, y, w, h, running)) {
    drawPlaceholderContents(ctx, room, def, x, y, w, h, running ? tint : PALETTE.concrete);
  }

  // Shell.
  ctx.strokeStyle = running ? withAlpha(tint, 0.45) : withAlpha(PALETTE.concrete, 0.9);
  ctx.lineWidth = 1;
  ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);

  // ---- status marks. Every alert has a shape, never colour alone. ------
  const marks = [];
  if (building) marks.push({ glyph: '▤', color: PALETTE.sodium });
  else if (!room.powered) marks.push({ glyph: '✕', color: PALETTE.rust });
  else if (def.staff && room.staff.length === 0) marks.push({ glyph: '○', color: PALETTE.sodium });
  if (room.condition < BAL.silo.condition.penaltyBelow) {
    marks.push({ glyph: '▲', color: PALETTE.rust });
  }
  if (room.contaminated) marks.push({ glyph: '☣', color: PALETTE.toxin });

  ctx.font = '8px monospace';
  ctx.textBaseline = 'top';
  let mx = x + w - 8;
  // Close up, overlay.js says the same thing in words.
  const spelled = cam?.fx && cam.scale >= BAL.feel.tagScale;
  for (const m of spelled ? [] : marks) {
    ctx.fillStyle = m.color;
    ctx.fillText(m.glyph, mx, y + 2);
    mx -= 9;
  }

  // Condition bar along the bottom edge — always visible, never a tooltip.
  if (room.condition < BAL.silo.condition.start - 1) {
    const pct = room.condition / BAL.silo.condition.start;
    ctx.fillStyle = withAlpha(PALETTE.concrete, 0.8);
    ctx.fillRect(x + 1, y + h - 2, w - 2, 1);
    ctx.fillStyle = pct < 0.4 ? PALETTE.rust : withAlpha(PALETTE.bone, 0.45);
    ctx.fillRect(x + 1, y + h - 2, (w - 2) * pct, 1);
  }

  // Selection bracket.
  if (state.ui.selectedRoom === room.id) {
    ctx.strokeStyle = PALETTE.sodium;
    ctx.lineWidth = 1;
    ctx.strokeRect(x - 1.5, y - 1.5, w + 3, h + 3);
  }
}

/**
 * A room nobody has been in for forty years.
 *
 * It has to read as three things at a glance: what it was, that it is dead,
 * and that it could be otherwise. So the machine is there in silhouette, the
 * air in front of it is cold, and there is one emergency lamp still turning
 * over in the corner, because something down here has kept a trickle.
 */
function drawDerelict(ctx, room, def, x, y, w, h, state, cam) {
  ctx.fillStyle = '#121517';
  ctx.fillRect(x, y, w, h);
  if (sprites.isLoaded()) {
    const name = fixtureAtLevel(def.id, room.level);
    if (sprites.frame(name)) {
      const bayW = w / room.width;
      ctx.save();
      ctx.globalAlpha = 0.34;
      for (let i = 0; i < room.width; i++) sprites.draw(ctx, name, x + i * bayW, y, bayW, h);
      ctx.restore();
    }
  }
  ctx.fillStyle = 'rgba(14, 22, 30, 0.42)';
  ctx.fillRect(x, y, w, h);

  // What has come off the ceiling since.
  const seed = hash(`${room.floor}:${room.slot}`);
  for (let i = 0; i < 5 * room.width; i++) {
    const rx = rand(seed + i * 131);
    const rs = rand(seed + i * 977);
    ctx.fillStyle = withAlpha(PALETTE.concrete, 0.5 + rs * 0.4);
    ctx.fillRect(Math.round(x + 2 + rx * (w - 6)), y + h - 1 - (rs > 0.75 ? 2 : 1), rs > 0.6 ? 3 : 2, rs > 0.75 ? 2 : 1);
  }

  const still = state.settings?.reducedMotion;
  const t = (cam?.time || 0) / 1000;
  const beat = still ? 0.6 : Math.max(0, Math.sin(t * 2.1 + (seed % 7)));
  const lx = x + (seed % 2 ? 6 : w - 6);
  const glow = ctx.createRadialGradient?.(lx, y + 3, 1, lx, y + 3, 30);
  if (glow) {
    glow.addColorStop(0, `rgba(196, 70, 38, ${0.42 * beat + 0.06})`);
    glow.addColorStop(1, 'rgba(196, 70, 38, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(x, y, w, h);
  }
  ctx.fillStyle = beat > 0.3 ? '#e0623a' : '#5a2818';
  ctx.fillRect(Math.round(lx) - 2, y + 1, 4, 2);

  ctx.strokeStyle = withAlpha(PALETTE.concrete, 0.8);
  ctx.lineWidth = 1;
  ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
  if (state.ui.selectedRoom === room.id) {
    ctx.strokeStyle = PALETTE.sodium;
    ctx.strokeRect(x - 1.5, y - 1.5, w + 3, h + 3);
  }
}

// --------------------------------------------------------------- the doors ---

let sealArt = null;

/**
 * The bulkhead, drawn once into a strip and stamped a hundred and forty times.
 *
 * Three of them, so a column of sealed levels is a building with doors in it
 * and not wallpaper. Everything is on the pixel grid the rooms are on.
 */
function sealTexture(n) {
  if (typeof document === 'undefined') return null;
  if (!sealArt) {
    sealArt = [0, 1, 2].map((v) => {
      const c = document.createElement('canvas');
      c.width = WORLD_W;
      c.height = FLOOR_H;
      const g = c.getContext('2d');
      const px = (col, x, y, w, h) => { g.fillStyle = col; g.fillRect(x, y, w, h); };
      px('#272d30', 0, 0, WORLD_W, FLOOR_H);
      for (let x = 0; x < WORLD_W; x += 48) {
        px('#2c3336', x + 2, 6, 44, FLOOR_H - 13);
        px('#394145', x + 2, 6, 44, 1);
        px('#1b1f21', x, 0, 1, FLOOR_H);
        px('#343c40', x + 1, 0, 1, FLOOR_H);
        // Bracing, one lean per plate.
        for (let i = 0; i < 24; i++) px('#23292b', x + 12 + (((x / 48) + v) % 2 ? i : 23 - i), 8 + i, 2, 1);
      }
      for (const y of [0, FLOOR_H - 7]) {
        px('#353d41', 0, y, WORLD_W, 5);
        px('#465055', 0, y, WORLD_W, 1);
        px('#1b1f21', 0, y + 5, WORLD_W, 1);
        for (let x = 6; x < WORLD_W; x += 12) px('#59646a', x, y + 2, 2, 2);
      }
      // Forty years of one leak.
      for (let i = 0; i < 26; i++) {
        const x = Math.floor(rand(v * 97 + i * 13.7) * WORLD_W);
        const l = 3 + Math.floor(rand(v * 31 + i * 7.3) * 20);
        g.fillStyle = `rgba(150, 74, 40, ${0.14 + rand(i * 3.1 + v) * 0.22})`;
        g.fillRect(x, 5, 1 + (i % 2), l);
      }
      // The door: chevrons either side of the seam, and the wheel across it.
      const m = WORLD_W / 2;
      px('#1d2123', m - 34, 5, 68, FLOOR_H - 11);
      for (let y = 5; y < FLOOR_H - 6; y++) {
        for (let x = 0; x < 10; x++) {
          const on = ((x + y) >> 2) % 2 === 0;
          px(on ? '#a97828' : '#22272a', m - 33 + x, y, 1, 1);
          px(on ? '#a97828' : '#22272a', m + 32 - x, y, 1, 1);
        }
      }
      px('#303739', m - 22, 6, 44, FLOOR_H - 13);
      px('#3f484c', m - 22, 6, 44, 1);
      px('#0c0e0f', m - 1, 5, 2, FLOOR_H - 11);
      for (let a = 0; a < 64; a++) {
        const th = (a / 64) * Math.PI * 2;
        px('#79848a', Math.round(m + Math.cos(th) * 9 - 1), Math.round(18 + Math.sin(th) * 9 - 1), 2, 2);
      }
      for (let i = -8; i <= 8; i++) { px('#5f6a6f', m + i, 17, 1, 2); px('#5f6a6f', m - 1, 18 + i, 2, 1); }
      px('#8f9aa0', m - 2, 16, 4, 4);
      return c;
    });
  }
  return sealArt[(n * 7 + (n >> 2)) % 3];
}

/**
 * A sealed level, or one whose doors are on their way apart.
 *
 * Dimmer the further it is below the last one that is open. The next door is
 * something you could put your hand on; the one ten down is a rumour; and by
 * the bottom of the screen there is only the shaft.
 */
export function drawSeal(ctx, state, n, cam) {
  const floor = state.silo.floors[n - 1];
  const door = cam.fx?.doorway(n);
  if (!floor || (floor.excavated && door == null)) return;
  const art = sealTexture(n);
  if (!art) return;
  const y = (n - 1) * FLOOR_H;
  const half = WORLD_W / 2;
  const off = door == null ? 0 : Math.round(door * (half + 4));
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, y, WORLD_W, FLOOR_H);
  ctx.clip();
  ctx.drawImage(art, 0, 0, half, FLOOR_H, -off, y, half, FLOOR_H);
  ctx.drawImage(art, half, 0, half, FLOOR_H, half + off, y, half, FLOOR_H);
  if (door == null) {
    const below = n - 1 - lastExcavatedFloor(state);
    const busy = state.silo.excavating?.floor === n;
    if (below > 0) {
      ctx.fillStyle = `rgba(10, 12, 13, ${Math.min(0.86, 0.34 + below * 0.13)})`;
      ctx.fillRect(0, y, WORLD_W, FLOOR_H);
    } else if (busy) {
      drawCutter(ctx, y, cam);
    }
  } else if (door < 0.98) {
    // Light through the gap, from this side.
    ctx.fillStyle = `rgba(255, 214, 150, ${0.5 * (1 - door)})`;
    ctx.fillRect(half - off - 1, y, 1, FLOOR_H);
    ctx.fillRect(half + off, y, 1, FLOOR_H);
  }
  ctx.restore();
}

/** Somebody going through the seam with a torch, from the top down. */
function drawCutter(ctx, y, cam) {
  const t = (cam.time || 0) / 1000;
  const m = WORLD_W / 2;
  const at = 7 + ((t * 3) % (FLOOR_H - 16));
  ctx.fillStyle = 'rgba(255, 170, 70, 0.85)';
  ctx.fillRect(m - 1, y + 6, 2, at - 6);
  const g = ctx.createRadialGradient(m, y + at, 0.5, m, y + at, 16 + Math.sin(t * 40) * 2);
  g.addColorStop(0, 'rgba(255, 246, 214, 1)');
  g.addColorStop(0.2, 'rgba(255, 196, 96, 0.8)');
  g.addColorStop(1, 'rgba(255, 150, 40, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(m - 20, y, 40, FLOOR_H);
  if (cam.fx && !cam.fx.reduced && Math.random() < 0.5) {
    cam.fx.bits.push({
      x: m, y: y + at, vx: (Math.random() - 0.5) * 70, vy: -20 - Math.random() * 30, g: 160,
      t: 0, life: 260 + Math.random() * 260, c: 'spark', s: 1,
    });
  }
}

/** The berths: whoever is still under on this level, and the light on each. */
export function drawBerths(ctx, state, n, cam) {
  const floor = state.silo.floors[n - 1];
  const count = floor?.excavated ? floor.sleepers || 0 : 0;
  if (!count) return;
  const base = (n - 1) * FLOOR_H + FLOOR_H - 3;
  const show = Math.min(5, count);
  const step = 11;
  const x0 = WORLD_W - 6 - show * step;
  const t = (cam.time || 0) / 1000;
  for (let i = 0; i < show; i++) {
    const x = x0 + i * step;
    ctx.fillStyle = '#3c474d';
    ctx.fillRect(x, base - 24, 9, 24);
    ctx.fillStyle = '#566168';
    ctx.fillRect(x, base - 24, 9, 1);
    ctx.fillRect(x, base - 24, 1, 24);
    const breath = state.settings.reducedMotion ? 0.7 : 0.6 + 0.3 * Math.sin(t * 1.1 + i * 1.7);
    ctx.fillStyle = `rgba(112, 184, 220, ${breath})`;
    ctx.fillRect(x + 2, base - 21, 5, 11);
    // A face, more or less.
    ctx.fillStyle = 'rgba(34, 54, 66, 0.85)';
    ctx.fillRect(x + 3, base - 19, 3, 3);
    ctx.fillRect(x + 2, base - 15, 5, 5);
    ctx.fillStyle = (Math.floor(t * 2 + i) % 5) ? '#63b59e' : '#1f2b28';
    ctx.fillRect(x + 4, base - 6, 1, 1);
  }
}

/** The dark, wherever it has not been seen off yet. Over the rooms and people. */
export function drawDark(ctx, state, range, cam) {
  const fx = cam.fx;
  if (!fx) return;
  const black = fx.blackout;
  if (black) {
    const beat = fx.reduced ? 0.6 : 0.5 + 0.5 * Math.sin((cam.time || 0) / 700);
    for (let n = range.from; n <= range.to; n++) {
      const l = Math.max(0, Math.min(1, black[n] || 0));
      if (l >= 1) continue;
      const y = (n - 1) * FLOOR_H;
      ctx.fillStyle = `rgba(6, 8, 9, ${(1 - l) * 0.9})`;
      ctx.fillRect(-WORLD_W, y, WORLD_W * 3, FLOOR_H);
      if (l > 0.05 || !state.silo.floors[n - 1]?.excavated) continue;
      for (const lx of [40, 150, 234, 344]) {
        const g = ctx.createRadialGradient(lx, y + 4, 0.5, lx, y + 4, 34);
        g.addColorStop(0, `rgba(200, 62, 34, ${0.16 + 0.3 * beat})`);
        g.addColorStop(1, 'rgba(200, 62, 34, 0)');
        ctx.fillStyle = g;
        ctx.fillRect(lx - 34, y, 68, FLOOR_H);
        ctx.fillStyle = '#e0623a';
        ctx.fillRect(lx - 2, y + 2, 4, 2);
      }
    }
  }
  for (const [id] of fx.wakes) {
    const room = state.silo.rooms[id];
    if (!room || room.floor < range.from || room.floor > range.to) continue;
    const l = fx.roomLight(id);
    const x = room.slot * SLOT_W + GAP;
    const y = (room.floor - 1) * FLOOR_H + GAP;
    const w = room.width * SLOT_W - GAP * 2;
    const h = FLOOR_H - 3 - GAP * 2;
    if (l < 1) {
      ctx.fillStyle = `rgba(6, 8, 9, ${(1 - l) * 0.88})`;
      ctx.fillRect(x, y, w, h);
    } else if (l > 1) {
      ctx.fillStyle = `rgba(255, 224, 160, ${(l - 1) * 1.5})`;
      ctx.fillRect(x, y, w, h);
    }
  }
}

/** Sparks and dust. */
export function drawBits(ctx, cam) {
  for (const b of cam.fx?.bits || []) {
    if (b.t < 0) continue;
    const a = 1 - b.t / b.life;
    ctx.fillStyle = b.c === 'spark' ? `rgba(255, ${Math.round(170 + 70 * a)}, ${Math.round(80 + 100 * a)}, ${a})`
      : `rgba(176, 168, 150, ${a * 0.45})`;
    ctx.fillRect(b.x, b.y, b.s, b.s);
  }
}

/**
 * Which fixture a room of this level draws.
 *
 * Level 1 keeps the bare `room_<id>`, so every save, test and caller that
 * predates levelled art goes on working and a type with no variants baked
 * still draws. Mirrors `tools/art/rooms.mjs:fixtureName` — the renderer cannot
 * import from tools/, so the two agree by test rather than by sharing code
 * (test/atlas.mjs walks every name this can produce against the sheet).
 */
function fixtureAtLevel(id, level) {
  const n = Math.max(1, Math.min(BAL.silo.upgrade.maxLevel, Math.round(level || 1)));
  const name = n === 1 ? `room_${id}` : `room_${id}_l${n}`;
  return sprites.frame(name) ? name : `room_${id}`;
}

/**
 * One atlas fixture per bay, so a three-wide room reads as three machines
 * rather than one stretched one. Dimmed when the room isn't running.
 */
function drawFixture(ctx, room, def, x, y, w, h, running) {
  if (!sprites.isLoaded()) return false;
  // The room at its level. An upgraded room used to draw the same picture as a
  // new one and the only thing that changed was the pips below — six pixels for
  // the main thing a mid-game silo does. The sheet carries five fixtures per
  // type now; `tools/art/rooms.mjs:upgradeLayer` is what the extra plant is.
  //
  // Falls back to the bare name, which is level 1's, so a room type whose
  // variants have not been baked still draws rather than vanishing.
  const name = fixtureAtLevel(def.id, room.level);
  if (!sprites.frame(name)) return false;
  const bayW = w / room.width;
  ctx.save();
  ctx.globalAlpha = running ? 1 : 0.45;
  for (let i = 0; i < room.width; i++) {
    sprites.draw(ctx, name, x + i * bayW, y, bayW, h);
  }
  ctx.restore();
  // Upgrade pips stay: level has to be readable without opening the room.
  ctx.fillStyle = withAlpha(PALETTE.bone, 0.6);
  for (let i = 0; i < room.level; i++) ctx.fillRect(x + 3 + i * 3, y + h - 5, 2, 2);
  return true;
}

/**
 * Deterministic block shapes per room type — the same room always looks the
 * same, so the player learns to recognise floors by silhouette.
 */
function drawPlaceholderContents(ctx, room, def, x, y, w, h, tint) {
  const seed = hash(def.id);
  const baseY = y + h - 3;
  const count = Math.min(room.width * 3, 9);
  ctx.fillStyle = withAlpha(tint, 0.5);
  for (let i = 0; i < count; i++) {
    const r = rand(seed + i * 977);
    const bw = 3 + Math.floor(r * 5);
    const bh = 3 + Math.floor(rand(seed + i * 131) * (h - 8));
    const bx = x + 3 + Math.floor((i / count) * (w - 8)) + Math.floor(rand(seed + i * 31) * 3);
    ctx.fillRect(bx, baseY - bh, bw, bh);
  }
  // Upgrade pips: level shown as marks along the top-left, readable at a glance.
  ctx.fillStyle = withAlpha(PALETTE.bone, 0.55);
  for (let i = 0; i < room.level; i++) ctx.fillRect(x + 3 + i * 3, y + h - 5, 2, 2);
}

/**
 * Placement mode: where the chosen building could go, ranked.
 *
 * This used to light every legal bay identically. On the first morning that is
 * twenty-four amber boxes across six floors, of which exactly one — the bay
 * that would merge into the room beside it — is a different decision from the
 * other twenty-three. Twenty-four equal targets is not a choice, and the one
 * that mattered was drawn as a 2px bar between 2px corner ticks in the same
 * colour, so it was not even visible.
 *
 * So the bays are ranked, and only the ranked ones are drawn as targets:
 *
 *   merge      the bay that joins an identical neighbour into a wider unit.
 *              Wider units make more per slot and draw less power per slot, so
 *              this is the only bay that is genuinely better than its
 *              neighbours. Drawn as a bracket around *both* bays with an arrow
 *              into the neighbour: two things becoming one, not a bar.
 *   suggested  one plain bay per floor near the camera, so every floor with
 *              room on it offers somewhere to tap without offering six.
 *   free       everything else. Still legal, still tappable, drawn as an empty
 *              bay with a hairline instead of as a target competing for the eye.
 *
 * The rest of the silo is washed back so the targets are the brightest things
 * on the screen. Sodium amber throughout: toxin green means radiation in this
 * game and nothing else.
 */
export function drawPlacement(ctx, mode, range, cam, pulse) {
  const P = BAL.render.placement;
  const W = BAL.wayfinding.placement;

  // Wash. Drawn wider and taller than the viewport so a mid-drag camera never
  // shows an un-dimmed strip at the edge.
  const top = cam.camY - FLOOR_H;
  const height = cam.viewWorldH() + FLOOR_H * 2;
  ctx.fillStyle = withAlpha(PALETTE.concreteDeeper, P.washAlpha);
  ctx.fillRect(-WORLD_W, top, WORLD_W * 3, height);

  const state = cam.state;
  const focus = cameraFloor(cam);
  const fill = P.fillAlpha + P.fillPulse * pulse;
  // What is being placed, so a level the builders fitted for it can say so.
  const placing = getRoom(mode.typeId);

  for (let n = range.from; n <= range.to; n++) {
    const slots = mode.bays.get(n);
    if (!slots) continue;
    const y = (n - 1) * FLOOR_H + GAP;
    const h = FLOOR_H - 3 - GAP * 2;
    const suggested = suggestedSlots(state, n, slots, focus, W, placing);

    for (const [slot, mergeSide] of slots) {
      const x = slot * SLOT_W + GAP;
      const w = SLOT_W - GAP * 2;

      // ---- a free bay nobody is pointing at ------------------------------
      if (!mergeSide && !suggested.has(slot)) {
        ctx.fillStyle = withAlpha(PALETTE.sodium, W.quietFill);
        ctx.fillRect(x, y, w, h);
        ctx.strokeStyle = withAlpha(PALETTE.sodium, W.quietEdge);
        ctx.lineWidth = 1;
        ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
        continue;
      }

      ctx.fillStyle = withAlpha(PALETTE.sodium, mergeSide ? fill + W.mergeFill : fill);
      ctx.fillRect(x, y, w, h);
      ctx.strokeStyle = withAlpha(PALETTE.sodium, mergeSide ? W.mergeEdge : P.edgeAlpha);
      ctx.lineWidth = 1;
      ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);

      // Corner ticks, 2px thick — the part that survives being scaled down.
      ctx.fillStyle = PALETTE.sodium;
      const b = P.bracket;
      for (const [cx, cy, sx, sy] of [
        [x, y, 1, 1],
        [x + w, y, -1, 1],
        [x, y + h, 1, -1],
        [x + w, y + h, -1, -1],
      ]) {
        ctx.fillRect(sx > 0 ? cx : cx - b, sy > 0 ? cy : cy - 2, b, 2);
        ctx.fillRect(sx > 0 ? cx : cx - 2, sy > 0 ? cy : cy - b, 2, b);
      }

      if (mergeSide) drawMerge(ctx, state, n, slot, mergeSide, y, h);
      else {
        // A plus in the middle: "something goes here".
        const mx = x + w / 2;
        const my = y + h / 2;
        ctx.fillRect(mx - 5, my - 1, 10, 2);
        ctx.fillRect(mx - 1, my - 5, 2, 10);
      }
    }
  }
}

/** Whichever floor is in the middle of the viewport right now. */
function cameraFloor(cam) {
  return Math.round((cam.camY + cam.viewWorldH() / 2) / FLOOR_H) + 1;
}

/**
 * The one plain bay per floor worth pointing at — or none, on a floor the
 * camera is nowhere near.
 *
 * A bay beside something already built is preferred over one out on its own:
 * it keeps a floor contiguous, which is what leaves a clean run of empty bays
 * for the next thing and what makes a future merge possible at all. Floors
 * that already carry a merge target are left alone — the merge is the answer
 * on that floor and a second bright box beside it is just noise.
 */
function suggestedSlots(state, n, slots, focus, W, placing) {
  const out = new Set();
  // A floor with a merge on it has its answer already, and a second bright box
  // beside the merge only competes with it.
  for (const side of slots.values()) if (side) return out;

  // A level the builders fitted for this kind of work IS the answer to "where"
  // — cheaper to build on and able to carry a fourth bay — so every free bay on
  // one is lit rather than the single one the contiguity heuristic below would
  // pick. See data/sections.js.
  if (placing && suitsSection(n, placing)) return new Set(slots.keys());

  const floor = state.silo.floors[n - 1];
  const adjacent = [...slots.keys()].filter(
    (s) => floor?.slots?.[s - 1] != null || floor?.slots?.[s + 1] != null
  );
  // Beside something already standing, on any floor that has something
  // standing; otherwise the first bay of a floor the player is actually
  // looking at. Bare rock eleven floors away offers nothing, which is correct:
  // one empty bay down there is exactly as good as the next thirty.
  const pool = adjacent.length
    ? adjacent
    : Math.abs(n - focus) <= W.suggestFloorRadius
      ? [...slots.keys()]
      : [];
  for (const slot of [...pool].sort((a, b) => a - b).slice(0, W.suggestedPerFloor)) out.add(slot);
  return out;
}

/**
 * What a merge actually does, drawn: a bracket around the bay *and* the room
 * it would join, and an arrow pointing through the wall between them.
 *
 * The old drawing was a two-pixel bar against one edge, between two-pixel
 * corner ticks in the same colour, on a bay the same size and brightness as
 * seventy-three others. Nothing about it said "these two become one unit".
 */
function drawMerge(ctx, state, n, slot, side, y, h) {
  const floor = state.silo.floors[n - 1];
  const neighbour = state.silo.rooms[floor?.slots?.[slot + side]];
  const from = neighbour ? Math.min(slot, neighbour.slot) : Math.min(slot, slot + side);
  const to = neighbour
    ? Math.max(slot + 1, neighbour.slot + neighbour.width)
    : Math.max(slot + 1, slot + side + 1);

  const bx = from * SLOT_W + GAP;
  const bw = (to - from) * SLOT_W - GAP * 2;
  const my = y + h / 2;

  // The unit the merge would produce, bracketed top and bottom.
  ctx.fillStyle = PALETTE.sodium;
  ctx.fillRect(bx - 2, y - 3, bw + 4, 2);
  ctx.fillRect(bx - 2, y + h + 1, bw + 4, 2);
  ctx.fillRect(bx - 2, y - 3, 2, 5);
  ctx.fillRect(bx + bw, y - 3, 2, 5);
  ctx.fillRect(bx - 2, y + h - 1, 2, 5);
  ctx.fillRect(bx + bw, y + h - 1, 2, 5);

  // An arrow through the wall it joins through, pointing at the neighbour.
  const x = slot * SLOT_W + GAP;
  const w = SLOT_W - GAP * 2;
  const tip = side < 0 ? x - 1 : x + w + 1;
  const tail = side < 0 ? x + w - 5 : x + 5;
  ctx.fillRect(Math.min(tip, tail), my - 1, Math.abs(tip - tail), 2);
  for (let i = 0; i < 5; i++) {
    // A triangle: one pixel tall at the tip, widening back along the shaft.
    ctx.fillRect(tip + (side < 0 ? i : -i), my - i, 1, 1 + i * 2);
  }
}

export function drawFloorLabel(ctx, n, state, cam) {
  const floor = state.silo.floors[n - 1];
  if (!floor) return;
  const y = (n - 1) * FLOOR_H;
  // Painted on the bulkhead just inside the shaft — outside it there is no
  // margin at all once the silo fills the viewport.
  ctx.save();
  ctx.globalAlpha = floor.excavated ? 0.55 : 0.22;
  if (!sprites.drawNumber(ctx, n, 2, y + 3)) {
    // No atlas: fall back to a system glyph. This is in-world signage, not
    // UI text, which is why it's allowed on the canvas at all.
    ctx.globalAlpha = 1;
    ctx.font = '8px monospace';
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'right';
    ctx.fillStyle = floor.excavated ? withAlpha(PALETTE.bone, 0.4) : withAlpha(PALETTE.bone, 0.15);
    ctx.fillText(String(n), 12, y + FLOOR_H / 2);
    ctx.textAlign = 'left';
  }
  ctx.restore();
}

export function lastExcavatedFloor(state) {
  for (let i = state.silo.floors.length - 1; i >= 0; i--) {
    if (state.silo.floors[i].excavated) return i + 1;
  }
  return 0;
}

// ------------------------------------------------------------- colour ----

export function withAlpha(colour, a) {
  const { r, g, b } = parseColour(colour);
  return `rgba(${r},${g},${b},${a})`;
}

/** The three channels of any colour this module can read. */
export function channels(colour) {
  const { r, g, b } = parseColour(colour);
  return [r, g, b];
}

export function mix(a, b, t) {
  const A = parseColour(a);
  const B = parseColour(b);
  const r = Math.round(A.r + (B.r - A.r) * t);
  const g = Math.round(A.g + (B.g - A.g) * t);
  const bl = Math.round(A.b + (B.b - A.b) * t);
  return `rgb(${r},${g},${bl})`;
}

const colourCache = new Map();

/**
 * Parse any colour this module can PRODUCE, not only the ones it is handed.
 *
 * It used to be called parseHex and read hex only, which was fine for the one
 * pattern anybody wrote here — mix(PALETTE.a, PALETTE.b, t) — and silently
 * wrong for the other one. `mix` returns `rgb(r,g,b)`, so the moment a mixed
 * colour was mixed again the string went through the hex branch: `#` stripped
 * from a string with no `#`, "rg" parsed as base 16 to NaN and floored to 0,
 * "b(" parsed to 11, and the third channel read off whatever digits happened
 * to sit at offset 4.
 *
 * That is not a hypothetical. Eleven colours in portraits.js are second
 * generation, and every one of them was junk: skinShade — the jaw, the nose,
 * the mouth, the ears, the age lines — resolved to rgb(8,16,~27) for every
 * citizen in the silo regardless of their skin, so all six skin tones were
 * modelled in the same near-black; the darkest tone came out rgb(8,16,116),
 * a violet shadow; and an elder's greyed hair landed on rgb(109,111,~110)
 * whichever of the five hair colours they actually had, which is why every
 * old person in the silo had identical slate hair.
 *
 * Fixing it here rather than at the eleven call sites is deliberate: the call
 * sites were all correct, and the next person to compose two mixes should not
 * have to know this happened.
 */
function parseColour(colour) {
  const key = String(colour);
  const hit = colourCache.get(key);
  if (hit) return hit;

  const s = key.trim();
  const fn = /^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)/i.exec(s);
  let v;
  if (fn) {
    v = { r: Math.round(+fn[1]), g: Math.round(+fn[2]), b: Math.round(+fn[3]) };
  } else {
    let h = s.replace('#', '');
    if (h.length === 3) h = h.split('').map((c) => c + c).join('');
    v = {
      r: parseInt(h.slice(0, 2), 16) || 0,
      g: parseInt(h.slice(2, 4), 16) || 0,
      b: parseInt(h.slice(4, 6), 16) || 0,
    };
  }
  colourCache.set(key, v);
  return v;
}

function hash(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function rand(n) {
  const x = Math.sin(n) * 43758.5453;
  return x - Math.floor(x);
}

export default { drawFloor, drawRoom, drawShaft, drawFloorLabel, drawPlacement };
