/**
 * main.js — boot.
 *
 * Order matters here: reducers must be registered before any state exists,
 * the save layer must be asked for a game before we invent one, and the loop
 * must not start until catch-up has finished replaying the player's absence.
 */

import { BAL } from './config/balance.js';
import { createStore } from './core/store.js';
import { registerCoreReducers } from './core/reducers.js';
import { createNewGame, rehydrate } from './core/newgame.js';
import { Game } from './core/game.js';
import { on, emit } from './core/events.js';
import { autoAssign } from './sim/jobs.js';
import { loadGame, Autosave, summarise } from './core/save.js';
import { runCatchup } from './core/catchup.js';
import { showReturnReport } from './ui/returnReport.js';
import { showEnding } from './ui/ending.js';
import { runColdOpen } from './ui/coldOpen.js';
import { bindCalls } from './ui/callSheet.js';
import { openLevelSheet, openWakeSheet } from './ui/levelSheet.js';
import { openTitle } from './ui/title.js';
import { ALERT_COACH, REPORT_COACH } from './data/tutorial.js';
import { startTutorial } from './ui/tutorial.js';

import { SiloRenderer, syncPaletteFromCSS } from './render/canvas.js';
import { DepthGauge } from './render/depthgauge.js';
import { loadAtlas } from './render/sprites.js';
import { deathMarkAt, citizenAt } from './render/citizens.js';
import { bindTouch } from './ui/touch.js';
import { fullName } from './sim/population.js';
import { loadArtwork, primeRoomSkills } from './ui/artwork.js';
import * as audio from './audio/audio.js';

