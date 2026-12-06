import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { WorldBuilder } from './builder';
import { RADIUS, NUKE_BLAST, NUKE_DURATION } from '../simulation';
import type { EnvironmentFrame } from './types';
import { RUBBER_GLSL, rubberUniforms, attachRubberStreet, rubberDisk } from './rubber-street';
import { pilotAssets } from '../pilot-assets';
import { pilotV5Assets } from '../pilot-v5-assets';

const TORII_GLYPHS = ['神', '火', '星', '風', '空', '月', '龍', '狐'] as const;

function seededHash(a: number, b: number): number {
  const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

/**
 * Pre-Baked High-Res Stylized Kyoto Dusk-Basalt Courtyard Texture (ZERO per-pixel multi-octave noise!).
 * Deep warm dusk-indigo basalt flagstones make glowing pastel orbs & vibrant character coils pop
 * effortlessly like Shibuya while preserving handcrafted golden-hour Kyoto shrine richness.
 */
function createKyotoFlagstoneTexture(mobile: boolean): THREE.Texture {
  const size = mobile ? 512 : 1024;
  if (typeof document === 'undefined') {
    const tex = new THREE.DataTexture(new Uint8Array([30, 32, 46, 255]), 1, 1, THREE.RGBAFormat);
    tex.needsUpdate = true;
    return tex;
  }
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    const tex = new THREE.DataTexture(new Uint8Array([30, 32, 46, 255]), 1, 1, THREE.RGBAFormat);
    tex.needsUpdate = true;
    return tex;
  }

  const cx = size * 0.5;
  const cy = size * 0.5;
  const R = size * 0.5;
  const pxPerUnit = R / (RADIUS + 0.5);

  // 1. Deep twilight Kyoto basalt mortar base (NO neon-green lines!)
  ctx.fillStyle = '#12131f';
  ctx.fillRect(0, 0, size, size);

  // 2. Concentric hand-cut dark dusk-slate flagstones (R = 14.8 .. RADIUS)
  const rInner = 14.8;
  const ringWidth = 5.8;
  const ringCount = Math.ceil((RADIUS - rInner) / ringWidth);
  const gapPx = mobile ? 1.4 : 2.6;

  for (let ri = 0; ri < ringCount; ri++) {
    const r0 = rInner + ri * ringWidth;
    const r1 = Math.min(RADIUS - 2.6, r0 + ringWidth);
    if (r1 <= r0 + 0.4) continue;
    const rMid = (r0 + r1) * 0.5;
    const segCount = Math.max(14, Math.floor((Math.PI * 2 * rMid) / 8.2));
    const stagger = (ri % 2) * 0.5;
    const dAng = (Math.PI * 2) / segCount;
    const padAng = gapPx / Math.max(20, rMid * pxPerUnit);

    for (let si = 0; si < segCount; si++) {
      const a0 = (si + stagger) * dAng + padAng * 0.5;
      const a1 = (si + 1 + stagger) * dAng - padAng * 0.5;
      const pr0 = r0 * pxPerUnit + gapPx * 0.45;
      const pr1 = r1 * pxPerUnit - gapPx * 0.45;
      if (pr1 <= pr0) continue;

      const h = seededHash(ri * 17.3, si * 31.7);
      const h2 = seededHash(ri * 9.1 + 3.0, si * 13.7 + 7.0);
      // Rich dark twilight basalt/indigo-slate (luminance ~0.13-0.19 so pastel orbs & coils POP!)
      const warmEdge = Math.max(0, (rMid - 72) / (RADIUS - 72)) * 8;
      const red = Math.round(27 + h * 13 + warmEdge * 0.9);
      const grn = Math.round(28 + h * 11 + warmEdge * 0.4);
      const blu = Math.round(42 + h * 15 + (h2 - 0.5) * 6);

      ctx.beginPath();
      ctx.arc(cx, cy, pr1, a0, a1);
      ctx.arc(cx, cy, pr0, a1, a0, true);
      ctx.closePath();
      ctx.fillStyle = `rgb(${red},${grn},${blu})`;
      ctx.fill();

      // Crisp subtle top-edge stone bevel highlight
      ctx.beginPath();
      ctx.arc(cx, cy, pr1 - (mobile ? 0.6 : 1.1), a0 + padAng * 0.25, a1 - padAng * 0.25);
      ctx.strokeStyle = `rgba(${red + 18},${grn + 15},${blu + 20},0.34)`;
      ctx.lineWidth = mobile ? 0.9 : 1.6;
      ctx.stroke();

      // Subtle weathered inner stone tone patch on ~35% of slabs for organic depth
      if (h2 > 0.65) {
        const am = (a0 + a1) * 0.5;
        const rm = (pr0 + pr1) * 0.5;
        ctx.beginPath();
        ctx.arc(cx + Math.cos(am) * rm, cy + Math.sin(am) * rm, (pr1 - pr0) * 0.34, 0, Math.PI * 2);
        ctx.fillStyle = h > 0.5 ? 'rgba(62,48,68,0.16)' : 'rgba(18,22,36,0.22)';
        ctx.fill();
      }
    }
  }

  // 3. Restrained wet-stone twilight sheen puddles (soft atmospheric sky glints, zero harsh noise)
  for (let i = 0; i < 18; i++) {
    const a = i * 2.39996 + 0.4;
    const dist = (26 + ((i * 37) % 76)) * pxPerUnit;
    const px = cx + Math.cos(a) * dist;
    const py = cy + Math.sin(a) * dist;
    const rad = (9 + (i % 4) * 3.5) * pxPerUnit;
    const grad = ctx.createRadialGradient(px, py, rad * 0.08, px, py, rad);
    grad.addColorStop(0.0, i % 2 === 0 ? 'rgba(116, 72, 92, 0.14)' : 'rgba(146, 86, 62, 0.13)');
    grad.addColorStop(0.55, 'rgba(66, 54, 88, 0.07)');
    grad.addColorStop(1.0, 'rgba(30, 32, 48, 0.0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.ellipse(px, py, rad, rad * 0.68, a, 0, Math.PI * 2);
    ctx.fill();
  }

  // 4. Four Cardinal Carved Basalt & Burnished-Bronze Temple Approach Paths (dark & subtle — NO bright yellow grates!)
  const pathHalfW = 2.15 * pxPerUnit;
  const innerStop = (rInner + 0.3) * pxPerUnit;
  const outerStop = (RADIUS - 2.6) * pxPerUnit;
  ctx.save();
  ctx.translate(cx, cy);
  for (let dir = 0; dir < 4; dir++) {
    ctx.save();
    ctx.rotate((dir * Math.PI) / 2);
    // Dark recessed basalt runner
    ctx.fillStyle = '#181926';
    ctx.fillRect(innerStop, -pathHalfW, outerStop - innerStop, pathHalfW * 2);

    // Subtle carved stepping stones with muted tarnished-bronze seam accents
    const stepLen = 2.8 * pxPerUnit;
    for (let x = innerStop + 2; x < outerStop - stepLen; x += stepLen) {
      ctx.fillStyle = '#252637';
      ctx.fillRect(x, -pathHalfW * 0.72, stepLen - (mobile ? 1.5 : 2.6), pathHalfW * 1.44);
      ctx.fillStyle = 'rgba(148, 102, 62, 0.24)';
      ctx.fillRect(x, -pathHalfW * 0.72, stepLen - (mobile ? 1.5 : 2.6), mobile ? 0.8 : 1.4);
    }

    // Fine bronze trim rails along both edges of the approach path
    ctx.fillStyle = 'rgba(138, 98, 60, 0.36)';
    ctx.fillRect(innerStop, -pathHalfW, outerStop - innerStop, mobile ? 1.0 : 1.8);
    ctx.fillRect(innerStop, pathHalfW - (mobile ? 1.0 : 1.8), outerStop - innerStop, mobile ? 1.0 : 1.8);
    ctx.restore();
  }
  ctx.restore();

  // 5. Subtle warm golden-hour lantern glow pools baked around the 8 perimeter stone lantern stations + North Torii!
  for (let i = 0; i < 8; i++) {
    const a = ((i + 0.5) / 8) * Math.PI * 2;
    const lr = (RADIUS - 3.0) * pxPerUnit;
    const lx = cx + Math.cos(a) * lr;
    const ly = cy + Math.sin(a) * lr;
    const glowR = 24 * pxPerUnit;
    const g = ctx.createRadialGradient(lx, ly, 2, lx, ly, glowR);
    g.addColorStop(0.0, 'rgba(235, 134, 58, 0.26)');
    g.addColorStop(0.42, 'rgba(190, 96, 46, 0.11)');
    g.addColorStop(1.0, 'rgba(0, 0, 0, 0.0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(lx, ly, glowR, 0, Math.PI * 2);
    ctx.fill();
  }
  // Warm sunset bounce right in front of the North Hero Torii threshold (-Z -> top of texture)
  {
    const nx = cx;
    const ny = cy - (RADIUS - 2.0) * pxPerUnit;
    const ng = ctx.createRadialGradient(nx, ny, 4, nx, ny, 32 * pxPerUnit);
    ng.addColorStop(0.0, 'rgba(240, 128, 56, 0.30)');
    ng.addColorStop(0.45, 'rgba(186, 84, 42, 0.12)');
    ng.addColorStop(1.0, 'rgba(0, 0, 0, 0.0)');
    ctx.fillStyle = ng;
    ctx.beginPath();
    ctx.arc(nx, ny, 32 * pxPerUnit, 0, Math.PI * 2);
    ctx.fill();
  }

  // 6. Carved dusk-granite perimeter sanctuary curb with subtle muted moss & crimson shrine border ring
  ctx.beginPath();
  ctx.arc(cx, cy, (RADIUS - 1.3) * pxPerUnit, 0, Math.PI * 2);
  ctx.strokeStyle = '#26293b';
  ctx.lineWidth = 3.0 * pxPerUnit;
  ctx.stroke();

  // Gentle organic moss patches tucked ONLY on the outer curb rim
  for (let i = 0; i < 42; i++) {
    const a = (i / 42) * Math.PI * 2 + seededHash(i, 5.2) * 0.08;
    const r = (RADIUS - 1.8) * pxPerUnit;
    ctx.beginPath();
    ctx.arc(cx + Math.cos(a) * r, cy + Math.sin(a) * r, (1.4 + seededHash(i, 9.1) * 1.4) * pxPerUnit, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(42, 74, 52, 0.38)';
    ctx.fill();
  }

  // Crisp subtle warm crimson-gold sanctuary boundary ring
  ctx.beginPath();
  ctx.arc(cx, cy, (RADIUS - 0.5) * pxPerUnit, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(196, 72, 46, 0.55)';
  ctx.lineWidth = mobile ? 1.4 : 2.6;
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = mobile ? 4 : 8;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Pre-Baked Kyoto Mountain Sanctuary Hillside & Outer Walkway Texture (ZERO per-pixel noise!).
 */
function createKyotoHillsideTexture(mobile: boolean): THREE.Texture {
  const size = mobile ? 256 : 512;
  if (typeof document === 'undefined') {
    const tex = new THREE.DataTexture(new Uint8Array([28, 34, 42, 255]), 1, 1, THREE.RGBAFormat);
    tex.needsUpdate = true;
    return tex;
  }
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    const tex = new THREE.DataTexture(new Uint8Array([28, 34, 42, 255]), 1, 1, THREE.RGBAFormat);
    tex.needsUpdate = true;
    return tex;
  }

  const cx = size * 0.5;
  const cy = size * 0.5;
  const R = size * 0.5;

  // Radial twilight forest-moss -> warm sunset-violet valley mist gradient
  const bg = ctx.createRadialGradient(cx, cy, R * 0.18, cx, cy, R);
  bg.addColorStop(0.0, '#182423');
  bg.addColorStop(0.24, '#1b2926');
  bg.addColorStop(0.42, '#222233');
  bg.addColorStop(0.68, '#382238');
  bg.addColorStop(1.0, '#5a2d36');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, size, size);

  // Fallen autumn Momiji leaf beds & moss clearings around the hillside ring (r = 0.22..0.52)
  for (let i = 0; i < 64; i++) {
    const a = i * 2.39996;
    const dist = R * (0.21 + seededHash(i, 2.7) * 0.30);
    const rad = R * (0.04 + seededHash(i, 6.1) * 0.055);
    const px = cx + Math.cos(a) * dist;
    const py = cy + Math.sin(a) * dist;
    const g = ctx.createRadialGradient(px, py, 1, px, py, rad);
    const isAutumn = i % 3 !== 0;
    g.addColorStop(0.0, isAutumn ? 'rgba(138, 48, 34, 0.42)' : 'rgba(34, 62, 46, 0.45)');
    g.addColorStop(1.0, 'rgba(0, 0, 0, 0.0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(px, py, rad, 0, Math.PI * 2);
    ctx.fill();
  }

  // Outer stone sanctuary walkway ring just outside the Koi moat (r = 127..143 out of 680 -> ~0.186..0.211)
  ctx.beginPath();
  ctx.arc(cx, cy, R * 0.198, 0, Math.PI * 2);
  ctx.strokeStyle = '#292a3d';
  ctx.lineWidth = R * 0.024;
  ctx.stroke();

  // Warm golden lantern pools ringing the outer walkway
  for (let i = 0; i < 24; i++) {
    const a = ((i + 0.5) / 24) * Math.PI * 2;
    const lr = R * 0.196;
    const px = cx + Math.cos(a) * lr;
    const py = cy + Math.sin(a) * lr;
    const g = ctx.createRadialGradient(px, py, 0.5, px, py, R * 0.025);
    g.addColorStop(0.0, 'rgba(240, 146, 62, 0.46)');
    g.addColorStop(1.0, 'rgba(0, 0, 0, 0.0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(px, py, R * 0.025, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Crisp Carved Burnished-Bronze & Basalt Sanctuary Medallion Texture (R = 14.8u).
 * Cleanly inset into our dark twilight basalt flagstones (ZERO blurry green smear!).
 */
function createSacredMedallionTexture(mobile: boolean): THREE.Texture {
  const size = mobile ? 512 : 1024;
  if (typeof document === 'undefined') {
    const tex = new THREE.DataTexture(new Uint8Array([72, 58, 46, 255]), 1, 1, THREE.RGBAFormat);
    tex.needsUpdate = true;
    return tex;
  }
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    const tex = new THREE.DataTexture(new Uint8Array([72, 58, 46, 255]), 1, 1, THREE.RGBAFormat);
    tex.needsUpdate = true;
    return tex;
  }

  const cx = size * 0.5;
  const cy = size * 0.5;
  const R = size * 0.488;

  // Seamless dark Kyoto basalt surround matching courtyard flagstones
  ctx.fillStyle = '#1b1d2b';
  ctx.fillRect(0, 0, size, size);

  // Rich carved temple basalt & burnished bronze base gradient (warm dusk bronze, ZERO muddy green!)
  const bg = ctx.createRadialGradient(cx, cy, R * 0.05, cx, cy, R);
  bg.addColorStop(0.0, '#3e3028');
  bg.addColorStop(0.54, '#2b2427');
  bg.addColorStop(0.84, '#211f2c');
  bg.addColorStop(0.95, '#4c3a2b');
  bg.addColorStop(1.0, '#1b1d2b');
  ctx.beginPath();
  ctx.arc(cx, cy, R, 0, Math.PI * 2);
  ctx.fillStyle = bg;
  ctx.fill();

  ctx.save();
  ctx.translate(cx, cy);
  for (const [frac, col, lw] of [
    [0.96, '#12131e', 7],
    [0.92, '#a8804a', 5],
    [0.78, '#171622', 6],
    [0.74, '#8d6a3d', 4],
    [0.64, '#141520', 4],
  ] as const) {
    ctx.beginPath();
    ctx.arc(0, 0, R * frac, 0, Math.PI * 2);
    ctx.strokeStyle = col;
    ctx.lineWidth = mobile ? lw * 0.5 : lw;
    ctx.stroke();
  }

  // 32 carved radial temple compass ticks
  for (let i = 0; i < 32; i++) {
    const a = (i / 32) * Math.PI * 2;
    const major = i % 4 === 0;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * R * 0.78, Math.sin(a) * R * 0.78);
    ctx.lineTo(Math.cos(a) * R * 0.90, Math.sin(a) * R * 0.90);
    ctx.strokeStyle = major ? '#cc9e58' : '#634c35';
    ctx.lineWidth = mobile ? (major ? 4 : 2) : (major ? 7 : 3);
    ctx.stroke();
  }

  // Sculpted 8-petal temple lotus relief
  for (let i = 0; i < 8; i++) {
    ctx.save();
    ctx.rotate((i / 8) * Math.PI * 2);
    ctx.beginPath();
    ctx.moveTo(0, -R * 0.24);
    ctx.quadraticCurveTo(R * 0.13, -R * 0.44, 0, -R * 0.62);
    ctx.quadraticCurveTo(-R * 0.13, -R * 0.44, 0, -R * 0.24);
    ctx.closePath();
    ctx.fillStyle = i % 2 === 0 ? 'rgba(170, 128, 72, 0.28)' : 'rgba(122, 88, 52, 0.20)';
    ctx.fill();
    ctx.strokeStyle = '#19151a';
    ctx.lineWidth = mobile ? 2 : 3.5;
    ctx.stroke();
    ctx.restore();
  }

  // Crisp inlaid bronze Kitsune Crest Relief
  const mr = R * 0.46;
  ctx.fillStyle = '#b98d4c';
  ctx.strokeStyle = '#181416';
  ctx.lineWidth = mobile ? 3 : 5.5;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(-mr * 0.52, -mr * 0.08);
  ctx.lineTo(-mr * 0.14, -mr * 0.34);
  ctx.lineTo(-mr * 0.04, -mr * 0.82);
  ctx.lineTo(mr * 0.15, -mr * 0.40);
  ctx.lineTo(mr * 0.44, -mr * 0.74);
  ctx.lineTo(mr * 0.48, -mr * 0.14);
  ctx.quadraticCurveTo(mr * 0.64, mr * 0.28, mr * 0.20, mr * 0.48);
  ctx.quadraticCurveTo(-mr * 0.16, mr * 0.28, -mr * 0.52, -mr * 0.08);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#1e1718';
  ctx.beginPath();
  ctx.moveTo(-mr * 0.06, -mr * 0.14);
  ctx.lineTo(mr * 0.18, -mr * 0.22);
  ctx.lineTo(mr * 0.08, -mr * 0.06);
  ctx.closePath();
  ctx.fill();

  ctx.beginPath();
  ctx.arc(0, mr * 0.08, mr * 0.76, Math.PI * 0.18, Math.PI * 0.82);
  ctx.strokeStyle = '#c49650';
  ctx.lineWidth = mobile ? 4.5 : 8.5;
  ctx.lineCap = 'round';
  ctx.stroke();

  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = mobile ? 4 : 8;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Harmonizes stylized anime Kyoto canopy clusters (replaces crude N64 stacked cones!).
 * Builds an asymmetrical 5-lobe sculpted foliage cloud cushion with vertex-color top-to-bottom twilight shading.
 */
function buildKyotoCanopyGeometry(): THREE.BufferGeometry {
  const lobes: readonly [number, number, number, number, number, number][] = [
    [0.0, 10.6, 0.0, 5.5, 2.7, 5.2],
    [-3.1, 9.6, 1.3, 4.2, 2.2, 3.9],
    [3.2, 9.8, -1.2, 4.2, 2.3, 4.0],
    [0.5, 12.6, 0.4, 4.0, 2.2, 3.8],
  ];
  const parts: THREE.BufferGeometry[] = [];
  for (let li = 0; li < lobes.length; li++) {
    const [lx, ly, lz, sx, sy, sz] = lobes[li];
    const g = new THREE.SphereGeometry(1, 7, 5);
    const pos = g.attributes.position as THREE.BufferAttribute;
    const colors = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) {
      const vx = pos.getX(i);
      const vy = pos.getY(i);
      const vz = pos.getZ(i);
      // Gentle organic foliage tuft undulation + flat Japanese maple underside
      const wobble = 1.0 + 0.14 * Math.sin(vx * 3.7 + li) * Math.cos(vz * 3.3 - li);
      const flatBot = vy < 0 ? 0.62 : 1.0;
      pos.setXYZ(
        i,
        lx + vx * sx * wobble,
        ly + vy * sy * flatBot * wobble,
        lz + vz * sz * wobble,
      );
      // Rich twilight shadow under canopy -> warm sunlit crown highlight on top
      const topT = THREE.MathUtils.clamp((vy + 0.85) / 1.75, 0, 1);
      const shade = 0.48 + topT * 0.62;
      colors[i * 3] = Math.min(1, shade * (0.96 + topT * 0.14));
      colors[i * 3 + 1] = Math.min(1, shade * (0.86 + topT * 0.14));
      colors[i * 3 + 2] = Math.min(1, shade * (0.94 - topT * 0.06));
    }
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    g.computeVertexNormals();
    const nonIdx = g.index ? g.toNonIndexed() : g;
    if (nonIdx !== g) g.dispose();
    parts.push(nonIdx);
  }
  const merged = mergeGeometries(parts, false)!;
  parts.forEach((p) => p.dispose());
  merged.computeBoundingSphere();
  return merged;
}

/** Sculpted slightly flared Kyoto lantern post + hanging chōchin lantern (with dark lacquer caps & warm paper shade). */
function buildWalkwayChochinGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const addColored = (g: THREE.BufferGeometry, hex: string) => {
    const c = new THREE.Color(hex);
    const nonIdx = g.index ? g.toNonIndexed() : g;
    if (nonIdx !== g) g.dispose();
    const n = nonIdx.attributes.position.count;
    const cols = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      cols[i * 3] = c.r;
      cols[i * 3 + 1] = c.g;
      cols[i * 3 + 2] = c.b;
    }
    nonIdx.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    parts.push(nonIdx);
  };

  // Dark cedar post & horizontal hanger arm
  const post = new THREE.CylinderGeometry(0.14, 0.20, 6.2, 6);
  post.translate(0, 3.1, 0);
  addColored(post, '#241e28');

  const arm = new THREE.BoxGeometry(1.4, 0.18, 0.18);
  arm.translate(0.55, 5.95, 0);
  addColored(arm, '#241e28');

  // Top & bottom black lacquer chōchin caps
  const capTop = new THREE.CylinderGeometry(0.42, 0.48, 0.22, 8);
  capTop.translate(1.05, 5.45, 0);
  addColored(capTop, '#181620');

  const capBot = new THREE.CylinderGeometry(0.44, 0.36, 0.22, 8);
  capBot.translate(1.05, 4.15, 0);
  addColored(capBot, '#181620');

  // Warm vermilion-amber paper lantern cylinder
  const body = new THREE.CylinderGeometry(0.56, 0.56, 1.15, 8);
  body.translate(1.05, 4.80, 0);
  addColored(body, '#ff9848');

  const merged = mergeGeometries(parts, false)!;
  parts.forEach((p) => p.dispose());
  merged.computeBoundingSphere();
  return merged;
}

/** Crisp stylized Tōrō Nagashi floating moat water lantern (wooden tray + warm cream-amber paper cube). */
function buildFloatingWaterLanternGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const addColored = (g: THREE.BufferGeometry, hex: string) => {
    const c = new THREE.Color(hex);
    const nonIdx = g.index ? g.toNonIndexed() : g;
    if (nonIdx !== g) g.dispose();
    const n = nonIdx.attributes.position.count;
    const cols = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      cols[i * 3] = c.r;
      cols[i * 3 + 1] = c.g;
      cols[i * 3 + 2] = c.b;
    }
    nonIdx.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    parts.push(nonIdx);
  };

  // Flat cedar wooden floating raft
  const tray = new THREE.BoxGeometry(1.55, 0.14, 1.55);
  tray.translate(0, 0.07, 0);
  addColored(tray, '#3b2620');

  // Glowing warm paper lantern shade
  const shade = new THREE.BoxGeometry(0.95, 1.10, 0.95);
  shade.translate(0, 0.66, 0);
  addColored(shade, '#ffcf86');

  // Delicate dark cedar top rim cap
  const rim = new THREE.BoxGeometry(1.08, 0.10, 1.08);
  rim.translate(0, 1.24, 0);
  addColored(rim, '#291c1a');

  const merged = mergeGeometries(parts, false)!;
  parts.forEach((p) => p.dispose());
  merged.computeBoundingSphere();
  return merged;
}

function buildTorii(b: WorldBuilder, parent: THREE.Group, scale = 1, glyph = '神') {
  const lacquer = '#be3524';
  const darkRoof = '#1d2132';
  const baseStone = '#232636';
  const gold = '#e8b65c';
  const span = 7.4 * scale;
  const h = 15.0 * scale;
  for (const side of [-1, 1]) {
    b.part(parent, 'cylinder', baseStone, side * span, 1.2 * scale, 0, 1.3 * scale, 2.4 * scale, 1.3 * scale, 'stone');
    b.part(parent, 'cylinder', lacquer, side * span, h * 0.52, 0, 0.88 * scale, h, 0.88 * scale, 'wood');
  }
  b.box(parent, lacquer, 0, h * 0.78, 0, span * 2.55, 1.1 * scale, 1.15 * scale, 'wood');
  b.box(parent, lacquer, 0, h * 0.96, 0, span * 2.95, 1.35 * scale, 1.8 * scale, 'wood');
  b.box(parent, darkRoof, 0, h * 1.03, 0, span * 3.18, 0.85 * scale, 2.4 * scale, 'roof');
  b.box(parent, darkRoof, 0, h * 0.87, 0, 1.3 * scale, 2.4 * scale, 1.3 * scale, 'wood');
  b.box(parent, gold, 0, h * 0.87, 0.72 * scale, 1.7 * scale, 2.1 * scale, 0.2 * scale, 'glow');
  b.sign(parent, glyph, gold, 0, h * 0.87, 0.88 * scale, 1.5 * scale, 1.85 * scale, 'neon', true);
  b.shadow(parent, 0, 0, span * 1.45, 4.0 * scale);
}

function buildLantern(b: WorldBuilder, parent: THREE.Group, scale = 1) {
  b.box(parent, '#323648', 0, 0.6 * scale, 0, 2.2 * scale, 1.2 * scale, 2.2 * scale, 'stone');
  b.part(parent, 'cylinder', '#40455a', 0, 2.5 * scale, 0, 0.6 * scale, 2.9 * scale, 0.6 * scale, 'stone');
  b.box(parent, '#323648', 0, 4.1 * scale, 0, 2.0 * scale, 0.55 * scale, 2.0 * scale, 'stone');
  b.box(parent, '#ffb45c', 0, 5.1 * scale, 0, 1.4 * scale, 1.5 * scale, 1.4 * scale, 'glow');
  const cap = b.part(parent, 'cone', '#232738', 0, 6.5 * scale, 0, 2.3 * scale, 1.5 * scale, 2.3 * scale, 'roof');
  cap.rotation.y = Math.PI / 4;
  b.shadow(parent, 0, 0, 2.1 * scale, 2.1 * scale);
}

/** Atmospheric 5-Story Kyoto Pagoda silhouette with flared slate eaves, vermilion brackets & warm shoji glow! */
function buildDistantPagoda(b: WorldBuilder, parent: THREE.Group, scale = 1) {
  const timber = '#2c2230';
  const accentWood = '#7d2824';
  const roof = '#1c1f33';
  const glow = '#f2a24c';
  const tiers = 5;
  // Stone foundation plinth
  b.box(parent, '#242538', 0, 1.6 * scale, 0, 14.5 * scale, 3.2 * scale, 14.5 * scale, 'stone');
  for (let i = 0; i < tiers; i++) {
    const s = (1 - i * 0.135) * scale;
    const y = (i * 8.0 + 5.6) * scale;
    b.box(parent, timber, 0, y, 0, 10.6 * s, 5.0 * scale, 10.6 * s, 'wood');
    b.box(parent, accentWood, 0, y + 2.3 * scale, 0, 11.4 * s, 0.8 * scale, 11.4 * s, 'wood');
    // Warm recessed shoji temple window bands
    b.box(parent, glow, 0, y - 0.1 * scale, 0, 10.9 * s, 1.8 * scale, 4.8 * s, 'glow');
    b.box(parent, glow, 0, y - 0.1 * scale, 0, 4.8 * s, 1.8 * scale, 10.9 * s, 'glow');
    // Broad flared dark-indigo Kyoto kawara eaves
    b.box(parent, roof, 0, y + 3.0 * scale, 0, 15.8 * s, 0.75 * scale, 15.8 * s, 'roof');
    const eave = b.part(parent, 'cone', roof, 0, y + 4.4 * scale, 0, 12.2 * s, 2.6 * scale, 12.2 * s, 'roof');
    eave.rotation.y = Math.PI / 4;
  }
  // Ornate bronze sōrin spire
  b.part(parent, 'cylinder', '#a47e48', 0, (tiers * 8.0 + 10.2) * scale, 0, 0.45 * scale, 11.5 * scale, 0.45 * scale, 'stone');
}

/** Harmonize cloned v5 North Threshold PBR materials slightly at mount time so zero photoreal seam remains. */
function harmonizeNorthPilotClone(clone: THREE.Object3D) {
  clone.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    o.castShadow = false;
    o.receiveShadow = false;
  });
}

