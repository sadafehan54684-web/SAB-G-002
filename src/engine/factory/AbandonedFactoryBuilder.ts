import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { LoadedFoundationAssets } from '../AssetLoader';
import { BumpMaterialBinding } from '../compound/CompoundMaterials';
import { ResourceManager } from '../ResourceManager';
import { GraphicsPreset, GraphicsPresetConfig } from '../types';

export interface AbandonedFactoryHandles {
  rootGroup: THREE.Group;
  roofGroup: THREE.Group;
  detailGroup: THREE.Group;
  rubbleMesh: THREE.InstancedMesh;
  dryGrassMesh: THREE.InstancedMesh;
  cratesMesh: THREE.InstancedMesh;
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

function makeGlassShard(
  width: number,
  height: number,
  px: number,
  py: number,
  pz: number,
  rotY: number,
  flip = false
): THREE.BufferGeometry {
  const geo = new THREE.BufferGeometry();
  const hw = width * 0.5;
  const hh = height * 0.5;
  // Jagged triangular shard
  const verts = flip
    ? new Float32Array([
        hw, hh, 0,
        -hw * 0.35, hh, 0,
        hw, -hh * 0.7, 0,
        hw, -hh * 0.7, 0,
        -hw * 0.35, hh, 0,
        hw * 0.25, 0.05, 0,
      ])
    : new Float32Array([
        -hw, -hh, 0,
        hw * 0.55, -hh, 0,
        -hw, hh * 0.65, 0,
        -hw, hh * 0.65, 0,
        hw * 0.55, -hh, 0,
        -hw * 0.15, -0.02, 0,
      ]);
  geo.setAttribute('position', new THREE.BufferAttribute(verts, 3));
  geo.computeVertexNormals();
  if (rotY !== 0) geo.rotateY(rotY);
  geo.translate(px, py, pz);
  return geo;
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

interface FactoryOpening {
  offset: number;
  width: number;
  bottomY: number;
  topY: number;
  kind: 'window' | 'door' | 'breach';
}

function appendFactoryWall(
  wallParts: THREE.BufferGeometry[],
  trimParts: THREE.BufferGeometry[],
  steelParts: THREE.BufferGeometry[],
  glassParts: THREE.BufferGeometry[],
  startX: number,
  startZ: number,
  endX: number,
  endZ: number,
  baseY: number,
  wallHeight: number,
  thickness: number,
  openings: FactoryOpening[]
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
        makeBox(segLen, wallHeight, thickness, wx, baseY + wallHeight / 2, wz, angleY)
      );
    }

    const opSpan = opEnd - opStart;
    if (opSpan > 0.05) {
      const centerAlong = opStart + opSpan / 2;
      const [wx, wz] = toWorld(centerAlong);

      if (op.bottomY > 0.02) {
        wallParts.push(
          makeBox(opSpan, op.bottomY, thickness, wx, baseY + op.bottomY / 2, wz, angleY)
        );
      }

      const headerH = wallHeight - op.topY;
      if (headerH > 0.02) {
        wallParts.push(
          makeBox(
            opSpan,
            headerH,
            thickness,
            wx,
            baseY + op.topY + headerH / 2,
            wz,
            angleY
          )
        );
      }

      const opH = op.topY - op.bottomY;
      if (op.kind === 'window') {
        trimParts.push(
          makeBox(
            opSpan + 0.14,
            0.09,
            thickness + 0.08,
            wx,
            baseY + op.bottomY + 0.02,
            wz,
            angleY
          )
        );
        // Rusted industrial window mullions + broken glass shards (openings remain shot-through)
        const [lx, lz] = toWorld(opStart + 0.04);
        const [rx, rz] = toWorld(opEnd - 0.04);
        steelParts.push(
          makeBox(opSpan, 0.05, 0.1, wx, baseY + op.bottomY + 0.07, wz, angleY),
          makeBox(opSpan, 0.05, 0.1, wx, baseY + op.topY - 0.03, wz, angleY),
          makeBox(0.05, opH, 0.1, lx, baseY + op.bottomY + opH / 2, lz, angleY),
          makeBox(0.05, opH, 0.1, rx, baseY + op.bottomY + opH / 2, rz, angleY),
          makeBox(0.04, opH - 0.06, 0.06, wx, baseY + op.bottomY + opH / 2, wz, angleY),
          makeBox(opSpan - 0.08, 0.04, 0.06, wx, baseY + op.bottomY + opH * 0.52, wz, angleY)
        );
        const [sx1, sz1] = toWorld(opStart + opSpan * 0.28);
        const [sx2, sz2] = toWorld(opStart + opSpan * 0.74);
        glassParts.push(
          makeGlassShard(opSpan * 0.36, opH * 0.42, sx1, baseY + op.bottomY + opH * 0.25, sz1, angleY, false),
          makeGlassShard(opSpan * 0.34, opH * 0.38, sx2, baseY + op.topY - opH * 0.24, sz2, angleY, true)
        );
      } else if (op.kind === 'door') {
        const [lx, lz] = toWorld(opStart + 0.06);
        const [rx, rz] = toWorld(opEnd - 0.06);
        steelParts.push(
          makeBox(0.11, opH, thickness + 0.06, lx, baseY + opH / 2, lz, angleY),
          makeBox(0.11, opH, thickness + 0.06, rx, baseY + opH / 2, rz, angleY),
          makeBox(opSpan + 0.6, 0.14, thickness + 0.12, wx, baseY + op.topY + 0.04, wz, angleY)
        );
      } else if (op.kind === 'breach') {
        // Jagged broken concrete blocks & exposed rebar along breach sides
        const [lx, lz] = toWorld(opStart + 0.1);
        const [rx, rz] = toWorld(opEnd - 0.1);
        trimParts.push(
          makeBox(0.32, 0.55, thickness + 0.08, lx, baseY + 0.35, lz, angleY + 0.14),
          makeBox(0.28, 0.6, thickness + 0.08, rx, baseY + 0.4, rz, angleY - 0.18),
          makeBox(0.45, 0.32, thickness + 0.06, wx - 0.35, baseY + op.topY - 0.08, wz, angleY + 0.08)
        );
        steelParts.push(
          makeBox(0.45, 0.03, 0.03, lx + 0.15, baseY + 1.45, lz, angleY + 0.18),
          makeBox(0.38, 0.03, 0.03, rx - 0.12, baseY + 1.85, rz, angleY - 0.22)
        );
      }
    }

