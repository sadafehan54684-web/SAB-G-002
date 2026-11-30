import * as THREE from 'three';
import { WeaponAudioSystem } from '../audio/WeaponAudioSystem';
import { MilitaryBipedRigAdapter } from '../character/MilitaryBipedRigAdapter';
import { MilitaryModelAsset } from '../character/MilitaryModelLoader';
import { ExtendedInputSnapshot } from '../InputManager';
import { ResourceManager } from '../ResourceManager';
import { GraphicsPreset, GraphicsPresetConfig } from '../types';
import { ASSAULT_RIFLE_VX4 } from '../weapon/weaponConfigs';
import { WeaponAimOffset, WeaponController } from '../weapon/WeaponController';
import {
  DamageableTarget,
  DamageHitContext,
  WeaponHudSnapshot,
} from '../weapon/types';
import { CollisionWorld } from './CollisionWorld';
import { AimAssistTarget } from '../npc/types';
import { PlayerAnimator, WeaponPoseParams } from './PlayerAnimator';
import { buildMilitarySoldierRig, updateSoldierRigPreset } from './PlayerModelBuilder';
import { PlayerAnimState, PlayerJointRig, PlayerStateSnapshot } from './types';

const PLAYER_RADIUS = 0.34;
const STAND_HEIGHT = 1.78;
const CROUCH_HEIGHT = 1.18;
const STEP_UP_HEIGHT = 0.24;
const GRAVITY = -16.0;
const JUMP_VELOCITY = 5.6;

const BASE_FOV = 56;
const SPEED_WALK = 2.6;
const SPEED_RUN = 4.7;
const SPEED_SPRINT = 6.8;
const SPEED_CROUCH = 2.1;

function shortestAngleDiff(from: number, to: number): number {
  let diff = (to - from) % (Math.PI * 2);
  if (diff > Math.PI) diff -= Math.PI * 2;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return diff;
}

/**
 * Third-person playable military soldier controller integrating movement,
 * smooth turning, jumping, crouching, skeletal/joint animation, equipped weapon
 * combat (firing, ADS, recoil, reloading), and wall-safe third-person camera collision.
 */
export class PlayerController {
  public readonly rig: PlayerJointRig;
  public readonly collisionWorld: CollisionWorld;
  public readonly weaponController: WeaponController;
  public readonly damageTarget: DamageableTarget;
  private readonly audioSystem: WeaponAudioSystem;
  private readonly animator = new PlayerAnimator();

  // Player health, heal kits & combat feedback
  private readonly maxHealth = 100;
  private health = 100;
  private hurtFlashTimer = 0;
  private downedResetTimer = 0;
  private downed = false;

  private readonly initialHealKits = 3;
  private readonly maxHealKits = 4;
  private readonly healDurationSec = 1.5;
  private readonly healTotalAmount = 55;
  private healKits = 3;
  private isHealing = false;
  private healElapsed = 0;
  private healApplied = 0;
  private healFlashTimer = 0;

  // Configurable deployment spawn pose (used by MissionManager)
  private deployX = 0;
  private deployY = 0;
  private deployZ = 14.0;
  private deployBodyYaw = Math.PI;
  private deployCamYaw = 0.0;
  private deployCamPitch = 0.28;
  private autoRespawnOnDowned = false;

  // Character spatial & kinematics state
  private readonly position = new THREE.Vector3(0, 0, 14.0);
  private velocityX = 0;
  private velocityZ = 0;
  private velocityY = 0;
  private bodyYaw = Math.PI; // Facing North (-Z) toward main building entrance
  private isGrounded = true;
  private isCrouching = false;
  private isSprinting = false;
  private isInsideBuilding = false;
  private activePresetId: GraphicsPreset;

  // Third-person camera orbit & collision state
  private camYaw = 0.0; // Camera behind soldier (+Z offset looking toward -Z)
  private camPitch = 0.28;
  private desiredCamDistance = 3.7;
  private currentCamDistance = 3.7;
  private readonly smoothedPivot = new THREE.Vector3(0, 1.48, 14.0);
  private readonly camPos = new THREE.Vector3(0, 2.5, 17.7);
  private readonly opticEyePos = new THREE.Vector3();
  private readonly opticLookTarget = new THREE.Vector3();
  private readonly opticCamQuat = new THREE.Quaternion();
  private readonly tpCamQuat = new THREE.Quaternion();
  private readonly tpLookMat = new THREE.Matrix4();
  private readonly camUp = new THREE.Vector3(0, 1, 0);
  private readonly camFwd = new THREE.Vector3();
  private readonly assistVec = new THREE.Vector3();
  private readonly assistRaycastHit = {
    hit: false,
    distance: 0,
    x: 0,
    y: 0,
    z: 0,
    nx: 0,
    ny: 1,
    nz: 0,
    surface: 'concrete' as const,
    targetId: null,
  };

