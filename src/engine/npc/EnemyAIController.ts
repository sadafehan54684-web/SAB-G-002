import * as THREE from 'three';
import { WeaponAudioSystem } from '../audio/WeaponAudioSystem';
import { CollisionWorld } from '../player/CollisionWorld';
import { GraphicsPreset } from '../types';
import {
  DamageableTarget,
  DamageHitContext,
} from '../weapon/types';
import { CoverPointSystem } from './CoverPointSystem';
import { EnemyCombatController } from './EnemyCombatController';
import { EnemyDetectionSystem } from './EnemyDetectionSystem';
import { EnemyMemorySystem } from './EnemyMemorySystem';
import {
  createInitialBlackboard,
  EnemyBlackboard,
  evaluateEnemyStateTransitions,
} from './EnemyStateMachine';
import { evaluateTacticalDecision } from './EnemyTacticalDecision';
import { NPCAnimationController } from './NPCAnimationController';
import { NPC_PRESET_TUNING } from './NPCConfig';
import {
  DetectionResult,
  EnemyAIPhaseHooks,
  EnemyAIState,
  EnemyMemoryState,
  EnemySoldierRig,
  EnemySpawnConfig,
  NPCAnimClip,
  NPCPresetTuning,
  SoundStimulusResult,
  TacticalDecisionResult,
  TargetStealthState,
} from './types';

const ENEMY_RADIUS = 0.34;
const ENEMY_HEIGHT = 1.76;
const ENEMY_STEP_HEIGHT = 0.24;

function shortestAngleDiff(from: number, to: number): number {
  let diff = (to - from) % (Math.PI * 2);
  if (diff > Math.PI) diff -= Math.PI * 2;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return diff;
}

export interface EnemyFeedbackListener {
  onDamagePopup: (
    x: number,
    y: number,
    z: number,
    label: string,
    isHeadshot: boolean,
    isHeal: boolean,
    isInterrupt: boolean
  ) => void;
  onDropMedkit: (x: number, y: number, z: number) => void;
  onRequestSupport?: (
    requester: EnemyAIController,
    x: number,
    y: number,
    z: number
  ) => void;
}

/**
 * Self-contained single Enemy AI agent integrating:
 * - State machine (IDLE, PATROL, ALERT, INVESTIGATE, CHASE, ATTACK, TAKE_COVER, RETURN_TO_PATROL, DEAD)
 * - Staggered visual + sound + fallen-ally perception & CollisionWorld obstacle occlusion
 * - Per-agent tactical memory (last known pos, cover disappearance, gunfire origin, teammate snapshots)
 * - Deterministic rule-based tactical decision making & realistic combat cadence
 */
export class EnemyAIController {
  public config: EnemySpawnConfig;
  public readonly rig: EnemySoldierRig;
  public readonly damageTarget: DamageableTarget;

  private readonly animator = new NPCAnimationController();
  private readonly combat = new EnemyCombatController();
  private readonly blackboard: EnemyBlackboard;
  private readonly memory = new EnemyMemorySystem();
  private readonly coverSystem: CoverPointSystem;
  private readonly detectionSystem: EnemyDetectionSystem;
  private readonly feedback: EnemyFeedbackListener | null;
  private phaseHooks?: EnemyAIPhaseHooks;

  private readonly position = new THREE.Vector3();
  private readonly prevPos = new THREE.Vector3();
  private readonly coverThreatPos = new THREE.Vector3();
  private bodyYaw = 0;
  private investigateSweepAnchorYaw = 0;
  private investigateArrivedAtSpot = false;
  private currentSpeed = 0;
  private health = 100;
  private damageTrailRatio = 1.0;
  private lastDamagedTimer = 0;

  private readonly initialHealKits = 1;
  private readonly healDurationSec = 2.4;
  private readonly healTotalAmount = 45;
  private healKitsRemaining = 1;
  private isHealing = false;
  private healElapsed = 0;
  private healApplied = 0;
  private healCooldownTimer = 0;

  private decisionAccumulator = 0;
  private stuckStrafeDir: -1 | 1 = 1;
  private stuckTimer = 0;
  private canSeePlayerCached = false;
  private distToPlayerCached = 999;

  private readonly detectionResult: DetectionResult = {
    canSeeTarget: false,
    distanceSq: 999999,
    distance: 999,
    inFov: false,
    hasLineOfSight: false,
    visibilityScore: 0,
    movementFactor: 1.0,
    blockedByObstacle: false,
  };

  private readonly soundResult: SoundStimulusResult = {
    heard: false,
    distance: 0,
    attenuation: 0,
    occludedByWall: false,
  };

  private readonly tacticalDecision: TacticalDecisionResult = {
    action: 'PATROL',
    targetX: 0,
    targetY: 0,
    targetZ: 0,
    hasTarget: false,
    urgency: 0,
    reason: 'patrol',
  };

