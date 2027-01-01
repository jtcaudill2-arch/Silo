/**
 * people.js: everybody in the silo, one of them, one household, and sending
 * somebody to a place. People find their own homes and work, so none of this
 * has to be used: it is for looking somebody up, and for having a say.
 */
import { BAL } from '../config/balance.js';
import { getRoom, aRoom, theRoom, TALENTS } from '../data/rooms.js';
import { getLegend } from '../data/legends.js';
import { place, unpin, pinned } from '../sim/spots.js';
import { reckon, placesIn, inUse, shareOf, starsAt } from '../sim/reckon.js';
import { comforts } from '../sim/comfort.js';
import { nobodyComes } from '../sim/groups.js';
import { households, called } from '../sim/homes.js';
import { everybody, freePeople, isChild, isOld, ageOf, canWork, aboutOf, bondsOf, nameOf } from '../sim/people.js';
import { daysToNext, learning, takesAfter, partsToGrow, atSchool } from '../sim/lives.js';
import { isOpenTo } from '../sim/build.js';
import { arrows } from '../sim/guide.js';
import { tripAt } from '../sim/outside.js';
import { squadName } from '../sim/fights.js';
import { gearOf, gearName } from '../sim/gear.js';
import { theSilo } from '../data/silos.js';
import { el, openSheet, closeSheets, head, act, turns, faceOf, personRow, roomThumb, note, label, emblem, stars, more } from './kit.js';
import { ui, choose, would } from './ctx.js';
import { registerPanel } from './nav.js';
import { wouldDo, many, people, names, goodAt, mainNumber } from './words.js';
import { soonText } from './today.js';
import { doing, thinks, misses } from './minds.js';
import { benchFor } from '../render/dayplan.js';
import { legendWall, titleOf, storyOf } from './legends.js';
import { freeFloors, openBuild } from './build.js';
import { openLevel } from './level.js';
import { roomLine } from './hud.js';
import { bannerOf } from './otherSilo.js';

const SHOWN = 30; // rows before "Show more"
const JOBS = 12; // places offered before "Show all"

const upper = (text) => text[0].toUpperCase() + text.slice(1);
const lower = (text) => text[0].toLowerCase() + text.slice(1);
/** "7 years old" for a child, and a word for everybody else. */
const old = (p) => (p.age < 1 ? 'A baby' : isChild(p) ? many(Math.floor(p.age), 'year old', 'years old') : ageOf(p));
const nameOfPlace = (room) => room.name || getRoom(room.type).name;
const roomOf = (s, p) => s.silo.rooms[p.room] || null;
const tripOf = (s, p) => s.trips.find((t) => t.id === p.out);
const grownWhen = (s, p) => soonText(s.clock, partsToGrow(s, p));
/** The few everybody has heard of, and then the best at their trade. */
const byStars = (a, b) => !!b.legend - !!a.legend || isChild(a) - isChild(b) || b.stars - a.stars || a.id - b.id;

/** What a row says about somebody. */
function whereabouts(s, p) {
  if (p.out) { const t = tripOf(s, p); return t ? `Outside, ${tripAt(t)}` : 'Outside'; }
  if (p.hurt) return `Hurt. In bed for ${many(Math.ceil(p.hurt), 'more day', 'more days')}`;
  if (isChild(p)) return `Grown up ${grownWhen(s, p)}`;
  const room = roomOf(s, p);
  return room ? `${nameOfPlace(room)}, floor ${room.floor}` : isOld(p) ? 'Rests now' : 'Looking for work';
}

// ---------------------------------------------------------------- everybody ---

registerPanel('people', (sheet, opts) => {
  const s = ui.state, n = everybody(s).length, wall = opts.tab === 'legends';
  const tab = (id, name, on) => el(`button.tab${on ? '.on' : ''}`, { type: 'button', role: 'tab', 'aria-selected': on ? 'true' : 'false', onclick: () => { opts.tab = id; sheet.body.scrollTop = 0; sheet.refresh(); } }, name);
  return [
    head(n === 1 ? '1 person lives here' : `${n} people live here`, whoIsNext(s)),
    el('div.tabs', { role: 'tablist' }, tab('all', 'Everybody', !wall), tab('legends', 'Legends', wall)),
    ...(wall ? legendWall(s) : lookThrough(s, sheet, opts)),
  ];
}, { label: 'People' });

