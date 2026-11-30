import * as THREE from 'three';
import { WeaponAudioSystem } from '../audio/WeaponAudioSystem';
import { EnemyAIManager } from '../npc/EnemyAIManager';
import { FriendlySquadController } from '../npc/FriendlySquadController';
import { HostageNPCController } from '../npc/HostageNPCController';
import { PlayerController } from '../player/PlayerController';
import { ResourceManager } from '../ResourceManager';
import { GraphicsPresetConfig } from '../types';
import { ExtractionHelicopterController } from './ExtractionHelicopterController';
import {
  ExtractionTickResult,
  ExtractionZoneController,
} from './ExtractionZoneController';
import {
  IntelTerminalController,
  IntelTerminalTickResult,
} from './IntelTerminalController';
import { MISSION_1_HOSTAGE_RESCUE } from './Mission1Config';
import { MissionObjectiveManager } from './MissionObjectiveManager';
import { MissionStateController } from './MissionStateController';
import {
  MissionCategory,
  MissionConfig,
  MissionHudSnapshot,
  MissionLifecycleState,
  MissionObjectiveId,
  MissionResultSummary,
  ZoneBounds2D,
} from './types';

function isInsideZone2D(x: number, z: number, zone: ZoneBounds2D): boolean {
  return (
    x >= zone.minX &&
    x <= zone.maxX &&
    z >= zone.minZ &&
    z <= zone.maxZ
  );
}

/**
 * Reusable Phase 7/8/M3 MissionManager coordinating Mission State, Event-Driven
 * Objectives, Multi-Escort Support, Interactive Intel Recovery Terminal,
 * Timed Helicopter Extraction, Audio Cues, and Reset/Replay for Missions 1, 2 & 3.
 */
export class MissionManager {
  public readonly config: MissionConfig;
  public readonly stateController = new MissionStateController();
  public readonly objectiveManager: MissionObjectiveManager;
  public readonly extractionZone: ExtractionZoneController;
  public readonly intelTerminal: IntelTerminalController | null;

  private readonly missionCategory: MissionCategory;
  private readonly requiresEscorts: boolean;
  private readonly player: PlayerController;
  private readonly enemyAiManager: EnemyAIManager;
  private readonly escorts: readonly HostageNPCController[];
  private readonly friendlySquad: FriendlySquadController | null;
  private readonly helicopter: ExtractionHelicopterController | null;
  private readonly audio: WeaponAudioSystem;
  private readonly hudListeners = new Set<(snapshot: MissionHudSnapshot) => void>();
  private readonly unsubEscortRescues: (() => void)[] = [];
  private readonly escortPositions: THREE.Vector3[] = [];

  private lastEnemiesAlive = -1;
  private lastRescuedCount = -1;
  private lastEmittedSecond = -1;
  private lastEmittedLifecycle: MissionLifecycleState = MissionLifecycleState.BRIEFING;
  private lastEmittedObjIndex = -1;
  private lastEmittedExtractionText = '';
  private lastEmittedExtractionBucket = -1;
  private lastEmittedIntelBucket = -1;
  private lastEmittedUnlocked = false;
  private lastEmittedInsertion = false;
  private extractionDefenseAlerted = false;
  private wave5Triggered = false;
  private lastResult: MissionResultSummary | null = null;

  private insertionActive = false;
  private insertionElapsed = 0;
  private readonly insertionDurationSec = 4.6;
  private insertionDisembarked = false;

  private extractionBoardingActive = false;
  private extractionBoardingElapsed = 0;
  private readonly extractionBoardingDurationSec = 2.0;

  private readonly insertCamPos = new THREE.Vector3();
  private readonly insertCamLook = new THREE.Vector3();

  private readonly extractionTick: ExtractionTickResult = {
    unlocked: false,
    playerInZone: false,
    hostageInZone: false,
    distanceMeters: 999,
    holdProgress: 0,
    confirmed: false,
    statusText: 'Standby',
  };

  private readonly terminalTick: IntelTerminalTickResult = {
    state: 'LOCKED',
    progress: 0,
    promptVisible: false,
    promptLabel: 'Download Classified Intel',
    justStarted: false,
    justCompleted: false,
  };

  private readonly hudSnapshot: MissionHudSnapshot;

