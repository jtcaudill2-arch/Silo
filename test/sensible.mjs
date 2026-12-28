/**
 * sensible.mjs: somebody ordinary playing the game. Once a day they press Best
 * spots if it would do much, see to whatever is short, light what they can put
 * people in, start a family, and spend the rest on a door or a better room. No
 * tricks and no looking ahead.
 *
 *   node test/sensible.mjs SEED DAYS     what they did, day by day
 *   PLAY=casual|keen|nobest|nofamily|oneguard|small   other kinds of player
 */
import { createStore } from '../src/core/store.js';
import { registerCoreReducers } from '../src/core/reducers.js';
import { createNewGame } from '../src/core/newgame.js';
import { Game } from '../src/core/game.js';
import { reckon } from '../src/sim/reckon.js';
import { light, open, refit, refitChoices, mend, wake, raise, unpin, pinned, nextLevel, levelCost } from '../src/sim/build.js';
import { advice, easyCouple } from '../src/sim/advice.js';
import { offers, start } from '../src/sim/research.js';
import { darkRooms, roomsOf } from '../src/sim/fixes.js';
import { freePeople } from '../src/sim/people.js';
import { getRoom, ROOMS } from '../src/data/rooms.js';
import { bestTactic, forecast, resolve, settle, squadsHome } from '../src/sim/fights.js';
import { send } from '../src/sim/outside.js';
import { trade, gift, reached } from '../src/sim/rivals.js';
import { waiting, answer } from '../src/sim/questions.js';
import { clear, invite } from '../src/sim/thieves.js';
import { spotsFor, bestSpots } from '../src/sim/spots.js';
import { readyCouples, startFamily, letIn } from '../src/sim/lives.js';

let ready = false;
export function newSilo(opts) {
  if (!ready) { registerCoreReducers(); ready = true; }
  const store = createStore(createNewGame({ now: 0, ...opts }));
  store.silent = true;
  return new Game(store, { auto: false });
}

const PLAY = globalThis.process?.env?.PLAY || '';
/** What the silo is missing altogether, once it has been told about it. */
export function kinds(s) {
  const lit = (t) => roomsOf(s, t).some((x) => x.lit || x.busyUntil > s.clock.cycle), out = [], r = reckon(s);
  for (const [type, ok] of [['barracks', s.shown.squads], ['clinic', s.shown.medicine], ['radio_room', s.met.radio_room && s.clock.day > 6], ['laboratory', s.met.laboratory], ['cafeteria', s.met.cafeteria && s.clock.day > 10], ['armory', s.raids.count > 1]]) if (ok && !lit(type)) out.push(type);
  if (r.meals < r.people * 0.7 && s.clock.day > 14) out.push('cafeteria');
  if (PLAY !== 'oneguard' && roomsOf(s, 'barracks').filter((x) => x.lit).length < 1 + s.clock.day / 25) out.push('barracks');
  return out;
}
const TRADE = { machines: ['recycling', 'generator_hall', 'water_reclaimer', 'armory'], growing: ['cafeteria', 'hydroponics'], fighting: PLAY === 'oneguard' ? ['sheriffs_office'] : ['barracks', 'sheriffs_office'], science: ['laboratory', 'radio_room'], medicine: ['clinic'] };

/** Somebody who does what the orange card says and nothing else: "Show me", then the main button. True if there was something to press. */
export function obey(game, card) {
  const s = game.state, t = card.targets[0], go = (a) => game.choose(a);
  if (!t) return false;
  if (t.door) return !s.silo.digging && go(open(s));
  if (t.floor) return s.silo.floors[t.floor - 1].lodgers ? go(invite(s, t.floor)) || go(clear(s, t.floor)) : go(wake(s, t.floor));
  if (t.button) {
    if (['people', 'squads', 'research', 'world', 'spots'].includes(t.button) && !s.shown[t.button]) return false; // it is not on the screen yet
    const one = t.button === 'research' && !s.research.now && offers(s).find((o) => o.id && !o.why);
    return t.button === 'spots' ? go(bestSpots(s)) : t.button === 'door' ? go(letIn(s)) : !!one && go(start(s, one.id));
  }
  const room = s.silo.rooms[t.room];
  if (room.wrecked) return go(mend(s, room.id));
  const into = Object.keys(ROOMS).find((k) => new RegExp(`(be turned into|Turn the .+ into) (a |an )?${ROOMS[k].name}\\.`).test(card.why));
  if (room.lit && (into || card.id === 'lesson-refit')) return go(refit(s, room.id, into || refitChoices(s, room)[0]));
  if (!room.lit) return go(light(s, room.id));
  if (['family', 'lesson-family'].includes(card.id)) { const two = easyCouple(s) || readyCouples(s)[0]; return !!two && go(startFamily(s, two[0].id, two[1].id)); }
  return go(raise(s, room.id));
}

