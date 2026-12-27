/**
 * goalsView.js — the goal chip on the main screen, the board behind it, and the
 * card that turns up when something is finished.
 *
 * What the goals are is in data/goals.js, how they are measured is in
 * sim/goals.js. Nothing here decides anything; it draws and dispatches.
 */

import { el, button, clear, toast, fmt } from './dom.js';
import * as goals from '../sim/goals.js';
import { CHAPTERS } from '../data/goals.js';
import { fullName } from '../sim/population.js';
import { facePortrait } from '../render/portraits.js';
import { frameCanvas } from '../render/sprites.js';
import * as audio from '../audio/audio.js';

const CHECK_MS = 400;
/** Anything that owns the screen. The card waits until it is gone. */
const BUSY = '#title, .report-wrap, .decision, .battle, .modal-scrim, .goal-board, .panel-host:not([hidden])';

let ctx = null; // { store, game, shell }
let board = null;
let tab = 'goals';
let card = null;
/** Finished things whose card was waved away. The chip still has them. */
const dismissed = new Set();

export function mountGoals(store, game, shell) {
  const chip = document.getElementById('goal-chip');
  if (!chip) return;
  ctx = { store, game, shell };
  chip.addEventListener('click', () => openBoard());
  let last = null;
  const beat = () => {
    if (document.hidden || document.getElementById('title')) return;
    // Things done while the clock is stopped count at once, not next shift.
    store.dispatchAll(goals.check(store.state));
    const now = paintChip(chip, last);
    if (now !== last && board) paintBoard();
    last = now;
    offerCard();
  };
  setInterval(beat, CHECK_MS);
  beat();
}

/** Forget the last silo. Called when a new one starts. */
export function resetGoals() {
  dismissed.clear();
  closeCard();
  closeBoard();
}

/** A copy: the portrait cache hands out one canvas, and it can only hang in one place. */
export function face(citizen, px = 32) {
  const src = facePortrait(citizen, px);
  const node = el('canvas.goal-face', { width: src.width, height: src.height, 'aria-hidden': 'true' });
  node.getContext('2d').drawImage(src, 0, 0);
  return node;
}

const bar = (part, cls = '') => el('div.goal-bar' + cls, el('i', { style: { width: `${Math.round(Math.min(1, part) * 100)}%` } }));
const numbers = (g, unit = '') => `${fmt(g.have)}/${fmt(g.need)}${unit}`;

// ------------------------------------------------------------------ chip ---

function paintChip(chip, last) {
  const state = ctx.store.state;
  if (state.meta.gameOver) {
    chip.hidden = true;
    return 'over';
  }
  const ready = goals.claimable(state);
  const now = goals.current(state);
  const key = JSON.stringify([ready.map((r) => r.key), now?.goal.id, now?.have, now?.need, goals.jobs(state).map((j) => [j.id, j.have])]);
  if (key === last) return key;
  clear(chip);
  chip.hidden = false;
  chip.classList.toggle('ready', ready.length > 0);
  if (ready.length) {
    chip.append(
      el('span.goal-flag', '✓'),
      el('span.goal-name', ready.length > 1 ? `${ready.length} rewards to collect` : ready[0].title),
      el('span.goal-count', 'Claim')
    );
    chip.setAttribute('aria-label', `${ready.length} rewards to collect. Open the goals.`);
  } else if (now) {
    chip.append(
      el('span.goal-flag', '⚑'),
      el('span.goal-name', now.goal.title),
      el('span.goal-count', numbers(now, now.goal.unit)),
      bar(now.part, '.goal-chip-bar')
    );
    chip.setAttribute('aria-label', `Goal: ${now.goal.title}, ${now.have} of ${now.need}. Open the goals.`);
  } else {
    chip.append(el('span.goal-flag', '⚑'), el('span.goal-name', 'Every goal is done'));
  }
  return key;
}

// --------------------------------------------------------------- rewards ---

function rewardChips(reward) {
  const parts = goals.rewardParts(reward);
  if (!parts.length) return null;
  return el('div.goal-reward', parts.map((p) => {
    const art = p.kind === 'resource' ? frameCanvas(`ui_res_${p.key}0`, 2)
      : p.kind === 'gear' ? frameCanvas(`gear_${p.key}`, 1)
        : frameCanvas('ui_nav_population0', 2);
    return el('span.goal-prize', art, el('span', p.kind === 'people' ? p.text : p.kind === 'gear' ? p.text : `${p.n} ${p.key}`));
  }));
}

function claim(item, after) {
  const { store } = ctx;
  store.dispatchAll(goals.claim(store.state, item.key));
  store.flush();
  audio.play(item.kind === 'chapter' ? 'won' : 'complete');
  dismissed.delete(item.key);
  const text = goals.rewardText(item.reward);
  if (text) toast(`Claimed ${text}.`, 'good');
  after?.();
}

