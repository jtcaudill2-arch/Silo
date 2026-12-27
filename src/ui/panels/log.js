/**
 * log.js — what has happened here, newest day first.
 *
 * Grouped by day, filtered by kind, with deaths and fights drawn to stand out.
 * Any entry that names a floor is a button that goes there. The Changes tab is
 * the shell's own account of what moved shift by shift, which is a different
 * question from what happened.
 *
 * Reading back never gets interrupted: while the list is scrolled, new entries
 * wait behind a bar at the bottom instead of pushing the page around.
 */

import { fullName } from '../../sim/population.js';
import { face } from '../face.js';
import { openCitizen } from '../citizenCard.js';
import { el, button, emptyState, emblem, sectionLabel, meter } from '../dom.js';
import { endingProgress } from '../../sim/events.js';
import { floorOfEntry } from '../shell.js';

const TABS = [
  { id: 'all', label: 'Log' },
  { id: 'changes', label: 'Changes' },
  { id: 'ends', label: 'Ends' },
];

/** What an entry is about, by the kind it was logged under. */
const GROUP = {
  death: 'death',
  combat: 'fight', expedition: 'fight',
  birth: 'people', plain: 'people', good: 'people',
  crime: 'law',
  radio: 'world', diplomacy: 'world',
};
const KINDS = [
  { id: 'all', label: 'All' },
  { id: 'death', label: 'Deaths' },
  { id: 'fight', label: 'Fights' },
  { id: 'law', label: 'Crime' },
  { id: 'people', label: 'People' },
  { id: 'silo', label: 'Silo' },
  { id: 'world', label: 'Radio' },
];

let filter = 'all';
let kind = 'all';
/** How many days are on the page. More are fetched with the button at the end. */
let daysShown = 20;
/** The newest entry on the page, held still while the reader is scrolled away. */
let held = null;
let scrolled = false;
/** Fights whose round by round is unfolded, by the number of their first line. */
const unfolded = new Set();

function startAgain() {
  held = null;
  scrolled = false;
  daysShown = 20;
}

export const logPanel = {
  id: 'log',
  title: 'Log',
  nav: 'Log',
  subtitle: (s) => `Day ${s.clock.day}`,

  /** The shift report bar opens straight onto its own tab. */
  focusTab(id) {
    if (TABS.some((f) => f.id === id)) filter = id;
  },

  onOpen: startAgain,

  render(state, shell) {
    const body = el('div.panel-body');
    const tabs = el(
      'div.tabs',
      ...TABS.map((f) =>
        el(
          'button.tab' + (filter === f.id ? '.active' : ''),
          {
            type: 'button',
            onclick: () => {
              filter = f.id;
              if (f.id === 'changes') shell.unreadChanges = 0;
              startAgain();
              shell.renderPanel(true);
            },
          },
          f.label
        )
      )
    );

    // The three ways out. Shown as requirements met, never as a walkthrough:
    // the player can see how far off each one is without being told the
    // route, which is the same thing the log does for everything else.
    if (filter === 'ends') {
      body.appendChild(
        el(
          'div.note',
          'Three ways this ends. Each needs something you can only get by going outside.'
        )
      );
      for (const e of endingProgress(state)) {
        body.appendChild(
          el(
            'div.ending-row',
            el('div.ending-row-head', el('span.k', e.name), el('span.v.mono', e.reached ? 'Reached' : `${Math.round(e.progress * 100)}%`)),
            meter(e.progress, 1),
            ...(e.reached ? [] : e.steps.map((s) => el('div.ending-row-detail' + (s.done ? '.done' : ''), s.done ? emblem('check', 16) : el('span.radio-mark'), s.text)))
          )
        );
      }
      return el('div', { style: { display: 'contents' } }, tabs, body);
    }

    if (filter === 'changes') {
      renderChanges(state, shell, body);
      return el('div', { style: { display: 'contents' } }, tabs, body);
    }

    const newest = state.log.at(-1)?.seq || 0;
    if (!scrolled || held == null) held = newest;
    const blocks = readable(state.log.filter((e) => (e.seq || 0) <= held)).filter((b) => kind === 'all' || b.group === kind);
    const waiting = state.log.filter((e) => (e.seq || 0) > held).length;

    const days = [];
    for (const b of blocks.reverse()) {
      if (days.at(-1)?.day !== b.entry.day) days.push({ day: b.entry.day, blocks: [] });
      days.at(-1).blocks.push(b);
    }
    if (!days.length) body.appendChild(emptyState(kind === 'all' ? 'Nothing recorded yet.' : 'Nothing of that kind yet.'));
    for (const d of days.slice(0, daysShown)) {
      body.appendChild(dayHead(d));
      for (const b of d.blocks) body.append(...blockRows(state, shell, b));
    }
    if (days.length > daysShown) {
      body.appendChild(
        button(`Show ${days.length - daysShown} older day${days.length - daysShown === 1 ? '' : 's'}`, {
          class: 'wide ghost',
          onclick: () => {
            daysShown += 40;
            shell.renderPanel(true);
          },
        })
      );
    }
    body.addEventListener('scroll', () => { scrolled = body.scrollTop > 40; }, { passive: true });

    const kinds = el(
      'div.chip-row',
      ...KINDS.map((k) =>
        el(
          'button.chip' + (kind === k.id ? '.warn' : ''),
          {
            type: 'button',
            'aria-pressed': kind === k.id ? 'true' : 'false',
            onclick: () => {
              kind = k.id;
              startAgain();
              shell.renderPanel(true);
              toTop(shell);
            },
          },
          k.label
        )
      )
    );
    const more = waiting
      ? el(
          'button.log-new',
          {
            type: 'button',
            onclick: () => {
              startAgain();
              shell.renderPanel(true);
              toTop(shell);
            },
          },
          `${waiting} new since you scrolled. Back to the top.`
        )
      : null;
    return el('div', { style: { display: 'contents' } }, tabs, kinds, body, more);
  },
};