/** What somebody does when they look at the screen: Best spots, the orange card, then whatever they fancy. At most `most` things. */
export function look(game, most = 3) {
  const s = game.state, did = [];
  const go = (what, a) => { const ok = game.choose(a); if (ok) did.push(what); return ok; };
  const one = () => {
    const plan = spotsFor(s), r = reckon(s), cost = nextLevel(s) ? levelCost(nextLevel(s), s) : Infinity, dark = darkRooms(s), free = freePeople(s).length, scrap = s.stores.scrap;
    if (s.door && go('met a legend', letIn(s))) return true;
    if (PLAY !== 'nobest' && plan.moves.length && (plan.worth >= 4 || Math.min(r.food.net, r.water.net, r.spare) < 0) && go(`best spots (${plan.moves.length})`, bestSpots(s))) return true;
    if (PLAY === 'nobest' && s.lessons.now === 'spots' && !s.stats.spots) return go('best spots', bestSpots(s));
    if (s.shown.research && !s.research.now && roomsOf(s, 'laboratory').some((x) => x.staff.length)) { const o = offers(s).filter((x) => x.id && !x.why).sort((a, b) => a.days - b.days)[0]; if (o && go(`study ${o.id}`, start(s, o.id))) return true; }
    for (const f of s.silo.floors) if (f.open && f.asleep && !f.lodgers && r.freeBeds > 0) return go('wake', wake(s, f.n));
    for (const room of Object.values(s.silo.rooms)) if (room.wrecked && go('mend', mend(s, room.id))) return true;
    if (s.lessons.now === 'food') { const d = darkRooms(s, 'hydroponics')[0]; if (d) return go('light Farm', light(s, d.id)); }
    if (s.lessons.now === 'dig' && !s.silo.digging) return go(`open ${nextLevel(s)}`, open(s));
    for (const [type, net] of [['generator_hall', r.spare - 1], ['water_reclaimer', r.water.net], ['hydroponics', r.food.net]]) if (net < 0 && !roomsOf(s, type).some((x) => x.busyUntil > s.clock.cycle)) {
      const d = darkRooms(s, type)[0]; if (d && go(`light ${getRoom(type).name} ${d.floor}`, light(s, d.id))) return true;
      const up = roomsOf(s, type).filter((x) => x.lit && x.staff.length && raise(s, x.id).ok).sort((a, b) => a.rank - b.rank)[0]; if (up) return go(`raise ${type}`, raise(s, up.id));
      const old = s.clock.day > 8 && [...dark.filter((x) => x.type !== type), ...roomsOf(s, 'storage_depot').filter((x) => x.floor > 3).reverse()][0]; if (old && refit(s, old.id, type).ok) return go(`refit ${type}`, refit(s, old.id, type));
      return false; // saving up for it
    }
    for (const type of kinds(s)) { const d = darkRooms(s, type)[0]; if (d && go(`light ${getRoom(type).name} ${d.floor}`, light(s, d.id))) return true; }
    if (free) { const p = freePeople(s)[0], d = TRADE[p.talent].flatMap((t) => darkRooms(s, t))[0] || dark.find((x) => getRoom(x.type).crew); if (d && go(`light ${getRoom(d.type).name} ${d.floor}`, light(s, d.id))) return true; if (d) { const g = darkRooms(s, 'generator_hall')[0]; if (g && go(`light Generator ${g.floor}`, light(s, g.id))) return true; } }
    if (PLAY !== 'nofamily' && s.lessons.done.beds && s.clock.day > 1 && r.freeBeds > 1 && r.food.net > 0 && r.water.net > 0 && !s.families.length && !(PLAY === 'casual' && s.clock.day % 3)) { const c = readyCouples(s).sort((x, y) => y[0].stars + y[1].stars - x[0].stars - x[1].stars)[0]; if (c) return go(`family ${c[0].firstName} and ${c[1].firstName}`, startFamily(s, c[0].id, c[1].id)); }
    const door = s.lessons.done.dig && !s.silo.digging && nextLevel(s) && PLAY !== 'small' && open(s).ok;
    if (door && (free || r.freeBeds < 8 || dark.filter((x) => getRoom(x.type).crew).length < 3)) return go(`open ${nextLevel(s)}`, open(s));
    const saving = (r.freeBeds < 8 || free) && cost <= r.cap && scrap < cost && scrap > cost * 0.4 && s.lessons.now !== 'rank'; // the door is nearly paid for
    if (!saving && (s.lessons.now === 'rank' || s.clock.day > 5)) {
      const up = [r.freeBeds < 3 ? 'residences' : '', 'recycling', r.spare < 8 ? 'generator_hall' : '', r.food.net < 10 ? 'hydroponics' : '', r.water.net < 10 ? 'water_reclaimer' : '', r.meals < r.people ? 'cafeteria' : '', 'barracks', 'laboratory', 'clinic', cost > r.cap ? 'storage_depot' : ''].flatMap((t) => roomsOf(s, t)).filter((x) => x.lit && (!getRoom(x.type).crew || x.staff.length > 1) && raise(s, x.id).ok).sort((a, b) => a.rank - b.rank)[0];
      if (up) return go(`raise ${up.type}`, raise(s, up.id));
    }
    if (door && scrap > cost * 1.5) return go(`open ${nextLevel(s)}`, open(s));
    return false;
  };
  for (let n = 0; n < most; n++) if (!one()) break;
  return did;
}

