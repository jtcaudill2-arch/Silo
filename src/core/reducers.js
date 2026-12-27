/**
 * reducers.js — the only code allowed to write to `state`.
 *
 * Sim modules are pure and emit actions; these apply them. Two invariants are
 * enforced here rather than by convention, because convention wouldn't hold:
 *
 *   - A citizen cannot die silently. CITIZEN_DIE writes the log entry itself,
 *     with the name and the cause, so no caller can forget (spec §18).
 *   - Resources are clamped to caps on every write, so nothing else has to
 *     remember to.
 */

import { BAL } from '../config/balance.js';
import { registerReducers } from './store.js';
import { fullName } from '../sim/population.js';
import { getRoom } from '../data/rooms.js';
import { emit } from './events.js';
import { commendationsFor, frontierAfter, doctrineMod, deconLeaves, doctrineFlag, canTake } from '../sim/doctrine.js';
import { NODES } from '../data/doctrine.js';
import { PLAYER_SILO_ID } from '../data/silos.js';
import { squadCap } from '../sim/military.js';
import { inService } from '../sim/economy.js';

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

/** Push a log entry, trimming the tail. Used by several reducers. */
export function pushLog(state, entry) {
  // Numbered, because the list is trimmed: its length stops meaning anything
  // the day it fills up.
  state.stats.logSeq = (state.stats.logSeq || 0) + 1;
  const e = {
    seq: state.stats.logSeq,
    day: entry.day ?? state.clock.day,
    cycle: entry.cycle ?? state.clock.cycle,
    kind: entry.kind || 'plain',
    text: entry.text,
    data: entry.data,
  };
  state.log.push(e);
  if (state.log.length > BAL.meta.logMaxEntries) {
    state.log.splice(0, state.log.length - BAL.meta.logMaxEntries);
  }
  return e;
}

// ---------------------------------------------------------------- clock ---

const clockReducers = {
  CLOCK_SET(state, a) {
    Object.assign(state.clock, a.clock);
  },
  PLAYED_MS(state, a) {
    state.meta.playedMs += a.ms;
  },
};

// ------------------------------------------------------------ resources ---

/**
 * Put some in the stores or take some out. What does not fit is lost, except
 * when it was promised (`over`): that is stacked in the corridor until it is
 * used, and nothing else goes in before then.
 */
function stock(state, key, amount, over = false) {
  const now = state.resources[key] || 0;
  const cap = over ? Infinity : (state.caps || BAL.resources.baseCaps)[key] ?? Infinity;
  state.resources[key] = clamp(now + amount, 0, Math.max(cap, amount > 0 ? now : Infinity));
}

const resourceReducers = {
  RESOURCE_DELTA(state, a) {
    if (a.caps) state.caps = a.caps;
    for (const [k, v] of Object.entries(a.deltas || {})) {
      if (Number.isFinite(v)) stock(state, k, v, a.over);
    }
  },

  /** Direct set, used by trade, loot and the debug console. */
  RESOURCE_SET(state, a) {
    const caps = state.caps || BAL.resources.baseCaps;
    for (const [k, v] of Object.entries(a.values || {})) {
      state.resources[k] = clamp(v, 0, caps[k] ?? Infinity);
    }
  },

  FLOWS_SET(state, a) {
    state.flows = a.flows;
  },

  POWER_STATE(state, a) {
    for (const [id, on] of Object.entries(a.powered)) {
      const room = state.silo.rooms[id];
      if (room) room.powered = on;
    }
    const was = state.flags.brownout;
    state.flags.brownout = a.brownout;
    state.power = { generation: a.generation, demand: a.demand };
    if (a.brownout && !was) {
      pushLog(state, {
        kind: 'alert',
        text: 'Power demand exceeded generation. Rooms are browning out from the bottom of the priority list.',
      });
      emit('alert', { kind: 'warn', glyph: '⚡', text: 'Brownout. Check power priority' });
    }
  },

  AIR_DELTA(state, a) {
    state.air.quality = clamp(state.air.quality + a.delta, BAL.air.min, BAL.air.max);
    state.air.capacity = a.capacity;
    state.air.load = a.load;
  },

  SET_POWER_PRIORITY(state, a) {
    state.silo.powerPriority = a.order.filter((id) => state.silo.rooms[id]);
  },
};

// ----------------------------------------------------------------- silo ---

