import * as THREE from 'three';
import type { Card } from '@xidach/shared';
import {
  disposeCardTextures,
  getCardBackTexture,
  getCardFaceTexture,
  setCardTextureAnisotropy
} from './cardTextures';

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Converts a grayscale height canvas into a tileable tangent-space normal map
 * using a 3x3 Sobel kernel. Stored in linear color space (NoColorSpace).
 */
function heightCanvasToNormalTexture(
  source: HTMLCanvasElement,
  strength: number,
  repeatX = 1,
  repeatY = 1
): THREE.DataTexture {
  const w = source.width;
  const h = source.height;
  const ctx = source.getContext('2d')!;
  const srcData = ctx.getImageData(0, 0, w, h).data;
  const out = new Uint8Array(w * h * 4);

  const sample = (x: number, y: number): number => {
    const wx = ((x % w) + w) % w;
    const wy = ((y % h) + h) % h;
    return srcData[(wy * w + wx) * 4]! / 255;
  };

  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const tl = sample(x - 1, y - 1);
      const t = sample(x, y - 1);
      const tr = sample(x + 1, y - 1);
      const l = sample(x - 1, y);
      const r = sample(x + 1, y);
      const bl = sample(x - 1, y + 1);
      const b = sample(x, y + 1);
      const br = sample(x + 1, y + 1);

      const dx = (tr + 2 * r + br - (tl + 2 * l + bl)) * strength;
      const dy = (bl + 2 * b + br - (tl + 2 * t + tr)) * strength;
      const dz = 1;
      const invLen = 1 / Math.hypot(dx, dy, dz);

      const i = (y * w + x) * 4;
      out[i] = Math.round((-dx * invLen * 0.5 + 0.5) * 255);
      out[i + 1] = Math.round((-dy * invLen * 0.5 + 0.5) * 255);
      out[i + 2] = Math.round((dz * invLen * 0.5 + 0.5) * 255);
      out[i + 3] = 255;
    }
  }

  const tex = new THREE.DataTexture(out, w, h, THREE.RGBAFormat);
  tex.colorSpace = THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates a warm night Vietnamese tavern PMREM environment map for realistic
 * reflections on brass revolver parts, trà đá glass, glossy eyes, and clearcoat wood.
 */
function createTavernEnvMap(renderer: THREE.WebGLRenderer): THREE.WebGLRenderTarget {
  const envScene = new THREE.Scene();
  const disposables: Array<{ dispose: () => void }> = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    disposables.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    disposables.push(m);
    return m;
  };

  // Night sky ambient dome
  const dome = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(24, 16, 24)),
    trackMat(
      new THREE.MeshBasicMaterial({
        color: 0x0b1627,
        side: THREE.BackSide
      })
    )
  );
  envScene.add(dome);

  // Dark emerald bounce floor
  const floorDisc = new THREE.Mesh(
    trackGeo(new THREE.CircleGeometry(10, 24)),
    trackMat(new THREE.MeshBasicMaterial({ color: 0x11452b }))
  );
  floorDisc.rotation.x = -Math.PI / 2;
  floorDisc.position.y = -4.5;
  envScene.add(floorDisc);

  // 4 warm amber overhead light panels
  const amberPanelGeo = trackGeo(new THREE.PlaneGeometry(4.2, 2.2));
  const amberPanelMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: new THREE.Color(2.8, 2.0, 1.05),
      side: THREE.DoubleSide
    })
  );
  for (let i = 0; i < 4; i += 1) {
    const a = (i * Math.PI) / 2 + Math.PI / 4;
    const panel = new THREE.Mesh(amberPanelGeo, amberPanelMat);
    panel.position.set(Math.cos(a) * 6.5, 4.6, Math.sin(a) * 6.5);
    panel.lookAt(0, 0, 0);
    envScene.add(panel);
  }

  // 2 warm crimson Hội An lantern reflection panels
  const redPanelGeo = trackGeo(new THREE.PlaneGeometry(2.6, 2.6));
  const redPanelMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: new THREE.Color(2.4, 0.72, 0.62),
      side: THREE.DoubleSide
    })
  );
  for (const x of [-8.2, 8.2]) {
    const panel = new THREE.Mesh(redPanelGeo, redPanelMat);
    panel.position.set(x, 2.6, -2.5);
    panel.lookAt(0, 0, 0);
    envScene.add(panel);
  }

  // Cool moonlight rim strip from behind
  const moonStrip = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(10, 2.4)),
    trackMat(
      new THREE.MeshBasicMaterial({
        color: new THREE.Color(0.85, 1.45, 2.25),
        side: THREE.DoubleSide
      })
    )
  );
  moonStrip.position.set(0, 3.8, -9.8);
  moonStrip.lookAt(0, 0, 0);
  envScene.add(moonStrip);

  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();
  const envRT = pmrem.fromScene(envScene, 0.038);

  pmrem.dispose();
  for (const d of disposables) {
    d.dispose();
  }
  return envRT;
}

