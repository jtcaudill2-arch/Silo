/**
 * unlocks.js — the order the silo hands its systems over in.
 *
 * Nine panels and eleven resource counters on the first morning is the game
 * telling a new mayor that all of it is their problem simultaneously, which
 * is the same as telling them nothing. Most of the gating already existed —
 * what it did not have was one place that said in what order and on what
 * evidence, so five `locked()` functions drifted into five different files
 * and answered to five different ideas of when a system is ready. A gate you
 * cannot read in one sitting is a gate nobody can keep honest.
 *
 * This is that place. One ordered list: what arrives, what earns it, and the
 * sentence the silo says while it is still shut. The panels ask this module
 * now; they no longer decide.
 *
 * ---------------------------------------------------------------------------
 * THE ONE RULE: A GATE MAY NOT CLOSE.
 *
 * Every `earnedBy` below reads only state that never travels backwards — a
 * room that is standing, a research node that is finished, a counter that only
 * counts up. That is what makes a panel that has arrived stay arrived, and it
 * is enforced rather than asserted: `test/unlocks.mjs` drives the silo through
 * eight hundred days of a campaign that goes badly and fails if any gate ever
 * reads true and then false.
 *
 * It is enforced because it was broken. `policy` used to read
 * `order.value < 45` — and order is pulled toward
 * `order.driftToward`, 50, at a quarter of the gap a day. The gate sat *below*
 * the attractor, so every silo that crossed it was hauled back over the line
 * within two or three days and the Order panel vanished again:
 *
 *     order 41.0  unlocked=true
 *     day 1: 43.7 unlocked=true
 *     day 2: 45.7 unlocked=FALSE     <- the panel is gone, and stays gone
 *
 * Through the shell that is worse than it looks: the nav button disappears
 * while the panel is open, and `shell.js` only ever announces an unlock once,
 * so a later dip returns the panel with no announcement at all. A latch held in
 * state would have needed a save migration; none of this needs one, because
 * "has this silo had politics" has monotonic answers already sitting in the
 * save — see the `policy` entry.
 * ---------------------------------------------------------------------------
 *
 * What earns them, and when it lands for a player who follows the orders
 * (test/unlocks.mjs measures it):
 *
 *   0. Build, Residents, Resources, Log: always on.
 *   1. Research: a Laboratory. Level 5 has the first, so day one to three.
 *   2. Squads: an Armory, also on level 5.
 *   3. Surface: the Airlock or Suit Bay on level 6. No research needed.
 *   4. World: a crewed Radio Room, on level 9. Research reaches further.
 *   5. Order: the Sheriff's Office on level 8, or trouble, whichever is first.
 *
 * All of it is inside the first hour. Nothing is gated on an earlier entry:
 * hiding a panel from somebody who already has the room it belongs to is the
 * failure this module exists to prevent.
 *
 * Pure: (state) -> data. No DOM, no dispatch, no mutation.
 */

import { BAL } from '../config/balance.js';
import { getRoom, ROOM_LIST } from '../data/rooms.js';
import { inService } from './economy.js';

/** Is there a room of any of these types in the silo, finished or going up? */
// A seized room does not open a panel. The Armoury on floor 96 is standing
// there dark until it is paid for, and a Squads panel that arrives on the
// strength of a room the silo cannot use is a promise it has to take back.
const hasRoom = (state, ...types) =>
  Object.values(state.silo.rooms).some((r) => types.includes(r.type) && inService(r));

/** Has this node been finished? `research.completed` is append-only. */
const researched = (state, id) => (state.research.completed || []).includes(id);

/**
 * @typedef {object} Unlock
 * @property {string} id       stable key; also the panel it opens
 * @property {string} label    what the nav button will say once it is there
 * @property {string} panel    panel id to reveal
 * @property {(state: object) => boolean} earnedBy  has the silo earned it yet
 * @property {string} why      one sentence, shown while it is still shut
 * @property {string} [opened] one sentence, said the moment it opens
 *
 * `opened` is for a panel that contains something the panel itself does not
 * advertise. Most do not need it — a new button that says Research is not
 * mysterious — and where it is absent the arrival line stands on its own.
 */

