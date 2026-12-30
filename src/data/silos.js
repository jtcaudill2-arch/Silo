/**
 * silos.js: the other silos, in the order a Radio Room reaches them.
 *
 *   mayor     who runs it
 *   people    how many live there; `mood` how they feel about it
 *   kind      'many' or 'tough': their guards, and whoever they send to your Gate
 *   guard     how strong the guards at their door are. It never grows, so that you can see that you do
 *   treasure  what they have (data/treasures.js)
 *   raids     they send people to yours: 1 from the beginning, 2 later, 3 last. Any other does once you have robbed it
 *   sends     who they send
 *   shows     the silos you hear of after beating them
 *   liking    how they feel about you at the start, from -100 to 100
 *   line      what they are like; `after` what they say once you have beaten them, and `ours` once the whole silo is yours
 */
export const SILOS = [
  { id: 6, name: 'Selby', mayor: 'Anne Fole', people: 180, mood: 'Happy', kind: 'many', guard: 95, treasure: 'orchard', sends: 'watchmen', shows: [14, 10], liking: 15, line: 'More food than they can eat, and no idea how to be suspicious.', after: 'You could have asked.', ours: 'There is soup on. Nobody told us it would be today.' },
  { id: 17, name: 'Hollis', mayor: 'two rival mayors', people: 240, mood: 'Unhappy', kind: 'many', guard: 45, treasure: 'rifles', raids: 1, sends: 'scrappers', shows: [4, 18], liking: -30, line: 'At war with itself on nine levels. The hungry half comes to your Gate.', after: 'Each mayor says the other one left the door open.', ours: 'We agree on one thing now. It is you.' },
  { id: 4, name: 'Brackwater', mayor: 'Tomas Rhee', people: 120, mood: 'Unhappy', kind: 'many', guard: 55, treasure: 'pool', sends: 'watchmen', shows: [6, 19], liking: 0, line: 'Their lower levels are flooding. They will beg before they will ask.', after: 'Mind the water on your way out.', ours: 'If you can stop the water, the keys are yours.' },
  { id: 18, name: 'Quill', mayor: 'Adaeze Ruun', people: 90, mood: 'Fine', kind: 'many', guard: 70, treasure: 'laboratory', sends: 'watchmen', shows: [8, 3], liking: 10, line: 'Scientists. They have a question about almost everything.', after: 'Please keep the lens dry.', ours: 'We have some questions. About four hundred.' },
  { id: 19, name: 'Ferrous', mayor: 'Foreman Karst', people: 210, mood: 'Fine', kind: 'tough', guard: 90, treasure: 'heavy', sends: 'garrison', shows: [15, 11], liking: 0, line: 'All the metal you could want, from people who know it.', after: 'It took us eleven years to make.', ours: 'The work goes on. Tell us what to make.' },
  { id: 8, name: 'Verrick', mayor: 'Cass Verrick', people: 130, mood: 'Fine', kind: 'tough', guard: 80, treasure: 'station', raids: 1, sends: 'slag_crews', shows: [], liking: -20, line: 'Sells your secrets to whoever is paying, then sells you theirs.', after: 'I would have sold it to you.', ours: 'Everybody has a price. You never asked mine.' },
  { id: 2, name: 'Meridian', mayor: 'Osric Vane', people: 260, mood: 'Unhappy', kind: 'many', guard: 160, treasure: 'page_1', sends: 'watchmen', shows: [], liking: 5, line: 'Will promise anything to anyone. Nothing written down is binding.', after: 'You will hear from us. I promise.', ours: 'I always said you were the right ones.' },
  { id: 11, name: 'Ninefold', mayor: 'the Council of Nine', people: 190, mood: 'Happy', kind: 'tough', guard: 165, treasure: 'page_2', sends: 'garrison', shows: [], liking: 0, line: 'Takes nine days to decide, and then keeps its word forever.', after: 'We voted on it. Five to four, you are forgiven.', ours: 'We have voted. All nine, for once.' },
  { id: 10, name: 'Tallow', mayor: 'Elder Bram Oss', people: 160, mood: 'Unhappy', kind: 'many', guard: 140, treasure: 'bags', raids: 2, sends: 'scrappers', shows: [], liking: -25, line: 'They say the surface is a test, and send people up to take it.', after: 'Then you needed them more.', ours: 'So this was the test.' },
  { id: 3, name: 'Kelvin', mayor: 'Ilse Corran', people: 110, mood: 'Happy', kind: 'many', guard: 150, treasure: 'magnetic', sends: 'watchmen', shows: [], liking: 5, line: 'Clever people, and a little too relaxed about it.', after: 'Was today the day we lock the door?', ours: 'So that is what the lock was for.' },
  { id: 14, name: 'Drift', mayor: 'Yeva Sant', people: 60, mood: 'Happy', kind: 'many', guard: 110, treasure: 'dogs', sends: 'watchmen', shows: [], liking: 10, line: 'They left their silo and live in the ruins around it.', after: 'They chose to go with you. That is all right.', ours: 'Come in. There was never much of a door.' },
  { id: 15, name: 'Pell', mayor: 'Colonel Idris Han', people: 300, mood: 'Fine', kind: 'tough', guard: 180, treasure: 'plate', sends: 'garrison', shows: [], liking: -10, line: 'Soldiers. Fair, proud, and not interested in you until you win something.', after: 'Well done. Do not come again.', ours: 'Well led. Now keep them safe.' },
  { id: 16, name: 'Gallow Deep', mayor: 'Warden Sile Mott', people: 280, mood: 'Unhappy', kind: 'tough', guard: 190, treasure: 'autoguns', raids: 2, sends: 'slag_crews', shows: [], liking: -35, line: 'Everybody who was ever turned away ended up there, and they have not forgotten.', after: 'Some of them were glad to see you.', ours: 'They opened the door for you. I only had the key.' },
  { id: 9, name: 'The Registry', mayor: 'the Custodian', people: 150, mood: 'Fine', kind: 'tough', guard: 175, treasure: 'page_3', sends: 'garrison', shows: [], liking: 0, line: 'Keeps the rules, and the books the rules are written in.', after: 'It is written down.', ours: 'It is in the book now, under your name.' },
  { id: 5, name: 'The Anvil', mayor: 'Marshal Guro Sayen', people: 340, mood: 'Unhappy', kind: 'tough', guard: 215, treasure: 'blast', raids: 3, sends: 'warband', shows: [], liking: -40, line: 'Raids openly, and keeps a list of who has not paid yet.', after: 'Now I know your name.', ours: 'I have crossed your name off my list.' },
];

const BY_ID = Object.fromEntries(SILOS.map((s) => [s.id, s]));
export const getSilo = (id) => BY_ID[id] || null;
/** Its name in the middle of a sentence. */
export const theSilo = (id) => BY_ID[id].name.replace(/^The /, 'the ');
