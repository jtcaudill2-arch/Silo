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
import { Rng } from '../src/core/rng.js';
import { apply, addRoom } from '../src/core/reducers.js';
import { makeGroup } from '../src/sim/people.js';
import { waiting } from '../src/sim/groups.js';
import { waiting as question } from '../src/sim/questions.js';
import { squadsHome } from '../src/sim/fights.js';
import { grandsLeft } from '../src/sim/build.js';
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
  lodgers: (s) => !s.fight && squadsHome(s).length && s.silo.floors.some((f) => f.lodgers?.id === 'squatters'),
  grand: (s) => !s.fight && grandsLeft(s) > 0,
  far: (s) => s.fight?.quiet,
});

const host = await start();
const state = (p, fn, arg) => p.do(`(${fn})(DEEPWATER.store.state, ${JSON.stringify(arg)})`);
const card = (p) => says(p, '#card-row');
/** A phone with this silo on it, and what is wrong with it once `play` is over. */
const on = (name, silo, play) => async () => {
  const p = await phone(host), w = watcher(p, name);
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
  const seed = await state(p, (s) => s.meta.seed);
  ok(await state(p, (s) => s.meta.siloName === 'Rivet Deep' && s.meta.difficulty === 'calm' && Object.keys(s.people).length === 20), 'first: it is called what the player calls it, and is as hard as they said', `seed ${seed}`);
  await still(p); await see('start');

  // The two cards. Nothing is picked for them, and any level will do.
  ok(/Farm and a Water Plant/.test(await card(p)) && /clock starts/.test(await says(p, '#controls')), 'first: the card says what is needed first, and that the clock waits', await card(p));
  await tap(p, '#card-go'); await see('build');
  ok(await open(p) === 'build' && await p.do(() => document.querySelectorAll('.kind.helps').length === 2 && !document.querySelector('.kind.on') && !document.querySelector('[data-act=build]')), 'first: Build has the two marked and neither picked');
  await tap(p, '.kind[data-type=hydroponics]'); await see('picked');
  ok(await p.do(() => DEEPWATER.renderer.plan?.type === 'hydroponics'), 'first: what is picked stands on its level in the silo');
  await tapLevel(p, 4);
  ok(await p.do(() => DEEPWATER.renderer.plan?.floor === 4) && /level 4/.test(await says(p)), 'first: a tap on another empty level moves it there', await says(p));
  await press(p, 'build');
  ok(await state(p, (s) => s.silo.rooms[4]?.type === 'hydroponics' && s.stores.scrap) === BAL.stores.start * BAL.difficulty.calm.stores - 40 && !await open(p), 'first: it is being built, and paid for');
  ok(/Water Plant/.test(await card(p)) && await state(p, (s) => s.wait === 'start'), 'first: then the other one, with the clock still waiting', await card(p));
  await tapLevel(p, 6);
  ok(/Build on level 6/.test(await says(p)), 'first: a tap on an empty level is a way to build there too', await says(p));
  await tap(p, '.kind[data-type=water_reclaimer]'); await press(p, 'build');
  ok(await state(p, (s) => s.wait === null) && await p.do(() => document.querySelectorAll('.speed').length === 4), 'first: with both under way the clock starts, and all its speeds are there');
  await see('yours'); await tap(p, '#card-go');
  ok(!await card(p) && await p.do(() => !!document.getElementById('help')) && await state(p, (s) => s.guide.done), 'first: the last card is read, and there are no more of them', await card(p));

  // A change of mind, both ways, and a level chosen for before it is open.
  const had = await state(p, (s) => s.stores.scrap), scrap = () => state(p, (s) => s.stores.scrap);
  await tap(p, '.nav-btn[data-panel=build]'); await tap(p, '.lvl-btn[data-floor="5"]'); await tap(p, '.kind[data-type=park]'); await press(p, 'build');
  ok(/Park on level 5/.test(await card(p)), 'first: the card says what was done', await card(p));
  await see('done'); await tap(p, '.card-act');
  ok(await scrap() >= had && !await state(p, (s) => s.silo.rooms[5]), 'first: Undo gives it all back', `${had}, then ${await scrap()}`);
  await tapLevel(p, 5); await tap(p, '.kind[data-type=park]'); await press(p, 'build');
  await tapLevel(p, 5); await see('building');
  ok(/being built/.test(await says(p)), 'first: a level being built says so and when it is ready', await says(p));
  await press(p, 'undo');
  ok(await scrap() >= had && !await state(p, (s) => s.silo.rooms[5]), 'first: and changing your mind on its own page does the same');
  ok(await open(p) === 'build' && /Build on level 5/.test(await says(p)) && !/asleep/.test(await says(p)), 'first: and then something else can be chosen for it', await says(p));
  await press(p, 'open-levels');
  ok(await state(p, (s) => s.silo.digging?.floor === 9) && /level 9/.test(await says(p)) && /being opened/.test(await says(p)), 'first: three more levels are opened, and there is something to choose for at once', await says(p));
  await tap(p, '.kind[data-type=recycling]'); await press(p, 'build');
  ok(await state(p, (s) => s.silo.digging.plans[9]?.to === 'recycling'), 'first: what goes on one is chosen while it is being cut');

  await tap(p, '.speed[data-speed="8"]'); await hurry(p, 12);
  await p.page.waitForFunction(() => DEEPWATER.store.state.clock.day >= 3, null, { timeout: 60000 });
  await p.do(() => DEEPWATER.setSpeed(0)); await still(p); await see('third-day');
  const now = await state(p, (s) => ({ rooms: Object.values(s.silo.rooms).map((r) => `${r.floor} ${r.type}${r.busyUntil ? ' busy' : ''} ${r.staff.length}`), people: Object.keys(s.people).length, dead: s.graves.length, open: s.silo.floors.filter((f) => f.open).length }));
  ok(!await open(p), 'first: and on the third day nothing has come up by itself', await says(p));
  ok(now.open === 11 && now.rooms.some((r) => /^9 recycling \d/.test(r)) && now.people >= 20 && !now.dead && now.rooms.some((r) => /^4 hydroponics [1-9]/.test(r)), 'first: what was chosen has been built, and people have gone to work in it by themselves', `seed ${seed}: ${JSON.stringify(now)}`);
  await tap(p, '#day'); await see('today');
  ok(/Day 1/.test(await says(p)) && /Water Plant on level 6 is ready/.test(await says(p)), 'first: the day at the top opens what has happened', await says(p));
  none([...new Set(bad)], 'first: everything on the way fits, reads and can be pressed');
  none([...new Set(p.errors)], 'first: without an error');
  await p.ctx.close();
}

