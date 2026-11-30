import * as THREE from 'three';
import { PlayerJointRig } from '../player/types';
import { GraphicsPreset } from '../types';

export enum EnemyAIState {
  IDLE = 'IDLE',
  PATROL = 'PATROL',
  ALERT = 'ALERT',
  INVESTIGATE = 'INVESTIGATE',
  CHASE = 'CHASE',
  ATTACK = 'ATTACK',
  TAKE_COVER = 'TAKE_COVER',
  RETURN_TO_PATROL = 'RETURN_TO_PATROL',
  DEAD = 'DEAD',
}

export enum HostageState {
  IDLE = 'IDLE',
  SCARED = 'SCARED',
  FOLLOW_PLAYER = 'FOLLOW_PLAYER',
  STOP = 'STOP',
  RESCUED = 'RESCUED',
}

export enum NPCAnimClip {
  IDLE = 'idle',
  SCARED_IDLE = 'scaredIdle',
  WALK = 'walk',
  RUN = 'run',
  FOLLOW = 'follow',
  STOP = 'stop',
  AIM = 'aim',
  FIRE = 'fire',
  HIT = 'hit',
  DEATH = 'death',
  RESCUE = 'rescue',
}

export interface Waypoint {
  x: number;
  y: number;
  z: number;
  pauseSec?: number;
}

export interface CoverPoint {
  id: string;
  x: number;
  y: number;
  z: number;
  /** World-space normal pointing from behind cover toward the threat side */
  shieldDirX: number;
  shieldDirZ: number;
  occupiedById: string | null;
}

export interface EnemyCombatProfile {
  damagePerShot: number;
  reactionDelaySec: number;
  fireIntervalSec: number;
  burstCount: number;
  burstCooldownSec: number;
  accuracySpreadRad: number;
  effectiveRangeMeters: number;
  preferredAttackDist: number;
}

export type EscortRole = 'civilian' | 'soldier';

export interface EnemySpawnConfig {
  id: string;
  callsign: string;
  spawnX: number;
  spawnY: number;
  spawnZ: number;
  spawnYaw: number;
  maxHealth: number;
  patrolSpeed: number;
  chaseSpeed: number;
  detectionRange: number;
  fovHalfAngleRad: number;
  waypoints: Waypoint[];
  combat: EnemyCombatProfile;
  /** True if this enemy guards the rescue sector and must be eliminated to unlock rescue */
  isRescueThreat?: boolean;
  /** True if this enemy defends the extraction perimeter */
  isExtractionThreat?: boolean;
}

export interface HostageSpawnConfig {
  id: string;
  name: string;
  role?: EscortRole;
  spawnX: number;
  spawnY: number;
  spawnZ: number;
  spawnYaw: number;
  walkSpeed: number;
  followRunSpeed: number;
  interactRangeMeters: number;
  followMinDistMeters: number;
  followMaxDistMeters: number;
}

export interface FriendlySquadMemberConfig {
  id: string;
  callsign: string;
  spawnX: number;
  spawnY: number;
  spawnZ: number;
  spawnYaw: number;
  formationOffsetX: number;
  formationOffsetZ: number;
  walkSpeed: number;
  runSpeed: number;
  damagePerShot: number;
  fireCooldownSec: number;
  effectiveRangeMeters: number;
}

export interface NPCPresetTuning {
  preset: GraphicsPreset;
  /** Interval between full AI state/LOS evaluations per enemy (seconds) */
  aiDecisionIntervalSec: number;
  /** Interval for hostage follow/LOS checks (seconds) */
  hostageThinkIntervalSec: number;
  /** Max distance at which AI runs full rate before dropping to slow background tick */
  fullDetailAiRangeMeters: number;
  /** Enable dynamic shadows on NPC meshes */
  castShadows: boolean;
  /** Enable subtle muzzle flash pulse on enemy rifle */
  enableEnemyMuzzleFlash: boolean;
  /** Show secondary gear pouches/detail meshes on NPCs */
  showDetailAccents: boolean;
}

export interface EnemySoldierRig extends PlayerJointRig {
  muzzleAnchor: THREE.Object3D;
  muzzleFlashMesh: THREE.Mesh;
  weaponGroup: THREE.Group;
  healIndicatorGroup: THREE.Group;
}

export interface HostageNpcRig extends PlayerJointRig {
  isCivilian: boolean;
  role: EscortRole;
  muzzleAnchor?: THREE.Object3D;
  muzzleFlashMesh?: THREE.Mesh;
}

export interface DetectionResult {
  canSeeTarget: boolean;
  distanceSq: number;
  distance: number;
  inFov: boolean;
  hasLineOfSight: boolean;
  visibilityScore?: number;
  movementFactor?: number;
  blockedByObstacle?: boolean;
}

export type PerceptionStimulusKind =
  | 'visual'
  | 'gunshot'
  | 'footstep'
  | 'ally_down'
  | 'ally_callout'
  | 'damage';

export interface TargetStealthState {
  speed: number;
  isCrouching: boolean;
  isSprinting: boolean;
}

