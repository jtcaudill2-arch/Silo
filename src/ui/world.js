/**
 * world.js: what is outside the door. The three places a squad can go, and the
 * other silos: who they are, how they feel, and what could be done about it.
 */
import { senders } from '../sim/raids.js';
import { BAL } from '../config/balance.js';
import { PLACES } from '../data/enemies.js';
import { SILOS } from '../data/silos.js';
import { getLegend, legendName } from '../data/legends.js';
import { reckon } from '../sim/reckon.js';
import { squads, strengthOf } from '../sim/fights.js';
import { legendHere } from '../sim/people.js';
import { send, placeNeeds, tripName } from '../sim/outside.js';
import { reached, trade, gift, stanceFor, STANCES } from '../sim/rivals.js';
import { ROADS } from '../sim/endings.js';
import * as art from '../render/art.js';
import { el, openSheet, closeSheets, head, act, faceOf, note, label, bar, emblem, framed } from './kit.js';
import { canvas } from './pictures.js';
import { ui, choose } from './ctx.js';
import { registerPanel } from './nav.js';
import { PICS, names } from './words.js';
import { squadName, upper, whereIs, backWhen, raidWhen, noSquad, pointAt } from './squads.js';

const O = BAL.outside, V = BAL.silos;
const VIEW = { near: 'battle_near', waste: 'battle_mid', scar: 'battle_scar', silo: 'battle_silo' };

/** A painted view, cut from its middle. */
const view = (place, w = 528, h = 176) => framed(`view ${place} ${w}`, 'view', () => canvas(w, h, '', (ctx) => {
  const img = art.pic(VIEW[place]);
  if (!img) { ctx.fillStyle = '#4a3a3a'; ctx.fillRect(0, 0, w, h); return false; }
  const k = Math.max(w / img.width, h / img.height);
  ctx.drawImage(img, (w - img.width * k) / 2, (h - img.height * k) * 0.62, img.width * k, img.height * k);
  return true;
}));

/** Other silos are worth a page once there is a radio, or one of them has been met. */
const heard = (s) => Object.values(s.silos).some((x) => x.met || x.taken) || Object.values(s.silo.rooms).some((r) => r.type === 'radio_room' && r.lit);

registerPanel('world', (sheet, opts) => {
  const s = ui.state, both = heard(s), silos = both && opts.tab === 'silos';
  const tab = (id, name, on) => el(`button.tab${on ? '.on' : ''}`, { type: 'button', role: 'tab', 'aria-selected': on ? 'true' : 'false', onclick: () => { opts.tab = id; sheet.body.scrollTop = 0; sheet.refresh(); } }, name);
  return [
    both ? head('World') : head('Outside', 'A squad can go out for you.'),
    both ? el('div.tabs', { role: 'tablist' }, tab('out', 'Outside', !silos), tab('silos', 'Other silos', silos)) : null,
    ...(silos ? silosTab(s) : outsideTab(s)),
  ];
}, { label: 'World' });

// ----------------------------------------------------------------- outside ---

function outsideTab(s) {
  return [
    ...s.trips.map((t) => tripRow(s, t)),
    ...Object.entries(PLACES).map(([id, place]) => {
      const needs = placeNeeds(s, id);
      return el(`button.place${needs ? '.shut' : ''}`, { type: 'button', onclick: () => openSend({ place: id }) }, view(id),
        el('span.place-words', el('b', place.name), el('span', needs || place.line)));
    }),
  ];
}

function tripRow(s, t) {
  const list = squads(s).filter((q) => t.squads.includes(q.id));
  return el('div.trip', el('div.crew-faces.small', t.who.map((id) => s.people[id]).filter(Boolean).slice(0, 6).map((p) => faceOf(p, s))),
    el('span', el('b', list.length ? upper(names(list.map(squadName))) : tripName(t)), list.length ? `${whereIs(s, list[0])}.` : `Home ${backWhen(s, t.back)}.`));
}

/** "60 to 120 scrap and 5 to 15 medicine" */
const span = ([lo, hi], what) => `${lo === hi ? lo : `${lo} to ${hi}`} ${what}`;
const haulText = (haul) => names(Object.entries(haul).map(([k, r]) => span(r, k)));

/** When a squad sent now is home again: the answer knows, or what it would have said. */
const homeBy = (s, a, days) => a.actions.find((x) => x.type === 'TRIP')?.trip.back ?? s.clock.day + (s.clock.shift === 3 ? 1 : 0) + days;
/** What one of the few does for a trip or a swap, in a line. */
const helped = (s, id, text) => (legendHere(s, id) ? note(`${legendName(getLegend(id))}, ${text}`, 'gold') : null);

