/**
 * mobile.mjs: every screen there is, on the four sizes of phone, on the first
 * day, the fifth, the twenty-second and the forty-fifth. On each of them, in
 * the usual text and in bigger text, everything has to fit, be big enough to
 * read and to press, and make sense. What the buttons do is in browser.mjs.
 *
 *   node test/mobile.mjs                         all of it
 *   node test/mobile.mjs --only=tiny --day=22    one phone, one day
 *   node test/mobile.mjs --shots                 and a picture of each, in .shots
 */
import { SILOS } from '../src/data/silos.js';
import { getTreasure } from '../src/data/treasures.js';
import { ok, none, finish } from './harness.mjs';
import { start, phone, show, silos, moments, shut, watcher, FAULTS, STILL, PHONES } from './page.mjs';

const flag = (name) => process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);
const DAYS = [1, 5, 22, 45].filter((d) => !flag('day') || d === Number(flag('day')));
const AGES = silos(DAYS);
/** Somebody at the Gate, somebody famous, a question and a raid, to put into a silo of any age: they are the same page on every day. */
const VISITS = moments({ group: (s) => s.group?.people.length >= 8, few: (s) => s.group, door: (s) => s.door, question: (s) => s.questions.open?.a != null, raid: (s) => s.raids.coming, far: (s) => s.fight?.quiet });
/** One thing of each kind that a squad can bring home. */
const PRIZES = ['magnetic', 'orchard', 'heavy', 'plate', 'dogs', 'page_1'];

/** What stands in the silo that is looked at, so that every sort of place is there to be opened. */
function furnish(state, day) {
  const s = JSON.parse(JSON.stringify(state)), shut = s.silo.floors.find((f) => !f.open).n, F = s.silo.floors;
  s.group = s.door = s.questions.open = s.raids.coming = s.silo.digging = null;
  if (day === 1) { s.flags.lit = true; return s; }
  for (let n = shut; n < shut + 2; n++) Object.assign(F[n - 1], { open: true });
  F[shut].thief = 41;
  s.silo.digging = { floor: shut + 2, to: 'park', paid: 50, since: s.clock.cycle, until: s.clock.cycle + 1 };
  s.silo.rooms[3].name = 'The Long Rest by the St'; // as long as a name can be
  if (day >= 22) {
    // Everything of the raids that can be looked at: a silo of each sort, one of everything to carry, three things beside a Heavy door, and the new places.
    const last = shut + 2, NEW = ['armory', 'sheriff', 'pool', 'orchard', 'laboratory', 'station'].filter((t) => !Object.values(s.silo.rooms).some((r) => r.type === t));
    for (const [i, type] of NEW.entries()) { const n = last + 1 + i; F[n - 1] = { ...F[n - 1], open: true }; s.silo.rooms[n] = { ...s.silo.rooms[3], id: String(n), floor: n, type, rank: 1, staff: [], name: null }; }
    Object.assign(s.won, { rifles: 1, pool: 1, orchard: 1, laboratory: 1, station: 1, heavy: 1, plate: 1, bags: 1 }); for (const k of Object.keys(s.sets)) s.sets[k] ||= 1;
    s.silo.rooms[1].rank = 3; s.gate.spots = [{ what: 'turret', ready: 1, broken: true }, { what: 'trap', ready: day + 1, broken: false }, null];
    for (const [i, x] of SILOS.entries()) Object.assign(s.silos[x.id], { met: true, ...(i === 0 ? { liking: 60, stance: 'friend' } : i === 1 ? { liking: -80, stance: 'enemy', robbed: day - 1, holds: 120, wins: 1 } : i === 2 ? { taken: true, stance: 'taken' } : i === 3 ? { taken: false, stance: 'wary', liking: 0, robbed: 0 } : {}) });
    s.flags.knew = SILOS.slice(0, -2).map((x) => x.id); // the last two have only just been heard of
    // As many squads as there can be: the way on has to stay in sight with all of them on the page.
    for (const r of Object.values(s.silo.rooms).filter((r) => r.staff.length > 3 && r.type === 'recycling').slice(0, day === 45 ? 3 : 0)) { r.type = 'barracks'; r.name = null; s.squads[r.id] = { name: 'Owl', gun: null, wear: null }; }
    for (const p of Object.values(s.people)) p.out = null; s.trips = [];
    // And what can be the matter with a floor: too few who went to School, wrecked, being built, and dark for want of power.
    const all = Object.values(s.silo.rooms), is = (type) => all.find((r) => r.type === type) || Object.assign(all.findLast((r) => r.type === 'recycling'), { type, name: null }); // not every silo has one of each by then
    is('hydroponics').rank = 4; is('market').rank = 5; is('cafeteria').wrecked = true; Object.assign(is('park'), { busyUntil: s.clock.cycle + 1, fresh: true, paid: 60 });
    const low = is('water_reclaimer'); low.rank = 1; F[low.floor - 1].thief = 42; // and somebody upstairs, where it is not finished
  }
  return s;
}

