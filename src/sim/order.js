/**
 * order.js — dissent, policing, and uprisings.
 *
 * The political layer, and it should be genuinely uncomfortable. Two things
 * make it so rather than making it a second happiness bar:
 *
 *   - The murder investigation can convict the wrong person. The Sheriff
 *     produces evidence, not truth, and a wrong verdict costs Order *and*
 *     kills somebody innocent. There is no way to be certain.
 *   - Winning an uprising is a loss. It resolves through the same combat
 *     function as the wasteland, against your own named citizens, and the
 *     log reads like it.
 */

import { BAL } from '../config/balance.js';
import { streamFor } from '../core/rng.js';
import { getRoom } from '../data/rooms.js';
import { POLICIES, CRIME_LIST, CRIMES, policyEffects } from '../data/policies.js';
import { inService, runningRooms } from './economy.js';
import { layoutFactor } from './layout.js';
import { RESEARCH } from '../data/research.js';
import { raise } from './decisions.js';
import { fullName, isDissident, readEnvironment } from './population.js';
import { idleDissent } from './jobs.js';
import { resolve as resolveCombat, applyResolution } from './combat.js';
import { traitMod } from '../data/traits.js';

const O = BAL.order;

// ------------------------------------------------------------- policy caps ---

/**
 * How many policies can run at once. The spec keys this to the mayor's admin
 * skill; the mayor is the player, so it reads the silo's *administration* —
 * the best admin skill on the payroll. Hiring a good clerk is how you get
 * another lever.
 */
export function policyCapacity(state) {
  let best = 0;
  for (const id of state.citizenIds) {
    const c = state.citizens[id];
    if (!c || c.status === 'dead') continue;
    best = Math.max(best, c.skills.admin || 0);
  }
  return O.maxPoliciesBase + Math.floor(best / O.policyPerAdminSkill);
}

export function canTogglePolicy(state, id) {
  const p = POLICIES[id];
  if (!p) return { ok: false, reason: 'No such policy.' };
  const active = state.order.policies.includes(id);
  if (active) return { ok: true, turningOff: true };
  if (p.unlock && !state.research.completed.includes(p.unlock)) {
    return { ok: false, reason: `Research ${RESEARCH[p.unlock]?.name || p.unlock} first.` };
  }
  const cap = policyCapacity(state);
  if (state.order.policies.length >= cap) {
    return {
      ok: false,
      reason:
        `Your administration can run ${cap} policies at once. ` +
        'Put a better administrator on the payroll, or turn something off.',
    };
  }
  return { ok: true };
}

// --------------------------------------------------------------- the feast ---

/** Can the mayor open the stores for a night? Costs days of food, and not every week. */
export function canFeast(state) {
  const F = O.feast;
  const cost = { food: Math.ceil(state.citizenIds.length * F.foodEach) };
  const wait = (state.flags.feastDay ?? -Infinity) + F.everyDays - state.clock.day;
  if (wait > 0) return { ok: false, cost, reason: `The last one is not cleared up yet. ${wait} day${wait === 1 ? '' : 's'} to go.` };
  const have = Math.floor(state.resources.food || 0);
  if (have < cost.food) return { ok: false, cost, reason: `Needs ${cost.food} food, and there is ${have}.` };
  return { ok: true, cost };
}

export function feast(state) {
  const { ok, cost } = canFeast(state);
  if (!ok) return [];
  const patches = state.citizenIds.map((id) => state.citizens[id]).filter((c) => c && c.status !== 'dead' && c.status !== 'expedition')
    .map((c) => ({ id: c.id, morale: clamp(c.morale + O.feast.morale, 0, 100) }));
  return [
    { type: 'RESOURCE_DELTA', deltas: { food: -cost.food } },
    { type: 'ORDER_DELTA', amount: O.feast.order, reason: 'a feast' },
    { type: 'CITIZENS_PATCH', patches },
    { type: 'FLAG_SET', flags: { feastDay: state.clock.day } },
    { type: 'LOG', entry: { kind: 'good', text: `The canteen stayed open all night and nobody counted portions. ${cost.food} food gone, and people were singing on the stairs.` } },
  ];
}

