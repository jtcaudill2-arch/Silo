/**
 * needPages.js: what is behind everything at the top of the screen, and the
 * help button.
 *
 * A bar opens on a picture of the two numbers it is made of: a row of people,
 * and under each of them a bed, an apple or a drop of water, or the lack of
 * one. Then why it is so, which levels do the work, and Build. Safety is the
 * Gate itself, and opens its page.
 */
import { BAL } from '../config/balance.js';
import { getRoom, aRoom, several, titleOf } from '../data/rooms.js';
import { needs, roomFor } from '../sim/needs.js';
import { reckon, noBed, bedsIn, placesIn, crewOf, inUse, isFull, bedsAt, fullMakes } from '../sim/reckon.js';
import { sends } from '../sim/rivals.js';
import { canDo } from '../sim/hands.js';
import { comforts, moodOf, wants } from '../sim/comfort.js';
import { suggest } from '../sim/guide.js';
import { bestLevels } from '../sim/build.js';
import { squads } from '../sim/fights.js';
import { openSheet, head, note, act, el, emblem, label } from './kit.js';
import { ui } from './ctx.js';
import { openBuild } from './build.js';
import { openLevel } from './level.js';
import { allBetter, openSwap } from './levelActs.js';
import { openGate } from './gate.js';
import { openDoor } from './defences.js';
import { bannerOf, openSilo } from './otherSilo.js';
import { openGets } from './gearPage.js';
import { upper } from './squads.js';
import { PICS, many, people, names, signed } from './words.js';
import { plate } from './strip.js';
import { FACES, noWorkers } from './where.js';
import { pair } from './pair.js';
import { openNextUp } from './road.js';
export { openNextUp };

const FEW = 4;

// ------------------------------------------------------------ a need's page ---

const VERDICT = {
  homes: (d) => (d < 0 ? `${people(-d)} ${d === -1 ? 'has' : 'have'} no bed.` : d ? `${many(d, 'bed')} to spare.` : noBed(ui.state)),
  food: (d) => (d < 0 ? `Not enough for ${-d}.` : `Enough for ${d} more.`), water: (d) => (d < 0 ? `Not enough for ${-d}.` : `Enough for ${d} more.`),
  power: (d) => (d < 0 ? `Not enough for ${many(-d, 'level')}.` : `Enough for ${many(d, 'more level')}.`),
  work: (d) => (d < 0 ? `${people(-d)} ${d === -1 ? 'has' : 'have'} nothing to do.` : d ? `${many(d, 'job')} with nobody to do ${d === 1 ? 'it' : 'them'}.` : 'Everybody has a job.'),
};

export function openNeed(id) {
  if (id === 'safety') return openDoor(); // the Gate is the page for that: see defences.js
  const opts = { all: false };
  return openSheet('need', (sheet) => {
    const s = ui.state, n = needs(s).find((x) => x.id === id);
    if (!n) return [head('All is well')];
    const d = n.have - n.want, full = isFull(s), idle = id !== 'work' && nobodyFor(s, n.build[0]), enough = id === 'homes' && full && n.have >= BAL.people.full; // nobody would ever live in one more level of Homes
    return [
      head(n.name, VERDICT[id](d, n), { pic: el('span.need-pic', emblem(PICS[id], 38)) }),
      pair(id, n.have, n.want),
      onTheWay(s, n), reasons(s, n),
      sources(s, sheet, n, opts),
      id === 'work' ? null : allBetter(s, n.build[0]),
      id === 'homes' && s.guide.done ? el('button.more', { type: 'button', dataset: { act: 'next' }, onclick: () => openNextUp() }, 'What comes next as you grow') : null,
      enough ? null : id === 'work' && d > 0 ? note(full ? 'Nobody new will come. People go where they are needed most.' : 'Whoever moves in next will take them.') : el('div.sheet-foot', act('Build', { id: 'build', kind: n.level === 'good' || n.soon || idle ? 'plain' : 'main', sub: idle || oneMore(s, n), onclick: () => openBuild({ helps: n.build, need: id }) })),
    ];
  }, { label: 'What people need' });
}

/** Said, as Build says it, when there is nobody to work in one more of them: '' when there is. */
const nobodyFor = (s, type) => noWorkers(s, bestLevels(s, type)[0] ?? 0, type);

/** What one more place would add, in words. */
function oneMore(s, n) {
  const type = n.build[0], def = getRoom(type);
  if (n.id === 'work') return 'Any place with jobs will do.';
  const adds = { homes: () => `${bedsAt(type)} more beds`, food: () => `feeds about ${Math.round(fullMakes(s, type))}`, water: () => `gives water to about ${Math.round(fullMakes(s, type))}`, power: () => `lights about ${Math.round(fullMakes(s, type))} levels` }[n.id]();
  return n.id === 'homes' ? `One more level of Homes is ${adds}.` : `${Object.values(s.silo.rooms).some((x) => x.type === type) ? `One more ${def.name}` : upper(aRoom(type))} ${adds}.`;
}

