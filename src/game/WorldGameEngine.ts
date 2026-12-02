import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { WorldAudioSynth } from './audioSynth';
import {
  createFirstPersonCompassArm,
  createProceduralTextures,
  createRelicPedestal,
  createSceneEntityGroup,
  createSentinelGroup,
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
  createWorldRelics,
  createWorldSentinels,
  groundHeightAt,
  PLAYER_SPAWN,
  resolveCircleCollisions,
  SANCTUARY_POS,
  type ObstacleCircle,
  type RelicState,
  type SentinelArchetype,
  type WorldGameBlueprint,
} from './worldPalette';

export type GameShellState = 'game-title' | 'game-playing' | 'game-paused' | 'game-gameover';

export interface MinimapBlip {
  x: number;
  z: number;
  kind: 'relic' | 'sentinel' | 'sanctuary';
}

export interface GameHudSnapshot {
  shellState: GameShellState;
  hp: number;
  maxHp: number;
  stamina: number;
  score: number;
  relicsCollected: number;
  totalRelics: number;
  sentinelsDefeated: number;
  totalSentinels: number;
  portalReady: boolean;
  elapsedSeconds: number;
  pulseCooldownRatio: number;
  playerX: number;
  playerZ: number;
  playerYaw: number;
  blips: MinimapBlip[];
  hitMarkerActive: boolean;
  damageFlashActive: boolean;
  collidedWith: string | null;
  victory: boolean;
}

interface ActiveSentinel {
  id: number;
  archetype: SentinelArchetype;
  homeX: number;
  homeZ: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  hp: number;
  maxHp: number;
  radius: number;
  group: THREE.Group;
  bodyGroup: THREE.Group;
  telegraphRing: THREE.Mesh;
  materialsToFlash: THREE.MeshStandardMaterial[];
  flashTimer: number;
  attackPhase: 'idle' | 'windup' | 'recover' | 'ko';
  attackTimer: number;
  orbitSign: number;
  koTimer: number;
  alive: boolean;
}

interface PooledBolt {
  active: boolean;
  fromPlayer: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  mesh: THREE.Mesh;
}

interface PooledParticle {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  scale: number;
}

const _vec3A = new THREE.Vector3();
const _vec3B = new THREE.Vector3();
const _dummyObj = new THREE.Object3D();
const _whiteColor = new THREE.Color(0xffffff);
const _blackColor = new THREE.Color(0x000000);

const PARTICLE_POOL_SIZE = 96;
const BOLT_POOL_SIZE = 12;

export class WorldGameEngine {
  private container: HTMLElement;
  private blueprint: WorldGameBlueprint;
  private onHudUpdate: (snapshot: GameHudSnapshot) => void;

  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private textures: ProceduralTextureSet;
  private worldPhotoTexture: THREE.Texture | null = null;
  private audio = new WorldAudioSynth();
  private isSoftwareGl: boolean;

  private obstacles: ObstacleCircle[] = [];
  private sceneEntityModels: Array<{
    spec: SceneEntitySpec;
    y: number;
    group: THREE.Group;
    bodyGroup: THREE.Group;
  }> = [];
  private waterUniforms: { uTime: { value: number } } | null = null;
  private skyDome!: THREE.Mesh;
  private sanctuary!: ReturnType<typeof createWorldBeaconSanctuary>;
  private compassArm!: ReturnType<typeof createFirstPersonCompassArm>;
  private relicModels: Array<{
    state: RelicState;
    group: THREE.Group;
    crystal: THREE.Mesh;
    halo: THREE.Mesh;
  }> = [];
  private sentinels: ActiveSentinel[] = [];

  private particleInstanced!: THREE.InstancedMesh;
  private particlePool: PooledParticle[] = [];
  private particleCursor = 0;

  private boltPool: PooledBolt[] = [];

  private shellState: GameShellState = 'game-title';
  private victory = false;
  private hp = 100;
  private readonly maxHp = 100;
  private stamina = 100;
  private score = 0;
  private relicsCollected = 0;
  private sentinelsDefeated = 0;
  private elapsedSeconds = 0;
  private portalReady = false;

  // Player kinematics
  private playerX = PLAYER_SPAWN.x;
  private playerY = 0;
  private playerZ = PLAYER_SPAWN.z;
  private playerVy = 0;
  private playerYaw = PLAYER_SPAWN.yaw;
  private playerPitch = 0.04;
  private onGround = true;
  private coyoteTimer = 0;
  private jumpBufferTimer = 0;
  private stepDistance = 0;
  private stepPhase = 0;
  private lastFootstepTick = 0;

  // Combat & juice
  private pulseCooldown = 0;
  private readonly pulseMaxCooldown = 0.34;
  private armRecoil = 0;
  private hitstopTimer = 0;
  private trauma = 0;
  private invulnTimer = 0;
  private hitMarkerTimer = 0;
  private damageFlashTimer = 0;
  private collisionLabel: string | null = null;
  private collisionLabelTimer = 0;
  private collisionAudioCooldown = 0;
  private defeatBeatTimer = 0;
  private pendingDefeat = false;

  // Input state
  private heldKeys = new Set<string>();
  private isDraggingLook = false;
  private lastPointerX = 0;
  private lastPointerY = 0;

  // Loop management
  private frameId = 0;
  private isTimerId = false;
  private lastTimeMs = 0;
  private totalTime = 0;
  private hudEmitAccum = 0;
  private disposed = false;

