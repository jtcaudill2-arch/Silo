/** nav.js: the five buttons along the bottom, and what each one opens. */
import { openSheet, closeSheets, sheetOpen } from './kit.js';
import { ui } from './ctx.js';

const PANELS = new Map(); // id -> {build(sheet, opts), onClose}

/** build(sheet, opts) gives the nodes. `opts` stays with the sheet while it is open. */
export const registerPanel = (id, build, more = {}) => PANELS.set(id, { build, ...more });

export function openPanel(id, opts = {}) {
  const p = PANELS.get(id);
  if (!p) return null;
  closeSheets(true);
  ui.renderer?.point(null);
  return openSheet(id, (sheet) => p.build(sheet, opts), { full: true, label: p.label || id });
}

export const BUTTONS = [
  { id: 'silo', name: 'Silo', icon: 'levels' },
  { id: 'people', name: 'People', icon: 'population' },
  { id: 'squads', name: 'Squads', icon: 'squad' },
  { id: 'research', name: 'Research', icon: 'research' },
  { id: 'world', name: 'World', icon: 'world' },
];
export const panelOpen = () => BUTTONS.find((b) => sheetOpen(b.id))?.id || 'silo';
