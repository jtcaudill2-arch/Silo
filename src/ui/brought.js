/**
 * brought.js: what a squad came home with, once, in a big picture: the thing
 * itself, what the mayor over there had to say, and who walked home behind
 * them. And the day a whole silo is yours: their hall with your squads in it.
 * It waits at the edge of the screen until somebody taps it, and never opens by
 * itself. `state.flags.brought` keeps it over a closed app; with `taken` it is a
 * silo, which core/game.js writes down the moment it is won, and `then` is what
 * else is waiting.
 */
import { BAL } from '../config/balance.js';
import { getSilo, theSilo } from '../data/silos.js';
import { getTreasure } from '../data/treasures.js';
import { aRoom } from '../data/rooms.js';
import { sendsUs } from '../sim/rivals.js';
import { mood, livesIn } from '../sim/guests.js';
import { apart, named } from '../sim/people.js';
import { gearOf } from '../sim/gear.js';
import { el, openSheet, closeSheets, act, emblem, faceOf } from './kit.js';
import { ui } from './ctx.js';
import { openPanel } from './nav.js';
import { people } from './words.js';
import { openGate } from './gate.js';
import { openDoor } from './defences.js';
import { homeWhen, openGets, upper } from './squads.js';
import { homeAt, whichSquads } from '../sim/outside.js';
import { aCoil } from '../sim/fights.js';
import { troop } from './gearPage.js';
import { bannerOf, openSilo, placePicture, treasureCard } from './otherSilo.js';

const IN_IT = 7; // so many of ours stand in the hall of a silo we took
const KEEP = 2; // days it waits to be looked at: after that it is only in Today. A silo that is yours waits as long as it takes

/** What waits to be looked at, or null: {treasure, silo, who, scrap, coils, guests, day, studied}. */
export function brought(s) {
  const b = s.flags.brought;
  return b && s.clock.day - b.day <= KEEP && getTreasure(b.treasure) && getSilo(b.silo) ? b : null;
}
const taken = (s) => { const b = s.flags.brought; return b?.taken && getSilo(b.silo) ? b : null; };
/** The same as somebody at the edge of the screen who wants a word (shell.js): {id, pic or node, name, says, mark, go}, or null. */
export function homeCall(s) {
  const t = taken(s), b = t || brought(s), says = t ? `${getSilo(t.silo).name} is yours.` : b?.studied ? 'The Laboratory has done it.' : 'Look what came home.';
  return b && { id: `home ${t ? `silo ${t.silo}` : b.treasure}`, ...(t ? { node: bannerOf(t.silo, 34, 44) } : { pic: getTreasure(b.treasure).pic }), name: says, says, mark: '!', go: openBrought };
}
/** News of kind 'home' has come: is it worth a picture? */
export function keepBrought(item) {
  const { treasure, silo, who = [], scrap = 0, coils = 0, guests = 0, studied = false } = item;
  if (!treasure || !silo) return;
  const it = { treasure, silo, who, scrap, coils, guests, day: ui.state.clock.day, studied }, first = taken(ui.state);
  ui.store.dispatch({ type: 'FLAG', flags: { brought: first ? { ...first, then: it } : it } });
}

/** What can be done with it at once. */
function next(s, t) {
  const go = (fn) => () => { closeSheets(true); fn(); };
  switch (t.kind) {
    case 'set': return ['Who gets them?', go(() => openGets(t.id))];
    case 'place': return [`Build ${aRoom(t.id)}`, go(() => openPanel('build', { type: t.id, first: t.id }))];
    case 'door': return [`See the ${t.name.replace(/^An? /, '')}`, go(() => openDoor('door'))]; // where it is put in
    case 'better': return ['Look at the squads', go(() => openPanel('squads'))];
    case 'page': return s.pages >= 3 ? [null] : ['Where are the others?', go(() => openPanel('world'))];
  }
  return ['Say hello', go(() => ui.renderer.focusFloor(1))];
}

/** With the third they stand at the Gate that night, and the morning after is an ending: data/briefing.js. It is no news once that has been. */
const ofThree = (s) => (s.pages < BAL.silos.toWin.pages ? `You have ${s.pages} of the three.` : `You have all three now.${s.meta.endings.includes('record') || s.meta.ending ? '' : ' They are read out at the Gate tonight.'}`);

/** So high is the picture on this phone. */
const high = () => { const h = globalThis.innerHeight; return h > 800 ? 340 : h > 700 ? 300 : 190; };
const threeOf = (who, s) => el('span.crew-faces.small', who.slice(0, 3).map((p) => faceOf(p, s)));
const line = (tag, pic, text, more, onclick = null) => el(`${onclick ? 'button' : 'div'}.w-came`, onclick ? { type: 'button', dataset: { act: tag }, onclick } : {}, pic, el('span', el('b', text), more));
/** Once it has been looked at it is gone, and whatever came after it is next. */
const seen = () => { const b = ui.state.flags.brought; ui.store.dispatch({ type: 'FLAG', flags: { brought: b?.then || null } }); };

