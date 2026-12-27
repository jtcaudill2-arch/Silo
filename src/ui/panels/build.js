/**
 * build.js — the Levels panel: the building, and what to do about it next.
 *
 * One sealed level to open, then the dark rooms worth switching on, then the
 * empty bays, then rooms the silo could do without. Choosing what a bay should
 * be is the refit sheet's job (ui/refitView.js).
 */

import { BAL } from '../../config/balance.js';
import { getRoom } from '../../data/rooms.js';
import { sectionFor, manifestFor } from '../../data/sections.js';
import {
  excavationCost, canExcavate, startExcavation, nextFloorToExcavate, canRestore, restore, siteAt,
} from '../../sim/build.js';
import { forecastRestore, reading, worthOf, worthRefitting } from '../../sim/forecast.js';
import { powerPicture } from '../../sim/economy.js';
import { employableCitizens } from '../../sim/jobs.js';
import { occupantsOf } from '../../sim/occupied.js';
import { el, button, sectionLabel, toast, meter, emblem } from '../dom.js';
import { bays, changeLines, costText, floorStrip, name, neighbourLines, powerLine, shifts, thumb, useOf } from '../cityParts.js';
import { openRefit } from '../refitView.js';

const SHOWN = 6; // dark rooms listed before "Show all"
let showAll = false;

export const buildPanel = {
  id: 'build',
  title: 'Levels',
  nav: 'Levels',
  subtitle: (s) => `${s.silo.floors.filter((f) => f.excavated).length} of ${BAL.silo.totalFloors} open`,

  render(state, shell) {
    const dark = darkRooms(state);
    const short = sparePower(state) < 0;
    return el(
      'div.panel-body.city-levels',
      nextLevel(state, shell),
      standing(state),
      // Short of power, a dark room only makes it worse: the way out goes first.
      short ? spareSection(state, shell) : null,
      darkSection(state, shell, dark),
      emptySection(state, shell),
      short ? null : spareSection(state, shell)
    );
  },
};

/** The next seal: what is behind it, what it costs, one button. */
function nextLevel(state, shell) {
  const dig = state.silo.excavating;
  const n = dig ? dig.floor : nextFloorToExcavate(state);
  if (n == null) {
    const why = canExcavate(state).reason;
    return el('section.city-level', el('div.city-level-name', 'No more levels to open'), el('div.city-fine', why));
  }
  const rooms = manifestFor(n).map((r, i) => ({ ...r, id: `next${i}`, floor: n, found: true }));
  const cost = { ...excavationCost(state) };
  delete cost.labor;
  const check = canExcavate(state);
  const left = dig ? Math.max(0, dig.untilCycle - state.clock.cycle) : 0;
  return el(
    'section.city-level',
    el('div.city-level-name', `Level ${n}`, el('small', ` ${sectionFor(n)?.name || ''}`)),
    floorStrip(state, n, { rooms }),
    el('div.city-level-rooms', countRooms(rooms)),
    dig
      ? el('div.city-dig', el('div', `Opening it now. ${shifts(Math.max(1, left))} left.`), meter(digDone(state, dig, left), 100))
      : el(
        'button.btn.primary.city-go', {
          type: 'button',
          disabled: !check.ok,
          onclick: () => {
            const actions = startExcavation(shell.store.state);
            if (!actions.length) return;
            shell.store.dispatchAll(actions);
            toast(`The crew is opening level ${n}.`);
            shell.renderPanel(true);
          },
        },
        el('span.city-go-main', `Open level ${n}`),
        ' ', el('span.city-go-sub', check.ok ? costText(cost) : check.reason)
      )
  );
}

/** Share of the dig done. A save from before the start was kept counts from now. */
function digDone(state, dig, left) {
  return 100 * (1 - left / Math.max(1, dig.untilCycle - (dig.sinceCycle ?? state.clock.cycle)));
}

/** "Air Filtration, 2 Water Reclaimers" read off the plan. */
function countRooms(rooms) {
  const width = new Map();
  for (const r of rooms) width.set(r.type, (width.get(r.type) || 0) + r.width);
  return [...width].map(([type, w]) => `${getRoom(type)?.name || type} ×${w}`).join(', ');
}

function sparePower(state) {
  const plant = powerPicture(state);
  return Math.floor(plant.capacity) - Math.ceil(plant.demand); // as the top bar has it
}

/** The two things that decide whether anything below is worth doing. */
function standing(state) {
  const free = employableCitizens(state).filter((c) => !c.job).length;
  const power = sparePower(state);
  return el(
    'div.city-standing',
    el('span', emblem('people', 24), el('b', String(free)), free === 1 ? ' person free' : ' people free'),
    el('span' + (power < 0 ? '.bad' : ''), emblem(power < 0 ? 'no_power' : 'power', 24), el('b', String(Math.abs(power))), power < 0 ? ' power short' : ' power spare')
  );
}

// ----------------------------------------------------------- dark rooms ---