/** How many have nothing to do and no open job to go to, once they are more than a few. Or 0. */
export function withoutWork(s) {
  const r = reckon(s), n = r.idle - r.openJobs;
  return n > Math.max(BAL.work.many[0], BAL.needs.idle * r.workers) ? n : 0;
}
/** Build, with what would give them work marked. With no floor left for it, a better place would: the one that has an arrow. */
export function findWork() {
  const s = ui.state, up = freeFloors(s).length ? null : arrows(s).find((x) => getRoom(x.type).jobs);
  return up ? openLevel(up.floor) : openBuild({ helps: ['recycling'], need: 'work' });
}
/** There are as many open jobs as people without one. */
const findThemselves = (s) => { const { idle, openJobs } = reckon(s); return openJobs >= idle && openJobs > 0; };
const MORE_WORK = 'A new place, or a better one, would have work for them.';

/** Is there room for the next one, as the top of the screen says it, or why is nobody coming? */
const whoIsNext = (s) => nobodyComes(s) || `${roomLine(s)}.`;

/** The ways to look through them. Each is {id, name, list, line, side, sort}, and one with nobody in it is not offered. */
function filters(s) {
  const all = everybody(s), where = (p) => whereabouts(s, p);
  return [
    { id: 'all', name: 'All', list: all, line: where, sort: byStars },
    { id: 'free', name: 'No job', list: freePeople(s), line: goodAt, sort: byStars },
    { id: 'kids', name: 'Children', list: all.filter(isChild), line: where, side: (p) => (atSchool(s, p) ? 'educated' : null), sort: (a, b) => b.age - a.age || a.id - b.id },
    { id: 'educated', name: 'Educated', list: all.filter((p) => p.educated), line: where, sort: byStars },
    { id: 'old', name: 'Old', list: all.filter(isOld), line: where, sort: (a, b) => b.age - a.age || a.id - b.id },
    { id: 'hurt', name: 'Hurt', list: all.filter((p) => p.hurt), line: where, sort: byStars },
    { id: 'out', name: 'Outside', list: all.filter((p) => p.out), line: where, sort: byStars },
    { id: 'pinned', name: 'Placed by you', list: pinned(s), line: where, sort: byStars },
  ].filter((f) => f.id === 'all' || f.list.length);
}

function lookThrough(s, sheet, opts) {
  const list = filters(s), homes = households(s).filter((who) => who.length > 1), find = (opts.find || '').trim().toLowerCase();
  const show = homes.length && opts.show === 'homes' ? null : list.find((f) => f.id === opts.show) || list[0];
  const pick = (id) => () => { opts.show = id; opts.more = 0; sheet.refresh(); };
  const pill = (id, name, n, on) => el(`button.pill${on ? '.on' : ''}`, { type: 'button', dataset: { show: id }, 'aria-pressed': on ? 'true' : 'false', onclick: pick(id) }, name, el('b', String(n)));
  const pills = [...list.map((f) => pill(f.id, f.name, f.list.length, !find && f === show)), homes.length ? pill('homes', 'Families', homes.length, !find && !show) : null];
  return [
    el('label.find-row', emblem('search', 22), el('input.find-field', { type: 'search', value: opts.find || '', placeholder: 'Find somebody by name', autocomplete: 'off', spellcheck: false, enterKeyHint: 'search', 'aria-label': 'Find somebody by name', oninput: (e) => { opts.find = e.target.value; opts.more = 0; sheet.refresh(); } })),
    el('div.pills', { hidden: !!find }, pills),
    el('div.people-list', find ? found(s, sheet, opts, find) : show ? rows(s, sheet, opts, [...show.list].sort(show.sort), show) : families(s, sheet, opts, homes)),
  ];
}

/** The first of a long list, and a button for the rest. */
function some(sheet, opts, list, row) {
  const most = SHOWN * (1 + (opts.more || 0));
  return [...list.slice(0, most).map(row), list.length > most ? el('button.more', { type: 'button', onclick: () => { opts.more = (opts.more || 0) + 1; sheet.refresh(); } }, `Show more. ${list.length - most} left`) : null];
}
function rows(s, sheet, opts, list, { id, line, side = () => null }) {
  return [
    id === 'pinned' ? el('div.kept', el('span', 'They work where you put them.'), el('button.small-act', { type: 'button', dataset: { act: 'unpin' }, onclick: () => { for (const p of list) ui.store.dispatchAll(unpin(ui.state, p.id).actions); } }, 'Let them choose')) : null,
    id === 'free' && !findThemselves(s) ? el('div.kept', el('span', MORE_WORK), el('button.small-act', { type: 'button', dataset: { act: 'work' }, onclick: findWork }, 'Build')) : null,
    ...some(sheet, opts, list, (p) => personRow(p, s, { line: line(p), value: side(p), good: true, onclick: () => openPerson(p.id) })),
  ];
}
/** Whose names begin with it come first. */
function found(s, sheet, opts, find) {
  const at = (p) => { const full = nameOf(p).toLowerCase(); return full.startsWith(find) || p.lastName.toLowerCase().startsWith(find) ? 0 : full.includes(find) ? 1 : 2; };
  const list = everybody(s).filter((p) => at(p) < 2).sort((a, b) => at(a) - at(b) || byStars(a, b));
  return list.length ? rows(s, sheet, opts, list, { line: (p) => whereabouts(s, p) }) : note(`Nobody here is called ${opts.find.trim()}.`);
}

