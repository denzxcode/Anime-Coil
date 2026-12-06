import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { WorldBuilder } from './builder';
import { RADIUS, NUKE_BLAST, NUKE_DURATION } from '../simulation';
import type { EnvironmentFrame } from './types';
import { RUBBER_GLSL, rubberUniforms } from './rubber-street';
import { pilotAssets } from '../pilot-assets';
import { pilotV5Assets } from '../pilot-v5-assets';

const TORII_GLYPHS = ['神', '火', '星', '風', '空', '月', '龍', '狐'] as const;

/**
 * Infinite-Resolution Analytical GLSL Wet Kyoto Slate Courtyard Shader!
 * Eliminates stretched bitmap blur completely: crisp concentric hand-cut flagstones,
 * micro stone grain, damp moss seams, live shimmering rain puddles, flush cardinal
 * iron drainage grates with warm lantern reflections, and perimeter crimson leaf drift.
 */
function createKyotoFlagstoneMaterial(b: WorldBuilder) {
  const uTime = { value: 0 };
  const uFlash = { value: 0 };
  const mat = b.material(new THREE.ShaderMaterial({
    uniforms: {
      uTime,
      uFlash,
      uRadius: { value: RADIUS },
    },
    vertexShader: `
      varying vec2 vWorldXZ;
      void main() {
        vec4 lp = vec4(position, 1.0);
        #ifdef USE_INSTANCING
          lp = instanceMatrix * lp;
        #endif
        vec4 wp = modelMatrix * lp;
        vWorldXZ = wp.xz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uFlash;
      uniform float uRadius;
      varying vec2 vWorldXZ;

      float hash21(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
        return fract(p.x * p.y);
      }

      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x),
          mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x),
          u.y
        );
      }

      void main() {
        vec2 pos = vWorldXZ;
        float r = length(pos);
        float ang = atan(pos.y, pos.x); // -pi..pi

        // Concentric hand-cut Kyoto slate flagstones (crisp at ANY camera zoom!)
        float ringWidth = 5.4;
        float rInner = 14.8;
        float ringF = max(0.0, (r - rInner) / ringWidth);
        float ringIdx = floor(ringF);
        float ringLocal = fract(ringF);

        float ringMidR = rInner + (ringIdx + 0.5) * ringWidth;
        float segCount = max(14.0, floor((6.2831853 * ringMidR) / 7.8));
        float stagger = mod(ringIdx, 2.0) * 0.5;
        float angNorm = (ang + 3.14159265) / 6.2831853;
        float segF = angNorm * segCount + stagger;
        float segIdx = floor(mod(segF, segCount));
        float segLocal = fract(segF);

        float tileSeed = hash21(vec2(ringIdx * 17.3, segIdx * 31.7));
        float grain = noise(pos * 0.65) * 0.55 + noise(pos * 2.4) * 0.30 + noise(pos * 7.5) * 0.15;

        // Crisp bevel & mortar grout lines (zero pixelation!)
        float radEdge = min(ringLocal, 1.0 - ringLocal) * ringWidth;
        float arcEdge = min(segLocal, 1.0 - segLocal) * (6.2831853 * ringMidR / segCount);
        float edgeDist = min(radEdge, arcEdge);
        float grout = 1.0 - smoothstep(0.08, 0.24, edgeDist);
        float bevelHi = smoothstep(0.18, 0.36, edgeDist) * (1.0 - smoothstep(0.36, 0.72, edgeDist));

        // Warm golden-hour Kyoto granite flagstones (rich atmospheric warmth while keeping coils & orbs 100% readable!)
        vec3 slateDark = vec3(0.145, 0.135, 0.195);
        vec3 slateMid  = vec3(0.225, 0.205, 0.275);
        vec3 slateTile = mix(slateDark, slateMid, tileSeed * 0.72 + grain * 0.28);
        slateTile += vec3(0.065, 0.048, 0.055) * bevelHi;

        // Lush organic damp Kyoto moss growing selectively in mortar seams
        float mossNoise = noise(pos * 0.14 + vec2(3.1, 7.4));
        float mossMask = grout * smoothstep(0.42, 0.76, mossNoise + smoothstep(78.0, 114.0, r) * 0.42);
        vec3 mortarCol = mix(vec3(0.055, 0.052, 0.088), vec3(0.14, 0.30, 0.16), mossMask);
        vec3 col = mix(slateTile, mortarCol, grout);

        // Specular rainwater puddles catching golden-sunset & twilight violet sky reflections!
        float puddleMask = smoothstep(0.55, 0.73, noise(pos * 0.075 + vec2(11.2, 4.7)) + (1.0 - grout) * 0.08);
        float ripple = sin(r * 1.4 - uTime * 2.2 + noise(pos * 0.4) * 4.0) * 0.5 + 0.5;
        vec3 skyRefl = mix(vec3(0.42, 0.25, 0.36), vec3(0.68, 0.38, 0.22), ripple * 0.45 + smoothstep(45.0, uRadius, r) * 0.25);
        col = mix(col, skyRefl, puddleMask * 0.26 * (1.0 - grout * 0.7));

        // Four Cardinal Recessed Iron Drainage Channels (N / E / S / W) — razor sharp!
        float axisDist = min(abs(pos.x), abs(pos.y));
        float inDrainZone = step(rInner + 0.6, r) * step(r, uRadius - 1.2);
        if (inDrainZone > 0.5 && axisDist < 2.6) {
          float curb = smoothstep(2.6, 2.35, axisDist) * smoothstep(1.45, 1.70, axisDist);
          float channel = smoothstep(1.55, 1.38, axisDist);
          float along = abs(pos.x) < abs(pos.y) ? abs(pos.y) : abs(pos.x);
          float slat = smoothstep(0.28, 0.36, abs(fract(along * 0.72) - 0.5));
          float waterFlow = 0.65 + 0.35 * sin(along * 0.9 - uTime * 3.4);
          vec3 ironCol = vec3(0.15, 0.15, 0.22);
          vec3 warmWater = mix(vec3(0.18, 0.14, 0.22), vec3(0.84, 0.44, 0.16), (0.42 + smoothstep(55.0, uRadius, r) * 0.55) * waterFlow);
          col = mix(col, vec3(0.24, 0.22, 0.30), curb);
          col = mix(col, mix(warmWater, ironCol, slat * 0.80), channel);
        }

        // Warm 8-Lantern Octagonal Perimeter Bounce Light + Sunset Rim Warmth!
        float octAngle = mod(ang + 3.14159265 + 0.392699, 0.78539816) - 0.392699;
        vec2 lanternPos = vec2(cos(octAngle), sin(octAngle)) * (uRadius - 2.0);
        float lDist = length(vec2(r * cos(octAngle), r * sin(octAngle)) - lanternPos);
        float lanternGlow = exp(-lDist * 0.08) * (0.68 + 0.32 * puddleMask);
        col += vec3(0.76, 0.38, 0.14) * lanternGlow * 0.44;

        // Subtle mossy granite perimeter curb band right along R = 112..115.5
        float outerCurb = smoothstep(uRadius - 3.4, uRadius - 2.6, r);
        float curbMoss = smoothstep(0.38, 0.75, noise(pos * 0.35));
        vec3 curbCol = mix(vec3(0.20, 0.24, 0.31), vec3(0.15, 0.29, 0.17), curbMoss * 0.72);
        col = mix(col, curbCol, outerCurb);
        // Subtle warm crimson sanctuary boundary accent line right at R = 114.6
        float edgeGlow = exp(-abs(r - (uRadius - 0.45)) * 2.2);
        col += vec3(0.75, 0.22, 0.12) * edgeGlow * 0.55;

        // Subtle warm bounce during ultimate detonation
        col += vec3(0.35, 0.14, 0.06) * uFlash;

        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  }));
  return { mat, uTime, uFlash };
}

/**
 * Dedicated ULTRA-SHARP 1024px Central Bronze Kitsune-Lotus Sanctuary Medallion Texture
 * mapped ONLY onto R = 14.8u (35 px/world-unit — 8x higher resolution than the old floor!).
 */
function createSacredMedallionTexture(mobile: boolean): THREE.Texture {
  const size = mobile ? 512 : 1024;
  if (typeof document === 'undefined') {
    const tex = new THREE.DataTexture(new Uint8Array([92, 74, 52, 255]), 1, 1, THREE.RGBAFormat);
    tex.needsUpdate = true;
    return tex;
  }
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    const tex = new THREE.DataTexture(new Uint8Array([92, 74, 52, 255]), 1, 1, THREE.RGBAFormat);
    tex.needsUpdate = true;
    return tex;
  }

  const cx = size * 0.5;
  const cy = size * 0.5;
  const R = size * 0.485;

  // Deep recessed granite surround ring
  ctx.fillStyle = '#181e2c';
  ctx.fillRect(0, 0, size, size);

  // Tarnished temple bronze base gradient with subtle verdigris patina outer ring
  const bg = ctx.createRadialGradient(cx, cy, R * 0.06, cx, cy, R);
  bg.addColorStop(0.0, '#5a4632');
  bg.addColorStop(0.56, '#3e3329');
  bg.addColorStop(0.82, '#2a3c3b');
  bg.addColorStop(0.95, '#6e5538');
  bg.addColorStop(1.0, '#222838');
  ctx.beginPath();
  ctx.arc(cx, cy, R, 0, Math.PI * 2);
  ctx.fillStyle = bg;
  ctx.fill();

  // Concentric engraved bronze sanctuary rings & sacred filigree ticks
  ctx.save();
  ctx.translate(cx, cy);
  for (const [frac, col, lw] of [
    [0.95, '#191518', 7],
    [0.91, '#b68d52', 5],
    [0.78, '#201a18', 6],
    [0.74, '#9a7542', 4],
    [0.64, '#1b1718', 4],
  ] as const) {
    ctx.beginPath();
    ctx.arc(0, 0, R * frac, 0, Math.PI * 2);
    ctx.strokeStyle = col;
    ctx.lineWidth = mobile ? lw * 0.5 : lw;
    ctx.stroke();
  }

  // 32 engraved radial compass notches + 8 cardinal diamond studs
  for (let i = 0; i < 32; i++) {
    const a = (i / 32) * Math.PI * 2;
    const major = i % 4 === 0;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * R * 0.78, Math.sin(a) * R * 0.78);
    ctx.lineTo(Math.cos(a) * R * 0.90, Math.sin(a) * R * 0.90);
    ctx.strokeStyle = major ? '#d8ad66' : '#6e5538';
    ctx.lineWidth = mobile ? (major ? 4 : 2) : (major ? 8 : 3.5);
    ctx.stroke();
  }

  // Crisp calligraphic 8-petal blooming lotus backdrop
  for (let i = 0; i < 8; i++) {
    ctx.save();
    ctx.rotate((i / 8) * Math.PI * 2);
    ctx.beginPath();
    ctx.moveTo(0, -R * 0.24);
    ctx.quadraticCurveTo(R * 0.14, -R * 0.44, 0, -R * 0.62);
    ctx.quadraticCurveTo(-R * 0.14, -R * 0.44, 0, -R * 0.24);
    ctx.closePath();
    ctx.fillStyle = i % 2 === 0 ? 'rgba(176, 134, 74, 0.36)' : 'rgba(128, 96, 54, 0.26)';
    ctx.fill();
    ctx.strokeStyle = '#241c17';
    ctx.lineWidth = mobile ? 2 : 4;
    ctx.stroke();
    ctx.restore();
  }

  // Razor-sharp sculpted Kitsune Twin-Tail Crest Relief in center!
  const mr = R * 0.48;
  ctx.fillStyle = '#c49854';
  ctx.strokeStyle = '#1b1512';
  ctx.lineWidth = mobile ? 3 : 6;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(-mr * 0.52, -mr * 0.08);
  ctx.lineTo(-mr * 0.14, -mr * 0.34);
  ctx.lineTo(-mr * 0.04, -mr * 0.82); // left pointed kitsune ear
  ctx.lineTo(mr * 0.15, -mr * 0.40);
  ctx.lineTo(mr * 0.44, -mr * 0.74);  // right pointed kitsune ear
  ctx.lineTo(mr * 0.48, -mr * 0.14);
  ctx.quadraticCurveTo(mr * 0.64, mr * 0.28, mr * 0.20, mr * 0.48);
  ctx.quadraticCurveTo(-mr * 0.16, mr * 0.28, -mr * 0.52, -mr * 0.08);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Sharp inner engraved eye slit & nose highlight on bronze kitsune
  ctx.fillStyle = '#261b14';
  ctx.beginPath();
  ctx.moveTo(-mr * 0.06, -mr * 0.14);
  ctx.lineTo(mr * 0.18, -mr * 0.22);
  ctx.lineTo(mr * 0.08, -mr * 0.06);
  ctx.closePath();
  ctx.fill();

  // Sweeping yin-yang flame coil tail hugging bottom rim
  ctx.beginPath();
  ctx.arc(0, mr * 0.08, mr * 0.76, Math.PI * 0.18, Math.PI * 0.82);
  ctx.strokeStyle = '#d4a65c';
  ctx.lineWidth = mobile ? 5 : 10;
  ctx.lineCap = 'round';
  ctx.stroke();

  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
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

/** Distant illuminated 5-story Kyoto Pagoda silhouette rising beyond the shrine walls for horizon depth! */
function buildDistantPagoda(b: WorldBuilder, parent: THREE.Group, scale = 1) {
  const wood = '#1a1e2d';
  const roof = '#131926';
  const glow = '#ffaa4a';
  const tiers = 5;
  for (let i = 0; i < tiers; i++) {
    const s = (1 - i * 0.14) * scale;
    const y = (i * 8.2 + 4.0) * scale;
    b.box(parent, wood, 0, y, 0, 11 * s, 5.4 * scale, 11 * s, 'stone');
    b.box(parent, glow, 0, y, 0, 11.4 * s, 2.2 * scale, 5.5 * s, 'glow');
    b.box(parent, glow, 0, y, 0, 5.5 * s, 2.2 * scale, 11.4 * s, 'glow');
    const eave = b.part(parent, 'cone', roof, 0, y + 4.0 * scale, 0, 11.8 * s, 3.6 * scale, 11.8 * s, 'roof');
    eave.rotation.y = Math.PI / 4;
  }
  b.part(parent, 'cylinder', '#8f7248', 0, (tiers * 8.2 + 9.0) * scale, 0, 0.55 * scale, 11 * scale, 0.55 * scale, 'stone');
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
        // Lush Golden-Hour Kyoto Sunset: molten amber-coral horizon -> sunset crimson-violet -> royal twilight indigo!
        vec3 sunHorizon = vec3(0.84, 0.32, 0.16);
        vec3 sunMid     = vec3(0.36, 0.15, 0.34);
        vec3 sunZenith  = vec3(0.08, 0.10, 0.26);
        vec3 baseSky = mix(sunHorizon, sunMid, smoothstep(0.0, 0.24, height));
        baseSky = mix(baseSky, sunZenith, smoothstep(0.20, 0.68, height));

        vec3 eclipseHorizon = vec3(0.26, 0.03, 0.03);
        vec3 eclipseZenith  = vec3(0.03, 0.008, 0.025);
        vec3 ecSky = mix(eclipseHorizon, eclipseZenith, smoothstep(0.0, 0.55, height));
        vec3 c = mix(baseSky, ecSky, uEclipse);

        // Warm glowing golden-peach sunset horizon glow band
        float horizon = exp(-abs(d.y) * 7.2);
        c += mix(vec3(0.42, 0.18, 0.08), vec3(0.36, 0.05, 0.02), uEclipse) * horizon;

        // Backlit sunset-kissed anime cumulus cloud banks drifting across the sky!
        float swirlAng = atan(d.z, d.x) + uEclipse * (3.2 * (1.0 - height) + skyTime * 0.65);
        vec3 cloudPoint = vec3(cos(swirlAng), d.y * 1.45, sin(swirlAng)) * 3.8 + vec3(skyTime * 0.009, 0., skyTime * 0.005);
        float cloud = noise(cloudPoint) * 0.58 + noise(cloudPoint * 2.3) * 0.28 + noise(cloudPoint * 4.8) * 0.14;
        float cover = smoothstep(0.38, 0.72, cloud) * smoothstep(-0.02, 0.24, d.y);
        float rimBand = smoothstep(0.40, 0.55, cloud) * (1.0 - smoothstep(0.55, 0.72, cloud)) * smoothstep(0.0, 0.30, d.y);
        vec3 cloudDark = mix(vec3(0.22, 0.13, 0.28), vec3(0.06, 0.01, 0.02), uEclipse);
        vec3 cloudRim  = mix(vec3(1.00, 0.56, 0.28), vec3(0.50, 0.08, 0.03), uEclipse);
        c = mix(c, cloudDark, cover * 0.72);
        c += cloudRim * rimBand * (0.72 + uEclipse * 0.65);

        // Luminous Golden Harvest Moon / Sunset Disk rising over the North-East Kyoto peaks!
        vec3 moonDir = normalize(vec3(0.32, 0.26, -0.91));
        float moonDist = length(d - moonDir);
        float disc = 1.0 - smoothstep(0.042, 0.052, moonDist);
        float eclipseCore = (1.0 - smoothstep(0.028, 0.038, length(d - normalize(moonDir + vec3(0.008, 0.005, 0.))))) * uEclipse;
        float corona = exp(-moonDist * 8.5) * (1.0 - cover * 0.45);
        c += vec3(1.0, 0.86, 0.54) * max(0., disc - eclipseCore * 0.90) * (1.0 - cover * 0.45)
           + mix(vec3(0.55, 0.26, 0.12), vec3(0.55, 0.08, 0.02), uEclipse) * corona;

        // Crisp evening stars twinkling high in the indigo zenith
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
 *   A) Swirling 3D Autumn Momiji Maple Leaves (dense near perimeter, levitating during Fox Ult!)
 *   B) Swimming 3D Koi Fish orbiting gracefully inside moonlit perimeter shrine moat ponds (R = 119u)!
 *   C) Warm Tungsten Lantern Reflection Pools on wet Kyoto slate + dynamic Fox Ult crimson bounce!
 *   D) Twinkling Golden Spirit Fireflies / Embers drifting gently above courtyard!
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
        float alpha = (1.0 - smoothstep(0.12, 0.5, d)) * vGlow * 0.78;
        if (alpha < 0.01) discard;
        vec3 col = mix(vec3(1.0, 0.52, 0.22), vec3(1.0, 0.92, 0.52), fract(vPhase * 1.7));
        gl_FragColor = vec4(col, alpha);
      }`,
  }));
  const embers = new THREE.Points(emberGeo, emberMat);
  embers.name = 'ambient-particles';
  embers.frustumCulled = true;
  b.group.add(embers);

  // Rich 3D Drifting Autumn Momiji Maple Leaf Cards (fluttering organically!)
  const leafCount = mobile ? 34 : 78;
  const leafShape = new THREE.Shape();
  leafShape.moveTo(0, 0.50);
  leafShape.lineTo(0.26, 0.16);
  leafShape.lineTo(0.50, 0.08);
  leafShape.lineTo(0.18, -0.15);
  leafShape.lineTo(0.24, -0.46);
  leafShape.lineTo(0, -0.28);
  leafShape.lineTo(-0.24, -0.46);
  leafShape.lineTo(-0.18, -0.15);
  leafShape.lineTo(-0.50, 0.08);
  leafShape.lineTo(-0.26, 0.16);
  leafShape.closePath();
  const leafGeo = b.geo(new THREE.ShapeGeometry(leafShape, 1));
  const leafMat = b.material(new THREE.MeshBasicMaterial({
    color: '#ffffff',
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.88,
    depthWrite: false,
  }));
  const leaves = new THREE.InstancedMesh(leafGeo, leafMat, leafCount);
  leaves.name = 'shrine-drifting-maple-leaves';
  leaves.frustumCulled = true;
  leaves.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 8, 0), RADIUS + 28);
  leaves.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  const leafColors = ['#e03220', '#f45e22', '#f7a428', '#bf221c'];
  for (let i = 0; i < leafCount; i++) {
    leaves.setColorAt(i, new THREE.Color(leafColors[i % leafColors.length]));
  }
  b.group.add(leaves);

  // Living 3D Koi Fish swimming gently in the moonlit perimeter shrine moat (R = 119.5u, outside playable R = 115!)
  const koiCount = mobile ? 8 : 16;
  const koiGeo = b.geo(new THREE.ConeGeometry(0.45, 2.3, 6));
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

  // Warm Tungsten Lantern Reflection Pools on wet perimeter slate!
  const shape = b.geo(new THREE.CircleGeometry(1, mobile ? 14 : 22));
  const poolOpacity = { value: 0.28 };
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
    dummy.scale.set(18, 18, 1);
    dummy.updateMatrix();
    pools.setMatrixAt(i, dummy.matrix);
    pools.setColorAt(i, new THREE.Color('#ffa244'));
  }
  for (let i = 0; i < 4; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 2;
    const r = RADIUS - 11;
    dummy.position.set(Math.cos(a) * r, -0.44, Math.sin(a) * r);
    dummy.rotation.set(-Math.PI / 2, 0, a);
    dummy.scale.set(i === 0 ? 24 : 14, i === 0 ? 16 : 14, 1);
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
      ultLift = ut < 3.15 ? THREE.MathUtils.smoothstep(ut, 0.0, 0.9) : 0;
      if (ut >= 3.12 && ut < 3.38) {
        poolOpacity.value = 0.04;
      } else if (ut >= NUKE_BLAST) {
        const age = ut - NUKE_BLAST;
        blastWave = Math.max(0, 1.0 - age / 1.8);
        poolOpacity.value = 0.28 + blastWave * 0.45;
        bx = foxUlt.impact.x;
        bz = foxUlt.impact.z;
      } else {
        poolOpacity.value = 0.28 + Math.sin(t * 24) * 0.05;
      }
    } else {
      poolOpacity.value = 0.28;
    }
    levitate.value = ultLift;
    updateLiving(t, f.reducedMotion, blastWave, bx, bz, ultLift);
  };
}

