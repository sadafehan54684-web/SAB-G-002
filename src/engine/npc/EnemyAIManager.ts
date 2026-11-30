import * as THREE from 'three';
import { WeaponAudioSystem } from '../audio/WeaponAudioSystem';
import {
  EnemySectorWaveConfig,
  MissionEnvironmentId,
} from '../mission/types';
import { CollisionWorld } from '../player/CollisionWorld';
import { GraphicsPreset, GraphicsPresetConfig } from '../types';
import { DamageSystem } from '../weapon/DamageSystem';
import { DamageableTarget } from '../weapon/types';
import { CoverPointSystem } from './CoverPointSystem';
import { EnemyAIController } from './EnemyAIController';
import { EnemyDetectionSystem } from './EnemyDetectionSystem';
import { DifficultyLevel, SquadTactics } from './SquadTactics';
import {
  COMPOUND_COVER_TEMPLATES,
  DEFAULT_ENEMY_SPAWNS,
  FACTORY_COVER_TEMPLATES,
  LAST_HOPE_COVER_TEMPLATES,
  MAX_ACTIVE_ENEMIES,
  MOUNTAIN_BASE_COVER_TEMPLATES,
  NPC_PRESET_TUNING,
} from './NPCConfig';
import { SharedNPCRigLibrary } from './NPCModelBuilder';
import {
  AimAssistTarget,
  DamagePopupHudItem,
  EnemyAIPhaseHooks,
  EnemyBarHudItem,
  EnemySpawnConfig,
  EnemyWorldHudSnapshot,
  PlayerPerceptionContext,
  TargetStealthState,
} from './types';

const MAX_DAMAGE_POPUPS = 14;
const MAX_DROPPED_MEDKITS = 4;

interface PopupSlot {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vy: number;
  driftX: number;
  age: number;
  maxAge: number;
  label: string;
  isHeadshot: boolean;
  isHeal: boolean;
  isInterrupt: boolean;
}

interface MedkitDropSlot {
  active: boolean;
  x: number;
  y: number;
  z: number;
  bobPhase: number;
  mesh: THREE.Group;
}

/**
 * Centralized Enemy AI coordinator capped at MAX_ACTIVE_ENEMIES (3-4 units).
 * Staggers per-enemy visibility/AI updates, manages dropped medkits and pooled
 * damage popups, supplies aim-assist targets, and projects enemy HP bars.
 */
export class EnemyAIManager {
  private readonly scene: THREE.Scene;
  private readonly enemies: EnemyAIController[] = [];
  private readonly coverSystem: CoverPointSystem;
  private readonly detectionSystem = new EnemyDetectionSystem();
  private readonly tactics: SquadTactics;
  private readonly damageSystem: DamageSystem;
  private activePreset: GraphicsPreset;

  private readonly medkitDrops: MedkitDropSlot[] = [];
  private medkitCursor = 0;

  private readonly popupPool: PopupSlot[] = [];
  private popupCursor = 0;

  private readonly aimAssistSlots: AimAssistTarget[] = [];
  private readonly aimAssistResult: AimAssistTarget[] = [];

  private readonly worldHudSnapshot: EnemyWorldHudSnapshot;
  private readonly projVec = new THREE.Vector3();
  private readonly losVec = new THREE.Vector3();
  private readonly losHit = {
    hit: false,
    distance: 0,
    x: 0,
    y: 0,
    z: 0,
    nx: 0,
    ny: 1,
    nz: 0,
    surface: 'concrete' as const,
    targetId: null,
  };

  private readonly sectorWaves: readonly EnemySectorWaveConfig[] | null;
  private currentWaveIndex = 0;
  private previousWavesNeutralized = 0;
  private readonly totalMissionEnemyCount: number;
  private readonly totalMissionRescueThreatCount: number;

