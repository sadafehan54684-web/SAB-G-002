import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { LoadedFoundationAssets } from '../AssetLoader';
import { BumpMaterialBinding } from '../compound/CompoundMaterials';
import { ResourceManager } from '../ResourceManager';
import { GraphicsPreset, GraphicsPresetConfig } from '../types';

export interface MountainBaseHandles {
  rootGroup: THREE.Group;
  roofGroup: THREE.Group;
  detailGroup: THREE.Group;
  radarDishGroup: THREE.Group;
  treeTrunkMesh: THREE.InstancedMesh;
  treeLowerCanopyMesh: THREE.InstancedMesh;
  treeUpperCanopyMesh: THREE.InstancedMesh;
  rockMesh: THREE.InstancedMesh;
  cratesMesh: THREE.InstancedMesh;
  pbrMaterials: THREE.MeshStandardMaterial[];
  bumpBindings: BumpMaterialBinding[];
  update: (dt: number) => void;
  dispose: (scene: THREE.Scene, resourceManager: ResourceManager) => void;
}

function makeBox(
  sx: number,
  sy: number,
  sz: number,
  px: number,
  py: number,
  pz: number,
  rotY = 0,
  rotX = 0,
  rotZ = 0
): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(sx, sy, sz);
  if (rotX !== 0) g.rotateX(rotX);
  if (rotZ !== 0) g.rotateZ(rotZ);
  if (rotY !== 0) g.rotateY(rotY);
  g.translate(px, py, pz);
  return g;
}

function makeCylinder(
  rTop: number,
  rBottom: number,
  height: number,
  radialSegments: number,
  px: number,
  py: number,
  pz: number,
  rotX = 0,
  rotY = 0,
  rotZ = 0
): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(rTop, rBottom, height, radialSegments);
  if (rotX !== 0) g.rotateX(rotX);
  if (rotZ !== 0) g.rotateZ(rotZ);
  if (rotY !== 0) g.rotateY(rotY);
  g.translate(px, py, pz);
  return g;
}

function makeCone(
  radius: number,
  height: number,
  radialSegments: number,
  px: number,
  py: number,
  pz: number,
  rotY = 0
): THREE.BufferGeometry {
  const g = new THREE.ConeGeometry(radius, height, radialSegments);
  if (rotY !== 0) g.rotateY(rotY);
  g.translate(px, py, pz);
  return g;
}

function mergeTracked(
  parts: THREE.BufferGeometry[],
  resourceManager: ResourceManager,
  trackedGeos: THREE.BufferGeometry[]
): THREE.BufferGeometry {
  const normalized = parts.map((p) => (p.index ? p.toNonIndexed() : p));
  for (let i = 0; i < parts.length; i++) {
    if (normalized[i] !== parts[i]) {
      parts[i].dispose();
    }
  }
  const merged = mergeGeometries(normalized, false);
  for (let i = 0; i < normalized.length; i++) {
    normalized[i].dispose();
  }
  const finalGeo = merged ?? new THREE.BoxGeometry(0.1, 0.1, 0.1);
  resourceManager.trackGeometry(finalGeo);
  trackedGeos.push(finalGeo);
  return finalGeo;
}

interface WallOpening {
  offset: number;
  width: number;
  bottomY: number;
  topY: number;
}

function appendWall(
  wallParts: THREE.BufferGeometry[],
  trimParts: THREE.BufferGeometry[],
  startX: number,
  startZ: number,
  endX: number,
  endZ: number,
  baseY: number,
  height: number,
  thickness: number,
  openings: WallOpening[]
): void {
  const dx = endX - startX;
  const dz = endZ - startZ;
  const length = Math.hypot(dx, dz);
  if (length <= 0.01) return;

  const angleY = Math.atan2(-dz, dx);
  const cosA = Math.cos(angleY);
  const sinA = Math.sin(angleY);
  const toWorld = (along: number, normal = 0): [number, number] => [
    startX + along * cosA + normal * sinA,
    startZ - along * sinA + normal * cosA,
  ];

  const sorted = [...openings].sort((a, b) => a.offset - b.offset);
  let cursor = 0;

  for (let i = 0; i < sorted.length; i++) {
    const op = sorted[i];
    const opStart = Math.max(cursor, op.offset - op.width / 2);
    const opEnd = Math.min(length, op.offset + op.width / 2);

    if (opStart - cursor > 0.02) {
      const segLen = opStart - cursor;
      const [wx, wz] = toWorld(cursor + segLen / 2);
      wallParts.push(
        makeBox(segLen, height, thickness, wx, baseY + height / 2, wz, angleY)
      );
    }

    const opSpan = opEnd - opStart;
    if (opSpan > 0.05) {
      const [wx, wz] = toWorld(opStart + opSpan / 2);
      if (op.bottomY > 0.02) {
        wallParts.push(
          makeBox(opSpan, op.bottomY, thickness, wx, baseY + op.bottomY / 2, wz, angleY)
        );
      }
      const headerH = height - op.topY;
      if (headerH > 0.02) {
        wallParts.push(
          makeBox(opSpan, headerH, thickness, wx, baseY + op.topY + headerH / 2, wz, angleY)
        );
      }
      const jambH = op.topY - op.bottomY;
      if (jambH > 0.1) {
        const [j1x, j1z] = toWorld(opStart + 0.06);
        const [j2x, j2z] = toWorld(opEnd - 0.06);
        trimParts.push(
          makeBox(0.12, jambH, thickness + 0.08, j1x, baseY + op.bottomY + jambH / 2, j1z, angleY),
          makeBox(0.12, jambH, thickness + 0.08, j2x, baseY + op.bottomY + jambH / 2, j2z, angleY),
          makeBox(opSpan + 0.12, 0.14, thickness + 0.1, wx, baseY + op.topY + 0.04, wz, angleY)
        );
      }
    }
    cursor = opEnd;
  }

  if (length - cursor > 0.02) {
    const segLen = length - cursor;
    const [wx, wz] = toWorld(cursor + segLen / 2);
    wallParts.push(
      makeBox(segLen, height, thickness, wx, baseY + height / 2, wz, angleY)
    );
  }
}

