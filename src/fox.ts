// Kurama sculpture with a fractured chakra core and a braided launch wake.
import * as THREE from 'three';
import { CastSnapshot, foxFlight } from './cinematic-staging';
import { foxTailGeometry, type FoxSummonModel } from './fox-model';
import { createKuramaSummon, kuramaAssets, disposeKuramaInstance, kuramaFadeMaterial } from './kurama-assets';
export { foxTailGeometry } from './fox-model';
import { Arena, NUKE_BLAST, NUKE_DURATION, RADIUS } from './simulation';
import { ultimateFrame } from './ultimate-presentation';
import type { DetailProfile } from './worlds/types';
import type { UltimateVisualFrame } from './ultimate-visual';

const smooth = (a: number, b: number, t: number) => THREE.MathUtils.smoothstep(t, a, b);

type ReadonlyVector = Readonly<{ x: number; y: number; z: number }>;
export interface FoxStaging {
  readonly active: boolean;
  readonly casterPosition: ReadonlyVector;
  readonly casterFacing: number;
  readonly summonOrigin: ReadonlyVector;
  readonly summonBounds: Readonly<{ min: ReadonlyVector; max: ReadonlyVector }>;
  readonly muzzle: ReadonlyVector;
  readonly bombCenter: ReadonlyVector;
  readonly firingDirection: ReadonlyVector;
  readonly cameraFocus: ReadonlyVector;
}

