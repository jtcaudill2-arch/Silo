/**
 * settings.js: sound, text, movement, and the silo as a file.
 *
 * There is no server and no account, so a file is the only way to carry a silo
 * to another phone, or to keep one safe when a browser is cleared out. Opened
 * from the title too, where there may be no silo yet to save or to give up.
 */
import { ui } from './ctx.js';
import { el, openSheet, head, act, label, note, emblem } from './kit.js';
import { toast } from './dom.js';
import { openToday } from './today.js';
import { people } from './words.js';
import * as audio from '../audio/audio.js';
import { saveGame, deleteSlot, exportSave, exportKept, importSave, beforeTheChange, exportBefore } from '../core/save.js';

let before = []; // the silo as it was before each time the rules changed: {version, day, people}
let said = {}; // what a row has to say for itself once it has been pressed

const set = (settings) => ui.store.dispatch({ type: 'SETTING_SET', settings });
/** Has anything happened in this silo yet? Behind the title there may be one nobody has asked for. */
const begun = () => ui.state.meta.playedMs > 0 || ui.state.clock.day > 1;

export function openSettings() {
  said = {};
  const sheet = openSheet('settings', build, { label: 'Settings', onClose: () => { before = []; } });
  beforeTheChange().then((b) => { before = b; sheet.refresh(); }).catch(() => {}); // no storage, so nothing kept in it
  return sheet;
}

function build(sheet) {
  const { settings: s, clock } = ui.state, on = !s.muted;
  // The page is only told of a change on the next frame of play, and behind the title there is none.
  const change = (settings) => { set(settings); sheet.refresh(); };
  const tell = (what, words) => { said[what] = words; sheet.refresh(); };
  return [
    head('Settings'),
    el('div.set-list',
      flip('Sound', on, async () => {
        const mute = !ui.state.settings.muted;
        if (!mute) await audio.start();
        audio.setMuted(mute);
        change({ muted: mute });
        if (!mute) audio.play('confirm');
      }, 'No sound? Check the silent switch.'),
      on ? el('label.set-row', el('span.set-name', 'Loudness'), el('input.set-slide', {
        type: 'range', min: '0', max: '100', value: String(Math.round((s.volume ?? 0.6) * 100)),
        oninput: (e) => { const volume = Number(e.target.value) / 100; audio.setVolume(volume); set({ volume }); },
        onchange: () => audio.play('confirm'),
      })) : null,
      flip('Bigger text', !!s.largeText, () => change({ largeText: !ui.state.settings.largeText })),
      flip('Less movement', !!s.reducedMotion, () => change({ reducedMotion: !ui.state.settings.reducedMotion }))),
    label('Your silo'),
    note('It only runs while you play. It saves by itself, on this phone and nowhere else.'),
    el('div.set-list',
      begun() ? [
        row('What happened', `Day ${clock.day}`, () => openToday()),
        row('Save now', said.save, async () => tell('save', await save())),
        row('Export to a file', said.file, () => { give(exportSave(ui.state), ui.state.clock.day); tell('file', 'Done'); }),
      ] : null,
      row('Import from a file', '', take),
      before.map(({ version, day }) => row('Export the silo from before a change', said[version] || `Day ${day}`, async () => { const text = await exportBefore(0, version); if (text) { give(text, `${day}-before`); tell(version, 'Done'); } }))),
    begun() ? act('Start again', { kind: 'plain', onclick: startAgain }) : null,
  ];
}

/** A line with a switch at the end of it. */
const flip = (name, on, onclick, line = '') => el('button.set-row', { type: 'button', role: 'switch', 'aria-checked': String(on), onclick },
  el('span.set-name', name, line && on ? el('small', line) : null), el(`span.switch${on ? '.on' : ''}`));

/** A line that opens or does something. */
const row = (name, said, onclick) => el('button.set-row', { type: 'button', onclick }, el('span.set-name', name), said ? el('span.set-said', said) : null, emblem('chevron', 16, 'set-go'));

async function save() {
  try { await saveGame(ui.state); audio.play('confirm'); return 'Saved'; } catch (err) { console.error('[save]', err); audio.play('cancel'); return 'It did not work'; }
}

// ------------------------------------------------------------ a silo as a file ---

/** A silo this version could not open, taken away as a file. The title offers this. */
export async function saveKept(record) {
  give(await exportKept(record), record.summary?.day ?? 0);
  toast('Your silo is in a file now.', 'good');
}

function give(text, day) {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const a = el('a', { href: url, download: `deepwater-day${day}.json` });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

function take() {
  const input = el('input', { type: 'file', accept: 'application/json,.json', hidden: true, onchange: async () => {
    const file = input.files?.[0];
    if (!file) return;
    try {
      const state = importSave(await file.text());
      ui.leaving?.(); // or the way out writes the old silo back
      await saveGame(state, 0);
      toast('That is your silo now. One moment.', 'good');
      setTimeout(() => location.reload(), 500);
    } catch (err) {
      console.error('[save] import failed:', err);
      toast(err.message, 'bad');
    }
  } });
  document.body.append(input);
  input.click();
  setTimeout(() => input.remove(), 60000);
}

// --------------------------------------------------------------- starting again ---

/** Asked twice: there is no way back. */
function startAgain() {
  let sure = false;
  openSheet('again', (sheet) => {
    const n = Object.keys(ui.state.people).length;
    return [
      sure ? head('Are you sure?', 'There is no way back after this.') : head('Start again?', `${n === 1 ? 'One person lives' : `${n} people live`} here. All of it will be gone.`),
      sure ? null : note('Export it to a file first if you want to keep it.'),
      // The one to be sure about is not where the finger already is.
      sure ? act('Yes, start again', { id: 'sure', kind: 'bad', onclick: leaveThem }) : act('Keep my silo', { id: 'keep', onclick: () => sheet.close() }),
      sure ? act('Keep my silo', { id: 'keep', kind: 'plain', onclick: () => sheet.close() }) : act('Start again', { id: 'again', kind: 'plain', onclick: () => { sure = true; sheet.refresh(); } }),
    ];
  }, { label: 'Start again' });
}

async function leaveThem() {
  ui.leaving?.(); // or the way out writes the old silo back
  await deleteSlot(0).catch((err) => console.error('[save] could not let go of it:', err));
  localStorage.setItem('deepwater:newgame', '1'); // the title starts with nothing to continue
  location.reload();
}

export default openSettings;