  constructor(
    container: HTMLElement,
    blueprint: WorldGameBlueprint,
    onHudUpdate: (snapshot: GameHudSnapshot) => void,
  ) {
    this.container = container;
    this.blueprint = blueprint;
    this.onHudUpdate = onHudUpdate;

    // 1. Detect software WebGL cleanly via renderer string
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
    this.renderer.toneMappingExposure = 1.1;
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

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(blueprint.palette.fogColor);
    this.scene.fog = new THREE.FogExp2(blueprint.palette.fogColor, 0.012);

    this.camera = new THREE.PerspectiveCamera(72, width / height, 0.1, 220);
    this.scene.add(this.camera);

    // 2. Mandatory RoomEnvironment reflections
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    // 3. Warm Key + Cool Hemisphere Fill
    const hemi = new THREE.HemisphereLight(
      new THREE.Color(blueprint.palette.skyTop),
      new THREE.Color(blueprint.palette.groundSecondary),
      0.85,
    );
    this.scene.add(hemi);

    const sun = new THREE.DirectionalLight(0xfff1d6, 1.55);
    sun.position.set(28, 42, 22);
    if (!this.isSoftwareGl) {
      sun.castShadow = true;
      sun.shadow.mapSize.set(1024, 1024);
      sun.shadow.camera.near = 2;
      sun.shadow.camera.far = 110;
      const d = 38;
      sun.shadow.camera.left = -d;
      sun.shadow.camera.right = d;
      sun.shadow.camera.top = d;
      sun.shadow.camera.bottom = -d;
      sun.shadow.bias = -0.0005;
      sun.shadow.normalBias = 0.02;
    }
    this.scene.add(sun);

    // 4. Procedural textures + optional world photo texture on Sanctuary Vista Tablet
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

    // 5. Build Biome Environment, Sanctuary, Relics, Sentinels, Compass Arm, Pools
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
    // Add sanctuary pillars to obstacles while keeping inner dais walkable
    this.obstacles.push(
      { x: SANCTUARY_POS.x - 2.7, z: SANCTUARY_POS.z - 2.0, radius: 0.6 },
      { x: SANCTUARY_POS.x + 2.7, z: SANCTUARY_POS.z - 2.0, radius: 0.6 },
      { x: SANCTUARY_POS.x - 2.7, z: SANCTUARY_POS.z + 2.0, radius: 0.6 },
      { x: SANCTUARY_POS.x + 2.7, z: SANCTUARY_POS.z + 2.0, radius: 0.6 },
    );

    // Spawn Characters & Objects extracted from the image scene & prompt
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

    this.compassArm = createFirstPersonCompassArm(blueprint.palette.accent);
    this.camera.add(this.compassArm.group);
    this.compassArm.group.visible = false;

    this.initParticleAndBoltPools();
    this.resetWorldEntities();
    this.updateTitleCamera();
    this.skyDome.position.set(this.camera.position.x, 0, this.camera.position.z);

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.renderer.render(this.scene, this.camera);

    this.bindEvents();
    this.lastTimeMs = performance.now();
    this.emitHudSnapshot();
    this.scheduleNextFrame();
  }

