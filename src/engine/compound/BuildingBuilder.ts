import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { ResourceManager } from '../ResourceManager';
import { CompoundMaterialSet } from './CompoundMaterials';

export interface WallOpening {
  /** Center offset along the wall span from wall start (0 to wallLength) */
  offset: number;
  width: number;
  bottomY: number;
  topY: number;
  kind: 'window' | 'door';
  /** Optional door leaf swing angle in radians for open doorways */
  doorSwingRad?: number;
}

export interface BuildingHandles {
  rootGroup: THREE.Group;
  roofGroup: THREE.Group;
  detailGroup: THREE.Group;
}

function mergeAndDisposeParts(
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
  if (rotY !== 0) {
    g.rotateY(rotY);
  }
  g.translate(px, py, pz);
  return g;
}

/**
 * Generates realistic 3D wall geometry with true wall thickness, piers,
 * spandrels, headers, recessed sills, frames, mullions, and open door leaves.
 */
function appendArchitecturalWall(
  wallParts: THREE.BufferGeometry[],
  trimParts: THREE.BufferGeometry[],
  steelParts: THREE.BufferGeometry[],
  glassParts: THREE.BufferGeometry[] | null,
  startX: number,
  startZ: number,
  endX: number,
  endZ: number,
  baseY: number,
  wallHeight: number,
  thickness: number,
  isExterior: boolean,
  openings: WallOpening[]
): void {
  const dx = endX - startX;
  const dz = endZ - startZ;
  const length = Math.sqrt(dx * dx + dz * dz);
  if (length <= 0.01) return;

  const angleY = Math.atan2(-dz, dx);
  const cosA = Math.cos(angleY);
  const sinA = Math.sin(angleY);

  const toWorld = (localAlong: number, localNormal: number): [number, number] => {
    return [
      startX + localAlong * cosA + localNormal * sinA,
      startZ - localAlong * sinA + localNormal * cosA,
    ];
  };

  const sorted = [...openings].sort((a, b) => a.offset - b.offset);
  let cursor = 0;

  for (let i = 0; i < sorted.length; i++) {
    const op = sorted[i];
    const opStart = Math.max(cursor, op.offset - op.width / 2);
    const opEnd = Math.min(length, op.offset + op.width / 2);

    // Solid pier before opening
    if (opStart - cursor > 0.02) {
      const segLen = opStart - cursor;
      const [wx, wz] = toWorld(cursor + segLen / 2, 0);
      wallParts.push(
        makeBox(segLen, wallHeight, thickness, wx, baseY + wallHeight / 2, wz, angleY)
      );
    }

    const opSpan = opEnd - opStart;
    if (opSpan > 0.05) {
      const centerAlong = opStart + opSpan / 2;
      const [wx, wz] = toWorld(centerAlong, 0);

      // Wall below window sill
      if (op.bottomY > 0.02) {
        wallParts.push(
          makeBox(opSpan, op.bottomY, thickness, wx, baseY + op.bottomY / 2, wz, angleY)
        );
      }

      // Wall header above opening
      const headerHeight = wallHeight - op.topY;
      if (headerHeight > 0.02) {
        wallParts.push(
          makeBox(
            opSpan,
            headerHeight,
            thickness,
            wx,
            baseY + op.topY + headerHeight / 2,
            wz,
            angleY
          )
        );
      }

      const opHeight = op.topY - op.bottomY;
      const frameDepth = Math.min(thickness * 0.45, 0.14);

      if (op.kind === 'window') {
        // Sloped/projecting concrete exterior sill
        if (isExterior) {
          const [sx, sz] = toWorld(centerAlong, 0.03);
          trimParts.push(
            makeBox(
              opSpan + 0.14,
              0.08,
              thickness + 0.1,
              sx,
              baseY + op.bottomY + 0.02,
              sz,
              angleY
            )
          );
          // Concrete lintel cap
          trimParts.push(
            makeBox(
              opSpan + 0.12,
              0.1,
              thickness + 0.04,
              wx,
              baseY + op.topY + 0.04,
              wz,
              angleY
            )
          );
        }

        // Recessed steel window frame (top, bottom, left, right, center mullion)
        const fThick = 0.055;
        steelParts.push(
          makeBox(opSpan, fThick, frameDepth, wx, baseY + op.bottomY + 0.06, wz, angleY),
          makeBox(opSpan, fThick, frameDepth, wx, baseY + op.topY - fThick / 2, wz, angleY)
        );
        const [lx, lz] = toWorld(opStart + fThick / 2, 0);
        const [rx, rz] = toWorld(opEnd - fThick / 2, 0);
        steelParts.push(
          makeBox(fThick, opHeight, frameDepth, lx, baseY + op.bottomY + opHeight / 2, lz, angleY),
          makeBox(fThick, opHeight, frameDepth, rx, baseY + op.bottomY + opHeight / 2, rz, angleY),
          // Center vertical mullion + horizontal security crossbar
          makeBox(0.04, opHeight - 0.06, frameDepth * 0.7, wx, baseY + op.bottomY + opHeight / 2, wz, angleY),
          makeBox(opSpan - 0.06, 0.035, frameDepth * 0.6, wx, baseY + op.bottomY + opHeight * 0.55, wz, angleY)
        );
        if (glassParts) {
          glassParts.push(
            makeBox(
              opSpan - 0.09,
              opHeight - 0.09,
              0.016,
              wx,
              baseY + op.bottomY + opHeight / 2,
              wz,
              angleY
            )
          );
        }
      } else {
        // Steel doorway jambs and lintel
        const jambW = 0.07;
        const jambD = thickness + 0.04;
        const [lx, lz] = toWorld(opStart + jambW / 2, 0);
        const [rx, rz] = toWorld(opEnd - jambW / 2, 0);
        steelParts.push(
          makeBox(jambW, opHeight, jambD, lx, baseY + op.bottomY + opHeight / 2, lz, angleY),
          makeBox(jambW, opHeight, jambD, rx, baseY + op.bottomY + opHeight / 2, rz, angleY),
          makeBox(opSpan, jambW, jambD, wx, baseY + op.topY - jambW / 2, wz, angleY)
        );

        // Open steel door leaf hinged at left jamb
        if (typeof op.doorSwingRad === 'number') {
          const leafWidth = Math.min(opSpan - 0.14, 1.05);
          const leafH = opHeight - 0.08;
          const totalAngle = angleY + op.doorSwingRad;
          const leafCenterX = lx + Math.cos(totalAngle) * (leafWidth / 2);
          const leafCenterZ = lz - Math.sin(totalAngle) * (leafWidth / 2);
          steelParts.push(
            makeBox(
              leafWidth,
              leafH,
              0.055,
              leafCenterX,
              baseY + op.bottomY + leafH / 2,
              leafCenterZ,
              totalAngle
            )
          );
        }
      }
    }

    cursor = Math.max(cursor, opEnd);
  }

  // Remaining solid pier to end of wall
  if (length - cursor > 0.02) {
    const segLen = length - cursor;
    const [wx, wz] = toWorld(cursor + segLen / 2, 0);
    wallParts.push(
      makeBox(segLen, wallHeight, thickness, wx, baseY + wallHeight / 2, wz, angleY)
    );
  }
}

