/**
 * levelSheet.js — standing in front of a sealed door, and in front of a row of
 * people who are asleep.
 *
 * Both are the same shape: what is there, what it costs, and a button. The
 * builders' plan is shown before the seal is cut because it is a plan and not
 * a surprise; what is *not* on it (who is down there, what was left on the
 * shelves) is said to be unknown, and is.
 */

import { BAL } from '../config/balance.js';
import { getRoom } from '../data/rooms.js';
import { manifestFor, sectionFor } from '../data/sections.js';
import { canExcavate, startExcavation, excavationCost, nextFloorToExcavate, describeCost, repairCost } from '../sim/build.js';
import { tierForFloor } from '../sim/research.js';
import { getResearch } from '../data/research.js';
import { canWake, wake, sleeping } from '../sim/sleepers.js';
import { employmentSummary } from '../sim/jobs.js';
import { frameCanvas } from '../render/sprites.js';
import { el, modal, button } from './dom.js';

export function openLevelSheet(store, shell, n) {
  const state = store.state;
  const next = nextFloorToExcavate(state);
  const section = sectionFor(n);
  const rooms = manifestFor(n);
  const body = el('div.sheet');

  body.appendChild(el('div.sheet-lede', `${section?.name || 'A level'}. ${section?.blurb || ''}`));
  body.appendChild(el('div.sheet-label', 'On the plan'));
  // The level as a picture, and then the level as a list. One strip doing both
  // broke "Cafeteria" across two lines on a phone.
  const strip = el('div.plan-strip', { 'aria-hidden': 'true' });
  const list = el('div.sheet-facts.plan-list');
  let slot = 0;
  let spare = 0;
  const bare = () => { spare++; strip.appendChild(el('div.plan-room.bare', el('div.plan-art'))); };
  for (const r of rooms) {
    for (; slot < r.slot; slot++) bare();
    const def = getRoom(r.type);
    const fix = repairCost({ ...r, width: r.width }, BAL.silo.condition.start - r.condition);
    strip.appendChild(el('div.plan-room', { style: { gridColumn: `span ${r.width}` } },
      el('div.plan-art', frameCanvas(`room_${r.type}`, 2))));
    list.appendChild(fact(def?.name || r.type, `${fix.scrap || 0} scrap to light`));
    slot = r.slot + r.width;
  }
  for (; slot < BAL.silo.slotsPerFloor; slot++) bare();
  if (spare) list.appendChild(fact(spare === 1 ? 'A bare bay' : `${spare} bare bays`, 'build what you like', 'good'));
  body.appendChild(strip);
  body.appendChild(list);

  let handle = null;
  const actions = [button('Not yet', { class: 'ghost', onclick: () => handle?.close() })];
  if (n === next) {
    const check = canExcavate(state);
    const cost = check.cost || excavationCost(state);
    body.appendChild(el('div.sheet-note', 'What was left on the shelves, and who was left in the berths, is not on the plan.'));
    if (check.needsResearch) {
      body.appendChild(el('div.sheet-warn', `The ${tierForFloor(n).name} need ${getResearch(check.needsResearch)?.name || 'research'} first.`));
    } else if (!check.ok) body.appendChild(el('div.sheet-warn', check.reason));
    actions.push(button(`Cut the seal · ${describeCost(cost)}`, {
      class: 'primary', disabled: !check.ok,
      onclick: () => {
        store.dispatchAll(startExcavation(store.state));
        handle?.close();
        shell.onFocusFloor?.(n);
      },
    }));
  } else {
    body.appendChild(el('div.sheet-note', `There ${n - next === 1 ? 'is one sealed level' : `are ${n - next} sealed levels`} between you and this one.`));
  }
  handle = modal({ title: `Level ${n}`, body, actions });
  return handle;
}

export function openWakeSheet(store, shell, n) {
  const state = store.state;
  const count = sleeping(state, n);
  if (!count) return null;
  const check = canWake(state, n);
  const jobs = employmentSummary(state);
  const perDay = Math.round(count * BAL.resources.perCitizen.foodPerDay);
  const food = Math.floor(state.resources.food || 0);
  const airCap = Math.floor(state.air.capacity || 0);
  const people = state.citizenIds.length;

  const pods = el('div.pods', ...Array.from({ length: count }, () => el('i')));
  const body = el('div.sheet',
    pods,
    el('div.sheet-lede',
      `${count === 1 ? 'One person' : `${count} people`}, forty years under, hearts going about once a minute. ` +
      'Asleep they cost you nothing. Awake they eat, they breathe, and they work.'),
    el('div.sheet-facts',
      fact('To wake them', describeCost(check.cost || {})),
      fact('Empty posts', String(jobs.open), jobs.open > 0 ? 'good' : ''),
      fact('Air', `${people + count} of ${airCap || '—'}`, airCap && people + count > airCap ? 'bad' : ''),
      fact('Food', `${food}, −${perDay} a day`)),
  );
  if (!check.ok) body.appendChild(el('div.sheet-warn', check.reason));

  let handle = null;
  handle = modal({
    title: `Asleep on level ${n}`,
    body,
    actions: [
      button('Let them sleep', { class: 'ghost', onclick: () => handle?.close() }),
      button(count === 1 ? 'Wake them' : `Wake all ${count}`, {
        class: 'primary', disabled: !check.ok,
        onclick: () => {
          handle?.close();
          shell.doWake(n);
        },
      }),
    ],
  });
  return handle;
}

function fact(k, v, cls = '') {
  return el('div.fact', el('span.fact-k', k), el('span.fact-v.mono' + (cls ? `.${cls}` : ''), v));
}

export default openLevelSheet;