  constructor(
    scene: THREE.Scene,
    resourceManager: ResourceManager,
    player: PlayerController,
    enemyAiManager: EnemyAIManager,
    escortOrList: HostageNPCController | readonly HostageNPCController[],
    audio: WeaponAudioSystem,
    preset: GraphicsPresetConfig,
    config: MissionConfig = MISSION_1_HOSTAGE_RESCUE,
    friendlySquad: FriendlySquadController | null = null
  ) {
    this.config = config;
    this.missionCategory = config.missionCategory ?? 'rescue';
    this.player = player;
    this.enemyAiManager = enemyAiManager;
    this.escorts = Array.isArray(escortOrList) ? escortOrList : [escortOrList];
    this.friendlySquad = friendlySquad;
    this.requiresEscorts = this.missionCategory !== 'intel' && this.escorts.length > 0;
    this.audio = audio;

    for (let i = 0; i < this.escorts.length; i++) {
      this.escortPositions.push(this.escorts[i].getPosition());
    }

    const rescueThreatCounts = enemyAiManager.getRescueThreatCounts();
    this.objectiveManager = new MissionObjectiveManager(
      config.objectives,
      rescueThreatCounts.total,
      this.escorts.length,
      Boolean(config.locateBeforeEliminate),
      this.requiresEscorts
    );
    this.extractionZone = new ExtractionZoneController(
      scene,
      resourceManager,
      config.extractionZone,
      preset
    );
    this.intelTerminal = config.intelTerminal
      ? new IntelTerminalController(
          scene,
          resourceManager,
          config.intelTerminal,
          preset
        )
      : null;
    this.helicopter = config.hasHelicopterExtraction
      ? new ExtractionHelicopterController(
          scene,
          resourceManager,
          config.extractionZone,
          preset
        )
      : null;

    const deploy = config.playerDeploy;
    this.player.setDeployPose(
      deploy.x,
      deploy.y,
      deploy.z,
      deploy.bodyYaw,
      deploy.camYaw,
      deploy.camPitch
    );

    this.hudSnapshot = {
      missionId: config.id,
      missionCategory: this.missionCategory,
      missionNumber: config.briefing.missionNumber,
      missionName: config.briefing.missionName,
      lifecycle: MissionLifecycleState.BRIEFING,
      insertionActive: false,
      squadCount: (this.friendlySquad?.getCount() ?? 0) + 1,
      elapsedSec: 0,
      activeObjectiveIndex: 0,
      objectives: this.objectiveManager.getObjectivesSnapshot(),
      enemiesNeutralized: 0,
      enemiesTotal: enemyAiManager.getTotalCount(),
      hostageRescued: false,
      escortRescuedCount: 0,
      escortTotalCount: this.escorts.length,
      intelRecovered: false,
      intelDownloadProgress: 0,
      extractionUnlocked: false,
      extractionProgress: 0,
      extractionDistanceMeters: 0,
      extractionStatusText: 'Standby',
      result: null,
    };

    // Subscribe once per escort unit
    for (let i = 0; i < this.escorts.length; i++) {
      const unsub = this.escorts[i].subscribeRescueCompleted(() => {
        if (!this.stateController.isCombatAndAiAllowed()) return;
        const rescuedCount = this.getEscortsRescuedCount();
        const changed = this.objectiveManager.applyFacts({
          hostageLocated: true,
          escortsRescued: rescuedCount,
          hostageRescued: rescuedCount >= this.escorts.length,
        });
        this.audio.playHostageRescuedCue();
        if (changed) {
          this.syncExtractionUnlock();
          this.emitHudSnapshot(true);
        }
      });
      this.unsubEscortRescues.push(unsub);
    }

    this.resetMissionEntitiesOnly();
  }

  private getEscortsRescuedCount(): number {
    let count = 0;
    for (let i = 0; i < this.escorts.length; i++) {
      if (this.escorts[i].isRescued()) count++;
    }
    return count;
  }

  public getTerminalInteractState(): {
    visible: boolean;
    label: string;
    distanceMeters: number;
  } | null {
    if (!this.intelTerminal) return null;
    return {
      visible: this.intelTerminal.isInteractPromptVisible(),
      label: this.intelTerminal.getInteractActionLabel(),
      distanceMeters: this.intelTerminal.getDistanceToPlayer(this.player.getPosition()),
    };
  }

