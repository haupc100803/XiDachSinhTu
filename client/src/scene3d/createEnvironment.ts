import * as THREE from 'three';
import { createStylizedRevolver3D, type RevolverRig } from './createAnimalModel';
import type { MaterialFactory } from './materialFactory';
import type { QualitySettings } from './renderQuality';

export interface DustMoteSeed {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly phase: number;
  readonly speed: number;
  readonly scale: number;
}

export interface EnvironmentRig {
  readonly group: THREE.Group;
  readonly lanterns: readonly THREE.Group[];
  readonly volumetricCones: readonly THREE.Mesh[];
  readonly lanternPointLights: readonly THREE.PointLight[];
  readonly lanternHalos: readonly THREE.Sprite[];
  readonly dustMotesMesh: THREE.InstancedMesh;
  readonly dustMoteSeeds: readonly DustMoteSeed[];
  readonly tableFelt: THREE.Mesh;
  readonly woodRim: THREE.Mesh;
  readonly deckGroup: THREE.Group;
  readonly ambientLight: THREE.AmbientLight;
  readonly hemiLight: THREE.HemisphereLight;
  readonly fillLight: THREE.DirectionalLight;
  readonly rimLight: THREE.DirectionalLight;
  readonly penaltySpotlight: THREE.SpotLight;
  readonly spotTarget: THREE.Object3D;
  readonly tableRadius: number;
  readonly seatRadius: number;
  readonly fpRevolver: RevolverRig;
  readonly fpRevolverGroup: THREE.Group;
  readonly dispose: () => void;
}

function createLanternSilkGeometry(): THREE.LatheGeometry {
  const points: THREE.Vector2[] = [];
  const segs = 12;
  for (let i = 0; i <= segs; i += 1) {
    const t = i / segs; // 0 (bottom) .. 1 (top)
    const y = (t - 0.5) * 0.72;
    const radius = 0.08 + Math.sin(t * Math.PI) * 0.255;
    points.push(new THREE.Vector2(radius, y));
  }
  return new THREE.LatheGeometry(points, 18);
}

export function applyEnvironmentQuality(env: EnvironmentRig, quality: QualitySettings): void {
  // Update shadow map size cleanly (dispose previous RT texture when resizing)
  if (env.fillLight.shadow.mapSize.x !== quality.shadowMapSize) {
    env.fillLight.shadow.mapSize.set(quality.shadowMapSize, quality.shadowMapSize);
    if (env.fillLight.shadow.map) {
      env.fillLight.shadow.map.dispose();
      env.fillLight.shadow.map = null;
    }
  }

  // Lantern point lights (2 on Low, 4 on Medium/High/Cinematic)
  for (let i = 0; i < env.lanternPointLights.length; i += 1) {
    env.lanternPointLights[i]!.visible = i < quality.lanternLightCount;
  }

  // Volumetric cones: off / low (every other) / full (all 8)
  for (let i = 0; i < env.volumetricCones.length; i += 1) {
    const cone = env.volumetricCones[i]!;
    if (quality.volumetrics === 'off') {
      cone.visible = false;
    } else if (quality.volumetrics === 'low') {
      cone.visible = i % 2 === 0;
    } else {
      cone.visible = true;
    }
  }

  // Soft lantern halos scale down softly when volumetrics are off
  for (let i = 0; i < env.lanternHalos.length; i += 1) {
    env.lanternHalos[i]!.visible = quality.volumetrics !== 'off';
  }

  env.dustMotesMesh.visible = quality.dustMotes;
}

