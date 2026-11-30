import * as THREE from 'three';
import { PlayerAnimState, PlayerJointRig } from './types';

export interface WeaponPoseParams {
  hasWeapon: boolean;
  aimAlpha: number;
  aimPitchRad: number;
  weaponKickZ: number;
  weaponKickPitch: number;
  weaponYawRecoil: number;
  isReloading: boolean;
  reloadProgress: number;
  leftHandOffset: THREE.Vector3 | null;
  sightOffsetX: number;
  sightOffsetY: number;
  sightOffsetZ: number;
}

const UPPER_ARM_LEN = 0.255;
const FOREARM_LEN = 0.245;

/**
 * Lightweight, zero-allocation procedural character animator with analytical
 * 2-bone arm positioning so both hands stay locked to the rifle grip and handguard
 * across Idle, Walk, Run, Sprint, Crouch, Jump, Landing, ADS, Recoil, and Reload.
 */
export class PlayerAnimator {
  private gaitPhase = 0;
  private idlePhase = 0;
  private landTimer = 0;
  private currentState: PlayerAnimState = PlayerAnimState.IDLE;
  private settledFrames = 0;
  private lastSettledAimPitch = 0;

  // Scratch math objects (zero per-frame heap allocations)
  private readonly rightShoulderPos = new THREE.Vector3(0.225, 0.39, 0);
  private readonly leftShoulderPos = new THREE.Vector3(-0.225, 0.39, 0);
  private readonly rightGripTarget = new THREE.Vector3();
  private readonly leftGuardTarget = new THREE.Vector3();
  private readonly reloadLeftOffset = new THREE.Vector3();
  private readonly scratchTargetDir = new THREE.Vector3();
  private readonly scratchPole = new THREE.Vector3();
  private readonly scratchPoleProj = new THREE.Vector3();
  private readonly scratchUpperDir = new THREE.Vector3();
  private readonly scratchElbowPos = new THREE.Vector3();
  private readonly scratchForearmDir = new THREE.Vector3();
  private readonly scratchBasisX = new THREE.Vector3();
  private readonly scratchBasisY = new THREE.Vector3();
  private readonly scratchBasisZ = new THREE.Vector3();
  private readonly scratchMat = new THREE.Matrix4();

  public triggerLanding(): void {
    this.landTimer = 0.18;
  }

  public getState(): PlayerAnimState {
    return this.currentState;
  }

