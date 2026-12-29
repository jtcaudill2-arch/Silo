/**
 * hands.js: what a finger does to the silo itself. Tap a level and its page
 * opens; tap somebody and they say what they are up to; hold somebody and you
 * can carry them to another level, where they work from then on.
 */
import { BAL } from '../config/balance.js';
import { getRoom, theRoom } from '../data/rooms.js';
import { place } from '../sim/spots.js';
import { ui, choose, say } from './ctx.js';
import { openLevel } from './level.js';
import { openGate } from './gate.js';
import { openPerson } from './people.js';
import { sayHello, sayBye, talkingTo, mountHello } from './hello.js';
import { openSheet, sheetOpen, topSheet, act, closeSheets, el, faceOf } from './kit.js';
import { graveAt, personAt } from '../render/citizens.js';
import * as signs from '../render/signs.js';
import { tooSoon } from './twice.js';
import * as audio from '../audio/audio.js';

/**
 * The browser's own click follows a tap on the picture by a moment, and would
 * land on whatever the tap has just opened.
 */
function swallowClick() {
  if (performance.now() - ui.renderer.upAt > 100) return; // a tap that waited to see whether it was the first of two: its click has gone by
  const stop = (e) => { e.stopPropagation(); e.preventDefault(); };
  document.addEventListener('click', stop, { capture: true, once: true });
  setTimeout(() => document.removeEventListener('click', stop, { capture: true }), 350);
}

/** A finger on somebody and not only near them: still theirs when it is a margin off to either side. */
const M = BAL.render.citizenTapMargin;
const rightOn = (s, who, hit) => [-M, M].every((d) => personAt(s, hit.worldX + d, hit.worldY, ui.renderer)?.id === who.id);

export function mountHands() {
  const { renderer } = ui;
  const busy = () => sheetOpen() || ui.state.meta.gameOver || tooSoon();
  mountHello();

  /** A sheet that is about choosing a level takes the tap itself: {through} in ui/kit.js. */
  const through = () => topSheet()?.through;

  renderer.onSign = (sign) => {
    if (through()) return false; // the level it hangs on
    if (busy()) return true;
    if (!sign.floor) return false;
    swallowClick(); audio.play('tap'); sayBye(); openLevel(sign.floor);
    return true;
  };

  renderer.onTap = (hit) => {
    if (through()) { swallowClick(); if (!tooSoon()) through()(hit.floor); return; }
    if (busy()) return;
    const s = ui.state, there = personAt(s, hit.worldX, hit.worldY, renderer), grave = graveAt(s, hit.worldX, hit.worldY, renderer);
    swallowClick();
    // Whoever waits at the Gate comes before the Gate itself.
    if ((s.door || s.group) && (hit.door || there?.door)) { sayBye(); openGate(); return; }
    if (grave) { sayBye(); openGrave(grave); return; }
    // From close by, a tap right on somebody is for them. From further back they are small,
    // and it is for the level, unless they are on the stair.
    if (there && !there.door && (hit.onStair || !hit.roomId || (signs.isClose(renderer) && rightOn(s, there, hit)))) { audio.play('tap'); if (talkingTo() === there.id) { sayBye(); openPerson(there.id); } else sayHello(there.id); return; }
    if (talkingTo() != null) { sayBye(); return; }
    if (s.silo.floors[hit.floor - 1]) openLevel(hit.floor);
  };

  renderer.onLift = () => { if (through()) { renderer.carry = null; return; } sayBye(); audio.play('tap'); };
  renderer.onDrop = (id, hit, moved) => {
    const p = ui.state.people[id];
    if (!p) return;
    if (moved) { if (hit) dropped(p, hit); } else if (!tooSoon()) { swallowClick(); sayHello(id); }
  };
}

/** Somebody has been carried to a level. Either they work there now, or it says why not. */
function dropped(p, { floor, roomId }) {
  const s = ui.state, room = s.silo.rooms[roomId], no = (line) => { audio.play('cancel'); say({ title: `${p.firstName} went back.`, line }); };
  if (room && room.id === p.room) return;
  if (!room) { no(s.silo.floors[floor - 1]?.open ? `There is nothing on level ${floor} yet.` : `Level ${floor} is not open yet.`); return; }
  const def = getRoom(room.type), name = theRoom(room);
  if (room.type === 'residences') { no('People choose their own homes.'); return; }
  if (!def.jobs) { no(`Nobody works at ${name}.`); return; }
  const a = place(s, p.id, room.id), gone = a.instead?.firstName;
  if (!a.ok) { no(a.why); return; }
  choose(a, { title: gone ? `${p.firstName} took ${gone}’s place at ${name}.` : `${p.firstName} works at ${name} now.`, line: 'They stay there until you let them choose again.' });
}

/** Somebody who died here. Tapping the mark is how it is taken in, and it goes. */
function openGrave(g) {
  openSheet('grave', () => [
    el('div.who', faceOf({ ...g, dead: true }, ui.state), el('div', el('h2', g.name), el('p', `${g.age} years old.`), el('p', `${g.cause}, on day ${g.day}.`))),
    act('Rest now', { kind: 'plain', onclick: () => { ui.store.dispatch({ type: 'GRAVE_SEEN', id: g.id }); closeSheets(); } }),
  ], { label: g.name });
}
