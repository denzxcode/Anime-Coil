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
  kind: CinematicKind;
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
  zeroG: boolean;
}

const KIND_INDEX: Record<CinematicKind, number> = {
  fox: 0,
  spirit: 1,
  skybreaker: 2,
  purple: 3,
};

const dummy = new THREE.Object3D();
const tmpColor = new THREE.Color();

/** Multi-octave Voronoi-fractured crater/scar shader tailored per character. */
function createCraterMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -3,
    uniforms: {
      uTime: { value: 0 },
      uAge: { value: 0 },
      uDuration: { value: 12.5 },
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
          // Kitsu (Fox): charred obsidian crater with glowing magma fissures
          float emberPulse = 0.8 + 0.2 * sin(uTime * 3.2 - wr * 6.0);
          vec3 soot = vec3(0.045, 0.038, 0.048);
          vec3 ashLip = vec3(0.16, 0.13, 0.15);
          vec3 magma = mix(vec3(0.92, 0.24, 0.05), vec3(1.0, 0.84, 0.34), clamp(core + allCracks * 0.45, 0.0, 1.0));
          col = mix(soot, ashLip, lip * 0.7);
          col = mix(col, magma * emberPulse * 1.4, clamp((allCracks * 1.15 + core * 0.42) * heat, 0.0, 1.0));
          alpha = basin * 0.84 + allCracks * heat * 0.35;
        } else if (uKind < 1.5) {
          // Kairo (Spirit Bomb): vitrified cobalt crystal basin with concentric pulsing azure arcs
          float wave = 0.55 + 0.45 * sin(wr * 18.0 - uTime * 5.0);
          float hexRing = smoothstep(0.06, 0.0, abs(fract(wr * 3.5) - 0.5)) * smoothstep(0.92, 0.18, wr);
          vec3 glass = vec3(0.05, 0.12, 0.26);
          vec3 plasma = mix(vec3(0.16, 0.80, 1.0), vec3(0.92, 0.99, 1.0), wave * core + hexRing * 0.4);
          col = mix(glass, plasma * 1.4, clamp((allCracks * 1.0 + hexRing * 0.85 + core * 0.55) * heat, 0.0, 1.0));
          alpha = basin * 0.78 + (lip * 0.38 + hexRing * 0.32) * heat;
        } else if (uKind < 2.5) {
          // Pomu (Skybreaker): bold manga black-ink cracked impact crater + bright chalk shock rim
          float inkCrack = step(0.28, allCracks);
          float spokes = step(0.84, abs(cos(ang * 8.0))) * smoothstep(0.88, 0.20, wr) * smoothstep(0.12, 0.32, wr);
          vec3 slab = vec3(0.18, 0.16, 0.20);
          vec3 ink = vec3(0.02, 0.015, 0.03);
          vec3 chalk = vec3(0.98, 0.95, 0.86);
          col = mix(slab, ink, clamp(inkCrack + spokes * 0.75, 0.0, 1.0));
          col = mix(col, chalk, lip * (0.58 + 0.36 * heat));
          alpha = basin * 0.84 + inkCrack * 0.22;
        } else {
          // Shiro (Hollow Purple): pitch-black reality erasure pit + diagonal crimson-violet dimensional crack
          float slashDist = abs(p.y * 0.78 - p.x * 0.62 + sin(p.x * 12.0) * 0.045);
          float riftLine = (1.0 - smoothstep(0.02, 0.11, slashDist)) * smoothstep(0.98, 0.35, r);
          float swirl = sin(ang * 4.0 + wr * 8.0 - uTime * 2.5) * 0.5 + 0.5;
          vec3 voidPit = vec3(0.014, 0.008, 0.028);
          vec3 rift = mix(vec3(0.58, 0.20, 1.0), vec3(1.0, 0.22, 0.58), swirl);
          col = mix(voidPit, rift * (1.05 + heat * 0.6), clamp(allCracks * 0.9 + lip * 0.85 + riftLine * 1.25, 0.0, 1.0));
          alpha = basin * 0.90 + (lip * 0.45 + riftLine * 0.65) * heat;
        }

        alpha *= fadeIn * fadeOut;
        if (alpha < 0.01) discard;
        gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.94));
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
        float life = clamp(uAge / 1.45, 0.0, 1.0);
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
        vec3 col = mix(uColorMid, uColorCore, smoothstep(0.28, 0.88, (1.0 - vUv.y) * 0.75 + strand * 0.35 + fresnel * 0.2));
        col = mix(col, uColorTip, smoothstep(0.58, 0.96, vUv.y));
        float alpha = (0.42 + strand * 0.36 + fresnel * 0.32) * tipErode * baseFade * lifeFade;
        if (alpha < 0.015) discard;
        gl_FragColor = vec4(col * 1.35, clamp(alpha, 0.0, 0.92));
      }
    `,
  });
}

/** Kairo (Spirit Bomb): Orbital Heavenly Plasma Beam Column shader. */
function createSpiritBeamMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: { uTime: { value: 0 }, uAge: { value: 0 } },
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
      uniform float uAge;
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewPos;
      void main() {
        float life = clamp(uAge / 2.2, 0.0, 1.0);
        float ndv = abs(dot(normalize(vNormalView), normalize(vViewPos)));
        float flutes = sin(vUv.x * 37.699 + uTime * 14.0) * 0.5 + 0.5;
        float fallStreak = sin(vUv.y * 16.0 + uTime * 22.0) * 0.5 + 0.5;
        float fade = smoothstep(0.0, 0.06, life) * smoothstep(1.0, 0.32, life);
        vec3 cyan = vec3(0.16, 0.78, 1.0);
        vec3 whiteCore = vec3(0.95, 0.99, 1.0);
        vec3 col = mix(cyan, whiteCore, clamp(ndv * 0.8 + fallStreak * 0.25, 0.0, 1.0));
        float alpha = (0.48 + flutes * 0.28 + ndv * 0.34) * fade * smoothstep(1.0, 0.78, vUv.y);
        if (alpha < 0.015) discard;
        gl_FragColor = vec4(col * 1.45, clamp(alpha, 0.0, 0.95));
      }
    `,
  });
}

