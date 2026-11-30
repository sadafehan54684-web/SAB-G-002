import * as THREE from 'three';
import { ResourceManager } from './ResourceManager';

export interface AssetProgressCallback {
  (progress: number, stage: string, warning?: string): void;
}

export interface LoadedFoundationAssets {
  exteriorConcreteTexture: THREE.CanvasTexture;
  concreteTrimTexture: THREE.CanvasTexture;
  interiorWallTexture: THREE.CanvasTexture;
  interiorFloorTexture: THREE.CanvasTexture;
  roofSurfaceTexture: THREE.CanvasTexture;
  asphaltRoadTexture: THREE.CanvasTexture;
  courtyardGroundTexture: THREE.CanvasTexture;
  metalPanelTexture: THREE.CanvasTexture;
  barkTexture: THREE.CanvasTexture;
  foliageTexture: THREE.CanvasTexture;
  warnings: string[];
}

/**
 * Controlled asset loading system.
 * Uses THREE.LoadingManager for external asset hooks with timeout & safe fallback
 * textures, while generating memory-budgeted procedural textures (<= 256px) for
 * low-end 2GB RAM Android devices (~0.7 MB total uncompressed texture footprint).
 */
export class AssetLoader {
  private readonly manager: THREE.LoadingManager;
  private readonly textureLoader: THREE.TextureLoader;
  private readonly resourceManager: ResourceManager;
  private readonly warnings: string[] = [];

  constructor(resourceManager: ResourceManager) {
    this.resourceManager = resourceManager;
    this.manager = new THREE.LoadingManager();
    this.textureLoader = new THREE.TextureLoader(this.manager);

    this.manager.onError = (url) => {
      const msg = `Asset missing or failed to load (${url}); using safe fallback.`;
      this.warnings.push(msg);
      console.warn('[AssetLoader]', msg);
    };
  }

  public async loadTextureSafe(url: string, timeoutMs = 8000): Promise<THREE.Texture> {
    try {
      const texture = await new Promise<THREE.Texture>((resolve, reject) => {
        const timer = window.setTimeout(() => {
          reject(new Error(`Timeout loading texture: ${url}`));
        }, timeoutMs);

        this.textureLoader.load(
          url,
          (tex) => {
            window.clearTimeout(timer);
            tex.colorSpace = THREE.SRGBColorSpace;
            resolve(tex);
          },
          undefined,
          (err) => {
            window.clearTimeout(timer);
            reject(err instanceof Error ? err : new Error(`Failed loading ${url}`));
          }
        );
      });
      return this.resourceManager.trackTexture(texture);
    } catch (error) {
      const msg =
        error instanceof Error ? error.message : `Unknown error loading ${url}`;
      this.warnings.push(`${msg} (fallback applied)`);
      console.warn('[AssetLoader] Applying fallback texture:', msg);
      return this.createFallbackTexture();
    }
  }

  public async loadFoundationAssets(
    maxAnisotropy: number,
    onProgress: AssetProgressCallback
  ): Promise<LoadedFoundationAssets> {
    this.warnings.length = 0;

    onProgress(16, 'Generating architectural concrete textures...');
    await this.yieldFrame();
    const exteriorConcreteTexture = this.createConcretePanelTexture(
      256,
      '#9b9484',
      'rgba(32, 30, 26, 0.34)',
      maxAnisotropy,
      2,
      2,
      true
    );
    const concreteTrimTexture = this.createConcreteTrimTexture(128, maxAnisotropy);

    onProgress(32, 'Preparing interior wall, roof and floor surfaces...');
    await this.yieldFrame();
    const interiorWallTexture = this.createConcretePanelTexture(
      128,
      '#c5c0b1',
      'rgba(48, 50, 44, 0.18)',
      maxAnisotropy,
      2,
      1,
      false
    );
    const interiorFloorTexture = this.createInteriorFloorTexture(256, maxAnisotropy);
    const roofSurfaceTexture = this.createRoofSurfaceTexture(128, maxAnisotropy);

    onProgress(50, 'Building compound road and terrain maps...');
    await this.yieldFrame();
    const asphaltRoadTexture = this.createAsphaltTexture(256, maxAnisotropy);
    const courtyardGroundTexture = this.createGroundTexture(256, maxAnisotropy);

    onProgress(65, 'Generating metallic trim and vegetation textures...');
    await this.yieldFrame();
    const metalPanelTexture = this.createBrushedPanelTexture(128, maxAnisotropy);
    const barkTexture = this.createBarkTexture(128, maxAnisotropy);
    const foliageTexture = this.createFoliageTexture(128, maxAnisotropy);

    return {
      exteriorConcreteTexture,
      concreteTrimTexture,
      interiorWallTexture,
      interiorFloorTexture,
      roofSurfaceTexture,
      asphaltRoadTexture,
      courtyardGroundTexture,
      metalPanelTexture,
      barkTexture,
      foliageTexture,
      warnings: [...this.warnings],
    };
  }

