/**
 * level.js: the page of one floor. A window on it, one sentence about what it
 * does now and what the next level brings, the one button for that, and who is
 * there. Everything else waits behind "More".
 *
 * Floor 1 is the Gate, and has a page of its own in defences.js. Homes are in
 * levelHomes.js, a floor with nothing on it in levelShut.js, and making a place
 * better, swapping it and naming it in levelActs.js.
 */
import { BAL } from '../config/balance.js';
import { getRoom, titleOf, theRoom, atLevel } from '../data/rooms.js';
import { roomOn, reckon, isBusy, isFull, placesIn, crewOf, toOpen, lacksEducated, worksAs } from '../sim/reckon.js';
import { mend, mendCost, undo, wouldReach } from '../sim/build.js';
import { does, steps } from '../sim/places.js';
import { homesAt } from '../sim/homes.js';
import { night, nextCoil } from '../sim/workshop.js';
import { GEAR, getTreasure } from '../data/treasures.js';
import { getSilo, theSilo } from '../data/silos.js';
import { squads, low } from '../sim/fights.js';
import { kinds, make, free } from '../sim/gear.js';
import { known } from '../sim/rivals.js';
import { has, study } from '../sim/treasure.js';
import { couldLeave, lineTo, livesIn, mood, peopleBy } from '../sim/guests.js';
import { openSheet, act, bar, el, emblem, framed, label, note, price, way, more } from './kit.js';
import { treasurePicture } from './pictures.js';
import { ui, choose } from './ctx.js';
import { openPanel } from './nav.js';
import { openBuild, freeFloors } from './build.js';
import { worker, emptyPlace, squadName, whereIs, upper, theirs } from './squads.js';
import { openPicker } from './people.js';
import { openGear, openGets, asWorn, nameNow, waitingSets } from './gearPage.js';
import { many, people } from './words.js';
import { soonText } from './today.js';
import { windowOn, plate, above } from './strip.js';
import { homesPage } from './levelHomes.js';
import { shutPage, upstairs, openBuildHere } from './levelShut.js';
import { better, smallActs, openRename, raiseNow, toSchool } from './levelActs.js';
import { openDoor } from './defences.js';

const FEW = 8; // faces, before "All 12"

export function openLevel(n) {
  const s = ui.state;
  if (n === 1) return openDoor();
  if (!s.silo.floors[n - 1]) return null;
  if (freeFloors(s).includes(n) && !s.silo.floors[n - 1].thief) return openBuild({ floor: n });
  const opts = { all: false, more: false };
  const sheet = openSheet('level', (sheet) => {
    const now = ui.state, room = roomOn(now, n);
    return room ? page(now, sheet, room, opts) : shutPage(now, sheet, n);
  }, { label: `Floor ${n}` });
  above(n);
  return sheet;
}

/** One of the signs on the silo is pressed: what it says is done at once, or else its page opens. */
export function pressSign({ kind, floor, spot }) {
  if (kind === 'spot') return openSpot(spot);
  if (kind === 'raise' && raiseNow(floor)) return null;
  if (kind === 'mend' && mendIt(floor)) return null;
  return openLevel(floor);
}

function page(s, sheet, room, opts) {
  const busy = isBusy(s, room), dark = reckon(s).dark.has(room.id), off = busy || room.wrecked, lame = lacking(s, room); // what it cannot do yet comes before anything better
  return [
    el('div.level-window', windowOn(s, room, { dark: dark || off }), plate(room.floor)),
    title(room),
    s.silo.floors[room.floor - 1].thief && !off ? upstairs(s, room.floor) : null,
    busy ? working(s, room) : room.wrecked ? broken(s, room) : dark ? noPower(room) : lame,
    ...(off ? [] : room.type === 'residences' ? homesPage(s, sheet, room, opts) : dark ? [crew(s, sheet, room, opts)] : [room.type === 'station' && !peopleBy(s) ? null : says(s, room, !lame), lame ? null : better(s, room), ...inside(s, room), crew(s, sheet, room, opts)]),
    busy ? null : more(sheet, opts, () => [ladder(s, room), smallActs(room)]),
  ];
}