export const siloReducers = {
  CONDITION_DELTA(state, a) {
    for (const w of a.wear) {
      const room = state.silo.rooms[w.id];
      if (!room) continue;
      const before = room.condition;
      room.condition = clamp(room.condition + w.delta, 0, BAL.silo.condition.start);
      if (before >= BAL.silo.condition.penaltyBelow && room.condition < BAL.silo.condition.penaltyBelow) {
        const def = getRoom(room.type);
        pushLog(state, {
          kind: 'alert',
          text: `${def?.name || room.type} on level ${room.floor} has dropped below safe condition. Output is falling.`,
        });
      }
    }
  },

  ROOM_ADD(state, a) {
    state.silo.rooms[a.room.id] = a.room;
    const floor = state.silo.floors[a.room.floor - 1];
    for (let i = 0; i < a.room.width; i++) floor.slots[a.room.slot + i] = a.room.id;
    if (!state.silo.powerPriority.includes(a.room.id)) state.silo.powerPriority.push(a.room.id);
  },

  ROOM_REMOVE(state, a) {
    const room = state.silo.rooms[a.id];
    if (!room) return;
    const floor = state.silo.floors[room.floor - 1];
    for (let i = 0; i < room.width; i++) {
      if (floor.slots[room.slot + i] === room.id) floor.slots[room.slot + i] = null;
    }
    for (const cid of room.staff) {
      const c = state.citizens[cid];
      if (!c) continue;
      c.job = null;
      if (!unavailable(c)) c.status = c.squadId != null ? 'training' : 'idle';
    }
    delete state.silo.rooms[a.id];
    state.silo.powerPriority = state.silo.powerPriority.filter((x) => x !== a.id);
  },

  ROOM_PATCH(state, a) {
    const room = state.silo.rooms[a.id];
    if (room) Object.assign(room, a.patch);
  },

  FLOOR_PATCH(state, a) {
    const floor = state.silo.floors[a.n - 1];
    if (floor) Object.assign(floor, a.patch);
  },

  NEXT_ROOM_ID(state, a) {
    state.silo.nextRoomId = a.value;
  },

  /** Build assigns the id here, so sim code never invents one. */
  ROOM_BUILD(state, a) {
    const id = String(state.silo.nextRoomId++);
    const room = { ...a.room, id };
    state.silo.rooms[id] = room;
    const floor = state.silo.floors[room.floor - 1];
    for (let i = 0; i < room.width; i++) floor.slots[room.slot + i] = id;
    insertByDefaultPriority(state, room);
  },

  EXCAVATION_START(state, a) {
    state.silo.excavating = { floor: a.floor, untilCycle: a.untilCycle, sinceCycle: state.clock.cycle };
  },

  EXCAVATION_COMPLETE(state, a) {
    const floor = state.silo.floors[a.floor - 1];
    if (floor) {
      floor.excavated = true;
      // A floor opens shored. Above the line it never needed it; below the
      // line `excavationCost` charged alloy for it and would not let the dig
      // start without it. This used to read `floor.n < shoringRequiredBelow`,
      // which marked every deep floor unshored the moment it was paid for —
      // the player bought shoring on all 110 of them and got none of it.
      floor.shored = a.shored ?? true;
      floor.integrity = 100;
      if (a.occupied) floor.occupied = a.occupied;
      if (a.sleepers) floor.sleepers = a.sleepers;
    }
    state.silo.excavating = null;

    // What the crew found, rolled in sim/dig.js and passed in so this stays
    // pure. Absent for an old save mid-dig, which opens onto bare rock as it
    // always did.
    const o = a.outcome;
    if (o?.resources) {
      for (const [k, v] of Object.entries(o.resources)) {
        const cap = state.caps?.[k] ?? Infinity;
        state.resources[k] = Math.min(cap, (state.resources[k] || 0) + v);
      }
    }
    if (o?.artifact) {
      state.research.artifacts[o.artifact] = (state.research.artifacts[o.artifact] || 0) + 1;
    }
    if (o?.air) {
      state.air.quality = Math.max(BAL.air.min, Math.min(BAL.air.max, state.air.quality + o.air));
    }
    // EVERY LEVEL ARRIVES FURNISHED. Silo 12 is abandoned, not empty: each of
    // the 144 floors was fitted out and lived in, and behind the seal the
    // fittings are still bolted down — dark, seized, and waiting for somebody
    // to put them back into service.
    //
    // The manifest is a pure function of the floor number (data/sections.js),
    // so it is passed in on the action the same way the outcome roll is and
    // this reducer stays pure. `o.found` is the older shape — one room on one
    // floor in eight — and is still honoured, because a save written mid-dig
    // before this carries one.
    const standing = a.manifest?.length ? a.manifest : (o?.found ? [{ ...o.found, slot: 0 }] : []);
    if (floor && standing.length) {
      for (const spec of standing) {
        const width = Math.min(spec.width, BAL.silo.slotsPerFloor - spec.slot);
        if (width < 1) continue;
        const id = String(state.silo.nextRoomId++);
        state.silo.rooms[id] = {
          id,
          type: spec.type,
          floor: a.floor,
          slot: spec.slot,
          width,
          level: spec.level,
          condition: spec.condition,
          staff: [],
          // Dark, and it stays dark until restored. This is not decoration: the
          // economy skips seized rooms, so nothing ever recomputes this field
          // for them, and a `true` here is a lie that never gets corrected.
          // Three separate systems ask `room.powered` directly — schooling,
          // airlock capacity, and whether the silo can craft a suit — so a
          // found Armory on floor 96 was fitting out squads with no crew, no
          // power and no repairs.
          powered: false,
          // Never commissioned. This is what separates a room that arrived
          // seized from one that decayed to the same number while the silo
          // leaned on it — the first is an opportunity, the second is an
          // emergency, and the standing orders rank them nothing alike.
          found: true,
          buildingUntilCycle: 0,
          upgradingUntilCycle: 0,
        };
        for (let i = 0; i < width; i++) floor.slots[spec.slot + i] = id;
        // Without this a found room is never in `powerPriority` at all, and
        // `orderedRoomIds` appends unlisted rooms after every listed one — so a
        // restored Recycling Plant, whose default rank is sixth, browns out
        // before the residences.
        insertByDefaultPriority(state, state.silo.rooms[id]);
      }
    }
    if (o?.condition) {
      // The floor above is the one a seal gives way into. Worst-conditioned
      // room there, so a collapse compounds a problem rather than spreading a
      // scratch across a healthy silo.
      const above = state.silo.floors[a.floor - 2];
      const ids = [...new Set((above?.slots || []).filter((x) => x != null))];
      const room = ids
        .map((id) => state.silo.rooms[id])
        .filter(Boolean)
        .sort((x, y) => x.condition - y.condition)[0];
      if (room) room.condition = Math.max(0, room.condition + o.condition);
    }
    pushLog(state, {
      kind: o?.kind || 'alert',
      text: o?.text || `Level ${a.floor} is open. Every room on it is dark and seized. Restore the ones you can crew.`,
      data: { floor: a.floor },
    });
    emit('alert', { kind: 'good', glyph: '⌗', text: `Level ${a.floor} is open`, floor: a.floor });
  },
};

// ----- city: refits (sim/build.js decides, sim/forecast.js rehearses) -----
export const cityReducers = {
  /**
   * One room out, another in. What the new one does not need of the old one's
   * bays stays with the old one (`keep`); without that the new room takes its id.
   */
  ROOM_REFIT(state, a) {
    const silo = state.silo;
    const old = a.oldId == null ? null : silo.rooms[a.oldId];
    const slots = silo.floors[a.room.floor - 1].slots;
    if (old) {
      const stay = a.keep?.staff || [];
      for (const cid of old.staff) {
        const c = state.citizens[cid];
        if (!c || stay.includes(cid)) continue;
        c.job = null;
        if (c.status === 'working' || c.status === 'training') c.status = 'idle';
      }
      if (a.keep) {
        Object.assign(old, { slot: a.keep.slot, width: a.keep.width, staff: [...stay] });
        for (let i = 0; i < old.width; i++) slots[old.slot + i] = old.id;
      } else {
        delete silo.rooms[old.id];
        silo.powerPriority = silo.powerPriority.filter((x) => x !== old.id);
      }
    }
    const id = old && !a.keep ? old.id : String(silo.nextRoomId++);
    const room = { ...a.room, id, staff: [] };
    silo.rooms[id] = room;
    for (let i = 0; i < room.width; i++) slots[room.slot + i] = id;
    insertByDefaultPriority(state, room);
    for (const citizenId of a.crew || []) citizenReducers.CITIZEN_ASSIGN(state, { citizenId, roomId: id });
  },

  /** Two rooms of a kind become one. `id` stays, `other` goes. */
  ROOM_JOIN(state, a) {
    const silo = state.silo;
    const room = silo.rooms[a.id];
    const other = silo.rooms[a.other];
    if (!room || !other) return;
    const width = room.width + other.width;
    room.condition = (room.condition * room.width + other.condition * other.width) / width;
    room.slot = Math.min(room.slot, other.slot);
    room.width = width;
    for (const cid of other.staff) {
      const c = state.citizens[cid];
      if (!c) continue;
      if (c.job) c.job = { ...c.job, roomId: room.id };
      if (!room.staff.includes(cid)) room.staff.push(cid);
    }
    const slots = silo.floors[room.floor - 1].slots;
    for (let i = 0; i < width; i++) slots[room.slot + i] = room.id;
    delete silo.rooms[other.id];
    silo.powerPriority = silo.powerPriority.filter((x) => x !== other.id);
    if (state.ui?.selectedRoom === other.id) state.ui.selectedRoom = room.id;
  },
};

/** Default power rank for a newly built room. */
function insertByDefaultPriority(state, room) {
  const list = state.silo.powerPriority;
  const rank = (t) => {
    const i = BAL.power.defaultPriority.indexOf(t);
    return i < 0 ? 999 : i;
  };
  const mine = rank(room.type);
  let at = list.length;
  for (let i = 0; i < list.length; i++) {
    const other = state.silo.rooms[list[i]];
    if (other && rank(other.type) > mine) {
      at = i;
      break;
    }
  }
  list.splice(at, 0, room.id);
}

// ------------------------------------------------------------- citizens ---

/** Somewhere a post cannot be handed out: outside, or in holding. */
export function unavailable(c) {
  return c.status === 'expedition' || c.status === 'imprisoned';
}

/**
 * Everything the silo is holding for somebody, given back: the post, the kit
 * and the squad seat. Every way a name leaves the roster comes through here.
 */
function releaseCitizen(state, c) {
  if (c.job) {
    const room = state.silo.rooms[c.job.roomId];
    if (room) room.staff = room.staff.filter((x) => x !== c.id);
    c.job = null;
  }
  // Equipment outlives its owner. For a death outside, whether the kit came
  // home at all is decided by `strandGear` in sim/expedition.js.
  for (const slot of ['weapon', 'armor', 'suit']) {
    const gid = c.gear?.[slot];
    if (!gid) continue;
    const g = state.military.gear[gid];
    if (g) g.assignedTo = null;
    c.gear[slot] = null;
  }
  leaveSquad(state, c);
}

