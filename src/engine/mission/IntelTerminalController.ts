import * as THREE from 'three';
import { ResourceManager } from '../ResourceManager';
import { GraphicsPreset, GraphicsPresetConfig } from '../types';
import { IntelTerminalConfig } from './types';

export type IntelTerminalState = 'LOCKED' | 'READY' | 'DOWNLOADING' | 'COMPLETED';

export interface IntelTerminalTickResult {
  state: IntelTerminalState;
  progress: number;
  promptVisible: boolean;
  promptLabel: string;
  justStarted: boolean;
  justCompleted: boolean;
}

/**
 * Interactive 3D Intelligence Terminal inside the underground Mountain Base bunker.
 * Handles proximity detection, [E]/touch interaction trigger, timed encrypted data
 * download, and live terminal screen/beacon status colors with zero per-frame allocs.
 */
export class IntelTerminalController {
  public readonly config: IntelTerminalConfig;
  private readonly root = new THREE.Group();
  private readonly detailGroup = new THREE.Group();
  private readonly screenMat: THREE.MeshStandardMaterial;
  private readonly beaconMat: THREE.MeshStandardMaterial;
  private readonly ringMat: THREE.MeshStandardMaterial;
  private readonly detailMeshes: THREE.Mesh[] = [];

  private state: IntelTerminalState = 'LOCKED';
  private unlocked = false;
  private downloadElapsed = 0;
  private promptVisible = false;
  private promptLabel = 'Download Classified Intel';
  private pulseTime = 0;

  constructor(
    scene: THREE.Scene,
    resourceManager: ResourceManager,
    config: IntelTerminalConfig,
    preset: GraphicsPresetConfig
  ) {
    this.config = config;
    const envIntensity = preset.environmentReflections ? preset.environmentIntensity : 0;

    const chassisMat = resourceManager.trackMaterial(
      new THREE.MeshStandardMaterial({
        color: 0x262d32,
        roughness: 0.58,
        metalness: 0.52,
        envMapIntensity: envIntensity,
      })
    );

    const accentMat = resourceManager.trackMaterial(
      new THREE.MeshStandardMaterial({
        color: 0x454f43,
        roughness: 0.65,
        metalness: 0.35,
        envMapIntensity: envIntensity,
      })
    );

    this.screenMat = resourceManager.trackMaterial(
      new THREE.MeshStandardMaterial({
        color: 0xd99b26,
        emissive: 0x8a520a,
        emissiveIntensity: 0.8,
        roughness: 0.25,
        metalness: 0.15,
        envMapIntensity: envIntensity,
      })
    );

    this.beaconMat = resourceManager.trackMaterial(
      new THREE.MeshStandardMaterial({
        color: 0xd99b26,
        emissive: 0x8a520a,
        emissiveIntensity: 0.85,
        roughness: 0.3,
        metalness: 0.2,
        envMapIntensity: envIntensity,
      })
    );

    this.ringMat = resourceManager.trackMaterial(
      new THREE.MeshStandardMaterial({
        color: 0xd99b26,
        emissive: 0x5c3708,
        emissiveIntensity: 0.55,
        roughness: 0.55,
        metalness: 0.1,
        transparent: true,
        opacity: 0.72,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
      })
    );

    // Armored console pedestal & keyboard deck
    const deskBase = new THREE.Mesh(
      resourceManager.trackGeometry(new THREE.BoxGeometry(1.75, 0.92, 0.84)),
      chassisMat
    );
    deskBase.position.y = 0.46;
    deskBase.castShadow = true;
    deskBase.receiveShadow = true;
    this.root.add(deskBase);

    const consoleDeck = new THREE.Mesh(
      resourceManager.trackGeometry(new THREE.BoxGeometry(1.86, 0.1, 0.94)),
      accentMat
    );
    consoleDeck.position.set(0, 0.95, 0.04);
    this.root.add(consoleDeck);

    // Main terminal monitor screen + side encrypted drives
    const mainScreen = new THREE.Mesh(
      resourceManager.trackGeometry(new THREE.BoxGeometry(0.92, 0.52, 0.08)),
      this.screenMat
    );
    mainScreen.position.set(0, 1.32, -0.2);
    mainScreen.rotation.x = 0.12;
    this.root.add(mainScreen);

    const monitorFrame = new THREE.Mesh(
      resourceManager.trackGeometry(new THREE.BoxGeometry(1.02, 0.6, 0.06)),
      chassisMat
    );
    monitorFrame.position.set(0, 1.32, -0.23);
    monitorFrame.rotation.x = 0.12;
    this.root.add(monitorFrame);

    // Side diagnostic monitors (visible on MEDIUM / HIGH)
    const sideScreenGeo = resourceManager.trackGeometry(new THREE.BoxGeometry(0.36, 0.42, 0.06));
    const leftScreen = new THREE.Mesh(sideScreenGeo, this.screenMat);
    leftScreen.position.set(-0.68, 1.28, -0.14);
    leftScreen.rotation.y = 0.34;
    const rightScreen = new THREE.Mesh(sideScreenGeo, this.screenMat);
    rightScreen.position.set(0.68, 1.28, -0.14);
    rightScreen.rotation.y = -0.34;
    this.detailGroup.add(leftScreen, rightScreen);
    this.detailMeshes.push(leftScreen, rightScreen);

    // Beacon indicator bar above console
    const beaconBar = new THREE.Mesh(
      resourceManager.trackGeometry(new THREE.CylinderGeometry(0.08, 0.1, 0.2, 8)),
      this.beaconMat
    );
    beaconBar.position.set(0, 1.78, -0.22);
    this.root.add(beaconBar);

    // Floor interaction zone marker
    const floorRingGeo = resourceManager.trackGeometry(
      new THREE.RingGeometry(0.95, 1.12, 24)
    );
    floorRingGeo.rotateX(-Math.PI / 2);
    const floorRing = new THREE.Mesh(floorRingGeo, this.ringMat);
    floorRing.position.set(0, 0.02, 1.15);
    this.root.add(floorRing);

    this.root.add(this.detailGroup);
    this.root.position.set(config.x, config.y, config.z);
    this.root.rotation.y = config.facingYaw;
    scene.add(this.root);

    this.applyPreset(preset);
    this.reset();
  }

