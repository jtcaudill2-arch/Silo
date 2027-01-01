/**
 * defences.js: the Gate. One page for all of it: the hall as it is now, who is
 * coming, whether it would hold, and who stands there.
 *
 * The picture is the menu. A tap on the door shows the next one beside it, and
 * a tap on a ring what could stand there; the picture stays where it is, so
 * whatever is bought appears in it at once. It is the hall of the silo itself,
 * drawn by the same hands (render/floors.js, gateHall.js), only nearer.
 */
import { BAL } from '../config/balance.js';
import { DOORS, SPOTS, getTreasure } from '../data/treasures.js';
import { KINDS } from '../data/enemies.js';
import { getSilo } from '../data/silos.js';
import { titleOf } from '../data/rooms.js';
import * as gate from '../sim/gate.js';
import { raise, lower } from '../sim/build.js';
import { warning } from '../sim/raids.js';
import { squads, squadsBy, homeBy, low, aCoil } from '../sim/fights.js';
import { underWay, readyWhen } from '../sim/needs.js';
import { known } from '../sim/rivals.js';
import { waiting } from '../sim/groups.js';
import { roomOn, reckon } from '../sim/reckon.js';
import { tried } from '../core/preview.js';
import { drawSurface, drawGround } from '../render/scene.js';
import { drawStands, HOLE } from '../render/gateHall.js';
import { drawFoe, foeLook } from '../render/foes.js';
import { drawLife } from '../render/life.js';
import * as art from '../render/art.js';
import { el, openSheet, topSheet, head, act, bar, note, label, emblem, framed, price } from './kit.js';
import { ui, choose } from './ctx.js';
import * as pics from './pictures.js';
import { openPanel } from './nav.js';
import { names, people } from './words.js';
import { plate, above } from './strip.js';
import { squadName, upper, openWhy, noSquad, whereIs, NOT_TODAY } from './squads.js';
import { troop } from './gearPage.js';
import { gearOf } from '../sim/gear.js';
import { openGate } from './gate.js';
import { openSilo } from './world.js';
import { openRename } from './levelActs.js';
import { openLevel } from './level.js';
import { openPicker } from './people.js';
import { openBuild } from './build.js';

const { roomHeight: HIGH, floorWidth: WIDE } = BAL.render;
/** The part of the hall that is shown, in world units: the door and its three rings, from wall to stair. */
const LEFT = 47, ACROSS = 114;
/** Where a finger finds what stands on each ring. The two on the right are close together, so each has its own half. */
const TOUCH = [67, 118, 146], WIDTH = 27;
const OUT = 31, SOIL = 5, SLAB = 2, GROUND = 24; // a strip of the desert above it, when somebody is there: how high, and how much of the ground under their feet
const NAME = 50; // the name of the page lies over the left end of that strip, down to here: whoever is there stands further to the front
const FAR = -58; // where that strip is cut from the surface: left of the bunker, so that no second door is seen

// -------------------------------------------------------------- the picture ---

const still = (s) => !!s.settings.reducedMotion;

/** Who is out there. On their way they are small, at the edge of the plain; on the day itself they stand at the door. */
function drawThem(ctx, s, raid, t) {
  const here = raid.day <= s.clock.day, n = Math.min(here ? 9 : 7, raid.count), size = here ? 15 : 8.5, { beast } = foeLook(raid.enemy);
  for (let i = 0; i < n; i++) {
    const k = n === 1 ? 0.5 : i / (n - 1), back = i % 2 ? 1 : 0, x = here ? 14 + k * (ACROSS - 28) : 26 + k * 52 + (still(s) ? 0 : ((t * 0.7) % 6) - 3);
    ctx.save(); ctx.translate(x, OUT + (!here ? -1.6 - back * 0.9 : x < NAME ? 3.4 : 2.4 - back * 2.6));
    drawFoe(ctx, raid.enemy, i, { silo: raid.from, seed: i, size, t: still(s) ? 1 + i : t + i * 1.7, action: !here ? 'walk' : beast ? 'idle' : ['guard', 'talk', 'idle'][i % 3], flip: here ? k > 0.5 : false });
    ctx.restore();
  }
}

