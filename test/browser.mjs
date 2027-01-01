/**
 * browser.mjs: the game on a phone, played with a finger. A new silo from the
 * title into its third day, and then every thing a player can do, each in a
 * silo of an age where it can be done.
 *
 *   node test/browser.mjs                everything
 *   node test/browser.mjs --only=first   one part of it, or several: --only=first,gate
 *   node test/browser.mjs --shots        and a picture of each step, in .shots
 * */
import { readFile } from 'node:fs/promises';
import { cpus } from 'node:os';
import { gunzipSync } from 'node:zlib';
import { BAL } from '../src/config/balance.js';
import { addRoom } from '../src/core/reducers.js';
import { waiting } from '../src/sim/groups.js';
import { waiting as question } from '../src/sim/questions.js';
import { squadsHome } from '../src/sim/fights.js';
import { ok, none, finish } from './harness.mjs';
import { start, phone, atTitle, enter, lightUp, show, silos, moments, still, tap, touch, press, open, says, has, shut, tapLevel, settled, fingers, line, hurry, watcher } from './page.mjs';

const copy = (s, change = () => {}) => { const c = JSON.parse(JSON.stringify(s)); change(c); return c; };
/** Nobody at the Gate, no question and no raid: a quiet day to try one thing in. */
const quiet = (s, change) => copy(s, (c) => { c.group = c.door = c.questions.open = c.raids.coming = null; change?.(c); });
const rich = (s) => { s.stores.scrap = 20000; };

const AGES = silos([8, 22, 45]);
const THEN = moments({
  roomy: (s) => { const w = waiting(s); return w && w.now >= w.people.length; },
  tight: (s) => { const w = waiting(s); return w && w.now > 0 && w.now < w.people.length; },
  legend: (s) => s.door,
  question: (s) => { const q = question(s); return q && q.a != null && q.answers.some((a) => a.cost && a.ok); },
  raid: (s) => s.raids.coming?.day === s.clock.day && s.clock.shift === 1 && squadsHome(s).length,
  far: (s) => s.fight?.quiet,
});

const host = await start();
const state = (p, fn, arg) => p.do(`(${fn})(DEEPWATER.store.state, ${JSON.stringify(arg)})`);
const card = (p) => says(p, '#card-row');
/** What stands in the silo as a plan: "park 4", or ''. */
const plan = (p) => p.do(() => { const x = DEEPWATER.renderer.plan; return x ? `${x.type} ${x.floor}` : ''; });
/** A phone with this silo on it, and what is wrong with it once `play` is over. */
const on = (name, silo, play, size = 'usual') => async () => {
  const p = await phone(host, { size }), w = watcher(p, name);
  try { await enter(p); await show(p, silo); await play(p, w.see); } finally {
    none([...new Set(w.bad)], `${name}: everything on the way fits, reads and can be pressed`);
    none([...new Set(p.errors)], `${name}: without an error`);
    await p.ctx.close();
  }
};

// ------------------------------------------------------ a new silo, by taps ---

async function first() {
  const p = await phone(host), { see, bad } = watcher(p, 'first');
  await see('title');
  await tap(p, '#title-settings'); await see('title-settings');
  ok(!/Start again|Export/.test(await says(p)), 'first: with no silo yet there is none to give up or to export');
  await tap(p, '.sheet-shut');
  await tap(p, '[data-difficulty=calm]'); await tap(p, '#title-primary');
  await p.page.waitForSelector('.cold-open'); await p.page.waitForSelector('#title', { state: 'detached' });
  await lightUp(p, async () => { await see('lights'); await p.page.fill('.cold-name input', 'Rivet Deep'); await p.page.locator('.cold-name input').blur(); });
  const seed = await state(p, (s) => s.meta.seed), scrap = () => state(p, (s) => s.stores.scrap), START = BAL.stores.start * BAL.difficulty.calm.stores;
  ok(await state(p, (s) => s.meta.siloName === 'Rivet Deep' && s.meta.difficulty === 'calm' && Object.keys(s.people).length === 20), 'first: it is called what the player calls it, and is as hard as they said', `seed ${seed}`);
  await still(p); await see('start');

  // The cards. Nothing is picked for them, and any floor will do.
  ok(/Farm and a Water Plant/.test(await card(p)) && /clock starts/.test(await says(p, '#controls')), 'first: the card says what is needed first, and that the clock waits', await card(p));
  await tap(p, '#card-go'); await see('build');
  ok(await open(p) === 'build' && await p.do(() => document.querySelectorAll('.kind.helps').length === 2 && !document.querySelector('[data-act=build]')), 'first: Build has the two marked and neither picked');
  await tap(p, '.kind[data-type=hydroponics]'); await see('where');
  ok(await plan(p) === 'hydroponics 5', 'first: what is picked stands in the silo, on the empty floor farthest from the Homes', await plan(p));
  await tapLevel(p, 2);
  ok(await plan(p) === 'hydroponics 2' && /Build a Farm on floor 2/.test(await says(p)), 'first: a tap on another empty floor moves it there', await says(p));
  await press(p, 'build');
  ok(await state(p, (s) => s.silo.rooms[2]?.type) === 'hydroponics' && await scrap() === START - 40 && !await open(p), 'first: it is being built, and paid for');
  ok(/Water Plant/.test(await card(p)) && await state(p, (s) => s.wait === 'start'), 'first: then the other one, with the clock still waiting', await card(p));
  await tapLevel(p, 5);
  ok(/Build on floor 5/.test(await says(p)), 'first: a tap on an empty floor is a way to build there too', await says(p));
  await tap(p, '.kind[data-type=water_reclaimer]'); await press(p, 'build');
  ok(await state(p, (s) => s.wait === null) && await p.do(() => document.querySelectorAll('.speed').length === 4), 'first: with both under way the clock starts, and all its speeds are there');
  ok(/A Park near the Homes would make them grow/.test(await card(p)), 'first: the last card says what makes Homes grow', await card(p));
  await see('yours'); await tap(p, '#card-go');
  ok(await state(p, (s) => s.guide.done) && /^Build Park Homes would grow/.test(await says(p)), 'first: and it opens the list with that at the top', await says(p));

  // A change of mind, at the thumb and on the page of the floor.
  const had = await scrap();
  await tap(p, '.kind[data-type=park]'); await see('park');
  ok(/The Homes on floor 3 would grow/.test(await says(p)), 'first: before it is built it says which Homes would grow', await says(p));
  await press(p, 'build'); ok(/Park on floor 4/.test(await card(p)), 'first: the card says what was done', await card(p)); await see('done');
  await tap(p, '#undo');
  ok(await scrap() >= had && !await state(p, (s) => s.silo.rooms[4]) && !await p.page.locator('#undo').count(), 'first: Undo gives it all back, and is gone', `${had}, then ${await scrap()}`);
  await tapLevel(p, 4); await tap(p, '.kind[data-type=park]'); await press(p, 'build');
  await tapLevel(p, 4); await see('building');
  ok(/being built/.test(await says(p)), 'first: a floor being built says so and when it is ready', await says(p));
  await press(p, 'undo');
  ok(await scrap() >= had && await open(p) === 'build' && /Build on floor 4/.test(await says(p)), 'first: changing your mind there does the same, and something else can be chosen', await says(p));
  await tap(p, '.kind[data-type=park]'); await press(p, 'build');

  // Digging and building are one press.
  await tap(p, '.nav-btn[data-panel=build]'); ok(/Floor 8 is opened for it/.test(await says(p)), 'first: with every floor taken the next one is opened for what is built', await says(p));
  const priced = Number(await says(p, '.kind[data-type=residences] .price')); await tap(p, '.kind[data-type=residences]'); await see('deeper'); const before = await scrap();
  ok(/Open floor 8 and build Homes/.test(await says(p)), 'first: in one button', await says(p)); await press(p, 'build');
  ok(await state(p, (s) => s.silo.digging?.floor === 8 && s.silo.digging.to === 'residences') && before - await scrap() === priced && priced > 40, 'first: for the price that stood on the list', `${priced}, ${before} then ${await scrap()}`);

  await tap(p, '.speed[data-speed="8"]'); await hurry(p, 12);
  await p.page.waitForFunction(() => DEEPWATER.store.state.clock.day >= 4, null, { timeout: 60000 });
  await p.do(() => DEEPWATER.setSpeed(0)); await still(p); await see('fourth-day');
  const now = await state(p, (s) => ({ rooms: Object.values(s.silo.rooms).map((r) => `${r.floor} ${r.type} ${r.rank}${r.busyUntil ? ' busy' : ''} ${r.staff.length}`), people: Object.keys(s.people).length, dead: s.graves.length }));
  ok(!await open(p), 'first: and on the fourth day nothing has come up by itself', await says(p));
  ok(now.rooms.some((r) => /^3 residences 2/.test(r)) && now.rooms.some((r) => /^8 residences/.test(r)) && now.people >= 20 && !now.dead && now.rooms.some((r) => /^2 hydroponics 1 [1-9]/.test(r)), 'first: the Homes beside the Park have grown, and people have gone to work by themselves', `seed ${seed}: ${JSON.stringify(now)}`);
  await tap(p, '#day'); await see('today');
  ok(/Day 1/.test(await says(p)), 'first: the day at the top opens what has happened', await says(p));
  none([...new Set(bad)], 'first: everything on the way fits, reads and can be pressed');
  none([...new Set(p.errors)], 'first: without an error');
  await p.ctx.close();
}

// ------------------------------------------------------------- the one tap ---

