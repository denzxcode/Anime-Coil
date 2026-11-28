import * as THREE from 'three';
import { WorldBuilder } from './builder';
import { RADIUS, NUKE_BLAST, NUKE_DURATION } from '../simulation';
import type { EnvironmentFrame } from './types';
import { RUBBER_GLSL, rubberUniforms } from './rubber-street';
import { pilotAssets } from '../pilot-assets';

const TORII_GLYPHS = ['神', '火', '星', '風', '空', '月', '龍', '狐'] as const;

/**
 * Generates the authored Wet Kyoto Slate Courtyard Floor texture matched directly to:
 *   - 05_torii_courtyard_architecture_layout.png
 *   - 06_torii_modular_assets_breakdown.png (Panel 05 Sacred Medallion & Panel 04 Drain/Curb)
 *   - 07_torii_materials_lighting_atmosphere.png (18%-30% dark slate luminance for 85%-100% orb/coil contrast!)
 */
function createKyotoCourtyardTexture(mobile: boolean): THREE.Texture {
  const size = mobile ? 512 : 1024;
  if (typeof document === 'undefined') {
    const px = new Uint8Array([32, 39, 54, 255]);
    const tex = new THREE.DataTexture(px, 1, 1, THREE.RGBAFormat);
    tex.needsUpdate = true;
    return tex;
  }
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    const tex = new THREE.DataTexture(new Uint8Array([32, 39, 54, 255]), 1, 1, THREE.RGBAFormat);
    tex.needsUpdate = true;
    return tex;
  }

  const cx = size * 0.5;
  const cy = size * 0.5;
  const maxR = size * 0.495;

  // 1. Deep rain-darkened Kyoto slate base (#1b2231)
  ctx.fillStyle = '#1b2231';
  ctx.fillRect(0, 0, size, size);

  // Subtle deterministic hash
  const hash = (a: number, b: number) => {
    const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
    return s - Math.floor(s);
  };

  // 2. Concentric rings of hand-cut Kyoto slate flagstones (18%-30% luminance!)
  const ringCount = mobile ? 14 : 20;
  const innerMedallionR = maxR * (14.5 / RADIUS);
  const ringStep = (maxR - innerMedallionR) / ringCount;

  for (let rIdx = 0; rIdx < ringCount; rIdx++) {
    const r0 = innerMedallionR + rIdx * ringStep;
    const r1 = r0 + ringStep;
    const circumference = Math.PI * 2 * (r0 + ringStep * 0.5);
    const stones = Math.max(12, Math.round(circumference / (ringStep * 1.55)));
    const offset = (rIdx % 2) * (Math.PI / stones);

    for (let s = 0; s < stones; s++) {
      const a0 = offset + (s / stones) * Math.PI * 2;
      const a1 = offset + ((s + 1) / stones) * Math.PI * 2;
      const n = hash(rIdx * 19 + s, s * 7 + rIdx);
      const wet = hash(rIdx * 5 + 3, s * 13 + 11) > 0.68;

      // Keep slate cool dark indigo-slate so bright coils & orbs pop cleanly
      const baseL = 29 + Math.floor(n * 15) + (wet ? 8 : 0);
      const rCol = Math.min(62, baseL);
      const gCol = Math.min(72, baseL + 6 + (wet ? 4 : 0));
      const bCol = Math.min(92, baseL + 18 + (wet ? 8 : 0));

      ctx.beginPath();
      ctx.arc(cx, cy, r1 - 1.2, a0 + 0.004, a1 - 0.004);
      ctx.arc(cx, cy, r0 + 1.2, a1 - 0.004, a0 + 0.004, true);
      ctx.closePath();
      ctx.fillStyle = `rgb(${rCol},${gCol},${bCol})`;
      ctx.fill();

      // Subtle mossy dark mortar grout & subtle rainwater bevel rim
      ctx.strokeStyle = n > 0.72 ? 'rgba(54, 78, 56, 0.52)' : 'rgba(13, 17, 26, 0.82)';
      ctx.lineWidth = mobile ? 1.2 : 2.1;
      ctx.stroke();

      // Selective wet rainwater sheen glint on damp flagstones
      if (wet) {
        const am = 0.5 * (a0 + a1);
        const rm = 0.5 * (r0 + r1);
        ctx.fillStyle = 'rgba(128, 156, 206, 0.08)';
        ctx.beginPath();
        ctx.ellipse(cx + Math.cos(am) * rm, cy + Math.sin(am) * rm, ringStep * 0.42, ringStep * 0.24, am, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  // 3. Four Cardinal Flush Stone Drainage Channels (N / E / S / W) with iron grates & warm reflection!
  const drainW = size * 0.024;
  for (let d = 0; d < 4; d++) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate((d * Math.PI) / 2);
    // Flush stone curb lining the drain
    ctx.fillStyle = '#2f384c';
    ctx.fillRect(innerMedallionR * 1.04, -drainW * 0.72, maxR - innerMedallionR * 1.06, drainW * 1.44);
    // Recessed dark wet iron channel
    ctx.fillStyle = '#121622';
    ctx.fillRect(innerMedallionR * 1.05, -drainW * 0.46, maxR - innerMedallionR * 1.08, drainW * 0.92);
    // Warm amber reflection glow tracing the wet drain slats (05 & 07!)
    const drainGrad = ctx.createLinearGradient(innerMedallionR, 0, maxR, 0);
    drainGrad.addColorStop(0.0, 'rgba(255, 168, 72, 0.14)');
    drainGrad.addColorStop(0.55, 'rgba(255, 148, 54, 0.18)');
    drainGrad.addColorStop(1.0, 'rgba(255, 174, 82, 0.42)');
    ctx.fillStyle = drainGrad;
    ctx.fillRect(innerMedallionR * 1.05, -drainW * 0.34, maxR - innerMedallionR * 1.08, drainW * 0.68);
    // Crisp transverse iron grate bars
    ctx.fillStyle = '#242c3e';
    const grateStep = mobile ? 5 : 9;
    for (let gx = innerMedallionR * 1.08; gx < maxR - 4; gx += grateStep) {
      ctx.fillRect(gx, -drainW * 0.48, mobile ? 2 : 3.2, drainW * 0.96);
    }
    ctx.restore();
  }

  // 4. Flush Central Carved Granite & Tarnished Temple Bronze Kitsune-Lotus Sacred Medallion (R = 14.5u!)
  ctx.save();
  ctx.translate(cx, cy);
  // Outer recessed dark granite collar
  ctx.beginPath();
  ctx.arc(0, 0, innerMedallionR * 1.04, 0, Math.PI * 2);
  ctx.fillStyle = '#252c3c';
  ctx.fill();
  ctx.lineWidth = mobile ? 2 : 4;
  ctx.strokeStyle = '#141824';
  ctx.stroke();

  // Tarnished temple bronze disc with verdigris recesses
  const medGrad = ctx.createRadialGradient(0, 0, innerMedallionR * 0.1, 0, 0, innerMedallionR);
  medGrad.addColorStop(0.0, '#4f3f31');
  medGrad.addColorStop(0.65, '#3b332c');
  medGrad.addColorStop(0.88, '#2d3b3a'); // subtle verdigris patina ring!
  medGrad.addColorStop(1.0, '#6c5337');
  ctx.beginPath();
  ctx.arc(0, 0, innerMedallionR * 0.94, 0, Math.PI * 2);
  ctx.fillStyle = medGrad;
  ctx.fill();

  // Concentric engraved bronze sanctuary rings
  for (const frac of [0.92, 0.78, 0.72]) {
    ctx.beginPath();
    ctx.arc(0, 0, innerMedallionR * frac, 0, Math.PI * 2);
    ctx.strokeStyle = frac === 0.78 ? '#9c7848' : '#241e1b';
    ctx.lineWidth = mobile ? 1.5 : 3;
    ctx.stroke();
  }
  // 8-point subtle sacred compass ticks around outer bronze band
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * innerMedallionR * 0.78, Math.sin(a) * innerMedallionR * 0.78);
    ctx.lineTo(Math.cos(a) * innerMedallionR * 0.91, Math.sin(a) * innerMedallionR * 0.91);
    ctx.strokeStyle = i % 2 === 0 ? '#b68c52' : '#584836';
    ctx.lineWidth = mobile ? 1.5 : 2.6;
    ctx.stroke();
  }
  // Carved stylized Kitsune Fox & Lotus relief in center of bronze medallion!
  const mr = innerMedallionR * 0.58;
  ctx.fillStyle = '#9e7a49';
  ctx.strokeStyle = '#231d19';
  ctx.lineWidth = mobile ? 1.5 : 2.8;
  // Stylized fox silhouette (pointed ears + sweeping snout + curled tail arc)
  ctx.beginPath();
  ctx.moveTo(-mr * 0.45, -mr * 0.12);
  ctx.lineTo(-mr * 0.12, -mr * 0.34);
  ctx.lineTo(-mr * 0.04, -mr * 0.76); // left ear
  ctx.lineTo(mr * 0.16, -mr * 0.38);
  ctx.lineTo(mr * 0.38, -mr * 0.68);  // right ear
  ctx.lineTo(mr * 0.44, -mr * 0.16);
  ctx.quadraticCurveTo(mr * 0.56, mr * 0.24, mr * 0.18, mr * 0.42);
  ctx.quadraticCurveTo(-mr * 0.14, mr * 0.22, -mr * 0.45, -mr * 0.12);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  // Blooming lotus petals at lower rim of medallion
  for (let lp = -2; lp <= 2; lp++) {
    ctx.save();
    ctx.translate(0, mr * 0.68);
    ctx.rotate(lp * 0.36);
    ctx.beginPath();
    ctx.ellipse(0, -mr * 0.14, mr * 0.13, mr * 0.28, 0, 0, Math.PI * 2);
    ctx.fillStyle = lp === 0 ? '#b88f54' : '#8d6c40';
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
  ctx.restore();

  // 5. Swept Perimeter Carpets of Fallen Crimson, Scarlet & Amber Momiji Maple Leaves (r = 94..113)
  const leafPalette = ['#b82b22', '#d84524', '#e86e28', '#d99630', '#8f221e'];
  const leafCount = mobile ? 220 : 520;
  for (let i = 0; i < leafCount; i++) {
    const h1 = hash(i * 13.7, 4.1);
    const h2 = hash(i * 7.3, 19.3);
    const h3 = hash(i * 23.1, 2.9);
    // Cluster leaves organically near octagonal corners & perimeter curb (keeping central arena clean!)
    const a = h1 * Math.PI * 2;
    const cornerPull = 0.5 + 0.5 * Math.cos(a * 8);
    const rNorm = 0.80 + (1.0 - h2 * h2 * (0.42 + 0.58 * cornerPull)) * 0.18;
    const lx = cx + Math.cos(a) * maxR * rNorm;
    const ly = cy + Math.sin(a) * maxR * rNorm;
    const lSize = (mobile ? 2.2 : 3.8) * (0.7 + h3 * 0.9);
    ctx.save();
    ctx.translate(lx, ly);
    ctx.rotate(h3 * Math.PI * 2);
    ctx.fillStyle = leafPalette[i % leafPalette.length];
    ctx.beginPath();
    ctx.moveTo(0, -lSize);
    ctx.lineTo(lSize * 0.55, -lSize * 0.15);
    ctx.lineTo(lSize * 0.9, lSize * 0.15);
    ctx.lineTo(lSize * 0.25, lSize * 0.55);
    ctx.lineTo(0, lSize * 0.95);
    ctx.lineTo(-lSize * 0.25, lSize * 0.55);
    ctx.lineTo(-lSize * 0.9, lSize * 0.15);
    ctx.lineTo(-lSize * 0.55, -lSize * 0.15);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  // 6. Mossy Perimeter Curb Border Band right at the R = 115 edge
  ctx.beginPath();
  ctx.arc(cx, cy, maxR * 0.992, 0, Math.PI * 2);
  ctx.strokeStyle = '#3b533b';
  ctx.lineWidth = mobile ? 5 : 10;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(cx, cy, maxR * 0.978, 0, Math.PI * 2);
  ctx.strokeStyle = '#475162';
  ctx.lineWidth = mobile ? 2 : 4;
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

function buildTorii(b: WorldBuilder, parent: THREE.Group, scale = 1, glyph = '神') {
  const lacquer = '#c83824';
  const darkRoof = '#1d222f';
  const baseStone = '#252a36';
  const gold = '#f0be64';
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
  b.box(parent, '#3c4454', 0, 0.6 * scale, 0, 2.2 * scale, 1.2 * scale, 2.2 * scale, 'stone');
  b.part(parent, 'cylinder', '#4f586a', 0, 2.5 * scale, 0, 0.6 * scale, 2.9 * scale, 0.6 * scale, 'stone');
  b.box(parent, '#3c4454', 0, 4.1 * scale, 0, 2.0 * scale, 0.55 * scale, 2.0 * scale, 'stone');
  b.box(parent, '#ffbe63', 0, 5.1 * scale, 0, 1.4 * scale, 1.5 * scale, 1.4 * scale, 'glow');
  const cap = b.part(parent, 'cone', '#2a3242', 0, 6.5 * scale, 0, 2.3 * scale, 1.5 * scale, 2.3 * scale, 'roof');
  cap.rotation.y = Math.PI / 4;
  b.shadow(parent, 0, 0, 2.1 * scale, 2.1 * scale);
}

/** Kyoto twilight indigo-violet sky with swirling Crimson Eclipse ultimate reaction (04a Panel 1 & 3)! */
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
        // Deep brooding Kyoto twilight indigo-violet sky -> dramatic swirling Crimson Eclipse storm (linear RGB!)
        vec3 baseHorizon = vec3(0.036, 0.022, 0.068);
        vec3 baseZenith = vec3(0.008, 0.012, 0.038);
        vec3 eclipseHorizon = vec3(0.16, 0.018, 0.024);
        vec3 eclipseZenith = vec3(0.022, 0.004, 0.016);
        vec3 c = mix(mix(baseHorizon, eclipseHorizon, uEclipse), mix(baseZenith, eclipseZenith, uEclipse), smoothstep(0., 0.55, height));
        float horizon = exp(-abs(d.y) * 8.5);
        c += mix(vec3(0.065, 0.026, 0.048), vec3(0.28, 0.045, 0.016), uEclipse) * horizon;

        // High-contrast swirling twilight / crimson eclipse vortex clouds (04a Panel 1!)
        float swirlAng = atan(d.z, d.x) + uEclipse * (3.2 * (1.0 - height) + skyTime * 0.65);
        vec3 cloudPoint = vec3(cos(swirlAng), d.y * 1.4, sin(swirlAng)) * 4.2 + vec3(skyTime * 0.008, 0., skyTime * 0.004);
        float cloud = noise(cloudPoint) * 0.60 + noise(cloudPoint * 2.4) * 0.28 + noise(cloudPoint * 5.2) * 0.12;
        float cover = smoothstep(0.36, 0.72, cloud) * smoothstep(-0.02, 0.26, d.y);
        float rimBand = smoothstep(0.42, 0.56, cloud) * (1.0 - smoothstep(0.56, 0.72, cloud)) * smoothstep(0.0, 0.28, d.y);
        vec3 cloudDark = mix(vec3(0.022, 0.018, 0.048), vec3(0.055, 0.008, 0.016), uEclipse);
        vec3 cloudRim = mix(vec3(0.085, 0.052, 0.12), vec3(0.42, 0.065, 0.025), uEclipse);
        c = mix(c, cloudDark, cover * 0.82);
        c += cloudRim * rimBand * (0.55 + uEclipse * 0.85);

        vec3 moonDir = normalize(vec3(0.38, 0.34, -0.86));
        float moonDist = length(d - moonDir);
        float rim = 1.0 - smoothstep(0.024, 0.032, moonDist);
        float eclipseCore = 1.0 - smoothstep(0.017, 0.024, length(d - normalize(moonDir + vec3(0.006, 0.004, 0.))));
        float corona = exp(-moonDist * 14.0) * (1.0 - cover * 0.65);
        c += vec3(0.95, 0.68, 0.34) * max(0., rim - eclipseCore * 0.85) * (1.0 - cover * 0.6) + mix(vec3(0.08, 0.04, 0.12), vec3(0.45, 0.06, 0.02), uEclipse) * corona;

        vec3 starGrid = floor(d * 320.);
        float star = step(0.9980, hash(starGrid)) * pow(max(0., 1. - length(fract(d * 320.) - 0.5) * 2.), 6.);
        c += vec3(0.28, 0.32, 0.48) * star * smoothstep(0.14, 0.65, d.y) * (1. - cover * 0.85) * (1.0 - uEclipse * 0.75);

        // Collapse ambient sky into stark ink-navy during Dead Silence Singularity (3.15s-3.35s)!
        c = mix(c, vec3(0.005, 0.007, 0.016), uBlackout);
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
      // Swirling crimson eclipse build (0.0 -> 3.15s), blackout singularity (3.15 -> 3.35s), fade out after blast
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
 * Atmospheric Layer matched to 07_torii_materials_lighting_atmosphere.png:
 *   A) Sparse 3D Drifting Autumn Momiji Maple Leaf Cards (fluttering gently, radially blasted during Fox Ult!)
 *   B) Warm Tungsten Lantern Reflection Pools on wet Kyoto slate + dynamic Fox Ult crimson bounce!
 *   C) Sparse Golden Ember / Firefly Motes rising softly around shrine eaves!
 */
