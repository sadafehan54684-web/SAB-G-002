import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { ResourceManager } from '../ResourceManager';
import { GraphicsPreset, GraphicsPresetConfig } from '../types';
import { CompoundMaterialSet } from './CompoundMaterials';

export interface CompoundLayoutHandles {
  barriersMesh: THREE.InstancedMesh;
  cratesMesh: THREE.InstancedMesh;
  streetLightPolesMesh: THREE.InstancedMesh;
  streetLightHeadsMesh: THREE.InstancedMesh;
  treeTrunksMesh: THREE.InstancedMesh;
  treeCrownsMesh: THREE.InstancedMesh;
  bushesMesh: THREE.InstancedMesh;
  gratesMesh: THREE.InstancedMesh;
  roadMarkingsMesh: THREE.Mesh;
}

function mergeAndDispose(
  parts: THREE.BufferGeometry[],
  resourceManager: ResourceManager
): THREE.BufferGeometry {
  const merged = mergeGeometries(parts, false);
  for (let i = 0; i < parts.length; i++) {
    parts[i].dispose();
  }
  if (!merged) {
    return resourceManager.trackGeometry(new THREE.BoxGeometry(0.1, 0.1, 0.1));
  }
  return resourceManager.trackGeometry(merged);
}

function makeBox(
  sx: number,
  sy: number,
  sz: number,
  px: number,
  py: number,
  pz: number,
  rotY = 0
): THREE.BoxGeometry {
  const g = new THREE.BoxGeometry(sx, sy, sz);
  if (rotY !== 0) g.rotateY(rotY);
  g.translate(px, py, pz);
  return g;
}

/**
 * Builds a realistic tapered concrete Jersey barrier geometry (not a plain cube).
 */
function createJerseyBarrierGeometry(resourceManager: ResourceManager): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  // Cross section in XY (width 0.64m base, 0.22m top, height 0.88m)
  shape.moveTo(-0.32, 0);
  shape.lineTo(0.32, 0);
  shape.lineTo(0.32, 0.14);
  shape.lineTo(0.16, 0.36);
  shape.lineTo(0.11, 0.88);
  shape.lineTo(-0.11, 0.88);
  shape.lineTo(-0.16, 0.36);
  shape.lineTo(-0.32, 0.14);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 2.3,
    bevelEnabled: false,
    steps: 1,
  });
  // Center along Z and rotate so barrier length aligns along X
  geo.translate(0, 0, -1.15);
  geo.rotateY(Math.PI / 2);
  return resourceManager.trackGeometry(geo);
}

/**
 * Builds a ribbed tactical supply crate geometry (body + corner framing).
 */
function createSupplyCrateGeometry(resourceManager: ResourceManager): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [
    makeBox(1.25, 0.78, 0.85, 0, 0.39, 0),
    makeBox(1.31, 0.12, 0.91, 0, 0.75, 0), // Reinforced lid rim
    makeBox(1.31, 0.1, 0.91, 0, 0.05, 0), // Base skid
    makeBox(0.12, 0.78, 0.9, -0.56, 0.39, 0), // Left rib
    makeBox(0.12, 0.78, 0.9, 0.56, 0.39, 0), // Right rib
  ];
  const merged = mergeGeometries(parts, false);
  for (let i = 0; i < parts.length; i++) parts[i].dispose();
  return resourceManager.trackGeometry(
    merged ?? new THREE.BoxGeometry(1.25, 0.78, 0.85)
  );
}

/**
 * Builds a single merged street-light pole + cantilevered arm geometry.
 */
