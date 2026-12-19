/** portrait.js — somebody's face, as an element that can be put in two places. */
import { facePortrait } from '../render/portraits.js';
import { el } from './dom.js';

/** The cached canvas is one node, so this stamps a copy of it. */
export function portraitEl(citizen, cls, state = null) {
  const src = facePortrait(citizen, 64, state);
  const c = document.createElement('canvas');
  c.width = src.width;
  c.height = src.height;
  const ctx = c.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(src, 0, 0);
  c.setAttribute('aria-hidden', 'true');
  return el(`span.${cls}`, c);
}

export default portraitEl;
