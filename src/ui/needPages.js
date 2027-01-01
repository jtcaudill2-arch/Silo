/**
 * needPages.js: what is behind everything at the top of the screen.
 *
 * A bar opens on a picture of the two numbers it is made of: a row of people,
 * and under each of them a bed, an apple or a drop of water, or the lack of
 * one. Then why it is so, which floors do the work, and Build. Safety is the
 * Gate itself, and opens its page.
 */
import { BAL } from '../config/balance.js';
import { getRoom, aRoom, several, titleOf } from '../data/rooms.js';
import { needs } from '../sim/needs.js';
import { reckon, placesIn, crewOf, inUse, isFull, isNear, fullMakes } from '../sim/reckon.js';
import { sends, scrapADay } from '../sim/rivals.js';
import { canDo } from '../sim/hands.js';
import { comforts, moodOf, wants } from '../sim/comfort.js';
import { bestFloors, isOpenTo, wouldReach } from '../sim/build.js';
import { coilsKnown, nextCoil } from '../sim/workshop.js';
import { openSheet, head, note, act, el, emblem, label, way } from './kit.js';
import { ui } from './ctx.js';
import { openPanel } from './nav.js';
import { openBuild, offer } from './build.js';
import { openLevel } from './level.js';
import { openDoor } from './defences.js';
import { bannerOf, openSilo } from './otherSilo.js';
import { upper } from './squads.js';
import { PICS, many, people, names, signed } from './words.js';
import { plate } from './strip.js';
import { FACES, noWorkers } from './where.js';
import { pair } from './pair.js';
import { openNextUp } from './road.js';
export { openNextUp };

const FEW = 4;

// ------------------------------------------------------------ a need's page ---

const enough = (d) => (d < 0 ? `Not enough for ${-d}.` : d ? `Enough for ${d} more.` : 'Just enough.');
const VERDICT = {
  food: enough, water: enough,
  power: (d) => (d < 0 ? `${-d} too few.` : `${d} to spare.`),
};

export function openNeed(id) {
  if (id === 'safety') return openDoor(); // the Gate is the page for that: see defences.js
  const opts = { all: false };
  return openSheet('need', (sheet) => {
    const s = ui.state, n = needs(s).find((x) => x.id === id);
    if (!n) return [head('All is well')];
    const d = n.have - n.want, idle = nobodyFor(s, n.build[0]);
    return [
      head(n.name, VERDICT[id](d, n), { pic: el('span.need-pic', emblem(PICS[id], 38)) }),
      pair(id, n.have, n.want),
      onTheWay(s, n), reasons(s, n),
      sources(s, sheet, n, opts),
      el('div.sheet-foot', act('Build', { id: 'build', kind: n.level === 'good' || n.soon || idle ? 'plain' : 'main', sub: idle || oneMore(s, n), onclick: () => openBuild({ helps: n.build, need: id }) })),
    ];
  }, { label: 'What people need' });
}

/** Said, as Build says it, when there is nobody to work in one more of them: '' when there is. */
const nobodyFor = (s, type) => noWorkers(s, bestFloors(s, type)[0] ?? 0, type);

/** What one more place would add, in words. */
function oneMore(s, n) {
  const type = n.build[0], def = getRoom(type);
  const adds = { food: () => `feeds about ${Math.round(fullMakes(s, type))}`, water: () => `gives water to about ${Math.round(fullMakes(s, type))}`, power: () => `makes about ${Math.round(fullMakes(s, type))} power` }[n.id]();
  return `${Object.values(s.silo.rooms).some((x) => x.type === type) ? `One more ${def.name}` : upper(aRoom(type))} ${adds}.`;
}

