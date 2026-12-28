/**
 * main.js: how the game starts.
 *
 * The title is on the glass from the first frame. Behind it the last silo is
 * opened, or a new one made, and the picture drawn. Nothing runs until the
 * player is through the door.
 */
import { BAL } from './config/balance.js';
import { createStore } from './core/store.js';
import { registerCoreReducers } from './core/reducers.js';
import { createNewGame } from './core/newgame.js';
import { Game } from './core/game.js';
import { on, emit } from './core/events.js';
import { loadGame, keptSave, readSettings, keepSettings, Autosave, summarise } from './core/save.js';

import { nextThings } from './sim/lives.js';
import { SiloRenderer, syncPaletteFromCSS } from './render/canvas.js';
import { DepthGauge } from './render/depthgauge.js';
import { loadArt } from './render/art.js';
import * as audio from './audio/audio.js';

import { ui } from './ui/ctx.js';
import { mountKit, closeSheets, sheetOpen } from './ui/kit.js';
import { mountShell, play, resetShell, greet, draw, showMe } from './ui/shell.js';
import { mountHands } from './ui/hands.js';
import { mountTwice } from './ui/twice.js';
import { openTitle } from './ui/title.js';
import { runColdOpen } from './ui/coldOpen.js';
import { showEnding } from './ui/ending.js';
import { openSettings, saveKept } from './ui/settings.js';
import { toast } from './ui/dom.js';
import './ui/people.js';
import './ui/squads.js';
import './ui/world.js';
import './ui/researchPanel.js';

const boot = document.getElementById('boot');
const bootStatus = document.getElementById('boot-status');
const status = (text) => { if (bootStatus) bootStatus.textContent = text; };

