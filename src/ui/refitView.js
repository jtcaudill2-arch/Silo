/**
 * refitView.js — choosing what a room, or an empty bay, should be instead.
 *
 * The floor is drawn at the top with the choice standing in it, the rooms are
 * listed best first with what each would change, and one button does it.
 */

import { BAL } from '../config/balance.js';
import { refit, refitPlan, siteAt } from '../sim/build.js';
import { inService } from '../sim/economy.js';
import { fittingWidth, onlyOne, refitOptions } from '../sim/forecast.js';
import { el, button, toast } from './dom.js';
import { art, bays, changeLines, costText, floorStrip, liveModal, name, neighbourLines, people, powerLine, shifts, useOf } from './cityParts.js';

/** @param target {roomId} or {floor, slot}
 *  @param type the kind of room to start with, if the player came here for one */
export function openRefit(store, target, shell, done, type) {
  const first = siteAt(store.state, target);
  if (!first) return null;
  // Held by where it is, not by id: the room it names may be gone in a shift.
  const at = { floor: first.floor, slot: first.tapped ?? first.slot };
  let width = fittingWidth(store.state, first);
  let picked = type || null;
  let all = false;

  return liveModal({
    title: `Level ${first.floor}`,
    cls: 'city-sheet',
    paint: (sheet) => {
      const state = store.state;
      const { site, blocked, options } = refitOptions(state, at, { width });
      if (!site) return null;
      const open = options.filter((o) => !o.locked);
      const chosen = options.find((o) => o.def.id === picked) || (blocked ? null : open[0]) || null;
      // The clock runs behind this sheet. What it opened on stays chosen.
      picked ??= chosen?.def.id ?? null;
      const short = open.slice(0, BAL.city.shortlist);
      const list = all ? options : !chosen || short.includes(chosen) ? short : [chosen, ...short.slice(0, -1)];

      const body = [
        floorStrip(state, site.floor, {
          mark: site,
          ghost: chosen && { ...chosen.room, links: linksOf(chosen) },
        }),
        el('div.city-lead', leadText(site, chosen)),
        blocked ? el('div.city-warn', blocked) : null,
        site.width > 1 ? widthPicker(site, width, (n) => { width = n; sheet.redraw(); }) : null,
        el('div.city-list', { role: 'radiogroup', 'aria-label': 'Rooms' },
          list.map((o) => optionRow(o, o === chosen, () => {
            picked = o.def.id;
            sheet.redraw();
            sheet.node.querySelector('.city-option.on')?.scrollIntoView({ block: 'nearest' });
          }))),
        options.length > list.length || all
          ? button(all ? 'Fewer rooms' : `All rooms (${options.length})`, {
            class: 'wide city-all', onclick: () => { all = !all; sheet.redraw(); },
          })
          : null,
      ];

      const ok = chosen?.plan.ok;
      const foot = [
        lastLine(state, site, chosen),
        button('Back', { class: 'ghost', onclick: () => sheet.close() }),
        el('button.btn.primary.city-go', {
          type: 'button',
          disabled: !ok,
          onclick: () => {
            const actions = refit(store.state, at, chosen.def.id, { width: chosen.plan.width });
            if (!actions.length) {
              toast(refitPlan(store.state, at, chosen.def.id, { width: chosen.plan.width }).reason, 'bad');
              sheet.redraw();
              return;
            }
            store.dispatchAll(actions);
            sheet.close();
            toast(`${chosen.def.name}: ready in ${shifts(chosen.plan.shifts)}.`);
            shell?.focusFloor?.(chosen.plan.floor);
            done?.(chosen.plan);
          },
        },
        el('span.city-go-main', chosen ? `Build ${chosen.def.name}` : 'Choose a room'),
        ' ', el('span.city-go-sub', !chosen ? '' : ok ? `${costText(chosen.plan.net)} · ${shifts(chosen.plan.shifts)}` : chosen.plan.reason)),
      ];
      return { body, foot, title: `${site.room ? 'Refit' : 'Build'} · Level ${site.floor}` };
    },
  });
}

/** What goes, and what is lost whichever room is chosen. */
function leadText(site, o) {
  const old = site.room;
  if (!old) return `${bays(site.width)} standing empty. Choose what goes here.`;
  const n = o?.plan.keep?.width;
  let then = '';
  if (n) then = ` The other ${n === 1 ? 'bay stays as it is.' : `${n} bays stay as they are.`}`;
  else if (inService(old)) then = ` It stops now${old.level > 1 ? `, and its rank ${old.level} is lost` : ''}.`;
  return `Rip out the ${name(old)} and put another room here.${then}`;
}

/** The last of its kind is the one loss no number shows. */
function lastLine(state, site, o) {
  const why = !o?.plan.keep && onlyOne(state, site.room);
  return why ? el('div.city-warn', why) : null;
}

/** The walls the new room would mark, in the strip's terms. */
function linksOf(o) {
  const out = [];
  for (const b of [...o.beside, ...o.helps]) {
    const slot = b.room.slot > o.room.slot ? b.room.slot : o.room.slot;
    if (!out.some((l) => l.slot === slot)) out.push({ slot, good: !b.bad });
  }
  return out;
}

function widthPicker(site, width, set) {
  const most = Math.min(site.width, BAL.silo.merge.maxWidth + BAL.silo.section.extraWidth);
  return el(
    'div.city-width', { role: 'group', 'aria-label': 'How many bays' },
    Array.from({ length: most }, (_, i) => i + 1).map((n) =>
      el('button.city-width-n' + (n === width ? '.on' : ''), {
        type: 'button', 'aria-pressed': String(n === width), onclick: () => set(n),
      }, bays(n)))
  );
}

function optionRow(o, on, pick) {
  const { plan, def } = o;
  const use = useOf(def.id);
  // A room with a number leads with it. One without says what it is for.
  const numbers = o.changes.filter((c) => !use || c.weight > 2 || c.must);
  return el(
    'button.city-option' + (on ? '.on' : '') + (o.locked ? '.locked' : ''),
    { type: 'button', role: 'radio', 'aria-checked': String(on), onclick: pick },
    el('span.city-thumb', art(`cutaway_${def.id}`)),
    el(
      'span.city-option-main',
      el('span.city-option-name', def.name, plan.width > 1 ? el('small', ` ${bays(plan.width)}`) : null),
      o.locked
        ? el('div.city-why', plan.reason)
        : [
          use ? el('div.city-use', use) : null,
          changeLines(numbers, use ? 2 : 3),
          neighbourLines(o, true),
          o.joins ? el('div.city-beside', el('i.city-link'), `Joins the one beside it: ${bays(o.joins)} wide`) : null,
          crewLine(o),
          powerLine(o, def),
        ]
    ),
    o.locked ? null : el('span.city-price' + (plan.dear ? '.short' : ''), priceLines(plan))
  );
}

function crewLine(o) {
  if (!o.plan.posts) return null;
  const have = o.plan.crew.length;
  if (have >= o.plan.posts) return null;
  return el('div.city-why', have ? `Wants ${people(o.plan.posts)}, ${have} free.` : `Wants ${people(o.plan.posts)}. Nobody is free.`);
}

function priceLines(plan) {
  const line = ([k, v]) => el('span', `${Math.abs(v)} ${k}`);
  const all = Object.entries(plan.net);
  const back = all.filter(([, v]) => v < 0);
  return [
    ...all.filter(([, v]) => v > 0).map(line),
    back.length ? el('span.city-back', el('small', 'Gives back'), back.map(line)) : null,
  ];
}

export default openRefit;
