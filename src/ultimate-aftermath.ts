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

/** Kairo (Spirit Bomb): Faceted Geodesic Crystal Prism Energy Dome shader. */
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
        float life = clamp(uAge / 1.95, 0.0, 1.0);
        float ndv = abs(dot(normalize(vNormalView), normalize(vViewPos)));
        float fresnel = pow(1.0 - ndv, 1.65);
        float latticeU = smoothstep(0.86, 0.98, abs(sin(vUv.x * 50.265)));
        float latticeV = smoothstep(0.86, 0.98, abs(sin(vUv.y * 21.991 - uTime * 3.5)));
        float grid = clamp(latticeU + latticeV, 0.0, 1.0);
        float fade = smoothstep(0.0, 0.07, life) * smoothstep(1.0, 0.28, life);
        vec3 deepBlue = vec3(0.12, 0.56, 1.0);
        vec3 prismWhite = vec3(0.88, 0.99, 1.0);
        vec3 col = mix(deepBlue, prismWhite, clamp(fresnel * 0.72 + grid * 0.65, 0.0, 1.0));
        float alpha = (0.14 + fresnel * 0.62 + grid * 0.42) * fade;
        if (alpha < 0.015) discard;
        gl_FragColor = vec4(col * 1.38, clamp(alpha, 0.0, 0.9));
      }
    `,
  });
}

/** Pomu (Skybreaker): Cel-Shaded Manga Cloud-Billow Torus Crown (bold cream clouds + dark comic ink rim!). */
function createSkybreakerCloudMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: { uAge: { value: 0 } },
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
      uniform float uAge;
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewPos;
      void main() {
        float life = clamp(uAge / 2.25, 0.0, 1.0);
        vec3 n = normalize(vNormalView);
        vec3 v = normalize(vViewPos);
        float ndl = dot(n, normalize(vec3(0.4, 0.85, 0.35))) * 0.5 + 0.5;
        float ndv = abs(dot(n, v));
        // 3-step cartoon cel shading + bold black manga ink rim!
        vec3 cream = vec3(0.99, 0.96, 0.90);
        vec3 warmShadow = vec3(0.84, 0.76, 0.72);
        vec3 ink = vec3(0.08, 0.06, 0.11);
        vec3 col = ndl > 0.58 ? cream : warmShadow;
        if (ndv < 0.28) col = ink;
        float alpha = smoothstep(0.0, 0.06, life) * smoothstep(1.0, 0.42, life) * 0.94;
        if (alpha < 0.02) discard;
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
}

/** Pomu (Skybreaker): High-contrast manga shock cone & 3D comic starburst shader. */
function createSkybreakerBurstMaterial(tintHex: string) {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: { uAge: { value: 0 }, uTint: { value: new THREE.Color(tintHex) } },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uAge;
      uniform vec3 uTint;
      varying vec2 vUv;
      void main() {
        float life = clamp(uAge / 1.55, 0.0, 1.0);
        float inkBand = step(0.82, vUv.y) * 0.85;
        vec3 col = mix(uTint, vec3(0.08, 0.05, 0.10), inkBand);
        float alpha = smoothstep(0.0, 0.05, life) * (1.0 - life) * (1.0 - life * 0.4) * 0.92;
        if (alpha < 0.02) discard;
        gl_FragColor = vec4(col, alpha);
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

  private craterGeo = new THREE.PlaneGeometry(58, 58);
  private craters: CraterSlot[] = [];

  // Shared / Kitsu (Fox) meshes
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

  private tailPlumeGeo: THREE.BufferGeometry = createFallbackNineTailPlume();
  private tailPlumeOwnsGeo = true;
  private tailPlumeMat = createNineTailPlumeMaterial();
  private tailPlumePool: THREE.InstancedMesh;

  // Kairo (Spirit Bomb) unique meshes
  private spiritBeamGeo: THREE.BufferGeometry = new THREE.CylinderGeometry(1.2, 3.4, 38, 16, 8, true);
  private spiritBeamOwnsGeo = true;
  private spiritBeamMat = createSpiritBeamMaterial();
  private spiritBeamMesh: THREE.Mesh;

  private spiritDomeGeo: THREE.BufferGeometry = new THREE.SphereGeometry(1, 16, 8, 0, Math.PI * 2, 0, Math.PI * 0.5);
  private spiritDomeOwnsGeo = true;
  private spiritDomeMat = createSpiritDomeMaterial();
  private spiritDomeMesh: THREE.Mesh;

  // Pomu (Skybreaker) unique meshes
  private skyCloudGeo: THREE.BufferGeometry = new THREE.TorusGeometry(0.82, 0.24, 8, 18);
  private skyCloudOwnsGeo = true;
  private skyCloudMat = createSkybreakerCloudMaterial();
  private skyCloudMesh: THREE.Mesh;

  private skyConeGeo: THREE.BufferGeometry = new THREE.CylinderGeometry(1.1, 0.25, 1.0, 16, 6, true);
  private skyConeOwnsGeo = true;
  private skyConeMat = createSkybreakerBurstMaterial('#fff5e0');
  private skyConeMesh: THREE.Mesh;

  private skyBurstGeo: THREE.BufferGeometry = new THREE.RingGeometry(0.42, 1.02, 16);
  private skyBurstOwnsGeo = true;
  private skyBurstMat = createSkybreakerBurstMaterial('#e82d3f');
  private skyBurstMesh: THREE.Mesh;

  // Shiro (Hollow Purple) unique meshes
  private purpleHorizonGeo: THREE.BufferGeometry = new THREE.SphereGeometry(1, 18, 12);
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

  private plumeGeo = new THREE.IcosahedronGeometry(0.95, 1);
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

  private readonly maxPlumes = 96;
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
    this.spiritBeamMesh = new THREE.Mesh(this.spiritBeamGeo, this.spiritBeamMat);
    this.spiritDomeMesh = new THREE.Mesh(this.spiritDomeGeo, this.spiritDomeMat);
    this.skyCloudMesh = new THREE.Mesh(this.skyCloudGeo, this.skyCloudMat);
    this.skyConeMesh = new THREE.Mesh(this.skyConeGeo, this.skyConeMat);
    this.skyBurstMesh = new THREE.Mesh(this.skyBurstGeo, this.skyBurstMat);
    this.purpleHorizonMesh = new THREE.Mesh(this.purpleHorizonGeo, this.purpleHorizonMat);
    this.purpleRiftMesh = new THREE.Mesh(this.purpleRiftGeo, this.purpleRiftMat);

    for (const m of [
      this.pillarMesh,
      this.shockMesh,
      this.shockMesh2,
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
    this.plumePool.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.plumePool.frustumCulled = false;
    this.group.add(this.plumePool);

    this.debrisPool = new THREE.InstancedMesh(this.defaultDebrisGeo, this.debrisMat, this.maxDebris);
    this.debrisPool.count = 0;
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
    if (meshes.yutaponSlab) this.foxDebrisGeo = meshes.yutaponSlab;
    if (meshes.spiritBeam && meshes.spiritBeam !== this.spiritBeamGeo) {
      if (this.spiritBeamOwnsGeo) this.spiritBeamGeo.dispose();
      this.spiritBeamGeo = meshes.spiritBeam;
      this.spiritBeamOwnsGeo = false;
      this.spiritBeamMesh.geometry = this.spiritBeamGeo;
    }
    if (meshes.spiritPrismDome && meshes.spiritPrismDome !== this.spiritDomeGeo) {
      if (this.spiritDomeOwnsGeo) this.spiritDomeGeo.dispose();
      this.spiritDomeGeo = meshes.spiritPrismDome;
      this.spiritDomeOwnsGeo = false;
      this.spiritDomeMesh.geometry = this.spiritDomeGeo;
    }
    if (meshes.spiritShard) this.spiritShardGeo = meshes.spiritShard;
    if (meshes.skybreakerCloudCrown && meshes.skybreakerCloudCrown !== this.skyCloudGeo) {
      if (this.skyCloudOwnsGeo) this.skyCloudGeo.dispose();
      this.skyCloudGeo = meshes.skybreakerCloudCrown;
      this.skyCloudOwnsGeo = false;
      this.skyCloudMesh.geometry = this.skyCloudGeo;
    }
    if (meshes.skybreakerShockCone && meshes.skybreakerShockCone !== this.skyConeGeo) {
      if (this.skyConeOwnsGeo) this.skyConeGeo.dispose();
      this.skyConeGeo = meshes.skybreakerShockCone;
      this.skyConeOwnsGeo = false;
      this.skyConeMesh.geometry = this.skyConeGeo;
    }
    if (meshes.skybreakerStarburst && meshes.skybreakerStarburst !== this.skyBurstGeo) {
      if (this.skyBurstOwnsGeo) this.skyBurstGeo.dispose();
      this.skyBurstGeo = meshes.skybreakerStarburst;
      this.skyBurstOwnsGeo = false;
      this.skyBurstMesh.geometry = this.skyBurstGeo;
    }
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

  private hideAllBlastMeshes() {
    this.pillarMesh.visible = false;
    this.shockMesh.visible = false;
    this.shockMesh2.visible = false;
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
      this.shockMat.uniforms.uColor.value.set('#7eeeff');
    } else if (kind === 'skybreaker') {
      this.skyCloudMesh.position.set(x, 0.0, z);
      this.skyCloudMesh.visible = true;
      this.skyConeMesh.position.set(x, -0.1, z);
      this.skyConeMesh.visible = true;
      this.skyBurstMesh.position.set(x, 0.25, z);
      this.skyBurstMesh.visible = true;
    } else {
      // Hollow Purple: gravitational event horizon + diagonal space-erasure rift
      this.purpleHorizonMesh.position.set(x, 6.5, z);
      this.purpleHorizonMesh.visible = true;
      this.purpleRiftMesh.position.set(x, 1.4, z);
      this.purpleRiftMesh.rotation.set(0, 0.52, 0);
      this.purpleRiftMesh.visible = false;
      this.shockMesh.position.set(x, 0.4, z);
      this.shockMesh.visible = true;
      this.shockMat.uniforms.uColor.value.set('#c466ff');
    }

    const mobile = this.profile === 'mobile';
    const debrisCount = mobile ? 18 : 38;
    const debrisPalette =
      kind === 'fox' ? ['#202430', '#ff6426', '#3c4354']
      : kind === 'spirit' ? ['#58dcff', '#dffbff', '#2684d4']
      : kind === 'skybreaker' ? ['#282430', '#f7f1e4', '#d93040']
      : ['#100820', '#9c4dff', '#ff3b8e'];

    for (let i = 0; i < debrisCount; i++) {
      const a = (i / debrisCount) * Math.PI * 2 + (i % 3) * 0.18;
      const isPurple = kind === 'purple';
      const spd = isPurple ? 6.5 + (i % 5) * 2.4 : 11.0 + (i % 6) * 4.4;
      const cap = mobile ? Math.floor(this.maxDebris * 0.5) : this.maxDebris;
      if (this.debris.length >= cap) this.debris.shift();
      this.debris.push({
        kind,
        x: x + Math.cos(a) * (isPurple ? 16 + (i % 6) * 4.5 : 3.2 + (i % 5) * 2.2),
        y: isPurple ? 2.0 + (i % 6) * 2.2 : 0.85 + (i % 3) * 0.6,
        z: z + Math.sin(a) * (isPurple ? 16 + (i % 6) * 4.5 : 3.2 + (i % 5) * 2.2),
        // Purple pulls shards inward first (zero-G gravitational snap), others burst outward!
        vx: Math.cos(a) * (isPurple ? -spd * 0.55 : spd),
        vy: isPurple ? 0.6 + (i % 4) * 0.5 : 9.0 + (i % 5) * 3.4,
        vz: Math.sin(a) * (isPurple ? -spd * 0.55 : spd),
        rx: i * 0.6, ry: i * 1.1, rz: i * 0.4,
        vrx: (i % 2 ? 1 : -1) * (isPurple ? 1.8 : 5.8),
        vry: isPurple ? 1.6 : 4.3,
        age: 0,
        life: 7.4 + (i % 4) * 1.3,
        size: (isPurple ? 0.95 : 0.72) + (i % 3) * 0.44,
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
      } else if (this.sakugaKind === 'fox') {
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
        // --- KAIRO: Descending Orbital Plasma Beam Column + Map-Wide Geodesic Crystal Prism Dome ---
        this.spiritBeamMat.uniforms.uTime.value = reducedMotion ? 0 : time;
        this.spiritBeamMat.uniforms.uAge.value = this.sakugaAge;
        this.spiritDomeMat.uniforms.uTime.value = reducedMotion ? 0 : time;
        this.spiritDomeMat.uniforms.uAge.value = this.sakugaAge;
        this.shockMat.uniforms.uAge.value = this.sakugaAge;

        const beamLife = Math.min(1, this.sakugaAge / 2.2);
        const beamW = (1.0 + Math.sin(Math.min(1, beamLife * 3.2) * Math.PI * 0.5) * 4.8) * (1.0 - beamLife * 0.65);
        this.spiritBeamMesh.visible = beamLife < 1;
        this.spiritBeamMesh.scale.set(beamW, 1.7, beamW);
        this.spiritBeamMesh.rotation.y = reducedMotion ? 0 : -time * 2.6;

        const domeLife = Math.min(1, this.sakugaAge / 1.95);
        this.spiritDomeMesh.visible = domeLife < 1;
        const domeR = 10.0 + Math.pow(domeLife, 0.48) * 108.0;
        this.spiritDomeMesh.scale.set(domeR, domeR * 0.58, domeR);
        this.spiritDomeMesh.rotation.y = reducedMotion ? 0 : time * 0.45;

        const sLife = Math.min(1, this.sakugaAge / 1.45);
        this.shockMesh.visible = sLife < 1;
        const sR = 12.0 + Math.pow(sLife, 0.5) * 116.0;
        this.shockMesh.scale.set(sR, (1.0 - sLife * 0.5) * 18.0, sR);
      } else if (this.sakugaKind === 'skybreaker') {
        // --- POMU: Cel-Shaded Manga Cloud-Billow Crown + Upward Pleated Slam Shock Cone + 3D Comic Starburst ---
        this.skyCloudMat.uniforms.uAge.value = this.sakugaAge;
        this.skyConeMat.uniforms.uAge.value = this.sakugaAge;
        this.skyBurstMat.uniforms.uAge.value = this.sakugaAge;

        const cLife = Math.min(1, this.sakugaAge / 2.25);
        this.skyCloudMesh.visible = cLife < 1;
        const cloudR = 12.0 + Math.pow(cLife, 0.46) * 86.0;
        const cloudH = 14.0 + Math.sin(cLife * Math.PI) * 28.0;
        this.skyCloudMesh.scale.set(cloudR, cloudH, cloudR);
        this.skyCloudMesh.rotation.y = reducedMotion ? 0 : cLife * 0.35;

        const bLife = Math.min(1, this.sakugaAge / 1.55);
        this.skyConeMesh.visible = bLife < 1;
        const coneR = 8.0 + Math.pow(bLife, 0.5) * 34.0;
        const coneH = 12.0 + Math.pow(bLife, 0.45) * 44.0;
        this.skyConeMesh.scale.set(coneR, coneH, coneR);
        this.skyConeMesh.rotation.y = reducedMotion ? 0 : time * 1.4;

        this.skyBurstMesh.visible = bLife < 1;
        const burstR = 14.0 + Math.pow(bLife, 0.42) * 76.0;
        this.skyBurstMesh.scale.set(burstR, 10.0 * (1 - bLife * 0.4), burstR);
        this.skyBurstMesh.rotation.y = reducedMotion ? 0 : -bLife * 0.4;
      } else {
        // --- SHIRO: Gravitational Black-Hole Implosion -> 126u Jagged Reality-Erasure Space Rift ---
        this.purpleHorizonMat.uniforms.uTime.value = reducedMotion ? 0 : time;
        this.purpleHorizonMat.uniforms.uAge.value = this.sakugaAge;
        this.purpleRiftMat.uniforms.uTime.value = reducedMotion ? 0 : time;
        this.purpleRiftMat.uniforms.uAge.value = Math.max(0, this.sakugaAge - 0.22);
        this.shockMat.uniforms.uAge.value = Math.max(0, this.sakugaAge - 0.22);

        // Phase 1 (0.0 -> 0.26s): Violent gravitational contraction! Phase 2 (0.26s+): Dimensional erasure bloom!
        const hLife = Math.min(1, this.sakugaAge / 2.2);
        this.purpleHorizonMesh.visible = hLife < 1;
        const bhScale = this.sakugaAge < 0.26
          ? 24.0 - (this.sakugaAge / 0.26) * 18.0
          : 6.0 + Math.pow((this.sakugaAge - 0.26) / 1.94, 0.45) * 26.0 * (1.0 - Math.max(0, hLife - 0.65));
        this.purpleHorizonMesh.scale.setScalar(Math.max(0.5, bhScale));

        const rAge = this.sakugaAge - 0.22;
        if (rAge > 0) {
          const rLife = Math.min(1, rAge / 2.15);
          this.purpleRiftMesh.visible = rLife < 1;
          const slashLen = 14.0 + Math.pow(Math.min(1, rLife * 2.8), 0.42) * 54.0;
          const slashW = (18.0 + Math.sin(rLife * Math.PI) * 26.0) * (1.0 - rLife * 0.35);
          this.purpleRiftMesh.scale.set(slashLen, 16.0, slashW);

          const sLife = Math.min(1, rAge / 1.45);
          this.shockMesh.visible = sLife < 1;
          const sR = 10.0 + Math.pow(sLife, 0.5) * 116.0;
          this.shockMesh.scale.set(sR, (1.0 - sLife * 0.55) * 14.0, sR);
        } else {
          this.purpleRiftMesh.visible = false;
          this.shockMesh.visible = false;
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
    this.plumeGeo.dispose(); this.plumeMat.dispose(); this.plumePool.dispose();
    this.defaultDebrisGeo.dispose(); this.debrisMat.dispose(); this.debrisPool.dispose();
  }
}