  private readonly playerStealth: TargetStealthState = {
    speed: 0,
    isCrouching: false,
    isSprinting: false,
  };
  private teammateScanTimer = 0;
  private footstepNoiseCooldown = 0;

  constructor(
    scene: THREE.Scene,
    rigLibrary: SharedNPCRigLibrary,
    damageSystem: DamageSystem,
    preset: GraphicsPresetConfig,
    spawns: readonly EnemySpawnConfig[] = DEFAULT_ENEMY_SPAWNS,
    environmentId: MissionEnvironmentId = 'compound',
    sectorWaves?: readonly EnemySectorWaveConfig[]
  ) {
    this.scene = scene;
    this.damageSystem = damageSystem;
    this.activePreset = preset.id;
    this.coverSystem = new CoverPointSystem(
      environmentId === 'last_hope_city'
        ? LAST_HOPE_COVER_TEMPLATES
        : environmentId === 'abandoned_factory'
          ? FACTORY_COVER_TEMPLATES
          : environmentId === 'mountain_base'
            ? MOUNTAIN_BASE_COVER_TEMPLATES
            : COMPOUND_COVER_TEMPLATES
    );

    this.tactics = new SquadTactics(this.enemies);
    this.sectorWaves = sectorWaves && sectorWaves.length > 0 ? sectorWaves : null;
    if (this.sectorWaves) {
      let totalAll = 0;
      let totalRescue = 0;
      for (let w = 0; w < this.sectorWaves.length; w++) {
        const wList = this.sectorWaves[w].enemies;
        totalAll += wList.length;
        for (let k = 0; k < wList.length; k++) {
          if (wList[k].isRescueThreat) totalRescue++;
        }
      }
      this.totalMissionEnemyCount = totalAll;
      this.totalMissionRescueThreatCount = totalRescue > 0 ? totalRescue : totalAll;
    } else {
      this.totalMissionEnemyCount = Math.min(spawns.length, MAX_ACTIVE_ENEMIES);
      let r = 0;
      for (let i = 0; i < this.totalMissionEnemyCount; i++) {
        if (spawns[i].isRescueThreat) r++;
      }
      this.totalMissionRescueThreatCount = r > 0 ? r : this.totalMissionEnemyCount;
    }

    const bars: EnemyBarHudItem[] = [];
    for (let i = 0; i < MAX_ACTIVE_ENEMIES; i++) {
      this.aimAssistSlots.push({ x: 0, y: 0, z: 0 });
      bars.push({
        active: false,
        id: '',
        callsign: '',
        screenX: -1,
        screenY: -1,
        hp: 0,
        maxHp: 100,
        damageTrailRatio: 1,
        isHealing: false,
        healProgress: 0,
        healKitsLeft: 0,
        distanceMeters: 0,
      });
    }

    const popups: DamagePopupHudItem[] = [];
    for (let i = 0; i < MAX_DAMAGE_POPUPS; i++) {
      this.popupPool.push({
        active: false,
        x: 0,
        y: 0,
        z: 0,
        vy: 0,
        driftX: 0,
        age: 0,
        maxAge: 0.9,
        label: '',
        isHeadshot: false,
        isHeal: false,
        isInterrupt: false,
      });
      popups.push({
        active: false,
        screenX: -1,
        screenY: -1,
        label: '',
        isHeadshot: false,
        isHeal: false,
        isInterrupt: false,
        alpha: 0,
        scale: 1,
      });
    }

    this.worldHudSnapshot = { bars, popups };

    for (let i = 0; i < MAX_DROPPED_MEDKITS; i++) {
      const mesh = rigLibrary.buildMedkitPickupGroup();
      scene.add(mesh);
      this.medkitDrops.push({
        active: false,
        x: 0,
        y: 0,
        z: 0,
        bobPhase: i * 1.3,
        mesh,
      });
    }

    const feedbackListener = {
      onDamagePopup: (
        x: number,
        y: number,
        z: number,
        label: string,
        isHeadshot: boolean,
        isHeal: boolean,
        isInterrupt: boolean
      ) => this.spawnPopup(x, y, z, label, isHeadshot, isHeal, isInterrupt),
      onDropMedkit: (x: number, y: number, z: number) =>
        this.spawnMedkitPickup(x, y, z),
      onRequestSupport: (
        requester: EnemyAIController,
        x: number,
        y: number,
        z: number
      ) => this.broadcastSupportRequest(requester, x, y, z),
    };

    const initialSpawns = this.sectorWaves ? this.sectorWaves[0].enemies : spawns;
    const count = Math.min(initialSpawns.length, MAX_ACTIVE_ENEMIES);
    for (let i = 0; i < count; i++) {
      const cfg = initialSpawns[i];
      const rig = rigLibrary.buildEnemySoldierRig(cfg.id, preset);
      scene.add(rig.root);

      const staggerOffset = (i / Math.max(1, count)) * 0.14;
      const controller = new EnemyAIController(
        cfg,
        rig,
        this.coverSystem,
        this.detectionSystem,
        staggerOffset,
        feedbackListener,
        this.tactics.hooks
      );
      this.enemies.push(controller);
      this.damageSystem.registerTarget(controller.damageTarget);
    }
  }

