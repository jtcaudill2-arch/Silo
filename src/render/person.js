/**
 * person.js: people, drawn as smooth shapes and moved at the joints.
 *
 * A figure is 100 units tall with the origin between its feet. Limbs are thick
 * lines that bend, so there are no frames: a pose is a set of angles worked
 * out from the time, and any moment between two of them is a drawing too.
 */
import { BAL } from '../config/balance.js';
import { lookOf, isSmall, darker, lighter, mixHex } from './look.js';

export const INK = '#2b1a24';
const LINE = 2.1;
const TAU = Math.PI * 2;
const sin = Math.sin, cos = Math.cos, abs = Math.abs;

// ---------------------------------------------------------------- outfits ---
/**
 * top, sleeve, legs and boots are cloth colours. `wear` lists what goes over
 * them, drawn in order by TORSO below; `hat` by HATS.
 */
export const OUTFITS = {
  farmer: { top: '#efe0bd', sleeve: '#efe0bd', legs: '#4f8a55', boots: '#6b4a2e', wear: ['bib'], bib: '#4f8a55', hat: 'straw', rolled: true },
  mechanic: { top: '#d9702f', sleeve: '#d9702f', legs: '#d9702f', boots: '#3b3436', wear: ['zip', 'belt', 'patch'], hat: 'goggles', gloves: '#5a4336' },
  engineer: { top: '#e0a030', sleeve: '#e0a030', legs: '#52606e', boots: '#3b3436', wear: ['vest', 'belt'], vest: '#f0d9a0', hat: 'hardhat' },
  medic: { top: '#f4f1e8', sleeve: '#f4f1e8', legs: '#6fa8a0', boots: '#5a6468', wear: ['coat', 'cross'], hat: 'medcap' },
  deputy: { top: '#4a6288', sleeve: '#4a6288', legs: '#3a4258', boots: '#2d2a30', wear: ['collar', 'tie', 'badge', 'belt'], hat: 'peaked' },
  militia: { top: '#7c8246', sleeve: '#7c8246', legs: '#5b5a3c', boots: '#33302c', wear: ['webbing', 'belt'], hat: 'helmet', gloves: '#3b3830' },
  scientist: { top: '#eef0ee', sleeve: '#eef0ee', legs: '#4a5a70', boots: '#3a3e46', wear: ['coat', 'pen'], hat: null, glasses: true },
  // The city trades.
  cook: { top: '#f6efe0', sleeve: '#f6efe0', legs: '#5a5560', boots: '#3b3436', wear: ['apron'], apron: '#d8553f', hat: 'toque', rolled: true },
  grocer: { top: '#8fae5d', sleeve: '#f1e6c8', legs: '#5a4a3c', boots: '#4a3326', wear: ['apron', 'pocket'], apron: '#e58a2f', hat: 'cap', rolled: true },
  teacher: { top: '#4f86b8', sleeve: '#4f86b8', legs: '#4a4456', boots: '#5a4032', wear: ['waistcoat'], waistcoat: '#c9643f', hat: null, glasses: true },
  band: { top: '#6a3f86', sleeve: '#f4ecd8', legs: '#33293f', boots: '#241c22', wear: ['waistcoat'], waistcoat: '#7d469e', hat: 'trilby' },
  gardener: { top: '#e8d9ae', sleeve: '#e8d9ae', legs: '#6b7f3f', boots: '#5b7a4a', wear: ['bib'], bib: '#6b7f3f', hat: 'straw', rolled: true, gloves: '#d99a35' },
  builder: { top: '#c9d0d4', sleeve: '#c9d0d4', legs: '#4f5f78', boots: '#6b4a2e', wear: ['vest', 'belt'], hat: 'hardhat', gloves: '#8a5a34' },
  base: { top: '#5f86a0', sleeve: '#5f86a0', legs: '#5f86a0', boots: '#3d3a3c', wear: ['zip', 'patch'], hat: null },
  porter: { top: '#9c3a34', sleeve: '#9c3a34', legs: '#4a3a40', boots: '#2d2529', wear: ['collar', 'buttons', 'belt'], hat: 'porter' },
  lifeguard: { top: '#fbf3e0', sleeve: '#fbf3e0', legs: '#d8452f', boots: '#5b7f8a', wear: ['ring', 'whistle'], hat: 'sunshade', rolled: true, shorts: true },
  hazmat: { top: '#e9b23c', sleeve: '#e9b23c', legs: '#e9b23c', boots: '#3b3b3e', wear: ['suit'], hat: 'dome', gloves: '#3b3b3e', bulky: 1.14 },
  // Who comes to the Gate. Many are light: cloth, straps, bare arms. Tough ones are in iron from the neck to the knee, and broad.
  raider: { top: '#7a4a3a', sleeve: '#c08a5a', legs: '#4a4038', boots: '#2f2826', wear: ['straps'], hat: 'mask', rolled: true },
  runner: { top: '#a88f62', sleeve: '#a88f62', legs: '#5b5140', boots: '#3a302a', wear: ['straps'], hat: 'headband', rolled: true },
  duster: { top: '#c9a877', sleeve: '#a07a4c', legs: '#6a5a46', boots: '#4a3326', wear: ['poncho'], hat: 'wrap' },
  watchman: { top: '#74798c', sleeve: '#74798c', legs: '#454a5c', boots: '#2d2a30', wear: ['webbing', 'belt'], hat: 'beret' },
  garrison: { top: '#4a4f60', sleeve: '#4a4f60', legs: '#3a3d4b', boots: '#2d2a30', wear: ['belt'], over: 'plate', iron: { body: '#4f5665', panel: '#a3aeb8', dome: '#bcc7ce', mark: '#cf4634', own: true }, helm: '#66707d', hat: 'helmet', gloves: '#3a3038', bulky: 1.16 },
  ash: { top: '#55535c', sleeve: '#55535c', legs: '#3b3940', boots: '#26242a', wear: ['belt'], over: 'plate', iron: { body: '#4a464f', panel: '#a85a38', dome: '#b8643e', mark: '#ffb24a' }, hat: 'visor', gloves: '#26242a', bulky: 1.16 },
  scrap: { top: '#6a5a48', sleeve: '#a86a4a', legs: '#4d463c', boots: '#2f2826', wear: [], over: 'plate', iron: { body: '#7d766b', panel: '#a8643c', dome: '#97907f', mark: '#f0a53a' }, hat: 'bucket', bulky: 1.2, rolled: true },
  cultist: { top: '#5a3f66', sleeve: '#5a3f66', legs: '#46324f', boots: '#2d2530', wear: ['robe'], over: 'plate', iron: { body: '#46324f', panel: '#8a6aa0', dome: '#7a5a92', mark: '#ffd36a' }, hat: 'hood', bulky: 1.14 },
  trader: { top: '#a8763e', sleeve: '#d8c49a', legs: '#5a5648', boots: '#4a3326', wear: ['poncho', 'pack'], hat: 'brim' },
};

// ------------------------------------------------- what a squad carries ---
/**
 * What is worn over the clothes, by the words of data/treasures.js: `armor` is
 * padded, a soft gray vest in rolls; `plate` is hard and wide, plum and gold;
 * `bag` hangs at the hip; `bags` is a doctor's case, on the back. Whoever has
 * the case has a doctor's helmet with it. The colours are those of the racks in
 * the Armory. A legend keeps their own hat and clothes, and has it over them.
 * `band` is the colour of the silo somebody was sent by: round the neck, round
 * the arm, and wherever their clothes had a colour of their own.
 */
const PADS = { armor: '#93a1ad', plate: '#e3a33c' }, HELMS = { armor: '#8794a1', plate: '#6d4149', bags: '#f1e8d2' };
const dressed = new WeakMap(); // clothes -> what is over them -> both together, one object each, so that a kept picture of it is found again
function over(outfit, wear, band) {
  if ((!wear || wear === outfit.over) && !band && (!wear || outfit.iron)) return outfit;
  let all = dressed.get(outfit);
  if (!all) dressed.set(outfit, (all = new Map()));
  const key = `${wear}|${band}`;
  if (!all.has(key)) all.set(key, { ...outfit, over: wear, band, helm: outfit.helm || HELMS[wear], cross: wear === 'bags', tone: band || outfit.tone, iron: outfit.iron && band ? { ...outfit.iron, mark: band, dome: outfit.iron.own ? band : outfit.iron.dome } : outfit.iron, armour: band && outfit.armour ? darker(band, 0.12) : outfit.armour });
  return all.get(key);
}
/** Clothes for this person in this role. Off shift, they wear their own. */
const casual = new WeakMap(), bathing = new WeakMap();
function outfitOf(role, look) {
  if (role === 'swimmer') { // in the water everybody is the same, however well known: stripes, to above the knee
    if (!bathing.has(look)) bathing.set(look, { top: look.casual[0], sleeve: look.casual[0], legs: look.casual[0], boots: darker(look.skin, 0.08), wear: ['stripe'], detail: lighter(look.casual[0], 0.6), hat: look.kit % 3 === 1 ? 'swimcap' : null, rolled: true, shorts: true });
    return bathing.get(look);
  }
  if (look.wear && role !== 'hazmat') return look.wear; // somebody everybody has heard of keeps their own clothes on
  if (OUTFITS[role]) return OUTFITS[role];
  if (!casual.has(look)) casual.set(look, offShift(look));
  return casual.get(look);
}
function offShift(look) {
  const [top, detail, legs] = look.casual;
  const kid = look.years < BAL.render.growing.longTrousers;
  return {
    top, sleeve: look.knit === 2 ? detail : top, legs, boots: '#5a4032', wear: [['plain', 'stripe', 'cardigan', 'check'][look.knit]], detail, hat: null,
    shorts: kid, rolled: kid || look.knit === 1,
  };
}

// ------------------------------------------------------------------- poses ---
/**
 * Every pose is the same handful of numbers. Angles are radians from hanging
 * straight down, forwards positive (the way the figure faces).
 *   hip/knee, sh/el: [near, far]   lean: the back   bob: up and down
 *   head: tilt   look: -1..1, which way the face is turned   blink, mouth 0..1
 */
const REST = { hip: [0.06, -0.06], knee: [0, 0], sh: [0.12, -0.1], el: [0.18, 0.18], lean: 0, bob: 0, head: 0, look: 0.55, blink: 0, mouth: 0, y: 0 };

function blinkAt(t, seed) {
  const k = (t * 0.31 + seed * 0.618) % 1;
  return k > 0.965 ? sin(((k - 0.965) / 0.035) * Math.PI) : 0;
}