  public update(
    rig: PlayerJointRig,
    dt: number,
    speed: number,
    turnRateRadPerSec: number,
    isGrounded: boolean,
    isCrouching: boolean,
    isSprinting: boolean,
    isLowPreset: boolean,
    weaponPose?: WeaponPoseParams,
    onFootstep?: () => void
  ): PlayerAnimState {
    if (this.landTimer > 0) {
      this.landTimer = Math.max(0, this.landTimer - dt);
    }

    // Determine semantic animation state
    let nextState = PlayerAnimState.IDLE;
    if (!isGrounded) {
      nextState = PlayerAnimState.JUMP;
    } else if (this.landTimer > 0) {
      nextState = PlayerAnimState.LAND;
    } else if (isCrouching) {
      nextState = speed > 0.25 ? PlayerAnimState.CROUCH_MOVE : PlayerAnimState.CROUCH_IDLE;
    } else if (speed > 5.4 && isSprinting) {
      nextState = PlayerAnimState.SPRINT;
    } else if (speed > 3.2) {
      nextState = PlayerAnimState.RUN;
    } else if (speed > 0.25) {
      nextState = PlayerAnimState.WALK;
    }

    const stateChanged = nextState !== this.currentState;
    this.currentState = nextState;

    const aimAlpha = weaponPose?.aimAlpha ?? 0;
    const aimPitch = weaponPose?.aimPitchRad ?? 0;
    const kickZ = weaponPose?.weaponKickZ ?? 0;
    const kickPitch = weaponPose?.weaponKickPitch ?? 0;
    const yawRecoil = weaponPose?.weaponYawRecoil ?? 0;
    const isReloading = weaponPose?.isReloading ?? false;

    const weaponActiveMotion =
      isReloading ||
      kickZ > 0.001 ||
      kickPitch > 0.002 ||
      (aimAlpha > 0.02 && aimAlpha < 0.98) ||
      Math.abs(aimPitch - this.lastSettledAimPitch) > 0.008;

    // On LOW preset, skip full joint blending once stationary idle has settled
    if (
      isLowPreset &&
      !stateChanged &&
      !weaponActiveMotion &&
      (nextState === PlayerAnimState.IDLE || nextState === PlayerAnimState.CROUCH_IDLE) &&
      Math.abs(turnRateRadPerSec) < 0.05
    ) {
      this.settledFrames++;
      if (this.settledFrames > 22) {
        this.idlePhase += dt * 1.6;
        rig.spine.rotation.x =
          (nextState === PlayerAnimState.CROUCH_IDLE ? 0.32 : 0.04) +
          Math.sin(this.idlePhase) * 0.012;
        rig.syncPose?.();
        return nextState;
      }
    } else {
      this.settledFrames = 0;
      this.lastSettledAimPitch = aimPitch;
    }

    // Advance phase clocks & detect gait footstrike half-cycles
    this.idlePhase += dt * 1.8;
    const isMoving = speed > 0.25 && isGrounded;
    if (isMoving) {
      const freq =
        nextState === PlayerAnimState.SPRINT
          ? 12.5
          : nextState === PlayerAnimState.RUN
            ? 9.8
            : nextState === PlayerAnimState.CROUCH_MOVE
              ? 6.4
              : 6.8;
      const prevStrideIndex = Math.floor(this.gaitPhase / Math.PI);
      this.gaitPhase += dt * freq;
      const nextStrideIndex = Math.floor(this.gaitPhase / Math.PI);
      if (nextStrideIndex !== prevStrideIndex && onFootstep) {
        onFootstep();
      }
    }

    // Target torso & leg pose parameters
    let pelvisY = 0.92;
    let spinePitch = 0.03 + Math.sin(this.idlePhase) * 0.012;
    const spineRoll = THREE.MathUtils.clamp(-turnRateRadPerSec * 0.04, -0.14, 0.14);
    let headPitch = 0.0;

    let lHipX = 0;
    let rHipX = 0;
    let lKneeX = 0.04;
    let rKneeX = 0.04;
    let lAnkleX = 0;
    let rAnkleX = 0;

    if (nextState === PlayerAnimState.JUMP) {
      pelvisY = 0.96;
      spinePitch = 0.12;
      lHipX = -0.45;
      rHipX = -0.15;
      lKneeX = 0.72;
      rKneeX = 0.32;
      lAnkleX = -0.2;
      rAnkleX = 0.15;
    } else if (nextState === PlayerAnimState.LAND) {
      pelvisY = 0.72;
      spinePitch = 0.26;
      lHipX = -0.52;
      rHipX = -0.46;
      lKneeX = 0.92;
      rKneeX = 0.85;
      lAnkleX = -0.35;
      rAnkleX = -0.32;
    } else if (
      nextState === PlayerAnimState.CROUCH_IDLE ||
      nextState === PlayerAnimState.CROUCH_MOVE
    ) {
      const s = Math.sin(this.gaitPhase);
      const c = Math.cos(this.gaitPhase);
      const stride = nextState === PlayerAnimState.CROUCH_MOVE ? 0.42 : 0;

      pelvisY = 0.63 + (nextState === PlayerAnimState.CROUCH_MOVE ? Math.abs(c) * 0.025 : 0);
      spinePitch = 0.32;
      headPitch = -0.24;

      lHipX = -0.82 + s * stride;
      rHipX = -0.66 - s * stride;
      lKneeX = 1.32 + Math.max(0, -c) * stride * 0.6;
      rKneeX = 1.18 + Math.max(0, c) * stride * 0.6;
      lAnkleX = -0.42;
      rAnkleX = -0.42;
    } else if (isMoving) {
      const s = Math.sin(this.gaitPhase);
      const c = Math.cos(this.gaitPhase);

      const isSprint = nextState === PlayerAnimState.SPRINT;
      const isRun = nextState === PlayerAnimState.RUN;

      const hipAmp = isSprint ? 0.78 : isRun ? 0.62 : 0.42;
      const kneeAmp = isSprint ? 1.15 : isRun ? 0.92 : 0.58;
      const bounce = isSprint ? 0.055 : isRun ? 0.04 : 0.02;

      pelvisY = 0.90 + Math.abs(c) * bounce;
      spinePitch = isSprint ? 0.22 : isRun ? 0.12 : 0.05;
      headPitch = -spinePitch * 0.5;

      lHipX = s * hipAmp;
      rHipX = -s * hipAmp;
      lKneeX = 0.14 + Math.max(0, -c) * kneeAmp;
      rKneeX = 0.14 + Math.max(0, c) * kneeAmp;
      lAnkleX = -lHipX * 0.25 - lKneeX * 0.18;
      rAnkleX = -rHipX * 0.25 - rKneeX * 0.18;
    } else {
      const turnTwist = THREE.MathUtils.clamp(turnRateRadPerSec * 0.03, -0.08, 0.08);
      rig.pelvis.rotation.y = THREE.MathUtils.damp(
        rig.pelvis.rotation.y,
        turnTwist,
        12,
        dt
      );
    }

    if (isMoving) {
      rig.pelvis.rotation.y = THREE.MathUtils.damp(
        rig.pelvis.rotation.y,
        Math.sin(this.gaitPhase) * 0.06,
        12,
        dt
      );
    }

    const handSide = rig.anatomicalRightHanded ? -1 : 1;

    // Subtle upper-torso stance yaw when holding rifle (centers cleanly in ADS)
    const stanceSpineYaw = weaponPose?.hasWeapon
      ? THREE.MathUtils.lerp(0.18 * handSide, 0.0, aimAlpha)
      : 0;

    const blendLambda = nextState === PlayerAnimState.LAND ? 22 : 14;

    rig.pelvis.position.y = THREE.MathUtils.damp(rig.pelvis.position.y, pelvisY, blendLambda, dt);
    rig.spine.rotation.x = THREE.MathUtils.damp(rig.spine.rotation.x, spinePitch, blendLambda, dt);
    rig.spine.rotation.y = THREE.MathUtils.damp(rig.spine.rotation.y, stanceSpineYaw, blendLambda, dt);
    rig.spine.rotation.z = THREE.MathUtils.damp(rig.spine.rotation.z, spineRoll, blendLambda, dt);
    rig.neck.rotation.x = THREE.MathUtils.damp(
      rig.neck.rotation.x,
      headPitch + aimPitch * 0.35 * aimAlpha,
      blendLambda,
      dt
    );

    rig.leftHip.rotation.x = THREE.MathUtils.damp(rig.leftHip.rotation.x, lHipX, blendLambda, dt);
    rig.rightHip.rotation.x = THREE.MathUtils.damp(rig.rightHip.rotation.x, rHipX, blendLambda, dt);
    rig.leftKnee.rotation.x = THREE.MathUtils.damp(rig.leftKnee.rotation.x, lKneeX, blendLambda, dt);
    rig.rightKnee.rotation.x = THREE.MathUtils.damp(rig.rightKnee.rotation.x, rKneeX, blendLambda, dt);
    rig.leftAnkle.rotation.x = THREE.MathUtils.damp(rig.leftAnkle.rotation.x, lAnkleX, blendLambda, dt);
    rig.rightAnkle.rotation.x = THREE.MathUtils.damp(rig.rightAnkle.rotation.x, rAnkleX, blendLambda, dt);

    // Weapon Mount & Two-Handed Arm Alignment
    if (weaponPose?.hasWeapon && weaponPose.leftHandOffset) {
      this.updateWeaponAndArms(
        rig,
        dt,
        nextState,
        isMoving,
        isCrouching,
        aimAlpha,
        aimPitch,
        kickZ,
        kickPitch,
        yawRecoil,
        isReloading,
        weaponPose.reloadProgress,
        weaponPose.leftHandOffset,
        weaponPose.sightOffsetX,
        weaponPose.sightOffsetY,
        weaponPose.sightOffsetZ
      );
    }

    rig.syncPose?.();
    return nextState;
  }

