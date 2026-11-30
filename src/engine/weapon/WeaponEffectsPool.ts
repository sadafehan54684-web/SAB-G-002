import * as THREE from 'three';
import { ResourceManager } from '../ResourceManager';
import { GraphicsPreset } from '../types';

interface ImpactSlot {
  mesh: THREE.Mesh;
  timer: number;
  maxLife: number;
  baseScale: number;
}

interface SparkSlot {
  active: boolean;
  px: number;
  py: number;
  pz: number;
  vx: number;
  vy: number;
  vz: number;
  timer: number;
}

interface ShellSlot {
  active: boolean;
  px: number;
  py: number;
  pz: number;
  vx: number;
  vy: number;
  vz: number;
  rx: number;
  ry: number;
  rz: number;
  timer: number;
}

const IMPACT_POOL_SIZE = 10;
const SPARK_POOL_SIZE = 24;
const SHELL_POOL_SIZE = 10;

/**
 * Zero-allocation object pool for muzzle flash, bullet impact puffs/sparks,
 * and shell casings. Scales cleanly across LOW, MEDIUM, and HIGH presets
 * without per-shot geometry creation or dynamic point lights.
 */
export class WeaponEffectsPool {
  private readonly muzzleGroup = new THREE.Group();
  private readonly muzzleCrossMesh: THREE.Mesh;
  private readonly muzzleCoreMesh: THREE.Mesh;
  private readonly muzzleMat: THREE.MeshBasicMaterial;
  private muzzleTimer = 0;

  private readonly impactPool: ImpactSlot[] = [];
  private impactCursor = 0;
  private readonly impactMat: THREE.MeshBasicMaterial;

  private readonly sparkInstanced: THREE.InstancedMesh;
  private readonly sparks: SparkSlot[] = [];
  private sparkCursor = 0;

  private readonly shellInstanced: THREE.InstancedMesh;
  private readonly shells: ShellSlot[] = [];
  private shellCursor = 0;

  private activePreset: GraphicsPreset;
  private readonly tempObj = new THREE.Object3D();
  private readonly tempQuat = new THREE.Quaternion();
  private readonly upVec = new THREE.Vector3(0, 1, 0);
  private readonly tempNormal = new THREE.Vector3();

  constructor(
    scene: THREE.Scene,
    muzzleAnchor: THREE.Object3D,
    resourceManager: ResourceManager,
    initialPreset: GraphicsPreset
  ) {
    this.activePreset = initialPreset;

    const burstTex = this.createRadialBurstTexture(resourceManager);

    // 1. Reusable Muzzle Flash attached to barrel anchor
    this.muzzleMat = resourceManager.trackMaterial(
      new THREE.MeshBasicMaterial({
        map: burstTex,
        color: 0xffcf6b,
        transparent: true,
        opacity: 0.94,
        alphaTest: 0.03,
        depthWrite: false,
        side: THREE.DoubleSide,
      })
    );

    const flashConeGeo = resourceManager.trackGeometry(
      new THREE.ConeGeometry(0.055, 0.16, 5)
    );
    flashConeGeo.rotateX(Math.PI / 2);
    flashConeGeo.translate(0, 0, 0.08);
    this.muzzleCoreMesh = new THREE.Mesh(flashConeGeo, this.muzzleMat);

    const flashFinGeo = resourceManager.trackGeometry(
      new THREE.PlaneGeometry(0.18, 0.1)
    );
    this.muzzleCrossMesh = new THREE.Mesh(flashFinGeo, this.muzzleMat);
    this.muzzleCrossMesh.position.z = 0.04;

    this.muzzleGroup.add(this.muzzleCoreMesh, this.muzzleCrossMesh);
    this.muzzleGroup.visible = false;
    muzzleAnchor.add(this.muzzleGroup);

    // 2. Pooled Bullet Impact Flash/Dust Bursts (no per-shot allocations)
    const impactGeo = resourceManager.trackGeometry(
      new THREE.PlaneGeometry(0.24, 0.24)
    );
    this.impactMat = resourceManager.trackMaterial(
      new THREE.MeshBasicMaterial({
        map: burstTex,
        color: 0xf7d188,
        transparent: true,
        opacity: 0.88,
        alphaTest: 0.03,
        depthWrite: false,
        side: THREE.DoubleSide,
      })
    );

    for (let i = 0; i < IMPACT_POOL_SIZE; i++) {
      const mesh = new THREE.Mesh(impactGeo, this.impactMat);
      mesh.visible = false;
      scene.add(mesh);
      this.impactPool.push({ mesh, timer: 0, maxLife: 0.14, baseScale: 1.0 });
    }

    // 3. Pooled Bullet Impact Sparks (1 InstancedMesh draw call)
    const sparkGeo = resourceManager.trackGeometry(new THREE.BoxGeometry(0.025, 0.025, 0.07));
    const sparkMat = resourceManager.trackMaterial(
      new THREE.MeshBasicMaterial({
        color: 0xffd37a,
      })
    );
    this.sparkInstanced = new THREE.InstancedMesh(sparkGeo, sparkMat, SPARK_POOL_SIZE);
    this.sparkInstanced.frustumCulled = false;
    this.sparkInstanced.count = 0;
    this.sparkInstanced.visible = false;
    scene.add(this.sparkInstanced);

    for (let i = 0; i < SPARK_POOL_SIZE; i++) {
      this.sparks.push({
        active: false,
        px: 0,
        py: 0,
        pz: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        timer: 0,
      });
    }

    // 4. Pooled Ejected Brass Shell Casings (1 InstancedMesh draw call, disabled on LOW)
    const shellGeo = resourceManager.trackGeometry(
      new THREE.CylinderGeometry(0.0055, 0.0055, 0.032, 5)
    );
    const shellMat = resourceManager.trackMaterial(
      new THREE.MeshStandardMaterial({
        color: 0xc99c3c,
        roughness: 0.35,
        metalness: 0.78,
      })
    );
    this.shellInstanced = new THREE.InstancedMesh(shellGeo, shellMat, SHELL_POOL_SIZE);
    this.shellInstanced.frustumCulled = false;
    this.shellInstanced.count = 0;
    this.shellInstanced.visible = false;
    scene.add(this.shellInstanced);

    for (let i = 0; i < SHELL_POOL_SIZE; i++) {
      this.shells.push({
        active: false,
        px: 0,
        py: 0,
        pz: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        rx: 0,
        ry: 0,
        rz: 0,
        timer: 0,
      });
    }
  }

