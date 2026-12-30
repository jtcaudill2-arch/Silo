/**
 * gearPage.js: what a squad carries. A weapon, and either armor or a bag, and
 * all of it in sets for a whole squad.
 *
 * It is chosen by looking at them: the squad stands there once with each thing
 * there is, and under it a bar for how the Gate would stand with it. What has
 * never been won is not shown, and not hinted at. What is made for them they
 * have in the morning; and what lies there unused says so (`waitingSets`).
 */
import { GEAR, SETS } from '../data/treasures.js';
import { squads } from '../sim/fights.js';
import { hold } from '../sim/gate.js';
import { free, give, gearName, gearOf, kinds, make, unclaimed } from '../sim/gear.js';
import { anyRunning } from '../sim/reckon.js';
import { tried } from '../core/preview.js';
import { el, openSheet, head, act, bar, label, emblem, framed, price } from './kit.js';
import { ui, choose } from './ctx.js';
import { squadPicture } from './pictures.js';
import { squadName, upper, noSquad, whereIs } from './squads.js';

const SHOWN = 3; // so many of a squad stand for all of it beside each thing: any more would be too small to see what it is

/** What a set is called and looks like now: once the better armor is won, that is what every set of it is. */
export const asWorn = (s, set) => (set && s.won[GEAR[set].better] ? GEAR[set].better : set);
export const nameNow = (s, set) => gearName(asWorn(s, set));

/** People of a squad in a row, from head to foot, with this in their hands and on them. `who`: their ids. */
export const troop = (s, who, { gun = null, wear = null, w = 330, h = 76 } = {}, cls = '') => framed(`troop ${who.join()} ${gun} ${wear} ${w} ${h}`, `troop${cls ? `.${cls}` : ''}`, () => squadPicture(s, who, { w, h, gun, wear }));

/** Which of a slot there is to choose from: what is in the house, and what the Armory could make. */
function choices(s, slot) {
  const makes = anyRunning(s, 'armory') ? kinds(s) : [], list = SETS.filter((set) => GEAR[set].slot === slot && (s.sets[set] || makes.includes(set)));
  return [slot === 'gun' ? 'pipe' : null, ...list];
}
/** Is there anything at all to change? For the tiles of a squad: a tap that leads to one picture is no choice. */
export const canChange = (s, slot) => choices(s, slot).length > 1;

/** One thing, on this squad. A tap gives it to them. */
function card(s, q, set, sheet) {
  const { slot = 'wear' } = GEAR[set] || {}, on = slot === 'gun' ? (q.gun || 'pipe') === (set || 'pipe') : (q.wear || null) === set;
  const now = gearOf(s, q.id), looks = slot === 'gun' ? { gun: set === 'pipe' ? null : set, wear: now.shown } : { gun: now.gun, wear: asWorn(s, set) };
  const a = give(s, q.id, set), own = !set || set === 'pipe' || s.sets[set] > 0, from = a.from && squads(s).find((x) => x.id === a.from), name = set ? nameNow(s, set) : 'Neither';
  const then = on ? hold(s) : a.ok ? hold(tried(s, a.actions)) : null, m = set && set !== 'pipe' && !on && !(own && free(s, set)) && anyRunning(s, 'armory') && kinds(s).includes(set) ? make(s, set, q.id) : null, theirs = s.making?.for === q.id && s.making.set === set;
  const word = on ? 'They have this' : theirs ? 'Being made for them' : !own ? 'You have none' : !a.ok ? a.why : from ? `${upper(squadName(from))} have them. Swap` : set && set !== 'pipe' ? 'Ready' : slot === 'gun' ? `Put the ${gearName(q.gun).toLowerCase()} away` : 'Put it away';
  return el(`div.gear-card${on ? '.on' : ''}${!on && !a.ok ? '.no' : ''}`,
    el('button.gear-pick', { type: 'button', dataset: { act: `gear-${set || 'none'}` }, 'aria-pressed': on ? 'true' : 'false', onclick: () => { if (!on && a.ok && choose(give(ui.state, q.id, set), { title: `${upper(squadName(q))}: ${name.toLowerCase()}.` })) sheet.refresh(); } },
      troop(s, q.who.slice(0, SHOWN), { ...looks, w: 158, h: 84 }), el('b', name), el('span', set ? GEAR[asWorn(s, set)].line : 'Nothing over their coats.'),
      then && !q.away ? bar(then.share, then.tone) : null, el('i', word)),
    m && !theirs ? el(`button.gear-make${m.ok ? '' : '.off'}`, { type: 'button', dataset: { act: `make-${set}` }, 'aria-disabled': m.ok ? undefined : 'true', onclick: () => { if (choose(make(ui.state, set, q.id), { title: 'The Armory has begun.', line: `${nameNow(ui.state, set)} for ${squadName(q)}, in the morning.` })) sheet.refresh(); } }, m.ok || m.short ? ['Make a set', price(m.cost)] : m.why) : null);
}