  private spawnPopup(
    x: number,
    y: number,
    z: number,
    label: string,
    isHeadshot: boolean,
    isHeal: boolean,
    isInterrupt: boolean
  ): void {
    const slot = this.popupPool[this.popupCursor];
    this.popupCursor = (this.popupCursor + 1) % MAX_DAMAGE_POPUPS;

    slot.active = true;
    slot.x = x + (Math.random() - 0.5) * 0.24;
    slot.y = y;
    slot.z = z + (Math.random() - 0.5) * 0.24;
    slot.vy = isHeadshot ? 1.45 : isInterrupt ? 1.3 : 1.1;
    slot.driftX = (Math.random() - 0.5) * 0.45;
    slot.age = 0;
    slot.maxAge = isHeadshot || isInterrupt ? 1.05 : 0.85;
    slot.label = label;
    slot.isHeadshot = isHeadshot;
    slot.isHeal = isHeal;
    slot.isInterrupt = isInterrupt;
  }

  private spawnMedkitPickup(x: number, y: number, z: number): void {
    let targetSlot: MedkitDropSlot | null = null;
    for (let i = 0; i < this.medkitDrops.length; i++) {
      if (!this.medkitDrops[i].active) {
        targetSlot = this.medkitDrops[i];
        break;
      }
    }
    if (!targetSlot) {
      targetSlot = this.medkitDrops[this.medkitCursor];
      this.medkitCursor = (this.medkitCursor + 1) % this.medkitDrops.length;
    }

    targetSlot.active = true;
    targetSlot.x = x;
    targetSlot.y = y + 0.12;
    targetSlot.z = z;
    targetSlot.mesh.position.set(targetSlot.x, targetSlot.y, targetSlot.z);
    targetSlot.mesh.visible = true;
  }

  public applyPreset(preset: GraphicsPreset): void {
    this.activePreset = preset;
    for (let i = 0; i < this.enemies.length; i++) {
      this.enemies[i].applyPreset(preset);
    }
  }

  /** Enemy skill profile: 'recruit' | 'regular' (default, neutral) | 'veteran'. */
  public setDifficulty(level: DifficultyLevel): void {
    this.tactics.setDifficulty(level);
  }

  public resetAll(): void {
    this.tactics.reset();
    this.coverSystem.releaseAll();
    this.currentWaveIndex = 0;
    this.previousWavesNeutralized = 0;

    const firstWave = this.sectorWaves ? this.sectorWaves[0].enemies : null;
    const count = Math.max(1, this.enemies.length);
    for (let i = 0; i < this.enemies.length; i++) {
      const staggerOffset = (i / count) * 0.14;
      if (firstWave && firstWave[i]) {
        this.enemies[i].reconfigure(firstWave[i], staggerOffset);
      } else {
        this.enemies[i].reset(staggerOffset);
      }
    }
    for (let i = 0; i < this.popupPool.length; i++) {
      this.popupPool[i].active = false;
    }
    for (let i = 0; i < this.medkitDrops.length; i++) {
      this.medkitDrops[i].active = false;
      this.medkitDrops[i].mesh.visible = false;
    }
  }