export const POSES = {
  walk(t, s, o = {}) {
    // `phase` ties the stride to the ground covered, so feet do not slide.
    const p = o.phase != null ? o.phase * TAU : t * 7.2 + s * 2.1, a = sin(p), b = cos(p);
    return {
      hip: [a * 0.52, -a * 0.52], knee: [Math.max(0, b) * 0.85 + 0.06, Math.max(0, -b) * 0.85 + 0.06],
      sh: [-a * 0.55, a * 0.55], el: [0.45 + Math.max(0, -a) * 0.35, 0.45 + Math.max(0, a) * 0.35],
      lean: 0.05, bob: abs(cos(p)) * 2.1 - 1, head: sin(p * 2) * 0.02, look: 1,
    };
  },
  idle(t, s) {
    const b = sin(t * 1.7 + s), shift = sin(t * 0.33 + s * 3);
    return { sh: [0.1 + b * 0.03, -0.08 - b * 0.03], el: [0.2, 0.22], bob: b * 0.5, lean: shift * 0.02, head: shift * 0.05, look: sin(t * 0.41 + s * 5) * 0.8 };
  },
  talk(t, s) {
    const g = sin(t * 2.6 + s) * 0.5 + sin(t * 4.1 + s * 2) * 0.3;
    return { sh: [0.5 + g * 0.35, -0.05], el: [1.25 + g * 0.5, 0.35], bob: sin(t * 2) * 0.5, head: g * 0.08, look: 1, mouth: Math.max(0, sin(t * 9 + s) * sin(t * 2.3 + s)) };
  },
  /** At a bench or a desk: both hands busy in front. */
  work(t, s) {
    const a = sin(t * 5 + s), b = sin(t * 5 + s + 2);
    return { sh: [0.75 + a * 0.12, 0.6 + b * 0.12], el: [0.95 - a * 0.22, 1.05 - b * 0.22], lean: 0.08, bob: a * 0.3, head: 0.12, look: 0.9 };
  },
  /** One arm swinging something. */
  hammer(t, s) {
    const k = (t * 1.35 + s * 0.37) % 1, up = k < 0.55 ? k / 0.55 : 1 - (k - 0.55) / 0.12 * 1, u = Math.max(0, Math.min(1, up)), e = u * u * (3 - 2 * u);
    return { sh: [0.55 + e * 1.75, 0.5], el: [0.55 + e * 0.9, 0.9], lean: 0.13 - e * 0.12, bob: -e, head: 0.1 - e * 0.1, look: 0.9, tool: 'hammer' };
  },
  /** Reaching up and tending something at head height. */
  tend(t, s) {
    const a = sin(t * 2.2 + s), k = sin(t * 0.7 + s);
    return { sh: [1.65 + a * 0.2, 1.15 + k * 0.3], el: [0.6 - a * 0.2, 0.9], lean: 0.04, head: -0.1, look: 0.9, bob: a * 0.4 };
  },
  /** A crate in both arms, walking with it or standing holding it. */
  carry(t, s, o = {}) {
    const body = o.phase != null ? POSES.walk(t, s, o) : { bob: sin(t * 1.7 + s) * 0.5, lean: -0.02, look: 0.7 };
    return { ...body, sh: [0.85, 0.75], el: [0.95, 1.05], tool: 'crate' };
  },
  read(t, s) {
    return { sh: [0.75, 0.7], el: [1.35, 1.4], head: 0.16 + sin(t * 0.6 + s) * 0.03, look: 0.7, bob: sin(t * 1.5 + s) * 0.4, tool: 'board' };
  },
  /** On a seat half a unit high, hands in the lap. */
  sit(t, s) {
    const b = sin(t * 1.6 + s);
    return { hip: [1.42, 1.3], knee: [1.42, 1.3], sh: [0.5, 0.42], el: [0.75, 0.8], lean: -0.02, bob: b * 0.4, head: sin(t * 0.5 + s) * 0.05, look: 0.6 + sin(t * 0.37 + s) * 0.4 };
  },
  type(t, s) {
    const a = sin(t * 9 + s), b = sin(t * 11 + s + 1);
    return { hip: [1.42, 1.3], knee: [1.42, 1.3], sh: [0.72 + a * 0.05, 0.62 + b * 0.05], el: [0.95 - a * 0.08, 1.05 - b * 0.08], lean: 0.05, bob: a * 0.15, head: 0.07, look: 0.95 };
  },
  sleep(t, s) {
    const b = sin(t * 1.1 + s);
    return { lie: true, sh: [0.15, 0.1], el: [0.3, 0.25], hip: [0.12, 0.02], knee: [0.3, 0.15], bob: b * 0.6, blink: 1, look: 0.35, snore: true };
  },
  injured(t, s, o = {}) {
    const p = o.phase != null ? o.phase * TAU : t * 3.4 + s, a = sin(p);
    return { hip: [a * 0.24, -a * 0.2], knee: [0.12 + Math.max(0, cos(p)) * 0.3, 0.3], sh: [0.75, -a * 0.2], el: [1.85, 0.4], lean: 0.17, bob: a * 0.9 - 1.6, head: 0.16, look: 0.9, wince: 1 };
  },
  /** Behind a gun. `kick` 0..1 is the shot. */
  fight(t, s, o = {}) {
    const k = o.kick || 0, b = sin(t * 3 + s);
    return { hip: [0.34, -0.36], knee: [0.3, 0.1], sh: [1.18 - k * 0.12, 0.95 - k * 0.1], el: [0.42 + k * 0.2, 0.86 + k * 0.1], lean: 0.1 - k * 0.12, bob: b * 0.5 - 1.2, head: 0.03, look: 1, tool: 'gun', kick: k };
  },
  charge(t, s) {
    return { ...POSES.walk(t * 1.5, s), sh: [0.95, 0.8], el: [0.6, 0.9], lean: 0.2, tool: 'gun' };
  },
  cheer(t, s) {
    const j = abs(sin(t * 5 + s));
    return { sh: [-1.8 - sin(t * 10 + s) * 0.12, 1.9 + sin(t * 10 + s) * 0.12], el: [-0.62, 0.55], bob: j * 5, mouth: 0.9, look: 0.2, happy: 1 };
  },
  /** To somebody across the room: over here. */
  wave(t, s) {
    const g = sin(t * 8);
    return { sh: [2.5, -0.1], el: [0.2 + g * 0.42, 0.22], bob: abs(g) * 0.5, head: g * 0.04, lean: -0.02, look: 0.35, happy: 1, mouth: 0.25 };
  },
  /** Just up, after a very long sleep. */
  stretch(t, s) {
    const b = sin(t * 2 + s);
    return { sh: [-2.55 - b * 0.12, 2.6 + b * 0.12], el: [-0.35, 0.35], bob: 0.6 + b * 0.6, lean: -0.05 + b * 0.05, head: -0.1, look: 0.1, blink: 1, mouth: 0.75 };
  },
  /** A child bouncing a ball. The ball is drawn by citizens.js, on the same beat: see BOUNCE. */
  play(t, s) {
    const k = abs(sin(t * 4 + s * 1.162));
    return { sh: [0.62 + k * 0.5, -0.25], el: [0.45 + k * 0.35, 0.5], lean: 0.1, bob: k * 1.4, head: 0.16 - k * 0.16, look: 0.8, happy: 1, mouth: 0.3 };
  },
  // ---- company, and an evening out ----
  /** Hearing somebody out. */
  listen(t, s) {
    const nod = Math.max(0, sin(t * 1.9 + s)) ** 6;
    return { sh: [0.16, 0.34], el: [0.3, 1.15], bob: sin(t * 1.7 + s) * 0.4, head: nod * 0.13, look: 1, happy: nod > 0.4 ? 1 : 0 };
  },
  /** To the music, with somebody. `phase` keeps the two of them in step. */
  dance(t, s, o = {}) {
    const p = o.phase != null ? o.phase * TAU : t * 4.2, a = sin(p), b = cos(p);
    return { hip: [a * 0.3 + 0.05, -a * 0.3], knee: [0.1 + Math.max(0, b) * 0.62, 0.1 + Math.max(0, -b) * 0.62], sh: [1.3 + a * 0.42, 1.15 - a * 0.42], el: [0.75 + b * 0.25, 0.85 - b * 0.25], lean: a * 0.08, bob: abs(b) * 2.6 - 1, head: -a * 0.1, look: 0.9, happy: 1, mouth: 0.25 };
  },
  /** To the music, from the side of the floor: a hand clap on the beat. */
  sway(t, s) {
    const a = sin(t * 4.2 + s * 0.2), clap = Math.max(0, sin(t * 8.4)) ** 3;
    return { hip: [0.08, -0.06], knee: [Math.max(0, a) * 0.22, Math.max(0, -a) * 0.22], sh: [0.95, 0.85], el: [0.95 - clap * 0.35, 1.05 - clap * 0.2], lean: a * 0.05, bob: abs(a) * 1.2, head: a * 0.09, look: 0.95, happy: 1 };
  },
  /** On their feet with a bowl. */
  eat(t, s, o = {}) {
    if (o.phase != null) return { ...POSES.walk(t, s, o), sh: [0.62, 0.62], el: [1.25, 1.5], tool: 'bowl' };
    const k = (t * 0.42 + s * 0.37) % 1, up = k < 0.55 ? 0 : sin(((k - 0.55) / 0.45) * Math.PI);
    return { sh: [0.62 + up * 0.62, 0.62], el: [1.25 + up * 0.75, 1.5], head: 0.12 - up * 0.1, look: 0.7, mouth: up > 0.75 ? 0.5 : 0, bob: sin(t * 1.6 + s) * 0.3, tool: 'bowl' };
  },
  /** At a table with something on it. */
  dine(t, s) {
    const k = (t * 0.4 + s * 0.37) % 1, up = k < 0.5 ? 0 : sin(((k - 0.5) / 0.5) * Math.PI);
    return { hip: [1.42, 1.3], knee: [1.42, 1.3], sh: [0.72 + up * 0.55, 0.66], el: [0.85 + up * 1.1, 0.95], lean: 0.06 - up * 0.04, head: 0.12 - up * 0.1, look: 0.85, mouth: up > 0.8 ? 0.45 : 0 };
  },
  /** Seated, and telling somebody about it. */
  chat(t, s) {
    const g = sin(t * 2.6 + s) * 0.5 + sin(t * 4.1 + s * 2) * 0.3;
    return { hip: [1.42, 1.3], knee: [1.42, 1.3], sh: [0.7 + g * 0.35, 0.42], el: [1.15 + g * 0.45, 0.8], lean: 0.05, head: g * 0.08, look: 0.95, happy: 1, mouth: Math.max(0, sin(t * 9 + s) * sin(t * 2.3 + s)) };
  },
  /** At a desk, with the answer. */
  ask(t, s) {
    const g = sin(t * 7 + s) * 0.08;
    return { hip: [1.42, 1.3], knee: [1.42, 1.3], sh: [2.85 + g, 0.55], el: [0.12, 0.9], lean: 0.02, bob: abs(g) * 6, head: -0.05, look: 0.7, happy: 1, mouth: 0.3 };
  },
  /** One of the band: a big stringed thing stood on the floor, the drums, or the front of the stage. */
  strum(t, s) {
    const a = sin(t * 8.4), k = sin(t * 2.1);
    return { sh: [0.95 + a * 0.16, 2.1 + k * 0.2], el: [0.85 - a * 0.1, 0.75], lean: 0.07, head: 0.12 + k * 0.08, look: 0.7, bob: abs(a) * 0.5, blink: k > 0.6 ? 1 : 0, happy: 1 };
  },
  drum(t) {
    const a = Math.max(0, sin(t * 8.4)), b = Math.max(0, -sin(t * 8.4));
    return { sh: [0.7 + a * 0.75, 0.7 + b * 0.75], el: [1.05 + a * 0.3, 1.05 + b * 0.3], lean: 0.06, head: (a - b) * 0.09, look: 0.8, bob: a + b, happy: 1, tool: 'sticks' };
  },
  sing(t, s) {
    const g = sin(t * 1.05), m = 0.35 + 0.6 * abs(sin(t * 4.2) * sin(t * 1.6 + 1));
    return { sh: [1.05, -0.7 - g * 0.5], el: [1.75, -0.35], lean: -0.04 + g * 0.05, head: -0.08 + g * 0.06, look: 0.5, mouth: m, blink: g > 0.5 ? 1 : 0, happy: 1, bob: abs(sin(t * 4.2)) * 0.8, tool: 'mic' };
  },
  // ---- on the way somewhere ----
  /** Walking, with a hand up to whoever is coming the other way. */
  hail(t, s, o = {}) { return { ...POSES.walk(t, s, o), sh: [2.35, -0.2], el: [0.35 + sin(t * 9) * 0.3, 0.4], look: 0.7, happy: 1, mouth: 0.3 }; },
  /** A bag in one hand. */
  lug(t, s, o = {}) {
    const w = o.phase != null ? POSES.walk(t, s, o) : POSES.idle(t, s);
    return { ...w, sh: [(w.sh[0] || 0) * 0.35, w.sh[1]], el: [0.05, w.el[1]], lean: (w.lean || 0) - 0.05, tool: 'bag' };
  },
  /** Everything from one shelf of one home, in a box. */
  haul(t, s, o = {}) { return { ...POSES.carry(t, s, o), tool: 'box' }; },
  /** With somebody very small in both arms. */
  cradle(t, s, o = {}) {
    const w = o.phase != null ? POSES.walk(t, s, o) : { bob: sin(t * 1.4 + s) * 0.6, lean: sin(t * 1.4 + s) * 0.05 };
    return { ...w, sh: [0.62, 0.55], el: [1.35, 1.45], head: 0.2, look: 0.75, happy: 1, tool: 'baby' };
  },
  /** Up or down to a bunk or a scaffold. */
  climb(t, s, o = {}) {
    const p = o.phase != null ? o.phase * TAU : t * 5, a = sin(p);
    return { hip: [0.75 + a * 0.45, 0.75 - a * 0.45], knee: [1.05 + a * 0.4, 1.05 - a * 0.4], sh: [2.2 - a * 0.42, 2.2 + a * 0.42], el: [0.5 + a * 0.2, 0.5 - a * 0.2], lean: 0.05, look: 1, head: -0.12 };
  },
  /** Not long up, or up too late. */
  yawn(t, s) {
    const k = Math.max(0, sin(t * 1.1)) ** 1.5;
    return { sh: [0.3 + k * 0.85, -0.1 - k * 0.5], el: [0.3 + k * 2, 0.25], head: -0.12 * k, look: 0.4, blink: k > 0.25 ? 1 : 0, mouth: k, bob: k * 0.8, lean: -0.05 * k };
  },
  // ---- in the water. What is under it is hidden by whoever draws the water: from the hips down they are drawn all the same ----
  /** Both arms out in front and round, a stroke in a second and a half. */
  swim(t, s) {
    const p = t * 3.9 + s, a = sin(p), b = cos(p);
    return { hip: [0.5 + b * 0.3, 0.2 - b * 0.3], knee: [0.7 - b * 0.4, 0.7 + b * 0.4], sh: [0.92 + a * 0.34, 1.02 + a * 0.3], el: [0.2 + Math.max(0, -a) * 1.15, 0.24 + Math.max(0, -a) * 1.05], lean: 0.2 + a * 0.05, bob: 0, head: -0.2, look: 0.9, happy: 1, mouth: Math.max(0, a) * 0.35 };
  },
  /** Pushing a wave of it at somebody. */
  splash(t, s) {
    const k = (t * 0.9 + s * 0.37) % 1, u = k < 0.4 ? -sin((k / 0.4) * Math.PI) * 0.5 : sin(((k - 0.4) / 0.6) * Math.PI);
    return { sh: [0.55 + u * 0.75, 0.75 + u * 0.8], el: [0.75 - u * 0.3, 0.7 - u * 0.3], lean: 0.06 + u * 0.12, bob: Math.max(0, u) * 1.2, head: -0.04 - u * 0.05, look: 0.85, happy: 1, mouth: 0.45 + Math.max(0, u) * 0.35 };
  },
  // ---- raiders inside ----
  /** Longer strides than a walk, both feet off the ground between two of them. */
  run(t, s, o = {}) {
    const p = o.phase != null ? o.phase * TAU : t * 11 + s * 2.1, a = sin(p), b = cos(p);
    return { hip: [0.18 + a * 0.86, 0.18 - a * 0.86], knee: [0.18 + Math.max(0, b) * 1.45, 0.18 + Math.max(0, -b) * 1.45], sh: [-a * 0.95, a * 0.95], el: [1.35 + a * 0.25, 1.35 - a * 0.25], lean: 0.22, bob: abs(b) * 3, up: abs(b) * 3, head: -0.06, look: 1 };
  },
  /** Away from them, and never mind the washing. */
  flee(t, s, o = {}) {
    const w = POSES.run(t, s, o);
    return { ...w, lean: 0.14, sh: [w.sh[0] * 0.8 + 0.25, w.sh[1] * 0.8 + 0.25], el: [1.75, 1.75], head: -0.1, mouth: 0.75, sad: 1, look: 0.9 };
  },
  /** One of them, with whatever they came with held in front. */
  rush(t, s, o = {}) { return { ...POSES.run(t, s, o), sh: [0.95, 0.8], el: [0.7, 0.95], lean: 0.3, head: -0.14, tool: 'gun' }; },
  /** And on the way out: bent under a sack. */
  loot(t, s, o = {}) {
    const w = POSES.run(t, s, o);
    return { ...w, hip: [0.3 + (w.hip[0] - 0.18) * 0.72, 0.3 + (w.hip[1] - 0.18) * 0.72], knee: [w.knee[0] * 0.7 + 0.2, w.knee[1] * 0.7 + 0.2], sh: [2.5, w.sh[1] * 0.6], el: [2.2, 0.9], lean: 0.42, up: w.up * 0.4, head: -0.3, tool: 'sack' };
  },
  /** On guard: feet apart, whatever they have held ready across them. */
  guard(t, s) {
    const b = sin(t * 1.8 + s);
    return { hip: [0.14, -0.16], knee: [0.04, 0.04], sh: [0.42 + b * 0.02, 0.62], el: [0.92, 0.86], bob: b * 0.5, lean: 0, head: sin(t * 0.5 + s * 3) * 0.05, look: 0.6 + sin(t * 0.43 + s * 5) * 0.3, tool: 'gun' };
  },
  held(t, s) {
    const k = sin(t * 4 + s);
    return { hip: [0.35 + k * 0.12, -0.3 + k * 0.1], knee: [0.55, 0.45], sh: [1.9 + k * 0.1, -1.7 - k * 0.1], el: [0.5, -0.4], look: 0, mouth: 0.6 };
  },
};

// ----------------------------------------------------------------- shapes ---
function limb(ctx, x, y, a, b, l1, l2, w1, w2, fill, shade, line = LINE) {
  const kx = x + sin(a) * l1, ky = y + cos(a) * l1;
  const ex = kx + sin(b) * l2, ey = ky + cos(b) * l2;
  const path = () => { ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(kx, ky); ctx.lineTo(ex, ey); };
  ctx.lineJoin = ctx.lineCap = 'round';
  ctx.strokeStyle = INK; ctx.lineWidth = w1 + line * 2; path(); ctx.stroke();
  ctx.strokeStyle = shade; ctx.lineWidth = w1; ctx.stroke();
  const dx = w1 * 0.13, dy = w1 * 0.05;
  ctx.translate(-dx, -dy); ctx.strokeStyle = fill; ctx.lineWidth = w1 * 0.66; path(); ctx.stroke(); ctx.translate(dx, dy);
  return [ex, ey, kx, ky];
}
function shape(ctx, fill, draw, line = LINE) {
  ctx.beginPath(); draw(ctx);
  if (line) { ctx.lineJoin = 'round'; ctx.strokeStyle = INK; ctx.lineWidth = line * 2; ctx.stroke(); }
  ctx.fillStyle = fill; ctx.fill();
}
/** Paint inside the current outline only. */
function within(ctx, draw, paint) {
  ctx.save(); ctx.beginPath(); draw(ctx); ctx.clip(); paint(ctx); ctx.restore();
}
const oval = (x, y, rx, ry, rot = 0) => (c) => { c.moveTo(x + rx * cos(rot), y + rx * sin(rot)); c.ellipse(x, y, rx, ry, rot, 0, TAU); };
const rrect = (x, y, w, h, r) => (c) => c.roundRect(x, y, w, h, r);

// ------------------------------------------------------------------- torso ---
/** Shoulders at y = -30, hips at 0. Drawn with the origin at the hips. */
const trunk = (b, long = 0) => (c) => {
  const w = 13.2 * b, h = 10.6 * b;
  c.moveTo(-w, -25); c.quadraticCurveTo(-w, -31.5, -w * 0.55, -32); c.lineTo(w * 0.55, -32); c.quadraticCurveTo(w, -31.5, w, -25);
  c.quadraticCurveTo(w * 0.94, -12, h + long * 0.18, 3 + long); c.quadraticCurveTo(0, 6 + long, -h - long * 0.18, 3 + long); c.quadraticCurveTo(-w * 0.94, -12, -w, -25); c.closePath();
};

