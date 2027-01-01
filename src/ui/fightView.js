/**
 * fightView.js: a fight. Say how hard to push, watch it, read what came of it.
 *
 * It waits in `state.fight`. How hard to push is written down the moment Fight
 * is pressed, and sim/fights.js always gives the same answer to it, so closing
 * the game in the middle brings back the same fight and never a second throw of
 * the dice. What it did to the silo is done once, as the result shows.
 *
 * When raiders got in, they are seen running down our own stair next
 * (render/walk.js), and only then comes the card that says what is broken, why,
 * and what it takes to put it right. What the card says is kept in
 * `flags.report` until it has been shut, so closing the app loses none of it.
 */
import { PUSHES, PUSH, KINDS, getEnemy } from '../data/enemies.js';
import { getSilo, theSilo } from '../data/silos.js';
import { titleOf } from '../data/rooms.js';
import { GEAR } from '../data/treasures.js';
import * as F from '../sim/fights.js';
import { walkedIn } from '../sim/film.js';
import { give, unclaimed } from '../sim/gear.js';
import { payOff } from '../sim/raids.js';
import { mendAll } from '../sim/gate.js';
import { needs } from '../sim/needs.js';
import { preview } from '../core/preview.js';
import { BAL } from '../config/balance.js';
import { BattleScene } from '../render/battleScene.js';
import { startWalk, stopWalk } from '../render/walk.js';
import { showsFor } from '../render/works.js';
import * as audio from '../audio/audio.js';
import { el, emblem, openSheet, closeSheets, act, faceOf, head, note, bar } from './kit.js';
import { ui, choose } from './ctx.js';
import { foesPicture } from './pictures.js';
import { openWhy, theirs } from './squads.js';
import { homeCall, openBrought } from './brought.js';
import { openPanel } from './nav.js';
import { openSilo } from './world.js';
import { openLevel } from './level.js';
import { openDoor } from './defences.js';
import { names } from './words.js';
import { strip, plate, above } from './strip.js';

const LINGER = 0.9; // the look at the field before the result comes up
const ROW = 6; // faces to a row, once it is over: the lines have the names
const FEW = 5; // and beside how many are standing, while it goes on
const IDLE_MS = 75; // between two pictures while hardly anything moves on them
const RUNS = 1.3; // the last seconds of a lost one, in which they only run
const WRECKS = 3; // strips of wrecked floors on the card, the rest is said

let open = null; // the promise of the one on the screen
let told = null; // {id, push}: how hard they were last told to, before Fight was pressed. Kept, in case the page is opened again

/** A fight far away goes on by itself. Whoever wants to see it stops the clock for it, like any other. */
export async function watchFar() {
  if (!ui.state.fight?.quiet) return;
  ui.store.dispatch({ type: 'FIGHT', fight: { quiet: false, until: null }, merge: true });
  ui.store.dispatch({ type: 'WAIT', for: 'fight' });
  if (open) { stopWalk(); await open; } // one at the Gate that is still being seen to its end
  openFight();
}

/** Settles once the player is back at the silo, and has read what was done to it. */
export function openFight() {
  if (open) return open;
  if (!ui.state.fight) return Promise.resolve();
  closeSheets(true);
  // What was paid for a moment ago is seen first: the clock stands still already.
  open = new Promise((ok) => setTimeout(ok, Math.min(BAL.render.works.fightWaits, showsFor(ui.renderer)))).then(() => { closeSheets(true); return ui.state.fight && new Promise(begin); }).then((report) => report && gotIn(report)).finally(() => { ui.game.loop.hold('fight', false); open = null; }); // whatever happens on the way, the clock goes on
  return open;
}