export function createEnvironment(
  tableRadius: number,
  materials: MaterialFactory,
  quality: QualitySettings
): EnvironmentRig {
  const group = new THREE.Group();
  const seatRadius = tableRadius + 0.72;
  const ownedGeos: THREE.BufferGeometry[] = [];
  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    ownedGeos.push(g);
    return g;
  };

  // Balanced 3-point + cool moonlight rim lighting (complementing PMREM IBL)
  const ambientLight = new THREE.AmbientLight(0xffe7c2, 0.42);
  group.add(ambientLight);

  const hemiLight = new THREE.HemisphereLight(0xffeec4, 0x0e2c1f, 0.65);
  group.add(hemiLight);

  // Warm overhead key light
  const fillLight = new THREE.DirectionalLight(0xfff1d4, 1.45);
  fillLight.position.set(2.2, 7.4, 4.2);
  fillLight.castShadow = true;
  fillLight.shadow.mapSize.set(quality.shadowMapSize, quality.shadowMapSize);
  fillLight.shadow.camera.near = 1;
  fillLight.shadow.camera.far = 20;
  fillLight.shadow.camera.left = -6.8;
  fillLight.shadow.camera.right = 6.8;
  fillLight.shadow.camera.top = 6.8;
  fillLight.shadow.camera.bottom = -6.8;
  fillLight.shadow.bias = -0.0004;
  fillLight.shadow.normalBias = 0.025;
  group.add(fillLight);

  // Cool blue-moon rim light from behind the seats for crisp silhouette separation
  const rimLight = new THREE.DirectionalLight(0x7dd3fc, 0.78);
  rimLight.position.set(-1.5, 4.2, -7.2);
  group.add(rimLight);

  // Dramatic overhead spotlight for Russian Roulette (Liar's Bar style)
  const penaltySpotlight = new THREE.SpotLight(0xfff3c4, 0, 20, Math.PI / 5.4, 0.55, 1.15);
  penaltySpotlight.position.set(0, 6.4, 0);
  const spotTarget = new THREE.Object3D();
  spotTarget.position.set(0, 1.4, 0);
  group.add(spotTarget);
  penaltySpotlight.target = spotTarget;
  group.add(penaltySpotlight);

  // Warm wooden plank floor
  const floor = new THREE.Mesh(
    trackGeo(new THREE.CircleGeometry(18, 48)),
    materials.woodFloorMaterial
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = 0;
  floor.receiveShadow = true;
  group.add(floor);

  const wallRing = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(14, 14, 9.5, 36, 1, true)),
    materials.wallNightMaterial
  );
  wallRing.position.y = 4.75;
  group.add(wallRing);

  // 6 wooden tavern posts around patio via InstancedMesh (1 draw call)
  const postGeo = trackGeo(new THREE.CylinderGeometry(0.14, 0.165, 6.6, 12));
  const posts = new THREE.InstancedMesh(postGeo, materials.woodDarkMaterial, 6);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < 6; i += 1) {
    const a = (i * Math.PI * 2) / 6 + 0.3;
    dummy.position.set(
      Math.cos(a) * (tableRadius + 4.4),
      3.3,
      Math.sin(a) * (tableRadius + 4.4)
    );
    dummy.rotation.set(0, 0, 0);
    dummy.scale.setScalar(1);
    dummy.updateMatrix();
    posts.setMatrixAt(i, dummy.matrix);
  }
  posts.instanceMatrix.needsUpdate = true;
  group.add(posts);

  // Overhead fairy wire ring + 36 HDR warm string bulbs (1 draw call!)
  const wireRing = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(tableRadius + 3.2, 0.015, 6, 48)),
    materials.wireMaterial
  );
  wireRing.rotation.x = Math.PI / 2;
  wireRing.position.y = 3.85;
  group.add(wireRing);

  const bulbCount = 36;
  const bulbGeo = trackGeo(new THREE.SphereGeometry(0.056, 8, 8));
  const bulbs = new THREE.InstancedMesh(bulbGeo, materials.fairyBulbMaterial, bulbCount);
  bulbs.userData['skipGtao'] = true;
  for (let i = 0; i < bulbCount; i += 1) {
    const a = (i * Math.PI * 2) / bulbCount;
    const sag = Math.abs(Math.sin(a * 3)) * 0.24;
    const r = tableRadius + 3.2;
    dummy.position.set(Math.cos(a) * r, 3.82 - sag, Math.sin(a) * r);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.setScalar(1);
    dummy.updateMatrix();
    bulbs.setMatrixAt(i, dummy.matrix);
  }
  bulbs.instanceMatrix.needsUpdate = true;
  group.add(bulbs);

  // Ground contact shadow beneath round table pedestal
  const tableFloorShadow = new THREE.Mesh(
    trackGeo(new THREE.CircleGeometry(tableRadius * 0.92, 32)),
    materials.contactShadowMaterial
  );
  tableFloorShadow.rotation.x = -Math.PI / 2;
  tableFloorShadow.position.y = 0.01;
  tableFloorShadow.userData['skipGtao'] = true;
  group.add(tableFloorShadow);

  // Round table pedestal
  const pedestal = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.45, 0.82, 0.96, 26)),
    materials.woodDarkMaterial
  );
  pedestal.position.y = 0.48;
  pedestal.castShadow = true;
  pedestal.receiveShadow = true;
  group.add(pedestal);

  // Woven emerald felt tabletop with normal & roughness variation
  const tableFelt = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(tableRadius, tableRadius, 0.12, 64)),
    materials.feltMaterial
  );
  tableFelt.position.y = 0.98;
  tableFelt.receiveShadow = true;
  group.add(tableFelt);

  // Thin metallic gold inlay trim ring separating felt & clearcoated teak rim
  const inlayRing = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(tableRadius - 0.07, 0.018, 10, 72)),
    materials.goldInlayMaterial
  );
  inlayRing.rotation.x = Math.PI / 2;
  inlayRing.position.y = 1.045;
  group.add(inlayRing);

  // Clearcoated beveled teak wooden rim
  const woodRim = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(tableRadius + 0.07, 0.185, 22, 72)),
    materials.woodRimMaterial
  );
  woodRim.rotation.x = Math.PI / 2;
  woodRim.position.y = 1.0;
  woodRim.receiveShadow = true;
  group.add(woodRim);

  // Center stacked 3D deck + soft contact shadow
  const deckGroup = new THREE.Group();
  deckGroup.position.set(0, 1.05, 0);

  const deckShadow = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(0.76, 0.96)),
    materials.contactShadowMaterial
  );
  deckShadow.rotation.x = -Math.PI / 2;
  deckShadow.position.set(0, 0.004, 0);
  deckShadow.userData['skipGtao'] = true;
  deckGroup.add(deckShadow);

  const deckMesh = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.46, 0.2, 0.64)), [
    materials.cardEdgeMaterial,
    materials.cardEdgeMaterial,
    materials.cardBackMaterial,
    materials.cardEdgeMaterial,
    materials.cardEdgeMaterial,
    materials.cardEdgeMaterial
  ]);
  deckMesh.position.y = 0.1;
  deckMesh.rotation.y = 0.18;
  deckMesh.castShadow = true;
  deckMesh.receiveShadow = true;
  deckGroup.add(deckMesh);
  group.add(deckGroup);

  // 4 cute Vietnamese trà đá stations: coaster + shadow + amber tea + floating ice + clearcoat glass
  const coasterGeo = trackGeo(new THREE.CylinderGeometry(0.155, 0.155, 0.022, 20));
  const teaShadowGeo = trackGeo(new THREE.CircleGeometry(0.24, 18));
  const teaGeo = trackGeo(new THREE.CylinderGeometry(0.09, 0.075, 0.17, 16));
  const glassGeo = trackGeo(new THREE.CylinderGeometry(0.106, 0.088, 0.26, 18));
  const iceGeo = trackGeo(new THREE.BoxGeometry(0.044, 0.04, 0.044));

  for (const angle of [0.85, -0.95, 2.35, -2.35]) {
    const r = tableRadius * 0.42;
    const gx = Math.cos(angle) * r;
    const gz = Math.sin(angle) * r;

    const shadow = new THREE.Mesh(teaShadowGeo, materials.contactShadowMaterial);
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.set(gx, 1.044, gz);
    shadow.userData['skipGtao'] = true;
    group.add(shadow);

    const coaster = new THREE.Mesh(coasterGeo, materials.coasterMaterial);
    coaster.position.set(gx, 1.055, gz);
    coaster.castShadow = true;
    coaster.receiveShadow = true;
    group.add(coaster);

    const tea = new THREE.Mesh(teaGeo, materials.teaLiquidMaterial);
    tea.position.set(gx, 1.15, gz);
    tea.userData['skipGtao'] = true;
    group.add(tea);

    for (let k = 0; k < 2; k += 1) {
      const ice = new THREE.Mesh(iceGeo, materials.iceCubeMaterial);
      ice.position.set(gx + (k === 0 ? -0.022 : 0.026), 1.215, gz + (k === 0 ? 0.018 : -0.02));
      ice.rotation.set(0.35 + k * 0.4, k * 1.1, 0.2);
      ice.userData['skipGtao'] = true;
      group.add(ice);
    }

    const glass = new THREE.Mesh(glassGeo, materials.teaGlassMaterial);
    glass.position.set(gx, 1.192, gz);
    glass.userData['skipGtao'] = true;
    group.add(glass);
  }

  // Swinging overhead ribbed-silk Hội An lanterns + soft volumetric light cones & halos
  const lanterns: THREE.Group[] = [];
  const volumetricCones: THREE.Mesh[] = [];
  const lanternPointLights: THREE.PointLight[] = [];
  const lanternHalos: THREE.Sprite[] = [];

  const cordGeo = trackGeo(new THREE.CylinderGeometry(0.012, 0.012, 0.72, 6));
  const silkGeo = trackGeo(createLanternSilkGeometry());
  const capGeo = trackGeo(new THREE.CylinderGeometry(0.11, 0.125, 0.06, 14));
  const tasselGeo = trackGeo(new THREE.CylinderGeometry(0.015, 0.036, 0.22, 8));
  const volConeGeo = trackGeo(new THREE.ConeGeometry(1.18, 2.55, 18, 1, true));

  const lanternCount = 8;
  const lanternOrbit = tableRadius + 1.9;
  for (let i = 0; i < lanternCount; i += 1) {
    const angle = (i * Math.PI * 2) / lanternCount;
    const pivot = new THREE.Group();
    pivot.position.set(Math.cos(angle) * lanternOrbit, 4.5, Math.sin(angle) * lanternOrbit);

    const cord = new THREE.Mesh(cordGeo, materials.lanternCordMaterial);
    cord.position.y = -0.36;
    pivot.add(cord);

    const isRed = i % 2 === 1;
    const body = new THREE.Mesh(
      silkGeo,
      isRed ? materials.lanternRedMaterial : materials.lanternAmberMaterial
    );
    body.position.y = -0.92;
    pivot.add(body);

    const topCap = new THREE.Mesh(capGeo, materials.lanternCapMaterial);
    topCap.position.y = -0.57;
    pivot.add(topCap);

    const bottomCap = new THREE.Mesh(capGeo, materials.lanternCapMaterial);
    bottomCap.position.y = -1.27;
    pivot.add(bottomCap);

    const tassel = new THREE.Mesh(tasselGeo, materials.lanternTasselMaterial);
    tassel.position.y = -1.4;
    pivot.add(tassel);

    const halo = new THREE.Sprite(
      isRed ? materials.lanternHaloRedMaterial : materials.lanternHaloAmberMaterial
    );
    halo.position.y = -0.92;
    halo.scale.set(2.15, 2.15, 1);
    halo.userData['skipGtao'] = true;
    pivot.add(halo);
    lanternHalos.push(halo);

    const cone = new THREE.Mesh(
      volConeGeo,
      isRed ? materials.volumetricRedMaterial : materials.volumetricAmberMaterial
    );
    cone.position.y = -2.28;
    cone.userData['skipGtao'] = true;
    pivot.add(cone);
    volumetricCones.push(cone);

    if (i % 2 === 0) {
      const point = new THREE.PointLight(isRed ? 0xff7b7b : 0xffbe55, 6.2, 10.5, 1.45);
      point.position.y = -0.92;
      pivot.add(point);
      lanternPointLights.push(point);
    }

    group.add(pivot);
    lanterns.push(pivot);
  }

  // Subtle floating warm dust motes under lantern light (1 draw call!)
  const moteCount = 48;
  const moteGeo = trackGeo(new THREE.SphereGeometry(0.022, 6, 6));
  const dustMotesMesh = new THREE.InstancedMesh(moteGeo, materials.dustMoteMaterial, moteCount);
  dustMotesMesh.userData['skipGtao'] = true;
  const dustMoteSeeds: DustMoteSeed[] = [];
  for (let i = 0; i < moteCount; i += 1) {
    const a = (i * 2.39996) % (Math.PI * 2);
    const r = 0.6 + ((i * 37) % 100) / 100 * (tableRadius + 1.8);
    const seed: DustMoteSeed = {
      x: Math.cos(a) * r,
      y: 1.55 + ((i * 53) % 100) / 100 * 2.25,
      z: Math.sin(a) * r,
      phase: i * 0.71,
      speed: 0.35 + ((i * 19) % 100) / 100 * 0.55,
      scale: 0.65 + ((i * 29) % 100) / 100 * 0.75
    };
    dustMoteSeeds.push(seed);
    dummy.position.set(seed.x, seed.y, seed.z);
    dummy.scale.setScalar(seed.scale);
    dummy.updateMatrix();
    dustMotesMesh.setMatrixAt(i, dummy.matrix);
  }
  dustMotesMesh.instanceMatrix.needsUpdate = true;
  group.add(dustMotesMesh);

  // First-person player revolver rig (rises near camera when SELF must shoot)
  const fpRevolverGroup = new THREE.Group();
  const fpRevolver = createStylizedRevolver3D(materials);
  fpRevolver.group.scale.setScalar(1.42);
  fpRevolver.group.rotation.set(0.18, -0.35, 0.06);
  fpRevolverGroup.add(fpRevolver.group);
  fpRevolverGroup.visible = false;

  const env: EnvironmentRig = {
    group,
    lanterns,
    volumetricCones,
    lanternPointLights,
    lanternHalos,
    dustMotesMesh,
    dustMoteSeeds,
    tableFelt,
    woodRim,
    deckGroup,
    ambientLight,
    hemiLight,
    fillLight,
    rimLight,
    penaltySpotlight,
    spotTarget,
    tableRadius,
    seatRadius,
    fpRevolver,
    fpRevolverGroup,
    dispose: () => {
      if (fillLight.shadow.map) {
        fillLight.shadow.map.dispose();
        fillLight.shadow.map = null;
      }
      for (const g of ownedGeos) {
        g.dispose();
      }
      group.clear();
      fpRevolverGroup.clear();
    }
  };

  applyEnvironmentQuality(env, quality);
  return env;
}
