import * as THREE from 'three';
import { PlayerJointRig } from '../player/types';
import { NPCAnimClip } from './types';

const UPPER_ARM_LEN = 0.255;
const FOREARM_LEN = 0.245;

/**
 * Lightweight, zero-allocation procedural animator shared by Enemy Soldiers
 * and the Hostage NPC. Supports tactical armed animations (idle, walk, run, aim,
 * fire recoil, hit flinch, grounded death) and civilian hostage postures
 * (idle, scaredIdle, walk/follow, stop, rescue reaction).
 */
export class NPCAnimationController {
  private gaitPhase = 0;
  private idlePhase = Math.random() * Math.PI * 2;
  private hitTimer = 0;
  private fireKick = 0;
  private deathTimer = 0;
  private deathSettled = false;

  // Scratch vectors/matrices for analytical 2-bone rifle grip (zero GC)
  private readonly rightShoulderPos = new THREE.Vector3(0.225, 0.39, 0);
  private readonly leftShoulderPos = new THREE.Vector3(-0.225, 0.39, 0);
  private readonly rightGripTarget = new THREE.Vector3();
  private readonly leftGuardTarget = new THREE.Vector3();
  private readonly leftGuardOffset = new THREE.Vector3(0.0, 0.025, 0.24);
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

  public reset(): void {
    this.gaitPhase = 0;
    this.hitTimer = 0;
    this.fireKick = 0;
    this.deathTimer = 0;
    this.deathSettled = false;
  }

  public triggerHitReaction(): void {
    this.hitTimer = 0.22;
  }

  public triggerFireRecoil(): void {
    this.fireKick = 1.0;
  }

