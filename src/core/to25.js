/**
 * to25.js: a silo from before people had stars. Nobody is worse off for it:
 * everybody is given stars for the days they have lived here and goes to their
 * best spot once, and whoever makes food, water, power or scrap is given more
 * of them until the silo has at least what it had. It uses no luck.
 */
import { BAL } from '../config/balance.js';
import { getRoom } from '../data/rooms.js';
import { RESEARCH } from '../data/research.js';
import { aimOf } from '../data/legends.js';
import { reckon, placesIn } from '../sim/reckon.js';
import { isChild } from '../sim/people.js';
import { bestSpots, comeOver } from '../sim/spots.js';
import { squads, strengthOf, ourSide } from '../sim/fights.js';
import { forgive } from '../sim/raids.js';
import { nextLevel, levelCost } from '../sim/build.js';
import { apply } from './reducers.js';

const W = BAL.work;
const all = (s) => Object.values(s.people);
const roomOf = (s, p) => s.silo.rooms[p.room];
const crew = (s, type) => all(s).filter((p) => roomOf(s, p)?.type === type && !p.legend);
/** The state has been changed by hand: whatever was reckoned from it is out of date. */
const again = (s) => { s.rev = (s.rev || 0) + 1; };

/** What was new for a person in this version, for `days` of practice: at most four stars, and nearly none for a child. */
export function practised(p, days) {
  let left = isChild(p) ? 0 : days, stars = 1;
  while (stars < 4 && left >= W.starDays[stars - 1]) left -= W.starDays[stars++ - 1];
  return { stars, learned: Math.min(Math.floor(left * 4) / 4, W.starDays[stars - 1] - 0.5) };
}

/**
 * What the Scrapyards made in a day by the old rules: 12 a person, half as much
 * again in the right trade, 12 more beside a Generator, and 12 a bay for each rank.
 */
export function oldScrap(s) {
  const rooms = Object.values(s.silo.rooms), each = 12 + s.research.done.reduce((n, id) => n + (RESEARCH[id]?.more?.recycling || 0), 0);
  const beside = (r) => rooms.some((o) => o.type === 'generator_hall' && o.floor === r.floor && o.lit && o.staff.length && (o.slot + o.width === r.slot || r.slot + r.width === o.slot));
  return rooms.filter((r) => r.type === 'recycling' && r.lit && !r.wrecked).reduce((sum, r) => {
    const who = r.staff.map((id) => s.people[id]).filter((p) => p && !p.hurt && !p.out).slice(0, 2 * r.width);
    return sum + (who.length ? who.reduce((n, p) => n + (p.talent === 'machines' ? 1.5 : 1), 0) + (beside(r) ? 1 : 0) + r.width * ((r.rank || 1) - 1) : 0) * each;
  }, 0);
}

/** Born here. Their page forgets it once it is full, but whoever is just as old as the days they have been here was. A year was 24 days. */
const bornHere = (p, day) => /^Born/.test(p.history?.[0]?.text || '') || (p.joined > 1 && Math.abs(p.age * 24 - (day - p.joined)) < 1.5);

/** Homes and Store Rooms need nobody and no power now, so every one behind an open door is lit. */
export function lightHomes(s) {
  for (const room of Object.values(s.silo.rooms)) {
    const floor = s.silo.floors[room.floor - 1];
    if (!getRoom(room.type).crew && floor.open && !floor.lodgers && !room.wrecked) Object.assign(room, { lit: true, thief: null });
  }
  again(s);
}

/** Everybody where they do most good, and then stars until no less is made than was. `scrap`: what a day brought in. */
export function standFirm(s, scrap) {
  // Whoever works in a Scrapyard has learned it. By their old trade Best spots would send them all away.
  for (const p of crew(s, 'recycling')) if (!isChild(p)) p.talent = 'machines';
  again(s);
  apply(s, bestSpots(s).actions.filter((a) => a.type !== 'STAT')); // the player has not pressed it yet
  again(s);

  for (let i = 0; i < 80; i++) {
    const r = reckon(s), type = r.spare < 0 ? 'generator_hall' : r.water.net < 0 ? 'water_reclaimer' : r.food.net < 0 ? 'hydroponics' : null;
    if (!type || ![4, 5].some((top) => better(crew(s, type).filter((p) => top < 5 || !p.born), getRoom(type).talent, top))) break; // the fifth star of somebody born here has to be earned
    again(s);
  }

  // And enough scrap for the next door in three days. Five stars only if four will not do, and never
  // for somebody born here: that has to be earned.
  const door = nextLevel(s) ? levelCost(nextLevel(s), s) : 0, want = Math.max(scrap, door / 3);
  const yards = () => crew(s, 'recycling').filter((p) => !p.born);
  for (const top of [4, 5]) while (reckon(s).scrap.net < want && better(yards(), 'machines', top)) again(s);
  for (let i = 0; i < 12 && reckon(s).scrap.net < scrap; i++) {
    const yard = Object.values(s.silo.rooms).find((r) => r.type === 'recycling' && r.lit && !r.wrecked && r.staff.length < placesIn(r));
    const more = yard ? comeOver(s, yard).filter((p) => !p.born && !p.legend).slice(0, placesIn(yard) - yard.staff.length) : [];
    if (!more.length) break;
    apply(s, more.flatMap((p) => [{ type: 'UNPLACE', who: p.id }, { type: 'PLACE', who: p.id, room: yard.id }]));
    for (const p of more) Object.assign(s.people[p.id], { talent: 'machines', stars: 5, learned: 0 });
    again(s);
  }
}