/** There is one Farm, and it is small: the bar for food is red, and there is plenty to pay with. */
const HUNGRY = quiet(AGES[22], (s) => { rich(s); s.stores.coils = 9; s.silo.digging = null; const [farm, other] = Object.values(s.silo.rooms).filter((r) => r.type === 'hydroponics'); Object.assign(farm, { rank: 1, busyUntil: 0 }).staff.splice(5); other.type = 'recycling'; });
/** The arrows on the glass: [{floor, x, y, w, h}], where a finger finds them. */
const arrowsOn = (p) => p.do(() => { const box = document.getElementById('silo-canvas').getBoundingClientRect(); return DEEPWATER.renderer.signs.filter((s) => s.kind === 'raise' && s.box).map((s) => ({ floor: s.floor, x: box.left + s.box.x, y: box.top + s.box.y, w: s.box.w, h: s.box.h })); });
const arrows = on('arrows', HUNGRY, async (p, see) => {
  await p.do(() => DEEPWATER.setSpeed(0));
  const farm = await p.do(async () => (await import('/src/sim/guide.js')).arrows(DEEPWATER.store.state)[0]), at = () => state(p, (s, n) => ({ rank: s.silo.rooms[n].rank, scrap: s.stores.scrap, coils: s.stores.coils }), farm.floor);
  const show_ = async () => { await p.do((n) => DEEPWATER.renderer.focusFloor(n, true, 0.5), farm.floor); await settled(p); await p.wait(BAL.feel.steadyMs + 100); return (await arrowsOn(p)).find((a) => a.floor === farm.floor); };
  let a = await show_(); await see('there');
  if (!ok(farm.type === 'hydroponics' && farm.need === 'food' && a, 'arrows: with too little food the first one is on a Farm', JSON.stringify([farm, a]))) return;
  ok(a.h >= 44 && a.w >= 44 && a.x + a.w <= p.width + 4 && (await arrowsOn(p)).length <= 3, 'arrows: it is as big as a thumb, and there are never more than three', JSON.stringify(await arrowsOn(p)));
  const mid = (b) => [b.x + b.w / 2, b.y + b.h / 2], was = await at();
  await fingers(p, line(mid(a), [mid(a)[0], mid(a)[1] + 90])); await settled(p); ok((await at()).rank === was.rank && !await open(p), 'arrows: a finger that drags the silo by it presses nothing');
  a = await show_(); await p.page.touchscreen.tap(...mid(a)); await p.page.touchscreen.tap(...mid(a)); await p.wait(700);
  const now = await at(); await see('better');
  ok(now.rank === was.rank + 1 && was.scrap - now.scrap === farm.cost && was.coils - now.coils === farm.coils && !await open(p), 'arrows: one tap makes it a level better, a second one by mistake does nothing, and no page opens', JSON.stringify([was, now, await open(p)]));
  await tap(p, '#undo'); ok(JSON.stringify(await at()) === JSON.stringify(was), 'arrows: and Undo takes it back, with all it cost', JSON.stringify([was, await at()]));
  // It is there for a while, and goes by itself.
  await p.do(() => { DEEPWATER.BAL.screen.undoMs = 1200; }); a = await show_(); await touch(p, ...mid(a)); await p.wait(300);
  const there = await p.page.locator('#undo').count(); await p.wait(1600); ok(there && !await p.page.locator('#undo').count() && (await at()).rank === was.rank + 1, 'arrows: Undo goes when nobody wants it');
  // Nothing to pay with, nothing in gold.
  await show(p, quiet(AGES[22], (s) => { s.stores.scrap = 0; })); await p.do(() => DEEPWATER.setSpeed(0)); await settled(p); ok(!(await arrowsOn(p)).length, 'arrows: with nothing to pay with there is none');
});

// -------------------------------------------------------------- the floors ---

const floors = on('floors', quiet(AGES[22], (s) => {
  rich(s); s.stores.coils = 9; s.silo.digging = null;
  const is = (type) => Object.values(s.silo.rooms).find((r) => r.type === type), last = s.silo.floors.filter((f) => f.open).at(-1).n;
  for (const f of s.silo.floors.slice(last, last + 2)) f.open = true;
  s.silo.floors[last].thief = 77; is('cafeteria').wrecked = true;
  Object.assign(is('hydroponics'), { rank: 1, name: null, busyUntil: 0 });
}), async (p, see) => {
  await p.do(() => DEEPWATER.setSpeed(0));
  const floorOf = (is) => p.do(`(${is})(DEEPWATER.store.state)`), room = (n) => state(p, (s, k) => s.silo.rooms[k], n);
  const at = async (name, n, want, act) => {
    const there = n && await tapLevel(p, n), text = await says(p);
    await see(name);
    ok(there && want.test(text) && (!act || await has(p, `[data-act^=${act}]`)), `floors: ${name} says what it is, and what can be done`, `floor ${n}: ${await open(p)}, ${text.slice(0, 200)}`);
  };
  const more = () => tap(p, '#sheet-root .sheet:last-child .more-of:not(.open)');
  // One sentence, one button. Then the small things behind More: a name, another place, and something else.
  const farm = await floorOf((s) => Object.values(s.silo.rooms).find((r) => r.type === 'hydroponics' && r.rank === 1)?.floor);
  await at('a farm', farm, /Farm 1 Feeds \d+\. At level 2: \d+\..*Make it level 2/, 'raise');
  await press(p, 'raise'); ok((await room(farm)).rank === 2 && !await open(p), 'floors: its button makes it a level better, and the silo is there to see it'); await see('better');
  await tapLevel(p, farm); await more(); await see('more'); ok(/Level 1 .*Level 4 .*Grand/.test(await says(p)), 'floors: behind More it says what each of its levels gives', await says(p));
  await press(p, 'rename'); await see('rename');
  await p.page.fill('#level-name', 'Green Hall'); await press(p, 'save-name');
  ok((await room(farm)).name === 'Green Hall' && /Green Hall/.test(await says(p)), 'floors: it is called what the player likes', await says(p));
  await press(p, 'swap'); await see('swap');
  const other = await p.do(() => Number(document.querySelector('.swap-row').dataset.floor));
  await tap(p, `.swap-row[data-floor="${other}"]`); await see('swapping'); await press(p, 'swap');
  ok((await room(other)).name === 'Green Hall', 'floors: it changes places with another');
  const paid = await state(p, (s) => s.stores.scrap); await tap(p, '#undo');
  ok((await room(farm)).name === 'Green Hall' && await state(p, (s) => s.stores.scrap) === paid + BAL.cost.swap, 'floors: and back again, for nothing');
  await tapLevel(p, farm); await more(); await press(p, 'turn'); await tap(p, '.kind[data-type=park]'); await see('turning'); await press(p, 'build');
  ok((await room(farm)).type === 'park', 'floors: or is turned into something else'); await tap(p, '#undo');
  ok((await room(farm)).name === 'Green Hall' && (await room(farm)).rank === 2, 'floors: which can be undone, and nothing is lost by it');

  // What is wrong with one is said first, and what to do about it.
  await at('the gate', 1, /(You would|either way|get in|They would)/); await shut(p);
  await at('a barracks', await floorOf((s) => Object.values(s.silo.rooms).find((r) => r.type === 'barracks').floor), /One squad, of up to \d+ people/, 'squads'); await shut(p);
  const hit = await floorOf((s) => Object.values(s.silo.rooms).find((r) => r.wrecked).floor);
  await at('a wrecked one', hit, /Raiders wrecked it/, 'mend'); await press(p, 'mend');
  ok(!(await room(hit)).wrecked, 'floors: and it is put right'); await shut(p);
  const thief = await floorOf((s) => s.silo.floors.find((f) => f.thief).n);
  await at('somebody hiding', thief, /hiding here.*scrap every night/, 'thief'); await press(p, 'thief');
  ok(!await state(p, (s) => s.silo.floors.some((f) => f.thief)) && await open(p) === 'build', 'floors: they are shown out, and Build opens for the floor', await says(p)); await shut(p);
  // And upstairs in a place that is not finished: that comes before anything else on its page.
  await p.do((n) => DEEPWATER.store.dispatch({ type: 'FLOOR', floor: n, patch: { thief: 77, thiefSince: 1 } }), farm);
  ok(await p.do(async (n) => { const { said } = await import('/src/render/said.js'), { note, wrong } = said(DEEPWATER.store.state)[n - 1]; return note.kind === 'thief' && wrong; }, farm), 'floors: somebody upstairs in a place is on its sign too');
  await at('somebody upstairs', farm, /^\d* ?Green Hall Farm 2 Somebody is hiding upstairs\. They take about \d+ scrap every night\. ?Show them out/, 'thief'); await press(p, 'thief');
  ok(!await state(p, (s) => s.silo.floors.some((f) => f.thief)) && await open(p) === 'level' && !await has(p, '[data-act=thief]'), 'floors: and they are shown out as well', await says(p)); await shut(p);
  const next = await floorOf((s) => s.silo.floors.find((f) => !f.open).n);
  await tapLevel(p, next + 1); ok(new RegExp(`Floor ${next} comes first`).test(await says(p)), 'floors: one further down says which comes first', await says(p)); await shut(p);
  await at('a sealed one', next, new RegExp(`Build on floor ${next}`)); await tap(p, '.kind[data-type=park]'); await press(p, 'build');
  ok(await state(p, (s) => s.silo.digging?.floor) === next, 'floors: a tap on the sealed doors opens it and builds there');
  await at('one being opened', next, /The crew is opening this floor/, 'undo'); await shut(p);

  // The better levels need people who went to School. Until there are enough it works like a lower one, and says so.
  await p.do((n) => { const s = DEEPWATER.store.state; for (const q of Object.values(s.people)) q.educated = false; DEEPWATER.store.dispatch({ type: 'ROOM', id: s.silo.rooms[n].id, patch: { rank: 4 } }); }, farm);
  await at('one with nobody educated', farm, new RegExp(`It needs ${BAL.work.educated.at(-2)} more educated people\\. Until then it works like level ${BAL.work.educated.lastIndexOf(0) + 1}`), 'book'); await press(p, 'book'); await see('the School');
  ok(['level', 'build'].includes(await open(p)) && /School/.test(await says(p)), 'floors: and leads to the School', await says(p)); await shut(p);
  await p.do((n) => { const s = DEEPWATER.store.state, { id } = s.silo.rooms[n]; for (const q of Object.values(s.people)) q.educated = q.room !== id; DEEPWATER.store.dispatch({ type: 'STORES', add: { scrap: 0 } }); }, farm);
  await at('one the educated are on their way to', farm, /It needs \d+ more educated people\. They come as soon as it makes more with them\./); ok(!await has(p, '[data-act=book]'), 'floors: and nobody is sent to the School for them', await says(p)); await shut(p);
  await p.do(() => { const s = DEEPWATER.store.state; for (const q of Object.values(s.people)) q.educated = true; DEEPWATER.store.dispatch({ type: 'STORES', add: { coils: -9 } }); });
  await at('one that needs a coil', await floorOf((s) => Object.values(s.silo.rooms).find((r) => !['airlock', 'residences', 'barracks'].includes(r.type) && r.rank === 2 && !r.busyUntil && !r.wrecked).floor), new RegExp(`You need ${BAL.cost.coils[2]} more coil`), 'coil'); await press(p, 'coil'); await see('coils');
  ok(await open(p) === 'scrap' && /coils? Old machines ran on them/.test(await says(p)), 'floors: with no coil it says where they come from', await says(p)); await shut(p);

  // Not enough power: the furthest from the Generators go dark, and say so.
  await p.do(() => { const s = DEEPWATER.store.state; for (const r of Object.values(s.silo.rooms)) if (r.type === 'generator_hall') DEEPWATER.store.dispatch({ type: 'ROOM', id: r.id, patch: { wrecked: true } }); });
  await still(p); await see('dark');
  const dark = await p.do(async () => { const { reckon } = await import('/src/sim/reckon.js'); return [...reckon(DEEPWATER.store.state).dark].map(Number)[0]; });
  await at('a dark one', dark, /It is dark.*not enough power/, 'power'); await press(p, 'power');
  ok(await p.do(() => { const [one] = document.querySelectorAll('.kind'); return one.dataset.type === 'generator_hall' && one.classList.contains('helps'); }), 'floors: and leads to a Generator, which is first and marked', await says(p));

  // A later day: a coil out of a night's work, and a place that is shut until somebody works in it.
  await show(p, quiet(AGES[45], rich)); await p.do(() => DEEPWATER.setSpeed(0));
  const shop = await floorOf((s) => Object.values(s.silo.rooms).find((r) => r.type === 'workshop').floor), coils = () => state(p, (s) => s.stores.coils), had = await coils();
  await at('a Workshop', shop, /A coil every .*Work through the night 600 1 more coil/, 'night'); await press(p, 'night'); ok(await coils() === had + 1, 'floors: a night of work there is one more coil', `${had}, then ${await coils()}`); await shut(p);
  await p.do((n) => { const s = DEEPWATER.store.state; for (const who of [...s.silo.rooms[n].staff]) DEEPWATER.store.dispatch({ type: 'UNPLACE', who }); }, shop);
  await at('a shut one', shop, /It is shut\. It opens when \d+ people work here\. Nobody does now/, 'choose'); await press(p, 'choose'); ok(await open(p) === 'pick', 'floors: and who works there can be chosen', await open(p)); await shut(p);

  // Gold is for what does something now. Where that is nothing the button is a plain one, and so it is where nobody is at work yet: that comes first.
  await show(p, quiet(AGES[45], (s) => { rich(s); s.stores.coils = 50; for (const f of s.silo.floors) f.thief = null; for (const q of Object.values(s.people)) q.educated = true; })); await p.do(() => DEEPWATER.setSpeed(0));
  const button = () => p.do(() => { const b = document.querySelector('#sheet-root .sheet:last-child [data-act=raise]'); return b && [b.classList.contains('main'), /[.!]$/.test(b.querySelector('.act-label').textContent), b.querySelectorAll('.price > span').length]; });
  const list = await p.do(async () => { const { helps } = await import('/src/sim/guide.js'), { raise } = await import('/src/sim/build.js'), s = DEEPWATER.store.state; return Object.values(s.silo.rooms).map((r) => ({ floor: r.floor, type: r.type, a: raise(s, r.floor), n: helps(s, r), at: r.staff.length })).filter((x) => x.type !== 'airlock' && x.a.ok).map(({ a, ...x }) => ({ ...x, parts: 1 + !!a.coils + !!a.educated })); });
  const some = list.find((x) => x.n && x.at), none_ = list.find((x) => !x.n && x.parts === 3) || list.find((x) => !x.n);
  for (const x of [some, none_]) if (ok(x, 'floors: a level would do something somewhere, and nothing somewhere else', JSON.stringify(list))) { await tapLevel(p, x.floor); await see(x.n ? 'gold' : 'plain'); const [gold, , parts] = await button(); ok(gold === !!x.n && parts === x.parts, `floors: a level that does ${x.n ? 'something' : 'nothing'} now has a ${x.n ? 'gold' : 'plain'} button, with all that it takes on it`, `${JSON.stringify(x)}: ${JSON.stringify(await button())}`); await shut(p); }
  const yard = await floorOf((s) => Object.values(s.silo.rooms).find((r) => r.type === 'recycling').floor); await p.do((n) => { for (const who of [...DEEPWATER.store.state.silo.rooms[n].staff]) DEEPWATER.store.dispatch({ type: 'UNPLACE', who }); }, yard);
  await at('one with nobody in it', yard, /Nobody works here ?(People without work will come|Everybody has work already)/, 'put'); ok(!(await button())?.[0] && await p.do(() => document.querySelectorAll('#sheet-root .sheet:last-child .act.main').length) === 1, 'floors: where nobody is at work yet the gold button is for that', await says(p)); await press(p, 'put'); ok(await open(p) === 'pick', 'floors: and it opens on who could', await open(p)); await shut(p);

  // Every floor has something on it: what is picked goes in place of something else.
  await show(p, quiet(AGES[45], (s) => { rich(s); s.silo.digging = null; for (const f of s.silo.floors) { f.open = true; if (!s.silo.rooms[f.n]) addRoom(s, f.n, 'recycling').busyUntil = 0; } })); await p.do(() => DEEPWATER.setSpeed(0));
  await tap(p, '.nav-btn[data-panel=build]'); await tap(p, '.kind[data-type=hydroponics]'); await see('full');
  ok(/In place of .* on floor \d+, or of any other you tap in the silo\./.test(await says(p)) && await has(p, '[data-act=build]'), 'floors: in a full silo Build offers a floor to do without', await says(p));
  const gone = Number((await plan(p)).split(' ')[1]); await press(p, 'build'); ok((await room(gone)).type === 'hydroponics', 'floors: and it is built there', `${gone}: ${(await room(gone)).type}`);
});