// -------------------------------------------------------------- the levels ---

const levels = on('levels', quiet(AGES[22], (s) => {
  rich(s);
  const empty = s.silo.floors.filter((f) => f.open && !s.silo.rooms[f.n] && !f.lodgers), last = s.silo.floors.filter((f) => f.open).at(-1).n;
  for (const f of s.silo.floors.slice(last, last + 4)) { f.open = true; f.opened = s.clock.day; empty.push(f); }
  empty[0].thief = 77; empty[1].asleep = 6;
  Object.values(s.silo.rooms).find((r) => r.type === 'cafeteria').wrecked = true;
  Object.assign(Object.values(s.silo.rooms).find((r) => r.type === 'hydroponics'), { rank: 1, name: null, busyUntil: 0 }); // one that can still be made better
  s.silo.digging = null;
}), async (p, see) => {
  await p.do(() => DEEPWATER.setSpeed(0));
  const floorOf = (is) => p.do(`(${is})(DEEPWATER.store.state)`), room = (n) => state(p, (s, k) => s.silo.rooms[k], n);
  const at = async (name, n, want, act) => {
    const there = n && await tapLevel(p, n), text = await says(p);
    await see(name);
    ok(there && want.test(text) && (!act || await has(p, `[data-act^=${act}]`)), `levels: ${name} says what it is, and what can be done`, `level ${n}: ${await open(p)}, ${text.slice(0, 200)}`);
  };
  // Better, a name, another place, and somewhere else.
  const farm = await floorOf((s) => Object.values(s.silo.rooms).find((r) => r.type === 'hydroponics' && r.rank === 1)?.floor);
  await at('a farm', farm, /Farm.*Feeds \d+/, 'raise-2');
  const scrap = await state(p, (s) => s.stores.scrap); await press(p, 'raise-2');
  ok((await room(farm)).rank === 2 && await state(p, (s) => s.stores.scrap) < scrap, 'levels: a level is made better, on the spot'); await see('better');
  await press(p, 'rename'); await see('rename');
  await p.page.fill('#level-name', 'Green Hall'); await press(p, 'save-name');
  ok((await room(farm)).name === 'Green Hall' && /Green Hall/.test(await says(p)), 'levels: and called what the player likes', await says(p));
  await press(p, 'swap'); await see('swap');
  const other = await p.do(() => Number(document.querySelector('.swap-row').dataset.floor));
  await tap(p, `.swap-row[data-floor="${other}"]`); await see('swapping'); await press(p, 'swap');
  ok((await room(other)).name === 'Green Hall' && /changed places/.test(await card(p)), 'levels: it changes places with another', await card(p));
  await tap(p, '.card-act');
  ok((await room(farm)).name === 'Green Hall', 'levels: and back again');
  await tapLevel(p, farm); await press(p, 'turn'); await tap(p, '.kind[data-type=park]'); await see('turning'); await press(p, 'build');
  ok((await room(farm)).type === 'park', 'levels: or is turned into something else'); await tap(p, '.card-act');
  ok((await room(farm)).name === 'Green Hall' && (await room(farm)).rank === 2, 'levels: which can be undone, and nothing is lost by it');

  await at('homes', await floorOf((s) => Object.values(s.silo.rooms).find((r) => r.type === 'residences').floor), /to live in.*beds are taken.*Who lives here/, 'raise-'); await shut(p);
  await at('the gate', 1, /(You would|either way|get in|They would)/, 'mend-all');
  const stood = await state(p, (s) => s.gate.spots[0]?.what), wish = stood === 'bags' ? 'trap' : 'bags';
  await tap(p, '.sheet:last-child .spot[data-spot="0"]'); await see('beside the door'); await press(p, `put-${wish}`);
  ok(await state(p, (s, what) => s.gate.spots[0].what === what && s.gate.spots[0].ready > s.clock.day, wish), 'levels: something else is put beside the door, and stands there in the morning', `${stood}, ${wish}: ${await says(p)}`); await shut(p);
  await at('a barracks', await floorOf((s) => Object.values(s.silo.rooms).find((r) => r.type === 'barracks').floor), /Guarding the Gate/, 'squads'); await shut(p);
  const hit = await floorOf((s) => Object.values(s.silo.rooms).find((r) => r.wrecked).floor);
  await at('a wrecked one', hit, /Raiders wrecked it/, 'mend'); await press(p, 'mend');
  ok(!(await room(hit)).wrecked, 'levels: and it is put right'); await shut(p);
  const thief = await floorOf((s) => s.silo.floors.find((f) => f.thief).n);
  await at('somebody hiding', thief, /hiding here.*scrap every night/, 'thief'); await press(p, 'thief');
  ok(!await state(p, (s) => s.silo.floors.some((f) => f.thief)) && await open(p) === 'build', 'levels: they are shown out, and Build opens for the level', await says(p)); await shut(p);
  await at('people asleep', await floorOf((s) => s.silo.floors.find((f) => f.asleep).n), /6 people are asleep here/, 'build');
  await p.do(() => { const s = DEEPWATER.store.state; for (const f of s.silo.floors) f.asleep = 0; DEEPWATER.store.dispatch({ type: 'STORES', add: { scrap: 0 } }); }); await still(p); await see('they are up');
  ok(/There is nothing on it yet/.test(await says(p)) && !/asleep/.test(await says(p)) && await has(p, '[data-act=build]'), 'levels: and once they are up it is an empty level', await says(p)); await shut(p);
  const next = await floorOf((s) => s.silo.floors.find((f) => !f.open).n);
  await at('a sealed one', next, /shut/, 'open-levels'); await press(p, 'open-levels');
  ok(await state(p, (s) => s.silo.digging?.floor) === next && await open(p) === 'build', 'levels: it is opened, and Build asks what for', await says(p)); await shut(p);
  await tapLevel(p, next); ok(await open(p) === 'build' && new RegExp(`Build on level ${next}`).test(await says(p)), 'levels: so does a tap on it while the crew cuts', await says(p));
  await tap(p, '.kind[data-type=park]'); await press(p, 'build');
  await at('one being opened', next, /cutting through/, 'undo'); await shut(p);

  // Not enough power: the furthest from the Generators go dark, and say so.
  await p.do(() => { const s = DEEPWATER.store.state; for (const r of Object.values(s.silo.rooms)) if (r.type === 'generator_hall') DEEPWATER.store.dispatch({ type: 'ROOM', id: r.id, patch: { wrecked: true } }); });
  await still(p); await see('dark');
  const dark = await p.do(async () => { const { reckon } = await import('/src/sim/reckon.js'); return [...reckon(DEEPWATER.store.state).dark].map(Number)[0]; });
  await at('a dark one', dark, /It is dark.*not enough power/, 'power'); await press(p, 'power');
  ok(await p.do(() => document.querySelector('.kind.helps')?.dataset.type) === 'generator_hall', 'levels: and leads to a Generator', await says(p));
  await shut(p); await tap(p, '.nav-btn[data-panel=build]');
  ok(await p.do(() => { const [first] = document.querySelectorAll('.kind'); return first.dataset.type === 'generator_hall' && first.classList.contains('helps') && !document.querySelector('.kind.on'); }), 'levels: and it is first, with its mark, whichever way one comes to Build', await says(p));
});