/**
 * Builds a rounded-rectangle beveled playing card geometry centered at (0, 0, 0)
 * with clean normalized UVs for front/back faces and split material groups:
 *   0 = bright paper bevel & edges
 *   1 = front face (+Z)
 *   2 = back face (-Z, horizontally un-mirrored)
 */
export function createBeveledCardGeometry(
  width = 0.38,
  height = 0.52,
  depth = 0.011
): THREE.BufferGeometry {
  const hw = width / 2;
  const hh = height / 2;
  const r = 0.032;

  const shape = new THREE.Shape();
  shape.moveTo(-hw + r, -hh);
  shape.lineTo(hw - r, -hh);
  shape.quadraticCurveTo(hw, -hh, hw, -hh + r);
  shape.lineTo(hw, hh - r);
  shape.quadraticCurveTo(hw, hh, hw - r, hh);
  shape.lineTo(-hw + r, hh);
  shape.quadraticCurveTo(-hw, hh, -hw, hh - r);
  shape.lineTo(-hw, -hh + r);
  shape.quadraticCurveTo(-hw, -hh, -hw + r, -hh);

  const bevelSize = 0.0045;
  const bevelThickness = 0.003;
  const extruded = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness,
    bevelSize,
    bevelSegments: 2,
    curveSegments: 6
  });
  extruded.center();

  // Convert to non-indexed so we can sort cap triangles into front/back groups cleanly
  const geom = extruded.index ? extruded.toNonIndexed() : extruded;
  if (geom !== extruded) extruded.dispose();

  geom.computeVertexNormals();

  const pos = geom.getAttribute('position') as THREE.BufferAttribute;
  const norm = geom.getAttribute('normal') as THREE.BufferAttribute;
  const uv = geom.getAttribute('uv') as THREE.BufferAttribute;

  const totalVerts = pos.count;
  const edgeVerts: number[] = [];
  const frontVerts: number[] = [];
  const backVerts: number[] = [];

  for (let i = 0; i < totalVerts; i += 3) {
    const avgNz = (norm.getZ(i) + norm.getZ(i + 1) + norm.getZ(i + 2)) / 3;
    if (avgNz > 0.96) {
      frontVerts.push(i, i + 1, i + 2);
    } else if (avgNz < -0.96) {
      backVerts.push(i, i + 1, i + 2);
    } else {
      edgeVerts.push(i, i + 1, i + 2);
    }
  }

  const ordered = [...edgeVerts, ...frontVerts, ...backVerts];
  const newPos = new Float32Array(totalVerts * 3);
  const newNorm = new Float32Array(totalVerts * 3);
  const newUv = new Float32Array(totalVerts * 2);

  for (let dst = 0; dst < ordered.length; dst += 1) {
    const src = ordered[dst]!;
    const px = pos.getX(src);
    const py = pos.getY(src);
    const pz = pos.getZ(src);
    newPos[dst * 3] = px;
    newPos[dst * 3 + 1] = py;
    newPos[dst * 3 + 2] = pz;

    newNorm[dst * 3] = norm.getX(src);
    newNorm[dst * 3 + 1] = norm.getY(src);
    newNorm[dst * 3 + 2] = norm.getZ(src);

    if (dst >= edgeVerts.length && dst < edgeVerts.length + frontVerts.length) {
      // Normalized front UV [0..1]
      newUv[dst * 2] = (px + hw) / width;
      newUv[dst * 2 + 1] = (py + hh) / height;
    } else if (dst >= edgeVerts.length + frontVerts.length) {
      // Normalized back UV (flip X so crest isn't mirrored when viewed from behind)
      newUv[dst * 2] = 1 - (px + hw) / width;
      newUv[dst * 2 + 1] = (py + hh) / height;
    } else {
      newUv[dst * 2] = uv.getX(src);
      newUv[dst * 2 + 1] = uv.getY(src);
    }
  }

  geom.setAttribute('position', new THREE.BufferAttribute(newPos, 3));
  geom.setAttribute('normal', new THREE.BufferAttribute(newNorm, 3));
  geom.setAttribute('uv', new THREE.BufferAttribute(newUv, 2));
  geom.clearGroups();
  if (edgeVerts.length > 0) geom.addGroup(0, edgeVerts.length, 0);
  if (frontVerts.length > 0) geom.addGroup(edgeVerts.length, frontVerts.length, 1);
  if (backVerts.length > 0) {
    geom.addGroup(edgeVerts.length + frontVerts.length, backVerts.length, 2);
  }
  return geom;
}

