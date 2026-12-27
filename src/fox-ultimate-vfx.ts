import * as THREE from 'three';
import { pilotV5Assets } from './pilot-v5-assets';

export type FoxFlipbookQuality = '8x8-2048' | '6x6-1024';

interface AftermathPlume {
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
  seed: number;
  phase: number;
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
  sx: number;
  sy: number;
  sz: number;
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

/** Synchronous tileable fallback noise texture so shaders compile cleanly during prewarm before v5 assets load. */
function createFallbackNoiseTexture(): THREE.DataTexture {
  const size = 32;
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const fx = (x / size) * Math.PI * 2;
      const fy = (y / size) * Math.PI * 2;
      const n =
        0.5 +
        0.24 * Math.sin(fx * 2 + Math.cos(fy * 2)) +
        0.16 * Math.cos(fx * 4 - fy * 3) +
        0.10 * Math.sin((fx + fy) * 5);
      const v = Math.max(0, Math.min(255, Math.round(n * 255)));
      const idx = (y * size + x) * 4;
      data[idx] = v;
      data[idx + 1] = v;
      data[idx + 2] = v;
      data[idx + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

/** Tapered anime flame-arc rib geometry (sweeping curved blade erupting radially from the pillar). */
function createFlameArcGeometry(): THREE.BufferGeometry {
  const segs = 12;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const archX = t * 1.0;
    const archY = Math.sin(t * Math.PI * 0.92) * 0.52 + t * 0.14;
    const halfW = (0.04 + Math.sin(t * Math.PI) * 0.24) * (1.0 - t * 0.35);
    const twist = t * 0.55;
    const cy = Math.cos(twist) * halfW;
    const cz = Math.sin(twist) * halfW;
    positions.push(archX, archY - cy, -cz, archX, archY + cy, cz);
    uvs.push(t, 0, t, 1);
    if (i < segs) {
      const a = i * 2;
      indices.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/** Tapered diamond/leaf quad for crisp swirling embers & Kyoto autumn leaves. */
function createLeafShardGeometry(): THREE.BufferGeometry {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute(
    'position',
    new THREE.Float32BufferAttribute(
      [
        0, 0, 0.55,
        0.28, 0.05, 0.05,
        0, 0, -0.45,
        -0.28, -0.05, 0.05,
      ],
      3,
    ),
  );
  geo.setIndex([0, 1, 2, 0, 2, 3]);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Stylized Anime Cel-Flame Pillar Material (NormalBlending):
 * Dark-ink crimson outer edge -> saturated vermilion flame body -> incandescent gold-white core.
 * Zero additive peach-white washout over bright arena flagstones.
 */
function createFlamePillarMaterial(noiseTex: THREE.Texture): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.NormalBlending,
    uniforms: {
      uNoiseMap: { value: noiseTex },
      uTime: { value: 0 },
      uProgress: { value: 0 },
      uOpacity: { value: 1 },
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
      uniform float uOpacity;
      varying vec2 vUv;
      varying vec3 vNormalV;
      varying vec3 vViewPos;

      void main() {
        float ndv = clamp(abs(dot(normalize(vNormalV), normalize(vViewPos))), 0.0, 1.0);
        float fresnel = pow(1.0 - ndv, 1.6);

        vec2 scrollA = vec2(vUv.x * 3.0 + uTime * 0.55, vUv.y * 2.2 - uTime * 2.8);
        vec2 scrollB = vec2(vUv.x * 6.0 - uTime * 0.9, vUv.y * 4.0 - uTime * 4.4);
        float n1 = texture2D(uNoiseMap, scrollA).r;
        float n2 = texture2D(uNoiseMap, scrollB).r;
        float flame = n1 * 0.62 + n2 * 0.38;

        // Rising dissolve erosion from top and edges
        float dissolve = smoothstep(0.14, 0.96, uProgress) * 0.86 + vUv.y * 0.34;
        float mask = smoothstep(dissolve - 0.10, dissolve + 0.05, flame + ndv * 0.32);
        float verticalCap = smoothstep(0.0, 0.09, vUv.y) * smoothstep(1.0, 0.62, vUv.y);
        float alpha = mask * verticalCap * uOpacity;
        if (alpha < 0.02) discard;

        // Crisp 4-band anime cel fire palette (dark ink crimson rim -> vermilion -> gold -> blinding core)
        float heat = clamp(ndv * 0.65 + flame * 0.45 - vUv.y * 0.25 + (1.0 - uProgress) * 0.28, 0.0, 1.0);
        vec3 inkRim = vec3(0.14, 0.02, 0.04);
        vec3 crimson = vec3(0.84, 0.11, 0.05);
        vec3 vermilion = vec3(1.0, 0.44, 0.07);
        vec3 goldCore = vec3(1.0, 0.94, 0.62);

        vec3 col = inkRim;
        col = mix(col, crimson, smoothstep(0.16, 0.28, heat));
        col = mix(col, vermilion, smoothstep(0.42, 0.54, heat));
        col = mix(col, goldCore, smoothstep(0.70, 0.82, heat));
        // Dark ink contour on silhouette edge for razor-sharp readability
        col = mix(col, inkRim, smoothstep(0.68, 0.88, fresnel) * 0.78);

        gl_FragColor = vec4(col, clamp(alpha * 0.96, 0.0, 0.96));
        #include <colorspace_fragment>
      }
    `,
  });
}

/** Instanced 9-Tail Sweeping Cel-Flame Arcs (1 draw call, sharp cel-stepped crimson-gold blades). */
function createFlameArcMaterial(noiseTex: THREE.Texture): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.NormalBlending,
    uniforms: {
      uNoiseMap: { value: noiseTex },
      uTime: { value: 0 },
      uProgress: { value: 0 },
      uOpacity: { value: 1 },
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        vec4 worldPos = instanceMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * modelViewMatrix * worldPos;
      }
    `,
    fragmentShader: `
      uniform sampler2D uNoiseMap;
      uniform float uTime;
      uniform float uProgress;
      uniform float uOpacity;
      varying vec2 vUv;

      void main() {
        float across = abs(vUv.y * 2.0 - 1.0);
        float n = texture2D(uNoiseMap, vec2(vUv.x * 2.4 - uTime * 2.6, vUv.y * 1.5)).r;
        float erode = smoothstep(0.12 + uProgress * 0.72, 0.24 + uProgress * 0.78, (1.0 - across) * 0.8 + n * 0.45);
        float lenMask = smoothstep(0.0, 0.08, vUv.x) * smoothstep(1.0, 0.76, vUv.x);
        float alpha = erode * lenMask * uOpacity;
        if (alpha < 0.02) discard;

        vec3 inkCrimson = vec3(0.18, 0.02, 0.04);
        vec3 crimson = vec3(0.88, 0.14, 0.05);
        vec3 orange = vec3(1.0, 0.48, 0.08);
        vec3 whiteGold = vec3(1.0, 0.95, 0.68);

        float band = clamp((1.0 - across) * 0.85 + (1.0 - vUv.x) * 0.32 + n * 0.18 - uProgress * 0.25, 0.0, 1.0);
        vec3 col = inkCrimson;
        col = mix(col, crimson, smoothstep(0.18, 0.28, band));
        col = mix(col, orange, smoothstep(0.45, 0.56, band));
        col = mix(col, whiteGold, smoothstep(0.74, 0.84, band));

        gl_FragColor = vec4(col, clamp(alpha * 0.95, 0.0, 0.95));
        #include <colorspace_fragment>
      }
    `,
  });
}

/** Arena-spanning cel-shaded crimson-gold shock dome (NormalBlending, dark ink Fresnel contour, zero peach-white washout). */
function createFoxShockDomeMaterial(noiseTex: THREE.Texture): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.NormalBlending,
    uniforms: {
      uNoiseMap: { value: noiseTex },
      uTime: { value: 0 },
      uProgress: { value: 0 },
      uOpacity: { value: 1 },
    },
    vertexShader: `
      varying vec3 vNormalV;
      varying vec3 vViewPos;
      varying vec3 vLocalDir;
      void main() {
        vLocalDir = normalize(position);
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
      uniform float uOpacity;
      varying vec3 vNormalV;
      varying vec3 vViewPos;
      varying vec3 vLocalDir;

      void main() {
        float ndv = clamp(abs(dot(normalize(vNormalV), normalize(vViewPos))), 0.0, 1.0);
        float fresnel = pow(1.0 - ndv, 2.0);
        float ang = atan(vLocalDir.z, vLocalDir.x);
        float n = texture2D(uNoiseMap, vec2(ang * 0.48 + uTime * 0.18, vLocalDir.y * 1.8 - uTime * 0.9)).r;
        float shear = smoothstep(0.18 + uProgress * 0.65, 0.34 + uProgress * 0.65, n + fresnel * 0.55);
        float baseBand = smoothstep(0.0, 0.07, vLocalDir.y) * smoothstep(0.32, 0.02, vLocalDir.y);
        float fade = smoothstep(0.0, 0.05, uProgress) * (1.0 - smoothstep(0.28, 1.0, uProgress));
        float alpha = (fresnel * 0.72 + baseBand * 0.48 + shear * 0.14) * fade * uOpacity;
        if (alpha < 0.015) discard;

        vec3 inkRim = vec3(0.14, 0.02, 0.04);
        vec3 crimson = vec3(0.92, 0.14, 0.05);
        vec3 gold = vec3(1.0, 0.88, 0.44);
        vec3 col = mix(crimson, gold, clamp(baseBand * 0.75 + (1.0 - uProgress) * 0.45 + n * 0.25, 0.0, 1.0));
        col = mix(col, inkRim, smoothstep(0.72, 0.94, fresnel) * 0.78);
        gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.82));
        #include <colorspace_fragment>
      }
    `,
  });
}

/** Instanced Concentric Cel-Shaded Anime Shockwave Rings (1 draw call for 4 arena-perimeter rings). */
function createShockRingMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.NormalBlending,
    uniforms: {
      uTime: { value: 0 },
      uProgress: { value: 0 },
      uOpacity: { value: 1 },
    },
    vertexShader: `
      attribute vec4 aRing;
      varying vec2 vUv;
      varying float vRingAge;
      varying float vRingId;
      void main() {
        vUv = uv;
        vRingAge = aRing.x;
        vRingId = aRing.y;
        vec4 worldPos = instanceMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * modelViewMatrix * worldPos;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uOpacity;
      varying vec2 vUv;
      varying float vRingAge;
      varying float vRingId;

      void main() {
        if (vRingAge <= 0.0 || vRingAge >= 1.0) discard;
        vec2 p = vUv * 2.0 - 1.0;
        float r = length(p);
        float a = atan(p.y, p.x);

        float tooth = 0.018 * sin(a * 9.0 + vRingId * 2.1 - uTime * 4.0) + 0.01 * cos(a * 15.0);
        float edge = r + tooth;
        float outerInk = smoothstep(0.99, 0.95, edge) * smoothstep(0.86, 0.90, edge);
        float coreBand = smoothstep(0.94, 0.90, edge) * smoothstep(0.78, 0.84, edge);
        float shear = 0.55 + 0.45 * smoothstep(-0.35, 0.35, sin(a * 9.0 + vRingId * 1.7));

        float fade = smoothstep(0.0, 0.06, vRingAge) * (1.0 - smoothstep(0.32, 1.0, vRingAge));
        float alpha = max(outerInk * 0.92, coreBand * 0.88 * shear) * fade * uOpacity;
        if (alpha < 0.02) discard;

        vec3 ink = vec3(0.14, 0.025, 0.045);
        vec3 crimson = vec3(0.92, 0.18, 0.06);
        vec3 gold = vec3(1.0, 0.90, 0.52);
        vec3 col = mix(crimson, gold, clamp(coreBand * (1.0 - vRingAge * 0.6), 0.0, 1.0));
        col = mix(col, ink, outerInk * 0.85);

        gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.94));
        #include <colorspace_fragment>
      }
    `,
  });
}