  private readonly weaponPoseParams: WeaponPoseParams = {
    hasWeapon: true,
    aimAlpha: 0,
    aimPitchRad: 0,
    weaponKickZ: 0,
    weaponKickPitch: 0,
    weaponYawRecoil: 0,
    isReloading: false,
    reloadProgress: 0,
    leftHandOffset: null,
    sightOffsetX: 0,
    sightOffsetY: 0.121,
    sightOffsetZ: 0.055,
  };

  private readonly stateSnapshot: PlayerStateSnapshot = {
    animState: PlayerAnimState.IDLE,
    speed: 0,
    isGrounded: true,
    isCrouching: false,
    isSprinting: false,
    isInsideBuilding: false,
  };

  constructor(
    scene: THREE.Scene,
    resourceManager: ResourceManager,
    audioSystem: WeaponAudioSystem,
    preset: GraphicsPresetConfig,
    militaryModelAsset: MilitaryModelAsset | null = null
  ) {
    this.activePresetId = preset.id;
    this.audioSystem = audioSystem;
    this.collisionWorld = new CollisionWorld(preset.id);
    let resolvedRig: PlayerJointRig | null = null;
    if (militaryModelAsset) {
      try {
        resolvedRig = new MilitaryBipedRigAdapter(
          'SoldierRoot',
          militaryModelAsset,
          resourceManager,
          preset,
          false,
          preset.shadowsEnabled
        ).rig;
      } catch (err) {
        console.warn('[PlayerController] Falling back to procedural soldier rig:', err);
      }
    }
    this.rig = resolvedRig ?? buildMilitarySoldierRig(resourceManager, preset);
    this.weaponController = new WeaponController(
      scene,
      this.rig.weaponMount,
      ASSAULT_RIFLE_VX4,
      resourceManager,
      audioSystem,
      preset
    );
    this.weaponPoseParams.leftHandOffset = this.weaponController.config.leftHandOffset;
    const initSight = this.weaponController.getSightAlignment();
    this.weaponPoseParams.sightOffsetX = initSight.sightLocalOffset.x;
    this.weaponPoseParams.sightOffsetY = initSight.sightLocalOffset.y;
    this.weaponPoseParams.sightOffsetZ = initSight.sightLocalOffset.z;

    this.damageTarget = {
      id: 'player_soldier',
      minX: -0.34,
      maxX: 0.34,
      minY: 0,
      maxY: STAND_HEIGHT,
      minZ: 13.66,
      maxZ: 14.34,
      isActive: () => !this.downed,
      applyDamage: (ctx) => this.applyDamage(ctx),
    };

    this.resetSpawn();
    scene.add(this.rig.root);
  }

  public applyPreset(preset: GraphicsPresetConfig, shadowsActive: boolean): void {
    this.activePresetId = preset.id;
    this.collisionWorld.setPreset(preset.id);
    updateSoldierRigPreset(this.rig, preset, shadowsActive);
    this.weaponController.applyPreset(preset, shadowsActive);
  }

  public setDeployPose(
    x: number,
    y: number,
    z: number,
    bodyYaw: number,
    camYaw: number,
    camPitch: number
  ): void {
    this.deployX = x;
    this.deployY = y;
    this.deployZ = z;
    this.deployBodyYaw = bodyYaw;
    this.deployCamYaw = camYaw;
    this.deployCamPitch = camPitch;
  }