/** What is making people angry today, worst first, in a sentence. */
export function unrestCause(state) {
  const env = readEnvironment(state);
  const idle = state.citizenIds.filter((id) => state.citizens[id]?.status === 'idle' && state.citizens[id].age >= BAL.citizens.workingAgeMin).length;
  if (env.starving) return 'There is not enough to eat.';
  if (env.dehydrated) return 'There is not enough to drink.';
  if (env.overcrowdedBy > 0) return `${env.overcrowdedBy} ${env.overcrowdedBy === 1 ? 'person has' : 'people have'} nowhere to sleep.`;
  if (idle * BAL.jobs.idleDissentPerCitizenPerDay > 2) return `${idle} people have nothing to do all day.`;
  return 'People have not forgiven what has happened here lately.';
}

// ------------------------------------------------------------------- daily ---

/**
 * One day of the political layer. Returns actions.
 * Order drift itself lives in game.js with the economic pressures; this adds
 * the policy effects, crime, investigations and the uprising check.
 */
export function simulateDay(state) {
  const actions = [];
  const day = state.clock.day;
  const rng = streamFor(state.meta.seed, 'order', day);
  const pe = policyEffects(state);

  // ---- policy effects ----------------------------------------------------
  if (pe.orderPerDay) {
    actions.push({ type: 'ORDER_DELTA', amount: pe.orderPerDay, reason: 'active policies', emit: false });
  }
  if (pe.moralePerDay || pe.healthPerDay) {
    const patches = [];
    for (const id of state.citizenIds) {
      const c = state.citizens[id];
      if (!c || c.status === 'dead') continue;
      const p = { id };
      if (pe.moralePerDay) {
        p.morale = clamp(c.morale + pe.moralePerDay * traitMod(c.traits, 'moraleSwing'), 0, 100);
      }
      if (pe.healthPerDay) p.health = clamp(c.health + pe.healthPerDay, 1, 100);
      patches.push(p);
    }
    if (patches.length) actions.push({ type: 'CITIZENS_PATCH', patches, emit: false });
  }
  if (pe.chitsPerCitizenPerDay) {
    actions.push({
      type: 'RESOURCE_DELTA',
      emit: false,
      deltas: { chits: pe.chitsPerCitizenPerDay * state.citizenIds.length },
    });
  }
  if (pe.relationshipDecay) {
    actions.push({ type: 'RELATIONSHIP_DELTA', edges: [], decay: pe.relationshipDecay, emit: false });
  }

  // ---- dissent -----------------------------------------------------------
  actions.push(...dissentPressure(state, pe));

  // ---- forced labour kills people ---------------------------------------
  if (pe.accidentChancePerDay) {
    const workers = state.citizenIds.filter((id) => state.citizens[id]?.status === 'working');
    for (const id of workers) {
      if (!rng.chance(pe.accidentChancePerDay / Math.max(1, workers.length / 6))) continue;
      const c = state.citizens[id];
      actions.push({
        type: 'CITIZEN_DIE',
        id,
        cause: 'industrial accident',
        text: `${fullName(c)}, ${Math.floor(c.age)}, was killed on the dig. The shift did not stop.`,
      });
      break; // at most one a day; a massacre is not the intent
    }
  }

  // ---- exile -------------------------------------------------------------
  if (pe.exileDissidents) actions.push(...exileOne(state, rng, pe));

  // ---- crime -------------------------------------------------------------
  actions.push(...rollCrime(state, rng, pe));
  actions.push(...advanceInvestigations(state));
  actions.push(...servedTime(state));

  // ---- uprising ----------------------------------------------------------
  actions.push(...checkUprising(state, rng));

  return actions;
}

// ----------------------------------------------------------------- dissent ---

