/**
 * shell.js — the persistent chrome: resource bar, clock, navbar, panel host.
 *
 * Panels register themselves here. Each panel is a plain object with a
 * `render(state)` that returns a DOM node; the shell rebuilds the active one
 * when the store changes, throttled to animation frames so a burst of actions
 * costs one repaint, not fifty.
 *
 * It also owns the four questions a player asks while watching a silo run,
 * because all four are answered by the chrome rather than by any one panel:
 *
 *   what just changed — a line over the dock for a few seconds, and the
 *     flash on the counter that moved. The Log keeps the whole list.
 *   why it happened   — every alert carries a sentence of cause, and every
 *     counter can be opened onto what produces it, what spends it and what
 *     the net is.
 *   what to do next   — the standing order carries the action itself, not
 *     just a description of it. Orders that mean "wait" carry no button, and
 *     orders the silo cannot pay for say what they are short of.
 *   where things are  — anything that names a room takes the cross-section
 *     to it: alerts, log entries, standing orders, the resource breakdown.
 */

import { BAL } from '../config/balance.js';
import { el, clear, fmt, fmtDelta, closeTopModal, button, chip, emblem, same, toast } from './dom.js';
import { on, emit } from '../core/events.js';
import * as orders from '../sim/directives.js';
import { lessonOrder } from '../data/tutorial.js';
import { canCall, call } from '../sim/arrivals.js';
import { getRoom } from '../data/rooms.js';
import { runningRooms } from '../sim/economy.js';
import { shiftFraction } from '../render/lit.js';
import {
  describeCost,
  canRepair,
  repair,
  canRestore,
  restore,
  canExcavate,
  startExcavation,
  canShore,
  shoreFloor,
  canUpgrade,
  upgrade,
  canDemolish,
} from '../sim/build.js';
import { openRefit } from './refitView.js';
import { confirmStrip } from './roomView.js';
import { openWakeSheet } from './levelSheet.js';
import { assignAll } from '../sim/jobs.js';
import { powerLedger } from '../sim/economy.js';
import { canStart as canStartResearch } from '../sim/research.js';
import { getResearch } from '../data/research.js';
import { canPost } from '../sim/people.js';
import { liveResourceKeys, newlyUnlocked, unlockedIds, lockReason, announce } from '../sim/unlocks.js';

/** Resources shown in the top strip, in this order. */
const STRIP = [
  { key: 'power', label: 'Power', name: 'Power' },
  { key: 'food', label: 'Food', name: 'Food' },
  { key: 'water', label: 'Water', name: 'Water' },
  { key: 'scrap', label: 'Scrap', name: 'Scrap' },
  { key: 'parts', label: 'Parts', name: 'Parts' },
  { key: 'fuel', label: 'Fuel', name: 'Fuel' },
  { key: 'meds', label: 'Meds', name: 'Meds' },
  { key: 'alloy', label: 'Alloy', name: 'Alloy' },
  { key: 'ammo', label: 'Ammo', name: 'Ammunition' },
  { key: 'chits', label: 'Chits', name: 'Chits' },
  { key: 'filters', label: 'Filters', name: 'Filters' },
];

/** Every box in a panel, not the insides of a picture, which come and go. */
const LAID_OUT = '*:not(svg *):not([data-shows] *)';

/** What goes on an alert, by its kind. */
const ALERT_ICON = { good: 'check', rad: 'radiation', unlock: 'unlock', birth: 'child', death: 'skull', radio: 'radio', info: 'info' };

const RES_NAME = Object.fromEntries(STRIP.map((d) => [d.key, d.name]));

/** Changes something louder has already said: an alert, a toast, a lit room. */
const SAID_ALREADY = new Set(['unlock', 'brownout', 'counter']);

/**
 * How loud each kind of change is, when a shift produced several.
 *
 * The bar has room for one line, so it has to be the right one: somebody
 * dying outranks a bay coming online, and a supply line crossing into deficit
 * outranks one crossing back out of it. Ties break toward the newest.
 */
const CHANGE_WEIGHT = {
  death: 100,
  brownout: 92,
  turned_down: 84,
  lost: 76,
  unlock: 64,
  turned_up: 52,
  online: 44,
  started: 30,
  counter: 28,
  birth: 20,
  plain: 10,
};

/**
 * Panels hold slow-moving data, so they redraw at 2Hz rather than every
 * frame. Rebuilding a few hundred rows sixty times a second is both wasted
 * work on a mid-range phone and — worse — it detaches the node under the
 * player's finger mid-tap, so presses get silently swallowed.
 */
const PANEL_REFRESH_MS = 500;
/**
 * How long a panel is left alone after it last scrolled.
 *
 * A momentum scroll on a phone runs well past the finger lifting, and a
 * rebuild landing inside one stops it dead. Long enough to cover an ordinary
 * flick settling, short enough that a panel is never more than about a second
 * stale while the player is reading a moving list.
 */
const PANEL_SCROLL_QUIET_MS = 400;

