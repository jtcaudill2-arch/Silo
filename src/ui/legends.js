/**
 * legends.js: the twelve everybody has heard of. The wall of them, a page for
 * one who has not come yet, and meeting one at the Gate.
 */
import { LEGENDS, getLegend, isMet, isReady, aimOf } from '../data/legends.js';
import { atDoor, letIn, legendAs } from '../sim/lives.js';
import { reckon } from '../sim/reckon.js';
import { everybody, nameOf, parentsOf } from '../sim/people.js';
import * as art from '../render/art.js';
import { drawFigure } from '../render/person.js';
import { lookOf, lookKey, darker, lighter } from '../render/look.js';
import { el, openSheet, closeSheets, head, act, stars, bar, emblem, framed, note } from './kit.js';
import { ui, choose } from './ctx.js';
import { canvas } from './pictures.js';
import { names } from './words.js';
import { openPerson } from './people.js';

/** "The Tinker" */
export const titleOf = (l) => l.name[0].toUpperCase() + l.name.slice(1);
/** Who they are. The one who was born here has the story they were born with. */
export function storyOf(state, l, p) {
  if (!l.own) return l.story;
  const from = names(parentsOf(state, p).map((x) => x.firstName));
  return `Born here on day ${p.joined}${from ? ` to ${from}` : ''}. Nobody born here had earned 5 stars before.`;
}

const livesHere = (state, l) => everybody(state).find((p) => p.legend === l.id) || null;

/** Where one of them is on the way here: {met, line, share, count}. */
function standing(state, l) {
  if (isMet(state, l)) return { met: true, line: l.power };
  if (state.door?.id === l.id) return { here: true, line: 'Is at the Gate.' };
  if (isReady(state, l)) return { ready: true, line: state.raids.coming ? 'Is waiting for the raiders to go.' : reckon(state).freeBeds <= 0 ? 'Is waiting for a bed.' : 'Is on the way.' };
  const have = Math.min(l.want, Math.floor(l.have(state)));
  return { line: l.hint, share: have / l.want, count: `${have} of ${l.want}` };
}

// ------------------------------------------------------------ what they look like ---

/** The one who will be born here is nobody yet: whoever is nearest to it, or just a shape. */
function shapeOf(state, l) {
  if (!l.own) return { look: lookOf(legendAs(state, l.id)) };
  const near = everybody(state).filter((p) => p.born).sort((a, b) => b.stars - a.stars || a.id - b.id)[0];
  return { look: lookOf({ portraitSeed: near?.portraitSeed ?? 5, gender: near?.gender ?? 'f', age: 22 }), outfit: l.wear };
}

/** Somebody from the knees up, filling the box, or only the outline of them. */
function stand(ctx, w, h, who, { dark = false, t = 1, tall = 1 } = {}) {
  const size = h * tall, paint = (c) => { c.save(); c.translate(w / 2 + size * 0.01, h + size * 0.26); drawFigure(c, { role: 'resident', action: 'idle', t, seed: 0, shadow: false, ...who, size }); c.restore(); };
  if (!dark) { paint(ctx); return; }
  const k = ctx.getTransform().a, off = document.createElement('canvas');
  off.width = Math.round(w * k); off.height = Math.round(h * k);
  const c = off.getContext('2d');
  c.scale(k, k); paint(c);
  if (who.look.style === 'braids') { c.fillStyle = '#000'; c.beginPath(); c.ellipse(w / 2 + size * 0.02, h - size * 0.41, size * 0.13, size * 0.06, 0, 0, 7); c.fill(); } // or the gaps beside the neck look like eyes
  c.globalCompositeOperation = 'source-in';
  const g = c.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, '#2b1e28'); g.addColorStop(1, '#170f16');
  c.fillStyle = g; c.fillRect(0, 0, w, h);
  ctx.save(); ctx.shadowColor = 'rgba(255, 220, 160, .75)'; ctx.shadowBlur = 4 * k; ctx.drawImage(off, 0, 0, w, h); ctx.restore(); // a thin edge of light, so the shape reads
}

