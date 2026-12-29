/**
 * hello.js: tap somebody and they say what they are doing and what they think.
 * It hangs over their head, goes where they go, and leaves by itself. The clock
 * runs on. A tap on it opens their page.
 */
import { BAL } from '../config/balance.js';
import { on } from '../core/events.js';
import { el, faceOf, stars, sheetOpen, emblem } from './kit.js';
import { ui } from './ctx.js';
import { doing, thinks } from './minds.js';
import { openPerson } from './people.js';
import { isChild } from '../sim/people.js';

const F = BAL.screen;
let who = null, node = null; // the person, and what hangs over them
let until = 0, seen = 0, words = '';

export const talkingTo = () => who;

export function sayHello(id) {
  sayBye();
  who = id; seen = performance.now(); until = seen + F.helloMs;
  node = el('button.hello', { type: 'button', onclick: () => { const x = who; sayBye(); openPerson(x); } });
  document.getElementById('canvas-wrap').append(node);
  words = ''; follow();
}
export function sayBye() { node?.remove(); node = who = null; }

function fill() {
  const s = ui.state, p = s.people[who], home = s.silo.rooms[p.home], lines = [`${doing(s, p, { level: false })}.`, home ? `Lives ${home.name ? `at ${home.name},` : 'on'} level ${home.floor}.` : '', thinks(s, p)];
  if (lines.join() === words) return;
  words = lines.join();
  const [now, lives, thought] = lines;
  node.replaceChildren(faceOf(p, s, { small: true }), el('span.hello-words', el('b', p.firstName, isChild(p) ? null : stars(p.stars)), el('span', now), lives ? el('span', lives) : null, el('q', thought)), emblem('chevron', 15));
}

/** Over their head, or under their feet at the top of the glass. Whoever has gone out of sight takes it with them. */
function follow() {
  if (!node) return;
  const now = performance.now(), r = ui.renderer, at = r.people?.find((x) => x.c.id === who);
  if (at) seen = now;
  if (now > until || now - seen > F.helloLostMs || sheetOpen() || r.carry || !ui.state.people[who]) { sayBye(); return; }
  fill();
  if (!at) return;
  const wide = node.offsetWidth, tall = node.offsetHeight, x = r.screenX(at.x), feet = r.screenY(at.y), over = feet - BAL.render.personHeight * at.s * r.scale - tall - 14;
  const left = Math.max(6, Math.min(r.w - wide - 6, x - wide / 2)), under = over < 6;
  node.classList.toggle('under', under);
  node.style.setProperty('--at', `${Math.round(Math.max(18, Math.min(wide - 18, x - left)))}px`);
  node.style.transform = `translate(${Math.round(left)}px, ${Math.round(under ? feet + 12 : over)}px)`;
}

export function mountHello() {
  ui.game.onFrame(follow);
  on('sheet', () => { if (sheetOpen()) sayBye(); });
}