/**
 * Instanced Stylized Anime Cel-Smoke & Aftermath Plume Material (1 draw call for all 12 billowing puffs!).
 * Replaces 21 individual blurry brown Mantaflow cauliflower billboards with razor-sharp anime cel smoke:
 * dark slate-obsidian cloud shadow + warm crimson-gold rim lit from the crater center.
 */
function createStylizedPlumeMaterial(noiseTex: THREE.Texture): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.NormalBlending,
    uniforms: {
      uNoiseMap: { value: noiseTex },
      uTime: { value: 0 },
      uOpacity: { value: 1 },
    },
    vertexShader: `
      attribute vec4 aPlume;
      varying vec2 vUv;
      varying vec4 vPlume;
      void main() {
        vUv = uv;
        vPlume = aPlume;
        // Instanced spherical billboard in view space
        vec4 worldCenter = instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
        float sx = length(vec3(instanceMatrix[0][0], instanceMatrix[0][1], instanceMatrix[0][2]));
        float sy = length(vec3(instanceMatrix[1][0], instanceMatrix[1][1], instanceMatrix[1][2]));
        vec4 mvCenter = modelViewMatrix * worldCenter;
        mvCenter.xy += position.xy * vec2(sx, sy);
        gl_Position = projectionMatrix * mvCenter;
      }
    `,
    fragmentShader: `
      uniform sampler2D uNoiseMap;
      uniform float uTime;
      uniform float uOpacity;
      varying vec2 vUv;
      varying vec4 vPlume;

      void main() {
        float prog = vPlume.x;
        float seed = vPlume.y;
        float heat = vPlume.z;
        float fade = vPlume.w * uOpacity;
        if (fade <= 0.015) discard;

        vec2 p = vUv * 2.0 - 1.0;
        float r = length(p);
        float ang = atan(p.y, p.x);

        // Crisp lobed anime cloud silhouette (5 billowing lobes + subtle noise edge)
        float n = texture2D(uNoiseMap, vUv * 1.4 + vec2(seed * 0.37, -prog * 0.45)).r;
        float lobes = 0.72 + 0.12 * sin(ang * 5.0 + seed * 6.28 + prog * 1.6) + 0.07 * cos(ang * 3.0 - seed * 4.1) + (n - 0.5) * 0.12;
        float body = 1.0 - smoothstep(lobes - 0.06, lobes, r);
        float inkOutline = smoothstep(lobes - 0.10, lobes - 0.04, r) * body;
        if (body < 0.02) discard;

        // Directional top-down + under-glow cel lighting from crater heat
        float underLit = clamp(0.5 - p.y * 0.55 + (1.0 - r) * 0.25, 0.0, 1.0);
        float celBand = step(0.44, underLit + (n - 0.5) * 0.22);

        vec3 inkDark = vec3(0.05, 0.03, 0.06);
        vec3 ashMid = vec3(0.16, 0.11, 0.14);
        vec3 rimFire = mix(vec3(0.42, 0.22, 0.24), vec3(1.0, 0.46, 0.10), heat);
        vec3 goldHighlight = vec3(1.0, 0.88, 0.45);

        vec3 col = mix(ashMid, rimFire, celBand * (0.45 + 0.55 * heat));
        col = mix(col, goldHighlight, smoothstep(0.68, 0.88, underLit) * heat * 0.75);
        col = mix(col, inkDark, inkOutline * 0.85);

        gl_FragColor = vec4(col, body * fade * 0.88);
        #include <colorspace_fragment>
      }
    `,
  });
}

