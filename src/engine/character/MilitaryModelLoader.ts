import * as THREE from 'three';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone as cloneSkeleton } from 'three/addons/utils/SkeletonUtils.js';
import { ResourceManager } from '../ResourceManager';
import { GraphicsPreset, GraphicsPresetConfig } from '../types';

export const MILITARY_MODEL_URL = '/models/Military_Male_05.glb';
const MODEL_LOAD_TIMEOUT_MS = 10000;

export type MilitaryCharacterVariant = 'player' | 'enemy' | 'friendly';

interface MaterialTexturePair {
  color: THREE.Texture | null;
  normal: THREE.Texture | null;
}

function getTargetTextureResolution(preset: GraphicsPreset): 256 | 512 | 1024 {
  if (preset === GraphicsPreset.LOW) return 256;
  if (preset === GraphicsPreset.MEDIUM) return 512;
  return 1024;
}

function releaseTextureMemory(
  tex: THREE.Texture | null,
  resourceManager: ResourceManager
): void {
  if (!tex) return;
  const img = tex.image as { close?: () => void } | undefined;
  if (
    typeof ImageBitmap !== 'undefined' &&
    img instanceof ImageBitmap &&
    typeof img.close === 'function'
  ) {
    try {
      img.close();
    } catch {
      // Ignore already-closed ImageBitmap
    }
  }
  resourceManager.disposeTexture(tex);
}

function downscaleTextureToCanvas(
  srcTex: THREE.Texture,
  targetSize: number,
  minFilter: THREE.MinificationTextureFilter,
  anisotropy: number,
  resourceManager: ResourceManager
): THREE.Texture {
  const image = srcTex.image as CanvasImageSource | undefined;
  if (!image) {
    return srcTex;
  }

  const canvas = document.createElement('canvas');
  canvas.width = targetSize;
  canvas.height = targetSize;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(image, 0, 0, targetSize, targetSize);
  }

  const scaled = new THREE.CanvasTexture(canvas);
  scaled.flipY = srcTex.flipY;
  scaled.colorSpace = srcTex.colorSpace;
  scaled.wrapS = srcTex.wrapS;
  scaled.wrapT = srcTex.wrapT;
  scaled.minFilter = minFilter;
  scaled.magFilter = THREE.LinearFilter;
  scaled.anisotropy = anisotropy;
  scaled.generateMipmaps = true;
  scaled.needsUpdate = true;

  return resourceManager.trackTexture(scaled);
}

async function detectWebPSupport(): Promise<boolean> {
  if (typeof createImageBitmap !== 'function') {
    return true;
  }
  try {
    // 1x1 lossless WebP probe
    const webpBytes = new Uint8Array([
      0x52, 0x49, 0x46, 0x46, 0x1a, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50,
      0x56, 0x50, 0x38, 0x4c, 0x0d, 0x00, 0x00, 0x00, 0x2f, 0x00, 0x00, 0x00,
      0x10, 0x07, 0x10, 0x11, 0x11, 0x88, 0x88, 0xfe, 0x07, 0x00,
    ]);
    const blob = new Blob([webpBytes], { type: 'image/webp' });
    const bmp = await createImageBitmap(blob);
    bmp.close();
    return true;
  } catch {
    return false;
  }
}

async function loadGltfOnce(url: string): Promise<THREE.Group> {
  if (MeshoptDecoder.ready) {
    await MeshoptDecoder.ready;
  }
  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);

  const loadPromise = loader.loadAsync(url).then((gltf) => gltf.scene);
  let timerId = 0;
  const timeoutPromise = new Promise<never>((_, reject) => {
    timerId = window.setTimeout(() => {
      reject(new Error(`Timeout loading GLB model: ${url}`));
    }, MODEL_LOAD_TIMEOUT_MS);
  });

  try {
    return await Promise.race([loadPromise, timeoutPromise]);
  } finally {
    if (timerId) {
      window.clearTimeout(timerId);
    }
  }
}

/**
 * Shared loader & preset-aware texture manager for /models/Military_Male_05.glb.
 * Loads the GLB once, shares BufferGeometry/Materials/Textures across Player and
 * Enemies, creates independent Skeleton instances per character, and strictly
 * downscales/disposes oversized textures on 2GB RAM LOW/MEDIUM presets.
 */
