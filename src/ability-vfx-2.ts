import * as THREE from 'three';
import {
  Arena,
  KI_CHARGE,
  VEIL_RADIUS,
  angleDelta,
  serpentScale,
  type GameEvent,
} from './simulation';
import type { DetailProfile } from './worlds/types';
import type { RenderAnchor } from './vfx-anchors';

export interface PilotVfxMeshes {
  kiLance?: THREE.BufferGeometry;
  foxMantle?: THREE.BufferGeometry;
}

interface GroundScorch {
  x: number;
  z: number;
  angle: number;
  age: number;
  duration: number;
  radius: number;
  kind: 'fox' | 'ki' | 'veil' | 'graze';
}

interface BurstParticle {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  age: number;
  life: number;
  size: number;
  color: THREE.Color;
  gravity: number;
  drag: number;
  kind: 'spark' | 'smoke' | 'ember';
}

interface WhipArc {
  x: number;
  y: number;
  z: number;
  angle: number;
  age: number;
  life: number;
  scale: number;
  color: THREE.Color;
}

const dummy = new THREE.Object3D();
const tmpColor = new THREE.Color();

/** Procedural fallback twisted helical lance geometry (upgraded when Blender pilot GLB is loaded). */
function createFallbackKiLance(): THREE.BufferGeometry {
  const geo = new THREE.CylinderGeometry(0.12, 0.68, 4.6, 12, 10, true);
  geo.rotateX(Math.PI / 2);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const twist = z * 0.95;
    const c = Math.cos(twist), s = Math.sin(twist);
    const rib = 1 + 0.16 * Math.sin(Math.atan2(y, x) * 4 + z * 2.2);
    pos.setXYZ(i, (x * c - y * s) * rib, (x * s + y * c) * rib, z);
  }
  geo.computeVertexNormals();
  return geo;
}

/** Procedural fallback swept flame-vortex mantle for Fox Rush (upgraded when Blender pilot GLB is loaded). */
function createFallbackFoxMantle(): THREE.BufferGeometry {
  const geo = new THREE.ConeGeometry(1.45, 3.8, 14, 8, true);
  geo.rotateX(-Math.PI / 2);
  geo.translate(0, 0.1, -1.2);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const swirl = z * 0.65;
    const c = Math.cos(swirl), s = Math.sin(swirl);
    const flute = 1 + 0.18 * Math.sin(Math.atan2(y, x) * 5 + z * 1.4);
    pos.setXYZ(i, (x * c - y * s) * flute, (x * s + y * c) * flute * 0.78, z);
  }
  geo.computeVertexNormals();
  return geo;
}

function createFireMantleMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: { value: 0 },
      uIntensity: { value: 0 },
    },
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewPos;
      void main() {
        vUv = uv;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vViewPos = -mv.xyz;
        vNormalView = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uIntensity;
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewPos;
      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
      }
      float noise(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
                   mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
      }
      void main() {
        float flow = noise(vec2(vUv.x * 6.0 + uTime * 1.8, vUv.y * 5.0 - uTime * 7.5));
        float flow2 = noise(vec2(vUv.x * 11.0 - uTime * 2.4, vUv.y * 8.0 - uTime * 11.0));
        float flames = flow * 0.65 + flow2 * 0.35;
        float tipFade = smoothstep(0.02, 0.25, vUv.y) * smoothstep(1.0, 0.28, vUv.y);
        float erode = smoothstep(0.24, 0.72, flames + (1.0 - vUv.y) * 0.35);
        float fresnel = pow(1.0 - abs(dot(normalize(vNormalView), normalize(vViewPos))), 1.6);
        vec3 core = vec3(1.0, 0.94, 0.62);
        vec3 mid = vec3(1.0, 0.45, 0.12);
        vec3 rim = vec3(0.95, 0.16, 0.08);
        vec3 col = mix(rim, mid, smoothstep(0.2, 0.65, flames));
        col = mix(col, core, smoothstep(0.62, 0.95, flames + fresnel * 0.35));
        float alpha = erode * tipFade * (0.45 + fresnel * 0.55) * uIntensity;
        if (alpha < 0.02) discard;
        gl_FragColor = vec4(col * 1.25, alpha * 0.85);
      }
    `,
  });
}

function createKiLanceMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: { value: 0 },
    },
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewPos;
      void main() {
        vUv = uv;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vViewPos = -mv.xyz;
        vNormalView = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewPos;
      void main() {
        float helix = sin((vUv.x * 6.28318 * 3.0) + (vUv.y * 14.0) - uTime * 22.0) * 0.5 + 0.5;
        float coreBand = smoothstep(0.15, 0.85, helix);
        float ndv = abs(dot(normalize(vNormalView), normalize(vViewPos)));
        float rim = pow(1.0 - ndv, 1.4);
        float tail = smoothstep(0.0, 0.25, vUv.y) * smoothstep(1.0, 0.72, vUv.y);
        vec3 whiteCore = vec3(0.95, 0.99, 1.0);
        vec3 azure = vec3(0.24, 0.78, 1.0);
        vec3 goldArc = vec3(1.0, 0.74, 0.28);
        vec3 col = mix(azure, whiteCore, ndv * 0.75 + coreBand * 0.25);
        col = mix(col, goldArc, rim * step(0.65, helix) * 0.7);
        float alpha = (0.38 + coreBand * 0.48 + rim * 0.35) * tail;
        gl_FragColor = vec4(col * 1.3, clamp(alpha, 0.0, 0.95));
      }
    `,
  });
}

function createVeilDomainMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: { value: 0 },
      uOpacity: { value: 0 },
      uCollapse: { value: 0 },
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
      uniform float uOpacity;
      uniform float uCollapse;
      varying vec2 vUv;
      void main() {
        vec2 p = vUv * 2.0 - 1.0;
        float r = length(p);
        if (r > 1.0) discard;
        float ang = atan(p.y, p.x);
        float ripple = sin(r * 22.0 - uTime * 5.2 + sin(ang * 6.0 + uTime * 1.8) * 0.6) * 0.5 + 0.5;
        float grid = abs(sin(ang * 12.0 + r * 6.0 - uTime * 1.4)) * smoothstep(0.25, 0.96, r);
        float outerRing = smoothstep(0.89, 0.97, r) * smoothstep(1.0, 0.96, r);
        float innerRing = smoothstep(0.60, 0.63, r) * smoothstep(0.66, 0.63, r);
        float collapseRing = uCollapse > 0.01 ? smoothstep(0.08, 0.0, abs(r - (1.0 - uCollapse * 0.85))) : 0.0;
        vec3 deepVoid = vec3(0.26, 0.14, 0.58);
        vec3 cyanGlow = vec3(0.55, 0.88, 1.0);
        vec3 violet = vec3(0.75, 0.54, 1.0);
        vec3 col = mix(deepVoid, violet, ripple * 0.6 + grid * 0.35);
        col = mix(col, cyanGlow, outerRing * 0.95 + innerRing * 0.55 + collapseRing);
        float fill = (0.09 + ripple * 0.07 + grid * 0.06) * smoothstep(1.0, 0.72, r);
        float alpha = (fill + outerRing * 0.78 + innerRing * 0.32 + collapseRing * 0.85) * uOpacity;
        gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.88));
      }
    `,
  });
}

function createConvergenceMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: { value: 0 },
      uProgress: { value: 0 },
      uActive: { value: 0 },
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
      uniform float uProgress;
      uniform float uActive;
      varying vec2 vUv;
      void main() {
        vec2 p = vUv * 2.0 - 1.0;
        float r = length(p);
        if (r > 1.0) discard;
        float ang = atan(p.y, p.x);
        float spokes = smoothstep(0.82, 0.98, abs(cos(ang * 4.0 + uTime * (1.2 + uActive * 1.6))));
        float outer = smoothstep(0.90, 0.96, r) * smoothstep(1.0, 0.96, r);
        float closingRadius = mix(0.95, 0.16, uProgress);
        float closingRing = (1.0 - uActive) * smoothstep(0.055, 0.0, abs(r - closingRadius));
        float pulse = 0.55 + 0.45 * sin(uTime * 7.0 - r * 10.0);
        vec3 gold = vec3(1.0, 0.84, 0.38);
        vec3 violet = vec3(0.68, 0.46, 1.0);
        vec3 col = mix(violet, gold, uActive * 0.65 + closingRing + outer * 0.5);
        float body = (0.08 + spokes * 0.14 * pulse) * smoothstep(1.0, 0.2, r);
        float alpha = clamp(body + outer * 0.72 + closingRing * 0.85, 0.0, 0.85);
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
}

function createScorchMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    uniforms: {
      uColor: { value: new THREE.Color('#ff6a2b') },
      uOpacity: { value: 0 },
      uHeat: { value: 0 },
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      uniform float uOpacity;
      uniform float uHeat;
      varying vec2 vUv;
      void main() {
        vec2 p = vUv * 2.0 - 1.0;
        float r = length(p);
        if (r > 1.0) discard;
        float ang = atan(p.y, p.x);
        float crack = smoothstep(0.76, 0.96, abs(sin(ang * 7.0 + r * 5.0)));
        float ring = smoothstep(0.55, 0.78, r) * smoothstep(0.96, 0.72, r);
        float charFill = smoothstep(0.98, 0.18, r) * 0.58;
        vec3 darkChar = vec3(0.07, 0.06, 0.09);
        vec3 col = mix(darkChar, uColor * 1.35, clamp((crack * 0.75 + ring * 0.8) * uHeat, 0.0, 1.0));
        float alpha = (charFill + ring * uHeat * 0.55) * uOpacity;
        gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.86));
      }
    `,
  });
}

/**
 * Choreographed v2.1 normal-ability VFX & arena-event visuals.
 * Lives as a sibling group to SkillEffects so SkillEffects' 6-mesh unit contract remains unchanged.
 */
