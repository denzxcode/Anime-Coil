import * as THREE from 'three';
import {
  Arena,
  KI_CHARGE,
  VEIL_RADIUS,
  angleDelta,
  serpentScale,
  type GameEvent,
} from './simulation';
import type { DetailProfile } from './worlds/types';
import type { RenderAnchor } from './vfx-anchors';

export interface PilotVfxMeshes {
  kiLance?: THREE.BufferGeometry;
  foxMantle?: THREE.BufferGeometry;
}

interface GroundScorch {
  x: number;
  z: number;
  angle: number;
  age: number;
  duration: number;
  radius: number;
  kindIdx: number; // 0=fox, 1=ki, 2=veil, 3=graze
}

interface BurstParticle {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  age: number;
  life: number;
  size: number;
  color: THREE.Color;
  gravity: number;
  drag: number;
  kind: 'spark' | 'smoke' | 'ember';
}

interface WhipArc {
  x: number;
  y: number;
  z: number;
  angle: number;
  age: number;
  life: number;
  scale: number;
  color: THREE.Color;
}

interface HitCross {
  x: number;
  y: number;
  z: number;
  angle: number;
  age: number;
  life: number;
  scale: number;
  r: number;
  g: number;
  b: number;
}

interface AfterimageRing {
  x: number;
  y: number;
  z: number;
  angle: number;
  age: number;
  life: number;
  scale: number;
}

const dummy = new THREE.Object3D();
const tmpColor = new THREE.Color();

/** Procedural fallback twisted helical lance geometry (upgraded when Blender pilot GLB is loaded). */
function createFallbackKiLance(): THREE.BufferGeometry {
  const geo = new THREE.CylinderGeometry(0.14, 0.72, 4.8, 12, 8, true);
  geo.rotateX(Math.PI / 2);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const twist = z * 0.95;
    const c = Math.cos(twist), s = Math.sin(twist);
    const rib = 1 + 0.14 * Math.sin(Math.atan2(y, x) * 4 + z * 2.2);
    pos.setXYZ(i, (x * c - y * s) * rib, (x * s + y * c) * rib, z);
  }
  geo.computeVertexNormals();
  return geo;
}

/** Procedural fallback swept flame-vortex mantle for Fox Rush (upgraded when Blender pilot GLB is loaded). */
function createFallbackFoxMantle(): THREE.BufferGeometry {
  const geo = new THREE.ConeGeometry(1.35, 3.5, 14, 6, true);
  geo.rotateX(-Math.PI / 2);
  geo.translate(0, 0.1, -1.1);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const swirl = z * 0.65;
    const c = Math.cos(swirl), s = Math.sin(swirl);
    const flute = 1 + 0.16 * Math.sin(Math.atan2(y, x) * 5 + z * 1.4);
    pos.setXYZ(i, (x * c - y * s) * flute, (x * s + y * c) * flute * 0.78, z);
  }
  geo.computeVertexNormals();
  return geo;
}

function createFireMantleMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.NormalBlending,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: { value: 0 },
      uIntensity: { value: 0 },
    },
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
      uniform float uIntensity;
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewPos;
      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
      }
      float noise(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
                   mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
      }
      void main() {
        float flow = noise(vec2(vUv.x * 7.0 + uTime * 1.4, vUv.y * 5.5 + uTime * 10.5));
        float flow2 = noise(vec2(vUv.x * 13.0 - uTime * 2.1, vUv.y * 9.0 + uTime * 14.5));
        float flames = flow * 0.62 + flow2 * 0.38;
        float rearFade = smoothstep(0.0, 0.26, vUv.y);
        float ridge = 1.0 - abs(vUv.x - 0.5) * 2.0;
        float erode = smoothstep(0.24, 0.68, flames + vUv.y * 0.44 + ridge * 0.18);
        float fresnel = pow(1.0 - abs(dot(normalize(vNormalView), normalize(vViewPos))), 1.55);
        // High-contrast cel crimson-gold flame mantle (zero white blowout over Kitsu's head!)
        vec3 inkRim = vec3(0.24, 0.03, 0.04);
        vec3 crimson = vec3(0.92, 0.15, 0.05);
        vec3 orange = vec3(1.0, 0.48, 0.08);
        vec3 gold = vec3(1.0, 0.90, 0.45);
        float band = clamp(flames + fresnel * 0.28 + ridge * 0.16, 0.0, 1.0);
        vec3 col = mix(crimson, orange, smoothstep(0.25, 0.55, band));
        col = mix(col, gold, smoothstep(0.66, 0.90, band + vUv.y * 0.22));
        col = mix(col, inkRim, smoothstep(0.68, 0.92, fresnel) * 0.55);
        float alpha = clamp(erode * rearFade * (0.42 + fresnel * 0.48) * uIntensity, 0.0, 0.84);
        if (alpha < 0.02) discard;
        gl_FragColor = vec4(col, alpha);
        #include <colorspace_fragment>
      }
    `,
  });
}

function createFoxRibbonMaterial(tintHex: string) {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.NormalBlending,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: { value: 0 },
      uIntensity: { value: 0 },
      uTint: { value: new THREE.Color(tintHex) },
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
      uniform float uIntensity;
      uniform vec3 uTint;
      varying vec2 vUv;
      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
      }
      float noise(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
                   mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
      }
      void main() {
        float across = 1.0 - abs(vUv.y * 2.0 - 1.0);
        float streak = noise(vec2(vUv.x * 8.0 - uTime * 12.0, vUv.y * 3.0));
        float tailFade = smoothstep(0.0, 0.12, vUv.x) * smoothstep(1.0, 0.12, vUv.x);
        float erode = smoothstep(0.20, 0.68, across * 0.88 + streak * 0.42 - vUv.x * 0.22);
        vec3 core = vec3(1.0, 0.94, 0.62);
        vec3 inkEdge = vec3(0.28, 0.04, 0.04);
        vec3 col = mix(uTint, core, smoothstep(0.55, 0.88, across + streak * 0.18));
        col = mix(inkEdge, col, smoothstep(0.08, 0.28, across));
        float alpha = erode * tailFade * uIntensity * 0.90;
        if (alpha < 0.02) discard;
        gl_FragColor = vec4(col, alpha);
        #include <colorspace_fragment>
      }
    `,
  });
}

function createFoxClawMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    uniforms: {
      uTime: { value: 0 },
      uIntensity: { value: 0 },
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
      uniform float uIntensity;
      varying vec2 vUv;
      void main() {
        float c1 = smoothstep(0.12, 0.02, abs(vUv.y - 0.28));
        float c2 = smoothstep(0.14, 0.02, abs(vUv.y - 0.50));
        float c3 = smoothstep(0.12, 0.02, abs(vUv.y - 0.72));
        float claws = clamp(c1 + c2 * 1.1 + c3, 0.0, 1.0);
        float flicker = 0.80 + 0.20 * sin(vUv.x * 18.0 - uTime * 16.0);
        float tailFade = smoothstep(0.0, 0.1, vUv.x) * smoothstep(1.0, 0.08, vUv.x);
        vec3 col = mix(vec3(0.95, 0.22, 0.06), vec3(1.0, 0.88, 0.45), claws * 0.72);
        float alpha = claws * tailFade * flicker * uIntensity * 0.62;
        if (alpha < 0.02) discard;
        gl_FragColor = vec4(col * 1.15, alpha);
      }
    `,
  });
}

function createDynamicRibbonGeometry(segments: number): THREE.BufferGeometry {
  const geo = new THREE.BufferGeometry();
  const vertCount = (segments + 1) * 2;
  const positions = new Float32Array(vertCount * 3);
  const uvs = new Float32Array(vertCount * 2);
  const indices: number[] = [];
  for (let i = 0; i <= segments; i++) {
    const u = i / segments;
    uvs[i * 4 + 0] = u;
    uvs[i * 4 + 1] = 0;
    uvs[i * 4 + 2] = u;
    uvs[i * 4 + 3] = 1;
    if (i < segments) {
      const a = i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      indices.push(a, c, b, b, c, d);
    }
  }
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  return geo;
}

/** Instanced Ki Cannon Energy Lance material — blazing ice-white core & azure plasma helix. */
function createKiLanceMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: { value: 0 },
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
        vNormalView = normalize(normalMatrix * mat3(instanceMatrix) * normal);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewPos;
      void main() {
        float helix = sin((vUv.x * 6.28318 * 3.0) + (vUv.y * 16.0) - uTime * 26.0) * 0.5 + 0.5;
        float coreBand = smoothstep(0.12, 0.86, helix);
        float ndv = clamp(abs(dot(normalize(vNormalView), normalize(vViewPos))), 0.0, 1.0);
        float rim = pow(1.0 - ndv, 1.45);
        float tail = smoothstep(0.0, 0.22, vUv.y) * smoothstep(1.0, 0.72, vUv.y);
        vec3 whiteCore = vec3(0.96, 1.0, 1.0);
        vec3 azure = vec3(0.14, 0.78, 1.0);
        vec3 goldArc = vec3(1.0, 0.82, 0.34);
        vec3 col = mix(azure, whiteCore, clamp(ndv * 0.85 + coreBand * 0.35, 0.0, 1.0));
        col = mix(col, goldArc, rim * step(0.62, helix) * 0.65);
        float alpha = (0.48 + coreBand * 0.45 + rim * 0.38) * tail;
        gl_FragColor = vec4(col * 1.45, clamp(alpha, 0.0, 0.98));
      }
    `,
  });
}

