import * as THREE from 'three';
import { LoadedFoundationAssets } from './AssetLoader';
import { buildMilitaryBuilding, BuildingHandles } from './compound/BuildingBuilder';
import {
  applyCompoundPresetCounts,
  buildCompoundLayout,
  CompoundLayoutHandles,
} from './compound/CompoundLayoutBuilder';
import {
  BumpMaterialBinding,
  createCompoundMaterials,
} from './compound/CompoundMaterials';
import {
  AbandonedFactoryHandles,
  applyAbandonedFactoryPreset,
  buildAbandonedFactoryEnvironment,
} from './factory/AbandonedFactoryBuilder';
import {
  applyLastHopeCityPreset,
  buildLastHopeCityEnvironment,
  LastHopeCityHandles,
} from './lasthope/LastHopeCityBuilder';
import { MissionEnvironmentId } from './mission/types';
import {
  applyMountainBasePreset,
  buildMountainBaseEnvironment,
  MountainBaseHandles,
} from './mountain/MountainBaseBuilder';
import { ResourceManager } from './ResourceManager';
import { GraphicsPreset, GraphicsPresetConfig } from './types';

export interface BuiltSceneHandles {
  environmentId: MissionEnvironmentId;
  hemiLight: THREE.HemisphereLight;
  sunLight: THREE.DirectionalLight;
  rimLight: THREE.DirectionalLight;
  interiorFillLight: THREE.PointLight;
  roofGroup: THREE.Group;
  building: BuildingHandles | null;
  compoundLayout: CompoundLayoutHandles | null;
  factoryHandles: AbandonedFactoryHandles | null;
  mountainBaseHandles: MountainBaseHandles | null;
  lastHopeCityHandles: LastHopeCityHandles | null;
  trackedTextures: THREE.CanvasTexture[];
  pbrMaterials: THREE.MeshStandardMaterial[];
  bumpBindings: BumpMaterialBinding[];
  dispose: (scene: THREE.Scene, resourceManager: ResourceManager) => void;
}

const COMPOUND_SKY_FOG_COLOR = 0xc1bcad;
const FACTORY_SKY_FOG_COLOR = 0xb5b2a8;
const MOUNTAIN_SKY_FOG_COLOR = 0xb0b8b4;
const LAST_HOPE_SKY_FOG_COLOR = 0xb3aea4;

function createProceduralDaylightSky(
  resourceManager: ResourceManager,
  environmentId: MissionEnvironmentId
): THREE.CanvasTexture {
  const width = 128;
  const height = 128;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    const grad = ctx.createLinearGradient(0, 0, 0, height);
    if (environmentId === 'last_hope_city') {
      // Clear warm-ash urban air-assault daylight haze
      grad.addColorStop(0.0, '#66717a');
      grad.addColorStop(0.28, '#8a9096');
      grad.addColorStop(0.47, '#b3aea4');
      grad.addColorStop(0.52, '#c2b8a8');
      grad.addColorStop(0.65, '#8d8070');
      grad.addColorStop(1.0, '#524b42');
    } else if (environmentId === 'abandoned_factory') {
      // Bright overcast industrial daylight
      grad.addColorStop(0.0, '#68737b');
      grad.addColorStop(0.28, '#8b9298');
      grad.addColorStop(0.47, '#b5b2a8');
      grad.addColorStop(0.52, '#c0baae');
      grad.addColorStop(0.64, '#948a78');
      grad.addColorStop(1.0, '#585147');
    } else if (environmentId === 'mountain_base') {
      // Crisp bright alpine morning sky
      grad.addColorStop(0.0, '#5a7a94');
      grad.addColorStop(0.27, '#7f9aac');
      grad.addColorStop(0.47, '#b0b8b4');
      grad.addColorStop(0.52, '#bfc3bb');
      grad.addColorStop(0.64, '#798467');
      grad.addColorStop(1.0, '#4a5340');
    } else {
      grad.addColorStop(0.0, '#6b8499');
      grad.addColorStop(0.26, '#93a5b2');
      grad.addColorStop(0.46, '#c1bcad');
      grad.addColorStop(0.51, '#d0c9b6');
      grad.addColorStop(0.62, '#a89c82');
      grad.addColorStop(1.0, '#675c48');
    }
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);

    ctx.fillStyle =
      environmentId === 'abandoned_factory' || environmentId === 'last_hope_city'
        ? 'rgba(225, 224, 220, 0.16)'
        : environmentId === 'mountain_base'
          ? 'rgba(232, 240, 242, 0.18)'
          : 'rgba(255, 250, 240, 0.14)';
    for (let i = 0; i < 8; i++) {
      const cx = (i * 23) % width;
      const cy = 18 + (i % 4) * 8;
      ctx.fillRect(cx, cy, 24 + (i % 3) * 10, 3);
    }
  }

  const skyTex = new THREE.CanvasTexture(canvas);
  skyTex.colorSpace = THREE.SRGBColorSpace;
  skyTex.mapping = THREE.EquirectangularReflectionMapping;
  skyTex.magFilter = THREE.LinearFilter;
  skyTex.minFilter = THREE.LinearFilter;
  return resourceManager.trackTexture(skyTex);
}

