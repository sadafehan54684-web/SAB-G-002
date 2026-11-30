import * as THREE from 'three';
import { ResourceManager } from '../ResourceManager';
import { GraphicsPresetConfig } from '../types';
import { PlayerJointRig } from './types';

function makeCylinderPart(
  rTop: number,
  rBottom: number,
  height: number,
  radialSegs: number,
  resourceManager: ResourceManager
): THREE.BufferGeometry {
  return resourceManager.trackGeometry(
    new THREE.CylinderGeometry(rTop, rBottom, height, radialSegs, 1)
  );
}

function makeCapsulePart(
  radius: number,
  length: number,
  capSegs: number,
  radialSegs: number,
  resourceManager: ResourceManager
): THREE.BufferGeometry {
  return resourceManager.trackGeometry(
    new THREE.CapsuleGeometry(radius, length, capSegs, radialSegs)
  );
}

function createTacticalCamoTexture(resourceManager: ResourceManager): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    // Rich olive-sage base
    ctx.fillStyle = '#5c6b4d';
    ctx.fillRect(0, 0, size, size);

    // Multi-scale woodland tactical camo patches (sharp, distinct silhouettes)
    const darkForest = [
      [4, 8, 34, 20],
      [62, 36, 44, 24],
      [14, 78, 38, 22],
      [78, 92, 36, 26],
      [48, 2, 28, 16],
    ];
    ctx.fillStyle = '#33422c';
    for (let i = 0; i < darkForest.length; i++) {
      const [x, y, w, h] = darkForest[i];
      ctx.fillRect(x, y, w, h);
    }

    const khakiTan = [
      [38, 18, 28, 16],
      [8, 44, 30, 18],
      [88, 14, 26, 20],
      [54, 70, 30, 18],
    ];
    ctx.fillStyle = '#7c7658';
    for (let i = 0; i < khakiTan.length; i++) {
      const [x, y, w, h] = khakiTan[i];
      ctx.fillRect(x, y, w, h);
    }

    // Crisp micro-digital/charcoal breakup flecks
    ctx.fillStyle = '#232b1f';
    for (let i = 0; i < 28; i++) {
      ctx.fillRect((i * 43 + 7) % (size - 8), (i * 67 + 11) % (size - 6), 8 + (i % 3) * 4, 5 + (i % 2) * 3);
    }

    // Fine ripstop fabric weave & tactical seam lines
    ctx.strokeStyle = 'rgba(20, 26, 18, 0.16)';
    ctx.lineWidth = 1;
    for (let i = 4; i < size; i += 8) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i, size);
      ctx.moveTo(0, i);
      ctx.lineTo(size, i);
      ctx.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  return resourceManager.trackTexture(tex);
}

function createMolleWebbingTexture(resourceManager: ResourceManager): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#8b7e62';
    ctx.fillRect(0, 0, size, size);

    // Cordura nylon weave
    ctx.fillStyle = 'rgba(255, 248, 232, 0.05)';
    for (let i = 0; i < size; i += 4) {
      ctx.fillRect(i, 0, 1, size);
      ctx.fillRect(0, i, size, 1);
    }

    // Horizontal PALS / MOLLE webbing straps
    for (let y = 6; y < size; y += 20) {
      ctx.fillStyle = '#6f634b';
      ctx.fillRect(0, y, size, 10);
      ctx.fillStyle = 'rgba(255, 248, 232, 0.18)';
      ctx.fillRect(0, y, size, 1.5);
      ctx.fillStyle = 'rgba(22, 18, 12, 0.28)';
      ctx.fillRect(0, y + 9, size, 1.5);
      // Vertical bartack stitches
      ctx.fillStyle = 'rgba(24, 20, 16, 0.45)';
      for (let x = 10; x < size; x += 20) {
        ctx.fillRect(x, y + 1, 2, 8);
      }
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  return resourceManager.trackTexture(tex);
}