  public applyPreset(preset: GraphicsPresetConfig): void {
    this.extractionZone.applyPreset(preset);
    this.intelTerminal?.applyPreset(preset);
    this.helicopter?.applyPreset(preset);
  }

  public startMission(): void {
    this.resetMissionEntitiesOnly();
    this.stateController.startMission();
    if (this.config.hasHelicopterInsertion) {
      this.insertionActive = true;
      this.insertionElapsed = 0;
      this.insertionDisembarked = false;
      this.player.rig.root.visible = false;
      this.friendlySquad?.setAllVisible(false);
    }
    this.audio.playMissionBriefingCue();
    this.emitHudSnapshot(true);
  }

  public restartMission(): void {
    this.startMission();
  }

  public returnToBriefing(): void {
    this.resetMissionEntitiesOnly();
    this.insertionActive = false;
    this.player.rig.root.visible = true;
    this.stateController.resetToBriefing();
    this.emitHudSnapshot(true);
  }

  public isInsertionActive(): boolean {
    return this.insertionActive && this.stateController.isCombatAndAiAllowed();
  }

  public isExtractionBoardingActive(): boolean {
    return this.extractionBoardingActive;
  }

  public skipInsertion(): void {
    if (!this.insertionActive) return;
    this.insertionActive = false;
    this.insertionDisembarked = true;
    this.player.rig.root.visible = true;
    this.friendlySquad?.setAllVisible(true);
    this.helicopter?.reset();
    this.objectiveManager.applyFacts({ helicopterDeployed: true });
    this.audio.playObjectiveUpdateCue();
    this.emitHudSnapshot(true);
  }

  public updateInsertionCamera(dt: number, camera: THREE.PerspectiveCamera): void {
    if (!this.insertionActive || !this.stateController.isCombatAndAiAllowed()) return;

    this.insertionElapsed += dt;
    const deploy = this.config.playerDeploy;
    this.helicopter?.updateInsertion(
      dt,
      this.insertionElapsed,
      this.insertionDurationSec,
      deploy.x,
      deploy.y,
      deploy.z
    );

    // Squad disembarks onto the landing ground once helicopter touches down
    if (!this.insertionDisembarked && this.insertionElapsed >= this.insertionDurationSec * 0.45) {
      this.insertionDisembarked = true;
      this.player.rig.root.visible = true;
      this.friendlySquad?.setAllVisible(true);
      this.audio.playPickupCue();
    }

    // Lightweight aerial pan into player third-person shoulder position
    const phaseSplit = this.insertionDurationSec * 0.5;
    if (this.insertionElapsed < phaseSplit) {
      const t = Math.min(1, this.insertionElapsed / phaseSplit);
      const ease = 1 - Math.pow(1 - t, 2);
      this.insertCamPos.set(
        THREE.MathUtils.lerp(deploy.x - 10, deploy.x - 4.5, ease),
        THREE.MathUtils.lerp(deploy.y + 16.5, deploy.y + 5.8, ease),
        THREE.MathUtils.lerp(deploy.z - 28, deploy.z + 9.0, ease)
      );
      this.insertCamLook.set(
        deploy.x,
        THREE.MathUtils.lerp(deploy.y + 5.0, deploy.y + 1.4, ease),
        THREE.MathUtils.lerp(deploy.z - 10, deploy.z, ease)
      );
    } else {
      const t = Math.min(
        1,
        (this.insertionElapsed - phaseSplit) /
          Math.max(0.01, this.insertionDurationSec - phaseSplit)
      );
      const ease = t * t * (3 - 2 * t);
      const finalCamX = deploy.x + Math.sin(deploy.camYaw) * Math.cos(deploy.camPitch) * 3.7;
      const finalCamY = deploy.y + 1.48 + Math.sin(deploy.camPitch) * 3.7;
      const finalCamZ = deploy.z + Math.cos(deploy.camYaw) * Math.cos(deploy.camPitch) * 3.7;

      this.insertCamPos.set(
        THREE.MathUtils.lerp(deploy.x - 4.5, finalCamX, ease),
        THREE.MathUtils.lerp(deploy.y + 5.8, finalCamY, ease),
        THREE.MathUtils.lerp(deploy.z + 9.0, finalCamZ, ease)
      );
      this.insertCamLook.set(deploy.x, deploy.y + 1.48, deploy.z);
    }

    camera.position.copy(this.insertCamPos);
    camera.lookAt(this.insertCamLook);

    if (this.insertionElapsed >= this.insertionDurationSec) {
      this.skipInsertion();
    }
  }

