/**
 * hands.js: what a finger does to the silo itself. Tap a room and its sheet
 * opens; tap a person and theirs does; hold somebody and you can carry them to
 * another room, seeing what they would do in each.
 */
import { getRoom } from '../data/rooms.js';
import { place, unplace, nextLevel } from '../sim/build.js';
import { ui, choose } from './ctx.js';
import { openRoom, watch } from './roomSheet.js';
import { openLevel } from './levelSheet.js';
import { openPerson } from './people.js';
import { openSheet, sheetOpen, act, closeSheets, el, faceOf } from './kit.js';
import { advice } from '../sim/advice.js';
import { graveAt, personAt } from '../render/citizens.js';
import * as signs from '../render/signs.js';
import { tooSoon } from './twice.js';
import * as audio from '../audio/audio.js';

/**
 * The browser's own click follows a tap on the picture by a moment, and would
 * land on whatever the tap has just opened.
 */
function swallowClick() {
  const stop = (e) => { e.stopPropagation(); e.preventDefault(); };
  document.addEventListener('click', stop, { capture: true, once: true });
  setTimeout(() => document.removeEventListener('click', stop, { capture: true }), 350);
}

export function mountHands() {
  const { renderer } = ui;
  const busy = () => sheetOpen() || ui.state.meta.gameOver || tooSoon();

  renderer.onSign = (sign) => {
    if (busy()) return true;
    const go = { light: () => openRoom(sign.roomId), mend: () => openRoom(sign.roomId), door: () => openLevel(sign.floor), wake: () => openLevel(sign.floor), clear: () => openLevel(sign.floor) }[sign.kind];
    if (!go) return false;
    swallowClick(); audio.play('tap'); go();
    return true;
  };

  renderer.onTap = (hit) => {
    if (busy()) return;
    const s = ui.state, grave = graveAt(s, hit.worldX, hit.worldY, renderer);
    if (grave) { swallowClick(); openGrave(grave); return; }
    // A bay belongs to its room. Everywhere else belongs to whoever is standing there.
    const who = !hit.roomId || hit.onStair ? personAt(s, hit.worldX, hit.worldY, renderer) : null;
    if (who) { swallowClick(); openPerson(who.id); return; }
    const floor = s.silo.floors[hit.floor - 1];
    if (!floor) return;
    // With people asleep on it and the card pointing there, the whole level means them.
    if (floor.asleep && (signs.podsAt?.(s, hit.worldX, hit.worldY) || advice(s)?.targets.some((t) => t.floor === floor.n))) { swallowClick(); openLevel(floor.n); return; }
    if (floor.lodgers || !floor.open) { if (floor.open || floor.n >= nextLevel(s)) { swallowClick(); openLevel(floor.n); } return; }
    if (hit.roomId) { swallowClick(); openRoom(hit.roomId); }
  };

  renderer.onLift = () => audio.play('tap');
  renderer.onDrop = (id, hit, moved) => {
    const s = ui.state, p = s.people[id], room = hit?.roomId ? s.silo.rooms[hit.roomId] : null;
    if (!p) return;
    if (!moved) { if (tooSoon()) return; swallowClick(); openPerson(id); return; }
    if (!room || room.id === p.room) return;
    if (!getRoom(room.type).crew) { if (p.room != null) choose(unplace(s, id), { title: `${p.firstName} is free.` }); return; }
    const a = place(s, id, room.id);
    if (!a.ok) { audio.play('cancel'); openRoom(room.id); return; }
    choose(a, { title: `${p.firstName} went to the ${getRoom(room.type).name}.`, first: watch(room.type) });
  };
}

/** Somebody who died here. Tapping the mark is how it is taken in, and it goes. */
function openGrave(g) {
  openSheet('grave', () => [
    el('div.who', faceOf({ ...g, dead: true }, ui.state), el('div', el('h2', g.name), el('p', `${g.age} years old.`), el('p', `${g.cause}, on day ${g.day}.`))),
    act('Rest now', { kind: 'plain', onclick: () => { ui.store.dispatch({ type: 'GRAVE_SEEN', id: g.id }); closeSheets(); } }),
  ], { label: g.name });
}
