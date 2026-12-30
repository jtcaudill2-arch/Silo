/**
 * levelActs.js: what can be done with a level that has something on it: make
 * it better, or all of its kind at once, make it Grand, turn it into something
 * else, swap it with another one, and give it a name.
 */
import { BAL } from '../config/balance.js';
import { getRoom, titleOf, several, betterTo } from '../data/rooms.js';
import { NICE_NAMES } from '../data/levelNames.js';
import { reckon, roomOn, isNear, isBusy, reachOf } from '../sim/reckon.js';
import { comforts } from '../sim/comfort.js';
import { grandSpot } from '../sim/guide.js';
import { raise, raiseCost, raiseAll, alike, lower, makeGrand, grandsLeft, grandCost, nextGrand, swap, rename, rankFrom, most, wouldReach } from '../sim/build.js';
import { squads } from '../sim/fights.js';
import { peopleBy } from '../sim/guests.js';
import { tried } from '../core/preview.js';
import { el, openSheet, topSheet, closeSheets, head, act, turns, price, emblem } from './kit.js';
import { ui, choose, would } from './ctx.js';
import { openBuild } from './build.js';
import { mainNumber, many, people, names } from './words.js';
import { strip, plate, above } from './strip.js';
import { roughOn } from './where.js';

const S = BAL.silo;

// ------------------------------------------------------------ better, and Grand ---

const nod = (x) => { x.classList.remove('nod'); void x.offsetWidth; x.classList.add('nod'); };

/** What comes of it, in one line. A bigger squad is no more help at the door once there are enough to fill it, and nobody gets off a train where nobody fits in. */
const gives = (s, type, rank) => (type === 'station' && !peopleBy(s) ? 'More people would come with each train, but the silo is full.' : type === 'barracks' && squads(s).reduce((n, q) => n + q.who.length, 0) >= BAL.fight.most ? 'More than can fight at the Gate at once. One squad can go outside while the others guard.' : betterTo(type, rank));

/** The next step up: how it will look, what it gives and what it costs. */
export function better(s, room, opts) {
  const next = room.rank + 1, def = getRoom(room.type);
  if (def.fixed) return null;
  if (next > S.ranks) return grand(s, room, opts);
  const a = raise(s, room.floor), name = next === S.ranks ? 'the Best' : 'Better', moved = a.ok || a.short ? turns(would(a), mainNumber(room.type), 1) : [];
  const one = isNear(room.type) && (grandsLeft(s) > 0 || grandSpot(s, true)?.id === room.id), paid = one && grandCost(s); // "One more place can be Grand" leads here, so it is said here too
  return el(`button.better${a.ok ? '' : '.off'}`, { type: 'button', dataset: { act: `raise-${next}` }, 'aria-disabled': a.ok ? undefined : 'true', onclick: (e) => {
    const now = ui.state, b = raise(now, room.floor);
    if (!b.ok) nod(e.currentTarget);
    choose(b, { sound: 'upgrade', quiet: true });
  } },
  strip(room.type, { rank: next }),
  el('span.better-top', el('b', `Make ${def.many ? 'them' : 'it'} ${name}`), a.cost ? price(a.cost) : null),
  moved.length ? el('span.better-line.up', moved) : null, el('span.better-line', gives(s, room.type, next)), one ? el('span.better-line', `${next === S.ranks ? 'Then' : 'Once it is the Best'} you may make it Grand${paid ? `, for ${paid} scrap` : ''}. It would reach ${people(grandNear(s, room))}.`) : null,
  a.ok ? null : el('span.better-off', emblem(a.short ? 'wait' : 'lock', 20), a.why));
}

/**
 * A whole kind at once: one thing to decide, and to save up for, instead of
 * six. With scrap for some of them it can be those, the most useful ones.
 * `rank`: only the ones that are that good now. Without it, the plainest.
 */
export function allBetter(s, type, rank = null) {
  if (getRoom(type).fixed) return null;
  const from = [1, 2].find((k) => (!rank || k === rank) && most(s) >= rankFrom(k + 1) && alike(s, type, k).length >= S.together);
  if (!from) return null;
  const all = alike(s, type, from).length, have = Object.values(s.silo.rooms).filter((x) => x.type === type).length, some = Math.floor(s.stores.scrap / raiseCost({ type, rank: from }));
  const name = several(type), how = from + 1 === S.ranks ? 'the Best' : 'better', first = mainNumber(type);
  const card = (id, n, text) => {
    const a = raiseAll(s, type, from, n), moved = turns(would(a), first, 1), up = moved.length ? 0 : felt(s, a).up, back = () => lower(ui.state, a.raised);
    return el(`button.better.lot${a.ok ? '' : '.off'}`, { type: 'button', dataset: { act: id }, 'aria-disabled': a.ok ? undefined : 'true', onclick: (e) => {
      if (!a.ok) nod(e.currentTarget);
      if (!choose(a, {
        title: `${n === have ? `All ${n}` : n} ${name} are ${how}.`, first, line: up ? `${people(up)} like it better at home.` : '', sound: 'upgrade',
        buttons: [['Undo', () => choose(back(), { title: 'As it was.', line: 'You have all the scrap back.', sound: 'cancel' })]], still: () => back().ok,
      })) return;
      closeSheets(true);
      const { from: top, to: end } = ui.renderer.visibleFloorRange(), { floors } = a.raised;
      if (!floors.some((k) => k > top && k < end)) ui.renderer.focusFloor(floors[0], false, BAL.feel.levelAt);
    } },
    el('span.better-top', el('b', text), price(a.cost)), el('span.better-line', moved.length ? moved : up ? `${people(up)} would like it better at home.` : gives(s, type, from + 1)),
    a.ok ? null : el('span.better-off', emblem('wait', 20), a.why));
  };
  return [card('raise-all', all, `Make ${all === have ? `all ${all}` : `${all} of ${have}`} ${name} ${how}`), some > 1 && some < all ? card('raise-some', some, `Only ${some} of them now`) : null];
}