/** A separate, bounded summon/launch renderer; simulation time owns every stage. */
export class FoxCinematic {
  readonly group = new THREE.Group();
  private sculpture: FoxSummonModel;
  private beast: THREE.Group;
  private tails: THREE.InstancedMesh;
  private tailEdges: THREE.InstancedMesh;
  private orb: THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial>;
  private shell: THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial>;
  private wake: THREE.Mesh<THREE.ConeGeometry, THREE.ShaderMaterial>;
  private flames: THREE.InstancedMesh;
  private smoke: THREE.InstancedMesh;
  private fragments: THREE.InstancedMesh;
  private beastMaterials: THREE.Material[] = [];
  private rings: THREE.Mesh<THREE.TorusGeometry, THREE.MeshBasicMaterial>[] = [];
  private ribbons: THREE.LineSegments<THREE.BufferGeometry, THREE.LineBasicMaterial>;
  private embers: THREE.Points<THREE.BufferGeometry, THREE.PointsMaterial>;
  private singularityStar: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private dummy = new THREE.Object3D();
  private impact = new THREE.Vector3();
  private basePosition = new THREE.Vector3();
  private target = new THREE.Vector3();
  private look = new THREE.Vector3();
  private gameplayDirection = new THREE.Vector3();
  private returnFocus = new THREE.Vector3();
  private summonOrigin = new THREE.Vector3();
  private chargeAnchor = new THREE.Vector3();
  private flightDirection = new THREE.Vector3();
  private up = new THREE.Vector3(0, 1, 0);
  private xAxis = new THREE.Vector3(1, 0, 0);
  private zAxis = new THREE.Vector3(0, 0, 1);
  private tailTilt = new THREE.Quaternion();
  private bounds = new THREE.Box3();
  private partBounds = new THREE.Box3();
  private framingBounds = new THREE.Box3();
  private tailMatrix = new THREE.Matrix4();
  private modelMatrix = new THREE.Matrix4();
  private corner = new THREE.Vector3();
  private back = new THREE.Vector3();
  private right = new THREE.Vector3();
  private cameraUp = new THREE.Vector3();
  private localFocus = new THREE.Vector3();
  private staged = { active: false, casterPosition: new THREE.Vector3(), casterFacing: 0, summonOrigin: new THREE.Vector3(), summonBounds: { min: new THREE.Vector3(), max: new THREE.Vector3() },
    muzzle: new THREE.Vector3(), bombCenter: new THREE.Vector3(), firingDirection: new THREE.Vector3(), cameraFocus: new THREE.Vector3() };
  get staging(): FoxStaging { return this.staged; }
  private cast = new CastSnapshot();
  private disposed = false;
  private coverageSamples=0;
  constructor(scene: THREE.Scene, private profile: DetailProfile = 'desktop') {
    this.sculpture=createKuramaSummon(profile);this.beast=this.sculpture.beast;
    const glow = (color: string, opacity = .7) => new THREE.MeshBasicMaterial({color, transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true});
    this.tails = new THREE.InstancedMesh(kuramaAssets.tail(profile)??foxTailGeometry(), kuramaFadeMaterial(), 9);
    this.tailEdges = new THREE.InstancedMesh(this.tails.geometry, glow('#9b581d', .75), 9);
    this.tails.name = 'fox-nine-tails'; this.tailEdges.name = 'fox-tail-contours';
    (this.tailEdges.material as THREE.MeshBasicMaterial).side = THREE.BackSide;
    this.tailEdges.renderOrder = 1; this.tails.renderOrder = 2;
    for (const mesh of [this.tailEdges, this.tails]) {
      mesh.frustumCulled = false; mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.beast.add(mesh);
    }
    const bombVertex = `
      varying vec3 surfacePoint;
      varying vec3 viewPosition;
      varying vec3 viewNormal;
      void main() {
        surfacePoint = normalize(position);
        viewNormal = normalMatrix * normal;
        vec4 viewPoint = modelViewMatrix * vec4(position, 1.);
        viewPosition = viewPoint.xyz;
        gl_Position = projectionMatrix * viewPoint;
      }`;
    this.orb = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 18), new THREE.ShaderMaterial({
      uniforms: { time: { value: 0 }, alpha: { value: 1 }, pressure: { value: 0 } }, transparent: true, depthWrite: true,
      vertexShader: bombVertex,
      fragmentShader: `
        uniform float time;
        uniform float alpha;
        uniform float pressure;
        varying vec3 surfacePoint;
        varying vec3 viewPosition;
        varying vec3 viewNormal;
        float hash(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
        float noise3(vec3 p) {
          vec3 i = floor(p), f = fract(p);
          f = f * f * (3. - 2. * f);
          return mix(
            mix(mix(hash(i), hash(i+vec3(1,0,0)), f.x), mix(hash(i+vec3(0,1,0)), hash(i+vec3(1,1,0)), f.x), f.y),
            mix(mix(hash(i+vec3(0,0,1)), hash(i+vec3(1,0,1)), f.x), mix(hash(i+vec3(0,1,1)), hash(i+vec3(1,1,1)), f.x), f.y), f.z);
        }
        void main() {
          vec3 p = normalize(surfacePoint);
          float shift = time * .48;
          float mass = noise3(p * 3.1 + vec3(shift, -.7 * shift, .4 * shift));
          float warp = noise3(p * 6.4 + vec3(1.3 * mass, shift, -.8 * shift));
          float fold = sin(dot(p, vec3(12.4, 8.6, 6.9)) + 4.3 * mass + 2.7 * warp - time * 1.35);
          float cut = sin(dot(p, vec3(-8.2, 12.3, 9.8)) + 2.9 * warp + time * .52);
          float fracture = abs(fold * .64 + cut * .36);
          float cavity = smoothstep(.32, .64, mass + warp * .26);
          float fissure = (1. - smoothstep(.03, .12 + fwidth(fracture), fracture)) * cavity;
          float heat = (1. - smoothstep(.05, .32, fracture)) * cavity;
          float face = abs(dot(normalize(viewNormal), normalize(viewPosition)));
          float collar = pow(1. - face, 2.8);
          float chippedRim = collar * smoothstep(.20, .76, warp + .18 * cut);
          // Dense crimson-obsidian bijuudama core with blazing gold chakra fractures
          vec3 color = mix(vec3(.045, .008, .016), vec3(.28, .032, .024), mass * mass);
          color = mix(color, vec3(.92, .22, .04), heat * (.52 + .24 * pressure));
          color = mix(color, vec3(1.0, .86, .34), fissure * (.68 + .26 * pressure));
          color = mix(color, vec3(1.0, .42, .10), chippedRim * (.78 + .22 * pressure));
          gl_FragColor = vec4(color, alpha);
        }`,
    }));
    this.beast.name = 'fox-summon';
    this.orb.name = 'fox-bomb-core';
    this.shell = new THREE.Mesh(this.orb.geometry, new THREE.ShaderMaterial({
      uniforms: { time: { value: 0 }, alpha: { value: .16 } }, transparent: true, depthWrite: false,
      side: THREE.BackSide, blending: THREE.AdditiveBlending,
      vertexShader: bombVertex,
      fragmentShader: `
        uniform float time;
        uniform float alpha;
        varying vec3 surfacePoint;
        varying vec3 viewPosition;
        varying vec3 viewNormal;
        void main() {
          vec3 p = normalize(surfacePoint);
          float ridge = sin(dot(p, vec3(19.1, 13.7, 8.2)) - time * 1.6 + 1.4 * sin(p.z * 13.6));
          float braid = sin(dot(p, vec3(-12.3, 9.4, 16.8)) + time * 1.05);
          float arc = 1. - smoothstep(.10, .58, abs(ridge * .7 + braid * .3));
          float rim = pow(1. - abs(dot(normalize(viewNormal), normalize(viewPosition))), 3.1);
          vec3 ink = mix(vec3(.92, .16, .04), vec3(1.0, .86, .38), arc);
          gl_FragColor = vec4(ink, alpha * rim * (.32 + .68 * arc));
        }`,
    }));
    this.shell.name = 'fox-bomb-shell';
    this.wake = new THREE.Mesh(new THREE.ConeGeometry(1, 1, 12, 6, true), new THREE.ShaderMaterial({
      uniforms: { time: { value: 0 }, alpha: { value: 0 } }, transparent: true, depthWrite: false,
      side: THREE.DoubleSide, forceSinglePass: true,
      vertexShader: `
        varying vec2 trailUv;
        void main() {
          trailUv = uv;
          float downwind = 1. - uv.y;
          float shoulder = pow(max(0., sin(downwind * 3.141593)), .82) * (1.17 - downwind * .40);
          vec3 point = position;
          point.xz *= shoulder / max(.001, downwind);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(point, 1.);
        }`,
      fragmentShader: `
        uniform float time;
        uniform float alpha;
        varying vec2 trailUv;
        void main() {
          float downwind = 1. - trailUv.y;
          float twist = trailUv.x * 6.283185 + downwind * 4.3;
          float ripples = sin(twist * 5. - downwind * 9. - time * 14.);
          float filaments = sin(twist * 9. + downwind * 10. - time * 19.);
          float ribbon = smoothstep(.02, .65, ripples * .67 + .33 * filaments);
          float envelope = smoothstep(.12, .27, downwind) * (1. - smoothstep(.53, 1., downwind));
          vec3 color = mix(vec3(.65, .08, .02), vec3(1.0, .82, .28), ribbon);
          gl_FragColor = vec4(color, alpha * envelope * (.28 + .72 * ribbon));
        }`,
    }));
    this.wake.name = 'fox-chakra-wake';
    this.flames = new THREE.InstancedMesh(new THREE.ConeGeometry(1, 2, 5), glow('#ffffff', .66), 16);
    this.flames.frustumCulled=false;this.flames.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    for (let i=0;i<16;i++) this.flames.setColorAt(i,new THREE.Color(['#ffdf78','#ff621c','#b81808','#ffa032'][i%4]));
    this.smoke = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1,0),glow('#2b181f',.48),30);
    this.fragments = new THREE.InstancedMesh(new THREE.TetrahedronGeometry(1),glow('#ff7b28',.78),30);
    for (const mesh of [this.smoke,this.fragments]) { mesh.frustumCulled=false; mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); }
    for (let i = 0; i < 3; i++) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(1, .028, 5, 56), glow(i === 1 ? '#b81e0a' : '#ffbd4a'));
      ring.rotation.x = -Math.PI / 2; this.rings.push(ring); this.group.add(ring);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(48 * 6), 3));
    this.ribbons = new THREE.LineSegments(geometry, new THREE.LineBasicMaterial({color: '#ffaa38', transparent: true, opacity: .78}));
    this.ribbons.frustumCulled = false;
    const points = new THREE.BufferGeometry();
    points.setAttribute('position', new THREE.BufferAttribute(new Float32Array(96 * 3), 3));
    this.embers = new THREE.Points(points, new THREE.PointsMaterial({color:'#ffd064', size:.55, transparent:true, depthWrite:false}));
    this.embers.frustumCulled = false;
    // 04a Panel 3: Razor-sharp 4-point white-gold Dead Silence Singularity Star (3.15s-3.35s)
    this.singularityStar = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        uniforms: { time: { value: 0 }, alpha: { value: 0 } },
        vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
        fragmentShader: `uniform float time; uniform float alpha; varying vec2 vUv;
          void main(){
            vec2 p = vUv * 2.0 - 1.0;
            float ax = exp(-abs(p.y) * 26.0) * (1.0 - smoothstep(0.0, 0.98, abs(p.x)));
            float ay = exp(-abs(p.x) * 26.0) * (1.0 - smoothstep(0.0, 0.98, abs(p.y)));
            float core = exp(-dot(p, p) * 22.0);
            float star = clamp(core * 1.4 + ax + ay, 0.0, 1.0);
            vec3 col = mix(vec3(1.0, 0.72, 0.24), vec3(1.0, 0.99, 0.92), clamp(core + star * 0.4, 0.0, 1.0));
            float a = star * alpha * (0.92 + 0.08 * sin(time * 30.0));
            if (a < 0.01) discard;
            gl_FragColor = vec4(col * 1.6, a);
          }`,
      }),
    );
    this.singularityStar.name = 'fox-singularity-star';
    this.singularityStar.visible = false;
    this.singularityStar.renderOrder = 8;
    this.group.add(this.beast, this.orb, this.shell, this.wake, this.ribbons, this.embers, this.flames, this.smoke, this.fragments, this.singularityStar);
    this.beast.traverse(o=>{if(o instanceof THREE.Mesh)this.beastMaterials.push(o.material as THREE.Material);});
    this.group.name = 'fox-cinematic'; this.group.visible = false; scene.add(this.group);
  }
  setMultisampleFade(samples:number){
    this.coverageSamples=samples;
    for(const m of this.beastMaterials)if(m instanceof THREE.MeshToonMaterial){m.alphaHash=samples<=0;m.alphaToCoverage=samples>0;m.transparent=false;m.needsUpdate=true;}
  }
  setProfile(profile: DetailProfile) {
    if(this.disposed||profile===this.profile)return;
    this.profile=profile;
    const promote=()=>{if(!this.disposed&&this.profile===profile)this.swapSculpt(profile);};
    if(kuramaAssets.stats(profile))promote();else void kuramaAssets.preload(profile).then(promote);
  }
  private swapSculpt(profile:DetailProfile){
    const old=this.sculpture,next=createKuramaSummon(profile);
    next.beast.position.copy(old.beast.position);next.beast.rotation.copy(old.beast.rotation);next.beast.scale.copy(old.beast.scale);
    next.head.rotation.copy(old.head.rotation);next.leftPaw.rotation.copy(old.leftPaw.rotation);next.rightPaw.rotation.copy(old.rightPaw.rotation);
    for(let i=0;i<next.meshes.length;i++)(next.meshes[i].material as THREE.Material).opacity=(old.meshes[i].material as THREE.Material).opacity;
    const geometry=kuramaAssets.tail(profile)??foxTailGeometry(),previous=this.tails.geometry;
    this.tails.geometry=geometry;this.tailEdges.geometry=geometry;if(!previous.userData.sharedKurama&&previous!==geometry)previous.dispose();
    next.beast.add(this.tails,this.tailEdges);disposeKuramaInstance(old);
    this.sculpture=next;this.beast=next.beast;this.group.add(this.beast);
    this.beastMaterials=next.meshes.map(mesh=>mesh.material as THREE.Material).concat(this.tails.material as THREE.Material,this.tailEdges.material as THREE.Material);
    this.setMultisampleFade(this.coverageSamples);
  }
  clear() {

    this.group.visible = false; this.staged.active = false; this.cast.clear();
    this.staged.casterPosition.set(0,0,0); this.staged.summonOrigin.set(0,0,0); this.staged.casterFacing = 0;
    this.beast.rotation.set(0,0,0); this.sculpture.head.rotation.set(0,0,0);
    this.sculpture.leftPaw.rotation.set(0,0,0); this.sculpture.rightPaw.rotation.set(0,0,0);
    this.orb.visible = this.shell.visible = this.wake.visible = this.singularityStar.visible = false;
    this.flames.count = this.smoke.count = this.fragments.count = 0;
    this.flames.visible = this.smoke.visible = this.fragments.visible = this.ribbons.visible = this.embers.visible = false;
    for (const ring of this.rings) ring.visible = false;
    this.beast.position.set(0,0,0); this.beast.scale.setScalar(1); this.group.position.set(0,0,0); this.group.rotation.set(0,0,0);
    for (const material of this.beastMaterials) material.opacity = 0;
    this.orb.material.uniforms.time.value = this.shell.material.uniforms.time.value = 0;
    this.orb.material.uniforms.alpha.value = this.shell.material.uniforms.alpha.value = 0;
    this.orb.material.uniforms.pressure.value = 0;
    this.wake.material.uniforms.time.value = this.wake.material.uniforms.alpha.value = 0;
    this.singularityStar.material.uniforms.time.value = this.singularityStar.material.uniforms.alpha.value = 0;
    this.staged.muzzle.set(0,0,0); this.staged.bombCenter.set(0,0,0); this.staged.firingDirection.set(0,0,0);
    this.staged.cameraFocus.set(0,0,0); this.staged.summonBounds.min.set(0,0,0); this.staged.summonBounds.max.set(0,0,0);
  }
  prewarm(renderer: THREE.WebGLRenderer, camera: THREE.Camera, scene?: THREE.Scene) {
    if (this.disposed) return;
    const prev = this.group.visible;
    const saved = this.group.children.map((c) => ({ o: c, v: c.visible }));
    this.group.visible = true;
    for (const c of this.group.children) c.visible = true;
    try { void renderer.compileAsync(this.group, camera, scene).catch(() => {}); } catch {}
    this.group.visible = prev;
    for (const s of saved) s.o.visible = s.v;
  }
  update(arena: Arena | undefined, camera: THREE.PerspectiveCamera, menu: boolean, reduced = false, cinematicCamera = true, visual?: Readonly<UltimateVisualFrame>) {
    const shot = !menu && arena?.player.alive && arena.state !== 'over' && arena.cinematic;
    this.group.visible = !this.disposed && !!shot && shot.kind === 'fox';
    if (!this.group.visible || !shot || !arena) { this.clear(); return; }
    const t = shot.time, b = Math.max(0, t - NUKE_BLAST);
    this.cast.capture(arena);
    const facing = this.cast.angle;
    const rearClearance = reduced || !cinematicCamera ? 50 : 30;
    this.summonOrigin.set(this.cast.position.x-Math.cos(facing)*rearClearance,0,this.cast.position.z-Math.sin(facing)*rearClearance);
    this.staged.casterPosition.copy(this.cast.position); this.staged.casterFacing = facing;
    this.staged.summonOrigin.copy(this.summonOrigin);
    const manifest = smooth(0, .9, t), charge = smooth(.9, 2.5, t), launch = smooth(2.5, 3.4, t);
    const fade = 1 - smooth(4.3, NUKE_DURATION, t), frame = ultimateFrame('fox', t, reduced);
    this.group.position.set(this.cast.position.x, 0, this.cast.position.z); this.group.rotation.y = Math.PI / 2 - facing;
    this.group.updateMatrixWorld(true);
    this.impact.set(shot.impact.x, .2, shot.impact.z); this.group.worldToLocal(this.impact);
    this.beast.position.copy(this.summonOrigin); this.group.worldToLocal(this.beast.position);
    this.beast.position.y = .45 - (reduced ? 0 : 4 * (1 - manifest));
    this.beast.scale.setScalar((reduced ? 1 : .84 + manifest * .16) * 1.8);
    const tension = smooth(.65,2.4,t)*(1-smooth(3.4,4.3,t));
    this.beast.rotation.x = reduced ? .025 : .025+tension*.025;
    this.sculpture.head.rotation.x = reduced ? .06 : .06+tension*.13;
    this.sculpture.leftPaw.rotation.x = reduced ? -.12 : -.12-tension*.22;
    this.sculpture.rightPaw.rotation.x = reduced ? -.12 : -.12-tension*.25;
    this.sculpture.leftPaw.rotation.z = reduced ? -.04 : -.04-tension*.055;
    this.sculpture.rightPaw.rotation.z = reduced ? .04 : .04+tension*.055;
    for(const material of this.beastMaterials)material.opacity=manifest*fade;
    this.tailTilt.setFromAxisAngle(this.xAxis, -Math.PI / 2 - .20);
    for (let i = 0; i < 9; i++) {
      const rank=i-4, recoil=Math.max(0,t-2.5-i*.035), sweep=Math.sin(Math.min(1,recoil/.6)*Math.PI), flex=reduced?0:Math.sin(t*1.4+i*.73)*.065*tension+sweep*(i%2?-.27:.25)*(1-Math.min(1,b/1.1));
      this.dummy.position.set(rank*.34,7.2+Math.abs(rank)*.1,-2.3-(i%2)*.35);
      this.dummy.quaternion.setFromAxisAngle(this.zAxis,-rank*.253+flex).multiply(this.tailTilt);
      this.dummy.rotateY(rank*.052+(reduced?0:Math.sin(t*1.8+i*.63)*.07*tension+sweep*.14));
      this.dummy.scale.set(5.0+Math.abs(rank)*.10,5.1-(i%3)*.23,8.6-Math.abs(rank)*.35+(i%2)*.28);
      this.dummy.updateMatrix(); this.tails.setMatrixAt(i, this.dummy.matrix);
      this.dummy.scale.multiplyScalar(1.018); this.dummy.updateMatrix(); this.tailEdges.setMatrixAt(i, this.dummy.matrix);
    }
    this.tails.instanceMatrix.needsUpdate = this.tailEdges.instanceMatrix.needsUpdate = true;
    this.group.updateMatrixWorld(true);
    this.sculpture.muzzle.getWorldPosition(this.staged.muzzle);
    this.sculpture.muzzle.getWorldDirection(this.staged.firingDirection);
    this.updateSummonBounds(); this.staged.active = true;
    const radius = (.6 + charge * 3.5) * 2.8;
    this.chargeAnchor.copy(this.staged.muzzle).addScaledVector(this.staged.firingDirection, radius + 2.8);
    this.group.worldToLocal(this.chargeAnchor);
    const chargeX = this.chargeAnchor.x, chargeY = this.chargeAnchor.y, chargeZ = this.chargeAnchor.z;
    this.orb.visible = t >= .65 && t < NUKE_BLAST;
    foxFlight(this.orb.position,this.flightDirection,this.chargeAnchor,this.impact,launch,radius);
    this.orb.position.y = Math.max(radius + .28, this.orb.position.y);
    // Tighten the corona at the pressure beat without changing the sphere's path or radius.
    // Tighten into a pinpoint Dead Silence Singularity at 3.15s-3.35s (04a Panel 3!) before impact frames!
    const silenceHold = !reduced && t >= 3.12 && t < 3.42;
    const compression = reduced ? 0 : smooth(3.05, 3.22, t);
    const pinScale = silenceHold ? Math.max(0.18, 1.0 - smooth(3.12, 3.24, t) * 0.82) : 1.0;
    this.orb.scale.setScalar(radius * pinScale);
    this.staged.bombCenter.copy(this.orb.position); this.group.localToWorld(this.staged.bombCenter);
    this.singularityStar.visible = silenceHold;
    if (silenceHold) {
      this.singularityStar.position.copy(this.orb.position);
      this.singularityStar.quaternion.copy(camera.quaternion);
      const starPulse = smooth(3.12, 3.18, t) * (1.0 - smooth(3.35, 3.42, t));
      this.singularityStar.scale.setScalar(radius * (2.6 + starPulse * 1.4));
      this.singularityStar.material.uniforms.time.value = t;
      this.singularityStar.material.uniforms.alpha.value = starPulse;
    } else {
      this.singularityStar.material.uniforms.alpha.value = 0;
    }
    this.shell.visible = this.orb.visible || (b < 1.8 && shot.detonated);
    if (this.orb.visible) {
      this.shell.position.copy(this.orb.position);
      this.shell.scale.setScalar(radius * (1.065 - compression * .032));
      this.shell.material.uniforms.alpha.value = (.18 + charge * .30 + compression * .16) * smooth(.65, .92, t);
    } else if (this.shell.visible) {
      const dome = reduced ? 25 : 10 + b * 40;
      this.shell.position.set(this.impact.x, 2.5, this.impact.z);
      this.shell.scale.set(dome, dome * .46, dome);
      this.shell.material.uniforms.alpha.value = (reduced ? .035 : .035+.15*(1-smooth(.04,.24,b))) * (1 - smooth(.1, 1.8, b));
    }
    this.orb.material.uniforms.time.value = reduced ? 0 : t;
    this.orb.material.uniforms.alpha.value = THREE.MathUtils.clamp((t-.65) / .3, 0, 1);
    this.orb.material.uniforms.pressure.value = reduced ? .25 : smooth(1.5, 2.5, t) + compression * .30;

    this.shell.material.uniforms.time.value = reduced ? 0 : t;
    this.wake.visible = !reduced && t >= 2.5 && t < 3.4;
    const wakeLength = 4 + launch * 38;
    this.wake.position.copy(this.orb.position).addScaledVector(this.flightDirection, -wakeLength * .5);
    this.wake.quaternion.setFromUnitVectors(this.up, this.flightDirection);
    this.wake.scale.set(radius * .83, wakeLength, radius * .83);
    this.wake.material.uniforms.time.value = reduced ? 0 : t;
    this.wake.material.uniforms.alpha.value = reduced ? 0 : smooth(2.50, 2.78, t) * .72;
    this.flames.count = !visual?.managed && shot.detonated && b < 1.75 ? (reduced ? 4 : this.profile === 'mobile' ? 6 : 12) : 0;
    for(let i=0;i<this.flames.count;i++) {
      const layer=i%3,age=Math.max(0,b-layer*.07),a=i*2.39996+layer*.21;
      const r=reduced?12:5+Math.min(1,age/1.35)*(79+layer*8);
      this.dummy.position.set(this.impact.x+Math.cos(a)*r,1.8+Math.min(10,age*(7+layer*2)),this.impact.z+Math.sin(a)*r);
      this.dummy.rotation.set(Math.sin(a)*.65,a,-Math.cos(a)*.65);
      this.dummy.scale.set(reduced?2:3+layer*.8,(reduced?2:7+layer*2)*Math.max(.001,1-age/1.75),reduced?2:2.8);
      this.dummy.updateMatrix();this.flames.setMatrixAt(i,this.dummy.matrix);
    }
    this.flames.instanceMatrix.needsUpdate=true;
    this.flames.visible=this.flames.count>0;
    this.smoke.count = !visual?.managed && shot.detonated && b < 2.1 ? reduced ? 6 : this.profile === 'mobile' ? 14 : 30 : 0;
    for(let i=0;i<this.smoke.count;i++) {
      const layer=i%3, delay=(i%6)*.045+layer*.06, age=Math.max(0,b-delay);
      const growth=Math.min(1,age/(.28+layer*.12));
      const linger=Math.min(1,Math.max(0,(2.1-delay-age)/.7));
      const a=i*2.39996, r=(5+layer*6)+growth*(18+layer*13);
      this.dummy.position.set(this.impact.x+Math.cos(a)*r,3+layer*5+growth*(8+layer*2),this.impact.z+Math.sin(a)*r);
      this.dummy.rotation.set(i*.31,a,age*.21);
      this.dummy.scale.set((4+layer*1.5)*growth*linger,(3+layer*2)*growth*linger,(5+layer*2)*growth*linger);
      this.dummy.updateMatrix();this.smoke.setMatrixAt(i,this.dummy.matrix);
    }
    this.smoke.instanceMatrix.needsUpdate=true;
    this.smoke.visible=this.smoke.count>0;
    (this.smoke.material as THREE.MeshBasicMaterial).opacity=fade*(reduced?.3:.48);
    this.fragments.count=!visual?.managed && shot.detonated && b<1.9 ? reduced ? 0 : this.profile==='mobile' ? 14 : 30 : 0;
    for(let i=0;i<this.fragments.count;i++) {
      const a=i*2.39996, speed=15+i%7*3, r=3+b*speed;
      this.dummy.position.set(this.impact.x+Math.cos(a)*r,Math.max(.4,2+b*(12+i%5*3)-b*b*11),this.impact.z+Math.sin(a)*r);
      this.dummy.rotation.set(b*2+i,b*1.4,i*.3);
      this.dummy.scale.setScalar((.55+i%4*.22)*Math.max(.001,1-b/1.9));
      this.dummy.updateMatrix();this.fragments.setMatrixAt(i,this.dummy.matrix);
    }
    this.fragments.instanceMatrix.needsUpdate=true;
    this.fragments.visible=this.fragments.count>0;
    for (let i = 0; i < 3; i++) {
      const ring = this.rings[i];
      const age=Math.max(0,b-i*.09);
      ring.visible = b > 0 ? shot.detonated && age<1.9 && (this.profile !== 'mobile' || i < 2) : i === 0;
      ring.position.set(b > 0 ? this.impact.x : this.beast.position.x, .15 + i * .17, b > 0 ? this.impact.z : this.beast.position.z);
      const size = b > 0 ? (reduced ? 17 + i * 6 : Math.min(135,5+age*(112-i*16))) : 10 + manifest * 8;
      ring.scale.set(size, size, b > 0 ? 3 + Math.max(0, 1-b) * 14 : 1);
      ring.material.opacity = b > 0 ? Math.min(1,age/.12)*Math.max(0, 1-age/1.9) * .77 : manifest * .45;
    }
    const lines = this.ribbons.geometry.attributes.position as THREE.BufferAttribute;
    const tailAftermath=!visual?.managed && shot.detonated && b < 1.45;
    const lineCount = reduced || (visual?.managed&&shot.detonated) ? 0 : tailAftermath ? this.profile === 'mobile' ? 18 : 36 : this.profile === 'mobile' ? 24 : 48;
    this.ribbons.geometry.setDrawRange(0, lineCount * 2);
    const gathering = t > .9 && t < 2.5;
    this.ribbons.material.color.setHex(shot.detonated ? 0xff7e24 : 0xffaa38);
    this.embers.material.color.setHex(shot.detonated ? 0xff8c24 : gathering ? 0xffcf58 : 0xffdf96);
    this.ribbons.visible = !reduced && ((t > .9 && t < 2.5) || tailAftermath);
    for (let i=0;i<lineCount;i++) {
      if (tailAftermath) {
        const tail=Math.floor(i/4),segment=i%4,a=tail*Math.PI*2/9+b*.12;
        for(let j=0;j<2;j++) {
          const s=(segment+j)/4,r=8+b*42+s*(11+b*26),twist=Math.sin(s*Math.PI)*(.18+tail*.015);
          lines.setXYZ(i*2+j,this.impact.x+Math.cos(a+twist)*r,3+s*(9+b*5),this.impact.z+Math.sin(a+twist)*r);
        }
      } else {
        const lane = Math.floor(i / 6), segment = i % 6;
        const orbit = lane * 2.39996;
        const feed = ((lane * .22 - t * .72) % 1 + 1) % 1;
        for (let j = 0; j < 2; j++) {
          const sweep = (segment + j) / 6;
          const angle = orbit + sweep * 1.36 + feed * .96;
          const reach = radius + 1.1 + feed * (4 + radius * .36) + (1 - sweep) * 3.4;
          lines.setXYZ(i * 2 + j, chargeX + Math.cos(angle) * reach,
            chargeY + Math.sin(angle) * reach * .76, chargeZ + Math.sin(orbit) * reach * .37 - 1.4 * sweep);
        }
      }
    }
    lines.needsUpdate=true;
    const particles=this.embers.geometry.attributes.position as THREE.BufferAttribute;
    const count=visual?.managed&&shot.detonated?0:reduced?8:this.profile==='mobile'?40:96;
    this.embers.visible = true;
    this.embers.geometry.setDrawRange(0,count); this.embers.material.opacity=manifest*fade*.75;
    for(let i=0;i<count;i++) {
      const a=i*2.39996, drift=reduced?0:t;
      const r=b>0?4+b*(17+i%16):6+i%14;
      if(t>.9&&t<2.5){
        const flow=reduced?.4:((i*.173-t*.65)%1+1)%1, distance=radius+1+flow*(5+radius*.32);
        particles.setXYZ(i,chargeX+Math.cos(a)*distance,chargeY+Math.sin(a)*distance*.72,chargeZ+Math.sin(i*.91)*distance*.38);
        continue;
      }
      particles.setXYZ(i,(b>0?this.impact.x:this.beast.position.x)+Math.cos(a)*r,
        b>0?2+((i*.83+drift*4)%25):(i*.83+drift*3)%18,
        (b>0?this.impact.z:this.beast.position.z)+Math.sin(a)*r);
    }
    particles.needsUpdate=true;
    if(visual?.managed && shot.detonated){
      this.shell.visible=false;this.flames.visible=false;this.smoke.visible=false;this.fragments.visible=false;
      this.ribbons.visible=false;this.embers.visible=false;for(const ring of this.rings)ring.visible=false;
    }
    this.stageCamera(camera,t,radius);
    if (frame.cameraWeight>0 && cinematicCamera) {
      this.basePosition.copy(camera.position);
      camera.getWorldDirection(this.gameplayDirection);
      this.returnFocus.copy(this.basePosition).addScaledVector(this.gameplayDirection,-this.basePosition.y / Math.min(-.001,this.gameplayDirection.y));
      if (shot.detonated && t>=NUKE_BLAST && b < .11 && !reduced) this.target.y += (1-b/.11)*1.0;
      camera.position.lerpVectors(this.basePosition,this.target,frame.cameraWeight);
      this.returnFocus.lerp(this.look,frame.cameraWeight);
      camera.lookAt(this.returnFocus);
    }
  }
  private updateSummonBounds() {
    this.bounds.makeEmpty();
    for (const mesh of this.sculpture.meshes) {
      this.partBounds.copy(mesh.geometry.boundingBox!).applyMatrix4(mesh.matrixWorld); this.bounds.union(this.partBounds);
    }
    for (let i=0;i<9;i++) {
      this.tailEdges.getMatrixAt(i,this.tailMatrix); this.modelMatrix.multiplyMatrices(this.beast.matrixWorld,this.tailMatrix);
      this.partBounds.copy(this.tails.geometry.boundingBox!).applyMatrix4(this.modelMatrix); this.bounds.union(this.partBounds);
    }
    this.staged.summonBounds.min.copy(this.bounds.min); this.staged.summonBounds.max.copy(this.bounds.max);
  }
  private stageCamera(camera: THREE.PerspectiveCamera,t:number,radius:number) {
    const chargeView=smooth(.6,1.55,t), launchView=smooth(2.5,3.4,t), aftermath=smooth(3.4,4.1,t);
    this.framingBounds.copy(this.bounds);
    // Retain the small unrevealed core and the captured blast volume in the fit;
    // adding/removing an invisible orb at .65 or 3.4 would cause a camera cut.
    this.corner.copy(this.staged.bombCenter).addScalar(radius*1.09); this.framingBounds.expandByPoint(this.corner);
    this.corner.copy(this.staged.bombCenter).addScalar(-radius*1.09); this.framingBounds.expandByPoint(this.corner);
    this.framingBounds.getCenter(this.look);
    // Move the look direction through three connected compositions, never hard cuts.
    this.localFocus.set(this.impact.x,16,this.impact.z); this.group.localToWorld(this.localFocus);
    this.look.lerp(this.localFocus,aftermath*.72);
    this.staged.cameraFocus.copy(this.look);
    const azimuth=THREE.MathUtils.lerp(.47,1.05,chargeView)+launchView*.15;
    this.back.set(Math.sin(azimuth),.22+launchView*.10+aftermath*.12,Math.cos(azimuth)).normalize();
    this.back.transformDirection(this.group.matrixWorld);
    this.right.crossVectors(this.up,this.back).normalize(); this.cameraUp.crossVectors(this.back,this.right).normalize();
    const tanY=Math.tan(THREE.MathUtils.degToRad(camera.fov*.5)),tanX=tanY*camera.aspect;
    let distance=45;
    for (let i=0;i<8;i++) {
      this.corner.set(i&1?this.framingBounds.max.x:this.framingBounds.min.x,i&2?this.framingBounds.max.y:this.framingBounds.min.y,i&4?this.framingBounds.max.z:this.framingBounds.min.z).sub(this.look);
      const depth=this.corner.dot(this.back);
      distance=Math.max(distance,depth+Math.abs(this.corner.dot(this.right))/(tanX*.84),depth+Math.abs(this.corner.dot(this.cameraUp))/(tanY*.76));
    }
    distance+=aftermath*34;
    this.target.copy(this.look).addScaledVector(this.back,distance);
    this.target.y=Math.max(30,this.target.y);
    // Only raise the eye when the path leaves the tall-scenery-free arena.
    const sceneryClearance = smooth(RADIUS-24,RADIUS-8,Math.hypot(this.target.x,this.target.z));
    this.target.y = THREE.MathUtils.lerp(this.target.y,Math.max(64,this.target.y),sceneryClearance);
  }
  dispose() {
    if(this.disposed)return; this.disposed=true; this.clear();

    const geometries=new Set<THREE.BufferGeometry>(),materials=new Set<THREE.Material>();
    this.group.traverse(o=>{if(o instanceof THREE.Mesh || o instanceof THREE.Points || o instanceof THREE.LineSegments){
      if(!o.geometry.userData.sharedKurama)geometries.add(o.geometry); const list=Array.isArray(o.material)?o.material:[o.material];list.forEach(m=>materials.add(m));
      if(o instanceof THREE.InstancedMesh)o.dispose();
    }});
    geometries.forEach(g=>g.dispose());materials.forEach(m=>m.dispose());this.group.removeFromParent();
  }
}