export class Shell {
  constructor(store, game) {
    this.store = store;
    this.game = game;
    this.panels = new Map();
    this.activePanel = null;
    this.rafPending = false;

    this.topbar = document.getElementById('topbar');
    this.strip = document.getElementById('resource-strip');
    this.navbar = document.getElementById('navbar');
    this.host = document.getElementById('panel-host');
    this.clockDate = document.getElementById('clock-date');
    this.clockShift = document.getElementById('clock-shift');
    this.speedBtn = document.getElementById('btn-speed');
    this.alertRail = document.getElementById('alert-rail');
    this.crewReadout = document.getElementById('crew-readout');
    this.directive = document.getElementById('directive');
    this.directiveMain = document.getElementById('directive-main');
    this.directiveText = document.getElementById('directive-text');
    this.directiveWhy = document.getElementById('directive-why');
    this.directiveFloor = document.getElementById('directive-floor');
    this.directiveAct = document.getElementById('directive-act');
    this.directiveMeta = el('div.directive-meta');
    this.directiveMeta.hidden = true;
    this.directive.append(this.directiveMeta);
    this.directiveMain.addEventListener('click', () => this.expandDirective());

    // ---- what just changed: one line over the dock, a few seconds long ----
    this.changes = [];
    this.unreadChanges = 0;
    this._snap = null;
    this._flash = new Map(); // resource key -> {dir, until}
    this._shownRes = new Map(); // resource key -> the figure currently on screen
    this._rollUntil = new Map(); // resource key -> when its roll must stop
    this._flashTimer = null;
    this.buildChangeLine();
    document.getElementById('btn-settings')?.replaceChildren(emblem('settings', 30));
    on('cycle', () => this.onCycle());

    // Unlock announcements. The baseline is null until the first paint, which
    // is what stops a save opened on a Thursday announcing five systems at
    // once; after that it is a list of *ids*, because reducers write state in
    // place and a held state reference always reports that nothing changed.
    this._unlockIds = null;
    this._announced = new Set();
    this._freshPanels = new Set();

    this.speedBtn.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-speed]');
      if (btn) this.setSpeed(Number(btn.dataset.speed));
    });
    this.crewReadout?.addEventListener('click', () => this.open('population'));
    document.getElementById('btn-clock').addEventListener('click', () => this.open('log'));

    on('alert', (a) => this.pushAlert(a));
    on('action:DECISION_ADD', (a) => a.urgent && this.slowDown());
    on('battle', () => this.slowDown());

    // Never rebuild a panel out from under a finger or a focused control.
    this.pointerDown = false;
    this.lastPanelRender = 0;
    this.lastScrollAt = 0;
    this.host.addEventListener('pointerdown', () => (this.pointerDown = true));
    window.addEventListener('pointerup', () => {
      this.pointerDown = false;
    });
    window.addEventListener('pointercancel', () => (this.pointerDown = false));

    // ...or out from under a surface that is still moving.
    //
    // `pointerDown` goes false the instant the finger leaves the glass, and on
    // a phone that is the moment the interesting part starts: the momentum
    // scroll runs for another half second or more. A rebuild landing in the
    // middle of one stops it dead, which is what "scrolling is rough, it
    // doesn't flow" is. Scroll does not bubble, so this listens in the capture
    // phase to catch every scroller in the panel at once.
    this.host.addEventListener('scroll', () => { this.lastScrollAt = performance.now(); }, true);

    this.store.subscribe(() => this.markDirty());
    document.addEventListener('keydown', (e) => this.onKey(e));
  }

  get state() {
    return this.store.state;
  }

  /** Forget the last silo: its shift reports, alerts, unlocks and open panel. */
  reset() {
    if (this.activePanel) this.close();
    for (const text of [...(this._alertNodes?.keys() || [])]) this.dropAlert(text);
    this.changes = [];
    this.unreadChanges = 0;
    this._snap = null;
    this._unlockIds = null;
    this._directiveKey = null;
    for (const m of [this._flash, this._shownRes, this._rollUntil, this._flipAt, this._announced, this._freshPanels]) m?.clear();
    if (this.changeLine) this.changeLine.hidden = true;
    this.renderChrome();
  }

  // ------------------------------------------------------------ panels ---

  register(panel) {
    this.panels.set(panel.id, panel);
    return this;
  }

  buildNav() {
    clear(this.navbar);
    for (const panel of this.panels.values()) {
      if (panel.hidden) continue;
      const btn = el(
        'button.nav-btn',
        {
          type: 'button',
          dataset: { panel: panel.id },
          onclick: () => this.toggle(panel.id),
          'aria-label': panel.title,
        },
        el('span.nav-glyph', emblem(panel.id === 'build' ? 'levels' : panel.id, 30)),
        el('span.nav-label', panel.nav || panel.title)
      );
      this.navbar.appendChild(btn);
    }
    this.syncNav();
  }

  syncNav() {
    for (const btn of this.navbar.children) {
      const id = btn.dataset.panel;
      const panel = this.panels.get(id);
      btn.classList.toggle('active', this.activePanel === id);
      const locked = panel?.locked?.(this.state);
      // A row of greyed-out buttons is a list of things you can't do. Nine
      // of them on the first morning reads as a game you have already fallen
      // behind in. Panels appear when they become usable and stay.
      btn.hidden = !!locked;
      btn.disabled = !!locked;
      btn.title = locked || panel?.title || '';
      // A panel that arrived while the player was watching keeps a mark until
      // they have opened it once. The announcement is a card that expires;
      // this is what is still there afterwards.
      btn.classList.toggle('fresh', this._freshPanels.has(id));

      const badgeCount = panel?.badge?.(this.state) || 0;
      let badge = btn.querySelector('.badge');
      if (badgeCount > 0) {
        if (!badge) {
          badge = el('span.badge');
          btn.appendChild(badge);
        }
        badge.textContent = badgeCount > 99 ? '99+' : String(badgeCount);
      } else if (badge) {
        badge.remove();
      }
    }
  }

  /**
   * `order` is the standing order that led here, if one did: a panel that has a
   * `show` goes to the tab, the sheet or the card the order is about.
   */
  open(id, order = null) {
    const panel = this.panels.get(id);
    if (!panel) {
      console.error(`[shell] no panel called "${id}"`);
      return;
    }
    if (panel.locked?.(this.state)) return;
    this._freshPanels.delete(id);
    this.activePanel = id;
    this.store.dispatch({ type: 'UI_SET', ui: { view: id } });
    panel.onOpen?.(this.state);
    const place = order && panel.show?.(order, this.state, this);
    this.host.hidden = false;
    this.renderPanel(true);
    this.syncNav();
    const at = place && this.host.querySelector(place);
    if (at) {
      at.scrollIntoView({ block: 'center' });
      at.animate?.([{ boxShadow: 'inset 0 0 0 2px var(--sodium)' }, { boxShadow: 'inset 0 0 0 2px transparent' }], 1600);
    }
  }

  close() {
    const panel = this.panels.get(this.activePanel);
    panel?.onClose?.(this.state);
    this.activePanel = null;
    this.host.hidden = true;
    clear(this.host);
    this.store.dispatch({ type: 'UI_SET', ui: { view: 'silo' } });
    this.syncNav();
  }

  toggle(id) {
    if (this.activePanel === id) this.close();
    else this.open(id);
  }

  /**
   * Rebuild the open panel. `force` bypasses the refresh throttle — used when
   * the player did something and expects to see the result immediately.
   */
  renderPanel(force = false) {
    if (!this.activePanel) return;
    const panel = this.panels.get(this.activePanel);
    if (!panel) return;

    const now = performance.now();
    if (!force) {
      const busy =
        this.pointerDown ||
        now - this.lastScrollAt < PANEL_SCROLL_QUIET_MS ||
        now - this.lastPanelRender < PANEL_REFRESH_MS ||
        // Don't yank a control the player is typing in or tabbing through.
        (this.host.contains(document.activeElement) && document.activeElement !== document.body);
      if (busy) {
        // Later, then. With the clock stopped nothing else would ask again.
        this._panelTimer ??= setTimeout(() => {
          this._panelTimer = null;
          this.renderPanel();
        }, PANEL_REFRESH_MS);
        return;
      }
    }
    this.lastPanelRender = now;

    const next = this.panelFrame(panel);

    // Say nothing when there is nothing to say.
    //
    // This rebuilt and swapped the whole panel twice a second regardless, and
    // the great majority of those rebuilds were identical to what was already
    // on screen — the silo does not change much in five hundred milliseconds.
    // Every one of them destroyed and recreated every node in the panel, and
    // that is the flicker: not a paint bug, the DOM being replaced under the
    // player about a hundred times a minute.
    //
    // `same` is a deep structural compare: tags, attributes, text, children.
    // It ignores listeners and scroll positions, which is exactly
    // right here: if the built tree is identical then the tree already on
    // screen is just as correct, carries live listeners of its own, and has
    // the player's scroll position in it. Building the frame and throwing it
    // away is cheaper than the reflow that swapping it would cost.
    const current = this.host.firstElementChild;
    if (current && same(current, next)) return;

    // Every scroller, not one. The old code restored `.panel-body`'s scrollTop
    // and nothing else, so the horizontal strip of building categories was
    // yanked back to the left twice a second — which reads, correctly, as the
    // list refusing to scroll. Keyed by position in document order, which
    // holds because the tree that replaces this one is nearly always the same
    // shape; a rebuild that really did change shape has no right answer and
    // gets the closest one.
    const scrolls = [];
    let i = 0;
    for (const node of this.host.querySelectorAll(LAID_OUT)) {
      if (node.scrollTop || node.scrollLeft) {
        scrolls.push({ i, top: node.scrollTop, left: node.scrollLeft });
      }
      i++;
    }

    clear(this.host);
    this.host.appendChild(next);

    if (scrolls.length) {
      const nodes = this.host.querySelectorAll(LAID_OUT);
      for (const s of scrolls) {
        const node = nodes[s.i];
        if (!node) continue;
        if (s.top) node.scrollTop = s.top;
        if (s.left) node.scrollLeft = s.left;
      }
    }
    this.settleTabs();
  }

  /**
   * Tab strips that do not fit have to admit it, and have to be reachable.
   *
   * Research has six branches and they are 795px of tabs in a 374px panel, so
   * three of them — Metallurgy & Arms, Surface Science, Governance & Signal —
   * sat off the right edge with nothing on screen saying a strip that scrolls
   * was a strip that scrolls. Measured, not guessed: the audit walked every
   * panel and found it.
   *
   * Two things fix it and both belong here rather than in the panels, because
   * a panel rebuilds itself twice a second and would have to remember to do
   * this every time. `.tabs-overflow` puts a fade on the right edge, and the
   * active tab is scrolled into view — which matters most on the rebuild
   * after a player picks a branch that was only half on screen when they
   * pressed it.
   */
  settleTabs() {
    for (const strip of this.host.querySelectorAll('.tabs')) {
      this.host.classList.toggle('tabs-overflow', strip.scrollWidth > strip.clientWidth + 1); // on the host: marked itself, the strip would never match its own rebuild
      const active = strip.querySelector('.tab.active');
      // `nearest`, so a tab already fully in view is left exactly where it is.
      // `auto` rather than smooth: this runs on every rebuild, and a strip
      // that eases itself sideways twice a second is a strip that never sits
      // still under the finger trying to press it.
      active?.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'auto' });
    }
  }

  panelFrame(panel) {
    const body = panel.render(this.state, this);
    return el(
      'div.panel',
      el(
        'div.panel-head',
        { dataset: { panel: panel.id } },
        el('span.panel-icon', emblem(panel.id === 'build' ? 'levels' : panel.id, 36)),
        el(
          'div.panel-names',
          el('div.panel-title', panel.title),
          panel.subtitle ? el('div.panel-sub', panel.subtitle(this.state)) : null
        ),
        el('button.panel-close', { type: 'button', onclick: () => this.close(), 'aria-label': 'Close' }, emblem('close', 22))
      ),
      body
    );
  }

  // ------------------------------------------------------------- chrome ---

  markDirty() {
    if (this.rafPending) return;
    this.rafPending = true;
    requestAnimationFrame(() => {
      this.rafPending = false; // first, because a rolling counter asks again from in there
      this.renderChrome();
    });
  }

  renderChrome() {
    const state = this.state;
    this._rolling = false;
    this.renderStrip(state);
    this.renderCrew(state);
    this.renderDirective(state);
    this.checkUnlocks(state);
    this.renderChangeLine(state);
    this.renderClock(state);
    if (this._rolling) this.markDirty();
    this.syncNav();
    if (this.activePanel) this.renderPanel();
  }

  // ---------------------------------------------------------- directive ---
  //
  // The standing order used to be a sentence that opened a panel. A panel is
  // not the action: the player still had to find the room in a catalogue of
  // twenty-nine, or the resident in a roster of four hundred. The order now
  // carries the action itself — one tap places the building, orders the
  // repair, crews the empty post — with two deliberate exceptions. An order
  // flagged `wait` means "do nothing today" and must not offer a button, or
  // the player learns that the bar always wants a tap. An order the silo
  // cannot pay for shows the shortfall instead, because a button that toasts
  // "not enough scrap" is a worse answer than the number.

  /**
   * The one thing worth doing next. Recomputed from state, so it stays true
   * whether the player follows it, ignores it, or comes back after a week.
   * The key is everything the card shows or does, the target included: an
   * order that moves on to the next room must not keep the last one's button.
   */
  renderDirective(state, d = lessonOrder(state) || orders.topDirective(state)) {
    this._directive = d || null;
    this.directive.hidden = !d;
    if (!d) {
      this._directiveKey = null;
      return;
    }
    const act = this.directiveAction(d);
    this.onAdvise?.(act?.roomId ?? null);
    const room = d.roomId ? state.silo.rooms[d.roomId] : null;
    const floor = room?.floor ?? act?.floor ?? d.floor ?? null;
    const urgent = d.weight >= 85;
    const key = JSON.stringify([{ ...d, weight: 0, baseWeight: 0 }, floor, act?.label, urgent]);
    if (this._directiveKey === key) return;
    const moved = this._directiveKey != null && this._directiveText !== d.text;
    this._directiveKey = key;
    this._directiveText = d.text;

    this.directiveText.textContent = shortOrder(d.text, floor);
    this.directiveWhy.textContent = d.why;
    this.directiveFloor.textContent = floor == null ? '' : `Level ${floor}`;
    // Not twice: an order called "Open level 4" is its own chip.
    this.directiveFloor.hidden = floor == null || new RegExp(`level ${floor}\\b`, 'i').test(this.directiveText.textContent);
    this.directive.classList.toggle('urgent', urgent);
    this.directive.classList.toggle('holding', !!d.wait);
    if (moved) this.expandDirective(false);

    // ---- opened: what it costs, and the way to the panel behind it --------
    clear(this.directiveMeta);
    // Beside the button when that is what spends it, in here when it is not.
    const price = d.cost ? describeCost(d.cost) : '';
    const spends = price && act && d.verb !== 'open';
    if (price && !spends) this.directiveMeta.append(chip(`Costs ${price}`));
    const panel = this.panels.get(d.panel);
    if (panel && !panel.locked?.(state)) {
      this.directiveMeta.append(button(`See ${panel.nav || panel.title}`, { class: 'sm', onclick: () => this.openDirective() }));
    }

    // ---- the action itself ------------------------------------------------
    clear(this.directiveAct);
    if (act) {
      this.directiveAct.append(el('button.act-btn', {
        type: 'button', 'aria-label': `${act.label}: ${d.text}${spends ? `, ${price}` : ''}`, onclick: () => act.run(),
      }, act.label));
      if (spends) this.directiveAct.append(el('span.act-cost', price.replace(/(\d) /g, '$1\u00a0')));
    } else if (d.blocked) {
      this.directiveAct.append(el('span.act-short', el('b', 'Short'), d.blocked));
    } else if (d.wait) {
      const { saving } = d;
      this.directiveAct.append(saving
        ? el('span.act-short.wait', el('b', saving.key), `${saving.have} of ${saving.need}`)
        : el('span.act-short.wait', 'No action'));
    }
  }

  /** Tap the text to read all of it. Tap again to fold it away. */
  expandDirective(open = !this.directive.classList.contains('expanded')) {
    this.directive.classList.toggle('expanded', open);
    this.directiveMain.setAttribute('aria-expanded', String(open));
    this.directiveMeta.hidden = !open || !this.directiveMeta.childNodes.length;
  }

  /** What each verb in sim/directives.js does when its button is pressed. */
  verbAction(v, d) {
    const run = {
      excavate: () => this.doExcavate(),
      restore: () => this.doRepair(v.roomId),
      repair: () => this.doRepair(v.roomId),
      upgrade: () => this.doUpgrade(v.roomId),
      refit: () => this.doRefit(v),
      demolish: () => this.doDemolish(v.roomId),
      call: () => this.doCall(),
      wake: () => openWakeSheet(this.store, v.floor),
      clear: () => emit('open-level', v.floor),
      shore: () => this.doShore(v.floor),
      assign: () => this.doAutoAssign(),
      research: () => this.doResearch(v.research ?? d.research),
      do: () => this.doOrder(d),
      open: () => this.openDirective(),
    }[v.verb];
    return run ? { label: v.label, floor: v.floor, roomId: v.roomId, run } : null;
  }

  /**
   * The order, as something that can be done. Null when there is nothing to
   * offer — which is a real answer for a hold, and the honest one for an
   * order the treasury cannot cover.
   */
  directiveAction(d) {
    if ((d.wait && !d.look) || d.blocked) return null;
    const v = orders.directiveVerb(this.state, d);
    if (v?.verb !== 'open' || !this.panels.get(d.panel)?.locked?.(this.state)) return v && this.verbAction(v, d);
    // The panel is shut. What opens it is the answer, so say that.
    const why = lockReason(this.state, d.panel);
    return why ? { label: 'Why?', run: () => toast(why, 'bad') } : null;
  }

  /** Tapping the bar itself: the panel that acts on the order, and the place. */
  openDirective() {
    const d = this._directive;
    const room = d?.roomId ? this.state.silo.rooms[d.roomId] : null;
    if (room) this.focusRoom(room);
    // An order about a floor rather than a room still names a place, and the
    // cross-section should go there — "Shore level 136" is a search task
    // otherwise, and the silo is a hundred and forty-four levels deep.
    else if (d?.floor) this.focusFloor(d.floor);
    if (d?.panel) this.open(d.panel, d);
  }

  /** An order with nothing left to choose: done on the spot, and said. */
  doOrder(d) {
    const actions = orders.carryOut(this.state, d);
    if (!actions.length) {
      toast('That cannot be done right now.', 'bad');
      return;
    }
    this.store.dispatchAll(actions);
    toast(d.said);
    this.renderPanel(true);
  }

  doRepair(roomId) {
    const state = this.state;
    const room = state.silo.rooms[roomId];
    if (room?.found) {
      const can = canRestore(state, roomId);
      if (!can.ok) {
        toast(can.reason, 'bad');
        return;
      }
      this.store.dispatchAll(restore(state, roomId));
      // It may have joined the one next door, and gone by that room's number.
      const now = state.silo.rooms[roomId];
      const name = getRoom(room.type)?.name;
      toast(!now || now.powered ? `The ${name} is lit.` : `The ${name} is ready. There is no power for it yet.`);
      this.focusRoom(room);
      return;
    }
    const check = canRepair(state, roomId);
    if (!check.ok) {
      toast(check.reason, 'bad');
      return;
    }
    this.store.dispatchAll(repair(state, roomId));
    const name = getRoom(room?.type)?.name || 'The room';
    toast(
      check.partial
        ? `${name}: patched as far as the stores allow.`
        : `${name} on level ${room.floor} repaired.`
    );
    if (room) this.focusRoom(room);
  }

  /**
   * Put a rank on a room from the standing order.
   *
   * Same shape as `doRepair` beside it, and for the same reason: the order bar
   * has to be able to *do* the thing it is asking for. An order that can only
   * open a panel is a reading exercise, which is most of what "it feels like a
   * sit and wait game" was about.
   */
  doUpgrade(roomId) {
    const state = this.state;
    const room = state.silo.rooms[roomId];
    const check = canUpgrade(state, roomId);
    if (!check.ok) {
      toast(check.reason, 'bad');
      return;
    }
    this.store.dispatchAll(upgrade(state, roomId));
    const name = getRoom(room?.type)?.name || 'The room';
    toast(`${name} on level ${room.floor} is going to rank ${room.level + 1}.`);
    if (room) this.focusRoom(room);
  }

  doCall() {
    const check = canCall(this.state);
    if (!check.ok) {
      toast(check.reason, 'bad');
      return;
    }
    this.store.dispatchAll(call(this.state));
    toast('The call is out. Expect somebody at the door tomorrow.');
    this.renderPanel(true);
  }

  doDemolish(roomId) {
    const room = this.state.silo.rooms[roomId];
    const check = canDemolish(this.state, roomId);
    if (!check.ok) {
      toast(check.reason, 'bad');
      return;
    }
    this.focusFloor(room.floor);
    confirmStrip(this.store, room, getRoom(room.type));
  }

  /** The sheet for that room or bay, with the kind the order is about picked out. */
  doRefit({ roomId, floor, slot, room }) {
    if (floor) this.focusFloor(floor);
    openRefit(this.store, roomId != null ? { roomId } : { floor, slot }, this, null, room);
  }

  doAutoAssign() {
    const actions = assignAll(this.state);
    const people = new Set(actions.map((a) => a.citizenId)).size;
    if (!people) {
      toast('Nobody is spare. Every working resident already has a post.', 'bad');
      return;
    }
    this.store.dispatchAll(actions);
    toast(`${people} resident${people === 1 ? '' : 's'} posted.`);
  }

  doShore(n) {
    const check = canShore(this.state, n);
    if (!check.ok) {
      toast(check.reason, 'bad');
      return;
    }
    this.store.dispatchAll(shoreFloor(this.state, n));
    toast(`Level ${n} shored. The supports are new.`);
    this.focusFloor(n);
  }

  /**
   * Start the project the order named.
   *
   * "Research Rack Density" used to fall through to the generic panel button
   * and open the Research screen, which is not the same thing: the order names
   * a node and the tap put the player in front of forty-eight of them. Playing
   * a session on a phone and doing exactly what the standing order said,
   * every time, finished 120 days with 78 people and no research at all — the
   * order came back seven times and was never once carried out.
   *
   * test/obedient.mjs had been obeying it by starting the named node directly
   * for as long as the order has existed, so the suite was proving the advice
   * followable in a way the game did not offer. Now they agree.
   *
   * On refusal it opens the panel anyway rather than only complaining, because
   * the reason is usually something the player can act on there — artifacts
   * short, a prerequisite unfinished — and the screen that says which is the
   * one it was going to open before.
   */
  doResearch(id) {
    const check = canStartResearch(this.state, id);
    if (!check.ok) {
      toast(check.reason, 'bad');
      this.openDirective();
      return;
    }
    this.store.dispatchAll([
      { type: 'RESEARCH_SET_ACTIVE', active: { id, progress: 0, cycles: 0 } },
    ]);
    toast(`${getResearch(id)?.name || 'The project'} is on the bench.`);
  }

  doExcavate() {
    const check = canExcavate(this.state);
    if (!check.ok) {
      toast(check.reason, 'bad');
      return;
    }
    const floor = check.floor;
    this.store.dispatchAll(startExcavation(this.state));
    toast(`The crew is opening level ${floor}.`);
    if (floor) this.focusFloor(floor);
  }

  // -------------------------------------------------------------- strip ---

  /** How many grown people are inside, and how many of them have work. */
  renderCrew(state) {
    if (!this.crewReadout) return;
    // Counted as the People page counts: whoever could take a post and has none.
    let idle = 0;
    let atPosts = 0;
    let outside = 0;
    let children = 0;
    for (const id of state.citizenIds) {
      const c = state.citizens[id];
      if (!c || c.status === 'dead') continue;
      if (c.status === 'expedition') outside++;
      else if (c.status === 'working' || c.status === 'training') atPosts++;
      else if (c.status === 'idle' && canPost(c).ok) idle++;
      else if (c.age < BAL.citizens.workingAgeMin || c.status === 'school') children++;
    }
    const grown = atPosts + idle;
    this.crewReadout.hidden = !grown;
    if (!this._crewNodes) {
      const n = el('span.crew-n.mono');
      const label = el('span.crew-label');
      clear(this.crewReadout);
      this.crewReadout.append(el('span.crew-face', emblem('people', 34)));
      this.crewReadout.append(el('span.crew-text', n, label));
      this._crewNodes = { n, label };
    }
    const { n, label } = this._crewNodes;
    setText(n, `${atPosts}/${grown}`);
    n.classList.toggle('long', grown > 99);
    setText(label, idle ? `${idle} idle` : 'at work');
    this.crewReadout.setAttribute('aria-label',
      `${atPosts} of ${grown} adults at work, ${idle} idle, ${children} children` +
      (outside ? `, ${outside} outside` : '') + '. Opens the people list');
  }

  /** The day, the shift, and a line for how much of the day is gone. */
  renderClock(state) {
    const { clock } = state;
    const perDay = BAL.time.CYCLES_PER_DAY;
    const paused = (state.settings.speed ?? 1) === 0;
    setText(this.clockDate, `Day ${clock.day}`);
    setText(this.clockShift, paused ? 'Paused' : `Shift ${clock.shift + 1}/${perDay}`);
    this.clockDate.parentElement.classList.toggle('paused', paused);
    this.clockBar ??= document.getElementById('clock-bar');
    if (this.clockBar) this.clockBar.style.width = `${Math.round(((clock.shift + shiftFraction(state)) / perDay) * 100)}%`;
  }

  /**
   * Roll a counter toward its true value instead of snapping to it.
   *
   * The silo is a machine that is always running, and the top strip was the
   * one place that said so and didn't: every number cut straight to its new
   * value, so a shift's worth of production read as a jump cut. Easing the
   * displayed figure makes the bar feel driven by something rather than
   * repainted.
   *
   * Eased toward the target rather than animated over a fixed duration,
   * because the target moves while the animation is running — a store both
   * fills and drains every cycle — and a fixed-duration tween restarts on
   * every change and never arrives. This always converges, and `snapAt` stops
   * it crawling the last fraction forever.
   *
   * A big jump is not eased at all. Loading a save, finishing catch-up, or
   * taking a silo moves stores by thousands, and rolling a counter from 300 to
   * 4,000 is a slot machine rather than a readout.
   */
  tickToward(key, target) {
    const M = BAL.legibility;
    if (document.body.classList.contains('reduced-motion')) return target;
    const shown = this._shownRes.get(key);
    if (shown == null || Math.abs(target - shown) > Math.max(M.counterSnapAbove, Math.abs(target) * 0.5)) {
      this._shownRes.set(key, target);
      return target;
    }
    // Time-boxed, and it has to be.
    //
    // The first version eased toward the target and re-armed a frame whenever
    // anything was still moving. That never terminates: the stores change
    // every tick, so a counter is essentially always chasing, `_rolling`
    // stayed true for ever, and the shell went from repainting on state change
    // to repainting at 60fps for the life of the session. It cost battery, and
    // it broke the browser suite in a way that took a while to read — Playwright
    // waits for an element to stop animating before clicking it, and a modal
    // inside a chrome that never stops repainting is never stable, so a click
    // on a citizen card's close button timed out after thirty seconds.
    //
    // Each counter now gets a deadline. Rolling is bounded whatever the target
    // does, and when the last one expires the shell goes back to being
    // event-driven.
    const now = performance.now();
    let until = this._rollUntil.get(key);
    if (until == null || Math.abs(target - shown) >= M.counterSnapAt) {
      if (until == null || now > until) { until = now + M.counterRollMs; this._rollUntil.set(key, until); }
    }
    if (now > until) {
      this._shownRes.set(key, target);
      this._rollUntil.delete(key);
      return target;
    }
    const next = shown + (target - shown) * M.counterEase;
    const done = Math.abs(target - next) < M.counterSnapAt;
    this._shownRes.set(key, done ? target : next);
    if (done) this._rollUntil.delete(key);
    // A rolling counter has to ask for the next frame itself.
    //
    // `renderChrome` runs off `markDirty`, which fires when the *state*
    // changes — about once a second. Left to that cadence a roll would advance
    // one step a second and take twenty seconds to arrive, which is not an
    // animation, it is a number that lies for twenty seconds. While anything
    // is still moving this keeps its own rAF alive; when everything has
    // converged it stops asking and the shell goes back to being event-driven.
    if (!done) this._rolling = true;
    return done ? target : next;
  }

  renderStrip(state) {
    // Rebuilt in place: each tile keeps its node so the strip doesn't
    // re-layout (and lose scroll position) every cycle.
    if (!this._stripNodes) {
      this._stripNodes = new Map();
      clear(this.strip);
      for (const def of STRIP) {
        const val = el('span.res-val.mono', '0');
        const delta = el('span.res-delta.mono', '');
        const bar = el('i');
        const node = el(
          'button.res',
          {
            type: 'button',
            role: 'listitem',
            // Not "open the ledger" any more: open *this* resource, with what
            // makes it, what spends it and the net written out. A number you
            // cannot interrogate is a number you learn to ignore.
            onclick: () => this.openResource(def.key),
            dataset: { res: def.key },
          },
          emblem(def.key, 24),
          el('span.res-head', el('span.res-label', def.label), delta),
          val,
          el('span.res-bar', bar)
        );
        this.strip.appendChild(node);
        this._stripNodes.set(def.key, { node, val, delta, bar, flash: '' });
      }
    }

    const live = liveResourceKeys(state);
    // The ledger is empty until the first shift has run, so work it out until then.
    const power = powerLedger(state);
    for (const def of STRIP) {
      const ref = this._stripNodes.get(def.key);
      const amount = state.resources[def.key] || 0;
      const cap = state.caps?.[def.key] ?? Infinity;
      const flow = state.flows?.[def.key];
      const net = flow ? flow.in - flow.out : 0;

      const isPower = def.key === 'power';
      const made = Math.floor(power.generation || 0);
      const wanted = Math.ceil(power.demand || 0);
      // Power is a rate, not a pile: what is left over, or how far short it is.
      setText(ref.val, isPower ? fmtDelta(made - wanted, 0) : fmt(this.tickToward(def.key, amount)));
      const full = Number.isFinite(cap) && cap > 0 && amount >= cap - 0.5;
      // Rounded to nothing is nothing: no "±0" on a store that is holding still.
      const deltaText = isPower ? '' : full && net >= 0 ? 'full' : Math.abs(net) < 0.05 ? '' : fmtDelta(net, Math.abs(net) < 9.95 ? 1 : 0);
      setText(ref.delta, deltaText);
      ref.bar.style.width = `${Number.isFinite(cap) && cap > 0 ? Math.round(Math.min(1, amount / cap) * 100) : 0}%`;

      // Colour only when something is wrong: out, or a day from it, is red;
      // inside three days is amber. Nothing is wrong before a shift has run.
      const daysLeft = net < 0 ? amount / (-net * BAL.time.CYCLES_PER_DAY) : Infinity;
      const critical = !!flow && (isPower ? wanted > made : amount <= 0 || daysLeft < 1);
      const low = !!flow && !critical && (isPower ? wanted > made * 0.9 : daysLeft < BAL.legibility.lowStockDays);
      ref.node.classList.toggle('critical', critical);
      ref.node.classList.toggle('low', low);
      ref.node.setAttribute('aria-label', isPower
        ? `Power: ${Math.abs(made - wanted)} ${made < wanted ? 'short' : 'spare'}, ${made} made and ${wanted} wanted`
        : `${def.name}: ${Math.round(amount)}${Number.isFinite(cap) ? ` of ${Math.round(cap)}` : ''}, ${fmtDelta(net)} a shift`);

      // The counter that moved wears the mark, so "a number dropped" has an
      // answer without reading anything. Toggled only on change: re-adding
      // the class every paint would restart the fade sixty times a second.
      const flash = this._flash.get(def.key)?.dir || '';
      if (ref.flash !== flash) {
        ref.node.classList.remove('moved', 'up', 'down', 'new');
        if (flash) {
          ref.node.style.animationDuration = `${BAL.legibility.counterFlashMs}ms`;
          ref.node.classList.add('moved', flash);
        }
        ref.flash = flash;
      }

      ref.node.hidden = !live.has(def.key);
    }
    this.markStripEdges();
  }

  /**
   * Which end of the strip has more counters past it.
   *
   * The classes drive a mask, so this is only ever telling CSS what is true —
   * but it has to be told on two occasions and it is easy to wire only one:
   * every strip render, because a silo that unlocks Alloy has one more counter
   * than it did, and on scroll, because the fade has to move to the other end
   * once the player has swiped. The listener is attached once, lazily, since
   * `renderStrip` runs every frame and `addEventListener` does not de-dupe
   * closures.
   */
  markStripEdges() {
    if (!this.strip) return;
    if (!this._stripEdgeBound) {
      this._stripEdgeBound = true;
      this.strip.addEventListener('scroll', () => this.markStripEdges(), { passive: true });
    }
    const max = this.strip.scrollWidth - this.strip.clientWidth;
    const x = this.strip.scrollLeft;
    this.strip.classList.toggle('overflowing', max > 1);
    this.strip.classList.toggle('scrolled', x > 1);
    this.strip.classList.toggle('at-end', max > 1 && x >= max - 1);
  }

  /** Open the ledger with one resource already opened onto its own causes. */
  openResource(key) {
    this.panels.get('resources')?.focusResource?.(key);
    this.open('resources');
  }

  setSpeed(mult) {
    this.game.setSpeed(mult);
    for (const b of this.speedBtn.querySelectorAll('[data-speed]')) {
      const on = Number(b.dataset.speed) === mult;
      b.classList.toggle('active', on);
      b.setAttribute('aria-pressed', String(on));
    }
    this.speedBtn.classList.toggle('paused', mult === 0);
    this.markDirty();
  }

  /** Something needs reading: never faster than 1x while it lands. */
  slowDown() {
    if ((this.state.settings.speed ?? 1) > 1) this.setSpeed(1);
  }

  /** Is a panel or a full screen over the silo? Nothing is drawn under one. */
  stageCovered() {
    return !!this.activePanel || !!this.game.battling;
  }

  /**
   * Transient banner in the top-right of the stage.
   *
   * An alert is three things at once and used to be one: the fact, the cause,
   * and the place. The card carries all three now — the headline stays short
   * enough to read at a glance, the cause is one sentence behind a tap, and
   * the floor is a chip that takes the cross-section there. Alerts raised by
   * reducers cannot carry prose (they are dispatched from state mutation, not
   * from anything that knows how to write), so `explainAlert` derives the
   * missing sentence from live state instead.
   */
  pushAlert({ kind = 'alert', text, why, floor, roomId, resource, panel }) {
    const L = BAL.legibility;
    if (kind === 'bad' || /^(Raiders|Brownout)/.test(text)) this.slowDown();
    const detail = { kind, text, floor, roomId, resource, panel };
    detail.why = why || this.explainAlert(detail, this.state);

    // One rail entry per distinct message. A condition that flickers — the
    // brownout does, as generation crosses demand and crosses back — fires on
    // every transition, and each one used to stack another identical card
    // until four copies of "Brownout — check power priority" covered the top
    // floor of the silo. Repeating a warning does not make it more true; it
    // just hides the thing the player is being warned about. A repeat restarts
    // the timer instead, so it stays up while the condition lasts and leaves
    // when it stops.
    const existing = this._alertNodes?.get(text);
    if (existing) {
      clearTimeout(existing.timer);
      existing.timer = setTimeout(() => this.dropAlert(text), L.alertDwellMs);
      // Move it back to the bottom so the newest thing is where the eye is.
      this.alertRail.appendChild(existing.node);
      this.layoutAlerts();
      if (floor != null) this.onAlertFloor?.(floor, kind);
      return;
    }

    const node = this.alertCard(detail);
    this.alertRail.appendChild(node);
    this._alertNodes ??= new Map();
    this._alertNodes.set(text, {
      node,
      timer: setTimeout(() => this.dropAlert(text), L.alertDwellMs),
    });

    // Let go of the oldest only once the stack itself is full. Everything
    // between alertMaxCards and alertStackMax is still here, just folded.
    while (this._alertNodes.size > L.alertStackMax) {
      const oldest = this.alertRail.querySelector('.alert');
      const key = [...this._alertNodes].find(([, v]) => v.node === oldest)?.[0];
      if (key) this.dropAlert(key);
      else if (oldest) oldest.remove();
      else break;
    }
    this.layoutAlerts();
    if (floor != null) this.onAlertFloor?.(floor, kind);
  }

  /**
   * One small chip in the top corner, newest first, with a count for the rest.
   * Tapping it opens the list with the reasons; tapping one there goes to it.
   */
  layoutAlerts() {
    const L = BAL.legibility;
    const cards = [...this.alertRail.querySelectorAll('.alert')];
    this._alertStackNode?.remove();
    this._alertStackNode = null;
    if (!cards.length) this._alertsOpen = false;
    const open = !!this._alertsOpen;
    this.alertRail.classList.toggle('open', open);
    // Newest last, so the visible ones are the tail.
    const show = open ? cards.length : Math.min(L.alertMaxCards, cards.length);
    cards.forEach((c, i) => {
      c.hidden = i < cards.length - show;
      const last = i === cards.length - 1;
      const n = last && !open ? cards.length : 0;
      c.querySelector('.alert-count').textContent = n > 1 ? String(n) : '';
      const why = c.querySelector('.alert-why');
      if (why) why.hidden = !open;
    });
    if (!open) return;
    this._alertStackNode = el('button.alert-stack', {
      type: 'button',
      onclick: () => this.openAlerts(false),
    }, 'Close');
    this.alertRail.prepend(this._alertStackNode);
  }

  openAlerts(open) {
    this._alertsOpen = open;
    this.layoutAlerts();
    // Reading takes longer than glancing, so an opened list stands longer.
    const L = BAL.legibility;
    for (const [text, entry] of this._alertNodes || []) {
      clearTimeout(entry.timer);
      entry.timer = setTimeout(() => this.dropAlert(text), open ? L.alertOpenedDwellMs : L.alertDwellMs);
    }
  }

  alertCard(a) {
    const goes = !!(a.roomId || a.floor != null || a.resource || a.panel);
    const card = el(
      'button.alert' + (a.kind ? '.' + a.kind : ''),
      { type: 'button', 'aria-label': a.text },
      el('span.glyph', { 'aria-hidden': 'true' }, emblem(ALERT_ICON[a.kind] || 'warning', 24)),
      el(
        'span.alert-body',
        el('span.alert-text', a.text),
        a.why ? el('span.alert-why', a.why) : null
      ),
      goes ? el('span.alert-go', { 'aria-hidden': 'true' }, emblem('chevron', 16)) : null,
      el('span.alert-count')
    );
    card.addEventListener('click', () => {
      if (!this._alertsOpen && (a.why || this._alertNodes?.size > 1)) {
        this.openAlerts(true);
        return;
      }
      if (!goes) return;
      this.openAlerts(false);
      if (a.roomId && this.state.silo.rooms[a.roomId]) this.onOpenRoom?.(a.roomId);
      else if (a.floor != null) this.focusFloor(a.floor);
      else if (a.resource) this.openResource(a.resource);
      else if (a.panel) this.open(a.panel);
    });
    return card;
  }

  /**
   * The sentence an alert did not come with.
   *
   * Every alert raised inside a reducer arrives as a headline and nothing
   * else — `emit` is called from the middle of a state mutation, which is the
   * wrong place to be composing prose and has no business knowing what the
   * player can see. Rather than push explanations back into the reducers,
   * they are derived here from the state at the moment the alert lands, which
   * also makes them specific: "demand 84 against 71 generated" rather than a
   * canned line about brownouts.
   */
  explainAlert(a, state) {
    if (/^Brownout/i.test(a.text)) {
      const gen = Math.round(state.power?.generation || 0);
      const demand = Math.round(state.power?.demand || 0);
      const dark = runningRooms(state).filter((r) => !r.powered).length;
      return (
        `Demand is ${demand} against ${gen} generated, so ${dark || 'some'} room` +
        `${dark === 1 ? '' : 's'} at the bottom of the power priority are dark. ` +
        'Fix it with another Generator Hall, or by reordering the list.'
      );
    }
    if (/^Level \d+ is open$/i.test(a.text)) {
      return 'Every room on it is dark. Restore the ones you can crew.';
    }
    if (/^Investigation/i.test(a.text)) {
      const inv = (state.order.investigations || [])[0];
      return inv
        ? `A crime was committed and the sheriff has suspects. The verdict is yours, and a wrong one costs order.`
        : 'The sheriff has opened a case. The verdict is yours.';
    }
    if (/raider/i.test(a.text)) {
      return 'Somebody is at the door. Squads defend the silo; without one, the raid takes what it wants.';
    }
    if (a.resource) {
      const flow = state.flows?.[a.resource];
      return flow
        ? `${flow.in.toFixed(1)} in against ${flow.out.toFixed(1)} out per shift.`
        : null;
    }
    return null;
  }

  dropAlert(text) {
    const entry = this._alertNodes?.get(text);
    if (!entry) return;
    clearTimeout(entry.timer);
    entry.node.remove();
    this._alertNodes.delete(text);
    // The fold count is now wrong, and the card that was hiding behind it may
    // be the one that should now be on screen.
    this.layoutAlerts();
  }

  // ------------------------------------------------------------- places ---

  /**
   * Take the cross-section to a floor and mark it on the gauge, so a jump
   * made from a line of text can be followed by eye. Both hooks are wired in
   * main.js; neither is required for the shell to work.
   */
  focusRoom(room) {
    this.onFocusRoom?.(room);
    this.onAlertFloor?.(room.floor, 'focus');
  }

  focusFloor(floor) {
    if (floor == null) return;
    this.onFocusFloor?.(floor);
    this.onAlertFloor?.(floor, 'focus');
  }

  // ------------------------------------------------------ what changed ---
  //
  // A silo run at 1× resolves a shift every ninety seconds, and most of what
  // it does it does quietly: a number moves, a bay goes dark, a line crosses
  // zero with the tank still full. The log records all of it and is therefore
  // no use for this — reading a hundred entries to find the one that explains
  // the figure you just noticed is not reading, it is searching.
  //
  // So the shell keeps its own account, one shift at a time: it snapshots the
  // handful of things a player would notice, diffs them on the next shift
  // boundary, and writes the difference as a sentence. The bar under the
  // standing order shows the loudest one; the Log panel's Changes tab has the
  // rest. Nothing here is persisted — this is what happened while you were
  // watching, and `returnReport.js` is what happened while you were not.

  buildChangeLine() {
    this._flipAt = new Map();
    this.changeText = el('span.changeline-text');
    this.changeMore = el('span.changeline-more');
    this.changeLine = el(
      'button.changeline',
      { type: 'button', id: 'change-line', hidden: true, onclick: () => this.openChanges() },
      this.changeText,
      this.changeMore
    );
    document.getElementById('stage').append(this.changeLine);
  }

  /** The shift boundary: diff, then repaint. */
  onCycle() {
    this.collectChanges(this.state);
    this.markDirty();
  }

  /** Everything the account watches, as of now. */
  snapshot(state) {
    const rooms = {};
    for (const [id, r] of Object.entries(state.silo.rooms)) {
      rooms[id] = {
        type: r.type,
        floor: r.floor,
        width: r.width,
        building: r.buildingUntilCycle > 0,
        found: !!r.found,
      };
    }
    const dir = {};
    const res = {};
    for (const def of STRIP) {
      res[def.key] = state.resources[def.key] || 0;
      dir[def.key] = flowDirection(state, def.key);
    }
    return {
      cycle: state.clock.cycle,
      res,
      dir,
      live: liveResourceKeys(state),
      rooms,
      logSeq: state.stats.logSeq || 0,
      // The brownout flag lives on flags, not on power — `state.power` is
      // rewritten wholesale every cycle with only generation and demand on it.
      brownout: !!state.flags.brownout,
    };
  }

  collectChanges(state) {
    const prev = this._snap;
    const now = this.snapshot(state);
    this._snap = now;
    // No baseline on the first shift after boot, deliberately: the difference
    // between "before you opened the tab" and "now" is the return report's
    // job, and it does it better.
    if (!prev) return;

    const L = BAL.legibility;

    // ---- supply lines, and the counters that carry them -------------------
    for (const def of STRIP) {
      const key = def.key;
      if (!now.live.has(key)) continue;
      const flow = state.flows?.[key] || { in: 0, out: 0 };

      if (!prev.live.has(key)) {
        // A counter that appears out of nowhere is its own small mystery.
        this.flashCounter(key, 'new');
        this.recordChange({
          kind: 'counter',
          res: key,
          text:
            `The silo has started ${flow.in > 0 ? 'making' : 'using'} ${def.name.toLowerCase()}. ` +
            'Slide the stores at the top of the screen to find it.',
        });
        continue;
      }

      const quiet = this._flipAt.get(key);
      const canSpeak = quiet == null || now.cycle - quiet >= L.changeQuietCycles;
      if (now.dir[key] !== prev.dir[key] && canSpeak) {
        if (now.dir[key] === 'down') {
          this._flipAt.set(key, now.cycle);
          this.flashCounter(key, 'down');
          this.recordChange({
            kind: 'turned_down',
            res: key,
            text:
              `${def.name} is going down: ${flow.in.toFixed(1)} in against ` +
              `${flow.out.toFixed(1)} out a shift.${runwayClause(state, key)}`,
          });
          continue;
        }
        if (now.dir[key] === 'up' && prev.dir[key] === 'down') {
          this._flipAt.set(key, now.cycle);
          this.flashCounter(key, 'up');
          this.recordChange({
            kind: 'turned_up',
            res: key,
            text:
              `${def.name} is going up again: ${flow.in.toFixed(1)} in against ` +
              `${flow.out.toFixed(1)} out a shift.`,
          });
          continue;
        }
      }

      // Anything that moved by a real amount in one shift gets marked, even
      // when nothing is wrong with it: paying 220 scrap for a Laboratory is
      // the commonest reason a number drops, and it should be visible that
      // *that* is the number that moved.
      if (this._flash.has(key)) continue;
      const moved = Math.abs(now.res[key] - prev.res[key]);
      const cap = state.caps?.[key];
      const bar = Math.max(L.stockMoveMin, Number.isFinite(cap) ? cap * L.stockMoveFraction : 0);
      if (moved >= bar) this.flashCounter(key, now.res[key] > prev.res[key] ? 'up' : 'down');
    }

    // ---- the building itself ----------------------------------------------
    for (const [id, r] of Object.entries(now.rooms)) {
      const before = prev.rooms[id];
      const name = getRoom(r.type)?.name || r.type;
      if (r.found) continue; // still dark: nothing was started and nothing came on
      if (before?.found) {
        this.recordChange({
          kind: 'online',
          floor: r.floor,
          roomId: id,
          text: `${name} on level ${r.floor} is lit and running again.`,
        });
      } else if (!before) {
        this.recordChange({
          kind: 'started',
          floor: r.floor,
          roomId: id,
          text: `${name} started on level ${r.floor}.`,
        });
      } else if (before.building && !r.building) {
        this.recordChange({
          kind: 'online',
          floor: r.floor,
          roomId: id,
          text: `${name} on level ${r.floor} is finished and online.`,
        });
      } else if (r.width > before.width) {
        this.recordChange({
          kind: 'online',
          floor: r.floor,
          roomId: id,
          text: `${name} on level ${r.floor} is ${r.width} bays wide now.`,
        });
      }
    }
    for (const [id, r] of Object.entries(prev.rooms)) {
      if (now.rooms[id]) continue;
      const name = getRoom(r.type)?.name || r.type;
      this.recordChange({
        kind: 'lost',
        floor: r.floor,
        text: `${name} on level ${r.floor} is gone.`,
      });
    }

    // ---- power ------------------------------------------------------------
    if (now.brownout !== prev.brownout) {
      this.recordChange(
        now.brownout
          ? {
              kind: 'brownout',
              panel: 'resources',
              text:
                `Brownout: demand ${Math.round(state.power?.demand || 0)} against ` +
                `${Math.round(state.power?.generation || 0)} generated. Rooms are shutting down ` +
                'from the bottom of the power priority.',
            }
          : { kind: 'plain', panel: 'resources', text: 'Generation is covering demand again.' }
      );
    }

    // ---- people -----------------------------------------------------------
    // Read off the log rather than off the headcount: the log entries were
    // written with a name and a cause on them, and a name is the difference
    // between "population fell by one" and knowing what happened.
    const fresh = state.log.filter((e) => (e.seq || 0) > prev.logSeq);
    const deaths = fresh.filter((e) => e.kind === 'death');
    if (deaths.length === 1) {
      this.recordChange({ kind: 'death', text: deaths[0].text, floor: floorOfEntry(deaths[0]) });
    } else if (deaths.length > 1) {
      this.recordChange({
        kind: 'death',
        text: `${deaths.length} deaths this shift. ${deaths[0].text}`,
      });
    }
    const births = fresh.filter((e) => e.kind === 'birth');
    if (births.length === 1) this.recordChange({ kind: 'birth', text: births[0].text });
    else if (births.length > 1) {
      this.recordChange({ kind: 'birth', text: `${births.length} children born this shift.` });
    }
  }

  recordChange(c) {
    const state = this.state;
    this.changes.push({ ...c, day: state.clock.day, cycle: state.clock.cycle });
    if (this.changes.length > BAL.legibility.changeLogMax) {
      this.changes.splice(0, this.changes.length - BAL.legibility.changeLogMax);
    }
    this.unreadChanges++;
  }

  flashCounter(key, dir) {
    this._flash.set(key, { dir, until: performance.now() + BAL.legibility.counterFlashMs });
    if (!this._flashTimer) {
      this._flashTimer = setTimeout(() => this.sweepFlashes(), BAL.legibility.counterFlashMs + 20);
    }
  }

  sweepFlashes() {
    this._flashTimer = null;
    const now = performance.now();
    let soonest = 0;
    for (const [key, f] of [...this._flash]) {
      if (f.until <= now) this._flash.delete(key);
      else soonest = Math.max(soonest, f.until - now);
    }
    if (soonest) this._flashTimer = setTimeout(() => this.sweepFlashes(), soonest + 20);
    this.markDirty();
  }

  /**
   * The loudest thing the last shift did, over the dock for a few seconds.
   * It never sits there: the Log keeps the list, and the silo is what the
   * player is looking at.
   */
  renderChangeLine() {
    const L = BAL.legibility;
    const now = performance.now();
    const fresh = this.changes.filter((c) => !c.shown && !SAID_ALREADY.has(c.kind) && c.res !== 'power');
    if (fresh.length && !this.activePanel) {
      const line = fresh.reduce((best, c) => (weightOfChange(c) >= weightOfChange(best) ? c : best));
      for (const c of fresh) c.shown = true;
      this._lineUntil = now + L.changeShowMs;
      setText(this.changeText, line.text);
      setText(this.changeMore, fresh.length > 1 ? `+${fresh.length - 1}` : '');
      const tone = toneOfChange(line);
      this.changeLine.className = 'changeline' + (tone ? ' ' + tone : '');
      clearTimeout(this._lineTimer);
      this._lineTimer = setTimeout(() => this.markDirty(), L.changeShowMs + 30);
    }
    // A guide that is pointing at the line keeps it there until it is done.
    const pointed = !!document.querySelector('#tutorial-root > *');
    this.changeLine.hidden = !this._lineUntil || (now > this._lineUntil && !(pointed && !this.changeLine.hidden));
  }

  /** Read the account. Opens the Log panel on the Changes tab. */
  openChanges() {
    this.unreadChanges = 0;
    this.panels.get('log')?.focusTab?.('changes');
    this.open('log');
    this.markDirty();
  }

  // ----------------------------------------------------------- unlocks ---

  /**
   * Say it once, out loud, when a system arrives.
   *
   * A panel that appears in the bar silently is indistinguishable from one
   * that was always there and never noticed — and the whole unlock spine
   * exists to make the game arrive in readable pieces, which only works if
   * each piece announces itself. The baseline is a list of ids rather than a
   * state: reducers write in place, so a held state reference is this frame's
   * state and would report that nothing has ever changed. Null until the
   * first paint, so a save opened on a Thursday announces nothing.
   */
  checkUnlocks(state) {
    const ids = unlockedIds(state);
    const prev = this._unlockIds;
    this._unlockIds = ids;
    if (prev == null || prev.join() === ids.join()) return;

    for (const u of newlyUnlocked(prev, state)) {
      if (this._announced.has(u.id)) continue;
      this._announced.add(u.id);
      this._freshPanels.add(u.panel);
      // A toast rather than a card on the alert rail, for one reason: the rail
      // is inside the stage and an open panel covers it, and an unlock lands
      // most often while the player is in the panel that caused it. The toast
      // sits directly above the bar it is talking about, and the button it
      // names keeps its mark until the panel has been opened once.
      // `announce` carries the unlock's own `opened` sentence, where it has
      // one — the part that says what is *inside* the panel. It goes on both
      // the toast and the logged line on purpose: the toast is the moment,
      // and the log is where a player who was away reads it, since the return
      // report shows unlocks under "Finished while you were out" and "World
      // is open" alone tells them nothing.
      toast(announce(u), 'good');
      this.recordChange({ kind: 'unlock', panel: u.panel, text: announce(u, 'at the bottom') });
    }
  }

  onKey(e) {
    if (e.target.matches('input, textarea, select')) return;
    if (e.key === 'Escape') {
      // Innermost thing first. This used to close the panel and leave any
      // open dialog stranded on top of it, so a citizen card or a crew
      // assignment could not be dismissed from the keyboard at all — and the
      // thing that did close was the one behind it.
      if (closeTopModal()) {
        e.preventDefault();
        return;
      }
      if (this.activePanel) {
        e.preventDefault();
        this.close();
      }
      return;
    }
    if (e.key === ' ') {
      e.preventDefault();
      this.setSpeed(this.state.settings.speed === 0 ? 1 : 0);
      return;
    }
    // Number keys jump to panels in nav order.
    const n = Number(e.key);
    if (n >= 1 && n <= 9) {
      const ids = [...this.panels.values()].filter((p) => !p.hidden).map((p) => p.id);
      if (ids[n - 1]) {
        e.preventDefault();
        this.toggle(ids[n - 1]);
      }
    }
  }
}

