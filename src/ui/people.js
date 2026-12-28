/**
 * people.js: everybody in the silo, one of them, and choosing who works where.
 */
import { BAL } from '../config/balance.js';
import { getRoom, TALENTS } from '../data/rooms.js';
import { getSilo } from '../data/silos.js';
import { getLegend } from '../data/legends.js';
import { PLACES } from '../data/enemies.js';
import { place, pinned, unpin } from '../sim/build.js';
import { missed, leastMissed } from '../sim/fixes.js';
import { reckon, moodOf, placesIn, inUse, isRunning, shareOf, starsAt } from '../sim/reckon.js';
import { everybody, freePeople, isChild, isFree, canWork, aboutOf, bondsOf, nameOf } from '../sim/people.js';
import { nextVisit, nobodyComes, daysToNext, learning, takesAfter, takeAfter, parentsOf, partsToGrow } from '../sim/lives.js';
import { el, openSheet, closeSheets, head, act, turns, faceOf, personRow, roomThumb, note, label, emblem, bar, stars } from './kit.js';
import { ui, choose, would } from './ctx.js';
import { registerPanel } from './nav.js';
import { does, many, people, names, goodAt } from './words.js';
import { soonText } from './today.js';
import { spotsButton, spotsNow } from './bestSpots.js';
import { legendWall, titleOf, storyOf } from './legends.js';
import { watch, openRoom } from './roomSheet.js';

const FEW = 4; // of a kind, before "Show all"
const MOST_ROOMS = 12;

const lower = (text) => text[0].toLowerCase() + text.slice(1);
const old = (p) => (p.age < 1 ? 'A baby' : many(Math.floor(p.age), 'year old', 'years old'));
const roomOf = (s, p) => s.silo.rooms[p.room] || null;
const tripOf = (s, p) => s.trips.find((t) => t.id === p.out);
const grownWhen = (s, p) => soonText(s.clock, partsToGrow(s, p));

/** Where somebody is and what they are doing, in a few words. */
export function whereabouts(s, p) {
  if (p.out) { const t = tripOf(s, p); return t ? `Outside, ${t.place ? `at ${PLACES[t.place].name}` : `at ${getSilo(t.silo).name}`}` : 'Outside'; }
  if (p.hurt) return `Hurt. In bed for ${many(Math.ceil(p.hurt), 'more day', 'more days')}`;
  if (p.home) return `At home. A baby comes ${soonText(s.clock, p.home - s.clock.cycle)}`;
  if (isChild(p)) return `${old(p)}. Grown up ${grownWhen(s, p)}`;
  const room = roomOf(s, p);
  return room ? `${getRoom(room.type).name}, level ${room.floor}` : 'Nothing to do';
}

/** The best at their trade first, and before them the few everybody has heard of. */
const byStars = (a, b) => !!b.legend - !!a.legend || b.stars - a.stars || b.learned - a.learned || a.id - b.id;

// ---------------------------------------------------------------- everybody ---

registerPanel('people', (sheet, opts) => {
  const s = ui.state, wall = opts.tab === 'legends';
  const tab = (id, name, on) => el(`button.tab${on ? '.on' : ''}`, { type: 'button', role: 'tab', 'aria-selected': on ? 'true' : 'false', onclick: () => { opts.tab = id; sheet.body.scrollTop = 0; sheet.refresh(); } }, name);
  return [
    head(`${people(everybody(s).length)} live here`.replace(/^1 person live /, '1 person lives '), whoIsNext(s)),
    el('div.tabs', { role: 'tablist' }, tab('all', 'Everybody', !wall), tab('legends', 'Legends', wall)),
    ...(wall ? legendWall(s) : everybodyTab(s, sheet, opts)),
  ];
}, { label: 'People' });

/** When the next newcomer is due, or why nobody is coming. */
function whoIsNext(s) {
  const beds = reckon(s).freeBeds;
  if (!s.lessons.done.beds) return beds > 0 ? `${many(beds, 'bed is', 'beds are')} free.` : '';
  return nobodyComes(s) || `Somebody new comes ${soonText(s.clock, nextVisit(s))}.`;
}