/**
 * Builds Mission 3's Remote Mountain Forest Intelligence Base:
 * - Natural surrounding alpine mountain ridge perimeter (zero floating arena walls)
 * - Dense instanced conifer pine forest & mountain boulders scaled to graphics tier
 * - Winding mountain access road + east ridge branch toward Forest LZ
 * - Security checkpoint booth, gate barrier arm, perimeter fence & Jersey cover
 * - Steel lattice communication tower + slowly sweeping radar dish
 * - Recessed hillside underground intelligence bunker + server/command room
 * - Static abandoned military jeep wreck + supply crates
 * Strictly budgeted for 2GB RAM Android devices (~14 draw calls total).
 */
export function buildMountainBaseEnvironment(
  scene: THREE.Scene,
  assets: LoadedFoundationAssets,
  resourceManager: ResourceManager,
  preset: GraphicsPresetConfig
): MountainBaseHandles {
  const trackedGeos: THREE.BufferGeometry[] = [];
  const pbrMaterials: THREE.MeshStandardMaterial[] = [];
  const bumpBindings: BumpMaterialBinding[] = [];

  const trackMat = <T extends THREE.MeshStandardMaterial>(mat: T): T => {
    resourceManager.trackMaterial(mat);
    pbrMaterials.push(mat);
    return mat;
  };

  const envIntensity = preset.environmentReflections ? preset.environmentIntensity : 0;
  const useBump = preset.id !== GraphicsPreset.LOW;

  const rootGroup = new THREE.Group();
  rootGroup.name = 'MountainBaseEnvironmentRoot';
  const roofGroup = new THREE.Group();
  roofGroup.name = 'MountainBunkerRoofGroup';
  const detailGroup = new THREE.Group();
  detailGroup.name = 'MountainBaseDetailGroup';
  rootGroup.add(roofGroup, detailGroup);

  // 1. Shared Materials reusing AssetLoader textures (zero extra texture bloat)
  const mountainEarthMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: assets.courtyardGroundTexture,
      color: 0x5c6848, // Pine forest mountain moss & earth
      roughness: 0.94,
      metalness: 0.02,
      envMapIntensity: envIntensity,
    })
  );

  const rockMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: assets.concreteTrimTexture,
      bumpMap: useBump ? assets.concreteTrimTexture : null,
      bumpScale: 0.05,
      color: 0x676b66, // Alpine slate granite
      roughness: 0.92,
      metalness: 0.04,
      envMapIntensity: envIntensity,
    })
  );
  bumpBindings.push({ material: rockMat, texture: assets.concreteTrimTexture, scale: 0.05 });

  const roadMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: assets.asphaltRoadTexture,
      bumpMap: useBump ? assets.asphaltRoadTexture : null,
      bumpScale: 0.03,
      color: 0x62676a, // Worn mountain asphalt / gravel access road
      roughness: 0.9,
      metalness: 0.04,
      envMapIntensity: envIntensity,
    })
  );
  bumpBindings.push({ material: roadMat, texture: assets.asphaltRoadTexture, scale: 0.03 });

  const bunkerConcreteMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: assets.exteriorConcreteTexture,
      bumpMap: useBump ? assets.exteriorConcreteTexture : null,
      bumpScale: 0.035,
      color: 0x868a82,
      roughness: 0.88,
      metalness: 0.06,
      envMapIntensity: envIntensity,
    })
  );
  bumpBindings.push({ material: bunkerConcreteMat, texture: assets.exteriorConcreteTexture, scale: 0.035 });

  const bunkerInteriorWallMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: assets.interiorWallTexture,
      color: 0x9aa39b,
      roughness: 0.82,
      metalness: 0.08,
      envMapIntensity: envIntensity,
    })
  );

  const bunkerFloorMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: assets.interiorFloorTexture,
      color: 0x6f777a,
      roughness: 0.78,
      metalness: 0.14,
      envMapIntensity: envIntensity,
    })
  );

  const bunkerTrimMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: assets.concreteTrimTexture,
      color: 0x767a73,
      roughness: 0.86,
      metalness: 0.08,
      envMapIntensity: envIntensity,
    })
  );

  const steelMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: assets.metalPanelTexture,
      color: 0x526164,
      roughness: 0.56,
      metalness: 0.58,
      envMapIntensity: envIntensity,
    })
  );

  const militaryPropMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: assets.metalPanelTexture,
      color: 0x536044, // Olive drab military gear & jeep wreck
      roughness: 0.72,
      metalness: 0.28,
      envMapIntensity: envIntensity,
    })
  );

  const hazardMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xc2932e, // Checkpoint barrier & bunker hazard yellow
      roughness: 0.58,
      metalness: 0.22,
      envMapIntensity: envIntensity,
    })
  );

  const trunkMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: assets.barkTexture,
      color: 0x6b5139,
      roughness: 0.94,
      metalness: 0.02,
      envMapIntensity: envIntensity,
    })
  );

  const pineNeedleMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: assets.foliageTexture,
      color: 0x3b5b33,
      roughness: 0.88,
      metalness: 0.02,
      envMapIntensity: envIntensity,
    })
  );

  // 2. Valley Ground Plane + Surrounding 3D Mountain Ridges
  const valleyGeo = resourceManager.trackGeometry(new THREE.PlaneGeometry(170, 170));
  valleyGeo.rotateX(-Math.PI / 2);
  trackedGeos.push(valleyGeo);
  const valleyMesh = new THREE.Mesh(valleyGeo, mountainEarthMat);
  valleyMesh.receiveShadow = true;
  rootGroup.add(valleyMesh);

  // Surrounding mountain peaks & rocky slopes enclosing the valley naturally
  const rockParts: THREE.BufferGeometry[] = [];
  const bermParts: THREE.BufferGeometry[] = [];
  const ridgeCount = 26;
  for (let i = 0; i < ridgeCount; i++) {
    const theta = (i / ridgeCount) * Math.PI * 2;
    const dist = 46 + (i % 3) * 6;
    const px = Math.cos(theta) * dist;
    const pz = Math.sin(theta) * dist + 6;
    const radius = 14 + (i % 4) * 3.5;
    const height = 10 + (i % 5) * 4.2;
    rockParts.push(makeCone(radius, height, 6, px, height * 0.42, pz, i * 0.7));

    // Secondary foothills closer to the perimeter treeline
    if (i % 2 === 0) {
      const fDist = dist - 10;
      const fx = Math.cos(theta + 0.12) * fDist;
      const fz = Math.sin(theta + 0.12) * fDist + 6;
      const fH = 5.5 + (i % 3) * 2.2;
      bermParts.push(makeCone(9.5, fH, 6, fx, fH * 0.35, fz, i * 1.1));
    }
  }
  // Dramatic mountain backdrop behind the north bunker
  rockParts.push(
    makeCone(18, 22, 7, -14, 9.5, -34, 0.4),
    makeCone(20, 26, 7, 2, 11.0, -37, 1.1),
    makeCone(17, 20, 7, 17, 8.5, -32, 2.0),
    makeCone(13, 14, 6, -26, 6.0, -22, 0.9),
    makeCone(13, 15, 6, 26, 6.5, -20, 1.7)
  );

  // Roadside earth embankments flanking approach road & LZ
  bermParts.push(
    makeCone(7.5, 4.2, 6, -15, 1.6, 24, 0.2),
    makeCone(8.2, 4.5, 6, -17, 1.8, 36, 1.2),
    makeCone(7.5, 3.8, 6, 24, 1.5, 29, 0.8)
  );

  const rockMesh = new THREE.Mesh(
    mergeTracked(rockParts, resourceManager, trackedGeos),
    rockMat
  );
  rockMesh.receiveShadow = true;
  rootGroup.add(rockMesh);

  const bermMesh = new THREE.Mesh(
    mergeTracked(bermParts, resourceManager, trackedGeos),
    mountainEarthMat
  );
  bermMesh.receiveShadow = true;
  rootGroup.add(bermMesh);

  // 3. Narrow Winding Mountain Access Road + Checkpoint Pad + East LZ Branch
  const roadParts: THREE.BufferGeometry[] = [];
  // South forest road from deploy (z = 46 -> 16) with subtle canyon bend
  roadParts.push(
    makeBox(4.4, 0.03, 14.0, -1.6, 0.015, 38.0, -0.08),
    makeBox(4.4, 0.03, 14.0, -0.6, 0.015, 25.0, -0.06),
    makeBox(4.6, 0.03, 10.5, 0.0, 0.015, 14.0, 0),
    // Base courtyard apron in front of bunker & radar tower
    makeBox(16.0, 0.03, 12.8, 1.0, 0.015, 2.8, 0),
    // East mountain fork toward Extraction Helicopter LZ (x = 13.5, z = 25.5)
    makeBox(3.4, 0.03, 14.5, 7.0, 0.015, 24.5, Math.PI * 0.44),
    makeCylinder(4.6, 4.8, 0.03, 14, 13.5, 0.016, 25.5)
  );
  const roadMesh = new THREE.Mesh(
    mergeTracked(roadParts, resourceManager, trackedGeos),
    roadMat
  );
  roadMesh.receiveShadow = true;
  rootGroup.add(roadMesh);

  // 4. Secret Military Intelligence Bunker & Underground Entrance (x: -7..+7, z: -22..-4)
  const floorY = 0.16;
  const wallH = 3.25;
  const bunkerWallParts: THREE.BufferGeometry[] = [];
  const bunkerIntWallParts: THREE.BufferGeometry[] = [];
  const bunkerTrimParts: THREE.BufferGeometry[] = [];
  const bunkerFloorParts: THREE.BufferGeometry[] = [];
  const bunkerSteelParts: THREE.BufferGeometry[] = [];
  const bunkerHazardParts: THREE.BufferGeometry[] = [];

  // Entry step apron + subterranean corridor + intel room slab
  bunkerFloorParts.push(
    makeBox(4.6, 0.10, 2.0, 0, 0.05, -3.1), // Entrance step pad
    makeBox(4.6, floorY, 6.8, 0, floorY / 2, -7.4), // Underground approach corridor
    makeBox(14.0, floorY, 11.4, 0, floorY / 2, -16.2) // Intelligence room floor
  );

  // South Bunker Portal Facade (z = -4.0, heavy recessed doorway x: -1.8..+1.8)
  appendWall(bunkerWallParts, bunkerTrimParts, -7.2, -4.0, -2.2, -4.0, floorY, wallH, 0.48, []);
  appendWall(bunkerWallParts, bunkerTrimParts, 2.2, -4.0, 7.2, -4.0, floorY, wallH, 0.48, []);
  // Sloped concrete retaining buttresses framing underground entrance
  bunkerTrimParts.push(
    makeBox(0.7, 3.6, 2.2, -2.45, 1.8, -3.2, 0, -0.22, 0),
    makeBox(0.7, 3.6, 2.2, 2.45, 1.8, -3.2, 0, -0.22, 0),
    makeBox(5.6, 0.75, 1.5, 0, 3.25, -3.7)
  );
  // Open armored blast doors tucked inside entrance corridor walls
  bunkerSteelParts.push(
    makeBox(0.18, 2.65, 1.6, -1.9, floorY + 1.32, -4.75),
    makeBox(0.18, 2.65, 1.6, 1.9, floorY + 1.32, -4.75)
  );
  // Hazard warning trim on entrance jambs
  bunkerHazardParts.push(
    makeBox(0.18, 2.4, 0.14, -1.96, floorY + 1.2, -3.7),
    makeBox(0.18, 2.4, 0.14, 1.96, floorY + 1.2, -3.7),
    makeBox(3.9, 0.18, 0.14, 0, floorY + 2.8, -3.7)
  );

  // Underground Corridor Walls (x = -2.2 & +2.2, z: -10.8..-4.0)
  appendWall(bunkerIntWallParts, bunkerTrimParts, -2.2, -10.8, -2.2, -4.0, floorY, wallH, 0.34, []);
  appendWall(bunkerIntWallParts, bunkerTrimParts, 2.2, -10.8, 2.2, -4.0, floorY, wallH, 0.34, []);

  // Intelligence Room Perimeter Walls (x: -6.8..+6.8, z: -21.6..-10.8)
  appendWall(bunkerIntWallParts, bunkerTrimParts, -6.8, -10.8, -2.2, -10.8, floorY, wallH, 0.34, []);
  appendWall(bunkerIntWallParts, bunkerTrimParts, 2.2, -10.8, 6.8, -10.8, floorY, wallH, 0.34, []);
  appendWall(bunkerIntWallParts, bunkerTrimParts, -6.8, -21.6, 6.8, -21.6, floorY, wallH, 0.44, []);
  appendWall(bunkerIntWallParts, bunkerTrimParts, -6.8, -21.6, -6.8, -10.8, floorY, wallH, 0.44, []);
  appendWall(bunkerIntWallParts, bunkerTrimParts, 6.8, -21.6, 6.8, -10.8, floorY, wallH, 0.44, []);

  // Bunker Interior Server Racks & Tactical Operations Table
  bunkerSteelParts.push(
    // West server bank
    makeBox(1.1, 2.1, 3.6, -5.8, floorY + 1.05, -16.8),
    // East server bank
    makeBox(1.1, 2.1, 3.6, 5.8, floorY + 1.05, -16.8),
    // Central tactical briefing map table (low cover in Intel room)
    makeBox(2.2, 0.82, 1.25, -3.2, floorY + 0.41, -13.6)
  );
  // Corridor steel support ribs (detailGroup -> MEDIUM / HIGH)
  const bunkerDetailParts: THREE.BufferGeometry[] = [
    makeBox(4.3, 0.22, 0.24, 0, floorY + 2.95, -5.6),
    makeBox(4.3, 0.22, 0.24, 0, floorY + 2.95, -7.8),
    makeBox(4.3, 0.22, 0.24, 0, floorY + 2.95, -10.0),
  ];

  // Bunker Roof Slab + Hillside Earth Berm Covering Bunker (inside roofGroup for cutaway!)
  const bunkerRoofConcrete = new THREE.Mesh(
    mergeTracked(
      [
        makeBox(5.2, 0.45, 7.4, 0, floorY + wallH + 0.22, -7.4),
        makeBox(14.8, 0.5, 11.8, 0, floorY + wallH + 0.25, -16.2),
      ],
      resourceManager,
      trackedGeos
    ),
    bunkerConcreteMat
  );
  roofGroup.add(bunkerRoofConcrete);

  const bunkerHillBerm = new THREE.Mesh(
    mergeTracked(
      [
        makeCone(11.5, 4.6, 8, 0, floorY + wallH + 1.1, -16.4, 0.3),
        makeCone(7.2, 3.5, 7, -5.8, floorY + wallH + 0.65, -13.8, 1.0),
        makeCone(7.2, 3.5, 7, 5.8, floorY + wallH + 0.65, -13.8, 2.1),
      ],
      resourceManager,
      trackedGeos
    ),
    mountainEarthMat
  );
  roofGroup.add(bunkerHillBerm);

  // 5. Security Checkpoint (z = 13.5) + Perimeter Fence + Guard Booth + Radar/Comm Tower
  // Guard Booth (x: -4.2, z: 13.8)
  bunkerWallParts.push(
    makeBox(2.4, 2.55, 2.2, -4.2, 1.275, 13.8)
  );
  bunkerTrimParts.push(
    makeBox(2.75, 0.22, 2.55, -4.2, 2.66, 13.8)
  );
  // Guard booth dark window trim band
  bunkerSteelParts.push(
    makeBox(2.46, 0.62, 1.5, -4.2, 1.75, 13.8)
  );

  // Checkpoint Barrier Arm (raised at ~32 deg so player passes road freely)
  bunkerSteelParts.push(
    makeBox(0.32, 1.15, 0.32, -2.55, 0.575, 13.5) // Hinge pedestal
  );
  bunkerHazardParts.push(
    makeBox(4.3, 0.14, 0.12, -0.7, 1.95, 13.5, 0, 0, 0.54) // Angled barrier arm
  );

  // Security Perimeter Fence Posts & Rails (leaving center road gap x: -3.0..+3.0 and east breach)
  const addFenceSpan = (x1: number, z1: number, x2: number, z2: number) => {
    const len = Math.hypot(x2 - x1, z2 - z1);
    const angle = Math.atan2(-(z2 - z1), x2 - x1);
    const cx = (x1 + x2) / 2;
    const cz = (z1 + z2) / 2;
    bunkerSteelParts.push(
      makeBox(len, 0.1, 0.08, cx, 1.0, cz, angle),
      makeBox(len, 0.1, 0.08, cx, 1.9, cz, angle)
    );
    const posts = Math.max(2, Math.round(len / 3.0) + 1);
    for (let p = 0; p < posts; p++) {
      const t = posts === 1 ? 0 : p / (posts - 1);
      bunkerSteelParts.push(
        makeCylinder(0.06, 0.07, 2.2, 6, x1 + (x2 - x1) * t, 1.1, z1 + (z2 - z1) * t)
      );
    }
  };
  addFenceSpan(-23.0, 13.8, -5.6, 13.8); // West fence
  addFenceSpan(3.4, 13.8, 16.5, 13.8);  // East fence (gap beyond x=16.5 for flanking route)
  addFenceSpan(-23.0, -6.0, -23.0, 13.8); // West flank fence

  // Security Jersey Cover Barriers
  const jerseyPlacements: [number, number, number][] = [
    [-6.8, 11.4, 0.15],
    [3.2, 11.2, -0.18],
    [4.6, 1.2, 0.3],
    [-4.8, 2.2, -0.25],
    [10.2, 23.8, 0.45],
  ];
  for (let i = 0; i < jerseyPlacements.length; i++) {
    const [bx, bz, rot] = jerseyPlacements[i];
    bunkerTrimParts.push(makeBox(2.2, 0.92, 0.62, bx, 0.46, bz, rot));
  }

  // Communication Equipment Shed & Lattice Tower (East Ridge x = 13.5, z = -4.5)
  bunkerFloorParts.push(makeBox(6.8, 0.12, 8.6, 13.5, 0.06, -4.4)); // Concrete comm pad
  bunkerSteelParts.push(
    makeBox(3.6, 2.65, 3.2, 13.5, 1.38, -6.5) // Comm shelter cabin
  );
  // 4-leg Steel Lattice Tower (11.5m tall at x = 13.5, z = -1.6)
  const towerLegs: [number, number][] = [
    [-0.85, -0.85],
    [0.85, -0.85],
    [-0.85, 0.85],
    [0.85, 0.85],
  ];
  for (let l = 0; l < towerLegs.length; l++) {
    const [lx, lz] = towerLegs[l];
    bunkerSteelParts.push(
      makeCylinder(0.055, 0.11, 11.2, 6, 13.5 + lx * 0.7, 5.65, -1.6 + lz * 0.7)
    );
  }
  for (let h = 2.0; h <= 10.5; h += 2.1) {
    const w = 1.65 - (h / 12) * 0.65;
    bunkerSteelParts.push(
      makeBox(w, 0.08, 0.08, 13.5, h, -1.6 + w * 0.45),
      makeBox(w, 0.08, 0.08, 13.5, h, -1.6 - w * 0.45),
      makeBox(0.08, 0.08, w, 13.5 + w * 0.45, h, -1.6),
      makeBox(0.08, 0.08, w, 13.5 - w * 0.45, h, -1.6)
    );
  }
  // Tower antenna mast + top beacon cap
  bunkerSteelParts.push(makeCylinder(0.04, 0.06, 2.4, 6, 13.5, 12.2, -1.6));
  bunkerHazardParts.push(makeCylinder(0.12, 0.12, 0.2, 8, 13.5, 13.45, -1.6));

  // Rotating Radar Dish Assembly mounted atop Comm Shelter (x = 13.5, y = 2.75, z = -6.5)
  const radarDishGroup = new THREE.Group();
  radarDishGroup.position.set(13.5, 2.78, -6.5);
  const radarPedestal = new THREE.Mesh(
    makeCylinder(0.18, 0.24, 0.85, 8, 0, 0.42, 0),
    steelMat
  );
  resourceManager.trackGeometry(radarPedestal.geometry);
  trackedGeos.push(radarPedestal.geometry);
  const radarDish = new THREE.Mesh(
    mergeTracked(
      [
        makeCylinder(1.25, 0.35, 0.38, 12, 0, 1.05, 0.12, Math.PI * 0.36, 0, 0),
        makeCylinder(0.06, 0.08, 0.8, 6, 0, 1.25, 0.55, Math.PI * 0.36, 0, 0),
      ],
      resourceManager,
      trackedGeos
    ),
    bunkerTrimMat
  );
  radarDish.castShadow = preset.id === GraphicsPreset.HIGH && preset.shadowsEnabled;
  radarDishGroup.add(radarPedestal, radarDish);
  rootGroup.add(radarDishGroup);

  // 6. Limited Abandoned Military Vehicle Wreck (East LZ road bend x = 17.6, z = 14.2)
  const jeepParts: THREE.BufferGeometry[] = [];
  const jx = 17.6;
  const jz = 14.2;
  const jRot = -0.45;
  jeepParts.push(
    makeBox(1.85, 0.72, 3.85, jx, 0.62, jz, jRot),
    makeBox(1.75, 0.65, 1.65, jx - Math.sin(jRot) * 0.25, 1.25, jz - Math.cos(jRot) * 0.25, jRot),
    makeBox(1.88, 0.14, 1.2, jx, 1.62, jz - 0.15, jRot)
  );
  // Four tilted/resting wheels
  const wheelPts: [number, number][] = [
    [-0.95, 1.2],
    [0.95, 1.2],
    [-0.95, -1.2],
    [0.95, -1.2],
  ];
  const cj = Math.cos(jRot);
  const sj = Math.sin(jRot);
  for (let w = 0; w < wheelPts.length; w++) {
    const [wx, wz] = wheelPts[w];
    bunkerSteelParts.push(
      makeCylinder(0.36, 0.36, 0.26, 10, jx + wx * cj + wz * sj, 0.36, jz - wx * sj + wz * cj, 0, jRot, Math.PI / 2)
    );
  }
  const propGeo = mergeTracked(jeepParts, resourceManager, trackedGeos);
  const propMesh = new THREE.Mesh(propGeo, militaryPropMat);
  propMesh.castShadow = preset.shadowsEnabled;
  propMesh.receiveShadow = true;
  rootGroup.add(propMesh);

  // Commit merged architectural meshes
  const addMerged = (
    parts: THREE.BufferGeometry[],
    mat: THREE.MeshStandardMaterial,
    parent: THREE.Object3D,
    castShadow = false
  ): THREE.Mesh => {
    const geo = mergeTracked(parts, resourceManager, trackedGeos);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = castShadow && preset.shadowsEnabled;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  };

  addMerged(bunkerWallParts, bunkerConcreteMat, rootGroup, true);
  addMerged(bunkerIntWallParts, bunkerInteriorWallMat, rootGroup, true);
  addMerged(bunkerFloorParts, bunkerFloorMat, rootGroup, false);
  addMerged(bunkerTrimParts, bunkerTrimMat, rootGroup, true);
  addMerged(bunkerSteelParts, steelMat, rootGroup, true);
  addMerged(bunkerHazardParts, hazardMat, rootGroup, false);
  addMerged(bunkerDetailParts, steelMat, detailGroup, false);

  // 7. Instanced Conifer Pine Forest (1 trunk mesh + 2 foliage canopy tiers)
  // Carefully avoids narrow road (|x| < 4.5), facility courtyard, bunker, & East LZ pad (13.5, 25.5)
  const treeCoords: [number, number, number][] = [
    // Inner playable treeline framing approach road & flanks (first 18 have colliders)
    [-6.6, 39.5, 1.05],
    [6.2, 38.8, 1.15],
    [-7.8, 33.4, 1.2],
    [5.8, 32.2, 0.95],
    [-6.8, 27.6, 1.1],
    [-8.8, 21.8, 1.25],
    [6.0, 19.2, 1.05],
    [-11.2, 17.5, 1.18],
    [18.8, 19.8, 1.12],
    [20.2, 27.5, 1.22],
    [18.4, 33.4, 1.05],
    [7.2, 32.8, 1.0],
    [-12.5, 7.2, 1.25],
    [-15.8, 1.4, 1.1],
    [18.5, 4.8, 1.18],
    [19.6, -2.5, 1.25],
    [-14.2, -7.8, 1.15],
    [19.2, -10.5, 1.1],
    // Outer deep forest canopy (surrounding valley slopes)
    [-13.5, 41.2, 1.3],
    [-19.5, 37.5, 1.35],
    [-16.2, 30.8, 1.25],
    [-21.5, 26.2, 1.4],
    [-19.2, 19.5, 1.3],
    [-24.5, 16.5, 1.35],
    [-22.0, 9.5, 1.25],
    [-25.8, 3.0, 1.4],
    [-21.5, -3.5, 1.3],
    [-25.0, -11.5, 1.35],
    [-18.5, -16.5, 1.25],
    [11.8, 41.0, 1.2],
    [17.8, 40.2, 1.32],
    [23.5, 35.5, 1.38],
    [25.2, 23.0, 1.3],
    [24.5, 15.2, 1.28],
    [23.8, 8.2, 1.35],
    [24.8, 0.5, 1.4],
    [24.2, -7.2, 1.3],
    [22.8, -15.5, 1.35],
    [-11.5, -24.5, 1.28],
    [11.5, -24.5, 1.25],
    [-29.5, 28.0, 1.45],
    [-29.5, 12.0, 1.4],
    [-29.0, -6.0, 1.45],
    [29.5, 29.0, 1.45],
    [29.5, 11.0, 1.4],
    [29.5, -5.0, 1.42],
    [-4.5, 45.2, 1.2],
    [3.8, 45.0, 1.25],
    [-14.5, 44.5, 1.35],
    [14.2, 44.5, 1.3],
  ];

  const trunkGeo = resourceManager.trackGeometry(new THREE.CylinderGeometry(0.18, 0.28, 3.2, 7));
  trunkGeo.translate(0, 1.6, 0);
  trackedGeos.push(trunkGeo);

  const lowerConeGeo = resourceManager.trackGeometry(new THREE.ConeGeometry(1.75, 3.6, 7));
  lowerConeGeo.translate(0, 3.9, 0);
  trackedGeos.push(lowerConeGeo);

  const upperConeGeo = resourceManager.trackGeometry(new THREE.ConeGeometry(1.25, 3.0, 7));
  upperConeGeo.translate(0, 6.0, 0);
  trackedGeos.push(upperConeGeo);

  const treeTrunkMesh = new THREE.InstancedMesh(trunkGeo, trunkMat, treeCoords.length);
  const treeLowerCanopyMesh = new THREE.InstancedMesh(lowerConeGeo, pineNeedleMat, treeCoords.length);
  const treeUpperCanopyMesh = new THREE.InstancedMesh(upperConeGeo, pineNeedleMat, treeCoords.length);

  const dummy = new THREE.Object3D();
  const tint = new THREE.Color();
  for (let i = 0; i < treeCoords.length; i++) {
    const [tx, tz, sc] = treeCoords[i];
    dummy.position.set(tx, 0, tz);
    dummy.rotation.set(0, (i * 1.17) % (Math.PI * 2), 0);
    dummy.scale.set(sc, sc * (0.94 + (i % 3) * 0.08), sc);
    dummy.updateMatrix();
    treeTrunkMesh.setMatrixAt(i, dummy.matrix);
    treeLowerCanopyMesh.setMatrixAt(i, dummy.matrix);
    treeUpperCanopyMesh.setMatrixAt(i, dummy.matrix);

    const shade = 0.84 + (i % 5) * 0.06;
    tint.setRGB(shade * 0.9, shade, shade * 0.88);
    treeLowerCanopyMesh.setColorAt(i, tint);
    treeUpperCanopyMesh.setColorAt(i, tint);
  }
  treeTrunkMesh.instanceMatrix.needsUpdate = true;
  treeLowerCanopyMesh.instanceMatrix.needsUpdate = true;
  treeUpperCanopyMesh.instanceMatrix.needsUpdate = true;
  if (treeLowerCanopyMesh.instanceColor) treeLowerCanopyMesh.instanceColor.needsUpdate = true;
  if (treeUpperCanopyMesh.instanceColor) treeUpperCanopyMesh.instanceColor.needsUpdate = true;
  treeTrunkMesh.computeBoundingSphere();
  treeLowerCanopyMesh.computeBoundingSphere();
  treeUpperCanopyMesh.computeBoundingSphere();
  rootGroup.add(treeTrunkMesh, treeLowerCanopyMesh, treeUpperCanopyMesh);

  // 8. Instanced Mountain Boulders
  const boulderCoords: [number, number, number][] = [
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
    [-14.5, 27.5, 1.2],
    [11.2, 36.5, 1.1],
    [-16.8, 12.2, 1.15],
    [21.5, 11.4, 1.2],
    [-18.2, -1.8, 1.1],
    [22.0, -14.0, 1.25],
    [-16.5, -19.5, 1.3],
    [10.2, 19.0, 0.72],
    [-7.4, 30.2, 0.78],
    [6.4, 28.4, 0.68],
    [-12.2, 20.4, 1.05],
    [15.4, 8.8, 0.85],
  ];
  const boulderGeo = resourceManager.trackGeometry(new THREE.DodecahedronGeometry(0.75, 0));
  trackedGeos.push(boulderGeo);
  const boulderInstMesh = new THREE.InstancedMesh(boulderGeo, rockMat, boulderCoords.length);
  for (let i = 0; i < boulderCoords.length; i++) {
    const [rx, rz, sc] = boulderCoords[i];
    dummy.position.set(rx, sc * 0.25, rz);
    dummy.rotation.set(i * 0.3, i * 0.9, i * 0.2);
    dummy.scale.set(sc * 1.15, sc * 0.72, sc);
    dummy.updateMatrix();
    boulderInstMesh.setMatrixAt(i, dummy.matrix);
  }
  boulderInstMesh.instanceMatrix.needsUpdate = true;
  boulderInstMesh.computeBoundingSphere();
  boulderInstMesh.receiveShadow = true;
  rootGroup.add(boulderInstMesh);

  // 9. Instanced Military Crates (matching CollisionWorld colliders)
  const cratePlacements: [number, number, number, boolean][] = [
    [-7.2, 9.2, 0.2, false],
    [6.4, 8.4, -0.15, false],
    [10.8, -1.8, 0.1, false],
    [11.2, -3.1, 0.45, false],
    [-4.8, -1.8, 0.12, false],
    [3.8, -19.2, 0.08, true],
    [-4.2, -19.4, -0.1, true],
    [10.6, 28.2, 0.28, false],
    [-1.6, 9.6, 0.05, false],
    [8.4, 5.2, -0.3, false],
  ];
  const crateGeo = resourceManager.trackGeometry(new THREE.BoxGeometry(1.3, 0.86, 0.92));
  trackedGeos.push(crateGeo);
  const cratesMesh = new THREE.InstancedMesh(crateGeo, militaryPropMat, cratePlacements.length);
  for (let i = 0; i < cratePlacements.length; i++) {
    const [cx, cz, rot, isInt] = cratePlacements[i];
    dummy.position.set(cx, (isInt ? floorY : 0.03) + 0.43, cz);
    dummy.rotation.set(0, rot, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    cratesMesh.setMatrixAt(i, dummy.matrix);
  }
  cratesMesh.instanceMatrix.needsUpdate = true;
  cratesMesh.computeBoundingSphere();
  cratesMesh.receiveShadow = true;
  rootGroup.add(cratesMesh);

  scene.add(rootGroup);

  const handles: MountainBaseHandles = {
    rootGroup,
    roofGroup,
    detailGroup,
    radarDishGroup,
    treeTrunkMesh,
    treeLowerCanopyMesh,
    treeUpperCanopyMesh,
    rockMesh: boulderInstMesh,
    cratesMesh,
    pbrMaterials,
    bumpBindings,
    update: (dt: number) => {
      radarDishGroup.rotation.y = (radarDishGroup.rotation.y + dt * 0.48) % (Math.PI * 2);
    },
    dispose: (targetScene, rm) => {
      targetScene.remove(rootGroup);
      for (let i = 0; i < trackedGeos.length; i++) {
        rm.disposeGeometry(trackedGeos[i]);
      }
      for (let i = 0; i < pbrMaterials.length; i++) {
        rm.disposeMaterial(pbrMaterials[i]);
      }
    },
  };

  applyMountainBasePreset(handles, preset);
  return handles;
}

