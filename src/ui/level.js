/**
 * level.js: the page of one level. A window on it, what it does here in one or
 * two sentences, and who is in it. Then what can be done with it, the small
 * things last.
 *
 * Level 1 is the Gate, and has a page of its own in defences.js. Homes are in
 * levelHomes.js, a level with nothing on it in levelShut.js, and making one
 * better, swapping it and naming it in levelActs.js.
 */
import { BAL } from '../config/balance.js';
import { getRoom, titleOf, theRoom } from '../data/rooms.js';
import { roomOn, reckon, isBusy, placesIn, crewOf, isNear, reachOf, niceOf, fullMakes, toOpen } from '../sim/reckon.js';
import { mend, mendCost } from '../sim/build.js';
import { isChild, hurtPeople } from '../sim/people.js';
import { GEAR, getTreasure } from '../data/treasures.js';
import { getSilo, theSilo } from '../data/silos.js';
import { squads, low } from '../sim/fights.js';
import { kinds, make, free } from '../sim/gear.js';
import { known, reached } from '../sim/rivals.js';
import { has, study } from '../sim/treasure.js';
import { couldLeave, lineTo, livesIn, mood, peopleBy } from '../sim/guests.js';
import { wouldGuard } from '../sim/placing.js';
import { openSheet, act, bar, el, emblem, framed, label, price } from './kit.js';
import { treasurePicture } from './pictures.js';
import { ui, choose } from './ctx.js';
import { openPanel } from './nav.js';
import { openBuild, takeBack, freeLevels } from './build.js';
import { worker, emptyPlace, squadName, whereIs, upper, theirs } from './squads.js';
import { openGear, openGets, asWorn, nameNow, tiles, waitingSets } from './gearPage.js';
import { many, people, names } from './words.js';
import { soonText } from './today.js';
import { windowOn, plate, above } from './strip.js';
import { homesPage } from './levelHomes.js';
import { shutPage, openBuildHere } from './levelShut.js';
import { better, allBetter, smallActs, openRename } from './levelActs.js';
import { openDoor } from './defences.js';

const FEW = 8; // faces, before "All 12"

export function openLevel(n) {
  const s = ui.state;
  if (n === 1) return openDoor();
  if (!s.silo.floors[n - 1]) return null;
  if (freeLevels(s).includes(n) && !s.silo.floors[n - 1].thief && !s.silo.floors[n - 1].asleep) return openBuild({ floor: n });
  const opts = { all: false };
  const sheet = openSheet('level', (sheet) => {
    const now = ui.state, room = roomOn(now, n);
    return room ? page(now, sheet, room, opts) : shutPage(now, sheet, n);
  }, { label: `Level ${n}` });
  above(n);
  return sheet;
}

/** The list of levels a thing is about: "levels 3, 5 and 6". */
const levels = (list) => `level${list.length > 1 ? 's' : ''} ${names(list.map(String))}`;

function page(s, sheet, room, opts) {
  const r = reckon(s), def = getRoom(room.type), busy = isBusy(s, room), dark = r.dark.has(room.id);
  return [
    el('div.level-window', windowOn(s, room, { dark: dark || room.wrecked || busy }), plate(room.floor)),
    title(room),
    busy ? working(s, room) : room.wrecked ? broken(s, room) : dark ? noPower(room) : null,
    ...(busy || room.wrecked ? [] : room.type === 'residences' ? homesPage(s, sheet, room, opts) : [facts(s, room), crew(s, sheet, room, opts)]),
    ...(busy || room.wrecked ? [] : [better(s, room, opts), allBetter(s, room.type, room.rank)]),
    busy || def.fixed ? null : smallActs(s, room),
  ];
}

/** Its name, and a pencil beside it: it can be called anything. */
function title(room) {
  const kind = titleOf({ ...room, name: '' });
  return el('header.level-title', el('button.level-name', { type: 'button', dataset: { act: 'rename' }, 'aria-label': `${titleOf(room)}. Give it another name`, onclick: () => openRename(room.floor) }, el('h2', titleOf(room)), emblem('pencil', 22)), room.name ? el('p', kind) : null);
}

// ------------------------------------------------------ what is going on in it ---

