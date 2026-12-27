/**
 * roomView.js — the card you get when you tap a room.
 *
 * What state it is in, what it makes, and the one thing worth doing about it.
 * Then Refit, then what stands next door, then the details for whoever wants
 * them. Every number is a shift's worth, the same as the strip at the top.
 */

import { BAL } from '../config/balance.js';
import { getRoom } from '../data/rooms.js';
import { sectionFor, suitsSection, maxWidthOn } from '../data/sections.js';
import { roomCapability, roomDraw, staffSlots, powerPicture, underWork } from '../sim/economy.js';
import { workFactor, fullName, topSkill } from '../sim/population.js';
import { employableCitizens } from '../sim/jobs.js';
import {
  canUpgrade, upgrade, canDemolish, demolish, canLock, lock, canRepair, rankHelps, repair, restore, siteAt, siteBlocked,
} from '../sim/build.js';
import { forecastRestore, forecastStrip, onlyOne, serves, yields, afterUpgrade } from '../sim/forecast.js';
import { boosts, goodPartners } from '../sim/layout.js';
import { openRefit } from './refitView.js';
import { openOccupied } from './occupiedView.js';
import {
  amount, bays, changeLines, costText, liveModal, neighbourLines, people, powerLine, resIcon, roomScene, shifts, status, useOf,
} from './cityParts.js';
import { el, framed, modal, row, button, meter, emptyState, toast, humanise } from './dom.js';

export function openRoom(store, roomId, shell) {
  const first = store.state.silo.rooms[roomId];
  if (!first || !getRoom(first.type)) return null;
  if (store.state.silo.floors[first.floor - 1]?.occupied) return openOccupied(first.floor);
  store.dispatch({ type: 'UI_SET', ui: { selectedRoom: roomId } });
  // Held by its bay. A refit or a join can take the id away, never the bay.
  const at = { floor: first.floor, slot: first.slot };
  let details = false;

  return liveModal({
    title: getRoom(first.type).name,
    cls: 'city-card',
    onClose: () => store.dispatch({ type: 'UI_SET', ui: { selectedRoom: null } }),
    paint: (card) => {
      const s = store.state;
      const r = s.silo.rooms[s.silo.floors[at.floor - 1].slots[at.slot]];
      if (!r) return null;
      const def = getRoom(r.type);
      const posts = staffSlots(def, r);
      const st = status(s, r, posts);
      const act = mainAction(store, r, def, posts, card, shell);
      const dark = r.found || !r.powered;
      const refitWhy = siteBlocked(s, siteAt(s, { roomId: r.id }));

      const body = [
        roomPicture(s, r, dark, st),
        el('div.city-state.' + st.tone, st.text),
        r.found || underWork(s, r) ? null : makes(s, r, def),
        act?.say ? el('div.city-say', act.say) : null,
        el(
          'div.room-acts',
          act ? bigButton(act) : null,
          el('button.btn.city-refit', {
            type: 'button',
            title: refitWhy || 'Rip it out and put another room here',
            disabled: !!refitWhy,
            // Once it is ordered, the thing to look at is the silo.
            onclick: () => openRefit(store, { roomId: r.id }, shell, () => card.close()),
          },
          el('span.city-go-main', 'Refit'),
          ' ', el('span.city-go-sub', refitWhy || 'Rip it out and choose another room'))
        ),
        beside(s, r, def),
        detailBlock(store, r, def, posts, card, refitWhy, details, (open) => { details = open; }),
      ];
      return {
        title: def.name,
        body,
        foot: [
          el('span.city-where', `Level ${r.floor} · ${bays(r.width)} · Rank ${r.level}`),
          button('Close', { onclick: () => card.close() }),
        ],
      };
    },
  });
}

/** The room as wide as the card, dark when it is, with the people who work there. */
function roomPicture(s, r, dark, st) {
  const crew = r.staff.map((id) => s.citizens[id]).filter(Boolean);
  const key = `room ${r.type} ${r.width} ${r.level} ${dark} ${crew.map((c) => c.id).join()}`;
  return el('div.city-picture' + (dark ? '.dark' : '') + (st.tone === 'busy' ? '.busy' : ''),
    framed(key, 'fill', () => roomScene(r.type, { w: 374, h: 168, width: r.width, level: r.level, dark, crew })));
}

// ------------------------------------------------------- what it makes ---

const UNIT = { beds: 'beds', air: 'people breathing', store: 'more scrap held', wear: 'wear undone', research: 'research', power: 'power' };