function leaveSquad(state, c) {
  if (c.squadId == null) return;
  const sq = state.military.squads[c.squadId];
  if (sq) {
    sq.members = sq.members.filter((x) => x !== c.id);
    if (sq.leaderId === c.id) sq.leaderId = sq.members[0] ?? null;
  }
  c.squadId = null;
}

const citizenReducers = {
  CITIZENS_PATCH(state, a) {
    for (const p of a.patches) {
      const c = state.citizens[p.id];
      if (!c) continue;
      for (const [k, v] of Object.entries(p)) {
        if (k === 'id') continue;
        c[k] = v;
      }
    }
  },

  CITIZEN_ADD(state, a) {
    const c = a.citizen;
    state.citizens[c.id] = c;
    state.citizenIds.push(c.id);
    if (!a.arrived) state.stats.births++;
    state.stats.peakPopulation = Math.max(state.stats.peakPopulation, state.citizenIds.length);
  },

  /**
   * How a citizen dies. Writes the log entry itself so a death can never go
   * unrecorded, applies the grief hit to everyone who cared, and frees
   * whatever they were holding. `CITIZEN_EXILE` below is the one other way a
   * name leaves the roster, and it deliberately does not come through here:
   * exile is a verdict, not a death, and it writes its own log line.
   */
  CITIZEN_DIE(state, a) {
    const c = state.citizens[a.id];
    if (!c || c.status === 'dead') return;

    // Succession, before the squad membership is unwound below.
    //
    // What a soldier knew does not go in the ground with them: the best
    // remaining member of the same squad inherits half the gap between their
    // combat skill and the dead one's. Half the gap and not the whole of it,
    // so a squad cannot be farmed upward by feeding it casualties — a chain of
    // deaths converges on the dead soldier's number instead of exceeding it,
    // and the node stays a consolation rather than a strategy.
    if (doctrineFlag(state, 'succession') && c.squadId != null) {
      const sq = state.military.squads[c.squadId];
      const heir = (sq?.members || [])
        .map((id) => state.citizens[id])
        .filter((m) => m && m.id !== c.id && m.status !== 'dead')
        .sort((x, y) => (y.skills.combat || 0) - (x.skills.combat || 0))[0];
      const gap = (c.skills.combat || 0) - (heir?.skills.combat || 0);
      if (heir && gap > 0) {
        heir.skills = { ...heir.skills, combat: (heir.skills.combat || 0) + gap / 2 };
        heir.history.push({
          day: a.day ?? state.clock.day,
          text: `Took over from ${fullName(c)}.`,
        });
      }
    }

    c.status = 'dead';
    c.causeOfDeath = a.cause;
    c.deathDay = a.day ?? state.clock.day;
    c.history.push({ day: c.deathDay, text: `Died: ${a.cause}.` });

    // When and where, for the renderer.
    //
    // A death was a log line and nothing else: the cross-section never showed
    // it, because by the time anything could draw the person they were off the
    // roster and their job — the only record of where they had been — had been
    // nulled two lines below this. `deathDay` alone is too coarse to animate
    // against; a day is several minutes, so a body would lie there for the
    // rest of the shift.
    //
    // Both fields sit on the citizen object, which CITIZEN_DIE deliberately
    // leaves in `state.citizens` — only `citizenIds` is filtered. So no schema
    // change is needed and no migration with it: a save written before this
    // has dead citizens with no `deathTick`, and the renderer reads that as
    // "long expired", which is exactly right for somebody who died in a
    // previous session.
    c.deathTick = state.clock.tick;
    c.deathFloor = c.job ? state.silo.rooms[c.job.roomId]?.floor ?? null : null;

    releaseCitizen(state, c);

    state.citizenIds = state.citizenIds.filter((x) => x !== c.id);
    state.stats.deaths++;
    state.stats.causes[a.cause] = (state.stats.causes[a.cause] || 0) + 1;

    // Grief. Everyone who was close to them takes it.
    const R = BAL.citizens.relationships;
    const M = BAL.citizens.morale;
    for (const [otherId, val] of Object.entries(c.relationships || {})) {
      const other = state.citizens[otherId];
      if (!other || other.status === 'dead') continue;
      if (val >= R.friendThreshold) {
        other.morale = clamp(other.morale + M.friendDeathHit, M.min, M.max);
        if (!other.traits.includes('bereaved')) other.traits = [...other.traits, 'bereaved'];
        other.history.push({ day: c.deathDay, text: `Lost ${fullName(c)}.` });
      } else if (val > 0) {
        other.morale = clamp(other.morale + M.acquaintanceDeathHit, M.min, M.max);
      }
      delete other.relationships[c.id];
    }

    pushLog(state, {
      kind: a.kind || 'death',
      day: c.deathDay,
      text: a.text || `${fullName(c)}, ${Math.floor(c.age)}, died of ${a.cause}.`,
      data: { citizenId: c.id, cause: a.cause },
    });
    emit('death', { citizen: c, cause: a.cause });
  },

  RELATIONSHIP_DELTA(state, a) {
    const R = BAL.citizens.relationships;
    for (const [aId, bId, delta] of a.edges) {
      const ca = state.citizens[aId];
      const cb = state.citizens[bId];
      if (!ca || !cb || ca.status === 'dead' || cb.status === 'dead') continue;
      const cur = ca.relationships[bId] || 0;
      const next = clamp(cur + delta, R.min, R.max);
      ca.relationships[bId] = next;
      cb.relationships[aId] = next;
    }
    // Everything drifts back toward indifference a little each day, and an
    // edge that has arrived at indifference is deleted rather than stored as
    // a zero. Two people who once passed each other in a corridor and now
    // feel nothing are not a fact worth persisting: at five hundred
    // residents the roster was carrying twelve thousand edges, a good share
    // of them exactly zero, into every autosave and every birth scan.
    if (a.decay) {
      for (const id of state.citizenIds) {
        const c = state.citizens[id];
        if (!c) continue;
        for (const k of Object.keys(c.relationships)) {
          const v = c.relationships[k];
          if (v > 0) c.relationships[k] = Math.max(0, v - a.decay);
          else if (v < 0) c.relationships[k] = Math.min(0, v + a.decay);
          if (c.relationships[k] === 0) delete c.relationships[k];
        }
      }
    }
  },

  CITIZEN_ASSIGN(state, a) {
    const c = state.citizens[a.citizenId];
    if (!c || c.status === 'dead') return;
    const room = a.roomId == null ? null : state.silo.rooms[a.roomId];
    // Nobody is posted to a room that is not running, and nobody who is
    // outside or in holding is posted anywhere.
    if (a.roomId != null && (!room || !inService(room) || unavailable(c))) return;
    // Leave the old post first.
    if (c.job) {
      const old = state.silo.rooms[c.job.roomId];
      if (old) old.staff = old.staff.filter((x) => x !== c.id);
    }
    if (a.roomId == null) {
      c.job = null;
      // Losing a post does not bring anybody home or let anybody out.
      if (a.status) c.status = a.status;
      else if (!unavailable(c)) c.status = c.squadId != null ? 'training' : 'idle';
      return;
    }
    if (!room.staff.includes(c.id)) room.staff.push(c.id);
    c.job = { roomId: a.roomId };
    c.status = 'working';
  },

  CITIZEN_STATUS(state, a) {
    const c = state.citizens[a.id];
    if (c && c.status !== 'dead') c.status = a.status;
  },

  CITIZEN_HISTORY(state, a) {
    const c = state.citizens[a.id];
    if (!c) return;
    c.history.push({ day: a.day ?? state.clock.day, text: a.text });
    if (c.history.length > 40) c.history.shift();
  },

  /**
   * Buy a doctrine node.
   *
   * Re-checks `canTake` rather than trusting the caller. The panel already
   * greys out what cannot be bought, but a reducer that takes the UI's word
   * for it is one double-tap away from a silo with negative Commendations and
   * both halves of a pair that is supposed to be a choice.
   */
  DOCTRINE_TAKE(state, a) {
    if (!state.doctrine || !canTake(state, a.id)) return;
    const node = NODES[a.id];
    state.doctrine.points -= node.cost;
    state.doctrine.taken = [...state.doctrine.taken, a.id];
    pushLog(state, { kind: 'unlock', text: `Doctrine adopted: ${node.name}. ${node.desc}` });
  },

  /**
   * Commend a soldier: spend commendations to make one person better at the
   * job they keep coming home from.
   *
   * Guarded the same way `DOCTRINE_TAKE` is, and for the same reason — the
   * panel greys out what cannot be afforded, and a reducer that takes the UI's
   * word for it is one double-tap from a silo with negative commendations.
   */
  DOCTRINE_COMMEND(state, a) {
    const c = state.citizens[a.id];
    if (!state.doctrine || !c || c.status === 'dead') return;
    if (c.squadId == null) return;
    const cost = BAL.combat.commendCost;
    if (state.doctrine.points < cost) return;
    const cur = c.skills.combat || 0;
    if (cur >= BAL.citizens.skillMax) return;
    state.doctrine.points -= cost;
    c.skills = { ...c.skills, combat: Math.min(BAL.citizens.skillMax, cur + BAL.combat.commendSkill) };
    c.history.push({ day: state.clock.day, text: 'Commended for the run.' });
    pushLog(state, { kind: 'plain', text: `${fullName(c)} was commended. Combat ${Math.round(c.skills.combat)}.` });
  },

  CITIZEN_TRAIT(state, a) {
    const c = state.citizens[a.id];
    if (!c) return;
    if (a.remove) c.traits = c.traits.filter((t) => t !== a.trait);
    else if (!c.traits.includes(a.trait)) c.traits = [...c.traits, a.trait];
  },
};

