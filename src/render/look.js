/**
 * look.js - what somebody looks like. A pure function of who they are.
 *
 * The same person has the same face at their post, on their card, in the roster
 * and in a fight, because all four ask here. Nothing is stored.
 */
import { mulberry32, mixSeed } from '../core/rng.js';

/** Light to dark, warm throughout. */
export const SKIN = ['#ffdcc0', '#f8c9a2', '#eeb489', '#d99a6c', '#bd7b4f', '#98603c', '#74472d', '#573423'];
export const HAIR = ['#241c22', '#3b2620', '#5c3622', '#7d4a28', '#a8622c', '#c98b3c', '#e6bf6e', '#b5432a', '#6a6f78'];
const GREY = ['#a9a6a4', '#c8c4be', '#e4e0d8'];

export const HAIR_STYLES = {
  m: ['crop', 'side', 'quiff', 'curls', 'buzz', 'swept', 'afro', 'tail', 'flat', 'mop'],
  f: ['bob', 'long', 'pony', 'bun', 'curls', 'pixie', 'braids', 'waves', 'afro', 'puffs', 'side', 'fringe'],
};
const BEARDS = ['none', 'none', 'none', 'stubble', 'full', 'tache', 'goatee', 'chops'];
/** Clothes for somebody off shift: [top, detail, trousers]. */
const CASUAL = [
  ['#c8553d', '#f2d9a8', '#4a5568'], ['#3f8f8a', '#f0e2c0', '#5b4636'], ['#d99a35', '#6b3f28', '#445066'], ['#5a78a8', '#f0dcae', '#4d4038'],
  ['#8a5a8c', '#f0d8b8', '#46505e'], ['#6f8f4a', '#efe2bc', '#5a4433'], ['#e0d2b0', '#b5502b', '#50607a'], ['#a8483f', '#e8c27a', '#3f4a52'],
];
/** One colour that is theirs: the hat band, the neckerchief, the strap of the goggles. */
const MINE = ['#c8402f', '#e08a2f', '#2f8f86', '#3f6fa8', '#8a5a9c', '#5c8f45', '#d8648a', '#f1e3c0'];
const cache = new Map();
const pick = (rnd, list) => list[Math.floor(rnd() * list.length) % list.length];

const greyOf = (c) => (c.age > 44 ? Math.min(3, Math.floor((c.age - 38) / 9)) : 0);
const stageOf = (c) => (c.age < 14 ? 'child' : c.age < 18 ? 'teen' : c.age >= 60 ? 'elder' : 'adult');
/** Changes when they would be drawn differently. */
export const lookKey = (c) => `${c.portraitSeed}:${c.gender}:${stageOf(c)}:${greyOf(c)}`;

export function lookOf(c) {
  const grey = greyOf(c), stage = stageOf(c), key = lookKey(c);
  const hit = cache.get(key);
  if (hit) return hit;
  const rnd = mulberry32(mixSeed(c.portraitSeed ?? 0, 'look'));
  const f = c.gender === 'f';
  const tone = Math.floor(rnd() * SKIN.length);
  // Fair hair goes with fair skin more often than not.
  let hair = Math.floor(rnd() * (tone < 3 ? 8 : tone < 5 ? 5 : 3));
  const look = {
    skin: SKIN[tone],
    tone,
    style: pick(rnd, HAIR_STYLES[f ? 'f' : 'm']),
    hair: HAIR[hair],
    face: rnd(), // 0 round .. 1 long
    jaw: f ? 0.25 + rnd() * 0.35 : 0.45 + rnd() * 0.55,
    eyes: rnd(),
    iris: pick(rnd, ['#3b2a20', '#4a3524', '#3f5a4a', '#3d5c80', '#5a4a30']),
    brow: f ? 0.35 + rnd() * 0.3 : 0.6 + rnd() * 0.4,
    nose: rnd(),
    mouth: rnd(),
    beard: f ? 'none' : ((b) => (stage === 'child' || stage === 'teen' ? 'none' : b))(pick(rnd, BEARDS)), // chosen young, so nothing after it changes when it grows in
    freckles: tone < 4 && rnd() < 0.28,
    glasses: rnd() < (stage === 'elder' ? 0.55 : 0.13),
    earring: f && rnd() < 0.4,
    lashes: f,
    build: (f ? 0.9 : 1.02) + (rnd() - 0.5) * 0.2,
    tall: 1 + (rnd() - 0.5) * 0.1,
    casual: pick(rnd, CASUAL),
    knit: Math.floor(rnd() * 4), // plain, stripe, cardigan, checked
    // In work clothes, what tells two of them apart.
    mine: pick(rnd, MINE),
    kit: Math.floor(rnd() * 6), // which of the hats on the peg is theirs
    hatless: rnd() < 0.36,
    scarf: rnd() < 0.42,
    stage,
  };
  if (grey) look.hair = rnd() < 0.15 * grey + 0.1 * (grey - 1) || grey === 3 ? GREY[Math.min(2, grey - 1)] : mixHex(look.hair, GREY[0], grey * 0.28);
  if (!f && grey >= 2 && rnd() < 0.45) look.style = 'bald';
  if (stage === 'child') { look.build = 0.95; if (look.style === 'bald') look.style = 'mop'; }
  if (cache.size > 1500) cache.clear();
  cache.set(key, look);
  return look;
}

const mixed = new Map(); // the same few hundred, asked for thousands of times a second
export function mixHex(a, b, t) {
  const key = a + b + t, had = mixed.get(key);
  if (had) return had;
  const p = (h, i) => parseInt(h.slice(i, i + 2), 16);
  let out = '#';
  for (const i of [1, 3, 5]) out += Math.round(p(a, i) * (1 - t) + p(b, i) * t).toString(16).padStart(2, '0');
  if (mixed.size > 4000) mixed.clear();
  mixed.set(key, out);
  return out;
}
/** Shade is warm and never grey: down towards plum, up towards cream. */
export const darker = (c, t = 0.25) => mixHex(c, '#2a1430', t);
export const lighter = (c, t = 0.25) => mixHex(c, '#fff4dc', t);