// ------------------------------------------------------------- the card ---

const HEADS = { goal: 'Goal reached', chapter: 'Chapter finished', job: 'Job done' };

function offerCard() {
  const state = ctx.store.state;
  const busy = document.querySelector(BUSY) || (state.flags.tutorialStep ?? -1) >= 0 || state.meta.gameOver;
  const next = busy ? null : goals.claimable(state).find((c) => !dismissed.has(c.key));
  if (card && (!next || next.key !== card.key)) closeCard();
  if (!next || card) return;
  showCard(next);
}

function closeCard() {
  card?.node.remove();
  card = null;
}

function showCard(item) {
  const upNext = goals.current(ctx.store.state);
  const node = el(
    `div.goal-card.${item.kind}`,
    { role: 'status' },
    sparks(item.kind === 'chapter' ? 26 : 14),
    el('button.goal-card-x', { type: 'button', 'aria-label': 'Later', onclick: () => { dismissed.add(item.key); closeCard(); } }, '✕'),
    el('div.goal-card-head', HEADS[item.kind]),
    el('div.goal-card-title', item.title),
    item.text ? el('div.goal-card-text', item.text) : null,
    rewardChips(item.reward),
    button(goals.rewardText(item.reward) ? 'Claim' : 'Done', { class: 'primary wide', onclick: () => claim(item, closeCard) }),
    upNext && item.kind !== 'job' ? el('div.goal-card-next', `Next: ${upNext.goal.title}`) : null
  );
  card = { key: item.key, node };
  document.body.append(node);
  audio.play('research');
}

/** Sodium and verdigris, thrown outwards. The stylesheet stills it when asked. */
function sparks(n) {
  return el('div.goal-sparks', { 'aria-hidden': 'true' }, Array.from({ length: n }, (_, i) => {
    const angle = (i / n) * Math.PI * 2;
    const far = 70 + ((i * 37) % 60);
    const node = el(`i.${'abc'[i % 3]}`);
    node.style.setProperty('--x', `${Math.round(Math.cos(angle) * far * 1.5)}px`);
    node.style.setProperty('--y', `${Math.round(Math.sin(angle) * far - 30)}px`);
    node.style.animationDelay = `${(i % 5) * 30}ms`;
    return node;
  }));
}

// ------------------------------------------------------------- the board ---