/** Write text only when it changed, so a repaint is not a mutation. */
function setText(node, text) {
  if (node.textContent !== text) node.textContent = text;
}

/** The floor is on its own chip, so the title does not say it twice. */
function shortOrder(text, floor) {
  return floor == null ? text : text.replace(new RegExp(` on level ${floor}\\b`, 'i'), '');
}

/** up / down / flat, with a deadband so rounding noise is not a direction. */
function flowDirection(state, key) {
  const flow = state.flows?.[key];
  const net = flow ? flow.in - flow.out : 0;
  const dead = BAL.legibility.flowFlipDeadband;
  return net > dead ? 'up' : net < -dead ? 'down' : 'flat';
}

/** " The store is gone in 6 days at that rate." — or nothing, if it is not. */
function runwayClause(state, key) {
  const flow = state.flows?.[key];
  const net = flow ? flow.in - flow.out : 0;
  if (net >= 0) return '';
  const days = (state.resources[key] ?? 0) / (-net * BAL.time.CYCLES_PER_DAY);
  if (!Number.isFinite(days) || days > 60) return '';
  const whole = Math.max(0, Math.floor(days));
  return whole === 0
    ? ' The store is gone within the day at that rate.'
    : ` The store is gone in about ${whole} day${whole === 1 ? '' : 's'} at that rate.`;
}

function weightOfChange(c) {
  return CHANGE_WEIGHT[c.kind] ?? CHANGE_WEIGHT.plain;
}

function toneOfChange(c) {
  if (['death', 'lost', 'turned_down', 'brownout'].includes(c.kind)) return 'bad';
  if (['turned_up', 'online', 'unlock', 'birth'].includes(c.kind)) return 'good';
  return '';
}

/** Where a log entry happened: what it was written with, or what it says. */
export function floorOfEntry(entry) {
  if (entry?.data?.floor != null) return entry.data.floor;
  const m = /\b(?:level|floor) (\d{1,3})\b/i.exec(entry?.text || '');
  return m ? Number(m[1]) : null;
}

export default Shell;
