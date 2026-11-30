import * as THREE from 'three';
import { CollisionWorld } from '../player/CollisionWorld';
import { GraphicsPreset, GraphicsPresetConfig } from '../types';
import { WeaponRaycastHit } from '../weapon/types';
import { NPCAnimationController } from './NPCAnimationController';
import { DEFAULT_HOSTAGE_SPAWN, NPC_PRESET_TUNING } from './NPCConfig';
import { SharedNPCRigLibrary } from './NPCModelBuilder';
import {
  HostageNpcRig,
  HostageRescueCallback,
  HostageRescueEvent,
  HostageRescueReason,
  HostageSpawnConfig,
  HostageState,
  NPCAnimClip,
} from './types';

const HOSTAGE_RADIUS = 0.29;
const HOSTAGE_HEIGHT = 1.72;
const HOSTAGE_STEP_HEIGHT = 0.24;
const MAX_BREADCRUMBS = 24;
const BREADCRUMB_SPACING_SQ = 1.15 * 1.15;

function shortestAngleDiff(from: number, to: number): number {
  let diff = (to - from) % (Math.PI * 2);
  if (diff > Math.PI) diff -= Math.PI * 2;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return diff;
}

/**
 * Lightweight, realistic Civilian Hostage NPC foundation & Mission 1 escort unit:
 * - Supports IDLE, SCARED, FOLLOW_PLAYER, STOP, RESCUED states
 * - Safe interaction prompt & E / Touch button toggle between Rescue/Follow & Hold
 * - Enforces rescue prerequisite guard so objectives cannot complete out of order
 * - Collision-safe following via CollisionWorld with 24-point zero-alloc player
 *   breadcrumb navigation through rooms, desks, doorways, and corridors
 * - Emits reusable onRescueCompleted event when rescued
 */
export class HostageNPCController {
  public readonly config: HostageSpawnConfig;
  public readonly rig: HostageNpcRig;

  private readonly animator = new NPCAnimationController();
  private readonly position = new THREE.Vector3();
  private readonly prevPos = new THREE.Vector3();
  private bodyYaw = 0;
  private currentSpeed = 0;
  private state: HostageState = HostageState.SCARED;
  private rescued = false;
  private rescueUnlocked = true;
  private boarded = false;
  private activePreset: GraphicsPreset;

  private thinkAccumulator = 0;
  private playerNearby = false;
  private distanceToPlayer = 999;
  private stuckStrafeDir: -1 | 1 = 1;
  private stuckTimer = 0;
  private blockedFollowDuration = 0;

  // Fixed pre-allocated player breadcrumb trail for interior doorway/corner escorting
  private readonly crumbX = new Float32Array(MAX_BREADCRUMBS);
  private readonly crumbY = new Float32Array(MAX_BREADCRUMBS);
  private readonly crumbZ = new Float32Array(MAX_BREADCRUMBS);
  private crumbCount = 0;