const TORSO = {
  plain() {},
  stripe(c, o, b, f) { c.fillStyle = o.detail; for (const y of [-26, -17, -8]) c.fillRect(-20, y, 40, 4); },
  check(c, o) { c.globalAlpha = 0.55; c.fillStyle = o.detail; for (let x = -16; x < 18; x += 8) c.fillRect(x, -36, 2.4, 44); for (let y = -30; y < 6; y += 8) c.fillRect(-20, y, 40, 2.4); c.globalAlpha = 1; },
  cardigan(c, o, b, f) { c.fillStyle = o.detail; c.beginPath(); c.moveTo(f * 3 - 4.5, -34); c.lineTo(f * 3 + 4.5, -34); c.lineTo(f * 3 + 2.2, 8); c.lineTo(f * 3 - 2.2, 8); c.fill(); c.fillStyle = darker(o.top, 0.4); for (const y of [-20, -12, -4]) { c.beginPath(); c.arc(f * 3 + 5, y, 1.1, 0, TAU); c.fill(); } },
  bib(c, o, b, f) {
    c.fillStyle = o.bib; c.beginPath(); c.roundRect(f * 2 - 8, -22, 16, 34, 2); c.fill(); c.fillRect(-22, -7, 44, 20);
    c.strokeStyle = o.bib; c.lineWidth = 3.4; c.beginPath(); c.moveTo(f * 2 - 6.5, -20); c.lineTo(f * 2 - 8.5, -34); c.moveTo(f * 2 + 6.5, -20); c.lineTo(f * 2 + 8.5, -34); c.stroke();
    c.fillStyle = darker(o.bib, 0.22); c.beginPath(); c.roundRect(f * 2 - 4.5, -17, 9, 7, 1.5); c.fill();
    c.fillStyle = '#e6c15a'; for (const x of [-6.5, 6.5]) { c.beginPath(); c.arc(f * 2 + x, -20, 1.5, 0, TAU); c.fill(); }
  },
  zip(c, o, b, f) {
    c.strokeStyle = darker(o.top, 0.42); c.lineWidth = 1.3; c.beginPath(); c.moveTo(f * 3, -32); c.quadraticCurveTo(f * 4.5, -14, f * 3, 6); c.stroke();
    c.fillStyle = lighter(o.top, 0.3); c.beginPath(); c.moveTo(f * 3 - 6, -33); c.lineTo(f * 3, -25); c.lineTo(f * 3 + 6, -33); c.fill();
  },
  patch(c, o, b, f) { c.fillStyle = '#f3e3b8'; c.beginPath(); c.roundRect(f * 3 - 10, -22, 6.6, 4.8, 1); c.fill(); c.fillStyle = darker(o.top, 0.35); c.fillRect(f * 3 - 9, -20.4, 4.4, 1); c.fillRect(f * 3 - 9, -18.8, 3, 1); },
  belt(c, o, b, f) { c.fillStyle = '#4c3324'; c.fillRect(-22, -5, 44, 5); c.fillStyle = '#e6c15a'; c.beginPath(); c.roundRect(f * 3 - 2.6, -5.4, 5.2, 5.8, 1); c.fill(); c.fillStyle = '#6b4a32'; c.beginPath(); c.roundRect(f * 3 + 5, -5, 5.5, 8, 1.4); c.fill(); },
  vest(c, o, b, f) { c.fillStyle = '#e2742f'; c.fillRect(-22, -34, 15 + f * 3, 40); c.fillRect(f * 3 + 7, -34, 20, 40); c.fillStyle = '#f7eec0'; c.fillRect(-22, -17, 15 + f * 3, 3.6); c.fillRect(f * 3 + 7, -17, 20, 3.6); },
  coat(c, o, b, f) {
    c.fillStyle = '#7fb5ac'; c.beginPath(); c.moveTo(f * 3 - 5, -34); c.lineTo(f * 3 + 5, -34); c.lineTo(f * 3, -20); c.fill();
    c.strokeStyle = darker(o.top, 0.28); c.lineWidth = 1.2; c.beginPath(); c.moveTo(f * 3, -20); c.lineTo(f * 3 + 1, 14); c.stroke();
    c.beginPath(); c.moveTo(f * 3 - 6, -33); c.lineTo(f * 3 - 7.5, -25); c.lineTo(f * 3, -19); c.lineTo(f * 3 + 7.5, -25); c.lineTo(f * 3 + 6, -33); c.stroke();
    c.beginPath(); c.roundRect(f * 3 + 4, -5, 7, 6, 1); c.stroke();
  },
  cross(c, o, b, f) { c.fillStyle = '#3d9a68'; c.fillRect(f * 3 - 10.4, -19.4, 6.4, 2.2); c.fillRect(f * 3 - 8.3, -21.5, 2.2, 6.4); },
  pen(c, o, b, f) { c.fillStyle = '#3d6fa8'; c.fillRect(f * 3 - 9, -22, 1.6, 6); c.fillStyle = '#c8402f'; c.fillRect(f * 3 - 6.4, -21.4, 1.6, 5.4); },
  buttons(c, o, b, f) { c.strokeStyle = darker(o.top, 0.4); c.lineWidth = 1.6; c.beginPath(); c.moveTo(f * 3, -27); c.lineTo(f * 3, 6); c.stroke(); for (const y of [-22.4, -15, -7.6]) for (const x of [-5, 5]) shape(c, '#f0c24a', oval(f * 3 + x, y, 1.9, 1.9), 0.9); },
  ring(c, o, b, f) { c.fillStyle = '#d8452f'; c.fillRect(-20, -12.6, 40, 5); c.fillRect(-20, -4.4, 40, 14); },
  whistle(c, o, b, f) { c.strokeStyle = '#2f6f9a'; c.lineWidth = 1.7; c.beginPath(); c.moveTo(f * 3 - 6, -34); c.quadraticCurveTo(f * 3 - 2, -22, f * 3 + 1, -19); c.lineTo(f * 3 + 6.4, -34); c.stroke(); shape(c, '#f0c24a', rrect(f * 3 - 2.6, -20.6, 7, 4.6, 2.2), 1.1); },
  collar(c, o, b, f) { c.fillStyle = lighter(o.top, 0.35); c.beginPath(); c.moveTo(f * 3 - 7, -34); c.lineTo(f * 3 - 6, -26); c.lineTo(f * 3, -30); c.lineTo(f * 3 + 6, -26); c.lineTo(f * 3 + 7, -34); c.fill(); },
  tie(c, o, b, f) { c.fillStyle = '#2b2f45'; c.beginPath(); c.moveTo(f * 3 - 1.8, -30); c.lineTo(f * 3 + 1.8, -30); c.lineTo(f * 3 + 2.6, -14); c.lineTo(f * 3, -10); c.lineTo(f * 3 - 2.6, -14); c.fill(); },
  badge(c, o, b, f) { c.fillStyle = '#f0c24a'; star(c, f * 3 - 8, -21, 3.6, 5); },
  webbing(c, o, b, f) { c.strokeStyle = '#4c3324'; c.lineWidth = 3.2; c.beginPath(); for (const x of [-6.6, 6.6]) { c.moveTo(f * 3 + x, -34); c.lineTo(f * 3 + x * 0.9, -3); } c.stroke(); c.fillStyle = lighter(o.top, 0.2); for (const x of [-13.4, 8.8]) { c.beginPath(); c.roundRect(f * 3 + x, -21.4, 5.4, 6.4, 1.2); c.fill(); } },
  armour(c, o, b, f) {
    const a = o.armour || '#5a5f3c';
    c.fillStyle = a; c.beginPath(); c.roundRect(f * 2 - 11 * b, -30, 22 * b, 24, 4); c.fill();
    c.fillStyle = lighter(a, 0.16); c.beginPath(); c.roundRect(f * 2 - 8.5 * b, -27.5, 17 * b, 8, 2.5); c.fill();
    c.fillStyle = darker(a, 0.25); for (const x of [-8, -1.4, 5.2]) { c.beginPath(); c.roundRect(f * 2 + x * b, -16, 5.4, 7.4, 1.4); c.fill(); }
  },
  suit(c, o, b, f) {
    c.fillStyle = '#4a4e55'; c.beginPath(); c.roundRect(f * 3 - 7, -24, 14, 11, 2.4); c.fill();
    c.fillStyle = '#9fe0d0'; c.beginPath(); c.roundRect(f * 3 - 5, -22, 6, 4.6, 1); c.fill(); c.fillStyle = '#e2543a'; c.beginPath(); c.arc(f * 3 + 4, -19.6, 1.5, 0, TAU); c.fill();
    c.fillStyle = darker(o.top, 0.22); c.fillRect(-22, -6, 44, 3.4); c.fillStyle = '#f7eec0'; c.fillRect(-22, -1.6, 44, 2);
  },
  straps(c, o, b, f) { c.strokeStyle = '#3a2a22'; c.lineWidth = 4; c.beginPath(); c.moveTo(-14, -32); c.lineTo(13, 0); c.moveTo(14, -32); c.lineTo(-13, 0); c.stroke(); c.fillStyle = '#b9b2a4'; c.beginPath(); c.arc(0, -16, 3.6, 0, TAU); c.fill(); },
  plates(c, o, b, f) { c.fillStyle = '#8f8a80'; c.beginPath(); c.roundRect(-11, -29, 13, 15, 2); c.fill(); c.fillStyle = o.tone || '#a8643c'; c.beginPath(); c.roundRect(0, -24, 13, 17, 2); c.fill(); c.fillStyle = INK; for (const [x, y] of [[-8, -26], [-1, -26], [-8, -17], [3, -21], [10, -21], [10, -10]]) { c.beginPath(); c.arc(x, y, 1, 0, TAU); c.fill(); } },
  robe(c, o, b, f) { c.fillStyle = o.tone || '#c9a24a'; c.fillRect(f * 3 - 2, -34, 4, 52); c.fillStyle = darker(o.top, 0.3); c.fillRect(-22, -5, 44, 3.4); },
  poncho(c, o, b, f) { c.fillStyle = o.tone || '#b5502b'; c.beginPath(); c.moveTo(-20, -34); c.lineTo(20, -34); c.lineTo(16, -12); c.lineTo(0, -5); c.lineTo(-16, -12); c.fill(); c.strokeStyle = '#f0d9a0'; c.lineWidth = 2; c.beginPath(); c.moveTo(-17, -16); c.lineTo(0, -9); c.lineTo(17, -16); c.stroke(); },
  // What only the few wear.
  sash(c, o, b, f) { c.strokeStyle = o.sash; c.lineWidth = 7; c.beginPath(); c.moveTo(-15, -33); c.lineTo(14, 2); c.stroke(); c.strokeStyle = '#f7e2a6'; c.lineWidth = 1.2; for (const d of [-2.8, 2.8]) { c.beginPath(); c.moveTo(-15 + d, -33 - d * 0.8); c.lineTo(14 + d, 2 - d * 0.8); c.stroke(); } },
  cape(c, o, b, f) { for (const s of [-1, 1]) { c.fillStyle = s > 0 ? darker(o.cape, 0.18) : o.cape; c.beginPath(); c.moveTo(s * 4, -35); c.lineTo(s * 24, -35); c.lineTo(s * 24, 26); c.lineTo(s * 12.4, 26); c.quadraticCurveTo(s * 7.5, -14, s * 4, -35); c.fill(); } c.fillStyle = '#f0c24a'; c.beginPath(); c.arc(f * 3, -30.4, 2.9, 0, TAU); c.fill(); },
  apron(c, o, b, f) { c.fillStyle = o.apron; c.beginPath(); c.roundRect(f * 2 - 9, -25, 18, 40, 3); c.fill(); c.strokeStyle = o.apron; c.lineWidth = 2.6; c.beginPath(); c.moveTo(f * 2 - 7.6, -24); c.lineTo(f * 2 - 5, -35); c.moveTo(f * 2 + 7.6, -24); c.lineTo(f * 2 + 5, -35); c.stroke(); c.strokeStyle = '#e6c15a'; c.lineWidth = 1; c.setLineDash([2, 1.6]); c.strokeRect(f * 2 - 5.4, -18, 10.8, 8); c.setLineDash([]); },
  pocket(c, o, b, f) { c.fillStyle = lighter(o.apron, 0.22); c.beginPath(); c.roundRect(f * 2 - 6, -12, 12, 8, 1.6); c.fill(); c.fillStyle = '#6cae4a'; c.beginPath(); c.arc(f * 2 - 2, -13, 2.4, 0, TAU); c.arc(f * 2 + 2.4, -13.4, 2, 0, TAU); c.fill(); },
  waistcoat(c, o, b, f) { c.fillStyle = '#f4ecd8'; c.fillRect(-22, -36, 44, 44); c.fillStyle = o.waistcoat; c.beginPath(); c.moveTo(-22, -36); c.lineTo(f * 3 - 5, -34); c.lineTo(f * 3, -19); c.lineTo(f * 3, 8); c.lineTo(-22, 8); c.fill(); c.fillStyle = darker(o.waistcoat, 0.14); c.beginPath(); c.moveTo(22, -36); c.lineTo(f * 3 + 5, -34); c.lineTo(f * 3, -19); c.lineTo(f * 3, 8); c.lineTo(22, 8); c.fill(); c.fillStyle = '#3a2a22'; for (const y of [-15, -8, -1]) { c.beginPath(); c.arc(f * 3 - 1.8, y, 1, 0, TAU); c.fill(); } c.fillStyle = '#a8322a'; c.beginPath(); c.moveTo(f * 3, -30); c.lineTo(f * 3 - 5.4, -33); c.lineTo(f * 3 - 5.4, -27); c.closePath(); c.moveTo(f * 3, -30); c.lineTo(f * 3 + 5.4, -33); c.lineTo(f * 3 + 5.4, -27); c.closePath(); c.fill(); },
  scope(c, o, b, f) { c.strokeStyle = '#2d2a38'; c.lineWidth = 2.4; c.lineCap = 'round'; c.beginPath(); c.moveTo(f * 3 - 7, -34); c.bezierCurveTo(f * 3 - 9, -22, f * 3 - 4, -16, f * 3, -16); c.bezierCurveTo(f * 3 + 4, -16, f * 3 + 9, -22, f * 3 + 7, -34); c.moveTo(f * 3, -16); c.quadraticCurveTo(f * 3 + 1, -11, f * 3 + 4, -10); c.stroke(); c.fillStyle = '#e8edf0'; c.beginPath(); c.arc(f * 3 + 5, -9, 3.1, 0, TAU); c.fill(); c.strokeStyle = '#2d2a38'; c.lineWidth = 1; c.stroke(); },
  embers(c, o, b, f) { // a leather front with a little stove door in it, lit from behind
    c.fillStyle = '#7a4326'; c.beginPath(); c.moveTo(-22, -36); c.lineTo(f * 2 - 9, -36); c.lineTo(f * 2 - 10, -27); c.lineTo(f * 2 + 10, -27); c.lineTo(f * 2 + 9, -36); c.lineTo(22, -36); c.lineTo(22, -29); c.lineTo(f * 2 + 11, -23); c.lineTo(f * 2 + 11, -4); c.lineTo(f * 2 - 11, -4); c.lineTo(f * 2 - 11, -23); c.lineTo(-22, -29); c.fill();
    c.fillStyle = '#2b1a24'; c.beginPath(); c.arc(f * 2, -15.4, 7.8, 0, TAU); c.fill();
    const g = c.createRadialGradient(f * 2, -14, 0.5, f * 2, -15.4, 6.6); g.addColorStop(0, '#fff0a8'); g.addColorStop(0.45, '#ffab3c'); g.addColorStop(1, '#e2482a'); c.fillStyle = g; c.beginPath(); c.arc(f * 2, -15.4, 6.2, 0, TAU); c.fill();
    c.strokeStyle = '#2b1a24'; c.lineWidth = 1.5; c.beginPath(); for (const x of [-2.6, 2.6]) { c.moveTo(f * 2 + x, -22); c.lineTo(f * 2 + x, -9); } c.stroke();
  },
  pack() {},
};
function star(c, x, y, r, n) { c.beginPath(); for (let i = 0; i < n * 2; i++) { const a = -Math.PI / 2 + (i * Math.PI) / n, q = i % 2 ? r * 0.45 : r; c.lineTo(x + cos(a) * q, y + sin(a) * q); } c.fill(); }

