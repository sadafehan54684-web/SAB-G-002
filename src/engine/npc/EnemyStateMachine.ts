import * as THREE from 'three';
import {
  CoverPoint,
  EnemyAIState,
  EnemySpawnConfig,
  PerceptionStimulusKind,
  TacticalDecisionResult,
  TacticalDecisionType,
} from './types';

export interface EnemyBlackboard {
  state: EnemyAIState;
  stateElapsed: number;
  waypointIndex: number;
  waypointPauseTimer: number;
  isWaitingAtWaypoint: boolean;
  alertTimer: number;
  investigateTimer: number;
  lostSightTimer: number;
  coverHoldTimer: number;
  coverCooldownTimer: number;
  takeDamageAlertTimer: number;
  lastKnownX: number;
  lastKnownY: number;
  lastKnownZ: number;
  hasLastKnown: boolean;
  activeCover: CoverPoint | null;
  decision: TacticalDecisionType;
  isRetreating: boolean;
  investigateReason: PerceptionStimulusKind | 'patrol' | 'critical_hp';
  pendingInvestigation: boolean;
}

export function createInitialBlackboard(config: EnemySpawnConfig): EnemyBlackboard {
  return {
    state: config.waypoints.length > 0 ? EnemyAIState.PATROL : EnemyAIState.IDLE,
    stateElapsed: 0,
    waypointIndex: 0,
    waypointPauseTimer: 0,
    isWaitingAtWaypoint: false,
    alertTimer: 0,
    investigateTimer: 0,
    lostSightTimer: 0,
    coverHoldTimer: 0,
    coverCooldownTimer: 0,
    takeDamageAlertTimer: 0,
    lastKnownX: config.spawnX,
    lastKnownY: config.spawnY,
    lastKnownZ: config.spawnZ,
    hasLastKnown: false,
    activeCover: null,
    decision: 'PATROL',
    isRetreating: false,
    investigateReason: 'patrol',
    pendingInvestigation: false,
  };
}

/**
 * Evaluates clean transitions across all 9 EnemyAIState values:
 * IDLE, PATROL, ALERT, INVESTIGATE, CHASE, ATTACK, TAKE_COVER,
 * RETURN_TO_PATROL, and DEAD.
 * Driven deterministically by perception, memory, and TacticalDecisionResult.
 */
