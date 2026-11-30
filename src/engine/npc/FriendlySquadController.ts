import * as THREE from 'three';
import { WeaponAudioSystem } from '../audio/WeaponAudioSystem';
import { CollisionWorld } from '../player/CollisionWorld';
import { GraphicsPreset, GraphicsPresetConfig } from '../types';
import { WeaponRaycastHit } from '../weapon/types';
import { CoverPointSystem } from './CoverPointSystem';
import { EnemyAIController } from './EnemyAIController';
import { NPCAnimationController } from './NPCAnimationController';
import { NPC_PRESET_TUNING } from './NPCConfig';
import { SharedNPCRigLibrary } from './NPCModelBuilder';
import {
  CoverPoint,
  FriendlySquadMemberConfig,
  HostageNpcRig,
  NPCAnimClip,
} from './types';

const SQUAD_RADIUS = 0.31;
const SQUAD_HEIGHT = 1.74;
const SQUAD_STEP_HEIGHT = 0.24;
const MAX_BREADCRUMBS = 24;
const BREADCRUMB_SPACING_SQ = 1.2 * 1.2;

function shortestAngleDiff(from: number, to: number): number {
  let diff = (to - from) % (Math.PI * 2);
  if (diff > Math.PI) diff -= Math.PI * 2;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return diff;
}

interface SquadMemberUnit {
  config: FriendlySquadMemberConfig;
  rig: HostageNpcRig;
  animator: NPCAnimationController;
  position: THREE.Vector3;
  prevPos: THREE.Vector3;
  bodyYaw: number;
  currentSpeed: number;
  fireCooldown: number;
  flashTimer: number;
  thinkTimer: number;
  coverCheckTimer: number;
  activeCover: CoverPoint | null;
  stuckTimer: number;
  stuckStrafeDir: -1 | 1;
  boarded: boolean;
  cachedTarget: EnemyAIController | null;
}

/**
 * Lightweight 3-AI friendly squad controller for Mission 4 (total 4-soldier squad with player).
 * - Follows player via 24-point breadcrumb trail + rotated formation offsets
 * - Resolves every movement step against CollisionWorld (zero wall clipping)
 * - Seeks nearby tactical cover when engaging enemies near the player
 * - Fires attenuated carbine shots at visible active enemies
 * - Boards the extraction helicopter cleanly during exfil sequence
 */
export class FriendlySquadController {
  private readonly members: SquadMemberUnit[] = [];
  private activePreset: GraphicsPreset;

  // Shared player breadcrumb trail (zero runtime heap allocations)
  private readonly crumbX = new Float32Array(MAX_BREADCRUMBS);
  private readonly crumbY = new Float32Array(MAX_BREADCRUMBS);
  private readonly crumbZ = new Float32Array(MAX_BREADCRUMBS);
  private crumbCount = 0;