export class MilitaryModelAsset {
  private readonly resourceManager: ResourceManager;
  private readonly baseScene: THREE.Group;
  private readonly sharedGeometries: THREE.BufferGeometry[] = [];
  private readonly skeletons = new Set<THREE.Skeleton>();

  public readonly playerBodyMat: THREE.MeshStandardMaterial;
  public readonly playerHeadMat: THREE.MeshStandardMaterial;
  public readonly enemyBodyMat: THREE.MeshStandardMaterial;
  public readonly enemyHeadMat: THREE.MeshStandardMaterial;
  public readonly friendlyBodyMat: THREE.MeshStandardMaterial;
  public readonly friendlyHeadMat: THREE.MeshStandardMaterial;

  private bodyTextures: MaterialTexturePair;
  private headTextures: MaterialTexturePair;
  private currentResolution: 256 | 512 | 1024 = 1024;
  private hasNormalMaps = true;
  private upgradeInFlight = false;
  private disposed = false;

  private constructor(
    resourceManager: ResourceManager,
    baseScene: THREE.Group,
    playerBodyMat: THREE.MeshStandardMaterial,
    playerHeadMat: THREE.MeshStandardMaterial,
    initialPreset: GraphicsPresetConfig,
    maxHwAnisotropy: number
  ) {
    this.resourceManager = resourceManager;
    this.baseScene = baseScene;
    this.playerBodyMat = resourceManager.trackMaterial(playerBodyMat);
    this.playerHeadMat = resourceManager.trackMaterial(playerHeadMat);

    // Enemies share exact same Texture objects with a clear tan-olive contrast tint for visibility
    this.enemyBodyMat = resourceManager.trackMaterial(playerBodyMat.clone());
    this.enemyBodyMat.name = 'enemy_sm022_body';
    this.enemyBodyMat.color.setHex(0xd4cfc0);

    this.enemyHeadMat = resourceManager.trackMaterial(playerHeadMat.clone());
    this.enemyHeadMat.name = 'enemy_sm022_head';
    this.enemyHeadMat.color.setHex(0xf2eae2);

    // Friendly soldiers share exact same Texture objects with a distinct ranger sage-olive tint
    this.friendlyBodyMat = resourceManager.trackMaterial(playerBodyMat.clone());
    this.friendlyBodyMat.name = 'friendly_sm022_body';
    this.friendlyBodyMat.color.setHex(0x9fb88a);

    this.friendlyHeadMat = resourceManager.trackMaterial(playerHeadMat.clone());
    this.friendlyHeadMat.name = 'friendly_sm022_head';
    this.friendlyHeadMat.color.setHex(0xe8dfd5);

    this.bodyTextures = {
      color: playerBodyMat.map ?? null,
      normal: playerBodyMat.normalMap ?? null,
    };
    this.headTextures = {
      color: playerHeadMat.map ?? null,
      normal: playerHeadMat.normalMap ?? null,
    };

    if (this.bodyTextures.color) resourceManager.trackTexture(this.bodyTextures.color);
    if (this.bodyTextures.normal) resourceManager.trackTexture(this.bodyTextures.normal);
    if (this.headTextures.color) resourceManager.trackTexture(this.headTextures.color);
    if (this.headTextures.normal) resourceManager.trackTexture(this.headTextures.normal);

    baseScene.traverse((child) => {
      if (child instanceof THREE.Mesh && child.geometry) {
        if (!this.sharedGeometries.includes(child.geometry)) {
          // Ensure safe bounding sphere across crouch/death deformations
          child.geometry.computeBoundingSphere();
          if (child.geometry.boundingSphere) {
            child.geometry.boundingSphere.center.set(0, 0.9, 0);
            child.geometry.boundingSphere.radius = Math.max(
              child.geometry.boundingSphere.radius,
              1.65
            );
          }
          resourceManager.trackGeometry(child.geometry);
          this.sharedGeometries.push(child.geometry);
        }
      }
    });

    this.applyPresetSync(initialPreset, maxHwAnisotropy);
  }

