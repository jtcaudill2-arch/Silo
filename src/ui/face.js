import { facePortrait } from '../render/portraits.js';

/**
 * A citizen's face as a canvas of its own. facePortrait() hands out one cached
 * canvas per person, and a node can only be in one place: a face on the card
 * would vanish from the roster behind it.
 */
export function face(c, state, cls = '') {
  const src = facePortrait(c, 32, state);
  const out = document.createElement('canvas');
  out.width = src.width;
  out.height = src.height;
  out.getContext('2d').drawImage(src, 0, 0);
  out.className = `face${cls ? ` ${cls}` : ''}`;
  out.setAttribute('aria-hidden', 'true');
  return out;
}

export default face;