/** The metal of a set of plate: what it is made of, what is laid on it, the domes on the shoulders, and the mark. Whoever fights us has another. */
const PLUM = { body: '#6d4149', panel: '#e3a33c', dome: '#e8ad45', mark: '#d8452f' };
const arrow = (c, x, y, w, d, t) => { c.beginPath(); c.moveTo(x - w, y); c.lineTo(x, y + d); c.lineTo(x + w, y); c.lineTo(x + w, y + t); c.lineTo(x, y + d + t); c.lineTo(x - w, y + t); c.closePath(); c.fill(); };
/** What is over their clothes, on the body. It is wider than they are: that is what tells it from far off. */
const OVER = {
  armor(c, o, b, f) {
    const w = 15.6 * b, h = 13.6 * b, x = f * 2.6, vest = (q) => { q.moveTo(-w, -23); q.quadraticCurveTo(-w, -33, -w * 0.5, -33.6); q.lineTo(w * 0.5, -33.6); q.quadraticCurveTo(w, -33, w, -23); q.quadraticCurveTo(w * 1.05, -9, h, 1.6); q.quadraticCurveTo(0, 6.4, -h, 1.6); q.quadraticCurveTo(-w * 1.05, -9, -w, -23); q.closePath(); };
    shape(c, PADS.armor, vest);
    within(c, vest, (q) => {
      for (const y of [-23, -13.6, -4.2]) { // three rolls: light along the top of each, dark in the seam
        q.strokeStyle = lighter(PADS.armor, 0.42); q.lineWidth = 2.6; q.beginPath(); q.moveTo(-20, y + 2.6); q.quadraticCurveTo(x, y + 6, 20, y + 2.6); q.stroke();
        q.strokeStyle = darker(PADS.armor, 0.5); q.lineWidth = 1.7; q.beginPath(); q.moveTo(-20, y); q.quadraticCurveTo(x, y + 3.6, 20, y); q.stroke();
      }
      q.fillStyle = '#f0b93c'; arrow(q, x, -21.6, 8, 6.4, 5);
      sheen(q, b);
    });
    shape(c, darker(PADS.armor, 0.16), rrect(x - 10.4, -36.4, 20.8, 7.4, 3.7), 1.6); // the collar, up to the chin
    c.fillStyle = lighter(PADS.armor, 0.3); c.beginPath(); c.roundRect(x - 8, -35.4, 11, 2.2, 1.1); c.fill();
  },
  plate(c, o, b, f) {
    const m = o.iron || PLUM, w = 16 * b, x = f * 2.8, chest = (q) => { q.moveTo(-w, -24); q.quadraticCurveTo(-w, -34, -w * 0.5, -34); q.lineTo(w * 0.5, -34); q.quadraticCurveTo(w, -34, w, -24); q.quadraticCurveTo(w * 1.04, -13, w * 0.8, -5); q.quadraticCurveTo(0, -1, -w * 0.8, -5); q.quadraticCurveTo(-w * 1.04, -13, -w, -24); q.closePath(); };
    shape(c, m.panel, (q) => { q.moveTo(-12.6 * b, -6); q.lineTo(12.6 * b, -6); q.lineTo(14 * b, 5); q.quadraticCurveTo(0, 9.4, -14 * b, 5); q.closePath(); }); // hung from the waist
    c.fillStyle = m.body; c.beginPath(); c.moveTo(-14 * b, 0.4); c.quadraticCurveTo(0, 4, 14 * b, 0.4); c.lineTo(14 * b, 2.4); c.quadraticCurveTo(0, 6, -14 * b, 2.4); c.fill();
    shape(c, m.body, chest);
    within(c, chest, (q) => {
      q.fillStyle = m.panel; q.beginPath(); q.moveTo(x - 10, -31); q.lineTo(x + 10, -31); q.lineTo(x + 11, -17); q.lineTo(x, -7.4); q.lineTo(x - 11, -17); q.closePath(); q.fill();
      q.strokeStyle = darker(m.body, 0.4); q.lineWidth = 1.3; q.stroke();
      q.fillStyle = lighter(m.panel, 0.45); q.fillRect(x - 8.4, -29.6, 12, 2);
      q.fillStyle = m.mark; arrow(q, x, -25.4, 7, 6, 4.8);
      sheen(q, b);
    });
    shape(c, m.body, rrect(x - 9.6, -36, 19.2, 5.4, 2.6), 1.6);
  },
  bag(c, o, b, f) { strap(c, f * 3 + 9, -33.4, -13 * b, 0, '#d8a25e', 4.8); },
  bags(c, o, b, f) { // both straps of what is on the back, and what holds them together
    for (const x of [-8.4, 7.4]) strap(c, f * 3 + x, -34, f * 2 + x * 1.24, -8, '#2f8f84', 4.6);
    shape(c, '#e3a33c', rrect(f * 3 - 6.6, -20.6, 12.6, 4.4, 1.6), 1.2);
  },
};
function strap(c, x0, y0, x1, y1, col, w = 4.4) { c.lineCap = 'butt'; for (const [tone, wide] of [[INK, w + 2.6], [col, w], [lighter(col, 0.4), 0.9]]) { c.strokeStyle = tone; c.lineWidth = wide; c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1, y1); c.stroke(); } }
/** The light on a body: warm on the left, plum on the right. */
function sheen(c, b) {
  const g = c.createLinearGradient(-14 * b, 0, 15 * b, 0);
  g.addColorStop(0, 'rgba(255,240,210,.20)'); g.addColorStop(0.42, 'rgba(255,240,210,0)'); g.addColorStop(0.62, 'rgba(42,14,48,0)'); g.addColorStop(1, 'rgba(42,14,48,.36)');
  c.fillStyle = g; c.fillRect(-26, -36, 52, 70);
}
/** A part that looks the same on everybody: from the pictures people.js keeps, when it keeps them (`part(ctx, key, box, draw)`), else drawn. */
const PART = { ox: 22, oy: 26, w: 44, h: 46 };
const part = (c, cache, key, make, box = PART) => { if (cache?.part) cache.part(c, key, box, make); else make(c); };
/** On each shoulder, and on each knee: soft ones, or domes. */
function pad(c, o, x, y, a, far, knee, cache) {
  c.save(); c.translate(x, y); c.rotate(-a * (knee ? 1 : 0.45));
  part(c, cache, `${o.over}${o.over === 'plate' && o.iron ? o.iron.dome + o.iron.body : ''}${far ? 1 : 0}${knee ? 1 : 0}`, (g) => drawPad(g, o, far, knee), knee ? KNEE : SHOULDER);
  c.restore();
}
const GUN = { ox: 18, oy: 16, w: 54, h: 34 }, KNEE = { ox: 8, oy: 8, w: 18, h: 16 }, SHOULDER = { ox: 13, oy: 13, w: 26, h: 26 };
function drawPad(c, o, far, knee) {
  const m = o.iron || PLUM, hard = o.over === 'plate', k = far ? 0.2 : 0, tone = hard ? m.dome : PADS.armor;
  if (knee) shape(c, darker(tone, k), oval(1.4, 0, hard ? 5.2 : 4.7, hard ? 5.8 : 5.2), 1.7);
  else if (hard) {
    const lame = (y, w, h) => (q) => { q.moveTo(-w, y); q.bezierCurveTo(-w, y - h, w, y - h, w, y); q.quadraticCurveTo(w * 0.9, y + 2.4, w * 0.6, y + 2); q.quadraticCurveTo(0, y + 4.2, -w * 0.6, y + 2); q.quadraticCurveTo(-w * 0.9, y + 2.4, -w, y); q.closePath(); };
    shape(c, darker(m.body, k), lame(6.6, 8.6, 14)); // one under the other, like a roof
    shape(c, darker(tone, k), lame(1, 10.6, 14.4)); c.fillStyle = lighter(tone, far ? 0.1 : 0.5); c.beginPath(); c.ellipse(-3.4, -5.4, 4.2, 1.7, -0.42, 0, TAU); c.fill();
    c.strokeStyle = darker(tone, 0.4); c.lineWidth = 1.2; c.beginPath(); c.moveTo(-9.4, -0.6); c.quadraticCurveTo(0, 2.4, 9.4, -0.6); c.stroke();
  } else {
    shape(c, darker(tone, k), oval(-0.2, 1.6, 8.6, 7.4)); c.strokeStyle = darker(tone, 0.5); c.lineWidth = 1.5; c.beginPath(); c.moveTo(-7, 3.4); c.quadraticCurveTo(0, 6.4, 6.8, 3.2); c.stroke();
    c.strokeStyle = lighter(tone, far ? 0.1 : 0.45); c.lineWidth = 2.2; c.beginPath(); c.moveTo(-5, -1.6); c.quadraticCurveTo(-2, -3.6, 1.6, -3.2); c.stroke();
  }
}
/** What they take: whatever was nearest, and some of it will not go in. */
const SACK = { ox: 28, oy: 30, w: 46, h: 54 };
function fullSack(c) {
  limbLine(c, -10, -8, -17, -22, 2.8, '#8f9aa3'); shape(c, '#e2b04a', rrect(-7, -24, 9, 12, 1.6), 1.6);
  shape(c, '#b08a58', (q) => { q.moveTo(8, -14); q.bezierCurveTo(-6, -20, -25, -9, -23, 8); q.bezierCurveTo(-22, 22, 0, 24, 8, 14); q.bezierCurveTo(14, 6, 14, -8, 8, -14); q.closePath(); });
  c.fillStyle = lighter('#b08a58', 0.24); c.beginPath(); c.ellipse(-11, -4, 5.4, 3, -0.7, 0, TAU); c.fill(); c.strokeStyle = darker('#b08a58', 0.34); c.lineWidth = 1.5; c.beginPath(); c.moveTo(6, -10); c.quadraticCurveTo(-1, -6, -2, 2); c.moveTo(-14, 16); c.quadraticCurveTo(-7, 13, -5, 7); c.stroke();
}
const plus = (c, x, y, r) => { c.fillStyle = '#fbf3df'; c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill(); c.fillStyle = '#3d9a68'; const t = r * 0.27, l = r * 0.68; c.fillRect(x - l, y - t, l * 2, t * 2); c.fillRect(x - t, y - l, t * 2, l * 2); };
/** Bandages, at the hip: round-shouldered, brown leather. The origin is where the strap meets it. */
function satchel(c) {
  const hide = '#b8663a';
  c.scale(1.2, 1.2);
  shape(c, hide, (q) => { q.moveTo(-10.4, 14); q.quadraticCurveTo(-12, 0.6, -4, -0.4); q.lineTo(5, -0.4); q.quadraticCurveTo(12.6, 0.6, 11, 14); q.quadraticCurveTo(0, 16.4, -10.4, 14); q.closePath(); }, 1.8);
  c.fillStyle = lighter(hide, 0.3); c.beginPath(); c.roundRect(-6.4, 1.2, 9, 2, 1); c.fill(); c.fillStyle = darker(hide, 0.28); c.beginPath(); c.moveTo(-10.4, 14); c.quadraticCurveTo(0, 16.4, 11, 14); c.lineTo(11.2, 11.8); c.quadraticCurveTo(0, 14.2, -10.7, 11.8); c.fill();
  plus(c, 0.2, 7.4, 5);
}
/** The doctor's case, on the back: a chest with brass on its corners, as wide as they are. The origin is the middle of it. */
function doctorsCase(c) {
  c.strokeStyle = INK; c.lineWidth = 6; c.beginPath(); c.arc(-1, -16, 5.4, Math.PI, TAU); c.stroke(); c.strokeStyle = '#8a5433'; c.lineWidth = 2.6; c.stroke();
  shape(c, '#2f9a8e', (q) => { q.moveTo(-14, 15); q.lineTo(-14, -8); q.quadraticCurveTo(-13, -17, -4, -17); q.lineTo(8, -17); q.lineTo(12, -8); q.lineTo(12, 15); q.closePath(); });
  c.fillStyle = 'rgba(255,248,226,.35)'; c.beginPath(); c.roundRect(-9.4, -14.6, 9, 2.4, 1.2); c.fill();
  c.fillStyle = '#e3a33c'; c.fillRect(-14, 11, 26, 4.2); c.fillRect(-14, -8.6, 26, 2.8); c.fillStyle = 'rgba(42,14,48,.28)'; c.fillRect(-14, 13.8, 26, 1.4);
  plus(c, -5, 2.6, 6.6);
}

/** Who knots a scarf over their work clothes. */
const SCARF = new Set(['farmer', 'mechanic', 'engineer', 'militia', 'base']);
export function drawTorsoOf(ctx, outfit, look, face, role) {
  const b = look.build * (outfit.bulky || 1);
  const long = outfit.wear.includes('coat') ? 13 : outfit.wear.includes('robe') ? 26 : 0;
  const t = trunk(b, long);
  shape(ctx, outfit.top, t);
  within(ctx, t, (c) => {
    for (const w of outfit.wear) { c.save(); TORSO[w]?.(c, outfit, b, face); c.restore(); }
    sheen(c, b);
    c.fillStyle = 'rgba(42,14,48,.22)'; c.beginPath(); c.ellipse(face * 3, -33.5, 9.5, 4.5, 0, 0, TAU); c.fill(); // under the chin
  });
  if (outfit.over) { ctx.save(); OVER[outfit.over](ctx, outfit, b, face); ctx.restore(); }
  if (outfit.band) { // the colour of where they are from: twice round the neck, and the ends of it behind them
    const x = face * 3, c1 = outfit.band, low = darker(c1, 0.24);
    for (const [y, l, tone] of [[-30, 27, low], [-32.6, 25, c1]]) shape(ctx, tone, (c) => { c.moveTo(-6, y - 2); c.quadraticCurveTo(-l * 0.6, y - 4.4, -l, y + (tone === low ? 8 : 0.6)); c.lineTo(-l + 3.4, y + (tone === low ? 12.4 : 6.4)); c.quadraticCurveTo(-l * 0.5, y + 4.6, -5, y + 5.4); c.closePath(); }, 1.6);
    shape(ctx, low, (c) => { c.moveTo(x - 12, -31.6); c.quadraticCurveTo(x, -26, x + 12, -31.6); c.quadraticCurveTo(x + 12.6, -26, x + 9, -24.4); c.quadraticCurveTo(x, -20.2, x - 9, -24.4); c.quadraticCurveTo(x - 12.6, -26, x - 12, -31.6); c.closePath(); }, 1.6);
    shape(ctx, c1, (c) => { c.moveTo(x - 11.4, -37); c.quadraticCurveTo(x, -31.4, x + 11.4, -37); c.quadraticCurveTo(x + 13, -31.4, x + 10.6, -29.6); c.quadraticCurveTo(x, -24.2, x - 10.6, -29.6); c.quadraticCurveTo(x - 13, -31.4, x - 11.4, -37); c.closePath(); }, 1.6);
  } else if (look.scarf && SCARF.has(role) && !PADS[outfit.over]) {
    const x = face * 3, low = darker(look.mine, 0.22);
    shape(ctx, low, (c) => { c.moveTo(x - 5, -31); c.lineTo(x + 5.5, -31); c.lineTo(x + 0.4, -20.5); c.closePath(); }, 1.3);
    shape(ctx, look.mine, (c) => { c.moveTo(x - 9.4, -34.6); c.quadraticCurveTo(x, -29.4, x + 9.4, -34.6); c.lineTo(x + 8.6, -30.6); c.quadraticCurveTo(x, -25.4, x - 8.6, -30.6); c.closePath(); }, 1.3);
  }
}

// -------------------------------------------------------------------- head ---
/** The head, origin at the chin line of the neck. `f` -1..1 is how far it is turned. */
function skull(look) {
  const w = 15.6 - look.face * 1.4, h = 17 + look.face * 1.4, j = 0.62 + look.jaw * 0.26;
  return (c) => {
    c.moveTo(-w, -19); c.bezierCurveTo(-w, -19 - h * 0.98, w, -19 - h * 0.98, w, -19);
    c.bezierCurveTo(w, -11, w * j, -1.2, 0, -0.6); c.bezierCurveTo(-w * j, -1.2, -w, -11, -w, -19); c.closePath();
  };
}

const BACK = { // hair that falls behind the head
  bob: (c) => { c.moveTo(-17, -22); c.bezierCurveTo(-21, -8, -18, -1, -13, 0); c.lineTo(13, 0); c.bezierCurveTo(18, -1, 21, -8, 17, -22); },
  long: (c) => { c.moveTo(-16.5, -22); c.bezierCurveTo(-22, -4, -19, 10, -14, 13); c.quadraticCurveTo(0, 17, 14, 13); c.bezierCurveTo(19, 10, 22, -4, 16.5, -22); },
  waves: (c) => { c.moveTo(-17, -22); c.bezierCurveTo(-24, -14, -17, -8, -21, -1); c.bezierCurveTo(-23, 6, -14, 9, -10, 7); c.lineTo(10, 7); c.bezierCurveTo(14, 9, 23, 6, 21, -1); c.bezierCurveTo(17, -8, 24, -14, 17, -22); },
  fringe: (c) => { c.moveTo(-17, -22); c.bezierCurveTo(-20, -8, -18, 4, -13, 5); c.lineTo(13, 5); c.bezierCurveTo(18, 4, 20, -8, 17, -22); },
};
const BEHIND = { // things gathered up: drawn away from the way they face
  pony: (c) => { c.moveTo(-12, -30); c.bezierCurveTo(-27, -34, -29, -12, -22, -4); c.bezierCurveTo(-20, -12, -20, -20, -11, -24); },
  tail: (c) => { c.moveTo(-13, -14); c.bezierCurveTo(-21, -14, -23, -4, -19, 3); c.bezierCurveTo(-17, -3, -15, -7, -11, -9); },
  bun: oval(-9, -37, 7.2, 6.6),
  puffs: (c) => { oval(-14.5, -31, 7.8, 7.6)(c); oval(14.5, -31, 7.8, 7.6)(c); },
  braids: (c) => { for (const s of [-1, 1]) for (let i = 0; i < 4; i++) oval(s * (16 + i * 0.4), -13 + i * 5, 3.5 - i * 0.3, 3.3)(c); },
};
const cap = (lx, ly, rx, ry, top = 38) => (c) => { // the hairline, as a curve from ear to ear
  c.moveTo(-16.4, -17); c.bezierCurveTo(-18.6, -26, -16.5, -top, 0, -top); c.bezierCurveTo(16.5, -top, 18.6, -26, 16.4, -17);
  c.bezierCurveTo(15.5, -20, rx + 2, ry + 3, rx, ry); c.quadraticCurveTo((lx + rx) / 2, Math.min(ly, ry) - 2, lx, ly); c.bezierCurveTo(lx - 2, ly + 3, -15.5, -20, -16.4, -17); c.closePath();
};
const FRONT = {
  crop: cap(-11, -26, 11, -27), buzz: cap(-12, -28, 12, -28, 36.4), bun: cap(-9, -29, 9, -29, 37), pony: cap(-9, -28, 10, -29, 37.4), tail: cap(-10, -28, 11, -29, 37), braids: cap(-9, -28, 9, -28, 37.4), puffs: cap(-9, -28, 9, -28, 37),
  side: (c) => { c.moveTo(-16.6, -16); c.bezierCurveTo(-20, -30, -14, -41, 2, -39.5); c.bezierCurveTo(15, -39, 18.8, -28, 16.6, -16); c.bezierCurveTo(16, -22, 14, -26, 10, -28.5); c.bezierCurveTo(2, -24, -8, -24, -12.5, -27); c.bezierCurveTo(-15, -23, -16, -19, -16.6, -16); c.closePath(); },
  swept: (c) => { c.moveTo(-16.4, -16); c.bezierCurveTo(-19, -32, -10, -42, 6, -40); c.bezierCurveTo(19, -38, 19, -25, 16.5, -17); c.bezierCurveTo(16, -24, 11, -29, 2, -30); c.bezierCurveTo(-6, -30, -13, -26, -16.4, -16); c.closePath(); },
  quiff: (c) => { c.moveTo(-16, -17); c.bezierCurveTo(-18, -28, -15, -36, -8, -37); c.bezierCurveTo(-4, -46, 15, -46, 15, -36); c.bezierCurveTo(18, -31, 17.4, -22, 16, -17); c.bezierCurveTo(15, -23, 13, -27, 9, -29); c.quadraticCurveTo(0, -31, -10, -28); c.bezierCurveTo(-13.5, -25, -15, -22, -16, -17); c.closePath(); },
  flat: (c) => { c.moveTo(-16, -17); c.lineTo(-15.6, -38); c.quadraticCurveTo(0, -42, 15.6, -38); c.lineTo(16, -17); c.bezierCurveTo(15, -23, 13, -27, 10, -28); c.lineTo(-10, -28); c.bezierCurveTo(-13, -27, -15, -23, -16, -17); c.closePath(); },
  curls: (c) => { for (const [x, y, r] of [[-14, -22, 6], [-13, -31, 7], [-5, -37, 7.4], [5, -37, 7.4], [13, -31, 7], [14, -22, 6], [0, -32, 8]]) oval(x, y, r, r)(c); },
  afro: (c) => { c.moveTo(-15, -16); c.bezierCurveTo(-29, -20, -25, -47, 0, -47); c.bezierCurveTo(25, -47, 29, -20, 15, -16); c.bezierCurveTo(15, -23, 12, -27.5, 7, -28); c.lineTo(-7, -28); c.bezierCurveTo(-12, -27.5, -15, -23, -15, -16); c.closePath(); },
  mop: (c) => { c.moveTo(-17, -15); c.bezierCurveTo(-21, -34, -12, -41, 1, -40); c.bezierCurveTo(14, -41, 21, -32, 17, -15); c.lineTo(14, -21); c.lineTo(10.5, -24); c.lineTo(6, -21.5); c.lineTo(1, -25); c.lineTo(-5, -21.5); c.lineTo(-9.5, -25); c.lineTo(-13.5, -20); c.closePath(); },
  bob: (c) => { c.moveTo(-17.4, -9); c.bezierCurveTo(-20.4, -33, -13, -40, 0, -40); c.bezierCurveTo(13, -40, 20.4, -33, 17.4, -9); c.bezierCurveTo(15, -14, 14.6, -21, 12, -26); c.bezierCurveTo(4, -24, -5, -26, -8, -29); c.bezierCurveTo(-11, -23, -14, -17, -17.4, -9); c.closePath(); },
  long: (c) => { c.moveTo(-17.4, -8); c.bezierCurveTo(-20, -33, -13, -40, 0, -39.6); c.bezierCurveTo(13, -40, 20, -33, 17.4, -8); c.bezierCurveTo(15.6, -17, 13, -26, 2, -31); c.bezierCurveTo(-9, -27, -14, -19, -17.4, -8); c.closePath(); },
  waves: (c) => { c.moveTo(-18, -9); c.bezierCurveTo(-21, -33, -13, -41, 3, -40); c.bezierCurveTo(16, -39, 20, -30, 18, -9); c.bezierCurveTo(16.5, -18, 14, -24, 9, -29); c.bezierCurveTo(-2, -25, -13, -24, -18, -9); c.closePath(); },
  fringe: (c) => { c.moveTo(-17.4, -8); c.bezierCurveTo(-20.4, -33, -13, -40, 0, -40); c.bezierCurveTo(13, -40, 20.4, -33, 17.4, -8); c.bezierCurveTo(15.6, -13, 15, -19, 13.6, -23.4); c.quadraticCurveTo(0, -26, -13.6, -23.4); c.bezierCurveTo(-15, -19, -15.6, -13, -17.4, -8); c.closePath(); },
  pixie: (c) => { c.moveTo(-16.4, -13); c.bezierCurveTo(-20, -31, -12, -40, 2, -39); c.bezierCurveTo(16, -39, 19, -28, 16.6, -14); c.bezierCurveTo(15.5, -20, 14, -23, 12, -24.6); c.lineTo(6, -24); c.lineTo(-2, -27.5); c.lineTo(-9, -24.4); c.bezierCurveTo(-13, -22, -15, -18, -16.4, -13); c.closePath(); },
  tuft: (c) => { c.moveTo(-8, -33.6); c.bezierCurveTo(-6, -37.4, -1, -38.6, 2, -41); c.bezierCurveTo(4.6, -42.6, 6.4, -39.4, 3.6, -38.8); c.bezierCurveTo(5.4, -37.2, 7.4, -35.4, 9, -33.4); c.bezierCurveTo(4, -35.4, -2, -35.6, -8, -33.6); c.closePath(); }, // all a baby has
  bald: null,
};