  public static async load(
    resourceManager: ResourceManager,
    initialPreset: GraphicsPresetConfig,
    maxHwAnisotropy: number
  ): Promise<{ asset: MilitaryModelAsset | null; warning: string | null }> {
    try {
      const webpOk = await detectWebPSupport();
      if (!webpOk) {
        return {
          asset: null,
          warning: 'WebP texture decoding unsupported; using procedural soldier fallback.',
        };
      }

      const scene = await loadGltfOnce(MILITARY_MODEL_URL);

      let bodyMat: THREE.MeshStandardMaterial | null = null;
      let headMat: THREE.MeshStandardMaterial | null = null;

      scene.traverse((child) => {
        if (child instanceof THREE.SkinnedMesh) {
          const mats = Array.isArray(child.material) ? child.material : [child.material];
          for (let i = 0; i < mats.length; i++) {
            const m = mats[i];
            if (m instanceof THREE.MeshStandardMaterial) {
              if (m.name === 'sm022_body' && !bodyMat) {
                bodyMat = m;
              } else if (m.name === 'sm022_head' && !headMat) {
                headMat = m;
              }
            }
          }
        }
      });

      if (!bodyMat || !headMat) {
        return {
          asset: null,
          warning: 'Military_Male_05.glb missing expected materials; using procedural fallback.',
        };
      }

      const asset = new MilitaryModelAsset(
        resourceManager,
        scene,
        bodyMat,
        headMat,
        initialPreset,
        maxHwAnisotropy
      );
      return { asset, warning: null };
    } catch (err) {
      const reason = err instanceof Error ? err.message : 'Unknown GLB load failure';
      console.warn('[MilitaryModelAsset] Fallback active:', reason);
      return {
        asset: null,
        warning: `Failed to load ${MILITARY_MODEL_URL} (${reason}); using procedural fallback.`,
      };
    }
  }

  public cloneCharacterInstance(
    variantOrEnemy: MilitaryCharacterVariant | boolean,
    castShadows: boolean
  ): { root: THREE.Object3D; skinnedMeshes: THREE.SkinnedMesh[]; skeletons: THREE.Skeleton[] } {
    const cloned = cloneSkeleton(this.baseScene) as THREE.Group;
    const skinnedMeshes: THREE.SkinnedMesh[] = [];
    const instanceSkeletons: THREE.Skeleton[] = [];

    const variant: MilitaryCharacterVariant =
      typeof variantOrEnemy === 'boolean'
        ? variantOrEnemy
          ? 'enemy'
          : 'player'
        : variantOrEnemy;

    const targetMats =
      variant === 'enemy'
        ? [this.enemyBodyMat, this.enemyHeadMat]
        : variant === 'friendly'
          ? [this.friendlyBodyMat, this.friendlyHeadMat]
          : [this.playerBodyMat, this.playerHeadMat];

    cloned.traverse((child) => {
      if (child instanceof THREE.SkinnedMesh) {
        child.castShadow = castShadows;
        child.receiveShadow = true;
        child.frustumCulled = true;
        child.material = Array.isArray(child.material)
          ? child.material.map((mat) =>
              mat instanceof THREE.Material && mat.name === 'sm022_head'
                ? targetMats[1]
                : targetMats[0]
            )
          : targetMats[0];
        skinnedMeshes.push(child);
        if (child.skeleton && !instanceSkeletons.includes(child.skeleton)) {
          instanceSkeletons.push(child.skeleton);
          this.skeletons.add(child.skeleton);
        }
      }
    });

    return { root: cloned, skinnedMeshes, skeletons: instanceSkeletons };
  }

  public untrackSkeleton(skeleton: THREE.Skeleton): void {
    this.skeletons.delete(skeleton);
    skeleton.dispose();
  }

  public applyPreset(preset: GraphicsPresetConfig, maxHwAnisotropy: number): void {
    if (this.disposed) return;

    const targetRes = getTargetTextureResolution(preset.id);
    const wantsNormals = preset.id !== GraphicsPreset.LOW;

    // If user upgraded quality past currently held texture resolution, reload original textures once
    if (
      (targetRes > this.currentResolution || (wantsNormals && !this.hasNormalMaps)) &&
      !this.upgradeInFlight
    ) {
      this.upgradeInFlight = true;
      void this.reloadAndApplyHigherPreset(preset, maxHwAnisotropy);
      return;
    }

    this.applyPresetSync(preset, maxHwAnisotropy);
  }

