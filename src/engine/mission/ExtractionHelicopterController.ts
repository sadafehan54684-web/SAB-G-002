import * as THREE from 'three';
import { ResourceManager } from '../ResourceManager';
import { GraphicsPreset, GraphicsPresetConfig } from '../types';
import { ExtractionPointConfig } from './types';

/**
 * Lightweight primitive tactical transport helicopter (<350 triangles) for
 * Mission 2 extraction visual sequence. Zero heavy models or extra textures;
 * all geometries & materials are tracked in ResourceManager.
 */
export class ExtractionHelicopterController {
  private readonly padConfig: ExtractionPointConfig;
  private readonly root = new THREE.Group();
  private readonly bodyGroup = new THREE.Group();
  private readonly mainRotor = new THREE.Group();
  private readonly tailRotor = new THREE.Group();
  private readonly meshes: THREE.Mesh[] = [];

  private readonly hullMat: THREE.MeshStandardMaterial;
  private readonly darkMat: THREE.MeshStandardMaterial;
  private readonly glassMat: THREE.MeshStandardMaterial;
  private readonly accentMat: THREE.MeshStandardMaterial;

  private readonly startPos = new THREE.Vector3();
  private readonly stagePos = new THREE.Vector3();
  private readonly hoverPos = new THREE.Vector3();
  private readonly extractPos = new THREE.Vector3();
  private readonly currentPos = new THREE.Vector3();
  private readonly targetPos = new THREE.Vector3();

  private rotorSpin = 0;
  private hoverPhase = 0;
  private confirmedTimer = 0;

