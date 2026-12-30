/**
 * levelShut.js: the page of a level with nothing of yours on it: one that is
 * still sealed, or being opened for something, one where strangers live, one
 * with somebody hiding on it, one with people asleep, and one that is just empty.
 */
import { BAL } from '../config/balance.js';
import { titleOf } from '../data/rooms.js';
import { open as openMore, nextLevels } from '../sim/build.js';
import { reckon } from '../sim/reckon.js';
import { enoughLevels } from '../sim/guide.js';
import { catchThief, clear, clearOdds, invite } from '../sim/thieves.js';
import { drawFigure } from '../render/person.js';
import { drawSleeperPod } from '../render/scene.js';
import { lookOf } from '../render/look.js';
import * as art from '../render/art.js';
import { act, bar, closeSheets, el, framed, head, note } from './kit.js';
import { canvas } from './pictures.js';
import { ui, choose } from './ctx.js';
import { openBuild, takeBack } from './build.js';
import { foePicture, tells } from './squads.js';
import { people } from './words.js';
import { soonText } from './today.js';
import { windowOn, plate } from './strip.js';
import { NOBODY_FREE } from './where.js';

export function shutPage(s, sheet, n) {
  const floor = s.silo.floors[n - 1], dig = s.silo.digging;
  if (floor.lodgers) return strangers(s, n, floor.lodgers);
  if (floor.thief) return hiding(s, n, floor.thief);
  if (floor.open) return floor.asleep ? asleep(s, n, floor.asleep) : empty(n);
  if (dig && n >= dig.floor && n <= dig.to) return beingOpened(s, n, dig);
  return sealed(s, n);
}

/** The bare level with something standing on it: `more(ctx)` draws in units of the silo, the floor at 44. */
const bare = (key, more, light = 1) => framed(`bare ${key}`, 'window', () => canvas(390, 112, '', (ctx, w, h) => {
  const p = art.roomPic('empty', 1, light < 0.6), k = h / 44;
  ctx.fillStyle = '#2c2429'; ctx.fillRect(0, 0, w, h);
  ctx.save(); ctx.scale(k, k);
  if (p) ctx.drawImage(p.bg, -60, 0, 384, 44);
  if (light < 1) { ctx.fillStyle = `rgba(22, 12, 24, ${1 - light})`; ctx.fillRect(0, 0, w, h); }
  more(ctx); ctx.restore();
  return !!p;
}));

function hiding(s, n, seed) {
  const takes = Math.round(reckon(s).people * BAL.thieves.takes);
  return [
    el('div.level-window', bare(`thief ${seed}`, (ctx) => { const g = ctx.createRadialGradient(77, 34, 2, 77, 34, 40); g.addColorStop(0, 'rgba(255, 214, 140, .5)'); g.addColorStop(1, 'rgba(255, 214, 140, 0)'); ctx.fillStyle = g; ctx.fillRect(0, 0, 160, 44); ctx.translate(77, 42.5); drawFigure(ctx, { look: lookOf({ portraitSeed: seed, age: 27, gender: seed % 2 ? 'f' : 'm' }), role: 'raider', action: 'idle', t: 1, seed: 1, size: 25 }); }, 0.5), plate(n)),
    head('Somebody is hiding here', `They help themselves to about ${takes} scrap every night.`),
    el('div.sheet-foot', act('Show them out', { id: 'thief', onclick: () => { if (!choose(catchThief(ui.state, n), { title: 'They are gone.', line: 'Nobody hides on a level that is in use.', sound: 'confirm' })) return; closeSheets(true); openBuild({ floor: n }); } })),
  ];
}