  public resetSpawn(): void {
    this.position.set(this.deployX, this.deployY, this.deployZ);
    this.velocityX = 0;
    this.velocityZ = 0;
    this.velocityY = 0;
    this.bodyYaw = this.deployBodyYaw;
    this.isGrounded = true;
    this.isCrouching = false;
    this.isSprinting = false;
    this.isInsideBuilding = false;

    this.health = this.maxHealth;
    this.hurtFlashTimer = 0;
    this.downedResetTimer = 0;
    this.downed = false;
    this.healKits = this.initialHealKits;
    this.isHealing = false;
    this.healElapsed = 0;
    this.healApplied = 0;
    this.healFlashTimer = 0;

    this.camYaw = this.deployCamYaw;
    this.camPitch = this.deployCamPitch;
    this.desiredCamDistance = 3.7;
    this.currentCamDistance = 3.7;
    this.smoothedPivot.set(this.deployX, this.deployY + 1.48, this.deployZ);
    this.rig.root.visible = true;
    this.rig.root.position.copy(this.position);
    this.rig.root.rotation.y = this.bodyYaw;
    this.rig.pelvis.position.set(0, 0.92, 0);
    this.rig.pelvis.rotation.set(0, 0, 0);
    this.rig.spine.rotation.set(0, 0, 0);
    this.rig.neck.rotation.set(0, 0, 0);
    this.rig.leftHip.rotation.set(0, 0, 0);
    this.rig.rightHip.rotation.set(0, 0, 0);
    this.rig.leftKnee.rotation.set(0.04, 0, 0);
    this.rig.rightKnee.rotation.set(0.04, 0, 0);
    this.rig.leftAnkle.rotation.set(0, 0, 0);
    this.rig.rightAnkle.rotation.set(0, 0, 0);
    this.rig.syncPose?.();
    this.weaponController.resetWeaponState();
    this.syncDamageBounds(STAND_HEIGHT);
  }

  private applyDamage(ctx: DamageHitContext): void {
    if (this.downed) return;
    this.health = Math.max(0, this.health - ctx.damage);
    this.hurtFlashTimer = 0.32;
    if (this.health <= 0) {
      this.downed = true;
      this.isHealing = false;
      this.downedResetTimer = 2.0;
      this.velocityX = 0;
      this.velocityZ = 0;
    }
  }

  public addMedkitPickup(): boolean {
    if (this.downed) return false;
    if (this.healKits < this.maxHealKits) {
      this.healKits += 1;
      this.healFlashTimer = Math.max(this.healFlashTimer, 0.28);
      return true;
    }
    if (this.health < this.maxHealth) {
      this.health = Math.min(this.maxHealth, this.health + 20);
      this.healFlashTimer = Math.max(this.healFlashTimer, 0.28);
      return true;
    }
    return false;
  }

  private syncDamageBounds(activeHeight: number): void {
    this.damageTarget.minX = this.position.x - PLAYER_RADIUS;
    this.damageTarget.maxX = this.position.x + PLAYER_RADIUS;
    this.damageTarget.minY = this.position.y;
    this.damageTarget.maxY = this.position.y + activeHeight;
    this.damageTarget.minZ = this.position.z - PLAYER_RADIUS;
    this.damageTarget.maxZ = this.position.z + PLAYER_RADIUS;
  }

  public getPosition(): THREE.Vector3 {
    return this.position;
  }

  public getChestOffsetY(): number {
    return this.isCrouching ? 0.88 : 1.28;
  }

  public isAlive(): boolean {
    return !this.downed;
  }

  public getHealth(): number {
    return this.health;
  }

  public getMaxHealth(): number {
    return this.maxHealth;
  }

  public getHurtAlpha(): number {
    return this.hurtFlashTimer > 0 ? Math.min(1, this.hurtFlashTimer / 0.32) : 0;
  }

  public isDowned(): boolean {
    return this.downed;
  }

  public getHealKits(): number {
    return this.healKits;
  }

  public getMaxHealKits(): number {
    return this.maxHealKits;
  }

  public isHealingActive(): boolean {
    return this.isHealing;
  }

  public getHealProgress(): number {
    return this.isHealing ? Math.min(1, this.healElapsed / this.healDurationSec) : 0;
  }

  public getHealFlashAlpha(): number {
    return this.healFlashTimer > 0 ? Math.min(1, this.healFlashTimer / 0.42) : 0;
  }

