import * as THREE from 'three';
import { WeaponAudioSystem } from '../audio/WeaponAudioSystem';
import { CollisionWorld } from '../player/CollisionWorld';
import { ResourceManager } from '../ResourceManager';
import { GraphicsPresetConfig } from '../types';
import { DamageSystem } from './DamageSystem';
import { TacticalOptic } from './TacticalOptic';
import {
  DamageHitContext,
  FireMode,
  Weapon,
  WeaponConfig,
  WeaponHudSnapshot,
  WeaponMountHandles,
  WeaponOpticConfig,
  WeaponRaycastHit,
  WeaponSightAlignment,
} from './types';
import { WeaponEffectsPool } from './WeaponEffectsPool';
import {
  buildAssaultRifleModel,
  updateWeaponModelPreset,
} from './WeaponModelBuilder';

export interface WeaponAimOffset {
  camPitchOffset: number;
  camYawOffset: number;
  weaponKickZ: number;
  weaponKickPitch: number;
  weaponYawRecoil: number;
  aimAlpha: number;
  scopeAlpha: number;
  hasOptic: boolean;
  reloadProgress: number;
  isReloading: boolean;
  fireFlashTimer: number;
  adsFov: number;
  sightOffsetX: number;
  sightOffsetY: number;
  sightOffsetZ: number;
}

/**
 * Modular weapon & combat controller managing:
 * - Weapon mounting & preset detail scaling
 * - Single-shot and automatic firing with RPM cooldown
 * - Hitscan raycasting + muzzle obstruction check + DamageSystem dispatch
 * - Vertical/horizontal camera & weapon recoil with smooth recovery
 * - Magazine, reserve ammo, empty-mag detection, and reload timing
 * - Pooled muzzle flash, bullet impact, and shell ejection effects
 */
export class WeaponController implements Weapon {
  public readonly config: WeaponConfig;
  public readonly mount: WeaponMountHandles;
  public readonly damageSystem = new DamageSystem();
  private readonly resourceManager: ResourceManager;
  private readonly effects: WeaponEffectsPool;
  private readonly audio: WeaponAudioSystem;
  private activePreset: GraphicsPresetConfig;
  private shadowsActive: boolean;
  private activeOptic: TacticalOptic | null = null;

  private fireMode: FireMode;
  private ammoInMag: number;
  private reserveAmmo: number;
  private isReloading = false;
  private reloadElapsed = 0;
  private fireCooldown = 0;
  private semiTriggerLocked = false;
  private emptyClickCooldown = 0;
  private recentCombatTimer = 0;

  // ADS & Recoil state
  private aimAlpha = 0;
  private isAiming = false;
  private camRecoilPitch = 0;
  private camRecoilYaw = 0;
  private weaponKickZ = 0;
  private weaponKickPitch = 0;
  private weaponYawRecoil = 0;
  private fireFlashTimer = 0;
  private hitConfirmTimer = 0;
  private crosshairSpread = 0;
  private firedThisStep = false;

  // Pre-allocated scratch vectors/objects (zero per-frame allocations)
  private readonly camRayOrigin = new THREE.Vector3();
  private readonly camRayDir = new THREE.Vector3();
  private readonly muzzleWorldPos = new THREE.Vector3();
  private readonly muzzleWorldDir = new THREE.Vector3();
  private readonly ejectWorldPos = new THREE.Vector3();
  private readonly ejectRightDir = new THREE.Vector3();
  private readonly aimTargetPos = new THREE.Vector3();
  private readonly scratchQuat = new THREE.Quaternion();
  private readonly scratchHit: WeaponRaycastHit = {
    hit: false,
    distance: 0,
    x: 0,
    y: 0,
    z: 0,
    nx: 0,
    ny: 1,
    nz: 0,
    surface: 'concrete',
    targetId: null,
  };
  private readonly muzzleHit: WeaponRaycastHit = {
    hit: false,
    distance: 0,
    x: 0,
    y: 0,
    z: 0,
    nx: 0,
    ny: 1,
    nz: 0,
    surface: 'concrete',
    targetId: null,
  };
  private readonly damageContext: DamageHitContext = {
    damage: 0,
    hitX: 0,
    hitY: 0,
    hitZ: 0,
    dirX: 0,
    dirY: 0,
    dirZ: 0,
    weaponId: '',
    isHeadshot: false,
  };

