import * as THREE from 'three';
import { MilitaryBipedRigAdapter } from '../character/MilitaryBipedRigAdapter';
import { MilitaryModelAsset } from '../character/MilitaryModelLoader';
import { ResourceManager } from '../ResourceManager';
import { GraphicsPresetConfig } from '../types';
import { NPC_PRESET_TUNING } from './NPCConfig';
import { EnemySoldierRig, HostageNpcRig } from './types';

/**
 * Shared geometry, material, and small procedural texture library for all Phase 6
 * Enemy Soldiers and Hostage NPCs. Building shared assets once keeps draw-call
 * state switches and RAM footprint tiny on 2GB RAM Android devices.
 */
export class SharedNPCRigLibrary {
  private readonly resourceManager: ResourceManager;
  private readonly militaryModelAsset: MilitaryModelAsset | null;

  // Shared procedural weave & webbing textures (64x64) + contact shadow (32x32)
  private readonly fabricWeaveTex: THREE.CanvasTexture;
  private readonly vestWebbingTex: THREE.CanvasTexture;
  private readonly contactShadowTex: THREE.CanvasTexture;
  private readonly enemyShadowMat: THREE.MeshBasicMaterial;
  private readonly hostageShadowMat: THREE.MeshBasicMaterial;
  private readonly enemyShadowGeo: THREE.BufferGeometry;
  private readonly hostageShadowGeo: THREE.BufferGeometry;

  // Enemy materials (Olive drab, dark green, tan/brown armor, black tactical gear)
  public readonly enemyUniformMat: THREE.MeshStandardMaterial;
  public readonly enemyVestMat: THREE.MeshStandardMaterial;
  public readonly enemyHelmetMat: THREE.MeshStandardMaterial;
  public readonly enemyGearMat: THREE.MeshStandardMaterial;
  public readonly enemyMaskMat: THREE.MeshStandardMaterial;
  public readonly enemySkinMat: THREE.MeshStandardMaterial;
  public readonly enemyWeaponMat: THREE.MeshStandardMaterial;
  public readonly muzzleFlashMat: THREE.MeshBasicMaterial;
  public readonly healCrossMat: THREE.MeshBasicMaterial;
  public readonly medkitCaseMat: THREE.MeshStandardMaterial;

  // Hostage civilian materials (neutral slate/khaki jacket, denim trousers, clearly distinct)
  public readonly hostageJacketMat: THREE.MeshStandardMaterial;
  public readonly hostageShirtMat: THREE.MeshStandardMaterial;
  public readonly hostagePantsMat: THREE.MeshStandardMaterial;
  public readonly hostageHairMat: THREE.MeshStandardMaterial;
  public readonly hostageShoeMat: THREE.MeshStandardMaterial;
  public readonly hostageSkinMat: THREE.MeshStandardMaterial;
  public readonly friendlyUniformMat: THREE.MeshStandardMaterial;

  // Shared human rig geometries
  private readonly pelvisGeo: THREE.BufferGeometry;
  private readonly beltGeo: THREE.BufferGeometry;
  private readonly torsoGeo: THREE.BufferGeometry;
  private readonly shouldersGeo: THREE.BufferGeometry;
  private readonly vestGeo: THREE.BufferGeometry;
  private readonly pouchGeo: THREE.BufferGeometry;
  private readonly backPackGeo: THREE.BufferGeometry;
  private readonly neckGeo: THREE.BufferGeometry;
  private readonly headGeo: THREE.BufferGeometry;
  private readonly helmetGeo: THREE.BufferGeometry;
  private readonly goggleGeo: THREE.BufferGeometry;
  private readonly maskGeo: THREE.BufferGeometry;
  private readonly hairCapGeo: THREE.BufferGeometry;
  private readonly upperArmGeo: THREE.BufferGeometry;
  private readonly forearmGeo: THREE.BufferGeometry;
  private readonly handGeo: THREE.BufferGeometry;
  private readonly elbowPadGeo: THREE.BufferGeometry;
  private readonly thighGeo: THREE.BufferGeometry;
  private readonly shinGeo: THREE.BufferGeometry;
  private readonly kneePadGeo: THREE.BufferGeometry;
  private readonly bootShaftGeo: THREE.BufferGeometry;
  private readonly footGeo: THREE.BufferGeometry;

  // Lightweight composite enemy rifle geometries (3 distinct silhouette groups)
  private readonly rifleReceiverGeo: THREE.BufferGeometry;
  private readonly rifleBarrelGeo: THREE.BufferGeometry;
  private readonly rifleMagGeo: THREE.BufferGeometry;
  private readonly muzzleFlashGeo: THREE.BufferGeometry;
  private readonly healCrossBarGeo: THREE.BufferGeometry;
  private readonly medkitCaseGeo: THREE.BufferGeometry;
  private readonly medkitStripeGeo: THREE.BufferGeometry;