  public applyPreset(preset: GraphicsPresetConfig): void {
    const isLow = preset.id === GraphicsPreset.LOW;
    this.detailGroup.visible = !isLow;
    for (let i = 0; i < this.detailMeshes.length; i++) {
      this.detailMeshes[i].castShadow = preset.id === GraphicsPreset.HIGH && preset.shadowsEnabled;
    }
  }

  public reset(): void {
    this.unlocked = false;
    this.state = 'LOCKED';
    this.downloadElapsed = 0;
    this.promptVisible = false;
    this.promptLabel = 'Download Classified Intel';
    this.pulseTime = 0;
    this.syncMaterials();
  }

  public setUnlocked(unlocked: boolean): void {
    if (this.unlocked === unlocked) return;
    this.unlocked = unlocked;
    if (unlocked && this.state === 'LOCKED') {
      this.state = 'READY';
      this.syncMaterials();
    } else if (!unlocked && this.state !== 'COMPLETED') {
      this.state = 'LOCKED';
      this.syncMaterials();
    }
  }

  public getState(): IntelTerminalState {
    return this.state;
  }

  public getDownloadProgress(): number {
    if (this.state === 'COMPLETED') return 1;
    return Math.max(
      0,
      Math.min(1, this.downloadElapsed / Math.max(0.5, this.config.downloadDurationSec))
    );
  }

  public isCompleted(): boolean {
    return this.state === 'COMPLETED';
  }

  public isInteractPromptVisible(): boolean {
    return this.promptVisible;
  }

  public getInteractActionLabel(): string {
    return this.promptLabel;
  }

  public getDistanceToPlayer(playerPos: THREE.Vector3): number {
    return Math.hypot(playerPos.x - this.config.x, playerPos.z - this.config.z);
  }

