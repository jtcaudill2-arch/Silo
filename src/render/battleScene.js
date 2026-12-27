/**
 * battleScene.js — draws one fight on a canvas, from the timeline.
 *
 * Handed a script from sim/battle.js and a time, it draws that moment. Nothing
 * here decides anything: who falls and when is in the script, and this file
 * only knows how to show it. Drawn in the game's own pixels at a whole-number
 * scale, with the sprites the silo is drawn from.
 */

import * as sprites from './sprites.js';
import { styleOf } from '../data/tactics.js';

const INK = '#121416';
const GROUND = 0.62; // where the floor starts, as a share of the height

const THREAT = {
  scrappers: ['raider'],
  dust_runners: ['trader', 'raider'],
  slag_crews: ['ash_company'],
  warband: ['ash_company', 'ash_company', 'scrapjaw'],
  shamblers: ['shambler', 'husk'],
  rippers: ['ravager'],
  bloats: ['bloater'],
  hulks: ['alpha'],
  broodmother: ['broodmother', 'shambler'],
  squatters: ['trader', 'raider'],
  husks: ['husk'],
  garrison: null, // people: drawn with the citizen frames
};

/** Atlas names for one of these, by position in the group. */
export function threatFrame(enemyId, i) {
  const list = THREAT[enemyId] ?? ['raider'];
  return `threat_${enemyId === 'broodmother' && i > 0 ? 'shambler' : list[i % list.length]}`;
}

const PLACES = {
  near: ['#c9bda8', '#a99a80', '#4b4335', '#3a3429'],
  mid: ['#b8a88c', '#8e7f63', '#453c2f', '#352e25'],
  deep: ['#8d8468', '#6b6549', '#38352a', '#2a2820'],
  approach: ['#a0785a', '#76533c', '#3f2f26', '#2f241e'],
  scar: ['#6e7a3c', '#4f5a2c', '#2b2f20', '#20231a'],
};

const ease = (x) => 1 - Math.pow(1 - Math.max(0, Math.min(1, x)), 3);
const hash = (n) => {
  const x = Math.sin(n * 127.1 + 11.7) * 43758.5453;
  return x - Math.floor(x);
};

export class BattleScene {
  /**
   * @param {HTMLCanvasElement} canvas
   * @param {object} battle  from Game.nextBattle
   * @param {{reducedMotion?:boolean}} opts
   */
  constructor(canvas, battle, opts = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.battle = battle;
    this.still = !!opts.reducedMotion;
    this.script = null;
    this.plan = opts.plan;
    this.flash = document.createElement('canvas');
    this.resize();
  }

  resize() {
    const r = this.canvas.getBoundingClientRect();
    const dpr = Math.min(3, window.devicePixelRatio || 1);
    this.scale = r.width >= 520 ? 4 : r.width >= 340 ? 3 : 2;
    this.w = Math.max(80, Math.round(r.width / this.scale));
    this.h = Math.max(50, Math.round(r.height / this.scale));
    this.canvas.width = Math.round(this.w * this.scale * dpr);
    this.canvas.height = Math.round(this.h * this.scale * dpr);
    this.px = this.scale * dpr;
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
    for (const b of script.beats) {
      if (b.kind === 'down') this.out.set(`u${b.id}`, { t: b.t, kind: 'down' });
      if (b.kind === 'foe') this.out.set(`f${b.i}`, { t: b.t, kind: b.fled ? 'fled' : 'down' });
      if (b.kind === 'shot') this.shots.push(b);
      if (b.kind === 'grenade') this.booms.push(b);
      if (b.kind === 'hurt') this.marks.push({ t: b.t, key: `u${b.id}`, text: 'hit', tone: '#d9704a' });
      if (b.kind === 'saved') this.out.get(`u${b.id}`).until = b.t;
      if (b.kind === 'saved') this.marks.push({ t: b.t, key: `u${b.id}`, text: 'patched up', tone: '#7fc2ab' });
    }
  }

  // ---------------------------------------------------------------- layout --

