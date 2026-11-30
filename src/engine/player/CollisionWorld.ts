import * as THREE from 'three';
import { MissionEnvironmentId } from '../mission/types';
import { GraphicsPreset } from '../types';
import { HitSurfaceType, WeaponRaycastHit } from '../weapon/types';

export interface SolidBoxCollider {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
  blocksCamera: boolean;
  /** Minimum preset tier at which this collider is active (for preset-scaled props) */
  minPresetLevel: 0 | 1 | 2;
  surface?: HitSurfaceType;
}

export interface FloorSlab {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  topY: number;
}

function presetToLevel(preset: GraphicsPreset): 0 | 1 | 2 {
  if (preset === GraphicsPreset.HIGH) return 2;
  if (preset === GraphicsPreset.MEDIUM) return 1;
  return 0;
}

/**
 * Lightweight 2.5D AABB & floor-slab collision solver aligned to the active
 * mission environment (Compound or Abandoned Factory). Zero physics-engine overhead.
 */
export class CollisionWorld {
  private readonly colliders: SolidBoxCollider[] = [];
  private readonly floorSlabs: FloorSlab[] = [];
  private activeLevel: 0 | 1 | 2 = 0;
  private environmentId: MissionEnvironmentId = 'compound';

  constructor(
    initialPreset: GraphicsPreset,
    initialEnvironment: MissionEnvironmentId = 'compound'
  ) {
    this.activeLevel = presetToLevel(initialPreset);
    this.setEnvironment(initialEnvironment);
  }

  public setPreset(preset: GraphicsPreset): void {
    this.activeLevel = presetToLevel(preset);
  }

  public setEnvironment(environmentId: MissionEnvironmentId): void {
    this.environmentId = environmentId;
    this.colliders.length = 0;
    this.floorSlabs.length = 0;
    if (environmentId === 'abandoned_factory') {
      this.populateAbandonedFactoryColliders();
    } else if (environmentId === 'mountain_base') {
      this.populateMountainBaseColliders();
    } else if (environmentId === 'last_hope_city') {
      this.populateLastHopeCityColliders();
    } else {
      this.populateCompoundColliders();
    }
  }

  private addBox(
    minX: number,
    maxX: number,
    minY: number,
    maxY: number,
    minZ: number,
    maxZ: number,
    blocksCamera = true,
    minPresetLevel: 0 | 1 | 2 = 0,
    surface: HitSurfaceType = 'concrete'
  ): void {
    this.colliders.push({
      minX,
      maxX,
      minY,
      maxY,
      minZ,
      maxZ,
      blocksCamera,
      minPresetLevel,
      surface,
    });
  }

  private addCenteredBox(
    cx: number,
    cz: number,
    sx: number,
    sy: number,
    sz: number,
    baseY = 0,
    rotY = 0,
    blocksCamera = true,
    minPresetLevel: 0 | 1 | 2 = 0,
    surface: HitSurfaceType = 'concrete'
  ): void {
    // Compute conservative axis-aligned bounding box for rotated static props
    const absCos = Math.abs(Math.cos(rotY));
    const absSin = Math.abs(Math.sin(rotY));
    const halfX = (sx * absCos + sz * absSin) * 0.5;
    const halfZ = (sx * absSin + sz * absCos) * 0.5;
    this.addBox(
      cx - halfX,
      cx + halfX,
      baseY,
      baseY + sy,
      cz - halfZ,
      cz + halfZ,
      blocksCamera,
      minPresetLevel,
      surface
    );
  }

  private addFloor(
    minX: number,
    maxX: number,
    minZ: number,
    maxZ: number,
    topY: number
  ): void {
    this.floorSlabs.push({ minX, maxX, minZ, maxZ, topY });
  }

