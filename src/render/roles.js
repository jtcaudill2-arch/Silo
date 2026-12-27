/** roles.js - what somebody is doing, and what they wear to do it. Derived, never stored. */
import { BAL } from '../config/balance.js';

/**
 * On duty is not the same as `status === 'working'`: a garrison squad standing
 * watch is 'training', and it is at its post. economy.js draws the same line.
 */
export function onDuty(c) {
  return c.status === 'working' || c.status === 'training';
}

/**
 * What somebody is doing, in the order a glance should read it. The caller says
 * what is not on the record: a raid at the door, who is standing next to them,
 * whether it is night.
 */
export function citizenAction(c, ctx = {}) {
  if (ctx.fighting) return 'fight';
  if (c.health < BAL.render.injuredBelowHealth) return 'injured';
  if (ctx.sleeping) return 'sleep';
  if (onDuty(c) && !ctx.offPost && !ctx.moving) return 'work';
  if (ctx.talking) return 'talk';
  if (ctx.moving) return 'walk';
  return 'idle';
}

const SKILL_ROLE = {
  farming: 'farmer', mechanics: 'mechanic', engineering: 'engineer', medicine: 'medic', admin: 'deputy', combat: 'militia', science: 'scientist',
};

/**
 * Which clothes. Sickness and a suit outrank a job, and being at a post outranks
 * age: the question the cross-section answers is who is working.
 */
export function citizenRole(c, skill = null) {
  if (c.radiation >= BAL.citizens.radiation.sicknessThreshold) return 'irradiated';
  if (c.status === 'expedition') return 'hazmat';
  if (onDuty(c)) return c.squadId != null ? 'militia' : SKILL_ROLE[skill] || 'base';
  if (c.age < BAL.citizens.workingAgeMin) return 'child';
  if (c.age >= BAL.citizens.vitality.declineSteepAge) return 'elder';
  return 'resident';
}

/** The marks their record leaves on them. */
export function condition(c) {
  const t = c.traits || [];
  return {
    sick: c.radiation >= BAL.citizens.radiation.sicknessThreshold,
    bandage: c.health < BAL.render.injuredBelowHealth && c.status !== 'dead',
    scar: t.includes('scarred'),
    pale: c.status === 'dead',
  };
}
