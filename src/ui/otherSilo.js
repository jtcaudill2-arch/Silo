/**
 * otherSilo.js: one of the other silos. What it looks like, who runs it, what
 * they have that nobody here has, how it would go if everybody went, and what
 * would help. One button to fight, and below it the quieter ways. Of a silo
 * that is ours: what it sends, and who came here from there.
 */
import { BAL } from '../config/balance.js';
import { getSilo, theSilo } from '../data/silos.js';
import { KINDS, guardsFor } from '../data/enemies.js';
import { aRoom } from '../data/rooms.js';
import { getTreasure } from '../data/treasures.js';
import { squads, low } from '../sim/fights.js';
import { takes, watching, loses } from '../sim/outside.js';
import { isAngry } from '../sim/raids.js';
import { allOf, whatHelpsThere } from '../sim/helpsThere.js';
import { carryOut } from '../sim/gate.js';
import { known, talks, listens, gift, giftCost, sendsUs, stanceFor, STANCES } from '../sim/rivals.js';
import { has, brings, study, treasureOf } from '../sim/treasure.js';
import { mood, livesIn, couldLeave, invite, lineTo, peopleBy } from '../sim/guests.js';
import * as art from '../render/art.js';
import { bannerColour } from '../render/banners.js';
import { drawFigure } from '../render/person.js';
import { lookOf } from '../render/look.js';
import { el, openSheet, head, act, note, label, bar, emblem, faceOf, framed } from './kit.js';
import * as pictures from './pictures.js';
import { ui, choose } from './ctx.js';
import { many, people } from './words.js';
import { upper, noSquad, tells, outThere } from './squads.js';
import { openSend } from './sendOut.js';
import { openLevel } from './level.js';
import { openBuild } from './build.js';
import { openPicker } from './people.js';

const V = BAL.silos;

/** What they do down there while somebody looks, by how they feel about the place. */
const DOING = { Happy: ['cheer', 'talk', 'wave', 'dance', 'talk', 'cheer'], Fine: ['talk', 'idle', 'chat', 'idle', 'read', 'talk'], Unhappy: ['idle', 'idle', 'talk', 'idle', 'yawn', 'idle'] };
const WASH = { Happy: ['#ffcf8a', 0.1], Fine: ['#2a1f3a', 0.12], Unhappy: ['#1c1830', 0.42] };

/** The hall behind their door, with some of them in it and their banner on the wall. */
export const placePicture = (silo, feel, { w = 390, h = 176, night = false } = {}) => framed(`place ${silo} ${feel} ${w} ${h} ${night}`, 'w-view', () => pictures.canvas(w, h, '', (ctx) => {
  const img = art.pic('battle_silo'), colour = bannerColour(silo);
  ctx.fillStyle = '#4a3a3a'; ctx.fillRect(0, 0, w, h);
  if (!img) return false;
  // Not everybody lives in the same corner of the same hall.
  const cut = img.width * (night ? 0.62 : 0.5), high = cut * (h / w), x = (img.width - cut) * [0.5, 0.06, 0.94][silo % 3];
  ctx.drawImage(img, x, img.height * 0.67 - high * (night ? 0.72 : 0.56), cut, high, 0, 0, w, h); // where the floor begins
  if (colour) { ctx.save(); ctx.globalCompositeOperation = 'soft-light'; ctx.globalAlpha = 0.55; ctx.fillStyle = colour; ctx.fillRect(0, 0, w, h); ctx.restore(); }
  const [c, a] = night ? ['#120c22', 0.5] : WASH[feel]; ctx.save(); ctx.globalAlpha = a; ctx.fillStyle = c; ctx.fillRect(0, 0, w, h); ctx.restore();
  if (!night) DOING[feel].forEach((action, i) => {
    const seed = silo * 97 + i * 13, back = i % 2, size = h * (back ? 0.42 : 0.47), age = i === 5 ? 9 : 22 + (seed % 40);
    ctx.save(); ctx.translate(w * (0.29 + i * 0.096), h * (back ? 0.61 : 0.67));
    drawFigure(ctx, { look: lookOf({ portraitSeed: seed * 7919, age, gender: seed % 2 ? 'f' : 'm' }), role: null, action, t: seed % 7, seed, size, flip: i > 2, band: colour, face: { happy: feel === 'Happy', sad: feel === 'Unhappy' } });
    ctx.restore();
  });
  return true;
}));

