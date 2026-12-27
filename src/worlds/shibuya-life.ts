import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { WorldBuilder } from './builder';
import { CITY_ROAD, CITY_WALK, routePose } from './shibuya-layout';

/** Sculpted stylized Tokyo night-commuter silhouette: tailored coat/jacket torso + subtle legs split (~34 tris). */
function buildPedestrianBodyGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const addPart = (g: THREE.BufferGeometry, shade: number) => {
    const nonIdx = g.index ? g.toNonIndexed() : g;
    if (nonIdx !== g) g.dispose();
    const n = nonIdx.attributes.position.count;
    const cols = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      cols[i * 3] = shade;
      cols[i * 3 + 1] = shade;
      cols[i * 3 + 2] = shade;
    }
    nonIdx.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    parts.push(nonIdx);
  };

  // Tailored tapered trench-coat / jacket silhouette (broader shoulders, slight flare at hem)
  const coat = new THREE.CylinderGeometry(0.28, 0.42, 0.96, 6, 1);
  coat.scale(1.12, 1.0, 0.72);
  coat.translate(0, 0.14, 0);
  addPart(coat, 1.0);

  // Subtle dark trousers / legs silhouette beneath coat hem
  for (const side of [-0.14, 0.14]) {
    const leg = new THREE.BoxGeometry(0.16, 0.56, 0.18);
    leg.translate(side, -0.44, 0);
    addPart(leg, 0.52);
  }

  const merged = mergeGeometries(parts, false)!;
  parts.forEach((p) => p.dispose());
  merged.computeBoundingSphere();
  return merged;
}

/** Crisp stylized anime commuter head + dark hair cap (~28 tris, vertex colored). */
function buildPedestrianHeadGeometry(): THREE.BufferGeometry {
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

  const face = new THREE.OctahedronGeometry(0.27, 1);
  face.scale(0.92, 1.05, 0.88);
  addColored(face, '#edc6a8');

  const hair = new THREE.ConeGeometry(0.32, 0.34, 6);
  hair.translate(0, 0.16, -0.03);
  addColored(hair, '#1c2030');

  const merged = mergeGeometries(parts, false)!;
  parts.forEach((p) => p.dispose());
  merged.computeBoundingSphere();
  return merged;
}

/** Crisp 8-rib sloped Tokyo umbrella canopy + slim handle stem (~24 tris, tilted naturally!). */
function buildUmbrellaGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const addPart = (g: THREE.BufferGeometry, shade: number) => {
    const nonIdx = g.index ? g.toNonIndexed() : g;
    if (nonIdx !== g) g.dispose();
    const n = nonIdx.attributes.position.count;
    const cols = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      cols[i * 3] = shade;
      cols[i * 3 + 1] = shade;
      cols[i * 3 + 2] = shade;
    }
    nonIdx.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    parts.push(nonIdx);
  };

  // Classic sloped 8-panel Tokyo umbrella dome (open cone, sleeker than a flat mushroom!)
  const canopy = new THREE.ConeGeometry(0.98, 0.36, 8, 1, true);
  canopy.translate(0, 0.14, 0);
  addPart(canopy, 1.0);

  // Subtle dark tip finial + slender center shaft
  const shaft = new THREE.CylinderGeometry(0.025, 0.025, 0.92, 4);
  shaft.translate(0, -0.18, 0);
  addPart(shaft, 0.25);

  const merged = mergeGeometries(parts, false)!;
  parts.forEach((p) => p.dispose());
  merged.computeBoundingSphere();
  return merged;
}

