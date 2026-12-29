import { facePortrait } from '../render/portraits.js';

/** How big each kind of face is shown, in CSS pixels; the stylesheet sets the size, this the sharpness. */
const SIZE = { 'portrait-sm': 48, 'berth-face': 60 };

/** Somebody's face, as a canvas of its own. */
export function face(c, state, cls = '') {
  const out = facePortrait(c, SIZE[cls.split(' ')[0]] || 104, state);
  out.className = `face${cls ? ` ${cls}` : ''}`;
  out.setAttribute('aria-hidden', 'true');
  return out;
}