function strangers(s, n, l) {
  const fight = clear(s, n), talk = l.id === 'squatters' ? invite(s, n) : null;
  return [
    head(l.id === 'squatters' ? `${people(l.count)} live here already` : 'Something lives here already', l.story, { pic: foePicture(l.id) }),
    fight.ok ? tells(clearOdds(s, n)) : null,
    el('div.sheet-foot',
      talk ? act(talk.count === l.count ? 'Give them beds' : `Give ${talk.count} of them beds`, { id: 'invite', off: talk.ok ? '' : talk.why, sub: talk.ok ? 'They would live and work here, like anybody.' : null, onclick: () => { if (choose(invite(ui.state, n), { title: `${people(talk.count)} live here now.`, sound: 'birth' })) closeSheets(true); } }) : null,
      act('Fight them for it', { id: 'clear', kind: talk ? 'plain' : 'main', off: fight.ok ? '' : fight.why, onclick: () => { const go = clear(ui.state, n); if (go.ok) closeSheets(true); choose(go, { quiet: true }); } })), // this page first: choosing it opens the fight
  ];
}

function asleep(s, n, many) {
  return [
    el('div.level-window', bare(`asleep ${many}`, (ctx) => { for (let i = 0; i < Math.min(many, 10); i++) drawSleeperPod(ctx, { x: 77 + (i - (Math.min(many, 10) - 1) / 2) * 14.5, foot: 42.5, i }); }), plate(n)),
    head(`${people(many)} ${many === 1 ? 'is' : 'are'} asleep here`, 'They have been since the doors were shut. They will wake soon, and need beds.'),
    buildHere(n),
  ];
}
/** Open and empty: whoever was asleep is up, or what was begun here has just been taken back, while its page was open. */
const empty = (n) => [el('div.level-window', bare('empty', () => {}), plate(n)), head(`Level ${n}`, 'There is nothing on it yet.'), buildHere(n)];
const buildHere = (n) => el('div.sheet-foot', act('Build something here', { id: 'build', onclick: () => openBuild({ floor: n }) }));

function beingOpened(s, n, dig) {
  const plan = dig.plans[n];
  if (!plan) return [head(`Level ${n}`, 'Nothing is planned for it yet.')]; // it has just been taken back, and Build is on its way
  const left = dig.until - s.clock.cycle, share = 1 - (left - s.clock.tickOfCycle / BAL.time.TICKS_PER_CYCLE) / BAL.silo.digParts;
  const when = el('div.going', el('p', el('b', `The crew is cutting through to levels ${dig.floor} to ${dig.to}.`), ` Open ${soonText(s.clock, left)}.`), bar(share));
  return [
    el('div.level-window', windowOn(s, { type: plan.to, rank: 1, floor: n, staff: [], id: '' }, { dark: true }), plate(n)),
    el('header.level-title', el('h2', titleOf({ type: plan.to, rank: 1 }))), when,
    act('Change your mind', { id: 'undo', kind: 'plain', sub: 'All of the scrap comes back.', onclick: () => { if (takeBack(n)) openBuildHere(n); } }),
  ];
}
export const openBuildHere = (n) => { closeSheets(true); openBuild({ floor: n }); };

function sealed(s, n) {
  const list = nextLevels(s), a = openMore(s), next = list.includes(n);
  return [
    head(`Level ${n}`, next ? 'It is shut, and has been for as long as anybody knows.' : list[0] > n ? '' : `Levels ${list[0]} to ${list.at(-1)} come first.`),
    note('Levels open three at a time. There may be scrap behind the doors, or people asleep, or nothing at all.'),
    el('div.sheet-foot', act(`Open levels ${list[0]} to ${list.at(-1)}`, { id: 'open-levels', cost: a.cost, off: a.ok ? '' : a.why, ...(enoughLevels(s) ? { kind: 'plain', sub: NOBODY_FREE } : { sub: 'Choose what goes on them while the crew cuts.' }), onclick: () => {
      const first = nextLevels(ui.state)[0];
      if (choose(openMore(ui.state), { title: `Levels ${list[0]} to ${list.at(-1)} are being opened.`, line: `Open ${soonText(ui.state.clock, BAL.silo.digParts)}.`, sound: 'excavate' })) openBuildHere(first);
    } })),
  ];
}