  constructor(
    config: EnemySpawnConfig,
    rig: EnemySoldierRig,
    coverSystem: CoverPointSystem,
    detectionSystem: EnemyDetectionSystem,
    initialStaggerOffsetSec: number,
    feedback: EnemyFeedbackListener | null = null,
    phaseHooks?: EnemyAIPhaseHooks
  ) {
    this.config = config;
    this.rig = rig;
    this.coverSystem = coverSystem;
    this.detectionSystem = detectionSystem;
    this.feedback = feedback;
    this.phaseHooks = phaseHooks;
    this.blackboard = createInitialBlackboard(config);
    this.decisionAccumulator = initialStaggerOffsetSec;

    this.damageTarget = {
      id: config.id,
      minX: 0,
      maxX: 0,
      minY: 0,
      maxY: 0,
      minZ: 0,
      maxZ: 0,
      isActive: () => this.blackboard.state !== EnemyAIState.DEAD,
      applyDamage: (ctx) => this.handleIncomingDamage(ctx),
    };

    this.reset(initialStaggerOffsetSec);
  }

  public setPhaseHooks(hooks?: EnemyAIPhaseHooks): void {
    this.phaseHooks = hooks;
  }

  public isDead(): boolean {
    return this.blackboard.state === EnemyAIState.DEAD;
  }

  public getState(): EnemyAIState {
    return this.blackboard.state;
  }

  public getBlackboard(): Readonly<EnemyBlackboard> {
    return this.blackboard;
  }

  public getMemoryState(): Readonly<EnemyMemoryState> {
    return this.memory.getState();
  }

  public getTacticalDecision(): Readonly<TacticalDecisionResult> {
    return this.tacticalDecision;
  }

  public getPosition(): THREE.Vector3 {
    return this.position;
  }

  public getBodyYaw(): number {
    return this.bodyYaw;
  }

  public getHealth(): number {
    return this.health;
  }

  public getMaxHealth(): number {
    return this.config.maxHealth;
  }

  public getDamageTrailRatio(): number {
    return this.damageTrailRatio;
  }

  public isHealingActive(): boolean {
    return this.isHealing;
  }

  public getHealProgress(): number {
    return this.isHealing ? Math.min(1, this.healElapsed / this.healDurationSec) : 0;
  }

  public getHealKitsRemaining(): number {
    return this.healKitsRemaining;
  }

  public getLastDamagedTimer(): number {
    return this.lastDamagedTimer;
  }

  public canSeePlayer(): boolean {
    return this.canSeePlayerCached;
  }

  public getDistanceToPlayerCached(): number {
    return this.distToPlayerCached;
  }

  public alertToPosition(x: number, y: number, z: number): void {
    if (this.blackboard.state === EnemyAIState.DEAD) return;
    this.memory.recordSuspiciousSound('ally_callout', x, y, z, 0.9);
    this.blackboard.lastKnownX = x;
    this.blackboard.lastKnownY = y;
    this.blackboard.lastKnownZ = z;
    this.blackboard.hasLastKnown = true;
    this.blackboard.takeDamageAlertTimer = 6.0;
    this.investigateArrivedAtSpot = false;
    if (
      this.blackboard.state === EnemyAIState.IDLE ||
      this.blackboard.state === EnemyAIState.PATROL ||
      this.blackboard.state === EnemyAIState.RETURN_TO_PATROL
    ) {
      this.blackboard.state = EnemyAIState.CHASE;
      this.blackboard.stateElapsed = 0;
    }
  }

  /**
   * Evaluates whether a nearby sound (gunfire or footsteps) is heard through CollisionWorld.
   * Updates memory and schedules investigation at the sound origin without revealing live player position.
   */
  public onSoundStimulus(
    kind: 'gunshot' | 'footstep',
    x: number,
    y: number,
    z: number,
    baseRadiusMeters: number,
    collisionWorld: CollisionWorld
  ): boolean {
    if (this.blackboard.state === EnemyAIState.DEAD) return false;
    const hearingScale = this.phaseHooks?.difficulty?.hearingRangeScale ?? 1.0;
    const res = this.detectionSystem.evaluateSoundStimulus(
      this.position,
      x,
      y,
      z,
      baseRadiusMeters * hearingScale,
      collisionWorld,
      this.soundResult
    );
    if (!res.heard) return false;

    if (kind === 'gunshot') {
      this.memory.recordGunfire(x, y, z, Math.max(0.55, res.attenuation));
    } else {
      this.memory.recordSuspiciousSound(
        'footstep',
        x,
        y,
        z,
        Math.max(0.4, res.attenuation * 0.85)
      );
    }

    if (!this.canSeePlayerCached) {
      const mem = this.memory.getState();
      if (mem.hasLastKnownPlayer) {
        this.blackboard.lastKnownX = mem.lastKnownX;
        this.blackboard.lastKnownY = mem.lastKnownY;
        this.blackboard.lastKnownZ = mem.lastKnownZ;
        this.blackboard.hasLastKnown = true;
      } else if (mem.hasGunfireLocation) {
        this.blackboard.lastKnownX = mem.lastGunfireX;
        this.blackboard.lastKnownY = mem.lastGunfireY;
        this.blackboard.lastKnownZ = mem.lastGunfireZ;
        this.blackboard.hasLastKnown = true;
      }
      this.investigateArrivedAtSpot = false;

      if (
        this.blackboard.state === EnemyAIState.IDLE ||
        this.blackboard.state === EnemyAIState.PATROL ||
        this.blackboard.state === EnemyAIState.RETURN_TO_PATROL
      ) {
        this.blackboard.pendingInvestigation = true;
      } else if (this.blackboard.state === EnemyAIState.INVESTIGATE) {
        this.blackboard.investigateTimer = Math.max(this.blackboard.investigateTimer, 4.8);
      }
    }
    return true;
  }