  constructor(
    resourceManager: ResourceManager,
    preset: GraphicsPresetConfig,
    militaryModelAsset: MilitaryModelAsset | null = null
  ) {
    this.resourceManager = resourceManager;
    this.militaryModelAsset = militaryModelAsset;
    const envIntensity = preset.environmentReflections ? preset.environmentIntensity : 0;

    this.fabricWeaveTex = this.createCompactWeaveTexture();
    resourceManager.trackTexture(this.fabricWeaveTex);

    this.vestWebbingTex = this.createVestWebbingTexture();
    resourceManager.trackTexture(this.vestWebbingTex);

    this.contactShadowTex = this.createContactShadowTexture();
    resourceManager.trackTexture(this.contactShadowTex);

    this.enemyShadowMat = resourceManager.trackMaterial(
      new THREE.MeshBasicMaterial({
        map: this.contactShadowTex,
        transparent: true,
        opacity: 0.4,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
      })
    );
    this.hostageShadowMat = resourceManager.trackMaterial(
      new THREE.MeshBasicMaterial({
        map: this.contactShadowTex,
        transparent: true,
        opacity: 0.36,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
      })
    );
    this.enemyShadowGeo = this.trackGeo(new THREE.CircleGeometry(0.38, 12));
    this.enemyShadowGeo.rotateX(-Math.PI / 2);
    this.hostageShadowGeo = this.trackGeo(new THREE.CircleGeometry(0.34, 12));
    this.hostageShadowGeo.rotateX(-Math.PI / 2);

    // Enemy palette: calibrated arid olive-khaki camo, brown-tan MOLLE rig, dark green helmet, charcoal gear
    this.enemyUniformMat = resourceManager.trackMaterial(
      new THREE.MeshStandardMaterial({
        color: 0xd0cec2,
        map: this.fabricWeaveTex,
        roughness: 0.9,
        metalness: 0.02,
        envMapIntensity: envIntensity,
      })
    );
    this.enemyVestMat = resourceManager.trackMaterial(
      new THREE.MeshStandardMaterial({
        color: 0xd4c8b2, // Earthy brown-tan tactical carrier with MOLLE straps
        map: this.vestWebbingTex,
        roughness: 0.83,
        metalness: 0.04,
        envMapIntensity: envIntensity,
      })
    );
    this.enemyHelmetMat = resourceManager.trackMaterial(
      new THREE.MeshStandardMaterial({
        color: 0x30392a, // Dark green combat shell
        roughness: 0.58,
        metalness: 0.16,
        envMapIntensity: envIntensity,
      })
    );
    this.enemyGearMat = resourceManager.trackMaterial(
      new THREE.MeshStandardMaterial({
        color: 0x1e2226, // Matte charcoal-black boots, gloves, belt, pouches
        roughness: 0.66,
        metalness: 0.14,
        envMapIntensity: envIntensity,
      })
    );
    this.enemyMaskMat = resourceManager.trackMaterial(
      new THREE.MeshStandardMaterial({
        color: 0x262922, // Dark olive-charcoal tactical face mask
        roughness: 0.94,
        metalness: 0.0,
        envMapIntensity: envIntensity,
      })
    );
    this.enemySkinMat = resourceManager.trackMaterial(
      new THREE.MeshStandardMaterial({
        color: 0xbc8c6d,
        roughness: 0.77,
        metalness: 0.0,
        envMapIntensity: envIntensity,
      })
    );
    this.enemyWeaponMat = resourceManager.trackMaterial(
      new THREE.MeshStandardMaterial({
        color: 0x383f47, // Brushed dark gunmetal rifle
        roughness: 0.35,
        metalness: 0.74,
        envMapIntensity: envIntensity,
      })
    );
    this.muzzleFlashMat = resourceManager.trackMaterial(
      new THREE.MeshBasicMaterial({
        color: 0xffc864,
        transparent: true,
        opacity: 0.9,
        depthWrite: false,
      })
    );
    this.healCrossMat = resourceManager.trackMaterial(
      new THREE.MeshBasicMaterial({
        color: 0x34d399,
        transparent: true,
        opacity: 0.92,
      })
    );
    this.medkitCaseMat = resourceManager.trackMaterial(
      new THREE.MeshStandardMaterial({
        color: 0x1e3a2f,
        roughness: 0.55,
        metalness: 0.12,
        envMapIntensity: envIntensity,
      })
    );

    // Hostage civilian palette: slate-blue jacket, warm beige inner collar, denim trousers
    this.hostageJacketMat = resourceManager.trackMaterial(
      new THREE.MeshStandardMaterial({
        color: 0x5c7388, // Distinct civilian slate-blue jacket
        roughness: 0.85,
        metalness: 0.02,
        envMapIntensity: envIntensity,
      })
    );
    this.hostageShirtMat = resourceManager.trackMaterial(
      new THREE.MeshStandardMaterial({
        color: 0xd0c7b6, // Soft khaki inner shirt
        roughness: 0.88,
        metalness: 0.0,
        envMapIntensity: envIntensity,
      })
    );
    this.hostagePantsMat = resourceManager.trackMaterial(
      new THREE.MeshStandardMaterial({
        color: 0x2e4054, // Civilian navy/denim trousers
        roughness: 0.9,
        metalness: 0.02,
        envMapIntensity: envIntensity,
      })
    );
    this.hostageHairMat = resourceManager.trackMaterial(
      new THREE.MeshStandardMaterial({
        color: 0x2a231e,
        roughness: 0.88,
        metalness: 0.0,
        envMapIntensity: envIntensity,
      })
    );
    this.hostageShoeMat = resourceManager.trackMaterial(
      new THREE.MeshStandardMaterial({
        color: 0x4f4b46,
        roughness: 0.82,
        metalness: 0.04,
        envMapIntensity: envIntensity,
      })
    );
    this.hostageSkinMat = resourceManager.trackMaterial(
      new THREE.MeshStandardMaterial({
        color: 0xc99c7e,
        roughness: 0.76,
        metalness: 0.0,
        envMapIntensity: envIntensity,
      })
    );
    this.friendlyUniformMat = resourceManager.trackMaterial(
      new THREE.MeshStandardMaterial({
        color: 0x5c734e, // Friendly US Army ranger green BDU
        map: this.fabricWeaveTex,
        roughness: 0.86,
        metalness: 0.02,
        envMapIntensity: envIntensity,
      })
    );

    // Build shared contoured geometries once (segment counts tuned for Android 2GB RAM)
    this.pelvisGeo = this.trackGeo(new THREE.CapsuleGeometry(0.112, 0.135, 3, 8));
    this.pelvisGeo.rotateZ(Math.PI / 2);

    this.beltGeo = this.trackGeo(new THREE.CylinderGeometry(0.15, 0.155, 0.06, 10, 1));
    this.torsoGeo = this.trackGeo(new THREE.CylinderGeometry(0.16, 0.132, 0.42, 10, 1));
    this.shouldersGeo = this.trackGeo(new THREE.CapsuleGeometry(0.068, 0.28, 3, 8));
    this.shouldersGeo.rotateZ(Math.PI / 2);

    this.vestGeo = this.trackGeo(new THREE.CylinderGeometry(0.174, 0.155, 0.34, 10, 1));
    this.pouchGeo = this.trackGeo(new THREE.CapsuleGeometry(0.032, 0.14, 2, 6));
    this.pouchGeo.rotateZ(Math.PI / 2);
    this.backPackGeo = this.trackGeo(new THREE.CapsuleGeometry(0.062, 0.15, 3, 6));

    this.neckGeo = this.trackGeo(new THREE.CylinderGeometry(0.05, 0.058, 0.1, 8, 1));
    this.headGeo = this.trackGeo(new THREE.SphereGeometry(0.104, 10, 8));
    this.helmetGeo = this.trackGeo(
      new THREE.SphereGeometry(0.123, 10, 7, 0, Math.PI * 2, 0, Math.PI * 0.64)
    );
    this.goggleGeo = this.trackGeo(new THREE.CylinderGeometry(0.11, 0.11, 0.042, 10, 1));
    this.maskGeo = this.trackGeo(new THREE.CylinderGeometry(0.098, 0.09, 0.11, 10, 1));
    this.hairCapGeo = this.trackGeo(
      new THREE.SphereGeometry(0.109, 10, 7, 0, Math.PI * 2, 0, Math.PI * 0.58)
    );

    this.upperArmGeo = this.trackGeo(new THREE.CapsuleGeometry(0.045, 0.21, 3, 7));
    this.forearmGeo = this.trackGeo(new THREE.CapsuleGeometry(0.037, 0.19, 3, 7));
    this.handGeo = this.trackGeo(new THREE.SphereGeometry(0.04, 7, 5));
    this.elbowPadGeo = this.trackGeo(new THREE.SphereGeometry(0.042, 6, 5));

    this.thighGeo = this.trackGeo(new THREE.CapsuleGeometry(0.07, 0.29, 3, 7));
    this.shinGeo = this.trackGeo(new THREE.CapsuleGeometry(0.054, 0.28, 3, 7));
    this.kneePadGeo = this.trackGeo(new THREE.SphereGeometry(0.06, 6, 5));
    this.bootShaftGeo = this.trackGeo(new THREE.CylinderGeometry(0.054, 0.056, 0.135, 8, 1));
    this.footGeo = this.trackGeo(new THREE.CapsuleGeometry(0.05, 0.115, 3, 7));
    this.footGeo.rotateX(Math.PI / 2);

    // Lightweight Enemy Assault Carbine geometries (3 parts)
    this.rifleReceiverGeo = this.trackGeo(new THREE.BoxGeometry(0.046, 0.078, 0.42));
    this.rifleBarrelGeo = this.trackGeo(new THREE.CylinderGeometry(0.012, 0.016, 0.34, 7, 1));
    this.rifleBarrelGeo.rotateX(Math.PI / 2);
    this.rifleMagGeo = this.trackGeo(new THREE.BoxGeometry(0.026, 0.15, 0.055));
    this.muzzleFlashGeo = this.trackGeo(new THREE.OctahedronGeometry(0.065, 0));
    this.healCrossBarGeo = this.trackGeo(new THREE.BoxGeometry(0.16, 0.044, 0.044));
    this.medkitCaseGeo = this.trackGeo(new THREE.BoxGeometry(0.32, 0.13, 0.24));
    this.medkitStripeGeo = this.trackGeo(new THREE.BoxGeometry(0.15, 0.02, 0.05));
  }

