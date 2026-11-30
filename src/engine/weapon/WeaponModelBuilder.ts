import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { ResourceManager } from '../ResourceManager';
import { GraphicsPresetConfig } from '../types';
import { WeaponConfig, WeaponMountHandles } from './types';
import { updateOpticAttachmentPreset } from './WeaponOpticBuilder';

function makeBoxPart(
  sx: number,
  sy: number,
  sz: number,
  px: number,
  py: number,
  pz: number,
  rotX = 0
): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(sx, sy, sz);
  if (rotX !== 0) g.rotateX(rotX);
  g.translate(px, py, pz);
  return g.toNonIndexed();
}

function makeCylPart(
  rTop: number,
  rBottom: number,
  length: number,
  radialSegs: number,
  px: number,
  py: number,
  pz: number
): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(rTop, rBottom, length, radialSegs, 1);
  g.rotateX(Math.PI / 2); // Align cylinder length along +Z
  g.translate(px, py, pz);
  return g.toNonIndexed();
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
    return resourceManager.trackGeometry(new THREE.BoxGeometry(0.05, 0.05, 0.4));
  }
  return resourceManager.trackGeometry(merged);
}

/**
 * Generates a lightweight 128x128 brushed anodized gunmetal texture (~64KB uncompressed).
 */
function createWeaponMetalTexture(resourceManager: ResourceManager): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#8b9299';
    ctx.fillRect(0, 0, size, size);

    // Brushed machining streaks & subtle Picatinny/receiver rib shading
    for (let y = 0; y < size; y += 6) {
      ctx.fillStyle = y % 12 === 0 ? 'rgba(255, 255, 255, 0.10)' : 'rgba(18, 22, 26, 0.12)';
      ctx.fillRect(0, y, size, 3);
    }

    // Fine anodized surface micro-grain
    ctx.fillStyle = 'rgba(0, 0, 0, 0.15)';
    for (let i = 0; i < 240; i++) {
      ctx.fillRect((i * 31) % size, (i * 53) % size, 3, 1);
    }
    ctx.fillStyle = 'rgba(255, 255, 255, 0.09)';
    for (let i = 0; i < 120; i++) {
      ctx.fillRect((i * 43) % size, (i * 61) % size, 2, 1);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return resourceManager.trackTexture(tex);
}

/**
 * Builds a realistic human-scale (~0.80m) 3D assault rifle (VX-4 Tactical Carbine).
 * Origin (0,0,0) is centered at the pistol grip right-hand palm position.
 * Barrel points forward along +Z; top rail points along +Y.
 *
 * Uses merged static geometry + 1 detachable magazine group for crisp reload motion,
 * keeping draw calls <= 5 and total triangle count under ~320 triangles.
 */
