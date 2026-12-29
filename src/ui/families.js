/**
 * families.js: people as they belong together. Everybody who lives together
 * stands on one plate; those on their own share the rest of the row. The Homes
 * and the Gate both show people this way.
 */
import { isChild, partnerOf } from '../sim/people.js';
import { el, faceOf } from './kit.js';
import { names } from './words.js';

/** "The Okafors" */
const surname = (who) => `The ${who[0].lastName}${/s$/.test(who[0].lastName) ? '' : 's'}`;
/** Families first, the biggest of them at the front, and then everybody who came alone. */
export const inOrder = (list) => [...list].sort((a, b) => (b.length > 1) - (a.length > 1) || b.length - a.length || a[0].id - b[0].id);

/** Faces on plates. `few`: how many people before the rest are left out. `open(p)`: what a tap on a face does. */
export function plates(state, list, { few = Infinity, open = null } = {}) {
  const out = [];
  let left = few;
  for (const who of inOrder(list)) {
    if (left <= 0) break;
    left -= who.length;
    out.push(el(`span.plate${who.length > 1 ? '.kin-plate' : ''}`, who.length > 1 ? el('small', surname(who)) : null,
      el('span.plate-row', who.map((p) => el(open ? 'button.one' : 'span.one', { type: open ? 'button' : undefined, class: isChild(p) ? 'child' : undefined, dataset: { person: String(p.id ?? '') }, 'aria-label': open ? `${p.firstName} ${p.lastName}` : undefined, onclick: open ? () => open(p) : undefined }, faceOf(p, state, { small: true }), el('b', p.firstName))))));
  }
  return el('div.plates', out);
}

/** Those who came together, from the ties between them: a group at the Gate is not in the silo yet, so sim/homes.js does not know them. */
export function together(people) {
  const by = new Map(people.map((p) => [String(p.id), p])), seen = new Set(), out = [];
  for (const p of people) {
    if (seen.has(p) || isChild(p)) continue;
    const list = [p]; seen.add(p);
    const add = (x) => { if (x && !seen.has(x)) { seen.add(x); list.push(x); } };
    add(partnerOf({ people: Object.fromEntries(by) }, p));
    for (const a of [...list]) for (const k of Object.keys(a.bonds)) if (a.bonds[k] === 'child' && by.has(k) && isChild(by.get(k))) add(by.get(k));
    out.push(list);
  }
  for (const p of people) if (!seen.has(p)) out.push([p]);
  return out;
}

/** "Two families, a couple and four friends", from people who came together. */
export function whoTheyAre(groups) {
  const N = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'], say = (n, one, more) => (n === 1 ? one : `${N[n] || n} ${more}`);
  const fam = groups.filter((g) => g.some(isChild)).length, two = groups.filter((g) => g.length === 2 && !g.some(isChild)).length, one = groups.filter((g) => g.length === 1).length;
  const text = names([fam && say(fam, 'a family', 'families'), two && say(two, 'a couple', 'couples'), one && say(one, fam || two ? 'a friend' : 'somebody on their own', 'friends')].filter(Boolean));
  return text[0].toUpperCase() + text.slice(1);
}