function createStreetLightPoleGeometry(resourceManager: ResourceManager): THREE.BufferGeometry {
  const pole = new THREE.CylinderGeometry(0.08, 0.13, 5.2, 8);
  pole.translate(0, 2.6, 0);
  const basePlate = new THREE.CylinderGeometry(0.24, 0.28, 0.25, 8);
  basePlate.translate(0, 0.125, 0);
  const arm = new THREE.BoxGeometry(1.25, 0.09, 0.1);
  arm.rotateZ(0.12);
  arm.translate(0.55, 5.15, 0);

  const nonIdx = [pole.toNonIndexed(), basePlate.toNonIndexed(), arm.toNonIndexed()];
  pole.dispose();
  basePlate.dispose();
  arm.dispose();
  const merged = mergeGeometries(nonIdx, false);
  for (let i = 0; i < nonIdx.length; i++) nonIdx[i].dispose();
  return resourceManager.trackGeometry(merged ?? new THREE.BoxGeometry(0.2, 5.0, 0.2));
}

function createTreeCrownGeometry(resourceManager: ResourceManager): THREE.BufferGeometry {
  const lower = new THREE.IcosahedronGeometry(1.35, 1);
  lower.scale(1.05, 0.85, 1.05);
  lower.translate(0, 3.1, 0);

  const upper = new THREE.IcosahedronGeometry(0.95, 1);
  upper.scale(1.0, 0.9, 1.0);
  upper.translate(0.25, 4.1, -0.15);

  const side = new THREE.IcosahedronGeometry(0.8, 1);
  side.translate(-0.55, 3.3, 0.35);

  const parts = [lower, upper, side];
  const merged = mergeGeometries(parts, false);
  for (let i = 0; i < parts.length; i++) parts[i].dispose();
  return resourceManager.trackGeometry(merged ?? new THREE.IcosahedronGeometry(1.2, 1));
}

function createBushGeometry(resourceManager: ResourceManager): THREE.BufferGeometry {
  const c1 = new THREE.IcosahedronGeometry(0.62, 1);
  c1.scale(1.15, 0.72, 1.05);
  c1.translate(0, 0.36, 0);

  const c2 = new THREE.IcosahedronGeometry(0.45, 1);
  c2.scale(1.0, 0.75, 1.0);
  c2.translate(0.45, 0.28, 0.18);

  const c3 = new THREE.IcosahedronGeometry(0.42, 1);
  c3.scale(1.0, 0.75, 1.0);
  c3.translate(-0.42, 0.26, -0.15);

  const parts = [c1, c2, c3];
  const merged = mergeGeometries(parts, false);
  for (let i = 0; i < parts.length; i++) parts[i].dispose();
  return resourceManager.trackGeometry(merged ?? new THREE.IcosahedronGeometry(0.5, 1));
}