const strangers = on('strangers', copy(THEN.lodgers, (s) => { s.group = s.door = s.questions.open = s.raids.coming = s.fight = s.wait = null; }), async (p, see) => {
  const n = await state(p, (s) => s.silo.floors.find((f) => f.lodgers).n);
  await tapLevel(p, n); await see('found');
  ok(/live here already/.test(await says(p)) && await has(p, '[data-act=clear]') && await has(p, '[data-act=invite]'), 'strangers: people behind a door can be given beds, or fought', await says(p));
  await press(p, 'clear'); await p.page.waitForSelector('.s-fight');
  ok(await state(p, (s) => s.fight?.where === 'level' && s.wait === 'fight'), 'strangers: and fighting them opens a fight');
});

const grand = on('grand', quiet(THEN.grand, (s) => { rich(s); Object.values(s.silo.rooms).find((r) => r.type === 'park').rank = 3; }), async (p, see) => {
  const n = await state(p, (s) => Object.values(s.silo.rooms).find((r) => r.type === 'park' && r.rank === 3).floor);
  await tapLevel(p, n); await see('asked'); await press(p, 'grand');
  ok(/Yes, this one/.test(await says(p)) && !await state(p, (s, n) => s.silo.rooms[n].grand, n), 'grand: it is for good, so it is asked twice', await says(p));
  await press(p, 'grand-sure'); await see('made');
  ok(await state(p, (s, n) => s.silo.rooms[n].grand, n) && /It is Grand/.test(await says(p)), 'grand: and then it is');
});