export function evaluateEnemyStateTransitions(
  bb: EnemyBlackboard,
  config: EnemySpawnConfig,
  enemyPos: THREE.Vector3,
  playerAlive: boolean,
  canSeePlayer: boolean,
  distToPlayer: number,
  healthRatio: number,
  isLowPreset: boolean,
  tryAcquireCover: () => CoverPoint | null,
  releaseCover: () => void,
  onCombatSpotted: () => void,
  tacticalDecision?: TacticalDecisionResult,
  tryAcquireFallbackCover?: () => CoverPoint | null,
  disappearedBehindCover = false
): void {
  if (bb.state === EnemyAIState.DEAD) {
    return;
  }

  const transitionTo = (next: EnemyAIState): void => {
    if (bb.state === next) return;
    if (bb.state === EnemyAIState.TAKE_COVER && next !== EnemyAIState.TAKE_COVER) {
      releaseCover();
      bb.isRetreating = false;
    }
    bb.state = next;
    bb.stateElapsed = 0;
    bb.isWaitingAtWaypoint = false;
  };

  if (!playerAlive) {
    bb.hasLastKnown = false;
    bb.pendingInvestigation = false;
    bb.isRetreating = false;
    if (
      bb.state !== EnemyAIState.IDLE &&
      bb.state !== EnemyAIState.PATROL &&
      bb.state !== EnemyAIState.RETURN_TO_PATROL
    ) {
      transitionTo(
        config.waypoints.length > 0 ? EnemyAIState.RETURN_TO_PATROL : EnemyAIState.IDLE
      );
    }
    return;
  }

  if (tacticalDecision) {
    bb.decision = tacticalDecision.action;
    if (tacticalDecision.hasTarget) {
      bb.investigateReason = tacticalDecision.reason;
    }
  }

  // Critical-health retreat when a safe fallback cover route exists
  if (
    tacticalDecision?.action === 'RETREAT' &&
    bb.state !== EnemyAIState.TAKE_COVER &&
    bb.coverCooldownTimer <= 0 &&
    tryAcquireFallbackCover
  ) {
    const retreatCover = tryAcquireFallbackCover();
    if (retreatCover) {
      bb.activeCover = retreatCover;
      bb.coverHoldTimer = 3.2;
      bb.coverCooldownTimer = 8.5;
      bb.isRetreating = true;
      transitionTo(EnemyAIState.TAKE_COVER);
      return;
    }
  }

  // If damaged by unseen player, immediately spin toward threat direction & alert
  if (bb.takeDamageAlertTimer > 0 && !canSeePlayer) {
    if (
      bb.state === EnemyAIState.IDLE ||
      bb.state === EnemyAIState.PATROL ||
      bb.state === EnemyAIState.RETURN_TO_PATROL
    ) {
      transitionTo(EnemyAIState.ALERT);
      bb.alertTimer = 0.4;
      onCombatSpotted();
      return;
    }
  }

  switch (bb.state) {
    case EnemyAIState.IDLE:
    case EnemyAIState.PATROL: {
      if (canSeePlayer) {
        bb.alertTimer = Math.max(0.18, config.combat.reactionDelaySec * 0.65);
        bb.pendingInvestigation = false;
        transitionTo(EnemyAIState.ALERT);
        onCombatSpotted();
      } else if (bb.pendingInvestigation && bb.hasLastKnown) {
        bb.pendingInvestigation = false;
        bb.alertTimer = 0.35;
        transitionTo(EnemyAIState.ALERT);
      } else if (
        bb.state === EnemyAIState.IDLE &&
        config.waypoints.length > 0 &&
        bb.stateElapsed > 1.5
      ) {
        transitionTo(EnemyAIState.PATROL);
      }
      break;
    }

    case EnemyAIState.ALERT: {
      if (canSeePlayer) {
        if (bb.alertTimer <= 0) {
          if (distToPlayer <= config.combat.effectiveRangeMeters * 0.92) {
            transitionTo(EnemyAIState.ATTACK);
          } else {
            transitionTo(EnemyAIState.CHASE);
          }
        }
      } else if (bb.alertTimer <= 0) {
        if (bb.hasLastKnown) {
          bb.investigateTimer = 5.2;
          transitionTo(EnemyAIState.INVESTIGATE);
        } else {
          transitionTo(EnemyAIState.RETURN_TO_PATROL);
        }
      }
      break;
    }

    case EnemyAIState.ATTACK: {
      if (!canSeePlayer) {
        const lostThreshold = disappearedBehindCover ? 0.75 : 1.15;
        if (bb.lostSightTimer > lostThreshold) {
          if (bb.hasLastKnown) {
            const dx = bb.lastKnownX - enemyPos.x;
            const dz = bb.lastKnownZ - enemyPos.z;
            if (dx * dx + dz * dz < 2.2 * 2.2) {
              bb.investigateTimer = 4.6;
              transitionTo(EnemyAIState.INVESTIGATE);
            } else {
              transitionTo(EnemyAIState.CHASE);
            }
          } else {
            bb.investigateTimer = 3.8;
            transitionTo(EnemyAIState.INVESTIGATE);
          }
        }
        break;
      }

      // Take cover under heavy damage or tactical decision under fire
      const wantsCover =
        tacticalDecision?.action === 'TAKE_COVER' ||
        healthRatio < 0.65 ||
        (!isLowPreset && bb.stateElapsed > 4.2);

      if (bb.coverCooldownTimer <= 0 && wantsCover) {
        const cov = tryAcquireCover();
        if (cov) {
          bb.coverHoldTimer = 2.6;
          bb.coverCooldownTimer = 7.5;
          bb.isRetreating = false;
          transitionTo(EnemyAIState.TAKE_COVER);
          break;
        }
      }

      if (distToPlayer > config.combat.effectiveRangeMeters) {
        transitionTo(EnemyAIState.CHASE);
      }
      break;
    }

    case EnemyAIState.CHASE: {
      if (canSeePlayer) {
        if (distToPlayer <= config.combat.preferredAttackDist + 3.0) {
          transitionTo(EnemyAIState.ATTACK);
        }
      } else {
        const dx = bb.lastKnownX - enemyPos.x;
        const dz = bb.lastKnownZ - enemyPos.z;
        if (dx * dx + dz * dz < 1.35 * 1.35 || bb.lostSightTimer > 4.8) {
          bb.investigateTimer = 4.5;
          transitionTo(EnemyAIState.INVESTIGATE);
        }
      }
      break;
    }

    case EnemyAIState.TAKE_COVER: {
      if (canSeePlayer && distToPlayer < 4.5 && !bb.isRetreating) {
        // Too close to sit behind barrier -> fight immediately unless retreating
        transitionTo(EnemyAIState.ATTACK);
        break;
      }
      if (!bb.activeCover || bb.coverHoldTimer <= 0) {
        if (canSeePlayer) {
          transitionTo(EnemyAIState.ATTACK);
        } else if (bb.hasLastKnown) {
          bb.investigateTimer = 4.2;
          transitionTo(EnemyAIState.INVESTIGATE);
        } else {
          transitionTo(EnemyAIState.RETURN_TO_PATROL);
        }
      }
      break;
    }

    case EnemyAIState.INVESTIGATE: {
      if (canSeePlayer) {
        onCombatSpotted();
        transitionTo(
          distToPlayer <= config.combat.effectiveRangeMeters
            ? EnemyAIState.ATTACK
            : EnemyAIState.CHASE
        );
      } else if (bb.investigateTimer <= 0 || !bb.hasLastKnown) {
        bb.hasLastKnown = false;
        transitionTo(EnemyAIState.RETURN_TO_PATROL);
      }
      break;
    }

    case EnemyAIState.RETURN_TO_PATROL: {
      if (canSeePlayer) {
        bb.alertTimer = Math.max(0.16, config.combat.reactionDelaySec * 0.5);
        bb.pendingInvestigation = false;
        transitionTo(EnemyAIState.ALERT);
        onCombatSpotted();
        break;
      }
      if (bb.pendingInvestigation && bb.hasLastKnown) {
        bb.pendingInvestigation = false;
        bb.alertTimer = 0.3;
        transitionTo(EnemyAIState.ALERT);
        break;
      }
      const targetX =
        config.waypoints.length > 0 ? config.waypoints[0].x : config.spawnX;
      const targetZ =
        config.waypoints.length > 0 ? config.waypoints[0].z : config.spawnZ;
      const dx = targetX - enemyPos.x;
      const dz = targetZ - enemyPos.z;
      if (dx * dx + dz * dz < 1.1 * 1.1) {
        bb.waypointIndex = 0;
        bb.waypointPauseTimer = 1.0;
        transitionTo(
          config.waypoints.length > 0 ? EnemyAIState.PATROL : EnemyAIState.IDLE
        );
      }
      break;
    }
  }
}
