/**
 * legends.js: the twelve people everybody has heard of. Each is met once. They
 * arrive with five stars, and no raider and no hunger takes them. Each changes one
 * number for the whole silo, whatever job they have, and that stays when they have
 * grown old and died.
 *
 *   goal, hint   what brings them: short for the card, whole for the wall
 *   have, want   how near that is
 *   power        what they do, in a line. The rules ask people.js legendHere(state, id)
 *   place        where their story puts them, a place of their own trade: they go to work there once there is one
 *   story        who they are
 *   look, wear   what they look like, over what their seed would have given them
 *                (render/look.js), and their own clothes, which they keep on at work
 */
import { BAL } from '../config/balance.js';

const L = BAL.legends;
const people = (s) => Object.keys(s.people).length;
const opened = (s) => s.silo.floors.filter((f) => f.open).length;
const built = (s) => Object.keys(s.silo.rooms).length;
const best = (s) => Object.values(s.silo.rooms).filter((r) => r.rank === BAL.silo.ranks).length;
const friends = (s) => Object.values(s.silos).filter((x) => x.stance === 'friend').length;
const bestBorn = (s) => Object.values(s.people).reduce((n, p) => (p.born ? Math.max(n, p.stars) : n), 0);

/** In the order they come if two are ready at once. */
export const LEGENDS = [
  {
    id: 'tinker', firstName: 'Hob', lastName: 'Tansley', name: 'the Tinker', gender: 'm', age: 48, talent: 'machines', place: 'recycling',
    goal: '30 people', hint: 'Comes when 30 people live here.', have: people, want: 30,
    power: `Every Scrapyard makes ${L.yard} more scrap a day.`,
    story: 'Came with a cart of broken things. By supper, two of them worked.',
    look: { tone: 5, style: 'curls', hair: '#241c22', beard: 'goatee', glasses: false, build: 0.98, freckles: false },
    wear: { top: '#e2b23a', sleeve: '#3f8f8a', legs: '#4a5568', boots: '#3b3436', wear: ['check', 'straps', 'belt'], detail: '#a8642c', hat: 'goggles', gloves: '#5a4336', rolled: true },
  },
  {
    id: 'teacher', firstName: 'June', lastName: 'Vesper', name: 'the Teacher', gender: 'f', age: 44, talent: 'science', place: 'schoolhouse',
    goal: '5 children raised here', hint: 'Comes when 5 children born here have grown up.', have: (s) => s.stats.raised || 0, want: 5,
    power: 'Children start with 1 more star.',
    story: 'Taught at a school with one book. Everybody who went there can still say all of it.',
    look: { tone: 1, style: 'bun', hair: '#7d4a28', beard: 'none', glasses: true, build: 0.92, freckles: true },
    wear: { top: '#d9a032', sleeve: '#d9a032', legs: '#5b4636', boots: '#5a4032', wear: ['cardigan', 'pen'], detail: '#f7eec8', hat: 'pencil' },
  },
  {
    id: 'wall', firstName: 'Zuri', lastName: 'Rookwood', name: 'the Wall', gender: 'f', age: 38, talent: 'fighting', place: 'barracks',
    goal: '3 fights won at the Gate', hint: 'Comes when you have won 3 fights at the Gate.', have: (s) => s.raids.won, want: 3,
    power: 'The Gate is stronger for good.',
    story: 'Held a door shut for two days once, and was found asleep against it, still holding.',
    look: { tone: 6, style: 'afro', hair: '#241c22', glasses: false, build: 1.06, tall: 1.05, beard: 'none', freckles: false },
    wear: { top: '#33405e', sleeve: '#33405e', legs: '#2a2f42', boots: '#1f1c22', wear: ['armour', 'cape', 'belt'], armour: '#c99a3f', cape: '#a8322a', hat: 'band', gloves: '#2a2f42' },
  },
  {
    id: 'locksmith', firstName: 'Ansel', lastName: 'Brandt', name: 'the Locksmith', gender: 'm', age: 47, talent: 'machines',
    goal: 'Open floor 12', hint: 'Comes when floor 12 is open.', have: opened, want: 12,
    power: `Opening a floor costs ${L.lock} scrap less.`,
    story: 'Knows every lock in this silo, and will not say how.',
    look: { tone: 3, style: 'buzz', hair: '#3b2620', beard: 'full', glasses: false, build: 1.2, tall: 1.06, freckles: false },
    wear: { top: '#7a3b2c', sleeve: '#7a3b2c', legs: '#4a4048', boots: '#2d2a30', wear: ['apron', 'belt'], apron: '#5d4632', hat: 'welder', gloves: '#c99a3f', rolled: true },
  },
  {
    id: 'cook', firstName: 'Marigold', lastName: 'Tupp', name: 'the Cook', gender: 'f', age: 52, talent: 'growing', place: 'cafeteria',
    goal: '10 happy days running', hint: 'Comes when the silo has been happy for 10 days running.', have: (s) => s.stats.happyDays || 0, want: 10,
    power: 'Every home is nicer to live in.',
    story: 'Can make soup out of anything. Has asked people not to ask.',
    look: { tone: 2, style: 'braids', hair: '#b5432a', freckles: true, glasses: false, build: 1.02, beard: 'none' },
    wear: { top: '#f0c24a', sleeve: '#f0c24a', legs: '#3f7a4a', boots: '#6b4a2e', wear: ['bib', 'sash'], bib: '#3f7a4a', sash: '#e2552f', hat: 'flowers', rolled: true },
  },
  {
    id: 'mapmaker', firstName: 'Corin', lastName: 'Ashdown', name: 'the Mapmaker', gender: 'm', age: 35, talent: 'fighting', place: 'barracks',
    goal: '5 raids on other silos', hint: 'Comes when your squads have been on 5 raids.', have: (s) => s.stats.trips, want: 5,
    power: `Every raid you win brings home ${L.map} more scrap.`,
    story: 'Has a map with nothing on it but the places where somebody was still alive.',
    look: { tone: 4, style: 'buzz', hair: '#241c22', beard: 'stubble', glasses: false, build: 1, tall: 1.05, freckles: false },
    wear: { top: '#d8bf8a', sleeve: '#d8bf8a', legs: '#5a5648', boots: '#4a3326', wear: ['coat', 'belt', 'pack'], hat: 'brim' },
  },
  {
    id: 'reader', firstName: 'Casimir', lastName: 'Loom', name: 'the Reader', gender: 'm', age: 68, talent: 'science',
    goal: '3 places at level 5', hint: 'Comes when 3 places are at level 5.', have: best, want: 3,
    power: 'Farms, Water Plants and Scrapyards make a little more.',
    story: 'Has read the book that came with this silo, and says it is wrong in eleven places.',
    look: { tone: 0, style: 'curls', hair: '#e4e0d8', beard: 'tache', glasses: true, build: 0.96, tall: 1.05, freckles: false },
    wear: { top: '#5a3f7a', sleeve: '#5a3f7a', legs: '#3a3a52', boots: '#2d2a30', wear: ['waistcoat', 'pen'], waistcoat: '#d99a35', hat: 'lamp' },
  },
  {
    id: 'surgeon', firstName: 'Isolde', lastName: 'Penhallow', name: 'the Surgeon', gender: 'f', age: 61, talent: 'medicine', place: 'clinic',
    goal: '15 hurt people made well', hint: 'Comes when 15 hurt people have been made well.', have: (s) => s.stats.healed || 0, want: 15,
    power: 'Hurt people are up a day sooner.',
    story: 'Walked in, washed both hands, and asked who was first.',
    look: { tone: 1, style: 'bun', hair: '#e4e0d8', glasses: true, build: 0.92, beard: 'none', freckles: false },
    wear: { top: '#2f8f86', sleeve: '#2f8f86', legs: '#38505c', boots: '#3a3e46', wear: ['coat', 'cross', 'scope', 'cape'], cape: '#c8402f', hat: null },
  },
  {
    id: 'envoy', firstName: 'Pilar', lastName: 'Quay', name: 'the Envoy', gender: 'f', age: 41, talent: 'medicine',
    goal: 'A silo that calls you a friend', hint: 'Comes when another silo calls you a friend.', have: friends, want: 1,
    power: 'Gifts to other silos count twice.',
    story: 'Carries a letter from every silo, and has never said what is in any of them.',
    look: { tone: 3, style: 'waves', hair: '#5c3622', beard: 'none', glasses: false, build: 0.94, tall: 1.03, freckles: false },
    wear: { top: '#2f5fa0', sleeve: '#2f5fa0', legs: '#26304a', boots: '#4a3326', wear: ['robe', 'sash', 'collar'], sash: '#f1e3c0', hat: 'circlet' },
  },
  {
    id: 'stoker', firstName: 'Magda', lastName: 'Ember', name: 'the Stoker', gender: 'f', age: 50, talent: 'machines', place: 'generator_hall',
    goal: '20 floors in use', hint: 'Comes when 20 floors are in use.', have: built, want: 20,
    power: `Every Generator makes ${L.stoke} more power.`,
    story: 'Lays one hand on a wall, and can tell you which Generator is tired.',
    look: { tone: 0, style: 'pixie', hair: '#b5432a', beard: 'none', glasses: false, build: 1.04, freckles: true },
    wear: { top: '#3a4258', sleeve: '#3a4258', legs: '#3a4258', boots: '#26242a', wear: ['zip', 'embers', 'belt'], hat: 'goggles', gloves: '#c8782f', rolled: true },
  },
  {
    id: 'voice', firstName: 'Juniper', lastName: 'Vale', name: 'the Voice', gender: 'f', age: 29, talent: 'science', place: 'radio_room',
    goal: '150 people', hint: 'Comes when 150 people live here.', have: people, want: 150,
    power: 'Everybody who comes to the Gate has 1 more star.',
    story: 'Talked into an empty radio every night for six years. It was not empty.',
    look: { tone: 4, style: 'bob', hair: '#2f8f86', glasses: false, build: 0.94, beard: 'none', freckles: false },
    wear: { top: '#d8648a', sleeve: '#f1e3c0', legs: '#445066', boots: '#8a5a34', wear: ['stripe', 'sash'], detail: '#f1e3c0', sash: '#445066', hat: 'headset' },
  },
  {
    // The only one who does not come to the door: somebody born here, on the day of their fifth star. Their own name, face and trade.
    id: 'own', own: true, name: 'the First of Ours',
    goal: 'Somebody born here with 5 stars', hint: 'Somebody born here, on the day they reach 5 stars.', have: bestBorn, want: 5,
    power: 'Children grow up 1 day sooner.',
    look: null,
    wear: { top: '#f7f2e4', sleeve: '#f7f2e4', legs: '#c99a3f', boots: '#5a4032', wear: ['zip', 'belt', 'sash'], sash: '#c99a3f', hat: 'laurel' },
  },
];

const BY_ID = Object.fromEntries(LEGENDS.map((l) => [l.id, l]));
export const getLegend = (id) => BY_ID[id] || null;
export const legendName = (l) => (l.own ? 'The First of Ours' : `${l.firstName} ${l.lastName}, ${l.name}`); // "Hob Tansley, the Tinker"
/** Already here, or already met. */
export const isMet = (state, l) => !!state.flags[`legend_${l.id}`];
export const isReady = (state, l) => l.have(state) >= l.want;

/** The one to aim for: whichever is nearest. */
export function aimOf(state) {
  return LEGENDS.filter((l) => !isMet(state, l) && !isReady(state, l)).sort((a, b) => b.have(state) / b.want - a.have(state) / a.want)[0] || null;
}