// -------------------------------------------------------------- the people ---

const gate = on('gate', THEN.roomy, async (p, see) => {
  const people = () => state(p, (s) => Object.keys(s.people).length), n = await people(), many = await state(p, (s) => s.group.people.length);
  ok(!await open(p) && await p.do(() => document.getElementById('caller').dataset.n) === String(many), 'gate: a group waits as a face at the edge, and opens nothing by itself');
  await tap(p, '#caller'); await see('all');
  ok(await open(p) === 'gate' && new RegExp(`${many} people at the Gate`).test(await says(p)), 'gate: it opens on all of them', await says(p));
  await press(p, 'in'); await see('in');
  ok(await people() === n + many && !await open(p) && await p.do(() => document.getElementById('caller').hidden), 'gate: and they all come in', `${n} and ${many}, now ${await people()}`);

  await show(p, THEN.tight);
  const some = await people(); await tapLevel(p, 1); await see('no beds');
  ok(await open(p) === 'gate' && /Let \d+ of them in/.test(await says(p)) && await has(p, '[data-act=homes]'), 'gate: a tap on the Gate opens them too, and with too few beds says how many there are beds for', await says(p));
  await press(p, 'homes');
  ok(await open(p) === 'build' && await p.do(() => document.querySelector('.kind.on')?.dataset.type) === 'residences', 'gate: Homes can be built first, while they wait', await says(p));
  await shut(p); await tap(p, '#caller'); await press(p, 'away');
  ok(await state(p, (s) => !!s.group), 'gate: sending them away is asked twice'); await press(p, 'away-sure');
  ok(await state(p, (s) => !s.group) && await people() === some, 'gate: and then they go, and nobody has come in');

  // The one worth a word is among those who get a bed, and the page still opens on the rest.
  await show(p, copy(THEN.tight, (s) => { const w = waiting(s), [one] = w.people; s.group.somebody = { id: one.id, text: `${one.firstName} is among them.` }; }));
  const all = await state(p, (s) => s.group.people.length); await tap(p, '#caller'); await press(p, 'in');
  const rest = await state(p, (s) => s.group?.people.length); await tap(p, '#caller'); await see('the rest');
  ok(rest > 0 && rest < all && await open(p) === 'gate' && new RegExp(`${rest} (person|people)`).test(await says(p)), 'gate: some come in, and the page opens again on those who wait', `${rest} of ${all}: ${await says(p)}`); await shut(p);

  await show(p, copy(THEN.legend, (s) => { s.group = null; }));
  const before = await people(); await tap(p, '#caller'); await see('legend');
  ok(await open(p) === 'meet', 'gate: somebody famous is met there', await says(p)); await press(p, 'in');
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
  ok(await open(p) === 'person' && (await says(p)).includes(`${who.first} ${who.last}`) && /Scrapyard, level|You put/.test(await says(p)), 'people: their page says who they are and where they work', await says(p));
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
  // Down two or three levels, to somewhere with jobs.
  let went = null;
  for (let i = 0; i < 4 && !went; i++) {
    one = await find(); if (!one) break;
    const goal = await p.do(({ room }) => { const r = DEEPWATER.renderer, s = DEEPWATER.store.state, box = document.getElementById('silo-canvas').getBoundingClientRect(); for (let y = box.bottom - 90; y > box.top + 40; y -= 8) { const h = r.hitTest(box.left + box.width * 0.3, y), t = h && s.silo.rooms[h.floor]; if (t && t.id !== room && !['airlock', 'residences', 'park'].includes(t.type) && !t.busyUntil && r.hitTest(box.left + box.width * 0.3, y - 14)?.floor === t.floor) return { x: box.left + box.width * 0.3, y: y - 7, to: t.id }; } return null; }, one);
    if (!goal) break;
    await fingers(p, line([one.x, one.y], [goal.x, goal.y]), { lift: true });
    if (await p.page.waitForFunction(({ id, to }) => { const q = DEEPWATER.store.state.people[id]; return q.pin && q.room === to; }, { id: one.id, to: goal.to }, { timeout: 2000 }).then(() => true, () => false)) went = goal; else { await shut(p); await p.wait(400); }
  }
  ok(went && /works at the|took/.test(await card(p)), 'people: held and carried to another level, they work there', `${JSON.stringify(one)} ${await card(p)}`);
  await see('carried');
});