async function main() {
  registerCoreReducers();
  const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
  if (reduced) document.body.classList.add('reduced-motion');

  let playing = false; // false until the player is through the title
  registerServiceWorker(() => !playing && !sheetOpen());

  // ---- the title ----------------------------------------------------------
  // First, and before anything is waited for: see ui/title.js.
  let title = null;
  try {
    title = openTitle({ onFirstPaint: () => boot?.remove() });
  } catch (err) {
    // A broken door must not lock the player out of the building.
    console.error('[boot] the title did not come up:', err);
    document.getElementById('title')?.remove();
  }
  loadArt('./assets/'); // the title draws rooms too

  // ---- the last silo, or a new one ----------------------------------------
  let loaded = null;
  let kept = null; // one that could not be opened, set aside by loadGame
  // "A new silo" on the ending sets this and starts the page again: a silo
  // that is finished must not be opened in the middle of its last day.
  const startFresh = localStorage.getItem('deepwater:newgame') === '1';
  localStorage.removeItem('deepwater:newgame');
  try {
    if (!startFresh) loaded = await loadGame(0);
    kept = await keptSave(0);
  } catch (err) {
    console.error('[boot] could not load the save:', err);
  }
  let fresh = !loaded;
  const state = loaded ? loaded.state : createNewGame({});
  // What the phone asks for is where it starts, not what it has to be.
  if (state.settings.reducedMotion === undefined || fresh) state.settings.reducedMotion = reduced;
  Object.assign(state.settings, readSettings()); // the player's settings outlive any one silo
  if (loaded) keepSettings(state.settings);

  const store = createStore(state);
  const dress = () => {
    document.body.classList.toggle('reduced-motion', !!store.state.settings.reducedMotion);
    document.documentElement.classList.toggle('large-text', !!store.state.settings.largeText);
  };
  dress();
  on('action:SETTING_SET', (a) => { keepSettings(a.settings); dress(); });

  title?.setReducedMotion(state.settings.reducedMotion);
  title?.setSave(fresh ? null : summarise(store.state), fresh ? [] : nextThings(store.state).slice(0, BAL.screen.titleSoon).map((x) => x.text));
  if (kept) title?.setKept(() => saveKept(kept), !!loaded);

  // ---- the picture ----------------------------------------------------------
  const game = new Game(store);
  syncPaletteFromCSS();
  // Worth a moment's wait so the silo opens painted, but a slow line must never hold the door.
  await Promise.race([Promise.all([loadArt('./assets/'), document.fonts?.ready]), new Promise((ok) => setTimeout(ok, BAL.render.artWaitMs))]);
  document.getElementById('app').hidden = false; // a canvas needs room before it knows its size
  const renderer = new SiloRenderer(document.getElementById('silo-canvas'), store);
  const gauge = new DepthGauge(document.getElementById('gauge-canvas'), store, renderer);
  renderer.frameLit();
  const fit = () => { renderer.resize(); gauge.resize(); };
  window.addEventListener('resize', fit);
  window.addEventListener('orientationchange', fit);

  // ---- the screen -----------------------------------------------------------
  Object.assign(ui, { store, game, renderer });
  mountKit(store);
  mountShell({ ended });
  mountHands();
  mountTwice();
  mountSounds(store, renderer);

  /** The end of the story, or of everybody. After it, the same silo or a new one. */
  async function ended() {
    const choice = await showEnding();
    if (choice === 'new') {
      autosave.stop();
      localStorage.setItem('deepwater:newgame', '1');
      location.reload();
      return;
    }
    store.dispatch({ type: 'KEEP_PLAYING' });
    greet();
  }

  // ---- saving, and putting the phone down -----------------------------------
  const autosave = new Autosave(store); // started at the door, not before it
  navigator.storage?.persist?.().catch(() => {}); // not to be cleared away to make room
  let warned = false;
  autosave.onSaved = () => { warned = false; };
  autosave.onFailed = () => {
    if (!warned) toast('This phone is not saving your silo. Close the game and open it again, or use Export in Settings.', 'bad', 9000);
    warned = true;
  };
  ui.leaving = () => autosave.stop();
  ui.saveNow = () => autosave.saveNow('asked');

  // The silo only runs while somebody is looking at it. A phone on its side is
  // put away too: ui.css covers the game until it is upright, on the same terms.
  const sideways = matchMedia('(orientation: landscape) and (max-height: 500px) and (min-width: 560px) and (pointer: coarse)');
  const rest = () => {
    const away = document.visibilityState === 'hidden' || sideways.matches;
    if (away) game.stop();
    else if (playing) game.start();
    audio.suspend(away);
  };
  document.addEventListener('visibilitychange', rest);
  sideways.addEventListener('change', rest);

  let carrying = false;
  game.onFrame((dt, simDt) => {
    renderer.covered = document.getElementById('sheet-root').classList.contains('full');
    renderer.render(dt, simDt);
    if (!!renderer.carry !== carrying) document.body.classList.toggle('carrying', (carrying = !carrying));
    gauge.render(dt);
  });

  window.DEEPWATER = { store, game, renderer, gauge, autosave, ui, BAL, emit, title, draw, greet, showMe, closeSheets };
  status('Ready.');
  boot?.remove();

  // ---- through the door -----------------------------------------------------
  if (title) {
    title.ready({ onSettings: () => openSettings() });
    if ((await title.choice()) === 'new') {
      // Every new silo is made here, over whatever was behind the title, so there
      // is one way to start and the difficulty is always the one picked.
      fresh = true;
      const settings = { ...store.state.settings };
      const next = createNewGame({ difficulty: title.difficulty() });
      Object.assign(next.settings, settings);
      game.reset(next);
      resetShell();
      renderer.reset();
      renderer.frameLit();
    }
  }
  closeSheets(true);
  await title?.close();
  playing = true;
  // From here on what is on the screen is what gets written. Any earlier and
  // looking at the title long enough would overwrite the silo being decided on.
  autosave.start();
  game.start();
  if (loaded?.usedBackup && !fresh) toast('Your last save could not be opened. This is the one before it.', 'bad');

  // A new silo opens dark, with the player at the switch. One closed in the dark opens in the dark.
  if (!store.state.flags.lit && store.state.clock.cycle === 0 && store.state.clock.day === 1) {
    await runColdOpen({ store, renderer });
    store.dispatch({ type: 'FLAG', flags: { lit: true } });
  }
  game.learn(); // the first new thing, on the first day
  play(true);
  greet();
}

