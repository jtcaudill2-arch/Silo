/**
 * battleScene.js: draws one fight on a canvas, from the timeline.
 *
 * Handed a script from sim/fights.js and a time, it draws that moment. Nothing
 * here decides anything: who falls and when is in the script, and this file
 * only knows how to show it. Every spark and puff is worked out from the time
 * too, so any moment can be drawn on its own, forwards or back.
 *
 * What keeps it cheap: the place is painted once, and each figure has a small
 * canvas of its own that is repainted only as often as the phone can manage.
 */
import { drawFigure, POSES, GUNS, INK, lookOf } from './person.js';
import * as beasts from './creatures.js';
import * as art from './art.js';
import { foeLook } from './foes.js';
import { squads } from '../sim/fights.js';
import { door, spotsOf } from '../sim/gate.js';
import { gearOf } from '../sim/gear.js';
import { gunOf } from '../data/treasures.js';

// --------------------------------------------------------------- who they are ---
/** What to draw for one of these: a key of CREATURES, or a role in OUTFITS. render/foes.js knows. */
export const threatKind = (enemyId, i = 0) => { const foe = foeLook(enemyId, i); return foe.beast || foe.role; };
/** What comes out of the end of each gun: the colour round it, and in it. */
const SHOT = {
  mag_rifle: ['#4fd8c8', '#e8fffb'], turret: ['#ffd23a', '#fffbe0'], rail_carbine: ['#a880ff', '#f4ecff'], garrison_rifle: ['#6fb8ff', '#eef8ff'], slag_autogun: ['#ff7a3a', '#ffe6bc'],
};

// ----------------------------------------------------------------- the places ---
/**
 * pic: the backdrop, assets/pics/battle_<pic>.webp. dim: a shade over it.
 * light: the colour that falls on people from the left and from the right.
 * motes: what hangs in the air. front: the strip along the bottom. sky and
 * floor are what is drawn if the picture never arrives.
 */
export const PLACES = {
  near: { pic: 'near', sky: ['#c98d62', '#f8dcab'], floor: '#6f645e', light: ['rgba(255,214,150,.16)', 'rgba(70,30,60,.12)'], motes: 'ash', front: 'rubble', dust: '#c9b497' },
  waste: { pic: 'mid', sky: ['#3f6c86', '#ffdf9e'], floor: '#7d7272', light: ['rgba(255,196,120,.18)', 'rgba(60,40,90,.16)'], motes: 'dust', front: 'rubble', dust: '#d3b089' },
  scar: { pic: 'scar', sky: ['#1f1c3a', '#5f9a5e'], floor: '#66565a', light: ['rgba(50,24,90,.26)', 'rgba(150,235,70,.16)'], motes: 'spore', front: 'rubble', dust: '#8a7f78' },
  // the hall behind the Gate, with the hole the door goes in: middle and radius in dots of the picture, and how high the floor begins
  airlock: { pic: 'airlock', sky: ['#5f5862', '#a39c94'], floor: '#857c7a', light: ['rgba(255,80,40,.16)', 'rgba(255,214,150,.16)'], motes: 'dust', front: 'hall', dust: '#bfa893', beacons: [[0.384, 0.262], [0.488, 0.262], [0.73, 0.262]], hole: [974, 371, 162], ground: 0.692 },
  silo: { pic: 'silo', sky: ['#6d6a66', '#c9bc98'], floor: '#8a8478', light: ['rgba(255,220,160,.10)', 'rgba(40,30,70,.14)'], motes: 'dust', front: 'bags', dust: '#c4b698' },
  // one of our own levels, before the lights are on
  level: { pic: 'silo', dim: 'rgba(14,16,44,.5)', sky: ['#33343f', '#5d5a58'], floor: '#4c4a4a', light: ['rgba(20,24,70,.22)', 'rgba(16,12,40,.34)'], motes: 'mist', front: 'roots', dust: '#8f8796' },
};
/**
 * How hard they push, as it looks. ahead: how far they come forward, as a share of the
 * width. spread: over 1 splits them into two groups, high and low, with nobody
 * in the middle. kneel: the front ones are down on a knee behind sandbags.
 */
const PLANS = {
  hard: { ahead: 0.08, spread: 1.5 },
  steady: { ahead: 0.04, spread: 1 },
  cover: { ahead: 0, spread: 1, kneel: true },
};
/**
 * What stands beside the door, as it is in a fight: its picture in units of the
 * silo, 24 to a person, how much of that it is here, and where each of the three
 * places is, as [share of the width, lane]. All of it is turned to the door.
 */
const THINGS = {
  turret: { size: [30, 26], k: 1.06, at: [[0.49, -0.04], [0.55, 0.42], [0.5, 0.86]] },
  trap: { size: [40, 10], k: 0.95, at: [[0.69, 0.16], [0.7, 0.5], [0.68, 0.88]], flat: true },
  bags: { size: [40, 16], k: 0.8, at: [[0.5, 0.12], [0.545, 0.5], [0.5, 0.96]] },
  watch: { size: [24, 34], k: 1.12, at: [[0.4, -0.12], [0.2, -0.12], [0.06, -0.1]] },
};
const HEAD = { pivot: [0, -14.8], end: [13, -2.9] }; // where the Turret's head turns, from under its middle, and the end of its barrel from there
const LAMP = [5, -27.2]; // and the lamp of the Watch post

// ------------------------------------------------------------------- numbers ---
const { sin, cos, abs, min, max, floor, round, PI } = Math;
const TAU = PI * 2;
const clamp = (x, a = 0, b = 1) => max(a, min(b, x));
const mix = (a, b, k) => a + (b - a) * k;
const ease = (x) => 1 - Math.pow(1 - clamp(x), 3);
const smooth = (x) => { const k = clamp(x); return k * k * (3 - 2 * k); };
const hash = (n) => { const x = sin(n * 127.1 + 11.7) * 43758.5453; return x - floor(x); };

const FOOT = 0.935; // the nearest anybody stands, as a share of the height; see measure() for the furthest
const FALL = 0.4; // seconds it takes to go over
const GONE = 1.9; // one of theirs has faded this long after falling
const FLIGHT = 0.07; // a bullet, muzzle to mark
const LOB = 0.26; // a brick
const KICK = 0.15;
const SLIDE = 0.55; // the door, from one way of standing to the next
const COMES = 0.95; // from the doorstep to a place in the hall
const RISE = 0.4; // back on their feet

// --------------------------------------------------------------------- poses ---
// A fight needs a few that nobody strikes at work. `o.k` is how far through.
Object.assign(POSES, {
  ready(t, s) {
    const b = sin(t * 1.8 + s);
    return { hip: [0.13, -0.15], knee: [0.04, 0.04], sh: [0.5 + b * 0.02, 0.72], el: [0.85, 0.8], bob: b * 0.5, lean: 0.02, head: sin(t * 0.5 + s * 3) * 0.05, look: 0.75 + sin(t * 0.43 + s * 5) * 0.25, tool: 'gun' };
  },
  kneel(t, s, o) {
    return { ...POSES.fight(t, s, o), hip: [1.5, -0.12], knee: [1.5, 1.42], bob: sin(t * 3 + s) * 0.3 };
  },
  /** Seeing to somebody on the floor. */
  tend(t, s) {
    const b = sin(t * 6 + s);
    return { hip: [1.5, -0.12], knee: [1.5, 1.42], sh: [0.95 + b * 0.12, 0.7 - b * 0.12], el: [0.5, 0.75], lean: 0.24, bob: b * 0.4, head: 0.16, look: 0.4 };
  },
  /** It is over: arms flung wide of the face, hopping, everybody in their own time. */
  hooray(t, s) {
    const c = t * 6.5 + s * 1.7, up = abs(sin(c));
    return { hip: [0.12 + up * 0.18, -0.12 - up * 0.1], knee: [0.12 + up * 0.35, 0.12 + up * 0.35], sh: [-1.72 - up * 0.3, 1.85 + up * 0.25], el: [-0.62, 0.55], bob: -up * 5, lean: sin(c * 0.5) * 0.04, head: sin(c) * 0.06, look: 0.6, happy: 1, mouth: 0.8 };
  },
  /** Going over backwards: arms up, legs out, then everything loose. */
  topple(t, s, o) {
    const k = clamp(o.k ?? 1), up = sin(min(1, k * 1.25) * PI), end = smooth((k - 0.5) / 0.5);
    return { hip: [0.55 * up + 0.2 * end, -0.3 * up + 0.02], knee: [0.8 * up + 0.42 * end, 0.35 * up + 0.12 * end], sh: [2.1 * up + 0.5 * end, 1.5 * up - 0.45 * end], el: [0.7 * up + 0.3 * end, 0.5 * up + 0.35 * end], lean: -0.16 * up, head: -0.24 * up - 0.05 * end, look: 0.55, blink: end, mouth: up * 0.8, wince: 1 };
  },
});

