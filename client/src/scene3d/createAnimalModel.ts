import * as THREE from 'three';
import type { Card } from '@xidach/shared';
import { createBeveledCardGeometry, type MaterialFactory } from './materialFactory';

export interface RevolverRig {
  readonly group: THREE.Group;
  readonly cylinder: THREE.Group;
  readonly muzzleAnchor: THREE.Object3D;
}

export interface AnimalRig {
  readonly characterId: string;
  readonly root: THREE.Group;
  readonly torsoGroup: THREE.Group;
  readonly headGroup: THREE.Group;
  readonly leftEarPivot: THREE.Group;
  readonly rightEarPivot: THREE.Group;
  readonly baseLeftEarZ: number;
  readonly baseRightEarZ: number;
  readonly normalEyesGroup: THREE.Group;
  readonly eyelidsGroup: THREE.Group;
  readonly eyebrowsGroup: THREE.Group;
  readonly leftBrow: THREE.Mesh;
  readonly rightBrow: THREE.Mesh;
  readonly koEyesGroup: THREE.Group;
  readonly koStarsGroup: THREE.Group;
  readonly handCardsGroup: THREE.Group;
  readonly cardShadowMesh: THREE.Mesh;
  readonly revolverArmGroup: THREE.Group;
  readonly revolver: RevolverRig;
  readonly nameplateAnchor: THREE.Object3D;
  lastCardSignature: string;
  // Animation state
  currentHeadYaw: number;
  currentHeadPitch: number;
  currentHeadRoll: number;
  currentTorsoPitch: number;
  currentArmRaise: number;
  currentBrowAngle: number;
  blinkTimer: number;
  isBlinking: boolean;
  emoteBounce: number;
  seedOffset: number;
  dispose: () => void;
}

interface AnimalPalette {
  readonly body: number;
  readonly head: number;
  readonly snout: number;
  readonly accent: number;
  readonly earInner: number;
  readonly shirt: number;
}

const ANIMAL_PALETTES: Readonly<Record<string, AnimalPalette>> = {
  'meo-muop': {
    body: 0xfb923c,
    head: 0xfdba74,
    snout: 0xffedd5,
    accent: 0x9a3412,
    earInner: 0xfda4af,
    shirt: 0x7c2d12
  },
  'cun-vang': {
    body: 0xeab308,
    head: 0xfde047,
    snout: 0xfef9c3,
    accent: 0x92400e,
    earInner: 0xb45309,
    shirt: 0x1d4ed8
  },
  'vit-bau': {
    body: 0xf8fafc,
    head: 0xffffff,
    snout: 0xfb923c,
    accent: 0x0284c7,
    earInner: 0xfde047,
    shirt: 0x0369a1
  },
  'gau-map': {
    body: 0x854d0e,
    head: 0xa16207,
    snout: 0xfef3c7,
    accent: 0x451a03,
    earInner: 0xfcd34d,
    shirt: 0x6b21a8
  },
  'tho-bong': {
    body: 0xf8fafc,
    head: 0xffffff,
    snout: 0xfce7f3,
    accent: 0xdb2777,
    earInner: 0xf9a8d4,
    shirt: 0x9d174d
  },
  'heo-u': {
    body: 0xfda4af,
    head: 0xfecdd3,
    snout: 0xfb7185,
    accent: 0x9f1239,
    earInner: 0xf43f5e,
    shirt: 0x166534
  },
  'cao-do': {
    body: 0xea580c,
    head: 0xf97316,
    snout: 0xfff7ed,
    accent: 0x431407,
    earInner: 0xfff7ed,
    shirt: 0x1e3a8a
  },
  'ech-xanh': {
    body: 0x22c55e,
    head: 0x4ade80,
    snout: 0xbbf7d0,
    accent: 0x14532d,
    earInner: 0x86efac,
    shirt: 0x0f766e
  },
  'ga-con': {
    body: 0xfacc15,
    head: 0xfde047,
    snout: 0xf97316,
    accent: 0xca8a04,
    earInner: 0xfb923c,
    shirt: 0xb91c1c
  },
  'chim-canh-cut': {
    body: 0x1e3a8a,
    head: 0x1e40af,
    snout: 0xf59e0b,
    accent: 0x0f172a,
    earInner: 0xf8fafc,
    shirt: 0xfacc15
  }
};