  public setPreset(preset: GraphicsPreset): void {
    this.activePreset = preset;
    if (preset === GraphicsPreset.LOW) {
      this.muzzleCrossMesh.visible = false;
      this.sparkInstanced.visible = false;
      this.sparkInstanced.count = 0;
      this.shellInstanced.visible = false;
      this.shellInstanced.count = 0;
      for (let i = 0; i < SPARK_POOL_SIZE; i++) this.sparks[i].active = false;
      for (let i = 0; i < SHELL_POOL_SIZE; i++) this.shells[i].active = false;
    } else {
      this.muzzleCrossMesh.visible = true;
    }
  }

  public triggerMuzzleFlash(): void {
    const isLow = this.activePreset === GraphicsPreset.LOW;
    this.muzzleTimer = isLow ? 0.032 : 0.045;
    this.muzzleGroup.visible = true;
    this.muzzleGroup.rotation.z = Math.random() * Math.PI * 2;
    const scale = isLow ? 0.68 : 0.88 + Math.random() * 0.28;
    this.muzzleGroup.scale.set(scale, scale, scale);
  }

  public spawnImpact(
    x: number,
    y: number,
    z: number,
    nx: number,
    ny: number,
    nz: number
  ): void {
    const slot = this.impactPool[this.impactCursor];
    this.impactCursor = (this.impactCursor + 1) % IMPACT_POOL_SIZE;

    const isLow = this.activePreset === GraphicsPreset.LOW;
    slot.maxLife = isLow ? 0.09 : 0.14;
    slot.timer = slot.maxLife;
    slot.mesh.position.set(x + nx * 0.02, y + ny * 0.02, z + nz * 0.02);

    this.tempNormal.set(nx, ny, nz).normalize();
    this.tempQuat.setFromUnitVectors(this.upVec, this.tempNormal);
    slot.mesh.quaternion.copy(this.tempQuat);
    slot.mesh.rotateX(Math.PI / 2);
    slot.mesh.rotateZ(Math.random() * Math.PI * 2);

    const baseScale = isLow ? 0.65 : 1.0;
    slot.baseScale = baseScale;
    slot.mesh.scale.set(baseScale, baseScale, baseScale);
    slot.mesh.visible = true;

    // Sparks disabled on LOW preset
    const sparkCount =
      this.activePreset === GraphicsPreset.HIGH
        ? 4
        : this.activePreset === GraphicsPreset.MEDIUM
          ? 2
          : 0;

    for (let i = 0; i < sparkCount; i++) {
      const sp = this.sparks[this.sparkCursor];
      this.sparkCursor = (this.sparkCursor + 1) % SPARK_POOL_SIZE;
      sp.active = true;
      sp.timer = 0.18 + Math.random() * 0.08;
      sp.px = x + nx * 0.03;
      sp.py = y + ny * 0.03;
      sp.pz = z + nz * 0.03;
      sp.vx = nx * (1.8 + Math.random() * 2.2) + (Math.random() - 0.5) * 2.4;
      sp.vy = ny * (1.6 + Math.random() * 2.0) + 1.0 + Math.random() * 1.4;
      sp.vz = nz * (1.8 + Math.random() * 2.2) + (Math.random() - 0.5) * 2.4;
    }
  }

