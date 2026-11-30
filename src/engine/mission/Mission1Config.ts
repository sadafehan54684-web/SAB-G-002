import { MissionConfig, MissionObjectiveId } from './types';

/**
 * MISSION 1 — HOSTAGE RESCUE
 * Configured for the existing Phase 3 military compound & Phase 6 AI/NPC foundation.
 */
export const MISSION_1_HOSTAGE_RESCUE: MissionConfig = {
  id: 'mission_1_hostage_rescue',
  environmentId: 'compound',
  briefing: {
    missionNumber: 1,
    codeName: 'OP-SHAHEEN-01',
    missionName: 'HOSTAGE RESCUE',
    operationType: 'Tactical Rescue',
    threatLevel: 'HIGH',
    initialHostageStatus: 'CAPTURED',
    enemyIntelSummary: '3 hostile soldiers detected',
    primaryObjectiveSummary:
      'Breach the enemy-held compound, neutralize all three armed hostiles, locate the captured civilian in the north-west wing, and initiate extraction.',
    extractionObjectiveSummary:
      'Escort the rescued civilian safely outside the main gate to the south approach extraction pad.',
    insertionSummary:
      'Insertion: South-West Perimeter · Weapon: VX-4 Tactical Carbine (2.0× Optic)',
    successSummary:
      'All hostile threats neutralized and civilian hostage safely extracted.',
  },
  // Safe deployment outside the South-West perimeter concrete wall beside the main gate
  playerDeploy: {
    x: -5.4,
    y: 0,
    z: 27.6,
    bodyYaw: Math.PI - 0.35,
    camYaw: -0.35,
    camPitch: 0.24,
  },
  // Crossed inside the main perimeter gate/walls
  infiltrationZone: {
    minX: -23.4,
    maxX: 23.4,
    minZ: -19.5,
    maxZ: 23.2,
  },
  // North-West building holding room (x: -8.84..-1.91, z: -10.84..-4.91)
  hostageRoomZone: {
    minX: -8.85,
    maxX: -1.85,
    minZ: -10.85,
    maxZ: -4.85,
  },
  // Designated extraction pad on the south approach road outside the compound perimeter
  extractionZone: {
    x: 0.0,
    y: 0.052,
    z: 33.0,
    radiusMeters: 2.75,
    hostageMaxRadiusMeters: 4.1,
    holdDurationSec: 1.0,
    label: 'EXTRACTION POINT',
  },
  // Exact 3-enemy tactical layout within the 2GB RAM performance budget
  enemies: [
    // Enemy 1: Guards the main compound entrance & gate courtyard
    {
      id: 'm1_enemy_entrance_guard',
      callsign: 'Gate-Guard',
      spawnX: 2.2,
      spawnY: 0,
      spawnZ: 14.8,
      spawnYaw: -0.15,
      maxHealth: 90,
      patrolSpeed: 1.65,
      chaseSpeed: 3.55,
      detectionRange: 23,
      fovHalfAngleRad: 1.02,
      waypoints: [
        { x: 2.2, y: 0, z: 14.8, pauseSec: 1.4 },
        { x: -2.4, y: 0, z: 15.6, pauseSec: 1.3 },
        { x: 3.2, y: 0, z: 11.4, pauseSec: 1.2 },
      ],
      combat: {
        damagePerShot: 8,
        reactionDelaySec: 0.46,
        fireIntervalSec: 0.26,
        burstCount: 3,
        burstCooldownSec: 1.2,
        accuracySpreadRad: 0.06,
        effectiveRangeMeters: 28,
        preferredAttackDist: 10.5,
      },
    },
    // Enemy 2: Patrols near the central building corridor
    {
      id: 'm1_enemy_corridor_patrol',
      callsign: 'Corridor-Patrol',
      spawnX: 0.0,
      spawnY: 0.19,
      spawnZ: -2.2,
      spawnYaw: 0.0,
      maxHealth: 95,
      patrolSpeed: 1.55,
      chaseSpeed: 3.35,
      detectionRange: 20,
      fovHalfAngleRad: 1.04,
      waypoints: [
        { x: 0.0, y: 0.19, z: -1.6, pauseSec: 1.4 },
        { x: 0.0, y: 0.19, z: -7.6, pauseSec: 1.5 },
        { x: 0.0, y: 0.19, z: -4.2, pauseSec: 1.0 },
      ],
      combat: {
        damagePerShot: 9,
        reactionDelaySec: 0.42,
        fireIntervalSec: 0.25,
        burstCount: 3,
        burstCooldownSec: 1.15,
        accuracySpreadRad: 0.055,
        effectiveRangeMeters: 24,
        preferredAttackDist: 7.5,
      },
    },
    // Enemy 3: Guards the hostage holding room area (North-West wing)
    {
      id: 'm1_enemy_hostage_guard',
      callsign: 'Cell-Guard',
      spawnX: -3.4,
      spawnY: 0.19,
      spawnZ: -7.9,
      spawnYaw: Math.PI * 0.5,
      maxHealth: 100,
      patrolSpeed: 1.45,
      chaseSpeed: 3.25,
      detectionRange: 18,
      fovHalfAngleRad: 1.05,
      waypoints: [
        { x: -3.2, y: 0.19, z: -7.9, pauseSec: 1.6 },
        { x: -3.5, y: 0.19, z: -9.8, pauseSec: 1.4 },
        { x: -5.1, y: 0.19, z: -5.9, pauseSec: 1.3 },
      ],
      combat: {
        damagePerShot: 9,
        reactionDelaySec: 0.4,
        fireIntervalSec: 0.25,
        burstCount: 3,
        burstCooldownSec: 1.15,
        accuracySpreadRad: 0.055,
        effectiveRangeMeters: 22,
        preferredAttackDist: 6.5,
      },
    },
  ],
  // Captured civilian inside the North-West holding room, clear of desks & doorways
  hostage: {
    id: 'm1_hostage_vip',
    name: 'Civilian Hostage',
    spawnX: -7.2,
    spawnY: 0.19,
    spawnZ: -9.4,
    spawnYaw: 0.72,
    walkSpeed: 2.45,
    followRunSpeed: 4.35,
    interactRangeMeters: 2.8,
    followMinDistMeters: 1.85,
    followMaxDistMeters: 16.5,
  },
  objectives: [
    {
      id: MissionObjectiveId.INFILTRATE,
      stepNumber: 1,
      title: 'INFILTRATE',
      description: 'Reach the enemy-controlled compound.',
    },
    {
      id: MissionObjectiveId.ELIMINATE_THREAT,
      stepNumber: 2,
      title: 'ELIMINATE HOSTILE THREAT',
      description: 'Neutralize all three designated hostile soldiers.',
    },
    {
      id: MissionObjectiveId.LOCATE_HOSTAGE,
      stepNumber: 3,
      title: 'LOCATE HOSTAGE',
      description: 'Reach the north-west holding room and identify the civilian.',
    },
    {
      id: MissionObjectiveId.RESCUE_HOSTAGE,
      stepNumber: 4,
      title: 'RESCUE HOSTAGE',
      description: 'Approach and interact with the hostage.',
    },
    {
      id: MissionObjectiveId.REACH_EXTRACTION,
      stepNumber: 5,
      title: 'REACH EXTRACTION POINT',
      description: 'Escort the hostage safely to the south extraction zone.',
    },
    {
      id: MissionObjectiveId.OPERATION_COMPLETE,
      stepNumber: 6,
      title: 'OPERATION COMPLETE',
      description: 'Confirm extraction outside the perimeter.',
    },
  ],
};
