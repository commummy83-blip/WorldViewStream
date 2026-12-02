import * as THREE from 'three';
import {
  groundHeightAt,
  SANCTUARY_POS,
  WORLD_PLAY_RADIUS,
  type BiomeId,
  type ObstacleCircle,
  type SentinelArchetype,
  type WorldGameBlueprint,
} from './worldPalette';
import type { SceneEntitySpec } from './sceneEntities';

export interface ProceduralTextureSet {
  groundAlbedo: THREE.CanvasTexture;
  groundBump: THREE.CanvasTexture;
  stoneBump: THREE.CanvasTexture;
  contactShadow: THREE.CanvasTexture;
  dispose: () => void;
}

export function createProceduralTextures(
  _blueprint: WorldGameBlueprint,
  maxAnisotropy: number,
): ProceduralTextureSet {
  // 1a. Organic ground surface albedo detail map (SRGBColorSpace, multiplied by vertexColors)
  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = 256;
  albedoCanvas.height = 256;
  const aCtx = albedoCanvas.getContext('2d')!;
  aCtx.fillStyle = '#dcdcdc';
  aCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 2400; i++) {
    const rx = Math.abs((Math.sin(i * 19.31) * 43758.54) % 1) * 256;
    const ry = Math.abs((Math.sin(i * 91.73) * 43758.54) % 1) * 256;
    const r = 2 + (i % 5);
    const v = 185 + ((i * 17) % 65);
    aCtx.fillStyle = `rgba(${v},${v},${v},0.35)`;
    aCtx.beginPath();
    aCtx.arc(rx, ry, r, 0, Math.PI * 2);
    aCtx.fill();
  }
  const groundAlbedo = new THREE.CanvasTexture(albedoCanvas);
  groundAlbedo.colorSpace = THREE.SRGBColorSpace;
  groundAlbedo.wrapS = THREE.RepeatWrapping;
  groundAlbedo.wrapT = THREE.RepeatWrapping;
  groundAlbedo.repeat.set(24, 24);
  groundAlbedo.anisotropy = maxAnisotropy;

  // 1b. Grayscale terrain micro-relief bump/roughness map
  const groundCanvas = document.createElement('canvas');
  groundCanvas.width = 256;
  groundCanvas.height = 256;
  const gCtx = groundCanvas.getContext('2d')!;
  gCtx.fillStyle = '#808080';
  gCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 3200; i++) {
    const x = (Math.sin(i * 12.9898) * 43758.5453) % 1;
    const y = (Math.sin(i * 78.233) * 43758.5453) % 1;
    const px = Math.abs(x) * 256;
    const py = Math.abs(y) * 256;
    const shade = 95 + (i % 70);
    gCtx.fillStyle = `rgb(${shade},${shade},${shade})`;
    gCtx.fillRect(px, py, 3, 3);
  }
  const groundBump = new THREE.CanvasTexture(groundCanvas);
  groundBump.wrapS = THREE.RepeatWrapping;
  groundBump.wrapT = THREE.RepeatWrapping;
  groundBump.repeat.set(24, 24);
  groundBump.anisotropy = maxAnisotropy;

  // 2. Grayscale stone masonry relief map
  const stoneCanvas = document.createElement('canvas');
  stoneCanvas.width = 256;
  stoneCanvas.height = 256;
  const sCtx = stoneCanvas.getContext('2d')!;
  sCtx.fillStyle = '#909090';
  sCtx.fillRect(0, 0, 256, 256);
  sCtx.strokeStyle = '#484848';
  sCtx.lineWidth = 3;
  for (let row = 0; row < 6; row++) {
    const y = row * 42;
    sCtx.beginPath();
    sCtx.moveTo(0, y);
    sCtx.lineTo(256, y);
    sCtx.stroke();
    const offset = (row % 2) * 32;
    for (let col = 0; col < 4; col++) {
      const x = (col * 64 + offset) % 256;
      sCtx.beginPath();
      sCtx.moveTo(x, y);
      sCtx.lineTo(x, y + 42);
      sCtx.stroke();
    }
  }
  const stoneBump = new THREE.CanvasTexture(stoneCanvas);
  stoneBump.wrapS = THREE.RepeatWrapping;
  stoneBump.wrapT = THREE.RepeatWrapping;
  stoneBump.repeat.set(2, 2);
  stoneBump.anisotropy = maxAnisotropy;

  // 3. Soft radial contact shadow disc
  const shadowCanvas = document.createElement('canvas');
  shadowCanvas.width = 128;
  shadowCanvas.height = 128;
  const shCtx = shadowCanvas.getContext('2d')!;
  const grad = shCtx.createRadialGradient(64, 64, 4, 64, 64, 60);
  grad.addColorStop(0, 'rgba(0,0,0,0.68)');
  grad.addColorStop(0.55, 'rgba(0,0,0,0.28)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  shCtx.fillStyle = grad;
  shCtx.fillRect(0, 0, 128, 128);
  const contactShadow = new THREE.CanvasTexture(shadowCanvas);

  return {
    groundAlbedo,
    groundBump,
    stoneBump,
    contactShadow,
    dispose: () => {
      groundAlbedo.dispose();
      groundBump.dispose();
      stoneBump.dispose();
      contactShadow.dispose();
    },
  };
}