  private trackGeo<T extends THREE.BufferGeometry>(geo: T): T {
    return this.resourceManager.trackGeometry(geo);
  }

  private createCompactWeaveTexture(): THREE.CanvasTexture {
    const size = 128;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      // Distinct hostile olive-tan base
      ctx.fillStyle = '#626348';
      ctx.fillRect(0, 0, size, size);

      // Sharp dark olive-brown camo patches
      ctx.fillStyle = '#3b412c';
      ctx.fillRect(6, 10, 38, 22);
      ctx.fillRect(64, 42, 42, 24);
      ctx.fillRect(16, 86, 36, 22);

      // Arid tan-khaki contrast patches
      ctx.fillStyle = '#877858';
      ctx.fillRect(48, 12, 34, 18);
      ctx.fillRect(10, 50, 32, 20);
      ctx.fillRect(72, 88, 38, 24);

      // Charcoal breakup micro-flecks
      ctx.fillStyle = '#282a20';
      for (let i = 0; i < 24; i++) {
        ctx.fillRect((i * 41 + 9) % (size - 8), (i * 71 + 13) % (size - 6), 8 + (i % 3) * 3, 5 + (i % 2) * 3);
      }

      // Subtle military ripstop crosshatch
      ctx.strokeStyle = 'rgba(26, 28, 20, 0.16)';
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
    return tex;
  }