function paint(ctx, s, k, t, now, high, out) {
  const room = roomOn(s, 1), dark = reckon(s).dark.has(room.id), raid = out && s.raids.coming, cam = { scale: k, dpr: 1, time: now, camY: -SOIL - GROUND - OUT, w: ACROSS * k, h: high * k }; // `k` is dots already
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.fillStyle = '#1a1218'; ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  ctx.setTransform(k, 0, 0, k, 0, 0); ctx.imageSmoothingQuality = 'high';
  let top = SLAB;
  if (raid) {
    ctx.save(); ctx.beginPath(); ctx.rect(0, 0, ACROSS, OUT + SOIL); ctx.clip();
    ctx.save(); ctx.translate(-FAR, OUT + GROUND); drawSurface(ctx, s, cam, FAR); drawGround(ctx, s, { ...cam, camX: FAR + ACROSS / 2 }); ctx.restore();
    drawThem(ctx, s, raid, t);
    ctx.restore();
    top += OUT + SOIL;
    ctx.fillStyle = '#2b1a24'; ctx.fillRect(0, OUT + SOIL, ACROSS, SLAB); ctx.fillStyle = '#6b5a50'; ctx.fillRect(0, OUT + SOIL + 0.4, ACROSS, 0.7);
  }
  const whole = art.roomPic('airlock', room.rank, dark), p = whole || art.standIn('airlock', room.rank, dark, false);
  if (!p) return false;
  ctx.save(); ctx.translate(-LEFT, 0);
  ctx.drawImage(p.bg, 0, top, WIDE, HIGH);
  if (!dark) drawLife(ctx, p.marks || art.roomMarks('airlock', room.rank), 0, top, still(s) ? 0 : t, 1, 3);
  drawStands(ctx, s, cam, top, 'back', dark); drawStands(ctx, s, cam, top, 'front', dark);
  if (p.fg) { const [x, y, w, h] = p.at; ctx.drawImage(p.fg, x, top + y, w, h); }
  ctx.restore();
  return !!whole;
}

/** How high the picture is, in world units: `out` with the strip of the desert above it. */
const tall = (out) => SLAB + HIGH + (out ? OUT + SOIL + SLAB : 0);

/** The hall, close by, with whatever happens in it. It draws the silo as it is at that moment, so it is hung once and never made again. */
function hallCanvas(out) {
  const c = document.createElement('canvas'), high = tall(out), w = Math.min(560, globalThis.innerWidth || 390) * Math.min(3, globalThis.devicePixelRatio || 1), k = w / ACROSS;
  c.width = Math.round(w); c.height = Math.round(high * k); c.dataset.part = '1';
  c.style.aspectRatio = `${ACROSS} / ${high}`;
  const ctx = c.getContext('2d'), began = performance.now();
  let last = -100, rev = null;
  const go = (now) => {
    if (!c.isConnected) return;
    requestAnimationFrame(go);
    const s = ui.state;
    if (now - last < 30 || (out && !s.raids.coming) || (still(s) && rev === s.rev)) return;
    last = now;
    if (paint(ctx, s, k, (now - began) / 1000, now, high, out)) rev = s.rev;
  };
  paint(ctx, ui.state, k, 0, began, high, out); requestAnimationFrame(go);
  return c;
}