/** Instanced crisp Ki Cannon plasma beam trail streaking behind every shot. */
function createKiTrailMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: { value: 0 },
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
      uniform float uTime;
      varying vec2 vUv;
      void main() {
        float across = abs(vUv.y * 2.0 - 1.0);
        float core = 1.0 - smoothstep(0.05, 0.45, across);
        float halo = 1.0 - smoothstep(0.20, 0.95, across);
        float pulse = 0.8 + 0.2 * sin(vUv.x * 24.0 - uTime * 32.0);
        float along = smoothstep(0.0, 0.14, vUv.x) * smoothstep(1.0, 0.08, vUv.x);
        vec3 col = mix(vec3(0.12, 0.74, 1.0), vec3(0.94, 1.0, 1.0), core);
        float alpha = (halo * 0.55 + core * 0.65) * along * pulse;
        if (alpha < 0.02) discard;
        gl_FragColor = vec4(col * 1.4, clamp(alpha, 0.0, 0.92));
      }
    `,
  });
}

/** Pomu Elastic Twist: Bold cel-shaded stretching pink-cream rubber whip-arc & wind-snap ring! */
function createPomuWhipRingMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: { value: 0 },
      uIntensity: { value: 0 },
      uTurn: { value: 0 },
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
      uniform float uIntensity;
      uniform float uTurn;
      varying vec2 vUv;
      void main() {
        vec2 p = vUv * 2.0 - 1.0;
        // Dynamic rubber stretch oval responding to Pomu's turn whip
        float stretch = 1.0 + abs(uTurn) * 0.28;
        vec2 sp = vec2(p.x / stretch, p.y * (1.0 + abs(uTurn) * 0.12));
        float r = length(sp);
        if (r > 1.0) discard;
        float ang = atan(sp.y, sp.x);

        // Twin sweeping rubber whip-arcs + crisp outer wind-snap ring
        float spinA = ang - uTime * 6.5 * (uTurn >= 0.0 ? 1.0 : -1.0);
        float arcMaskA = smoothstep(-0.25, 0.55, sin(spinA * 2.0));
        float whipBand = smoothstep(0.92, 0.84, r) * smoothstep(0.58, 0.72, r) * arcMaskA;
        float innerSnap = smoothstep(0.62, 0.56, r) * smoothstep(0.46, 0.51, r) * smoothstep(-0.1, 0.6, cos(spinA * 2.0 + 0.8));
        float inkRim = smoothstep(0.95, 0.90, r) * smoothstep(0.84, 0.88, r) * arcMaskA;

        vec3 ink = vec3(0.22, 0.08, 0.14);
        vec3 bubblePink = vec3(1.0, 0.36, 0.62);
        vec3 cream = vec3(1.0, 0.94, 0.82);

        vec3 col = mix(bubblePink, cream, smoothstep(0.68, 0.84, r) * 0.85 + innerSnap * 0.75);
        col = mix(col, ink, inkRim * 0.72);
        float alpha = clamp(max(whipBand * 0.92, max(innerSnap * 0.80, inkRim * 0.85)), 0.0, 0.92) * uIntensity;
        if (alpha < 0.02) discard;
        gl_FragColor = vec4(col, alpha);
        #include <colorspace_fragment>
      }
    `,
  });
}

/** Shiro Infinity Veil: Translucent volumetric violet spatial dome with pulsing geometric/hex distortion rim! */
function createVeilDomeMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.NormalBlending,
    uniforms: {
      uTime: { value: 0 },
      uOpacity: { value: 0 },
      uCollapse: { value: 0 },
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
      uniform float uTime;
      uniform float uOpacity;
      uniform float uCollapse;
      varying vec3 vNormalV;
      varying vec3 vViewPos;
      varying vec3 vLocalDir;
      void main() {
        float ndv = clamp(abs(dot(normalize(vNormalV), normalize(vViewPos))), 0.0, 1.0);
        float fresnel = pow(1.0 - ndv, 1.9);

        // Crisp pulsing geometric/hex spatial-warp rim + subtle caustic ripples
        float ang = atan(vLocalDir.z, vLocalDir.x);
        float hexA = abs(sin(ang * 12.0 + vLocalDir.y * 10.0 - uTime * 2.4));
        float hexB = abs(sin(ang * 12.0 - vLocalDir.y * 10.0 + uTime * 1.9));
        float hexEdge = smoothstep(0.84, 0.98, max(hexA, hexB)) * (0.35 + 0.65 * fresnel);
        float pulseWave = pow(0.5 + 0.5 * sin(vLocalDir.y * 14.0 - uTime * 5.2), 4.0);
        float baseBand = smoothstep(0.0, 0.07, vLocalDir.y) * smoothstep(0.30, 0.02, vLocalDir.y);
        float collapseWave = uCollapse > 0.01 ? smoothstep(0.14, 0.0, abs(vLocalDir.y - (1.0 - uCollapse))) : 0.0;

        vec3 voidViolet = vec3(0.24, 0.08, 0.66);
        vec3 spatialLavender = vec3(0.68, 0.42, 1.0);
        vec3 causticCyan = vec3(0.54, 0.94, 1.0);

        vec3 col = mix(voidViolet, spatialLavender, clamp(fresnel * 0.72 + pulseWave * 0.32, 0.0, 1.0));
        col = mix(col, causticCyan, clamp(hexEdge * 0.85 + baseBand * 0.72 + collapseWave, 0.0, 1.0));

        float alpha = (0.06 + fresnel * 0.46 + baseBand * 0.38 + hexEdge * 0.34 + pulseWave * fresnel * 0.18 + collapseWave * 0.55) * uOpacity;
        if (alpha < 0.015) discard;
        gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.82));
        #include <colorspace_fragment>
      }
    `,
  });
}

/** Instanced 4-point sakuga anime hit-confirm / KO / knockback cross-flash (1 draw call, 0 when idle). */
function createHitCrossMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    vertexShader: `
      attribute vec4 aCross;
      varying vec2 vUv;
      varying vec4 vCross;
      void main() {
        vUv = uv;
        vCross = aCross;
        vec4 worldPos = instanceMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * modelViewMatrix * worldPos;
      }
    `,
    fragmentShader: `
      varying vec2 vUv;
      varying vec4 vCross;
      void main() {
        float life = vCross.w;
        if (life <= 0.01) discard;
        vec2 p = vUv * 2.0 - 1.0;
        float r = length(p);
        float ax = exp(-abs(p.y) * 14.0) * (1.0 - smoothstep(0.0, 0.98, abs(p.x)));
        float ay = exp(-abs(p.x) * 14.0) * (1.0 - smoothstep(0.0, 0.98, abs(p.y)));
        float diag = exp(-abs(abs(p.x) - abs(p.y)) * 18.0) * (1.0 - smoothstep(0.0, 0.62, r)) * 0.55;
        float core = exp(-r * r * 14.0);
        float star = clamp(core * 1.3 + ax + ay + diag, 0.0, 1.0);
        if (star < 0.03) discard;
        vec3 tint = vCross.rgb;
        vec3 col = mix(tint, vec3(1.0, 0.99, 0.95), clamp(core + star * 0.45, 0.0, 1.0));
        gl_FragColor = vec4(col * 1.5, star * life);
      }
    `,
  });
}

/** Instanced Fox Rush sonic speed-afterimage ring shader (1 draw call for up to 6 rings). */
function createFoxAfterimageMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    vertexShader: `
      attribute float aLife;
      varying vec2 vUv;
      varying float vLife;
      void main() {
        vUv = uv;
        vLife = aLife;
        vec4 worldPos = instanceMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * modelViewMatrix * worldPos;
      }
    `,
    fragmentShader: `
      varying vec2 vUv;
      varying float vLife;
      void main() {
        if (vLife <= 0.01) discard;
        vec2 p = vUv * 2.0 - 1.0;
        float r = length(p);
        float ring = smoothstep(0.98, 0.88, r) * smoothstep(0.68, 0.82, r);
        if (ring < 0.02) discard;
        vec3 col = mix(vec3(1.0, 0.28, 0.05), vec3(1.0, 0.88, 0.42), smoothstep(0.76, 0.92, r));
        gl_FragColor = vec4(col * 1.35, ring * vLife * 0.78);
      }
    `,
  });
}

function createVeilDomainMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: { value: 0 },
      uOpacity: { value: 0 },
      uCollapse: { value: 0 },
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
      uniform float uOpacity;
      uniform float uCollapse;
      varying vec2 vUv;
      void main() {
        vec2 p = vUv * 2.0 - 1.0;
        float r = length(p);
        if (r > 1.0) discard;
        float ang = atan(p.y, p.x);
        float ripple = sin(r * 18.0 - uTime * 4.8 + sin(ang * 6.0 + uTime * 1.8) * 0.5) * 0.5 + 0.5;
        float outerRing = smoothstep(0.92, 0.97, r) * smoothstep(1.0, 0.96, r);
        float caustic = smoothstep(0.75, 0.98, abs(sin(ang * 10.0 + r * 5.0 - uTime * 1.6))) * smoothstep(0.35, 0.96, r);
        float collapseRing = uCollapse > 0.01 ? smoothstep(0.07, 0.0, abs(r - (1.0 - uCollapse * 0.88))) : 0.0;
        vec3 deepVoid = vec3(0.22, 0.10, 0.52);
        vec3 cyanGlow = vec3(0.56, 0.90, 1.0);
        vec3 violet = vec3(0.72, 0.48, 1.0);
        vec3 col = mix(deepVoid, violet, ripple * 0.55 + caustic * 0.45);
        col = mix(col, cyanGlow, outerRing * 0.95 + collapseRing);
        float fill = (0.06 + ripple * 0.04 + caustic * 0.06) * smoothstep(1.0, 0.65, r);
        float alpha = (fill + outerRing * 0.72 + collapseRing * 0.85) * uOpacity;
        if (alpha < 0.015) discard;
        gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.82));
      }
    `,
  });
}

function createConvergenceMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: { value: 0 },
      uProgress: { value: 0 },
      uActive: { value: 0 },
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
      uniform float uProgress;
      uniform float uActive;
      varying vec2 vUv;
      void main() {
        vec2 p = vUv * 2.0 - 1.0;
        float r = length(p);
        if (r > 1.0) discard;
        float ang = atan(p.y, p.x);
        float spokes = smoothstep(0.82, 0.98, abs(cos(ang * 4.0 + uTime * (1.2 + uActive * 1.6))));
        float outer = smoothstep(0.90, 0.96, r) * smoothstep(1.0, 0.96, r);
        float closingRadius = mix(0.95, 0.16, uProgress);
        float closingRing = (1.0 - uActive) * smoothstep(0.055, 0.0, abs(r - closingRadius));
        float pulse = 0.55 + 0.45 * sin(uTime * 7.0 - r * 10.0);
        vec3 gold = vec3(1.0, 0.84, 0.38);
        vec3 violet = vec3(0.68, 0.46, 1.0);
        vec3 col = mix(violet, gold, uActive * 0.65 + closingRing + outer * 0.5);
        float body = (0.08 + spokes * 0.14 * pulse) * smoothstep(1.0, 0.2, r);
        float alpha = clamp(body + outer * 0.72 + closingRing * 0.85, 0.0, 0.85);
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
}

/** Instanced ground scorch shader (1 draw call for all 10 scorches instead of 10 separate meshes!). */
function createInstancedScorchMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    vertexShader: `
      attribute vec4 aScorch;
      varying vec2 vUv;
      varying vec4 vScorch;
      void main() {
        vUv = uv;
        vScorch = aScorch;
        vec4 worldPos = instanceMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * modelViewMatrix * worldPos;
      }
    `,
    fragmentShader: `
      varying vec2 vUv;
      varying vec4 vScorch;
      void main() {
        float opacity = vScorch.x;
        float heat = vScorch.y;
        float kindIdx = vScorch.z;
        if (opacity < 0.015) discard;
        vec2 p = vUv * 2.0 - 1.0;
        float r = length(p);
        if (r > 1.0) discard;
        float ang = atan(p.y, p.x);
        float crack = smoothstep(0.76, 0.96, abs(sin(ang * 7.0 + r * 5.0)));
        float ring = smoothstep(0.55, 0.78, r) * smoothstep(0.96, 0.72, r);
        float charFill = smoothstep(0.98, 0.18, r) * 0.54;
        vec3 tint = kindIdx < 0.5 ? vec3(1.0, 0.42, 0.16)
                  : kindIdx < 1.5 ? vec3(0.24, 0.82, 1.0)
                  : kindIdx < 2.5 ? vec3(0.65, 0.48, 1.0)
                  : vec3(1.0, 0.86, 0.44);
        vec3 darkChar = vec3(0.06, 0.05, 0.08);
        vec3 col = mix(darkChar, tint * 1.32, clamp((crack * 0.72 + ring * 0.82) * heat, 0.0, 1.0));
        float alpha = (charFill + ring * heat * 0.52) * opacity;
        if (alpha < 0.015) discard;
        gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.84));
      }
    `,
  });
}

/**
 * Choreographed normal-ability VFX, volumetric spatial domains, elastic whip-arcs,
 * hit-confirm/elimination spark bursts & arena-event visuals.
 * Instanced/pooled for minimal draw calls and cleanly hidden during ultimates.
 */
export class AbilityVfx2 {
  readonly group = new THREE.Group();
  private profile: DetailProfile = 'desktop';

  // 1. Kitsu Fox Rush: Sleek crimson-gold flame mantle + twin braided speed ribbons + flank claws
  private foxMantleGeo: THREE.BufferGeometry;
  private foxMantleOwnsGeo = true;
  private foxMantleMat = createFireMantleMaterial();
  private foxMantle: THREE.Mesh;

  private readonly foxRibbonSegs = 14;
  private foxRibbonGeoA = createDynamicRibbonGeometry(14);
  private foxRibbonGeoB = createDynamicRibbonGeometry(14);
  private foxRibbonMatA = createFoxRibbonMaterial('#ff3c10');
  private foxRibbonMatB = createFoxRibbonMaterial('#ffcc44');
  private foxRibbonA: THREE.Mesh;
  private foxRibbonB: THREE.Mesh;

  private foxClawGeoL = createDynamicRibbonGeometry(12);
  private foxClawGeoR = createDynamicRibbonGeometry(12);
  private foxClawMat = createFoxClawMaterial();
  private foxClawL: THREE.Mesh;
  private foxClawR: THREE.Mesh;

