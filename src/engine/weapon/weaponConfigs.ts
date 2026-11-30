import * as THREE from 'three';
import { FireMode, WeaponConfig, WeaponOpticConfig } from './types';

export const VX4_TACTICAL_OPTIC: WeaponOpticConfig = {
  id: 'vx4-tactical-scope',
  name: 'VX-4 2x Tactical Combat Scope',
  // Sits directly on top of the VX-4 upper Picatinny rail (y = 0.085)
  railMountOffset: new THREE.Vector3(0, 0.085, 0.055),
  sightCenterOffset: new THREE.Vector3(0, 0.038, 0.002),
  eyeReliefMeters: 0.145,
  adsFov: 26,
};

export const ASSAULT_RIFLE_VX4: WeaponConfig = {
  id: 'vx4-carbine',
  name: 'VX-4 Tactical Carbine',
  shortName: 'VX-4',
  defaultFireMode: FireMode.AUTO,
  damage: 28,
  fireRateRpm: 650,
  magazineCapacity: 30,
  initialReserveAmmo: 120,
  reloadDurationSec: 1.85,
  rangeMeters: 95,
  adsFov: 38,
  adsLookSensitivityScale: 0.66,
  recoilWeaponPitch: 0.036,
  recoilWeaponKickZ: 0.022,
  recoilCameraPitch: 0.011,
  recoilCameraYaw: 0.0042,
  recoilRecoverySpeed: 11.5,
  // Relative to pistol-grip origin (rifle barrel points along +Z)
  leftHandOffset: new THREE.Vector3(0, 0.022, 0.185),
  muzzleOffset: new THREE.Vector3(0, 0.048, 0.545),
  ejectionOffset: new THREE.Vector3(0.026, 0.052, 0.045),
  upperRailOrigin: new THREE.Vector3(0, 0.085, 0.055),
  upperRailZMin: -0.025,
  upperRailZMax: 0.235,
  ironSightOffset: new THREE.Vector3(0, 0.092, -0.042),
  defaultOptic: VX4_TACTICAL_OPTIC,
};