/**
 * Builds the requested mission 3D environment ('compound', 'abandoned_factory',
 * 'mountain_base', or 'last_hope_city') while sharing loaded AssetLoader textures.
 */
export function buildFoundationScene(
  scene: THREE.Scene,
  assets: LoadedFoundationAssets,
  resourceManager: ResourceManager,
  preset: GraphicsPresetConfig,
  environmentId: MissionEnvironmentId = 'compound'
): BuiltSceneHandles {
  const skyTex = createProceduralDaylightSky(resourceManager, environmentId);
  scene.background = skyTex;
  scene.fog = new THREE.Fog(
    environmentId === 'last_hope_city'
      ? LAST_HOPE_SKY_FOG_COLOR
      : environmentId === 'abandoned_factory'
        ? FACTORY_SKY_FOG_COLOR
        : environmentId === 'mountain_base'
          ? MOUNTAIN_SKY_FOG_COLOR
          : COMPOUND_SKY_FOG_COLOR,
    preset.fogNear,
    preset.fogFar
  );

  const isFactory = environmentId === 'abandoned_factory';
  const isMountain = environmentId === 'mountain_base';
  const isLastHope = environmentId === 'last_hope_city';

  // 1. Tactical Daylight Rig (bright shadow fill & clear enemy visibility across all presets)
  const hemiLight = new THREE.HemisphereLight(
    isLastHope ? 0xd2d8dc : isFactory ? 0xcdd6dc : isMountain ? 0xd0dce6 : 0xcfdbe6,
    isLastHope ? 0x8a7d6a : isFactory ? 0x877d6b : isMountain ? 0x768567 : 0x948266,
    isLastHope ? 0.82 : isFactory ? 0.8 : isMountain ? 0.84 : 0.78
  );
  hemiLight.position.set(0, 30, 0);
  scene.add(hemiLight);

  const sunLight = new THREE.DirectionalLight(
    isLastHope ? 0xffe0bc : isFactory ? 0xffeacc : isMountain ? 0xffecd0 : 0xffe9c8,
    isLastHope ? 2.3 : isFactory ? 2.25 : isMountain ? 2.4 : 2.45
  );
  sunLight.position.set(
    isLastHope ? 28 : isFactory ? 26 : isMountain ? 28 : 24,
    34,
    isLastHope ? 22 : isFactory ? 20 : isMountain ? 24 : 22
  );
  sunLight.target.position.set(0, 0, isLastHope ? 6 : isFactory ? 4 : isMountain ? 8 : 2);
  sunLight.castShadow = preset.shadowsEnabled;
  sunLight.shadow.camera.near = 6;
  sunLight.shadow.camera.far = 96;
  sunLight.shadow.camera.left = -30;
  sunLight.shadow.camera.right = 30;
  sunLight.shadow.camera.top = 30;
  sunLight.shadow.camera.bottom = -30;
  sunLight.shadow.bias = -0.0004;
  sunLight.shadow.normalBias = 0.02;
  if (preset.shadowMapSize > 0) {
    sunLight.shadow.mapSize.set(preset.shadowMapSize, preset.shadowMapSize);
  }
  scene.add(sunLight);
  scene.add(sunLight.target);

  const rimLight = new THREE.DirectionalLight(
    isLastHope ? 0xa5c3da : isFactory ? 0xa0c0da : isMountain ? 0xadd0ea : 0xacd3f8,
    0.5
  );
  rimLight.position.set(-18, 14, -22);
  rimLight.castShadow = false;
  rimLight.visible = preset.maxLights >= 3;
  scene.add(rimLight);

  // Single shadowless interior corridor/bunker fill light (active on MEDIUM and HIGH)
  const interiorFillLight = new THREE.PointLight(
    isLastHope ? 0xf7efe4 : isFactory ? 0xf5efe4 : isMountain ? 0xecf7f4 : 0xfff6e4,
    isLastHope ? 4.4 : isFactory ? 4.5 : isMountain ? 4.8 : 4.2,
    isLastHope ? 36 : isFactory ? 38 : isMountain ? 34 : 34,
    0.95
  );
  interiorFillLight.position.set(
    isLastHope ? -8.0 : 0,
    isLastHope ? 3.0 : isFactory ? 4.4 : isMountain ? 2.85 : 3.05,
    isLastHope ? -25.0 : isFactory ? -6.0 : isMountain ? -15.5 : -5.0
  );
  interiorFillLight.castShadow = false;
  interiorFillLight.visible = preset.maxLights >= 3;
  scene.add(interiorFillLight);

  const disposeLightsAndSky = () => {
    if (sunLight.shadow.map) {
      sunLight.shadow.dispose();
      sunLight.shadow.map = null;
    }
    scene.remove(hemiLight, sunLight, sunLight.target, rimLight, interiorFillLight);
    if (scene.background === skyTex) {
      scene.background = null;
    }
    resourceManager.disposeTexture(skyTex);
  };

  if (isLastHope) {
    const lastHopeCityHandles = buildLastHopeCityEnvironment(
      scene,
      assets,
      resourceManager,
      preset
    );
    return {
      environmentId,
      hemiLight,
      sunLight,
      rimLight,
      interiorFillLight,
      roofGroup: lastHopeCityHandles.roofGroup,
      building: null,
      compoundLayout: null,
      factoryHandles: null,
      mountainBaseHandles: null,
      lastHopeCityHandles,
      trackedTextures: [
        assets.exteriorConcreteTexture,
        assets.concreteTrimTexture,
        assets.interiorWallTexture,
        assets.interiorFloorTexture,
        assets.roofSurfaceTexture,
        assets.asphaltRoadTexture,
        assets.courtyardGroundTexture,
        assets.metalPanelTexture,
        assets.foliageTexture,
      ],
      pbrMaterials: lastHopeCityHandles.pbrMaterials,
      bumpBindings: lastHopeCityHandles.bumpBindings,
      dispose: (targetScene, rm) => {
        disposeLightsAndSky();
        lastHopeCityHandles.dispose(targetScene, rm);
      },
    };
  }

  if (isMountain) {
    const mountainBaseHandles = buildMountainBaseEnvironment(
      scene,
      assets,
      resourceManager,
      preset
    );
    return {
      environmentId,
      hemiLight,
      sunLight,
      rimLight,
      interiorFillLight,
      roofGroup: mountainBaseHandles.roofGroup,
      building: null,
      compoundLayout: null,
      factoryHandles: null,
      mountainBaseHandles,
      lastHopeCityHandles: null,
      trackedTextures: [
        assets.exteriorConcreteTexture,
        assets.concreteTrimTexture,
        assets.interiorWallTexture,
        assets.interiorFloorTexture,
        assets.asphaltRoadTexture,
        assets.courtyardGroundTexture,
        assets.metalPanelTexture,
        assets.barkTexture,
        assets.foliageTexture,
      ],
      pbrMaterials: mountainBaseHandles.pbrMaterials,
      bumpBindings: mountainBaseHandles.bumpBindings,
      dispose: (targetScene, rm) => {
        disposeLightsAndSky();
        mountainBaseHandles.dispose(targetScene, rm);
      },
    };
  }

  if (isFactory) {
    const factoryHandles = buildAbandonedFactoryEnvironment(
      scene,
      assets,
      resourceManager,
      preset
    );
    return {
      environmentId,
      hemiLight,
      sunLight,
      rimLight,
      interiorFillLight,
      roofGroup: factoryHandles.roofGroup,
      building: null,
      compoundLayout: null,
      factoryHandles,
      mountainBaseHandles: null,
      lastHopeCityHandles: null,
      trackedTextures: [
        assets.exteriorConcreteTexture,
        assets.concreteTrimTexture,
        assets.interiorFloorTexture,
        assets.roofSurfaceTexture,
        assets.asphaltRoadTexture,
        assets.courtyardGroundTexture,
        assets.metalPanelTexture,
        assets.foliageTexture,
      ],
      pbrMaterials: factoryHandles.pbrMaterials,
      bumpBindings: factoryHandles.bumpBindings,
      dispose: (targetScene, rm) => {
        disposeLightsAndSky();
        factoryHandles.dispose(targetScene, rm);
      },
    };
  }

  // Mission 1: Compound Environment (unchanged layout & visuals)
  const materials = createCompoundMaterials(assets, resourceManager, preset);
  const compoundRoot = new THREE.Group();
  compoundRoot.name = 'CompoundEnvironmentRoot';

  const building = buildMilitaryBuilding(materials, resourceManager);
  building.detailGroup.visible = preset.showAccentProps;
  compoundRoot.add(building.rootGroup);

  const compoundLayout = buildCompoundLayout(
    compoundRoot,
    materials,
    resourceManager,
    preset
  );
  scene.add(compoundRoot);

  return {
    environmentId,
    hemiLight,
    sunLight,
    rimLight,
    interiorFillLight,
    roofGroup: building.roofGroup,
    building,
    compoundLayout,
    factoryHandles: null,
    mountainBaseHandles: null,
    lastHopeCityHandles: null,
    trackedTextures: materials.trackedTextures,
    pbrMaterials: materials.allPbrMaterials,
    bumpBindings: materials.bumpBindings,
    dispose: (targetScene, rm) => {
      disposeLightsAndSky();
      targetScene.remove(compoundRoot);
      const geos = new Set<THREE.BufferGeometry>();
      compoundRoot.traverse((obj) => {
        if (obj instanceof THREE.Mesh && obj.geometry) {
          geos.add(obj.geometry);
        }
      });
      geos.forEach((g) => rm.disposeGeometry(g));
      for (let i = 0; i < materials.allPbrMaterials.length; i++) {
        rm.disposeMaterial(materials.allPbrMaterials[i]);
      }
    },
  };
}