/** How many people would live near it if it were Grand. */
const grandNear = (s, room) => wouldReach(s, room.floor, room.type, { rank: S.ranks, grand: true }).near;

/** At the top of its kind. One of the few that may be Grand, or one more of them for scrap, or nothing more to do. */
function grand(s, room, opts) {
  if (!isNear(room.type)) return null;
  if (room.grand) return el('div.grand-one', emblem('crown', 32), el('p', el('b', 'It is Grand.'), ` It reaches ${reachOf(room)} levels up and down.`));
  const a = makeGrand(s, room.floor), left = grandsLeft(s), title = grandCost(s) ? 'One more place may be Grand.' : `You may make ${left === 1 ? 'one place' : `${left} places`} Grand.`;
  if (!a.ok && !a.short) return nextGrand(s) && !left ? el('div.grand-one.not', emblem('crown', 28), el('p', `At ${nextGrand(s)} people you may make ${nextGrand(s) === BAL.grand.at[0] ? 'one' : 'one more'} place Grand.`)) : null;
  return el('div.grand-ask', el('div.grand-one', emblem('crown', 36), el('p', el('b', title), ` ${left > 1 ? 'Each reaches' : 'It reaches'} ${reachOf({ ...room, grand: true })} levels up and down, not ${reachOf(room)}. On this level it would reach ${people(grandNear(s, room))}.`)),
    act(opts.sure ? 'Yes, this one' : 'Make this one Grand', { id: opts.sure ? 'grand-sure' : 'grand', cost: a.cost, off: a.ok ? '' : a.why, onclick: () => {
      if (!opts.sure) { opts.sure = true; topSheet().refresh(); return; }
      choose(makeGrand(ui.state, room.floor), { sound: 'won', quiet: true });
    } }));
}

// ------------------------------------------------------------ the small things ---

export function smallActs(s, room) {
  const one = (id, icon, text, onclick) => el('button.small-one', { type: 'button', dataset: { act: id }, onclick }, emblem(icon, 28), text);
  return el('div.small-acts', one('swap', 'swap', 'Swap places', () => openSwap(room.floor)), one('turn', 'refit', 'Turn into something else', () => openBuild({ floor: room.floor })));
}

// -------------------------------------------------------------------- swapping ---

const FEW = 8;
/** Which level it changes places with: from the list, or by tapping it in the silo. `to`: the one that comes picked. */
export function openSwap(n, to = null) {
  const opts = { to, all: false };
  const can = (s, k) => k !== n && s.silo.floors[k - 1]?.open && !s.silo.floors[k - 1].lodgers && !(roomOn(s, k) && (getRoom(roomOn(s, k).type).fixed || isBusy(s, roomOn(s, k))));
  const pick = (k) => { opts.to = opts.to === k ? null : k; if (opts.to) above(opts.to); topSheet().refresh(); };
  const sheet = openSheet('swap', () => {
    const s = ui.state, room = roomOn(s, n);
    if (!room) return [head('It is gone')];
    // Another just like it would change nothing, so it is not in the list.
    const twin = (x) => x?.type === room.type && x.rank === room.rank && !x.grand === !room.grand;
    const list = s.silo.floors.map((f) => f.n).filter((k) => can(s, k) && !twin(roomOn(s, k))).sort((a, b) => Math.abs(a - n) - Math.abs(b - n) || a - b);
    const met = {}, two = (k) => { const x = roomOn(s, k)?.type || ''; return (met[x] = (met[x] || 0) + 1) <= 2; }; // the nearest two of each kind, or it is seven Scrapyards
    const shown = opts.all ? [...list] : list.filter(two).slice(0, FEW);
    if (opts.to && !shown.includes(opts.to)) shown.push(opts.to);
    const a = opts.to ? swap(s, n, opts.to) : null;
    return [
      head('Swap places', `${titleOf(room)}, level ${n}, with:`),
      ...shown.sort((x, y) => x - y).map((k) => { const x = roomOn(s, k); return el(`button.swap-row${opts.to === k ? '.on' : ''}`, { type: 'button', dataset: { floor: String(k) }, 'aria-pressed': opts.to === k ? 'true' : 'false', onclick: () => pick(k) }, plate(k), x ? strip(x.type, { rank: x.rank }) : strip('empty'), el('b', x ? titleOf(x) : 'Empty')); }),
      shown.length < list.length ? el('button.more', { type: 'button', dataset: { act: 'all' }, onclick: () => { opts.all = true; topSheet().refresh(); } }, `Show all ${list.length} levels`) : null,
      a ? el('div.sheet-foot', act(`Swap ${n} and ${opts.to}`, { id: 'swap', cost: a.cost, off: a.ok ? '' : a.why, sub: a.ok ? moves(s, a, n, opts.to) : null, onclick: () => {
        const to = opts.to;
        // Back costs nothing, but only while both levels may still be moved.
        const back = () => { const b = swap(ui.state, n, to), can = b.ok || b.short; return { ...b, ok: can, why: can ? '' : b.why, cost: 0, actions: can ? [{ type: 'SWAP', a: n, b: to }, { type: 'STORES', add: { scrap: a.cost } }] : [] }; };
        if (!choose(swap(ui.state, n, to), { title: `Levels ${n} and ${to} have changed places.`, sound: 'lift', buttons: [['Swap back', () => choose(back(), { title: 'As it was.', line: 'You have all the scrap back.', sound: 'cancel' })]], still: () => back().ok })) return;
        closeSheets(true); ui.renderer.focusFloor(to, false, BAL.feel.levelAt);
      } })) : null,
    ];
  }, { label: 'Swap places', through: (k) => { if (k === n) return; if (can(ui.state, k)) pick(k); else closeSheets(); } });
  queueMicrotask(() => { above(n, { whole: true }); if (to) sheet.node.querySelector('.swap-row.on')?.scrollIntoView({ block: 'center' }); });
  return sheet;
}