  public getCurrentWaveIndex(): number {
    return this.currentWaveIndex;
  }

  public getWaveCount(): number {
    return this.sectorWaves ? this.sectorWaves.length : 1;
  }

  public activateSectorWave(waveIndex: number): boolean {
    if (!this.sectorWaves) return false;
    if (waveIndex <= this.currentWaveIndex || waveIndex >= this.sectorWaves.length) {
      return false;
    }

    // Tally neutralized units from the departing wave before redeploying pooled slots
    let deadInPrev = 0;
    for (let i = 0; i < this.enemies.length; i++) {
      if (this.enemies[i].isDead()) deadInPrev++;
    }
    this.previousWavesNeutralized += deadInPrev;
    this.currentWaveIndex = waveIndex;
    this.coverSystem.releaseAll();

    const waveEnemies = this.sectorWaves[waveIndex].enemies;
    const count = Math.min(this.enemies.length, waveEnemies.length);
    for (let i = 0; i < count; i++) {
      const staggerOffset = (i / Math.max(1, count)) * 0.14;
      this.enemies[i].reconfigure(waveEnemies[i], staggerOffset);
    }
    return true;
  }

  public getActiveEnemies(): readonly EnemyAIController[] {
    return this.enemies;
  }

  public getCoverSystem(): CoverPointSystem {
    return this.coverSystem;
  }

  public setAllVisible(visible: boolean): void {
    for (let i = 0; i < this.enemies.length; i++) {
      this.enemies[i].rig.root.visible = visible;
    }
    if (!visible) {
      for (let i = 0; i < this.medkitDrops.length; i++) {
        this.medkitDrops[i].mesh.visible = false;
      }
    } else {
      for (let i = 0; i < this.medkitDrops.length; i++) {
        this.medkitDrops[i].mesh.visible = this.medkitDrops[i].active;
      }
    }
  }

  public setPhaseHooks(hooks?: EnemyAIPhaseHooks): void {
    for (let i = 0; i < this.enemies.length; i++) {
      this.enemies[i].setPhaseHooks(hooks);
    }
  }

  public getDetectionSystem(): EnemyDetectionSystem {
    return this.detectionSystem;
  }

  public reportNoiseStimulus(
    kind: 'gunshot' | 'footstep',
    x: number,
    y: number,
    z: number,
    baseRadiusMeters: number,
    collisionWorld: CollisionWorld
  ): number {
    let alertedCount = 0;
    for (let i = 0; i < this.enemies.length; i++) {
      if (
        this.enemies[i].onSoundStimulus(
          kind,
          x,
          y,
          z,
          baseRadiusMeters,
          collisionWorld
        )
      ) {
        alertedCount++;
      }
    }
    return alertedCount;
  }

  public broadcastSupportRequest(
    requester: EnemyAIController,
    x: number,
    y: number,
    z: number,
    maxRadioRangeMeters = 22.0
  ): number {
    const reqPos = requester.getPosition();
    const maxSq = maxRadioRangeMeters * maxRadioRangeMeters;
    let notified = 0;
    for (let i = 0; i < this.enemies.length; i++) {
      const ally = this.enemies[i];
      if (ally === requester || ally.isDead()) continue;
      const pos = ally.getPosition();
      const dx = pos.x - reqPos.x;
      const dz = pos.z - reqPos.z;
      if (dx * dx + dz * dz <= maxSq) {
        ally.onSupportCallout(x, y, z);
        notified++;
      }
    }
    return notified;
  }