export function openBoard(which) {
  if (board || !ctx) return;
  if (which) tab = which;
  else if (goals.claimable(ctx.store.state).every((c) => c.kind === 'job') && goals.claimable(ctx.store.state).length) tab = 'jobs';
  else tab = 'goals';
  ctx.game.loop.hold('goals', true);
  board = el('div.goal-board', { role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Goals' });
  document.body.append(board);
  audio.play('panel');
  closeCard();
  paintBoard();
  ctx.store.dispatch({ type: 'FLAG_SET', flags: { goalsSeen: true } });
}

export function closeBoard() {
  if (!board) return;
  board.remove();
  board = null;
  ctx.game.loop.hold('goals', false);
}

const TABS = [['goals', 'Goals'], ['jobs', 'Jobs'], ['records', 'Records']];

function paintBoard() {
  const state = ctx.store.state;
  const kept = board.querySelector('.goal-scroll')?.scrollTop || 0;
  const ready = goals.claimable(state);
  const waiting = { goals: ready.filter((r) => r.kind !== 'job').length, jobs: ready.filter((r) => r.kind === 'job').length };
  clear(board).append(
    el('div.goal-board-head',
      el('div.goal-board-title', 'Goals'),
      el('button.goal-close', { type: 'button', 'aria-label': 'Close', onclick: closeBoard }, '✕')),
    el('div.goal-tabs', { role: 'tablist' }, TABS.map(([id, label]) =>
      el('button.goal-tab' + (tab === id ? '.on' : ''), { type: 'button', role: 'tab', 'aria-selected': String(tab === id), onclick: () => { tab = id; paintBoard(); } },
        label, waiting[id] ? el('span.goal-dot', String(waiting[id])) : null))),
    el('div.goal-scroll', { goals: goalsTab, jobs: jobsTab, records: recordsTab }[tab](state))
  );
  board.querySelector('.goal-scroll').scrollTop = kept;
}

const claimButton = (item) => button('Claim', { class: 'primary goal-claim', onclick: () => claim(item, paintBoard) });

function goalsTab(state) {
  const rows = goals.ladder(state);
  const ready = new Map(goals.claimable(state).map((c) => [c.key, c]));
  const busy = rows.filter((r) => !r.bonus.claimed);
  const past = rows.filter((r) => r.bonus.claimed);
  const next = CHAPTERS[rows.length];
  return [
    ...busy.map((row) => el('section.goal-chapter',
      el('div.goal-chapter-k', `Chapter ${row.number} of ${CHAPTERS.length}`),
      el('div.goal-chapter-title', row.chapter.title),
      el('div.goal-chapter-text', row.chapter.text),
      row.goals.map((g) => goalRow(g, ready.get(g.goal.id))),
      bonusRow(row, ready.get(row.bonus.key)))),
    next ? el('div.goal-locked', el('b', `Chapter ${rows.length + 1}: ${next.title}`), 'Opens when one goal is left in the chapter before it.') : null,
    past.length ? el('div.goal-past', past.map((r) => el('div', `✓ Chapter ${r.number}: ${r.chapter.title}`))) : null,
  ];
}

function goalRow(g, item) {
  const { goal } = g;
  return el('div.goal-row' + (g.done ? '.done' : ''),
    el('div.goal-row-top', el('span.goal-row-title', goal.title), el('span.goal-row-n', g.claimed ? '✓' : numbers(g, goal.unit))),
    g.claimed ? null : bar(g.part),
    g.done ? null : el('div.goal-row-hint', goal.hint),
    g.claimed ? null : rewardChips(goal.reward),
    item ? claimButton(item) : null,
    !g.done && goal.go ? button('Take me there', { class: 'goal-go', onclick: () => go(goal.go) }) : null);
}

function bonusRow(row, item) {
  const { bonus } = row.chapter;
  return el('div.goal-row.bonus' + (row.bonus.done ? '.done' : ''),
    el('div.goal-row-top', el('span.goal-row-title', 'When the chapter is finished')),
    el('div.goal-row-hint', bonus.text),
    rewardChips(bonus),
    item ? claimButton(item) : null);
}

/** Close the board and open the panel, or say why it is shut. */
function go(panelId) {
  const { shell, store } = ctx;
  const why = shell.panels.get(panelId)?.locked?.(store.state);
  if (why) return toast(why);
  closeBoard();
  shell.open(panelId);
}

function jobsTab(state) {
  const { store } = ctx;
  const ready = new Map(goals.claimable(state).map((c) => [c.key, c]));
  const list = goals.jobs(state);
  return [
    el('div.goal-note', goals.silosAsk(state)
      ? 'Small favours, for your people and for other silos. Leave any of them and nothing happens.'
      : 'Small favours your people ask for. Leave any of them and nothing happens.'),
    ...list.map((job) => {
      const asker = state.citizens[job.citizenId];
      const who = asker ? face(asker) : frameCanvas('ui_nav_radio0', 2);
      return el('section.goal-job' + (job.done ? '.done' : ''),
        el('div.goal-job-who', who, el('div',
          el('div.goal-job-name', job.siloId ? `${job.asker}, by radio` : job.asker),
          el('div.goal-job-says', job.text))),
        el('div.goal-row-top', el('span.goal-row-title', job.title), el('span.goal-row-n', job.done ? '✓' : numbers(job))),
        job.done ? null : bar(job.part),
        rewardChips(job.pay),
        ready.has(job.id) ? claimButton(ready.get(job.id)) : el('div.goal-job-foot',
          el('span.goal-job-left', job.daysLeft <= 1 ? 'Last day' : `${job.daysLeft} days left`),
          button('No thanks', { class: 'ghost', onclick: () => { store.dispatchAll(goals.drop(store.state, job.id)); paintBoard(); } }),
          job.send ? button(`Send ${job.need}`, {
            class: 'primary', disabled: job.have < job.need,
            onclick: () => { store.dispatchAll(goals.send(store.state, job.id)); paintBoard(); },
          }) : null));
    }),
    list.length ? null : el('div.empty', 'Nobody is asking for anything today. Look again tomorrow.'),
  ];
}

function recordsTab(state) {
  const oldest = goals.longestServing(state);
  return [
    ...goals.records(state).map((r) => el('div.goal-record',
      el('div.goal-medals', { 'aria-label': `${r.medals} of ${r.steps.length} medals` }, r.steps.map((_, i) => el('i' + (i < r.medals ? `.m${i + 1}` : '')))),
      el('div.goal-record-main', el('div.goal-row-title', r.title), el('div.goal-row-hint', r.next ? `Next medal at ${r.next}` : 'Every medal earned')),
      el('div.goal-record-n', fmt(r.value)))),
    oldest ? el('div.goal-record',
      face(oldest.citizen),
      el('div.goal-record-main', el('div.goal-row-title', 'Longest serving'),
        el('div.goal-row-hint', `${fullName(oldest.citizen)}, ${Math.floor(oldest.citizen.age)}. ${oldest.since ? `Here since day ${oldest.since}.` : 'Here before you were.'}`)),
      el('div.goal-record-n', `${oldest.days}d`)) : null,
  ];
}

export default { mountGoals, openBoard, closeBoard, resetGoals };