  private async reloadAndApplyHigherPreset(
    preset: GraphicsPresetConfig,
    maxHwAnisotropy: number
  ): Promise<void> {
    try {
      const scene = await loadGltfOnce(MILITARY_MODEL_URL);
      let newBodyMat: THREE.MeshStandardMaterial | null = null;
      let newHeadMat: THREE.MeshStandardMaterial | null = null;

      scene.traverse((child) => {
        if (child instanceof THREE.SkinnedMesh) {
          child.geometry?.dispose();
          const mats = Array.isArray(child.material) ? child.material : [child.material];
          for (let i = 0; i < mats.length; i++) {
            const m = mats[i];
            if (m instanceof THREE.MeshStandardMaterial) {
              if (m.name === 'sm022_body') newBodyMat = m;
              else if (m.name === 'sm022_head') newHeadMat = m;
            }
          }
          if (child.skeleton) {
            child.skeleton.dispose();
          }
        }
      });

      const bodyMat = newBodyMat as THREE.MeshStandardMaterial | null;
      const headMat = newHeadMat as THREE.MeshStandardMaterial | null;

      if (this.disposed || !bodyMat || !headMat) {
        if (bodyMat) {
          releaseTextureMemory(bodyMat.map, this.resourceManager);
          releaseTextureMemory(bodyMat.normalMap, this.resourceManager);
          bodyMat.dispose();
        }
        if (headMat) {
          releaseTextureMemory(headMat.map, this.resourceManager);
          releaseTextureMemory(headMat.normalMap, this.resourceManager);
          headMat.dispose();
        }
        return;
      }

      // Dispose old lower-res textures and replace with fresh 1024x1024 source textures
      releaseTextureMemory(this.bodyTextures.color, this.resourceManager);
      releaseTextureMemory(this.bodyTextures.normal, this.resourceManager);
      releaseTextureMemory(this.headTextures.color, this.resourceManager);
      releaseTextureMemory(this.headTextures.normal, this.resourceManager);

      this.bodyTextures = {
        color: bodyMat.map ? this.resourceManager.trackTexture(bodyMat.map) : null,
        normal: bodyMat.normalMap ? this.resourceManager.trackTexture(bodyMat.normalMap) : null,
      };
      this.headTextures = {
        color: headMat.map ? this.resourceManager.trackTexture(headMat.map) : null,
        normal: headMat.normalMap ? this.resourceManager.trackTexture(headMat.normalMap) : null,
      };
      bodyMat.dispose();
      headMat.dispose();

      this.currentResolution = 1024;
      this.hasNormalMaps = true;

      this.applyPresetSync(preset, maxHwAnisotropy);
    } catch (err) {
      console.warn('[MilitaryModelAsset] Texture upgrade failed:', err);
    } finally {
      this.upgradeInFlight = false;
    }
  }

