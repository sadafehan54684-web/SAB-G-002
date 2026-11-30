import * as THREE from 'three';
import { CollisionWorld } from '../player/CollisionWorld';
import { WeaponRaycastHit } from '../weapon/types';
import {
  DetectionResult,
  SoundStimulusResult,
  TargetStealthState,
} from './types';

/**
 * Lightweight, zero-allocation perception sensor evaluating:
 * - Horizontal field-of-view cone & movement/stance-aware visual distance
 * - Strict CollisionWorld raycast occlusion (never sees through solid obstacles)
 * - Sound hearing attenuation (gunfire & footsteps) with wall dampening
 * - Dead-teammate visibility within reasonable range & FOV
 */
export class EnemyDetectionSystem {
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

  public evaluate(
    enemyPos: THREE.Vector3,
    enemyYaw: number,
    targetPos: THREE.Vector3,
    targetChestYOffset: number,
    maxRange: number,
    fovHalfAngleRad: number,
    collisionWorld: CollisionWorld,
    outResult: DetectionResult,
    ignoreFov = false,
    stealthState?: TargetStealthState
  ): DetectionResult {
    outResult.canSeeTarget = false;
    outResult.inFov = false;
    outResult.hasLineOfSight = false;
    outResult.visibilityScore = 0;
    outResult.blockedByObstacle = false;

    // Movement & stance stealth multiplier:
    // crouching slows visual acquisition, sprinting increases silhouette detection range
    let movementFactor = 1.0;
    let peripheralRadius = 3.2;
    if (stealthState) {
      if (stealthState.isSprinting || stealthState.speed >= 5.2) {
        movementFactor = 1.18;
        peripheralRadius = 4.6;
      } else if (stealthState.isCrouching) {
        movementFactor = stealthState.speed < 0.25 ? 0.66 : 0.76;
        peripheralRadius = 1.85;
      } else if (stealthState.speed < 0.25) {
        movementFactor = 0.88;
        peripheralRadius = 2.4;
      } else if (stealthState.speed >= 3.2) {
        movementFactor = 1.06;
      }
    }
    outResult.movementFactor = movementFactor;

    const effectiveMaxRange = maxRange * movementFactor;
    const dx = targetPos.x - enemyPos.x;
    const dz = targetPos.z - enemyPos.z;
    const distSq = dx * dx + dz * dz;
    outResult.distanceSq = distSq;

    if (distSq > effectiveMaxRange * effectiveMaxRange) {
      outResult.distance = Math.sqrt(distSq);
      return outResult;
    }

    const horizDist = Math.sqrt(distSq);
    outResult.distance = horizDist;

    if (horizDist < 0.05) {
      outResult.inFov = true;
      outResult.hasLineOfSight = true;
      outResult.canSeeTarget = true;
      outResult.visibilityScore = 1.0;
      return outResult;
    }

    // Horizontal FOV check against enemy forward (+Z in local rig space -> sin(yaw), cos(yaw))
    let inFov = ignoreFov;
    let fovAlignment = 1.0;
    const fwdX = Math.sin(enemyYaw);
    const fwdZ = Math.cos(enemyYaw);
    const invHoriz = 1 / horizDist;
    const dot = fwdX * (dx * invHoriz) + fwdZ * (dz * invHoriz);

    if (!inFov) {
      inFov = dot >= Math.cos(fovHalfAngleRad) || horizDist < peripheralRadius;
    }
    fovAlignment = Math.max(0, (dot + 1) * 0.5);
    outResult.inFov = inFov;
    if (!inFov) {
      return outResult;
    }

    // Eye-to-chest 3D LOS raycast through CollisionWorld (walls, doors, crates block sight)
    const eyeX = enemyPos.x;
    const eyeY = enemyPos.y + 1.56;
    const eyeZ = enemyPos.z;
    const tgtY = targetPos.y + targetChestYOffset;
    const dy = tgtY - eyeY;
    const totalDist = Math.sqrt(distSq + dy * dy);
    if (totalDist < 0.15) {
      outResult.hasLineOfSight = true;
      outResult.canSeeTarget = true;
      outResult.visibilityScore = 1.0;
      return outResult;
    }

    const invTotal = 1 / totalDist;
    const blocked = collisionWorld.raycastHit(
      eyeX,
      eyeY,
      eyeZ,
      dx * invTotal,
      dy * invTotal,
      dz * invTotal,
      Math.max(0.1, totalDist - 0.2),
      this.rayHit
    );

    outResult.blockedByObstacle = blocked;
    outResult.hasLineOfSight = !blocked;
    outResult.canSeeTarget = !blocked;
    if (!blocked) {
      const distRatio = 1 - Math.min(1, horizDist / Math.max(1, effectiveMaxRange));
      outResult.visibilityScore = Math.min(
        1,
        Math.max(0.15, distRatio * 0.7 + fovAlignment * 0.3)
      );
    }
    return outResult;
  }

