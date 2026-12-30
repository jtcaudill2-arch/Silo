/**
 * gate.js: whoever is waiting at the Gate. All of them, who they are, what they
 * are good at, and whether there is a bed for each. With one for each they come
 * in by themselves. Else the player lets in as many as there are beds for,
 * builds first, or sends them on.
 */
import { TALENTS } from '../data/rooms.js';
import { BAL } from '../config/balance.js';
import { waiting, welcome, turnAway, nobodyComes } from '../sim/groups.js';
import { reckon, isFull, bedsIn, bedsAt } from '../sim/reckon.js';
import { raise } from '../sim/build.js';
import { isChild } from '../sim/people.js';
import { openSheet, closeSheets, head, act, el, emblem, faceOf, note, stars } from './kit.js';
import { ui, choose } from './ctx.js';
import { openMeet } from './legends.js';
import { openBuild, freeLevels } from './build.js';
import { many, people, goodAt } from './words.js';
import { upper } from './squads.js';
import { soonText } from './today.js';
import { together, whoTheyAre } from './families.js';
import { crowd, whoWaits, fromLine } from './crowd.js';
import { pair } from './pair.js';

const SKILL = { growing: 'skill_farming', machines: 'skill_mechanics', medicine: 'skill_medicine', science: 'skill_science', fighting: 'skill_combat' };

export function openGate() {
  if (ui.state.door) return openMeet();
  if (!ui.state.group) return null;
  let who = null, sure = false;
  return openSheet('gate', (sheet) => {
    const s = ui.state, w = waiting(s);
    if (!w) return [head('They have gone')];
    const n = w.people.length, groups = together(w.people), a = welcome(s), one = w.people.find((p) => p.id === who) || null, somebody = w.somebody && w.people.find((p) => p.id === w.somebody.id), full = isFull(s), tall = globalThis.innerHeight <= 700 ? 176 : 236;
    const pick = (p) => { who = p && p.id !== who ? p.id : null; sheet.refresh(); };
    return [
      el('div.gate-picture', { role: 'img', 'aria-label': `${people(n)}. ${whoTheyAre(groups)}.` }, crowd(w.id, groups, { h: tall, from: w.from, silo: w.silo ?? null, picked: who, onPick: pick })),
      one ? about(one) : el('header.gate-who', el('h2', whoWaits(w, n)), el('p', fromLine(w) || `${whoTheyAre(groups)}.`)),
      !one && somebody ? el('button.gate-somebody', { type: 'button', dataset: { act: 'somebody' }, onclick: () => pick(somebody) }, faceOf(somebody, s), el('span', w.somebody.text)) : null,
      el('div.gate-good', w.good.map(([t, k]) => el('span', emblem(SKILL[t], 24), upper(TALENTS[t].name), el('b', String(k)))), w.children ? el('span', emblem('child', 24), 'Children', el('b', String(w.children))) : null),
      full ? note(nobodyComes(s), 'close') : w.beds < n ? pair('homes', w.beds, n, 'free', beds(s, w, n)) : note(beds(s, w, n)),
      w.feeds ? null : note('There would not be enough to eat and drink for all of them.', 'bad'),
      el('button.away', { type: 'button', dataset: { act: sure ? 'away-sure' : 'away' }, onclick: () => { if (!sure) { sure = true; sheet.refresh(); return; } if (choose(turnAway(ui.state), { title: w.silo ? 'They went home.' : 'They went on.', line: 'Nobody was let in.', sound: 'depart' })) closeSheets(true); } }, sure ? (w.silo ? 'Send them home for good?' : 'Send them away for good?') : w.silo ? 'Send them home' : 'Send them away'),
      el('div.sheet-foot', el('div.level-pair',
        a.ok ? act(a.rest ? `Let ${a.who.length} of them in` : n === 1 ? 'Let them in' : 'Let them all in', { id: 'in', onclick: letIn }) : null,
        ...(full || w.beds + w.coming.beds >= n ? [] : moreBeds(s, !a.ok)))),
    ];
  }, { label: 'People at the Gate' });
}

/** In they come, and the silo shows it. */
function letIn() {
  const a = welcome(ui.state), n = a.who.length;
  if (!choose(a, { title: n === 1 ? `${a.who[0].firstName} came in.` : `${people(n)} came in.`, line: a.rest ? `${a.rest} ${a.rest === 1 ? 'is' : 'are'} still waiting for a bed.` : 'They are finding somewhere to live.', sound: 'birth' })) return;
  closeSheets(true);
  ui.renderer.focusFloor(1, false, BAL.feel.levelAt);
}

/** Where a bed for the others would come from: one more level of Homes, and with no level free the Homes there are, made better. `alone`: there is nothing else to press. */
function moreBeds(s, alone) {
  const r = reckon(s), up = freeLevels(s).length ? null : r.homes.filter((h) => !r.rough.has(h.id)).map((h) => ({ h, a: raise(s, h.floor) })).filter(({ a }) => a.ok || a.short).sort((x, y) => x.a.cost - y.a.cost)[0];
  const build = (kind) => act('Build Homes for them', { id: 'homes', kind, sub: alone && kind === 'main' ? 'They will wait while you do.' : null, onclick: () => openBuild({ type: 'residences', helps: ['residences'], need: 'homes' }) });
  if (!up) return [build(alone ? 'main' : 'plain')];
  return [act('Better Homes', { id: 'homes-better', kind: alone ? 'main' : 'plain', cost: up.a.cost, off: up.a.ok ? '' : up.a.why, sub: `${bedsAt('residences', up.h.rank + 1) - bedsIn(up.h)} more beds at once.`, onclick: () => choose(raise(ui.state, up.h.floor), { sound: 'upgrade', quiet: true }) }), alone ? build('plain') : null];
}

/** One of them, tapped in the picture. */
const about = (p) => el('header.gate-who', el('h2', `${p.firstName} ${p.lastName}`), el('p', isChild(p) ? (p.age < 1 ? 'A baby.' : `${many(Math.floor(p.age), 'year', 'years')} old.`) : [`${goodAt(p)}. `, stars(p.stars)]));

/** Whether there is room for all of them, and else what comes of it: said right after how many free beds there are. */
function beds(s, w, n) {
  const when = soonText(s.clock, w.left), time = /^in /.test(when) ? when.replace('in ', '') : `until ${when}`, off = w.silo ? 'home' : 'on', rest = n - w.now; // people of another silo have somewhere to go back to
  if (w.beds >= n) return `You have ${w.beds === n ? 'just enough beds' : `${w.beds} free beds`}. ${w.feeds ? `They will come in by themselves ${soonText(s.clock, 1)}.` : `They will wait ${time}.`}`;
  if (w.coming.beds) {
    const none = n - w.beds - w.coming.beds;
    return `${w.coming.beds} more ${soonText(s.clock, w.coming.parts)}. ${none <= 0 ? 'They are waiting.' : `${none} of them would still have none.`}`;
  }
  return `${w.now && w.now < w.beds ? 'Families stay together. ' : ''}${!w.now ? 'They will' : rest === 1 ? 'One would' : `${rest} would`} wait ${time}, and then go ${off}.`;
}