/**
 * Every gated system, in the order the silo is expected to reach them.
 *
 * The `why` strings are the ones the panels have been showing all along. They
 * were the good part of the old arrangement: each names the specific thing to
 * go and do, so a locked button is a hint rather than a wall.
 *
 * @type {Unlock[]}
 */
export const UNLOCKS = [
  {
    id: 'research',
    label: 'Research',
    panel: 'research',
    /**
     * A Laboratory, counted from the moment it is ordered rather than the
     * moment it comes online. Six shifts of construction is a long time to
     * hold a panel back from somebody who has just spent 220 scrap on the
     * only building that produces the thing the panel is about, and the tree
     * is worth reading while the bay goes up. The trailing clause covers a
     * silo that has research to show and no bench standing — a lab lost to a
     * collapse should not take the record of what it discovered with it, and
     * `research.completed` is append-only, so once it is the reason the panel
     * is open it stays the reason.
     */
    earnedBy: (state) =>
      hasRoom(state, 'laboratory') || (state.research.completed || []).length > 0,
    why: 'Restore a Laboratory first. Nothing else in the silo makes research points.',
  },
  {
    id: 'radio',
    label: 'World',
    panel: 'radio',
    /**
     * Radio range, not the Radio Room: world.js, the intel rolls and the events
     * that need an answer all read `world.radioTier`. A crewed Radio Room gives
     * the first tier by itself (game.js) and it is only ever raised.
     */
    earnedBy: (state) =>
      (state.world.radioTier || 0) > 0 || researched(state, 'radio_range_1') ||
      // Somebody has come for you: from here there is a table to be on. Talking
      // to anybody on it still takes the radio.
      (state.rivals?.count || 0) > 0,
    why: 'Restore a Radio Room first, or wait until another silo finds you.',
    /**
     * The one panel that hides a whole system inside it.
     *
     * Trade and reputation are on the face of a silo's card; the four-stage
     * conquest ladder is below them, and a player who reads the card as an
     * address book never scrolls to it. There is a standing order for
     * conquest, but it waits until a squad can actually walk out on the
     * approach band. This is the early half: one sentence, said at the only
     * moment the player is certainly looking at the World panel.
     */
    opened: 'Every silo by strength, and your place among them. Trade with them, court them, or take one.',
  },
  {
    id: 'airlock',
    label: 'Surface',
    panel: 'airlock',
    /**
     * The door or the suits, whichever is running first. The panel shows the
     * dose and the suit each band costs, so it is worth reading from the first
     * half of the chain. The node counts too: it is never unfinished.
     */
    earnedBy: (state) =>
      hasRoom(state, 'airlock', 'suit_bay') || researched(state, 'env_suit_1'),
    why: 'Restore an Airlock first. Nobody goes outside without one.',
  },
  {
    id: 'military',
    label: 'Squads',
    panel: 'military',
    /**
     * Any bench that makes a standing army possible, or an army that
     * already exists. The squad clause is not redundant: squads survive the
     * armoury that raised them, and a silo with people outside must be able
     * to see them. `stats.expeditionsLaunched` is the third: it only counts
     * up, and a silo that has sent people to the surface has had a squad
     * whatever is left standing now.
     */
    earnedBy: (state) =>
      canMeetRaiders(state) ||
      state.goals?.done?.light6 !== undefined || // the first goal hands over the guns
      // The first attack is announced before there is an armory to answer it with.
      !!state.rivals?.attack || (state.rivals?.count || 0) > 0,
    why: 'Light 6 levels first. An Armory or Barracks opens this too.',
  },
  {
    id: 'policy',
    label: 'Order',
    panel: 'policy',
    /**
     * Politics arrives when there is politics. On a first morning of a silo
     * that is fed, housed and calm there is nothing here to decide, and a
     * panel with nothing in it is one more thing to work out before you can
     * start playing.
     *
     * It never reads `order.value`, which drifts: a line above the level it
     * drifts to opens for everybody, and one below it closes again.
     *
     * It reads the wreckage low order leaves behind, all of which is already in
     * the save and none of which is ever cleared:
     *
     *   - a Sheriff's Office;
     *   - a policy in force;
     *   - an investigation, which reducers only ever unshift;
     *   - `order.crimes`, likewise: a pattern rather than a single incident,
     *     and crime scales with disorder (order.crime.orderScaling), so a
     *     badly run silo reaches it sooner;
     *   - `stats.deaths`, which is a counter, for the silo that is failing
     *     quietly rather than criminally.
     */
    earnedBy: (state) =>
      hasRoom(state, 'sheriffs_office') ||
      (state.order.policies || []).length > 0 ||
      (state.order.investigations || []).length > 0 ||
      (state.order.crimes || []).length >= BAL.wayfinding.orderCrimesBefore ||
      (state.stats?.deaths || 0) >= BAL.wayfinding.orderDeathsBefore ||
      // Set once, when Order first falls low, and never cleared: a gate that
      // read the figure itself would shut again as soon as it recovered.
      state.flags?.unrestDay != null,
    why: 'Restore a Sheriff’s Office first. A crime or a few deaths open this too.',
  },
];

