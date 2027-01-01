/**
 * help.js: the page behind "?". One thing worth doing now, for whoever does not
 * know what to do, and under it how the silo works, a sentence or two for each
 * thing. What the player has not met yet is not in it.
 */
import { BAL } from '../config/balance.js';
import { suggest } from '../sim/guide.js';
import { inWords, isOpenTo } from '../sim/build.js';
import { coilsKnown } from '../sim/workshop.js';
import { openSheet, head, act, el, emblem, label } from './kit.js';
import { ui } from './ctx.js';
import { openBuild } from './build.js';
import { openLevel } from './level.js';
import { openSwap } from './levelActs.js';
import { openGate } from './gate.js';
import { openSilo } from './otherSilo.js';
import { openGets } from './gearPage.js';

/** The first level that takes a coil. */
const COILS_FROM = BAL.cost.coils.findIndex((n) => n > 0) + 1;

const HOW = [
  { icon: 'food', name: 'Food and water', text: () => 'When a bar at the top is short, open another Farm or Water Plant, or make one better.' },
  { icon: 'bed', name: 'Homes', text: () => 'They get better by themselves with different nice places near: a Park, a Canteen, a Market. Noise next door holds them back.' },
  { icon: 'up', name: 'Levels', text: (s) => `The arrow on a floor makes it better, for scrap.${coilsKnown(s) ? ` From level ${COILS_FROM} on it takes coils too, from raids you win and from a Workshop.` : ''}` },
  { icon: 'door_1', name: 'The Gate', text: () => 'Every few days people ask to come in. They bring hands, and need beds, food and water.' },
  { icon: 'book', name: 'School', when: (s) => isOpenTo(s, 'schoolhouse'), text: () => `Children who live near one grow up educated. ${BAL.work.taught > 1 ? 'They get more done, and the' : 'The'} best places need them.` },
  { icon: 'siren', name: 'Raids', when: (s) => s.met.barracks || s.raids.coming || s.raids.count, text: () => 'Raiders come in the evening. A squad from a Barracks stands guard, and a better door helps.' },
  { icon: 'zoom_in', name: 'Looking around', text: () => 'Drag the silo, pinch to come closer, tap a floor or a person. Hold somebody to carry them to another floor.' },
];

export const openHelp = () => openSheet('help', () => {
  const s = ui.state, a = suggest(s), g = a.goes;
  const go = g && { gate: openGate, level: () => openLevel(g.floor), build: () => openBuild({ floor: g.floor, type: g.type }), world: () => openSilo(g.silo), gear: () => openGets(g.set), swap: () => openSwap(g.floor, g.with) }[g.to];
  return [
    head(a.title, a.line, { pic: el('span.need-pic', emblem('idea', 40)) }),
    go ? act('Show me', { id: 'show', sub: a.cost ? `${inWords(a)}.${a.afford ? '' : ` You have ${inWords({ cost: Math.floor(s.stores.scrap), coils: a.coils && s.stores.coils })}.`}` : null, onclick: go }) : null,
    el('section.hows', label('How it works'), HOW.filter((x) => !x.when || x.when(s)).map((x) => el('div.how', emblem(x.icon, 30), el('p', el('b', x.name), x.text(s))))),
  ];
}, { label: 'Help' });
