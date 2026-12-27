/**
 * battleView.js — plan a fight, watch it, read what it cost.
 *
 * Three screens in one overlay. The plan is the player's whole say: a tactic,
 * who stands in front, and what they carry. Then the fight plays out and the
 * only order left is the one to pull them out. The result was decided the
 * moment they pressed Fight, and it is stored then too, so closing the app on
 * the report brings back the report and not the fight. See sim/battle.js.
 */

import { el, button, clear } from './dom.js';
import { face } from './face.js';
import { BattleScene } from '../render/battleScene.js';
import { resolve as resolveCombat, odds, lineUp, handicaps, MARKED } from '../sim/combat.js';
import {
  defaultPlan, toughest, frontSlots, planCost, choreograph, momentum, standing, withdraw, forecast, costInWords,
  aftermath, known, howMany } from '../sim/battle.js';
import { TACTICS, TACTIC_BY_ID, CARRY, matchup, styleOf } from '../data/tactics.js';
import { getItem } from '../data/items.js';
import { getRoom } from '../data/rooms.js';
import { getBand } from '../sim/expedition.js';
import { fullName, healsPerDay, readEnvironment } from '../sim/population.js';
import { BAL } from '../config/balance.js';
import * as audio from '../audio/audio.js';

const B = BAL.battle;

const listed = (bag) => Object.entries(bag).map(([k, v]) => `${v} ${v === 1 ? k.replace(/s$/, '') : k}`).join(', ');

/**
 * Play one battle. Resolves with `{ res, plan }` once the player has read the
 * report; `res` is null when nobody was there to fight it.
 */