function createRoundedBoxGeo(w: number, h: number, d: number, segs = 2): THREE.BufferGeometry {
  const geo = new THREE.BoxGeometry(w, h, d, segs, segs, segs);
  const pos = geo.getAttribute('position') as THREE.BufferAttribute;
  const r = Math.min(w, h, d) * 0.22;
  const hw = w / 2 - r;
  const hh = h / 2 - r;
  const hd = d / 2 - r;
  const v = new THREE.Vector3();
  const c = new THREE.Vector3();

  for (let i = 0; i < pos.count; i += 1) {
    v.fromBufferAttribute(pos, i);
    c.set(
      Math.max(-hw, Math.min(hw, v.x)),
      Math.max(-hh, Math.min(hh, v.y)),
      Math.max(-hd, Math.min(hd, v.z))
    );
    v.sub(c);
    const len = v.length();
    if (len > 0.0001) {
      v.multiplyScalar(r / len).add(c);
      pos.setXYZ(i, v.x, v.y, v.z);
    }
  }
  geo.computeVertexNormals();
  return geo;
}

class AnimalGeometryPool {
  readonly stoolTop = new THREE.CylinderGeometry(0.46, 0.43, 0.1, 24);
  readonly stoolRim = new THREE.TorusGeometry(0.445, 0.032, 10, 28);
  readonly stoolLeg = new THREE.CylinderGeometry(0.046, 0.036, 0.38, 10);
  readonly backrest = createRoundedBoxGeo(0.76, 0.44, 0.09, 2);
  readonly contactShadow = new THREE.CircleGeometry(0.68, 24);
  readonly cardShadow = new THREE.PlaneGeometry(0.95, 0.62);

  readonly torso = new THREE.CapsuleGeometry(0.36, 0.48, 12, 22);
  readonly scarf = new THREE.TorusGeometry(0.295, 0.072, 12, 26);
  readonly arm = new THREE.CapsuleGeometry(0.115, 0.36, 10, 14);
  readonly head = new THREE.SphereGeometry(0.47, 28, 22);

  readonly eye = new THREE.SphereGeometry(0.078, 16, 16);
  readonly shineBig = new THREE.SphereGeometry(0.027, 10, 10);
  readonly shineSmall = new THREE.SphereGeometry(0.013, 8, 8);
  readonly lid = new THREE.SphereGeometry(0.084, 14, 10);
  readonly brow = createRoundedBoxGeo(0.135, 0.032, 0.034, 2);
  readonly koBar = createRoundedBoxGeo(0.155, 0.036, 0.034, 1);
  readonly koStar = new THREE.OctahedronGeometry(0.095, 0);
  readonly cheek = new THREE.SphereGeometry(0.095, 14, 10);

  readonly snoutRound = new THREE.SphereGeometry(0.18, 18, 14);
  readonly nose = new THREE.SphereGeometry(0.06, 14, 12);
  readonly smile = new THREE.TorusGeometry(0.065, 0.013, 8, 14, Math.PI);
  readonly beak = new THREE.ConeGeometry(0.15, 0.3, 14);
  readonly pigSnout = new THREE.CylinderGeometry(0.16, 0.17, 0.13, 20);
  readonly nostril = new THREE.SphereGeometry(0.034, 8, 8);

  // Ear & accessory shared geos
  readonly rabbitEarOuter = new THREE.CapsuleGeometry(0.11, 0.46, 8, 16);
  readonly rabbitEarInner = new THREE.CapsuleGeometry(0.055, 0.32, 6, 12);
  readonly dogEar = new THREE.CapsuleGeometry(0.135, 0.36, 8, 14);
  readonly bearEarOuter = new THREE.SphereGeometry(0.19, 16, 14);
  readonly bearEarInner = new THREE.SphereGeometry(0.102, 12, 10);
  readonly glassesRim = new THREE.TorusGeometry(0.112, 0.019, 10, 24);
  readonly glassesBridge = new THREE.BoxGeometry(0.16, 0.02, 0.02);
  readonly frogBump = new THREE.SphereGeometry(0.18, 16, 14);
  readonly nonLaHat = new THREE.ConeGeometry(0.56, 0.3, 28);
  readonly nonLaBand = new THREE.TorusGeometry(0.55, 0.02, 8, 32);
  readonly chickTuft = new THREE.ConeGeometry(0.075, 0.24, 10);
  readonly penguinPatch = new THREE.SphereGeometry(0.38, 20, 16);
  readonly pointyEarOuter = new THREE.ConeGeometry(0.18, 0.36, 14);
  readonly pointyEarInner = new THREE.ConeGeometry(0.095, 0.22, 10);
  readonly tabbyStripe = createRoundedBoxGeo(0.038, 0.16, 0.05, 1);
  readonly foxCheekTuft = new THREE.ConeGeometry(0.11, 0.24, 8);

