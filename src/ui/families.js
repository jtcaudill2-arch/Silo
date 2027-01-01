/**
 * families.js: people as they belong together. Everybody who lives together
 * stands on one plate; those on their own share the rest of the row. The Homes
 * and the Gate both show people this way.
 */
import { theFamily } from '../data/names.js';
import { low, upper } from '../sim/fights.js';
import { isChild } from '../sim/people.js';
import { el, faceOf } from './kit.js';
import { count, names } from './words.js';

/** Families first, the biggest of them at the front, and then everybody who came alone. */
export const inOrder = (list) => [...list].sort((a, b) => (b.length > 1) - (a.length > 1) || b.length - a.length || a[0].id - b[0].id);

/** Faces on plates. `few`: how many people before the rest are left out. `open(p)`: what a tap on a face does. */
export function plates(state, list, { few = Infinity, open = null } = {}) {
  const out = [];
  let left = few;
  for (const who of inOrder(list)) {
    if (left <= 0) break;
    left -= who.length;
    out.push(el(`span.plate${who.length > 1 ? '.kin-plate' : ''}`, who.length > 1 ? el('small', theFamily(who[0].lastName)) : null,
      el('span.plate-row', who.map((p) => el(open ? 'button.one' : 'span.one', { type: open ? 'button' : undefined, class: isChild(p) ? 'child' : undefined, dataset: { person: String(p.id ?? '') }, 'aria-label': open ? `${p.firstName} ${p.lastName}` : undefined, onclick: open ? () => open(p) : undefined }, faceOf(p, state, { small: true }), el('b', p.firstName))))));
  }
  return el('div.plates', out);
}

const NAMED = 3; // families, or people on their own, before they are only counted
/** "Aidan, and the Dells with a child." Everybody by name while they are few, and "Two friends, a couple and three families with four children" when they are not: people who came together. */
export function whoTheyAre(groups) {
  const say = (n, one, more) => n && (n === 1 ? one : `${count(n)} ${more}`), kids = groups.flat().filter(isChild).length, of = (test) => groups.filter(test).length;
  if (groups.length <= NAMED) {
    const list = [...groups].sort((a, b) => a.length - b.length).map((g) => { const [p, q] = g.filter((x) => !isChild(x)), n = g.filter(isChild).length; return `${!p ? names(g.map((x) => x.firstName)) : !q ? p.firstName : n ? low(theFamily(p.lastName)) : `${p.firstName} and ${q.firstName}`}${p && n ? ` with ${say(n, 'a child', 'children')}` : ''}`; });
    return upper(groups.every((g) => g.length === 1) ? names(list) : list.length > 1 ? `${list.slice(0, -1).join(', ')}, and ${list.at(-1)}` : list[0] || '');
  }
  const fam = of((g) => g.some(isChild)), two = of((g) => g.length === 2 && !g.some(isChild)), one = of((g) => g.length === 1 && !isChild(g[0]));
  return upper(names([say(one, 'somebody on their own', 'friends'), say(two, 'a couple', 'couples'), fam && `${say(fam, 'a family', 'families')} with ${say(kids, 'a child', 'children')}`].filter(Boolean)));
}