function dissentPressure(state, pe) {
  let pressure = 0;

  // Dissidents multiply whatever discontent already exists.
  let dissidents = 0;
  for (const id of state.citizenIds) {
    const c = state.citizens[id];
    if (!c || c.status === 'dead') continue;
    if (isDissident(c)) dissidents++;
  }
  const unrest = Math.max(0, O.driftToward - state.order.value) / 100;
  pressure += dissidents * unrest * O.dissidentMultiplier;
  pressure += idleDissent(state);

  // Sheriffs and deputies push back.
  let policing = 0;
  for (const room of Object.values(state.silo.rooms)) {
    const def = getRoom(room.type);
    if (def?.provides?.order && room.powered) {
      policing += O.sheriffBonusPerLevel * room.level * layoutFactor(state, room) + room.staff.length * O.deputyBonus;
    }
  }

  const net = policing - pressure;
  return [
    // What an incident stirred up dies down over a few days, not overnight.
    { type: 'DISSENT_SET', value: Math.max(pressure, (state.order.dissentPressure || 0) * O.dissentKept), emit: false },
    net !== 0 ? { type: 'ORDER_DELTA', amount: net * 0.4, reason: 'policing', emit: false } : null,
  ].filter(Boolean);
}

function exileOne(state, rng, pe) {
  const dissidents = state.citizenIds
    .map((id) => state.citizens[id])
    .filter((c) => c && isInside(c) && isDissident(c));
  if (!dissidents.length) return [];
  if (!rng.chance(0.2)) return [];

  const victim = rng.pick(dissidents);
  return [
    {
      type: 'CITIZEN_EXILE',
      id: victim.id,
      text: `${fullName(victim)} was put through the airlock with four hours of air and a direction.`,
    },
    { type: 'ORDER_DELTA', amount: 2, reason: 'an exile', emit: false },
    {
      type: 'BROADCAST_REPUTATION',
      amount: pe.reputationPerExile ?? -6,
      reason: 'Silo 12 exiling its own people',
    },
  ];
}

/** In the building and free to walk about it. */
function isInside(c) {
  return c.status !== 'dead' && c.status !== 'expedition' && c.status !== 'imprisoned';
}

// ------------------------------------------------------------------- crime ---

/**
 * The rooms nobody has switched on, which is where somebody hides.
 *
 * A seized room is a room the silo opened and never commissioned: dark, unlit,
 * unvisited, and — unlike every other space in the building — not on anybody's
 * roster. That is exactly the kind of place a person who does not want to be
 * found would choose, and it is the running cost of opening a level you have
 * no crew for.
 */
export function hideouts(state) {
  return Object.values(state.silo.rooms).filter((r) => !inService(r) && !r.locked);
}

/**
 * How much of today's crime rate the dark accounts for, and the whole of it.
 * Exported because the standing order quotes both — an order that says "crime
 * is up 40%" has to be reading the same two numbers the roll does, or it is a
 * decoration that happens to be near the truth.
 */
export function crimeOdds(state, pe = policyEffects(state)) {
  const C = O.crime;
  const orderFactor = 1 + ((O.driftToward - state.order.value) / 100) * C.orderScaling;
  const base = C.baseChancePerDay * Math.max(0.1, orderFactor) * (pe.crimeMult ?? 1);
  // The dark part of the building, on top of how well the silo is run. Capped,
  // because a certainty every day is a metronome rather than a threat.
  const dens = hideouts(state);
  // Somebody living on a level is worse than a dark room, and counts on top.
  const lodgers = state.silo.floors.filter((f) => f.excavated && f.occupied).length;
  const fromDark = Math.min(C.hideoutChanceCap, dens.length * C.perHideout) + Math.min(BAL.occupied.crimeCap, lodgers * BAL.occupied.crimePerFloor);
  return { base, fromDark, chance: base + fromDark, dens };
}

/** The sentence a crime carries when it came up out of an unlit room. */
function denNote(den) {
  if (!den) return '';
  const def = getRoom(den.type);
  return ` Somebody has been living in the ${def?.name || den.type} on level ${den.floor}. ` +
    'It has never been switched on and nobody is posted to it.';
}