const BY_ID = new Map(UNLOCKS.map((u) => [u.id, u]));

/**
 * Other silos send raiders only once this one has the makings of a squad.
 * Narrower than the Squads panel, which opens with the first goal: opening a
 * panel must not start a war on somebody who has not looked at it yet.
 */
export function canMeetRaiders(state) {
  return hasRoom(state, 'armory', 'barracks', 'training_yard') ||
    state.military.squadIds.length > 0 ||
    (state.stats?.expeditionsLaunched || 0) > 0;
}

/** Has the silo earned this system? Unknown ids are ungated, not shut. */
export function unlocked(state, id) {
  const u = BY_ID.get(id);
  return u ? !!u.earnedBy(state) : true;
}

/**
 * The sentence to show while a system is still shut, or null once it isn't.
 * Shaped for `panel.locked(state)`, which is the only caller.
 */
export function lockReason(state, id) {
  const u = BY_ID.get(id);
  if (!u) return null;
  return u.earnedBy(state) ? null : u.why;
}

/**
 * What the silo says the moment a system opens.
 *
 * Here rather than in the shell because the shell said it twice — once as a
 * toast and once as a logged line, with the wording drifting between the two
 * ("on the bar below" against "on the bar at the bottom") — and because a
 * sentence nothing can call is a sentence nothing can test. `opened` is the
 * half that says what is *inside* the panel, and without a seam like this
 * there is no way to assert it is ever read.
 *
 * @param {Unlock} u
 * @param {string} where  how to describe the bar, which differs by surface
 */
export function announce(u, where = 'below') {
  return `New: ${u.label}. The button is on the bar ${where}.${u.opened ? ` ${u.opened}` : ''}`;
}

/** Ids of everything currently open, in list order. */
export function unlockedIds(state) {
  return UNLOCKS.filter((u) => u.earnedBy(state)).map((u) => u.id);
}

/**
 * What has opened between one look and the next, in list order — so a caller
 * that wants to announce an arrival can tell a new one from the ones it has
 * already announced.
 *
 * `prev` wants the *ids* from an earlier `unlockedIds()`, not an earlier
 * state. Reducers write in place, so a held reference to last frame's state is
 * this frame's state and would report that nothing has ever changed. A whole
 * state is accepted anyway, for a caller that genuinely holds a separate one,
 * and a missing baseline returns nothing at all: a save opened on a Thursday
 * should not announce five systems at once.
 *
 * @param {Set<string>|string[]|object|null} prev
 * @param {object} next  current state
 * @returns {Unlock[]}
 */
