import * as THREE from 'three';
import type { CinematicKind } from './ultimates';
import type { DetailProfile } from './worlds/types';
import type { SakugaBlastMeshes } from './pilot-assets';

interface CraterSlot {
  mesh: THREE.Mesh;
  mat: THREE.ShaderMaterial;
  active: boolean;
  kind: CinematicKind;
  x: number;
  z: number;
  age: number;
  duration: number;
  spawnClock: number;
}

interface PlumeParticle {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  age: number;
  life: number;
  baseSize: number;
  color: THREE.Color;
}

interface DebrisChunk {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  rx: number;
  ry: number;
  rz: number;
  vrx: number;
  vry: number;
  age: number;
  life: number;
  size: number;
  color: THREE.Color;
  bounced: boolean;
}

const KIND_INDEX: Record<CinematicKind, number> = {
  fox: 0,
  spirit: 1,
  skybreaker: 2,
  purple: 3,
};

const dummy = new THREE.Object3D();
const tmpColor = new THREE.Color();

/** Multi-octave Voronoi-fractured crater/scar shader modeled directly from ref_fox_ult_sakuga_v22 Panel 4. */
function createCraterMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -3,
    uniforms: {
      uTime: { value: 0 },
      uAge: { value: 0 },
      uDuration: { value: 12 },
      uKind: { value: 0 },
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uAge;
      uniform float uDuration;
      uniform float uKind;
      varying vec2 vUv;

      vec2 hash2(vec2 p) {
        p = vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)));
        return fract(sin(p) * 43758.5453);
      }
      float noise(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        float a = fract(sin(dot(i, vec2(127.1, 311.7))) * 43758.5453);
        float b = fract(sin(dot(i + vec2(1.0, 0.0), vec2(127.1, 311.7))) * 43758.5453);
        float c = fract(sin(dot(i + vec2(0.0, 1.0), vec2(127.1, 311.7))) * 43758.5453);
        float d = fract(sin(dot(i + vec2(1.0, 1.0), vec2(127.1, 311.7))) * 43758.5453);
        return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
      }
      // Voronoi crack edge distance (returns small value right along irregular rock fracture lines)
      float voronoiEdge(vec2 x) {
        vec2 n = floor(x), f = fract(x);
        float md1 = 8.0, md2 = 8.0;
        for (int j = -1; j <= 1; j++) {
          for (int i = -1; i <= 1; i++) {
            vec2 g = vec2(float(i), float(j));
            vec2 o = hash2(n + g);
            vec2 r = g + o - f;
            float d = dot(r, r);
            if (d < md1) { md2 = md1; md1 = d; }
            else if (d < md2) { md2 = d; }
          }
        }
        return sqrt(md2) - sqrt(md1);
      }

      void main() {
        vec2 p = vUv * 2.0 - 1.0;
        float r = length(p);
        if (r > 1.0) discard;
        float ang = atan(p.y, p.x);
        float t = clamp(uAge / max(0.01, uDuration), 0.0, 1.0);
        float fadeIn = smoothstep(0.0, 0.03, t);
        float fadeOut = smoothstep(1.0, 0.72, t);
        float heat = clamp(1.0 - t * 1.12, 0.0, 1.0);

        // Domain-warped organic crater silhouette & fractured Voronoi rock cracks
        float warpN = noise(p * 4.2 + vec2(uKind * 2.3)) * 0.16 + noise(p * 9.5) * 0.07;
        float wr = r + (warpN - 0.11);
        float crackEdge = voronoiEdge(p * 4.6 + vec2(warpN * 2.2, uKind * 1.7));
        float fineCrack = voronoiEdge(p * 9.2 + vec2(uKind * 3.1));
        float fracture = (1.0 - smoothstep(0.02, 0.11, crackEdge)) * smoothstep(0.92, 0.16, wr);
        float microCrack = (1.0 - smoothstep(0.015, 0.075, fineCrack)) * smoothstep(0.75, 0.12, wr) * 0.65;
        float allCracks = clamp(fracture + microCrack, 0.0, 1.0);

        float basin = smoothstep(0.92, 0.28, wr);
        float lip = smoothstep(0.56, 0.72, wr) * smoothstep(0.92, 0.74, wr);
        float core = smoothstep(0.42, 0.04, wr);

        vec3 col;
        float alpha;

        if (uKind < 0.5) {
          // Nine-Tail Fox: jagged charred obsidian crater with irregular glowing magma rock fissures
          float emberPulse = 0.8 + 0.2 * sin(uTime * 3.2 - wr * 6.0);
          vec3 soot = vec3(0.045, 0.038, 0.048);
          vec3 ashLip = vec3(0.16, 0.13, 0.15);
          vec3 magma = mix(vec3(0.92, 0.24, 0.05), vec3(1.0, 0.84, 0.34), clamp(core + allCracks * 0.45, 0.0, 1.0));
          col = mix(soot, ashLip, lip * 0.7);
          col = mix(col, magma * emberPulse * 1.4, clamp((allCracks * 1.15 + core * 0.42) * heat, 0.0, 1.0));
          alpha = basin * 0.84 + allCracks * heat * 0.35;
        } else if (uKind < 1.5) {
          // Spirit Bomb: vitrified indigo-glass impact basin with crackling azure plasma veins
          float wave = 0.55 + 0.45 * sin(wr * 15.0 - uTime * 4.0);
          vec3 glass = vec3(0.06, 0.11, 0.20);
          vec3 plasma = mix(vec3(0.20, 0.78, 1.0), vec3(0.90, 0.98, 1.0), wave * core);
          col = mix(glass, plasma * 1.35, clamp((allCracks * 1.05 + lip * 0.55 + core * 0.45) * heat, 0.0, 1.0));
          alpha = basin * 0.74 + lip * 0.36 * heat;
        } else if (uKind < 2.5) {
          // Skybreaker Slam: high-contrast manga ink-cracked stone slabs + chalk dust shock lip
          float inkCrack = step(0.32, allCracks);
          vec3 slab = vec3(0.14, 0.13, 0.17);
          vec3 ink = vec3(0.02, 0.015, 0.03);
          vec3 chalk = vec3(0.95, 0.91, 0.82);
          col = mix(slab, ink, inkCrack);
          col = mix(col, chalk, lip * (0.48 + 0.36 * heat));
          alpha = basin * 0.78 + inkCrack * 0.22;
        } else {
          // Hollow Purple: pitch-black reality erasure pit rimmed with jagged crimson-violet fractures
          float swirl = sin(ang * 4.0 + wr * 8.0 - uTime * 2.2) * 0.5 + 0.5;
          vec3 voidPit = vec3(0.018, 0.01, 0.035);
          vec3 rift = mix(vec3(0.55, 0.22, 1.0), vec3(1.0, 0.25, 0.58), swirl);
          col = mix(voidPit, rift * (0.9 + heat * 0.55), clamp(allCracks * 0.95 + lip * 0.85, 0.0, 1.0));
          alpha = basin * 0.88 + lip * 0.42 * heat;
        }

        alpha *= fadeIn * fadeOut;
        if (alpha < 0.01) discard;
        gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.92));
      }
    `,
  });
}

function createSakugaPillarMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: { value: 0 },
      uAge: { value: 0 },
      uColorA: { value: new THREE.Color('#ff4814') },
      uColorB: { value: new THREE.Color('#fff096') },
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uAge;
      uniform vec3 uColorA;
      uniform vec3 uColorB;
      varying vec2 vUv;
      void main() {
        float life = clamp(uAge / 2.2, 0.0, 1.0);
        float twist = sin(vUv.x * 18.849 + vUv.y * 10.0 - uTime * 9.0) * 0.5 + 0.5;
        float topFade = smoothstep(0.98, 0.52, vUv.y);
        float core = smoothstep(0.15, 0.85, twist) * topFade;
        float fade = smoothstep(0.0, 0.08, life) * smoothstep(1.0, 0.35, life);
        vec3 col = mix(uColorA, uColorB, smoothstep(0.45, 0.95, core));
        float alpha = (0.35 + core * 0.65) * fade * topFade * smoothstep(0.0, 0.14, vUv.y);
        if (alpha < 0.01) discard;
        gl_FragColor = vec4(col * 1.3, clamp(alpha, 0.0, 0.9));
      }
    `,
  });
}

function createSakugaShockMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: {
      uAge: { value: 0 },
      uColor: { value: new THREE.Color('#ffd98c') },
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uAge;
      uniform vec3 uColor;
      varying vec2 vUv;
      void main() {
        float life = clamp(uAge / 1.35, 0.0, 1.0);
        float edge = smoothstep(0.0, 0.35, vUv.y) * smoothstep(1.0, 0.65, vUv.y);
        float alpha = edge * (1.0 - life) * (1.0 - life) * 0.85;
        if (alpha < 0.01) discard;
        gl_FragColor = vec4(uColor * 1.35, alpha);
      }
    `,
  });
}

function createNineTailPlumeMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: { value: 0 },
      uAge: { value: 0 },
      uColorCore: { value: new THREE.Color('#fff7b8') },
      uColorMid: { value: new THREE.Color('#ff5414') },
      uColorTip: { value: new THREE.Color('#b81608') },
    },
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewPos;
      void main() {
        vUv = uv;
        vec4 worldPos = instanceMatrix * vec4(position, 1.0);
        vec4 mv = modelViewMatrix * worldPos;
        vViewPos = -mv.xyz;
        mat3 instMat3 = mat3(instanceMatrix);
        vNormalView = normalize(normalMatrix * (instMat3 * normal));
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uAge;
      uniform vec3 uColorCore;
      uniform vec3 uColorMid;
      uniform vec3 uColorTip;
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewPos;
      void main() {
        float life = clamp(uAge / 2.35, 0.0, 1.0);
        float strand = sin(vUv.x * 18.849 + vUv.y * 8.0 - uTime * 11.0) * 0.5 + 0.5;
        float fresnel = pow(1.0 - abs(dot(normalize(vNormalView), normalize(vViewPos))), 1.35);
        float tipErode = smoothstep(1.0, 0.72, vUv.y + life * 0.28 - strand * 0.14);
        float baseFade = smoothstep(0.0, 0.09, vUv.y);
        float lifeFade = smoothstep(0.0, 0.06, life) * smoothstep(1.0, 0.38, life);
        // Cel-stepped nine-tailed fox flame progression: incandescent gold core -> fiery vermilion -> dark crimson tip
        vec3 col = mix(uColorMid, uColorCore, smoothstep(0.28, 0.88, (1.0 - vUv.y) * 0.75 + strand * 0.35 + fresnel * 0.2));
        col = mix(col, uColorTip, smoothstep(0.58, 0.96, vUv.y));
        float alpha = (0.42 + strand * 0.36 + fresnel * 0.32) * tipErode * baseFade * lifeFade;
        if (alpha < 0.015) discard;
        gl_FragColor = vec4(col * 1.35, clamp(alpha, 0.0, 0.92));
      }
    `,
  });
}