  public updateEnemy(
    rig: PlayerJointRig,
    clip: NPCAnimClip,
    dt: number,
    speed: number,
    isAiming: boolean,
    isLowPreset: boolean
  ): void {
    if (clip === NPCAnimClip.DEATH) {
      if (this.deathSettled) return;
      this.deathTimer += dt;
      const t = Math.min(1, this.deathTimer / 0.55);
      const ease = 1 - (1 - t) * (1 - t);

      rig.pelvis.position.y = THREE.MathUtils.lerp(0.92, 0.16, ease);
      rig.pelvis.rotation.x = THREE.MathUtils.lerp(0, -1.45, ease);
      rig.pelvis.rotation.z = THREE.MathUtils.lerp(0, 0.25, ease);
      rig.spine.rotation.x = THREE.MathUtils.lerp(0.08, -0.1, ease);
      rig.spine.rotation.y = 0;
      rig.neck.rotation.x = THREE.MathUtils.lerp(0, 0.28, ease);
      rig.leftHip.rotation.x = THREE.MathUtils.lerp(rig.leftHip.rotation.x, 0.18, ease);
      rig.rightHip.rotation.x = THREE.MathUtils.lerp(rig.rightHip.rotation.x, -0.12, ease);
      rig.leftKnee.rotation.x = THREE.MathUtils.lerp(rig.leftKnee.rotation.x, 0.35, ease);
      rig.rightKnee.rotation.x = THREE.MathUtils.lerp(rig.rightKnee.rotation.x, 0.2, ease);
      rig.leftShoulder.rotation.set(-0.2, 0, -0.45 * ease);
      rig.rightShoulder.rotation.set(-0.15, 0, 0.52 * ease);

      if (t >= 1) {
        this.deathSettled = true;
      }
      rig.syncPose?.();
      return;
    }

    if (this.hitTimer > 0) this.hitTimer = Math.max(0, this.hitTimer - dt);
    if (this.fireKick > 0) this.fireKick = Math.max(0, this.fireKick - dt * 9);

    this.idlePhase += dt * 1.9;
    const isMoving = speed > 0.22;
    if (isMoving) {
      const freq = clip === NPCAnimClip.RUN ? 9.4 : 6.4;
      this.gaitPhase += dt * freq;
    }

    const hitAlpha = this.hitTimer > 0 ? Math.sin((this.hitTimer / 0.22) * Math.PI) : 0;
    const s = Math.sin(this.gaitPhase);
    const c = Math.cos(this.gaitPhase);

    let pelvisY = 0.92;
    let spinePitch = 0.04 + Math.sin(this.idlePhase) * 0.012 - hitAlpha * 0.26;
    let lHipX = 0;
    let rHipX = 0;
    let lKneeX = 0.05;
    let rKneeX = 0.05;

    if (isMoving) {
      const isRun = clip === NPCAnimClip.RUN;
      const hipAmp = isRun ? 0.6 : 0.4;
      const kneeAmp = isRun ? 0.88 : 0.54;
      pelvisY = 0.9 + Math.abs(c) * (isRun ? 0.036 : 0.018);
      spinePitch = (isRun ? 0.14 : 0.05) - hitAlpha * 0.22;
      lHipX = s * hipAmp;
      rHipX = -s * hipAmp;
      lKneeX = 0.12 + Math.max(0, -c) * kneeAmp;
      rKneeX = 0.12 + Math.max(0, c) * kneeAmp;
    }

    const lambda = 12;
    rig.pelvis.position.y = THREE.MathUtils.damp(rig.pelvis.position.y, pelvisY, lambda, dt);
    rig.pelvis.rotation.x = THREE.MathUtils.damp(rig.pelvis.rotation.x, 0, lambda, dt);
    rig.pelvis.rotation.z = THREE.MathUtils.damp(rig.pelvis.rotation.z, 0, lambda, dt);
    rig.pelvis.rotation.y = THREE.MathUtils.damp(
      rig.pelvis.rotation.y,
      isMoving ? s * 0.05 : 0,
      lambda,
      dt
    );

    const handSide = rig.anatomicalRightHanded ? -1 : 1;

    rig.spine.rotation.x = THREE.MathUtils.damp(rig.spine.rotation.x, spinePitch, lambda, dt);
    rig.spine.rotation.y = THREE.MathUtils.damp(
      rig.spine.rotation.y,
      (isAiming ? 0.05 : 0.18) * handSide,
      lambda,
      dt
    );
    rig.spine.rotation.z = THREE.MathUtils.damp(rig.spine.rotation.z, hitAlpha * 0.14, lambda, dt);
    rig.neck.rotation.x = THREE.MathUtils.damp(
      rig.neck.rotation.x,
      -spinePitch * 0.45 - hitAlpha * 0.18,
      lambda,
      dt
    );

    rig.leftHip.rotation.x = THREE.MathUtils.damp(rig.leftHip.rotation.x, lHipX, lambda, dt);
    rig.rightHip.rotation.x = THREE.MathUtils.damp(rig.rightHip.rotation.x, rHipX, lambda, dt);
    rig.leftKnee.rotation.x = THREE.MathUtils.damp(rig.leftKnee.rotation.x, lKneeX, lambda, dt);
    rig.rightKnee.rotation.x = THREE.MathUtils.damp(rig.rightKnee.rotation.x, rKneeX, lambda, dt);
    rig.leftAnkle.rotation.x = THREE.MathUtils.damp(rig.leftAnkle.rotation.x, -lHipX * 0.25, lambda, dt);
    rig.rightAnkle.rotation.x = THREE.MathUtils.damp(rig.rightAnkle.rotation.x, -rHipX * 0.25, lambda, dt);

    // Weapon placement (combat-ready vs patrol carry) + fire recoil
    const kickZ = this.fireKick * 0.032;
    const kickPitch = this.fireKick * 0.08;
    const sway = isMoving ? Math.cos(this.gaitPhase) * 0.008 : 0;

    const mount = rig.weaponMount;
    const tgtPosX = (isAiming ? 0.08 : 0.11) * handSide + sway;
    const tgtPosY = isAiming ? 0.34 : 0.23;
    const tgtPosZ = (isAiming ? 0.22 : 0.16) - kickZ;
    const tgtRotX = (isAiming ? -0.02 : 0.2) - rig.spine.rotation.x - kickPitch;
    const tgtRotY = (isAiming ? -0.05 : -0.36) * handSide;
    const tgtRotZ = (isAiming ? 0.0 : 0.08) * handSide;

    mount.position.x = THREE.MathUtils.damp(mount.position.x, tgtPosX, 16, dt);
    mount.position.y = THREE.MathUtils.damp(mount.position.y, tgtPosY, 16, dt);
    mount.position.z = THREE.MathUtils.damp(mount.position.z, tgtPosZ, 24, dt);
    mount.rotation.x = THREE.MathUtils.damp(mount.rotation.x, tgtRotX, 18, dt);
    mount.rotation.y = THREE.MathUtils.damp(mount.rotation.y, tgtRotY, 18, dt);
    mount.rotation.z = THREE.MathUtils.damp(mount.rotation.z, tgtRotZ, 18, dt);

    // Simplified arm positioning on LOW when idle/patrol; full 2-bone IK when aiming/medium/high
    if (isLowPreset && !isAiming && !isMoving && !rig.syncPose) {
      return;
    }

    this.rightGripTarget.copy(mount.position);
    this.leftGuardTarget
      .copy(this.leftGuardOffset)
      .applyQuaternion(mount.quaternion)
      .add(mount.position);

    if (rig.rightHandTargetSpine && rig.leftHandTargetSpine) {
      rig.rightHandTargetSpine.copy(this.rightGripTarget);
      rig.leftHandTargetSpine.copy(this.leftGuardTarget);
      rig.syncPose?.();
      return;
    }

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

  public updateHostage(
    rig: PlayerJointRig,
    clip: NPCAnimClip,
    dt: number,
    speed: number
  ): void {
    this.idlePhase += dt * (clip === NPCAnimClip.SCARED_IDLE ? 3.2 : 1.7);
    const isMoving =
      speed > 0.2 && (clip === NPCAnimClip.WALK || clip === NPCAnimClip.FOLLOW);

    if (isMoving) {
      this.gaitPhase += dt * (speed > 3.0 ? 8.8 : 6.2);
    }

    const s = Math.sin(this.gaitPhase);
    const c = Math.cos(this.gaitPhase);

    let pelvisY = 0.92;
    let spinePitch = 0.03;
    let neckYaw = 0;
    let lHipX = 0;
    let rHipX = 0;
    let lKneeX = 0.04;
    let rKneeX = 0.04;

    // Arm targets (Euler angles for civilian postures)
    let lShX = 0.08;
    let lShZ = -0.08;
    let lElbX = -0.25;
    let rShX = 0.08;
    let rShZ = 0.08;
    let rElbX = -0.25;

    if (clip === NPCAnimClip.SCARED_IDLE) {
      // Cautious defensive crouch/hunch + subtle nervous head glance
      pelvisY = 0.81;
      spinePitch = 0.22 + Math.sin(this.idlePhase) * 0.015;
      neckYaw = Math.sin(this.idlePhase * 0.55) * 0.22;
      lHipX = -0.34;
      rHipX = -0.28;
      lKneeX = 0.62;
      rKneeX = 0.56;
      // Protective raised forearms near chest
      lShX = -0.68;
      lShZ = -0.18;
      lElbX = -1.25;
      rShX = -0.68;
      rShZ = 0.18;
      rElbX = -1.25;
    } else if (clip === NPCAnimClip.STOP) {
      // Standing halt / cautious waiting posture
      pelvisY = 0.92;
      spinePitch = 0.05 + Math.sin(this.idlePhase) * 0.01;
      neckYaw = Math.sin(this.idlePhase * 0.5) * 0.12;
      lShX = -0.32;
      lShZ = -0.12;
      lElbX = -0.75;
      rShX = -0.22;
      rShZ = 0.1;
      rElbX = -0.55;
    } else if (clip === NPCAnimClip.RESCUE) {
      // Relieved upright posture with calm wave/acknowledgement
      pelvisY = 0.93;
      spinePitch = -0.02;
      lShX = 0.05;
      lShZ = -0.1;
      lElbX = -0.2;
      rShX = -1.25;
      rShZ = 0.35 + Math.sin(this.idlePhase * 2.2) * 0.16;
      rElbX = -0.95;
    } else if (isMoving) {
      const isFast = speed > 3.0;
      const hipAmp = isFast ? 0.55 : 0.38;
      const kneeAmp = isFast ? 0.8 : 0.5;
      pelvisY = 0.9 + Math.abs(c) * (isFast ? 0.032 : 0.018);
      spinePitch = isFast ? 0.14 : 0.06;
      lHipX = s * hipAmp;
      rHipX = -s * hipAmp;
      lKneeX = 0.12 + Math.max(0, -c) * kneeAmp;
      rKneeX = 0.12 + Math.max(0, c) * kneeAmp;
      // Natural civilian arm swing
      lShX = -s * hipAmp * 0.7;
      rShX = s * hipAmp * 0.7;
      lElbX = -0.35;
      rElbX = -0.35;
    }

    const lambda = 11;
    rig.pelvis.position.y = THREE.MathUtils.damp(rig.pelvis.position.y, pelvisY, lambda, dt);
    rig.spine.rotation.x = THREE.MathUtils.damp(rig.spine.rotation.x, spinePitch, lambda, dt);
    rig.neck.rotation.x = THREE.MathUtils.damp(rig.neck.rotation.x, -spinePitch * 0.55, lambda, dt);
    rig.neck.rotation.y = THREE.MathUtils.damp(rig.neck.rotation.y, neckYaw, 6, dt);

    rig.leftHip.rotation.x = THREE.MathUtils.damp(rig.leftHip.rotation.x, lHipX, lambda, dt);
    rig.rightHip.rotation.x = THREE.MathUtils.damp(rig.rightHip.rotation.x, rHipX, lambda, dt);
    rig.leftKnee.rotation.x = THREE.MathUtils.damp(rig.leftKnee.rotation.x, lKneeX, lambda, dt);
    rig.rightKnee.rotation.x = THREE.MathUtils.damp(rig.rightKnee.rotation.x, rKneeX, lambda, dt);
    rig.leftAnkle.rotation.x = THREE.MathUtils.damp(rig.leftAnkle.rotation.x, -lHipX * 0.24, lambda, dt);
    rig.rightAnkle.rotation.x = THREE.MathUtils.damp(rig.rightAnkle.rotation.x, -rHipX * 0.24, lambda, dt);

    rig.leftShoulder.rotation.x = THREE.MathUtils.damp(rig.leftShoulder.rotation.x, lShX, lambda, dt);
    rig.leftShoulder.rotation.y = THREE.MathUtils.damp(rig.leftShoulder.rotation.y, 0, lambda, dt);
    rig.leftShoulder.rotation.z = THREE.MathUtils.damp(rig.leftShoulder.rotation.z, lShZ, lambda, dt);
    rig.leftElbow.rotation.x = THREE.MathUtils.damp(rig.leftElbow.rotation.x, lElbX, lambda, dt);

    rig.rightShoulder.rotation.x = THREE.MathUtils.damp(rig.rightShoulder.rotation.x, rShX, lambda, dt);
    rig.rightShoulder.rotation.y = THREE.MathUtils.damp(rig.rightShoulder.rotation.y, 0, lambda, dt);
    rig.rightShoulder.rotation.z = THREE.MathUtils.damp(rig.rightShoulder.rotation.z, rShZ, lambda, dt);
    rig.rightElbow.rotation.x = THREE.MathUtils.damp(rig.rightElbow.rotation.x, rElbX, lambda, dt);
  }

  public updateFriendlySoldier(
    rig: PlayerJointRig,
    clip: NPCAnimClip,
    dt: number,
    speed: number,
    isLowPreset: boolean
  ): void {
    this.idlePhase += dt * (clip === NPCAnimClip.SCARED_IDLE ? 2.4 : 1.7);
    const isMoving =
      speed > 0.2 && (clip === NPCAnimClip.WALK || clip === NPCAnimClip.FOLLOW);

    if (isMoving) {
      this.gaitPhase += dt * (speed > 3.1 ? 8.9 : 6.3);
    }

    const s = Math.sin(this.gaitPhase);
    const c = Math.cos(this.gaitPhase);

    let pelvisY = 0.92;
    let spinePitch = 0.04;
    let neckYaw = 0;
    let lHipX = 0;
    let rHipX = 0;
    let lKneeX = 0.05;
    let rKneeX = 0.05;
    let isReadyAim = false;

    if (clip === NPCAnimClip.SCARED_IDLE) {
      // Stranded soldier crouched in defensive cover holding carbine ready
      pelvisY = 0.74;
      spinePitch = 0.16 + Math.sin(this.idlePhase) * 0.012;
      neckYaw = Math.sin(this.idlePhase * 0.65) * 0.24;
      lHipX = -0.42;
      rHipX = -0.34;
      lKneeX = 0.78;
      rKneeX = 0.68;
      isReadyAim = true;
    } else if (clip === NPCAnimClip.STOP || clip === NPCAnimClip.RESCUE) {
      // Holding perimeter position / extraction defense posture
      pelvisY = 0.91;
      spinePitch = 0.05 + Math.sin(this.idlePhase) * 0.01;
      neckYaw = Math.sin(this.idlePhase * 0.6) * 0.18;
      isReadyAim = true;
    } else if (isMoving) {
      const isFast = speed > 3.1;
      const hipAmp = isFast ? 0.56 : 0.39;
      const kneeAmp = isFast ? 0.82 : 0.52;
      pelvisY = 0.9 + Math.abs(c) * (isFast ? 0.034 : 0.018);
      spinePitch = isFast ? 0.13 : 0.05;
      lHipX = s * hipAmp;
      rHipX = -s * hipAmp;
      lKneeX = 0.12 + Math.max(0, -c) * kneeAmp;
      rKneeX = 0.12 + Math.max(0, c) * kneeAmp;
    }

    const lambda = 12;
    rig.pelvis.position.y = THREE.MathUtils.damp(rig.pelvis.position.y, pelvisY, lambda, dt);
    rig.pelvis.rotation.x = THREE.MathUtils.damp(rig.pelvis.rotation.x, 0, lambda, dt);
    rig.pelvis.rotation.z = THREE.MathUtils.damp(rig.pelvis.rotation.z, 0, lambda, dt);
    rig.pelvis.rotation.y = THREE.MathUtils.damp(
      rig.pelvis.rotation.y,
      isMoving ? s * 0.045 : 0,
      lambda,
      dt
    );

    const handSide = rig.anatomicalRightHanded ? -1 : 1;

    rig.spine.rotation.x = THREE.MathUtils.damp(rig.spine.rotation.x, spinePitch, lambda, dt);
    rig.spine.rotation.y = THREE.MathUtils.damp(
      rig.spine.rotation.y,
      (isReadyAim ? 0.06 : 0.16) * handSide,
      lambda,
      dt
    );
    rig.neck.rotation.x = THREE.MathUtils.damp(rig.neck.rotation.x, -spinePitch * 0.45, lambda, dt);
    rig.neck.rotation.y = THREE.MathUtils.damp(rig.neck.rotation.y, neckYaw, 6, dt);

    rig.leftHip.rotation.x = THREE.MathUtils.damp(rig.leftHip.rotation.x, lHipX, lambda, dt);
    rig.rightHip.rotation.x = THREE.MathUtils.damp(rig.rightHip.rotation.x, rHipX, lambda, dt);
    rig.leftKnee.rotation.x = THREE.MathUtils.damp(rig.leftKnee.rotation.x, lKneeX, lambda, dt);
    rig.rightKnee.rotation.x = THREE.MathUtils.damp(rig.rightKnee.rotation.x, rKneeX, lambda, dt);
    rig.leftAnkle.rotation.x = THREE.MathUtils.damp(rig.leftAnkle.rotation.x, -lHipX * 0.25, lambda, dt);
    rig.rightAnkle.rotation.x = THREE.MathUtils.damp(rig.rightAnkle.rotation.x, -rHipX * 0.25, lambda, dt);

    const sway = isMoving ? Math.cos(this.gaitPhase) * 0.008 : 0;
    const mount = rig.weaponMount;
    const tgtPosX = (isReadyAim ? 0.08 : 0.11) * handSide + sway;
    const tgtPosY = isReadyAim ? 0.31 : 0.23;
    const tgtPosZ = isReadyAim ? 0.21 : 0.16;
    const tgtRotX = (isReadyAim ? 0.02 : 0.2) - rig.spine.rotation.x;
    const tgtRotY = (isReadyAim ? -0.06 : -0.34) * handSide;
    const tgtRotZ = (isReadyAim ? 0.0 : 0.08) * handSide;

    mount.position.x = THREE.MathUtils.damp(mount.position.x, tgtPosX, 16, dt);
    mount.position.y = THREE.MathUtils.damp(mount.position.y, tgtPosY, 16, dt);
    mount.position.z = THREE.MathUtils.damp(mount.position.z, tgtPosZ, 20, dt);
    mount.rotation.x = THREE.MathUtils.damp(mount.rotation.x, tgtRotX, 16, dt);
    mount.rotation.y = THREE.MathUtils.damp(mount.rotation.y, tgtRotY, 16, dt);
    mount.rotation.z = THREE.MathUtils.damp(mount.rotation.z, tgtRotZ, 16, dt);

    if (isLowPreset && !isReadyAim && !isMoving && !rig.syncPose) {
      return;
    }

    this.rightGripTarget.copy(mount.position);
    this.leftGuardTarget
      .copy(this.leftGuardOffset)
      .applyQuaternion(mount.quaternion)
      .add(mount.position);

    if (rig.rightHandTargetSpine && rig.leftHandTargetSpine) {
      rig.rightHandTargetSpine.copy(this.rightGripTarget);
      rig.leftHandTargetSpine.copy(this.leftGuardTarget);
      rig.syncPose?.();
      return;
    }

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
    const dist = THREE.MathUtils.clamp(rawDist, 0.09, maxReach);

    if (rawDist > 1e-5) {
      this.scratchTargetDir.multiplyScalar(1 / rawDist);
    } else {
      this.scratchTargetDir.set(0, -1, 0);
    }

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

    this.scratchUpperDir
      .copy(this.scratchTargetDir)
      .multiplyScalar(cosAlpha)
      .addScaledVector(this.scratchPoleProj, sinAlpha)
      .normalize();

    this.scratchElbowPos
      .copy(shoulderPos)
      .addScaledVector(this.scratchUpperDir, UPPER_ARM_LEN);
    this.scratchForearmDir
      .copy(shoulderPos)
      .addScaledVector(this.scratchTargetDir, dist)
      .sub(this.scratchElbowPos)
      .normalize();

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
