/**
 * settings.js: sound, text, movement, the name of the silo, and the silo as a file.
 *
 * There is no server and no account, so a file is the only way to carry a silo
 * to another phone, or to keep one safe when a browser is cleared out. Opened
 * from the title too, where there may be no silo yet to save or to give up.
 */
import { ui } from './ctx.js';
import { el, openSheet, head, act, label, note, emblem } from './kit.js';
import { toast } from './dom.js';
import { openToday } from './today.js';
import { siloName } from './siloName.js';
import { people } from './words.js';
import { keepNew, keepThis } from './homeScreen.js';
import * as audio from '../audio/audio.js';
import { saveGame, saveLast, deleteSlot, exportSave, exportKept, letKeptGo, importSave, beforeTheChange, leftBefore, exportBefore } from '../core/save.js';

let before = []; // silos from before the rules we play by now: {key, day, people, text}
let said = {}; // what a row has to say for itself once it has been pressed

const set = (settings) => ui.store.dispatch({ type: 'SETTING_SET', settings });
/** Has anything happened in this silo yet? Behind the title there may be one nobody has asked for. */
const begun = () => ui.state.meta.playedMs > 0 || ui.state.clock.day > 1;

export function openSettings() {
  said = {};
  const sheet = openSheet('settings', build, { label: 'Settings', onClose: () => { before = []; } });
  // The files are ready before they are asked for: a share sheet only opens straight from a tap.
  beforeTheChange().catch(() => leftBefore()).then((all) => Promise.all(all.map(async (b) => ({ ...b, text: await exportBefore(b.key) })))).then((all) => { before = all; sheet.refresh(); }).catch(() => {}); // no storage, so nothing kept in it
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
    begun() ? keepThis && note(keepThis) : keepNew && note(keepNew),
    el('div.set-list',
      begun() ? [
        el('label.set-row', el('span.set-name', 'Name'), siloName(ui.store)),
        row('What happened', `Day ${clock.day}`, () => openToday()),
        row('Save now', said.save, async () => tell('save', await save())),
        row('Save a copy as a file', said.file, async () => { if (await give(exportSave(ui.state), ui.state.clock.day)) tell('file', 'Done'); }),
      ] : null,
      row('Open a silo from a file', '', take),
      before.map(({ key, day, text }) => row('Your old silo, as a file', said[key] || (day ? `Day ${day}` : ''), async () => { if (await give(text, `${day}-before`)) tell(key, 'Done'); }))),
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
  const done = await give(exportKept(record), record.summary?.day ?? 0);
  if (done) await letKeptGo(record);
  return done;
}

/**
 * Hand the player a file. True once they have it. A phone may open a download
 * on top of the game, with no way back, so one that can share a file is asked to
 * do that instead: Save to Files is on its share sheet.
 */
async function give(text, day) {
  const name = `deepwater-day${day}.json`, type = 'application/json', files = [new File([text], name, { type })];
  if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files })) {
    try {
      await navigator.share({ files });
      return true;
    } catch (err) {
      if (err.name === 'AbortError') return false; // they closed it again
      console.warn('[save] not shared, so downloaded:', err);
    }
  }
  const url = URL.createObjectURL(files[0]);
  const a = el('a', { href: url, download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000); // an iPhone asks first, and only then reads it
  return true;
}

function take() {
  const input = el('input', { type: 'file', accept: 'application/json,.json', hidden: true, onchange: async () => {
    const file = input.files?.[0];
    if (!file) return;
    try {
      const state = importSave(await file.text());
      if (begun()) askFor(state); else await open(state);
    } catch (err) {
      console.error('[save] import failed:', err);
      toast(err.message, 'bad');
    }
  } });
  document.body.append(input);
  input.click();
  setTimeout(() => input.remove(), 60000);
}

const howFar = (state) => `Day ${state.clock.day}, ${people(Object.keys(state.people).length)}.`;
/** There is one silo on a phone. So whoever has one is asked first, whatever the file is: the wrong one is quickly tapped. */
function askFor(state) {
  openSheet('instead', (sheet) => [
    head('Open this silo instead?', `The one in the file: ${howFar(state)}`),
    note(`The one you have: ${howFar(ui.state)} All of it goes for good.`, 'bad'),
    act('Keep my silo', { id: 'keep', onclick: () => sheet.close() }),
    act('Open the file', { id: 'open', kind: 'bad', onclick: () => open(state) }),
  ], { label: 'Open this silo instead?' });
}

/** From now on that one is played. On a phone that refuses its database it goes where a silo is left on the way out. */
async function open(state) {
  ui.leaving?.(); // or the way out writes the old silo back
  try {
    await saveGame(state, 0);
  } catch (err) {
    console.error('[save] the one from the file was not saved:', err);
    if (!saveLast(state, 0)) { ui.staying?.(); toast('There is no room for it on this phone. Your silo is as it was.', 'bad'); return; }
  }
  toast('That is your silo now. One moment.', 'good');
  setTimeout(() => location.reload(), 500);
}

/** A silo from before the rules we play by now. It stays here as well, and can be had again. */
export const saveOld = (old, text) => give(text, `${old.day}-before`);

// --------------------------------------------------------------- starting again ---

/** Asked twice: there is no way back. */
function startAgain() {
  let sure = false;
  openSheet('again', (sheet) => {
    const n = Object.keys(ui.state.people).length;
    return [
      sure ? head('Are you sure?', 'There is no way back after this.') : head('Start again?', `${n === 1 ? 'One person lives' : `${n} people live`} here. All of it will be gone.`),
      sure ? null : note('Save a copy as a file first, if you want to keep it.'),
      // The one to be sure about is not where the finger already is.
      sure ? act('Yes, start again', { id: 'sure', kind: 'bad', onclick: leaveThem }) : act('Keep my silo', { id: 'keep', onclick: () => sheet.close() }),
      sure ? act('Keep my silo', { id: 'keep', kind: 'plain', onclick: () => sheet.close() }) : act('Start again', { id: 'again', kind: 'plain', onclick: () => { sure = true; sheet.refresh(); } }),
    ];
  }, { label: 'Start again' });
}

async function leaveThem() {
  ui.leaving?.(); // or the way out writes the old silo back
  await deleteSlot(0).catch((err) => console.error('[save] could not let go of it:', err));
  try { localStorage.setItem('deepwater:newgame', '1'); } catch { /* full: there is nothing to continue anyway */ } // the title starts with nothing to continue
  location.reload();
}