function createFallbackNineTailPlume(): THREE.BufferGeometry {
  const geo = new THREE.ConeGeometry(0.18, 1.0, 8, 8, true);
  geo.rotateZ(-Math.PI / 2);
  geo.translate(0.5, 0.22, 0);
  return geo;
}

/**
 * Persistent 12.5-second post-explosion sakuga blast & environmental aftermath surviving into
 * live gameplay after an ultimate detonation: Blender-authored twisting helical chakra pillar,
 * 9 arching spectral fox-tail flame plumes (distinctive nine-tailed-fox identity), double
 * map-wide parabolic Mach-bell shockwaves, Voronoi-fractured glowing rock crater, rising dark
 * soot columns, drifting embers, and angular Yutapon Kyoto stone debris slabs.
 */
export class UltimateAftermath {
  readonly group = new THREE.Group();
  private profile: DetailProfile = 'desktop';

  private craterGeo = new THREE.PlaneGeometry(58, 58);
  private craters: CraterSlot[] = [];

  // Blender-authored sakuga blast structures (with procedural fallback)
  private pillarGeo: THREE.BufferGeometry = new THREE.CylinderGeometry(3.2, 6.4, 24, 16, 10, true);
  private pillarOwnsGeo = true;
  private pillarMat = createSakugaPillarMaterial();
  private pillarMesh: THREE.Mesh;