  public update(
    dt: number,
    input: ExtendedInputSnapshot,
    camera: THREE.PerspectiveCamera,
    syncCrouchCallback?: (crouching: boolean) => void,
    aimAssistTargets?: readonly AimAssistTarget[]
  ): PlayerStateSnapshot {
    if (this.hurtFlashTimer > 0) {
      this.hurtFlashTimer = Math.max(0, this.hurtFlashTimer - dt);
    }
    if (this.healFlashTimer > 0) {
      this.healFlashTimer = Math.max(0, this.healFlashTimer - dt);
    }

    if (this.downed) {
      if (this.autoRespawnOnDowned) {
        this.downedResetTimer -= dt;
        if (this.downedResetTimer <= 0) {
          this.resetSpawn();
          syncCrouchCallback?.(false);
          return this.stateSnapshot;
        }
      }
      this.rig.root.position.copy(this.position);
      this.updateThirdPersonCamera(
        dt,
        camera,
        this.weaponController.updatePreCamera(dt, false, false, false, false, 0)
      );
      camera.updateMatrixWorld();
      this.stateSnapshot.speed = 0;
      return this.stateSnapshot;
    }

    // Handle Player Heal Kit activation and smooth tactical health restoration
    if (
      input.healPressed &&
      !this.isHealing &&
      this.healKits > 0 &&
      this.health < this.maxHealth
    ) {
      this.healKits -= 1;
      this.isHealing = true;
      this.healElapsed = 0;
      this.healApplied = 0;
      this.healFlashTimer = 0.25;
      this.audioSystem.playHealUse();
    }

    if (this.isHealing) {
      this.healElapsed += dt;
      const progress = Math.min(1, this.healElapsed / this.healDurationSec);
      const targetApplied = this.healTotalAmount * progress;
      const deltaHeal = Math.max(0, targetApplied - this.healApplied);
      this.healApplied = targetApplied;
      this.health = Math.min(this.maxHealth, this.health + deltaHeal);
      this.healFlashTimer = Math.max(this.healFlashTimer, 0.22);

      if (progress >= 1 || this.health >= this.maxHealth) {
        this.isHealing = false;
        this.healElapsed = 0;
        this.healFlashTimer = 0.42;
        this.audioSystem.playHealComplete();
      }
    }

    const prevHud = this.weaponController.getHudSnapshot();
    const adsSensScale = THREE.MathUtils.lerp(
      1.0,
      this.weaponController.config.adsLookSensitivityScale,
      prevHud.isAiming ? 1 : 0
    );

    // Subtle target friction & micro-magnetism while firing/aiming for smooth tracking
    let aimAssistSensFactor = 1.0;
    if (
      aimAssistTargets &&
      aimAssistTargets.length > 0 &&
      (input.fireHeld || input.aimHeld)
    ) {
      aimAssistSensFactor = this.applyAimAssist(dt, input, camera, aimAssistTargets);
    }

    // 1. Update third-person camera orbit angles from look input
    if (input.lookDeltaX !== 0 || input.lookDeltaY !== 0) {
      this.camYaw -= input.lookDeltaX * 0.0055 * adsSensScale * aimAssistSensFactor;
      this.camPitch = THREE.MathUtils.clamp(
        this.camPitch + input.lookDeltaY * 0.0042 * adsSensScale * aimAssistSensFactor,
        -0.38,
        1.12
      );
    }

    if (input.zoomDelta !== 0) {
      this.desiredCamDistance = THREE.MathUtils.clamp(
        this.desiredCamDistance + input.zoomDelta * 0.65,
        2.0,
        5.5
      );
    }

    // 2. Resolve Crouch State (ensure overhead clearance before standing)
    if (input.crouchToggled !== this.isCrouching) {
      if (input.crouchToggled) {
        this.isCrouching = true;
      } else if (
        this.collisionWorld.canStandUp(
          this.position.x,
          this.position.y,
          this.position.z,
          PLAYER_RADIUS,
          STAND_HEIGHT
        )
      ) {
        this.isCrouching = false;
      } else {
        syncCrouchCallback?.(true);
      }
    }

    // 3. Camera-relative horizontal movement direction
    const inputMag = Math.min(1, Math.hypot(input.moveX, input.moveY));
    const hasMove = inputMag > 0.06;

    const forwardX = -Math.sin(this.camYaw);
    const forwardZ = -Math.cos(this.camYaw);
    const rightX = Math.cos(this.camYaw);
    const rightZ = -Math.sin(this.camYaw);

    let dirX = 0;
    let dirZ = 0;
    if (hasMove) {
      dirX = rightX * input.moveX + forwardX * input.moveY;
      dirZ = rightZ * input.moveX + forwardZ * input.moveY;
      const dirLen = Math.hypot(dirX, dirZ);
      if (dirLen > 1e-5) {
        dirX /= dirLen;
        dirZ /= dirLen;
      }
    }

    this.isSprinting =
      hasMove &&
      input.sprint &&
      !this.isCrouching &&
      this.isGrounded &&
      !input.aimHeld &&
      !input.fireHeld;

    let targetSpeed = 0;
    if (hasMove) {
      if (this.isCrouching) {
        targetSpeed = SPEED_CROUCH;
      } else if (this.isSprinting) {
        targetSpeed = SPEED_SPRINT;
      } else if (inputMag < 0.55 || input.aimHeld) {
        targetSpeed = SPEED_WALK;
      } else {
        targetSpeed = SPEED_RUN;
      }
    }

    const accelLambda = this.isGrounded ? 14 : 5;
    this.velocityX = THREE.MathUtils.damp(this.velocityX, dirX * targetSpeed, accelLambda, dt);
    this.velocityZ = THREE.MathUtils.damp(this.velocityZ, dirZ * targetSpeed, accelLambda, dt);

    // 4. Jump & Vertical Gravity
    if (input.jumpPressed && this.isGrounded) {
      if (this.isCrouching) {
        if (
          this.collisionWorld.canStandUp(
            this.position.x,
            this.position.y,
            this.position.z,
            PLAYER_RADIUS,
            STAND_HEIGHT
          )
        ) {
          this.isCrouching = false;
          syncCrouchCallback?.(false);
          this.velocityY = JUMP_VELOCITY;
          this.isGrounded = false;
        }
      } else {
        this.velocityY = JUMP_VELOCITY;
        this.isGrounded = false;
      }
    }

    this.velocityY += GRAVITY * dt;

    // Integrate position
    this.position.x += this.velocityX * dt;
    this.position.z += this.velocityZ * dt;
    this.position.y += this.velocityY * dt;

    // 5. Resolve Environment Collision (walls, doorways, stairs, barriers, crates)
    const activeHeight = this.isCrouching ? CROUCH_HEIGHT : STAND_HEIGHT;
    const { groundY, ceilingY } = this.collisionWorld.resolveCharacter(
      this.position,
      PLAYER_RADIUS,
      activeHeight,
      this.isGrounded ? STEP_UP_HEIGHT : 0.08
    );

    if (this.position.y + activeHeight > ceilingY) {
      this.position.y = Math.max(groundY, ceilingY - activeHeight);
      if (this.velocityY > 0) this.velocityY = 0;
    }

    const wasGrounded = this.isGrounded;
    if (this.position.y <= groundY + 0.015 && this.velocityY <= 0) {
      if (!wasGrounded && this.velocityY < -2.2) {
        this.animator.triggerLanding();
        this.audioSystem.playFootstep(true, false, this.isInsideBuilding);
      }
      this.position.y = groundY;
      this.velocityY = 0;
      this.isGrounded = true;
    } else if (this.position.y > groundY + 0.06) {
      this.isGrounded = false;
    }

    const horizSpeed = Math.hypot(this.velocityX, this.velocityZ);

    // 6. Update Weapon ADS, Recoil & Reload State
    const weaponAim = this.weaponController.updatePreCamera(
      dt,
      input.aimHeld,
      this.isSprinting,
      input.reloadPressed,
      input.toggleFireModePressed,
      horizSpeed
    );

    // 7. Smooth Turning (faces camera aim line during ADS/firing, otherwise movement dir)
    const combatAlign =
      input.aimHeld ||
      input.fireHeld ||
      weaponAim.aimAlpha > 0.1 ||
      this.weaponController.isCombatStanceActive();

    let turnRate = 0;
    if (combatAlign && !this.isSprinting) {
      const targetAimYaw = this.camYaw + Math.PI;
      const diff = shortestAngleDiff(this.bodyYaw, targetAimYaw);
      const prevYaw = this.bodyYaw;
      const yawLambda = weaponAim.aimAlpha > 0.35 && weaponAim.hasOptic ? 34 : 18;
      this.bodyYaw += diff * (1 - Math.exp(-yawLambda * dt));
      turnRate = (this.bodyYaw - prevYaw) / Math.max(dt, 0.001);
    } else if (hasMove && horizSpeed > 0.15) {
      const targetYaw = Math.atan2(dirX, dirZ);
      const diff = shortestAngleDiff(this.bodyYaw, targetYaw);
      const prevYaw = this.bodyYaw;
      this.bodyYaw += diff * (1 - Math.exp(-12 * dt));
      turnRate = (this.bodyYaw - prevYaw) / Math.max(dt, 0.001);
    }

    this.rig.root.position.copy(this.position);
    this.rig.root.rotation.y = this.bodyYaw;
    this.syncDamageBounds(activeHeight);

    // 8. Character & Two-Handed Weapon Pose Animation Update
    this.weaponPoseParams.aimAlpha = weaponAim.aimAlpha;
    this.weaponPoseParams.aimPitchRad = this.camPitch - weaponAim.camPitchOffset;
    this.weaponPoseParams.weaponKickZ = weaponAim.weaponKickZ;
    this.weaponPoseParams.weaponKickPitch = weaponAim.weaponKickPitch;
    this.weaponPoseParams.weaponYawRecoil = weaponAim.weaponYawRecoil;
    this.weaponPoseParams.isReloading = weaponAim.isReloading;
    this.weaponPoseParams.reloadProgress = weaponAim.reloadProgress;
    this.weaponPoseParams.sightOffsetX = weaponAim.sightOffsetX;
    this.weaponPoseParams.sightOffsetY = weaponAim.sightOffsetY;
    this.weaponPoseParams.sightOffsetZ = weaponAim.sightOffsetZ;

    this.isInsideBuilding = this.collisionWorld.isInsideBuilding(
      this.position.x,
      this.position.z
    );

    const animState = this.animator.update(
      this.rig,
      dt,
      horizSpeed,
      turnRate,
      this.isGrounded,
      this.isCrouching,
      this.isSprinting,
      this.activePresetId === GraphicsPreset.LOW,
      this.weaponPoseParams,
      () =>
        this.audioSystem.playFootstep(
          this.isSprinting,
          this.isCrouching,
          this.isInsideBuilding
        )
    );

    // Ensure skeleton, weapon mount, and TacticalOptic world transforms are current for ADS alignment
    this.rig.root.updateMatrixWorld(true);

    // 9. Third-Person Camera Follow, Optic ADS Alignment, Recoil & Wall Collision
    this.updateThirdPersonCamera(dt, camera, weaponAim);
    camera.updateMatrixWorld();

    // 10. Weapon Firing & Hitscan Raycasting
    this.weaponController.processFiring(
      input.fireHeld,
      this.isSprinting,
      camera,
      this.collisionWorld
    );

    this.stateSnapshot.animState = animState;
    this.stateSnapshot.speed = Math.round(horizSpeed * 10) / 10;
    this.stateSnapshot.isGrounded = this.isGrounded;
    this.stateSnapshot.isCrouching = this.isCrouching;
    this.stateSnapshot.isSprinting = this.isSprinting;
    this.stateSnapshot.isInsideBuilding = this.isInsideBuilding;

    return this.stateSnapshot;
  }

