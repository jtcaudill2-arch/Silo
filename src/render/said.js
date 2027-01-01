/**
 * said.js: what there is to say about each floor, in as few words as will do.
 * Worked out once for each change to the silo. The signs on the floors and the
 * strip down the side both read it, so they always agree.
 *
 * One entry a floor, {n, name, colour, best, empty, note, wrong}:
 *   best    it is as good as it gets
 *   colour  of the kind of place, as on the strip
 *   note    the one thing worth a sign: {kind, text, icon, face}, or null
 *   wrong   something here wants looking at
 */
import { BAL } from '../config/balance.js';
import { getRoom, titleOf } from '../data/rooms.js';
import { reckon, bedsIn, isBusy } from '../sim/reckon.js';
import { comforts } from '../sim/comfort.js';
import { mendCost } from '../sim/build.js';
import { kept, lampsOn, isLit, isWrecked } from './lit.js';

/** How it is to live somewhere, as a face. */
export const FACES = { Happy: 'mood_happy', Fine: 'mood_fine', Unhappy: 'mood_unhappy' };
/** An open floor with nothing on it, and one that is still shut. */
const BARE = '#8d7f78';
export const SHUT = '#4d4046';

const says = (count, one, many) => `${count} ${count === 1 ? one : many}`;

function noteFor(state, floor, room) {
  if (room && isBusy(state, room)) return { kind: 'work', icon: 'build' };
  if (room && isWrecked(room)) return { kind: 'mend', text: 'Mend', price: mendCost(room), wrong: true };
  if (floor.thief) return { kind: 'thief', text: 'Thief', icon: 'search', wrong: true }; // on an empty floor, or upstairs
  if (!room) return null;
  if (!lampsOn(state, room)) return { kind: 'dark', text: 'No power', icon: 'no_power', wrong: true };
  if (room.type === 'residences') {
    const n = reckon(state).living.get(room.id)?.length || 0, face = n ? FACES[comforts(state).homes.get(room.id)?.word] : null; // nobody lives there, so nobody is unhappy with it
    return { kind: 'homes', text: `${n} of ${bedsIn(room)}`, face };
  }
  if (room.floor === 1) { const n = reckon(state).homeless.length; return n ? { kind: 'beds', text: `${says(n, 'needs', 'need')} a bed`, icon: 'bed' } : null; }
  if (isLit(state, room)) return null;
  return room.staff.some((id) => state.people[id]?.out) ? { kind: 'out', text: 'Out' } : { kind: 'crew', text: 'Nobody here', icon: 'no_crew' };
}

export const said = kept((state) => state.silo.floors.map((floor) => {
  const { n } = floor, room = state.silo.rooms[n];
  if (!floor.open) { // shut, or being cut open with something to go on it
    const dig = state.silo.digging, def = dig?.floor === n ? getRoom(dig.to) : null;
    return { n, name: def?.name || '', colour: def?.color || SHUT, shut: true, note: null };
  }
  const def = getRoom(room?.type), note = noteFor(state, floor, room), busy = room && isBusy(state, room);
  return {
    n, name: !room ? '' : busy && room.fresh ? def.name : titleOf(room), colour: def?.color || BARE, best: room?.rank === BAL.silo.ranks && n > 1, empty: !room,
    note, wrong: !!note?.wrong, unlit: note?.kind === 'dark' || note?.kind === 'mend', busy: !!busy,
  };
}));
