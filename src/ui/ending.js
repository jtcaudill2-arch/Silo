/**
 * ending.js: the last page. One picture, what happened in a few sentences, the
 * silo in four numbers, and the names of whoever did not see it. The words are
 * in data/briefing.js.
 */
import { BAL } from '../config/balance.js';
import { ENDINGS } from '../data/briefing.js';
import { el, act, emblem } from './kit.js';
import { ui } from './ctx.js';
import { canvas } from './pictures.js';
import { face } from './face.js';
import { people } from './words.js';
import * as audio from '../audio/audio.js';
import * as art from '../render/art.js';
import * as scene from '../render/scene.js';
import { WORLD_W } from '../render/canvas.js';
import { drawFigure } from '../render/person.js';
import { drawGrave } from '../render/creatures.js';
import { lookOf } from '../render/look.js';
import { citizenRole } from '../render/roles.js';
import { isChild } from '../sim/people.js';

const NAMED = 8; // faces before "and 4 more"
const HIGH = 260; // the picture, in css pixels

/** Show it over everything. Resolves 'on' to stay with them, or 'new' for another silo. */
export function showEnding() {
  const state = ui.state, id = ENDINGS[state.meta.ending] ? state.meta.ending : 'empty', { title, text } = ENDINGS[id];
  const over = id === 'empty';
  return new Promise((resolve) => {
    const done = (choice) => { root.remove(); resolve(choice); };
    const foot = el('div.end-foot');
    const ask = () => foot.replaceChildren(...(over
      ? [act('A new silo', { onclick: () => done('new') })]
      : [act('Stay with them', { onclick: () => done('on') }), act('A new silo', { kind: 'plain', onclick: sure })]));
    // One tap must never be the end of a silo that is still going.
    const sure = () => {
      foot.classList.add('asking');
      foot.replaceChildren(
        el('p.end-ask', `Leave ${people(Object.keys(state.people).length)} for good?`),
        act('Stay with them', { onclick: () => done('on') }), act('Yes, a new silo', { kind: 'plain', onclick: () => done('new') }));
    };
    ask();

    const root = el('section.ending', { role: 'dialog', 'aria-modal': 'true', 'aria-label': title, tabIndex: -1 },
      el('div.end-page',
        el('div.end-pic', picture(id, state)),
        el('div.end-words',
          el('div.end-day', `${state.meta.siloName}, day ${state.clock.day}`),
          el('h1', title),
          text(state).map((t) => el('p', t)),
          el('div.end-sums',
            tile('levels', `${state.silo.floors.filter((f) => f.open).length} of ${BAL.silo.totalFloors}`, 'levels opened'),
            tile('population', state.stats.most, 'people at most'),
            tile('squad', state.stats.won, state.stats.won === 1 ? 'fight won' : 'fights won'),
            tile('door', state.stats.joined, state.stats.joined === 1 ? 'person joined' : 'people joined')),
          remembered(state.graves))),
      foot);
    document.body.append(root);
    root.focus({ preventScroll: true });
    audio.play(over ? 'lost' : 'won');
  });
}

const tile = (icon, n, words) => el('div.end-sum', emblem(icon, 30), el('b', String(n)), el('span', words));

function remembered(graves) {
  if (!graves.length) return el('p.end-none', 'Nobody died here. Not one.');
  const last = graves.slice(-NAMED), more = graves.length - last.length;
  return [
    el('h2', 'We remember'),
    el('div.end-names', last.map((g) => el('figure', face(g, null, 'portrait-sm'), el('figcaption', g.firstName, el('span', `Day ${g.day}`))))),
    more ? el('p.end-more', `and ${more} more`) : null,
  ];
}

// ------------------------------------------------------------- the picture ---

const grown = (state) => Object.values(state.people).filter((p) => !isChild(p));
const children = (state) => Object.values(state.people).filter(isChild);
const roleOf = (state, p) => citizenRole({ ...p, out: null, hurt: 0 }, state.silo.rooms[p.room]?.type);
/** Somebody from another silo: nobody we know, always the same face. */
const stranger = (n, age = 34) => ({ portraitSeed: n * 7919 + 11, age, gender: n % 2 ? 'f' : 'm' });

/**
 * Each stands in one of the places the game already has. `who(state)` is a list
 * of [person, role, action, x, y, flip, more]: x and y are shares of the
 * picture as painted, y at the feet.
 */