  public getEscortPositions(): readonly THREE.Vector3[] {
    return this.escortPositions;
  }

  public pause(): void {
    const prev = this.stateController.getState();
    this.stateController.pause();
    if (this.stateController.getState() !== prev) {
      this.emitHudSnapshot(true);
    }
  }

  public resume(): void {
    const prev = this.stateController.getState();
    this.stateController.resume();
    if (this.stateController.getState() !== prev) {
      this.emitHudSnapshot(true);
    }
  }

  public isGameplayActive(): boolean {
    return this.stateController.isCombatAndAiAllowed();
  }

  public subscribeHud(listener: (snapshot: MissionHudSnapshot) => void): () => void {
    this.hudListeners.add(listener);
    this.buildSnapshotData();
    listener(this.hudSnapshot);
    return () => {
      this.hudListeners.delete(listener);
    };
  }

  private resetMissionEntitiesOnly(): void {
    const deploy = this.config.playerDeploy;
    this.player.setDeployPose(
      deploy.x,
      deploy.y,
      deploy.z,
      deploy.bodyYaw,
      deploy.camYaw,
      deploy.camPitch
    );
    this.player.resetSpawn();
    this.enemyAiManager.resetAll();
    this.friendlySquad?.reset(this.enemyAiManager.getCoverSystem());

    for (let i = 0; i < this.escorts.length; i++) {
      this.escorts[i].reset();
      this.escorts[i].setRescueUnlocked(false);
    }

    const rescueThreatCounts = this.enemyAiManager.getRescueThreatCounts();
    this.objectiveManager.reset(rescueThreatCounts.total, this.escorts.length);
    this.extractionZone.reset();
    this.intelTerminal?.reset();
    this.helicopter?.reset();

    this.terminalTick.state = 'LOCKED';
    this.terminalTick.progress = 0;
    this.terminalTick.promptVisible = false;
    this.terminalTick.justStarted = false;
    this.terminalTick.justCompleted = false;

    this.lastEnemiesAlive = this.enemyAiManager.getTotalCount();
    this.lastRescuedCount = 0;
    this.lastEmittedSecond = -1;
    this.lastEmittedObjIndex = -1;
    this.lastEmittedExtractionText = '';
    this.lastEmittedExtractionBucket = -1;
    this.lastEmittedIntelBucket = -1;
    this.lastEmittedUnlocked = false;
    this.lastEmittedInsertion = false;
    this.extractionDefenseAlerted = false;
    this.wave5Triggered = false;
    this.insertionActive = false;
    this.insertionElapsed = 0;
    this.insertionDisembarked = false;
    this.extractionBoardingActive = false;
    this.extractionBoardingElapsed = 0;
    this.lastResult = null;
  }