// ------------------------------------------------------------- small pictures ---
const sprites = new Map();
/** Something painted once and stamped many times. */
function sprite(key, w, h, paint) {
  let c = sprites.get(key);
  if (!c) { c = document.createElement('canvas'); c.width = w; c.height = h; paint(c.getContext('2d'), w, h); sprites.set(key, c); }
  return c;
}
const rgba = (hex, a) => `rgba(${parseInt(hex.slice(1, 3), 16)},${parseInt(hex.slice(3, 5), 16)},${parseInt(hex.slice(5, 7), 16)},${a})`;
/** A soft round light. */
const glow = (hex) => sprite(`g${hex}`, 96, 96, (c) => {
  const g = c.createRadialGradient(48, 48, 0, 48, 48, 48);
  g.addColorStop(0, rgba(hex, 1)); g.addColorStop(0.22, rgba(hex, 0.62)); g.addColorStop(0.55, rgba(hex, 0.18)); g.addColorStop(1, rgba(hex, 0));
  c.fillStyle = g; c.fillRect(0, 0, 96, 96);
});
/** A lump of smoke or dust: a few rounds run together, lit from the upper left. Three shapes of each. */
const puff = (hex, n = 0, lit = '#fff0dc', low = '#3a1c36', k = 1) => sprite(`p${hex}${n}`, 120, 120, (c) => {
  const lumps = Array.from({ length: 7 }, (_v, i) => { const a = (i / 7) * TAU + n * 1.3 + hash(i + n * 5) * 0.7, r = 19 + hash(i + n * 9) * 17; return [60 + cos(a) * (56 - r), 60 + sin(a) * (50 - r), r]; });
  c.beginPath(); for (const [x, y, r] of [[60, 60, 36], ...lumps]) { c.moveTo(x + r, y); c.arc(x, y, r, 0, TAU); }
  c.fillStyle = hex; c.fill(); c.globalCompositeOperation = 'source-atop';
  const g = c.createLinearGradient(30, 18, 92, 108); g.addColorStop(0, rgba(lit, 0.34 * k)); g.addColorStop(0.42, rgba(lit, 0)); g.addColorStop(0.5, rgba(low, 0)); g.addColorStop(1, rgba(low, 0.4 * k)); c.fillStyle = g; c.fillRect(0, 0, 120, 120);
  for (const [x, y, r] of lumps) { const h = c.createRadialGradient(x - r * 0.35, y - r * 0.45, r * 0.2, x, y, r); h.addColorStop(0, rgba(lit, 0.16 * k)); h.addColorStop(0.8, rgba(lit, 0.03 * k)); h.addColorStop(1, rgba(low, 0.05 * k)); c.fillStyle = h; c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill(); }
});
const shade = () => sprite('shade', 128, 32, (c) => {
  c.scale(4, 1); const g = c.createRadialGradient(16, 16, 0, 16, 16, 16); g.addColorStop(0, 'rgba(28,10,30,.62)'); g.addColorStop(0.55, 'rgba(28,10,30,.4)'); g.addColorStop(1, 'rgba(28,10,30,0)'); c.fillStyle = g; c.fillRect(0, 0, 32, 32);
});
const wisp = () => sprite('wisp', 512, 128, (c) => {
  for (let i = 0; i < 16; i++) { const x = 70 + hash(i) * 372, y = 48 + hash(i + 30) * 34, r = 34 + hash(i + 60) * 30; c.save(); c.translate(x, y); c.scale(1.7, 0.7); const g = c.createRadialGradient(0, 0, 0, 0, 0, r); g.addColorStop(0, 'rgba(255,240,226,.24)'); g.addColorStop(1, 'rgba(255,240,226,0)'); c.fillStyle = g; c.fillRect(-r, -r, r * 2, r * 2); c.restore(); }
});
/** One picture stamped about its middle, r wide each way. */
function stampAt(ctx, img, x, y, r, a = 1, ry = r, rot = 0) {
  if (a <= 0.01 || r <= 0) return;
  ctx.globalAlpha = min(1, a);
  if (rot) { ctx.save(); ctx.translate(x, y); ctx.rotate(rot); ctx.drawImage(img, -r, -ry, r * 2, ry * 2); ctx.restore(); } else ctx.drawImage(img, x - r, y - ry, r * 2, ry * 2);
  ctx.globalAlpha = 1;
}

/** The lettering the rest of the game uses, for the words over a fight. */
function letters() {
  try { return getComputedStyle(document.documentElement).getPropertyValue('--font-display').trim() || 'system-ui, sans-serif'; } catch { return 'system-ui, sans-serif'; }
}

export class BattleScene {
  /**
   * @param {HTMLCanvasElement} canvas
   * @param {{place:string, memberIds:number[], enemy:{id:string, count:number, human:boolean}, battleId?:number, from?:number}} battle
   * @param {{state?:object, members?:object[], plan?:{push:string}, reducedMotion?:boolean}} opts
   *   `state` is where the guns, the door and what stands beside it come from,
   *   and the faces if `members` is left out. Without either, everybody gets a
   *   face from their number.
   */
  constructor(canvas, battle, opts = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.battle = battle;
    this.still = !!opts.reducedMotion;
    this.script = null;
    this.plan = opts.plan;
    this.place = PLACES[battle.place] || PLACES.near;
    const known = (id) => opts.members?.find((m) => m.id === id) || opts.state?.people[id];
    this.crew = new Map(battle.memberIds.map((id) => [id, {
      look: lookOf(known(id) || { portraitSeed: id * 7919 + 3, age: 24 + (id * 13) % 26, gender: id % 2 ? 'f' : 'm' }), role: 'militia', gun: 'pipe_gun', wear: null,
    }]));
    if (opts.state) this.dress(opts.state);
    this.door = this.place.hole && opts.state ? door(opts.state).step : 0;
    this.things = this.door ? spotsOf(opts.state).filter((x) => x.open && x.what && !x.building).map((x) => ({ n: x.n, what: x.what, broken: x.broken ? -9 : Infinity })) : [];
    this.behind(); // who has the Sandbags
    // Who they are, the same ones every time this fight is looked at.
    this.foes = Array.from({ length: 24 }, (_, i) => foeLook(battle.enemy.id, i, { silo: battle.from ?? null, seed: i + (Number(battle.battleId) || 0) * 31 }));
    this.cels = new Map(); this.strolls = 0;
    this.at = new Map(); // where each of ours is walking from, before it starts
    this.quota = 9; // figures repainted per frame, as many as the frames allow
    this.turn = 0; // counts every repaint, so the oldest is the lowest
    this.font = letters();
    this.resize();
    if (typeof ResizeObserver === 'function') new ResizeObserver(() => { if (canvas.isConnected && this.resize() && this.lastT !== undefined) this.draw(this.lastT, this.last); }).observe(canvas); // a resized canvas is a blank one
    const mine = [`battle_${this.place.pic}`, `battle_front_${this.place.front}`, ...(this.door ? [`battle_door_${this.door}`, 'battle_door_shade'] : []), ...(this.place.hole ? [] : ['battle_front_bags'])], ready = () => mine.every((n) => art.pic(n));
    if (!ready()) { const off = art.onArt(() => { this.back = null; if (ready() || !this.canvas.isConnected) off(); }); }
  }

  resize() {
    const r = this.canvas.getBoundingClientRect(), w = max(120, r.width || 390), h = max(90, r.height || 220);
    // Sharp, but never more pixels than a phone can fill sixty times a second: the picture is tall, and two and a half to a dot are as sharp to the eye as three.
    const px = min(3, window.devicePixelRatio || 1, Math.sqrt(1.8e6 / (w * h)));
    if (w === this.w && h === this.h && px === this.px) return false;
    Object.assign(this, { w, h, px, back: null, over: null });
    this.canvas.width = round(w * px); this.canvas.height = round(h * px);
    this.cels.clear();
    this.measure();
    return true;
  }

  setPlan(plan) {
    this.plan = plan;
  }

  /** What each of ours has in their hands and wears: as the state has it now. */
  dress(state) {
    for (const q of squads(state)) for (const id of q.who) if (this.crew.has(id)) Object.assign(this.crew.get(id), { gun: gunOf(q.gun), wear: gearOf(state, q.id).shown });
    this.cels?.clear();
  }

  /** Before it starts: is anybody walking, or the door shaking? If not, a few pictures a second are as good as sixty. */
  busy(now) {
    return now - this.strolls < 120 || this.blows(0, now).some((k) => k.age < 0.6);
  }

  /** Give it a timeline; from here `draw(t)` shows second `t` of the fight. */
  setScript(script) {
    this.script = script;
    this.out = new Map();
    this.shots = [];
    this.marks = [];
    this.at.clear();
    this.goes = new Map(); this.falls = new Map(); this.knocks = []; this.traps = [];
    const seen = (id) => this.crew.has(id); // of many who fight not everybody is in the picture, and nobody can walk over to somebody who is not
    const go = (id, x) => { const key = `u${id}`; if (!this.goes.has(key)) this.goes.set(key, []); this.goes.get(key).push(x); };
    for (const x of this.things) x.broken = script.spots?.[x.n]?.broken ? -9 : Infinity;
    for (const b of script.beats) {
      if (b.kind === 'down') { this.out.set(`u${b.id}`, { t: b.t, kind: 'down', dead: b.dead }); this.marks.push({ t: b.t + 0.1, key: `u${b.id}`, text: 'Down', tone: '#ff8a62', big: true }); }
      if (b.kind === 'foe') { this.out.set(`f${b.i}`, { t: b.t, kind: b.fled ? 'fled' : 'down', by: b.by, outside: b.outside }); if (b.fled && !b.outside) this.marks.push({ t: b.t, key: `f${b.i}`, text: 'Running', tone: '#ffe2a0' }); }
      if (b.kind === 'shot') this.shots.push(b);
      if (b.kind === 'gun') this.shots.push({ t: b.t, side: 'us', from: `g${b.spot}`, to: `f${b.to}`, hit: true });
      if (b.kind === 'trap') this.traps.push(b);
      if (b.kind === 'knock') this.knocks.push(b);
      if (b.kind === 'broken') { const x = this.things.find((q) => q.n === b.spot); if (x) x.broken = min(x.broken, b.t); }
      if (b.kind === 'fall') { // off their feet, and somebody gets them behind the Sandbags
        const f = { ...b, key: `u${b.id}` }; if (!this.falls.has(f.key)) this.falls.set(f.key, []); this.falls.get(f.key).push(f);
        const to = this.things.find((x) => x.n === b.spot && x.what === 'bags');
        if (to) go(b.id, { t: b.t + 0.7, back: Infinity, walk: max(0.5, b.up - b.t - 1), at: () => this.cover(to, 0) });
        if (seen(b.id) && b.by != null) go(b.by, { t: b.t + 0.15, back: b.up + 0.3, walk: 0.5, at: (t) => { const p = this.where(f.key, t); return { x: p.x - this.S * 0.42, y: p.y + 2 }; } });
      }
      if (b.kind === 'aid' && seen(b.id) && b.by != null) go(b.by, { t: b.t, back: b.t + 2.4, walk: 0.6, tends: true, at: () => { const p = this.where(`u${b.id}`, b.t); return { x: p.x - this.S * 0.78, y: p.y + 3 }; } });
    }
    this.shots.sort((a, b) => a.t - b.t);
    // The door, from how it stood to how it stands next. A film with nobody outside begins with it open.
    this.moves = [{ t: -9, open: script.enters || !this.door ? 0 : 1 }, ...script.beats.filter((b) => b.kind === 'door')];
    this.tide = script.tide || null;
    const last = [...this.out].filter(([k]) => k[0] === 'f').map(([, g]) => g.t);
    this.won = last.length >= script.foes ? max(...last) : Infinity;
    this.left = Array.from({ length: script.foes }, (_, i) => i).filter((i) => !this.out.has(`f${i}`)); // whoever of them is standing at the end
    if (this.door && this.won < Infinity && this.moves.at(-1).open) this.moves.push({ t: max(script.length, this.won + 1.1) + 0.2, open: 0 }); // the Gate was held, so it is shut behind them
    this.measure();
  }

  // ---------------------------------------------------------------- layout --

  /** How tall a person at the front is. Everything else is worked out from this. */
  measure() {
    this.ends = null;
    const n = this.battle.memberIds.length + this.foeCount();
    this.S = min(this.h * 0.29, this.w * 0.235) * (n > 16 ? 0.84 : n > 11 ? 0.92 : 1);
    // A tall picture has more ground in it, so they spread out up the page. In the hall the floor begins where the wall ends.
    const { m, k, y } = this.crop();
    this.top = this.place.ground ? (y - m + this.place.ground * 800 * k) / this.h + 0.02 : mix(0.7, 0.62, clamp((this.h / this.w - 0.55) / 0.35));
  }