export interface ChibiMaterialOptions {
  readonly roughness?: number;
  readonly metalness?: number;
  readonly sheen?: number;
  readonly sheenColor?: number;
  readonly transparent?: boolean;
  readonly opacity?: number;
  readonly useGradient?: boolean;
}

export class MaterialFactory {
  private readonly textures: THREE.Texture[] = [];
  private readonly materials: THREE.Material[] = [];
  private readonly cardFaceMaterialCache = new Map<string, THREE.MeshStandardMaterial>();
  private readonly chibiMaterialCache = new Map<string, THREE.MeshPhysicalMaterial>();
  private readonly envRT: THREE.WebGLRenderTarget;

  readonly envMap: THREE.Texture;
  readonly feltMaterial: THREE.MeshStandardMaterial;
  readonly goldInlayMaterial: THREE.MeshStandardMaterial;
  readonly woodRimMaterial: THREE.MeshPhysicalMaterial;
  readonly woodDarkMaterial: THREE.MeshStandardMaterial;
  readonly woodFloorMaterial: THREE.MeshStandardMaterial;
  readonly woodStoolMaterial: THREE.MeshStandardMaterial;
  readonly wallNightMaterial: THREE.MeshStandardMaterial;

  readonly cardEdgeMaterial: THREE.MeshStandardMaterial;
  readonly cardBackMaterial: THREE.MeshStandardMaterial;

  readonly revolverSteelMaterial: THREE.MeshStandardMaterial;
  readonly revolverBrassMaterial: THREE.MeshPhysicalMaterial;
  readonly revolverDarkMaterial: THREE.MeshStandardMaterial;
  readonly revolverGripMaterial: THREE.MeshStandardMaterial;

  readonly teaGlassMaterial: THREE.MeshPhysicalMaterial;
  readonly teaLiquidMaterial: THREE.MeshPhysicalMaterial;
  readonly iceCubeMaterial: THREE.MeshPhysicalMaterial;
  readonly coasterMaterial: THREE.MeshStandardMaterial;

  readonly contactShadowMaterial: THREE.MeshBasicMaterial;
  readonly lanternAmberMaterial: THREE.MeshStandardMaterial;
  readonly lanternRedMaterial: THREE.MeshStandardMaterial;
  readonly lanternCapMaterial: THREE.MeshStandardMaterial;
  readonly lanternTasselMaterial: THREE.MeshStandardMaterial;
  readonly lanternCordMaterial: THREE.MeshBasicMaterial;
  readonly fairyBulbMaterial: THREE.MeshBasicMaterial;
  readonly wireMaterial: THREE.MeshBasicMaterial;
  readonly volumetricAmberMaterial: THREE.MeshBasicMaterial;
  readonly volumetricRedMaterial: THREE.MeshBasicMaterial;
  readonly lanternHaloAmberMaterial: THREE.SpriteMaterial;
  readonly lanternHaloRedMaterial: THREE.SpriteMaterial;
  readonly dustMoteMaterial: THREE.MeshBasicMaterial;

  readonly glossyEyeMaterial: THREE.MeshPhysicalMaterial;
  readonly catchlightMaterial: THREE.MeshBasicMaterial;
  readonly cheekMaterial: THREE.MeshStandardMaterial;
  readonly koStarMaterial: THREE.MeshStandardMaterial;

  private readonly cardRoughnessMap: THREE.CanvasTexture;
  private readonly chibiGradientTexture: THREE.CanvasTexture;

