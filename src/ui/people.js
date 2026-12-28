/**
 * people.js: everybody in the silo, one of them, and choosing who works where.
 */
import { getRoom, TALENTS } from '../data/rooms.js';
import { getSilo } from '../data/silos.js';
import { PLACES } from '../data/enemies.js';
import { place, unplace } from '../sim/build.js';
import { missed, leastMissed } from '../sim/fixes.js';
import { reckon, moodOf, placesIn, inUse, shareOf } from '../sim/reckon.js';
import { everybody, freePeople, hurtPeople, isChild, isFree, canWork, aboutOf, bondsOf, nameOf } from '../sim/people.js';
import { el, openSheet, topSheet, closeSheets, head, act, turns, faceOf, personRow, roomThumb, note, label, emblem } from './kit.js';
import { ui, choose, would } from './ctx.js';
import { registerPanel } from './nav.js';
import { does, many, people, names, goodAt } from './words.js';
import { watch, openRoom } from './roomSheet.js';

const old = (p) => (p.age < 1 ? 'A baby' : many(Math.floor(p.age), 'year old', 'years old'));
const roomOf = (s, p) => s.silo.rooms[p.room] || null;
const tripOf = (s, p) => s.trips.find((t) => t.id === p.out);

/** Where somebody is and what they are doing, in a few words. */
export function whereabouts(s, p) {
  if (p.out) { const t = tripOf(s, p); return t ? `Outside, ${t.place ? `at ${PLACES[t.place].name}` : `at ${getSilo(t.silo).name}`}` : 'Outside'; }
  if (p.hurt) return `Hurt. In bed for ${many(Math.ceil(p.hurt), 'more day', 'more days')}`;
  if (isChild(p)) return old(p);
  const room = roomOf(s, p);
  return room ? `${getRoom(room.type).name}, level ${room.floor}` : 'Free';
}

// ---------------------------------------------------------------- everybody ---

registerPanel('people', () => {
  const s = ui.state, r = reckon(s), all = everybody(s), free = freePeople(s), hurt = hurtPeople(s);
  const out = all.filter((p) => p.out), kids = all.filter((p) => isChild(p)), busy = all.filter((p) => canWork(p) && !isFree(p));
  const part = (title, list, line) => (list.length ? [label(`${title}: ${list.length}`), el('div.people-list', list.map((p) => personRow(p, s, { line: line(p), onclick: () => openPerson(p.id) })))] : []);
  const rooms = Object.values(s.silo.rooms).filter((x) => x.staff.length).sort((a, b) => a.floor - b.floor || a.slot - b.slot);
  return [
    head(people(all.length), r.freeBeds > 0 ? `${many(r.freeBeds, 'bed is', 'beds are')} free, so more people will come.` : r.freeBeds < 0 ? `${people(-r.freeBeds)} without a bed.` : 'Every bed is taken, so nobody new can come.'),
    s.shown.mood ? mood(s) : null,
    ...part('Free to work', free, (p) => goodAt(p)),
    ...part('Hurt', hurt, (p) => whereabouts(s, p)),
    ...part('Outside', out, (p) => whereabouts(s, p)),
    rooms.length ? [label(`Working: ${busy.length}`), el('div.choices', rooms.map((x) => el('button.choice', { type: 'button', onclick: () => openRoom(x.id) }, roomThumb(x),
      el('span.choice-words', el('b', `${getRoom(x.type).name}, level ${x.floor}`), el('span.crew-faces.small', x.staff.slice(0, 5).map((id) => faceOf(s.people[id], s)), x.staff.length > 5 ? `and ${x.staff.length - 5} more` : null)))))] : null,
    ...part('Children', kids, (p) => whereabouts(s, p)),
  ];
});

function mood(s) {
  const m = moodOf(s);
  return el('div.mood', el('div.mood-top', emblem('heart', 30), el('b', `The silo is ${m.word.toLowerCase()}`)),
    m.word === 'Happy' ? note('More people come to a happy silo.') : m.word === 'Unhappy' ? note('Somebody leaves every morning until that changes.', 'bad') : null,
    m.why.map((w) => el(`div.mood-why${w.n > 0 ? '.good' : '.bad'}`, emblem(w.n > 0 ? 'up' : 'down', 20), w.text)));
}

// ------------------------------------------------------------------ somebody ---