// Ranking runs a shift of the economy per room, so it is kept until something
// that could change the answer does.
const kept = new Map();
function keep(what, state, work) {
  const rooms = Object.values(state.silo.rooms);
  const key = [state.meta?.seed, state.clock.cycle, state.silo.nextRoomId, state.citizenIds.length,
    ...rooms.map((r) => `${r.id}${r.type}${r.width}${r.level}${r.found ? 'd' : ''}${r.staff.length}`)].join('|');
  if (kept.get(what)?.key !== key) kept.set(what, { key, value: work() });
  return kept.get(what).value;
}

const darkRooms = (state) => keep('dark', state, () => {
  const before = reading(state);
  return Object.values(state.silo.rooms)
    .filter((r) => r.found && !occupantsOf(state, r.floor))
    .map((r) => {
      const f = forecastRestore(state, r.id, { before });
      const price = Object.entries(f.check.cost || {}).reduce((n, [k, v]) => n + v * (k === 'scrap' ? 1 : 4), 0);
      return { id: r.id, f, price, worth: worthOf(state, f) - price * BAL.city.perScrap };
    })
    // Useful first and, among those, the cheapest. The rest by how little use they are.
    .sort((a, b) => (b.worth > 0) - (a.worth > 0) || (a.worth > 0 ? a.price - b.price : b.worth - a.worth));
});

function darkSection(state, shell, list) {
  if (!list.length) return null;
  const shown = showAll ? list : list.slice(0, SHOWN);
  return el(
    'section',
    sectionLabel(`Dark rooms · ${list.length}`),
    shown.map(({ id, f }) => {
      const room = state.silo.rooms[id];
      const check = canRestore(state, id);
      const use = useOf(room.type);
      return el(
        'div.city-dark',
        el('button.city-dark-open', { type: 'button', onclick: () => shell.onOpenRoom?.(id) },
          thumb(room.type, true),
          el('span.city-option-main',
            el('span.city-option-name', name(room), el('small', ` Level ${room.floor}, ${bays(room.width)}`)),
            use ? el('div.city-use', use) : null,
            changeLines(f.changes.filter((c) => !use || c.weight > 2), use ? 1 : 2),
            neighbourLines(f, true),
            powerLine(f, getRoom(room.type)),
            f.posts && !f.check.crew.length ? el('div.city-why', 'Nobody is free to work it.') : null)),
        el('button.btn.city-buy', {
          type: 'button',
          disabled: !check.ok,
          title: check.ok ? `Restore the ${name(room)}` : check.reason,
          onclick: () => {
            const actions = restore(shell.store.state, id);
            if (!actions.length) return;
            shell.store.dispatchAll(actions);
            toast(`The ${name(room)} is back on.`);
            shell.renderPanel(true);
          },
        }, el('span', 'Restore'), ' ', el('small', check.ok || !check.short ? costText(check.cost) : `Needs ${costText(check.cost)}`))
      );
    }),
    list.length > SHOWN
      ? el('div.pad', button(showAll ? 'Show fewer' : `Show all ${list.length}`, {
        class: 'wide', onclick: () => { showAll = !showAll; shell.renderPanel(true); },
      }))
      : null
  );
}

// ----------------------------------------------------------- empty bays ---

function emptySection(state, shell) {
  const runs = [];
  for (const floor of state.silo.floors) {
    if (!floor.excavated || occupantsOf(state, floor.n)) continue;
    for (let slot = 0; slot < floor.slots.length; slot++) {
      if (floor.slots[slot] != null) continue;
      const site = siteAt(state, { floor: floor.n, slot });
      runs.push(site);
      slot = site.slot + site.width - 1;
    }
  }
  if (!runs.length) return null;
  return el(
    'section',
    sectionLabel('Empty bays'),
    runs.map((site) => siteRow(state, shell, site, { floor: site.floor, slot: site.slot }, `Level ${site.floor}`,
      el('div.city-use', `${bays(site.width)} standing empty.`), 'Build'))
  );
}

// ---------------------------------------------------- rooms to spare ---

const spareRooms = (state) => keep('spare', state, () => worthRefitting(state));

function spareSection(state, shell) {
  const spare = spareRooms(state);
  if (!spare.length) return null;
  return el(
    'section',
    sectionLabel('Worth refitting'),
    spare.map(({ room, best, full }) => siteRow(state, shell, room, { roomId: room.id }, name(room), [
      el('div.city-use', `Level ${room.floor}, ${bays(room.width)}. Your stores are only ${full}% full.`),
      el('div.city-use', `${best.def.name} instead: ${useOf(best.def.id) || ''}`),
      changeLines(best.changes, 1),
    ], 'Refit', best.def.id))
  );
}

function siteRow(state, shell, site, target, title, sub, verb, type) {
  return el(
    'button.city-site', { type: 'button', onclick: () => openRefit(shell.store, target, shell, () => shell.renderPanel(true), type) },
    floorStrip(state, site.floor, { mark: site }),
    el('span.city-site-main',
      el('span.city-option-main', el('span.city-option-name', title), sub),
      el('span.city-site-verb', verb))
  );
}

export default buildPanel;