  private initParticleAndBoltPools() {
    const pGeo = new THREE.OctahedronGeometry(0.14, 0);
    const pMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    this.particleInstanced = new THREE.InstancedMesh(pGeo, pMat, PARTICLE_POOL_SIZE);
    this.particleInstanced.frustumCulled = false;

    const zeroMat = new THREE.Matrix4().makeScale(0, 0, 0);
    for (let i = 0; i < PARTICLE_POOL_SIZE; i++) {
      this.particlePool.push({
        active: false,
        x: 0,
        y: -50,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        life: 0,
        maxLife: 0.4,
        scale: 1,
      });
      this.particleInstanced.setMatrixAt(i, zeroMat);
      this.particleInstanced.setColorAt(i, new THREE.Color(this.blueprint.palette.accent));
    }
    this.particleInstanced.instanceMatrix.needsUpdate = true;
    if (this.particleInstanced.instanceColor) {
      this.particleInstanced.instanceColor.needsUpdate = true;
    }
    this.scene.add(this.particleInstanced);

    const boltGeo = new THREE.SphereGeometry(0.22, 10, 10);
    for (let i = 0; i < BOLT_POOL_SIZE; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: new THREE.Color(this.blueprint.palette.accent),
      });
      const mesh = new THREE.Mesh(boltGeo, mat);
      mesh.visible = false;
      this.scene.add(mesh);
      this.boltPool.push({
        active: false,
        fromPlayer: true,
        x: 0,
        y: 0,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        life: 0,
        mesh,
      });
    }
  }

  private resetWorldEntities() {
    // Clear existing relic & sentinel meshes
    for (const r of this.relicModels) {
      this.scene.remove(r.group);
    }
    for (const s of this.sentinels) {
      this.scene.remove(s.group);
    }

    // Spawn 5 Relic Pedestals
    const relicSpecs = createWorldRelics(this.blueprint.biome);
    this.relicModels = relicSpecs.map((spec) => {
      const model = createRelicPedestal(this.blueprint.palette.accent, this.textures);
      const gy = groundHeightAt(spec.x, spec.z, this.blueprint.biome);
      model.group.position.set(spec.x, gy, spec.z);
      this.scene.add(model.group);
      return {
        state: { ...spec, y: gy + 1.55 },
        group: model.group,
        crystal: model.crystal,
        halo: model.halo,
      };
    });

    // Spawn 5 Sentinels across all 3 archetypes
    const sentinelSpecs = createWorldSentinels(this.blueprint.biome);
    this.sentinels = sentinelSpecs.map((spec) => {
      const built = createSentinelGroup(
        spec.archetype,
        this.blueprint.palette.accent,
        this.textures,
      );
      const gy = groundHeightAt(spec.x, spec.z, this.blueprint.biome);
      built.group.position.set(spec.x, gy, spec.z);
      this.scene.add(built.group);
      return {
        id: spec.id,
        archetype: spec.archetype,
        homeX: spec.x,
        homeZ: spec.z,
        x: spec.x,
        y: gy,
        z: spec.z,
        vx: 0,
        vz: 0,
        hp: spec.hp,
        maxHp: spec.maxHp,
        radius: spec.radius,
        group: built.group,
        bodyGroup: built.bodyGroup,
        telegraphRing: built.telegraphRing,
        materialsToFlash: built.materialsToFlash,
        flashTimer: 0,
        attackPhase: 'idle',
        attackTimer: 1.2 + spec.id * 0.45,
        orbitSign: spec.id % 2 === 0 ? 1 : -1,
        koTimer: 0,
        alive: true,
      };
    });

    // Reset bolts & particles
    for (const b of this.boltPool) {
      b.active = false;
      b.mesh.visible = false;
    }
    const zeroMat = new THREE.Matrix4().makeScale(0, 0, 0);
    for (let i = 0; i < PARTICLE_POOL_SIZE; i++) {
      this.particlePool[i].active = false;
      this.particleInstanced.setMatrixAt(i, zeroMat);
    }
    this.particleInstanced.instanceMatrix.needsUpdate = true;

    // Reset player & score
    this.playerX = PLAYER_SPAWN.x;
    this.playerZ = PLAYER_SPAWN.z;
    this.playerY = groundHeightAt(this.playerX, this.playerZ, this.blueprint.biome);
    this.playerVy = 0;
    this.playerYaw = PLAYER_SPAWN.yaw;
    this.playerPitch = 0.04;
    this.onGround = true;
    this.coyoteTimer = 0;
    this.jumpBufferTimer = 0;
    this.stepDistance = 0;
    this.stepPhase = 0;
    this.lastFootstepTick = 0;

    this.hp = this.maxHp;
    this.stamina = 100;
    this.score = 0;
    this.relicsCollected = 0;
    this.sentinelsDefeated = 0;
    this.elapsedSeconds = 0;
    this.portalReady = false;
    this.victory = false;
    this.pulseCooldown = 0;
    this.armRecoil = 0;
    this.hitstopTimer = 0;
    this.trauma = 0;
    this.invulnTimer = 0;
    this.hitMarkerTimer = 0;
    this.damageFlashTimer = 0;
    this.collisionLabel = null;
    this.collisionLabelTimer = 0;
    this.collisionAudioCooldown = 0;
    this.defeatBeatTimer = 0;
    this.pendingDefeat = false;
  }

  public startGame() {
    this.resetWorldEntities();
    this.heldKeys.clear();
    this.shellState = 'game-playing';
    this.compassArm.group.visible = true;
    this.applyCameraTransform(0.016);
    this.skyDome.position.set(this.camera.position.x, 0, this.camera.position.z);
    this.renderer.render(this.scene, this.camera);
    this.emitHudSnapshot();
  }

  public pauseGame() {
    if (this.shellState !== 'game-playing') return;
    this.heldKeys.clear();
    this.isDraggingLook = false;
    document.exitPointerLock?.();
    this.shellState = 'game-paused';
    this.emitHudSnapshot();
  }

  public resumeGame() {
    if (this.shellState !== 'game-paused') return;
    this.heldKeys.clear();
    this.shellState = 'game-playing';
    this.emitHudSnapshot();
  }

  public returnToTitle() {
    this.heldKeys.clear();
    this.isDraggingLook = false;
    document.exitPointerLock?.();
    this.resetWorldEntities();
    this.shellState = 'game-title';
    this.compassArm.group.visible = false;
    this.updateTitleCamera();
    this.skyDome.position.set(this.camera.position.x, 0, this.camera.position.z);
    this.renderer.render(this.scene, this.camera);
    this.emitHudSnapshot();
  }

  public setMuted(muted: boolean) {
    this.audio.setMuted(muted);
  }

  public captureScreenshotDataUrl(): string | null {
    if (this.disposed) return null;
    try {
      this.skyDome.position.set(this.camera.position.x, 0, this.camera.position.z);
      this.renderer.render(this.scene, this.camera);
      const src = this.renderer.domElement;
      const out = document.createElement('canvas');
      out.width = 640;
      out.height = 360;
      const ctx = out.getContext('2d');
      if (!ctx) return null;
      ctx.drawImage(src, 0, 0, out.width, out.height);
      return out.toDataURL('image/jpeg', 0.85);
    } catch {
      return null;
    }
  }

  public triggerJump() {
    if (this.shellState !== 'game-playing') return;
    this.jumpBufferTimer = 0.13;
  }

  public triggerPulse() {
    if (this.shellState !== 'game-playing' || this.pulseCooldown > 0 || this.pendingDefeat) {
      return;
    }
    this.pulseCooldown = this.pulseMaxCooldown;
    this.armRecoil = 1;
    this.audio.playPulseCast();

    const bolt = this.boltPool.find((b) => !b.active);
    if (!bolt) return;

    // Direction from camera yaw + pitch
    _vec3A.set(0, 0, -1).applyEuler(this.camera.rotation).normalize();
    bolt.active = true;
    bolt.fromPlayer = true;
    bolt.x = this.camera.position.x + _vec3A.x * 0.75;
    bolt.y = this.camera.position.y + _vec3A.y * 0.75 - 0.12;
    bolt.z = this.camera.position.z + _vec3A.z * 0.75;
    const speed = 34;
    bolt.vx = _vec3A.x * speed;
    bolt.vy = _vec3A.y * speed;
    bolt.vz = _vec3A.z * speed;
    bolt.life = 1.6;
    (bolt.mesh.material as THREE.MeshBasicMaterial).color.set(this.blueprint.palette.accent);
    bolt.mesh.position.set(bolt.x, bolt.y, bolt.z);
    bolt.mesh.visible = true;

    this.spawnBurst(bolt.x, bolt.y, bolt.z, 5, this.blueprint.palette.accent, 3.2);
  }

  public setVirtualKey(code: string, pressed: boolean) {
    if (pressed) {
      this.heldKeys.add(code);
    } else {
      this.heldKeys.delete(code);
    }
  }

  private spawnBurst(
    x: number,
    y: number,
    z: number,
    count: number,
    hexColor: string,
    speed = 5.5,
  ) {
    const col = new THREE.Color(hexColor);
    for (let i = 0; i < count; i++) {
      const p = this.particlePool[this.particleCursor];
      this.particleCursor = (this.particleCursor + 1) % PARTICLE_POOL_SIZE;
      const theta = Math.random() * Math.PI * 2;
      const phi = (Math.random() - 0.2) * Math.PI * 0.65;
      const mag = speed * (0.45 + Math.random() * 0.75);
      p.active = true;
      p.x = x;
      p.y = y;
      p.z = z;
      p.vx = Math.cos(theta) * Math.cos(phi) * mag;
      p.vy = Math.abs(Math.sin(phi)) * mag + 1.2;
      p.vz = Math.sin(theta) * Math.cos(phi) * mag;
      p.maxLife = 0.28 + Math.random() * 0.28;
      p.life = p.maxLife;
      p.scale = 0.7 + Math.random() * 0.7;
      this.particleInstanced.setColorAt(this.particleCursor, col);
    }
    if (this.particleInstanced.instanceColor) {
      this.particleInstanced.instanceColor.needsUpdate = true;
    }
  }

  private onKeyDown = (e: KeyboardEvent) => {
    if (this.shellState !== 'game-playing') return;

    if (e.code === 'Escape' || e.code === 'KeyP') {
      e.preventDefault();
      this.pauseGame();
      return;
    }

    if (e.code === 'Space' && !e.repeat) {
      e.preventDefault();
      this.triggerJump();
      return;
    }

    if (e.code === 'KeyF' && !e.repeat) {
      e.preventDefault();
      this.triggerPulse();
      return;
    }

    if (
      e.code === 'ArrowUp' ||
      e.code === 'ArrowDown' ||
      e.code === 'ArrowLeft' ||
      e.code === 'ArrowRight'
    ) {
      e.preventDefault();
    }

    this.heldKeys.add(e.code);
  };

  private onKeyUp = (e: KeyboardEvent) => {
    this.heldKeys.delete(e.code);
  };

  private onWindowBlur = () => {
    this.heldKeys.clear();
    this.isDraggingLook = false;
  };

  private onVisibilityChange = () => {
    if (document.hidden) {
      this.heldKeys.clear();
      this.isDraggingLook = false;
    }
  };

  private onCanvasPointerDown = (e: PointerEvent) => {
    if (this.shellState !== 'game-playing') return;
    if (e.button === 0) {
      this.isDraggingLook = true;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
      this.triggerPulse();
      if (!document.pointerLockElement && !this.isSoftwareGl) {
        try {
          this.renderer.domElement.requestPointerLock?.();
        } catch {
          // Ignore pointer lock rejection
        }
      }
    }
  };

  private onWindowPointerMove = (e: PointerEvent) => {
    if (this.shellState !== 'game-playing') return;
    const sens = 0.0024;
    if (document.pointerLockElement === this.renderer.domElement) {
      this.playerYaw -= e.movementX * sens;
      this.playerPitch = THREE.MathUtils.clamp(
        this.playerPitch - e.movementY * sens,
        -1.2,
        1.2,
      );
    } else if (this.isDraggingLook) {
      const dx = e.clientX - this.lastPointerX;
      const dy = e.clientY - this.lastPointerY;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
      this.playerYaw -= dx * sens * 1.4;
      this.playerPitch = THREE.MathUtils.clamp(
        this.playerPitch - dy * sens * 1.4,
        -1.2,
        1.2,
      );
    }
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
    this.renderer.render(this.scene, this.camera);
  };

  private bindEvents() {
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onWindowBlur);
    document.addEventListener('visibilitychange', this.onVisibilityChange);
    this.renderer.domElement.addEventListener('pointerdown', this.onCanvasPointerDown);
    window.addEventListener('pointermove', this.onWindowPointerMove);
    window.addEventListener('pointerup', this.onWindowPointerUp);
    window.addEventListener('resize', this.onResize);
  }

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

  private tick() {
    if (this.disposed) return;

    const nowMs = performance.now();
    const dt = clampDt((nowMs - this.lastTimeMs) / 1000);
    this.lastTimeMs = nowMs;
    this.totalTime += dt;

    if (this.waterUniforms) {
      this.waterUniforms.uTime.value = this.totalTime;
    }

    // Always animate ambient shrine rings & relic spin
    this.sanctuary.coreMesh.rotation.y += dt * (this.portalReady ? 2.4 : 0.9);
    this.sanctuary.ringA.rotation.y += dt * 1.1;
    this.sanctuary.ringA.rotation.x += dt * 0.45;
    this.sanctuary.ringB.rotation.z -= dt * 0.85;
    this.sanctuary.portalLight.intensity = this.portalReady
      ? 5.0 + Math.sin(this.totalTime * 5) * 1.2
      : 2.2;

    for (const r of this.relicModels) {
      if (!r.state.collected) {
        r.crystal.rotation.y += dt * 1.9;
        r.crystal.position.y = 1.55 + Math.sin(this.totalTime * 2.6 + r.state.id) * 0.14;
        r.halo.rotation.z += dt * 1.4;
      }
    }

    if (this.shellState === 'game-title') {
      this.updateTitleCamera();
    } else if (this.shellState === 'game-playing') {
      this.stepGameplay(dt);
    }

    this.skyDome.position.set(this.camera.position.x, 0, this.camera.position.z);
    this.updateParticles(dt);

    this.renderer.render(this.scene, this.camera);

    this.hudEmitAccum += dt;
    if (this.hudEmitAccum >= 0.085) {
      this.hudEmitAccum = 0;
      this.emitHudSnapshot();
    }

    this.scheduleNextFrame();
  }

  private updateTitleCamera() {
    const angle = this.totalTime * 0.16;
    const camX = Math.sin(angle) * 20;
    const camZ = Math.cos(angle) * 20 - 8;
    const camY = groundHeightAt(camX, camZ, this.blueprint.biome) + 9.5;
    this.camera.position.set(camX, camY, camZ);
    this.camera.lookAt(SANCTUARY_POS.x, 3.0, SANCTUARY_POS.z + 4);
  }

  private stepGameplay(dt: number) {
    // Hitstop freezes simulation physics while camera shake & flash continue ticking
    this.trauma = Math.max(0, this.trauma - dt * 1.8);
    this.hitMarkerTimer = Math.max(0, this.hitMarkerTimer - dt);
    this.damageFlashTimer = Math.max(0, this.damageFlashTimer - dt);

    if (this.hitstopTimer > 0) {
      this.hitstopTimer = Math.max(0, this.hitstopTimer - dt);
      this.applyCameraTransform(dt);
      return;
    }

    if (this.pendingDefeat) {
      this.defeatBeatTimer -= dt;
      this.applyCameraTransform(dt);
      if (this.defeatBeatTimer <= 0) {
        this.pendingDefeat = false;
        this.victory = false;
        this.shellState = 'game-gameover';
        document.exitPointerLock?.();
        this.audio.playOutcome(false);
        this.emitHudSnapshot();
      }
      return;
    }

    this.elapsedSeconds += dt;
    this.pulseCooldown = Math.max(0, this.pulseCooldown - dt);
    this.invulnTimer = Math.max(0, this.invulnTimer - dt);

    // Arrow key smooth camera rotation
    const turnSpeed = 2.05;
    if (this.heldKeys.has('ArrowLeft')) this.playerYaw += turnSpeed * dt;
    if (this.heldKeys.has('ArrowRight')) this.playerYaw -= turnSpeed * dt;
    if (this.heldKeys.has('ArrowUp')) {
      this.playerPitch = THREE.MathUtils.clamp(this.playerPitch + 1.4 * dt, -1.2, 1.2);
    }
    if (this.heldKeys.has('ArrowDown')) {
      this.playerPitch = THREE.MathUtils.clamp(this.playerPitch - 1.4 * dt, -1.2, 1.2);
    }

    // Horizontal WASD movement
    const forwardInput =
      (this.heldKeys.has('KeyW') ? 1 : 0) - (this.heldKeys.has('KeyS') ? 1 : 0);
    const strafeInput =
      (this.heldKeys.has('KeyD') ? 1 : 0) - (this.heldKeys.has('KeyA') ? 1 : 0);

    const wantsSprint =
      (this.heldKeys.has('ShiftLeft') || this.heldKeys.has('ShiftRight')) &&
      (forwardInput !== 0 || strafeInput !== 0) &&
      this.stamina > 2;

    if (wantsSprint) {
      this.stamina = Math.max(0, this.stamina - 28 * dt);
    } else {
      this.stamina = Math.min(100, this.stamina + 20 * dt);
    }

    const moveSpeed = wantsSprint ? 13.5 : 8.8;
    const sinY = Math.sin(this.playerYaw);
    const cosY = Math.cos(this.playerYaw);
    // Forward in Three.js with yaw=0 faces -Z: (-sinY, -cosY)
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
      this.stepPhase += distMoved * 1.45;
      if (this.onGround && Math.floor(this.stepDistance / 2.6) > this.lastFootstepTick) {
        this.lastFootstepTick = Math.floor(this.stepDistance / 2.6);
        this.audio.playFootstep();
      }
    }

    // Animate scene characters (subtle idle breath + turn toward nearby player)
    for (const entity of this.sceneEntityModels) {
      if (entity.spec.kind === 'character') {
        const edx = this.playerX - entity.spec.x;
        const edz = this.playerZ - entity.spec.z;
        const eDist = Math.hypot(edx, edz);
        entity.bodyGroup.position.y = Math.sin(this.totalTime * 2.2 + entity.spec.x) * 0.04;
        if (eDist < 12 && eDist > 0.1) {
          const targetYaw = Math.atan2(edx, edz) - entity.spec.yaw;
          entity.bodyGroup.rotation.y = targetYaw;
        }
      }
    }

    this.collisionAudioCooldown = Math.max(0, this.collisionAudioCooldown - dt);
    if (this.collisionLabelTimer > 0) {
      this.collisionLabelTimer = Math.max(0, this.collisionLabelTimer - dt);
      if (this.collisionLabelTimer === 0) {
        this.collisionLabel = null;
      }
    }

    // Build unified collider list: terrain props + image scene characters/objects + live sentinels
    const collisionTargets: CollisionTarget[] = [
      ...this.obstacles.map((o) => ({
        x: o.x,
        z: o.z,
        radius: o.radius,
        label: 'Terrain Prop',
        kind: 'obstacle' as const,
      })),
      ...this.sceneEntityModels.map((entity) => ({
        x: entity.spec.x,
        z: entity.spec.z,
        radius: entity.spec.radius,
        label: entity.spec.label,
        kind: entity.spec.kind,
      })),
      ...this.sentinels
        .filter((s) => s.alive && s.attackPhase !== 'ko')
        .map((s) => ({
          x: s.x,
          z: s.z,
          radius: s.radius,
          label: this.blueprint.sentinelTitle,
          kind: 'sentinel' as const,
        })),
    ];

    const resolved = resolveTaggedCircleCollisions(
      { x: this.playerX, z: this.playerZ },
      0.65,
      collisionTargets,
    );
    this.playerX = resolved.x;
    this.playerZ = resolved.z;

    if (
      resolved.collidedLabel &&
      (resolved.collidedKind === 'character' ||
        resolved.collidedKind === 'object' ||
        resolved.collidedKind === 'sentinel')
    ) {
      this.collisionLabel = resolved.collidedLabel;
      this.collisionLabelTimer = 1.6;
      if (this.collisionAudioCooldown <= 0) {
        this.collisionAudioCooldown = 0.45;
        this.audio.playFootstep();
      }
    }

    // Coyote time & buffered Jump
    if (this.onGround) {
      this.coyoteTimer = 0.12;
    } else {
      this.coyoteTimer = Math.max(0, this.coyoteTimer - dt);
    }

    if (this.jumpBufferTimer > 0) {
      this.jumpBufferTimer = Math.max(0, this.jumpBufferTimer - dt);
      if (this.coyoteTimer > 0) {
        this.playerVy = 8.4;
        this.onGround = false;
        this.coyoteTimer = 0;
        this.jumpBufferTimer = 0;
        this.audio.playJump();
      }
    }

    // Gravity & terrain grounding
    const floorY = groundHeightAt(this.playerX, this.playerZ, this.blueprint.biome);
    this.playerVy -= 22 * dt;
    this.playerY += this.playerVy * dt;
    if (this.playerY <= floorY) {
      if (!this.onGround && this.playerVy < -4.5) {
        this.audio.playLand();
      }
      this.playerY = floorY;
      this.playerVy = 0;
      this.onGround = true;
    }

    // Check Relic pickups
    for (const r of this.relicModels) {
      if (r.state.collected) continue;
      const dist = Math.hypot(this.playerX - r.state.x, this.playerZ - r.state.z);
      if (dist < 2.35) {
        r.state.collected = true;
        r.crystal.visible = false;
        r.halo.visible = false;
        this.relicsCollected += 1;
        this.score += 250;
        this.hp = Math.min(this.maxHp, this.hp + 15);
        this.audio.playRelicPickup();
        this.spawnBurst(r.state.x, r.state.y, r.state.z, 18, this.blueprint.palette.accent, 6.5);
        if (this.relicsCollected >= this.blueprint.totalRelics) {
          this.portalReady = true;
        }
        this.emitHudSnapshot();
      }
    }

    // Check Sanctuary Victory Portal
    if (this.portalReady) {
      const sDist = Math.hypot(
        this.playerX - SANCTUARY_POS.x,
        this.playerZ - SANCTUARY_POS.z,
      );
      if (sDist < 4.5) {
        this.score += 500;
        this.victory = true;
        this.shellState = 'game-gameover';
        document.exitPointerLock?.();
        this.audio.playOutcome(true);
        this.emitHudSnapshot();
        return;
      }
    }

    this.stepSentinels(dt);
    this.stepBolts(dt);
    this.applyCameraTransform(dt);
  }

  private applyCameraTransform(dt: number) {
    const bobOffset = this.onGround ? Math.sin(this.stepPhase) * 0.055 : 0;
    const shakeMag = this.trauma * this.trauma * 0.04;
    const shakeYaw = (Math.random() * 2 - 1) * shakeMag;
    const shakePitch = (Math.random() * 2 - 1) * shakeMag;

    this.camera.position.set(this.playerX, this.playerY + 1.72 + bobOffset, this.playerZ);
    this.camera.rotation.order = 'YXZ';
    this.camera.rotation.y = this.playerYaw + shakeYaw;
    this.camera.rotation.x = this.playerPitch + shakePitch;
    this.camera.rotation.z = 0;

    // Update first-person Resonance Compass arm with exponential damping
    this.armRecoil = THREE.MathUtils.damp(this.armRecoil, 0, 12, dt);
    const swayX = Math.cos(this.stepPhase * 0.5) * 0.012;
    const swayY = Math.abs(Math.sin(this.stepPhase * 0.5)) * 0.012;
    this.compassArm.group.position.set(
      0.36 + swayX,
      -0.28 - swayY + this.armRecoil * 0.025,
      -0.52 + this.armRecoil * 0.11,
    );
    this.compassArm.group.rotation.x = this.armRecoil * 0.24;
    this.compassArm.crystalTip.rotation.y += dt * (this.portalReady ? 4.5 : 1.8);
    this.compassArm.azimuthRing.rotation.z += dt * 1.6;
  }

  private stepSentinels(dt: number) {
    // Attack token pool: max 2 sentinels simultaneously winding up
    let activeAttackers = 0;
    for (const s of this.sentinels) {
      if (s.alive && s.attackPhase === 'windup') {
        activeAttackers += 1;
      }
    }

    for (const s of this.sentinels) {
      if (!s.alive) continue;

      if (s.attackPhase === 'ko') {
        s.koTimer -= dt;
        const progress = 1 - Math.max(0, s.koTimer / 0.35);
        s.bodyGroup.rotation.x = progress * 1.1;
        s.bodyGroup.scale.setScalar(Math.max(0.01, 1 - progress));
        s.group.position.y = s.y + progress * 0.4;
        if (s.koTimer <= 0) {
          s.alive = false;
          s.group.visible = false;
        }
        continue;
      }

      // Hit flash recovery
      if (s.flashTimer > 0) {
        s.flashTimer = Math.max(0, s.flashTimer - dt);
        const flashIntensity = s.flashTimer > 0 ? 0.85 : 0;
        for (const m of s.materialsToFlash) {
          if (flashIntensity > 0) {
            m.emissive.copy(_whiteColor);
            m.emissiveIntensity = flashIntensity;
          } else {
            m.emissive.copy(_blackColor);
            m.emissiveIntensity = 0;
          }
        }
        if (s.flashTimer === 0 && s.materialsToFlash[3]) {
          // Restore optic eye glow
          const eyeColor =
            s.archetype === 'chaser' ? 0xef4444 : s.archetype === 'orbiter' ? 0xf59e0b : 0x38bdf8;
          s.materialsToFlash[3].emissive.setHex(eyeColor);
          s.materialsToFlash[3].emissiveIntensity = 1.4;
        }
      }

      const dx = this.playerX - s.x;
      const dz = this.playerZ - s.z;
      const distToPlayer = Math.hypot(dx, dz);
      const faceYaw = Math.atan2(dx, dz);
      s.bodyGroup.rotation.y = faceYaw;

      // Distinct archetype movement policies
      if (s.archetype === 'chaser') {
        if (distToPlayer < 22 && distToPlayer > 1.8) {
          const speed = s.attackPhase === 'windup' ? 7.4 : 4.2;
          s.x += (dx / distToPlayer) * speed * dt;
          s.z += (dz / distToPlayer) * speed * dt;
        } else if (distToPlayer >= 22) {
          // Return smoothly toward home patrol anchor
          const hx = s.homeX + Math.sin(this.totalTime * 0.8 + s.id) * 3.5 - s.x;
          const hz = s.homeZ + Math.cos(this.totalTime * 0.8 + s.id) * 3.5 - s.z;
          const hDist = Math.hypot(hx, hz);
          if (hDist > 0.2) {
            s.x += (hx / hDist) * 2.5 * dt;
            s.z += (hz / hDist) * 2.5 * dt;
          }
        }
      } else if (s.archetype === 'orbiter') {
        if (distToPlayer < 26) {
          const desiredDist = 10.5;
          const radialPull = (distToPlayer - desiredDist) * 0.45;
          const nx = dx / Math.max(0.01, distToPlayer);
          const nz = dz / Math.max(0.01, distToPlayer);
          // Perpendicular strafe tangent
          const tx = -nz * s.orbitSign;
          const tz = nx * s.orbitSign;
          s.x += (nx * radialPull + tx * 4.4) * dt;
          s.z += (nz * radialPull + tz * 4.4) * dt;
        }
        s.bodyGroup.position.y = Math.sin(this.totalTime * 2.4 + s.id) * 0.25;
      } else {
        // Turret stays anchored; rotates emitter prongs
        s.bodyGroup.position.y = 0;
      }

      const resolved = resolveCircleCollisions(
        { x: s.x, z: s.z },
        s.radius,
        this.obstacles,
      );
      s.x = resolved.x;
      s.z = resolved.z;
      s.y = groundHeightAt(s.x, s.z, this.blueprint.biome);
      s.group.position.set(s.x, s.y, s.z);

      // Telegraph & Attack state machine
      const telegraphMat = s.telegraphRing.material as THREE.MeshBasicMaterial;
      if (s.attackPhase === 'idle') {
        telegraphMat.opacity = 0;
        s.attackTimer -= dt;
        const aggroRange = s.archetype === 'chaser' ? 5.2 : 22;
        if (s.attackTimer <= 0 && distToPlayer < aggroRange && activeAttackers < 2) {
          s.attackPhase = 'windup';
          s.attackTimer = s.archetype === 'chaser' ? 0.45 : 0.6;
          activeAttackers += 1;
          this.audio.playTelegraph();
        }
      } else if (s.attackPhase === 'windup') {
        s.attackTimer -= dt;
        const pulseScale = 1 + (1 - Math.max(0, s.attackTimer / 0.6)) * 0.7;
        s.telegraphRing.scale.setScalar(pulseScale);
        telegraphMat.opacity = 0.75;
        if (s.attackTimer <= 0) {
          telegraphMat.opacity = 0;
          s.attackPhase = 'recover';
          s.attackTimer = 1.65;
          if (s.archetype === 'chaser') {
            if (distToPlayer < 2.8) {
              this.damagePlayer(20);
            }
          } else {
            this.fireSentinelBolt(s);
          }
        }
      } else if (s.attackPhase === 'recover') {
        s.attackTimer -= dt;
        if (s.attackTimer <= 0) {
          s.attackPhase = 'idle';
          s.attackTimer = 1.1;
        }
      }

      // Contact bump from chaser
      if (s.archetype === 'chaser' && distToPlayer < 1.35) {
        this.damagePlayer(20);
      }
    }
  }

  private fireSentinelBolt(s: ActiveSentinel) {
    const bolt = this.boltPool.find((b) => !b.active);
    if (!bolt) return;
    _vec3A.set(this.playerX - s.x, this.playerY + 1.35 - (s.y + 1.7), this.playerZ - s.z);
    if (_vec3A.lengthSq() < 0.001) return;
    _vec3A.normalize();

    bolt.active = true;
    bolt.fromPlayer = false;
    bolt.x = s.x + _vec3A.x * 1.1;
    bolt.y = s.y + 1.7;
    bolt.z = s.z + _vec3A.z * 1.1;
    const speed = s.archetype === 'turret' ? 17 : 13.5;
    bolt.vx = _vec3A.x * speed;
    bolt.vy = _vec3A.y * speed;
    bolt.vz = _vec3A.z * speed;
    bolt.life = 2.4;
    (bolt.mesh.material as THREE.MeshBasicMaterial).color.setHex(
      s.archetype === 'turret' ? 0x38bdf8 : 0xf59e0b,
    );
    bolt.mesh.position.set(bolt.x, bolt.y, bolt.z);
    bolt.mesh.visible = true;
  }

  private stepBolts(dt: number) {
    for (const b of this.boltPool) {
      if (!b.active) continue;
      b.life -= dt;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.z += b.vz * dt;
      b.mesh.position.set(b.x, b.y, b.z);

      if (b.life <= 0 || b.y < groundHeightAt(b.x, b.z, this.blueprint.biome) - 0.1) {
        b.active = false;
        b.mesh.visible = false;
        this.spawnBurst(b.x, b.y + 0.1, b.z, 4, this.blueprint.palette.accent, 3.0);
        continue;
      }

      // Collide bolts against scene objects & characters
      let blockedByProp = false;
      for (const entity of this.sceneEntityModels) {
        const hitDist = Math.hypot(b.x - entity.spec.x, b.z - entity.spec.z);
        const topY = entity.y + (entity.spec.kind === 'character' ? 2.1 : 2.8);
        if (hitDist < entity.spec.radius + 0.35 && b.y >= entity.y - 0.2 && b.y <= topY) {
          b.active = false;
          b.mesh.visible = false;
          this.spawnBurst(b.x, b.y, b.z, 7, entity.spec.accentHex, 4.2);
          blockedByProp = true;
          break;
        }
      }
      if (blockedByProp) continue;

      for (const obs of this.obstacles) {
        const hitDist = Math.hypot(b.x - obs.x, b.z - obs.z);
        const obsY = groundHeightAt(obs.x, obs.z, this.blueprint.biome);
        if (hitDist < obs.radius + 0.25 && b.y >= obsY && b.y <= obsY + 3.2) {
          b.active = false;
          b.mesh.visible = false;
          this.spawnBurst(b.x, b.y, b.z, 5, this.blueprint.palette.accent, 3.2);
          blockedByProp = true;
          break;
        }
      }
      if (blockedByProp) continue;

      if (b.fromPlayer) {
        for (const s of this.sentinels) {
          if (!s.alive || s.attackPhase === 'ko') continue;
          const hitDist = Math.hypot(b.x - s.x, b.z - s.z);
          if (hitDist < s.radius + 0.65 && Math.abs(b.y - (s.y + 1.4)) < 1.55) {
            b.active = false;
            b.mesh.visible = false;
            this.hitSentinel(s, b.vx, b.vz);
            break;
          }
        }
      } else {
        const playerDist = Math.hypot(b.x - this.playerX, b.z - this.playerZ);
        if (playerDist < 0.85 && Math.abs(b.y - (this.playerY + 1.35)) < 1.2) {
          b.active = false;
          b.mesh.visible = false;
          this.damagePlayer(20);
        }
      }
    }
  }

  private hitSentinel(s: ActiveSentinel, dirX: number, dirZ: number) {
    s.hp -= 1;
    s.flashTimer = 0.06;
    this.hitMarkerTimer = 0.14;

    const dirMag = Math.hypot(dirX, dirZ) || 1;
    if (s.archetype !== 'turret') {
      s.x += (dirX / dirMag) * 1.1;
      s.z += (dirZ / dirMag) * 1.1;
    }

    if (s.hp <= 0) {
      s.attackPhase = 'ko';
      s.koTimer = 0.35;
      this.sentinelsDefeated += 1;
      this.score += 150;
      this.hitstopTimer = 0.045;
      this.trauma = Math.min(1, this.trauma + 0.38);
      this.audio.playHit(true);
      this.spawnBurst(s.x, s.y + 1.4, s.z, 20, this.blueprint.palette.accent, 7.2);
      this.emitHudSnapshot();
    } else {
      this.score += 40;
      this.trauma = Math.min(1, this.trauma + 0.18);
      this.audio.playHit(false);
      this.spawnBurst(s.x, s.y + 1.4, s.z, 10, '#ffffff', 5.0);
    }
  }

  private damagePlayer(amount: number) {
    if (this.invulnTimer > 0 || this.pendingDefeat) return;
    this.hp = Math.max(0, this.hp - amount);
    this.invulnTimer = 0.7;
    this.damageFlashTimer = 0.28;
    this.trauma = Math.min(1, this.trauma + 0.65);
    this.audio.playDamage();
    this.emitHudSnapshot();

    if (this.hp <= 0) {
      this.pendingDefeat = true;
      this.defeatBeatTimer = 0.45;
    }
  }

  private updateParticles(dt: number) {
    let anyChanged = false;
    for (let i = 0; i < PARTICLE_POOL_SIZE; i++) {
      const p = this.particlePool[i];
      if (!p.active) continue;
      anyChanged = true;
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        _dummyObj.position.set(0, -50, 0);
        _dummyObj.scale.setScalar(0);
        _dummyObj.updateMatrix();
        this.particleInstanced.setMatrixAt(i, _dummyObj.matrix);
        continue;
      }
      p.vy -= 9.8 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      const t = p.life / p.maxLife;
      _dummyObj.position.set(p.x, p.y, p.z);
      _dummyObj.rotation.set(p.life * 6, p.life * 4, 0);
      _dummyObj.scale.setScalar(p.scale * t);
      _dummyObj.updateMatrix();
      this.particleInstanced.setMatrixAt(i, _dummyObj.matrix);
    }
    if (anyChanged) {
      this.particleInstanced.instanceMatrix.needsUpdate = true;
    }
  }

  private emitHudSnapshot() {
    const blips: MinimapBlip[] = [
      { x: SANCTUARY_POS.x, z: SANCTUARY_POS.z, kind: 'sanctuary' },
    ];
    for (const r of this.relicModels) {
      if (!r.state.collected) {
        blips.push({ x: r.state.x, z: r.state.z, kind: 'relic' });
      }
    }
    for (const s of this.sentinels) {
      if (s.alive && s.attackPhase !== 'ko') {
        blips.push({ x: s.x, z: s.z, kind: 'sentinel' });
      }
    }

    this.onHudUpdate({
      shellState: this.shellState,
      hp: Math.round(this.hp),
      maxHp: this.maxHp,
      stamina: Math.round(this.stamina),
      score: Math.round(this.score),
      relicsCollected: this.relicsCollected,
      totalRelics: this.blueprint.totalRelics,
      sentinelsDefeated: this.sentinelsDefeated,
      totalSentinels: this.sentinels.length,
      portalReady: this.portalReady,
      elapsedSeconds: Math.round(this.elapsedSeconds),
      pulseCooldownRatio: Math.min(1, this.pulseCooldown / this.pulseMaxCooldown),
      playerX: this.playerX,
      playerZ: this.playerZ,
      playerYaw: this.playerYaw,
      blips,
      hitMarkerActive: this.hitMarkerTimer > 0,
      damageFlashActive: this.damageFlashTimer > 0,
      collidedWith: this.collisionLabel,
      victory: this.victory,
    });
  }

  public dispose() {
    this.disposed = true;
    if (this.isTimerId) {
      clearTimeout(this.frameId);
    } else {
      cancelAnimationFrame(this.frameId);
    }

    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onWindowBlur);
    document.removeEventListener('visibilitychange', this.onVisibilityChange);
    this.renderer.domElement.removeEventListener('pointerdown', this.onCanvasPointerDown);
    window.removeEventListener('pointermove', this.onWindowPointerMove);
    window.removeEventListener('pointerup', this.onWindowPointerUp);
    window.removeEventListener('resize', this.onResize);
    document.exitPointerLock?.();

    this.textures.dispose();
    this.worldPhotoTexture?.dispose();
    this.audio.dispose();

    this.scene.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.geometry.dispose();
        if (Array.isArray(obj.material)) {
          obj.material.forEach((m) => m.dispose());
        } else {
          obj.material.dispose();
        }
      }
    });

    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
