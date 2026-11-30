import * as THREE from 'three';
import {
  computeEffectivePixelRatio,
  evaluateDeviceCapabilities,
  getGraphicsPresetConfig,
} from '../config/graphicsPresets';
import { AssetLoader, LoadedFoundationAssets } from './AssetLoader';
import { WeaponAudioSystem } from './audio/WeaponAudioSystem';
import { MilitaryModelAsset } from './character/MilitaryModelLoader';
import { InputManager } from './InputManager';
import { CampaignProgressManager } from './mission/CampaignProgressManager';
import { MISSION_1_HOSTAGE_RESCUE } from './mission/Mission1Config';
import {
  CAMPAIGN_MISSIONS,
  getCampaignMissionById,
} from './mission/Mission2Config';
import { MissionManager } from './mission/MissionManager';
import {
  MissionConfig,
  MissionHudSnapshot,
  MissionLifecycleState,
} from './mission/types';
import { EnemyAIManager } from './npc/EnemyAIManager';
import { FriendlySquadController } from './npc/FriendlySquadController';
import { HostageNPCController } from './npc/HostageNPCController';
import { SharedNPCRigLibrary } from './npc/NPCModelBuilder';
import {
  EnemyWorldHudSnapshot,
  HostageRescueCallback,
  HostageState,
  NpcHudSnapshot,
} from './npc/types';
import { PerformanceMonitor } from './PerformanceMonitor';
import { PlayerController } from './player/PlayerController';
import { PlayerStateSnapshot } from './player/types';
import { ResourceManager } from './ResourceManager';
import { WeaponHudSnapshot } from './weapon/types';
import {
  buildFoundationScene,
  BuiltSceneHandles,
  updateBuiltSceneForPreset,
} from './SceneBuilder';
import {
  DeviceCapabilityProfile,
  EngineDiagnosticLog,
  EngineStatus,
  GraphicsPreset,
  GraphicsPresetConfig,
  LoadingState,
  PerformanceSnapshot,
} from './types';

// Cap maximum framebuffer pixel count (~2.4M px) to protect mobile GPU bandwidth
const MAX_FRAMEBUFFER_PIXELS = 2_400_000;

export interface EngineCallbacks {
  onStatusChange?: (status: EngineStatus) => void;
  onLoadingChange?: (loading: LoadingState) => void;
  onPerformanceUpdate?: (snapshot: PerformanceSnapshot) => void;
  onPlayerStateChange?: (state: PlayerStateSnapshot) => void;
  onLog?: (entry: EngineDiagnosticLog) => void;
}

