/**
 * levelShut.js: the page of a floor with nothing of yours on it: one that is
 * still sealed, or being opened for something, one with somebody hiding on it,
 * and one that is just empty.
 */
import { BAL } from '../config/balance.js';
import { titleOf } from '../data/rooms.js';
import { nextFloor, floorCost, undo } from '../sim/build.js';
import { reckon } from '../sim/reckon.js';
import { catchThief } from '../sim/thieves.js';
import { drawFigure } from '../render/person.js';
import { lookOf } from '../render/look.js';
import * as art from '../render/art.js';
import { act, bar, closeSheets, el, framed, head, note } from './kit.js';
import { canvas } from './pictures.js';
import { ui, choose } from './ctx.js';
import { openBuild } from './build.js';
import { soonText } from './today.js';
import { windowOn, plate } from './strip.js';

export function shutPage(s, sheet, n) {
  const floor = s.silo.floors[n - 1], dig = s.silo.digging;
  if (floor.thief) return hiding(s, n, floor.thief);
  if (floor.open) return empty(n);
  if (dig?.floor === n) return beingOpened(s, n, dig);
  return sealed(s, n);
}

/** The bare floor with something standing on it: `more(ctx)` draws in units of the silo, the floor at 44. */
const bare = (key, more, light = 1) => framed(`bare ${key}`, 'window', () => canvas(390, 112, '', (ctx, w, h) => {
  const p = art.roomPic('empty', 1, light < 0.6), k = h / 44;
  ctx.fillStyle = '#2c2429'; ctx.fillRect(0, 0, w, h);
  ctx.save(); ctx.scale(k, k);
  if (p) ctx.drawImage(p.bg, -60, 0, 384, 44);
  if (light < 1) { ctx.fillStyle = `rgba(22, 12, 24, ${1 - light})`; ctx.fillRect(0, 0, w, h); }
  more(ctx); ctx.restore();
  return !!p;
}));

const takes = (s) => `They take about ${Math.round(reckon(s).people * BAL.thieves.takes)} scrap every night.`;
const showOut = (n, line, then) => act('Show them out', { id: 'thief', onclick: () => { if (choose(catchThief(ui.state, n), { title: 'They are gone.', line, sound: 'confirm' })) then?.(); } });
/** The same upstairs in a place that is not finished: what its page says first. */
export const upstairs = (s, n) => el('div.going.bad', el('p', el('b', 'Somebody is hiding upstairs.'), ` ${takes(s)}`), showOut(n, `At level ${BAL.silo.unfinished + 1} nobody can hide up there.`));

function hiding(s, n, seed) {
  return [
    el('div.level-window', bare(`thief ${seed}`, (ctx) => { const g = ctx.createRadialGradient(77, 34, 2, 77, 34, 40); g.addColorStop(0, 'rgba(255, 214, 140, .5)'); g.addColorStop(1, 'rgba(255, 214, 140, 0)'); ctx.fillStyle = g; ctx.fillRect(0, 0, 160, 44); ctx.translate(77, 42.5); drawFigure(ctx, { look: lookOf({ portraitSeed: seed, age: 27, gender: seed % 2 ? 'f' : 'm' }), role: 'raider', action: 'idle', t: 1, seed: 1, size: 25 }); }, 0.5), plate(n)),
    head('Somebody is hiding here', takes(s)),
    el('div.sheet-foot', showOut(n, 'Nobody hides where the lights are on.', () => openBuildHere(n))),
  ];
}

/** Open and empty: what was begun here has just been taken back, while its page was open. */
const empty = (n) => [el('div.level-window', bare('empty', () => {}), plate(n)), head(`Floor ${n}`, 'There is nothing on it yet.'), buildHere(n)];
const buildHere = (n) => el('div.sheet-foot', act('Build something here', { id: 'build', onclick: () => openBuild({ floor: n }) }));

function beingOpened(s, n, dig) {
  const left = dig.until - s.clock.cycle, share = 1 - (left - s.clock.tickOfCycle / BAL.time.TICKS_PER_CYCLE) / BAL.silo.buildParts;
  return [
    el('div.level-window', windowOn(s, { type: dig.to, rank: 1, floor: n, staff: [], id: '' }, { dark: true }), plate(n)),
    el('header.level-title', el('h2', titleOf({ type: dig.to, rank: 1 }))),
    el('div.going', el('p', el('b', 'The crew is opening this floor.'), ` Ready ${soonText(s.clock, left)}.`), bar(share)),
    act('Change your mind', { id: 'undo', kind: 'plain', sub: 'All of the scrap comes back.', onclick: () => { if (choose(undo(ui.state, n), { quiet: true, sound: 'cancel' })) openBuildHere(n); } }),
  ];
}
export const openBuildHere = (n) => { closeSheets(true); openBuild({ floor: n }); };

function sealed(s, n) {
  const next = nextFloor(s), dig = s.silo.digging;
  return [
    head(`Floor ${n}`, dig ? '' : next === n ? 'It is shut, and has been for as long as anybody knows.' : `Floor ${next} comes first.`),
    dig ? note(`The crew is still at work on floor ${dig.floor}.`) : next === n ? el('div.sheet-foot', act('Build something here', { id: 'build', sub: `Opening it costs ${floorCost(n, s)} scrap.`, onclick: () => openBuildHere(n) })) : null,
  ];
}