/** What it is called where there is only room for a word or two. */
export const inShort = (t) => (t.kind === 'place' ? upper(aRoom(t.id)) : t.kind === 'page' ? 'A page' : t.name);
export const treasureCard = (id, w, h, cls = 'w-pic') => framed(`treasure ${id} ${w} ${h}`, cls, () => pictures.treasurePicture(id, { w, h }));
export const bannerOf = (silo, w = 44, h = 60) => framed(`banner ${silo} ${w} ${h}`, 'w-banner', () => pictures.bannerPicture(silo, { w, h }));
/** A few of whoever guards their door. */
const guardsOf = (silo, kind) => { const enemy = guardsFor(kind); return framed(`foes ${enemy} ${silo}`, 'w-foes', () => pictures.foesPicture(enemy, { w: 104, h: 64, silo })); };

/** What a kindness would do to how they feel. */
function kinder(s, m, by) {
  const next = stanceFor(Math.min(100, m.liking + by));
  if (next !== m.stance) return next === 'friend' ? 'This makes them a friend.' : 'They will talk to you again.';
  return !listens(s, m.id) ? 'They will listen to you again.' : by >= V.gift ? 'They will like you more.' : 'They will like you a little more.';
}

/** What they took from us. Friends send it back: day() in sim/rivals.js. */
export const holding = (x) => (x.stance === 'friend' ? `They will send back your ${x.holds} scrap in the morning.` : `They have ${x.holds} of your scrap.`);
const hasRoom = (s, type) => Object.values(s.silo.rooms).some((r) => r.type === type);
/** The top of the page: their hall, their banner over it, ours beside it once it is ours, and who they are. */
const top = (s, x, feel) => el(`header.w-place${x.taken ? '.w-taken' : ''}`, placePicture(x.id, x.taken ? 'Happy' : feel, { h: (globalThis.innerHeight <= 700 ? 140 : 176) + (x.taken ? 64 : 0) }), bannerOf(x.id, 66, 92), x.taken ? bannerOf('ours', 66, 92) : null, el('div', el('h2', x.name), el('p', x.taken ? 'This silo is yours.' : `Run by ${x.mayor}.`)));

export function openSilo(id) {
  let said = '';
  return openSheet('other', (sheet) => {
    const s = ui.state, x = known(s).find((y) => y.id === id);
    if (!x) return [head('Nobody answers')];
    const feel = mood(s, id), t = getTreasure(has(s, id)), done = (what) => { said = what; sheet.refresh(); };
    const who = el('p.w-who', el('span', `${people(livesIn(s, id))}. ${feel}.`), x.taken ? null : el(`b.stance.${x.stance}`, STANCES[x.stance])), there = outThere(s, id);
    if (x.taken) return [top(s, x, feel), who, el('p.w-line-of', `“${x.ours}”`), el('p.w-sends', emblem('scrap', 34), el('span', `It sends you ${sendsUs(s, id)} scrap a day.`)), fromThere(s, x), train(s, x, done), said ? note(said, 'good') : null];
    return [
      top(s, x, feel), who, el('p.w-line-of', x.wins ? `“${x.after}”` : x.line),
      there ? note(there) : null,
      x.holds ? note(holding(x), x.stance === 'friend' ? 'good' : 'bad') : null,
      isAngry(s, id) && !there ? note(`They are angry, so a few more raiders come to your Gate.${talks(s, id) ? ' A gift ends that.' : ''}`, 'bad') : null,
      t ? el('figure.w-treasure', treasureCard(t.id, 358, 168), el('figcaption', el('b', t.name), el('span', t.line))) : el('p.w-had', emblem('check', 24), `You have what they had: ${low(treasureOf(id).name)}.`),
      ...fighting(s, x),
      ...otherWays(s, x, t, done, said),
    ];
  }, { full: true, label: 'Another silo' });
}