  private readonly rescueListeners = new Set<HostageRescueCallback>();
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
    config: HostageSpawnConfig = DEFAULT_HOSTAGE_SPAWN
  ) {
    this.config = config;
    this.activePreset = preset.id;
    this.rig =
      config.role === 'soldier'
        ? rigLibrary.buildFriendlySoldierRig(config.id, preset)
        : rigLibrary.buildHostageNpcRig(config.id, preset);
    scene.add(this.rig.root);
    this.reset();
  }

  public reset(): void {
    this.position.set(this.config.spawnX, this.config.spawnY, this.config.spawnZ);
    this.prevPos.copy(this.position);
    this.bodyYaw = this.config.spawnYaw;
    this.currentSpeed = 0;
    this.state = HostageState.SCARED;
    this.rescued = false;
    this.rescueUnlocked = false;
    this.boarded = false;
    this.playerNearby = false;
    this.distanceToPlayer = 999;
    this.thinkAccumulator = 0;
    this.stuckTimer = 0;
    this.blockedFollowDuration = 0;
    this.crumbCount = 0;
    this.animator.reset();

    this.rig.root.visible = true;
    this.rig.root.position.copy(this.position);
    this.rig.root.rotation.y = this.bodyYaw;
  }

  public applyPreset(preset: GraphicsPreset): void {
    this.activePreset = preset;
    const tuning = NPC_PRESET_TUNING[preset];
    for (let i = 0; i < this.rig.allMeshes.length; i++) {
      this.rig.allMeshes[i].castShadow = tuning.castShadows;
    }
  }

  public setRescueUnlocked(unlocked: boolean): void {
    this.rescueUnlocked = unlocked;
  }

  public isRescued(): boolean {
    return this.rescued;
  }

  public getState(): HostageState {
    return this.state;
  }

  public getDistanceToPlayer(): number {
    return this.distanceToPlayer;
  }

  public getPosition(): THREE.Vector3 {
    return this.position;
  }

  public isInteractPromptVisible(): boolean {
    return this.playerNearby && this.state !== HostageState.RESCUED;
  }

  public getInteractActionLabel(): string {
    const isSoldier = this.config.role === 'soldier';
    if (!this.rescued && !this.rescueUnlocked) {
      return isSoldier ? 'Eliminate Nearby Threats First' : 'Clear Hostiles First';
    }
    if (!this.rescued) {
      return isSoldier
        ? `RESCUE ${this.config.name.toUpperCase()}`
        : this.config.name.startsWith('Civilian')
          ? 'RESCUE CIVILIAN'
          : 'RESCUE HOSTAGE';
    }
    if (this.state === HostageState.FOLLOW_PLAYER) {
      return 'Hold Position';
    }
    if (this.state === HostageState.STOP) {
      return 'Follow Me';
    }
    return 'Rescued';
  }

  public subscribeRescueCompleted(cb: HostageRescueCallback): () => void {
    this.rescueListeners.add(cb);
    return () => {
      this.rescueListeners.delete(cb);
    };
  }

  /**
   * Marks the hostage as rescued and emits the reusable rescue event hook.
   * When transitionToFollow is true (Mission 1 active escort), the hostage
   * immediately enters FOLLOW_PLAYER so the player can escort them to extraction.
   */
  public triggerRescue(
    reason: HostageRescueReason = 'manual',
    transitionToFollow = true
  ): void {
    const firstRescue = !this.rescued;
    this.rescued = true;
    this.blockedFollowDuration = 0;
    this.crumbCount = 0;

    if (transitionToFollow) {
      this.state = HostageState.FOLLOW_PLAYER;
    } else {
      this.state = HostageState.RESCUED;
      this.currentSpeed = 0;
      this.playerNearby = false;
    }

    if (firstRescue) {
      const event: HostageRescueEvent = {
        hostageId: this.config.id,
        reason,
        positionX: this.position.x,
        positionY: this.position.y,
        positionZ: this.position.z,
      };
      this.rescueListeners.forEach((cb) => cb(event));
    }
  }

  /**
   * Called once extraction succeeds to transition the escorted civilian into
   * safe relieved RESCUED posture at the extraction pad.
   */
  public markExtractedSafe(): void {
    this.rescued = true;
    this.state = HostageState.RESCUED;
    this.currentSpeed = 0;
    this.playerNearby = false;
    this.crumbCount = 0;
  }

  /**
   * Steers an escorted civilian or friendly soldier smoothly toward the extraction
   * helicopter during final boarding and hides them inside the airframe.
   */
  public updateBoarding(
    dt: number,
    padX: number,
    _padY: number,
    padZ: number,
    collisionWorld: CollisionWorld
  ): boolean {
    if (this.boarded) return true;

    const dx = padX - this.position.x;
    const dz = padZ - this.position.z;
    const dist = Math.hypot(dx, dz);

    if (dist <= 1.35) {
      this.boarded = true;
      this.rig.root.visible = false;
      this.markExtractedSafe();
      return true;
    }

    const speed = this.config.followRunSpeed;
    this.position.x += (dx / dist) * speed * dt;
    this.position.z += (dz / dist) * speed * dt;

    const { groundY } = collisionWorld.resolveCharacter(
      this.position,
      HOSTAGE_RADIUS,
      HOSTAGE_HEIGHT,
      HOSTAGE_STEP_HEIGHT
    );
    this.position.y = groundY;

    const targetYaw = Math.atan2(dx, dz);
    const diff = shortestAngleDiff(this.bodyYaw, targetYaw);
    this.bodyYaw += diff * (1 - Math.exp(-10 * dt));

    this.rig.root.position.copy(this.position);
    this.rig.root.rotation.y = this.bodyYaw;

    if (this.config.role === 'soldier') {
      this.animator.updateFriendlySoldier(
        this.rig,
        NPCAnimClip.FOLLOW,
        dt,
        speed,
        this.activePreset === GraphicsPreset.LOW
      );
    } else {
      this.animator.updateHostage(this.rig, NPCAnimClip.FOLLOW, dt, speed);
    }
    return false;
  }

  public update(
    dt: number,
    playerPos: THREE.Vector3,
    playerAlive: boolean,
    interactPressed: boolean,
    collisionWorld: CollisionWorld,
    companionPos?: THREE.Vector3 | null
  ): void {
    const tuning = NPC_PRESET_TUNING[this.activePreset];
    const dx = playerPos.x - this.position.x;
    const dz = playerPos.z - this.position.z;
    const dy = playerPos.y - this.position.y;
    const dist = Math.hypot(dx, dz);
    this.distanceToPlayer = dist;

    // 1. Unobstructed interaction proximity check
    this.thinkAccumulator += dt;
    if (this.thinkAccumulator >= tuning.hostageThinkIntervalSec) {
      this.thinkAccumulator = 0;

      if (
        playerAlive &&
        this.state !== HostageState.RESCUED &&
        dist <= this.config.interactRangeMeters &&
        Math.abs(dy) < 1.6
      ) {
        this.playerNearby = this.hasClearSightToPlayer(playerPos, collisionWorld);
      } else {
        this.playerNearby = false;
      }
    }

    // 2. Handle E / mobile interact button trigger
    if (
      interactPressed &&
      playerAlive &&
      this.playerNearby &&
      this.state !== HostageState.RESCUED
    ) {
      if (!this.rescued) {
        if (this.rescueUnlocked) {
          this.triggerRescue('manual', true);
        }
      } else if (this.state === HostageState.FOLLOW_PLAYER) {
        this.state = HostageState.STOP;
        this.crumbCount = 0;
      } else {
        this.state = HostageState.FOLLOW_PLAYER;
        this.blockedFollowDuration = 0;
        this.crumbCount = 0;
      }
    }

    if (!playerAlive && this.state === HostageState.FOLLOW_PLAYER) {
      this.state = HostageState.STOP;
      this.crumbCount = 0;
    }

    // 3. State movement & doorway-friendly breadcrumb escort rules
    let actualSpeed = 0;
    let clip = NPCAnimClip.SCARED_IDLE;
    let faceX = playerPos.x;
    let faceZ = playerPos.z;

    if (this.state === HostageState.RESCUED) {
      clip = NPCAnimClip.RESCUE;
    } else if (this.state === HostageState.IDLE) {
      clip = NPCAnimClip.IDLE;
    } else if (this.state === HostageState.SCARED) {
      clip = NPCAnimClip.SCARED_IDLE;
      if (!this.playerNearby && dist > 6) {
        faceX = this.position.x + Math.sin(this.config.spawnYaw);
        faceZ = this.position.z + Math.cos(this.config.spawnYaw);
      }
    } else if (this.state === HostageState.STOP) {
      clip = NPCAnimClip.STOP;
    } else if (this.state === HostageState.FOLLOW_PLAYER) {
      this.recordPlayerBreadcrumb(playerPos);

      const maxCatchupDist =
        this.crumbCount > 1
          ? Math.max(this.config.followMaxDistMeters, 24.0)
          : this.config.followMaxDistMeters;

      if (dist > maxCatchupDist) {
        // Safety pause if player gets too far ahead
        this.state = HostageState.STOP;
        this.crumbCount = 0;
        clip = NPCAnimClip.STOP;
      } else if (dist > this.config.followMinDistMeters) {
        // Pick steering target: direct player when unobstructed at waist+eye height,
        // else newest unobstructed breadcrumb along player's path through doors/corridors.
        let steerX = playerPos.x;
        let steerZ = playerPos.z;
        const directClear = this.hasClearPathToCoords(
          playerPos.x,
          playerPos.y,
          playerPos.z,
          collisionWorld
        );

        if (directClear) {
          // Prune trailing breadcrumbs once direct path to player is clear
          if (this.crumbCount > 1) {
            this.crumbX[0] = playerPos.x;
            this.crumbY[0] = playerPos.y;
            this.crumbZ[0] = playerPos.z;
            this.crumbCount = 1;
          }
        } else if (this.crumbCount > 0) {
          let chosenIdx = -1;
          for (let i = this.crumbCount - 1; i >= 0; i--) {
            if (
              this.hasClearPathToCoords(
                this.crumbX[i],
                this.crumbY[i],
                this.crumbZ[i],
                collisionWorld
              )
            ) {
              chosenIdx = i;
              break;
            }
          }
          if (chosenIdx < 0) {
            chosenIdx = 0;
          }
          steerX = this.crumbX[chosenIdx];
          steerZ = this.crumbZ[chosenIdx];

          // Advance past breadcrumbs once reached
          const toCrumbX = steerX - this.position.x;
          const toCrumbZ = steerZ - this.position.z;
          if (toCrumbX * toCrumbX + toCrumbZ * toCrumbZ < 0.75 * 0.75 && chosenIdx + 1 < this.crumbCount) {
            const drop = chosenIdx + 1;
            const remain = this.crumbCount - drop;
            for (let j = 0; j < remain; j++) {
              this.crumbX[j] = this.crumbX[j + drop];
              this.crumbY[j] = this.crumbY[j + drop];
              this.crumbZ[j] = this.crumbZ[j + drop];
            }
            this.crumbCount = remain;
            steerX = this.crumbX[0];
            steerZ = this.crumbZ[0];
          }
        }

        faceX = steerX;
        faceZ = steerZ;

        const targetSpeed =
          dist > 4.0 ? this.config.followRunSpeed : this.config.walkSpeed;

        const sdx = steerX - this.position.x;
        const sdz = steerZ - this.position.z;
        const sDist = Math.hypot(sdx, sdz);
        let dirX = sdx / Math.max(sDist, 0.001);
        let dirZ = sdz / Math.max(sDist, 0.001);

        if (this.stuckTimer > 0) {
          this.stuckTimer = Math.max(0, this.stuckTimer - dt);
          const rx = -dirZ * this.stuckStrafeDir;
          const rz = dirX * this.stuckStrafeDir;
          dirX = dirX * 0.5 + rx * 0.86;
          dirZ = dirZ * 0.5 + rz * 0.86;
          const nLen = Math.hypot(dirX, dirZ) || 1;
          dirX /= nLen;
          dirZ /= nLen;
        }

        this.prevPos.copy(this.position);
        this.currentSpeed = THREE.MathUtils.damp(this.currentSpeed, targetSpeed, 10, dt);
        this.position.x += dirX * this.currentSpeed * dt;
        this.position.z += dirZ * this.currentSpeed * dt;

        const { groundY } = collisionWorld.resolveCharacter(
          this.position,
          HOSTAGE_RADIUS,
          HOSTAGE_HEIGHT,
          HOSTAGE_STEP_HEIGHT
        );
        this.position.y = groundY;

        const movedDist = Math.hypot(
          this.position.x - this.prevPos.x,
          this.position.z - this.prevPos.z
        );
        const expectedDist = this.currentSpeed * dt;
        actualSpeed = movedDist / Math.max(dt, 0.001);

        if (expectedDist > 0.01 && movedDist < expectedDist * 0.22) {
          this.blockedFollowDuration += dt;
          if (this.stuckTimer <= 0) {
            this.stuckStrafeDir = this.stuckStrafeDir === 1 ? -1 : 1;
            this.stuckTimer = 0.55;
          }
          if (this.blockedFollowDuration > 2.6) {
            this.state = HostageState.STOP;
            this.currentSpeed = 0;
            this.crumbCount = 0;
            actualSpeed = 0;
          }
        } else {
          this.blockedFollowDuration = Math.max(0, this.blockedFollowDuration - dt * 2);
        }

        clip = this.state === HostageState.STOP ? NPCAnimClip.STOP : NPCAnimClip.FOLLOW;
      } else if (dist < 1.1 && dist > 0.08) {
        // Step back smoothly if player walks right up against hostage in a doorway
        const awayX = -dx / dist;
        const awayZ = -dz / dist;
        this.position.x += awayX * 1.35 * dt;
        this.position.z += awayZ * 1.35 * dt;
        const { groundY } = collisionWorld.resolveCharacter(
          this.position,
          HOSTAGE_RADIUS,
          HOSTAGE_HEIGHT,
          HOSTAGE_STEP_HEIGHT
        );
        this.position.y = groundY;
        actualSpeed = 1.2;
        clip = NPCAnimClip.WALK;
      } else {
        this.currentSpeed = THREE.MathUtils.damp(this.currentSpeed, 0, 12, dt);
        clip = NPCAnimClip.IDLE;
      }
    }

    if (actualSpeed <= 0.05) {
      const { groundY } = collisionWorld.resolveCharacter(
        this.position,
        HOSTAGE_RADIUS,
        HOSTAGE_HEIGHT,
        HOSTAGE_STEP_HEIGHT
      );
      this.position.y = groundY;
    }

    // Gentle collision-safe separation between paired friendly soldiers so they don't overlap
    if (companionPos && this.state === HostageState.FOLLOW_PLAYER) {
      const cdx = this.position.x - companionPos.x;
      const cdz = this.position.z - companionPos.z;
      const cDistSq = cdx * cdx + cdz * cdz;
      if (cDistSq < 0.88 * 0.88 && cDistSq > 0.0004) {
        const cDist = Math.sqrt(cDistSq);
        const push = (0.88 - cDist) * Math.min(1, dt * 6);
        this.position.x += (cdx / cDist) * push;
        this.position.z += (cdz / cDist) * push;
        const { groundY } = collisionWorld.resolveCharacter(
          this.position,
          HOSTAGE_RADIUS,
          HOSTAGE_HEIGHT,
          HOSTAGE_STEP_HEIGHT
        );
        this.position.y = groundY;
      }
    }

    const fdx = faceX - this.position.x;
    const fdz = faceZ - this.position.z;
    if (fdx * fdx + fdz * fdz > 0.04) {
      const targetYaw = Math.atan2(fdx, fdz);
      const diff = shortestAngleDiff(this.bodyYaw, targetYaw);
      this.bodyYaw += diff * (1 - Math.exp(-8 * dt));
    }

    this.rig.root.position.copy(this.position);
    this.rig.root.rotation.y = this.bodyYaw;

    if (this.config.role === 'soldier') {
      this.animator.updateFriendlySoldier(
        this.rig,
        clip,
        dt,
        actualSpeed,
        this.activePreset === GraphicsPreset.LOW
      );
    } else {
      this.animator.updateHostage(this.rig, clip, dt, actualSpeed);
    }
  }

  public dispose(scene: THREE.Scene): void {
    this.rescueListeners.clear();
    scene.remove(this.rig.root);
    this.rig.disposeRig?.();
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

  private hasClearSightToPlayer(
    playerPos: THREE.Vector3,
    collisionWorld: CollisionWorld
  ): boolean {
    const ox = this.position.x;
    const oy = this.position.y + 1.42;
    const oz = this.position.z;
    const dx = playerPos.x - ox;
    const dy = playerPos.y + 1.3 - oy;
    const dz = playerPos.z - oz;
    const dist = Math.hypot(dx, dy, dz);
    if (dist < 0.2) return true;

    const blocked = collisionWorld.raycastHit(
      ox,
      oy,
      oz,
      dx / dist,
      dy / dist,
      dz / dist,
      Math.max(0.1, dist - 0.15),
      this.rayHit
    );
    return !blocked;
  }

  /**
   * Checks both eye height (walls) and waist height (tables/barriers) so the
   * hostage navigates around the Briefing Table and doorways instead of walking into them.
   */
  private hasClearPathToCoords(
    tx: number,
    ty: number,
    tz: number,
    collisionWorld: CollisionWorld
  ): boolean {
    const dx = tx - this.position.x;
    const dz = tz - this.position.z;
    const horizDist = Math.hypot(dx, dz);
    if (horizDist < 0.35) return true;

    // Waist-height check catches desks/tables (0.85m) and Jersey barriers (0.88m)
    const wy0 = this.position.y + 0.65;
    const wy1 = ty + 0.65;
    const wdy = wy1 - wy0;
    const wDist = Math.hypot(dx, wdy, dz);
    if (
      collisionWorld.raycastHit(
        this.position.x,
        wy0,
        this.position.z,
        dx / wDist,
        wdy / wDist,
        dz / wDist,
        Math.max(0.15, wDist - 0.25),
        this.rayHit
      )
    ) {
      return false;
    }

    // Chest/eye-height check catches walls and door jambs
    const ey0 = this.position.y + 1.32;
    const ey1 = ty + 1.32;
    const edy = ey1 - ey0;
    const eDist = Math.hypot(dx, edy, dz);
    return !collisionWorld.raycastHit(
      this.position.x,
      ey0,
      this.position.z,
      dx / eDist,
      edy / eDist,
      dz / eDist,
      Math.max(0.15, eDist - 0.25),
      this.rayHit
    );
  }
}