/** What is at the far end: {name, line, view, them:[low, high], brings, icon, days}. */
function goalOf(s, { place, silo, take }) {
  if (place) {
    const def = O.places[place], more = s.stats.trips * (def.eachTrip || 0);
    const extra = def.pages ? ' and a page of the Origin Record' : def.joins && !/people/.test(PLACES[place].line) ? ', and sometimes people' : '';
    return { name: PLACES[place].name, line: PLACES[place].line, view: place, them: def.strength.map((n) => n + more), days: def.days, icon: 'scrap', brings: `They bring home ${haulText(def.haul)}${extra}.` };
  }
  const def = SILOS.find((x) => x.id === silo), n = Math.round(s.silos[silo].strength * (take ? 1 : O.silo.robShare));
  return {
    name: take ? `Take ${def.name}` : `Rob ${def.name}`, line: take ? 'By the front door. They know you are coming.' : 'By the back door, at night.', view: 'silo', them: [n, n], days: O.silo.days, icon: PICS[def.has],
    brings: take ? `If you win, it sends you ${O.silo.takenGives} ${def.has} every day.` : `They bring home ${haulText({ [def.has]: O.silo.haul })}.`,
  };
}

/** Who goes, what they are up against, and what it leaves at home. */
function openSend(goal) {
  let picked = null;
  return openSheet('send', (sheet) => {
    const s = ui.state, all = squads(s).filter((q) => q.who.length), home = all.filter((q) => !q.away);
    if (!picked) picked = new Set(home.length === 1 ? [home[0].id] : []); // no choice to make
    for (const id of [...picked]) if (!home.some((q) => q.id === id)) picked.delete(id);
    const g = goalOf(s, goal), going = home.filter((q) => picked.has(q.id)), a = send(s, [...picked], goal), back = homeBy(s, a, g.days), when = backWhen(s, back);
    const top = [el('div.banner', view(g.view)), head(g.name, g.line)], needs = goal.place && placeNeeds(s, goal.place);
    if (needs) return [...top, note(needs, 'close')];
    if (!all.length) return [...top, ...noSquad(s)];
    const who = going.length ? names(going.map(squadName)) : '', us = Math.round(strengthOf(s, going).strength);
    return [
      ...top,
      el('p.fact', emblem(g.icon, 30), g.brings),
      goal.place && O.places[goal.place].haul.scrap ? helped(s, 'mapmaker', `adds ${BAL.legends.map} scrap if they win.`) : null,
      label('Who goes?'),
      el('div.choices', all.map((q) => el(`button.choice.goer${picked.has(q.id) ? '.picked' : ''}`, {
        type: 'button', 'aria-pressed': picked.has(q.id) ? 'true' : 'false', 'aria-disabled': q.away ? 'true' : undefined,
        onclick: () => { if (q.away) return; if (!picked.delete(q.id)) picked.add(q.id); sheet.refresh(); },
      }, el('span.choice-words', el('b', upper(squadName(q))), q.away ? el('span', `${whereIs(s, q)}.`) : el('span.crew-faces.small', q.who.map((id) => faceOf(s.people[id], s)))), el('span.person-value', q.away ? 'Out' : String(Math.round(q.strength)))))),
      el('div.versus', el('span', el(`b${!going.length ? '' : us >= g.them[1] ? '.good' : us < g.them[0] ? '.bad' : '.close'}`, String(us)), 'You'), el('span', el('b', g.them[0] === g.them[1] ? String(g.them[0]) : `${g.them[0]} to ${g.them[1]}`), goal.place ? 'Whoever is out there' : 'Their guards')),
      goal.silo ? note('They will be your enemy after this.', 'bad') : null,
      // The warning stays with the button: further up it could be scrolled out of sight.
      el('div.sheet-foot', going.length ? leaves(s, a, back) : null, act(going.length > 1 ? `Send ${going.length === 2 ? 'both' : `all ${going.length}`} squads` : who ? `Send ${who}` : 'Send them', {
        id: 'send', off: a.ok ? '' : home.length ? a.why : 'Every squad is out.', sub: `Home ${when}.`,
        onclick: () => { if (choose(send(ui.state, [...picked], goal), { title: `${upper(who)} ${going.length > 1 || /s$/.test(who) ? 'are' : 'is'} on the way.`, line: `Home ${when}.` })) closeSheets(true); },
      })),
    ];
  }, { full: true, label: 'Send a squad' });
}

/** What it leaves behind: the door, and whether they are home before raiders come. */
function leaves(s, a, back) {
  const raid = s.raids.coming;
  if (raid && a.note) return back > raid.day ? note(`Raiders come ${raidWhen(s)}, and nobody will be guarding the door.`, 'bad') : note('They will be home before the raiders come.', 'good');
  return a.note ? note(a.note, 'close') : null;
}