  /** Which part of the backdrop is seen, with a little to spare all round: `k` canvas dots to one of the picture, which is 1600 by 800, and where its corner is. In the hall the door is in it, and most of the ceiling is not. */
  crop() {
    const m = this.w * 0.03, W = this.w + m * 2, H = this.h + m * 2, hole = this.place.hole, k = max(W / 1600, (H / 800) * (hole ? mix(1, 1.2, clamp((this.h / this.w - 0.6) / 0.4)) : 1)), over = W - 1600 * k;
    return { m, W, H, k, x: hole ? clamp(W * (this.script ? clamp(1 - (hole[2] * k * 0.95) / W, 0.6, 0.71) : 0.6) - hole[0] * k, over, 0) : over / 2, y: (H - 800 * k) * (hole ? 0.9 : 0.78) };
  }

  /** Smaller further back. */
  sizeAt(y) {
    return this.S * mix(0.76, 1, clamp((y / this.h - this.top) / (FOOT - this.top)));
  }

  laneY(lane) {
    return this.h * mix(this.top, FOOT, lane);
  }

  /** Two ranks, or three when there are many: one after the other steps into the first, the second and the third. Each stands in the gap between two of the rank in front. */
  ourSpot(i, id) {
    const n = this.battle.memberIds.length, ranks = n > 8 ? 3 : 2, rank = i % ranks, k = floor(i / ranks), many = Math.ceil((n - rank) / ranks);
    // The Turret and the Watch post are up by the wall, so the first rank leaves that end of the floor to them.
    const from = rank ? 0 : this.things.some((x) => x.n === 0) ? 0.26 : 0.08, to = rank === 1 ? 0.9 : 1, lane = many === 1 ? 0.6 : mix(from, to, k / (many - 1));
    return { x: this.w * ((ranks === 3 ? [0.385, 0.235, 0.09] : [0.34, 0.15])[rank] + [0.012, -0.02, 0.02, -0.01][k % 4] + (hash(id) - 0.5) * 0.02), lane, rank };
  }

  /** Down on a knee behind what cover there is. */
  kneels(id) {
    return this.tucked.has(id) || (!!PLANS[this.plan?.push]?.kneel && this.ourSpot(this.battle.memberIds.indexOf(id), id).rank === 0);
  }

  /** Two of ours for every pile of Sandbags: whoever stands nearest to it in front. */
  behind() {
    this.tucked = new Map();
    const front = this.battle.memberIds.map((id, i) => ({ id, ...this.ourSpot(i, id) })).filter((q) => q.rank === 0);
    for (const x of this.things) if (x.what === 'bags' && x.broken === Infinity) {
      const lane = THINGS.bags.at[x.n][1], near = front.filter((q) => !this.tucked.has(q.id)).sort((a, b) => abs(a.lane - lane) - abs(b.lane - lane)).map((q) => q.id);
      near.slice(0, 2).forEach((id, k) => this.tucked.set(id, [x, k]));
    }
  }

  /** Where one of the things stands, and where somebody is who has it in front of them. */
  spotOf(x) {
    const [u, lane] = THINGS[x.what].at[x.n], y = this.laneY(lane);
    return { x: this.w * u, y, size: this.sizeAt(y) * THINGS[x.what].k };
  }
  cover(x, k) {
    const p = this.spotOf(x);
    return { x: p.x - p.size * (k ? 0.72 : 0.2), y: p.y - p.size * (k ? 0.12 : 0.08) };
  }

  /** How it stands at a moment, from 0, theirs, to 1, ours. */
  tideAt(t) {
    const list = this.tide;
    if (!list?.length) return 0.5;
    const i = list.findIndex((x) => x.t > t);
    if (i < 0) return list.at(-1).at;
    if (!i) return list[0].at;
    const a = list[i - 1], b = list[i];
    return mix(a.at, b.at, (t - a.t) / max(0.01, b.t - a.t));
  }

  /** The middle of the hole and how wide it is, on this canvas. */
  hole() {
    if (!this.onPic || !this.place.hole) return null;
    const [x0, y0, H] = this.onPic(0, 0), q = H / 800, [x, y, r] = this.place.hole;
    return { x: x0 + x * q, y: y0 + y * q, r: r * q, q, x0, y0 };
  }

  /** How far open the door is: 0 shut, 0.3 a gap for one at a time, 1 gone into the wall. */
  openAt(t) {
    if (!this.moves) return 0;
    let is = 0;
    for (let i = 0; i < this.moves.length; i++) {
      const m = this.moves[i], k = (t - m.t) / SLIDE;
      if (k <= 0) break;
      is = mix(is, m.open, this.still ? 1 : k >= 1 ? 1 : m.open > 0.5 ? 1 - Math.pow(1 - k, 3) * cos(k * 9) : ease(k));
    }
    return is;
  }

  /** When one of theirs comes through the door, or null when everybody was there from the start. */
  enters(i) {
    const list = this.script?.enters;
    return list ? list[i] ?? Infinity : null;
  }

  /** In rows, from `from` to the edge of the picture: before the fight in their half of it, and once they are in, anywhere. */
  foeSpot(i, n, from = 0.61) {
    if (this.beast(i) === 'broodmother') return { x: this.w * 0.76, y: this.laneY(0.45) };
    const rows = min(4, Math.ceil(Math.sqrt(n))), row = i % rows, col = floor(i / rows), cols = Math.ceil(n / rows);
    const lane = rows === 1 ? 0.5 : row / (rows - 1);
    const b = this.beast(i), half = (b ? this.girth(b, this.S) * beasts.CREATURES[b].w : this.S * 0.68) / 2;
    const span = max(0.1, 0.95 - half / this.w - from); // nobody half out of the picture
    return {
      x: this.w * (from + (cols > 1 ? col / (cols - 1) : 0.35) * span + [-0.03, 0.045, -0.01, 0.05][row] + (hash(i + 40) - 0.5) * 0.02),
      y: this.laneY(clamp(lane * 0.94 + 0.03 + (hash(i + 90) - 0.5) * 0.08)),
    };
  }

  /**
   * Where each of theirs stands once the hall is theirs: in rows all over it, and
   * a step aside from a Turret, from whoever lies there and from one another.
   * Worked out once for a fight and a size; where there is no room left at all,
   * it is the place that is the least in the way.
   */
  spread() {
    if (this.ends) return this.ends;
    const n = this.left.length, half = (i) => { const b = this.beast(i); return (b ? this.girth(b, this.S) * beasts.CREATURES[b].w : this.S * 0.68) / 2; };
    const guns = this.things.filter((x) => x.what === 'turret').map((x) => { const p = this.spotOf(x); return { x: p.x + p.size * 0.1, y: p.y, wide: p.size * 0.5, deep: p.size * 0.45, bad: 4 }; });
    const lie = [...this.out].filter(([key]) => key[0] === 'u' && this.crew.has(Number(key.slice(1)))).map(([key]) => { const p = this.where(key, this.script.length), z = this.sizeAt(p.y); return { x: clamp(p.x - z * 0.42, z * 0.8, this.w - z * 0.6), y: p.y + z * 0.06, wide: z * 0.5, deep: z * 0.32, bad: 3 }; }); // on their back, as fallen() has them
    const taken = [...guns, ...lie]; this.ends = new Map();
    this.left.forEach((id, i) => {
      const at = this.foeSpot(i, n, 0.12), w = half(id), lane = clamp((at.y / this.h - this.top) / (FOOT - this.top)); let best = at, least = Infinity;
      if (this.beast(id) !== 'broodmother') for (const up of [0, -0.09, 0.09, -0.18, 0.18]) for (let k = 0; k <= 24; k++) {
        const x = mix(w, this.w * 0.97 - w, k / 24), y = this.laneY(clamp(lane + up)), far = abs(x - at.x) / this.w + abs(up) * 1.5;
        const cost = taken.reduce((c, o) => c + o.bad * max(0, 1 - abs(x - o.x) / (o.wide + w)) * max(0, 1 - abs(y - o.y) / o.deep), far * 0.25);
        if (cost < least - 1e-9) { least = cost; best = { x, y }; }
      }
      this.ends.set(id, best); taken.push({ ...best, wide: w * 0.7, deep: this.sizeAt(best.y) * 0.3, bad: 5 });
    });
    return this.ends;
  }

  /** Where a unit stands at a moment, including how hard they push moves them. */
  where(key, t) {
    // Nobody who has gone down is carried along with the rest.
    const L = this.script?.length || 1, fell = this.out?.get(key), down = fell?.kind === 'down' && t > fell.t;
    const p = clamp((down ? fell.t : t) / L), id = Number(key.slice(1));
    if (key[0] === 'g') return this.spotOf(this.things.find((x) => x.n === id));
    const at = down ? fell.t : t, tide = (this.tideAt(at) - 0.5) * this.w;
    if (key[0] === 'u') {
      const s = this.ourSpot(this.battle.memberIds.indexOf(id), id), go = PLANS[this.plan?.push] || PLANS.steady, k = this.script ? ease(p * 3) : 1, tuck = this.tucked.get(id);
      const off = s.lane - 0.5, wide = (off < 0 ? -1 : 1) * (0.5 - (0.5 - abs(off)) / go.spread); // to the two ends of the floor, and nobody on top of anybody
      s.x += this.w * go.ahead * k + tide * 0.11;
      const lane = 0.5 + mix(off, wide, k), gun = this.things.find((x) => x.what === 'turret' && x.n && abs(THINGS.turret.at[x.n][1] - lane) < 0.3);
      s.y = this.laneY(lane);
      if (gun) s.x = min(s.x, this.w * (THINGS.turret.at[gun.n][0] - 0.14)); // they stand behind it, and never before it
      if (tuck) Object.assign(s, this.cover(...tuck));
      for (const g of this.goes?.get(key) || []) {
        if (at < g.t || at > g.back + g.walk) continue;
        const to = g.at(at), q = at < g.t + g.walk ? smooth((at - g.t) / g.walk) : at > g.back ? 1 - smooth((at - g.back) / g.walk) : 1;
        s.x = mix(s.x, to.x, q); s.y = mix(s.y, to.y, q);
      }
      if (this.script && this.beaten(t) && !down) s.x -= this.w * 0.5 * Math.pow((t - L + 1.3) / 1.3, 1.5); // it is lost: get out
      return s;
    }
    const s = this.foeSpot(id, this.foeCount()), enter = this.enters(id), hole = enter !== null && this.hole();
    s.full = this.sizeAt(s.y); // what it is painted at, whatever size it is on the way in
    if (this.beast(id) === 'broodmother' && enter === null) return s;
    // Things close in and people only find cover: all of them move up together, and keep the room between them.
    const near = this.battle.enemy.human ? [0.585, 0.95] : [this.beast(id) === 'alpha' ? 0.6 : 0.54, 0.72], been = enter === null ? p * 1.6 : clamp((at - enter - COMES) / (L * 0.4));
    s.x = mix(s.x, this.w * near[0] + (s.x - this.w * 0.61) * near[1], ease(been) * (0.8 + hash(id) * 0.2));
    s.x = min(s.x + tide * 0.1, this.w * 0.97);
    if (this.script && this.beaten(t) && !down) { // and in they come. Then the hall is theirs
      const all = this.spread().get(id) || s, q = smooth((t - L + 1.3) / 2.1); s.x = mix(s.x, all.x, q); s.y = mix(s.y, all.y, q);
    }
    const trap = this.traps?.find((x) => x.foes.includes(id) && x.t > (enter ?? -1)), plate = trap && this.things.find((x) => x.n === trap.spot);
    if (plate && at < trap.t + COMES) { // it goes off under them, so that is where they tread
      const q = this.spotOf(plate), n = trap.foes.indexOf(id), m = smooth((at - trap.t) / COMES);
      s.x = mix(q.x + (n - (trap.foes.length - 1) / 2) * q.size * 0.5, s.x, m); s.y = mix(q.y - q.size * 0.06 + n * 1.5, s.y, m);
    }
    if (hole) { // out there, up to the sill, and in
      const out = { x: hole.x + (hash(id + 5) - 0.5) * hole.r * 1.5, y: hole.y + hole.r * (0.66 + 0.12 * hash(id + 9)) }, sill = { x: hole.x, y: hole.y + hole.r * 0.93 }, k = trap ? clamp(trap.t - enter, 0.2, 2.4) : COMES;
      const q = at < enter ? smooth((at - enter + 0.5) / 0.5) : smooth((at - enter) / k), [from, to] = at < enter ? [out, sill] : [sill, s];
      s.x = mix(from.x, to.x, q); s.y = mix(from.y, to.y, q);
      s.size = this.S * mix(at < enter ? 0.6 : 0.68, at < enter ? 0.68 : s.full / this.S, q); s.outside = at < enter;
    }
    return s;
  }