/** Their place on the wall: lit and in their own colours, or dark with only the shape of them. */
function niche(who, key, { w, h, dark = false, tone = '#c8743a' }) {
  return framed(`niche ${key} ${dark ? 'dark' : tone} ${w}x${h}`, 'niche', () => canvas(w, h, '', (ctx) => {
    const g = ctx.createRadialGradient(w / 2, h * 0.38, h * 0.08, w / 2, h * 0.5, h * 0.95);
    if (dark) { g.addColorStop(0, '#74606a'); g.addColorStop(0.55, '#4b3a45'); g.addColorStop(1, '#2a1f28'); } else { g.addColorStop(0, lighter(tone, 0.62)); g.addColorStop(0.5, lighter(tone, 0.12)); g.addColorStop(1, darker(tone, 0.45)); }
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    if (!dark) { // a lamp over them
      const cone = ctx.createLinearGradient(0, 0, 0, h);
      cone.addColorStop(0, 'rgba(255, 244, 214, .75)'); cone.addColorStop(1, 'rgba(255, 244, 214, 0)');
      ctx.fillStyle = cone; ctx.beginPath(); ctx.moveTo(w * 0.4, 0); ctx.lineTo(w * 0.6, 0); ctx.lineTo(w * 0.92, h); ctx.lineTo(w * 0.08, h); ctx.fill();
    }
    stand(ctx, w, h, who, { dark });
  }));
}
const nicheOf = (state, l, size) => {
  const p = livesHere(state, l), st = standing(state, l), dark = !st.met && !st.here;
  const who = p ? { look: lookOf(p) } : shapeOf(state, l);
  return niche(who, p ? lookKey(p) : l.id + (l.own ? who.look.skin + who.look.style : ''), { ...size, dark, tone: BACKS[LEGENDS.indexOf(l) % BACKS.length] });
};
/** What is behind each of them, so that no two neighbours are the same. */
const BACKS = ['#3f8f8a', '#8a5a7c', '#c8743a', '#5a78a8', '#6f8f4a', '#a8534a', '#b5853a', '#7a4a5c', '#c8743a', '#4f7f94', '#5a78a8', '#b5853a'];

// ------------------------------------------------------------------- the wall ---

/** What the Legends page of People shows. */
export function legendWall(state) {
  const met = LEGENDS.filter((l) => isMet(state, l)).length, aim = aimOf(state);
  return [
    note(met === LEGENDS.length ? 'All twelve have come.' : `${met ? `${met} of ${LEGENDS.length} have come.` : 'Nobody has come yet.'} Each has 5 stars, and changes one thing for good.`),
    el('div.wall', LEGENDS.map((l) => oneOf(state, l, l === aim))),
  ];
}

function oneOf(state, l, nearest) {
  const st = standing(state, l), p = livesHere(state, l);
  const open = () => (st.here ? openMeet() : p ? openPerson(p.id) : openLegend(l.id));
  return el(`button.legend${st.met ? '.met' : st.here || st.ready ? '.due' : ''}${nearest ? '.nearest' : ''}`, { type: 'button', dataset: { legend: l.id }, onclick: open },
    nicheOf(state, l, { w: 166, h: 128 }), nearest ? el('i.legend-tag', 'Nearest') : null,
    el('span.legend-words', el('b', st.met && p ? nameOf(p) : titleOf(l)), st.met ? el('small', titleOf(l)) : null, el('span', st.line)),
    st.count ? el('span.legend-near', bar(st.share), el('i', st.count)) : null);
}

/** One who has not come yet: what brings them, and what they would do. */
function openLegend(id) {
  return openSheet('legend', () => {
    const s = ui.state, l = getLegend(id), st = standing(s, l);
    return [
      head(titleOf(l), st.line),
      nicheOf(s, l, { w: 358, h: 190 }),
      st.count ? el('div.legend-near.big', bar(st.share), el('i', st.count)) : null,
      el('div.power', emblem('star', 30), el('span', el('b', l.power), l.own ? 'Once somebody has done it.' : 'Once they are here.')),
    ];
  }, { label: 'Somebody everybody has heard of' });
}

// ----------------------------------------------------------------- the meeting ---

/**
 * Them in the open door, with the light behind them. They breathe and look
 * about for as long as it is on the page.
 */
