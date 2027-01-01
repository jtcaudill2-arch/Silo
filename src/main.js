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
import { loadGame, loadSince, saveLast, keptSave, beforeTheChange, leftBefore, exportBefore, hasBeen, readSettings, keepSettings, Autosave, summarise } from './core/save.js';
import { takeSilo, haveSilo } from './core/onePage.js';

import { nextThings } from './sim/lives.js';
import { fightNow } from './sim/outside.js';
import { SiloRenderer, syncFonts } from './render/canvas.js';
import { DepthGauge } from './render/depthgauge.js';
import { loadArt } from './render/art.js';
import * as audio from './audio/audio.js';

import { ui } from './ui/ctx.js';
import { mountKit, closeSheets, sheetOpen, el, act, note } from './ui/kit.js';
import { mountShell, play, resetShell, greet, draw, goTo, setSpeed, speedNow } from './ui/shell.js';
import { mountHands } from './ui/hands.js';
import { mountTwice } from './ui/twice.js';
import { openTitle } from './ui/title.js';
import { runColdOpen } from './ui/coldOpen.js';
import { showEnding } from './ui/ending.js';
import { openSettings, saveKept, saveOld } from './ui/settings.js';
import { toast } from './ui/dom.js';
import { people } from './ui/words.js';
import './ui/build.js';
import './ui/people.js';
import './ui/squads.js';
import './ui/world.js';

const boot = document.getElementById('boot');
const bootStatus = document.getElementById('boot-status');
const status = (text) => { if (bootStatus) bootStatus.textContent = text; };

async function main() {
  registerCoreReducers();
  const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
  if (reduced) document.body.classList.add('reduced-motion');

  let playing = false; // false until the player is through the title
  registerServiceWorker(() => playing);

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
  let old = null; // the last one from before the rules we play by now, with its file, when there is none to go on with and the player has not been told yet
  let unreached = false; // or the phone would not say what there is
  // "A new silo" on the ending sets this and starts the page again: a silo
  // that is finished must not be opened in the middle of its last day.
  let startFresh = false;
  try {
    startFresh = localStorage.getItem('deepwater:newgame') === '1';
    localStorage.removeItem('deepwater:newgame');
  } catch { /* a browser that keeps nothing: the game can still be played */ }
  try {
    if (!startFresh) loaded = await loadGame(0);
    kept = await keptSave(0);
    if (!loaded) [old = null] = await beforeTheChange(0);
  } catch (err) {
    console.error('[boot] could not load the save:', err);
    unreached = !loaded && hasBeen();
    if (!loaded) [old = null] = leftBefore(0);
  }
  if (old && told() >= old.savedAt) old = null;
  if (old) old.text = await exportBefore(old.key).catch(() => { unreached = true; return null; }); // ready before it is asked for: a share sheet only opens straight from a tap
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
  const now = fresh ? null : fightNow(store.state); // nothing that comes later matters then
  title?.setSave(fresh ? null : summarise(store.state), fresh ? [] : now ? [now] : [...new Set([...atGate(store.state), ...nextThings(store.state).map((x) => x.text)])].slice(0, BAL.screen.titleSoon), !!now);
  if (old?.text && !(kept?.savedAt > old.savedAt)) title?.setOld(old, () => saveOld(old, old.text));
  else if (unreached) title?.setUnreached(() => location.reload());
  else if (kept) title?.setKept(() => saveKept(kept), !!loaded);

  // ---- the picture ----------------------------------------------------------
  const game = new Game(store);
  syncFonts();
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
    if (!warned) toast('This phone is not saving your silo. It may be full. Make some room on it, or save a copy as a file, in Settings.', 'bad', 9000);
    warned = true;
  };
  ui.leaving = () => autosave.stop();
  ui.staying = () => { if (playing) autosave.start(); }; // it came to nothing
  ui.saveNow = () => autosave.saveNow('asked');

  // Another tab is at its title and about to open this silo: it gets it as it is
  // now, to the second. Once that one has it, nothing more may be written here.
  window.addEventListener('storage', (e) => { if (e.key === ASKS && playing && haveSilo()) saveLast(store.state); });

  /** The silo has been entered in another tab since. */
  function stopHere() {
    autosave.stop();
    playing = false;
    game.stop();
    cover(store.state.meta.siloName, 'You are playing in another tab now, so this one has stopped.', 'Play here');
  }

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
    renderer.rushing = speedNow() >= BAL.render.light.rushFrom;
    try { renderer.render(dt, simDt); } catch (err) { renderer.canvas.width += 0; throw err; } // whatever it was half way through is forgotten, or the next frame would be cut short too
    if (!!renderer.carry !== carrying) document.body.classList.toggle('carrying', (carrying = !carrying));
    gauge.render(dt);
  });

  window.DEEPWATER = { store, game, renderer, gauge, autosave, ui, BAL, emit, title, draw, greet, goTo, setSpeed, speedNow, closeSheets };
  status('Ready.');
  boot?.remove();

  // ---- through the door -----------------------------------------------------
  if (title) {
    title.ready({ onSettings: () => openSettings() });
    fresh = (await title.choice()) === 'new';
    if (fresh && old) told(old.savedAt);
    if (!fresh) await askForLast();
    // Every new silo is made here, over whatever was behind the title, so there
    // is one way to start and the difficulty is always the one picked.
    const next = fresh ? createNewGame({ difficulty: title.difficulty() }) : loaded && (await loadSince(loaded.savedAt))?.state;
    if (next) {
      Object.assign(next.settings, store.state.settings);
      game.reset(next);
      resetShell();
      renderer.reset();
      renderer.frameLit();
    }
  }
  takeSilo(stopHere);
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
  play(true);
  greet();
}