export function createContactShadowDisc(
  shadowTex: THREE.Texture,
  radius: number,
): THREE.Mesh {
  const geo = new THREE.CircleGeometry(radius, 24);
  geo.rotateX(-Math.PI / 2);
  const mat = new THREE.MeshBasicMaterial({
    map: shadowTex,
    transparent: true,
    opacity: 0.45,
    depthWrite: false,
  });
  const disc = new THREE.Mesh(geo, mat);
  disc.position.y = 0.02;
  return disc;
}

export function createWorldBeaconSanctuary(params: {
  blueprint: WorldGameBlueprint;
  textures: ProceduralTextureSet;
  worldPhotoTexture: THREE.Texture | null;
}): {
  group: THREE.Group;
  coreMesh: THREE.Mesh;
  ringA: THREE.Mesh;
  ringB: THREE.Mesh;
  portalLight: THREE.PointLight;
} {
  const { blueprint, textures, worldPhotoTexture } = params;
  const accentColor = new THREE.Color(blueprint.palette.accent);
  const group = new THREE.Group();

  const stoneMat = new THREE.MeshStandardMaterial({
    color: 0x5c6169,
    roughness: 0.85,
    metalness: 0.08,
    bumpMap: textures.stoneBump,
    bumpScale: 0.05,
  });
  const bronzeMat = new THREE.MeshStandardMaterial({
    color: 0xa6834b,
    roughness: 0.28,
    metalness: 0.88,
  });
  const coreMat = new THREE.MeshStandardMaterial({
    color: accentColor,
    emissive: accentColor,
    emissiveIntensity: 0.5,
    roughness: 0.15,
    metalness: 0.25,
  });

  // 1-2. Stepped octagonal dais
  const base1 = new THREE.Mesh(new THREE.CylinderGeometry(5.2, 5.8, 0.5, 8), stoneMat);
  base1.position.y = 0.25;
  base1.receiveShadow = true;
  base1.castShadow = true;
  group.add(base1);

  const base2 = new THREE.Mesh(new THREE.CylinderGeometry(3.8, 4.2, 0.45, 8), stoneMat);
  base2.position.y = 0.725;
  base2.receiveShadow = true;
  group.add(base2);

  // 3-6. Four fluted buttress pillars with bronze capitals
  const pillarPositions: Array<[number, number]> = [
    [-2.7, -2.0],
    [2.7, -2.0],
    [-2.7, 2.0],
    [2.7, 2.0],
  ];
  for (const [px, pz] of pillarPositions) {
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.42, 6.2, 8), stoneMat);
    col.position.set(px, 3.85, pz);
    col.castShadow = true;
    col.receiveShadow = true;
    group.add(col);

    const cap = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.35, 0.95), bronzeMat);
    cap.position.set(px, 7.05, pz);
    group.add(cap);
  }

  // 7. Crown arch ring
  const crown = new THREE.Mesh(new THREE.TorusGeometry(3.3, 0.24, 12, 32), stoneMat);
  crown.rotation.x = Math.PI / 2;
  crown.position.y = 7.35;
  group.add(crown);

  // 8. Framed World Vista Tablet displaying the user's rendered image inside the 3D world
  const tabletFrame = new THREE.Mesh(new THREE.BoxGeometry(4.65, 2.72, 0.22), bronzeMat);
  tabletFrame.position.set(0, 2.75, -2.35);
  group.add(tabletFrame);

  const vistaMat = worldPhotoTexture
    ? new THREE.MeshStandardMaterial({
        map: worldPhotoTexture,
        color: 0xffffff,
        emissive: 0xffffff,
        emissiveMap: worldPhotoTexture,
        emissiveIntensity: 0.45,
        roughness: 0.3,
        metalness: 0.04,
      })
    : new THREE.MeshStandardMaterial({
        color: accentColor,
        emissive: accentColor,
        emissiveIntensity: 0.45,
        roughness: 0.25,
      });

  const vistaScreen = new THREE.Mesh(new THREE.PlaneGeometry(4.32, 2.43), vistaMat);
  vistaScreen.position.set(0, 2.75, -2.22);
  group.add(vistaScreen);

  // 9. Levitating Beacon Core + dual gyroscopic rings
  const coreMesh = new THREE.Mesh(new THREE.OctahedronGeometry(0.85, 0), coreMat);
  coreMesh.position.set(0, 4.4, 0);
  group.add(coreMesh);

  const ringA = new THREE.Mesh(new THREE.TorusGeometry(1.45, 0.08, 10, 28), bronzeMat);
  ringA.position.set(0, 4.4, 0);
  group.add(ringA);

  const ringB = new THREE.Mesh(new THREE.TorusGeometry(1.85, 0.06, 10, 28), bronzeMat);
  ringB.position.set(0, 4.4, 0);
  ringB.rotation.x = Math.PI / 3;
  group.add(ringB);

  const portalLight = new THREE.PointLight(accentColor, 2.5, 22, 1.6);
  portalLight.position.set(0, 4.5, 0);
  group.add(portalLight);

  const baseY = groundHeightAt(SANCTUARY_POS.x, SANCTUARY_POS.z, blueprint.biome);
  group.position.set(SANCTUARY_POS.x, baseY, SANCTUARY_POS.z);

  return { group, coreMesh, ringA, ringB, portalLight };
}