  constructor(
    scene: THREE.Scene,
    resourceManager: ResourceManager,
    padConfig: ExtractionPointConfig,
    preset: GraphicsPresetConfig
  ) {
    this.padConfig = padConfig;
    const envIntensity = preset.environmentReflections ? preset.environmentIntensity : 0;

    this.hullMat = resourceManager.trackMaterial(
      new THREE.MeshStandardMaterial({
        color: 0x3b4435, // Tactical olive-drab airframe
        roughness: 0.62,
        metalness: 0.28,
        envMapIntensity: envIntensity,
      })
    );
    this.darkMat = resourceManager.trackMaterial(
      new THREE.MeshStandardMaterial({
        color: 0x1d2226, // Rotor blades, skids, exhausts
        roughness: 0.45,
        metalness: 0.55,
        envMapIntensity: envIntensity,
      })
    );
    this.glassMat = resourceManager.trackMaterial(
      new THREE.MeshStandardMaterial({
        color: 0x1b2b36,
        roughness: 0.2,
        metalness: 0.65,
        envMapIntensity: envIntensity,
      })
    );
    this.accentMat = resourceManager.trackMaterial(
      new THREE.MeshStandardMaterial({
        color: 0xb8a358, // Tactical rescue stripe
        roughness: 0.55,
        metalness: 0.2,
        envMapIntensity: envIntensity,
      })
    );

    const addPart = (
      parent: THREE.Object3D,
      geo: THREE.BufferGeometry,
      mat: THREE.Material,
      x: number,
      y: number,
      z: number,
      rx = 0,
      ry = 0,
      rz = 0
    ): THREE.Mesh => {
      const m = new THREE.Mesh(resourceManager.trackGeometry(geo), mat);
      m.position.set(x, y, z);
      m.rotation.set(rx, ry, rz);
      m.receiveShadow = true;
      parent.add(m);
      this.meshes.push(m);
      return m;
    };

    // Main cabin fuselage + nose + turbine cowling
    addPart(this.bodyGroup, new THREE.BoxGeometry(1.75, 1.35, 3.8), this.hullMat, 0, 0.85, 0);
    addPart(this.bodyGroup, new THREE.BoxGeometry(1.5, 0.9, 1.15), this.hullMat, 0, 0.66, -2.3, 0.18, 0, 0);
    addPart(this.bodyGroup, new THREE.BoxGeometry(1.42, 0.62, 0.95), this.glassMat, 0, 1.05, -2.05, 0.34, 0, 0);
    addPart(this.bodyGroup, new THREE.BoxGeometry(1.15, 0.52, 2.2), this.hullMat, 0, 1.72, -0.15);
    addPart(this.bodyGroup, new THREE.BoxGeometry(1.78, 0.16, 2.4), this.accentMat, 0, 0.72, 0.1);

    // Tail boom & stabilizers
    addPart(this.bodyGroup, new THREE.BoxGeometry(0.48, 0.52, 3.9), this.hullMat, 0, 1.18, 3.65, -0.05, 0, 0);
    addPart(this.bodyGroup, new THREE.BoxGeometry(0.24, 1.15, 0.65), this.hullMat, 0, 1.75, 5.45, -0.25, 0, 0);
    addPart(this.bodyGroup, new THREE.BoxGeometry(1.9, 0.1, 0.45), this.hullMat, 0, 1.16, 4.75);

    // Landing skids
    const skidGeo = new THREE.CylinderGeometry(0.055, 0.055, 3.6, 6);
    skidGeo.rotateX(Math.PI / 2);
    const skidL = new THREE.Mesh(resourceManager.trackGeometry(skidGeo), this.darkMat);
    skidL.position.set(-0.98, 0.06, -0.2);
    const skidR = new THREE.Mesh(skidL.geometry, this.darkMat);
    skidR.position.set(0.98, 0.06, -0.2);
    this.bodyGroup.add(skidL, skidR);
    this.meshes.push(skidL, skidR);

    const strutGeo = resourceManager.trackGeometry(new THREE.CylinderGeometry(0.04, 0.04, 0.52, 5));
    const strutCoords: [number, number, number][] = [
      [-0.86, 0.3, -1.0],
      [-0.86, 0.3, 0.7],
      [0.86, 0.3, -1.0],
      [0.86, 0.3, 0.7],
    ];
    for (let i = 0; i < strutCoords.length; i++) {
      const [sx, sy, sz] = strutCoords[i];
      const st = new THREE.Mesh(strutGeo, this.darkMat);
      st.position.set(sx, sy, sz);
      st.rotation.z = sx < 0 ? -0.34 : 0.34;
      this.bodyGroup.add(st);
      this.meshes.push(st);
    }

    // Main Rotor assembly
    this.mainRotor.position.set(0, 2.08, -0.1);
    addPart(this.mainRotor, new THREE.CylinderGeometry(0.14, 0.16, 0.32, 8), this.darkMat, 0, 0, 0);
    addPart(this.mainRotor, new THREE.BoxGeometry(7.8, 0.04, 0.24), this.darkMat, 0, 0.12, 0);
    addPart(this.mainRotor, new THREE.BoxGeometry(0.24, 0.04, 7.8), this.darkMat, 0, 0.12, 0);
    this.bodyGroup.add(this.mainRotor);

    // Tail Rotor assembly
    this.tailRotor.position.set(-0.24, 2.05, 5.55);
    addPart(this.tailRotor, new THREE.BoxGeometry(0.05, 1.35, 0.13), this.darkMat, 0, 0, 0);
    addPart(this.tailRotor, new THREE.BoxGeometry(0.05, 0.13, 1.35), this.darkMat, 0, 0, 0);
    this.bodyGroup.add(this.tailRotor);

    this.root.name = 'ExtractionHelicopter';
    this.root.add(this.bodyGroup);

    // Compute world-space flight waypoints relative to extraction pad
    this.startPos.set(padConfig.x + 14, 20, padConfig.z + 44);
    this.stagePos.set(padConfig.x + 6, 11.5, padConfig.z + 18);
    this.hoverPos.set(padConfig.x, padConfig.y + 4.5, padConfig.z);
    this.extractPos.set(padConfig.x, padConfig.y + 6.5, padConfig.z + 2);

    scene.add(this.root);
    this.applyPreset(preset);
    this.reset();
  }

  public applyPreset(preset: GraphicsPresetConfig): void {
    const envIntensity = preset.environmentReflections ? preset.environmentIntensity : 0;
    this.hullMat.envMapIntensity = envIntensity;
    this.darkMat.envMapIntensity = envIntensity;
    this.glassMat.envMapIntensity = envIntensity;
    this.accentMat.envMapIntensity = envIntensity;

    const castShadow = preset.id === GraphicsPreset.HIGH && preset.shadowsEnabled;
    for (let i = 0; i < this.meshes.length; i++) {
      this.meshes[i].castShadow = castShadow;
    }
  }