const BEARD = {
  full: (c) => { c.moveTo(-15, -17); c.bezierCurveTo(-15.5, -4, -8, 3.6, 0, 3.6); c.bezierCurveTo(8, 3.6, 15.5, -4, 15, -17); c.bezierCurveTo(12, -12, 9, -11.2, 5.5, -11.4); c.quadraticCurveTo(0, -13, -5.5, -11.4); c.bezierCurveTo(-9, -11.2, -12, -12, -15, -17); c.closePath(); },
  goatee: (c) => { c.moveTo(-5.5, -7); c.bezierCurveTo(-6, 1, -3, 4, 0, 4); c.bezierCurveTo(3, 4, 6, 1, 5.5, -7); c.quadraticCurveTo(0, -5, -5.5, -7); c.closePath(); },
  tache: (c) => { c.moveTo(0, -12.2); c.bezierCurveTo(4, -13.4, 7.5, -11.4, 9, -8); c.bezierCurveTo(5.5, -8.2, 2.6, -8.8, 0, -9.8); c.bezierCurveTo(-2.6, -8.8, -5.5, -8.2, -9, -8); c.bezierCurveTo(-7.5, -11.4, -4, -13.4, 0, -12.2); c.closePath(); },
  chops: (c) => { for (const s of [-1, 1]) { c.moveTo(s * 15.4, -20); c.bezierCurveTo(s * 15.4, -10, s * 11, -4, s * 7.5, -4.5); c.bezierCurveTo(s * 9, -9, s * 11.5, -13, s * 12.5, -20); c.closePath(); } },
};

/** Hats somebody may choose, or choose to leave on the peg. */
const PEG = new Set(['straw', 'goggles', 'hardhat', 'medcap']);
const STRAW = [['#e4bd6a', '#efcf85'], ['#d3a052', '#e2b66c'], ['#ead9a4', '#f7eabf']];
const SHELL = ['#f2c53d', '#f3ecdc', '#e87a3c', '#f2c53d', '#5796bd', '#6ba35a'];
const LENS = ['#9fd9dc', '#f0bf62', '#9fd9dc', '#e4876c', '#a9cf85', '#c9b2e0'];
const HATS = {
  straw(c, f, l) { const [low, top] = STRAW[l.kit % 3]; shape(c, low, oval(0, -30, 25, 6)); shape(c, top, (q) => { q.moveTo(-13, -30); q.bezierCurveTo(-13, -46, 13, -46, 13, -30); q.closePath(); }); c.fillStyle = l.mine; c.beginPath(); c.moveTo(-13, -31); c.lineTo(13, -31); c.lineTo(12.8, -34.6); c.lineTo(-12.8, -34.6); c.fill(); },
  goggles(c, f, l) { for (const [tone, w] of [['#3a2f33', 5], [darker(l.mine, 0.12), 2.8]]) { c.strokeStyle = tone; c.lineWidth = w; c.beginPath(); c.moveTo(-16.6, -27); c.quadraticCurveTo(0, -32, 16.6, -27); c.stroke(); } for (const x of [-6.4, 6.4]) { shape(c, '#b98a45', oval(x + f * 2.5, -30, 5.8, 5.2), 1.4); shape(c, LENS[l.kit], oval(x + f * 2.5, -30, 3.8, 3.3), 0); c.fillStyle = 'rgba(255,255,255,.75)'; c.beginPath(); c.ellipse(x + f * 2.5 - 1.2, -31.2, 1.3, 0.9, -0.5, 0, TAU); c.fill(); } },
  hardhat(c, f, l) { const tone = SHELL[l.kit]; shape(c, tone, (q) => { q.moveTo(-17, -25.5); q.bezierCurveTo(-17, -47, 17, -47, 17, -25.5); q.closePath(); }); shape(c, tone, rrect(-19 + f * 4, -28, 38, 4.4, 2.2)); c.fillStyle = l.scarf ? l.mine : lighter(tone, 0.42); c.beginPath(); c.roundRect(-3 + f * 2, -42.5, 6, 14, 3); c.fill(); },
  medcap(c, f) { shape(c, '#f4f1e8', (q) => { q.moveTo(-14, -29); q.lineTo(-12.4, -39); q.quadraticCurveTo(0, -43, 12.4, -39); q.lineTo(14, -29); q.quadraticCurveTo(0, -33, -14, -29); q.closePath(); }); c.fillStyle = '#3d9a68'; c.fillRect(-3.4 + f * 3, -37, 6.8, 2.3); c.fillRect(-1.15 + f * 3, -39.3, 2.3, 6.8); },
  peaked(c, f) { shape(c, '#3a4e70', (q) => { q.moveTo(-16, -28); q.bezierCurveTo(-21, -42, -8, -43, 0, -43); q.bezierCurveTo(8, -43, 21, -42, 16, -28); q.closePath(); }); shape(c, '#26304a', (q) => { q.moveTo(-13 + f * 5, -28); q.quadraticCurveTo(f * 8, -22, 13 + f * 5, -28); q.quadraticCurveTo(f * 5, -31, -13 + f * 5, -28); q.closePath(); }); c.fillStyle = '#f0c24a'; star(c, f * 5, -35.4, 3.8, 5); },
  helmet(c, f, l, o) {
    const tone = o?.helm || '#6c7142';
    shape(c, tone, (q) => { q.moveTo(-18, -21); q.bezierCurveTo(-20, -46, 20, -46, 18, -21); q.quadraticCurveTo(15, -26, 0, -26.5); q.quadraticCurveTo(-15, -26, -18, -21); q.closePath(); });
    c.strokeStyle = 'rgba(255,244,214,.35)'; c.lineWidth = 2.2; c.beginPath(); c.moveTo(-10, -37.5); c.quadraticCurveTo(-4, -41, 3, -40.6); c.stroke();
    c.strokeStyle = o?.over === 'plate' ? (o.iron || PLUM).panel : darker(tone, 0.34); c.lineWidth = o?.over === 'plate' ? 2.8 : 1.6; c.beginPath(); c.moveTo(-17, -25.5); c.quadraticCurveTo(0, -31, 17, -25.5); c.stroke();
    if (o?.over === 'plate') shape(c, (o.iron || PLUM).panel, (q) => { q.moveTo(-3.4 + f * 3, -29); q.quadraticCurveTo(-4 + f * 3, -43.4, f * 3, -43.6); q.quadraticCurveTo(4 + f * 3, -43.4, 3.4 + f * 3, -29); q.closePath(); }, 1.5);
    if (o?.cross) { c.fillStyle = '#3d9a68'; c.fillRect(-4.8 + f * 5, -36.6, 9.6, 3.4); c.fillRect(-1.7 + f * 5, -39.7, 3.4, 9.6); }
  },
  visor(c, f, l, o) { shape(c, '#4a4852', (q) => { q.moveTo(-18.5, -14); q.bezierCurveTo(-21, -46, 21, -46, 18.5, -14); q.lineTo(12, -8); q.lineTo(-12, -8); q.closePath(); }); shape(c, o?.tone || '#e2543a', rrect(-13 + f * 4, -25, 26, 8, 3.4), 1.2); c.fillStyle = 'rgba(255,230,200,.6)'; c.beginPath(); c.roundRect(-10 + f * 4, -23.6, 8, 2.2, 1); c.fill(); },
  bucket(c, f, l, o) { shape(c, '#8f8a80', (q) => { q.moveTo(-17, -9); q.lineTo(-16, -39); q.quadraticCurveTo(0, -43, 16, -39); q.lineTo(17, -9); q.quadraticCurveTo(0, -5, -17, -9); q.closePath(); }); c.fillStyle = INK; c.beginPath(); c.roundRect(-11 + f * 4, -25, 22, 5, 1.6); c.fill(); c.fillStyle = '#f0a53a'; for (const x of [-5, 5]) { c.beginPath(); c.arc(x + f * 4, -22.5, 1.7, 0, TAU); c.fill(); } c.fillStyle = o?.tone || '#a8643c'; c.beginPath(); c.roundRect(-14, -38, 9, 9, 1.4); c.fill(); },
  mask(c, f, l, o) { shape(c, o?.tone || '#b5502b', (q) => { q.moveTo(-16, -15); q.quadraticCurveTo(0, -19, 16, -15); q.lineTo(9, 1); q.quadraticCurveTo(f * 3, 7, -9, 1); q.closePath(); }); shape(c, '#4a3a34', (q) => { q.moveTo(-17, -24); q.bezierCurveTo(-17, -43, 17, -43, 17, -24); q.quadraticCurveTo(0, -30, -17, -24); q.closePath(); }); },
  hood(c, f) { c.beginPath(); c.moveTo(-20, 3); c.bezierCurveTo(-25, -44, 25, -44, 20, 3); c.lineTo(11, 1); c.bezierCurveTo(17, -30, -17, -30, -11, 1); c.closePath(); c.strokeStyle = INK; c.lineWidth = LINE * 2; c.stroke(); c.fillStyle = '#5a3f66'; c.fill(); },
  headband(c, f, l, o) { const tone = o?.tone || '#b5502b', s = f >= 0 ? -1 : 1; for (const [y, d] of [[-24, 7], [-27, 0]]) shape(c, darker(tone, d ? 0.26 : 0.1), (q) => { q.moveTo(s * 15, y - 2); q.lineTo(s * 28, y - 1 + d); q.lineTo(s * 25.6, y + 4 + d); q.lineTo(s * 15, y + 3); q.closePath(); }, 1.4); shape(c, tone, (q) => { q.moveTo(-17, -22.6); q.quadraticCurveTo(0, -29, 17, -22.6); q.lineTo(16.6, -30); q.quadraticCurveTo(0, -36.6, -16.6, -30); q.closePath(); }, 1.6); },
  wrap(c, f, l, o) { const tone = o?.tone || '#a8763e'; shape(c, tone, (q) => { q.moveTo(-18, -18); q.bezierCurveTo(-22, -45, 22, -45, 18, -18); q.quadraticCurveTo(14, -25.6, 0, -26); q.quadraticCurveTo(-14, -25.6, -18, -18); q.closePath(); }); c.strokeStyle = darker(tone, 0.32); c.lineWidth = 1.5; c.beginPath(); c.moveTo(-15.6, -31); c.quadraticCurveTo(-2, -36, 14, -36.6); c.moveTo(-17.4, -25.4); c.quadraticCurveTo(0, -31.6, 16.6, -30.4); c.stroke(); shape(c, darker(tone, 0.12), (q) => { q.moveTo(-15.6, -11); q.quadraticCurveTo(0, -15, 15.6, -11); q.lineTo(10, 1.6); q.quadraticCurveTo(f * 3, 6, -10, 1.6); q.closePath(); }, 1.8); },
  beret(c, f, l, o) { const tone = o?.tone || '#8a4a52', s = f >= 0 ? -1 : 1; shape(c, tone, (q) => { q.moveTo(-15.6, -28); q.bezierCurveTo(s * 25, -30, s * 26, -42, s * 6, -43); q.bezierCurveTo(-s * 8, -44, -s * 19, -36, 15.6 * -s, -28); q.quadraticCurveTo(0, -33, 15.6 * s, -28); q.closePath(); }); shape(c, darker(tone, 0.34), (q) => { q.moveTo(-16.4, -25.4); q.quadraticCurveTo(0, -31.6, 16.4, -25.4); q.lineTo(16, -29.4); q.quadraticCurveTo(0, -35.6, -16, -29.4); q.closePath(); }, 1.3); shape(c, '#f0c24a', oval(f * 7, -31.6, 2.7, 2.9), 1); },
  brim(c, f) { shape(c, '#6b4a2e', oval(f * 2, -29, 24, 5.4)); shape(c, '#83603c', (q) => { q.moveTo(-12.5, -30); q.bezierCurveTo(-13, -44, -4, -42, 0, -40.5); q.bezierCurveTo(4, -42, 13, -44, 12.5, -30); q.closePath(); }); c.fillStyle = '#3a2a22'; c.fillRect(-12.4, -33.6, 24.8, 3); },
  // What only the few wear.
  flowers(c, f, l) { c.strokeStyle = '#3f7a4a'; c.lineWidth = 3.6; c.beginPath(); c.moveTo(-16.4, -26); c.quadraticCurveTo(0, -35, 16.4, -26); c.stroke(); for (const [x, y, r, q] of [[-14.4, -28.4, 4, '#f1e3c0'], [-7.6, -32, 4.8, '#e2552f'], [0.6, -33.6, 5.6, '#f0a53a'], [8.6, -31.8, 4.8, '#f1e3c0'], [14.6, -28.2, 4, '#d8648a']]) { shape(c, q, (z) => { for (let i = 0; i < 5; i++) oval(x + f * 2 + cos(i * 1.257 - 0.3) * r * 0.62, y + sin(i * 1.257 - 0.3) * r * 0.62, r * 0.5, r * 0.5)(z); }, 0.9); c.fillStyle = q; c.beginPath(); c.arc(x + f * 2, y, r * 0.6, 0, TAU); c.fill(); c.fillStyle = '#7a4a22'; c.beginPath(); c.arc(x + f * 2, y, r * 0.34, 0, TAU); c.fill(); } },
  welder(c, f, l) { shape(c, '#c99a3f', (q) => { q.moveTo(-17, -26); q.bezierCurveTo(-18, -44, 18, -44, 17, -26); q.quadraticCurveTo(0, -31, -17, -26); q.closePath(); }); shape(c, '#4b555e', (q) => { q.moveTo(-13.4 + f * 3, -29); q.lineTo(-15 + f * 3, -46); q.quadraticCurveTo(f * 3, -53, 15 + f * 3, -46); q.lineTo(13.4 + f * 3, -29); q.quadraticCurveTo(f * 3, -33, -13.4 + f * 3, -29); q.closePath(); }); shape(c, '#7fe0d8', rrect(-8.6 + f * 3, -44.6, 17.2, 6.6, 2), 1.2); c.fillStyle = 'rgba(255,255,255,.7)'; c.beginPath(); c.roundRect(-6.4 + f * 3, -43.4, 6, 1.9, 0.9); c.fill(); },
  lamp(c, f, l) { c.strokeStyle = '#3a2f33'; c.lineWidth = 4.6; c.beginPath(); c.moveTo(-16.6, -26.4); c.quadraticCurveTo(0, -32.4, 16.6, -26.4); c.stroke(); shape(c, '#c99a3f', oval(f * 4.6, -31.4, 6.6, 6.4), 1.5); shape(c, '#fff2b8', oval(f * 4.6, -31.4, 4.2, 4), 0.8); c.fillStyle = 'rgba(255,236,150,.34)'; c.beginPath(); c.arc(f * 4.6, -31.4, 10.4, 0, TAU); c.fill(); },
  band(c, f, l) { shape(c, '#c8402f', (q) => { q.moveTo(-16.8, -24); q.quadraticCurveTo(0, -30.6, 16.8, -24); q.lineTo(16.4, -29.6); q.quadraticCurveTo(0, -36, -16.4, -29.6); q.closePath(); }, 1.5); c.fillStyle = '#f0c24a'; star(c, f * 5, -30, 4.2, 5); shape(c, '#a8322a', (q) => { const s = f >= 0 ? -1 : 1; q.moveTo(s * 16, -27); q.lineTo(s * 26, -20); q.lineTo(s * 23.6, -26); q.lineTo(s * 27, -31); q.closePath(); }, 1.3); },
  headset(c, f, l) { c.strokeStyle = INK; c.lineWidth = 6.6; c.beginPath(); c.arc(0, -21, 18.4, Math.PI * 1.06, Math.PI * 1.94); c.stroke(); c.strokeStyle = '#f0c24a'; c.lineWidth = 3.4; c.stroke(); for (const s of [-1, 1]) { if (s * f > 0.7) continue; shape(c, '#c8402f', oval(s * 17 - f * 3, -16.6, 4.6, 6.4), 1.5); } const s = f >= 0 ? -1 : 1; c.strokeStyle = '#4b555e'; c.lineWidth = 1.8; c.beginPath(); c.moveTo(s * 16 - f * 3, -12); c.quadraticCurveTo(s * 12, -3, f * 4 + s * 4.6, -3.4); c.stroke(); shape(c, '#4b555e', oval(f * 4 + s * 4, -3.4, 2.4, 1.8), 0.8); },
  circlet(c, f) { c.strokeStyle = INK; c.lineWidth = 5; c.beginPath(); c.moveTo(-17, -25); c.quadraticCurveTo(f * 3, -31.5, 17, -25); c.stroke(); c.strokeStyle = '#f0c24a'; c.lineWidth = 2.6; c.stroke(); shape(c, '#f0c24a', oval(f * 5, -28.6, 4, 4.4), 1.3); shape(c, '#7fd8e8', oval(f * 5, -28.4, 2.2, 2.6), 0.6); },
  laurel(c, f) { for (const s of [-1, 1]) for (let i = 0; i < 5; i++) { const a = 0.42 + i * 0.27, x = s * 17.4 * cos(a - 0.2) + f * 1.6, y = -22 - 15 * sin(a - 0.2); for (const q of [-0.62, 0.62]) shape(c, i % 2 ? '#f0c24a' : '#ffdc7c', oval(x + s * 1.4 * (q > 0 ? 1 : -1), y - 1, 3.7, 1.75, s * (a + 0.7 + q)), 0.9); } },
  pencil(c, f) { const d = f >= 0 ? 1 : -1; c.save(); c.translate(-9 * d, -38); c.rotate(-0.62 * d); shape(c, '#f0c24a', rrect(-14, -1.7, 24, 3.4, 0.6), 1.3); shape(c, '#e2726a', rrect(-17, -1.9, 4, 3.8, 1.4), 1.1); shape(c, '#f3dfb8', (q) => { q.moveTo(10, -1.7); q.lineTo(15.4, 0); q.lineTo(10, 1.7); q.closePath(); }, 1); c.fillStyle = INK; c.beginPath(); c.arc(14.4, 0, 0.8, 0, TAU); c.fill(); c.restore(); },
  toque(c, f) { shape(c, '#fbf6ea', (q) => { q.moveTo(-13, -29); q.lineTo(-13.4, -38); q.bezierCurveTo(-21, -42, -14, -52, -6, -49); q.bezierCurveTo(-3, -55, 6, -55, 8, -49); q.bezierCurveTo(17, -51, 20, -41, 13.4, -38); q.lineTo(13, -29); q.quadraticCurveTo(0, -33, -13, -29); q.closePath(); }); c.strokeStyle = 'rgba(120,90,80,.4)'; c.lineWidth = 1.2; c.beginPath(); for (const x of [-6, 0, 6]) { c.moveTo(x + f * 2, -34); c.lineTo(x + f * 2.4, -42); } c.stroke(); },
  porter(c, f) { shape(c, '#9c3a34', (q) => { q.moveTo(-15.4, -28); q.lineTo(-16.8, -39); q.quadraticCurveTo(0, -45.4, 16.8, -39); q.lineTo(15.4, -28); q.quadraticCurveTo(0, -33, -15.4, -28); q.closePath(); }); c.strokeStyle = '#f0c24a'; c.lineWidth = 2.6; c.beginPath(); c.moveTo(-15.6, -31); c.quadraticCurveTo(0, -36, 15.6, -31); c.stroke(); shape(c, '#2f2530', (q) => { q.moveTo(-12 + f * 5, -28); q.quadraticCurveTo(f * 9, -21.6, 13 + f * 5, -28); q.quadraticCurveTo(f * 5, -31.6, -12 + f * 5, -28); q.closePath(); }, 1.5); },
  sunshade(c, f) { shape(c, '#fbf3e0', (q) => { q.moveTo(-16.6, -24.6); q.quadraticCurveTo(0, -31, 16.6, -24.6); q.lineTo(16.2, -29.4); q.quadraticCurveTo(0, -36, -16.2, -29.4); q.closePath(); }, 1.5); shape(c, '#d8452f', (q) => { q.moveTo(-10 + f * 9, -28.4); q.quadraticCurveTo(f * 15, -21, 12 + f * 11, -26.4); q.quadraticCurveTo(f * 9, -32.4, -10 + f * 9, -28.4); q.closePath(); }, 1.7); },
  swimcap(c, f, l) { const tone = lighter(l.mine, 0.1); shape(c, tone, (q) => { q.moveTo(-17.4, -18); q.bezierCurveTo(-19.6, -44.6, 19.6, -44.6, 17.4, -18); q.quadraticCurveTo(14, -26.6, 0, -27); q.quadraticCurveTo(-14, -26.6, -17.4, -18); q.closePath(); }); c.strokeStyle = 'rgba(255,248,226,.7)'; c.lineWidth = 2.2; c.beginPath(); c.moveTo(-16.4, -25); c.quadraticCurveTo(0, -32, 16.4, -25); c.stroke(); },
  cap(c, f, l) { const tone = darker(l.mine, 0.06); shape(c, tone, (q) => { q.moveTo(-16.5, -26); q.bezierCurveTo(-18, -43, 18, -43, 16.5, -26); q.quadraticCurveTo(0, -31, -16.5, -26); q.closePath(); }); shape(c, darker(tone, 0.22), (q) => { q.moveTo(-10 + f * 9, -28); q.quadraticCurveTo(f * 14, -22, 11 + f * 11, -26.5); q.quadraticCurveTo(f * 9, -31.5, -10 + f * 9, -28); q.closePath(); }); },
  trilby(c, f) { shape(c, '#3a2c4a', oval(f * 2, -29.4, 20.5, 4.4)); shape(c, '#51406a', (q) => { q.moveTo(-13, -30); q.bezierCurveTo(-13.6, -43, -5, -43.4, 0, -41); q.bezierCurveTo(5, -43.4, 13.6, -43, 13, -30); q.closePath(); }); c.fillStyle = '#f0a53a'; c.fillRect(-12.8, -33.8, 25.6, 3); },
  dome() {},
};
/** What comes up over the mouth. */
const COVERED = new Set(['mask', 'wrap']);
/** Hats that sit on the hair and leave it as it is. */
const LIGHT = new Set(['goggles', 'mask', 'headband', 'sunshade', 'flowers', 'lamp', 'band', 'headset', 'circlet', 'laurel', 'pencil']);

