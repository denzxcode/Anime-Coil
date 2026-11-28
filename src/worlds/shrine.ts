import * as THREE from 'three';
import { WorldBuilder } from './builder';
import { RADIUS } from '../simulation';
import type { EnvironmentFrame } from './types';
import { RUBBER_GLSL, rubberUniforms } from './rubber-street';
import { pilotAssets } from '../pilot-assets';

const TORII_GLYPHS = ['神', '火', '星', '風', '空', '月', '龍', '狐'] as const;

function buildTorii(b: WorldBuilder, parent: THREE.Group, scale = 1, glyph = '神') {
  const lacquer = '#cf3f36';
  const darkRoof = '#1b1d28';
  const baseStone = '#2a303f';
  const gold = '#e9bf72';
  const span = 7.6 * scale;
  const h = 15.5 * scale;

  for (const side of [-1, 1]) {
    b.part(parent, 'cylinder', baseStone, side * span, 1.2 * scale, 0, 1.35 * scale, 2.4 * scale, 1.35 * scale, 'stone');
    b.part(parent, 'cylinder', lacquer, side * span, h * 0.52, 0, 0.92 * scale, h, 0.92 * scale, 'wood');
  }
  // Nuki (lower tie beam)
  b.box(parent, lacquer, 0, h * 0.78, 0, span * 2.55, 1.15 * scale, 1.2 * scale, 'wood');
  // Kasagi (upper lintel + dark flared cap)
  b.box(parent, lacquer, 0, h * 0.96, 0, span * 2.95, 1.4 * scale, 1.85 * scale, 'wood');
  b.box(parent, darkRoof, 0, h * 1.03, 0, span * 3.18, 0.85 * scale, 2.45 * scale, 'roof');
  // Central vertical strut + gilded plaque
  b.box(parent, darkRoof, 0, h * 0.87, 0, 1.3 * scale, 2.5 * scale, 1.35 * scale, 'wood');
  b.box(parent, gold, 0, h * 0.87, 0.72 * scale, 1.75 * scale, 2.15 * scale, 0.2 * scale, 'glow');
  b.sign(parent, glyph, gold, 0, h * 0.87, 0.88 * scale, 1.55 * scale, 1.9 * scale, 'neon', true);
  b.shadow(parent, 0, 0, span * 1.5, 4.2 * scale);
}

function buildLantern(b: WorldBuilder, parent: THREE.Group, scale = 1) {
  b.box(parent, '#373e50', 0, 0.65 * scale, 0, 2.4 * scale, 1.3 * scale, 2.4 * scale, 'stone');
  b.part(parent, 'cylinder', '#444c5f', 0, 2.7 * scale, 0, 0.65 * scale, 3.1 * scale, 0.65 * scale, 'stone');
  b.box(parent, '#373e50', 0, 4.4 * scale, 0, 2.1 * scale, 0.6 * scale, 2.1 * scale, 'stone');
  b.box(parent, '#ffd084', 0, 5.45 * scale, 0, 1.45 * scale, 1.55 * scale, 1.45 * scale, 'glow');
  const cap = b.part(parent, 'cone', '#222735', 0, 6.95 * scale, 0, 2.35 * scale, 1.65 * scale, 2.35 * scale, 'roof');
  cap.rotation.y = Math.PI / 4;
  b.shadow(parent, 0, 0, 2.2 * scale, 2.2 * scale);
}

function buildPagoda(b: WorldBuilder, parent: THREE.Group, tiers: number, baseWidth: number) {
  const stone = '#282f40';
  const lacquer = '#a83634';
  const roofDark = '#1c202d';
  const screenWarm = '#f0c481';

  b.box(parent, stone, 0, 1.8, 0, baseWidth + 4, 3.6, baseWidth + 4, 'stone');
  let y = 3.6;
  for (let tier = 0; tier < tiers; tier++) {
    const shrink = 1 - tier * 0.14;
    const w = baseWidth * shrink;
    const h = 8.4 - tier * 0.6;
    b.box(parent, lacquer, 0, y + h * 0.5, 0, w * 0.78, h, w * 0.78, 'wood');
    // Warm shoji lattice faces on four sides
    b.box(parent, screenWarm, 0, y + h * 0.48, w * 0.395, w * 0.52, h * 0.56, 0.18, 'glow');
    b.box(parent, screenWarm, 0, y + h * 0.48, -w * 0.395, w * 0.52, h * 0.56, 0.18, 'glow');
    b.box(parent, screenWarm, w * 0.395, y + h * 0.48, 0, 0.18, h * 0.56, w * 0.52, 'glow');
    b.box(parent, screenWarm, -w * 0.395, y + h * 0.48, 0, 0.18, h * 0.56, w * 0.52, 'glow');
    // Tiered dark pagoda eaves
    b.box(parent, roofDark, 0, y + h + 0.45, 0, w * 1.18, 1.1, w * 1.18, 'roof');
    b.box(parent, '#2d3345', 0, y + h + 1.15, 0, w * 0.94, 0.65, w * 0.94, 'roof');
    y += h + 1.4;
  }
  b.roof(parent, roofDark, baseWidth * 0.68, y + 2.6, baseWidth * 0.68);
  b.part(parent, 'cylinder', '#e8c076', 0, y + 7.2, 0, 0.25, 6.2, 0.25, 'glow');
  b.shadow(parent, 0, 0, baseWidth * 0.8, baseWidth * 0.8);
}

