/**
 * sensible.mjs: somebody ordinary playing the game. Each morning they look at
 * the orange card and do the obvious thing with the rooms it points at, then
 * spend what is left on whatever is short. No tricks and no looking ahead.
 */
import { createStore } from '../src/core/store.js';
import { registerCoreReducers } from '../src/core/reducers.js';
import { createNewGame } from '../src/core/newgame.js';
import { Game } from '../src/core/game.js';
import { reckon, placesIn, inUse } from '../src/sim/reckon.js';
import { light, open, refit, refitChoices, mend, wake, raise, lightCost, nextLevel, levelCost } from '../src/sim/build.js';
import { advice } from '../src/sim/advice.js';
import { offers, start } from '../src/sim/research.js';
import { darkRooms, roomsOf, missed, leastMissed } from '../src/sim/fixes.js';
import { freePeople, bestFor, everybody, canWork } from '../src/sim/people.js';
import { getRoom, ROOMS } from '../src/data/rooms.js';
import { bestTactic, forecast, resolve, settle, squadsHome } from '../src/sim/fights.js';
import { send } from '../src/sim/outside.js';
import { trade, gift, reached } from '../src/sim/rivals.js';
import { waiting, answer } from '../src/sim/questions.js';
import { clear, invite } from '../src/sim/thieves.js';

let ready = false;
export function newSilo(opts) {
  if (!ready) { registerCoreReducers(); ready = true; }
  const store = createStore(createNewGame({ now: 0, ...opts }));
  store.silent = true;
  return new Game(store, { auto: false });
}

/** What the silo most needs more of, by kind of room. */
export function wants(s) {
  const r = reckon(s), out = [];
  if (r.spare < 2) out.push('generator_hall');
  if (r.water.net < 2) out.push('water_reclaimer');
  if (r.food.net < 2) out.push('hydroponics');
  if (r.freeBeds < 3) out.push('residences');
  if (!roomsOf(s, 'barracks').some((x) => x.lit) && s.shown.squads) out.push('barracks');
  if (!roomsOf(s, 'clinic').some((x) => x.lit) && s.shown.medicine) out.push('clinic');
  if (r.scrap.net < 24 + s.clock.day * 3) out.push('recycling'); // digging is slow otherwise
  if (r.meals < r.people && s.shown.mood) out.push('cafeteria');
  if (!roomsOf(s, 'laboratory').some((x) => x.lit) && s.met.laboratory) out.push('laboratory');
  if (s.clock.day > 25 && roomsOf(s, 'barracks').filter((x) => x.lit).length < 1 + s.clock.day / 30) out.push('barracks');
  return out;
}

/** Somebody who does what the orange card says and nothing else: "Show me", then the main button. True if there was something to press. */
export function obey(game, card) {
  const s = game.state, t = card.targets[0], go = (a) => game.choose(a);
  if (!t) return false;
  if (t.door) return !s.silo.digging && go(open(s));
  if (t.floor) return s.silo.floors[t.floor - 1].lodgers ? go(invite(s, t.floor)) || go(clear(s, t.floor)) : go(wake(s, t.floor));
  if (t.button) {
    const one = t.button === 'research' && !s.research.now && offers(s).find((o) => o.id && !o.why);
    return !!one && go(start(s, one.id));
  }
  const room = s.silo.rooms[t.room], def = getRoom(room.type), gaps = def.crew ? placesIn(room) - room.staff.length : 0;
  if (room.wrecked) return go(mend(s, room.id));
  const into = Object.keys(ROOMS).find((k) => new RegExp(`(be turned into|Turn the .+ into) (a |an )?${ROOMS[k].name}\\.`).test(card.why));
  if (room.lit && (into || ['lesson-refit', 'lesson-friends', 'goal-links_3'].includes(card.id))) return go(refit(s, room.id, into || refitChoices(s, room)[0]));
  if (!room.lit) return go(light(s, room.id));
  if (card.id === 'lesson-rank') return go(raise(s, room.id));
  if (!inUse(s, room) || gaps < 1) return false;
  const by = (a, b) => (b.talent === def.talent) - (a.talent === def.talent) || a.id - b.id, who = bestFor(s, def.talent, gaps);
  // With nobody free they go down the list from the top, and stop when a row says something else would go short.
  if (!who.length) for (const p of leastMissed(s, everybody(s).filter((x) => canWork(x) && x.room != null && x.room !== room.id), room.type, by).slice(0, gaps)) { if (who.length && missed(s, p, room.type, who).why) break; who.push(p); }
  return who.length > 0 && go({ ok: true, actions: who.map((p) => ({ type: 'PLACE', who: p.id, room: room.id })) });
}

