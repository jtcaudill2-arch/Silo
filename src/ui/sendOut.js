/**
 * sendOut.js: who goes to another silo. Pick the squads, say how hard to push,
 * and see all the while how it would go, what it costs, who is left at the Gate,
 * and what they bring home. All of that stays with the button, however many
 * squads there are, and has its place before anybody is picked: nothing moves
 * under the finger. No more can be picked than can fight.
 */
import { BAL } from '../config/balance.js';
import { theSilo } from '../data/silos.js';
import { PUSHES, PUSH, getPush } from '../data/enemies.js';
import { GEAR, getTreasure } from '../data/treasures.js';
import { squads, squadsHome, aCoil } from '../sim/fights.js';
import { gearOf } from '../sim/gear.js';
import { mood } from '../sim/guests.js';
import { send, callBack, odds, fits, loses, weak, whichSquads, wouldSend } from '../sim/outside.js';
import { has, brings } from '../sim/treasure.js';
import { bringsMore, mayCome } from '../sim/raids.js';
import { el, openSheet, closeSheets, act, note, label, emblem, framed } from './kit.js';
import { squadPicture } from './pictures.js';
import { ui, choose } from './ctx.js';
import { squadName, upper, whereIs, homeWhen, raidWhen, noSquad, tells } from './squads.js';
import { placePicture, bannerOf, treasureCard } from './otherSilo.js';

/** No room to see them walk, and little beside the button: there the choice comes first. */
const small = () => globalThis.innerHeight <= 700;
/** More than two of them stand two in a row, or the last ones would be under the buttons. */
const narrow = (n) => n > 2;

/** `goal`: {silo, take}. */
export function openSend(goal) {
  let picked = null, push = PUSH;
  return openSheet('send', (sheet) => {
    const s = ui.state, all = squads(s).filter((q) => q.who.length), home = all.filter((q) => !q.away), { silo, take = false } = goal;
    if (!picked) picked = new Set(home.length === 1 ? [home[0].id] : []); // no choice to make
    for (const id of [...picked]) if (!home.some((q) => q.id === id)) picked.delete(id);
    const going = home.filter((q) => picked.has(q.id)), left = home.filter((q) => !picked.has(q.id)), n = going.reduce((k, q) => k + q.who.length, 0), free = (q) => fits(n, q), full = left.length > 0 && !left.some(free);
    const a = send(s, [...picked], { silo, take, push }), when = homeWhen(s, a.home), f = going.length ? odds(s, [...picked], silo, take, push) : null, empty = emptyGate(s, left, a.home);
    const top = el('header.w-place.w-night', placePicture(silo, mood(s, silo), { h: 112, night: true }), bannerOf(silo, 48, 66), el('div', el('h2', `${take ? 'Take' : 'Raid'} ${theSilo(silo)}`), el('p', take ? 'By the front. They know you are coming.' : weak(s, silo) ? 'By the back. Many of their guards are hurt.' : 'By the back, at night.')));
    if (!all.length) return [top, ...noSquad(s)];
    const hard = [
      el('div.tabs', { role: 'radiogroup', 'aria-label': 'How hard to push' }, PUSHES.map((x) => el(`button.tab${push === x.id ? '.on' : ''}`, { type: 'button', role: 'radio', 'aria-checked': push === x.id ? 'true' : 'false', dataset: { push: x.id }, onclick: () => { push = x.id; sheet.refresh(); } }, x.name))),
      el('p.w-push', getPush(push).line),
    ];
    // Counted when it is tapped, and not when it was drawn: a piece of a page that looks the same stays as it was.
    const add = (list) => { let k = squadsHome(ui.state).reduce((m, q) => m + (picked.has(q.id) ? q.who.length : 0), 0); for (const q of list) if (!picked.has(q.id) && fits(k, q)) { picked.add(q.id); k += q.who.length; } sheet.refresh(); };
    const who = going.length ? whichSquads(s, going.map((q) => q.id)) : '', are = going.length > 1 || /s$/.test(who) ? 'are' : 'is';
    return [
      top,
      prize(s, silo, take),
      el('div.w-ask', label('Who goes?'), full ? el('span', `${BAL.fight.most} are as many as can go.`) : left.length > 1 || (left.length && going.length) ? el('button', { type: 'button', dataset: { act: 'everybody' }, onclick: () => add(squadsHome(ui.state).sort((x, y) => y.strength - x.strength)) }, 'Everybody') : null),
      el(`div.choices.w-goers${narrow(all.length) ? '.w-two' : ''}`, all.map((q) => strip(s, q, { on: picked.has(q.id), off: !picked.has(q.id) && !free(q), w: narrow(all.length) ? 156 : 300 }, () => (picked.delete(q.id) ? sheet.refresh() : add(squadsHome(ui.state).filter((x) => x.id === q.id)))))),
      ...(small() ? [...hard, f && !empty ? atHome(s, left, a.home) : null] : []),
      // How it would go stays with the button: further up it could be scrolled out of sight while squads are picked.
      el('div.sheet-foot.w-foot',
        ...(small() ? [] : hard),
        el('div.w-how', f ? [tells(f), el('p', f.costs.map((x) => el('span', x))), small() && !empty ? null : atHome(s, left, a.home)] : note(home.length ? 'Pick who goes, and see here how it would go.' : 'You have no squad at home.')),
        act(!who ? 'Send them' : going.length === 1 ? `Send ${who}` : left.length ? `Send ${going.length} squads` : going.length === 2 ? 'Send both squads' : `Send all ${going.length} squads`, {
          id: 'send', kind: f && (f.tone === 'bad' || empty) ? 'plain' : 'main', off: a.ok ? '' : home.length ? a.why : 'Every squad is out.', sub: `Home ${when}.`,
          onclick: () => {
            const { liking, stance, robbed, met } = ui.state.silos[silo], was = { cycle: ui.state.clock.cycle, silo: { liking, stance, robbed, met } }, id = ui.state.nextTrip;
            if (!choose(send(ui.state, [...picked], { silo, take, push }), { title: `${upper(who)} ${are} on the way.`, line: `Home ${when}.`, undo: () => callBack(ui.state, { id, silo }, was) })) return;
            closeSheets(true);
            ui.renderer.focusFloor(1); // to see them go
          },
        })),
    ];
  }, { full: true, label: 'Send a squad' });
}