/** Kairo (Spirit Bomb): Smooth Celestial-Blue Layered Plasma Shock Dome (zero faceted 10-sided polygons or square grids!). */
function createSpiritDomeMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: { uTime: { value: 0 }, uAge: { value: 0 } },
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewPos;
      varying vec3 vLocalDir;
      void main() {
        vUv = uv;
        vLocalDir = normalize(position);
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vViewPos = -mv.xyz;
        vNormalView = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uAge;
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewPos;
      varying vec3 vLocalDir;
      void main() {
        float life = clamp(uAge / 1.95, 0.0, 1.0);
        float ndv = clamp(abs(dot(normalize(vNormalView), normalize(vViewPos))), 0.0, 1.0);
        float fresnel = pow(1.0 - ndv, 2.0);
        // Smooth flowing celestial plasma ripples & concentric radiant pulse bands
        float swirl = sin(vLocalDir.x * 7.5 + vLocalDir.z * 6.5 - uTime * 3.8 + sin(vLocalDir.y * 8.0) * 0.9) * 0.5 + 0.5;
        float harmonic = pow(0.5 + 0.5 * sin(vLocalDir.y * 18.0 - uTime * 9.5), 4.0);
        float baseRim = smoothstep(0.0, 0.14, vLocalDir.y) * smoothstep(0.38, 0.02, vLocalDir.y);
        float fade = smoothstep(0.0, 0.06, life) * smoothstep(1.0, 0.25, life);
        vec3 deepCobalt = vec3(0.06, 0.36, 0.95);
        vec3 celestialCyan = vec3(0.24, 0.86, 1.0);
        vec3 radiantWhite = vec3(0.92, 0.99, 1.0);
        vec3 col = mix(deepCobalt, celestialCyan, clamp(swirl * 0.65 + fresnel * 0.45, 0.0, 1.0));
        col = mix(col, radiantWhite, clamp(fresnel * 0.78 + harmonic * 0.48 + baseRim * 0.65, 0.0, 1.0));
        float alpha = (0.08 + fresnel * 0.68 + harmonic * 0.22 + baseRim * 0.42) * fade;
        if (alpha < 0.015) discard;
        gl_FragColor = vec4(col * 1.28, clamp(alpha, 0.0, 0.86));
      }
    `,
  });
}

/** High-subdivision 3D noise-displaced volumetric fireball / plasma / cloud / void core shader! */
function createVolumetricCoreMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.FrontSide,
    uniforms: {
      uTime: { value: 0 },
      uAge: { value: 0 },
      uKind: { value: 0 },
    },
    vertexShader: `
      uniform float uTime;
      uniform float uAge;
      uniform float uKind;
      varying vec3 vNormalView;
      varying vec3 vViewPos;
      varying vec3 vLocalDir;
      varying float vDisp;
      float smoothTurb(vec3 p) {
        float n = sin(p.x * 2.4 + uTime * 3.2) * cos(p.y * 2.2 - uTime * 2.6) * sin(p.z * 2.5 + uTime * 2.9);
        n += 0.45 * sin(p.x * 4.5 - uTime * 4.1 + p.z * 3.8) * cos(p.y * 4.2 + uTime * 3.4);
        return n;
      }
      void main() {
        vec3 dir = normalize(position);
        vLocalDir = dir;
        float d = smoothTurb(dir * 1.65 + vec3(uKind * 1.7));
        vDisp = d * 0.5 + 0.5;
        float amp = uKind > 2.5 ? 0.042 : (uKind > 0.5 && uKind < 1.5 ? 0.028 : 0.068);
        vec3 displaced = position + normal * (d * amp);
        vec4 mv = modelViewMatrix * vec4(displaced, 1.0);
        vViewPos = -mv.xyz;
        vNormalView = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uAge;
      uniform float uKind;
      varying vec3 vNormalView;
      varying vec3 vViewPos;
      varying vec3 vLocalDir;
      varying float vDisp;
      float fbm3(vec3 p) {
        float a = sin(p.x * 4.1 + uTime * 4.5) * cos(p.y * 3.9 - uTime * 3.8) * sin(p.z * 4.3 + uTime * 4.1);
        float b = sin(p.x * 8.6 - uTime * 6.2 + p.z * 7.2) * cos(p.y * 8.1 + uTime * 5.4);
        float c = cos(p.x * 15.2 + p.y * 14.0 - p.z * 16.4 + uTime * 8.5);
        return (a * 0.55 + b * 0.30 + c * 0.15) * 0.5 + 0.5;
      }
      void main() {
        float life = clamp(uAge / 2.2, 0.0, 1.0);
        float ndv = abs(dot(normalize(vNormalView), normalize(vViewPos)));
        float fresnel = pow(1.0 - ndv, 1.45);
        float heat = clamp(1.0 - life * 0.82, 0.0, 1.0);
        float fade = smoothstep(0.0, 0.05, life) * smoothstep(1.0, 0.38, life);
        float volNoise = fbm3(vLocalDir * 2.1 + vec3(uKind * 2.3));
        float turb = mix(vDisp, volNoise, 0.65);

        vec3 col;
        float alpha = fade * (0.76 + fresnel * 0.24);
        if (uKind < 0.5) {
          // Kitsu (Fox): Blinding white-gold plasma -> roaring molten orange-crimson fire -> dark smoke billows
          vec3 smoke = vec3(0.14, 0.05, 0.06);
          vec3 fire = vec3(1.0, 0.34, 0.05);
          vec3 hot = vec3(1.0, 0.96, 0.68);
          float band = clamp(turb * 0.68 + ndv * 0.32 + heat * 0.35 - 0.18, 0.0, 1.0);
          col = mix(smoke, fire * 1.38, smoothstep(0.18, 0.56, band));
          col = mix(col, hot * 1.65, smoothstep(0.58, 0.90, band));
        } else if (uKind < 1.5) {
          // Kairo (Spirit Bomb): Blinding ice-white plasma core -> silky feathered electric cyan corona (zero polygonal rim!)
          vec3 deep = vec3(0.06, 0.44, 1.0);
          vec3 cyan = vec3(0.26, 0.90, 1.0);
          vec3 core = vec3(0.96, 1.0, 1.0);
          float band = clamp(turb * 0.45 + ndv * 0.55 + heat * 0.25, 0.0, 1.0);
          col = mix(deep, cyan * 1.32, smoothstep(0.18, 0.58, band));
          col = mix(col, core * 1.55, smoothstep(0.60, 0.90, band));
          float softRim = smoothstep(0.02, 0.34, ndv);
          alpha = fade * softRim * (0.72 + fresnel * 0.22);
        } else if (uKind < 2.5) {
          // Pomu (Skybreaker): High-contrast obsidian-crimson Haki implosion core + cel shock-dust contour (zero camo!)
          vec3 inkCore = vec3(0.05, 0.025, 0.06);
          vec3 crimsonHaki = vec3(0.95, 0.10, 0.22);
          vec3 ivoryDust = vec3(0.96, 0.92, 0.88);
          vec3 shadowDust = vec3(0.32, 0.24, 0.34);
          float dustBand = step(0.52, ndv * 0.65 + turb * 0.35);
          col = mix(shadowDust, ivoryDust, dustBand * (1.0 - heat * 0.45));
          col = mix(col, crimsonHaki * 1.4, smoothstep(0.28, 0.72, fresnel) * (0.45 + 0.55 * heat));
          col = mix(col, inkCore, smoothstep(0.68, 0.90, fresnel) * 0.92);
          alpha = fade * (0.72 + fresnel * 0.28);
        } else {
          // Shiro (Hollow Purple): Pitch-black void singularity ringed by blazing violet-magenta lensing
          vec3 blackVoid = vec3(0.012, 0.004, 0.028);
          vec3 violet = vec3(0.62, 0.16, 1.0);
          vec3 magenta = vec3(1.0, 0.28, 0.72);
          col = mix(blackVoid, violet * 1.45, smoothstep(0.26, 0.70, fresnel + turb * 0.22));
          col = mix(col, magenta * 1.75, smoothstep(0.62, 0.94, fresnel));
        }
        if (alpha < 0.02) discard;
        gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.94));
      }
    `,
  });
}

/** Pomu (Skybreaker): Smooth billowing 3D fBM-displaced Manga Cloud-Billow Torus Crown (ZERO blocky polygons!). */
function createSkybreakerCloudMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.FrontSide,
    uniforms: { uTime: { value: 0 }, uAge: { value: 0 } },
    vertexShader: `
      uniform float uTime;
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewPos;
      varying float vPuff;
      void main() {
        vUv = uv;
        float puff = sin(uv.x * 37.699 + uTime * 2.5) * cos(uv.y * 18.849 - uTime * 2.0) * 0.5 + 0.5;
        float puff2 = sin(uv.x * 75.398 - uv.y * 12.566 + uTime * 4.0) * 0.5 + 0.5;
        vPuff = puff * 0.7 + puff2 * 0.3;
        vec3 displaced = position + normal * (vPuff * 0.16);
        vec4 mv = modelViewMatrix * vec4(displaced, 1.0);
        vViewPos = -mv.xyz;
        vNormalView = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      uniform float uAge;
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewPos;
      varying float vPuff;
      void main() {
        float life = clamp(uAge / 2.25, 0.0, 1.0);
        vec3 n = normalize(vNormalView);
        vec3 v = normalize(vViewPos);
        float ndl = dot(n, normalize(vec3(0.35, 0.88, 0.32))) * 0.5 + 0.5;
        float ndv = abs(dot(n, v));
        // Smooth anime sakuga cloud shading with crisp dark outline rim
        vec3 highlight = vec3(1.0, 0.98, 0.94);
        vec3 mid = vec3(0.90, 0.85, 0.82);
        vec3 shadow = vec3(0.68, 0.62, 0.66);
        vec3 ink = vec3(0.09, 0.07, 0.13);
        float lit = ndl * 0.7 + vPuff * 0.3;
        vec3 col = lit > 0.68 ? highlight : (lit > 0.42 ? mid : shadow);
        if (ndv < 0.24) col = ink;
        float alpha = smoothstep(0.0, 0.05, life) * smoothstep(1.0, 0.45, life) * 0.94;
        if (alpha < 0.02) discard;
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
}

/** Pomu (Skybreaker): Bold Cel-Shaded Concentric Haki Impact Rings & Shock Collar (ZERO flat MS-Paint triangles!). */
function createSkybreakerRingMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: { uAge: { value: 0 }, uTime: { value: 0 } },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uAge;
      uniform float uTime;
      varying vec2 vUv;
      void main() {
        vec2 p = vUv * 2.0 - 1.0;
        float r = length(p);
        if (r > 1.0) discard;
        float ang = atan(p.y, p.x);
        float life = clamp(uAge / 1.55, 0.0, 1.0);
        float fade = smoothstep(0.0, 0.05, life) * (1.0 - smoothstep(0.35, 1.0, life));

        // Concentric crisp cel-shaded shock rings + bold black ink borders + radial Conqueror's Haki streaks
        float wobble = 0.016 * sin(ang * 12.0 + uTime * 3.0);
        float wr = r + wobble;
        float outerInk = smoothstep(0.99, 0.96, wr) * smoothstep(0.86, 0.89, wr);
        float crimsonRing = smoothstep(0.95, 0.92, wr) * smoothstep(0.78, 0.82, wr);
        float innerIvory = smoothstep(0.68, 0.65, wr) * smoothstep(0.56, 0.60, wr);
        float innerInk = smoothstep(0.70, 0.67, wr) * smoothstep(0.64, 0.66, wr);
        float streaks = pow(0.5 + 0.5 * cos(ang * 16.0 - uTime * 2.0), 8.0) * smoothstep(0.45, 0.78, wr) * smoothstep(0.96, 0.82, wr);

        vec3 ink = vec3(0.04, 0.02, 0.05);
        vec3 crimson = vec3(0.94, 0.11, 0.22);
        vec3 ivory = vec3(0.99, 0.94, 0.88);

        vec3 col = crimson;
        col = mix(col, ivory, clamp(innerIvory * 0.95 + streaks * 0.7, 0.0, 1.0));
        col = mix(col, ink, clamp(outerInk * 0.92 + innerInk * 0.88, 0.0, 1.0));
        float alpha = clamp(max(max(outerInk, crimsonRing * 0.92), max(innerIvory * 0.85, max(innerInk * 0.88, streaks * 0.75))), 0.0, 0.94) * fade;
        if (alpha < 0.02) discard;
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
}

/** Pomu (Skybreaker): Sleek Cel-Shaded Haki Pressure Column (replaces flat beige jagged crown). */
function createSkybreakerPillarMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: { uAge: { value: 0 }, uTime: { value: 0 } },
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
      uniform float uAge;
      uniform float uTime;
      varying vec2 vUv;
      varying vec3 vNormalV;
      varying vec3 vViewPos;
      void main() {
        float life = clamp(uAge / 1.45, 0.0, 1.0);
        float ndv = clamp(abs(dot(normalize(vNormalV), normalize(vViewPos))), 0.0, 1.0);
        float fresnel = pow(1.0 - ndv, 1.7);
        float streaks = pow(0.5 + 0.5 * sin(vUv.x * 37.699 + uTime * 8.0), 4.0);
        float vMask = smoothstep(0.0, 0.14, vUv.y) * smoothstep(1.0, 0.28, vUv.y);
        float fade = smoothstep(0.0, 0.06, life) * (1.0 - smoothstep(0.32, 1.0, life));

        vec3 ink = vec3(0.05, 0.02, 0.06);
        vec3 crimson = vec3(0.92, 0.10, 0.22);
        vec3 ivory = vec3(1.0, 0.93, 0.88);
        vec3 col = mix(crimson, ivory, streaks * 0.72);
        col = mix(col, ink, smoothstep(0.58, 0.84, fresnel) * 0.9);
        float alpha = (0.28 + fresnel * 0.62 + streaks * 0.35) * vMask * fade;
        if (alpha < 0.02) discard;
        gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.88));
      }
    `,
  });
}

/** Shiro (Hollow Purple): Gravitational Event-Horizon Black Hole Sphere shader. */
function createPurpleHorizonMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.FrontSide,
    uniforms: { uTime: { value: 0 }, uAge: { value: 0 } },
    vertexShader: `
      varying vec3 vNormalView;
      varying vec3 vViewPos;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vViewPos = -mv.xyz;
        vNormalView = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uAge;
      varying vec3 vNormalView;
      varying vec3 vViewPos;
      void main() {
        float life = clamp(uAge / 2.2, 0.0, 1.0);
        float ndv = abs(dot(normalize(vNormalView), normalize(vViewPos)));
        float rim = pow(1.0 - ndv, 2.4);
        float pulse = 0.78 + 0.22 * sin(uTime * 18.0);
        // Pitch-black void core ringed by blinding magenta-violet gravitational lensing!
        vec3 voidBlack = vec3(0.015, 0.005, 0.032);
        vec3 lens = mix(vec3(0.58, 0.18, 1.0), vec3(1.0, 0.34, 0.76), smoothstep(0.45, 0.92, rim));
        vec3 col = mix(voidBlack, lens * 1.65 * pulse, smoothstep(0.28, 0.88, rim));
        float alpha = smoothstep(0.0, 0.04, life) * smoothstep(1.0, 0.48, life) * 0.96;
        if (alpha < 0.02) discard;
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
}