/**
 * The whole head. `e` is what the face is doing: {look, blink, mouth, wince,
 * happy}. Also what a portrait is, only bigger.
 */
export function drawHead(ctx, look, outfit, e = {}, extra = {}) {
  const f = Math.max(-1, Math.min(1, e.look ?? 0));
  const skin = extra.pale ? mixHex(look.skin, '#d8d0d4', 0.35) : look.skin;
  const shade = darker(skin, 0.2), hair = look.hair, hs = darker(hair, 0.35), hl = lighter(hair, 0.22);
  const hat = extra.bare || (look.hatless && PEG.has(outfit.hat)) ? null : outfit.hat;
  const flat = hat && !LIGHT.has(hat); // a hat that presses the hair down
  const full = ['visor', 'bucket'].includes(hat);
  const sk = skull(look);
  const back = f >= 0 ? 1 : -1;
  // behind
  if (!full && hat !== 'hood') {
    if (BACK[look.style]) shape(ctx, hs, BACK[look.style]);
    if (BEHIND[look.style] && !(flat && ['bun', 'puffs'].includes(look.style))) {
      ctx.save(); if (!['puffs', 'braids'].includes(look.style)) ctx.scale(back, 1); shape(ctx, hair, BEHIND[look.style]); ctx.restore();
    }
  }
  if (hat === 'hood') shape(ctx, '#3a2844', oval(0, -17, 19, 22));
  // ears: the near one shows, the far one goes behind the cheek as the head turns
  for (const s of [-1, 1]) {
    const x = s * (15.4 - look.face) - f * 3.4;
    if (s * f > 0.55) continue;
    shape(ctx, skin, oval(x, -16.5, 3.5, 4.6)); ctx.fillStyle = shade; ctx.beginPath(); ctx.ellipse(x + s * 0.3, -16.2, 1.6, 2.6, 0, 0, TAU); ctx.fill();
    if (look.earring) { ctx.fillStyle = '#f0c24a'; ctx.beginPath(); ctx.arc(x, -11.4, 1.5, 0, TAU); ctx.fill(); }
  }
  shape(ctx, skin, sk);
  within(ctx, sk, (c) => {
    // light from the upper left, a warm shade under the jaw and down the far side
    const g = c.createRadialGradient(-6 + f * 4, -26, 4, -1, -17, 26);
    g.addColorStop(0, 'rgba(255,246,224,.42)'); g.addColorStop(0.45, 'rgba(255,240,220,0)'); g.addColorStop(0.72, 'rgba(90,20,50,0)'); g.addColorStop(1, 'rgba(90,20,50,.34)');
    c.fillStyle = g; c.fillRect(-24, -44, 48, 50);
    c.fillStyle = look.tone < 5 ? 'rgba(232,92,70,.26)' : 'rgba(170,50,40,.26)';
    for (const s of [-1, 1]) { c.beginPath(); c.ellipse(s * 9 + f * 4.4, -11.6, 3.7, 2.7, 0, 0, TAU); c.fill(); }
    if (look.freckles) { c.fillStyle = 'rgba(150,70,40,.55)'; for (const [x, y] of [[-9.5, -13], [-7, -11.6], [-10.6, -10.8], [7, -13], [9.6, -11.6], [7.6, -10.4]]) { c.beginPath(); c.arc(x + f * 4.4, y, 0.62, 0, TAU); c.fill(); } }
    if (look.beard === 'stubble') { c.fillStyle = darker(skin, 0.42); c.globalAlpha = 0.34; c.beginPath(); BEARD.full(c); c.fill(); c.globalAlpha = 1; }
    if (look.stage === 'elder') { c.strokeStyle = shade; c.lineWidth = 0.9; c.beginPath(); for (const s of [-1, 1]) { c.moveTo(s * 7 + f * 4.4, -12.4); c.quadraticCurveTo(s * 9 + f * 4.4, -10, s * 7.4 + f * 4.4, -7); } c.moveTo(-6 + f * 3, -28.6); c.quadraticCurveTo(f * 3, -30, 6 + f * 3, -28.6); c.stroke(); }
  });
  if (!full) drawFeatures(ctx, look, skin, shade, f, e, hat);
  // beard, hair, hat
  if (BEARD[look.beard] && look.beard !== 'stubble' && !COVERED.has(hat)) {
    ctx.save(); ctx.translate(f * (look.beard === 'full' || look.beard === 'chops' ? 1.4 : 4.4), 0); shape(ctx, hair, BEARD[look.beard], 1.2);
    ctx.restore(); drawMouth(ctx, look, f, e);
  }
  const front = FRONT[look.style];
  if (front && !full && hat !== 'hood') {
    ctx.save(); if (!['side', 'swept', 'quiff', 'bob', 'waves', 'pixie'].includes(look.style) || f >= 0) ctx.scale(1, 1); else ctx.scale(-1, 1);
    if (flat) { ctx.beginPath(); ctx.rect(-30, -29, 60, 60); ctx.clip(); }
    if (look.style === 'curls') { for (const pass of [1, 0]) { ctx.beginPath(); front(ctx); if (pass) { ctx.strokeStyle = INK; ctx.lineWidth = LINE * 2; ctx.stroke(); } else { ctx.fillStyle = hair; ctx.fill('nonzero'); } } } else shape(ctx, look.style === 'buzz' ? mixHex(hair, skin, 0.32) : hair, front);
    within(ctx, front, (c) => {
      c.strokeStyle = hl; c.lineWidth = 3; c.lineCap = 'round'; c.globalAlpha = 0.6; c.beginPath(); c.arc(-1, -20, 15.6, Math.PI * 1.16, Math.PI * 1.44); c.stroke(); c.globalAlpha = 1;
      const g = c.createLinearGradient(-4, 0, 20, 0); g.addColorStop(0, 'rgba(30,8,36,0)'); g.addColorStop(1, 'rgba(30,8,36,.42)'); c.fillStyle = g; c.fillRect(-30, -50, 60, 60);
    });
    ctx.restore();
  } else if (look.style === 'bald' && !hat) {
    for (const s of [-1, 1]) if (s * f < 0.5) shape(ctx, hair, oval(s * 15 - f * 2, -20, 2.6, 5), 1.4);
  }
  if ((look.glasses || outfit.glasses) && !full && !COVERED.has(hat)) drawGlasses(ctx, f);
  if (hat && HATS[hat]) { ctx.save(); HATS[hat](ctx, f, look, outfit); ctx.restore(); }
  if (extra.bandage) { ctx.save(); ctx.beginPath(); sk(ctx); ctx.clip(); ctx.rotate(-0.12); ctx.fillStyle = '#f3ead8'; ctx.fillRect(-24, -31, 48, 6.4); ctx.fillStyle = '#c8402f'; ctx.beginPath(); ctx.ellipse(6, -27.8, 2.8, 2, 0, 0, TAU); ctx.fill(); ctx.restore(); }
  if (hat === 'dome') {
    ctx.beginPath(); oval(0, -18, 22, 22.5)(ctx); ctx.fillStyle = 'rgba(190,235,240,.20)'; ctx.fill(); ctx.strokeStyle = INK; ctx.lineWidth = LINE * 1.6; ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,.8)'; ctx.lineWidth = 2.4; ctx.lineCap = 'round'; ctx.beginPath(); ctx.arc(0, -18, 17.6, Math.PI * 1.1, Math.PI * 1.36); ctx.stroke();
    shape(ctx, '#4a4e55', rrect(-15, 0, 30, 5.6, 2.8));
  }
}