/** "8 Scrappers", "The Broodmother", "A Warband of 9" */
function whoText({ id, count }) {
  const e = getEnemy(id);
  if (e.unique) return e.name.replace(/^the/, 'The');
  if (/^a /.test(e.name)) return `A${e.name.slice(1)} of ${count}`;
  return `${count} ${count === 1 ? e.one : e.name}`;
}
function whereText(f) {
  if (f.where === 'door') return f.from ? `At the Gate, from ${theSilo(f.from)}` : 'At the Gate';
  return getSilo(f.from).name;
}
/** Each way as a little drawing: us on the left, them on the right. */
const DRAW = (() => {
  const dot = (x, y, r = 3.6) => `<circle cx="${x}" cy="${y}" r="${r}" fill="#e2603f" stroke="#2b1a24" stroke-width="1.6"/>`;
  const us = (x, y) => `<circle cx="${x}" cy="${y}" r="4.2" fill="#8fd8b4" stroke="#2b1a24" stroke-width="1.6"/>`;
  const shot = (d) => `<path d="${d}" fill="none" stroke="#ffc862" stroke-width="2.6" stroke-linecap="round" stroke-dasharray="1 5"/>`;
  const svg = (inside) => `<svg viewBox="0 0 64 44" width="64" height="44" aria-hidden="true">${inside}</svg>`;
  return {
    hard: svg(shot('M13 9L46 17') + shot('M13 35L46 27') + shot('M13 9L46 31') + shot('M13 35L46 13') + us(8, 8) + us(8, 36) + dot(48, 10) + dot(56, 17) + dot(48, 22) + dot(57, 28) + dot(48, 34)),
    steady: svg(shot('M14 8H42') + shot('M14 22H42') + shot('M14 36H42') + us(8, 8) + us(8, 22) + us(8, 36) + dot(49, 8) + dot(49, 22) + dot(49, 36)),
    cover: svg('<path d="M22 6v32" stroke="#efe2c4" stroke-width="6" stroke-linecap="round"/><path d="M22 6v32" stroke="#a77b45" stroke-width="3" stroke-linecap="round"/>' + us(12, 10) + us(12, 22) + us(12, 34) + shot('M29 14H44') + shot('M29 30H44') + dot(51, 14) + dot(51, 30)),
  };
})();

/** Faces with names under them, the dead first. The ones in `gone` are dead. `most`: no more than so many, and then how many more. `late`: who has only just gone down. */
function faces(list, s, gone = [], most = 14, late = null) {
  const all = [...list].sort((a, b) => gone.includes(b.id) - gone.includes(a.id)), shown = all.length > most ? all.slice(0, most - 1) : all;
  return el(`div.fight-crew${most <= ROW ? '.row' : shown.length > 6 ? '.many' : ''}`, shown.map((p) => el(`span.one${gone.includes(p.id) ? '.dead' : '.down'}${p.id === late ? '.late' : ''}`, faceOf(p, s), el('b', p.firstName))), all.length > shown.length ? el('span.one.rest', el('i', `+${all.length - shown.length}`)) : null);
}

/** The best thing that lies in a cupboard while somebody goes to this fight without it: {set, squad, text, give}, or null. */
function idle(s, fight) {
  const x = unclaimed(s).find((q) => q.squad != null && s.silo.rooms[q.squad]?.staff.some((id) => fight.who.includes(id)));
  if (!x) return null;
  const { better } = GEAR[x.set], name = F.low(GEAR[better && s.won[better] ? better : x.set].name).replace(/^an? /, ''), many = /s$/.test(name) && !/^bag|bag$/.test(name);
  return { ...x, text: `The ${name} belong${many ? '' : 's'} to nobody.`, give: `Give ${many ? 'them' : 'it'} to ${F.squadName(s.squads[x.squad].name)}.` };
}