function shrineSky(b: WorldBuilder) {
  const time = { value: 0 };
  const material = b.material(new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    depthTest: false,
    fog: false,
    uniforms: { skyTime: time },
    vertexShader: `varying vec3 direction;void main(){direction=position;vec4 view=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*view;gl_Position.z=gl_Position.w*.9999;}`,
    fragmentShader: `uniform float skyTime;varying vec3 direction;
      float hash(vec3 p){return fract(sin(dot(p,vec3(127.1,311.7,74.7)))*43758.5453);}
      float noise(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(mix(hash(i),hash(i+vec3(1,0,0)),f.x),mix(hash(i+vec3(0,1,0)),hash(i+vec3(1,1,0)),f.x),f.y),mix(mix(hash(i+vec3(0,0,1)),hash(i+vec3(1,0,1)),f.x),mix(hash(i+vec3(0,1,1)),hash(i+vec3(1)),f.x),f.y),f.z);}
      void main(){
  // Golden-autumn mountain twilight sky inspired by Ghost of Tsushima & ref_torii_courtyard_v22
        vec3 d=normalize(direction);
        float height=max(0.,d.y);
        vec3 c=mix(vec3(.13,.075,.095),vec3(.018,.025,.058),smoothstep(0.,.68,height));
        float horizon=exp(-abs(d.y)*5.4);
        c+=vec3(.24,.105,.065)*horizon;
        vec3 cloudPoint=d*4.8+vec3(skyTime*.006,0.,skyTime*.003);
        float cloud=noise(cloudPoint)*.65+noise(cloudPoint*2.4)*.25+noise(cloudPoint*5.2)*.1;
        float cover=smoothstep(.42,.74,cloud)*smoothstep(-.06,.34,d.y);
        c=mix(c,vec3(.14,.068,.092),cover*.72);
        vec3 moonDir=normalize(vec3(.42,.36,-.82));
        float moonDist=length(d-moonDir);
        float rim=1.-smoothstep(.022,.030,moonDist);
        float eclipseCore=1.-smoothstep(.016,.022,length(d-normalize(moonDir+vec3(.006,.004,0.))));
        float corona=exp(-moonDist*18.)*(1.-cover*.8);
        c+=vec3(.96,.72,.44)*max(0.,rim-eclipseCore*.82)*(1.-cover*.85)+vec3(.18,.055,.045)*corona;
        vec3 starGrid=floor(d*320.);
        float star=step(.9982,hash(starGrid))*pow(max(0.,1.-length(fract(d*320.)-.5)*2.),6.);
        c+=vec3(.34,.28,.26)*star*smoothstep(.18,.72,d.y)*(1.-cover);
        gl_FragColor=vec4(c,1.);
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
  b.moving(root, f => { mesh.visible = f.skyVisible !== false; time.value = f.reducedMotion ? 0 : f.time; }, true);
}

/** GPU-driven rising shrine embers & warm lantern reflection pools; zero frame vertex uploads. */
export function shrineWeather(b: WorldBuilder) {
  const mobile = b.profile === 'mobile';
  const count = b.detail.particles;
  const positions = new Float32Array(count * 3);
  const phases = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    const a = i * 2.39996;
    const r = 12 + (i * 19) % 92;
    positions[i * 3] = Math.cos(a) * r;
    positions[i * 3 + 1] = (i * 0.67) % 22;
    positions[i * 3 + 2] = Math.sin(a) * r;
    phases[i] = i * 0.37;
  }
  const emberGeo = b.geo(new THREE.BufferGeometry());
  emberGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  emberGeo.setAttribute('emberPhase', new THREE.BufferAttribute(phases, 1));
  emberGeo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 11, 0), 108);

  const time = { value: 0 };
  const focus = { value: new THREE.Vector2() };
  const emberMat = b.material(new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: { emberTime: time, emberFocus: { value: focus.value } },
    vertexShader: `uniform float emberTime; uniform vec2 emberFocus; attribute float emberPhase; varying float vGlow; varying float vPhase;
      void main() {
        vec3 pos = position;
        pos.xz += emberFocus;
        float lift = mod(pos.y + emberTime * (1.35 + 0.4 * sin(emberPhase)), 22.0);
        pos.x += sin(emberTime * 0.9 + emberPhase) * 1.45;
        pos.z += cos(emberTime * 0.75 + emberPhase * 1.3) * 1.45;
        pos.y = lift;
        vGlow = sin((lift / 22.0) * 3.14159265);
        vPhase = emberPhase;
        vec4 mv = modelViewMatrix * vec4(pos, 1.0);
        gl_PointSize = clamp((3.4 + 2.2 * sin(emberPhase * 3.0)) * (48.0 / max(12.0, -mv.z)), 1.5, 6.5);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `varying float vGlow; varying float vPhase;
      void main() {
        float d = length(gl_PointCoord - vec2(0.5));
        float alpha = (1.0 - smoothstep(0.18, 0.5, d)) * vGlow * 0.68;
        if (alpha < 0.01) discard;
        vec3 col = mix(vec3(0.96, 0.36, 0.28), vec3(1.0, 0.82, 0.45), fract(vPhase * 1.7));
        gl_FragColor = vec4(col, alpha);
      }`,
  }));
  const embers = new THREE.Points(emberGeo, emberMat);
  embers.name = 'ambient-particles';
  embers.frustumCulled = true;
  b.group.add(embers);

  // Subtle warm lantern glow reflections on the dark wet slate floor
  const shape = b.geo(new THREE.CircleGeometry(1, mobile ? 14 : 22));
  const sheen = b.material(new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { opacity: { value: 0.2 }, ...rubberUniforms(b.cartoon) },
    vertexShader: RUBBER_GLSL + `varying vec2 point; varying vec3 glowColor; void main(){point=position.xy;glowColor=instanceColor;vec4 p=modelMatrix*instanceMatrix*vec4(position,1.);p.y+=rubberHeight(p.xyz);gl_Position=projectionMatrix*viewMatrix*p;}`,
    fragmentShader: `uniform float opacity;varying vec2 point;varying vec3 glowColor;void main(){float edge=1.-smoothstep(.15,1.,length(point));gl_FragColor=vec4(glowColor,opacity*edge*edge);}`,
  }));
  const poolCount = mobile ? 12 : 24;
  const pools = new THREE.InstancedMesh(shape, sheen, poolCount);
  pools.name = 'shrine-lantern-reflections';
  pools.frustumCulled = true;
  const dummy = new THREE.Object3D();
  for (let i = 0; i < poolCount; i++) {
    const a = (i / poolCount) * Math.PI * 2;
    const r = i < 8 ? 84 : 46 + (i % 3) * 18;
    dummy.position.set(Math.cos(a) * r, -0.39, Math.sin(a) * r);
    dummy.rotation.set(-Math.PI / 2, 0, a);
    dummy.scale.set(i < 8 ? 11 : 6.5, i < 8 ? 11 : 6.5, 1);
    dummy.updateMatrix();
    pools.setMatrixAt(i, dummy.matrix);
    pools.setColorAt(i, new THREE.Color(i % 3 === 0 ? '#f0614f' : '#f2bb6b'));
  }
  pools.computeBoundingSphere();
  b.group.add(pools);

  return (f: EnvironmentFrame) => {
    const t = f.reducedMotion ? 0 : f.time;
    const fx = f.mode === 'menu' ? 0 : f.focus.x;
    const fz = f.mode === 'menu' ? 0 : f.focus.z;
    time.value = t;
    focus.value.set(fx, fz);
    emberGeo.boundingSphere!.center.set(fx, 11, fz);
    embers.visible = !f.reducedMotion;
  };
}

