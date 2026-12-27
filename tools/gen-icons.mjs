#!/usr/bin/env node
/**
 * gen-icons.mjs - the picture on the phone's home screen.
 *
 * A round-shouldered silo standing in deep water, seen from outside: the hatch
 * above the surface, one warm lit window in the shape of a drop, and the dark
 * levels going down under it. Drawn here as SVG and photographed with the
 * Chromium that is already installed (see chromium.mjs), so there is one
 * drawing and no image library.
 *
 *   node tools/gen-icons.mjs            write the PNGs into assets/
 *   node tools/gen-icons.mjs --out=dir  write them somewhere else, to look at
 */
import { chromium } from 'playwright';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { browserPath } from './chromium.mjs';

const ROOT = join(fileURLToPath(new URL('.', import.meta.url)), '..');
const OUT = process.argv.find((a) => a.startsWith('--out='))?.slice(6) || join(ROOT, 'assets');
const INK = '#2b1a24';

/** The surface of the water, from edge to edge and well past both. */
const SURFACE = `M-272 158${'q33-30 66 0t66 0'.repeat(8)}`;
const SILO = 'M118 900V176A92 92 0 0 1 210 84H302A92 92 0 0 1 394 176V900Z';
const DROP = 'M256 170C280 218 332 254 332 310A76 74 0 0 1 180 310C180 254 232 218 256 170Z';

const DEFS = `
  <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#ffe7a8"/><stop offset=".5" stop-color="#ffc764"/><stop offset="1" stop-color="#f29a3f"/></linearGradient>
  <linearGradient id="deep" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#3dbcad"/><stop offset=".3" stop-color="#1f8589"/><stop offset=".72" stop-color="#1b4867"/><stop offset="1" stop-color="#232443"/></linearGradient>
  <linearGradient id="hull" x1="0" y1="0" x2="1" y2="0"><stop stop-color="#ffb676"/><stop offset=".42" stop-color="#e67a35"/><stop offset="1" stop-color="#a3432c"/></linearGradient>
  <linearGradient id="under" gradientUnits="userSpaceOnUse" x1="0" y1="320" x2="0" y2="512"><stop stop-color="#1b4867" stop-opacity="0"/><stop offset="1" stop-color="#232443" stop-opacity=".86"/></linearGradient>
  <radialGradient id="glow"><stop stop-color="#ffd873" stop-opacity=".95"/><stop offset=".45" stop-color="#ffc04f" stop-opacity=".55"/><stop offset="1" stop-color="#ffc04f" stop-opacity="0"/></radialGradient>
  <radialGradient id="lamp" cx=".42" cy=".62" r=".62"><stop stop-color="#fffdf0"/><stop offset=".45" stop-color="#ffe88c"/><stop offset="1" stop-color="#fbb23c"/></radialGradient>
  <clipPath id="body"><path d="${SILO}"/></clipPath>`;

/** A level nobody has switched on yet: two dark rooms side by side. */
const dark = (y) => [[150, 98], [264, 98]].map(([x, w]) => `<rect x="${x}" y="${y}" width="${w}" height="46" rx="12" fill="#1a1c38" stroke="${INK}" stroke-width="12"/><path d="M${x + 18} ${y + 14}h22" stroke="#6fa3b4" stroke-width="7" stroke-linecap="round" opacity=".7"/>`).join('');

/** `k` is how much of the square the picture takes: the round masks of some phones cut the corners off. */
const drawing = (k) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="100%" height="100%"><defs>${DEFS}</defs>
<g transform="translate(256 256) scale(${k}) translate(-256 -256)">
  <rect x="-272" y="-272" width="1056" height="480" fill="#ffe7a8"/>
  <rect x="-272" y="0" width="1056" height="190" fill="url(#sky)"/>
  <path d="${SURFACE}V900H-272Z" fill="#232443"/>
  <path d="${SURFACE}V512H-272Z" fill="url(#deep)"/>
  <path d="${SURFACE}" fill="none" stroke="${INK}" stroke-width="26"/><path d="${SURFACE}" fill="none" stroke="#d6f7ea" stroke-width="11"/>
  <path d="M322 100V30" stroke="${INK}" stroke-width="24"/><path d="M322 100V30" stroke="#a3b0b8" stroke-width="8"/>
  <circle cx="322" cy="26" r="15" fill="#e4553f" stroke="${INK}" stroke-width="13"/>
  <path d="M176 96A46 42 0 0 1 268 96Z" fill="#a3b0b8" stroke="${INK}" stroke-width="18" stroke-linejoin="round"/><path d="M196 80a26 22 0 0 1 16-14" fill="none" stroke="#f3f7f2" stroke-width="9" stroke-linecap="round"/>
  <path d="${SILO}" fill="url(#hull)"/>
  <g clip-path="url(#body)">
    <path d="M150 320V182A64 64 0 0 1 214 118H236" fill="none" stroke="#fffaf0" stroke-width="18" stroke-linecap="round" opacity=".8"/>
    ${[176, 236, 296].map((y) => `<circle cx="367" cy="${y + 4}" r="8" fill="${INK}" opacity=".6"/><circle cx="364" cy="${y}" r="6.5" fill="#ffd9ae"/>`).join('')}
    <rect x="100" y="320" width="312" height="700" fill="url(#under)"/>
  </g>
  <circle cx="256" cy="295" r="175" fill="url(#glow)" opacity=".8"/>
  <path d="M118 404H394M118 477H394M118 550H394" stroke="${INK}" stroke-width="13"/>
  ${dark(418)}${dark(491)}${dark(564)}
  <path d="${SILO}" fill="none" stroke="${INK}" stroke-width="20"/>
  <path d="${DROP}" fill="url(#lamp)" stroke="${INK}" stroke-width="20" stroke-linejoin="round"/>
  <path d="M256 190V380M186 302H326" stroke="${INK}" stroke-width="13"/>
  <path d="M204 324a46 46 0 0 0 24 34" fill="none" stroke="#fff" stroke-width="13" stroke-linecap="round" opacity=".95"/>
  <g fill="none" stroke="#a6ece0" stroke-width="9" opacity=".85"><circle cx="58" cy="318" r="18"/><circle cx="86" cy="256" r="9"/><circle cx="452" cy="372" r="21"/><circle cx="428" cy="304" r="10"/><circle cx="66" cy="420" r="11"/></g>
</g></svg>`;

const PICTURES = [['icon-192.png', 192, 1], ['icon-512.png', 512, 1], ['icon-maskable-512.png', 512, 0.8]];

const browser = await chromium.launch({ executablePath: browserPath(), args: ['--no-sandbox'] });
try {
  await mkdir(OUT, { recursive: true });
  for (const [name, size, k] of PICTURES) {
    const page = await browser.newPage({ viewport: { width: size, height: size } });
    await page.setContent(`<style>*{margin:0}svg{display:block}</style>${drawing(k)}`);
    await writeFile(join(OUT, name), await page.screenshot());
    await page.close();
    console.log(`gen-icons: ${name} (${size}x${size})`);
  }
} finally {
  await browser.close();
}