  private readonly rayHit: WeaponRaycastHit = {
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

  constructor(
    scene: THREE.Scene,
    rigLibrary: SharedNPCRigLibrary,
    preset: GraphicsPresetConfig,
    configs: readonly FriendlySquadMemberConfig[]
  ) {
    this.activePreset = preset.id;
    for (let i = 0; i < configs.length; i++) {
      const cfg = configs[i];
      const rig = rigLibrary.buildFriendlySoldierRig(cfg.id, preset);
      scene.add(rig.root);
      this.members.push({
        config: cfg,
        rig,
        animator: new NPCAnimationController(),
        position: new THREE.Vector3(cfg.spawnX, cfg.spawnY, cfg.spawnZ),
        prevPos: new THREE.Vector3(cfg.spawnX, cfg.spawnY, cfg.spawnZ),
        bodyYaw: cfg.spawnYaw,
        currentSpeed: 0,
        fireCooldown: 0.25 + i * 0.22,
        flashTimer: 0,
        thinkTimer: i * 0.08,
        coverCheckTimer: i * 0.35,
        activeCover: null,
        stuckTimer: 0,
        stuckStrafeDir: i % 2 === 0 ? 1 : -1,
        boarded: false,
        cachedTarget: null,
      });
    }
    this.reset();
  }

  public getCount(): number {
    return this.members.length;
  }

  public applyPreset(preset: GraphicsPreset): void {
    this.activePreset = preset;
    const tuning = NPC_PRESET_TUNING[preset];
    for (let i = 0; i < this.members.length; i++) {
      const m = this.members[i];
      for (let j = 0; j < m.rig.allMeshes.length; j++) {
        m.rig.allMeshes[j].castShadow = tuning.castShadows;
      }
      if (!tuning.enableEnemyMuzzleFlash && m.rig.muzzleFlashMesh) {
        m.rig.muzzleFlashMesh.visible = false;
      }
    }
  }

  public setAllVisible(visible: boolean): void {
    for (let i = 0; i < this.members.length; i++) {
      const m = this.members[i];
      m.rig.root.visible = visible && !m.boarded;
      if (!visible && m.rig.muzzleFlashMesh) {
        m.rig.muzzleFlashMesh.visible = false;
      }
    }
  }

  public reset(coverSystem?: CoverPointSystem): void {
    this.crumbCount = 0;
    for (let i = 0; i < this.members.length; i++) {
      const m = this.members[i];
      coverSystem?.releaseForEnemy(m.config.id);
      m.activeCover = null;
      m.cachedTarget = null;
      m.position.set(m.config.spawnX, m.config.spawnY, m.config.spawnZ);
      m.prevPos.copy(m.position);
      m.bodyYaw = m.config.spawnYaw;
      m.currentSpeed = 0;
      m.fireCooldown = 0.3 + i * 0.2;
      m.flashTimer = 0;
      m.thinkTimer = i * 0.08;
      m.coverCheckTimer = 0.4 + i * 0.3;
      m.stuckTimer = 0;
      m.boarded = false;
      m.animator.reset();

      m.rig.root.visible = true;
      m.rig.root.position.copy(m.position);
      m.rig.root.rotation.y = m.bodyYaw;
      if (m.rig.muzzleFlashMesh) {
        m.rig.muzzleFlashMesh.visible = false;
      }
    }
  }

  public update(
    dt: number,
    playerPos: THREE.Vector3,
    playerYaw: number,
    playerAlive: boolean,
    activeEnemies: readonly EnemyAIController[],
    coverSystem: CoverPointSystem,
    escortPositions: readonly THREE.Vector3[],
    collisionWorld: CollisionWorld,
    audioSystem: WeaponAudioSystem
  ): void {
    if (this.members.length === 0) return;

    this.recordPlayerBreadcrumb(playerPos);
    const tuning = NPC_PRESET_TUNING[this.activePreset];
    const isLowPreset = this.activePreset === GraphicsPreset.LOW;

    // Player forward & right horizontal basis vectors from playerYaw
    const sinY = Math.sin(playerYaw);
    const cosY = Math.cos(playerYaw);
    const rightX = cosY;
    const rightZ = -sinY;

    for (let i = 0; i < this.members.length; i++) {
      const m = this.members[i];
      if (m.boarded) continue;

      if (m.flashTimer > 0) {
        m.flashTimer = Math.max(0, m.flashTimer - dt);
        if (m.flashTimer <= 0 && m.rig.muzzleFlashMesh) {
          m.rig.muzzleFlashMesh.visible = false;
        }
      }
      if (m.fireCooldown > 0) {
        m.fireCooldown = Math.max(0, m.fireCooldown - dt);
      }

      // 1. Staggered enemy line-of-sight scan
      m.thinkTimer -= dt;
      if (m.thinkTimer <= 0) {
        m.thinkTimer = 0.22;
        m.cachedTarget = playerAlive
          ? this.findVisibleEnemy(m, activeEnemies, collisionWorld)
          : null;
      } else if (m.cachedTarget && m.cachedTarget.isDead()) {
        m.cachedTarget = null;
      }

      // 2. Desired formation slot behind/flanking player
      const desiredSlotX =
        playerPos.x +
        rightX * m.config.formationOffsetX +
        sinY * m.config.formationOffsetZ;
      const desiredSlotZ =
        playerPos.z +
        rightZ * m.config.formationOffsetX +
        cosY * m.config.formationOffsetZ;

      const distToPlayer = Math.hypot(
        playerPos.x - m.position.x,
        playerPos.z - m.position.z
      );

      // 3. Tactical cover check when engaging nearby enemies & close to player
      m.coverCheckTimer -= dt;
      if (m.cachedTarget && distToPlayer < 12.0 && playerAlive) {
        if (m.coverCheckTimer <= 0) {
          m.coverCheckTimer = 1.35;
          const cov = coverSystem.acquireBestCover(
            m.config.id,
            m.position,
            m.cachedTarget.getPosition(),
            collisionWorld,
            9.0
          );
          m.activeCover = cov;
        }
      } else if (m.activeCover) {
        coverSystem.releaseForEnemy(m.config.id);
        m.activeCover = null;
      }

      // If player moves far ahead, drop cover and sprint to rejoin formation
      if (m.activeCover && distToPlayer > 12.5) {
        coverSystem.releaseForEnemy(m.config.id);
        m.activeCover = null;
      }

      // 4. Compute collision-safe steering destination
      let targetX = desiredSlotX;
      let targetY = playerPos.y;
      let targetZ = desiredSlotZ;

      if (m.activeCover && distToPlayer <= 11.5) {
        targetX = m.activeCover.x;
        targetY = m.activeCover.y;
        targetZ = m.activeCover.z;
      } else {
        const directClear = this.hasClearPath(
          m.position.x,
          m.position.y,
          m.position.z,
          desiredSlotX,
          playerPos.y,
          desiredSlotZ,
          collisionWorld
        );
        if (!directClear && this.crumbCount > 0) {
          // Follow player's recorded doorway/corner breadcrumb trail
          let chosenIdx = 0;
          for (let c = this.crumbCount - 1; c >= 0; c--) {
            if (
              this.hasClearPath(
                m.position.x,
                m.position.y,
                m.position.z,
                this.crumbX[c],
                this.crumbY[c],
                this.crumbZ[c],
                collisionWorld
              )
            ) {
              chosenIdx = c;
              break;
            }
          }
          targetX = this.crumbX[chosenIdx];
          targetY = this.crumbY[chosenIdx];
          targetZ = this.crumbZ[chosenIdx];
        }
      }

      const toTargetX = targetX - m.position.x;
      const toTargetZ = targetZ - m.position.z;
      const targetDist = Math.hypot(toTargetX, toTargetZ);

      let moveSpeed = 0;
      let clip = NPCAnimClip.IDLE;
      const stopThreshold = m.activeCover ? 0.45 : 0.95;

      m.prevPos.copy(m.position);

      if (playerAlive && (targetDist > stopThreshold || distToPlayer > 6.5)) {
        const speedTarget =
          distToPlayer > 5.2 || targetDist > 4.5
            ? m.config.runSpeed
            : m.config.walkSpeed;

        let dirX = toTargetX / Math.max(targetDist, 0.001);
        let dirZ = toTargetZ / Math.max(targetDist, 0.001);

        if (m.stuckTimer > 0) {
          m.stuckTimer = Math.max(0, m.stuckTimer - dt);
          const rx = -dirZ * m.stuckStrafeDir;
          const rz = dirX * m.stuckStrafeDir;
          dirX = dirX * 0.52 + rx * 0.85;
          dirZ = dirZ * 0.52 + rz * 0.85;
          const len = Math.hypot(dirX, dirZ) || 1;
          dirX /= len;
          dirZ /= len;
        }

        m.currentSpeed = THREE.MathUtils.damp(m.currentSpeed, speedTarget, 10, dt);
        m.position.x += dirX * m.currentSpeed * dt;
        m.position.z += dirZ * m.currentSpeed * dt;

        const { groundY } = collisionWorld.resolveCharacter(
          m.position,
          SQUAD_RADIUS,
          SQUAD_HEIGHT,
          SQUAD_STEP_HEIGHT
        );
        m.position.y = groundY;

        const movedDist = Math.hypot(
          m.position.x - m.prevPos.x,
          m.position.z - m.prevPos.z
        );
        moveSpeed = movedDist / Math.max(dt, 0.001);

        if (m.currentSpeed * dt > 0.01 && movedDist < m.currentSpeed * dt * 0.2) {
          if (m.stuckTimer <= 0) {
            m.stuckStrafeDir = m.stuckStrafeDir === 1 ? -1 : 1;
            m.stuckTimer = 0.5;
          }
        }

        clip = m.currentSpeed > 3.2 ? NPCAnimClip.RUN : NPCAnimClip.WALK;
      } else {
        m.currentSpeed = THREE.MathUtils.damp(m.currentSpeed, 0, 12, dt);
        const { groundY } = collisionWorld.resolveCharacter(
          m.position,
          SQUAD_RADIUS,
          SQUAD_HEIGHT,
          SQUAD_STEP_HEIGHT
        );
        m.position.y = groundY;
      }

      // 5. Gentle collision-safe separation from player, squadmates, and civilians
      this.applyActorSeparation(m, playerPos, 1.15, dt);
      for (let j = 0; j < this.members.length; j++) {
        if (i === j || this.members[j].boarded) continue;
        this.applyActorSeparation(m, this.members[j].position, 1.05, dt);
      }
      for (let e = 0; e < escortPositions.length; e++) {
        this.applyActorSeparation(m, escortPositions[e], 0.95, dt);
      }

      const { groundY: finalGround } = collisionWorld.resolveCharacter(
        m.position,
        SQUAD_RADIUS,
        SQUAD_HEIGHT,
        SQUAD_STEP_HEIGHT
      );
      m.position.y = finalGround;

      // 6. Combat firing & orientation
      let isAiming = false;
      let faceX = m.position.x + Math.sin(playerYaw + Math.PI);
      let faceZ = m.position.z + Math.cos(playerYaw + Math.PI);

      if (m.cachedTarget && !m.cachedTarget.isDead() && playerAlive) {
        const ePos = m.cachedTarget.getPosition();
        faceX = ePos.x;
        faceZ = ePos.z;
        isAiming = true;
        if (moveSpeed < 0.25) {
          clip = NPCAnimClip.AIM;
        }

        if (m.fireCooldown <= 0 && moveSpeed < m.config.runSpeed * 0.9) {
          this.fireAtEnemy(
            m,
            m.cachedTarget,
            playerPos,
            collisionWorld,
            audioSystem,
            tuning.enableEnemyMuzzleFlash
          );
        }
      } else if (moveSpeed > 0.25) {
        faceX = targetX;
        faceZ = targetZ;
      }

      const fdx = faceX - m.position.x;
      const fdz = faceZ - m.position.z;
      if (fdx * fdx + fdz * fdz > 0.02) {
        const desiredYaw = Math.atan2(fdx, fdz);
        const diff = shortestAngleDiff(m.bodyYaw, desiredYaw);
        m.bodyYaw += diff * (1 - Math.exp(-(isAiming ? 12 : 8) * dt));
      }

      m.rig.root.position.copy(m.position);
      m.rig.root.rotation.y = m.bodyYaw;

      m.animator.updateEnemy(
        m.rig,
        clip,
        dt,
        moveSpeed,
        isAiming,
        isLowPreset
      );
    }
  }

  /**
   * Steers squadmates into the extraction helicopter at the end of Mission 4
   * and hides each soldier once boarded.
   */
  public updateBoarding(
    dt: number,
    padX: number,
    _padY: number,
    padZ: number,
    collisionWorld: CollisionWorld
  ): boolean {
    let allBoarded = true;
    const isLowPreset = this.activePreset === GraphicsPreset.LOW;

    for (let i = 0; i < this.members.length; i++) {
      const m = this.members[i];
      if (m.boarded) continue;
      if (m.rig.muzzleFlashMesh) {
        m.rig.muzzleFlashMesh.visible = false;
      }

      const dx = padX - m.position.x;
      const dz = padZ - m.position.z;
      const dist = Math.hypot(dx, dz);

      if (dist <= 1.45) {
        m.boarded = true;
        m.rig.root.visible = false;
        continue;
      }

      allBoarded = false;
      const speed = m.config.runSpeed;
      m.position.x += (dx / dist) * speed * dt;
      m.position.z += (dz / dist) * speed * dt;

      const { groundY } = collisionWorld.resolveCharacter(
        m.position,
        SQUAD_RADIUS,
        SQUAD_HEIGHT,
        SQUAD_STEP_HEIGHT
      );
      m.position.y = groundY;

      const desiredYaw = Math.atan2(dx, dz);
      const diff = shortestAngleDiff(m.bodyYaw, desiredYaw);
      m.bodyYaw += diff * (1 - Math.exp(-10 * dt));

      m.rig.root.position.copy(m.position);
      m.rig.root.rotation.y = m.bodyYaw;
      m.animator.updateEnemy(m.rig, NPCAnimClip.RUN, dt, speed, false, isLowPreset);
    }

    return allBoarded;
  }

  public dispose(scene: THREE.Scene): void {
    for (let i = 0; i < this.members.length; i++) {
      const m = this.members[i];
      scene.remove(m.rig.root);
      m.rig.disposeRig?.();
    }
    this.members.length = 0;
  }

  private applyActorSeparation(
    m: SquadMemberUnit,
    otherPos: THREE.Vector3,
    minDist: number,
    dt: number
  ): void {
    const dx = m.position.x - otherPos.x;
    const dz = m.position.z - otherPos.z;
    const distSq = dx * dx + dz * dz;
    if (distSq < minDist * minDist && distSq > 0.0004) {
      const dist = Math.sqrt(distSq);
      const push = (minDist - dist) * Math.min(1, dt * 6);
      m.position.x += (dx / dist) * push;
      m.position.z += (dz / dist) * push;
    }
  }

  private findVisibleEnemy(
    m: SquadMemberUnit,
    activeEnemies: readonly EnemyAIController[],
    collisionWorld: CollisionWorld
  ): EnemyAIController | null {
    const maxRangeSq = m.config.effectiveRangeMeters * m.config.effectiveRangeMeters;
    const ox = m.position.x;
    const oy = m.position.y + 1.42;
    const oz = m.position.z;

    let best: EnemyAIController | null = null;
    let bestDistSq = maxRangeSq;

    for (let i = 0; i < activeEnemies.length; i++) {
      const e = activeEnemies[i];
      if (e.isDead()) continue;
      const ePos = e.getPosition();
      const dx = ePos.x - ox;
      const dy = ePos.y + 1.25 - oy;
      const dz = ePos.z - oz;
      const dSq = dx * dx + dy * dy + dz * dz;
      if (dSq >= bestDistSq || dSq < 0.25) continue;

      const dist = Math.sqrt(dSq);
      const blocked = collisionWorld.raycastHit(
        ox,
        oy,
        oz,
        dx / dist,
        dy / dist,
        dz / dist,
        Math.max(0.1, dist - 0.35),
        this.rayHit
      );
      if (!blocked) {
        best = e;
        bestDistSq = dSq;
      }
    }
    return best;
  }

  private fireAtEnemy(
    m: SquadMemberUnit,
    enemy: EnemyAIController,
    playerPos: THREE.Vector3,
    collisionWorld: CollisionWorld,
    audioSystem: WeaponAudioSystem,
    enableFlash: boolean
  ): void {
    m.fireCooldown = m.config.fireCooldownSec + Math.random() * 0.22;
    m.animator.triggerFireRecoil();

    if (enableFlash && m.rig.muzzleFlashMesh) {
      m.rig.muzzleFlashMesh.visible = true;
      m.rig.muzzleFlashMesh.rotation.z = Math.random() * Math.PI * 2;
      m.flashTimer = 0.055;
    }

    const playerDist = Math.hypot(
      playerPos.x - m.position.x,
      playerPos.z - m.position.z
    );
    audioSystem.playEnemyFire(Math.max(7, playerDist));

    const ePos = enemy.getPosition();
    const ox = m.position.x;
    const oy = m.position.y + 1.38;
    const oz = m.position.z;
    const dx = ePos.x - ox;
    const dy = ePos.y + 1.22 - oy;
    const dz = ePos.z - oz;
    const dist = Math.hypot(dx, dy, dz) || 1;

    const wallBlocked = collisionWorld.raycastHit(
      ox,
      oy,
      oz,
      dx / dist,
      dy / dist,
      dz / dist,
      Math.max(0.1, dist - 0.35),
      this.rayHit
    );
    if (wallBlocked) return;

    // 78% accuracy so squad provides meaningful tactical support without trivializing combat
    if (Math.random() > 0.78) return;

    enemy.damageTarget.applyDamage({
      damage: m.config.damagePerShot,
      hitX: ePos.x,
      hitY: ePos.y + 1.24,
      hitZ: ePos.z,
      dirX: dx / dist,
      dirY: dy / dist,
      dirZ: dz / dist,
      isHeadshot: false,
      weaponId: 'vx4_squad_carbine',
    });
  }

  private recordPlayerBreadcrumb(playerPos: THREE.Vector3): void {
    if (this.crumbCount === 0) {
      this.crumbX[0] = playerPos.x;
      this.crumbY[0] = playerPos.y;
      this.crumbZ[0] = playerPos.z;
      this.crumbCount = 1;
      return;
    }

    const last = this.crumbCount - 1;
    const dx = playerPos.x - this.crumbX[last];
    const dz = playerPos.z - this.crumbZ[last];
    if (dx * dx + dz * dz < BREADCRUMB_SPACING_SQ) {
      return;
    }

    if (this.crumbCount < MAX_BREADCRUMBS) {
      this.crumbX[this.crumbCount] = playerPos.x;
      this.crumbY[this.crumbCount] = playerPos.y;
      this.crumbZ[this.crumbCount] = playerPos.z;
      this.crumbCount++;
    } else {
      for (let i = 0; i < MAX_BREADCRUMBS - 1; i++) {
        this.crumbX[i] = this.crumbX[i + 1];
        this.crumbY[i] = this.crumbY[i + 1];
        this.crumbZ[i] = this.crumbZ[i + 1];
      }
      this.crumbX[MAX_BREADCRUMBS - 1] = playerPos.x;
      this.crumbY[MAX_BREADCRUMBS - 1] = playerPos.y;
      this.crumbZ[MAX_BREADCRUMBS - 1] = playerPos.z;
    }
  }

  private hasClearPath(
    ax: number,
    ay: number,
    az: number,
    bx: number,
    by: number,
    bz: number,
    collisionWorld: CollisionWorld
  ): boolean {
    const dx = bx - ax;
    const dz = bz - az;
    const horiz = Math.hypot(dx, dz);
    if (horiz < 0.45) return true;

    const ey0 = ay + 1.15;
    const ey1 = by + 1.15;
    const edy = ey1 - ey0;
    const dist = Math.hypot(dx, edy, dz);
    return !collisionWorld.raycastHit(
      ax,
      ey0,
      az,
      dx / dist,
      edy / dist,
      dz / dist,
      Math.max(0.15, dist - 0.28),
      this.rayHit
    );
  }
}