  private updateWeaponAndArms(
    rig: PlayerJointRig,
    dt: number,
    state: PlayerAnimState,
    isMoving: boolean,
    isCrouching: boolean,
    aimAlpha: number,
    aimPitch: number,
    kickZ: number,
    kickPitch: number,
    yawRecoil: number,
    isReloading: boolean,
    reloadProgress: number,
    leftHandOffset: THREE.Vector3,
    sightOffsetX: number,
    sightOffsetY: number,
    sightOffsetZ: number
  ): void {
    const isSprint = state === PlayerAnimState.SPRINT;
    const crouchYComp = isCrouching ? 0.045 : 0;
    const crouchZComp = isCrouching ? -0.025 : 0;

    // Subtle gait weapon sway
    const bobX = isMoving ? Math.cos(this.gaitPhase) * (isSprint ? 0.018 : 0.007) * (1 - aimAlpha * 0.7) : 0;
    const bobY = isMoving ? Math.abs(Math.sin(this.gaitPhase)) * (isSprint ? 0.016 : 0.008) * (1 - aimAlpha * 0.7) : 0;

    const handSide = rig.anatomicalRightHanded ? -1 : 1;

    // Automatically align active optic centerline (or iron sights) with ADS eye sightline in spine space
    const adsPosX = 0.055 * handSide - sightOffsetX;
    const adsPosY = 0.463 - sightOffsetY;
    const adsPosZ = THREE.MathUtils.clamp(0.23 - sightOffsetZ, 0.135, 0.215);

    let targetPosX = THREE.MathUtils.lerp(0.11 * handSide, adsPosX, aimAlpha) + bobX;
    let targetPosY = THREE.MathUtils.lerp(0.25, adsPosY, aimAlpha) + crouchYComp + bobY;
    let targetPosZ = THREE.MathUtils.lerp(0.16, adsPosZ, aimAlpha) + crouchZComp - kickZ;

    // Compensate for spine pitch/yaw so rifle & mounted optic aim straight along camera sightline
    const clampedCamPitch = THREE.MathUtils.clamp(aimPitch, -0.45, 0.85);
    let targetRotX = clampedCamPitch - rig.spine.rotation.x - kickPitch;
    let targetRotY =
      THREE.MathUtils.lerp(-0.34 * handSide, 0.0, aimAlpha) -
      rig.spine.rotation.y * THREE.MathUtils.lerp(0.65, 1.0, aimAlpha) +
      yawRecoil;
    let targetRotZ = THREE.MathUtils.lerp(0.05 * handSide, 0.0, aimAlpha);

    if (isSprint) {
      targetPosX = 0.095 * handSide + bobX;
      targetPosY = 0.18 + bobY;
      targetPosZ = 0.16;
      targetRotX = 0.32 - rig.spine.rotation.x;
      targetRotY = -0.68 * handSide;
      targetRotZ = 0.22 * handSide;
    } else if (isReloading) {
      const tilt = Math.sin(Math.min(1, reloadProgress) * Math.PI);
      targetPosX = 0.09 * handSide;
      targetPosY = 0.26 + crouchYComp;
      targetPosZ = 0.165;
      targetRotX = -0.22 * tilt - rig.spine.rotation.x;
      targetRotY = -0.44 * handSide;
      targetRotZ = 0.34 * handSide * tilt;
    }

    const mount = rig.weaponMount;
    const posLambda = kickZ > 0.005 ? 36 : 16;
    mount.position.x = THREE.MathUtils.damp(mount.position.x, targetPosX, posLambda, dt);
    mount.position.y = THREE.MathUtils.damp(mount.position.y, targetPosY, posLambda, dt);
    mount.position.z = THREE.MathUtils.damp(mount.position.z, targetPosZ, posLambda, dt);

    mount.rotation.x = THREE.MathUtils.damp(mount.rotation.x, targetRotX, 20, dt);
    mount.rotation.y = THREE.MathUtils.damp(mount.rotation.y, targetRotY, 20, dt);
    mount.rotation.z = THREE.MathUtils.damp(mount.rotation.z, targetRotZ, 20, dt);

    // Compute exact Right-Hand (pistol grip) & Left-Hand (handguard) targets in spine space
    this.rightGripTarget.copy(mount.position);

    this.reloadLeftOffset.copy(leftHandOffset);
    if (isReloading) {
      // Left hand leaves handguard to drop/insert magazine, then returns cleanly
      let magDrop = 0;
      if (reloadProgress < 0.35) magDrop = reloadProgress / 0.35;
      else if (reloadProgress < 0.55) magDrop = 1;
      else if (reloadProgress < 0.85) magDrop = 1 - (reloadProgress - 0.55) / 0.3;

      this.reloadLeftOffset.y -= magDrop * 0.21;
      this.reloadLeftOffset.z -= magDrop * 0.10;
    }

    this.leftGuardTarget
      .copy(this.reloadLeftOffset)
      .applyQuaternion(mount.quaternion)
      .add(mount.position);

    if (rig.rightHandTargetSpine && rig.leftHandTargetSpine) {
      rig.rightHandTargetSpine.copy(this.rightGripTarget);
      rig.leftHandTargetSpine.copy(this.leftGuardTarget);
      return;
    }

    // Solve both arms accurately in spine space (zero allocations)
    this.solveTwoBoneArm(
      rig.rightShoulder,
      rig.rightElbow,
      this.rightShoulderPos,
      this.rightGripTarget,
      1
    );
    this.solveTwoBoneArm(
      rig.leftShoulder,
      rig.leftElbow,
      this.leftShoulderPos,
      this.leftGuardTarget,
      -1
    );
  }