export function buildCompoundLayout(
  scene: THREE.Object3D,
  materials: CompoundMaterialSet,
  resourceManager: ResourceManager,
  preset: GraphicsPresetConfig
): CompoundLayoutHandles {
  // 1. Base Compound & Surrounding Terrain Plane (220m x 220m at y=0, 2 triangles)
  const terrainGeo = resourceManager.trackGeometry(new THREE.PlaneGeometry(220, 220, 1, 1));
  const terrainMesh = new THREE.Mesh(terrainGeo, materials.courtyardGround);
  terrainMesh.rotation.x = -Math.PI / 2;
  terrainMesh.position.set(0, 0, 4);
  terrainMesh.receiveShadow = true;
  terrainMesh.castShadow = false;
  scene.add(terrainMesh);

  // 2. Asphalt Roads, Courtyard Motor Apron & Concrete Pathways (Y >= 0.025)
  const asphaltParts: THREE.BufferGeometry[] = [
    // Approach road running south -> north through main gate
    makeBox(6.8, 0.05, 22.0, 0, 0.025, 26.5),
    // Courtyard vehicle apron
    makeBox(25.0, 0.05, 11.0, 0, 0.025, 10.0),
    // West flank service pad
    makeBox(6.0, 0.05, 14.0, -16.0, 0.025, -4.0),
  ];
  const asphaltMesh = new THREE.Mesh(
    mergeAndDispose(asphaltParts, resourceManager),
    materials.asphalt
  );
  asphaltMesh.receiveShadow = true;
  asphaltMesh.castShadow = false;
  scene.add(asphaltMesh);

  // Concrete sidewalks, curbs, drainage channel borders, and rear path
  const walkwayParts: THREE.BufferGeometry[] = [
    // Main front concrete walkway from apron to entrance steps
    makeBox(4.8, 0.06, 2.4, 0, 0.03, 3.4),
    // Sidewalk apron flanking front of building
    makeBox(20.0, 0.06, 1.8, 0, 0.03, 2.1),
    // Curbs bordering courtyard apron
    makeBox(25.4, 0.12, 0.25, 0, 0.06, 15.6),
    makeBox(0.25, 0.12, 11.2, -12.6, 0.06, 10.0),
    makeBox(0.25, 0.12, 11.2, 12.6, 0.06, 10.0),
    // Drainage channel curb border along front apron
    makeBox(18.0, 0.05, 0.7, 0, 0.025, 4.15),
    // Rear exit concrete pathway
    makeBox(3.4, 0.05, 6.8, 0, 0.025, -14.8),
  ];
  const walkwayMesh = new THREE.Mesh(
    mergeAndDispose(walkwayParts, resourceManager),
    materials.concreteTrim
  );
  walkwayMesh.receiveShadow = true;
  walkwayMesh.castShadow = false;
  scene.add(walkwayMesh);

  // Road & Apron Ground Markings (offset Y=0.055 + polygonOffset)
  const whiteMarkingParts: THREE.BufferGeometry[] = [
    // White dashed center lane lines along approach road
    makeBox(0.16, 0.015, 2.8, 0, 0.055, 31.5),
    makeBox(0.16, 0.015, 2.8, 0, 0.055, 25.5),
    makeBox(0.16, 0.015, 2.8, 0, 0.055, 19.2),
    // Crisp white road shoulder lines
    makeBox(0.14, 0.015, 21.6, -3.12, 0.055, 26.5),
    makeBox(0.14, 0.015, 21.6, 3.12, 0.055, 26.5),
  ];
  const whiteMarkingsMesh = new THREE.Mesh(
    mergeAndDispose(whiteMarkingParts, resourceManager),
    materials.whiteMarking
  );
  whiteMarkingsMesh.receiveShadow = true;
  whiteMarkingsMesh.castShadow = false;
  scene.add(whiteMarkingsMesh);

  const markingParts: THREE.BufferGeometry[] = [
    // Courtyard yellow tactical parking/staging bay lines
    makeBox(4.5, 0.015, 0.14, -7.5, 0.055, 7.2),
    makeBox(4.5, 0.015, 0.14, -7.5, 0.055, 12.6),
    makeBox(4.5, 0.015, 0.14, 7.5, 0.055, 7.2),
    makeBox(4.5, 0.015, 0.14, 7.5, 0.055, 12.6),
    // Gate yellow stop stripe
    makeBox(6.0, 0.015, 0.26, 0, 0.055, 21.8),
  ];
  const roadMarkingsMesh = new THREE.Mesh(
    mergeAndDispose(markingParts, resourceManager),
    materials.hazardMarking
  );
  roadMarkingsMesh.receiveShadow = true;
  roadMarkingsMesh.castShadow = false;
  scene.add(roadMarkingsMesh);

  // 3. Compound Concrete Perimeter Walls + Structural Buttress Pilasters + Coping
  const wallH = 2.9;
  const wallT = 0.36;
  const perimWallParts: THREE.BufferGeometry[] = [
    // North wall (x: -24 to +24 at z = -20)
    makeBox(48.36, wallH, wallT, 0, wallH / 2, -20.0),
    // West wall (z: -20 to +24 at x = -24)
    makeBox(wallT, wallH, 44.36, -24.0, wallH / 2, 2.0),
    // East wall (z: -20 to +24 at x = +24)
    makeBox(wallT, wallH, 44.36, 24.0, wallH / 2, 2.0),
    // South-West wall (x: -24 to -3.6 at z = +24)
    makeBox(20.4, wallH, wallT, -13.8, wallH / 2, 24.0),
    // South-East wall (x: +3.6 to +24 at z = +24)
    makeBox(20.4, wallH, wallT, 13.8, wallH / 2, 24.0),
  ];

  // Guard Gatehouse Structure beside main gate (x: -6.2, z: +21.6)
  // Built with real openings/roof canopy (not a single cube)
  const gx = -6.2;
  const gz = 21.8;
  const gh = 2.65;
  perimWallParts.push(
    makeBox(2.8, gh, 0.24, gx, gh / 2, gz - 1.25), // North wall
    makeBox(0.24, gh, 2.6, gx - 1.3, gh / 2, gz), // West wall
    // South wall with window opening
    makeBox(2.8, 1.0, 0.24, gx, 0.5, gz + 1.25),
    makeBox(2.8, 0.65, 0.24, gx, 2.32, gz + 1.25),
    makeBox(0.55, 1.0, 0.24, gx - 1.12, 1.5, gz + 1.25),
    makeBox(0.55, 1.0, 0.24, gx + 1.12, 1.5, gz + 1.25),
    // East wall facing road with observation window
    makeBox(0.24, 1.0, 2.6, gx + 1.3, 0.5, gz),
    makeBox(0.24, 0.65, 2.6, gx + 1.3, 2.32, gz),
    makeBox(0.24, 1.0, 0.6, gx + 1.3, 1.5, gz - 1.0),
    makeBox(0.24, 1.0, 0.6, gx + 1.3, 1.5, gz + 1.0)
  );

  const perimTrimParts: THREE.BufferGeometry[] = [
    // Wall top coping caps
    makeBox(48.6, 0.14, 0.52, 0, wallH + 0.07, -20.0),
    makeBox(0.52, 0.14, 44.6, -24.0, wallH + 0.07, 2.0),
    makeBox(0.52, 0.14, 44.6, 24.0, wallH + 0.07, 2.0),
    makeBox(20.6, 0.14, 0.52, -13.8, wallH + 0.07, 24.0),
    makeBox(20.6, 0.14, 0.52, 13.8, wallH + 0.07, 24.0),
    // Gatehouse foundation plinth & overhanging canopy roof
    makeBox(3.1, 0.14, 2.9, gx, 0.07, gz),
    makeBox(3.8, 0.2, 3.6, gx + 0.25, gh + 0.1, gz),
    // Main Gate concrete piers
    makeBox(0.7, 3.35, 0.7, -3.75, 1.675, 24.0),
    makeBox(0.7, 3.35, 0.7, 3.75, 1.675, 24.0),
  ];

  // Structural buttress pilasters along perimeter walls every 8m
  for (let x = -24; x <= 24; x += 8) {
    perimTrimParts.push(makeBox(0.55, wallH + 0.08, 0.55, x, wallH / 2, -20.0));
    if (Math.abs(x) >= 6) {
      perimTrimParts.push(makeBox(0.55, wallH + 0.08, 0.55, x, wallH / 2, 24.0));
    }
  }
  for (let z = -12; z <= 16; z += 7) {
    perimTrimParts.push(
      makeBox(0.55, wallH + 0.08, 0.55, -24.0, wallH / 2, z),
      makeBox(0.55, wallH + 0.08, 0.55, 24.0, wallH / 2, z)
    );
  }

  const perimWallMesh = new THREE.Mesh(
    mergeAndDispose(perimWallParts, resourceManager),
    materials.exteriorConcrete
  );
  perimWallMesh.castShadow = true;
  perimWallMesh.receiveShadow = true;
  scene.add(perimWallMesh);

  const perimTrimMesh = new THREE.Mesh(
    mergeAndDispose(perimTrimParts, resourceManager),
    materials.concreteTrim
  );
  perimTrimMesh.castShadow = true;
  perimTrimMesh.receiveShadow = true;
  scene.add(perimTrimMesh);

  // Main Entrance Steel Gate Wings (open inward) + Drop-Arm Gate Housing
  const gateSteelParts: THREE.BufferGeometry[] = [
    // Left open gate wing (hinged at x=-3.4, z=24, angled 70 deg inward)
    makeBox(3.1, 2.25, 0.1, -3.4 + Math.cos(1.2) * 1.55, 1.25, 24.0 - Math.sin(1.2) * 1.55, 1.2),
    // Right open gate wing (hinged at x=+3.4, z=24, angled -70 deg inward)
    makeBox(3.1, 2.25, 0.1, 3.4 - Math.cos(1.2) * 1.55, 1.25, 24.0 - Math.sin(1.2) * 1.55, -1.2),
    // Barrier arm pedestal
    makeBox(0.42, 1.05, 0.42, -3.1, 0.525, 22.3),
    // Gatehouse window frame bars
    makeBox(1.5, 0.05, 0.28, gx, 1.02, gz + 1.25),
    makeBox(1.5, 0.05, 0.28, gx, 1.98, gz + 1.25),
    makeBox(0.28, 0.05, 1.4, gx + 1.3, 1.02, gz),
    makeBox(0.28, 0.05, 1.4, gx + 1.3, 1.98, gz),
  ];
  const gateSteelMesh = new THREE.Mesh(
    mergeAndDispose(gateSteelParts, resourceManager),
    materials.darkSteel
  );
  gateSteelMesh.castShadow = true;
  gateSteelMesh.receiveShadow = true;
  scene.add(gateSteelMesh);

  // Raised Barrier Arm (hazard yellow)
  const barrierArmGeo = resourceManager.trackGeometry(new THREE.BoxGeometry(3.8, 0.09, 0.09));
  barrierArmGeo.translate(1.9, 0, 0);
  const barrierArmMesh = new THREE.Mesh(barrierArmGeo, materials.hazardMarking);
  barrierArmMesh.position.set(-3.0, 0.95, 22.3);
  barrierArmMesh.rotation.z = 0.65;
  barrierArmMesh.castShadow = true;
  scene.add(barrierArmMesh);

  // 4. Instanced Drainage Trench Grates (1 draw call)
  const gratePositions: [number, number][] = [
    [-6.4, 4.15],
    [-4.8, 4.15],
    [-3.2, 4.15],
    [3.2, 4.15],
    [4.8, 4.15],
    [6.4, 4.15],
  ];
  const grateGeo = resourceManager.trackGeometry(new THREE.BoxGeometry(1.45, 0.04, 0.52));
  const gratesMesh = new THREE.InstancedMesh(
    grateGeo,
    materials.darkSteel,
    gratePositions.length
  );
  gratesMesh.receiveShadow = true;
  const dummy = new THREE.Object3D();
  for (let i = 0; i < gratePositions.length; i++) {
    dummy.position.set(gratePositions[i][0], 0.045, gratePositions[i][1]);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    gratesMesh.setMatrixAt(i, dummy.matrix);
  }
  gratesMesh.instanceMatrix.needsUpdate = true;
  gratesMesh.computeBoundingSphere();
  scene.add(gratesMesh);

  // 5. Instanced Concrete Jersey Barriers (1 draw call; count adjusted per preset)
  const barrierPlacements: [number, number, number][] = [
    // Essential gate & courtyard cover (first 6 visible on LOW)
    [-2.4, 19.2, 0.25],
    [2.6, 17.5, -0.2],
    [-6.5, 11.2, 0],
    [6.5, 11.2, 0],
    [-9.5, 6.0, 0.4],
    [9.5, 6.0, -0.4],
    // Secondary flank barriers (visible on MEDIUM / HIGH)
    [-14.5, 14.0, Math.PI / 2],
    [14.5, 14.0, Math.PI / 2],
    [-14.5, 3.0, Math.PI / 2],
    [14.5, 3.0, Math.PI / 2],
    [-11.8, -14.5, 0],
    [11.8, -14.5, 0],
  ];
  const jerseyGeo = createJerseyBarrierGeometry(resourceManager);
  const barriersMesh = new THREE.InstancedMesh(
    jerseyGeo,
    materials.concreteTrim,
    barrierPlacements.length
  );
  barriersMesh.castShadow = true;
  barriersMesh.receiveShadow = true;
  const barrierColor = new THREE.Color();
  for (let i = 0; i < barrierPlacements.length; i++) {
    const [bx, bz, rot] = barrierPlacements[i];
    dummy.position.set(bx, 0.05, bz);
    dummy.rotation.set(0, rot, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    barriersMesh.setMatrixAt(i, dummy.matrix);
    const shade = 0.92 + (i % 4) * 0.035;
    barrierColor.setRGB(shade * 1.02, shade, shade * 0.96);
    barriersMesh.setColorAt(i, barrierColor);
  }
  barriersMesh.instanceMatrix.needsUpdate = true;
  if (barriersMesh.instanceColor) barriersMesh.instanceColor.needsUpdate = true;
  barriersMesh.computeBoundingSphere();
  scene.add(barriersMesh);

  // 6. Instanced Military Supply Crates (1 draw call; count adjusted per preset)
  const cratePlacements: [number, number, number][] = [
    // Core courtyard cover clusters (first 4 on LOW)
    [-10.8, 12.2, 0.15],
    [-10.6, 13.3, -0.05],
    [10.8, 12.0, -0.18],
    [10.5, 13.1, 0.1],
    // West flank staging & interior cargo (MEDIUM/HIGH)
    [-15.2, -2.5, 0.05],
    [-15.0, -3.6, 0.25],
    [-16.4, -2.9, 1.5],
    [13.5, 3.2, -0.2],
    // Rear lane & interior storage room props (HIGH)
    [6.4, -9.2, 0.12],
    [-7.4, 0.2, 0.0],
    [14.2, -12.5, 0.35],
    [-14.2, -13.0, -0.2],
  ];
  const crateGeo = createSupplyCrateGeometry(resourceManager);
  const cratesMesh = new THREE.InstancedMesh(
    crateGeo,
    materials.oliveMetal,
    cratePlacements.length
  );
  cratesMesh.castShadow = true;
  cratesMesh.receiveShadow = true;
  for (let i = 0; i < cratePlacements.length; i++) {
    const [cx, cz, rot] = cratePlacements[i];
    const isInterior = Math.abs(cx) < 8.5 && cz > -10.5 && cz < 0.8;
    dummy.position.set(cx, isInterior ? 0.175 : 0.04, cz);
    dummy.rotation.set(0, rot, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    cratesMesh.setMatrixAt(i, dummy.matrix);
    const shade = 0.88 + (i % 3) * 0.07;
    barrierColor.setRGB(shade * 1.03, shade, shade * 0.92);
    cratesMesh.setColorAt(i, barrierColor);
  }
  cratesMesh.instanceMatrix.needsUpdate = true;
  if (cratesMesh.instanceColor) cratesMesh.instanceColor.needsUpdate = true;
  cratesMesh.computeBoundingSphere();
  scene.add(cratesMesh);

  // 7. Instanced Compound Street Lights (poles + emissive lamp heads, 2 draw calls)
  const lightPlacements: [number, number, number][] = [
    [-4.3, 18.0, 0],
    [4.3, 14.0, Math.PI],
    [-12.8, 8.5, 0],
    [12.8, 8.5, Math.PI],
    [-4.3, 27.5, 0],
    [13.0, -14.0, Math.PI],
  ];
  const poleGeo = createStreetLightPoleGeometry(resourceManager);
  const headGeo = resourceManager.trackGeometry(new THREE.BoxGeometry(0.55, 0.12, 0.26));

  const streetLightPolesMesh = new THREE.InstancedMesh(
    poleGeo,
    materials.darkSteel,
    lightPlacements.length
  );
  streetLightPolesMesh.castShadow = true;
  const streetLightHeadsMesh = new THREE.InstancedMesh(
    headGeo,
    materials.emissiveFixture,
    lightPlacements.length
  );

  for (let i = 0; i < lightPlacements.length; i++) {
    const [lx, lz, rot] = lightPlacements[i];
    dummy.position.set(lx, 0, lz);
    dummy.rotation.set(0, rot, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    streetLightPolesMesh.setMatrixAt(i, dummy.matrix);

    const headOffsetX = Math.cos(rot) * 1.05;
    const headOffsetZ = -Math.sin(rot) * 1.05;
    dummy.position.set(lx + headOffsetX, 5.18, lz + headOffsetZ);
    dummy.rotation.set(0, rot, 0);
    dummy.updateMatrix();
    streetLightHeadsMesh.setMatrixAt(i, dummy.matrix);
  }
  streetLightPolesMesh.instanceMatrix.needsUpdate = true;
  streetLightPolesMesh.computeBoundingSphere();
  streetLightHeadsMesh.instanceMatrix.needsUpdate = true;
  streetLightHeadsMesh.computeBoundingSphere();
  scene.add(streetLightPolesMesh, streetLightHeadsMesh);

  // 8. Instanced Vegetation: Perimeter Trees (trunks + crowns) & Courtyard Bushes
  const treePlacements: [number, number, number, number][] = [
    [-19.5, 18.5, 1.0, 0.2],
    [19.5, 18.0, 1.1, 1.4],
    [-20.0, -14.5, 0.95, 2.3],
    [19.5, -14.0, 1.05, 0.8],
    [-27.5, 10.0, 1.15, 1.9],
    [27.5, 6.0, 1.1, 2.9],
  ];
  const trunkGeo = resourceManager.trackGeometry(
    new THREE.CylinderGeometry(0.16, 0.26, 2.6, 6)
  );
  trunkGeo.translate(0, 1.3, 0);
  const crownGeo = createTreeCrownGeometry(resourceManager);

  const treeTrunksMesh = new THREE.InstancedMesh(
    trunkGeo,
    materials.bark,
    treePlacements.length
  );
  treeTrunksMesh.castShadow = true;
  treeTrunksMesh.receiveShadow = true;

  const treeCrownsMesh = new THREE.InstancedMesh(
    crownGeo,
    materials.foliage,
    treePlacements.length
  );
  treeCrownsMesh.castShadow = true;
  treeCrownsMesh.receiveShadow = true;

  const tintColor = new THREE.Color();
  for (let i = 0; i < treePlacements.length; i++) {
    const [tx, tz, sc, rot] = treePlacements[i];
    dummy.position.set(tx, 0, tz);
    dummy.rotation.set(0, rot, 0);
    dummy.scale.set(sc, sc, sc);
    dummy.updateMatrix();
    treeTrunksMesh.setMatrixAt(i, dummy.matrix);
    treeCrownsMesh.setMatrixAt(i, dummy.matrix);
    const shade = 0.88 + (i % 3) * 0.07;
    tintColor.setRGB(shade * 0.94, shade * 1.04, shade * 0.88);
    treeCrownsMesh.setColorAt(i, tintColor);
  }
  treeTrunksMesh.instanceMatrix.needsUpdate = true;
  treeTrunksMesh.computeBoundingSphere();
  treeCrownsMesh.instanceMatrix.needsUpdate = true;
  if (treeCrownsMesh.instanceColor) treeCrownsMesh.instanceColor.needsUpdate = true;
  treeCrownsMesh.computeBoundingSphere();
  scene.add(treeTrunksMesh, treeCrownsMesh);

  // Courtyard Bushes
  const bushPlacements: [number, number, number, number][] = [
    [-17.2, 19.8, 1.0, 0.4],
    [17.2, 19.8, 0.95, 1.8],
    [-11.0, 2.2, 0.85, 0.9],
    [11.0, 2.2, 0.9, 2.2],
    [-19.8, 5.5, 1.1, 1.1],
    [19.8, -4.5, 1.05, 0.3],
    [-17.5, -16.5, 1.0, 2.6],
    [17.5, -16.5, 0.9, 1.4],
  ];
  const bushGeo = createBushGeometry(resourceManager);
  const bushesMesh = new THREE.InstancedMesh(
    bushGeo,
    materials.foliage,
    bushPlacements.length
  );
  bushesMesh.castShadow = false;
  bushesMesh.receiveShadow = true;
  for (let i = 0; i < bushPlacements.length; i++) {
    const [bx, bz, sc, rot] = bushPlacements[i];
    dummy.position.set(bx, 0, bz);
    dummy.rotation.set(0, rot, 0);
    dummy.scale.set(sc, sc, sc);
    dummy.updateMatrix();
    bushesMesh.setMatrixAt(i, dummy.matrix);
    const shade = 0.86 + (i % 4) * 0.06;
    tintColor.setRGB(shade * 0.92, shade * 1.04, shade * 0.86);
    bushesMesh.setColorAt(i, tintColor);
  }
  bushesMesh.instanceMatrix.needsUpdate = true;
  if (bushesMesh.instanceColor) bushesMesh.instanceColor.needsUpdate = true;
  bushesMesh.computeBoundingSphere();
  scene.add(bushesMesh);

  const handles: CompoundLayoutHandles = {
    barriersMesh,
    cratesMesh,
    streetLightPolesMesh,
    streetLightHeadsMesh,
    treeTrunksMesh,
    treeCrownsMesh,
    bushesMesh,
    gratesMesh,
    roadMarkingsMesh,
  };

  applyCompoundPresetCounts(handles, preset.id);
  return handles;
}

export function applyCompoundPresetCounts(
  handles: CompoundLayoutHandles,
  presetId: GraphicsPreset
): void {
  const propCastShadow = presetId === GraphicsPreset.HIGH;
  handles.barriersMesh.castShadow = propCastShadow;
  handles.cratesMesh.castShadow = propCastShadow;
  handles.streetLightPolesMesh.castShadow = propCastShadow;
  handles.treeTrunksMesh.castShadow = propCastShadow;
  handles.treeCrownsMesh.castShadow = propCastShadow;

  if (presetId === GraphicsPreset.LOW) {
    handles.barriersMesh.count = 6;
    handles.cratesMesh.count = 4;
    handles.streetLightPolesMesh.count = 2;
    handles.streetLightHeadsMesh.count = 2;
    handles.treeTrunksMesh.count = 2;
    handles.treeCrownsMesh.count = 2;
    handles.bushesMesh.count = 2;
    handles.gratesMesh.visible = false;
  } else if (presetId === GraphicsPreset.MEDIUM) {
    handles.barriersMesh.count = 10;
    handles.cratesMesh.count = 8;
    handles.streetLightPolesMesh.count = 4;
    handles.streetLightHeadsMesh.count = 4;
    handles.treeTrunksMesh.count = 4;
    handles.treeCrownsMesh.count = 4;
    handles.bushesMesh.count = 5;
    handles.gratesMesh.visible = true;
  } else {
    handles.barriersMesh.count = 12;
    handles.cratesMesh.count = 12;
    handles.streetLightPolesMesh.count = 6;
    handles.streetLightHeadsMesh.count = 6;
    handles.treeTrunksMesh.count = 6;
    handles.treeCrownsMesh.count = 6;
    handles.bushesMesh.count = 8;
    handles.gratesMesh.visible = true;
  }
}
