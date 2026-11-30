import * as THREE from 'three';
import {
  EnemyAIPhaseHooks,
  EnemyMemoryState,
  EnemySpawnConfig,
  TacticalDecisionResult,
} from './types';

export interface TacticalEvaluationInput {
  config: EnemySpawnConfig;
  enemyPos: THREE.Vector3;
  memory: Readonly<EnemyMemoryState>;
  canSeePlayer: boolean;
  distToPlayer: number;
  healthRatio: number;
  coverCooldownTimer: number;
  hasActiveCover: boolean;
  canRetreatToSafeCover: boolean;
  isLowPreset: boolean;
  phaseHooks?: EnemyAIPhaseHooks;
  /** 0..1 squad morale (see computeSquadMorale). Computed here if omitted. */
  morale?: number;
}

/**
 * Morale drops with personal injury, teammates the enemy has actually SEEN die,
 * and being under fire; it recovers slightly with living allies nearby.
 * Low morale makes soldiers hunker down / fall back instead of pushing into the player.
 * Uses only observed information (no omniscience).
 */
export function computeSquadMorale(
  memory: Readonly<EnemyMemoryState>,
  healthRatio: number
): number {
  let dead = 0;
  let alive = 0;
  const mates = memory.teammates;
  for (let i = 0; i < mates.length; i++) {
    const slot = mates[i];
    if (!slot.active) continue;
    if (slot.knownDead) dead++;
    else if (slot.alive) alive++;
  }
  let morale = 0.5 + 0.5 * healthRatio - 0.2 * dead + 0.06 * Math.min(alive, 3);
  if (memory.underFireTimer > 0.5) morale -= 0.08;
  return morale < 0 ? 0 : morale > 1 ? 1 : morale;
}

/**
 * Rule-based, zero-allocation tactical decision evaluator.
 * Decisions depend strictly on current situational awareness & memory
 * (no random dice rolls or omniscient tracking), with clean extension slots
 * for future Phases 2–5.
 */
