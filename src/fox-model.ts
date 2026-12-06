import * as THREE from 'three';
import type {DetailProfile} from './worlds/types';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const palette = { gold: '#ffc13f', light: '#ffdf75', orange: '#ee7620', ink: '#38222a', ivory: '#fff2b2', eye: '#fff69a' };
type Shade = keyof typeof palette;
type XYZ = readonly [number, number, number];

/** Closed swept volumes, authored once; no runtime tube or curve construction. */
function volume(points: readonly XYZ[], radii: readonly number[], width = 1, depth = 1) {
  const curve = new THREE.CatmullRomCurve3(points.map(p => new THREE.Vector3(...p)));
  const rows = 20, sides = 12, frames = curve.computeFrenetFrames(rows, false);
  const positions: number[] = [], uv: number[] = [], indices: number[] = [];
  for (let row = 0; row <= rows; row++) {
    const t = row / rows, f = t * (radii.length - 1), index = Math.min(radii.length - 2, Math.floor(f));
    const radius = THREE.MathUtils.lerp(radii[index], radii[index + 1], f - index), center = curve.getPointAt(t);
    for (let side = 0; side <= sides; side++) {
      const angle = side / sides * Math.PI * 2, a = Math.cos(angle) * radius * width, b = Math.sin(angle) * radius * depth;
      positions.push(center.x + frames.normals[row].x * a + frames.binormals[row].x * b,
        center.y + frames.normals[row].y * a + frames.binormals[row].y * b,
        center.z + frames.normals[row].z * a + frames.binormals[row].z * b);
      uv.push(side / sides, t);
      if (row < rows && side < sides) {
        const n = row * (sides + 1) + side;
        indices.push(n, n + 1, n + sides + 1, n + 1, n + sides + 2, n + sides + 1);
      }
    }
  }
  for (const end of [0, rows]) {
    const center = curve.getPointAt(end / rows), n = positions.length / 3;
    positions.push(center.x, center.y, center.z); uv.push(.5, end / rows);
    for (let side = 0; side < sides; side++) {
      const a = end * (sides + 1) + side;
      indices.push(n, end === 0 ? a + 1 : a, end === 0 ? a : a + 1);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geometry.setIndex(indices); geometry.computeVertexNormals();
  return geometry;
}

function headVolume(sections: readonly { z: number; y: number; width: number; height: number }[]) {
  const points: number[] = [], uv: number[] = [], indices: number[] = [], sides = 12;
  for (let row = 0; row < sections.length; row++) {
    const s = sections[row];
    for (let side = 0; side <= sides; side++) {
      const a = side / sides * Math.PI * 2;
      points.push(Math.cos(a) * s.width, s.y + Math.sin(a) * s.height, s.z);
      uv.push(side / sides, row / (sections.length - 1));
      if (row < sections.length - 1 && side < sides) {
        const n = row * (sides + 1) + side;
        indices.push(n, n + 1, n + sides + 1, n + 1, n + sides + 2, n + sides + 1);
      }
    }
  }
  for (const row of [0, sections.length - 1]) {
    const s = sections[row], n = points.length / 3; points.push(0, s.y, s.z); uv.push(.5, .5);
    for (let side = 0; side < sides; side++) {
      const a = row * (sides + 1) + side; indices.push(n, row === 0 ? a + 1 : a, row === 0 ? a : a + 1);
    }
  }
  const geometry = new THREE.BufferGeometry(); geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geometry.setIndex(indices); geometry.computeVertexNormals(); return geometry;
}

export interface FoxSummonModel {
  readonly beast: THREE.Group;
  readonly head: THREE.Group;
  readonly leftPaw: THREE.Group;
  readonly rightPaw: THREE.Group;
  readonly muzzle: THREE.Object3D;
  readonly meshes: readonly THREE.Mesh[];
}

/** Four vertex-colour draws: torso/legs, head/jaws, and two articulated forearms. */
let cachedFactory: ((profile:DetailProfile)=>FoxSummonModel|undefined)|undefined;
export function registerFoxSummonAssetFactory(factory:typeof cachedFactory){cachedFactory=factory;}
/** Synchronous cache lookup, with the original procedural fallback. */
export function createFoxSummon(profile?:DetailProfile):FoxSummonModel {
  return (profile ? cachedFactory?.(profile) : undefined) ?? createProceduralFoxSummon();
}
export function createProceduralFoxSummon(): FoxSummonModel {
  const beast = new THREE.Group(), head = new THREE.Group(), leftPaw = new THREE.Group(), rightPaw = new THREE.Group();
  head.name = 'fox-head'; head.position.set(0, 16.4, 1.3);
  leftPaw.name = 'fox-left-paw'; rightPaw.name = 'fox-right-paw';
  leftPaw.position.set(-3.7, 14.1, .1); rightPaw.position.set(3.7, 14.1, .1);
  beast.add(head, leftPaw, rightPaw);
  const meshes: THREE.Mesh[] = [];
  const sculpt = (parent: THREE.Group, name: string, build: (add: (g: THREE.BufferGeometry, shade: Shade) => void) => void) => {
    const pieces: THREE.BufferGeometry[] = [];
    const add = (source: THREE.BufferGeometry, shade: Shade) => {
      const g = source.index ? source.toNonIndexed() : source; if (g !== source) source.dispose();
      const rgb = new THREE.Color(palette[shade]), values = new Float32Array(g.attributes.position.count * 3);
      const p = g.attributes.position;
      for (let i = 0; i < p.count; i++) {
        // Mild sculptural value variation, with markings retaining a solid dark value.
        const light = shade === 'ink' ? 1 : .94 + .06 * Math.max(0, Math.min(1, (p.getY(i) + 3) / 20));
        values[i * 3] = rgb.r * light; values[i * 3 + 1] = rgb.g * light; values[i * 3 + 2] = rgb.b * light;
      }
      g.setAttribute('color', new THREE.BufferAttribute(values, 3)); pieces.push(g);
    };
    build(add); const geometry = mergeGeometries(pieces, false)!; pieces.forEach(g => g.dispose());
    geometry.computeBoundingBox(); geometry.computeBoundingSphere();
    const material = new THREE.MeshToonMaterial({ vertexColors: true, emissive: '#925019', emissiveIntensity: .14, transparent: true });
    const mesh = new THREE.Mesh(geometry, material); mesh.name = name; mesh.frustumCulled = true; parent.add(mesh); meshes.push(mesh);
  };
  const round = (x: number, y: number, z: number, sx: number, sy: number, sz: number, rz = 0) => {
    const g = new THREE.SphereGeometry(1, 16, 12); g.scale(sx, sy, sz); g.rotateZ(rz); g.translate(x, y, z); return g;
  };
  const claw = (x: number, y: number, z: number, size: number, rx: number, rz = 0) => {
    const g = new THREE.ConeGeometry(.22 * size, 1.1 * size, 8); g.rotateX(rx); g.rotateZ(rz); g.translate(x, y, z); return g;
  };
  const ring = (x: number, y: number, z: number, radius: number, thickness: number, ry = 0) => {
    const g = new THREE.TorusGeometry(radius, thickness, 6, 32); g.rotateY(ry); g.translate(x, y, z); return g;
  };
  sculpt(beast, 'fox-torso', add => {
    add(volume([[0, 7.1, -.6], [0, 10.2, -.8], [0, 13.7, -.4], [0, 15.4, .3]], [2.3, 2.45, 3.55, 2.5], 1, .73), 'gold');
    add(round(0, 13, 1.55, 2.9, 2.45, .9), 'light');
    add(round(0, 8.4, .7, 2.8, 1.8, 1.5), 'gold');
    add(volume([[-3.6, 14, 1.8], [-2.7, 11.5, 2.02], [0, 10.7, 2.13], [2.7, 11.5, 2.02], [3.6, 14, 1.8]], [.14, .17, .17, .17, .14]), 'ink');
    add(round(0, 8.5, 2.32, 1.02, .9, .12), 'ink'); add(ring(0, 8.5, 2.46, 1.16, .12), 'light');
    for (const s of [-1, 1]) {
      add(round(s * 3.5, 14.2, .1, 1.9, 1.9, 1.95), 'gold');
      add(round(s * 3.6, 14.2, 1.97, .89, .93, .13), 'ink'); add(ring(s * 3.6, 14.2, 2.1, 1.07, .14), 'orange');
      add(volume([[s * 1.8, 8.5, -.6], [s * 4.9, 6.9, 1.4], [s * 6.2, 5.9, 2.2]], [1.6, 2, 1.15], 1, .87), 'gold');
      add(volume([[s * 6.2, 6, 2.2], [s * 5.5, 3.4, 1.6], [s * 6.1, .9, 3.1]], [1.1, .74, .73], 1, .85), 'gold');
      add(volume([[s * 1.5, 8.8, 1.3], [s * 3.9, 7.4, 2.95], [s * 5.65, 6.2, 3.22]], [.16, .17, .13]), 'ink');
      add(round(s * 6.1, .72, 3.45, 1.22, .65, 1.6), 'gold');
      for (let i = 0; i < 4; i++) {
        const x = s * 6.1 + (i - 1.5) * .59;
        add(volume([[x, .8, 3.8], [x + s * .12, .55, 4.7], [x + s * .18, .48, 5.15]], [.4, .32, .19]), 'light');
        add(claw(x + s * .18, .48, 5.6, .85, Math.PI / 2), 'orange');
      }
    }
  });
  sculpt(head, 'fox-face', add => {
    add(headVolume([{ z: -2, y: .2, width: 1.9, height: 1.8 }, { z: -.6, y: .3, width: 3, height: 2.05 },
      { z: 1.3, y: .12, width: 2.55, height: 1.5 }, { z: 3, y: -.24, width: 1.5, height: .66 },
      { z: 5.2, y: -.48, width: .93, height: .44 }]), 'gold');
    // Dark cavity and separate sloping lower jaw give the roar an intentional silhouette.
    add(headVolume([{ z: 1.35, y: -1.18, width: 1.25, height: .46 }, { z: 3.7, y: -1.45, width: 1.18, height: .84 }, { z: 4.85, y: -1.38, width: .9, height: .58 }]), 'ink');
    add(headVolume([{ z: .9, y: -1.6, width: 1.4, height: .42 }, { z: 2.8, y: -2.5, width: 1.14, height: .43 }, { z: 4.65, y: -2.11, width: .91, height: .28 }]), 'light');
    add(round(0, -.38, 5.3, .55, .3, .33), 'ink');
    for (const s of [-1, 1]) {
      add(volume([[s * 2.05, 1.2, -.8], [s * 3.85, 2.7, -.9], [s * 5.05, 4.65, -1.55]], [1.12, .93, .012], .8, .63), 'gold');
      add(volume([[s * 2.8, 2.03, -.05], [s * 3.9, 3.25, -.3], [s * 4.65, 4.25, -1.1]], [.44, .36, .009], .7, .28), 'orange');
      for (let i = 0; i < 3; i++)
        add(volume([[s * 2.3, -.4 - i * .42, .5], [s * (3.35 + i * .13), -.3 - i * .48, -.2], [s * (4.2 - i * .2), -.2 - i * .63, -1.8]], [.8 - i * .13, .64 - i * .12, .012], .78, .6), 'orange');
      add(round(s * 1.9, .83, 1.93, 1.04, .34, .23, s * .29), 'ink');
      add(round(s * 1.82, .78, 2.13, .71, .15, .1, s * .29), 'eye');
      add(round(s * 1.6, .72, 2.25, .09, .18, .05), 'ink');
      add(volume([[s * .7, 1.12, 2.2], [s * 1.8, 1.48, 1.91], [s * 2.85, 1.67, 1.25]], [.17, .32, .16]), 'gold');
      for (let i = 0; i < 3; i++)
        add(volume([[s * 2.23, -.05 - i * .43, 1.83], [s * 2.8, -.29 - i * .43, 1.27], [s * 3.18, -.5 - i * .43, .7]], [.11, .17, .08]), 'ink');
      add(claw(s * 1.03, -1.24, 3.08, 1.4, Math.PI), 'ivory');
      for (let i = 0; i < 5; i++) {
        const z = 2.5 + i * .43, x = s * (1.05 - i * .035);
        add(claw(x, -.97, z, .55, Math.PI), 'ivory'); add(claw(x * .88, -1.97, z, .49, 0), 'ivory');
      }
    }
    for (let i = 0; i < 4; i++) add(claw((i - 1.5) * .39, -.96, 4.9, .5, Math.PI), 'ivory');
  });
  for (const [parent, s] of [[leftPaw, -1], [rightPaw, 1]] as const) sculpt(parent, `${parent.name}-sculpt`, add => {
    add(volume([[0, 0, 0], [s * 2.6, -2.15, .5], [s * 4.6, -4.7, 2.4]], [1.32, 1.05, .7], 1, .9), 'gold');
    add(round(s * 4.9, -4.95, 2.92, 1.18, .67, 1.18), 'gold');
    add(volume([[s * .8, -.4, 1.1], [s * 2.5, -2.1, 1.52], [s * 3.85, -3.95, 2.54]], [.13, .13, .1]), 'ink');
    const wrist = new THREE.TorusGeometry(.72, .16, 6, 32); wrist.rotateX(.27); wrist.translate(s * 4.4, -4.42, 2.35); add(wrist, 'ink');
    for (let i = 0; i < 4; i++) {
      const x = s * 4.9 + (i - 1.5) * .55;
      add(volume([[x, -4.87, 3.2], [x + s * .15, -5.23, 4.02], [x + s * .27, -5.17, 4.65]], [.34, .29, .16]), 'light');
      add(claw(x + s * .27, -5.1, 5, .8, Math.PI / 2), 'orange');
    }
    add(volume([[s * 3.98, -4.78, 2.94], [s * 3.65, -5.18, 3.5], [s * 3.72, -5.13, 4]], [.4, .32, .12]), 'gold');
  });
  const muzzle = new THREE.Object3D(); muzzle.name = 'fox-muzzle-anchor'; muzzle.position.set(0, -1.16, 5.75); head.add(muzzle);
  beast.name = 'fox-summon'; beast.userData.silhouette = ['crouched-hind-legs', 'clawed-feet', 'spread-forearms', 'open-jaw', 'swept-ears', 'chakra-markings'];
  return { beast, head, leftPaw, rightPaw, muzzle, meshes };
}

/** One closed flame volume with a dark inner stripe; nine transforms build the fan. */
export function foxTailGeometry(): THREE.BufferGeometry {
  const rows = 28, sides = 16, positions: number[] = [], colors: number[] = [], uv: number[] = [], indices: number[] = [];
  const gold = new THREE.Color('#ffcc42'), orange = new THREE.Color('#ed721e'), ink = new THREE.Color('#42242a'), mix = new THREE.Color();
  for (let row = 0; row <= rows; row++) {
    const t = row / rows, radius = (.13 + .31 * Math.sin(Math.PI * Math.pow(t, .7))) * Math.pow(1 - t, .38) + .002;
    const x = .24 * Math.sin(t * Math.PI * 1.65), y = .22 * Math.sin(t * Math.PI) + .38 * t * t;
    for (let side = 0; side <= sides; side++) {
      const a = side / sides * Math.PI * 2;
      positions.push(x + Math.cos(a) * radius, y + Math.sin(a) * radius * .75, t * 2.5); uv.push(side / sides, t);
      const stripe = side >= 11 && side <= 13 && t > .08 && t < .91;
      mix.copy(gold).lerp(orange, .2 + .6 * Math.pow(t, 2) + .13 * Math.cos(a)); if (stripe) mix.copy(ink);
      colors.push(mix.r, mix.g, mix.b);
      if (row < rows && side < sides) {
        const n = row * (sides + 1) + side; indices.push(n, n + 1, n + sides + 1, n + 1, n + sides + 2, n + sides + 1);
      }
    }
  }
  for (const row of [0, rows]) {
    const t = row / rows, n = positions.length / 3;
    positions.push(.24 * Math.sin(t * Math.PI * 1.65), .22 * Math.sin(t * Math.PI) + .38 * t * t, t * 2.5); uv.push(.5, t); colors.push(gold.r, gold.g, gold.b);
    for (let side = 0; side < sides; side++) { const a = row * (sides + 1) + side; indices.push(n, row === 0 ? a + 1 : a, row === 0 ? a : a + 1); }
  }
  const geometry = new THREE.BufferGeometry(); geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3)); geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.setIndex(indices); geometry.computeVertexNormals(); geometry.computeBoundingBox(); geometry.computeBoundingSphere(); return geometry;
}