/** Harmonize shrine-v3 architecture materials into deep twilight Kyoto warmth to match North Threshold seamlessly. */
function tintShrineV3Clone(clone: THREE.Object3D) {
  clone.traverse((o) => {
    if (!(o instanceof THREE.Mesh) || Array.isArray(o.material)) return;
    const mat = o.material as THREE.MeshToonMaterial;
    if (mat && 'emissive' in mat && mat.emissive instanceof THREE.Color) {
      const batch = (o.userData.batch as string) || '';
      if (batch === 'Windows') return;
      mat.emissive.set('#2c1c28');
      mat.emissiveIntensity = 0.14;
    }
  });
}

/** Breathtaking Makoto Shinkai / Naruto Kyoto Golden-Hour Sunset Sky Dome (ZERO black void!). */
function shrineSky(b: WorldBuilder) {
  const time = { value: 0 };
  const eclipse = { value: 0 };
  const blackout = { value: 0 };
  const material = b.material(new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    depthTest: false,
    fog: false,
    uniforms: { skyTime: time, uEclipse: eclipse, uBlackout: blackout },
    vertexShader: `varying vec3 direction;void main(){direction=position;vec4 view=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*view;gl_Position.z=gl_Position.w*.9999;}`,
    fragmentShader: `uniform float skyTime; uniform float uEclipse; uniform float uBlackout; varying vec3 direction;
      float hash(vec3 p){return fract(sin(dot(p,vec3(127.1,311.7,74.7)))*43758.5453);}
      float noise(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(mix(hash(i),hash(i+vec3(1,0,0)),f.x),mix(hash(i+vec3(0,1,0)),hash(i+vec3(1,1,0)),f.x),f.y),mix(mix(hash(i+vec3(0,0,1)),hash(i+vec3(1,0,1)),f.x),mix(hash(i+vec3(0,1,1)),hash(i+vec3(1)),f.x),f.y),f.z);}
      void main(){
        vec3 d=normalize(direction);
        float height=max(0.,d.y);
        vec3 sunHorizon = vec3(0.84, 0.34, 0.18);
        vec3 sunMid     = vec3(0.36, 0.15, 0.34);
        vec3 sunZenith  = vec3(0.08, 0.10, 0.25);
        vec3 baseSky = mix(sunHorizon, sunMid, smoothstep(0.0, 0.24, height));
        baseSky = mix(baseSky, sunZenith, smoothstep(0.20, 0.68, height));

        vec3 eclipseHorizon = vec3(0.26, 0.03, 0.03);
        vec3 eclipseZenith  = vec3(0.03, 0.008, 0.025);
        vec3 ecSky = mix(eclipseHorizon, eclipseZenith, smoothstep(0.0, 0.55, height));
        vec3 c = mix(baseSky, ecSky, uEclipse);

        float horizon = exp(-abs(d.y) * 7.2);
        c += mix(vec3(0.42, 0.18, 0.08), vec3(0.36, 0.05, 0.02), uEclipse) * horizon;

        float swirlAng = atan(d.z, d.x) + uEclipse * (3.2 * (1.0 - height) + skyTime * 0.65);
        vec3 cloudPoint = vec3(cos(swirlAng), d.y * 1.45, sin(swirlAng)) * 3.8 + vec3(skyTime * 0.009, 0., skyTime * 0.005);
        float cloud = noise(cloudPoint) * 0.64 + noise(cloudPoint * 2.4) * 0.36;
        float cover = smoothstep(0.38, 0.72, cloud) * smoothstep(-0.02, 0.24, d.y);
        float rimBand = smoothstep(0.40, 0.55, cloud) * (1.0 - smoothstep(0.55, 0.72, cloud)) * smoothstep(0.0, 0.30, d.y);
        vec3 cloudDark = mix(vec3(0.22, 0.13, 0.28), vec3(0.06, 0.01, 0.02), uEclipse);
        vec3 cloudRim  = mix(vec3(1.00, 0.56, 0.28), vec3(0.50, 0.08, 0.03), uEclipse);
        c = mix(c, cloudDark, cover * 0.72);
        c += cloudRim * rimBand * (0.72 + uEclipse * 0.65);

        vec3 moonDir = normalize(vec3(0.32, 0.26, -0.91));
        float moonDist = length(d - moonDir);
        float disc = 1.0 - smoothstep(0.042, 0.052, moonDist);
        float eclipseCore = (1.0 - smoothstep(0.028, 0.038, length(d - normalize(moonDir + vec3(0.008, 0.005, 0.))))) * uEclipse;
        float corona = exp(-moonDist * 8.5) * (1.0 - cover * 0.45);
        c += vec3(1.0, 0.86, 0.54) * max(0., disc - eclipseCore * 0.90) * (1.0 - cover * 0.45)
           + mix(vec3(0.55, 0.26, 0.12), vec3(0.55, 0.08, 0.02), uEclipse) * corona;

        vec3 starGrid = floor(d * 290.);
        float star = step(0.9972, hash(starGrid)) * pow(max(0., 1. - length(fract(d * 290.) - 0.5) * 2.), 5.);
        c += vec3(0.75, 0.80, 0.98) * star * smoothstep(0.22, 0.68, d.y) * (1. - cover * 0.8) * (1.0 - uEclipse * 0.7);

        c = mix(c, vec3(0.008, 0.008, 0.022), uBlackout);
        gl_FragColor = vec4(c, 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }));
  material.userData.worldSky = true;
  const mesh = new THREE.Mesh(b.geo(new THREE.SphereGeometry(1, 24, 12)), material);
  mesh.name = 'shrine-eclipse-sky';
  mesh.frustumCulled = false;
  mesh.renderOrder = -1000;
  const root = new THREE.Group();
  root.name = 'shrine-sky-root';
  root.add(mesh);
  b.group.add(root);
  const worldCamera = new THREE.Vector3(), worldScale = new THREE.Vector3();
  mesh.onBeforeRender = (_renderer, _scene, camera) => {
    camera.getWorldPosition(worldCamera);
    mesh.position.copy(worldCamera);
    root.worldToLocal(mesh.position);
    root.getWorldScale(worldScale);
    mesh.scale.set(10 / worldScale.x, 10 / worldScale.y, 10 / worldScale.z);
    mesh.updateMatrixWorld(true);
  };
  b.moving(root, f => {
    mesh.visible = f.skyVisible !== false;
    time.value = f.reducedMotion ? 0 : f.time;
    const foxUlt = f.ultimate?.kind === 'fox' ? f.ultimate : undefined;
    if (foxUlt && !f.reducedMotion) {
      const t = foxUlt.time;
      const build = THREE.MathUtils.smoothstep(t, 0.0, 1.0) * (1.0 - THREE.MathUtils.smoothstep(t, 4.4, NUKE_DURATION));
      const sil = t >= 3.12 && t < 3.38 ? THREE.MathUtils.smoothstep(t, 3.12, 3.18) * (1.0 - THREE.MathUtils.smoothstep(t, 3.33, 3.38)) : 0;
      eclipse.value = build;
      blackout.value = sil * 0.92;
    } else {
      eclipse.value = 0;
      blackout.value = 0;
    }
  }, true);
}

/**
 * Living Kyoto Courtyard Atmospheric Layer:
 *   A) Swirling 3D Autumn Momiji Maple Leaves (levitating during Fox Ult!)
 *   B) Swimming 3D Koi Fish orbiting gracefully inside moonlit perimeter shrine moat ponds
 *   C) Soft Warm Tungsten Lantern Reflection Pools on perimeter slate
 *   D) Twinkling Golden Spirit Fireflies / Embers drifting gently above courtyard
 */
export function shrineWeather(b: WorldBuilder) {
  const mobile = b.profile === 'mobile';
  const count = b.detail.particles;
  const positions = new Float32Array(count * 3);
  const phases = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    const a = i * 2.39996;
    const r = 12 + (i * 19) % 102;
    positions[i * 3] = Math.cos(a) * r;
    positions[i * 3 + 1] = (i * 0.67) % 20;
    positions[i * 3 + 2] = Math.sin(a) * r;
    phases[i] = i * 0.37;
  }
  const emberGeo = b.geo(new THREE.BufferGeometry());
  emberGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  emberGeo.setAttribute('emberPhase', new THREE.BufferAttribute(phases, 1));
  emberGeo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 10, 0), 115);

  const time = { value: 0 };
  const focus = { value: new THREE.Vector2() };
  const levitate = { value: 0 };
  const emberMat = b.material(new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: { emberTime: time, emberFocus: { value: focus.value }, uLevitate: levitate },
    vertexShader: `uniform float emberTime; uniform vec2 emberFocus; uniform float uLevitate; attribute float emberPhase; varying float vGlow; varying float vPhase;
      void main() {
        vec3 pos = position;
        pos.xz += emberFocus;
        float speed = 1.05 + uLevitate * 5.0 + 0.35 * sin(emberPhase);
        float lift = mod(pos.y + emberTime * speed, 20.0);
        pos.x += sin(emberTime * 0.95 + emberPhase) * (1.8 + uLevitate * 0.8);
        pos.z += cos(emberTime * 0.78 + emberPhase * 1.3) * (1.8 + uLevitate * 0.8);
        pos.y = lift;
        float twinkle = 0.55 + 0.45 * sin(emberTime * 3.8 + emberPhase * 5.0);
        vGlow = sin((lift / 20.0) * 3.14159265) * twinkle;
        vPhase = emberPhase;
        vec4 mv = modelViewMatrix * vec4(pos, 1.0);
        gl_PointSize = clamp((4.2 + 2.4 * sin(emberPhase * 3.0) + uLevitate * 2.4) * (46.0 / max(12.0, -mv.z)), 2.0, 9.0);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `varying float vGlow; varying float vPhase;
      void main() {
        float d = length(gl_PointCoord - vec2(0.5));
        float alpha = (1.0 - smoothstep(0.12, 0.5, d)) * vGlow * 0.72;
        if (alpha < 0.01) discard;
        vec3 col = mix(vec3(1.0, 0.52, 0.22), vec3(1.0, 0.92, 0.52), fract(vPhase * 1.7));
        gl_FragColor = vec4(col, alpha);
      }`,
  }));
  const embers = new THREE.Points(emberGeo, emberMat);
  embers.name = 'ambient-particles';
  embers.frustumCulled = true;
  b.group.add(embers);

  // Rich 3D Drifting Autumn Momiji Maple Leaf Cards
  const leafCount = mobile ? 28 : 64;
  const leafShape = new THREE.Shape();
  leafShape.moveTo(0, 0.48);
  leafShape.lineTo(0.24, 0.15);
  leafShape.lineTo(0.46, 0.07);
  leafShape.lineTo(0.16, -0.14);
  leafShape.lineTo(0.22, -0.42);
  leafShape.lineTo(0, -0.26);
  leafShape.lineTo(-0.22, -0.42);
  leafShape.lineTo(-0.16, -0.14);
  leafShape.lineTo(-0.46, 0.07);
  leafShape.lineTo(-0.24, 0.15);
  leafShape.closePath();
  const leafGeo = b.geo(new THREE.ShapeGeometry(leafShape, 1));
  const leafMat = b.material(new THREE.MeshBasicMaterial({
    color: '#ffffff',
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.85,
    depthWrite: false,
  }));
  const leaves = new THREE.InstancedMesh(leafGeo, leafMat, leafCount);
  leaves.name = 'shrine-drifting-maple-leaves';
  leaves.frustumCulled = true;
  leaves.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 8, 0), RADIUS + 28);
  leaves.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  const leafColors = ['#d83422', '#eb5c22', '#f29e2a', '#b6221c'];
  for (let i = 0; i < leafCount; i++) {
    leaves.setColorAt(i, new THREE.Color(leafColors[i % leafColors.length]));
  }
  b.group.add(leaves);

  // Living 3D Koi Fish swimming gently in the moonlit perimeter shrine moat
  const koiCount = mobile ? 8 : 14;
  const koiGeo = b.geo(new THREE.ConeGeometry(0.42, 2.2, 6));
  koiGeo.rotateX(Math.PI / 2);
  const koiMat = b.material(new THREE.MeshBasicMaterial({ color: '#ffffff' }));
  const koi = new THREE.InstancedMesh(koiGeo, koiMat, koiCount);
  koi.name = 'shrine-moat-koi';
  koi.frustumCulled = true;
  koi.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 0), RADIUS + 12);
  koi.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  const koiPalette = ['#ff5526', '#fff6e8', '#ffb838', '#ff3d22'];
  for (let i = 0; i < koiCount; i++) {
    koi.setColorAt(i, new THREE.Color(koiPalette[i % koiPalette.length]));
  }
  b.group.add(koi);

  const leafDummy = new THREE.Object3D();
  const updateLiving = (t: number, reduced: boolean, blastWave: number, blastX: number, blastZ: number, ultLift: number) => {
    for (let i = 0; i < leafCount; i++) {
      const seed = i * 2.399963;
      const baseR = 20 + ((i * 29) % 94);
      const a = seed + (reduced ? 0 : t * (0.048 + (i % 5) * 0.011));
      let x = Math.cos(a) * baseR + (reduced ? 0 : Math.sin(t * 0.95 + i) * 3.8);
      let z = Math.sin(a) * baseR + (reduced ? 0 : Math.cos(t * 0.78 + i * 1.3) * 3.8);
      const cycle = ((i * 0.27) + (reduced ? 0 : t * (ultLift > 0.05 ? -0.34 : 0.078))) % 1;
      const norm = cycle < 0 ? cycle + 1 : cycle;
      let y = 0.8 + (1.0 - norm) * 14.8 + ultLift * 4.6;
      if (blastWave > 0.01 && !reduced) {
        const dx = x - blastX;
        const dz = z - blastZ;
        const dist = Math.hypot(dx, dz) || 1;
        const push = blastWave * 32.0 * Math.exp(-dist * 0.014);
        x += (dx / dist) * push;
        z += (dz / dist) * push;
        y += blastWave * 7.2;
      }
      leafDummy.position.set(x, y, z);
      leafDummy.rotation.set(
        reduced ? 0.5 : t * (1.25 + (i % 3) * 0.35) + i,
        reduced ? i : t * (0.9 + (i % 4) * 0.25) + i * 0.7,
        reduced ? 0.3 : Math.sin(t * 1.5 + i) * 0.95,
      );
      leafDummy.scale.setScalar(0.82 + (i % 4) * 0.22);
      leafDummy.updateMatrix();
      leaves.setMatrixAt(i, leafDummy.matrix);
    }
    leaves.instanceMatrix.needsUpdate = true;

    for (let i = 0; i < koiCount; i++) {
      const dir = i % 2 === 0 ? 1 : -1;
      const ka = (i / koiCount) * Math.PI * 2 + (reduced ? 0 : t * 0.036 * dir);
      const kr = RADIUS + 4.4 + Math.sin(ka * 6 + i) * 1.2;
      const kx = Math.cos(ka) * kr;
      const kz = Math.sin(ka) * kr;
      const heading = Math.atan2(-Math.sin(ka) * dir, Math.cos(ka) * dir);
      const wiggle = reduced ? 0 : Math.sin(t * 7.5 + i * 1.9) * 0.16;
      leafDummy.position.set(kx, -0.58, kz);
      leafDummy.rotation.set(0, Math.PI * 0.5 - heading + wiggle, 0);
      leafDummy.scale.set(0.95 + (i % 3) * 0.18, 0.75, 1.15 + (i % 2) * 0.2);
      leafDummy.updateMatrix();
      koi.setMatrixAt(i, leafDummy.matrix);
    }
    koi.instanceMatrix.needsUpdate = true;
  };
  updateLiving(0, true, 0, 0, 0, 0);

  // Restrained Warm Tungsten Lantern Reflection Pools on perimeter slate
  const shape = b.geo(new THREE.CircleGeometry(1, mobile ? 12 : 16));
  const poolOpacity = { value: 0.20 };
  const sheen = b.material(new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: { opacity: poolOpacity, ...rubberUniforms(b.cartoon) },
    vertexShader: RUBBER_GLSL + `varying vec2 point; varying vec3 glowColor; void main(){point=position.xy;glowColor=instanceColor;vec4 p=modelMatrix*instanceMatrix*vec4(position,1.);p.y+=rubberHeight(p.xyz);gl_Position=projectionMatrix*viewMatrix*p;}`,
    fragmentShader: `uniform float opacity;varying vec2 point;varying vec3 glowColor;void main(){float edge=1.-smoothstep(.08,1.,length(point));gl_FragColor=vec4(glowColor,opacity*edge*edge);}`,
  }));
  const poolCount = 12;
  const pools = new THREE.InstancedMesh(shape, sheen, poolCount);
  pools.name = 'shrine-lantern-reflections';
  pools.frustumCulled = true;
  const dummy = new THREE.Object3D();
  for (let i = 0; i < 8; i++) {
    const a = ((i + 0.5) / 8) * Math.PI * 2;
    const r = RADIUS - 7;
    dummy.position.set(Math.cos(a) * r, -0.44, Math.sin(a) * r);
    dummy.rotation.set(-Math.PI / 2, 0, a);
    dummy.scale.set(15, 15, 1);
    dummy.updateMatrix();
    pools.setMatrixAt(i, dummy.matrix);
    pools.setColorAt(i, new THREE.Color('#ff9a3c'));
  }
  for (let i = 0; i < 4; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 2;
    const r = RADIUS - 10;
    dummy.position.set(Math.cos(a) * r, -0.44, Math.sin(a) * r);
    dummy.rotation.set(-Math.PI / 2, 0, a);
    dummy.scale.set(i === 0 ? 20 : 12, i === 0 ? 14 : 12, 1);
    dummy.updateMatrix();
    pools.setMatrixAt(8 + i, dummy.matrix);
    pools.setColorAt(8 + i, new THREE.Color(i === 0 ? '#ff8a3a' : '#f0a050'));
  }
  pools.computeBoundingSphere();
  b.group.add(pools);

  return (f: EnvironmentFrame) => {
    const t = f.reducedMotion ? 0 : f.time;
    const fx = f.mode === 'menu' ? 0 : f.focus.x;
    const fz = f.mode === 'menu' ? 0 : f.focus.z;
    time.value = t;
    focus.value.set(fx, fz);
    emberGeo.boundingSphere!.center.set(fx, 10, fz);
    embers.visible = !f.reducedMotion;

    const foxUlt = f.ultimate?.kind === 'fox' ? f.ultimate : undefined;
    let ultLift = 0;
    let blastWave = 0;
    let bx = 0;
    let bz = 0;
    if (foxUlt && !f.reducedMotion) {
      const ut = foxUlt.time;
      ultLift = ut < 3.15 ? THREE.MathUtils.smoothstep(ut, 0.0, 0.9) : 0;
      if (ut >= 3.12 && ut < 3.38) {
        poolOpacity.value = 0.04;
      } else if (ut >= NUKE_BLAST) {
        const age = ut - NUKE_BLAST;
        blastWave = Math.max(0, 1.0 - age / 1.8);
        poolOpacity.value = 0.20 + blastWave * 0.42;
        bx = foxUlt.impact.x;
        bz = foxUlt.impact.z;
      } else {
        poolOpacity.value = 0.20 + Math.sin(t * 24) * 0.04;
      }
    } else {
      poolOpacity.value = 0.20;
    }
    levitate.value = ultLift;
    updateLiving(t, f.reducedMotion, blastWave, bx, bz, ultLift);
  };
}