const STAGES = {
  // Lights strung over a door like ours, and people from eight silos under them.
  friends: { pic: 'battle_approach', at: 0.22, who: (s) => {
    const [a, b, c] = grown(s), [kid] = children(s);
    return [
      [b, 'resident', 'talk', 0.17, 0.775], [stranger(9), 'medic', 'idle', 0.245, 0.78, true], [stranger(4), 'trader', 'talk', 0.44, 0.775], [stranger(12), 'mechanic', 'talk', 0.51, 0.785, true],
      [a, 'resident', 'talk', 0.31, 0.865], [stranger(2), 'farmer', 'talk', 0.39, 0.87, true], [stranger(7, 9), 'child', 'hooray', 0.6, 0.87], [kid || stranger(5, 8), 'child', 'hooray', 0.665, 0.875, true],
      [c, 'resident', 'cheer', 0.2, 0.9], [stranger(15, 66), 'elder', 'idle', 0.495, 0.9, true],
    ];
  } },
  // Their front hall, our squad in it, and one of their children asking.
  taken: { pic: 'battle_silo', at: 0.5, who: (s) => {
    const squad = Object.values(s.people).filter((p) => s.silo.rooms[p.room]?.type === 'barracks'), [a, b, c, d] = [...squad, ...grown(s)];
    return [
      [a, 'militia', 'ready', 0.3, 0.8, true], [b, 'militia', 'ready', 0.7, 0.8], [c, 'militia', 'idle', 0.555, 0.87, true], [d, 'militia', 'idle', 0.65, 0.9, true],
      [stranger(5, 8), 'child', 'talk', 0.45, 0.89],
    ];
  } },
  // The Airlock with the door open, and somebody reading out the names.
  record: { pic: 'battle_airlock', at: 0.92, who: (s) => {
    const [a, b, c, d, e] = grown(s), [kid, two] = children(s);
    return [
      [b, null, 'idle', 0.5, 0.8], [c, null, 'idle', 0.6, 0.78], [d, null, 'idle', 0.93, 0.82, true],
      [a, null, 'read', 0.77, 0.83, true], [e, null, 'idle', 0.565, 0.89], [kid || stranger(5, 8), 'child', 'idle', 0.665, 0.89], [two || stranger(6, 10), 'child', 'idle', 0.87, 0.9, true],
    ];
  } },
};

function picture(id, state) {
  const w = Math.min(560, window.innerWidth), h = window.innerHeight < 700 ? 210 : HIGH;
  const stage = STAGES[id];
  if (!stage) return canvas(w, h, '', (ctx) => outside(ctx, state, w, h));
  const who = stage.who(state).filter(([p]) => p).sort((a, b) => a[4] - b[4]);
  return canvas(w, h, '', (ctx) => {
    const img = art.pic(stage.pic);
    if (!img) { ctx.fillStyle = '#4a2f3c'; ctx.fillRect(0, 0, w, h); return false; }
    const k = Math.max(w / img.width, h / img.height), dw = img.width * k, dh = img.height * k, x0 = (w - dw) * stage.at, y0 = h - dh;
    ctx.drawImage(img, x0, y0, dw, dh);
    who.forEach(([p, role, action, x, y, flip], i) => {
      ctx.save();
      ctx.translate(x0 + x * dw, y0 + y * dh);
      drawFigure(ctx, { look: lookOf(p), role: role || roleOf(state, p), action, gun: 'service_rifle', flip: !!flip, t: 1.3 + i * 0.7, seed: i, size: dh * 0.27 * (0.72 + (y - 0.75) * 1.6) });
      ctx.restore();
    });
    return true;
  });
}

/** Nobody left: our own door at night, with the lamps on over it, and the graves beside it. */
function outside(ctx, state, w, h) {
  const night = { ...state, clock: { ...state.clock, shift: 3, tickOfCycle: 20, tick: state.clock.tick - (state.clock.tick % 240) + 200, cycle: state.clock.cycle - (state.clock.cycle % 4) + 3 }, settings: { ...state.settings, reducedMotion: true }, people: {}, raids: { ...state.raids, coming: null } };
  const scale = w / 300, cam = { camX: WORLD_W / 2, camY: 6 - h / scale, scale, w, h, dpr: 1, time: 0, worldTime: 0, state: night, viewWorldH: () => h / scale, visibleFloorRange: () => ({ from: 1, to: 1 }) };
  cam.xL = cam.camX - w / scale / 2;
  ctx.save();
  ctx.scale(scale, scale);
  ctx.translate(-cam.xL, -cam.camY);
  scene.drawSurface(ctx, night, cam, cam.xL);
  scene.drawGround(ctx, night, cam);
  state.graves.slice(-6).forEach((g, i) => { ctx.save(); ctx.translate(cam.xL + 26 + i * 15 + (i > 2 ? 160 : 0), -13 + (i % 2) * 5); drawGrave(ctx, { size: 30, seed: g.id, t: i, flip: i > 2 }); ctx.restore(); });
  ctx.restore();
  return !!(art.pic('hatch') && art.pic('sky_far') && art.pic('ground'));
}

export default showEnding;