export type KuramaBeatPhase =
  | 'summon'
  | 'charge'
  | 'recoil-compress'
  | 'release-throwback'
  | 'recovery';

export interface KuramaTailBeat {
  readonly fanAngle: number;
  readonly whipPitch: number;
  readonly whipYaw: number;
  readonly flareScale: number;
}

export interface KuramaPose {
  readonly phase: KuramaBeatPhase;
  readonly manifest: number;
  readonly beastYOffset: number;
  readonly beastScaleX: number;
  readonly beastScaleY: number;
  readonly beastScaleZ: number;
  readonly beastPitch: number;
  readonly beastYaw: number;
  readonly beastRoll: number;
  readonly headPitch: number;
  readonly headYaw: number;
  readonly headRoll: number;
  readonly leftPawPitch: number;
  readonly rightPawPitch: number;
  readonly leftPawRoll: number;
  readonly rightPawRoll: number;
  readonly leftPawYaw: number;
  readonly rightPawYaw: number;
  readonly tails: readonly KuramaTailBeat[];
}

const smoothBeat = (a: number, b: number, t: number) => THREE.MathUtils.smoothstep(t, a, b);

/**
 * Deterministic 5-beat 60fps anime choreography for Kurama across 0.0–5.6s:
 * 1. Summon drop & crouch anticipation (0.0–0.8s)
 * 2. Deep chest inhale + nine-tail rhythmic flare/whip + roaring jaw charge (0.8–2.6s)
 * 3. Tight recoil compression & launch snap (2.6–3.35s)
 * 4. Violent detonation release throw-back & shockwave fan (3.4–4.2s)
 * 5. Proud settling recovery sway (4.2–5.6s)
 */
