/** siloName.js: the field the player writes the name of the silo in. */
import { BAL } from '../config/balance.js';
import { el } from './dom.js';

/** Left empty, it goes back to what it was. */
export function siloName(store) {
  const was = store.state.meta.siloName;
  return el('input.silo-name', {
    type: 'text', value: was, maxLength: BAL.meta.nameLength, autocomplete: 'off', spellcheck: false, enterKeyHint: 'done', 'aria-label': 'The name of the silo',
    onkeydown: (e) => { if (e.key === 'Enter') e.target.blur(); },
    onchange: (e) => {
      const name = e.target.value.replace(/\s+/g, ' ').trim() || was;
      e.target.value = name;
      store.dispatch({ type: 'SILO_NAME', name });
    },
  });
}