/** Cel-shaded volcanic obsidian shard material with glowing molten fissures (replaces flat matte brown octagons). */
function createVolcanicDebrisMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uHeat: { value: 1.0 },
    },
    vertexShader: `
      varying vec3 vNormalV;
      varying vec3 vViewPos;
      varying vec3 vLocal;
      void main() {
        vLocal = position;
        vec4 worldPos = instanceMatrix * vec4(position, 1.0);
        vec4 mv = modelViewMatrix * worldPos;
        vViewPos = -mv.xyz;
        vNormalV = normalize(normalMatrix * mat3(instanceMatrix) * normal);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      uniform float uHeat;
      varying vec3 vNormalV;
      varying vec3 vViewPos;
      varying vec3 vLocal;
      void main() {
        vec3 n = normalize(vNormalV);
        vec3 v = normalize(vViewPos);
        float ndl = dot(n, normalize(vec3(-0.3, 0.85, 0.4))) * 0.5 + 0.5;
        float ndv = clamp(abs(dot(n, v)), 0.0, 1.0);
        float rim = pow(1.0 - ndv, 2.2);

        vec3 obsidian = vec3(0.035, 0.024, 0.042);
        vec3 slate = vec3(0.11, 0.08, 0.12);
        vec3 magma = mix(vec3(0.95, 0.24, 0.04), vec3(1.0, 0.78, 0.28), rim);
        float facet = step(0.55, ndl);
        vec3 col = mix(obsidian, slate, facet);
        col += magma * rim * (0.45 + 0.95 * uHeat);
        gl_FragColor = vec4(col, 1.0);
        #include <colorspace_fragment>
      }
    `,
  });
}