/** "A Farm is on its way, on floor 5." */
function onTheWay(s, n) {
  const [f, ...more] = n.coming;
  if (!f) return null;
  const type = s.silo.rooms[f]?.type || s.silo.digging.to, one = !more.length && !getRoom(type).many;
  const what = one ? upper(aRoom(type)) : `More ${several(type)}`;
  return reason('build', `${what} ${one ? 'is on its way' : 'are on their way'}, on ${more.length ? 'floors' : 'floor'} ${names(n.coming.map(String))}.`);
}

const reason = (icon, text, go = null) => el(go ? 'button.reason' : 'div.reason', { type: go ? 'button' : undefined, onclick: go || undefined }, emblem(icon, 28), el('span', text), go ? emblem('chevron', 18) : null);

/** Why it is as it is, when something can be said about it. */
function reasons(s, n) {
  const r = reckon(s), out = [], rooms = Object.values(s.silo.rooms), types = n.build, mine = rooms.filter((x) => types.includes(x.type));
  if (n.level !== 'good' && !n.soon && n.more) out.push(note(n.more, n.level === 'short' ? 'bad' : 'close'));
  const dark = mine.filter((x) => r.dark.has(x.id)), broken = mine.filter((x) => x.wrecked), gaps = mine.filter((x) => inUse(s, x)).reduce((k, x) => k + placesIn(x) - crewOf(s, x).length, 0);
  if (dark.length) out.push(reason('no_power', `${dark.length === 1 ? 'One of them is' : `${dark.length} of them are`} dark. There is not enough power.`, () => openNeed('power')));
  if (n.id === 'power' && n.soon && r.dark.size) out.push(reason('no_power', `${many(r.dark.size, 'floor is', 'floors are')} dark.`));
  if (broken.length) out.push(reason('worn', `${broken.length === 1 ? 'One of them is' : `${broken.length} of them are`} wrecked.`, () => openLevel(broken[0].floor)));
  if (gaps > 0 && LIVING[n.id]) out.push(byHand(s, n, gaps));
  return out.length ? el('div.reasons', out) : null;
}

const LIVING = { food: (k) => `Food for ${k}`, water: (k) => `Water for ${k}`, power: (k) => `${k} power` };
/** Open jobs: what comes of them today, and what would if they were needed. */
function byHand(s, n, gaps) {
  const now = Math.floor(reckon(s)[n.id].made), can = Math.floor(canDo(s)[n.id]);
  if (can <= now) return reason('no_crew', `${many(gaps, 'job')} there with nobody to do ${gaps === 1 ? 'it' : 'them'}, and nobody can be spared.${isFull(s) ? '' : ` New people would take ${gaps === 1 ? 'it' : 'them'}.`}`);
  return reason('population', n.level === 'short' ? 'More people will go and work there by themselves very soon.' : `${LIVING[n.id](now)} today. ${can} or more once more people work there, and they go by themselves when it is needed.`);
}

/** The floors that do it, what each of them gives, and a tap to go there. */
function sources(s, sheet, n, opts) {
  const r = reckon(s), rooms = Object.values(s.silo.rooms);
  const list = rooms.filter((x) => n.build.includes(x.type) && inUse(s, x)).map((x) => { const k = Math.floor(r.makes.get(x.id) || 0); return { x, n: k, value: String(k), of: crewOf(s, x).length < placesIn(x) ? `${crewOf(s, x).length} of ${placesIn(x)} work here` : '' }; }).sort((a, b) => b.n - a.n || a.x.floor - b.x.floor);
  return placeRows(sheet, 'Where it comes from', list, opts);
}

/** A list of floors: number, name, and one figure. */
function placeRows(sheet, title, list, opts) {
  if (!list.length) return null;
  const shown = opts.all || list.length <= FEW + 1 ? list : list.slice(0, FEW);
  return el('section.froms', label(title), shown.map(({ x, value, icon, line, of }) => el('button.from', { type: 'button', dataset: { floor: String(x.floor) }, onclick: () => openLevel(x.floor) }, plate(x.floor), emblem(`room_${x.type}`, 28), el('span', el('b', titleOf(x)), of || line ? el('small', icon ? emblem(icon, 16) : null, of || line) : null), el('i.from-n', value))),
    shown.length < list.length ? el('button.more', { type: 'button', dataset: { act: 'all' }, onclick: () => { opts.all = true; sheet.refresh(); } }, `Show all ${list.length}`) : null);
}