  // Beveled cartoon revolver geometries
  readonly revGrip = createRoundedBoxGeo(0.115, 0.31, 0.105, 2);
  readonly revFrame = createRoundedBoxGeo(0.135, 0.165, 0.29, 2);
  readonly revCylBody = new THREE.CylinderGeometry(0.096, 0.096, 0.18, 22);
  readonly revHole = new THREE.CylinderGeometry(0.022, 0.022, 0.19, 10);
  readonly revBarrel = new THREE.CylinderGeometry(0.044, 0.052, 0.52, 18);
  readonly revTopRib = createRoundedBoxGeo(0.034, 0.026, 0.44, 1);
  readonly revMuzzleRing = new THREE.TorusGeometry(0.047, 0.013, 10, 20);
  readonly revSight = createRoundedBoxGeo(0.026, 0.05, 0.048, 1);
  readonly revHammer = createRoundedBoxGeo(0.044, 0.105, 0.078, 1);
  readonly revGuard = new THREE.TorusGeometry(0.068, 0.014, 8, 16, Math.PI * 1.1);

  readonly beveledCard = createBeveledCardGeometry(0.38, 0.52, 0.011);

  dispose(): void {
    const all: THREE.BufferGeometry[] = [
      this.stoolTop,
      this.stoolRim,
      this.stoolLeg,
      this.backrest,
      this.contactShadow,
      this.cardShadow,
      this.torso,
      this.scarf,
      this.arm,
      this.head,
      this.eye,
      this.shineBig,
      this.shineSmall,
      this.lid,
      this.brow,
      this.koBar,
      this.koStar,
      this.cheek,
      this.snoutRound,
      this.nose,
      this.smile,
      this.beak,
      this.pigSnout,
      this.nostril,
      this.rabbitEarOuter,
      this.rabbitEarInner,
      this.dogEar,
      this.bearEarOuter,
      this.bearEarInner,
      this.glassesRim,
      this.glassesBridge,
      this.frogBump,
      this.nonLaHat,
      this.nonLaBand,
      this.chickTuft,
      this.penguinPatch,
      this.pointyEarOuter,
      this.pointyEarInner,
      this.tabbyStripe,
      this.foxCheekTuft,
      this.revGrip,
      this.revFrame,
      this.revCylBody,
      this.revHole,
      this.revBarrel,
      this.revTopRib,
      this.revMuzzleRing,
      this.revSight,
      this.revHammer,
      this.revGuard,
      this.beveledCard
    ];
    for (const geo of all) {
      geo.dispose();
    }
  }
}

let poolInstance: AnimalGeometryPool | null = null;

function getPool(): AnimalGeometryPool {
  if (!poolInstance) {
    poolInstance = new AnimalGeometryPool();
  }
  return poolInstance;
}

export function disposeAnimalGeometryPool(): void {
  if (poolInstance) {
    poolInstance.dispose();
    poolInstance = null;
  }
}

export function createStylizedRevolver3D(materials: MaterialFactory): RevolverRig {
  const pool = getPool();
  const group = new THREE.Group();

  const grip = new THREE.Mesh(pool.revGrip, materials.revolverGripMaterial);
  grip.position.set(0, -0.14, 0.155);
  grip.rotation.x = 0.38;
  grip.castShadow = true;
  group.add(grip);

  const guard = new THREE.Mesh(pool.revGuard, materials.revolverBrassMaterial);
  guard.position.set(0, -0.05, 0.04);
  guard.rotation.y = Math.PI / 2;
  guard.rotation.z = Math.PI;
  group.add(guard);

  const frame = new THREE.Mesh(pool.revFrame, materials.revolverSteelMaterial);
  frame.position.set(0, 0.02, 0.0);
  frame.castShadow = true;
  group.add(frame);

  // Rotating 6-chamber brass cylinder
  const cylinder = new THREE.Group();
  cylinder.position.set(0, 0.046, -0.02);
  const cylBody = new THREE.Mesh(pool.revCylBody, materials.revolverBrassMaterial);
  cylBody.rotation.x = Math.PI / 2;
  cylBody.castShadow = true;
  cylinder.add(cylBody);
  for (let i = 0; i < 6; i += 1) {
    const angle = (i * Math.PI * 2) / 6;
    const hole = new THREE.Mesh(pool.revHole, materials.revolverDarkMaterial);
    hole.rotation.x = Math.PI / 2;
    hole.position.set(Math.cos(angle) * 0.057, Math.sin(angle) * 0.057, 0);
    cylinder.add(hole);
  }
  group.add(cylinder);

  // Barrel & decorative top rib pointing toward -Z
  const barrel = new THREE.Mesh(pool.revBarrel, materials.revolverSteelMaterial);
  barrel.rotation.x = Math.PI / 2;
  barrel.position.set(0, 0.068, -0.33);
  barrel.castShadow = true;
  group.add(barrel);

  const topRib = new THREE.Mesh(pool.revTopRib, materials.revolverBrassMaterial);
  topRib.position.set(0, 0.112, -0.32);
  group.add(topRib);

  const muzzleRing = new THREE.Mesh(pool.revMuzzleRing, materials.revolverBrassMaterial);
  muzzleRing.position.set(0, 0.068, -0.585);
  group.add(muzzleRing);

  const sight = new THREE.Mesh(pool.revSight, materials.revolverBrassMaterial);
  sight.position.set(0, 0.128, -0.53);
  group.add(sight);

  const hammer = new THREE.Mesh(pool.revHammer, materials.revolverBrassMaterial);
  hammer.position.set(0, 0.118, 0.12);
  hammer.rotation.x = -0.48;
  group.add(hammer);

  const muzzleAnchor = new THREE.Object3D();
  muzzleAnchor.position.set(0, 0.068, -0.61);
  group.add(muzzleAnchor);

  return { group, cylinder, muzzleAnchor };
}