export function shrine(b: WorldBuilder) {
  const mobile = b.profile === 'mobile';

  // 1. Lush Golden-Hour Kyoto Mountain Sanctuary Grounds (R = 127..700 — ZERO black empty void!)
  const hillMat = b.material(new THREE.ShaderMaterial({
    uniforms: {},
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
    fragmentShader: `
      varying vec2 vW;
      float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
      float n2(vec2 p) {
        vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(h21(i), h21(i + vec2(1.0, 0.0)), f.x), mix(h21(i + vec2(0.0, 1.0)), h21(i + vec2(1.0, 1.0)), f.x), f.y);
      }
      void main() {
        float r = length(vW);
        float a = atan(vW.y, vW.x);
        float patchN = n2(vW * 0.032) * 0.65 + n2(vW * 0.095) * 0.35;
        // Rich Kyoto temple moss terrace + warm fallen autumn maple leaf beds + pale stone garden walkway!
        vec3 mossGreen = vec3(0.11, 0.22, 0.13);
        vec3 forestDeep = vec3(0.09, 0.15, 0.14);
        vec3 autumnCarpet = vec3(0.46, 0.18, 0.11);
        vec3 stoneWalk = vec3(0.24, 0.22, 0.28);

        vec3 col = mix(forestDeep, mossGreen, smoothstep(0.30, 0.72, patchN));
        float leafPatch = smoothstep(0.56, 0.80, n2(vW * 0.055 + vec2(8.2, 3.1)));
        col = mix(col, autumnCarpet, leafPatch * 0.62);

        // Outer sanctuary stone walkway ring immediately outside the Koi moat (R = 126..140)
        float walkRing = smoothstep(125.0, 127.5, r) * (1.0 - smoothstep(138.0, 143.0, r));
        float walkPave = smoothstep(0.12, 0.24, abs(fract(a * 24.0 / 6.2831853) - 0.5));
        col = mix(col, stoneWalk * (0.82 + 0.18 * walkPave), walkRing * 0.82);

        // Warm golden lantern spill pools ringing the walkway every 15 degrees
        float lAng = mod(a + 3.14159265, 0.261799) - 0.1309;
        float lDist = length(vec2(r - 133.0, lAng * 133.0));
        col += vec3(0.72, 0.36, 0.12) * exp(-lDist * 0.12) * 0.52;

        // Warm atmospheric sunset-violet valley mist blending seamlessly into the mountain horizon!
        float valleyMist = smoothstep(185.0, 420.0, r);
        vec3 mistCol = mix(vec3(0.32, 0.18, 0.30), vec3(0.58, 0.28, 0.22), 0.45 + 0.35 * sin(a - 0.6));
        col = mix(col, mistCol, valleyMist * 0.82);

        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  }));
  const outsideRing = new THREE.Mesh(b.geo(new THREE.RingGeometry(RADIUS + 11.2, 680, mobile ? 48 : 80)), hillMat);
  outsideRing.name = 'shrine-kyoto-hillside';
  outsideRing.rotation.x = -Math.PI / 2;
  outsideRing.position.y = -0.74;
  b.group.add(outsideRing);

  // 1b. 360-Degree Layered Kyoto Sunset Mountain Range Silhouette encircling the horizon (ZERO void!)
  const mtGeo = b.geo(new THREE.CylinderGeometry(330, 350, 96, mobile ? 48 : 84, 6, true));
  const mtPos = mtGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < mtPos.count; i++) {
    const x = mtPos.getX(i);
    const y = mtPos.getY(i);
    const z = mtPos.getZ(i);
    const ang = Math.atan2(z, x);
    const topFrac = Math.max(0, (y + 48) / 96);
    const ridge =
      Math.sin(ang * 5.0 + 0.4) * 22
      + Math.cos(ang * 11.0 - 1.2) * 12
      + Math.sin(ang * 19.0 + 2.1) * 6;
    mtPos.setY(i, -6 + topFrac * (68 + ridge));
  }
  mtGeo.computeVertexNormals();
  const mtMat = b.material(new THREE.ShaderMaterial({
    side: THREE.BackSide,
    transparent: true,
    depthWrite: false,
    fog: false,
    uniforms: {},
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
      varying vec2 vUv;
      varying vec3 vWorld;
      void main() {
        float h = clamp(vUv.y, 0.0, 1.0);
        float a = atan(vWorld.z, vWorld.x);
        float sunSide = 0.5 + 0.5 * cos(a + 1.2);
        vec3 baseMist = mix(vec3(0.36, 0.20, 0.34), vec3(0.68, 0.34, 0.22), sunSide * 0.65);
        vec3 peakCol  = mix(vec3(0.14, 0.12, 0.26), vec3(0.32, 0.18, 0.28), sunSide * 0.55);
        vec3 col = mix(baseMist, peakCol, smoothstep(0.05, 0.85, h));
        // Warm golden sunset rim lighting kissing the Kyoto mountain ridge!
        float rim = smoothstep(0.84, 0.99, h);
        col += vec3(0.92, 0.44, 0.20) * rim * (0.45 + 0.55 * sunSide);
        float alpha = smoothstep(0.0, 0.08, h) * (1.0 - smoothstep(0.985, 1.0, h));
        gl_FragColor = vec4(col, alpha * 0.96);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  }));
  const mountainRing = new THREE.Mesh(mtGeo, mtMat);
  mountainRing.name = 'shrine-kyoto-mountains';
  b.group.add(mountainRing);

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
        float rip = sin(r * 2.4 - uTime * 2.1 + sin(a * 12.0) * 1.4) * 0.5 + 0.5;
        float spec = pow(rip, 3.5) * 0.34;
        // Luminous sunset-reflecting emerald-indigo Koi moat water!
        vec3 deep = vec3(0.055, 0.115, 0.185);
        vec3 sunsetRefl = vec3(0.68, 0.34, 0.24);
        vec3 col = mix(deep, sunsetRefl, rip * 0.24 + spec * 0.65);
        col += vec3(0.55, 0.26, 0.10) * smoothstep(118.0, 126.5, r) * 0.42;
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }));
  const moatMesh = new THREE.Mesh(b.geo(new THREE.RingGeometry(RADIUS + 0.1, RADIUS + 12.0, mobile ? 48 : 80)), moatMat);
  moatMesh.name = 'shrine-koi-moat';
  moatMesh.rotation.x = -Math.PI / 2;
  moatMesh.position.y = -0.64;
  b.group.add(moatMesh);

  // 2. INFINITE-RESOLUTION Procedural Analytical Wet Kyoto Slate Flagstone Floor (ZERO BLUR!)
  const floorShader = createKyotoFlagstoneMaterial(b);
  const floorGrp = new THREE.Group();
  floorGrp.name = 'shrine-kyoto-courtyard-floor-group';
  const floorMesh = new THREE.Mesh(b.geo(new THREE.CircleGeometry(RADIUS + 0.5, mobile ? 48 : 80)), floorShader.mat);
  floorMesh.name = 'shrine-kyoto-courtyard-floor';
  floorMesh.rotation.x = -Math.PI / 2;
  floorMesh.position.y = -0.49;
  floorGrp.add(floorMesh);
  b.group.add(floorGrp);

  b.moving(floorGrp, f => {
    const t = f.reducedMotion ? 0 : f.time;
    floorShader.uTime.value = t;
    moatTime.value = t;
    const ut = f.ultimate?.time ?? 0;
    floorShader.uFlash.value = f.ultimate && !f.reducedMotion && ut >= NUKE_BLAST
      ? Math.max(0, 1 - (ut - NUKE_BLAST) / 1.4)
      : 0;
  });

  // 3. Dedicated ULTRA-SHARP 3D Inset Bronze Kitsune-Lotus Sanctuary Medallion (R = 14.8u ONLY!)
  const medTex = b.texture(createSacredMedallionTexture(mobile));
  const medMat = b.material(new THREE.MeshBasicMaterial({ color: '#ffffff', map: medTex }));
  const medMesh = new THREE.Mesh(b.geo(new THREE.CircleGeometry(14.8, mobile ? 40 : 64)), medMat);
  medMesh.name = 'shrine-central-medallion';
  medMesh.rotation.x = -Math.PI / 2;
  medMesh.position.y = -0.475;
  b.group.add(medMesh);

  // Crisp subtle 3D bronze collar rings framing the medallion flush on the slate
  const bronzeRimMat = b.material(new THREE.MeshToonMaterial({ color: '#a8804a' }));
  for (const [rad, tube] of [[14.85, 0.22], [11.2, 0.14]] as const) {
    const ring = new THREE.Mesh(b.geo(new THREE.TorusGeometry(rad, tube, 6, mobile ? 36 : 64)), bronzeRimMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = -0.46;
    b.group.add(ring);
  }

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
        gl_FragColor = vec4(0.24, 0.28, 0.44, band * wisp * 0.24);
      }`,
  }));
  const mistMesh = new THREE.Mesh(b.geo(new THREE.PlaneGeometry((RADIUS + 64) * 2, (RADIUS + 64) * 2)), mistMat);
  mistMesh.name = 'shrine-perimeter-mist';
  mistMesh.rotation.x = -Math.PI / 2;
  mistMesh.position.y = 0.65;
  b.group.add(mistMesh);

  // 5. Volumetric Slanted Twilight Moonbeams descending softly near North Torii & Haiden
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
          gl_FragColor = vec4(0.55, 0.68, 0.96, hFade * sFade * sFade * 0.085);
        }`,
    }));
    const beamGeo = b.geo(new THREE.CylinderGeometry(3.8, 12.5, 52, 16, 1, true));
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

  // A. HERO NORTH MYOJIN TORII GATE + REPRESENTATIVE V5 HYBRID PBR PILOT SECTION
  {
    const g = b.landmark('shrine-torii-0', 0, -(RADIUS + 19), 0);
    clusters[quadrantFor(-Math.PI / 2)].add(g);
    const v5Torii = pilotV5Assets.shrinePart('Pilot_ToriiGate');
    const v5Stone = pilotV5Assets.shrinePart('Pilot_FlagstoneStonework');
    const v5Maple = pilotV5Assets.shrinePart('Pilot_JapaneseMaple');
    const v5Lantern = pilotV5Assets.shrinePart('Pilot_StoneLantern');
    const v5Shrine = pilotV5Assets.shrinePart('Pilot_ShrineSection');
    if (v5Torii && v5Stone && v5Maple && v5Lantern && v5Shrine) {
      // Representative v5 Hybrid Asset-Production Pilot Showcase (North Threshold ONLY)
      // Placed cleanly outside playable arena radius (r >= RADIUS + 5.5) with uniform metric scale (2.15x)!
      g.userData.pilotBuilding = 'shrine-v5-hybrid-pbr';
      const S = 2.15;

      const stoneInst = v5Stone.clone(true);
      stoneInst.scale.setScalar(S);
      // Center terrace behind torii threshold so front granite steps sit at r ≈ RADIUS + 7.5 (zero playable intrusion!)
      stoneInst.position.set(0, -0.52, -3.5);
      g.add(stoneInst);

      const toriiInst = v5Torii.clone(true);
      toriiInst.scale.setScalar(S * 1.08);
      toriiInst.position.set(0, 0.25, -4.5);
      g.add(toriiInst);

      const shrineInst = v5Shrine.clone(true);
      shrineInst.scale.setScalar(S * 1.12);
      shrineInst.position.set(11.2, -0.48, -14.5);
      shrineInst.rotation.y = -0.34;
      g.add(shrineInst);

      // Primary Hero Japanese Maple Tree (Poly Haven CC0 gnarled trunk + ambientCG CC0 Momiji leaf cards)
      const mapleLeft = v5Maple.clone(true);
      mapleLeft.scale.setScalar(S * 1.18);
      mapleLeft.position.set(-12.4, -0.20, -5.8);
      mapleLeft.rotation.y = 0.42;
      g.add(mapleLeft);

      // Flanking Carved Mossy Kyoto Granite Stone Lanterns (M3-org CC0 + warm tungsten core)
      for (const [lx, lz, rot] of [[-7.6, 3.6, 0.25], [7.6, 3.6, -0.25]] as const) {
        const lanInst = v5Lantern.clone(true);
        lanInst.scale.setScalar(S);
        lanInst.position.set(lx, 0.24, lz);
        lanInst.rotation.y = rot;
        g.add(lanInst);
      }

      // Warm Kyoto twilight accent light illuminating the North Threshold PBR normal maps & wet flagstones
      if (!mobile) {
        const warmKey = new THREE.PointLight('#ff9f4a', 145, 58, 1.5);
        warmKey.position.set(0, 7.8, 3.2);
        g.add(warmKey);
      }
      b.shadow(g, 0, -4.5, 16, 11);
    } else if (toriiProto) {
      g.userData.pilotBuilding = 'shrine-v3';
      const inst = b.imported(toriiProto, g);
      inst.scale.setScalar(1.42);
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
      b.shadow(g, 0, 0, 6 * s, 6 * s);
    } else {
      const s = 1.5 + (i % 3) * 0.4;
      b.part(g, 'cylinder', '#332624', 0, 5.2 * s, 0, 0.65 * s, 10.5 * s, 0.65 * s, 'wood');
      b.part(g, 'ball', '#c82c22', 0, 10.5 * s, 0, 4.4 * s, 2.2 * s, 4.2 * s, 'foliage');
      b.part(g, 'ball', '#e85a24', 1.4 * s, 12.2 * s, -0.8 * s, 3.2 * s, 1.7 * s, 3.0 * s, 'foliage');
      b.shadow(g, 0, 0, 5 * s, 5 * s);
    }
  }

  // G. DENSE 360-DEGREE SCULPTED MULTI-TIER JAPANESE MAPLE & KYOTO CEDAR FOREST RING + CHŌCHIN FESTIVAL LANTERN WALKWAY
  const forestCount = mobile ? 24 : 44;
  const trunkGeo = b.geo(new THREE.CylinderGeometry(0.42, 0.78, 12.0, 6));
  trunkGeo.translate(0, 6.0, 0);
  // Sculpted 3-tier Japanese Momiji / Pagoda Pine foliage silhouette (NO toy lollipop spheres!)
  const tier1 = new THREE.ConeGeometry(6.8, 3.8, 7); tier1.translate(0, 9.6, 0);
  const tier2 = new THREE.ConeGeometry(5.6, 3.4, 7); tier2.translate(0.9, 12.6, -0.5);
  const tier3 = new THREE.ConeGeometry(4.0, 2.8, 7); tier3.translate(-0.7, 15.2, 0.6);
  const mergedCanopy = mergeGeometries([tier1, tier2, tier3], false)!;
  tier1.dispose(); tier2.dispose(); tier3.dispose();
  const canopyGeo = b.geo(mergedCanopy);
  const forestTrunkMat = b.material(new THREE.MeshToonMaterial({ color: '#3b2824' }));
  const forestCanopyMat = b.material(new THREE.MeshToonMaterial({ color: '#ffffff' }));
  const forestTrunks = new THREE.InstancedMesh(trunkGeo, forestTrunkMat, forestCount);
  const forestCanopies = new THREE.InstancedMesh(canopyGeo, forestCanopyMat, forestCount);
  forestTrunks.name = 'shrine-forest-trunks';
  forestCanopies.name = 'shrine-forest-canopies';
  forestTrunks.frustumCulled = forestCanopies.frustumCulled = true;
  forestTrunks.boundingSphere = forestCanopies.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 12, 0), RADIUS + 135);
  const fDummy = new THREE.Object3D();
  const autumnColors = ['#d43222', '#eb5c24', '#f29a28', '#224634', '#be2424', '#2c543a'];
  for (let i = 0; i < forestCount; i++) {
    const a = (i / forestCount) * Math.PI * 2 + (i % 2) * 0.04;
    // Keep cardinal North/East/South/West Torii approaches open while filling the entire surrounding hillside!
    const nearCardinal = Math.abs(Math.sin(a * 2)) < 0.16;
    const r = RADIUS + (nearCardinal ? 54 : 38) + (i % 4) * 16 + ((i * 7) % 13);
    const s = 1.15 + (i % 4) * 0.34;
    fDummy.position.set(Math.cos(a) * r, -0.7, Math.sin(a) * r);
    fDummy.rotation.set(0, a * 2.1 + i, 0);
    fDummy.scale.set(s, s * (0.92 + (i % 3) * 0.22), s);
    fDummy.updateMatrix();
    forestTrunks.setMatrixAt(i, fDummy.matrix);
    forestCanopies.setMatrixAt(i, fDummy.matrix);
    forestCanopies.setColorAt(i, new THREE.Color(autumnColors[i % autumnColors.length]));
  }
  b.group.add(forestTrunks, forestCanopies);

  // 24 Glowing Vermilion-Gold Festival Chōchin Lanterns + 16 Floating Moat Water Lanterns (Tōrō Nagashi)
  const chochinCount = mobile ? 16 : 24;
  const chochinGeo = b.geo(new THREE.SphereGeometry(1.15, 8, 6));
  chochinGeo.scale(0.82, 1.35, 0.82);
  const chochinMat = b.material(new THREE.MeshBasicMaterial({ color: '#ffae52' }));
  const chochins = new THREE.InstancedMesh(chochinGeo, chochinMat, chochinCount + 16);
  chochins.name = 'shrine-festival-lanterns';
  chochins.frustumCulled = true;
  chochins.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 6, 0), RADIUS + 32);
  for (let i = 0; i < chochinCount; i++) {
    const a = ((i + 0.5) / chochinCount) * Math.PI * 2;
    const r = RADIUS + 16.5;
    fDummy.position.set(Math.cos(a) * r, 5.2, Math.sin(a) * r);
    fDummy.rotation.set(0, a, 0);
    fDummy.scale.setScalar(1.0);
    fDummy.updateMatrix();
    chochins.setMatrixAt(i, fDummy.matrix);
  }
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2 + 0.14;
    const r = RADIUS + 6.2 + (i % 3) * 1.4;
    fDummy.position.set(Math.cos(a) * r, -0.34, Math.sin(a) * r);
    fDummy.rotation.set(0, a, 0);
    fDummy.scale.set(0.75, 0.55, 0.75);
    fDummy.updateMatrix();
    chochins.setMatrixAt(chochinCount + i, fDummy.matrix);
  }
  b.group.add(chochins);

  // H. DISTANT ILLUMINATED 5-STORY KYOTO PAGODAS rising above the autumn forest hills around the horizon!
  const pagodaAngles = mobile ? [-Math.PI * 0.62, -Math.PI * 0.34, Math.PI * 0.25] : [-Math.PI * 0.64, -Math.PI * 0.34, -Math.PI * 0.12, Math.PI * 0.22, Math.PI * 0.56, Math.PI * 0.82];
  for (let i = 0; i < pagodaAngles.length; i++) {
    const a = pagodaAngles[i];
    const r = RADIUS + 86 + (i % 2) * 24;
    const pGroup = b.landmark(`shrine-pagoda-${i}`, Math.cos(a) * r, Math.sin(a) * r, -a);
    clusters[quadrantFor(a)].add(pGroup);
    buildDistantPagoda(b, pGroup, 1.05 + (i % 2) * 0.28);
  }

  // H. Drifting Twilight Spirit Lanterns orbiting high outside the wall (6 mobile / 12 desktop)
  const spiritCount = mobile ? 6 : 12;
  b.backgroundActors += spiritCount;
  const spiritRoot = new THREE.Group();
  spiritRoot.name = 'shrine-spirit-lanterns';
  const lanternMesh = new THREE.InstancedMesh(
    b.geo(new THREE.OctahedronGeometry(0.92, 0)),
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
