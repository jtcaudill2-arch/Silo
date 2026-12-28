/**
 * main.js — boot.
 *
 * Order matters here: reducers must be registered before any state exists,
 * the save layer must be asked for a game before we invent one, and the loop
 * must not start until the player has come through the title screen.
 */

import { BAL } from './config/balance.js';
import { createStore } from './core/store.js';
import { registerCoreReducers } from './core/reducers.js';
import { createNewGame, rehydrate } from './core/newgame.js';
import { Game } from './core/game.js';
import { on, emit } from './core/events.js';
import { autoAssign } from './sim/jobs.js';
import { loadGame, keptSave, readSettings, keepSettings, Autosave, summarise } from './core/save.js';
import { showEnding } from './ui/ending.js';
import { runColdOpen } from './ui/coldOpen.js';
import { mountHands } from './ui/hands.js';
import { openLevelSheet } from './ui/levelSheet.js';
import { openTitle } from './ui/title.js';
import { ALERT_COACH, REPORT_COACH, HAND_COACH, leaveOneEmpty } from './data/tutorial.js';
import { startTutorial } from './ui/tutorial.js';

import { SiloRenderer, syncPaletteFromCSS, WORLD_W } from './render/canvas.js';
import { DepthGauge } from './render/depthgauge.js';
import { loadArt } from './render/art.js';
import { deathMarkAt, citizenAt } from './render/citizens.js';
import { fullName } from './sim/population.js';
import * as audio from './audio/audio.js';

import { Shell } from './ui/shell.js';
import { openRoom } from './ui/roomView.js';
import { openRefit } from './ui/refitView.js';
import { swallowNextClick } from './ui/cityParts.js';
import { openCitizen } from './ui/citizenCard.js';
import { toast } from './ui/dom.js';
import { openSettings, saveKept } from './ui/settings.js';
import { openBattle } from './ui/battleView.js';
import { claim, mountInbox, whenFree } from './ui/decisionView.js';
import { mountGoals, resetGoals } from './ui/goalsView.js';
import { mountOccupied, openOccupied } from './ui/occupiedView.js';
import { mountRivals } from './ui/rivalsView.js';
import { resourcesPanel } from './ui/panels/resources.js';
import { populationPanel } from './ui/panels/population.js';
import { buildPanel } from './ui/panels/build.js';
import { researchPanel } from './ui/panels/research.js';
import { militaryPanel } from './ui/panels/military.js';
import { airlockPanel } from './ui/panels/airlock.js';
import { radioPanel } from './ui/panels/radio.js';
import { policyPanel } from './ui/panels/policy.js';
import { logPanel } from './ui/panels/log.js';

const boot = document.getElementById('boot');
const bootStatus = document.getElementById('boot-status');
const appRoot = document.getElementById('app');

function status(text) {
  if (bootStatus) bootStatus.textContent = text;
}