/** How many people would like it better at home after `a`, how many would not, and the first of the empty Homes to change. `to`: where a level ends up. */
function felt(s, a, to = (n) => n) {
  const then = tried(s, a.actions), now = comforts(s), later = comforts(then), r = reckon(s);
  let up = 0, down = 0, bare = '', rough = [];
  for (const h of r.homes) {
    const at = to(h.floor), is = now.homes.get(h.id), will = later.homes.get(roomOn(then, at).id) || { value: 0 }, d = will.value - is.value, who = r.living.get(h.id).length;
    if (d > 0) up += who; else if (d < 0) down += who;
    if (will.word === 'Rough' && is.word !== 'Rough') rough.push(at);
    else if (!who && will.word && will.word !== is.word) bare ||= `Homes on level ${at} would go from ${is.word} to ${will.word}.`;
  }
  return { up, down, bare, rough, beds: reckon(then).beds - r.beds };
}

/** What a swap does to people's homes: "12 people would like it better at home." Or to the ones nobody lives in: "Homes on level 3 would go from Rough to Plain." And how many beds anybody new would take: an empty one in Rough Homes is none. */
function moves(s, a, x, y) {
  const { up, down, bare, rough, beds } = felt(s, a, (n) => (n === x ? y : n === y ? x : n)), room = beds ? ` You would have ${many(Math.abs(beds), beds > 0 ? 'more bed' : 'bed fewer', beds > 0 ? 'more beds' : 'beds fewer')}.` : '';
  const say = names([up && `${people(up)} would like it better at home`, down && `${up ? down : people(down)} would not${up ? '' : ' like it as much at home'}`].filter(Boolean));
  return `${rough.length ? `${say ? `${say}. ` : ''}${roughOn(rough.sort((p, q) => p - q))}` : say ? `${say}.` : bare || (room ? '' : 'It is all the same to people at home.')}${room}`.trim();
}

// ---------------------------------------------------------------------- a name ---

/** Small, and at the top, so the phone's keyboard does not cover it. */
export function openRename(n) {
  const room = roomOn(ui.state, n), was = room.name || '', kind = titleOf({ ...room, name: '' });
  let text = was;
  const save = () => { choose(rename(ui.state, n, text), { quiet: true }); topSheet()?.close(); };
  const field = el('input.name-field', { type: 'text', id: 'level-name', maxLength: BAL.meta.nameLength, value: was, placeholder: kind, autocomplete: 'off', autocapitalize: 'sentences', enterkeyhint: 'done', 'aria-label': 'Its name', oninput: () => { text = field.value; }, onkeydown: (e) => { if (e.key === 'Enter') save(); } });
  const ideas = NICE_NAMES[room.type] || [], some = Array.from({ length: Math.min(3, ideas.length) }, (_, i) => ideas[(n + i) % ideas.length]);
  const sheet = openSheet('rename', () => [
    head('What is it called?', `Level ${n}`), field,
    some.length ? el('div.ideas', some.map((t) => el('button.idea', { type: 'button', onclick: () => { text = field.value = t; } }, t))) : null,
    el('div.level-pair', was ? act(`Just ${kind}`, { id: 'plain-name', kind: 'plain', onclick: () => { text = ''; save(); } }) : null, act('Call it that', { id: 'save-name', onclick: save })),
  ], { label: 'A name for it' });
  field.focus();
  return sheet;
}