/** What it makes now, large, and what it eats, small. */
function makes(s, r, def) {
  const cap = roomCapability(s, r);
  const load = powerPicture(s).load[r.id] ?? 1;
  const out = yields(s, r).map((y) =>
    el('div.city-make' + (y.value > 0 && (r.powered || y.key === 'beds' || y.key === 'store') ? '' : '.none'),
      resIcon(y.key, 28),
      el('b', amount('makes', r.powered || y.key === 'beds' || y.key === 'store' ? y.value : 0)),
      el('span', UNIT[y.key] || y.name.toLowerCase())));
  const eats = Object.entries(def.consumes || {})
    .map(([k, v]) => [k, k === 'power' ? roomDraw(s, r, cap) : v * cap * load])
    .filter(([, v]) => v >= 0.05)
    .map(([k, v]) => `${amount('makes', v)} ${k}`);
  const use = useOf(r.type);
  return el(
    'div.city-makes',
    out.length ? el('div.city-make-row', out) : null,
    use ? el('div.city-use', use + '.') : null,
    el('div.city-eats', [
      Object.keys(def.produces || {}).length || def.provides?.research || def.provides?.maintenance ? 'Each shift.' : '',
      eats.length ? `Uses ${eats.join(', ')}.` : '',
      load < 0.995 && cap > 0 ? `Running at ${Math.round(load * 100)}%, which is all the silo needs.` : '',
    ].filter(Boolean).join(' '))
  );
}

/** "Food 7.1 → 9.5", for the button that promises it. */
function lift(before, after) {
  return after
    .map((a) => ({ a, b: before.find((x) => x.key === a.key)?.value || 0 }))
    .filter(({ a, b }) => amount('makes', a.value) !== amount('makes', b))
    .map(({ a, b }) => `${a.name} ${amount('makes', b)}${a.unit || ''}\u00a0→\u00a0${amount('makes', a.value)}${a.unit || ''}`)
    .join(', ');
}

// ------------------------------------------------- the one thing to do ---

/**
 * The single action that matters most for the state the room is in:
 * { label, sub, run, disabled, say }. Null while there is nothing to press.
 */
function mainAction(store, r, def, posts, card, shell) {
  const s = store.state;
  const done = (actions, text) => {
    store.dispatchAll(actions);
    toast(text);
    card.redraw();
  };

  if (r.found) {
    const f = forecastRestore(s, r.id);
    const { check } = f;
    const short = f.posts && check.crew.length < f.posts
      ? el('div.city-why', check.crew.length ? `Wants ${people(f.posts)}, ${check.crew.length} free.` : `Wants ${people(f.posts)}. Nobody is free.`)
      : null;
    return {
      label: 'Restore',
      sub: check.ok ? costText(check.cost) : check.reason,
      disabled: !check.ok,
      say: [
        el('div.city-say-head', 'If you switch it on:'),
        useOf(r.type) ? el('div.city-use', useOf(r.type)) : null,
        changeLines(f.changes, 3),
        short,
        powerLine(f, def),
      ],
      run: () => done(restore(store.state, r.id), `The ${def.name} is back on.`),
    };
  }
  if (underWork(s, r)) return null;

  const hurt = r.breached || r.condition < BAL.silo.condition.penaltyBelow;
  if (hurt) {
    const fix = canRepair(s, r.id);
    return {
      label: fix.partial ? 'Patch up' : 'Repair',
      sub: fix.ok ? `${costText(fix.cost)}. ${Math.round(r.condition)} → ${Math.round(r.condition + fix.points)} condition` : fix.reason,
      disabled: !fix.ok,
      run: () => done(repair(store.state, r.id), fix.partial ? 'Patched as far as the stores allow.' : `The ${def.name} is mended.`),
    };
  }

  const open = posts - r.staff.length;
  if (def.staff && open > 0) {
    const hands = freeHands(s, def).slice(0, open);
    if (hands.length || !r.staff.length) {
      const with_ = {
        ...r,
        staff: [...r.staff, ...hands.map((c) => c.id)],
      };
      const gain = hands.length
        ? lift(yields(s, r), yields({ ...s, citizens: working(s, hands) }, with_))
        : '';
      return {
        label: hands.length ? `Send ${people(hands.length)}` : 'Nobody is free',
        sub: hands.length ? gain || hands.map(fullName).join(', ') : 'Take someone off another job below',
        disabled: !hands.length,
        run: () => done(
          hands.map((c) => ({ type: 'CITIZEN_ASSIGN', citizenId: c.id, roomId: r.id })),
          hands.length === 1 ? `${fullName(hands[0])} starts work.` : `${people(hands.length)} start work.`
        ),
      };
    }
  }

  if (r.upgradingUntilCycle > s.clock.cycle) {
    return {
      say: [
        el('div.city-busy', `Going to rank ${r.level + 1}. ${shifts(r.upgradingUntilCycle - s.clock.cycle)} left, and it keeps running.`),
        meter(BAL.silo.upgrade.downtimeCycles - (r.upgradingUntilCycle - s.clock.cycle), BAL.silo.upgrade.downtimeCycles),
      ],
    };
  }
  if (r.level < BAL.silo.upgrade.maxLevel && rankHelps(def)) {
    const up = canUpgrade(s, r.id);
    const gain = lift([...yields(s, r), ...serves(s, r)], [...afterUpgrade(s, r), ...serves(s, { ...r, level: r.level + 1 })]);
    return {
      label: `Upgrade to rank ${r.level + 1}`,
      sub: up.ok ? `${costText(up.cost)}${gain ? `. ${gain}` : ''}` : up.reason,
      disabled: !up.ok,
      run: () => done(upgrade(store.state, r.id), `${def.name}: rank ${r.level + 1} in ${shifts(BAL.silo.upgrade.downtimeCycles)}.`),
    };
  }
  return null;
}

