/** opening.mjs — through the dark and up to the desk, for anything that drives a new silo in a browser. */

/** Reads what the opening says on the way. `press` is page.click or page.tap. */
export async function takeTheDesk(page, press = (sel) => page.click(sel)) {
  await page.waitForSelector('.cold-open', { timeout: 10000 });
  await page.waitForSelector('.cold-go.in', { timeout: 10000 }); // the last line has been said
  const said = await page.evaluate(() => ({
    lines: [...document.querySelectorAll('.cold-lines p')].map((p) => p.textContent),
    button: document.querySelector('.cold-go').textContent,
    dark: window.DEEPWATER.renderer.blackout?.size === 0,
    speed: window.DEEPWATER.store.state.settings.speed,
    cycle: window.DEEPWATER.store.state.clock.cycle,
  }));
  await press('.cold-go');
  await page.waitForFunction(() => window.DEEPWATER.renderer.blackout === null && document.querySelector('.cold-open:not(.thrown) .cold-go.in'), null, { timeout: 10000 });
  said.heading = await page.textContent('.cold-lines h1');
  await page.waitForTimeout(500); // two taps any closer together count as one (ui/twice.js)
  await press('.cold-go');
  await page.waitForSelector('.cold-open', { state: 'detached', timeout: 5000 });
  return said;
}