/** Its name, and a pencil beside it: it can be called anything. */
function title(room) {
  return el('header.level-title', el('button.level-name', { type: 'button', dataset: { act: 'rename' }, 'aria-label': `${titleOf(room)}. Give it another name`, onclick: () => openRename(room.floor) }, el('h2', titleOf(room)), emblem('pencil', 22)), room.name ? el('p', atLevel(room.type, room.rank)) : null);
}

/** What it does now, and what it would do one level `up`. And whom it keeps awake. */
function says(s, room, up) {
  const { now, next } = does(s, room), coil = room.type === 'workshop' && nextCoil(s), { hear, noisy } = wouldReach(s, room.floor, room.type, { rank: room.rank }), costs = noisy.some((n) => { const { lamps } = homesAt(s, n); return lamps.length && lamps.length < BAL.silo.ranks; }); // with nothing nice near them they are as small as Homes can be anyway
  return el('div.does', el('b', now), coil ? bar(coil.share, 'copper') : null, up && next ? el('span', next) : null, hear ? el('p', emblem('sound', 22), `${people(hear)} next door ${hear === 1 ? 'hears' : 'hear'} it.${costs ? ' It costs their Homes a level.' : ''}`) : costs ? el('p', emblem('sound', 22), 'The Homes next door are a level smaller for the noise.') : null);
}

/** The same number at each of its five levels, and which one it is at. */
function ladder(s, room) {
  const { of, list } = steps(s, room);
  return el('section.ladder', label(of), el('div', list.map((x, i) => el(`span${i + 1 === room.rank ? '.on' : ''}`, el('small', i + 1 === BAL.silo.ranks ? 'Grand' : `Level ${i + 1}`), el('b', String(x))))));
}

// ------------------------------------------------------ what is going on in it ---

function working(s, room) {
  const total = BAL.silo.buildParts, left = room.busyUntil - s.clock.cycle, a = room.fresh && undo(s, room.floor);
  return el('div.going', el('p', el('b', `${getRoom(room.type).many ? 'They are' : 'It is'} being built.`), ` Ready ${soonText(s.clock, left)}.`), bar(1 - (left - s.clock.tickOfCycle / BAL.time.TICKS_PER_CYCLE) / total),
    a?.ok ? act('Change your mind', { id: 'undo', kind: 'plain', sub: a.back ? 'All of the scrap comes back.' : null, onclick: () => { if (choose(undo(ui.state, room.floor), { quiet: true, sound: 'cancel' }) && !roomOn(ui.state, room.floor)) openBuildHere(room.floor); } }) : null); // with nothing there before it, something else is chosen
}
const mendIt = (n) => choose(mend(ui.state, n), { title: `${upper(theRoom(roomOn(ui.state, n)))} is as good as new.`, line: 'They can use it again.', sound: 'restore' });
function broken(s, room) {
  const a = mend(s, room.floor);
  return el('div.going.bad', el('p', el('b', 'Raiders wrecked it.'), ' Nobody can use it like this.'), act('Mend it', { id: 'mend', cost: mendCost(room), off: a.ok ? '' : a.why, onclick: () => mendIt(room.floor) }));
}
const noPower = (room) => el('div.going.bad', el('p', el('b', 'It is dark.'), ` There is not enough power for ${room.type === 'residences' ? 'these Homes' : 'this floor'}.`), act('More power', { id: 'power', onclick: () => openBuild({ helps: ['generator_hall'], need: 'power' }) }));