/** People with no post, best at this first. */
function freeHands(s, def) {
  const skill = def.staff.skill;
  const score = (c) => workFactor(c, skill);
  return employableCitizens(s).filter((c) => !c.job).sort((a, b) => score(b) - score(a) || a.id - b.id);
}

function working(s, hands) {
  const citizens = { ...s.citizens };
  for (const c of hands) citizens[c.id] = { ...c, status: 'working' };
  return citizens;
}

function bigButton(act) {
  if (!act.label) return null;
  return el('button.btn.primary.city-go', {
    type: 'button', title: textOf(act.sub), disabled: act.disabled, onclick: act.run,
  },
  el('span.city-go-main', act.label),
  ' ', act.sub ? el('span.city-go-sub', act.sub) : null);
}

const textOf = (x) => (typeof x === 'string' ? x : '');

// ----------------------------------------------------------- next door ---

function beside(s, r, def) {
  const got = r.found ? [] : boosts(s, r);
  const lines = neighbourLines({ beside: got, helps: [] });
  if (!lines.length) {
    const better = goodPartners(r.type).slice(0, 2).map((t) => getRoom(t).name);
    if (!better.length) return null;
    lines.push(el('div.city-beside.hint', `Works better beside ${better.join(' or ')}.`));
  }
  return el('div.city-next', lines);
}

// ------------------------------------------------------------- details ---

function detailBlock(store, r, def, posts, card, refitWhy, open, remember) {
  const s = store.state;
  const kids = [];
  if (def.staff && !r.found) kids.push(crewBlock(store, r, def, posts, card));

  if (!r.found) {
    const fix = canRepair(s, r.id);
    kids.push(
      el('div.city-line', el('span', 'Condition'), el('b.mono', `${Math.round(r.condition)}`)),
      meter(r.condition, 100, r.condition < BAL.silo.condition.penaltyBelow ? 'bad' : 'good')
    );
    if (r.condition >= BAL.silo.condition.penaltyBelow && r.condition < BAL.silo.condition.start - 1) {
      kids.push(button(fix.ok ? `Repair: ${costText(fix.cost)}` : fix.reason, {
        class: 'wide',
        disabled: !fix.ok,
        onclick: () => {
          store.dispatchAll(repair(store.state, r.id));
          toast(`The ${def.name} is mended.`);
          card.redraw();
        },
      }));
    }
  }

  const section = sectionFor(r.floor);
  if (section && suitsSection(r.floor, def)) {
    kids.push(el('p.city-fine', `${section.name}: the ${def.name} can grow to ${bays(maxWidthOn(r.floor, def))} here.`));
  }
  if (def.canMerge) kids.push(el('p.city-fine', 'Put the same room beside it at the same rank and they become one wider room.'));
  if (def.desc) kids.push(el('p.city-fine', def.desc));

  if (r.found && !r.locked) {
    const bar = canLock(s, [r.id]);
    kids.push(
      el('p.city-fine', 'Thieves hide in dark rooms. A locked one stays as it is, and you can restore it whenever you like.'),
      button(bar.ok ? `Lock it up: ${costText(bar.cost)}` : bar.reason, {
        class: 'wide',
        disabled: !bar.ok,
        onclick: () => {
          store.dispatchAll(lock(store.state, [r.id]));
          toast(`The ${def.name} is locked.`);
          card.redraw();
        },
      })
    );
  }
  const strip = canDemolish(s, r.id);
  kids.push(button('Strip out', {
    class: 'danger wide',
    disabled: !strip.ok,
    title: strip.reason,
    onclick: () => confirmStrip(store, r, def, card),
  }));
  if (!strip.ok && strip.reason !== refitWhy) kids.push(el('p.city-fine', strip.reason));

  const box = el('details.city-details', { open }, el('summary', def.staff && !r.found ? `Crew and details · ${r.staff.length}/${posts}` : 'Details'), kids);
  box.addEventListener('toggle', () => remember(box.open));
  return box;
}