function rollCrime(state, rng, pe) {
  const C = O.crime;
  const { fromDark, chance, dens } = crimeOdds(state, pe);
  if (!rng.chance(chance)) return [];

  // WHERE IT CAME FROM, attributed in proportion to what raised the odds. A
  // silo with nothing dark never sees the line; one that is half unlit sees it
  // on most reports. Nothing about the crime itself changes — the point is that
  // the player can tell the difference between bad order and an unwatched
  // building, which are two different problems with two different answers.
  //
  // ON ITS OWN STREAM, which is not tidiness. Attribution is the one draw here
  // that decides nothing: the crime has already happened and which room gets
  // named does not change a resource, a room or a life. Taking it off `order`
  // would have shifted every draw after it — the crime type, the victim, the
  // suspects, the uprising check — for the rest of the campaign. Measured on
  // the 700-day reachability run: the whole `uprising_window` event stopped
  // firing, not because anything about uprisings changed but because two extra
  // draws a day walked the stream past it.
  const denRng = streamFor(state.meta.seed, 'dens', state.clock.day);
  const den = fromDark > 0 && denRng.chance(fromDark / chance) ? denRng.pick(dens) : null;
  const where = denNote(den);

  const pool = CRIME_LIST.filter((c) => !c.needsDissent || state.order.dissentPressure > 1);
  const crime = rng.weighted(pool, (c) => c.weight);
  if (!crime) return [];

  const actions = [];
  const day = state.clock.day;

  switch (crime.id) {
    case 'theft': {
      const key = rng.pick(['food', 'meds', 'scrap', 'chits', 'parts']);
      const amount = Math.round((state.resources[key] || 0) * C.theftFraction);
      if (amount > 0) actions.push({ type: 'RESOURCE_DELTA', deltas: { [key]: -amount } });
      actions.push({
        type: 'CRIME_ADD',
        crime: {
          id: crime.id, day,
          text: (amount > 0
            ? `Somebody took ${amount} ${key} from stores. The ledger does not explain it.`
            : 'Somebody went through the stores and found nothing worth taking.') + where,
        },
      });
      break;
    }
    case 'hoarding': {
      actions.push({
        type: 'CRIME_ADD',
        crime: { id: crime.id, day, text: `A false panel on the residential floors, and three months of rations behind it.${where}` },
      });
      actions.push({ type: 'ORDER_DELTA', amount: -2, reason: 'hoarding discovered' });
      break;
    }
    case 'black_market': {
      actions.push({ type: 'RESOURCE_DELTA', deltas: { chits: -Math.round(state.resources.chits * 0.06) } });
      actions.push({
        type: 'CRIME_ADD',
        crime: { id: crime.id, day, text: `There is a second economy on the residential floors, and morale is better inside it than outside.${where}` },
      });
      // Uncomfortable: the black market genuinely helps morale.
      actions.push({ type: 'MORALE_ALL', amount: 2, emit: false });
      break;
    }
    case 'sabotage': {
      const rooms = runningRooms(state).filter((r) => r.condition > 20);
      const target = rng.pick(rooms);
      if (target) {
        actions.push({
          type: 'ROOM_PATCH',
          id: target.id,
          patch: { condition: Math.max(0, target.condition + C.sabotageConditionHit) },
        });
        const def = getRoom(target.type);
        actions.push({
          type: 'CRIME_ADD',
          crime: {
            id: crime.id, day, roomId: target.id,
            text: `Somebody has been inside the ${def?.name || target.type} on level ${target.floor} who had no business being inside it.${where}`,
          },
        });
        actions.push({ type: 'ORDER_DELTA', amount: -4, reason: 'sabotage' });
      }
      break;
    }
    case 'murder': {
      // Grown, in the building and not already in a cell: the only people who
      // could have been there.
      const living = state.citizenIds
        .map((id) => state.citizens[id])
        .filter((c) => c && isInside(c) && c.age >= BAL.citizens.workingAgeMin);
      if (living.length < 6) break;
      const victim = rng.pick(living);
      const culprit = rng.pick(living.filter((c) => c.id !== victim.id));
      if (!victim || !culprit) break;

      // Found in the dark when there is dark to be found in. Otherwise the old
      // line, which picks a floor out of the air — and reads like it, which is
      // the point of naming a real room the moment there is one. The draw
      // happens either way, so the stream does not fork on which sentence gets
      // printed; see the den stream above for why that matters.
      const anywhere = rng.int(1, 14);
      const found = den
        ? `in the ${getRoom(den.type)?.name || den.type} on level ${den.floor}, a room the silo has never switched on`
        : `on level ${anywhere}`;
      actions.push({
        type: 'CITIZEN_DIE',
        id: victim.id,
        cause: 'murdered',
        text: `${fullName(victim)}, ${Math.floor(victim.age)}, was found dead ${found}. It was not an accident.`,
      });
      actions.push({ type: 'ORDER_DELTA', amount: -6, reason: 'a murder' });

      // Suspects: the culprit plus innocents. The Sheriff never knows which.
      const suspects = rng
        .shuffle([culprit, ...rng.sample(living.filter((c) => c.id !== victim.id && c.id !== culprit.id), 2)])
        .map((c) => c.id);

      actions.push({
        type: 'INVESTIGATION_OPEN',
        investigation: {
          id: `inv-${day}-${victim.id}`,
          crime: 'murder',
          victimId: victim.id,
          culpritId: culprit.id,
          suspects,
          openedDay: day,
          resolvesDay: day + C.investigationDays,
          evidence: {},
          verdict: null,
        },
      });
      break;
    }
  }

  return actions;
}