  public update(dt: number, interactPressed = false): void {
    if (!this.stateController.isCombatAndAiAllowed()) {
      return;
    }

    if (this.insertionActive) {
      return;
    }

    this.stateController.advanceTimer(dt);

    // 1. Check Failure Condition: Player HP <= 0
    if (!this.player.isAlive()) {
      this.failMission(
        this.missionCategory === 'intel'
          ? 'Operator eliminated during intel recovery.'
          : this.config.hasHelicopterExtraction
            ? 'Operator incapacitated during extraction mission.'
            : 'Operator incapacitated in combat.'
      );
      return;
    }

    // Final helicopter boarding & liftoff animation (Mission 4)
    if (this.extractionBoardingActive) {
      this.extractionBoardingElapsed += dt;
      const progress = Math.min(
        1,
        this.extractionBoardingElapsed / this.extractionBoardingDurationSec
      );
      const pad = this.config.extractionZone;
      for (let i = 0; i < this.escorts.length; i++) {
        this.escorts[i].updateBoarding(
          dt,
          pad.x,
          pad.y,
          pad.z,
          this.player.collisionWorld
        );
      }
      this.friendlySquad?.updateBoarding(
        dt,
        pad.x,
        pad.y,
        pad.z,
        this.player.collisionWorld
      );
      if (progress >= 0.48) {
        this.player.rig.root.visible = false;
      }
      this.helicopter?.updateBoardingDepart(dt, progress);

      if (progress >= 1) {
        this.extractionBoardingActive = false;
        this.completeMission();
      }
      return;
    }

    const playerPos = this.player.getPosition();
    const aliveEnemies = this.enemyAiManager.getAliveCount();
    const rescueThreats = this.enemyAiManager.getRescueThreatCounts();

    let objChanged = false;
    const prevObjId = this.objectiveManager.getActiveObjectiveId();

    // 2a. Mission 3 Forest Deploy & Facility Approach
    if (
      this.config.deployProgressZone &&
      isInsideZone2D(playerPos.x, playerPos.z, this.config.deployProgressZone)
    ) {
      if (this.objectiveManager.applyFacts({ forestDeployed: true })) {
        objChanged = true;
      }
    }

    if (
      this.config.facilityApproachZone &&
      isInsideZone2D(playerPos.x, playerPos.z, this.config.facilityApproachZone)
    ) {
      if (this.objectiveManager.applyFacts({ facilityReached: true })) {
        objChanged = true;
      }
    }

    // 2b. Mission 4 Territory Advance & Perimeter Infiltration
    if (
      this.config.territoryAdvanceZone &&
      isInsideZone2D(playerPos.x, playerPos.z, this.config.territoryAdvanceZone)
    ) {
      if (this.objectiveManager.applyFacts({ territoryAdvanced: true })) {
        objChanged = true;
      }
    }

    if (isInsideZone2D(playerPos.x, playerPos.z, this.config.infiltrationZone)) {
      if (this.objectiveManager.applyFacts({ infiltrated: true })) {
        objChanged = true;
      }
    }

    // 3. Threat elimination tracking + Mission 4 Sector Wave Orchestration
    if (aliveEnemies !== this.lastEnemiesAlive) {
      this.lastEnemiesAlive = aliveEnemies;
      if (
        this.objectiveManager.applyFacts({
          enemiesNeutralized: rescueThreats.neutralized,
        })
      ) {
        objChanged = true;
      }
    }

    if (this.config.enemySectorWaves && this.config.enemySectorWaves.length > 1) {
      const waveIdx = this.enemyAiManager.getCurrentWaveIndex();
      const waveAlive = this.enemyAiManager.getActiveAliveCount();

      // Wave 1 (LZ Security) cleared -> Unlock & spawn Wave 2 (Patrol Avenue)
      if (waveIdx === 0 && waveAlive === 0) {
        if (this.objectiveManager.applyFacts({ lzSecured: true })) {
          objChanged = true;
        }
        if (this.enemyAiManager.activateSectorWave(1)) {
          this.audio.playObjectiveUpdateCue();
        }
      } else if (waveIdx === 1) {
        if (waveAlive === 0) {
          // Patrol Avenue cleared -> deploy Wave 3 (Residential Quarter)
          if (this.enemyAiManager.activateSectorWave(2)) {
            this.audio.playObjectiveUpdateCue();
          }
        } else if (playerPos.z < 18) {
          // Prevent stragglers from lagging if player pushes rapidly
          this.enemyAiManager.alertAllToPosition(playerPos.x, playerPos.y, playerPos.z);
        }
      } else if (waveIdx === 2) {
        if (waveAlive === 0) {
          // Residential Quarter cleared -> deploy Wave 4 (Civilian Holding Compound)
          if (this.enemyAiManager.activateSectorWave(3)) {
            this.audio.playObjectiveUpdateCue();
          }
        } else if (playerPos.z < -7) {
          this.enemyAiManager.alertAllToPosition(playerPos.x, playerPos.y, playerPos.z);
        }
      }

      // Trigger Wave 5 (East Evacuation Street Ambush) once all civilians are rescued
      if (
        !this.wave5Triggered &&
        this.objectiveManager.isReadyForExtraction() &&
        this.enemyAiManager.getCurrentWaveIndex() < 4
      ) {
        this.wave5Triggered = true;
        if (this.enemyAiManager.activateSectorWave(4)) {
          this.enemyAiManager.alertAllToPosition(playerPos.x + 6, playerPos.y, playerPos.z);
          this.audio.playObjectiveUpdateCue();
        }
      }
    }

    // 4a. Hostage / Escort Locator (Missions 1 & 2)
    const activeAfterCombat = this.objectiveManager.getActiveObjectiveId();
    if (this.requiresEscorts && activeAfterCombat === MissionObjectiveId.LOCATE_HOSTAGE) {
      const inRoom = isInsideZone2D(
        playerPos.x,
        playerPos.z,
        this.config.hostageRoomZone
      );
      let nearAnyEscort = false;
      const locateRange = this.escorts.length > 1 ? 5.6 : 4.4;
      for (let i = 0; i < this.escorts.length; i++) {
        if (this.escorts[i].getDistanceToPlayer() <= locateRange) {
          nearAnyEscort = true;
          break;
        }
      }
      if (inRoom || nearAnyEscort) {
        if (this.objectiveManager.applyFacts({ hostageLocated: true })) {
          objChanged = true;
        }
      }
    }

    // 4b. Mission 3 Intelligence Room & Interactive Encrypted Data Terminal
    if (activeAfterCombat === MissionObjectiveId.REACH_INTEL_ROOM) {
      const roomZone = this.config.intelRoomZone ?? this.config.hostageRoomZone;
      if (isInsideZone2D(playerPos.x, playerPos.z, roomZone)) {
        if (this.objectiveManager.applyFacts({ intelRoomReached: true })) {
          objChanged = true;
        }
      }
    }

    if (this.intelTerminal) {
      const intelReady = this.objectiveManager.isReadyForIntelRecovery();
      this.intelTerminal.setUnlocked(intelReady);
      const tRes = this.intelTerminal.update(
        dt,
        playerPos,
        this.player.isAlive(),
        interactPressed,
        this.terminalTick
      );

      if (tRes.justStarted) {
        this.audio.playObjectiveUpdateCue();
      }

      if (tRes.state === 'DOWNLOADING') {
        if (this.objectiveManager.applyFacts({ intelDownloadProgress: tRes.progress })) {
          objChanged = true;
        }
      }

      if (tRes.justCompleted) {
        this.audio.playHostageRescuedCue();
        if (
          this.objectiveManager.applyFacts({
            intelDownloadProgress: 1,
            intelRecovered: true,
          })
        ) {
          objChanged = true;
        }
      }
    }

    // Sync rescue unlock across all escort units
    const rescueReady = this.objectiveManager.isReadyForHostageRescue();
    for (let i = 0; i < this.escorts.length; i++) {
      this.escorts[i].setRescueUnlocked(rescueReady);
    }

    const nextObjId = this.objectiveManager.getActiveObjectiveId();
    if (
      objChanged &&
      nextObjId !== prevObjId &&
      nextObjId !== MissionObjectiveId.REACH_EXTRACTION &&
      nextObjId !== MissionObjectiveId.DEFEND_EXTRACTION &&
      nextObjId !== MissionObjectiveId.OPERATION_COMPLETE
    ) {
      this.audio.playObjectiveUpdateCue();
    }

    // 5. Extraction Zone & Timed Helicopter Extraction
    const extractionUnlocked = this.objectiveManager.isReadyForExtraction();
    this.syncExtractionUnlock();

    const rescuedCount = this.getEscortsRescuedCount();
    const allRescued = this.requiresEscorts ? rescuedCount >= this.escorts.length : true;
    const isSoldierSquad =
      this.requiresEscorts &&
      (this.escorts.length > 1 || this.escorts[0]?.config.role === 'soldier');

    const ex = this.extractionZone.updateSquad(
      dt,
      playerPos,
      this.escortPositions,
      allRescued,
      isSoldierSquad,
      this.extractionTick,
      this.requiresEscorts
    );

    const defenseActive =
      extractionUnlocked && ex.playerInZone && ex.hostageInZone && !ex.confirmed;

    if (
      extractionUnlocked &&
      this.config.extractionZone.isDefenseSequence &&
      ex.playerInZone &&
      ex.hostageInZone &&
      !this.extractionDefenseAlerted
    ) {
      this.extractionDefenseAlerted = true;
      if (this.objectiveManager.applyFacts({ extractionReached: true })) {
        objChanged = true;
      }
      this.audio.playObjectiveUpdateCue();
      // Mobilize any remaining extraction-perimeter hostiles toward the LZ
      this.enemyAiManager.alertAllToPosition(
        this.config.extractionZone.x,
        this.config.extractionZone.y,
        this.config.extractionZone.z - 1.5
      );
    }

    this.helicopter?.update(
      dt,
      extractionUnlocked,
      defenseActive,
      ex.holdProgress,
      ex.confirmed
    );

    if (extractionUnlocked && ex.confirmed) {
      if (
        this.config.hasHelicopterInsertion &&
        this.objectiveManager.advancePastDefendForBoarding()
      ) {
        this.extractionBoardingActive = true;
        this.extractionBoardingElapsed = 0;
        this.audio.playObjectiveUpdateCue();
        this.emitHudSnapshot(true);
        return;
      }
      this.completeMission();
      return;
    }

    // Emit HUD updates ONLY when meaningful discrete data changes (zero React spam)
    const wholeSecond = Math.floor(this.stateController.getElapsedSec());
    const progressBucket = Math.round(ex.holdProgress * 20);
    const intelBucket = Math.round((this.intelTerminal?.getDownloadProgress() ?? 0) * 20);
    const activeIdx = this.objectiveManager.getActiveIndex();
    const insertNow = this.isInsertionActive();

    if (
      objChanged ||
      rescuedCount !== this.lastRescuedCount ||
      wholeSecond !== this.lastEmittedSecond ||
      activeIdx !== this.lastEmittedObjIndex ||
      ex.statusText !== this.lastEmittedExtractionText ||
      progressBucket !== this.lastEmittedExtractionBucket ||
      intelBucket !== this.lastEmittedIntelBucket ||
      ex.unlocked !== this.lastEmittedUnlocked ||
      insertNow !== this.lastEmittedInsertion ||
      this.stateController.getState() !== this.lastEmittedLifecycle
    ) {
      this.lastRescuedCount = rescuedCount;
      this.emitHudSnapshot(false);
    }
  }

