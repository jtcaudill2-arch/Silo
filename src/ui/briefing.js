/**
 * briefing.js — a document the player reads with the clock stopped: one screen
 * for a new silo, or the last mayor's note from Settings. Both live in
 * data/briefing.js.
 */

import { el, button } from './dom.js';
import { BRIEFING, PREDECESSOR } from '../data/briefing.js';
import { face } from './goalsView.js';

const FACES = 7; // as many as a phone fits on one line

/**
 * Show the handover. Resolves when the player finishes or skips it.
 * @param {object} opts
 * @param {object[]} [opts.sections] which document to show; the full note by
 *        default, so the Settings entry needs to know nothing about this.
 * @param {object[]} [opts.people] citizens whose faces go under the heading
 * @param {function} [opts.onDone] called once, whichever way it ends.
 */
export function showBriefing({ sections = BRIEFING, people = [], onDone } = {}) {
  const PAGES = sections.length ? sections : BRIEFING;
  return new Promise((resolve) => {
    // document.body, not #modal-root: that is a stacking context at z 60, and
    // this has to sit above the toasts at 70.
    const root = document.body;
    let page = 0;

    const scrim = el('div.modal-scrim', { style: { pointerEvents: 'auto' } });
    const body = el('div.report-body');
    const eyebrow = el('div.report-eyebrow');
    const title = el('div.report-title');
    const headline = el('div.report-headline');

    const backBtn = button('Back', { class: 'ghost', onclick: () => go(page - 1) });
    const nextBtn = button('Next', { class: 'primary', onclick: () => go(page + 1) });
    const skipBtn = button('Skip', { class: 'ghost', onclick: () => finish() });

    const panel = el(
      'div.report.briefing' + (PAGES.length > 1 ? '' : '.opening'),
      el('div.report-head', eyebrow, title, headline),
      body,
      el('div.report-foot', PAGES.length > 1 ? [skipBtn, backBtn] : null, nextBtn)
    );
    const wrap = el('div.report-wrap', scrim, panel);
    root.appendChild(wrap);

    go(0);

    function go(n) {
      if (n < 0) return;
      if (n >= PAGES.length) return finish();
      page = n;
      const section = PAGES[page];

      eyebrow.textContent =
        section.eyebrow || `Handover · ${PREDECESSOR.name} · ${page + 1} of ${PAGES.length}`;
      title.textContent = section.heading;
      headline.textContent = `${PREDECESSOR.title}, ${PREDECESSOR.years}`;
      headline.hidden = page !== 0 || !!section.eyebrow;

      body.replaceChildren();
      if (people.length) body.appendChild(el('div.briefing-faces', people.slice(0, FACES).map((c) => face(c, 48))));
      for (const para of section.body) body.appendChild(el('div.briefing-para', para));
      if (PAGES.length > 1) {
        body.appendChild(
          el('div.briefing-dots', ...PAGES.map((_, i) => el('i' + (i === page ? '.on' : ''))))
        );
      }

      backBtn.disabled = page === 0;
      nextBtn.textContent = page < PAGES.length - 1 ? 'Next' : 'Take the desk';
      body.scrollTop = 0;
      nextBtn.focus();
    }

    function finish() {
      wrap.remove();
      document.removeEventListener('keydown', onKey);
      onDone?.();
      resolve();
    }

    const onKey = (e) => {
      if (e.key === 'Escape') finish();
      else if (e.key === 'ArrowRight') go(page + 1);
      else if (e.key === 'ArrowLeft') go(page - 1);
    };
    document.addEventListener('keydown', onKey);
  });
}

export default showBriefing;
