/** nav.js: the buttons along the bottom, and what each one opens. */
import { openSheet, closeSheets, sheetOpen } from './kit.js';

const PANELS = new Map(); // id -> {build(sheet, opts), label, full, through, onClose}

/** build(sheet, opts) gives the nodes. `opts` stays with the sheet while it is open. A panel fills the screen unless it says `full: false`; `through(floor, opts)` as in ui/kit.js. */
export const registerPanel = (id, build, more = {}) => PANELS.set(id, { build, ...more });

export function openPanel(id, opts = {}) {
  const p = PANELS.get(id);
  if (!p) return null;
  closeSheets(true);
  return openSheet(id, (sheet) => p.build(sheet, opts), { full: p.full ?? true, through: p.through && ((n) => p.through(n, opts)), onClose: p.onClose, label: p.label || id });
}

export const BUTTONS = [
  { id: 'silo', name: 'Silo', icon: 'levels' },
  { id: 'build', name: 'Build', icon: 'build' },
  { id: 'people', name: 'People', icon: 'population' },
  { id: 'squads', name: 'Squads', icon: 'squad' },
  { id: 'world', name: 'World', icon: 'world' },
];
export const panelOpen = () => BUTTONS.find((b) => sheetOpen(b.id))?.id || 'silo';
