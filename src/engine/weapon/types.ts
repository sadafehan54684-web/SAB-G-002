import * as THREE from 'three';

export enum FireMode {
  AUTO = 'auto',
  SEMI = 'semi',
}

export interface WeaponOpticConfig {
  id: string;
  name: string;
  /** Rail mounting position relative to weapon pistol-grip origin */
  railMountOffset: THREE.Vector3;
  /** Center of optic lens / sightline relative to railMountOffset */
  sightCenterOffset: THREE.Vector3;
  /** Eye-relief distance behind sightCenterOffset along optical -Z axis for ADS camera */
  eyeReliefMeters: number;
  /** ADS camera field-of-view in degrees when using this optic */
  adsFov: number;
}

export interface OpticAttachmentHandles {
  root: THREE.Group;
  housingMesh: THREE.Mesh;
  lensMesh: THREE.Mesh;
  detailMesh: THREE.Mesh | null;
  lensMaterial: THREE.MeshStandardMaterial;
  housingMaterial: THREE.MeshStandardMaterial;
}

export interface WeaponSightAlignment {
  hasOptic: boolean;
  opticId: string | null;
  /** Active optical centerline / sightline relative to weapon pistol-grip origin */
  sightLocalOffset: THREE.Vector3;
  /** ADS camera field-of-view in degrees */
  adsFov: number;
}

export interface WeaponConfig {
  id: string;
  name: string;
  shortName: string;
  defaultFireMode: FireMode;
  damage: number;
  fireRateRpm: number;
  magazineCapacity: number;
  initialReserveAmmo: number;
  reloadDurationSec: number;
  rangeMeters: number;
  adsFov: number;
  adsLookSensitivityScale: number;
  /** Vertical weapon pitch kick (radians) per shot */
  recoilWeaponPitch: number;
  /** Backward weapon kick (meters) per shot */
  recoilWeaponKickZ: number;
  /** Camera vertical pitch recoil (radians) per shot */
  recoilCameraPitch: number;
  /** Camera horizontal yaw jitter range (radians) per shot */
  recoilCameraYaw: number;
  /** Recoil spring recovery rate */
  recoilRecoverySpeed: number;
  /** Left-hand support position relative to pistol-grip origin */
  leftHandOffset: THREE.Vector3;
  /** Barrel muzzle flash position relative to pistol-grip origin */
  muzzleOffset: THREE.Vector3;
  /** Shell ejection port position relative to pistol-grip origin */
  ejectionOffset: THREE.Vector3;
  /** Upper Picatinny rail center & Z mounting limits relative to pistol-grip origin */
  upperRailOrigin: THREE.Vector3;
  upperRailZMin: number;
  upperRailZMax: number;
  /** Backup iron-sight alignment point when no optic is mounted */
  ironSightOffset: THREE.Vector3;
  /** Optional modular rail-mounted tactical optic */
  defaultOptic?: WeaponOpticConfig;
}

export interface WeaponMountHandles {
  root: THREE.Group;
  magazineGroup: THREE.Group;
  opticAnchor: THREE.Group;
  opticHandles: OpticAttachmentHandles | null;
  /** Active optical sightline anchor (updates automatically on optic attach/detach) */
  sightAnchor: THREE.Object3D;
  muzzleAnchor: THREE.Object3D;
  ejectionAnchor: THREE.Object3D;
  leftHandTarget: THREE.Object3D;
  gunmetalMaterial: THREE.MeshStandardMaterial;
  allMeshes: THREE.Mesh[];
  detailMeshes: THREE.Mesh[];
  materials: THREE.MeshStandardMaterial[];
}

export interface Weapon {
  readonly config: WeaponConfig;
  readonly mount: WeaponMountHandles;
}

export interface WeaponHudSnapshot {
  weaponId: string;
  weaponName: string;
  ammoInMag: number;
  magazineCapacity: number;
  reserveAmmo: number;
  isReloading: boolean;
  reloadProgress: number;
  isAiming: boolean;
  hasOptic: boolean;
  scopeAlpha: number;
  fireMode: FireMode;
  crosshairSpread: number;
  hitConfirmAlpha: number;
}

export type HitSurfaceType = 'concrete' | 'metal' | 'ground' | 'target';

export interface WeaponRaycastHit {
  hit: boolean;
  distance: number;
  x: number;
  y: number;
  z: number;
  nx: number;
  ny: number;
  nz: number;
  surface: HitSurfaceType;
  targetId: string | null;
}

export interface DamageHitContext {
  damage: number;
  hitX: number;
  hitY: number;
  hitZ: number;
  dirX: number;
  dirY: number;
  dirZ: number;
  weaponId: string;
  isHeadshot?: boolean;
}

export interface DamageableTarget {
  id: string;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
  isActive: () => boolean;
  applyDamage: (context: DamageHitContext) => void;
}