const top = on('top', quiet(AGES[22]), async (p, see) => {
  const need = async (id) => { await tap(p, `.need[data-need=${id}]`); await see(id); return says(p); };
  const NEEDS = { homes: [/bed/, 'residences'], food: [/Food for/, 'hydroponics'], water: [/Water for/, 'water_reclaimer'], power: [/Power for/, 'generator_hall'], work: [/worker/, null] };
  for (const [id, [words, builds]] of Object.entries(NEEDS)) {
    const text = await need(id), said = await p.do(() => document.querySelector('.pair-up')?.ariaLabel || document.querySelector('.sheet').textContent);
    ok(await open(p) === 'need' && words.test(said), `top: the bar "${id}" opens on what it is made of`, `${said} / ${text}`);
    if (id === 'work' && /take them/.test(text + await says(p))) { ok(!await p.page.locator('.sheet:last-child [data-act=build]').count(), 'top: with jobs to spare nobody is told to build more of them'); await shut(p); continue; }
    await press(p, 'build');
    ok(await p.do(() => !document.querySelector('.kind.on')) && (!builds || await p.do(() => document.querySelector('.kind.helps')?.dataset.type) === builds), `top: and leads to Build, with what helps marked and nothing picked`, await says(p));
    await shut(p);
  }
  ok(/You would|It could go|They would/.test(await need('safety')) && await open(p) === 'door', 'top: Safety is the page of the Gate, which says how it would go', await says(p));
  if (await has(p, '[data-act=helps]')) { await press(p, 'helps'); await see('what would help'); ok(/With this it would be/.test(await says(p)), 'top: and what would help, by how much', await says(p)); }
  await shut(p);
  await tap(p, '.need[data-need=food]'); await tap(p, '.from'); ok(await open(p) === 'level', 'top: a level that makes it opens from there'); await tap(p, '.sheet:last-child .sheet-back');
  ok(await open(p) === 'need', 'top: and the way back is to the bar'); await shut(p);
  await tap(p, '.need[data-need=work]'); await touch(p, 195, 140); // a short one: a full page leaves only a finger's edge of the silo
  await p.wait(200);
  ok(!await open(p), 'top: a tap beside a sheet puts it away');
  await tap(p, '#mood'); await see('mood');
  const want = await p.do(() => document.querySelector('.want')?.dataset.type);
  ok(/People are/.test(await says(p)) && want, 'top: the face opens what people want', await says(p));
  await tap(p, '.want'); await see('want'); ok(want === 'quiet' ? await open(p) === 'level' : await p.do(() => document.querySelector('.kind.helps')?.dataset.type) === want, 'top: and a wish leads to where it is seen to', `${want}: ${await says(p)}`);
  await shut(p); await tap(p, '#scrap'); await see('scrap'); ok(/Every day/.test(await says(p)), 'top: the scrap says where it comes from', await says(p));
  await shut(p); await tap(p, '#people'); ok(await open(p) === 'need' && /Homes/.test(await says(p)), 'top: the number of people opens the Homes', await says(p));
  await shut(p); await tap(p, '#next'); await see('next'); ok(await open(p) === 'road' && /What comes next/.test(await says(p)), 'top: the line under the bars opens what comes next', await says(p));
  await shut(p); await show(p, quiet(THEN.grand));
  const spot = await p.do(async () => (await import('/src/sim/guide.js')).grandSpot(DEEPWATER.store.state).floor); ok(/Grand/.test(await p.do(() => document.getElementById('next').textContent)), 'top: a Grand place that has been earned is told of there'); await tap(p, '#next');
  ok(await open(p) === 'level' && (await p.do(() => document.querySelector('.sheet').textContent)).includes(String(spot)), 'top: and it leads to where the most people would live near it', await says(p)); await shut(p);

  // Whatever the help button says, Show me goes there.
  /** Nothing is short, and no Park is near anybody: the empty levels are all far down. */
  const noPark = quiet(AGES[8], (s) => {
    rich(s); s.gate.spots = ['turret', 'trap', null].map((what) => what && { what, ready: 1, broken: false }); s.silo.rooms[1].rank = 4;
    for (const r of Object.values(s.silo.rooms)) { if (['park', 'market'].includes(r.type)) r.type = 'recycling'; if (['barracks', 'hydroponics', 'water_reclaimer', 'generator_hall'].includes(r.type)) r.rank = 2; }
    const last = s.silo.floors.filter((f) => f.open).at(-1).n; for (const f of s.silo.floors.slice(last, last + 5)) f.open = true;
  });
  const poor = copy(THEN.tight, (s) => { s.stores.scrap = 500; }), full = quiet(AGES[22], (s) => { rich(s); for (const f of s.silo.floors) if (f.open && !s.silo.rooms[f.n]) f.open = false; });
  for (const [name, silo] of Object.entries({ 'a new day': quiet(AGES[8]), 'a group with no beds': poor, 'somebody famous': THEN.legend, 'no empty level': full, 'no Park near home': noPark, 'something wrecked': quiet(AGES[22], (s) => { rich(s); Object.values(s.silo.rooms).find((r) => r.type === 'market').wrecked = true; }) })) {
    await show(p, silo); await tap(p, '#help'); await see(`help ${name}`);
    const says_ = await says(p), goes = await p.do(async () => (await import('/src/sim/guide.js')).suggest(DEEPWATER.store.state).goes);
    if (name === 'no Park near home') ok(goes?.to === 'swap', 'top: with nobody near the empty level, help is to swap', says_);
    if (!goes) { ok(!await has(p, '[data-act=show]'), `top: help with ${name} says there is nothing to do`, says_); await shut(p); continue; }
    await press(p, 'show'); await see(`shown ${name}`);
    const got = await p.do(() => ({ picked: document.querySelector('.kind.on')?.dataset.type || null, floor: Number(document.querySelector('.lvl-btn.on')?.dataset.floor || /\d+/.exec(document.querySelector('.build-top h2')?.textContent)) || null, swap: document.querySelector('[data-act=swap]')?.textContent || '' })), sheet = await open(p);
    ok({ gate: ['gate', 'meet'], level: goes.floor === 1 ? ['door'] : ['level'], build: ['build'], open: ['build'], swap: ['swap'], gear: ['gets'], world: ['other'] }[goes.to].includes(sheet) && (goes.to !== 'build' || got.floor === goes.floor) && (!['build', 'open'].includes(goes.to) || got.picked === (goes.type || null)) && (goes.to !== 'swap' || got.swap.startsWith(`Swap ${goes.floor} and ${goes.with}`)), `top: help with ${name} shows what it says`, `${says_} went to ${sheet} ${JSON.stringify(got)}, for ${JSON.stringify(goes)}`);
    await shut(p);
  }

  // Two sets are waiting. The page of the help button is the same page after the first is given away, with the same button on it: it leads to the second.
  await show(p, quiet(AGES[22], (s) => { rich(s); s.silo.rooms[1].rank = 4; s.gate.spots = ['turret', 'trap', 'trap'].map((what) => ({ what, ready: 1, broken: false })); s.won.magnetic = s.won.autoguns = 1; s.sets = { magnetic: 1, autoguns: 1 }; }));
  const gave = [];
  await tap(p, '#help');
  for (let i = 0; i < 2 && await has(p, '[data-act=show]'); i++) {
    const set = await p.do(async () => (await import('/src/sim/guide.js')).suggest(DEEPWATER.store.state).goes?.set); await press(p, 'show'); await see(`who gets the ${set}`);
    const text = await says(p); gave.push(`${set} ${text}`);
    ok(set && /^.{0,60}for one squad\. Best against (Many|Tough)\. Who gets them\?/.test(text) && text.toLowerCase().startsWith(set), 'top: with two sets waiting it says which this is, what it is best against, and asks who gets it', `${set}: ${text}`);
    await press(p, `gets-${await state(p, (s, i) => Object.keys(s.squads)[i], i)}`); await still(p);
  }
  ok(gave.length === 2 && await state(p, (s) => { const g = Object.values(s.squads).map((q) => q.gun); return g.includes('magnetic') && g.includes('autoguns'); }), 'top: and both have been given away', JSON.stringify([gave, await state(p, (s) => Object.values(s.squads).map((q) => q.gun))])); await shut(p);

  // Where nobody is free to work, every page says it in the same words, and none of its buttons is gold.
  /** So many more levels with a Scrapyard, and nobody in any of them. */
  const yards = (s, n) => { rich(s); const last = s.silo.floors.filter((f) => f.open).at(-1).n; for (const f of s.silo.floors.slice(0, last + n)) { f.open = true; f.lodgers = null; if (!s.silo.rooms[f.n]) addRoom(s, f.n, 'recycling').busyUntil = 0; } };
  await show(p, quiet(AGES[22], (s) => yards(s, 14)));
  const NOBODY = /Nobody is free to work there yet\./, foot = () => p.do(() => { const b = document.querySelector('.sheet:last-child [data-act=build]'); return `${b.textContent} ${b.className}`; });
  await tap(p, '#scrap'); await see('nobody free'); ok(NOBODY.test(await foot()) && /plain/.test(await foot()), 'top: with nobody free to work the scrap page says so', await foot());
  await press(p, 'build'); ok(NOBODY.test(await says(p, '.kind[data-type=recycling]')), 'top: in the words that Build has for it', await says(p)); await shut(p);
  // A full silo with places that stand dark needs no more levels, and is not asked for any.
  await show(p, quiet(AGES[45], (s) => { yards(s, 30); apply(s, [{ type: 'JOIN', people: makeGroup(s, new Rng(1), BAL.people.full - Object.keys(s.people).length), how: '' }]); }));
  const open_ = () => p.do(() => { const b = document.querySelector('.sheet:last-child [data-act=open-levels]'); return `${b.textContent} ${b.className}`; });
  await tap(p, '.nav-btn[data-panel=build]'); await see('full, and dark'); ok(NOBODY.test(await open_()) && /plain/.test(await open_()), 'top: a full silo with places that stand dark is not told in gold to open more', await open_()); await shut(p);
  await tapLevel(p, await state(p, (s) => s.silo.floors.find((f) => !f.open).n)); await see('full, and sealed'); ok(NOBODY.test(await open_()) && /plain/.test(await open_()), 'top: nor on the page of a level that is shut', await open_()); await shut(p);
});