  private applyPresetSync(
    preset: GraphicsPresetConfig,
    maxHwAnisotropy: number
  ): void {
    const targetRes = getTargetTextureResolution(preset.id);
    const keepNormals = preset.id !== GraphicsPreset.LOW;
    const minFilter =
      preset.textureFiltering === 'bilinear'
        ? THREE.LinearMipmapNearestFilter
        : THREE.LinearMipmapLinearFilter;
    const anisotropy = Math.min(preset.maxAnisotropy, Math.max(1, maxHwAnisotropy));
    const envIntensity = preset.environmentReflections ? preset.environmentIntensity : 0;

    // Downscale color textures when target resolution is smaller than current
    if (targetRes < this.currentResolution) {
      if (this.bodyTextures.color) {
        const old = this.bodyTextures.color;
        this.bodyTextures.color = downscaleTextureToCanvas(
          old,
          targetRes,
          minFilter,
          anisotropy,
          this.resourceManager
        );
        releaseTextureMemory(old, this.resourceManager);
      }
      if (this.headTextures.color) {
        const old = this.headTextures.color;
        this.headTextures.color = downscaleTextureToCanvas(
          old,
          targetRes,
          minFilter,
          anisotropy,
          this.resourceManager
        );
        releaseTextureMemory(old, this.resourceManager);
      }
    }

    // Handle normal maps per preset: LOW disables & disposes normal maps; MEDIUM downscales to 512
    if (!keepNormals) {
      if (this.bodyTextures.normal) {
        releaseTextureMemory(this.bodyTextures.normal, this.resourceManager);
        this.bodyTextures.normal = null;
      }
      if (this.headTextures.normal) {
        releaseTextureMemory(this.headTextures.normal, this.resourceManager);
        this.headTextures.normal = null;
      }
      this.hasNormalMaps = false;
    } else if (targetRes < this.currentResolution) {
      if (this.bodyTextures.normal) {
        const old = this.bodyTextures.normal;
        this.bodyTextures.normal = downscaleTextureToCanvas(
          old,
          targetRes,
          minFilter,
          anisotropy,
          this.resourceManager
        );
        releaseTextureMemory(old, this.resourceManager);
      }
      if (this.headTextures.normal) {
        const old = this.headTextures.normal;
        this.headTextures.normal = downscaleTextureToCanvas(
          old,
          targetRes,
          minFilter,
          anisotropy,
          this.resourceManager
        );
        releaseTextureMemory(old, this.resourceManager);
      }
    }

    this.currentResolution = targetRes;

    // Sync filtering & anisotropy on retained textures
    const activeTextures = [
      this.bodyTextures.color,
      this.bodyTextures.normal,
      this.headTextures.color,
      this.headTextures.normal,
    ];
    for (let i = 0; i < activeTextures.length; i++) {
      const tex = activeTextures[i];
      if (!tex) continue;
      if (tex.minFilter !== minFilter || tex.anisotropy !== anisotropy) {
        tex.minFilter = minFilter;
        tex.anisotropy = anisotropy;
        tex.needsUpdate = true;
      }
    }

    // Bind active maps & environment reflection intensity to shared player/enemy materials
    this.syncMaterial(
      this.playerBodyMat,
      this.bodyTextures.color,
      this.bodyTextures.normal,
      envIntensity
    );
    this.syncMaterial(
      this.playerHeadMat,
      this.headTextures.color,
      this.headTextures.normal,
      envIntensity
    );
    this.syncMaterial(
      this.enemyBodyMat,
      this.bodyTextures.color,
      this.bodyTextures.normal,
      envIntensity
    );
    this.syncMaterial(
      this.enemyHeadMat,
      this.headTextures.color,
      this.headTextures.normal,
      envIntensity
    );
    this.syncMaterial(
      this.friendlyBodyMat,
      this.bodyTextures.color,
      this.bodyTextures.normal,
      envIntensity
    );
    this.syncMaterial(
      this.friendlyHeadMat,
      this.headTextures.color,
      this.headTextures.normal,
      envIntensity
    );
  }

  private syncMaterial(
    mat: THREE.MeshStandardMaterial,
    colorMap: THREE.Texture | null,
    normalMap: THREE.Texture | null,
    envIntensity: number
  ): void {
    mat.map = colorMap;
    mat.normalMap = normalMap;
    mat.envMapIntensity = envIntensity;
    mat.needsUpdate = true;
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;

    this.skeletons.forEach((skel) => skel.dispose());
    this.skeletons.clear();

    releaseTextureMemory(this.bodyTextures.color, this.resourceManager);
    releaseTextureMemory(this.bodyTextures.normal, this.resourceManager);
    releaseTextureMemory(this.headTextures.color, this.resourceManager);
    releaseTextureMemory(this.headTextures.normal, this.resourceManager);
    this.bodyTextures = { color: null, normal: null };
    this.headTextures = { color: null, normal: null };

    // Clean up base scene skeletons if any
    this.baseScene.traverse((child) => {
      if (child instanceof THREE.SkinnedMesh && child.skeleton) {
        child.skeleton.dispose();
      }
    });
  }
}
