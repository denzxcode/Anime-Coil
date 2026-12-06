import * as THREE from 'three';
import { pilotV5Assets } from './pilot-v5-assets';

export type FoxFlipbookQuality = '8x8-2048' | '6x6-1024';

interface BurstSpriteSlot {
  mesh: THREE.Mesh;
  mat: THREE.ShaderMaterial;
  offsetX: number;
  offsetY: number;
  offsetZ: number;
  delay: number;
  duration: number;
  startScale: number;
  endScale: number;
  contrastTwin: boolean;
}

interface AftermathPlume {
  mesh: THREE.Mesh;
  mat: THREE.ShaderMaterial;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  age: number;
  life: number;
  startSize: number;
  endSize: number;
}

interface DebrisPiece {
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
  scale: number;
  age: number;
  life: number;
  bounced: boolean;
}

interface MapleEmber {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  rot: number;
  spin: number;
  age: number;
  life: number;
  isLeaf: boolean;
}

const dummy = new THREE.Object3D();
const tmpCol = new THREE.Color();

/**
 * Custom GLSL Mantaflow Volumetric Flipbook Sprite Shader:
 * - Zero-border-alpha clamped sub-UV sampling (eliminates adjacent-cell edge bleed)
 * - Smooth cross-frame temporal interpolation between Mantaflow frames
 * - Supports both 8x8 (64f 2048px) and 6x6 (36f 1024px) atlases dynamically for live A/B comparison
 * - Optional Dark-Graphite Contrast Twin mode for crisp anime readability against bright skies
 */
function createFlipbookMaterial(contrastTwin = false): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.NormalBlending,
    uniforms: {
      uMap: { value: null },
      uGrid: { value: 8.0 },
      uProgress: { value: 0.0 },
      uOpacity: { value: 1.0 },
      uFireBoost: { value: contrastTwin ? 0.0 : 1.45 },
      uContrastTwin: { value: contrastTwin ? 1.0 : 0.0 },
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        // True camera-facing spherical billboard in view space
        vec4 mvCenter = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0);
        float sx = length(vec3(modelMatrix[0][0], modelMatrix[0][1], modelMatrix[0][2]));
        float sy = length(vec3(modelMatrix[1][0], modelMatrix[1][1], modelMatrix[1][2]));
        mvCenter.xy += position.xy * vec2(sx, sy);
        gl_Position = projectionMatrix * mvCenter;
      }
    `,
    fragmentShader: `
      uniform sampler2D uMap;
      uniform float uGrid;
      uniform float uProgress;
      uniform float uOpacity;
      uniform float uFireBoost;
      uniform float uContrastTwin;
      varying vec2 vUv;

      vec4 sampleCell(float idx, vec2 uv) {
        float g = max(1.0, uGrid);
        float total = g * g;
        float ci = clamp(floor(idx), 0.0, total - 1.0);
        float col = mod(ci, g);
        float row = floor(ci / g);
        // Flipbook row 0 is at TOP of image (flip V because WebGL texture V=1 is top)
        float u0 = (col + clamp(uv.x, 0.015, 0.985)) / g;
        float v0 = 1.0 - (row + 1.0 - clamp(uv.y, 0.015, 0.985)) / g;
        return texture2D(uMap, vec2(u0, v0));
      }

      void main() {
        float total = uGrid * uGrid;
        float fIdx = clamp(uProgress, 0.0, 0.999) * (total - 1.0);
        float i0 = floor(fIdx);
        float i1 = min(total - 1.0, i0 + 1.0);
        float blend = fract(fIdx);

        vec4 c0 = sampleCell(i0, vUv);
        vec4 c1 = sampleCell(i1, vUv);
        vec4 c = mix(c0, c1, blend);

        if (c.a < 0.015) discard;

        if (uContrastTwin > 0.5) {
          // Dark-graphite anime ink backing shadow behind bright fire/smoke
          gl_FragColor = vec4(vec3(0.06, 0.03, 0.07), c.a * uOpacity * 0.72);
        } else {
          // Boost incandescent crimson-orange-gold flame energy while keeping dark curling smoke rich!
          float fireMask = smoothstep(0.28, 0.78, max(c.r, c.g));
          vec3 col = c.rgb * mix(1.05, uFireBoost, fireMask);
          // Warm crimson-gold anime color grade
          col += vec3(0.22, 0.06, 0.01) * fireMask * (1.0 - uProgress) * 0.65;
          gl_FragColor = vec4(col, c.a * uOpacity);
        }
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
}