// ----------------------------------------------------------- outside, and in ---

/** Everybody is at home, it has heard of everybody, and nobody holds a grudge. */
const HOLLIS = 17, SELBY = 6;
const FREE = quiet(AGES[45], (s) => { rich(s); s.fight = s.wait = null; s.trips = []; s.guests = []; for (const p of Object.values(s.people)) p.out = null; for (const x of Object.values(s.silos)) Object.assign(x, { met: true, gifted: 0, robbed: 0, raided: 0, holds: 0 }); s.flags.knew = Object.keys(s.silos).map(Number); });
/** Rifles are still in Hollis, whose guards were beaten yesterday at our Gate. */
const RIFLES = copy(FREE, (s) => { s.flags.groupAt = s.flags.legendAt = s.clock.day; delete s.won.rifles; s.sets.rifles = 0; for (const q of Object.values(s.squads)) if (q.gun === 'rifles') q.gun = null; Object.assign(s.silos[HOLLIS], { wins: 0, taken: false, stance: 'wary', liking: -10, beaten: 45 }); });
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
  ok(/If they win: rifles, \d+ scrap and \d+ people/.test(await says(p)) && /meanwhile: (nobody|the )|will be home before|nobody will be at the Gate/.test(await says(p)), 'outside: it says what they bring, and who is left at the Gate', await says(p));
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
  ok(await open(p) === 'build' && await p.do(() => document.querySelector('.kind.on')?.dataset.type) === 'orchard' && /Selby/.test(await says(p, '.kind.on')), 'friends: an Orchard can be built at once, and the card says from whom', await says(p, '.kind.on')); await shut(p);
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
  ok(/this evening/.test(said) && await p.page.locator('#next.raiders .foe').count() === 1, 'raid: who is coming and when is seen without opening anything', said); await see('coming');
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
  ok(now.zoom <= 1.01 && !await open(p), 'hands: and two taps step back to whole levels', JSON.stringify(now));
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
  await p.page.fill('.silo-name', 'Long Stair'); await p.page.locator('.silo-name').blur();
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
  const n = await state(p, (s) => Object.values(s.silo.rooms).find((r) => ['residences', 'recycling', 'hydroponics', 'park'].includes(r.type) && r.rank === 1 && !r.busyUntil).floor);
  await tapLevel(p, n); await press(p, 'raise-2'); const left = await is();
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

