/**
 * chromium.mjs: where the browser is, on whichever machine this is.
 *
 * One that is named wins; then whatever is in the folder browsers are kept in,
 * the newest first, because the build there is not always the one this version of
 * playwright would look for; then undefined, which leaves it to playwright.
 */
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

export function browserPath() {
  if (process.env.DEEPWATER_CHROMIUM) return process.env.DEEPWATER_CHROMIUM;
  const root = process.env.PLAYWRIGHT_BROWSERS_PATH || '/opt/pw-browsers';
  if (!existsSync(root)) return undefined;
  const builds = readdirSync(root).filter((n) => /^chromium-\d+$/.test(n)).sort((a, b) => b.slice(9) - a.slice(9));
  return [join(root, 'chromium'), ...builds.map((n) => join(root, n, 'chrome-linux', 'chrome'))].find((path) => existsSync(path));
}
