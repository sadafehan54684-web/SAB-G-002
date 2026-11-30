import { DamageableTarget, DamageHitContext, WeaponRaycastHit } from './types';

/**
 * Modular hit-damage registry prepared for future Phase 6+ enemy/hostage/prop
 * integration without coupling weapon raycasting to scene entity classes.
 */
export class DamageSystem {
  private readonly targets = new Map<string, DamageableTarget>();

  public registerTarget(target: DamageableTarget): void {
    this.targets.set(target.id, target);
  }

  public unregisterTarget(id: string): void {
    this.targets.delete(id);
  }

  public clear(): void {
    this.targets.clear();
  }

  /**
   * Tests a ray against registered dynamic damageable targets and populates
   * outHit if a target is closer than maxDist.
   */
  public raycastTargets(
    ox: number,
    oy: number,
    oz: number,
    dx: number,
    dy: number,
    dz: number,
    maxDist: number,
    outHit: WeaponRaycastHit
  ): DamageableTarget | null {
    if (this.targets.size === 0) return null;

    const invDx = Math.abs(dx) > 1e-6 ? 1 / dx : 1e8;
    const invDy = Math.abs(dy) > 1e-6 ? 1 / dy : 1e8;
    const invDz = Math.abs(dz) > 1e-6 ? 1 / dz : 1e8;

    let closestTarget: DamageableTarget | null = null;
    let closestT = maxDist;
    let bestNx = 0;
    let bestNy = 1;
    let bestNz = 0;

    this.targets.forEach((target) => {
      if (!target.isActive()) return;

      const tx1 = (target.minX - ox) * invDx;
      const tx2 = (target.maxX - ox) * invDx;
      const txmin = Math.min(tx1, tx2);
      const txmax = Math.max(tx1, tx2);

      const ty1 = (target.minY - oy) * invDy;
      const ty2 = (target.maxY - oy) * invDy;
      const tymin = Math.min(ty1, ty2);
      const tymax = Math.max(ty1, ty2);

      const tz1 = (target.minZ - oz) * invDz;
      const tz2 = (target.maxZ - oz) * invDz;
      const tzmin = Math.min(tz1, tz2);
      const tzmax = Math.max(tz1, tz2);

      const tmin = Math.max(txmin, tymin, tzmin);
      const tmax = Math.min(txmax, tymax, tzmax);

      if (tmax >= Math.max(0.05, tmin) && tmin > 0 && tmin < closestT) {
        closestT = tmin;
        closestTarget = target;
        if (tmin === txmin) {
          bestNx = dx > 0 ? -1 : 1;
          bestNy = 0;
          bestNz = 0;
        } else if (tmin === tymin) {
          bestNx = 0;
          bestNy = dy > 0 ? -1 : 1;
          bestNz = 0;
        } else {
          bestNx = 0;
          bestNy = 0;
          bestNz = dz > 0 ? -1 : 1;
        }
      }
    });

    if (closestTarget) {
      outHit.hit = true;
      outHit.distance = closestT;
      outHit.x = ox + dx * closestT;
      outHit.y = oy + dy * closestT;
      outHit.z = oz + dz * closestT;
      outHit.nx = bestNx;
      outHit.ny = bestNy;
      outHit.nz = bestNz;
      outHit.surface = 'target';
      outHit.targetId = (closestTarget as DamageableTarget).id;
    }

    return closestTarget;
  }

  public dispatchHit(target: DamageableTarget, context: DamageHitContext): void {
    target.applyDamage(context);
  }
}