  private foxAnticipationGeo = new THREE.RingGeometry(0.72, 1.30, 28);
  private foxAnticipationMat = new THREE.MeshBasicMaterial({
    color: '#ff8a28',
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  private foxAnticipationRing: THREE.Mesh;
  private foxElapsed = 0;

  // 2. Kairo Ki Cannon: Instanced charged energy lances (1 draw) + instanced crisp beam trails (1 draw) + charge halo
  private kiLanceGeo: THREE.BufferGeometry;
  private kiLanceOwnsGeo = true;
  private kiLanceMat = createKiLanceMaterial();
  private kiLancePool: THREE.InstancedMesh;
  private kiTrailGeo: THREE.PlaneGeometry;
  private kiTrailMat = createKiTrailMaterial();
  private kiTrailPool: THREE.InstancedMesh;
  private kiChargeRing: THREE.Mesh;
  private kiChargeCore: THREE.Mesh;

  // 3. Pomu Elastic Twist: Dedicated stretching pink-cream rubber whip-arc & wind-snap ring
  private pomuWhipGeo = new THREE.PlaneGeometry(2, 2);
  private pomuWhipMat = createPomuWhipRingMaterial();
  private pomuWhipMesh: THREE.Mesh;

  // 4. Shiro Infinity Veil: Volumetric translucent violet spatial dome + caustic ground boundary + instanced shackles (1 draw)
  private veilDiscMat = createVeilDomainMaterial();
  private veilDisc: THREE.Mesh;
  private veilDomeMat = createVeilDomeMaterial();
  private veilDome: THREE.Mesh;
  private veilCollapseAge = -1;
  private veilLastPos = new THREE.Vector3();
  private wasVeilActive = false;
  private shackleGeo = new THREE.TorusGeometry(1.15, 0.08, 6, 20);
  private shackleMat = new THREE.MeshBasicMaterial({
    color: '#c4a6ff',
    transparent: true,
    opacity: 0.78,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  private shacklePool: THREE.InstancedMesh;

  // 5. Spirit Convergence arena-event ground sigil + vertical light pillar
  private convMat = createConvergenceMaterial();
  private convDisc: THREE.Mesh;
  private convPillar: THREE.Mesh;

  // 6. Pooled particles (sparks, embers, steam, hit-confirm bursts) + whip/impact arcs + instanced scorches
  private particleGeo = new THREE.OctahedronGeometry(0.42, 0);
  private particleMat = new THREE.MeshBasicMaterial({
    color: '#ffffff',
    transparent: true,
    opacity: 0.90,
    depthWrite: false,
  });
  private particlePool: THREE.InstancedMesh;
  private particles: BurstParticle[] = [];

  private whipGeo = new THREE.RingGeometry(0.72, 1.32, 20, 1, -Math.PI * 0.45, Math.PI * 0.9);
  private whipMat = new THREE.MeshBasicMaterial({
    color: '#ffffff',
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.86,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  private whipPool: THREE.InstancedMesh;
  private whips: WhipArc[] = [];

  private scorchGeo = new THREE.PlaneGeometry(1, 1);
  private scorchAttr = new THREE.InstancedBufferAttribute(new Float32Array(10 * 4), 4);
  private scorchMat = createInstancedScorchMaterial();
  private scorchPool: THREE.InstancedMesh;
  private scorches: GroundScorch[] = [];

  // 7. Snappy 4-point sakuga hit-confirm / KO / knockback cross-flashes (1 draw, 0 when idle)
  private hitCrossGeo = new THREE.PlaneGeometry(2.4, 2.4);
  private hitCrossAttr = new THREE.InstancedBufferAttribute(new Float32Array(16 * 4), 4);
  private hitCrossMat = createHitCrossMaterial();
  private hitCrossPool: THREE.InstancedMesh;
  private hitCrosses: HitCross[] = [];

  // 8. Fox Rush vivid speed-afterimage rings along the rush path (1 draw, 0 when idle)
  private foxAfterimageGeo = new THREE.PlaneGeometry(2.8, 2.8);
  private foxAfterimageAttr = new THREE.InstancedBufferAttribute(new Float32Array(6), 1);
  private foxAfterimageMat = createFoxAfterimageMaterial();
  private foxAfterimagePool: THREE.InstancedMesh;
  private foxAfterimages: AfterimageRing[] = [];
  private veilSiphonClock = 0;

  private foxTrailClock = 0;
  private pomuSteamClock = 0;
  private wasFoxActive = false;
  private lastPlayerPos = new THREE.Vector3();

  private readonly maxParticles = 140;
  private readonly maxWhips = 22;
  private readonly maxScorches = 10;
  private readonly maxCrosses = 16;
  private readonly maxAfterimages = 6;

  constructor() {
    this.group.name = 'ability-vfx-2';

    this.foxMantleGeo = createFallbackFoxMantle();
    this.foxMantle = new THREE.Mesh(this.foxMantleGeo, this.foxMantleMat);
    this.foxMantle.visible = false;
    this.foxMantle.renderOrder = 4;
    this.group.add(this.foxMantle);

    this.foxRibbonA = new THREE.Mesh(this.foxRibbonGeoA, this.foxRibbonMatA);
    this.foxRibbonB = new THREE.Mesh(this.foxRibbonGeoB, this.foxRibbonMatB);
    this.foxRibbonA.visible = this.foxRibbonB.visible = false;
    this.foxRibbonA.frustumCulled = this.foxRibbonB.frustumCulled = false;
    this.foxRibbonA.renderOrder = this.foxRibbonB.renderOrder = 4;

    this.foxClawL = new THREE.Mesh(this.foxClawGeoL, this.foxClawMat);
    this.foxClawR = new THREE.Mesh(this.foxClawGeoR, this.foxClawMat);
    this.foxClawL.visible = this.foxClawR.visible = false;
    this.foxClawL.frustumCulled = this.foxClawR.frustumCulled = false;
    this.foxClawL.renderOrder = this.foxClawR.renderOrder = 2;

    this.foxAnticipationGeo.rotateX(-Math.PI / 2);
    this.foxAnticipationRing = new THREE.Mesh(this.foxAnticipationGeo, this.foxAnticipationMat);
    this.foxAnticipationRing.visible = false;
    this.foxAnticipationRing.renderOrder = 3;

    this.group.add(
      this.foxRibbonA,
      this.foxRibbonB,
      this.foxClawL,
      this.foxClawR,
      this.foxAnticipationRing,
    );

    this.kiLanceGeo = createFallbackKiLance();
    this.kiLancePool = new THREE.InstancedMesh(this.kiLanceGeo, this.kiLanceMat, 6);
    this.kiLancePool.count = 0;
    this.kiLancePool.visible = false;
    this.kiLancePool.frustumCulled = false;
    this.kiLancePool.renderOrder = 5;
    this.kiLancePool.instanceMatrix.setUsage(THREE.DynamicDrawUsage);

    this.kiTrailGeo = new THREE.PlaneGeometry(7.6, 1.65);
    this.kiTrailGeo.rotateX(-Math.PI / 2);
    this.kiTrailGeo.translate(-3.8, 0, 0);
    this.kiTrailPool = new THREE.InstancedMesh(this.kiTrailGeo, this.kiTrailMat, 6);
    this.kiTrailPool.count = 0;
    this.kiTrailPool.visible = false;
    this.kiTrailPool.frustumCulled = false;
    this.kiTrailPool.renderOrder = 4;
    this.kiTrailPool.instanceMatrix.setUsage(THREE.DynamicDrawUsage);

    this.kiChargeRing = new THREE.Mesh(
      new THREE.RingGeometry(0.65, 1.05, 24),
      new THREE.MeshBasicMaterial({
        color: '#52d6ff',
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.88,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    this.kiChargeRing.visible = false;
    this.kiChargeCore = new THREE.Mesh(
      new THREE.SphereGeometry(0.55, 12, 8),
      new THREE.MeshBasicMaterial({
        color: '#f2ffff',
        transparent: true,
        opacity: 0.94,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    this.kiChargeCore.visible = false;
    this.group.add(this.kiLancePool, this.kiTrailPool, this.kiChargeRing, this.kiChargeCore);

    this.pomuWhipGeo.rotateX(-Math.PI / 2);
    this.pomuWhipMesh = new THREE.Mesh(this.pomuWhipGeo, this.pomuWhipMat);
    this.pomuWhipMesh.name = 'pomu-elastic-whip-ring';
    this.pomuWhipMesh.visible = false;
    this.pomuWhipMesh.renderOrder = 4;
    this.group.add(this.pomuWhipMesh);

    const veilGeo = new THREE.PlaneGeometry(VEIL_RADIUS * 2, VEIL_RADIUS * 2);
    veilGeo.rotateX(-Math.PI / 2);
    this.veilDisc = new THREE.Mesh(veilGeo, this.veilDiscMat);
    this.veilDisc.visible = false;
    this.veilDisc.position.y = -0.31;
    this.veilDisc.renderOrder = 2;

    const veilDomeGeo = new THREE.SphereGeometry(VEIL_RADIUS, 32, 14, 0, Math.PI * 2, 0, Math.PI * 0.5);
    this.veilDome = new THREE.Mesh(veilDomeGeo, this.veilDomeMat);
    this.veilDome.name = 'shiro-veil-spatial-dome';
    this.veilDome.visible = false;
    this.veilDome.position.y = -0.28;
    this.veilDome.renderOrder = 3;
    this.group.add(this.veilDisc, this.veilDome);

    this.shackleGeo.rotateX(Math.PI / 2);
    this.shacklePool = new THREE.InstancedMesh(this.shackleGeo, this.shackleMat, 8);
    this.shacklePool.count = 0;
    this.shacklePool.visible = false;
    this.shacklePool.frustumCulled = false;
    this.shacklePool.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.group.add(this.shacklePool);

    const convGeo = new THREE.PlaneGeometry(27, 27);
    convGeo.rotateX(-Math.PI / 2);
    this.convDisc = new THREE.Mesh(convGeo, this.convMat);
    this.convDisc.visible = false;
    this.convDisc.position.y = -0.32;
    this.convPillar = new THREE.Mesh(
      new THREE.CylinderGeometry(1.1, 2.9, 26, 18, 1, true),
      new THREE.MeshBasicMaterial({
        color: '#ffd97a',
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.24,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    this.convPillar.visible = false;
    this.convPillar.position.y = 12.6;
    this.group.add(this.convDisc, this.convPillar);

    this.particlePool = new THREE.InstancedMesh(this.particleGeo, this.particleMat, this.maxParticles);
    this.particlePool.count = 0;
    this.particlePool.visible = false;
    this.particlePool.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.particlePool.frustumCulled = false;
    this.group.add(this.particlePool);

    this.whipGeo.rotateX(-Math.PI / 2);
    this.whipPool = new THREE.InstancedMesh(this.whipGeo, this.whipMat, this.maxWhips);
    this.whipPool.count = 0;
    this.whipPool.visible = false;
    this.whipPool.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.whipPool.frustumCulled = false;
    this.group.add(this.whipPool);

    this.scorchGeo.rotateX(-Math.PI / 2);
    this.scorchGeo.setAttribute('aScorch', this.scorchAttr);
    this.scorchPool = new THREE.InstancedMesh(this.scorchGeo, this.scorchMat, this.maxScorches);
    this.scorchPool.count = 0;
    this.scorchPool.visible = false;
    this.scorchPool.frustumCulled = false;
    this.scorchPool.renderOrder = 1;
    this.scorchPool.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.group.add(this.scorchPool);

    this.hitCrossGeo.rotateX(-Math.PI / 2);
    this.hitCrossGeo.setAttribute('aCross', this.hitCrossAttr);
    this.hitCrossPool = new THREE.InstancedMesh(this.hitCrossGeo, this.hitCrossMat, this.maxCrosses);
    this.hitCrossPool.name = 'ability-vfx-hit-cross';
    this.hitCrossPool.count = 0;
    this.hitCrossPool.visible = false;
    this.hitCrossPool.frustumCulled = false;
    this.hitCrossPool.renderOrder = 6;
    this.hitCrossPool.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.group.add(this.hitCrossPool);

    this.foxAfterimageGeo.setAttribute('aLife', this.foxAfterimageAttr);
    this.foxAfterimagePool = new THREE.InstancedMesh(this.foxAfterimageGeo, this.foxAfterimageMat, this.maxAfterimages);
    this.foxAfterimagePool.name = 'fox-rush-afterimage-rings';
    this.foxAfterimagePool.count = 0;
    this.foxAfterimagePool.visible = false;
    this.foxAfterimagePool.frustumCulled = false;
    this.foxAfterimagePool.renderOrder = 4;
    this.foxAfterimagePool.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.group.add(this.foxAfterimagePool);
  }

  /** Pre-compiles every AbilityVfx2 shader program up front to prevent mid-combat compile hitches. */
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

  /** Upgrades procedural fallback meshes with Blender 5.2 pilot GLB geometries when loaded. */
  setPilotMeshes(meshes: PilotVfxMeshes) {
    if (meshes.kiLance && meshes.kiLance !== this.kiLanceGeo) {
      if (this.kiLanceOwnsGeo) this.kiLanceGeo.dispose();
      this.kiLanceGeo = meshes.kiLance;
      this.kiLanceOwnsGeo = false;
      this.kiLancePool.geometry = this.kiLanceGeo;
    }
    if (meshes.foxMantle && meshes.foxMantle !== this.foxMantleGeo) {
      if (this.foxMantleOwnsGeo) this.foxMantleGeo.dispose();
      this.foxMantleGeo = meshes.foxMantle;
      this.foxMantleOwnsGeo = false;
      this.foxMantle.geometry = this.foxMantleGeo;
    }
  }

  setProfile(profile: DetailProfile) {
    this.profile = profile;
  }

  private spawnScorch(x: number, z: number, radius: number, duration: number, kind: 'fox' | 'ki' | 'veil' | 'graze', angle = 0) {
    const kindIdx = kind === 'fox' ? 0 : kind === 'ki' ? 1 : kind === 'veil' ? 2 : 3;
    if (this.scorches.length >= this.maxScorches) this.scorches.shift();
    this.scorches.push({ x, z, angle, age: 0, duration, radius, kindIdx });
  }

  private spawnParticle(p: Omit<BurstParticle, 'age'>) {
    const cap = this.profile === 'mobile' ? Math.floor(this.maxParticles * 0.55) : this.maxParticles;
    if (this.particles.length >= cap) this.particles.shift();
    this.particles.push({ ...p, age: 0 });
  }

  private spawnWhip(w: Omit<WhipArc, 'age'>) {
    if (this.whips.length >= this.maxWhips) this.whips.shift();
    this.whips.push({ ...w, age: 0 });
  }

  private spawnCross(c: Omit<HitCross, 'age'>) {
    if (this.hitCrosses.length >= this.maxCrosses) this.hitCrosses.shift();
    this.hitCrosses.push({ ...c, age: 0 });
  }

  private spawnAfterimage(a: Omit<AfterimageRing, 'age'>) {
    if (this.foxAfterimages.length >= this.maxAfterimages) this.foxAfterimages.shift();
    this.foxAfterimages.push({ ...a, age: 0 });
  }

  ingest(events: readonly GameEvent[]) {
    const mobile = this.profile === 'mobile';
    for (const e of events) {
      const intensity = Math.max(0.5, Math.min(2.0, e.intensity ?? 1.0));
      if (e.type === 'ability') {
        if (e.character === 'ember') {
          this.spawnScorch(e.x, e.z, 2.5, 2.4, 'fox');
          const count = mobile ? 6 : 12;
          for (let i = 0; i < count; i++) {
            const a = (i / count) * Math.PI * 2;
            this.spawnParticle({
              x: e.x, y: 0.7, z: e.z,
              vx: Math.cos(a) * (4.5 + (i % 3) * 2.2),
              vy: 2.0 + (i % 4) * 0.9,
              vz: Math.sin(a) * (4.5 + (i % 3) * 2.2),
              life: 0.50 + (i % 3) * 0.12,
              size: 0.24 + (i % 2) * 0.14,
              color: new THREE.Color(i % 2 ? '#ffbd4a' : '#ff4618'),
              gravity: -3.2,
              drag: 0.93,
              kind: 'ember',
            });
          }
        } else if (e.character === 'cloud') {
          this.spawnWhip({
            x: e.x, y: 0.85, z: e.z,
            angle: e.direction ?? 0,
            life: 0.36,
            scale: 3.1,
            color: new THREE.Color('#ff72a0'),
          });
          this.spawnWhip({
            x: e.x, y: 0.92, z: e.z,
            angle: (e.direction ?? 0) + Math.PI,
            life: 0.30,
            scale: 2.5,
            color: new THREE.Color('#fff2d6'),
          });
          const count = mobile ? 6 : 10;
          for (let i = 0; i < count; i++) {
            const a = (i / count) * Math.PI * 2;
            this.spawnParticle({
              x: e.x + Math.cos(a) * 0.9, y: 0.55, z: e.z + Math.sin(a) * 0.9,
              vx: Math.cos(a) * 4.2, vy: 2.0, vz: Math.sin(a) * 4.2,
              life: 0.65, size: 0.48,
              color: new THREE.Color(i % 2 ? '#ff96b8' : '#fff5e6'),
              gravity: 0.6, drag: 0.9, kind: 'smoke',
            });
          }
        } else if (e.character === 'eclipse') {
          this.spawnScorch(e.x, e.z, 4.0, 2.2, 'veil');
        }
      } else if (e.type === 'ki-launch') {
        // Bold azure muzzle burst & directional cross-flash on Ki Cannon fire
        const dir = e.direction ?? 0;
        this.spawnCross({
          x: e.x, y: 0.96, z: e.z, angle: -dir, life: 0.18, scale: 2.4,
          r: 0.25, g: 0.85, b: 1.0,
        });
        this.spawnWhip({
          x: e.x, y: 0.9, z: e.z, angle: dir + Math.PI * 0.5, life: 0.22, scale: 2.2,
          color: new THREE.Color('#80eeff'),
        });
      } else if (e.type === 'ki-impact') {
        // Dramatic directional starburst hit-confirm + sakuga cross-flash + knockback spark cone
        const kb = Math.max(1.0, Math.min(2.2, e.knockbackStrength ?? 1.0));
        this.spawnScorch(e.x, e.z, 4.2 * Math.min(1.4, intensity), 3.0, 'ki', e.direction ?? 0);
        this.spawnCross({
          x: e.x, y: 1.05, z: e.z, angle: -(e.direction ?? 0), life: 0.24,
          scale: 3.4 * Math.min(1.45, intensity), r: 0.22, g: 0.86, b: 1.0,
        });
        this.spawnWhip({
          x: e.x, y: 0.95, z: e.z,
          angle: (e.direction ?? 0) + Math.PI * 0.5,
          life: 0.30,
          scale: 3.8 * Math.min(1.35, intensity),
          color: new THREE.Color('#78ebff'),
        });
        this.spawnWhip({
          x: e.x, y: 1.02, z: e.z,
          angle: (e.direction ?? 0) - Math.PI * 0.5,
          life: 0.22,
          scale: 2.8 * Math.min(1.35, intensity),
          color: new THREE.Color('#ffffff'),
        });
        const count = mobile ? 10 : 18;
        const baseDir = e.direction ?? 0;
        for (let i = 0; i < count; i++) {
          const spread = (i / Math.max(1, count - 1) - 0.5) * Math.PI * 1.45;
          const a = baseDir + spread;
          const spd = (7.2 + (i % 4) * 3.4) * kb;
          this.spawnParticle({
            x: e.x, y: 0.92, z: e.z,
            vx: Math.cos(a) * spd,
            vy: 2.4 + (i % 3) * 1.4,
            vz: Math.sin(a) * spd,
            life: 0.36 + (i % 3) * 0.10,
            size: (0.26 + (i % 2) * 0.15) * Math.min(1.3, intensity),
            color: new THREE.Color(i % 3 === 0 ? '#ffe68c' : i % 3 === 1 ? '#ffffff' : '#3cd0ff'),
            gravity: -4.8,
            drag: 0.90,
            kind: 'spark',
          });
        }
      } else if (e.type === 'player-elimination') {
        // Crisp sakuga hit-confirm elimination cross-flash + double arc + directional spark burst!
        const heavy = e.tag === 'wall-slam' || e.tag === 'coil-slam' || intensity > 1.15;
        this.spawnCross({
          x: e.x, y: 1.08, z: e.z, angle: (e.id * 0.91) % Math.PI, life: heavy ? 0.30 : 0.24,
          scale: (heavy ? 4.4 : 3.2) * Math.min(1.4, intensity),
          r: 1.0, g: heavy ? 0.32 : 0.78, b: heavy ? 0.18 : 0.28,
        });
        this.spawnWhip({
          x: e.x, y: 0.95, z: e.z,
          angle: (e.id * 1.37) % (Math.PI * 2),
          life: 0.28,
          scale: (heavy ? 3.6 : 2.9) * Math.min(1.35, intensity),
          color: new THREE.Color('#ffe06e'),
        });
        this.spawnWhip({
          x: e.x, y: 1.0, z: e.z,
          angle: (e.id * 1.37 + Math.PI) % (Math.PI * 2),
          life: 0.22,
          scale: (heavy ? 2.8 : 2.2) * Math.min(1.35, intensity),
          color: new THREE.Color('#ff5e3a'),
        });
        const count = mobile ? 6 : 12;
        for (let i = 0; i < count; i++) {
          const a = (i / count) * Math.PI * 2 + (e.id % 5) * 0.2;
          const spd = (7.8 + (i % 3) * 3.0) * Math.min(1.4, intensity);
          this.spawnParticle({
            x: e.x, y: 0.88, z: e.z,
            vx: Math.cos(a) * spd,
            vy: 2.8 + (i % 3) * 1.3,
            vz: Math.sin(a) * spd,
            life: 0.32 + (i % 3) * 0.08,
            size: 0.26 + (i % 2) * 0.13,
            color: new THREE.Color(i % 3 === 0 ? '#ffffff' : i % 3 === 1 ? '#ffd866' : '#ff5a36'),
            gravity: -5.2,
            drag: 0.89,
            kind: 'spark',
          });
        }
      } else if (e.type === 'graze') {
        const isWhip = e.tag === 'whip-snap';
        this.spawnCross({
          x: e.x, y: 1.0, z: e.z, angle: Math.atan2(e.z, e.x), life: 0.20,
          scale: (isWhip ? 3.0 : 2.1) * Math.min(1.3, intensity),
          r: isWhip ? 1.0 : 1.0, g: isWhip ? 0.48 : 0.88, b: isWhip ? 0.72 : 0.36,
        });
        this.spawnWhip({
          x: e.x, y: 0.95, z: e.z,
          angle: Math.atan2(e.z, e.x),
          life: 0.24,
          scale: (isWhip ? 2.8 : 2.0) * Math.min(1.25, intensity),
          color: new THREE.Color(isWhip ? '#ff76a8' : '#ffe57f'),
        });
        const count = mobile ? 5 : 8;
        for (let i = 0; i < count; i++) {
          const a = (i / count) * Math.PI * 2;
          this.spawnParticle({
            x: e.x, y: 0.85, z: e.z,
            vx: Math.cos(a) * 7.2, vy: 2.4 + (i % 2) * 1.2, vz: Math.sin(a) * 7.2,
            life: 0.26, size: 0.20,
            color: new THREE.Color(isWhip ? (i % 2 ? '#ff6ea4' : '#fff2d6') : (i % 2 ? '#72f0ff' : '#ffe378')),
            gravity: -2.0, drag: 0.88, kind: 'spark',
          });
        }
      } else if (e.type === 'convergence-burst') {
        this.spawnScorch(e.x, e.z, 6.8, 3.8, 'graze');
        this.spawnCross({
          x: e.x, y: 1.15, z: e.z, angle: 0.4, life: 0.34, scale: 5.2,
          r: 1.0, g: 0.84, b: 0.38,
        });
        const count = mobile ? 8 : 16;
        for (let i = 0; i < count; i++) {
          const a = (i / count) * Math.PI * 2;
          this.spawnParticle({
            x: e.x + Math.cos(a) * 1.5, y: 0.6, z: e.z + Math.sin(a) * 1.5,
            vx: Math.cos(a) * 6.2, vy: 5.0 + (i % 3) * 1.8, vz: Math.sin(a) * 6.2,
            life: 0.78, size: 0.32,
            color: new THREE.Color(i % 2 ? '#ffd970' : '#b28cff'),
            gravity: -3.0, drag: 0.94, kind: 'ember',
          });
        }
      }
    }
  }

  update(
    arena: Arena | undefined,
    time: number,
    dt: number,
    reducedMotion: boolean,
    anchors: ReadonlyMap<number, RenderAnchor>,
  ) {
    const active = !!arena && arena.state !== 'over' && !arena.cinematic;
    // Hide the entire gameplay ability group during ultimates & menus (0 stray draw calls!)
    this.group.visible = active;
    if (!active) return;

    this.foxMantleMat.uniforms.uTime.value = reducedMotion ? 0 : time;
    this.foxRibbonMatA.uniforms.uTime.value = reducedMotion ? 0 : time;
    this.foxRibbonMatB.uniforms.uTime.value = reducedMotion ? 0 : time;
    this.foxClawMat.uniforms.uTime.value = reducedMotion ? 0 : time;
    this.kiLanceMat.uniforms.uTime.value = reducedMotion ? 0 : time;
    this.kiTrailMat.uniforms.uTime.value = reducedMotion ? 0 : time;
    this.pomuWhipMat.uniforms.uTime.value = reducedMotion ? 0 : time;
    this.veilDiscMat.uniforms.uTime.value = reducedMotion ? 0 : time;
    this.veilDomeMat.uniforms.uTime.value = reducedMotion ? 0 : time;
    this.convMat.uniforms.uTime.value = reducedMotion ? 0 : time;

    const p = arena.player;

    // 1. Kitsu Fox Rush: Sleek crimson-gold speed flame cowl + twin braided ribbons (no white radial sticks!)
    const foxOn = !!p.alive && p.character === 'ember' && p.active > 0;
    if (foxOn) {
      if (!this.wasFoxActive) this.foxElapsed = 0;
      else this.foxElapsed += dt;
      const anchor = anchors.get(0);
      const scale = serpentScale(p.mass);
      const hx = anchor?.x ?? p.x;
      const hy = anchor?.y ?? 0.85 * scale;
      const hz = anchor?.z ?? p.z;
      const intensity = Math.min(1, p.active / 0.35);

      this.foxMantle.visible = true;
      this.foxMantle.position.set(
        hx + Math.cos(p.angle) * 0.26 * scale,
        hy + 0.10 * scale,
        hz + Math.sin(p.angle) * 0.26 * scale,
      );
      this.foxMantle.rotation.set(0, Math.PI / 2 - p.angle, 0);
      this.foxMantle.scale.setScalar(scale * 1.18);
      this.foxMantleMat.uniforms.uIntensity.value = Math.min(1, intensity * 0.95);

      if (!reducedMotion && this.foxElapsed < 0.22) {
        const at = this.foxElapsed / 0.22;
        this.foxAnticipationRing.visible = true;
        this.foxAnticipationRing.position.set(hx, -0.28, hz);
        const rScale = (at < 0.45 ? 2.2 - (at / 0.45) * 1.1 : 1.1 + ((at - 0.45) / 0.55) * 2.6) * scale;
        this.foxAnticipationRing.scale.setScalar(rScale);
        this.foxAnticipationMat.opacity = (1 - at) * 0.84;
      } else {
        this.foxAnticipationRing.visible = false;
      }

      const bodyLen = p.body.length;
      if (!reducedMotion && bodyLen >= 3) {
        this.foxRibbonA.visible = true;
        this.foxRibbonB.visible = true;
        this.foxRibbonMatA.uniforms.uIntensity.value = intensity;
        this.foxRibbonMatB.uniforms.uIntensity.value = intensity;
        const posA = this.foxRibbonGeoA.attributes.position as THREE.BufferAttribute;
        const posB = this.foxRibbonGeoB.attributes.position as THREE.BufferAttribute;
        const maxIdx = Math.min(bodyLen - 1, this.foxRibbonSegs);
        for (let i = 0; i <= this.foxRibbonSegs; i++) {
          const t = i / this.foxRibbonSegs;
          const bIdx = Math.min(bodyLen - 1, Math.round(t * maxIdx));
          const pt = p.body[bIdx];
          const prev = p.body[Math.max(0, bIdx - 1)];
          const next = p.body[Math.min(bodyLen - 1, bIdx + 1)];
          let tx = prev.x - next.x;
          let tz = prev.z - next.z;
          const tl = Math.hypot(tx, tz);
          if (tl > 1e-4) { tx /= tl; tz /= tl; }
          else { tx = Math.cos(p.angle); tz = Math.sin(p.angle); }
          const rx = -tz;
          const rz = tx;
          const phase = t * 6.8 - time * 15.0;
          const swirlAmp = (0.64 + t * 0.50) * scale;
          const halfW = (0.28 * (1 - t * 0.65) + 0.07) * scale;
          const baseY = (0.56 + Math.sin(phase) * 0.24) * scale;
          const baseYB = (0.56 - Math.sin(phase) * 0.24) * scale;
          const offA = Math.cos(phase) * swirlAmp;
          const offB = -Math.cos(phase) * swirlAmp;
          const cxA = pt.x + rx * offA;
          const czA = pt.z + rz * offA;
          posA.setXYZ(i * 2, cxA - rx * halfW, baseY - halfW * 0.4, czA - rz * halfW);
          posA.setXYZ(i * 2 + 1, cxA + rx * halfW, baseY + halfW * 0.4, czA + rz * halfW);
          const cxB = pt.x + rx * offB;
          const czB = pt.z + rz * offB;
          posB.setXYZ(i * 2, cxB - rx * halfW, baseYB + halfW * 0.4, czB - rz * halfW);
          posB.setXYZ(i * 2 + 1, cxB + rx * halfW, baseYB - halfW * 0.4, czB + rz * halfW);
        }
        posA.needsUpdate = true;
        posB.needsUpdate = true;

        this.foxClawL.visible = true;
        this.foxClawR.visible = true;
        this.foxClawMat.uniforms.uIntensity.value = intensity;
        const posL = this.foxClawGeoL.attributes.position as THREE.BufferAttribute;
        const posR = this.foxClawGeoR.attributes.position as THREE.BufferAttribute;
        const clawSegs = 12;
        const clawMax = Math.min(bodyLen - 1, clawSegs);
        for (let i = 0; i <= clawSegs; i++) {
          const t = i / clawSegs;
          const bIdx = Math.min(bodyLen - 1, Math.round(t * clawMax));
          const pt = p.body[bIdx];
          const prev = p.body[Math.max(0, bIdx - 1)];
          const next = p.body[Math.min(bodyLen - 1, bIdx + 1)];
          let tx = prev.x - next.x;
          let tz = prev.z - next.z;
          const tl = Math.hypot(tx, tz);
          if (tl > 1e-4) { tx /= tl; tz /= tl; }
          else { tx = Math.cos(p.angle); tz = Math.sin(p.angle); }
          const rx = -tz;
          const rz = tx;
          const flank = (1.10 + t * 0.55) * scale;
          const w = (0.38 + t * 0.20) * scale;
          const lx = pt.x - rx * flank;
          const lz = pt.z - rz * flank;
          posL.setXYZ(i * 2, lx - rx * w, -0.31, lz - rz * w);
          posL.setXYZ(i * 2 + 1, lx + rx * w, -0.31, lz + rz * w);
          const rrx = pt.x + rx * flank;
          const rrz = pt.z + rz * flank;
          posR.setXYZ(i * 2, rrx - rx * w, -0.31, rrz - rz * w);
          posR.setXYZ(i * 2 + 1, rrx + rx * w, -0.31, rrz + rz * w);
        }
        posL.needsUpdate = true;
        posR.needsUpdate = true;
      } else {
        this.foxRibbonA.visible = this.foxRibbonB.visible = false;
        this.foxClawL.visible = this.foxClawR.visible = false;
      }

      this.lastPlayerPos.set(p.x, 0.5, p.z);
      if (dt > 0 && !reducedMotion) {
        this.foxTrailClock += dt;
        if (this.foxTrailClock >= (this.profile === 'mobile' ? 0.22 : 0.13)) {
          this.foxTrailClock = 0;
          this.spawnAfterimage({
            x: hx - Math.cos(p.angle) * 0.6 * scale,
            y: hy + 0.12 * scale,
            z: hz - Math.sin(p.angle) * 0.6 * scale,
            angle: Math.PI / 2 - p.angle,
            life: 0.34,
            scale: 1.18 * scale,
          });
          this.spawnScorch(
            p.x - Math.cos(p.angle) * 1.4,
            p.z - Math.sin(p.angle) * 1.4,
            1.35 * scale,
            1.7,
            'fox',
            Math.PI / 2 - p.angle,
          );
          this.spawnParticle({
            x: p.x - Math.cos(p.angle) * 1.2,
            y: 0.48,
            z: p.z - Math.sin(p.angle) * 1.2,
            vx: -Math.cos(p.angle) * 3.0 + Math.sin(time * 19) * 1.2,
            vy: 1.8,
            vz: -Math.sin(p.angle) * 3.0 + Math.cos(time * 23) * 1.2,
            life: 0.68,
            size: 0.26 * scale,
            color: new THREE.Color('#ffaa38'),
            gravity: 0.5,
            drag: 0.94,
            kind: 'ember',
          });
        }
      }
    } else {
      this.foxMantle.visible = false;
      this.foxRibbonA.visible = this.foxRibbonB.visible = false;
      this.foxClawL.visible = this.foxClawR.visible = false;
      this.foxAnticipationRing.visible = false;
      if (this.wasFoxActive && !reducedMotion) {
        this.spawnWhip({
          x: this.lastPlayerPos.x, y: 0.75, z: this.lastPlayerPos.z,
          angle: Math.PI / 2 - p.angle,
          life: 0.30, scale: 2.1, color: new THREE.Color('#ff9d3b'),
        });
      }
    }
    this.wasFoxActive = foxOn;

    // 2. Kairo Ki Cannon: Charged energy lance + crisp plasma beam trail (2 instanced draws max!)
    const charging = !!p.alive && p.character === 'nova' && !!p.charge;
    if (charging && p.charge) {
      const ratio = 1 - Math.min(1, p.charge.remaining / KI_CHARGE);
      const dir = p.charge.direction;
      const scale = serpentScale(p.mass);
      const cx = p.x + Math.cos(dir) * (1.55 * scale);
      const cz = p.z + Math.sin(dir) * (1.55 * scale);
      this.kiChargeRing.visible = true;
      this.kiChargeRing.position.set(cx, 0.95 * scale, cz);
      this.kiChargeRing.rotation.set(0, Math.PI / 2 - dir, reducedMotion ? 0 : time * 16);
      this.kiChargeRing.scale.setScalar((1.75 - ratio * 0.95) * scale);
      this.kiChargeCore.visible = true;
      this.kiChargeCore.position.set(cx, 0.95 * scale, cz);
      this.kiChargeCore.scale.setScalar((0.42 + ratio * 0.95) * scale);
    } else {
      this.kiChargeRing.visible = false;
      this.kiChargeCore.visible = false;
    }

    const projectiles = arena.projectiles;
    const lanceCount = Math.min(6, projectiles.length);
    for (let i = 0; i < lanceCount; i++) {
      const proj = projectiles[i];
      dummy.position.set(proj.x, 0.90, proj.z);
      dummy.rotation.set(0, Math.PI / 2 - proj.direction, reducedMotion ? 0 : time * 18 + proj.id);
      dummy.scale.set(1.48, 1.48, 1.75);
      dummy.updateMatrix();
      this.kiLancePool.setMatrixAt(i, dummy.matrix);

      dummy.position.set(proj.x, 0.86, proj.z);
      dummy.rotation.set(0, -proj.direction, 0);
      dummy.scale.set(1.45, 1.0, 1.15);
      dummy.updateMatrix();
      this.kiTrailPool.setMatrixAt(i, dummy.matrix);
    }
    this.kiLancePool.count = lanceCount;
    this.kiLancePool.visible = lanceCount > 0;
    this.kiTrailPool.count = reducedMotion ? 0 : lanceCount;
    this.kiTrailPool.visible = this.kiTrailPool.count > 0;
    if (lanceCount > 0) {
      this.kiLancePool.instanceMatrix.needsUpdate = true;
      if (this.kiTrailPool.visible) this.kiTrailPool.instanceMatrix.needsUpdate = true;
    }

    // 3. Pomu Elastic Twist: Bold stretching pink-cream rubber whip-arc & wind-snap ring around Pomu!
    const pomuOn = !!p.alive && p.character === 'cloud' && p.active > 0;
    if (pomuOn) {
      const anchor = anchors.get(0);
      const scale = serpentScale(p.mass);
      const hx = anchor?.x ?? p.x;
      const hz = anchor?.z ?? p.z;
      const signedTurn = THREE.MathUtils.clamp(angleDelta(p.previousAngle, p.angle) * 14, -1, 1);
      const turnRate = Math.abs(angleDelta(p.previousAngle, p.angle));
      const intensity = Math.min(1, p.active / 0.28);

      this.pomuWhipMesh.visible = true;
      this.pomuWhipMesh.position.set(hx, 0.65 * scale, hz);
      this.pomuWhipMesh.rotation.set(0, -p.angle, 0);
      const ringSize = (3.35 + Math.abs(signedTurn) * 0.95) * scale;
      this.pomuWhipMesh.scale.set(ringSize, 1, ringSize);
      this.pomuWhipMat.uniforms.uIntensity.value = reducedMotion ? intensity * 0.65 : intensity;
      this.pomuWhipMat.uniforms.uTurn.value = reducedMotion ? 0 : signedTurn;

      if (dt > 0 && !reducedMotion) {
        this.pomuSteamClock += dt;
        if (this.pomuSteamClock >= (this.profile === 'mobile' ? 0.16 : 0.09)) {
          this.pomuSteamClock = 0;
          this.spawnParticle({
            x: p.x - Math.cos(p.angle) * 0.9,
            y: 0.72,
            z: p.z - Math.sin(p.angle) * 0.9,
            vx: -Math.cos(p.angle) * 1.6, vy: 2.0, vz: -Math.sin(p.angle) * 1.6,
            life: 0.60, size: 0.46 * scale,
            color: new THREE.Color(Math.sin(time * 9) > 0 ? '#ff8cb4' : '#fff5ea'),
            gravity: 0.8, drag: 0.9, kind: 'smoke',
          });
        }
        if (turnRate > 0.042) {
          this.spawnWhip({
            x: hx, y: 0.92, z: hz,
            angle: Math.PI / 2 - p.angle,
            life: 0.26,
            scale: 2.35 * scale,
            color: new THREE.Color(signedTurn >= 0 ? '#ff689c' : '#fff0d2'),
          });
        }
      }
    } else {
      this.pomuWhipMesh.visible = false;
    }

    // 4. Shiro Infinity Veil: Translucent volumetric violet spatial dome + caustic floor + instanced shackles
    const veilOn = !!p.alive && p.character === 'eclipse' && p.active > 0;
    if (veilOn) {
      this.veilCollapseAge = -1;
      this.veilLastPos.set(p.x, 0, p.z);
      const op = Math.min(1, p.active / 0.25);
      this.veilDisc.visible = true;
      this.veilDisc.position.set(p.x, -0.31, p.z);
      this.veilDiscMat.uniforms.uOpacity.value = op * 0.88;
      this.veilDiscMat.uniforms.uCollapse.value = 0;

      this.veilDome.visible = true;
      this.veilDome.position.set(p.x, -0.28, p.z);
      this.veilDome.scale.set(1, 0.58, 1);
      this.veilDome.rotation.y = reducedMotion ? 0 : time * 0.28;
      this.veilDomeMat.uniforms.uOpacity.value = op * (reducedMotion ? 0.55 : 0.94);
      this.veilDomeMat.uniforms.uCollapse.value = 0;

      // Inward energy siphon motes swirling smoothly from VEIL_RADIUS rim toward Shiro (0 extra draws!)
      if (dt > 0 && !reducedMotion) {
        this.veilSiphonClock += dt;
        if (this.veilSiphonClock >= (this.profile === 'mobile' ? 0.16 : 0.08)) {
          this.veilSiphonClock = 0;
          const a = time * 4.7 + (p.x + p.z) * 0.3;
          const r = VEIL_RADIUS * 0.86;
          this.spawnParticle({
            x: p.x + Math.cos(a) * r,
            y: 0.75 + (Math.sin(time * 9) * 0.35 + 0.35),
            z: p.z + Math.sin(a) * r,
            vx: -Math.cos(a) * 14.5 - Math.sin(a) * 4.5,
            vy: 0.4,
            vz: -Math.sin(a) * 14.5 + Math.cos(a) * 4.5,
            life: 0.56,
            size: 0.22,
            color: new THREE.Color(Math.cos(time * 11) > 0 ? '#8ef0ff' : '#b27aff'),
            gravity: 0,
            drag: 0.96,
            kind: 'spark',
          });
        }
      }
    } else {
      if (this.wasVeilActive) {
        this.veilCollapseAge = 0;
      }
      if (this.veilCollapseAge >= 0) {
        this.veilCollapseAge += dt;
        const t = this.veilCollapseAge / 0.65;
        if (t >= 1) {
          this.veilCollapseAge = -1;
          this.veilDisc.visible = false;
          this.veilDome.visible = false;
        } else {
          this.veilDisc.visible = true;
          this.veilDisc.position.set(this.veilLastPos.x, -0.31, this.veilLastPos.z);
          this.veilDiscMat.uniforms.uCollapse.value = t;
          this.veilDiscMat.uniforms.uOpacity.value = (1 - t) * 0.82;

          this.veilDome.visible = true;
          this.veilDome.position.set(this.veilLastPos.x, -0.28, this.veilLastPos.z);
          const shrink = Math.max(0.12, 1.0 - t * 0.72);
          this.veilDome.scale.set(shrink, shrink * 0.56, shrink);
          this.veilDomeMat.uniforms.uCollapse.value = t;
          this.veilDomeMat.uniforms.uOpacity.value = (1 - t) * 0.75;
        }
      } else {
        this.veilDisc.visible = false;
        this.veilDome.visible = false;
      }
    }
    this.wasVeilActive = veilOn;

    let shackleIndex = 0;
    if (veilOn) {
      for (const s of arena.snakes) {
        if (!s.alive || s.id === 0 || !s.slowed || shackleIndex >= 8) continue;
        dummy.position.set(s.x, 0.65, s.z);
        dummy.rotation.set(0, reducedMotion ? 0 : time * 2.6 + s.id, 0);
        dummy.scale.setScalar(serpentScale(s.mass) * 1.15);
        dummy.updateMatrix();
        this.shacklePool.setMatrixAt(shackleIndex++, dummy.matrix);
      }
    }
    this.shacklePool.count = shackleIndex;
    this.shacklePool.visible = shackleIndex > 0;
    if (shackleIndex > 0) this.shacklePool.instanceMatrix.needsUpdate = true;

    // 5. Spirit Convergence Zone world sigil + eruption pillar
    const conv = arena.convergence;
    if (conv) {
      this.convDisc.visible = true;
      this.convDisc.position.set(conv.x, -0.32, conv.z);
      const scale = conv.radius / 13.5;
      this.convDisc.scale.setScalar(scale);
      const progress = 1 - Math.min(1, conv.remaining / Math.max(0.01, conv.duration));
      this.convMat.uniforms.uProgress.value = progress;
      this.convMat.uniforms.uActive.value = conv.phase === 'active' ? 1 : 0;
      const showPillar = conv.phase === 'active';
      this.convPillar.visible = showPillar;
      if (showPillar) {
        this.convPillar.position.set(conv.x, 12.6, conv.z);
        const fade = Math.min(1, conv.remaining / 1.4) * Math.min(1, (conv.duration - conv.remaining) / 0.25);
        (this.convPillar.material as THREE.MeshBasicMaterial).opacity = 0.22 * fade;
        this.convPillar.scale.set(0.8 + fade * 0.45, 1, 0.8 + fade * 0.45);
      }
    } else {
      this.convDisc.visible = false;
      this.convPillar.visible = false;
    }

    // 6. Update instanced ground scorches (1 draw call for all scorches!)
    let sCount = 0;
    for (let i = this.scorches.length - 1; i >= 0; i--) {
      const sc = this.scorches[i];
      sc.age += dt;
      const ratio = sc.age / sc.duration;
      if (ratio >= 1) {
        this.scorches.splice(i, 1);
        continue;
      }
      const opacity = Math.sin(Math.min(1, ratio * 5) * Math.PI * 0.5) * (1 - ratio);
      const heat = Math.max(0, 1 - ratio * 1.45);
      dummy.position.set(sc.x, -0.34 + sCount * 0.002, sc.z);
      dummy.rotation.set(0, sc.angle, 0);
      dummy.scale.setScalar(sc.radius * 2);
      dummy.updateMatrix();
      this.scorchPool.setMatrixAt(sCount, dummy.matrix);
      this.scorchAttr.setXYZW(sCount, opacity, heat, sc.kindIdx, 0);
      sCount++;
    }
    this.scorchPool.count = sCount;
    this.scorchPool.visible = sCount > 0;
    if (sCount > 0) {
      this.scorchPool.instanceMatrix.needsUpdate = true;
      this.scorchAttr.needsUpdate = true;
    }

    // 7. Update pooled particles (sparks, embers, steam, hit-confirm bursts)
    let pCount = 0;
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const part = this.particles[i];
      part.age += dt;
      if (part.age >= part.life) {
        this.particles.splice(i, 1);
        continue;
      }
      if (dt > 0) {
        const drag = Math.pow(part.drag, dt * 60);
        part.vx *= drag;
        part.vz *= drag;
        part.vy += part.gravity * dt;
        part.x += part.vx * dt;
        part.y = Math.max(0.08, part.y + part.vy * dt);
        part.z += part.vz * dt;
      }
      const t = part.age / part.life;
      const scale = part.kind === 'smoke'
        ? part.size * (0.7 + t * 1.35) * (1 - t * 0.6)
        : part.size * (1 - t);
      dummy.position.set(part.x, part.y, part.z);
      dummy.rotation.set(part.age * 4, part.age * 3, 0);
      dummy.scale.setScalar(Math.max(0.01, scale));
      dummy.updateMatrix();
      this.particlePool.setMatrixAt(pCount, dummy.matrix);
      tmpColor.copy(part.color).multiplyScalar(1 - t * 0.45);
      this.particlePool.setColorAt(pCount, tmpColor);
      pCount++;
    }
    this.particlePool.count = pCount;
    this.particlePool.visible = pCount > 0;
    if (pCount > 0) {
      this.particlePool.instanceMatrix.needsUpdate = true;
      if (this.particlePool.instanceColor) this.particlePool.instanceColor.needsUpdate = true;
    }

    // 8. Update pooled slash/whip/hit-confirm arcs
    let wCount = 0;
    for (let i = this.whips.length - 1; i >= 0; i--) {
      const w = this.whips[i];
      w.age += dt;
      if (w.age >= w.life) {
        this.whips.splice(i, 1);
        continue;
      }
      const t = w.age / w.life;
      dummy.position.set(w.x, w.y, w.z);
      dummy.rotation.set(0, w.angle, 0);
      dummy.scale.setScalar(w.scale * (0.65 + t * 0.78) * (1 - t * 0.35));
      dummy.updateMatrix();
      this.whipPool.setMatrixAt(wCount, dummy.matrix);
      tmpColor.copy(w.color).multiplyScalar(1 - t * 0.65);
      this.whipPool.setColorAt(wCount, tmpColor);
      wCount++;
    }
    this.whipPool.count = wCount;
    this.whipPool.visible = wCount > 0;
    if (wCount > 0) {
      this.whipPool.instanceMatrix.needsUpdate = true;
      if (this.whipPool.instanceColor) this.whipPool.instanceColor.needsUpdate = true;
    }

    // 9. Update pooled 4-point sakuga hit-confirm cross-flashes
    let cCount = 0;
    for (let i = this.hitCrosses.length - 1; i >= 0; i--) {
      const c = this.hitCrosses[i];
      c.age += dt;
      if (c.age >= c.life) {
        this.hitCrosses.splice(i, 1);
        continue;
      }
      const t = c.age / c.life;
      const pop = Math.sin(Math.min(1, t * 2.5) * Math.PI * 0.5);
      const scl = c.scale * (0.45 + pop * 0.78) * (1 - t * 0.35);
      dummy.position.set(c.x, c.y, c.z);
      dummy.rotation.set(0, c.angle + t * 0.35, 0);
      dummy.scale.setScalar(Math.max(0.01, scl));
      dummy.updateMatrix();
      this.hitCrossPool.setMatrixAt(cCount, dummy.matrix);
      this.hitCrossAttr.setXYZW(cCount, c.r, c.g, c.b, 1 - t * t);
      cCount++;
    }
    this.hitCrossPool.count = cCount;
    this.hitCrossPool.visible = cCount > 0;
    if (cCount > 0) {
      this.hitCrossPool.instanceMatrix.needsUpdate = true;
      this.hitCrossAttr.needsUpdate = true;
    }

    // 10. Update Fox Rush sonic speed-afterimage rings
    let aCount = 0;
    for (let i = this.foxAfterimages.length - 1; i >= 0; i--) {
      const a = this.foxAfterimages[i];
      a.age += dt;
      if (a.age >= a.life) {
        this.foxAfterimages.splice(i, 1);
        continue;
      }
      const t = a.age / a.life;
      const scl = a.scale * (0.85 + t * 1.15);
      dummy.position.set(a.x, a.y, a.z);
      dummy.rotation.set(0, a.angle, 0);
      dummy.scale.set(scl, scl * 0.85, 1);
      dummy.updateMatrix();
      this.foxAfterimagePool.setMatrixAt(aCount, dummy.matrix);
      this.foxAfterimageAttr.setX(aCount, 1 - t);
      aCount++;
    }
    this.foxAfterimagePool.count = aCount;
    this.foxAfterimagePool.visible = aCount > 0;
    if (aCount > 0) {
      this.foxAfterimagePool.instanceMatrix.needsUpdate = true;
      this.foxAfterimageAttr.needsUpdate = true;
    }
  }

  clear() {
    this.group.visible = false;
    this.foxMantle.visible = false;
    this.foxRibbonA.visible = this.foxRibbonB.visible = false;
    this.foxClawL.visible = this.foxClawR.visible = false;
    this.foxAnticipationRing.visible = false;
    this.foxElapsed = 0;
    this.kiChargeRing.visible = false;
    this.kiChargeCore.visible = false;
    this.kiLancePool.count = 0;
    this.kiLancePool.visible = false;
    this.kiTrailPool.count = 0;
    this.kiTrailPool.visible = false;
    this.pomuWhipMesh.visible = false;
    this.veilDisc.visible = false;
    this.veilDome.visible = false;
    this.veilCollapseAge = -1;
    this.wasVeilActive = false;
    this.wasFoxActive = false;
    this.shacklePool.count = 0;
    this.shacklePool.visible = false;
    this.convDisc.visible = false;
    this.convPillar.visible = false;
    this.scorches.length = 0;
    this.scorchPool.count = 0;
    this.scorchPool.visible = false;
    this.particles.length = 0;
    this.particlePool.count = 0;
    this.particlePool.visible = false;
    this.whips.length = 0;
    this.whipPool.count = 0;
    this.whipPool.visible = false;
    this.hitCrosses.length = 0;
    this.hitCrossPool.count = 0;
    this.hitCrossPool.visible = false;
    this.foxAfterimages.length = 0;
    this.foxAfterimagePool.count = 0;
    this.foxAfterimagePool.visible = false;
    this.veilSiphonClock = 0;
    this.foxTrailClock = 0;
    this.pomuSteamClock = 0;
  }

  dispose() {
    this.clear();
    if (this.foxMantleOwnsGeo) this.foxMantleGeo.dispose();
    this.foxMantleMat.dispose();
    this.foxRibbonGeoA.dispose();
    this.foxRibbonGeoB.dispose();
    this.foxRibbonMatA.dispose();
    this.foxRibbonMatB.dispose();
    this.foxClawGeoL.dispose();
    this.foxClawGeoR.dispose();
    this.foxClawMat.dispose();
    this.foxAnticipationGeo.dispose();
    this.foxAnticipationMat.dispose();
    if (this.kiLanceOwnsGeo) this.kiLanceGeo.dispose();
    this.kiLanceMat.dispose();
    this.kiLancePool.dispose();
    this.kiTrailGeo.dispose();
    this.kiTrailMat.dispose();
    this.kiTrailPool.dispose();
    this.kiChargeRing.geometry.dispose();
    (this.kiChargeRing.material as THREE.Material).dispose();
    this.kiChargeCore.geometry.dispose();
    (this.kiChargeCore.material as THREE.Material).dispose();
    this.pomuWhipGeo.dispose();
    this.pomuWhipMat.dispose();
    this.veilDisc.geometry.dispose();
    this.veilDiscMat.dispose();
    this.veilDome.geometry.dispose();
    this.veilDomeMat.dispose();
    this.shackleGeo.dispose();
    this.shackleMat.dispose();
    this.shacklePool.dispose();
    this.convDisc.geometry.dispose();
    this.convMat.dispose();
    this.convPillar.geometry.dispose();
    (this.convPillar.material as THREE.Material).dispose();
    this.particleGeo.dispose();
    this.particleMat.dispose();
    this.particlePool.dispose();
    this.whipGeo.dispose();
    this.whipMat.dispose();
    this.whipPool.dispose();
    this.scorchGeo.dispose();
    this.scorchMat.dispose();
    this.scorchPool.dispose();
    this.hitCrossGeo.dispose();
    this.hitCrossMat.dispose();
    this.hitCrossPool.dispose();
    this.foxAfterimageGeo.dispose();
    this.foxAfterimageMat.dispose();
    this.foxAfterimagePool.dispose();
  }
}