  private readonly hudSnapshot: WeaponHudSnapshot;
  private readonly sightAlignment: WeaponSightAlignment = {
    hasOptic: false,
    opticId: null,
    sightLocalOffset: new THREE.Vector3(),
    adsFov: 56,
  };
  private readonly aimState: WeaponAimOffset = {
    camPitchOffset: 0,
    camYawOffset: 0,
    weaponKickZ: 0,
    weaponKickPitch: 0,
    weaponYawRecoil: 0,
    aimAlpha: 0,
    scopeAlpha: 0,
    hasOptic: false,
    reloadProgress: 0,
    isReloading: false,
    fireFlashTimer: 0,
    adsFov: 38,
    sightOffsetX: 0,
    sightOffsetY: 0.092,
    sightOffsetZ: -0.042,
  };

  constructor(
    scene: THREE.Scene,
    weaponMountAnchor: THREE.Group,
    config: WeaponConfig,
    resourceManager: ResourceManager,
    audio: WeaponAudioSystem,
    preset: GraphicsPresetConfig
  ) {
    this.config = config;
    this.resourceManager = resourceManager;
    this.audio = audio;
    this.activePreset = preset;
    this.shadowsActive = preset.shadowsEnabled;
    this.fireMode = config.defaultFireMode;
    this.ammoInMag = config.magazineCapacity;
    this.reserveAmmo = config.initialReserveAmmo;

    this.mount = buildAssaultRifleModel(config, resourceManager, preset);
    weaponMountAnchor.add(this.mount.root);

    this.effects = new WeaponEffectsPool(
      scene,
      this.mount.muzzleAnchor,
      resourceManager,
      preset.id
    );

    this.hudSnapshot = {
      weaponId: config.id,
      weaponName: config.shortName,
      ammoInMag: this.ammoInMag,
      magazineCapacity: config.magazineCapacity,
      reserveAmmo: this.reserveAmmo,
      isReloading: false,
      reloadProgress: 0,
      isAiming: false,
      hasOptic: false,
      scopeAlpha: 0,
      fireMode: this.fireMode,
      crosshairSpread: 0,
      hitConfirmAlpha: 0,
    };

    if (config.defaultOptic) {
      this.attachOptic(config.defaultOptic);
    } else {
      this.resetIronSightAlignment();
    }
  }

  /**
   * Mounts a TacticalOptic instance (or creates one from config) onto the weapon's
   * upper Picatinny rail, updating ADS FOV and optical alignment automatically.
   */
  public attachOptic(
    opticOrConfig: TacticalOptic | WeaponOpticConfig | null
  ): Readonly<WeaponSightAlignment> {
    if (this.activeOptic && this.activeOptic !== opticOrConfig) {
      this.activeOptic.dispose();
      this.activeOptic = null;
    }

    if (!opticOrConfig) {
      this.resetIronSightAlignment();
      return this.sightAlignment;
    }

    const optic =
      opticOrConfig instanceof TacticalOptic
        ? opticOrConfig
        : new TacticalOptic(
            opticOrConfig,
            this.mount.gunmetalMaterial,
            this.resourceManager,
            this.activePreset
          );

    optic.applyPreset(this.activePreset, this.shadowsActive);
    optic.mount(this, this.sightAlignment);
    this.activeOptic = optic;
    this.syncAimSightFields();
    return this.sightAlignment;
  }

  public detachOptic(): Readonly<WeaponSightAlignment> {
    return this.attachOptic(null);
  }

  public getMountedOptic(): TacticalOptic | null {
    return this.activeOptic;
  }

  public getActiveOptic(): WeaponOpticConfig | null {
    return this.activeOptic ? this.activeOptic.config : null;
  }

  public getSightAlignment(): Readonly<WeaponSightAlignment> {
    return this.sightAlignment;
  }

