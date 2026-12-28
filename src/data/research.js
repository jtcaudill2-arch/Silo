/**
 * research.js: fourteen projects on three lines, one at a time.
 * `days` is with one full Laboratory. Only the next step on each line is on offer.
 */
export const LINES = {
  dig: { name: 'Dig', steps: ['dig_1', 'dig_2', 'dig_3', 'dig_4'] },
  fight: { name: 'Fight', steps: ['fight_1', 'fight_2', 'fight_3', 'fight_4', 'fight_5'] },
  home: { name: 'Home', steps: ['home_1', 'home_2', 'home_3', 'home_4', 'record'] },
};

export const RESEARCH = {
  dig_1: { name: 'Cutting torches', line: 'Open levels 11 to 20.', days: 3 },
  dig_2: { name: 'Deep torches', line: 'Open levels 21 to 48.', days: 6 },
  dig_3: { name: 'Shoring', line: 'Open levels 49 to 100.', days: 10 },
  dig_4: { name: 'Shaft seals', line: 'Open levels 101 to 144.', days: 15 },
  fight_1: { name: 'Magnetic rifles', line: 'Squads with an Armory gain 5 strength a person.', days: 3, guns: 2 },
  fight_2: { name: 'Sealed suits', line: 'Squads can go to the Waste: twice the haul.', days: 4 },
  fight_3: { name: 'Breaching charges', line: 'You can take another silo.', days: 8 },
  fight_4: { name: 'Heavy suits', line: 'Squads can reach the Scar.', days: 10 },
  fight_5: { name: 'Slag autoguns', line: 'Squads with an Armory gain 10 more strength a person.', days: 12, guns: 3 },
  home_1: { name: 'Brighter racks', line: 'Each person in a Farm grows 3 more food a day.', days: 2, more: { hydroponics: 3 } },
  home_2: { name: 'Better machines', line: 'Any room can be made better a second time.', days: 5, rank: 3 },
  home_3: { name: 'Hot engines', line: 'Each person in a Generator makes 2 more power.', days: 6, more: { generator_hall: 2 } },
  home_4: { name: 'Bunk beds', line: 'Homes hold 2 more in each bay.', days: 10, more: { residences: 2 } },
  record: { name: 'The Origin Record', line: 'Read the pages from the Scar. It is one of the three endings.', days: 20, pages: 2 },
};
for (const [id, r] of Object.entries(RESEARCH)) r.id = id;

export const getResearch = (id) => RESEARCH[id] || null;