  private populateCompoundColliders(): void {
    const floorY = 0.16;
    const wallTop = 3.61;

    // 1. Floor Slabs & Entrance Steps
    this.addFloor(-10.0, 10.0, 1.2, 3.0, 0.06); // Front sidewalk apron
    this.addFloor(-2.4, 2.4, 2.2, 4.6, 0.06); // Front concrete walkway
    this.addFloor(-9.25, 9.25, -11.25, 1.25, floorY); // Building plinth
    this.addFloor(-8.85, 8.85, -10.85, 0.85, 0.19); // Interior screed floor slab
    this.addFloor(-2.1, 2.1, 1.25, 2.5, 0.12); // Front step 1
    this.addFloor(-1.7, 1.7, 1.12, 1.78, 0.16); // Front step 2
    this.addFloor(-1.5, 1.5, -12.2, -11.0, 0.10); // Rear step

    // 2. Building Exterior Walls & Door Headers
    // South Facade (entrance opening x: -1.10 to +1.10)
    this.addBox(-9.16, -1.10, floorY, wallTop, 0.84, 1.16);
    this.addBox(1.10, 9.16, floorY, wallTop, 0.84, 1.16);
    this.addBox(-1.10, 1.10, 2.76, wallTop, 0.84, 1.16); // Main entrance header

    // North Facade (rear exit opening x: -0.90 to +0.90)
    this.addBox(-9.16, -0.90, floorY, wallTop, -11.16, -10.84);
    this.addBox(0.90, 9.16, floorY, wallTop, -11.16, -10.84);
    this.addBox(-0.90, 0.90, 2.66, wallTop, -11.16, -10.84); // Rear door header

    // West & East Facades
    this.addBox(-9.16, -8.84, floorY, wallTop, -11.16, 1.16);
    this.addBox(8.84, 9.16, floorY, wallTop, -11.16, 1.16);

    // 3. Interior Corridor & Room Partitions (doorways 1.5m-1.6m wide)
    // West Corridor Wall (x = -1.80, openings at z [-8.74..-7.14] & [-2.94..-1.34])
    this.addBox(-1.91, -1.69, floorY, wallTop, -10.84, -8.74);
    this.addBox(-1.91, -1.69, floorY, wallTop, -7.14, -2.94);
    this.addBox(-1.91, -1.69, floorY, wallTop, -1.34, 0.84);
    this.addBox(-1.91, -1.69, 2.61, wallTop, -8.74, -7.14);
    this.addBox(-1.91, -1.69, 2.61, wallTop, -2.94, -1.34);

    // East Corridor Wall (x = +1.80, openings at z [-8.74..-7.14] & [-2.94..-1.34])
    this.addBox(1.69, 1.91, floorY, wallTop, -10.84, -8.74);
    this.addBox(1.69, 1.91, floorY, wallTop, -7.14, -2.94);
    this.addBox(1.69, 1.91, floorY, wallTop, -1.34, 0.84);
    this.addBox(1.69, 1.91, 2.61, wallTop, -8.74, -7.14);
    this.addBox(1.69, 1.91, 2.61, wallTop, -2.94, -1.34);

    // West Wing Divider (z = -4.80, doorway x [-6.09..-4.59])
    this.addBox(-8.84, -6.09, floorY, wallTop, -4.91, -4.69);
    this.addBox(-4.59, -1.90, floorY, wallTop, -4.91, -4.69);
    this.addBox(-6.09, -4.59, 2.61, wallTop, -4.91, -4.69);

    // East Wing Divider (z = -4.80, doorway x [+4.65..+6.15])
    this.addBox(1.90, 4.65, floorY, wallTop, -4.91, -4.69);
    this.addBox(6.15, 8.84, floorY, wallTop, -4.91, -4.69);
    this.addBox(4.65, 6.15, 2.61, wallTop, -4.91, -4.69);

    // Building Roof Slab (blocks camera and caps indoor jumps)
    this.addBox(-9.25, 9.25, wallTop, 4.25, -11.25, 1.25, true, 0);

    // Interior Detail Desks (active on MEDIUM/HIGH)
    this.addCenteredBox(6.8, -1.8, 2.2, 0.85, 0.65, floorY, 0, false, 1);
    this.addCenteredBox(-5.5, -7.9, 2.4, 0.85, 0.75, floorY, 0, false, 1);

    // 4. Compound Perimeter Walls & Main Gatehouse
    this.addBox(-24.2, 24.2, 0, 3.05, -20.22, -19.78); // North
    this.addBox(-24.22, -23.78, 0, 3.05, -20.2, 24.2); // West
    this.addBox(23.78, 24.22, 0, 3.05, -20.2, 24.2); // East
    this.addBox(-24.2, -3.55, 0, 3.05, 23.78, 24.22); // South-West
    this.addBox(3.55, 24.2, 0, 3.05, 23.78, 24.22); // South-East

    // Gatehouse booth (x: -7.6..-4.8, z: 20.5..23.1)
    this.addBox(-7.65, -4.8, 0, 2.85, 20.45, 23.15);

    // Outer approach road boundary (prevents walking off terrain edge)
    this.addBox(-42, 42, 0, 4, -36, -34, false, 0);
    this.addBox(-42, -39, 0, 4, -36, 40, false, 0);
    this.addBox(39, 42, 0, 4, -36, 40, false, 0);
    this.addBox(-42, 42, 0, 4, 37, 40, false, 0);

    // 5. Jersey Barriers (matching CompoundLayoutBuilder placements & preset counts)
    const barrierPlacements: [number, number, number, 0 | 1 | 2][] = [
      [-2.4, 19.2, 0.25, 0],
      [2.6, 17.5, -0.2, 0],
      [-6.5, 11.2, 0, 0],
      [6.5, 11.2, 0, 0],
      [-9.5, 6.0, 0.4, 0],
      [9.5, 6.0, -0.4, 0],
      [-14.5, 14.0, Math.PI / 2, 1],
      [14.5, 14.0, Math.PI / 2, 1],
      [-14.5, 3.0, Math.PI / 2, 1],
      [14.5, 3.0, Math.PI / 2, 1],
      [-11.8, -14.5, 0, 2],
      [11.8, -14.5, 0, 2],
    ];
    for (let i = 0; i < barrierPlacements.length; i++) {
      const [bx, bz, rot, minLvl] = barrierPlacements[i];
      this.addCenteredBox(bx, bz, 2.3, 0.9, 0.64, 0.05, rot, false, minLvl);
    }

    // 6. Supply Crates (matching CompoundLayoutBuilder placements & preset counts)
    const cratePlacements: [number, number, number, 0 | 1 | 2][] = [
      [-10.8, 12.2, 0.15, 0],
      [-10.6, 13.3, -0.05, 0],
      [10.8, 12.0, -0.18, 0],
      [10.5, 13.1, 0.1, 0],
      [-15.2, -2.5, 0.05, 1],
      [-15.0, -3.6, 0.25, 1],
      [-16.4, -2.9, 1.5, 1],
      [13.5, 3.2, -0.2, 1],
      [6.4, -9.2, 0.12, 2],
      [-7.4, 0.2, 0.0, 2],
      [14.2, -12.5, 0.35, 2],
      [-14.2, -13.0, -0.2, 2],
    ];
    for (let i = 0; i < cratePlacements.length; i++) {
      const [cx, cz, rot, minLvl] = cratePlacements[i];
      const isInterior = Math.abs(cx) < 8.5 && cz > -10.5 && cz < 0.8;
      this.addCenteredBox(
        cx,
        cz,
        1.3,
        0.82,
        0.9,
        isInterior ? floorY : 0.04,
        rot,
        false,
        minLvl
      );
    }
  }

