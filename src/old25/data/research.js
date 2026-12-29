/** research.js: the fourteen things there were to find out, on three lines, and what each was worth. */
export const LINES = {
  dig: { steps: ['dig_1', 'dig_2', 'dig_3', 'dig_4'] },
  fight: { steps: ['fight_1', 'fight_2', 'fight_3', 'fight_4', 'fight_5'] },
  home: { steps: ['home_1', 'home_2', 'home_3', 'home_4', 'record'] },
};

export const RESEARCH = {
  dig_1: {},
  dig_2: {},
  dig_3: {},
  dig_4: {},
  fight_1: { guns: 2 },
  fight_2: {},
  fight_3: {},
  fight_4: {},
  fight_5: { guns: 3 },
  home_1: { more: { hydroponics: 3 } },
  home_2: { rank: 3 },
  home_3: { more: { generator_hall: 2 } },
  home_4: { more: { residences: 2 } },
  record: { pages: 2 },
};
for (const [id, r] of Object.entries(RESEARCH)) r.id = id;