function everybodyTab(s, sheet, opts) {
  const all = everybody(s), pins = pinned(s).length, open = (opts.open ||= new Set());
  /** A long list shows its first few, and the rest when asked. */
  const part = (key, title, list, line, value = () => ({})) => {
    if (!list.length) return null;
    const long = list.length > FEW + 1, shown = long && !open.has(key) ? list.slice(0, FEW) : list;
    return el('section.part', label(`${title}: ${list.length}`),
      el('div.people-list', shown.map((p) => personRow(p, s, { line: line(p), ...value(p), onclick: () => openPerson(p.id) }))),
      long ? el('button.more', { type: 'button', onclick: () => { if (!open.delete(key)) open.add(key); sheet.refresh(); } }, open.has(key) ? 'Show fewer' : `Show all ${list.length}`) : null);
  };
  const where = (p) => whereabouts(s, p), doing = (p) => { const room = roomOf(s, p); return { value: does(room.type, shareOf(s, room, p), { short: true }), good: starsAt(p, room.type) > 0 }; };
  const busy = all.filter((p) => canWork(p) && !isFree(p)).sort(byStars);
  return [
    s.shown.spots ? spots() : null,
    pins ? el('div.kept', el('span', `${people(pins)} ${pins === 1 ? 'stays' : 'stay'} where you put them.`), el('button.small-act', { type: 'button', dataset: { act: 'unpin' }, onclick: () => choose(unpin(ui.state), { quiet: true }) }, pins === 1 ? 'Let them move' : 'Let them all move')) : null,
    s.shown.mood ? mood(s) : null,
    part('free', 'Nothing to do', freePeople(s).sort(byStars), goodAt),
    part('hurt', 'Hurt', all.filter((p) => p.hurt).sort(byStars), where),
    part('out', 'Outside', all.filter((p) => p.out).sort(byStars), where),
    part('home', 'At home', all.filter((p) => p.home).sort(byStars), where),
    part('kids', 'Children', all.filter(isChild).sort((a, b) => b.age - a.age || a.id - b.id), where),
    // By what they are good at: that is what somebody is looked for by, and the silo itself shows who is in which room.
    ...Object.keys(TALENTS).map((t) => part(t, TALENTS[t].good, busy.filter((p) => p.talent === t), where, doing)),
  ];
}

/** Pressed here, it goes back to the silo: that is where they are walking, and where Undo is. */
function spots() {
  const b = spotsButton({ id: 'spots-people', wide: true });
  if (spotsNow().moves) b.addEventListener('click', () => closeSheets());
  return b;
}

function mood(s) {
  const m = moodOf(s);
  return el('div.mood', el('div.mood-top', emblem('heart', 30), el('b', `The silo is ${m.word.toLowerCase()}`)),
    m.word === 'Happy' ? note('Better people come to a happy silo.') : m.word === 'Unhappy' ? note('Somebody leaves every morning until that changes.', 'bad') : null,
    m.why.map((w) => el(`div.mood-why${w.n > 0 ? '.good' : '.bad'}`, emblem(w.n > 0 ? 'up' : 'down', 20), w.text)));
}

// ------------------------------------------------------------------ somebody ---

const KIN = ['partner', 'parent', 'child', 'friend'];

export function openPerson(id) {
  return openSheet('person', () => {
    const s = ui.state, p = s.people[id];
    if (!p) return [head('They are gone')];
    const legend = getLegend(p.legend), child = isChild(p), kin = bondsOf(s, p).sort((a, b) => KIN.indexOf(a.kind) - KIN.indexOf(b.kind)).slice(0, 6);
    return [
      el(`div.who${legend ? '.famous' : ''}`, faceOf(p, s), el('div', el('h2', nameOf(p)),
        legend ? el('p.who-title', titleOf(legend)) : null,
        child ? null : el('div.who-stars', stars(p.stars, { big: true }), el('span', `${goodAt(p)}.`)),
        legend ? null : el('p', aboutOf(p)))),
      child ? growing(s, p) : nextStar(s, p),
      legend ? el('div.power', emblem('star', 30), el('span', el('b', legend.power), storyOf(s, legend, p))) : null,
      child ? null : atWork(s, p),
      p.pin && canWork(p) ? el('div.kept', el('span', 'Stays here because you said so.'), el('button.small-act', { type: 'button', dataset: { act: 'unpin' }, onclick: () => choose(unpin(ui.state, [id]), { quiet: true }) }, 'Let them move')) : null,
      kin.length ? el('div.kin', kin.map(({ kind, who }) => el('button.kin-one', { type: 'button', onclick: () => openPerson(who.id) }, faceOf(who, s), el('b', who.firstName), el('span', kind)))) : null,
      p.history.length ? el('div.history', [...p.history].reverse().slice(0, 5).map((h) => el('div', el('i', `Day ${h.day}`), el('span', h.text)))) : null,
      canWork(p) ? el('div.sheet-foot', act(p.room == null ? 'Give them a job' : 'Give them another job', { id: 'job', kind: p.room == null ? 'main' : 'plain', onclick: () => openJobs(id) })) : null,
    ];
  }, { label: 'Somebody' });
}