  private populateAbandonedFactoryColliders(): void {
    const floorY = 0.16;
    const wallTop = 5.56;

    // 1. Factory Floor Slabs & Loading Aprons
    this.addFloor(-12.25, 12.25, -15.25, 3.25, floorY);
    this.addFloor(-3.0, 3.0, 2.9, 4.8, 0.12);
    this.addFloor(-2.2, 2.2, -16.25, -14.95, 0.10);

    // 2. Main Factory Exterior Walls & Openings (South cargo door, North rear door, West wall breach)
    // South Facade (z = +3.0, doorway x: -2.2..+2.2)
    this.addBox(-12.17, -2.2, floorY, wallTop, 2.83, 3.17);
    this.addBox(2.2, 12.17, floorY, wallTop, 2.83, 3.17);
    this.addBox(-2.2, 2.2, 3.76, wallTop, 2.83, 3.17);

    // North Facade (z = -15.0, rear doorway x: -1.8..+1.8)
    this.addBox(-12.17, -1.8, floorY, wallTop, -15.17, -14.83);
    this.addBox(1.8, 12.17, floorY, wallTop, -15.17, -14.83);
    this.addBox(-1.8, 1.8, 3.56, wallTop, -15.17, -14.83);

    // West Facade (x = -12.0, breached walkthrough gap z: -4.5..-2.1)
    this.addBox(-12.17, -11.83, floorY, wallTop, -15.17, -4.5);
    this.addBox(-12.17, -11.83, floorY, wallTop, -2.1, 3.17);
    this.addBox(-12.17, -11.83, 2.96, wallTop, -4.5, -2.1);

    // East Facade (x = +12.0)
    this.addBox(11.83, 12.17, floorY, wallTop, -15.17, 3.17);

    // Factory Roof Slab (caps indoor camera & jumps)
    this.addBox(-12.3, 12.3, wallTop, 6.2, -15.3, 3.3, true, 0);

    // 3. Factory Interior Steel Columns, Partition, Assembly Press & Boiler Tanks
    const cols: [number, number][] = [
      [-3.2, -1.5],
      [3.2, -1.5],
      [-3.2, -7.5],
      [3.2, -7.5],
      [-3.2, -13.0],
      [3.2, -13.0],
    ];
    for (let i = 0; i < cols.length; i++) {
      this.addCenteredBox(cols[i][0], cols[i][1], 0.56, wallTop, 0.56, floorY, 0, false, 0, 'metal');
    }

    // East Wing Rusted Metal Partition (z = -5.5, x: 3.6..8.4)
    this.addBox(3.55, 8.45, floorY, floorY + 3.15, -5.66, -5.34, true, 0, 'metal');

    // West Wing Assembly Conveyor & Hydraulic Press (x: -8.8..-6.4, z: -8.6..-3.4)
    this.addBox(-8.8, -6.4, floorY, floorY + 2.95, -8.6, -3.4, false, 0, 'metal');

    // East Wing Industrial Boiler Tanks (x = 9.8, z = -11.5 & -8.8)
    this.addBox(8.85, 10.75, floorY, floorY + 3.25, -12.4, -7.9, false, 0, 'metal');

    // 4. Factory Yard Perimeter Wall (z = 26, x = +-26, z = -22; gate x: -4.2..+4.2)
    this.addBox(-26.2, 26.2, 0, 2.95, -22.22, -21.78);
    this.addBox(-26.22, -25.78, 0, 2.95, -22.2, 26.2);
    this.addBox(25.78, 26.22, 0, 2.95, -22.2, 26.2);
    this.addBox(-26.2, -4.2, 0, 2.95, 25.78, 26.22);
    this.addBox(4.2, 26.2, 0, 2.95, 25.78, 26.22);

    // West Yard Shed/Silo Structure (x: -21.9..-17.1, z: 0.3..7.7)
    this.addBox(-20.8, -18.2, 0, 3.4, 2.7, 5.3, false, 0, 'metal');
    this.addCenteredBox(-21.8, 0.4, 0.3, 3.8, 0.3, 0, 0, false, 0, 'metal');
    this.addCenteredBox(-17.2, 0.4, 0.3, 3.8, 0.3, 0, 0, false, 0, 'metal');
    this.addCenteredBox(-21.8, 7.6, 0.3, 3.8, 0.3, 0, 0, false, 0, 'metal');
    this.addCenteredBox(-17.2, 7.6, 0.3, 3.8, 0.3, 0, 0, false, 0, 'metal');

    // Outer approach boundary
    this.addBox(-42, 42, 0, 4, -36, -34, false, 0);
    this.addBox(-42, -39, 0, 4, -36, 40, false, 0);
    this.addBox(39, 42, 0, 4, -36, 40, false, 0);
    this.addBox(-42, 42, 0, 4, 37, 40, false, 0);

    // 5. Two Static Damaged Abandoned Vehicles (NO physics, purely static AABB obstacles)
    // Vehicle 1: Damaged Utility Van near Factory Entrance (-5.4, 0, 9.2, rotY: 0.42)
    this.addCenteredBox(-5.4, 9.2, 2.1, 1.85, 4.75, 0, 0.42, false, 0, 'metal');
    // Vehicle 2: Damaged Cargo Truck near Factory Yard (8.8, 0, 16.5, rotY: -0.58)
    this.addCenteredBox(8.8, 16.5, 2.35, 2.15, 5.6, 0, -0.58, false, 0, 'metal');

    // 6. Industrial Rusted Crates (matching AbandonedFactoryBuilder cratePlacements)
    const cratePlacements: [number, number, number, 0 | 1 | 2, boolean][] = [
      [2.6, 12.6, 0.15, 0, false],
      [-11.4, 15.2, -0.22, 0, false],
      [13.4, 10.5, 0.3, 0, false],
      [1.2, -9.4, 0.1, 0, true],
      [-1.4, -2.8, -0.15, 0, true],
      [-14.5, 17.8, 0.4, 1, false],
      [15.2, 20.4, -0.1, 1, false],
      [-15.2, -6.5, 0.2, 2, false],
    ];
    for (let i = 0; i < cratePlacements.length; i++) {
      const [cx, cz, rot, minLvl, isInt] = cratePlacements[i];
      this.addCenteredBox(
        cx,
        cz,
        1.45,
        0.92,
        1.05,
        isInt ? floorY : 0.04,
        rot,
        false,
        minLvl,
        'metal'
      );
    }

    // 7. Knee-height Yard Concrete Rubble Chunks (first 10 visible across all presets)
    const rubbleChunks: [number, number, number][] = [
      [-12.8, -3.3, 1.2],
      [-9.6, 3.8, 1.1],
      [-3.6, 11.4, 1.0],
      [5.8, 13.8, 1.05],
      [11.4, 13.2, 0.9],
      [-1.8, 19.6, 1.15],
      [3.4, 21.8, 0.95],
    ];
    for (let i = 0; i < rubbleChunks.length; i++) {
      const [rx, rz, sc] = rubbleChunks[i];
      this.addCenteredBox(rx, rz, 0.95 * sc, 0.42 * sc, 0.85 * sc, 0, 0, false, 0, 'concrete');
    }
  }