// ---------------------------------------------------------------- order ---

const orderReducers = {
  ORDER_DELTA(state, a) {
    state.order.value = clamp(state.order.value + a.amount, BAL.order.min, BAL.order.max);
    if (a.log) pushLog(state, { kind: 'alert', text: a.log });
  },
  ORDER_SET(state, a) {
    state.order.value = clamp(a.value, BAL.order.min, BAL.order.max);
  },
  ORDER_STREAK(state, a) {
    state.order.daysBelowThreshold = a.days;
  },
  DISSENT_SET(state, a) {
    state.order.dissentPressure = a.value;
  },

  MORALE_ALL(state, a) {
    for (const id of state.citizenIds) {
      const c = state.citizens[id];
      if (!c || c.status === 'dead') continue;
      c.morale = clamp(c.morale + a.amount, BAL.citizens.morale.min, BAL.citizens.morale.max);
    }
  },

  CRIME_ADD(state, a) {
    state.order.crimes.unshift({ ...a.crime, day: a.crime.day ?? state.clock.day });
    if (state.order.crimes.length > 30) state.order.crimes.pop();
    const at = a.crime.roomId != null ? state.silo.rooms[a.crime.roomId] : null;
    pushLog(state, { kind: 'crime', text: a.crime.text, data: at ? { floor: at.floor, roomId: at.id } : undefined });
  },

  INVESTIGATION_OPEN(state, a) {
    state.order.investigations.unshift(a.investigation);
    if (state.order.investigations.length > 10) state.order.investigations.pop();
    pushLog(state, {
      kind: 'crime',
      text: "The Sheriff's office has opened an investigation. Three names are on the list.",
      data: { citizenId: a.investigation.victimId },
    });
    emit('alert', { kind: 'warn', glyph: '§', text: 'Investigation opened' });
  },

  INVESTIGATION_PATCH(state, a) {
    const inv = state.order.investigations.find((i) => i.id === a.id);
    if (inv) Object.assign(inv, a.patch);
  },

  /**
   * Exile removes somebody without killing them. They are still a person and
   * they still leave a hole — the grief hit applies exactly as a death does.
   */
  CITIZEN_EXILE(state, a) {
    const c = state.citizens[a.id];
    if (!c || c.status === 'dead') return;
    c.status = 'dead'; // gone from the silo's point of view
    c.causeOfDeath = 'exiled';
    c.deathDay = state.clock.day;
    c.history.push({ day: state.clock.day, text: 'Exiled from Silo 12.' });
    releaseCitizen(state, c);
    state.citizenIds = state.citizenIds.filter((x) => x !== c.id);
    state.stats.causes.exiled = (state.stats.causes.exiled || 0) + 1;
    for (const [otherId, val] of Object.entries(c.relationships || {})) {
      const other = state.citizens[otherId];
      if (!other || other.status === 'dead') continue;
      if (val >= BAL.citizens.relationships.friendThreshold) {
        other.morale = clamp(other.morale + BAL.citizens.morale.friendDeathHit, 0, 100);
      }
    }
    pushLog(state, { kind: 'death', text: a.text, data: { citizenId: c.id, cause: 'exiled' } });
  },

  POLICY_TOGGLE(state, a) {
    const cur = state.order.policies;
    if (cur.includes(a.id)) state.order.policies = cur.filter((p) => p !== a.id);
    else state.order.policies = [...cur, a.id];
  },
};

// ------------------------------------------------------------- research ---

const researchReducers = {
  RESEARCH_POINTS(state, a) {
    state.research.points += a.amount;
  },
  RESEARCH_SPEND(state, a) {
    state.research.points = Math.max(0, state.research.points - a.amount);
    if (state.research.active) {
      state.research.active.progress = a.progress;
      state.research.active.cycles = a.cycles;
    }
  },
  RESEARCH_TRACE(state, a) {
    state.research.points = Math.max(0, state.research.points - a.cost);
    state.expeditions.lead = a.artifact;
  },
  RESEARCH_SET_ACTIVE(state, a) {
    state.research.active = a.active;
  },
  RESEARCH_COMPLETE(state, a) {
    if (!state.research.completed.includes(a.id)) state.research.completed.push(a.id);
    state.research.active = null;
  },
  RESEARCH_QUEUE(state, a) {
    state.research.queue = a.queue;
  },
  RESEARCH_BONUS(state, a) {
    state.research.bonus = a.value;
  },
  ARTIFACT_ADD(state, a) {
    // Negative counts are how research consumes them; never go below zero.
    const next = (state.research.artifacts[a.id] || 0) + (a.count ?? 1);
    state.research.artifacts[a.id] = Math.max(0, next);
  },
};

// ------------------------------------------------------------------ log ---

const logReducers = {
  LOG(state, a) {
    pushLog(state, a.entry);
  },
  LOG_MANY(state, a) {
    for (const e of a.entries) pushLog(state, e);
  },
  STAT_BUMP(state, a) {
    for (const [k, v] of Object.entries(a.stats)) {
      state.stats[k] = (state.stats[k] || 0) + v;
    }
  },
  DECISION_ADD(state, a) {
    const d = state.decisions;
    d.open.push({ id: d.nextId++, ...a.decision });
  },
  DECISION_DONE(state, a) {
    const d = state.decisions;
    d.open = d.open.filter((x) => x.id !== a.id);
  },

  FLAG_SET(state, a) {
    for (const [k, v] of Object.entries(a.flags)) state.flags[k] = v;
  },
  SETTING_SET(state, a) {
    Object.assign(state.settings, a.settings);
  },
  UI_SET(state, a) {
    Object.assign(state.ui, a.ui);
  },

  /** The ending has been read and the silo goes on. The other endings are still out there. */
  KEEP_PLAYING(state) {
    (state.meta.endings ??= []).push(state.meta.ending);
    state.meta.gameOver = null;
  },
  GAME_OVER(state, a) {
    state.meta.gameOver = a.reason;
    state.meta.ending = a.ending || null;
    if (a.ending) state.flags.endingDay = state.clock.day;
    pushLog(state, { kind: 'alert', text: a.text || a.reason });
    emit('game-over', { reason: a.reason, ending: a.ending || null });
  },
};