    cursor = Math.max(cursor, opEnd);
  }

  if (length - cursor > 0.02) {
    const segLen = length - cursor;
    const [wx, wz] = toWorld(cursor + segLen / 2);
    wallParts.push(
      makeBox(segLen, wallHeight, thickness, wx, baseY + wallHeight / 2, wz, angleY)
    );
  }
}

function createDryGrassTuftGeometry(): THREE.BufferGeometry {
  const b1 = new THREE.PlaneGeometry(0.46, 0.44);
  b1.translate(0, 0.22, 0);
  const b2 = new THREE.PlaneGeometry(0.44, 0.38);
  b2.rotateY(Math.PI / 3);
  b2.rotateZ(0.14);
  b2.translate(0.05, 0.19, 0.03);
  const b3 = new THREE.PlaneGeometry(0.42, 0.36);
  b3.rotateY(-Math.PI / 3);
  b3.rotateZ(-0.14);
  b3.translate(-0.04, 0.18, -0.02);

  const nonIdx = [b1.toNonIndexed(), b2.toNonIndexed(), b3.toNonIndexed()];
  b1.dispose();
  b2.dispose();
  b3.dispose();
  const merged = mergeGeometries(nonIdx, false);
  for (let i = 0; i < nonIdx.length; i++) nonIdx[i].dispose();
  return merged ?? new THREE.PlaneGeometry(0.4, 0.4);
}

function createRubbleChunkGeometry(): THREE.BufferGeometry {
  const c1 = new THREE.DodecahedronGeometry(0.34, 0);
  c1.scale(1.35, 0.58, 1.05);
  c1.translate(0, 0.16, 0);
  const c2 = new THREE.BoxGeometry(0.46, 0.14, 0.38);
  c2.rotateY(0.5);
  c2.rotateX(0.12);
  c2.translate(0.18, 0.08, 0.12);

  const nonIdx = [c1.toNonIndexed(), c2.toNonIndexed()];
  c1.dispose();
  c2.dispose();
  const merged = mergeGeometries(nonIdx, false);
  for (let i = 0; i < nonIdx.length; i++) nonIdx[i].dispose();
  return merged ?? new THREE.BoxGeometry(0.4, 0.2, 0.4);
}

/**
 * Builds two static visibly damaged abandoned vehicles (zero physics/driving):
 * 1) Utility Van/Pickup near factory entrance (-5.4, 0, 9.2, rotY: 0.42)
 * 2) Heavy Industrial/Military Cargo Truck near factory yard (8.8, 0, 16.5, rotY: -0.58)
 */
