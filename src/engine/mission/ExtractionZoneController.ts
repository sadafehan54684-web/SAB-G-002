import * as THREE from 'three';
import { ResourceManager } from '../ResourceManager';
import { GraphicsPreset, GraphicsPresetConfig } from '../types';
import { ExtractionPointConfig } from './types';

export interface ExtractionTickResult {
  unlocked: boolean;
  playerInZone: boolean;
  hostageInZone: boolean;
  distanceMeters: number;
  holdProgress: number;
  confirmed: boolean;
  statusText: string;
}

/**
 * Lightweight 3D tactical extraction zone pad & proximity validator.
 * Uses shared geometries/materials tracked in ResourceManager, scales accent
 * bollards per graphics preset, and strictly blocks extraction until both
 * player and rescued hostage reach the zone together.
 */
export class ExtractionZoneController {
  public readonly config: ExtractionPointConfig;
  private readonly root = new THREE.Group();
  private readonly detailGroup = new THREE.Group();

  private readonly ringMat: THREE.MeshStandardMaterial;
  private readonly padMat: THREE.MeshStandardMaterial;
  private readonly beaconMat: THREE.MeshStandardMaterial;
  private readonly detailMeshes: THREE.Mesh[] = [];

  private unlocked = false;
  private holdElapsed = 0;
  private confirmed = false;

  constructor(
    scene: THREE.Scene,
    resourceManager: ResourceManager,
    config: ExtractionPointConfig,
    preset: GraphicsPresetConfig
  ) {
    this.config = config;
    const envIntensity = preset.environmentReflections ? preset.environmentIntensity : 0;

    this.ringMat = resourceManager.trackMaterial(
      new THREE.MeshStandardMaterial({
        color: 0x8b9b4a, // Muted olive/yellow tactical ground stencil
        roughness: 0.72,
        metalness: 0.08,
        emissive: 0x2c3614,
        emissiveIntensity: 0.35,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
        envMapIntensity: envIntensity,
      })
    );

    this.padMat = resourceManager.trackMaterial(
      new THREE.MeshStandardMaterial({
        color: 0x3b4433, // Tactical olive-drab pad base
        roughness: 0.88,
        metalness: 0.05,
        transparent: true,
        opacity: 0.55,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
        envMapIntensity: envIntensity,
      })
    );

    this.beaconMat = resourceManager.trackMaterial(
      new THREE.MeshStandardMaterial({
        color: 0xc2a84f, // Muted military yellow beacon cap
        roughness: 0.5,
        metalness: 0.25,
        emissive: 0x3a300e,
        emissiveIntensity: 0.45,
        envMapIntensity: envIntensity,
      })
    );

    const outerR = config.radiusMeters;
    const innerR = Math.max(0.5, outerR - 0.18);

    // 1. Essential ground perimeter ring + inner chevron (active on ALL presets including LOW)
    const ringGeo = resourceManager.trackGeometry(new THREE.RingGeometry(innerR, outerR, 28));
    ringGeo.rotateX(-Math.PI / 2);
    const ringMesh = new THREE.Mesh(ringGeo, this.ringMat);
    ringMesh.position.y = 0.012;
    ringMesh.receiveShadow = true;
    this.root.add(ringMesh);

    const padGeo = resourceManager.trackGeometry(new THREE.CircleGeometry(innerR, 24));
    padGeo.rotateX(-Math.PI / 2);
    const padMesh = new THREE.Mesh(padGeo, this.padMat);
    padMesh.position.y = 0.008;
    padMesh.receiveShadow = true;
    this.root.add(padMesh);

    // Center "EXFIL" directional chevron pointing South
    const chevBarGeo = resourceManager.trackGeometry(new THREE.BoxGeometry(0.95, 0.014, 0.14));
    const chevL = new THREE.Mesh(chevBarGeo, this.ringMat);
    chevL.position.set(-0.28, 0.015, 0.05);
    chevL.rotation.y = 0.65;
    const chevR = new THREE.Mesh(chevBarGeo, this.ringMat);
    chevR.position.set(0.28, 0.015, 0.05);
    chevR.rotation.y = -0.65;
    this.root.add(chevL, chevR);

    // 2. Secondary Corner Tactical Marker Posts (visible on MEDIUM / HIGH presets)
    const postGeo = resourceManager.trackGeometry(new THREE.CylinderGeometry(0.045, 0.06, 0.46, 8));
    const capGeo = resourceManager.trackGeometry(new THREE.CylinderGeometry(0.055, 0.055, 0.08, 8));
    const postOffset = outerR * 0.72;
    const corners: [number, number][] = [
      [-postOffset, -postOffset],
      [postOffset, -postOffset],
      [-postOffset, postOffset],
      [postOffset, postOffset],
    ];
    for (let i = 0; i < corners.length; i++) {
      const [cx, cz] = corners[i];
      const post = new THREE.Mesh(postGeo, this.padMat);
      post.position.set(cx, 0.23, cz);
      const cap = new THREE.Mesh(capGeo, this.beaconMat);
      cap.position.set(cx, 0.49, cz);
      this.detailGroup.add(post, cap);
      this.detailMeshes.push(post, cap);
    }

    this.root.add(this.detailGroup);
    this.root.position.set(config.x, config.y, config.z);
    scene.add(this.root);

    this.applyPreset(preset);
    this.reset();
  }

