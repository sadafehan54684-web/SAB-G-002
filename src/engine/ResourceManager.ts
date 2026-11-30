import * as THREE from 'three';

/**
 * Tracks all allocated Three.js geometries, materials, and textures so they can be
 * cleanly disposed on scene teardown, preset rebuild, or WebGL context loss.
 */
export class ResourceManager {
  private readonly geometries = new Set<THREE.BufferGeometry>();
  private readonly materials = new Set<THREE.Material>();
  private readonly textures = new Set<THREE.Texture>();

  public trackGeometry<T extends THREE.BufferGeometry>(geometry: T): T {
    this.geometries.add(geometry);
    return geometry;
  }

  public trackMaterial<T extends THREE.Material>(material: T): T {
    this.materials.add(material);
    return material;
  }

  public trackTexture<T extends THREE.Texture>(texture: T): T {
    this.textures.add(texture);
    return texture;
  }

  public trackObject3D(root: THREE.Object3D): void {
    root.traverse((child) => {
      if (child instanceof THREE.Mesh || child instanceof THREE.LineSegments || child instanceof THREE.Points) {
        if (child.geometry) {
          this.geometries.add(child.geometry);
        }
        const mat = child.material;
        if (Array.isArray(mat)) {
          for (let i = 0; i < mat.length; i++) {
            this.trackMaterialTextures(mat[i]);
            this.materials.add(mat[i]);
          }
        } else if (mat) {
          this.trackMaterialTextures(mat);
          this.materials.add(mat);
        }
      }
    });
  }

  private trackMaterialTextures(material: THREE.Material): void {
    const matRecord = material as unknown as Record<string, unknown>;
    const textureKeys = [
      'map',
      'normalMap',
      'roughnessMap',
      'metalnessMap',
      'alphaMap',
      'aoMap',
      'emissiveMap',
      'envMap',
    ];
    for (let i = 0; i < textureKeys.length; i++) {
      const candidate = matRecord[textureKeys[i]];
      if (candidate instanceof THREE.Texture) {
        this.textures.add(candidate);
      }
    }
  }

  public disposeGeometry(geometry: THREE.BufferGeometry | null | undefined): void {
    if (!geometry) return;
    geometry.dispose();
    this.geometries.delete(geometry);
  }

  public disposeMaterial(material: THREE.Material | null | undefined): void {
    if (!material) return;
    material.dispose();
    this.materials.delete(material);
  }

  public disposeTexture(texture: THREE.Texture | null | undefined): void {
    if (!texture) return;
    texture.dispose();
    this.textures.delete(texture);
  }

  public disposeAll(): void {
    this.geometries.forEach((geometry) => {
      geometry.dispose();
    });
    this.geometries.clear();

    this.materials.forEach((material) => {
      material.dispose();
    });
    this.materials.clear();

    this.textures.forEach((texture) => {
      texture.dispose();
    });
    this.textures.clear();
  }

  public markAllTexturesNeedsUpdate(): void {
    this.textures.forEach((texture) => {
      texture.needsUpdate = true;
    });
  }

  public updateAllCanvasTextureFiltering(
    minFilter: THREE.MinificationTextureFilter,
    anisotropy: number
  ): void {
    this.textures.forEach((texture) => {
      if (!(texture instanceof THREE.CanvasTexture)) return;
      if (texture.mapping === THREE.EquirectangularReflectionMapping) return;
      if (texture.minFilter !== minFilter || texture.anisotropy !== anisotropy) {
        texture.minFilter = minFilter;
        texture.anisotropy = anisotropy;
        texture.needsUpdate = true;
      }
    });
  }

  public getTrackedCounts(): { geometries: number; materials: number; textures: number } {
    return {
      geometries: this.geometries.size,
      materials: this.materials.size,
      textures: this.textures.size,
    };
  }
}