export function shrine(b: WorldBuilder) {
  const mobile = b.profile === 'mobile';
  b.ground('#1e2332', '#171b27', 'stone');

  // Ceremonial octagonal stone approaches & inlaid brass rings inside playable disk (flat ground markings)
  const spokes = 4;
  for (let i = 0; i < spokes; i++) {
    const angle = (i * Math.PI) / spokes;
    b.flat('#2b3246', 0, 0, 12, RADIUS * 1.92, angle, 'stone').position.y = -0.43;
    b.flat('#8d694b', 0, 0, 0.36, RADIUS * 1.88, angle).position.y = -0.39;
  }

  // Concentric inlaid sanctuary compass rings (keeps center clear and crisp for combat readability)
  const ringRadii = [28, 62, 96];
  for (const r of ringRadii) {
    const segs = mobile ? 24 : 36;
    for (let i = 0; i < segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      const len = (2 * Math.PI * r) / segs + 0.15;
      b.flat(r === 62 ? '#9a544d' : '#655a66', Math.cos(a) * r, Math.sin(a) * r, 0.42, len, -a).position.y = -0.38;
    }
  }

  // Outer perimeter landmarks grouped by true spatial 90-degree quadrant for frustum culling
  const quadrantFor = (angle: number) => {
    const norm = ((angle % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
    return Math.floor((norm / (Math.PI * 2)) * 4) % 4;
  };
  const clusters = Array.from({ length: 4 }, (_, i) => {
    const g = new THREE.Group();
    g.name = `shrine-quadrant-${i}`;
    return b.cluster(g);
  });

  // Rebuilt Crimson Torii Courtyard — Architectural Sanctuary Hierarchy (ref_torii_courtyard_v22)
  // Uses Blender 5.2 shrine-section-v22 kit when preloaded, with procedural fallback for Node tests.
  const toriiProto = pilotAssets.shrinePart(b.profile, 'Shrine_Torii');
  const haidenProto = pilotAssets.shrinePart(b.profile, 'Shrine_Haiden');
  const chozuyaProto = pilotAssets.shrinePart(b.profile, 'Shrine_Chozuya');
  const lanternProto = pilotAssets.shrinePart(b.profile, 'Shrine_Lantern');
  const mapleProto = pilotAssets.shrinePart(b.profile, 'Shrine_Maple');

  // 1. North Sanctuary Precinct (Main Axis: Sandō Stone Approach -> Curved Myōjin Torii -> Haiden Worship Hall + Chōzuya)
  if (haidenProto) {
    const haiden = b.landmark('shrine-haiden-main', 0, -(RADIUS + 42), 0);
    haiden.userData.pilotBuilding = 'shrine-section-v22';
    clusters[quadrantFor(-Math.PI / 2)].add(haiden);
    const inst = b.imported(haidenProto, haiden);
    inst.scale.setScalar(1.32);
    b.shadow(haiden, 0, 2, 22, 14);
  }
  if (chozuyaProto) {
    const chozuya = b.landmark('shrine-chozuya-east', 38, -(RADIUS + 26), -0.35);
    chozuya.userData.pilotBuilding = 'shrine-section-v22';
    clusters[quadrantFor(-Math.PI / 2)].add(chozuya);
    const inst = b.imported(chozuyaProto, chozuya);
    inst.scale.setScalar(1.25);
    b.shadow(chozuya, 0, 0, 7, 6);
  }

  // 2. Grand Vermilion Myōjin Torii Gateways framing cardinal & diagonal sandō thresholds
  const toriiCount = toriiProto ? 4 : 8;
  for (let i = 0; i < toriiCount; i++) {
    const a = toriiProto ? -Math.PI / 2 + (i * Math.PI) / 2 : (i / 8) * Math.PI * 2;
    const r = toriiProto ? (i === 0 ? RADIUS + 18 : RADIUS + 22) : RADIUS + 24;
    const g = b.landmark(`shrine-torii-${i}`, Math.cos(a) * r, Math.sin(a) * r, Math.atan2(-Math.cos(a), -Math.sin(a)));
    clusters[quadrantFor(a)].add(g);
    if (toriiProto) {
      g.userData.pilotBuilding = 'shrine-section-v22';
      const inst = b.imported(toriiProto, g);
      inst.scale.setScalar(i === 0 ? 1.24 : 1.12);
      b.shadow(g, 0, 0, 12, 4.5);
    } else {
      buildTorii(b, g, i % 2 === 0 ? 1.18 : 0.94, TORII_GLYPHS[i]);
    }
  }

  // 3. Moss-weathered Ishi-dōrō Stone Lanterns lining the sandō approaches & courtyard rim
  const lanternCount = mobile ? 8 : 14;
  for (let i = 0; i < lanternCount; i++) {
    const a = ((i + 0.5) / lanternCount) * Math.PI * 2;
    const r = RADIUS + 15.5;
    const g = b.landmark(`shrine-lantern-${i}`, Math.cos(a) * r, Math.sin(a) * r, -a);
    clusters[quadrantFor(a)].add(g);
    if (lanternProto) {
      const inst = b.imported(lanternProto, g);
      inst.scale.setScalar(1.14);
      b.shadow(g, 0, 0, 2.2, 2.2);
    } else {
      buildLantern(b, g, 1.05);
    }
  }

  // 4. Subsidiary Sanctuaries / Pagodas on diagonal terraced ridges
  for (let i = 0; i < 4; i++) {
    const a = (i + 0.5) * (Math.PI / 2);
    const r = RADIUS + 58;
    const g = b.landmark(`shrine-pagoda-${i}`, Math.cos(a) * r, Math.sin(a) * r, -a + Math.PI / 4);
    clusters[quadrantFor(a)].add(g);
    if (haidenProto && i >= 2) {
      // Flanking secondary halls framing the North/West/East terraces
      const inst = b.imported(haidenProto, g);
      inst.scale.setScalar(0.95);
      b.shadow(g, 0, 0, 16, 12);
    } else {
      buildPagoda(b, g, mobile ? 3 : 4, i % 2 === 0 ? 20 : 17);
    }
  }

  // 5. Mature Sculpted Japanese Autumn Maples & Cedar Grove framing perimeter terraces
  const groveCount = mobile ? 10 : 16;
  for (let i = 0; i < groveCount; i++) {
    const a = (i / groveCount) * Math.PI * 2 + 0.14;
    const r = RADIUS + (mapleProto && i % 2 === 0 ? 38 : 48 + (i % 3) * 14);
    const g = b.landmark(`shrine-cedar-${i}`, Math.cos(a) * r, Math.sin(a) * r, a + i * 0.7);
    clusters[quadrantFor(a)].add(g);
    if (mapleProto && i % 2 === 0) {
      const inst = b.imported(mapleProto, g);
      const s = 1.25 + (i % 2) * 0.22;
      inst.scale.setScalar(s);
      b.shadow(g, 0, 0, 6.5 * s, 6.5 * s);
    } else {
      const s = 1.6 + (i % 3) * 0.55;
      b.part(g, 'cylinder', '#27232c', 0, 5.5 * s, 0, 0.7 * s, 11 * s, 0.7 * s, 'wood');
      b.part(g, 'cone', '#1d2d35', 0, 12.5 * s, 0, 4.4 * s, 9.5 * s, 4.4 * s, 'foliage');
      b.part(g, 'cone', '#233640', 0, 17.5 * s, 0, 3.3 * s, 8.2 * s, 3.3 * s, 'foliage');
      b.shadow(g, 0, 0, 5 * s, 5 * s);
    }
  }

  // Background shrine actors (drifting spirit lanterns orbiting slowly outside the wall)
  const spiritCount = mobile ? 6 : 12;
  b.backgroundActors += spiritCount;
  const spiritRoot = new THREE.Group();
  spiritRoot.name = 'shrine-spirit-lanterns';
  const lanternMesh = new THREE.InstancedMesh(
    b.geo(new THREE.OctahedronGeometry(0.95, 0)),
    b.material(new THREE.MeshBasicMaterial({ color: '#ffcf7d' })),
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
      const a = (i / spiritCount) * Math.PI * 2 + t * 0.08 * (i % 2 ? 1 : -1);
      const r = RADIUS + 32 + (i % 3) * 9;
      const y = 10 + (i % 4) * 3.5 + (reduced ? 0 : Math.sin(t * 1.4 + i) * 1.3);
      dummy.position.set(Math.cos(a) * r, y, Math.sin(a) * r);
      dummy.rotation.set(0, a + t * 0.4, 0);
      dummy.scale.set(1, 1.45, 1);
      dummy.updateMatrix();
      lanternMesh.setMatrixAt(i, dummy.matrix);
    }
    lanternMesh.instanceMatrix.needsUpdate = true;
  };
  updateLanterns(0, true);
  b.moving(spiritRoot, f => updateLanterns(f.time, f.reducedMotion));

  shrineSky(b);
}