async function main() {
  status('Reading the handover file…');
  registerCoreReducers();

  // Respect the OS motion preference before anything animates.
  const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
  if (reduced) document.body.classList.add('reduced-motion');

  let playing = false; // false until the player is through the title screen
  registerServiceWorker(() => !playing && !document.querySelector('.modal'));

  // ---- the title screen ---------------------------------------------------
  // First, and before anything is awaited. It draws a silo it generates
  // itself, so the descent is on screen while IndexedDB is still being asked
  // whether there is a save — see ui/title.js for why that matters. The whole
  // boot below happens behind it; the player's choice is taken at the end.
  let title = null;
  try {
    title = openTitle({ onFirstPaint: () => boot?.remove() });
  } catch (err) {
    // A broken door must not lock the player out of the building: log it, drop
    // whatever half of the screen made it into the document, and boot.
    console.error('[boot] the title screen did not come up:', err);
    document.getElementById('title')?.remove();
    title = null;
  }
  loadArt('./assets/'); // the title draws rooms too

  // ---- load or create -----------------------------------------------------
  status('Looking for a silo…');
  let loaded = null;
  let kept = null; // one that could not be opened, set aside by loadGame
  // "Begin again" from the ending screen sets this and reloads, because a
  // finished campaign must not be resumed — the alternative is reopening a
  // silo whose last log entry says everybody in it is dead.
  const startFresh = localStorage.getItem('deepwater:newgame') === '1';
  localStorage.removeItem('deepwater:newgame');
  try {
    if (!startFresh) loaded = await loadGame(0);
    kept = await keptSave(0);
  } catch (err) {
    // A save we can't read must not block a new game.
    console.error('[boot] could not load the save:', err);
  }

  let isNewGame = false;
  let state;
  if (loaded) {
    state = loaded.state;
  } else {
    status('Waking the silo…');
    state = createNewGame({});
    isNewGame = true;
  }
  // The system preference is the *default*, not an override. Assigning it
  // unconditionally meant a player who turned reduced motion on by hand got
  // it turned back off on every reload, because their OS had no opinion —
  // the one setting in here that somebody might actually need was the one
  // that would not stay put.
  if (state.settings.reducedMotion === undefined || isNewGame) {
    state.settings.reducedMotion = reduced;
  }
  // The player's settings outlive any one silo. A save from before they were
  // kept apart is where they still are.
  Object.assign(state.settings, readSettings());
  if (loaded) keepSettings(state.settings);
  on('action:SETTING_SET', (a) => keepSettings(a.settings));
  document.body.classList.toggle('reduced-motion', !!state.settings.reducedMotion);
  const store = createStore(rehydrate(state));

  // The door now knows what is behind it: Continue, with the day and the
  // headcount on it, or nothing to continue. Reduced motion is the player's
  // own setting rather than the OS default, so the title takes it from here.
  title?.setReducedMotion(state.settings.reducedMotion);
  title?.setSave(isNewGame ? null : summarise(store.state));
  if (kept) title?.setKept(() => saveKept(kept), !!loaded);

  if (isNewGame) {
    // Staff the silo so the player opens on a running building, not a still one.
    store.dispatchAll(autoAssign(store.state));
  }

  const game = new Game(store);
  game.battleHandler = (battle) => openBattle(store, battle);

  // ---- render -------------------------------------------------------------
  status('Bringing up the lights…');
  syncPaletteFromCSS();
  const siloCanvas = document.getElementById('silo-canvas');
  const gaugeCanvas = document.getElementById('gauge-canvas');

  // Worth a moment's wait so the silo opens painted, but a slow line must never hold the door.
  await Promise.race([Promise.all([loadArt('./assets/'), document.fonts?.ready]), new Promise((ok) => setTimeout(ok, BAL.render.artWaitMs))]);
  appRoot.hidden = false; // canvases need layout before they can size themselves
  const renderer = new SiloRenderer(siloCanvas, store);
  const gauge = new DepthGauge(gaugeCanvas, store, renderer);
  renderer.frameLit();

  const onResize = () => {
    renderer.resize();
    gauge.resize();
  };
  window.addEventListener('resize', onResize);
  window.addEventListener('orientationchange', onResize);

  // ---- shell --------------------------------------------------------------
  const shell = new Shell(store, game);
  shell
    .register(buildPanel)
    .register(populationPanel)
    .register(researchPanel)
    .register(militaryPanel)
    .register(airlockPanel)
    .register(radioPanel)
    .register(policyPanel)
    .register(resourcesPanel)
    .register(logPanel);
  shell.buildNav();
  // Back at the speed they left it. Never paused: a silo that opens stopped
  // looks broken.
  shell.setSpeed(store.state.settings.speed || 1);
  shell.renderChrome();

  mountInbox(store, game);
  mountGoals(store, game, shell);
  mountOccupied(store, game);
  mountRivals(store, game, shell);

  renderer.onTap = (hit) => {
    // The browser's own click follows this tap and lands on whatever it opens.
    swallowNextClick();
    // A death mark first. It is drawn over everything and it is the only thing
    // on the cross-section that asks to be acknowledged, so it takes the tap
    // ahead of the room it happens to be standing in.
    const mark = deathMarkAt(store.state, hit.worldX, hit.worldY);
    if (mark) {
      store.dispatch({ type: 'DEATH_ACKNOWLEDGE', id: mark.c.id });
      toast(`${fullName(mark.c)}: ${mark.c.causeOfDeath}.`);
      return;
    }
    // Then a person — but only where there is no room under them.
    //
    // Until this the living were the one thing on the cross-section that could
    // not be touched: you could tap somebody's grave and be told their name and
    // what killed them, and not the person standing beside it.
    //
    // Letting them win over the room was tried first and is wrong. People stand
    // in the middle of the rooms they work in, which is exactly where a thumb
    // aims to open one, so the browser suite's room check started opening
    // citizen cards — and tightening the box did not help, because the conflict
    // is not the box's size, it is that both targets occupy the same pixels.
    // Tightening it only made the theft intermittent, which is worse.
    //
    // So: a bay belongs to its room, and everywhere else belongs to whoever is
    // standing there — the great stair, the corridors, the idle floors, which
    // is where the off-shift half of the silo is and the half a player has no
    // other way to reach. Somebody at a post is one tap further away, through
    // the crew list in the room they are working in, where their name already
    // sits. The stair stands in front of the rooms it passes, so whoever is on it
    // comes first there too.
    const onStair = Math.abs(hit.worldX - WORLD_W / 2) <= BAL.render.stairWidth / 2;
    if (!hit.roomId || onStair) {
      const who = citizenAt(store.state, hit.worldX, hit.worldY, renderer);
      if (who) {
        openCitizen(store, who.id, { shell });
        return;
      }
    }
    const floor = store.state.silo.floors[hit.floor - 1];
    if (floor?.occupied) openOccupied(hit.floor);
    else if (hit.roomId) openRoom(store, hit.roomId, shell);
    else if (floor?.excavated && hit.slot != null) openRefit(store, { floor: hit.floor, slot: hit.slot }, shell);
    else if (floor && !floor.excavated) openLevelSheet(store, shell, hit.floor);
  };
  shell.onAlertFloor = (floor, kind) => gauge.flag(floor, kind);
  shell.onFocusFloor = (floor) => renderer.focusRoom({ floor, slot: 0, width: BAL.silo.slotsPerFloor });
  shell.onFocusRoom = (room) => renderer.focusRoom(room);
  shell.onAdvise = (roomId) => { renderer.advised = roomId; };
  mountHands({ store, shell, renderer });
  document
    .getElementById('btn-settings')
    .addEventListener('click', () => openSettings(store, game, shell));
  if (store.state.settings.largeText) document.documentElement.classList.add('large-text');
  shell.onOpenRoom = (roomId) => {
    const room = store.state.silo.rooms[roomId];
    if (room) renderer.focusRoom(room);
    shell.close();
    openRoom(store, roomId, shell);
  };

  // A death pulses the rail at the floor it happened on, so the player's eye
  // goes to the place rather than to a notification.
  on('death', ({ citizen }) => {
    const room = citizen.job ? store.state.silo.rooms[citizen.job.roomId] : null;
    if (room) gauge.flag(room.floor, 'warn');
    shell.slowDown();
    audio.play('death');
  });

  // ---- audio --------------------------------------------------------------
  // Browsers require a gesture before any sound; so does taste. Every tap asks,
  // for as long as there is none: a call or another app can stop it at any time,
  // and which of these counts as a gesture depends on the browser.
  const wakeAudio = () => {
    if (!audio.isRunning()) {
      audio.setMuted(store.state.settings.muted !== false);
      audio.setVolume(store.state.settings.volume ?? 0.6);
    }
    audio.wake();
  };
  for (const gesture of ['touchend', 'pointerup', 'mousedown', 'click', 'keydown']) {
    document.addEventListener(gesture, wakeAudio, { capture: true, passive: true });
  }
  // Every button answers. One that already made a sound of its own is left alone.
  document.addEventListener('click', (e) => {
    if (!e.target.closest?.('button, [role=button], [role=tab]')) return;
    const before = audio.cues();
    setTimeout(() => { if (audio.cues() === before) audio.play('tap'); }, 30);
  }, { capture: true, passive: true });

  const CUES = {
    'action:ROOM_BUILD': 'build',
    'action:ROOM_REFIT': 'build',
    'action:EXCAVATION_START': 'excavate',
    'action:EXCAVATION_COMPLETE': 'complete',
    'action:RESEARCH_COMPLETE': 'research',
    'action:EXPEDITION_LAUNCH': 'depart',
    'action:EXPEDITION_RESOLVE': 'ret',
    'action:DECON': 'decon',
    'action:TRANSMISSION': 'radio',
    'action:CRIME_ADD': 'alert',
    'action:INVESTIGATION_OPEN': 'alarm',
    'action:CITIZEN_ADD': 'birth',
    'action:GEAR_CRAFT': 'confirm',
    'action:SILO_TREATY': 'transmit',
    'action:DECISION_ADD': 'decision',
    day: 'day',
  };
  for (const [channel, cue] of Object.entries(CUES)) on(channel, () => audio.play(cue));
  // Paying for a room clicks; the room coming on is the sound worth waiting for.
  on('action:ROOM_PATCH', (a) => {
    if (a.patch.found === false || a.patch.upgradingUntilCycle) audio.play('build');
  });
  renderer.onRestored = () => audio.play('restore');
  renderer.onHarvest = () => audio.play('collect');
  on('alert', (a) => audio.play(a.kind === 'warn' ? 'alarm' : 'alert'));
  on('cycle', () => audio.updateAmbient(store.state));

  // ---- persistence --------------------------------------------------------
  const autosave = new Autosave(store); // started at the door, not before it
  // Asked of the browser once: a silo is not to be cleared away to make room.
  navigator.storage?.persist?.().catch(() => {});
  let warned = false;
  autosave.onSaved = () => { warned = false; };
  autosave.onFailed = () => {
    if (!warned) toast('This phone is not saving your silo. Close the game and open it again, or use Export save in Settings.', 'bad', 9000);
    warned = true;
  };
  shell.onLeaving = () => autosave.stop();

  // The silo only runs while somebody is playing it. The autosave above writes
  // on the way out; this stops the clock and the sound, and starts both again
  // exactly where they were.
  // A phone on its side is put away too: styles.css covers the game until it is
  // upright, on the same terms as this query.
  const sideways = matchMedia('(orientation: landscape) and (max-height: 500px) and (min-width: 560px) and (pointer: coarse)');
  const rest = () => {
    const away = document.visibilityState === 'hidden' || sideways.matches;
    if (away) game.stop();
    else if (playing) game.start();
    audio.suspend(away);
  };
  document.addEventListener('visibilitychange', rest);
  sideways.addEventListener('change', rest);

  // ---- run ----------------------------------------------------------------
  const stage = document.getElementById('stage');
  let wasDeep = false;
  let wasCarrying = false;
  game.onFrame((dt, simDt) => {
    renderer.covered = shell.stageCovered();
    renderer.render(dt, simDt);
    // Away from the surface there is no sky for the cards to sit in.
    const deep = renderer.camY > BAL.feel.peek / -2;
    if (deep !== wasDeep) stage.classList.toggle('deep', (wasDeep = deep));
    // Nothing hangs over the silo while somebody is being carried across it.
    if (!!renderer.carry !== wasCarrying) document.body.classList.toggle('carrying', (wasCarrying = !wasCarrying));
    gauge.render(dt);
  });

  // ---- expose for debugging ----------------------------------------------
  window.DEEPWATER = { store, game, shell, renderer, gauge, autosave, BAL, emit, title };

  status('Ready.');
  boot?.remove();

  // ---- the door ------------------------------------------------------------
  // Everything above is built and nothing is ticking yet. The title screen has
  // been on the glass since the first frame; this is where the tap it has been
  // waiting for lands.

  // Settings opens for real from the title, and the guided first session does
  // not exist until the silo does. Asking to replay it from that screen means
  // "when I get in" rather than "now" — without this the button is simply dead
  // there, because `shell.onReplayGuide` is not wired until much further down.
  let replayGuideOnEntry = false;
  shell.onReplayGuide = () => {
    replayGuideOnEntry = true;
  };

  if (title) {
    title.ready({ onSettings: () => openSettings(store, game, shell) });
    const choice = await title.choice();
    // Every new silo is made here, over whatever booted behind the title, so
    // there is one way to start and the difficulty is always the one picked.
    // Nothing has ticked or been saved yet; what the player set in Settings is
    // theirs and comes along.
    if (choice === 'new') {
      isNewGame = true;
      const settings = { ...store.state.settings, speed: 1 };
      game.reset(rehydrate(createNewGame({ difficulty: title.difficulty() })));
      store.dispatch({ type: 'SETTING_SET', settings, emit: false }); // not a choice, a copy
      store.dispatchAll(autoAssign(store.state));
      store.dispatchAll(leaveOneEmpty(store.state));
      document.getElementById('inbox')?.replaceChildren();
      resetGoals();
      shell.setSpeed(1);
      shell.reset();
      renderer.reset();
      renderer.frameLit();
    }
  }

  await title?.close();
  playing = true;
  // From here on what is on the screen is what gets written. Any earlier and
  // looking at the title long enough would overwrite the silo being decided on.
  autosave.start();
  game.start();
  if (loaded?.usedBackup && !isNewGame) toast('Your last save could not be opened. This is the one before it.', 'bad');

  // A new silo opens dark, with the player at the switch and the clock
  // stopped. Then the guide, on the real controls. An app closed in the dark
  // opens in the dark again.
  //
  // Read before the opening writes it: a save from before the guide existed
  // must not be handed one on day two hundred.
  const hadHandover = !!store.state.flags.tutorialSeen;
  if (!hadHandover && store.state.flags.tutorialStep == null && store.state.clock.cycle === 0) {
    shell.setSpeed(0);
    await runColdOpen({ store, renderer });
    store.dispatch({ type: 'FLAG_SET', flags: { tutorialSeen: true } });
    shell.setSpeed(1);
  }

  // The guided first session. It spotlights the real control, waits for the
  // player to use it, and does not advance on a timer. Skippable at any step,
  // resumes where it was left after a reload, and never returns once it has
  // been finished or skipped — except on request, from Settings ⚙.
  let tutorial = null;
  let guiding = false;
  let coachRunning = null;
  const runGuide = (replay = false) => {
    coachRunning?.stop();
    tutorial?.stop?.();
    tutorial = startTutorial({
      store,
      shell,
      renderer,
      loop: game.loop,
      alreadySeen: hadHandover,
      // Flush once, when the guide ends. The autosave interval is twenty
      // seconds, and a player who skips it and closes the tab inside that
      // window would be shown the whole thing again on the way back in.
      onPersist: () => autosave.saveNow('tutorial'),
      onEnd: (completed) => {
        // The things the guide could not point at, armed together.
        // Neither writes a flag: they are offered to somebody who has just
        // finished the guide, in the session they finished it in, so there is
        // nothing to migrate and nothing to show a silo on day 200.
        guiding = false;
        if (completed) { armAlertCoach(); armCoach(REPORT_COACH, 2); armCoach(HAND_COACH, 5); }
        // Skipped, so nobody is going to crew the room that was left empty.
        // On a replay there is no such room, and the posts are the player's.
        else if (!replay) store.dispatchAll(autoAssign(store.state));
      },
    });
    guiding = !!tutorial;
    window.DEEPWATER.tutorial = tutorial;
  };

  /**
   * The one lesson the guide cannot give in advance.
   *
   * There is nothing to point at until the silo has something to interrupt the
   * player about, so this waits for the first alert of the session and then
   * says one sentence about the card that just landed. Armed in memory only:
   * it is offered to somebody who has just finished the guide, in the session
   * they finished it in, which needs no flag of its own and so no migration.
   */
  function armAlertCoach() {
    const disarm = on('alert', ({ kind }) => {
      if (kind !== 'warn' && kind !== 'bad') return;
      // One frame, so the card the coach is about is in the document. Disarmed
      // only once it has actually started: `startCoach` refuses while another
      // coach is up, and an alert that arrives during the shift-report card
      // must be waited for again rather than silently spent.
      requestAnimationFrame(() => {
        if (startCoach(ALERT_COACH)) disarm();
      });
    });
  }

  /**
   * The others wait for their subject to be on the screen, and for a few shifts
   * of just playing first. Polled rather than evented: whether the shift report
   * is showing is a render decision, and only the document cannot disagree.
   */
  function armCoach(steps, shifts) {
    const from = store.state.clock.cycle + shifts;
    const timer = setInterval(() => {
      if (store.state.clock.cycle >= from && !shell.stageCovered() && steps[0].ready() && startCoach(steps)) clearInterval(timer);
    }, 1000);
  }

  /**
   * One coach at a time. Two cards pointing at different corners of the same
   * screen is not twice the guidance, and the second would be drawn by the
   * same overlay as the first.
   */
  function startCoach(steps) {
    if (coachRunning || guiding) return false;
    coachRunning = startTutorial({
      store, shell, renderer, steps, persist: false, label: 'The silo',
      onEnd: () => { coachRunning = null; },
    });
    return !!coachRunning;
  }

  // Settings ⚙ can run it again.
  const again = { type: 'FLAG_SET', flags: { tutorialStep: 0, goalsSeen: false } };
  shell.onReplayGuide = () => {
    tutorial?.stop?.();
    store.dispatch(again);
    runGuide(true);
  };

  if (replayGuideOnEntry) store.dispatch(again);
  runGuide();

  // The endings are the payoff for the whole campaign, so they stop the clock
  // and take the screen. A won one does it once, and then the silo goes on.
  let endingShown = false;
  const presentEnding = async () => {
    if (endingShown || !store.state.meta.gameOver) return;
    endingShown = true;
    const release = claim(game);
    shell.setSpeed(0);
    const choice = await showEnding(store.state, {
      onNewGame: () => {
        // A finished campaign is finished. Clearing the slot and reloading is
        // the only honest way back — resuming would resurrect a dead silo.
        localStorage.setItem('deepwater:newgame', '1');
        location.reload();
      },
    });
    if (choice === 'new') return;
    // A lost silo does not go on. Back to the door, where a new one starts.
    if (!store.state.meta.ending) { location.reload(); return; }
    endingShown = false;
    store.dispatch({ type: 'KEEP_PLAYING' });
    release();
    shell.setSpeed(1);
  };
  // After the day's fights and questions, not underneath them.
  on('game-over', () => whenFree(game, presentEnding));
  if (store.state.meta.gameOver) whenFree(game, presentEnding);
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