export function newlyUnlocked(prev, next) {
  if (prev == null) return [];
  const before =
    prev instanceof Set
      ? prev
      : Array.isArray(prev)
        ? new Set(prev)
        : new Set(unlockedIds(prev));
  return UNLOCKS.filter((u) => u.earnedBy(next) && !before.has(u.id));
}

// ------------------------------------------------------------- resources ---

/**
 * Always on the strip, even at zero.
 *
 * These four are the ones a decision is ever made about on the first morning,
 * and a counter that vanishes when it empties is worse than one that reads
 * zero. Everything else has to earn its place below.
 */
const CORE_RESOURCES = ['power', 'food', 'water', 'scrap'];

/**
 * Every resource the game ever quotes a price in — the union of the room
 * catalogue's build costs. Derived rather than listed, so a room added with a
 * new currency in its price is covered without anybody remembering to come
 * here. `liveResourceKeys` uses it to tell a currency from an upkeep: the
 * player spends the first and machinery burns the second.
 */
const SPENDABLE = new Set(
  ROOM_LIST.flatMap((def) => Object.keys(def.buildCost || {})).filter((k) => k !== 'labor')
);

/**
 * Which counters the strip should carry.
 *
 * Eleven of them on the first morning — most reading a starting stock the
 * silo has no way to spend or replace for hours — is a good part of what
 * makes this look impenetrable, and it buries the four that decide whether
 * anybody lives. Deriving them from the rooms cuts it to exactly those four.
 * Fuel and filters make the clearest case for leaving one out: the opening
 * hall burns about 0.42 fuel a shift against a starting 260, and the
 * filtration bay 0.05 filters against 40 — seventy-eight days and a hundred
 * days of stock, on the first morning, with no building in the catalogue that
 * changes either number. A figure that cannot be acted on teaches the player
 * to stop reading the strip.
 *
 * The fuel figure is a measurement, not a rating, and it has to be: halls
 * throttle to the load now (economy.js, `plantPlan`), so what a hall burns
 * depends on what the silo is drawing that shift. The opening silo draws 36
 * against 50 of capacity, so its one hall runs at about three quarters and
 * burns about three quarters. This line used to say 0.65 — the old flat-out
 * figure — which overstated the burn by half again and made the runway look
 * shorter than it is.
 *
 * So a resource earns its counter three ways, and any one of them is enough:
 *
 *   - some room the player has built *makes* it — alloy arrives with the
 *     foundry, ammunition with the armoury, filters with the chem lab, and
 *     fuel with the first Recycling plant, which is also the first standing
 *     order the silo gives;
 *   - some room the player has built *spends* it at a rate worth watching,
 *     which is what puts fuel up once there is more than one generator hall;
 *   - or the stock left is inside `resourceRunwayDays` of that draw. That last
 *     one is the safety net, and it is why hiding fuel and filters is safe:
 *     whatever the player does or doesn't build, both appear well before they
 *     stop the generators and the scrubbers.
 *
 * Derived rather than remembered, so it survives a reload and never
 * disagrees with itself. Rebuilding the set on every paint is fine — it is a
 * walk of at most a few hundred rooms and it costs nothing next to the
 * repaint it feeds.
 *
 * @returns {Set<string>} resource keys the strip should show
 */