  public getWeaponHudSnapshot(): WeaponHudSnapshot {
    return this.weaponController.getHudSnapshot();
  }

  public consumeWeaponShotFired(): boolean {
    return this.weaponController.consumeShotFired();
  }

  /**
   * Poses the existing 3D soldier holding the VX-4 carbine at the south
   * compound gate approach and frames the camera so the soldier stands cleanly
   * on the right/center behind the main menu. Does not mutate deploy pose.
   */
  public poseForMenuShowcase(camera: THREE.PerspectiveCamera): void {
    this.rig.root.visible = true;
    this.rig.root.position.set(0.38, 0, 29.45);
    this.rig.root.rotation.y = -0.36;

    this.weaponPoseParams.aimAlpha = 0;
    this.weaponPoseParams.aimPitchRad = 0;
    this.weaponPoseParams.weaponKickZ = 0;
    this.weaponPoseParams.weaponKickPitch = 0;
    this.weaponPoseParams.weaponYawRecoil = 0;
    this.weaponPoseParams.isReloading = false;
    this.weaponPoseParams.reloadProgress = 0;

    this.animator.update(
      this.rig,
      0.016,
      0,
      0,
      true,
      false,
      false,
      false,
      this.weaponPoseParams
    );
    this.rig.root.updateMatrixWorld(true);

    const aspect = camera.aspect || 1.77;
    const isNarrow = aspect < 1.15;
    const targetFov = isNarrow ? 50 : 46;
    if (Math.abs(camera.fov - targetFov) > 0.02) {
      camera.fov = targetFov;
      camera.updateProjectionMatrix();
    }

    // Shift look target leftward on landscape so the soldier projects to right/center,
    // and tighten horizontally on narrow/portrait screens so the soldier stays inside frame.
    const camX = isNarrow ? -0.55 : -1.05;
    const camY = isNarrow ? 1.38 : 1.42;
    const camZ = isNarrow ? 32.85 : 32.25;
    const lookX = isNarrow ? 0.14 : -0.48;
    const lookY = isNarrow ? 1.12 : 1.18;
    const lookZ = 28.0;

    camera.position.set(camX, camY, camZ);
    camera.lookAt(lookX, lookY, lookZ);
    camera.updateMatrixWorld();
  }