  ourSpot(i, id) {
    const front = this.plan?.front?.includes(id);
    const peers = this.battle.memberIds.filter((m) => !!this.plan?.front?.includes(m) === !!front);
    const k = peers.indexOf(id);
    const n = Math.max(1, peers.length);
    const lane = n === 1 ? 0.5 : k / (n - 1);
    const depth = GROUND + 0.05 + lane * (0.9 - GROUND);
    return {
      x: this.w * (front ? 0.36 : 0.15) + (hash(id) - 0.5) * 7 + (lane - 0.5) * 5,
      y: Math.round(this.h * depth),
    };
  }

  foeSpot(i, n) {
    const rows = Math.min(4, Math.ceil(Math.sqrt(n)));
    const row = i % rows;
    const col = Math.floor(i / rows);
    const lane = rows === 1 ? 0.5 : row / (rows - 1);
    const cols = Math.ceil(n / rows);
    return {
      x: this.w * 0.64 + (col / Math.max(1, cols)) * this.w * 0.3 + (hash(i + 40) - 0.5) * 6 + lane * 4,
      y: Math.round(this.h * (GROUND + 0.05 + lane * (0.9 - GROUND))),
    };
  }

  /** Where a unit stands at a moment, including how the tactic moves them. */
  where(key, t) {
    const L = this.script?.length || 1;
    const p = Math.max(0, Math.min(1, t / L));
    const id = Number(key.slice(1));
    if (key[0] === 'u') {
      const s = this.ourSpot(this.battle.memberIds.indexOf(id), id);
      const push = { rush: 0.2, crossfire: 0.03, focus: 0.03, distance: -0.07, hold: 0 }[this.plan?.tactic] ?? 0;
      s.x = Math.max(8, s.x + this.w * push * ease(p * 3));
      if (this.plan?.tactic === 'crossfire') s.y += (s.y / this.h > 0.77 ? 1 : -1) * this.h * 0.03 * ease(p * 3);
      return s;
    }
    const s = this.foeSpot(id, this.foeCount());
    const walk = this.battle.enemy.human ? 0.07 : 0.24; // things close in; people find cover
    s.x -= this.w * walk * ease(p * 1.6) * (0.7 + hash(id) * 0.6);
    return s;
  }

  foeCount() {
    return this.script?.foes ?? Math.min(14, this.battle.enemy.count);
  }

  // --------------------------------------------------------------- drawing --

  /** @param {number} t seconds into the fight  @param {number} now ms */
  draw(t, now) {
    const { ctx } = this;
    ctx.setTransform(this.px, 0, 0, this.px, 0, 0);
    ctx.imageSmoothingEnabled = false;
    ctx.save();
    if (!this.still) {
      for (const b of this.booms || []) {
        const age = t - b.t;
        if (age > 0 && age < 0.35) {
          const k = (0.35 - age) * 9;
          ctx.translate(Math.round((hash(now) - 0.5) * k), Math.round((hash(now + 3) - 0.5) * k));
        }
      }
    }
    this.drawPlace(now);
    this.drawUnits(t, now);
    if (this.script) this.drawFire(t, now);
    ctx.restore();
    this.drawVignette();
  }