/** What it is all for: in a picture, with what else comes along. */
function prize(s, silo, take) {
  const m = s.silos[silo], t = getTreasure(has(s, silo)), b = brings(s, silo), beds = take ? '' : b.noBeds;
  return el('div.w-prize', t ? small() ? treasureCard(t.id, 84, 60) : treasureCard(t.id, 104, 74) : el('span.w-pic', emblem(take ? 'flag' : 'scrap', 44)),
    el('div', el('b', take ? `If they win, it is yours: ${aCoil(BAL.outside.coils)} at once, and about ${wouldSend(s)} scrap every day.` : `If they win: ${b.words}.`),
      beds ? el('span.close', beds) : null,
      m.stance !== 'enemy' ? el('span.bad', loses(s, silo) || (take ? 'If you lose, they are your enemy.' : 'They will be your enemy after this.')) : null,
      bringsMore(s, silo) ? el('span.close', 'After that, stronger raiders come to your Gate.') : null));
}

/** A squad as it would walk out of the door, and what it carries. `off`: there is no room for it among those who can fight. */
function strip(s, q, { on, off, w }, pick) {
  const g = gearOf(s, q.id), wear = g.shown, no = q.away || off;
  const line = q.away ? el('span', `${whereIs(s, q)}.`) : small() ? null : framed(`squad ${w} ${q.who.join()} ${q.gun} ${wear}`, 'w-line', () => squadPicture(s, q.who, { w, h: 58, gun: q.gun, wear }));
  return el(`button.choice.w-goer${on ? '.picked' : ''}`, { type: 'button', 'aria-pressed': on ? 'true' : 'false', 'aria-disabled': no ? 'true' : undefined, onclick: pick },
    el('span.w-top', el(`i.w-tick${on ? '.on' : ''}`, on ? emblem('check', 18) : null), el('b', upper(squadName(q))), q.away ? el('span.w-out', 'Out') : el('span.w-gear', emblem(GEAR[q.gun || 'pipe'].pic, 26), wear ? emblem(GEAR[wear].pic, 26) : null)), line);
}

/** Would raiders find the Gate empty: those who are on their way, or some nobody has heard of yet? They come in the evening. `home`: when the squads are back, as homeAt() in outside.js says it. */
const emptyGate = (s, left, home) => !left.length && mayCome(s, Math.ceil((home - 2) / BAL.time.CYCLES_PER_DAY) - s.clock.day) && !(s.raids.coming && home <= (s.raids.coming.day - 1) * BAL.time.CYCLES_PER_DAY + 2);

/** Who is left behind, and what that means for the Gate. */
function atHome(s, left, home) {
  const raid = s.raids.coming;
  if (left.length) return note(`At the Gate meanwhile: ${left.length > 1 ? `${left.length} squads` : squadName(left[0])}.`);
  if (emptyGate(s, left, home)) return note(raid ? `Raiders come ${raidWhen(s)}, and nobody will be at the Gate.` : 'Raiders may come before they are back, and nobody will be at the Gate.', 'bad');
  return note(raid ? 'They will be home before the raiders come.' : 'At the Gate meanwhile: nobody.', raid ? 'good' : 'close');
}
