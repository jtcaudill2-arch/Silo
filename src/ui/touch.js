/**
 * touch.js — what the cross-section does when you put a finger on it.
 *
 * The renderer decides what is under the finger (render/overlay.js draws the
 * signs and knows their boxes); this decides what it means. Everything in here
 * goes through the same sim functions the panels use, so lighting a room from
 * the picture and lighting it from the standing order are one act.
 */

import { BAL } from '../config/balance.js';
import { getRoom } from '../data/rooms.js';
import { SLOT_W, FLOOR_H, WORLD_W } from '../render/canvas.js';
import { collectHaul, haulFor } from '../sim/haul.js';
import { inService, staffSlots } from '../sim/economy.js';
import { workFactor, fullName } from '../sim/population.js';
import { topDirective } from '../sim/directives.js';
import { on } from '../core/events.js';
import { openLevelSheet, openWakeSheet } from './levelSheet.js';
import { toast } from './dom.js';
import * as audio from '../audio/audio.js';

/** Where a room's figures rise from. */
const above = (room) => [(room.slot + room.width / 2) * SLOT_W, (room.floor - 1) * FLOOR_H + 12];

export function bindTouch({ store, shell, renderer }) {
  const fx = renderer.fx;

  // ---- signs ---------------------------------------------------------------
  renderer.onTag = (tag) => {
    const state = store.state;
    if (tag.kind === 'haul') {
      const room = state.silo.rooms[tag.roomId];
      const haul = haulFor(state, room);
      if (!haul) return false;
      store.dispatchAll(collectHaul(state, tag.roomId));
      const [x, y] = above(room);
      fx.float(x, y, `+${haul.amount}`, haul.key);
      audio.play('haul');
      return true;
    }
    if (tag.kind === 'restore') {
      if (!tag.ok) {
        toast(tag.why, 'bad');
        audio.play('cancel');
        return true;
      }
      shell.doRepair(tag.roomId);
      return true;
    }
    if (tag.kind === 'open') {
      openLevelSheet(store, shell, tag.floor);
      return true;
    }
    if (tag.kind === 'wake') {
      openWakeSheet(store, shell, tag.floor);
      return true;
    }
    return false;
  };

  // ---- moments -------------------------------------------------------------
  on('action:ROOM_PATCH', (a) => {
    if (a.patch?.found !== false) return;
    const room = store.state.silo.rooms[a.id];
    if (!room) return;
    fx.wake(room, SLOT_W, FLOOR_H);
    audio.play('light');
  });
  on('action:EXCAVATION_COMPLETE', (a) => {
    fx.openLevel(a.floor, WORLD_W, FLOOR_H);
    audio.play('seal');
    // Nobody should miss it. But a player in the middle of something else has
    // not asked to be moved.
    if (!shell.activePanel && !shell.placement && !renderer.carry && !document.querySelector('.modal-scrim')) {
      // And to the thing on it the silo most wants, so the first sign the
      // player sees is the first one worth pressing.
      const want = store.state.silo.rooms[topDirective(store.state)?.roomId];
      if (want?.floor === a.floor) renderer.focusRoom(want);
      else renderer.focusFloor(a.floor);
    }
  });
  on('woken', ({ floor, count }) => {
    fx.float(WORLD_W - 34, (floor - 1) * FLOOR_H + 10, `+${count}`, 'people', 'cold');
    audio.play('birth');
  });

  // ---- picking somebody up --------------------------------------------------
  renderer.canCarry = (c) =>
    c.age >= BAL.citizens.workingAgeMin && c.status !== 'expedition' && c.status !== 'dead' && c.squadId == null;
  renderer.onLift = (c) => {
    audio.play('lift');
    store.dispatch({ type: 'UI_SET', ui: { carried: c.id } });
  };
  renderer.onDrop = (id, hit) => {
    const state = store.state;
    const who = state.citizens[id];
    const room = hit && state.silo.rooms[hit.roomId];
    const def = getRoom(room?.type);
    if (!who || !room || !def) return audio.play('cancel');
    if (who.job?.roomId === room.id) return audio.play('cancel');
    if (!inService(room)) { toast(`The ${def.name} is dark. Light it first.`, 'bad'); return audio.play('cancel'); }
    if (!def.staff) { toast(`Nobody works in the ${def.name}.`, 'bad'); return audio.play('cancel'); }

    const actions = [];
    let out = null;
    const crew = room.staff.map((cid) => state.citizens[cid]).filter((c) => c && c.status !== 'dead');
    if (crew.length >= staffSlots(def, room)) {
      // Full. Whoever is worst at it steps out, unless that is the person in
      // your hand, in which case you are told rather than obeyed.
      out = crew.sort((a, b) => workFactor(a, def.staff.skill) - workFactor(b, def.staff.skill))[0];
      actions.push({ type: 'CITIZEN_ASSIGN', citizenId: out.id, roomId: null });
    }
    actions.push({ type: 'CITIZEN_ASSIGN', citizenId: id, roomId: room.id });
    const fit = Math.round(workFactor(who, def.staff.skill) * 100);
    store.dispatchAll(actions);
    store.dispatch({ type: 'STAT_BUMP', stats: { carried: 1 } });
    const [x, y] = above(room);
    fx.float(x, y, `${fit}%`, 'people', fit < 50 ? 'bad' : 'good');
    audio.play('drop');
    toast(out ? `${fullName(who)} in, ${fullName(out)} out.` : `${fullName(who)} to the ${def.name}.`);
  };

  // ---- the one view button --------------------------------------------------
  const view = document.getElementById('btn-view');
  if (view) {
    const sync = () => {
      view.textContent = renderer.isClose ? '⊟' : '⊞';
      view.setAttribute('aria-label', renderer.isClose ? 'Step back and see the whole silo' : 'Go back in close');
    };
    view.addEventListener('click', () => {
      renderer.toggleOverview();
      setTimeout(sync, 360);
    });
    renderer.onZoom = sync;
    sync();
  }
}

export default bindTouch;