// ---------------------------------------------------------- investigations ---

/**
 * The Sheriff's office produces evidence over three days. Evidence points at
 * the culprit *on average* and at an innocent often enough that the player
 * can convict the wrong person and never find out.
 *
 * One day of legwork on one case. Exported so the evidence model can be
 * measured directly over many trials rather than inferred from however many
 * murders a campaign happens to produce.
 */
export function accumulateEvidence(state, inv, deputies) {
  const evidence = { ...inv.evidence };
  for (const sid of inv.suspects) {
    const r = streamFor(state.meta.seed, 'evidence', inv.id, sid + state.clock.day);
    const truthful = String(sid) === String(inv.culpritId);
    // A well-staffed office finds signal; an empty one mostly finds noise.
    const signal = truthful
      ? O.crime.evidenceSignal + deputies * O.crime.evidencePerDeputy
      : O.crime.evidenceNoise - deputies * O.crime.evidencePerDeputy * 0.25;
    evidence[sid] = (evidence[sid] || 0) + r.float(0, 1) * Math.max(0.05, signal) * 100;
  }
  return evidence;
}

function advanceInvestigations(state) {
  const actions = [];
  for (const inv of state.order.investigations || []) {
    if (inv.verdict || inv.ready) continue; // finished work is finished once
    const evidence = accumulateEvidence(state, inv, sheriffStrength(state));
    const ready = state.clock.day >= inv.resolvesDay;
    actions.push({ type: 'INVESTIGATION_PATCH', id: inv.id, patch: ready ? { evidence, ready } : { evidence } });
    if (!ready) continue;
    actions.push({
      type: 'LOG',
      entry: {
        kind: 'crime',
        text: `The investigation into ${nameOf(state, inv.victimId)}'s death is ready for a verdict.`,
        data: { citizenId: inv.victimId },
      },
    });
    // The question closes itself: a case nobody answers goes cold.
    actions.push(...raise(state, 'verdict', { invId: inv.id }));
  }
  return actions;
}

// ---------------------------------------------------------------- holding ---

/** Ask about everybody whose time is up, once each. */
function servedTime(state) {
  const actions = [];
  for (const id of state.citizenIds) {
    const c = state.citizens[id];
    if (c?.status !== 'imprisoned') continue;
    if (state.clock.day < (c.releaseDay ?? 0)) continue;
    if ((state.decisions?.open || []).some((d) => d.kind === 'release' && d.data?.citizenId === id)) continue;
    actions.push(...raise(state, 'release', { citizenId: id }));
  }
  return actions;
}

/** Take a question off the desk that has just been answered on another screen. */
function answered(state, kind, about) {
  return (state.decisions?.open || [])
    .filter((d) => d.kind === kind && about(d.data || {}))
    .map((d) => ({ type: 'DECISION_DONE', id: d.id, optionId: null }));
}