/** `done(null)`, or what they did inside if they got in. */
function begin(done) {
  const fight = ui.state.fight, crew = fight.who.map((id) => ui.state.people[id]).filter(Boolean), here = fight.where === 'door';
  const calm = !!ui.state.settings.reducedMotion, down = new Map(); // who has gone down so far: id -> did they die
  const stranger = fight.from && !ui.state.silos[fight.from]?.met; // nobody knew where they live
  let phase = 'plan', pick = told?.id === fight.id ? told.push : PUSH; // how hard, as it stands now
  let res = null, film = null, report = null, lost = null;
  let line = '', asking = false, over = false; // while it is being watched
  let turns = 0, settled = false; // from this second on nothing can be changed any more, and whether it is that late
  let scene = null, raf = 0, t = 0, last = 0, at = 0, painted = 0;

  const canvas = el('canvas.fight-canvas', { 'aria-hidden': 'true' }), kind = getEnemy(fight.enemy.id).kind;
  const stage = el('div.fight-stage', { dataset: { shows: `fight ${fight.id}` } }, canvas,
    el('div.fight-name', el('span', whereText(fight)), el('h2', whoText(fight.enemy)), fight.enemy.count > 1 ? el('b', emblem(kind, 20), KINDS[kind].name) : null),
    here ? el('div.fight-them', foesPicture(fight.enemy.id, { w: 116, h: 84, silo: fight.from })) : null,); // behind the door, so they would not be seen
  const band = el('div.fight-band', { dataset: { shows: 'band' } }, el('p.fight-line', { role: 'status' }));

  // Always five parts, so that one changing leaves the others alone. A button
  // that was swapped for its twin under a finger would never hear the tap.
  const nothing = () => el('div.fight-none'), kept = (n) => (n.isConnected ? n.cloneNode(false) : n); // the picture and the words under it stay the same ones, whatever is in them
  const parts = { plan, watch, end };
  const sheet = openSheet('fight', () => {
    const [say, odds, middle, foot] = parts[phase]();
    return [kept(stage), say || nothing(), odds || nothing(), middle || nothing(), el('div.fight-foot', foot)];
  }, { full: true, still: true, label: 'A fight', onClose: () => { cancelAnimationFrame(raf); root.classList.remove('fighting'); done(lost); } });
  const root = sheet.node.parentNode;
  root.classList.add('fighting');
  sheet.node.dataset.phase = phase;

  // Without a picture it can still be fought.
  try {
    scene = new BattleScene(canvas, { place: fight.place, memberIds: F.shown(ui.state, fight), enemy: { ...fight.enemy, human: getEnemy(fight.enemy.id).human }, battleId: fight.id, from: fight.from }, { state: ui.state, members: crew, plan: { push: fight.push || pick }, reducedMotion: calm });
  } catch (e) { stage.classList.add('bare'); setTimeout(() => { throw e; }); }
  raf = requestAnimationFrame(frame);
  // The game was closed in the middle of this one, or they were told how hard before they left.
  if (fight.push && (crew.length || here)) (crew.length ? go : letIn)(fight.push);
  else audio.play(here ? 'alarm' : 'alert');

  function draw() { sheet.node.dataset.phase = phase; sheet.refresh(); }

  function frame(now) {
    if (!canvas.isConnected) return;
    raf = requestAnimationFrame(frame); // first: whatever goes wrong in the picture, the fight has to end
    const dt = Math.min(0.05, last ? (now - last) / 1000 : 0); // a late frame loses time and never skips the fight
    last = now;
    if (phase === 'watch' && !asking) {
      t += dt; play();
      if (!settled && t > turns) { settled = true; draw(); }
      if (over && t > film.length + (calm ? 0 : LINGER)) finish();
    } else if (phase === 'end') t += dt; // they are still cheering
    if (now - painted < IDLE_MS && (asking || (phase === 'plan' && !scene?.busy(now)))) return;
    painted = now;
    scene?.draw(t, now);
  }

  /** Everything up to second t has happened. */
  function play(quiet = false) {
    let news = false;
    while (at < film.beats.length && film.beats[at].t <= t) news = beat(film.beats[at++], quiet) || news;
    if (news) draw();
  }

  // --------------------------------------------------------------- the plan ---

  function plan() {
    const s = ui.state, pay = here ? payOff(s, fight) : null, may = pay?.offer;
    const payAct = (kindOf) => (may ? act('Pay them to go away', { id: 'pay', kind: kindOf, cost: pay.cost, off: pay.ok ? '' : `You have ${Math.floor(s.stores.scrap)}.`, onclick: payThem }) : null);
    if (!crew.length) return [el('div.fight-say', el('p.bad', `Nobody is at home to stop them. ${F.wouldTake(s, fight)}`)), null, null, [payAct('main'), act('Let them in', { id: 'let', kind: 'plain', onclick: letIn })]];
    const f = F.forecast(s, fight, pick), spare = here ? idle(s, fight) : null;
    return [
      fight.soft || !here ? el('div.fight-say', el('p', fight.soft ? `${s.raids.count ? '' : 'These are the first raiders. '}Nobody can die in this one.` : fight.story)) : null, // at the Gate the picture has said it
      el(`button.fight-odds.${f.tone}`, { type: 'button', onclick: () => openWhy(() => F.forecast(ui.state, fight, pick), whoText(fight.enemy)) }, bar(f.share, f.tone), el('span', el('b', f.words), el('i', 'Why?')), f.costs.map((x) => el(`small${/die/.test(x) ? '.dies' : ''}`, x))),
      el('div.fight-ways', spare ? el('button.fight-spare', { type: 'button', dataset: { act: 'spare' }, onclick: () => handOut(spare) }, emblem(GEAR[spare.set].pic, 34), el('span', spare.text, el('b', spare.give))) : null, el('div.plans', { role: 'radiogroup', 'aria-label': 'How hard to push' }, PUSHES.map((x) => el(`button.plan${pick === x.id ? '.on' : ''}`, { type: 'button', role: 'radio', 'aria-checked': pick === x.id ? 'true' : 'false', dataset: { plan: x.id }, onclick: () => choosePlan(x.id) },
        el('span.plan-pic', { html: DRAW[x.id] }), el('b', x.name), el('span', x.line))))),
      [act('Fight', { id: 'fight', onclick: () => { audio.play('confirm'); go(pick); } }), payAct('plain')],
    ];
  }

  function choosePlan(id) {
    pick = id; told = { id: fight.id, push: id };
    scene?.setPlan({ push: id });
    audio.play('tap');
    draw();
  }

  /** What nobody carries goes to those who are standing there without it, and they have it in their hands. */
  function handOut({ set, squad }) {
    if (phase !== 'plan' || !choose(give(ui.state, squad, set), { quiet: true })) return;
    scene?.dress(ui.state);
    draw();
  }

  function payThem() {
    if (phase !== 'plan' || !ui.state.fight) return;
    if (choose(payOff(ui.state, fight), { title: 'They took the scrap and went.', line: 'Nobody was hurt.' })) sheet.close();
  }

  /** Nobody is there, so the door is all there is to see: open, and all of them coming in. */
  function letIn() {
    if (phase !== 'plan' || !ui.state.fight) return;
    if (ui.state.fight.push !== PUSH) ui.store.dispatch({ type: 'FIGHT', fight: { push: PUSH }, merge: true });
    res = F.resolve(ui.state, fight, PUSH);
    roll(walkedIn(ui.state, fight));
  }

  // -------------------------------------------------------------- watching it ---

  /** No going back from here: it is written down before the first shot. */
  function go(push) {
    if (phase !== 'plan') return;
    const s = ui.state;
    if (s.fight?.push !== push) ui.store.dispatch({ type: 'FIGHT', fight: { push }, merge: true });
    res = F.resolve(s, fight, push);
    scene?.setPlan({ push });
    roll(F.script(s, fight, res));
    if (s.fight?.pulled == null) return;
    t = s.fight.pulled; play(true); fallBack(); // closed while they were running
  }

  function roll(next) {
    film = next; phase = 'watch'; t = 0; at = 0; say('');
    scene?.setScript(film);
    turns = !crew.length ? 0 : res.won ? Math.max(0, ...film.beats.filter((b) => b.kind === 'foe').map((b) => b.t)) : film.length - RUNS;
    settled = !turns;
    draw();
  }

  /** The words under the picture. There is always room for two lines, so that a new one never moves anything. */
  function say(text) {
    line = text;
    band.firstChild.textContent = !asking ? line : here ? 'They will get in, but fewer of you will be hurt.' : 'You will lose this one, but fewer of you will be hurt.';
  }
  function ask(yes) { asking = yes; say(line); draw(); }

  /** One thing happening. True when there is something new to read. */
  function beat(b, quiet) {
    const sound = (cue) => { if (!quiet) audio.play(cue); };
    if (b.kind === 'shot' || b.kind === 'gun') { sound('shot'); return false; }
    if (b.kind === 'line') { if (b.text !== line) say(b.text); return false; }
    if (b.kind === 'down') { down.set(b.id, b.dead); sound(b.dead ? 'death' : 'hit'); return true; }
    if (b.kind === 'foe') { if (!b.outside) sound('hit'); return false; }
    if (b.kind === 'end') { over = true; return true; }
    return false;
  }

  function watch() {
    const s = ui.state, ids = [...down.keys()].reverse(); // the latest first
    return [
      kept(band), null,
      crew.length ? el('div.fight-row', el('p.fight-up', el('b', String(crew.length - down.size)), ` of ${crew.length}`, el('br'), 'standing'), down.size ? faces(ids.map((id) => crew.find((p) => p.id === id)), s, ids.filter((id) => down.get(id)), FEW, ids[0]) : null) : null,
      asking ? el('div.level-pair', act('Keep fighting', { id: 'stay', kind: 'plain', onclick: () => ask(false) }), act('Pull them back', { id: 'pull', kind: 'bad', onclick: pullBack }))
        : over || settled || res.pulledOut ? el('div.fight-wait')
          : el('div.level-pair', act('Pull them back', { id: 'ask', kind: 'plain', onclick: () => { if (!over && !settled) ask(true); } }), act('Show me the end', { id: 'skip', kind: 'plain', onclick: skip })),
    ];
  }

  /** Straight to how it ends. The same end. */
  function skip() {
    if (over || phase !== 'watch') return;
    t = film.length; play(true); finish();
  }

  /** It is lost from here, and that is written down too. */
  function pullBack() {
    if (over || res.pulledOut) return;
    ui.store.dispatch({ type: 'FIGHT', fight: { pulled: t }, merge: true });
    audio.play('cancel');
    fallBack();
  }
  /** They are seen to run, and then the result. */
  function fallBack() {
    res = F.pullOut(ui.state, fight, res, film, t);
    film = F.pulled(ui.state, fight, res, film, t);
    at = film.beats.findIndex((b) => b.t > t);
    over = false;
    scene?.setScript(film);
    ask(false);
  }

  // -------------------------------------------------------- what came of it ---

  /** The only place a fight changes the silo, and only once. */
  function finish() {
    if (phase === 'end') return;
    phase = 'end';
    const s = ui.state, dead = res.dead.map((id) => s.people[id]).filter(Boolean).map((p) => ({ ...p, dead: true }));
    report = F.settle(s, fight, res);
    if (here && !res.won) {
      const { floors, stop = null, scrap = 0, lines, reason, wish } = report;
      lost = { enemy: fight.enemy, from: fight.from ?? null, stranger, floors, stop, scrap, lines, reason, wish, dead, hurt: res.hurt.filter((id) => !res.dead.includes(id)) };
      ui.game.loop.hold('fight', true); // until they have been seen, and it has been read
      ui.store.dispatch({ type: 'FLAG', flags: { report: lost } }); // before the fight itself goes, which is when all of it is saved
    }
    ui.game.choose({ ok: true, actions: report.actions });
    audio.play(res.won ? 'won' : 'lost');
    sheet.settle();
    draw();
  }

  function outcome() {
    if (here) return res.won ? 'You held the Gate.' : 'They got in.';
    if (res.pulledOut) return 'You pulled them back.';
    return res.won ? (fight.take ? 'You took the silo.' : 'You won.') : 'You were beaten.';
  }

  function end() {
    const s = ui.state, title = el(`div.fight-out${res.won ? '.won' : '.lost'}`, { role: 'status' }, el('h2', outcome()));
    const out = crew.filter((p) => res.hurt.includes(p.id)), they = out.length ? faces(out, s, res.dead, ROW) : null;
    if (lost) return [title, null, they && el('div.fight-lines', they), act('See the silo', { id: 'walk', onclick: () => sheet.close() })];
    const ours = fight.take && res.won && homeCall(s); // a page of its own waits for that
    return [
      title, null,
      el('div.fight-lines', they, report.lines.map((l) => note(l.text, l.tone)),
        res.won && here && stranger ? theirs(fight.from, 'Now you know where they live.', `${getSilo(fight.from).name}. Go and see.`, () => { sheet.close(); openSilo(fight.from); }) : null),
      ours ? act('Go in', { id: 'back', onclick: () => { sheet.close(); openBrought(); } }) : act('Back to the silo', { id: 'back', onclick: () => sheet.close() }),
    ];
  }
}