/** Homes with a Park, no Canteen or Market yet, and room for them: what makes them grow, what would be next, and a word before anything nice is taken away. */
const homes = on('homes', quiet(AGES[22], (s) => { rich(s); s.stores.coils = 9; s.silo.digging = null; for (const r of Object.values(s.silo.rooms)) { if (r.type === 'residences') r.rank = 2; if (['cafeteria', 'market'].includes(r.type)) { for (const q of r.staff) s.people[q].room = null; delete s.silo.rooms[r.id]; } } }), async (p, see) => {
  await p.do(() => DEEPWATER.setSpeed(0));
  const all = await p.do(async () => { const s = DEEPWATER.store.state, { homesAt } = await import('/src/sim/homes.js'), { nicer } = await import('/src/sim/places.js'); return Object.values(s.silo.rooms).filter((r) => r.type === 'residences' && !r.busyUntil).map((r) => ({ floor: r.floor, rank: r.rank, who: Object.values(s.people).filter((q) => q.home === r.id).length, lit: homesAt(s, r.floor).lamps.map((x) => x.floor), ways: nicer(s, r.floor).filter((x) => x.how !== 'open' && x.a.ok).map((x) => `${x.how}-${x.type}`) })); });
  const one = all.find((h) => h.lit.length && h.ways.length); if (!ok(one, 'homes: some could grow', JSON.stringify(all))) return;
  await tapLevel(p, one.floor); await see('homes');
  ok(/\d+ beds/.test(await says(p)) && await p.do(() => document.querySelectorAll('.lamp.on').length) === one.lit.length, 'homes: a lamp for each nice place that reaches them', `${JSON.stringify(one)} ${await says(p)}`);
  const was = await state(p, (s) => JSON.stringify(Object.values(s.silo.rooms).map((r) => `${r.floor}${r.type}${r.rank}`))); await press(p, one.ways[0]);
  ok(await state(p, (s) => JSON.stringify(Object.values(s.silo.rooms).map((r) => `${r.floor}${r.type}${r.rank}`)) + (s.silo.digging?.floor || '')) !== was && !await open(p), 'homes: the button under them does what would light the next one', one.ways[0]);
  await tap(p, '#undo'); await tapLevel(p, one.floor); await tap(p, '.lamp.on'); ok(await open(p) === 'level' && !/beds/.test(await says(p)), 'homes: and a lamp leads to its place', await says(p)); await shut(p);
  // Of one that is being built they say when it will be there, and of one that nobody can use where it is.
  const free = await p.do(async (n) => { const { bestFloors, build } = await import('/src/sim/build.js'), s = DEEPWATER.store.state; return [n - 1, n + 1, ...bestFloors(s, 'cafeteria')].find((f) => Math.abs(f - n) === 1 && build(s, f, 'cafeteria').ok); }, one.floor);
  if (ok(free, 'homes: something can be built next to them')) { await p.do(async (n) => { (await import('/src/ui/build.js')).buildNow(n, 'cafeteria'); }, free); await tapLevel(p, one.floor); await see('coming'); ok(/Canteen near them will be ready soon/.test(await says(p)), 'homes: a place on its way is said to be', await says(p)); await shut(p); await tap(p, '#undo'); }
  const lit = one.lit[0], wreck = (wrecked) => p.do(([n, wrecked]) => DEEPWATER.store.dispatch({ type: 'ROOM', id: String(n), patch: { wrecked } }), [lit, wrecked]); await wreck(true);
  await tapLevel(p, one.floor); await see('shut'); ok(new RegExp(`on floor ${lit} is wrecked\\..*Mend the .* on floor ${lit}\\.`).test(await says(p)), 'homes: and one that is wrecked too', await says(p)); await tap(p, '.sheet:last-child [data-act^=open-]'); ok(await open(p) === 'level' && /Raiders wrecked it/.test(await says(p)), 'homes: with the way to it', await says(p)); await shut(p); await wreck(false);
  // News that they have grown leads there, and people who left are counted one by one.
  await p.page.waitForFunction(() => !document.getElementById('card-row').textContent, null, { timeout: 8000 }).catch(() => {}); // what Undo said first
  await p.do(async (n) => { (await import('/src/ui/news.js')).resetNews(); DEEPWATER.emit('news', { kind: 'homes', tone: 'good', who: [], floor: n, text: 'They have grown.' }); DEEPWATER.draw(); }, one.floor);
  ok(await p.page.locator('button.card.news').count() === 1, 'homes: news of them can be tapped', await card(p)); await tap(p, 'button.card.news'); ok(!await open(p) && !await card(p), 'homes: and shows the floor', await open(p));
  await p.do(async () => { (await import('/src/ui/news.js')).resetNews(); for (const n of [5, 7]) DEEPWATER.emit('news', { kind: 'left', tone: 'bad', who: [], n, text: `${n} people left.` }); DEEPWATER.draw(); }); ok(/^12 people left\./.test(await card(p)), 'homes: twelve who left are twelve, however many families they were', await card(p));
  const full = all.find((h) => h.who); await tapLevel(p, full.floor); await see('full'); ok(/beds.*Who lives here/.test(await says(p)) && await has(p, '.kin-plate'), 'homes: who lives there, family by family', await says(p)); await shut(p);
  // Without the one place that lights it, they would go back.
  const loss = await p.do(async () => { const s = DEEPWATER.store.state, { build } = await import('/src/sim/build.js'); return Object.values(s.silo.rooms).filter((r) => ['park', 'cafeteria', 'market', 'schoolhouse'].includes(r.type) && !r.busyUntil).map((r) => ({ floor: r.floor, warn: build(s, r.floor, 'recycling').warn })).find((x) => x.warn); });
  if (ok(loss, 'homes: some would miss what they have')) { await tapLevel(p, loss.floor); await tap(p, '.more-of'); await press(p, 'turn'); await tap(p, '.kind[data-type=recycling]'); await see('warned'); ok(/The Homes on floors? [\d, and]+ would go back to level \d/.test(await says(p)), 'homes: and the page says so before it is done', await says(p)); }
});

// -------------------------------------------------------------- the people ---