/** What the answer at the cell door does: free, keep or exile. */
export function prisonerActions(state, id, choice) {
  const c = state.citizens[id];
  if (!c || c.status !== 'imprisoned') return [];
  const P = BAL.people;
  const done = answered(state, 'release', (d) => d.citizenId === id);
  if (choice === 'exile') {
    return [
      ...done,
      { type: 'CITIZEN_EXILE', id, text: `${fullName(c)} was taken from holding to the airlock and put outside.` },
      { type: 'BROADCAST_REPUTATION', amount: -4, reason: 'putting a prisoner outside' },
    ];
  }
  if (choice === 'keep') {
    return [
      ...done,
      { type: 'CITIZENS_PATCH', patches: [{ id, releaseDay: state.clock.day + P.holdLongerDays }] },
      { type: 'ORDER_DELTA', amount: P.holdLongerOrder, reason: 'holding somebody past their time' },
      { type: 'LOG', entry: { kind: 'crime', text: `${fullName(c)} stays in holding another ${P.holdLongerDays} days.`, data: { citizenId: id } } },
    ];
  }
  return [
    ...done,
    { type: 'CITIZEN_RELEASE', id },
    { type: 'LOG', entry: { kind: 'crime', text: `${fullName(c)} was let out of holding.`, data: { citizenId: id } } },
  ];
}

/** Can this person be charged today? */
export function canCharge(state, id) {
  const c = state.citizens[id];
  if (!c || c.status === 'dead') return { ok: false, reason: 'They are dead.' };
  if (c.status === 'expedition') return { ok: false, reason: 'They are outside the silo.' };
  if (c.status === 'imprisoned') return { ok: false, reason: 'They are already in holding.' };
  return { ok: true };
}

function sheriffStrength(state) {
  let n = 0;
  for (const room of Object.values(state.silo.rooms)) {
    const def = getRoom(room.type);
    if (def?.provides?.investigations && room.powered) n += room.level + room.staff.length * 0.5;
  }
  return n;
}

/** The player's verdict. Returns actions; being wrong is expensive. */
export function deliverVerdict(state, investigationId, accusedId, sentence) {
  const inv = (state.order.investigations || []).find((i) => i.id === investigationId);
  if (!inv || inv.verdict) return [];
  const C = O.crime;
  const closed = (verdict) => [
    { type: 'INVESTIGATION_PATCH', id: investigationId, patch: { verdict } },
    ...answered(state, 'verdict', (d) => d.invId === investigationId),
  ];

  if (sentence === 'unsolved') {
    return [
      ...closed({ accusedId: null, sentence, right: false }),
      { type: 'ORDER_DELTA', amount: BAL.people.coldCaseOrder, reason: 'an unsolved murder' },
      {
        type: 'LOG',
        entry: {
          kind: 'crime',
          text: `The case of ${nameOf(state, inv.victimId)} was closed without an answer.`,
          data: { citizenId: inv.victimId },
        },
      },
    ];
  }

  const right = accusedId === inv.culpritId;
  const accused = state.citizens[accusedId];
  if (!accused || accused.status === 'dead') {
    return [
      ...closed({ accusedId, sentence: 'moot', right }),
      {
        type: 'LOG',
        entry: { kind: 'crime', text: 'The accused died before the verdict could be delivered. The case is closed.' },
      },
    ];
  }
  if (!canCharge(state, accusedId).ok) return [];

  const actions = closed({ accusedId, sentence, right });
  if (sentence === 'execute') {
    actions.push({
      type: 'CITIZEN_DIE',
      id: accusedId,
      cause: 'executed',
      text: `${fullName(accused)}, ${Math.floor(accused.age)}, was executed for the murder of ${nameOf(state, inv.victimId)}.`,
    });
    actions.push({ type: 'ORDER_DELTA', amount: O.executionPenalty, reason: 'an execution' });
  } else {
    actions.push({
      type: 'CITIZEN_IMPRISON',
      id: accusedId,
      untilDay: state.clock.day + BAL.people.sentenceDays,
      text: `Put in holding for the death of ${nameOf(state, inv.victimId)}.`,
    });
  }

  actions.push({
    type: 'ORDER_DELTA',
    amount: right ? C.rightVerdictOrder : C.wrongVerdictOrder,
    reason: right ? 'a case closed' : 'a verdict people did not believe',
  });

  // The player is never told outright whether they were right. The silo's
  // reaction is the only signal, and it is ambiguous on purpose.
  actions.push({
    type: 'LOG',
    entry: {
      kind: 'crime',
      text: right
        ? `The verdict on ${fullName(accused)} was accepted. The floors are quieter than they were.`
        : `The verdict on ${fullName(accused)} has not settled anything. People are still talking.`,
      data: { citizenId: accusedId },
    },
  });
  return actions;
}

