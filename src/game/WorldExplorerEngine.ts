import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { downscaleCanvasToJpeg } from '../lib/screenshotGallery';
import type { GenieKeyInput } from '../lib/worldLogic';
import { parseSteerCommand } from '../lib/steerMinimap';
import { WorldAudioSynth } from './audioSynth';
import {
  applyAtmosphereSteerText,
  createDefaultAtmosphereTargets,
  type AtmosphereTargets,
} from './explorerAtmosphere';
import {
  createProceduralTextures,
  createSceneEntityGroup,
  createWorldBeaconSanctuary,
  populateBiomeEnvironment,
  type ProceduralTextureSet,
} from './proceduralModels';
import {
  resolveTaggedCircleCollisions,
  type CollisionTarget,
  type SceneEntitySpec,
} from './sceneEntities';
import {
  clampDt,
  groundHeightAt,
  PLAYER_SPAWN,
  SANCTUARY_POS,
  type ObstacleCircle,
  type WorldGameBlueprint,
} from './worldPalette';

export interface ExplorerTelemetrySnapshot {
  relX: number;
  relZ: number;
  headingRad: number;
  collidedWith: string | null;
}

const _tmpColorA = new THREE.Color();
const _tmpColorB = new THREE.Color();

export class WorldExplorerEngine {
  private container: HTMLElement;
  private blueprint: WorldGameBlueprint;
  private onTelemetry: (snapshot: ExplorerTelemetrySnapshot) => void;

  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private textures: ProceduralTextureSet;
  private worldPhotoTexture: THREE.Texture | null = null;
  private audio = new WorldAudioSynth();
  private isSoftwareGl: boolean;

  private hemiLight: THREE.HemisphereLight;
  private sunLight: THREE.DirectionalLight;
  private fog: THREE.FogExp2;
  private baseFogColor: THREE.Color;
  private baseSkyTopColor: THREE.Color;
  private skyDome!: THREE.Mesh;
  private waterUniforms: { uTime: { value: number } } | null = null;
  private sanctuary!: ReturnType<typeof createWorldBeaconSanctuary>;
  private obstacles: ObstacleCircle[] = [];
  private sceneEntityModels: Array<{
    spec: SceneEntitySpec;
    y: number;
    group: THREE.Group;
    bodyGroup: THREE.Group;
  }> = [];

  private activeKeys = new Set<GenieKeyInput>();
  private playerX = PLAYER_SPAWN.x;
  private playerY = 0;
  private playerZ = PLAYER_SPAWN.z;
  private playerYaw = PLAYER_SPAWN.yaw;
  private playerPitch = 0.04;
  private stepDistance = 0;
  private stepPhase = 0;
  private lastFootstepTick = 0;

  private collisionLabel: string | null = null;
  private collisionLabelTimer = 0;
  private collisionAudioCooldown = 0;

  private atmosphereTargets: AtmosphereTargets = createDefaultAtmosphereTargets();
  private currentFogDensity = 0.011;
  private currentSunIntensity = 1.55;
  private currentExposure = 1.1;
  private currentSunColor = new THREE.Color(0xfff1d6);
  private currentFogColor: THREE.Color;
  private elapsedSessionSec = 0;

  private isDraggingLook = false;
  private lastPointerX = 0;
  private lastPointerY = 0;

  private frameId = 0;
  private isTimerId = false;
  private lastTimeMs = 0;
  private totalTime = 0;
  private telemetryAccum = 0;
  private disposed = false;

  constructor(
    container: HTMLElement,
    blueprint: WorldGameBlueprint,
    onTelemetry: (snapshot: ExplorerTelemetrySnapshot) => void,
  ) {
    this.container = container;
    this.blueprint = blueprint;
    this.onTelemetry = onTelemetry;

    this.isSoftwareGl = (() => {
      try {
        const probe = document.createElement('canvas');
        const gl = probe.getContext('webgl2');
        if (!gl) return true;
        const ext = gl.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
        const gpu = String(gl.getParameter(param));
        gl.getExtension('WEBGL_lose_context')?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      } catch {
        return true;
      }
    })();

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = this.currentExposure;
    this.renderer.setPixelRatio(
      this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2),
    );
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;
    this.renderer.setSize(width, height);
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    container.appendChild(this.renderer.domElement);