export function createRelicPedestal(
  accentHex: string,
  textures: ProceduralTextureSet,
): {
  group: THREE.Group;
  crystal: THREE.Mesh;
  halo: THREE.Mesh;
} {
  const accent = new THREE.Color(accentHex);
  const group = new THREE.Group();

  const plinthMat = new THREE.MeshStandardMaterial({
    color: 0x525963,
    roughness: 0.85,
    metalness: 0.05,
    bumpMap: textures.stoneBump,
    bumpScale: 0.03,
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: 0xc29c59,
    roughness: 0.25,
    metalness: 0.88,
  });
  const crystalMat = new THREE.MeshStandardMaterial({
    color: accent,
    emissive: accent,
    emissiveIntensity: 0.9,
    roughness: 0.14,
    metalness: 0.2,
  });

  // Part 1: Stepped pedestal base
  const plinth = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.72, 0.65, 8), plinthMat);
  plinth.position.y = 0.325;
  plinth.castShadow = true;
  group.add(plinth);

  // Part 2: Metallic collar
  const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.6, 0.12, 12), trimMat);
  collar.position.y = 0.68;
  group.add(collar);

  // Part 3: Inner cup
  const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.18, 0.22, 8), trimMat);
  cup.position.y = 0.82;
  group.add(cup);

  // Part 4: Floating crystal
  const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.42, 0), crystalMat);
  crystal.position.y = 1.55;
  group.add(crystal);

  // Part 5: Orbiting ring
  const halo = new THREE.Mesh(new THREE.TorusGeometry(0.68, 0.04, 8, 24), trimMat);
  halo.position.y = 1.55;
  halo.rotation.x = Math.PI / 3;
  group.add(halo);

  // Grounding contact shadow
  group.add(createContactShadowDisc(textures.contactShadow, 1.05));

  return { group, crystal, halo };
}

export function createSentinelGroup(
  archetype: SentinelArchetype,
  accentHex: string,
  textures: ProceduralTextureSet,
): {
  group: THREE.Group;
  bodyGroup: THREE.Group;
  telegraphRing: THREE.Mesh;
  materialsToFlash: THREE.MeshStandardMaterial[];
} {
  const group = new THREE.Group();
  const bodyGroup = new THREE.Group();
  group.add(bodyGroup);

  const darkHullMat = new THREE.MeshStandardMaterial({
    color: 0x262b33,
    roughness: 0.42,
    metalness: 0.72,
  });
  const stoneArmorMat = new THREE.MeshStandardMaterial({
    color: 0x5c626d,
    roughness: 0.84,
    metalness: 0.12,
    bumpMap: textures.stoneBump,
    bumpScale: 0.03,
  });
  const bronzeMat = new THREE.MeshStandardMaterial({
    color: 0xb88b4a,
    roughness: 0.25,
    metalness: 0.88,
  });
  const eyeColor = archetype === 'chaser' ? 0xef4444 : archetype === 'orbiter' ? 0xf59e0b : 0x38bdf8;
  const eyeMat = new THREE.MeshStandardMaterial({
    color: eyeColor,
    emissive: eyeColor,
    emissiveIntensity: 1.4,
    roughness: 0.15,
    metalness: 0.1,
  });

  const materialsToFlash: THREE.MeshStandardMaterial[] = [
    darkHullMat,
    stoneArmorMat,
    bronzeMat,
    eyeMat,
  ];

  if (archetype === 'chaser') {
    // 5-part agile Wraith Stalker
    const torso = new THREE.Mesh(new THREE.ConeGeometry(0.62, 1.45, 5), darkHullMat);
    torso.position.y = 1.15;
    torso.rotation.x = Math.PI * 0.08;
    torso.castShadow = true;
    bodyGroup.add(torso);

    const crest = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.55, 0.75), bronzeMat);
    crest.position.set(0, 1.55, -0.05);
    bodyGroup.add(crest);

    const finL = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.75, 0.5), stoneArmorMat);
    finL.position.set(-0.56, 1.1, 0.1);
    finL.rotation.z = 0.28;
    bodyGroup.add(finL);

    const finR = finL.clone();
    finR.position.x = 0.56;
    finR.rotation.z = -0.28;
    bodyGroup.add(finR);

    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.16, 0.24), eyeMat);
    visor.position.set(0, 1.32, 0.42);
    bodyGroup.add(visor);
  } else if (archetype === 'orbiter') {
    // 6-part hovering Gale Sentinel
    const core = new THREE.Mesh(new THREE.IcosahedronGeometry(0.48, 0), darkHullMat);
    core.position.y = 1.65;
    core.castShadow = true;
    bodyGroup.add(core);

    const lens = new THREE.Mesh(new THREE.SphereGeometry(0.22, 12, 12), eyeMat);
    lens.position.set(0, 1.65, 0.42);
    bodyGroup.add(lens);

    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.76, 0.07, 8, 22), bronzeMat);
    ring.position.y = 1.65;
    ring.rotation.x = Math.PI / 2;
    bodyGroup.add(ring);

    for (let i = 0; i < 3; i++) {
      const ang = (i / 3) * Math.PI * 2;
      const vane = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.55, 0.22), stoneArmorMat);
      vane.position.set(Math.cos(ang) * 0.78, 1.65, Math.sin(ang) * 0.78);
      vane.rotation.y = -ang;
      bodyGroup.add(vane);
    }
  } else {
    // 7-part Obelisk Warden turret
    for (let i = 0; i < 3; i++) {
      const ang = (i / 3) * Math.PI * 2;
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.28, 1.15, 0.36), stoneArmorMat);
      leg.position.set(Math.cos(ang) * 0.58, 0.55, Math.sin(ang) * 0.58);
      leg.rotation.y = -ang;
      leg.rotation.z = 0.24;
      leg.castShadow = true;
      bodyGroup.add(leg);
    }

    const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.68, 0.42, 8), bronzeMat);
    collar.position.y = 1.18;
    bodyGroup.add(collar);

    const head = new THREE.Mesh(new THREE.CylinderGeometry(0.44, 0.5, 0.75, 6), darkHullMat);
    head.position.y = 1.72;
    bodyGroup.add(head);

    const prongL = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.72, 0.22), bronzeMat);
    prongL.position.set(-0.36, 2.25, 0.14);
    bodyGroup.add(prongL);

    const prongR = prongL.clone();
    prongR.position.x = 0.36;
    bodyGroup.add(prongR);

    const emitter = new THREE.Mesh(new THREE.OctahedronGeometry(0.28, 0), eyeMat);
    emitter.position.set(0, 2.25, 0.18);
    bodyGroup.add(emitter);
  }

  // Ground telegraph ring (hidden unless winding up attack)
  const telegraphGeo = new THREE.RingGeometry(1.15, 1.45, 28);
  telegraphGeo.rotateX(-Math.PI / 2);
  const telegraphMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(accentHex),
    transparent: true,
    opacity: 0,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const telegraphRing = new THREE.Mesh(telegraphGeo, telegraphMat);
  telegraphRing.position.y = 0.05;
  group.add(telegraphRing);

  group.add(createContactShadowDisc(textures.contactShadow, 1.15));

  return { group, bodyGroup, telegraphRing, materialsToFlash };
}

