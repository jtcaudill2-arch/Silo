/**
 * migrations.js: a silo saved by an older version, brought up to this one step
 * by step.
 *
 * With schema 28 the floors, the prices and the people of a silo are so
 * different that nothing was carried over: everybody began a new one. So there
 * are no steps from before OLDEST. Such a silo is never changed and never
 * played: core/save.js keeps it as it is, and hands it out as a file.
 *
 * Whoever changes what is saved adds one to SCHEMA_VERSION, and writes here what
 * that does to a silo of the version before: `28: (s) => { ... }` makes it 29. A
 * step is never changed once it is out: numbers the rules had are written down
 * in it, and nothing is imported from the game.
 */
import { SCHEMA_VERSION } from './schema.js';

/** The oldest silo that can still be played. */
export const OLDEST = 28;

/** From each version to the next. One that is not here had nothing to change. */
export const MIGRATIONS = {};

export const latestVersion = () => SCHEMA_VERSION;