  public reset(): void {
    this.root.visible = false;
    this.currentPos.copy(this.startPos);
    this.targetPos.copy(this.startPos);
    this.root.position.copy(this.startPos);
    this.root.rotation.set(0, -0.35, 0);
    this.bodyGroup.rotation.set(0, 0, 0);
    this.rotorSpin = 0;
    this.hoverPhase = 0;
    this.confirmedTimer = 0;
  }

  public update(
    dt: number,
    extractionUnlocked: boolean,
    defenseActive: boolean,
    defenseProgress: number,
    confirmed: boolean
  ): void {
    if (!extractionUnlocked && !confirmed) {
      if (this.root.visible) {
        this.root.visible = false;
      }
      return;
    }

    if (!this.root.visible) {
      this.root.visible = true;
      this.currentPos.copy(this.startPos);
    }

    this.rotorSpin = (this.rotorSpin + dt * 22) % (Math.PI * 2);
    this.hoverPhase += dt * 1.8;
    this.mainRotor.rotation.y = this.rotorSpin;
    this.tailRotor.rotation.x = this.rotorSpin * 1.4;

    if (confirmed) {
      this.confirmedTimer += dt;
      this.targetPos.copy(this.extractPos);
    } else if (defenseActive || defenseProgress > 0.02) {
      // Smoothly descend from staging altitude down to extraction hover
      const descAlpha = Math.min(1, 0.25 + defenseProgress * 0.95);
      this.targetPos.lerpVectors(this.stagePos, this.hoverPos, descAlpha);
    } else {
      this.targetPos.copy(this.stagePos);
    }

    const lerpRate = 1 - Math.exp(-dt * (defenseActive ? 1.85 : 0.95));
    this.currentPos.lerp(this.targetPos, lerpRate);

    this.root.position.set(
      this.currentPos.x,
      this.currentPos.y + Math.sin(this.hoverPhase) * 0.14,
      this.currentPos.z
    );

    // Subtle realistic pitch & roll into hover
    const forwardDelta = this.targetPos.z - this.currentPos.z;
    const pitchTarget = THREE.MathUtils.clamp(forwardDelta * 0.015, -0.14, 0.08);
    const rollTarget = Math.sin(this.hoverPhase * 0.7) * 0.035;
    this.bodyGroup.rotation.x = THREE.MathUtils.damp(this.bodyGroup.rotation.x, pitchTarget, 4, dt);
    this.bodyGroup.rotation.z = THREE.MathUtils.damp(this.bodyGroup.rotation.z, rollTarget, 4, dt);

    // Turn nose toward compound approach / south-west exit heading
    const targetYaw = Math.atan2(
      this.padConfig.x - this.currentPos.x,
      this.padConfig.z - this.currentPos.z
    );
    if (this.currentPos.distanceToSquared(this.hoverPos) > 9) {
      this.root.rotation.y = THREE.MathUtils.lerp(this.root.rotation.y, targetYaw + Math.PI, dt * 1.5);
    } else {
      this.root.rotation.y = THREE.MathUtils.lerp(this.root.rotation.y, -0.55, dt * 1.4);
    }
  }