const at = (x) => `${((x - LEFT) / ACROSS) * 100}%`;
/** The picture with everything in it that can be tapped. `opts.at`: 'door', or which ring, or null. */
function hall(s, sheet, opts) {
  const out = !!s.raids.coming && opts.at === null, room = roomOn(s, 1), high = tall(out), d = gate.door(s), share = (n) => `${(n / high) * 100}%`;
  const go = (to) => { opts.at = opts.at === to ? null : to; sheet.refresh(); sheet.body.scrollTop = 0; };
  return el('div.hall', framed(`hall ${out}`, 'hall-pic', () => hallCanvas(out)),
    opts.at !== null ? el('button.sheet-back.hall-back', { type: 'button', dataset: { act: 'whole' }, 'aria-label': 'Back', onclick: () => go(null) }, emblem('back', 24)) : el('button.hall-name', { type: 'button', dataset: { act: 'rename' }, 'aria-label': `${titleOf(room)}. Give it another name`, onclick: () => openRename(1) }, plate(1), el('h2', titleOf(room)), emblem('pencil', 20)),
    el(`button.hall-door${opts.at === 'door' ? '.on' : ''}`, { type: 'button', dataset: { act: 'door' }, style: { left: at(HOLE.x - HOLE.r), width: `${((HOLE.r * 2) / ACROSS) * 100}%`, height: share(HIGH) }, 'aria-label': `${d.name}. See the next one`, onclick: () => go('door') }, el('span', d.name, d.next ? emblem('up', 16) : null)),
    gate.spotsOf(s).filter((x) => x.open).map((x) => el(`button.spot${x.what ? '' : '.empty'}${x.broken ? '.broken' : ''}${opts.at === x.n ? '.on' : ''}`, { type: 'button', dataset: { spot: String(x.n) }, style: { left: at(TOUCH[x.n] - WIDTH / 2), width: `${(WIDTH / ACROSS) * 100}%`, height: share(x.what === 'watch' ? 33 : 26) }, 'aria-label': x.what ? `${SPOTS[x.what].name}${x.broken ? ', broken' : x.building ? ', ready in the morning' : ''}${x.next ? `, until the ${SPOTS[x.next].name} is ready in the morning` : ''}` : 'Nothing stands here yet', onclick: () => go(x.n) },
      x.what ? x.broken ? el('i', emblem('worn', 26)) : null : el('i', emblem('plus', 24)))));
}

// -------------------------------------------------------------- the whole of it ---

/** What would help, but for a Barracks that is being built already. `soon`: that one is there in time, so nobody is told that nothing more can be done. */
const helpful = (s) => { const all = gate.whatHelps(s), list = all.filter((x) => !x.act.ordered); return Object.assign(list, { soon: all.some((x) => x.act.ordered && !x.late) }); };
/** What the answer is about, in one title everywhere. */
const openHold = () => openWhy(() => gate.hold(ui.state), gate.asked(ui.state));
/** How it would go, and behind it, faintly, how it would go with something that is being looked at. */
function odds(h, then = null) {
  const more = then && then.share > h.share + 0.004, better = then && then.words !== h.words;
  const b = bar(h.share, h.tone);
  if (more) b.append(el('u', { style: { width: `${Math.round(then.share * 100)}%` } }));
  return el(`button.tells.${(then || h).tone}${then ? '.then' : ''}`, { type: 'button', onclick: openHold }, b,
    el('span', then ? el('b', better ? [el('s', h.words), el('em', then.words)] : more ? [h.words, el('em', 'A little better with it.')] : [h.words, el('em', 'It would change nothing.')]) : el('b', h.words), el('i', 'Why?')));
}

/** The page. `to`: a ring (0, 1, 2) or 'door', when it is about that. */
export function openDoor(to = null) {
  const had = topSheet();
  if (had?.name === 'door') had.close();
  const opts = { at: to };
  const sheet = openSheet('door', (sheet) => {
    const s = ui.state;
    if (typeof opts.at === 'number' && !gate.spotsOf(s)[opts.at]?.open) opts.at = null;
    const back = () => { opts.at = null; sheet.refresh(); };
    return [hall(s, sheet, opts), ...(opts.at === null ? whole(s) : opts.at === 'door' ? theDoor(s, back) : aSpot(s, opts.at, back))];
  }, { label: 'The Gate' });
  above(1);
  return sheet;
}