  drawPlace(now) {
    const { ctx, w, h } = this;
    const floor = Math.round(h * GROUND);
    const place = this.battle.place;
    if (PLACES[place]) {
      const [sky, haze, ground, dark] = PLACES[place];
      const g = ctx.createLinearGradient(0, 0, 0, floor);
      g.addColorStop(0, haze);
      g.addColorStop(1, sky);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, floor);
      const f = sprites.frame('skyline');
      if (f) {
        ctx.globalAlpha = 0.75;
        for (let x = -((this.battle.battleId.length * 37) % 120); x < w; x += f.w) {
          sprites.draw(ctx, 'skyline', x, floor - f.h + 6, f.w, f.h);
        }
        ctx.globalAlpha = 1;
      }
      ctx.fillStyle = ground;
      ctx.fillRect(0, floor, w, h - floor);
      ctx.fillStyle = dark;
      for (let i = 0; i < 46; i++) {
        const y = floor + 2 + hash(i * 3) * (h - floor);
        ctx.fillRect(Math.round(hash(i) * w), Math.round(y), 2 + Math.round(hash(i * 7) * 7), 1);
      }
      // Blown dust, two speeds.
      ctx.fillStyle = 'rgba(235,222,198,0.35)';
      for (let i = 0; i < (this.still ? 0 : 34); i++) {
        const v = 0.006 + hash(i) * 0.02;
        const x = (hash(i * 5) * w + now * v) % w;
        ctx.fillRect(Math.round(x), Math.round(hash(i * 9) * h), i % 3 ? 1 : 2, 1);
      }
      return;
    }
    // Inside: our airlock, or somebody else's silo.
    const tile = sprites.frame('tile_wall');
    ctx.fillStyle = '#2b3032';
    ctx.fillRect(0, 0, w, h);
    if (tile) {
      for (let x = 0; x < w; x += tile.w) {
        for (let y = floor % tile.h - tile.h; y < floor; y += tile.h) sprites.draw(ctx, 'tile_wall', x, y, tile.w, tile.h);
      }
    }
    const room = place === 'airlock' ? 'cutaway_airlock' : 'cutaway_storage_depot';
    const f = sprites.frame(room);
    if (f) sprites.draw(ctx, room, Math.round(w - f.w * 0.92), floor - f.h + 6, f.w, f.h);
    ctx.fillStyle = 'rgba(16,18,20,0.35)';
    ctx.fillRect(0, 0, w, floor);
    // An alarm lamp turning on the wall.
    const beat = this.still ? 0.4 : 0.25 + 0.3 * Math.max(0, Math.sin(now / 260));
    const red = ctx.createRadialGradient(w * 0.42, 6, 2, w * 0.42, 6, h * 0.8);
    red.addColorStop(0, `rgba(214,84,46,${beat})`);
    red.addColorStop(1, 'rgba(214,84,46,0)');
    ctx.fillStyle = red;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#4a5154';
    ctx.fillRect(0, floor, w, h - floor);
    ctx.fillStyle = '#3a4042';
    for (let y = floor + 6; y < h; y += 11) ctx.fillRect(0, y, w, 1);
    ctx.fillStyle = INK;
    ctx.fillRect(0, floor, w, 1);
    ctx.fillStyle = '#e8a33d';
    for (let x = 0; x < w; x += 10) ctx.fillRect(x, floor + 1, 5, 1);
  }

  drawUnits(t, now) {
    const units = [];
    this.battle.memberIds.forEach((id) => units.push({ key: `u${id}`, id }));
    for (let i = 0; i < this.foeCount(); i++) units.push({ key: `f${i}`, i });
    for (const u of units) Object.assign(u, this.where(u.key, t));
    units.sort((a, b) => a.y - b.y);
    for (const u of units) {
      if (u.key[0] === 'u') this.drawOurs(u, t, now);
      else this.drawFoe(u, t, now);
    }
  }

  lastShot(key, t) {
    // Within a sixth of a second: long enough to see, short enough to repeat.
    for (const s of this.shots || []) {
      if (s.t > t) break;
      if (s.from === key && t - s.t < 0.16) return s;
    }
    return null;
  }

  struck(key, t) {
    for (const s of this.shots || []) {
      if (s.t > t) break;
      if (s.to === key && s.hit && t - s.t < 0.14) return true;
    }
    return false;
  }

  drawOurs(u, t, now) {
    const outside = !['airlock'].includes(this.battle.place);
    const role = outside && this.battle.place !== 'silo' ? 'hazmat' : 'militia';
    const gone = this.out?.get(u.key);
    const down = gone && t >= gone.t && !(t >= gone.until);
    const acting = this.script && !down;
    const act = down ? 'injured' : acting ? 'fight' : 'idle';
    const n = Math.floor(now / (acting ? 150 : 480) + u.id * 1.7) % 4;
    const name = `citizen_${role}_${act}${n}`;
    this.shadow(u.x, u.y, 6);
    if (down) this.fallen(name, u, t - gone.t, false);
    else this.stamp(name, u.x, u.y, { flash: this.struck(u.key, t) });
  }

  drawFoe(u, t, now) {
    const list = THREAT[this.battle.enemy.id] ?? (styleOf(this.battle.enemy.id) === 'garrison' ? null : ['raider']);
    const gone = this.out?.get(u.key);
    let x = u.x;
    let flip = true;
    if (gone && t >= gone.t) {
      const age = t - gone.t;
      if (gone.kind === 'fled') {
        x += age * 46;
        flip = false;
        if (x > this.w + 30) return;
      } else {
        if (age > 1.6) return;
        this.shadow(u.x, u.y, 6);
        this.fallen(this.foeFrame(list, u.i, now, false), u, age, true);
        return;
      }
    }
    const lunge = this.lastShot(u.key, t);
    if (lunge && !this.battle.enemy.human && !this.still) x -= 7;
    const bob = this.still ? 0 : Math.round(Math.abs(Math.sin(now / 170 + u.i * 2.1)) * (this.script ? 1.6 : 0.6));
    this.shadow(x, u.y, 7);
    this.stamp(this.foeFrame(list, u.i, now, true), x, u.y - bob, { flip, flash: this.struck(u.key, t) });
  }

  foeFrame(list, i, now, moving) {
    if (list) {
      // The one that leads is the big one; the rest are what it brought.
      const name = this.battle.enemy.id === 'broodmother' && i > 0 ? 'shambler' : list[i % list.length];
      return `threat_${name}`;
    }
    return `citizen_resident_${moving && this.script ? 'fight' : 'idle'}${Math.floor(now / 160 + i) % 4}`;
  }

  shadow(x, y, r) {
    const { ctx } = this;
    ctx.fillStyle = 'rgba(12,13,14,0.35)';
    ctx.fillRect(Math.round(x - r), Math.round(y - 1), r * 2, 2);
    ctx.fillRect(Math.round(x - r + 2), Math.round(y + 1), r * 2 - 4, 1);
  }

  /** One sprite, standing on (x, y). */
  stamp(name, x, y, { flip = false, flash = false, alpha = 1 } = {}) {
    const f = sprites.frame(name);
    const { ctx } = this;
    if (!f) {
      ctx.fillStyle = flip ? '#a34b2a' : '#d9d2c4';
      ctx.fillRect(Math.round(x - 4), Math.round(y - 14), 8, 14);
      return;
    }
    ctx.save();
    ctx.globalAlpha *= alpha;
    ctx.translate(Math.round(x), Math.round(y - f.h));
    if (flip) ctx.scale(-1, 1);
    if (flash) this.white(name, f);
    else sprites.draw(ctx, name, -Math.floor(f.w / 2), 0, f.w, f.h);
    ctx.restore();
  }

  /** The sprite as a solid pale shape, for the frame it is hit on. */
  white(name, f) {
    const c = this.flash;
    c.width = f.w;
    c.height = f.h;
    const g = c.getContext('2d');
    g.imageSmoothingEnabled = false;
    sprites.draw(g, name, 0, 0, f.w, f.h);
    g.globalCompositeOperation = 'source-in';
    g.fillStyle = '#f4ead6';
    g.fillRect(0, 0, f.w, f.h);
    this.ctx.drawImage(c, -Math.floor(f.w / 2), 0);
  }

  fallen(name, u, age, foe) {
    const f = sprites.frame(name);
    if (!f) return;
    const { ctx } = this;
    const k = this.still ? 1 : ease(age / 0.3);
    ctx.save();
    ctx.globalAlpha = foe ? Math.max(0, 1 - Math.max(0, age - 0.7) / 0.9) : 0.75;
    ctx.translate(Math.round(u.x), Math.round(u.y));
    ctx.rotate(((foe ? 1 : -1) * k * Math.PI) / 2);
    if (foe) ctx.scale(-1, 1);
    sprites.draw(ctx, name, -Math.floor(f.w / 2), -f.h + 2 * k, f.w, f.h);
    ctx.restore();
  }

  drawFire(t, now) {
    const { ctx } = this;
    const hs = 9; // chest height, near enough, on everything
    for (const s of this.shots) {
      const age = t - s.t;
      if (age < 0) break;
      if (age > 0.12) continue;
      const a = this.where(s.from, t);
      const b = this.where(s.to, t);
      const melee = s.side === 'them' && !this.battle.enemy.human;
      if (melee) {
        // Claws, not bullets: three strokes over whoever they reached.
        ctx.strokeStyle = 'rgba(244,234,214,0.9)';
        ctx.lineWidth = 1;
        for (let i = 0; i < 3; i++) {
          ctx.beginPath();
          ctx.moveTo(b.x - 4 + i * 3, b.y - 15);
          ctx.lineTo(b.x - 7 + i * 3, b.y - 6);
          ctx.stroke();
        }
        continue;
      }
      const dir = s.side === 'us' ? 1 : -1;
      const x0 = a.x + dir * 7;
      const y0 = a.y - hs;
      const miss = s.hit ? 0 : (hash(s.t * 91) - 0.5) * 22;
      const x1 = s.hit ? b.x : b.x + dir * 30;
      const y1 = b.y - hs + miss;
      const k = Math.min(1, age / 0.09);
      ctx.strokeStyle = s.side === 'us' ? 'rgba(255,214,128,0.95)' : 'rgba(240,120,74,0.95)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x0 + (x1 - x0) * Math.max(0, k - 0.35), y0 + (y1 - y0) * Math.max(0, k - 0.35));
      ctx.lineTo(x0 + (x1 - x0) * k, y0 + (y1 - y0) * k);
      ctx.stroke();
      if (age < 0.06) {
        const glow = ctx.createRadialGradient(x0, y0, 0, x0, y0, 12);
        glow.addColorStop(0, 'rgba(255,220,140,0.75)');
        glow.addColorStop(1, 'rgba(255,220,140,0)');
        ctx.fillStyle = glow;
        ctx.fillRect(x0 - 12, y0 - 12, 24, 24);
        ctx.fillStyle = '#fff2c8';
        ctx.fillRect(Math.round(x0 - 1), Math.round(y0 - 1), 3, 3);
      }
      if (s.hit && age > 0.07) {
        ctx.fillStyle = '#d9704a';
        for (let i = 0; i < 4; i++) {
          ctx.fillRect(Math.round(x1 + (hash(s.t * 13 + i) - 0.5) * 10), Math.round(y1 + (hash(s.t * 17 + i) - 0.5) * 10), 1, 1);
        }
      }
    }
    for (const b of this.booms) this.drawBoom(b, t);
    for (const m of this.marks) {
      const age = t - m.t;
      if (age < 0 || age > 1.1) continue;
      const p = this.where(m.key, t);
      ctx.globalAlpha = Math.min(1, (1.1 - age) * 2);
      ctx.fillStyle = m.tone;
      ctx.font = '8px Silkscreen, monospace';
      ctx.textAlign = 'center';
      ctx.fillText(m.text, Math.round(p.x), Math.round(p.y - 20 - age * 8));
      ctx.globalAlpha = 1;
    }
  }

  drawBoom(b, t) {
    const { ctx } = this;
    const from = this.where(`u${b.from}`, b.t);
    const x = this.w * (0.55 + b.x * 0.35);
    const y = this.h * 0.8;
    const fly = b.t - t;
    if (fly > 0 && fly < 0.5) {
      const k = 1 - fly / 0.5;
      ctx.fillStyle = INK;
      ctx.fillRect(Math.round(from.x + (x - from.x) * k), Math.round(from.y - 12 + (y - from.y) * k - Math.sin(k * Math.PI) * 24), 3, 3);
      return;
    }
    const age = t - b.t;
    if (age < 0 || age > 0.7) return;
    const r = 6 + ease(age / 0.3) * 20;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    const a = Math.max(0, 1 - age / 0.6);
    g.addColorStop(0, `rgba(255,240,196,${a})`);
    g.addColorStop(0.45, `rgba(232,150,61,${a * 0.85})`);
    g.addColorStop(1, 'rgba(90,60,40,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
    ctx.fillStyle = `rgba(40,36,32,${a})`;
    for (let i = 0; i < 9; i++) {
      const ang = -Math.PI * hash(i + b.t);
      const d = ease(age / 0.6) * (14 + hash(i * 3) * 18);
      ctx.fillRect(Math.round(x + Math.cos(ang) * d), Math.round(y + Math.sin(ang) * d + age * age * 40), 2, 2);
    }
  }

  drawVignette() {
    const { ctx, w, h } = this;
    const g = ctx.createRadialGradient(w / 2, h * 0.6, h * 0.35, w / 2, h * 0.6, Math.max(w, h) * 0.8);
    g.addColorStop(0, 'rgba(10,11,12,0)');
    g.addColorStop(1, 'rgba(10,11,12,0.6)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  }
}

export default BattleScene;