export function createFirstPersonCompassArm(accentHex: string): {
  group: THREE.Group;
  crystalTip: THREE.Mesh;
  azimuthRing: THREE.Mesh;
} {
  const accent = new THREE.Color(accentHex);
  const group = new THREE.Group();
  const rig = new THREE.Group();
  // Angle gracefully inward and forward so silhouette reads cleanly in 3/4 view
  rig.rotation.set(0.18, 0.34, -0.14);
  group.add(rig);

  const gripMat = new THREE.MeshStandardMaterial({
    color: 0x20252d,
    roughness: 0.8,
    metalness: 0.18,
  });
  const bronzeMat = new THREE.MeshStandardMaterial({
    color: 0xc2934e,
    roughness: 0.24,
    metalness: 0.9,
  });
  const crystalMat = new THREE.MeshStandardMaterial({
    color: accent,
    emissive: accent,
    emissiveIntensity: 1.25,
    roughness: 0.12,
    metalness: 0.2,
  });

  // 1. Sleek tapered dark handle
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.03, 0.36, 10), gripMat);
  shaft.rotation.x = Math.PI * 0.44;
  shaft.position.set(0, -0.02, 0.04);
  rig.add(shaft);

  // 2. Stepped brass collar sleeve
  const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.026, 0.08, 12), bronzeMat);
  collar.rotation.x = Math.PI * 0.44;
  collar.position.set(0, 0.015, -0.14);
  rig.add(collar);

  // 3. Dual side cradle arms holding the astrolabe ring
  const armL = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.016, 0.12), bronzeMat);
  armL.position.set(-0.048, 0.035, -0.22);
  armL.rotation.y = 0.24;
  rig.add(armL);

  const armR = armL.clone();
  armR.position.x = 0.048;
  armR.rotation.y = -0.24;
  rig.add(armR);

  // 4. Azimuth gyro ring
  const azimuthRing = new THREE.Mesh(new THREE.TorusGeometry(0.072, 0.01, 10, 28), bronzeMat);
  azimuthRing.position.set(0, 0.045, -0.26);
  rig.add(azimuthRing);

  // 5. Glowing crystal emitter core
  const crystalTip = new THREE.Mesh(new THREE.OctahedronGeometry(0.038, 0), crystalMat);
  crystalTip.position.set(0, 0.045, -0.26);
  rig.add(crystalTip);

  group.position.set(0.38, -0.27, -0.54);
  return { group, crystalTip, azimuthRing };
}

