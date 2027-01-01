/**
 * gate.js: whoever is waiting at the Gate, and the one question about them: open
 * the doors, or not this time. A group from nowhere in particular, people from
 * another silo and one of the twelve all stand on the same page: who they are,
 * and what there would be for everybody with them.
 */
import { TALENTS } from '../data/rooms.js';
import { callBack, families, waiting, welcome, turnAway, withMore } from '../sim/groups.js';
import { low, upper } from '../sim/fights.js';
import { atDoor, letIn } from '../sim/lives.js';
import { isFull } from '../sim/reckon.js';
import { ageOf, isChild, nameOf } from '../sim/people.js';
import { rideIn } from '../render/yard.js';
import { openSheet, closeSheets, head, act, el, emblem, faceOf, stars } from './kit.js';
import { ui, choose, say } from './ctx.js';
import { doorway, titleOf } from './legends.js';
import { openPerson, withoutWork } from './people.js';
import { openBuild } from './build.js';
import { people, goodAt, count, names } from './words.js';
import { soonText } from './today.js';
import { whoTheyAre } from './families.js';
import { crowd, whoWaits } from './crowd.js';

/** People who wait come before one of the twelve, who waits for ever. `famous`: unless it is them who were tapped. */
export function openGate({ famous = false } = {}) {
  if (!ui.state.door && !ui.state.group) return null;
  let who = null;
  return openSheet('gate', (sheet) => {
    const s = ui.state, w = waiting(s);
    if (s.door && (famous || !w)) return theOne(s);
    return w ? theGroup(s, w, who, (p) => { who = p && p.id !== who ? p.id : null; sheet.refresh(); }) : [head('They have gone')];
  }, { label: 'People at the Gate' });
}

function theGroup(s, w, who, pick) {
  const n = w.people.length, one = w.people.find((p) => p.id === who), a = welcome(s), of = families(w.people);
  return [
    el('div.gate-picture', { role: 'img', 'aria-label': `${people(n)}. ${whoTheyAre(of)}.` }, crowd(w.id, of, { h: globalThis.innerHeight <= 700 ? 118 : 218, from: w.from, silo: w.silo ?? null, picked: who, onPick: pick })),
    el('header.gate-who', el('h2', one ? nameOf(one) : whoWaits(w, n)), one ? about(one) : el('p', whoLine(w, of))),
    el('div.gate-faces', of.map((f) => el('span', f.map((p) => faceOf(p, s, { small: true, cls: p.id === who ? '.on' : '', onclick: () => pick(p) }))))),
    enough(withMore(s, n), withoutWork(s)),
    el('div.sheet-foot', ...doors(s, w, a, n)),
  ];
}

/** One of the twelve. They wait until they are let in, so there is nothing to say no to. */
function theOne(s) {
  const { person, legend } = atDoor(s), a = letIn(s);
  return [
    doorway(person),
    el('header.gate-who.famous', el('h2', nameOf(person)), el('b', titleOf(legend)), stars(5, { big: true }), el('p', legend.story)),
    el('div.power', emblem('star', 30), el('span', el('b', legend.power), 'What they bring stays for good.')),
    el('div.sheet-foot', act('Open the doors', { id: 'in', off: a.why, onclick: () => comeIn(letIn(ui.state), [person], { line: legend.power, buttons: [['Their page', () => openPerson(person.id)]] }) }), a.ok ? null : moreBeds()),
  ];
}

/** "Three families with three children. Four are good with machines. One is educated." */
function whoLine(w, of) {
  const [trade, k] = w.good[0] || [], so = (n, what) => (n ? `${upper(count(n))} ${n === 1 ? 'is' : 'are'} ${what}.` : '');
  return [`${whoTheyAre(of)}.`, w.somebody?.text || so(k, k && low(TALENTS[trade].good)), so(w.educated, 'educated')].filter(Boolean).join(' ');
}
/** One of them, tapped. */
const about = (p) => el('p', isChild(p) ? (p.age < 1 ? 'A baby.' : `${ageOf(p)} years old.`) : [`${goodAt(p)}${p.educated ? ', and educated' : ''}. `, stars(p.stars)]);

/** What there would be for everybody, with them: red where it would not be enough. And how many have nothing to do as it is. */
const enough = (w, idle) => el('div.gate-sum', el('p', 'With them you would be ', el('b', String(w.people)), '.'),
  el('div', [['bed', 'Beds', w.beds], ['food', 'Food', w.food], ['water', 'Water', w.water]].map(([icon, word, n]) => el(`span${n < w.people ? '.short' : ''}`, emblem(icon, 28), el('i', `${word} for`, el('b', String(n)))))), idle ? el('p.gate-idle', `${idle} people here have no work yet.`) : null);

/** What can be pressed: the doors, for as many as there are beds for, or more beds first; and not this time. */
function doors(s, w, a, n) {
  const when = soonText(s.clock, w.left), wait = /^in /.test(when) ? `wait ${when.replace('in ', '')} for a bed.` : `wait for a bed until ${when}.`, no = act('Not this time', { id: 'away', kind: 'plain', onclick: () => { const they = ui.state.group; if (choose(turnAway(ui.state), { title: w.silo ? 'They went home.' : 'They went on.', line: 'Others will come.', sound: 'depart', undo: () => callBack(ui.state, they) })) closeSheets(true); } });
  if (a.ok) return [act(a.rest ? `Open the doors to ${a.who.length} of them` : 'Open the doors', { id: 'in', sub: a.rest ? `${a.who.length < w.beds ? 'Families stay together.' : `The other ${a.rest === 1 ? 'one will' : a.rest} ${wait}`}` : null, onclick: () => { const go = welcome(ui.state); comeIn(go, go.who); } }), a.rest ? el('div.level-pair', moreBeds('plain'), no) : no];
  if (isFull(s)) return [act('Open the doors', { off: a.why }), no];
  const soon = w.coming.beds && w.coming.parts <= w.left;
  return [soon ? act('Open the doors', { off: `${w.coming.beds} beds will be ready ${soonText(s.clock, w.coming.parts)}. They wait.` }) : moreBeds('main', `They ${wait}`), no];
}
/** Where a bed for them would come from. */
const moreBeds = (kind = 'plain', sub = null) => act('Build Homes', { id: 'homes', kind, sub, onclick: () => openBuild({ type: 'residences', helps: ['residences'], need: 'homes' }) });

/** In they come, and the glass goes down with the first of them. */
function comeIn(a, who, words = {}) {
  if (!choose(a, { quiet: true, sound: 'birth' })) return;
  closeSheets(true);
  const s = ui.state, floors = [...new Set(who.map((p) => s.people[p.id]?.home).filter(Boolean))].map(Number).sort((x, y) => x - y);
  say({ title: who.length === 1 ? `${nameOf(who[0])} came in.` : `${people(who.length)} came in.`, line: floors.length ? `${who.length === 1 ? 'Their bed is' : 'Their beds are'} on ${floors.length === 1 ? 'floor' : 'floors'} ${names(floors.map(String))}.` : '', ...words });
  rideIn(ui.renderer, s, who);
}