function buildDamagedVehicles(
  rootGroup: THREE.Group,
  mats: {
    vehicleBody1: THREE.MeshStandardMaterial;
    vehicleBody2: THREE.MeshStandardMaterial;
    rustedSteel: THREE.MeshStandardMaterial;
    darkIron: THREE.MeshStandardMaterial;
    rubberTire: THREE.MeshStandardMaterial;
    brokenGlass: THREE.MeshStandardMaterial;
  },
  resourceManager: ResourceManager,
  trackedGeos: THREE.BufferGeometry[]
): void {
  // === VEHICLE 1: Damaged Utility Van/Pickup near Factory Entrance ===
  const v1 = new THREE.Group();
  v1.name = 'AbandonedDamagedVan';
  v1.position.set(-5.4, 0, 9.2);
  v1.rotation.set(0.03, 0.42, -0.045); // Tilted on damaged front-left suspension

  const v1Body: THREE.BufferGeometry[] = [
    // Cab shell + dented hood + roof
    makeBox(1.86, 0.72, 1.48, 0, 0.74, -0.78),
    makeBox(1.82, 0.52, 1.15, 0, 0.64, -1.96, 0, 0.08, -0.05), // Crumpled slanted hood
    makeBox(1.78, 0.14, 1.38, 0, 1.72, -0.78, 0, -0.02, 0.03), // Cab roof
    // Windshield A-pillars
    makeBox(0.11, 0.66, 0.12, -0.84, 1.4, -1.42, 0, -0.22, 0),
    makeBox(0.11, 0.66, 0.12, 0.84, 1.4, -1.42, 0, -0.22, 0),
    makeBox(0.11, 0.64, 0.12, -0.84, 1.38, -0.14),
    makeBox(0.11, 0.64, 0.12, 0.84, 1.38, -0.14),
    // Rear cargo box sides (slightly buckled)
    makeBox(1.88, 0.78, 2.15, 0, 0.78, 1.02),
    // Crooked ajar driver door
    makeBox(0.09, 0.92, 0.98, -1.16, 0.86, -0.74, -0.52, 0, 0.04),
  ];

  const v1Rust: THREE.BufferGeometry[] = [
    makeBox(1.88, 0.22, 1.1, 0.02, 0.45, -1.98, 0.03, 0.12, -0.06), // Rusted front fender patch
    makeBox(0.65, 0.34, 1.4, -0.64, 1.05, 1.15, 0, 0, -0.06), // Rust panel on rear bed
    makeBox(1.9, 0.14, 0.2, 0, 1.22, 2.04, 0, 0.08, 0.04), // Bent rear tailgate top
  ];

  const v1Iron: THREE.BufferGeometry[] = [
    makeBox(1.62, 0.22, 4.15, 0, 0.36, -0.2), // Chassis frame
    makeBox(1.92, 0.24, 0.26, -0.04, 0.42, -2.54, 0.09, 0, -0.05), // Bent front bumper
    makeBox(1.36, 0.36, 0.14, 0, 0.72, -2.52, 0.04, 0.08, 0), // Smashed radiator grille
    makeBox(1.9, 0.2, 0.22, 0, 0.42, 2.12, -0.05, 0, 0.03), // Rear bumper
  ];

  const v1Tires: THREE.BufferGeometry[] = [
    makeCylinder(0.37, 0.37, 0.26, 10, -0.92, 0.31, -1.62, 0, 0, Math.PI / 2), // Flat front-left tire
    makeCylinder(0.39, 0.39, 0.26, 10, 0.92, 0.39, -1.62, 0, 0, Math.PI / 2),
    makeCylinder(0.39, 0.39, 0.26, 10, -0.92, 0.39, 1.28, 0, 0, Math.PI / 2),
    makeCylinder(0.39, 0.39, 0.26, 10, 0.92, 0.39, 1.28, 0, 0, Math.PI / 2),
  ];

  const v1Glass: THREE.BufferGeometry[] = [
    makeGlassShard(0.7, 0.42, -0.45, 1.3, -1.42, 0, false),
    makeGlassShard(0.65, 0.38, 0.48, 1.5, -1.4, 0, true),
    makeGlassShard(0.55, 0.35, 0.88, 1.32, -0.78, Math.PI / 2, false),
  ];

  const v1Meshes = [
    new THREE.Mesh(mergeTracked(v1Body, resourceManager, trackedGeos), mats.vehicleBody1),
    new THREE.Mesh(mergeTracked(v1Rust, resourceManager, trackedGeos), mats.rustedSteel),
    new THREE.Mesh(mergeTracked(v1Iron, resourceManager, trackedGeos), mats.darkIron),
    new THREE.Mesh(mergeTracked(v1Tires, resourceManager, trackedGeos), mats.rubberTire),
    new THREE.Mesh(mergeTracked(v1Glass, resourceManager, trackedGeos), mats.brokenGlass),
  ];
  for (let i = 0; i < v1Meshes.length; i++) {
    v1Meshes[i].castShadow = i < 4;
    v1Meshes[i].receiveShadow = true;
    v1.add(v1Meshes[i]);
  }
  rootGroup.add(v1);

  // === VEHICLE 2: Damaged Military/Industrial Cargo Truck near Factory Yard ===
  const v2 = new THREE.Group();
  v2.name = 'AbandonedCargoTruck';
  v2.position.set(8.8, 0, 16.5);
  v2.rotation.set(-0.02, -0.58, 0.035);

  const v2Body: THREE.BufferGeometry[] = [
    // Heavy truck cab & hood
    makeBox(2.08, 0.92, 1.56, 0, 1.02, -1.1),
    makeBox(1.96, 0.68, 1.12, 0, 0.88, -2.35, 0, 0.05, 0.03), // Dented engine hood
    makeBox(2.02, 0.14, 1.48, 0, 2.08, -1.1, 0, 0.02, -0.02), // Cab roof
    // Cab window pillars
    makeBox(0.12, 0.68, 0.12, -0.94, 1.76, -1.78, 0, -0.12, 0),
    makeBox(0.12, 0.68, 0.12, 0.94, 1.76, -1.78, 0, -0.12, 0),
    makeBox(0.12, 0.68, 0.12, -0.94, 1.76, -0.4, 0, 0, 0),
    makeBox(0.12, 0.68, 0.12, 0.94, 1.76, -0.4, 0, 0, 0),
    // Rear flatbed cargo deck & damaged sidewalls
    makeBox(2.16, 0.22, 2.85, 0, 0.86, 1.15),
    makeBox(0.14, 0.72, 2.8, -1.01, 1.32, 1.15, 0, 0, 0.08),
    makeBox(0.14, 0.72, 2.8, 1.01, 1.3, 1.15, 0, 0, -0.12), // Sagged right cargo wall
    makeBox(2.06, 0.62, 0.14, 0, 1.24, 2.5, 0, 0.18, 0), // Tilted rear tailgate
  ];

  const v2Rust: THREE.BufferGeometry[] = [
    makeBox(2.02, 0.25, 0.85, 0, 0.68, -2.4, -0.03, 0.08, 0.04),
    makeBox(0.9, 0.36, 1.4, 0.45, 1.38, 1.2, 0, 0.04, -0.1),
    // Fallen rusted cargo hoop arches on truck bed
    makeBox(2.06, 0.09, 0.09, 0, 1.98, 0.3, 0, 0, 0.08),
    makeBox(2.06, 0.09, 0.09, 0, 1.88, 1.55, 0.06, 0, -0.14),
  ];

  const v2Iron: THREE.BufferGeometry[] = [
    makeBox(1.82, 0.28, 5.1, 0, 0.56, 0.0), // Heavy chassis rails
    makeBox(2.14, 0.28, 0.28, 0.04, 0.52, -2.92, -0.08, 0, 0.04), // Heavy bent bumper
    makeBox(1.48, 0.46, 0.16, 0, 0.92, -2.88, 0, 0.05, 0), // Crushed front grille
    // Exhaust stack behind cab
    makeCylinder(0.07, 0.07, 1.6, 7, -0.92, 1.68, -0.3, 0, 0, -0.07),
  ];

  const v2Tires: THREE.BufferGeometry[] = [
    makeCylinder(0.47, 0.47, 0.32, 10, -1.0, 0.47, -2.02, 0, 0, Math.PI / 2),
    makeCylinder(0.47, 0.47, 0.32, 10, 1.0, 0.47, -2.02, 0, 0, Math.PI / 2),
    makeCylinder(0.47, 0.47, 0.32, 10, -1.0, 0.47, 1.35, 0, 0, Math.PI / 2),
    makeCylinder(0.43, 0.43, 0.32, 10, 1.0, 0.39, 1.35, 0, 0, Math.PI / 2), // Flat/sunken rear-right wheel
  ];

  const v2Glass: THREE.BufferGeometry[] = [
    makeGlassShard(0.78, 0.44, -0.5, 1.68, -1.78, 0, false),
    makeGlassShard(0.72, 0.42, 0.52, 1.85, -1.76, 0, true),
    makeGlassShard(0.6, 0.36, -0.96, 1.72, -1.1, Math.PI / 2, true),
  ];

  const v2Meshes = [
    new THREE.Mesh(mergeTracked(v2Body, resourceManager, trackedGeos), mats.vehicleBody2),
    new THREE.Mesh(mergeTracked(v2Rust, resourceManager, trackedGeos), mats.rustedSteel),
    new THREE.Mesh(mergeTracked(v2Iron, resourceManager, trackedGeos), mats.darkIron),
    new THREE.Mesh(mergeTracked(v2Tires, resourceManager, trackedGeos), mats.rubberTire),
    new THREE.Mesh(mergeTracked(v2Glass, resourceManager, trackedGeos), mats.brokenGlass),
  ];
  for (let i = 0; i < v2Meshes.length; i++) {
    v2Meshes[i].castShadow = i < 4;
    v2Meshes[i].receiveShadow = true;
    v2.add(v2Meshes[i]);
  }
  rootGroup.add(v2);
}

/**
 * Builds the Mission 2 Abandoned Industrial Factory 3D Environment:
 * - Large damaged concrete factory building (x: -12..+12, z: -15..+3) with broken windows,
 *   wall breach, rusted ajar cargo doors, steel roof trusses, conveyor & boiler machinery
 * - Factory yard perimeter wall & rusted gate (z = 26) + west industrial shed/silo
 * - Two static visibly damaged vehicles (Van near entrance, Cargo Truck near yard)
 * - Instanced concrete rubble, rusted supply drums/crates, and limited dry grass
 * - Reuses LoadedFoundationAssets textures (~0 extra VRAM) for 2GB RAM Android devices.
 */