  private shockGeo: THREE.BufferGeometry = new THREE.RingGeometry(0.58, 1.0, 32);
  private shockOwnsGeo = true;
  private shockMat = createSakugaShockMaterial();
  private shockMesh: THREE.Mesh;
  private shockMat2 = createSakugaShockMaterial();
  private shockMesh2: THREE.Mesh;

  // 9 arching spectral fox-tail flame plumes (distinctive Nine-Tailed-Fox detonation silhouette!)
  private tailPlumeGeo: THREE.BufferGeometry = createFallbackNineTailPlume();
  private tailPlumeOwnsGeo = true;
  private tailPlumeMat = createNineTailPlumeMaterial();
  private tailPlumePool: THREE.InstancedMesh;

  private sakugaAge = -1;
  private sakugaKind: CinematicKind = 'fox';
  private sakugaOrigin = new THREE.Vector3();

  private plumeGeo = new THREE.IcosahedronGeometry(0.95, 1);
  private plumeMat = new THREE.MeshBasicMaterial({
    color: '#ffffff',
    transparent: true,
    opacity: 0.46,
    depthWrite: false,
  });
  private plumePool: THREE.InstancedMesh;
  private plumes: PlumeParticle[] = [];

  private debrisGeo: THREE.BufferGeometry = new THREE.DodecahedronGeometry(0.48, 0);
  private debrisOwnsGeo = true;
  private debrisMat = new THREE.MeshToonMaterial({ color: '#ffffff' });
  private debrisPool: THREE.InstancedMesh;
  private debris: DebrisChunk[] = [];

  private readonly maxPlumes = 96;
  private readonly maxDebris = 48;

  constructor(scene?: THREE.Scene) {
    this.group.name = 'ultimate-aftermath';
    this.craterGeo.rotateX(-Math.PI / 2);
    this.pillarGeo.translate(0, 12, 0);
    this.shockGeo.rotateX(-Math.PI / 2);

    this.pillarMesh = new THREE.Mesh(this.pillarGeo, this.pillarMat);
    this.pillarMesh.visible = false;
    this.pillarMesh.renderOrder = 6;
    this.shockMesh = new THREE.Mesh(this.shockGeo, this.shockMat);
    this.shockMesh.visible = false;
    this.shockMesh.renderOrder = 5;
    this.shockMesh2 = new THREE.Mesh(this.shockGeo, this.shockMat2);
    this.shockMesh2.visible = false;
    this.shockMesh2.renderOrder = 5;

    this.tailPlumePool = new THREE.InstancedMesh(this.tailPlumeGeo, this.tailPlumeMat, 9);
    this.tailPlumePool.count = 0;
    this.tailPlumePool.visible = false;
    this.tailPlumePool.renderOrder = 7;
    this.tailPlumePool.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.tailPlumePool.frustumCulled = false;

    this.group.add(this.pillarMesh, this.shockMesh, this.shockMesh2, this.tailPlumePool);

    for (let i = 0; i < 2; i++) {
      const mat = createCraterMaterial();
      const mesh = new THREE.Mesh(this.craterGeo, mat);
      mesh.visible = false;
      mesh.position.y = -0.33 + i * 0.004;
      mesh.renderOrder = 2;
      this.craters.push({
        mesh, mat, active: false, kind: 'fox', x: 0, z: 0, age: 0, duration: 12.5, spawnClock: 0,
      });
      this.group.add(mesh);
    }

    this.plumePool = new THREE.InstancedMesh(this.plumeGeo, this.plumeMat, this.maxPlumes);
    this.plumePool.count = 0;
    this.plumePool.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.plumePool.frustumCulled = false;
    this.group.add(this.plumePool);

    this.debrisPool = new THREE.InstancedMesh(this.debrisGeo, this.debrisMat, this.maxDebris);
    this.debrisPool.count = 0;
    this.debrisPool.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.debrisPool.frustumCulled = false;
    this.group.add(this.debrisPool);

    scene?.add(this.group);
  }

  setProfile(profile: DetailProfile) {
    this.profile = profile;
  }