  public spawnShellCasing(
    px: number,
    py: number,
    pz: number,
    rightX: number,
    rightY: number,
    rightZ: number
  ): void {
    // No shell ejection on LOW preset to protect 2GB RAM mobile frame pacing
    if (this.activePreset === GraphicsPreset.LOW) return;

    const maxActive = this.activePreset === GraphicsPreset.MEDIUM ? 5 : SHELL_POOL_SIZE;
    const slot = this.shells[this.shellCursor];
    this.shellCursor = (this.shellCursor + 1) % maxActive;

    slot.active = true;
    slot.timer = 0.75;
    slot.px = px;
    slot.py = py;
    slot.pz = pz;
    slot.vx = rightX * (1.6 + Math.random() * 0.6) + (Math.random() - 0.5) * 0.35;
    slot.vy = rightY * 1.4 + 1.5 + Math.random() * 0.45;
    slot.vz = rightZ * (1.6 + Math.random() * 0.6) + (Math.random() - 0.5) * 0.35;
    slot.rx = Math.random() * Math.PI;
    slot.ry = Math.random() * Math.PI;
    slot.rz = Math.random() * Math.PI;
  }

  public update(dt: number): void {
    // 1. Muzzle flash timer
    if (this.muzzleTimer > 0) {
      this.muzzleTimer -= dt;
      if (this.muzzleTimer <= 0) {
        this.muzzleGroup.visible = false;
      }
    }

    // 2. Impact flashes
    for (let i = 0; i < IMPACT_POOL_SIZE; i++) {
      const slot = this.impactPool[i];
      if (!slot.mesh.visible) continue;
      slot.timer -= dt;
      if (slot.timer <= 0) {
        slot.mesh.visible = false;
      } else {
        const shrink = 0.48 + 0.52 * (slot.timer / slot.maxLife);
        slot.mesh.scale.setScalar(slot.baseScale * shrink);
      }
    }

    // 3. Instanced Sparks
    if (this.activePreset !== GraphicsPreset.LOW) {
      let activeSparkCount = 0;
      for (let i = 0; i < SPARK_POOL_SIZE; i++) {
        const sp = this.sparks[i];
        if (!sp.active) continue;
        sp.timer -= dt;
        if (sp.timer <= 0) {
          sp.active = false;
          continue;
        }
        sp.vy -= 9.5 * dt;
        sp.px += sp.vx * dt;
        sp.py += sp.vy * dt;
        sp.pz += sp.vz * dt;

        this.tempObj.position.set(sp.px, sp.py, sp.pz);
        this.tempObj.rotation.set(sp.timer * 12, sp.timer * 8, 0);
        const s = Math.min(1, sp.timer * 5);
        this.tempObj.scale.set(s, s, s);
        this.tempObj.updateMatrix();
        this.sparkInstanced.setMatrixAt(activeSparkCount, this.tempObj.matrix);
        activeSparkCount++;
      }
      this.sparkInstanced.count = activeSparkCount;
      this.sparkInstanced.visible = activeSparkCount > 0;
      if (activeSparkCount > 0) {
        this.sparkInstanced.instanceMatrix.needsUpdate = true;
      }

      // 4. Instanced Shell Casings
      let activeShellCount = 0;
      for (let i = 0; i < SHELL_POOL_SIZE; i++) {
        const sh = this.shells[i];
        if (!sh.active) continue;
        sh.timer -= dt;
        if (sh.timer <= 0) {
          sh.active = false;
          continue;
        }
        sh.vy -= 11.5 * dt;
        sh.px += sh.vx * dt;
        sh.py += sh.vy * dt;
        sh.pz += sh.vz * dt;
        if (sh.py < 0.03) {
          sh.py = 0.03;
          sh.vy = Math.abs(sh.vy) * 0.35;
          sh.vx *= 0.6;
          sh.vz *= 0.6;
        }
        sh.rx += dt * 14;
        sh.ry += dt * 11;

        this.tempObj.position.set(sh.px, sh.py, sh.pz);
        this.tempObj.rotation.set(sh.rx, sh.ry, sh.rz);
        this.tempObj.scale.set(1, 1, 1);
        this.tempObj.updateMatrix();
        this.shellInstanced.setMatrixAt(activeShellCount, this.tempObj.matrix);
        activeShellCount++;
      }
      this.shellInstanced.count = activeShellCount;
      this.shellInstanced.visible = activeShellCount > 0;
      if (activeShellCount > 0) {
        this.shellInstanced.instanceMatrix.needsUpdate = true;
      }
    }
  }

  private createRadialBurstTexture(
    resourceManager: ResourceManager
  ): THREE.CanvasTexture {
    const size = 32;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      const half = size * 0.5;
      const grad = ctx.createRadialGradient(half, half, 1, half, half, half);
      grad.addColorStop(0, 'rgba(255, 250, 225, 1.0)');
      grad.addColorStop(0.32, 'rgba(255, 214, 128, 0.85)');
      grad.addColorStop(0.7, 'rgba(210, 175, 120, 0.32)');
      grad.addColorStop(1, 'rgba(180, 160, 130, 0.0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, size, size);
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return resourceManager.trackTexture(tex);
  }
}