export function buildAbandonedFactoryEnvironment(
  scene: THREE.Scene,
  assets: LoadedFoundationAssets,
  resourceManager: ResourceManager,
  preset: GraphicsPresetConfig
): AbandonedFactoryHandles {
  const rootGroup = new THREE.Group();
  rootGroup.name = 'AbandonedFactoryEnvironment';

  const roofGroup = new THREE.Group();
  roofGroup.name = 'FactoryRoof';

  const detailGroup = new THREE.Group();
  detailGroup.name = 'FactoryDetailProps';

  const trackedGeos: THREE.BufferGeometry[] = [];
  const trackedMats: THREE.Material[] = [];

  const envIntensity = preset.environmentReflections ? preset.environmentIntensity : 0;
  const allowBump = preset.id !== GraphicsPreset.LOW;

  const trackMat = <T extends THREE.Material>(m: T): T => {
    resourceManager.trackMaterial(m);
    trackedMats.push(m);
    return m;
  };

  // 1. Lightweight Factory PBR Materials reusing existing AssetLoader CanvasTextures
  const weatheredConcrete = trackMat(
    new THREE.MeshStandardMaterial({
      map: assets.exteriorConcreteTexture,
      bumpMap: allowBump ? assets.exteriorConcreteTexture : null,
      bumpScale: 0.024,
      color: 0xb6afa3,
      roughness: 0.94,
      metalness: 0.02,
      envMapIntensity: envIntensity,
    })
  );

  const crackedTrim = trackMat(
    new THREE.MeshStandardMaterial({
      map: assets.concreteTrimTexture,
      bumpMap: allowBump ? assets.concreteTrimTexture : null,
      bumpScale: 0.016,
      color: 0x949188,
      roughness: 0.91,
      metalness: 0.03,
      envMapIntensity: envIntensity,
    })
  );

  const factoryFloor = trackMat(
    new THREE.MeshStandardMaterial({
      map: assets.interiorFloorTexture,
      bumpMap: allowBump ? assets.interiorFloorTexture : null,
      bumpScale: 0.018,
      color: 0x8f9291,
      roughness: 0.87,
      metalness: 0.08,
      envMapIntensity: envIntensity,
    })
  );

  const rustedSteel = trackMat(
    new THREE.MeshStandardMaterial({
      map: assets.metalPanelTexture,
      bumpMap: allowBump ? assets.metalPanelTexture : null,
      bumpScale: 0.018,
      color: 0x8a5238,
      roughness: 0.8,
      metalness: 0.48,
      envMapIntensity: envIntensity,
    })
  );

  const darkIron = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x2c3136,
      roughness: 0.56,
      metalness: 0.68,
      envMapIntensity: envIntensity,
    })
  );

  const corrugatedRoof = trackMat(
    new THREE.MeshStandardMaterial({
      map: assets.roofSurfaceTexture,
      bumpMap: allowBump ? assets.roofSurfaceTexture : null,
      bumpScale: 0.02,
      color: 0x7b6e61,
      roughness: 0.88,
      metalness: 0.24,
      envMapIntensity: envIntensity,
    })
  );

  const yardAsphalt = trackMat(
    new THREE.MeshStandardMaterial({
      map: assets.asphaltRoadTexture,
      bumpMap: allowBump ? assets.asphaltRoadTexture : null,
      bumpScale: 0.02,
      color: 0xa2a3a0,
      roughness: 0.94,
      metalness: 0.02,
      envMapIntensity: envIntensity,
    })
  );

  const yardDirt = trackMat(
    new THREE.MeshStandardMaterial({
      map: assets.courtyardGroundTexture,
      bumpMap: allowBump ? assets.courtyardGroundTexture : null,
      bumpScale: 0.026,
      color: 0xbcb096,
      roughness: 0.96,
      metalness: 0.0,
      envMapIntensity: envIntensity,
    })
  );

  const brokenGlass = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x67818e,
      roughness: 0.16,
      metalness: 0.5,
      transparent: true,
      opacity: 0.48,
      depthWrite: false,
      side: THREE.DoubleSide,
      envMapIntensity: Math.max(0.35, envIntensity * 1.2),
    })
  );

  const vehicleBody1 = trackMat(
    new THREE.MeshStandardMaterial({
      map: assets.metalPanelTexture,
      bumpMap: allowBump ? assets.metalPanelTexture : null,
      bumpScale: 0.015,
      color: 0x5f685c,
      roughness: 0.74,
      metalness: 0.36,
      envMapIntensity: envIntensity,
    })
  );

  const vehicleBody2 = trackMat(
    new THREE.MeshStandardMaterial({
      map: assets.metalPanelTexture,
      bumpMap: allowBump ? assets.metalPanelTexture : null,
      bumpScale: 0.015,
      color: 0x786752,
      roughness: 0.76,
      metalness: 0.34,
      envMapIntensity: envIntensity,
    })
  );

  const rubberTire = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x1d1f21,
      roughness: 0.92,
      metalness: 0.05,
      envMapIntensity: envIntensity,
    })
  );

  const dryGrass = trackMat(
    new THREE.MeshStandardMaterial({
      map: assets.foliageTexture,
      color: 0xb69e5d,
      roughness: 0.9,
      metalness: 0.0,
      side: THREE.DoubleSide,
      envMapIntensity: envIntensity,
    })
  );

  const hazardPaint = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xc2872a,
      roughness: 0.8,
      metalness: 0.05,
      envMapIntensity: envIntensity,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    })
  );

  // 2. Base Yard Terrain & Cracked Asphalt Aprons
  const terrainGeo = new THREE.PlaneGeometry(220, 220, 1, 1);
  resourceManager.trackGeometry(terrainGeo);
  trackedGeos.push(terrainGeo);
  const terrainMesh = new THREE.Mesh(terrainGeo, yardDirt);
  terrainMesh.rotation.x = -Math.PI / 2;
  terrainMesh.position.set(0, 0, 4);
  terrainMesh.receiveShadow = true;
  rootGroup.add(terrainMesh);

  const asphaltParts: THREE.BufferGeometry[] = [
    // South extraction access road leading to yard gate (z = 26)
    makeBox(7.8, 0.05, 22.0, 0, 0.025, 27.5),
    // Main factory loading yard pad
    makeBox(28.0, 0.05, 19.5, 0, 0.025, 14.5),
    // West warehouse lane
    makeBox(6.8, 0.05, 18.0, -16.5, 0.025, -4.0),
  ];
  const asphaltMesh = new THREE.Mesh(
    mergeTracked(asphaltParts, resourceManager, trackedGeos),
    yardAsphalt
  );
  asphaltMesh.receiveShadow = true;
  rootGroup.add(asphaltMesh);

  // Yellow weathered safety stripes outside cargo doors & gate
  const hazardParts: THREE.BufferGeometry[] = [
    makeBox(5.2, 0.015, 0.22, 0, 0.055, 24.4),
    makeBox(4.8, 0.015, 0.18, 0, 0.055, 5.1),
    makeBox(3.4, 0.015, 0.14, -7.6, 0.17, -2.5),
  ];
  const hazardMesh = new THREE.Mesh(
    mergeTracked(hazardParts, resourceManager, trackedGeos),
    hazardPaint
  );
  hazardMesh.receiveShadow = true;
  rootGroup.add(hazardMesh);

  // 3. Large Abandoned Factory Building (x: -12..+12, z: -15..+3, floorY = 0.16, wallH = 5.4)
  const floorY = 0.16;
  const wallH = 5.4;
  const ceilingY = floorY + wallH; // 5.56
  const extThick = 0.34;

  const factoryFloorGeo = new THREE.BoxGeometry(23.7, 0.04, 17.7);
  resourceManager.trackGeometry(factoryFloorGeo);
  trackedGeos.push(factoryFloorGeo);
  const factoryFloorMesh = new THREE.Mesh(factoryFloorGeo, factoryFloor);
  factoryFloorMesh.position.set(0, 0.14, -6.0);
  factoryFloorMesh.receiveShadow = true;
  rootGroup.add(factoryFloorMesh);

  const extWallParts: THREE.BufferGeometry[] = [];
  const trimParts: THREE.BufferGeometry[] = [
    // Concrete plinth & South/North loading aprons
    makeBox(24.5, 0.16, 18.5, 0, 0.08, -6.0),
    makeBox(6.0, 0.12, 1.9, 0, 0.06, 3.85),
    makeBox(4.4, 0.1, 1.3, 0, 0.05, -15.6),
  ];
  const rustParts: THREE.BufferGeometry[] = [];
  const ironParts: THREE.BufferGeometry[] = [];
  const glassParts: THREE.BufferGeometry[] = [];

  // South Factory Facade (z = +3.0, x: -12..+12, Cargo Entrance x: -2.2..+2.2)
  appendFactoryWall(
    extWallParts,
    trimParts,
    ironParts,
    glassParts,
    -12.0,
    3.0,
    12.0,
    3.0,
    floorY,
    wallH,
    extThick,
    [
      { offset: 3.4, width: 3.2, bottomY: 2.1, topY: 4.2, kind: 'window' },
      { offset: 7.4, width: 2.4, bottomY: 2.1, topY: 4.2, kind: 'window' },
      { offset: 12.0, width: 4.4, bottomY: 0, topY: 3.6, kind: 'door' },
      { offset: 16.6, width: 2.4, bottomY: 2.1, topY: 4.2, kind: 'window' },
      { offset: 20.6, width: 3.2, bottomY: 2.1, topY: 4.2, kind: 'window' },
    ]
  );

  // North Factory Facade (z = -15.0, x: -12..+12, Rear Door x: -1.8..+1.8)
  appendFactoryWall(
    extWallParts,
    trimParts,
    ironParts,
    glassParts,
    -12.0,
    -15.0,
    12.0,
    -15.0,
    floorY,
    wallH,
    extThick,
    [
      { offset: 4.2, width: 3.0, bottomY: 2.2, topY: 4.1, kind: 'window' },
      { offset: 12.0, width: 3.6, bottomY: 0, topY: 3.4, kind: 'door' },
      { offset: 19.8, width: 3.0, bottomY: 2.2, topY: 4.1, kind: 'window' },
    ]
  );

  // West Factory Facade (x = -12.0, z: -15..+3, includes Wall Breach z: -4.5..-2.1)
  appendFactoryWall(
    extWallParts,
    trimParts,
    ironParts,
    glassParts,
    -12.0,
    -15.0,
    -12.0,
    3.0,
    floorY,
    wallH,
    extThick,
    [
      { offset: 3.2, width: 2.8, bottomY: 2.2, topY: 4.1, kind: 'window' },
      { offset: 7.6, width: 2.4, bottomY: 2.2, topY: 4.1, kind: 'window' },
      { offset: 11.7, width: 2.4, bottomY: 0, topY: 2.8, kind: 'breach' },
      { offset: 15.6, width: 2.4, bottomY: 2.2, topY: 4.1, kind: 'window' },
    ]
  );

  // East Factory Facade (x = +12.0, z: -15..+3)
  appendFactoryWall(
    extWallParts,
    trimParts,
    ironParts,
    glassParts,
    12.0,
    -15.0,
    12.0,
    3.0,
    floorY,
    wallH,
    extThick,
    [
      { offset: 3.2, width: 2.8, bottomY: 2.2, topY: 4.1, kind: 'window' },
      { offset: 8.4, width: 2.6, bottomY: 2.2, topY: 4.1, kind: 'window' },
      { offset: 14.2, width: 2.8, bottomY: 2.2, topY: 4.1, kind: 'window' },
    ]
  );

  // Exterior Concrete Pilasters & Damaged Parapet Coping (leaving chipped gap at South-West)
  const pilasters: [number, number][] = [
    [-12.0, 3.0],
    [-6.0, 3.05],
    [6.0, 3.05],
    [12.0, 3.0],
    [-12.0, -6.0],
    [12.0, -6.0],
    [-12.0, -15.0],
    [12.0, -15.0],
  ];
  for (let i = 0; i < pilasters.length; i++) {
    trimParts.push(
      makeBox(0.52, wallH + 0.14, 0.52, pilasters[i][0], floorY + wallH / 2, pilasters[i][1])
    );
  }

  // Rusted Ajar Heavy Metal Cargo Doors (South + North)
  rustParts.push(
    // South cargo left door leaf pushed open outward
    makeBox(2.05, 3.45, 0.11, -2.25, floorY + 1.72, 3.92, 1.18),
    // South cargo right door leaf cracked ajar inward
    makeBox(2.05, 3.45, 0.11, 2.38, floorY + 1.72, 2.22, -1.02),
    // South sliding door overhead rusted track beam
    makeBox(6.8, 0.24, 0.24, 0, floorY + 3.74, 3.26),
    // North rear door crooked open outward
    makeBox(1.85, 3.25, 0.1, -1.85, floorY + 1.62, -15.72, -1.12),
    // Exterior rusted exhaust louver housing on East wall
    makeBox(0.45, 1.45, 1.85, 12.26, floorY + 1.6, -2.0)
  );

  // Structural Interior Steel Columns (x = +-3.2, z = -1.5, -7.5, -13.0)
  const colPositions: [number, number][] = [
    [-3.2, -1.5],
    [3.2, -1.5],
    [-3.2, -7.5],
    [3.2, -7.5],
    [-3.2, -13.0],
    [3.2, -13.0],
  ];
  for (let i = 0; i < colPositions.length; i++) {
    ironParts.push(
      makeBox(0.38, wallH, 0.38, colPositions[i][0], floorY + wallH / 2, colPositions[i][1]),
      makeBox(0.56, 0.16, 0.56, colPositions[i][0], floorY + 0.08, colPositions[i][1])
    );
  }

  // Interior East Wing Rusted Metal Partition (z = -5.5, x: +3.6..+8.4, leaves wide aisles around it)
  rustParts.push(makeBox(4.8, 3.1, 0.24, 6.0, floorY + 1.55, -5.5));
  ironParts.push(
    makeBox(0.14, 3.2, 0.32, 3.62, floorY + 1.6, -5.5),
    makeBox(0.14, 3.2, 0.32, 8.38, floorY + 1.6, -5.5)
  );

  // West Wing Assembly Conveyor & Hydraulic Press Machinery (x: -7.6, z: -6.0, 2.2 x 5.2)
  ironParts.push(
    makeBox(2.15, 0.96, 5.2, -7.6, floorY + 0.48, -6.0),
    makeBox(2.45, 2.85, 0.32, -7.6, floorY + 1.42, -8.35),
    makeBox(2.45, 2.85, 0.32, -7.6, floorY + 1.42, -3.65),
    makeBox(2.45, 0.36, 5.05, -7.6, floorY + 2.75, -6.0)
  );
  rustParts.push(
    makeBox(1.85, 0.22, 4.9, -7.6, floorY + 1.04, -6.0),
    makeBox(1.2, 1.0, 1.25, -7.6, floorY + 1.62, -6.0) // Press ram housing
  );

  // East Wing Industrial Boiler Tanks & Piping (x = 9.8, z = -11.5 & -8.8)
  rustParts.push(
    makeCylinder(0.84, 0.86, 3.05, 10, 9.8, floorY + 1.52, -11.5),
    makeCylinder(0.84, 0.86, 3.05, 10, 9.8, floorY + 1.52, -8.8)
  );
  ironParts.push(
    makeBox(1.9, 0.2, 4.4, 9.8, floorY + 0.1, -10.15),
    makeCylinder(0.14, 0.14, 3.4, 8, 9.8, floorY + 3.25, -10.15, Math.PI / 2),
    makeCylinder(0.12, 0.12, 2.4, 8, 10.9, floorY + 2.2, -10.15, 0, 0, Math.PI / 2)
  );

  // 4. Factory Yard Perimeter Wall (x: -26..+26, z: -22..+26) & Rusted Gate (x: -4.2..+4.2, z = 26)
  const pH = 2.85;
  const pT = 0.36;
  extWallParts.push(
    makeBox(52.36, pH, pT, 0, pH / 2, -22.0), // North wall
    makeBox(pT, pH, 48.36, -26.0, pH / 2, 2.0), // West wall
    makeBox(pT, pH, 48.36, 26.0, pH / 2, 2.0), // East wall
    makeBox(21.8, pH, pT, -15.1, pH / 2, 26.0), // South-West wall
    makeBox(21.8, pH, pT, 15.1, pH / 2, 26.0) // South-East wall
  );
  trimParts.push(
    makeBox(0.74, 3.35, 0.74, -4.35, 1.675, 26.0), // Left gate pier
    makeBox(0.74, 3.35, 0.74, 4.35, 1.675, 26.0), // Right gate pier
    // Damaged coping segments along South wall (broken gap leaves rough concrete)
    makeBox(14.5, 0.14, 0.5, -18.7, pH + 0.07, 26.0),
    makeBox(15.5, 0.14, 0.5, 18.2, pH + 0.07, 26.0)
  );
  rustParts.push(
    // Open crooked rusted yard gate wings
    makeBox(3.7, 2.45, 0.1, -4.1 + Math.cos(1.18) * 1.85, 1.28, 26.0 - Math.sin(1.18) * 1.85, 1.18),
    makeBox(3.7, 2.45, 0.1, 4.1 - Math.cos(1.05) * 1.85, 1.28, 26.0 - Math.sin(1.05) * 1.85, -1.05),
    // Gate warning sign plate
    makeBox(1.5, 0.6, 0.06, -5.8, 1.9, 26.22)
  );

  // 5. West Yard Industrial Shed / Storage Silo Structure (x: -19.5, z: 4.0)
  ironParts.push(
    makeBox(0.24, 3.8, 0.24, -21.8, 1.9, 0.4),
    makeBox(0.24, 3.8, 0.24, -17.2, 1.9, 0.4),
    makeBox(0.24, 3.8, 0.24, -21.8, 1.9, 7.6),
    makeBox(0.24, 3.8, 0.24, -17.2, 1.9, 7.6)
  );
  rustParts.push(
    makeBox(5.2, 0.18, 7.8, -19.5, 3.9, 4.0, 0, 0, 0.08),
    makeCylinder(1.25, 1.25, 3.3, 10, -19.5, 1.65, 4.0)
  );

  // Merge structural meshes into rootGroup
  const addMergedMesh = (
    parts: THREE.BufferGeometry[],
    mat: THREE.Material,
    castShadow = true,
    receiveShadow = true,
    target: THREE.Group = rootGroup
  ) => {
    const mesh = new THREE.Mesh(
      mergeTracked(parts, resourceManager, trackedGeos),
      mat
    );
    mesh.castShadow = castShadow;
    mesh.receiveShadow = receiveShadow;
    target.add(mesh);
    return mesh;
  };

  addMergedMesh(extWallParts, weatheredConcrete, true, true);
  addMergedMesh(trimParts, crackedTrim, true, true);
  addMergedMesh(rustParts, rustedSteel, true, true);
  addMergedMesh(ironParts, darkIron, true, true);
  addMergedMesh(glassParts, brokenGlass, false, false);

  // 6. Roof & Steel Trusses (toggleable via roofGroup)
  const roofDeckParts: THREE.BufferGeometry[] = [
    // West roof bay (with broken skylight gap around z = -6)
    makeBox(12.4, 0.16, 6.6, -6.0, ceilingY + 0.12, 0.0),
    makeBox(12.4, 0.16, 6.8, -6.0, ceilingY + 0.12, -11.9),
    // East roof bay (with skylight gap around z = -6)
    makeBox(12.4, 0.16, 6.6, 6.0, ceilingY + 0.12, 0.0),
    makeBox(12.4, 0.16, 6.8, 6.0, ceilingY + 0.12, -11.9),
    // Center spine roof strip
    makeBox(4.8, 0.16, 5.4, 0, ceilingY + 0.12, -6.0),
  ];
  const roofTrussParts: THREE.BufferGeometry[] = [];
  const trussZs = [-1.5, -5.5, -9.5, -13.5];
  for (let i = 0; i < trussZs.length; i++) {
    roofTrussParts.push(
      makeBox(23.6, 0.24, 0.2, 0, ceilingY - 0.18, trussZs[i]),
      makeBox(23.6, 0.16, 0.16, 0, ceilingY - 0.72, trussZs[i])
    );
  }
  const roofStackParts: THREE.BufferGeometry[] = [
    makeCylinder(0.42, 0.48, 1.9, 8, -7.6, ceilingY + 1.0, -9.5),
    makeCylinder(0.42, 0.48, 1.9, 8, 9.8, ceilingY + 1.0, -11.0),
    makeBox(2.2, 0.75, 1.6, 4.5, ceilingY + 0.48, -2.0),
  ];

  addMergedMesh(roofDeckParts, corrugatedRoof, true, true, roofGroup);
  addMergedMesh(roofTrussParts, darkIron, true, true, roofGroup);
  addMergedMesh(roofStackParts, rustedSteel, true, true, roofGroup);
  rootGroup.add(roofGroup);

  // 7. Two Static Visibly Damaged Vehicles (Entrance Van & Yard Cargo Truck)
  buildDamagedVehicles(
    rootGroup,
    {
      vehicleBody1,
      vehicleBody2,
      rustedSteel,
      darkIron,
      rubberTire,
      brokenGlass,
    },
    resourceManager,
    trackedGeos
  );

  // 8. Interior/Exterior Detail Catwalk Beams & Piping (toggled on MEDIUM/HIGH)
  const detailParts: THREE.BufferGeometry[] = [
    makeBox(2.6, 0.22, 0.22, -7.6, floorY + 2.8, -1.5),
    makeBox(0.24, 2.2, 0.24, -10.8, floorY + 1.1, 1.8),
    makeBox(3.4, 0.2, 0.9, 0.0, floorY + 2.4, -10.5),
  ];
  addMergedMesh(detailParts, rustedSteel, false, true, detailGroup);
  rootGroup.add(detailGroup);

  // 9. Instanced Industrial Rusted Crates/Cover Blocks (matches CollisionWorld & FACTORY_COVER_TEMPLATES)
  const cratePlacements: [number, number, number, boolean][] = [
    [2.6, 12.6, 0.15, false],
    [-11.4, 15.2, -0.22, false],
    [13.4, 10.5, 0.3, false],
    [1.2, -9.4, 0.1, true],
    [-1.4, -2.8, -0.15, true],
    [-14.5, 17.8, 0.4, false],
    [15.2, 20.4, -0.1, false],
    [-15.2, -6.5, 0.2, false],
  ];
  const crateGeo = new THREE.BoxGeometry(1.4, 0.92, 1.0);
  crateGeo.translate(0, 0.46, 0);
  resourceManager.trackGeometry(crateGeo);
  trackedGeos.push(crateGeo);
  const cratesMesh = new THREE.InstancedMesh(
    crateGeo,
    rustedSteel,
    cratePlacements.length
  );
  cratesMesh.castShadow = true;
  cratesMesh.receiveShadow = true;
  const dummy = new THREE.Object3D();
  const tint = new THREE.Color();
  for (let i = 0; i < cratePlacements.length; i++) {
    const [cx, cz, rot, isInt] = cratePlacements[i];
    dummy.position.set(cx, isInt ? floorY : 0.04, cz);
    dummy.rotation.set(0, rot, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    cratesMesh.setMatrixAt(i, dummy.matrix);
    const shade = 0.82 + (i % 3) * 0.09;
    tint.setRGB(shade, shade * 0.94, shade * 0.88);
    cratesMesh.setColorAt(i, tint);
  }
  cratesMesh.instanceMatrix.needsUpdate = true;
  if (cratesMesh.instanceColor) cratesMesh.instanceColor.needsUpdate = true;
  cratesMesh.computeBoundingSphere();
  rootGroup.add(cratesMesh);

  // 10. Instanced Broken Concrete Rubble Clusters (yard & breaches)
  const rubblePlacements: [number, number, number, number][] = [
    [-12.8, -3.3, 1.2, 0.4], // West wall breach rubble
    [-11.1, -3.5, 0.95, 1.7],
    [-13.4, -2.2, 0.85, 2.3],
    [-9.6, 3.8, 1.1, 0.9], // South damaged corner rubble
    [-8.2, 4.1, 0.8, 2.1],
    [-3.6, 11.4, 1.0, 0.3], // Near damaged van
    [5.8, 13.8, 1.05, 1.2], // Yard scatter
    [11.4, 13.2, 0.9, 2.5], // Near damaged cargo truck
    [-1.8, 19.6, 1.15, 0.7], // Yard center cover chunk
    [3.4, 21.8, 0.95, 1.9],
    // Additional rubble on MEDIUM/HIGH
    [-15.8, 10.4, 1.2, 0.8],
    [16.2, 7.6, 1.0, 2.4],
    [-7.2, 22.8, 0.9, 1.1],
    [12.8, 23.0, 1.1, 0.5],
    [14.2, -4.5, 0.95, 1.6],
    [-15.0, -11.5, 1.05, 2.2],
    [6.5, -16.8, 0.9, 0.4],
    [-5.8, -16.6, 1.1, 1.8],
    [18.5, 14.5, 1.0, 2.7],
    [-19.8, 15.2, 0.95, 0.2],
  ];
  const rubbleGeo = createRubbleChunkGeometry();
  resourceManager.trackGeometry(rubbleGeo);
  trackedGeos.push(rubbleGeo);
  const rubbleMesh = new THREE.InstancedMesh(
    rubbleGeo,
    crackedTrim,
    rubblePlacements.length
  );
  rubbleMesh.castShadow = false;
  rubbleMesh.receiveShadow = true;
  for (let i = 0; i < rubblePlacements.length; i++) {
    const [rx, rz, sc, rot] = rubblePlacements[i];
    dummy.position.set(rx, 0.02, rz);
    dummy.rotation.set(0, rot, 0);
    dummy.scale.set(sc, sc, sc);
    dummy.updateMatrix();
    rubbleMesh.setMatrixAt(i, dummy.matrix);
    const shade = 0.8 + (i % 4) * 0.06;
    tint.setRGB(shade, shade * 0.98, shade * 0.93);
    rubbleMesh.setColorAt(i, tint);
  }
  rubbleMesh.instanceMatrix.needsUpdate = true;
  if (rubbleMesh.instanceColor) rubbleMesh.instanceColor.needsUpdate = true;
  rubbleMesh.computeBoundingSphere();
  rootGroup.add(rubbleMesh);

  // 11. Limited Instanced Dry Grass Tufts along cracked yard edges & perimeter walls
  const grassPlacements: [number, number, number, number][] = [
    [-24.2, 24.4, 1.1, 0.3],
    [-21.4, 24.8, 0.9, 1.4],
    [-13.5, 24.6, 1.05, 2.2],
    [11.8, 24.7, 1.0, 0.7],
    [19.2, 24.5, 1.15, 1.9],
    [24.4, 23.6, 0.95, 2.8],
    [-11.2, 4.4, 0.85, 0.5],
    [11.0, 4.3, 0.9, 1.6],
    [-14.6, 8.2, 1.0, 2.4],
    [14.8, 12.8, 0.95, 0.9],
    [-8.6, 28.4, 1.1, 1.2],
    [7.8, 29.2, 1.05, 2.1],
    [-24.0, 6.2, 1.1, 0.6],
    [24.2, 4.5, 1.0, 1.8],
    // Medium/High extras
    [-24.4, -8.5, 1.1, 2.5],
    [24.4, -10.2, 1.0, 0.4],
    [-16.2, -20.4, 1.05, 1.7],
    [15.6, -20.2, 1.1, 2.9],
    [-6.2, -16.8, 0.9, 1.1],
    [5.4, -17.0, 0.95, 2.3],
    [-13.6, -5.8, 0.85, 0.8],
    [-13.4, -0.8, 0.9, 2.0],
    [13.4, 1.8, 0.95, 1.3],
    [13.2, -13.2, 1.0, 2.6],
    [-10.4, 31.8, 1.1, 0.3],
    [10.2, 32.4, 1.0, 1.5],
  ];
  const grassGeo = createDryGrassTuftGeometry();
  resourceManager.trackGeometry(grassGeo);
  trackedGeos.push(grassGeo);
  const dryGrassMesh = new THREE.InstancedMesh(
    grassGeo,
    dryGrass,
    grassPlacements.length
  );
  dryGrassMesh.castShadow = false;
  dryGrassMesh.receiveShadow = true;
  for (let i = 0; i < grassPlacements.length; i++) {
    const [gx, gz, sc, rot] = grassPlacements[i];
    dummy.position.set(gx, 0.02, gz);
    dummy.rotation.set(0, rot, 0);
    dummy.scale.set(sc, sc, sc);
    dummy.updateMatrix();
    dryGrassMesh.setMatrixAt(i, dummy.matrix);
    const shade = 0.86 + (i % 3) * 0.07;
    tint.setRGB(shade * 1.06, shade * 0.98, shade * 0.78);
    dryGrassMesh.setColorAt(i, tint);
  }
  dryGrassMesh.instanceMatrix.needsUpdate = true;
  if (dryGrassMesh.instanceColor) dryGrassMesh.instanceColor.needsUpdate = true;
  dryGrassMesh.computeBoundingSphere();
  rootGroup.add(dryGrassMesh);

  scene.add(rootGroup);

  const handles: AbandonedFactoryHandles = {
    rootGroup,
    roofGroup,
    detailGroup,
    rubbleMesh,
    dryGrassMesh,
    cratesMesh,
    pbrMaterials: [
      weatheredConcrete,
      crackedTrim,
      factoryFloor,
      rustedSteel,
      darkIron,
      corrugatedRoof,
      yardAsphalt,
      yardDirt,
      brokenGlass,
      vehicleBody1,
      vehicleBody2,
      rubberTire,
      dryGrass,
      hazardPaint,
    ],
    bumpBindings: [
      { material: weatheredConcrete, texture: assets.exteriorConcreteTexture, scale: 0.024 },
      { material: crackedTrim, texture: assets.concreteTrimTexture, scale: 0.016 },
      { material: factoryFloor, texture: assets.interiorFloorTexture, scale: 0.018 },
      { material: rustedSteel, texture: assets.metalPanelTexture, scale: 0.018 },
      { material: corrugatedRoof, texture: assets.roofSurfaceTexture, scale: 0.02 },
      { material: yardAsphalt, texture: assets.asphaltRoadTexture, scale: 0.02 },
      { material: yardDirt, texture: assets.courtyardGroundTexture, scale: 0.026 },
      { material: vehicleBody1, texture: assets.metalPanelTexture, scale: 0.015 },
      { material: vehicleBody2, texture: assets.metalPanelTexture, scale: 0.015 },
    ],
    dispose: (targetScene, rm) => {
      targetScene.remove(rootGroup);
      for (let i = 0; i < trackedGeos.length; i++) {
        rm.disposeGeometry(trackedGeos[i]);
      }
      for (let i = 0; i < trackedMats.length; i++) {
        rm.disposeMaterial(trackedMats[i]);
      }
      trackedGeos.length = 0;
      trackedMats.length = 0;
    },
  };

  applyAbandonedFactoryPreset(handles, preset);
  return handles;
}