function toTop(shell) {
  shell.host?.querySelector('.panel-body')?.scrollTo(0, 0);
}

const groupOf = (e) => GROUP[e.kind] || 'silo';

/**
 * The log as a reader wants it: a fight is one block, with its rounds folded
 * under the line that announced it, instead of twenty lines in a row.
 */
export function readable(log) {
  const out = [];
  for (const entry of log) {
    const last = out.at(-1);
    if (entry.kind !== 'combat') {
      out.push({ entry, group: groupOf(entry), rounds: [] });
    } else if (last && last.entry.day === entry.day && (last.rounds.length || ['alert', 'expedition', 'combat'].includes(last.entry.kind))) {
      last.group = 'fight';
      last.rounds.push(entry.text);
    } else {
      out.push({ entry, group: 'fight', rounds: [] });
    }
  }
  return out;
}

function dayHead({ day, blocks }) {
  const n = (g) => blocks.filter((b) => b.group === g).length;
  const dead = n('death');
  const fights = blocks.filter((b) => b.rounds.length).length;
  return el(
    'div.log-day',
    el('span.log-day-name', `Day ${day}`),
    el(
      'span.log-day-sum',
      dead ? el('span.bad', `${dead} dead`) : null,
      dead && fights ? ', ' : null,
      fights ? `${fights} fight${fights === 1 ? '' : 's'}` : null
    )
  );
}

function blockRows(state, shell, b) {
  const key = b.entry.seq || 0;
  const rows = [logRow(state, shell, b)];
  if (b.rounds.length) {
    const open = unfolded.has(key);
    rows.push(
      el(
        'button.log-entry.fight',
        {
          type: 'button',
          'aria-expanded': open ? 'true' : 'false',
          onclick: () => {
            if (open) unfolded.delete(key);
            else unfolded.add(key);
            shell.renderPanel(true);
          },
        },
        el('div.log-text', open ? 'Fold the fight away' : `Read the fight, ${b.rounds.length} lines`),
        el('span.row-chevron' + (open ? '.open' : ''), emblem('chevron', 16))
      )
    );
    if (open) rows.push(el('div.log-lines', b.rounds.map((t) => el('p', t))));
  }
  return rows;
}

