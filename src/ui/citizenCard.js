/**
 * citizenCard.js — one person's file.
 *
 * The card is what makes a death land, so it leads with the things that make
 * someone a person — name, face, who they're close to, what they've lived
 * through — and puts the numbers underneath.
 */

import { BAL } from '../config/balance.js';
import { getRoom, SKILLS } from '../data/rooms.js';
import { TRAITS } from '../data/traits.js';
import { fullName, topSkill, workFactor } from '../sim/population.js';
import { storyOf, openPostsFor, canPost, partnerOf, childrenOf } from '../sim/people.js';
import { citizenArt, artImage } from './artwork.js';
import { face } from './face.js';
import { el, clear, modal, button, meter, chip, sectionLabel, humanise, emptyState, row } from './dom.js';

const STAT_LABEL = { str: 'Strength', agi: 'Agility', int: 'Intellect', end: 'Endurance', cha: 'Charisma' };

/**
 * `opts.shell` (or `opts.onOpenRoom`) lets the card take the player to the
 * room; everything else on it works without either.
 */
export function openCitizen(store, citizenId, opts = {}) {
  if (!store.state.citizens[citizenId]) return null;
  const body = el('div.citizen-card');
  let moving = false; // is the list of open posts unfolded
  let allPosts = false;
  let handle = null;

  const goToRoom = (roomId) => {
    const go = opts.onOpenRoom || opts.shell?.onOpenRoom;
    if (!go) return;
    handle?.close();
    go(roomId);
  };
  const refresh = () => {
    paint();
    opts.shell?.renderPanel?.(true);
  };
  const openOther = (id) => {
    handle?.close();
    openCitizen(store, id, opts);
  };

  function paint() {
    const state = store.state;
    const c = state.citizens[citizenId];
    clear(body);
    body.appendChild(header(state, c, pinButton(c)));
    body.appendChild(el('p.card-story', storyOf(state, c)));
    if (c.status !== 'dead') posting(state, c);
    body.appendChild(vitals(c));
    details(state, c);
  }

  function pinButton(c) {
    if (c.status === 'dead') return null;
    return el(
      'button.pin' + (c.pinned ? '.on' : ''),
      {
        type: 'button',
        'aria-label': c.pinned ? 'Unpin from the top of the People list' : 'Pin to the top of the People list',
        'aria-pressed': c.pinned ? 'true' : 'false',
        onclick: () => {
          store.dispatch({ type: 'CITIZEN_PIN', id: c.id, on: !c.pinned });
          refresh();
        },
      },
      c.pinned ? '★' : '☆'
    );
  }

  // ---- the post, and where else they could go ------------------------------
  function posting(state, c) {
    const room = c.job ? state.silo.rooms[c.job.roomId] : null;
    const def = room ? getRoom(room.type) : null;
    const check = canPost(c);
    if (def) {
      body.appendChild(sectionLabel('Posting'));
      const skill = def.staff?.skill;
      body.appendChild(
        row({
          title: `${def.name}, level ${room.floor}`,
          sub: `${humanise(skill || '')} ${Math.round(c.skills[skill] || 0)}. Works at ${pct(workFactor(c, skill))}.`,
          onclick: opts.onOpenRoom || opts.shell?.onOpenRoom ? () => goToRoom(room.id) : undefined,
        })
      );
    }
    if (!check.ok) {
      body.appendChild(el('div.note', check.reason));
      return;
    }

    const posts = openPostsFor(state, c);
    const open = moving || !room;
    if (room) {
      body.appendChild(
        el(
          'div.card-tools',
          button(moving ? 'Cancel' : 'Move to…', {
            disabled: !posts.length,
            title: posts.length ? undefined : 'No other running room has an open post.',
            onclick: () => {
              moving = !moving;
              paint();
            },
          }),
          button('Take off post', {
            onclick: () => {
              store.dispatch({ type: 'CITIZEN_ASSIGN', citizenId: c.id, roomId: null });
              moving = false;
              refresh();
            },
          })
        )
      );
    }
    if (!open) return;
    if (!posts.length) {
      body.appendChild(el('div.note', 'No open posts. Restore a room, or take somebody off one.'));
      return;
    }
    body.appendChild(sectionLabel('Move to, best fit first'));
    const shown = allPosts ? posts : posts.slice(0, BAL.people.postsShown);
    for (const p of shown) body.appendChild(postRow(state, c, p, p.fit >= posts[0].fit - 0.005));
    if (posts.length > shown.length) {
      body.appendChild(
        button(`Show all ${posts.length}`, {
          class: 'wide ghost',
          onclick: () => {
            allPosts = true;
            paint();
          },
        })
      );
    }
  }

  function postRow(state, c, p, best) {
    return el(
      'button.post-row',
      {
        type: 'button',
        onclick: () => {
          store.dispatch({ type: 'CITIZEN_ASSIGN', citizenId: c.id, roomId: p.roomId });
          moving = false;
          refresh();
        },
      },
      el(
        'div.post-main',
        el('div.post-name', `${p.name}, level ${p.floor}`),
        el(
          'div.post-sub',
          `${humanise(p.skill)} ${p.level}. `,
          p.empty ? el('b', 'Nobody works there.') : `${p.free} open post${p.free === 1 ? '' : 's'}.`
        )
      ),
      el('div.post-fit' + (best ? '.best' : ''), pct(p.fit), el('i', best ? 'best fit' : 'output'))
    );
  }

  function details(state, c) {
    // ---- skills ----------------------------------------------------------
    body.appendChild(sectionLabel('Skills'));
    const skillGrid = el('div.skill-grid');
    const best = topSkill(c).skill;
    for (const k of SKILLS) {
      const v = c.skills[k] || 0;
      skillGrid.appendChild(
        el(
          'div.skill-row' + (k === best ? '.best' : ''),
          el('span.skill-k', humanise(k)),
          meter(v, BAL.citizens.skillMax, v >= 70 ? 'good' : ''),
          el('span.skill-v.mono', Math.round(v))
        )
      );
    }
    body.appendChild(skillGrid);

    // ---- attributes ------------------------------------------------------
    body.appendChild(sectionLabel('Attributes'));
    const statGrid = el('div.stat-row-grid');
    for (const [k, label] of Object.entries(STAT_LABEL)) {
      statGrid.appendChild(
        el('div.stat-pip', el('span.k', label.slice(0, 3).toUpperCase()), el('span.v.mono', c.stats[k]))
      );
    }
    body.appendChild(statGrid);

    // ---- traits ----------------------------------------------------------
    const visible = c.traits.filter((id) => {
      const t = TRAITS[id];
      if (!t) return false;
      // Hidden traits only surface with the Informant Network running.
      if (t.hidden && !state.order.policies.includes('informants')) return false;
      return true;
    });
    body.appendChild(sectionLabel('Traits'));
    if (!visible.length) {
      body.appendChild(el('div.note', 'Nothing on file.'));
    } else {
      const wrap = el('div.trait-list');
      for (const id of visible) {
        const t = TRAITS[id];
        wrap.appendChild(
          el(
            'div.trait' + (t.good ? '.good' : '.bad'),
            el('div.trait-name', t.name),
            el('div.trait-desc', t.desc)
          )
        );
      }
      body.appendChild(wrap);
    }

    // ---- relationships ---------------------------------------------------
    const partner = c.status === 'dead' ? null : partnerOf(state, c);
    const family = new Map([
      ...(partner ? [[partner.id, 'partner']] : []),
      ...(c.parents || []).map((id) => [id, 'parent']),
      ...childrenOf(state, c).map((k) => [k.id, 'child']),
    ]);
    const known = { ...Object.fromEntries([...family.keys()].map((id) => [id, 0])), ...(c.relationships || {}) };
    const bonds = Object.entries(known)
      .map(([id, v]) => ({ other: state.citizens[id], v }))
      .filter((b) => b.other && b.other.status !== 'dead')
      .sort((a, b) => family.has(b.other.id) - family.has(a.other.id) || Math.abs(b.v) - Math.abs(a.v))
      .slice(0, 8);
    body.appendChild(sectionLabel('Relationships'));
    if (!bonds.length) {
      body.appendChild(el('div.note', 'Keeps to themselves.'));
    } else {
      for (const b of bonds) {
        body.appendChild(
          row({
            title: fullName(b.other),
            sub: family.has(b.other.id) ? `${family.get(b.other.id)}, ${bondLabel(b.v)}` : bondLabel(b.v),
            value: Math.round(b.v),
            class: b.v >= BAL.citizens.relationships.friendThreshold
              ? 'bond-good'
              : b.v <= BAL.citizens.relationships.rivalThreshold
              ? 'bond-bad'
              : '',
            onclick: () => openOther(b.other.id),
          })
        );
      }
    }

    // ---- history ---------------------------------------------------------
    body.appendChild(sectionLabel('History'));
    if (!c.history.length) {
      body.appendChild(emptyState('Nothing recorded.'));
    } else {
      for (const h of [...c.history].reverse()) {
        body.appendChild(
          el('div.hist-line', el('span.hist-day.mono', `Day ${h.day}`), el('span', h.text))
        );
      }
    }
  }

  paint();
  handle = modal({
    title: fullName(store.state.citizens[citizenId]),
    body,
    actions: [button('Close', { onclick: () => handle.close() })],
  });
  return handle;
}

