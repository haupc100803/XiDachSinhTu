import * as THREE from 'three';
import type { SanitizedGameState, SanitizedPlayerState } from '@xidach/shared';
import {
  createAnimalModel,
  disposeAnimalGeometryPool,
  updateRigCards,
  type AnimalRig
} from './createAnimalModel';
import {
  applyEnvironmentQuality,
  createEnvironment,
  type EnvironmentRig
} from './createEnvironment';
import { MaterialFactory } from './materialFactory';
import { PostProcessingPipeline } from './postProcessing';
import {
  FpsAdaptiveMonitor,
  getQualitySettings,
  type GraphicsPreset,
  type QualitySettings
} from './renderQuality';

export interface SceneShotState {
  readonly targetId: string;
  readonly status: 'aiming' | 'spinning' | 'result';
  readonly fired: boolean | null;
}

export interface SceneUpdatePayload {
  readonly game: SanitizedGameState;
  readonly selfId: string;
  readonly inTableRevealWait: boolean;
  readonly isModalOpen: boolean;
  readonly reduceMotion: boolean;
  readonly shot: SceneShotState | null;
}

export interface TableSceneOptions {
  readonly initialPreset: GraphicsPreset;
  readonly onPresetAutoChanged?: (preset: GraphicsPreset) => void;
}

interface Particle3D {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  scaleGrow: number;
}

function dampAlpha(speed: number, dt: number): number {
  return 1 - Math.exp(-speed * dt);
}

const BASE_EXPOSURE = 1.08;
const MODAL_EXPOSURE = 0.82;

export class TableSceneController {
  private readonly container: HTMLElement;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly resizeObserver: ResizeObserver;
  private readonly materials: MaterialFactory;
  private readonly postProcessing: PostProcessingPipeline;
  private readonly fpsMonitor = new FpsAdaptiveMonitor();
  private readonly onPresetAutoChanged?: (preset: GraphicsPreset) => void;

  private qualitySettings: QualitySettings;
  private env: EnvironmentRig;
  private rigs = new Map<string, AnimalRig>();
  private anchorElements = new Map<string, HTMLElement>();
  private particles: Particle3D[] = [];
  private sharedSmokeGeo = new THREE.SphereGeometry(0.14, 10, 8);
  private sharedSparkGeo = new THREE.OctahedronGeometry(0.09, 0);
  private dustDummy = new THREE.Object3D();

  private currentState: SceneUpdatePayload | null = null;
  private lastShotKey: string | null = null;
  private cameraShake = 0;
  private pointerYawOffset = 0;
  private pointerPitchOffset = 0;
  private isDragging = false;
  private dragStartX = 0;
  private dragStartY = 0;
  private dragBaseYaw = 0;

  private currentModalDim = 0;
  private currentDofAmount = 0;

  // Pre-allocated scratch vectors (zero per-frame GC allocation)
  private currentCamPos = new THREE.Vector3();
  private currentLookAt = new THREE.Vector3();
  private desiredCamPos = new THREE.Vector3();
  private desiredLookAt = new THREE.Vector3();
  private activeWorldPos = new THREE.Vector3();
  private targetHeadWorld = new THREE.Vector3();
  private localTargetPos = new THREE.Vector3();
  private tmpDir = new THREE.Vector3();
  private tmpProj = new THREE.Vector3();
  private tmpOrigin = new THREE.Vector3();

  private rafId = 0;
  private lastFrameTime = performance.now();
  private elapsedSec = 0;
  private disposed = false;

  constructor(container: HTMLElement, options: TableSceneOptions) {
    this.container = container;
    this.onPresetAutoChanged = options.onPresetAutoChanged;
    this.qualitySettings = getQualitySettings(options.initialPreset);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x0a1524);
    this.scene.fog = new THREE.FogExp2(0x0a1524, 0.02);

