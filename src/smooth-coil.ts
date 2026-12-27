import * as THREE from 'three';
import { bodyRadiusAt, CHARACTERS, serpentScale, type CharacterId, type Serpent } from './simulation';
import { breathing } from './presentation';
import { bodySkinAppearance, BOT_OUTLINE_COLOR, PLAYER_OUTLINE_COLOR } from './coil-skins';
import type { BodySkinId } from './progression';

export type CoilLod = 'high' | 'medium';

const RADIAL_HIGH = 10;
const RADIAL_MED = 7;
const MAX_BODY_RINGS = 84;
const BOT_MAX_BODY_RINGS = 44;
const START_CAP_RINGS = 2;
const TAIL_CAP_RINGS = 4;
const MAX_TOTAL_RINGS = START_CAP_RINGS + MAX_BODY_RINGS + TAIL_CAP_RINGS;
const MAX_VERTS = MAX_TOTAL_RINGS * (RADIAL_HIGH + 1);

const START_CAP_ANGLES = [Math.PI * 0.44, Math.PI * 0.22] as const;
const TAIL_CAP_ANGLES = [
  Math.PI * 0.14,
  Math.PI * 0.29,
  Math.PI * 0.43,
  Math.PI * 0.495,
] as const;

/** Shared 4-step crisp anime cel-shading ramp for all 4 fighters' unified smooth coils. */
let sharedToonRamp: THREE.DataTexture | undefined;
export function getAnimeToonRamp(): THREE.DataTexture {
  if (!sharedToonRamp) {
    const data = new Uint8Array([
      146, 146, 146, 255,
      202, 202, 202, 255,
      240, 240, 240, 255,
      255, 255, 255, 255,
    ]);
    sharedToonRamp = new THREE.DataTexture(data, 4, 1, THREE.RGBAFormat);
    sharedToonRamp.minFilter = THREE.NearestFilter;
    sharedToonRamp.magFilter = THREE.NearestFilter;
    sharedToonRamp.generateMipmaps = false;
    sharedToonRamp.needsUpdate = true;
  }
  return sharedToonRamp;
}

const coilTextureCache = new Map<string, THREE.Texture>();

function buildTubeIndices(maxRings: number, radialSegs: number): Uint16Array {
  const vertsPerRing = radialSegs + 1;
  const indices = new Uint16Array((maxRings - 1) * radialSegs * 6);
  let idx = 0;
  for (let r = 0; r < maxRings - 1; r++) {
    for (let s = 0; s < radialSegs; s++) {
      const a = r * vertsPerRing + s;
      const b = a + 1;
      const c = a + vertsPerRing;
      const d = c + 1;
      indices[idx++] = a;
      indices[idx++] = b;
      indices[idx++] = c;
      indices[idx++] = b;
      indices[idx++] = d;
      indices[idx++] = c;
    }
  }
  return indices;
}

const SHARED_HIGH_INDICES = buildTubeIndices(MAX_TOTAL_RINGS, RADIAL_HIGH);
const SHARED_MED_INDICES = buildTubeIndices(MAX_TOTAL_RINGS, RADIAL_MED);