  private updateThirdPersonCamera(
    dt: number,
    camera: THREE.PerspectiveCamera,
    weaponAim: WeaponAimOffset
  ): void {
    const targetFov = THREE.MathUtils.lerp(
      BASE_FOV,
      weaponAim.adsFov,
      weaponAim.aimAlpha
    );
    if (Math.abs(camera.fov - targetFov) > 0.02) {
      camera.fov = targetFov;
      camera.updateProjectionMatrix();
    }

    const effectiveYaw = this.camYaw + weaponAim.camYawOffset;
    const effectivePitch = THREE.MathUtils.clamp(
      this.camPitch - weaponAim.camPitchOffset,
      -0.48,
      1.12
    );

    const basePivotY = this.position.y + (this.isCrouching ? 1.04 : 1.48);
    // Automatically align ADS camera elevation & shoulder framing with the active optic sightline
    const sightHeightDelta = weaponAim.sightOffsetY - this.weaponController.config.ironSightOffset.y;
    const adsPivotLift = 0.025 + sightHeightDelta * 0.85;
    const targetPivotY = basePivotY + weaponAim.aimAlpha * adsPivotLift;

    // Right-shoulder framing offset (tightens indoors; adjusts automatically to active optic offset)
    const normalShoulder = this.isInsideBuilding ? 0.16 : 0.36;
    const adsShoulder =
      (this.isInsideBuilding ? 0.27 : 0.43) +
      weaponAim.sightOffsetX * (this.isInsideBuilding ? 0.5 : 1.0);
    const shoulderOffset = THREE.MathUtils.lerp(
      normalShoulder,
      adsShoulder,
      weaponAim.aimAlpha
    );

    const rightX = Math.cos(effectiveYaw);
    const rightZ = -Math.sin(effectiveYaw);

    const desiredPivotX = this.position.x + rightX * shoulderOffset;
    const desiredPivotZ = this.position.z + rightZ * shoulderOffset;

    this.smoothedPivot.x = THREE.MathUtils.damp(this.smoothedPivot.x, desiredPivotX, 18, dt);
    this.smoothedPivot.y = THREE.MathUtils.damp(this.smoothedPivot.y, targetPivotY, 16, dt);
    this.smoothedPivot.z = THREE.MathUtils.damp(this.smoothedPivot.z, desiredPivotZ, 18, dt);

    const cosPitch = Math.cos(effectivePitch);
    const dirX = cosPitch * Math.sin(effectiveYaw);
    const dirY = Math.sin(effectivePitch);
    const dirZ = cosPitch * Math.cos(effectiveYaw);

    const normalDist = this.isInsideBuilding
      ? Math.min(this.desiredCamDistance, 2.55)
      : this.desiredCamDistance;
    const adsDist = this.isInsideBuilding ? 1.68 : 1.95;
    const maxAllowedDist = THREE.MathUtils.lerp(
      normalDist,
      adsDist,
      weaponAim.aimAlpha
    );

    const rayOriginY = this.position.y + (this.isCrouching ? 1.02 : 1.45);
    const hitDist = this.collisionWorld.castCameraRay(
      this.position.x,
      rayOriginY,
      this.position.z,
      dirX,
      dirY,
      dirZ,
      maxAllowedDist
    );

    const targetSafeDist = Math.max(0.6, Math.min(maxAllowedDist, hitDist - 0.24));

    const distLambda = targetSafeDist < this.currentCamDistance ? 28 : 10;
    this.currentCamDistance = THREE.MathUtils.damp(
      this.currentCamDistance,
      targetSafeDist,
      distLambda,
      dt
    );

    const rawCamY = this.smoothedPivot.y + dirY * this.currentCamDistance;
    const clampedCamY = Math.max(this.position.y + 0.35, rawCamY);

    this.camPos.set(
      this.smoothedPivot.x + dirX * this.currentCamDistance,
      clampedCamY,
      this.smoothedPivot.z + dirZ * this.currentCamDistance
    );

    this.tpLookMat.lookAt(this.camPos, this.smoothedPivot, this.camUp);
    this.tpCamQuat.setFromRotationMatrix(this.tpLookMat);

    // Dynamically align ADS camera transformation to mounted TacticalOptic position & orientation
    if (
      weaponAim.hasOptic &&
      weaponAim.aimAlpha > 0.01 &&
      this.weaponController.computeAdsCameraTransform(
        this.opticEyePos,
        this.opticLookTarget,
        this.opticCamQuat
      )
    ) {
      const scopeBlend = THREE.MathUtils.smoothstep(weaponAim.aimAlpha, 0.12, 0.92);
      camera.position.copy(this.camPos).lerp(this.opticEyePos, scopeBlend);
      camera.quaternion.copy(this.tpCamQuat).slerp(this.opticCamQuat, scopeBlend);
      this.rig.root.visible = scopeBlend < 0.84;
    } else {
      this.rig.root.visible = true;
      camera.position.copy(this.camPos);
      camera.quaternion.copy(this.tpCamQuat);
    }
  }

