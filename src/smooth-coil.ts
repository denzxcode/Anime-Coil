import * as THREE from 'three';
import { bodyRadiusAt, serpentScale, type CharacterId, type Serpent } from './simulation';
import { breathing } from './presentation';

const RADIAL_SEGS = 10;
const MAX_RINGS = 110;
const VERTS_PER_RING = RADIAL_SEGS + 1;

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

function buildCharacterCoilTexture(character: CharacterId, form?: 'nine-tail' | 'skybreaker'): THREE.Texture {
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

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

export function getCharacterCoilTexture(character: CharacterId, form?: 'nine-tail' | 'skybreaker'): THREE.Texture {
  const key = `${character}:${form ?? 'base'}`;
  let tex = coilTextureCache.get(key);
  if (!tex) {
    tex = buildCharacterCoilTexture(character, form);
    coilTextureCache.set(key, tex);
  }
  return tex;
}

export function getKitsuCoilTexture(transformed: boolean): THREE.Texture {
  return getCharacterCoilTexture('ember', transformed ? 'nine-tail' : undefined);
}

/**
 * Unified, consistent continuous tubular anime coil mesh used across ALL FOUR fighters
 * (Kitsu, Kairo, Pomu, Shiro) — exact canonical hitbox-matched girth (zero oversized sausage,
 * zero beaded sphere inconsistency, zero per-frame allocations).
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
  private readonly indices: Uint16Array;

  private readonly bodyGeo: THREE.BufferGeometry;
  private readonly outlineGeo: THREE.BufferGeometry;
  private readonly bodyMat: THREE.MeshToonMaterial;
  private readonly outlineMat: THREE.MeshBasicMaterial;
  private readonly cloakMat: THREE.ShaderMaterial;

  private readonly pts: THREE.Vector3[] = [];
  private readonly radii: number[] = [];
  private readonly tan = new THREE.Vector3();
  private readonly right = new THREE.Vector3();
  private readonly up = new THREE.Vector3();
  private readonly worldUp = new THREE.Vector3(0, 1, 0);
  private readonly norm = new THREE.Vector3();
  private readonly character: CharacterId;
  private form?: 'nine-tail' | 'skybreaker';

  constructor(outlineColor = '#211c2c', character: CharacterId = 'ember') {
    this.character = character;
    this.group.name = `${character}-smooth-coil`;

    const maxVerts = MAX_RINGS * VERTS_PER_RING;
    this.positions = new Float32Array(maxVerts * 3);
    this.normals = new Float32Array(maxVerts * 3);
    this.uvs = new Float32Array(maxVerts * 2);
    this.outlinePos = new Float32Array(maxVerts * 3);

    const maxQuads = (MAX_RINGS - 1) * RADIAL_SEGS;
    this.indices = new Uint16Array(maxQuads * 6);
    let idx = 0;
    for (let r = 0; r < MAX_RINGS - 1; r++) {
      for (let s = 0; s < RADIAL_SEGS; s++) {
        const a = r * VERTS_PER_RING + s;
        const b = a + 1;
        const c = a + VERTS_PER_RING;
        const d = c + 1;
        this.indices[idx++] = a;
        this.indices[idx++] = b;
        this.indices[idx++] = c;
        this.indices[idx++] = b;
        this.indices[idx++] = d;
        this.indices[idx++] = c;
      }
    }

    for (let i = 0; i < MAX_RINGS; i++) {
      this.pts.push(new THREE.Vector3());
      this.radii.push(1);
    }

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
    this.bodyGeo.setIndex(new THREE.BufferAttribute(this.indices, 1));
    this.bodyGeo.setDrawRange(0, 0);

    this.outlineGeo = new THREE.BufferGeometry();
    const oPosAttr = new THREE.BufferAttribute(this.outlinePos, 3);
    oPosAttr.setUsage(THREE.DynamicDrawUsage);
    this.outlineGeo.setAttribute('position', oPosAttr);
    this.outlineGeo.setIndex(new THREE.BufferAttribute(this.indices, 1));
    this.outlineGeo.setDrawRange(0, 0);

    const emissiveHex =
      character === 'ember' ? '#ff7020'
      : character === 'nova' ? '#3088ff'
      : character === 'cloud' ? '#f04242'
      : '#8c64ff';
    this.bodyMat = new THREE.MeshToonMaterial({
      color: '#ffffff',
      map: getCharacterCoilTexture(character),
      gradientMap: getAnimeToonRamp(),
      emissive: emissiveHex,
      emissiveIntensity: 0.12,
    });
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
  }

  setForm(form: 'nine-tail' | 'skybreaker' | undefined, outlineColor?: string) {
    if (this.form !== form) {
      this.form = form;
      this.bodyMat.map = getCharacterCoilTexture(this.character, form);
      this.bodyMat.emissive.set(
        form === 'nine-tail' ? '#ff8820'
        : form === 'skybreaker' ? '#e8e0ff'
        : this.character === 'ember' ? '#ff7020'
        : this.character === 'nova' ? '#3088ff'
        : this.character === 'cloud' ? '#f04242'
        : '#8c64ff',
      );
      this.bodyMat.emissiveIntensity = form === 'nine-tail' ? 0.36 : form === 'skybreaker' ? 0.28 : 0.12;
      this.bodyMat.needsUpdate = true;
      this.cloakMesh.visible = form === 'nine-tail';
    }
    if (outlineColor) this.outlineMat.color.set(outlineColor);
  }

  setTransformed(transformed: boolean, outlineColor?: string) {
    this.setForm(transformed ? 'nine-tail' : undefined, outlineColor);
  }

  /** Builds a clean, balanced lobby coil identical in girth across all 4 fighters! */
  buildLobbyCoil(points: readonly THREE.Vector3[], radii: readonly number[]) {
    const count = Math.min(MAX_RINGS, points.length);
    for (let i = 0; i < count; i++) {
      this.pts[i].copy(points[i]);
      this.radii[i] = radii[i];
    }
    this.writeTube(count, 0.068);
  }

  /** Updates live gameplay coil with exact canonical simulation girth (consistent for EVERY snake!). */
  updateFromSerpent(s: Serpent, time: number, still: boolean, compression: number) {
    const srcLen = s.body.length;
    if (srcLen < 2) {
      this.bodyGeo.setDrawRange(0, 0);
      this.outlineGeo.setDrawRange(0, 0);
      return;
    }
    const size = serpentScale(s.mass);
    const ringCount = Math.min(MAX_RINGS, srcLen);
    const step = (srcLen - 1) / Math.max(1, ringCount - 1);

    for (let r = 0; r < ringCount; r++) {
      const fIdx = r * step;
      const i0 = Math.min(srcLen - 1, Math.floor(fIdx));
      const i1 = Math.min(srcLen - 1, i0 + 1);
      const frac = fIdx - i0;
      const p0 = s.body[i0];
      const p1 = s.body[i1];
      const x = p0.x + (p1.x - p0.x) * frac;
      const z = p0.z + (p1.z - p0.z) * frac;
      const y = (0.50 + breathing(time - fIdx * 0.14, s.id, s.boosting, still)) * size;
      this.pts[r].set(x, y, z);

      // EXACT canonical bodyRadiusAt() sizing so ALL 4 fighters match 1:1 in scale & gameplay hitboxes!
      const rad = bodyRadiusAt(fIdx, srcLen, s.mass) * 1.06;
      this.radii[r] = rad * compression;
    }

    if (this.form === 'nine-tail') this.cloakMat.uniforms.uTime.value = time;
    this.writeTube(ringCount, 0.056 * size);
  }

  private writeTube(ringCount: number, outlineOffset: number) {
    if (ringCount < 2) return;
    let arcLen = 0;

    for (let r = 0; r < ringCount; r++) {
      const p = this.pts[r];
      if (r > 0) arcLen += p.distanceTo(this.pts[r - 1]);

      if (r === 0) this.tan.subVectors(this.pts[1], p);
      else if (r === ringCount - 1) this.tan.subVectors(p, this.pts[r - 1]);
      else this.tan.subVectors(this.pts[r + 1], this.pts[r - 1]);
      if (this.tan.lengthSq() < 1e-6) this.tan.set(0, 0, -1);
      else this.tan.normalize();

      this.right.crossVectors(this.worldUp, this.tan);
      if (this.right.lengthSq() < 1e-6) this.right.set(1, 0, 0);
      else this.right.normalize();
      this.up.crossVectors(this.tan, this.right).normalize();

      const rx = this.radii[r];
      const ry = rx * 0.88;
      const vCoord = arcLen * 0.14;

      for (let s = 0; s <= RADIAL_SEGS; s++) {
        const u = s / RADIAL_SEGS;
        const ang = -Math.PI * 0.5 + u * Math.PI * 2;
        const ca = Math.cos(ang);
        const sa = Math.sin(ang);

        this.norm.set(
          this.right.x * ca + this.up.x * sa,
          this.right.y * ca + this.up.y * sa,
          this.right.z * ca + this.up.z * sa,
        ).normalize();

        const vx = p.x + this.right.x * (ca * rx) + this.up.x * (sa * ry);
        const vy = p.y + this.right.y * (ca * rx) + this.up.y * (sa * ry);
        const vz = p.z + this.right.z * (ca * rx) + this.up.z * (sa * ry);

        const vi = r * VERTS_PER_RING + s;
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

    const triIndices = (ringCount - 1) * RADIAL_SEGS * 6;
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
