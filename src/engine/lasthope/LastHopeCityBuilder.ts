import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { LoadedFoundationAssets } from '../AssetLoader';
import { BumpMaterialBinding } from '../compound/CompoundMaterials';
import { ResourceManager } from '../ResourceManager';
import { GraphicsPreset, GraphicsPresetConfig } from '../types';

export interface LastHopeCityHandles {
  rootGroup: THREE.Group;
  roofGroup: THREE.Group;
  detailGroup: THREE.Group;
  barriersMesh: THREE.InstancedMesh;
  cratesMesh: THREE.InstancedMesh;
  rubbleMesh: THREE.InstancedMesh;
  shrubMesh: THREE.InstancedMesh;
  pbrMaterials: THREE.MeshStandardMaterial[];
  bumpBindings: BumpMaterialBinding[];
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
          makeBox(0.12, jambH, thickness + 0.07, j1x, baseY + op.bottomY + jambH / 2, j1z, angleY),
          makeBox(0.12, jambH, thickness + 0.07, j2x, baseY + op.bottomY + jambH / 2, j2z, angleY),
          makeBox(opSpan + 0.12, 0.13, thickness + 0.09, wx, baseY + op.topY + 0.04, wz, angleY)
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
 * Builds the Mission 4 ('OPERATION LAST HOPE') abandoned urban rescue district:
 * - South Open Helicopter Landing Ground (x: -16..16, z: 44..62)
 * - Patrol Avenue & Damaged Structures (z: 20..42)
 * - Two Enterable Abandoned Residential Buildings & Narrow Alleyways (z: -8..+14)
 * - Fortified Civilian Holding Compound & Rear Clinic Room (x: -15..-1, z: -34..-18)
 * - East Evacuation Street & Open Extraction Pad (x: +24, z: -28)
 * Strictly optimized for 2GB RAM Android using merged geometry & 4 InstancedMesh pools.
 */
export function buildLastHopeCityEnvironment(
  scene: THREE.Scene,
  assets: LoadedFoundationAssets,
  resourceManager: ResourceManager,
  preset: GraphicsPresetConfig
): LastHopeCityHandles {
  const envIntensity = preset.environmentReflections ? preset.environmentIntensity : 0;
  const allowBump = preset.id !== GraphicsPreset.LOW;

  const trackedGeos: THREE.BufferGeometry[] = [];
  const pbrMaterials: THREE.MeshStandardMaterial[] = [];
  const bumpBindings: BumpMaterialBinding[] = [];

  const regMat = (mat: THREE.MeshStandardMaterial): THREE.MeshStandardMaterial => {
    resourceManager.trackMaterial(mat);
    pbrMaterials.push(mat);
    return mat;
  };

  // Materials sharing pre-loaded foundation textures (zero new external assets)
  const groundMat = regMat(
    new THREE.MeshStandardMaterial({
      color: 0x7a7669,
      map: assets.courtyardGroundTexture,
      roughness: 0.96,
      metalness: 0.0,
      envMapIntensity: envIntensity,
    })
  );

  const streetAsphaltMat = regMat(
    new THREE.MeshStandardMaterial({
      color: 0x5c6064,
      map: assets.asphaltRoadTexture,
      bumpMap: allowBump ? assets.asphaltRoadTexture : null,
      bumpScale: 0.015,
      roughness: 0.9,
      metalness: 0.04,
      envMapIntensity: envIntensity,
    })
  );
  bumpBindings.push({
    material: streetAsphaltMat,
    texture: assets.asphaltRoadTexture,
    scale: 0.015,
  });

  const stuccoWallMat = regMat(
    new THREE.MeshStandardMaterial({
      color: 0xc2b7a3, // Sun-bleached war-torn residential plaster
      map: assets.exteriorConcreteTexture,
      bumpMap: allowBump ? assets.exteriorConcreteTexture : null,
      bumpScale: 0.02,
      roughness: 0.9,
      metalness: 0.03,
      envMapIntensity: envIntensity,
    })
  );
  bumpBindings.push({
    material: stuccoWallMat,
    texture: assets.exteriorConcreteTexture,
    scale: 0.02,
  });

  const brickConcreteMat = regMat(
    new THREE.MeshStandardMaterial({
      color: 0x9b8676, // Weathered terracotta/concrete holding compound & ruins
      map: assets.interiorWallTexture,
      bumpMap: allowBump ? assets.interiorWallTexture : null,
      bumpScale: 0.018,
      roughness: 0.92,
      metalness: 0.03,
      envMapIntensity: envIntensity,
    })
  );
  bumpBindings.push({
    material: brickConcreteMat,
    texture: assets.interiorWallTexture,
    scale: 0.018,
  });

  const interiorFloorMat = regMat(
    new THREE.MeshStandardMaterial({
      color: 0xa29d93,
      map: assets.interiorFloorTexture,
      roughness: 0.88,
      metalness: 0.04,
      envMapIntensity: envIntensity,
    })
  );

  const trimDarkMat = regMat(
    new THREE.MeshStandardMaterial({
      color: 0x626669,
      map: assets.concreteTrimTexture,
      roughness: 0.85,
      metalness: 0.08,
      envMapIntensity: envIntensity,
    })
  );

  const roofConcreteMat = regMat(
    new THREE.MeshStandardMaterial({
      color: 0x777671,
      map: assets.roofSurfaceTexture,
      roughness: 0.92,
      metalness: 0.04,
      envMapIntensity: envIntensity,
    })
  );

  const rustedSteelMat = regMat(
    new THREE.MeshStandardMaterial({
      color: 0x56483e,
      map: assets.metalPanelTexture,
      roughness: 0.72,
      metalness: 0.45,
      envMapIntensity: envIntensity,
    })
  );

  const helipadPaintMat = regMat(
    new THREE.MeshStandardMaterial({
      color: 0xd1b254,
      roughness: 0.85,
      metalness: 0.02,
      envMapIntensity: envIntensity,
    })
  );

  const crateMat = regMat(
    new THREE.MeshStandardMaterial({
      color: 0x666d50,
      map: assets.concreteTrimTexture,
      roughness: 0.78,
      metalness: 0.14,
      envMapIntensity: envIntensity,
    })
  );

  const shrubMat = regMat(
    new THREE.MeshStandardMaterial({
      color: 0x586646,
      map: assets.foliageTexture,
      roughness: 0.92,
      metalness: 0.0,
      envMapIntensity: envIntensity,
    })
  );

  const rootGroup = new THREE.Group();
  rootGroup.name = 'LastHopeCityEnvironmentRoot';

  const roofGroup = new THREE.Group();
  roofGroup.name = 'LastHopeRoofGroup';

  const detailGroup = new THREE.Group();
  detailGroup.name = 'LastHopeDetailGroup';

  // 1. Ground Terrain + Asphalt Street Network + Helipad Aprons
  const groundGeo = new THREE.PlaneGeometry(176, 176);
  groundGeo.rotateX(-Math.PI / 2);
  resourceManager.trackGeometry(groundGeo);
  trackedGeos.push(groundGeo);
  const groundMesh = new THREE.Mesh(groundGeo, groundMat);
  groundMesh.position.set(4, 0, 8);
  groundMesh.receiveShadow = true;
  rootGroup.add(groundMesh);

  const roadParts: THREE.BufferGeometry[] = [
    // South Landing Zone concrete apron
    makeBox(26, 0.04, 20, 0, 0.02, 54),
    // Main North-South Avenue (z: -16 .. +44)
    makeBox(9.2, 0.04, 62, 0, 0.02, 13),
    // North Cross Street connecting Residential & Holding Courtyard (z: -15)
    makeBox(36, 0.04, 7.2, -2, 0.02, -14.5),
    // East Evacuation Corridor (x: 0..24, z: -28)
    makeBox(26, 0.04, 7.6, 12, 0.02, -28),
    // East Extraction Pad
    makeBox(16, 0.05, 16, 24, 0.025, -28),
  ];
  const roadMesh = new THREE.Mesh(
    mergeTracked(roadParts, resourceManager, trackedGeos),
    streetAsphaltMat
  );
  roadMesh.receiveShadow = true;
  rootGroup.add(roadMesh);

  // Helipad 'H' markings at both South Insertion LZ (0, 54) and East Extraction LZ (24, -28)
  const paintParts: THREE.BufferGeometry[] = [
    // Insertion LZ H + perimeter bars
    makeBox(0.35, 0.02, 4.2, -1.35, 0.045, 54),
    makeBox(0.35, 0.02, 4.2, 1.35, 0.045, 54),
    makeBox(2.8, 0.02, 0.4, 0, 0.045, 54),
    makeBox(9.6, 0.02, 0.25, 0, 0.045, 59.0),
    makeBox(9.6, 0.02, 0.25, 0, 0.045, 49.0),
    makeBox(0.25, 0.02, 9.6, -4.8, 0.045, 54.0),
    makeBox(0.25, 0.02, 9.6, 4.8, 0.045, 54.0),
    // Extraction LZ H + perimeter bars
    makeBox(0.35, 0.02, 4.0, 22.7, 0.055, -28),
    makeBox(0.35, 0.02, 4.0, 25.3, 0.055, -28),
    makeBox(2.6, 0.02, 0.4, 24.0, 0.055, -28),
  ];
  const paintMesh = new THREE.Mesh(
    mergeTracked(paintParts, resourceManager, trackedGeos),
    helipadPaintMat
  );
  paintMesh.receiveShadow = true;
  rootGroup.add(paintMesh);

  // 2. Merged Residential, Damaged Watchhouse & Civilian Holding Buildings
  const stuccoParts: THREE.BufferGeometry[] = [];
  const brickParts: THREE.BufferGeometry[] = [];
  const trimParts: THREE.BufferGeometry[] = [];
  const floorParts: THREE.BufferGeometry[] = [];
  const roofParts: THREE.BufferGeometry[] = [];
  const metalParts: THREE.BufferGeometry[] = [];

  const floorY = 0.16;
  const resH = 3.35;

  // 2A. Damaged West Watchhouse (x: -12.5..-6.5, z: 27..33)
  floorParts.push(makeBox(6.2, floorY, 6.2, -9.5, floorY / 2, 30));
  appendWall(brickParts, trimParts, -6.5, 27, -6.5, 33, floorY, 3.0, 0.28, [
    { offset: 3.0, width: 1.8, bottomY: 0, topY: 2.35 },
  ]);
  appendWall(brickParts, trimParts, -12.5, 27, -6.5, 27, floorY, 3.0, 0.28, [
    { offset: 3.0, width: 1.6, bottomY: 0.95, topY: 2.15 },
  ]);
  appendWall(brickParts, trimParts, -12.5, 33, -6.5, 33, floorY, 2.75, 0.28, [
    { offset: 4.3, width: 1.6, bottomY: 0, topY: 2.25 },
  ]);
  appendWall(brickParts, trimParts, -12.5, 27, -12.5, 33, floorY, 3.0, 0.28, []);
  roofParts.push(makeBox(6.4, 0.26, 6.4, -9.5, floorY + 3.0 + 0.13, 30));

  // 2B. Damaged East Garage Ruin (x: +6.5..+12.5, z: 23..29)
  floorParts.push(makeBox(6.2, floorY, 6.2, 9.5, floorY / 2, 26));
  appendWall(brickParts, trimParts, 6.5, 23, 6.5, 29, floorY, 3.0, 0.28, [
    { offset: 3.0, width: 2.0, bottomY: 0, topY: 2.4 },
  ]);
  appendWall(brickParts, trimParts, 6.5, 23, 12.5, 23, floorY, 2.9, 0.28, [
    { offset: 3.0, width: 1.7, bottomY: 0.95, topY: 2.15 },
  ]);
  appendWall(brickParts, trimParts, 6.5, 29, 12.5, 29, floorY, 2.8, 0.28, []);
  appendWall(brickParts, trimParts, 12.5, 23, 12.5, 29, floorY, 3.0, 0.28, [
    { offset: 3.0, width: 1.6, bottomY: 0, topY: 2.3 },
  ]);
  roofParts.push(makeBox(6.4, 0.24, 6.4, 9.5, floorY + 3.0 + 0.12, 26));

  // 2C. West Abandoned Residential Apartment (x: -17.5..-4.5, z: -6.0..+11.0)
  floorParts.push(makeBox(13.2, floorY, 17.2, -11.0, floorY / 2, 2.5));
  // East street wall (x = -4.5, length 17, door at z=1.5..3.5 -> offset 8.5)
  appendWall(stuccoParts, trimParts, -4.5, -6.0, -4.5, 11.0, floorY, resH, 0.3, [
    { offset: 3.2, width: 2.0, bottomY: 0.95, topY: 2.25 },
    { offset: 8.5, width: 2.0, bottomY: 0, topY: 2.45 },
    { offset: 13.8, width: 2.0, bottomY: 0.95, topY: 2.25 },
  ]);
  // South wall (z = 11.0, door at x=-12.5..-10.5 -> offset 6.0)
  appendWall(stuccoParts, trimParts, -17.5, 11.0, -4.5, 11.0, floorY, resH, 0.3, [
    { offset: 6.0, width: 2.0, bottomY: 0, topY: 2.45 },
  ]);
  // North wall (z = -6.0, door at x=-12.0..-10.0 -> offset 6.5)
  appendWall(stuccoParts, trimParts, -17.5, -6.0, -4.5, -6.0, floorY, resH, 0.3, [
    { offset: 6.5, width: 2.0, bottomY: 0, topY: 2.45 },
  ]);
  // West wall (x = -17.5)
  appendWall(stuccoParts, trimParts, -17.5, -6.0, -17.5, 11.0, floorY, resH, 0.3, [
    { offset: 5.0, width: 1.8, bottomY: 1.0, topY: 2.2 },
    { offset: 12.0, width: 1.8, bottomY: 1.0, topY: 2.2 },
  ]);
  // Interior partition dividing rooms (z = 2.5, x: -17.5..-8.5)
  appendWall(stuccoParts, trimParts, -17.5, 2.5, -8.5, 2.5, floorY, resH, 0.24, []);
  roofParts.push(
    makeBox(13.5, 0.32, 17.5, -11.0, floorY + resH + 0.16, 2.5),
    makeBox(13.6, 0.4, 0.25, -11.0, floorY + resH + 0.45, 11.15),
    makeBox(13.6, 0.4, 0.25, -11.0, floorY + resH + 0.45, -6.15)
  );

  // 2D. East Abandoned Residential Apartment (x: +4.5..+17.5, z: -6.0..+11.0)
  floorParts.push(makeBox(13.2, floorY, 17.2, 11.0, floorY / 2, 2.5));
  // West street wall (x = 4.5)
  appendWall(stuccoParts, trimParts, 4.5, -6.0, 4.5, 11.0, floorY, resH, 0.3, [
    { offset: 3.2, width: 2.0, bottomY: 0.95, topY: 2.25 },
    { offset: 8.5, width: 2.0, bottomY: 0, topY: 2.45 },
    { offset: 13.8, width: 2.0, bottomY: 0.95, topY: 2.25 },
  ]);
  // South wall (z = 11.0, door at x=10..12 -> offset 6.5)
  appendWall(stuccoParts, trimParts, 4.5, 11.0, 17.5, 11.0, floorY, resH, 0.3, [
    { offset: 6.5, width: 2.0, bottomY: 0, topY: 2.45 },
  ]);
  // North wall (z = -6.0, door at x=10..12 -> offset 6.5)
  appendWall(stuccoParts, trimParts, 4.5, -6.0, 17.5, -6.0, floorY, resH, 0.3, [
    { offset: 6.5, width: 2.0, bottomY: 0, topY: 2.45 },
  ]);
  // East wall (x = 17.5)
  appendWall(stuccoParts, trimParts, 17.5, -6.0, 17.5, 11.0, floorY, resH, 0.3, [
    { offset: 5.0, width: 1.8, bottomY: 1.0, topY: 2.2 },
    { offset: 12.0, width: 1.8, bottomY: 1.0, topY: 2.2 },
  ]);
  // Interior partition (z = 2.5, x: 8.5..17.5)
  appendWall(stuccoParts, trimParts, 8.5, 2.5, 17.5, 2.5, floorY, resH, 0.24, []);
  roofParts.push(
    makeBox(13.5, 0.32, 17.5, 11.0, floorY + resH + 0.16, 2.5),
    makeBox(13.6, 0.4, 0.25, 11.0, floorY + resH + 0.45, 11.15),
    makeBox(13.6, 0.4, 0.25, 11.0, floorY + resH + 0.45, -6.15)
  );

  // 2E. Civilian Holding Compound Safehouse (x: -15.0..-1.0, z: -34.0..-18.0)
  const holdH = 3.45;
  floorParts.push(makeBox(14.2, floorY, 16.2, -8.0, floorY / 2, -26.0));
  // South courtyard entrance wall (z = -18.0, wide doorway x: -9.2..-6.8 -> offset 7.0)
  appendWall(brickParts, trimParts, -15.0, -18.0, -1.0, -18.0, floorY, holdH, 0.32, [
    { offset: 7.0, width: 2.4, bottomY: 0, topY: 2.55 },
    { offset: 2.8, width: 1.6, bottomY: 1.05, topY: 2.15 },
    { offset: 11.2, width: 1.6, bottomY: 1.05, topY: 2.15 },
  ]);
  // East evacuation exit wall (x = -1.0, doorway z: -28.0..-25.6 -> offset 7.2)
  appendWall(brickParts, trimParts, -1.0, -34.0, -1.0, -18.0, floorY, holdH, 0.32, [
    { offset: 7.2, width: 2.4, bottomY: 0, topY: 2.55 },
  ]);
  // West & North perimeter walls
  appendWall(brickParts, trimParts, -15.0, -34.0, -15.0, -18.0, floorY, holdH, 0.32, [
    { offset: 8.0, width: 1.8, bottomY: 1.1, topY: 2.1 },
  ]);
  appendWall(brickParts, trimParts, -15.0, -34.0, -1.0, -34.0, floorY, holdH, 0.32, [
    { offset: 7.0, width: 1.8, bottomY: 1.1, topY: 2.1 },
  ]);
  // Interior partition dividing Main Hall from Rear Civilian Hiding Room (x = -7.5, z: -34.0..-24.5)
  appendWall(stuccoParts, trimParts, -7.5, -34.0, -7.5, -24.5, floorY, holdH, 0.24, []);
  roofParts.push(
    makeBox(14.5, 0.34, 16.5, -8.0, floorY + holdH + 0.17, -26.0),
    makeBox(14.6, 0.42, 0.25, -8.0, floorY + holdH + 0.48, -17.85),
    makeBox(14.6, 0.42, 0.25, -8.0, floorY + holdH + 0.48, -34.15)
  );

  // 2F. Urban Low Boundary Courtyard Walls, Evacuation Street Ruin Fronts & Damaged Wreck
  // Low concrete street divider walls along Residential & Holding yards
  trimParts.push(
    makeBox(4.6, 1.15, 0.38, -2.5, 0.58, 12.0),
    makeBox(4.6, 1.15, 0.38, 2.5, 0.58, -7.0),
    // East Extraction Avenue flanking walls
    makeBox(12.0, 2.5, 0.45, 9.5, 1.25, -22.2),
    makeBox(12.0, 2.5, 0.45, 9.5, 1.25, -33.8),
    // Perimeter battlezone containment walls (keeps street corridor authentic)
    makeBox(1.2, 3.2, 114, -36.0, 1.6, 7.0),
    makeBox(1.2, 3.2, 114, 36.0, 1.6, 7.0),
    makeBox(73.2, 3.2, 1.2, 0.0, 1.6, -50.0),
    makeBox(73.2, 3.2, 1.2, 0.0, 1.6, 64.0)
  );

  // Static Damaged Military Truck Shell blocking middle Patrol Avenue (1.4, 0, 29.2)
  metalParts.push(
    makeBox(2.25, 0.95, 5.1, 1.4, 0.62, 29.2, -0.32),
    makeBox(2.1, 0.85, 1.85, 1.9, 1.48, 27.9, -0.32),
    makeCylinder(0.42, 0.42, 2.35, 10, 0.85, 0.42, 27.6, 0, -0.32, Math.PI / 2),
    makeCylinder(0.42, 0.42, 2.35, 10, 1.95, 0.42, 30.8, 0, -0.32, Math.PI / 2)
  );

  // Distant City Ruin Skyline Silhouettes outside perimeter (gives deep war-torn city feel, 1 merged draw call!)
  const skylinePositions: [number, number, number, number, number][] = [
    [-46, -24, 10, 12, 12],
    [-46, 8, 11, 15, 14],
    [-45, 38, 10, 10, 12],
    [46, -12, 11, 14, 14],
    [46, 24, 10, 11, 12],
    [45, 48, 10, 9, 12],
    [-22, -60, 14, 16, 10],
    [4, -61, 16, 13, 10],
    [28, -59, 14, 15, 10],
    [-24, 74, 14, 11, 10],
    [24, 74, 14, 12, 10],
  ];
  for (let i = 0; i < skylinePositions.length; i++) {
    const [sx, sz, w, h, d] = skylinePositions[i];
    stuccoParts.push(makeBox(w, h, d, sx, h / 2, sz));
  }

  const stuccoMesh = new THREE.Mesh(
    mergeTracked(stuccoParts, resourceManager, trackedGeos),
    stuccoWallMat
  );
  stuccoMesh.castShadow = preset.shadowsEnabled;
  stuccoMesh.receiveShadow = true;
  rootGroup.add(stuccoMesh);

  const brickMesh = new THREE.Mesh(
    mergeTracked(brickParts, resourceManager, trackedGeos),
    brickConcreteMat
  );
  brickMesh.castShadow = preset.shadowsEnabled;
  brickMesh.receiveShadow = true;
  rootGroup.add(brickMesh);

  const trimMesh = new THREE.Mesh(
    mergeTracked(trimParts, resourceManager, trackedGeos),
    trimDarkMat
  );
  trimMesh.castShadow = preset.shadowsEnabled;
  trimMesh.receiveShadow = true;
  rootGroup.add(trimMesh);

  const floorMesh = new THREE.Mesh(
    mergeTracked(floorParts, resourceManager, trackedGeos),
    interiorFloorMat
  );
  floorMesh.receiveShadow = true;
  rootGroup.add(floorMesh);

  const metalMesh = new THREE.Mesh(
    mergeTracked(metalParts, resourceManager, trackedGeos),
    rustedSteelMat
  );
  metalMesh.castShadow = preset.shadowsEnabled;
  metalMesh.receiveShadow = true;
  rootGroup.add(metalMesh);

  const roofMesh = new THREE.Mesh(
    mergeTracked(roofParts, resourceManager, trackedGeos),
    roofConcreteMat
  );
  roofMesh.castShadow = preset.shadowsEnabled;
  roofMesh.receiveShadow = true;
  roofGroup.add(roofMesh);
  rootGroup.add(roofGroup);

  // 3. Instanced Concrete / Sandbag Barriers across all 5 tactical sectors
  const barrierPlacements: [number, number, number][] = [
    // Sector 1: LZ perimeter sandbags/jersey blocks
    [-5.5, 42.5, 0.12],
    [5.5, 42.5, -0.12],
    [-11.5, 45.0, 0.45],
    [11.5, 45.0, -0.45],
    // Sector 2: Patrol street cover
    [-2.5, 22.0, -0.18],
    [4.4, 34.0, 0.25],
    // Sector 3: Residential alley & plaza cover
    [-1.4, 6.2, 0.22],
    [1.8, -1.8, -0.15],
    [1.6, -9.0, 0.1],
    // Sector 4: Holding compound sandbag positions
    [-11.2, -13.5, 0.08],
    [-3.8, -13.5, -0.08],
    // Sector 5: East extraction approach & LZ perimeter
    [7.2, -26.5, 0.25],
    [15.8, -30.2, -0.2],
    [19.2, -23.5, 0.4],
    [26.2, -22.2, -0.35],
    [28.5, -33.2, 0.3],
  ];
  const barrierGeo = new THREE.BoxGeometry(2.3, 0.96, 0.68);
  resourceManager.trackGeometry(barrierGeo);
  trackedGeos.push(barrierGeo);
  const barriersMesh = new THREE.InstancedMesh(
    barrierGeo,
    trimDarkMat,
    barrierPlacements.length
  );
  barriersMesh.castShadow = preset.shadowsEnabled;
  barriersMesh.receiveShadow = true;
  const dummy = new THREE.Object3D();
  for (let i = 0; i < barrierPlacements.length; i++) {
    const [bx, bz, rot] = barrierPlacements[i];
    dummy.position.set(bx, 0.48, bz);
    dummy.rotation.set(0, rot, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    barriersMesh.setMatrixAt(i, dummy.matrix);
  }
  barriersMesh.instanceMatrix.needsUpdate = true;
  rootGroup.add(barriersMesh);

  // 4. Instanced Supply Crates (interior & street cover)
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
  const crateGeo = new THREE.BoxGeometry(1.28, 0.88, 0.92);
  resourceManager.trackGeometry(crateGeo);
  trackedGeos.push(crateGeo);
  const cratesMesh = new THREE.InstancedMesh(crateGeo, crateMat, cratePlacements.length);
  cratesMesh.castShadow = preset.shadowsEnabled;
  cratesMesh.receiveShadow = true;
  for (let i = 0; i < cratePlacements.length; i++) {
    const [cx, cz, rot, isInt] = cratePlacements[i];
    dummy.position.set(cx, (isInt ? floorY : 0) + 0.44, cz);
    dummy.rotation.set(0, rot, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    cratesMesh.setMatrixAt(i, dummy.matrix);
  }
  cratesMesh.instanceMatrix.needsUpdate = true;
  rootGroup.add(cratesMesh);

  // 5. Instanced Urban Rubble Chunks & Dry Shrubs (scaled cleanly per graphics preset)
  const rubblePlacements: [number, number, number][] = [
    [-6.2, 34.2, 0.9],
    [5.8, 30.8, 1.0],
    [-4.1, 18.2, 0.85],
    [4.2, 14.5, 0.95],
    [-19.5, 12.2, 1.1],
    [19.5, -4.5, 1.05],
    [-15.8, -11.2, 0.9],
    [4.2, -16.8, 1.0],
    [16.2, -24.0, 0.85],
    [29.2, -24.5, 1.1],
  ];
  const rubbleGeo = new THREE.DodecahedronGeometry(0.55, 0);
  resourceManager.trackGeometry(rubbleGeo);
  trackedGeos.push(rubbleGeo);
  const rubbleMesh = new THREE.InstancedMesh(
    rubbleGeo,
    trimDarkMat,
    rubblePlacements.length
  );
  rubbleMesh.receiveShadow = true;
  for (let i = 0; i < rubblePlacements.length; i++) {
    const [rx, rz, sc] = rubblePlacements[i];
    dummy.position.set(rx, 0.24 * sc, rz);
    dummy.rotation.set(i * 0.6, i * 1.1, 0);
    dummy.scale.set(sc * 1.25, sc * 0.55, sc);
    dummy.updateMatrix();
    rubbleMesh.setMatrixAt(i, dummy.matrix);
  }
  rubbleMesh.instanceMatrix.needsUpdate = true;
  detailGroup.add(rubbleMesh);

  const shrubPlacements: [number, number, number][] = [
    [-14.8, 52.0, 1.1],
    [15.2, 50.5, 1.0],
    [-18.5, 36.0, 1.2],
    [18.2, 34.5, 1.1],
    [-21.2, 2.0, 1.15],
    [21.4, 3.5, 1.05],
    [-18.5, -24.0, 1.1],
    [30.5, -34.5, 1.2],
  ];
  const shrubGeo = new THREE.DodecahedronGeometry(0.68, 0);
  resourceManager.trackGeometry(shrubGeo);
  trackedGeos.push(shrubGeo);
  const shrubMesh = new THREE.InstancedMesh(
    shrubGeo,
    shrubMat,
    shrubPlacements.length
  );
  shrubMesh.receiveShadow = true;
  for (let i = 0; i < shrubPlacements.length; i++) {
    const [sx, sz, sc] = shrubPlacements[i];
    dummy.position.set(sx, 0.38 * sc, sz);
    dummy.rotation.set(0, i * 0.9, 0);
    dummy.scale.set(sc * 1.15, sc * 0.78, sc * 1.15);
    dummy.updateMatrix();
    shrubMesh.setMatrixAt(i, dummy.matrix);
  }
  shrubMesh.instanceMatrix.needsUpdate = true;
  detailGroup.add(shrubMesh);

  rootGroup.add(detailGroup);
  scene.add(rootGroup);

  const handles: LastHopeCityHandles = {
    rootGroup,
    roofGroup,
    detailGroup,
    barriersMesh,
    cratesMesh,
    rubbleMesh,
    shrubMesh,
    pbrMaterials,
    bumpBindings,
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

  applyLastHopeCityPreset(handles, preset);
  return handles;
}

export function applyLastHopeCityPreset(
  handles: LastHopeCityHandles,
  preset: GraphicsPresetConfig
): void {
  handles.detailGroup.visible = preset.showAccentProps;

  const allowBump = preset.id !== GraphicsPreset.LOW;
  for (let i = 0; i < handles.bumpBindings.length; i++) {
    const b = handles.bumpBindings[i];
    const tgt = allowBump ? b.texture : null;
    if (b.material.bumpMap !== tgt) {
      b.material.bumpMap = tgt;
      b.material.bumpScale = b.scale;
    }
  }

  const ratio =
    preset.id === GraphicsPreset.HIGH
      ? 1.0
      : preset.id === GraphicsPreset.MEDIUM
        ? 0.75
        : 0.45;
  handles.rubbleMesh.count = Math.max(
    4,
    Math.floor(handles.rubbleMesh.instanceMatrix.count * ratio)
  );
  handles.shrubMesh.count = Math.max(
    3,
    Math.floor(handles.shrubMesh.instanceMatrix.count * ratio)
  );

  handles.barriersMesh.castShadow = preset.shadowsEnabled;
  handles.cratesMesh.castShadow = preset.shadowsEnabled;
}
