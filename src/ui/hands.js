/**
 * hands.js: what a finger does to the silo itself. Tap a floor and its page
 * opens; tap somebody and they say what they are up to; hold somebody and you
 * can carry them to another floor, where they work from then on.
 */
import { BAL } from '../config/balance.js';
import { getRoom, theRoom } from '../data/rooms.js';
import { place } from '../sim/spots.js';
import { ui, choose, say } from './ctx.js';
import { raidToday } from '../sim/raids.js';
import { openLevel, pressSign } from './level.js';
import { openGate } from './gate.js';
import { openPerson } from './people.js';
import { sayHello, sayBye, talkingTo, mountHello } from './hello.js';
import { openSheet, sheetOpen, topSheet, act, closeSheets, el, faceOf } from './kit.js';
import { graveAt, personAt } from '../render/citizens.js';
import { dogAt } from '../render/pets.js';
import * as signs from '../render/signs.js';
import { swallowClick } from '../render/fingers.js';
import { tooSoon } from './twice.js';
import * as audio from '../audio/audio.js';

/** The click of a tap on the picture would land on whatever the tap has just opened. A tap that waited to see whether it was the first of two: its click has gone by. */
const quietTap = () => { if (performance.now() - ui.renderer.upAt <= 100) swallowClick(); };

const ABOVE = -90; // how far over the ground a finger still means whoever stands there, in world units
/** A finger on somebody and not only near them: still theirs when it is a margin off to either side. */
const M = BAL.render.citizenTapMargin;
const rightOn = (s, who, hit) => [-M, M].every((d) => personAt(s, hit.worldX + d, hit.worldY, ui.renderer)?.id === who.id);

export function mountHands() {
  const { renderer } = ui;
  const busy = () => sheetOpen() || ui.state.meta.gameOver || tooSoon();
  mountHello();

  /** A sheet that is about choosing a floor takes the tap itself: {through} in ui/kit.js. */
  const through = () => topSheet()?.through;

  renderer.onSign = (sign) => {
    if (through()) return false; // the floor it hangs on
    if (busy()) return true;
    if (!sign.floor) return false;
    quietTap(); audio.play('tap'); sayBye();
    pressSign(sign);
    return true;
  };
  /** Outside, over floor 1: raiders at the door, or people who wait there. */
  renderer.onAbove = ({ y }) => {
    const s = ui.state;
    if (through() || busy() || y < ABOVE || !(raidToday(s) || s.group || s.door)) return;
    quietTap(); sayBye();
    if (raidToday(s)) openLevel(1); else openGate();
  };

  renderer.onTap = (hit) => {
    if (through()) { quietTap(); if (!tooSoon()) through()(hit.floor); return; }
    if (busy()) return;
    const s = ui.state, there = personAt(s, hit.worldX, hit.worldY, renderer), grave = graveAt(s, hit.worldX, hit.worldY, renderer);
    quietTap();
    // Whoever waits at the Gate comes before the Gate itself.
    if ((s.door || s.group) && (hit.door || there?.door)) { sayBye(); openGate(); return; }
    if (grave) { sayBye(); openGrave(grave); return; }
    // From close by, a tap right on somebody is for them. From further back they are small,
    // and it is for the floor, unless they are on the stair.
    if (there && !there.door && (hit.onStair || !hit.roomId || (signs.isClose(renderer) && rightOn(s, there, hit)))) { audio.play('tap'); if (talkingTo() === there.id) { sayBye(); openPerson(there.id); } else sayHello(there.id); return; }
    if (talkingTo() != null) { sayBye(); return; }
    const dog = signs.isClose(renderer) ? dogAt(s, hit.worldX, hit.worldY, renderer) : null;
    if (dog) { audio.play('tap'); say({ title: `${dog.name}.`, line: dog.line }); return; }
    if (s.silo.floors[hit.floor - 1]) openLevel(hit.floor);
  };

  renderer.onLift = () => { if (through()) { renderer.carry = null; return; } sayBye(); audio.play('tap'); };
  renderer.onDrop = (id, hit, moved) => {
    const p = ui.state.people[id];
    if (!p) return;
    if (moved) { if (hit) dropped(p, hit); } else if (!tooSoon()) { quietTap(); sayHello(id); }
  };
}

/** Somebody has been carried to a floor. Either they work there now, or it says why not. */
function dropped(p, { floor, roomId }) {
  const s = ui.state, room = s.silo.rooms[roomId], no = (line) => { audio.play('cancel'); say({ title: `${p.firstName} went back.`, line }); };
  if (room && room.id === p.room) return;
  if (!room) { no(s.silo.floors[floor - 1]?.open ? `There is nothing on floor ${floor} yet.` : `Floor ${floor} is not open yet.`); return; }
  const def = getRoom(room.type), name = theRoom(room);
  if (room.type === 'residences') { no('People choose their own homes.'); return; }
  if (!def.jobs) { no(`Nobody works at ${name}.`); return; }
  const a = place(s, p.id, room.id), gone = a.instead?.firstName;
  if (!a.ok) { no(a.why); return; }
  choose(a, { title: gone ? `${p.firstName} took ${gone}’s place at ${name}.` : `${p.firstName} works at ${name} now.`, line: 'They stay there until you let them choose again.' });
}

/** Somebody who died here. Tapping the mark is how it is taken in, and it goes. The lamp for somebody old burns for the day. */
function openGrave(g) {
  openSheet('grave', () => [
    el('div.who', faceOf({ ...g, dead: true }, ui.state), el('div', el('h2', g.name), el('p', g.old ? 'They died in the night, of old age.' : `${g.cause}, on day ${g.day}.`), g.old ? el('p', 'A lamp burns at their door today.') : null)),
    g.old ? null : act('Rest now', { kind: 'plain', onclick: () => { ui.store.dispatch({ type: 'GRAVE_SEEN', id: g.id }); closeSheets(); } }),
  ], { label: g.name });
}