  /**
   * Receives a tactical support radio callout from a nearby teammate.
   */
  public onSupportCallout(x: number, y: number, z: number): void {
    if (this.blackboard.state === EnemyAIState.DEAD) return;
    this.memory.recordSuspiciousSound('ally_callout', x, y, z, 0.85);
    if (!this.canSeePlayerCached) {
      const mem = this.memory.getState();
      if (mem.hasLastKnownPlayer) {
        this.blackboard.lastKnownX = mem.lastKnownX;
        this.blackboard.lastKnownY = mem.lastKnownY;
        this.blackboard.lastKnownZ = mem.lastKnownZ;
        this.blackboard.hasLastKnown = true;
        this.investigateArrivedAtSpot = false;
      }
      if (
        this.blackboard.state === EnemyAIState.IDLE ||
        this.blackboard.state === EnemyAIState.PATROL ||
        this.blackboard.state === EnemyAIState.RETURN_TO_PATROL
      ) {
        this.blackboard.pendingInvestigation = true;
      } else if (this.blackboard.state === EnemyAIState.INVESTIGATE) {
        this.blackboard.investigateTimer = Math.max(this.blackboard.investigateTimer, 5.2);
      }
    }
  }

  /**
   * Observes another squad enemy to track teammate positions and detect fallen allies within LOS.
   */
  public observeTeammate(
    ally: EnemyAIController,
    collisionWorld: CollisionWorld
  ): boolean {
    if (this.blackboard.state === EnemyAIState.DEAD || ally === this) {
      return false;
    }

    const allyPos = ally.getPosition();
    const alive = !ally.isDead();
    const dx = allyPos.x - this.position.x;
    const dz = allyPos.z - this.position.z;
    const distSq = dx * dx + dz * dz;

    if (alive) {
      if (distSq <= 22 * 22) {
        this.memory.recordTeammateObservation(
          ally.config.id,
          allyPos.x,
          allyPos.y,
          allyPos.z,
          true
        );
      }
      return false;
    }

    // Dead teammate detection: requires reasonable distance (<= 16m), FOV awareness, and unobstructed LOS
    if (distSq > 16.0 * 16.0) return false;

    const visible = this.detectionSystem.canObservePosition(
      this.position,
      this.bodyYaw,
      allyPos.x,
      allyPos.y,
      allyPos.z,
      16.0,
      this.config.fovHalfAngleRad,
      collisionWorld,
      4.2
    );
    if (!visible) return false;

    const newlySpottedDead = this.memory.recordTeammateObservation(
      ally.config.id,
      allyPos.x,
      allyPos.y,
      allyPos.z,
      false
    );
    if (!newlySpottedDead) return false;

    this.memory.recordSuspiciousSound(
      'ally_down',
      allyPos.x,
      allyPos.y,
      allyPos.z,
      0.95
    );
    if (!this.canSeePlayerCached) {
      this.blackboard.lastKnownX = allyPos.x;
      this.blackboard.lastKnownY = allyPos.y;
      this.blackboard.lastKnownZ = allyPos.z;
      this.blackboard.hasLastKnown = true;
      this.investigateArrivedAtSpot = false;
      if (
        this.blackboard.state === EnemyAIState.IDLE ||
        this.blackboard.state === EnemyAIState.PATROL ||
        this.blackboard.state === EnemyAIState.RETURN_TO_PATROL
      ) {
        this.blackboard.pendingInvestigation = true;
      } else if (this.blackboard.state === EnemyAIState.INVESTIGATE) {
        this.blackboard.investigateTimer = Math.max(this.blackboard.investigateTimer, 5.5);
      }
    }
    return true;
  }

  public reconfigure(nextConfig: EnemySpawnConfig, staggerOffsetSec = 0): void {
    this.coverSystem.releaseForEnemy(this.config.id);
    this.config = nextConfig;
    this.reset(staggerOffsetSec);
  }