export function playMorning(game, { log } = {}) {
  const s = game.state, did = look(game, 4);
  const go = (what, a) => { const ok = game.choose(a); if (ok) did.push(what); return ok; };
  if (waiting(s)) { const n = waiting(s).answers.findIndex((a) => a.ok), a = answer(s, n); if (a.ok) go(`said yes: ${a.say}`, a); }
  const raid = s.raids.coming, home = squadsHome(s);
  if (s.shown.world && home.length && s.raids.count && !raid && (s.raids.next ?? 0) > s.clock.day + 1) go('trip', send(s, [home[0].id], { place: 'near' }));
  for (const f of s.silo.floors) if (f.lodgers) { if (!go('invite', invite(s, f.n))) go('clear', clear(s, f.n)); break; }
  for (const x of reached(s)) if (x.near && !x.taken && s.stores[x.wants] > 150 && x.wants !== 'scrap') { go(`trade ${x.name}`, trade(s, x.id)); break; }
  log?.(did);
  return did;
}

/** The rest of the day, fights and all. Somebody keen looks at the screen every minute. */
export function playDay(game, note, did = []) {
  for (let i = 0; i < 4; i++) {
    game.runParts(1);
    while (game.state.fight) {
      const s = game.state, f = s.fight, t = bestTactic(f.enemy.id), odds = forecast(s, f, t), res = resolve(s, f, t), end = settle(s, f, res);
      note?.(`${f.where} ${f.enemy.id} us ${odds.us} them ${odds.them} ${Math.round(odds.chance * 100)}% ${res.won ? 'WON' : 'LOST'} ${end.lines.map((l) => l.text).join(' ')}`);
      game.choose({ ok: true, actions: end.actions });
    }
    if (i < 3 && !game.state.meta.gameOver && PLAY === 'keen') did.push(...look(game, 2));
  }
  return did;
}

export function line(s) {
  const r = reckon(s), f = (n) => (n >= 0 ? '+' : '') + Math.round(n);
  return `day ${String(s.clock.day).padStart(3)} | ${r.people} people ${r.beds} beds ${freePeople(s).length} free | food ${Math.floor(s.stores.food)} ${f(r.food.net)} water ${Math.floor(s.stores.water)} ${f(r.water.net)} power ${f(r.spare)} scrap ${Math.floor(s.stores.scrap)} ${f(r.scrap.net)} med ${Math.floor(s.stores.medicine)} | cap ${r.cap} levels ${s.silo.floors.filter((x) => x.open).length} lit ${Object.values(s.silo.rooms).filter((x) => x.lit).length}/${Object.keys(s.silo.rooms).length}`;
}

if (process.argv[1]?.endsWith('sensible.mjs')) {
  const seed = Number(process.argv[2] || 1), days = Number(process.argv[3] || 40), game = newSilo({ seed });
  game.log = [];
  for (let d = 0; d < days && !game.state.meta.gameOver; d++) {
    game.learn();
    const card = advice(game.state), n = game.log.length;
    console.log(line(game.state));
    console.log(`      ${card ? `[${card.title ? `NEW ${card.title}: ${card.text} ` : ''}${card.need} ${card.why}]` : '[no card]'} -> ${playMorning(game).join(', ')}`);
    playDay(game, (t) => console.log('      FIGHT', t));
    console.log(`      ${game.log.slice(n).filter((x) => x.kind !== 'star' || x.stars > 3).map((x) => x.text).join(' ')}`);
  }
}
