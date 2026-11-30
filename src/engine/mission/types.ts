import {
  EnemySpawnConfig,
  FriendlySquadMemberConfig,
  HostageSpawnConfig,
} from '../npc/types';

export enum MissionLifecycleState {
  BRIEFING = 'BRIEFING',
  ACTIVE = 'ACTIVE',
  PAUSED = 'PAUSED',
  COMPLETED = 'COMPLETED',
  FAILED = 'FAILED',
}

export enum MissionObjectiveId {
  DEPLOY_HELICOPTER = 'DEPLOY_HELICOPTER',
  SECURE_LZ = 'SECURE_LZ',
  ADVANCE_TERRITORY = 'ADVANCE_TERRITORY',
  DEPLOY_FOREST = 'DEPLOY_FOREST',
  REACH_FACILITY = 'REACH_FACILITY',
  INFILTRATE = 'INFILTRATE',
  ELIMINATE_THREAT = 'ELIMINATE_THREAT',
  LOCATE_HOSTAGE = 'LOCATE_HOSTAGE',
  RESCUE_HOSTAGE = 'RESCUE_HOSTAGE',
  REACH_INTEL_ROOM = 'REACH_INTEL_ROOM',
  RECOVER_INTEL = 'RECOVER_INTEL',
  REACH_EXTRACTION = 'REACH_EXTRACTION',
  DEFEND_EXTRACTION = 'DEFEND_EXTRACTION',
  OPERATION_COMPLETE = 'OPERATION_COMPLETE',
}

export interface MissionObjectiveDefinition {
  id: MissionObjectiveId;
  stepNumber: number;
  title: string;
  description: string;
}

export interface MissionObjectiveState {
  id: MissionObjectiveId;
  stepNumber: number;
  title: string;
  description: string;
  completed: boolean;
  active: boolean;
  progressText?: string;
}

export interface ZoneBounds2D {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface ExtractionPointConfig {
  x: number;
  y: number;
  z: number;
  radiusMeters: number;
  hostageMaxRadiusMeters: number;
  holdDurationSec: number;
  label: string;
  isDefenseSequence?: boolean;
}

export interface PlayerDeployConfig {
  x: number;
  y: number;
  z: number;
  bodyYaw: number;
  camYaw: number;
  camPitch: number;
}

export interface IntelTerminalConfig {
  id: string;
  label: string;
  x: number;
  y: number;
  z: number;
  facingYaw: number;
  interactRangeMeters: number;
  downloadDurationSec: number;
}

export interface EnemySectorWaveConfig {
  sectorId: string;
  /** Zone that triggers or validates advancing into this sector */
  triggerZone?: ZoneBounds2D;
  enemies: readonly EnemySpawnConfig[];
}

export interface MissionBriefingMeta {
  missionNumber: number;
  codeName: string;
  missionName: string;
  operationType: string;
  threatLevel: string;
  initialHostageStatus: string;
  enemyIntelSummary: string;
  primaryObjectiveSummary: string;
  extractionObjectiveSummary: string;
  insertionSummary?: string;
  successSummary?: string;
  squadSize?: number;
  totalEnemyForceCount?: number;
}

export type MissionEnvironmentId =
  | 'compound'
  | 'abandoned_factory'
  | 'mountain_base'
  | 'last_hope_city';

export type MissionCategory = 'rescue' | 'intel';

export interface MissionConfig {
  id: string;
  environmentId: MissionEnvironmentId;
  missionCategory?: MissionCategory;
  briefing: MissionBriefingMeta;
  playerDeploy: PlayerDeployConfig;
  deployProgressZone?: ZoneBounds2D;
  facilityApproachZone?: ZoneBounds2D;
  territoryAdvanceZone?: ZoneBounds2D;
  infiltrationZone: ZoneBounds2D;
  hostageRoomZone: ZoneBounds2D;
  intelRoomZone?: ZoneBounds2D;
  intelTerminal?: IntelTerminalConfig;
  extractionZone: ExtractionPointConfig;
  enemies: readonly EnemySpawnConfig[];
  enemySectorWaves?: readonly EnemySectorWaveConfig[];
  friendlySquad?: readonly FriendlySquadMemberConfig[];
  hostage?: HostageSpawnConfig;
  escorts?: readonly HostageSpawnConfig[];
  locateBeforeEliminate?: boolean;
  hasHelicopterInsertion?: boolean;
  hasHelicopterExtraction?: boolean;
  objectives: readonly MissionObjectiveDefinition[];
}

export interface MissionResultSummary {
  outcome: 'COMPLETED' | 'FAILED';
  missionCategory: MissionCategory;
  missionNumber: number;
  missionName: string;
  successSummary: string;
  failureReason: string | null;
  elapsedSec: number;
  enemiesNeutralized: number;
  enemiesTotal: number;
  hostageRescued: boolean;
  escortRescuedCount: number;
  escortTotalCount: number;
  intelRecovered: boolean;
  objectives: MissionObjectiveState[];
}

export interface MissionHudSnapshot {
  missionId: string;
  missionCategory: MissionCategory;
  missionNumber: number;
  missionName: string;
  lifecycle: MissionLifecycleState;
  insertionActive: boolean;
  squadCount: number;
  elapsedSec: number;
  activeObjectiveIndex: number;
  objectives: MissionObjectiveState[];
  enemiesNeutralized: number;
  enemiesTotal: number;
  hostageRescued: boolean;
  escortRescuedCount: number;
  escortTotalCount: number;
  intelRecovered: boolean;
  intelDownloadProgress: number;
  extractionUnlocked: boolean;
  extractionProgress: number;
  extractionDistanceMeters: number;
  extractionStatusText: string;
  result: MissionResultSummary | null;
}