  /** Upgrades blast pillar, Mach-bell shockwave, 9-tail flame plumes & Yutapon slabs with Blender 5.2 GLB meshes. */
  setSakugaMeshes(meshes: SakugaBlastMeshes) {
    if (meshes.pillar && meshes.pillar !== this.pillarGeo) {
      if (this.pillarOwnsGeo) this.pillarGeo.dispose();
      this.pillarGeo = meshes.pillar;
      this.pillarOwnsGeo = false;
      this.pillarMesh.geometry = this.pillarGeo;
    }
    if (meshes.shockRing && meshes.shockRing !== this.shockGeo) {
      if (this.shockOwnsGeo) this.shockGeo.dispose();
      this.shockGeo = meshes.shockRing;
      this.shockOwnsGeo = false;
      this.shockMesh.geometry = this.shockGeo;
      this.shockMesh2.geometry = this.shockGeo;
    }
    if (meshes.nineTailPlume && meshes.nineTailPlume !== this.tailPlumeGeo) {
      if (this.tailPlumeOwnsGeo) this.tailPlumeGeo.dispose();
      this.tailPlumeGeo = meshes.nineTailPlume;
      this.tailPlumeOwnsGeo = false;
      this.tailPlumePool.geometry = this.tailPlumeGeo;
    }
    if (meshes.yutaponSlab && meshes.yutaponSlab !== this.debrisGeo) {
      if (this.debrisOwnsGeo) this.debrisGeo.dispose();
      this.debrisGeo = meshes.yutaponSlab;
      this.debrisOwnsGeo = false;
      this.debrisPool.geometry = this.debrisGeo;
    }
  }

  /** Spawns map-wide sakuga blast (helical pillar + 9 arching fox-tail plumes + double Mach shockwaves) + persistent 12.5s crater. */
  trigger(kind: CinematicKind, x: number, z: number, reducedMotion = false) {
    let slot = this.craters.find((c) => !c.active);
    if (!slot) slot = this.craters[0].age >= this.craters[1].age ? this.craters[0] : this.craters[1];
    slot.active = true;
    slot.kind = kind;
    slot.x = x;
    slot.z = z;
    slot.age = 0;
    slot.duration = kind === 'skybreaker' ? 11.0 : 12.5;
    slot.spawnClock = 0;
    slot.mesh.position.set(x, -0.33, z);
    slot.mesh.visible = true;
    slot.mat.uniforms.uKind.value = KIND_INDEX[kind];
    slot.mat.uniforms.uAge.value = 0;
    slot.mat.uniforms.uDuration.value = slot.duration;

    if (reducedMotion) return;

    this.sakugaAge = 0;
    this.sakugaKind = kind;
    this.sakugaOrigin.set(x, 0, z);
    this.pillarMesh.position.set(x, -0.2, z);
    this.pillarMesh.visible = true;
    this.shockMesh.position.set(x, 0.35, z);
    this.shockMesh.visible = true;
    this.shockMesh2.position.set(x, 0.55, z);
    this.shockMesh2.visible = false;
    this.tailPlumePool.visible = kind === 'fox';
    this.tailPlumePool.count = kind === 'fox' ? 9 : 0;

    const [colA, colB, ringCol, ringCol2] =
      kind === 'fox' ? ['#ff3c0e', '#fff4a3', '#ffcf6b', '#ff7b3b']
      : kind === 'spirit' ? ['#1f8eff', '#e3fbff', '#7ce8ff', '#d6f8ff']
      : kind === 'skybreaker' ? ['#d64733', '#fff6df', '#f7edd4', '#ffd89e']
      : ['#6926ff', '#ff599e', '#c97dff', '#ff73b9'];
    this.pillarMat.uniforms.uColorA.value.set(colA);
    this.pillarMat.uniforms.uColorB.value.set(colB);
    this.shockMat.uniforms.uColor.value.set(ringCol);
    this.shockMat2.uniforms.uColor.value.set(ringCol2);

    const mobile = this.profile === 'mobile';
    const debrisCount = mobile ? 18 : 38;
    const debrisPalette =
      kind === 'fox' ? ['#202430', '#ff6426', '#3c4354']
      : kind === 'spirit' ? ['#26384f', '#58caff', '#98d2e8']
      : kind === 'skybreaker' ? ['#353240', '#efe5d6', '#5b5366']
      : ['#161026', '#985aff', '#ff4788'];

    for (let i = 0; i < debrisCount; i++) {
      const a = (i / debrisCount) * Math.PI * 2 + (i % 3) * 0.18;
      const spd = 11.0 + (i % 6) * 4.4;
      const cap = mobile ? Math.floor(this.maxDebris * 0.5) : this.maxDebris;
      if (this.debris.length >= cap) this.debris.shift();
      this.debris.push({
        x: x + Math.cos(a) * (3.2 + (i % 5) * 2.2),
        y: 0.85 + (i % 3) * 0.6,
        z: z + Math.sin(a) * (3.2 + (i % 5) * 2.2),
        vx: Math.cos(a) * spd,
        vy: 9.0 + (i % 5) * 3.4,
        vz: Math.sin(a) * spd,
        rx: i * 0.6, ry: i * 1.1, rz: i * 0.4,
        vrx: (i % 2 ? 1 : -1) * 5.8, vry: 4.3,
        age: 0, life: 7.4 + (i % 4) * 1.3,
        size: 0.72 + (i % 3) * 0.44,
        color: new THREE.Color(debrisPalette[i % debrisPalette.length]),
        bounced: false,
      });
    }

    const initialPlumes = mobile ? 14 : 28;
    for (let i = 0; i < initialPlumes; i++) this.spawnPlume(kind, x, z, i, 1.55);
  }