function working(s, room) {
  const total = BAL.silo.buildParts, left = room.busyUntil - s.clock.cycle;
  return el('div.going', el('p', el('b', `${getRoom(room.type).many ? 'They are' : 'It is'} being built.`), ` Ready ${soonText(s.clock, left)}.`), bar(1 - (left - s.clock.tickOfCycle / BAL.time.TICKS_PER_CYCLE) / total),
    room.fresh ? act('Change your mind', { id: 'undo', kind: 'plain', sub: `It will be as it was${room.paid ? ', and all of the scrap comes back' : ''}.`, onclick: () => { if (takeBack(room.floor) && !roomOn(ui.state, room.floor)) openBuildHere(room.floor); } }) : null); // with nothing there before it, something else is chosen
}
function broken(s, room) {
  const a = mend(s, room.floor);
  return el('div.going.bad', el('p', el('b', 'Raiders wrecked it.'), ' Nobody can use it like this.'), act('Mend it', { id: 'mend', cost: mendCost(room), off: a.ok ? '' : a.why, onclick: () => choose(mend(ui.state, room.floor), { title: `${upper(theRoom(room))} is as good as new.`, sound: 'restore' }) }));
}
const noPower = (room) => el('div.going.bad', el('p', el('b', 'It is dark.'), ` There is not enough power for ${room.type === 'residences' ? 'these Homes' : 'this level'}.`), act('Build a Generator', { id: 'power', kind: 'plain', onclick: () => openBuild({ helps: ['generator_hall'], need: 'power' }) }));

// ------------------------------------------------------------- what it does here ---

const fact = (icon, text, tone = '', line = null) => el(`div.level-fact${tone ? `.${tone}` : ''}`, emblem(icon, 28), el('p', el('b', text), line ? el('span', line) : null));

function facts(s, room) {
  const r = reckon(s), def = getRoom(room.type), out = [], n = r.makes.get(room.id) || 0, at = crewOf(s, room).length, places = placesIn(room), dark = r.dark.has(room.id) || room.wrecked;
  const near = isNear(room.type) ? r.homes.filter((h) => r.reaching(h.floor)[room.type] === room) : [], who = near.flatMap((h) => r.living.get(h.id));
  const shut = !!places && def.jobs === 'few' && !r.open.has(room.id) && !dark;
  if (shut) { const need = toOpen(room.type); out.push(fact('no_crew', 'It is shut.', 'bad', `It opens when ${need} work here. ${at ? `${at} ${at === 1 ? 'does' : 'do'} now` : 'Nobody does now'}.`)); }
  if (def.each && !dark) {
    const [icon, now] = { food: ['food', `Feeds ${people(Math.floor(n))}.`], water: ['water', `Water for ${people(Math.floor(n))}.`], power: ['power', `Power for ${many(Math.floor(n), 'level')}.`], scrap: ['scrap', `Makes ${Math.floor(n)} scrap a day.`] }[def.makes];
    const full = Math.floor(n + (places - at) * (fullMakes(s, room.type, room.rank) / jobsOf(room)));
    out.push(fact(icon, now, '', at < places ? `With all ${places} at work it would be about ${full}.` : null));
  }
  if (isNear(room.type) && !shut && !dark) {
    out.push(who.length ? fact('population', `${people(who.length)} ${who.length === 1 ? 'lives' : 'live'} near it.`, 'good', `The Homes on ${levels(near.map((h) => h.floor))} are ${niceOf(room.type, room.rank, room.grand) >= 15 ? 'much nicer' : 'nicer'} for it.`)
      : fact('population', near.length ? 'The Homes near it are empty.' : 'Nobody lives near it.', '', near.length ? null : `It reaches ${reachOf(room)} levels up and down.`));
    const kids = who.filter(isChild).length;
    if (room.type === 'market' && n) out.push(fact('scrap', `They bring in ${Math.floor(n)} scrap a day.`));
    if (room.type === 'schoolhouse' && kids) out.push(fact('star', `${many(kids, 'child learns', 'children learn')} here.`, '', 'They grow up with one more star.'));
    if (room.type === 'music_hall' && who.length) out.push(fact('heart', 'More couples meet here.'));
  }
  if (def.noisy) {
    const loud = r.homes.filter((h) => h.floor !== room.floor && Math.abs(h.floor - room.floor) <= BAL.reach.noise), hear = loud.reduce((k, h) => k + r.living.get(h.id).length, 0);
    out.push(hear ? fact('sound', `${people(hear)} ${hear === 1 ? 'hears' : 'hear'} it at home.`, 'bad', `On ${levels(loud.map((h) => h.floor))}.`) : loud.length ? fact('sound', 'It is loud in the Homes next to it.', '', `Nobody lives on ${levels(loud.map((h) => h.floor))} now.`) : fact('mute', 'Nobody hears it at home.'));
  }
  if (room.type === 'clinic' && !shut) { const hurt = hurtPeople(s); out.push(hurt.length ? fact('wound', `${people(hurt.length)} ${hurt.length === 1 ? 'is' : 'are'} hurt.`, '', `All of them are up in ${many(Math.max(...hurt.map((p) => Math.ceil(p.hurt))), 'day')}, sooner than without a Clinic.`) : fact('heart', 'Nobody is hurt.', 'good')); }
  if (room.type === 'radio_room' && !shut) out.push(fact('radio', `It reaches ${many(Math.max(BAL.work.radio[room.rank - 1], reached(s).length), 'other silo')}.`), act('Listen in', { id: 'world', kind: 'plain', onclick: () => openPanel('world') }));
  if (room.type === 'barracks') out.push(...squadHere(s, room));
  if (room.type === 'armory' && !shut) out.push(...armory(s));
  if (room.type === 'sheriff' && !shut) out.push(...sheriff(s, room));
  if (room.type === 'laboratory' && !shut) out.push(...laboratory(s));
  if (room.type === 'station' && !shut) out.push(...station(s));
  return el('div.level-facts', out);
}
const jobsOf = (room) => Math.max(1, placesIn(room));