function whole(s) {
  const raid = s.raids.coming, w = waiting(s), mended = gate.mendAll(s), helps = helpful(s), h = gate.hold(s);
  return [
    s.door || w ? act(s.door ? 'Somebody is waiting' : `${people(w.people.length)} ${w.people.length === 1 ? 'is' : 'are'} waiting`, { id: 'gate', onclick: () => openGate() }) : null,
    el(`div.raid${raid ? '' : '.quiet'}`, { role: 'status' }, raid ? coming(warning(s), gate.inBed(s)) : el('p', el('b', gate.asks(s)), gate.quiet(s), small(gate.inBed(s))), odds(h)),
    ...gate.spotsOf(s).filter((x) => x.open && (x.next || x.building)).map((x) => el('div.help', el('p', el('b', SPOTS[x.next || x.what].name), tomorrow(x)), act('Undo', { id: `undo-${x.n}`, kind: 'plain', onclick: () => asItWas(gate.takeBack(ui.state, x.n)) }))),
    mended.cost ? act('Mend everything', { id: 'mend-all', cost: mended.cost, off: mended.ok ? '' : mended.why, sub: mended.ok ? mended.brings : null, onclick: () => choose(gate.mendAll(ui.state), { title: 'Everything is as good as new.', line: mended.brings, sound: 'restore' }) }) : null,
    ...guards(s, raid),
    gate.door(s).next?.step > 2 ? act(`See the ${gate.door(s).next.name}`, { id: 'see-door', kind: gate.better(s).ok ? 'main' : 'plain', sub: 'You have brought one home. It is not in yet.', onclick: () => openDoor('door') }) : null,
    helps.length ? act('What would help?', { id: 'helps', kind: 'plain', onclick: openHelps }) : raid && h.share < 1 && !helps.soon ? note(gate.nothing(s)) : null,
  ];
}
const small = (text) => (text ? el('small', text) : null);
const coming = (w, bed) => [el('p', el('b', w.who), `At the Gate ${w.when}.`, small(w.away), small(bed)), el('span.raid-kind', emblem(w.kind, 30), w.name), el('p.raid-says', { style: { gridColumn: '1 / -1' } }, `${w.line} ${KINDS[w.kind].best}`),
  el('p.raid-coil', emblem('coil', 24), `Beat them, and ${aCoil(BAL.raids.coils)} is yours.`)];

const are = (list) => (list.length > 1 || /s$/.test(squadName(list[0])) ? 'are' : 'is');
/** Everybody who is there now, in one row, with what they carry. Below that who is not, where they are, and when they are home. */
function guards(s, raid) {
  const all = squads(s).filter((q) => q.who.length), home = all.filter((q) => !q.away), out = new Map(), trip = (q) => s.trips.find((t) => t.id === q.away), n = (raid ? squadsBy(s, raid.day) : all).reduce((k, q) => k + q.who.length, 0);
  if (!all.length) return ordered(s) || noSquad(s);
  for (const q of all) if (q.away) { const where = whereIs(s, q); out.set(where, [...(out.get(where) || []), q]); }
  return [el('button.guards', { type: 'button', dataset: { act: 'squads' }, onclick: () => openPanel('squads') },
    home.length ? el('span.guards-row', home.map((q) => el('i', { style: { flex: `${q.who.length} 1 0` } }, troop(s, q.who, { gun: q.gun, wear: gearOf(s, q.id).shown, w: Math.max(56, Math.round((350 * q.who.length) / Math.max(1, home.reduce((k, x) => k + x.who.length, 0)))), h: 74 })))) : null,
    el('b', home.length ? `${upper(names(home.map(squadName)))} ${are(home)} at the Gate` : 'Nobody is at the Gate'),
    [...out].map(([where, list]) => el('span', `${upper(names(list.map(squadName)))} ${/^(at|in|on) /i.test(where) ? `${are(list)} ` : ''}${where.charAt(0).toLowerCase()}${where.slice(1)}${raid && trip(list[0]) && homeBy(s, trip(list[0]), raid.day) ? ', before they come' : ''}.`)),
    n > BAL.fight.most ? el('span', `There is room for ${BAL.fight.most} at the door. The others rest.`) : null, emblem('chevron', 20))];
}
/** The first Barracks has been ordered: nobody is asked for it a second time. */
function ordered(s) {
  const [x] = Object.values(s.silo.rooms).some((r) => r.type === 'barracks') && !underWay(s, 'barracks').length ? [] : underWay(s, 'barracks');
  return x ? [note(`A Barracks will be ready ${readyWhen(s, x)}. Whoever works there guards the Gate.`)] : null;
}

// ---------------------------------------------------------------- the door ---

const doorPic = (step, w = 168, h = 150) => framed(`door ${step} ${w}`, 'door-pic', () => pics.doorPicture(step, { w, h }));