interface EarBuildResult {
  leftEarPivot: THREE.Group;
  rightEarPivot: THREE.Group;
  baseLeftEarZ: number;
  baseRightEarZ: number;
}

function addEarsAndAccessories(
  headGroup: THREE.Group,
  characterId: string,
  p: AnimalPalette,
  materials: MaterialFactory
): EarBuildResult {
  const pool = getPool();
  const outerMat = materials.getChibiMaterial(p.body, { roughness: 0.62 });
  const innerMat = materials.getChibiMaterial(p.earInner, { roughness: 0.7, sheen: 0.2 });

  const leftEarPivot = new THREE.Group();
  const rightEarPivot = new THREE.Group();
  let baseLeftEarZ = 0;
  let baseRightEarZ = 0;

  switch (characterId) {
    case 'tho-bong': {
      baseLeftEarZ = 0.14;
      baseRightEarZ = -0.14;
      leftEarPivot.position.set(-0.23, 0.42, -0.02);
      rightEarPivot.position.set(0.23, 0.42, -0.02);
      leftEarPivot.rotation.z = baseLeftEarZ;
      rightEarPivot.rotation.z = baseRightEarZ;

      for (const pivot of [leftEarPivot, rightEarPivot]) {
        const ear = new THREE.Mesh(pool.rabbitEarOuter, outerMat);
        ear.position.set(0, 0.26, 0);
        ear.castShadow = true;
        pivot.add(ear);
        const inner = new THREE.Mesh(pool.rabbitEarInner, innerMat);
        inner.position.set(0, 0.25, 0.078);
        pivot.add(inner);
      }
      headGroup.add(leftEarPivot, rightEarPivot);
      break;
    }
    case 'cun-vang': {
      const earMat = materials.getChibiMaterial(p.accent, { roughness: 0.68 });
      baseLeftEarZ = -0.34;
      baseRightEarZ = 0.34;
      leftEarPivot.position.set(-0.42, 0.24, 0.02);
      rightEarPivot.position.set(0.42, 0.24, 0.02);
      leftEarPivot.rotation.z = baseLeftEarZ;
      rightEarPivot.rotation.z = baseRightEarZ;
      for (const pivot of [leftEarPivot, rightEarPivot]) {
        const ear = new THREE.Mesh(pool.dogEar, earMat);
        ear.position.set(0, -0.18, 0);
        ear.castShadow = true;
        pivot.add(ear);
      }
      headGroup.add(leftEarPivot, rightEarPivot);
      break;
    }
    case 'gau-map': {
      leftEarPivot.position.set(-0.36, 0.4, -0.02);
      rightEarPivot.position.set(0.36, 0.4, -0.02);
      for (const pivot of [leftEarPivot, rightEarPivot]) {
        const ear = new THREE.Mesh(pool.bearEarOuter, outerMat);
        ear.castShadow = true;
        pivot.add(ear);
        const inner = new THREE.Mesh(pool.bearEarInner, innerMat);
        inner.position.set(0, 0, 0.13);
        pivot.add(inner);
      }
      headGroup.add(leftEarPivot, rightEarPivot);

      // Cute polished gold round glasses
      for (const side of [-1, 1]) {
        const rim = new THREE.Mesh(pool.glassesRim, materials.revolverBrassMaterial);
        rim.position.set(side * 0.195, 0.22, 0.44);
        headGroup.add(rim);
      }
      const bridge = new THREE.Mesh(pool.glassesBridge, materials.revolverBrassMaterial);
      bridge.position.set(0, 0.22, 0.45);
      headGroup.add(bridge);
      break;
    }
    case 'ech-xanh': {
      const bumpMat = materials.getChibiMaterial(p.head, { roughness: 0.54 });
      for (const side of [-1, 1]) {
        const bump = new THREE.Mesh(pool.frogBump, bumpMat);
        bump.position.set(side * 0.24, 0.4, 0.16);
        headGroup.add(bump);
      }
      break;
    }
    case 'vit-bau': {
      // Iconic mini Vietnamese Nón Lá hat
      const hatMat = materials.getChibiMaterial(0xf5d79c, { roughness: 0.82, sheen: 0.18 });
      const bandMat = materials.getChibiMaterial(0xb45309, { roughness: 0.72, sheen: 0.12 });
      const hat = new THREE.Mesh(pool.nonLaHat, hatMat);
      hat.position.set(0, 0.62, -0.02);
      hat.rotation.x = -0.14;
      hat.castShadow = true;
      headGroup.add(hat);
      const band = new THREE.Mesh(pool.nonLaBand, bandMat);
      band.position.set(0, 0.48, 0);
      band.rotation.x = Math.PI / 2 - 0.14;
      headGroup.add(band);
      break;
    }
    case 'ga-con': {
      const tuftMat = materials.getChibiMaterial(0xfacc15, { roughness: 0.58 });
      leftEarPivot.position.set(0, 0.46, 0.02);
      for (let i = -1; i <= 1; i += 1) {
        const tuft = new THREE.Mesh(pool.chickTuft, tuftMat);
        tuft.position.set(i * 0.095, 0.08, 0);
        tuft.rotation.z = i * -0.25;
        leftEarPivot.add(tuft);
      }
      headGroup.add(leftEarPivot);
      break;
    }
    case 'chim-canh-cut': {
      const faceMat = materials.getChibiMaterial(0xf8fafc, { roughness: 0.6 });
      const facePatch = new THREE.Mesh(pool.penguinPatch, faceMat);
      facePatch.position.set(0, -0.04, 0.18);
      facePatch.scale.set(1.02, 0.92, 0.65);
      headGroup.add(facePatch);
      break;
    }
    default: {
      baseLeftEarZ = 0.35;
      baseRightEarZ = -0.35;
      leftEarPivot.position.set(-0.29, 0.38, 0);
      rightEarPivot.position.set(0.29, 0.38, 0);
      leftEarPivot.rotation.z = baseLeftEarZ;
      rightEarPivot.rotation.z = baseRightEarZ;

      for (const pivot of [leftEarPivot, rightEarPivot]) {
        const ear = new THREE.Mesh(pool.pointyEarOuter, outerMat);
        ear.position.set(0, 0.1, 0);
        ear.castShadow = true;
        pivot.add(ear);
        const inner = new THREE.Mesh(pool.pointyEarInner, innerMat);
        inner.position.set(0, 0.09, 0.085);
        pivot.add(inner);
      }
      headGroup.add(leftEarPivot, rightEarPivot);

      if (characterId === 'meo-muop') {
        const stripeMat = materials.getChibiMaterial(0x9a3412, { roughness: 0.72, sheen: 0.1 });
        for (const ox of [-0.09, 0, 0.09]) {
          const stripe = new THREE.Mesh(pool.tabbyStripe, stripeMat);
          stripe.position.set(ox, 0.42, 0.36);
          stripe.rotation.x = -0.5;
          headGroup.add(stripe);
        }
      }
      if (characterId === 'cao-do') {
        const tuftMat = materials.getChibiMaterial(0xfff7ed, { roughness: 0.72 });
        for (const side of [-1, 1]) {
          const cheekTuft = new THREE.Mesh(pool.foxCheekTuft, tuftMat);
          cheekTuft.position.set(side * 0.46, 0.02, 0.16);
          cheekTuft.rotation.z = side * -1.1;
          headGroup.add(cheekTuft);
        }
      }
      break;
    }
  }

  return { leftEarPivot, rightEarPivot, baseLeftEarZ, baseRightEarZ };
}