import { Shell } from './ui/shell.js';
import { openRoom } from './ui/roomView.js';
import { openCitizen } from './ui/citizenCard.js';
import { ROOMS } from './data/rooms.js';
import { toast, modal, closeTopModal, button, el } from './ui/dom.js';
import { CRISES } from './data/events.js';
import { openSettings } from './ui/settings.js';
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
  // Kicked off here rather than awaited at first use: the title draws people,
  // and this is the only thing on the boot path that goes to the network.
  loadAtlas('./assets/');

  // ---- load or create -----------------------------------------------------
  status('Looking for a silo…');
  let loaded = null;
  // "Begin again" from the ending screen sets this and reloads, because a
  // finished campaign must not be resumed — the alternative is reopening a
  // silo whose last log entry says everybody in it is dead.
  let startFresh = false;
  try {
    startFresh = localStorage.getItem('deepwater:newgame') === '1';
    localStorage.removeItem('deepwater:newgame');
  } catch { /* storage refused; there is nothing to begin again from */ }
  try {
    if (!startFresh) loaded = await loadGame(0);
  } catch (err) {
    // A save we can't read must not block a new game.
    console.error('[boot] could not load the save:', err);
  }

  let isNewGame = false;
  let state;
  if (loaded) {
    state = loaded.state;
    if (loaded.usedBackup) {
      console.warn('[boot] primary save was unreadable; restored from the backup.');
    }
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
  document.body.classList.toggle('reduced-motion', !!state.settings.reducedMotion);
  const store = createStore(rehydrate(state));

  // The door now knows what is behind it: Continue, with the day and the
  // headcount on it, or nothing to continue. Reduced motion is the player's
  // own setting rather than the OS default, so the title takes it from here.
  title?.setReducedMotion(state.settings.reducedMotion);
  title?.setSave(isNewGame ? null : summarise(store.state));

  if (isNewGame) {
    // Staff the silo so the player opens on a running building, not a still one.
    store.dispatchAll(autoAssign(store.state));
  }

  const game = new Game(store);

  // ---- render -------------------------------------------------------------
  status('Bringing up the lights…');
  syncPaletteFromCSS();
  const siloCanvas = document.getElementById('silo-canvas');
  const gaugeCanvas = document.getElementById('gauge-canvas');

  await loadAtlas('./assets/');
  // Imported artwork, if any has been. Deliberately not awaited alongside the
  // atlas as a hard requirement: a silo with no art/ directory boots exactly
  // as it did before, drawing everything procedurally.
  primeRoomSkills(ROOMS);
  await loadArtwork();
  appRoot.hidden = false; // canvases need layout before they can size themselves
  const renderer = new SiloRenderer(siloCanvas, store);
  const gauge = new DepthGauge(gaugeCanvas, store, renderer);
  renderer.focusFloor(store.state.ui.cameraFloor ?? 3, true);

  const onResize = () => {
    renderer.resize();
    gauge.resize();
  };
  window.addEventListener('resize', onResize);
  // The lines above the silo come and go, and the canvas is whatever they leave.
  // Without this the picture is stretched to fit and every tap lands a thumb's
  // width below what it was aimed at.
  if (typeof ResizeObserver === 'function') {
    new ResizeObserver(() => {
      const r = siloCanvas.getBoundingClientRect();
      if (Math.round(r.width) === renderer.w && Math.round(r.height) === renderer.h) return;
      if (r.width < 2 || r.height < 2) return;
      onResize();
      renderer.render(0, 0);
      gauge.render(0);
    }).observe(siloCanvas);
  }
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
  shell.setSpeed(1);
  shell.renderChrome();

  renderer.onTap = (hit) => {
    // A death mark first. It is drawn over everything and it is the only thing
    // on the cross-section that asks to be acknowledged, so it takes the tap
    // ahead of the room it happens to be standing in.
    const mark = deathMarkAt(store.state, hit.worldX, hit.worldY);
    if (mark) {
      store.dispatch({ type: 'DEATH_ACKNOWLEDGE', id: mark.c.id });
      toast(`${fullName(mark.c)} — ${mark.c.causeOfDeath}.`);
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
    // sits.
    if (!hit.roomId) {
      const who = citizenAt(store.state, hit.worldX, hit.worldY, renderer);
      if (who) {
        openCitizen(store, who.id, { shell });
        return;
      }
    }
    if (hit.roomId) { openRoom(store, hit.roomId, shell); return; }
    store.dispatch({ type: 'UI_SET', ui: { cameraFloor: hit.floor } });
    const floor = store.state.silo.floors[hit.floor - 1];
    if (!floor) return;
    if (!floor.excavated) {
      // A door you can read the plan of. One being cut already says so itself.
      if (store.state.silo.excavating?.floor !== hit.floor) openLevelSheet(store, shell, hit.floor);
      return;
    }
    // A bare bay. The catalogue, and whatever is picked goes here.
    if (hit.slot >= 0 && hit.slot < BAL.silo.slotsPerFloor) {
      shell.pendingBay = { floor: hit.floor, slot: hit.slot };
      shell.open('build');
    }
  };
  shell.onAlertFloor = (floor, kind) => gauge.flag(floor, kind);
  shell.onFocusFloor = (n) => renderer.focusFloor(n);
  shell.onFocusRoom = (room) => renderer.focusRoom(room);

  // Everything on the cross-section that answers a finger with something other
  // than a panel: lighting a room, cutting a seal, taking a crate, picking
  // somebody up. And the one view button. See ui/touch.js.
  shell.renderer = renderer; // the guide rings signs the renderer drew
  bindTouch({ store, shell, renderer });
  bindCalls({ store, shell });
  shell.onWakeSheet = (n) => openWakeSheet(store, shell, n);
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
    audio.play('death');
  });

  // ---- audio --------------------------------------------------------------
  // Browsers require a gesture before any sound; so does taste. The first
  // tap anywhere starts the context and unmutes if the player wants it.
  const kickAudio = async () => {
    await audio.start();
    audio.setMuted(store.state.settings.muted !== false);
    audio.setVolume(store.state.settings.volume ?? 0.6);
  };
  document.addEventListener('pointerdown', kickAudio, { once: true });
  document.addEventListener('keydown', kickAudio, { once: true });

  const CUES = {
    'action:ROOM_BUILD': 'build',
    'action:ROOM_MERGE': 'build',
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
  };
  for (const [channel, cue] of Object.entries(CUES)) on(channel, () => audio.play(cue));
  on('alert', (a) => audio.play(a.kind === 'warn' ? 'alarm' : 'alert'));
  on('cycle', () => audio.updateAmbient(store.state));

  // ---- persistence --------------------------------------------------------
  const autosave = new Autosave(store);
  autosave.start();

  // ---- run ----------------------------------------------------------------
  game.onFrame((dt, simDt) => {
    renderer.render(dt, simDt);
    gauge.render(dt);
  });

  // ---- expose for debugging ----------------------------------------------
  window.DEEPWATER = { store, game, shell, renderer, gauge, autosave, BAL, emit, runCatchup, title };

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
    // "New silo" over a silo that already exists is the only destructive
    // answer in the game, and the title has already asked before it gets here.
    // The swap is done in place rather than by reloading the page: nothing has
    // ticked, drawn or autosaved, so there is no half-played silo to leave
    // behind — and a reload would cost the player a second launch and a second
    // tap on the same button.
    if (choice === 'new' && !isNewGame) {
      isNewGame = true;
      store.replace(rehydrate(createNewGame({})));
      // A fresh silo takes the OS preference again, the same as one created at
      // the top of this function. Through a dispatch, not by hand: the store
      // exists now, and nothing outside a reducer writes to state.
      store.dispatch({ type: 'SETTING_SET', settings: { reducedMotion: reduced } });
      document.body.classList.toggle('reduced-motion', !!reduced);
      store.dispatchAll(autoAssign(store.state));
      shell.renderChrome();
      renderer.focusFloor(store.state.ui.cameraFloor ?? 3, true);
    }
  }

  // ---- catch up on the absence -------------------------------------------
  // After the choice, so a player starting again never waits on a week of
  // somebody else's absence — and still before the first frame of the real
  // silo, so nobody sees it in its pre-absence state and watches it jump.
  let report = null;
  if (!isNewGame) {
    status('Reading the shift logs…');
    try {
      report = runCatchup(store, game);
    } catch (err) {
      console.error('[boot] catch-up failed:', err);
    }
    renderer.focusFloor(store.state.ui.cameraFloor ?? 3, true);
  }

  await title?.close();
  game.start();

  // A new silo opens dark, with the player at the switch (ui/coldOpen.js). The
  // clock is stopped behind it. The old handover letter is still in Settings.
  //
  // Read before the cold open writes it: a save that had already seen the
  // opening before this build existed must not be handed a tutorial on day two
  // hundred.
  const hadHandover = !!store.state.flags.tutorialSeen;
  if (isNewGame && !hadHandover) {
    shell.setSpeed(0);
    await runColdOpen({ store, renderer });
    store.dispatch({ type: 'FLAG_SET', flags: { tutorialSeen: true } });
    shell.setSpeed(1);
  }
  // From here somebody is at the desk, and people can knock.
  game.atDesk = true;

  // The guided first session. It spotlights the real control, waits for the
  // player to use it, and does not advance on a timer. Skippable at any step,
  // resumes where it was left after a reload, and never returns once it has
  // been finished or skipped — except on request, from Settings ⚙.
  let tutorial = null;
  const runGuide = () => {
    tutorial?.stop?.();
    tutorial = startTutorial({
      store,
      shell,
      alreadySeen: hadHandover,
      // Flush once, when the guide ends. The autosave interval is twenty
      // seconds, and a player who skips it and closes the tab inside that
      // window would be shown the whole thing again on the way back in.
      onPersist: () => autosave.saveNow('tutorial'),
      onEnd: (completed) => {
        // Both of the things the guide could not point at, armed together.
        // Neither writes a flag: they are offered to somebody who has just
        // finished the guide, in the session they finished it in, so there is
        // nothing to migrate and nothing to show a silo on day 200.
        if (completed) { armAlertCoach(); armReportCoach(); }
      },
    });
    window.DEEPWATER.tutorial = tutorial;
    return tutorial;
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
    const disarm = on('alert', () => {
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
   * The other lesson that cannot be given in advance.
   *
   * The shift report is a bar under the standing order that does not exist
   * until a shift ends with something in it, and the room the guide has just
   * had the player order does not report until it comes online — measured,
   * three shifts, four and a half minutes at 1×. So this watches for the line
   * rather than guessing at a delay, and says one sentence the moment it is
   * there to point at. Polled rather than evented: the bar's visibility is a
   * render decision (`renderChangeLine` weighs staleness and unread count),
   * and asking the document is the only thing that cannot disagree with it.
   */
  function armReportCoach() {
    const timer = setInterval(() => {
      const bar = document.getElementById('change-line');
      if (!bar || bar.hidden || !bar.getClientRects().length) return;
      if (startCoach(REPORT_COACH)) clearInterval(timer);
    }, 1000);
  }

  /**
   * One coach at a time. Two cards pointing at different corners of the same
   * screen is not twice the guidance, and the second would be drawn by the
   * same overlay as the first.
   */
  let coachRunning = null;
  function startCoach(steps) {
    if (coachRunning) return false;
    coachRunning = startTutorial({
      store, shell, steps, persist: false, label: 'The silo',
      onEnd: () => { coachRunning = null; },
    });
    return !!coachRunning;
  }

  // Settings ⚙ can run it again. The guide is eight minutes of the game's
  // best explanation of itself and used to be unreachable the moment it ended.
  shell.onReplayGuide = () => {
    store.dispatch({ type: 'FLAG_SET', flags: { tutorialStep: 0 } });
    runGuide();
  };

  if (replayGuideOnEntry) store.dispatch({ type: 'FLAG_SET', flags: { tutorialStep: 0 } });
  runGuide();

  // The report is the reward for coming back, so it gets the screen to
  // itself and the silo stays paused until it's been read.
  if (report) {
    const resumeSpeed = store.state.settings.speed ?? 1;
    shell.setSpeed(0);
    renderer.focusFloor(store.state.ui.cameraFloor ?? 3, true);
    await showReturnReport(report);
    shell.setSpeed(resumeSpeed || 1);
  }

  // The endings are the payoff for the whole campaign, so they stop the clock
  // and take the screen. Watched live or discovered on resume, it's the same
  // screen — a silo that reached its ending while the tab was closed still
  // reached it.
  // Scripted crises stop the clock and take a dialog. They land five times
  // across a campaign, on a real-time schedule, and each one is a decision
  // the player is meant to arrive at having read it — not a line that scrolls
  // past while the silo keeps running.
  on('crisis', ({ id }) => {
    const crisis = CRISES[id];
    if (!crisis) return;
    const resumeSpeed = store.state.settings.speed ?? 1;
    shell.setSpeed(0);
    modal({
      title: crisis.name,
      body: el(
        'div',
        el('div.crisis-headline', crisis.headline),
        el('div.crisis-text', crisis.text),
        crisis.advice ? el('div.crisis-advice', crisis.advice) : null
      ),
      actions: [
        button('Understood', {
          class: 'primary',
          onclick: () => {
            closeTopModal();
            shell.setSpeed(resumeSpeed || 1);
          },
        }),
      ],
      onClose: () => shell.setSpeed(resumeSpeed || 1),
    });
  });

  let endingShown = false;
  const presentEnding = async () => {
    if (endingShown || !store.state.meta.gameOver) return;
    endingShown = true;
    shell.setSpeed(0);
    await showEnding(store.state, {
      onNewGame: () => {
        // A finished campaign is finished. Clearing the slot and reloading is
        // the only honest way back — resuming would resurrect a dead silo.
        try { localStorage.setItem('deepwater:newgame', '1'); } catch { /* see boot */ }
        location.reload();
      },
    });
  };
  on('game-over', () => { presentEnding(); });
  await presentEnding();

  registerServiceWorker();
}

function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  const register = () =>
    navigator.serviceWorker.register('./sw.js', { scope: './' }).catch((err) => {
      // Not fatal: the game runs fine without offline caching.
      console.warn('[sw] registration failed:', err);
    });
  // Boot is async (IndexedDB), so by the time we get here the load event has
  // usually already fired — waiting for it unconditionally means the worker
  // never registers and the game silently loses offline support.
  if (document.readyState === 'complete') register();
  else window.addEventListener('load', register, { once: true });

  // Say when a new build has landed.
  //
  // The worker is versioned by the hash of everything it caches now, so a new
  // build really does install a new worker, sweep the old cache and claim the
  // page. What the *page* is running is still the old modules — they were
  // imported before any of that happened — so without this the player carries
  // on in the previous build until they next launch, which is the tail of the
  // same "one session behind" problem and the half a cache name cannot fix.
  //
  // A toast rather than a forced reload: this is a game with an autosave, not
  // a document, and reloading somebody mid-shift because a deploy finished is
  // the sort of thing that loses a raid. `controllerchange` fires once per
  // takeover; the guard is for the first registration on a page that had no
  // controller at all, which is an install rather than an update and is not
  // news to anybody.
  let hadController = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController) { hadController = true; return; }
    toast('A new build of Deepwater is ready — reload when you are at a good moment.', 'good');
  });
}

main().catch((err) => {
  console.error(err);
  boot?.classList.add('error');
  status('The silo did not come up. ' + (err?.message || String(err)));
});