  private populateMountainBaseColliders(): void {
    const floorY = 0.16;
    const wallTop = floorY + 3.25;

    // 1. Bunker Entry Pad, Subterranean Corridor, Intelligence Room Floor & Comm Pad
    this.addFloor(-2.3, 2.3, -4.1, -2.1, 0.10);
    this.addFloor(-2.3, 2.3, -10.8, -4.0, floorY);
    this.addFloor(-7.0, 7.0, -21.9, -10.5, floorY);
    this.addFloor(10.1, 16.9, -8.7, -0.1, 0.12);

    // 2. Underground Intelligence Bunker Walls & Entrance Portal (z = -4, doorway x: -2.2..+2.2)
    this.addBox(-7.44, -2.2, floorY, wallTop, -4.24, -3.76);
    this.addBox(2.2, 7.44, floorY, wallTop, -4.24, -3.76);
    this.addBox(-2.4, 2.4, 2.85, wallTop + 0.45, -4.45, -3.15); // Portal header & blast lintel
    // Side entrance retaining buttresses
    this.addBox(-2.85, -2.1, 0, 3.4, -4.3, -2.1);
    this.addBox(2.1, 2.85, 0, 3.4, -4.3, -2.1);

    // Underground Entry Corridor Walls (x = +-2.2, z: -10.8..-4.0)
    this.addBox(-2.37, -2.03, floorY, wallTop, -10.97, -4.0);
    this.addBox(2.03, 2.37, floorY, wallTop, -10.97, -4.0);

    // Intelligence Room Perimeter Walls (x: -6.8..+6.8, z: -21.6..-10.8)
    this.addBox(-6.97, -2.2, floorY, wallTop, -10.97, -10.63);
    this.addBox(2.2, 6.97, floorY, wallTop, -10.97, -10.63);
    this.addBox(-7.02, 7.02, floorY, wallTop, -21.82, -21.38);
    this.addBox(-7.02, -6.58, floorY, wallTop, -21.82, -10.63);
    this.addBox(6.58, 7.02, floorY, wallTop, -21.82, -10.63);

    // Bunker Roof Slab (caps indoor camera & jumps)
    this.addBox(-2.6, 2.6, wallTop, wallTop + 0.55, -11.1, -3.7, true, 0);
    this.addBox(-7.4, 7.4, wallTop, wallTop + 0.65, -22.1, -10.3, true, 0);

    // Intelligence Room Server Racks, Tactical Map Table, and Intel Terminal Console
    this.addCenteredBox(-5.8, -16.8, 1.1, 2.1, 3.6, floorY, 0, false, 0, 'metal');
    this.addCenteredBox(5.8, -16.8, 1.1, 2.1, 3.6, floorY, 0, false, 0, 'metal');
    this.addCenteredBox(-3.2, -13.6, 2.2, 0.82, 1.25, floorY, 0, false, 0, 'metal');
    // Terminal console pedestal at (0, floorY, -19.2)
    this.addCenteredBox(0.0, -19.2, 1.86, 1.35, 0.94, floorY, 0, false, 0, 'metal');

    // 3. Security Checkpoint Guard Booth, Hinge Post & Perimeter Fences (z = 13.8)
    this.addBox(-5.4, -3.0, 0, 2.75, 12.7, 14.9); // Guard booth
    this.addBox(-2.72, -2.38, 0, 1.2, 13.34, 13.66, false, 0, 'metal'); // Barrier post
    this.addBox(-23.0, -5.6, 0, 2.2, 13.65, 13.95, false, 0, 'metal'); // West fence
    this.addBox(3.4, 16.5, 0, 2.2, 13.65, 13.95, false, 0, 'metal'); // East fence
    this.addBox(-23.15, -22.85, 0, 2.2, -6.0, 13.8, false, 0, 'metal'); // West flank fence

    // 4. East Ridge Communication Shelter & Lattice Tower (x = 13.5, z = -6.5 & -1.6)
    this.addCenteredBox(13.5, -6.5, 3.6, 2.75, 3.2, 0.12, 0, true, 0, 'metal');
    this.addCenteredBox(13.5, -1.6, 1.75, 11.2, 1.75, 0.12, 0, false, 0, 'metal');

    // 5. Abandoned Military Jeep Wreck (17.6, 14.2, rotY: -0.45)
    this.addCenteredBox(17.6, 14.2, 1.9, 1.65, 3.9, 0, -0.45, false, 0, 'metal');

    // 6. Security Jersey Barriers (matching MountainBaseBuilder placements)
    const jerseyPlacements: [number, number, number][] = [
      [-6.8, 11.4, 0.15],
      [3.2, 11.2, -0.18],
      [4.6, 1.2, 0.3],
      [-4.8, 2.2, -0.25],
      [10.2, 23.8, 0.45],
    ];
    for (let i = 0; i < jerseyPlacements.length; i++) {
      const [bx, bz, rot] = jerseyPlacements[i];
      this.addCenteredBox(bx, bz, 2.2, 0.92, 0.62, 0, rot, false, 0);
    }

    // 7. Instanced Military Crates (matching MountainBaseBuilder cratePlacements)
    const cratePlacements: [number, number, number, boolean, 0 | 1 | 2][] = [
      [-7.2, 9.2, 0.2, false, 0],
      [6.4, 8.4, -0.15, false, 0],
      [10.8, -1.8, 0.1, false, 0],
      [11.2, -3.1, 0.45, false, 0],
      [-4.8, -1.8, 0.12, false, 0],
      [3.8, -19.2, 0.08, true, 0],
      [-4.2, -19.4, -0.1, true, 1],
      [10.6, 28.2, 0.28, false, 1],
      [-1.6, 9.6, 0.05, false, 2],
      [8.4, 5.2, -0.3, false, 2],
    ];
    for (let i = 0; i < cratePlacements.length; i++) {
      const [cx, cz, rot, isInt, minLvl] = cratePlacements[i];
      this.addCenteredBox(cx, cz, 1.3, 0.86, 0.92, isInt ? floorY : 0.03, rot, false, minLvl, 'metal');
    }

    // 8. Inner Pine Tree Trunks & Foreground Boulders
    const treeTrunks: [number, number][] = [
      [-6.6, 39.5],
      [6.2, 38.8],
      [-7.8, 33.4],
      [5.8, 32.2],
      [-6.8, 27.6],
      [-8.8, 21.8],
      [6.0, 19.2],
      [-11.2, 17.5],
      [18.8, 19.8],
      [20.2, 27.5],
      [18.4, 33.4],
      [7.2, 32.8],
      [-12.5, 7.2],
      [-15.8, 1.4],
      [18.5, 4.8],
      [19.6, -2.5],
      [-14.2, -7.8],
      [19.2, -10.5],
    ];
    for (let i = 0; i < treeTrunks.length; i++) {
      this.addCenteredBox(treeTrunks[i][0], treeTrunks[i][1], 0.72, 4.0, 0.72, 0, 0, false, 0);
    }

    const boulders: [number, number, number][] = [
      [-5.2, 36.2, 0.85],
      [4.4, 34.8, 0.78],
      [-5.8, 24.5, 0.92],
      [4.2, 22.8, 0.74],
      [-9.4, 15.6, 1.05],
      [8.2, 16.2, 0.95],
      [16.8, 22.0, 0.88],
      [19.2, 29.8, 1.1],
      [-10.4, 4.5, 0.9],
      [17.6, 1.8, 0.95],
      [-11.8, -5.2, 1.0],
      [17.8, -8.2, 0.85],
    ];
    for (let i = 0; i < boulders.length; i++) {
      const [rx, rz, sc] = boulders[i];
      this.addCenteredBox(rx, rz, sc * 1.4, sc * 0.9, sc * 1.2, 0, 0, false, 0);
    }

    // 9. Natural Valley Mountain Perimeter Bounds (prevents walking behind ridge peaks)
    this.addBox(-38, 38, 0, 6, -32, -29, false, 0);
    this.addBox(-38, -28, 0, 6, -32, 48, false, 0);
    this.addBox(28, 38, 0, 6, -32, 48, false, 0);
    this.addBox(-38, 38, 0, 6, 45, 48, false, 0);
  }