/** Build a smooth multi-harmonic atmospheric Kyoto mountain ridge cylinder (NO crude jagged triangles!). */
function createMountainRidge(
  b: WorldBuilder,
  name: string,
  radius: number,
  height: number,
  seed: number,
  baseHex: string,
  peakHex: string,
  rimStrength: number,
  mobile: boolean,
) {
  const segs = mobile ? 56 : 96;
  const geo = b.geo(new THREE.CylinderGeometry(radius, radius + 18, height, segs, 4, true));
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const ang = Math.atan2(z, x);
    const topFrac = Math.max(0, (y + height * 0.5) / height);
    // Smooth organic layered Japanese mountain undulations (gentle broad peaks, zero sawtooth zigzags)
    const ridge =
      Math.sin(ang * 3.0 + seed) * (height * 0.24)
      + Math.cos(ang * 7.0 - seed * 1.4) * (height * 0.13)
      + Math.sin(ang * 13.0 + seed * 2.1) * (height * 0.055)
      + Math.cos(ang * 5.0 + seed * 0.7) * (height * 0.09);
    const smoothProfile = Math.pow(topFrac, 0.92);
    pos.setY(i, -8 + smoothProfile * (height * 0.72 + ridge));
  }
  geo.computeVertexNormals();
  const baseC = new THREE.Color(baseHex);
  const peakC = new THREE.Color(peakHex);
  const mat = b.material(new THREE.ShaderMaterial({
    side: THREE.BackSide,
    transparent: true,
    depthWrite: false,
    fog: false,
    uniforms: {
      uBase: { value: baseC },
      uPeak: { value: peakC },
      uRimStrength: { value: rimStrength },
    },
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vWorld;
      void main() {
        vUv = uv;
        vec4 lp = vec4(position, 1.0);
        #ifdef USE_INSTANCING
          lp = instanceMatrix * lp;
        #endif
        vec4 wp = modelMatrix * lp;
        vWorld = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform vec3 uBase;
      uniform vec3 uPeak;
      uniform float uRimStrength;
      varying vec2 vUv;
      varying vec3 vWorld;
      void main() {
        float h = clamp(vUv.y, 0.0, 1.0);
        float a = atan(vWorld.z, vWorld.x);
        float sunSide = 0.5 + 0.5 * cos(a + 1.15);
        vec3 baseMist = mix(uBase, vec3(0.62, 0.30, 0.24), sunSide * 0.42);
        vec3 peakCol  = mix(uPeak, vec3(0.30, 0.18, 0.28), sunSide * 0.40);
        vec3 col = mix(baseMist, peakCol, smoothstep(0.06, 0.84, h));
        float rim = smoothstep(0.86, 0.99, h);
        col += vec3(0.95, 0.48, 0.22) * rim * uRimStrength * (0.45 + 0.55 * sunSide);
        float alpha = smoothstep(0.0, 0.10, h) * (1.0 - smoothstep(0.985, 1.0, h));
        gl_FragColor = vec4(col, alpha * 0.94);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  }));
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = name;
  b.group.add(mesh);
  return mesh;
}

export function shrine(b: WorldBuilder) {
  const mobile = b.profile === 'mobile';

  // 1. Pre-Baked Kyoto Mountain Sanctuary Grounds (R = 126..680 — ZERO per-pixel noise, ZERO void!)
  const hillTex = b.texture(createKyotoHillsideTexture(mobile));
  const hillMat = b.material(new THREE.MeshBasicMaterial({ color: '#ffffff', map: hillTex }));
  const outsideGeo = b.geo(new THREE.RingGeometry(RADIUS + 11.2, 680, mobile ? 48 : 72));
  // Planar top-down UVs spanning [-680..680] -> [0..1] so walkway & moss align radially!
  {
    const p = outsideGeo.attributes.position as THREE.BufferAttribute;
    const uv = outsideGeo.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) {
      uv.setXY(i, 0.5 + p.getX(i) / (680 * 2), 0.5 - p.getY(i) / (680 * 2));
    }
    uv.needsUpdate = true;
  }
  const outsideRing = new THREE.Mesh(outsideGeo, hillMat);
  outsideRing.name = 'shrine-kyoto-hillside';
  outsideRing.rotation.x = -Math.PI / 2;
  outsideRing.position.y = -0.74;
  b.group.add(outsideRing);

  // 1b. Two Layered Atmospheric Kyoto Sunset Mountain Ridges (1 ridge on mobile to stay under 80 draws with v5 pilot!)
  if (!mobile) {
    createMountainRidge(b, 'shrine-kyoto-mountains-mid', 278, 72, 0.6, '#362135', '#1b162d', 0.35, mobile);
  }
  createMountainRidge(b, 'shrine-kyoto-mountains', 370, 112, 2.3, '#462638', '#151329', 0.68, mobile);

  // 1c. Tranquil Twilight Koi Moat Water (lightweight subtle shimmer — no harsh grey-blue stripes!)
  const moatTime = { value: 0 };
  const moatMat = b.material(new THREE.ShaderMaterial({
    uniforms: { uTime: moatTime },
    vertexShader: `
      varying vec2 vW;
      void main() {
        vec4 lp = vec4(position, 1.0);
        #ifdef USE_INSTANCING
          lp = instanceMatrix * lp;
        #endif
        vec4 wp = modelMatrix * lp;
        vW = wp.xz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `uniform float uTime; varying vec2 vW;
      void main() {
        float r = length(vW);
        float a = atan(vW.y, vW.x);
        float w1 = sin(r * 1.15 - uTime * 1.4 + sin(a * 9.0) * 1.1);
        float w2 = cos(r * 0.65 + uTime * 0.9 - a * 14.0);
        float rip = (w1 * 0.6 + w2 * 0.4) * 0.5 + 0.5;
        float glint = pow(rip, 4.5) * 0.28;
        vec3 deep = vec3(0.048, 0.082, 0.145);
        vec3 duskRefl = vec3(0.32, 0.18, 0.26);
        vec3 amberGlint = vec3(0.86, 0.46, 0.20);
        vec3 col = mix(deep, duskRefl, rip * 0.32);
        col += amberGlint * glint;
        // Soft warm bank reflection near outer stone wall
        col += vec3(0.38, 0.18, 0.09) * smoothstep(120.5, 126.8, r) * 0.36;
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }));
  const moatMesh = new THREE.Mesh(b.geo(new THREE.RingGeometry(RADIUS + 0.1, RADIUS + 12.0, mobile ? 48 : 72)), moatMat);
  moatMesh.name = 'shrine-koi-moat';
  moatMesh.rotation.x = -Math.PI / 2;
  moatMesh.position.y = -0.64;
  b.group.add(moatMesh);

  // 2. FAST Pre-Baked High-Res Kyoto Dusk-Basalt Courtyard Floor (1 texture fetch/pixel — crushes GPU bottleneck!)
  const flagstoneTex = b.texture(createKyotoFlagstoneTexture(mobile));
  const floorMat = b.material(new THREE.MeshBasicMaterial({ color: '#ffffff', map: flagstoneTex }));
  attachRubberStreet(floorMat, b.cartoon);
  const floorGrp = new THREE.Group();
  floorGrp.name = 'shrine-kyoto-courtyard-floor-group';
  const floorGeo = b.geo(rubberDisk(RADIUS + 0.5, mobile));
  const floorMesh = new THREE.Mesh(floorGeo, floorMat);
  floorMesh.name = 'shrine-kyoto-courtyard-floor';
  floorMesh.rotation.x = -Math.PI / 2;
  floorMesh.position.y = -0.49;
  floorGrp.add(floorMesh);
  b.group.add(floorGrp);

  const floorBaseColor = new THREE.Color('#ffffff');
  const floorFlashColor = new THREE.Color('#ffcca0');
  b.moving(floorGrp, f => {
    const t = f.reducedMotion ? 0 : f.time;
    moatTime.value = t;
    const ut = f.ultimate?.time ?? 0;
    const flash = f.ultimate && !f.reducedMotion && ut >= NUKE_BLAST
      ? Math.max(0, 1 - (ut - NUKE_BLAST) / 1.4)
      : 0;
    floorMat.color.copy(floorBaseColor).lerp(floorFlashColor, flash * 0.36);
  });

  // 3. Dedicated Sharp 3D Inset Bronze Kitsune-Lotus Sanctuary Medallion (R = 14.8u)
  const medTex = b.texture(createSacredMedallionTexture(mobile));
  const medMat = b.material(new THREE.MeshBasicMaterial({ color: '#ffffff', map: medTex }));
  const medMesh = new THREE.Mesh(b.geo(new THREE.CircleGeometry(14.8, mobile ? 36 : 56)), medMat);
  medMesh.name = 'shrine-central-medallion';
  medMesh.rotation.x = -Math.PI / 2;
  medMesh.position.y = -0.475;
  b.group.add(medMesh);

  const bronzeRimMat = b.material(new THREE.MeshToonMaterial({ color: '#9c7642' }));
  const rimSegs = mobile ? 32 : 52;
  const rOuter = new THREE.TorusGeometry(14.85, 0.20, 6, rimSegs);
  const rInner = new THREE.TorusGeometry(11.2, 0.13, 6, rimSegs);
  const mergedRims = mergeGeometries([rOuter, rInner], false)!;
  rOuter.dispose();
  rInner.dispose();
  const bronzeRim = new THREE.Mesh(b.geo(mergedRims), bronzeRimMat);
  bronzeRim.rotation.x = -Math.PI / 2;
  bronzeRim.position.y = -0.46;
  b.group.add(bronzeRim);

  // 4. Perimeter Evening Mist Ring strictly outside R = 115
  const mistMat = b.material(new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {},
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        vec4 lp = vec4(position, 1.0);
        #ifdef USE_INSTANCING
          lp = instanceMatrix * lp;
        #endif
        gl_Position = projectionMatrix * modelViewMatrix * lp;
      }
    `,
    fragmentShader: `varying vec2 vUv;
      void main() {
        vec2 p = vUv * 2.0 - 1.0;
        float r = length(p);
        float band = smoothstep(0.62, 0.78, r) * smoothstep(1.0, 0.80, r);
        float wisp = 0.65 + 0.35 * sin(atan(p.y, p.x) * 7.0 + r * 10.0);
        gl_FragColor = vec4(0.32, 0.24, 0.38, band * wisp * 0.22);
      }`,
  }));
  const mistMesh = new THREE.Mesh(b.geo(new THREE.PlaneGeometry((RADIUS + 64) * 2, (RADIUS + 64) * 2)), mistMat);
  mistMesh.name = 'shrine-perimeter-mist';
  mistMesh.rotation.x = -Math.PI / 2;
  mistMesh.position.y = 0.65;
  b.group.add(mistMesh);

  // 5. Subtle Golden-Twilight Sunbeams descending near North Torii & Haiden
  if (!mobile) {
    const beamMat = b.material(new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      uniforms: {},
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          vec4 lp = vec4(position, 1.0);
          #ifdef USE_INSTANCING
            lp = instanceMatrix * lp;
          #endif
          gl_Position = projectionMatrix * modelViewMatrix * lp;
        }
      `,
      fragmentShader: `varying vec2 vUv;
        void main() {
          float hFade = smoothstep(0.0, 0.35, vUv.y) * smoothstep(1.0, 0.45, vUv.y);
          float sFade = sin(vUv.x * 3.14159265);
          gl_FragColor = vec4(0.92, 0.64, 0.44, hFade * sFade * sFade * 0.065);
        }`,
    }));
    const beamGeo = b.geo(new THREE.CylinderGeometry(3.8, 12.5, 52, 12, 1, true));
    for (const [bx, bz, tilt] of [[0, -(RADIUS + 18), 0.26], [88, -88, 0.24], [-86, -86, 0.28]] as const) {
      const bm = new THREE.Mesh(beamGeo, beamMat);
      bm.position.set(bx, 24, bz);
      bm.rotation.set(tilt, 0, -0.18);
      bm.name = 'shrine-moonbeam';
      b.group.add(bm);
    }
  }

  // Spatial 90-degree quadrant clusters for frustum culling
  const quadrantFor = (angle: number) => {
    const norm = ((angle % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
    return Math.floor((norm / (Math.PI * 2)) * 4) % 4;
  };
  const clusters = Array.from({ length: 4 }, (_, i) => {
    const g = new THREE.Group();
    g.name = `shrine-quadrant-${i}`;
    return b.cluster(g);
  });

  // Load Modular Blender 5.2 Crimson Torii Courtyard v3 Kit
  const toriiProto = pilotAssets.shrinePart(b.profile, 'Shrine_Torii');
  const haidenProto = pilotAssets.shrinePart(b.profile, 'Shrine_Haiden');
  const chozuyaProto = pilotAssets.shrinePart(b.profile, 'Shrine_Chozuya');
  const lanternProto = pilotAssets.shrinePart(b.profile, 'Shrine_Lantern');
  const wallProto = pilotAssets.shrinePart(b.profile, 'Shrine_Wall');
  const mapleProto = pilotAssets.shrinePart(b.profile, 'Shrine_Maple');

  // A. HERO NORTH MYOJIN TORII GATE + HARMONIZED & OPTIMIZED V5 NORTH THRESHOLD (ZERO PointLight overhead!)
  {
    const g = b.landmark('shrine-torii-0', 0, -(RADIUS + 19), 0);
    clusters[quadrantFor(-Math.PI / 2)].add(g);
    const v5Torii = pilotV5Assets.shrinePart('Pilot_ToriiGate');
    const v5Stone = pilotV5Assets.shrinePart('Pilot_FlagstoneStonework');
    const v5Maple = pilotV5Assets.shrinePart('Pilot_JapaneseMaple');
    const v5Lantern = pilotV5Assets.shrinePart('Pilot_StoneLantern');
    const v5Shrine = pilotV5Assets.shrinePart('Pilot_ShrineSection');
    if (v5Torii && v5Stone && v5Maple && v5Lantern && v5Shrine) {
      g.userData.pilotBuilding = 'shrine-v5-hybrid-pbr';
      const S = 2.15;

      const stoneInst = v5Stone.clone(true);
      stoneInst.scale.setScalar(S);
      stoneInst.position.set(0, -0.52, -3.5);
      harmonizeNorthPilotClone(stoneInst);
      g.add(stoneInst);

      const toriiInst = v5Torii.clone(true);
      toriiInst.scale.setScalar(S * 1.08);
      toriiInst.position.set(0, 0.25, -4.5);
      harmonizeNorthPilotClone(toriiInst);
      g.add(toriiInst);

      const shrineInst = v5Shrine.clone(true);
      shrineInst.scale.setScalar(S * 1.12);
      shrineInst.position.set(11.2, -0.48, -14.5);
      shrineInst.rotation.y = -0.34;
      harmonizeNorthPilotClone(shrineInst);
      g.add(shrineInst);

      const mapleLeft = v5Maple.clone(true);
      mapleLeft.scale.setScalar(S * 1.18);
      mapleLeft.position.set(-12.4, -0.20, -5.8);
      mapleLeft.rotation.y = 0.42;
      harmonizeNorthPilotClone(mapleLeft);
      g.add(mapleLeft);

      for (const [lx, lz, rot] of [[-7.6, 3.6, 0.25], [7.6, 3.6, -0.25]] as const) {
        const lanInst = v5Lantern.clone(true);
        lanInst.scale.setScalar(S);
        lanInst.position.set(lx, 0.24, lz);
        lanInst.rotation.y = rot;
        harmonizeNorthPilotClone(lanInst);
        g.add(lanInst);
      }

      // Dynamic desktop PointLight removed: warm dusk self-bounce is baked into the harmonized GLB + courtyard floor!
      b.shadow(g, 0, -4.5, 16, 11);
    } else if (toriiProto) {
      g.userData.pilotBuilding = 'shrine-v3';
      const inst = b.imported(toriiProto, g);
      inst.scale.setScalar(1.42);
      tintShrineV3Clone(inst);
      b.shadow(g, 0, 0, 14, 5.5);
    } else {
      buildTorii(b, g, 1.25, TORII_GLYPHS[0]);
    }
  }
  for (let i = 1; i < 4; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 2;
    const r = RADIUS + 19;
    const g = b.landmark(`shrine-torii-${i}`, Math.cos(a) * r, Math.sin(a) * r, Math.atan2(-Math.cos(a), -Math.sin(a)));
    clusters[quadrantFor(a)].add(g);
    if (toriiProto) {
      g.userData.pilotBuilding = 'shrine-v3';
      const inst = b.imported(toriiProto, g);
      inst.scale.setScalar(1.18);
      tintShrineV3Clone(inst);
      b.shadow(g, 0, 0, 12, 4.5);
    } else {
      buildTorii(b, g, 1.05, TORII_GLYPHS[i]);
    }
  }

  // B. NORTHEAST HAIDEN WORSHIP HALL
  if (haidenProto) {
    const a = -Math.PI / 4;
    const r = RADIUS + 36;
    const haiden = b.landmark('shrine-haiden-main', Math.cos(a) * r, Math.sin(a) * r, Math.atan2(-Math.cos(a), -Math.sin(a)));
    haiden.userData.pilotBuilding = 'shrine-v3';
    clusters[quadrantFor(a)].add(haiden);
    const inst = b.imported(haidenProto, haiden);
    inst.scale.setScalar(1.26);
    tintShrineV3Clone(inst);
    b.shadow(haiden, 0, 0, 18, 12);
  }

  // C. NORTHWEST CHOZUYA WATER PAVILION
  if (chozuyaProto) {
    const a = -Math.PI * 0.75;
    const r = RADIUS + 25;
    const chozuya = b.landmark('shrine-chozuya-nw', Math.cos(a) * r, Math.sin(a) * r, Math.atan2(-Math.cos(a), -Math.sin(a)));
    chozuya.userData.pilotBuilding = 'shrine-v3';
    clusters[quadrantFor(a)].add(chozuya);
    const inst = b.imported(chozuyaProto, chozuya);
    inst.scale.setScalar(1.28);
    tintShrineV3Clone(inst);
    b.shadow(chozuya, 0, 0, 7, 6);
  }

  // D. 8 CARVED GRANITE ISHI-DORO STONE LANTERNS
  for (let i = 0; i < 8; i++) {
    const a = ((i + 0.5) / 8) * Math.PI * 2;
    const r = RADIUS + 12.5;
    const g = b.landmark(`shrine-lantern-${i}`, Math.cos(a) * r, Math.sin(a) * r, -a);
    clusters[quadrantFor(a)].add(g);
    if (lanternProto) {
      const inst = b.imported(lanternProto, g);
      inst.scale.setScalar(1.30);
      tintShrineV3Clone(inst);
      b.shadow(g, 0, 0, 2.4, 2.4);
    } else {
      buildLantern(b, g, 1.1);
    }
  }

  // E. MOSSY ISHIGAKI STACKED STONE RETAINING WALLS
  if (wallProto) {
    const wallCount = mobile ? 12 : 16;
    for (let i = 0; i < wallCount; i++) {
      const a = ((i + 0.5) / wallCount) * Math.PI * 2;
      if (Math.abs(Math.sin(a * 2)) < 0.22) continue;
      const r = RADIUS + 22.5;
      const g = b.landmark(`shrine-wall-${i}`, Math.cos(a) * r, Math.sin(a) * r, Math.atan2(-Math.cos(a), -Math.sin(a)));
      clusters[quadrantFor(a)].add(g);
      const inst = b.imported(wallProto, g);
      inst.scale.set(1.15, 1.15, 1.05);
      tintShrineV3Clone(inst);
    }
  }

  // F. SCULPTED AUTUMN MOMIJI JAPANESE MAPLES
  const groveCount = mobile ? 8 : 12;
  for (let i = 0; i < groveCount; i++) {
    const a = (i / groveCount) * Math.PI * 2 + 0.24;
    const r = RADIUS + (mapleProto ? 31 + (i % 2) * 5 : 32 + (i % 3) * 10);
    const g = b.landmark(`shrine-maple-${i}`, Math.cos(a) * r, Math.sin(a) * r, a + i * 0.9);
    clusters[quadrantFor(a)].add(g);
    if (mapleProto) {
      const inst = b.imported(mapleProto, g);
      const s = 1.22 + (i % 3) * 0.16;
      inst.scale.setScalar(s);
      tintShrineV3Clone(inst);
      b.shadow(g, 0, 0, 6 * s, 6 * s);
    } else {
      const s = 1.5 + (i % 3) * 0.4;
      b.part(g, 'cylinder', '#332424', 0, 5.2 * s, 0, 0.65 * s, 10.5 * s, 0.65 * s, 'wood');
      b.part(g, 'ball', '#be2e24', 0, 10.5 * s, 0, 4.4 * s, 2.2 * s, 4.2 * s, 'foliage');
      b.part(g, 'ball', '#df5a24', 1.4 * s, 12.2 * s, -0.8 * s, 3.2 * s, 1.7 * s, 3.0 * s, 'foliage');
      b.shadow(g, 0, 0, 5 * s, 5 * s);
    }
  }

  // G. LUSH 360-DEGREE STYLIZED KYOTO MOMIJI & CEDAR CLOUD-CANOPY FOREST RING (ZERO N64 stacked cones!)
  const forestCount = mobile ? 22 : 40;
  const trunkGeo = b.geo(new THREE.CylinderGeometry(0.45, 0.88, 10.8, 6));
  trunkGeo.translate(0, 5.4, 0);
  const canopyGeo = b.geo(buildKyotoCanopyGeometry());
  const forestTrunkMat = b.material(new THREE.MeshToonMaterial({ color: '#342324' }));
  const forestCanopyMat = b.material(new THREE.MeshToonMaterial({ color: '#ffffff', vertexColors: true }));
  const forestTrunks = new THREE.InstancedMesh(trunkGeo, forestTrunkMat, forestCount);
  const forestCanopies = new THREE.InstancedMesh(canopyGeo, forestCanopyMat, forestCount);
  forestTrunks.name = 'shrine-forest-trunks';
  forestCanopies.name = 'shrine-forest-canopies';
  forestTrunks.frustumCulled = forestCanopies.frustumCulled = true;
  forestTrunks.boundingSphere = forestCanopies.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 12, 0), RADIUS + 135);
  const fDummy = new THREE.Object3D();
  const autumnColors = ['#c43026', '#df5b26', '#e68c2e', '#1e3e34', '#a82628', '#2a4c3e', '#d64830'];
  for (let i = 0; i < forestCount; i++) {
    const a = (i / forestCount) * Math.PI * 2 + (i % 2) * 0.04;
    const nearCardinal = Math.abs(Math.sin(a * 2)) < 0.16;
    const r = RADIUS + (nearCardinal ? 54 : 38) + (i % 4) * 16 + ((i * 7) % 13);
    const s = 1.15 + (i % 4) * 0.34;
    fDummy.position.set(Math.cos(a) * r, -0.7, Math.sin(a) * r);
    fDummy.rotation.set(0, a * 2.1 + i, 0);
    fDummy.scale.set(s, s * (0.94 + (i % 3) * 0.18), s);
    fDummy.updateMatrix();
    forestTrunks.setMatrixAt(i, fDummy.matrix);
    forestCanopies.setMatrixAt(i, fDummy.matrix);
    forestCanopies.setColorAt(i, new THREE.Color(autumnColors[i % autumnColors.length]));
  }
  b.group.add(forestTrunks, forestCanopies);

  // G2. Mounted Walkway Chōchin Lantern Posts + Floating Tōrō Nagashi Water Lanterns (replaces floating orange ovals!)
  const chochinCount = mobile ? 14 : 20;
  const chochinGeo = b.geo(buildWalkwayChochinGeometry());
  const chochinMat = b.material(new THREE.MeshBasicMaterial({ color: '#ffffff', vertexColors: true }));
  const chochins = new THREE.InstancedMesh(chochinGeo, chochinMat, chochinCount);
  chochins.name = 'shrine-festival-lanterns';
  chochins.frustumCulled = true;
  chochins.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 5, 0), RADIUS + 32);
  for (let i = 0; i < chochinCount; i++) {
    const a = ((i + 0.5) / chochinCount) * Math.PI * 2;
    const r = RADIUS + 16.5;
    fDummy.position.set(Math.cos(a) * r, -0.68, Math.sin(a) * r);
    fDummy.rotation.set(0, -a + Math.PI, 0);
    fDummy.scale.setScalar(1.0);
    fDummy.updateMatrix();
    chochins.setMatrixAt(i, fDummy.matrix);
  }
  b.group.add(chochins);

  const waterLanternCount = mobile ? 10 : 16;
  const waterLanternGeo = b.geo(buildFloatingWaterLanternGeometry());
  const waterLanterns = new THREE.InstancedMesh(waterLanternGeo, chochinMat, waterLanternCount);
  waterLanterns.name = 'shrine-moat-water-lanterns';
  waterLanterns.frustumCulled = true;
  waterLanterns.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 0), RADIUS + 14);
  for (let i = 0; i < waterLanternCount; i++) {
    const a = (i / waterLanternCount) * Math.PI * 2 + 0.19;
    const r = RADIUS + 5.8 + (i % 3) * 1.6;
    fDummy.position.set(Math.cos(a) * r, -0.64, Math.sin(a) * r);
    fDummy.rotation.set(0, a + i * 0.7, 0);
    fDummy.scale.setScalar(0.95);
    fDummy.updateMatrix();
    waterLanterns.setMatrixAt(i, fDummy.matrix);
  }
  b.group.add(waterLanterns);

  // H. DISTANT ILLUMINATED 5-STORY KYOTO PAGODAS rising majestically above the autumn forest hills!
  const pagodaAngles = mobile
    ? [-Math.PI * 0.62, -Math.PI * 0.34, Math.PI * 0.25]
    : [-Math.PI * 0.64, -Math.PI * 0.34, -Math.PI * 0.12, Math.PI * 0.22, Math.PI * 0.56, Math.PI * 0.82];
  for (let i = 0; i < pagodaAngles.length; i++) {
    const a = pagodaAngles[i];
    const r = RADIUS + 86 + (i % 2) * 24;
    const pGroup = b.landmark(`shrine-pagoda-${i}`, Math.cos(a) * r, Math.sin(a) * r, -a);
    clusters[quadrantFor(a)].add(pGroup);
    buildDistantPagoda(b, pGroup, 1.05 + (i % 2) * 0.28);
  }

  // I. Drifting Twilight Spirit Lanterns orbiting high outside the wall (6 mobile / 12 desktop)
  const spiritCount = mobile ? 6 : 12;
  b.backgroundActors += spiritCount;
  const spiritRoot = new THREE.Group();
  spiritRoot.name = 'shrine-spirit-lanterns';
  const lanternMesh = new THREE.InstancedMesh(
    b.geo(new THREE.OctahedronGeometry(0.88, 0)),
    b.material(new THREE.MeshBasicMaterial({ color: '#ffd27a' })),
    spiritCount,
  );
  lanternMesh.name = 'shrine-floating-lanterns';
  lanternMesh.frustumCulled = true;
  lanternMesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 12, 0), RADIUS + 55);
  lanternMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  spiritRoot.add(lanternMesh);
  b.group.add(spiritRoot);

  const dummy = new THREE.Object3D();
  const updateLanterns = (time: number, reduced: boolean) => {
    const t = reduced ? 0 : time;
    for (let i = 0; i < spiritCount; i++) {
      const a = (i / spiritCount) * Math.PI * 2 + t * 0.06 * (i % 2 ? 1 : -1);
      const r = RADIUS + 32 + (i % 3) * 8;
      const y = 11 + (i % 4) * 3.2 + (reduced ? 0 : Math.sin(t * 1.2 + i) * 1.1);
      dummy.position.set(Math.cos(a) * r, y, Math.sin(a) * r);
      dummy.rotation.set(0, a + t * 0.35, 0);
      dummy.scale.set(0.95, 1.4, 0.95);
      dummy.updateMatrix();
      lanternMesh.setMatrixAt(i, dummy.matrix);
    }
    lanternMesh.instanceMatrix.needsUpdate = true;
  };
  updateLanterns(0, true);
  b.moving(spiritRoot, f => updateLanterns(f.time, f.reducedMotion));

  shrineSky(b);
}