/** How far the next star is, or why today does not count towards it. */
function nextStar(s, p) {
  const days = daysToNext(p), room = roomOf(s, p);
  if (!days) return note('5 stars. Nobody is better.', 'good');
  const left = Math.ceil(days - p.learned - 1e-6), trade = lower(goodAt(p));
  const why = learning(s, p) ? (days - p.learned < 1 ? 'Less than a day of work to the next star.' : `${many(left, 'day')} of work to the next star.`)
    : p.hurt ? 'Nobody earns stars in bed.' : p.home ? 'Nobody earns stars at home.' : !room ? 'They earn stars by working.'
      : !starsAt(p, room.type) ? `Not earning stars here. They are ${trade}.` : isRunning(s, room) ? 'Not earning stars today.' : 'Not earning stars while the room is dark.';
  return el('div.next-star', bar(p.learned / days), el('span', why));
}

/** The room they work in and what they do there in a day, or where else they are. */
function atWork(s, p) {
  const room = roomOf(s, p), away = p.out || p.hurt || p.home || !room ? note(`${whereabouts(s, p)}.`, p.hurt ? 'bad' : '') : null;
  if (away) return away;
  const def = getRoom(room.type), right = starsAt(p, room.type) > 0;
  return el('button.choice', { type: 'button', onclick: () => openRoom(room.id) }, roomThumb(room),
    el('span.choice-words', el('b', `${def.name}, level ${room.floor}`), el(`span${right ? '.good' : ''}`, room.type === 'barracks' && s.squads[room.id] ? `In the ${s.squads[room.id].name}` : right ? 'Good at this' : 'Not good at this')),
    el(`span.person-value${right ? '.good' : ''}`, does(room.type, shareOf(s, room, p), { short: true })));
}

/** When a child starts work and as what. With two trades in the family, the player may say which. */
function growing(s, p) {
  const t = takesAfter(s, p), other = parentsOf(s, p).find((x) => x.talent !== t.talent), then = other && takesAfter(s, { ...p, after: other.id });
  const start = (x) => `start with ${many(x.stars, 'star')}`;
  return [
    el('div.next-star', bar(p.age / BAL.people.worksFrom), el('span', `${p.firstName} is ${p.age < 1 ? 'a baby' : Math.floor(p.age)}. Grown up ${grownWhen(s, p)}. Will be ${lower(TALENTS[t.talent].good)}${t.who ? `, like ${t.who.firstName},` : ''} and ${start(t)}.`)),
    other ? act(`Take after ${other.firstName} instead`, { id: 'after', kind: 'plain', sub: `${TALENTS[then.talent].good}, and ${start(then)}.`, onclick: () => choose(takeAfter(ui.state, p.id, other.id), { quiet: true }) }) : null,
  ];
}

// ---------------------------------------------------------- where they work ---

/** Whoever the player sends somewhere is not moved again by anybody else. */
const stays = () => el('p.stays', 'They stay there until you move them.');

/** Every room with a place for them, what they would do there, and what it would change. */
function openJobs(id) {
  let pick = null, all = false;
  return openSheet('jobs', (sheet) => {
    const s = ui.state, p = s.people[id];
    if (!p) return [head('They are gone')];
    const rooms = Object.values(s.silo.rooms).filter((r) => getRoom(r.type).crew && inUse(s, r) && r.id !== p.room);
    const gap = (r) => placesIn(r) - r.staff.length;
    // Where they are good, then where there is a place: a full room costs somebody else theirs.
    rooms.sort((a, b) => starsAt(p, b.type) - starsAt(p, a.type) || (gap(b) > 0) - (gap(a) > 0) || a.floor - b.floor || a.slot - b.slot);
    const chosen = pick && s.silo.rooms[pick], a = chosen ? place(s, id, pick) : null, shown = all ? rooms : rooms.slice(0, MOST_ROOMS);
    return [
      head(`Where should ${p.firstName} work?`, [stars(p.stars), ` ${goodAt(p)}.`]),
      el('div.choices', shown.map((r) => {
        const def = getRoom(r.type), good = starsAt(p, r.type) > 0;
        return el(`button.choice${pick === r.id ? '.picked' : ''}`, { type: 'button', 'aria-pressed': pick === r.id ? 'true' : 'false', onclick: () => { pick = r.id; sheet.refresh(); } },
          roomThumb(r), el('span.choice-words', el('b', `${def.name}, level ${r.floor}`), el('span', gap(r) > 0 ? many(gap(r), 'empty place') : 'Full. One would leave.')), el(`span.person-value${good ? '.good' : ''}`, does(r.type, shareOf(s, r, p), { short: true })));
      })),
      shown.length < rooms.length ? el('button.more', { type: 'button', onclick: () => { all = true; sheet.refresh(); } }, `Show all ${rooms.length} rooms`) : null,
      rooms.length ? null : note('There is no other lit room that needs people.'),
      el('div.sheet-foot', act(chosen ? `Send ${p.firstName}` : 'Pick a room', { id: 'send', off: !chosen ? 'Tap one to see what it would change.' : a.ok ? '' : a.why, sub: a ? turns(would(a), watch(chosen.type), 3) : null, onclick: () => { if (choose(place(ui.state, id, pick), { title: `${p.firstName} went to the ${getRoom(chosen.type).name}.`, first: watch(chosen.type) })) sheet.close(); } }), stays()),
    ];
  }, { label: 'Where should they work' });
}