  /** The last second of a fight that was not won. */
  beaten(t) {
    return this.won === Infinity && t > this.script.length - 1.3;
  }

  foeCount() {
    return this.script?.foes ?? min(14, this.battle.enemy.count);
  }

  /** The creature number i is, or null for a person. */
  beast(i) {
    return this.foes[i % this.foes.length].beast || null;
  }

  // --------------------------------------------------------------- drawing --

  /** @param {number} t seconds into the fight  @param {number} now ms */
  draw(t, now) {
    t = max(0, t);
    const { ctx } = this;
    this.pace(now);
    ctx.setTransform(this.px, 0, 0, this.px, 0, 0);
    ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'medium';
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
    ctx.save();
    if (!this.still) this.camera(t, now);
    this.drawPlace(now, t);
    this.drawGround(t);
    this.drawUnits(t, now);
    if (this.script) this.drawFire(t, now);
    this.drawMotes(now);
    ctx.restore();
    this.drawVignette();
    if (this.script) this.drawWords(t);
  }

  /** Paint fewer figures a frame on a phone that is falling behind. */
  pace(now) {
    const gap = now - (this.last ?? now); this.last = now;
    if (gap <= 0 || gap > 200) return;
    this.gap = mix(this.gap ?? 16, gap, 0.08);
    this.quota = this.gap > 19 ? max(4, this.quota * 0.96) : min(24, this.quota + 0.1);
  }

  camera(t, now) {
    const { ctx, w, h } = this, jolt = this.jolt(t, now);
    if (jolt) ctx.translate(jolt * this.S * 0.03, abs(jolt) * this.S * 0.045);
    const z = this.script ? 1 + 0.07 * (1 - ease(t / 1.8)) + 0.025 * smooth(t / this.script.length) : 1;
    ctx.translate(w / 2, h * 0.8); ctx.scale(z, z); ctx.translate(-w / 2, -h * 0.8);
  }

  /** The picture, cut to this canvas with a little to spare. */
  drawPlace(now, t) {
    const { ctx, px } = this, { m, W, H, k, x, y } = this.crop();
    if (!this.back) {
      const c = this.back = document.createElement('canvas'); c.width = round(W * px); c.height = round(H * px);
      const g = c.getContext('2d'), pic = art.pic(`battle_${this.place.pic}`); g.scale(px, px);
      if (pic) {
        g.imageSmoothingQuality = 'high'; g.drawImage(pic, x, y, 1600 * k, 800 * k);
        this.onPic = (u, v) => [x - m + u * 1600 * k, y - m + v * 800 * k, k * 800];
      } else {
        const s = g.createLinearGradient(0, 0, 0, H * 0.62); s.addColorStop(0, this.place.sky[0]); s.addColorStop(1, this.place.sky[1]);
        g.fillStyle = s; g.fillRect(0, 0, W, H); g.fillStyle = this.place.floor; g.fillRect(0, H * 0.6, W, H * 0.4); this.onPic = null;
      }
      if (this.place.dim) { g.fillStyle = this.place.dim; g.fillRect(0, 0, W, H); }
    }
    ctx.drawImage(this.back, -m, -m, W, H);
    if (this.place.beacons && this.onPic) {
      ctx.globalCompositeOperation = 'lighter';
      this.place.beacons.forEach(([u, v], i) => {
        const [x, y, H] = this.onPic(u, v), k = this.still ? 0.5 : 0.5 + 0.5 * sin(now / 270 + i * 0.9), a = now / 330 + i * 1.3;
        stampAt(ctx, glow('#ff4a2a'), x, y, H * 0.34, 0.22 + 0.5 * k);
        if (!this.still) for (const q of [0, PI]) stampAt(ctx, glow('#ff5a34'), x + cos(a + q) * H * 0.22, y + H * 0.02, H * 0.3 * (0.3 + 0.7 * abs(cos(a + q))), 0.34 * max(0, sin(a + q)), H * 0.07);
      });
      ctx.globalCompositeOperation = 'source-over';
    }
    if (this.door) this.drawDoor(t, now);
    if (this.place.pic === 'scar' && this.onPic) { const [x, y, H] = this.onPic(0.5, 0.63); ctx.globalCompositeOperation = 'lighter'; stampAt(ctx, glow('#8fe03a'), x, y, H * 0.6, this.still ? 0.18 : 0.18 + 0.08 * sin(now / 700), H * 0.22); ctx.globalCompositeOperation = 'source-over'; }
  }

  /** A blow on the door shakes everything: from -1 to 1, and gone in a moment. Before it starts they knock now and then. */
  jolt(t, now) {
    if (this.still || !this.door) return 0;
    let is = 0;
    for (const k of this.blows(t, now)) if (k.age < 0.6) is += k.hard * Math.exp(-k.age * 8) * sin(k.age * 62);
    return is;
  }
  blows(t, now) {
    if (this.script) return this.knocks.filter((k) => k.t <= t && t - k.t < 1.4).map((k) => ({ age: t - k.t, hard: k.hard ?? 0.6, seed: k.t }));
    const n = floor((now - (this.began ??= now)) / 1000 / 4.2), age = (now - this.began) / 1000 - n * 4.2 - 1.1;
    return [0, 0.42].map((d) => ({ age: age - d, hard: 0.4, seed: n * 7 + d })).filter((k) => k.age >= 0 && k.age < 1.4);
  }

  /** The door of the step it is: two leaves in a round hole, the left one with the wheel. They shake, and slide into the wall. */
  drawDoor(t, now) {
    const { ctx } = this, o = this.hole(), pic = art.pic(`battle_door_${this.door}`), dark = art.pic('battle_door_shade'), open = this.openAt(t);
    if (!o) return;
    if (dark && open < 1) { ctx.globalAlpha = 1 - clamp(open); ctx.drawImage(dark, o.x0, o.y0, 1600 * o.q, 800 * o.q); ctx.globalAlpha = 1; }
    if (open > 0.02) { // the evening falls in, and whoever is still out there is seen through it
      this.drawOutside(t, now, o);
      ctx.globalCompositeOperation = 'lighter'; stampAt(ctx, glow('#ffd79a'), o.x, o.y + o.r * 0.9, o.r * 1.5 * open, 0.22 * open, o.r * 0.5); ctx.globalCompositeOperation = 'source-over';
    }
    const jolt = this.jolt(t, now) * o.r * 0.035, strain = !this.still && open > 0.02 && open < 0.6 ? sin(now / 28) * o.r * 0.006 : 0, go = o.r * (open + max(0, (open - 0.3) / 0.7)), boss = 50.4 * o.q, R = open > 0.01 ? 146 * o.q : o.r;
    if (pic && open < 0.995) {
      ctx.save(); ctx.beginPath(); ctx.arc(o.x, o.y, R, 0, TAU); ctx.clip();
      for (const side of [1, -1]) {
        ctx.save(); ctx.translate(side * go + jolt + strain * side, abs(jolt) * 0.5); ctx.beginPath();
        if (side < 0) { ctx.rect(o.x - o.r, o.y - o.r, o.r, o.r * 2); ctx.moveTo(o.x + boss, o.y); ctx.arc(o.x, o.y, boss, 0, TAU); ctx.clip(); } else { // its half first, and then without the whole of the wheel: in one path the half of it beyond the middle would come back in
          ctx.rect(o.x, o.y - o.r, o.r, o.r * 2); ctx.clip(); ctx.beginPath(); ctx.rect(o.x - o.r, o.y - o.r, o.r * 2, o.r * 2); ctx.moveTo(o.x + boss, o.y); ctx.arc(o.x, o.y, boss, 0, TAU); ctx.clip('evenodd');
        }
        ctx.drawImage(pic, o.x - o.r, o.y - o.r, o.r * 2, o.r * 2); ctx.restore();
      }
      ctx.restore();
    }
    if (this.still) return;
    // dust out of the wall at every blow, and along the floor when it slides
    for (const k of this.blows(t, now)) for (let i = 0; i < 7; i++) {
      const a = -PI + ((i + 0.5) / 7) * PI, q = k.age / 1.2, r = o.r * (0.05 + 0.13 * ease(q)); if (q > 1) break;
      stampAt(ctx, puff(this.place.dust, i % 3), o.x + cos(a) * o.r * (1 + 0.06 * q) + (hash(k.seed + i) - 0.5) * o.r * 0.2, o.y + sin(a) * o.r + q * q * o.r * 0.7, r, k.hard * 0.8 * (1 - q));
    }
    for (const m of this.moves || []) if (m.t >= 0) { const age = t - m.t; if (age < 0 || age > 1.1) continue; for (const x of [-1, 1]) this.burst(o.x + x * o.r * 0.9, o.y + o.r, age, m.t + x, o.r * 0.55, this.place.dust, 5, 1.1); this.burst(o.x, o.y + o.r, age, m.t, o.r * 1.1, this.place.dust, 7, 0.9); }
  }