  public reset(staggerOffsetSec = 0): void {
    this.position.set(this.config.spawnX, this.config.spawnY, this.config.spawnZ);
    this.prevPos.copy(this.position);
    this.bodyYaw = this.config.spawnYaw;
    this.investigateSweepAnchorYaw = this.config.spawnYaw;
    this.investigateArrivedAtSpot = false;
    this.currentSpeed = 0;
    this.health = this.config.maxHealth;
    this.damageTrailRatio = 1.0;
    this.lastDamagedTimer = 0;
    this.healKitsRemaining = this.initialHealKits;
    this.isHealing = false;
    this.healElapsed = 0;
    this.healApplied = 0;
    this.healCooldownTimer = 0;
    this.canSeePlayerCached = false;
    this.distToPlayerCached = 999;
    this.decisionAccumulator = staggerOffsetSec;
    this.stuckTimer = 0;

    const fresh = createInitialBlackboard(this.config);
    Object.assign(this.blackboard, fresh);
    this.memory.reset(this.config.spawnX, this.config.spawnY, this.config.spawnZ);

    this.tacticalDecision.action = this.config.waypoints.length > 0 ? 'PATROL' : 'PATROL';
    this.tacticalDecision.targetX = this.config.spawnX;
    this.tacticalDecision.targetY = this.config.spawnY;
    this.tacticalDecision.targetZ = this.config.spawnZ;
    this.tacticalDecision.hasTarget = false;
    this.tacticalDecision.urgency = 0.1;
    this.tacticalDecision.reason = 'patrol';

    this.animator.reset();
    this.combat.reset();

    this.rig.root.visible = true;
    this.rig.root.position.copy(this.position);
    this.rig.root.rotation.y = this.bodyYaw;
    this.rig.pelvis.position.set(0, 0.92, 0);
    this.rig.pelvis.rotation.set(0, 0, 0);
    this.rig.spine.rotation.set(0, 0, 0);
    this.rig.neck.rotation.set(0, 0, 0);
    this.rig.leftHip.rotation.set(0, 0, 0);
    this.rig.rightHip.rotation.set(0, 0, 0);
    this.rig.leftKnee.rotation.set(0.05, 0, 0);
    this.rig.rightKnee.rotation.set(0.05, 0, 0);
    this.rig.leftAnkle.rotation.set(0, 0, 0);
    this.rig.rightAnkle.rotation.set(0, 0, 0);
    this.rig.syncPose?.();
    this.rig.muzzleFlashMesh.visible = false;
    this.rig.healIndicatorGroup.visible = false;

    this.syncDamageTargetBounds();
  }

  public applyPreset(preset: GraphicsPreset): void {
    const tuning = NPC_PRESET_TUNING[preset];
    for (let i = 0; i < this.rig.allMeshes.length; i++) {
      this.rig.allMeshes[i].castShadow = tuning.castShadows;
    }
    for (let i = 0; i < this.rig.detailMeshes.length; i++) {
      this.rig.detailMeshes[i].visible = tuning.showDetailAccents;
    }
    if (!tuning.enableEnemyMuzzleFlash) {
      this.rig.muzzleFlashMesh.visible = false;
    }
  }

  private handleIncomingDamage(ctx: DamageHitContext): void {
    if (this.blackboard.state === EnemyAIState.DEAD) return;

    this.health = Math.max(0, this.health - ctx.damage);
    this.lastDamagedTimer = 5.0;
    this.animator.triggerHitReaction();

    const isHeadshot = Boolean(ctx.isHeadshot);
    this.feedback?.onDamagePopup(
      ctx.hitX,
      ctx.hitY + 0.14,
      ctx.hitZ,
      isHeadshot ? `CRIT -${Math.round(ctx.damage)}` : `-${Math.round(ctx.damage)}`,
      isHeadshot,
      false,
      false
    );

    if (this.isHealing && this.health > 0) {
      this.isHealing = false;
      this.healCooldownTimer = 5.5;
      this.rig.healIndicatorGroup.visible = false;
      this.feedback?.onDamagePopup(
        this.position.x,
        this.position.y + 1.98,
        this.position.z,
        'INTERRUPTED',
        false,
        false,
        true
      );
    }

    // Estimate general threat origin backward along incoming shot vector (no omniscient leak)
    const approxX = this.position.x - ctx.dirX * 10;
    const approxY = this.position.y;
    const approxZ = this.position.z - ctx.dirZ * 10;
    this.memory.recordIncomingDamage(approxX, approxY, approxZ);
    const mem = this.memory.getState();
    this.blackboard.lastKnownX = mem.lastKnownX;
    this.blackboard.lastKnownY = mem.lastKnownY;
    this.blackboard.lastKnownZ = mem.lastKnownZ;
    this.blackboard.hasLastKnown = mem.hasLastKnownPlayer;
    this.blackboard.takeDamageAlertTimer = 2.2;
    this.investigateArrivedAtSpot = false;

    if (this.health <= 0) {
      this.blackboard.state = EnemyAIState.DEAD;
      this.blackboard.stateElapsed = 0;
      this.currentSpeed = 0;
      this.isHealing = false;
      this.rig.muzzleFlashMesh.visible = false;
      this.rig.healIndicatorGroup.visible = false;
      this.coverSystem.releaseForEnemy(this.config.id);
      if (this.healKitsRemaining > 0) {
        this.healKitsRemaining = 0;
        this.feedback?.onDropMedkit(this.position.x, this.position.y, this.position.z);
      }
    }
  }