export function liveResourceKeys(state) {
  const live = new Set(CORE_RESOURCES);

  // Base rates, not the level- and staffing-scaled ones the economy charges.
  // The threshold is about whether the player has taken on a *kind* of
  // upkeep, not about this shift's throughput, and a counter that came and
  // went as a crew changed shift would be worse than either answer.
  //
  // PRODUCING SOMETHING IS NOT A REASON TO WATCH IT — unless it is something
  // the player SPENDS. This walk used to add
  // every key any room `produces` as well, with no threshold — a fourth rule
  // the three-rule contract above does not mention, and one that was only ever
  // harmless because nothing in the opening produced anything unusual. The
  // salvage press on floor 3 does: it makes 1.3 fuel a shift, so FUEL went
  // live on the first morning, and five counters do not fit. The strip is
  // 227px and a tile is set by its glyph row — 24px of icon, a gap, and
  // "WATER" at 29px in a face with no condensed cut — so four is the ceiling,
  // and the comment against `.res` in styles.css is three separate passes of
  // scavenging single pixels to keep it there.
  //
  // Which is the right answer anyway, and `resourceDrawPerCycle`'s own comment
  // already said so: a generator hall burning 0.3 fuel a shift "is not a
  // decision for the first fifty days", and a number that cannot be acted on
  // teaches the player to stop reading the strip it sits on. Fuel becomes a
  // decision when the silo draws it faster than it makes it, and the draw rule
  // below and the runway rule under that both catch exactly that.
  //
  // Dropping production outright went too far in the other direction, which
  // the same measurement caught: PARTS then never appeared at all in three
  // hundred days. Nothing in the silo burns parts by the shift — they are
  // spent in lumps, on repairs and restorations — so the draw rule cannot see
  // them, and they are the second half of every price the game quotes.
  //
  // So the line is what the PLAYER spends, read off the price list rather than
  // hand-written: a key that appears in some room's build cost is a currency,
  // and a silo that has started producing a currency is a silo that will be
  // asked to spend it. Parts and alloy are in there; fuel is in no price in
  // the game, only in upkeep, which is exactly what the draw rule below and
  // the runway rule under it are for.
  //
  // In service only, for the same reason: a seized room spends nothing. Open a
  // level with a Chem Lab on it and the old walk put FILT on the strip for a
  // room the silo has never switched on.
  const draw = {};
  for (const room of Object.values(state.silo.rooms)) {
    const def = getRoom(room.type);
    if (!def || !inService(room)) continue;
    for (const [k, v] of Object.entries(def.produces || {})) {
      if (SPENDABLE.has(k) && v >= BAL.unlocks.resourceMakePerCycle) live.add(k);
    }
    for (const [k, v] of Object.entries(def.consumes || {})) {
      draw[k] = (draw[k] || 0) + v;
    }
  }
  for (const [k, v] of Object.entries(draw)) {
    if (v >= BAL.unlocks.resourceDrawPerCycle) live.add(k);
  }

  // Anything draining toward nothing, whoever is drinking it.
  //
  // Measured against the same base draw rather than against `state.flows`,
  // which is this shift's realised throughput and moves for reasons that have
  // nothing to do with whether the number is worth watching. A silo in a
  // brownout sheds rooms and picks them back up cycle by cycle; read from
  // flows, the fuel counter appeared on day 65, left on day 66, came back on
  // day 67. A counter that blinks during a collapse is noise laid over a
  // collapse. Base draw only changes when the player builds or loses a room.
  //
  // The cost of that is a conservative estimate — base rates ignore the
  // width, level and staffing scaling the economy actually charges, so the
  // real runway is roughly half what this reads. Deliberate: it makes the
  // safety net late rather than jumpy, and by the time a counter appears the
  // strip's own critical styling has something to say about it.
  const perDay = BAL.time.CYCLES_PER_DAY * BAL.unlocks.resourceRunwayDays;
  for (const [k, v] of Object.entries(draw)) {
    if (live.has(k) || v <= 0) continue;
    if ((state.resources[k] || 0) <= v * perDay) live.add(k);
  }

  // Chits are nobody's output — no room makes or burns them — so they need
  // their own rule. They start mattering when there is a soldier drawing a
  // stipend or somebody on the radio to trade with. Not on room level: the
  // silo you inherit already has rooms at level three.
  if (state.military.squadIds.length || (state.world.radioTier || 0) > 0) {
    live.add('chits');
  }

  return live;
}

export default {
  UNLOCKS,
  unlocked,
  lockReason,
  unlockedIds,
  newlyUnlocked,
  announce,
  liveResourceKeys,
};