export function applyMountainBasePreset(
  handles: MountainBaseHandles,
  preset: GraphicsPresetConfig
): void {
  handles.detailGroup.visible = preset.showAccentProps;

  const allowBump = preset.id !== GraphicsPreset.LOW;
  for (let i = 0; i < handles.bumpBindings.length; i++) {
    const b = handles.bumpBindings[i];
    const targetBump = allowBump ? b.texture : null;
    if (b.material.bumpMap !== targetBump) {
      b.material.bumpMap = targetBump;
      b.material.bumpScale = b.scale;
      b.material.needsUpdate = true;
    }
  }

  const isLow = preset.id === GraphicsPreset.LOW;
  const isMed = preset.id === GraphicsPreset.MEDIUM;

  const treeCount = isLow ? 28 : isMed ? 40 : handles.treeTrunkMesh.instanceMatrix.count;
  handles.treeTrunkMesh.count = treeCount;
  handles.treeLowerCanopyMesh.count = treeCount;
  handles.treeUpperCanopyMesh.count = treeCount;

  handles.rockMesh.count = isLow ? 14 : isMed ? 20 : handles.rockMesh.instanceMatrix.count;
  handles.cratesMesh.count = isLow ? 6 : isMed ? 8 : handles.cratesMesh.instanceMatrix.count;

  const castDynamicShadow = preset.id === GraphicsPreset.HIGH && preset.shadowsEnabled;
  handles.cratesMesh.castShadow = castDynamicShadow;
  handles.treeTrunkMesh.castShadow = castDynamicShadow;
  handles.treeLowerCanopyMesh.castShadow = castDynamicShadow;
}