// -------------------------------------------------------------- uprising ---

/**
 * Order below the threshold for three consecutive days rolls for an uprising.
 * It resolves through the same combat function as the wasteland, loyalists
 * against dissidents, and the log names both sides — because winning it is
 * supposed to feel bad.
 */
function checkUprising(state, rng) {
  if (state.order.daysBelowThreshold < O.uprisingConsecutiveDays) return [];
  if (!rng.chance(O.uprisingChancePerDay)) return [];

  const loyal = [];
  const rebel = [];
  for (const id of state.citizenIds) {
    const c = state.citizens[id];
    if (!c || !isInside(c) || c.age < BAL.citizens.workingAgeMin) continue;
    if (c.traits.includes('loyalist')) loyal.push(c);
    else if (isDissident(c) || c.morale < 25) rebel.push(c);
    else if (c.morale < 45 && rng.chance(0.4)) rebel.push(c);
    else loyal.push(c);
  }

  if (rebel.length < 4) return [];

  const rebelForce = {
    id: 'uprising',
    name: 'the rising',
    displayName: 'the rising',
    def: { human: true, flee: 0.9, count: [rebel.length, rebel.length] },
    count: rebel.length,
    level: 1,
    modifier: null,
    human: true,
    // Rebels fight with what they can carry, not with the armoury.
    power: rebel.reduce((a, c) => a + (4 + (c.skills.combat || 0) * 0.3) * (c.health / 100), 0),
  };

  const res = resolveCombat(state, loyal.map((c) => c.id), rebelForce, {
    battleId: `uprising-${state.clock.day}`,
    ambush: -0.15,
    terrain: 0,
  });

  const actions = [
    {
      type: 'LOG',
      entry: {
        kind: 'alert',
        text: `Order has collapsed. ${rebel.length} residents are barricaded on the residential floors.`,
      },
    },
  ];

  actions.push({ type: 'LOG_MANY', entries: res.log.filter(Boolean).map((text) => ({ kind: 'combat', text })) });
  actions.push(...applyResolution(state, res, { context: 'uprising', kiaKind: 'killed in uprising' }));

  // The rebel dead are your people too, and they get named.
  const rebelLosses = Math.round(rebel.length * (res.outcome.win ? 0.45 : 0.15));
  const fallen = rng.sample(rebel, rebelLosses);
  for (const c of fallen) {
    actions.push({
      type: 'CITIZEN_DIE',
      id: c.id,
      cause: 'killed in uprising',
      text: `${fullName(c)}, ${Math.floor(c.age)}, was killed on the residential floors. They were unarmed.`,
    });
  }

  if (res.outcome.win) {
    actions.push({ type: 'ORDER_SET', value: 45 });
    actions.push({
      type: 'LOG',
      entry: {
        kind: 'alert',
        text:
          'The rising is over. Order has been restored, at the cost of people who lived here, ' +
          'were fed here, and were buried here by the people who shot them.',
      },
    });
    actions.push({ type: 'MORALE_ALL', amount: -14 });
  } else {
    actions.push({ type: 'ORDER_SET', value: 20 });
    actions.push({
      type: 'GAME_OVER',
      reason: 'deposed',
      text:
        'The rising took the admin floor. You are no longer the mayor of Silo 12. ' +
        'Somebody else is writing in this log now.',
    });
  }

  actions.push({ type: 'ORDER_STREAK', days: 0 });
  return actions;
}

// ---------------------------------------------------------------- helpers ---

function nameOf(state, id) {
  const c = state.citizens[id];
  return c ? fullName(c) : 'the deceased';
}

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

export { policyEffects, POLICIES, CRIMES };
export default { simulateDay, policyCapacity, canTogglePolicy, deliverVerdict };