/** Shiro (Hollow Purple): Colossal Jagged Reality-Erasure Space Rift Slash shader. */
function createPurpleRiftMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: { uTime: { value: 0 }, uAge: { value: 0 } },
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
      varying vec2 vUv;
      void main() {
        float life = clamp(uAge / 2.4, 0.0, 1.0);
        float across = abs(vUv.y - 0.5) * 2.0; // 0 = pitch-black erasure center, 1 = glowing jagged violet edge!
        float ends = smoothstep(0.0, 0.10, vUv.x) * smoothstep(1.0, 0.90, vUv.x);
        float crackle = 0.75 + 0.25 * sin(vUv.x * 42.0 - uTime * 15.0);
        vec3 voidCore = vec3(0.015, 0.004, 0.03);
        vec3 violetEdge = vec3(0.68, 0.22, 1.0);
        vec3 magentaHot = vec3(1.0, 0.32, 0.72);
        vec3 col = mix(voidCore, violetEdge * 1.4, smoothstep(0.32, 0.68, across));
        col = mix(col, magentaHot * 1.7 * crackle, smoothstep(0.68, 0.96, across));
        float alpha = ends * smoothstep(1.0, 0.88, across) * smoothstep(0.0, 0.08, life) * smoothstep(1.0, 0.42, life) * 0.95;
        if (alpha < 0.02) discard;
        gl_FragColor = vec4(col, alpha);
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
 * live gameplay after ANY of the four ultimates — with 4 completely distinct Blender 3D detonations:
 *   - Kitsu (`fox`):        9 colossal arching spectral fox-tail plumes + helical vortex + double Mach-bell shockwaves
 *   - Kairo (`spirit`):     Orbital cyan-white heavenly plasma beam + map-wide geodesic crystal prism dome + hex shards
 *   - Pomu (`skybreaker`):  Stylized cel-shaded manga cloud-billow crown + pleated slam shock cone + 3D comic starburst
 *   - Shiro (`purple`):     Gravitational black-hole implosion + 126u jagged reality-erasure space rift + zero-G void shards
 */
export class UltimateAftermath {
  readonly group = new THREE.Group();
  private profile: DetailProfile = 'desktop';

  private craterGeo = new THREE.PlaneGeometry(118, 118);
  private craters: CraterSlot[] = [];

  // Shared / Kitsu (Fox) meshes
  private pillarGeo: THREE.BufferGeometry = new THREE.CylinderGeometry(3.2, 6.4, 24, 16, 10, true);
  private pillarOwnsGeo = true;
  private pillarMat = createSakugaPillarMaterial();
  private pillarMesh: THREE.Mesh;

  private shockGeo: THREE.BufferGeometry = new THREE.RingGeometry(0.58, 1.0, 64);
  private shockOwnsGeo = true;
  private shockMat = createSakugaShockMaterial();
  private shockMesh: THREE.Mesh;
  private shockMat2 = createSakugaShockMaterial();
  private shockMesh2: THREE.Mesh;

  private tailPlumeGeo: THREE.BufferGeometry = createFallbackNineTailPlume();
  private tailPlumeOwnsGeo = true;
  private tailPlumeMat = createNineTailPlumeMaterial();
  private tailPlumePool: THREE.InstancedMesh;

  // Kairo (Spirit Bomb) unique high-segment smooth celestial meshes (silky smooth at 1280x720!)
  private spiritBeamGeo: THREE.BufferGeometry = new THREE.CylinderGeometry(1.1, 3.2, 42, 32, 6, true);
  private spiritBeamOwnsGeo = true;
  private spiritBeamMat = createSpiritBeamMaterial();
  private spiritBeamMesh: THREE.Mesh;

  private spiritDomeGeo: THREE.BufferGeometry = new THREE.SphereGeometry(1, 56, 24, 0, Math.PI * 2, 0, Math.PI * 0.5);
  private spiritDomeOwnsGeo = true;
  private spiritDomeMat = createSpiritDomeMaterial();
  private spiritDomeMesh: THREE.Mesh;

  // Silky smooth volumetric fBM-displaced core (48x24 = 2,208 tris, zero polygonal silhouette at 38u radius!)
  private volumetricCoreGeo = new THREE.SphereGeometry(1.0, 48, 24);
  private volumetricCoreMat = createVolumetricCoreMaterial();
  private volumetricCoreMesh: THREE.Mesh;

  private readonly lightningBoltCount = 32;
  private readonly lightningSegsPerBolt = 6;
  private lightningPos = new Float32Array(32 * 6 * 2 * 3);
  private lightningGeo = new THREE.BufferGeometry();
  private lightningMat = new THREE.LineBasicMaterial({
    color: '#ffe57f',
    transparent: true,
    opacity: 0.95,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  private lightningLines: THREE.LineSegments;
  private lightningClock = 0;

  // Pomu (Skybreaker) unique meshes — smooth 56-segment shock-dust wall + concentric Haki rings + towering pressure column
  private skyCloudGeo: THREE.BufferGeometry = new THREE.TorusGeometry(0.84, 0.24, 14, 56);
  private skyCloudOwnsGeo = true;
  private skyCloudMat = createSkybreakerCloudMaterial();
  private skyCloudMesh: THREE.Mesh;

  private skyConeGeo: THREE.BufferGeometry = new THREE.CylinderGeometry(1.15, 0.35, 1.0, 28, 4, true);
  private skyConeOwnsGeo = true;
  private skyConeMat = createSkybreakerPillarMaterial();
  private skyConeMesh: THREE.Mesh;

  private skyBurstGeo: THREE.BufferGeometry = new THREE.PlaneGeometry(2.0, 2.0);
  private skyBurstOwnsGeo = true;
  private skyBurstMat = createSkybreakerRingMaterial();
  private skyBurstMesh: THREE.Mesh;

  // Shiro (Hollow Purple) unique meshes
  private purpleHorizonGeo: THREE.BufferGeometry = new THREE.SphereGeometry(1, 24, 16);
  private purpleHorizonOwnsGeo = true;
  private purpleHorizonMat = createPurpleHorizonMaterial();
  private purpleHorizonMesh: THREE.Mesh;

  private purpleRiftGeo: THREE.BufferGeometry = new THREE.PlaneGeometry(2.0, 0.45, 14, 2);
  private purpleRiftOwnsGeo = true;
  private purpleRiftMat = createPurpleRiftMaterial();
  private purpleRiftMesh: THREE.Mesh;

  private sakugaAge = -1;
  private sakugaKind: CinematicKind = 'fox';
  private sakugaOrigin = new THREE.Vector3();

  private plumeGeo = new THREE.IcosahedronGeometry(0.95, 0);
  private plumeMat = new THREE.MeshBasicMaterial({
    color: '#ffffff',
    transparent: true,
    opacity: 0.46,
    depthWrite: false,
  });
  private plumePool: THREE.InstancedMesh;
  private plumes: PlumeParticle[] = [];

  // Per-character debris geometry swaps cleanly on trigger!
  private defaultDebrisGeo: THREE.BufferGeometry = new THREE.DodecahedronGeometry(0.48, 0);
  private foxDebrisGeo?: THREE.BufferGeometry;
  private spiritShardGeo?: THREE.BufferGeometry;
  private purpleShardGeo?: THREE.BufferGeometry;
  private debrisMat = new THREE.MeshToonMaterial({ color: '#ffffff' });
  private debrisPool: THREE.InstancedMesh;
  private debris: DebrisChunk[] = [];

  private readonly maxPlumes = 64;
  private readonly maxDebris = 48;

  constructor(scene?: THREE.Scene) {
    this.group.name = 'ultimate-aftermath';
    this.craterGeo.rotateX(-Math.PI / 2);
    this.pillarGeo.translate(0, 12, 0);
    this.shockGeo.rotateX(-Math.PI / 2);
    this.spiritBeamGeo.translate(0, 19, 0);
    this.skyCloudGeo.rotateX(-Math.PI / 2);
    this.skyConeGeo.translate(0, 0.5, 0);
    this.skyBurstGeo.rotateX(-Math.PI / 2);
    this.purpleRiftGeo.rotateX(-Math.PI / 2);

    this.pillarMesh = new THREE.Mesh(this.pillarGeo, this.pillarMat);
    this.shockMesh = new THREE.Mesh(this.shockGeo, this.shockMat);
    this.shockMesh2 = new THREE.Mesh(this.shockGeo, this.shockMat2);
    this.volumetricCoreMesh = new THREE.Mesh(this.volumetricCoreGeo, this.volumetricCoreMat);
    this.spiritBeamMesh = new THREE.Mesh(this.spiritBeamGeo, this.spiritBeamMat);
    this.spiritDomeMesh = new THREE.Mesh(this.spiritDomeGeo, this.spiritDomeMat);
    this.skyCloudMesh = new THREE.Mesh(this.skyCloudGeo, this.skyCloudMat);
    this.skyConeMesh = new THREE.Mesh(this.skyConeGeo, this.skyConeMat);
    this.skyBurstMesh = new THREE.Mesh(this.skyBurstGeo, this.skyBurstMat);
    this.purpleHorizonMesh = new THREE.Mesh(this.purpleHorizonGeo, this.purpleHorizonMat);
    this.purpleRiftMesh = new THREE.Mesh(this.purpleRiftGeo, this.purpleRiftMat);

    const lAttr = new THREE.BufferAttribute(this.lightningPos, 3);
    lAttr.setUsage(THREE.DynamicDrawUsage);
    this.lightningGeo.setAttribute('position', lAttr);
    this.lightningGeo.setDrawRange(0, 0);
    this.lightningLines = new THREE.LineSegments(this.lightningGeo, this.lightningMat);
    this.lightningLines.visible = false;
    this.lightningLines.frustumCulled = false;
    this.lightningLines.renderOrder = 8;

    for (const m of [
      this.pillarMesh,
      this.shockMesh,
      this.shockMesh2,
      this.volumetricCoreMesh,
      this.spiritBeamMesh,
      this.spiritDomeMesh,
      this.skyCloudMesh,
      this.skyConeMesh,
      this.skyBurstMesh,
      this.purpleHorizonMesh,
      this.purpleRiftMesh,
    ]) {
      m.visible = false;
      m.renderOrder = 6;
    }
    this.shockMesh.renderOrder = this.shockMesh2.renderOrder = 5;
    this.volumetricCoreMesh.renderOrder = 7;

    this.tailPlumePool = new THREE.InstancedMesh(this.tailPlumeGeo, this.tailPlumeMat, 9);
    this.tailPlumePool.count = 0;
    this.tailPlumePool.visible = false;
    this.tailPlumePool.renderOrder = 7;
    this.tailPlumePool.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.tailPlumePool.frustumCulled = false;

    this.group.add(
      this.pillarMesh,
      this.shockMesh,
      this.shockMesh2,
      this.volumetricCoreMesh,
      this.lightningLines,
      this.tailPlumePool,
      this.spiritBeamMesh,
      this.spiritDomeMesh,
      this.skyCloudMesh,
      this.skyConeMesh,
      this.skyBurstMesh,
      this.purpleHorizonMesh,
      this.purpleRiftMesh,
    );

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
    this.plumePool.visible = false;
    this.plumePool.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.plumePool.frustumCulled = false;
    this.group.add(this.plumePool);

    this.debrisPool = new THREE.InstancedMesh(this.defaultDebrisGeo, this.debrisMat, this.maxDebris);
    this.debrisPool.count = 0;
    this.debrisPool.visible = false;
    this.debrisPool.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.debrisPool.frustumCulled = false;
    this.group.add(this.debrisPool);

    scene?.add(this.group);
  }

  setProfile(profile: DetailProfile) {
    this.profile = profile;
  }

  /** Upgrades all 4 ultimate detonation silhouettes with Blender 5.2 GLB meshes when loaded. */
  setSakugaMeshes(meshes: SakugaBlastMeshes) {
    if (meshes.pillar && meshes.pillar !== this.pillarGeo) {
      if (this.pillarOwnsGeo) this.pillarGeo.dispose();
      this.pillarGeo = meshes.pillar;
      this.pillarOwnsGeo = false;
      this.pillarMesh.geometry = this.pillarGeo;
    }
    // Keep silky 64-segment procedural shock ring (prevents faceted rim at 120u expansion)
    if (meshes.nineTailPlume && meshes.nineTailPlume !== this.tailPlumeGeo) {
      if (this.tailPlumeOwnsGeo) this.tailPlumeGeo.dispose();
      this.tailPlumeGeo = meshes.nineTailPlume;
      this.tailPlumeOwnsGeo = false;
      this.tailPlumePool.geometry = this.tailPlumeGeo;
    }
    if (meshes.yutaponSlab) this.foxDebrisGeo = meshes.yutaponSlab;
    // Keep high-segment procedural celestial plasma dome & smooth beam for Kairo (eliminates faceted 10-sided GLB dome!)
    if (meshes.spiritShard) this.spiritShardGeo = meshes.spiritShard;
    // Keep smooth procedural cel-shaded shock-dust torus, Haki pressure column, and concentric shock rings for Pomu (eliminates jagged GLB triangles!)
    if (meshes.purpleEventHorizon && meshes.purpleEventHorizon !== this.purpleHorizonGeo) {
      if (this.purpleHorizonOwnsGeo) this.purpleHorizonGeo.dispose();
      this.purpleHorizonGeo = meshes.purpleEventHorizon;
      this.purpleHorizonOwnsGeo = false;
      this.purpleHorizonMesh.geometry = this.purpleHorizonGeo;
    }
    if (meshes.purpleSpaceRift && meshes.purpleSpaceRift !== this.purpleRiftGeo) {
      if (this.purpleRiftOwnsGeo) this.purpleRiftGeo.dispose();
      this.purpleRiftGeo = meshes.purpleSpaceRift;
      this.purpleRiftOwnsGeo = false;
      this.purpleRiftMesh.geometry = this.purpleRiftGeo;
    }
    if (meshes.purpleGlassShard) this.purpleShardGeo = meshes.purpleGlassShard;
  }

  /** Pre-compiles every aftermath & detonation shader program up front to eliminate first-cast compile hitch. */
  prewarm(renderer: THREE.WebGLRenderer, camera: THREE.Camera, scene?: THREE.Scene) {
    const prevVis = this.group.visible;
    const saved: Array<{ o: THREE.Object3D; v: boolean; c?: number }> = [];
    for (const child of this.group.children) {
      if (child instanceof THREE.InstancedMesh) {
        saved.push({ o: child, v: child.visible, c: child.count });
        child.visible = true;
        child.count = 1;
      } else {
        saved.push({ o: child, v: child.visible });
        child.visible = true;
      }
    }
    this.group.visible = true;
    try {
      void renderer.compileAsync(this.group, camera, scene).catch(() => {});
    } catch {
      // Headless / mock renderers ignore compileAsync.
    }
    this.group.visible = prevVis;
    for (const s of saved) {
      s.o.visible = s.v;
      if (s.o instanceof THREE.InstancedMesh && s.c !== undefined) s.o.count = s.c;
    }
  }

  private hideAllBlastMeshes() {
    this.pillarMesh.visible = false;
    this.shockMesh.visible = false;
    this.shockMesh2.visible = false;
    this.volumetricCoreMesh.visible = false;
    this.lightningLines.visible = false;
    this.tailPlumePool.visible = false;
    this.tailPlumePool.count = 0;
    this.spiritBeamMesh.visible = false;
    this.spiritDomeMesh.visible = false;
    this.skyCloudMesh.visible = false;
    this.skyConeMesh.visible = false;
    this.skyBurstMesh.visible = false;
    this.purpleHorizonMesh.visible = false;
    this.purpleRiftMesh.visible = false;
  }

  private rebuildLightning(cx: number, cz: number, reach: number, seed: number) {
    const bolts = this.profile === 'mobile' ? 12 : this.lightningBoltCount;
    const segs = this.lightningSegsPerBolt;
    let out = 0;
    for (let b = 0; b < bolts; b++) {
      const baseA = (b / bolts) * Math.PI * 2 + Math.sin(seed * 1.7 + b * 3.1) * 0.22;
      const bReach = reach * (0.62 + ((b * 17 + seed) % 10) * 0.045);
      const peakH = 8.0 + ((b * 13 + seed) % 9) * 2.8;
      let px = cx + Math.cos(baseA) * 3.5;
      let py = 3.5;
      let pz = cz + Math.sin(baseA) * 3.5;
      for (let s = 1; s <= segs; s++) {
        const t = s / segs;
        const jitterA = Math.sin(seed * 7.3 + b * 11.1 + s * 5.7) * 0.24 * (1 - t * 0.4);
        const r = 3.5 + t * bReach;
        const nx = cx + Math.cos(baseA + jitterA) * r;
        const ny = Math.max(0.4, Math.sin(t * Math.PI) * peakH + Math.cos(seed * 4.1 + b * 9.3 + s * 3.3) * 3.2);
        const nz = cz + Math.sin(baseA + jitterA) * r;
        this.lightningPos[out++] = px;
        this.lightningPos[out++] = py;
        this.lightningPos[out++] = pz;
        this.lightningPos[out++] = nx;
        this.lightningPos[out++] = ny;
        this.lightningPos[out++] = nz;
        px = nx; py = ny; pz = nz;
      }
    }
    this.lightningGeo.setDrawRange(0, bolts * segs * 2);
    (this.lightningGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
  }

  trigger(kind: CinematicKind, x: number, z: number, reducedMotion = false) {
    let slot = this.craters.find((c) => !c.active);
    if (!slot) slot = this.craters[0].age >= this.craters[1].age ? this.craters[0] : this.craters[1];
    slot.active = true;
    slot.kind = kind;
    slot.x = x;
    slot.z = z;
    slot.age = 0;
    slot.duration = kind === 'skybreaker' ? 11.5 : 12.5;
    slot.spawnClock = 0;
    slot.mesh.position.set(x, -0.33, z);
    slot.mesh.visible = true;
    slot.mat.uniforms.uKind.value = KIND_INDEX[kind];
    slot.mat.uniforms.uAge.value = 0;
    slot.mat.uniforms.uDuration.value = slot.duration;

    if (reducedMotion) return;

    this.hideAllBlastMeshes();
    this.sakugaAge = 0;
    this.sakugaKind = kind;
    this.sakugaOrigin.set(x, 0, z);
    this.lightningClock = 0;

    // Volumetric 3D fBM-displaced plasma/fire/cloud/void detonation core + 24 crackling 3D lightning arcs!
    this.volumetricCoreMesh.position.set(x, kind === 'purple' ? 6.5 : 5.2, z);
    this.volumetricCoreMesh.visible = true;
    this.volumetricCoreMat.uniforms.uKind.value = KIND_INDEX[kind];
    this.volumetricCoreMat.uniforms.uAge.value = 0;
    this.volumetricCoreMat.uniforms.uTime.value = 0;
    this.lightningMat.color.set(
      kind === 'fox' ? '#ffdf6e'
      : kind === 'spirit' ? '#70f4ff'
      : kind === 'skybreaker' ? '#ff1f3d'
      : '#d56bff',
    );
    this.lightningMat.opacity = 0.96;
    this.lightningLines.visible = true;
    this.rebuildLightning(x, z, 24, 1);

    // Swap active debris pool mesh to match this ultimate's physical identity!
    const targetDebris =
      kind === 'spirit' ? (this.spiritShardGeo ?? this.defaultDebrisGeo)
      : kind === 'purple' ? (this.purpleShardGeo ?? this.defaultDebrisGeo)
      : (this.foxDebrisGeo ?? this.defaultDebrisGeo);
    this.debrisPool.geometry = targetDebris;

    // Position ONLY the unique 3D blast meshes belonging to this character's ultimate!
    if (kind === 'fox') {
      this.pillarMesh.position.set(x, -0.2, z);
      this.pillarMesh.visible = true;
      this.pillarMat.uniforms.uColorA.value.set('#ff3c0e');
      this.pillarMat.uniforms.uColorB.value.set('#fff4a3');
      this.shockMesh.position.set(x, 0.35, z);
      this.shockMesh.visible = true;
      this.shockMesh2.position.set(x, 0.55, z);
      this.shockMat.uniforms.uColor.value.set('#ffcf6b');
      this.shockMat2.uniforms.uColor.value.set('#ff7b3b');
      this.tailPlumePool.visible = true;
      this.tailPlumePool.count = 9;
    } else if (kind === 'spirit') {
      this.spiritBeamMesh.position.set(x, -0.2, z);
      this.spiritBeamMesh.visible = true;
      this.spiritDomeMesh.position.set(x, -0.1, z);
      this.spiritDomeMesh.visible = true;
      this.shockMesh.position.set(x, 0.45, z);
      this.shockMesh.visible = true;
      this.shockMesh2.position.set(x, 0.65, z);
      this.shockMat.uniforms.uColor.value.set('#7eeeff');
      this.shockMat2.uniforms.uColor.value.set('#e8fcff');
    } else if (kind === 'skybreaker') {
      this.skyCloudMesh.position.set(x, 0.0, z);
      this.skyCloudMesh.visible = true;
      this.skyConeMesh.position.set(x, -0.1, z);
      this.skyConeMesh.visible = true;
      this.skyBurstMesh.position.set(x, 0.25, z);
      this.skyBurstMesh.visible = true;
      this.shockMesh.position.set(x, 0.45, z);
      this.shockMesh.visible = true;
      this.shockMat.uniforms.uColor.value.set('#ff2442');
    } else {
      // Hollow Purple: colossal gravitational event horizon + arena-splitting space-erasure rift
      this.purpleHorizonMesh.position.set(x, 9.0, z);
      this.purpleHorizonMesh.visible = true;
      this.purpleRiftMesh.position.set(x, 1.8, z);
      this.purpleRiftMesh.rotation.set(0, 0.52, 0);
      this.purpleRiftMesh.visible = false;
      this.shockMesh.position.set(x, 0.4, z);
      this.shockMesh.visible = true;
      this.shockMesh2.position.set(x, 0.65, z);
      this.shockMat.uniforms.uColor.value.set('#c466ff');
      this.shockMat2.uniforms.uColor.value.set('#ff4fd2');
    }

    const mobile = this.profile === 'mobile';
    const debrisCount = mobile ? 22 : 44;
    const debrisPalette =
      kind === 'fox' ? ['#202430', '#ff6426', '#3c4354']
      : kind === 'spirit' ? ['#58dcff', '#dffbff', '#2684d4']
      : kind === 'skybreaker' ? ['#1a121e', '#f7f1e4', '#e81834']
      : ['#100820', '#9c4dff', '#ff3b8e'];

    for (let i = 0; i < debrisCount; i++) {
      const a = (i / debrisCount) * Math.PI * 2 + (i % 3) * 0.18;
      const isPurple = kind === 'purple';
      const spd = isPurple ? 11.0 + (i % 5) * 4.2 : 18.0 + (i % 6) * 6.8;
      const cap = mobile ? Math.floor(this.maxDebris * 0.55) : this.maxDebris;
      if (this.debris.length >= cap) this.debris.shift();
      this.debris.push({
        kind,
        x: x + Math.cos(a) * (isPurple ? 26 + (i % 6) * 8.5 : 5.5 + (i % 5) * 4.0),
        y: isPurple ? 3.5 + (i % 6) * 3.8 : 1.1 + (i % 3) * 0.9,
        z: z + Math.sin(a) * (isPurple ? 26 + (i % 6) * 8.5 : 5.5 + (i % 5) * 4.0),
        // Purple pulls shards inward first (zero-G gravitational snap), others burst wide across arena!
        vx: Math.cos(a) * (isPurple ? -spd * 0.52 : spd),
        vy: isPurple ? 1.0 + (i % 4) * 0.7 : 14.0 + (i % 5) * 5.2,
        vz: Math.sin(a) * (isPurple ? -spd * 0.52 : spd),
        rx: i * 0.6, ry: i * 1.1, rz: i * 0.4,
        vrx: (i % 2 ? 1 : -1) * (isPurple ? 1.8 : 5.8),
        vry: isPurple ? 1.6 : 4.3,
        age: 0,
        life: 7.4 + (i % 4) * 1.3,
        size: (isPurple ? 1.45 : 1.15) + (i % 3) * 0.58,
        color: new THREE.Color(debrisPalette[i % debrisPalette.length]),
        bounced: false,
        zeroG: isPurple,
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
      : kind === 'spirit' ? (seed % 2 === 0 ? '#7de0ff' : '#e6f9ff')
      : kind === 'skybreaker' ? '#f5efe2'
      : (seed % 2 === 0 ? '#8c56ff' : '#1b0d30');
    this.plumes.push({
      x: cx + Math.cos(a) * r,
      y: 0.35 + (seed % 3) * 0.35,
      z: cz + Math.sin(a) * r,
      vx: Math.cos(a) * (0.7 + (seed % 3) * 0.45),
      vy: (kind === 'purple' ? 1.5 : 2.8) + (seed % 4) * 0.58,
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

    if (this.sakugaAge >= 0) {
      this.sakugaAge += step;
      const maxDur = 2.4;
      const pLife = this.sakugaAge / maxDur;
      if (pLife >= 1) {
        this.sakugaAge = -1;
        this.hideAllBlastMeshes();
      } else {
        // Update shared smooth volumetric core + arena-spanning crackling 3D lightning arcs for ALL 4 ultimates!
        const coreLife = Math.min(1, this.sakugaAge / 2.2);
        this.volumetricCoreMesh.visible = coreLife < 1;
        this.volumetricCoreMat.uniforms.uTime.value = reducedMotion ? 0 : time;
        this.volumetricCoreMat.uniforms.uAge.value = this.sakugaAge;
        const coreR = this.sakugaKind === 'purple'
          ? (this.sakugaAge < 0.26
            ? 34.0 - (this.sakugaAge / 0.26) * 24.0
            : 10.0 + Math.pow((this.sakugaAge - 0.26) / 1.94, 0.44) * 58.0)
          : (12.0 + Math.pow(coreLife, 0.44) * (this.sakugaKind === 'spirit' ? 48.0 : 44.0));
        this.volumetricCoreMesh.scale.set(coreR, coreR * (this.sakugaKind === 'skybreaker' ? 0.72 : 0.88), coreR);
        this.volumetricCoreMesh.rotation.y = reducedMotion ? 0 : time * (this.sakugaKind === 'purple' ? -1.4 : 0.9);

        const boltLife = Math.min(1, this.sakugaAge / 1.85);
        this.lightningLines.visible = !reducedMotion && boltLife < 1;
        if (this.lightningLines.visible) {
          this.lightningMat.opacity = Math.max(0, (1.0 - boltLife * boltLife) * 0.96);
          this.lightningClock += step;
          if (this.lightningClock >= 0.045) {
            this.lightningClock = 0;
            const reach = 26.0 + Math.pow(boltLife, 0.44) * 112.0;
            this.rebuildLightning(this.sakugaOrigin.x, this.sakugaOrigin.z, reach, seed + 1);
          }
        }

        if (this.sakugaKind === 'fox') {
        // --- KITSU: 9 Arching Spectral Fox-Tail Plumes + Helical Fire Vortex + Double Map-Wide Mach Shockwaves ---
        this.pillarMat.uniforms.uTime.value = reducedMotion ? 0 : time;
        this.pillarMat.uniforms.uAge.value = this.sakugaAge;
        this.tailPlumeMat.uniforms.uTime.value = reducedMotion ? 0 : time;
        this.tailPlumeMat.uniforms.uAge.value = this.sakugaAge;
        this.shockMat.uniforms.uAge.value = this.sakugaAge;
        this.shockMat2.uniforms.uAge.value = Math.max(0, this.sakugaAge - 0.18);

        const rise = 0.55 + Math.min(1, pLife * 3.0) * 1.45;
        const spread = 1.0 + pLife * 0.85;
        this.pillarMesh.scale.set(spread, rise, spread);
        this.pillarMesh.rotation.y = reducedMotion ? 0 : time * 2.1;

        const sLife = Math.min(1, this.sakugaAge / 1.45);
        this.shockMesh.visible = sLife < 1;
        this.shockMesh.scale.set(8.0 + Math.pow(sLife, 0.52) * 124.0, (1.0 - sLife * 0.58) * 32.0, 8.0 + Math.pow(sLife, 0.52) * 124.0);

        const s2Age = this.sakugaAge - 0.18;
        const s2Life = s2Age > 0 ? Math.min(1, s2Age / 1.48) : -1;
        this.shockMesh2.visible = s2Life >= 0 && s2Life < 1;
        if (this.shockMesh2.visible) {
          const rScale2 = 6.0 + Math.pow(s2Life, 0.54) * 122.0;
          this.shockMesh2.scale.set(rScale2, (1.0 - s2Life * 0.62) * 24.0, rScale2);
        }

        const erupt = Math.pow(Math.min(1, pLife * 2.5), 0.5);
        const settle = 1.0 - Math.max(0, (pLife - 0.65) / 0.35) * 0.22;
        const swirl = reducedMotion ? 0 : pLife * 0.55;
        for (let i = 0; i < 9; i++) {
          const ang = (i / 9) * Math.PI * 2 + swirl;
          const variance = 0.88 + (i % 3) * 0.14;
          dummy.position.set(this.sakugaOrigin.x, 1.5 + erupt * 3.0, this.sakugaOrigin.z);
          dummy.rotation.set(0, ang, (i % 2 === 0 ? 0.10 : -0.04) + pLife * 0.14);
          dummy.scale.set((18.0 + erupt * 64.0) * variance, (22.0 + erupt * 38.0) * variance * settle, (18.0 + erupt * 20.0) * variance * settle);
          dummy.updateMatrix();
          this.tailPlumePool.setMatrixAt(i, dummy.matrix);
        }
        this.tailPlumePool.instanceMatrix.needsUpdate = true;
      } else if (this.sakugaKind === 'spirit') {
        // --- KAIRO: Towering Orbital Sky-Beam + Full-Arena 142u Celestial Plasma Hemisphere + Double Horizon Shockwaves ---
        this.spiritBeamMat.uniforms.uTime.value = reducedMotion ? 0 : time;
        this.spiritBeamMat.uniforms.uAge.value = this.sakugaAge;
        this.spiritDomeMat.uniforms.uTime.value = reducedMotion ? 0 : time;
        this.spiritDomeMat.uniforms.uAge.value = this.sakugaAge;
        this.shockMat.uniforms.uAge.value = this.sakugaAge;
        this.shockMat2.uniforms.uAge.value = Math.max(0, this.sakugaAge - 0.16);

        const beamLife = Math.min(1, this.sakugaAge / 2.2);
        const beamW = (1.6 + Math.sin(Math.min(1, beamLife * 3.2) * Math.PI * 0.5) * 6.8) * (1.0 - beamLife * 0.60);
        this.spiritBeamMesh.visible = beamLife < 1;
        this.spiritBeamMesh.scale.set(beamW, 2.8, beamW);
        this.spiritBeamMesh.rotation.y = reducedMotion ? 0 : -time * 2.6;

        const domeLife = Math.min(1, this.sakugaAge / 1.95);
        this.spiritDomeMesh.visible = domeLife < 1;
        const domeR = 16.0 + Math.pow(domeLife, 0.46) * 128.0;
        this.spiritDomeMesh.scale.set(domeR, domeR * 0.62, domeR);
        this.spiritDomeMesh.rotation.y = reducedMotion ? 0 : time * 0.45;

        const sLife = Math.min(1, this.sakugaAge / 1.45);
        this.shockMesh.visible = sLife < 1;
        const sR = 16.0 + Math.pow(sLife, 0.48) * 132.0;
        this.shockMesh.scale.set(sR, (1.0 - sLife * 0.5) * 22.0, sR);

        const s2Age = this.sakugaAge - 0.16;
        const s2Life = s2Age > 0 ? Math.min(1, s2Age / 1.45) : -1;
        this.shockMesh2.visible = s2Life >= 0 && s2Life < 1;
        if (this.shockMesh2.visible) {
          const sR2 = 12.0 + Math.pow(s2Life, 0.5) * 136.0;
          this.shockMesh2.scale.set(sR2, (1.0 - s2Life * 0.55) * 16.0, sR2);
        }
      } else if (this.sakugaKind === 'skybreaker') {
        // --- POMU: Colossal 126u Shock-Dust Wall + Towering 88u Haki Pressure Column + 142u Concentric Haki Rings ---
        this.skyCloudMat.uniforms.uTime.value = reducedMotion ? 0 : time;
        this.skyCloudMat.uniforms.uAge.value = this.sakugaAge;
        this.skyConeMat.uniforms.uAge.value = this.sakugaAge;
        this.skyConeMat.uniforms.uTime.value = reducedMotion ? 0 : time;
        this.skyBurstMat.uniforms.uAge.value = this.sakugaAge;
        this.skyBurstMat.uniforms.uTime.value = reducedMotion ? 0 : time;
        this.shockMat.uniforms.uAge.value = Math.max(0, this.sakugaAge - 0.12);

        const cLife = Math.min(1, this.sakugaAge / 2.25);
        this.skyCloudMesh.visible = cLife < 1;
        const cloudR = 18.0 + Math.pow(cLife, 0.44) * 112.0;
        const cloudH = 18.0 + Math.sin(cLife * Math.PI) * 32.0;
        this.skyCloudMesh.scale.set(cloudR, cloudH, cloudR);
        this.skyCloudMesh.rotation.y = reducedMotion ? 0 : cLife * 0.35;

        const bLife = Math.min(1, this.sakugaAge / 1.55);
        this.skyConeMesh.visible = bLife < 1;
        const coneR = 14.0 + Math.pow(bLife, 0.48) * 44.0;
        const coneH = 18.0 + Math.pow(bLife, 0.42) * 72.0;
        this.skyConeMesh.scale.set(coneR, coneH, coneR);
        this.skyConeMesh.rotation.y = reducedMotion ? 0 : time * 1.4;

        const ringLife = Math.min(1, this.sakugaAge / 1.65);
        this.skyBurstMesh.visible = ringLife < 1;
        const burstR = 20.0 + Math.pow(ringLife, 0.42) * 124.0;
        this.skyBurstMesh.scale.set(burstR, 1.0, burstR);
        this.skyBurstMesh.rotation.y = reducedMotion ? 0 : -ringLife * 0.35;

        const sAge = this.sakugaAge - 0.12;
        const sLife = sAge > 0 ? Math.min(1, sAge / 1.45) : -1;
        this.shockMesh.visible = sLife >= 0 && sLife < 1;
        if (this.shockMesh.visible) {
          const sR = 18.0 + Math.pow(sLife, 0.46) * 128.0;
          this.shockMesh.scale.set(sR, (1.0 - sLife * 0.5) * 16.0, sR);
        }
      } else {
        // --- SHIRO: Colossal Black-Hole Eclipse (58u) -> 220u Arena-Splitting Space-Erasure Rift + Dual Shockwaves ---
        this.purpleHorizonMat.uniforms.uTime.value = reducedMotion ? 0 : time;
        this.purpleHorizonMat.uniforms.uAge.value = this.sakugaAge;
        this.purpleRiftMat.uniforms.uTime.value = reducedMotion ? 0 : time;
        this.purpleRiftMat.uniforms.uAge.value = Math.max(0, this.sakugaAge - 0.22);
        this.shockMat.uniforms.uAge.value = Math.max(0, this.sakugaAge - 0.22);
        this.shockMat2.uniforms.uAge.value = Math.max(0, this.sakugaAge - 0.38);

        const hLife = Math.min(1, this.sakugaAge / 2.2);
        this.purpleHorizonMesh.visible = hLife < 1;
        const bhScale = this.sakugaAge < 0.26
          ? 38.0 - (this.sakugaAge / 0.26) * 28.0
          : 10.0 + Math.pow((this.sakugaAge - 0.26) / 1.94, 0.44) * 48.0 * (1.0 - Math.max(0, hLife - 0.65));
        this.purpleHorizonMesh.scale.setScalar(Math.max(0.5, bhScale));

        const rAge = this.sakugaAge - 0.22;
        if (rAge > 0) {
          const rLife = Math.min(1, rAge / 2.15);
          this.purpleRiftMesh.visible = rLife < 1;
          const slashLen = 24.0 + Math.pow(Math.min(1, rLife * 2.6), 0.42) * 90.0;
          const slashW = (28.0 + Math.sin(rLife * Math.PI) * 38.0) * (1.0 - rLife * 0.35);
          this.purpleRiftMesh.scale.set(slashLen, 22.0, slashW);

          const sLife = Math.min(1, rAge / 1.45);
          this.shockMesh.visible = sLife < 1;
          const sR = 16.0 + Math.pow(sLife, 0.48) * 132.0;
          this.shockMesh.scale.set(sR, (1.0 - sLife * 0.55) * 18.0, sR);

          const s2Age = this.sakugaAge - 0.38;
          const s2Life = s2Age > 0 ? Math.min(1, s2Age / 1.45) : -1;
          this.shockMesh2.visible = s2Life >= 0 && s2Life < 1;
          if (this.shockMesh2.visible) {
            const sR2 = 12.0 + Math.pow(s2Life, 0.5) * 136.0;
            this.shockMesh2.scale.set(sR2, (1.0 - s2Life * 0.55) * 14.0, sR2);
          }
        } else {
          this.purpleRiftMesh.visible = false;
          this.shockMesh.visible = false;
          this.shockMesh2.visible = false;
        }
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
    this.plumePool.visible = pCount > 0;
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
        if (d.zeroG) {
          // Hollow Purple: gravitational snap inward then gentle zero-G levitating suspension!
          d.vx *= Math.pow(0.93, step * 60);
          d.vz *= Math.pow(0.93, step * 60);
          d.vy = Math.sin(time * 2.2 + i) * 0.55;
          d.x += d.vx * step; d.y = Math.max(0.8, d.y + d.vy * step); d.z += d.vz * step;
        } else {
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
        }
        d.rx += d.vrx * step; d.ry += d.vry * step;
      }
      const t = d.age / d.life;
      const sink = t > 0.78 ? 1 - (t - 0.78) / 0.22 : 1;
      dummy.position.set(d.x, d.y * (d.zeroG ? 1 : sink), d.z);
      dummy.rotation.set(d.rx, d.ry, d.rz);
      dummy.scale.set(d.size * sink, d.size * (d.zeroG ? 0.95 : 0.68) * sink, d.size * 0.88 * sink);
      dummy.updateMatrix();
      this.debrisPool.setMatrixAt(dCount, dummy.matrix);
      this.debrisPool.setColorAt(dCount, d.color);
      dCount++;
    }
    this.debrisPool.count = dCount;
    this.debrisPool.visible = dCount > 0;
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
    this.hideAllBlastMeshes();
    this.plumes.length = 0; this.plumePool.count = 0; this.plumePool.visible = false;
    this.debris.length = 0; this.debrisPool.count = 0; this.debrisPool.visible = false;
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
    if (this.spiritBeamOwnsGeo) this.spiritBeamGeo.dispose();
    this.spiritBeamMat.dispose();
    if (this.spiritDomeOwnsGeo) this.spiritDomeGeo.dispose();
    this.spiritDomeMat.dispose();
    if (this.skyCloudOwnsGeo) this.skyCloudGeo.dispose();
    this.skyCloudMat.dispose();
    if (this.skyConeOwnsGeo) this.skyConeGeo.dispose();
    this.skyConeMat.dispose();
    if (this.skyBurstOwnsGeo) this.skyBurstGeo.dispose();
    this.skyBurstMat.dispose();
    if (this.purpleHorizonOwnsGeo) this.purpleHorizonGeo.dispose();
    this.purpleHorizonMat.dispose();
    if (this.purpleRiftOwnsGeo) this.purpleRiftGeo.dispose();
    this.purpleRiftMat.dispose();
    this.volumetricCoreGeo.dispose();
    this.volumetricCoreMat.dispose();
    this.lightningGeo.dispose();
    this.lightningMat.dispose();
    this.plumeGeo.dispose(); this.plumeMat.dispose(); this.plumePool.dispose();
    this.defaultDebrisGeo.dispose(); this.debrisMat.dispose(); this.debrisPool.dispose();
  }
}