/** Custom Erosion-Dissolve Shader for the Sculpted 9-Tail Vortex Ribbons & Parabolic Mach-Bell Shockwave! */
function createErosionVfxMaterial(isBell: boolean): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uNoiseMap: { value: null },
      uTime: { value: 0 },
      uProgress: { value: 0 },
      uIntensity: { value: 1.0 },
      uIsBell: { value: isBell ? 1.0 : 0.0 },
    },
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vNormalV;
      varying vec3 vViewPos;
      void main() {
        vUv = uv;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vViewPos = -mv.xyz;
        vNormalV = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      uniform sampler2D uNoiseMap;
      uniform float uTime;
      uniform float uProgress;
      uniform float uIntensity;
      uniform float uIsBell;
      varying vec2 vUv;
      varying vec3 vNormalV;
      varying vec3 vViewPos;

      void main() {
        float ndv = abs(dot(normalize(vNormalV), normalize(vViewPos)));
        float fresnel = pow(1.0 - ndv, 1.65);

        vec2 scrollUv = uIsBell > 0.5
          ? vec2(vUv.x * 3.0 + uTime * 0.35, vUv.y * 2.0 - uTime * 1.4)
          : vec2(vUv.x * 2.0, vUv.y * 2.5 - uTime * 2.6);
        float n = texture2D(uNoiseMap, scrollUv).r;
        float n2 = texture2D(uNoiseMap, scrollUv * 2.1 + vec2(0.37, -uTime * 1.1)).r;
        float erosionVal = n * 0.65 + n2 * 0.35;

        float dissolveThresh = smoothstep(0.18, 0.96, uProgress) * 0.92;
        float edgeMask = smoothstep(dissolveThresh - 0.14, dissolveThresh + 0.08, erosionVal);
        if (edgeMask < 0.01) discard;

        // Taper along tip/base
        float tipFade = uIsBell > 0.5
          ? smoothstep(0.0, 0.14, vUv.y) * smoothstep(1.0, 0.18, vUv.y)
          : smoothstep(0.0, 0.10, vUv.y) * smoothstep(1.0, 0.72, vUv.y);

        vec3 coreGold = vec3(1.0, 0.92, 0.54);
        vec3 foxOrange = vec3(1.0, 0.38, 0.06);
        vec3 deepCrimson = vec3(0.86, 0.09, 0.03);
        vec3 col = mix(deepCrimson, foxOrange, clamp(erosionVal * 1.2, 0.0, 1.0));
        col = mix(col, coreGold, smoothstep(0.55, 0.95, erosionVal + fresnel * 0.35));

        float alpha = edgeMask * tipFade * (uIsBell > 0.5 ? (0.35 + fresnel * 0.85) : 0.88) * uIntensity;
        gl_FragColor = vec4(col * 1.45, clamp(alpha, 0.0, 0.95));
      }
    `,
  });
}

/** Dedicated Charred Magma Scorch Crater Ground Decal for Kitsu Nine-Tail Aftermath. */
function createFoxCraterMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -4,
    uniforms: {
      uTime: { value: 0 },
      uAge: { value: 0 },
      uDuration: { value: 12.0 },
      uNoiseMap: { value: null },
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
      uniform sampler2D uNoiseMap;
      varying vec2 vUv;

      void main() {
        vec2 p = vUv * 2.0 - 1.0;
        float r = length(p);
        if (r > 1.0) discard;
        float t = clamp(uAge / max(0.1, uDuration), 0.0, 1.0);
        float fadeIn = smoothstep(0.0, 0.025, t);
        float fadeOut = smoothstep(1.0, 0.70, t);
        float heat = clamp(1.0 - t * 1.15, 0.0, 1.0);

        float ang = atan(p.y, p.x);
        float n1 = texture2D(uNoiseMap, vUv * 2.4).r;
        float n2 = texture2D(uNoiseMap, vUv * 5.6 + vec2(0.23, 0.61)).r;
        float wr = r + (n1 - 0.5) * 0.18;

        // 9-tail radial scorch claw rays + shattered rock fissures!
        float nineRays = pow(0.5 + 0.5 * cos(ang * 9.0 + n1 * 2.4), 3.0) * smoothstep(0.96, 0.18, wr);
        float cracks = smoothstep(0.64, 0.78, abs(n2 - 0.5) * 2.0 + nineRays * 0.42) * smoothstep(0.88, 0.10, wr);
        float charBasin = smoothstep(0.95, 0.22, wr);

        vec3 ashChar = vec3(0.05, 0.035, 0.045);
        vec3 rimSoot = vec3(0.13, 0.08, 0.07);
        float pulse = 0.78 + 0.22 * sin(uTime * 3.8 - r * 7.0);
        vec3 magma = mix(vec3(0.92, 0.22, 0.03), vec3(1.0, 0.78, 0.24), smoothstep(0.45, 0.05, wr)) * heat * pulse * 1.85;

        vec3 col = mix(rimSoot, ashChar, smoothstep(0.75, 0.28, wr));
        col += magma * (cracks * 0.95 + nineRays * 0.55 + smoothstep(0.32, 0.0, wr) * 0.75);
        float alpha = clamp(charBasin * 0.92 + cracks * 0.45, 0.0, 0.96) * fadeIn * fadeOut;
        gl_FragColor = vec4(col, alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
}

/**
 * Dedicated Hybrid Mantaflow + Sculpted Mesh VFX Pipeline for Kitsu's Nine-Tail Ultimate!
 * Completely decoupled from ultimate-aftermath.ts's shared uKind shader.
 */
export class FoxUltimateVfx {
  readonly group = new THREE.Group();
  private quality: FoxFlipbookQuality = '8x8-2048';
  private active = false;
  private age = 0;
  private readonly totalDuration = 12.0;
  private originX = 0;
  private originZ = 0;
  private texturesBound = false;
  private meshesBound = false;

  // 1. Multi-layered Mantaflow Fire+Smoke Detonation Billboards (Hero + Dark Contrast Twin + 5 Radial Parallax Plumes)
  private burstSlots: BurstSpriteSlot[] = [];
  private quadGeo = new THREE.PlaneGeometry(1, 1);

  // 2. Sculpted Blender 9-Tail Vortex Ribbons + Parabolic Mach-Bell Shockwave
  private nineTailMat = createErosionVfxMaterial(false);
  private machBellMat = createErosionVfxMaterial(true);
  private nineTailMesh: THREE.Mesh;
  private machBellMesh: THREE.Mesh;

  // 3. Dedicated Charred Magma Crater Ground Decal
  private craterMat = createFoxCraterMaterial();
  private craterMesh: THREE.Mesh;

  // 4. Persistent Rising Mantaflow Smoke Plumes Aftermath (14 sprites curling upward over 12s)
  private plumes: AftermathPlume[] = [];

  // 5. Tumbling Blender Yutapon Charred Debris Slabs (InstancedMesh)
  private debrisMesh: THREE.InstancedMesh;
  private debris: DebrisPiece[] = [];
  private readonly debrisCount = 34;

  // 6. Blown-Out Kyoto Autumn Maple Leaves + Floating Embers (InstancedMesh)
  private emberMesh: THREE.InstancedMesh;
  private embers: MapleEmber[] = [];
  private readonly emberCount = 56;

  constructor() {
    this.group.name = 'fox-ultimate-v5-mantaflow-vfx';
    this.group.visible = false;

    // Build 7 layered Mantaflow burst sprites (1 dark contrast twin + 1 hero core + 5 radial 3D parallax fireballs)
    const configs: Array<{ ox: number; oy: number; oz: number; delay: number; dur: number; s0: number; s1: number; twin: boolean }> = [
      { ox: 0.0,  oy: 10.5, oz: 0.0,  delay: 0.00, dur: 2.55, s0: 15.0, s1: 48.0, twin: true },
      { ox: 0.0,  oy: 11.2, oz: 0.0,  delay: 0.00, dur: 2.50, s0: 14.0, s1: 45.0, twin: false },
      { ox: -7.5, oy: 7.4,  oz: 4.5,  delay: 0.08, dur: 2.35, s0: 9.0,  s1: 30.0, twin: false },
      { ox:  7.8, oy: 7.8,  oz: 3.8,  delay: 0.12, dur: 2.30, s0: 9.0,  s1: 31.0, twin: false },
      { ox: -5.2, oy: 8.6,  oz: -6.8, delay: 0.16, dur: 2.40, s0: 10.0, s1: 32.0, twin: false },
      { ox:  6.4, oy: 8.2,  oz: -6.2, delay: 0.20, dur: 2.40, s0: 9.5,  s1: 30.0, twin: false },
      { ox:  0.4, oy: 16.5, oz: -0.8, delay: 0.26, dur: 2.65, s0: 12.0, s1: 38.0, twin: false },
    ];
    for (let i = 0; i < configs.length; i++) {
      const cfg = configs[i];
      const mat = createFlipbookMaterial(cfg.twin);
      const mesh = new THREE.Mesh(this.quadGeo, mat);
      mesh.renderOrder = cfg.twin ? 12 : 14 + i;
      mesh.visible = false;
      this.group.add(mesh);
      this.burstSlots.push({
        mesh,
        mat,
        offsetX: cfg.ox,
        offsetY: cfg.oy,
        offsetZ: cfg.oz,
        delay: cfg.delay,
        duration: cfg.dur,
        startScale: cfg.s0,
        endScale: cfg.s1,
        contrastTwin: cfg.twin,
      });
    }

    // Fallback geometries (immediately upgraded to Blender sculpted GLB meshes once loaded!)
    this.nineTailMesh = new THREE.Mesh(new THREE.TorusKnotGeometry(3.2, 0.45, 48, 8), this.nineTailMat);
    this.nineTailMesh.renderOrder = 16;
    this.nineTailMesh.visible = false;
    this.group.add(this.nineTailMesh);

    this.machBellMesh = new THREE.Mesh(new THREE.SphereGeometry(4.0, 24, 14, 0, Math.PI * 2, 0, Math.PI * 0.5), this.machBellMat);
    this.machBellMesh.renderOrder = 15;
    this.machBellMesh.visible = false;
    this.group.add(this.machBellMesh);

    // Charred Crater Ground Decal (28u radius map-wide scar!)
    const craterGeo = new THREE.PlaneGeometry(58, 58);
    this.craterMesh = new THREE.Mesh(craterGeo, this.craterMat);
    this.craterMesh.rotation.x = -Math.PI / 2;
    this.craterMesh.position.y = -0.36;
    this.craterMesh.renderOrder = 4;
    this.craterMesh.visible = false;
    this.group.add(this.craterMesh);

    // 14 Continuous Aftermath Rising Smoke Plumes (using real Mantaflow smoke 6x6 flipbook!)
    for (let i = 0; i < 14; i++) {
      const mat = createFlipbookMaterial(false);
      mat.uniforms.uGrid.value = 6.0;
      mat.uniforms.uFireBoost.value = 0.95;
      const mesh = new THREE.Mesh(this.quadGeo, mat);
      mesh.renderOrder = 11;
      mesh.visible = false;
      this.group.add(mesh);
      this.plumes.push({
        mesh, mat, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0,
        age: 0, life: 1, startSize: 6, endSize: 16,
      });
    }

    // Instanced Yutapon Debris Slabs
    const debGeo = new THREE.DodecahedronGeometry(0.65, 0);
    const debMat = new THREE.MeshToonMaterial({ color: '#33282e' });
    this.debrisMesh = new THREE.InstancedMesh(debGeo, debMat, this.debrisCount);
    this.debrisMesh.count = 0;
    this.debrisMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.group.add(this.debrisMesh);

    // Instanced Maple Leaves & Glowing Embers
    const leafGeo = new THREE.PlaneGeometry(0.75, 0.75);
    const leafMat = new THREE.MeshBasicMaterial({ color: '#ffffff', side: THREE.DoubleSide });
    this.emberMesh = new THREE.InstancedMesh(leafGeo, leafMat, this.emberCount);
    this.emberMesh.count = 0;
    this.emberMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.group.add(this.emberMesh);
  }

  private bindLoadedAssets() {
    const tex = pilotV5Assets.getFoxTextures();
    if (!this.texturesBound && (tex.blast8x8 || tex.blast6x6)) {
      this.applyQualityTextures();
      if (tex.smoke6x6) {
        for (const p of this.plumes) p.mat.uniforms.uMap.value = tex.smoke6x6;
      }
      if (tex.erosionNoise) {
        this.nineTailMat.uniforms.uNoiseMap.value = tex.erosionNoise;
        this.machBellMat.uniforms.uNoiseMap.value = tex.erosionNoise;
        this.craterMat.uniforms.uNoiseMap.value = tex.erosionNoise;
      }
      this.texturesBound = true;
    }
    const meshes = pilotV5Assets.getFoxMeshes();
    if (!this.meshesBound && meshes.nineTailVortex && meshes.machBellShock && meshes.yutaponDebris) {
      this.nineTailMesh.geometry.dispose();
      this.nineTailMesh.geometry = meshes.nineTailVortex;
      this.machBellMesh.geometry.dispose();
      this.machBellMesh.geometry = meshes.machBellShock;
      this.debrisMesh.geometry.dispose();
      this.debrisMesh.geometry = meshes.yutaponDebris;
      this.meshesBound = true;
    }
  }

  private applyQualityTextures() {
    const tex = pilotV5Assets.getFoxTextures();
    const use6 = this.quality === '6x6-1024' && tex.blast6x6;
    const chosen = use6 ? tex.blast6x6 : (tex.blast8x8 ?? tex.blast6x6);
    const grid = use6 ? 6.0 : 8.0;
    for (const s of this.burstSlots) {
      s.mat.uniforms.uMap.value = chosen ?? null;
      s.mat.uniforms.uGrid.value = grid;
    }
  }

  setFlipbookQuality(q: FoxFlipbookQuality) {
    this.quality = q;
    this.applyQualityTextures();
  }

  getFlipbookQuality(): FoxFlipbookQuality {
    return this.quality;
  }

  isActive(): boolean {
    return this.active;
  }

  trigger(x: number, z: number) {
    this.bindLoadedAssets();
    this.originX = x;
    this.originZ = z;
    this.active = true;
    this.age = 0;
    this.group.visible = true;
    this.craterMesh.position.set(x, -0.35, z);
    this.craterMesh.visible = true;
    this.nineTailMesh.position.set(x, 0.2, z);
    this.machBellMesh.position.set(x, -0.3, z);

    // Seed continuous rising Mantaflow smoke plumes around the blast crater
    for (let i = 0; i < this.plumes.length; i++) {
      const a = (i / this.plumes.length) * Math.PI * 2 + (i % 3) * 0.4;
      const r = 3.5 + (i % 4) * 4.2;
      const p = this.plumes[i];
      p.x = x + Math.cos(a) * r;
      p.z = z + Math.sin(a) * r;
      p.y = 1.5 + (i % 3) * 1.4;
      p.vx = Math.cos(a) * (1.2 + (i % 3) * 0.4);
      p.vz = Math.sin(a) * (1.2 + (i % 3) * 0.4);
      p.vy = 2.6 + (i % 4) * 0.9;
      p.age = -0.35 - (i % 5) * 0.38; // staggered emergence as initial fireball clears!
      p.life = 4.6 + (i % 3) * 1.1;
      p.startSize = 7.0 + (i % 3) * 2.2;
      p.endSize = 21.0 + (i % 4) * 3.5;
      p.mesh.visible = false;
    }

    // Seed 34 ballistic Yutapon charred rock slabs
    this.debris = [];
    for (let i = 0; i < this.debrisCount; i++) {
      const a = (i / this.debrisCount) * Math.PI * 2 + ((i * 19) % 11) * 0.08;
      const spd = 12 + (i % 7) * 5.2;
      this.debris.push({
        x: x + Math.cos(a) * (2.5 + (i % 4) * 1.6),
        y: 0.6 + (i % 3) * 0.7,
        z: z + Math.sin(a) * (2.5 + (i % 4) * 1.6),
        vx: Math.cos(a) * spd,
        vy: 14 + (i % 5) * 4.8,
        vz: Math.sin(a) * spd,
        rx: i * 0.7, ry: i * 1.1, rz: i * 0.4,
        vrx: 3.5 + (i % 4) * 1.4,
        vry: 2.8 + (i % 3) * 1.8,
        scale: 0.75 + (i % 4) * 0.42,
        age: 0,
        life: 3.8 + (i % 4) * 0.75,
        bounced: false,
      });
    }

    // Seed 56 swirling Kyoto autumn maple leaves + glowing embers
    this.embers = [];
    for (let i = 0; i < this.emberCount; i++) {
      const a = (i / this.emberCount) * Math.PI * 2 + (i % 5) * 0.25;
      const spd = 8 + (i % 8) * 3.8;
      const isLeaf = i % 2 === 0;
      this.embers.push({
        x: x + Math.cos(a) * (4.0 + (i % 6) * 2.5),
        y: 1.2 + (i % 5) * 1.6,
        z: z + Math.sin(a) * (4.0 + (i % 6) * 2.5),
        vx: Math.cos(a) * spd,
        vy: 6.5 + (i % 6) * 2.4,
        vz: Math.sin(a) * spd,
        rot: i * 0.6,
        spin: 3.2 + (i % 4) * 1.6,
        age: 0,
        life: 4.5 + (i % 5) * 1.2,
        isLeaf,
      });
      tmpCol.set(isLeaf ? (i % 4 === 0 ? '#d8301e' : '#f07222') : '#ffca48');
      this.emberMesh.setColorAt(i, tmpCol);
    }
    if (this.emberMesh.instanceColor) this.emberMesh.instanceColor.needsUpdate = true;
  }

  clear() {
    this.active = false;
    this.age = 0;
    this.group.visible = false;
    this.debrisMesh.count = 0;
    this.emberMesh.count = 0;
  }

  update(dt: number, reducedMotion = false) {
    if (!this.active) return;
    this.bindLoadedAssets();
    this.age += dt;
    if (this.age >= this.totalDuration) {
      this.clear();
      return;
    }

    const t = this.age;

    // 1. Update Layered Mantaflow Fire + Smoke Flipbook Billboards
    const hasFlipbook = Boolean(this.burstSlots[0]?.mat.uniforms.uMap.value);
    for (const slot of this.burstSlots) {
      const localT = t - slot.delay;
      if (!hasFlipbook || localT < 0 || localT >= slot.duration) {
        slot.mesh.visible = false;
        continue;
      }
      const p = localT / slot.duration;
      // Fast explosive punch-out, slower billowing expansion!
      const easeOut = 1.0 - Math.pow(1.0 - p, 2.35);
      const scl = slot.startScale + (slot.endScale - slot.startScale) * easeOut;
      slot.mesh.visible = true;
      slot.mesh.position.set(
        this.originX + slot.offsetX * (0.4 + 0.9 * easeOut),
        slot.offsetY * (0.65 + 0.72 * easeOut),
        this.originZ + slot.offsetZ * (0.4 + 0.9 * easeOut),
      );
      slot.mesh.scale.set(scl, scl, 1);
      slot.mat.uniforms.uProgress.value = p;
      const fadeIn = Math.min(1.0, p / 0.05);
      const fadeOut = p > 0.72 ? Math.max(0.0, 1.0 - (p - 0.72) / 0.28) : 1.0;
      slot.mat.uniforms.uOpacity.value = fadeIn * fadeOut * (reducedMotion ? 0.65 : 1.0);
    }

    // 2. Update Sculpted 9-Tail Volumetric Chakra Vortex Ribbons (0.0s .. 2.3s)
    if (t < 2.35) {
      const p = t / 2.35;
      const ease = 1.0 - Math.pow(1.0 - p, 2.6);
      this.nineTailMesh.visible = true;
      const scl = 1.4 + ease * 5.6;
      this.nineTailMesh.scale.set(scl, scl * (0.9 + 0.35 * ease), scl);
      this.nineTailMesh.rotation.y = reducedMotion ? 0 : t * 1.45;
      this.nineTailMat.uniforms.uTime.value = t;
      this.nineTailMat.uniforms.uProgress.value = p;
      this.nineTailMat.uniforms.uIntensity.value = (1.0 - p * 0.85) * (reducedMotion ? 0.55 : 1.15);
    } else {
      this.nineTailMesh.visible = false;
    }

    // 3. Update Parabolic Mach-Bell Shockwave Shell (0.0s .. 1.55s)
    if (t < 1.55) {
      const p = t / 1.55;
      const ease = 1.0 - Math.pow(1.0 - p, 2.8);
      this.machBellMesh.visible = true;
      const radS = 2.0 + ease * 14.5;
      const hS = 1.8 + ease * 7.2;
      this.machBellMesh.scale.set(radS, hS, radS);
      this.machBellMat.uniforms.uTime.value = t;
      this.machBellMat.uniforms.uProgress.value = p;
      this.machBellMat.uniforms.uIntensity.value = (1.0 - p) * (reducedMotion ? 0.45 : 1.25);
    } else {
      this.machBellMesh.visible = false;
    }

    // 4. Update Charred Magma Crater Ground Decal
    this.craterMat.uniforms.uTime.value = t;
    this.craterMat.uniforms.uAge.value = t;
    this.craterMat.uniforms.uDuration.value = this.totalDuration;

    // 5. Update Continuous Rising Mantaflow Smoke Plumes Aftermath (loops while crater cools!)
    const hasSmoke = Boolean(this.plumes[0]?.mat.uniforms.uMap.value);
    for (let i = 0; i < this.plumes.length; i++) {
      const p = this.plumes[i];
      p.age += dt;
      if (!hasSmoke || p.age < 0) {
        p.mesh.visible = false;
        continue;
      }
      if (p.age >= p.life) {
        // Respawn gently while crater is still hot (t < 7.5s)
        if (t < 7.5) {
          const a = (i / this.plumes.length) * Math.PI * 2 + t * 0.7;
          const r = 3.0 + (i % 4) * 3.8;
          p.x = this.originX + Math.cos(a) * r;
          p.z = this.originZ + Math.sin(a) * r;
          p.y = 1.2;
          p.age = 0;
        } else {
          p.mesh.visible = false;
          continue;
        }
      }
      const prog = p.age / p.life;
      p.x += p.vx * dt * (1.0 - prog * 0.5);
      p.z += p.vz * dt * (1.0 - prog * 0.5);
      p.y += p.vy * dt * (0.75 + 0.35 * (1.0 - prog));
      const sz = p.startSize + (p.endSize - p.startSize) * Math.pow(prog, 0.75);
      p.mesh.visible = true;
      p.mesh.position.set(p.x, p.y, p.z);
      p.mesh.scale.set(sz, sz, 1);
      p.mat.uniforms.uProgress.value = prog;
      const globalCool = Math.max(0.0, 1.0 - Math.max(0.0, (t - 7.0) / 5.0));
      const fade = Math.sin(prog * Math.PI) * 0.58 * globalCool;
      p.mat.uniforms.uOpacity.value = fade;
    }

    // 6. Update Tumbling Ballistic Yutapon Debris Slabs
    let debVis = 0;
    for (const d of this.debris) {
      d.age += dt;
      if (d.age >= d.life) continue;
      d.vy -= 30.0 * dt;
      d.x += d.vx * dt;
      d.y += d.vy * dt;
      d.z += d.vz * dt;
      if (d.y < -0.15) {
        d.y = -0.15;
        if (!d.bounced) {
          d.bounced = true;
          d.vy = Math.abs(d.vy) * 0.34;
          d.vx *= 0.55;
          d.vz *= 0.55;
        } else {
          d.vy = 0;
          d.vx *= 0.85;
          d.vz *= 0.85;
        }
      }
      d.rx += d.vrx * dt;
      d.ry += d.vry * dt;
      const shrink = d.age > d.life * 0.72 ? Math.max(0.01, 1.0 - (d.age - d.life * 0.72) / (d.life * 0.28)) : 1.0;
      dummy.position.set(d.x, d.y, d.z);
      dummy.rotation.set(d.rx, d.ry, d.rz);
      dummy.scale.setScalar(d.scale * shrink);
      dummy.updateMatrix();
      this.debrisMesh.setMatrixAt(debVis++, dummy.matrix);
    }
    this.debrisMesh.count = debVis;
    this.debrisMesh.instanceMatrix.needsUpdate = true;

    // 7. Update Swirling Blown-Out Autumn Maple Leaves & Floating Embers
    let embVis = 0;
    for (const e of this.embers) {
      e.age += dt;
      if (e.age >= e.life) continue;
      const p = e.age / e.life;
      e.vx *= Math.pow(0.45, dt);
      e.vz *= Math.pow(0.45, dt);
      e.vy = (e.isLeaf ? e.vy - 3.6 * dt : e.vy * Math.pow(0.6, dt) + 0.8 * dt);
      e.x += (e.vx + Math.sin(t * 2.5 + e.rot) * 1.6) * dt;
      e.z += (e.vz + Math.cos(t * 2.1 + e.rot) * 1.6) * dt;
      e.y = Math.max(-0.2, e.y + e.vy * dt);
      e.rot += e.spin * dt;
      const scl = (e.isLeaf ? 1.15 : 0.65) * Math.sin(Math.min(1, p) * Math.PI);
      dummy.position.set(e.x, e.y, e.z);
      dummy.rotation.set(e.rot, e.rot * 0.7, e.rot * 1.3);
      dummy.scale.setScalar(Math.max(0.01, scl));
      dummy.updateMatrix();
      this.emberMesh.setMatrixAt(embVis++, dummy.matrix);
    }
    this.emberMesh.count = embVis;
    this.emberMesh.instanceMatrix.needsUpdate = true;
  }

  dispose() {
    this.quadGeo.dispose();
    for (const s of this.burstSlots) s.mat.dispose();
    for (const p of this.plumes) p.mat.dispose();
    this.nineTailMat.dispose();
    this.machBellMat.dispose();
    this.craterMat.dispose();
    this.craterMesh.geometry.dispose();
    (this.debrisMesh.material as THREE.Material).dispose();
    (this.emberMesh.material as THREE.Material).dispose();
    this.emberMesh.geometry.dispose();
  }
}