  public failMission(reason: string): void {
    if (!this.stateController.fail(reason)) return;
    this.audio.playMissionFailedCue();
    const rescuedCount = this.getEscortsRescuedCount();
    const intelDone = this.intelTerminal?.isCompleted() ?? false;
    this.lastResult = {
      outcome: 'FAILED',
      missionCategory: this.missionCategory,
      missionNumber: this.config.briefing.missionNumber,
      missionName: this.config.briefing.missionName,
      successSummary: this.config.briefing.successSummary ?? '',
      failureReason: reason,
      elapsedSec: this.stateController.getElapsedSec(),
      enemiesNeutralized: Math.max(
        0,
        this.enemyAiManager.getTotalCount() - this.enemyAiManager.getAliveCount()
      ),
      enemiesTotal: this.enemyAiManager.getTotalCount(),
      hostageRescued: this.requiresEscorts ? rescuedCount >= this.escorts.length : intelDone,
      escortRescuedCount: rescuedCount,
      escortTotalCount: this.escorts.length,
      intelRecovered: intelDone,
      objectives: this.objectiveManager.getObjectivesSnapshot(),
    };
    this.emitHudSnapshot(true);
  }

  private completeMission(): void {
    const intelDone = this.intelTerminal?.isCompleted() ?? true;
    this.objectiveManager.applyFacts({
      intelRecovered: intelDone,
      extractionCompleted: true,
    });
    for (let i = 0; i < this.escorts.length; i++) {
      this.escorts[i].markExtractedSafe();
    }
    if (!this.stateController.complete()) return;

    this.audio.playExtractionConfirmedCue();
    this.audio.playMissionSuccessCue();

    this.lastResult = {
      outcome: 'COMPLETED',
      missionCategory: this.missionCategory,
      missionNumber: this.config.briefing.missionNumber,
      missionName: this.config.briefing.missionName,
      successSummary:
        this.config.briefing.successSummary ??
        'All mission objectives and extraction confirmed.',
      failureReason: null,
      elapsedSec: this.stateController.getElapsedSec(),
      enemiesNeutralized: Math.max(
        0,
        this.enemyAiManager.getTotalCount() - this.enemyAiManager.getAliveCount()
      ),
      enemiesTotal: this.enemyAiManager.getTotalCount(),
      hostageRescued: true,
      escortRescuedCount: this.escorts.length,
      escortTotalCount: this.escorts.length,
      intelRecovered: intelDone,
      objectives: this.objectiveManager.getObjectivesSnapshot(),
    };
    this.emitHudSnapshot(true);
  }

