import * as THREE from 'three';
import { PlayerJointRig } from '../player/types';
import { ResourceManager } from '../ResourceManager';
import { GraphicsPresetConfig } from '../types';
import { MilitaryCharacterVariant, MilitaryModelAsset } from './MilitaryModelLoader';

const BIP_UPPER_ARM_LEN = 0.2858;
const BIP_FOREARM_LEN = 0.2709;
const Z_AXIS = new THREE.Vector3(0, 0, 1);

interface BoneBinding {
  node: THREE.Object3D;
  bindLocalQuat: THREE.Quaternion;
  bindWorldQuat: THREE.Quaternion;
  invBindWorldQuat: THREE.Quaternion;
}

function createBoneBinding(node: THREE.Object3D): BoneBinding {
  const bindLocalQuat = node.quaternion.clone();
  const bindWorldQuat = new THREE.Quaternion();
  node.getWorldQuaternion(bindWorldQuat);
  const invBindWorldQuat = bindWorldQuat.clone().invert();
  return {
    node,
    bindLocalQuat,
    bindWorldQuat,
    invBindWorldQuat,
  };
}

function createSharedContactShadowTexture(
  resourceManager: ResourceManager
): THREE.CanvasTexture {
  const size = 32;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(16, 16, 2, 16, 16, 15);
    grad.addColorStop(0, 'rgba(12, 14, 16, 0.72)');
    grad.addColorStop(0.55, 'rgba(12, 14, 16, 0.34)');
    grad.addColorStop(1, 'rgba(12, 14, 16, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return resourceManager.trackTexture(tex);
}

/**
 * Zero-allocation rig adapter mapping SAB-G's procedural PlayerJointRig
 * transforms (used by PlayerAnimator and NPCAnimationController) onto the
 * 80-joint 3ds Max Biped skeleton of Military_Male_05.glb.
 */
export class MilitaryBipedRigAdapter {
  public readonly rig: PlayerJointRig;
  private readonly asset: MilitaryModelAsset;
  private readonly skeletons: THREE.Skeleton[];

  private readonly bipRootNode: THREE.Object3D;
  private readonly bindBip01Y: number;

  // Bind-pose bone references
  private readonly bipPelvis: BoneBinding;
  private readonly bipSpineNode: THREE.Object3D;
  private readonly bipSpine1: BoneBinding;
  private readonly bipSpine2: BoneBinding;
  private readonly bipNeck: BoneBinding;
  private readonly bipHead: BoneBinding;
  private readonly bipLThigh: BoneBinding;
  private readonly bipLCalf: BoneBinding;
  private readonly bipLFoot: BoneBinding;
  private readonly bipRThigh: BoneBinding;
  private readonly bipRCalf: BoneBinding;
  private readonly bipRFoot: BoneBinding;
  private readonly bipLClavicle: BoneBinding;
  private readonly bipLUpperArm: BoneBinding;
  private readonly bipLForearm: BoneBinding;
  private readonly bipLHand: BoneBinding;
  private readonly bipRClavicle: BoneBinding;
  private readonly bipRUpperArm: BoneBinding;
  private readonly bipRForearm: BoneBinding;
  private readonly bipRHand: BoneBinding;

  // Pre-allocated scratch math objects (zero GC per frame)
  private readonly scratchEuler = new THREE.Euler();
  private readonly scratchQuat = new THREE.Quaternion();
  private readonly scratchDelta = new THREE.Quaternion();
  private readonly scratchHalfQuat = new THREE.Quaternion();
  private readonly scratchNeckQuat = new THREE.Quaternion();
  private readonly scratchHeadQuat = new THREE.Quaternion();
  private readonly scratchIdentityQuat = new THREE.Quaternion();

  private readonly matBip01 = new THREE.Matrix4();
  private readonly matPelvis = new THREE.Matrix4();
  private readonly matSpine = new THREE.Matrix4();
  private readonly matSpine1 = new THREE.Matrix4();
  private readonly matSpine2 = new THREE.Matrix4();
  private readonly matLClav = new THREE.Matrix4();
  private readonly matLUpper = new THREE.Matrix4();
  private readonly matRClav = new THREE.Matrix4();
  private readonly matRUpper = new THREE.Matrix4();
  private readonly matVirtualSpine = new THREE.Matrix4();

  private readonly rShoulderPos = new THREE.Vector3();
  private readonly lShoulderPos = new THREE.Vector3();
  private readonly rTargetChar = new THREE.Vector3();
  private readonly lTargetChar = new THREE.Vector3();
  private readonly weaponBackChar = new THREE.Vector3();
  private readonly rClavQuat = new THREE.Quaternion();
  private readonly lClavQuat = new THREE.Quaternion();
  private readonly rClavInvQuat = new THREE.Quaternion();
  private readonly lClavInvQuat = new THREE.Quaternion();

  private readonly ikTargetDir = new THREE.Vector3();
  private readonly ikPole = new THREE.Vector3();
  private readonly ikPoleProj = new THREE.Vector3();
  private readonly ikUpperDir = new THREE.Vector3();
  private readonly ikElbowPos = new THREE.Vector3();
  private readonly ikForearmDir = new THREE.Vector3();
  private readonly ikBasisX = new THREE.Vector3();
  private readonly ikBasisY = new THREE.Vector3();
  private readonly ikBasisZ = new THREE.Vector3();
  private readonly ikForePerp = new THREE.Vector3();
  private readonly ikMat = new THREE.Matrix4();
  private readonly ikDesiredQuat = new THREE.Quaternion();
  private readonly ikScale = new THREE.Vector3();

  private readonly rightHandTargetSpine = new THREE.Vector3(-0.11, 0.25, 0.16);
  private readonly leftHandTargetSpine = new THREE.Vector3(-0.045, 0.27, 0.335);

  constructor(
    name: string,
    asset: MilitaryModelAsset,
    resourceManager: ResourceManager,
    preset: GraphicsPresetConfig,
    variantOrEnemy: MilitaryCharacterVariant | boolean,
    castShadows: boolean,
    sharedShadow?: { geo: THREE.BufferGeometry; mat: THREE.Material }
  ) {
    this.asset = asset;
    const variant: MilitaryCharacterVariant =
      typeof variantOrEnemy === 'boolean'
        ? variantOrEnemy
          ? 'enemy'
          : 'player'
        : variantOrEnemy;

    const root = new THREE.Group();
    root.name = name;

    // Grounding contact shadow disc for LOW preset clarity
    if (sharedShadow) {
      const shadowDisc = new THREE.Mesh(sharedShadow.geo, sharedShadow.mat);
      shadowDisc.position.y = 0.015;
      shadowDisc.castShadow = false;
      shadowDisc.receiveShadow = false;
      root.add(shadowDisc);
    } else {
      const shadowGeo = resourceManager.trackGeometry(new THREE.CircleGeometry(0.4, 14));
      shadowGeo.rotateX(-Math.PI / 2);
      const shadowMat = resourceManager.trackMaterial(
        new THREE.MeshBasicMaterial({
          map: createSharedContactShadowTexture(resourceManager),
          transparent: true,
          opacity: 0.42,
          depthWrite: false,
          polygonOffset: true,
          polygonOffsetFactor: -1,
        })
      );
      const shadowDisc = new THREE.Mesh(shadowGeo, shadowMat);
      shadowDisc.position.y = 0.015;
      shadowDisc.castShadow = false;
      shadowDisc.receiveShadow = false;
      root.add(shadowDisc);
    }

    const instance = asset.cloneCharacterInstance(variant, castShadows);
    this.skeletons = instance.skeletons;
    root.add(instance.root);
    instance.root.updateMatrixWorld(true);

    const findBone = (boneName: string): THREE.Object3D => {
      const sanitized = THREE.PropertyBinding.sanitizeNodeName(boneName);
      const found =
        instance.root.getObjectByName(sanitized) ??
        instance.root.getObjectByName(boneName);
      if (found) {
        return found;
      }

      for (let i = 0; i < instance.skeletons.length; i++) {
        const bones = instance.skeletons[i].bones;
        for (let j = 0; j < bones.length; j++) {
          if (bones[j].name === sanitized || bones[j].name === boneName) {
            return bones[j];
          }
        }
      }

      throw new Error(`Missing required Bip01 bone: ${boneName}`);
    };

    this.bipRootNode = findBone('Bip01');
    this.bindBip01Y = this.bipRootNode.position.y;

    this.bipPelvis = createBoneBinding(findBone('Bip01 Pelvis'));
    this.bipSpineNode = findBone('Bip01 Spine');
    this.bipSpine1 = createBoneBinding(findBone('Bip01 Spine1'));
    this.bipSpine2 = createBoneBinding(findBone('Bip01 Spine2'));
    this.bipNeck = createBoneBinding(findBone('Bip01 Neck'));
    this.bipHead = createBoneBinding(findBone('Bip01 Head'));

    this.bipLThigh = createBoneBinding(findBone('Bip01 L Thigh'));
    this.bipLCalf = createBoneBinding(findBone('Bip01 L Calf'));
    this.bipLFoot = createBoneBinding(findBone('Bip01 L Foot'));
    this.bipRThigh = createBoneBinding(findBone('Bip01 R Thigh'));
    this.bipRCalf = createBoneBinding(findBone('Bip01 R Calf'));
    this.bipRFoot = createBoneBinding(findBone('Bip01 R Foot'));

    this.bipLClavicle = createBoneBinding(findBone('Bip01 L Clavicle'));
    this.bipLUpperArm = createBoneBinding(findBone('Bip01 L UpperArm'));
    this.bipLForearm = createBoneBinding(findBone('Bip01 L Forearm'));
    this.bipLHand = createBoneBinding(findBone('Bip01 L Hand'));

    this.bipRClavicle = createBoneBinding(findBone('Bip01 R Clavicle'));
    this.bipRUpperArm = createBoneBinding(findBone('Bip01 R UpperArm'));
    this.bipRForearm = createBoneBinding(findBone('Bip01 R Forearm'));
    this.bipRHand = createBoneBinding(findBone('Bip01 R Hand'));

    // Virtual joint hierarchy matching SAB-G PlayerJointRig expectations
    const pelvis = new THREE.Group();
    pelvis.position.set(0, 0.92, 0);
    root.add(pelvis);

    const spine = new THREE.Group();
    spine.position.set(0, 0.08, 0);
    pelvis.add(spine);

    const weaponMount = new THREE.Group();
    weaponMount.name = variant !== 'player' ? `${name}_WeaponMount` : 'SoldierWeaponMount';
    weaponMount.position.set(-0.11, 0.25, 0.16);
    spine.add(weaponMount);

    const neck = new THREE.Group();
    neck.position.set(0, 0.44, 0);
    spine.add(neck);

    const leftShoulder = new THREE.Group();
    leftShoulder.position.set(0.21, 0.41, -0.025);
    spine.add(leftShoulder);
    const leftElbow = new THREE.Group();
    leftElbow.position.set(0, -BIP_UPPER_ARM_LEN, 0);
    leftShoulder.add(leftElbow);

    const rightShoulder = new THREE.Group();
    rightShoulder.position.set(-0.21, 0.41, -0.025);
    spine.add(rightShoulder);
    const rightElbow = new THREE.Group();
    rightElbow.position.set(0, -BIP_UPPER_ARM_LEN, 0);
    rightShoulder.add(rightElbow);

    const leftHip = new THREE.Group();
    leftHip.position.set(0.088, -0.02, 0);
    pelvis.add(leftHip);
    const leftKnee = new THREE.Group();
    leftKnee.position.set(0, -0.4, 0);
    leftHip.add(leftKnee);
    const leftAnkle = new THREE.Group();
    leftAnkle.position.set(0, -0.4, 0);
    leftKnee.add(leftAnkle);

    const rightHip = new THREE.Group();
    rightHip.position.set(-0.088, -0.02, 0);
    pelvis.add(rightHip);
    const rightKnee = new THREE.Group();
    rightKnee.position.set(0, -0.4, 0);
    rightHip.add(rightKnee);
    const rightAnkle = new THREE.Group();
    rightAnkle.position.set(0, -0.4, 0);
    rightKnee.add(rightAnkle);

    const materials =
      variant === 'enemy'
        ? [asset.enemyBodyMat, asset.enemyHeadMat]
        : variant === 'friendly'
          ? [asset.friendlyBodyMat, asset.friendlyHeadMat]
          : [asset.playerBodyMat, asset.playerHeadMat];

    const allMeshes: THREE.Mesh[] = instance.skinnedMeshes;
    const detailMeshes: THREE.Mesh[] = [];

    this.rig = {
      root,
      pelvis,
      spine,
      neck,
      weaponMount,
      leftShoulder,
      leftElbow,
      rightShoulder,
      rightElbow,
      leftHip,
      leftKnee,
      leftAnkle,
      rightHip,
      rightKnee,
      rightAnkle,
      allMeshes,
      detailMeshes,
      materials,
      anatomicalRightHanded: true,
      rightHandTargetSpine: this.rightHandTargetSpine,
      leftHandTargetSpine: this.leftHandTargetSpine,
      syncPose: () => this.syncPose(),
      disposeRig: () => this.dispose(),
    };

    // Suppress unused preset warning while ensuring initial castShadow matches preset
    if (!preset.shadowsEnabled && castShadows) {
      for (let i = 0; i < allMeshes.length; i++) {
        allMeshes[i].castShadow = false;
      }
    }

    // Apply initial combat-ready pose immediately so frame 0 is never A-posed
    this.syncPose();
  }

  private applyCharSpaceRotation(
    binding: BoneBinding,
    euler: THREE.Euler,
    scale = 1.0
  ): void {
    if (scale === 1.0) {
      this.scratchDelta.setFromEuler(euler);
    } else {
      this.scratchEuler.set(euler.x * scale, euler.y * scale, euler.z * scale, euler.order);
      this.scratchDelta.setFromEuler(this.scratchEuler);
    }
    this.applyCharSpaceQuat(binding, this.scratchDelta);
  }

  private applyCharSpaceQuat(
    binding: BoneBinding,
    charDeltaQuat: THREE.Quaternion
  ): void {
    // local = bindLocal * (invBindWorld * charDelta * bindWorld)
    this.scratchQuat
      .copy(binding.invBindWorldQuat)
      .multiply(charDeltaQuat)
      .multiply(binding.bindWorldQuat);
    binding.node.quaternion.copy(binding.bindLocalQuat).multiply(this.scratchQuat);
  }

  public syncPose(): void {
    const r = this.rig;

    // 1. Root pelvis vertical offset & rotation
    this.bipRootNode.position.y = this.bindBip01Y + (r.pelvis.position.y - 0.92);
    this.applyCharSpaceRotation(this.bipPelvis, r.pelvis.rotation, 1.0);

    // 2. Spine rotation split across Spine1 & Spine2 (above Thigh attachments on Bip01 Spine)
    this.scratchEuler.set(
      r.spine.rotation.x * 0.5,
      r.spine.rotation.y * 0.5,
      r.spine.rotation.z * 0.5,
      r.spine.rotation.order
    );
    this.scratchHalfQuat.setFromEuler(this.scratchEuler);
    this.applyCharSpaceQuat(this.bipSpine1, this.scratchHalfQuat);
    this.applyCharSpaceQuat(this.bipSpine2, this.scratchHalfQuat);

    // 3. Neck & Head look pitch/yaw
    this.scratchEuler.set(r.neck.rotation.x * 0.6, r.neck.rotation.y * 0.6, 0);
    this.scratchNeckQuat.setFromEuler(this.scratchEuler);
    this.applyCharSpaceQuat(this.bipNeck, this.scratchNeckQuat);

    this.scratchEuler.set(r.neck.rotation.x * 0.4, r.neck.rotation.y * 0.4, 0);
    this.scratchHeadQuat.setFromEuler(this.scratchEuler);
    this.applyCharSpaceQuat(this.bipHead, this.scratchHeadQuat);

    // 4. Legs (Thigh, Calf, Foot)
    this.applyCharSpaceRotation(this.bipLThigh, r.leftHip.rotation, 1.0);
    this.applyCharSpaceRotation(this.bipLCalf, r.leftKnee.rotation, 1.0);
    this.applyCharSpaceRotation(this.bipLFoot, r.leftAnkle.rotation, 1.0);

    this.applyCharSpaceRotation(this.bipRThigh, r.rightHip.rotation, 1.0);
    this.applyCharSpaceRotation(this.bipRCalf, r.rightKnee.rotation, 1.0);
    this.applyCharSpaceRotation(this.bipRFoot, r.rightAnkle.rotation, 1.0);

    // 5. Arms: death relaxation vs armed 2-bone IK locked to weaponMount
    if (r.pelvis.rotation.x < -0.35) {
      // Enemy death pose: relax arms downward beside torso
      this.scratchEuler.set(-0.15, 0, -0.55);
      this.applyCharSpaceRotation(this.bipLUpperArm, this.scratchEuler, 1.0);
      this.bipLForearm.node.quaternion.copy(this.bipLForearm.bindLocalQuat);

      this.scratchEuler.set(-0.15, 0, 0.55);
      this.applyCharSpaceRotation(this.bipRUpperArm, this.scratchEuler, 1.0);
      this.bipRForearm.node.quaternion.copy(this.bipRForearm.bindLocalQuat);
      return;
    }

    // Update character-space matrices ONLY along the 9-node spine-to-shoulder chain
    this.bipRootNode.updateMatrix();
    this.matBip01.copy(this.bipRootNode.matrix);

    this.bipPelvis.node.updateMatrix();
    this.matPelvis.multiplyMatrices(this.matBip01, this.bipPelvis.node.matrix);

    this.bipSpineNode.updateMatrix();
    this.matSpine.multiplyMatrices(this.matPelvis, this.bipSpineNode.matrix);

    this.bipSpine1.node.updateMatrix();
    this.matSpine1.multiplyMatrices(this.matSpine, this.bipSpine1.node.matrix);

    this.bipSpine2.node.updateMatrix();
    this.matSpine2.multiplyMatrices(this.matSpine1, this.bipSpine2.node.matrix);

    this.bipLClavicle.node.updateMatrix();
    this.matLClav.multiplyMatrices(this.matSpine2, this.bipLClavicle.node.matrix);
    this.bipLUpperArm.node.updateMatrix();
    this.matLUpper.multiplyMatrices(this.matLClav, this.bipLUpperArm.node.matrix);
    this.matLClav.decompose(this.lShoulderPos, this.lClavQuat, this.ikScale);
    this.lShoulderPos.setFromMatrixPosition(this.matLUpper);
    this.lClavInvQuat.copy(this.lClavQuat).invert();

    this.bipRClavicle.node.updateMatrix();
    this.matRClav.multiplyMatrices(this.matSpine2, this.bipRClavicle.node.matrix);
    this.bipRUpperArm.node.updateMatrix();
    this.matRUpper.multiplyMatrices(this.matRClav, this.bipRUpperArm.node.matrix);
    this.matRClav.decompose(this.rShoulderPos, this.rClavQuat, this.ikScale);
    this.rShoulderPos.setFromMatrixPosition(this.matRUpper);
    this.rClavInvQuat.copy(this.rClavQuat).invert();

    // Transform spine-space weapon hand targets into character (root) space
    r.pelvis.updateMatrix();
    r.spine.updateMatrix();
    r.weaponMount.updateMatrix();
    this.matVirtualSpine.multiplyMatrices(r.pelvis.matrix, r.spine.matrix);

    // Weapon backward direction in character space so wrists land slightly behind grip/handguard
    this.weaponBackChar
      .set(0, 0, -1)
      .applyQuaternion(r.weaponMount.quaternion)
      .applyQuaternion(
        this.scratchIdentityQuat.setFromRotationMatrix(this.matVirtualSpine)
      )
      .normalize();

    this.rTargetChar
      .copy(this.rightHandTargetSpine)
      .applyMatrix4(this.matVirtualSpine)
      .addScaledVector(this.weaponBackChar, 0.028);

    this.lTargetChar
      .copy(this.leftHandTargetSpine)
      .applyMatrix4(this.matVirtualSpine)
      .addScaledVector(this.weaponBackChar, 0.015);
    this.lTargetChar.y -= 0.015;

    this.solveBipArm(
      this.bipRUpperArm.node,
      this.bipRForearm.node,
      this.rClavInvQuat,
      this.rShoulderPos,
      this.rTargetChar,
      -1
    );

    this.solveBipArm(
      this.bipLUpperArm.node,
      this.bipLForearm.node,
      this.lClavInvQuat,
      this.lShoulderPos,
      this.lTargetChar,
      1
    );

    // Keep hands at bind roll so palms wrap naturally around grip and handguard
    this.bipRHand.node.quaternion.copy(this.bipRHand.bindLocalQuat);
    this.bipLHand.node.quaternion.copy(this.bipLHand.bindLocalQuat);
  }

  private solveBipArm(
    upperArm: THREE.Object3D,
    forearm: THREE.Object3D,
    clavInvQuat: THREE.Quaternion,
    shoulderPos: THREE.Vector3,
    targetPos: THREE.Vector3,
    side: -1 | 1
  ): void {
    this.ikTargetDir.subVectors(targetPos, shoulderPos);
    const rawDist = this.ikTargetDir.length();
    const maxReach = BIP_UPPER_ARM_LEN + BIP_FOREARM_LEN - 0.008;
    const dist = THREE.MathUtils.clamp(rawDist, 0.09, maxReach);

    if (rawDist > 1e-5) {
      this.ikTargetDir.multiplyScalar(1 / rawDist);
    } else {
      this.ikTargetDir.set(0, -1, 0);
    }

    const l1Sq = BIP_UPPER_ARM_LEN * BIP_UPPER_ARM_LEN;
    const l2Sq = BIP_FOREARM_LEN * BIP_FOREARM_LEN;
    const dSq = dist * dist;

    const cosAlpha = THREE.MathUtils.clamp(
      (l1Sq + dSq - l2Sq) / (2 * BIP_UPPER_ARM_LEN * dist),
      -1,
      1
    );
    const sinAlpha = Math.sqrt(Math.max(0, 1 - cosAlpha * cosAlpha));
    const cosGamma = THREE.MathUtils.clamp(
      (l1Sq + l2Sq - dSq) / (2 * BIP_UPPER_ARM_LEN * BIP_FOREARM_LEN),
      -1,
      1
    );
    const elbowBendRad = -(Math.PI - Math.acos(cosGamma));

    // Pole points outward (side=-1 Right, side=+1 Left), downward, and backward
    this.ikPole.set(side * 0.62, -0.52, -0.58).normalize();
    const poleDot = this.ikPole.dot(this.ikTargetDir);
    this.ikPoleProj
      .copy(this.ikPole)
      .addScaledVector(this.ikTargetDir, -poleDot);

    if (this.ikPoleProj.lengthSq() < 1e-6) {
      this.ikPoleProj.set(side, -0.5, 0);
      const d2 = this.ikPoleProj.dot(this.ikTargetDir);
      this.ikPoleProj.addScaledVector(this.ikTargetDir, -d2);
    }
    this.ikPoleProj.normalize();

    this.ikUpperDir
      .copy(this.ikTargetDir)
      .multiplyScalar(cosAlpha)
      .addScaledVector(this.ikPoleProj, sinAlpha)
      .normalize();

    this.ikElbowPos
      .copy(shoulderPos)
      .addScaledVector(this.ikUpperDir, BIP_UPPER_ARM_LEN);
    this.ikForearmDir
      .copy(shoulderPos)
      .addScaledVector(this.ikTargetDir, dist)
      .sub(this.ikElbowPos)
      .normalize();

    // Bip01 local bone frame: +X along bone toward child, -Y along forward elbow bend, +Z hinge
    this.ikBasisX.copy(this.ikUpperDir).normalize();
    const fDotX = this.ikForearmDir.dot(this.ikBasisX);
    this.ikForePerp
      .copy(this.ikForearmDir)
      .addScaledVector(this.ikBasisX, -fDotX);

    if (this.ikForePerp.lengthSq() < 1e-6) {
      this.ikForePerp.set(0, 0, 1);
      const zDotX = this.ikForePerp.dot(this.ikBasisX);
      this.ikForePerp.addScaledVector(this.ikBasisX, -zDotX);
    }
    this.ikForePerp.normalize();

    this.ikBasisY.copy(this.ikForePerp).negate();
    this.ikBasisZ.crossVectors(this.ikBasisX, this.ikBasisY).normalize();
    this.ikBasisY.crossVectors(this.ikBasisZ, this.ikBasisX).normalize();

    this.ikMat.makeBasis(this.ikBasisX, this.ikBasisY, this.ikBasisZ);
    this.ikDesiredQuat.setFromRotationMatrix(this.ikMat);

    upperArm.quaternion.copy(clavInvQuat).multiply(this.ikDesiredQuat);
    forearm.quaternion.setFromAxisAngle(Z_AXIS, elbowBendRad);
  }

  public dispose(): void {
    for (let i = 0; i < this.skeletons.length; i++) {
      this.asset.untrackSkeleton(this.skeletons[i]);
    }
    this.skeletons.length = 0;
  }
}