// ------------------------------------------------------------- military ---

/** Kit goes back on the rack when somebody stops being a soldier. */
function rackGear(state, c) {
  for (const slot of ['weapon', 'armor', 'suit']) {
    const g = state.military.gear[c.gear?.[slot]];
    if (g) g.assignedTo = null;
    if (c.gear) c.gear[slot] = null;
  }
}

const militaryReducers = {
  // Mints one piece at full durability. Used for both halves of how a silo
  // comes by gear: the benches, and the ground. `a.loot` is what says which,
  // and it is written onto the piece rather than inferred later — an item's
  // `loot` flag says the *type* cannot be built, and this says *this one* was
  // found, which is what a player wants to know about the rifle in the rack.
  GEAR_CRAFT(state, a) {
    const id = String(state.military.nextGearId++);
    state.military.gear[id] = {
      id,
      item: a.item,
      durability: BAL.gear.durabilityMax,
      integrity: BAL.gear.suit.integrityMax,
      assignedTo: null,
      loot: !!a.loot,
    };
  },

  GEAR_ASSIGN(state, a) {
    const gear = state.military.gear[a.gearId];
    const c = state.citizens[a.citizenId];
    if (!gear || !c) return;
    c.gear ??= { weapon: null, armor: null, suit: null };
    // Free whatever they were holding in that slot first.
    const prev = c.gear[a.slot];
    if (prev && state.military.gear[prev]) state.military.gear[prev].assignedTo = null;
    // And take it off whoever had this piece.
    if (gear.assignedTo) {
      const other = state.citizens[gear.assignedTo];
      if (other?.gear) {
        for (const slot of ['weapon', 'armor', 'suit']) {
          if (other.gear[slot] === gear.id) other.gear[slot] = null;
        }
      }
    }
    gear.assignedTo = c.id;
    c.gear[a.slot] = gear.id;
  },

  GEAR_UNASSIGN(state, a) {
    const gear = state.military.gear[a.gearId];
    if (!gear) return;
    const c = gear.assignedTo != null ? state.citizens[gear.assignedTo] : null;
    if (c?.gear) {
      for (const slot of ['weapon', 'armor', 'suit']) {
        if (c.gear[slot] === gear.id) c.gear[slot] = null;
      }
    }
    gear.assignedTo = null;
  },

  GEAR_REPAIR(state, a) {
    for (const r of a.repairs) {
      const g = state.military.gear[r.id];
      if (!g) continue;
      g.durability = Math.min(BAL.gear.durabilityMax, g.durability + r.amount);
      g.integrity = Math.min(BAL.gear.suit.integrityMax, g.integrity + r.amount);
    }
  },

  GEAR_WEAR(state, a) {
    for (const w of a.wear) {
      const g = state.military.gear[w.id];
      if (!g) continue;
      if (w.durability) g.durability = clamp(g.durability - w.durability, 0, BAL.gear.durabilityMax);
      if (w.integrity) g.integrity = clamp(g.integrity - w.integrity, 0, BAL.gear.suit.integrityMax);
    }
  },

  GEAR_DESTROY(state, a) {
    const g = state.military.gear[a.id];
    if (!g) return;
    const c = g.assignedTo != null ? state.citizens[g.assignedTo] : null;
    if (c?.gear) {
      for (const slot of ['weapon', 'armor', 'suit']) {
        if (c.gear[slot] === a.id) c.gear[slot] = null;
      }
    }
    delete state.military.gear[a.id];
  },

  SQUAD_CREATE(state, a) {
    const id = String(state.military.nextSquadId++);
    state.military.squads[id] = {
      id,
      name: a.name,
      members: [],
      leaderId: null,
      assignment: 'garrison',
      deployed: false,
    };
    state.military.squadIds.push(id);
  },

  SQUAD_DISBAND(state, a) {
    const sq = state.military.squads[a.id];
    if (!sq) return;
    for (const cid of sq.members) {
      const c = state.citizens[cid];
      if (c) {
        c.squadId = null;
        if (c.status === 'training') c.status = 'idle';
        rackGear(state, c);
      }
    }
    delete state.military.squads[a.id];
    state.military.squadIds = state.military.squadIds.filter((x) => x !== a.id);
  },

  SQUAD_PATCH(state, a) {
    const sq = state.military.squads[a.id];
    if (sq) Object.assign(sq, a.patch);
  },

  SQUAD_MEMBER(state, a) {
    const sq = state.military.squads[a.squadId];
    const c = state.citizens[a.citizenId];
    if (!sq || !c) return;
    if (a.remove) {
      if (c.squadId === sq.id) leaveSquad(state, c);
      else sq.members = sq.members.filter((x) => x !== c.id);
      if (c.status === 'training') c.status = 'idle';
      rackGear(state, c);
      return;
    }
    if (c.status === 'dead' || unavailable(c)) return;
    // Nobody who has died or been put out still holds a place.
    sq.members = sq.members.filter((x) => state.citizens[x] && state.citizens[x].status !== 'dead');
    if (!sq.members.includes(sq.leaderId)) sq.leaderId = sq.members[0] ?? null;
    if (sq.members.length >= squadCap(state)) return;
    // A soldier leaves whatever post they were on.
    if (c.job) {
      const room = state.silo.rooms[c.job.roomId];
      if (room) room.staff = room.staff.filter((x) => x !== c.id);
      c.job = null;
    }
    leaveSquad(state, c);
    if (!sq.members.includes(c.id)) sq.members.push(c.id);
    if (sq.leaderId == null) sq.leaderId = c.id;
    c.squadId = sq.id;
    c.status = 'training';
  },
};

// ----------------------------------------------------------- expeditions ---