  private syncExtractionUnlock(): void {
    this.extractionZone.setUnlocked(this.objectiveManager.isReadyForExtraction());
  }

  private buildSnapshotData(): void {
    const lifecycle = this.stateController.getState();
    const elapsedSec = this.stateController.getElapsedSec();
    const total = this.enemyAiManager.getTotalCount();
    const neutralized = Math.max(0, total - this.enemyAiManager.getAliveCount());
    const rescuedCount = this.getEscortsRescuedCount();
    const intelDone = this.intelTerminal?.isCompleted() ?? false;
    const intelProg = this.intelTerminal?.getDownloadProgress() ?? 0;

    this.hudSnapshot.missionId = this.config.id;
    this.hudSnapshot.missionCategory = this.missionCategory;
    this.hudSnapshot.missionNumber = this.config.briefing.missionNumber;
    this.hudSnapshot.missionName = this.config.briefing.missionName;
    this.hudSnapshot.lifecycle = lifecycle;
    this.hudSnapshot.insertionActive = this.isInsertionActive();
    this.hudSnapshot.squadCount = (this.friendlySquad?.getCount() ?? 0) + 1;
    this.hudSnapshot.elapsedSec = elapsedSec;
    this.hudSnapshot.activeObjectiveIndex = this.objectiveManager.getActiveIndex();
    this.hudSnapshot.objectives = this.objectiveManager.getObjectivesSnapshot();
    this.hudSnapshot.enemiesNeutralized = neutralized;
    this.hudSnapshot.enemiesTotal = total;
    this.hudSnapshot.hostageRescued = this.requiresEscorts
      ? rescuedCount >= this.escorts.length
      : intelDone;
    this.hudSnapshot.escortRescuedCount = rescuedCount;
    this.hudSnapshot.escortTotalCount = this.escorts.length;
    this.hudSnapshot.intelRecovered = intelDone;
    this.hudSnapshot.intelDownloadProgress = intelProg;
    this.hudSnapshot.extractionUnlocked = this.extractionZone
      ? this.objectiveManager.isReadyForExtraction()
      : false;
    this.hudSnapshot.extractionProgress = this.extractionTick.holdProgress;
    this.hudSnapshot.extractionDistanceMeters = this.extractionTick.distanceMeters;
    this.hudSnapshot.extractionStatusText = this.extractionTick.statusText;
    this.hudSnapshot.result = this.lastResult;
  }