  /** The ones who are not in yet, through the hole. */
  drawOutside(t, now, o) {
    if (!this.script?.enters) return;
    const { ctx } = this, list = [];
    for (let i = 0; i < this.foeCount(); i++) { const u = { key: `f${i}`, i, ...this.where(`f${i}`, t) }, gone = this.out.get(u.key); if (u.outside && !(gone && t > gone.t + 0.6)) list.push(u); }
    ctx.save(); ctx.beginPath(); ctx.arc(o.x, o.y, 150 * o.q, 0, TAU); ctx.clip();
    this.dropped(t, true);
    for (const u of list.sort((a, b) => a.y - b.y)) this.drawFoe(u, t, now);
    ctx.fillStyle = 'rgba(96, 52, 50, .16)'; ctx.fillRect(o.x - o.r, o.y - o.r, o.r * 2, o.r * 2); // the dust between us and them
    ctx.restore();
  }

  /** What the fight leaves on the floor: spent cases and dropped guns. */
  drawGround(t) {
    if (!this.script) return;
    const { ctx, S } = this;
    ctx.fillStyle = '#d9a848';
    for (const s of this.shots) {
      const age = t - s.t; if (age < 0.62) { if (age < 0) break; continue; } if (age > 7 || !this.gunOf(s.from) || this.gunOf(s.from) === 'club') continue;
      const c = this.shell(s, 0.62); ctx.globalAlpha = min(0.8, (7 - age) * 0.5); ctx.save(); ctx.translate(c.x, c.y); ctx.rotate(hash(s.t) * 3); ctx.fillRect(-S * 0.02, -S * 0.009, S * 0.04, S * 0.018); ctx.restore();
    }
    ctx.globalAlpha = 1;
    this.dropped(t, false);
  }

  /** A gun leaves the hand that held it, turns over once and lies there: in the hall, or `outside`, where the door hides it when it shuts. */
  dropped(t, outside) {
    const { ctx } = this;
    for (const [key, g] of this.out) {
      const gun = this.gunOf(key), age = t - g.t; if (!gun || age < 0.05 || (key[0] === 'f' && age > GONE)) continue;
      const p = this.where(key, g.t); if (!!p.outside !== outside) continue;
      const s = p.size ?? this.sizeAt(p.y), d = key[0] === 'u' ? 1 : -1, k = this.still ? 1 : clamp(age / 0.5);
      ctx.save(); ctx.globalAlpha = key[0] === 'f' ? clamp((GONE - age) * 1.6) : 1;
      ctx.translate(p.x + d * s * (0.25 + 0.3 * k), p.y - s * (0.6 * (1 - k * k) + 0.45 * sin(k * PI) * 0.6) + s * 0.02); ctx.rotate(d * (k * TAU + 0.12)); ctx.scale(d * s / 100, s / 100); GUNS[gun](ctx); ctx.restore();
    }
    ctx.globalAlpha = 1;
  }

  // ---------------------------------------------------------------- people --

  gunOf(key) {
    const i = Number(key.slice(1));
    if (key[0] === 'g') return 'turret';
    if (key[0] === 'u') return this.crew.get(i)?.gun || 'pipe_gun';
    return this.foes[i % this.foes.length].gun || null;
  }

  drawUnits(t, now) {
    const units = [], inside = !this.door || this.script; // before it starts they are behind the door
    for (const id of this.battle.memberIds) units.push({ key: `u${id}`, id });
    if (inside) for (let i = 0; i < this.foeCount(); i++) units.push({ key: `f${i}`, i });
    for (const u of units) {
      Object.assign(u, this.where(u.key, t));
      if (!this.script && u.key[0] === 'u') this.stroll(u, now);
      u.size ??= this.sizeAt(u.y);
    }
    for (const x of this.things) { const p = this.spotOf(x); units.push({ key: `g${x.n}`, thing: x, ...p, y: p.y + (THINGS[x.what].flat ? -p.size * 0.3 : 0), foot: p.y }); }
    // The bags stay where they are put, whatever becomes of whoever is behind them. In the hall there are only the ones that were bought.
    if (!this.door && PLANS[this.plan?.push]?.kneel) for (const id of this.battle.memberIds) if (this.kneels(id)) {
      const s = this.ourSpot(this.battle.memberIds.indexOf(id), id), y = this.laneY(s.lane), size = this.sizeAt(y);
      units.push({ key: `b${id}`, bags: true, size, x: s.x + size * 0.45, y: y + size * 0.05 });
    }
    units.sort((a, b) => a.y - b.y);
    // whoever was painted longest ago goes first when there is not time for all
    const stale = units.filter((u) => !u.bags && !u.thing).map((u) => this.cels.get(u.key)?.turn ?? 0).sort((a, b) => a - b);
    this.due = stale[min(stale.length - 1, max(0, floor(this.quota) - 1))] ?? 0;
    for (const u of units) {
      if (u.bags) this.drawBags(u);
      else if (u.thing) this.drawThing(u, t, now);
      else if (u.key[0] === 'u') this.drawOurs(u, t, now);
      else if (!u.outside) this.drawFoe(u, t, now);
    }
  }

  /** A Turret, a Trap, Sandbags or a Watch post, at work or broken. */
  drawThing(u, t, now) {
    const { ctx } = this, { what, broken } = u.thing, [w, h] = THINGS[what].size, U = u.size / 24, down = t >= broken ? t - broken : -1, sunk = down < 0 ? 0 : this.still ? 1 : ease(down / 0.5);
    const draw = (name) => { const pic = art.pic(name); if (pic) ctx.drawImage(sunk ? charred(name, pic, sunk) : pic, (-w / 2) * U, -h * U, w * U, h * U); };
    const sprung = what === 'trap' && this.traps?.find((x) => x.spot === u.thing.n && t >= x.t), age = sprung ? t - sprung.t : -1;
    this.footing({ x: u.x, y: u.foot }, w * U * (what === 'trap' ? 0.36 : 0.32));
    ctx.save(); ctx.translate(u.x, u.foot + 1.6 * U); ctx.rotate(sunk * (u.thing.n % 2 ? -0.16 : 0.14)); ctx.scale(-1, 1);
    if (what === 'turret') {
      const a = sunk ? -0.42 * sunk : -this.aim(u, t, now), [px, py] = HEAD.pivot, s = this.script && this.lastShot(u.key, t), kick = s ? 1 - (t - s.t) / KICK : 0;
      draw('turret_base');
      ctx.translate(px * U, py * U); ctx.rotate(a); ctx.translate(-px * U + kick * 1.1 * U, -py * U); draw('turret_head');
    } else if (what === 'trap' && age >= 0 && age < 0.7) { // the plate jumps, and drops back
      const up = age < 0.08 ? age / 0.08 : max(0, 1 - (age - 0.08) / 0.5); ctx.scale(1, 1 + 0.75 * up); draw('trap');
    } else draw(what);
    ctx.restore();
    if (age >= 0 && age < 0.5) { const f = 1 - age / 0.5; ctx.globalCompositeOperation = 'lighter'; stampAt(ctx, glow('#fff0b0'), u.x, u.foot - u.size * 0.2, u.size * 1.5 * (0.6 + 0.4 * f), f, u.size * 0.8); ctx.globalCompositeOperation = 'source-over'; }
    if (age >= 0) this.burst(u.x, u.foot, age, u.thing.n + 3, u.size * 1.4, this.place.dust, 9, 0.9);
    if (what === 'watch' && down < 0) this.drawBeam(u, U, t, now);
    if (what === 'bags' && this.script && !this.still) for (const s of this.shots) { // what was meant for whoever is behind them
      if (s.t > t) break;
      const q = t - s.t - FLIGHT; if (q < 0 || q > 0.6 || s.side === 'us' || !this.tucked.has(Number(s.to.slice(1))) || this.tucked.get(Number(s.to.slice(1)))[0] !== u.thing) continue;
      this.burst(u.x + (hash(s.t) - 0.3) * u.size * 0.7, u.foot - u.size * 0.3, q, s.t, u.size * 0.42, '#d9bd84', 5, 0.6);
    }
    if (down >= 0) {
      if (!this.still) this.burst(u.x, u.foot, down, u.thing.n, u.size, '#6b5a5e', 7, 0.8);
      for (let i = 0; i < 4; i++) { const k = this.still ? (i + 1) / 5 : (now / 1900 + i / 4) % 1; stampAt(ctx, puff('#5b4c54', i % 3, '#b8a8a4', '#241824'), u.x + sin(k * 4 + i) * u.size * 0.08 + (hash(i + 2) - 0.5) * u.size * 0.3, u.foot - u.size * (0.35 + k * 0.95), u.size * (0.09 + 0.2 * k), min(1, down * 1.5 + 0.2) * 0.62 * (1 - k)); }
    }
  }

  /** Which way the Turret looks: from the last one it shot at round to the next, and over the door while there is nobody. */
  aim(u, t, now) {
    const U = u.size / 24, x = u.x, y = u.foot + (1.6 + HEAD.pivot[1]) * U, to = (key, at) => { const p = this.body(key, at); return clamp(Math.atan2(p[1] - y, p[0] - x), -0.45, 0.5); };
    const idle = this.still ? 0 : sin(now / 1400 + u.thing.n) * 0.12;
    if (!this.script) return idle;
    let was = null, next = null;
    for (const s of this.shots) { if (s.from !== u.key) continue; if (s.t <= t) was = s; else { next = s; break; } }
    const from = was ? to(was.to, min(t, was.t + 0.1)) : idle;
    if (!next || next.t - t > 0.5) return was && t - was.t > 0.6 ? mix(from, idle, smooth((t - was.t - 0.6) / 0.6)) : from;
    return mix(was && t - was.t < 0.6 ? from : idle, to(next.to, t), smooth(1 - (next.t - t) / 0.5));
  }

  /** The lamp of the Watch post, going over them. */
  drawBeam(u, U, t, now) {
    const { ctx, w, h } = this, x = u.x + LAMP[0] * U, y = u.foot + (1.6 + LAMP[1]) * U, k = this.still ? 0.6 : 0.5 + 0.5 * sin(now / 1100 + u.thing.n * 2), tx = w * mix(0.55, 0.95, k), ty = h * 0.86, r = w * 0.1;
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    const g = ctx.createLinearGradient(x, y, tx, ty); g.addColorStop(0, 'rgba(255, 236, 170, .13)'); g.addColorStop(1, 'rgba(255, 226, 150, 0)');
    ctx.fillStyle = g; // brightest in the middle: one inside the other, and no hard edge
    for (const q of [1.25, 0.95, 0.65, 0.35]) { ctx.beginPath(); ctx.moveTo(x, y - U * q); ctx.lineTo(tx + r * 0.8 * q, ty - r * 0.7 * q); ctx.lineTo(tx - r * q, ty + r * 0.2 * q); ctx.lineTo(x, y + U * q); ctx.closePath(); ctx.fill(); }
    stampAt(ctx, glow('#ffe6a4'), tx, ty, r * 1.5, 0.35, r * 0.55); stampAt(ctx, glow('#fff2c4'), x, y, 7 * U, 0.8);
    ctx.restore();
  }

