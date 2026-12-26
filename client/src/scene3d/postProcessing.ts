import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { SMAAPass } from 'three/examples/jsm/postprocessing/SMAAPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { FXAAShader } from 'three/examples/jsm/shaders/FXAAShader.js';
import type { QualitySettings } from './renderQuality';

/**
 * GTAOPass subclass that hides sprites, transparent glass, volumetric cones,
 * contact shadow planes, and particles (flagged with `userData.skipGtao = true`)
 * so they never pollute the depth/normal ambient occlusion pass.
 */
class FilteredGTAOPass extends GTAOPass {
  override overrideVisibility(): void {
    super.overrideVisibility();
    this.scene.traverse((object) => {
      const isSprite = object instanceof THREE.Sprite;
      if (isSprite || object.userData['skipGtao'] === true) {
        object.visible = false;
      }
    });
  }

  disposeResources(): void {
    this.gtaoNoiseTexture.dispose();
    this.pdNoiseTexture.dispose();
    this.gtaoRenderTarget.dispose();
    this.pdRenderTarget.dispose();
    this.normalMaterial.dispose();
    this.gtaoMaterial.dispose();
    this.pdMaterial.dispose();
    this.copyMaterial.dispose();
    this.depthRenderMaterial.dispose();
    this.blendMaterial.dispose();
    this.depthTexture.dispose();
    this.fsQuad.dispose();
  }
}