export function shrineWeather(b: WorldBuilder) {
  const mobile = b.profile === 'mobile';
  const count = b.detail.particles;
  const positions = new Float32Array(count * 3);
  const phases = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    const a = i * 2.39996;
    const r = 14 + (i * 19) % 98;
    positions[i * 3] = Math.cos(a) * r;
    positions[i * 3 + 1] = (i * 0.67) % 20;
    positions[i * 3 + 2] = Math.sin(a) * r;
    phases[i] = i * 0.37;
  }
  const emberGeo = b.geo(new THREE.BufferGeometry());
  emberGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  emberGeo.setAttribute('emberPhase', new THREE.BufferAttribute(phases, 1));
  emberGeo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 10, 0), 112);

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
        float speed = 1.15 + uLevitate * 4.8 + 0.35 * sin(emberPhase);
        float lift = mod(pos.y + emberTime * speed, 20.0);
        pos.x += sin(emberTime * 0.85 + emberPhase) * (1.35 + uLevitate * 0.8);
        pos.z += cos(emberTime * 0.72 + emberPhase * 1.3) * (1.35 + uLevitate * 0.8);
        pos.y = lift;
        vGlow = sin((lift / 20.0) * 3.14159265);
        vPhase = emberPhase;
        vec4 mv = modelViewMatrix * vec4(pos, 1.0);
        gl_PointSize = clamp((3.2 + 2.0 * sin(emberPhase * 3.0) + uLevitate * 2.2) * (46.0 / max(12.0, -mv.z)), 1.5, 7.5);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `varying float vGlow; varying float vPhase;
      void main() {
        float d = length(gl_PointCoord - vec2(0.5));
        float alpha = (1.0 - smoothstep(0.16, 0.5, d)) * vGlow * 0.62;
        if (alpha < 0.01) discard;
        vec3 col = mix(vec3(0.98, 0.42, 0.22), vec3(1.0, 0.84, 0.46), fract(vPhase * 1.7));
        gl_FragColor = vec4(col, alpha);
      }`,
  }));
  const embers = new THREE.Points(emberGeo, emberMat);
  embers.name = 'ambient-particles';
  embers.frustumCulled = true;
  b.group.add(embers);

  // Sparse 3D Drifting Autumn Momiji Maple Leaf Cards (07 Atmospheric Layer A!)
  const leafCount = mobile ? 22 : 48;
  const leafShape = new THREE.Shape();
  leafShape.moveTo(0, 0.46);
  leafShape.lineTo(0.24, 0.14);
  leafShape.lineTo(0.46, 0.08);
  leafShape.lineTo(0.16, -0.14);
  leafShape.lineTo(0.22, -0.44);
  leafShape.lineTo(0, -0.26);
  leafShape.lineTo(-0.22, -0.44);
  leafShape.lineTo(-0.16, -0.14);
  leafShape.lineTo(-0.46, 0.08);
  leafShape.lineTo(-0.24, 0.14);
  leafShape.closePath();
  const leafGeo = b.geo(new THREE.ShapeGeometry(leafShape, 1));
  const leafMat = b.material(new THREE.MeshBasicMaterial({
    color: '#ffffff',
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.84,
    depthWrite: false,
  }));
  const leaves = new THREE.InstancedMesh(leafGeo, leafMat, leafCount);
  leaves.name = 'shrine-drifting-maple-leaves';
  leaves.frustumCulled = true;
  leaves.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 8, 0), RADIUS + 28);
  leaves.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  const leafColors = ['#d83424', '#ee5c24', '#f2982c', '#b9261e'];
  for (let i = 0; i < leafCount; i++) {
    leaves.setColorAt(i, new THREE.Color(leafColors[i % leafColors.length]));
  }
  b.group.add(leaves);

  const leafDummy = new THREE.Object3D();
  const updateLeaves = (t: number, reduced: boolean, blastWave: number, blastX: number, blastZ: number, ultLift: number) => {
    for (let i = 0; i < leafCount; i++) {
      const seed = i * 2.399963;
      const baseR = 26 + ((i * 31) % 86);
      const a = seed + (reduced ? 0 : t * (0.045 + (i % 5) * 0.01));
      let x = Math.cos(a) * baseR + (reduced ? 0 : Math.sin(t * 0.9 + i) * 3.5);
      let z = Math.sin(a) * baseR + (reduced ? 0 : Math.cos(t * 0.75 + i * 1.3) * 3.5);
      // Gentle downward autumn flutter normally; levitates UPWARD during Fox Ult Suspense (04a Panel 1)!
      const cycle = ((i * 0.27) + (reduced ? 0 : t * (ultLift > 0.05 ? -0.32 : 0.075))) % 1;
      const norm = cycle < 0 ? cycle + 1 : cycle;
      let y = 1.2 + (1.0 - norm) * 14.5 + ultLift * 4.2;

      // Radial maple leaf outward gust on Fox Ult Detonation (04b Environmental Interaction Spec!)
      if (blastWave > 0.01 && !reduced) {
        const dx = x - blastX;
        const dz = z - blastZ;
        const dist = Math.hypot(dx, dz) || 1;
        const push = blastWave * 28.0 * Math.exp(-dist * 0.015);
        x += (dx / dist) * push;
        z += (dz / dist) * push;
        y += blastWave * 6.5;
      }

      leafDummy.position.set(x, y, z);
      leafDummy.rotation.set(
        reduced ? 0.5 : t * (1.2 + (i % 3) * 0.35) + i,
        reduced ? i : t * (0.85 + (i % 4) * 0.25) + i * 0.7,
        reduced ? 0.3 : Math.sin(t * 1.4 + i) * 0.9,
      );
      const s = 0.75 + (i % 4) * 0.22;
      leafDummy.scale.setScalar(s);
      leafDummy.updateMatrix();
      leaves.setMatrixAt(i, leafDummy.matrix);
    }
    leaves.instanceMatrix.needsUpdate = true;
  };
  updateLeaves(0, true, 0, 0, 0, 0);

  // Warm Tungsten Lantern Reflection Pools on wet perimeter slate + subtle cardinal drain glows!
  const shape = b.geo(new THREE.CircleGeometry(1, mobile ? 14 : 22));
  const poolOpacity = { value: 0.26 };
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
  // 8 octagonal perimeter lantern pools matching the 8 Ishi-doro stone lanterns!
  for (let i = 0; i < 8; i++) {
    const a = ((i + 0.5) / 8) * Math.PI * 2;
    const r = RADIUS - 7;
    dummy.position.set(Math.cos(a) * r, -0.44, Math.sin(a) * r);
    dummy.rotation.set(-Math.PI / 2, 0, a);
    dummy.scale.set(17, 17, 1);
    dummy.updateMatrix();
    pools.setMatrixAt(i, dummy.matrix);
    pools.setColorAt(i, new THREE.Color('#ff9d42'));
  }
  // 4 warm cardinal drain-head pools + north Torii glow
  for (let i = 0; i < 4; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 2;
    const r = RADIUS - 11;
    dummy.position.set(Math.cos(a) * r, -0.44, Math.sin(a) * r);
    dummy.rotation.set(-Math.PI / 2, 0, a);
    dummy.scale.set(i === 0 ? 22 : 13, i === 0 ? 15 : 13, 1);
    dummy.updateMatrix();
    pools.setMatrixAt(8 + i, dummy.matrix);
    pools.setColorAt(8 + i, new THREE.Color(i === 0 ? '#ff8b3d' : '#f5a956'));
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
      // Levitate embers & leaves upward during Suspense/Compression (0.0 -> 3.15s)
      ultLift = ut < 3.15 ? THREE.MathUtils.smoothstep(ut, 0.0, 0.9) : 0;
      // Lantern flicker/dim during Dead Silence (3.15 -> 3.35s), flare crimson-amber on Detonation (3.55s+)!
      if (ut >= 3.12 && ut < 3.38) {
        poolOpacity.value = 0.04;
      } else if (ut >= NUKE_BLAST) {
        const age = ut - NUKE_BLAST;
        blastWave = Math.max(0, 1.0 - age / 1.8);
        poolOpacity.value = 0.26 + blastWave * 0.42;
        bx = foxUlt.impact.x;
        bz = foxUlt.impact.z;
      } else {
        poolOpacity.value = 0.26 + Math.sin(t * 24) * 0.05;
      }
    } else {
      poolOpacity.value = 0.26;
    }
    levitate.value = ultLift;
    updateLeaves(t, f.reducedMotion, blastWave, bx, bz, ultLift);
  };
}

