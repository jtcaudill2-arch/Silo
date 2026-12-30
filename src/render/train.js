/**
 * train.js: when there is a train at the Station, and where it is. Nothing here
 * draws: places.js does that, and crowd.js lets people off by the same times.
 *
 * It runs on the seconds people live by (crowd.now), so that it stands still
 * when they do. One that brings somebody stops and lets them off. When nobody
 * comes, one goes through now and then all the same, without stopping.
 */
/** Off it: so many seconds after it is heard of its doors open, and then one after another, by these doors, onto a platform this high. */
export const TRAIN = { opens: 5.6, apart: 0.55, doors: [231, 262, 293, 322] };
const LONG = 150, STANDS = 209, FROM = 16.4, TO = 367.6; // how long it is, where its left end stands, and from one tunnel to the other
const HUM = 1.9, BRAKES = 3.5, WAITS = 2.2, LEAVES = 3.3; // seconds: its lamps in the tunnel first, then slowing down, how long after the last of them is off, and speeding up
const EVERY = 80, FIRST = 52, THROUGH = 4.6; // seconds from one that only passes to the next, how far along that is when a silo is opened, and how long it takes
const start = FROM - LONG, way = STANDS - start;

/** Seconds until one that is only passing has gone, counted from when it is first heard. 0 if there is none. */
const passing = (now) => { const u = (now + FIRST) % EVERY; return u < HUM + THROUGH ? HUM + THROUGH - u : 0; };
/** When one that brings somebody is heard of, if they set off now: not while another is in the way. */
export const nextIn = (now) => now + passing(now);

/**
 * Where it is now: {x: its left end, v: how fast, as a share of its quickest,
 * hum: 0..1 how near it is while only its lamps are seen, brakes, stands}, or null.
 * `train` is {at, count} from crowd.js, for one that brings somebody.
 */
export function trainAt(now, train) {
  const u = train ? now - train.at : -1, off = train ? TRAIN.opens + train.count * TRAIN.apart + WAITS : 0;
  if (u >= 0 && u < off + LEAVES) {
    if (u < HUM) return { x: start, v: 1, hum: u / HUM };
    if (u < HUM + BRAKES) { const k = 1 - (u - HUM) / BRAKES; return { x: STANDS - way * k * k, v: k, brakes: k > 0.02 && k < 0.7 }; }
    if (u < off) return { x: STANDS, v: 0, stands: true, open: u > TRAIN.opens - 0.2 && u < off - 0.8 };
    const k = (u - off) / LEAVES; return { x: STANDS + (TO - STANDS) * k * k, v: k };
  }
  const left = passing(now), p = HUM + THROUGH - left;
  if (!left || (train && u - p < off + LEAVES + EVERY / 8)) return null; // not on the heels of the other
  if (p < HUM) return { x: start, v: 1, hum: p / HUM };
  const k = (p - HUM) / THROUGH, slow = k + 0.075 * Math.sin(k * Math.PI * 2); // a little slower past the platform
  return { x: start + (TO - start) * slow, v: 0.8 };
}
export const TUNNELS = [FROM, TO];