/** The next door is put in, and for a while it can be taken out again, like whatever else was made better. */
const putIn = () => { const a = raise(ui.state, 1); return choose(a, { sound: 'upgrade', quiet: true, undo: () => lower(ui.state, a.raised) }); };
const theRadio = (s) => Object.values(s.silo.rooms).some((r) => r.type === 'radio_room');
/** Yours, and beside it the next one. Bought with scrap, or won first. */
function theDoor(s, back) {
  const d = gate.door(s), next = d.next ? DOORS[d.next.step] : DOORS[d.step + 1], a = gate.better(s), h = gate.hold(s);
  if (!next) return [odds(h), el('div.doors.one', el('figure', doorPic(d.step, 340, 168), el('figcaption', d.name))), note(d.line, 'good')];
  const then = gate.hold(tried(s, [{ type: 'ROOM', id: '1', patch: { rank: next.step } }])), has = d.needs && getTreasure(d.needs).silo, them = has && known(s).find((x) => x.id === has);
  return [
    odds(h, then),
    el('div.doors', el('figure', doorPic(d.step), el('figcaption', d.name)), emblem('chevron', 26), el(`figure.later${d.needs ? '.far' : ''}`, doorPic(next.step), el('figcaption', next.name))),
    note(next.line),
    d.needs ? them ? act(`${getSilo(has).name} has one of these`, { id: 'door-silo', sub: 'You could bring it home.', onclick: () => openSilo(has) }) : note(`One of the other silos has a door like this. A Radio Room${theRadio(s) ? ' that reaches further' : ''} would tell you which.`, 'close')
      : el('div.sheet-foot', act(`Put in the ${next.name}`, { id: 'better-door', cost: a.cost, off: a.ok ? '' : a.why, onclick: () => { if (putIn()) back(); } })),
  ];
}

// ------------------------------------------------------------- beside the door ---

const THING = { turret: ['turret_base', 'turret_head'], trap: ['trap'], bags: ['bags'], watch: ['watch'] };
/** The thing itself, as it stands in the hall. */
export const standPic = (what, w = 150, h = 92) => framed(`stand ${what} ${w} ${h}`, 'stand-pic', () => pics.canvas(w, h, '', (ctx) => {
  const g = ctx.createRadialGradient(w / 2, h * 0.86, 4, w / 2, h * 0.7, w * 0.62); g.addColorStop(0, 'rgba(255,214,140,.42)'); g.addColorStop(1, 'rgba(255,214,140,0)'); ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
  const list = THING[what].map((n) => art.pic(n));
  if (list.some((p) => !p)) return false;
  const [p] = list, k = Math.min((w * 0.86) / p.width, (h * 0.9) / p.height);
  for (const q of list) ctx.drawImage(q, (w - p.width * k) / 2, h * 0.96 - p.height * k, p.width * k, p.height * k);
  return true;
}));

/** Whom it is best against: the same sign as beside those who are coming. */
const RIGHT = { turret: 'many', trap: 'tough' };

const is = (what, one, many) => (SPOTS[what].many ? many : one);
/** When it is ready, and what stands there until then. */
const tomorrow = (x, late = false) => `Ready tomorrow morning${late ? ', so not for this evening' : ''}.${x.what && !x.building && !x.broken ? ` The ${SPOTS[x.what].name} ${is(x.what, 'stays', 'stay')} until then.` : ''}`;
const asItWas = (a) => choose(a, { title: 'As it was.', line: a.back ? 'You have all the scrap back.' : '', sound: 'cancel' });
/** Ordered, and until the next morning it can be taken back, whatever it cost. What stands there stays until then. */
function order(n, what, then) {
  const old = ui.state.gate.spots[n], had = gate.spotsOf(ui.state)[n], a = gate.put(ui.state, n, what), kept = had.what === what;
  if (choose(a, kept ? { title: `The ${SPOTS[what].name} ${is(what, 'stays', 'stay')}.`, line: a.back ? 'You have all the scrap back.' : '' }
    : { title: `${SPOTS[what].name} ordered.`, line: tomorrow(had), undo: () => gate.takeBack(ui.state, n, old) })) then();
}

