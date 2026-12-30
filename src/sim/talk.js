/**
 * talk.js: what people say about the world outside and what came of it: where
 * they are from, the last raid, whoever is out there, what a squad brought home.
 * Nothing is stored, and every line is true of the silo as it is. The page of a
 * person and the bubble over them mix a few of these into the rest of their
 * thoughts, so there are few of them, and each is about something that was seen.
 *
 *   says(state, p)    a list of lines, often empty. For anybody from three years up
 */
import { SILOS, theSilo } from '../data/silos.js';
import { theRoom } from '../data/rooms.js';
import { reckon } from './reckon.js';
import { isChild, partnerOf, parentsOf, childrenOf } from './people.js';
import { gearOf } from './gear.js';
import { guarded } from './thieves.js';
import { lineRuns } from './guests.js';

/** What it was like where they lived before, in one breath: one says the one thing, and the next the other. */
const BEFORE = {
  6: ['Nobody in Selby ever locks a door. I still forget to.', 'Selby has too much pie. I did not know you could miss that.'],
  17: ['Hollis has two mayors, and neither of them ever listened to me.', 'I lived on the hungry side of Hollis. You should see me eat here.'],
  4: ['In Brackwater the floor was always wet. I still look down when I walk.', 'My old bed is under water by now. This one creaks, and I love it.'],
  18: ['In Quill they asked me why I was leaving, and wrote the answer down.', 'In Quill every question had three answers. Here somebody just says yes.'],
  19: ['It is so quiet here. In Ferrous you can hear the hammers in bed.', 'My hands were black for twenty years. Look at them now.'],
  8: ['In Verrick somebody was always listening. Here I can talk in the stairs.', 'Verrick sold my secrets twice. They were not even good ones.'],
  2: ['In Meridian they promised me a window. I waited nine years.', 'In Meridian everything was going to be better on Monday.'],
  11: ['In Ninefold we voted about supper. We ate at midnight.', 'It took Ninefold nine days to let me go. Five were for it, four against.'],
  10: ['In Tallow it was my turn to go up. I came here instead.', 'In Tallow they said the stair was a test. Here it is only a stair.'],
  3: ['In Kelvin there was always somebody cleverer than me to do it.', 'In Kelvin nobody locks up at night. That is how I got out.'],
  14: ['In Drift I slept under the sky. I miss the wind. I do not miss the rain.', 'In Drift we had stars for a ceiling. The lamps here come close.'],
  15: ['In Pell we got up at five. I still do, but now I like it.', 'Nobody salutes here. My arm still goes up by itself.'],
  16: ['Nobody opened a door to me but Gallow Deep, until you did.', 'Gallow Deep keeps a list of the doors that stayed shut. Yours is crossed out.'],
  9: ['The Registry has my name in a book. I hope they have crossed it out.', 'In the Registry it took a form to borrow a spoon.'],
  5: ['I was on the list of the Anvil. I never found out what I owed.', 'In the Anvil you knocked first and asked after. It is nicer the other way round.'],
};

const felt = (state, text) => state.moods.some((m) => m.text === text);

export function says(state, p) {
  const out = [], child = isChild(p), home = state.silo.rooms[p.home], near = home ? reckon(state).reaching(home.floor) : {}, m = p.came && state.silos[p.came];

  if (m) {
    const old = theSilo(p.came);
    out.push(child ? `I used to live in ${old}. It is further than you think.` : BEFORE[p.came][p.id % 2]);
    if (m.robbed > p.joined) out.push(`Our squad was in ${old}. I know people there.`);
    if (lineRuns(state, p.came)) out.push(`The train goes to ${old} now. I could wave to somebody.`);
  }

  // Whoever is out there is somebody's.
  const away = [partnerOf(state, p), ...parentsOf(state, p), ...childrenOf(state, p)].find((x) => x?.out);
  if (away) out.push(`I wish ${away.firstName} was home already.`);

  const { raids } = state, fought = raids.count > 0 && !raids.coming, squad = state.silo.rooms[p.room]?.type === 'barracks';
  if (fought && felt(state, 'Raiders beaten')) out.push(squad ? 'They ran. I have never seen anybody run like that.' : child ? 'They ran away. I heard it from the stair.' : 'They did not get in. I slept right through it, and I am not proud.');
  else if (fought && felt(state, 'Raiders got in')) out.push(squad ? 'I keep thinking about the door. We need more up there.' : child ? 'I hid under the bed. It is quite nice under there.' : 'They walked right past me on the stair.');
  const broken = state.silo.rooms[p.last ?? p.room];
  if (broken?.wrecked && !child) out.push(`They broke everything at ${theRoom(broken)}. I want it back.`);

  if (felt(state, 'What the squad brought home')) out.push('Did you see what they brought home?');
  if (felt(state, 'The first train')) out.push('I had never seen a train. It has lamps.');
  if (state.won.dogs && (p.id * 7 + state.clock.day) % 13 === 0) out.push(child ? 'The smallest dog likes me best. Ask anybody.' : 'One of the dogs followed me all day.');
  if (near.pool) out.push(child ? 'I can hold my breath longer than anybody.' : 'I was in the Pool before breakfast.');
  if (near.orchard) out.push(child ? 'I climbed the second tree from the left.' : 'You can smell the apples from our door.');
  if (home && state.silo.floors.some((f) => f.thief)) { if (!guarded(state, home.floor)) out.push('Something of mine went missing in the night.'); } else if (home && guarded(state, home.floor) && !child) out.push('I sleep better with a Sheriff on the stair.');
  if (squad && !child) { const { gun, wear } = gearOf(state, p.room); if (wear === 'armor') out.push('The armor itches. I am not taking it off.'); else if (gun) out.push('They gave us better ones. I clean mine twice a day.'); }
  return out;
}
/** For the tests: nobody comes from a silo there is nothing to say about. */
export const everywhere = SILOS.every((s) => BEFORE[s.id]?.length === 2);