export function applyAbandonedFactoryPreset(
  handles: AbandonedFactoryHandles,
  preset: GraphicsPresetConfig
): void {
  handles.detailGroup.visible = preset.showAccentProps;
  const allowBump = preset.id !== GraphicsPreset.LOW;
  for (let i = 0; i < handles.bumpBindings.length; i++) {
    const binding = handles.bumpBindings[i];
    const targetBump = allowBump ? binding.texture : null;
    if (binding.material.bumpMap !== targetBump) {
      binding.material.bumpMap = targetBump;
      binding.material.bumpScale = binding.scale;
    }
  }

  const propCastShadow = preset.id === GraphicsPreset.HIGH && preset.shadowsEnabled;
  handles.cratesMesh.castShadow = propCastShadow;

  if (preset.id === GraphicsPreset.LOW) {
    handles.cratesMesh.count = 5;
    handles.rubbleMesh.count = 10;
    handles.dryGrassMesh.count = 14;
  } else if (preset.id === GraphicsPreset.MEDIUM) {
    handles.cratesMesh.count = 7;
    handles.rubbleMesh.count = 16;
    handles.dryGrassMesh.count = 20;
  } else {
    handles.cratesMesh.count = 8;
    handles.rubbleMesh.count = 20;
    handles.dryGrassMesh.count = 26;
  }
}