const gate = on('gate', THEN.roomy, async (p, see) => {
  const people = () => state(p, (s) => Object.keys(s.people).length), n = await people(), many = await state(p, (s) => s.group.people.length);
  ok(!await open(p) && await p.do(() => document.getElementById('caller').dataset.n) === String(many), 'gate: a group waits as a face at the edge, and opens nothing by itself');
  await tap(p, '#caller'); await see('all');
  ok(await open(p) === 'gate' && new RegExp(`${many} people at the Gate`).test(await says(p)), 'gate: it opens on all of them', await says(p));
  ok(/With them you would be \d+\. ?Beds for \d+ ?Food for \d+ ?Water for \d+/.test(await says(p)) && await p.page.locator('.gate-faces .face-btn').count() === many, 'gate: with a face for each, and what there is for everybody with them', await says(p));
  await press(p, 'in'); await see('in');
  ok(await people() === n + many && !await open(p) && await p.do(() => document.getElementById('caller').hidden) && /came in/.test(await card(p)), 'gate: and they all come in', `${n} and ${many}, now ${await people()}: ${await card(p)}`);

  await show(p, THEN.tight);
  const some = await people(); await tapLevel(p, 1); await see('no beds');
  ok(await open(p) === 'gate' && /Open the doors to \d+ of them/.test(await says(p)) && await p.page.locator('.gate-sum .short').count() > 0 && await has(p, '[data-act=homes]'), 'gate: a tap on the Gate opens them too, and with too few beds says how many there are beds for', await says(p));
  await press(p, 'homes'); await see('homes');
  ok(await open(p) === 'build' && /^Homes/.test(await says(p)) && await state(p, (s) => !!s.group), 'gate: Homes can be built first, while they wait', await says(p));
  await shut(p); await tap(p, '#caller'); const they = await state(p, (s) => JSON.stringify(s.group)); await press(p, 'away'); await see('not this time');
  ok(await state(p, (s) => !s.group) && await people() === some && !await open(p), 'gate: not this time, and they go on, and nobody has come in', await card(p));
  await tap(p, '#undo'); ok(await state(p, (s) => JSON.stringify(s.group)) === they && !await p.do(() => document.getElementById('caller').hidden), 'gate: and a slip of the thumb can be taken back', await card(p));

  // The one worth a word is among those who get a bed, and the page still opens on the rest.
  await show(p, copy(THEN.tight, (s) => { const w = waiting(s), [one] = w.people; s.group.somebody = { id: one.id, text: `${one.firstName} is among them.` }; }));
  const all = await state(p, (s) => s.group.people.length); await tap(p, '#caller'); await press(p, 'in');
  const rest = await state(p, (s) => s.group?.people.length); await tap(p, '#caller'); await see('the rest');
  ok(rest > 0 && rest < all && await open(p) === 'gate' && new RegExp(`${rest} (person|people)`).test(await says(p)), 'gate: some come in, and the page opens again on those who wait', `${rest} of ${all}: ${await says(p)}`); await shut(p);

  // One of the twelve waits for ever, and a group does not: the group is asked about first, and then the other.
  await show(p, copy(THEN.roomy, (s) => { s.door = THEN.legend.door; })); await tap(p, '#caller'); ok(new RegExp(`${many} people at the Gate`).test(await says(p)), 'gate: a group comes before somebody famous', await says(p)); await press(p, 'away');
  await tap(p, '#caller'); ok(/What they bring stays for good\./.test(await says(p)), 'gate: who is there when they have gone', await says(p));

  await show(p, copy(THEN.legend, (s) => { s.group = null; }));
  const before = await people(); await tap(p, '#caller'); await see('legend');
  ok(await open(p) === 'gate', 'gate: somebody famous is met there', await says(p)); await press(p, 'in');
  ok(await people() === before + 1 && await state(p, (s) => !s.door), 'gate: and comes in');
});

const people = on('people', quiet(AGES[22]), async (p, see) => {
  const who = await state(p, (s) => { const x = Object.values(s.people).find((q) => s.silo.rooms[q.room]?.type === 'recycling'); return { id: x.id, first: x.firstName, last: x.lastName, room: x.room }; }), at = () => state(p, (s, id) => ({ room: s.people[id].room, pin: !!s.people[id].pin }), who.id);
  await tap(p, '.nav-btn[data-panel=people]'); await see('everybody');
  for (const id of await p.do(() => [...document.querySelectorAll('.pill')].map((b) => b.dataset.show))) {
    await tap(p, `.pill[data-show=${id}]`); await see(`list-${id}`);
    const n = await p.do(() => ({ said: Number(document.querySelector('.pill.on b').textContent), rows: document.querySelectorAll('.people-list .person-row').length, more: Number(document.querySelector('.people-list .more')?.textContent.match(/\d+/) || 0) }));
    ok(n.said > 0 && n.rows + n.more === n.said, `people: "${id}" lists as many as it says`, JSON.stringify(n));
  }
  await tap(p, '.people-list .person-row'); await see('family');
  ok(await open(p) === 'family', 'people: a family opens'); await tap(p, '.sheet:last-child .sheet-back');
  await tap(p, '.find-field'); await p.page.keyboard.type(`${who.first} ${who.last.slice(0, 3)}`, { delay: 15 }); await still(p); await see('found');
  ok(await p.do(() => document.activeElement?.className === 'find-field') && (await says(p, '.people-list .person-row')).startsWith(`${who.first} ${who.last}`), 'people: somebody is found by name, and the keyboard stays up', await says(p, '.people-list'));
  await tap(p, '.people-list .person-row'); await see('one');
  ok(await open(p) === 'person' && (await says(p)).includes(`${who.first} ${who.last}`) && /Scrapyard, floor \d|You put/.test(await says(p)), 'people: their page says who they are and where they work', await says(p));
  await press(p, 'job'); await see('jobs');
  const to = await p.do(() => document.querySelector('.s-jobs .choice:not(.off)').dataset.room); await tap(p, `.s-jobs .choice[data-room="${to}"]`);
  ok((await at()).room === to && (await at()).pin && await open(p) === 'person', 'people: they work where the player says, and stay', JSON.stringify(await at()));
  await press(p, 'unpin'); ok(!(await at()).pin, 'people: until they are let choose again');
  await shut(p);

  // Somebody on the picture: a tap has them say something, and a finger held on them carries them.
  await p.do(() => { DEEPWATER.setSpeed(0); DEEPWATER.renderer.setZoom(2); });
  const find = () => p.do(async () => {
    const { personAt } = await import('/src/render/citizens.js'), r = DEEPWATER.renderer, s = DEEPWATER.store.state, box = document.getElementById('silo-canvas').getBoundingClientRect();
    const him = (x, y) => { const h = r.hitTest(x, y), q = h && !h.onStair && h.roomId && personAt(s, h.worldX, h.worldY, r); return q && q.room && q.age > 18 && !q.out ? q : null; };
    for (let y = box.top + 20; y < box.bottom - 120; y += 6) for (let x = box.left + 40; x < box.right - 70; x += 6) {
      const q = him(x, y);
      if (!q || document.elementFromPoint(x, y)?.id !== 'silo-canvas') continue;
      const all = []; for (let v = y; v < y + 60; v += 4) for (let u = x - 30; u < x + 40; u += 4) if (him(u, v)?.id === q.id) all.push([u, v]);
      if (all.length > 8) return { id: q.id, room: q.room, x: all.reduce((n, a) => n + a[0], 0) / all.length, y: all.reduce((n, a) => n + a[1], 0) / all.length };
    }
    return null;
  });
  let one = null;
  for (const n of await state(p, (s) => Object.values(s.silo.rooms).filter((r) => r.staff.length).map((r) => r.floor))) { if (one) break; await p.do((n) => DEEPWATER.renderer.focusFloor(n, true, 0.3), n); await settled(p); one = await find(); } // most are on their way, or in bed
  if (!ok(one, 'people: somebody can be found on the picture')) return;
  await p.do(() => { DEEPWATER.BAL.screen.helloMs = 60000; }); // it goes by itself, and this may take a while to look
  let spoke = false;
  for (let i = 0; i < 4 && !spoke; i++) { one = await find() || one; await touch(p, one.x, one.y); spoke = await p.page.waitForSelector('.hello', { timeout: 2000 }).then(() => true, () => false); }
  await see('hello');
  if (ok(spoke, 'people: tapped from close by, they say what they are doing')) { await p.do(() => document.querySelector('.hello').click()); await still(p); ok(await open(p) === 'person', 'people: and a tap on that opens their page'); }
  await shut(p); await p.wait(500);
  // Down two or three floors, to somewhere with jobs.
  let went = null;
  for (let i = 0; i < 4 && !went; i++) {
    one = await find(); if (!one) break;
    const goal = await p.do(({ room }) => { const r = DEEPWATER.renderer, s = DEEPWATER.store.state, box = document.getElementById('silo-canvas').getBoundingClientRect(); for (let y = box.bottom - 90; y > box.top + 40; y -= 8) { const h = r.hitTest(box.left + box.width * 0.3, y), t = h && s.silo.rooms[h.floor]; if (t && t.id !== room && !['airlock', 'residences', 'park'].includes(t.type) && !t.busyUntil && r.hitTest(box.left + box.width * 0.3, y - 14)?.floor === t.floor) return { x: box.left + box.width * 0.3, y: y - 7, to: t.id }; } return null; }, one);
    if (!goal) break;
    await fingers(p, line([one.x, one.y], [goal.x, goal.y]), { lift: true });
    if (await p.page.waitForFunction(({ id, to }) => { const q = DEEPWATER.store.state.people[id]; return q.pin && q.room === to; }, { id: one.id, to: goal.to }, { timeout: 2000 }).then(() => true, () => false)) went = goal; else { await shut(p); await p.wait(400); }
  }
  ok(went && /works at the|took/.test(await card(p)), 'people: held and carried to another floor, they work there', `${JSON.stringify(one)} ${await card(p)}`);
  await see('carried');
});