const pct = (x) => `${Math.round(x * 100)}%`;

function header(state, c, pin) {
  // Imported art if somebody has drawn this citizen, otherwise the same face
  // the roster shows.
  const drawn = citizenArt(c, state);
  let figure;
  if (drawn) {
    figure = artImage(drawn, fullName(c));
    figure.className = 'portrait-lg portrait-art';
  } else {
    figure = face(c, state);
  }
  const dead = c.status === 'dead';
  return el(
    'div.card-head',
    figure,
    el(
      'div.card-head-main',
      el('div.card-name', fullName(c)),
      el(
        'div.card-sub',
        dead
          ? c.causeOfDeath === 'exiled' ? `Exiled at ${Math.floor(c.age)}` : `Died at ${Math.floor(c.age)}`
          : `${Math.floor(c.age)} years old  ·  ${statusLabel(c)}`
      ),
      el(
        'div.card-chips',
        c.origin === 'born' ? chip('born here') : chip(originLabel(c.origin)),
        c.squadId != null ? chip('squad', 'warn') : null,
        c.radiation >= BAL.citizens.radiation.sicknessThreshold
          ? chip(`rad ${Math.round(c.radiation)}`, 'rad')
          : null,
        c.pregnantUntilDay != null ? chip('expecting', 'good') : null
      )
    ),
    pin
  );
}