const host = await start();

async function everything(size, calm) {
  const p = await phone(host, { size, calm }), { bad, see } = watcher(p, size), shots = process.argv.includes('--shots');
  let n = 0;
  await p.page.addScriptTag({ content: `window.faults = ${FAULTS}; window.still = ${STILL}` });
  // Nobody is playing here, so nothing has to wait: not for a finger, and not for a sheet to come up.
  await p.page.addStyleTag({ content: '*, *::before, *::after { animation-duration: 0s !important; animation-delay: 0s !important; transition: none !important; }' });
  await p.do(() => { DEEPWATER.BAL.feel.twiceMs = 0; DEEPWATER.BAL.feel.strayMs = 0; DEEPWATER.BAL.time.awayMs = 1e9; });
  /** Look at it as it is, and again in bigger text. */
  const look = async (where) => {
    n++;
    for (const large of shots ? [false, true] : [null]) {
      const [plain, big] = await p.do(async (large) => {
        const big = (on) => document.documentElement.classList.toggle('large-text', on), at = async (on) => { big(on); await still(); return faults(); };
        const got = large === null ? [await at(false), await at(true)] : large ? [[], await at(true)] : [await at(false), []];
        if (large === null) big(false);
        return got;
      }, large);
      for (const f of plain) bad.push(`${where}: ${f}`);
      for (const f of big) bad.push(`${where}, bigger text: ${f}`);
      if (shots) await see(`${where}${large ? '-large' : ''}`, false);
    }
    if (shots) await p.do(() => document.documentElement.classList.remove('large-text'));
  };
  /** Press something, on the sheet that is open or anywhere. False when it is not there. */
  const press = (sel) => p.do((sel) => { const b = document.querySelector(sel); b?.click(); return !!b; }, sel);
  const tap = (sel) => press(sel.split(', ').map((s) => `#sheet-root .sheet:last-child ${s}`).join(', '));
  /** Open something from its own module, as whatever leads to it does, and look at it. */
  const page = async (where, file, name, ...args) => {
    await p.do(async ([file, name, args]) => { (await import(`/src/${file}.js`))[name](...args); }, [file, name, args]);
    await look(where);
  };

  await look('the title');
  await press('#title-settings'); await look('settings, at the title'); await shut(p);
  await press('#title-primary'); await p.page.waitForSelector('.cold-go.in'); await look('the dark');
  await press('.cold-go'); await p.page.waitForSelector('.cold-open.lit .cold-go.in'); await look('the lights');
  await press('.cold-go'); await p.page.waitForSelector('.cold-open', { state: 'detached' });
  await look('the first card');
  await p.do(() => DEEPWATER.game.stop()); // the picture is not looked at here, and it is most of the work

  for (const day of DAYS) {
    const d = `day ${day}`, silo = furnish(AGES[day], day), put = (more) => show(p, { ...silo, ...more });
    await put(); await p.do(() => DEEPWATER.setSpeed(0)); await look(`${d}, the silo`);
    for (const id of ['mood', 'people', 'scrap', 'day', 'gear', ...(await p.do(() => document.getElementById('next').hidden) ? [] : ['next'])]) { await press(`#${id}`); await look(`${d}, ${id}`); if (await tap('.more[data-act=all]')) await look(`${d}, all of ${id}`); await shut(p); }
    for (const id of await p.do(() => [...document.querySelectorAll('.need')].map((x) => x.dataset.need))) { await press(`.need[data-need=${id}]`); await look(`${d}, ${id}`); if (await tap('.froms .more[data-act=all]')) await look(`${d}, all of ${id}`); await shut(p); }

    // Build: what, then where, on a free floor and in place of something else.
    await press('.nav-btn[data-panel=build]'); await look(`${d}, build`); await tap('.kind'); await look(`${d}, build, where`); await shut(p);
    if (day === 45) {
      // With something on every floor, and many who have no work: what is picked goes in place of something else.
      const full = JSON.parse(JSON.stringify(silo)), R = full.silo.rooms; full.silo.digging = null;
      for (const r of Object.values(R)) if (r.type === 'residences') r.rank = 5; else if (!['hydroponics', 'water_reclaimer', 'generator_hall', 'airlock'].includes(r.type)) { for (const id of r.staff) full.people[id].room = null; Object.assign(r, { type: 'park', staff: [] }); }
      for (const f of full.silo.floors) { f.open = true; R[f.n] ||= { ...R[3], id: String(f.n), floor: f.n, type: 'park', rank: 1, staff: [], name: null }; }
      await show(p, { ...full, group: VISITS.group.group }); await look(`${d}, a full silo`); await press('#people'); await look(`${d}, without work, a tap`); await shut(p); await page(`${d}, without work, build`, 'ui/build', 'openBuild', { helps: ['recycling'], need: 'work' }); await tap('.kind'); await look(`${d}, in place of something`); await shut(p);
      await press('#caller'); await look(`${d}, a group, and many without work`); await shut(p); await page(`${d}, somebody without work`, 'ui/people', 'openPerson', Object.values(full.people).find((q) => !q.room && q.age > 20 && q.age < 60 && !q.hurt && !q.legend).id); await shut(p); await put();
    }
    await page(`${d}, build Homes`, 'ui/build', 'openBuild', { type: 'residences' }); await shut(p);
    await page(`${d}, turn a floor into something else`, 'ui/build', 'openBuild', { floor: 3 }); await tap('.kind[data-type=park]'); await look(`${d}, turn a floor into something else, picked`); await shut(p);

    // Every sort of place, at every level it has here, and all that is behind More.
    const floors = await p.do(() => { const s = DEEPWATER.store.state, by = new Map(); for (const r of Object.values(s.silo.rooms)) by.set(`${r.type} ${r.rank}`, r.floor); return [...by].concat(s.silo.floors.filter((f) => f.thief).map((f) => ['thief', f.n]), s.silo.digging ? [['being opened', s.silo.digging.floor]] : [], [['sealed', s.silo.floors.findLast((f) => f.open).n + 4]]); });
    for (const [what, floor] of floors) { await page(`${d}, ${what}`, 'ui/level', 'openLevel', floor); if (await tap('.more[data-act=all]')) await look(`${d}, ${what}, all`); if (await tap('.more-of')) await look(`${d}, ${what}, more`); await shut(p); }
    await page(`${d}, swap`, 'ui/levelActs', 'openSwap', 3); await tap('.swap-row'); await look(`${d}, swap, picked`); await shut(p);
    await page(`${d}, a name`, 'ui/levelActs', 'openRename', 3); await shut(p);
    await page(`${d}, who should work here`, 'ui/people', 'openPicker', '7'); await tap('.person-row'); await look(`${d}, who should work here, picked`); await shut(p);

    // Everybody, in every way there is to look through them, and one of each.
    await press('.nav-btn[data-panel=people]'); await look(`${d}, people`);
    for (const id of await p.do(() => [...document.querySelectorAll('.pill')].slice(1).map((b) => b.dataset.show))) { await tap(`.pill[data-show=${id}]`); await look(`${d}, people, ${id}`); }
    if (await tap('.people-list .person-row')) await look(`${d}, a family`);
    await shut(p); await press('.nav-btn[data-panel=people]'); await p.page.fill('.find-field', 'zzz'); await look(`${d}, nobody of that name`); await tap('.tab:nth-child(2)'); await look(`${d}, legends`);
    await tap('.legend:not(.met)'); await look(`${d}, a legend who has not come`); await shut(p);
    const some = await p.do(() => { const l = Object.values(DEEPWATER.store.state.people), most = (f) => l.filter(f).sort((a, b) => Object.keys(b.bonds).length - Object.keys(a.bonds).length)[0]?.id; return Object.entries({ somebody: most((x) => x.age > 18 && !x.legend), 'a child': most((x) => x.age < 18), 'a famous one': most((x) => x.legend), 'somebody hurt': most((x) => x.hurt) }).filter(([, id]) => id != null); });
    for (const [what, id] of some) { await page(`${d}, ${what}`, 'ui/people', 'openPerson', id); if (what === 'somebody') { await tap('[data-act=job]'); await look(`${d}, where to work`); } await shut(p); }

    // The help button, the squads and the world.
    if (await p.page.locator('#help').count()) { await press('#help'); await look(`${d}, help`); await shut(p); }
    await page(`${d}, squads`, 'ui/nav', 'openPanel', 'squads'); if (await tap('.tells')) await look(`${d}, why the Gate would hold`); await shut(p);
    if (day > 1) { await page(`${d}, squads`, 'ui/nav', 'openPanel', 'squads'); if (await tap('[data-act=gear]')) await look(`${d}, what they carry`); await shut(p); await page(`${d}, beside the door`, 'ui/level', 'openSpot', 0); await shut(p); }
    await page(`${d}, the world`, 'ui/nav', 'openPanel', 'world'); await shut(p);
    // A friend, an enemy, one that is ours, and one nobody has touched. And sending somebody there.
    if (day >= 22) for (const [i, what] of ['a friend', 'an enemy', 'one of ours', 'another silo'].entries()) {
      await page(`${d}, ${what}`, 'ui/world', 'openSilo', SILOS[i].id);
      if (i === 3) { await tap('[data-act=rob], [data-act=take]'); await look(`${d}, who goes there`); if (!await tap('.w-goer:not([aria-disabled])')) bad.push(`${d}: no squad could be picked for another silo`); await look(`${d}, who goes there, picked`); }
      await shut(p);
    }
    // Whoever comes up, by themselves or at a tap.
    await put({ group: (day === 5 ? VISITS.few : VISITS.group).group }); await look(`${d}, a face at the edge`); await press('#caller'); await look(`${d}, a group`);
    // From another silo: behind a squad, and off the train.
    if (day >= 22) { await put({ group: { ...VISITS.group.group, id: 990 + day, from: day === 22 ? 'raid' : 'train', silo: 17 } }); await press('#caller'); await look(`${d}, a group from Hollis`); await shut(p); }
    // What came home: on one day one half of the kinds there are, and the other half on the other.
    if (day >= 22) for (const [i, treasure] of PRIZES.entries()) if (i % 2 === (day === 22 ? 0 : 1)) {
      const t = getTreasure(treasure); await put({ flags: { ...silo.flags, brought: { treasure, silo: t.silo, who: Object.keys(silo.people).slice(0, 5).map(Number), scrap: 340, guests: 12, day, studied: false } } });
      if (i < 2) await look(`${d}, something came home`); await press('#caller'); await look(`${d}, what came home, ${treasure}`); await shut(p);
    }
    await put({ door: VISITS.door.door }); await press('#caller'); await look(`${d}, somebody famous`);
    await put({ questions: { ...silo.questions, open: { ...VISITS.question.questions.open, ...(await p.do(() => { const [a, b] = Object.keys(DEEPWATER.store.state.people); return { a: +a, b: +b }; })) } } });
    await press('#caller'); await look(`${d}, a question`); await tap('[data-act^=answer]:not([aria-disabled])'); await look(`${d}, an answer`);
    await put({ raids: { ...silo.raids, coming: { ...VISITS.raid.raids.coming, from: day >= 22 ? 5 : null, day: silo.clock.day } } }); await look(`${d}, raiders on their way`); await page(`${d}, a raid on its way`, 'ui/needPages', 'openNeed', 'safety'); await page(`${d}, squads with a raid coming`, 'ui/nav', 'openPanel', 'squads'); await shut(p);
    if (day !== 5) { // the same page as on the first day
      await p.do(async () => { const s = DEEPWATER.store.state, { part } = await import('/src/sim/raids.js'); s.clock.shift = 2; DEEPWATER.store.dispatchAll(part(s).actions); DEEPWATER.game.checkFight(); });
      await p.page.waitForSelector('.s-fight'); await look(`${d}, a fight`);
      if (await tap('.plan')) { await look(`${d}, a fight, picked`); await tap('[data-act=fight]'); await look(`${d}, a fight, on`); if (day === 45 && await tap('[data-act=ask]')) await look(`${d}, a fight, pulling back`); await tap('[data-act=pull], [data-act=skip]'); } else await tap('[data-act=let]');
      await p.page.waitForSelector('.s-fight :is([data-act=back], [data-act=walk])', { timeout: 30000 }); await look(`${d}, a fight, over`);
      if (!await tap('[data-act=back]')) { // they got in: down the stair, which is not drawn here, and then what they did
        await tap('[data-act=walk]'); await p.do(async () => (await import('/src/render/walk.js')).stopWalk());
        await p.page.waitForSelector('.s-after', { timeout: 30000 }); await look(`${d}, what they did`); await tap('[data-act=later]');
      }
    }
    if (day === 45) { await show(p, VISITS.far); await p.do(() => DEEPWATER.setSpeed(0)); await look('a squad is there'); await press('#caller'); await p.page.waitForSelector('.s-fight'); await look('a squad is there, watched'); await shut(p); }
    if (day === 22 || day === 45) for (const id of ['friends', 'taken', 'record']) {
      await put(); await p.do((id) => { DEEPWATER.store.dispatch({ type: 'GAME_OVER', reason: 'won', ending: id, text: '' }); DEEPWATER.game.over(); }, id); await p.page.waitForSelector('.ending'); await look(`${d}, the ending ${id}`); await press('.end-foot .act.plain'); await look(`${d}, the ending, asked`); await press('.end-foot .act.main');
    }
    // Whoever put the phone down.
    if (day === 45) { await put(); await page('nobody there', 'ui/today', 'openAway'); await shut(p); }
  }
  ok(n > DAYS.length * 40, `${size} phone${calm ? ', with less movement' : ''}: every screen was looked at`, `${n} of them`);
  none([...new Set(bad)], `${size} phone${calm ? ', with less movement' : ''}: everything fits, reads and can be pressed`, 40);
  none([...new Set(p.errors)], `${size} phone: without an error`);
  await p.ctx.close();
}

const queue = Object.keys(PHONES).filter((x) => !flag('only') || x === flag('only'));
await Promise.all([1, 2, 3].map(async () => {
  while (queue.length) {
    const size = queue.shift(), began = Date.now();
    try { await everything(size, size === 'tiny' || size === 'big'); } catch (e) { ok(false, `${size} phone: every screen could be opened`, `${e.message.split('\n').slice(0, 6).join('\n       ')}\n       ${e.stack.match(/mobile\.mjs:\d+/g)?.join(' ') || ''}`); }
    console.log(`     ${size} took ${((Date.now() - began) / 1000).toFixed(0)}s`);
  }
}));
await host.stop();
finish();
