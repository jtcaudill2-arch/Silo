/**
 * battleScene.js - draws one fight on a canvas, from the timeline.
 *
 * Handed a script from sim/battle.js and a time, it draws that moment. Nothing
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
import { styleOf } from '../data/tactics.js';

// --------------------------------------------------------------- who they are ---
/** What to draw for one of these: a key of CREATURES, or a role in OUTFITS. */
const KINDS = {
  scrappers: ['raider', 'scrap', 'raider', 'raider'],
  dust_runners: ['trader', 'raider', 'trader'],
  slag_crews: ['ash', 'ash', 'scrap'],
  warband: ['ash', 'cultist', 'scrap', 'ash', 'raider'],
  shamblers: ['shambler', 'husk', 'shambler'],
  rippers: ['ravager'],
  bloats: ['bloater'],
  hulks: ['alpha'],
  broodmother: ['broodmother'],
  squatters: ['trader', 'raider', 'resident'],
  husks: ['husk'],
};
export function threatKind(enemyId, i = 0) {
  if (enemyId === 'broodmother' && i > 0) return 'shambler';
  const list = KINDS[enemyId] ?? (styleOf(enemyId) === 'garrison' ? ['militia'] : KINDS.scrappers);
  return list[i % list.length];
}

const ARMS = {
  raider: ['pipe_gun', 'service_rifle'], trader: ['service_rifle', 'pipe_gun'], ash: ['slag_autogun', 'breaching_carbine'],
  scrap: ['breaching_carbine', 'pipe_gun'], cultist: ['rail_carbine'], resident: ['club'],
};
/** Another silo's soldiers must not look like ours. */
const GARRISON = { top: '#8a4a52', sleeve: '#8a4a52', legs: '#4c4654', boots: '#2d2a30', wear: ['armour', 'belt'], armour: '#4e4152', hat: null, gloves: '#3a3038' };
/** What comes out of the end of each gun: the colour round it, and in it. */
const SHOT = {
  mag_rifle: ['#4fd8c8', '#e8fffb'], rail_carbine: ['#a880ff', '#f4ecff'], garrison_rifle: ['#6fb8ff', '#eef8ff'], slag_autogun: ['#ff7a3a', '#ffe6bc'],
};

// ----------------------------------------------------------------- the places ---
/**
 * light: the colour that falls on people from the left and from the right.
 * motes: what hangs in the air. front: the strip along the bottom. sky and
 * floor are what is drawn if the picture never arrives.
 */