  /**
   * Computes world-space ADS camera eye position, look target, and quaternion
   * directly from the currently mounted TacticalOptic's world orientation.
   */
  public computeAdsCameraTransform(
    outEyePos: THREE.Vector3,
    outLookTarget: THREE.Vector3,
    outCamQuat: THREE.Quaternion
  ): boolean {
    if (!this.activeOptic) {
      return false;
    }
    return this.activeOptic.getWorldCameraAlignment(
      outEyePos,
      outLookTarget,
      outCamQuat
    );
  }

  private resetIronSightAlignment(): void {
    this.mount.opticAnchor.position.copy(this.config.upperRailOrigin);
    this.mount.sightAnchor.position.copy(this.config.ironSightOffset);
    this.sightAlignment.hasOptic = false;
    this.sightAlignment.opticId = null;
    this.sightAlignment.sightLocalOffset.copy(this.config.ironSightOffset);
    this.sightAlignment.adsFov = this.config.adsFov;
    this.syncAimSightFields();
  }

  private syncAimSightFields(): void {
    this.aimState.hasOptic = this.sightAlignment.hasOptic;
    this.aimState.adsFov = this.sightAlignment.adsFov;
    this.aimState.sightOffsetX = this.sightAlignment.sightLocalOffset.x;
    this.aimState.sightOffsetY = this.sightAlignment.sightLocalOffset.y;
    this.aimState.sightOffsetZ = this.sightAlignment.sightLocalOffset.z;
  }

  public applyPreset(preset: GraphicsPresetConfig, shadowsActive: boolean): void {
    this.activePreset = preset;
    this.shadowsActive = shadowsActive;
    updateWeaponModelPreset(this.mount, preset, shadowsActive);
    this.activeOptic?.applyPreset(preset, shadowsActive);
    this.effects.setPreset(preset.id);
  }

  public resetWeaponState(): void {
    this.fireMode = this.config.defaultFireMode;
    this.ammoInMag = this.config.magazineCapacity;
    this.reserveAmmo = this.config.initialReserveAmmo;
    this.isReloading = false;
    this.reloadElapsed = 0;
    this.fireCooldown = 0;
    this.semiTriggerLocked = false;
    this.emptyClickCooldown = 0;
    this.recentCombatTimer = 0;
    this.aimAlpha = 0;
    this.isAiming = false;
    this.camRecoilPitch = 0;
    this.camRecoilYaw = 0;
    this.weaponKickZ = 0;
    this.weaponKickPitch = 0;
    this.weaponYawRecoil = 0;
    this.fireFlashTimer = 0;
    this.hitConfirmTimer = 0;
    this.crosshairSpread = 0;
    this.mount.magazineGroup.position.set(0, -0.002, 0.092);
    this.mount.magazineGroup.rotation.set(0, 0, 0);
  }

  public toggleFireMode(): FireMode {
    this.fireMode =
      this.fireMode === FireMode.AUTO ? FireMode.SEMI : FireMode.AUTO;
    return this.fireMode;
  }

  public isCombatStanceActive(): boolean {
    return this.isAiming || this.recentCombatTimer > 0;
  }

  public startReload(): boolean {
    if (
      this.isReloading ||
      this.ammoInMag >= this.config.magazineCapacity ||
      this.reserveAmmo <= 0
    ) {
      return false;
    }
    this.isReloading = true;
    this.reloadElapsed = 0;
    this.audio.playReload();
    return true;
  }

