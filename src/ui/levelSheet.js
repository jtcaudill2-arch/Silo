/**
 * levelSheet.js — standing in front of a sealed door, and in front of a row of
 * people who are asleep. What is there, what it costs, and a button.
 */

import { BAL } from '../config/balance.js';
import { getRoom } from '../data/rooms.js';
import { manifestFor, sectionFor } from '../data/sections.js';
import { canExcavate, startExcavation, excavationCost, nextFloorToExcavate, describeCost, repairCost } from '../sim/build.js';
import { canWake, peopleAsleep, wake } from '../sim/sleepers.js';
import { readEnvironment } from '../sim/population.js';
import { employmentSummary } from '../sim/jobs.js';
import { roomPicture } from './pictures.js';
import { face } from './face.js';
import { el, modal, button, toast } from './dom.js';

const fact = (k, v, cls = '') => el('div.fact', el('span.fact-k', k), el('span.fact-v' + (cls ? `.${cls}` : ''), v));

/** The builders' plan of a level that is still sealed, and the price of its door. */
export function openLevelSheet(store, shell, n) {
  const state = store.state;
  const next = nextFloorToExcavate(state);
  const W = BAL.silo.slotsPerFloor;
  const rooms = manifestFor(n);
  const bays = Array.from({ length: W }, () => null);
  for (const r of rooms) for (let i = 0; i < r.width; i++) bays[r.slot + i] = r;

  const strip = el('div.plan-strip', { 'aria-hidden': 'true' });
  for (let s = 0; s < W; s += bays[s]?.width || 1) {
    const r = bays[s];
    strip.appendChild(r
      ? el('div.plan-room', { style: { gridColumn: `span ${r.width}` } }, roomPicture(r.type, { w: 62 * r.width, h: 50, width: r.width, dark: true }))
      : el('div.plan-room.bare'));
  }
  const spare = bays.filter((b) => !b).length;
  const list = el('div.facts',
    rooms.map((r) => fact(getRoom(r.type).name, `${repairCost(r, BAL.silo.condition.start - r.condition).scrap || 0} scrap to restore`)),
    spare ? fact(spare === 1 ? 'One bare bay' : `${spare} bare bays`, 'build what you like', 'good') : null);
  const body = el('div.sheet', el('div.sheet-lede', `Part of the ${sectionFor(n)?.name || 'silo'}. The builders’ plan says:`), strip, list);

  let handle = null;
  const actions = [button('Not yet', { class: 'ghost', onclick: () => handle.close() })];
  if (n === next && !state.silo.excavating) {
    const check = canExcavate(state);
    body.appendChild(el('div.sheet-note', 'The plan does not say what was left on the shelves, or who is still down there.'));
    if (!check.ok) body.appendChild(el('div.sheet-warn', check.reason));
    actions.push(button(`Open it: ${describeCost(check.cost || excavationCost(state))}`, {
      class: 'primary', disabled: !check.ok,
      onclick: () => {
        handle.close();
        store.dispatchAll(startExcavation(store.state));
        shell.onFocusFloor?.(n);
      },
    }));
  } else if (n !== state.silo.excavating?.floor) {
    body.appendChild(el('div.sheet-note', n - next === 1 ? 'Level ' + next + ' has to be opened first.' : `Levels ${next} to ${n - 1} have to be opened first.`));
  }
  handle = modal({ title: `Level ${n}`, body, actions });
  return handle;
}

/** The people asleep on a level: who they are, and what waking them would mean today. */
export function openWakeSheet(store, n, onWoken) {
  const state = store.state;
  const check = canWake(state, n);
  const { count } = check;
  if (!count) return null;
  const people = state.citizenIds.length + count;
  const air = Math.floor(state.air.capacity || 0);
  const beds = readEnvironment(state).housingFree - count;
  const food = Math.round(count * BAL.resources.perCitizen.foodPerDay);
  const posts = employmentSummary(state).open;
  const body = el('div.sheet',
    el('div.berths', peopleAsleep(state, n).map((c) => el('div.berth', face(c, state, 'berth-face')))),
    el('div.sheet-lede', `${count} people, asleep for forty years. Asleep they need nothing. Awake they eat, breathe and work.`),
    el('div.facts',
      fact('To wake them', describeCost(check.cost)),
      fact('Every day after', `${food} food`),
      fact('Empty posts', String(posts), posts > 0 ? 'good' : ''),
      fact('Beds', beds >= 0 ? 'enough' : `${-beds} short`, beds >= 0 ? 'good' : 'bad'),
      fact('Air', air ? `${people} people of ${air}` : 'enough', air && people > air ? 'bad' : 'good')),
    check.ok ? null : el('div.sheet-warn', check.reason));
  const handle = modal({
    title: `Asleep on level ${n}`,
    body,
    actions: [
      button('Let them sleep', { class: 'ghost', onclick: () => handle.close() }),
      button(`Wake all ${count}`, {
        class: 'primary', disabled: !check.ok,
        onclick: () => {
          handle.close();
          store.dispatchAll(wake(store.state, n));
          onWoken?.(count);
          toast(`${count} people are awake.`, 'good');
        },
      }),
    ],
  });
  return handle;
}

export default openLevelSheet;
