/**
 * fightView.js: a fight. Choose how, watch it, read what came of it.
 *
 * It waits in `state.fight`. The plan is written down the moment Fight is
 * pressed, and sim/fights.js always gives the same answer to the same plan, so
 * closing the game in the middle brings back the same fight and never a second
 * throw of the dice. What it did to the silo is done once, as the result shows.
 */
import { PLACES, TACTICS, KINDS, getEnemy } from '../data/enemies.js';
import { getSilo } from '../data/silos.js';
import { forecast, resolve, script, pullOut, settle, payOff, getIn, haulWords } from '../sim/fights.js';
import { BattleScene } from '../render/battleScene.js';
import * as audio from '../audio/audio.js';
import { el, openSheet, closeSheets, act, faceOf, note } from './kit.js';
import { ui, choose } from './ctx.js';
import { signed } from './words.js';

const RETREAT = 1.3; // seconds they are seen running, once they are pulled back
const FACES = 14; // two rows of them under the plans, and a number for the rest
const LINGER = 0.9; // the look at the field before the result comes up

let open = null; // the promise of the one on the screen

/** Settles once the player is back at the silo. */
export function openFight() {
  if (open) return open;
  if (!ui.state.fight) return Promise.resolve();
  closeSheets(true);
  open = new Promise(begin).finally(() => { open = null; });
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
  if (f.where === 'door') return 'At the Gate';
  if (f.where === 'level') return `Level ${f.floor}`;
  return f.from ? getSilo(f.from).name : PLACES[f.place].name;
}
function hurtText([lo, hi]) {
  if (!hi) return 'Nobody hurt.';
  if (!lo) return hi === 1 ? 'Maybe 1 hurt.' : `Up to ${hi} hurt.`;
  return lo === hi ? `${hi} hurt.` : `${lo} ${hi === lo + 1 ? 'or' : 'to'} ${hi} hurt.`;
}
/** What they carry off if nobody stops them. */
function wouldTake(state, fight) {
  const add = getIn(state, fight).actions.find((a) => a.type === 'STORES')?.add || {};
  return haulWords(Object.fromEntries(Object.entries(add).map(([k, n]) => [k, -n])));
}

/** Each plan as a little drawing: us on the left, them on the right. */
const DRAW = (() => {
  const dot = (x, y, r = 3.6) => `<circle cx="${x}" cy="${y}" r="${r}" fill="#e2603f" stroke="#2b1a24" stroke-width="1.6"/>`;
  const us = (x, y) => `<circle cx="${x}" cy="${y}" r="4.2" fill="#8fd8b4" stroke="#2b1a24" stroke-width="1.6"/>`;
  const shot = (d) => `<path d="${d}" fill="none" stroke="#ffc862" stroke-width="2.6" stroke-linecap="round" stroke-dasharray="1 5"/>`;
  const svg = (inside) => `<svg viewBox="0 0 64 44" width="64" height="44" aria-hidden="true">${inside}</svg>`;
  return {
    crossfire: svg(shot('M13 9L46 17') + shot('M13 35L46 27') + shot('M13 9L46 31') + shot('M13 35L46 13') + us(8, 8) + us(8, 36) + dot(48, 10) + dot(56, 17) + dot(48, 22) + dot(57, 28) + dot(48, 34)),
    focus: svg(shot('M14 8L42 20') + shot('M14 22L40 22') + shot('M14 36L42 24') + us(8, 7) + us(8, 22) + us(8, 37) + dot(50, 22, 9)),
    hold: svg('<path d="M22 6v32" stroke="#efe2c4" stroke-width="6" stroke-linecap="round"/><path d="M22 6v32" stroke="#a77b45" stroke-width="3" stroke-linecap="round"/>' + us(12, 10) + us(12, 22) + us(12, 34) + shot('M29 14H44') + shot('M29 30H44') + dot(51, 14) + dot(51, 30)),
  };
})();