  public updatePreCamera(
    dt: number,
    aimHeld: boolean,
    isSprinting: boolean,
    reloadRequested: boolean,
    fireModeToggleRequested: boolean,
    playerHorizSpeed: number
  ): WeaponAimOffset {
    if (fireModeToggleRequested) {
      this.toggleFireMode();
    }

    if (this.fireCooldown > 0) this.fireCooldown = Math.max(0, this.fireCooldown - dt);
    if (this.emptyClickCooldown > 0) {
      this.emptyClickCooldown = Math.max(0, this.emptyClickCooldown - dt);
    }
    if (this.recentCombatTimer > 0) {
      this.recentCombatTimer = Math.max(0, this.recentCombatTimer - dt);
    }
    if (this.fireFlashTimer > 0) {
      this.fireFlashTimer = Math.max(0, this.fireFlashTimer - dt);
    }
    if (this.hitConfirmTimer > 0) {
      this.hitConfirmTimer = Math.max(0, this.hitConfirmTimer - dt);
    }

    // Handle reload request & magazine completion
    if (reloadRequested) {
      this.startReload();
    }

    let reloadProgress = 0;
    if (this.isReloading) {
      this.reloadElapsed += dt;
      reloadProgress = Math.min(1, this.reloadElapsed / this.config.reloadDurationSec);
      this.updateMagazineAnimation(reloadProgress);

      if (this.reloadElapsed >= this.config.reloadDurationSec) {
        const needed = this.config.magazineCapacity - this.ammoInMag;
        const transferred = Math.min(needed, this.reserveAmmo);
        this.ammoInMag += transferred;
        this.reserveAmmo -= transferred;
        this.isReloading = false;
        this.reloadElapsed = 0;
        reloadProgress = 0;
        this.mount.magazineGroup.position.set(0, -0.002, 0.092);
        this.mount.magazineGroup.rotation.set(0, 0, 0);
      }
    }

    // ADS transition (sprint or reload pauses ADS cleanly)
    const targetAim = aimHeld && !isSprinting && !this.isReloading ? 1 : 0;
    this.isAiming = targetAim > 0.5;
    this.aimAlpha = THREE.MathUtils.damp(this.aimAlpha, targetAim, 14, dt);

    // Recoil recovery (smooth exponential spring back)
    const recRate = this.config.recoilRecoverySpeed;
    this.camRecoilPitch = THREE.MathUtils.damp(this.camRecoilPitch, 0, recRate, dt);
    this.camRecoilYaw = THREE.MathUtils.damp(this.camRecoilYaw, 0, recRate * 1.15, dt);
    this.weaponKickZ = THREE.MathUtils.damp(this.weaponKickZ, 0, 18, dt);
    this.weaponKickPitch = THREE.MathUtils.damp(this.weaponKickPitch, 0, 16, dt);
    this.weaponYawRecoil = THREE.MathUtils.damp(this.weaponYawRecoil, 0, 16, dt);

    // Dynamic reticle spread
    const moveSpread = Math.min(1, playerHorizSpeed / 6.5) * 0.65;
    const recoilSpread = Math.min(1, this.weaponKickPitch / 0.14);
    const baseSpread = this.isAiming ? 0.12 : 0.45;
    const targetSpread = Math.min(1.4, baseSpread + moveSpread * (1 - this.aimAlpha * 0.6) + recoilSpread);
    this.crosshairSpread = THREE.MathUtils.damp(this.crosshairSpread, targetSpread, 14, dt);

    this.effects.update(dt);

    const scopeAlpha = this.activeOptic
      ? THREE.MathUtils.smoothstep(this.aimAlpha, 0.72, 0.96)
      : 0;

    this.aimState.camPitchOffset = this.camRecoilPitch;
    this.aimState.camYawOffset = this.camRecoilYaw;
    this.aimState.weaponKickZ = this.weaponKickZ;
    this.aimState.weaponKickPitch = this.weaponKickPitch;
    this.aimState.weaponYawRecoil = this.weaponYawRecoil;
    this.aimState.aimAlpha = this.aimAlpha;
    this.aimState.scopeAlpha = scopeAlpha;
    this.aimState.hasOptic = this.sightAlignment.hasOptic;
    this.aimState.reloadProgress = reloadProgress;
    this.aimState.isReloading = this.isReloading;
    this.aimState.fireFlashTimer = this.fireFlashTimer;

    return this.aimState;
  }