// ------------------------------------------------------------------- the mood ---

const MOOD = { Happy: 'Bigger groups come to the Gate, and nobody wants to leave.', Fine: 'They get by. Bigger groups would come to a happy silo.', Unhappy: 'Smaller groups come, and somebody leaves every morning until that changes.' };
/** In a full one nobody comes from outside, however it is. */
const MOOD_FULL = { Happy: 'A happy silo, and a full one.', Fine: 'They get by.', Unhappy: 'Somebody leaves every morning until that changes.' };

/** How everybody feels, in one row of heads, and the three things most of them want. */
export const openMood = () => openSheet('mood', () => {
  const s = ui.state, c = comforts(s), r = reckon(s), m = moodOf(s), list = wants(s).slice(0, 3), fine = r.people - c.happy - c.unhappy;
  const part = (n, key, name) => (n ? el(`span.${key}`, { style: { flex: `${n} 1 0` } }, el('i'), el('b', String(n)), name) : null);
  return [
    head(`People are ${m.word.toLowerCase()}`, (isFull(s) ? MOOD_FULL : MOOD)[m.word], { pic: emblem(FACES[m.word], 50) }),
    el('div.feelings', { role: 'img', 'aria-label': `${c.happy} happy, ${fine} fine, ${c.unhappy} unhappy` }, part(c.happy, 'happy', 'happy'), part(fine, 'fine', 'fine'), part(c.unhappy, 'unhappy', 'unhappy')),
    list.length ? el('section.wants', label('What they want most'), list.map((w) => wish(s, r, w))) : fine || c.unhappy ? null : note('Nobody wants for anything.', 'good'),
    m.why.length ? el('section.whys-mood', label('What makes the difference'), el('div.whys', m.why.slice(0, 5).map((w) => el('div.why-line', emblem(w.n > 0 ? 'up' : 'down', 22), el('span', w.text), el(`b${w.n > 0 ? '.up' : '.down'}`, signed(w.n)))))) : null,
  ];
}, { label: 'What people want' });

/** So many people want one thing, and whether anybody could work there. A tap leads to Build with it marked, or to the noise. */
function wish(s, r, w) {
  const def = w.type && getRoom(w.type), share = w.n / Math.max(1, r.people), idle = def && nobodyFor(s, w.type);
  const loud = w.kind === 'quiet' ? noisiest(s, r) : null, at = def && offer(s, w.type), far = def && isNear(w.type) && !(at && wouldReach(s, at, w.type).near), home = far && most(r.homes.filter((h) => !r.reaching(h.floor)[w.type]), (h) => r.living.get(h.id).length); // no floor near them is free: their own page knows what else could be done
  const go = home ? () => openLevel(home.floor) : def ? () => openBuild({ helps: [w.type], need: 'mood' }) : loud ? () => openLevel(loud.floor) : null;
  return el('button.want', { type: 'button', dataset: { type: w.type || 'quiet' }, onclick: go }, emblem(def ? `room_${w.type}` : 'mute', 40),
    el('span', el('b', def ? `${aRoom(w.type)[0].toUpperCase()}${aRoom(w.type).slice(1)} near home` : 'Quiet at home'), el('small', `${w.n} of ${people(r.people)}`), idle ? el('small', idle) : null, el('i.want-bar', el('u', { style: { width: `${Math.round(share * 100)}%` } }))), el('em', def && !home ? 'Build' : 'Show'));
}
const most = (list, n) => list.reduce((a, b) => (!a || n(b) > n(a) ? b : a), null);
/** The floor whose noise the most people hear at home. */
function noisiest(s, r) {
  const hear = (x) => r.homes.filter((h) => h.floor !== x.floor && Math.abs(h.floor - x.floor) <= BAL.reach.noise).reduce((k, h) => k + r.living.get(h.id).length, 0);
  return Object.values(s.silo.rooms).filter((x) => getRoom(x.type).noisy && inUse(s, x)).sort((a, b) => hear(b) - hear(a))[0] || null;
}

