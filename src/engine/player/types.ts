import * as THREE from 'three';

export enum PlayerAnimState {
  IDLE = 'idle',
  WALK = 'walk',
  RUN = 'run',
  SPRINT = 'sprint',
  CROUCH_IDLE = 'crouch-idle',
  CROUCH_MOVE = 'crouch-move',
  JUMP = 'jump',
  LAND = 'land',
}

export interface PlayerJointRig {
  root: THREE.Group;
  pelvis: THREE.Group;
  spine: THREE.Group;
  neck: THREE.Group;
  weaponMount: THREE.Group;
  leftShoulder: THREE.Group;
  leftElbow: THREE.Group;
  rightShoulder: THREE.Group;
  rightElbow: THREE.Group;
  leftHip: THREE.Group;
  leftKnee: THREE.Group;
  leftAnkle: THREE.Group;
  rightHip: THREE.Group;
  rightKnee: THREE.Group;
  rightAnkle: THREE.Group;
  allMeshes: THREE.Mesh[];
  detailMeshes: THREE.Mesh[];
  materials: THREE.MeshStandardMaterial[];
  anatomicalRightHanded?: boolean;
  rightHandTargetSpine?: THREE.Vector3;
  leftHandTargetSpine?: THREE.Vector3;
  syncPose?: () => void;
  disposeRig?: () => void;
}

export interface PlayerStateSnapshot {
  animState: PlayerAnimState;
  speed: number;
  isGrounded: boolean;
  isCrouching: boolean;
  isSprinting: boolean;
  isInsideBuilding: boolean;
}