  private createVestWebbingTexture(): THREE.CanvasTexture {
    const size = 128;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#7e6a4c';
      ctx.fillRect(0, 0, size, size);
      for (let y = 6; y < size; y += 20) {
        ctx.fillStyle = '#63523a';
        ctx.fillRect(0, y, size, 10);
        ctx.fillStyle = 'rgba(255, 246, 228, 0.16)';
        ctx.fillRect(0, y, size, 1.5);
        ctx.fillStyle = 'rgba(22, 18, 12, 0.28)';
        ctx.fillRect(0, y + 9, size, 1.5);
        ctx.fillStyle = 'rgba(22, 18, 12, 0.45)';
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
    return tex;
  }

  private createContactShadowTexture(): THREE.CanvasTexture {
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
    return tex;
  }

  public applyPreset(preset: GraphicsPresetConfig): void {
    const envIntensity = preset.environmentReflections ? preset.environmentIntensity : 0;
    const allMats = [
      this.enemyUniformMat,
      this.enemyVestMat,
      this.enemyHelmetMat,
      this.enemyGearMat,
      this.enemyMaskMat,
      this.enemySkinMat,
      this.enemyWeaponMat,
      this.medkitCaseMat,
      this.hostageJacketMat,
      this.hostageShirtMat,
      this.hostagePantsMat,
      this.hostageHairMat,
      this.hostageShoeMat,
      this.hostageSkinMat,
      this.friendlyUniformMat,
    ];
    for (let i = 0; i < allMats.length; i++) {
      allMats[i].envMapIntensity = envIntensity;
      allMats[i].needsUpdate = true;
    }
  }

  private createHealIndicatorGroup(): THREE.Group {
    const group = new THREE.Group();
    group.position.set(0, 1.98, 0);
    group.visible = false;

    const horiz = new THREE.Mesh(this.healCrossBarGeo, this.healCrossMat);
    horiz.castShadow = false;
    horiz.receiveShadow = false;
    group.add(horiz);

    const vert = new THREE.Mesh(this.healCrossBarGeo, this.healCrossMat);
    vert.rotation.z = Math.PI * 0.5;
    vert.castShadow = false;
    vert.receiveShadow = false;
    group.add(vert);

    return group;
  }

  public buildMedkitPickupGroup(): THREE.Group {
    const group = new THREE.Group();
    group.visible = false;

    const box = new THREE.Mesh(this.medkitCaseGeo, this.medkitCaseMat);
    box.castShadow = false;
    box.receiveShadow = true;
    group.add(box);

    const crossA = new THREE.Mesh(this.medkitStripeGeo, this.healCrossMat);
    crossA.position.y = 0.068;
    group.add(crossA);

    const crossB = new THREE.Mesh(this.medkitStripeGeo, this.healCrossMat);
    crossB.position.y = 0.068;
    crossB.rotation.y = Math.PI * 0.5;
    group.add(crossB);

    return group;
  }

  public buildEnemySoldierRig(
    id: string,
    preset: GraphicsPresetConfig
  ): EnemySoldierRig {
    const tuning = NPC_PRESET_TUNING[preset.id];
    if (this.militaryModelAsset) {
      try {
        const adapter = new MilitaryBipedRigAdapter(
          `Enemy_${id}`,
          this.militaryModelAsset,
          this.resourceManager,
          preset,
          true,
          tuning.castShadows,
          { geo: this.enemyShadowGeo, mat: this.enemyShadowMat }
        );
        const rig = adapter.rig;

        const weaponGroup = new THREE.Group();
        const recMesh = new THREE.Mesh(this.rifleReceiverGeo, this.enemyWeaponMat);
        recMesh.castShadow = tuning.castShadows;
        recMesh.receiveShadow = true;
        recMesh.position.set(0, 0.02, 0.09);
        weaponGroup.add(recMesh);

        const barrelMesh = new THREE.Mesh(this.rifleBarrelGeo, this.enemyWeaponMat);
        barrelMesh.castShadow = tuning.castShadows;
        barrelMesh.receiveShadow = true;
        barrelMesh.position.set(0, 0.032, 0.42);
        weaponGroup.add(barrelMesh);

        const magMesh = new THREE.Mesh(this.rifleMagGeo, this.enemyGearMat);
        magMesh.castShadow = tuning.castShadows;
        magMesh.receiveShadow = true;
        magMesh.position.set(0, -0.065, 0.12);
        magMesh.rotation.x = 0.16;
        weaponGroup.add(magMesh);

        const muzzleAnchor = new THREE.Object3D();
        muzzleAnchor.position.set(0, 0.032, 0.6);
        weaponGroup.add(muzzleAnchor);

        const muzzleFlashMesh = new THREE.Mesh(this.muzzleFlashGeo, this.muzzleFlashMat);
        muzzleFlashMesh.visible = false;
        muzzleFlashMesh.castShadow = false;
        muzzleFlashMesh.receiveShadow = false;
        muzzleAnchor.add(muzzleFlashMesh);

        rig.weaponMount.add(weaponGroup);
        rig.allMeshes.push(recMesh, barrelMesh, magMesh);

        const healIndicatorGroup = this.createHealIndicatorGroup();
        rig.root.add(healIndicatorGroup);

        return {
          ...rig,
          weaponGroup,
          muzzleAnchor,
          muzzleFlashMesh,
          healIndicatorGroup,
        };
      } catch (err) {
        console.warn(`[SharedNPCRigLibrary] Enemy_${id} falling back to procedural rig:`, err);
      }
    }

    const allMeshes: THREE.Mesh[] = [];
    const detailMeshes: THREE.Mesh[] = [];

    const reg = (
      geo: THREE.BufferGeometry,
      mat: THREE.Material,
      isDetail = false
    ): THREE.Mesh => {
      const m = new THREE.Mesh(geo, mat);
      m.castShadow = tuning.castShadows;
      m.receiveShadow = true;
      allMeshes.push(m);
      if (isDetail) detailMeshes.push(m);
      return m;
    };

    const root = new THREE.Group();
    root.name = `Enemy_${id}`;

    const shadowDisc = new THREE.Mesh(this.enemyShadowGeo, this.enemyShadowMat);
    shadowDisc.position.y = 0.015;
    shadowDisc.castShadow = false;
    shadowDisc.receiveShadow = false;
    root.add(shadowDisc);

    const pelvis = new THREE.Group();
    pelvis.position.set(0, 0.92, 0);
    root.add(pelvis);

    const pelvisMesh = reg(this.pelvisGeo, this.enemyUniformMat);
    pelvisMesh.scale.set(1.0, 0.95, 0.78);
    pelvis.add(pelvisMesh);

    const beltMesh = reg(this.beltGeo, this.enemyGearMat);
    beltMesh.scale.set(1.05, 1.0, 0.75);
    beltMesh.position.y = 0.06;
    pelvis.add(beltMesh);

    const spine = new THREE.Group();
    spine.position.set(0, 0.08, 0);
    pelvis.add(spine);

    const weaponMount = new THREE.Group();
    weaponMount.position.set(0.11, 0.25, 0.16);
    spine.add(weaponMount);

    // Lightweight Enemy Carbine Group
    const weaponGroup = new THREE.Group();
    const recMesh = reg(this.rifleReceiverGeo, this.enemyWeaponMat);
    recMesh.position.set(0, 0.02, 0.09);
    weaponGroup.add(recMesh);

    const barrelMesh = reg(this.rifleBarrelGeo, this.enemyWeaponMat);
    barrelMesh.position.set(0, 0.032, 0.42);
    weaponGroup.add(barrelMesh);

    const magMesh = reg(this.rifleMagGeo, this.enemyGearMat);
    magMesh.position.set(0, -0.065, 0.12);
    magMesh.rotation.x = 0.16;
    weaponGroup.add(magMesh);

    const muzzleAnchor = new THREE.Object3D();
    muzzleAnchor.position.set(0, 0.032, 0.6);
    weaponGroup.add(muzzleAnchor);

    const muzzleFlashMesh = new THREE.Mesh(this.muzzleFlashGeo, this.muzzleFlashMat);
    muzzleFlashMesh.visible = false;
    muzzleFlashMesh.castShadow = false;
    muzzleFlashMesh.receiveShadow = false;
    muzzleAnchor.add(muzzleFlashMesh);

    weaponMount.add(weaponGroup);

    const torsoMesh = reg(this.torsoGeo, this.enemyUniformMat);
    torsoMesh.scale.set(1.12, 1.0, 0.72);
    torsoMesh.position.y = 0.21;
    spine.add(torsoMesh);

    const shouldersMesh = reg(this.shouldersGeo, this.enemyUniformMat);
    shouldersMesh.position.y = 0.39;
    spine.add(shouldersMesh);

    // Tan-brown plate carrier vest (distinct contrast against player's olive/coyote silhouette)
    const vestMesh = reg(this.vestGeo, this.enemyVestMat);
    vestMesh.scale.set(1.06, 1.0, 0.85);
    vestMesh.position.y = 0.22;
    spine.add(vestMesh);

    const pouchMesh = reg(this.pouchGeo, this.enemyGearMat, true);
    pouchMesh.position.set(0, 0.14, 0.135);
    spine.add(pouchMesh);

    const backPackMesh = reg(this.backPackGeo, this.enemyVestMat, true);
    backPackMesh.scale.set(1.4, 1.0, 0.65);
    backPackMesh.position.set(0, 0.24, -0.14);
    spine.add(backPackMesh);

    const neck = new THREE.Group();
    neck.position.set(0, 0.44, 0);
    spine.add(neck);

    const neckMesh = reg(this.neckGeo, this.enemyMaskMat);
    neckMesh.position.y = 0.04;
    neck.add(neckMesh);

    const headMesh = reg(this.headGeo, this.enemySkinMat);
    headMesh.scale.set(0.92, 1.12, 1.02);
    headMesh.position.set(0, 0.165, 0.01);
    neck.add(headMesh);

    // Lower-face tactical wrap/balaclava so enemy faces read clearly as hostile forces
    const maskMesh = reg(this.maskGeo, this.enemyMaskMat);
    maskMesh.scale.set(0.96, 1.0, 1.06);
    maskMesh.position.set(0, 0.125, 0.014);
    neck.add(maskMesh);

    const helmetMesh = reg(this.helmetGeo, this.enemyHelmetMat);
    helmetMesh.scale.set(0.98, 1.04, 1.08);
    helmetMesh.position.set(0, 0.18, 0.0);
    helmetMesh.rotation.x = -0.08;
    neck.add(helmetMesh);

    const goggleMesh = reg(this.goggleGeo, this.enemyGearMat);
    goggleMesh.scale.set(0.97, 1.0, 1.05);
    goggleMesh.position.set(0, 0.195, 0.022);
    neck.add(goggleMesh);

    const buildArm = (side: -1 | 1) => {
      const shoulder = new THREE.Group();
      shoulder.position.set(side * 0.225, 0.39, 0);
      spine.add(shoulder);

      const upperArm = reg(this.upperArmGeo, this.enemyUniformMat);
      upperArm.position.set(0, -0.12, 0);
      shoulder.add(upperArm);

      const elbow = new THREE.Group();
      elbow.position.set(0, -0.255, 0);
      shoulder.add(elbow);

      const elbowPad = reg(this.elbowPadGeo, this.enemyGearMat, true);
      elbowPad.scale.set(0.9, 1.0, 0.75);
      elbowPad.position.set(0, 0, -0.02);
      elbow.add(elbowPad);

      const forearm = reg(this.forearmGeo, this.enemyUniformMat);
      forearm.position.set(0, -0.115, 0);
      elbow.add(forearm);

      const hand = reg(this.handGeo, this.enemyGearMat);
      hand.scale.set(0.75, 1.25, 0.95);
      hand.position.set(0, -0.245, 0.01);
      elbow.add(hand);

      return { shoulder, elbow };
    };

    const leftArm = buildArm(-1);
    const rightArm = buildArm(1);

    const buildLeg = (side: -1 | 1) => {
      const hip = new THREE.Group();
      hip.position.set(side * 0.105, -0.03, 0);
      pelvis.add(hip);

      const thigh = reg(this.thighGeo, this.enemyUniformMat);
      thigh.position.set(0, -0.19, 0);
      hip.add(thigh);

      const knee = new THREE.Group();
      knee.position.set(0, -0.4, 0);
      hip.add(knee);

      const kneePad = reg(this.kneePadGeo, this.enemyGearMat, true);
      kneePad.scale.set(0.95, 1.05, 0.72);
      kneePad.position.set(0, 0, 0.036);
      knee.add(kneePad);

      const shin = reg(this.shinGeo, this.enemyUniformMat);
      shin.position.set(0, -0.19, 0);
      knee.add(shin);

      const ankle = new THREE.Group();
      ankle.position.set(0, -0.39, 0);
      knee.add(ankle);

      const bootShaft = reg(this.bootShaftGeo, this.enemyGearMat);
      bootShaft.position.set(0, -0.02, 0);
      ankle.add(bootShaft);

      const bootFoot = reg(this.footGeo, this.enemyGearMat);
      bootFoot.scale.set(1.0, 0.72, 1.05);
      bootFoot.position.set(0, -0.065, 0.055);
      ankle.add(bootFoot);

      return { hip, knee, ankle };
    };

    const leftLeg = buildLeg(-1);
    const rightLeg = buildLeg(1);

    for (let i = 0; i < detailMeshes.length; i++) {
      detailMeshes[i].visible = tuning.showDetailAccents;
    }

    const healIndicatorGroup = this.createHealIndicatorGroup();
    root.add(healIndicatorGroup);

    return {
      root,
      pelvis,
      spine,
      neck,
      weaponMount,
      weaponGroup,
      muzzleAnchor,
      muzzleFlashMesh,
      healIndicatorGroup,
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
      materials: [
        this.enemyUniformMat,
        this.enemyVestMat,
        this.enemyHelmetMat,
        this.enemyGearMat,
        this.enemyMaskMat,
        this.enemySkinMat,
        this.enemyWeaponMat,
      ],
    };
  }

  public buildHostageNpcRig(
    id: string,
    preset: GraphicsPresetConfig
  ): HostageNpcRig {
    const tuning = NPC_PRESET_TUNING[preset.id];
    const allMeshes: THREE.Mesh[] = [];
    const detailMeshes: THREE.Mesh[] = [];

    const reg = (geo: THREE.BufferGeometry, mat: THREE.Material): THREE.Mesh => {
      const m = new THREE.Mesh(geo, mat);
      m.castShadow = tuning.castShadows;
      m.receiveShadow = true;
      allMeshes.push(m);
      return m;
    };

    const root = new THREE.Group();
    root.name = `Hostage_${id}`;
    // Slightly leaner civilian silhouette
    root.scale.set(0.95, 0.97, 0.95);

    const shadowDisc = new THREE.Mesh(this.hostageShadowGeo, this.hostageShadowMat);
    shadowDisc.position.y = 0.015;
    shadowDisc.castShadow = false;
    shadowDisc.receiveShadow = false;
    root.add(shadowDisc);

    const pelvis = new THREE.Group();
    pelvis.position.set(0, 0.92, 0);
    root.add(pelvis);

    const pelvisMesh = reg(this.pelvisGeo, this.hostagePantsMat);
    pelvisMesh.scale.set(0.96, 0.92, 0.76);
    pelvis.add(pelvisMesh);

    const spine = new THREE.Group();
    spine.position.set(0, 0.08, 0);
    pelvis.add(spine);

    const weaponMount = new THREE.Group();
    spine.add(weaponMount);

    const torsoMesh = reg(this.torsoGeo, this.hostageJacketMat);
    torsoMesh.scale.set(1.06, 1.0, 0.74);
    torsoMesh.position.y = 0.21;
    spine.add(torsoMesh);

    const shouldersMesh = reg(this.shouldersGeo, this.hostageJacketMat);
    shouldersMesh.scale.set(0.95, 0.95, 0.95);
    shouldersMesh.position.y = 0.39;
    spine.add(shouldersMesh);

    // Subtle civilian collar
    const collarMesh = reg(this.neckGeo, this.hostageShirtMat);
    collarMesh.scale.set(1.25, 0.55, 1.15);
    collarMesh.position.y = 0.43;
    spine.add(collarMesh);

    const neck = new THREE.Group();
    neck.position.set(0, 0.44, 0);
    spine.add(neck);

    const neckMesh = reg(this.neckGeo, this.hostageSkinMat);
    neckMesh.position.y = 0.04;
    neck.add(neckMesh);

    const headMesh = reg(this.headGeo, this.hostageSkinMat);
    headMesh.scale.set(0.9, 1.1, 1.0);
    headMesh.position.set(0, 0.165, 0.01);
    neck.add(headMesh);

    const hairMesh = reg(this.hairCapGeo, this.hostageHairMat);
    hairMesh.scale.set(0.93, 1.05, 1.02);
    hairMesh.position.set(0, 0.18, -0.005);
    hairMesh.rotation.x = -0.14;
    neck.add(hairMesh);

    const buildArm = (side: -1 | 1) => {
      const shoulder = new THREE.Group();
      shoulder.position.set(side * 0.21, 0.39, 0);
      spine.add(shoulder);

      const upperArm = reg(this.upperArmGeo, this.hostageJacketMat);
      upperArm.position.set(0, -0.12, 0);
      shoulder.add(upperArm);

      const elbow = new THREE.Group();
      elbow.position.set(0, -0.255, 0);
      shoulder.add(elbow);

      const forearm = reg(this.forearmGeo, this.hostageJacketMat);
      forearm.position.set(0, -0.115, 0);
      elbow.add(forearm);

      const hand = reg(this.handGeo, this.hostageSkinMat);
      hand.scale.set(0.75, 1.2, 0.9);
      hand.position.set(0, -0.245, 0.01);
      elbow.add(hand);

      return { shoulder, elbow };
    };

    const leftArm = buildArm(-1);
    const rightArm = buildArm(1);

    const buildLeg = (side: -1 | 1) => {
      const hip = new THREE.Group();
      hip.position.set(side * 0.1, -0.03, 0);
      pelvis.add(hip);

      const thigh = reg(this.thighGeo, this.hostagePantsMat);
      thigh.position.set(0, -0.19, 0);
      hip.add(thigh);

      const knee = new THREE.Group();
      knee.position.set(0, -0.4, 0);
      hip.add(knee);

      const shin = reg(this.shinGeo, this.hostagePantsMat);
      shin.position.set(0, -0.19, 0);
      knee.add(shin);

      const ankle = new THREE.Group();
      ankle.position.set(0, -0.39, 0);
      knee.add(ankle);

      const shoe = reg(this.footGeo, this.hostageShoeMat);
      shoe.scale.set(0.95, 0.65, 1.0);
      shoe.position.set(0, -0.065, 0.052);
      ankle.add(shoe);

      return { hip, knee, ankle };
    };

    const leftLeg = buildLeg(-1);
    const rightLeg = buildLeg(1);

    return {
      isCivilian: true,
      role: 'civilian',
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
      materials: [
        this.hostageJacketMat,
        this.hostageShirtMat,
        this.hostagePantsMat,
        this.hostageHairMat,
        this.hostageShoeMat,
        this.hostageSkinMat,
      ],
    };
  }

  public buildFriendlySoldierRig(
    id: string,
    preset: GraphicsPresetConfig
  ): HostageNpcRig {
    const tuning = NPC_PRESET_TUNING[preset.id];
    if (this.militaryModelAsset) {
      try {
        const adapter = new MilitaryBipedRigAdapter(
          `Friendly_${id}`,
          this.militaryModelAsset,
          this.resourceManager,
          preset,
          'friendly',
          tuning.castShadows,
          { geo: this.hostageShadowGeo, mat: this.hostageShadowMat }
        );
        const rig = adapter.rig;

        const weaponGroup = new THREE.Group();
        const recMesh = new THREE.Mesh(this.rifleReceiverGeo, this.enemyWeaponMat);
        recMesh.castShadow = tuning.castShadows;
        recMesh.receiveShadow = true;
        recMesh.position.set(0, 0.02, 0.09);
        weaponGroup.add(recMesh);

        const barrelMesh = new THREE.Mesh(this.rifleBarrelGeo, this.enemyWeaponMat);
        barrelMesh.castShadow = tuning.castShadows;
        barrelMesh.receiveShadow = true;
        barrelMesh.position.set(0, 0.032, 0.42);
        weaponGroup.add(barrelMesh);

        const magMesh = new THREE.Mesh(this.rifleMagGeo, this.enemyGearMat);
        magMesh.castShadow = tuning.castShadows;
        magMesh.receiveShadow = true;
        magMesh.position.set(0, -0.065, 0.12);
        magMesh.rotation.x = 0.16;
        weaponGroup.add(magMesh);

        const muzzleAnchor = new THREE.Object3D();
        muzzleAnchor.position.set(0, 0.032, 0.6);
        weaponGroup.add(muzzleAnchor);

        const muzzleFlashMesh = new THREE.Mesh(this.muzzleFlashGeo, this.muzzleFlashMat);
        muzzleFlashMesh.visible = false;
        muzzleFlashMesh.castShadow = false;
        muzzleFlashMesh.receiveShadow = false;
        muzzleAnchor.add(muzzleFlashMesh);

        rig.weaponMount.add(weaponGroup);
        rig.allMeshes.push(recMesh, barrelMesh, magMesh);

        return {
          ...rig,
          isCivilian: false,
          role: 'soldier',
          muzzleAnchor,
          muzzleFlashMesh,
        };
      } catch (err) {
        console.warn(`[SharedNPCRigLibrary] Friendly_${id} falling back to procedural rig:`, err);
      }
    }

    // Lightweight procedural friendly soldier fallback (reusing shared geometries)
    const allMeshes: THREE.Mesh[] = [];
    const detailMeshes: THREE.Mesh[] = [];

    const reg = (geo: THREE.BufferGeometry, mat: THREE.Material, isDetail = false): THREE.Mesh => {
      const m = new THREE.Mesh(geo, mat);
      m.castShadow = tuning.castShadows;
      m.receiveShadow = true;
      allMeshes.push(m);
      if (isDetail) detailMeshes.push(m);
      return m;
    };

    const root = new THREE.Group();
    root.name = `Friendly_${id}`;

    const shadowDisc = new THREE.Mesh(this.hostageShadowGeo, this.hostageShadowMat);
    shadowDisc.position.y = 0.015;
    shadowDisc.castShadow = false;
    shadowDisc.receiveShadow = false;
    root.add(shadowDisc);

    const pelvis = new THREE.Group();
    pelvis.position.set(0, 0.92, 0);
    root.add(pelvis);

    const pelvisMesh = reg(this.pelvisGeo, this.friendlyUniformMat);
    pelvisMesh.scale.set(1.0, 0.95, 0.78);
    pelvis.add(pelvisMesh);

    const beltMesh = reg(this.beltGeo, this.enemyGearMat);
    beltMesh.scale.set(1.05, 1.0, 0.75);
    beltMesh.position.y = 0.06;
    pelvis.add(beltMesh);

    const spine = new THREE.Group();
    spine.position.set(0, 0.08, 0);
    pelvis.add(spine);

    const weaponMount = new THREE.Group();
    weaponMount.position.set(0.11, 0.25, 0.16);
    spine.add(weaponMount);

    const recMesh = reg(this.rifleReceiverGeo, this.enemyWeaponMat);
    recMesh.position.set(0, 0.02, 0.09);
    weaponMount.add(recMesh);

    const barrelMesh = reg(this.rifleBarrelGeo, this.enemyWeaponMat);
    barrelMesh.position.set(0, 0.032, 0.42);
    weaponMount.add(barrelMesh);

    const magMesh = reg(this.rifleMagGeo, this.enemyGearMat);
    magMesh.position.set(0, -0.065, 0.12);
    magMesh.rotation.x = 0.16;
    weaponMount.add(magMesh);

    const muzzleAnchor = new THREE.Object3D();
    muzzleAnchor.position.set(0, 0.032, 0.6);
    weaponMount.add(muzzleAnchor);

    const muzzleFlashMesh = new THREE.Mesh(this.muzzleFlashGeo, this.muzzleFlashMat);
    muzzleFlashMesh.visible = false;
    muzzleFlashMesh.castShadow = false;
    muzzleFlashMesh.receiveShadow = false;
    muzzleAnchor.add(muzzleFlashMesh);

    const torsoMesh = reg(this.torsoGeo, this.friendlyUniformMat);
    torsoMesh.scale.set(1.12, 1.0, 0.72);
    torsoMesh.position.y = 0.21;
    spine.add(torsoMesh);

    const shouldersMesh = reg(this.shouldersGeo, this.friendlyUniformMat);
    shouldersMesh.position.y = 0.39;
    spine.add(shouldersMesh);

    const vestMesh = reg(this.vestGeo, this.enemyHelmetMat);
    vestMesh.scale.set(1.05, 1.0, 0.84);
    vestMesh.position.y = 0.22;
    spine.add(vestMesh);

    const neck = new THREE.Group();
    neck.position.set(0, 0.44, 0);
    spine.add(neck);

    const neckMesh = reg(this.neckGeo, this.hostageSkinMat);
    neckMesh.position.y = 0.04;
    neck.add(neckMesh);

    const headMesh = reg(this.headGeo, this.hostageSkinMat);
    headMesh.scale.set(0.92, 1.12, 1.02);
    headMesh.position.set(0, 0.165, 0.01);
    neck.add(headMesh);

    const helmetMesh = reg(this.helmetGeo, this.friendlyUniformMat);
    helmetMesh.scale.set(0.98, 1.04, 1.08);
    helmetMesh.position.set(0, 0.18, 0.0);
    helmetMesh.rotation.x = -0.08;
    neck.add(helmetMesh);

    const buildArm = (side: -1 | 1) => {
      const shoulder = new THREE.Group();
      shoulder.position.set(side * 0.225, 0.39, 0);
      spine.add(shoulder);

      const upperArm = reg(this.upperArmGeo, this.friendlyUniformMat);
      upperArm.position.set(0, -0.12, 0);
      shoulder.add(upperArm);

      const elbow = new THREE.Group();
      elbow.position.set(0, -0.255, 0);
      shoulder.add(elbow);

      const forearm = reg(this.forearmGeo, this.friendlyUniformMat);
      forearm.position.set(0, -0.115, 0);
      elbow.add(forearm);

      const hand = reg(this.handGeo, this.enemyGearMat);
      hand.scale.set(0.75, 1.25, 0.95);
      hand.position.set(0, -0.245, 0.01);
      elbow.add(hand);

      return { shoulder, elbow };
    };

    const leftArm = buildArm(-1);
    const rightArm = buildArm(1);

    const buildLeg = (side: -1 | 1) => {
      const hip = new THREE.Group();
      hip.position.set(side * 0.105, -0.03, 0);
      pelvis.add(hip);

      const thigh = reg(this.thighGeo, this.friendlyUniformMat);
      thigh.position.set(0, -0.19, 0);
      hip.add(thigh);

      const knee = new THREE.Group();
      knee.position.set(0, -0.4, 0);
      hip.add(knee);

      const shin = reg(this.shinGeo, this.friendlyUniformMat);
      shin.position.set(0, -0.19, 0);
      knee.add(shin);

      const ankle = new THREE.Group();
      ankle.position.set(0, -0.39, 0);
      knee.add(ankle);

      const bootShaft = reg(this.bootShaftGeo, this.enemyGearMat);
      bootShaft.position.set(0, -0.02, 0);
      ankle.add(bootShaft);

      const bootFoot = reg(this.footGeo, this.enemyGearMat);
      bootFoot.scale.set(1.0, 0.72, 1.05);
      bootFoot.position.set(0, -0.065, 0.055);
      ankle.add(bootFoot);

      return { hip, knee, ankle };
    };

    const leftLeg = buildLeg(-1);
    const rightLeg = buildLeg(1);

    return {
      isCivilian: false,
      role: 'soldier',
      muzzleAnchor,
      muzzleFlashMesh,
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
      materials: [
        this.friendlyUniformMat,
        this.enemyHelmetMat,
        this.enemyGearMat,
        this.hostageSkinMat,
        this.enemyWeaponMat,
      ],
    };
  }
}
