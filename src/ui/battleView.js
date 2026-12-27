/**
 * battleView.js — plan a fight, watch it, read what it cost.
 *
 * Three screens in one overlay. The plan is the player's whole say: a tactic,
 * who stands in front, and what they carry. Then the fight plays out and the
 * only order left is the one to pull them out. The result was decided the
 * moment they pressed Fight; see sim/battle.js.
 */

import { el, button, clear } from './dom.js';
import { facePortrait } from '../render/portraits.js';
import { BattleScene } from '../render/battleScene.js';
import { resolve as resolveCombat, odds } from '../sim/combat.js';
import {
  defaultPlan, toughest, frontSlots, planCost, choreograph, momentum, withdraw, forecast, known,
} from '../sim/battle.js';
import { TACTICS, TACTIC_BY_ID, CARRY, matchup, styleOf } from '../data/tactics.js';
import { getItem } from '../data/items.js';
import { getBand } from '../sim/expedition.js';
import { fullName } from '../sim/population.js';
import { BAL } from '../config/balance.js';
import * as audio from '../audio/audio.js';

const B = BAL.battle;

/**
 * Play one battle. Resolves with `{ res, plan }` once the player has read the
 * report; `res` is null when nobody was there to fight it.
 */
export function openBattle(store, battle) {
  const state = store.state;
  const members = battle.memberIds.map((id) => state.citizens[id]).filter(Boolean);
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
        el('div.battle-title', `${battle.enemy.count} × ${battle.enemy.displayName}`)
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
      const tacticNote = el('div.battle-note');
      const squadBox = el('div.battle-squad');
      const frontLabel = el('div.section-label');
      const kitBox = el('div.battle-kit');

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
            el('div.section-label', 'Tactic'),
            tacticBox,
            tacticNote,
            frontLabel,
            squadBox,
            el('div.section-label', 'Carry in'),
            kitBox
          ),
          el(
            'div.battle-foot',
            button('Let them handle it', { class: 'ghost', onclick: () => start(null) }),
            button('Fight', { class: 'primary', onclick: () => start(plan) })
          )
        )
      );

      scene = new BattleScene(canvas, battle, { plan, reducedMotion });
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
        const r = odds(state, battle.memberIds, battle.enemy, { ...battle.opts, plan: { ...plan, blind: !met } });
        const f = forecast(r, members.length, { ...plan, blind: !met }, battle.enemy);
        const [lo, hi] = f.losses;
        clear(oddsBox).append(
          el('div.battle-verdict.' + f.tone, f.verdict),
          el('div.battle-bar', el('i.' + f.tone, { style: { width: `${Math.round(100 * (r / (r + 1)))}%` } })),
          el(
            'div.battle-losses',
            f.best.name === f.worst.name ? `Likely ${f.best.name.toLowerCase()}. ` : `Somewhere between ${f.worst.name.toLowerCase()} and ${f.best.name.toLowerCase()}. `,
            hi === 0 ? 'Nobody should be lost.' : lo === hi ? `Expect to lose ${hi}.` : `Expect to lose ${lo} to ${hi} of ${members.length}.`
          )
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
              t.name,
              m ? el('span.battle-match.' + (m > 0 ? 'good' : 'bad'), m > 0 ? 'Good here' : 'Bad here') : null
            )
          );
        }
        clear(tacticNote).append(
          TACTIC_BY_ID[plan.tactic].desc,
          met ? '' : el('span.battle-unknown', ' You have not fought these before. Afterwards you will know what works.')
        );
      }

      function paintSquad() {
        const cap = frontSlots(members.length);
        frontLabel.textContent = `Who stands in front · ${plan.front.length} of ${cap}`;
        clear(squadBox);
        for (const c of members) {
          const front = plan.front.includes(c.id);
          const hp = Math.round(battle.health?.[c.id] ?? c.health);
          const weapon = c.gear?.weapon ? getItem(state.military.gear[c.gear.weapon]?.item)?.name : null;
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
              face(c),
              el(
                'span.battle-member-main',
                el('span.battle-name', fullName(c)),
                el('span.battle-sub', `${hp} health · combat ${Math.round(c.skills.combat || 0)} · ${weapon || 'unarmed'}`)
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
          const price = Object.entries(item.cost).map(([k, v]) => `${v} ${k}`).join(', ');
          kitBox.append(
            el(
              'div.battle-item',
              el('div.battle-member-main', el('span.battle-name', item.name), el('span.battle-sub', `${item.desc} ${price} each.`)),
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

    function start(chosen) {
      const res = resolveCombat(state, battle.memberIds, battle.enemy, {
        battleId: battle.battleId, ...battle.opts, plan: chosen || undefined,
      });
      if (!chosen) {
        showReport(res, null);
        return;
      }
      const script = choreograph(state, res, { ...battle, plan: chosen });
      watch(res, script, chosen);
    }

    function watch(res, script, chosen) {
      const canvas = el('canvas.battle-canvas');
      const bar = el('i');
      const line = el('div.battle-line-now', battle.intro || '');
      const people = el('div.battle-people');
      const cells = new Map();
      for (const c of members) {
        const cell = el('div.battle-person', { title: fullName(c) }, face(c), el('span', c.firstName));
        cells.set(c.id, cell);
        people.append(cell);
      }
      const foes = el('div.battle-foes');
      const pull = button('Pull them out', { class: 'danger', onclick: () => askPull() });
      const speedBtn = button('2×', { class: 'ghost', onclick: () => { rate = rate === 1 ? 2 : 1; speedBtn.textContent = rate === 1 ? '2×' : '1×'; } });

      clear(root).append(
        el(
          'div.battle-page.battle-live',
          head(TACTIC_BY_ID[chosen.tactic].name),
          el('div.battle-momentum', el('span', 'Us'), el('div.battle-bar', bar), el('span', 'Them')),
          el('div.battle-stage', canvas),
          line,
          foes,
          people,
          el('div.battle-foot', pull, speedBtn)
        )
      );
      cancelAnimationFrame(raf);
      scene = new BattleScene(canvas, battle, { plan: chosen, reducedMotion });
      scene.setScript(script);

      let t = 0;
      let rate = 1;
      let last = 0;
      let next = 0;
      let fallen = 0;
      let left = script.foes;
      let asked = 0;
      let over = false;

      function askPull() {
        // Two taps, because one of them would be an accident.
        if (performance.now() - asked < 2600) {
          over = true;
          cancelAnimationFrame(raf);
          showReport(withdraw(state, res, script, t, battle.battleId), chosen);
          return;
        }
        asked = performance.now();
        pull.textContent = 'Tap again to pull out';
        setTimeout(() => { if (!over) pull.textContent = 'Pull them out'; }, 2600);
      }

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
        switch (b.kind) {
          case 'shot': audio.play('shot'); break;
          case 'grenade': audio.play('boom'); break;
          case 'line': line.textContent = b.text; break;
          case 'hurt': cells.get(b.id)?.classList.add('hurt'); audio.play('hit'); break;
          case 'down':
            fallen++;
            cells.get(b.id)?.classList.add('down');
            audio.play('death');
            break;
          case 'foe': left--; audio.play('hit'); break;
          case 'end':
            over = true;
            setTimeout(() => showReport(res, chosen), reducedMotion ? 0 : 700);
            break;
        }
        foes.textContent = `${left} of them left · ${members.length - fallen} of ours standing`;
      }
    }

    // ------------------------------------------------------------- report --

    function showReport(res, chosen) {
      cancelAnimationFrame(raf);
      scene = null;
      if (!res) {
        clear(root).append(
          el(
            'div.battle-page.battle-report.lost',
            el('div.battle-eyebrow', 'Raid'),
            el('div.battle-outcome', 'Nobody was there'),
            el('div.battle-intro', `${battle.enemy.count} of ${battle.attacker}'s people came through the airlock and walked straight in. Keep a squad at home and there will be somebody to meet them.`),
            el('div.battle-foot', button('Continue', { class: 'primary', onclick: () => finish(null) }))
          )
        );
        audio.play('lost');
        return;
      }
      const win = res.outcome.win;
      const names = (ids) => ids.map((id) => fullName(state.citizens[id])).join(', ');
      const rows = [];
      const add = (k, v, cls = '') => rows.push(el('div.battle-row' + (cls ? '.' + cls : ''), el('span', k), el('span', v)));
      add('Lost', res.casualties.length ? names(res.casualties) : 'Nobody', res.casualties.length ? 'bad' : 'good');
      if (res.saved?.length) add('Patched up', names(res.saved), 'good');
      const hurt = (res.injuries || []).filter((i) => i.health <= -B.hurtShownAt).length;
      if (hurt) add('Badly hurt', String(hurt));
      if (res.captured?.length) add('Taken prisoner', names(res.captured), 'bad');
      add('Theirs down', `${res.enemyKilled} of ${battle.enemy.count}`);
      const spoils = battle.spoils?.(res);
      if (spoils) add(battle.kind === 'raid' ? 'Left behind' : 'Brought home', spoils, 'good');

      let lesson = null;
      if (chosen) {
        const m = matchup(chosen.tactic, battle.enemy.id);
        const name = TACTIC_BY_ID[chosen.tactic].name;
        lesson = m > 0
          ? `${name} was the right call against ${battle.enemy.displayName}.`
          : m < 0
            ? `${name} played into their hands. Something else next time.`
            : `${name} neither helped nor hurt against ${battle.enemy.displayName}.`;
      }

      clear(root).append(
        el(
          'div.battle-page.battle-report' + (win ? '.won' : '.lost'),
          el('div.battle-eyebrow', whereText()),
          el('div.battle-outcome', res.outcome.name),
          el('div.battle-rows', rows),
          lesson ? el('div.battle-lesson', lesson) : null,
          el('div.battle-log', (res.log || []).filter(Boolean).map((l) => el('p', l))),
          battle.kind === 'raid' || battle.kind === 'sortie' || battle.where ? null : el('div.battle-note', 'The rest of the trip comes home with them.'),
          el('div.battle-foot', button('Continue', {
            class: 'primary',
            onclick: () => {
              const style = styleOf(battle.enemy.id);
              const flags = { fought: { ...(state.flags.fought || {}), [style]: true } };
              if (chosen) flags.lastTactic = { ...(state.flags.lastTactic || {}), [style]: chosen.tactic };
              store.dispatch({ type: 'FLAG_SET', flags });
              finish({ res, plan: chosen });
            },
          }))
        )
      );
      audio.play(win ? 'won' : 'lost');
    }
  });
}

function face(c) {
  const p = facePortrait(c, 32);
  if (!p) return el('span.battle-face');
  p.className = 'battle-face';
  return p;
}

export default openBattle;
