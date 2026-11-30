import * as THREE from 'three';
import { WeaponAudioSystem } from '../audio/WeaponAudioSystem';
import { CollisionWorld } from '../player/CollisionWorld';
import {
  DamageableTarget,
  DamageHitContext,
  WeaponRaycastHit,
} from '../weapon/types';
import { EnemyCombatProfile, EnemySoldierRig } from './types';

/**
 * Handles enemy weapon firing timing, burst cadence, accuracy spread,
 * muzzle flash pulse, distance-attenuated SFX, and wall-checked damage rays
 * against the player's DamageableTarget interface.
 */
export class EnemyCombatController {
  private reactionElapsed = 0;
  private burstRemaining = 0;
  private fireCooldown = 0;
  private burstPauseTimer = 0;
  private muzzleFlashTimer = 0;

  private readonly muzzlePos = new THREE.Vector3();
  private readonly dir = new THREE.Vector3();
  private readonly worldHit: WeaponRaycastHit = {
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
  private readonly damageCtx: DamageHitContext = {
    damage: 0,
    hitX: 0,
    hitY: 0,
    hitZ: 0,
    dirX: 0,
    dirY: 0,
    dirZ: 0,
    weaponId: 'enemy_carbine',
  };

  public reset(): void {
    this.reactionElapsed = 0;
    this.burstRemaining = 0;
    this.fireCooldown = 0;
    this.burstPauseTimer = 0;
    this.muzzleFlashTimer = 0;
  }

  public notifyTargetAcquired(
    profile: EnemyCombatProfile,
    difficultyScale = 1.0
  ): void {
    if (this.reactionElapsed <= 0 && this.burstRemaining <= 0) {
      this.reactionElapsed = Math.max(0.18, profile.reactionDelaySec * difficultyScale);
      this.burstRemaining = profile.burstCount;
    }
  }

  public notifySightRegained(
    profile: EnemyCombatProfile,
    difficultyScale = 1.0
  ): void {
    const reacquireDelay = Math.max(
      0.16,
      profile.reactionDelaySec * 0.55 * difficultyScale
    );
    if (this.reactionElapsed < reacquireDelay) {
      this.reactionElapsed = reacquireDelay;
    }
  }

  public isReactionPending(): boolean {
    return this.reactionElapsed > 0;
  }

  public updateVisualTimers(
    dt: number,
    rig: EnemySoldierRig,
    allowMuzzleFlash: boolean
  ): void {
    if (this.muzzleFlashTimer > 0) {
      this.muzzleFlashTimer = Math.max(0, this.muzzleFlashTimer - dt);
      rig.muzzleFlashMesh.visible = allowMuzzleFlash && this.muzzleFlashTimer > 0;
      if (rig.muzzleFlashMesh.visible) {
        rig.muzzleFlashMesh.rotation.z += dt * 28;
      }
    } else if (rig.muzzleFlashMesh.visible) {
      rig.muzzleFlashMesh.visible = false;
    }
  }

  public updateCombat(
    dt: number,
    canShootNow: boolean,
    enemyPos: THREE.Vector3,
    rig: EnemySoldierRig,
    profile: EnemyCombatProfile,
    playerTarget: DamageableTarget | null,
    playerPos: THREE.Vector3,
    playerChestYOffset: number,
    collisionWorld: CollisionWorld,
    audioSystem: WeaponAudioSystem,
    allowMuzzleFlash: boolean,
    onShotFired: () => void,
    enemyYaw?: number,
    spreadMultiplier = 1.0
  ): void {
    if (this.fireCooldown > 0) this.fireCooldown = Math.max(0, this.fireCooldown - dt);
    if (this.burstPauseTimer > 0) {
      this.burstPauseTimer = Math.max(0, this.burstPauseTimer - dt);
    }

    if (!canShootNow || !playerTarget || !playerTarget.isActive()) {
      return;
    }

    if (this.reactionElapsed > 0) {
      this.reactionElapsed = Math.max(0, this.reactionElapsed - dt);
      return;
    }

    if (this.burstPauseTimer > 0 || this.fireCooldown > 0) {
      return;
    }

    const originX = enemyPos.x;
    const originZ = enemyPos.z;
    const tgtX = playerPos.x;
    const tgtY = playerPos.y + playerChestYOffset;
    const tgtZ = playerPos.z;

    // Require soldier body to be roughly turned toward target (~38 deg cone) before pulling trigger
    if (enemyYaw !== undefined) {
      const hdx = tgtX - originX;
      const hdz = tgtZ - originZ;
      const hLen = Math.hypot(hdx, hdz);
      if (hLen > 0.25) {
        const fwdX = Math.sin(enemyYaw);
        const fwdZ = Math.cos(enemyYaw);
        const aimDot = fwdX * (hdx / hLen) + fwdZ * (hdz / hLen);
        if (aimDot < 0.78) {
          return;
        }
      }
    }

    if (this.burstRemaining <= 0) {
      this.burstRemaining = profile.burstCount;
    }

    // Execute shot from enemy center at rifle height toward player torso so rifle barrel
    // cannot clip through thin walls or falsely snag on adjacent doorway edges.
    rig.root.updateMatrixWorld(true);
    rig.muzzleAnchor.getWorldPosition(this.muzzlePos);

    const originY = this.muzzlePos.y;

    this.dir.set(tgtX - originX, tgtY - originY, tgtZ - originZ);
    const dist = this.dir.length();
    if (dist < 0.25 || dist > profile.effectiveRangeMeters) {
      return;
    }
    this.dir.multiplyScalar(1 / dist);

    // Controlled horizontal/vertical dispersion (never laser-perfect)
    const spread = profile.accuracySpreadRad * Math.max(0.75, spreadMultiplier);
    this.dir.x += (Math.random() * 2 - 1) * spread;
    this.dir.y += (Math.random() * 2 - 1) * spread * 0.65;
    this.dir.z += (Math.random() * 2 - 1) * spread;
    this.dir.normalize();

    this.burstRemaining -= 1;
    this.fireCooldown = profile.fireIntervalSec;
    if (this.burstRemaining <= 0) {
      this.burstPauseTimer = profile.burstCooldownSec * (0.85 + Math.random() * 0.35);
    }

    if (allowMuzzleFlash) {
      this.muzzleFlashTimer = 0.045;
      rig.muzzleFlashMesh.visible = true;
    }
    audioSystem.playEnemyFire(dist);
    onShotFired();

    // 1. Check solid obstacles first (walls, barriers, crates block enemy fire)
    const wallHit = collisionWorld.raycastHit(
      originX,
      originY,
      originZ,
      this.dir.x,
      this.dir.y,
      this.dir.z,
      profile.effectiveRangeMeters,
      this.worldHit
    );

    const maxPlayerCheckDist = wallHit
      ? this.worldHit.distance
      : profile.effectiveRangeMeters;

    // 2. Ray vs Player AABB
    if (
      this.rayIntersectsTargetAabb(
        originX,
        originY,
        originZ,
        this.dir.x,
        this.dir.y,
        this.dir.z,
        maxPlayerCheckDist,
        playerTarget
      )
    ) {
      this.damageCtx.damage = profile.damagePerShot;
      this.damageCtx.hitX = playerPos.x;
      this.damageCtx.hitY = tgtY;
      this.damageCtx.hitZ = playerPos.z;
      this.damageCtx.dirX = this.dir.x;
      this.damageCtx.dirY = this.dir.y;
      this.damageCtx.dirZ = this.dir.z;
      playerTarget.applyDamage(this.damageCtx);
    }
  }

  private rayIntersectsTargetAabb(
    ox: number,
    oy: number,
    oz: number,
    dx: number,
    dy: number,
    dz: number,
    maxDist: number,
    target: DamageableTarget
  ): boolean {
    const invDx = Math.abs(dx) > 1e-6 ? 1 / dx : 1e8;
    const invDy = Math.abs(dy) > 1e-6 ? 1 / dy : 1e8;
    const invDz = Math.abs(dz) > 1e-6 ? 1 / dz : 1e8;

    const tx1 = (target.minX - ox) * invDx;
    const tx2 = (target.maxX - ox) * invDx;
    const ty1 = (target.minY - oy) * invDy;
    const ty2 = (target.maxY - oy) * invDy;
    const tz1 = (target.minZ - oz) * invDz;
    const tz2 = (target.maxZ - oz) * invDz;

    const tmin = Math.max(Math.min(tx1, tx2), Math.min(ty1, ty2), Math.min(tz1, tz2));
    const tmax = Math.min(Math.max(tx1, tx2), Math.max(ty1, ty2), Math.max(tz1, tz2));

    return tmax >= Math.max(0.05, tmin) && tmin > 0 && tmin < maxDist;
  }
}