  private populateLastHopeCityColliders(): void {
    const floorY = 0.16;
    const watchTop = 3.16;
    const resTop = floorY + 3.35;
    const holdTop = floorY + 3.45;

    // 1. Interior Building Floor Slabs
    this.addFloor(-12.6, -6.4, 26.9, 33.1, floorY); // West Watchhouse
    this.addFloor(6.4, 12.6, 22.9, 29.1, floorY); // East Garage Ruin
    this.addFloor(-17.6, -4.4, -6.1, 11.1, floorY); // West Residential
    this.addFloor(4.4, 17.6, -6.1, 11.1, floorY); // East Residential
    this.addFloor(-15.1, -0.9, -34.1, -17.9, floorY); // Civilian Holding Compound

    // 2A. Damaged West Watchhouse (x: -12.5..-6.5, z: 27..33)
    // East wall x=-6.5 (door z: 29.1..30.9)
    this.addBox(-6.64, -6.36, floorY, watchTop, 27.0, 29.1);
    this.addBox(-6.64, -6.36, floorY, watchTop, 30.9, 33.0);
    this.addBox(-6.64, -6.36, 2.51, watchTop, 29.1, 30.9);
    // North wall z=27 (window x: -10.3..-8.7)
    this.addBox(-12.5, -10.3, floorY, watchTop, 26.86, 27.14);
    this.addBox(-8.7, -6.5, floorY, watchTop, 26.86, 27.14);
    this.addBox(-10.3, -8.7, floorY, floorY + 0.95, 26.86, 27.14);
    this.addBox(-10.3, -8.7, floorY + 2.15, watchTop, 26.86, 27.14);
    // South wall z=33 (breach gap x: -9.0..-7.4)
    this.addBox(-12.5, -9.0, floorY, watchTop, 32.86, 33.14);
    this.addBox(-7.4, -6.5, floorY, watchTop, 32.86, 33.14);
    this.addBox(-9.0, -7.4, 2.41, watchTop, 32.86, 33.14);
    // West wall x=-12.5 & Roof
    this.addBox(-12.64, -12.36, floorY, watchTop, 27.0, 33.0);
    this.addBox(-12.7, -6.3, watchTop, watchTop + 0.3, 26.8, 33.2, true, 0);

    // 2B. Damaged East Garage Ruin (x: 6.5..12.5, z: 23..29)
    // West wall x=6.5 (door z: 25..27)
    this.addBox(6.36, 6.64, floorY, watchTop, 23.0, 25.0);
    this.addBox(6.36, 6.64, floorY, watchTop, 27.0, 29.0);
    this.addBox(6.36, 6.64, 2.56, watchTop, 25.0, 27.0);
    // North wall z=23 (window x: 8.65..10.35)
    this.addBox(6.5, 8.65, floorY, watchTop, 22.86, 23.14);
    this.addBox(10.35, 12.5, floorY, watchTop, 22.86, 23.14);
    this.addBox(8.65, 10.35, floorY, floorY + 0.95, 22.86, 23.14);
    this.addBox(8.65, 10.35, floorY + 2.15, watchTop, 22.86, 23.14);
    // South wall z=29
    this.addBox(6.5, 12.5, floorY, watchTop, 28.86, 29.14);
    // East wall x=12.5 (door z: 25.2..26.8) & Roof
    this.addBox(12.36, 12.64, floorY, watchTop, 23.0, 25.2);
    this.addBox(12.36, 12.64, floorY, watchTop, 26.8, 29.0);
    this.addBox(12.36, 12.64, 2.46, watchTop, 25.2, 26.8);
    this.addBox(6.3, 12.7, watchTop, watchTop + 0.3, 22.8, 29.2, true, 0);

    // 2C. West Abandoned Residential Apartment (x: -17.5..-4.5, z: -6.0..11.0)
    // East street wall x=-4.5 (windows z: -3.8..-1.8, 6.8..8.8; door z: 1.5..3.5)
    this.addBox(-4.65, -4.35, floorY, resTop, -6.0, -3.8);
    this.addBox(-4.65, -4.35, floorY, floorY + 0.95, -3.8, -1.8);
    this.addBox(-4.65, -4.35, floorY + 2.25, resTop, -3.8, -1.8);
    this.addBox(-4.65, -4.35, floorY, resTop, -1.8, 1.5);
    this.addBox(-4.65, -4.35, 2.61, resTop, 1.5, 3.5);
    this.addBox(-4.65, -4.35, floorY, resTop, 3.5, 6.8);
    this.addBox(-4.65, -4.35, floorY, floorY + 0.95, 6.8, 8.8);
    this.addBox(-4.65, -4.35, floorY + 2.25, resTop, 6.8, 8.8);
    this.addBox(-4.65, -4.35, floorY, resTop, 8.8, 11.0);
    // South wall z=11.0 (door x: -12.5..-10.5)
    this.addBox(-17.5, -12.5, floorY, resTop, 10.85, 11.15);
    this.addBox(-10.5, -4.5, floorY, resTop, 10.85, 11.15);
    this.addBox(-12.5, -10.5, 2.61, resTop, 10.85, 11.15);
    // North wall z=-6.0 (door x: -12.0..-10.0)
    this.addBox(-17.5, -12.0, floorY, resTop, -6.15, -5.85);
    this.addBox(-10.0, -4.5, floorY, resTop, -6.15, -5.85);
    this.addBox(-12.0, -10.0, 2.61, resTop, -6.15, -5.85);
    // West wall x=-17.5 (windows z: -1.9..-0.1 & 5.1..6.9)
    this.addBox(-17.65, -17.35, floorY, resTop, -6.0, -1.9);
    this.addBox(-17.65, -17.35, floorY, floorY + 1.0, -1.9, -0.1);
    this.addBox(-17.65, -17.35, floorY + 2.2, resTop, -1.9, -0.1);
    this.addBox(-17.65, -17.35, floorY, resTop, -0.1, 5.1);
    this.addBox(-17.65, -17.35, floorY, floorY + 1.0, 5.1, 6.9);
    this.addBox(-17.65, -17.35, floorY + 2.2, resTop, 5.1, 6.9);
    this.addBox(-17.65, -17.35, floorY, resTop, 6.9, 11.0);
    // Interior partition & Roof
    this.addBox(-17.5, -8.5, floorY, resTop, 2.38, 2.62);
    this.addBox(-17.7, -4.3, resTop, resTop + 0.4, -6.2, 11.2, true, 0);

    // 2D. East Abandoned Residential Apartment (x: 4.5..17.5, z: -6.0..11.0)
    // West street wall x=4.5
    this.addBox(4.35, 4.65, floorY, resTop, -6.0, -3.8);
    this.addBox(4.35, 4.65, floorY, floorY + 0.95, -3.8, -1.8);
    this.addBox(4.35, 4.65, floorY + 2.25, resTop, -3.8, -1.8);
    this.addBox(4.35, 4.65, floorY, resTop, -1.8, 1.5);
    this.addBox(4.35, 4.65, 2.61, resTop, 1.5, 3.5);
    this.addBox(4.35, 4.65, floorY, resTop, 3.5, 6.8);
    this.addBox(4.35, 4.65, floorY, floorY + 0.95, 6.8, 8.8);
    this.addBox(4.35, 4.65, floorY + 2.25, resTop, 6.8, 8.8);
    this.addBox(4.35, 4.65, floorY, resTop, 8.8, 11.0);
    // South wall z=11.0 (door x: 10.0..12.0)
    this.addBox(4.5, 10.0, floorY, resTop, 10.85, 11.15);
    this.addBox(12.0, 17.5, floorY, resTop, 10.85, 11.15);
    this.addBox(10.0, 12.0, 2.61, resTop, 10.85, 11.15);
    // North wall z=-6.0 (door x: 10.0..12.0)
    this.addBox(4.5, 10.0, floorY, resTop, -6.15, -5.85);
    this.addBox(12.0, 17.5, floorY, resTop, -6.15, -5.85);
    this.addBox(10.0, 12.0, 2.61, resTop, -6.15, -5.85);
    // East wall x=17.5 (windows z: -1.9..-0.1 & 5.1..6.9)
    this.addBox(17.35, 17.65, floorY, resTop, -6.0, -1.9);
    this.addBox(17.35, 17.65, floorY, floorY + 1.0, -1.9, -0.1);
    this.addBox(17.35, 17.65, floorY + 2.2, resTop, -1.9, -0.1);
    this.addBox(17.35, 17.65, floorY, resTop, -0.1, 5.1);
    this.addBox(17.35, 17.65, floorY, floorY + 1.0, 5.1, 6.9);
    this.addBox(17.35, 17.65, floorY + 2.2, resTop, 5.1, 6.9);
    this.addBox(17.35, 17.65, floorY, resTop, 6.9, 11.0);
    // Interior partition & Roof
    this.addBox(8.5, 17.5, floorY, resTop, 2.38, 2.62);
    this.addBox(4.3, 17.7, resTop, resTop + 0.4, -6.2, 11.2, true, 0);

    // 2E. Civilian Holding Compound (x: -15.0..-1.0, z: -34.0..-18.0)
    // South wall z=-18.0 (door x: -9.2..-6.8, windows x: -13.0..-11.4, -4.6..-3.0)
    this.addBox(-15.0, -13.0, floorY, holdTop, -18.16, -17.84);
    this.addBox(-13.0, -11.4, floorY, floorY + 1.05, -18.16, -17.84);
    this.addBox(-13.0, -11.4, floorY + 2.15, holdTop, -18.16, -17.84);
    this.addBox(-11.4, -9.2, floorY, holdTop, -18.16, -17.84);
    this.addBox(-9.2, -6.8, 2.71, holdTop, -18.16, -17.84);
    this.addBox(-6.8, -4.6, floorY, holdTop, -18.16, -17.84);
    this.addBox(-4.6, -3.0, floorY, floorY + 1.05, -18.16, -17.84);
    this.addBox(-4.6, -3.0, floorY + 2.15, holdTop, -18.16, -17.84);
    this.addBox(-3.0, -1.0, floorY, holdTop, -18.16, -17.84);
    // East exit wall x=-1.0 (door z: -28.0..-25.6)
    this.addBox(-1.16, -0.84, floorY, holdTop, -34.0, -28.0);
    this.addBox(-1.16, -0.84, 2.71, holdTop, -28.0, -25.6);
    this.addBox(-1.16, -0.84, floorY, holdTop, -25.6, -18.0);
    // West wall x=-15.0 (window z: -26.9..-25.1)
    this.addBox(-15.16, -14.84, floorY, holdTop, -34.0, -26.9);
    this.addBox(-15.16, -14.84, floorY, floorY + 1.1, -26.9, -25.1);
    this.addBox(-15.16, -14.84, floorY + 2.1, holdTop, -26.9, -25.1);
    this.addBox(-15.16, -14.84, floorY, holdTop, -25.1, -18.0);
    // North wall z=-34.0 (window x: -8.9..-7.1)
    this.addBox(-15.0, -8.9, floorY, holdTop, -34.16, -33.84);
    this.addBox(-8.9, -7.1, floorY, floorY + 1.1, -34.16, -33.84);
    this.addBox(-8.9, -7.1, floorY + 2.1, holdTop, -34.16, -33.84);
    this.addBox(-7.1, -1.0, floorY, holdTop, -34.16, -33.84);
    // Interior partition & Roof
    this.addBox(-7.62, -7.38, floorY, holdTop, -34.0, -24.5);
    this.addBox(-15.2, -0.8, holdTop, holdTop + 0.4, -34.2, -17.8, true, 0);

    // 2F. Street Divider Walls, Extraction Avenue Walls, Damaged Wreck & Perimeter
    this.addCenteredBox(-2.5, 12.0, 4.6, 1.15, 0.38, 0);
    this.addCenteredBox(2.5, -7.0, 4.6, 1.15, 0.38, 0);
    this.addCenteredBox(9.5, -22.2, 12.0, 2.5, 0.45, 0);
    this.addCenteredBox(9.5, -33.8, 12.0, 2.5, 0.45, 0);
    // Damaged Truck Wreck (1.4, 29.2, rotY: -0.32)
    this.addCenteredBox(1.4, 29.2, 2.35, 1.9, 5.2, 0, -0.32, false, 0, 'metal');

    // Perimeter containment walls
    this.addBox(-37.0, -35.4, 0, 3.6, -50.5, 64.5, true, 0);
    this.addBox(35.4, 37.0, 0, 3.6, -50.5, 64.5, true, 0);
    this.addBox(-36.5, 36.5, 0, 3.6, -50.6, -49.4, true, 0);
    this.addBox(-36.5, 36.5, 0, 3.6, 63.4, 64.6, true, 0);

    // 3. Instanced Concrete / Sandbag Barriers
    const barrierPlacements: [number, number, number][] = [
      [-5.5, 42.5, 0.12],
      [5.5, 42.5, -0.12],
      [-11.5, 45.0, 0.45],
      [11.5, 45.0, -0.45],
      [-2.5, 22.0, -0.18],
      [4.4, 34.0, 0.25],
      [-1.4, 6.2, 0.22],
      [1.8, -1.8, -0.15],
      [1.6, -9.0, 0.1],
      [-11.2, -13.5, 0.08],
      [-3.8, -13.5, -0.08],
      [7.2, -26.5, 0.25],
      [15.8, -30.2, -0.2],
      [19.2, -23.5, 0.4],
      [26.2, -22.2, -0.35],
      [28.5, -33.2, 0.3],
    ];
    for (let i = 0; i < barrierPlacements.length; i++) {
      const [bx, bz, rot] = barrierPlacements[i];
      this.addCenteredBox(bx, bz, 2.3, 0.96, 0.68, 0, rot, false, 0);
    }

    // 4. Instanced Supply Crates
    const cratePlacements: [number, number, number, boolean][] = [
      [-9.4, 29.8, 0.2, true],
      [9.4, 25.8, -0.18, true],
      [-11.2, 7.0, 0.15, true],
      [-11.6, -2.2, -0.1, true],
      [11.4, 6.8, -0.14, true],
      [11.2, -2.0, 0.22, true],
      [-4.8, -21.2, 0.1, true],
      [-11.2, -21.8, -0.15, true],
      [11.5, -26.5, 0.28, false],
      [20.2, -31.8, -0.12, false],
    ];
    for (let i = 0; i < cratePlacements.length; i++) {
      const [cx, cz, rot, isInt] = cratePlacements[i];
      this.addCenteredBox(cx, cz, 1.28, 0.88, 0.92, isInt ? floorY : 0, rot, false, 0, 'metal');
    }
  }

