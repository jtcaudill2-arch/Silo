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
import { MET } from '../src/data/enemies.js';
import { ok, none, finish } from './harness.mjs';
import { start, phone, show, silos, moments, shut, watcher, FAULTS, STILL, PHONES } from './page.mjs';

const flag = (name) => process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);
const DAYS = [1, 5, 22, 45].filter((d) => !flag('day') || d === Number(flag('day')));
const AGES = silos(DAYS);
/** Somebody at the Gate, somebody famous, a question and a raid, to put into a silo of any age: they are the same page on every day. */
const VISITS = moments({ group: (s) => s.group?.people.length >= 8, few: (s) => s.group, door: (s) => s.door, question: (s) => s.questions.open?.a != null, raid: (s) => s.raids.coming });

/** What stands in the silo that is looked at, so that every sort of level is there to be opened. */
function furnish(state, day) {
  const s = JSON.parse(JSON.stringify(state)), shut = s.silo.floors.find((f) => !f.open).n, F = s.silo.floors;
  s.group = s.door = s.questions.open = s.raids.coming = s.silo.digging = null;
  if (day === 1) { s.flags.lit = true; return s; }
  for (let n = shut; n < shut + 6; n++) Object.assign(F[n - 1], { open: true, opened: day });
  F[shut - 1].asleep = 12; F[shut].thief = 41;
  for (const [i, [id, story]] of MET.level.entries()) F[shut + 1 + i].lodgers = { id, story, count: 14, strength: 60 };
  s.silo.digging = { floor: shut + 6, to: shut + 8, since: s.clock.cycle, until: s.clock.cycle + 1, plans: { [shut + 6]: { to: 'park', paid: 50 } } };
  s.silo.rooms[2].name = 'The Long Rest by the St'; // as long as a name can be
  return s;
}

const host = await start();

