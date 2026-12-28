/**
 * researchPanel.js: one thing being worked out, and what could come next.
 * Only the next step on each line is ever shown.
 */
import { BAL } from '../config/balance.js';
import { RESEARCH, LINES } from '../data/research.js';
import { getLegend, legendName } from '../data/legends.js';
import { offers, now, start } from '../sim/research.js';
import { reckon, inUse } from '../sim/reckon.js';
import { roomsOf } from '../sim/fixes.js';
import { legendHere } from '../sim/people.js';
import { el, head, act, note, bar, emblem, closeSheets } from './kit.js';
import { ui, choose } from './ctx.js';
import { registerPanel } from './nav.js';
import { many, names } from './words.js';
import { pointAt } from './squads.js';
import { openRoom } from './roomSheet.js';

const PICTURE = {
  dig_1: 'dig', dig_2: 'dig', dig_3: 'dig', dig_4: 'door',
  fight_1: 'gear_mag_rifle', fight_2: 'gear_suit_2', fight_3: 'grenade', fight_4: 'gear_suit_4', fight_5: 'gear_slag_autogun',
  home_1: 'room_hydroponics', home_2: 'upgrade', home_3: 'room_generator_hall', home_4: 'sleep', record: 'find_origin_shard',
};
const tile = (id, size) => el('span.icon-tile.study-pic', emblem(PICTURE[id], size));

registerPanel('research', (sheet, opts) => {
  const s = ui.state, on = now(s), next = offers(s).filter((o) => o.id && o.id !== on?.id);
  if (!next.some((o) => o.id === opts.pick)) opts.pick = null;
  const pick = next.find((o) => o.id === opts.pick), a = pick ? start(s, pick.id) : null, idle = reckon(s).study === 0;
  return [
    head('Research', on ? '' : next.length ? 'Pick one thing to work out.' : 'There is nothing left to find out.'),
    on ? working(on) : null,
    idle && (on || next.length) ? stopped(s, on) : null,
    legendHere(s, 'reader') && (on || next.length) ? note(`${legendName(getLegend('reader'))}, adds ${BAL.legends.study} points a day.`, 'gold') : null,
    on && next.length ? el('h3.label', 'After that') : null,
    el('div.choices', next.map((o) => {
      const r = RESEARCH[o.id];
      return el(`button.choice.study${opts.pick === o.id ? '.picked' : ''}${on || idle || o.why ? '.later' : ''}`, { type: 'button', disabled: !!on || idle, 'aria-pressed': opts.pick === o.id ? 'true' : 'false', onclick: () => { opts.pick = o.id; sheet.refresh(); } },
        tile(o.id, 46), el('span.choice-words', el('b', r.name), el('span', r.line), o.why ? el('span.needs', o.why) : null), el('span.person-value', many(o.days, 'day')));
    })),
    finished(s, sheet, opts),
    !on && next.length && !idle ? el('div.sheet-foot', act(pick ? `Start on ${RESEARCH[pick.id].name}` : 'Pick one', {
      id: 'start', off: !pick ? 'Tap a card to choose it.' : a.why, sub: pick ? `It will take ${many(pick.days, 'day')}.` : null,
      onclick: () => { const r = RESEARCH[opts.pick]; if (choose(start(ui.state, opts.pick), { title: `Work has started on ${r.name}.`, line: `It will take ${many(pick.days, 'day')}.`, sound: 'research' })) closeSheets(true); },
    })) : null,
  ];
}, { label: 'Research' });

/** The one thing in hand. */
const working = (on) => el('section.study-now', tile(on.id, 64), el('div', el('h3', on.name), el('p', on.line)), bar(on.done), el('b.study-left', on.stopped ? 'Stopped' : many(on.days, 'more day', 'more days')));

/** Nobody is studying: say why, and point at the room. */
function stopped(s, on) {
  const labs = roomsOf(s, 'laboratory').filter((r) => inUse(s, r)), dark = labs.find((r) => r.staff.length && reckon(s).dark.has(r.id)), p = pointAt(s, 'laboratory');
  if (dark) return el('div.study-stop', note('The Laboratory has no power. Nothing gets done.', 'bad'), act('Go to the Laboratory', { id: 'show', onclick: () => openRoom(dark.id) }));
  return el('div.study-stop', note(labs.length ? `Nobody is in the Laboratory.${on ? ' Nothing gets done.' : ''}` : `You need a Laboratory. ${p.why}`, 'bad'), p.button);
}

/** What is done, by name, folded away behind one row. */
function finished(s, sheet, opts) {
  const done = Object.values(LINES).flatMap((l) => l.steps).filter((id) => s.research.done.includes(id));
  if (!done.length) return null;
  return el('div.done', el('button.fold', { type: 'button', 'aria-expanded': opts.all ? 'true' : 'false', onclick: () => { opts.all = !opts.all; sheet.refresh(); } }, emblem('check', 26), `Finished: ${done.length}`, emblem(opts.all ? 'up' : 'down', 20)),
    opts.all ? el('p', `${names(done.map((id) => RESEARCH[id].name))}.`) : null);
}