  /** Before it starts, a change of plan is something to watch: they walk to it. */
  stroll(u, now) {
    const a = this.at.get(u.key), dt = a ? min(0.05, (now - a.now) / 1000) : 0;
    if (!a || this.still) { this.at.set(u.key, { x: u.x, y: u.y, now }); return; }
    const dx = u.x - a.x, dy = u.y - a.y, d = Math.hypot(dx, dy), go = min(d, this.w * 0.34 * dt);
    if (d > 0.6) { this.strolls = now; a.x += (dx / d) * go; a.y += (dy / d) * go; u.going = dx < 0 ? -1 : 1; } else { a.x = u.x; a.y = u.y; }
    a.now = now; u.x = a.x; u.y = a.y;
  }

  lastShot(key, t, within = KICK) {
    for (const s of this.shots || []) {
      if (s.t > t) break;
      if (s.from === key && t - s.t < within) return s;
    }
    return null;
  }

  /** How long a shot takes to arrive: bullets, bricks and claws all differ. */
  flight(s) {
    const g = this.gunOf(s.from);
    return !g ? 0.16 : g === 'club' ? LOB : FLIGHT;
  }

  struck(key, t) {
    if (this.still) return 0;
    for (const s of this.shots || []) {
      if (s.t > t) break;
      const age = t - s.t - this.flight(s);
      if (s.to === key && s.hit && age >= 0 && age < 0.13) return 1 - age / 0.13;
    }
    return 0;
  }

  /** The second everything is drawn at. Held still, it is one with everybody's eyes open. */
  clock(t, now, seed) {
    if (!this.still) return this.script ? t : now / 1000;
    return 0.4 + ((0.124 + seed * 0.618) % 1 > 0.94 ? 0.4 : 0);
  }

  moving(key, t) {
    if (!this.script || t <= 0.05) return 0;
    const v = (this.where(key, t).x - this.where(key, t - 0.1).x) / this.w;
    return abs(v) > 0.0011 ? Math.sign(v) : 0;
  }

  drawOurs(u, t, now) {
    const me = this.crew.get(u.id), gone = this.out?.get(u.key), T = this.clock(t, now, u.id);
    const base = { look: me.look, role: me.role, gun: me.gun, wear: me.wear, t: T, seed: u.id, size: u.size };
    const fell = this.falls?.get(u.key)?.find((f) => t >= f.t && t < f.up); // off their feet, and up again
    if (fell && !(gone && t >= gone.t)) { this.fallen(u, base, min((t - fell.t) / FALL, (fell.up - t) / RISE), -1, 1, min(t - fell.t, FALL * 0.7)); return; }
    if (gone && t >= gone.t) {
      const x = this.fallen(u, base, (t - gone.t) / FALL, -1, 1, t - gone.t);
      if (!gone.dead) this.stars({ ...u, x }, t - gone.t, now);
      return;
    }
    if (me.look.legend) { // the light that is always round them
      const c = this.ctx; c.globalCompositeOperation = 'lighter';
      stampAt(c, glow('#ffb640'), u.x, u.y - u.size * 0.5, u.size * 0.8, 0.85); stampAt(c, glow('#ffb640'), u.x, u.y, u.size * 0.62, 1, u.size * 0.17);
      c.globalCompositeOperation = 'source-over';
    }
    let act = 'ready', kick = 0, flip = false;
    if (this.script) {
      const s = this.lastShot(u.key, t), going = this.moving(u.key, t);
      kick = s ? Math.pow(1 - (t - s.t) / KICK, 1.4) : 0;
      if (this.beaten(t)) { act = 'walk'; flip = true; base.t = T * 1.7; }
      else if (t > this.won + 0.35 && !this.still) act = 'hooray';
      else if (this.goes.get(u.key)?.some((g) => g.tends && t > g.t + g.walk && t < g.back)) act = 'tend';
      else if (going && !kick) { act = going > 0 ? 'charge' : 'walk'; if (going < 0) base.t = -T; }
      else act = this.kneels(u.id) ? 'kneel' : 'fight';
    } else if (u.going) { act = 'walk'; flip = u.going < 0; } else if (this.kneels(u.id)) act = 'kneel';
    this.footing(u, u.size * 0.2);
    if (this.script && act !== 'fight' && act !== 'kneel') this.dust(u, t);
    const cel = this.cel(u, { act, live: !this.still, step: -Math.ceil(kick * 4) }, (g) => drawFigure(g, { ...base, action: act, kick, flip, shadow: false }), this.struck(u.key, t));
    this.stamp(cel, u.x - (kick || 0) * u.size * 0.03, u.y);
  }

  /** A few sandbags to kneel behind: the tidy end of the pile at the front of the airlock, and the same again turned round. */
  drawBags(u) {
    const pic = art.pic('battle_front_bags');
    if (!pic) return;
    if (!this.bags) { // one pile, and a smaller one on top of it
      const k = pic.width / 1600, w = 134 * k, h = 95 * k, c = this.bags = document.createElement('canvas'), g = c.getContext('2d');
      c.width = round(w * 2); c.height = round(h * 1.62);
      for (const [size, up] of [[0.74, 0.92], [1, 0]]) for (const turn of [1, -1]) {
        g.save(); g.translate(w, c.height - h * (up + size) + (up ? h * 0.04 : 0)); g.scale(turn * size, size);
        g.drawImage(pic, 1316 * k, 38 * k, w, h, -w, 0, w + 0.5, h); g.restore();
      }
    }
    const w = u.size * 0.6, h = (w * this.bags.height) / this.bags.width;
    this.footing(u, w * 0.45);
    this.ctx.drawImage(this.bags, u.x - w / 2, u.y - h, w, h);
  }

  drawFoe(u, t, now) {
    const who = this.foes[u.i % this.foes.length], beast = who.beast, gone = this.out?.get(u.key), seed = u.i + 1, T = this.clock(t, now, seed);
    const struck = this.struck(u.key, t), full = (u.full || u.size) * who.big, near = u.size / (u.full || u.size), wide = beast ? this.girth(beast, full) : full, big = wide * near; // painted once at its full size, and drawn smaller while it is further off
    const age = gone && t >= gone.t ? t - gone.t : -1;
    if (beast) {
      if (age > GONE) return;
      const s = age < 0 && this.lastShot(u.key, t, 0.45), leap = s && !this.still ? smooth(min(1, (t - s.t + 0.12) / 0.2)) * (1 - smooth((t - s.t - 0.22) / 0.23)) : 0;
      const act = age >= 0 ? 'down' : s ? 'attack' : this.moving(u.key, t) ? 'walk' : 'idle', k = age >= 0 ? (this.still ? 1 : clamp(age / FALL)) : s ? clamp((t - s.t) / 0.45 * 0.55 + 0.42) : undefined;
      if (s) { const at = this.where(s.to, t), far = u.x - at.x - big * 0.42; if (beast !== 'broodmother') { u.x -= max(0, min(far, this.w * (beast === 'alpha' ? 0.06 : 0.2))) * leap; u.y = mix(u.y, at.y + 1, leap * 0.6); } }
      if (age >= 0) u.x += big * 0.12 * ease(age / FALL);
      const W = beasts.CREATURES[beast].w || 1;
      this.footing(u, big * 0.26 * W, clamp((GONE - age) * 1.6));
      if (act === 'walk') this.dust(u, t);
      const cel = this.cel(u, { act, live: !this.still && !(age > FALL + 0.1), step: k === undefined ? 0 : round(k * 14), w: max(1.5, W * 1.75) * wide, h: max(1.5, (beasts.CREATURES[beast].h || 1) * 1.4) * wide, mid: 0.5 }, (g) => beasts.drawCreature(g, beast, { size: wide, t: T, seed, action: act, k, flip: true, hurt: 0, shadow: false }), struck);
      this.stamp(cel, u.x + struck * big * 0.05, u.y - this.flung(gone, age) * u.size, clamp((GONE - age) * 1.6), near);
      if (age > GONE - 0.7) this.poof(u, age - GONE + 0.7, big);
      return;
    }
    if (gone?.outside && age >= 0) return;
    const base = { look: who.look, role: who.role, gun: who.gun, band: who.band, sling: who.sling, t: T, seed, size: full };
    u.full = full; u.size *= who.big;
    if (age >= 0 && gone.kind !== 'fled') {
      if (age > GONE) return;
      this.fallen(u, base, age / FALL, 1, clamp((GONE - age) * 1.6), age, this.flung(gone, age));
      if (age > GONE - 0.7) this.poof(u, age - GONE + 0.7, u.size);
      return;
    }
    const hole = age >= 0 && this.door ? this.hole() : null;
    if (hole) { // back out the way they came, unless it has been shut behind them
      const k = smooth(age / 1.1); u.x = mix(u.x, hole.x, k); u.y = mix(u.y, hole.y + hole.r * 0.9, k); u.size = mix(u.size, this.S * 0.62, k);
      if (age > 1.1) return;
    } else if (age >= 0) { u.x += this.w * (age * 0.1 + age * age * 0.16); if (u.x > this.w + u.size) return; }
    const s = this.lastShot(u.key, t), kick = s && age < 0 ? Math.pow(1 - (t - s.t) / KICK, 1.4) : 0, going = age >= 0 || (this.moving(u.key, t) && !kick);
    const act = !this.script ? 'ready' : age >= 0 ? 'walk' : going ? 'charge' : this.beaten(t) && t > this.script.length + 0.4 ? (this.still ? 'ready' : 'hooray') : u.i % 3 === 1 ? 'kneel' : 'fight';
    if (age >= 0) base.t = T * 1.8;
    this.footing(u, u.size * 0.2);
    if (going) this.dust(u, t, age >= 0 ? 0.16 : 0.3);
    const cel = this.cel(u, { act, live: !this.still, step: Math.ceil(kick * 4) }, (g) => drawFigure(g, { ...base, action: act, kick, flip: age < 0, shadow: false }), struck);
    this.stamp(cel, u.x + ((kick || 0) * 0.03 + struck * 0.05) * u.size, u.y, 1, u.size / cel.S);
  }

  /** How high the Trap has thrown somebody, as a share of their size. */
  flung(gone, age) {
    return !this.still && gone?.by === 'trap' && age >= 0 && age < 0.55 ? sin((age / 0.55) * PI) * 0.7 : 0;
  }

  /** The biggest of them have to leave some of the canvas for everybody else. */
  girth(kind, size) {
    return min(size, (this.w * 0.5) / (beasts.CREATURES[kind].w || 1));
  }

