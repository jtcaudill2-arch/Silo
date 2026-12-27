/** colour.js - mixing and fading colours. */
export function withAlpha(colour, a) {
  const { r, g, b } = parseColour(colour);
  return `rgba(${r},${g},${b},${a})`;
}

/** The three channels of any colour this module can read. */
export function channels(colour) {
  const { r, g, b } = parseColour(colour);
  return [r, g, b];
}

export function mix(a, b, t) {
  const A = parseColour(a);
  const B = parseColour(b);
  const r = Math.round(A.r + (B.r - A.r) * t);
  const g = Math.round(A.g + (B.g - A.g) * t);
  const bl = Math.round(A.b + (B.b - A.b) * t);
  return `rgb(${r},${g},${bl})`;
}

const colourCache = new Map();

/**
 * Reads #rgb, #rrggbb and rgb()/rgba(), so a colour this file made can be mixed again.
 */
function parseColour(colour) {
  const key = String(colour);
  const hit = colourCache.get(key);
  if (hit) return hit;

  const s = key.trim();
  const fn = /^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)/i.exec(s);
  let v;
  if (fn) {
    v = { r: Math.round(+fn[1]), g: Math.round(+fn[2]), b: Math.round(+fn[3]) };
  } else {
    let h = s.replace('#', '');
    if (h.length === 3) h = h.split('').map((c) => c + c).join('');
    v = {
      r: parseInt(h.slice(0, 2), 16) || 0,
      g: parseInt(h.slice(2, 4), 16) || 0,
      b: parseInt(h.slice(4, 6), 16) || 0,
    };
  }
  colourCache.set(key, v);
  return v;
}
