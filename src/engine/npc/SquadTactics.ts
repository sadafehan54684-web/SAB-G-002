import * as THREE from 'three';
import { CollisionWorld } from '../player/CollisionWorld';
import { WeaponRaycastHit } from '../weapon/types';
import type { EnemyAIController } from './EnemyAIController';
import {
  CoverPoint,
  EnemyAIPhaseHooks,
  EnemyAIState,
  EnemyDifficultyProfile,
} from './types';

export type DifficultyLevel = 'recruit' | 'regular' | 'veteran';

/** 'regular' is neutral (all 1.0) so default game balance is unchanged. */
const DIFFICULTY_PRESETS: Record<DifficultyLevel, EnemyDifficultyProfile> = {
  recruit: {
    reactionDelayScale: 1.35,
    accuracySpreadScale: 1.3,
    visionRangeScale: 0.85,
    hearingRangeScale: 0.85,
  },
  regular: {
    reactionDelayScale: 1.0,
    accuracySpreadScale: 1.0,
    visionRangeScale: 1.0,
    hearingRangeScale: 1.0,
  },
  veteran: {
    reactionDelayScale: 0.8,
    accuracySpreadScale: 0.82,
    visionRangeScale: 1.1,
    hearingRangeScale: 1.15,
  },
};

const UPDATE_INTERVAL_SEC = 0.3;
const DIRECTIVE_TTL_SEC = 0.9;
const PATH_HEIGHT = 1.15;
const FLANK_ANGLES_RAD = [1.25, 0.95];
const SEARCH_SPLIT_OFFSET_M = 6.0;

/**
 * Squad-level tactical brain shared by all enemies.
 *
 * Every ~0.3s it looks at what the squad collectively knows and hands out roles:
 *  - SUPPRESS: the soldier with the best view pins the player down.
 *  - FLANK:    a healthy teammate circles to the player's side (only through
 *              open ground, validated with CollisionWorld raycasts).
 *  - SEARCH_SPLIT: when nobody sees the player, searchers spread out instead of clumping.
 *
 * It also supplies smart cover scoring and an optional difficulty profile.
 * Uses only information a soldier could have: live player position is used only
 * while some squad member currently sees the player; otherwise last known positions.
 */
export class SquadTactics {
  public readonly hooks: EnemyAIPhaseHooks;

  private readonly enemies: readonly EnemyAIController[];
  private readonly difficulty: EnemyDifficultyProfile = {
    ...DIFFICULTY_PRESETS.regular,
  };
  private updateTimer = 0;

  private flankerId: string | null = null;
  private flankSide: 1 | -1 = 1;
  private flankX = 0;
  private flankZ = 0;
  private flankPlayerX = 0;
  private flankPlayerZ = 0;
  private hasFlankPoint = false;