  public update(
    dt: number,
    tuning: NPCPresetTuning,
    playerPos: THREE.Vector3,
    playerChestYOffset: number,
    playerTarget: DamageableTarget | null,
    playerAlive: boolean,
    collisionWorld: CollisionWorld,
    audioSystem: WeaponAudioSystem,
    playerStealth?: TargetStealthState
  ): void {
    const bb = this.blackboard;
    bb.stateElapsed += dt;

    const healthRatio = this.health / Math.max(1, this.config.maxHealth);
    this.damageTrailRatio = THREE.MathUtils.damp(this.damageTrailRatio, healthRatio, 4.5, dt);

    if (bb.state === EnemyAIState.DEAD) {
      this.combat.updateVisualTimers(dt, this.rig, false);
      this.animator.updateEnemy(
        this.rig,
        NPCAnimClip.DEATH,
        dt,
        0,
        false,
        tuning.preset === GraphicsPreset.LOW
      );
      return;
    }

    // Countdown timers & memory decay
    this.memory.tick(dt);
    if (bb.waypointPauseTimer > 0) bb.waypointPauseTimer = Math.max(0, bb.waypointPauseTimer - dt);
    if (bb.alertTimer > 0) bb.alertTimer = Math.max(0, bb.alertTimer - dt);
    if (bb.investigateTimer > 0) bb.investigateTimer = Math.max(0, bb.investigateTimer - dt);
    if (bb.coverHoldTimer > 0) bb.coverHoldTimer = Math.max(0, bb.coverHoldTimer - dt);
    if (bb.coverCooldownTimer > 0) bb.coverCooldownTimer = Math.max(0, bb.coverCooldownTimer - dt);
    if (bb.takeDamageAlertTimer > 0) {
      bb.takeDamageAlertTimer = Math.max(0, bb.takeDamageAlertTimer - dt);
    }
    if (this.lastDamagedTimer > 0) {
      this.lastDamagedTimer = Math.max(0, this.lastDamagedTimer - dt);
    }
    if (this.healCooldownTimer > 0) {
      this.healCooldownTimer = Math.max(0, this.healCooldownTimer - dt);
    }

    // Distance-based AI tick throttling for mobile CPU headroom
    const dxP = playerPos.x - this.position.x;
    const dzP = playerPos.z - this.position.z;
    const distToPlayer = Math.hypot(dxP, dzP);
    this.distToPlayerCached = distToPlayer;

    const decisionInterval =
      distToPlayer > tuning.fullDetailAiRangeMeters
        ? tuning.aiDecisionIntervalSec * 2.5
        : tuning.aiDecisionIntervalSec;

    this.decisionAccumulator += dt;
    if (this.decisionAccumulator >= decisionInterval) {
      this.decisionAccumulator = 0;

      const ignoreFov =
        bb.state === EnemyAIState.ALERT ||
        bb.state === EnemyAIState.ATTACK ||
        bb.state === EnemyAIState.CHASE ||
        bb.state === EnemyAIState.TAKE_COVER ||
        bb.takeDamageAlertTimer > 0;

      const visionScale = this.phaseHooks?.difficulty?.visionRangeScale ?? 1.0;
      const reactionScale = this.phaseHooks?.difficulty?.reactionDelayScale ?? 1.0;

      const det = playerAlive
        ? this.detectionSystem.evaluate(
            this.position,
            this.bodyYaw,
            playerPos,
            playerChestYOffset,
            this.config.detectionRange * visionScale,
            this.config.fovHalfAngleRad,
            collisionWorld,
            this.detectionResult,
            ignoreFov,
            playerStealth
          )
        : this.detectionResult;

      if (!playerAlive) {
        det.canSeeTarget = false;
        det.blockedByObstacle = false;
        this.memory.clearPlayerMemory();
      }

      const wasSeeingBefore = this.canSeePlayerCached;
      this.canSeePlayerCached = det.canSeeTarget;

      if (det.canSeeTarget) {
        if (!wasSeeingBefore) {
          if (
            bb.state === EnemyAIState.ATTACK ||
            bb.state === EnemyAIState.CHASE ||
            bb.state === EnemyAIState.INVESTIGATE
          ) {
            this.combat.notifySightRegained(this.config.combat, reactionScale);
          } else {
            this.combat.notifyTargetAcquired(this.config.combat, reactionScale);
          }
        }
        this.memory.recordVisualContact(playerPos.x, playerPos.y, playerPos.z);
        bb.lostSightTimer = 0;
        bb.lastKnownX = playerPos.x;
        bb.lastKnownY = playerPos.y;
        bb.lastKnownZ = playerPos.z;
        bb.hasLastKnown = true;
        this.investigateArrivedAtSpot = false;
      } else {
        this.memory.recordVisualLost(Boolean(det.blockedByObstacle));
        bb.lostSightTimer += decisionInterval;

        const memSnap = this.memory.getState();
        if (!memSnap.hasLastKnownPlayer && !memSnap.hasGunfireLocation) {
          bb.hasLastKnown = false;
        }
      }

      const mem = this.memory.getState();
      const canRetreatToSafeCover =
        healthRatio <= 0.28 &&
        bb.coverCooldownTimer <= 0 &&
        (det.canSeeTarget || mem.underFireTimer > 0);

      evaluateTacticalDecision(
        {
          config: this.config,
          enemyPos: this.position,
          memory: mem,
          canSeePlayer: det.canSeeTarget,
          distToPlayer,
          healthRatio,
          coverCooldownTimer: bb.coverCooldownTimer,
          hasActiveCover: bb.activeCover !== null,
          canRetreatToSafeCover,
          isLowPreset: tuning.preset === GraphicsPreset.LOW,
          phaseHooks: this.phaseHooks,
        },
        this.tacticalDecision
      );

      // Broadcast teammate support callout within squad range when decision requests support
      if (this.tacticalDecision.action === 'REQUEST_SUPPORT') {
        this.memory.recordSupportCallSent(9.0);
        this.feedback?.onRequestSupport?.(
          this,
          this.tacticalDecision.targetX,
          this.tacticalDecision.targetY,
          this.tacticalDecision.targetZ
        );
      }

      // Update tactical threat vector from remembered / perceived position (never omniscient when unseen)
      const threatX = det.canSeeTarget ? playerPos.x : bb.lastKnownX;
      const threatY = det.canSeeTarget ? playerPos.y : bb.lastKnownY;
      const threatZ = det.canSeeTarget ? playerPos.z : bb.lastKnownZ;
      this.coverThreatPos.set(threatX, threatY, threatZ);

      evaluateEnemyStateTransitions(
        bb,
        this.config,
        this.position,
        playerAlive,
        det.canSeeTarget,
        distToPlayer,
        healthRatio,
        tuning.preset === GraphicsPreset.LOW,
        () => {
          const cov = this.coverSystem.acquireBestCover(
            this.config.id,
            this.position,
            this.coverThreatPos,
            collisionWorld,
            11.5,
            this.phaseHooks?.smartCover
          );
          bb.activeCover = cov;
          return cov;
        },
        () => {
          this.coverSystem.releaseForEnemy(this.config.id);
          bb.activeCover = null;
        },
        () => {
          this.combat.notifyTargetAcquired(this.config.combat, reactionScale);
        },
        this.tacticalDecision,
        () => {
          const cov = this.coverSystem.acquireFallbackCover(
            this.config.id,
            this.position,
            threatX,
            threatZ,
            collisionWorld
          );
          bb.activeCover = cov;
          return cov;
        },
        mem.disappearedBehindCover
      );

      // Tactical Enemy Medkit Usage: seek cover and heal when health drops below 45%
      if (
        !this.isHealing &&
        this.healKitsRemaining > 0 &&
        this.healCooldownTimer <= 0 &&
        this.health > 0 &&
        healthRatio < 0.45 &&
        playerAlive
      ) {
        if (bb.state !== EnemyAIState.TAKE_COVER) {
          const cov = this.coverSystem.acquireBestCover(
            this.config.id,
            this.position,
            this.coverThreatPos,
            collisionWorld,
            11.5,
            this.phaseHooks?.smartCover
          );
          if (cov) {
            bb.activeCover = cov;
            bb.coverHoldTimer = 2.9;
            bb.coverCooldownTimer = 7.5;
            bb.state = EnemyAIState.TAKE_COVER;
            bb.stateElapsed = 0;
          }
        }
        this.healKitsRemaining -= 1;
        this.isHealing = true;
        this.healElapsed = 0;
        this.healApplied = 0;
        audioSystem.playEnemyHealCue(distToPlayer);
        this.feedback?.onDamagePopup(
          this.position.x,
          this.position.y + 1.95,
          this.position.z,
          'MEDKIT',
          false,
          true,
          false
        );
      }
    }

    // Active enemy healing channel & 3D cross beacon update
    if (this.isHealing) {
      this.healElapsed += dt;
      const progress = Math.min(1, this.healElapsed / this.healDurationSec);
      const targetApplied = this.healTotalAmount * progress;
      const deltaHeal = Math.max(0, targetApplied - this.healApplied);
      this.healApplied = targetApplied;
      this.health = Math.min(this.config.maxHealth, this.health + deltaHeal);

      this.rig.healIndicatorGroup.visible = true;
      this.rig.healIndicatorGroup.rotation.y += dt * 3.2;
      this.rig.healIndicatorGroup.position.y = 2.0 + Math.sin(this.healElapsed * 6.0) * 0.05;

      if (progress >= 1 || this.health >= this.config.maxHealth) {
        this.isHealing = false;
        this.healElapsed = 0;
        this.healCooldownTimer = 8.0;
        this.rig.healIndicatorGroup.visible = false;
        this.feedback?.onDamagePopup(
          this.position.x,
          this.position.y + 1.98,
          this.position.z,
          `+${Math.round(this.healApplied)} HP`,
          false,
          true,
          false
        );
      }
    } else if (this.rig.healIndicatorGroup.visible) {
      this.rig.healIndicatorGroup.visible = false;
    }

    // Determine movement & facing targets per active AI state
    // STRICT RULE: never read live playerPos when !this.canSeePlayerCached!
    let moveTargetX = this.position.x;
    let moveTargetZ = this.position.z;
    let desiredMoveSpeed = 0;
    let faceTargetX = this.position.x + Math.sin(this.bodyYaw);
    let faceTargetZ = this.position.z + Math.cos(this.bodyYaw);
    let isAiming = false;
    let clip = NPCAnimClip.IDLE;

    switch (bb.state) {
      case EnemyAIState.IDLE: {
        clip = NPCAnimClip.IDLE;
        break;
      }

      case EnemyAIState.PATROL: {
        const wps = this.config.waypoints;
        if (wps.length > 0) {
          const wp = wps[bb.waypointIndex % wps.length];
          const wpDx = wp.x - this.position.x;
          const wpDz = wp.z - this.position.z;
          const wpDistSq = wpDx * wpDx + wpDz * wpDz;
          if (wpDistSq < 0.55 * 0.55) {
            if (!bb.isWaitingAtWaypoint) {
              bb.isWaitingAtWaypoint = true;
              bb.waypointPauseTimer = wp.pauseSec ?? 1.2;
            } else if (bb.waypointPauseTimer <= 0) {
              bb.isWaitingAtWaypoint = false;
              bb.waypointIndex = (bb.waypointIndex + 1) % wps.length;
            }
            clip = NPCAnimClip.IDLE;
          } else {
            bb.isWaitingAtWaypoint = false;
            moveTargetX = wp.x;
            moveTargetZ = wp.z;
            faceTargetX = wp.x;
            faceTargetZ = wp.z;
            desiredMoveSpeed = this.config.patrolSpeed;
            clip = NPCAnimClip.WALK;
          }
        }
        break;
      }

      case EnemyAIState.ALERT: {
        isAiming = true;
        clip = NPCAnimClip.AIM;
        faceTargetX = this.canSeePlayerCached ? playerPos.x : bb.lastKnownX;
        faceTargetZ = this.canSeePlayerCached ? playerPos.z : bb.lastKnownZ;
        break;
      }

      case EnemyAIState.ATTACK: {
        isAiming = true;
        clip = NPCAnimClip.AIM;
        faceTargetX = this.canSeePlayerCached ? playerPos.x : bb.lastKnownX;
        faceTargetZ = this.canSeePlayerCached ? playerPos.z : bb.lastKnownZ;
        if (
          this.canSeePlayerCached &&
          distToPlayer > this.config.combat.preferredAttackDist + 3.5
        ) {
          moveTargetX = playerPos.x;
          moveTargetZ = playerPos.z;
          desiredMoveSpeed = this.config.patrolSpeed * 1.15;
          clip = NPCAnimClip.WALK;
        }
        break;
      }

      case EnemyAIState.CHASE: {
        isAiming = true;
        moveTargetX = this.canSeePlayerCached ? playerPos.x : bb.lastKnownX;
        moveTargetZ = this.canSeePlayerCached ? playerPos.z : bb.lastKnownZ;
        faceTargetX = moveTargetX;
        faceTargetZ = moveTargetZ;
        desiredMoveSpeed = this.config.chaseSpeed;
        clip = NPCAnimClip.RUN;
        break;
      }

      case EnemyAIState.TAKE_COVER: {
        isAiming = true;
        faceTargetX = this.canSeePlayerCached ? playerPos.x : bb.lastKnownX;
        faceTargetZ = this.canSeePlayerCached ? playerPos.z : bb.lastKnownZ;
        if (bb.activeCover) {
          const covDx = bb.activeCover.x - this.position.x;
          const covDz = bb.activeCover.z - this.position.z;
          if (covDx * covDx + covDz * covDz > 0.45 * 0.45) {
            moveTargetX = bb.activeCover.x;
            moveTargetZ = bb.activeCover.z;
            desiredMoveSpeed = this.config.chaseSpeed;
            clip = NPCAnimClip.RUN;
          } else {
            clip = NPCAnimClip.AIM;
          }
        }
        break;
      }

      case EnemyAIState.INVESTIGATE: {
        isAiming = true;
        const invDx = bb.lastKnownX - this.position.x;
        const invDz = bb.lastKnownZ - this.position.z;
        if (invDx * invDx + invDz * invDz > 0.9 * 0.9) {
          this.investigateArrivedAtSpot = false;
          moveTargetX = bb.lastKnownX;
          moveTargetZ = bb.lastKnownZ;
          faceTargetX = bb.lastKnownX;
          faceTargetZ = bb.lastKnownZ;
          desiredMoveSpeed = this.config.patrolSpeed * 1.15;
          clip = NPCAnimClip.WALK;
        } else {
          if (!this.investigateArrivedAtSpot) {
            this.investigateArrivedAtSpot = true;
            this.investigateSweepAnchorYaw = this.bodyYaw;
            bb.investigateTimer = Math.min(bb.investigateTimer, 2.3);
          }
          // Sweep left/right around last known / gunfire position
          const scanYaw =
            this.investigateSweepAnchorYaw + Math.sin(bb.stateElapsed * 2.1) * 1.15;
          faceTargetX = this.position.x + Math.sin(scanYaw);
          faceTargetZ = this.position.z + Math.cos(scanYaw);
          clip = NPCAnimClip.AIM;
        }
        break;
      }

      case EnemyAIState.RETURN_TO_PATROL: {
        const retX =
          this.config.waypoints.length > 0
            ? this.config.waypoints[0].x
            : this.config.spawnX;
        const retZ =
          this.config.waypoints.length > 0
            ? this.config.waypoints[0].z
            : this.config.spawnZ;
        moveTargetX = retX;
        moveTargetZ = retZ;
        faceTargetX = retX;
        faceTargetZ = retZ;
        desiredMoveSpeed = this.config.patrolSpeed;
        clip = NPCAnimClip.WALK;
        break;
      }
    }

    // Apply CollisionWorld-safe movement with mild wall-corner avoidance
    this.prevPos.copy(this.position);
    let actualSpeed = 0;

    if (desiredMoveSpeed > 0.05) {
      let dirX = moveTargetX - this.position.x;
      let dirZ = moveTargetZ - this.position.z;
      const len = Math.hypot(dirX, dirZ);
      if (len > 0.05) {
        dirX /= len;
        dirZ /= len;

        // If blocked against a corner, gently bias tangentially
        if (this.stuckTimer > 0) {
          this.stuckTimer = Math.max(0, this.stuckTimer - dt);
          const rx = -dirZ * this.stuckStrafeDir;
          const rz = dirX * this.stuckStrafeDir;
          dirX = dirX * 0.55 + rx * 0.83;
          dirZ = dirZ * 0.55 + rz * 0.83;
          const nLen = Math.hypot(dirX, dirZ) || 1;
          dirX /= nLen;
          dirZ /= nLen;
        }

        this.currentSpeed = THREE.MathUtils.damp(
          this.currentSpeed,
          desiredMoveSpeed,
          10,
          dt
        );
        this.position.x += dirX * this.currentSpeed * dt;
        this.position.z += dirZ * this.currentSpeed * dt;

        const { groundY } = collisionWorld.resolveCharacter(
          this.position,
          ENEMY_RADIUS,
          ENEMY_HEIGHT,
          ENEMY_STEP_HEIGHT
        );
        this.position.y = groundY;

        const movedDist = Math.hypot(
          this.position.x - this.prevPos.x,
          this.position.z - this.prevPos.z
        );
        const expectedDist = this.currentSpeed * dt;
        actualSpeed = movedDist / Math.max(dt, 0.001);

        if (expectedDist > 0.01 && movedDist < expectedDist * 0.25) {
          if (this.stuckTimer <= 0) {
            this.stuckStrafeDir = this.stuckStrafeDir === 1 ? -1 : 1;
            this.stuckTimer = 0.55;
          }
        }
      }
    } else {
      this.currentSpeed = THREE.MathUtils.damp(this.currentSpeed, 0, 12, dt);
      const { groundY } = collisionWorld.resolveCharacter(
        this.position,
        ENEMY_RADIUS,
        ENEMY_HEIGHT,
        ENEMY_STEP_HEIGHT
      );
      this.position.y = groundY;
    }

    // Smooth yaw orientation toward face target
    const fdx = faceTargetX - this.position.x;
    const fdz = faceTargetZ - this.position.z;
    if (fdx * fdx + fdz * fdz > 0.01) {
      const targetYaw = Math.atan2(fdx, fdz);
      const diff = shortestAngleDiff(this.bodyYaw, targetYaw);
      const turnLambda = isAiming ? 11 : 7;
      this.bodyYaw += diff * (1 - Math.exp(-turnLambda * dt));
    }

    this.rig.root.position.copy(this.position);
    this.rig.root.rotation.y = this.bodyYaw;
    this.syncDamageTargetBounds();

    // Update combat firing (paused while healing or reacting; requires visible LOS + aim cone)
    const canFire =
      !this.isHealing &&
      playerAlive &&
      this.canSeePlayerCached &&
      (bb.state === EnemyAIState.ATTACK ||
        (bb.state === EnemyAIState.TAKE_COVER && bb.coverHoldTimer < 1.2));

    const accuracyScale = this.phaseHooks?.difficulty?.accuracySpreadScale ?? 1.0;
    const movementSpreadMod = actualSpeed > 1.2 ? 1.25 : 1.0;
    const suppressionSpreadMod = this.memory.getState().underFireTimer > 0.5 ? 1.22 : 1.0;
    const spreadMultiplier = accuracyScale * movementSpreadMod * suppressionSpreadMod;

    this.combat.updateVisualTimers(dt, this.rig, tuning.enableEnemyMuzzleFlash);
    this.combat.updateCombat(
      dt,
      canFire,
      this.position,
      this.rig,
      this.config.combat,
      playerTarget,
      playerPos,
      playerChestYOffset,
      collisionWorld,
      audioSystem,
      tuning.enableEnemyMuzzleFlash,
      () => this.animator.triggerFireRecoil(),
      this.bodyYaw,
      spreadMultiplier
    );

    // Update procedural limb & weapon animations
    this.animator.updateEnemy(
      this.rig,
      clip,
      dt,
      actualSpeed,
      isAiming,
      tuning.preset === GraphicsPreset.LOW
    );
  }

  private syncDamageTargetBounds(): void {
    const r = 0.34;
    this.damageTarget.minX = this.position.x - r;
    this.damageTarget.maxX = this.position.x + r;
    this.damageTarget.minY = this.position.y;
    this.damageTarget.maxY = this.position.y + 1.76;
    this.damageTarget.minZ = this.position.z - r;
    this.damageTarget.maxZ = this.position.z + r;
  }
}