  public isInsideBuilding(x: number, z: number): boolean {
    if (this.environmentId === 'abandoned_factory') {
      return x >= -12.0 && x <= 12.0 && z >= -15.0 && z <= 3.0;
    }
    if (this.environmentId === 'mountain_base') {
      const inCorridor = x >= -2.3 && x <= 2.3 && z >= -10.8 && z <= -4.0;
      const inIntelRoom = x >= -6.9 && x <= 6.9 && z >= -21.7 && z <= -10.8;
      return inCorridor || inIntelRoom;
    }
    if (this.environmentId === 'last_hope_city') {
      const inWatchhouse = x >= -12.5 && x <= -6.5 && z >= 27.0 && z <= 33.0;
      const inGarage = x >= 6.5 && x <= 12.5 && z >= 23.0 && z <= 29.0;
      const inWestRes = x >= -17.5 && x <= -4.5 && z >= -6.0 && z <= 11.0;
      const inEastRes = x >= 4.5 && x <= 17.5 && z >= -6.0 && z <= 11.0;
      const inHolding = x >= -15.0 && x <= -1.0 && z >= -34.0 && z <= -18.0;
      return inWatchhouse || inGarage || inWestRes || inEastRes || inHolding;
    }
    return x >= -9.0 && x <= 9.0 && z >= -11.0 && z <= 1.0;
  }