/** Whoever came here from there and still lives here. */
function fromThere(s, x) {
  const all = Object.values(s.people).filter((p) => p.came === x.id);
  return all.length ? el('div.w-came', el('div.crew-faces.small', all.slice(0, 4).map((p) => faceOf(p, s))), el('span', `${all.length === 1 ? 'One person' : people(all.length)} from there ${all.length === 1 ? 'lives' : 'live'} here now.`)) : null;
}

/** Who stands in the way, who would come along, how it would go, and the one button for it. */
function fighting(s, x) {
  const id = x.id, all = squads(s).filter((q) => q.who.length), home = all.filter((q) => !q.away), until = watching(s, id), take = !takes(s, id), friend = x.stance === 'friend', b = brings(s, id), beds = take ? '' : b.noBeds;
  const facts = el('div.w-facts',
    el('div', guardsOf(id, x.kind), el('span', el('b', KINDS[x.kind].name, emblem(x.kind, 24)), x.guard < getSilo(id).guard ? 'guard their door, and many of them are hurt' : 'guard their door')),
    b.guests && !take ? el('div', emblem('population', 44), el('span', el('b', `About ${b.guests}`), 'would come home with you')) : null);
  if (!all.length) return [facts, ...noSquad(s)];
  const off = until ? `They watch their door until day ${until}.` : s.trips.length ? 'Somebody is out there already.' : home.length ? '' : 'Every squad is out.';
  const h = allOf(s, id, take), helps = off || friend ? [] : whatHelpsThere(s, id, take);
  return [
    facts,
    !take && b.cousin ? note(b.cousin, 'good') : null,
    beds ? note(beds, 'close') : null,
    h ? tells(h) : null,
    helps.length ? act('What would help?', { id: 'helps', kind: 'plain', onclick: () => openHelpsThere(id) }) : null,
    act(take ? `Take ${theSilo(id)}` : `Raid ${theSilo(id)}`, { id: take ? 'take' : 'rob', kind: friend || h?.tone === 'bad' ? 'plain' : 'main', off, sub: friend ? loses(s, id) : take ? 'Win, and it is yours for good.' : null, onclick: () => openSend({ silo: id, take }) }),
  ];
}

/** The same page as for the Gate, for going there: a bar under each thing that would help, and the button that does it or leads to it. */
function openHelpsThere(id) {
  return openSheet('helps', () => {
    const s = ui.state, take = !takes(s, id), list = whatHelpsThere(s, id, take), h = allOf(s, id, take);
    return [
      head(list.length ? 'What would help?' : h?.tone === 'good' ? 'Nothing more is needed' : 'All that can be done is done', `If everybody went to ${theSilo(id)} now.`), h ? tells(h) : null, list.length ? label('With this it would be') : null,
      ...list.map((x) => {
        const go = leads(x.act);
        return el(`div.help${x.short ? '.short' : ''}`, el('p', el('b', x.what), x.text), el(`div.tells.${x.tone}`, bar(x.share, x.tone), el('span', el('b', x.words))),
          act(go ? 'Show me' : x.act.make ? 'Make them' : 'Do it now', { id: `help-${x.act.kind}`, kind: x.short ? 'plain' : 'main', cost: x.cost, coils: x.coils, off: x.short && !go ? 'Not enough scrap yet.' : '', onclick: go || (() => choose(carryOut(ui.state, x.act), { title: x.what, line: x.act.make ? 'Ready in the morning.' : '' })) }));
      }),
    ];
  }, { label: 'What would help' });
}
const leads = ({ kind, floor, squad }) => ({ barracks: () => (floor ? openLevel(floor) : openBuild({ type: 'barracks' })), armory: () => openBuild({ type: 'armory' }), people: () => openPicker(squad) })[kind] || null;