/** A silo from the version before, saved in the middle of a fight. */
async function old() {
  const p = await phone(host), file = JSON.parse(gunzipSync(await readFile(new URL('./saves/v25-fight-at-the-door.json.gz', import.meta.url))));
  try {
    await p.do((state) => new Promise((yes, no) => {
      const ask = indexedDB.open('deepwater', 1);
      ask.onerror = () => no(ask.error);
      ask.onsuccess = () => { const put = ask.result.transaction('saves', 'readwrite'); put.objectStore('saves').put({ key: 'slot:0', slot: 0, savedAt: Date.now(), schemaVersion: 25, summary: {}, state }); put.oncomplete = () => { ask.result.close(); yes(); }; };
    }), file.format ? file.state : file);
    await p.page.reload(); await atTitle(p); await enter(p); await p.page.waitForSelector('.sheet'); await still(p);
    ok(await open(p) === 'whatsnew' && await state(p, (s) => !!s.fight), 'old: what is new is said first, though there is a fight', await says(p));
    ok(/It is a city now.*Raiders can get in now.*Some are at the Gate now.*nobody can die/.test(await says(p)), 'old: two updates have been missed, and one page says so', await says(p));
    await p.wait(BAL.feel.strayMs); await press(p, 'ok'); await still(p); // it takes no taps at first
    await p.page.waitForSelector('.s-fight', { timeout: 10000 }).catch(() => {});
    ok(await open(p) === 'fight', 'old: and then comes the fight', await says(p));
    none(p.errors, 'old: without an error');
  } finally { await p.ctx.close(); }
}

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

const parts = { raid, outside, first, levels, top, keep, friends, people, ending, clock, gate, far, hands, strangers, grand, word, old }; // the longest first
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