  /**
   * Resolves player XZ circle collision against active solid boxes and returns
   * the highest reachable floor height + lowest ceiling constraint.
   */
  public resolveCharacter(
    pos: THREE.Vector3,
    radius: number,
    height: number,
    stepHeight: number
  ): { groundY: number; ceilingY: number } {
    // 1. Sample floor slab height beneath character
    let groundY = 0;
    const footTolerance = pos.y + stepHeight;
    for (let i = 0; i < this.floorSlabs.length; i++) {
      const slab = this.floorSlabs[i];
      if (
        pos.x + radius > slab.minX &&
        pos.x - radius < slab.maxX &&
        pos.z + radius > slab.minZ &&
        pos.z - radius < slab.maxZ &&
        slab.topY <= footTolerance &&
        slab.topY > groundY
      ) {
        groundY = slab.topY;
      }
    }

    // 2. Two-pass XZ pushout against solid boxes overlapping vertical span
    const bodyBottom = pos.y + stepHeight;
    const bodyTop = pos.y + height;

    for (let pass = 0; pass < 2; pass++) {
      for (let i = 0; i < this.colliders.length; i++) {
        const box = this.colliders[i];
        if (box.minPresetLevel > this.activeLevel) continue;
        if (box.maxY <= bodyBottom || box.minY >= bodyTop) continue;

        const closestX = Math.max(box.minX, Math.min(pos.x, box.maxX));
        const closestZ = Math.max(box.minZ, Math.min(pos.z, box.maxZ));
        const dx = pos.x - closestX;
        const dz = pos.z - closestZ;
        const distSq = dx * dx + dz * dz;

        if (distSq < radius * radius) {
          if (distSq > 1e-8) {
            const dist = Math.sqrt(distSq);
            const overlap = radius - dist;
            pos.x += (dx / dist) * overlap;
            pos.z += (dz / dist) * overlap;
          } else {
            // Center inside AABB: push out along nearest face
            const penLeft = Math.abs(pos.x - box.minX);
            const penRight = Math.abs(box.maxX - pos.x);
            const penBack = Math.abs(pos.z - box.minZ);
            const penFront = Math.abs(box.maxZ - pos.z);
            const minPen = Math.min(penLeft, penRight, penBack, penFront);
            if (minPen === penLeft) pos.x = box.minX - radius;
            else if (minPen === penRight) pos.x = box.maxX + radius;
            else if (minPen === penBack) pos.z = box.minZ - radius;
            else pos.z = box.maxZ + radius;
          }
        }
      }
    }

    // 3. Recompute floor height and ceiling overhead at resolved XZ
    groundY = 0;
    for (let i = 0; i < this.floorSlabs.length; i++) {
      const slab = this.floorSlabs[i];
      if (
        pos.x + radius > slab.minX &&
        pos.x - radius < slab.maxX &&
        pos.z + radius > slab.minZ &&
        pos.z - radius < slab.maxZ &&
        slab.topY <= pos.y + stepHeight &&
        slab.topY > groundY
      ) {
        groundY = slab.topY;
      }
    }

    // Support standing on top of crates/barriers if jumped onto
    let ceilingY = 20;
    for (let i = 0; i < this.colliders.length; i++) {
      const box = this.colliders[i];
      if (box.minPresetLevel > this.activeLevel) continue;
      if (
        pos.x + radius * 0.7 > box.minX &&
        pos.x - radius * 0.7 < box.maxX &&
        pos.z + radius * 0.7 > box.minZ &&
        pos.z - radius * 0.7 < box.maxZ
      ) {
        if (box.maxY <= pos.y + stepHeight && box.maxY > groundY) {
          groundY = box.maxY;
        }
        if (box.minY >= pos.y + 0.5 && box.minY < ceilingY) {
          ceilingY = box.minY;
        }
      }
    }

    return { groundY, ceilingY };
  }