const FRIENDS = 'They will send scrap now and then.';
/** A present, an invitation, the Laboratory and the train. What makes no sense here is not there. */
function otherWays(s, x, t, done, said) {
  const id = x.id, give = gift(s, id), ask = invite(s, id), lab = t && hasRoom(s, 'laboratory') && (x.stance === 'friend' || s.study?.silo === id) ? study(s, id) : null, at = s.study?.silo === id, name = theSilo(id);
  const friendly = (m) => m.stance !== 'friend' && stanceFor(Math.min(100, m.liking + give.by)) === 'friend';
  return [
    el('div.w-feel', { role: 'img', 'aria-label': `They are ${STANCES[x.stance].toLowerCase()}.` }, el('span', 'Enemy'), bar((x.liking + 100) / 200, x.stance), el('span', 'Friend')),
    said === FRIENDS ? el('div.w-trip', bannerOf(id, 40, 54), el('span', el('b', `${x.name} is your friend now.`), said)) : said ? note(said, 'good') : null,
    el('div.w-ways',
      ...(talks(s, id) ? [
        act('Send a gift', {
          id: 'gift', kind: 'plain', cost: giftCost(s), off: give.why, sub: kinder(s, x, give.by),
          onclick: () => { const now = friendly(ui.state.silos[id]); if (choose(gift(ui.state, id), now ? { title: `${upper(name)} is your friend now.`, line: FRIENDS, sound: 'crate' } : { title: `A gift went to ${name}.`, line: 'They will remember it.', sound: 'crate' })) done(now ? FRIENDS : 'They will remember it.'); },
        }),
        act('Ask some of them to come', { id: 'invite', kind: 'plain', off: ask.why, sub: `About ${people(ask.count)} would${ask.noBeds ? ask.beds ? `, and there ${ask.beds === 1 ? 'is a bed' : 'are beds'} for ${ask.beds}` : ask.kept ? ', and the free beds are for others' : ', and there is no free bed' : ''}. ${ask.note}`, onclick: () => { if (choose(invite(ui.state, id), { title: `${people(ask.count)} ${ask.count === 1 ? 'is' : 'are'} on their way.`, line: 'They walk here, with their bags.' })) done(`${people(ask.count)} ${ask.count === 1 ? 'is' : 'are'} on their way.`); } }),
      ] : [note('A Radio Room that reaches them could send a gift, or ask some of them to come.')]),
      lab ? act(at ? 'The Laboratory is on it' : 'Learn how they do it', { id: 'study', kind: lab.ok ? 'main' : 'plain', off: at ? `Ready on day ${s.study.ready}.` : lab.why, sub: `The Laboratory needs ${many(lab.days, 'day')}. Nobody has to go.`, onclick: () => { if (choose(study(ui.state, id), { title: 'The Laboratory is on it.' })) done(''); } }) : null,
      train(s, x, done)),
  ];
}

/** There is one line, and it goes to one place. Squads take the train wherever they go, so it is nothing to choose while nobody would get off it here. */
function train(s, x, done) {
  const here = s.line?.silo === x.id;
  if (!hasRoom(s, 'station') || !(x.taken || x.stance === 'friend') || !peopleBy(s) || (!here && !couldLeave(s, x.id))) return null;
  return act(here ? 'The train comes here' : 'Send the train here', { id: 'line', kind: 'plain', off: here ? '' : lineTo(s, x.id).why, sub: here ? 'Tap to stop it.' : 'People get off it every few days.', onclick: () => { if (choose(lineTo(ui.state, here ? null : x.id), { title: here ? 'The train stays at home.' : `The train goes to ${theSilo(x.id)} now.` })) done(''); } });
}
