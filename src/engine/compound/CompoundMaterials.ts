import * as THREE from 'three';
import { LoadedFoundationAssets } from '../AssetLoader';
import { ResourceManager } from '../ResourceManager';
import { GraphicsPreset, GraphicsPresetConfig } from '../types';

export interface BumpMaterialBinding {
  material: THREE.MeshStandardMaterial;
  texture: THREE.Texture;
  scale: number;
}

export interface CompoundMaterialSet {
  exteriorConcrete: THREE.MeshStandardMaterial;
  concreteTrim: THREE.MeshStandardMaterial;
  interiorWall: THREE.MeshStandardMaterial;
  interiorFloor: THREE.MeshStandardMaterial;
  roofSurface: THREE.MeshStandardMaterial;
  asphalt: THREE.MeshStandardMaterial;
  courtyardGround: THREE.MeshStandardMaterial;
  darkSteel: THREE.MeshStandardMaterial;
  oliveMetal: THREE.MeshStandardMaterial;
  windowGlass: THREE.MeshStandardMaterial;
  hazardMarking: THREE.MeshStandardMaterial;
  whiteMarking: THREE.MeshStandardMaterial;
  emissiveFixture: THREE.MeshStandardMaterial;
  bark: THREE.MeshStandardMaterial;
  foliage: THREE.MeshStandardMaterial;
  allPbrMaterials: THREE.MeshStandardMaterial[];
  bumpBindings: BumpMaterialBinding[];
  trackedTextures: THREE.CanvasTexture[];
}

