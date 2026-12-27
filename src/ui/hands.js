/**
 * hands.js — what the cross-section does when you put a finger on it.
 *
 * The renderer decides what is under the finger (render/signs.js draws the
 * signs and knows their boxes). This decides what it means, through the same
 * sim functions the panels use, so lighting a room from the picture and
 * lighting it from the order bar are one act.
 */

import { getRoom } from '../data/rooms.js';
import { SLOT_W, FLOOR_H, WORLD_W } from '../render/canvas.js';
import * as fx from '../render/fx.js';
import { collect } from '../sim/crates.js';
import { canRestore, restore } from '../sim/build.js';
import { inService, staffSlots } from '../sim/economy.js';
import { workFactor, fullName } from '../sim/population.js';
import { openLevelSheet, openWakeSheet } from './levelSheet.js';
import { openOccupied } from './occupiedView.js';
import { openCitizen } from './citizenCard.js';
import { swallowNextClick } from './cityParts.js';
import { toast } from './dom.js';
import * as audio from '../audio/audio.js';

/** Where a room's figures rise from. */
const above = (room) => [(room.slot + room.width / 2) * SLOT_W, (room.floor - 1) * FLOOR_H + 20];
const no = (text) => { if (text) toast(text, 'bad'); audio.play('cancel'); };

export function mountHands({ store, shell, renderer }) {
  const SIGNS = {
    crate: ({ roomId }) => {
      const room = store.state.silo.rooms[roomId];
      if (!room?.crate) return;
      const { key, amount } = room.crate;
      store.dispatchAll(collect(store.state, roomId));
      fx.float(...above(room), amount, key);
      audio.play('crate');
    },
    jump: ({ roomId }) => renderer.focusRoom(store.state.silo.rooms[roomId]),
    light: ({ roomId }) => {
      const check = canRestore(store.state, roomId);
      if (!check.ok) { no(check.reason); return; }
      const room = store.state.silo.rooms[roomId];
      store.dispatchAll(restore(store.state, roomId));
      toast(`The ${getRoom(room.type).name} comes on when the shift ends.`);
    },
    door: ({ floor }) => openLevelSheet(store, shell, floor),
    wake: ({ floor }) => openWakeSheet(store, floor, (n) => {
      fx.float(WORLD_W - 40, (floor - 1) * FLOOR_H + 22, n, 'people');
      audio.play('restore');
    }),
    clear: ({ floor }) => openOccupied(floor),
  };
  renderer.onSign = (sign) => {
    if (!SIGNS[sign.kind]) return false;
    swallowNextClick(); // the browser's own click lands on whatever this opens
    SIGNS[sign.kind](sign);
    return true;
  };

  // ---- picking somebody up --------------------------------------------------
  renderer.onLift = () => {
    audio.play('lift');
    navigator.vibrate?.(12);
  };
  renderer.onDrop = (id, hit, moved) => {
    const state = store.state;
    const who = state.citizens[id];
    if (!who) return;
    // Held and let go in place: you were asking who it is.
    if (!moved) { openCitizen(store, id, { shell }); return; }
    const room = state.silo.rooms[hit?.roomId];
    const def = getRoom(room?.type);
    if (!def || who.job?.roomId === room.id) { audio.play('cancel'); return; }
    if (!inService(room)) { no(`The ${def.name} is dark. Restore it first.`); return; }
    if (!def.staff) { no(`Nobody works in the ${def.name}.`); return; }

    const skill = def.staff.skill;
    const crew = room.staff.map((cid) => state.citizens[cid]).filter(Boolean);
    // Full: whoever is worst at it steps out.
    const out = crew.length >= staffSlots(def, room)
      ? crew.sort((a, b) => workFactor(a, skill) - workFactor(b, skill))[0] : null;
    const fit = Math.round(workFactor(who, skill) * 100);
    store.dispatchAll([
      ...(out ? [{ type: 'CITIZEN_ASSIGN', citizenId: out.id, roomId: null }] : []),
      { type: 'CITIZEN_ASSIGN', citizenId: id, roomId: room.id },
      { type: 'STAT_BUMP', stats: { carried: 1 } },
    ]);
    audio.play('drop');
    toast(out ? `${fullName(who)} in, ${fullName(out)} out.` : `${fullName(who)} now works in the ${def.name}, at ${fit}%.`);
  };

  // ---- the one view button --------------------------------------------------
  const view = document.getElementById('btn-view');
  if (view) {
    const sync = () => {
      view.classList.toggle('far', !renderer.isClose);
      view.setAttribute('aria-label', renderer.isClose ? 'See the whole silo' : 'Go in close');
    };
    view.addEventListener('click', () => renderer.toggleView());
    renderer.onZoom = sync;
    sync();
  }
}

export default mountHands;