/** Whoever waits at the Gate for an answer, for the title. */
const atGate = ({ group: g }) => (g ? [`${people(g.people.length)} ${g.people.length === 1 ? 'is' : 'are'} at the Gate`] : []);

const TOLD = 'deepwater:told';
/** Which old silo the title has told the player about: when it was saved. Once a new one has been begun it is for the settings to offer, or it would seem to be the one that was given up last. */
function told(savedAt) {
  try { if (savedAt) localStorage.setItem(TOLD, savedAt); return Number(localStorage.getItem(TOLD)); } catch { return 0; } // no storage: then it is said again
}

const ASKS = 'deepwater:asks', ANSWER_MS = 150;
/** Whichever other tab is playing this silo leaves it as it is now, before this one looks for the last of it. */
async function askForLast() {
  try { localStorage.setItem(ASKS, String(Date.now())); } catch { return; }
  await new Promise((ok) => setTimeout(ok, ANSWER_MS));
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
    'action:BUILT': 'complete', 'action:JOIN': 'birth', 'action:DIE': 'death',
    'action:TRIP': 'depart', 'action:TRIP_HOME': 'ret',
  };
  // In a big silo with the clock running fast all of it happens at once, and that would only be noise.
  const last = {};
  for (const [channel, cue] of Object.entries(CUES)) on(channel, () => {
    const now = performance.now();
    if (now - (last[cue] ?? -Infinity) < BAL.screen.cueMs) return;
    last[cue] = now; audio.play(cue);
  });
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
function registerServiceWorker(inside) {
  const sw = navigator.serviceWorker;
  if (!sw) return;
  const atDoor = () => !inside() && !sheetOpen(); // where nothing is lost by starting the page again
  const tell = () => toast('A new version is ready. Close and reopen the game to get it.', 'good');
  let reg = null, switching = false, again = 0;
  // It cannot take over while the one in use still has something to answer, or
  // while the game is open in another tab. So it is asked again after a while.
  const offer = () => {
    clearTimeout(again);
    const next = reg.waiting;
    if (!next || !sw.controller) return; // the first install is not news to anybody
    if (atDoor()) {
      switching = true;
      next.postMessage('SKIP_WAITING');
    } else if (inside()) return tell();
    again = setTimeout(offer, BAL.screen.takeOverMs);
  };
  const watch = (worker) =>
    worker?.addEventListener('statechange', () => {
      if (worker.state === 'installed') offer();
    });
  const register = async () => {
    try {
      reg = await sw.register('./sw.js', { scope: './' });
      offer();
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
  sw.removeEventListener('controllerchange', window.startAgain); // from index.html: it is seen to here from now on
  sw.addEventListener('controllerchange', () => {
    if (!hadController) hadController = true;
    else if (atDoor() || (switching && !inside())) location.reload();
    else {
      // The player has gone in while it was taking over. The page starts again when they next come back to it, and never under their hands.
      document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') location.reload(); });
      tell();
    }
  });
}

/** Over everything, title and all: why there is no game here, and a button that opens it afresh. */
function cover(name, text, button) {
  document.body.append(el('div.boot', el('div.boot-inner', el('div.boot-mark', name), note(text), act(button, { onclick: () => location.reload() }))));
}

main().catch((err) => {
  console.error(err);
  cover('Deepwater', `The silo did not come up. ${err?.message || err}`, 'Try again');
});