/** Hand a squad something else. `slot`: 'gun', 'wear', or both of them. */
export function openGear(id, slot = null) {
  return openSheet('gear', (sheet) => {
    const s = ui.state, q = squads(s).find((x) => x.id === id);
    if (!q) return [head('That squad is gone')];
    const slots = (slot ? [slot] : ['gun', 'wear']).filter((x) => canChange(s, x));
    if (!slots.length) return [head(upper(squadName(q)), 'There is nothing to hand out yet.'), troop(s, q.who, { gun: q.gun, wear: gearOf(s, id).shown }, 'wide'), el('p.note', 'Some of the other silos have better things than pipe guns.')];
    return [
      head(upper(squadName(q)), q.away ? `${whereIs(s, q)}.` : 'What should they carry?'),
      ...slots.flatMap((x) => [slots.length > 1 ? label(x === 'gun' ? 'Weapon' : 'Armor or a bag') : null, el('div.gear-cards', choices(s, x).map((set) => card(s, q, set, sheet)))]),
    ];
  }, { label: 'What they carry' });
}

/** Sets that lie there while somebody at home would be better off with them: a row for each, and a tap gives it away. */
export const waitingSets = (s) => unclaimed(s).filter((x) => x.squad).map(({ set, n }) => {
  const name = nameNow(s, set), one = n === 1, text = set === 'bag' ? (one ? `${name} is waiting.` : `${n} bags are waiting.`) : `${one ? 'One set' : `${n} sets`} of ${name.toLowerCase()} ${one ? 'is' : 'are'} waiting.`;
  return el('button.theirs', { type: 'button', dataset: { act: `waits-${set}` }, onclick: () => openGets(set) }, emblem(GEAR[asWorn(s, set)].pic, 42), el('span', el('b', text), 'Who gets it?'), emblem('chevron', 22));
});

/** Something new has come home, or out of the Armory: "Rifles for one squad. Who gets them?" One tap. */
export function openGets(set) {
  return openSheet('gets', (sheet) => {
    const s = ui.state, list = squads(s).filter((q) => q.who.length), slot = GEAR[set].slot, worn = asWorn(s, set);
    if (!list.length) return [head(`${gearName(worn)} for one squad.`, 'There is no squad to give them to yet.'), ...noSquad(s)];
    const none = !free(s, set);
    return [
      head(`${gearName(worn)} for one squad.`, none ? 'They have been handed out.' : `${GEAR[worn].line} Who gets ${/^A /.test(gearName(worn)) ? 'it' : 'them'}?`),
      ...list.map((q) => {
        const on = q[slot] === set, a = give(s, q.id, set), had = slot === 'gun' ? gearName(q.gun) : q.wear ? nameNow(s, q.wear) : null, now = gearOf(s, q.id);
        return el(`button.gets${on ? '.on' : ''}${!on && !a.ok ? '.no' : ''}`, { type: 'button', dataset: { act: `gets-${q.id}` }, onclick: () => { if (!on && choose(give(ui.state, q.id, set), { title: `${upper(squadName(q))}: ${gearName(worn).toLowerCase()}.` })) sheet.close(); } },
          troop(s, q.who, slot === 'gun' ? { gun: set, wear: now.shown } : { gun: now.gun, wear: worn }, 'wide'),
          el('span', el('b', upper(squadName(q))), el('small', on ? 'They have them.' : !a.ok ? a.why : had ? `Now: ${had.toLowerCase()}.` : 'Now: nothing over their coats.')));
      }),
      act('Later', { id: 'later', kind: 'plain', onclick: () => sheet.close() }),
    ];
  }, { label: 'Who gets them?' });
}

/** The two tiles under a squad: what is in their hands, and what they wear. */
export function tiles(s, q) {
  const { gun, shown } = gearOf(s, q.id), tile = (slot, id, name, line) => el('button.tile', { type: 'button', dataset: { act: slot === 'gun' ? 'gear' : 'wear' }, onclick: () => openGear(q.id, canChange(s, slot) ? slot : null) }, id ? emblem(GEAR[id].pic, 40) : el('span.gap', '+'), el('span', el('b', name), line ? el('small', line) : null));
  return el('div.tiles', tile('gun', gun || 'pipe', gearName(gun), gun ? GEAR[gun].line : null), shown || canChange(s, 'wear') ? tile('wear', shown, shown ? gearName(shown) : 'No armor', shown ? GEAR[shown].line : 'Armor or a bag') : null);
}
