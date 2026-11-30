import * as THREE from 'three';
import { ResourceManager } from '../ResourceManager';
import { GraphicsPresetConfig } from '../types';
import {
  OpticAttachmentHandles,
  Weapon,
  WeaponOpticConfig,
  WeaponSightAlignment,
} from './types';
import {
  buildTacticalOpticAttachment,
  disposeOpticAttachment,
  updateOpticAttachmentPreset,
} from './WeaponOpticBuilder';

/**
 * Lightweight 3D TacticalOptic attachment class.
 * Owns procedural tactical scope geometry/materials, attaches cleanly to a
 * weapon's upper Picatinny rail via `mount(weapon)`, and computes world-space
 * optical eye position & orientation for dynamic ADS camera alignment.
 */
export class TacticalOptic {
  public readonly config: WeaponOpticConfig;
  public readonly handles: OpticAttachmentHandles;
  public readonly root: THREE.Group;
  public readonly sightCenterAnchor: THREE.Object3D;
  public readonly eyeReliefAnchor: THREE.Object3D;

  private readonly resourceManager: ResourceManager;
  private mountedWeapon: Weapon | null = null;
  private disposed = false;

  // Pre-allocated scratch math objects (zero per-frame heap allocations)
  private readonly scratchForward = new THREE.Vector3();
  private readonly scratchUp = new THREE.Vector3();
  private readonly scratchEyePos = new THREE.Vector3();
  private readonly scratchLookTarget = new THREE.Vector3();
  private readonly scratchMat = new THREE.Matrix4();

  constructor(
    config: WeaponOpticConfig,
    sharedHousingMaterial: THREE.MeshStandardMaterial,
    resourceManager: ResourceManager,
    preset: GraphicsPresetConfig
  ) {
    this.config = config;
    this.resourceManager = resourceManager;
    this.handles = buildTacticalOpticAttachment(
      config,
      sharedHousingMaterial,
      resourceManager,
      preset
    );
    this.root = this.handles.root;

    this.sightCenterAnchor = new THREE.Object3D();
    this.sightCenterAnchor.name = `OpticSightCenter_${config.id}`;
    this.sightCenterAnchor.position.copy(config.sightCenterOffset);
    this.root.add(this.sightCenterAnchor);

    this.eyeReliefAnchor = new THREE.Object3D();
    this.eyeReliefAnchor.name = `OpticEyeRelief_${config.id}`;
    this.eyeReliefAnchor.position.set(
      config.sightCenterOffset.x,
      config.sightCenterOffset.y,
      config.sightCenterOffset.z - config.eyeReliefMeters
    );
    this.root.add(this.eyeReliefAnchor);
  }

  /**
   * Mounts this optic onto the given weapon's upper Picatinny rail,
   * clamping Z within the rail bounds and syncing sightAnchor + alignment data.
   */
  public mount(weapon: Weapon, outAlignment?: WeaponSightAlignment): WeaponSightAlignment {
    if (this.disposed) {
      throw new Error(`Cannot mount disposed TacticalOptic (${this.config.id}).`);
    }

    if (this.mountedWeapon && this.mountedWeapon !== weapon) {
      this.unmount();
    }

    const { config: weaponConfig, mount } = weapon;
    if (mount.opticHandles && mount.opticHandles !== this.handles) {
      disposeOpticAttachment(mount.opticHandles, this.resourceManager);
      mount.opticHandles = null;
    }

    const clampedZ = THREE.MathUtils.clamp(
      this.config.railMountOffset.z,
      weaponConfig.upperRailZMin,
      weaponConfig.upperRailZMax
    );
    mount.opticAnchor.position.set(
      this.config.railMountOffset.x,
      weaponConfig.upperRailOrigin.y,
      clampedZ
    );
    mount.opticAnchor.rotation.set(0, 0, 0);
    mount.opticAnchor.add(this.root);
    mount.opticHandles = this.handles;

    mount.sightAnchor.position
      .copy(mount.opticAnchor.position)
      .add(this.config.sightCenterOffset);

    this.mountedWeapon = weapon;

    const alignment: WeaponSightAlignment = outAlignment ?? {
      hasOptic: true,
      opticId: this.config.id,
      sightLocalOffset: new THREE.Vector3(),
      adsFov: this.config.adsFov,
    };
    alignment.hasOptic = true;
    alignment.opticId = this.config.id;
    alignment.sightLocalOffset.copy(mount.sightAnchor.position);
    alignment.adsFov = this.config.adsFov;
    return alignment;
  }

  public unmount(): void {
    if (!this.mountedWeapon) {
      if (this.root.parent) {
        this.root.parent.remove(this.root);
      }
      return;
    }

    const { config: weaponConfig, mount } = this.mountedWeapon;
    if (this.root.parent) {
      this.root.parent.remove(this.root);
    }
    if (mount.opticHandles === this.handles) {
      mount.opticHandles = null;
      mount.opticAnchor.position.copy(weaponConfig.upperRailOrigin);
      mount.sightAnchor.position.copy(weaponConfig.ironSightOffset);
    }
    this.mountedWeapon = null;
  }

  public applyPreset(preset: GraphicsPresetConfig, shadowsActive: boolean): void {
    if (this.disposed) return;
    updateOpticAttachmentPreset(this.handles, preset, shadowsActive);
  }

  /**
   * Computes world-space ADS camera eye position, look target, and camera
   * quaternion aligned directly along this optic's live world orientation.
   * Assumes ancestor world matrices (e.g. soldier rig) are up to date.
   */
  public getWorldCameraAlignment(
    outEyePos: THREE.Vector3,
    outLookTarget: THREE.Vector3,
    outCamQuat: THREE.Quaternion
  ): boolean {
    if (this.disposed || !this.mountedWeapon) {
      return false;
    }

    this.root.updateWorldMatrix(true, true);
    this.eyeReliefAnchor.getWorldPosition(this.scratchEyePos);
    this.sightCenterAnchor.getWorldQuaternion(outCamQuat);

    // Weapon/optic forward is local +Z, up is local +Y.
    // Three.js PerspectiveCamera looks down local -Z, so convert via lookAt matrix.
    this.scratchForward.set(0, 0, 1).applyQuaternion(outCamQuat).normalize();
    this.scratchUp.set(0, 1, 0).applyQuaternion(outCamQuat).normalize();
    this.scratchLookTarget
      .copy(this.scratchEyePos)
      .addScaledVector(this.scratchForward, 25);

    this.scratchMat.lookAt(
      this.scratchEyePos,
      this.scratchLookTarget,
      this.scratchUp
    );
    outEyePos.copy(this.scratchEyePos);
    outLookTarget.copy(this.scratchLookTarget);
    outCamQuat.setFromRotationMatrix(this.scratchMat);
    return true;
  }

  public dispose(): void {
    if (this.disposed) return;
    this.unmount();
    disposeOpticAttachment(this.handles, this.resourceManager);
    this.disposed = true;
  }
}