function squadHere(s, room) {
  const q = squads(s).find((x) => x.room === room);
  if (!q || !q.who.length) return [fact('squad', 'There is no squad yet.', '', 'Whoever works here is in it.')];
  return [fact('squad', `${upper(squadName(q))}.`, '', `${whereIs(s, q)}.${squads(s).reduce((n, x) => n + x.who.length, 0) > BAL.fight.most ? ` There is room for ${BAL.fight.most} at the door. The others rest.` : ''}`),
    tiles(s, q), act('All squads', { id: 'squads', kind: 'plain', onclick: () => openPanel('squads') })];
}

/** What it can make, one set at a time, each as it looks on somebody. A set is for one squad, so there is none to make of what every squad has. */
function armory(s) {
  const with_ = (set) => squads(s).filter((q) => q.gun === set || q.wear === set), begin = (set) => choose(make(ui.state, set), { title: 'The Armory has begun.', line: `${nameNow(ui.state, set)} for one squad. Ready in the morning.` });
  const spare = (set) => free(s, set) > 0, whose = s.making?.for && squads(s).find((q) => q.id === s.making.for);
  return [
    s.making ? fact(GEAR[asWorn(s, s.making.set)].pic, `They are making ${nameNow(s, s.making.set).toLowerCase()}${whose ? ` for ${squadName(whose)}` : ''}.`, 'good', `${whose ? 'Theirs' : 'Ready'} in the morning.`) : null,
    ...(waitingSets(s)), // what lies there unused
    el('div.gear-cards', kinds(s).map((set) => {
      const a = make(s, set), who = with_(set), on = s.making?.set === set, all = squads(s).filter((q) => q.who.length).length;
      const word = !who.length ? 'You have none' : who.length > 1 ? who.length === all ? 'Every squad has them' : `${who.length} squads have them` : `${upper(squadName(who[0]))} have them`;
      return el(`div.gear-card${on ? '.on' : ''}`,
        el('button.gear-pick', { type: 'button', dataset: { act: spare(set) ? `hand-${set}` : `look-${set}` }, onclick: () => { if (spare(set)) openGets(set); else if (who[0]) openGear(who[0].id, GEAR[set].slot); } }, framed(`gear ${asWorn(s, set)}`, 'troop', () => treasurePicture(asWorn(s, set), { w: 158, h: 84 })), el('b', nameNow(s, set)), el('span', GEAR[asWorn(s, set)].line), el('i', spare(set) ? 'Who gets them?' : word)),
        s.making || (all && who.length === all) ? null : el(`button.gear-make${a.ok ? '' : '.off'}`, { type: 'button', dataset: { act: `make-${set}` }, 'aria-disabled': a.ok ? undefined : 'true', onclick: () => begin(set) }, a.ok || a.short ? ['Make a set', price(a.cost)] : a.why));
    })),
  ];
}

/** Raiders only ever get to the first levels, so how high up it stands is the whole of it. */
function sheriff(s, room) {
  const { behind, front, had } = wouldGuard(s, room.floor);
  if (had && had < room.floor) return [fact('shield', `Raiders stop at the Sheriff on level ${had} already.`, '', 'This one keeps thieves away.')];
  if (!behind.length && front.length) return [fact('shield', 'Raiders do not get this far.', '', 'Higher up it would stop them. This one keeps thieves away.')];
  return [fact('shield', 'Raiders wreck the first levels they get to. The Sheriff stops them here.', 'good', 'And nobody hides near it.')];
}