const expeditionReducers = {
  EXPEDITION_LAUNCH(state, a) {
    // A post is held for the whole trip: `job` and the room's `staff` roster
    // both survive going outside, so the room runs short-crewed until they are
    // back. Releasing the seat at launch and re-posting them on return was
    // tried and measured over five 400-day campaigns — it moved research 79
    // nodes to 80 and population 845 to 825, which is noise in one direction
    // and a real loss in the other. Left alone: this is where somebody works.
    state.expeditions.active.push(a.expedition);
    state.expeditions.nextId++;
  },

  /** A fight that has been decided and not yet settled, or null. */
  BATTLE_SET(state, a) {
    state.battle = a.battle;
  },

  /** A battle on a run, played while the squad is still out there. */
  EXPEDITION_FOUGHT(state, a) {
    const exp = state.expeditions.active.find((e) => e.id === a.id);
    if (!exp) return;
    exp.results = { ...(exp.results || {}), [a.battleId]: a.result };
  },

  /**
   * Bring an expedition home. Loot, radiation, recruits and the journal all
   * land here so the return is one atomic event in the log — which is what
   * lets the log show it as a single readable entry.
   */
  EXPEDITION_RESOLVE(state, a) {
    const idx = state.expeditions.active.findIndex((e) => e.id === a.id);
    if (idx < 0) return;
    const exp = state.expeditions.active[idx];
    exp.resolved = true;
    exp.journal = a.journal || [];
    exp.survivors = a.survivors || [];
    exp.casualties = a.casualties || [];
    delete exp.results; // the journal says it all from here

    state.expeditions.active.splice(idx, 1);
    if (a.dry) state.expeditions.dry = a.dry;
    if (a.found) state.expeditions.lead = null;
    state.expeditions.history.unshift(exp);
    if (state.expeditions.history.length > 30) state.expeditions.history.pop();

    const sq = state.military.squads[exp.squadId];
    if (sq) {
      sq.deployed = false;
      sq.assignment = 'garrison';
    }

    // A party nobody came back from carried nothing in.
    const home = (a.survivors || []).length > 0;
    for (const [k, v] of Object.entries(home ? a.loot || {} : {})) {
      stock(state, k, v);
    }
    for (const [k, v] of Object.entries(home ? a.artifacts || {} : {})) {
      state.research.artifacts[k] = (state.research.artifacts[k] || 0) + v;
    }

    // Survivors come back irradiated and exhausted. Decontamination happens
    // separately — skipping it is a real choice, so it isn't automatic.
    for (const id of a.survivors || []) {
      const c = state.citizens[id];
      if (!c || c.status === 'dead') continue;
      // Back to what they were doing, not to nothing.
      //
      // This said `idle` for everybody, and a post is not vacated by being
      // walked away from: `job` and the room's `staff` roster both survive an
      // expedition, so somebody who held a bench came home still holding it and
      // never worked again. `roomCapability` counts only `working` and
      // `training`, so the room produced nothing, and `autoAssign`'s pool is
      // people with no job — it could not refill a seat that was taken. Nothing
      // in the game ever moved them back.
      //
      // Measured across five 400-day campaigns: a project sat with its progress
      // frozen on 283 days of 2000, the worst run 95 unbroken days on seed 4660
      // — Decontamination Protocols three points from finished, in a laboratory
      // whose one technician was a soldier standing idle in it since his last
      // run. It is not only labs. The same silo had a Generator Hall held the
      // same way, which is where its brownouts came from.
      //
      // The squad half is the same line. `sq.assignment` is set to 'garrison'
      // ten lines up, so a returning squad is back on watch, and watch is
      // `training` — the status `SQUAD_MEMBER` gives them when they enlist and
      // the one `sprites.js:onDuty` reads to draw them as the silo's guard.
      // Sent to `idle` instead, the whole garrison came home off duty.
      c.status = c.job && state.silo.rooms[c.job.roomId] ? 'working'
        : c.squadId != null && state.military.squads[c.squadId] ? 'training'
          : 'idle';
      c.radiation = clamp(c.radiation + (a.radiation || 0), 0, BAL.citizens.radiation.max);
      c.history.push({ day: state.clock.day, text: `Came back from the ${exp.band} run.` });
      if (!c.traits.includes('veteran') && (state.stats.expeditionsReturned || 0) > 0) {
        c.traits = [...c.traits, 'veteran'];
      }
      // Suits wear from the time outside.
      const gid = c.gear?.suit;
      if (gid && state.military.gear[gid]) {
        state.military.gear[gid].integrity = clamp(a.suitIntegrity ?? 100, 0, BAL.gear.suit.integrityMax);
      }
    }

    for (const recruit of home ? a.recruits || [] : []) {
      state.citizens[recruit.id] = recruit;
      state.citizenIds.push(recruit.id);
      state.stats.peakPopulation = Math.max(state.stats.peakPopulation, state.citizenIds.length);
    }

    // ---- Commendations --------------------------------------------------
    //
    // Minted here because this is the only place that knows all three facts at
    // once: which band they went to, who came back, and who did not. Doing it
    // in the day loop would mean re-deriving a resolved expedition's casualty
    // list from the roster, which is exactly the sort of second source of
    // truth that goes stale.
    //
    // The frontier moves first and the award is read against the value from
    // *before* the move, or the first Scar run would be measured against a
    // frontier it had just set and every run would pay for ever.
    if (state.doctrine) {
      const earned = commendationsFor(state, { band: exp.band, casualties: a.casualties || [] });
      // The frontier advances only if somebody actually came back.
      //
      // This ran unconditionally, and the field is documented — in its own
      // helper and in the commit that introduced it — as "the deepest tier
      // this silo has ever *come back from*". A party annihilated on the Scar
      // therefore set the frontier to 4 and permanently closed every band
      // below it as an earning route: measured, a later clean run to the deep,
      // the mid waste or the near ruins was worth 0 commendations for the rest
      // of the campaign, with nothing in the panel explaining why. One
      // over-reach that killed a squad also switched off the whole talent
      // tree.
      //
      // Survivors rather than "nobody lost", because the two rules answer
      // different questions: the award asks whether the run went well, and the
      // frontier asks where the silo has been. Coming home from the Scar
      // having buried two people is still having been to the Scar.
      if ((a.survivors || []).length) {
        state.doctrine.frontier = frontierAfter(state, exp.band);
      }
      if (earned > 0) {
        state.doctrine.points += earned;
        state.doctrine.earned += earned;
        pushLog(state, {
          kind: 'plain',
          text: `The ${exp.band} party came back whole. ${earned} commendation${earned === 1 ? '' : 's'}.`,
        });
      }
    }

    state.stats.expeditionsReturned = (state.stats.expeditionsReturned || 0) + 1;
    // Two squads back on the same day queue together rather than one erasing
    // the other.
    //
    // This assigned, and `DECON` is the only thing besides a crewed Clinic
    // that removes a dose — so the first squad home simply never got a decon
    // prompt and carried its radiation indefinitely. It was always possible;
    // conquest made it ordinary, because the breach gate demands two crewed
    // squads and every conquest run is on the same six-day band, so two
    // squads sent together come back together.
    //
    // Merging keeps the single-slot shape the airlock panel draws, and the
    // filter cost already scales with `members.length`. `radiation` is
    // display only — the reducer below works off each citizen's own dose — so
    // the worse of the two readings is the honest one to show.
    const back = a.survivors || [];
    const prior = state.pendingDecon;
    state.pendingDecon = prior
      ? {
          squadId: prior.squadId,
          members: [...new Set([...(prior.members || []), ...back])],
          radiation: Math.max(prior.radiation || 0, a.radiation || 0),
        }
      : { squadId: exp.squadId, members: back, radiation: a.radiation || 0 };

    const name = sq?.name || 'The squad';
    const lost = (a.casualties || []).length;
    pushLog(state, {
      kind: 'expedition',
      text:
        lost === 0
          ? `${name} is back through the airlock. All ${(a.survivors || []).length} of them, carrying a dose of ${Math.round(a.radiation || 0)}.`
          : `${name} is back. ${lost} did not return.`,
      data: { expeditionId: exp.id },
    });
    emit('expedition-return', { expedition: exp, report: a });
  },

  DECON(state, a) {
    const D = BAL.expedition.decon;
    const caps = state.caps || BAL.resources.baseCaps;
    if (a.skip) {
      // Skipping decon pushes the squad's dose into the silo at large.
      const spread = (a.radiation || 0) * D.skipRadSpreadFraction;
      for (const id of state.citizenIds) {
        const c = state.citizens[id];
        if (!c || c.status === 'dead') continue;
        c.radiation = clamp(c.radiation + spread / 12, 0, BAL.citizens.radiation.max);
      }
      state.order.value = clamp(state.order.value + D.skipOrderPenalty, BAL.order.min, BAL.order.max);
      pushLog(state, {
        kind: 'rad',
        text: 'Decontamination was skipped. The dose is in the silo now, spread thin across everybody.',
      });
    } else {
      const cost = D.filtersPerMember * (a.members?.length || 0);
      state.resources.filters = clamp((state.resources.filters || 0) - cost, 0, caps.filters ?? Infinity);
      for (const id of a.members || []) {
        const c = state.citizens[id];
        if (c) c.radiation = clamp(c.radiation * deconLeaves(state), 0, BAL.citizens.radiation.max);
      }
      pushLog(state, {
        kind: 'plain',
        text: `Decontamination complete. ${cost} filters spent.`,
      });
    }
    state.pendingDecon = null;
  },

  /**
   * The player has seen where somebody died, so the mark comes off the
   * cross-section.
   *
   * Recorded on the citizen rather than in a list of dismissed ids, because
   * the citizen record is already the thing that outlives them and already
   * carries `deathTick` and `deathFloor`. Nothing has to prune it and nothing
   * can leak.
   */
  DEATH_ACKNOWLEDGE(state, a) {
    const c = state.citizens[a.id];
    if (c && c.status === 'dead') c.deathSeen = true;
  },

  MAP_REVEAL(state, a) {
    state.map.discovered = [...new Set([...(state.map.discovered || []), a.band])];
  },

  SILO_DISCOVER(state, a) {
    const silo = state.world.silos[a.siloId];
    if (!silo) return;
    silo.known = true;
    if (a.contact && silo.contact === 'none') silo.contact = a.contact;
    pushLog(state, { kind: 'radio', text: `${silo.name} is on the board.` });
  },

  SILO_REPUTATION(state, a) {
    const silo = state.world.silos[a.siloId];
    if (!silo) return;
    silo.reputation = clamp(silo.reputation + a.amount, -100, 100);
  },
};

