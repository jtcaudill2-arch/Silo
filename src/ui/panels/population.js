/**
 * population.js — the roster.
 *
 * Sortable, filterable, and rendered as a windowed list: at 400+ residents,
 * building every row would stall the frame on a mid-range phone. Only the
 * rows near the viewport exist in the DOM at any moment.
 */

import { BAL } from '../../config/balance.js';
import { getRoom, SKILLS } from '../../data/rooms.js';
import { fullName, topSkill, readEnvironment } from '../../sim/population.js';
import { moodOf, canPost } from '../../sim/people.js';
import { employmentSummary, autoAssign, labourForecast } from '../../sim/jobs.js';
import { canCall } from '../../sim/arrivals.js';
import { describeCost } from '../../sim/build.js';
import { face } from '../face.js';
import { openCitizen } from '../citizenCard.js';
import { el, clear, humanise, button, emptyState, emblem, toast, chip } from '../dom.js';

const ROW_H = 64;
const OVERSCAN = 4;

/** Free to work and not working: what the Idle filter and sort both mean. */
const isIdle = (c) => c.status === 'idle' && canPost(c).ok;
const byName = (a, b) => fullName(a).localeCompare(fullName(b));

const SORTS = [
  { id: 'idle', label: 'Idle first', fn: (a, b) => isIdle(b) - isIdle(a) || topSkill(b).value - topSkill(a).value },
  { id: 'unhappy', label: 'Unhappy first', fn: (a, b) => a.morale - b.morale },
  { id: 'skill', label: 'Best at', fn: (a, b) => (b.skills[skill] || 0) - (a.skills[skill] || 0) },
  { id: 'health', label: 'Hurt first', fn: (a, b) => a.health - b.health || b.radiation - a.radiation },
  { id: 'age', label: 'Oldest', fn: (a, b) => b.age - a.age },
  { id: 'name', label: 'Name', fn: byName },
];

const FILTERS = [
  { id: 'all', label: 'All', fn: () => true },
  { id: 'pinned', label: 'Pinned', fn: (c) => !!c.pinned },
  { id: 'idle', label: 'Idle', fn: isIdle },
  { id: 'unhappy', label: 'Unhappy', fn: (c) => c.morale < BAL.people.unhappyBelow },
  { id: 'hurt', label: 'Hurt', fn: (c) => c.health < 60 || c.radiation >= BAL.citizens.radiation.sicknessThreshold },
  { id: 'working', label: 'Posted', fn: (c) => c.status === 'working' },
  { id: 'young', label: 'Children', fn: (c) => c.age < BAL.citizens.workingAgeMin },
];

let sort = 'idle';
let skill = SKILLS[0];
let filter = 'all';
let query = '';
/** Where the list is scrolled to, so a rebuild draws the rows on screen. */
let scrolledTo = 0;

export const populationPanel = {
  id: 'population',
  title: 'People',
  nav: 'People',
  subtitle: (s) => `${s.citizenIds.length}`,

  onOpen() {
    scrolledTo = 0;
  },

  render(state, shell) {
    const emp = employmentSummary(state);
    const idle = state.citizenIds.filter((id) => isIdle(state.citizens[id])).length;

    const head = el(
      'div.roster-head',
      el(
        'div.roster-stats',
        stat('People', state.citizenIds.length),
        stat('Posted', emp.working, emp.working > 0 ? 'good' : ''),
        stat('Idle', idle, idle > 0 ? 'warn' : ''),
        stat('Open posts', emp.open, emp.open > 0 ? 'warn' : 'good')
      ),
      labourLine(state),
      callRow(state, shell),
      el(
        'div.roster-controls',
        el('input.roster-search', {
          type: 'search',
          // A placeholder is not an accessible name — it disappears the
          // moment anybody types, and screen readers are not required to
          // announce it at all.
          'aria-label': 'Search the roster by name',
          placeholder: 'Find a name…',
          value: query,
          oninput: (e) => {
            query = e.target.value;
            rebuild();
          },
        }),
        button('Auto-assign', {
          class: 'sm',
          title: 'Fills open posts by skill.',
          onclick: () => {
            const actions = autoAssign(state);
            if (!actions.length) {
              toast('No open post, or nobody free to fill it.');
              return;
            }
            shell.store.dispatchAll(actions);
            toast(`${actions.length} resident${actions.length === 1 ? '' : 's'} posted.`);
            shell.renderPanel(true);
          },
        })
      ),
      chips('Show', FILTERS, filter, (id) => { filter = id; }, shell),
      chips('Sort', SORTS, sort, (id) => { sort = id; }, shell),
      sort === 'skill'
        ? chips('At', SKILLS.map((id) => ({ id, label: humanise(id) })), skill, (id) => { skill = id; }, shell)
        : null
    );

    const body = el('div.panel-body.roster-body');
    const spacer = el('div.roster-spacer');
    const viewport = el('div.roster-viewport');
    body.appendChild(spacer);
    spacer.appendChild(viewport);

    const env = readEnvironment(state);
    let list = [], shownFrom = -1, shownTo = -1;
    function rebuild() {
      const f = FILTERS.find((x) => x.id === filter) || FILTERS[0];
      const s = SORTS.find((x) => x.id === sort) || SORTS[0];
      const q = query.trim().toLowerCase();
      list = state.citizenIds
        .map((id) => state.citizens[id])
        .filter((c) => c && c.status !== 'dead' && f.fn(c) && (!q || fullName(c).toLowerCase().includes(q)))
        .sort((a, b) => !!b.pinned - !!a.pinned || s.fn(a, b) || byName(a, b));
      spacer.style.height = `${list.length * ROW_H}px`;
      shownFrom = -1;
      draw();
    }

    function draw() {
      const top = body.isConnected ? (scrolledTo = body.scrollTop) : scrolledTo;
      const height = body.clientHeight || 700;
      const from = Math.max(0, Math.floor(top / ROW_H) - OVERSCAN);
      const to = Math.min(list.length, Math.ceil((top + height) / ROW_H) + OVERSCAN);
      if (from === shownFrom && to === shownTo) return;
      shownFrom = from; shownTo = to;
      clear(viewport);
      viewport.style.transform = `translateY(${from * ROW_H}px)`;
      for (let i = from; i < to; i++) {
        viewport.appendChild(rosterRow(state, list[i], shell, env));
      }
      if (!list.length) {
        viewport.appendChild(emptyState(query ? `Nobody called "${query}".` : 'Nobody matches that filter.'));
      }
    }

    body.addEventListener('scroll', draw, { passive: true });
    rebuild();

    return el('div', { style: { display: 'contents' } }, head, body);
  },
};

