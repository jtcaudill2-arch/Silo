/**
 * families.js: the couples in the Homes, and giving two of them a day there.
 * families(state) is the nodes the Homes sheet shows of them.
 */
import { BAL } from '../config/balance.js';
import { SUPPLIES, TALENTS } from '../data/rooms.js';
import { couples, childOf, startFamily } from '../sim/lives.js';
import { easyCouple } from '../sim/advice.js';
import { nameOf } from '../sim/people.js';
import { el, act, faceOf, known, label, note, stars } from './kit.js';
import { ui, choose, would } from './ctx.js';
import { move } from './words.js';
import { soonText } from './today.js';
import { openPerson } from './people.js';

const MOST = 4; // couples shown at once
const NUMBERS = [...Object.keys(SUPPLIES), 'meals', 'strength'];

const lower = (text) => text[0].toLowerCase() + text.slice(1);
const both = (a, b) => `${a.firstName} and ${b.firstName}`;
const pair = (state, ...two) => el('span.pair', two.map((p) => faceOf(p, state, { small: true, title: nameOf(p), onclick: () => openPerson(p.id) })));
const row = (state, a, b, ...words) => el('div.couple', pair(state, a, b), el('span.couple-words', el('b', both(a, b)), words));

/** What a day without them does to the numbers. */
const cost = (answer) => would(answer).filter((c) => NUMBERS.includes(c.key) && known(c) && Math.round(c.from) !== Math.round(c.to));
/** "Food +19 → +10", with no "a day": the button says how long it is for. */
const turned = (c) => { const m = move(c); return el(`span.turn${m.bad ? '.down' : ''}`, `${m.name} `, el('i', m.from), ' → ', el('b', m.to)); };

/**
 * Whoever can be spared comes first, then whoever leaves the fewest numbers
 * falling. A few are shown, and of those as many trades as there are: what the
 * child will be is the thing to choose.
 */
function easiest(state, list) {
  const easy = easyCouple(state), first = (c) => !!easy && c.a.id === easy[0].id && c.b.id === easy[1].id;
  const order = list.map((c) => ({ ...c, child: childOf(state, c.a, c.b) })).sort((x, y) => first(y) - first(x)), kinds = new Set();
  const some = order.filter((c) => !kinds.has(c.child.talent) && kinds.add(c.child.talent));
  return [...some, ...order.filter((c) => !some.includes(c))].slice(0, MOST)
    .map((c) => { const answer = startFamily(state, c.a.id, c.b.id), moved = cost(answer); return { ...c, answer, moved, falls: moved.filter((m) => m.to < 0 && m.to < m.from).length }; })
    .sort((x, y) => first(y) - first(x) || x.falls - y.falls || y.child.stars - x.child.stars);
}

export function families(state) {
  if (!state.lessons.done.family && state.lessons.now !== 'family' && !state.families.length) return []; // one new thing at a time
  const home = state.families.map((f) => ({ a: state.people[f.a], b: state.people[f.b], until: f.until })).filter((f) => f.a && f.b);
  const all = couples(state).filter((c) => !c.a.home), ready = all.filter((c) => !c.why), not = all.filter((c) => c.why);
  const out = [label('Families'), ...home.map((f) => row(state, f.a, f.b, el('span', `At home. A baby comes ${soonText(state.clock, f.until - state.clock.cycle)}.`)))];

  // What stands in the way of all of them is said once.
  const wait = ready.length ? startFamily(state, ready[0].a.id, ready[0].b.id) : null;
  if (!ready.length) out.push(note(home.length ? 'Nobody else is ready for a family today.' : 'Nobody is ready for a family today.'));
  else if (!wait.ok) out.push(note(home.length ? `One couple at a time. ${ready.length === 1 ? 'One more is' : `${ready.length} more are`} ready after them.` : wait.why, home.length ? '' : 'close'));
  else for (const [i, c] of easiest(state, ready).entries()) out.push(offer(state, c, i === 0));

  if (wait?.ok && ready.length > MOST) out.push(rest(ready.length - MOST, 'ready too'));
  if (!ready.length && !home.length) {
    // A hurt arm or a small child is only for now; two children is for good, so they are the last to be named.
    const now = not.filter((c) => !/two children/.test(c.why)), shown = [...now, ...not.filter((c) => !now.includes(c))].slice(0, MOST);
    out.push(...shown.map((c) => row(state, c.a, c.b, el('span', c.why))));
    if (not.length > shown.length) out.push(rest(not.length - shown.length, 'not ready'));
  }
  if (!all.length && !home.length) out.push(note('Two people who work in the same room sometimes fall for each other.'));
  return out;
}

const rest = (n, what) => el('p.couple-rest', `${n} more ${n === 1 ? 'couple is' : 'couples are'} ${what}.`);

/** A couple who could: what the child may be, what the day costs, and the button. */
function offer(state, { a, b, child, answer, moved }, first) {
  return el('div.family', { dataset: { couple: `${a.id}-${b.id}` } },
    row(state, a, b, el('span', `Their child would be ${lower(TALENTS[child.talent].good)}, like ${child.who.firstName}. `, stars(child.stars))),
    act('Give them a day at home', {
      id: 'family', kind: first ? 'main' : 'plain', off: answer.ok ? '' : answer.why,
      sub: moved.length ? [...moved.slice(0, 2).map(turned), el('span', 'for a day')] : 'Nobody will miss them for a day.',
      onclick: () => choose(startFamily(ui.state, a.id, b.id), { title: `${both(a, b)} have a day at home.`, line: `A baby comes ${soonText(ui.state.clock, BAL.people.homeFor)}.`, sound: 'birth', buttons: [] }),
    }));
}