  /**
   * A figure's own small canvas. It is painted when it is new, when what the
   * figure is doing changes, or how far through it is (`step`), and otherwise
   * in turn.
   */
  cel(u, { act, live, step = 0, w, h, mid = 0.45 }, paint, hit = 0) {
    const S = u.full || u.size, W = Math.ceil(w || S * 1.7), H = Math.ceil(h || S * 1.6), px = min(this.px, 2.4);
    let c = this.cels.get(u.key), first = !c || abs(c.S - S) > S * 0.04;
    if (first) { const k = c?.c || document.createElement('canvas'); k.width = Math.ceil(W * px); k.height = Math.ceil(H * px); c = { c: k, g: k.getContext('2d'), S, W, H, ox: W * mid, oy: H - S * 0.14, turn: 0 }; this.cels.set(u.key, c); }
    hit = Math.ceil(hit * 3) / 3;
    if (first || c.act !== act || step !== c.step || hit !== c.hit || (live && c.turn <= this.due)) {
      const g = c.g; g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = 'source-over'; g.clearRect(0, 0, c.c.width, c.c.height);
      g.setTransform(px, 0, 0, px, c.ox * px, c.oy * px); g.save(); paint(g); g.restore();
      // the light of wherever this is, and the white of being hit
      const l = g.createLinearGradient(-S * 0.45, 0, S * 0.45, 0); l.addColorStop(0, this.place.light[0]); l.addColorStop(1, this.place.light[1]);
      g.globalCompositeOperation = 'source-atop'; g.fillStyle = l; g.fillRect(-c.ox, -c.oy, W, H);
      if (hit) { g.globalAlpha = 0.45 * hit; g.fillStyle = '#ffeac2'; g.fillRect(-c.ox, -c.oy, W, H); g.globalAlpha = 1; }
      Object.assign(c, { act, step, hit, turn: ++this.turn });
    }
    return c;
  }

  /** One figure, standing on (x, y), at `k` of the size it was painted. */
  stamp(c, x, y, alpha = 1, k = 1) {
    if (alpha <= 0.01) return;
    this.ctx.globalAlpha = min(1, alpha); this.ctx.drawImage(c.c, x - c.ox * k, y - c.oy * k, c.W * k, c.H * k); this.ctx.globalAlpha = 1;
  }

  /** The soft dark patch they stand on, pulled away from the light. */
  footing(u, r, a = 1) {
    stampAt(this.ctx, shade(), u.x + r * 0.25, u.y + r * 0.04, r * 1.7, a, r * 0.42);
  }

  /** Going over, and lying there. `d` is which way they fall, `high` how far something has thrown them up. */
  fallen(u, base, k, d, alpha, age, high = 0) {
    const { ctx } = this, S = u.size, q = this.still ? 1 : clamp(k), turn = smooth(q * 1.05), hop = this.still ? 0 : sin(min(1, q) * PI) * 0.2 + (age > FALL ? max(0, sin((age - FALL) / 0.16 * PI)) * (age < FALL + 0.16) * 0.04 : 0);
    const cel = this.cel(u, { act: 'topple', live: false, step: round(q * 14) }, (g) => drawFigure(g, { ...base, action: 'topple', k: q, flip: d > 0, shadow: false }), 0);
    const mid = S * 0.42, x = clamp(u.x + d * S * 0.42 * ease(q), S * mix(0.2, 0.8, q), this.w - S * mix(0.2, 0.6, q)), up = mix(mid, S * 0.12, turn) + (hop + high) * S, z = S / cel.S;
    this.footing({ x: x + d * S * 0.02 * turn, y: u.y }, S * mix(0.2, 0.36, turn), alpha);
    ctx.save(); ctx.globalAlpha = alpha; ctx.translate(x, u.y - up); ctx.rotate((d * turn * PI) / 2 * (1 + 0.05 * sin(q * PI))); ctx.translate(0, mid);
    ctx.drawImage(cel.c, -cel.ox * z, -cel.oy * z, cel.W * z, cel.H * z); ctx.restore(); ctx.globalAlpha = 1;
    if (!this.still && age > FALL * 0.75) this.burst(x, u.y, age - FALL * 0.75, u.i ?? u.id, S * 0.5, this.place.dust, 5, 0.55);
    return x;
  }

  /** Round and round over somebody who is hurt and will be back. */
  stars(u, age, now) {
    if (age < FALL) return;
    const { ctx } = this, S = u.size, x = u.x - S * 0.36, y = u.y - S * 0.34, T = this.still ? 0 : now / 420;
    for (let i = 0; i < 3; i++) { const a = T + (i * TAU) / 3; star(ctx, x + cos(a) * S * 0.17, y + sin(a) * S * 0.05, S * (0.045 + 0.012 * sin(a)), '#ffd76a'); }
  }

  /** A handful of puffs thrown outwards along the ground. */
  burst(x, y, age, seed, r, hex, n = 5, life = 0.5) {
    if (age < 0 || age > life) return;
    const k = age / life;
    for (let i = 0; i < n; i++) {
      const side = (i / (n - 1) - 0.5) * 2, d = ease(k) * r * (0.6 + hash(seed + i) * 0.5);
      stampAt(this.ctx, puff(hex, i % 3), x + side * d, y - r * 0.12 - sin(k * PI * 0.5) * r * 0.26 * (1 - abs(side) * 0.6), r * (0.16 + 0.2 * ease(k)), 0.75 * (1 - k));
    }
  }

  /** What is left of one of theirs once it has been lying there long enough. */
  poof(u, age, size) {
    if (!this.still) this.burst(u.x + size * 0.3, u.y, age, u.i, size * 0.55, this.place.dust, 6, 0.7);
  }

  /** Kicked up by feet. The puffs are where the feet were, not where they are. */
  dust(u, t, every = 0.3) {
    if (this.still) return;
    for (let j = 0; j < 2; j++) {
      const n = floor(t / every + hash(u.i ?? u.id)) - j, at = (n - hash(u.i ?? u.id)) * every, age = t - at; if (at < 0 || age > 0.55) continue;
      const k = age / 0.55, x = u.x + (this.where(u.key, at).x - this.where(u.key, t).x);
      stampAt(this.ctx, puff(this.place.dust, n % 3 < 0 ? 0 : n % 3), x, u.y - u.size * (0.03 + 0.07 * k), u.size * (0.05 + 0.1 * ease(k)), 0.5 * (1 - k));
    }
  }

  // ------------------------------------------------------------------ fire --

  /** The end of the barrel. */
  muzzle(key, t) {
    if (key[0] === 'g') {
      const x = this.things.find((q) => q.n === Number(key[1])), p = this.spotOf(x), U = p.size / 24, a = this.aim({ ...p, foot: p.y, thing: x, key }, t, 0), [ex, ey] = HEAD.end;
      return [p.x + (ex * cos(a) - ey * sin(a)) * U, p.y + (1.6 + HEAD.pivot[1] + ex * sin(a) + ey * cos(a)) * U, p.size, 1];
    }
    const p = this.where(key, t), s = p.size ?? this.sizeAt(p.y), d = key[0] === 'u' ? 1 : -1, i = Number(key.slice(1));
    const low = key[0] === 'u' ? this.kneels(i) : i % 3 === 1;
    return [p.x + d * s * 0.56, p.y - s * (low ? 0.5 : 0.635), s, d];
  }

  /** The middle of whoever is being aimed at. */
  body(key, t) {
    const p = this.where(key, t), s = p.size ?? this.sizeAt(p.y), b = key[0] === 'f' && this.beast(Number(key.slice(1)));
    return [p.x, p.y - s * 0.5 * (b ? min(1.4, beasts.CREATURES[b].h || 1) : 1), s, p.y];
  }

  /** Where a spent case is, `age` after the shot: up, over, and one bounce. */
  shell(s, age) {
    const [mx, my, S, d] = this.muzzle(s.from, s.t), floorY = this.where(s.from, s.t).y + S * 0.02, x0 = mx - d * S * 0.3, v = 0.5 + hash(s.t * 31) * 0.5;
    const T1 = 0.4, a = min(age, 0.62), x = x0 - d * S * v * a * 0.9, y = a < T1 ? my + (floorY - my) * (a / T1) ** 2 - S * 0.5 * sin((a / T1) * PI) * 0.6 : floorY - S * 0.07 * max(0, sin(((a - T1) / 0.22) * PI));
    return { x, y };
  }

  drawFire(t, now) {
    for (const s of this.shots) {
      const age = t - s.t;
      if (age < 0) break;
      if (age > 0.7) continue;
      const gun = this.gunOf(s.from);
      if (!gun) { this.drawClaws(s, age, t); continue; }
      this.drawShot(s, age, t, gun);
    }
  }