export const PLACES = {
  near: { sky: ['#c98d62', '#f8dcab'], floor: '#6f645e', light: ['rgba(255,214,150,.16)', 'rgba(70,30,60,.12)'], motes: 'ash', front: 'rubble', dust: '#c9b497' },
  mid: { sky: ['#3f6c86', '#ffdf9e'], floor: '#7d7272', light: ['rgba(255,196,120,.18)', 'rgba(60,40,90,.16)'], motes: 'dust', front: 'rubble', dust: '#d3b089' },
  deep: { sky: ['#3a4060', '#d8b49a'], floor: '#73605e', light: ['rgba(70,60,120,.24)', 'rgba(255,224,190,.10)'], motes: 'mist', front: 'roots', dust: '#a39098' },
  approach: { sky: ['#3b3566', '#ffc07a'], floor: '#946452', light: ['rgba(255,170,90,.12)', 'rgba(80,30,90,.22)'], motes: 'ember', front: 'bags', dust: '#c08a68' },
  scar: { sky: ['#1f1c3a', '#5f9a5e'], floor: '#66565a', light: ['rgba(50,24,90,.26)', 'rgba(150,235,70,.16)'], motes: 'spore', front: 'rubble', dust: '#8a7f78' },
  airlock: { sky: ['#5f5862', '#a39c94'], floor: '#857c7a', light: ['rgba(255,80,40,.16)', 'rgba(255,214,150,.16)'], motes: 'dust', front: 'bags', dust: '#bfa893', beacons: [[0.037, 0.36], [0.261, 0.36], [0.59, 0.385]] },
  silo: { sky: ['#6d6a66', '#c9bc98'], floor: '#8a8478', light: ['rgba(255,220,160,.10)', 'rgba(40,30,70,.14)'], motes: 'dust', front: 'bags', dust: '#c4b698' },
};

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
const RISE = 0.55; // and to get back up
const GONE = 1.9; // one of theirs has faded this long after falling
const FLIGHT = 0.07; // a bullet, muzzle to mark
const LOB = 0.26; // a brick
const FUSE = 0.55; // a grenade in the air
const KICK = 0.15;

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
  /** A grenade: arm right back, then over the top. */
  lob(t, s, o) {
    const k = o.k ?? 0, up = smooth(k / 0.62), go = smooth((k - 0.62) / 0.2);
    return { hip: [0.3 + go * 0.2, -0.4], knee: [0.2, 0.2], sh: [mix(mix(0.3, -1.95, up), -4.95, go), mix(0.9, 0.4, go)], el: [mix(mix(1.1, -0.5, up), 0.15, go), 0.5], lean: mix(-0.16 * up, 0.24, go), bob: 0, look: 1, mouth: go * 0.7 };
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
   * @param {object} battle  from Game.nextBattle
   * @param {{plan?:object, reducedMotion?:boolean, state?:object, members?:object[]}} opts
   *   `members` (or `state`) is where the faces and the guns come from. Without
   *   either, everybody gets a face from their number.
   */
  constructor(canvas, battle, opts = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.battle = battle;
    this.still = !!opts.reducedMotion;
    this.script = null;
    this.plan = opts.plan;
    this.place = PLACES[battle.place] || PLACES.near;
    this.crew = new Map(battle.memberIds.map((id) => [id, this.soldier(id, opts)]));
    this.cels = new Map();
    this.at = new Map(); // where each of ours is walking from, on the plan
    this.quota = 9; // figures repainted per frame, as many as the frames allow
    this.turn = 0; // counts every repaint, so the oldest is the lowest
    this.font = letters();
    this.resize();
    if (typeof ResizeObserver === 'function') new ResizeObserver(() => { if (canvas.isConnected && this.resize() && this.lastT !== undefined) this.draw(this.lastT, this.last); }).observe(canvas); // a resized canvas is a blank one
    const mine = [`battle_${battle.place}`, `battle_front_${this.place.front}`], ready = () => mine.every((n) => art.pic(n));
    if (!ready()) { const off = art.onArt(() => { this.back = null; if (ready() || !this.canvas.isConnected) off(); }); }
  }

  /** What one of ours looks like and carries. */
  soldier(id, { state, members }) {
    const c = members?.find((m) => m.id === id) || state?.citizens?.[id];
    if (!c) return { look: lookOf({ portraitSeed: id * 7919 + 3, age: 24 + (id * 13) % 26, gender: id % 2 ? 'f' : 'm' }), role: 'militia', gun: 'service_rifle' };
    const carried = this.battle.opts?.loan?.[id]?.weapon ?? c.gear?.weapon;
    const item = carried ? state?.military?.gear?.[carried]?.item : null;
    return { look: lookOf(c), role: 'militia', gun: carried ? (GUNS[item] ? item : 'service_rifle') : 'club', hurt: (this.battle.health?.[id] ?? c.health) < 45 };
  }

  resize() {
    const r = this.canvas.getBoundingClientRect(), w = max(120, r.width || 390), h = max(90, r.height || 220);
    // Sharp, but never more pixels than a phone can fill sixty times a second.
    const px = min(3, window.devicePixelRatio || 1, Math.sqrt(2.6e6 / (w * h)));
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

  /** Give it a timeline; from here `draw(t)` shows second `t` of the fight. */
  setScript(script) {
    this.script = script;
    this.out = new Map();
    this.shots = [];
    this.booms = [];
    this.marks = [];
    this.at.clear();
    for (const b of script.beats) {
      if (b.kind === 'down') { this.out.set(`u${b.id}`, { t: b.t, kind: 'down', dead: b.dead }); this.marks.push({ t: b.t + 0.1, key: `u${b.id}`, text: 'Down!', tone: '#ff8a62', big: true }); }
      if (b.kind === 'foe') { this.out.set(`f${b.i}`, { t: b.t, kind: b.fled ? 'fled' : 'down' }); if (b.fled) this.marks.push({ t: b.t, key: `f${b.i}`, text: 'Running!', tone: '#ffe2a0' }); }
      if (b.kind === 'shot') this.shots.push(b);
      if (b.kind === 'grenade') this.booms.push(b);
      if (b.kind === 'hurt') this.marks.push({ t: b.t, key: `u${b.id}`, text: 'Hit!', tone: '#ffb08a', hurt: true });
      if (b.kind === 'saved') { const was = this.out.get(`u${b.id}`); if (was) was.until = b.t; const m = this.marks.find((x) => x.key === `u${b.id}` && x.text === 'Down!'); if (m) m.life = max(0.5, b.t - m.t); }
      if (b.kind === 'saved') this.marks.push({ t: b.t, key: `u${b.id}`, text: 'Patched up', tone: '#9df0cf', big: true });
    }
    const last = [...this.out].filter(([k]) => k[0] === 'f').map(([, g]) => g.t);
    this.won = last.length >= script.foes ? max(...last) : Infinity;
    this.measure();
  }

  // ---------------------------------------------------------------- layout --

  /** How tall a person at the front is. Everything else is worked out from this. */
  measure() {
    const n = this.battle.memberIds.length + this.foeCount();
    this.S = min(this.h * 0.29, this.w * 0.235) * (n > 16 ? 0.84 : n > 11 ? 0.92 : 1);
    // A tall picture has more ground in it, so they spread out up the page.
    this.top = mix(0.7, 0.62, clamp((this.h / this.w - 0.55) / 0.35));
  }

  /** Smaller further back. */
  sizeAt(y) {
    return this.S * mix(0.76, 1, clamp((y / this.h - this.top) / (FOOT - this.top)));
  }

  laneY(lane) {
    return this.h * mix(this.top, FOOT, lane);
  }

  ourSpot(i, id) {
    const front = this.plan?.front?.includes(id);
    const peers = this.battle.memberIds.filter((m) => !!this.plan?.front?.includes(m) === !!front);
    const k = peers.indexOf(id), n = max(1, peers.length);
    const lane = n === 1 ? 0.55 : k / (n - 1);
    return {
      x: this.w * (front ? 0.35 + [0.03, -0.05, 0.05, -0.02][k % 4] : 0.125 + [0.045, -0.035, 0.05, -0.02][k % 4]) + (hash(id) - 0.5) * this.w * 0.02,
      y: this.laneY(clamp(lane * 0.92 + 0.04 + (front ? 0.04 : -0.04))),
    };
  }

  foeSpot(i, n) {
    if (this.beast(i) === 'broodmother') return { x: this.w * 0.76, y: this.laneY(0.45) };
    const rows = min(4, Math.ceil(Math.sqrt(n))), row = i % rows, col = floor(i / rows), cols = Math.ceil(n / rows);
    const lane = rows === 1 ? 0.5 : row / (rows - 1);
    const b = this.beast(i), half = (b ? this.girth(b, this.S) * beasts.CREATURES[b].w : this.S * 0.68) / 2;
    const span = clamp(1 - half / this.w - 0.7225, 0.1, 0.27); // nobody half out of the picture; 0.7225 is the furthest right a row starts
    return {
      x: this.w * (0.655 + (cols > 1 ? col / (cols - 1) : 0.35) * span + [-0.03, 0.045, -0.01, 0.05][row] + (hash(i + 40) - 0.5) * 0.035),
      y: this.laneY(clamp(lane * 0.94 + 0.03 + (hash(i + 90) - 0.5) * 0.08)),
    };
  }

  /** Where a unit stands at a moment, including how the tactic moves them. */
  where(key, t) {
    // Nobody who has gone down is carried along with the rest.
    const L = this.script?.length || 1, fell = this.out?.get(key), down = fell?.kind === 'down' && t > fell.t;
    const p = clamp((down ? fell.t : t) / L), id = Number(key.slice(1));
    if (key[0] === 'u') {
      const s = this.ourSpot(this.battle.memberIds.indexOf(id), id);
      const push = { rush: 0.17, crossfire: 0.03, focus: 0.03, distance: -0.06, hold: 0 }[this.plan?.tactic] ?? 0;
      s.x = max(this.S * 0.3, s.x + this.w * push * ease(p * 3));
      if (this.plan?.tactic === 'crossfire') s.y = clamp(s.y + (s.y / this.h > 0.8 ? 1 : -1) * this.h * 0.03 * ease(p * 3), this.h * (this.top - 0.02), this.h * (FOOT + 0.02));
      if (this.script && this.beaten(t) && !(down && !(t > fell.until))) s.x -= this.w * 0.5 * Math.pow((t - L + 1.3) / 1.3, 1.5); // it is lost: get out
      return s;
    }
    const s = this.foeSpot(id, this.foeCount());
    if (this.battle.enemy.def?.anchored || this.beast(id) === 'broodmother') return s;
    const walk = this.battle.enemy.human ? 0.07 : 0.24; // things close in; people find cover
    s.x = max(s.x - this.w * walk * ease(p * 1.6) * (0.7 + hash(id) * 0.6), min(s.x, this.w * ((this.beast(id) === 'alpha' ? 0.6 : 0.5) + hash(id + 60) * 0.07)));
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
    const k = threatKind(this.battle.enemy.id, i);
    return beasts.CREATURES[k] ? k : null;
  }

  // --------------------------------------------------------------- drawing --

  /** @param {number} t seconds into the fight  @param {number} now ms */
  draw(t, now) {
    const { ctx, w, h } = this;
    this.pace(now);
    ctx.setTransform(this.px, 0, 0, this.px, 0, 0);
    ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'medium';
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
    ctx.save();
    if (!this.still) this.camera(t);
    this.drawPlace(now);
    this.drawGround(t);
    this.drawUnits(t, now);
    if (this.script) this.drawFire(t, now);
    this.drawMotes(now);
    ctx.restore();
    this.drawVignette();
    if (this.script) { this.drawFlash(t); this.drawWords(t); }
    this.afterwards(t, now);
  }

  /** The screen stops asking at the last beat; carry on until it is taken away. */
  afterwards(t, now) {
    if (!this.script || this.still || this.tail || t < this.script.length || typeof requestAnimationFrame !== 'function') return;
    this.tail = true;
    const on = (n) => { if (!this.canvas.isConnected || n - now > 1500) return; this.draw(t + (n - now) / 1000, n); requestAnimationFrame(on); };
    requestAnimationFrame(on);
  }

  /** Paint fewer figures a frame on a phone that is falling behind. */
  pace(now) {
    const gap = now - (this.last ?? now); this.last = now;
    if (gap <= 0 || gap > 200) return;
    this.gap = mix(this.gap ?? 16, gap, 0.08);
    this.quota = this.gap > 19 ? max(4, this.quota * 0.96) : min(24, this.quota + 0.1);
  }

  camera(t) {
    const { ctx, w, h } = this;
    const z = this.script ? 1 + 0.07 * (1 - ease(t / 1.8)) + 0.025 * smooth(t / this.script.length) : 1;
    let k = 0;
    for (const b of this.booms || []) { const age = t - b.t; if (age > 0 && age < 0.6) k += Math.pow(1 - age / 0.6, 2) * this.S * 0.1; }
    ctx.translate(w / 2 + sin(t * 71) * k, h * 0.8 + cos(t * 83) * k * 0.7); ctx.scale(z, z); ctx.translate(-w / 2, -h * 0.8);
  }

  /** The picture, cut to this canvas with a little to spare for the shaking. */
  drawPlace(now) {
    const { ctx, w, h, px } = this, m = w * 0.03;
    if (!this.back) {
      const c = this.back = document.createElement('canvas'); c.width = round((w + m * 2) * px); c.height = round((h + m * 2) * px);
      const g = c.getContext('2d'), pic = art.pic(`battle_${this.battle.place}`) || (PLACES[this.battle.place] ? null : art.pic('battle_near')); g.scale(px, px);
      const W = w + m * 2, H = h + m * 2;
      if (pic) {
        const k = max(W / pic.width, H / pic.height), x = (W - pic.width * k) / 2, y = (H - pic.height * k) * 0.78;
        g.imageSmoothingQuality = 'high'; g.drawImage(pic, x, y, pic.width * k, pic.height * k);
        this.onPic = (u, v) => [x - m + u * pic.width * k, y - m + v * pic.height * k, k * pic.height];
      } else {
        const s = g.createLinearGradient(0, 0, 0, H * 0.62); s.addColorStop(0, this.place.sky[0]); s.addColorStop(1, this.place.sky[1]);
        g.fillStyle = s; g.fillRect(0, 0, W, H); g.fillStyle = this.place.floor; g.fillRect(0, H * 0.6, W, H * 0.4); this.onPic = null;
      }
    }
    ctx.drawImage(this.back, -m, -m, w + m * 2, h + m * 2);
    if (this.place.beacons && this.onPic) {
      ctx.globalCompositeOperation = 'lighter';
      this.place.beacons.forEach(([u, v], i) => {
        const [x, y, H] = this.onPic(u, v), k = this.still ? 0.5 : 0.5 + 0.5 * sin(now / 270 + i * 0.9), a = now / 330 + i * 1.3;
        stampAt(ctx, glow('#ff4a2a'), x, y, H * 0.34, 0.22 + 0.5 * k);
        if (!this.still) for (const q of [0, PI]) stampAt(ctx, glow('#ff5a34'), x + cos(a + q) * H * 0.22, y + H * 0.02, H * 0.3 * (0.3 + 0.7 * abs(cos(a + q))), 0.34 * max(0, sin(a + q)), H * 0.07);
      });
      ctx.globalCompositeOperation = 'source-over';
    }
    if (this.battle.place === 'scar' && this.onPic) { const [x, y, H] = this.onPic(0.5, 0.63); ctx.globalCompositeOperation = 'lighter'; stampAt(ctx, glow('#8fe03a'), x, y, H * 0.6, this.still ? 0.18 : 0.18 + 0.08 * sin(now / 700), H * 0.22); ctx.globalCompositeOperation = 'source-over'; }
  }

  /** What the fight leaves on the floor: scorch marks, spent cases, dropped guns. */
  drawGround(t) {
    if (!this.script) return;
    const { ctx, S } = this;
    for (const b of this.booms) if (t > b.t) { const [x, y] = this.blast(b); stampAt(ctx, shade(), x, y, S * 0.95, 0.6 * clamp((t - b.t) * 6), S * 0.17); stampAt(ctx, shade(), x, y, S * 0.5, 0.65 * clamp((t - b.t) * 6), S * 0.09); }
    ctx.fillStyle = '#d9a848';
    for (const s of this.shots) {
      const age = t - s.t; if (age < 0.62) { if (age < 0) break; continue; } if (age > 7 || !this.gunOf(s.from) || this.gunOf(s.from) === 'club') continue;
      const c = this.shell(s, 0.62); ctx.globalAlpha = min(0.8, (7 - age) * 0.5); ctx.save(); ctx.translate(c.x, c.y); ctx.rotate(hash(s.t) * 3); ctx.fillRect(-S * 0.02, -S * 0.009, S * 0.04, S * 0.018); ctx.restore();
    }
    ctx.globalAlpha = 1;
    // a gun leaves the hand that held it, turns over once and lies there
    for (const [key, g] of this.out) {
      const gun = this.gunOf(key), age = t - g.t; if (!gun || age < 0.05 || (key[0] === 'f' && age > GONE) || (g.until && t > g.until)) continue;
      const p = this.where(key, g.t), s = this.sizeAt(p.y), d = key[0] === 'u' ? 1 : -1, k = this.still ? 1 : clamp(age / 0.5);
      ctx.save(); ctx.globalAlpha = key[0] === 'f' ? clamp((GONE - age) * 1.6) : 1;
      ctx.translate(p.x + d * s * (0.25 + 0.3 * k), p.y - s * (0.6 * (1 - k * k) + 0.45 * sin(k * PI) * 0.6) + s * 0.02); ctx.rotate(d * (k * TAU + 0.12)); ctx.scale(d * s / 100, s / 100); GUNS[gun](ctx); ctx.restore();
    }
    ctx.globalAlpha = 1;
  }

  // ---------------------------------------------------------------- people --

  gunOf(key) {
    const i = Number(key.slice(1));
    if (key[0] === 'u') return this.crew.get(i)?.gun || 'service_rifle';
    if (this.beast(i)) return null;
    if (styleOf(this.battle.enemy.id) === 'garrison') return i % 3 ? 'garrison_rifle' : 'service_rifle';
    const list = this.battle.enemy.id === 'squatters' ? ['club'] : ARMS[threatKind(this.battle.enemy.id, i)] || ['pipe_gun'];
    return list[floor(hash(i + 7) * list.length)];
  }

  drawUnits(t, now) {
    const units = [];
    for (const id of this.battle.memberIds) units.push({ key: `u${id}`, id });
    for (let i = 0; i < this.foeCount(); i++) units.push({ key: `f${i}`, i });
    for (const u of units) {
      Object.assign(u, this.where(u.key, t));
      if (!this.script && u.key[0] === 'u') this.stroll(u, now);
      u.size = this.sizeAt(u.y);
    }
    units.sort((a, b) => a.y - b.y);
        // whoever was painted longest ago goes first when there is not time for all
    const stale = units.map((u) => this.cels.get(u.key)?.turn ?? 0).sort((a, b) => a - b);
    this.due = stale[min(stale.length - 1, max(0, floor(this.quota) - 1))] ?? 0;
    for (const u of units) {
      if (u.key[0] === 'u') this.drawOurs(u, t, now);
      else this.drawFoe(u, t, now);
    }
  }

  /** On the plan, somebody moved between front and back walks there. */
  stroll(u, now) {
    const a = this.at.get(u.key), dt = a ? min(0.05, (now - a.now) / 1000) : 0;
    if (!a || this.still) { this.at.set(u.key, { x: u.x, y: u.y, now }); return; }
    const dx = u.x - a.x, dy = u.y - a.y, d = Math.hypot(dx, dy), go = min(d, this.w * 0.34 * dt);
    if (d > 0.6) { a.x += (dx / d) * go; a.y += (dy / d) * go; u.going = dx < 0 ? -1 : 1; } else { a.x = u.x; a.y = u.y; }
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
    const base = { look: me.look, role: me.role, gun: me.gun, t: T, seed: u.id, size: u.size };
    const hurtAt = this.marks?.find((m) => m.hurt && m.key === u.key)?.t ?? Infinity;
    const extra = me.hurt || t > hurtAt || (gone?.until && t > gone.until) ? { bandage: true } : undefined;
    if (gone && t >= gone.t && !(t >= gone.until + (this.still ? 0 : RISE))) {
      const up = t >= gone.until, k = up ? 1 - (t - gone.until) / RISE : (t - gone.t) / FALL;
      const x = this.fallen(u, { ...base, extra }, k, -1, 1, up ? 0 : t - gone.t);
      if (!up && !gone.dead) this.stars({ ...u, x }, t - gone.t, now, gone);
      return;
    }
    let act = 'ready', k, kick = 0, flip = false;
    if (this.script) {
      const s = this.lastShot(u.key, t), going = this.moving(u.key, t), nade = this.booms.find((b) => b.from === u.id && t > b.t - FUSE - 0.42 && t < b.t - FUSE + 0.2);
      kick = s ? Math.pow(1 - (t - s.t) / KICK, 1.4) : 0;
      if (this.beaten(t)) { act = 'walk'; flip = true; base.t = T * 1.7; }
      else if (t > this.won + 0.35 && !this.still) act = 'hooray';
      else if (nade) { act = 'lob'; k = (t - (nade.t - FUSE - 0.42)) / 0.62; }
      else if (going > 0 && !kick) act = 'charge';
      else if (going < 0 && !kick) { act = 'walk'; base.t = -T; }
      else act = ['hold', 'focus'].includes(this.plan?.tactic) && this.plan?.front?.includes(u.id) && u.id % 2 ? 'kneel' : 'fight';
    } else if (u.going) { act = 'walk'; flip = u.going < 0; }
    this.footing(u, u.size * 0.2);
    if (this.script && act !== 'fight' && act !== 'kneel') this.dust(u, t);
    const cel = this.cel(u, { act, live: !this.still, step: act === 'lob' ? round(k * 14) : -Math.ceil(kick * 4) }, (g) => drawFigure(g, { ...base, extra, action: act, k, kick, flip, shadow: false }), this.struck(u.key, t));
    this.stamp(cel, u.x - (kick || 0) * u.size * 0.03, u.y);
  }

  drawFoe(u, t, now) {
    const id = this.battle.enemy.id, beast = this.beast(u.i), gone = this.out?.get(u.key), seed = u.i + 1, T = this.clock(t, now, seed);
    const struck = this.struck(u.key, t), big = beast ? this.girth(beast, u.size) : u.size;
    const age = gone && t >= gone.t ? t - gone.t : -1;
    if (beast) {
      if (age > GONE) return;
      const s = age < 0 && this.lastShot(u.key, t, 0.45), leap = s && !this.still ? smooth(min(1, (t - s.t + 0.12) / 0.2)) * (1 - smooth((t - s.t - 0.22) / 0.23)) : 0;
      const act = age >= 0 ? 'down' : s ? 'attack' : this.moving(u.key, t) ? 'walk' : 'idle', k = age >= 0 ? (this.still ? 1 : clamp(age / FALL)) : s ? clamp((t - s.t) / 0.45 * 0.55 + 0.42) : undefined;
      if (s) { const at = this.where(s.to, t), far = u.x - at.x - big * 0.42; if (beast !== 'broodmother') { u.x -= max(0, min(far, this.w * (beast === 'alpha' ? 0.06 : 0.2))) * leap; u.y = mix(u.y, at.y + 1, leap * 0.6); } }
      const b = this.knocked(u, t); if (age >= 0) u.x += big * 0.12 * ease(age / FALL);
      const wide = beasts.CREATURES[beast].w || 1;
      this.footing(u, big * 0.26 * wide, clamp((GONE - age) * 1.6));
      if (act === 'walk') this.dust(u, t);
      const cel = this.cel(u, { act, live: !this.still && !(age > FALL + 0.1), step: k === undefined ? 0 : round(k * 14), w: max(1.5, wide * 1.75) * big, h: max(1.5, (beasts.CREATURES[beast].h || 1) * 1.4) * big, mid: 0.5, kind: beast }, (g) => beasts.drawCreature(g, beast, { size: big, t: T, seed, action: act, k, flip: true, hurt: 0, shadow: false }), struck);
      this.stamp(cel, u.x + struck * big * 0.05, u.y - b, clamp((GONE - age) * 1.6));
      if (age > GONE - 0.7) this.poof(u, age - GONE + 0.7, big);
      return;
    }
    const kind = threatKind(id, u.i), ours = styleOf(id) === 'garrison';
    const base = { look: lookOf({ portraitSeed: (u.i + 1) * 7919 + (this.battle.battleId?.length || 0) * 31, age: 22 + floor(hash(u.i + 3) * 30), gender: hash(u.i + 11) < 0.4 ? 'f' : 'm' }), role: kind, outfit: ours ? GARRISON : undefined, gun: this.gunOf(u.key), t: T, seed, size: u.size };
    if (age >= 0 && gone.kind !== 'fled') {
      if (age > GONE) return;
      this.fallen(u, base, age / FALL, 1, clamp((GONE - age) * 1.6), age);
      if (age > GONE - 0.7) this.poof(u, age - GONE + 0.7, u.size);
      return;
    }
    if (age >= 0) { u.x += this.w * (age * 0.1 + age * age * 0.16); if (u.x > this.w + u.size) return; }
    const s = this.lastShot(u.key, t), kick = s && age < 0 ? Math.pow(1 - (t - s.t) / KICK, 1.4) : 0, going = age >= 0 || (this.moving(u.key, t) && !kick);
    const act = !this.script ? 'ready' : age >= 0 ? 'walk' : going ? 'charge' : u.i % 3 === 1 ? 'kneel' : 'fight', b = this.knocked(u, t);
    if (age >= 0) base.t = T * 1.8;
    this.footing(u, u.size * 0.2);
    if (going) this.dust(u, t, age >= 0 ? 0.16 : 0.3);
    const cel = this.cel(u, { act, live: !this.still, step: Math.ceil(kick * 4) }, (g) => drawFigure(g, { ...base, action: act, kick, flip: age < 0, shadow: false }), struck);
    this.stamp(cel, u.x + ((kick || 0) * 0.03 + struck * 0.05) * u.size, u.y - b);
  }

  /** The biggest of them have to leave some of the canvas for everybody else. */
  girth(kind, size) {
    return min(size, (this.w * 0.5) / (beasts.CREATURES[kind].w || 1));
  }

  /** Thrown up by a grenade that landed too close: how high, just now. */
  knocked(u, t) {
    let up = 0;
    if (!this.still) for (const b of this.booms || []) {
      const age = t - b.t; if (age <= 0 || age > 0.45) continue;
      const [x] = this.blast(b), near = 1 - abs(u.x - x) / (this.S * 1.5); if (near > 0) up = max(up, sin((age / 0.45) * PI) * near * this.S * 0.3);
    }
    return up;
  }

  /**
   * A figure's own small canvas. It is painted when it is new, when what the
   * figure is doing changes, or how far through it is (`step`), and otherwise
   * in turn.
   */
  cel(u, { act, live, step = 0, w, h, mid = 0.45, kind }, paint, hit = 0) {
    const S = u.size, W = Math.ceil(w || S * 1.7), H = Math.ceil(h || S * 1.6), px = min(this.px, 2.4);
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

  /** One figure, standing on (x, y). */
  stamp(c, x, y, alpha = 1) {
    if (alpha <= 0.01) return;
    this.ctx.globalAlpha = min(1, alpha); this.ctx.drawImage(c.c, x - c.ox, y - c.oy, c.W, c.H); this.ctx.globalAlpha = 1;
  }

  /** The soft dark patch they stand on, pulled away from the light. */
  footing(u, r, a = 1) {
    stampAt(this.ctx, shade(), u.x + r * 0.25, u.y + r * 0.04, r * 1.7, a, r * 0.42);
  }

  /** Going over, lying there, or (k coming back down) getting up. `d` is which way they fall. */
  fallen(u, base, k, d, alpha, age) {
    const { ctx } = this, S = u.size, q = this.still ? 1 : clamp(k), turn = smooth(q * 1.05), hop = this.still ? 0 : sin(min(1, q) * PI) * 0.2 + (age > FALL ? max(0, sin((age - FALL) / 0.16 * PI)) * (age < FALL + 0.16) * 0.04 : 0);
    const cel = this.cel(u, { act: 'topple', live: false, step: round(q * 14) }, (g) => drawFigure(g, { ...base, action: 'topple', k: q, flip: d > 0, shadow: false }), 0);
    const mid = S * 0.42, x = clamp(u.x + d * S * 0.42 * ease(q), S * mix(0.2, 0.8, q), this.w - S * mix(0.2, 0.6, q)), up = mix(mid, S * 0.12, turn) + hop * S;
    this.footing({ x: x + d * S * 0.02 * turn, y: u.y }, S * mix(0.2, 0.36, turn), alpha);
    ctx.save(); ctx.globalAlpha = alpha; ctx.translate(x, u.y - up); ctx.rotate((d * turn * PI) / 2 * (1 + 0.05 * sin(q * PI))); ctx.translate(0, mid);
    ctx.drawImage(cel.c, -cel.ox, -cel.oy, cel.W, cel.H); ctx.restore(); ctx.globalAlpha = 1;
    if (!this.still && age > FALL * 0.75) this.burst(x, u.y, age - FALL * 0.75, u.i ?? u.id, S * 0.5, this.place.dust, 5, 0.55);
    return x;
  }

  /** Round and round over somebody who is only stunned, until a medkit gets there. */
  stars(u, age, now, gone) {
    if (age < FALL) return;
    const { ctx } = this, S = u.size, x = u.x - S * 0.36, y = u.y - S * 0.34, T = this.still ? 0 : now / 420;
    if (gone.until) { // somebody is seeing to them
      const k = clamp((age - FALL) / max(0.1, gone.until - gone.t - FALL)), r = S * 0.17, cx = u.x, cy = u.y - S * 0.62;
      ctx.fillStyle = 'rgba(43,26,36,.85)'; ctx.beginPath(); ctx.arc(cx, cy, r * 1.25, 0, TAU); ctx.fill();
      ctx.strokeStyle = '#7fe0b8'; ctx.lineWidth = r * 0.28; ctx.lineCap = 'round'; ctx.beginPath(); ctx.arc(cx, cy, r * 1.05, -PI / 2, -PI / 2 + TAU * k); ctx.stroke();
      ctx.fillStyle = '#fff6e2'; ctx.beginPath(); ctx.roundRect(cx - r * 0.55, cy - r * 0.2, r * 1.1, r * 0.4, r * 0.1); ctx.roundRect(cx - r * 0.2, cy - r * 0.55, r * 0.4, r * 1.1, r * 0.1); ctx.fill();
      return;
    }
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
    const p = this.where(key, t), s = this.sizeAt(p.y), d = key[0] === 'u' ? 1 : -1, i = Number(key.slice(1));
    const low = key[0] === 'u' ? ['hold', 'focus'].includes(this.plan?.tactic) && this.plan?.front?.includes(i) && i % 2 : i % 3 === 1;
    return [p.x + d * s * 0.56, p.y - s * (low ? 0.5 : 0.635), s, d];
  }

  /** The middle of whoever is being aimed at. */
  body(key, t) {
    const p = this.where(key, t), s = this.sizeAt(p.y), b = key[0] === 'f' && this.beast(Number(key.slice(1)));
    return [p.x, p.y - s * 0.5 * (b ? min(1.4, beasts.CREATURES[b].h || 1) : 1), s, p.y];
  }

  /** Where a spent case is, `age` after the shot: up, over, and one bounce. */
  shell(s, age) {
    const [mx, my, S, d] = this.muzzle(s.from, s.t), floorY = this.where(s.from, s.t).y + S * 0.02, x0 = mx - d * S * 0.3, v = 0.5 + hash(s.t * 31) * 0.5;
    const T1 = 0.4, a = min(age, 0.62), x = x0 - d * S * v * a * 0.9, y = a < T1 ? my + (floorY - my) * (a / T1) ** 2 - S * 0.5 * sin((a / T1) * PI) * 0.6 : floorY - S * 0.07 * max(0, sin(((a - T1) / 0.22) * PI));
    return { x, y };
  }

  blast(b) {
    return [this.w * (0.55 + b.x * 0.35), this.h * 0.845];
  }

  drawFire(t, now) {
    const { ctx } = this;
    for (const s of this.shots) {
      const age = t - s.t;
      if (age < 0) break;
      if (age > 0.7) continue;
      const gun = this.gunOf(s.from);
      if (!gun) { this.drawClaws(s, age, t); continue; }
      this.drawShot(s, age, t, gun);
    }
    for (const b of this.booms) this.drawBoom(b, t, now);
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

  drawBoom(b, t, now) {
    const { ctx, S, still } = this, [x, y] = this.blast(b), fly = b.t - t;
    if (fly > 0 && fly < FUSE) {
      const from = this.where(`u${b.from}`, b.t - FUSE), s = this.sizeAt(from.y), k = 1 - fly / FUSE, X = mix(from.x + s * 0.2, x, k), Y = mix(from.y - s * 0.95, y - S * 0.05, k * k) - sin(k * PI) * S * 0.75;
      stampAt(ctx, shade(), X, mix(from.y, y, k), S * 0.12, 0.7, S * 0.03);
      ctx.save(); ctx.translate(X, Y); ctx.rotate(k * 13); const r = S * 0.065;
      ctx.fillStyle = INK; ctx.beginPath(); ctx.ellipse(0, 0, r * 1.05, r * 1.3, 0, 0, TAU); ctx.roundRect(-r * 0.5, -r * 1.85, r, r * 0.9, r * 0.2); ctx.fill(); ctx.fillStyle = '#6f8a4a'; ctx.beginPath(); ctx.ellipse(0, 0, r * 0.78, r * 1.02, 0, 0, TAU); ctx.fill(); ctx.fillStyle = '#a9c47a'; ctx.beginPath(); ctx.ellipse(-r * 0.25, -r * 0.35, r * 0.25, r * 0.38, 0, 0, TAU); ctx.fill(); ctx.restore();
      return;
    }
    const age = t - b.t, R = S * 1.15;
    if (age < 0 || age > 1.7) return;
    if (still) { for (const [hex, k] of [['#ee6a2c', 0.7], ['#ffb03e', 0.5], ['#fff0b8', 0.28]]) stampAt(ctx, puff(hex, 0, '#fff8d8', '#a02a1a'), x, y - R * (0.1 + k * 0.4), R * k, (1 - age / 0.9) * 2); return; }
    // a ring runs out along the ground
    if (age < 0.4) { const k = ease(age / 0.4); ctx.strokeStyle = '#fff0cc'; ctx.globalAlpha = 0.7 * (1 - age / 0.4); ctx.lineWidth = S * 0.09 * (1 - k) + 1; ctx.beginPath(); ctx.ellipse(x, y, R * 1.7 * k, R * 0.36 * k, 0, 0, TAU); ctx.stroke(); ctx.globalAlpha = 1; }
    // smoke, boiling up behind the fire; each lump swells, then shrinks away to nothing
    for (let i = 0; i < 13; i++) {
      const born = 0.04 + hash(i + b.t) * 0.16, k = (age - born) / (0.8 + hash(i * 3) * 0.65); if (k < 0 || k > 1) continue;
      const a = -PI / 2 + (hash(i * 7 + b.t) - 0.5) * 3.3, d = ease(k * 2.2) * R * (0.12 + hash(i * 5) * 0.62), r = R * (0.17 + hash(i * 9) * 0.21) * (k < 0.35 ? 0.4 + 0.6 * ease(k / 0.35) : 1 - Math.pow((k - 0.35) / 0.65, 2.2));
      stampAt(ctx, puff(['#8f7b74', '#ab988c', '#786460'][i % 3], (i * 7) % 3), x + cos(a) * d * 1.2, y - r * 0.7 + sin(a) * d * 0.55 - ease(k) * R * (0.3 + hash(i * 4) * 0.55), r, 0.96, undefined, k * (i % 2 ? 0.9 : -0.9));
    }
    // fire: big round lumps, orange outside and white within
    if (age < 0.5) for (const [n, hex, reach, size, life] of [[9, '#ee6a2c', 0.6, 0.4, 0.42], [7, '#ffb03e', 0.42, 0.36, 0.34], [4, '#fff0b8', 0.2, 0.3, 0.24]]) for (let i = 0; i < n; i++) {
      const k = age / (life * (0.75 + hash(i * 7 + n) * 0.25)); if (k > 1) continue;
      const a = -PI / 2 + (i / max(1, n - 1) - 0.5) * 3.3, d = ease(k * 1.7) * R * reach * (0.7 + hash(i * 11) * 0.5), r = R * size * (k < 0.4 ? 0.5 + ease(k / 0.4) * 0.5 : 1 - smooth((k - 0.4) / 0.6) * 0.8);
      stampAt(ctx, puff(hex, i % 3, '#fff8d8', '#a02a1a'), x + cos(a) * d, y - R * 0.2 + sin(a) * d * 0.8 - k * R * 0.16, r, 1, undefined, i);
    }
    ctx.globalCompositeOperation = 'lighter';
    if (age < 0.3) { const f = 1 - age / 0.3; stampAt(ctx, glow('#ffb45a'), x, y - R * 0.3, R * 2.6, 0.7 * f); stampAt(ctx, glow('#ffe9b0'), x, y - R * 0.25, R * 0.9, f * f); }
    stampAt(ctx, glow('#ff8a3a'), x, y, R * 1.6, 0.55 * max(0, 1 - age / 0.7), R * 0.4);
    for (let i = 0; i < 9; i++) { const k = age / (0.6 + hash(i) * 0.5); if (k > 1) continue; const a = -PI * (0.1 + 0.8 * hash(i * 13 + b.t)), v = R * (1.2 + hash(i * 3) * 0.9); stampAt(ctx, glow('#ffb24a'), x + cos(a) * v * ease(k) * 0.9, y - R * 0.2 + sin(a) * v * ease(k) * 0.9 + k * k * R * 0.7, S * 0.07 * (1 - k * 0.6), 1 - k); }
    ctx.globalCompositeOperation = 'source-over';
    // lumps of whatever it landed on
    for (let i = 0; i < 9; i++) {
      const T = age / (0.5 + hash(i * 2 + 1) * 0.35); if (T > 1.5 || T < 0.3) continue; const k = min(1, T), a = -PI * (0.14 + 0.72 * hash(i * 9 + b.t)), v = R * (0.9 + hash(i * 4) * 0.8), r = S * (0.02 + hash(i) * 0.035);
      ctx.save(); ctx.globalAlpha = clamp((1.5 - T) * 2.5); ctx.translate(x + cos(a) * v * k, y + sin(a) * v * k * 1.5 + k * k * v * 1.45 * abs(sin(a))); ctx.rotate(k * 9 * (i % 2 ? 1 : -1)); ctx.fillStyle = INK; ctx.beginPath(); ctx.roundRect(-r * 1.4, -r * 1.2, r * 2.8, r * 2.4, r * 0.6); ctx.fill(); ctx.fillStyle = i % 3 ? this.place.dust : '#8a7a74'; ctx.beginPath(); ctx.roundRect(-r, -r * 0.85, r * 1.9, r * 1.5, r * 0.4); ctx.fill(); ctx.restore();
    }
    ctx.globalAlpha = 1;
  }

  /** The whole picture goes white for an instant. */
  drawFlash(t) {
    if (this.still) return;
    for (const b of this.booms) { const age = t - b.t; if (age >= 0 && age < 0.16) { this.ctx.globalAlpha = 0.5 * (1 - age / 0.16); this.ctx.fillStyle = '#fff0cc'; this.ctx.fillRect(0, 0, this.w, this.h); this.ctx.globalAlpha = 1; } }
  }

  /** One word over somebody's head, that jumps up and drifts off. */
  drawWords(t) {
    const { ctx } = this;
    for (const m of this.marks) {
      const age = t - m.t, life = m.life ?? (m.big ? 1.5 : 1.1);
      if (age < 0 || age > life) continue;
      const p = this.where(m.key, m.t), s = this.sizeAt(p.y), k = age / life, pop = this.still ? 1 : age < 0.12 ? 0.5 + (age / 0.12) * 0.7 : 1.2 - 0.2 * ease((age - 0.12) / 0.14);
      const size = max(13, min(26, this.S * (m.big ? 0.24 : 0.2)));
      ctx.save(); ctx.font = `800 ${size}px ${this.font}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      const half = ctx.measureText(m.text).width / 2 + 6;
      ctx.translate(clamp(p.x + (m.key[0] === 'u' && m.big ? -s * 0.2 : 0), half, this.w - half), max(size, p.y - s * (1.18 + (this.still ? 0 : 0.34 * ease(k))))); ctx.scale(pop, pop); ctx.rotate(this.still ? 0 : -0.05 * (1 - k)); ctx.globalAlpha = min(1, (1 - k) * 3.2);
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

export default BattleScene;