function drawFeatures(ctx, look, skin, shade, f, e, hat) {
  const ex = 6.1 - abs(f) * 0.5, ey = -16.4, ox = f * 4.6;
  const open = Math.max(0.06, (1 - (e.blink || 0)) * (e.wince ? 0.45 : 1)), scared = e.sad && e.mouth > 0.3;
  const r = (isSmall(look) ? 3.2 + (look.head - 1.1) * 1.2 : 2.7 + look.eyes * 0.3) * (scared ? 1.16 : 1); // a child's are bigger for their face
  for (const s of [-1, 1]) {
    const k = 1 - Math.max(0, s * f) * 0.2, x = s * ex + ox;
    if (open < 0.35) {
      ctx.strokeStyle = INK; ctx.lineWidth = 1.5; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(x - r * k, ey + 0.4); ctx.quadraticCurveTo(x, ey + (e.happy ? -2 : 2.2), x + r * k, ey + 0.4); ctx.stroke();
    } else {
      ctx.fillStyle = '#fffaf0'; ctx.beginPath(); ctx.ellipse(x, ey, r * 1.12 * k, r * 1.34 * open, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = look.iris; ctx.beginPath(); ctx.ellipse(x + f * 0.9, ey + 0.3, r * 0.82 * k, r * 1.02 * open, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = '#1b1016'; ctx.beginPath(); ctx.ellipse(x + f * 0.9, ey + 0.4, r * 0.5 * k, r * 0.66 * open, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(x + f * 0.9 - 0.8, ey - 0.8, 0.85, 0, TAU); ctx.fill();
      ctx.strokeStyle = INK; ctx.lineWidth = 1.5; ctx.lineCap = 'round'; ctx.beginPath(); ctx.ellipse(x, ey, r * 1.2 * k, r * 1.42 * open, 0, Math.PI * 1.12, Math.PI * 1.88); ctx.stroke();
      if (look.lashes) { ctx.lineWidth = 1.2; ctx.beginPath(); ctx.moveTo(x + s * r * 1.05 * k, ey - r * 0.7 * open); ctx.lineTo(x + s * (r * 1.05 * k + 1.7), ey - r * 0.7 * open - 1.3); ctx.stroke(); }
    }
    if (!['helmet'].includes(hat)) {
      ctx.strokeStyle = darker(look.hair, 0.3); ctx.lineWidth = 1.2 + look.brow * 1.1; ctx.lineCap = 'round';
      const by = ey - 5.7 - (e.happy ? 1 : scared ? 1.8 : 0), in_ = e.wince ? 1.6 : e.angry ? 1.8 : scared ? -1.8 : 0;
      ctx.beginPath(); ctx.moveTo(x - s * 2.7 * k, by + in_); ctx.quadraticCurveTo(x, by - 1.5 + in_ * 0.4, x + s * 3.3 * k, by + 0.5); ctx.stroke();
    }
  }
  if (COVERED.has(hat)) return;
  // nose: a soft bump on the side it points to
  const nx = ox * 1.25, nl = 1.5 + look.nose * 1.4, d = f < 0 ? -1 : 1;
  ctx.fillStyle = shade; ctx.globalAlpha = 0.75; ctx.beginPath(); ctx.ellipse(nx + d * 0.5, -11.8, 2 + look.nose * 0.6, nl, 0, 0, TAU); ctx.fill(); ctx.globalAlpha = 1;
  ctx.fillStyle = lighter(skin, 0.28); ctx.beginPath(); ctx.ellipse(nx - d * 0.1, -12.5, 1.4 + look.nose * 0.5, nl * 0.7, 0, 0, TAU); ctx.fill();
  drawMouth(ctx, look, f, e);
}
function drawMouth(ctx, look, f, e) {
  const x = f * 4.6, y = -6.9, w = 3.4 + look.mouth * 1.4, up = e.wince ? -1.6 : e.sad ? -1.3 : e.happy ? 3 : 1.1 + look.mouth * 0.9;
  ctx.lineCap = 'round';
  if ((e.mouth || 0) > 0.18) {
    ctx.beginPath(); ctx.moveTo(x - w, y - 0.6); ctx.quadraticCurveTo(x, y - 0.2, x + w, y - 0.6); ctx.quadraticCurveTo(x + w * 0.7, y + 5 * e.mouth + 0.6, x, y + 5 * e.mouth + 0.6); ctx.quadraticCurveTo(x - w * 0.7, y + 5 * e.mouth + 0.6, x - w, y - 0.6); ctx.closePath();
    ctx.fillStyle = '#6b1f28'; ctx.fill(); ctx.strokeStyle = INK; ctx.lineWidth = 1.2; ctx.stroke();
    ctx.fillStyle = '#fff6e8'; ctx.beginPath(); ctx.roundRect(x - w * 0.7, y - 0.3, w * 1.4, 1.4, 0.6); ctx.fill();
  } else { ctx.strokeStyle = darker(look.skin, 0.62); ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(x - w, y - up * 0.25); ctx.quadraticCurveTo(x, y + up, x + w, y - up * 0.25); ctx.stroke(); }
}
function drawGlasses(ctx, f) {
  ctx.strokeStyle = '#3a2f38'; ctx.lineWidth = 1.5; const o = f * 4.6;
  for (const s of [-1, 1]) { ctx.beginPath(); ctx.roundRect(s * 6.2 + o - 4.9, -21.2, 9.8, 9, 3.8); ctx.fillStyle = 'rgba(210,240,245,.28)'; ctx.fill(); ctx.stroke(); }
  ctx.beginPath(); ctx.moveTo(o - 1.4, -17.4); ctx.lineTo(o + 1.4, -17.4); ctx.moveTo(o - 11, -17.6); ctx.lineTo(-15.4 - f * 2, -18.4); ctx.moveTo(o + 11, -17.6); ctx.lineTo(15.4 - f * 2, -18.4); ctx.stroke();
}

// ------------------------------------------------------------------- tools ---
const TOOLS = {
  hammer(c) { c.rotate(1.35); limbLine(c, 0, 0, 0, 17, 3, '#a8703f'); shape(c, '#8f9aa3', rrect(-6, 14, 12, 6.6, 1.6), 1.6); },
  crate(c, role) { GOODS[role]?.(c); shape(c, '#b97f47', rrect(-5, -13, 21, 19, 2)); c.strokeStyle = darker('#b97f47', 0.35); c.lineWidth = 1.6; c.beginPath(); c.moveTo(-3, -7.4); c.lineTo(14, -7.4); c.moveTo(-3, 0.4); c.lineTo(14, 0.4); c.stroke(); },
  box(c) { limbLine(c, 6, -13, 8, -25, 2.2, '#e2b04a'); shape(c, '#f3dfa6', (q) => { q.moveTo(2, -24); q.lineTo(14, -26); q.lineTo(11.6, -33); q.lineTo(4.4, -32); q.closePath(); }, 1.4); shape(c, '#c9965c', rrect(-6, -14, 24, 21, 1.6)); c.fillStyle = darker('#c9965c', 0.2); c.fillRect(-6, -14, 24, 4.6); c.fillStyle = '#f1e3c0'; c.fillRect(4, -14, 4.4, 9); },
  bag(c) { shape(c, '#8a5a34', rrect(-9, 5, 18, 15, 4), 1.8); c.strokeStyle = INK; c.lineWidth = 4; c.beginPath(); c.arc(0, 6, 5, Math.PI, TAU); c.stroke(); c.strokeStyle = '#c99a5a'; c.lineWidth = 2; c.stroke(); c.fillStyle = '#c99a5a'; c.fillRect(-9, 10, 18, 2.4); },
  /** A young tree in a pot, in flower. */
  tree(c) { c.translate(5, 2); limbLine(c, 6, -5, 5.4, -24, 2.6, '#8a5a34'); for (const [x, y, r, q] of [[-1.6, -26, 6, '#e68fae'], [12.6, -27, 6.4, '#e68fae'], [5.4, -33, 7.6, '#f4b3c8']]) shape(c, q, oval(x, y, r, r * 0.92), 1.5); c.fillStyle = '#fff3ee'; for (const [x, y] of [[2, -35], [8, -31], [12, -28], [-2, -26], [5, -27]]) { c.beginPath(); c.arc(x, y, 1.3, 0, TAU); c.fill(); } shape(c, '#c8643f', (q) => { q.moveTo(-3, -6); q.lineTo(15, -6); q.lineTo(12.4, 8); q.lineTo(-0.4, 8); q.closePath(); }); shape(c, '#d97a50', rrect(-4.4, -8.6, 20.8, 5, 1.6), 1.6); },
  /** Unfolded, with a red line across it from one place to the next. */
  map(c) { c.rotate(-0.12); shape(c, '#f3e6c4', (q) => { q.moveTo(-9, -15); q.lineTo(-1, -17.4); q.lineTo(8, -15); q.lineTo(17, -17.4); q.lineTo(17, 2); q.lineTo(8, 4.4); q.lineTo(-1, 2); q.lineTo(-9, 4.4); q.closePath(); }, 1.6); c.fillStyle = 'rgba(120,150,120,.35)'; c.fillRect(-1, -16, 9, 18); c.strokeStyle = '#c8452f'; c.lineWidth = 1.7; c.beginPath(); c.moveTo(-6, -1); c.lineTo(1, -8); c.lineTo(8, -5); c.lineTo(14, -12); c.stroke(); c.fillStyle = '#2f5f88'; for (const [x, y] of [[-6, -1], [1, -8], [14, -12]]) { c.beginPath(); c.arc(x, y, 1.9, 0, TAU); c.fill(); } },
  bowl(c) { shape(c, '#f0e6d0', (q) => { q.moveTo(-1, -5); q.lineTo(14, -5); q.quadraticCurveTo(12.4, 4, 6.5, 4); q.quadraticCurveTo(0.6, 4, -1, -5); q.closePath(); }, 1.5); c.fillStyle = '#d8653a'; c.beginPath(); c.ellipse(6.5, -5, 6.4, 1.7, 0, 0, TAU); c.fill(); },
  sticks(c) { limbLine(c, 0, 0, 13, 7, 1.7, '#e6c58a'); },
  mic(c) { limbLine(c, 0, 5, 2, -4, 2.4, '#3a3540'); shape(c, '#aeb6bd', oval(3, -8, 3.8, 4.2), 1.3); },
  baby(c) { shape(c, '#f3ead8', (q) => { q.moveTo(-15, 5); q.bezierCurveTo(-19, -7, -8, -12, 3, -9); q.bezierCurveTo(13, -7, 15, 4, 8, 8); q.bezierCurveTo(1, 11, -11, 11, -15, 5); q.closePath(); }, 1.7); shape(c, '#e8b48c', oval(6, -4, 6.4, 6), 1.3); c.strokeStyle = INK; c.lineWidth = 1.2; c.beginPath(); c.arc(5, -3.6, 1.5, 0.2, 2.9); c.moveTo(11, -3.8); c.arc(9.6, -3.8, 1.4, 0.2, 2.9); c.stroke(); c.strokeStyle = '#7fb5ac'; c.lineWidth = 2.4; c.beginPath(); c.moveTo(-9, -8.4); c.quadraticCurveTo(-5, 1, -8, 9); c.stroke(); },
  /** Its neck, in the fist. The rest of it is on their back: see drawFigure. */
  sack(c) { shape(c, '#b08a58', oval(-2, 1, 5, 4), 1.5); },
  board(c) { c.rotate(-0.35); shape(c, '#a8703f', rrect(-3, -13, 14, 18, 1.6), 1.6); c.fillStyle = '#f5ecd6'; c.fillRect(-1, -10, 10, 13); c.fillStyle = '#8f9aa3'; c.fillRect(1.4, -14, 5.4, 3.4); c.strokeStyle = '#8a8378'; c.lineWidth = 0.9; c.beginPath(); for (let i = 0; i < 4; i++) { c.moveTo(0.6, -7 + i * 2.7); c.lineTo(7.6, -7 + i * 2.7); } c.stroke(); },
};
/** What looks out over the edge of a crate says where it comes from. */
const three = (c, cols, y, r, ry = r) => cols.forEach((col, i) => shape(c, col, oval(-0.6 + i * 6, y - (i % 2) * 1.6, r, ry), 1.3));
const GOODS = {
  farmer(c) { for (const [x, y] of [[-1, -20], [5, -22], [11, -20]]) limbLine(c, x + (5 - x) * 0.3, -13, x, y, 2.4, '#5fa845'); three(c, ['#e8763a', '#d8453a', '#e8763a'], -14, 3.6); },
  gardener(c) { for (const [x, y] of [[-1, -19], [5, -22], [11, -19]]) { limbLine(c, 5, -12, x, y, 1.5, '#5fa845'); shape(c, y < -20 ? '#f4c542' : '#e87fa8', oval(x, y, 3.3, 3.1), 1.3); } },
  cook(c) { three(c, ['#d9a05b', '#e2b06c', '#d9a05b'], -14.4, 4, 3); },
  grocer(c) { shape(c, '#7f6bb5', rrect(-3, -19, 8, 8, 1.4), 1.3); shape(c, '#e2b04a', rrect(6, -17, 8, 7, 1.4), 1.3); },
  mechanic(c) { limbLine(c, 10, -12, 12.6, -21, 2.6, '#8f9aa3'); shape(c, '#6fb3b8', oval(2, -14.4, 4.8, 4.6), 1.4); shape(c, '#3a6f78', oval(2, -14.8, 1.6, 1.6), 1); },
  engineer(c) { shape(c, '#e2b04a', rrect(-2, -20, 13, 9, 1.4), 1.4); c.fillStyle = INK; c.fillRect(0.4, -22.4, 3, 2.6); c.fillRect(6, -22.4, 3, 2.6); },
};
/** Held in one hand, so the other is behind the back they are on. */
const ONE_HAND = new Set(['hammer', 'bag', 'mic', 'sticks', 'sack']);
function limbLine(c, x0, y0, x1, y1, w, col) { c.lineCap = 'round'; for (const [s, q] of [[INK, w + 2.8], [col, w]]) { c.strokeStyle = s; c.lineWidth = q; c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1, y1); c.stroke(); } }

/** Weapons, held level with the grip at 0,0 and pointing along x. */
export const GUNS = {
  pipe_gun(c) { limbLine(c, -9, 3, -2, 0, 5, '#8a5a34'); limbLine(c, -2, 0, 22, -1.5, 4, '#8f9aa3'); limbLine(c, 4, 2, 12, 1.4, 3.4, '#a8643c'); },
  service_rifle(c) { limbLine(c, -13, 4, -3, 0, 6, '#a5673a'); limbLine(c, -3, 0, 14, -1, 5, '#a5673a'); limbLine(c, 4, -2.6, 29, -3, 2.8, '#4b555e'); shape(c, '#4b555e', rrect(2, 1, 5, 7, 1.2), 1.4); limbLine(c, -1, -8, 9, -8.4, 3.6, '#d9a441'); },
  breaching_carbine(c) { limbLine(c, -11, 3, -3, 0, 5.4, '#3b4148'); shape(c, '#5a636c', rrect(-4, -5, 20, 7.4, 2), 1.6); limbLine(c, 15, -1.6, 21, -1.6, 5.4, '#3b4148'); shape(c, '#e2742f', rrect(3, 2, 6, 6, 1.4), 1.4); },
  mag_rifle(c) { limbLine(c, -13, 3, -3, 0, 5.6, '#dfe4df'); shape(c, '#dfe4df', rrect(-4, -5.4, 24, 7.6, 2.4), 1.6); limbLine(c, 20, -1.6, 29, -1.6, 3.4, '#4b555e'); for (const x of [2, 8.4, 14.8, 22]) shape(c, '#58d8cc', rrect(x, x > 20 ? -5.4 : -7, 3.4, x > 20 ? 7.6 : 10.8, 1.5), 1.1); },
  garrison_rifle(c) { limbLine(c, -13, 3.6, -3, 0, 6, '#2f4668'); shape(c, '#3f7fb8', rrect(-4, -4.6, 19, 6.6, 2), 1.6); limbLine(c, 14, -2, 28, -2.4, 3, '#4b555e'); shape(c, '#c99a3f', rrect(0, -8.6, 9, 3.6, 1.4), 1.2); },
  slag_autogun(c) { limbLine(c, -10, 4, -2, 0, 6.4, '#4a3a34'); shape(c, '#b5502b', rrect(-4, -6.4, 19, 10, 2.4), 1.8); for (const y of [-4.6, -1.4, 1.8]) limbLine(c, 15, y, 25, y, 1.8, '#4b555e'); shape(c, '#d9a441', oval(3, 7.4, 6, 6), 1.6); c.fillStyle = '#4a3a34'; c.beginPath(); c.arc(3, 7.4, 1.8, 0, TAU); c.fill(); },
  rail_carbine(c) { limbLine(c, -12, 3, -3, 0, 5.4, '#46324f'); for (const y of [-4.4, 0.4]) limbLine(c, -2, y, 27, y, 2.4, '#7a5fa8'); c.fillStyle = '#d6b8ff'; c.fillRect(2, -2.6, 24, 1.4); shape(c, '#46324f', rrect(-3, -6, 8, 8, 2), 1.6); },
  club(c) { limbLine(c, -6, 6, 20, -12, 4.4, '#8a5a34'); shape(c, '#8f9aa3', oval(20, -12, 5.4, 5.4), 1.6); },
};

// -------------------------------------------------------------- the figure ---
const LEG = 31.6, TRUNK = 37, HEAD = 36, GROWN = LEG + TRUNK + HEAD; // what a grown adult's hundred units are made of
/** How big to draw them, so that they come out as tall as their age says whatever they are made of. */
const scaleOf = (look) => (look.high ? (look.high * GROWN) / (LEG * look.legs + TRUNK + HEAD * look.head) : 1) * look.tall;

/**
 * @param {CanvasRenderingContext2D} ctx  already moved to the feet
 * @param {object} o {look, role, action, t, seed, size, flip, gun, wear, band, holds, extra, kick, shadow}
 *   gun: a key of GUNS, in their hands in a fight and otherwise on a guard's back (`sling`: on anybody's)
 *   holds: a key of TOOLS, instead of what goes with the action
 *   wear: null | 'armor' | 'plate' | 'bag' | 'bags'. band: the colour of the silo they were sent by
 */
export function drawFigure(ctx, o) {
  const { look, t = 0, seed = 0 } = o;
  if (look.stage === 'baby') { drawCot(ctx, o); return; }
  if (look.stage === 'crawler') { drawCrawler(ctx, o); return; }
  const grown = !isSmall(look), clothes = o.outfit || outfitOf(o.role, look), outfit = over(clothes, (grown && (o.wear || clothes.over)) || null, o.band || null); // children never
  const make = POSES[o.action] || POSES.idle;
  const p = { ...REST, ...make(t, seed, o) };
  if (o.holds && p.tool) p.tool = o.holds; // in the arms of whoever carries something, but not just any crate
  p.blink = Math.max(p.blink, blinkAt(t, seed));
  const legs = look.legs || 1, headK = look.head || 1, arms = 0.4 + 0.6 * legs;
  const k = ((o.size || 24) / 100) * scaleOf(look);
  ctx.save();
  if (o.shadow !== false && !p.lie) { ctx.fillStyle = 'rgba(24,8,26,.30)'; ctx.beginPath(); ctx.ellipse(0, 0, 17 * k, 4.2 * k, 0, 0, TAU); ctx.fill(); }
  ctx.scale(o.flip ? -k : k, k);
  if (p.lie) { ctx.translate(46, -9 + p.bob * 0.4); ctx.rotate(-Math.PI / 2); }
  const L1 = 15.6 * legs, L2 = 16 * legs, hipY = -(L1 + L2 + 3.6) - Math.max(0, p.bob) + (p.lie ? 0 : 0);
  const b = look.build * (outfit.bulky || 1), f = p.look;
  const cl = outfit, wL = 9.6 * (0.6 + 0.4 * b), wA = 7.6 * (0.6 + 0.4 * b);
  // the hips drop when the legs are apart, so the feet stay on the floor
  const reach = Math.max(cos(p.hip[0]) * L1 + cos(p.hip[0] - p.knee[0]) * L2, cos(p.hip[1]) * L1 + cos(p.hip[1] - p.knee[1]) * L2);
  const hy = p.lie ? hipY : -(reach + 3.8) - (o.action === 'cheer' ? p.bob : 0) - (p.up || 0);
  const leg = (i) => {
    const far = i === 1, x = (far ? 4.6 : -4.6) * b, sh = darker(cl.legs, far ? 0.42 : 0.26), fill = far ? darker(cl.legs, 0.22) : cl.legs;
    const bare = cl.shorts, a = p.hip[i], kn = a - p.knee[i];
    if (bare) limb(ctx, x, hy, a, kn, L1, L2, wL * 0.74, 0, far ? darker(look.skin, 0.2) : look.skin, darker(look.skin, 0.28));
    const [fx, fy] = bare ? [x + sin(a) * L1 + sin(kn) * L2, hy + cos(a) * L1 + cos(kn) * L2] : limb(ctx, x, hy, a, kn, L1, L2, wL, 0, fill, sh);
    if (bare) limb(ctx, x, hy, a, a, L1 * 0.5, L1 * 0.4, wL * 1.1, 0, fill, sh);
    // boot: heel, toe and a sole
    ctx.save(); ctx.translate(fx, fy); ctx.rotate(-Math.max(-0.5, Math.min(0.7, kn * 0.8)) * (p.lie ? 0 : 1));
    const bc = far ? darker(cl.boots, 0.2) : cl.boots;
    shape(ctx, bc, (c) => { c.moveTo(-5, -5); c.lineTo(4.4, -5); c.bezierCurveTo(5, -2, 11, -2.4, 11, 2); c.quadraticCurveTo(11, 3.8, 9, 3.8); c.lineTo(-4.6, 3.8); c.quadraticCurveTo(-6, 3.8, -6, 2); c.closePath(); });
    ctx.fillStyle = lighter(bc, 0.25); ctx.beginPath(); ctx.ellipse(6, -0.2, 3, 1.3, 0.3, 0, TAU); ctx.fill();
    ctx.restore();
    if (PADS[cl.over]) pad(ctx, cl, x + sin(a) * L1, hy + cos(a) * L1, a - p.knee[i] * 0.5, far, true, o.cache);
  };
  const shY = hy - 27.5, S = 11.4 * b;
  const turn = Math.max(0.35, 1 - abs(f) * 0.42);
  let hand = null;
  const arm = (i) => {
    const far = i === 1, x = (far ? S : -S) * turn + sin(p.lean) * 27, y = shY + (1 - cos(p.lean)) * 27;
    const a = p.sh[i] + p.lean, e = a + p.el[i], c0 = cl.sleeve, fill = far ? darker(c0, 0.2) : c0, sk = look.skin;
    const l1 = 13.6 * arms, l2 = 13 * arms;
    if (cl.rolled) { limb(ctx, x, y, a, e, l1, l2, wA * 0.82, 0, far ? darker(sk, 0.16) : sk, darker(sk, 0.26)); limb(ctx, x, y, a, a, l1 * 0.6, l1 * 0.25, wA * 1.04, 0, fill, darker(c0, 0.36)); }
    else limb(ctx, x, y, a, e, l1, l2, wA, 0, fill, darker(c0, 0.36));
    if (cl.band) { ctx.save(); ctx.translate(x + sin(a) * l1 * 0.66, y + cos(a) * l1 * 0.66); ctx.rotate(-a); shape(ctx, far ? darker(cl.band, 0.2) : cl.band, rrect(-wA * 0.62, -2.6, wA * 1.24, 5.4, 1.6), 1.6); ctx.restore(); }
    if (PADS[cl.over]) pad(ctx, cl, x, y, a, far, false, o.cache);
    const hx = x + sin(a) * l1 + sin(e) * (l2 + 2.6), hy2 = y + cos(a) * l1 + cos(e) * (l2 + 2.6);
    if (!far) hand = [hx, hy2, e];
    return () => { shape(ctx, cl.gloves || (far ? darker(sk, 0.12) : sk), oval(hx, hy2, 4.4, 4.2)); };
  };
  const tool = p.tool && (p.tool === 'gun' ? GUNS[o.gun || 'service_rifle'] : TOOLS[p.tool]);
  // a gun nobody is holding is on their back, muzzle up
  if (o.gun && grown && p.tool !== 'gun' && (o.role === 'militia' || o.sling) && !p.lie && !p.wince && p.hip[0] < 1 && o.action !== 'topple') { ctx.save(); ctx.translate(-14 * b + sin(p.lean) * 14, shY + 13); ctx.rotate(-1.9 + p.lean); ctx.scale(1, -1); if (GUNS[o.gun]) part(ctx, o.cache, `g${o.gun}`, GUNS[o.gun], GUN); ctx.restore(); }
  if (p.tool === 'sack') { // full of whatever was nearest
    ctx.save(); ctx.translate(-17 * b + sin(p.lean) * 16, shY + 12); ctx.rotate(p.lean * 0.5 - (p.up || 0) * 0.03); part(ctx, o.cache, 'sack', fullSack, SACK); ctx.restore();
  } else if (cl.over === 'bags') { ctx.save(); ctx.translate(-17 * b + sin(p.lean) * 14, shY + 12 - p.bob * 0.3); ctx.rotate(p.lean); part(ctx, o.cache, 'case', doctorsCase); ctx.restore(); }
  else if (cl.wear.includes('pack') || o.role === 'hazmat') { ctx.save(); ctx.translate(-13 * b, shY); shape(ctx, o.role === 'hazmat' ? '#6a7078' : '#7a5a3a', rrect(-7, -3, 14, 25, 4)); ctx.restore(); }
  if (cl.cape) { // down their back, and swinging a little as they go
    const sway = sin(t * 2.2 + seed) * 1.6 - (p.lean * 20) - (o.phase != null ? 4 : 0), low = darker(cl.cape, 0.3);
    shape(ctx, low, (c) => { c.moveTo(-10 * b, shY - 4); c.lineTo(8 * b, shY - 4); c.quadraticCurveTo(9 * b + sway * 0.4, hy, 10 * b + sway, hy + 15); c.quadraticCurveTo(-2 + sway, hy + 19, -17 * b + sway, hy + 14); c.quadraticCurveTo(-15 * b + sway * 0.4, hy - 8, -10 * b, shY - 4); c.closePath(); });
  }
  const farHand = arm(1);
  if (tool && !ONE_HAND.has(p.tool)) farHand();
  leg(1); leg(0);
  // back, neck and head
  ctx.save(); ctx.translate(0, hy); ctx.rotate(p.lean);
  if (!tool || ONE_HAND.has(p.tool)) { /* far hand stays behind */ ctx.save(); ctx.rotate(-p.lean); ctx.translate(0, -hy); farHand(); ctx.restore(); }
  ctx.save(); ctx.translate(f * 1.6, -30); limbNeck(ctx, look); ctx.restore();
  if (o.cache) o.cache.torso(ctx, outfit, look, f, o.role); else drawTorsoOf(ctx, outfit, look, f, o.role);
  ctx.translate(f * 2.4, -33.4 + (p.lie ? 0 : p.bob * 0.22)); ctx.rotate(p.head); ctx.scale(headK, headK);
  const face = { look: f, blink: p.blink, mouth: p.mouth, wince: p.wince, happy: p.happy, sad: p.sad, angry: o.action === 'fight' || o.action === 'rush', ...(o.face || {}) };
  if (o.cache) o.cache.head(ctx, look, outfit, face, o.extra || {}); else drawHead(ctx, look, outfit, face, o.extra || {});
  ctx.restore();
  if (cl.over === 'bag') { ctx.save(); ctx.translate(-15 * b, hy - 2.6); ctx.rotate(p.lean * 0.5 - (o.phase != null || o.action === 'charge' ? p.hip[0] * 0.24 : 0)); part(ctx, o.cache, 'satchel', satchel); ctx.restore(); }
  // near arm last, over the chest, and what it holds
  const nearHand = arm(0);
  if (tool && hand) { ctx.save(); ctx.translate(hand[0], hand[1]); if (p.tool === 'gun') { ctx.translate(4 - (p.kick || 0) * 4, -2); ctx.rotate(-0.04 - (p.kick || 0) * 0.16); } else if (p.tool === 'hammer') ctx.rotate(-hand[2]); tool(ctx, o.role); ctx.restore(); }
  nearHand();
  ctx.restore();
}
function limbNeck(ctx, look) {
  shape(ctx, darker(look.skin, 0.24), rrect(-4.4, -8, 8.8, 12, 3));
}

const BLANKET = ['#3f8f8a', '#b5502b', '#d99a35', '#5a78a8', '#7d5a86'];
/** A bent line of flesh or cloth, outlined: for the ones too small to have joints. */
function roll(ctx, pts, w, fill) {
  ctx.lineCap = ctx.lineJoin = 'round';
  for (const [tone, wide] of [[INK, w + LINE * 2], [fill, w]]) { ctx.strokeStyle = tone; ctx.lineWidth = wide; ctx.beginPath(); pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.stroke(); }
}

/** What somebody has put down beside them. */
export function drawBag(ctx, size) {
  const k = size / 100;
  ctx.save(); ctx.scale(k, k); ctx.fillStyle = 'rgba(24,8,26,.30)'; ctx.beginPath(); ctx.ellipse(0, 0, 13, 3, 0, 0, TAU); ctx.fill();
  ctx.translate(0, -20); TOOLS.bag(ctx); ctx.restore();
}

/** In their first year: a cot that rocks, with somebody small in it. */
function drawCot(ctx, o) {
  const { look, t = 0, seed = 0 } = o, k = (o.size || 24) / 100, cloth = BLANKET[seed % 5], wood = '#c08a50', b = sin(t * 1.3 + seed);
  const awake = sin(t * 0.21 + seed * 2.4) > 0.2, kick = awake ? sin(t * 5 + seed) : 0;
  ctx.save(); ctx.scale(o.flip ? -k : k, k);
  if (o.shadow !== false) { ctx.fillStyle = 'rgba(24,8,26,.30)'; ctx.beginPath(); ctx.ellipse(0, 0, 30, 4.6, 0, 0, TAU); ctx.fill(); }
  ctx.rotate(b * 0.035);
  shape(ctx, darker(wood, 0.34), rrect(-29, -37, 58, 27, 5)); // the far side
  shape(ctx, '#f3ead8', rrect(-26, -34, 24, 16, 7), 1.5);
  if (awake) for (const s of [0, 1]) roll(ctx, [[3 + s * 9, -24], [6 + s * 10 + kick * (s ? -2 : 2), -38 - (s ? kick : -kick) * 3]], 4.4, look.skin); // two hands up in the air
  ctx.save(); ctx.translate(-12, -21); ctx.rotate(awake ? -0.1 + b * 0.05 : -0.42); ctx.scale(0.72, 0.72);
  drawHead(ctx, look, OUTFITS.base, { look: 0.3, blink: awake ? blinkAt(t, seed) : 1, happy: awake ? 1 : 0, mouth: awake ? Math.max(0, kick) * 0.6 : 0 }, { bare: true, ...(o.extra || {}) }); ctx.restore();
  shape(ctx, cloth, (c) => { c.moveTo(-10, -12); c.bezierCurveTo(-8, -26 - b, 4, -29 - b, 12, -27); c.bezierCurveTo(20, -26, 25, -24, 26, -12); c.closePath(); });
  shape(ctx, wood, rrect(-31, -23, 62, 5, 2.4)); // the near side, low enough to see over
  for (let x = -25; x <= 25; x += 10) shape(ctx, lighter(wood, 0.12), rrect(x - 1.7, -18, 3.4, 11), 1.2);
  shape(ctx, wood, rrect(-31, -9, 62, 5, 2.4));
  for (const s of [-1, 1]) shape(ctx, wood, (c) => { c.moveTo(s * 31, -40); c.lineTo(s * 27, -40); c.lineTo(s * 27, -4); c.quadraticCurveTo(s * 24, 1, s * 14, 1); c.lineTo(s * 14, 3.4); c.quadraticCurveTo(s * 31, 4, s * 33, -5); c.closePath(); }, 1.6);
  ctx.restore();
}

/** Not walking yet: off across the floor on hands and knees, or sitting on it with something to bang. */
function drawCrawler(ctx, o) {
  const { look, t = 0, seed = 0 } = o, outfit = o.outfit || outfitOf(o.role, look), k = ((o.size || 24) / 100) * 0.92, going = o.phase != null || o.action === 'crawl';
  const cloth = outfit.top, skin = look.skin, far = darker(skin, 0.2);
  ctx.save(); ctx.scale(o.flip ? -k : k, k);
  if (o.shadow !== false) { ctx.fillStyle = 'rgba(24,8,26,.30)'; ctx.beginPath(); ctx.ellipse(0, 0, 21, 4, 0, 0, TAU); ctx.fill(); }
  const head = (x, y, turn, e) => { ctx.save(); ctx.translate(x, y); ctx.rotate(turn); ctx.scale(0.92, 0.92); drawHead(ctx, look, OUTFITS.base, { look: 0.7, blink: blinkAt(t, seed), happy: 1, ...e }, { bare: true, ...(o.extra || {}) }); ctx.restore(); };
  if (going) {
    const p = o.phase != null ? o.phase * TAU : t * 6 + seed, a = sin(p) * 4, up = abs(cos(p)) * 1.2;
    roll(ctx, [[-9, -13], [-7 - a, -4], [-17 - a, -3]], 8, darker(outfit.legs, 0.24)); roll(ctx, [[9, -15], [11 + a, -3]], 6, far);
    shape(ctx, cloth, (c) => { c.moveTo(-18, -13); c.bezierCurveTo(-20, -28 - up, -6, -27 - up, 4, -25 - up); c.bezierCurveTo(13, -25 - up, 15, -20, 14, -13); c.bezierCurveTo(6, -8, -10, -7, -18, -13); c.closePath(); });
    shape(ctx, lighter('#f3ead8', 0.1), (c) => { c.moveTo(-18.4, -14); c.bezierCurveTo(-20, -27 - up, -12, -28 - up, -6, -26.6 - up); c.bezierCurveTo(-4, -20, -5, -12, -8, -9.6); c.bezierCurveTo(-13, -9.4, -17, -11, -18.4, -14); c.closePath(); }, 1.4);
    roll(ctx, [[-10, -12], [-7 + a, -3.6], [-17 + a, -2.6]], 8, outfit.legs); roll(ctx, [[8, -15], [11 - a, -2.6]], 6.4, skin);
    head(12, -17 - up, 0.1 + a * 0.01, {});
  } else {
    const bang = abs(sin(t * 4 + seed)), wave = sin(t * 1.7 + seed);
    roll(ctx, [[-3, -5], [8, -7], [17, -4]], 8, darker(outfit.legs, 0.22)); roll(ctx, [[-2, -21], [8, -19]], 6, far);
    shape(ctx, '#f3ead8', oval(-6, -6.4, 12, 7.6), 1.6);
    shape(ctx, cloth, (c) => { c.moveTo(-16, -8); c.bezierCurveTo(-16, -22, -14, -28, -5, -29); c.bezierCurveTo(4, -28, 6, -20, 5, -8); c.bezierCurveTo(-2, -5, -10, -5, -16, -8); c.closePath(); });
    roll(ctx, [[-5, -5], [6, -4], [15, -2]], 8.4, outfit.legs);
    shape(ctx, ['#e0953c', '#4f9a8f', '#c8553d'][seed % 3], rrect(13, -12, 11, 11, 2), 1.6);
    head(-4, -26, wave * 0.07, { mouth: bang * 0.4 });
    roll(ctx, [[-7, -21], [3, -16 + bang * 1.5], [13, -14 - bang * 9]], 6.4, skin);
  }
  ctx.restore();
}

/** Somebody asleep under a blanket, head to the left, lying on y = 0 with the bed's middle at x = 0. */
export function drawSleeper(ctx, o) {
  const { look, t = 0, seed = 0 } = o, k = ((o.size || 24) / 100) * (0.3 + 0.7 * (look.high || 1)), b = sin(t * 1.1 + seed) * 0.9;
  const cloth = o.blanket || (look.wear ? look.wear.cape || look.wear.top : BLANKET[seed % 5]); // the few sleep under their own colours
  ctx.save(); ctx.scale(o.flip ? -k : k, k);
  shape(ctx, '#f3ead8', rrect(-52, -13, 30, 13, 6));
  ctx.save(); ctx.translate(-22, -15); ctx.rotate(-1.35); ctx.scale(0.86 * (look.head || 1), 0.86 * (look.head || 1)); drawHead(ctx, look, OUTFITS.base, { look: 0.25, blink: 1 }, { bare: true, ...(o.extra || {}) }); ctx.restore();
  const lump = (c) => { c.moveTo(-26, 0); c.bezierCurveTo(-28, -15 - b, -16, -20 - b, -4, -19 - b); c.bezierCurveTo(14, -18, 24, -13, 40, -13); c.bezierCurveTo(50, -13, 52, -8, 51, 0); c.closePath(); };
  shape(ctx, cloth, lump);
  within(ctx, lump, (c) => { c.fillStyle = lighter(cloth, 0.45); c.beginPath(); c.moveTo(-30, 2); c.bezierCurveTo(-32, -16 - b, -24, -22 - b, -12, -22 - b); c.lineTo(-17, 2); c.fill(); const g = c.createLinearGradient(0, -20, 0, 0); g.addColorStop(0, 'rgba(255,244,214,.22)'); g.addColorStop(0.5, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(42,14,48,.35)'); c.fillStyle = g; c.fillRect(-40, -26, 100, 30); });
  const z = (t * 0.5 + seed * 0.37) % 1;
  ctx.globalAlpha = sin(z * Math.PI) * 0.8; ctx.fillStyle = '#fff4dc'; ctx.font = `700 ${9 + z * 5}px sans-serif`; if (o.flip) ctx.scale(-1, 1); ctx.fillText('z', (o.flip ? 1 : -1) * (30 - z * 6), -34 - z * 12);
  ctx.restore();
}

/** Head and shoulders in a square of `px`, for a card or a list. */
export function drawBust(ctx, o, px) {
  const { look } = o, clothes = o.outfit || outfitOf(o.role, look), outfit = over(clothes, (!isSmall(look) && (o.wear || clothes.over)) || null, o.band || null);
  const small = ((look.head || 1) - 1) * 2, wide = 1.18 - small * 0.44; // 0 grown .. 1 new: narrow shoulders under a big head
  ctx.save(); ctx.scale(px / 64, px / 64);
  // shoulders: the trunk again, wide, with the tops of the sleeves
  ctx.save(); ctx.translate(32, 44 + small * 7 + 32 * wide); ctx.scale(wide, wide);
  for (const x of [-1, 1]) limb(ctx, x * 13.4, -25, x * 0.12, x * 0.05, 12, 12, 9, 0, x > 0 ? darker(outfit.sleeve, 0.14) : outfit.sleeve, darker(outfit.sleeve, 0.34));
  if (outfit.over === 'bags') { ctx.save(); ctx.translate(-17, -15); doctorsCase(ctx); ctx.restore(); }
  ctx.save(); ctx.translate(1, -31); limbNeck(ctx, look); ctx.restore();
  drawTorsoOf(ctx, outfit, look, 0.3, o.role);
  if (PADS[outfit.over]) for (const x of [1, -1]) { ctx.save(); ctx.translate(x * 16.4, -23.4); ctx.scale(0.88, 0.88); pad(ctx, outfit, 0, 0, 0, x > 0, false); ctx.restore(); }
  ctx.restore();
  // a tall hat or a lot of hair: drawn a little smaller, so the top of it is in the picture
  const tall = outfit.hat === 'welder' ? 0.86 : look.style === 'afro' || look.style === 'curls' ? 0.94 : 1, k = (1.03 + small * 0.1) * tall;
  ctx.translate(33, 48.5 + small * 6 + (1 - tall) * 26); ctx.scale(k, k);
  drawHead(ctx, look, outfit, { look: 0.3, ...(o.face || {}) }, o.extra || {});
  ctx.restore();
}

export { lookOf };