  private spawnPlume(kind: CinematicKind, cx: number, cz: number, seed: number, scaleBoost = 1) {
    const cap = this.profile === 'mobile' ? Math.floor(this.maxPlumes * 0.5) : this.maxPlumes;
    if (this.plumes.length >= cap) this.plumes.shift();
    const a = seed * 2.399963 + cx * 0.13;
    const r = 1.6 + (seed % 7) * 2.4;
    const colorHex =
      kind === 'fox' ? (seed % 3 === 0 ? '#ff7c32' : '#2d232b')
      : kind === 'spirit' ? (seed % 2 === 0 ? '#7de0ff' : '#d5eeff')
      : kind === 'skybreaker' ? '#ede5d8'
      : (seed % 2 === 0 ? '#8c56ff' : '#25153d');
    this.plumes.push({
      x: cx + Math.cos(a) * r,
      y: 0.35 + (seed % 3) * 0.35,
      z: cz + Math.sin(a) * r,
      vx: Math.cos(a) * (0.7 + (seed % 3) * 0.45),
      vy: (kind === 'purple' ? 1.8 : 2.8) + (seed % 4) * 0.58,
      vz: Math.sin(a) * (0.7 + (seed % 3) * 0.45),
      age: 0,
      life: 2.9 + (seed % 4) * 0.55,
      baseSize: (1.1 + (seed % 3) * 0.55) * scaleBoost,
      color: new THREE.Color(colorHex),
    });
  }