  /**
   * Lightweight insertion sequence: chopper sweeps over the battlefield, lands at
   * the south insertion LZ for squad disembarkation, then climbs away before combat.
   */
  public updateInsertion(
    dt: number,
    elapsedSec: number,
    totalDurationSec: number,
    insertX: number,
    insertY: number,
    insertZ: number
  ): void {
    if (!this.root.visible) {
      this.root.visible = true;
    }

    this.rotorSpin = (this.rotorSpin + dt * 26) % (Math.PI * 2);
    this.hoverPhase += dt * 2.2;
    this.mainRotor.rotation.y = this.rotorSpin;
    this.tailRotor.rotation.x = this.rotorSpin * 1.5;

    const approachEnd = totalDurationSec * 0.44;
    const touchdownEnd = totalDurationSec * 0.68;

    let pitchTarget = 0;
    let rollTarget = 0;
    let yawTarget = 0.28;

    if (elapsedSec < approachEnd) {
      // Approach sweeping from north-west over the battlefield down onto South LZ
      const t = Math.min(1, elapsedSec / Math.max(0.01, approachEnd));
      const ease = 1 - Math.pow(1 - t, 2.4);
      const x = THREE.MathUtils.lerp(insertX - 18, insertX, ease);
      const y = THREE.MathUtils.lerp(insertY + 13.5, insertY + 0.08, ease);
      const z = THREE.MathUtils.lerp(insertZ - 42, insertZ, ease);
      this.currentPos.set(x, y, z);
      pitchTarget = THREE.MathUtils.lerp(-0.18, 0.03, ease);
      rollTarget = THREE.MathUtils.lerp(0.14, 0.0, ease);
      yawTarget = THREE.MathUtils.lerp(Math.PI * 0.85, Math.PI * 0.96, ease);
    } else if (elapsedSec < touchdownEnd) {
      // Touchdown & quick squad deployment
      this.currentPos.set(
        insertX,
        insertY + 0.04 + Math.sin(this.hoverPhase * 1.4) * 0.03,
        insertZ
      );
      pitchTarget = 0.01;
      rollTarget = Math.sin(this.hoverPhase) * 0.015;
      yawTarget = Math.PI * 0.96;
    } else {
      // Climb out south-east to clear the LZ
      const t = Math.min(
        1,
        (elapsedSec - touchdownEnd) / Math.max(0.01, totalDurationSec - touchdownEnd)
      );
      const ease = t * t;
      const x = THREE.MathUtils.lerp(insertX, insertX + 34, ease);
      const y = THREE.MathUtils.lerp(insertY + 0.08, insertY + 24, ease);
      const z = THREE.MathUtils.lerp(insertZ, insertZ + 44, ease);
      this.currentPos.set(x, y, z);
      pitchTarget = THREE.MathUtils.lerp(-0.04, -0.22, ease);
      rollTarget = THREE.MathUtils.lerp(0, -0.16, ease);
      yawTarget = Math.PI * 0.8;
    }

    this.root.position.copy(this.currentPos);
    this.root.rotation.y = yawTarget;
    this.bodyGroup.rotation.x = THREE.MathUtils.damp(this.bodyGroup.rotation.x, pitchTarget, 7, dt);
    this.bodyGroup.rotation.z = THREE.MathUtils.damp(this.bodyGroup.rotation.z, rollTarget, 7, dt);
  }

  /**
   * Final extraction touchdown, boarding pause, and liftoff sequence.
   */
  public updateBoardingDepart(dt: number, boardingProgress: number): void {
    if (!this.root.visible) {
      this.root.visible = true;
    }
    this.rotorSpin = (this.rotorSpin + dt * 26) % (Math.PI * 2);
    this.hoverPhase += dt * 2.0;
    this.mainRotor.rotation.y = this.rotorSpin;
    this.tailRotor.rotation.x = this.rotorSpin * 1.5;

    const p = THREE.MathUtils.clamp(boardingProgress, 0, 1);
    if (p < 0.65) {
      // Settle onto extraction pad for boarding
      const t = p / 0.65;
      this.targetPos.set(
        this.padConfig.x,
        THREE.MathUtils.lerp(this.padConfig.y + 3.2, this.padConfig.y + 0.08, t),
        this.padConfig.z
      );
      this.currentPos.lerp(this.targetPos, 1 - Math.exp(-dt * 5));
      this.bodyGroup.rotation.x = THREE.MathUtils.damp(this.bodyGroup.rotation.x, 0.02, 5, dt);
      this.bodyGroup.rotation.z = THREE.MathUtils.damp(this.bodyGroup.rotation.z, 0, 5, dt);
    } else {
      // Liftoff climbing east-north-east
      const liftT = (p - 0.65) / 0.35;
      const ease = liftT * liftT;
      this.currentPos.set(
        this.padConfig.x + ease * 18,
        this.padConfig.y + 0.1 + ease * 14,
        this.padConfig.z - ease * 16
      );
      this.bodyGroup.rotation.x = THREE.MathUtils.damp(this.bodyGroup.rotation.x, -0.18, 5, dt);
      this.bodyGroup.rotation.z = THREE.MathUtils.damp(this.bodyGroup.rotation.z, 0.1, 5, dt);
    }

    this.root.position.copy(this.currentPos);
    this.root.rotation.y = THREE.MathUtils.lerp(this.root.rotation.y, -0.65, dt * 2);
  }

  public dispose(scene: THREE.Scene): void {
    scene.remove(this.root);
    this.meshes.length = 0;
  }
}