// ---------------------------------------------------------------- world ---

const worldReducers = {
  WORLD_PATCH(state, a) {
    for (const p of a.patches) {
      const silo = state.world.silos[p.id];
      if (!silo) continue;
      for (const [k, v] of Object.entries(p)) {
        if (k === 'id') continue;
        if (k === 'power') silo.power = { ...silo.power, ...v };
        else silo[k] = v;
      }
    }
  },

  SILO_PATCH(state, a) {
    const silo = state.world.silos[a.siloId];
    if (!silo) return;
    const { contact, ...rest } = a.patch;
    Object.assign(silo, rest);
    // A silo you hold stays held whatever is said on the radio. Only a revolt or
    // a collapse ends that.
    if (contact !== undefined && (silo.contact !== 'satellite' || contact === 'none')) silo.contact = contact;
  },

  SILO_TREATY(state, a) {
    const silo = state.world.silos[a.siloId];
    if (!silo) return;
    silo.treaties ??= [];
    // Yours unless it says otherwise: a peace with you must not also end the
    // war they are fighting with somebody else.
    const party = a.with ?? a.treaty?.with ?? PLAYER_SILO_ID;
    const theirs = (t) => (t.with ?? PLAYER_SILO_ID) !== party;
    if (a.removeAll) silo.treaties = silo.treaties.filter(theirs);
    if (a.remove) silo.treaties = silo.treaties.filter((t) => t.kind !== a.remove || theirs(t));
    if (a.add && a.treaty) {
      silo.treaties = silo.treaties.filter((t) => t.kind !== a.treaty.kind || theirs(t));
      silo.treaties.push(a.treaty);
    }
  },

  /**
   * Silos remember. Entries decay but never vanish — the floor keeps a
   * fraction of the original weight forever (spec §12.2).
   */
  SILO_MEMORY(state, a) {
    const silo = state.world.silos[a.siloId];
    if (!silo) return;
    silo.memory ??= [];
    silo.memory.push({ ...a.entry, original: a.entry.weight });
    if (silo.memory.length > 40) silo.memory.shift();
  },

  MEMORY_DECAY(state, a) {
    const floor = BAL.diplomacy.memoryFloorFraction;
    for (const silo of Object.values(state.world.silos)) {
      for (const m of silo.memory || []) {
        const min = (m.original ?? m.weight) * floor;
        if (m.weight > 0) m.weight = Math.max(min, m.weight - a.rate);
        else if (m.weight < 0) m.weight = Math.min(min, m.weight + a.rate);
      }
    }
  },

  WORLD_WAR(state, a) {
    const A = state.world.silos[a.a];
    const B = state.world.silos[a.b];
    if (!A || !B) return;
    A.treaties = [...(A.treaties || []), { kind: 'war', with: B.id, since: a.at }];
    B.treaties = [...(B.treaties || []), { kind: 'war', with: A.id, since: a.at }];
  },

  TRANSMISSION(state, a) {
    state.world.transmissions.unshift(a.transmission);
    if (state.world.transmissions.length > 60) state.world.transmissions.pop();
    if (a.transmission.text) {
      pushLog(state, { kind: 'radio', text: a.transmission.text });
    }
  },

  WORLD_EVENT_QUEUE(state, a) {
    state.world.pending ??= [];
    state.world.pending.push(a.event);
  },

  WORLD_EVENT_RESOLVE(state, a) {
    state.world.pending = (state.world.pending || []).filter((e) => e !== a.event);
  },

  DIPLO_TICK(state, a) {
    state.world.lastDiploDay = a.day;
  },

  RADIO_TIER(state, a) {
    state.world.radioTier = Math.max(state.world.radioTier || 0, a.tier);
  },

  /** Everyone hears about it. Used for treaty-breaking and declarations. */
  BROADCAST_REPUTATION(state, a) {
    const except = new Set(a.except || []);
    for (const silo of Object.values(state.world.silos)) {
      if (except.has(silo.id) || !silo.known) continue;
      silo.reputation = clamp(silo.reputation + a.amount, -100, 100);
    }
    if (a.reason) {
      pushLog(state, {
        kind: 'diplomacy',
        text: `Word got round about ${a.reason}. Every silo that can hear you thinks a little less of Silo 12.`,
      });
    }
  },

  SATELLITE_ADD(state, a) {
    // Idempotent. A second entry for the same silo is not a bigger empire: it
    // pays that silo's yield twice, charges Order per array length, breaks the
    // `i < garrisons` assignment in world.js, is never ticked because
    // SATELLITE_TICK `.find()`s only the first — and inflates the count the
    // Dominion ending is decided on.
    if (state.world.satellites.some((x) => x.siloId === a.siloId)) return;
    state.world.satellites.push({ siloId: a.siloId, since: state.clock.day, order: BAL.conquest.conqueredStartOrder });
    const silo = state.world.silos[a.siloId];
    if (silo) {
      silo.contact = 'satellite';
      silo.status = 'satellite';
    }
    pushLog(state, {
      kind: 'diplomacy',
      text: `${silo?.name || 'The silo'} is yours. Its people are not, and will not be for a long time.`,
    });
  },

  SATELLITE_TICK(state, a) {
    // Occupied populations warm up slowly, and only if you keep a garrison —
    // which the caller decides, per satellite. This used to warm every one of
    // them unconditionally by a hardcoded 0.6, so satellite order climbed to
    // a hundred no matter what the player did, SATELLITE_REVOLT was never
    // dispatched by anything, and holding a silo was pure profit forever.
    for (const { siloId, amount } of a.shifts || []) {
      const sat = state.world.satellites.find((s) => s.siloId === siloId);
      if (sat) sat.order = clamp(sat.order + amount, 0, 100);
    }
  },

  SATELLITE_REVOLT(state, a) {
    state.world.satellites = state.world.satellites.filter((s) => s.siloId !== a.siloId);
    const silo = state.world.silos[a.siloId];
    // Two ways to lose a holding, and they are not the same event. A revolt
    // leaves a hostile neighbour that remembers you; a collapse leaves
    // nothing. `collapseSilo` passes `cause: 'collapse'` and patches the silo
    // itself, so the hostile/struggling writes below would fight it — and
    // "they have thrown out your garrison" is the wrong sentence for a silo
    // that has stopped transmitting.
    const collapsed = a.cause === 'collapse';
    if (silo) {
      if (!collapsed) {
        silo.contact = 'hostile';
        silo.status = 'struggling';
        silo.reputation = -100;
      }
      // The conquest ladder goes back to the bottom either way. Without this
      // the silo keeps `stage: 'held'` for ever: the radio panel reads
      // "Already taken.", the launch gate says a run is fine, and every squad
      // sent spends a supply load resolving a stage that has no branch — a
      // permanent no-op the player can repeat indefinitely. Taking a silo back
      // is a fresh conquest, and it should be.
      silo.conquest = { stage: null, scoutRuns: 0, undermined: false, defenseMult: 1 };
    }
    pushLog(state, {
      kind: 'alert',
      text: collapsed
        ? `${silo?.name || 'A satellite'} has gone quiet with your garrison inside it. It is not yours any more; it is not anybody's.`
        : `${silo?.name || 'A satellite'} has thrown out your garrison. Everything you spent taking it is gone.`,
    });
  },

  PENDING_RAID(state, a) {
    // Never overwrite a raid that has not landed yet. Two events maturing on
    // the same day used to show the player two alerts and resolve one, which
    // is the exact "the alert went up and nothing happened" failure the raid
    // module exists to remove. The one already at the door keeps its place,
    // and until it has been counted a stronger second one is folded into it.
    const waiting = state.world.pendingRaid;
    if (waiting) {
      // A scripted party being counted: sim/rivals.js has sized it to the silo,
      // and the day's warning starts from now.
      if (a.count && !waiting.count) {
        Object.assign(waiting, { siloId: a.siloId, strength: a.strength, count: a.count, arms: a.arms, day: state.clock.day });
      } else if (!waiting.count) waiting.strength = Math.max(waiting.strength, a.strength);
      return;
    }
    // Read by `sim/raid.js`, which resolves it a day later. An announced raid
    // also says how many are coming; a scripted one only how strong they are.
    state.world.pendingRaid = { siloId: a.siloId, strength: a.strength, day: state.clock.day };
    if (a.count) Object.assign(state.world.pendingRaid, { count: a.count, arms: a.arms });
    // An announced one already has the bar across the top. This one is counted
    // tomorrow and comes the day after.
    if (!a.count) emit('alert', { kind: 'warn', glyph: '⚑', text: 'Raiders will be here in two days' });
  },

  RAID_RESOLVED(state) {
    state.world.pendingRaid = null;
  },

  CONQUEST_PATCH(state, a) {
    const silo = state.world.silos[a.siloId];
    if (!silo) return;
    silo.conquest = { ...(silo.conquest || { stage: 'scout', scoutRuns: 0, undermined: false, defenseMult: 1 }), ...a.patch };
  },
};