export interface PlayerPerceptionContext {
  speed: number;
  isCrouching: boolean;
  isSprinting: boolean;
  justFiredShot: boolean;
}

export interface SoundStimulusResult {
  heard: boolean;
  distance: number;
  attenuation: number;
  occludedByWall: boolean;
}

export interface TeammateMemorySlot {
  id: string;
  x: number;
  y: number;
  z: number;
  alive: boolean;
  lastObservedSecAgo: number;
  knownDead: boolean;
  active: boolean;
}

export interface EnemyMemoryState {
  hasLastKnownPlayer: boolean;
  lastKnownX: number;
  lastKnownY: number;
  lastKnownZ: number;
  lastSeenElapsedSec: number;
  disappearedBehindCover: boolean;
  hasGunfireLocation: boolean;
  lastGunfireX: number;
  lastGunfireY: number;
  lastGunfireZ: number;
  lastGunfireElapsedSec: number;
  lastStimulusKind: PerceptionStimulusKind;
  suspicionLevel: number;
  underFireTimer: number;
  supportCooldownTimer: number;
  lastSupportCallElapsedSec: number;
  teammates: readonly TeammateMemorySlot[];
}

/**
 * Squad role handed out by SquadTactics (updates ~3x/sec).
 * ASSAULT = default behaviour, SUPPRESS = hold ground & pin the player,
 * FLANK = circle to the player's side, SEARCH_SPLIT = search a different spot than teammates.
 */
export type SquadRole = 'ASSAULT' | 'SUPPRESS' | 'FLANK' | 'SEARCH_SPLIT';

export type TacticalDecisionType =
  | 'PATROL'
  | 'INVESTIGATE'
  | 'TAKE_COVER'
  | 'ATTACK'
  | 'SEARCH'
  | 'REQUEST_SUPPORT'
  | 'RETREAT';

export interface TacticalDecisionResult {
  action: TacticalDecisionType;
  targetX: number;
  targetY: number;
  targetZ: number;
  hasTarget: boolean;
  urgency: number;
  reason: PerceptionStimulusKind | 'patrol' | 'critical_hp';
}

/** Future-compatible Phase 5 difficulty multipliers (unused until Phase 5). */
export interface EnemyDifficultyProfile {
  reactionDelayScale: number;
  accuracySpreadScale: number;
  visionRangeScale: number;
  hearingRangeScale: number;
}

/** Future-compatible Phase 2 smart cover evaluation hook (unused until Phase 2). */
export interface SmartCoverScorerHook {
  scoreCoverCandidate?: (
    cover: CoverPoint,
    enemyPos: THREE.Vector3,
    threatPos: THREE.Vector3,
    baseScore: number
  ) => number;
}

/** Future-compatible Phase 3 squad role / flanking / suppression hook (unused until Phase 3). */
export interface SquadCoordinationHook {
  evaluateSquadDirective?: (
    enemyId: string,
    decision: TacticalDecisionResult,
    memory: Readonly<EnemyMemoryState>
  ) => void;
}

/** Future-compatible Phase 4 grenade / advanced combat override hook (unused until Phase 4). */
export interface AdvancedCombatHook {
  evaluateDangerOverride?: (
    enemyId: string,
    enemyPos: THREE.Vector3,
    decision: TacticalDecisionResult
  ) => boolean;
}

export interface EnemyAIPhaseHooks {
  smartCover?: SmartCoverScorerHook;
  squad?: SquadCoordinationHook;
  advancedCombat?: AdvancedCombatHook;
  difficulty?: EnemyDifficultyProfile;
}

export type HostageRescueReason = 'extraction' | 'manual' | 'scripted';

export interface HostageRescueEvent {
  hostageId: string;
  reason: HostageRescueReason;
  positionX: number;
  positionY: number;
  positionZ: number;
}

export type HostageRescueCallback = (event: HostageRescueEvent) => void;

export interface NpcHudSnapshot {
  playerHp: number;
  playerMaxHp: number;
  playerHurtAlpha: number;
  playerDowned: boolean;
  playerHealKits: number;
  playerMaxHealKits: number;
  playerIsHealing: boolean;
  playerHealProgress: number;
  playerHealFlashAlpha: number;
  enemiesAlive: number;
  enemiesTotal: number;
  hostageState: HostageState;
  hostagePromptVisible: boolean;
  hostagePromptAction: string;
  hostageDistanceMeters: number;
}

export interface AimAssistTarget {
  x: number;
  y: number;
  z: number;
}

export interface EnemyBarHudItem {
  active: boolean;
  id: string;
  callsign: string;
  screenX: number;
  screenY: number;
  hp: number;
  maxHp: number;
  damageTrailRatio: number;
  isHealing: boolean;
  healProgress: number;
  healKitsLeft: number;
  distanceMeters: number;
}

export interface DamagePopupHudItem {
  active: boolean;
  screenX: number;
  screenY: number;
  label: string;
  isHeadshot: boolean;
  isHeal: boolean;
  isInterrupt: boolean;
  alpha: number;
  scale: number;
}

export interface EnemyWorldHudSnapshot {
  bars: EnemyBarHudItem[];
  popups: DamagePopupHudItem[];
}