  private emitHudSnapshot(force: boolean): void {
    if (this.hudListeners.size === 0 && !force) return;
    this.buildSnapshotData();

    this.lastEmittedSecond = Math.floor(this.hudSnapshot.elapsedSec);
    this.lastEmittedLifecycle = this.hudSnapshot.lifecycle;
    this.lastEmittedObjIndex = this.hudSnapshot.activeObjectiveIndex;
    this.lastEmittedExtractionText = this.hudSnapshot.extractionStatusText;
    this.lastEmittedExtractionBucket = Math.round(
      this.hudSnapshot.extractionProgress * 20
    );
    this.lastEmittedIntelBucket = Math.round(
      this.hudSnapshot.intelDownloadProgress * 20
    );
    this.lastEmittedUnlocked = this.hudSnapshot.extractionUnlocked;
    this.lastEmittedInsertion = this.hudSnapshot.insertionActive;

    const payload: MissionHudSnapshot = { ...this.hudSnapshot };
    this.hudListeners.forEach((cb) => cb(payload));
  }

  public dispose(scene: THREE.Scene): void {
    for (let i = 0; i < this.unsubEscortRescues.length; i++) {
      this.unsubEscortRescues[i]();
    }
    this.unsubEscortRescues.length = 0;
    this.hudListeners.clear();
    this.extractionZone.dispose(scene);
    this.intelTerminal?.dispose(scene);
    this.helicopter?.dispose(scene);
  }
}