function chips(label, list, active, pick, shell) {
  return el(
    'div.chip-row',
    el('span.chip-label', label),
    ...list.map((x) =>
      el(
        'button.chip' + (x.id === active ? '.warn' : ''),
        {
          type: 'button',
          'aria-pressed': x.id === active ? 'true' : 'false',
          onclick: () => {
            pick(x.id);
            scrolledTo = 0;
            shell.renderPanel(true);
            shell.host?.querySelector('.roster-body')?.scrollTo(0, 0);
          },
        },
        x.label
      )
    )
  );
}

/** Where they are and what they are doing, in three or four words. */
function whereabouts(state, c) {
  const room = c.job ? state.silo.rooms[c.job.roomId] : null;
  if (c.status === 'expedition') return 'Outside';
  if (c.status === 'imprisoned') return 'In holding';
  if (room) return `${getRoom(room.type)?.name || 'Room'}, level ${room.floor}`;
  if (c.squadId != null) return state.military.squads[c.squadId]?.name || 'On guard';
  if (c.status === 'school') return 'In school';
  return c.age < BAL.citizens.workingAgeMin ? 'Child' : 'No post';
}

function rosterRow(state, c, shell, env) {
  const mood = moodOf(state, c, env);
  // Sorted by mood, the row says why. Any other time it says where.
  const sad = c.morale < BAL.people.unhappyBelow;
  const why = sort === 'unhappy' || filter === 'unhappy';
  const shown = sort === 'skill' ? { skill, value: c.skills[skill] || 0 } : topSkill(c);

  const flags = [];
  if (c.radiation >= BAL.citizens.radiation.sicknessThreshold) flags.push(chip(`rad ${Math.round(c.radiation)}`, 'rad'));
  if (c.health < 50) flags.push(chip('hurt', 'bad'));
  if (sad && !why) flags.push(chip(mood.word, 'bad'));
  if (c.pregnantUntilDay != null) flags.push(chip('expecting', 'good'));

  return el(
    'button.roster-row' + (c.pinned ? '.pinned' : ''),
    { type: 'button', onclick: () => openCitizen(shell.store, c.id, { shell }) },
    face(c, state, 'portrait-sm'),
    el(
      'div.roster-main',
      el(
        'div.roster-line',
        el('div.roster-name', c.pinned ? el('span.roster-star', emblem('star', 16)) : null, fullName(c)),
        ...flags
      ),
      el(
        'div.roster-sub' + (why && sad ? '.low' : !why && isIdle(c) ? '.idle' : ''),
        why ? `${cap(mood.word)}: ${mood.reason}` : whereabouts(state, c)
      )
    ),
    el(
      'div.roster-right',
      el('div.roster-age.mono', c.age < BAL.citizens.workingAgeMin ? '' : Math.round(shown.value)),
      el('div.roster-skill', c.age < BAL.citizens.workingAgeMin ? `age ${Math.floor(c.age)}` : humanise(shown.skill))
    )
  );
}

const cap = (t) => t[0].toUpperCase() + t.slice(1);

/**
 * Hands against posts, and when the next pair comes of age. "Open posts 26"
 * says the silo is short; this says whether waiting will fix it.
 */
function labourLine(state) {
  const f = labourForecast(state);
  const tight = f.posts > f.adults;
  const when = f.nextInDays == null
    ? 'Nobody comes of age from here.'
    : `Next one in ${f.nextInDays} day${f.nextInDays === 1 ? '' : 's'}` +
      (f.comingWithinYear > 1 ? `, ${f.comingWithinYear} within the year.` : '.');
  return el(
    'div.labour' + (tight ? '.tight' : ''),
    `${f.adults} of working age for ${f.posts} post${f.posts === 1 ? '' : 's'}. `,
    el('span.labour-when', when)
  );
}

/** Asking for people over the radio. Hidden until there is a radio to ask on. */
function callRow(state, shell) {
  const check = canCall(state);
  if (!check.ok && /Crew a Radio/.test(check.reason)) return null;
  return el(
    'div.call-row',
    el('div', el('b', 'Call for settlers'), el('small', check.ok ? `Costs ${describeCost(check.cost)}` : check.reason)),
    button('Call', { class: 'primary sm', disabled: !check.ok, onclick: () => shell.doCall() })
  );
}

function stat(k, v, cls = '') {
  return el('div.roster-stat', el('span.k', k), el('span.v.mono' + (cls ? '.' + cls : ''), String(v)));
}

export { SKILLS };
export default populationPanel;