// -------------------------------------------------------------- people ---

const peopleReducers = {
  /** Into holding: off the post, out of the squad, kit back on the rack. */
  CITIZEN_IMPRISON(state, a) {
    const c = state.citizens[a.id];
    if (!c || c.status === 'dead') return;
    releaseCitizen(state, c);
    c.status = 'imprisoned';
    c.releaseDay = a.untilDay;
    if (a.text) c.history.push({ day: state.clock.day, text: a.text });
  },

  CITIZEN_RELEASE(state, a) {
    const c = state.citizens[a.id];
    if (!c || c.status !== 'imprisoned') return;
    c.status = 'idle';
    c.releaseDay = null;
    c.history.push({ day: state.clock.day, text: 'Let out of holding.' });
  },

  /** Keep somebody at the top of the roster. */
  CITIZEN_PIN(state, a) {
    const c = state.citizens[a.id];
    if (c) c.pinned = !!a.on;
  },
};

// ------------------------------------------------- incidents and the road ---

const incidentReducers = {
  /**
   * Remember when this one came round, so it is not dealt again too soon.
   * `later` is the thing it was waiting as, if it was a follow-up.
   */
  INCIDENT_SEEN(state, a) {
    state.incidents.last[a.id] = state.clock.day;
    if (a.later) state.incidents.later = state.incidents.later.filter((x) => x !== a.later);
  },
  LATER_ADD(state, a) {
    state.incidents.later.push(a.item);
  },
  LATER_SET(state, a) {
    state.incidents.later = a.later;
  },
  /** What the player told a squad outside to do on one day of its run. */
  EXPEDITION_CHOICE(state, a) {
    const exp = state.expeditions.active.find((e) => e.id === a.id);
    if (exp) exp.choices = { ...(exp.choices || {}), [a.day]: a.choice };
  },
};

// ------------------------------------------------------ rivals, sorties ---

const rivalReducers = {
  /** The attack being planned, the league table, the tithe. See sim/rivals.js. */
  RIVALS_PATCH(state, a) {
    state.rivals = { ...(state.rivals || {}), ...a.patch };
    if (a.alert) emit('alert', a.alert);
  },

  /** A war between two other silos is over. */
  WORLD_PEACE(state, a) {
    for (const [x, y] of [[a.a, a.b], [a.b, a.a]]) {
      const silo = state.world.silos[x];
      if (silo) silo.treaties = (silo.treaties || []).filter((t) => t.kind !== 'war' || t.with !== y);
    }
  },

  /** Targets worth a walk, and the squad that has been sent at one. */
  SORTIES_PATCH(state, a) {
    state.sorties = { ...(state.sorties || {}), ...a.patch };
  },

  /** They are back: the dose they brought with them, and who they have annoyed. */
  SORTIE_DONE(state, a) {
    state.sorties.order = null;
    state.sorties.sent = { ...(state.sorties.sent || {}), [a.squadId]: a.day };
    for (const id of a.members || []) {
      const c = state.citizens[id];
      if (!c || c.status === 'dead') continue;
      c.radiation = clamp(c.radiation + a.dose, 0, BAL.citizens.radiation.max);
      c.history.push({ day: state.clock.day, text: a.text });
    }
    const silo = state.world.silos[a.siloId];
    if (silo && a.heat) silo.heat = (silo.heat || 0) + a.heat;
    if (a.alert) emit('alert', a.alert);
  },
};

// ---------------------------------------------------------------- goals ---

const goalReducers = {
  GOAL_DONE(state, a) {
    state.goals.done[a.id] ??= state.clock.day;
  },
  GOAL_CLAIM(state, a) {
    state.goals.claimed[a.id] ??= state.clock.day;
  },
  GOAL_JOB_ADD(state, a) {
    state.goals.jobs.push(a.job);
    state.goals.nextJob++;
  },
  GOAL_JOB_DONE(state, a) {
    const job = state.goals.jobs.find((j) => j.id === a.id);
    if (job) job.done = state.clock.day;
  },
  GOAL_JOB_CLOSE(state, a) {
    state.goals.jobs = state.goals.jobs.filter((j) => j.id !== a.id);
    state.goals.nextJobDay = state.clock.day + BAL.goals.jobs.gapDays;
    if (a.paid) state.goals.jobsDone++;
  },
  GOAL_GUESTS(state, a) {
    if (a.add) state.goals.guests.push(a.add);
    if (a.done) state.goals.guests = state.goals.guests.filter((g) => g.key !== a.done);
  },
  GOAL_FIGHT(state, a) {
    state.goals.lastFight = { day: a.day, n: a.n };
  },
};

let registered = false;

/** Called once at boot. Later phases add their own reducer files. */
export function registerCoreReducers() {
  if (registered) return;
  registered = true;
  registerReducers({
    ...clockReducers,
    ...resourceReducers,
    ...siloReducers,
    ...cityReducers,
    ...citizenReducers,
    ...orderReducers,
    ...researchReducers,
    ...militaryReducers,
    ...expeditionReducers,
    ...worldReducers,
    ...logReducers,
    ...peopleReducers,
    ...incidentReducers,
    ...rivalReducers,
    ...goalReducers,
  });
}

export default registerCoreReducers;