/** Nobody is free, and this is needed: take two from the Scrapyard. */
function shift(game, type) {
  const s = game.state;
  if (!['hydroponics', 'water_reclaimer', 'generator_hall', 'barracks'].includes(type)) return false;
  const from = roomsOf(s, 'recycling').filter((r) => r.staff.length > 1).at(-1);
  if (!from) return false;
  for (const who of from.staff.slice(0, 2)) game.choose({ ok: true, actions: [{ type: 'UNPLACE', who, own: true }] });
  return true;
}

export function playMorning(game, { log } = {}) {
  const s = game.state, did = [];
  const go = (what, a) => { const ok = game.choose(a); if (ok) did.push(what); return ok; };
  for (let n = 0; n < 12; n++) {
    const free = freePeople(s).length;
    const card = advice(s);
    let moved = false;
    for (const t of card?.targets || []) {
      const room = s.silo.rooms[t.room];
      if (room && !room.lit && getRoom(room.type).crew && !free && !shift(game, room.type)) continue;
      if (room && !room.lit) moved ||= go(`light ${getRoom(room.type).name} ${room.floor}`, light(s, room.id));
      else if (room && inUse(s, room) && getRoom(room.type).crew && room.staff.length < placesIn(room) && free) { game.choose({ ok: true, actions: [{ type: 'FILL', id: room.id }] }); did.push('crew'); moved = true; }
      else if (t.door) moved ||= go(`open ${t.door}`, open(s));
      else if (t.floor && s.silo.floors[t.floor - 1].asleep) moved ||= go('wake', wake(s, t.floor));
      if (moved) break;
    }
    if (!moved && !s.research.now && roomsOf(s, 'laboratory').some((r) => r.staff.length)) {
      const o = offers(s).filter((x) => x.id && !x.why).sort((a, b) => a.days - b.days)[0];
      if (o) moved = go(`study ${o.id}`, start(s, o.id));
    }
    if (!moved) for (const f of s.silo.floors) if (f.open && f.asleep && reckon(s).freeBeds > 0) { moved = go('wake', wake(s, f.n)); break; }
    if (!moved) for (const type of wants(s)) {
      const gap = roomsOf(s, type).find((r) => inUse(s, r) && getRoom(type).crew && r.staff.length < placesIn(r));
      if (gap && (freePeople(s).length || shift(game, type))) { game.choose({ ok: true, actions: [{ type: 'FILL', id: gap.id }] }); if (!did.includes(`crew ${type}`)) { did.push(`crew ${type}`); moved = true; break; } continue; }
      const dark = darkRooms(s, type)[0];
      if (dark && getRoom(type).crew && !freePeople(s).length && !shift(game, type)) continue;
      if (dark) { moved = go(`light ${getRoom(type).name} ${dark.floor}`, light(s, dark.id)); if (moved) break; continue; }
      const up = roomsOf(s, type).find((r) => r.lit && raise(s, r.id).ok);
      if (up) { moved = go(`raise ${type}`, raise(s, up.id)); if (moved) break; }
      const old = s.clock.day >= 10 && roomsOf(s, 'storage_depot').find((r) => !r.busyUntil && roomsOf(s, 'storage_depot').length > 2);
      if (old) { moved = go(`refit ${type}`, refit(s, old.id, type)); if (moved) break; }
    }
    if (!moved && s.stores.scrap > levelCost(nextLevel(s) || 1) && s.lessons.done.dig) moved = go(`open ${nextLevel(s)}`, open(s));
    if (!moved && s.lessons.done.beds) {
      const any = darkRooms(s).filter((r) => ['recycling', 'generator_hall', 'residences'].includes(r.type)).sort((a, b) => lightCost(a) - lightCost(b))[0];
      if (any && (freePeople(s).length > 3 || !getRoom(any.type).crew)) moved = go(`light ${getRoom(any.type).name} ${any.floor}`, light(s, any.id));
    }
    if (!moved) break;
  }
  if (waiting(s)) { const n = waiting(s).answers.findIndex((a) => a.ok), a = answer(s, n); if (a.ok) go(`said yes: ${a.say}`, a); }
  const raid = s.raids.coming, home = squadsHome(s);
  if (s.shown.world && home.length && s.raids.count && !raid && (s.raids.next ?? 0) > s.clock.day + 1) go('trip', send(s, [home[0].id], { place: 'near' }));
  for (const f of s.silo.floors) if (f.lodgers) { if (!go('invite', invite(s, f.n))) go('clear', clear(s, f.n)); break; }
  for (const x of reached(s)) if (x.near && !x.taken && s.stores[x.wants] > 150 && x.wants !== 'scrap') { go(`trade ${x.name}`, trade(s, x.id)); break; }
  log?.(did);
  return did;
}