export function shibuyaLife(b: WorldBuilder) {
  const mobile = b.profile === 'mobile', people = mobile ? 20 : 64, cars = mobile ? 4 : 8;
  b.backgroundActors += people + cars;
  const group = new THREE.Group();
  group.name = 'shibuya-background-actors';
  const pedMat = b.material(new THREE.MeshToonMaterial({ color: 'white', vertexColors: true, side: THREE.DoubleSide }));
  const bodies = new THREE.InstancedMesh(b.geo(buildPedestrianBodyGeometry()), pedMat, people);
  const heads = new THREE.InstancedMesh(b.geo(buildPedestrianHeadGeometry()), pedMat, people);
  bodies.name = 'shibuya-walking-silhouettes';
  heads.name = 'shibuya-walking-heads';
  const umbrellas = new THREE.InstancedMesh(b.geo(buildUmbrellaGeometry()), pedMat, people);
  umbrellas.name = 'shibuya-umbrellas';

  const traffic = new THREE.Group();
  traffic.name = 'shibuya-traffic';
  const chassis = new THREE.InstancedMesh(b.geo(new THREE.BoxGeometry(1, 1, 1)), b.material(new THREE.MeshToonMaterial({ color: 'white' })), cars);
  const cabins = new THREE.InstancedMesh(chassis.geometry, b.material(new THREE.MeshBasicMaterial({ color: '#638599' })), cars);
  const lamps = new THREE.InstancedMesh(chassis.geometry, b.material(new THREE.MeshBasicMaterial({ color: '#ffe5ae' })), cars * 2);
  const tails = new THREE.InstancedMesh(chassis.geometry, b.material(new THREE.MeshBasicMaterial({ color: '#e58b91' })), cars * 2);
  const wheels = new THREE.InstancedMesh(chassis.geometry, b.material(new THREE.MeshToonMaterial({ color: '#192537' })), cars * 4);
  tails.name = 'city-tail-lights';
  wheels.name = 'city-wheels';
  const taxiSigns = new THREE.InstancedMesh(chassis.geometry, lamps.material, cars / 2);
  taxiSigns.name = 'shibuya-taxi-signs';
  const signalGroup = new THREE.Group();
  signalGroup.name = 'shibuya-traffic-signals';
  const signals = new THREE.InstancedMesh(b.geo(new THREE.SphereGeometry(.18, 6, 4)), cabins.material, 8);
  signals.name = 'synchronized-traffic-signals';

  const meshes = [bodies, heads, umbrellas, chassis, cabins, lamps, tails, wheels, taxiSigns, signals];
  chassis.name = 'city-vehicles';
  cabins.name = 'city-vehicle-windows';
  lamps.name = 'city-headlights';
  const routeRadius = Math.max(...[...CITY_ROAD, ...CITY_WALK].map(([x, z]) => Math.hypot(x, z))) + 10;
  for (const mesh of meshes) {
    mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(), routeRadius);
    mesh.frustumCulled = true;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  }

  // Stylish Tokyo night-commuter coats + authentic translucent-vinyl & accent umbrellas (NO garish mushroom pegs!)
  const coatPalette = ['#31394f', '#463f58', '#2a414e', '#5c4654', '#4d5468', '#6b5a52'];
  const umbrellaPalette = ['#c6d6e6', '#d8e4f0', '#3d4f72', '#b95572', '#528ea8', '#c8b48a'];
  for (let i = 0; i < people; i++) {
    bodies.setColorAt(i, new THREE.Color(coatPalette[i % coatPalette.length]));
    heads.setColorAt(i, new THREE.Color('#ffffff'));
    umbrellas.setColorAt(i, new THREE.Color(umbrellaPalette[i % umbrellaPalette.length]));
  }
  for (let i = 0; i < cars; i++) chassis.setColorAt(i, new THREE.Color(i % 2 ? '#566c8d' : '#c4a26a'));
  group.add(bodies, heads, umbrellas);
  traffic.add(chassis, cabins, lamps, tails, wheels, taxiSigns);
  signalGroup.add(signals);
  b.group.add(group, traffic, signalGroup);

  const dummy = new THREE.Object3D(), pose = { x: 0, z: 0, angle: 0 };
  const update = (time: number, reduced: boolean) => {
    const t = reduced ? 0 : time;
    const phase = t % 16, walk = phase >= 12, trafficDistance = (Math.floor(t / 16) * 12 + Math.min(phase, 12)) * 8;
    for (let i = 0; i < people; i++) {
      const waiting = i >= people * .75;
      routePose(CITY_WALK, waiting ? Math.floor((i - people * .75) / 4) * 310 + (i % 4) * 2.7 + (walk ? (phase - 12) * 1.4 : 0) : i * 19 + t * (i % 2 ? -1 : 1) * 1.4, pose);
      const bob = reduced ? 0 : Math.sin(t * 2.4 + i) * .04;
      const strideTilt = reduced || waiting ? 0 : Math.sin(t * 2.4 + i) * .045;
      const yaw = pose.angle + (i % 2 ? Math.PI : 0);
      const hScale = 0.92 + (i % 3) * 0.08;
      dummy.rotation.set(strideTilt, yaw, 0);
      dummy.scale.set(1, hScale, 1);
      dummy.position.set(pose.x, .78 * hScale + bob, pose.z);
      dummy.updateMatrix();
      bodies.setMatrixAt(i, dummy.matrix);

      dummy.rotation.set(0, yaw, 0);
      dummy.scale.setScalar(1);
      dummy.position.set(pose.x, 1.56 * hScale + bob, pose.z);
      dummy.updateMatrix();
      heads.setMatrixAt(i, dummy.matrix);

      // Angled Tokyo umbrella resting naturally over shoulder
      const tiltX = -0.14 + (i % 3) * 0.04;
      const tiltZ = (i % 2 ? 0.14 : -0.14);
      dummy.rotation.set(tiltX, yaw + i * 0.4, tiltZ);
      dummy.scale.set(0.95 + (i % 3) * 0.08, 0.95, 0.95 + (i % 3) * 0.08);
      dummy.position.set(pose.x, 2.08 * hScale + bob, pose.z);
      dummy.updateMatrix();
      umbrellas.setMatrixAt(i, dummy.matrix);
    }
    for (let i = 0; i < cars; i++) {
      routePose(CITY_ROAD, i * 148 + trafficDistance, pose);
      dummy.rotation.set(0, pose.angle, 0); dummy.position.set(pose.x, .9, pose.z); dummy.scale.set(2.8, 1.5, 6); dummy.updateMatrix(); chassis.setMatrixAt(i, dummy.matrix);
      dummy.position.y = 2; dummy.scale.set(2.5, 1.25, 3.5); dummy.updateMatrix(); cabins.setMatrixAt(i, dummy.matrix);
      if (i % 2 === 0) { dummy.position.y = 2.78; dummy.scale.set(.8, .33, .5); dummy.updateMatrix(); taxiSigns.setMatrixAt(i / 2, dummy.matrix); }
      for (let side = 0; side < 2; side++) {
        const lateral = side ? .85 : -.85;
        dummy.position.set(pose.x + Math.sin(pose.angle) * 3.05 + Math.cos(pose.angle) * lateral, 1, pose.z + Math.cos(pose.angle) * 3.05 - Math.sin(pose.angle) * lateral);
        dummy.scale.set(.58, .34, .12); dummy.updateMatrix(); lamps.setMatrixAt(i * 2 + side, dummy.matrix);
        dummy.position.set(pose.x - Math.sin(pose.angle) * 3.06 + Math.cos(pose.angle) * lateral, 1, pose.z - Math.cos(pose.angle) * 3.06 - Math.sin(pose.angle) * lateral);
        dummy.updateMatrix(); tails.setMatrixAt(i * 2 + side, dummy.matrix);
        for (let axle = 0; axle < 2; axle++) {
          const forward = axle ? 2 : -2;
          dummy.position.set(pose.x + Math.sin(pose.angle) * forward + Math.cos(pose.angle) * lateral * 1.7, .36, pose.z + Math.cos(pose.angle) * forward - Math.sin(pose.angle) * lateral * 1.7);
          dummy.scale.set(.3, .75, 1); dummy.updateMatrix(); wheels.setMatrixAt(i * 4 + side * 2 + axle, dummy.matrix);
        }
      }
    }
    for (let i = 0; i < 8; i++) {
      const [x, z] = CITY_WALK[i];
      dummy.position.set(x, 4, z); dummy.rotation.set(0, 0, 0); dummy.scale.setScalar(1); dummy.updateMatrix(); signals.setMatrixAt(i, dummy.matrix);
      signals.setColorAt(i, new THREE.Color(walk ? '#e9849d' : '#79d9b8'));
    }
    if (signals.instanceColor) signals.instanceColor.needsUpdate = true;
    for (const mesh of meshes) mesh.instanceMatrix.needsUpdate = true;
  };
  update(0, true);
  b.moving(group, f => update(f.time, f.reducedMotion));
  b.moving(traffic, () => {});
  b.moving(signalGroup, () => {});
}