export function openBattle(store, battle) {
  const state = store.state;
  // With whatever they were handed off the rack for this one.
  const members = lineUp(state, battle.memberIds, battle.opts?.loan);
  const reducedMotion = !!state.settings.reducedMotion;

  const root = el('div.battle', { role: 'dialog', 'aria-label': 'Battle' });
  document.body.appendChild(root);
  audio.play(battle.kind === 'raid' ? 'alarm' : 'alert');

  return new Promise((done) => {
    const finish = (out) => {
      window.removeEventListener('resize', onResize);
      root.remove();
      done(out);
    };
    let scene = null;
    let raf = 0;
    const onResize = () => scene?.resize();
    window.addEventListener('resize', onResize);

    if (!members.length) {
      showReport(null, null);
      return;
    }
    if (battle.decided) {
      showReport(battle.decided.res, battle.decided.plan);
      return;
    }

    const plan = {
      ...defaultPlan(state, members),
      tactic: state.flags.lastTactic?.[styleOf(battle.enemy.id)] || 'hold',
    };
    const met = known(state, battle.enemy.id);
    showPlan();

    // --------------------------------------------------------------- plan --

    function head(eyebrow) {
      return el(
        'div.battle-head',
        el('div.battle-eyebrow', eyebrow),
        el('div.battle-title', howMany(battle.enemy))
      );
    }

    function whereText() {
      if (battle.kind === 'raid') return `Raid · ${battle.attacker}`;
      if (battle.kind === 'siege') return `Assault · ${battle.squad}`;
      if (battle.kind === 'sortie') return `Sortie · ${battle.squad}`;
      if (battle.where) return `${battle.where} · ${battle.squad}`;
      return `${getBand(battle.place).name} · ${battle.squad}`;
    }

    function canPay(item) {
      const cost = planCost({ ...plan, [item.id]: plan[item.id] + 1 });
      return Object.entries(cost).every(([k, v]) => (state.resources[k] || 0) >= v);
    }

    function showPlan() {
      const canvas = el('canvas.battle-canvas');
      const oddsBox = el('div.battle-odds');
      const tacticBox = el('div.battle-tactics', { role: 'radiogroup', 'aria-label': 'Tactic' });
      const squadBox = el('div.battle-squad');
      const frontLabel = el('div.section-label');
      const kitBox = el('div.battle-kit');
      const against = handicaps(state, battle.memberIds, battle.enemy, battle.opts);

      clear(root).append(
        el(
          'div.battle-page',
          head(whereText()),
          el('div.battle-stage', canvas),
          el(
            'div.battle-scroll',
            el('div.battle-intro', battle.intro || ''),
            battle.enemy.def?.desc ? el('div.battle-desc', battle.enemy.def.desc) : null,
            oddsBox,
            against.length ? el('div.battle-against', against.join(' ')) : null,
            battle.stake ? el('div.battle-losses', battle.stake) : null,
            el('div.section-label', 'Tactic'),
            met ? null : el('div.battle-note.battle-unknown', 'You have not fought these before. The chance above cannot count your tactic yet.'),
            tacticBox,
            frontLabel,
            el('div.battle-note', `The front hits harder, and is about ${Math.round(B.frontRisk / B.backRisk)} times as likely to go down.`),
            squadBox,
            el('div.section-label', 'Carry in'),
            kitBox
          ),
          el(
            'div.battle-foot',
            button('Skip to the result', { class: 'ghost', onclick: () => showReport(decide(), plan) }),
            button('Fight', { class: 'primary', onclick: () => watch(decide()) })
          )
        )
      );

      scene = new BattleScene(canvas, battle, { plan, reducedMotion, state, members });
      const tick = (now) => {
        if (!canvas.isConnected) return;
        scene.draw(0, now);
        raf = requestAnimationFrame(tick);
      };
      raf = requestAnimationFrame(tick);

      const paint = () => {
        scene.setPlan(plan);
        paintOdds();
        paintTactics();
        paintSquad();
        paintKit();
      };

      function paintOdds() {
        const seen = { ...plan, blind: !met };
        const r = odds(state, battle.memberIds, battle.enemy, { ...battle.opts, plan: seen });
        const f = forecast(r, members.length, seen, battle.enemy, battle.opts?.away);
        clear(oddsBox).append(
          el('div.battle-verdict.' + f.tone, f.verdict),
          el('div.battle-bar', el('i.' + f.tone, { style: { width: `${Math.round(100 * f.chance)}%` } })),
          el('div.battle-losses', costInWords(f, members.length))
        );
      }

      function paintTactics() {
        clear(tacticBox);
        for (const t of TACTICS) {
          const m = met ? matchup(t.id, battle.enemy.id) : 0;
          tacticBox.append(
            el(
              'button.battle-tactic' + (plan.tactic === t.id ? '.on' : ''),
              {
                type: 'button', role: 'radio', 'aria-checked': String(plan.tactic === t.id),
                onclick: () => { plan.tactic = t.id; audio.play('tap'); paint(); },
              },
              el('span.battle-tactic-name', t.name,
                m ? el('span.battle-match.' + (m > 0 ? 'good' : 'bad'), m > 0 ? 'Good here' : 'Bad here') : null),
              el('span.battle-sub', t.desc)
            )
          );
        }
      }

      function paintSquad() {
        const cap = frontSlots(members.length);
        frontLabel.textContent = `Who stands in front · ${plan.front.length} of ${cap}`;
        clear(squadBox);
        for (const c of members) {
          const front = plan.front.includes(c.id);
          const hp = Math.round(battle.health?.[c.id] ?? c.health);
          const weapon = c.gear?.weapon ? getItem(state.military.gear[c.gear.weapon]?.item)?.name : null;
          const lent = battle.opts?.loan?.[c.id]?.weapon ? ' from the rack' : '';
          squadBox.append(
            el(
              'button.battle-member' + (front ? '.on' : ''),
              {
                type: 'button', 'aria-pressed': String(front),
                onclick: () => {
                  if (front) plan.front = plan.front.filter((id) => id !== c.id);
                  else plan.front = [...plan.front, c.id].slice(-cap);
                  audio.play('tap');
                  paint();
                },
              },
              face(c, state, 'tiny'),
              el(
                'span.battle-member-main',
                el('span.battle-name', fullName(c)),
                el('span.battle-sub', `${hp} health · combat ${Math.round(c.skills.combat || 0)} · ${weapon ? weapon + lent : 'unarmed'}`)
              ),
              el('span.battle-line', front ? 'Front' : 'Back')
            )
          );
        }
        squadBox.append(
          button('Put the toughest in front', {
            class: 'ghost sm',
            onclick: () => { plan.front = toughest(state, members); paint(); },
          })
        );
      }

      function paintKit() {
        clear(kitBox);
        for (const item of CARRY) {
          const n = plan[item.id];
          kitBox.append(
            el(
              'div.battle-item',
              el('div.battle-member-main', el('span.battle-name', item.name), el('span.battle-sub', `${item.desc} ${listed(item.cost)} each.`)),
              el(
                'div.battle-step',
                button('−', { class: 'sm', disabled: n <= 0, onclick: () => { plan[item.id]--; paint(); } }),
                el('span.battle-count', String(n)),
                button('+', { class: 'sm', disabled: n >= B.maxCarry || !canPay(item), onclick: () => { plan[item.id]++; paint(); } })
              )
            )
          );
        }
      }

      paint();
    }

    // -------------------------------------------------------------- fight --

    /** From here there is no going back: the result is stored before it is shown. */
    function decide() {
      const res = resolveCombat(state, battle.memberIds, battle.enemy, { battleId: battle.battleId, ...battle.opts, plan });
      battle.decide?.(plan, res);
      return res;
    }

    function watch(res) {
      const script = choreograph(state, res, { ...battle, plan });
      const canvas = el('canvas.battle-canvas');
      const bar = el('i');
      const line = el('div.battle-line-now', battle.intro || '');
      const people = el('div.battle-people');
      const cells = new Map();
      for (const c of members) {
        const cell = el('div.battle-person', { title: fullName(c) }, face(c, state, 'tiny'), el('span', c.firstName));
        cells.set(c.id, cell);
        people.append(cell);
      }
      const foes = el('div.battle-foes');
      const pull = button('Pull them out', { class: 'danger', onclick: () => askPull() });
      const speedBtn = button('2×', { class: 'ghost', onclick: () => { rate = rate === 1 ? 2 : 1; speedBtn.textContent = rate === 1 ? '2×' : '1×'; } });

      clear(root).append(
        el(
          'div.battle-page.battle-live',
          head(TACTIC_BY_ID[plan.tactic].name),
          el('div.battle-momentum', el('span', 'Us'), el('div.battle-bar', bar), el('span', 'Them')),
          el('div.battle-stage', canvas),
          line,
          foes,
          people,
          el('div.battle-foot', pull, speedBtn)
        )
      );
      cancelAnimationFrame(raf);
      scene = new BattleScene(canvas, battle, { plan, reducedMotion, state, members });
      scene.setScript(script);

      let t = 0;
      let rate = 1;
      let last = 0;
      let next = 0;
      let asked = 0;
      let over = false;

      function askPull() {
        if (over) return;
        // Two taps, because one of them would be an accident.
        if (performance.now() - asked < 2600) {
          over = true;
          cancelAnimationFrame(raf);
          const out = withdraw(state, res, script, t, battle.battleId);
          battle.decide?.(plan, out);
          showReport(out, plan);
          return;
        }
        asked = performance.now();
        pull.textContent = battle.kind === 'raid' ? 'Tap again: they will take from the stores' : 'Tap again to pull out';
        setTimeout(() => { if (!over) pull.textContent = 'Pull them out'; }, 2600);
      }

      const count = () => {
        const { us, them } = standing(script, t, members.length);
        foes.textContent = `${them} of them left · ${us} of ours standing`;
      };
      count();
      const frame = (now) => {
        if (over) return;
        const dt = Math.min(0.05, last ? (now - last) / 1000 : 0);
        last = now;
        // A frame that arrives late loses time rather than skipping the fight.
        t += dt * rate;
        while (next < script.beats.length && script.beats[next].t <= t) beat(script.beats[next++]);
        scene.draw(t, now);
        bar.style.width = `${Math.round(50 + momentum(script, t, members.length) * 50)}%`;
        if (over) return;
        raf = requestAnimationFrame(frame);
      };
      raf = requestAnimationFrame(frame);

      function beat(b) {
        const cell = cells.get(b.id)?.classList;
        switch (b.kind) {
          case 'shot': audio.play('shot'); return;
          case 'grenade': audio.play('boom'); break;
          case 'line': line.textContent = b.text; break;
          case 'hurt': cell?.add('hurt'); audio.play('hit'); break;
          case 'down': cell?.add('down'); audio.play('death'); break;
          case 'saved': cell?.remove('down'); cell?.add('hurt'); break;
          case 'foe': audio.play('hit'); break;
          case 'end':
            over = true;
            pull.disabled = true;
            setTimeout(() => showReport(res, plan), reducedMotion ? 0 : 700);
            break;
        }
        count();
      }
    }

    // ------------------------------------------------------------- report --

    /** Everything the result does to the silo, one line for each kind of thing. */
    function rowsFor(res, chosen) {
      const did = aftermath(state, battle.after?.(res) || []);
      const rows = [];
      const add = (k, v, cls = '') => rows.push(el('div.battle-row' + (cls ? '.' + cls : ''), el('span', k), el('span', v)));
      const name = (id) => fullName(state.citizens[id]);
      const env = readEnvironment(state);
      const days = (h) => {
        const c = state.citizens[h.id];
        const now = (battle.health?.[h.id] ?? c.health) - (c.health - h.health);
        return Math.ceil((BAL.rivals.hurtUnder - Math.max(1, now)) / healsPerDay(c, env));
      };
      const inDays = (n) => `${n} day${n === 1 ? '' : 's'}`;

      add('Died', did.dead.length ? did.dead.map(name).join(', ') : 'Nobody', did.dead.length ? 'bad' : 'good');
      if (res?.saved?.length) add('Patched up', `${res.saved.map(name).join(', ')} would have died without a medkit`, 'good');
      const down = new Set(res?.fell);
      // Not somebody who was in that state before it started.
      const badly = did.hurt.filter((h) => down.has(h.id) || (h.health < B.badlyHurt && state.citizens[h.id].health >= B.badlyHurt));
      const rest = did.hurt.filter((h) => !badly.includes(h));
      const waits = new Map();
      for (const h of badly) {
        const n = Math.max(1, days(h));
        waits.set(n, [...(waits.get(n) || []), name(h.id)]);
      }
      for (const [n, who] of [...waits].sort((a, b) => a[0] - b[0])) add('Badly hurt', `${who.join(', ')}. ${inDays(n)} to mend`, 'bad');
      if (rest.length) {
        const longest = Math.max(...rest.map(days));
        add('Hurt', `${rest.length}, ${longest > 0 ? `mended in ${inDays(longest)} at most` : 'nothing worse than scratches'}`);
      }
      for (const m of did.marked) add('For life', `${name(m.id)} ${MARKED[m.trait]}`, 'bad');
      const took = listed(did.lost);
      if (took) add('They took', took, 'bad');
      for (const d of did.damaged) {
        const room = state.silo.rooms[d.id];
        add('They broke', `${getRoom(room.type)?.name || room.type}, level ${room.floor}. Now at ${d.condition} of 100`, 'bad');
      }
      const got = [listed(did.gained), ...did.gear].filter(Boolean).join(', ');
      if (got) add(battle.kind === 'raid' ? 'Left behind' : 'Brought home', got, 'good');
      const wasted = listed(did.wasted);
      if (wasted) add('No room for', `${wasted}. The stores are full`, 'bad');
      if (did.gearLost.length) add('Kit lost', `${did.gearLost.join(', ')}, with the dead`, 'bad');
      if (did.dose > 0) add('Radiation', `${did.dose} rad each`);
      const used = listed(planCost(chosen));
      if (used) add('Used', used);
      if (res) {
        const ran = res.outcome.win ? battle.enemy.count - res.enemyKilled : 0;
        add('Theirs', `${res.enemyKilled} of ${battle.enemy.count} down${ran ? `, ${ran} ran` : ''}`);
      }
      return rows;
    }

    function lessonOf(chosen) {
      const name = TACTIC_BY_ID[chosen.tactic].name;
      const m = matchup(chosen.tactic, battle.enemy.id);
      if (m > 0) return `${name} was the right call against them.`;
      const better = TACTICS.filter((t) => matchup(t.id, battle.enemy.id) > 0).map((t) => t.name).join(' or ');
      return `${m < 0 ? `${name} played into their hands. ` : ''}Next time, try ${better}.`;
    }

    function showReport(res, chosen) {
      cancelAnimationFrame(raf);
      scene = null;
      const win = !!res?.outcome.win;
      const onward = () => {
        if (res) {
          const style = styleOf(battle.enemy.id);
          const flags = { fought: { ...(state.flags.fought || {}), [style]: true } };
          // Not one that plays into their hands.
          if (matchup(chosen.tactic, battle.enemy.id) >= 0) {
            flags.lastTactic = { ...(state.flags.lastTactic || {}), [style]: chosen.tactic };
          }
          store.dispatch({ type: 'FLAG_SET', flags });
        }
        finish(res ? { res, plan: chosen } : null);
      };
      clear(root).append(
        el(
          'div.battle-page.battle-report' + (win ? '.won' : '.lost'),
          el('div.battle-eyebrow', whereText()),
          el('div.battle-outcome', res ? res.outcome.name : 'Nobody was there'),
          res ? null : el('div.battle-intro', `${battle.enemy.count} of ${battle.attacker}'s people came through the airlock and walked straight in. Keep a squad at home and there will be somebody to meet them.`),
          el('div.battle-rows', rowsFor(res, chosen)),
          res ? el('div.battle-lesson', lessonOf(chosen)) : null,
          res ? el('div.battle-log', (res.log || []).filter(Boolean).map((l) => el('p', l))) : null,
          battle.kind === 'siege' || battle.kind === 'expedition' ? el('div.battle-note', 'The rest of the trip comes home with them.') : null,
          el('div.battle-foot', button('Continue', { class: 'primary', onclick: onward }))
        )
      );
      audio.play(win ? 'won' : 'lost');
    }
  });
}

export default openBattle;