/** Four things to choose from, each with how it would go with it. The price is the same for all of them, so it is said once. */
function aSpot(s, n, back) {
  const x = gate.spotsOf(s)[n], cost = gate.spotPrice(s, n), short = cost - (s.gate.spots[n]?.ready > s.clock.day ? s.gate.spots[n].paid || 0 : 0) > s.stores.scrap, h = gate.hold(s), raid = s.raids.coming, late = raid && raid.day <= s.clock.day, mended = gate.mendAll(s);
  const there = !!x.what && !x.building && !x.broken, wants = x.next || (x.broken ? null : x.what), w = raid && warning(s);
  return [
    odds(h),
    el('div.stands-top', el('h3', x.what ? 'Something else here' : 'What should stand here?'), cost ? price(cost) : null,
      el('p', `${!cost ? 'The first one costs nothing. ' : ''}${short ? `You have ${Math.floor(s.stores.scrap)} scrap.` : tomorrow(x, late)}`),
      el('p', w ? `${w.who} are ${w.name}: ${low(w.line)}` : `Some raiders are ${KINDS.many.name}: ${low(KINDS.many.line)} Others are ${KINDS.tough.name}: ${low(KINDS.tough.line)}`)),
    x.broken && mended.cost ? act('Mend everything', { id: 'mend-all', cost: mended.cost, off: mended.ok ? '' : mended.why, onclick: () => { if (choose(gate.mendAll(ui.state), { title: 'Everything is as good as new.', sound: 'restore' })) back(); } }) : null,
    el('div.stands', Object.values(SPOTS).map((t) => {
      const on = wants === t.id, stands = there && x.what === t.id, a = gate.put(s, n, t.id), off = !on && !a.ok, then = on || late ? h : gate.hold(tried(s, [{ type: 'SPOT', spot: n, thing: { what: t.id, ready: 0 } }]));
      return el(`button.stand${on ? '.on' : ''}${off ? '.off' : ''}`, { type: 'button', dataset: { act: `put-${t.id}` }, 'aria-pressed': on ? 'true' : 'false', 'aria-disabled': off ? 'true' : undefined, onclick: (e) => { if (on) return; if (off) { const b = e.currentTarget; b.classList.remove('nod'); void b.offsetWidth; b.classList.add('nod'); } order(n, t.id, back); } },
        standPic(t.id), RIGHT[t.id] ? el('u', emblem(RIGHT[t.id], 26)) : null, el('b', t.name), el('span', t.line), late || (!then.share && !h.share) ? null : bar(then.share, then.tone), stands ? el('i', x.next ? 'Stands here until then' : 'It stands here') : on ? el('i', 'Ready in the morning') : null); // of what is not there this evening no bar can say how this evening goes, and four empty ones say nothing
    })),
  ];
}

// ---------------------------------------------------------- what would help ---

/** Somebody asked. At most three things, each with the bar as it would be, and what it costs. Nothing here is said unasked. */
export const openHelps = () => openSheet('helps', () => {
  const s = ui.state, list = helpful(s);
  if (!list.length) { // done all that can be: the bar says how it stands now
    const h = gate.hold(s);
    return [head(h.share === 1 ? 'Nothing more is needed' : 'All that can be done is done', gate.asked(s)), odds(h), act('Back', { id: 'back', kind: 'plain', onclick: () => topSheet()?.close() })];
  }
  return [
    head('What would help?', gate.asked(s)), odds(gate.hold(s)), list.some((x) => !x.late) ? label('With this it would be') : null,
    ...list.map((x) => {
      const go = leads(x.act), here = ['spot', 'door', 'mend', 'gear'].includes(x.act.kind);
      return el(`div.help${x.short ? '.short' : ''}`, el('p', el('b', x.what), x.text), x.late ? note(NOT_TODAY, 'close') : el(`div.tells.${x.tone}`, bar(x.share, x.tone), el('span', el('b', x.act.kind === 'home' ? `With them: ${low(x.words)}` : x.words))),
        here || go ? act(here ? x.act.make ? 'Make them' : x.cost ? 'Do it' : 'Do it now' : 'Show me', { id: `help-${x.act.kind}`, kind: x.short ? 'plain' : 'main', cost: x.cost, coils: x.coils, off: x.short && here ? 'Not enough scrap yet.' : '', onclick: here ? () => { const done = () => topSheet()?.close(); if (x.act.kind === 'spot') order(x.act.n, x.act.thing, done); else if (x.act.kind === 'door' ? putIn() : choose(gate.carryOut(ui.state, x.act), { title: `${x.what}.`, line: x.act.make ? 'They have them tomorrow morning.' : '' })) done(); } : go }) : null);
    }),
  ];
}, { label: 'What would help' });
/** What has a page of its own is chosen there. */
const leads = ({ kind, floor, squad }) => ({ barracks: () => (floor ? openLevel(floor) : openBuild({ type: 'barracks' })), armory: () => openBuild({ type: 'armory' }), people: () => openPicker(squad) })[kind] || null;