/** Every button answers, the room hums, and the big moments have a sound of their own. */
function mountSounds(store, renderer) {
  // A phone allows no sound until it is touched, and a call or another app can
  // stop it at any time; which of these counts as a touch depends on the browser.
  const wake = () => {
    if (!audio.isRunning()) {
      audio.setMuted(store.state.settings.muted !== false);
      audio.setVolume(store.state.settings.volume ?? 0.6);
    }
    audio.wake();
  };
  for (const g of ['touchend', 'pointerup', 'mousedown', 'click', 'keydown']) document.addEventListener(g, wake, { capture: true, passive: true });
  // One that already made a sound of its own is left alone.
  document.addEventListener('click', (e) => {
    if (!e.target.closest?.('button, [role=button]')) return;
    const before = audio.cues();
    setTimeout(() => { if (audio.cues() === before) audio.play('tap'); }, 30);
  }, { capture: true, passive: true });

  const CUES = {
    'action:WORK_DONE': 'complete', 'action:LEVEL': 'complete', 'action:JOIN': 'birth', 'action:DIE': 'death',
    'action:FOUND_OUT': 'research', 'action:TRIP': 'depart', 'action:TRIP_HOME': 'ret',
  };
  for (const [channel, cue] of Object.entries(CUES)) on(channel, () => audio.play(cue));
  renderer.onRestored = () => audio.play('restore');
  on('part', () => audio.updateAmbient(store.state));
}

/**
 * The offline copy, and moving to a new version of it.
 *
 * A new version waits, whole, beside the one that is running. While the title
 * is up nothing is running, so it is switched to there and then. In the silo it
 * waits for the game to be closed: a page never runs one version's code
 * against another version's files.
 */
function registerServiceWorker(atDoor) {
  const sw = navigator.serviceWorker;
  if (!sw) return;
  const tell = () => toast('A new version is ready. Close and reopen the game to get it.', 'good');
  let switching = false;
  const offer = (worker) => {
    if (!sw.controller) return; // the first install is not news to anybody
    if (!atDoor()) return tell();
    switching = true;
    worker.postMessage('SKIP_WAITING');
  };
  const watch = (worker) =>
    worker?.addEventListener('statechange', () => {
      if (worker.state === 'installed') offer(worker);
    });
  const register = async () => {
    try {
      const reg = await sw.register('./sw.js', { scope: './' });
      if (reg.waiting) offer(reg.waiting);
      watch(reg.installing);
      reg.addEventListener('updatefound', () => watch(reg.installing));
      // Browsers look for a new version when they please, and a game left open on
      // a phone for days is never opened again. So it asks: now, and on coming back.
      let asked = 0;
      const ask = () => {
        if (document.visibilityState !== 'visible' || Date.now() - asked < BAL.screen.updateMs) return;
        asked = Date.now();
        reg.update().catch(() => {}); // no signal
      };
      if (sw.controller) ask();
      document.addEventListener('visibilitychange', ask);
    } catch (err) {
      // Not fatal: the game runs fine without offline caching.
      console.warn('[sw] registration failed:', err);
    }
  };
  // After the page's own files, so it never competes with them.
  if (document.readyState === 'complete') register();
  else window.addEventListener('load', register, { once: true });

  let hadController = !!sw.controller;
  sw.addEventListener('controllerchange', () => {
    if (!hadController) hadController = true;
    else if (switching || atDoor()) location.reload();
    else tell();
  });
}

main().catch((err) => {
  console.error(err);
  boot?.classList.add('error');
  status('The silo did not come up. ' + (err?.message || String(err)));
});