  /**
   * Checks whether an enemy can visually spot a world point (e.g., fallen teammate)
   * using distance, widened observation FOV, and strict CollisionWorld occlusion.
   */
  public canObservePosition(
    enemyPos: THREE.Vector3,
    enemyYaw: number,
    targetX: number,
    targetY: number,
    targetZ: number,
    maxRange: number,
    fovHalfAngleRad: number,
    collisionWorld: CollisionWorld,
    closePeripheralRadius = 4.2
  ): boolean {
    const dx = targetX - enemyPos.x;
    const dz = targetZ - enemyPos.z;
    const distSq = dx * dx + dz * dz;
    if (distSq > maxRange * maxRange) return false;

    const horizDist = Math.sqrt(distSq);
    if (horizDist < 0.25) return true;

    const fwdX = Math.sin(enemyYaw);
    const fwdZ = Math.cos(enemyYaw);
    const dot = fwdX * (dx / horizDist) + fwdZ * (dz / horizDist);
    const inFov =
      dot >= Math.cos(Math.min(Math.PI * 0.85, fovHalfAngleRad * 1.15)) ||
      horizDist < closePeripheralRadius;
    if (!inFov) return false;

    const eyeY = enemyPos.y + 1.56;
    const tgtY = targetY + 0.45;
    const dy = tgtY - eyeY;
    const totalDist = Math.sqrt(distSq + dy * dy);
    if (totalDist < 0.2) return true;

    const inv = 1 / totalDist;
    const blocked = collisionWorld.raycastHit(
      enemyPos.x,
      eyeY,
      enemyPos.z,
      dx * inv,
      dy * inv,
      dz * inv,
      Math.max(0.1, totalDist - 0.25),
      this.rayHit
    );
    return !blocked;
  }

  /**
   * Evaluates whether a sound stimulus (gunfire, sprint footsteps, etc.) is audible
   * to the enemy, applying realistic wall dampening when blocked by solid geometry.
   */
  public evaluateSoundStimulus(
    enemyPos: THREE.Vector3,
    soundX: number,
    soundY: number,
    soundZ: number,
    baseHearingRadius: number,
    collisionWorld: CollisionWorld,
    outResult: SoundStimulusResult
  ): SoundStimulusResult {
    outResult.heard = false;
    outResult.occludedByWall = false;
    outResult.attenuation = 0;

    const dx = soundX - enemyPos.x;
    const dy = soundY - enemyPos.y;
    const dz = soundZ - enemyPos.z;
    const distSq = dx * dx + dy * dy + dz * dz;

    if (distSq > baseHearingRadius * baseHearingRadius) {
      outResult.distance = Math.sqrt(distSq);
      return outResult;
    }

    const dist = Math.sqrt(distSq);
    outResult.distance = dist;
    if (dist < 0.35) {
      outResult.heard = true;
      outResult.attenuation = 1.0;
      return outResult;
    }

    const earY = enemyPos.y + 1.54;
    const srcY = soundY + 1.1;
    const sdy = srcY - earY;
    const rayLen = Math.hypot(dx, sdy, dz);
    let occluded = false;
    if (rayLen > 0.3) {
      const inv = 1 / rayLen;
      occluded = collisionWorld.raycastHit(
        enemyPos.x,
        earY,
        enemyPos.z,
        dx * inv,
        sdy * inv,
        dz * inv,
        Math.max(0.1, rayLen - 0.25),
        this.rayHit
      );
    }

    outResult.occludedByWall = occluded;
    const effectiveRadius = occluded
      ? baseHearingRadius * 0.68
      : baseHearingRadius;

    if (dist <= effectiveRadius) {
      outResult.heard = true;
      outResult.attenuation = Math.max(0.05, 1 - dist / effectiveRadius);
    }
    return outResult;
  }
}