/** "A Farm is on its way, on level 5." Or homes, or jobs, on as many levels as there are. */
function onTheWay(s, n) {
  const [f, ...more] = n.coming;
  if (!f) return null;
  const type = s.silo.rooms[f]?.type || s.silo.digging.plans[f].to, one = !more.length && n.id !== 'work' && !getRoom(type).many;
  const what = n.id === 'work' ? 'More jobs' : one ? upper(aRoom(type)) : `More ${several(type)}`;
  return reason('build', `${what} ${one ? 'is on its way' : 'are on their way'}, on ${more.length ? 'levels' : 'level'} ${names(n.coming.map(String))}.`);
}

const reason = (icon, text, go = null) => el(go ? 'button.reason' : 'div.reason', { type: go ? 'button' : undefined, onclick: go || undefined }, emblem(icon, 28), el('span', text), go ? emblem('chevron', 18) : null);

/** Why it is as it is, when something can be said about it. */
function reasons(s, n) {
  const r = reckon(s), out = [], rooms = Object.values(s.silo.rooms), types = n.id === 'homes' ? ['residences'] : n.id === 'work' ? [] : n.build, mine = rooms.filter((x) => types.includes(x.type));
  if (n.level !== 'good' && !n.soon && n.more && n.id !== 'work') out.push(note(n.more, n.level === 'short' ? 'bad' : 'close'));
  const dark = mine.filter((x) => r.dark.has(x.id)), broken = mine.filter((x) => x.wrecked), gaps = mine.filter((x) => inUse(s, x)).reduce((k, x) => k + placesIn(x) - crewOf(s, x).length, 0);
  if (dark.length && n.id !== 'homes') out.push(reason('no_power', `${dark.length === 1 ? 'One of them is' : `${dark.length} of them are`} dark. There is not enough power.`, () => openNeed('power')));
  if (n.id === 'power' && n.soon && r.dark.size) out.push(reason('no_power', `${many(r.dark.size, 'level is', 'levels are')} dark.`));
  if (broken.length) out.push(reason('worn', `${broken.length === 1 ? 'One of them is' : `${broken.length} of them are`} wrecked.`, () => openLevel(broken[0].floor)));
  if (gaps > 0 && LIVING[n.id]) out.push(byHand(s, n, gaps));
  const at = n.id === 'homes' ? roomFor(s) : null; // "Room for 24" at the top may be less than the beds
  if (at && r.beds > BAL.people.full && at.room >= BAL.people.full) out.push(reason('bed', isFull(s) ? 'The silo is full. These beds stay empty.' : `${BAL.people.full} people are as many as one silo can look after.`));
  else if (at && at.by !== 'homes' && at.room >= at.people) out.push(reason(PICS[at.by], `There are beds for more, but only ${at.by} for ${at.room}.`, () => openNeed(at.by)));
  if (n.id === 'homes' && r.wasted) out.push(reason('mood_unhappy', `${many(r.wasted, 'bed is', 'beds are')} in Rough homes, and nobody new wants ${r.wasted === 1 ? 'it' : 'them'}.`));
  return out.length ? el('div.reasons', out) : null;
}

const LIVING = { food: (k) => `Food for ${k}`, water: (k) => `Water for ${k}`, power: (k) => `Power for ${many(k, 'level')}` };
/** Open jobs: what comes of them today, and what would if they were needed. */
function byHand(s, n, gaps) {
  const now = Math.floor(reckon(s)[n.id].made), can = Math.floor(canDo(s)[n.id]);
  if (can <= now) return reason('no_crew', `${many(gaps, 'job')} there with nobody to do ${gaps === 1 ? 'it' : 'them'}, and nobody can be spared.${isFull(s) ? '' : ` New people would take ${gaps === 1 ? 'it' : 'them'}.`}`);
  return reason('population', n.level === 'short' ? 'More people will go and work there by themselves very soon.' : `${LIVING[n.id](now)} today. ${can} or more once more people work there, and they go by themselves when it is needed.`);
}

/** The levels that do it, what each of them gives, and a tap to go there. */
function sources(s, sheet, n, opts) {
  const r = reckon(s), rooms = Object.values(s.silo.rooms), c = comforts(s);
  let list = [], title = 'Where it comes from';
  if (n.id === 'homes') {
    title = 'All the Homes';
    list = r.homes.map((x) => { const who = r.living.get(x.id).length, word = c.homes.get(x.id).word; return { x, n: bedsIn(x) - who, value: `${who} of ${bedsIn(x)}`, icon: who ? FACES[word] : null, line: word }; }).sort((a, b) => b.n - a.n || a.x.floor - b.x.floor);
  } else if (n.id === 'work') {
    title = 'Jobs with nobody to do them';
    list = rooms.filter((x) => inUse(s, x) && placesIn(x)).map((x) => { const k = placesIn(x) - crewOf(s, x).length; return { x, n: k, value: many(k, 'free job') }; }).filter((x) => x.n > 0).sort((a, b) => b.n - a.n || a.x.floor - b.x.floor);
  } else {
    list = rooms.filter((x) => n.build.includes(x.type) && inUse(s, x)).map((x) => { const k = Math.floor(r.makes.get(x.id) || 0); return { x, n: k, value: String(k), of: crewOf(s, x).length < placesIn(x) ? `${crewOf(s, x).length} of ${placesIn(x)} work here` : '' }; }).sort((a, b) => b.n - a.n || a.x.floor - b.x.floor);
  }
  return levelRows(sheet, title, list, opts);
}

