import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { ResourceManager } from '../ResourceManager';
import { GraphicsPreset, GraphicsPresetConfig } from '../types';
import { OpticAttachmentHandles, WeaponOpticConfig } from './types';

function makeBoxPart(
  sx: number,
  sy: number,
  sz: number,
  px: number,
  py: number,
  pz: number
): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(sx, sy, sz);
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
  pz: number,
  rotX = Math.PI / 2,
  rotZ = 0
): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(rTop, rBottom, length, radialSegs, 1);
  if (rotX !== 0) g.rotateX(rotX);
  if (rotZ !== 0) g.rotateZ(rotZ);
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
    return resourceManager.trackGeometry(new THREE.BoxGeometry(0.03, 0.03, 0.06));
  }
  return resourceManager.trackGeometry(merged);
}

/**
 * Lightweight 3D tactical combat scope geometry builder.
 * Sculpted as a realistic military combat scope (dual-ring cantilever Picatinny
 * rail mount, central main tube, flared rear ocular eyepiece, flared front
 * objective sunshade bell, elevation/windage turrets, and coated lenses)
 * merged into <= 3 draw calls for 2GB RAM Android efficiency.
 */
export function buildTacticalOpticAttachment(
  config: WeaponOpticConfig,
  sharedHousingMaterial: THREE.MeshStandardMaterial,
  resourceManager: ResourceManager,
  preset: GraphicsPresetConfig
): OpticAttachmentHandles {
  const root = new THREE.Group();
  root.name = `Optic_${config.id}`;

  const envIntensity = preset.environmentReflections ? preset.environmentIntensity : 0;

  // 1. Dual-Ring Cantilever Picatinny Mount + Stepped Scope Body + Elevation Turret (1 draw call)
  const housingParts: THREE.BufferGeometry[] = [
    // Picatinny rail cantilever saddle & dual cross-bolt locking lugs
    makeBoxPart(0.032, 0.009, 0.092, 0, 0.0045, 0.002),
    makeBoxPart(0.038, 0.007, 0.011, 0, 0.0045, -0.026),
    makeBoxPart(0.038, 0.007, 0.011, 0, 0.0045, 0.03),
    // Twin riser necks & scope mounting rings
    makeBoxPart(0.024, 0.017, 0.018, 0, 0.016, -0.024),
    makeBoxPart(0.024, 0.017, 0.018, 0, 0.016, 0.026),
    makeBoxPart(0.034, 0.034, 0.018, 0, 0.038, -0.024),
    makeBoxPart(0.034, 0.034, 0.018, 0, 0.038, 0.026),
    // Central main scope tube
    makeCylPart(0.0145, 0.0145, 0.095, 10, 0, 0.038, 0.002),
    // Flared rear ocular bell + diopter rubberized eyepiece ring (z: -0.036 to -0.077)
    makeCylPart(0.0155, 0.0195, 0.038, 10, 0, 0.038, -0.055),
    makeCylPart(0.0205, 0.0205, 0.01, 10, 0, 0.038, -0.072),
    // Flared front objective bell + tactical sunshade collar (z: +0.040 to +0.089)
    makeCylPart(0.0215, 0.0155, 0.046, 10, 0, 0.038, 0.063),
    makeCylPart(0.0225, 0.0225, 0.01, 10, 0, 0.038, 0.084),
    // Top elevation turret drum
    makeCylPart(0.0085, 0.0085, 0.012, 8, 0, 0.058, 0.004, 0, 0),
  ];

  const housingMesh = new THREE.Mesh(
    mergeAndDispose(housingParts, resourceManager),
    sharedHousingMaterial
  );
  housingMesh.castShadow = preset.shadowsEnabled;
  housingMesh.receiveShadow = true;
  root.add(housingMesh);

  // 2. Multi-Coated Ocular & Objective Lenses (1mm proud of bell faces for clean visibility)
  const lensMaterial = resourceManager.trackMaterial(
    new THREE.MeshStandardMaterial({
      color: 0x0f2d38,
      emissive: 0x22685a,
      emissiveIntensity:
        preset.id === GraphicsPreset.LOW
          ? 0.14
          : preset.id === GraphicsPreset.MEDIUM
            ? 0.3
            : 0.45,
      roughness: preset.id === GraphicsPreset.LOW ? 0.48 : 0.1,
      metalness: preset.id === GraphicsPreset.LOW ? 0.15 : 0.78,
      envMapIntensity: envIntensity,
    })
  );

  const lensParts: THREE.BufferGeometry[] = [
    // Rear ocular glass disc
    makeCylPart(0.0165, 0.0165, 0.004, 10, 0, 0.038, -0.077),
    // Front objective glass disc
    makeCylPart(0.0185, 0.0185, 0.004, 10, 0, 0.038, 0.089),
  ];
  const lensMesh = new THREE.Mesh(
    mergeAndDispose(lensParts, resourceManager),
    lensMaterial
  );
  lensMesh.castShadow = false;
  lensMesh.receiveShadow = false;
  root.add(lensMesh);

  // 3. Accent Turrets, QD Levers & Magnification Throw Lever (MEDIUM / HIGH only)
  const detailParts: THREE.BufferGeometry[] = [
    // Right-side windage turret drum
    makeCylPart(0.008, 0.008, 0.011, 8, 0.021, 0.038, 0.004, 0, Math.PI / 2),
    // Left-side illumination / parallax dial
    makeCylPart(0.0075, 0.0075, 0.009, 8, -0.02, 0.038, 0.004, 0, Math.PI / 2),
    // Twin Quick-Detach locking levers on left clamp side
    makeBoxPart(0.006, 0.008, 0.02, -0.02, 0.006, -0.024),
    makeBoxPart(0.006, 0.008, 0.02, -0.02, 0.006, 0.028),
    // Magnification throw-lever nub on ocular bell
    makeBoxPart(0.006, 0.01, 0.008, 0.019, 0.048, -0.042),
  ];
  const detailMesh = new THREE.Mesh(
    mergeAndDispose(detailParts, resourceManager),
    sharedHousingMaterial
  );
  detailMesh.castShadow = false;
  detailMesh.receiveShadow = true;
  detailMesh.visible = preset.showAccentProps;
  root.add(detailMesh);

  const handles: OpticAttachmentHandles = {
    root,
    housingMesh,
    lensMesh,
    detailMesh,
    lensMaterial,
    housingMaterial: sharedHousingMaterial,
  };

  return handles;
}