  update(time: number, dt: number, paused: boolean, reducedMotion: boolean) {
    const step = paused ? 0 : dt;
    let seed = Math.floor(time * 30);

    // Animate sakuga blast pillar, 9 arching spectral fox-tail plumes & double map-wide Mach-bell shockwaves
    if (this.sakugaAge >= 0) {
      this.sakugaAge += step;
      this.pillarMat.uniforms.uTime.value = reducedMotion ? 0 : time;
      this.pillarMat.uniforms.uAge.value = this.sakugaAge;
      this.tailPlumeMat.uniforms.uTime.value = reducedMotion ? 0 : time;
      this.tailPlumeMat.uniforms.uAge.value = this.sakugaAge;
      this.shockMat.uniforms.uAge.value = this.sakugaAge;
      this.shockMat2.uniforms.uAge.value = Math.max(0, this.sakugaAge - 0.18);
      const pLife = this.sakugaAge / 2.35;
      if (pLife >= 1) {
        this.sakugaAge = -1;
        this.pillarMesh.visible = false;
        this.shockMesh.visible = false;
        this.shockMesh2.visible = false;
        this.tailPlumePool.visible = false;
        this.tailPlumePool.count = 0;
      } else {
        const rise = 0.55 + Math.min(1, pLife * 3.0) * 1.45;
        const spread = 1.0 + pLife * 0.85;
        this.pillarMesh.scale.set(spread, rise, spread);
        this.pillarMesh.rotation.y = reducedMotion ? 0 : time * 2.1;

        // Primary map-wide parabolic Mach-bell shockwave sweeping out to R = 132u
        const sLife = Math.min(1, this.sakugaAge / 1.45);
        this.shockMesh.visible = sLife < 1;
        const rScale = 8.0 + Math.pow(sLife, 0.52) * 124.0;
        const hScale = (1.0 - sLife * 0.58) * 32.0;
        this.shockMesh.scale.set(rScale, hScale, rScale);

        // Secondary atmospheric vapor Mach-bell collar staggered +0.18s behind primary front
        const s2Age = this.sakugaAge - 0.18;
        const s2Life = s2Age > 0 ? Math.min(1, s2Age / 1.48) : -1;
        this.shockMesh2.visible = s2Life >= 0 && s2Life < 1;
        if (this.shockMesh2.visible) {
          const rScale2 = 6.0 + Math.pow(s2Life, 0.54) * 122.0;
          const hScale2 = (1.0 - s2Life * 0.62) * 24.0;
          this.shockMesh2.scale.set(rScale2, hScale2, rScale2);
        }

        // 9 Colossal Arching Spectral Fox-Tail Flame Plumes (distinctive Nine-Tailed-Fox detonation!)
        if (this.sakugaKind === 'fox') {
          this.tailPlumePool.visible = true;
          this.tailPlumePool.count = 9;
          const erupt = Math.pow(Math.min(1, pLife * 2.5), 0.5);
          const settle = 1.0 - Math.max(0, (pLife - 0.65) / 0.35) * 0.22;
          const swirl = reducedMotion ? 0 : pLife * 0.55;
          for (let i = 0; i < 9; i++) {
            const ang = (i / 9) * Math.PI * 2 + swirl;
            const variance = 0.88 + (i % 3) * 0.14;
            const reach = (18.0 + erupt * 64.0) * variance;
            const height = (22.0 + erupt * 38.0) * variance * settle;
            const girth = (18.0 + erupt * 20.0) * variance * settle;
            dummy.position.set(this.sakugaOrigin.x, 1.5 + erupt * 3.0, this.sakugaOrigin.z);
            dummy.rotation.set(0, ang, (i % 2 === 0 ? 0.10 : -0.04) + pLife * 0.14);
            dummy.scale.set(reach, height, girth);
            dummy.updateMatrix();
            this.tailPlumePool.setMatrixAt(i, dummy.matrix);
          }
          this.tailPlumePool.instanceMatrix.needsUpdate = true;
        } else {
          this.tailPlumePool.visible = false;
          this.tailPlumePool.count = 0;
        }
      }
    }

    for (const slot of this.craters) {
      if (!slot.active) continue;
      slot.age += step;
      slot.mat.uniforms.uTime.value = reducedMotion ? 0 : time;
      slot.mat.uniforms.uAge.value = slot.age;
      if (slot.age >= slot.duration) {
        slot.active = false;
        slot.mesh.visible = false;
        continue;
      }
      if (!paused && !reducedMotion && slot.age < slot.duration * 0.74) {
        slot.spawnClock += step;
        const interval = this.profile === 'mobile' ? 0.38 : 0.2;
        if (slot.spawnClock >= interval) {
          slot.spawnClock = 0;
          const intensity = 1 - slot.age / (slot.duration * 0.76);
          this.spawnPlume(slot.kind, slot.x, slot.z, ++seed, 0.75 + intensity * 0.55);
        }
      }
    }

    let pCount = 0;
    for (let i = this.plumes.length - 1; i >= 0; i--) {
      const p = this.plumes[i];
      p.age += step;
      if (p.age >= p.life) { this.plumes.splice(i, 1); continue; }
      if (step > 0) {
        p.x += p.vx * step; p.y += p.vy * step; p.z += p.vz * step;
        p.vx *= Math.pow(0.95, step * 60);
        p.vz *= Math.pow(0.95, step * 60);
        p.vy = Math.max(0.4, p.vy * Math.pow(0.985, step * 60));
      }
      const t = p.age / p.life;
      const s = p.baseSize * (0.55 + t * 1.45) * Math.sin((1 - t * 0.88) * Math.PI * 0.5);
      dummy.position.set(p.x, p.y, p.z);
      dummy.rotation.set(p.age * 0.4, p.age * 0.6, 0);
      dummy.scale.setScalar(Math.max(0.01, s));
      dummy.updateMatrix();
      this.plumePool.setMatrixAt(pCount, dummy.matrix);
      tmpColor.copy(p.color).multiplyScalar(1 - t * 0.52);
      this.plumePool.setColorAt(pCount, tmpColor);
      pCount++;
    }
    this.plumePool.count = pCount;
    if (pCount > 0) {
      this.plumePool.instanceMatrix.needsUpdate = true;
      if (this.plumePool.instanceColor) this.plumePool.instanceColor.needsUpdate = true;
    }

    let dCount = 0;
    for (let i = this.debris.length - 1; i >= 0; i--) {
      const d = this.debris[i];
      d.age += step;
      if (d.age >= d.life) { this.debris.splice(i, 1); continue; }
      if (step > 0) {
        d.vy -= 18.0 * step;
        d.x += d.vx * step; d.y += d.vy * step; d.z += d.vz * step;
        if (d.y <= 0.12) {
          d.y = 0.12;
          if (!d.bounced && Math.abs(d.vy) > 1.5) {
            d.bounced = true; d.vy = -d.vy * 0.32;
            d.vx *= 0.45; d.vz *= 0.45; d.vrx *= 0.4; d.vry *= 0.4;
          } else {
            d.vy = 0;
            d.vx *= Math.pow(0.82, step * 60); d.vz *= Math.pow(0.82, step * 60);
            d.vrx *= Math.pow(0.82, step * 60); d.vry *= Math.pow(0.82, step * 60);
          }
        }
        d.rx += d.vrx * step; d.ry += d.vry * step;
      }
      const t = d.age / d.life;
      const sink = t > 0.78 ? 1 - (t - 0.78) / 0.22 : 1;
      dummy.position.set(d.x, d.y * sink, d.z);
      dummy.rotation.set(d.rx, d.ry, d.rz);
      dummy.scale.set(d.size * sink, d.size * 0.68 * sink, d.size * 0.88 * sink);
      dummy.updateMatrix();
      this.debrisPool.setMatrixAt(dCount, dummy.matrix);
      this.debrisPool.setColorAt(dCount, d.color);
      dCount++;
    }
    this.debrisPool.count = dCount;
    if (dCount > 0) {
      this.debrisPool.instanceMatrix.needsUpdate = true;
      if (this.debrisPool.instanceColor) this.debrisPool.instanceColor.needsUpdate = true;
    }
  }