export function updateBuiltSceneForPreset(
  handles: BuiltSceneHandles,
  preset: GraphicsPresetConfig
): void {
  handles.rimLight.visible = preset.maxLights >= 3;
  handles.interiorFillLight.visible = preset.maxLights >= 3;

  if (handles.lastHopeCityHandles) {
    applyLastHopeCityPreset(handles.lastHopeCityHandles, preset);
    return;
  }

  if (handles.mountainBaseHandles) {
    applyMountainBasePreset(handles.mountainBaseHandles, preset);
    return;
  }

  if (handles.factoryHandles) {
    applyAbandonedFactoryPreset(handles.factoryHandles, preset);
    return;
  }

  if (handles.building && handles.compoundLayout) {
    handles.building.detailGroup.visible = preset.showAccentProps;
    const allowBump = preset.id !== GraphicsPreset.LOW;
    for (let i = 0; i < handles.bumpBindings.length; i++) {
      const binding = handles.bumpBindings[i];
      const targetBump = allowBump ? binding.texture : null;
      if (binding.material.bumpMap !== targetBump) {
        binding.material.bumpMap = targetBump;
        binding.material.bumpScale = binding.scale;
      }
    }
    applyCompoundPresetCounts(handles.compoundLayout, preset.id as GraphicsPreset);
  }
}