const top = on('top', quiet(AGES[22], (s) => { s.stores.coils = 2; }), async (p, see) => {
  const NEEDS = { food: [/Food for/, 'hydroponics'], water: [/Water for/, 'water_reclaimer'], power: [/power/, 'generator_hall'] };
  for (const [id, [words, builds]] of Object.entries(NEEDS)) {
    await tap(p, `.need[data-need=${id}]`); await see(id);
    const said = await p.do(() => document.querySelector('.pair-up')?.ariaLabel || document.querySelector('.sheet').textContent);
    ok(await open(p) === 'need' && words.test(said), `top: the bar "${id}" opens on what it is made of`, said);
    await press(p, 'build');
    ok(await p.do(() => document.querySelector('.kind')?.dataset.type) === builds && await has(p, '.kind.helps'), 'top: and leads to Build, with what helps first and marked', await says(p));
    await shut(p);
  }
  await tap(p, '.need[data-need=safety]'); await see('safety');
  ok(/You would|It could go|They would/.test(await says(p)) && await open(p) === 'door', 'top: Safety is the page of the Gate, which says how it would go', await says(p));
  if (await has(p, '[data-act=helps]')) { await press(p, 'helps'); await see('what would help'); ok(/With this it would be/.test(await says(p)), 'top: and what would help, by how much', await says(p)); }
  await shut(p);
  await tap(p, '.need[data-need=food]'); await tap(p, '.from'); ok(await open(p) === 'level', 'top: a floor that makes it opens from there'); await tap(p, '.sheet:last-child .sheet-back');
  ok(await open(p) === 'need', 'top: and the way back is to the bar'); await shut(p);
  await tap(p, '#mood'); await see('mood');
  const want = await p.do(() => document.querySelector('.want')?.dataset.type);
  ok(/People are/.test(await says(p)) && want, 'top: the face opens what people want', await says(p));
  await tap(p, '.want'); await see('want'); ok(want === 'quiet' ? await open(p) === 'level' : await p.do(() => document.querySelector('.kind.helps')?.dataset.type) === want || (await open(p) === 'level' && /no floor near enough is free|would light the next lamp/.test(await says(p))), 'top: and a wish leads to where it is seen to', `${want}: ${await says(p)}`);
  await shut(p); await tap(p, '#scrap'); await see('scrap'); ok(/Every day/.test(await says(p)) && /2 coils Old machines ran on them\. Nothing big runs without one\./.test(await says(p)), 'top: the scrap says where it comes from, and the coils what they are for', await says(p));
  await press(p, 'workshop'); ok(['level', 'build', 'road'].includes(await open(p)), 'top: and how to come by one', await open(p));
  await shut(p); await tap(p, '#people'); await see('people'); ok(await open(p) === 'road' && /What comes next/.test(await says(p)), 'top: the number of people opens what the next ones bring', await says(p)); await touch(p, 195, 104); await p.wait(200);
  ok(!await open(p), 'top: a tap beside a sheet puts it away');

  // With many out of work, and beds enough, that is what stands there, and what would give them some is a tap away. The Gate and their own page say it too.
  await show(p, copy(THEN.tight, (s) => { s.door = null; for (const r of Object.values(s.silo.rooms)) if (['recycling', 'barracks', 'park'].includes(r.type)) { for (const q of r.staff) s.people[q].room = null; delete s.silo.rooms[r.id]; } for (const q of Object.values(s.people)) q.age = Math.min(q.age, 50); for (const r of Object.values(s.silo.rooms)) if (r.type === 'residences') r.rank = 5; })); await p.do(() => DEEPWATER.setSpeed(0)); await see('no work');
  if (ok(/^\d+ without work$/.test(await says(p, '.count-room')), 'top: many without work are said under the number of people', await says(p, '#people'))) {
    await tap(p, '#people'); await see('work'); ok(await open(p) === 'build' && /^Scrapyard Needed/.test(await says(p, '.kind')), 'top: and a tap leads to Build, with what would give them work', await says(p)); await shut(p);
    await tap(p, '#caller'); await see('no work at the Gate'); ok(/\d+ people here have no work yet\./.test(await says(p, '.gate-idle')), 'top: the Gate says so too', await says(p)); await shut(p);
    await p.do(async () => { const s = DEEPWATER.store.state; (await import('/src/ui/people.js')).openPerson(Object.values(s.people).find((q) => !q.room && q.age > 20 && q.age < 60 && !q.hurt && !q.out).id); }); await still(p); await see('without work');
    ok(/A new place, or a better one, would have work for them\. ?Build/.test(await says(p)), 'top: and so does their own page', await says(p)); await press(p, 'work'); ok(await open(p) === 'build', 'top: with the way there', await open(p)); await shut(p);
  }

  // Whatever the help button says, Show me goes there.
  const poor = copy(THEN.tight, (s) => { s.stores.scrap = 500; });
  for (const [name, silo] of Object.entries({ 'a new day': quiet(AGES[8]), 'a group with no beds': poor, 'somebody famous': THEN.legend, 'plenty of everything': quiet(AGES[22], (s) => { rich(s); s.stores.coils = 9; }), 'something wrecked': quiet(AGES[22], (s) => { rich(s); Object.values(s.silo.rooms).find((r) => r.type === 'park').wrecked = true; }) })) {
    await show(p, silo); await tap(p, '#help'); await see(`help ${name}`);
    const says_ = await says(p), goes = await p.do(async () => (await import('/src/sim/guide.js')).suggest(DEEPWATER.store.state).goes);
    if (!goes) { ok(!await has(p, '[data-act=show]'), `top: help with ${name} says there is nothing to do`, says_); await shut(p); continue; }
    await press(p, 'show'); await see(`shown ${name}`);
    const sheet = await open(p), ghost = await plan(p), picked = await p.do(() => document.querySelector('.swap-row.on')?.dataset.floor);
    ok({ gate: ['gate', 'meet'], level: goes.floor === 1 ? ['door'] : ['level'], build: ['build'], swap: ['swap'], gear: ['gets'], world: ['other'] }[goes.to].includes(sheet) && (goes.to !== 'build' || !goes.type || ghost === `${goes.type} ${goes.floor}`) && (goes.to !== 'swap' || Number(picked) === goes.with),
      `top: help with ${name} leads to where it can be done`, `${says_} / ${JSON.stringify(goes)} opened ${sheet}, ${ghost}`);
    await shut(p);
  }

  // Two sets are waiting, and every squad is at home. The page of the help button is the same page after the first is given away, with the same button on it: it leads to the second.
  await show(p, quiet(AGES[45], (s) => { rich(s); s.trips = []; for (const q of Object.values(s.people)) q.out = null; s.silo.rooms[1].rank = 4; s.gate.spots = ['turret', 'trap', 'trap'].map((what) => ({ what, ready: 1, broken: false })); s.won.magnetic = s.won.autoguns = 1; s.sets = { magnetic: 1, autoguns: 1 }; }));
  const gave = [];
  await tap(p, '#help');
  for (let i = 0; i < 2 && await has(p, '[data-act=show]'); i++) {
    const set = await p.do(async () => (await import('/src/sim/guide.js')).suggest(DEEPWATER.store.state).goes?.set); await press(p, 'show'); await see(`who gets the ${set}`);
    const text = await says(p); gave.push(`${set} ${text}`);
    ok(set && /^.{0,60}for one squad\. Best against (Many|Tough)\. Who gets them\?/.test(text) && text.toLowerCase().startsWith(set), 'top: with two sets waiting it says which this is, what it is best against, and asks who gets it', `${set}: ${text}`);
    await press(p, `gets-${await state(p, (s, i) => Object.keys(s.squads)[i % Object.keys(s.squads).length], i)}`); await still(p);
  }
  ok(gave.length === 2, 'top: and both can be given away', JSON.stringify(gave)); await shut(p);

  // Where nobody is free to work, every page says it in the same words, and none of its buttons is gold.
  await show(p, quiet(AGES[22], (s) => { rich(s); const last = s.silo.floors.filter((f) => f.open).at(-1).n; for (const f of s.silo.floors.slice(0, last + 8)) { f.open = true; if (!s.silo.rooms[f.n]) addRoom(s, f.n, 'recycling').busyUntil = 0; } }));
  const NOBODY = /Nobody is free to work there yet\./, foot = () => p.do(() => { const b = document.querySelector('.sheet:last-child [data-act=build]'); return `${b.textContent} ${b.className}`; });
  await tap(p, '#scrap'); await see('nobody free'); ok(NOBODY.test(await foot()) && /plain/.test(await foot()), 'top: with nobody free to work the scrap page says so', await foot());
  await press(p, 'build'); ok(NOBODY.test(await says(p, '.kind[data-type=recycling]')), 'top: in the words that Build has for it', await says(p)); await shut(p);
});

/** The smallest phone, with the browser's own bars on it: what is to be pressed can be seen at once, without pulling the page up. */
const small = on('small', HUNGRY, async (p, see) => {
  await p.do(() => DEEPWATER.setSpeed(0));
  const inSight = (sel) => p.do((q) => { const r = document.querySelector(q)?.getBoundingClientRect(); return !!r && r.top >= 0 && r.bottom <= innerHeight && r.height >= 32 && !!document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)?.closest(q); }, sel);
  const TOP = '#sheet-root .sheet:last-child', page = async (what, go, sel) => { await go(); await still(p); await see(what); ok(await inSight(`${TOP} ${sel}`), `small: ${what}, with its button in sight`, `${await open(p)}: ${await says(p)}`); await shut(p); };
  const find = (is) => p.do(`(${is})(Object.values(DEEPWATER.store.state.silo.rooms))`), farm = await find((l) => l.find((r) => r.type === 'hydroponics').floor), home = await find((l) => l.find((r) => r.type === 'residences').floor);
  await p.do((n) => DEEPWATER.renderer.focusFloor(n, true, 0.5), farm); await settled(p); await p.wait(BAL.feel.steadyMs); await see('an arrow');
  const all = await arrowsOn(p), lies = await p.do(() => [...document.querySelectorAll('#controls > *, #caller:not([hidden])')].map((n) => { const r = n.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; }));
  ok(all.some((a) => a.floor === farm) && all.every((a) => a.h >= 44 && !lies.some((b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h)), 'small: an arrow is there, and lies under no button', JSON.stringify([all, lies]));
  await page('a floor', () => tapLevel(p, farm), '[data-act=raise]');
  await page('Homes', () => tapLevel(p, home), '.lamps');
  await page('Build', () => tap(p, '.nav-btn[data-panel=build]'), '.kind');
  await page('where to build', async () => { await tap(p, '.nav-btn[data-panel=build]'); await tap(p, '.kind'); }, '[data-act=build]');
  await page('swapping', async () => { await tapLevel(p, farm); await tap(p, '.more-of'); await press(p, 'swap'); await tap(p, '.swap-row'); }, '[data-act=swap]');
  await page('scrap', () => tap(p, '#scrap'), '[data-act=build]');
  await page('food', () => tap(p, '.need[data-need=food]'), '[data-act=build]');
  await page('help', () => tap(p, '#help'), '[data-act=show]');
  await show(p, THEN.roomy); await page('the Gate', () => tap(p, '#caller'), '[data-act=in]');
}, 'tiny');

// ----------------------------------------------------------- outside, and in ---

/** Everybody is at home, it has heard of everybody, and nobody holds a grudge. */
const HOLLIS = 17, SELBY = 6;
const FREE = quiet(AGES[45], (s) => { rich(s); s.fight = s.wait = null; s.trips = []; s.guests = []; for (const p of Object.values(s.people)) p.out = null; for (const x of Object.values(s.silos)) Object.assign(x, { met: true, gifted: 0, robbed: 0, raided: 0, holds: 0 }); s.flags.knew = Object.keys(s.silos).map(Number); });
/** Rifles are still in Hollis, whose guards were beaten yesterday at our Gate, and nobody else comes meanwhile. */
const RIFLES = copy(FREE, (s) => { s.flags.groupAt = s.flags.legendAt = s.clock.day; s.raids.next = s.clock.day + 9; delete s.won.rifles; s.sets.rifles = 0; for (const q of Object.values(s.squads)) if (q.gun === 'rifles') q.gun = null; Object.assign(s.silos[HOLLIS], { wins: 0, taken: false, stance: 'wary', liking: -10, beaten: 45 }); });
const face = (p) => p.do(() => ({ id: document.getElementById('caller').dataset.id || '', says: document.querySelector('.caller-say')?.textContent || '' }));
/** With the clock as fast as it goes, until a face at the edge is about this. Nothing may open by itself meanwhile. */
async function comes(p, id, most = 60000) {
  await tap(p, '.speed[data-speed="8"]');
  // It stops the clock at once: at this speed it would be over before a finger is there.
  await p.page.waitForFunction((id) => { const is = document.querySelector('#sheet-root .sheet') || document.getElementById('caller').dataset.id?.startsWith(id); if (is) DEEPWATER.setSpeed(0); return !!is; }, id, { timeout: most }).catch(() => {});
  await still(p); // it comes in with a small jump
  return !await open(p) && (await face(p)).id.startsWith(id);
}