  private applyAimAssist(
    dt: number,
    input: ExtendedInputSnapshot,
    camera: THREE.PerspectiveCamera,
    targets: readonly AimAssistTarget[]
  ): number {
    camera.getWorldDirection(this.camFwd);
    const ox = camera.position.x;
    const oy = camera.position.y;
    const oz = camera.position.z;

    let bestDot = 0.996; // ~5.1 deg half-cone around crosshair
    let bestDx = 0;
    let bestDy = 0;
    let bestDz = 0;
    let bestDist = 0;
    let found = false;

    for (let i = 0; i < targets.length; i++) {
      const t = targets[i];
      this.assistVec.set(t.x - ox, t.y - oy, t.z - oz);
      const dist = this.assistVec.length();
      if (dist < 1.2 || dist > 36) continue;
      this.assistVec.multiplyScalar(1 / dist);
      const dot = this.camFwd.dot(this.assistVec);
      if (dot > bestDot) {
        bestDot = dot;
        bestDx = this.assistVec.x;
        bestDy = this.assistVec.y;
        bestDz = this.assistVec.z;
        bestDist = dist;
        found = true;
      }
    }

    if (!found) return 1.0;

    // Ensure target isn't occluded behind a solid wall before assisting
    const wallBlocked = this.collisionWorld.raycastHit(
      ox,
      oy,
      oz,
      bestDx,
      bestDy,
      bestDz,
      bestDist - 0.35,
      this.assistRaycastHit
    );
    if (wallBlocked) return 1.0;

    // Gentle reticle magnetism while actively firing or dragging aim
    const isActivelyTracking =
      input.fireHeld || Math.abs(input.lookDeltaX) + Math.abs(input.lookDeltaY) > 0.25;
    if (isActivelyTracking) {
      // Camera looks from (sin(camYaw)*cosPitch, sinPitch, cos(camYaw)*cosPitch) toward pivot,
      // so desired look direction (-dx, -dy, -dz) maps to camYaw = atan2(-dx, -dz)
      const desiredCamYaw = Math.atan2(-bestDx, -bestDz);
      const desiredCamPitch = Math.asin(THREE.MathUtils.clamp(-bestDy, -0.85, 0.85));
      const yawDiff = shortestAngleDiff(this.camYaw, desiredCamYaw);
      const pitchDiff = desiredCamPitch - this.camPitch;
      const pullStrength = input.fireHeld ? 3.8 : 2.2;
      const step = 1 - Math.exp(-pullStrength * dt);
      this.camYaw += yawDiff * step;
      this.camPitch = THREE.MathUtils.clamp(this.camPitch + pitchDiff * step, -0.38, 1.12);
    }

    // Slow look speed slightly when reticle is directly over enemy so shots don't overshoot
    return bestDot > 0.9985 ? 0.74 : 0.86;
  }

  public dispose(): void {
    this.weaponController.dispose();
    this.rig.disposeRig?.();
  }
}