async function everything(size, calm) {
  const p = await phone(host, { size, calm }), { bad, see } = watcher(p, size), shots = process.argv.includes('--shots');
  let n = 0;
  await p.page.addScriptTag({ content: `window.faults = ${FAULTS}; window.still = ${STILL}` });
  // Nobody is playing here, so nothing has to wait: not for a finger, and not for a sheet to come up.
  await p.page.addStyleTag({ content: '*, *::before, *::after { animation-duration: 0s !important; animation-delay: 0s !important; transition: none !important; }' });
  await p.do(() => { DEEPWATER.BAL.feel.twiceMs = 0; DEEPWATER.BAL.feel.strayMs = 0; });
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
    for (const id of ['mood', 'scrap', 'day', 'gear', ...(await p.do(() => document.getElementById('next').hidden) ? [] : ['next'])]) { await press(`#${id}`); await look(`${d}, ${id}`); if (await tap('.more')) await look(`${d}, all of ${id}`); await shut(p); }
    for (const id of await p.do(() => [...document.querySelectorAll('.need')].map((x) => x.dataset.need))) { await press(`.need[data-need=${id}]`); await look(`${d}, ${id}`); if (await tap('.froms .more[data-act=all]')) await look(`${d}, all of ${id}`); await shut(p); }

    // Build: nothing picked, something picked, and in place of something else.
    await press('.nav-btn[data-panel=build]'); await look(`${d}, build`);
    if (await tap('[data-act=all-levels]')) await look(`${d}, build, all levels`);
    await tap('.kind'); await look(`${d}, build, picked`); await shut(p);
    await page(`${d}, change a level`, 'ui/build', 'openBuild', { floor: 2 }); await tap('.kind[data-type=park]'); await look(`${d}, change a level, picked`); await shut(p);

    // Every sort of level.
    const levels = await p.do(() => { const s = DEEPWATER.store.state, by = new Map(); for (const r of Object.values(s.silo.rooms)) by.set(`${r.type} ${r.rank}`, r.floor); return [...by].concat(s.silo.floors.slice(0, 60).filter((f) => f.asleep || f.thief || f.lodgers).map((f) => [f.asleep ? 'asleep' : f.thief ? 'thief' : f.lodgers.id, f.n]), s.silo.digging ? [['being opened', s.silo.digging.floor], ['being opened, no plan', s.silo.digging.to]] : [], [['sealed', s.silo.floors.findLast((f) => f.open).n + 4]]); });
    for (const [what, floor] of levels) { await page(`${d}, ${what}`, 'ui/level', 'openLevel', floor); if (await tap('.more[data-act=all]')) await look(`${d}, ${what}, all`); await shut(p); }
    await page(`${d}, swap`, 'ui/levelActs', 'openSwap', 2); await tap('.swap-row'); await look(`${d}, swap, picked`); await shut(p);
    await page(`${d}, a name`, 'ui/levelActs', 'openRename', 2); await shut(p);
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
    await page(`${d}, squads`, 'ui/nav', 'openPanel', 'squads'); if (await tap('.figure')) await look(`${d}, a strength`); await shut(p);
    await page(`${d}, outside`, 'ui/nav', 'openPanel', 'world'); await tap('.place'); await look(`${d}, sending a squad`); await shut(p);
    await page(`${d}, other silos`, 'ui/nav', 'openPanel', 'world', { tab: 'silos' });
    if (await tap('.s-world .choice, .choices .choice')) { await look(`${d}, another silo`); if (await tap('[data-act=take]:not([aria-disabled]), [data-act=rob]')) await look(`${d}, by force`); }
    await shut(p);

    // Whoever comes up, by themselves or at a tap.
    await put({ group: (day === 5 ? VISITS.few : VISITS.group).group }); await look(`${d}, a face at the edge`); await press('#caller'); await look(`${d}, a group`);
    await put({ door: VISITS.door.door }); await press('#caller'); await look(`${d}, somebody famous`);
    await put({ questions: { ...silo.questions, open: { ...VISITS.question.questions.open, ...(await p.do(() => { const [a, b] = Object.keys(DEEPWATER.store.state.people); return { a: +a, b: +b }; })) } } });
    await press('#caller'); await look(`${d}, a question`); await tap('[data-act^=answer]:not([aria-disabled])'); await look(`${d}, an answer`);
    await put({ raids: { ...silo.raids, coming: { ...VISITS.raid.raids.coming, day: silo.clock.day } } }); await page(`${d}, a raid on its way`, 'ui/needPages', 'openNeed', 'safety'); await page(`${d}, squads with a raid coming`, 'ui/nav', 'openPanel', 'squads'); await shut(p);
    await p.do(async () => { const s = DEEPWATER.store.state, { part } = await import('/src/sim/raids.js'); s.clock.shift = 2; DEEPWATER.store.dispatchAll(part(s).actions); DEEPWATER.game.checkFight(); });
    await p.page.waitForSelector('.s-fight'); await look(`${d}, a fight`);
    if (await tap('.plan')) { await look(`${d}, a fight, picked`); await tap('[data-act=fight]'); await look(`${d}, a fight, on`); await tap('[data-act=ask]'); await look(`${d}, a fight, pulling back`); await tap('[data-act=pull]'); } else await tap('[data-act=let]');
    await p.page.waitForSelector('.s-fight [data-act=back]', { timeout: 30000 }); await look(`${d}, a fight, over`); await tap('[data-act=back]');
    if (day === 22 || day === 45) for (const id of ['friends', 'taken', 'record']) {
      await put(); await p.do((id) => { DEEPWATER.store.dispatch({ type: 'GAME_OVER', reason: 'won', ending: id, text: '' }); DEEPWATER.game.over(); }, id); await p.page.waitForSelector('.ending'); await look(`${d}, the ending ${id}`); await press('.end-foot .act.plain'); await look(`${d}, the ending, asked`); await press('.end-foot .act.main');
    }
    // What one from before the change is told, and whoever put the phone down.
    if (day === 45) { await put({ flags: { ...silo.flags, news26: true } }); await look('what is new'); await shut(p); await page('nobody there', 'ui/today', 'openAway'); await shut(p); }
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