/**
 * Builds the main enterable 3D military operations building:
 * - Footprint: 18m (X: -9 to +9) x 12m (Z: -11 to +1)
 * - Central north-south corridor (3.6m wide) + 4 connected rooms
 * - Realistic wall thickness (0.32m ext / 0.22m int), recessed windows, door frames
 * - Parapet roof with rooftop HVAC units (toggleable for top-down layout inspection)
 */
export function buildMilitaryBuilding(
  materials: CompoundMaterialSet,
  resourceManager: ResourceManager
): BuildingHandles {
  const rootGroup = new THREE.Group();
  rootGroup.name = 'MainMilitaryBuilding';

  const roofGroup = new THREE.Group();
  roofGroup.name = 'BuildingRoof';

  const detailGroup = new THREE.Group();
  detailGroup.name = 'BuildingDetailProps';

  const floorY = 0.16;
  const wallH = 3.45;
  const extThick = 0.32;
  const intThick = 0.22;

  const extWallParts: THREE.BufferGeometry[] = [];
  const intWallParts: THREE.BufferGeometry[] = [];
  const trimParts: THREE.BufferGeometry[] = [];
  const steelParts: THREE.BufferGeometry[] = [];
  const glassParts: THREE.BufferGeometry[] = [];
  const fixtureParts: THREE.BufferGeometry[] = [];

  // 1. Foundation Plinth & Interior Screed Floor Slab
  trimParts.push(makeBox(18.5, 0.16, 12.5, 0, 0.08, -5.0));

  const floorGeo = resourceManager.trackGeometry(new THREE.BoxGeometry(17.7, 0.03, 11.7));
  const floorMesh = new THREE.Mesh(floorGeo, materials.interiorFloor);
  floorMesh.position.set(0, floorY + 0.015, -5.0);
  floorMesh.receiveShadow = true;
  floorMesh.castShadow = false;
  rootGroup.add(floorMesh);

  // Front entrance concrete steps & landing apron (South side z = +1.0 to +3.0)
  trimParts.push(
    makeBox(4.2, 0.12, 1.3, 0, 0.06, 1.85),
    makeBox(3.4, 0.08, 0.65, 0, 0.12, 1.45),
    // Rear service concrete pad (North side z = -11.0 to -12.2)
    makeBox(3.0, 0.1, 1.1, 0, 0.05, -11.65)
  );

  // 2. Exterior Perimeter Walls with Recessed Windows & Enterable Doors
  // South Facade (x: -9 to +9 at z = +1.0) - Main Entrance centered at x=0 (offset 9.0)
  appendArchitecturalWall(
    extWallParts,
    trimParts,
    steelParts,
    glassParts,
    -9.0,
    1.0,
    9.0,
    1.0,
    floorY,
    wallH,
    extThick,
    true,
    [
      { offset: 2.8, width: 1.8, bottomY: 1.0, topY: 2.35, kind: 'window' },
      { offset: 5.5, width: 1.6, bottomY: 1.0, topY: 2.35, kind: 'window' },
      { offset: 9.0, width: 2.2, bottomY: 0, topY: 2.6, kind: 'door', doorSwingRad: 1.25 },
      { offset: 12.5, width: 1.6, bottomY: 1.0, topY: 2.35, kind: 'window' },
      { offset: 15.2, width: 1.8, bottomY: 1.0, topY: 2.35, kind: 'window' },
    ]
  );

  // North Facade (x: -9 to +9 at z = -11.0) - Rear Exit + Room 2 & Room 4 windows
  appendArchitecturalWall(
    extWallParts,
    trimParts,
    steelParts,
    glassParts,
    -9.0,
    -11.0,
    9.0,
    -11.0,
    floorY,
    wallH,
    extThick,
    true,
    [
      { offset: 3.4, width: 1.8, bottomY: 1.05, topY: 2.35, kind: 'window' },
      { offset: 9.0, width: 1.8, bottomY: 0, topY: 2.5, kind: 'door', doorSwingRad: -1.3 },
      { offset: 14.6, width: 1.5, bottomY: 1.35, topY: 2.35, kind: 'window' },
    ]
  );

  // West Facade (z: -11 to +1 at x = -9.0)
  appendArchitecturalWall(
    extWallParts,
    trimParts,
    steelParts,
    glassParts,
    -9.0,
    -11.0,
    -9.0,
    1.0,
    floorY,
    wallH,
    extThick,
    true,
    [
      { offset: 3.1, width: 1.8, bottomY: 1.05, topY: 2.35, kind: 'window' },
      { offset: 8.9, width: 1.8, bottomY: 1.05, topY: 2.35, kind: 'window' },
    ]
  );

  // East Facade (z: -11 to +1 at x = +9.0)
  appendArchitecturalWall(
    extWallParts,
    trimParts,
    steelParts,
    glassParts,
    9.0,
    -11.0,
    9.0,
    1.0,
    floorY,
    wallH,
    extThick,
    true,
    [
      { offset: 3.1, width: 1.5, bottomY: 1.35, topY: 2.35, kind: 'window' },
      { offset: 8.9, width: 1.8, bottomY: 1.05, topY: 2.35, kind: 'window' },
    ]
  );

  // 3. Exterior Corner Pilasters, Bay Columns & Cornice Trim
  const pilasterPositions: [number, number][] = [
    [-9.0, 1.0],
    [-1.8, 1.05],
    [1.8, 1.05],
    [9.0, 1.0],
    [-9.0, -4.8],
    [9.0, -4.8],
    [-9.0, -11.0],
    [-1.8, -11.05],
    [1.8, -11.05],
    [9.0, -11.0],
  ];
  for (let i = 0; i < pilasterPositions.length; i++) {
    const [px, pz] = pilasterPositions[i];
    trimParts.push(makeBox(0.44, wallH + 0.1, 0.44, px, floorY + wallH / 2, pz));
  }

  // Front entrance cantilevered concrete canopy over main doorway
  trimParts.push(makeBox(3.4, 0.16, 1.45, 0, floorY + 2.88, 1.78));
  steelParts.push(
    makeBox(0.08, 0.08, 1.3, -1.45, floorY + 2.8, 1.72),
    makeBox(0.08, 0.08, 1.3, 1.45, floorY + 2.8, 1.72)
  );

  // 4. Interior Corridor & 4-Room Partition Walls
  // West Corridor Wall (x = -1.8, z = -10.84 to +0.84) -> doorways into Room 1 (Front-West) & Room 2 (Rear-West)
  appendArchitecturalWall(
    intWallParts,
    trimParts,
    steelParts,
    null,
    -1.8,
    -10.84,
    -1.8,
    0.84,
    floorY,
    wallH,
    intThick,
    false,
    [
      { offset: 2.9, width: 1.6, bottomY: 0, topY: 2.45, kind: 'door', doorSwingRad: 1.2 },
      { offset: 8.7, width: 1.6, bottomY: 0, topY: 2.45, kind: 'door', doorSwingRad: -1.2 },
    ]
  );

  // East Corridor Wall (x = +1.8, z = -10.84 to +0.84) -> doorways into Room 3 (Front-East) & Room 4 (Rear-East)
  appendArchitecturalWall(
    intWallParts,
    trimParts,
    steelParts,
    null,
    1.8,
    -10.84,
    1.8,
    0.84,
    floorY,
    wallH,
    intThick,
    false,
    [
      { offset: 2.9, width: 1.6, bottomY: 0, topY: 2.45, kind: 'door', doorSwingRad: -1.2 },
      { offset: 8.7, width: 1.6, bottomY: 0, topY: 2.45, kind: 'door', doorSwingRad: 1.2 },
    ]
  );

  // West Wing Divider (z = -4.8, x = -8.84 to -1.9) -> connects Room 1 & Room 2
  appendArchitecturalWall(
    intWallParts,
    trimParts,
    steelParts,
    null,
    -8.84,
    -4.8,
    -1.9,
    -4.8,
    floorY,
    wallH,
    intThick,
    false,
    [{ offset: 3.5, width: 1.5, bottomY: 0, topY: 2.45, kind: 'door', doorSwingRad: 1.15 }]
  );

  // East Wing Divider (z = -4.8, x = +1.9 to +8.84) -> connects Room 3 & Room 4
  appendArchitecturalWall(
    intWallParts,
    trimParts,
    steelParts,
    null,
    1.9,
    -4.8,
    8.84,
    -4.8,
    floorY,
    wallH,
    intThick,
    false,
    [{ offset: 3.5, width: 1.5, bottomY: 0, topY: 2.45, kind: 'door', doorSwingRad: -1.15 }]
  );

  // 5. Interior Emissive Ceiling Light Panels (attached under ceiling height y = 3.56)
  const ceilingY = floorY + wallH;
  const fixtureCoords: [number, number][] = [
    [0, -1.8], // South corridor
    [0, -8.2], // North corridor
    [-5.4, -1.9], // Room 1 (Front-West)
    [-5.4, -7.9], // Room 2 (Rear-West)
    [5.4, -1.9], // Room 3 (Front-East)
    [5.4, -7.9], // Room 4 (Rear-East Holding)
  ];
  for (let i = 0; i < fixtureCoords.length; i++) {
    const [fx, fz] = fixtureCoords[i];
    steelParts.push(makeBox(1.3, 0.06, 0.34, fx, ceilingY - 0.04, fz));
    fixtureParts.push(makeBox(1.18, 0.03, 0.24, fx, ceilingY - 0.07, fz));
  }

  // Merge Main Architectural Meshes
  const extWallMesh = new THREE.Mesh(
    mergeAndDisposeParts(extWallParts, resourceManager),
    materials.exteriorConcrete
  );
  extWallMesh.castShadow = true;
  extWallMesh.receiveShadow = true;
  rootGroup.add(extWallMesh);

  const intWallMesh = new THREE.Mesh(
    mergeAndDisposeParts(intWallParts, resourceManager),
    materials.interiorWall
  );
  intWallMesh.castShadow = true;
  intWallMesh.receiveShadow = true;
  rootGroup.add(intWallMesh);

  const trimMesh = new THREE.Mesh(
    mergeAndDisposeParts(trimParts, resourceManager),
    materials.concreteTrim
  );
  trimMesh.castShadow = true;
  trimMesh.receiveShadow = true;
  rootGroup.add(trimMesh);

  const steelMesh = new THREE.Mesh(
    mergeAndDisposeParts(steelParts, resourceManager),
    materials.darkSteel
  );
  steelMesh.castShadow = true;
  steelMesh.receiveShadow = true;
  rootGroup.add(steelMesh);

  if (glassParts.length > 0) {
    const glassMesh = new THREE.Mesh(
      mergeAndDisposeParts(glassParts, resourceManager),
      materials.windowGlass
    );
    glassMesh.castShadow = false;
    glassMesh.receiveShadow = false;
    rootGroup.add(glassMesh);
  }

  // 6. Roof Slab (Tar/Gravel Roof Surface), Concrete Parapets, Roof Access Hatch & HVAC Units
  const roofDeckGeo = resourceManager.trackGeometry(new THREE.BoxGeometry(18.5, 0.22, 12.5));
  const roofDeckMesh = new THREE.Mesh(roofDeckGeo, materials.roofSurface);
  roofDeckMesh.position.set(0, ceilingY + 0.11, -5.0);
  roofDeckMesh.castShadow = true;
  roofDeckMesh.receiveShadow = true;
  roofGroup.add(roofDeckMesh);

  const roofConcreteParts: THREE.BufferGeometry[] = [
    // Parapet walls around perimeter
    makeBox(18.5, 0.48, 0.28, 0, ceilingY + 0.44, 1.11),
    makeBox(18.5, 0.48, 0.28, 0, ceilingY + 0.44, -11.11),
    makeBox(0.28, 0.48, 12.0, -9.11, ceilingY + 0.44, -5.0),
    makeBox(0.28, 0.48, 12.0, 9.11, ceilingY + 0.44, -5.0),
  ];

  const roofEquipParts: THREE.BufferGeometry[] = [
    // Rooftop HVAC Chiller 1 (West bay)
    makeBox(1.9, 0.72, 1.3, -5.2, ceilingY + 0.58, -6.2),
    makeBox(1.5, 0.16, 1.0, -5.2, ceilingY + 1.0, -6.2),
    // Rooftop HVAC Chiller 2 (East bay)
    makeBox(1.9, 0.72, 1.3, 5.2, ceilingY + 0.58, -3.5),
    makeBox(1.5, 0.16, 1.0, 5.2, ceilingY + 1.0, -3.5),
    // Roof Access Hatch over corridor
    makeBox(1.4, 0.35, 1.4, 0, ceilingY + 0.38, -8.5),
  ];

  const roofConcreteMesh = new THREE.Mesh(
    mergeAndDisposeParts(roofConcreteParts, resourceManager),
    materials.concreteTrim
  );
  roofConcreteMesh.castShadow = true;
  roofConcreteMesh.receiveShadow = true;
  roofGroup.add(roofConcreteMesh);

  const roofEquipMesh = new THREE.Mesh(
    mergeAndDisposeParts(roofEquipParts, resourceManager),
    materials.oliveMetal
  );
  roofEquipMesh.castShadow = true;
  roofEquipMesh.receiveShadow = true;
  roofGroup.add(roofEquipMesh);

  // Attach ceiling light fixtures to roofGroup so top-down cutaway reveals rooms cleanly
  const fixturesMesh = new THREE.Mesh(
    mergeAndDisposeParts(fixtureParts, resourceManager),
    materials.emissiveFixture
  );
  roofGroup.add(fixturesMesh);

  rootGroup.add(roofGroup);

  // 7. Interior Detail Props (Subtle structural ceiling beams / counter shelf, toggled on MEDIUM/HIGH)
  const detailParts: THREE.BufferGeometry[] = [
    makeBox(3.4, 0.18, 0.24, 0, ceilingY - 0.09, -4.8),
    makeBox(2.2, 0.85, 0.65, 6.8, floorY + 0.425, -1.8), // Security desk counter in Room 3
    makeBox(2.4, 0.85, 0.75, -5.5, floorY + 0.425, -7.9), // Briefing table in Room 2
  ];
  const detailMesh = new THREE.Mesh(
    mergeAndDisposeParts(detailParts, resourceManager),
    materials.oliveMetal
  );
  detailMesh.castShadow = false;
  detailMesh.receiveShadow = true;
  detailGroup.add(detailMesh);
  rootGroup.add(detailGroup);

  return {
    rootGroup,
    roofGroup,
    detailGroup,
  };
}