function detectSoftwareWebGL(): boolean {
  try {
    const probeCanvas = document.createElement('canvas');
    const gl =
      probeCanvas.getContext('webgl2') ||
      (probeCanvas.getContext('webgl') as WebGLRenderingContext | null);
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export class GameEngine {
  private readonly container: HTMLElement;
  private readonly callbacks: EngineCallbacks;
  private readonly resourceManager = new ResourceManager();
  private readonly assetLoader = new AssetLoader(this.resourceManager);
  private readonly performanceMonitor = new PerformanceMonitor();
  private readonly weaponAudio = new WeaponAudioSystem();
  private readonly weaponHudListeners = new Set<(hud: WeaponHudSnapshot) => void>();
  private readonly npcHudListeners = new Set<(hud: NpcHudSnapshot) => void>();
  private readonly enemyWorldHudListeners = new Set<(hud: EnemyWorldHudSnapshot) => void>();
  private readonly missionHudListeners = new Set<(hud: MissionHudSnapshot) => void>();
  private readonly deviceProfile: DeviceCapabilityProfile;
  public readonly inputManager = new InputManager();
  public readonly campaignProgress: CampaignProgressManager;

  private renderer: THREE.WebGLRenderer | null = null;
  private scene: THREE.Scene | null = null;
  private camera: THREE.PerspectiveCamera | null = null;
  private foundationAssets: LoadedFoundationAssets | null = null;
  private sceneHandles: BuiltSceneHandles | null = null;
  private playerController: PlayerController | null = null;
  private militaryModelAsset: MilitaryModelAsset | null = null;
  private npcRigLibrary: SharedNPCRigLibrary | null = null;
  private enemyAiManager: EnemyAIManager | null = null;
  private friendlySquadController: FriendlySquadController | null = null;
  private escortControllers: HostageNPCController[] = [];
  private activeMissionConfig: MissionConfig = MISSION_1_HOSTAGE_RESCUE;
  private missionManager: MissionManager | null = null;
  private unsubActiveMissionHud: (() => void) | null = null;
  private envTexture: THREE.Texture | null = null;
  private resizeObserver: ResizeObserver | null = null;

  private readonly npcHudSnapshot: NpcHudSnapshot = {
    playerHp: 100,
    playerMaxHp: 100,
    playerHurtAlpha: 0,
    playerDowned: false,
    playerHealKits: 3,
    playerMaxHealKits: 4,
    playerIsHealing: false,
    playerHealProgress: 0,
    playerHealFlashAlpha: 0,
    enemiesAlive: 0,
    enemiesTotal: 0,
    hostageState: HostageState.SCARED,
    hostagePromptVisible: false,
    hostagePromptAction: 'Rescue / Follow',
    hostageDistanceMeters: 999,
  };
  private readonly prevNpcHudSnapshot: NpcHudSnapshot = {
    playerHp: -1,
    playerMaxHp: 100,
    playerHurtAlpha: -1,
    playerDowned: false,
    playerHealKits: -1,
    playerMaxHealKits: 4,
    playerIsHealing: false,
    playerHealProgress: -1,
    playerHealFlashAlpha: -1,
    enemiesAlive: -1,
    enemiesTotal: -1,
    hostageState: HostageState.SCARED,
    hostagePromptVisible: false,
    hostagePromptAction: '',
    hostageDistanceMeters: -1,
  };

  private isSoftwareGl = false;
  private contextAntialias = false;
  private activePreset: GraphicsPresetConfig;
  private status: EngineStatus = EngineStatus.IDLE;
  private disposed = false;

  // Cached renderer sizing to prevent redundant buffer reallocations
  private lastViewportWidth = 0;
  private lastViewportHeight = 0;
  private lastEffectiveDpr = 0;
  private resizePending = false;

  // Active runtime capability states
  private shadowsActive = false;
  private environmentActive = false;

  // Track discrete player state to avoid redundant React callbacks
  private lastReportedAnimState = '';
  private lastReportedInside = false;

  // Loop & timing state
  private rafId = 0;
  private timeoutId = 0;
  private fullscreenResizeTimerId = 0;
  private lastFrameTimeMs = 0;
  private isLoopRunning = false;
  private isTabHidden = false;
  private renderLoopPaused = false;

  constructor(
    container: HTMLElement,
    initialPreset: GraphicsPreset,
    callbacks: EngineCallbacks = {},
    campaignProgress?: CampaignProgressManager
  ) {
    this.container = container;
    this.callbacks = callbacks;
    this.campaignProgress =
      campaignProgress ?? new CampaignProgressManager(CAMPAIGN_MISSIONS);
    this.deviceProfile = evaluateDeviceCapabilities();
    this.activePreset = getGraphicsPresetConfig(initialPreset);
  }

  public async initialize(): Promise<void> {
    if (this.disposed) return;

    this.setStatus(EngineStatus.INITIALIZING);
    this.emitLoading(true, 5, 'Checking WebGL hardware capabilities...', []);

    try {
      this.isSoftwareGl = detectSoftwareWebGL();
      this.log(
        'info',
        'Renderer',
        this.isSoftwareGl
          ? 'Software WebGL detected; using paced frame scheduling.'
          : 'Hardware WebGL context available.'
      );

      this.emitLoading(true, 12, 'Initializing WebGL renderer...', []);

      const requestedAntialias = !this.isSoftwareGl && this.activePreset.antialias;
      const renderer = new THREE.WebGLRenderer({
        antialias: requestedAntialias,
        powerPreference: 'high-performance',
        alpha: false,
        stencil: false,
        depth: true,
      });

      this.contextAntialias = Boolean(renderer.getContextAttributes()?.antialias);
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 0.98;

      const canvas = renderer.domElement;
      canvas.style.display = 'block';
      canvas.style.width = '100%';
      canvas.style.height = '100%';
      canvas.style.touchAction = 'none';

      canvas.addEventListener('webglcontextlost', this.onContextLost, false);
      canvas.addEventListener('webglcontextrestored', this.onContextRestored, false);

      this.container.appendChild(canvas);
      this.renderer = renderer;

      const maxAnisotropy = Math.min(
        this.activePreset.maxAnisotropy,
        renderer.capabilities.getMaxAnisotropy() || 1
      );

      const assets = await this.assetLoader.loadFoundationAssets(
        maxAnisotropy,
        (progress, stage) => {
          if (!this.disposed) {
            this.emitLoading(true, progress, stage, []);
          }
        }
      );

      if (this.disposed) return;
      this.foundationAssets = assets;

      this.emitLoading(true, 68, 'Loading tactical character model & textures...', assets.warnings);
      const maxHwAnisotropy = renderer.capabilities.getMaxAnisotropy() || 1;
      const modelLoadResult = await MilitaryModelAsset.load(
        this.resourceManager,
        this.activePreset,
        maxHwAnisotropy
      );

      if (this.disposed) {
        modelLoadResult.asset?.dispose();
        return;
      }

      this.militaryModelAsset = modelLoadResult.asset;
      if (modelLoadResult.warning) {
        assets.warnings.push(modelLoadResult.warning);
        this.log('warn', 'CharacterModel', modelLoadResult.warning);
      } else {
        this.log(
          'info',
          'CharacterModel',
          'Military_Male_05.glb loaded with shared geometry/textures.'
        );
      }

      this.emitLoading(true, 76, 'Building tactical mission environment...', assets.warnings);

      const scene = new THREE.Scene();
      const width = Math.max(1, this.container.clientWidth);
      const height = Math.max(1, this.container.clientHeight);
      const camera = new THREE.PerspectiveCamera(
        56,
        width / height,
        0.15,
        this.activePreset.farClip
      );

      this.scene = scene;
      this.camera = camera;

      // Ensure initial active mission is unlocked
      const safeMissionId = this.campaignProgress.resolveSelectableMissionId(
        this.activeMissionConfig.id
      );
      this.activeMissionConfig = getCampaignMissionById(safeMissionId);

      this.sceneHandles = buildFoundationScene(
        scene,
        assets,
        this.resourceManager,
        this.activePreset,
        this.activeMissionConfig.environmentId
      );

      this.emitLoading(true, 88, 'Deploying soldier rig, weapon & collision world...', assets.warnings);
      this.playerController = new PlayerController(
        scene,
        this.resourceManager,
        this.weaponAudio,
        this.activePreset,
        this.militaryModelAsset
      );
      this.playerController.collisionWorld.setEnvironment(
        this.activeMissionConfig.environmentId
      );

      this.emitLoading(true, 91, 'Deploying enemy units, squad & mission systems...', assets.warnings);
      this.npcRigLibrary = new SharedNPCRigLibrary(
        this.resourceManager,
        this.activePreset,
        this.militaryModelAsset
      );
      this.setupMissionEntities(this.activeMissionConfig);

      this.applyGraphicsPreset(this.activePreset.id);

      // Run initial camera placement before shader compile/first frame
      const initSnap = this.inputManager.consumeSnapshot();
      this.playerController.update(0.016, initSnap, camera);

      const startInBriefing =
        this.missionManager?.stateController.getState() === MissionLifecycleState.BRIEFING;
      if (startInBriefing) {
        this.prepareShowcaseVisibility(true);
        this.playerController.poseForMenuShowcase(camera);
      }

      if (!this.isSoftwareGl) {
        this.emitLoading(true, 94, 'Pre-compiling GPU shaders...', assets.warnings);
        renderer.compile(scene, camera);
      }

      this.inputManager.attach(canvas);
      this.weaponAudio.attachGestureUnlock();
      this.bindLifecycleListeners();

      this.emitLoading(false, 100, 'Engine ready', assets.warnings);
      this.setStatus(EngineStatus.READY);
      this.renderLoopPaused = startInBriefing;
      if (this.renderLoopPaused) {
        this.renderMenuShowcase();
      } else {
        this.startLoop();
      }
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : 'WebGL initialization failed on this device.';
      this.log('error', 'GameEngine', message);
      this.emitLoading(false, 0, 'Initialization failed', [], message);
      this.setStatus(EngineStatus.ERROR);
    }
  }

  public applyGraphicsPreset(presetId: GraphicsPreset): void {
    const config = getGraphicsPresetConfig(presetId);
    this.activePreset = config;

    if (!this.renderer || !this.scene || !this.camera || !this.sceneHandles) {
      return;
    }

    // 1. Safe dynamic resolution scaling
    this.updateRendererSize(true);

    // 2. Shadow map management & disposal
    const maxTexSize = this.renderer.capabilities.maxTextureSize || 1024;
    const shadowsSupported = !this.isSoftwareGl && maxTexSize >= 512;
    const shadowsActive = shadowsSupported && config.shadowsEnabled;
    this.shadowsActive = shadowsActive;

    this.renderer.shadowMap.enabled = shadowsActive;
    if (shadowsActive) {
      this.renderer.shadowMap.type =
        config.shadowQuality === 'pcf-soft'
          ? THREE.PCFSoftShadowMap
          : THREE.PCFShadowMap;
    }

    const sun = this.sceneHandles.sunLight;
    sun.castShadow = shadowsActive;
    if (shadowsActive && config.shadowMapSize > 0) {
      const safeShadowSize = Math.min(config.shadowMapSize, maxTexSize);
      if (
        sun.shadow.mapSize.width !== safeShadowSize ||
        sun.shadow.mapSize.height !== safeShadowSize
      ) {
        sun.shadow.dispose();
        sun.shadow.map = null;
        sun.shadow.mapSize.set(safeShadowSize, safeShadowSize);
      }
      sun.shadow.radius = config.shadowQuality === 'pcf-soft' ? 2 : 1;
    } else if (sun.shadow.map) {
      sun.shadow.dispose();
      sun.shadow.map = null;
    }
    this.renderer.shadowMap.needsUpdate = true;

    // 3. Lights, environment reflections, compound & player rig preset sync
    updateBuiltSceneForPreset(this.sceneHandles, config);

    if (config.environmentReflections) {
      const envTex = this.ensureEnvironmentTexture();
      this.scene.environment = envTex;
      this.environmentActive = Boolean(envTex);
    } else {
      this.scene.environment = null;
      this.environmentActive = false;
      if (this.envTexture) {
        this.resourceManager.disposeTexture(this.envTexture);
        this.envTexture = null;
      }
    }

    const effectiveEnvIntensity = this.environmentActive ? config.environmentIntensity : 0;
    const mats = this.sceneHandles.pbrMaterials;
    for (let i = 0; i < mats.length; i++) {
      if (mats[i].envMapIntensity !== effectiveEnvIntensity) {
        mats[i].envMapIntensity = effectiveEnvIntensity;
      }
      mats[i].needsUpdate = true;
    }

    if (this.playerController) {
      this.playerController.applyPreset(config, shadowsActive);
    }
    this.npcRigLibrary?.applyPreset(config);
    this.enemyAiManager?.applyPreset(config.id);
    this.friendlySquadController?.applyPreset(config.id);
    for (let i = 0; i < this.escortControllers.length; i++) {
      this.escortControllers[i].applyPreset(config.id);
    }
    this.missionManager?.applyPreset(config);

    // 4. Fog & camera clipping distance
    if (this.camera.far !== config.farClip) {
      this.camera.far = config.farClip;
      this.camera.updateProjectionMatrix();
    }
    if (this.scene.fog instanceof THREE.Fog) {
      this.scene.fog.near = config.fogNear;
      this.scene.fog.far = config.fogFar;
    }

    // 5. Texture filtering & anisotropy across compound, vegetation, soldiers, and weapon
    const maxHwAniso = this.renderer.capabilities.getMaxAnisotropy() || 1;
    const targetAniso = Math.min(config.maxAnisotropy, maxHwAniso);
    const targetMinFilter =
      config.textureFiltering === 'bilinear'
        ? THREE.LinearMipmapNearestFilter
        : THREE.LinearMipmapLinearFilter;

    this.militaryModelAsset?.applyPreset(config, maxHwAniso);
    this.resourceManager.updateAllCanvasTextureFiltering(targetMinFilter, targetAniso);

    this.syncPerformanceMetadata();
    if (this.renderLoopPaused) {
      this.renderMenuShowcase();
    }
    this.log('info', 'Graphics', `Applied preset ${config.id}`);
  }

  private ensureEnvironmentTexture(): THREE.Texture | null {
    if (this.envTexture) {
      return this.envTexture;
    }
    if (!this.renderer || !this.scene) {
      return null;
    }
    try {
      const pmremGenerator = new THREE.PMREMGenerator(this.renderer);
      const bgTex = this.scene.background;
      if (bgTex instanceof THREE.Texture) {
        pmremGenerator.compileEquirectangularShader();
        this.envTexture = this.resourceManager.trackTexture(
          pmremGenerator.fromEquirectangular(bgTex).texture
        );
      } else {
        this.envTexture = null;
      }
      pmremGenerator.dispose();
      return this.envTexture;
    } catch (error) {
      this.log(
        'warn',
        'Graphics',
        `Environment reflection fallback active: ${
          error instanceof Error ? error.message : 'PMREM unsupported'
        }`
      );
      return null;
    }
  }

  private ensureEnvironmentForMission(config: MissionConfig): void {
    if (!this.scene || !this.foundationAssets || !this.playerController) return;
    if (this.sceneHandles?.environmentId === config.environmentId) {
      return;
    }

    if (this.sceneHandles) {
      this.sceneHandles.dispose(this.scene, this.resourceManager);
      this.sceneHandles = null;
    }

    if (this.envTexture) {
      this.resourceManager.disposeTexture(this.envTexture);
      this.envTexture = null;
    }

    this.sceneHandles = buildFoundationScene(
      this.scene,
      this.foundationAssets,
      this.resourceManager,
      this.activePreset,
      config.environmentId
    );
    this.playerController.collisionWorld.setEnvironment(config.environmentId);
    this.applyGraphicsPreset(this.activePreset.id);
    if (this.renderer && this.camera && !this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }
  }

  private setupMissionEntities(config: MissionConfig): void {
    if (!this.scene || !this.npcRigLibrary || !this.playerController) return;

    this.activeMissionConfig = config;
    this.unsubActiveMissionHud?.();
    this.unsubActiveMissionHud = null;

    this.missionManager?.dispose(this.scene);
    this.missionManager = null;

    this.enemyAiManager?.dispose();
    this.enemyAiManager = null;

    this.friendlySquadController?.dispose(this.scene);
    this.friendlySquadController = null;

    for (let i = 0; i < this.escortControllers.length; i++) {
      this.escortControllers[i].dispose(this.scene);
    }
    this.escortControllers = [];

    this.enemyAiManager = new EnemyAIManager(
      this.scene,
      this.npcRigLibrary,
      this.playerController.weaponController.damageSystem,
      this.activePreset,
      config.enemies,
      config.environmentId,
      config.enemySectorWaves
    );

    if (config.friendlySquad && config.friendlySquad.length > 0) {
      this.friendlySquadController = new FriendlySquadController(
        this.scene,
        this.npcRigLibrary,
        this.activePreset,
        config.friendlySquad
      );
    }

    const escortConfigs =
      config.escorts !== undefined
        ? config.escorts
        : config.hostage
          ? [config.hostage]
          : [];
    for (let i = 0; i < escortConfigs.length; i++) {
      this.escortControllers.push(
        new HostageNPCController(
          this.scene,
          this.npcRigLibrary,
          this.activePreset,
          escortConfigs[i]
        )
      );
    }

    this.missionManager = new MissionManager(
      this.scene,
      this.resourceManager,
      this.playerController,
      this.enemyAiManager,
      this.escortControllers,
      this.weaponAudio,
      this.activePreset,
      config,
      this.friendlySquadController
    );

    this.unsubActiveMissionHud = this.missionManager.subscribeHud((snap) => {
      if (snap.lifecycle === MissionLifecycleState.COMPLETED) {
        this.campaignProgress.markMissionCompleted(snap.missionId);
      }
      this.missionHudListeners.forEach((cb) => cb(snap));
    });
  }

  public selectMission(missionId: string): boolean {
    if (!this.campaignProgress.isMissionUnlocked(missionId)) {
      this.log('warn', 'Campaign', `Blocked selection of locked mission: ${missionId}`);
      return false;
    }

    const targetConfig = getCampaignMissionById(missionId);
    if (
      this.activeMissionConfig.id === targetConfig.id &&
      this.missionManager &&
      this.sceneHandles?.environmentId === targetConfig.environmentId
    ) {
      return true;
    }
    this.activeMissionConfig = targetConfig;
    if (!this.scene || !this.npcRigLibrary || !this.playerController) {
      return true;
    }

    this.inputManager.resetAll();
    this.ensureEnvironmentForMission(targetConfig);
    this.setupMissionEntities(targetConfig);
    this.setRenderLoopPaused(true);
    this.syncAfterReset();
    this.renderMenuShowcase();
    return true;
  }

  public resetPlayer(): void {
    this.inputManager.resetAll();
    this.prepareShowcaseVisibility(false);
    if (this.missionManager) {
      this.missionManager.restartMission();
    } else {
      this.playerController?.resetSpawn();
      this.enemyAiManager?.resetAll();
      for (let i = 0; i < this.escortControllers.length; i++) {
        this.escortControllers[i].reset();
      }
    }
    this.syncAfterReset();
  }

  public startMission(missionId?: string): boolean {
    const requestedId = missionId ?? this.activeMissionConfig.id;
    if (!this.campaignProgress.isMissionUnlocked(requestedId)) {
      this.log('warn', 'Campaign', `Blocked launch of locked mission: ${requestedId}`);
      return false;
    }

    if (
      requestedId !== this.activeMissionConfig.id ||
      this.sceneHandles?.environmentId !== this.activeMissionConfig.environmentId
    ) {
      if (!this.selectMission(requestedId)) {
        return false;
      }
    }
    this.inputManager.resetAll();
    this.prepareShowcaseVisibility(false);
    if (this.camera && Math.abs(this.camera.fov - 56) > 0.05) {
      this.camera.fov = 56;
      this.camera.updateProjectionMatrix();
    }
    this.missionManager?.startMission();
    this.setRenderLoopPaused(false);
    this.syncAfterReset();
    return true;
  }

  public restartMission(): void {
    this.inputManager.resetAll();
    this.prepareShowcaseVisibility(false);
    if (this.camera && Math.abs(this.camera.fov - 56) > 0.05) {
      this.camera.fov = 56;
      this.camera.updateProjectionMatrix();
    }
    this.missionManager?.restartMission();
    this.setRenderLoopPaused(false);
    this.syncAfterReset();
  }

  public returnToMissionBriefing(): void {
    this.inputManager.resetAll();
    this.missionManager?.returnToBriefing();
    this.setRenderLoopPaused(true);
    this.syncAfterReset();
    this.renderMenuShowcase();
  }

  public setRenderLoopPaused(paused: boolean): void {
    this.renderLoopPaused = paused;
    if (paused) {
      this.stopLoop();
    } else if (!this.disposed) {
      this.updateRendererSize(true);
      this.performanceMonitor.reset();
      this.startLoop();
    }
  }

  public syncViewportSize(): void {
    if (this.disposed) return;
    this.updateRendererSize(true);
    if (this.renderLoopPaused) {
      this.renderMenuShowcase();
    }
  }

  private prepareShowcaseVisibility(inShowcase: boolean): void {
    this.enemyAiManager?.setAllVisible(!inShowcase);
    this.friendlySquadController?.setAllVisible(!inShowcase);
    for (let i = 0; i < this.escortControllers.length; i++) {
      this.escortControllers[i].rig.root.visible = !inShowcase;
    }
  }

  private renderMenuShowcase(): void {
    if (
      this.disposed ||
      !this.renderer ||
      !this.scene ||
      !this.camera ||
      !this.playerController
    ) {
      return;
    }
    this.prepareShowcaseVisibility(true);
    this.playerController.poseForMenuShowcase(this.camera);
    this.renderer.render(this.scene, this.camera);
  }

  public pauseMission(): void {
    this.inputManager.resetAll();
    this.missionManager?.pause();
  }

  public resumeMission(): void {
    this.missionManager?.resume();
  }

  public skipMissionInsertion(): void {
    if (!this.missionManager?.isInsertionActive()) return;
    this.missionManager.skipInsertion();
    this.inputManager.resetAll();
    this.syncAfterReset();
  }

  public subscribeMissionHud(
    listener: (hud: MissionHudSnapshot) => void
  ): () => void {
    this.missionHudListeners.add(listener);
    if (this.missionManager) {
      const unsubOnce = this.missionManager.subscribeHud((snap) => {
        listener(snap);
      });
      unsubOnce();
    }
    return () => {
      this.missionHudListeners.delete(listener);
    };
  }

  private syncAfterReset(): void {
    this.lastReportedAnimState = '';
    this.lastReportedInside = false;
    if (this.playerController && this.camera) {
      const snap = this.inputManager.consumeSnapshot();
      const state = this.playerController.update(0.016, snap, this.camera);
      this.lastReportedAnimState = state.animState;
      this.lastReportedInside = state.isInsideBuilding;
      this.callbacks.onPlayerStateChange?.({ ...state });
      const hud = this.playerController.getWeaponHudSnapshot();
      this.weaponHudListeners.forEach((cb) => cb(hud));
      this.emitNpcHudSnapshot(true);
      if (this.enemyWorldHudListeners.size > 0 && this.enemyAiManager) {
        const worldHud = this.enemyAiManager.projectWorldHud(
          this.camera,
          this.playerController.collisionWorld
        );
        this.enemyWorldHudListeners.forEach((cb) => cb(worldHud));
      }
    }
  }

  public subscribeWeaponHud(
    listener: (hud: WeaponHudSnapshot) => void
  ): () => void {
    this.weaponHudListeners.add(listener);
    if (this.playerController) {
      listener(this.playerController.getWeaponHudSnapshot());
    }
    return () => {
      this.weaponHudListeners.delete(listener);
    };
  }

  public subscribeNpcHud(
    listener: (hud: NpcHudSnapshot) => void
  ): () => void {
    this.npcHudListeners.add(listener);
    this.syncNpcHudSnapshot();
    listener(this.npcHudSnapshot);
    return () => {
      this.npcHudListeners.delete(listener);
    };
  }

  public subscribeEnemyWorldHud(
    listener: (hud: EnemyWorldHudSnapshot) => void
  ): () => void {
    this.enemyWorldHudListeners.add(listener);
    if (this.enemyAiManager && this.camera && this.playerController) {
      listener(
        this.enemyAiManager.projectWorldHud(
          this.camera,
          this.playerController.collisionWorld
        )
      );
    }
    return () => {
      this.enemyWorldHudListeners.delete(listener);
    };
  }

  public subscribeHostageRescue(listener: HostageRescueCallback): () => void {
    if (this.escortControllers.length === 0) {
      return () => {};
    }
    const unsubs = this.escortControllers.map((c) => c.subscribeRescueCompleted(listener));
    return () => {
      for (let i = 0; i < unsubs.length; i++) unsubs[i]();
    };
  }

  private getPriorityPromptEscort(): HostageNPCController | null {
    if (this.escortControllers.length === 0) return null;

    let bestPromptEscort: HostageNPCController | null = null;
    let bestPromptDist = Infinity;
    let bestPromptRescued = true;

    for (let i = 0; i < this.escortControllers.length; i++) {
      const escort = this.escortControllers[i];
      if (!escort.isInteractPromptVisible()) continue;
      const dist = escort.getDistanceToPlayer();
      const isRescued = escort.isRescued();
      // Prioritize unrescued units over already rescued units when standing near both
      if (
        !bestPromptEscort ||
        (!isRescued && bestPromptRescued) ||
        (isRescued === bestPromptRescued && dist < bestPromptDist)
      ) {
        bestPromptEscort = escort;
        bestPromptDist = dist;
        bestPromptRescued = isRescued;
      }
    }

    return bestPromptEscort ?? this.escortControllers[0];
  }

  private syncNpcHudSnapshot(): void {
    if (this.playerController) {
      this.npcHudSnapshot.playerHp = this.playerController.getHealth();
      this.npcHudSnapshot.playerMaxHp = this.playerController.getMaxHealth();
      this.npcHudSnapshot.playerHurtAlpha = this.playerController.getHurtAlpha();
      this.npcHudSnapshot.playerDowned = this.playerController.isDowned();
      this.npcHudSnapshot.playerHealKits = this.playerController.getHealKits();
      this.npcHudSnapshot.playerMaxHealKits = this.playerController.getMaxHealKits();
      this.npcHudSnapshot.playerIsHealing = this.playerController.isHealingActive();
      this.npcHudSnapshot.playerHealProgress = this.playerController.getHealProgress();
      this.npcHudSnapshot.playerHealFlashAlpha = this.playerController.getHealFlashAlpha();
    }
    if (this.enemyAiManager) {
      this.npcHudSnapshot.enemiesAlive = this.enemyAiManager.getAliveCount();
      this.npcHudSnapshot.enemiesTotal = this.enemyAiManager.getTotalCount();
    }
    const terminalPrompt = this.missionManager?.getTerminalInteractState();
    const priorityEscort = this.getPriorityPromptEscort();
    if (terminalPrompt) {
      this.npcHudSnapshot.hostagePromptVisible = terminalPrompt.visible;
      this.npcHudSnapshot.hostagePromptAction = terminalPrompt.label;
      this.npcHudSnapshot.hostageDistanceMeters = terminalPrompt.distanceMeters;
    } else if (priorityEscort) {
      this.npcHudSnapshot.hostageState = priorityEscort.getState();
      this.npcHudSnapshot.hostagePromptVisible =
        priorityEscort.isInteractPromptVisible();
      this.npcHudSnapshot.hostagePromptAction =
        priorityEscort.getInteractActionLabel();
      this.npcHudSnapshot.hostageDistanceMeters =
        priorityEscort.getDistanceToPlayer();
    } else {
      this.npcHudSnapshot.hostagePromptVisible = false;
      this.npcHudSnapshot.hostageDistanceMeters = 999;
    }
  }

  private emitNpcHudSnapshot(force = false): void {
    if (this.npcHudListeners.size === 0) return;
    this.syncNpcHudSnapshot();

    const cur = this.npcHudSnapshot;
    const prev = this.prevNpcHudSnapshot;
    const hurtQuant = Math.round(cur.playerHurtAlpha * 50);
    const prevHurtQuant = Math.round(prev.playerHurtAlpha * 50);
    const healProgQuant = Math.round(cur.playerHealProgress * 50);
    const prevHealProgQuant = Math.round(prev.playerHealProgress * 50);
    const healFlashQuant = Math.round(cur.playerHealFlashAlpha * 50);
    const prevHealFlashQuant = Math.round(prev.playerHealFlashAlpha * 50);
    const distQuant = Math.round(cur.hostageDistanceMeters * 10);
    const prevDistQuant = Math.round(prev.hostageDistanceMeters * 10);

    const changed =
      force ||
      Math.round(cur.playerHp * 10) !== Math.round(prev.playerHp * 10) ||
      cur.playerMaxHp !== prev.playerMaxHp ||
      hurtQuant !== prevHurtQuant ||
      cur.playerDowned !== prev.playerDowned ||
      cur.playerHealKits !== prev.playerHealKits ||
      cur.playerMaxHealKits !== prev.playerMaxHealKits ||
      cur.playerIsHealing !== prev.playerIsHealing ||
      healProgQuant !== prevHealProgQuant ||
      healFlashQuant !== prevHealFlashQuant ||
      cur.enemiesAlive !== prev.enemiesAlive ||
      cur.enemiesTotal !== prev.enemiesTotal ||
      cur.hostageState !== prev.hostageState ||
      cur.hostagePromptVisible !== prev.hostagePromptVisible ||
      cur.hostagePromptAction !== prev.hostagePromptAction ||
      distQuant !== prevDistQuant;

    if (!changed) return;

    Object.assign(prev, cur);
    this.npcHudListeners.forEach((cb) => cb(cur));
  }

  public setRoofCutaway(enabled: boolean): void {
    if (this.sceneHandles) {
      this.sceneHandles.roofGroup.visible = !enabled;
    }
  }

  public getActivePreset(): GraphicsPreset {
    return this.activePreset.id;
  }

  public getContextAntialias(): boolean {
    return this.contextAntialias;
  }

  public getDeviceProfile(): DeviceCapabilityProfile {
    return this.deviceProfile;
  }

  public getStatus(): EngineStatus {
    return this.status;
  }

  private bindLifecycleListeners(): void {
    document.addEventListener('visibilitychange', this.onVisibilityChange);
    document.addEventListener('fullscreenchange', this.onFullscreenViewportChange);
    document.addEventListener('webkitfullscreenchange', this.onFullscreenViewportChange);
    window.addEventListener('resize', this.scheduleResize);
    window.addEventListener('orientationchange', this.scheduleResize);

    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => {
        this.scheduleResize();
      });
      this.resizeObserver.observe(this.container);
    }
  }

  private readonly onFullscreenViewportChange = (): void => {
    this.scheduleResize();
    if (this.fullscreenResizeTimerId) {
      window.clearTimeout(this.fullscreenResizeTimerId);
    }
    this.fullscreenResizeTimerId = window.setTimeout(() => {
      this.fullscreenResizeTimerId = 0;
      if (!this.disposed) {
        this.updateRendererSize(true);
        if (this.renderLoopPaused) {
          this.renderMenuShowcase();
        }
      }
    }, 120);
  };

  private readonly scheduleResize = (): void => {
    this.resizePending = true;
    if (!this.isLoopRunning && !this.disposed && this.renderer && !this.isTabHidden) {
      this.updateRendererSize(false);
      if (this.renderLoopPaused) {
        this.renderMenuShowcase();
      }
    }
  };

  private updateRendererSize(forceMetadataSync: boolean): void {
    if (!this.renderer || !this.camera) return;
    this.resizePending = false;

    const width = Math.max(1, this.container.clientWidth);
    const height = Math.max(1, this.container.clientHeight);

    let effectiveDpr = computeEffectivePixelRatio(
      window.devicePixelRatio || 1,
      this.activePreset,
      this.isSoftwareGl,
      this.deviceProfile.maxDevicePixelRatioCap
    );

    const totalPixels = width * effectiveDpr * (height * effectiveDpr);
    if (totalPixels > MAX_FRAMEBUFFER_PIXELS) {
      const scaleFactor = Math.sqrt(MAX_FRAMEBUFFER_PIXELS / totalPixels);
      effectiveDpr = Math.max(0.5, Number((effectiveDpr * scaleFactor).toFixed(2)));
    }

    const sizeChanged =
      width !== this.lastViewportWidth || height !== this.lastViewportHeight;
    const dprChanged = effectiveDpr !== this.lastEffectiveDpr;

    if (!sizeChanged && !dprChanged) {
      if (forceMetadataSync) {
        this.syncPerformanceMetadata();
      }
      return;
    }

    this.lastViewportWidth = width;
    this.lastViewportHeight = height;
    this.lastEffectiveDpr = effectiveDpr;

    this.renderer.setPixelRatio(effectiveDpr);
    this.renderer.setSize(width, height, false);

    if (sizeChanged) {
      this.camera.aspect = width / height;
      this.camera.updateProjectionMatrix();
    }

    this.syncPerformanceMetadata();
  }

  private syncPerformanceMetadata(): void {
    this.performanceMonitor.setRendererMetadata(
      this.isSoftwareGl,
      this.lastEffectiveDpr || 1,
      this.activePreset.resolutionScale,
      Math.round(this.lastViewportWidth * (this.lastEffectiveDpr || 1)),
      Math.round(this.lastViewportHeight * (this.lastEffectiveDpr || 1)),
      this.contextAntialias,
      this.shadowsActive,
      this.environmentActive
    );
  }

  private startLoop(): void {
    if (this.disposed || this.isLoopRunning || this.isTabHidden || this.renderLoopPaused) return;
    if (this.status === EngineStatus.ERROR || this.status === EngineStatus.CONTEXT_LOST) {
      return;
    }
    this.isLoopRunning = true;
    this.lastFrameTimeMs = performance.now();
    this.scheduleNextTick();
  }

  private stopLoop(): void {
    this.isLoopRunning = false;
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = 0;
    }
    if (this.timeoutId) {
      window.clearTimeout(this.timeoutId);
      this.timeoutId = 0;
    }
  }

  private scheduleNextTick(): void {
    if (!this.isLoopRunning || this.disposed) return;

    if (this.isSoftwareGl) {
      this.afterDraw(() => {
        if (this.isLoopRunning && !this.disposed) {
          this.tick(performance.now());
        }
      });
    } else {
      this.rafId = requestAnimationFrame(this.tick);
    }
  }

  private afterDraw(cb: () => void): void {
    if (!this.renderer) return;
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (typeof gl.fenceSync !== 'function') {
      this.timeoutId = window.setTimeout(cb, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed || !this.isLoopRunning) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.timeoutId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.timeoutId = window.setTimeout(cb, 80);
      }
    };
    this.timeoutId = window.setTimeout(poll, 5);
  }

  private readonly tick = (nowMs: number): void => {
    if (!this.isLoopRunning || this.disposed || !this.renderer || !this.scene || !this.camera) {
      return;
    }

    if (this.resizePending) {
      this.updateRendererSize(false);
    }

    const rawDeltaMs = nowMs - this.lastFrameTimeMs;
    this.lastFrameTimeMs = nowMs;
    const dt = Math.min(Math.max(rawDeltaMs / 1000, 0.001), 0.08);

    if (this.playerController) {
      const input = this.inputManager.consumeSnapshot();
      const gameplayActive = this.missionManager?.isGameplayActive() ?? true;

      if (gameplayActive) {
        if (this.missionManager?.isInsertionActive()) {
          if (input.interactPressed || input.jumpPressed) {
            this.skipMissionInsertion();
          } else {
            this.missionManager.updateInsertionCamera(dt, this.camera);
            if (!this.missionManager.isInsertionActive()) {
              this.syncAfterReset();
            }
          }
        } else if (this.missionManager?.isExtractionBoardingActive()) {
          this.missionManager.update(dt, false);
        } else {
          const aimTargets = this.enemyAiManager?.getAimAssistTargets();
          const playerState = this.playerController.update(
            dt,
            input,
            this.camera,
            (crouching) => this.inputManager.setCrouchState(crouching),
            aimTargets
          );

          if (
            this.callbacks.onPlayerStateChange &&
            (playerState.animState !== this.lastReportedAnimState ||
              playerState.isInsideBuilding !== this.lastReportedInside)
          ) {
            this.lastReportedAnimState = playerState.animState;
            this.lastReportedInside = playerState.isInsideBuilding;
            this.callbacks.onPlayerStateChange({ ...playerState });
          }

          if (this.enemyAiManager) {
            const justFiredShot = this.playerController.consumeWeaponShotFired();
            this.enemyAiManager.update(
              dt,
              this.playerController.getPosition(),
              this.playerController.getChestOffsetY(),
              this.playerController.damageTarget,
              this.playerController.isAlive(),
              this.playerController.collisionWorld,
              this.weaponAudio,
              () => this.playerController?.addMedkitPickup() ?? false,
              {
                speed: playerState.speed,
                isCrouching: playerState.isCrouching,
                isSprinting: playerState.isSprinting,
                justFiredShot,
              }
            );
          }

          if (this.friendlySquadController && this.enemyAiManager && this.missionManager) {
            this.friendlySquadController.update(
              dt,
              this.playerController.getPosition(),
              this.playerController.rig.root.rotation.y,
              this.playerController.isAlive(),
              this.enemyAiManager.getActiveEnemies(),
              this.enemyAiManager.getCoverSystem(),
              this.missionManager.getEscortPositions(),
              this.playerController.collisionWorld,
              this.weaponAudio
            );
          }

          if (this.escortControllers.length > 0) {
            const interactTarget = input.interactPressed
              ? this.getPriorityPromptEscort()
              : null;
            for (let i = 0; i < this.escortControllers.length; i++) {
              const escort = this.escortControllers[i];
              const companion =
                this.escortControllers.length > 1
                  ? this.escortControllers[i === 0 ? 1 : 0].getPosition()
                  : null;
              escort.update(
                dt,
                this.playerController.getPosition(),
                this.playerController.isAlive(),
                input.interactPressed && escort === interactTarget,
                this.playerController.collisionWorld,
                companion
              );
            }
          }

          this.sceneHandles?.mountainBaseHandles?.update(dt);
          this.missionManager?.update(dt, input.interactPressed);

          if (this.weaponHudListeners.size > 0) {
            const hud = this.playerController.getWeaponHudSnapshot();
            this.weaponHudListeners.forEach((cb) => cb(hud));
          }

          this.emitNpcHudSnapshot();

          if (this.enemyWorldHudListeners.size > 0 && this.enemyAiManager) {
            const worldHud = this.enemyAiManager.projectWorldHud(
              this.camera,
              this.playerController.collisionWorld
            );
            this.enemyWorldHudListeners.forEach((cb) => cb(worldHud));
          }
        }
      }
    }

    this.renderer.render(this.scene, this.camera);

    const perfSnapshot = this.performanceMonitor.recordFrame(
      rawDeltaMs,
      nowMs,
      this.renderer
    );
    if (perfSnapshot && this.callbacks.onPerformanceUpdate) {
      this.callbacks.onPerformanceUpdate(perfSnapshot);
    }

    this.scheduleNextTick();
  };

  private readonly onVisibilityChange = (): void => {
    this.isTabHidden = document.hidden;
    if (document.hidden) {
      this.stopLoop();
      this.inputManager.resetAll();
      this.missionManager?.pause();
      if (this.status === EngineStatus.READY) {
        this.setStatus(EngineStatus.PAUSED);
      }
      this.log('info', 'Lifecycle', 'Tab hidden; rendering paused.');
    } else {
      if (this.status === EngineStatus.PAUSED) {
        this.setStatus(EngineStatus.READY);
      }
      this.missionManager?.resume();
      this.performanceMonitor.reset();
      if (this.renderLoopPaused) {
        this.renderMenuShowcase();
      } else {
        this.startLoop();
      }
      this.log('info', 'Lifecycle', 'Tab visible; rendering resumed.');
    }
  };

  private readonly onContextLost = (event: Event): void => {
    event.preventDefault();
    this.stopLoop();
    this.setStatus(EngineStatus.CONTEXT_LOST);
    this.log('warn', 'WebGL', 'WebGL context lost; awaiting GPU restoration.');
  };

  private readonly onContextRestored = (): void => {
    this.log('info', 'WebGL', 'WebGL context restored; refreshing textures & preset.');
    if (this.envTexture) {
      this.resourceManager.disposeTexture(this.envTexture);
      this.envTexture = null;
    }
    this.resourceManager.markAllTexturesNeedsUpdate();
    this.applyGraphicsPreset(this.activePreset.id);
    this.performanceMonitor.reset();
    this.setStatus(EngineStatus.READY);
    if (this.renderLoopPaused) {
      this.renderMenuShowcase();
    } else {
      this.startLoop();
    }
  };

  private setStatus(status: EngineStatus): void {
    this.status = status;
    this.callbacks.onStatusChange?.(status);
  }

  private emitLoading(
    isLoading: boolean,
    progress: number,
    stage: string,
    warnings: string[],
    error: string | null = null
  ): void {
    this.callbacks.onLoadingChange?.({
      isLoading,
      progress,
      stage,
      warnings,
      error,
    });
  }

  private log(
    level: EngineDiagnosticLog['level'],
    source: string,
    message: string
  ): void {
    const entry: EngineDiagnosticLog = {
      timestamp: Date.now(),
      level,
      source,
      message,
    };
    if (level === 'error') {
      console.error(`[${source}]`, message);
    } else if (level === 'warn') {
      console.warn(`[${source}]`, message);
    } else {
      console.info(`[${source}]`, message);
    }
    this.callbacks.onLog?.(entry);
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;

    this.stopLoop();
    this.inputManager.detach();

    document.removeEventListener('visibilitychange', this.onVisibilityChange);
    document.removeEventListener('fullscreenchange', this.onFullscreenViewportChange);
    document.removeEventListener('webkitfullscreenchange', this.onFullscreenViewportChange);
    window.removeEventListener('resize', this.scheduleResize);
    window.removeEventListener('orientationchange', this.scheduleResize);

    if (this.fullscreenResizeTimerId) {
      window.clearTimeout(this.fullscreenResizeTimerId);
      this.fullscreenResizeTimerId = 0;
    }

    if (this.resizeObserver) {
      this.resizeObserver.disconnect();
      this.resizeObserver = null;
    }

    if (this.sceneHandles?.sunLight.shadow.map) {
      this.sceneHandles.sunLight.shadow.dispose();
      this.sceneHandles.sunLight.shadow.map = null;
    }

    this.weaponAudio.dispose();
    this.weaponHudListeners.clear();
    this.npcHudListeners.clear();
    this.enemyWorldHudListeners.clear();
    this.missionHudListeners.clear();
    this.unsubActiveMissionHud?.();
    this.unsubActiveMissionHud = null;
    if (this.scene) {
      this.sceneHandles?.dispose(this.scene, this.resourceManager);
      this.missionManager?.dispose(this.scene);
      this.friendlySquadController?.dispose(this.scene);
      for (let i = 0; i < this.escortControllers.length; i++) {
        this.escortControllers[i].dispose(this.scene);
      }
    }
    this.friendlySquadController = null;
    this.escortControllers = [];
    this.enemyAiManager?.dispose();
    this.playerController?.dispose();
    this.militaryModelAsset?.dispose();
    this.militaryModelAsset = null;
    this.foundationAssets = null;
    this.resourceManager.disposeAll();

    if (this.renderer) {
      const canvas = this.renderer.domElement;
      canvas.removeEventListener('webglcontextlost', this.onContextLost);
      canvas.removeEventListener('webglcontextrestored', this.onContextRestored);
      if (canvas.parentElement === this.container) {
        this.container.removeChild(canvas);
      }
      this.renderer.dispose();
      this.renderer = null;
    }

    this.scene = null;
    this.camera = null;
    this.sceneHandles = null;
    this.playerController = null;
    this.npcRigLibrary = null;
    this.enemyAiManager = null;
    this.missionManager = null;
    this.envTexture = null;
  }
}