// ------------------------------------------------------------- they got in ---

/** First they are seen, running down our stair. Then what they did, and what it takes to put it right. */
async function gotIn(report) {
  const { enemy, floors, stop, from, scrap } = report, { tick } = ui.state.clock;
  await new Promise((ok) => startWalk({ who: enemy.id, count: enemy.count, floors, stop, silo: from, scrap }, ok));
  if (ui.state.clock.tick === tick) await openReport(report); // the clock has stood still since, or this is another silo
}

/** What they did, if the app was closed before anybody could read it: `flags.report`, written by finish() above. */
export const unread = ({ flags: { report: r }, silo }) => (r?.enemy && Array.isArray(r.floors) && r.floors.every((n) => silo.rooms[n]) && Array.isArray(r.lines) ? r : null);

/** What is short now and will not be once all of it is mended (`a`): "Until then there is food for 70 and water for 64 of 92." */
function untilThen(s, a) {
  const then = preview(s, a.actions).after, short = needs(s).filter((n) => n.level === 'short' && !n.soon && (n.id === 'power' ? !then.dark : then[n.id] >= n.want)), fed = short.filter((n) => n.id === 'food' || n.id === 'water'), dark = short.find((n) => n.id === 'power');
  const say = [fed.length && `there is ${fed.map((n) => `${n.id} for ${n.have}`).join(' and ')} of ${fed[0].want}`, dark && dark.more.replace(/\.$/, '')].filter(Boolean);
  return say.length ? note(`Until then ${say.join(', and ')}.`, 'bad') : null;
}