  drawShot(s, age, t, gun) {
    const { ctx, still } = this, [x0, y0, S, d] = this.muzzle(s.from, s.t), [bx, by, bs, floorY] = this.body(s.to, t), lob = gun === 'club';
    const [col, core] = SHOT[gun] || (s.side === 'us' ? ['#ffb84a', '#fff6d0'] : ['#ff7a44', '#ffe4c0']);
    // a miss goes past and hits the ground beyond
    const x1 = s.hit ? bx - d * bs * 0.08 : bx + d * bs * (0.5 + hash(s.t * 91) * 0.8), y1 = s.hit ? by + (hash(s.t * 17) - 0.5) * bs * 0.3 : floorY - bs * (hash(s.t * 57) < 0.5 ? 0.02 : 0.55);
    const F = lob ? LOB : FLIGHT, k = age / F;
    if (lob) {
      if (k < 1) { const y = mix(y0 - S * 0.1, y1, k) - sin(k * PI) * S * 0.4; ctx.save(); ctx.translate(mix(x0 - d * S * 0.3, x1, k), y); ctx.rotate(k * 9 * d); ctx.fillStyle = INK; ctx.beginPath(); ctx.roundRect(-S * 0.06, -S * 0.045, S * 0.12, S * 0.09, S * 0.02); ctx.fill(); ctx.fillStyle = '#b5603f'; ctx.beginPath(); ctx.roundRect(-S * 0.045, -S * 0.03, S * 0.09, S * 0.06, S * 0.014); ctx.fill(); ctx.restore(); }
    } else {
      ctx.globalCompositeOperation = 'lighter';
      if (k < 1.5) {
        const a = clamp(k - 0.42), b = clamp(k), xa = mix(x0, x1, a), ya = mix(y0, y1, a), xb = mix(x0, x1, b), yb = mix(y0, y1, b), f = clamp(1.5 - k) * 1.4;
        ctx.lineCap = 'round';
        for (const [w, c, q] of [[0.085, col, 0.28], [0.042, col, 0.8], [0.018, core, 1]]) { ctx.strokeStyle = c; ctx.globalAlpha = min(1, q * f); ctx.lineWidth = max(1, S * w); ctx.beginPath(); ctx.moveTo(xa, ya); ctx.lineTo(xb, yb); ctx.stroke(); }
        stampAt(ctx, glow(col), xb, yb, S * 0.16, f * 0.9);
      }
      if (age < 0.09) { // the flash, and what it lights
        const f = 1 - age / 0.09; stampAt(ctx, glow(col), x0, y0, S * 0.75, 0.55 * f); stampAt(ctx, glow(col), x0, this.where(s.from, s.t).y, S * 0.8, 0.4 * f, S * 0.18);
        ctx.globalAlpha = 1; flare(ctx, x0, y0, S * (0.12 + 0.12 * f), d, hash(s.t * 7), col, core);
      }
      ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1;
      if (!still) {
        if (age < 0.4) stampAt(ctx, puff('#e9dcc8', floor(hash(s.t) * 3)), x0 + d * S * (0.05 + age * 0.3), y0 - age * S * 0.35, S * (0.04 + age * 0.24), 0.4 * (1 - age / 0.4));
        if (age < 0.62) { const c = this.shell(s, age); ctx.save(); ctx.translate(c.x, c.y); ctx.rotate(-d * age * 24); ctx.fillStyle = INK; ctx.fillRect(-S * 0.028, -S * 0.017, S * 0.056, S * 0.034); ctx.fillStyle = '#ecbc55'; ctx.fillRect(-S * 0.02, -S * 0.01, S * 0.04, S * 0.02); ctx.restore(); }
      }
    }
    // where it lands
    const q = (age - F) / 0.36;
    if (q < 0 || q > 1 || still) return;
    const ground = !s.hit && y1 > floorY - bs * 0.1;
    if (s.hit || ground) {
      for (let i = 0; i < 3; i++) { const a = -PI / 2 + (i - 1) * 0.8, r = ease(q) * bs * (ground ? 0.24 : 0.15); stampAt(ctx, puff(ground ? this.place.dust : '#f0dcc0', i), x1 + cos(a) * r, y1 + sin(a) * r, bs * (0.05 + 0.08 * ease(q)), 0.8 * (1 - q)); }
      ctx.globalCompositeOperation = 'lighter'; ctx.strokeStyle = ground ? '#ffd9a0' : '#ffe9b0'; ctx.lineCap = 'round'; ctx.lineWidth = max(1, bs * 0.022 * (1 - q)); ctx.globalAlpha = 1 - q; ctx.beginPath();
      for (let i = 0; i < 5; i++) { const a = PI + (d < 0 ? PI : 0) + (hash(s.t * 13 + i) - 0.5) * 2.4 - (ground ? d * 0.8 : 0), r0 = bs * (0.04 + 0.2 * ease(q)), r1 = bs * (0.08 + 0.3 * ease(q)) * (0.6 + hash(s.t * 3 + i) * 0.5); ctx.moveTo(x1 + cos(a) * r0, y1 + sin(a) * r0 + q * q * bs * 0.1); ctx.lineTo(x1 + cos(a) * r1, y1 + sin(a) * r1 + q * q * bs * 0.1); }
      ctx.stroke(); if (q < 0.4) stampAt(ctx, glow('#ffe2a4'), x1, y1, bs * 0.2, (1 - q / 0.4) * 0.8);
      ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1;
    }
  }

  /** Claws, not bullets: three bright strokes over whoever was reached. */
  drawClaws(s, age, t) {
    const at = age - 0.12, q = at / 0.26;
    if (q < 0 || q > 1) return;
    const { ctx } = this, [x, y, S] = this.body(s.to, t), a = 1 - q * q;
    for (let i = -1; i <= 1; i++) {
      const cx = x + i * S * 0.15, r = S * 0.34, head = clamp(0.35 + q * 3), path = (w) => { ctx.beginPath(); for (let j = 0; j <= 8; j++) { const u = (j / 8) * head, px = cx + r * (0.45 - u * 0.9), py = y - r + u * r * 1.9, b = sin((j / 8) * PI) * w; ctx.lineTo(px + b, py + b * 0.3); } for (let j = 8; j >= 0; j--) { const u = (j / 8) * head, px = cx + r * (0.45 - u * 0.9), py = y - r + u * r * 1.9, b = sin((j / 8) * PI) * w * 0.4; ctx.lineTo(px - b, py - b * 0.3); } ctx.closePath(); };
      ctx.globalAlpha = a; ctx.fillStyle = '#c8402f'; path(S * 0.05); ctx.fill(); ctx.fillStyle = '#fff4dc'; path(S * 0.024); ctx.fill();
    }
    ctx.globalAlpha = 1;
    if (s.hit) this.burst(x, y + S * 0.3, at, s.t, S * 0.34, '#f0dcc0', 4, 0.32);
  }

  /** One word over somebody's head, that jumps up and drifts off. */
  drawWords(t) {
    const { ctx } = this;
    for (const m of this.marks) {
      const age = t - m.t, life = m.life ?? (m.big ? 1.5 : 1.1);
      if (age < 0 || age > life) continue;
      // Over their knees when they are ours: higher up it would lie on the face of whoever stands behind them.
      const p = this.where(m.key, m.t), s = this.sizeAt(p.y), ours = m.key[0] === 'u' && m.big, k = age / life, pop = this.still ? 1 : age < 0.12 ? 0.5 + (age / 0.12) * 0.7 : 1.2 - 0.2 * ease((age - 0.12) / 0.14);
      const size = max(13, min(26, this.S * (m.big ? 0.24 : 0.2)));
      ctx.save(); ctx.font = `800 ${size}px ${this.font}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      const half = ctx.measureText(m.text).width / 2 + 6;
      ctx.translate(clamp(p.x + (ours ? s * 0.12 : 0), half, this.w - half), max(size, p.y - s * ((ours ? 0.1 : 1.18) + (this.still ? 0 : (ours ? 0.16 : 0.34) * ease(k))))); ctx.scale(pop, pop); ctx.rotate(this.still ? 0 : -0.05 * (1 - k)); ctx.globalAlpha = min(1, (1 - k) * 3.2);
      ctx.lineJoin = 'round'; ctx.strokeStyle = INK; ctx.lineWidth = size * 0.3; ctx.strokeText(m.text, 0, 0); ctx.fillStyle = m.tone; ctx.fillText(m.text, 0, 0); ctx.restore();
    }
  }

  // ------------------------------------------------------------------- air --

  drawMotes(now) {
    if (this.still) return;
    const { ctx, w, h } = this, kind = this.place.motes, T = now / 1000;
    if (kind === 'mist') { for (let i = 0; i < 4; i++) { const W = w * (0.9 + hash(i) * 0.5), x = ((hash(i + 5) * 2 + T * (0.012 + hash(i + 9) * 0.014)) % 1.9 - 0.45) * w; ctx.globalAlpha = 0.5; ctx.drawImage(wisp(), x - W / 2, h * (0.46 + i * 0.12), W, h * 0.24); } ctx.globalAlpha = 1; return; }
    const [hex, n, r, rise, drift, add] = { ash: ['#fff2dc', 22, 0.006, 0.045, -0.03, 0], dust: ['#ffe9c4', 18, 0.006, -0.006, 0.02, 1], ember: ['#ffb45a', 16, 0.007, -0.05, -0.02, 1], spore: ['#c4ff6a', 24, 0.011, -0.04, 0.012, 1] }[kind];
    if (add) ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < n; i++) {
      const v = 0.6 + hash(i) * 0.8, x = (((hash(i * 5) + T * drift * v + sin(T * 0.7 * v + i) * 0.012) % 1) + 1) % 1, y = (((hash(i * 9) + T * rise * v) % 1) + 1) % 1;
      stampAt(ctx, glow(hex), x * w, y * h, max(2.4, h * r * (1 + hash(i * 3)) * 1.8), (0.35 + 0.35 * sin(T * 1.4 * v + i * 2)) * sin(y * PI));
    }
    ctx.globalCompositeOperation = 'source-over';
  }

  /** What stands between us and them at the edge of the picture, and a darker rim. */
  drawVignette() {
    const { ctx, w, h, px } = this;
    if (!this.over || (!this.hasFront && art.pic(`battle_front_${this.place.front}`))) {
      const c = this.over = document.createElement('canvas'); c.width = round(w * px); c.height = round(h * px); const g = c.getContext('2d'); g.scale(px, px); g.imageSmoothingQuality = 'high';
      const v = g.createRadialGradient(w / 2, h * 0.52, h * 0.45, w / 2, h * 0.52, max(w, h) * 0.82); v.addColorStop(0, 'rgba(32,14,30,0)'); v.addColorStop(1, 'rgba(32,14,30,.55)'); g.fillStyle = v; g.fillRect(0, 0, w, h);
      const pic = art.pic(`battle_front_${this.place.front}`); this.hasFront = !!pic;
      if (pic) { // one end in each corner, whatever the shape of the canvas
        const half = pic.width / 2, k = min((h * 0.2) / pic.height, (w * 0.3) / half), H = pic.height * k, W = half * k;
        g.drawImage(pic, 0, 0, half, pic.height, 0, h - H, W, H); g.drawImage(pic, half, 0, half, pic.height, w - W, h - H, W, H);
      }
    }
    ctx.drawImage(this.over, 0, 0, w, h);
  }
}

/** The same picture, black with smoke: `k` how far. In two steps, so that there are never many of them. */
function charred(name, pic, k) {
  const deep = k > 0.5 ? 0.5 : 0.25;
  return sprite(`c${name}${deep}`, pic.width, pic.height, (c, w, h) => { c.drawImage(pic, 0, 0); c.globalCompositeOperation = 'source-atop'; c.fillStyle = `rgba(30, 16, 28, ${deep})`; c.fillRect(0, 0, w, h); });
}

/** The shape of a shot leaving: a few long points forward and short ones round it. */
function flare(ctx, x, y, r, d, seed, col, core) {
  for (const [c, k] of [[col, 1], [core, 0.58]]) {
    ctx.fillStyle = c; ctx.beginPath();
    for (let i = 0; i < 14; i++) { const a = (i / 14) * TAU, ahead = max(0, cos(a)), q = i % 2 ? 0.34 : 0.7 + ahead * ahead * 1.5 + hash(seed * 50 + i) * 0.35; ctx.lineTo(x + d * cos(a) * r * q * k + d * r * 0.35 * k, y + sin(a) * r * q * k * 0.8); }
    ctx.closePath(); ctx.fill();
  }
}

function star(ctx, x, y, r, fill) {
  ctx.beginPath(); for (let i = 0; i < 10; i++) { const a = -PI / 2 + (i * PI) / 5, q = i % 2 ? r * 0.48 : r; ctx.lineTo(x + cos(a) * q, y + sin(a) * q); } ctx.closePath();
  ctx.lineJoin = 'round'; ctx.strokeStyle = INK; ctx.lineWidth = r * 0.5; ctx.stroke(); ctx.fillStyle = fill; ctx.fill();
}