/** From the first tap on World to who gets the rifles, and the people who came along. */
const outside = on('outside', RIFLES, async (p, see) => {
  await tap(p, '.nav-btn[data-panel=world]'); await see('world');
  const row = await says(p, `.choice[data-silo="${HOLLIS}"]`);
  ok(/Hollis \d+ people\. (Happy|Fine|Unhappy)\..*Rifles/.test(row) && !/\d.*\d.*\d.*\d/.test(row.replace(/\d+ people/, '')), 'outside: a silo is its name, its people and what it has', row);
  await tap(p, `.choice[data-silo="${HOLLIS}"]`); await see('silo');
  ok(/Run by .*Rifles Better against anybody\..*guard their door.*About \d+ would come home with you/.test(await says(p)) && await p.page.locator('.s-other .act.main').count() === 1, 'outside: its page is who runs it, what they have, who guards it and who would come, and one button', await says(p));
  await press(p, 'rob'); await see('send');
  const seen = () => p.do(() => { const f = document.querySelector('.s-send .tells')?.getBoundingClientRect(), b = document.querySelector('[data-act=send]').getBoundingClientRect(); return !!f && f.top > 0 && b.bottom <= innerHeight && document.elementFromPoint(f.x + 20, f.y + f.height / 2)?.closest('.tells') != null; }), said = async () => `${await says(p, '.s-send .tells')} ${await p.do(() => document.querySelector('.s-send .tells .bar i')?.style.cssText || document.querySelector('.s-send .tells .bar')?.outerHTML)}`;
  // One after the other, for as long as there is room: with as many as can go no other squad can be picked.
  const more = p.page.locator('.w-goer[aria-pressed=false]:not([aria-disabled])'), told = [];
  while (await more.count()) { await more.first().scrollIntoViewIfNeeded(); await more.first().tap(); await still(p); told.push([await seen(), await said()]); }
  ok(told.length > 1 && told.every(([in_]) => in_) && new Set(told.map(([, x]) => x)).size > 1, 'outside: how it would go changes with who is picked, and stays on the screen', JSON.stringify(told));
  await tap(p, '[data-push=hard], [data-push]'); await tap(p, '[data-push=steady], [data-push]:nth-child(2)'); await see('picked');
  ok(/If they win: rifles, \d+ scrap, \d+ coils? and \d+ people/.test(await says(p)) && /meanwhile: (nobody|the )|will be home before|nobody will be at the Gate/.test(await says(p)), 'outside: it says what they bring, and who is left at the Gate', await says(p));
  // With raiders due that nobody has heard of, and everybody picked, it is said in red, and the button is not gold. They are due again on the day they were.
  if (!await p.page.locator('.w-goer[aria-pressed=false]').count()) {
    const was = await state(p, (s) => { const { next } = s.raids; s.raids.next = s.clock.day + 1; return next; }), look = async () => { await tap(p, '[data-push=hard]'); await tap(p, '[data-push=steady]'); return p.do(() => [document.querySelector('.s-send .note.bad')?.textContent || '', document.querySelector('[data-act=send]').classList.contains('main')]); };
    const [red, gold] = await look(); await see('nobody at the Gate'); ok(/^Raiders may come before they are back, and nobody will be at the Gate\.$/.test(red) && !gold, 'outside: with raiders due it warns of an empty Gate', JSON.stringify([red, gold]));
    await state(p, (s, n) => { s.raids.next = n; }, was); ok((await look())[0] === '', 'outside: and says nothing of it when there is no need');
  }
  await press(p, 'send'); await p.page.waitForFunction(() => /on the way/.test(document.getElementById('card-row').textContent), null, { timeout: 4000 }).catch(() => {});
  ok(!await open(p) && await state(p, (s, n) => s.trips.length === 1 && s.trips[0].silo === n && s.trips[0].who.every((id) => s.people[id].out === s.trips[0].id), HOLLIS) && /on the way/.test(await card(p)), 'outside: they are sent out, and the silo is there again', await card(p));
  await tap(p, '.nav-btn[data-panel=world]'); await see('away'); ok(/(in \d+ days|tomorrow|this|tonight)/i.test(await says(p, '.w-trip')), 'outside: and World says when they are home', await says(p, '.w-trip')); await shut(p);

  // They get there: a face waits, and it can be watched.
  const there = await comes(p, 'far'), at = await face(p); await see('there');
  ok(there && /at Hollis\.$/.test(at.says), 'outside: when they are there a face at the edge says so, and nothing opens', `${await open(p)} ${JSON.stringify(at)}`);
  await tap(p, '#caller'); await p.page.waitForSelector('.s-fight'); await p.wait(900); await see('watched');
  await p.page.waitForSelector('.s-fight [data-act=back]', { timeout: 90000 }); await still(p); await see('over');
  await p.wait(BAL.feel.strayMs); await press(p, 'back');
  ok(!await open(p) && await state(p, (s) => !s.fight && s.trips[0]?.won), 'outside: watched to the end, it is won', await state(p, (s) => JSON.stringify([s.fight, s.trips[0]])));

  // They are home: what they brought, who gets it, and who came with them.
  await hurry(p, 6);
  const home = await comes(p, 'home'); await see('home');
  ok(home, 'outside: they are home with something, and it waits to be looked at', `${await open(p)} ${JSON.stringify(await face(p))}`);
  await tap(p, '#caller'); await see('brought');
  ok(await open(p) === 'brought' && /Rifles/.test(await says(p)) && /scrap/.test(await says(p)) && await state(p, (s) => s.won.rifles && s.sets.rifles === 1), 'outside: a big picture of it, and what came with it', await says(p));
  await press(p, 'next'); await see('who gets them');
  const to = await state(p, (s) => Object.keys(s.squads).find((id) => s.squads[id].gun === null && s.silo.rooms[id]?.staff.length)); await tap(p, `[data-act="gets-${to}"]`);
  ok(await state(p, (s, id) => s.squads[id].gun === 'rifles', to), 'outside: and one squad gets the rifles', `${to}: ${await says(p)}`); await see('they have them'); await shut(p);
  const group = await state(p, (s) => s.group && { from: s.group.from, silo: s.group.silo });
  if (ok(group?.from === 'raid' && group.silo === HOLLIS, 'outside: people from there walked home behind them', JSON.stringify(group))) { await tap(p, '#caller'); await see('from Hollis'); ok(/people from Hollis/.test(await says(p)), 'outside: and it says where they are from', await says(p)); }
});

/** Not looked at, at eight times the speed: nothing opens, nothing stops, and it is over in a moment. */
const far = on('far', THEN.far, async (p, see) => {
  // What a face says hangs under it, and gives way to a card: only one of them speaks at a time. But that squads are there is over in a few seconds, and nothing else says it.
  const speaks = () => p.do(() => { const x = document.querySelector('#caller .caller-say'); return !!x && getComputedStyle(x).display !== 'none'; }); await p.do(() => DEEPWATER.setSpeed(0)); await still(p);
  const alone = await speaks(); await p.do(async () => { (await import('/src/ui/news.js')).hear({ kind: 'died', tone: 'bad', who: [], text: 'A line of news that is long enough to fill two rows of the card at the top.' }); DEEPWATER.draw(); }); await still(p); await see('news over a face');
  ok(alone && /A line of news/.test(await card(p)) && await speaks(), 'far: while there is a card the face still says that they are there', `${alone} ${await card(p)}`);
  ok(await p.do(() => { const box = document.getElementById('caller'), was = box.dataset.id; box.dataset.id = 'home 1'; const says = getComputedStyle(box.querySelector('.caller-say')).display; box.dataset.id = was; return !box.hidden && says === 'none'; }), 'far: what any other face says waits for the card');
  await p.do(async () => { (await import('/src/ui/news.js')).resetNews(); DEEPWATER.draw(); }); ok(await speaks(), 'far: and it speaks again once the card is gone');
  const id = await state(p, (s) => s.fight.id); await tap(p, '.speed[data-speed="8"]'); await see('there');
  await p.do(() => { window.opened = 0; new MutationObserver(() => { if (document.querySelector('#sheet-root .sheet')) window.opened++; }).observe(document.getElementById('sheet-root'), { childList: true }); });
  const tick = await p.do(() => DEEPWATER.game.loop.tick), began = Date.now();
  await p.page.waitForFunction((id) => DEEPWATER.store.state.fight?.id !== id, id, { timeout: 60000 }); const took = Date.now() - began, ran = await p.do(() => DEEPWATER.game.loop.tick) - tick;
  ok(ran > 0 && ran > (took / 1000) * 2, 'far: the clock ran all the while', `${ran} ticks in ${took} ms`);
  await p.wait(700); await see('gone on');
  ok(!await p.do(() => window.opened) && !await open(p) && await p.do(() => DEEPWATER.speedNow()) === 8, 'far: a fight nobody watched opened no page and slowed nothing down', `${await open(p)} ${await p.do(() => DEEPWATER.speedNow())}`);
  await tap(p, '#day'); ok(await state(p, (s) => s.diary.at(-1).news.some((n) => ['fight', 'far', 'home'].includes(n.kind))) && await open(p) === 'today', 'far: what came of it is in Today', await says(p));
});

/** A friend: a gift, an invitation, the train there, and the Laboratory at work on what they have. */
const friends = on('friends', copy(FREE, (s) => {
  const spare = Object.values(s.silo.rooms).filter((r) => ['recycling', 'market', 'clinic', 'music_hall', 'schoolhouse'].includes(r.type) && r.staff.length >= 3), is = (type) => Object.values(s.silo.rooms).some((r) => r.type === type && r.staff.length);
  for (const type of ['radio_room', 'station', 'laboratory']) if (!is(type)) { const r = spare.pop(); r.type = type; r.name = null; r.busyUntil = null; }
  Object.assign(s.won, { station: 1, laboratory: 1 }); delete s.won.orchard; s.study = s.line = null; s.guests = []; s.group = null; s.flags.groupAt = s.flags.legendAt = s.clock.day; s.raids.coming = null; s.raids.next = s.clock.day + 9; // nobody else at the Gate meanwhile
  Object.assign(s.silos[SELBY], { stance: 'friend', liking: 60, wins: 0, taken: false }); Object.assign(s.silos[HOLLIS], { stance: 'wary', liking: 0, asked: 0, taken: false });
}), async (p, see) => {
  const page = async (n) => { await shut(p); await tap(p, '.nav-btn[data-panel=world]'); await tap(p, `.choice[data-silo="${n}"]`); };
  await page(SELBY); await see('friend');
  ok(/Friend/.test(await says(p)) && await has(p, '[data-act=study]') && await has(p, '[data-act=line]') && await has(p, '[data-act=invite]'), 'friends: a friend can be worked out, visited by train and asked to come', await says(p));
  const like = () => state(p, (s, n) => s.silos[n].liking, SELBY), was = await like(); await press(p, 'gift');
  ok(await like() > was, 'friends: a gift is remembered', await says(p));
  await press(p, 'study'); ok(await state(p, (s, n) => s.study?.silo === n, SELBY), 'friends: the Laboratory is at it', await says(p));
  await press(p, 'line'); ok(await state(p, (s, n) => s.line?.silo === n, SELBY), 'friends: and the train goes there', await says(p)); await see('all of it');
  await page(HOLLIS); await press(p, 'invite'); ok(await state(p, (s, n) => s.guests.some((g) => g.silo === n), HOLLIS), 'friends: people of an unhappy silo come when they are asked', await says(p));
  await tap(p, '.sheet:last-child .sheet-back'); await see('on their way'); ok(/people from Hollis At the Gate (tomorrow|on day \d+)/.test(await says(p)), 'friends: and World says that they are coming', await says(p)); await shut(p);
  // The study is done tomorrow, and the train is due the day after: where beds are free nobody who gets off it waits at the Gate for long.
  await p.do(() => { const s = DEEPWATER.store.state; s.study.ready = s.clock.day + 1; s.line.next = s.clock.day + 2; s.guests = []; }); await hurry(p, 6);
  ok(await comes(p, 'home'), 'friends: the Laboratory has done it, and a face says so', `${await open(p)} ${JSON.stringify(await face(p))}`);
  await tap(p, '#caller'); await see('worked out');
  ok(/Laboratory/.test(await says(p)) && await state(p, (s) => !!s.won.orchard && !s.study), 'friends: without a fight', await says(p));
  await press(p, 'next'); await see('build it');
  ok(await open(p) === 'build' && /^\D*Orchard/.test(await says(p)) && await has(p, '[data-act=build]'), 'friends: an Orchard can be built at once', await says(p)); await shut(p);
  if (ok(await comes(p, 'group') && await state(p, (s) => s.group.from === 'train'), 'friends: people got off the train', await state(p, (s) => JSON.stringify([s.group && [s.group.from, s.group.silo], s.line, s.diary.slice(-2).flatMap((d) => d.news).filter((n) => n.kind === 'train' || n.kind === 'group').map((n) => n.text)])))) { await tap(p, '#caller'); await see('off the train'); ok(/from Selby/.test(await says(p)), 'friends: from Selby', await says(p)); }
});