export function evaluateKuramaChoreography(time: number, reduced = false): KuramaPose {
  const t = Math.max(0, Math.min(5.6, time));
  const manifest = smoothBeat(0, 0.85, t);
  const phase: KuramaBeatPhase =
    t < 0.8
      ? 'summon'
      : t < 2.6
        ? 'charge'
        : t < 3.4
          ? 'recoil-compress'
          : t < 4.2
            ? 'release-throwback'
            : 'recovery';

  if (reduced) {
    const tails: KuramaTailBeat[] = [];
    for (let i = 0; i < 9; i++) {
      const rank = i - 4;
      tails.push({
        fanAngle: -rank * 0.253,
        whipPitch: 0,
        whipYaw: rank * 0.052,
        flareScale: 1,
      });
    }
    return {
      phase,
      manifest,
      beastYOffset: 0,
      beastScaleX: 1,
      beastScaleY: 1,
      beastScaleZ: 1,
      beastPitch: 0.025,
      beastYaw: 0,
      beastRoll: 0,
      headPitch: 0.06,
      headYaw: 0,
      headRoll: 0,
      leftPawPitch: -0.12,
      rightPawPitch: -0.12,
      leftPawRoll: -0.04,
      rightPawRoll: 0.04,
      leftPawYaw: 0,
      rightPawYaw: 0,
      tails,
    };
  }

  // Beat 1: Summon drop & crouched landing anticipation (0.0–0.8s)
  const drop = 1 - smoothBeat(0.0, 0.52, t);
  const crouch = smoothBeat(0.12, 0.44, t) * (1 - smoothBeat(0.68, 1.05, t));

  // Beat 2: Deep chest inhale + roaring jaw charge (0.8–2.6s)
  const chargeEnv = smoothBeat(0.75, 1.12, t) * (1 - smoothBeat(2.50, 2.75, t));
  const chargeRamp = smoothBeat(0.82, 2.50, t) * (1 - smoothBeat(3.32, 3.55, t));
  const inhaleWave = 0.5 + 0.5 * Math.sin((t - 0.8) * 4.2);

  // Beat 3: Forward launch lunge (2.5–2.95s) -> coiled dead-silence compression (2.95–3.38s)
  const launchLunge = smoothBeat(2.50, 2.76, t) * (1 - smoothBeat(2.88, 3.10, t));
  const recoilCompress = smoothBeat(2.90, 3.24, t) * (1 - smoothBeat(3.38, 3.50, t));

  // Beat 4: Violent detonation throw-back (3.38–4.2s)
  const throwback = smoothBeat(3.36, 3.52, t) * (1 - smoothBeat(3.95, 4.55, t));
  const blastFlutter = throwback * Math.sin((t - 3.4) * 24.0);

  // Beat 5: Settling recovery exhalation (4.2–5.6s)
  const recoveryEnv = smoothBeat(4.15, 4.95, t);
  const recoverBreath = Math.sin((t - 4.2) * 2.2) * recoveryEnv;

  // Preserve exact horizontal scale 1.0 at t >= 0.9 (1.8x world scale invariant)
  const beastScaleX = 0.84 + smoothBeat(0, 0.88, t) * 0.16;
  const beastScaleY =
    beastScaleX *
    (1 -
      crouch * 0.14 +
      chargeEnv * (0.055 + 0.065 * inhaleWave) -
      recoilCompress * 0.12 +
      throwback * 0.11 +
      recoverBreath * 0.03);
  const beastScaleZ =
    beastScaleX *
    (1 +
      crouch * 0.08 +
      chargeEnv * (0.07 + 0.07 * inhaleWave) +
      recoilCompress * 0.095 -
      throwback * 0.05);

  const beastYOffset =
    -4.75 * drop -
    2.25 * crouch +
    chargeRamp * 1.02 +
    chargeEnv * inhaleWave * 0.42 -
    recoilCompress * 1.85 +
    throwback * 1.18 +
    recoverBreath * 0.26;

  const beastPitch =
    0.025 +
    crouch * 0.27 +
    chargeRamp * 0.075 -
    chargeEnv * inhaleWave * 0.06 +
    launchLunge * 0.23 +
    recoilCompress * 0.18 -
    throwback * 0.34 +
    recoverBreath * 0.035;

  const beastYaw =
    Math.sin(t * 2.6) * 0.088 * chargeEnv +
    launchLunge * 0.075 -
    throwback * 0.065 +
    Math.sin(t * 1.3) * 0.035 * recoveryEnv;

  const beastRoll =
    Math.cos(t * 2.3) * 0.055 * chargeEnv + blastFlutter * 0.048;

  // Head: tucked deep on slam -> cranes roaring high against enlarged Bijuudama -> snaps forward on launch -> hurled skyward on blast
  const headPitch =
    0.06 -
    crouch * 0.19 +
    chargeRamp * 0.28 +
    chargeEnv * Math.sin(t * 5.2) * 0.075 -
    launchLunge * 0.26 +
    recoilCompress * 0.12 -
    throwback * 0.36 +
    recoverBreath * 0.045;

  const headYaw =
    Math.sin(t * 3.1 + 0.4) * 0.115 * chargeEnv +
    blastFlutter * 0.06 +
    Math.sin(t * 1.6) * 0.045 * recoveryEnv;

  const headRoll =
    Math.cos(t * 2.7) * 0.09 * chargeEnv -
    recoilCompress * 0.075 +
    blastFlutter * 0.055;

  // Paws: heavy ground brace -> towering wide chakra draw -> violent launch lunge & clench -> flung skyward on catastrophe recoil
  const pawSway = Math.sin(t * 4.4) * 0.11 * chargeEnv;
  const leftPawPitch =
    -0.12 +
    crouch * 0.31 -
    chargeRamp * 0.48 +
    pawSway +
    launchLunge * 0.32 +
    recoilCompress * 0.15 -
    throwback * 0.68 +
    recoverBreath * 0.055;

  const rightPawPitch =
    -0.12 +
    crouch * 0.29 -
    chargeRamp * 0.52 -
    pawSway +
    launchLunge * 0.35 +
    recoilCompress * 0.17 -
    throwback * 0.74 -
    recoverBreath * 0.045;

  const leftPawRoll =
    -0.04 -
    crouch * 0.13 -
    chargeRamp * 0.24 +
    recoilCompress * 0.22 -
    throwback * 0.40;

  const rightPawRoll =
    0.04 +
    crouch * 0.13 +
    chargeRamp * 0.24 -
    recoilCompress * 0.22 +
    throwback * 0.40;

  const leftPawYaw =
    crouch * 0.14 - chargeRamp * 0.19 + recoilCompress * 0.26 - throwback * 0.29;
  const rightPawYaw =
    -crouch * 0.14 + chargeRamp * 0.19 - recoilCompress * 0.26 + throwback * 0.29;

  // Nine tails: staggered unfurl -> monumental travelling chakra whips -> coiled spring cage -> huge 1.38x radial blast fan -> regal sway
  const tails: KuramaTailBeat[] = [];
  for (let i = 0; i < 9; i++) {
    const rank = i - 4;
    const absRank = Math.abs(rank);
    const unfurl = smoothBeat(0.08 + absRank * 0.04, 0.72 + absRank * 0.045, t);
    const fanSpread =
      (0.44 + 0.56 * unfurl) *
      (1 + chargeRamp * 0.20 - recoilCompress * 0.28 + throwback * 0.38);

    const wavePhase = t * 4.5 - absRank * 0.54 + i * 0.38;
    const chargeWhip =
      (Math.sin(wavePhase) * 0.26 + Math.sin(wavePhase * 1.85 + i) * 0.09) *
      (0.35 + 0.65 * chargeEnv);
    const launchSweep =
      Math.sin(Math.min(1, Math.max(0, (t - 2.5 - i * 0.032) / 0.55)) * Math.PI) *
      (i % 2 === 0 ? 0.36 : -0.34);
    const shockFlick =
      throwback * (Math.sin((t - 3.4) * 22.0 + i * 0.9) * 0.22 + (rank >= 0 ? -0.18 : 0.18));
    const settleSway = Math.sin(t * 2.1 + i * 0.65) * 0.12 * recoveryEnv;

    const fanAngle =
      -rank * 0.253 * fanSpread +
      chargeWhip +
      launchSweep * (1 - throwback) +
      shockFlick +
      settleSway;

    const whipPitch =
      -crouch * 0.22 +
      chargeEnv * Math.cos(wavePhase * 0.9) * 0.17 +
      launchLunge * 0.40 +
      recoilCompress * 0.30 -
      throwback * (0.52 + absRank * 0.035) +
      Math.cos(t * 1.9 + i * 0.5) * 0.09 * recoveryEnv;

    const whipYaw =
      rank * 0.052 * fanSpread +
      Math.sin(wavePhase + 0.6) * 0.19 * (0.3 + 0.7 * chargeEnv) +
      launchSweep * 0.26 +
      shockFlick * 0.68;

    const flareScale =
      (0.72 + 0.28 * unfurl) *
      (1 +
        chargeRamp * 0.11 +
        Math.sin(wavePhase) * 0.065 * chargeEnv -
        recoilCompress * 0.07 +
        throwback * 0.20);

    tails.push({ fanAngle, whipPitch, whipYaw, flareScale });
  }

  return {
    phase,
    manifest,
    beastYOffset,
    beastScaleX,
    beastScaleY,
    beastScaleZ,
    beastPitch,
    beastYaw,
    beastRoll,
    headPitch,
    headYaw,
    headRoll,
    leftPawPitch,
    rightPawPitch,
    leftPawRoll,
    rightPawRoll,
    leftPawYaw,
    rightPawYaw,
    tails,
  };
}