/** Settles once the card has been shut. */
export function openReport({ enemy, from, stranger, floors, scrap, lines, reason, wish, dead = [], hurt: who = [] }) {
  return new Promise((ok) => {
    const card = openSheet('after', () => {
      const s = ui.state, a = mendAll(s), left = floors.filter((n) => s.silo.rooms[n]?.wrecked), hurt = who.map((id) => s.people[id]).filter(Boolean), silo = from && getSilo(from);
      const other = lines.filter((l) => !l.is && l.text !== reason && l.text !== wish && !/^They wrecked /.test(l.text)); // the wrecked floors are to be seen here
      const nobody = !Object.values(s.silo.rooms).some((r) => r.type === 'barracks' || r.was?.type === 'barracks'); // then there is one cure for it, and the way there is in the reason
      return [
        head('What they did', `${from ? `Raiders from ${theSilo(from)}` : whoText(enemy)}.`),
        floors.length ? el('div.wrecks', floors.slice(0, WRECKS).map((n) => el('button.wreck', { type: 'button', dataset: { floor: String(n) }, onclick: () => openLevel(n) }, plate(n), strip(s.silo.rooms[n].type, { rank: s.silo.rooms[n].rank, dark: left.includes(n) }), el('b', titleOf(s.silo.rooms[n])), left.includes(n) ? emblem('worn', 24) : emblem('check', 24)))) : null,
        floors.length > WRECKS ? note(`And ${names(floors.slice(WRECKS).map((n) => titleOf(s.silo.rooms[n])))}.`) : null,
        dead.length || hurt.length ? faces([...dead, ...hurt], s, dead.map((p) => p.id), ROW) : null,
        el('div.fight-lines', other.map((l) => note(l.text, l.tone))),
        !reason ? null : nobody ? el('button.theirs', { type: 'button', dataset: { act: 'barracks' }, onclick: () => openPanel('build', { type: 'barracks' }) }, emblem('idea', 34), el('span', el('b', reason), 'Build a Barracks.'), emblem('chevron', 22))
          : el('p.after-why', emblem('idea', 28), el('span', reason)),
        a.cost && a.brings ? note(`Once mended, ${a.brings.replace(/^The /, 'the ')}`) : null,
        a.cost ? untilThen(s, a) : null,
        // Something to want now: what they took is with them, and what would have helped is at the Gate.
        wish && !nobody && !(silo && scrap) ? el('button.theirs', { type: 'button', dataset: { act: 'gate' }, onclick: () => openDoor() }, emblem('shield', 38), el('span', el('b', wish), 'Go to the Gate.'), emblem('chevron', 22)) : null,
        silo && (scrap || stranger) ? theirs(from, scrap && wish ? wish : 'Now you know where they live.', scrap && stranger && wish ? 'Now you know where they live. Go and see.' : 'Go and see.') : null,
        el('div.sheet-foot.after-foot',
          a.cost ? act('Mend everything', { id: 'mend-all', cost: a.cost, off: a.ok ? '' : a.why, onclick: () => { if (choose(mendAll(ui.state), { title: 'Everything is as good as new.', line: a.brings, sound: 'restore' })) closeSheets(true); } }) : null,
          act(a.cost ? 'Later' : 'Back to the silo', { id: 'later', kind: a.cost ? 'plain' : 'main', onclick: () => closeSheets(true) })),
      ];
    }, { label: 'What they did', onClose: () => { ui.store.dispatch({ type: 'FLAG', flags: { report: null } }); ok(); } });
    // It comes up by itself, maybe under a finger: for a moment nothing on it can be pressed, and a tap beside it does not shut it.
    card.settle(); card.still = true; setTimeout(() => { card.still = false; }, BAL.feel.strayMs);
    if (floors.length) above(floors[0]);
  });
}