// ----------------------------------------------------------------- the scrap ---

export function openScrap() {
  const opts = { all: false };
  return openSheet('scrap', (sheet) => {
    const s = ui.state, r = reckon(s), from = sends(s), rooms = Object.values(s.silo.rooms).filter((x) => getRoom(x.type).makes === 'scrap' && inUse(s, x));
    const list = rooms.map((x) => ({ x, n: Math.floor(r.makes.get(x.id) || 0), of: x.type === 'market' ? `${people(r.shoppers.get(x.id) || 0)} shop here` : crewOf(s, x).length < placesIn(x) ? `${crewOf(s, x).length} of ${placesIn(x)} work here` : '' })).map((x) => ({ ...x, value: `+${x.n}` })).sort((a, b) => b.n - a.n || a.x.floor - b.x.floor);
    return [
      head('Scrap', 'It pays for everything you build.', { pic: el('span.need-pic', emblem('scrap', 38)) }),
      el('div.scrap-now', el('span', el('b', String(Math.floor(s.stores.scrap))), 'You have'), el('span', el('b.up', signed(scrapADay(s))), 'Every day')),
      from.length || list.length ? null : note('Nobody is making any. A Scrapyard would.', 'bad'),
      from.length ? el('section.froms', label('What your silos send'), from.map((x) => el('button.from', { type: 'button', dataset: { silo: String(x.id) }, onclick: () => openSilo(x.id) }, bannerOf(x.id, 34, 46), el('span', el('b', x.name)), el('i.from-n', `+${x.n}`)))) : null,
      placeRows(sheet, 'Where it comes from', list, opts),
      coilsKnown(s) ? coilPart(s) : null,
      el('div.sheet-foot', act('Build', { id: 'build', kind: 'plain', sub: nobodyFor(s, 'recycling') || `One more Scrapyard makes about ${Math.round(fullMakes(s, 'recycling'))} a day.`, onclick: () => openBuild({ helps: ['recycling', 'market'], need: 'scrap' }) })),
    ];
  }, { label: 'Scrap' });
}

/** Coils: what they are for, and the three ways to one. */
function coilPart(s) {
  const shop = Object.values(s.silo.rooms).find((x) => x.type === 'workshop'), c = nextCoil(s), soon = isOpenTo(s, 'workshop');
  return el('section.coils', { id: 'coils' },
    head(many(s.stores.coils, 'coil'), 'Old machines ran on them. Nothing big runs without one.', { pic: el('span.need-pic', emblem('coil', 38)) }),
    way('door_1', `${many(BAL.raids.coils, 'coil')} when you beat raiders at the Gate.`, () => openDoor(), 'gate'),
    way('world', `${many(BAL.outside.coils, 'coil')} when your squads win a fight outside.`, () => openPanel('world'), 'world'),
    shop ? way('room_workshop', c ? `The Workshop makes one ${c.days === 1 ? 'every day' : `every ${c.days} days`}.` : 'The Workshop will make some too.', () => openLevel(shop.floor), 'workshop')
      : way('room_workshop', soon ? 'A Workshop makes them too. You can build one.' : `A Workshop makes them too. You can build one at ${getRoom('workshop').at} people.`, () => (soon ? openBuild({ type: 'workshop' }) : openNextUp()), 'workshop'));
}
export const openCoils = () => { openScrap(); queueMicrotask(() => document.getElementById('coils')?.scrollIntoView({ block: 'start' })); };