  private yieldFrame(): Promise<void> {
    return new Promise((resolve) => {
      window.setTimeout(resolve, 16);
    });
  }

  private createFallbackTexture(): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 64;
    canvas.height = 64;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#4e545b';
      ctx.fillRect(0, 0, 64, 64);
      ctx.fillStyle = '#5c636b';
      ctx.fillRect(0, 0, 32, 32);
      ctx.fillRect(32, 32, 32, 32);
    }
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    return this.resourceManager.trackTexture(texture);
  }

  private createConcretePanelTexture(
    size: number,
    baseHex: string,
    seamColor: string,
    maxAnisotropy: number,
    repeatX: number,
    repeatY: number,
    isExterior: boolean
  ): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');

    if (ctx) {
      ctx.fillStyle = baseHex;
      ctx.fillRect(0, 0, size, size);

      // Multi-scale masonry weathering blotches
      for (let i = 0; i < 32; i++) {
        const px = (i * 53 + (i % 3) * 17) % size;
        const py = (i * 89 + (i % 5) * 13) % size;
        const w = 12 + (i % 5) * 8;
        const h = 10 + (i % 4) * 7;
        ctx.fillStyle =
          i % 2 === 0 ? 'rgba(255, 250, 238, 0.04)' : 'rgba(28, 27, 22, 0.055)';
        ctx.fillRect(px, py, w, h);
      }

      // Subtle lower-seam damp/dust gradient on exterior precast blocks
      if (isExterior) {
        const grad = ctx.createLinearGradient(0, size * 0.55, 0, size);
        grad.addColorStop(0, 'rgba(34, 31, 24, 0.0)');
        grad.addColorStop(1, 'rgba(34, 31, 24, 0.14)');
        ctx.fillStyle = grad;
        ctx.fillRect(0, size * 0.55, size, size * 0.45);
      } else {
        // Interior lower tactical dado / scuff band
        ctx.fillStyle = 'rgba(72, 76, 66, 0.16)';
        ctx.fillRect(0, size * 0.68, size, size * 0.32);
        ctx.fillStyle = 'rgba(42, 46, 40, 0.22)';
        ctx.fillRect(0, size * 0.68, size, 2);
      }

      // Fine sand/cement aggregate speckle
      const speckleCount = size >= 256 ? 1200 : 420;
      for (let i = 0; i < speckleCount; i++) {
        const x = (i * 67 + (i % 7) * 11) % size;
        const y = (i * 113 + (i % 5) * 13) % size;
        ctx.fillStyle =
          i % 3 === 0 ? 'rgba(255, 252, 244, 0.055)' : 'rgba(20, 20, 18, 0.065)';
        ctx.fillRect(x, y, 2, 1);
      }

      // Subtle rainwater / dust streaks under horizontal formwork joints
      if (isExterior) {
        for (let s = 0; s < 14; s++) {
          const sx = ((s * 37 + 13) % (size - 8)) + 4;
          const len = 14 + (s % 5) * 10;
          ctx.fillStyle = 'rgba(24, 24, 20, 0.065)';
          ctx.fillRect(sx, 2, 2, len);
          ctx.fillRect((sx + size / 2) % size, size / 2 + 2, 2, len * 0.85);
        }
      }

      // Formwork seam grid + crisp top highlight bevel
      ctx.strokeStyle = 'rgba(255, 252, 245, 0.08)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, size / 2 + 1.5);
      ctx.lineTo(size, size / 2 + 1.5);
      ctx.stroke();

      ctx.strokeStyle = seamColor;
      ctx.lineWidth = 2;
      ctx.strokeRect(1, 1, size - 2, size - 2);
      ctx.beginPath();
      ctx.moveTo(0, size / 2);
      ctx.lineTo(size, size / 2);
      ctx.stroke();

      // Formwork tie holes
      ctx.fillStyle = seamColor;
      const offsets = [size * 0.25, size * 0.75];
      for (let ix = 0; ix < offsets.length; ix++) {
        for (let iy = 0; iy < offsets.length; iy++) {
          ctx.fillRect(offsets[ix] - 1, offsets[iy] - 1, 3, 3);
        }
      }
    }

    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.set(repeatX, repeatY);
    texture.anisotropy = maxAnisotropy;
    return this.resourceManager.trackTexture(texture);
  }

  private createInteriorFloorTexture(
    size: number,
    maxAnisotropy: number
  ): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');

    if (ctx) {
      ctx.fillStyle = '#6f7374';
      ctx.fillRect(0, 0, size, size);

      // Subtle quadrant screed variation + worn boot traffic sheen
      const half = size / 2;
      ctx.fillStyle = 'rgba(255,255,255,0.03)';
      ctx.fillRect(0, 0, half, half);
      ctx.fillRect(half, half, half, half);
      ctx.fillStyle = 'rgba(28, 32, 34, 0.04)';
      ctx.fillRect(half * 0.2, half * 0.2, half * 1.4, half * 1.4);

      for (let i = 0; i < 1000; i++) {
        const x = (i * 79 + (i % 5) * 9) % size;
        const y = (i * 131 + (i % 7) * 5) % size;
        ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.04)' : 'rgba(18,20,22,0.05)';
        ctx.fillRect(x, y, 2, 2);
      }

      // Tile grout seams + chamfer edge
      ctx.strokeStyle = 'rgba(30, 34, 38, 0.42)';
      ctx.lineWidth = 2;
      ctx.strokeRect(1, 1, size - 2, size - 2);

      ctx.strokeStyle = 'rgba(38, 42, 46, 0.28)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(half, 0);
      ctx.lineTo(half, size);
      ctx.moveTo(0, half);
      ctx.lineTo(size, half);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(255, 255, 255, 0.06)';
      ctx.beginPath();
      ctx.moveTo(half + 1.5, 0);
      ctx.lineTo(half + 1.5, size);
      ctx.moveTo(0, half + 1.5);
      ctx.lineTo(size, half + 1.5);
      ctx.stroke();
    }

    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.set(6, 4);
    texture.anisotropy = maxAnisotropy;
    return this.resourceManager.trackTexture(texture);
  }

  private createAsphaltTexture(
    size: number,
    maxAnisotropy: number
  ): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');

    if (ctx) {
      ctx.fillStyle = '#292d32';
      ctx.fillRect(0, 0, size, size);

      // Subtle darker worn vehicle tire lanes
      ctx.fillStyle = 'rgba(12, 14, 18, 0.22)';
      ctx.fillRect(size * 0.17, 0, size * 0.22, size);
      ctx.fillRect(size * 0.61, 0, size * 0.22, size);

      // Subtle sun-faded aggregate patches
      for (let p = 0; p < 18; p++) {
        const px = (p * 59) % size;
        const py = (p * 97) % size;
        ctx.fillStyle = p % 2 === 0 ? 'rgba(95, 98, 102, 0.09)' : 'rgba(14, 16, 18, 0.12)';
        ctx.fillRect(px, py, 14 + (p % 3) * 8, 18 + (p % 4) * 6);
      }

      // Dusty roadside shoulder tint
      ctx.fillStyle = 'rgba(130, 118, 94, 0.12)';
      ctx.fillRect(0, 0, size * 0.08, size);
      ctx.fillRect(size * 0.92, 0, size * 0.08, size);

      // Crisp mineral aggregate grain
      for (let i = 0; i < 1900; i++) {
        const x = (i * 53 + (i % 11) * 7) % size;
        const y = (i * 97 + (i % 13) * 3) % size;
        ctx.fillStyle =
          i % 5 === 0
            ? 'rgba(225, 224, 218, 0.12)'
            : i % 2 === 0
              ? 'rgba(180, 184, 188, 0.06)'
              : 'rgba(8, 10, 12, 0.18)';
        ctx.fillRect(x, y, i % 4 === 0 ? 2 : 1, i % 6 === 0 ? 2 : 1);
      }

      // Tar-sealed asphalt cracks
      ctx.strokeStyle = 'rgba(10, 11, 13, 0.45)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(size * 0.23, 0);
      ctx.lineTo(size * 0.29, size * 0.44);
      ctx.lineTo(size * 0.25, size);
      ctx.moveTo(size * 0.71, size * 0.18);
      ctx.lineTo(size * 0.66, size * 0.68);
      ctx.stroke();
    }

    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.set(6, 6);
    texture.anisotropy = maxAnisotropy;
    return this.resourceManager.trackTexture(texture);
  }

  private createGroundTexture(
    size: number,
    maxAnisotropy: number
  ): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');

    if (ctx) {
      // Rich compacted warm earth & sandy soil base
      ctx.fillStyle = '#7e6e4e';
      ctx.fillRect(0, 0, size, size);

      // Multi-scale earth, sand, clay & dry grass variation (reads clearly at 0.65x scale)
      for (let p = 0; p < 54; p++) {
        const px = (p * 73) % size;
        const py = (p * 109) % size;
        const pw = 18 + (p % 4) * 12;
        const ph = 16 + (p % 3) * 10;
        ctx.fillStyle =
          p % 5 === 0
            ? 'rgba(164, 144, 104, 0.28)' // Sunlit sand
            : p % 5 === 1
              ? 'rgba(84, 96, 52, 0.26)' // Dry olive grass scrub
              : p % 5 === 2
                ? 'rgba(72, 58, 40, 0.24)' // Damp compacted earth
                : p % 5 === 3
                  ? 'rgba(122, 106, 74, 0.24)' // Loam
                  : 'rgba(98, 108, 62, 0.20)'; // Olive moss/grass
        ctx.fillRect(px, py, pw, ph);
      }

      // Subtle compacted soil striations
      ctx.fillStyle = 'rgba(58, 48, 34, 0.12)';
      for (let s = 0; s < 16; s++) {
        ctx.fillRect(0, (s * 17 + 5) % size, size, 2 + (s % 2));
      }

      // Gravel pebbles, dry grass tufts & earth grit
      for (let i = 0; i < 1600; i++) {
        const x = (i * 89 + (i % 7) * 5) % size;
        const y = (i * 149 + (i % 9) * 3) % size;
        const sz = i % 7 === 0 ? 3 : 2;
        ctx.fillStyle =
          i % 4 === 0
            ? 'rgba(182, 166, 130, 0.26)'
            : i % 3 === 0
              ? 'rgba(76, 90, 48, 0.26)'
              : 'rgba(46, 38, 28, 0.26)';
        ctx.fillRect(x, y, sz, sz);
      }
    }

    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.set(28, 28);
    texture.anisotropy = maxAnisotropy;
    return this.resourceManager.trackTexture(texture);
  }

  private createConcreteTrimTexture(
    size: number,
    maxAnisotropy: number
  ): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');

    if (ctx) {
      ctx.fillStyle = '#a4a196';
      ctx.fillRect(0, 0, size, size);

      for (let i = 0; i < 24; i++) {
        const px = (i * 41) % size;
        const py = (i * 67) % size;
        ctx.fillStyle = i % 2 === 0 ? 'rgba(255,252,244,0.06)' : 'rgba(38,36,30,0.07)';
        ctx.fillRect(px, py, 14 + (i % 3) * 6, 10 + (i % 4) * 5);
      }

      for (let i = 0; i < 420; i++) {
        const x = (i * 59 + (i % 5) * 7) % size;
        const y = (i * 103 + (i % 7) * 5) % size;
        ctx.fillStyle = i % 3 === 0 ? 'rgba(255,255,250,0.08)' : 'rgba(30,28,24,0.09)';
        ctx.fillRect(x, y, 2, 1);
      }

      ctx.strokeStyle = 'rgba(42, 40, 36, 0.22)';
      ctx.lineWidth = 1;
      ctx.strokeRect(1, 1, size - 2, size - 2);
    }

    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.set(2, 2);
    texture.anisotropy = maxAnisotropy;
    return this.resourceManager.trackTexture(texture);
  }

  private createRoofSurfaceTexture(
    size: number,
    maxAnisotropy: number
  ): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');

    if (ctx) {
      ctx.fillStyle = '#706e67';
      ctx.fillRect(0, 0, size, size);

      for (let i = 0; i < 480; i++) {
        const x = (i * 47 + (i % 7) * 11) % size;
        const y = (i * 83 + (i % 5) * 9) % size;
        ctx.fillStyle = i % 2 === 0 ? 'rgba(220,216,208,0.07)' : 'rgba(24,24,22,0.12)';
        ctx.fillRect(x, y, 2, 2);
      }

      // Waterproofed tar/slab grid seams
      ctx.strokeStyle = 'rgba(26, 26, 24, 0.30)';
      ctx.lineWidth = 2;
      ctx.strokeRect(1, 1, size - 2, size - 2);
      ctx.beginPath();
      ctx.moveTo(0, size / 2);
      ctx.lineTo(size, size / 2);
      ctx.moveTo(size / 2, 0);
      ctx.lineTo(size / 2, size);
      ctx.stroke();
    }

    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.set(4, 3);
    texture.anisotropy = maxAnisotropy;
    return this.resourceManager.trackTexture(texture);
  }

  private createBarkTexture(
    size: number,
    maxAnisotropy: number
  ): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');

    if (ctx) {
      ctx.fillStyle = '#735a42';
      ctx.fillRect(0, 0, size, size);

      // Vertical bark ridges & deep crevices
      for (let x = 2; x < size; x += 6) {
        ctx.fillStyle = x % 12 === 2 ? 'rgba(34, 24, 16, 0.42)' : 'rgba(154, 126, 94, 0.22)';
        ctx.fillRect(x, 0, 2 + (x % 3), size);
      }
      for (let i = 0; i < 240; i++) {
        const x = (i * 37) % size;
        const y = (i * 71) % size;
        ctx.fillStyle = i % 2 === 0 ? 'rgba(28, 20, 12, 0.28)' : 'rgba(168, 140, 108, 0.16)';
        ctx.fillRect(x, y, 2, 8 + (i % 6));
      }
    }

    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.set(2, 3);
    texture.anisotropy = maxAnisotropy;
    return this.resourceManager.trackTexture(texture);
  }

  private createFoliageTexture(
    size: number,
    maxAnisotropy: number
  ): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');

    if (ctx) {
      // Rich natural base green
      ctx.fillStyle = '#4c6638';
      ctx.fillRect(0, 0, size, size);

      // Deep shaded botanical gaps
      for (let i = 0; i < 48; i++) {
        const x = (i * 53 + (i % 3) * 11) % size;
        const y = (i * 89 + (i % 5) * 9) % size;
        ctx.fillStyle = 'rgba(24, 38, 16, 0.45)';
        ctx.fillRect(x, y, 10 + (i % 4) * 3, 8 + (i % 3) * 3);
      }

      // Layered sunlit leaf clusters
      for (let i = 0; i < 180; i++) {
        const x = (i * 41 + (i % 7) * 5) % size;
        const y = (i * 67 + (i % 11) * 3) % size;
        ctx.fillStyle =
          i % 3 === 0
            ? 'rgba(116, 148, 74, 0.42)'
            : i % 2 === 0
              ? 'rgba(72, 102, 48, 0.48)'
              : 'rgba(34, 54, 22, 0.42)';
        ctx.fillRect(x, y, 6 + (i % 4) * 2, 4 + (i % 3) * 2);
      }
    }

    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.set(2, 2);
    texture.anisotropy = maxAnisotropy;
    return this.resourceManager.trackTexture(texture);
  }

  private createBrushedPanelTexture(
    size: number,
    maxAnisotropy: number
  ): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');

    if (ctx) {
      ctx.fillStyle = '#53604a';
      ctx.fillRect(0, 0, size, size);

      ctx.strokeStyle = 'rgba(255, 255, 255, 0.065)';
      ctx.lineWidth = 1;
      for (let y = 3; y < size; y += 4) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(size, y);
        ctx.stroke();
      }

      // Subtle painted panel center rib
      ctx.fillStyle = 'rgba(22, 26, 18, 0.16)';
      ctx.fillRect(size * 0.18, size * 0.47, size * 0.64, 4);

      // Stamped edge groove & highlight
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.12)';
      ctx.lineWidth = 1;
      ctx.strokeRect(4, 4, size - 8, size - 8);

      ctx.strokeStyle = 'rgba(15, 20, 24, 0.46)';
      ctx.lineWidth = 2;
      ctx.strokeRect(2, 2, size - 4, size - 4);

      // Corner rivets
      ctx.fillStyle = 'rgba(18, 22, 22, 0.60)';
      const rPts = [8, size - 10];
      for (let rx = 0; rx < 2; rx++) {
        for (let ry = 0; ry < 2; ry++) {
          ctx.fillRect(rPts[rx], rPts[ry], 3, 3);
        }
      }
    }

    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    texture.anisotropy = maxAnisotropy;
    return this.resourceManager.trackTexture(texture);
  }
}