// ------------------------------------------------------------- other silos ---

/** Whose people come to our door now. The same list as in sim/raids.js. */
const raidsUs = (s, x) => senders(s).some((q) => q.id === x.id);

function silosTab(s) {
  const list = reached(s);
  if (!list.length) {
    const p = pointAt(s, 'radio_room');
    return [note(`Nobody is at the radio, so nobody can hear you. ${p.why}`), p.button];
  }
  return [
    el('div.choices', list.map((x) => el('button.choice', { type: 'button', onclick: () => openSilo(x.id) },
      el('span.icon-tile.has', emblem(PICS[x.has], 32)),
      el('span.choice-words', el('b', x.name), el('span', x.taken ? `Sends you ${O.silo.takenGives} ${x.has} a day.` : `Has ${x.has}, wants ${x.wants}.`)),
      el('span.feels', el(`b.stance.${x.stance}`, STANCES[x.stance]), raidsUs(s, x) ? el('span', 'Raids you') : null)))),
    list.length < SILOS.length ? note('More people in a Radio Room reach more silos.') : null,
    roads(s),
  ];
}

/** The three ways the story can end, once there is a first step on any of them. */
function roads(s) {
  if (!Object.values(s.silos).some((x) => x.taken || x.stance === 'friend' || x.stance === 'enemy')) return null;
  return el('div.roads', label('How this could end'), ROADS.map((r) => {
    const have = Math.min(r.want, r.have(s));
    return el('div.road', el('b', r.name), el('i', `${have} of ${r.want}`), el('span', r.line), bar(have / r.want));
  }));
}

/** What a kindness would do to how they feel. */
function kinder(m, by) {
  const next = stanceFor(Math.min(100, m.liking + by));
  if (next !== m.stance) return next === 'friend' ? 'This makes them a friend.' : 'They will talk to you again.';
  return by >= V.gift ? 'They will like you more.' : 'They will like you a little more.';
}

function openSilo(id) {
  let said = '';
  return openSheet('other', (sheet) => {
    const s = ui.state, x = reached(s).find((y) => y.id === id);
    if (!x) return [head('Nobody answers')];
    if (x.taken) return [el('div.banner', view('silo')), head(x.name, x.line), note(`This silo is yours. It sends you ${O.silo.takenGives} ${x.has} every day.`, 'good')];
    const swap = trade(s, id), give = gift(s, id), far = x.near ? '' : 'Your radio does not reach them now.';
    const left = Math.max(0, Math.floor(reckon(s).cap - s.stores[x.has])), get = swap.get[x.has];
    const take = send(s, squads(s).filter((q) => q.who.length && !q.away).map((q) => q.id), { silo: id, take: true });
    const done = (what) => { said = what; sheet.refresh(); };
    return [
      head(x.name, x.line),
      el('div.feel', el('div', el('span', 'How they feel'), el(`b.stance.${x.stance}`, STANCES[x.stance])), bar((x.liking + 100) / 200, x.stance), el('div.feel-ends', el('span', 'Enemy'), el('span', 'Friend'))),
      raidsUs(s, x) ? note('They raid you. Friends never do.', 'bad') : x.stance === 'friend' ? note(`Friends give more, and sometimes send ${x.has}.`, 'good') : note('Friends give you more.'),
      act(`Swap ${V.give} ${x.wants} for ${get} ${x.has}`, {
        id: 'swap', off: far || swap.why, sub: left < get ? `You only have room for ${left} more.` : kinder(x, V.trade),
        onclick: () => { if (choose(trade(ui.state, id), { title: `${x.name} swapped with you.`, line: `You got ${Math.min(get, left)} ${x.has}.`, sound: 'crate' })) done(`You got ${Math.min(get, left)} ${x.has}.`); },
      }),
      helped(s, 'envoy', `gets you ${BAL.legends.swap} more in every swap.`),
      act('Send a gift', {
        id: 'gift', kind: 'plain', cost: give.give, off: far || give.why, sub: kinder(x, V.gift),
        onclick: () => { if (choose(gift(ui.state, id), { title: `A gift went to ${x.name}.`, line: 'They will remember it.', sound: 'crate' })) done('They will remember that.'); },
      }),
      said ? note(said, 'good') : null,
      el('div.force', label('By force'),
        act('Rob them', { id: 'rob', kind: 'plain', sub: 'They will be your enemy.', onclick: () => openSend({ silo: id }) }),
        act('Take the silo', { id: 'take', kind: 'plain', off: /^Needs/.test(take.why) ? take.why : '', sub: 'Win, and it is yours. Lose, and they are your enemy.', onclick: () => openSend({ silo: id, take: true }) })),
    ];
  }, { full: true, label: 'Another silo' });
}