export function populateBiomeEnvironment(params: {
  scene: THREE.Scene;
  blueprint: WorldGameBlueprint;
  textures: ProceduralTextureSet;
  isSoftwareGl: boolean;
}): {
  obstacles: ObstacleCircle[];
  waterUniforms: { uTime: { value: number } } | null;
  skyDome: THREE.Mesh;
} {
  const { scene, blueprint, textures } = params;
  const biome: BiomeId = blueprint.biome;
  const obstacles: ObstacleCircle[] = [];

  // 1. Seamless Atmospheric Shader Sky Dome (zero banding or horizon seam)
  const skyGeo = new THREE.SphereGeometry(165, 32, 20);
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      uSkyTop: {
        value: new THREE.Color(blueprint.palette.skyTop).lerp(new THREE.Color('#4d7aa8'), 0.25),
      },
      uSkyHorizon: { value: new THREE.Color(blueprint.palette.skyHorizon) },
      uFogColor: { value: new THREE.Color(blueprint.palette.fogColor) },
      uSunDir: { value: new THREE.Vector3(0.48, 0.44, -0.76).normalize() },
      uSunColor: { value: new THREE.Color(0xfff1d0) },
    },
    vertexShader: `
      varying vec3 vLocalDir;
      void main() {
        vLocalDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 uSkyTop;
      uniform vec3 uSkyHorizon;
      uniform vec3 uFogColor;
      uniform vec3 uSunDir;
      uniform vec3 uSunColor;
      varying vec3 vLocalDir;
      void main() {
        vec3 dir = normalize(vLocalDir);
        float h = clamp(dir.y, -0.1, 1.0);
        vec3 col = mix(uFogColor, uSkyHorizon, smoothstep(0.0, 0.18, h));
        col = mix(col, uSkyTop, smoothstep(0.18, 0.78, h));
        float sunAmt = max(0.0, dot(dir, uSunDir));
        col += uSunColor * pow(sunAmt, 20.0) * 0.3;
        col += uSunColor * pow(sunAmt, 140.0) * 0.6;
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
  const skyDome = new THREE.Mesh(skyGeo, skyMat);
  scene.add(skyDome);

  // 2. Vertex-colored rolling terrain with procedural albedo detail texture
  const terrainGeo = new THREE.PlaneGeometry(180, 180, 96, 96);
  terrainGeo.rotateX(-Math.PI / 2);
  const posAttr = terrainGeo.attributes.position;
  const colors = new Float32Array(posAttr.count * 3);
  const cPrimary = new THREE.Color(blueprint.palette.groundPrimary);
  const cSecondary = new THREE.Color(blueprint.palette.groundSecondary);
  const cPath = new THREE.Color(blueprint.palette.groundSecondary).lerp(
    new THREE.Color('#9e927c'),
    0.35,
  );
  const tmpColor = new THREE.Color();

  for (let i = 0; i < posAttr.count; i++) {
    const x = posAttr.getX(i);
    const z = posAttr.getZ(i);
    const y = groundHeightAt(x, z, biome);
    posAttr.setY(i, y);

    // Subtle trail tint near central corridor
    const corridorBlend = Math.max(0, 1 - Math.abs(x) / 6.5);
    const noiseMix = Math.sin(x * 0.21) * Math.cos(z * 0.19) * 0.5 + 0.5;
    tmpColor.copy(cPrimary).lerp(cSecondary, noiseMix);
    if (z > -28 && z < 20) {
      tmpColor.lerp(cPath, corridorBlend * 0.55);
    }
    colors[i * 3] = tmpColor.r;
    colors[i * 3 + 1] = tmpColor.g;
    colors[i * 3 + 2] = tmpColor.b;
  }
  terrainGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  terrainGeo.computeVertexNormals();

  const terrainMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    map: textures.groundAlbedo,
    roughness: 0.9,
    metalness: 0.02,
    bumpMap: textures.groundBump,
    bumpScale: 0.09,
  });
  const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
  terrainMesh.receiveShadow = true;
  scene.add(terrainMesh);

  // 3. Curved stepping stones from spawn toward Sanctuary (+0.03 Y offset to avoid Z-fighting)
  const pathStoneGeo = new THREE.CylinderGeometry(1.15, 1.3, 0.12, 7);
  const pathStoneMat = new THREE.MeshStandardMaterial({
    color: 0x767c84,
    roughness: 0.88,
    metalness: 0.05,
    bumpMap: textures.stoneBump,
    bumpScale: 0.03,
  });
  const stepCount = 12;
  const stepInstanced = new THREE.InstancedMesh(pathStoneGeo, pathStoneMat, stepCount);
  stepInstanced.receiveShadow = true;
  const dummy = new THREE.Object3D();
  for (let i = 0; i < stepCount; i++) {
    const t = i / (stepCount - 1);
    const z = 12 - t * 33;
    const x = Math.sin(t * Math.PI * 1.4) * 1.6;
    const y = groundHeightAt(x, z, biome) + 0.04;
    dummy.position.set(x, y, z);
    dummy.rotation.set(0, t * 2.2, 0);
    dummy.scale.set(0.95 + (i % 3) * 0.1, 1, 0.85 + (i % 2) * 0.15);
    dummy.updateMatrix();
    stepInstanced.setMatrixAt(i, dummy.matrix);
  }
  stepInstanced.instanceMatrix.needsUpdate = true;
  stepInstanced.computeBoundingSphere();
  scene.add(stepInstanced);

  // 4. Optional animated water plane for courtyard, coastal, cavern
  let waterUniforms: { uTime: { value: number } } | null = null;
  if (blueprint.hasWater) {
    waterUniforms = { uTime: { value: 0 } };
    const waterGeo = new THREE.PlaneGeometry(170, 170, 32, 32);
    waterGeo.rotateX(-Math.PI / 2);
    const waterMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(blueprint.palette.waterColor),
      roughness: 0.18,
      metalness: 0.35,
      transparent: true,
      opacity: 0.82,
    });
    waterMat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = waterUniforms!.uTime;
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
           uniform float uTime;`,
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
           transformed.y += sin(position.x * 0.25 + uTime * 1.8) * 0.06 + cos(position.z * 0.22 + uTime * 1.4) * 0.05;`,
        );
    };
    const waterMesh = new THREE.Mesh(waterGeo, waterMat);
    waterMesh.position.y = biome === 'cavern' ? -0.38 : -0.65;
    scene.add(waterMesh);
  }

  // 5. Instanced Rocks & Flora (> 40 instances with ±15% scale & setColorAt tint variance)
  const rockGeo = new THREE.DodecahedronGeometry(1.15, 0);
  const rockMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.88,
    metalness: 0.06,
    bumpMap: textures.stoneBump,
    bumpScale: 0.04,
  });
  const rockCount = 54;
  const rocks = new THREE.InstancedMesh(rockGeo, rockMat, rockCount);
  rocks.castShadow = !params.isSoftwareGl;
  rocks.receiveShadow = true;

  const baseRockColor = new THREE.Color(biome === 'cavern' ? '#3f4b4f' : '#656b73');
  const rockTint = new THREE.Color();

  for (let i = 0; i < rockCount; i++) {
    const angle = (i / rockCount) * Math.PI * 2 + (i % 5) * 0.14;
    const isOuterBarrier = i >= 26;
    const dist = isOuterBarrier ? WORLD_PLAY_RADIUS - 1.5 + (i % 4) * 2.2 : 12 + (i % 7) * 5.2;
    const rx = Math.cos(angle) * dist;
    const rz = Math.sin(angle) * dist;

    // Keep central avenue & sanctuary clear
    if (!isOuterBarrier && Math.abs(rx) < 6.5 && rz > -30 && rz < 18) {
      dummy.position.set(rx + (rx >= 0 ? 9 : -9), groundHeightAt(rx + 9, rz, biome), rz);
    } else {
      dummy.position.set(rx, groundHeightAt(rx, rz, biome), rz);
    }

    const scale = (isOuterBarrier ? 2.1 : 0.75) * (0.85 + ((i * 7) % 10) * 0.03);
    dummy.position.y += scale * 0.35;
    dummy.rotation.set(i * 0.5, i * 1.1, i * 0.3);
    dummy.scale.set(scale * 1.15, scale * 0.82, scale);
    dummy.updateMatrix();
    rocks.setMatrixAt(i, dummy.matrix);

    rockTint.copy(baseRockColor).offsetHSL(0, 0, ((i % 5) - 2) * 0.035);
    rocks.setColorAt(i, rockTint);

    if (!isOuterBarrier) {
      obstacles.push({ x: dummy.position.x, z: dummy.position.z, radius: scale * 0.95 });
    }
  }
  rocks.instanceMatrix.needsUpdate = true;
  if (rocks.instanceColor) rocks.instanceColor.needsUpdate = true;
  rocks.computeBoundingSphere();
  scene.add(rocks);

  // 6. Composite 4-part Trees / Lantern Pillars / Sea Stacks placed around the world
  const trunkMat = new THREE.MeshStandardMaterial({
    color: biome === 'courtyard' ? 0x5c3e2c : 0x4b382a,
    roughness: 0.9,
    metalness: 0.02,
  });
  const canopyMat = new THREE.MeshStandardMaterial({
    color: biome === 'courtyard' ? 0xb3472b : 0x2d5434,
    roughness: 0.78,
    metalness: 0.02,
  });
  const stoneLanternMat = new THREE.MeshStandardMaterial({
    color: 0x6f757d,
    roughness: 0.82,
    metalness: 0.08,
  });
  const lanternGlowMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(blueprint.palette.accent),
    emissive: new THREE.Color(blueprint.palette.accent),
    emissiveIntensity: 1.1,
    roughness: 0.2,
  });

  const landmarkSpots: Array<[number, number]> = [
    [-9, 9],
    [9, 9],
    [-11, -3],
    [11, -4],
    [-10, -16],
    [10, -17],
    [-22, 6],
    [22, 6],
    [-23, -10],
    [23, -10],
    [-21, -24],
    [21, -24],
    [-12, 22],
    [12, 22],
  ];

  for (let idx = 0; idx < landmarkSpots.length; idx++) {
    const [lx, lz] = landmarkSpots[idx];
    const ly = groundHeightAt(lx, lz, biome);
    const propGroup = new THREE.Group();
    propGroup.position.set(lx, ly, lz);

    if (biome === 'alpine' || (biome === 'courtyard' && idx % 2 === 0)) {
      // 4-part layered tree
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.38, 2.4, 7), trunkMat);
      trunk.position.y = 1.2;
      trunk.castShadow = !params.isSoftwareGl;
      propGroup.add(trunk);

      const tier1 = new THREE.Mesh(new THREE.ConeGeometry(1.7, 2.6, 7), canopyMat);
      tier1.position.y = 2.9;
      tier1.castShadow = !params.isSoftwareGl;
      propGroup.add(tier1);

      const tier2 = new THREE.Mesh(new THREE.ConeGeometry(1.3, 2.2, 7), canopyMat);
      tier2.position.y = 4.3;
      propGroup.add(tier2);

      const tier3 = new THREE.Mesh(new THREE.ConeGeometry(0.85, 1.7, 7), canopyMat);
      tier3.position.y = 5.4;
      propGroup.add(tier3);

      obstacles.push({ x: lx, z: lz, radius: 0.7 });
    } else {
      // 4-part Stone Waymarker / Lantern Pillar
      const foot = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.45, 1.1), stoneLanternMat);
      foot.position.y = 0.225;
      propGroup.add(foot);

      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.34, 1.9, 6), stoneLanternMat);
      shaft.position.y = 1.35;
      shaft.castShadow = !params.isSoftwareGl;
      propGroup.add(shaft);

      const core = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.48, 0.45), lanternGlowMat);
      core.position.y = 2.52;
      propGroup.add(core);

      const cap = new THREE.Mesh(new THREE.ConeGeometry(0.82, 0.55, 4), stoneLanternMat);
      cap.position.y = 3.0;
      cap.rotation.y = Math.PI / 4;
      propGroup.add(cap);

      obstacles.push({ x: lx, z: lz, radius: 0.65 });
    }

    scene.add(propGroup);
  }

  return { obstacles, waterUniforms, skyDome };
}

export function createSceneEntityGroup(
  spec: SceneEntitySpec,
  textures: ProceduralTextureSet,
  isSoftwareGl: boolean,
): {
  group: THREE.Group;
  bodyGroup: THREE.Group;
} {
  const group = new THREE.Group();
  const bodyGroup = new THREE.Group();
  group.add(bodyGroup);

  const primaryMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(spec.colorHex),
    roughness: 0.78,
    metalness: 0.12,
    bumpMap: textures.stoneBump,
    bumpScale: 0.02,
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(spec.accentHex),
    roughness: 0.3,
    metalness: 0.72,
  });
  const darkMat = new THREE.MeshStandardMaterial({
    color: 0x262b33,
    roughness: 0.65,
    metalness: 0.25,
  });
  const glowMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(spec.accentHex),
    emissive: new THREE.Color(spec.accentHex),
    emissiveIntensity: 1.1,
    roughness: 0.2,
  });

  if (spec.kind === 'character') {
    if (spec.archetype === 'automaton') {
      const legs = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.34, 0.75, 8), darkMat);
      legs.position.y = 0.375;
      bodyGroup.add(legs);

      const chassis = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.78, 0.44), primaryMat);
      chassis.position.y = 1.15;
      chassis.castShadow = !isSoftwareGl;
      bodyGroup.add(chassis);

      const shoulderPad = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.18, 0.48), trimMat);
      shoulderPad.position.y = 1.5;
      bodyGroup.add(shoulderPad);

      const head = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.28, 0.38, 8), darkMat);
      head.position.y = 1.78;
      bodyGroup.add(head);

      const visor = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.12, 0.24), glowMat);
      visor.position.set(0, 1.8, 0.16);
      bodyGroup.add(visor);
    } else if (spec.archetype === 'guardian') {
      const robe = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.52, 1.28, 8), primaryMat);
      robe.position.y = 0.64;
      robe.castShadow = !isSoftwareGl;
      bodyGroup.add(robe);

      const mantle = new THREE.Mesh(new THREE.ConeGeometry(0.55, 0.45, 8), trimMat);
      mantle.position.y = 1.32;
      bodyGroup.add(mantle);

      const helm = new THREE.Mesh(new THREE.SphereGeometry(0.24, 12, 10), darkMat);
      helm.position.y = 1.66;
      bodyGroup.add(helm);

      const crest = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.24, 0.34), glowMat);
      crest.position.y = 1.92;
      bodyGroup.add(crest);

      const staff = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 2.0, 6), trimMat);
      staff.position.set(0.46, 1.0, 0.15);
      bodyGroup.add(staff);
    } else {
      // traveler
      const coat = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.44, 1.18, 8), primaryMat);
      coat.position.y = 0.59;
      coat.castShadow = !isSoftwareGl;
      bodyGroup.add(coat);

      const pack = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.54, 0.26), darkMat);
      pack.position.set(0, 1.02, -0.26);
      bodyGroup.add(pack);

      const scarf = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.07, 8, 16), trimMat);
      scarf.position.y = 1.24;
      scarf.rotation.x = Math.PI / 2;
      bodyGroup.add(scarf);

      const head = new THREE.Mesh(new THREE.SphereGeometry(0.22, 12, 10), darkMat);
      head.position.y = 1.48;
      bodyGroup.add(head);

      const lanternOrb = new THREE.Mesh(new THREE.OctahedronGeometry(0.14, 0), glowMat);
      lanternOrb.position.set(0.42, 1.15, 0.22);
      bodyGroup.add(lanternOrb);
    }
  } else {
    // Scene Objects
    if (spec.archetype === 'arch') {
      const colL = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.34, 3.2, 8), primaryMat);
      colL.position.set(-1.15, 1.6, 0);
      colL.castShadow = !isSoftwareGl;
      bodyGroup.add(colL);

      const colR = colL.clone();
      colR.position.x = 1.15;
      bodyGroup.add(colR);

      const lintel = new THREE.Mesh(new THREE.BoxGeometry(3.1, 0.42, 0.62), trimMat);
      lintel.position.y = 3.25;
      bodyGroup.add(lintel);

      const crown = new THREE.Mesh(new THREE.BoxGeometry(3.5, 0.24, 0.78), primaryMat);
      crown.position.y = 3.55;
      bodyGroup.add(crown);
    } else if (spec.archetype === 'vessel') {
      const hull = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.55, 2.8), primaryMat);
      hull.position.y = 0.28;
      hull.castShadow = !isSoftwareGl;
      bodyGroup.add(hull);

      const prow = new THREE.Mesh(new THREE.ConeGeometry(0.75, 1.1, 4), primaryMat);
      prow.rotation.x = Math.PI / 2;
      prow.rotation.y = Math.PI / 4;
      prow.position.set(0, 0.34, 1.8);
      bodyGroup.add(prow);

      const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 2.4, 6), trimMat);
      mast.position.set(0, 1.45, 0.15);
      bodyGroup.add(mast);

      const beacon = new THREE.Mesh(new THREE.OctahedronGeometry(0.18, 0), glowMat);
      beacon.position.set(0, 2.65, 0.15);
      bodyGroup.add(beacon);
    } else if (spec.archetype === 'crate') {
      const box1 = new THREE.Mesh(new THREE.BoxGeometry(1.15, 1.05, 1.15), primaryMat);
      box1.position.y = 0.525;
      box1.castShadow = !isSoftwareGl;
      bodyGroup.add(box1);

      const frame = new THREE.Mesh(new THREE.BoxGeometry(1.22, 0.18, 1.22), trimMat);
      frame.position.y = 0.98;
      bodyGroup.add(frame);

      const box2 = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.58, 0.68), darkMat);
      box2.position.set(0.14, 1.34, -0.1);
      box2.rotation.y = 0.4;
      bodyGroup.add(box2);
    } else if (spec.archetype === 'lantern') {
      const base = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.36, 0.85), darkMat);
      base.position.y = 0.18;
      bodyGroup.add(base);

      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.2, 1.65, 6), primaryMat);
      post.position.y = 1.18;
      post.castShadow = !isSoftwareGl;
      bodyGroup.add(post);

      const core = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.48, 0.44), glowMat);
      core.position.y = 2.18;
      bodyGroup.add(core);

      const hood = new THREE.Mesh(new THREE.ConeGeometry(0.68, 0.46, 4), trimMat);
      hood.position.y = 2.62;
      hood.rotation.y = Math.PI / 4;
      bodyGroup.add(hood);
    } else if (spec.archetype === 'tree') {
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.42, 2.3, 7), darkMat);
      trunk.position.y = 1.15;
      trunk.castShadow = !isSoftwareGl;
      bodyGroup.add(trunk);

      const tier1 = new THREE.Mesh(new THREE.ConeGeometry(1.55, 2.2, 7), primaryMat);
      tier1.position.y = 2.75;
      bodyGroup.add(tier1);

      const tier2 = new THREE.Mesh(new THREE.ConeGeometry(1.1, 1.8, 7), primaryMat);
      tier2.position.y = 4.05;
      bodyGroup.add(tier2);
    } else if (spec.archetype === 'pillar') {
      const plinth = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.9, 0.45, 6), darkMat);
      plinth.position.y = 0.225;
      bodyGroup.add(plinth);

      const obelisk = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.58, 2.6, 6), primaryMat);
      obelisk.position.y = 1.7;
      obelisk.castShadow = !isSoftwareGl;
      bodyGroup.add(obelisk);

      const rune = new THREE.Mesh(new THREE.OctahedronGeometry(0.32, 0), glowMat);
      rune.position.y = 3.25;
      bodyGroup.add(rune);
    } else {
      // boulder cluster
      const rockMain = new THREE.Mesh(new THREE.DodecahedronGeometry(1.05, 0), primaryMat);
      rockMain.position.set(0, 0.72, 0);
      rockMain.scale.set(1.15, 0.85, 1.0);
      rockMain.castShadow = !isSoftwareGl;
      bodyGroup.add(rockMain);

      const rockSide = new THREE.Mesh(new THREE.DodecahedronGeometry(0.62, 0), darkMat);
      rockSide.position.set(0.68, 0.42, 0.35);
      bodyGroup.add(rockSide);

      const mossCap = new THREE.Mesh(new THREE.DodecahedronGeometry(0.48, 0), trimMat);
      mossCap.position.set(-0.35, 1.25, -0.1);
      mossCap.scale.set(1.2, 0.4, 1.1);
      bodyGroup.add(mossCap);
    }
  }

  group.add(createContactShadowDisc(textures.contactShadow, spec.radius * 1.15));
  group.rotation.y = spec.yaw;
  return { group, bodyGroup };
}