// --------------------------------------------------------------- households ---

const FACES = 4; // of one household in a row
const homeOf = (s, p) => s.silo.rooms[p.home] || null;

function families(s, sheet, opts, homes) {
  return some(sheet, opts, homes.sort((a, b) => b.length - a.length || a[0].id - b[0].id), (who) => {
    const home = homeOf(s, who[0]);
    return el('button.person-row', { type: 'button', onclick: () => openHousehold(who[0].id) }, el('span.faces', who.slice(0, FACES).map((p) => faceOf(p, s, { small: true }))),
      el('span.person-words', el('b', called(who)), el('span', `${people(who.length)}, ${home ? `floor ${home.floor}` : 'no beds yet'}`)));
  });
}

/** The people somebody lives with. */
function openHousehold(id) {
  return openSheet('family', () => {
    const s = ui.state, who = households(s).find((list) => list.some((p) => p.id === id));
    if (!who) return [head('They are gone')];
    return [head(called(who), who.length > 1 ? `${people(who.length)} together.` : 'On their own.'), atHome(s, who[0]), el('div.people-list', who.map((p) => personRow(p, s, { line: whereabouts(s, p), onclick: () => openPerson(p.id) })))];
  }, { label: 'A family' });
}

// ------------------------------------------------------------------ somebody ---

const KIN = ['partner', 'parent', 'child', 'friend'];

export function openPerson(id) {
  const opts = {};
  return openSheet('person', (sheet) => {
    const s = ui.state, p = s.people[id];
    if (!p) return [head('They are gone')];
    const legend = getLegend(p.legend), child = isChild(p), kin = bondsOf(s, p).sort((a, b) => KIN.indexOf(a.kind) - KIN.indexOf(b.kind)).slice(0, 8);
    return [
      el(`div.who${legend ? '.famous' : ''}`, faceOf(p, s), el('div', el('h2', nameOf(p)),
        legend ? el('p.who-title', titleOf(legend)) : null,
        child ? el('p', `${old(p)}.`) : el('div.who-stars', stars(p.stars, { big: true }), el('span', `${goodAt(p)}.`)),
        child || legend ? null : el('p', `${old(p)}.`))),
      el('div.says', el('span', `${doing(s, p)}.`), el('q', thinks(s, p))),
      legend ? el('div.power', emblem('star', 30), el('span', el('b', legend.power), storyOf(s, legend, p))) : null,
      child ? growing(s, p) : isOld(p) && p.room == null ? resting(s, p) : atWork(s, p),
      atHome(s, p),
      p.educated ? el('p.taught', emblem('book', 26), BAL.work.taught > 1 ? 'Educated. They get more done, and the best places need them.' : 'Educated. The best places need them.') : null,
      kin.length ? el('div.kin', kin.map(({ kind, who }) => el('button.kin-one', { type: 'button', onclick: () => openPerson(who.id) }, faceOf(who, s), el('b', who.firstName), el('span', kind)))) : null,
      canWork(p) ? el('div.sheet-foot', jobButtons(p)) : null,
      more(sheet, opts, () => [
        legend ? null : el('p.about', aboutOf(p)),
        p.came ? el('p.who-came', bannerOf(p.came, 17, 22), `Came from ${theSilo(p.came)}.`) : null,
        p.history.length ? el('div.history', [...p.history].reverse().slice(0, 6).map((h) => el('div', el('i', `Day ${h.day}`), el('span', h.text)))) : null,
      ]),
    ];
  }, { label: 'Somebody' });
}

/** People choose for themselves. The player may choose for them, and may let go again. */
const jobButtons = (p) => el(`div.two${p.pin ? '' : '.alone'}`,
  p.pin ? act('Let them choose', { id: 'unpin', kind: 'plain', onclick: () => choose(unpin(ui.state, p.id), { title: `${p.firstName} chooses for themselves again.` }) }) : null,
  act(p.room == null ? 'Give them a job' : 'Move them', { id: 'job', kind: 'plain', onclick: () => openJobs(p.id) }));