function begin(done) {
  const fight = ui.state.fight, crew = fight.who.map((id) => ui.state.people[id]).filter(Boolean);
  const calm = !!ui.state.settings.reducedMotion, down = new Map(); // who has gone down so far: id -> did they die
  let phase = 'plan', pick = null; // the plan being looked at
  let res = null, odds = null, film = null, report = null;
  let line = '', beaten = 0, asking = false, over = false; // while it is being watched
  let scene = null, raf = 0, t = 0, last = 0, at = 0, share = null;

  const canvas = el('canvas.fight-canvas', { 'aria-hidden': 'true' });
  const stage = el('div.fight-stage', { dataset: { shows: `fight ${fight.id}` } }, canvas,
    el('div.fight-name', el('span', whereText(fight)), el('h2', whoText(fight.enemy))));

  // Always five parts, so that one changing leaves the others alone. A button
  // that was swapped for its twin under a finger would never hear the tap.
  const nothing = () => el('div.fight-none');
  const parts = { plan, watch, end };
  const sheet = openSheet('fight', () => {
    const [say, tug, middle, foot] = parts[phase]();
    return [stage.isConnected ? el('div.fight-stage', { dataset: { shows: stage.dataset.shows } }) : stage, say || nothing(), tug || nothing(), middle || nothing(), el('div.fight-foot', foot)];
  }, { full: true, still: true, label: 'A fight', onClose: () => { cancelAnimationFrame(raf); root.classList.remove('fighting'); done(); } });
  const root = sheet.node.parentNode;
  root.classList.add('fighting');
  sheet.node.dataset.phase = phase;

  scene = new BattleScene(canvas, { place: fight.place, memberIds: fight.who, enemy: { ...fight.enemy, human: getEnemy(fight.enemy.id).human }, battleId: fight.id }, { state: ui.state, members: crew, plan: { tactic: fight.tactic || 'hold' }, reducedMotion: calm });
  raf = requestAnimationFrame(frame);
  // The game was closed in the middle of this one: the plan is already made.
  if (fight.tactic && crew.length) go(fight.tactic);
  else audio.play(fight.where === 'door' ? 'alarm' : 'alert');

  /** Show it again, with the bar running from where it was to where it is. */
  function draw() {
    sheet.node.dataset.phase = phase;
    sheet.refresh();
    const fill = sheet.body.querySelector('.tug-bar i'), was = share;
    share = fill ? fill.style.width : null;
    if (fill && was && was !== share && !calm) fill.animate?.([{ width: was }, { width: share }], { duration: 380, easing: 'ease-out' });
  }

  function frame(now) {
    if (!canvas.isConnected) return;
    raf = requestAnimationFrame(frame); // first: whatever goes wrong in the picture, the fight has to end
    const dt = Math.min(0.05, last ? (now - last) / 1000 : 0); // a late frame loses time and never skips the fight
    last = now;
    if (phase === 'watch' && !asking) {
      t += dt;
      let news = false;
      while (at < film.beats.length && film.beats[at].t <= t) news = beat(film.beats[at++]) || news;
      if (news) draw();
      if (over && t > film.length + (calm ? 0 : LINGER)) finish();
    } else if (phase === 'end') t += dt; // they are still cheering
    scene.draw(t, now);
  }

  /** Us and them as two numbers and one bar. */
  function tugOf(us, them, under = null, more = 0) {
    return el('div.tug',
      el('span.tug-us', el('b', String(us)), el('span', 'You', more > 0 ? el('i', ` ${signed(more)} for this plan`) : null)),
      el('span.tug-them', el('b', String(them)), el('span', 'Them')),
      el('div.tug-bar', { role: 'presentation' }, el('i', { style: { width: `${us + them ? Math.round((us / (us + them)) * 100) : 50}%` } })), under);
  }

  // --------------------------------------------------------------- the plan ---

  function plan() {
    const s = ui.state, kind = KINDS[getEnemy(fight.enemy.id).kind], say = el('div.fight-say', el('p', fight.story));
    const pay = fight.where === 'door' ? payOff(s, fight) : null;
    const payAct = (kindOf) => act(`Pay them ${pay.cost} scrap to go away`, { id: 'pay', kind: kindOf, off: pay.why, onclick: payThem });
    if (!crew.length) {
      say.append(el('p.bad', `Nobody is at home to stop them. They will take ${wouldTake(s, fight)}${fight.soft ? '' : ' and wreck a level'}.`));
      return [say, null, null, [payAct('main'), act('Let them in', { id: 'let', kind: 'plain', onclick: letIn })]];
    }
    say.append(el('p.dim', fight.enemy.count === 1 ? 'There is only one, and it is hard to hurt.' : kind.line));
    const f = forecast(s, fight, pick || 'hold'), chosen = !!pick;
    return [
      say,
      tugOf(f.us, f.them, chosen ? el(`p.tug-odds.${f.tone}`, el('b', f.words), ` ${hurtText(f.hurt)}`) : el('p.tug-odds', 'How will you fight them?'), chosen ? f.us - f.base : 0),
      el('div.plans', { role: 'radiogroup', 'aria-label': 'How to fight' }, TACTICS.map((x) => el(`button.plan${pick === x.id ? '.on' : ''}`, { type: 'button', role: 'radio', 'aria-checked': pick === x.id ? 'true' : 'false', dataset: { plan: x.id }, onclick: () => choosePlan(x.id) },
        el('span.plan-pic', { html: DRAW[x.id] }), el('span', el('b', x.name), el('span', x.line))))),
      [el('div.fight-crew', crew.slice(0, FACES).map((p) => faceOf(p, s)), crew.length > FACES ? el('b', `+${crew.length - FACES}`) : null),
        fight.soft ? note('These are the first raiders. Nobody can die in this one.', 'good') : null,
        act('Fight', { id: 'fight', off: chosen ? '' : 'Pick a plan first.', onclick: () => { audio.play('confirm'); go(pick); } }),
        pay ? payAct('plain') : null],
    ];
  }

  function choosePlan(id) {
    pick = id;
    scene.setPlan({ tactic: id });
    audio.play('tap');
    draw();
  }

  function payThem() {
    if (choose(payOff(ui.state, fight), { title: 'They took the scrap and went.', line: 'Nobody was hurt.' })) sheet.close();
  }

  function letIn() {
    res = resolve(ui.state, fight, 'hold');
    finish();
  }

  // -------------------------------------------------------------- watching it ---

  /** No going back from here: the plan is kept before the first shot. */
  function go(tactic) {
    if (phase !== 'plan') return;
    const s = ui.state;
    if (s.fight?.tactic !== tactic) ui.store.dispatch({ type: 'FIGHT', fight: { tactic }, merge: true });
    odds = forecast(s, fight, tactic);
    res = resolve(s, fight, tactic);
    film = script(s, fight, res);
    scene.setPlan({ tactic });
    scene.setScript(film);
    phase = 'watch'; line = fight.story; t = 0; at = 0;
    draw();
  }

  /** One thing happening. True when there is something new to read. */
  function beat(b) {
    if (b.kind === 'shot') { audio.play('shot'); return false; }
    if (b.kind === 'line') line = b.text;
    if (b.kind === 'down') { down.set(b.id, b.dead); audio.play(b.dead ? 'death' : 'hit'); }
    if (b.kind === 'foe') { beaten++; audio.play('hit'); }
    if (b.kind === 'end') { over = true; asking = false; }
    return true;
  }

  function watch() {
    const s = ui.state, us = Math.round(odds.us * (1 - down.size / crew.length)), them = Math.round(odds.them * (1 - beaten / film.foes));
    return [
      el('div.fight-say', { role: 'status' }, el('p', line)),
      tugOf(us, them),
      el(`div.fight-crew.big${crew.length > 10 ? '.many' : ''}`, crew.map((p) => el(`span.one${down.has(p.id) ? (down.get(p.id) ? '.dead' : '.down') : ''}`, faceOf(p, s), el('b', p.firstName)))),
      over || res.pulledOut ? el('div.fight-wait') : asking
        ? [note(fight.where === 'door' ? 'They will get in, but fewer of you will be hurt.' : 'You will lose this one, but fewer of you will be hurt.', 'close'),
          act('Yes, pull them back', { id: 'pull', kind: 'bad', onclick: pullBack }), act('Keep fighting', { id: 'stay', kind: 'plain', onclick: () => { asking = false; draw(); } })]
        : act('Pull them back', { id: 'ask', kind: 'plain', onclick: () => { if (over) return; asking = true; draw(); } }),
    ];
  }

  /** It is lost from here. They are seen to run, and then the result. */
  function pullBack() {
    if (over) return;
    res = pullOut(ui.state, fight, res, film, t);
    const seen = film.beats.filter((b) => b.t <= t), late = res.hurt.filter((id) => !down.has(id));
    film = { ...film, length: t + RETREAT, beats: [...seen, ...late.map((id, i) => ({ t: t + 0.15 + 0.2 * i, kind: 'down', id, dead: false })), { t: t + 0.2, kind: 'line', text: 'Back. Everybody back.' }, { t: t + RETREAT, kind: 'end' }].sort((a, b) => a.t - b.t) };
    at = seen.length;
    asking = false; over = false;
    scene.setScript(film);
    audio.play('cancel');
    draw();
  }

  // -------------------------------------------------------- what came of it ---

  /** The only place a fight changes the silo, and only once. */
  function finish() {
    if (phase === 'end') return;
    phase = 'end';
    report = settle(ui.state, fight, res);
    ui.game.choose({ ok: true, actions: report.actions });
    audio.play(res.won ? 'won' : 'lost');
    sheet.settle();
    draw();
  }

  function outcome() {
    if (fight.where === 'door') return res.won ? 'You held the Gate' : 'They got in';
    if (res.pulledOut) return 'You pulled them back';
    if (fight.where === 'level') return res.won ? 'They are gone' : 'They are still there';
    return res.won ? (fight.take ? 'You took the silo' : 'You won') : 'You were beaten';
  }

  function end() {
    const s = ui.state, out = crew.filter((p) => res.hurt.includes(p.id));
    return [
      el(`div.fight-out${res.won ? '.won' : '.lost'}`, { role: 'status' }, el('h2', outcome())),
      null,
      // With nobody at home there was no fight, so "Nobody was hurt" would be about no one.
      el('div.fight-lines', report.lines.filter((l) => crew.length || l.tone !== 'good').map((l) => note(l.text, l.tone)),
        out.length ? el(`div.fight-crew.big${out.length > 10 ? '.many' : ''}`, out.map((p) => el(`span.one${res.dead.includes(p.id) ? '.dead' : '.down'}`, faceOf(p, s), el('b', p.firstName)))) : null),
      act('Back to the silo', { id: 'back', onclick: () => sheet.close() }),
    ];
  }
}