export function evaluateTacticalDecision(
  input: TacticalEvaluationInput,
  outDecision: TacticalDecisionResult
): TacticalDecisionResult {
  const {
    config,
    memory,
    canSeePlayer,
    distToPlayer,
    healthRatio,
    coverCooldownTimer,
    hasActiveCover,
    canRetreatToSafeCover,
    isLowPreset,
    phaseHooks,
  } = input;
  const morale = input.morale ?? computeSquadMorale(memory, healthRatio);

  const hasKnownThreat = memory.hasLastKnownPlayer || memory.hasGunfireLocation;
  const threatX = memory.hasLastKnownPlayer
    ? memory.lastKnownX
    : memory.lastGunfireX;
  const threatY = memory.hasLastKnownPlayer
    ? memory.lastKnownY
    : memory.lastGunfireY;
  const threatZ = memory.hasLastKnownPlayer
    ? memory.lastKnownZ
    : memory.lastGunfireZ;

  // Phase 4 future hook slot: allows grenade/hazard override when implemented later
  if (phaseHooks?.advancedCombat?.evaluateDangerOverride) {
    const overridden = phaseHooks.advancedCombat.evaluateDangerOverride(
      config.id,
      input.enemyPos,
      outDecision
    );
    if (overridden) return outDecision;
  }

  // 1. Critical Damage Retreat: seek safe fallback cover away from known threat
  if (
    (healthRatio <= 0.28 || (morale < 0.2 && healthRatio < 0.55)) &&
    (canSeePlayer || memory.underFireTimer > 0) &&
    coverCooldownTimer <= 0 &&
    canRetreatToSafeCover
  ) {
    outDecision.action = 'RETREAT';
    outDecision.hasTarget = hasKnownThreat;
    outDecision.targetX = threatX;
    outDecision.targetY = threatY;
    outDecision.targetZ = threatZ;
    outDecision.urgency = 1.0;
    outDecision.reason = 'critical_hp';
    phaseHooks?.squad?.evaluateSquadDirective?.(config.id, outDecision, memory);
    return outDecision;
  }

  // 2. Request Teammate Support when engaging or taking fire & radio off cooldown
  if (
    (canSeePlayer || memory.underFireTimer > 0.5) &&
    memory.supportCooldownTimer <= 0 &&
    hasKnownThreat
  ) {
    outDecision.action = 'REQUEST_SUPPORT';
    outDecision.hasTarget = true;
    outDecision.targetX = threatX;
    outDecision.targetY = threatY;
    outDecision.targetZ = threatZ;
    outDecision.urgency = 0.92;
    outDecision.reason = canSeePlayer ? 'visual' : 'damage';
    phaseHooks?.squad?.evaluateSquadDirective?.(config.id, outDecision, memory);
    return outDecision;
  }

  // 3. Take Cover when under direct fire or moderately wounded in firefight
  if (
    !hasActiveCover &&
    coverCooldownTimer <= 0 &&
    ((memory.underFireTimer > 0 && healthRatio < 0.78) ||
      (canSeePlayer &&
        (healthRatio < 0.65 ||
          (!isLowPreset && distToPlayer > 5.0 && memory.underFireTimer > 0.4) ||
          (morale < 0.45 && distToPlayer > 4.0))))
  ) {
    outDecision.action = 'TAKE_COVER';
    outDecision.hasTarget = hasKnownThreat;
    outDecision.targetX = threatX;
    outDecision.targetY = threatY;
    outDecision.targetZ = threatZ;
    outDecision.urgency = 0.88;
    outDecision.reason = memory.underFireTimer > 0 ? 'damage' : 'visual';
    phaseHooks?.squad?.evaluateSquadDirective?.(config.id, outDecision, memory);
    return outDecision;
  }

  // 4. Attack when a clear visual opportunity exists within effective combat range
  if (canSeePlayer && distToPlayer <= config.combat.effectiveRangeMeters) {
    outDecision.action = 'ATTACK';
    outDecision.hasTarget = true;
    outDecision.targetX = memory.lastKnownX;
    outDecision.targetY = memory.lastKnownY;
    outDecision.targetZ = memory.lastKnownZ;
    outDecision.urgency = 0.85;
    outDecision.reason = 'visual';
    phaseHooks?.squad?.evaluateSquadDirective?.(config.id, outDecision, memory);
    return outDecision;
  }

  // 5. Search player's last known position (especially if player slipped behind cover)
  if (
    !canSeePlayer &&
    memory.hasLastKnownPlayer &&
    (memory.disappearedBehindCover ||
      memory.lastStimulusKind === 'visual' ||
      memory.lastStimulusKind === 'damage')
  ) {
    outDecision.action = 'SEARCH';
    outDecision.hasTarget = true;
    outDecision.targetX = memory.lastKnownX;
    outDecision.targetY = memory.lastKnownY;
    outDecision.targetZ = memory.lastKnownZ;
    outDecision.urgency = memory.disappearedBehindCover ? 0.76 : 0.68;
    outDecision.reason = memory.lastStimulusKind;
    phaseHooks?.squad?.evaluateSquadDirective?.(config.id, outDecision, memory);
    return outDecision;
  }

  // 6. Investigate suspicious activity (gunfire, footsteps, fallen teammate, callout)
  if (!canSeePlayer && hasKnownThreat) {
    outDecision.action = 'INVESTIGATE';
    outDecision.hasTarget = true;
    outDecision.targetX = threatX;
    outDecision.targetY = threatY;
    outDecision.targetZ = threatZ;
    outDecision.urgency = memory.hasGunfireLocation ? 0.7 : 0.55;
    outDecision.reason = memory.hasLastKnownPlayer
      ? memory.lastStimulusKind
      : 'gunshot';
    phaseHooks?.squad?.evaluateSquadDirective?.(config.id, outDecision, memory);
    return outDecision;
  }

  // 7. Patrol / Idle when no threat or suspicious activity exists
  outDecision.action = 'PATROL';
  outDecision.hasTarget = false;
  outDecision.targetX = config.spawnX;
  outDecision.targetY = config.spawnY;
  outDecision.targetZ = config.spawnZ;
  outDecision.urgency = 0.1;
  outDecision.reason = 'patrol';
  phaseHooks?.squad?.evaluateSquadDirective?.(config.id, outDecision, memory);
  return outDecision;
}
