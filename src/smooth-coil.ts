import * as THREE from 'three';
import { bodyRadiusAt, serpentScale, type Serpent } from './simulation';
import { breathing } from './presentation';

const RADIAL_SEGS = 10;
const MAX_RINGS = 110;
const VERTS_PER_RING = RADIAL_SEGS + 1;

/** Shared 3-band crisp cel-shading gradient map matching 01_kitsu_master_turnaround.png. */
let sharedToonRamp: THREE.DataTexture | undefined;
export function getAnimeToonRamp(): THREE.DataTexture {
  if (!sharedToonRamp) {
    // 4-step crisp anime cel ramp: deep shadow -> warm mid-shadow -> main lit -> bright rim
    const data = new Uint8Array([
      138, 138, 138, 255,
      196, 196, 196, 255,
      238, 238, 238, 255,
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

/**
 * Generates Kitsu's painted seamless coil texture matching 01_kitsu_master_turnaround.png
 * and 02_kitsu_transformed_ninetailed.png:
 * - Rich vermilion-orange dorsal plates (#e65924) with crisp subtle charcoal band dividers
 * - Warm golden-amber ventral belly scutes (#f5ba4a) along underside (u near 0.0/1.0)
 * - Luminous golden-amber stylized fox-flame spiral energy markings along dorsal/flank panels!
 */
let kitsuCoilBaseTex: THREE.Texture | undefined;
let kitsuCoilFormTex: THREE.Texture | undefined;

function buildKitsuCoilTexture(transformed: boolean): THREE.Texture {
  const w = 512;
  const h = 512;
  if (typeof document === 'undefined') {
    const px = new Uint8Array([232, 92, 36, 255]);
    const tex = new THREE.DataTexture(px, 1, 1, THREE.RGBAFormat);
    tex.needsUpdate = true;
    return tex;
  }
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    const tex = new THREE.DataTexture(new Uint8Array([232, 92, 36, 255]), 1, 1, THREE.RGBAFormat);
    tex.needsUpdate = true;
    return tex;
  }

  // u = 0.0..1.0 around circumference:
  // u ~ 0.5 = TOP dorsal spine (vermilion-orange), u ~ 0.0 / 1.0 = BOTTOM ventral belly (warm gold scutes!)
  const grad = ctx.createLinearGradient(0, 0, w, 0);
  if (transformed) {
    grad.addColorStop(0.00, '#ffdf64');
    grad.addColorStop(0.16, '#ffa828');
    grad.addColorStop(0.24, '#1b1822');
    grad.addColorStop(0.29, '#ff6c16');
    grad.addColorStop(0.50, '#ff9824');
    grad.addColorStop(0.71, '#ff6c16');
    grad.addColorStop(0.76, '#1b1822');
    grad.addColorStop(0.84, '#ffa828');
    grad.addColorStop(1.00, '#ffdf64');
  } else {
    // Iconic Shippuden bright orange + jet-black shinobi flank stripes + golden belly!
    grad.addColorStop(0.00, '#ffd15c');
    grad.addColorStop(0.15, '#efa838');
    grad.addColorStop(0.21, '#181a24');
    grad.addColorStop(0.29, '#1c1f2b');
    grad.addColorStop(0.32, '#f05c16');
    grad.addColorStop(0.50, '#ff7b22');
    grad.addColorStop(0.68, '#f05c16');
    grad.addColorStop(0.71, '#1c1f2b');
    grad.addColorStop(0.79, '#181a24');
    grad.addColorStop(0.85, '#efa838');
    grad.addColorStop(1.00, '#ffd15c');
  }
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Subtle repeating charcoal shinobi plate seams & ventral belly ridges (spaced cleanly — NOT caterpillar beads!)
  const bands = 4;
  const bandH = h / bands;
  for (let i = 0; i < bands; i++) {
    const y = i * bandH;
    // Crisp charcoal dorsal band divider
    ctx.fillStyle = transformed ? 'rgba(64, 24, 16, 0.85)' : 'rgba(34, 38, 50, 0.86)';
    ctx.fillRect(w * 0.22, y, w * 0.56, 8);
    // Warm golden edge highlight beside divider
    ctx.fillStyle = transformed ? 'rgba(255, 224, 118, 0.55)' : 'rgba(255, 198, 92, 0.35)';
    ctx.fillRect(w * 0.24, y + 8, w * 0.52, 4);

    // Ventral belly scute lines
    ctx.fillStyle = 'rgba(130, 74, 24, 0.45)';
    ctx.fillRect(0, y + bandH * 0.5, w * 0.21, 5);
    ctx.fillRect(w * 0.79, y + bandH * 0.5, w * 0.21, 5);

    // Signature luminous Fox-Flame Spiral energy mark alternating left/right along dorsal flanks!
    const sx = i % 2 === 0 ? w * 0.42 : w * 0.58;
    const sy = y + bandH * 0.54;
    ctx.save();
    ctx.translate(sx, sy);
    ctx.strokeStyle = transformed ? '#fff3a8' : '#ffd262';
    ctx.lineWidth = transformed ? 11 : 8;
    ctx.lineCap = 'round';
    ctx.shadowColor = transformed ? '#ffae24' : '#ff8c28';
    ctx.shadowBlur = transformed ? 18 : 10;
    ctx.beginPath();
    for (let s = 0; s <= 24; s++) {
      const t = s / 24;
      const a = t * Math.PI * 2.5 * (i % 2 === 0 ? 1 : -1);
      const r = 6 + t * 34;
      const px = Math.cos(a) * r * 1.1;
      const py = Math.sin(a) * r * 0.88;
      if (s === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();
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

export function getKitsuCoilTexture(transformed: boolean): THREE.Texture {
  if (transformed) {
    if (!kitsuCoilFormTex) kitsuCoilFormTex = buildKitsuCoilTexture(true);
    return kitsuCoilFormTex;
  }
  if (!kitsuCoilBaseTex) kitsuCoilBaseTex = buildKitsuCoilTexture(false);
  return kitsuCoilBaseTex;
}

/**
 * Continuous smooth tapered tubular coil mesh with seamless outer ink silhouette
 * and optional Nine-Tail Chakra Cloak streaming tail ribbons.
 * Eliminates beaded sphere segmentation completely while staying ultra-fast (zero per-frame allocs).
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

  // Scratch vectors (zero GC)
  private readonly pts: THREE.Vector3[] = [];
  private readonly radii: number[] = [];
  private readonly tan = new THREE.Vector3();
  private readonly right = new THREE.Vector3();
  private readonly up = new THREE.Vector3();
  private readonly worldUp = new THREE.Vector3(0, 1, 0);
  private readonly norm = new THREE.Vector3();
  private transformed = false;

  constructor(outlineColor = '#211c2c') {
    this.group.name = 'kitsu-smooth-coil';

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

    this.bodyMat = new THREE.MeshToonMaterial({
      color: '#ffffff',
      map: getKitsuCoilTexture(false),
      gradientMap: getAnimeToonRamp(),
      emissive: '#ff7020',
      emissiveIntensity: 0.14,
    });
    this.outlineMat = new THREE.MeshBasicMaterial({
      color: outlineColor,
      side: THREE.BackSide,
    });

    // Translucent Additive Fresnel Chakra Cloak Shell (only visible in Nine-Tail Form!)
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
          vec3 displaced = position + normal * 0.14;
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

  setTransformed(transformed: boolean, outlineColor?: string) {
    if (this.transformed !== transformed) {
      this.transformed = transformed;
      this.bodyMat.map = getKitsuCoilTexture(transformed);
      this.bodyMat.emissive.set(transformed ? '#ff8820' : '#ff7020');
      this.bodyMat.emissiveIntensity = transformed ? 0.36 : 0.14;
      this.bodyMat.needsUpdate = true;
      this.cloakMesh.visible = transformed;
    }
    if (outlineColor) this.outlineMat.color.set(outlineColor);
  }

  /** Builds a smooth continuous coil for the Lobby Hero Showcase matching 01_kitsu_master_turnaround.png. */
  buildLobbyCoil(points: readonly THREE.Vector3[], radii: readonly number[]) {
    const count = Math.min(MAX_RINGS, points.length);
    for (let i = 0; i < count; i++) {
      this.pts[i].copy(points[i]);
      this.radii[i] = radii[i];
    }
    this.writeTube(count, 0.075);
  }

  /** Updates live gameplay smooth coil directly from Serpent spine with zero per-frame allocations. */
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
      const y = (0.56 + breathing(time - fIdx * 0.14, s.id, s.boosting, still)) * size;
      this.pts[r].set(x, y, z);

      // Plush, chunky, substantial anime coil girth (NEVER skinny/anorexic!)
      const tTail = r / Math.max(1, ringCount - 1);
      const fullRad = 1.16 * size;
      const tipTaper = tTail > 0.90 ? Math.max(0.42, 1.0 - ((tTail - 0.90) / 0.10) ** 1.3 * 0.58) : 1.0;
      const shoulderSwell = r < 4 ? 1.0 + (1.0 - r / 4) * 0.14 : 1.0;
      this.radii[r] = fullRad * tipTaper * shoulderSwell * compression;
    }

    if (this.transformed) this.cloakMat.uniforms.uTime.value = time;
    this.writeTube(ringCount, 0.068 * size);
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
      const ry = rx * 0.98;
      const vCoord = arcLen * 0.12;

      for (let s = 0; s <= RADIAL_SEGS; s++) {
        const u = s / RADIAL_SEGS;
        // u=0.0 -> bottom (-up), u=0.5 -> top (+up) so texture maps gold belly underneath & vermilion dorsal on top!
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