function crewBlock(store, r, def, posts, card) {
  const s = store.state;
  const skill = def.staff.skill;
  const rows = r.staff.map((id) => s.citizens[id]).filter(Boolean).map((c) =>
    el(
      'div.row',
      el('div.row-main',
        el('div.row-title', fullName(c)),
        el('div.row-sub', `${humanise(skill)} ${Math.round(c.skills[skill] || 0)}, works at ${Math.round(workFactor(c, skill) * 100)}%`)),
      button('Remove', {
        class: 'ghost',
        onclick: () => {
          store.dispatch({ type: 'CITIZEN_ASSIGN', citizenId: c.id, roomId: null });
          card.redraw();
        },
      })
    ));
  return el(
    'div.city-crew',
    rows,
    r.staff.length < posts
      ? button('Choose someone', { class: 'wide', onclick: () => pickCrew(store, r.id, def, card.redraw) })
      : null
  );
}

function pickCrew(store, roomId, def, done) {
  const s = store.state;
  const skill = def.staff.skill;
  const candidates = employableCitizens(s)
    .filter((c) => c.job?.roomId !== roomId)
    // Free people first: taking someone off a job leaves a hole somewhere else.
    .sort((a, b) => (a.job ? 1 : 0) - (b.job ? 1 : 0) || workFactor(b, skill) - workFactor(a, skill))
    .slice(0, 60);

  const body = el('div');
  if (!candidates.length) body.appendChild(emptyState('Everyone is already here.'));
  for (const c of candidates) {
    const top = topSkill(c);
    const from = c.job ? getRoom(s.silo.rooms[c.job.roomId]?.type)?.name : null;
    body.appendChild(
      row({
        title: fullName(c),
        sub: [
          `${humanise(skill)} ${Math.round(c.skills[skill] || 0)}.`,
          slowedBy(c),
          from ? `Works in the ${from}.` : `Free. Best at ${humanise(top.skill).toLowerCase()}.`,
        ].filter(Boolean).join(' '),
        value: Math.round(workFactor(c, skill) * 100) + '%',
        onclick: () => {
          store.dispatch({ type: 'CITIZEN_ASSIGN', citizenId: c.id, roomId });
          h.close();
          toast(`${fullName(c)} starts work.`);
          done?.();
        },
      })
    );
  }
  const h = modal({ title: 'Who works here', body, actions: [button('Cancel', { onclick: () => h.close() })] });
}

/** What keeps somebody well under what their skill is worth, or null. */
function slowedBy(c) {
  const [what, share] = [
    ['Unwell.', c.health / 100],
    ['Getting old.', c.vitality / 100],
    ['Unhappy.', 1 - BAL.jobs.moraleWeight * (1 - c.morale / 100)],
  ].sort((a, b) => a[1] - b[1])[0];
  return share < BAL.jobs.slowBelow ? what : null;
}

/** Stripping leaves bare bays, so it asks and says what is lost. */
export function confirmStrip(store, r, def, parent) {
  const s = store.state;
  const { refund } = canDemolish(s, r.id);
  const f = forecastStrip(s, r.id);
  const only = onlyOne(s, r);
  const h = modal({
    title: `Strip out the ${def.name}?`,
    body: el(
      'div.city-loss',
      only ? el('div.city-warn', only) : null,
      changeLines(f.changes, 3),
      powerLine(f),
      el('p.city-fine', [
        `Leaves ${bays(r.width)} empty${refund.scrap ? ` and gives back ${costText(refund)}` : ''}.`,
        r.staff.length ? `${people(r.staff.length)} will need new work.` : '',
        r.level > 1 && !r.found ? `Its rank ${r.level} is lost.` : '',
        'To put another room here, use Refit instead.',
      ].filter(Boolean).join(' '))
    ),
    actions: [
      button('Cancel', { onclick: () => h.close() }),
      button('Strip it out', {
        class: 'danger',
        onclick: () => {
          store.dispatchAll(demolish(store.state, r.id));
          h.close();
          parent?.close();
          toast(`The ${def.name} is gone.`);
        },
      }),
    ],
  });
}

export default openRoom;