function doorway(person) {
  return framed(`doorway ${lookKey(person)}`, 'doorway', () => {
    const w = 390, h = 250, still = !!ui.state.settings.reducedMotion, c = document.createElement('canvas'), k = Math.min(3, globalThis.devicePixelRatio || 1);
    c.width = w * k; c.height = h * k; c.dataset.part = '1'; // one that has stopped is not hung again
    const ctx = c.getContext('2d'), began = performance.now();
    const paint = (now) => {
      const t = still ? 1 : (now - began) / 1000, had = art.pic('battle_airlock');
      ctx.setTransform(k, 0, 0, k, 0, 0);
      scene(ctx, w, h, had, t);
      stand(ctx, w, h, { look: lookOf(person) }, { t: t + 1, tall: 0.99 });
      motes(ctx, w, h, t);
      return !!had;
    };
    const go = (now) => { const done = paint(now); if (c.isConnected && !(still && done)) requestAnimationFrame(go); };
    paint(began); requestAnimationFrame(go);
    return c;
  });
}

/** The open door of the airlock, from the painting the fights use, and the light that comes in with them. */
function scene(ctx, w, h, img, t) {
  ctx.fillStyle = '#6a4436'; ctx.fillRect(0, 0, w, h);
  if (img) { const cut = img.width * 0.4, high = cut * (h / w); ctx.drawImage(img, img.width * 0.409, img.height * 0.21, cut, high, 0, 0, w, h); }
  const x = w / 2, y = h * 0.5;
  ctx.save(); ctx.translate(x, y); ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 9; i++) {
    ctx.save(); ctx.rotate((i / 9) * Math.PI * 2 + t * 0.05);
    const g = ctx.createLinearGradient(0, 0, 0, -h * 0.95);
    g.addColorStop(0, 'rgba(255, 214, 140, .26)'); g.addColorStop(1, 'rgba(255, 214, 140, 0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(-5, 0); ctx.lineTo(-h * 0.13, -h); ctx.lineTo(h * 0.13, -h); ctx.lineTo(5, 0); ctx.fill(); ctx.restore();
  }
  const glow = ctx.createRadialGradient(0, 0, 4, 0, 0, h * 0.62);
  glow.addColorStop(0, 'rgba(255, 236, 190, .85)'); glow.addColorStop(0.45, 'rgba(255, 206, 130, .34)'); glow.addColorStop(1, 'rgba(255, 190, 110, 0)');
  ctx.fillStyle = glow; ctx.fillRect(-w, -h, w * 2, h * 2);
  ctx.restore();
}

/** Dust in the light. */
function motes(ctx, w, h, t) {
  ctx.save(); ctx.fillStyle = '#fff2d0';
  for (let i = 0; i < 22; i++) {
    const a = i * 2.399, rise = (i * 0.137 + t * (0.012 + (i % 5) * 0.004)) % 1;
    ctx.globalAlpha = Math.sin(rise * Math.PI) * 0.7;
    ctx.beginPath(); ctx.arc(w * (0.5 + 0.46 * Math.sin(a * 3 + t * 0.09)), h * (1 - rise), 0.8 + (i % 3) * 0.6, 0, 7); ctx.fill();
  }
  ctx.restore();
}

/** Somebody is at the Gate. */
export function openMeet() {
  if (!ui.state.door) return null;
  return openSheet('meet', () => {
    const s = ui.state, d = atDoor(s);
    if (!d) return [head('They have come in')];
    const l = d.legend, { person } = d;
    return [
      doorway(person),
      el('div.meet-name', el('span', 'Somebody is at the Gate'), el('h2', nameOf(person)), el('p', titleOf(l)), stars(5, { big: true })),
      el('p.story', l.story),
      el('div.power', emblem('star', 30), el('span', el('b', l.power), 'For as long as the silo stands.')),
      el('div.sheet-foot', act('Come in', {
        id: 'in', sub: reckon(ui.state).freeBeds > 0 ? 'They take one bed, and stay for good.' : 'No bed is free, but they stay for good.',
        onclick: () => { if (choose(letIn(ui.state), { title: `${nameOf(person)} came in.`, line: l.power, sound: 'birth', buttons: [['Their page', () => openPerson(person.id)]] })) closeSheets(); },
      })),
    ];
  }, { label: `${nameOf(atDoor(ui.state).person)} is at the Gate` });
}