    this.baseFogColor = new THREE.Color(blueprint.palette.fogColor);
    this.baseSkyTopColor = new THREE.Color(blueprint.palette.skyTop);
    this.currentFogColor = this.baseFogColor.clone();

    this.scene = new THREE.Scene();
    this.scene.background = this.currentFogColor.clone();
    this.fog = new THREE.FogExp2(this.currentFogColor.getHex(), this.currentFogDensity);
    this.scene.fog = this.fog;

    this.camera = new THREE.PerspectiveCamera(72, width / height, 0.1, 220);
    this.scene.add(this.camera);

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    this.hemiLight = new THREE.HemisphereLight(
      this.baseSkyTopColor.clone(),
      new THREE.Color(blueprint.palette.groundSecondary),
      0.88,
    );
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xfff1d6, this.currentSunIntensity);
    this.sunLight.position.set(28, 42, 22);
    if (!this.isSoftwareGl) {
      this.sunLight.castShadow = true;
      this.sunLight.shadow.mapSize.set(1024, 1024);
      this.sunLight.shadow.camera.near = 2;
      this.sunLight.shadow.camera.far = 110;
      const d = 38;
      this.sunLight.shadow.camera.left = -d;
      this.sunLight.shadow.camera.right = d;
      this.sunLight.shadow.camera.top = d;
      this.sunLight.shadow.camera.bottom = -d;
      this.sunLight.shadow.bias = -0.0005;
      this.sunLight.shadow.normalBias = 0.02;
    }
    this.scene.add(this.sunLight);

    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.textures = createProceduralTextures(blueprint, maxAniso);

    if (blueprint.sourceImageUrl) {
      const loader = new THREE.TextureLoader();
      this.worldPhotoTexture = loader.load(blueprint.sourceImageUrl, (tex) => {
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.anisotropy = maxAniso;
        tex.needsUpdate = true;
      });
      this.worldPhotoTexture.colorSpace = THREE.SRGBColorSpace;
    }

    const envResult = populateBiomeEnvironment({
      scene: this.scene,
      blueprint,
      textures: this.textures,
      isSoftwareGl: this.isSoftwareGl,
    });
    this.obstacles = envResult.obstacles;
    this.waterUniforms = envResult.waterUniforms;
    this.skyDome = envResult.skyDome;

    this.sanctuary = createWorldBeaconSanctuary({
      blueprint,
      textures: this.textures,
      worldPhotoTexture: this.worldPhotoTexture,
    });
    this.scene.add(this.sanctuary.group);
    this.obstacles.push(
      { x: SANCTUARY_POS.x - 2.7, z: SANCTUARY_POS.z - 2.0, radius: 0.6 },
      { x: SANCTUARY_POS.x + 2.7, z: SANCTUARY_POS.z - 2.0, radius: 0.6 },
      { x: SANCTUARY_POS.x - 2.7, z: SANCTUARY_POS.z + 2.0, radius: 0.6 },
      { x: SANCTUARY_POS.x + 2.7, z: SANCTUARY_POS.z + 2.0, radius: 0.6 },
    );

    this.sceneEntityModels = (blueprint.sceneEntities ?? []).map((spec) => {
      const built = createSceneEntityGroup(spec, this.textures, this.isSoftwareGl);
      const ey = groundHeightAt(spec.x, spec.z, blueprint.biome);
      built.group.position.set(spec.x, ey, spec.z);
      this.scene.add(built.group);
      return {
        spec,
        y: ey,
        group: built.group,
        bodyGroup: built.bodyGroup,
      };
    });

    this.playerY = groundHeightAt(this.playerX, this.playerZ, this.blueprint.biome);
    this.applyCameraTransform();
    this.skyDome.position.set(this.camera.position.x, 0, this.camera.position.z);

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }
    this.renderer.render(this.scene, this.camera);

    this.bindEvents();
    this.lastTimeMs = performance.now();
    this.emitTelemetry();
    this.scheduleNextFrame();
  }

  public setActiveKeys(keys: ReadonlySet<GenieKeyInput>) {
    this.activeKeys = new Set(keys);
  }

  public setMuted(muted: boolean) {
    this.audio.setMuted(muted);
  }

  public setElapsedSeconds(sec: number) {
    this.elapsedSessionSec = Math.max(0, sec);
  }

  public applySteerCommand(text: string) {
    this.atmosphereTargets = applyAtmosphereSteerText(this.atmosphereTargets, text);
    const parsed = parseSteerCommand(text);
    this.playerYaw -= parsed.deltaHeadingRad;

    const sinY = Math.sin(this.playerYaw);
    const cosY = Math.cos(this.playerYaw);
    const stepX = -sinY * parsed.forwardDist * 0.6 + cosY * parsed.strafeDist * 0.6;
    const stepZ = -cosY * parsed.forwardDist * 0.6 - sinY * parsed.strafeDist * 0.6;
    this.playerX += stepX;
    this.playerZ += stepZ;
    this.resolvePlayerCollisions();
    this.playerY = groundHeightAt(this.playerX, this.playerZ, this.blueprint.biome);
    this.applyCameraTransform();
    this.emitTelemetry();
  }

  public getCanvasElement(): HTMLCanvasElement {
    this.renderer.render(this.scene, this.camera);
    return this.renderer.domElement;
  }

  public captureFrameDataUrl(): string | null {
    this.renderer.render(this.scene, this.camera);
    return downscaleCanvasToJpeg(this.renderer.domElement, 640, 360);
  }

  private bindEvents() {
    this.renderer.domElement.addEventListener('pointerdown', this.onCanvasPointerDown);
    window.addEventListener('pointermove', this.onWindowPointerMove);
    window.addEventListener('pointerup', this.onWindowPointerUp);
    window.addEventListener('resize', this.onResize);
  }

  private onCanvasPointerDown = (e: PointerEvent) => {
    this.isDraggingLook = true;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;
  };

  private onWindowPointerMove = (e: PointerEvent) => {
    if (!this.isDraggingLook) return;
    const dx = e.clientX - this.lastPointerX;
    const dy = e.clientY - this.lastPointerY;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;
    this.playerYaw -= dx * 0.004;
    this.playerPitch = THREE.MathUtils.clamp(this.playerPitch - dy * 0.0032, -1.1, 1.1);
  };

  private onWindowPointerUp = () => {
    this.isDraggingLook = false;
  };

  private onResize = () => {
    if (this.disposed) return;
    const width = this.container.clientWidth || window.innerWidth;
    const height = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
  };

  private scheduleNextFrame() {
    if (this.disposed) return;
    if (this.isSoftwareGl) {
      this.afterDraw(() => this.tick());
    } else {
      this.isTimerId = false;
      this.frameId = requestAnimationFrame(() => this.tick());
    }
  }

  private afterDraw(cb: () => void) {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.isTimerId = true;
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.isTimerId = true;
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.isTimerId = true;
    this.frameId = window.setTimeout(poll, 5);
  }

  private resolvePlayerCollisions() {
    const targets: CollisionTarget[] = [
      ...this.obstacles.map((obs) => ({
        x: obs.x,
        z: obs.z,
        radius: obs.radius,
        label: this.blueprint.biome === 'forest' ? 'Pine Trunk' : 'Terrain Boulder',
        kind: 'obstacle' as const,
      })),
      ...this.sceneEntityModels.map((entity) => ({
        x: entity.spec.x,
        z: entity.spec.z,
        radius: entity.spec.radius,
        label: entity.spec.label,
        kind: entity.spec.kind,
      })),
    ];

    const resolved = resolveTaggedCircleCollisions(
      { x: this.playerX, z: this.playerZ },
      0.55,
      targets,
      54,
    );
    this.playerX = resolved.x;
    this.playerZ = resolved.z;

    if (resolved.collidedLabel) {
      this.collisionLabel = resolved.collidedLabel;
      this.collisionLabelTimer = 1.6;
      if (this.collisionAudioCooldown <= 0) {
        this.audio.playFootstep(0.65);
        this.collisionAudioCooldown = 0.45;
      }
    }
  }

  private tick() {
    if (this.disposed) return;

    const nowMs = performance.now();
    const dt = clampDt((nowMs - this.lastTimeMs) / 1000);
    this.lastTimeMs = nowMs;
    this.totalTime += dt;

    if (this.waterUniforms) {
      this.waterUniforms.uTime.value = this.totalTime;
    }

    this.sanctuary.coreMesh.rotation.y += dt * 0.9;
    this.sanctuary.ringA.rotation.y += dt * 1.1;
    this.sanctuary.ringA.rotation.x += dt * 0.45;
    this.sanctuary.ringB.rotation.z -= dt * 0.85;

    this.stepAtmosphere(dt);
    this.stepSceneEntities(dt);
    this.stepExploration(dt);

    this.skyDome.position.set(this.camera.position.x, 0, this.camera.position.z);
    this.renderer.render(this.scene, this.camera);

    this.telemetryAccum += dt;
    if (this.telemetryAccum >= 0.085) {
      this.telemetryAccum = 0;
      this.emitTelemetry();
    }

    this.scheduleNextFrame();
  }

  private stepAtmosphere(dt: number) {
    const damp = 1 - Math.exp(-3.0 * dt);
    const cyclePhase = (this.elapsedSessionSec % 120) / 120;
    const daylight = 0.72 + 0.28 * Math.sin(cyclePhase * Math.PI * 2);

    const targetSunIntensity = this.atmosphereTargets.sunIntensity * daylight;
    this.currentFogDensity += (this.atmosphereTargets.fogDensity - this.currentFogDensity) * damp;
    this.currentSunIntensity += (targetSunIntensity - this.currentSunIntensity) * damp;
    this.currentExposure += (this.atmosphereTargets.exposure - this.currentExposure) * damp;

    _tmpColorA.setHex(this.atmosphereTargets.sunColorHex);
    this.currentSunColor.lerp(_tmpColorA, damp);

    if (this.atmosphereTargets.fogTintHex !== null) {
      _tmpColorB.setHex(this.atmosphereTargets.fogTintHex);
    } else {
      _tmpColorB.copy(this.baseFogColor);
    }
    this.currentFogColor.lerp(_tmpColorB, damp);

    this.fog.density = this.currentFogDensity;
    this.fog.color.copy(this.currentFogColor);
    if (this.scene.background instanceof THREE.Color) {
      this.scene.background.copy(this.currentFogColor);
    }
    this.sunLight.intensity = this.currentSunIntensity;
    this.sunLight.color.copy(this.currentSunColor);
    this.renderer.toneMappingExposure = this.currentExposure;
  }

  private stepSceneEntities(dt: number) {
    for (const entity of this.sceneEntityModels) {
      if (entity.spec.kind === 'character') {
        entity.bodyGroup.position.y = Math.sin(this.totalTime * 2.1 + entity.spec.x) * 0.04;
        const dx = this.playerX - entity.spec.x;
        const dz = this.playerZ - entity.spec.z;
        const dist = Math.hypot(dx, dz);
        if (dist < 14 && dist > 0.2) {
          const targetYaw = Math.atan2(dx, dz);
          let diff = targetYaw - entity.group.rotation.y;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          entity.group.rotation.y += diff * Math.min(1, dt * 3.5);
        }
      }
    }
  }

  private stepExploration(dt: number) {
    this.collisionAudioCooldown = Math.max(0, this.collisionAudioCooldown - dt);
    if (this.collisionLabelTimer > 0) {
      this.collisionLabelTimer = Math.max(0, this.collisionLabelTimer - dt);
      if (this.collisionLabelTimer === 0) {
        this.collisionLabel = null;
      }
    }

    const turnSpeed = 1.65;
    if (this.activeKeys.has('arrow_left')) this.playerYaw += turnSpeed * dt;
    if (this.activeKeys.has('arrow_right')) this.playerYaw -= turnSpeed * dt;
    if (this.activeKeys.has('arrow_up')) {
      this.playerPitch = THREE.MathUtils.clamp(this.playerPitch + 1.25 * dt, -1.1, 1.1);
    }
    if (this.activeKeys.has('arrow_down')) {
      this.playerPitch = THREE.MathUtils.clamp(this.playerPitch - 1.25 * dt, -1.1, 1.1);
    }

    const forwardInput =
      (this.activeKeys.has('key_w') ? 1 : 0) - (this.activeKeys.has('key_s') ? 1 : 0);
    const strafeInput =
      (this.activeKeys.has('key_d') ? 1 : 0) - (this.activeKeys.has('key_a') ? 1 : 0);

    const moveSpeed = 7.2 * this.atmosphereTargets.paceMultiplier;
    const sinY = Math.sin(this.playerYaw);
    const cosY = Math.cos(this.playerYaw);
    let moveX = -sinY * forwardInput + cosY * strafeInput;
    let moveZ = -cosY * forwardInput - sinY * strafeInput;
    const mag = Math.hypot(moveX, moveZ);

    if (mag > 0.001) {
      moveX /= mag;
      moveZ /= mag;
      this.playerX += moveX * moveSpeed * dt;
      this.playerZ += moveZ * moveSpeed * dt;
      const distMoved = moveSpeed * dt;
      this.stepDistance += distMoved;
      this.stepPhase += distMoved * 1.35;
      if (Math.floor(this.stepDistance / 2.8) > this.lastFootstepTick) {
        this.lastFootstepTick = Math.floor(this.stepDistance / 2.8);
        this.audio.playFootstep(0.5);
      }
    }

    this.resolvePlayerCollisions();
    const targetGroundY = groundHeightAt(this.playerX, this.playerZ, this.blueprint.biome);
    this.playerY += (targetGroundY - this.playerY) * Math.min(1, dt * 14);
    this.applyCameraTransform();
  }

  private applyCameraTransform() {
    const bobOffset = Math.sin(this.stepPhase) * 0.045;
    this.camera.position.set(this.playerX, this.playerY + 1.7 + bobOffset, this.playerZ);
    this.camera.rotation.order = 'YXZ';
    this.camera.rotation.y = this.playerYaw;
    this.camera.rotation.x = this.playerPitch;
    this.camera.rotation.z = 0;
  }

  private emitTelemetry() {
    this.onTelemetry({
      relX: this.playerX - PLAYER_SPAWN.x,
      relZ: this.playerZ - PLAYER_SPAWN.z,
      headingRad: -this.playerYaw,
      collidedWith: this.collisionLabel,
    });
  }

  public dispose() {
    this.disposed = true;
    if (this.isTimerId) {
      clearTimeout(this.frameId);
    } else {
      cancelAnimationFrame(this.frameId);
    }

    this.renderer.domElement.removeEventListener('pointerdown', this.onCanvasPointerDown);
    window.removeEventListener('pointermove', this.onWindowPointerMove);
    window.removeEventListener('pointerup', this.onWindowPointerUp);
    window.removeEventListener('resize', this.onResize);

    this.textures.dispose();
    this.worldPhotoTexture?.dispose();
    this.audio.dispose();

    this.scene.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.geometry.dispose();
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const m of mats) {
          m?.dispose();
        }
      }
    });

    this.renderer.dispose();
    if (this.renderer.domElement.parentElement === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