export function createAnimalModel(
  characterId: string,
  materials: MaterialFactory,
  seedIndex = 0
): AnimalRig {
  const pool = getPool();
  const p = ANIMAL_PALETTES[characterId] ?? ANIMAL_PALETTES['meo-muop']!;
  const root = new THREE.Group();

  // Soft floor contact shadow disc beneath stool
  const floorShadow = new THREE.Mesh(pool.contactShadow, materials.contactShadowMaterial);
  floorShadow.rotation.x = -Math.PI / 2;
  floorShadow.position.y = 0.012;
  floorShadow.scale.setScalar(1.15);
  floorShadow.userData['skipGtao'] = true;
  root.add(floorShadow);

  // Cozy wooden tavern stool with beveled rim, 4 legs & curved backrest
  const stoolTop = new THREE.Mesh(pool.stoolTop, materials.woodStoolMaterial);
  stoolTop.position.set(0, 0.36, 0);
  stoolTop.castShadow = true;
  stoolTop.receiveShadow = true;
  root.add(stoolTop);

  const stoolRim = new THREE.Mesh(pool.stoolRim, materials.woodDarkMaterial);
  stoolRim.rotation.x = Math.PI / 2;
  stoolRim.position.set(0, 0.39, 0);
  root.add(stoolRim);

  for (const [lx, lz] of [
    [-0.26, -0.24],
    [0.26, -0.24],
    [-0.26, 0.24],
    [0.26, 0.24]
  ] as const) {
    const leg = new THREE.Mesh(pool.stoolLeg, materials.woodDarkMaterial);
    leg.position.set(lx, 0.18, lz);
    leg.rotation.z = lx > 0 ? 0.09 : -0.09;
    leg.rotation.x = lz > 0 ? -0.09 : 0.09;
    root.add(leg);
  }

  const backrest = new THREE.Mesh(pool.backrest, materials.woodStoolMaterial);
  backrest.position.set(0, 0.85, -0.44);
  backrest.castShadow = true;
  root.add(backrest);

  const torsoGroup = new THREE.Group();
  torsoGroup.position.set(0, 0.46, 0);
  torsoGroup.scale.setScalar(1.16);
  root.add(torsoGroup);

  const torso = new THREE.Mesh(
    pool.torso,
    materials.getChibiMaterial(p.shirt, { roughness: 0.72, sheen: 0.28 })
  );
  torso.position.set(0, 0.44, 0);
  torso.castShadow = true;
  torsoGroup.add(torso);

  const scarf = new THREE.Mesh(
    pool.scarf,
    materials.getChibiMaterial(characterId === 'chim-canh-cut' ? 0xfacc15 : p.accent, {
      roughness: 0.66,
      sheen: 0.4
    })
  );
  scarf.rotation.x = Math.PI / 2;
  scarf.position.set(0, 0.79, 0.02);
  torsoGroup.add(scarf);

  const armMat = materials.getChibiMaterial(p.body, { roughness: 0.6 });
  const leftArm = new THREE.Mesh(pool.arm, armMat);
  leftArm.position.set(-0.43, 0.48, 0.25);
  leftArm.rotation.x = -1.05;
  leftArm.rotation.z = 0.28;
  leftArm.castShadow = true;
  torsoGroup.add(leftArm);

  const revolverArmGroup = new THREE.Group();
  revolverArmGroup.position.set(0.43, 0.6, 0.16);
  const rightArm = new THREE.Mesh(pool.arm, armMat);
  rightArm.position.set(0, -0.05, 0.22);
  rightArm.rotation.x = -1.3;
  rightArm.castShadow = true;
  revolverArmGroup.add(rightArm);

  const revolver = createStylizedRevolver3D(materials);
  revolver.group.scale.setScalar(0.92);
  revolver.group.position.set(-0.02, 0.06, 0.44);
  revolver.group.rotation.set(0.2, Math.PI / 2, 0);
  revolverArmGroup.add(revolver.group);
  revolverArmGroup.visible = false;
  torsoGroup.add(revolverArmGroup);

  // Articulated head pivot
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 0.89, 0.04);
  torsoGroup.add(headGroup);

  const headMat = materials.getChibiMaterial(p.head, { roughness: 0.56, sheen: 0.36 });
  const headMesh = new THREE.Mesh(pool.head, headMat);
  headMesh.position.set(0, 0.18, 0);
  headMesh.scale.set(1.06, 0.96, 1.0);
  headMesh.castShadow = true;
  headGroup.add(headMesh);

  const ears = addEarsAndAccessories(headGroup, characterId, p, materials);

  // Snout / Beak
  if (characterId === 'vit-bau' || characterId === 'ga-con' || characterId === 'chim-canh-cut') {
    const beak = new THREE.Mesh(
      pool.beak,
      materials.getChibiMaterial(p.snout, { roughness: 0.46, sheen: 0.22 })
    );
    beak.rotation.x = Math.PI / 2;
    beak.position.set(0, 0.07, 0.51);
    headGroup.add(beak);
  } else if (characterId === 'heo-u') {
    const snout = new THREE.Mesh(
      pool.pigSnout,
      materials.getChibiMaterial(p.snout, { roughness: 0.58 })
    );
    snout.rotation.x = Math.PI / 2;
    snout.position.set(0, 0.08, 0.46);
    headGroup.add(snout);
    const nostrilMat = materials.getChibiMaterial(p.accent, { roughness: 0.65, useGradient: false });
    for (const s of [-1, 1]) {
      const nostril = new THREE.Mesh(pool.nostril, nostrilMat);
      nostril.position.set(s * 0.06, 0.08, 0.52);
      headGroup.add(nostril);
    }
  } else {
    const snout = new THREE.Mesh(
      pool.snoutRound,
      materials.getChibiMaterial(p.snout, { roughness: 0.64 })
    );
    snout.scale.set(1.2, 0.78, 0.85);
    snout.position.set(0, 0.06, 0.4);
    headGroup.add(snout);
    const nose = new THREE.Mesh(pool.nose, materials.glossyEyeMaterial);
    nose.position.set(0, 0.115, 0.53);
    headGroup.add(nose);
    const smile = new THREE.Mesh(
      pool.smile,
      materials.getChibiMaterial(0x292524, { roughness: 0.55, sheen: 0, useGradient: false })
    );
    smile.position.set(0, 0.035, 0.52);
    smile.rotation.z = Math.PI;
    headGroup.add(smile);
  }

  // Rosy cheeks
  for (const side of [-1, 1]) {
    const cheek = new THREE.Mesh(pool.cheek, materials.cheekMaterial);
    cheek.scale.set(1.25, 0.72, 0.42);
    cheek.position.set(side * 0.29, 0.07, 0.39);
    headGroup.add(cheek);
  }

  // Expressive glossy clearcoat eyes + dual catchlights
  const eyeY = characterId === 'ech-xanh' ? 0.4 : 0.23;
  const eyeZ = characterId === 'ech-xanh' ? 0.33 : 0.42;
  const normalEyesGroup = new THREE.Group();
  for (const side of [-1, 1]) {
    const eye = new THREE.Mesh(pool.eye, materials.glossyEyeMaterial);
    eye.position.set(side * 0.195, eyeY, eyeZ);
    normalEyesGroup.add(eye);
    const shineBig = new THREE.Mesh(pool.shineBig, materials.catchlightMaterial);
    shineBig.position.set(side * 0.195 + 0.025, eyeY + 0.028, eyeZ + 0.062);
    normalEyesGroup.add(shineBig);
    const shineSmall = new THREE.Mesh(pool.shineSmall, materials.catchlightMaterial);
    shineSmall.position.set(side * 0.195 - 0.022, eyeY - 0.022, eyeZ + 0.066);
    normalEyesGroup.add(shineSmall);
  }
  headGroup.add(normalEyesGroup);

  // Eyelids for periodic natural blinking
  const eyelidsGroup = new THREE.Group();
  const lidMat = materials.getChibiMaterial(p.head, { roughness: 0.62 });
  for (const side of [-1, 1]) {
    const lid = new THREE.Mesh(pool.lid, lidMat);
    lid.scale.set(1.12, 0.35, 1.0);
    lid.position.set(side * 0.195, eyeY, eyeZ + 0.015);
    eyelidsGroup.add(lid);
  }
  eyelidsGroup.visible = false;
  headGroup.add(eyelidsGroup);

  // Expressive rounded eyebrows
  const eyebrowsGroup = new THREE.Group();
  const browMat = materials.getChibiMaterial(0x292524, {
    roughness: 0.68,
    sheen: 0.05,
    useGradient: false
  });
  const leftBrow = new THREE.Mesh(pool.brow, browMat);
  leftBrow.position.set(-0.195, eyeY + 0.128, eyeZ + 0.042);
  const rightBrow = new THREE.Mesh(pool.brow, browMat);
  rightBrow.position.set(0.195, eyeY + 0.128, eyeZ + 0.042);
  eyebrowsGroup.add(leftBrow, rightBrow);
  headGroup.add(eyebrowsGroup);

  // Cartoon KO dizzy X eyes
  const koEyesGroup = new THREE.Group();
  for (const side of [-1, 1]) {
    for (const rot of [Math.PI / 4, -Math.PI / 4]) {
      const bar = new THREE.Mesh(pool.koBar, browMat);
      bar.position.set(side * 0.195, eyeY, eyeZ + 0.05);
      bar.rotation.z = rot;
      koEyesGroup.add(bar);
    }
  }
  koEyesGroup.visible = false;
  headGroup.add(koEyesGroup);

  // Orbiting glowing golden stars when KO'd (bloom picks up emissive > 1)
  const koStarsGroup = new THREE.Group();
  koStarsGroup.position.set(0, 0.72, 0);
  for (let i = 0; i < 3; i += 1) {
    const angle = (i * Math.PI * 2) / 3;
    const star = new THREE.Mesh(pool.koStar, materials.koStarMaterial);
    star.position.set(Math.cos(angle) * 0.36, 0, Math.sin(angle) * 0.36);
    koStarsGroup.add(star);
  }
  koStarsGroup.visible = false;
  headGroup.add(koStarsGroup);

  // Soft contact shadow directly under the player's card fan on the felt
  const cardShadowMesh = new THREE.Mesh(pool.cardShadow, materials.contactShadowMaterial);
  cardShadowMesh.rotation.x = -Math.PI / 2;
  cardShadowMesh.position.set(0, 1.052, 0.88);
  cardShadowMesh.visible = false;
  cardShadowMesh.userData['skipGtao'] = true;
  root.add(cardShadowMesh);

  // Readable 3D beveled playing cards right on the table edge in front of the animal
  const handCardsGroup = new THREE.Group();
  handCardsGroup.position.set(0, 1.09, 0.88);
  root.add(handCardsGroup);

  // Nameplate anchor slightly higher for 1.16x scaled animals
  const nameplateAnchor = new THREE.Object3D();
  nameplateAnchor.position.set(0, 2.58, 0);
  root.add(nameplateAnchor);

  return {
    characterId,
    root,
    torsoGroup,
    headGroup,
    leftEarPivot: ears.leftEarPivot,
    rightEarPivot: ears.rightEarPivot,
    baseLeftEarZ: ears.baseLeftEarZ,
    baseRightEarZ: ears.baseRightEarZ,
    normalEyesGroup,
    eyelidsGroup,
    eyebrowsGroup,
    leftBrow,
    rightBrow,
    koEyesGroup,
    koStarsGroup,
    handCardsGroup,
    cardShadowMesh,
    revolverArmGroup,
    revolver,
    nameplateAnchor,
    lastCardSignature: '',
    currentHeadYaw: 0,
    currentHeadPitch: 0,
    currentHeadRoll: 0,
    currentTorsoPitch: 0,
    currentArmRaise: 0,
    currentBrowAngle: 0,
    blinkTimer: 1.8 + Math.random() * 2.5,
    isBlinking: false,
    emoteBounce: 0,
    seedOffset: seedIndex * 1.37,
    dispose: () => {
      handCardsGroup.clear();
      root.clear();
    }
  };
}

