import { MISSION_1_HOSTAGE_RESCUE } from './Mission1Config';
import { MISSION_3_INTEL_RECOVERY } from './Mission3Config';
import { MISSION_4_OPERATION_LAST_HOPE } from './Mission4Config';
import { MissionConfig, MissionObjectiveId } from './types';

/**
 * MISSION 2 — MILITARY EXTRACTION (ABANDONED FACTORY)
 * Distinct industrial factory location with damaged concrete walls, broken windows,
 * rusted machinery, rubble yard, and two static damaged vehicles.
 * Two stranded friendly soldiers inside the factory east wing require tactical rescue,
 * escort to the south helicopter LZ, and timed perimeter defense until extraction.
 */
export const MISSION_2_MILITARY_EXTRACTION: MissionConfig = {
  id: 'mission_2_military_extraction',
  environmentId: 'abandoned_factory',
  briefing: {
    missionNumber: 2,
    codeName: 'OP-SHAHEEN-02',
    missionName: 'MILITARY EXTRACTION',
    operationType: 'Tactical Rescue',
    threatLevel: 'HIGH',
    initialHostageStatus: 'STRANDED (0/2)',
    enemyIntelSummary: '4 hostile soldiers guarding the abandoned factory & yard',
    primaryObjectiveSummary:
      'Infiltrate the abandoned industrial factory, locate the two stranded friendly soldiers in the east boiler wing, eliminate nearby threats, and secure both soldiers.',
    extractionObjectiveSummary:
      'Escort both rescued soldiers past the factory yard wreckage to the south landing zone and hold the perimeter until helicopter extraction completes.',
    insertionSummary:
      'Location: Abandoned Factory · Squad Rescue (2 Soldiers) · Helicopter Exfil',
    successSummary:
      'Both friendly soldiers rescued from the abandoned factory and extracted by helicopter.',
  },
  playerDeploy: {
    x: -5.6,
    y: 0,
    z: 28.4,
    bodyYaw: Math.PI - 0.35,
    camYaw: -0.35,
    camPitch: 0.24,
  },
  // Crossed inside the abandoned factory yard gate (z = +26)
  infiltrationZone: {
    minX: -25.4,
    maxX: 25.4,
    minZ: -21.5,
    maxZ: 25.2,
  },
  // East Factory Boiler & Workshop Wing (x: +2.5..+11.8, z: -14.5..+2.5)
  hostageRoomZone: {
    minX: 2.5,
    maxX: 11.8,
    minZ: -14.5,
    maxZ: 2.5,
  },
  // Open Helicopter Landing Zone on the South Factory Access Road
  extractionZone: {
    x: 0.0,
    y: 0.052,
    z: 33.5,
    radiusMeters: 3.4,
    hostageMaxRadiusMeters: 5.5,
    holdDurationSec: 12.0,
    label: 'HELICOPTER LZ',
    isDefenseSequence: true,
  },
  locateBeforeEliminate: true,
  hasHelicopterExtraction: true,
  // Strategic 4-enemy layout (within MAX_ACTIVE_ENEMIES = 4 for 2GB RAM Android)
  enemies: [
    // Rescue Threat 1: Patrols factory entrance apron near damaged van
    {
      id: 'm2_enemy_factory_entrance',
      callsign: 'Viper-1',
      spawnX: 4.5,
      spawnY: 0,
      spawnZ: 10.5,
      spawnYaw: -0.35,
      maxHealth: 95,
      patrolSpeed: 1.75,
      chaseSpeed: 3.65,
      detectionRange: 24,
      fovHalfAngleRad: 1.02,
      isRescueThreat: true,
      waypoints: [
        { x: 4.5, y: 0, z: 10.5, pauseSec: 1.3 },
        { x: 1.0, y: 0, z: 7.2, pauseSec: 1.2 },
        { x: 7.4, y: 0, z: 8.2, pauseSec: 1.4 },
      ],
      combat: {
        damagePerShot: 9,
        reactionDelaySec: 0.42,
        fireIntervalSec: 0.25,
        burstCount: 3,
        burstCooldownSec: 1.15,
        accuracySpreadRad: 0.058,
        effectiveRangeMeters: 28,
        preferredAttackDist: 10.0,
      },
    },
    // Rescue Threat 2: Patrols factory central hall & east wing aisle
    {
      id: 'm2_enemy_factory_hall',
      callsign: 'Viper-2',
      spawnX: 1.4,
      spawnY: 0.16,
      spawnZ: -6.2,
      spawnYaw: -0.15,
      maxHealth: 100,
      patrolSpeed: 1.6,
      chaseSpeed: 3.45,
      detectionRange: 21,
      fovHalfAngleRad: 1.05,
      isRescueThreat: true,
      waypoints: [
        { x: 0.4, y: 0.16, z: -2.0, pauseSec: 1.4 },
        { x: 1.4, y: 0.16, z: -6.2, pauseSec: 1.3 },
        { x: 2.2, y: 0.16, z: -11.5, pauseSec: 1.4 },
      ],
      combat: {
        damagePerShot: 9,
        reactionDelaySec: 0.4,
        fireIntervalSec: 0.25,
        burstCount: 3,
        burstCooldownSec: 1.15,
        accuracySpreadRad: 0.055,
        effectiveRangeMeters: 24,
        preferredAttackDist: 7.5,
      },
    },
    // Extraction Perimeter 1: Patrols west factory yard flank
    {
      id: 'm2_enemy_west_yard',
      callsign: 'Viper-3',
      spawnX: -9.5,
      spawnY: 0,
      spawnZ: 16.2,
      spawnYaw: 0.35,
      maxHealth: 95,
      patrolSpeed: 1.75,
      chaseSpeed: 3.7,
      detectionRange: 23,
      fovHalfAngleRad: 1.02,
      isExtractionThreat: true,
      waypoints: [
        { x: -9.5, y: 0, z: 16.2, pauseSec: 1.4 },
        { x: -14.2, y: 0, z: 11.4, pauseSec: 1.2 },
        { x: -7.4, y: 0, z: 19.2, pauseSec: 1.3 },
      ],
      combat: {
        damagePerShot: 8,
        reactionDelaySec: 0.44,
        fireIntervalSec: 0.26,
        burstCount: 3,
        burstCooldownSec: 1.2,
        accuracySpreadRad: 0.06,
        effectiveRangeMeters: 28,
        preferredAttackDist: 10.5,
      },
    },
    // Extraction Perimeter 2: Guards east yard near damaged cargo truck & gate
    {
      id: 'm2_enemy_east_yard',
      callsign: 'Viper-4',
      spawnX: 4.6,
      spawnY: 0,
      spawnZ: 19.8,
      spawnYaw: -0.6,
      maxHealth: 100,
      patrolSpeed: 1.7,
      chaseSpeed: 3.75,
      detectionRange: 22,
      fovHalfAngleRad: 1.04,
      isExtractionThreat: true,
      waypoints: [
        { x: 4.6, y: 0, z: 19.8, pauseSec: 1.4 },
        { x: 1.6, y: 0, z: 21.5, pauseSec: 1.2 },
        { x: 5.2, y: 0, z: 14.5, pauseSec: 1.3 },
      ],
      combat: {
        damagePerShot: 9,
        reactionDelaySec: 0.42,
        fireIntervalSec: 0.25,
        burstCount: 3,
        burstCooldownSec: 1.15,
        accuracySpreadRad: 0.058,
        effectiveRangeMeters: 28,
        preferredAttackDist: 9.5,
      },
    },
  ],
  // Two stranded friendly soldiers inside the East Factory Boiler & Workshop Wing
  hostage: {
    id: 'm2_friendly_soldier_1',
    name: 'Bravo-1',
    role: 'soldier',
    spawnX: 6.4,
    spawnY: 0.16,
    spawnZ: -10.8,
    spawnYaw: -2.2,
    walkSpeed: 2.55,
    followRunSpeed: 4.45,
    interactRangeMeters: 2.9,
    followMinDistMeters: 1.85,
    followMaxDistMeters: 28.0,
  },
  escorts: [
    {
      id: 'm2_friendly_soldier_1',
      name: 'Bravo-1',
      role: 'soldier',
      spawnX: 6.4,
      spawnY: 0.16,
      spawnZ: -10.8,
      spawnYaw: -2.2,
      walkSpeed: 2.55,
      followRunSpeed: 4.45,
      interactRangeMeters: 2.9,
      followMinDistMeters: 1.85,
      followMaxDistMeters: 28.0,
    },
    {
      id: 'm2_friendly_soldier_2',
      name: 'Bravo-2',
      role: 'soldier',
      spawnX: 6.2,
      spawnY: 0.16,
      spawnZ: -2.2,
      spawnYaw: -2.5,
      walkSpeed: 2.55,
      followRunSpeed: 4.45,
      interactRangeMeters: 2.9,
      followMinDistMeters: 2.75,
      followMaxDistMeters: 28.0,
    },
  ],
  objectives: [
    {
      id: MissionObjectiveId.INFILTRATE,
      stepNumber: 1,
      title: 'DEPLOY INTO SECTOR',
      description: 'Breach the abandoned factory yard perimeter.',
    },
    {
      id: MissionObjectiveId.LOCATE_HOSTAGE,
      stepNumber: 2,
      title: 'LOCATE SOLDIERS',
      description: 'Reach the east boiler wing to locate the two stranded friendly soldiers.',
    },
    {
      id: MissionObjectiveId.ELIMINATE_THREAT,
      stepNumber: 3,
      title: 'ELIMINATE THREATS',
      description: 'Neutralize nearby enemy threats guarding the factory rescue sector.',
    },
    {
      id: MissionObjectiveId.RESCUE_HOSTAGE,
      stepNumber: 4,
      title: 'RESCUE SOLDIERS',
      description: 'Approach and interact with both friendly soldiers to secure them.',
    },
    {
      id: MissionObjectiveId.REACH_EXTRACTION,
      stepNumber: 5,
      title: 'ESCORT TO EXTRACTION',
      description: 'Escort both soldiers across the factory yard to the south helicopter LZ.',
    },
    {
      id: MissionObjectiveId.DEFEND_EXTRACTION,
      stepNumber: 6,
      title: 'DEFEND EXTRACTION',
      description: 'Hold the extraction zone until helicopter pickup completes.',
    },
  ],
};

export const CAMPAIGN_MISSIONS: readonly MissionConfig[] = [
  MISSION_1_HOSTAGE_RESCUE,
  MISSION_2_MILITARY_EXTRACTION,
  MISSION_3_INTEL_RECOVERY,
  MISSION_4_OPERATION_LAST_HOPE,
];

export function getCampaignMissionById(missionId: string): MissionConfig {
  return (
    CAMPAIGN_MISSIONS.find((m) => m.id === missionId) ?? MISSION_1_HOSTAGE_RESCUE
  );
}