export function openPerson(id) {
  return openSheet('person', () => {
    const s = ui.state, p = s.people[id];
    if (!p) return [head('They are gone')];
    const def = roomOf(s, p) && getRoom(roomOf(s, p).type), right = def?.talent === p.talent;
    const kin = bondsOf(s, p).sort((a, b) => 'partner parent child friend'.indexOf(a.kind) - 'partner parent child friend'.indexOf(b.kind)).slice(0, 6);
    const works = canWork(p), room = roomOf(s, p);
    return [
      el('div.who', faceOf(p, s), el('div', el('h2', nameOf(p)), el('p', isChild(p) ? `${old(p)}.` : `${Math.floor(p.age)}. ${goodAt(p)}.`), el('p', aboutOf(p)))),
      room ? el('button.choice', { type: 'button', onclick: () => openRoom(room.id) }, roomThumb(room), el('span.choice-words', el('b', `${def.name}, level ${room.floor}`), el(`span${right ? '.good' : ''}`, room.type === 'barracks' ? `In ${s.squads[room.id]?.name || 'the squad'}` : right ? 'The right job for them' : 'Works here')))
        : note(whereabouts(s, p) === 'Free' ? 'Nothing to do yet.' : `${whereabouts(s, p)}.`, p.hurt ? 'bad' : ''),
      kin.length ? el('div.kin', kin.map(({ kind, who }) => el('button.kin-one', { type: 'button', onclick: () => openPerson(who.id) }, faceOf(who, s), el('b', who.firstName), el('span', kind)))) : null,
      p.history.length ? el('div.history', [...p.history].reverse().slice(0, 5).map((h) => el('div', el('i', `Day ${h.day}`), el('span', h.text)))) : null,
      works ? act(p.room == null ? 'Give them a job' : 'Give them another job', { id: 'job', kind: p.room == null ? 'main' : 'plain', onclick: () => openJobs(id) }) : null,
      works && p.room != null ? act('Set them free', { kind: 'plain', onclick: () => choose(unplace(ui.state, id), { title: `${p.firstName} is free.`, first: watch(room.type) }) }) : null,
    ];
  }, { label: 'Somebody' });
}

/** Every room with a place for them, what they would do there, and what it would change. */
function openJobs(id) {
  let pick = null;
  return openSheet('jobs', (sheet) => {
    const s = ui.state, p = s.people[id];
    if (!p) return [head('They are gone')];
    const rooms = Object.values(s.silo.rooms).filter((r) => getRoom(r.type).crew && inUse(s, r) && r.id !== p.room);
    const gap = (r) => placesIn(r) - r.staff.length;
    rooms.sort((a, b) => (gap(b) > 0) - (gap(a) > 0) || (getRoom(b.type).talent === p.talent) - (getRoom(a.type).talent === p.talent) || a.floor - b.floor || a.slot - b.slot);
    const chosen = pick && s.silo.rooms[pick], a = chosen ? place(s, id, pick) : null;
    return [
      head(`Where should ${p.firstName} work?`, `${goodAt(p)}.`),
      el('div.choices', rooms.map((r) => {
        const def = getRoom(r.type), good = def.talent === p.talent;
        return el(`button.choice${pick === r.id ? '.picked' : ''}`, { type: 'button', 'aria-pressed': pick === r.id ? 'true' : 'false', onclick: () => { pick = r.id; sheet.refresh(); } },
          roomThumb(r), el('span.choice-words', el('b', `${def.name}, level ${r.floor}`), el('span', gap(r) > 0 ? many(gap(r), 'empty place') : 'Full. Somebody would make way.')), el(`span.person-value${good ? '.good' : ''}`, does(r.type, shareOf(s, r, p), { short: true })));
      })),
      rooms.length ? null : note('There is no other lit room that needs people.'),
      el('div.sheet-foot', act(chosen ? `Send ${p.firstName}` : 'Pick a room', { id: 'send', off: !chosen ? 'Tap one to see what it would change.' : a.ok ? '' : a.why, sub: a ? turns(would(a), watch(chosen.type), 3) : null, onclick: () => { if (choose(place(ui.state, id, pick), { title: `${p.firstName} went to the ${getRoom(chosen.type).name}.`, first: watch(chosen.type) })) sheet.close(); } })),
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
    const by = (a, b) => (b.talent === def.talent) - (a.talent === def.talent) || a.id - b.id;
    // First those who would hardly be missed, so that the top of the list is never the next thing to go wrong.
    // What a row says about it changes as others are picked; the order does not.
    if (at !== s.rev) { at = s.rev; order = leastMissed(s, everybody(s).filter((p) => canWork(p) && p.room != null && p.room !== id), room.type, by).map((p) => p.id); }
    const free = freePeople(s).sort(by), busy = order.map((x) => s.people[x]);
    const loss = (p) => missed(s, p, room.type, [...picked].filter((x) => x !== p.id).map((x) => s.people[x])).why;
    const row = (p) => {
      const good = p.talent === def.talent;
      return personRow(p, s, { picked: picked.has(p.id), good, line: p.room == null ? goodAt(p) : `${good ? `${goodAt(p)}. ` : ''}${whereabouts(s, p)}${loss(p) ? `. ${loss(p)}` : ''}`, value: does(room.type, shareOf(s, room, p), { short: true }),
        onclick: () => { if (picked.has(p.id)) picked.delete(p.id); else { if (picked.size >= most) picked.delete([...picked][0]); picked.add(p.id); } sheet.refresh(); } });
    };
    const answer = () => { const list = [...picked]; if (gaps) return { ok: true, actions: list.map((who) => ({ type: 'PLACE', who, room: id })) }; return place(ui.state, list[0], id); };
    const chosen = [...picked].map((x) => s.people[x].firstName), a = picked.size ? answer() : null;
    return [
      head(gaps ? `Who should work here?` : 'Who should swap in?', gaps ? `The ${def.name} has ${many(gaps, 'empty place')}. A green number is somebody good at it.` : `The ${def.name} is full. One of them will make way.`),
      free.length ? [label('Free'), el('div.people-list', free.map(row))] : note('Nobody is free. Anybody you pick leaves another room.'),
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
      })),
    ];
  }, { label: 'Who should work here' });
}

export { TALENTS, topSheet };