  public canStandUp(
    x: number,
    footY: number,
    z: number,
    radius: number,
    standHeight: number
  ): boolean {
    const headTop = footY + standHeight;
    for (let i = 0; i < this.colliders.length; i++) {
      const box = this.colliders[i];
      if (box.minPresetLevel > this.activeLevel) continue;
      if (
        x + radius * 0.8 > box.minX &&
        x - radius * 0.8 < box.maxX &&
        z + radius * 0.8 > box.minZ &&
        z - radius * 0.8 < box.maxZ
      ) {
        if (box.minY < headTop && box.maxY > footY + 0.8) {
          return false;
        }
      }
    }
    return true;
  }

  /**
   * Analytical Ray-vs-AABB intersection for third-person camera wall collision.
   * Returns clamped safe distance along normalized ray direction.
   */
  public castCameraRay(
    ox: number,
    oy: number,
    oz: number,
    dx: number,
    dy: number,
    dz: number,
    maxDist: number
  ): number {
    let closest = maxDist;
    const invDx = Math.abs(dx) > 1e-6 ? 1 / dx : 1e8;
    const invDy = Math.abs(dy) > 1e-6 ? 1 / dy : 1e8;
    const invDz = Math.abs(dz) > 1e-6 ? 1 / dz : 1e8;

    for (let i = 0; i < this.colliders.length; i++) {
      const b = this.colliders[i];
      if (!b.blocksCamera || b.minPresetLevel > this.activeLevel) continue;

      const tx1 = (b.minX - ox) * invDx;
      const tx2 = (b.maxX - ox) * invDx;
      let tmin = Math.min(tx1, tx2);
      let tmax = Math.max(tx1, tx2);

      const ty1 = (b.minY - oy) * invDy;
      const ty2 = (b.maxY - oy) * invDy;
      tmin = Math.max(tmin, Math.min(ty1, ty2));
      tmax = Math.min(tmax, Math.max(ty1, ty2));

      const tz1 = (b.minZ - oz) * invDz;
      const tz2 = (b.maxZ - oz) * invDz;
      tmin = Math.max(tmin, Math.min(tz1, tz2));
      tmax = Math.min(tmax, Math.max(tz1, tz2));

      if (tmax >= Math.max(0.05, tmin) && tmin < closest) {
        closest = Math.max(0.05, tmin);
      }
    }

    return closest;
  }

  /**
   * Fast analytical Ray-vs-AABB + ground plane hitscan intersection for weapon firing.
   * Zero heap allocations; populates outHit directly.
   */
  public raycastHit(
    ox: number,
    oy: number,
    oz: number,
    dx: number,
    dy: number,
    dz: number,
    maxDist: number,
    outHit: WeaponRaycastHit
  ): boolean {
    outHit.hit = false;
    outHit.distance = maxDist;
    outHit.targetId = null;

    let closest = maxDist;
    let bestNx = 0;
    let bestNy = 1;
    let bestNz = 0;
    let bestSurface: HitSurfaceType = 'concrete';

    // 1. Check ground plane (y = 0) when ray points downward
    if (dy < -1e-5 && oy > 0) {
      const tGround = -oy / dy;
      if (tGround > 0.05 && tGround < closest) {
        closest = tGround;
        bestNx = 0;
        bestNy = 1;
        bestNz = 0;
        bestSurface = 'ground';
        outHit.hit = true;
      }
    }

    // 2. Check active floor slabs (plinth, steps, screed floor)
    for (let i = 0; i < this.floorSlabs.length; i++) {
      const slab = this.floorSlabs[i];
      if (dy < -1e-5 && oy > slab.topY) {
        const tSlab = (slab.topY - oy) / dy;
        if (tSlab > 0.05 && tSlab < closest) {
          const hx = ox + dx * tSlab;
          const hz = oz + dz * tSlab;
          if (hx >= slab.minX && hx <= slab.maxX && hz >= slab.minZ && hz <= slab.maxZ) {
            closest = tSlab;
            bestNx = 0;
            bestNy = 1;
            bestNz = 0;
            bestSurface = 'concrete';
            outHit.hit = true;
          }
        }
      }
    }

    // 3. Check solid building & prop AABBs
    const invDx = Math.abs(dx) > 1e-6 ? 1 / dx : 1e8;
    const invDy = Math.abs(dy) > 1e-6 ? 1 / dy : 1e8;
    const invDz = Math.abs(dz) > 1e-6 ? 1 / dz : 1e8;

    for (let i = 0; i < this.colliders.length; i++) {
      const b = this.colliders[i];
      if (b.minPresetLevel > this.activeLevel) continue;

      const tx1 = (b.minX - ox) * invDx;
      const tx2 = (b.maxX - ox) * invDx;
      const txmin = Math.min(tx1, tx2);
      const txmax = Math.max(tx1, tx2);

      const ty1 = (b.minY - oy) * invDy;
      const ty2 = (b.maxY - oy) * invDy;
      const tymin = Math.min(ty1, ty2);
      const tymax = Math.max(ty1, ty2);

      const tz1 = (b.minZ - oz) * invDz;
      const tz2 = (b.maxZ - oz) * invDz;
      const tzmin = Math.min(tz1, tz2);
      const tzmax = Math.max(tz1, tz2);

      const tmin = Math.max(txmin, tymin, tzmin);
      const tmax = Math.min(txmax, tymax, tzmax);

      if (tmax >= Math.max(0.05, tmin) && tmin > 0.05 && tmin < closest) {
        closest = tmin;
        outHit.hit = true;
        bestSurface = b.surface ?? 'concrete';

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
    }

    if (outHit.hit) {
      outHit.distance = closest;
      outHit.x = ox + dx * closest;
      outHit.y = oy + dy * closest;
      outHit.z = oz + dz * closest;
      outHit.nx = bestNx;
      outHit.ny = bestNy;
      outHit.nz = bestNz;
      outHit.surface = bestSurface;
    }

    return outHit.hit;
  }
}