  get activeCount() {
    return this.craters.filter((c) => c.active).length;
  }

  clear() {
    for (const c of this.craters) { c.active = false; c.mesh.visible = false; }
    this.sakugaAge = -1;
    this.pillarMesh.visible = false;
    this.shockMesh.visible = false;
    this.shockMesh2.visible = false;
    this.tailPlumePool.visible = false;
    this.tailPlumePool.count = 0;
    this.plumes.length = 0; this.plumePool.count = 0;
    this.debris.length = 0; this.debrisPool.count = 0;
  }

  dispose() {
    this.clear();
    this.craterGeo.dispose();
    for (const c of this.craters) c.mat.dispose();
    if (this.pillarOwnsGeo) this.pillarGeo.dispose();
    this.pillarMat.dispose();
    if (this.shockOwnsGeo) this.shockGeo.dispose();
    this.shockMat.dispose();
    this.shockMat2.dispose();
    if (this.tailPlumeOwnsGeo) this.tailPlumeGeo.dispose();
    this.tailPlumeMat.dispose();
    this.tailPlumePool.dispose();
    this.plumeGeo.dispose(); this.plumeMat.dispose(); this.plumePool.dispose();
    if (this.debrisOwnsGeo) this.debrisGeo.dispose();
    this.debrisMat.dispose(); this.debrisPool.dispose();
  }
}