  public update(
    dt: number,
    playerPos: THREE.Vector3,
    playerChestYOffset: number,
    playerTarget: DamageableTarget | null,
    playerAlive: boolean,
    collisionWorld: CollisionWorld,
    audioSystem: WeaponAudioSystem,
    onPickupMedkit?: () => boolean,
    playerPerception?: PlayerPerceptionContext
  ): void {
    const tuning = NPC_PRESET_TUNING[this.activePreset];

    let stealthArg: TargetStealthState | undefined;
    if (playerPerception) {
      this.playerStealth.speed = playerPerception.speed;
      this.playerStealth.isCrouching = playerPerception.isCrouching;
      this.playerStealth.isSprinting = playerPerception.isSprinting;
      stealthArg = this.playerStealth;

      if (playerAlive) {
        if (playerPerception.justFiredShot) {
          this.reportNoiseStimulus(
            'gunshot',
            playerPos.x,
            playerPos.y,
            playerPos.z,
            32.0,
            collisionWorld
          );
        }
        if (this.footstepNoiseCooldown > 0) {
          this.footstepNoiseCooldown = Math.max(0, this.footstepNoiseCooldown - dt);
        } else if (!playerPerception.isCrouching) {
          if (playerPerception.isSprinting || playerPerception.speed >= 5.0) {
            this.reportNoiseStimulus(
              'footstep',
              playerPos.x,
              playerPos.y,
              playerPos.z,
              9.5,
              collisionWorld
            );
            this.footstepNoiseCooldown = 0.28;
          } else if (playerPerception.speed >= 2.2) {
            this.reportNoiseStimulus(
              'footstep',
              playerPos.x,
              playerPos.y,
              playerPos.z,
              3.8,
              collisionWorld
            );
            this.footstepNoiseCooldown = 0.38;
          }
        }
      }
    }

    // Squad-level roles (suppress / flank / split search) refreshed ~3x per second
    this.tactics.update(dt, playerPos, playerAlive, collisionWorld);

    for (let i = 0; i < this.enemies.length; i++) {
      this.enemies[i].update(
        dt,
        tuning,
        playerPos,
        playerChestYOffset,
        playerTarget,
        playerAlive,
        collisionWorld,
        audioSystem,
        stealthArg
      );
    }

    // Periodic teammate observation (fallen teammate detection & position memory)
    this.teammateScanTimer += dt;
    if (this.teammateScanTimer >= 0.22) {
      this.teammateScanTimer = 0;
      for (let i = 0; i < this.enemies.length; i++) {
        const observer = this.enemies[i];
        if (observer.isDead()) continue;
        for (let j = 0; j < this.enemies.length; j++) {
          if (i === j) continue;
          observer.observeTeammate(this.enemies[j], collisionWorld);
        }
      }
    }

    // Update active damage popups
    for (let i = 0; i < this.popupPool.length; i++) {
      const p = this.popupPool[i];
      if (!p.active) continue;
      p.age += dt;
      if (p.age >= p.maxAge) {
        p.active = false;
        continue;
      }
      p.y += p.vy * dt;
      p.vy = Math.max(0.25, p.vy - 0.9 * dt);
      p.x += p.driftX * dt;
    }

    // Update dropped 3D medkit pickups
    for (let i = 0; i < this.medkitDrops.length; i++) {
      const drop = this.medkitDrops[i];
      if (!drop.active) continue;
      drop.bobPhase += dt * 3.1;
      drop.mesh.rotation.y += dt * 1.8;
      drop.mesh.position.y = drop.y + Math.sin(drop.bobPhase) * 0.05;

      if (playerAlive && onPickupMedkit) {
        const dx = playerPos.x - drop.x;
        const dz = playerPos.z - drop.z;
        const dy = Math.abs(playerPos.y - (drop.y - 0.12));
        if (dx * dx + dz * dz <= 1.85 * 1.85 && dy <= 1.5) {
          if (onPickupMedkit()) {
            drop.active = false;
            drop.mesh.visible = false;
            audioSystem.playPickupCue();
            this.spawnPopup(
              drop.x,
              drop.y + 0.9,
              drop.z,
              '+MEDKIT',
              false,
              true,
              false
            );
          }
        }
      }
    }
  }