/** A list of levels: number, name, and one figure. */
function levelRows(sheet, title, list, opts) {
  if (!list.length) return null;
  const shown = opts.all || list.length <= FEW + 1 ? list : list.slice(0, FEW);
  return el('section.froms', label(title), shown.map(({ x, value, icon, line, of }) => el('button.from', { type: 'button', dataset: { floor: String(x.floor) }, onclick: () => openLevel(x.floor) }, plate(x.floor), emblem(`room_${x.type}`, 28), el('span', el('b', titleOf(x)), of || line ? el('small', icon ? emblem(icon, 16) : null, of || line) : null), el('i.from-n', value))),
    shown.length < list.length ? el('button.more', { type: 'button', dataset: { act: 'all' }, onclick: () => { opts.all = true; sheet.refresh(); } }, `Show all ${list.length}`) : null);
}

// ------------------------------------------------------------------- the mood ---

const MOOD = { Happy: 'A happy silo. More people come, and nobody wants to leave.', Fine: 'People get by. More would come to a happy silo.', Unhappy: 'Nobody new comes, and somebody leaves every morning until that changes.' };
/** In a full one nobody comes from outside, however it is. */
const MOOD_FULL = { Happy: 'A happy silo, and a full one.', Fine: 'People get by.', Unhappy: 'Somebody leaves every morning until that changes.' };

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
  const loud = w.kind === 'quiet' ? noisiest(s, r) : null, go = def ? () => openBuild({ helps: [w.type], need: 'mood' }) : loud ? () => openLevel(loud.floor) : null;
  return el('button.want', { type: 'button', dataset: { type: w.type || 'quiet' }, onclick: go }, emblem(def ? `room_${w.type}` : 'mute', 40),
    el('span', el('b', def ? `${aRoom(w.type)[0].toUpperCase()}${aRoom(w.type).slice(1)} near home` : 'Quiet at home'), el('small', `${w.n} of ${people(r.people)}`), idle ? el('small', idle) : null, el('i.want-bar', el('u', { style: { width: `${Math.round(share * 100)}%` } }))), el('em', def ? 'Build' : 'Show'));
}
/** The level whose noise the most people hear at home. */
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
      el('div.scrap-now', el('span', el('b', String(Math.floor(s.stores.scrap))), 'You have'), el('span', el('b.up', signed(r.scrap + from.reduce((k, x) => k + x.n, 0))), 'Every day')),
      from.length || list.length ? null : note('Nobody is making any. A Scrapyard would.', 'bad'),
      from.length ? el('section.froms', label('What your silos send'), from.map((x) => el('button.from', { type: 'button', dataset: { silo: String(x.id) }, onclick: () => openSilo(x.id) }, bannerOf(x.id, 34, 46), el('span', el('b', x.name)), el('i.from-n', `+${x.n}`)))) : null,
      levelRows(sheet, 'Where it comes from', list, opts),
      allBetter(s, 'recycling'),
      note(squads(s).length ? 'Squads bring some home, and there may be some behind the doors of new levels.' : 'There may be some behind the doors of new levels, too.'),
      el('div.sheet-foot', act('Build', { id: 'build', kind: 'plain', sub: nobodyFor(s, 'recycling') || `One more Scrapyard makes about ${Math.round(fullMakes(s, 'recycling'))} a day.`, onclick: () => openBuild({ helps: ['recycling', 'market'], need: 'scrap' }) })),
    ];
  }, { label: 'Scrap' });
}

// ------------------------------------------------------------------ the help ---

/** One thing worth doing, because somebody asked, and how to look around. */
export const openHelp = () => openSheet('help', () => {
  const s = ui.state, a = suggest(s), g = a.goes;
  const go = g && { gate: openGate, level: () => openLevel(g.floor), build: () => openBuild({ floor: g.floor, type: g.type }), open: () => openBuild({ type: g.type }), world: () => openSilo(g.silo), gear: () => openGets(g.set), swap: () => openSwap(g.floor, g.with) }[g.to];
  return [
    head(a.title, a.line, { pic: el('span.need-pic', emblem('idea', 40)) }),
    go ? act('Show me', { id: 'show', sub: !a.cost ? null : a.afford ? `It would cost ${a.cost} scrap.` : `It would cost ${a.cost} scrap, and you have ${Math.floor(s.stores.scrap)}.`, onclick: go }) : null,
    el('div.around', emblem('zoom_in', 30), el('p', 'Drag the silo to look around, and pinch it to come closer. Tap a level or a person to see more. Hold somebody to carry them to another level.')),
  ];
}, { label: 'Help' });
