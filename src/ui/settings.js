/**
 * settings.js — the settings sheet: audio, motion, and the save.
 *
 * Export/import is plain JSON the player owns. A game with no server and no
 * account needs a way for somebody to move their silo between devices, or
 * keep it when they clear their browser storage, and a file is the only
 * honest answer to that.
 */

import { BAL } from '../config/balance.js';
import { TUTORIAL } from '../data/tutorial.js';
import * as audio from '../audio/audio.js';
import { exportSave, exportKept, importSave, saveGame, deleteSlot } from '../core/save.js';
import { el, button, row, sectionLabel, modal, toast } from './dom.js';

export function openSettings(store, game, shell) {
  let handle = null;
  const rerender = () => {
    handle?.close();
    handle = show();
  };

  function show() {
    const s = store.state;
    const body = el('div');

    // ---- audio ------------------------------------------------------------
    body.appendChild(sectionLabel('Sound'));
    body.appendChild(
      toggleRow('Audio', s.settings.muted === false, 'A low hum, the machinery, and a short sound when something happens. On an iPhone the silent switch turns it off too.', async () => {
        const next = s.settings.muted !== false ? false : true;
        if (!next) await audio.start();
        audio.setMuted(next);
        store.dispatch({ type: 'SETTING_SET', settings: { muted: next } });
        if (!next) audio.play('confirm');
        rerender();
      })
    );
    if (s.settings.muted === false) {
      body.appendChild(
        el(
          'div.pad',
          el('div.vital',
            el('span.vital-k', 'Volume'),
            el('input.slider', {
              type: 'range', min: '0', max: '100',
              value: String(Math.round((s.settings.volume ?? 0.6) * 100)),
              oninput: (e) => {
                const v = Number(e.target.value) / 100;
                audio.setVolume(v);
                store.dispatch({ type: 'SETTING_SET', settings: { volume: v } });
              },
            }),
          )
        )
      );
    }

    // ---- motion & accessibility -------------------------------------------
    body.appendChild(sectionLabel('Display'));
    body.appendChild(
      toggleRow('Reduced motion', !!s.settings.reducedMotion, 'No flicker, no gliding camera, no moving panels. Starts the way your phone is set.', () => {
        const next = !s.settings.reducedMotion;
        store.dispatch({ type: 'SETTING_SET', settings: { reducedMotion: next } });
        document.body.classList.toggle('reduced-motion', next);
        rerender();
      })
    );
    body.appendChild(
      toggleRow('Larger text', !!s.settings.largeText, 'One size up for every sentence in the panels.', () => {
        const next = !s.settings.largeText;
        store.dispatch({ type: 'SETTING_SET', settings: { largeText: next } });
        document.documentElement.classList.toggle('large-text', next);
        rerender();
      })
    );

    // ---- the save ----------------------------------------------------------
    body.appendChild(sectionLabel('This silo'));
    body.appendChild(
      row({
        title: `${s.meta.siloName}, day ${s.clock.day}`,
        sub:
          `${s.citizenIds.length} residents · ${s.stats.deaths} dead · ` +
          `${Math.round(s.meta.playedMs / 60000)} minutes played`,
      })
    );

    body.appendChild(
      el(
        'div.settings-actions',
        button('Save now', {
          onclick: async () => {
            await saveGame(store.state);
            toast('Saved.');
          },
        }),
        button('Export to a file', {
          onclick: () => downloadSave(exportSave(store.state), store.state.clock.day),
        }),
        button('Import a file', {
          onclick: () => uploadSave(store, game, shell, handle),
        })
      )
    );

    body.appendChild(
      el(
        'div.note',
        'The game saves itself on this phone and nowhere else. An exported file is the only ' +
          'copy that survives clearing your browser.'
      )
    );

    // ---- the handover ------------------------------------------------------
    // Both halves of the teaching are reopenable, because both of them are
    // shown once, at the worst possible moment, to somebody who has not yet
    // seen a silo. The note was already here; the guide was not, and it is the
    // half that points at real controls.
    body.appendChild(sectionLabel('The handover'));
    body.appendChild(
      el(
        'div.pad',
        button('Read the old mayor’s note', {
          class: 'wide',
          onclick: async () => {
            handle?.close();
            const resume = store.state.settings.speed ?? 1;
            shell.setSpeed(0);
            const { showBriefing } = await import('./briefing.js');
            await showBriefing();
            shell.setSpeed(resume || 1);
          },
        }),
        button('Run the guide again', {
          class: 'wide',
          onclick: () => {
            // Closed first: the guide hides itself behind any modal scrim, and
            // this sheet is one.
            handle?.close();
            shell.onReplayGuide?.();
          },
        })
      )
    );
    body.appendChild(
      el(
        'div.note',
        'The note is what the last mayor learned the hard way. ' +
          `The guide is ${TUTORIAL.length} steps on the real controls.`
      )
    );

    // ---- start over --------------------------------------------------------
    body.appendChild(sectionLabel('Start over'));
    body.appendChild(
      el(
        'div.pad',
        button('Start a new silo', {
          class: 'danger wide',
          onclick: () => confirmNewGame(store, shell, handle),
        })
      )
    );

    // ---- about -------------------------------------------------------------
    body.appendChild(sectionLabel('About'));
    body.appendChild(
      el(
        'div.note',
        `Deepwater. ${BAL.silo.totalFloors} levels, and a sky that kills in under an hour. ` +
          'Runs entirely on your device: no network, no account, no ads.'
      )
    );

    return modal({
      title: 'Settings',
      body,
      actions: [button('Close', { onclick: () => handle?.close() })],
    });
  }

  handle = show();
  return handle;
}

function toggleRow(label, on, desc, onclick) {
  return el(
    'button.policy' + (on ? '.active' : ''),
    { type: 'button', role: 'switch', 'aria-checked': String(on), onclick },
    el('div.switch', { 'aria-hidden': 'true' }),
    el('div.policy-main', el('div.policy-name', label), el('div.policy-desc', desc))
  );
}

/** A save this version could not open, taken away as a file. */
export async function saveKept(record) {
  downloadSave(await exportKept(record), record.summary?.day ?? 0);
}

function downloadSave(text, day) {
  const blob = new Blob([text], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `deepwater-day${day}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
  toast('Save exported.');
}

function uploadSave(store, game, shell, parent) {
  const input = el('input', {
    type: 'file',
    accept: 'application/json,.json',
    onchange: async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      try {
        const text = await file.text();
        const state = importSave(text);
        shell.onLeaving?.();
        await saveGame(state, 0);
        parent?.close();
        toast('Imported. Reloading…');
        setTimeout(() => location.reload(), 500);
      } catch (err) {
        console.error('[save] import failed:', err);
        toast(err.message, 'bad');
      }
    },
  });
  input.style.display = 'none';
  document.body.appendChild(input);
  input.click();
  setTimeout(() => input.remove(), 60000);
}

function confirmNewGame(store, shell, parent) {
  const s = store.state;
  const h = modal({
    title: 'Abandon Silo 12?',
    body: el(
      'div',
      el(
        'div.note',
        `${s.citizenIds.length} people live here. ${s.stats.deaths} have died under your administration. ` +
          'None of that survives this.'
      ),
      el('div.note.warn', 'Export first if you want to keep it. This cannot be undone.')
    ),
    actions: [
      button('Cancel', { onclick: () => h.close() }),
      button('Begin again', {
        class: 'danger',
        onclick: async () => {
          shell.onLeaving?.(); // or the way out writes the old silo back
          await deleteSlot(0);
          h.close();
          parent?.close();
          location.reload();
        },
      }),
    ],
  });
}

export default openSettings;