  constructor(renderer: THREE.WebGLRenderer) {
    this.envRT = createTavernEnvMap(renderer);
    this.envMap = this.envRT.texture;

    // 1. Emerald Felt PBR (albedo + fine woven normal + roughness variation)
    const feltAlbedo = this.trackTex(this.buildFeltAlbedoTexture());
    const feltHeight = this.buildFeltHeightCanvas();
    const feltNormal = this.trackTex(heightCanvasToNormalTexture(feltHeight, 1.8, 10, 10));
    const feltRough = this.trackTex(this.buildFeltRoughnessTexture());
    this.feltMaterial = this.trackMat(
      new THREE.MeshStandardMaterial({
        map: feltAlbedo,
        normalMap: feltNormal,
        normalScale: new THREE.Vector2(0.24, 0.24),
        roughnessMap: feltRough,
        roughness: 1.0,
        metalness: 0.02
      })
    );

    this.goldInlayMaterial = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xfacc15,
        emissive: 0xd97706,
        emissiveIntensity: 0.95,
        metalness: 0.85,
        roughness: 0.22
      })
    );

    // 2. Teak Wood PBR (albedo + flowing grain normal + roughness + clearcoat on rim)
    const woodAlbedo = this.trackTex(this.buildWoodAlbedoTexture());
    const woodHeight = this.buildWoodHeightCanvas();
    const woodNormal = this.trackTex(heightCanvasToNormalTexture(woodHeight, 2.2, 3, 3));
    const woodRough = this.trackTex(this.buildWoodRoughnessTexture());

    this.woodRimMaterial = this.trackMat(
      new THREE.MeshPhysicalMaterial({
        map: woodAlbedo,
        color: 0xb56536,
        normalMap: woodNormal,
        normalScale: new THREE.Vector2(0.32, 0.32),
        roughnessMap: woodRough,
        roughness: 0.72,
        metalness: 0.06,
        clearcoat: 0.3,
        clearcoatRoughness: 0.38
      })
    );
    this.woodDarkMaterial = this.trackMat(
      new THREE.MeshStandardMaterial({
        map: woodAlbedo,
        color: 0x5c2c16,
        normalMap: woodNormal,
        normalScale: new THREE.Vector2(0.28, 0.28),
        roughness: 0.72,
        metalness: 0.04
      })
    );
    this.woodFloorMaterial = this.trackMat(
      new THREE.MeshStandardMaterial({
        map: woodAlbedo,
        color: 0x3b2416,
        normalMap: woodNormal,
        normalScale: new THREE.Vector2(0.22, 0.22),
        roughness: 0.92,
        metalness: 0.02
      })
    );
    this.woodStoolMaterial = this.trackMat(
      new THREE.MeshStandardMaterial({
        map: woodAlbedo,
        color: 0x6b351b,
        normalMap: woodNormal,
        normalScale: new THREE.Vector2(0.24, 0.24),
        roughness: 0.68,
        metalness: 0.04
      })
    );
    this.wallNightMaterial = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x0f1f33,
        roughness: 0.92,
        metalness: 0.02,
        side: THREE.BackSide
      })
    );

    // 3. Card Stock PBR (linen emboss roughness + bright paper edges)
    this.cardRoughnessMap = this.trackTex(this.buildCardRoughnessTexture());
    this.cardEdgeMaterial = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xfaf6ee,
        roughness: 0.56,
        metalness: 0.02
      })
    );
    this.cardBackMaterial = this.trackMat(
      new THREE.MeshStandardMaterial({
        map: getCardBackTexture(),
        roughnessMap: this.cardRoughnessMap,
        roughness: 1.0,
        metalness: 0.03
      })
    );

    // 4. Stylized Cartoon Revolver (brushed steel + aged brass + walnut grip)
    const metalHeight = this.buildBrushedMetalHeightCanvas();
    const metalNormal = this.trackTex(heightCanvasToNormalTexture(metalHeight, 1.3, 2, 2));
    const metalRough = this.trackTex(this.buildBrushedMetalRoughnessTexture());

    this.revolverSteelMaterial = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x9aa8ba,
        metalness: 0.86,
        roughness: 1.0,
        roughnessMap: metalRough,
        normalMap: metalNormal,
        normalScale: new THREE.Vector2(0.14, 0.14)
      })
    );
    this.revolverBrassMaterial = this.trackMat(
      new THREE.MeshPhysicalMaterial({
        color: 0xf6c343,
        metalness: 0.88,
        roughness: 0.92,
        roughnessMap: metalRough,
        clearcoat: 0.24,
        clearcoatRoughness: 0.28
      })
    );
    this.revolverDarkMaterial = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x162033,
        metalness: 0.65,
        roughness: 0.4
      })
    );
    this.revolverGripMaterial = this.trackMat(
      new THREE.MeshStandardMaterial({
        map: woodAlbedo,
        normalMap: woodNormal,
        normalScale: new THREE.Vector2(0.25, 0.25),
        color: 0x8a4722,
        roughness: 0.62,
        metalness: 0.06
      })
    );

    // 5. Vietnamese Trà Đá Glass, Amber Tea & Ice Cubes
    this.teaGlassMaterial = this.trackMat(
      new THREE.MeshPhysicalMaterial({
        color: 0xdff5ff,
        transparent: true,
        opacity: 0.34,
        roughness: 0.07,
        metalness: 0.04,
        ior: 1.48,
        reflectivity: 0.92,
        clearcoat: 1.0,
        clearcoatRoughness: 0.05,
        envMapIntensity: 1.75,
        depthWrite: false
      })
    );
    this.teaLiquidMaterial = this.trackMat(
      new THREE.MeshPhysicalMaterial({
        color: 0xd97706,
        roughness: 0.14,
        metalness: 0.02,
        clearcoat: 0.85,
        clearcoatRoughness: 0.1,
        transparent: true,
        opacity: 0.86
      })
    );
    this.iceCubeMaterial = this.trackMat(
      new THREE.MeshPhysicalMaterial({
        color: 0xe8f8ff,
        roughness: 0.12,
        transparent: true,
        opacity: 0.68,
        clearcoat: 0.9
      })
    );
    this.coasterMaterial = this.trackMat(
      new THREE.MeshStandardMaterial({
        map: woodAlbedo,
        color: 0x451a03,
        roughness: 0.84,
        metalness: 0.02
      })
    );

    // 6. Soft Fake Contact Shadow Disc
    const shadowTex = this.trackTex(this.buildContactShadowTexture());
    this.contactShadowMaterial = this.trackMat(
      new THREE.MeshBasicMaterial({
        map: shadowTex,
        transparent: true,
        opacity: 0.56,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1
      })
    );

    // 7. Hội An Lantern Silk, HDR Fairy Bulbs, Volumetric Cones & Halos
    const silkAmberTex = this.trackTex(this.buildLanternSilkTexture('#f59e0b', '#fef08a'));
    const silkRedTex = this.trackTex(this.buildLanternSilkTexture('#dc2626', '#fca5a5'));
    this.lanternAmberMaterial = this.trackMat(
      new THREE.MeshStandardMaterial({
        map: silkAmberTex,
        color: 0xf59e0b,
        emissive: 0xffa629,
        emissiveIntensity: 1.85,
        roughness: 0.42,
        metalness: 0.02
      })
    );
    this.lanternRedMaterial = this.trackMat(
      new THREE.MeshStandardMaterial({
        map: silkRedTex,
        color: 0xef4444,
        emissive: 0xe53935,
        emissiveIntensity: 1.85,
        roughness: 0.42,
        metalness: 0.02
      })
    );
    this.lanternCapMaterial = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x451a03,
        roughness: 0.55,
        metalness: 0.15
      })
    );
    this.lanternTasselMaterial = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xfacc15,
        emissive: 0xb45309,
        emissiveIntensity: 0.55,
        roughness: 0.55
      })
    );
    this.lanternCordMaterial = this.trackMat(new THREE.MeshBasicMaterial({ color: 0x3b1f0d }));
    this.fairyBulbMaterial = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: new THREE.Color(2.1, 1.9, 1.05),
        toneMapped: false
      })
    );
    this.wireMaterial = this.trackMat(new THREE.MeshBasicMaterial({ color: 0x1e293b }));

    const volTex = this.trackTex(this.buildVolumetricConeTexture());
    this.volumetricAmberMaterial = this.trackMat(
      new THREE.MeshBasicMaterial({
        map: volTex,
        color: 0xffc864,
        transparent: true,
        opacity: 0.13,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide
      })
    );
    this.volumetricRedMaterial = this.trackMat(
      new THREE.MeshBasicMaterial({
        map: volTex,
        color: 0xff6b6b,
        transparent: true,
        opacity: 0.11,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide
      })
    );

    const haloTex = this.trackTex(this.buildHaloGlowTexture());
    this.lanternHaloAmberMaterial = this.trackMat(
      new THREE.SpriteMaterial({
        map: haloTex,
        color: 0xffbe55,
        transparent: true,
        opacity: 0.38,
        blending: THREE.AdditiveBlending,
        depthWrite: false
      })
    );
    this.lanternHaloRedMaterial = this.trackMat(
      new THREE.SpriteMaterial({
        map: haloTex,
        color: 0xff6b6b,
        transparent: true,
        opacity: 0.34,
        blending: THREE.AdditiveBlending,
        depthWrite: false
      })
    );

    this.dustMoteMaterial = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xfef08a,
        transparent: true,
        opacity: 0.42,
        blending: THREE.AdditiveBlending,
        depthWrite: false
      })
    );

    // 8. Chibi Plush Shared Materials & Glossy Catchlight Eyes
    this.chibiGradientTexture = this.trackTex(this.buildChibiGradientTexture());
    this.glossyEyeMaterial = this.trackMat(
      new THREE.MeshPhysicalMaterial({
        color: 0x080c16,
        roughness: 0.05,
        metalness: 0.08,
        clearcoat: 1.0,
        clearcoatRoughness: 0.04,
        envMapIntensity: 1.8
      })
    );
    this.catchlightMaterial = this.trackMat(new THREE.MeshBasicMaterial({ color: 0xffffff }));
    this.cheekMaterial = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xfb7185,
        roughness: 0.88,
        transparent: true,
        opacity: 0.62
      })
    );
    this.koStarMaterial = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xfde047,
        emissive: 0xf59e0b,
        emissiveIntensity: 1.85,
        roughness: 0.2
      })
    );
  }

  private trackTex<T extends THREE.Texture>(tex: T): T {
    this.textures.push(tex);
    return tex;
  }

  private trackMat<T extends THREE.Material>(mat: T): T {
    this.materials.push(mat);
    return mat;
  }

  getCardFaceMaterial(card: Card): THREE.MeshStandardMaterial {
    const key = `${card.rank}-${card.suit}`;
    const cached = this.cardFaceMaterialCache.get(key);
    if (cached) return cached;

    const mat = this.trackMat(
      new THREE.MeshStandardMaterial({
        map: getCardFaceTexture(card),
        roughnessMap: this.cardRoughnessMap,
        roughness: 1.0,
        metalness: 0.02
      })
    );
    this.cardFaceMaterialCache.set(key, mat);
    return mat;
  }

  getChibiMaterial(
    colorHex: number,
    options: ChibiMaterialOptions = {}
  ): THREE.MeshPhysicalMaterial {
    const roughness = options.roughness ?? 0.6;
    const metalness = options.metalness ?? 0.04;
    const sheen = options.sheen ?? 0.34;
    const sheenColor = options.sheenColor ?? 0xfff3d6;
    const transparent = options.transparent ?? false;
    const opacity = options.opacity ?? 1;
    const useGradient = options.useGradient ?? true;

    const key = `${colorHex}|${roughness}|${metalness}|${sheen}|${sheenColor}|${transparent}|${opacity}|${useGradient}`;
    const cached = this.chibiMaterialCache.get(key);
    if (cached) return cached;

    const mat = this.trackMat(
      new THREE.MeshPhysicalMaterial({
        color: colorHex,
        map: useGradient ? this.chibiGradientTexture : null,
        roughness,
        metalness,
        sheen,
        sheenRoughness: 0.68,
        sheenColor: new THREE.Color(sheenColor),
        transparent,
        opacity
      })
    );
    this.chibiMaterialCache.set(key, mat);
    return mat;
  }

  setAnisotropy(requestedAnisotropy: number, maxSupported: number): void {
    const safe = Math.max(1, Math.min(Math.floor(requestedAnisotropy), Math.max(1, maxSupported)));
    setCardTextureAnisotropy(safe);
    for (const tex of this.textures) {
      if (tex instanceof THREE.CanvasTexture || tex instanceof THREE.DataTexture) {
        tex.anisotropy = safe;
        tex.needsUpdate = true;
      }
    }
  }

  dispose(): void {
    this.envRT.dispose();
    for (const mat of this.materials) {
      mat.dispose();
    }
    this.materials.length = 0;
    this.cardFaceMaterialCache.clear();
    this.chibiMaterialCache.clear();

    for (const tex of this.textures) {
      tex.dispose();
    }
    this.textures.length = 0;
    disposeCardTextures();
  }

  // ---- Procedural PBR Texture Builders ----

  private buildFeltAlbedoTexture(): THREE.CanvasTexture {
    const size = 1024;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;
    const rand = mulberry32(4041);

    const radial = ctx.createRadialGradient(size / 2, size / 2, 36, size / 2, size / 2, size / 2);
    radial.addColorStop(0, '#229258');
    radial.addColorStop(0.52, '#16683f');
    radial.addColorStop(0.86, '#0d4428');
    radial.addColorStop(1, '#092f1c');
    ctx.fillStyle = radial;
    ctx.fillRect(0, 0, size, size);

    // Subtle delicate cross-weave fibers (no harsh noise)
    ctx.lineWidth = 1;
    for (let y = 0; y < size; y += 6) {
      ctx.strokeStyle = y % 12 === 0 ? 'rgba(255, 255, 255, 0.018)' : 'rgba(0, 0, 0, 0.025)';
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(size, y);
      ctx.stroke();
    }
    for (let x = 0; x < size; x += 6) {
      ctx.strokeStyle = x % 12 === 0 ? 'rgba(255, 255, 255, 0.014)' : 'rgba(0, 0, 0, 0.02)';
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, size);
      ctx.stroke();
    }
    // Gentle micro-nap speckles
    for (let i = 0; i < 3200; i += 1) {
      const px = rand() * size;
      const py = rand() * size;
      ctx.fillStyle =
        rand() > 0.5 ? 'rgba(220, 252, 231, 0.02)' : 'rgba(5, 46, 22, 0.032)';
      ctx.fillRect(px, py, 2, 2);
    }

    // Subtle warm worn center ring
    const playRing = ctx.createRadialGradient(
      size / 2,
      size / 2,
      size * 0.14,
      size / 2,
      size / 2,
      size * 0.36
    );
    playRing.addColorStop(0, 'rgba(254, 240, 138, 0.045)');
    playRing.addColorStop(1, 'rgba(254, 240, 138, 0)');
    ctx.fillStyle = playRing;
    ctx.beginPath();
    ctx.arc(size / 2, size / 2, size * 0.36, 0, Math.PI * 2);
    ctx.fill();

    // Ornamental gold double rings
    ctx.strokeStyle = 'rgba(253, 224, 71, 0.44)';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(size / 2, size / 2, size * 0.43, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(253, 224, 71, 0.28)';
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.arc(size / 2, size / 2, size * 0.31, 0, Math.PI * 2);
    ctx.stroke();

    // Tabletop emblem text
    ctx.save();
    ctx.translate(size / 2, size * 0.665);
    ctx.fillStyle = 'rgba(254, 240, 138, 0.26)';
    ctx.font = '800 34px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('XÌ DÁCH SINH TỬ', 0, 0);
    ctx.restore();

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
    return tex;
  }

  private buildFeltHeightCanvas(): HTMLCanvasElement {
    const size = 256;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;
    const rand = mulberry32(9101);
    const img = ctx.createImageData(size, size);
    const d = img.data;

    for (let y = 0; y < size; y += 1) {
      for (let x = 0; x < size; x += 1) {
        const weave = Math.sin(x * 0.785) * 0.5 + Math.cos(y * 0.785) * 0.5;
        const val = Math.max(0, Math.min(255, Math.round(128 + weave * 20 + (rand() - 0.5) * 18)));
        const idx = (y * size + x) * 4;
        d[idx] = val;
        d[idx + 1] = val;
        d[idx + 2] = val;
        d[idx + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    return canvas;
  }

  private buildFeltRoughnessTexture(): THREE.CanvasTexture {
    const size = 512;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;
    const rand = mulberry32(2207);

    // Base roughness ~0.88 (224/255), slightly smoother center play zone (~0.80)
    ctx.fillStyle = 'rgb(228, 228, 228)';
    ctx.fillRect(0, 0, size, size);

    const centerGrad = ctx.createRadialGradient(
      size / 2,
      size / 2,
      10,
      size / 2,
      size / 2,
      size * 0.45
    );
    centerGrad.addColorStop(0, 'rgba(202, 202, 202, 0.75)');
    centerGrad.addColorStop(1, 'rgba(240, 240, 240, 0)');
    ctx.fillStyle = centerGrad;
    ctx.fillRect(0, 0, size, size);

    for (let i = 0; i < 4000; i += 1) {
      const shade = Math.round(205 + rand() * 36);
      ctx.fillStyle = `rgb(${shade},${shade},${shade})`;
      ctx.fillRect(rand() * size, rand() * size, 3, 2);
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.NoColorSpace;
    tex.anisotropy = 4;
    return tex;
  }

  private buildWoodHeightCanvas(): HTMLCanvasElement {
    const size = 512;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;
    const img = ctx.createImageData(size, size);
    const d = img.data;

    for (let y = 0; y < size; y += 1) {
      for (let x = 0; x < size; x += 1) {
        const warp =
          Math.sin(x * 0.025 + Math.sin(y * 0.03) * 2.2) * 0.5 +
          Math.sin(y * 0.14 + Math.cos(x * 0.02) * 1.6) * 0.5;
        const seam = x % 128 < 3 ? -38 : 0;
        const v = Math.max(0, Math.min(255, Math.round(132 + warp * 32 + seam)));
        const idx = (y * size + x) * 4;
        d[idx] = v;
        d[idx + 1] = v;
        d[idx + 2] = v;
        d[idx + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    return canvas;
  }

  private buildWoodAlbedoTexture(): THREE.CanvasTexture {
    const size = 512;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;
    const rand = mulberry32(5513);

    ctx.fillStyle = '#6f3619';
    ctx.fillRect(0, 0, size, size);

    for (let y = 0; y < size; y += 2) {
      const wave = Math.sin(y * 0.075) * 16 + Math.cos(y * 0.022) * 10 + (rand() - 0.5) * 8;
      const r = Math.min(185, Math.max(60, Math.round(118 + wave)));
      const g = Math.min(110, Math.max(28, Math.round(58 + wave * 0.52)));
      const b = Math.min(60, Math.max(12, Math.round(28 + wave * 0.25)));
      ctx.fillStyle = `rgba(${r},${g},${b},0.65)`;
      ctx.fillRect(0, y, size, 2.5);
    }

    // Subtle organic plank seams
    ctx.strokeStyle = 'rgba(22, 8, 2, 0.45)';
    ctx.lineWidth = 3;
    for (let x = 0; x < size; x += 128) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, size);
      ctx.stroke();
    }

    // Ultra-subtle edge wear highlight near plank edges
    ctx.strokeStyle = 'rgba(232, 170, 110, 0.1)';
    ctx.lineWidth = 2;
    for (let x = 4; x < size; x += 128) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, size);
      ctx.stroke();
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(3, 3);
    tex.anisotropy = 8;
    return tex;
  }

  private buildWoodRoughnessTexture(): THREE.CanvasTexture {
    const size = 512;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;
    const rand = mulberry32(7731);

    ctx.fillStyle = 'rgb(122,122,122)';
    ctx.fillRect(0, 0, size, size);

    for (let y = 0; y < size; y += 3) {
      const shade = Math.round(88 + (Math.sin(y * 0.08) * 0.5 + 0.5) * 62 + rand() * 20);
      ctx.fillStyle = `rgb(${shade},${shade},${shade})`;
      ctx.fillRect(0, y, size, 3);
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.NoColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(3, 3);
    tex.anisotropy = 4;
    return tex;
  }

  private buildCardRoughnessTexture(): THREE.CanvasTexture {
    const size = 256;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;
    const rand = mulberry32(1309);

    ctx.fillStyle = 'rgb(98,98,98)';
    ctx.fillRect(0, 0, size, size);
    for (let y = 0; y < size; y += 4) {
      for (let x = 0; x < size; x += 4) {
        const checker = ((x + y) / 4) % 2 === 0 ? 8 : -8;
        const v = Math.round(98 + checker + (rand() - 0.5) * 14);
        ctx.fillStyle = `rgb(${v},${v},${v})`;
        ctx.fillRect(x, y, 4, 4);
      }
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.NoColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.anisotropy = 4;
    return tex;
  }

  private buildBrushedMetalHeightCanvas(): HTMLCanvasElement {
    const size = 256;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;
    const rand = mulberry32(6011);

    ctx.fillStyle = 'rgb(128,128,128)';
    ctx.fillRect(0, 0, size, size);
    for (let y = 0; y < size; y += 1) {
      const v = Math.round(112 + rand() * 32);
      ctx.fillStyle = `rgba(${v},${v},${v},0.55)`;
      ctx.fillRect(0, y, size, 1);
    }
    return canvas;
  }

  private buildBrushedMetalRoughnessTexture(): THREE.CanvasTexture {
    const size = 256;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;
    const rand = mulberry32(8191);

    ctx.fillStyle = 'rgb(70,70,70)';
    ctx.fillRect(0, 0, size, size);
    for (let y = 0; y < size; y += 1) {
      const v = Math.round(52 + rand() * 44);
      ctx.fillStyle = `rgb(${v},${v},${v})`;
      ctx.fillRect(0, y, size, 1);
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.NoColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    return tex;
  }

  private buildContactShadowTexture(): THREE.CanvasTexture {
    const size = 128;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;

    const grad = ctx.createRadialGradient(size / 2, size / 2, 4, size / 2, size / 2, size / 2);
    grad.addColorStop(0, 'rgba(0, 0, 0, 0.86)');
    grad.addColorStop(0.5, 'rgba(0, 0, 0, 0.44)');
    grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  private buildLanternSilkTexture(baseHex: string, coreHex: string): THREE.CanvasTexture {
    const size = 256;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;

    const grad = ctx.createLinearGradient(0, 0, 0, size);
    grad.addColorStop(0, baseHex);
    grad.addColorStop(0.5, coreHex);
    grad.addColorStop(1, baseHex);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);

    // Bamboo rib lines
    ctx.strokeStyle = 'rgba(69, 26, 3, 0.32)';
    ctx.lineWidth = 4;
    for (let x = 0; x < size; x += 24) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, size);
      ctx.stroke();
    }
    ctx.lineWidth = 2;
    for (let y = 32; y < size; y += 32) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(size, y);
      ctx.stroke();
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    return tex;
  }

  private buildVolumetricConeTexture(): THREE.CanvasTexture {
    const w = 128;
    const h = 256;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d')!;

    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, 'rgba(255, 245, 210, 0.95)');
    grad.addColorStop(0.35, 'rgba(255, 224, 150, 0.42)');
    grad.addColorStop(1, 'rgba(255, 200, 100, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  private buildHaloGlowTexture(): THREE.CanvasTexture {
    const size = 128;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;

    const grad = ctx.createRadialGradient(size / 2, size / 2, 2, size / 2, size / 2, size / 2);
    grad.addColorStop(0, 'rgba(255, 248, 220, 0.95)');
    grad.addColorStop(0.32, 'rgba(255, 210, 120, 0.45)');
    grad.addColorStop(1, 'rgba(255, 160, 60, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  private buildChibiGradientTexture(): THREE.CanvasTexture {
    const w = 128;
    const h = 128;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d')!;

    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, '#ffffff');
    grad.addColorStop(0.55, '#f6f3ee');
    grad.addColorStop(1, '#dfd6c8');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }
}