function createContactShadowTexture(resourceManager: ResourceManager): THREE.CanvasTexture {
  const size = 32;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(16, 16, 2, 16, 16, 15);
    grad.addColorStop(0, 'rgba(12, 14, 16, 0.72)');
    grad.addColorStop(0.55, 'rgba(12, 14, 16, 0.34)');
    grad.addColorStop(1, 'rgba(12, 14, 16, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return resourceManager.trackTexture(tex);
}

/**
 * Builds a lightweight, realistically proportioned (1.78m) 3D military soldier
 * using contoured capsules, tapered cylinders, sculpted helmet/visor, tactical vest,
 * gloved hands, and lugged combat boots.
 *
 * Uses a clean hierarchical Group joint rig (zero SkinnedMesh shader overhead)
 * while maintaining realistic human proportions and easy future model swap.
 */
export function buildMilitarySoldierRig(
  resourceManager: ResourceManager,
  preset: GraphicsPresetConfig
): PlayerJointRig {
  const envIntensity = preset.environmentReflections ? preset.environmentIntensity : 0;
  const camoTex = createTacticalCamoTexture(resourceManager);
  const molleTex = createMolleWebbingTexture(resourceManager);
  const contactShadowTex = createContactShadowTexture(resourceManager);

  const uniformMat = resourceManager.trackMaterial(
    new THREE.MeshStandardMaterial({
      color: 0xd0d6c8, // Neutral tint preserving crisp olive-green camo colors
      map: camoTex,
      roughness: 0.9,
      metalness: 0.02,
      envMapIntensity: envIntensity,
    })
  );

  const vestMat = resourceManager.trackMaterial(
    new THREE.MeshStandardMaterial({
      color: 0xd8d0be, // Preserves rich coyote-tan MOLLE carrier contrast
      map: molleTex,
      roughness: 0.82,
      metalness: 0.04,
      envMapIntensity: envIntensity,
    })
  );

  const helmetMat = resourceManager.trackMaterial(
    new THREE.MeshStandardMaterial({
      color: 0x3b4436, // Matte dark-olive ballistic helmet
      roughness: 0.56,
      metalness: 0.16,
      envMapIntensity: envIntensity,
    })
  );

  const gearMat = resourceManager.trackMaterial(
    new THREE.MeshStandardMaterial({
      color: 0x22262b, // Matte black boots, gloves, belt, knee pads
      roughness: 0.66,
      metalness: 0.14,
      envMapIntensity: envIntensity,
    })
  );

  const visorMat = resourceManager.trackMaterial(
    new THREE.MeshStandardMaterial({
      color: 0x1b2734, // Tinted ballistic goggles
      roughness: 0.2,
      metalness: 0.48,
      envMapIntensity: envIntensity,
    })
  );

  const skinMat = resourceManager.trackMaterial(
    new THREE.MeshStandardMaterial({
      color: 0xc49576,
      roughness: 0.75,
      metalness: 0.0,
      envMapIntensity: envIntensity,
    })
  );

  const materials = [uniformMat, vestMat, helmetMat, gearMat, visorMat, skinMat];
  const allMeshes: THREE.Mesh[] = [];
  const detailMeshes: THREE.Mesh[] = [];

  const registerMesh = (
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    isDetail = false
  ): THREE.Mesh => {
    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = preset.shadowsEnabled;
    mesh.receiveShadow = true;
    allMeshes.push(mesh);
    if (isDetail) {
      detailMeshes.push(mesh);
    }
    return mesh;
  };

  // Root at ground contact y = 0
  const root = new THREE.Group();
  root.name = 'SoldierRoot';

  // Grounding contact shadow disc (keeps soldier grounded on 2GB LOW preset with shadows off)
  const contactShadowGeo = resourceManager.trackGeometry(new THREE.CircleGeometry(0.4, 14));
  contactShadowGeo.rotateX(-Math.PI / 2);
  const contactShadowMat = resourceManager.trackMaterial(
    new THREE.MeshBasicMaterial({
      map: contactShadowTex,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    })
  );
  const contactShadowMesh = new THREE.Mesh(contactShadowGeo, contactShadowMat);
  contactShadowMesh.position.y = 0.015;
  contactShadowMesh.castShadow = false;
  contactShadowMesh.receiveShadow = false;
  root.add(contactShadowMesh);

  // Pelvis pivot at ~0.92m above ground
  const pelvis = new THREE.Group();
  pelvis.position.set(0, 0.92, 0);
  root.add(pelvis);

  // Pelvis / hip block (contoured capsule)
  const pelvisGeo = makeCapsulePart(0.115, 0.14, 4, 10, resourceManager);
  pelvisGeo.rotateZ(Math.PI / 2);
  const pelvisMesh = registerMesh(pelvisGeo, uniformMat);
  pelvisMesh.scale.set(1.0, 0.95, 0.78);
  pelvis.add(pelvisMesh);

  // Tactical duty belt
  const beltGeo = makeCylinderPart(0.155, 0.16, 0.065, 12, resourceManager);
  const beltMesh = registerMesh(beltGeo, gearMat);
  beltMesh.scale.set(1.05, 1.0, 0.74);
  beltMesh.position.y = 0.06;
  pelvis.add(beltMesh);

  // Spine / Torso pivot
  const spine = new THREE.Group();
  spine.position.set(0, 0.08, 0);
  pelvis.add(spine);

  // Modular primary weapon mount anchor attached to upper torso
  const weaponMount = new THREE.Group();
  weaponMount.name = 'SoldierWeaponMount';
  weaponMount.position.set(0.11, 0.25, 0.16);
  spine.add(weaponMount);

  // Upper Torso (tapered chest + waist)
  const torsoGeo = makeCylinderPart(0.165, 0.135, 0.42, 12, resourceManager);
  const torsoMesh = registerMesh(torsoGeo, uniformMat);
  torsoMesh.scale.set(1.12, 1.0, 0.72);
  torsoMesh.position.y = 0.21;
  spine.add(torsoMesh);

  // Shoulder girdle bridge
  const shouldersGeo = makeCapsulePart(0.072, 0.29, 4, 8, resourceManager);
  shouldersGeo.rotateZ(Math.PI / 2);
  const shouldersMesh = registerMesh(shouldersGeo, uniformMat);
  shouldersMesh.position.y = 0.39;
  spine.add(shouldersMesh);

  // Tactical Plate Carrier Vest (contoured front/back plates + shoulder straps + pouches)
  const vestCoreGeo = makeCylinderPart(0.175, 0.155, 0.34, 10, resourceManager);
  const vestCoreMesh = registerMesh(vestCoreGeo, vestMat);
  vestCoreMesh.scale.set(1.05, 1.0, 0.84);
  vestCoreMesh.position.y = 0.22;
  spine.add(vestCoreMesh);

  // Front chest pouch strip & hydration back panel (detail accent)
  const pouchGeo = makeCapsulePart(0.032, 0.14, 3, 6, resourceManager);
  pouchGeo.rotateZ(Math.PI / 2);
  const pouchMesh = registerMesh(pouchGeo, gearMat, true);
  pouchMesh.position.set(0, 0.14, 0.135);
  spine.add(pouchMesh);

  const backPackGeo = makeCapsulePart(0.065, 0.16, 4, 8, resourceManager);
  const backPackMesh = registerMesh(backPackGeo, vestMat, true);
  backPackMesh.scale.set(1.45, 1.0, 0.65);
  backPackMesh.position.set(0, 0.24, -0.14);
  spine.add(backPackMesh);

  // Neck & Head (top of head ~1.78m)
  const neck = new THREE.Group();
  neck.position.set(0, 0.44, 0);
  spine.add(neck);

  const neckGeo = makeCylinderPart(0.052, 0.06, 0.1, 8, resourceManager);
  const neckMesh = registerMesh(neckGeo, skinMat);
  neckMesh.position.y = 0.04;
  neck.add(neckMesh);

  const headGeo = resourceManager.trackGeometry(new THREE.SphereGeometry(0.105, 12, 10));
  const headMesh = registerMesh(headGeo, skinMat);
  headMesh.scale.set(0.92, 1.12, 1.02);
  headMesh.position.set(0, 0.165, 0.01);
  neck.add(headMesh);

  // Combat Helmet (ACH/OPS-CORE style dome + brow rim)
  const helmetGeo = resourceManager.trackGeometry(
    new THREE.SphereGeometry(0.122, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.62)
  );
  const helmetMesh = registerMesh(helmetGeo, helmetMat);
  helmetMesh.scale.set(0.96, 1.04, 1.08);
  helmetMesh.position.set(0, 0.18, 0.0);
  helmetMesh.rotation.x = -0.1;
  neck.add(helmetMesh);

  // Tactical goggles / visor band
  const goggleGeo = makeCylinderPart(0.11, 0.11, 0.044, 10, resourceManager);
  const goggleMesh = registerMesh(goggleGeo, visorMat);
  goggleMesh.scale.set(0.96, 1.0, 1.04);
  goggleMesh.position.set(0, 0.195, 0.02);
  neck.add(goggleMesh);

  // Helmet NVG shroud mount (detail)
  const nvgMountGeo = makeCylinderPart(0.022, 0.024, 0.036, 6, resourceManager);
  nvgMountGeo.rotateX(Math.PI / 2);
  const nvgMountMesh = registerMesh(nvgMountGeo, gearMat, true);
  nvgMountMesh.position.set(0, 0.245, 0.125);
  neck.add(nvgMountMesh);

  // Shared Arm & Leg Geometries (reused cleanly for Left and Right limbs)
  const upperArmGeo = makeCapsulePart(0.046, 0.21, 4, 8, resourceManager);
  const forearmGeo = makeCapsulePart(0.038, 0.19, 4, 8, resourceManager);
  const handGeo = resourceManager.trackGeometry(new THREE.SphereGeometry(0.042, 8, 6));
  const elbowPadGeo = resourceManager.trackGeometry(new THREE.SphereGeometry(0.044, 8, 6));

  const buildArm = (side: -1 | 1) => {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * 0.225, 0.39, 0);
    spine.add(shoulder);

    const upperArm = registerMesh(upperArmGeo, uniformMat);
    upperArm.position.set(0, -0.12, 0);
    shoulder.add(upperArm);

    const elbow = new THREE.Group();
    elbow.position.set(0, -0.255, 0);
    shoulder.add(elbow);

    const elbowPad = registerMesh(elbowPadGeo, gearMat, true);
    elbowPad.scale.set(0.9, 1.0, 0.75);
    elbowPad.position.set(0, 0, -0.02);
    elbow.add(elbowPad);

    const forearm = registerMesh(forearmGeo, uniformMat);
    forearm.position.set(0, -0.115, 0);
    elbow.add(forearm);

    const hand = registerMesh(handGeo, gearMat);
    hand.scale.set(0.75, 1.25, 0.95);
    hand.position.set(0, -0.245, 0.01);
    elbow.add(hand);

    return { shoulder, elbow };
  };

  const leftArm = buildArm(-1);
  const rightArm = buildArm(1);

  const thighGeo = makeCapsulePart(0.072, 0.29, 4, 8, resourceManager);
  const shinGeo = makeCapsulePart(0.055, 0.28, 4, 8, resourceManager);
  const kneePadGeo = resourceManager.trackGeometry(new THREE.SphereGeometry(0.062, 8, 6));
  const bootShaftGeo = makeCylinderPart(0.055, 0.058, 0.14, 8, resourceManager);
  const bootFootGeo = makeCapsulePart(0.052, 0.12, 4, 8, resourceManager);
  bootFootGeo.rotateX(Math.PI / 2);

  const buildLeg = (side: -1 | 1) => {
    const hip = new THREE.Group();
    hip.position.set(side * 0.105, -0.03, 0);
    pelvis.add(hip);

    const thigh = registerMesh(thighGeo, uniformMat);
    thigh.position.set(0, -0.19, 0);
    hip.add(thigh);

    const knee = new THREE.Group();
    knee.position.set(0, -0.4, 0);
    hip.add(knee);

    const kneePad = registerMesh(kneePadGeo, gearMat, true);
    kneePad.scale.set(0.95, 1.05, 0.72);
    kneePad.position.set(0, 0, 0.036);
    knee.add(kneePad);

    const shin = registerMesh(shinGeo, uniformMat);
    shin.position.set(0, -0.19, 0);
    knee.add(shin);

    const ankle = new THREE.Group();
    ankle.position.set(0, -0.39, 0);
    knee.add(ankle);

    const bootShaft = registerMesh(bootShaftGeo, gearMat);
    bootShaft.position.set(0, -0.02, 0);
    ankle.add(bootShaft);

    const bootFoot = registerMesh(bootFootGeo, gearMat);
    bootFoot.scale.set(1.0, 0.72, 1.05);
    bootFoot.position.set(0, -0.065, 0.055);
    ankle.add(bootFoot);

    return { hip, knee, ankle };
  };

  const leftLeg = buildLeg(-1);
  const rightLeg = buildLeg(1);

  for (let i = 0; i < detailMeshes.length; i++) {
    detailMeshes[i].visible = preset.showAccentProps;
  }

  return {
    root,
    pelvis,
    spine,
    neck,
    weaponMount,
    leftShoulder: leftArm.shoulder,
    leftElbow: leftArm.elbow,
    rightShoulder: rightArm.shoulder,
    rightElbow: rightArm.elbow,
    leftHip: leftLeg.hip,
    leftKnee: leftLeg.knee,
    leftAnkle: leftLeg.ankle,
    rightHip: rightLeg.hip,
    rightKnee: rightLeg.knee,
    rightAnkle: rightLeg.ankle,
    allMeshes,
    detailMeshes,
    materials,
  };
}

export function updateSoldierRigPreset(
  rig: PlayerJointRig,
  preset: GraphicsPresetConfig,
  shadowsActive: boolean
): void {
  const envIntensity = preset.environmentReflections ? preset.environmentIntensity : 0;
  for (let i = 0; i < rig.materials.length; i++) {
    rig.materials[i].envMapIntensity = envIntensity;
    rig.materials[i].needsUpdate = true;
  }
  for (let i = 0; i < rig.allMeshes.length; i++) {
    rig.allMeshes[i].castShadow = shadowsActive;
  }
  for (let i = 0; i < rig.detailMeshes.length; i++) {
    rig.detailMeshes[i].visible = preset.showAccentProps;
  }
}
