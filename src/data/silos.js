/**
 * silos.js: the other silos, in the order a Radio Room reaches them.
 *
 *   has, wants  what they swap: they give `has` for `wants`
 *   liking      how they feel about you at the start, from -100 to 100
 *   strength    what stands at their door
 *   raids       they send people to yours: 1 from the beginning, 2 later, 3 last
 *   sends       who they send
 */
export const SILOS = [
  { id: 6, name: 'Selby', mayor: 'Anne Fole', has: 'food', wants: 'scrap', liking: 15, strength: 60, line: 'More food than they can eat, and no idea how to be suspicious.' },
  { id: 17, name: 'Hollis', mayor: 'two rival mayors', has: 'scrap', wants: 'food', liking: -30, strength: 110, raids: 1, sends: 'scrappers', line: 'At war with itself on nine floors. The hungry half comes to your door.' },
  { id: 4, name: 'Brackwater', mayor: 'Tomas Rhee', has: 'water', wants: 'medicine', liking: 0, strength: 70, line: 'Their lower floors are flooding. They will beg before they will ask.' },
  { id: 18, name: 'Quill', mayor: 'Adaeze Ruun', has: 'medicine', wants: 'food', liking: 10, strength: 80, line: 'Scientists. They pay in medicine for almost anything.' },
  { id: 19, name: 'Ferrous', mayor: 'Foreman Karst', has: 'scrap', wants: 'water', liking: 0, strength: 140, line: 'All the metal you could want, from people who know it.' },
  { id: 8, name: 'Verrick', mayor: 'Cass Verrick', has: 'medicine', wants: 'scrap', liking: -20, strength: 110, raids: 1, sends: 'dust_runners', line: 'Sells your secrets to whoever is paying, then sells you theirs.' },
  { id: 2, name: 'Meridian', mayor: 'Osric Vane', has: 'scrap', wants: 'medicine', liking: 5, strength: 120, line: 'Will trade anything with anyone. Nothing written down is binding.' },
  { id: 11, name: 'Ninefold', mayor: 'the Council of Nine', has: 'water', wants: 'food', liking: 0, strength: 130, line: 'Takes nine days to decide, and then keeps its word for ever.' },
  { id: 10, name: 'Tallow', mayor: 'Elder Bram Oss', has: 'food', wants: 'medicine', liking: -25, strength: 100, raids: 2, sends: 'scrappers', line: 'They say the surface is a test, and send people up to take it.' },
  { id: 3, name: 'Kelvin', mayor: 'Ilse Corran', has: 'medicine', wants: 'water', liking: 5, strength: 110, line: 'Clever people, and a little too relaxed about it.' },
  { id: 14, name: 'Drift', mayor: 'Yeva Sant', has: 'scrap', wants: 'water', liking: 10, strength: 90, line: 'They left their silo and live in the ruins round it.' },
  { id: 15, name: 'Pell', mayor: 'Colonel Idris Han', has: 'scrap', wants: 'food', liking: -10, strength: 190, line: 'Soldiers. Fair, proud, and not interested in you until you win something.' },
  { id: 16, name: 'Gallow Deep', mayor: 'Warden Sile Mott', has: 'food', wants: 'scrap', liking: -35, strength: 180, raids: 2, sends: 'slag_crews', line: 'They buy people. Everybody you ever turned away ended up here.' },
  { id: 9, name: 'The Registry', mayor: 'the Custodian', has: 'medicine', wants: 'scrap', liking: 0, strength: 160, line: 'Keeps the rules, and the books the rules are written in.' },
  { id: 5, name: 'The Anvil', mayor: 'Marshal Guro Sayen', has: 'scrap', wants: 'food', liking: -40, strength: 230, raids: 3, sends: 'warband', line: 'Raids openly, and keeps a list of who has not paid yet.' },
];

const BY_ID = Object.fromEntries(SILOS.map((s) => [s.id, s]));
export const getSilo = (id) => BY_ID[id] || null;