/** The rest of the day, fights and all. */
export function playDay(game, note) {
  game.startDay();
  for (let i = 0; i < 4; i++) {
    game.runParts(1);
    while (game.state.fight) {
      const s = game.state, f = s.fight, t = bestTactic(f.enemy.id), odds = forecast(s, f, t), res = resolve(s, f, t), end = settle(s, f, res);
      note?.(`${f.where} ${f.enemy.id} us ${odds.us} them ${odds.them} ${Math.round(odds.chance * 100)}% ${res.won ? 'WON' : 'LOST'} ${end.lines.map((l) => l.text).join(' ')}`);
      game.choose({ ok: true, actions: end.actions });
    }
  }
}

export function line(s) {
  const r = reckon(s), f = (n) => (n >= 0 ? '+' : '') + Math.round(n);
  return `day ${String(s.clock.day).padStart(3)} | ${r.people} people ${r.beds} beds ${freePeople(s).length} free | food ${Math.floor(s.stores.food)} ${f(r.food.net)} water ${Math.floor(s.stores.water)} ${f(r.water.net)} power ${f(r.spare)} scrap ${Math.floor(s.stores.scrap)} ${f(r.scrap.net)} med ${Math.floor(s.stores.medicine)} | cap ${r.cap} levels ${s.silo.floors.filter((x) => x.open).length} lit ${Object.values(s.silo.rooms).filter((x) => x.lit).length}/${Object.keys(s.silo.rooms).length}`;
}

if (process.argv[1]?.endsWith('sensible.mjs')) {
  const seed = Number(process.argv[2] || 1), days = Number(process.argv[3] || 40);
  const game = newSilo({ seed });
  for (let d = 0; d < days; d++) {
    const s = game.state;
    game.learn();
    const card = advice(s), rep = s.morning;
    const did = playMorning(game);
    console.log(line(s)); 
    if (d < 26) console.log(`      ${rep?.lesson ? `NEW ${rep.lesson.title}. ` : ''}${card ? `[${card.need} ${card.why}]` : '[no card]'} -> ${did.join(', ')} ${rep?.people?.map((p) => p.text).join(' ') || ''}`);
    playDay(game, (t) => console.log('      FIGHT', t));
  }
}