  private solveTwoBoneArm(
    shoulder: THREE.Group,
    elbow: THREE.Group,
    shoulderPos: THREE.Vector3,
    targetPos: THREE.Vector3,
    side: -1 | 1
  ): void {
    this.scratchTargetDir.subVectors(targetPos, shoulderPos);
    const rawDist = this.scratchTargetDir.length();
    const maxReach = UPPER_ARM_LEN + FOREARM_LEN - 0.008;
    const minReach = 0.09;
    const dist = THREE.MathUtils.clamp(rawDist, minReach, maxReach);

    if (rawDist > 1e-5) {
      this.scratchTargetDir.multiplyScalar(1 / rawDist);
    } else {
      this.scratchTargetDir.set(0, -1, 0);
    }

    // Law of cosines for elbow bend & shoulder elevation
    const l1Sq = UPPER_ARM_LEN * UPPER_ARM_LEN;
    const l2Sq = FOREARM_LEN * FOREARM_LEN;
    const dSq = dist * dist;

    const cosAlpha = THREE.MathUtils.clamp(
      (l1Sq + dSq - l2Sq) / (2 * UPPER_ARM_LEN * dist),
      -1,
      1
    );
    const sinAlpha = Math.sqrt(Math.max(0, 1 - cosAlpha * cosAlpha));

    const cosGamma = THREE.MathUtils.clamp(
      (l1Sq + l2Sq - dSq) / (2 * UPPER_ARM_LEN * FOREARM_LEN),
      -1,
      1
    );
    const elbowBendRad = -(Math.PI - Math.acos(cosGamma));

    // Pole vector points outward, downward, and backward for natural elbow flare
    this.scratchPole.set(side * 0.62, -0.52, -0.58).normalize();
    const poleDot = this.scratchPole.dot(this.scratchTargetDir);
    this.scratchPoleProj
      .copy(this.scratchPole)
      .addScaledVector(this.scratchTargetDir, -poleDot);

    if (this.scratchPoleProj.lengthSq() < 1e-6) {
      this.scratchPoleProj.set(side, -0.5, 0);
      const d2 = this.scratchPoleProj.dot(this.scratchTargetDir);
      this.scratchPoleProj.addScaledVector(this.scratchTargetDir, -d2);
    }
    this.scratchPoleProj.normalize();

    // Upper-arm direction from shoulder to elbow
    this.scratchUpperDir
      .copy(this.scratchTargetDir)
      .multiplyScalar(cosAlpha)
      .addScaledVector(this.scratchPoleProj, sinAlpha)
      .normalize();

    // Elbow position and forearm direction
    this.scratchElbowPos
      .copy(shoulderPos)
      .addScaledVector(this.scratchUpperDir, UPPER_ARM_LEN);
    this.scratchForearmDir
      .copy(shoulderPos)
      .addScaledVector(this.scratchTargetDir, dist)
      .sub(this.scratchElbowPos)
      .normalize();

    // Construct orthonormal shoulder basis where local -Y aligns with upper arm
    // and local +Z aligns with forearm bend direction
    this.scratchBasisY.copy(this.scratchUpperDir).negate();
    const fDotY = this.scratchForearmDir.dot(this.scratchBasisY);
    this.scratchBasisZ
      .copy(this.scratchForearmDir)
      .addScaledVector(this.scratchBasisY, -fDotY);

    if (this.scratchBasisZ.lengthSq() < 1e-6) {
      this.scratchBasisZ.set(0, 0, 1);
      const zDotY = this.scratchBasisZ.dot(this.scratchBasisY);
      this.scratchBasisZ.addScaledVector(this.scratchBasisY, -zDotY);
    }
    this.scratchBasisZ.normalize();

    this.scratchBasisX.crossVectors(this.scratchBasisY, this.scratchBasisZ).normalize();
    this.scratchBasisZ.crossVectors(this.scratchBasisX, this.scratchBasisY).normalize();

    this.scratchMat.makeBasis(this.scratchBasisX, this.scratchBasisY, this.scratchBasisZ);
    shoulder.quaternion.setFromRotationMatrix(this.scratchMat);
    elbow.rotation.set(elbowBendRad, 0, 0);
  }
}