  /**
   * Executes firing after camera and character matrices are updated for the current frame,
   * ensuring barrel muzzle coordinates and camera center reticle raycast match 1:1.
   */
  public processFiring(
    fireHeld: boolean,
    isSprinting: boolean,
    camera: THREE.PerspectiveCamera,
    collisionWorld: CollisionWorld
  ): void {
    if (!fireHeld) {
      this.semiTriggerLocked = false;
      return;
    }

    if (this.isReloading || isSprinting) {
      return;
    }

    if (this.fireMode === FireMode.SEMI && this.semiTriggerLocked) {
      return;
    }

    if (this.fireCooldown > 0) {
      return;
    }

    if (this.ammoInMag <= 0) {
      if (this.emptyClickCooldown <= 0) {
        this.audio.playEmptyClick();
        this.emptyClickCooldown = 0.25;
        this.semiTriggerLocked = true;
        // Auto-trigger tactical reload if reserve ammo remains
        if (this.reserveAmmo > 0) {
          this.startReload();
        }
      }
      return;
    }

    // Consume round and set RPM cooldown
    this.ammoInMag -= 1;
    this.firedThisStep = true;
    this.fireCooldown = 60 / this.config.fireRateRpm;
    this.recentCombatTimer = 0.55;
    this.fireFlashTimer = 0.05;
    if (this.fireMode === FireMode.SEMI) {
      this.semiTriggerLocked = true;
    }

    // Apply controlled recoil (tighter while in ADS)
    const adsFactor = 1 - this.aimAlpha * 0.35;
    this.camRecoilPitch = Math.min(
      0.19,
      this.camRecoilPitch + this.config.recoilCameraPitch * adsFactor
    );
    const yawJitter = (Math.random() * 2 - 1) * this.config.recoilCameraYaw * adsFactor;
    this.camRecoilYaw = THREE.MathUtils.clamp(
      this.camRecoilYaw + yawJitter,
      -0.065,
      0.065
    );
    this.weaponKickZ = Math.min(0.065, this.weaponKickZ + this.config.recoilWeaponKickZ);
    this.weaponKickPitch = Math.min(
      0.16,
      this.weaponKickPitch + this.config.recoilWeaponPitch * adsFactor
    );
    this.weaponYawRecoil = (Math.random() * 2 - 1) * 0.018;

    // Update world matrices once on weapon anchors before raycast/effects
    this.mount.root.updateWorldMatrix(true, true);
    this.mount.muzzleAnchor.getWorldPosition(this.muzzleWorldPos);
    this.mount.ejectionAnchor.getWorldPosition(this.ejectWorldPos);
    this.mount.ejectionAnchor.getWorldQuaternion(this.scratchQuat);
    this.ejectRightDir.set(1, 0, 0).applyQuaternion(this.scratchQuat);

    // Muzzle flash, shell casing, and rifle shot SFX
    this.effects.triggerMuzzleFlash();
    this.effects.spawnShellCasing(
      this.ejectWorldPos.x,
      this.ejectWorldPos.y,
      this.ejectWorldPos.z,
      this.ejectRightDir.x,
      this.ejectRightDir.y,
      this.ejectRightDir.z
    );
    this.audio.playFire(false);

    // Hitscan Raycast from Camera Center + Muzzle Obstruction Check
    this.camRayOrigin.copy(camera.position);
    camera.getWorldDirection(this.camRayDir);

    const worldHit = collisionWorld.raycastHit(
      this.camRayOrigin.x,
      this.camRayOrigin.y,
      this.camRayOrigin.z,
      this.camRayDir.x,
      this.camRayDir.y,
      this.camRayDir.z,
      this.config.rangeMeters,
      this.scratchHit
    );

    const hitTarget = this.damageSystem.raycastTargets(
      this.camRayOrigin.x,
      this.camRayOrigin.y,
      this.camRayOrigin.z,
      this.camRayDir.x,
      this.camRayDir.y,
      this.camRayDir.z,
      worldHit ? this.scratchHit.distance : this.config.rangeMeters,
      this.scratchHit
    );

    const aimDist = this.scratchHit.hit
      ? this.scratchHit.distance
      : this.config.rangeMeters;
    this.aimTargetPos.set(
      this.camRayOrigin.x + this.camRayDir.x * aimDist,
      this.camRayOrigin.y + this.camRayDir.y * aimDist,
      this.camRayOrigin.z + this.camRayDir.z * aimDist
    );

    // Check if an obstacle is directly in front of the rifle muzzle before aim point
    this.muzzleWorldDir.subVectors(this.aimTargetPos, this.muzzleWorldPos);
    const muzzleToAimDist = this.muzzleWorldDir.length();
    let finalHit = this.scratchHit;
    let finalTarget = hitTarget;

    if (muzzleToAimDist > 0.15) {
      this.muzzleWorldDir.multiplyScalar(1 / muzzleToAimDist);
      const blockedNearMuzzle = collisionWorld.raycastHit(
        this.muzzleWorldPos.x,
        this.muzzleWorldPos.y,
        this.muzzleWorldPos.z,
        this.muzzleWorldDir.x,
        this.muzzleWorldDir.y,
        this.muzzleWorldDir.z,
        Math.max(0.1, muzzleToAimDist - 0.12),
        this.muzzleHit
      );

      if (blockedNearMuzzle) {
        finalHit = this.muzzleHit;
        finalTarget = null;
      }
    } else {
      this.muzzleWorldDir.copy(this.camRayDir);
    }

    if (finalHit.hit) {
      this.effects.spawnImpact(
        finalHit.x,
        finalHit.y,
        finalHit.z,
        finalHit.nx,
        finalHit.ny,
        finalHit.nz
      );

      if (finalTarget) {
        this.hitConfirmTimer = 0.14;
        const targetHeight = Math.max(0.5, finalTarget.maxY - finalTarget.minY);
        const isHeadshot = finalHit.y >= finalTarget.minY + targetHeight * 0.78;
        this.damageContext.damage = isHeadshot
          ? Math.round(this.config.damage * 1.5)
          : this.config.damage;
        this.damageContext.hitX = finalHit.x;
        this.damageContext.hitY = finalHit.y;
        this.damageContext.hitZ = finalHit.z;
        this.damageContext.dirX = this.muzzleWorldDir.x;
        this.damageContext.dirY = this.muzzleWorldDir.y;
        this.damageContext.dirZ = this.muzzleWorldDir.z;
        this.damageContext.weaponId = this.config.id;
        this.damageContext.isHeadshot = isHeadshot;
        this.damageSystem.dispatchHit(finalTarget, this.damageContext);
      }
    }
  }