const word = on('word', copy(THEN.question, (s) => { s.group = s.door = null; }), async (p, see) => {
  ok(!await open(p) && /word/.test(await p.do(() => document.getElementById('caller').ariaLabel)), 'word: a question waits at the edge, and opens nothing by itself', `${await open(p)}, ${await p.do(() => document.getElementById('caller').ariaLabel)}`);
  await tap(p, '#caller'); await see('asked');
  const costs = await p.do(async () => (await import('/src/sim/questions.js')).waiting(DEEPWATER.store.state).answers.map((a) => a.cost?.scrap || 0)), shown = await p.do(() => [...document.querySelectorAll('.s-question [data-act^=answer]')].map((b) => Number(b.querySelector('.price, .cost')?.textContent || 0)));
  ok(costs.some(Boolean) && costs.join() === shown.join(), 'word: each answer says what it costs', `${costs} and it says ${shown}: ${await says(p)}`);
  const does = await p.do(async () => { const { waiting } = await import('/src/sim/questions.js'); return waiting(DEEPWATER.store.state).answers.map((a, i) => [a, document.querySelector(`.s-question [data-act=answer-${i}]`).textContent]).filter(([a]) => a.ok).map(([{ does, later, risk }, said]) => [said, does || (later ? 'You will hear more about it.' : ''), risk ? `${risk} times in 10 it goes wrong.` : '']); });
  ok(does.every(([said, good, bad]) => said.includes([good, bad].filter(Boolean).join(' '))), 'word: and what it brings, and only then how often it goes wrong', JSON.stringify(does));
  const was = await state(p, (s) => s.stores.scrap), n = costs.findIndex(Boolean);
  await press(p, `answer-${n}`); await see('answered');
  ok(await state(p, (s) => !s.questions.open) && await state(p, (s) => s.stores.scrap) <= was - costs[n] && await has(p, '[data-act=ok]'), 'word: it is answered, and says what came of it', await says(p));
  await press(p, 'ok'); ok(!await open(p) && await p.do(() => document.getElementById('caller').hidden), 'word: and is gone');
  // One that may go wrong: it says what for.
  await show(p, copy(THEN.question, (s) => { s.group = s.door = null; s.questions.open = { ...s.questions.open, id: 'haircut' }; })); await tap(p, '#caller'); await see('a risk');
  ok(/^.*People are happier for 3 days\. 4 times in 10 it goes wrong\./.test(await says(p, '[data-act=answer-0]')), 'word: a risk says what it is worth', await says(p));
});

const raided = (strength) => copy(THEN.raid, (s) => { s.group = s.door = s.questions.open = null; s.stores.scrap = 5000; if (strength) s.raids.coming.strength = strength; });
const raid = on('raid', raided(12), async (p, see) => {
  const before = await state(p, (s) => s.raids.count), said = await says(p, '#next'), attack = async () => { await tap(p, '.speed[data-speed="8"]'); await p.page.waitForSelector('.s-fight', { timeout: 60000 }); await p.wait(BAL.feel.strayMs + 100); await still(p); };
  ok(/this evening/.test(said) && await p.page.locator('#next:not([hidden]) .foe').count() === 1, 'raid: who is coming and when is seen without opening anything', said); await see('coming');
  await tap(p, '#next'); ok(await open(p) === 'door' && /this evening/.test(await says(p)), 'raid: and leads to the page of the Gate', await says(p)); await see('the Gate'); await shut(p);
  await hurry(p, 4); await attack(); await see('plan');
  ok(await p.page.locator('.plan').count() === 3 && await p.do(() => document.querySelector('[data-act=fight]').ariaDisabled !== 'true' && document.querySelectorAll('.plan[aria-checked=true]').length === 1), 'raid: it opens by itself: how hard to push, and steady is picked already', await says(p));
  await tap(p, '.plan'); await see('picked'); await press(p, 'fight'); await p.wait(1200); await see('on');
  if (await has(p, '[data-act=ask]')) { await press(p, 'ask'); await see('pull back'); await press(p, 'stay'); }
  if (await has(p, '[data-act=skip]')) await press(p, 'skip'); // the one outside is watched to its end
  await p.page.waitForSelector('.s-fight [data-act=back]', { timeout: 90000 }); await still(p); await see('held');
  ok(/You held the Gate/.test(await says(p)) && await state(p, (s) => !s.fight && !s.raids.coming), 'raid: at the end it says how it went', await says(p));
  await p.wait(BAL.feel.strayMs); await press(p, 'back');
  ok(!await open(p) && await state(p, (s) => s.raids.count) === before + 1 && await state(p, (s) => !s.wait) && await p.do(() => DEEPWATER.speedNow()) === 8, 'raid: and the silo goes on, as fast as it was', await state(p, (s) => JSON.stringify([s.raids.count, s.wait, DEEPWATER.speedNow(), document.getElementById('card-row').textContent, document.querySelector('.sheet')?.className])));

  // Far too many of them: they get in, are seen on the stair, and what they did can be put right.
  const many = quiet(AGES[22], (s) => { rich(s); s.raids.coming = { ...THEN.raid.raids.coming, day: 22, strength: 4000 }; });
  await show(p, many); await attack(); await press(p, 'fight'); await p.page.waitForSelector('.s-fight [data-act=skip]', { timeout: 30000 }); await press(p, 'skip');
  await p.page.waitForSelector('.s-fight [data-act=walk]', { timeout: 30000 }); await still(p); await see('they got in'); await p.wait(BAL.feel.strayMs); await press(p, 'walk');
  if (await p.page.waitForFunction(() => document.body.classList.contains('walking') || document.querySelector('.s-after'), null, { timeout: 8000 }).then(() => p.do(() => !document.querySelector('.s-after')))) { ok(await p.do(() => getComputedStyle(document.getElementById('controls')).visibility) === 'hidden', 'raid: while they run down the stair nothing lies on the silo'); await see('on the stair'); await touch(p, p.width / 2, p.height * 0.7); }
  await p.page.waitForSelector('.s-after', { timeout: 30000 }); await still(p); await see('what they did');
  ok(/What they did/.test(await says(p)) && await state(p, (s) => Object.values(s.silo.rooms).some((r) => r.wrecked)), 'raid: they got in, and what they did is said', await says(p));
  await p.wait(BAL.feel.strayMs); await press(p, 'mend-all'); await still(p);
  ok(!await open(p) && await state(p, (s) => !Object.values(s.silo.rooms).some((r) => r.wrecked) && !s.wait), 'raid: all of it is put right with one button, and the silo goes on', await says(p));

  // Nobody has to watch: they are paid.
  await show(p, many); await attack();
  const { scrap, alive } = await state(p, (s) => ({ scrap: s.stores.scrap, alive: Object.keys(s.people).length })); await press(p, 'pay');
  ok(!await open(p) && await state(p, (s) => !s.fight && !s.raids.coming) && await state(p, (s) => s.stores.scrap) < scrap && await state(p, (s) => Object.keys(s.people).length) === alive, 'raid: or they are paid to go away, and nobody has to watch', await card(p));
});

// ------------------------------------------------------------- the clock ---

const clock = on('clock', quiet(AGES[8]), async (p, see) => {
  const ticks = async (ms = 1600) => { const at = () => p.do(() => [DEEPWATER.game.loop.tick, performance.now()]), [a, t] = await at(); await p.wait(ms); const [b, u] = await at(); return ((b - a) * 1000) / (u - t); }; // in a second
  const speed = (n) => tap(p, `.speed[data-speed="${n}"]`);
  await p.do(() => { const s = DEEPWATER.store.state; DEEPWATER.store.dispatch({ type: 'STORES', add: { scrap: 500 } }); s.clock.tickOfCycle = 0; });
  const at1 = await ticks(3000); await speed(3); const at3 = await ticks(2400); await speed(8); const at8 = await ticks(2400); await speed(0); const at0 = await ticks(1200); await see('paused');
  ok(at1 > 0.3 && at1 < 1.5 && at3 > at1 * 1.5 && at8 > at3 * 1.5 && at0 === 0, 'clock: 1, 3 and 8 times as fast, and standing still', [at1, at3, at8, at0].map((n) => n.toFixed(1)).join());
  await speed(8); await tap(p, '.nav-btn[data-panel=people]');
  ok(await ticks(1200) === 0, 'clock: it stands still while a page is open'); await tap(p, '.sheet-shut');
  await p.wait(BAL.time.waitAfterMs); ok(await ticks() > at1 * 2, 'clock: and goes on at the speed it was');
  // The first time a bar turns red it slows down, once, and says why.
  const starve = () => p.do(() => { const s = DEEPWATER.store.state; for (const r of Object.values(s.silo.rooms)) if (r.type === 'hydroponics') DEEPWATER.store.dispatch({ type: 'ROOM', id: r.id, patch: { wrecked: true } }); });
  await starve(); await p.wait(500); await see('red');
  const slowed = await p.do(() => DEEPWATER.speedNow()) === 1;
  await p.page.waitForFunction(() => /slowed down/.test(document.getElementById('card-row').textContent), null, { timeout: 8000 }).catch(() => {}); // a line that is being said is let finish
  ok(slowed && /food/i.test(await card(p)), 'clock: when a bar turns red it is back to its usual speed, and says why, also one that was red on the first morning', await card(p));
  ok(await p.do(() => { const box = document.getElementById('caller'), was = box.hidden; box.hidden = false; const is = getComputedStyle(box).visibility, wide = document.querySelector('.card .card-why').offsetWidth; box.hidden = was; return is === 'hidden' && wide > 180; }), 'clock: and while it does nobody at the edge is in its way');
  await speed(8); await p.wait(900); ok(await p.do(() => DEEPWATER.speedNow()) === 8, 'clock: and after that it is as fast as the player likes');
  await p.do(() => { DEEPWATER.BAL.time.awayMs = 800; }); await p.page.waitForSelector('.s-away'); await p.do(() => { DEEPWATER.BAL.time.awayMs = 360000; }); await still(p); await see('away');
  ok(await ticks(1200) === 0, 'clock: with nobody there it waits'); await p.wait(BAL.feel.strayMs); await press(p, 'ok'); await p.wait(BAL.time.waitAfterMs);
  ok(await ticks() > 0, 'clock: and goes on when they are back');
});