/** Too few people at work in it for it to open, or too few who went to School for it to do all it could. With nobody in it at all that comes first. */
function lacking(s, room) {
  const at = crewOf(s, room).length, need = toOpen(room.type), few = at && lacksEducated(s, room), as = worksAs(s, room), { have, need: taken } = reckon(s).educated, sure = have >= taken, busy = room.type === 'barracks' && (s.raids.coming || room.staff.some((id) => s.people[id]?.out)); // `sure`: there are enough of them, only not here yet
  if (getRoom(room.type).jobs === 'few' && !reckon(s).open.has(room.id)) return el('div.going.bad', el('p', el('b', 'It is shut.'), ` It opens when ${need} people work here. ${at ? `${at} ${at === 1 ? 'does' : 'do'} now` : 'Nobody does now'}.`), act('Choose who works here', { id: 'choose', onclick: () => openPicker(room.id) }));
  return few ? el('div.going', el('p', el('b', `It needs ${few} more educated ${few === 1 ? 'person' : 'people'}.`), ` ${!sure ? '' : busy ? 'They come as soon as the squad has time. ' : getRoom(room.type).each ? 'They come as soon as it makes more with them. ' : 'They come as soon as they can be spared. '}Until then it works like level ${as}.`), sure ? null : toSchool(s)) : null;
}

// ------------------------------------------------------- what only some places have ---

const fact = (icon, text, tone = '', line = null) => el(`div.level-fact${tone ? `.${tone}` : ''}`, emblem(icon, 28), el('p', el('b', text), line ? el('span', line) : null));

function inside(s, room) {
  const own = { barracks: squadHere, armory, laboratory, station, workshop: coils, radio_room: () => [way('world', 'Talk to another silo.', () => openPanel('world'))] }[room.type];
  return own && (reckon(s).open.has(room.id) || room.type === 'barracks') ? own(s, room) : [];
}

function squadHere(s, room) {
  const all = squads(s), q = all.find((x) => x.room === room), n = all.reduce((k, x) => k + x.who.length, 0);
  return q?.who.length ? [way('squad', `${upper(squadName(q))}. ${whereIs(s, q)}.`, () => openPanel('squads'), 'squads'), n >= BAL.fight.most ? note(`Only ${BAL.fight.most} can stand at the door, and you have ${n}. The others rest, or go out.`) : null] : [];
}

/** One more coil, for those who cannot wait. */
function coils(s) {
  const a = night(s);
  return [act('Work through the night', { id: 'night', kind: 'plain', cost: a.cost, sub: '1 more coil, at once.', off: a.ok ? '' : a.why, onclick: () => choose(night(ui.state), { title: 'One more coil.', line: 'They will sleep well tomorrow.' }) })];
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
  const empty = !who.length && getRoom(room.type).jobs === 'many' && !reckon(s).dark.has(room.id); // one that is shut for want of people has said so already
  const shown = opts.all || who.length <= FEW + 1 ? who : who.slice(0, FEW), rest = who.length - shown.length;
  const free = emptyPlace(room.id);
  free.append(el('b', gaps === 1 ? '1 free' : `${gaps} free`)); free.dataset.act = 'put';
  return el('section.level-crew', el('h3.label', who.length ? `${who.length} of ${places} work here` : 'Nobody works here'),
    el('div.workers', shown.map((p) => { const w = worker(p, s, room.type); w.dataset.person = String(p.id); return w; }), rest ? el('button.worker.rest', { type: 'button', dataset: { act: 'all' }, onclick: () => { opts.all = true; sheet.refresh(); } }, el('span.gap', `+${rest}`), el('b', 'Show all')) : null, gaps > 0 && !empty ? free : null),
    empty ? [el('p.level-why', reckon(s).idle ? 'People without work will come here by themselves.' : `Everybody has work already.${isFull(s) ? '' : ' New people would take these jobs.'}`), act('Choose who works here', { id: 'put', onclick: () => openPicker(room.id) })] : null);
}

/** The page of the Gate, with one of the rings beside the door picked. */
export const openSpot = (n) => openDoor(n);