    const width = Math.max(1, container.clientWidth);
    const height = Math.max(1, container.clientHeight);
    this.camera = new THREE.PerspectiveCamera(45, width / height, 0.1, 45);
    this.scene.add(this.camera);

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.qualitySettings.postProcessing,
      powerPreference: 'high-performance'
    });
    const pixelRatio = Math.min(window.devicePixelRatio || 1, this.qualitySettings.pixelRatioMax);
    this.renderer.setPixelRatio(pixelRatio);
    this.renderer.setSize(width, height);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = BASE_EXPOSURE;
    container.appendChild(this.renderer.domElement);
    this.renderer.domElement.className = 'table-3d-canvas';

    this.materials = new MaterialFactory(this.renderer);
    this.materials.setAnisotropy(
      this.qualitySettings.anisotropy,
      this.renderer.capabilities.getMaxAnisotropy()
    );
    this.scene.environment = this.materials.envMap;
    this.scene.environmentIntensity = this.qualitySettings.envMapIntensity;

    this.env = createEnvironment(2.65, this.materials, this.qualitySettings);
    this.scene.add(this.env.group);
    this.camera.add(this.env.fpRevolverGroup);

    this.postProcessing = new PostProcessingPipeline(this.renderer, this.scene, this.camera);
    this.postProcessing.configure(this.qualitySettings, width, height, pixelRatio);

    this.currentCamPos.set(0, 2.46, this.env.seatRadius + 0.45);
    this.currentLookAt.set(0, 1.4, -0.35);
    this.camera.position.copy(this.currentCamPos);
    this.camera.lookAt(this.currentLookAt);

    const canvas = this.renderer.domElement;
    canvas.addEventListener('pointerdown', this.handlePointerDown);
    window.addEventListener('pointermove', this.handlePointerMove);
    window.addEventListener('pointerup', this.handlePointerUp);
    window.addEventListener('pointercancel', this.handlePointerUp);

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(container);

    this.lastFrameTime = performance.now();
    this.fpsMonitor.reset(this.lastFrameTime);
    this.rafId = window.requestAnimationFrame(this.animate);
  }

  setGraphicsPreset(preset: GraphicsPreset, resetAdaptive = true): void {
    if (this.disposed) return;
    if (preset === this.qualitySettings.preset && !resetAdaptive) return;

    const settings = getQualitySettings(preset);
    this.qualitySettings = settings;
    if (resetAdaptive) {
      this.fpsMonitor.reset(performance.now());
    }

    const width = Math.max(1, this.container.clientWidth);
    const height = Math.max(1, this.container.clientHeight);
    const pixelRatio = Math.min(window.devicePixelRatio || 1, settings.pixelRatioMax);

    this.renderer.setPixelRatio(pixelRatio);
    this.renderer.setSize(width, height);
    this.materials.setAnisotropy(
      settings.anisotropy,
      this.renderer.capabilities.getMaxAnisotropy()
    );
    this.scene.environmentIntensity = settings.envMapIntensity;
    applyEnvironmentQuality(this.env, settings);
    this.postProcessing.configure(settings, width, height, pixelRatio);
  }

  registerAnchorElement(playerId: string, el: HTMLElement | null): void {
    if (el) {
      this.anchorElements.set(playerId, el);
    } else {
      this.anchorElements.delete(playerId);
    }
  }

  triggerEmoteBounce(playerId: string): void {
    const rig = this.rigs.get(playerId);
    if (rig) {
      rig.emoteBounce = 1.0;
    }
  }

  update(payload: SceneUpdatePayload): void {
    this.currentState = payload;
    const { game, selfId, shot } = payload;

    const desiredRadius = game.players.length > 5 ? 3.55 : game.players.length > 3 ? 2.95 : 2.55;
    if (Math.abs(desiredRadius - this.env.tableRadius) > 0.05) {
      this.camera.remove(this.env.fpRevolverGroup);
      this.scene.remove(this.env.group);
      this.env.dispose();
      this.env = createEnvironment(desiredRadius, this.materials, this.qualitySettings);
      this.scene.add(this.env.group);
      this.camera.add(this.env.fpRevolverGroup);
    }

    const sorted = game.players.slice().sort((a, b) => a.seatIndex - b.seatIndex);
    const selfIdx = sorted.findIndex((p) => p.id === selfId);
    const total = Math.max(1, sorted.length);
    const aliveIds = new Set<string>();

    const opponents: SanitizedPlayerState[] = [];
    if (selfIdx === -1) {
      opponents.push(...sorted);
    } else {
      for (let offset = 1; offset < total; offset += 1) {
        const p = sorted[(selfIdx + offset) % total];
        if (p) opponents.push(p);
      }
    }

    const oppCount = opponents.length;
    const maxSpread = oppCount <= 2 ? Math.PI * 0.44 : oppCount <= 4 ? Math.PI * 0.6 : Math.PI * 0.7;

    opponents.forEach((player, idx) => {
      aliveIds.add(player.id);
      const t = oppCount === 1 ? 0 : (idx / (oppCount - 1)) * 2 - 1;
      const angle = Math.PI + t * maxSpread;

      let rig = this.rigs.get(player.id);
      if (!rig || rig.characterId !== player.characterId) {
        if (rig) {
          this.scene.remove(rig.root);
          rig.dispose();
        }
        rig = createAnimalModel(player.characterId, this.materials, idx);
        this.rigs.set(player.id, rig);
        this.scene.add(rig.root);
      }

      const sx = Math.sin(angle) * this.env.seatRadius;
      const sz = Math.cos(angle) * this.env.seatRadius;
      rig.root.position.set(sx, 0, sz);
      rig.root.rotation.y = Math.atan2(-sx, -sz);

      rig.normalEyesGroup.visible = player.alive && !rig.isBlinking;
      rig.eyelidsGroup.visible = player.alive && rig.isBlinking;
      rig.koEyesGroup.visible = !player.alive;
      rig.koStarsGroup.visible = !player.alive;

      updateRigCards(rig, player.alive ? player.hand : [], player.cardsRevealed, this.materials);
    });

    for (const [id, rig] of this.rigs.entries()) {
      if (!aliveIds.has(id)) {
        this.scene.remove(rig.root);
        rig.dispose();
        this.rigs.delete(id);
      }
    }

    if (shot && shot.status === 'result' && shot.fired !== null) {
      const shotKey = `${game.roundNumber}:${shot.targetId}:${shot.fired}:${game.roundPenalties.length}`;
      if (shotKey !== this.lastShotKey) {
        this.lastShotKey = shotKey;
        this.fillShotMuzzlePosition(shot.targetId, selfId, this.tmpOrigin);
        this.spawnShotParticles(this.tmpOrigin, shot.fired);
        if (shot.fired && !payload.reduceMotion) {
          this.cameraShake = 1.0;
        }
      }
    } else if (!shot) {
      this.lastShotKey = null;
    }

    this.env.deckGroup.visible = game.deckCount > 0;
  }

  private fillShotMuzzlePosition(targetId: string, selfId: string, out: THREE.Vector3): void {
    if (targetId === selfId) {
      this.env.fpRevolver.muzzleAnchor.getWorldPosition(out);
      return;
    }
    const rig = this.rigs.get(targetId);
    if (rig) {
      rig.revolver.muzzleAnchor.getWorldPosition(out);
      return;
    }
    out.set(0, 1.8, 0);
  }

  private spawnShotParticles(origin: THREE.Vector3, fired: boolean): void {
    const count = fired ? 24 : 12;
    for (let i = 0; i < count; i += 1) {
      const isSpark = fired && i % 2 === 0;
      const mat = new THREE.MeshBasicMaterial({
        color: isSpark ? (i % 4 === 0 ? 0xfde047 : 0xf97316) : 0xe2e8f0,
        transparent: true,
        opacity: isSpark ? 1 : 0.85
      });
      const mesh = new THREE.Mesh(isSpark ? this.sharedSparkGeo : this.sharedSmokeGeo, mat);
      mesh.position.copy(origin);
      mesh.userData['skipGtao'] = true;
      this.scene.add(mesh);

      const speed = isSpark ? 2.0 + Math.random() * 2.5 : 0.7 + Math.random() * 1.1;
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.random() * Math.PI;
      this.particles.push({
        mesh,
        vx: Math.sin(phi) * Math.cos(theta) * speed,
        vy: Math.abs(Math.cos(phi)) * speed * 0.9 + 0.45,
        vz: Math.sin(phi) * Math.sin(theta) * speed,
        life: 0,
        maxLife: isSpark ? 0.85 : 1.15,
        scaleGrow: isSpark ? -0.4 : 2.1
      });
    }
  }

  private handleResize(): void {
    if (this.disposed) return;
    const width = Math.max(1, this.container.clientWidth);
    const height = Math.max(1, this.container.clientHeight);
    const pixelRatio = Math.min(window.devicePixelRatio || 1, this.qualitySettings.pixelRatioMax);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setPixelRatio(pixelRatio);
    this.renderer.setSize(width, height);
    this.postProcessing.setSize(width, height, pixelRatio);
  }

  private handlePointerDown = (e: PointerEvent) => {
    this.isDragging = true;
    this.dragStartX = e.clientX;
    this.dragStartY = e.clientY;
    this.dragBaseYaw = this.pointerYawOffset;
  };

  private handlePointerMove = (e: PointerEvent) => {
    if (!this.isDragging) return;
    const dx = e.clientX - this.dragStartX;
    const dy = e.clientY - this.dragStartY;
    const nextYaw = this.dragBaseYaw - dx * 0.004;
    this.pointerYawOffset = Math.max(-0.58, Math.min(0.58, nextYaw));
    this.pointerPitchOffset = Math.max(-0.18, Math.min(0.24, dy * 0.002));
  };

  private handlePointerUp = () => {
    this.isDragging = false;
  };

  private animate = (nowMs: number) => {
    if (this.disposed) return;
    const rawDt = (nowMs - this.lastFrameTime) / 1000;
    const dt = Math.min(0.05, Math.max(0.001, rawDt));
    this.lastFrameTime = nowMs;
    this.elapsedSec += dt;

    // Adaptive FPS downgrade check
    const suggestedPreset = this.fpsMonitor.recordFrame(rawDt, nowMs, this.qualitySettings.preset);
    if (suggestedPreset) {
      this.setGraphicsPreset(suggestedPreset, false);
      this.onPresetAutoChanged?.(suggestedPreset);
    }

    const state = this.currentState;
    const reduceMotion = state?.reduceMotion ?? false;
    const t = this.elapsedSec;

    // Gentle Hội An lantern sway & floating tavern dust motes
    if (!reduceMotion) {
      for (let i = 0; i < this.env.lanterns.length; i += 1) {
        const lantern = this.env.lanterns[i]!;
        lantern.rotation.z = Math.sin(t * 1.1 + i * 0.9) * 0.055;
      }
      if (this.env.dustMotesMesh.visible) {
        const seeds = this.env.dustMoteSeeds;
        for (let i = 0; i < seeds.length; i += 1) {
          const s = seeds[i]!;
          this.dustDummy.position.set(
            s.x + Math.sin(t * s.speed + s.phase) * 0.14,
            s.y + Math.cos(t * s.speed * 0.7 + s.phase) * 0.16,
            s.z + Math.cos(t * s.speed * 0.9 + s.phase) * 0.12
          );
          this.dustDummy.scale.setScalar(s.scale * (0.85 + Math.sin(t * 1.8 + s.phase) * 0.15));
          this.dustDummy.updateMatrix();
          this.env.dustMotesMesh.setMatrixAt(i, this.dustDummy.matrix);
        }
        this.env.dustMotesMesh.instanceMatrix.needsUpdate = true;
      }
    }

    const baseCamZ = this.env.seatRadius + 0.45;
    this.desiredCamPos.set(0, 2.46, baseCamZ);
    this.desiredLookAt.set(0, 1.4, -0.35);

    let desiredAmbient = 0.42;
    let desiredFill = 1.45;
    let desiredRim = 0.78;
    let desiredSpot = 0;
    let desiredModalDim = 0;
    let desiredDof = 0;

    if (state) {
      const { game, selfId, inTableRevealWait, isModalOpen, shot } = state;
      desiredModalDim = isModalOpen ? 1 : 0;

      if (!this.isDragging) {
        const relax = dampAlpha(1.8, dt);
        this.pointerYawOffset = THREE.MathUtils.lerp(this.pointerYawOffset, 0, relax);
        this.pointerPitchOffset = THREE.MathUtils.lerp(this.pointerPitchOffset, 0, relax);
      }

      if (shot) {
        desiredAmbient = 0.2;
        desiredFill = 0.34;
        desiredRim = 0.46;
        desiredSpot = 24;
        if (this.qualitySettings.cinematicDof && !reduceMotion) {
          desiredDof = 0.52;
        }

        if (shot.targetId === selfId) {
          this.env.fpRevolverGroup.visible = true;
          const shakeAmp = shot.status === 'aiming' ? 0.012 : 0.022;
          const sx = reduceMotion ? 0 : Math.sin(t * 36) * shakeAmp;
          const sy = reduceMotion ? 0 : Math.cos(t * 42) * shakeAmp;
          this.env.fpRevolverGroup.position.set(0.42 + sx, -0.26 + sy, -0.95);
          if (shot.status === 'spinning') {
            this.env.fpRevolver.cylinder.rotation.z += dt * 22;
          }
          this.env.spotTarget.position.set(0, 1.4, baseCamZ - 1.2);
          this.desiredCamPos.set(0, 2.25, baseCamZ - 0.1);
          this.desiredLookAt.set(0, 1.56, -0.35);
        } else {
          this.env.fpRevolverGroup.visible = false;
          const targetRig = this.rigs.get(shot.targetId);
          if (targetRig) {
            targetRig.headGroup.getWorldPosition(this.targetHeadWorld);
            this.env.spotTarget.position.copy(this.targetHeadWorld);

            this.tmpDir.copy(this.targetHeadWorld).setY(0).normalize();
            this.desiredCamPos.set(
              this.targetHeadWorld.x - this.tmpDir.x * 2.5 + this.tmpDir.z * 0.42,
              this.targetHeadWorld.y + 0.32,
              this.targetHeadWorld.z - this.tmpDir.z * 2.5 - this.tmpDir.x * 0.42
            );
            this.desiredLookAt.set(
              this.targetHeadWorld.x,
              this.targetHeadWorld.y - 0.04,
              this.targetHeadWorld.z
            );
          }
        }
      } else {
        this.env.fpRevolverGroup.visible = false;

        if (inTableRevealWait) {
          this.desiredCamPos.set(0, 3.35, baseCamZ + 0.55);
          this.desiredLookAt.set(0, 1.15, -0.15);
        } else {
          const activeId = game.currentTurnPlayerId;
          // Subtle 5-8% camera push-in toward active turn (skipped when reduceMotion is on)
          if (!reduceMotion && activeId) {
            if (activeId !== selfId) {
              const activeRig = this.rigs.get(activeId);
              if (activeRig) {
                this.desiredCamPos.x = activeRig.root.position.x * 0.06;
                this.desiredCamPos.z = baseCamZ * 0.94;
                this.desiredCamPos.y = 2.42;
                this.desiredLookAt.set(
                  activeRig.root.position.x * 0.24,
                  1.48,
                  -0.35 + activeRig.root.position.z * 0.08
                );
              }
            } else if (game.phase === 'PLAYER_TURN' || game.phase === 'DEALER_TURN') {
              this.desiredCamPos.z = baseCamZ * 0.95;
              this.desiredCamPos.y = 2.4;
            }
          } else if (activeId && activeId !== selfId) {
            const activeRig = this.rigs.get(activeId);
            if (activeRig) {
              this.desiredLookAt.set(
                activeRig.root.position.x * 0.22,
                1.46,
                -0.35 + activeRig.root.position.z * 0.06
              );
            }
          }

          this.desiredLookAt.x += Math.sin(this.pointerYawOffset) * 3.1;
          this.desiredLookAt.y += this.pointerPitchOffset * 1.8;
        }
      }

      const activeId = shot ? shot.targetId : game.currentTurnPlayerId;
      this.activeWorldPos.set(0, 1.65, baseCamZ);
      if (activeId && activeId !== selfId) {
        const activeRig = this.rigs.get(activeId);
        if (activeRig) {
          activeRig.headGroup.getWorldPosition(this.activeWorldPos);
        }
      }

      const rigLerp = dampAlpha(6.0, dt);

      for (const [playerId, rig] of this.rigs.entries()) {
        const player = game.players.find((p) => p.id === playerId);
        if (!player) continue;

        const isShotTarget = shot !== null && shot.targetId === playerId;

        if (!player.alive) {
          rig.currentTorsoPitch = THREE.MathUtils.lerp(rig.currentTorsoPitch, 0.96, rigLerp);
          rig.currentHeadYaw = THREE.MathUtils.lerp(rig.currentHeadYaw, 0.14, rigLerp);
          rig.currentHeadPitch = THREE.MathUtils.lerp(rig.currentHeadPitch, 0.2, rigLerp);
          rig.currentHeadRoll = THREE.MathUtils.lerp(rig.currentHeadRoll, 0.26, rigLerp);
          rig.koStarsGroup.rotation.y += dt * 3.0;
          rig.revolverArmGroup.visible = false;
          rig.eyelidsGroup.visible = false;
        } else {
          // Periodic natural blinking
          rig.blinkTimer -= dt;
          if (rig.blinkTimer <= 0) {
            if (!rig.isBlinking) {
              rig.isBlinking = true;
              rig.blinkTimer = 0.12;
            } else {
              rig.isBlinking = false;
              rig.blinkTimer = 2.4 + Math.random() * 3.2;
            }
            rig.normalEyesGroup.visible = !rig.isBlinking;
            rig.eyelidsGroup.visible = rig.isBlinking;
          }

          rig.currentTorsoPitch = THREE.MathUtils.lerp(rig.currentTorsoPitch, 0, rigLerp);

          const idleYaw = reduceMotion ? 0 : Math.sin(t * 0.9 + rig.seedOffset) * 0.22;
          const idlePitch = reduceMotion ? 0 : Math.sin(t * 1.4 + rig.seedOffset) * 0.055;
          const idleRoll = reduceMotion ? 0 : Math.cos(t * 0.78 + rig.seedOffset) * 0.06;

          let targetYaw = idleYaw;
          let targetPitch = idlePitch;
          let targetRoll = idleRoll;
          let targetBrowAngle = player.stakes > 1 ? 0.22 : 0;

          if (isShotTarget) {
            const shiver = reduceMotion ? 0 : Math.sin(t * 34) * 0.05;
            targetYaw = shiver;
            targetPitch = -0.05;
            targetRoll = reduceMotion ? 0 : Math.sin(t * 22) * 0.04;
            targetBrowAngle = -0.32;
            rig.revolverArmGroup.visible = true;
            rig.currentArmRaise = THREE.MathUtils.lerp(rig.currentArmRaise, 1, rigLerp);
            rig.revolverArmGroup.rotation.x = -0.45 * rig.currentArmRaise;
            rig.revolverArmGroup.rotation.z =
              0.22 * rig.currentArmRaise + (reduceMotion ? 0 : Math.sin(t * 30) * 0.03);
            if (shot.status === 'spinning') {
              rig.revolver.cylinder.rotation.z += dt * 24;
            }
          } else {
            rig.revolverArmGroup.visible = false;
            rig.currentArmRaise = 0;

            if (activeId && activeId !== playerId) {
              this.localTargetPos.copy(this.activeWorldPos);
              rig.root.worldToLocal(this.localTargetPos);
              const lookAngle = Math.atan2(
                this.localTargetPos.x,
                Math.max(0.2, this.localTargetPos.z)
              );
              targetYaw = Math.max(-0.85, Math.min(0.85, lookAngle * 0.78)) + idleYaw * 0.3;
              targetPitch = idlePitch + 0.03;
            } else if (activeId === playerId) {
              targetPitch = 0.2 + idlePitch * 0.4;
              targetYaw = idleYaw * 0.4;
            }
          }

          rig.currentHeadYaw = THREE.MathUtils.lerp(rig.currentHeadYaw, targetYaw, rigLerp);
          rig.currentHeadPitch = THREE.MathUtils.lerp(rig.currentHeadPitch, targetPitch, rigLerp);
          rig.currentHeadRoll = THREE.MathUtils.lerp(rig.currentHeadRoll, targetRoll, rigLerp);
          rig.currentBrowAngle = THREE.MathUtils.lerp(rig.currentBrowAngle, targetBrowAngle, rigLerp);
          rig.leftBrow.rotation.z = rig.currentBrowAngle;
          rig.rightBrow.rotation.z = -rig.currentBrowAngle;

          // Subtle ear twitching in idle + lively bounce on emote
          const earPhase = Math.sin(t * 2.1 + rig.seedOffset * 1.9);
          const earBurst = earPhase > 0.88 ? (earPhase - 0.88) * 0.9 : 0;
          const earBounce = rig.emoteBounce * Math.sin(rig.emoteBounce * Math.PI * 4) * 0.2;
          const earWiggle = reduceMotion ? 0 : earBurst + earBounce;
          rig.leftEarPivot.rotation.z = rig.baseLeftEarZ + earWiggle;
          rig.rightEarPivot.rotation.z = rig.baseRightEarZ - earWiggle * 0.85;
        }

        if (rig.emoteBounce > 0.01) {
          rig.emoteBounce = Math.max(0, rig.emoteBounce - dt * 1.9);
        }
        const bounceY = Math.sin(rig.emoteBounce * Math.PI * 3) * rig.emoteBounce * 0.15;
        const breatheY =
          player.alive && !reduceMotion ? Math.sin(t * 1.9 + rig.seedOffset) * 0.022 : 0;

        rig.torsoGroup.position.y = 0.46 + breatheY + bounceY;
        rig.torsoGroup.rotation.x = rig.currentTorsoPitch;
        rig.headGroup.rotation.set(rig.currentHeadPitch, rig.currentHeadYaw, rig.currentHeadRoll);
      }
    }

    // Frame-rate independent smooth exponential camera damping
    const camLerp = reduceMotion ? 1 : dampAlpha(4.8, dt);
    this.currentCamPos.lerp(this.desiredCamPos, camLerp);
    this.currentLookAt.lerp(this.desiredLookAt, camLerp);

    let shakeX = 0;
    let shakeY = 0;
    if (this.cameraShake > 0.01 && !reduceMotion) {
      shakeX = (Math.random() - 0.5) * this.cameraShake * 0.16;
      shakeY = (Math.random() - 0.5) * this.cameraShake * 0.16;
      this.cameraShake = Math.max(0, this.cameraShake - dt * 2.8);
    } else if (reduceMotion) {
      this.cameraShake = 0;
    }

    this.camera.position.set(
      this.currentCamPos.x + shakeX,
      this.currentCamPos.y + shakeY,
      this.currentCamPos.z
    );
    this.camera.lookAt(this.currentLookAt);

    const lightLerp = dampAlpha(4.8, dt);
    this.env.ambientLight.intensity = THREE.MathUtils.lerp(
      this.env.ambientLight.intensity,
      desiredAmbient,
      lightLerp
    );
    this.env.fillLight.intensity = THREE.MathUtils.lerp(
      this.env.fillLight.intensity,
      desiredFill,
      lightLerp
    );
    this.env.rimLight.intensity = THREE.MathUtils.lerp(
      this.env.rimLight.intensity,
      desiredRim,
      lightLerp
    );
    this.env.penaltySpotlight.intensity = THREE.MathUtils.lerp(
      this.env.penaltySpotlight.intensity,
      desiredSpot,
      lightLerp
    );

    const gradeLerp = reduceMotion ? 1 : dampAlpha(6.0, dt);
    this.currentModalDim = THREE.MathUtils.lerp(this.currentModalDim, desiredModalDim, gradeLerp);
    this.currentDofAmount = THREE.MathUtils.lerp(this.currentDofAmount, desiredDof, gradeLerp);

    for (let i = this.particles.length - 1; i >= 0; i -= 1) {
      const p = this.particles[i]!;
      p.life += dt;
      if (p.life >= p.maxLife) {
        this.scene.remove(p.mesh);
        (p.mesh.material as THREE.Material).dispose();
        this.particles.splice(i, 1);
        continue;
      }
      const progress = p.life / p.maxLife;
      p.mesh.position.x += p.vx * dt;
      p.mesh.position.y += p.vy * dt;
      p.mesh.position.z += p.vz * dt;
      p.vy -= 1.8 * dt;
      p.mesh.scale.setScalar(Math.max(0.05, 1 + progress * p.scaleGrow));
      (p.mesh.material as THREE.MeshBasicMaterial).opacity = 1 - progress;
    }

    if (this.qualitySettings.postProcessing) {
      this.renderer.toneMappingExposure = BASE_EXPOSURE;
      const vignette = state?.shot ? 0.28 : 0.14;
      this.postProcessing.setGradeState(
        this.currentModalDim,
        this.currentDofAmount,
        vignette,
        0.5,
        0.48
      );
      if (!this.postProcessing.render()) {
        this.renderer.render(this.scene, this.camera);
      }
    } else {
      // On Low preset (no composer), gently dim via exposure while a modal is open
      this.renderer.toneMappingExposure = THREE.MathUtils.lerp(
        BASE_EXPOSURE,
        MODAL_EXPOSURE,
        this.currentModalDim
      );
      this.renderer.render(this.scene, this.camera);
    }

    this.projectNameplates();
    this.rafId = window.requestAnimationFrame(this.animate);
  };

  private projectNameplates(): void {
    const width = this.container.clientWidth;
    const height = this.container.clientHeight;
    if (width <= 0 || height <= 0) return;

    const shotTargetId = this.currentState?.shot?.targetId ?? null;

    for (const [playerId, el] of this.anchorElements.entries()) {
      if (shotTargetId !== null && playerId !== shotTargetId) {
        el.style.opacity = '0';
        el.style.pointerEvents = 'none';
        continue;
      }

      const rig = this.rigs.get(playerId);
      if (!rig) {
        el.style.opacity = '0';
        el.style.pointerEvents = 'none';
        continue;
      }

      rig.nameplateAnchor.getWorldPosition(this.tmpProj);
      this.tmpProj.project(this.camera);

      if (this.tmpProj.z > 1) {
        el.style.opacity = '0';
        el.style.pointerEvents = 'none';
        continue;
      }

      const rawX = (this.tmpProj.x * 0.5 + 0.5) * width;
      const rawY = (-this.tmpProj.y * 0.5 + 0.5) * height;
      const clampedX = Math.max(82, Math.min(width - 82, rawX));
      const clampedY = Math.max(64, Math.min(height - 56, rawY));
      el.style.opacity = '1';
      el.style.transform = `translate3d(${clampedX.toFixed(1)}px, ${clampedY.toFixed(1)}px, 0) translate(-50%, -100%)`;
    }
  }

  dispose(): void {
    this.disposed = true;
    window.cancelAnimationFrame(this.rafId);
    this.resizeObserver.disconnect();

    const canvas = this.renderer.domElement;
    canvas.removeEventListener('pointerdown', this.handlePointerDown);
    window.removeEventListener('pointermove', this.handlePointerMove);
    window.removeEventListener('pointerup', this.handlePointerUp);
    window.removeEventListener('pointercancel', this.handlePointerUp);

    for (const p of this.particles) {
      this.scene.remove(p.mesh);
      (p.mesh.material as THREE.Material).dispose();
    }
    this.particles = [];
    this.sharedSmokeGeo.dispose();
    this.sharedSparkGeo.dispose();

    for (const rig of this.rigs.values()) {
      this.scene.remove(rig.root);
      rig.dispose();
    }
    this.rigs.clear();
    disposeAnimalGeometryPool();

    this.camera.remove(this.env.fpRevolverGroup);
    this.scene.remove(this.env.group);
    this.env.dispose();

    this.postProcessing.dispose();
    this.scene.environment = null;
    this.materials.dispose();

    this.renderer.dispose();
    if (canvas.parentElement === this.container) {
      this.container.removeChild(canvas);
    }
  }
}
