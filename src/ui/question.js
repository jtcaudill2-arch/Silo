/** question.js: somebody wants a word. Two answers, and each says what it costs and what it does, and how often that goes wrong. */
import { waiting, answer } from '../sim/questions.js';
import { el, openSheet, closeSheets, act, note, faceOf, emblem } from './kit.js';
import { ui, choose } from './ctx.js';

export function openQuestion() {
  if (!waiting(ui.state)) return null;
  let said = null; // {text, did, who}: what came of it
  return openSheet('question', (sheet) => {
    const s = ui.state, q = waiting(s), who = s.people[said ? said.who : q?.a];
    const top = (text) => el('div.ask', who ? faceOf(who, s) : emblem(said?.icon || q?.icon || 'talk', 64), el('div', who ? el('b', who.firstName) : null, el('p', text)));
    if (said) return [top(said.text), said.did ? note(said.did, said.went === 'bad' ? 'bad' : 'good') : null, act('All right', { id: 'ok', onclick: () => closeSheets() })];
    if (!q) return [act('All right', { onclick: () => closeSheets() })];
    // The answers stay in sight however long the question is.
    return [top(q.text), el('div.sheet-foot', q.answers.map((a, i) => act(a.label, {
      id: `answer-${i}`, kind: 'plain', off: a.ok ? '' : a.why, cost: a.cost?.scrap,
      sub: [a.does || (a.later ? 'You will hear more about it.' : a.cost || a.risk ? '' : 'Nothing changes.'), a.risk ? `${a.risk} times in 10 it goes wrong.` : ''].filter(Boolean).join(' '),
      onclick: () => {
        const got = answer(ui.state, i);
        said = { text: got.say, did: got.did, went: got.went, who: q.a, icon: q.icon };
        if (!choose(got, { quiet: true, sound: 'decision' })) said = null;
        sheet.refresh();
      },
    })))];
  }, { label: 'Somebody wants a word' });
}