export function buildAssaultRifleModel(
  config: WeaponConfig,
  resourceManager: ResourceManager,
  preset: GraphicsPresetConfig
): WeaponMountHandles {
  const envIntensity = preset.environmentReflections ? preset.environmentIntensity : 0;
  const metalTex = createWeaponMetalTexture(resourceManager);

  const gunmetalMat = resourceManager.trackMaterial(
    new THREE.MeshStandardMaterial({
      map: metalTex,
      color: 0x454c54, // Brushed tactical gunmetal
      roughness: 0.34,
      metalness: 0.78,
      envMapIntensity: envIntensity,
    })
  );

  const polymerMat = resourceManager.trackMaterial(
    new THREE.MeshStandardMaterial({
      color: 0x24282e, // Matte charcoal polymer (stock, grip, mag, rail covers)
      roughness: 0.84,
      metalness: 0.06,
      envMapIntensity: envIntensity,
    })
  );

  const materials = [gunmetalMat, polymerMat];
  const allMeshes: THREE.Mesh[] = [];
  const detailMeshes: THREE.Mesh[] = [];

  const root = new THREE.Group();
  root.name = `Weapon_${config.id}`;

  // 1. Gunmetal Assembly (upper/lower receiver, barrel, flash hider, picatinny rail, backup iron sight)
  const metalParts: THREE.BufferGeometry[] = [
    // Lower + Upper Receiver core
    makeBoxPart(0.044, 0.072, 0.21, 0, 0.036, 0.035),
    // Upper Picatinny rail spine
    makeBoxPart(0.028, 0.014, 0.34, 0, 0.078, 0.115),
    // Buffer tube connecting receiver to stock
    makeCylPart(0.017, 0.017, 0.17, 8, 0, 0.046, -0.155),
    // Barrel shroud / gas block & free-float barrel
    makeCylPart(0.011, 0.012, 0.24, 8, 0, 0.048, 0.415),
    // Gas block + front sight post base
    makeBoxPart(0.022, 0.034, 0.024, 0, 0.062, 0.36),
    // Pronged tactical flash hider
    makeCylPart(0.015, 0.013, 0.052, 8, 0, 0.048, 0.53),
    // Rear fold-down backup iron sight behind optic
    makeBoxPart(0.026, 0.018, 0.022, 0, 0.092, -0.042),
    // Trigger guard
    makeBoxPart(0.012, 0.024, 0.048, 0, -0.008, 0.022),
  ];

  const metalMesh = new THREE.Mesh(
    mergeAndDispose(metalParts, resourceManager),
    gunmetalMat
  );
  metalMesh.castShadow = preset.shadowsEnabled;
  metalMesh.receiveShadow = true;
  allMeshes.push(metalMesh);
  root.add(metalMesh);

  // 2. Matte Polymer Assembly (ergonomic pistol grip, ribbed handguard, telescopic buttstock)
  const polymerParts: THREE.BufferGeometry[] = [
    // Angled pistol grip centered near (0,0,0) for right hand wrap
    makeBoxPart(0.032, 0.105, 0.04, 0, -0.042, -0.016, 0.28),
    // Telescopic tactical buttstock body & rubber buttpad
    makeBoxPart(0.036, 0.115, 0.135, 0, 0.018, -0.225),
    makeBoxPart(0.04, 0.125, 0.022, 0, 0.016, -0.295),
    // Slotted tactical handguard
    makeBoxPart(0.046, 0.054, 0.21, 0, 0.046, 0.245),
    // Bottom handguard rail cover
    makeBoxPart(0.03, 0.014, 0.16, 0, 0.014, 0.23),
  ];

  const polymerMesh = new THREE.Mesh(
    mergeAndDispose(polymerParts, resourceManager),
    polymerMat
  );
  polymerMesh.castShadow = preset.shadowsEnabled;
  polymerMesh.receiveShadow = true;
  allMeshes.push(polymerMesh);
  root.add(polymerMesh);

  // 3. Detachable Curved Magazine Group (animated smoothly during reload)
  const magazineGroup = new THREE.Group();
  magazineGroup.position.set(0, -0.002, 0.092);
  const magParts: THREE.BufferGeometry[] = [
    makeBoxPart(0.026, 0.088, 0.056, 0, -0.042, 0.004, -0.14),
    makeBoxPart(0.026, 0.072, 0.054, 0, -0.112, 0.018, -0.24),
  ];
  const magMesh = new THREE.Mesh(
    mergeAndDispose(magParts, resourceManager),
    polymerMat
  );
  magMesh.castShadow = preset.shadowsEnabled;
  magMesh.receiveShadow = true;
  allMeshes.push(magMesh);
  magazineGroup.add(magMesh);
  root.add(magazineGroup);

  // 4. Detail Accents (toggled off on LOW preset: angled foregrip, charging handle, optic glass)
  const detailParts: THREE.BufferGeometry[] = [
    // Angled foregrip under handguard
    makeBoxPart(0.026, 0.058, 0.032, 0, -0.016, 0.21, -0.32),
    // T-charging handle + bolt release
    makeBoxPart(0.042, 0.012, 0.016, 0, 0.068, -0.062),
    // Side tactical laser/light module
    makeBoxPart(0.02, 0.022, 0.068, 0.032, 0.048, 0.295),
  ];
  const detailMesh = new THREE.Mesh(
    mergeAndDispose(detailParts, resourceManager),
    polymerMat
  );
  detailMesh.castShadow = false;
  detailMesh.receiveShadow = true;
  detailMesh.visible = preset.showAccentProps;
  allMeshes.push(detailMesh);
  detailMeshes.push(detailMesh);
  root.add(detailMesh);

  // 5. Modular Upper Picatinny Rail Optic Anchor & Sightline Anchor
  const opticAnchor = new THREE.Group();
  opticAnchor.name = 'WeaponOpticAnchor';
  opticAnchor.position.copy(config.upperRailOrigin);
  root.add(opticAnchor);

  const sightAnchor = new THREE.Object3D();
  sightAnchor.name = 'WeaponSightAnchor';
  sightAnchor.position.copy(config.ironSightOffset);
  root.add(sightAnchor);

  // 6. Attachment & Effect Anchors
  const leftHandTarget = new THREE.Object3D();
  leftHandTarget.position.copy(config.leftHandOffset);
  root.add(leftHandTarget);

  const muzzleAnchor = new THREE.Object3D();
  muzzleAnchor.position.copy(config.muzzleOffset);
  root.add(muzzleAnchor);

  const ejectionAnchor = new THREE.Object3D();
  ejectionAnchor.position.copy(config.ejectionOffset);
  root.add(ejectionAnchor);

  return {
    root,
    magazineGroup,
    opticAnchor,
    opticHandles: null,
    sightAnchor,
    muzzleAnchor,
    ejectionAnchor,
    leftHandTarget,
    gunmetalMaterial: gunmetalMat,
    allMeshes,
    detailMeshes,
    materials,
  };
}

export function updateWeaponModelPreset(
  handles: WeaponMountHandles,
  preset: GraphicsPresetConfig,
  shadowsActive: boolean
): void {
  const envIntensity = preset.environmentReflections ? preset.environmentIntensity : 0;
  for (let i = 0; i < handles.materials.length; i++) {
    handles.materials[i].envMapIntensity = envIntensity;
    handles.materials[i].needsUpdate = true;
  }
  for (let i = 0; i < handles.allMeshes.length; i++) {
    handles.allMeshes[i].castShadow = shadowsActive;
  }
  for (let i = 0; i < handles.detailMeshes.length; i++) {
    handles.detailMeshes[i].visible = preset.showAccentProps;
  }
  updateOpticAttachmentPreset(handles.opticHandles, preset, shadowsActive);
}