  private updateMagazineAnimation(progress: number): void {
    // 0.0 - 0.35: Drop spent magazine out
    // 0.35 - 0.55: Off-rifle swap window
    // 0.55 - 0.85: Insert fresh magazine upward into magwell
    // 0.85 - 1.00: Seated
    let dropFactor = 0;
    if (progress < 0.35) {
      dropFactor = progress / 0.35;
    } else if (progress < 0.55) {
      dropFactor = 1;
    } else if (progress < 0.85) {
      dropFactor = 1 - (progress - 0.55) / 0.3;
    }

    this.mount.magazineGroup.position.set(
      0,
      -0.002 - dropFactor * 0.24,
      0.092 - dropFactor * 0.03
    );
    this.mount.magazineGroup.rotation.x = dropFactor * 0.25;
  }

  public consumeShotFired(): boolean {
    const fired = this.firedThisStep;
    this.firedThisStep = false;
    return fired;
  }

  public getHudSnapshot(): WeaponHudSnapshot {
    this.hudSnapshot.ammoInMag = this.ammoInMag;
    this.hudSnapshot.reserveAmmo = this.reserveAmmo;
    this.hudSnapshot.isReloading = this.isReloading;
    this.hudSnapshot.reloadProgress = this.isReloading
      ? Math.min(1, this.reloadElapsed / this.config.reloadDurationSec)
      : 0;
    this.hudSnapshot.isAiming = this.isAiming;
    this.hudSnapshot.hasOptic = this.sightAlignment.hasOptic;
    this.hudSnapshot.scopeAlpha = this.aimState.scopeAlpha;
    this.hudSnapshot.fireMode = this.fireMode;
    this.hudSnapshot.crosshairSpread = this.crosshairSpread;
    this.hudSnapshot.hitConfirmAlpha =
      this.hitConfirmTimer > 0 ? Math.min(1, this.hitConfirmTimer / 0.14) : 0;
    return this.hudSnapshot;
  }

  public dispose(): void {
    this.damageSystem.clear();
    if (this.activeOptic) {
      this.activeOptic.dispose();
      this.activeOptic = null;
    }
  }
}