export function updateRigCards(
  rig: AnimalRig,
  hand: readonly (Card | null)[],
  cardsRevealed: boolean,
  materials: MaterialFactory
): void {
  const sig =
    hand.map((c) => (c ? `${c.rank}${c.suit}` : 'X')).join(',') + (cardsRevealed ? '|R' : '|H');
  if (sig === rig.lastCardSignature) return;
  rig.lastCardSignature = sig;

  rig.handCardsGroup.clear();

  const count = hand.length;
  rig.cardShadowMesh.visible = count > 0;
  if (count === 0) return;

  const pool = getPool();
  const spread = count <= 3 ? 0.28 : 0.22;
  rig.cardShadowMesh.scale.set(0.62 + count * 0.2, 0.9, 1);

  for (let i = 0; i < count; i += 1) {
    const card = hand[i] ?? null;
    const isFaceUp = card !== null;
    const frontMat = isFaceUp ? materials.getCardFaceMaterial(card) : materials.cardBackMaterial;

    // Beveled card geometry groups: 0 = bright paper bevel/edge, 1 = front (+Z), 2 = back (-Z)
    const mesh = new THREE.Mesh(pool.beveledCard, [
      materials.cardEdgeMaterial,
      frontMat,
      materials.cardBackMaterial
    ]);
    const offset = i - (count - 1) / 2;
    mesh.position.set(
      offset * spread,
      isFaceUp ? 0.21 + i * 0.008 : 0.02 + i * 0.008,
      isFaceUp ? 0.05 : 0
    );
    if (isFaceUp) {
      mesh.rotation.x = -0.46;
      mesh.rotation.z = -offset * 0.1;
    } else {
      mesh.rotation.x = -Math.PI / 2;
      mesh.rotation.z = -offset * 0.09;
    }
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    rig.handCardsGroup.add(mesh);
  }
}