  public applyPreset(preset: GraphicsPresetConfig): void {
    const envIntensity = preset.environmentReflections ? preset.environmentIntensity : 0;
    this.ringMat.envMapIntensity = envIntensity;
    this.padMat.envMapIntensity = envIntensity;
    this.beaconMat.envMapIntensity = envIntensity;

    const isLow = preset.id === GraphicsPreset.LOW;
    this.detailGroup.visible = !isLow;
    for (let i = 0; i < this.detailMeshes.length; i++) {
      this.detailMeshes[i].castShadow = preset.id === GraphicsPreset.HIGH && preset.shadowsEnabled;
    }
  }

  public reset(): void {
    this.unlocked = false;
    this.holdElapsed = 0;
    this.confirmed = false;
    this.syncVisualTone();
  }

  public setUnlocked(unlocked: boolean): void {
    if (this.unlocked !== unlocked) {
      this.unlocked = unlocked;
      this.syncVisualTone();
    }
  }

  private syncVisualTone(): void {
    if (this.unlocked) {
      this.ringMat.color.setHex(0xb8c84e);
      this.ringMat.emissive.setHex(0x475c18);
      this.ringMat.emissiveIntensity = 0.7;
      this.beaconMat.color.setHex(0xdfc050);
      this.beaconMat.emissiveIntensity = 0.85;
      this.padMat.opacity = 0.68;
    } else {
      this.ringMat.color.setHex(0x6e7853);
      this.ringMat.emissive.setHex(0x1f2414);
      this.ringMat.emissiveIntensity = 0.25;
      this.beaconMat.color.setHex(0x8c7f4d);
      this.beaconMat.emissiveIntensity = 0.25;
      this.padMat.opacity = 0.35;
    }
  }

  public update(
    dt: number,
    playerPos: THREE.Vector3,
    hostagePos: THREE.Vector3,
    hostageRescued: boolean,
    outResult: ExtractionTickResult
  ): ExtractionTickResult {
    return this.updateSquad(
      dt,
      playerPos,
      [hostagePos],
      hostageRescued,
      false,
      outResult
    );
  }