const CinematicGradeShader = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    uModalDim: { value: 0 },
    uDofAmount: { value: 0 },
    uFocusCenter: { value: new THREE.Vector2(0.5, 0.48) },
    uResolution: { value: new THREE.Vector2(1280, 720) },
    uVignette: { value: 0.16 }
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uModalDim;
    uniform float uDofAmount;
    uniform vec2 uFocusCenter;
    uniform vec2 uResolution;
    uniform float uVignette;
    varying vec2 vUv;

    void main() {
      vec4 base = texture2D(tDiffuse, vUv);
      vec3 col = base.rgb;

      if (uDofAmount > 0.002) {
        float aspect = uResolution.x / max(1.0, uResolution.y);
        vec2 diff = (vUv - uFocusCenter) * vec2(aspect, 1.0);
        float coc = smoothstep(0.24, 0.72, length(diff)) * uDofAmount;
        if (coc > 0.01) {
          vec2 radius = (coc * 4.5) / max(vec2(1.0), uResolution);
          vec3 acc = col * 0.2;
          acc += texture2D(tDiffuse, vUv + radius * vec2(1.0, 0.0)).rgb * 0.1;
          acc += texture2D(tDiffuse, vUv + radius * vec2(-1.0, 0.0)).rgb * 0.1;
          acc += texture2D(tDiffuse, vUv + radius * vec2(0.0, 1.0)).rgb * 0.1;
          acc += texture2D(tDiffuse, vUv + radius * vec2(0.0, -1.0)).rgb * 0.1;
          acc += texture2D(tDiffuse, vUv + radius * vec2(0.707, 0.707)).rgb * 0.1;
          acc += texture2D(tDiffuse, vUv + radius * vec2(-0.707, 0.707)).rgb * 0.1;
          acc += texture2D(tDiffuse, vUv + radius * vec2(0.707, -0.707)).rgb * 0.1;
          acc += texture2D(tDiffuse, vUv + radius * vec2(-0.707, -0.707)).rgb * 0.1;
          col = acc;
        }
      }

      // Soft cinema vignette
      vec2 vDist = (vUv - 0.5) * 1.45;
      float vig = clamp(1.0 - dot(vDist, vDist) * uVignette, 0.55, 1.0);
      col *= vig;

      // Subtle dim & desaturation while a modal is open (keeps depth readable)
      if (uModalDim > 0.001) {
        float luma = dot(col, vec3(0.299, 0.587, 0.114));
        col = mix(col, vec3(luma), uModalDim * 0.36);
        col *= mix(1.0, 0.70, uModalDim);
      }

      gl_FragColor = vec4(col, base.a);
    }
  `
};

export class PostProcessingPipeline {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;

  private composer: EffectComposer | null = null;
  private renderTarget: THREE.WebGLRenderTarget | null = null;
  private renderPass: RenderPass | null = null;
  private gtaoPass: FilteredGTAOPass | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private outputPass: OutputPass | null = null;
  private gradePass: ShaderPass | null = null;
  private fxaaPass: ShaderPass | null = null;
  private smaaPass: SMAAPass | null = null;

  constructor(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    camera: THREE.PerspectiveCamera
  ) {
    this.renderer = renderer;
    this.scene = scene;
    this.camera = camera;
  }

  configure(
    settings: QualitySettings,
    width: number,
    height: number,
    pixelRatio: number
  ): void {
    this.dispose();
    if (!settings.postProcessing) return;

    const w = Math.max(1, Math.floor(width));
    const h = Math.max(1, Math.floor(height));
    const pr = Math.max(1, pixelRatio);
    const rtW = Math.max(1, Math.floor(w * pr));
    const rtH = Math.max(1, Math.floor(h * pr));

    const gl = this.renderer.getContext();
    const supportsHalfFloat =
      this.renderer.capabilities.isWebGL2 ||
      gl.getExtension('OES_texture_half_float') !== null;

    this.renderTarget = new THREE.WebGLRenderTarget(rtW, rtH, {
      type: supportsHalfFloat ? THREE.HalfFloatType : THREE.UnsignedByteType,
      samples: 0
    });

    const composer = new EffectComposer(this.renderer, this.renderTarget);
    composer.setPixelRatio(pr);
    composer.setSize(w, h);
    this.composer = composer;

    this.renderPass = new RenderPass(this.scene, this.camera);
    composer.addPass(this.renderPass);

    if (settings.aoMode === 'gtao' && settings.gtaoSamples > 0) {
      try {
        const gtao = new FilteredGTAOPass(this.scene, this.camera, w, h);
        gtao.output = GTAOPass.OUTPUT.Default;
        gtao.blendIntensity = 0.38;
        gtao.updateGtaoMaterial({
          radius: 0.36,
          distanceExponent: 1.8,
          thickness: 0.9,
          scale: 1.0,
          samples: settings.gtaoSamples
        });
        gtao.updatePdMaterial({
          lumaPhi: 10,
          depthPhi: 2,
          normalPhi: 3,
          radius: 6,
          rings: 2,
          samples: 8
        });
        this.gtaoPass = gtao;
        composer.addPass(gtao);
      } catch (err) {
        console.warn('[PostProcessing] GTAOPass unavailable, skipping AO pass:', err);
        this.gtaoPass = null;
      }
    }

    if (settings.bloomEnabled) {
      this.bloomPass = new UnrealBloomPass(
        new THREE.Vector2(w, h),
        settings.bloomStrength,
        settings.bloomRadius,
        settings.bloomThreshold
      );
      composer.addPass(this.bloomPass);
    }

    this.outputPass = new OutputPass();
    composer.addPass(this.outputPass);

    this.gradePass = new ShaderPass(CinematicGradeShader);
    const gradeRes = this.gradePass.uniforms['uResolution']?.value;
    if (gradeRes instanceof THREE.Vector2) {
      gradeRes.set(rtW, rtH);
    }
    composer.addPass(this.gradePass);

    if (settings.aaMode === 'fxaa') {
      const fxaa = new ShaderPass(FXAAShader);
      const resUniform = fxaa.uniforms['resolution']?.value;
      if (resUniform instanceof THREE.Vector2) {
        resUniform.set(1 / rtW, 1 / rtH);
      }
      this.fxaaPass = fxaa;
      composer.addPass(fxaa);
    } else if (settings.aaMode === 'smaa') {
      this.smaaPass = new SMAAPass(rtW, rtH);
      composer.addPass(this.smaaPass);
    }
  }

  setGradeState(
    modalDim: number,
    dofAmount: number,
    vignette: number,
    focusX = 0.5,
    focusY = 0.48
  ): void {
    if (!this.gradePass) return;
    const u = this.gradePass.uniforms;
    if (u['uModalDim']) u['uModalDim'].value = modalDim;
    if (u['uDofAmount']) u['uDofAmount'].value = dofAmount;
    if (u['uVignette']) u['uVignette'].value = vignette;
    const focus = u['uFocusCenter']?.value;
    if (focus instanceof THREE.Vector2) {
      focus.set(focusX, focusY);
    }
  }

  setSize(width: number, height: number, pixelRatio: number): void {
    if (!this.composer) return;
    const w = Math.max(1, Math.floor(width));
    const h = Math.max(1, Math.floor(height));
    const pr = Math.max(1, pixelRatio);
    const rtW = Math.max(1, Math.floor(w * pr));
    const rtH = Math.max(1, Math.floor(h * pr));

    this.composer.setPixelRatio(pr);
    this.composer.setSize(w, h);

    if (this.gradePass) {
      const gradeRes = this.gradePass.uniforms['uResolution']?.value;
      if (gradeRes instanceof THREE.Vector2) {
        gradeRes.set(rtW, rtH);
      }
    }
    if (this.fxaaPass) {
      const resUniform = this.fxaaPass.uniforms['resolution']?.value;
      if (resUniform instanceof THREE.Vector2) {
        resUniform.set(1 / rtW, 1 / rtH);
      }
    }
  }

  render(): boolean {
    if (!this.composer) return false;
    this.composer.render();
    return true;
  }

  dispose(): void {
    if (this.gtaoPass) {
      this.gtaoPass.disposeResources();
      this.gtaoPass = null;
    }
    if (this.bloomPass) {
      this.bloomPass.dispose();
      this.bloomPass = null;
    }
    if (this.outputPass) {
      this.outputPass.material.dispose();
      this.outputPass.fsQuad.dispose();
      this.outputPass = null;
    }
    if (this.gradePass) {
      this.gradePass.material.dispose();
      this.gradePass.fsQuad.dispose();
      this.gradePass = null;
    }
    if (this.fxaaPass) {
      this.fxaaPass.material.dispose();
      this.fxaaPass.fsQuad.dispose();
      this.fxaaPass = null;
    }
    if (this.smaaPass) {
      this.smaaPass.edgesRT.dispose();
      this.smaaPass.weightsRT.dispose();
      this.smaaPass.areaTexture.dispose();
      this.smaaPass.searchTexture.dispose();
      this.smaaPass.materialEdges.dispose();
      this.smaaPass.materialWeights.dispose();
      this.smaaPass.materialBlend.dispose();
      this.smaaPass.fsQuad.dispose();
      this.smaaPass = null;
    }
    this.renderPass = null;
    if (this.composer) {
      this.composer.dispose();
      this.composer = null;
    }
    if (this.renderTarget) {
      this.renderTarget.dispose();
      this.renderTarget = null;
    }
  }
}
