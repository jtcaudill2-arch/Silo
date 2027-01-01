/**
 * news.js: which line of news is said, and when. All of it is in Today; only
 * some of it comes up under the top of the screen, one line at a time.
 *
 * What the player has to know comes at once, the most pressing first, and so do
 * the first babies. Births, new couples and the like take turns, one in a
 * minute, however fast the silo runs. Lines of one kind that are waiting become
 * one line, and so do a fight that was lost far away and the way home from it.
 * A line about something that is over is never said, and neither is one about a
 * place the player can see being finished.
 */
import { BAL } from '../config/balance.js';
import { needs } from '../sim/needs.js';
import { ui } from './ctx.js';
import { apart, named } from '../sim/people.js';
import { many } from './words.js';

const F = BAL.screen;
const AT_ONCE = ['raid', 'far', 'fight', 'home', 'legend', 'group', 'died', 'old', 'short', 'left', 'thief', 'opens', 'room', 'later']; // how a fight went comes before who is home from it
const IN_TURN = ['coil', 'homes', 'gear', 'train', 'gift', 'born', 'grown', 'pair', 'moved', 'star', 'well', 'rests'];
const rank = ({ kind, early, slowed }) => { const a = slowed ? 0 : early ? 1 : AT_ONCE.indexOf(kind); return a >= 0 ? a : AT_ONCE.length + (IN_TURN.indexOf(kind) + 1 || 99); };
const atOnce = ({ kind, early }) => early || AT_ONCE.includes(kind);

/** "Ada, Ben and 4 more" */
const called = (who) => named(apart(who.map((id) => ui.state.people[id]).filter(Boolean)));
/** What several of one kind come to. The kinds that are not here are each worth a line of their own. */
const TOGETHER = {
  born: (n) => `${n} babies were born.`,
  grown: (n, who) => `${called(who)} have grown up.`,
  pair: (n) => `${n} new couples have found each other.`,
  well: (n, who) => `${called(who)} are well again.`,
  room: (n) => `${n} places are ready.`,
  left: (n) => `${many(n, 'person', 'people')} left.`,
  died: (n) => `${n} people have died.`,
};

let line = null; // the one being said: the item, and `until`
let waiting = [];
let quiet = 0; // when the next of those that take turns may come

const onGlass = (n) => { const { from, to } = ui.renderer.visibleFloorRange(); return n > from && n < to; };

/** One line of news, from core/game.js or from the clock. */
export function hear(item) {
  if (item.kind === 'star' && item.stars < 4) return;
  if (item.kind === 'room' && onGlass(item.floor)) return;
  if (item.kind === 'born' && ui.state.stats.families <= F.firstBabies) { waiting.unshift({ ...item, n: 1, early: true, at: performance.now() }); return; }
  const now = performance.now(), n = item.n || 1, like = (x) => x.kind === item.kind && x.need === item.need;
  // Said already, or about to be, by a line that says more.
  if (item.slowed) { waiting = [{ ...item, n: 1, at: now }, ...waiting.filter((x) => !like(x))]; line = null; return; } // why the clock has slowed down, before anything else
  if (item.kind === 'short' && ((line && like(line)) || waiting.some(like))) return;
  const lost = item.kind === 'home' && !item.won && item.silo && waiting.find((x) => x.kind === 'fight' && x.silo === item.silo);
  if (lost) { lost.text = `${lost.text} They are home again.`; lost.at = now; return; } // they came home with nothing: that much is clear
  const other = TOGETHER[item.kind] && waiting.find((x) => like(x) && !x.early);
  if (other) {
    other.n += n; other.who = [...item.who, ...other.who]; other.text = TOGETHER[item.kind](other.n, other.who); other.at = now;
    return;
  }
  waiting.push({ ...item, who: item.who || [], n, at: now }); // `n`: how many people it is about, for those who left
  waiting.sort((a, b) => rank(a) - rank(b));
}

/** Is it still so? A group that has come in is not at the Gate. */
function stillSo(item) {
  const s = ui.state;
  if (item.kind === 'group' && item.tone === 'good' && !item.who.length) return !!s.group;
  if (item.kind === 'legend' && !item.who.length) return !!s.door;
  if (item.kind === 'raid') return !!s.raids.coming;
  if (item.kind === 'far') return !!s.fight?.quiet;
  if (item.kind === 'short') return needs(s).some((n) => n.id === item.need && n.level === 'short' && !n.soon);
  return atOnce(item) || performance.now() - item.at < F.newsOldMs;
}

/** The line to be said now, or null. `free`: there is nothing in its way. */
export function newsNow(free) {
  const now = performance.now();
  if (line?.slowed && !stillSo(line)) line = null; // what the clock slowed down for is over
  if (line && now >= line.until - (waiting[0] && atOnce(waiting[0]) ? F.newsMs - F.newsHurryMs : 0)) line = null;
  if (line || !free) return line;
  waiting = waiting.filter(stillSo);
  const next = waiting[0];
  if (!next || (!atOnce(next) && now < quiet)) return null;
  waiting.shift();
  if (!atOnce(next)) quiet = now + F.newsGapMs;
  return (line = { ...next, since: now, until: now + (next.slowed ? F.undoMs : F.newsMs) });
}
/** A line that nothing else may keep waiting. */
export const pressing = () => !!waiting[0]?.slowed;
/** The clock runs as the player wants it again, so there is nothing more to say about that. */
export function goneOn() { if (line?.slowed) line = null; waiting = waiting.filter((x) => !x.slowed); }

/** It has been read. */
export function newsRead() { line = null; }
export function resetNews() { line = null; waiting = []; quiet = 0; }