export function createCompoundMaterials(
  assets: LoadedFoundationAssets,
  resourceManager: ResourceManager,
  preset: GraphicsPresetConfig
): CompoundMaterialSet {
  const envIntensity = preset.environmentReflections
    ? preset.environmentIntensity
    : 0;
  const allowBump = preset.id !== GraphicsPreset.LOW;

  const exteriorConcrete = resourceManager.trackMaterial(
    new THREE.MeshStandardMaterial({
      map: assets.exteriorConcreteTexture,
      bumpMap: allowBump ? assets.exteriorConcreteTexture : null,
      bumpScale: 0.02,
      color: 0xdad4c5,
      roughness: 0.91,
      metalness: 0.02,
      envMapIntensity: envIntensity,
    })
  );

  const concreteTrim = resourceManager.trackMaterial(
    new THREE.MeshStandardMaterial({
      map: assets.concreteTrimTexture,
      bumpMap: allowBump ? assets.concreteTrimTexture : null,
      bumpScale: 0.012,
      color: 0xbab6ab,
      roughness: 0.87,
      metalness: 0.03,
      envMapIntensity: envIntensity,
    })
  );

  const interiorWall = resourceManager.trackMaterial(
    new THREE.MeshStandardMaterial({
      map: assets.interiorWallTexture,
      bumpMap: allowBump ? assets.interiorWallTexture : null,
      bumpScale: 0.011,
      color: 0xe2dfd4,
      roughness: 0.88,
      metalness: 0.02,
      envMapIntensity: envIntensity,
    })
  );

  const interiorFloor = resourceManager.trackMaterial(
    new THREE.MeshStandardMaterial({
      map: assets.interiorFloorTexture,
      bumpMap: allowBump ? assets.interiorFloorTexture : null,
      bumpScale: 0.015,
      color: 0xc2c6c8,
      roughness: 0.8,
      metalness: 0.05,
      envMapIntensity: envIntensity,
    })
  );

  const roofSurface = resourceManager.trackMaterial(
    new THREE.MeshStandardMaterial({
      map: assets.roofSurfaceTexture,
      bumpMap: allowBump ? assets.roofSurfaceTexture : null,
      bumpScale: 0.016,
      color: 0xa6a39a,
      roughness: 0.94,
      metalness: 0.02,
      envMapIntensity: envIntensity,
    })
  );

  const asphalt = resourceManager.trackMaterial(
    new THREE.MeshStandardMaterial({
      map: assets.asphaltRoadTexture,
      bumpMap: allowBump ? assets.asphaltRoadTexture : null,
      bumpScale: 0.018,
      color: 0xd0d4d8,
      roughness: 0.92,
      metalness: 0.02,
      envMapIntensity: envIntensity,
    })
  );

  const courtyardGround = resourceManager.trackMaterial(
    new THREE.MeshStandardMaterial({
      map: assets.courtyardGroundTexture,
      bumpMap: allowBump ? assets.courtyardGroundTexture : null,
      bumpScale: 0.024,
      color: 0xd9d2c0,
      roughness: 0.96,
      metalness: 0.0,
      envMapIntensity: envIntensity,
    })
  );

  const darkSteel = resourceManager.trackMaterial(
    new THREE.MeshStandardMaterial({
      color: 0x353d45,
      roughness: 0.38,
      metalness: 0.72,
      envMapIntensity: envIntensity,
    })
  );

  const oliveMetal = resourceManager.trackMaterial(
    new THREE.MeshStandardMaterial({
      map: assets.metalPanelTexture,
      bumpMap: allowBump ? assets.metalPanelTexture : null,
      bumpScale: 0.014,
      color: 0x768268,
      roughness: 0.52,
      metalness: 0.34,
      envMapIntensity: envIntensity,
    })
  );

  const windowGlass = resourceManager.trackMaterial(
    new THREE.MeshStandardMaterial({
      color: 0x203846,
      roughness: 0.14,
      metalness: 0.72,
      transparent: true,
      opacity: 0.44,
      depthWrite: false,
      envMapIntensity: Math.max(0.35, envIntensity * 1.35),
    })
  );

  const hazardMarking = resourceManager.trackMaterial(
    new THREE.MeshStandardMaterial({
      color: 0xd89c24,
      roughness: 0.74,
      metalness: 0.03,
      envMapIntensity: envIntensity,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    })
  );

  const whiteMarking = resourceManager.trackMaterial(
    new THREE.MeshStandardMaterial({
      color: 0xe6e5de,
      roughness: 0.78,
      metalness: 0.02,
      envMapIntensity: envIntensity,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    })
  );

  const emissiveFixture = resourceManager.trackMaterial(
    new THREE.MeshStandardMaterial({
      color: 0xeaf2fa,
      emissive: 0xd8e8f8,
      emissiveIntensity: 1.1,
      roughness: 0.3,
      metalness: 0.1,
      envMapIntensity: envIntensity,
    })
  );

  const bark = resourceManager.trackMaterial(
    new THREE.MeshStandardMaterial({
      map: assets.barkTexture,
      bumpMap: allowBump ? assets.barkTexture : null,
      bumpScale: 0.022,
      color: 0x9b8268,
      roughness: 0.94,
      metalness: 0.0,
      envMapIntensity: envIntensity,
    })
  );

  const foliage = resourceManager.trackMaterial(
    new THREE.MeshStandardMaterial({
      map: assets.foliageTexture,
      bumpMap: allowBump ? assets.foliageTexture : null,
      bumpScale: 0.018,
      color: 0x8ea874,
      roughness: 0.88,
      metalness: 0.0,
      envMapIntensity: envIntensity,
    })
  );

  const allPbrMaterials = [
    exteriorConcrete,
    concreteTrim,
    interiorWall,
    interiorFloor,
    roofSurface,
    asphalt,
    courtyardGround,
    darkSteel,
    oliveMetal,
    windowGlass,
    hazardMarking,
    whiteMarking,
    emissiveFixture,
    bark,
    foliage,
  ];

  const bumpBindings: BumpMaterialBinding[] = [
    { material: exteriorConcrete, texture: assets.exteriorConcreteTexture, scale: 0.02 },
    { material: concreteTrim, texture: assets.concreteTrimTexture, scale: 0.012 },
    { material: interiorWall, texture: assets.interiorWallTexture, scale: 0.011 },
    { material: interiorFloor, texture: assets.interiorFloorTexture, scale: 0.015 },
    { material: roofSurface, texture: assets.roofSurfaceTexture, scale: 0.016 },
    { material: asphalt, texture: assets.asphaltRoadTexture, scale: 0.018 },
    { material: courtyardGround, texture: assets.courtyardGroundTexture, scale: 0.024 },
    { material: oliveMetal, texture: assets.metalPanelTexture, scale: 0.014 },
    { material: bark, texture: assets.barkTexture, scale: 0.022 },
    { material: foliage, texture: assets.foliageTexture, scale: 0.018 },
  ];

  const trackedTextures = [
    assets.exteriorConcreteTexture,
    assets.concreteTrimTexture,
    assets.interiorWallTexture,
    assets.interiorFloorTexture,
    assets.roofSurfaceTexture,
    assets.asphaltRoadTexture,
    assets.courtyardGroundTexture,
    assets.metalPanelTexture,
    assets.barkTexture,
    assets.foliageTexture,
  ];

  return {
    exteriorConcrete,
    concreteTrim,
    interiorWall,
    interiorFloor,
    roofSurface,
    asphalt,
    courtyardGround,
    darkSteel,
    oliveMetal,
    windowGlass,
    hazardMarking,
    whiteMarking,
    emissiveFixture,
    bark,
    foliage,
    allPbrMaterials,
    bumpBindings,
    trackedTextures,
  };
}
