/**
 * neighbours.js — which rooms are worth standing next to which.
 *
 * `both` pairs help each other. `helps` pairs only help the room named second.
 * `why` finishes the sentence "Beside the X: ..." on the room card.
 */

export const NEIGHBOURS = [
  { a: 'water_reclaimer', b: 'hydroponics', both: true, why: 'short pipes' },
  { a: 'water_reclaimer', b: 'protein_vats', both: true, why: 'short pipes' },
  { a: 'air_filtration', b: 'hydroponics', both: true, why: 'plants clean the air' },
  { a: 'hydroponics', b: 'cafeteria', both: true, why: 'fresh food' },
  { a: 'cafeteria', b: 'residences', both: true, why: 'a short walk to supper' },
  { a: 'generator_hall', b: 'recycling', both: true, why: 'scrap oil for the engines' },
  { a: 'recycling', b: 'workshop', both: true, why: 'sorted parts by the door' },
  { a: 'workshop', b: 'maintenance_bay', both: true, why: 'shared tools' },
  { a: 'workshop', b: 'foundry', both: true, why: 'hot metal next door' },
  { a: 'foundry', b: 'munitions', both: true, why: 'casings straight off the line' },
  { a: 'foundry', b: 'deep_mine', both: true, why: 'ore by the cart' },
  { a: 'reactor', b: 'heat_exchange', both: true, why: 'short cooling loop' },
  { a: 'deep_mine', b: 'heat_exchange', both: true, why: 'ore by the cart' },
  { a: 'laboratory', b: 'archive', both: true, why: 'the answers are next door' },
  { a: 'laboratory', b: 'chem_lab', both: true, why: 'shared benches' },
  { a: 'chem_lab', b: 'clinic', both: true, why: 'fresh medicine' },
  { a: 'armory', b: 'training_yard', both: true, why: 'rifles to hand' },
  { a: 'munitions', b: 'armory', both: true, why: 'rounds to hand' },
  { a: 'holding_cells', b: 'sheriffs_office', both: false, why: 'cells next door' },

  // Loud things beside beds. Only the beds mind.
  { a: 'generator_hall', b: 'residences', both: false, bad: true, why: 'too loud to sleep' },
  { a: 'foundry', b: 'residences', both: false, bad: true, why: 'too loud to sleep' },
  { a: 'munitions', b: 'residences', both: false, bad: true, why: 'too loud to sleep' },
];

export default NEIGHBOURS;