  public getAimAssistTargets(): readonly AimAssistTarget[] {
    this.aimAssistResult.length = 0;
    for (let i = 0; i < this.enemies.length; i++) {
      const enemy = this.enemies[i];
      if (enemy.isDead()) continue;
      const pos = enemy.getPosition();
      const slot = this.aimAssistSlots[i];
      slot.x = pos.x;
      slot.y = pos.y + 1.25;
      slot.z = pos.z;
      this.aimAssistResult.push(slot);
    }
    return this.aimAssistResult;
  }

  public projectWorldHud(
    camera: THREE.PerspectiveCamera,
    collisionWorld: CollisionWorld
  ): EnemyWorldHudSnapshot {
    const camPos = camera.position;
    const bars = this.worldHudSnapshot.bars;

    for (let i = 0; i < bars.length; i++) {
      const bar = bars[i];
      const enemy = i < this.enemies.length ? this.enemies[i] : null;
      if (!enemy || enemy.isDead()) {
        bar.active = false;
        continue;
      }

      const pos = enemy.getPosition();
      const hp = enemy.getHealth();
      const maxHp = enemy.getMaxHealth();
      const isHealing = enemy.isHealingActive();
      const recentlyHit = enemy.getLastDamagedTimer() > 0;
      const canSeePlayer = enemy.canSeePlayer();

      const dx = pos.x - camPos.x;
      const dyHead = pos.y + 1.55 - camPos.y;
      const dz = pos.z - camPos.z;
      const dist = Math.hypot(dx, dyHead, dz);

      if (dist > 38) {
        bar.active = false;
        continue;
      }

      const damaged = hp < maxHp - 0.1;
      let shouldShow = damaged || isHealing || recentlyHit || canSeePlayer;

      let occluded = false;
      if (dist > 1.0) {
        const inv = 1 / dist;
        this.losVec.set(dx * inv, dyHead * inv, dz * inv);
        occluded = collisionWorld.raycastHit(
          camPos.x,
          camPos.y,
          camPos.z,
          this.losVec.x,
          this.losVec.y,
          this.losVec.z,
          dist - 0.4,
          this.losHit
        );
      }

      if (!shouldShow && dist <= 22 && !occluded) {
        shouldShow = true;
      }
      if (occluded && !recentlyHit && !(isHealing && dist <= 24)) {
        shouldShow = false;
      }

      if (!shouldShow) {
        bar.active = false;
        continue;
      }

      this.projVec.set(pos.x, pos.y + 2.1, pos.z);
      this.projVec.project(camera);
      if (this.projVec.z >= 1 || this.projVec.z <= -1) {
        bar.active = false;
        continue;
      }

      const sx = (this.projVec.x + 1) * 0.5;
      const sy = (1 - this.projVec.y) * 0.5;
      if (sx < 0.03 || sx > 0.97 || sy < 0.04 || sy > 0.94) {
        bar.active = false;
        continue;
      }

      bar.active = true;
      bar.id = enemy.config.id;
      bar.callsign = enemy.config.callsign;
      bar.screenX = sx;
      bar.screenY = sy;
      bar.hp = hp;
      bar.maxHp = maxHp;
      bar.damageTrailRatio = enemy.getDamageTrailRatio();
      bar.isHealing = isHealing;
      bar.healProgress = enemy.getHealProgress();
      bar.healKitsLeft = enemy.getHealKitsRemaining();
      bar.distanceMeters = dist;
    }

    const popups = this.worldHudSnapshot.popups;
    for (let i = 0; i < MAX_DAMAGE_POPUPS; i++) {
      const src = this.popupPool[i];
      const out = popups[i];
      if (!src.active) {
        out.active = false;
        continue;
      }

      this.projVec.set(src.x, src.y, src.z);
      this.projVec.project(camera);
      if (this.projVec.z >= 1 || this.projVec.z <= -1) {
        out.active = false;
        continue;
      }

      const sx = (this.projVec.x + 1) * 0.5;
      const sy = (1 - this.projVec.y) * 0.5;
      if (sx < 0.02 || sx > 0.98 || sy < 0.02 || sy > 0.96) {
        out.active = false;
        continue;
      }

      const t = src.age / src.maxAge;
      const fadeOut = t < 0.65 ? 1 : Math.max(0, 1 - (t - 0.65) / 0.35);
      const popScale =
        t < 0.14
          ? 0.8 + (t / 0.14) * (src.isHeadshot ? 0.5 : 0.3)
          : src.isHeadshot
            ? 1.15
            : 1.0;

      out.active = true;
      out.screenX = sx;
      out.screenY = sy;
      out.label = src.label;
      out.isHeadshot = src.isHeadshot;
      out.isHeal = src.isHeal;
      out.isInterrupt = src.isInterrupt;
      out.alpha = fadeOut;
      out.scale = popScale;
    }

    return this.worldHudSnapshot;
  }