/**
 * One entry. If it is about somebody who can be looked up, it opens their
 * card; if it names a floor, it goes there.
 */
function logRow(state, shell, block) {
  const entry = block.entry;
  const who = state.citizens[entry.data?.citizenId];
  const floor = floorOfEntry(entry);
  const roomId = entry.data?.roomId;
  const cls = `log-entry ${entry.kind || 'plain'}${block.group === 'fight' ? ' fight' : ''}${entry.kind === 'plain' ? ' quiet' : ''}`;
  const tag = { death: entry.data?.cause === 'exiled' ? 'Exiled' : 'Death', fight: 'Fight' }[block.group];
  const text = el('div.log-text', tag ? el('span.log-tag', tag) : null, entry.text);
  const portrait = who && (block.group === 'death' || entry.kind === 'birth') ? face(who, state, 'tiny') : null;

  if (who) {
    return el(
      'button',
      { class: cls, type: 'button', 'aria-label': `${entry.text} Open ${fullName(who)}.`, onclick: () => openCitizen(shell.store, who.id, { shell }) },
      portrait, text, el('span.row-chevron', emblem('chevron', 16))
    );
  }
  if (floor == null) return el('div', { class: cls }, text);
  return el(
    'button',
    {
      class: cls,
      type: 'button',
      'aria-label': `${entry.text} Go to level ${floor}.`,
      onclick: () => {
        if (roomId && shell.state.silo.rooms[roomId]) shell.onOpenRoom?.(roomId);
        else {
          shell.focusFloor(floor);
          shell.close();
        }
      },
    },
    text, el('span.log-where.mono', `Level ${floor}`)
  );
}

/**
 * The shift-by-shift account. Held in the shell rather than in state: it is
 * what happened while you were watching, so it starts empty on a reload and
 * says so, and it never has to be migrated.
 */
function renderChanges(state, shell, body) {
  const changes = shell.changes || [];
  body.appendChild(
    el(
      'div.note',
      'What moved, shift by shift, since you opened the game. The Log tab has everything.'
    )
  );
  if (!changes.length) {
    body.appendChild(emptyState('Nothing has changed since you opened the silo.'));
    return;
  }
  let lastDay = null;
  for (const c of [...changes].reverse()) {
    if (c.day !== lastDay) {
      lastDay = c.day;
      body.appendChild(sectionLabel(`Day ${c.day}`));
    }
    const when = el('div.log-when.mono', `${c.cycle % 8 + 1}/8`);
    const tone = TONE[c.kind] || 'change';
    if (c.floor != null) {
      body.appendChild(
        el(
          'button.log-entry.' + tone,
          {
            type: 'button',
            'aria-label': `${c.text} Go to level ${c.floor}.`,
            onclick: () => {
              if (c.roomId && shell.state.silo.rooms[c.roomId]) shell.onOpenRoom?.(c.roomId);
              else {
                shell.focusFloor(c.floor);
                shell.close();
              }
            },
          },
          when,
          el('div.log-text', c.text),
          el('span.log-where.mono', `Level ${c.floor}`)
        )
      );
    } else if (c.res || c.panel) {
      body.appendChild(
        el(
          'button.log-entry.' + tone,
          {
            type: 'button',
            onclick: () => {
              if (c.res) shell.openResource(c.res);
              else shell.open(c.panel);
            },
          },
          when,
          el('div.log-text', c.text),
          el('span.log-where.mono', c.res ? 'Stores' : 'Open')
        )
      );
    } else {
      body.appendChild(el('div.log-entry.' + tone, when, el('div.log-text', c.text)));
    }
  }
}

/** Change kinds reuse the log's own left-edge colours. */
const TONE = {
  death: 'death',
  birth: 'birth',
  lost: 'death',
  brownout: 'alert',
  turned_down: 'alert',
  turned_up: 'birth',
  unlock: 'birth',
  online: 'alert',
};

export default logPanel;