/** Dedicated High-Contrast Charred Obsidian & Crimson-Gold 9-Tail Crater Ground Decal. */
function createFoxCraterMaterial(noiseTex: THREE.Texture): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -4,
    uniforms: {
      uTime: { value: 0 },
      uAge: { value: 0 },
      uDuration: { value: 12.0 },
      uNoiseMap: { value: noiseTex },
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
        float wr = r + (n1 - 0.5) * 0.14;

        // Sharp 9-tail radial scorch claw fissures + shattered obsidian rim
        float nineRays = pow(0.5 + 0.5 * cos(ang * 9.0 + n1 * 1.6), 5.0) * smoothstep(0.94, 0.16, wr);
        float cracks = smoothstep(0.66, 0.78, abs(n2 - 0.5) * 2.0 + nineRays * 0.48) * smoothstep(0.86, 0.08, wr);
        float charBasin = smoothstep(0.92, 0.26, wr);
        float outerInkRing = smoothstep(0.92, 0.84, wr) * smoothstep(0.68, 0.78, wr);

        vec3 ashChar = vec3(0.028, 0.018, 0.032);
        vec3 rimSoot = vec3(0.09, 0.055, 0.065);
        float pulse = 0.82 + 0.18 * sin(uTime * 4.2 - r * 8.0);
        vec3 magma = mix(vec3(0.94, 0.18, 0.03), vec3(1.0, 0.84, 0.30), smoothstep(0.40, 0.04, wr)) * heat * pulse * 1.5;

        vec3 col = mix(rimSoot, ashChar, smoothstep(0.74, 0.26, wr));
        col = mix(col, vec3(0.015, 0.008, 0.02), outerInkRing * 0.65);
        col += magma * (cracks * 0.95 + nineRays * 0.62 + smoothstep(0.26, 0.0, wr) * 0.72);
        float alpha = clamp(charBasin * 0.90 + cracks * 0.45, 0.0, 0.94) * fadeIn * fadeOut;
        if (alpha < 0.015) discard;
        gl_FragColor = vec4(col, alpha);
        #include <colorspace_fragment>
      }
    `,
  });
}

/**
 * Cohesive, Razor-Sharp Stylized Anime-Fire VFX Pipeline for Kitsu's Nine-Tail Ultimate!
 * Consolidated from 26 draws -> 7 instanced/batched draws with zero blurry brown cauliflower
 * flipbooks, zero additive peach-white washout, and zero flat brown octagon rocks.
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

  private fallbackNoise = createFallbackNoiseTexture();

  // 1. Sky-Piercing Sweeping Concentric Cel-Flame Pillar (1 draw, height -> 108u!)
  private pillarGeo: THREE.BufferGeometry;
  private pillarMat: THREE.ShaderMaterial;
  private pillarMesh: THREE.Mesh;

  // 1b. Arena-Spanning Crimson-Gold Shock Dome (1 draw, r -> 128u!)
  private shockDomeGeo: THREE.SphereGeometry;
  private shockDomeMat: THREE.ShaderMaterial;
  private shockDomeMesh: THREE.Mesh;

  // 2. 9-Tail Directional Sweeping Flame Arcs (1 instanced draw, 9 instances reaching 118u across arena!)
  private flameArcGeo = createFlameArcGeometry();
  private flameArcMat: THREE.ShaderMaterial;
  private flameArcMesh: THREE.InstancedMesh;

  // 3. Multi-Tier Concentric Anime Shockwave Rings (1 instanced draw, 4 instances racing to 136u perimeter!)
  private shockGeo = new THREE.PlaneGeometry(2, 2);
  private shockMat = createShockRingMaterial();
  private shockAttr = new THREE.InstancedBufferAttribute(new Float32Array(4 * 4), 4);
  private shockMesh: THREE.InstancedMesh;

  // 4. Stylized Anime Cel-Smoke Crown & Aftermath Plumes (1 instanced draw, 18 instances)
  private plumeGeo = new THREE.PlaneGeometry(1, 1);
  private plumeMat: THREE.ShaderMaterial;
  private plumeAttr = new THREE.InstancedBufferAttribute(new Float32Array(18 * 4), 4);
  private plumeMesh: THREE.InstancedMesh;
  private plumes: AftermathPlume[] = [];
  private readonly plumeCount = 18;

  // 5. Arena-Scale Charred Obsidian & Glowing Magma Crater Ground Decal (1 draw, 124x124!)
  private craterMat: THREE.ShaderMaterial;
  private craterMesh: THREE.Mesh;

  // 6. Tumbling Cel-Shaded Volcanic Basalt Shards (1 instanced draw, 32 instances)
  private debrisGeo = new THREE.OctahedronGeometry(0.82, 0);
  private debrisMat = createVolcanicDebrisMaterial();
  private debrisMesh: THREE.InstancedMesh;
  private debris: DebrisPiece[] = [];
  private readonly debrisCount = 32;

  // 7. Swirling Kyoto Autumn Leaves & Incandescent Embers (1 instanced draw, 48 instances)
  private emberGeo = createLeafShardGeometry();
  private emberMat = new THREE.MeshBasicMaterial({ color: '#ffffff', side: THREE.DoubleSide });
  private emberMesh: THREE.InstancedMesh;
  private embers: MapleEmber[] = [];
  private readonly emberCount = 48;

  constructor() {
    this.group.name = 'fox-ultimate-v5-mantaflow-vfx';
    this.group.visible = false;

    this.pillarGeo = new THREE.CylinderGeometry(4.8, 10.2, 42, 28, 8, true);
    this.pillarGeo.translate(0, 21, 0);
    this.pillarMat = createFlamePillarMaterial(this.fallbackNoise);
    this.pillarMesh = new THREE.Mesh(this.pillarGeo, this.pillarMat);
    this.pillarMesh.name = 'fox-cel-flame-pillar';
    this.pillarMesh.renderOrder = 14;
    this.pillarMesh.visible = false;
    this.group.add(this.pillarMesh);

    this.shockDomeGeo = new THREE.SphereGeometry(1, 48, 20, 0, Math.PI * 2, 0, Math.PI * 0.5);
    this.shockDomeMat = createFoxShockDomeMaterial(this.fallbackNoise);
    this.shockDomeMesh = new THREE.Mesh(this.shockDomeGeo, this.shockDomeMat);
    this.shockDomeMesh.name = 'fox-arena-shock-dome';
    this.shockDomeMesh.renderOrder = 13;
    this.shockDomeMesh.visible = false;
    this.group.add(this.shockDomeMesh);

    this.flameArcMat = createFlameArcMaterial(this.fallbackNoise);
    this.flameArcMesh = new THREE.InstancedMesh(this.flameArcGeo, this.flameArcMat, 9);
    this.flameArcMesh.name = 'fox-nine-tail-arcs';
    this.flameArcMesh.count = 0;
    this.flameArcMesh.visible = false;
    this.flameArcMesh.frustumCulled = false;
    this.flameArcMesh.renderOrder = 15;
    this.flameArcMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.group.add(this.flameArcMesh);

    this.shockGeo.rotateX(-Math.PI / 2);
    this.shockGeo.setAttribute('aRing', this.shockAttr);
    this.shockMesh = new THREE.InstancedMesh(this.shockGeo, this.shockMat, 4);
    this.shockMesh.name = 'fox-anime-shock-rings';
    this.shockMesh.count = 0;
    this.shockMesh.visible = false;
    this.shockMesh.frustumCulled = false;
    this.shockMesh.renderOrder = 12;
    this.shockMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.group.add(this.shockMesh);

    this.plumeGeo.setAttribute('aPlume', this.plumeAttr);
    this.plumeMat = createStylizedPlumeMaterial(this.fallbackNoise);
    this.plumeMesh = new THREE.InstancedMesh(this.plumeGeo, this.plumeMat, this.plumeCount);
    this.plumeMesh.name = 'fox-cel-smoke-plumes';
    this.plumeMesh.count = 0;
    this.plumeMesh.visible = false;
    this.plumeMesh.frustumCulled = false;
    this.plumeMesh.renderOrder = 13;
    this.plumeMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.group.add(this.plumeMesh);
    for (let i = 0; i < this.plumeCount; i++) {
      this.plumes.push({
        x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0,
        age: 0, life: 1, startSize: 8, endSize: 22, seed: (i * 0.618034) % 1, phase: i,
      });
    }

    const craterGeo = new THREE.PlaneGeometry(124, 124);
    this.craterMat = createFoxCraterMaterial(this.fallbackNoise);
    this.craterMesh = new THREE.Mesh(craterGeo, this.craterMat);
    this.craterMesh.rotation.x = -Math.PI / 2;
    this.craterMesh.position.y = -0.35;
    this.craterMesh.renderOrder = 4;
    this.craterMesh.visible = false;
    this.group.add(this.craterMesh);

    this.debrisMesh = new THREE.InstancedMesh(this.debrisGeo, this.debrisMat, this.debrisCount);
    this.debrisMesh.name = 'fox-volcanic-debris';
    this.debrisMesh.count = 0;
    this.debrisMesh.visible = false;
    this.debrisMesh.frustumCulled = false;
    this.debrisMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.group.add(this.debrisMesh);

    this.emberMesh = new THREE.InstancedMesh(this.emberGeo, this.emberMat, this.emberCount);
    this.emberMesh.name = 'fox-embers-leaves';
    this.emberMesh.count = 0;
    this.emberMesh.visible = false;
    this.emberMesh.frustumCulled = false;
    this.emberMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.group.add(this.emberMesh);
  }

  private bindLoadedAssets() {
    if (this.texturesBound) return;
    const tex = pilotV5Assets.getFoxTextures();
    if (tex.erosionNoise) {
      this.pillarMat.uniforms.uNoiseMap.value = tex.erosionNoise;
      this.shockDomeMat.uniforms.uNoiseMap.value = tex.erosionNoise;
      this.flameArcMat.uniforms.uNoiseMap.value = tex.erosionNoise;
      this.plumeMat.uniforms.uNoiseMap.value = tex.erosionNoise;
      this.craterMat.uniforms.uNoiseMap.value = tex.erosionNoise;
      this.texturesBound = true;
    }
  }

  /** Pre-compiles every FoxUltimateVfx shader program up front to eliminate first-cast compile hitch. */
  prewarm(renderer: THREE.WebGLRenderer, camera: THREE.Camera, scene?: THREE.Scene) {
    this.bindLoadedAssets();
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

  setFlipbookQuality(q: FoxFlipbookQuality) {
    this.quality = q;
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
    this.pillarMesh.position.set(x, -0.2, z);
    this.shockDomeMesh.position.set(x, -0.2, z);

    // Seed stylized billowing cel-smoke crown (8 colossal impact crown puffs + 10 rising aftermath)
    for (let i = 0; i < this.plumes.length; i++) {
      const a = (i / this.plumes.length) * Math.PI * 2 + (i % 3) * 0.38;
      const isCrown = i < 8;
      const r = isCrown ? 14.0 + (i % 3) * 6.5 : 8.0 + (i % 4) * 8.5;
      const p = this.plumes[i];
      p.x = x + Math.cos(a) * r;
      p.z = z + Math.sin(a) * r;
      p.y = isCrown ? 9.0 + (i % 3) * 5.0 : 2.2 + (i % 3) * 2.0;
      p.vx = Math.cos(a) * (isCrown ? 22.0 : 2.8 + (i % 3) * 0.9);
      p.vz = Math.sin(a) * (isCrown ? 22.0 : 2.8 + (i % 3) * 0.9);
      p.vy = isCrown ? 11.5 : 4.2 + (i % 4) * 1.2;
      p.age = isCrown ? 0 : -0.45 - (i % 5) * 0.36;
      p.life = isCrown ? 2.1 : 4.6 + (i % 3) * 0.9;
      p.startSize = isCrown ? 16.0 : 9.0 + (i % 3) * 2.8;
      p.endSize = isCrown ? 38.0 : 24.0 + (i % 4) * 4.2;
    }

    // Seed 32 angular cel-shaded volcanic basalt shards blasting across the arena
    this.debris = [];
    for (let i = 0; i < this.debrisCount; i++) {
      const a = (i / this.debrisCount) * Math.PI * 2 + ((i * 19) % 11) * 0.08;
      const spd = 22 + (i % 7) * 8.5;
      this.debris.push({
        x: x + Math.cos(a) * (5.5 + (i % 4) * 3.0),
        y: 1.0 + (i % 3) * 1.1,
        z: z + Math.sin(a) * (5.5 + (i % 4) * 3.0),
        vx: Math.cos(a) * spd,
        vy: 20 + (i % 5) * 6.8,
        vz: Math.sin(a) * spd,
        rx: i * 0.7, ry: i * 1.1, rz: i * 0.4,
        vrx: 4.4 + (i % 4) * 1.6,
        vry: 3.2 + (i % 3) * 1.9,
        sx: 0.95 + (i % 3) * 0.52,
        sy: 1.45 + (i % 4) * 0.65,
        sz: 0.72 + (i % 3) * 0.38,
        age: 0,
        life: 3.8 + (i % 4) * 0.65,
        bounced: false,
      });
    }

    // Seed 48 swirling crimson-gold embers & Kyoto maple leaves across the arena
    this.embers = [];
    for (let i = 0; i < this.emberCount; i++) {
      const a = (i / this.emberCount) * Math.PI * 2 + (i % 5) * 0.25;
      const spd = 18 + (i % 8) * 6.8;
      const isLeaf = i % 3 === 0;
      this.embers.push({
        x: x + Math.cos(a) * (7.0 + (i % 6) * 4.2),
        y: 2.0 + (i % 5) * 2.4,
        z: z + Math.sin(a) * (7.0 + (i % 6) * 4.2),
        vx: Math.cos(a) * spd,
        vy: 11.0 + (i % 6) * 3.8,
        vz: Math.sin(a) * spd,
        rot: i * 0.6,
        spin: 3.8 + (i % 4) * 1.8,
        age: 0,
        life: 4.4 + (i % 5) * 1.0,
        isLeaf,
      });
      tmpCol.set(isLeaf ? (i % 2 === 0 ? '#d82818' : '#ff6a18') : '#ffd452');
      this.emberMesh.setColorAt(i, tmpCol);
    }
    if (this.emberMesh.instanceColor) this.emberMesh.instanceColor.needsUpdate = true;
  }

  clear() {
    this.active = false;
    this.age = 0;
    this.group.visible = false;
    this.pillarMesh.visible = false;
    this.shockDomeMesh.visible = false;
    this.flameArcMesh.visible = false;
    this.flameArcMesh.count = 0;
    this.shockMesh.visible = false;
    this.shockMesh.count = 0;
    this.plumeMesh.visible = false;
    this.plumeMesh.count = 0;
    this.craterMesh.visible = false;
    this.debrisMesh.visible = false;
    this.debrisMesh.count = 0;
    this.emberMesh.visible = false;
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

    // 1. Sky-Piercing Concentric Cel-Flame Pillar (0.0s .. 2.15s, height -> 108u!)
    if (t < 2.15) {
      const p = t / 2.15;
      const erupt = 1.0 - Math.pow(1.0 - Math.min(1, p * 2.5), 2.5);
      this.pillarMesh.visible = true;
      const rad = (reducedMotion ? 1.5 : 1.4 + erupt * 2.45) * (1.0 - p * 0.16);
      const h = reducedMotion ? 1.15 : 0.95 + erupt * 1.72;
      this.pillarMesh.scale.set(rad, h, rad);
      this.pillarMesh.rotation.y = reducedMotion ? 0 : t * 2.1;
      this.pillarMat.uniforms.uTime.value = reducedMotion ? 0 : t;
      this.pillarMat.uniforms.uProgress.value = p;
      this.pillarMat.uniforms.uOpacity.value = (1.0 - Math.pow(p, 2.2)) * (reducedMotion ? 0.55 : 1.0);
    } else {
      this.pillarMesh.visible = false;
    }

    // 1b. Arena-Spanning Crimson-Gold Shock Dome (0.0s .. 1.90s, r -> 128u!)
    if (t < 1.90) {
      const p = t / 1.90;
      const ease = 1.0 - Math.pow(1.0 - p, 2.4);
      this.shockDomeMesh.visible = true;
      const domeR = reducedMotion ? 42.0 : 16.0 + ease * 116.0;
      this.shockDomeMesh.scale.set(domeR, domeR * 0.54, domeR);
      this.shockDomeMesh.rotation.y = reducedMotion ? 0 : t * 0.55;
      this.shockDomeMat.uniforms.uTime.value = reducedMotion ? 0 : t;
      this.shockDomeMat.uniforms.uProgress.value = p;
      this.shockDomeMat.uniforms.uOpacity.value = reducedMotion ? 0.48 : 0.96;
    } else {
      this.shockDomeMesh.visible = false;
    }

    // 2. 9-Tail Sweeping Directional Cel-Flame Arcs (0.0s .. 2.05s, reaching 118u across the entire arena!)
    if (t < 2.05) {
      const p = t / 2.05;
      const erupt = 1.0 - Math.pow(1.0 - Math.min(1, p * 2.6), 2.4);
      const count = reducedMotion ? 3 : 9;
      const swirl = reducedMotion ? 0 : p * 0.72;
      for (let i = 0; i < count; i++) {
        const ang = (i / count) * Math.PI * 2 + swirl;
        const variance = 0.88 + (i % 3) * 0.13;
        dummy.position.set(this.originX, 1.4 + erupt * 2.6, this.originZ);
        dummy.rotation.set(0, ang, (i % 2 === 0 ? 0.08 : -0.04) + p * 0.12);
        dummy.scale.set(
          (24.0 + erupt * 96.0) * variance,
          (24.0 + erupt * 48.0) * variance,
          (20.0 + erupt * 34.0) * variance,
        );
        dummy.updateMatrix();
        this.flameArcMesh.setMatrixAt(i, dummy.matrix);
      }
      this.flameArcMesh.count = count;
      this.flameArcMesh.visible = true;
      this.flameArcMesh.instanceMatrix.needsUpdate = true;
      this.flameArcMat.uniforms.uTime.value = reducedMotion ? 0 : t;
      this.flameArcMat.uniforms.uProgress.value = p;
      this.flameArcMat.uniforms.uOpacity.value = (1.0 - p * 0.70) * (reducedMotion ? 0.55 : 1.0);
    } else {
      this.flameArcMesh.visible = false;
      this.flameArcMesh.count = 0;
    }

    // 3. Multi-Tier Concentric Anime Shockwave Rings racing to arena perimeter (0.0s .. 1.95s, r -> 136u!)
    if (t < 1.95) {
      const ringDelays = [0.0, 0.12, 0.25, 0.38];
      const ringCount = reducedMotion ? 1 : 4;
      let vis = 0;
      for (let i = 0; i < ringCount; i++) {
        const local = t - ringDelays[i];
        const dur = 1.45 - i * 0.06;
        if (local < 0 || local >= dur) continue;
        const prog = local / dur;
        const ease = 1.0 - Math.pow(1.0 - prog, 2.3);
        const rad = reducedMotion ? 45.0 : 12.0 + ease * (132.0 - i * 10.0);
        dummy.position.set(this.originX, 0.2 + i * 0.3, this.originZ);
        dummy.rotation.set(0, reducedMotion ? 0 : t * (i % 2 ? -0.45 : 0.45), 0);
        dummy.scale.set(rad, 1, rad);
        dummy.updateMatrix();
        this.shockMesh.setMatrixAt(vis, dummy.matrix);
        this.shockAttr.setXYZW(vis, prog, i, 0, 0);
        vis++;
      }
      this.shockMesh.count = vis;
      this.shockMesh.visible = vis > 0;
      if (vis > 0) {
        this.shockMesh.instanceMatrix.needsUpdate = true;
        this.shockAttr.needsUpdate = true;
        this.shockMat.uniforms.uTime.value = reducedMotion ? 0 : t;
        this.shockMat.uniforms.uOpacity.value = reducedMotion ? 0.45 : 0.96;
      }
    } else {
      this.shockMesh.visible = false;
      this.shockMesh.count = 0;
    }

    // 4. High-Contrast Charred Magma Crater Ground Decal
    this.craterMat.uniforms.uTime.value = reducedMotion ? 0 : t;
    this.craterMat.uniforms.uAge.value = t;
    this.craterMat.uniforms.uDuration.value = this.totalDuration;

    // 5. Stylized Anime Cel-Smoke Plumes (1 instanced draw for all plumes!)
    let plumeVis = 0;
    const maxPlumes = reducedMotion ? 3 : this.plumeCount;
    const globalCool = Math.max(0.0, 1.0 - Math.max(0.0, (t - 6.8) / 5.2));
    for (let i = 0; i < maxPlumes; i++) {
      const p = this.plumes[i];
      p.age += dt;
      if (p.age < 0) continue;
      if (p.age >= p.life) {
        if (i >= 8 && t < 7.2) {
          const a = (i / this.plumeCount) * Math.PI * 2 + t * 0.7;
          const r = 7.0 + (i % 4) * 7.5;
          p.x = this.originX + Math.cos(a) * r;
          p.z = this.originZ + Math.sin(a) * r;
          p.y = 1.8;
          p.age = 0;
        } else {
          continue;
        }
      }
      const prog = p.age / p.life;
      p.x += p.vx * dt * (1.0 - prog * 0.55);
      p.z += p.vz * dt * (1.0 - prog * 0.55);
      p.y += p.vy * dt * (0.78 + 0.3 * (1.0 - prog));
      const sz = p.startSize + (p.endSize - p.startSize) * Math.pow(prog, 0.7);
      const heat = i < 8 ? Math.max(0, 1.0 - prog * 1.15) : Math.max(0, 0.55 * globalCool * (1.0 - prog));
      const fade = Math.sin(prog * Math.PI) * (i < 8 ? 0.86 : 0.58 * globalCool);
      dummy.position.set(p.x, p.y, p.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(sz, sz, 1);
      dummy.updateMatrix();
      this.plumeMesh.setMatrixAt(plumeVis, dummy.matrix);
      this.plumeAttr.setXYZW(plumeVis, prog, p.seed, heat, fade);
      plumeVis++;
    }
    this.plumeMesh.count = plumeVis;
    this.plumeMesh.visible = plumeVis > 0;
    if (plumeVis > 0) {
      this.plumeMesh.instanceMatrix.needsUpdate = true;
      this.plumeAttr.needsUpdate = true;
      this.plumeMat.uniforms.uTime.value = reducedMotion ? 0 : t;
      this.plumeMat.uniforms.uOpacity.value = reducedMotion ? 0.5 : 1.0;
    }

    // 6. Tumbling Cel-Shaded Volcanic Basalt Shards
    let debVis = 0;
    if (!reducedMotion) {
      this.debrisMat.uniforms.uHeat.value = Math.max(0, 1.0 - t / 3.2);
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
        dummy.scale.set(d.sx * shrink, d.sy * shrink, d.sz * shrink);
        dummy.updateMatrix();
        this.debrisMesh.setMatrixAt(debVis++, dummy.matrix);
      }
    }
    this.debrisMesh.count = debVis;
    this.debrisMesh.visible = debVis > 0;
    if (debVis > 0) this.debrisMesh.instanceMatrix.needsUpdate = true;

    // 7. Swirling Embers & Autumn Leaves
    let embVis = 0;
    if (!reducedMotion) {
      for (const e of this.embers) {
        e.age += dt;
        if (e.age >= e.life) continue;
        const p = e.age / e.life;
        e.vx *= Math.pow(0.45, dt);
        e.vz *= Math.pow(0.45, dt);
        e.vy = e.isLeaf ? e.vy - 3.6 * dt : e.vy * Math.pow(0.6, dt) + 0.8 * dt;
        e.x += (e.vx + Math.sin(t * 2.5 + e.rot) * 1.6) * dt;
        e.z += (e.vz + Math.cos(t * 2.1 + e.rot) * 1.6) * dt;
        e.y = Math.max(-0.2, e.y + e.vy * dt);
        e.rot += e.spin * dt;
        const scl = (e.isLeaf ? 1.15 : 0.72) * Math.sin(Math.min(1, p) * Math.PI);
        dummy.position.set(e.x, e.y, e.z);
        dummy.rotation.set(e.rot, e.rot * 0.7, e.rot * 1.3);
        dummy.scale.setScalar(Math.max(0.01, scl));
        dummy.updateMatrix();
        this.emberMesh.setMatrixAt(embVis++, dummy.matrix);
      }
    }
    this.emberMesh.count = embVis;
    this.emberMesh.visible = embVis > 0;
    if (embVis > 0) this.emberMesh.instanceMatrix.needsUpdate = true;
  }

  dispose() {
    this.clear();
    this.fallbackNoise.dispose();
    this.pillarGeo.dispose();
    this.pillarMat.dispose();
    this.shockDomeGeo.dispose();
    this.shockDomeMat.dispose();
    this.flameArcGeo.dispose();
    this.flameArcMat.dispose();
    this.shockGeo.dispose();
    this.shockMat.dispose();
    this.shockMesh.dispose();
    this.plumeGeo.dispose();
    this.plumeMat.dispose();
    this.plumeMesh.dispose();
    this.craterMesh.geometry.dispose();
    this.craterMat.dispose();
    this.debrisGeo.dispose();
    this.debrisMat.dispose();
    this.debrisMesh.dispose();
    this.emberGeo.dispose();
    this.emberMat.dispose();
    this.emberMesh.dispose();
    this.flameArcMesh.dispose();
    this.group.removeFromParent();
  }
}