export function shrine(b: WorldBuilder) {
  const mobile = b.profile === 'mobile';

  // 1. Dark Twilight Outer Surround Disk (outside R = 115)
  const outsideRing = b.part(b.group, 'disk', '#121623', 0, -0.72, 0, 1, 1, 1, 'glow');
  outsideRing.geometry = b.geo(new THREE.RingGeometry(RADIUS + 0.08, 2000, 96));
  outsideRing.rotation.x = -Math.PI / 2;

  // 2. Authored Wet Kyoto Slate Courtyard Playable Floor (R = 115, 100% flat & non-blocking!)
  const courtyardTex = b.texture(createKyotoCourtyardTexture(mobile));
  const floorMat = b.material(new THREE.MeshBasicMaterial({ color: '#ffffff', map: courtyardTex }));
  const floorGeo = b.geo(new THREE.CircleGeometry(RADIUS + 0.5, mobile ? 48 : 80));
  const floorMesh = new THREE.Mesh(floorGeo, floorMat);
  floorMesh.name = 'shrine-kyoto-courtyard-floor';
  floorMesh.rotation.x = -Math.PI / 2;
  floorMesh.position.y = -0.49;
  b.group.add(floorMesh);

  // Subtle perimeter evening mist ring strictly outside R = 115 (07 Atmospheric Layer B!)
  const mistMat = b.material(new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {},
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `varying vec2 vUv;
      void main() {
        vec2 p = vUv * 2.0 - 1.0;
        float r = length(p);
        float band = smoothstep(0.62, 0.78, r) * smoothstep(1.0, 0.80, r);
        float wisp = 0.65 + 0.35 * sin(atan(p.y, p.x) * 7.0 + r * 10.0);
        gl_FragColor = vec4(0.24, 0.28, 0.44, band * wisp * 0.22);
      }`,
  }));
  const mistMesh = new THREE.Mesh(b.geo(new THREE.PlaneGeometry((RADIUS + 62) * 2, (RADIUS + 62) * 2)), mistMat);
  mistMesh.name = 'shrine-perimeter-mist';
  mistMesh.rotation.x = -Math.PI / 2;
  mistMesh.position.y = 0.6;
  b.group.add(mistMesh);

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

  // Load Modular Blender 5.2 Crimson Torii Courtyard v3 Kit (05 & 06)
  const toriiProto = pilotAssets.shrinePart(b.profile, 'Shrine_Torii');
  const haidenProto = pilotAssets.shrinePart(b.profile, 'Shrine_Haiden');
  const chozuyaProto = pilotAssets.shrinePart(b.profile, 'Shrine_Chozuya');
  const lanternProto = pilotAssets.shrinePart(b.profile, 'Shrine_Lantern');
  const wallProto = pilotAssets.shrinePart(b.profile, 'Shrine_Wall');
  const mapleProto = pilotAssets.shrinePart(b.profile, 'Shrine_Maple');

  // A. HERO NORTH MYOJIN TORII GATE (flush atop granite stairs directly on North Axis, z = -134!)
  {
    const g = b.landmark('shrine-torii-0', 0, -(RADIUS + 19), 0);
    clusters[quadrantFor(-Math.PI / 2)].add(g);
    if (toriiProto) {
      g.userData.pilotBuilding = 'shrine-v3';
      const inst = b.imported(toriiProto, g);
      inst.scale.setScalar(1.38);
      b.shadow(g, 0, 0, 14, 5.5);
    } else {
      buildTorii(b, g, 1.25, TORII_GLYPHS[0]);
    }
  }
  // Cardinal East/South/West Secondary Torii Thresholds framing all 4 edges!
  for (let i = 1; i < 4; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 2;
    const r = RADIUS + 19;
    const g = b.landmark(`shrine-torii-${i}`, Math.cos(a) * r, Math.sin(a) * r, Math.atan2(-Math.cos(a), -Math.sin(a)));
    clusters[quadrantFor(a)].add(g);
    if (toriiProto) {
      g.userData.pilotBuilding = 'shrine-v3';
      const inst = b.imported(toriiProto, g);
      inst.scale.setScalar(1.16);
      b.shadow(g, 0, 0, 12, 4.5);
    } else {
      buildTorii(b, g, 1.05, TORII_GLYPHS[i]);
    }
  }

  // B. NORTHEAST HAIDEN WORSHIP HALL (angled gracefully toward central medallion — matches 05 Plan!)
  if (haidenProto) {
    const a = -Math.PI / 4; // Northeast
    const r = RADIUS + 36;
    const haiden = b.landmark('shrine-haiden-main', Math.cos(a) * r, Math.sin(a) * r, Math.atan2(-Math.cos(a), -Math.sin(a)));
    haiden.userData.pilotBuilding = 'shrine-v3';
    clusters[quadrantFor(a)].add(haiden);
    const inst = b.imported(haidenProto, haiden);
    inst.scale.setScalar(1.24);
    b.shadow(haiden, 0, 0, 18, 12);
  }

  // C. NORTHWEST CHOZUYA WATER PAVILION (matching 05 Plan!)
  if (chozuyaProto) {
    const a = -Math.PI * 0.75; // Northwest
    const r = RADIUS + 25;
    const chozuya = b.landmark('shrine-chozuya-nw', Math.cos(a) * r, Math.sin(a) * r, Math.atan2(-Math.cos(a), -Math.sin(a)));
    chozuya.userData.pilotBuilding = 'shrine-v3';
    clusters[quadrantFor(a)].add(chozuya);
    const inst = b.imported(chozuyaProto, chozuya);
    inst.scale.setScalar(1.28);
    b.shadow(chozuya, 0, 0, 7, 6);
  }

  // D. 8 CARVED GRANITE ISHI-DORO STONE LANTERNS (at exact octagonal vertices, r = RADIUS + 12.5!)
  for (let i = 0; i < 8; i++) {
    const a = ((i + 0.5) / 8) * Math.PI * 2;
    const r = RADIUS + 12.5;
    const g = b.landmark(`shrine-lantern-${i}`, Math.cos(a) * r, Math.sin(a) * r, -a);
    clusters[quadrantFor(a)].add(g);
    if (lanternProto) {
      const inst = b.imported(lanternProto, g);
      inst.scale.setScalar(1.28);
      b.shadow(g, 0, 0, 2.4, 2.4);
    } else {
      buildLantern(b, g, 1.1);
    }
  }

  // E. MOSSY ISHIGAKI STACKED STONE RETAINING WALLS framing the octagonal courtyard rim!
  if (wallProto) {
    const wallCount = mobile ? 12 : 16;
    for (let i = 0; i < wallCount; i++) {
      const a = ((i + 0.5) / wallCount) * Math.PI * 2;
      // Leave clean open threshold clearance directly behind the 4 cardinal Torii stairs!
      const nearCardinal = Math.min(
        Math.abs(Math.sin(a * 2)),
        1,
      );
      if (nearCardinal < 0.22) continue;
      const r = RADIUS + 22.5;
      const g = b.landmark(`shrine-wall-${i}`, Math.cos(a) * r, Math.sin(a) * r, Math.atan2(-Math.cos(a), -Math.sin(a)));
      clusters[quadrantFor(a)].add(g);
      const inst = b.imported(wallProto, g);
      inst.scale.set(1.15, 1.15, 1.05);
    }
  }

  // F. SCULPTED AUTUMN MOMIJI JAPANESE MAPLES framing perimeter terraces (strictly >= RADIUS + 6.5!)
  const groveCount = mobile ? 8 : 12;
  for (let i = 0; i < groveCount; i++) {
    const a = (i / groveCount) * Math.PI * 2 + 0.24;
    const r = RADIUS + (mapleProto ? 31 + (i % 2) * 5 : 32 + (i % 3) * 10);
    const g = b.landmark(`shrine-maple-${i}`, Math.cos(a) * r, Math.sin(a) * r, a + i * 0.9);
    clusters[quadrantFor(a)].add(g);
    if (mapleProto) {
      const inst = b.imported(mapleProto, g);
      const s = 1.18 + (i % 3) * 0.16;
      inst.scale.setScalar(s);
      b.shadow(g, 0, 0, 6 * s, 6 * s);
    } else {
      const s = 1.5 + (i % 3) * 0.4;
      b.part(g, 'cylinder', '#332624', 0, 5.2 * s, 0, 0.65 * s, 10.5 * s, 0.65 * s, 'wood');
      b.part(g, 'ball', '#c82c22', 0, 10.5 * s, 0, 4.4 * s, 2.2 * s, 4.2 * s, 'foliage');
      b.part(g, 'ball', '#e85a24', 1.4 * s, 12.2 * s, -0.8 * s, 3.2 * s, 1.7 * s, 3.0 * s, 'foliage');
      b.shadow(g, 0, 0, 5 * s, 5 * s);
    }
  }

  // G. Subtle drifting twilight spirit lanterns orbiting high outside the wall
  const spiritCount = mobile ? 6 : 12;
  b.backgroundActors += spiritCount;
  const spiritRoot = new THREE.Group();
  spiritRoot.name = 'shrine-spirit-lanterns';
  const lanternMesh = new THREE.InstancedMesh(
    b.geo(new THREE.OctahedronGeometry(0.85, 0)),
    b.material(new THREE.MeshBasicMaterial({ color: '#ffca72' })),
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