/** The silo under a finger: dragged, flicked, pinched, tapped twice, and the strip down the side. */
const hands = on('hands', quiet(AGES[45]), async (p) => {
  await p.do(() => DEEPWATER.setSpeed(0));
  const cam = () => p.do(() => { const r = DEEPWATER.renderer; return { y: r.camY, scale: r.scale, zoom: r.zoom }; }), x = p.width / 2, y = p.height * 0.62;
  let was, now, go;
  // A flick is quick, and a busy machine may be too slow to make one: it gets a few tries.
  for (let i = 0; i < 4 && !(now?.y > go?.y + 1); i++) { was = await cam(); await fingers(p, line([x, y], [x, y - 120], 5), { each: 8 }); go = await cam(); await p.wait(500); now = await cam(); }
  ok(go.y > was.y + 20 && now.y > go.y + 1, 'hands: a finger drags the silo, and a flick runs on', `${was.y}, ${go.y}, ${now.y}`);
  ok(await p.do(() => scrollY === 0) && !await open(p), 'hands: without moving the page or opening anything');
  was = await cam(); await fingers(p, Array.from({ length: 9 }, (_, i) => [[x - 30 - i * 9, y], [x + 30 + i * 9, y]])); await p.wait(500); now = await cam();
  ok(now.zoom > was.zoom + 0.3, 'hands: two fingers go close', `${was.zoom} then ${now.zoom}`);
  for (let i = 0; i < 4 && now.zoom > 1.01; i++) { await shut(p); await p.page.touchscreen.tap(x, y); await p.page.touchscreen.tap(x, y); await p.wait(700); now = await cam(); }
  ok(now.zoom <= 1.01 && !await open(p), 'hands: and two taps step back to whole floors', JSON.stringify(now));
  const g = await p.do(() => { const r = document.getElementById('depth-gauge').getBoundingClientRect(); return { x: r.x + r.width / 2, top: r.top, bottom: r.bottom }; });
  await fingers(p, line([g.x, g.top + 20], [g.x, g.bottom - 60])); await p.wait(400); was = now; now = await cam();
  ok(now.y > was.y + 100, 'hands: the strip down the side goes all the way down', `${was.y} then ${now.y}`);
  // A tap that is made twice presses one thing.
  const b = await p.page.locator('.nav-btn[data-panel=build]').boundingBox(), busy = () => state(p, (s) => Object.values(s.silo.rooms).filter((r) => r.busyUntil).length), had = await busy();
  for (const down of [b.height / 2, 8]) await p.page.touchscreen.tap(b.x + b.width / 2, b.y + down);
  await still(p);
  ok(await p.do(() => !document.querySelector('.kind.on')) && await busy() === had, 'hands: a double tap does not press what the first one opened', await says(p));
});

// ------------------------------------------------- leaving, and coming back ---

const keep = on('keep', quiet(AGES[22], rich), async (p, see) => {
  const is = () => state(p, (s) => JSON.stringify([s.clock.tick, s.stores.scrap, Object.keys(s.people).length, s.meta.siloName, Object.values(s.silo.rooms).map((r) => r.type + r.rank)]));
  await tap(p, '#gear'); await see('settings');
  await p.page.fill('.silo-name', 'Long Stair'); await p.page.locator('.silo-name').blur(); await still(p); // the page is drawn again with the new name
  await tap(p, '.set-row:has-text("Bigger text")'); await tap(p, '.set-row:has-text("Less movement")'); await see('settings large');
  ok(await p.do(() => document.documentElement.classList.contains('large-text') && document.body.classList.contains('reduced-motion')), 'keep: bigger text and less movement are there at once');
  const file = await tap(p, '.set-row:has-text("Save a copy as a file")', 'download'), path = await file.path(), text = await readFile(path, 'utf8');
  ok(JSON.parse(text).state.meta.siloName === 'Long Stair' && file.suggestedFilename() === 'deepwater-day22.json', 'keep: the silo goes out to a file', file.suggestedFilename());
  // A phone with a share sheet gets that instead, and closing it again is no trouble.
  const shared = async (closed) => { await p.do((no) => { navigator.canShare = () => true; navigator.share = async ({ files: [f] }) => { window.GOT = navigator.userActivation.isActive && f.name; if (no) throw new DOMException('closed', 'AbortError'); }; }, closed); await tap(p, '.set-row:has-text("Save a copy as a file")'); return p.do(() => [window.GOT, /Done/.test(document.querySelector('.s-settings').innerText)].join()); };
  await shut(p); await tap(p, '#gear'); const gave = [await shared(true), await shared(false)];
  ok(gave.join(' ') === 'deepwater-day22.json,false deepwater-day22.json,true', 'keep: or by the share sheet, straight from the tap', gave.join(' '));
  await shut(p); await p.do(() => DEEPWATER.setSpeed(0));
  // Closed a moment after something was paid for.
  const n = await state(p, (s) => Object.values(s.silo.rooms).find((r) => ['recycling', 'hydroponics', 'park'].includes(r.type) && r.rank < 3 && !r.busyUntil).floor);
  await tapLevel(p, n); await press(p, 'raise'); const left = await is();
  await p.page.reload(); await atTitle(p); await still(p); await see('title');
  ok(/Long Stair/.test(await says(p, '#title')) && /day 22/i.test(await says(p, '#title')), 'keep: the title knows the silo', await says(p, '#title'));
  await tap(p, '#title-new'); await still(p); await see('replace'); ok(/All of it goes for good/.test(await says(p, '#title')), 'keep: a new one over it is asked about first', await says(p, '#title')); await tap(p, '.title-btn:has-text("Keep my silo")');
  await enter(p); await p.do(() => DEEPWATER.setSpeed(0));
  const now = await is(), [tick, ...rest] = JSON.parse(now), [was, ...before] = JSON.parse(left);
  ok(tick >= was && tick - was < 20 && JSON.stringify(rest) === JSON.stringify(before), 'keep: it is the same silo at the same moment', `${now.slice(0, 80)} and it was ${left.slice(0, 80)}`); // a slow machine is a few ticks late with standing still
  ok(await p.do(() => document.documentElement.classList.contains('large-text') && document.body.classList.contains('reduced-motion')), 'keep: with the settings as they were');

  // Starting again is asked twice, with the safe button under the finger the second time.
  await tap(p, '#gear'); await tap(p, '.s-settings .act:has-text("Start again")'); await see('again');
  const b = await p.page.locator('[data-act=again]').boundingBox(), at = [b.x + b.width / 2, b.y + b.height / 2];
  await touch(p, ...at); await touch(p, ...at); await still(p);
  ok(await open(p) === 'settings' && await state(p, (s) => s.clock.day === 22), 'keep: two taps on "Start again" keep the silo', await says(p));
  await tap(p, '.s-settings .act:has-text("Start again")'); await press(p, 'again');
  await p.ctx.addInitScript(() => Object.defineProperty(Navigator.prototype, 'standalone', { get: () => false })); // an iPhone, and not from its Home Screen
  await tap(p, '[data-act=sure]', 'load'); await atTitle(p);
  ok(/Home Screen/.test(await says(p, '.title-sub')), 'keep: an iPhone is told where a silo is safe, before one is begun', await says(p, '#title'));
  ok(await p.do(() => !document.getElementById('title-new') && !!document.querySelector('[data-difficulty=calm]')), 'keep: and then it is gone, and the title offers a new one', await says(p, '#title'));
  // And back from the file.
  await tap(p, '#title-settings');
  const picker = await tap(p, '.set-row:has-text("Open a silo from a file")', 'filechooser');
  await Promise.all([p.page.waitForEvent('load'), picker.setFiles(path)]); await atTitle(p); await enter(p);
  ok(await state(p, (s) => s.meta.siloName === 'Long Stair' && s.clock.day === 22), 'keep: the file opens again as the silo it was');
});

const ending = on('ending', quiet(AGES[45]), async (p, see) => {
  const end = (id, reason = 'won') => p.do(({ id, reason }) => { const D = DEEPWATER; if (reason === 'empty') { const s = structuredClone(D.store.state); s.people = {}; for (const r of Object.values(s.silo.rooms)) r.staff = []; D.game.reset(s); } D.store.dispatch({ type: 'GAME_OVER', reason, ending: id, text: '' }); D.game.over(); }, { id, reason });
  for (const [id, title] of [['friends', 'The Ring'], ['taken', 'The Fist'], ['record', 'The Origin Record']]) {
    await end(id); await p.page.waitForSelector('.ending'); await still(p); await see(id);
    ok((await says(p, '.ending')).includes(title), `ending: ${title} is told`, await says(p, '.ending'));
    await tap(p, '.end-foot .act:has-text("Stay with them")');
    ok(!await p.page.locator('.ending').count() && await state(p, (s) => !s.meta.gameOver && s.clock.day === 45), 'ending: and the silo goes on after it');
  }
  const tick = await p.do(() => DEEPWATER.game.loop.tick); await p.wait(2200); ok(await p.do(() => DEEPWATER.game.loop.tick) > tick, 'ending: with the clock running');
  await end(null, 'empty'); await p.page.waitForSelector('.ending'); await still(p); await see('empty');
  ok(!/Stay with them/.test(await says(p, '.ending')), 'ending: with nobody left there is only a new silo', await says(p, '.ending'));
  await tap(p, '.end-foot .act', 'load'); await atTitle(p); await enter(p);
  ok(await state(p, (s) => s.clock.day === 1 && Object.keys(s.people).length === 20), 'ending: which is a new one');
});

// ------------------------------------------------------------------ all of it ---

const parts = { raid, outside, first, floors, top, keep, friends, people, ending, clock, gate, far, hands, arrows, homes, small, word }; // the longest first
const only = process.argv.find((a) => a.startsWith('--only='))?.slice(7).split(',');
const queue = Object.entries(parts).filter(([name]) => !only || only.includes(name));
// Three at a time, or fewer on a small machine: more than that and the clock's own timings start to slip.
await Promise.all(Array.from({ length: Math.max(1, Math.min(3, cpus().length - 1)) }, async () => {
  while (queue.length) {
    const [name, play] = queue.shift(), began = Date.now();
    try { await play(); } catch (e) { ok(false, `${name} could be played to the end`, `${e.message.split('\n').slice(0, 6).join('\n       ')}\n       ${e.stack.match(/browser\.mjs:\d+/)?.[0] || ''}`); }
    console.log(`     ${name} took ${((Date.now() - began) / 1000).toFixed(0)}s`);
  }
}));
await host.stop();
finish();