export function updateOpticAttachmentPreset(
  optic: OpticAttachmentHandles | null,
  preset: GraphicsPresetConfig,
  shadowsActive: boolean
): void {
  if (!optic) return;

  const isLow = preset.id === GraphicsPreset.LOW;
  const isHigh = preset.id === GraphicsPreset.HIGH;
  const envIntensity = preset.environmentReflections ? preset.environmentIntensity : 0;

  optic.housingMesh.castShadow = shadowsActive;
  if (optic.detailMesh) {
    optic.detailMesh.visible = preset.showAccentProps;
  }

  optic.lensMaterial.color.setHex(isHigh ? 0x143c4a : 0x0f2d38);
  optic.lensMaterial.emissiveIntensity = isLow ? 0.14 : isHigh ? 0.45 : 0.3;
  optic.lensMaterial.roughness = isLow ? 0.48 : isHigh ? 0.08 : 0.18;
  optic.lensMaterial.metalness = isLow ? 0.15 : isHigh ? 0.82 : 0.58;
  optic.lensMaterial.envMapIntensity = envIntensity;
  optic.lensMaterial.needsUpdate = true;
}

/**
 * Cleanly detaches an optic from its rail anchor and disposes its dedicated GPU
 * resources while preserving the rifle's shared gunmetal housing material.
 */
export function disposeOpticAttachment(
  optic: OpticAttachmentHandles | null,
  resourceManager: ResourceManager
): void {
  if (!optic) return;
  if (optic.root.parent) {
    optic.root.parent.remove(optic.root);
  }
  resourceManager.disposeGeometry(optic.housingMesh.geometry);
  resourceManager.disposeGeometry(optic.lensMesh.geometry);
  if (optic.detailMesh) {
    resourceManager.disposeGeometry(optic.detailMesh.geometry);
  }
  resourceManager.disposeMaterial(optic.lensMaterial);
}