  private syncMaterials(): void {
    if (this.state === 'COMPLETED') {
      this.screenMat.color.setHex(0x34d399);
      this.screenMat.emissive.setHex(0x0f766e);
      this.screenMat.emissiveIntensity = 0.9;
      this.beaconMat.color.setHex(0x34d399);
      this.beaconMat.emissive.setHex(0x059669);
      this.ringMat.color.setHex(0x34d399);
      this.ringMat.emissive.setHex(0x065f46);
      this.ringMat.opacity = 0.45;
    } else if (this.state === 'DOWNLOADING') {
      this.screenMat.color.setHex(0x38bdf8);
      this.screenMat.emissive.setHex(0x0284c7);
      this.screenMat.emissiveIntensity = 1.1;
      this.beaconMat.color.setHex(0x38bdf8);
      this.beaconMat.emissive.setHex(0x0284c7);
      this.ringMat.color.setHex(0x38bdf8);
      this.ringMat.emissive.setHex(0x0369a1);
      this.ringMat.opacity = 0.82;
    } else if (this.state === 'READY') {
      this.screenMat.color.setHex(0xfbbf24);
      this.screenMat.emissive.setHex(0xb45309);
      this.screenMat.emissiveIntensity = 0.95;
      this.beaconMat.color.setHex(0xfbbf24);
      this.beaconMat.emissive.setHex(0xb45309);
      this.ringMat.color.setHex(0xfbbf24);
      this.ringMat.emissive.setHex(0x92400e);
      this.ringMat.opacity = 0.78;
    } else {
      this.screenMat.color.setHex(0xb91c1c);
      this.screenMat.emissive.setHex(0x7f1d1d);
      this.screenMat.emissiveIntensity = 0.45;
      this.beaconMat.color.setHex(0x991b1b);
      this.beaconMat.emissive.setHex(0x450a0a);
      this.ringMat.color.setHex(0x7f1d1d);
      this.ringMat.emissive.setHex(0x450a0a);
      this.ringMat.opacity = 0.35;
    }
  }

  public update(
    dt: number,
    playerPos: THREE.Vector3,
    playerAlive: boolean,
    interactPressed: boolean,
    outResult: IntelTerminalTickResult
  ): IntelTerminalTickResult {
    this.pulseTime += dt;
    outResult.justStarted = false;
    outResult.justCompleted = false;

    const dist = this.getDistanceToPlayer(playerPos);
    const inInteractRange = dist <= this.config.interactRangeMeters;
    const inDownloadTether = dist <= this.config.interactRangeMeters * 1.65;

    if (!playerAlive || !this.unlocked) {
      this.promptVisible = false;
      this.promptLabel = 'Clear Guards First';
      outResult.state = this.state;
      outResult.progress = this.getDownloadProgress();
      outResult.promptVisible = false;
      outResult.promptLabel = this.promptLabel;
      return outResult;
    }

    if (this.state === 'COMPLETED') {
      this.promptVisible = false;
      this.promptLabel = 'Intel Downloaded';
      outResult.state = 'COMPLETED';
      outResult.progress = 1;
      outResult.promptVisible = false;
      outResult.promptLabel = this.promptLabel;
      return outResult;
    }

    if (this.state === 'READY') {
      this.promptVisible = inInteractRange;
      this.promptLabel =
        this.downloadElapsed > 0.05
          ? `Resume Download (${Math.round(this.getDownloadProgress() * 100)}%)`
          : 'Download Classified Intel';

      if (inInteractRange && interactPressed) {
        this.state = 'DOWNLOADING';
        outResult.justStarted = true;
        this.syncMaterials();
      }
    }

    if (this.state === 'DOWNLOADING') {
      if (inDownloadTether) {
        this.downloadElapsed = Math.min(
          this.config.downloadDurationSec,
          this.downloadElapsed + dt
        );
        const pct = Math.min(100, Math.round(this.getDownloadProgress() * 100));
        this.promptVisible = true;
        this.promptLabel = `Downloading Encrypted Data... ${pct}%`;
        this.beaconMat.emissiveIntensity = 0.75 + Math.sin(this.pulseTime * 9) * 0.35;

        if (this.downloadElapsed >= this.config.downloadDurationSec) {
          this.state = 'COMPLETED';
          this.promptVisible = false;
          this.promptLabel = 'Intel Recovered';
          outResult.justCompleted = true;
          this.syncMaterials();
        }
      } else {
        // Player left console tether range; pause download cleanly until they step closer
        this.state = 'READY';
        this.promptVisible = false;
        this.syncMaterials();
      }
    }

    outResult.state = this.state;
    outResult.progress = this.getDownloadProgress();
    outResult.promptVisible = this.promptVisible;
    outResult.promptLabel = this.promptLabel;
    return outResult;
  }

  public dispose(scene: THREE.Scene): void {
    scene.remove(this.root);
    this.detailMeshes.length = 0;
  }
}