export class AbilityVfx2 {
  readonly group = new THREE.Group();
  private profile: DetailProfile = 'desktop';

  // Mesh-assisted Fox Rush flame mantle (reuses Blender pilot GLB geometry if loaded).
  private foxMantleGeo: THREE.BufferGeometry;
  private foxMantleOwnsGeo = true;
  private foxMantleMat = createFireMantleMaterial();
  private foxMantle: THREE.Mesh;

  // Mesh-assisted Kairo Ki Cannon lances (pooled up to 6 concurrent shots) + charge halo.
  private kiLanceGeo: THREE.BufferGeometry;
  private kiLanceOwnsGeo = true;
  private kiLanceMat = createKiLanceMaterial();
  private kiLances: THREE.Mesh[] = [];
  private kiChargeRing: THREE.Mesh;
  private kiChargeCore: THREE.Mesh;

  // Shiro Infinity Veil domain barrier + cursed shackle rings for slowed rivals.
  private veilDiscMat = createVeilDomainMaterial();
  private veilDisc: THREE.Mesh;
  private veilRim: THREE.Mesh;
  private veilCollapseAge = -1;
  private veilLastPos = new THREE.Vector3();
  private wasVeilActive = false;
  private shackleGeo = new THREE.TorusGeometry(1.15, 0.08, 6, 20);
  private shackleMat = new THREE.MeshBasicMaterial({
    color: '#c4a6ff',
    transparent: true,
    opacity: 0.78,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  private shacklePool: THREE.Mesh[] = [];

  // Spirit Convergence arena-event ground sigil + vertical light pillar.
  private convMat = createConvergenceMaterial();
  private convDisc: THREE.Mesh;
  private convPillar: THREE.Mesh;

  // Bounded instanced particles (sparks, embers, Pomu comic steam) + whip slash arcs + ground scorches.
  private particleGeo = new THREE.IcosahedronGeometry(0.45, 0);
  private particleMat = new THREE.MeshBasicMaterial({
    color: '#ffffff',
    transparent: true,
    opacity: 0.88,
    depthWrite: false,
  });
  private particlePool: THREE.InstancedMesh;
  private particles: BurstParticle[] = [];

  private whipGeo = new THREE.RingGeometry(0.75, 1.35, 18, 1, -Math.PI * 0.45, Math.PI * 0.9);
  private whipMat = new THREE.MeshBasicMaterial({
    color: '#fff2d2',
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.82,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  private whipPool: THREE.InstancedMesh;
  private whips: WhipArc[] = [];

  private scorchGeo = new THREE.PlaneGeometry(1, 1);
  private scorches: Array<{ mesh: THREE.Mesh; mat: THREE.ShaderMaterial; data: GroundScorch | null }> = [];
  private foxTrailClock = 0;
  private pomuSteamClock = 0;
  private wasFoxActive = false;
  private lastPlayerPos = new THREE.Vector3();

  private readonly maxParticles = 140;
  private readonly maxWhips = 18;
  private readonly maxScorches = 10;

  constructor() {
    this.group.name = 'ability-vfx-2';

    this.foxMantleGeo = createFallbackFoxMantle();
    this.foxMantle = new THREE.Mesh(this.foxMantleGeo, this.foxMantleMat);
    this.foxMantle.visible = false;
    this.foxMantle.renderOrder = 4;
    this.group.add(this.foxMantle);

    this.kiLanceGeo = createFallbackKiLance();
    for (let i = 0; i < 6; i++) {
      const lance = new THREE.Mesh(this.kiLanceGeo, this.kiLanceMat);
      lance.visible = false;
      lance.renderOrder = 5;
      this.kiLances.push(lance);
      this.group.add(lance);
    }

    this.kiChargeRing = new THREE.Mesh(
      new THREE.RingGeometry(0.65, 1.05, 24),
      new THREE.MeshBasicMaterial({
        color: '#63d6ff',
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.85,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    this.kiChargeRing.visible = false;
    this.kiChargeCore = new THREE.Mesh(
      new THREE.SphereGeometry(0.52, 12, 8),
      new THREE.MeshBasicMaterial({
        color: '#fff6da',
        transparent: true,
        opacity: 0.9,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    this.kiChargeCore.visible = false;
    this.group.add(this.kiChargeRing, this.kiChargeCore);

    const veilGeo = new THREE.PlaneGeometry(VEIL_RADIUS * 2, VEIL_RADIUS * 2);
    veilGeo.rotateX(-Math.PI / 2);
    this.veilDisc = new THREE.Mesh(veilGeo, this.veilDiscMat);
    this.veilDisc.visible = false;
    this.veilDisc.position.y = -0.31;
    this.veilDisc.renderOrder = 2;
    this.veilRim = new THREE.Mesh(
      new THREE.CylinderGeometry(VEIL_RADIUS, VEIL_RADIUS, 2.6, 48, 1, true),
      new THREE.MeshBasicMaterial({
        color: '#a884ff',
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.22,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    this.veilRim.visible = false;
    this.veilRim.position.y = 0.95;
    this.group.add(this.veilDisc, this.veilRim);

    for (let i = 0; i < 8; i++) {
      const ring = new THREE.Mesh(this.shackleGeo, this.shackleMat);
      ring.rotation.x = Math.PI / 2;
      ring.visible = false;
      this.shacklePool.push(ring);
      this.group.add(ring);
    }

    const convGeo = new THREE.PlaneGeometry(27, 27);
    convGeo.rotateX(-Math.PI / 2);
    this.convDisc = new THREE.Mesh(convGeo, this.convMat);
    this.convDisc.visible = false;
    this.convDisc.position.y = -0.32;
    this.convPillar = new THREE.Mesh(
      new THREE.CylinderGeometry(1.1, 2.9, 26, 18, 1, true),
      new THREE.MeshBasicMaterial({
        color: '#ffd97a',
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.24,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    this.convPillar.visible = false;
    this.convPillar.position.y = 12.6;
    this.group.add(this.convDisc, this.convPillar);

    this.particlePool = new THREE.InstancedMesh(this.particleGeo, this.particleMat, this.maxParticles);
    this.particlePool.count = 0;
    this.particlePool.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.particlePool.frustumCulled = false;
    this.group.add(this.particlePool);

    this.whipGeo.rotateX(-Math.PI / 2);
    this.whipPool = new THREE.InstancedMesh(this.whipGeo, this.whipMat, this.maxWhips);
    this.whipPool.count = 0;
    this.whipPool.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.whipPool.frustumCulled = false;
    this.group.add(this.whipPool);

    this.scorchGeo.rotateX(-Math.PI / 2);
    for (let i = 0; i < this.maxScorches; i++) {
      const mat = createScorchMaterial();
      const mesh = new THREE.Mesh(this.scorchGeo, mat);
      mesh.visible = false;
      mesh.position.y = -0.34;
      mesh.renderOrder = 1;
      this.scorches.push({ mesh, mat, data: null });
      this.group.add(mesh);
    }
  }

  /** Upgrades procedural fallback meshes with Blender 5.2 pilot GLB geometries when loaded. */
  setPilotMeshes(meshes: PilotVfxMeshes) {
    if (meshes.kiLance && meshes.kiLance !== this.kiLanceGeo) {
      if (this.kiLanceOwnsGeo) this.kiLanceGeo.dispose();
      this.kiLanceGeo = meshes.kiLance;
      this.kiLanceOwnsGeo = false;
      for (const lance of this.kiLances) lance.geometry = this.kiLanceGeo;
    }
    if (meshes.foxMantle && meshes.foxMantle !== this.foxMantleGeo) {
      if (this.foxMantleOwnsGeo) this.foxMantleGeo.dispose();
      this.foxMantleGeo = meshes.foxMantle;
      this.foxMantleOwnsGeo = false;
      this.foxMantle.geometry = this.foxMantleGeo;
    }
  }

  setProfile(profile: DetailProfile) {
    this.profile = profile;
  }

  private spawnScorch(x: number, z: number, radius: number, duration: number, kind: GroundScorch['kind'], angle = 0) {
    let slot = this.scorches.find((s) => !s.data);
    if (!slot) {
      slot = this.scorches.reduce((oldest, curr) =>
        (curr.data?.age ?? 0) > (oldest.data?.age ?? 0) ? curr : oldest,
      );
    }
    slot.data = { x, z, angle, age: 0, duration, radius, kind };
    slot.mesh.position.set(x, -0.34, z);
    slot.mesh.rotation.y = angle;
    slot.mesh.scale.setScalar(radius * 2);
    slot.mesh.visible = true;
    const hex = kind === 'ki' ? '#49d0ff' : kind === 'veil' ? '#a67dff' : kind === 'graze' ? '#ffe078' : '#ff6c2c';
    slot.mat.uniforms.uColor.value.set(hex);
  }

  private spawnParticle(p: Omit<BurstParticle, 'age'>) {
    const cap = this.profile === 'mobile' ? Math.floor(this.maxParticles * 0.55) : this.maxParticles;
    if (this.particles.length >= cap) this.particles.shift();
    this.particles.push({ ...p, age: 0 });
  }

  private spawnWhip(w: Omit<WhipArc, 'age'>) {
    if (this.whips.length >= this.maxWhips) this.whips.shift();
    this.whips.push({ ...w, age: 0 });
  }

  ingest(events: readonly GameEvent[]) {
    const mobile = this.profile === 'mobile';
    for (const e of events) {
      if (e.type === 'ability') {
        if (e.character === 'ember') {
          this.spawnScorch(e.x, e.z, 2.8, 2.6, 'fox');
          const count = mobile ? 8 : 16;
          for (let i = 0; i < count; i++) {
            const a = (i / count) * Math.PI * 2;
            this.spawnParticle({
              x: e.x, y: 0.7, z: e.z,
              vx: Math.cos(a) * (4 + (i % 3) * 2.2),
              vy: 2.0 + (i % 4) * 0.9,
              vz: Math.sin(a) * (4 + (i % 3) * 2.2),
              life: 0.55 + (i % 3) * 0.14,
              size: 0.28 + (i % 2) * 0.16,
              color: new THREE.Color(i % 2 ? '#ffbd4a' : '#ff5b28'),
              gravity: -3.2,
              drag: 0.93,
              kind: 'ember',
            });
          }
        } else if (e.character === 'cloud') {
          this.spawnWhip({
            x: e.x, y: 0.85, z: e.z,
            angle: e.direction ?? 0,
            life: 0.36,
            scale: 2.4,
            color: new THREE.Color('#fff1cf'),
          });
          const count = mobile ? 6 : 12;
          for (let i = 0; i < count; i++) {
            const a = (i / count) * Math.PI * 2;
            this.spawnParticle({
              x: e.x + Math.cos(a) * 0.8, y: 0.5, z: e.z + Math.sin(a) * 0.8,
              vx: Math.cos(a) * 3.4, vy: 1.8, vz: Math.sin(a) * 3.4,
              life: 0.75, size: 0.52,
              color: new THREE.Color('#fff5e6'),
              gravity: 0.8, drag: 0.9, kind: 'smoke',
            });
          }
        } else if (e.character === 'eclipse') {
          this.spawnScorch(e.x, e.z, 4.2, 2.2, 'veil');
        }
      } else if (e.type === 'ki-impact') {
        // High-impact ionized plasma shockburst + persistent ground scorch.
        this.spawnScorch(e.x, e.z, 3.6, 3.4, 'ki', e.direction ?? 0);
        this.spawnWhip({
          x: e.x, y: 0.95, z: e.z,
          angle: (e.direction ?? 0) + Math.PI * 0.5,
          life: 0.32,
          scale: 3.2,
          color: new THREE.Color('#73e0ff'),
        });
        const count = mobile ? 10 : 20;
        for (let i = 0; i < count; i++) {
          const a = (i / count) * Math.PI * 2 + (e.direction ?? 0);
          const spd = 5.5 + (i % 4) * 2.8;
          this.spawnParticle({
            x: e.x, y: 0.9, z: e.z,
            vx: Math.cos(a) * spd,
            vy: 2.2 + (i % 3) * 1.4,
            vz: Math.sin(a) * spd,
            life: 0.42 + (i % 3) * 0.12,
            size: 0.24 + (i % 2) * 0.14,
            color: new THREE.Color(i % 3 === 0 ? '#ffe082' : '#58d4ff'),
            gravity: -4.5,
            drag: 0.91,
            kind: 'spark',
          });
        }
      } else if (e.type === 'graze') {
        this.spawnWhip({
          x: e.x, y: 0.95, z: e.z,
          angle: Math.atan2(e.z, e.x),
          life: 0.26,
          scale: 1.8,
          color: new THREE.Color('#ffe57f'),
        });
        const count = mobile ? 5 : 9;
        for (let i = 0; i < count; i++) {
          const a = (i / count) * Math.PI * 2;
          this.spawnParticle({
            x: e.x, y: 0.85, z: e.z,
            vx: Math.cos(a) * 6.5, vy: 2.4 + (i % 2) * 1.2, vz: Math.sin(a) * 6.5,
            life: 0.28, size: 0.18,
            color: new THREE.Color(i % 2 ? '#72f0ff' : '#ffe378'),
            gravity: -2.0, drag: 0.88, kind: 'spark',
          });
        }
      } else if (e.type === 'convergence-burst') {
        this.spawnScorch(e.x, e.z, 6.5, 4.0, 'graze');
        const count = mobile ? 10 : 20;
        for (let i = 0; i < count; i++) {
          const a = (i / count) * Math.PI * 2;
          this.spawnParticle({
            x: e.x + Math.cos(a) * 1.5, y: 0.6, z: e.z + Math.sin(a) * 1.5,
            vx: Math.cos(a) * 6.2, vy: 5.0 + (i % 3) * 1.8, vz: Math.sin(a) * 6.2,
            life: 0.85, size: 0.34,
            color: new THREE.Color(i % 2 ? '#ffd970' : '#b28cff'),
            gravity: -3.0, drag: 0.94, kind: 'ember',
          });
        }
      }
    }
  }

  update(
    arena: Arena | undefined,
    time: number,
    dt: number,
    reducedMotion: boolean,
    anchors: ReadonlyMap<number, RenderAnchor>,
  ) {
    const active = !!arena && arena.state !== 'over' && !arena.cinematic;
    this.foxMantleMat.uniforms.uTime.value = reducedMotion ? 0 : time;
    this.kiLanceMat.uniforms.uTime.value = reducedMotion ? 0 : time;
    this.veilDiscMat.uniforms.uTime.value = reducedMotion ? 0 : time;
    this.convMat.uniforms.uTime.value = reducedMotion ? 0 : time;

    // 1. Kitsu Fox Rush swept mesh mantle + scorched ember trail + aftermath burst.
    const p = arena?.player;
    const foxOn = active && !!p?.alive && p.character === 'ember' && p.active > 0;
    if (foxOn && p) {
      const anchor = anchors.get(0);
      const scale = serpentScale(p.mass);
      this.foxMantle.visible = true;
      this.foxMantle.position.set(
        anchor?.x ?? p.x,
        anchor?.y ?? 0.85,
        anchor?.z ?? p.z,
      );
      this.foxMantle.rotation.set(0, Math.PI / 2 - p.angle, 0);
      this.foxMantle.scale.setScalar(scale * 1.05);
      this.foxMantleMat.uniforms.uIntensity.value = Math.min(1, p.active / 0.35);
      this.lastPlayerPos.set(p.x, 0.5, p.z);
      if (dt > 0 && !reducedMotion) {
        this.foxTrailClock += dt;
        if (this.foxTrailClock >= (this.profile === 'mobile' ? 0.24 : 0.14)) {
          this.foxTrailClock = 0;
          this.spawnScorch(
            p.x - Math.cos(p.angle) * 1.4,
            p.z - Math.sin(p.angle) * 1.4,
            1.25 * scale,
            1.7,
            'fox',
            Math.PI / 2 - p.angle,
          );
          this.spawnParticle({
            x: p.x - Math.cos(p.angle) * 1.2,
            y: 0.45,
            z: p.z - Math.sin(p.angle) * 1.2,
            vx: -Math.cos(p.angle) * 2.5 + (Math.sin(time * 19) * 1.2),
            vy: 1.5,
            vz: -Math.sin(p.angle) * 2.5 + (Math.cos(time * 23) * 1.2),
            life: 0.72,
            size: 0.26 * scale,
            color: new THREE.Color('#ff9234'),
            gravity: 0.6,
            drag: 0.94,
            kind: 'ember',
          });
        }
      }
    } else {
      this.foxMantle.visible = false;
      if (this.wasFoxActive && !reducedMotion && active) {
        // Dissipating heat-ash wisps when Fox Rush concludes.
        for (let i = 0; i < (this.profile === 'mobile' ? 4 : 8); i++) {
          const a = (i / 8) * Math.PI * 2;
          this.spawnParticle({
            x: this.lastPlayerPos.x + Math.cos(a) * 0.7,
            y: 0.5,
            z: this.lastPlayerPos.z + Math.sin(a) * 0.7,
            vx: Math.cos(a) * 1.8, vy: 2.1, vz: Math.sin(a) * 1.8,
            life: 0.85, size: 0.36,
            color: new THREE.Color('#ff7a3b'),
            gravity: 0.4, drag: 0.92, kind: 'smoke',
          });
        }
      }
    }
    this.wasFoxActive = foxOn;

    // 2. Kairo Ki Cannon anticipation charge halo + mesh-assisted helical lances.
    const charging = active && !!p?.alive && p.character === 'nova' && !!p.charge;
    if (charging && p && p.charge) {
      const ratio = 1 - Math.min(1, p.charge.remaining / KI_CHARGE);
      const dir = p.charge.direction;
      const scale = serpentScale(p.mass);
      const cx = p.x + Math.cos(dir) * (1.55 * scale);
      const cz = p.z + Math.sin(dir) * (1.55 * scale);
      this.kiChargeRing.visible = true;
      this.kiChargeRing.position.set(cx, 0.95 * scale, cz);
      this.kiChargeRing.rotation.set(0, Math.PI / 2 - dir, reducedMotion ? 0 : time * 14);
      this.kiChargeRing.scale.setScalar((1.65 - ratio * 0.95) * scale);
      this.kiChargeCore.visible = true;
      this.kiChargeCore.position.set(cx, 0.95 * scale, cz);
      this.kiChargeCore.scale.setScalar((0.35 + ratio * 0.85) * scale);
    } else {
      this.kiChargeRing.visible = false;
      this.kiChargeCore.visible = false;
    }

    const projectiles = active && arena ? arena.projectiles : [];
    for (let i = 0; i < this.kiLances.length; i++) {
      const lance = this.kiLances[i];
      const proj = projectiles[i];
      if (!proj) {
        lance.visible = false;
        continue;
      }
      lance.visible = true;
      lance.position.set(proj.x, 0.88, proj.z);
      lance.rotation.set(0, Math.PI / 2 - proj.direction, reducedMotion ? 0 : time * 16 + proj.id);
      lance.scale.set(0.85, 0.85, 1.0);
    }

    // 3. Pomu Elastic Twist cartoon steam & sharp-turn air-whip crescent arcs.
    if (active && p?.alive && p.character === 'cloud' && p.active > 0 && dt > 0 && !reducedMotion) {
      const turnRate = Math.abs(angleDelta(p.previousAngle, p.angle));
      this.pomuSteamClock += dt;
      if (this.pomuSteamClock >= (this.profile === 'mobile' ? 0.16 : 0.09)) {
        this.pomuSteamClock = 0;
        this.spawnParticle({
          x: p.x - Math.cos(p.angle) * 0.9,
          y: 0.72,
          z: p.z - Math.sin(p.angle) * 0.9,
          vx: -Math.cos(p.angle) * 1.4, vy: 1.9, vz: -Math.sin(p.angle) * 1.4,
          life: 0.65, size: 0.44 * serpentScale(p.mass),
          color: new THREE.Color('#fff5ea'),
          gravity: 0.9, drag: 0.9, kind: 'smoke',
        });
      }
      if (turnRate > 0.055) {
        this.spawnWhip({
          x: p.x, y: 0.9, z: p.z,
          angle: Math.PI / 2 - p.angle,
          life: 0.24,
          scale: 1.65 * serpentScale(p.mass),
          color: new THREE.Color('#ffe29c'),
        });
      }
    }

    // 4. Shiro Infinity Veil spatial-distortion domain + slowed rival shackles + collapse aftermath.
    const veilOn = active && !!p?.alive && p.character === 'eclipse' && p.active > 0;
    if (veilOn && p) {
      this.veilCollapseAge = -1;
      this.veilLastPos.set(p.x, 0, p.z);
      this.veilDisc.visible = true;
      this.veilDisc.position.set(p.x, -0.31, p.z);
      this.veilDiscMat.uniforms.uOpacity.value = Math.min(1, p.active / 0.25) * 0.92;
      this.veilDiscMat.uniforms.uCollapse.value = 0;
      this.veilRim.visible = true;
      this.veilRim.position.set(p.x, 0.95, p.z);
      this.veilRim.rotation.y = reducedMotion ? 0 : time * 0.45;
      (this.veilRim.material as THREE.MeshBasicMaterial).opacity = Math.min(0.24, p.active * 0.18);
    } else {
      if (this.wasVeilActive && active) {
        this.veilCollapseAge = 0;
      }
      this.veilRim.visible = false;
      if (this.veilCollapseAge >= 0 && active) {
        this.veilCollapseAge += dt;
        const t = this.veilCollapseAge / 0.85;
        if (t >= 1) {
          this.veilCollapseAge = -1;
          this.veilDisc.visible = false;
        } else {
          this.veilDisc.visible = true;
          this.veilDisc.position.set(this.veilLastPos.x, -0.31, this.veilLastPos.z);
          this.veilDiscMat.uniforms.uCollapse.value = t;
          this.veilDiscMat.uniforms.uOpacity.value = (1 - t) * 0.85;
        }
      } else {
        this.veilDisc.visible = false;
      }
    }
    this.wasVeilActive = veilOn;

    let shackleIndex = 0;
    if (veilOn && arena) {
      for (const s of arena.snakes) {
        if (!s.alive || s.id === 0 || !s.slowed || shackleIndex >= this.shacklePool.length) continue;
        const ring = this.shacklePool[shackleIndex++];
        ring.visible = true;
        ring.position.set(s.x, 0.65, s.z);
        ring.rotation.z = reducedMotion ? 0 : time * 2.6 + s.id;
        ring.scale.setScalar(serpentScale(s.mass) * 1.15);
      }
    }
    for (let i = shackleIndex; i < this.shacklePool.length; i++) this.shacklePool[i].visible = false;

    // 5. Spirit Convergence Zone world sigil + eruption pillar.
    const conv = active ? arena?.convergence : undefined;
    if (conv) {
      this.convDisc.visible = true;
      this.convDisc.position.set(conv.x, -0.32, conv.z);
      const scale = conv.radius / 13.5;
      this.convDisc.scale.setScalar(scale);
      const progress = 1 - Math.min(1, conv.remaining / Math.max(0.01, conv.duration));
      this.convMat.uniforms.uProgress.value = progress;
      this.convMat.uniforms.uActive.value = conv.phase === 'active' ? 1 : 0;
      const showPillar = conv.phase === 'active';
      this.convPillar.visible = showPillar;
      if (showPillar) {
        this.convPillar.position.set(conv.x, 12.6, conv.z);
        const fade = Math.min(1, conv.remaining / 1.4) * Math.min(1, (conv.duration - conv.remaining) / 0.25);
        (this.convPillar.material as THREE.MeshBasicMaterial).opacity = 0.22 * fade;
        this.convPillar.scale.set(0.8 + fade * 0.45, 1, 0.8 + fade * 0.45);
      }
    } else {
      this.convDisc.visible = false;
      this.convPillar.visible = false;
    }

    // 6. Update persistent ground scorches.
    for (const slot of this.scorches) {
      if (!slot.data) continue;
      slot.data.age += dt;
      const ratio = slot.data.age / slot.data.duration;
      if (ratio >= 1 || !arena) {
        slot.data = null;
        slot.mesh.visible = false;
      } else {
        slot.mat.uniforms.uOpacity.value = Math.sin(Math.min(1, ratio * 5) * Math.PI * 0.5) * (1 - ratio);
        slot.mat.uniforms.uHeat.value = Math.max(0, 1 - ratio * 1.45);
      }
    }

    // 7. Update pooled particles (sparks, embers, steam).
    let pCount = 0;
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const part = this.particles[i];
      part.age += dt;
      if (part.age >= part.life) {
        this.particles.splice(i, 1);
        continue;
      }
      if (dt > 0) {
        const drag = Math.pow(part.drag, dt * 60);
        part.vx *= drag;
        part.vz *= drag;
        part.vy += part.gravity * dt;
        part.x += part.vx * dt;
        part.y = Math.max(0.08, part.y + part.vy * dt);
        part.z += part.vz * dt;
      }
      const t = part.age / part.life;
      const scale = part.kind === 'smoke'
        ? part.size * (0.7 + t * 1.35) * (1 - t * 0.6)
        : part.size * (1 - t);
      dummy.position.set(part.x, part.y, part.z);
      dummy.rotation.set(part.age * 4, part.age * 3, 0);
      dummy.scale.setScalar(Math.max(0.01, scale));
      dummy.updateMatrix();
      this.particlePool.setMatrixAt(pCount, dummy.matrix);
      tmpColor.copy(part.color).multiplyScalar(1 - t * 0.45);
      this.particlePool.setColorAt(pCount, tmpColor);
      pCount++;
    }
    this.particlePool.count = pCount;
    if (pCount > 0) {
      this.particlePool.instanceMatrix.needsUpdate = true;
      if (this.particlePool.instanceColor) this.particlePool.instanceColor.needsUpdate = true;
    }

    // 8. Update pooled slash/whip arcs.
    let wCount = 0;
    for (let i = this.whips.length - 1; i >= 0; i--) {
      const w = this.whips[i];
      w.age += dt;
      if (w.age >= w.life) {
        this.whips.splice(i, 1);
        continue;
      }
      const t = w.age / w.life;
      dummy.position.set(w.x, w.y, w.z);
      dummy.rotation.set(0, w.angle, 0);
      dummy.scale.setScalar(w.scale * (0.65 + t * 0.75) * (1 - t * 0.35));
      dummy.updateMatrix();
      this.whipPool.setMatrixAt(wCount, dummy.matrix);
      tmpColor.copy(w.color).multiplyScalar(1 - t * 0.65);
      this.whipPool.setColorAt(wCount, tmpColor);
      wCount++;
    }
    this.whipPool.count = wCount;
    if (wCount > 0) {
      this.whipPool.instanceMatrix.needsUpdate = true;
      if (this.whipPool.instanceColor) this.whipPool.instanceColor.needsUpdate = true;
    }
  }

  clear() {
    this.foxMantle.visible = false;
    this.kiChargeRing.visible = false;
    this.kiChargeCore.visible = false;
    for (const l of this.kiLances) l.visible = false;
    this.veilDisc.visible = false;
    this.veilRim.visible = false;
    this.veilCollapseAge = -1;
    this.wasVeilActive = false;
    this.wasFoxActive = false;
    for (const r of this.shacklePool) r.visible = false;
    this.convDisc.visible = false;
    this.convPillar.visible = false;
    for (const s of this.scorches) {
      s.data = null;
      s.mesh.visible = false;
    }
    this.particles.length = 0;
    this.particlePool.count = 0;
    this.whips.length = 0;
    this.whipPool.count = 0;
    this.foxTrailClock = 0;
    this.pomuSteamClock = 0;
  }

  dispose() {
    this.clear();
    if (this.foxMantleOwnsGeo) this.foxMantleGeo.dispose();
    this.foxMantleMat.dispose();
    if (this.kiLanceOwnsGeo) this.kiLanceGeo.dispose();
    this.kiLanceMat.dispose();
    this.kiChargeRing.geometry.dispose();
    (this.kiChargeRing.material as THREE.Material).dispose();
    this.kiChargeCore.geometry.dispose();
    (this.kiChargeCore.material as THREE.Material).dispose();
    this.veilDisc.geometry.dispose();
    this.veilDiscMat.dispose();
    this.veilRim.geometry.dispose();
    (this.veilRim.material as THREE.Material).dispose();
    this.shackleGeo.dispose();
    this.shackleMat.dispose();
    this.convDisc.geometry.dispose();
    this.convMat.dispose();
    this.convPillar.geometry.dispose();
    (this.convPillar.material as THREE.Material).dispose();
    this.particleGeo.dispose();
    this.particleMat.dispose();
    this.particlePool.dispose();
    this.whipGeo.dispose();
    this.whipMat.dispose();
    this.whipPool.dispose();
    this.scorchGeo.dispose();
    for (const s of this.scorches) s.mat.dispose();
  }
}