const noJob = (line) => el('div.choice.still', el('span.thumb.none', emblem('no_crew', 30)), el('span.choice-words', el('b', 'No job yet'), el('span', line)));
/** Where they work, how it suits them, and what comes of it. */
function atWork(s, p) {
  const room = roomOf(s, p);
  if (!room) return p.hurt || p.out ? null : findThemselves(s) ? noJob('They will find one by themselves.') : el('button.choice', { type: 'button', dataset: { act: 'work' }, onclick: findWork }, ...noJob(MORE_WORK).childNodes, el('em.do', 'Build'));
  const right = starsAt(p, room.type) > 0, squad = room.type === 'barracks' && s.squads[room.id], days = daysToNext(p), gives = wouldDo(room.type, shareOf(s, room, p));
  const line = squad ? `In ${squadName(squad.name)}, with ${carried(s, room.id)}.` : right ? p.stars === 5 ? 'Nobody is better at it.' : learning(s, p) && days ? `Next star in ${days - p.learned <= 1 ? 'a day' : `${Math.ceil(days - p.learned)} days`}.` : 'Good at this.' : `Would do better elsewhere. ${goodAt(p)}.`;
  return el('button.choice', { type: 'button', onclick: () => openLevel(room.floor) }, roomThumb(room),
    el('span.choice-words', el('b', `${nameOfPlace(room)}, floor\u00a0${room.floor}`), el('span', line), p.pin ? el('span.pinned', 'You put them here.') : null), gives ? el(`span.person-value${right ? '.good' : ''}`, gives) : null);
}

/** "rifles and padded armor": what their squad carries. */
function carried(s, id) { const { gun, shown } = gearOf(s, id); return names([gun || 'pipe', shown].filter(Boolean).map((x) => lower(gearName(x)))); }

/** Where they live, and the one thing they would change about it. */
function atHome(s, p) {
  const room = homeOf(s, p), miss = misses(s, p);
  if (!room) return el('div.choice.still.bad', el('span.thumb.none', emblem('bed', 34)), el('span.choice-words', el('b', 'No bed'), el('span', 'They sleep at the Gate. More Homes would help.')));
  const noise = comforts(s).homes.get(room.id)?.why.find((w) => w.n < 0 && w.room);
  return el('button.choice', { type: 'button', onclick: () => openLevel(room.floor) }, roomThumb(room),
    el('span.choice-words', el('b', `${room.name || 'Home'}, floor\u00a0${room.floor}`), el('span', noise ? `Hears ${theRoom(s.silo.rooms[noise.room])} at night.` : miss ? `Would like ${aRoom(miss)} nearby.` : 'Likes it there.')));
}

/** When a child starts work, as what, and whether a School comes into it. */
function growing(s, p) {
  const t = takesAfter(s, p), school = atSchool(s, p);
  return el('div.choice.still', el('span.thumb.none', emblem(school ? 'book' : 'child', 32)), el('span.choice-words', el('b', `Grown up ${grownWhen(s, p)}${school ? ', and educated' : ''}`),
    el('span', `Will be ${lower(TALENTS[t.talent].good)}${t.who ? `, like ${t.who.firstName}` : ''}.`), !school && isOpenTo(s, 'schoolhouse') ? el('span', 'Not educated: no School reaches their home.') : null));
}

/** From seventy on they rest, and there is nothing to decide about it but where they can sit. */
function resting(s, p) {
  const home = homeOf(s, p), park = home && benchFor(s, home);
  return el('div.choice.still', park ? roomThumb(park) : el('span.thumb.none', emblem('sun', 32)), el('span.choice-words', el('b', 'They rest now'), el('span', park ? 'They have worked enough. By day they sit on a bench in the Park.' : 'They have worked enough. They would like a bench in a Park near home.')));
}

// ---------------------------------------------------------- where they work ---