/** What it cost: who did not come back, and who was hurt. */
function paid(s, { hurt = [], dead = [] }) {
  const gone = s.graves.filter((g) => dead.includes(g.id)), them = hurt.map((id) => s.people[id]).filter(Boolean), say = (names, what) => names.length && `${named(names, BAL.fight.named)} ${names.length === 1 ? 'was' : 'were'} ${what}.`;
  const said = [say(gone.map((g) => g.name), 'killed'), say(apart(them), 'hurt')].filter(Boolean);
  return said.length ? line('paid', threeOf([...gone, ...them], s), ...said) : null;
}

/** A whole silo is yours, and nothing in this game is bigger: their hall, with everybody who did it standing in it. */
function openTaken() {
  return openSheet('brought', () => {
    const s = ui.state, b = taken(s);
    if (!b) return [];
    const x = getSilo(b.silo), tall = high(), trip = s.trips.find((t) => t.silo === x.id && t.won), who = b.who.map((id) => s.people[id]).filter(Boolean), n = Object.values(s.silos).filter((y) => y.taken).length;
    const sends = sendsUs(s, x.id), lead = b.squads.find((id) => s.squads[id]);
    return [
      el('header.w-won.w-ours', { style: { height: `${tall}px` } }, placePicture(x.id, mood(s, x.id), { h: tall }), bannerOf(x.id, Math.round(tall * 0.28), Math.round(tall * 0.38)), troop(s, who.map((p) => p.id).slice(0, IN_IT), { gun: s.squads[lead]?.gun, wear: lead ? gearOf(s, lead).shown : null, w: 390, h: Math.round(tall * 0.47) }),
        el('div', el('h2', `${x.name} is yours.`), el('p', `${people(livesIn(s, x.id))}. ${n === 1 ? 'The first silo you have taken.' : `${n} silos are yours now.`}`))),
      el('p.w-says', el('span', `“${x.ours}”`, el('small', upper(x.mayor)))),
      line('scrap', emblem('scrap', 34), `${sends} scrap every day`, 'From tomorrow morning.'),
      trip?.coils ? line('coils', emblem('coil', 34), upper(aCoil(trip.coils)), 'Nothing big runs without a coil.') : null,
      who.length ? line('who', threeOf(who, s), `${upper(whichSquads(s, b.squads))} did it.`, trip ? `Home ${homeWhen(s, homeAt(s, trip))}.` : 'They are home again.') : null,
      paid(s, b),
      el('div.sheet-foot', act(`See ${theSilo(x.id)}`, { id: 'next', onclick: () => { closeSheets(true); openSilo(x.id); } }), act('All right', { id: 'ok', kind: 'plain', onclick: () => closeSheets(true) })),
    ];
  }, { full: true, label: 'A silo is yours', onClose: seen });
}

export function openBrought() {
  if (taken(ui.state)) return openTaken();
  const b = brought(ui.state);
  if (!b) return null;
  return openSheet('brought', () => {
    const s = ui.state, t = getTreasure(b.treasure), x = getSilo(b.silo), who = b.who.map((id) => s.people[id]).filter(Boolean), [text, onclick] = next(s, t), here = s.group?.silo === b.silo && s.group.from === 'raid', soon = s.guests.some((g) => g.silo === b.silo && g.from === 'raid'), tall = high();
    return [
      // On a short phone the words stand under the picture and not in it: they would lie across somebody.
      el('header.w-won', { style: { height: `${tall}px` } }, treasureCard(t.id, 390, tall < 200 ? tall - 48 : tall), el('div', el('h2', t.name), el('p', t.kind === 'page' ? ofThree(s) : t.won.replace(`${t.name}. `, '')))),
      el('p.w-says', bannerOf(b.silo, 38, 52), b.studied ? el('span', 'The Laboratory has worked it out.', el('small', x.name)) : el('span', `“${x.after}”`, el('small', x.name))),
      b.guests ? line('guests', threeOf(here ? s.group.people : who, s), `${people(b.guests)} came with them`, here ? 'They are at the Gate.' : soon ? 'They want to live here.' : null, here ? () => { closeSheets(true); openGate(); } : null) : null,
      b.coils ? line('coils', emblem('coil', 34), upper(`${aCoil(b.coils)}${b.scrap ? ` and ${b.scrap} scrap` : ''}`), 'Nothing big runs without a coil.') : b.scrap ? line('scrap', emblem('scrap', 34), `${b.scrap} scrap`, null) : null,
      el('div.sheet-foot', text ? act(text, { id: 'next', onclick }) : null, act('All right', { id: 'ok', kind: text ? 'plain' : 'main', onclick: () => closeSheets(true) })),
    ];
  }, { full: true, label: 'What they brought', onClose: seen });
}