  private readonly aware: EnemyAIController[] = [];
  private readonly hit: WeaponRaycastHit = {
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
  private world: CollisionWorld | null = null;

  constructor(enemies: readonly EnemyAIController[]) {
    this.enemies = enemies;
    this.hooks = {
      smartCover: {
        scoreCoverCandidate: (cover, enemyPos, threatPos, baseScore) =>
          this.scoreCover(cover, enemyPos, threatPos, baseScore),
      },
      difficulty: this.difficulty,
    };
  }

  public setDifficulty(level: DifficultyLevel): void {
    Object.assign(this.difficulty, DIFFICULTY_PRESETS[level]);
  }

  public reset(): void {
    this.flankerId = null;
    this.hasFlankPoint = false;
    this.updateTimer = 0;
    for (let i = 0; i < this.enemies.length; i++) {
      this.enemies[i].clearSquadDirective();
    }
  }

  /**
   * Smarter cover choice (lower score = better). Builds on the base score
   * (distance + shielding) by also:
   *  - not sprinting TOWARD the player to reach cover,
   *  - preferring cover at a sensible fighting range,
   *  - not stacking several soldiers behind the same barrier.
   */
  private scoreCover(
    cover: CoverPoint,
    enemyPos: THREE.Vector3,
    threatPos: THREE.Vector3,
    baseScore: number
  ): number {
    let score = baseScore;
    const coverThreat = Math.hypot(threatPos.x - cover.x, threatPos.z - cover.z);
    const enemyThreat = Math.hypot(
      threatPos.x - enemyPos.x,
      threatPos.z - enemyPos.z
    );

    const closing = enemyThreat - coverThreat;
    if (closing > 2.0) score += closing * closing * 1.5;

    if (coverThreat < 7.0) score += (7.0 - coverThreat) * 4.0;
    else if (coverThreat > 12.0 && coverThreat < 24.0) score -= 5.0;
    else if (coverThreat > 32.0) score += (coverThreat - 32.0) * 1.5;

    for (let i = 0; i < this.enemies.length; i++) {
      const ally = this.enemies[i];
      if (ally.isDead()) continue;
      const p = ally.getPosition();
      if (p === enemyPos) continue;
      const d = Math.hypot(p.x - cover.x, p.z - cover.z);
      if (d < 3.5) score += (3.5 - d) * 5.0;
    }
    return score;
  }

  /** True when a flat ray from A to B (at chest height) is not blocked by geometry. */
  private pathClear(
    ax: number,
    ay: number,
    az: number,
    bx: number,
    bz: number
  ): boolean {
    const world = this.world;
    if (!world) return false;
    const dx = bx - ax;
    const dz = bz - az;
    const d = Math.hypot(dx, dz);
    if (d < 0.5) return true;
    return !world.raycastHit(
      ax,
      ay + PATH_HEIGHT,
      az,
      dx / d,
      0,
      dz / d,
      d - 0.3,
      this.hit
    );
  }

  private clearAll(): void {
    for (let i = 0; i < this.enemies.length; i++) {
      this.enemies[i].clearSquadDirective();
    }
    this.flankerId = null;
    this.hasFlankPoint = false;
  }

  public update(
    dt: number,
    playerPos: THREE.Vector3,
    playerAlive: boolean,
    collisionWorld: CollisionWorld
  ): void {
    this.updateTimer -= dt;
    if (this.updateTimer > 0) return;
    this.updateTimer = UPDATE_INTERVAL_SEC;
    this.world = collisionWorld;

    if (!playerAlive) {
      this.clearAll();
      return;
    }

    // 1. Who is actively engaged / hunting?
    const aware = this.aware;
    aware.length = 0;
    for (let i = 0; i < this.enemies.length; i++) {
      const e = this.enemies[i];
      if (e.isDead()) continue;
      const st = e.getState();
      if (
        st === EnemyAIState.ATTACK ||
        st === EnemyAIState.TAKE_COVER ||
        st === EnemyAIState.CHASE ||
        st === EnemyAIState.INVESTIGATE
      ) {
        aware.push(e);
      } else {
        e.clearSquadDirective();
      }
    }

    if (aware.length < 2) {
      for (let i = 0; i < aware.length; i++) aware[i].clearSquadDirective();
      this.flankerId = null;
      this.hasFlankPoint = false;
      return;
    }

    // 2. Anchor = closest soldier with a clear view of the player.
    let anchor: EnemyAIController | null = null;
    let anchorDist = Number.POSITIVE_INFINITY;
    for (let i = 0; i < aware.length; i++) {
      const e = aware[i];
      if (!e.canSeePlayer()) continue;
      const d = e.getDistanceToPlayerCached();
      if (d < anchorDist) {
        anchorDist = d;
        anchor = e;
      }
    }

    if (anchor) {
      this.assignWithAnchor(anchor, playerPos);
    } else {
      this.flankerId = null;
      this.hasFlankPoint = false;
      this.assignSearchSplit();
    }
  }

  private assignWithAnchor(
    anchor: EnemyAIController,
    playerPos: THREE.Vector3
  ): void {
    const aware = this.aware;
    const anchorState = anchor.getState();
    if (
      anchorState === EnemyAIState.ATTACK ||
      anchorState === EnemyAIState.TAKE_COVER
    ) {
      anchor.setSquadDirective('SUPPRESS', false, 0, 0, DIRECTIVE_TTL_SEC);
    } else {
      anchor.clearSquadDirective();
    }

    // Keep the current flanker while still valid (prevents role ping-pong)
    let flanker: EnemyAIController | null = null;
    if (this.flankerId) {
      for (let i = 0; i < aware.length; i++) {
        if (aware[i].config.id === this.flankerId && this.isFlankEligible(aware[i], anchor)) {
          flanker = aware[i];
          break;
        }
      }
    }
    if (!flanker) {
      this.flankerId = null;
      this.hasFlankPoint = false;
      let bestHp = 0;
      for (let i = 0; i < aware.length; i++) {
        const e = aware[i];
        if (!this.isFlankEligible(e, anchor)) continue;
        const hp = e.getHealth() / Math.max(1, e.getMaxHealth());
        if (hp > bestHp) {
          bestHp = hp;
          flanker = e;
        }
      }
    }

    // Everyone who is neither anchor nor flanker fights normally
    for (let i = 0; i < aware.length; i++) {
      if (aware[i] !== anchor && aware[i] !== flanker) {
        aware[i].clearSquadDirective();
      }
    }
    if (!flanker) return;

    const fp = flanker.getPosition();
    const ap = anchor.getPosition();

    // Re-use the previous flank point if still valid and the player has barely moved
    if (this.hasFlankPoint && this.flankerId === flanker.config.id) {
      const moved = Math.hypot(
        playerPos.x - this.flankPlayerX,
        playerPos.z - this.flankPlayerZ
      );
      if (
        moved < 4.0 &&
        this.pathClear(fp.x, fp.y, fp.z, this.flankX, this.flankZ)
      ) {
        flanker.setSquadDirective('FLANK', true, this.flankX, this.flankZ, DIRECTIVE_TTL_SEC);
        return;
      }
    }

    // Compute a fresh flank point: swing around the player away from the anchor's line of fire
    let dirX = ap.x - playerPos.x;
    let dirZ = ap.z - playerPos.z;
    const baseDist = Math.hypot(dirX, dirZ);
    if (baseDist < 3.0) {
      flanker.clearSquadDirective();
      this.flankerId = null;
      this.hasFlankPoint = false;
      return;
    }
    dirX /= baseDist;
    dirZ /= baseDist;
    const radius = Math.min(16.0, Math.max(8.0, baseDist * 0.85));

    let found = false;
    for (let s = 0; s < 2 && !found; s++) {
      const side = (s === 0 ? this.flankSide : -this.flankSide) as 1 | -1;
      for (let a = 0; a < FLANK_ANGLES_RAD.length && !found; a++) {
        const ang = FLANK_ANGLES_RAD[a] * side;
        const cs = Math.cos(ang);
        const sn = Math.sin(ang);
        const rx = dirX * cs - dirZ * sn;
        const rz = dirX * sn + dirZ * cs;
        const cx = playerPos.x + rx * radius;
        const cz = playerPos.z + rz * radius;
        if (Math.hypot(cx - fp.x, cz - fp.z) > 38.0) continue;
        if (!this.pathClear(fp.x, fp.y, fp.z, cx, cz)) continue; // reachable
        if (!this.pathClear(cx, fp.y, cz, playerPos.x, playerPos.z)) continue; // has a shot
        this.flankX = cx;
        this.flankZ = cz;
        this.flankSide = side;
        found = true;
      }
    }

    if (!found) {
      flanker.clearSquadDirective();
      this.flankerId = null;
      this.hasFlankPoint = false;
      return;
    }

    this.flankerId = flanker.config.id;
    this.hasFlankPoint = true;
    this.flankPlayerX = playerPos.x;
    this.flankPlayerZ = playerPos.z;
    flanker.setSquadDirective('FLANK', true, this.flankX, this.flankZ, DIRECTIVE_TTL_SEC);
  }

  private isFlankEligible(e: EnemyAIController, anchor: EnemyAIController): boolean {
    if (e === anchor || e.isHealingActive()) return false;
    const st = e.getState();
    if (
      st !== EnemyAIState.ATTACK &&
      st !== EnemyAIState.CHASE &&
      st !== EnemyAIState.INVESTIGATE
    ) {
      return false;
    }
    return e.getHealth() / Math.max(1, e.getMaxHealth()) > 0.5;
  }

  /**
   * Nobody sees the player: the first searcher checks the last known position,
   * the others sweep a different spot to the side so the squad covers more ground.
   */
  private assignSearchSplit(): void {
    const aware = this.aware;
    let k = 0;
    for (let i = 0; i < aware.length; i++) {
      const e = aware[i];
      const bb = e.getBlackboard();
      if (
        e.getState() !== EnemyAIState.INVESTIGATE ||
        !bb.hasLastKnown ||
        e.isSearchingSpot()
      ) {
        e.clearSquadDirective();
        continue;
      }
      if (k === 0) {
        e.clearSquadDirective(); // head straight to last known position
        k++;
        continue;
      }
      const p = e.getPosition();
      let vx = bb.lastKnownX - p.x;
      let vz = bb.lastKnownZ - p.z;
      const len = Math.hypot(vx, vz);
      if (len < 4.0) {
        e.clearSquadDirective();
        k++;
        continue;
      }
      vx /= len;
      vz /= len;
      const side = k % 2 === 1 ? 1 : -1;
      const tx = bb.lastKnownX + -vz * SEARCH_SPLIT_OFFSET_M * side;
      const tz = bb.lastKnownZ + vx * SEARCH_SPLIT_OFFSET_M * side;
      if (this.pathClear(p.x, p.y, p.z, tx, tz)) {
        e.setSquadDirective('SEARCH_SPLIT', true, tx, tz, DIRECTIVE_TTL_SEC);
      } else {
        e.clearSquadDirective();
      }
      k++;
    }
  }
}