/** Friends who could be picked for something, under their banners. The row does it at once. */
const friends = (s, fits, text, line, pick) => known(s).filter((x) => (x.stance === 'friend' || x.taken) && fits(x)).slice(0, 3).map((x) => theirs(x.id, text(x), line(x), () => pick(x)));
const noFriend = (text) => [el('p.note', text), act('World', { id: 'world', kind: 'plain', onclick: () => openPanel('world') })];

function laboratory(s) {
  const at = s.study, what = at && getTreasure(has(s, at.silo)), could = (x) => has(s, x.id) && !x.taken;
  if (at) return [fact('research', `They are working out ${what ? low(what.name) : `what ${theSilo(at.silo)} has`}.`, 'good', `Ready ${inDays(at.ready - s.clock.day)}, and nobody has to go for it.`), theirs(at.silo, getSilo(at.silo).name, 'They are showing us how it is done.')];
  const list = friends(s, could, (x) => getTreasure(has(s, x.id)).name, (x) => `${upper(theSilo(x.id))} shows us how. It takes ${many(study(s, x.id).days, 'day')}.`, (x) => choose(study(ui.state, x.id), { title: 'The Laboratory is on it.', line: `Ready in ${many(study(ui.state, x.id).days, 'day')}.` }));
  if (known(s).length && !known(s).some((x) => has(s, x.id))) return [fact('research', 'There is nothing left to find out.', 'good', 'You have all that they had.')];
  return [fact('research', 'They have nothing to work on.', '', list.length ? 'A friend would show them how something is done:' : null), ...(list.length ? list : noFriend('Make friends with a silo that has something you want, and they find out here how to make it. Nobody has to fight for it.'))];
}

function station(s) {
  if (!peopleBy(s)) return [fact('station', 'Squads take the train.', 'good', 'They are home the same evening. The silo is full, so nobody else comes with it.')];
  const at = s.line, list = friends(s, (x) => x.id !== at?.silo && couldLeave(s, x.id), (x) => `Send the train to ${theSilo(x.id)}`, (x) => `${people(livesIn(s, x.id))}. ${mood(s, x.id)}.`, (x) => choose(lineTo(ui.state, x.id), { title: `The train goes to ${theSilo(x.id)} now.` }));
  if (at) return [fact('station', `The train goes to ${theSilo(at.silo)}.`, 'good', couldLeave(s, at.silo) ? `It comes ${inDays(at.next - s.clock.day)}, with people who want to live here.` : 'Whoever wanted to leave has left.'), theirs(at.silo, getSilo(at.silo).name, 'Where the line goes now.'), list.length ? label('It could go somewhere else') : null, ...list];
  return [fact('station', 'The train goes nowhere yet.', '', list.length ? 'Pick a friend, and people will come with it:' : null), ...(list.length ? list : noFriend('Make friends with a silo, and the train brings people from there. Squads take it too, and are home the same evening.'))];
}
const inDays = (n) => (n <= 0 ? 'today' : n === 1 ? 'tomorrow morning' : `in ${many(n, 'day')}`);

// ------------------------------------------------------------- who works in it ---

function crew(s, sheet, room, opts) {
  const places = placesIn(room), who = room.staff.map((id) => s.people[id]).filter(Boolean), gaps = places - who.length;
  if (!places) return null;
  const shown = opts.all || who.length <= FEW + 1 ? who : who.slice(0, FEW), rest = who.length - shown.length;
  const free = emptyPlace(room.id);
  free.append(el('b', gaps === 1 ? '1 free' : `${gaps} free`)); free.dataset.act = 'put';
  return el('section.level-crew', el('h3.label', who.length ? `${who.length} of ${places} work here` : 'Nobody works here'),
    el('div.workers', shown.map((p) => { const w = worker(p, s, room.type); w.dataset.person = String(p.id); return w; }), rest ? el('button.worker.rest', { type: 'button', dataset: { act: 'all' }, onclick: () => { opts.all = true; sheet.refresh(); } }, el('span.gap', `+${rest}`), el('b', 'Show all')) : null, gaps > 0 ? free : null));
}

/** The page of the Gate, with one of the rings beside the door picked. */
export const openSpot = (n) => openDoor(n);