  public getActiveAliveCount(): number {
    let alive = 0;
    for (let i = 0; i < this.enemies.length; i++) {
      if (!this.enemies[i].isDead()) alive++;
    }
    return alive;
  }

  public getAliveCount(): number {
    if (this.sectorWaves) {
      return Math.max(0, this.totalMissionEnemyCount - this.getNeutralizedTotal());
    }
    return this.getActiveAliveCount();
  }

  public getNeutralizedTotal(): number {
    if (!this.sectorWaves) {
      return Math.max(0, this.enemies.length - this.getActiveAliveCount());
    }
    let activeDead = 0;
    for (let i = 0; i < this.enemies.length; i++) {
      if (this.enemies[i].isDead()) activeDead++;
    }
    return Math.min(this.totalMissionEnemyCount, this.previousWavesNeutralized + activeDead);
  }

  public getTotalCount(): number {
    return this.totalMissionEnemyCount;
  }

  public getRescueThreatCounts(): { neutralized: number; total: number } {
    if (this.sectorWaves) {
      const total = this.totalMissionRescueThreatCount;
      const neutralized = Math.min(total, this.getNeutralizedTotal());
      return { neutralized, total };
    }

    let taggedTotal = 0;
    let taggedNeutralized = 0;
    for (let i = 0; i < this.enemies.length; i++) {
      const e = this.enemies[i];
      if (e.config.isRescueThreat) {
        taggedTotal++;
        if (e.isDead()) taggedNeutralized++;
      }
    }
    if (taggedTotal > 0) {
      return { neutralized: taggedNeutralized, total: taggedTotal };
    }
    const total = this.enemies.length;
    return { neutralized: Math.max(0, total - this.getActiveAliveCount()), total };
  }

  public alertAllToPosition(x: number, y: number, z: number): void {
    for (let i = 0; i < this.enemies.length; i++) {
      this.enemies[i].alertToPosition(x, y, z);
    }
  }

  public dispose(): void {
    for (let i = 0; i < this.enemies.length; i++) {
      const enemy = this.enemies[i];
      this.damageSystem.unregisterTarget(enemy.damageTarget.id);
      this.scene.remove(enemy.rig.root);
      enemy.rig.disposeRig?.();
    }
    for (let i = 0; i < this.medkitDrops.length; i++) {
      this.scene.remove(this.medkitDrops[i].mesh);
    }
    this.medkitDrops.length = 0;
    this.coverSystem.releaseAll();
    this.enemies.length = 0;
  }
}