const kuramaXAxis = new THREE.Vector3(1, 0, 0);
const kuramaZAxis = new THREE.Vector3(0, 0, 1);
const kuramaTailTilt = new THREE.Quaternion();
const kuramaTailDummy = new THREE.Object3D();

/**
 * Applies the 5-beat Kurama choreography directly to a FoxSummonModel and its 9 instanced tails.
 * Zero per-frame allocations; preserves exact neutral pose when `reduced = true`.
 */
export function applyKuramaChoreography(
  model: FoxSummonModel,
  tails: THREE.InstancedMesh,
  tailEdges: THREE.InstancedMesh,
  time: number,
  reduced = false,
  worldScale = 1.8,
  baseY = 0.45,
): KuramaPose {
  const pose = evaluateKuramaChoreography(time, reduced);
  model.beast.position.y = baseY + pose.beastYOffset;
  model.beast.scale.set(
    pose.beastScaleX * worldScale,
    pose.beastScaleY * worldScale,
    pose.beastScaleZ * worldScale,
  );
  model.beast.rotation.set(pose.beastPitch, pose.beastYaw, pose.beastRoll);
  model.head.rotation.set(pose.headPitch, pose.headYaw, pose.headRoll);
  model.leftPaw.rotation.set(pose.leftPawPitch, pose.leftPawYaw, pose.leftPawRoll);
  model.rightPaw.rotation.set(pose.rightPawPitch, pose.rightPawYaw, pose.rightPawRoll);

  for (let i = 0; i < 9; i++) {
    const rank = i - 4;
    const tb = pose.tails[i];
    kuramaTailTilt.setFromAxisAngle(kuramaXAxis, -Math.PI / 2 - 0.20 + tb.whipPitch);
    kuramaTailDummy.position.set(rank * 0.34, 7.2 + Math.abs(rank) * 0.1, -2.3 - (i % 2) * 0.35);
    kuramaTailDummy.quaternion.setFromAxisAngle(kuramaZAxis, tb.fanAngle).multiply(kuramaTailTilt);
    kuramaTailDummy.rotateY(tb.whipYaw);
    kuramaTailDummy.scale.set(
      (5.0 + Math.abs(rank) * 0.10) * (0.94 + 0.06 * tb.flareScale),
      (5.1 - (i % 3) * 0.23) * (0.94 + 0.06 * tb.flareScale),
      (8.6 - Math.abs(rank) * 0.35 + (i % 2) * 0.28) * tb.flareScale,
    );
    kuramaTailDummy.updateMatrix();
    tails.setMatrixAt(i, kuramaTailDummy.matrix);
    kuramaTailDummy.scale.multiplyScalar(1.018);
    kuramaTailDummy.updateMatrix();
    tailEdges.setMatrixAt(i, kuramaTailDummy.matrix);
  }
  tails.instanceMatrix.needsUpdate = true;
  tailEdges.instanceMatrix.needsUpdate = true;
  return pose;
}