  public updateSquad(
    dt: number,
    playerPos: THREE.Vector3,
    escortPositions: readonly THREE.Vector3[],
    allEscortsRescued: boolean,
    isSoldierSquad: boolean,
    outResult: ExtractionTickResult,
    requiresEscorts = true
  ): ExtractionTickResult {
    const pDx = playerPos.x - this.config.x;
    const pDz = playerPos.z - this.config.z;
    const playerDist = Math.hypot(pDx, pDz);

    const playerInZone = playerDist <= this.config.radiusMeters;
    let escortsInZone = requiresEscorts
      ? allEscortsRescued && escortPositions.length > 0
      : true;

    if (requiresEscorts && escortsInZone) {
      for (let i = 0; i < escortPositions.length; i++) {
        const ep = escortPositions[i];
        const eDist = Math.hypot(ep.x - this.config.x, ep.z - this.config.z);
        const playerEscortDist = Math.hypot(playerPos.x - ep.x, playerPos.z - ep.z);
        const nearZoneOrPlayer =
          eDist <= this.config.hostageMaxRadiusMeters ||
          (playerInZone && playerEscortDist <= (isSoldierSquad ? 4.8 : 3.6));
        if (!nearZoneOrPlayer) {
          escortsInZone = false;
          break;
        }
      }
    }

    outResult.unlocked = this.unlocked;
    outResult.playerInZone = playerInZone;
    outResult.hostageInZone = escortsInZone;
    outResult.distanceMeters = Math.round(playerDist * 10) / 10;

    if (!this.unlocked) {
      this.holdElapsed = 0;
      outResult.holdProgress = 0;
      outResult.confirmed = false;
      outResult.statusText = playerInZone
        ? !requiresEscorts
          ? 'Download classified intel first'
          : isSoldierSquad
            ? 'Rescue both friendly soldiers first'
            : 'Complete mission objectives & rescue hostage first'
        : 'Standby';
      return outResult;
    }

    if (this.confirmed) {
      outResult.holdProgress = 1;
      outResult.confirmed = true;
      outResult.statusText = this.config.isDefenseSequence
        ? 'Helicopter Extraction Confirmed'
        : 'Extraction Confirmed';
      return outResult;
    }

    if (playerInZone && escortsInZone) {
      this.holdElapsed = Math.min(this.config.holdDurationSec, this.holdElapsed + dt);
      outResult.holdProgress = this.holdElapsed / Math.max(0.05, this.config.holdDurationSec);
      if (this.holdElapsed >= this.config.holdDurationSec) {
        this.confirmed = true;
        outResult.confirmed = true;
        outResult.statusText = this.config.isDefenseSequence
          ? 'Helicopter Extraction Confirmed'
          : 'Extraction Confirmed';
      } else {
        outResult.confirmed = false;
        if (this.config.isDefenseSequence) {
          const secsLeft = Math.max(1, Math.ceil(this.config.holdDurationSec - this.holdElapsed));
          outResult.statusText = `Defend LZ · Chopper Inbound (${secsLeft}s)`;
        } else {
          outResult.statusText = 'Securing Extraction...';
        }
      }
    } else if (playerInZone && !escortsInZone) {
      this.holdElapsed = Math.max(0, this.holdElapsed - dt * 0.75);
      outResult.holdProgress = this.holdElapsed / Math.max(0.05, this.config.holdDurationSec);
      outResult.confirmed = false;
      outResult.statusText = isSoldierSquad
        ? 'Wait for both soldiers to reach LZ'
        : 'Wait for Hostage to reach Extraction';
    } else if (this.config.isDefenseSequence && this.holdElapsed > 0) {
      this.holdElapsed = Math.max(0, this.holdElapsed - dt * 0.5);
      outResult.holdProgress = this.holdElapsed / Math.max(0.05, this.config.holdDurationSec);
      outResult.confirmed = false;
      outResult.statusText = `Return to Helicopter LZ (${Math.round(playerDist)}m)`;
    } else {
      this.holdElapsed = 0;
      outResult.holdProgress = 0;
      outResult.confirmed = false;
      outResult.statusText = `Proceed to ${this.config.isDefenseSequence ? 'LZ' : 'Extraction'} (${Math.round(playerDist)}m)`;
    }

    return outResult;
  }

  public dispose(scene: THREE.Scene): void {
    scene.remove(this.root);
    this.detailMeshes.length = 0;
  }
}