function vitals(c) {
  const bars = [
    ['Health', c.health, 100, c.health < 40 ? 'bad' : 'good'],
    ['Vitality', c.vitality, 100, c.vitality < BAL.citizens.death.vitalityThreshold ? 'bad' : ''],
    ['Morale', c.morale, 100, c.morale < 30 ? 'bad' : ''],
    ['Radiation', c.radiation, 100, 'rad'],
  ];
  const wrap = el('div.vitals');
  for (const [label, v, max, cls] of bars) {
    if (label === 'Radiation' && v < 1) continue;
    wrap.appendChild(
      el(
        'div.vital',
        el('span.vital-k', label),
        meter(v, max, cls),
        el('span.vital-v.mono', Math.round(v))
      )
    );
  }
  // The point of separating the two, spelled out where it's felt.
  if (c.vitality < 100 && c.status !== 'dead') {
    wrap.appendChild(
      el(
        'div.note',
        c.vitality < BAL.citizens.death.vitalityThreshold
          ? 'Vitality is below the line where age starts taking people. The clinic can slow this, not stop it.'
          : 'Vitality is falling with age. They will produce less every year from here, long before it kills them.'
      )
    );
  }
  return wrap;
}

function statusLabel(c) {
  switch (c.status) {
    case 'working': return 'on shift';
    case 'idle': return c.age < BAL.citizens.workingAgeMin ? 'child' : 'no post';
    case 'school': return 'in school';
    case 'expedition': return 'on the surface';
    case 'injured': return 'in the clinic';
    case 'imprisoned': return 'in holding';
    case 'training': return 'on guard';
    case 'dead': return 'deceased';
    default: return c.status;
  }
}

function originLabel(origin) {
  switch (origin) {
    case 'arrival': return 'came to the door';
    case 'survivor': return 'wasteland survivor';
    case 'refugee': return 'refugee';
    case 'sleeper': return 'woken here';
    case 'defector': return 'defector';
    case 'trade': return 'traded for';
    default: return origin;
  }
}

function bondLabel(v) {
  const R = BAL.citizens.relationships;
  if (v >= 85) return 'inseparable';
  if (v >= R.friendThreshold) return 'close';
  if (v >= 20) return 'friendly';
  if (v > -20) return 'acquainted';
  if (v > R.rivalThreshold) return 'friction';
  return 'bad blood';
}

export default openCitizen;