// ----------------------------------------------------------- who goes in here ---

/** Choose people for a room: the free ones first, then those who would leave another. */
export function openPicker(id) {
  const picked = new Set();
  let order = [], at = null;
  return openSheet('pick', (sheet) => {
    const s = ui.state, room = s.silo.rooms[id], def = getRoom(room.type);
    const gaps = Math.max(0, placesIn(room) - room.staff.length), most = Math.max(1, gaps);
    for (const x of [...picked]) if (!s.people[x] || !canWork(s.people[x]) || s.people[x].room === id) picked.delete(x);
    const by = (a, b) => starsAt(b, room.type) - starsAt(a, room.type) || a.stars - b.stars || a.id - b.id;
    // First those who would hardly be missed, so that the top of the list is never the next thing to go wrong.
    // What a row says about it changes as others are picked; the order does not.
    if (at !== s.rev) { at = s.rev; order = leastMissed(s, everybody(s).filter((p) => canWork(p) && p.room != null && p.room !== id), room.type, by).map((p) => p.id); }
    const free = freePeople(s).sort(by), busy = order.map((x) => s.people[x]);
    const loss = (p) => missed(s, p, room.type, [...picked].filter((x) => x !== p.id).map((x) => s.people[x])).why;
    const row = (p) => {
      const good = starsAt(p, room.type) > 0;
      return personRow(p, s, { picked: picked.has(p.id), good, line: p.room == null ? goodAt(p) : `${whereabouts(s, p)}${loss(p) ? `. ${loss(p)}` : ''}`, value: does(room.type, shareOf(s, room, p), { short: true }),
        onclick: () => { if (picked.has(p.id)) picked.delete(p.id); else { if (picked.size >= most) picked.delete([...picked][0]); picked.add(p.id); } sheet.refresh(); } });
    };
    const answer = () => { const list = [...picked].map((who) => place(ui.state, who, id)); return list.find((x) => !x.ok) || { ...list[0], actions: list.flatMap((x) => x.actions) }; };
    const chosen = [...picked].map((x) => s.people[x].firstName), a = picked.size ? answer() : null;
    return [
      head(gaps ? 'Who should work here?' : 'Who should swap in?', gaps ? `The ${def.name} has ${many(gaps, 'empty place')}. A green number is somebody good at it.` : `The ${def.name} is full. One of them will make way.`),
      free.length ? [label('Nothing to do'), el('div.people-list', free.slice(0, 40).map(row))] : note('Nobody is free. Anybody you pick leaves another room.'),
      busy.length ? [label('Already working'), el('div.people-list', busy.slice(0, 40).map(row))] : null,
      el('div.sheet-foot', act(chosen.length ? `Send ${names(chosen)}` : gaps > 1 ? `Pick up to ${gaps}` : 'Pick somebody', {
        id: 'send', off: !chosen.length ? 'Tap a face to see what it would change.' : a.ok ? '' : a.why, sub: a ? turns(would(a), watch(room.type), 3) : null,
        onclick: () => {
          if (!choose(answer(), { title: `${names(chosen)} went to the ${def.name}.`, first: watch(room.type) })) return;
          picked.clear();
          // Straight back to the silo when every place is taken: that is the thing to look at.
          const now = ui.state.silo.rooms[id];
          if (now.staff.length >= placesIn(now)) closeSheets(); else sheet.close();
        },
      }), stays()),
    ];
  }, { label: 'Who should work here' });
}
