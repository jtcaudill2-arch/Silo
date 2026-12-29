/**
 * gate.js: whoever is waiting at the Gate. All of them, who they are, what they
 * are good at, and whether there is a bed for each. The player lets them in,
 * builds first, or sends them on.
 */
import { TALENTS } from '../data/rooms.js';
import { BAL } from '../config/balance.js';
import { waiting, welcome, turnAway } from '../sim/groups.js';
import { isChild } from '../sim/people.js';
import { openSheet, closeSheets, head, act, el, emblem, note, stars } from './kit.js';
import { ui, choose } from './ctx.js';
import { openMeet } from './legends.js';
import { openBuild } from './build.js';
import { many, people, goodAt } from './words.js';
import { upper } from './squads.js';
import { soonText } from './today.js';
import { together, whoTheyAre } from './families.js';
import { crowd } from './crowd.js';
import { pair } from './pair.js';

const SKILL = { growing: 'skill_farming', machines: 'skill_mechanics', medicine: 'skill_medicine', science: 'skill_science', fighting: 'skill_combat' };

export function openGate() {
  if (ui.state.door) return openMeet();
  if (!ui.state.group) return null;
  let who = null, sure = false;
  return openSheet('gate', (sheet) => {
    const s = ui.state, w = waiting(s);
    if (!w) return [head('They have gone')];
    const n = w.people.length, groups = together(w.people), a = welcome(s), one = w.people.find((p) => p.id === who) || null, tall = globalThis.innerHeight <= 700 ? 176 : 236;
    const pick = (p) => { who = p && p.id !== who ? p.id : null; sheet.refresh(); };
    return [
      el('div.gate-picture', { role: 'img', 'aria-label': `${people(n)}. ${whoTheyAre(groups)}.` }, crowd(w.id, groups, { h: tall, from: w.from, picked: who, onPick: pick })),
      one ? about(one) : el('header.gate-who', el('h2', w.from === 'asleep' ? `${people(n)} from level ${w.floor}` : `${people(n)} at the Gate`), el('p', `${whoTheyAre(groups)}.`)),
      el('div.gate-good', w.good.map(([t, k]) => el('span', emblem(SKILL[t], 24), upper(TALENTS[t].name), el('b', String(k)))), w.children ? el('span', emblem('child', 24), 'Children', el('b', String(w.children))) : null),
      w.beds < n ? pair('homes', w.beds, n, 'free') : null,
      note(beds(s, w, n), w.beds < n ? 'close' : ''),
      w.feeds ? null : note('There would not be enough to eat and drink for all of them.', 'bad'),
      el('button.away', { type: 'button', dataset: { act: 'away' }, onclick: () => { if (!sure) { sure = true; sheet.refresh(); return; } if (choose(turnAway(ui.state), { title: 'They went on.', line: 'Nobody was let in.', sound: 'depart' })) closeSheets(true); } }, sure ? 'Send them away for good?' : 'Send them away'),
      el('div.sheet-foot', el('div.level-pair',
        a.ok ? act(a.rest ? `Let ${a.who.length} of them in` : n === 1 ? 'Let them in' : 'Let them all in', { id: 'in', onclick: letIn }) : null,
        w.beds < n ? act('Build Homes for them', { id: 'homes', kind: a.ok ? 'plain' : 'main', sub: a.ok ? null : 'They will wait while you do.', onclick: () => openBuild({ type: 'residences', helps: ['residences'], need: 'homes' }) }) : null)),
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

/** One of them, tapped in the picture. */
const about = (p) => el('header.gate-who', el('h2', `${p.firstName} ${p.lastName}`), el('p', isChild(p) ? (p.age < 1 ? 'A baby.' : `${many(Math.floor(p.age), 'year', 'years')} old.`) : [`${goodAt(p)}. `, stars(p.stars)]));

/** Whether there is room, and what comes of it when there is not. */
function beds(s, w, n) {
  const when = soonText(s.clock, w.left), time = `They will wait here ${/^in /.test(when) ? when.replace('in', 'for') : `until ${when}`}`;
  if (w.beds >= n) return `You have ${w.beds === n ? 'just enough beds' : `${w.beds} free beds`}. ${time}.`;
  if (!w.now) return `${time}, and then they go on.`;
  const rest = n - w.now;
  return `${w.now < w.beds ? 'Families stay together. ' : ''}${rest === 1 ? 'The other one' : `The other ${rest}`} would ${time.replace('They will ', '')}, and then ${rest === 1 ? 'goes' : 'go'} on.`;
}