/** One more star for whoever has the fewest. Those out of their trade have picked it up by doing it. */
function better(who, talent, top) {
  const p = who.filter((x) => x.talent !== talent || x.stars < top).sort((a, b) => (b.talent === talent) - (a.talent === talent) || a.stars - b.stars || a.id - b.id)[0];
  if (!p) return false;
  if (p.talent !== talent) Object.assign(p, { talent, stars: Math.max(1, Math.min(p.stars, 2)) }); else p.stars++;
  p.learned = 0;
  return true;
}

/** Scrap for the first door, and somebody to aim for. The screen says what is new, once. */
export function welcome(s) {
  const found = Math.max(0, Math.min(Math.max(BAL.stores.found, nextLevel(s) ? levelCost(nextLevel(s), s) : 0), Math.floor(reckon(s).cap - s.stores.scrap)));
  s.stores.scrap += found;
  s.goal = { now: null };
  s.goal.now = aimOf(s)?.id ?? null;
  s.flags.news25 = found || true;
  if (s.lessons.done.beds || s.clock.day > 3) s.lessons.done.family ??= s.clock.day; // the sheet has just said it, so the Homes offer it at once
}

/** Schema 24 to 25. */
export function to25(s) {
  const scrap = oldScrap(s), { day } = s.clock;
  s.meta.schemaVersion = 25;
  if (s.wait === 'morning') s.wait = null; // days run on: nothing else would ever start the clock again
  delete s.morning;
  delete s.settings.stopMornings;
  s.families = [];
  s.door = null;
  s.diary = (s.diary || []).map((d) => ({ day: d.day, news: [...(d.lines || []), ...(d.people || [])].map((text) => ({ kind: '', tone: '', text, who: [] })) }));

  const up = (p) => Object.keys(p?.bonds || {}).filter((id) => p.bonds[id] === 'parent').map(Number);
  for (const p of all(s)) {
    p.kin = [...up(p), ...up(p).flatMap((id) => up(s.people[id]))];
    const days = Math.max(0, day - Math.max(1, p.joined || 1)), born = bornHere(p, day);
    Object.assign(p, practised(p, getRoom(roomOf(s, p)?.type)?.talent === p.talent ? days : days / 2), { pin: false, home: 0, after: null, born, legend: null });
  }
  const born = all(s).filter((p) => p.born);
  s.stats = { spots: 0, families: born.length, grown: 0, raised: born.filter((p) => !isChild(p)).length, healed: 0, happyDays: 0, ...s.stats };

  for (const room of Object.values(s.silo.rooms)) delete room.want;
  lightHomes(s);
  for (const room of Object.values(s.silo.rooms)) for (const id of room.staff.slice(placesIn(room))) apply(s, [{ type: 'UNPLACE', who: id }]); // small rooms need fewer now
  again(s);

  for (const id of ['crew', 'friends']) { delete s.lessons.done[id]; if (s.lessons.now === id) s.lessons.now = null; }
  s.shown.spots = true;
  standFirm(s, scrap);
  s.raids.before = forgive(s.raids.won, strengthOf(s, squads(s)).strength / BAL.difficulty[s.meta.difficulty].raid); // raiders are far stronger by the new numbers: the next are no more than the squads can meet
  if (s.fight) { again(s); s.fight.enemy.strength = Math.min(s.fight.enemy.strength, Math.round(ourSide(s).strength * BAL.raids.carried)); } // our people count for a little less at first, and nobody should lose a fight by updating
  welcome(s);
  return s;
}