/** Every place with jobs, the best for them first. One tap and they are there. */
function openJobs(id) {
  let all = false;
  return openSheet('jobs', (sheet) => {
    const s = ui.state, p = s.people[id];
    if (!p) return [head('They are gone')];
    const send = (r) => { if (choose(place(ui.state, id, r.id), { title: `${p.firstName} works at ${theRoom(r)} now.`, line: 'They stay there until you let them choose again.' })) sheet.close(); };
    const gap = (r) => placesIn(r) - r.staff.length, spots = Object.values(s.silo.rooms).filter((r) => getRoom(r.type).jobs && inUse(s, r) && r.id !== p.room);
    // Where they are good, then where there is a place: a full one costs somebody else theirs.
    spots.sort((a, b) => starsAt(p, b.type) - starsAt(p, a.type) || (gap(b) > 0) - (gap(a) > 0) || a.floor - b.floor);
    return [
      head(`Where should ${p.firstName} work?`, `${goodAt(p)}. They stay where you put them.`),
      spots.length ? el('div.choices', (all ? spots : spots.slice(0, JOBS)).map((r) => {
        const good = starsAt(p, r.type) > 0, a = place(s, id, r.id), line = !a.ok ? a.why : a.instead ? `Full. They would take ${a.instead.firstName}’s place.` : many(gap(r), 'free job');
        return el(`button.choice${a.ok ? '' : '.off'}`, { type: 'button', dataset: { room: r.id }, 'aria-disabled': a.ok ? undefined : 'true', onclick: () => send(r) }, roomThumb(r),
          el('span.choice-words', el('b', `${nameOfPlace(r)}, floor\u00a0${r.floor}`), el('span', line)), el(`span.person-value${good ? '.good' : ''}`, wouldDo(r.type, shareOf(s, r, p)) || (good ? 'good at it' : '')));
      })) : note('Nowhere else has jobs yet.'),
      !all && spots.length > JOBS ? el('button.more', { type: 'button', onclick: () => { all = true; sheet.refresh(); } }, `Show all ${spots.length} places`) : null,
    ];
  }, { label: 'Where should they work' });
}

// ----------------------------------------------------------- who goes in here ---

/** Choose people for one place: whoever has no job first, then those who would leave another. */
export function openPicker(id) {
  const picked = new Set();
  let order = [], at = null;
  return openSheet('pick', (sheet) => {
    const s = ui.state, room = s.silo.rooms[id], name = theRoom(room);
    const gaps = Math.max(0, placesIn(room) - room.staff.length), most = Math.max(1, gaps);
    for (const x of [...picked]) if (!s.people[x] || !canWork(s.people[x]) || s.people[x].room === id) picked.delete(x);
    const by = (a, b) => starsAt(b, room.type) - starsAt(a, room.type) || a.stars - b.stars || a.id - b.id;
    const guards = (p) => room.type === 'barracks' && s.silo.rooms[p.room].type === 'barracks'; // from one squad to another the Gate gains nobody: they come last
    if (at !== s.rev) { at = s.rev; order = everybody(s).filter((p) => canWork(p) && p.room != null && p.room !== id).sort((a, b) => guards(a) - guards(b) || by(a, b)).map((p) => p.id); }
    const free = freePeople(s).sort(by), busy = order.map((x) => s.people[x]);
    const row = (p) => personRow(p, s, {
      picked: picked.has(p.id), good: starsAt(p, room.type) > 0, line: p.room == null ? goodAt(p) : whereabouts(s, p), value: wouldDo(room.type, shareOf(s, room, p)) || null,
      onclick: () => { if (picked.has(p.id)) picked.delete(p.id); else { if (picked.size >= most) picked.delete([...picked][0]); picked.add(p.id); } sheet.refresh(); },
    });
    const answer = () => { const list = [...picked].map((who) => place(ui.state, who, id)); return list.find((x) => !x.ok) || { ...list[0], actions: list.flatMap((x) => x.actions) }; };
    const chosen = [...picked].map((x) => s.people[x].firstName), a = picked.size ? answer() : null;
    return [
      head(gaps ? 'Who should work here?' : 'Who should swap in?', gaps ? `${upper(name)} has ${many(gaps, 'free job')}.` : `${upper(name)} is full. One of them will make way.`),
      free.length ? [label('No job yet'), el('div.people-list', free.slice(0, SHOWN).map(row))] : null,
      busy.length ? [label('Already working'), el('div.people-list', busy.slice(0, SHOWN).map(row))] : null,
      el('div.sheet-foot', act(chosen.length ? `Send ${names(chosen)}` : gaps > 1 ? `Pick up to ${gaps}` : 'Pick somebody', {
        id: 'send', off: !chosen.length ? 'They stay where you put them.' : a.ok ? '' : a.why, sub: a ? turns(would(a), mainNumber(room.type), 2) : null,
        onclick: () => {
          if (!choose(answer(), { title: `${names(chosen)} went to ${name}.`, first: mainNumber(room.type) })) return;
          picked.clear();
          // Straight back to the silo when every place is taken: that is the thing to look at.
          const now = ui.state.silo.rooms[id];
          if (now.staff.length >= placesIn(now)) closeSheets(); else sheet.close();
        },
      })),
    ];
  }, { label: 'Who should work here' });
}