function buildCharacterCoilTexture(
  character: CharacterId,
  form?: 'nine-tail' | 'skybreaker',
  skin: BodySkinId = 'original',
): THREE.Texture {
  const w = 512;
  const h = 512;
  if (typeof document === 'undefined') {
    const px = new Uint8Array([242, 116, 44, 255]);
    const tex = new THREE.DataTexture(px, 1, 1, THREE.RGBAFormat);
    tex.needsUpdate = true;
    return tex;
  }
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    const tex = new THREE.DataTexture(new Uint8Array([242, 116, 44, 255]), 1, 1, THREE.RGBAFormat);
    tex.needsUpdate = true;
    return tex;
  }

  // u = 0.0 / 1.0 -> ventral belly; u = 0.5 -> dorsal spine (top of coil)
  const grad = ctx.createLinearGradient(0, 0, w, 0);
  if (form === 'nine-tail') {
    grad.addColorStop(0.00, '#ffe268');
    grad.addColorStop(0.18, '#ffae28');
    grad.addColorStop(0.26, '#1f1820');
    grad.addColorStop(0.32, '#ff6814');
    grad.addColorStop(0.50, '#ff9824');
    grad.addColorStop(0.68, '#ff6814');
    grad.addColorStop(0.74, '#1f1820');
    grad.addColorStop(0.82, '#ffae28');
    grad.addColorStop(1.00, '#ffe268');
  } else if (form === 'skybreaker') {
    grad.addColorStop(0.00, '#ffffff');
    grad.addColorStop(0.24, '#e6e2f2');
    grad.addColorStop(0.50, '#fffaf4');
    grad.addColorStop(0.76, '#e6e2f2');
    grad.addColorStop(1.00, '#ffffff');
  } else if (character === 'ember') {
    // Shippuden Naruto outfit: vibrant orange + sleek jet-black flank panels + pale orange belly!
    grad.addColorStop(0.00, '#f7aa62');
    grad.addColorStop(0.16, '#ea8238');
    grad.addColorStop(0.22, '#22252d');
    grad.addColorStop(0.30, '#272b34');
    grad.addColorStop(0.33, '#ee6d26');
    grad.addColorStop(0.50, '#f88032');
    grad.addColorStop(0.67, '#ee6d26');
    grad.addColorStop(0.70, '#272b34');
    grad.addColorStop(0.78, '#22252d');
    grad.addColorStop(0.84, '#ea8238');
    grad.addColorStop(1.00, '#f7aa62');
  } else if (character === 'nova') {
    // Kairo: vibrant cobalt-azure martial gi + fiery orange flank trim
    grad.addColorStop(0.00, '#78c4ff');
    grad.addColorStop(0.18, '#2b7be0');
    grad.addColorStop(0.24, '#f58824');
    grad.addColorStop(0.31, '#f58824');
    grad.addColorStop(0.34, '#2466cc');
    grad.addColorStop(0.50, '#3688f2');
    grad.addColorStop(0.66, '#2466cc');
    grad.addColorStop(0.69, '#f58824');
    grad.addColorStop(0.76, '#f58824');
    grad.addColorStop(0.82, '#2b7be0');
    grad.addColorStop(1.00, '#78c4ff');
  } else if (character === 'cloud') {
    // Pomu: vibrant Straw-Hat pirate crimson vest + golden sash flank stripes
    grad.addColorStop(0.00, '#ffe08a');
    grad.addColorStop(0.18, '#f0ba42');
    grad.addColorStop(0.24, '#222434');
    grad.addColorStop(0.28, '#222434');
    grad.addColorStop(0.31, '#dc353a');
    grad.addColorStop(0.50, '#f24c48');
    grad.addColorStop(0.69, '#dc353a');
    grad.addColorStop(0.72, '#222434');
    grad.addColorStop(0.76, '#222434');
    grad.addColorStop(0.82, '#f0ba42');
    grad.addColorStop(1.00, '#ffe08a');
  } else {
    // Shiro: sleek Jujutsu obsidian-navy uniform + electric violet-lavender infinity trim
    grad.addColorStop(0.00, '#d8d0ff');
    grad.addColorStop(0.16, '#8462e8');
    grad.addColorStop(0.24, '#1b1f34');
    grad.addColorStop(0.50, '#2a3050');
    grad.addColorStop(0.76, '#1b1f34');
    grad.addColorStop(0.84, '#8462e8');
    grad.addColorStop(1.00, '#d8d0ff');
  }
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Clean subtle repeating anime outfit seams & character crest accents (consistent across ALL 4 fighters!)
  const bands = 4;
  const bandH = h / bands;
  for (let i = 0; i < bands; i++) {
    const y = i * bandH;
    if (character === 'ember' && !form) {
      // Sleek Shippuden center zipper stripe + subtle black divider + red-white Uzumaki swirl!
      ctx.fillStyle = 'rgba(24, 26, 34, 0.85)';
      ctx.fillRect(w * 0.22, y, w * 0.56, 7);
      ctx.fillStyle = 'rgba(220, 226, 234, 0.42)';
      ctx.fillRect(w * 0.492, y, w * 0.016, bandH);
      // Iconic small Uzumaki-inspired crimson-white swirl patch alternating neatly
      if (i % 2 === 0) {
        const sx = w * 0.50;
        const sy = y + bandH * 0.52;
        ctx.save();
        ctx.translate(sx, sy);
        ctx.fillStyle = '#dfe4ec';
        ctx.beginPath();
        ctx.arc(0, 0, 26, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#c83424';
        ctx.lineWidth = 5;
        ctx.lineCap = 'round';
        ctx.beginPath();
        for (let s = 0; s <= 24; s++) {
          const t = s / 24;
          const a = t * Math.PI * 3.4;
          const r = 3 + t * 18;
          const px = Math.cos(a) * r;
          const py = Math.sin(a) * r;
          if (s === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.stroke();
        ctx.restore();
      }
    } else if (form === 'nine-tail') {
      ctx.fillStyle = 'rgba(64, 24, 16, 0.82)';
      ctx.fillRect(w * 0.22, y, w * 0.56, 7);
      ctx.fillStyle = 'rgba(255, 232, 128, 0.72)';
      ctx.fillRect(w * 0.24, y + 7, w * 0.52, 5);
    } else if (form === 'skybreaker') {
      ctx.fillStyle = 'rgba(180, 174, 212, 0.55)';
      ctx.fillRect(w * 0.20, y, w * 0.60, 6);
    } else if (character === 'nova') {
      ctx.fillStyle = 'rgba(245, 146, 40, 0.88)';
      ctx.fillRect(w * 0.24, y, w * 0.52, 12);
      ctx.fillStyle = 'rgba(16, 26, 52, 0.75)';
      ctx.fillRect(w * 0.24, y + 12, w * 0.52, 5);
    } else if (character === 'cloud') {
      ctx.fillStyle = 'rgba(248, 206, 74, 0.92)';
      ctx.fillRect(w * 0.24, y, w * 0.52, 14);
      ctx.fillStyle = 'rgba(32, 20, 24, 0.75)';
      ctx.fillRect(w * 0.24, y + 14, w * 0.52, 5);
    } else {
      ctx.fillStyle = 'rgba(176, 134, 255, 0.82)';
      ctx.fillRect(w * 0.24, y, w * 0.52, 8);
      ctx.fillStyle = 'rgba(220, 240, 255, 0.55)';
      ctx.fillRect(w * 0.24, y + 8, w * 0.52, 3);
    }
  }

  // Non-original cosmetic skin overlays preserve each fighter's iconic base palette!
  if (!form && skin === 'spiritweave') {
    ctx.save();
    const cell = 32;
    for (let gy = 0; gy < h; gy += cell) {
      for (let gx = 0; gx < w; gx += cell) {
        const offsetX = ((gy / cell) % 2) * (cell * 0.5);
        const cx = (gx + offsetX) % w;
        const cy = gy + cell * 0.5;
        ctx.strokeStyle = 'rgba(255, 252, 240, 0.42)';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.moveTo(cx, cy - cell * 0.46);
        ctx.lineTo(cx + cell * 0.46, cy);
        ctx.lineTo(cx, cy + cell * 0.46);
        ctx.lineTo(cx - cell * 0.46, cy);
        ctx.closePath();
        ctx.stroke();

        ctx.fillStyle = 'rgba(255, 248, 224, 0.26)';
        ctx.beginPath();
        ctx.arc(cx, cy, 3.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  } else if (!form && skin === 'neon') {
    const cDef = CHARACTERS.find((c) => c.id === character);
    const neonPrimary = cDef?.color ?? '#ff9352';
    const neonSecondary = cDef?.secondary ?? '#fff2c2';
    ctx.save();
    // Luminous cyber-piping rails along both flanks & dorsal spine
    ctx.fillStyle = neonPrimary;
    ctx.globalAlpha = 0.85;
    ctx.fillRect(w * 0.26, 0, w * 0.032, h);
    ctx.fillRect(w * 0.708, 0, w * 0.032, h);
    ctx.fillStyle = '#ffffff';
    ctx.globalAlpha = 0.78;
    ctx.fillRect(w * 0.271, 0, w * 0.010, h);
    ctx.fillRect(w * 0.719, 0, w * 0.010, h);
    // Glowing neon chevrons down the dorsal spine
    ctx.strokeStyle = neonSecondary;
    ctx.lineWidth = 6;
    ctx.globalAlpha = 0.88;
    for (let i = 0; i < 8; i++) {
      const cy = i * 64 + 32;
      ctx.beginPath();
      ctx.moveTo(w * 0.39, cy + 16);
      ctx.lineTo(w * 0.50, cy - 12);
      ctx.lineTo(w * 0.61, cy + 16);
      ctx.stroke();
    }
    ctx.restore();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

export function getCharacterCoilTexture(
  character: CharacterId,
  form?: 'nine-tail' | 'skybreaker',
  skin: BodySkinId = 'original',
): THREE.Texture {
  const effectiveSkin = form ? 'original' : skin;
  const key = `${character}:${form ?? 'base'}:${effectiveSkin}`;
  let tex = coilTextureCache.get(key);
  if (!tex) {
    tex = buildCharacterCoilTexture(character, form, effectiveSkin);
    coilTextureCache.set(key, tex);
  }
  return tex;
}

export function getKitsuCoilTexture(transformed: boolean): THREE.Texture {
  return getCharacterCoilTexture('ember', transformed ? 'nine-tail' : undefined);
}

function catmullRom(p0: number, p1: number, p2: number, p3: number, t: number): number {
  const t2 = t * t;
  const t3 = t2 * t;
  return (
    0.5 *
    (2 * p1 +
      (-p0 + p2) * t +
      (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
      (-p0 + 3 * p1 - 3 * p2 + p3) * t3)
  );
}

/**
 * Unified, consistent continuous tubular anime coil mesh used across ALL FOUR fighters
 * (Kitsu, Kairo, Pomu, Shiro) — rounded hemispherical tail tip & neck tuck caps,
 * parallel-transport twist-damped cross-sections (zero kinks/pinching), full skin & frozen
 * crystal rim-tint support, and adaptive radial/longitudinal LOD (zero per-frame allocations).
 */
export class SmoothCoilMesh {
  readonly group = new THREE.Group();
  readonly bodyMesh: THREE.Mesh;
  readonly outlineMesh: THREE.Mesh;
  readonly cloakMesh: THREE.Mesh;

  private readonly positions: Float32Array;
  private readonly normals: Float32Array;
  private readonly uvs: Float32Array;
  private readonly outlinePos: Float32Array;

  private readonly highIndexAttr: THREE.BufferAttribute;
  private readonly medIndexAttr: THREE.BufferAttribute;

  private readonly bodyGeo: THREE.BufferGeometry;
  private readonly outlineGeo: THREE.BufferGeometry;
  private readonly bodyMat: THREE.MeshToonMaterial;
  private readonly outlineMat: THREE.MeshBasicMaterial;
  private readonly cloakMat: THREE.ShaderMaterial;

  private readonly rimUniforms = {
    uRimStrength: { value: 0.24 },
    uFrozen: { value: 0 },
    uNeon: { value: 0 },
    uRimColor: { value: new THREE.Color('#fff5e6') },
  };

  private readonly rawPts: THREE.Vector3[] = [];
  private readonly pts: THREE.Vector3[] = [];
  private readonly tangents: THREE.Vector3[] = [];
  private readonly smoothedTangents: THREE.Vector3[] = [];
  private readonly radii: number[] = [];

  private readonly right = new THREE.Vector3();
  private readonly prevRight = new THREE.Vector3();
  private readonly idealRight = new THREE.Vector3();
  private readonly up = new THREE.Vector3();
  private readonly worldUp = new THREE.Vector3(0, 1, 0);
  private readonly norm = new THREE.Vector3();
  private readonly bendDir = new THREE.Vector3();
  private readonly capPos = new THREE.Vector3();
  private readonly radialVec = new THREE.Vector3();

  private readonly character: CharacterId;
  private baseOutlineColor: string;
  private form?: 'nine-tail' | 'skybreaker';
  private skin: BodySkinId = 'original';
  private frozen = false;
  private lod: CoilLod;
  private activeTris = 0;

  constructor(outlineColor = '#211c2c', character: CharacterId = 'ember', detail: CoilLod = 'high') {
    this.character = character;
    this.baseOutlineColor = outlineColor;
    this.lod = detail;
    this.group.name = `${character}-smooth-coil`;

    this.positions = new Float32Array(MAX_VERTS * 3);
    this.normals = new Float32Array(MAX_VERTS * 3);
    this.uvs = new Float32Array(MAX_VERTS * 2);
    this.outlinePos = new Float32Array(MAX_VERTS * 3);

    this.highIndexAttr = new THREE.BufferAttribute(SHARED_HIGH_INDICES, 1);
    this.medIndexAttr = new THREE.BufferAttribute(SHARED_MED_INDICES, 1);

    for (let i = 0; i < MAX_BODY_RINGS; i++) {
      this.rawPts.push(new THREE.Vector3());
      this.pts.push(new THREE.Vector3());
      this.tangents.push(new THREE.Vector3(0, 0, -1));
      this.smoothedTangents.push(new THREE.Vector3(0, 0, -1));
      this.radii.push(1);
    }

    const activeIndex = detail === 'medium' ? this.medIndexAttr : this.highIndexAttr;

    this.bodyGeo = new THREE.BufferGeometry();
    const posAttr = new THREE.BufferAttribute(this.positions, 3);
    posAttr.setUsage(THREE.DynamicDrawUsage);
    const normAttr = new THREE.BufferAttribute(this.normals, 3);
    normAttr.setUsage(THREE.DynamicDrawUsage);
    const uvAttr = new THREE.BufferAttribute(this.uvs, 2);
    uvAttr.setUsage(THREE.DynamicDrawUsage);
    this.bodyGeo.setAttribute('position', posAttr);
    this.bodyGeo.setAttribute('normal', normAttr);
    this.bodyGeo.setAttribute('uv', uvAttr);
    this.bodyGeo.setIndex(activeIndex);
    this.bodyGeo.setDrawRange(0, 0);

    this.outlineGeo = new THREE.BufferGeometry();
    const oPosAttr = new THREE.BufferAttribute(this.outlinePos, 3);
    oPosAttr.setUsage(THREE.DynamicDrawUsage);
    this.outlineGeo.setAttribute('position', oPosAttr);
    this.outlineGeo.setIndex(activeIndex);
    this.outlineGeo.setDrawRange(0, 0);

    const emissiveHex = this.defaultEmissiveHex();
    this.bodyMat = new THREE.MeshToonMaterial({
      color: '#ffffff',
      map: getCharacterCoilTexture(character),
      gradientMap: getAnimeToonRamp(),
      emissive: emissiveHex,
      emissiveIntensity: 0.12,
    });
    this.bodyMat.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, this.rimUniforms);
      shader.fragmentShader =
        'uniform float uRimStrength; uniform float uFrozen; uniform float uNeon; uniform vec3 uRimColor;\n' +
        shader.fragmentShader;
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <opaque_fragment>',
        `float scNdv = clamp(abs(dot(normalize(normal), normalize(vViewPosition))), 0.0, 1.0);
         float scRim = pow(1.0 - scNdv, 2.35);
         vec3 scBase = outgoingLight + mix(outgoingLight, uRimColor, 0.58) * scRim * uRimStrength;
         vec3 scNeon = scBase + uRimColor * scRim * 0.52 * uNeon;
         vec3 scIce = mix(scNeon, vec3(0.76, 0.94, 1.0), (0.34 + 0.52 * scRim) * uFrozen);
         outgoingLight = scIce;
         #include <opaque_fragment>`,
      );
    };
    this.bodyMat.customProgramCacheKey = () => 'smooth-coil-cel-rim-v2';

    this.outlineMat = new THREE.MeshBasicMaterial({
      color: outlineColor,
      side: THREE.BackSide,
    });

    this.cloakMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      uniforms: { uTime: { value: 0 } },
      vertexShader: `
        varying vec2 vUv;
        varying vec3 vNormalView;
        varying vec3 vViewPos;
        void main() {
          vUv = uv;
          vec3 displaced = position + normal * 0.12;
          vec4 mv = modelViewMatrix * vec4(displaced, 1.0);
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
          float ndv = abs(dot(normalize(vNormalView), normalize(vViewPos)));
          float fresnel = pow(1.0 - ndv, 1.8);
          float flame = sin(vUv.x * 18.85 + vUv.y * 5.0 - uTime * 9.5) * 0.5 + 0.5;
          float wisp = smoothstep(0.25, 0.85, flame + fresnel * 0.55);
          vec3 core = vec3(1.0, 0.90, 0.42);
          vec3 edge = vec3(1.0, 0.30, 0.06);
          vec3 col = mix(edge, core, wisp * 0.72 + fresnel * 0.28);
          float alpha = (0.20 + fresnel * 0.68) * (0.55 + 0.45 * wisp);
          gl_FragColor = vec4(col * 1.25, alpha);
        }
      `,
    });

    this.bodyMesh = new THREE.Mesh(this.bodyGeo, this.bodyMat);
    this.outlineMesh = new THREE.Mesh(this.outlineGeo, this.outlineMat);
    this.cloakMesh = new THREE.Mesh(this.bodyGeo, this.cloakMat);
    this.bodyMesh.frustumCulled = false;
    this.outlineMesh.frustumCulled = false;
    this.cloakMesh.frustumCulled = false;
    this.cloakMesh.visible = false;

    this.group.add(this.outlineMesh, this.bodyMesh, this.cloakMesh);
    this.syncAppearance();
  }

  private defaultEmissiveHex(): string {
    return this.character === 'ember'
      ? '#ff7020'
      : this.character === 'nova'
        ? '#3088ff'
        : this.character === 'cloud'
          ? '#f04242'
          : '#8c64ff';
  }

  private characterColorHex(): string {
    return CHARACTERS.find((c) => c.id === this.character)?.color ?? '#ff9352';
  }

  private syncAppearance() {
    const cHex = this.characterColorHex();
    this.bodyMat.map = getCharacterCoilTexture(this.character, this.form, this.skin);

    if (this.frozen) {
      this.bodyMat.color.set('#d8f3ff');
      this.bodyMat.emissive.set('#4aa8e8');
      this.bodyMat.emissiveIntensity = 0.42;
      this.outlineMat.color.set('#5ea8cc');
      this.rimUniforms.uFrozen.value = 1;
      this.rimUniforms.uNeon.value = 0;
      this.rimUniforms.uRimStrength.value = 0.36;
      this.rimUniforms.uRimColor.value.set('#d4f6ff');
      this.cloakMesh.visible = false;
    } else if (this.form === 'nine-tail') {
      this.bodyMat.color.set('#ffffff');
      this.bodyMat.emissive.set('#ff8820');
      this.bodyMat.emissiveIntensity = 0.36;
      this.outlineMat.color.set(this.baseOutlineColor);
      this.rimUniforms.uFrozen.value = 0;
      this.rimUniforms.uNeon.value = 0;
      this.rimUniforms.uRimStrength.value = 0.34;
      this.rimUniforms.uRimColor.value.set('#ffe088');
      this.cloakMesh.visible = true;
    } else if (this.form === 'skybreaker') {
      this.bodyMat.color.set('#ffffff');
      this.bodyMat.emissive.set('#e8e0ff');
      this.bodyMat.emissiveIntensity = 0.28;
      this.outlineMat.color.set(this.baseOutlineColor);
      this.rimUniforms.uFrozen.value = 0;
      this.rimUniforms.uNeon.value = 0;
      this.rimUniforms.uRimStrength.value = 0.32;
      this.rimUniforms.uRimColor.value.set('#f8f2ff');
      this.cloakMesh.visible = false;
    } else {
      const appearance = bodySkinAppearance(this.skin, cHex);
      this.bodyMat.color.set('#ffffff');
      if (this.skin === 'neon') {
        this.bodyMat.emissive.set(appearance.emissiveColor);
        this.bodyMat.emissiveIntensity = Math.max(0.42, appearance.emissiveIntensity);
        this.outlineMat.color.set(appearance.outlineColor);
        this.rimUniforms.uNeon.value = 1;
        this.rimUniforms.uRimStrength.value = 0.38;
        this.rimUniforms.uRimColor.value.set(cHex);
      } else if (this.skin === 'spiritweave') {
        this.bodyMat.emissive.set(this.defaultEmissiveHex());
        this.bodyMat.emissiveIntensity = 0.14;
        this.outlineMat.color.set(this.baseOutlineColor);
        this.rimUniforms.uNeon.value = 0;
        this.rimUniforms.uRimStrength.value = 0.28;
        this.rimUniforms.uRimColor.value.set('#fff6de');
      } else {
        this.bodyMat.emissive.set(this.defaultEmissiveHex());
        this.bodyMat.emissiveIntensity = 0.12;
        this.outlineMat.color.set(this.baseOutlineColor);
        this.rimUniforms.uNeon.value = 0;
        this.rimUniforms.uRimStrength.value = 0.24;
        this.rimUniforms.uRimColor.value.set('#fff6ea');
      }
      this.rimUniforms.uFrozen.value = 0;
      this.cloakMesh.visible = false;
    }
    this.bodyMat.needsUpdate = true;
  }

  setForm(form: 'nine-tail' | 'skybreaker' | undefined, outlineColor?: string) {
    let changed = false;
    if (this.form !== form) {
      this.form = form;
      changed = true;
    }
    if (outlineColor && this.baseOutlineColor !== outlineColor) {
      this.baseOutlineColor = outlineColor;
      changed = true;
    }
    if (changed) this.syncAppearance();
  }

  setTransformed(transformed: boolean, outlineColor?: string) {
    this.setForm(transformed ? 'nine-tail' : undefined, outlineColor);
  }

  /** Applies equipped or previewed body skin directly on the continuous smooth coil. */
  setSkin(skin: BodySkinId, outlineColor?: string) {
    const nextOutline = outlineColor ?? (skin === 'neon' ? this.characterColorHex() : PLAYER_OUTLINE_COLOR);
    if (this.skin === skin && this.baseOutlineColor === nextOutline) return;
    this.skin = skin;
    this.baseOutlineColor = nextOutline;
    this.syncAppearance();
  }

  /** Toggles crystalline ice-lock rim tint without popping back to beaded InstancedMesh. */
  setFrozen(frozen: boolean) {
    if (this.frozen === frozen) return;
    this.frozen = frozen;
    this.syncAppearance();
  }

  /** Switches radial tessellation between high (player/lobby) and medium (AI bots) with zero allocations. */
  setLod(lod: CoilLod) {
    if (this.lod === lod) return;
    this.lod = lod;
    const indexAttr = lod === 'medium' ? this.medIndexAttr : this.highIndexAttr;
    this.bodyGeo.setIndex(indexAttr);
    this.outlineGeo.setIndex(indexAttr);
  }

  getSkin(): BodySkinId {
    return this.skin;
  }

  isFrozen(): boolean {
    return this.frozen;
  }

  getLod(): CoilLod {
    return this.lod;
  }

  getActiveTriangleCount(): number {
    return this.activeTris;
  }

  /** Builds a clean, balanced lobby coil identical in girth across all 4 fighters! */
  buildLobbyCoil(points: readonly THREE.Vector3[], radii: readonly number[], skin?: BodySkinId) {
    this.setLod('high');
    this.setFrozen(false);
    if (skin !== undefined) this.setSkin(skin, skin === 'neon' ? this.characterColorHex() : PLAYER_OUTLINE_COLOR);
    const count = Math.min(MAX_BODY_RINGS, points.length);
    for (let i = 0; i < count; i++) {
      this.rawPts[i].copy(points[i]);
      this.radii[i] = radii[i];
    }
    this.smoothSpine(count);
    this.writeTube(count, 0.068);
    this.updateActiveBounds(count);
  }

  /** Computes exact bounding boxes over only active tube vertices so trailing pool slots never skew framing. */
  private updateActiveBounds(bodyCount: number) {
    const radialSegs = this.lod === 'medium' ? RADIAL_MED : RADIAL_HIGH;
    const capSteps = this.lod === 'medium' ? 3 : TAIL_CAP_RINGS;
    const activeVerts = (START_CAP_RINGS + bodyCount + capSteps) * (radialSegs + 1);
    const bodyBox = (this.bodyGeo.boundingBox ??= new THREE.Box3()).makeEmpty();
    const outlineBox = (this.outlineGeo.boundingBox ??= new THREE.Box3()).makeEmpty();
    const tmp = this.capPos;
    for (let i = 0; i < activeVerts; i++) {
      const v3 = i * 3;
      tmp.set(this.positions[v3], this.positions[v3 + 1], this.positions[v3 + 2]);
      bodyBox.expandByPoint(tmp);
      tmp.set(this.outlinePos[v3], this.outlinePos[v3 + 1], this.outlinePos[v3 + 2]);
      outlineBox.expandByPoint(tmp);
    }
  }

  /** Updates live gameplay coil with exact canonical simulation girth (consistent for EVERY snake!). */
  updateFromSerpent(s: Serpent, time: number, still: boolean, compression: number, lod?: CoilLod) {
    const srcLen = s.body.length;
    if (srcLen < 2) {
      this.bodyGeo.setDrawRange(0, 0);
      this.outlineGeo.setDrawRange(0, 0);
      this.activeTris = 0;
      return;
    }

    const effectiveLod: CoilLod = lod ?? (s.id === 0 ? 'high' : 'medium');
    this.setLod(effectiveLod);
    this.setFrozen(s.frozen);

    // Ensure bot default outline stays crisp when unfrozen
    if (s.id !== 0 && !this.form && this.skin === 'original' && this.baseOutlineColor !== BOT_OUTLINE_COLOR) {
      this.baseOutlineColor = BOT_OUTLINE_COLOR;
      if (!this.frozen) this.outlineMat.color.set(BOT_OUTLINE_COLOR);
    }

    const size = serpentScale(s.mass);
    const maxRingsForSnake = effectiveLod === 'medium' ? BOT_MAX_BODY_RINGS : MAX_BODY_RINGS;
    const desiredRings =
      effectiveLod === 'medium'
        ? Math.min(maxRingsForSnake, Math.max(12, Math.round(srcLen * 0.68)))
        : Math.min(maxRingsForSnake, srcLen);
    const ringCount = Math.max(2, Math.min(MAX_BODY_RINGS, desiredRings));
    const step = (srcLen - 1) / Math.max(1, ringCount - 1);

    for (let r = 0; r < ringCount; r++) {
      const fIdx = r * step;
      const i1 = Math.min(srcLen - 1, Math.floor(fIdx));
      const i2 = Math.min(srcLen - 1, i1 + 1);
      const i0 = Math.max(0, i1 - 1);
      const i3 = Math.min(srcLen - 1, i2 + 1);
      const frac = fIdx - i1;

      const p0 = s.body[i0];
      const p1 = s.body[i1];
      const p2 = s.body[i2];
      const p3 = s.body[i3];

      // Catmull-Rom spine sampling eliminates piecewise-linear corner kinks on turns!
      const x = frac <= 0 ? p1.x : frac >= 1 ? p2.x : catmullRom(p0.x, p1.x, p2.x, p3.x, frac);
      const z = frac <= 0 ? p1.z : frac >= 1 ? p2.z : catmullRom(p0.z, p1.z, p2.z, p3.z, frac);
      const y = (0.50 + breathing(time - fIdx * 0.14, s.id, s.boosting, still)) * size;
      this.rawPts[r].set(x, y, z);

      // EXACT canonical bodyRadiusAt() sizing with smooth terminal tail ease into rounded cap
      const rad = bodyRadiusAt(fIdx, srcLen, s.mass) * 1.06;
      const tailU = ringCount > 4 ? r / (ringCount - 1) : 0;
      const tailEase = tailU > 0.86 ? 1.0 - ((tailU - 0.86) / 0.14) * 0.18 : 1.0;
      this.radii[r] = rad * compression * tailEase;
    }

    this.smoothSpine(ringCount);
    if (this.form === 'nine-tail') this.cloakMat.uniforms.uTime.value = time;
    const outlineWidth = (this.frozen ? 0.068 : 0.056) * size;
    this.writeTube(ringCount, outlineWidth);
  }

  /** Endpoint-preserving Laplacian smoothing to suppress tight-turn steering jitter. */
  private smoothSpine(count: number) {
    if (count <= 2) {
      for (let i = 0; i < count; i++) this.pts[i].copy(this.rawPts[i]);
      return;
    }
    this.pts[0].copy(this.rawPts[0]);
    this.pts[count - 1].copy(this.rawPts[count - 1]);
    for (let i = 1; i < count - 1; i++) {
      const prev = this.rawPts[i - 1];
      const curr = this.rawPts[i];
      const next = this.rawPts[i + 1];
      this.pts[i].set(
        prev.x * 0.18 + curr.x * 0.64 + next.x * 0.18,
        prev.y * 0.18 + curr.y * 0.64 + next.y * 0.18,
        prev.z * 0.18 + curr.z * 0.64 + next.z * 0.18,
      );
    }
  }

  private writeRing(
    ringIndex: number,
    center: THREE.Vector3,
    rightVec: THREE.Vector3,
    upVec: THREE.Vector3,
    capTangent: THREE.Vector3 | null,
    capSin: number,
    capCos: number,
    rx: number,
    ry: number,
    vCoord: number,
    outlineOffset: number,
    radialSegs: number,
    bendDir: THREE.Vector3 | null,
    bendFactor: number,
  ) {
    const vertsPerRing = radialSegs + 1;
    const baseVert = ringIndex * vertsPerRing;

    for (let s = 0; s <= radialSegs; s++) {
      const u = s / radialSegs;
      const ang = -Math.PI * 0.5 + u * Math.PI * 2;
      const ca = Math.cos(ang);
      const sa = Math.sin(ang);

      this.radialVec
        .set(
          rightVec.x * ca + upVec.x * sa,
          rightVec.y * ca + upVec.y * sa,
          rightVec.z * ca + upVec.z * sa,
        )
        .normalize();

      // Anti-pinch relaxation on the inside edge of sharp turns prevents self-intersection
      let pinchScale = 1.0;
      if (bendDir && bendFactor > 0.01) {
        const inward = this.radialVec.dot(bendDir);
        if (inward > 0) pinchScale = 1.0 - Math.min(0.26, bendFactor * 0.28) * inward;
      }

      if (capTangent) {
        this.norm
          .set(
            this.radialVec.x * capCos + capTangent.x * capSin,
            this.radialVec.y * capCos + capTangent.y * capSin,
            this.radialVec.z * capCos + capTangent.z * capSin,
          )
          .normalize();
      } else {
        this.norm.copy(this.radialVec);
      }

      const effRx = rx * pinchScale;
      const effRy = ry * pinchScale;
      const vx = center.x + rightVec.x * (ca * effRx) + upVec.x * (sa * effRy);
      const vy = center.y + rightVec.y * (ca * effRx) + upVec.y * (sa * effRy);
      const vz = center.z + rightVec.z * (ca * effRx) + upVec.z * (sa * effRy);

      const vi = baseVert + s;
      const v3 = vi * 3;
      const v2 = vi * 2;

      this.positions[v3] = vx;
      this.positions[v3 + 1] = vy;
      this.positions[v3 + 2] = vz;

      this.normals[v3] = this.norm.x;
      this.normals[v3 + 1] = this.norm.y;
      this.normals[v3 + 2] = this.norm.z;

      this.uvs[v2] = u;
      this.uvs[v2 + 1] = vCoord;

      this.outlinePos[v3] = vx + this.norm.x * outlineOffset;
      this.outlinePos[v3 + 1] = vy + this.norm.y * outlineOffset;
      this.outlinePos[v3 + 2] = vz + this.norm.z * outlineOffset;
    }
  }

  private writeTube(bodyCount: number, outlineOffset: number) {
    if (bodyCount < 2) return;
    const radialSegs = this.lod === 'medium' ? RADIAL_MED : RADIAL_HIGH;

    // 1. Compute raw tangents along body spine
    for (let r = 0; r < bodyCount; r++) {
      const t = this.tangents[r];
      if (r === 0) t.subVectors(this.pts[1], this.pts[0]);
      else if (r === bodyCount - 1) t.subVectors(this.pts[r], this.pts[r - 1]);
      else t.subVectors(this.pts[r + 1], this.pts[r - 1]);
      if (t.lengthSq() < 1e-6) {
        if (r > 0) t.copy(this.tangents[r - 1]);
        else t.set(0, 0, -1);
      } else {
        t.normalize();
      }
    }

    // 2. Smooth tangents across neighbors so cross-sections rotate smoothly without creasing
    for (let r = 0; r < bodyCount; r++) {
      const dst = this.smoothedTangents[r];
      if (r === 0 || r === bodyCount - 1) {
        dst.copy(this.tangents[r]);
      } else {
        dst
          .set(
            this.tangents[r - 1].x * 0.2 + this.tangents[r].x * 0.6 + this.tangents[r + 1].x * 0.2,
            this.tangents[r - 1].y * 0.2 + this.tangents[r].y * 0.6 + this.tangents[r + 1].y * 0.2,
            this.tangents[r - 1].z * 0.2 + this.tangents[r].z * 0.6 + this.tangents[r + 1].z * 0.2,
          );
        if (dst.lengthSq() < 1e-6) dst.copy(this.tangents[r]);
        else dst.normalize();
      }
    }

    // 3. Initial parallel-transport frame at neck (r = 0)
    const tan0 = this.smoothedTangents[0];
    this.right.crossVectors(this.worldUp, tan0);
    if (this.right.lengthSq() < 1e-6) this.right.set(1, 0, 0);
    else this.right.normalize();
    this.up.crossVectors(tan0, this.right).normalize();
    this.prevRight.copy(this.right);

    let ringCursor = 0;

    // 4. Rounded neck-tuck start cap (2 rings tucked behind pts[0] so neck opening is sealed)
    const rad0 = this.radii[0];
    const startCapExtent = rad0 * 0.42;
    for (let c = 0; c < START_CAP_RINGS; c++) {
      const phi = START_CAP_ANGLES[c];
      const cosP = Math.cos(phi);
      const sinP = Math.sin(phi);
      this.capPos.copy(this.pts[0]).addScaledVector(tan0, -startCapExtent * sinP);
      const capRx = Math.max(rad0 * 0.22, rad0 * cosP);
      const capRy = capRx * 0.88;
      this.writeRing(
        ringCursor++,
        this.capPos,
        this.right,
        this.up,
        tan0,
        -sinP,
        cosP,
        capRx,
        capRy,
        -startCapExtent * sinP * 0.14,
        outlineOffset * (0.65 + 0.35 * cosP),
        radialSegs,
        null,
        0,
      );
    }

    // 5. Continuous body rings with parallel-transport twist damping + anti-pinch curvature guard
    let arcLen = 0;
    for (let r = 0; r < bodyCount; r++) {
      const p = this.pts[r];
      const tan = this.smoothedTangents[r];
      if (r > 0) arcLen += p.distanceTo(this.pts[r - 1]);

      if (r > 0) {
        // Parallel transport previous right vector onto plane orthogonal to current tangent
        const proj = this.prevRight.dot(tan);
        this.right.copy(this.prevRight).addScaledVector(tan, -proj);
        if (this.right.lengthSq() < 1e-6) {
          this.right.crossVectors(this.worldUp, tan);
          if (this.right.lengthSq() < 1e-6) this.right.set(1, 0, 0);
        }
        this.right.normalize();

        // Gently bias toward horizontal worldUp reference so dorsal outfit seam stays cleanly on top
        this.idealRight.crossVectors(this.worldUp, tan);
        if (this.idealRight.lengthSq() > 1e-4) {
          this.idealRight.normalize();
          if (this.idealRight.dot(this.right) < 0) this.idealRight.negate();
          this.right.lerp(this.idealRight, 0.26).normalize();
        }
        this.up.crossVectors(tan, this.right).normalize();
        this.prevRight.copy(this.right);
      }

      let bendFactor = 0;
      if (r > 0 && r < bodyCount - 1) {
        const prevT = this.tangents[r - 1];
        const nextT = this.tangents[r + 1];
        const dotT = THREE.MathUtils.clamp(prevT.dot(nextT), -1, 1);
        bendFactor = Math.sqrt(Math.max(0, 1 - dotT * dotT));
        if (bendFactor > 0.02) {
          this.bendDir.subVectors(nextT, prevT);
          if (this.bendDir.lengthSq() > 1e-6) this.bendDir.normalize();
          else bendFactor = 0;
        }
      }

      const rx = this.radii[r];
      const ry = rx * 0.88;
      this.writeRing(
        ringCursor++,
        p,
        this.right,
        this.up,
        null,
        0,
        1,
        rx,
        ry,
        arcLen * 0.14,
        outlineOffset,
        radialSegs,
        bendFactor > 0.02 ? this.bendDir : null,
        bendFactor,
      );
    }

    // 6. Smooth rounded/tapered hemispherical tail tip cap (fixes blunt chopped-sausage ends!)
    const tailCenter = this.pts[bodyCount - 1];
    const tailTan = this.smoothedTangents[bodyCount - 1];
    const tailRad = this.radii[bodyCount - 1];
    const tailCapLength = tailRad * 1.32;
    const capSteps = this.lod === 'medium' ? 3 : TAIL_CAP_RINGS;

    for (let c = 0; c < capSteps; c++) {
      const phi =
        capSteps === 3
          ? [Math.PI * 0.19, Math.PI * 0.37, Math.PI * 0.495][c]
          : TAIL_CAP_ANGLES[c];
      const cosP = Math.cos(phi);
      const sinP = Math.sin(phi);
      this.capPos.copy(tailCenter).addScaledVector(tailTan, tailCapLength * sinP);
      const capRx = Math.max(tailRad * 0.025, tailRad * cosP);
      const capRy = capRx * 0.88;
      this.writeRing(
        ringCursor++,
        this.capPos,
        this.right,
        this.up,
        tailTan,
        sinP,
        cosP,
        capRx,
        capRy,
        (arcLen + tailCapLength * sinP) * 0.14,
        outlineOffset * (0.55 + 0.45 * cosP),
        radialSegs,
        null,
        0,
      );
    }

    const totalRings = ringCursor;
    const triIndices = (totalRings - 1) * radialSegs * 6;
    this.activeTris = triIndices / 3;
    this.bodyGeo.setDrawRange(0, triIndices);
    this.outlineGeo.setDrawRange(0, triIndices);
    (this.bodyGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    (this.bodyGeo.attributes.normal as THREE.BufferAttribute).needsUpdate = true;
    (this.bodyGeo.attributes.uv as THREE.BufferAttribute).needsUpdate = true;
    (this.outlineGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
  }

  dispose() {
    this.bodyGeo.dispose();
    this.outlineGeo.dispose();
    this.bodyMat.dispose();
    this.outlineMat.dispose();
    this.cloakMat.dispose();
  }
}
