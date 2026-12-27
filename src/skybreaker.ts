import * as THREE from 'three';
import { CastSnapshot, CinematicCamera, CinematicFit, evaluateUltimateCameraBeat } from './cinematic-staging';
import type { RenderAnchor } from './vfx-anchors';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { Arena, NUKE_BLAST, NUKE_DURATION } from './simulation';
import { ultimateFrame } from './ultimate-presentation';
import { impactStarGeometry } from './vfx-geometry';
import type { DetailProfile } from './worlds/types';
import type { UltimateVisualFrame } from './ultimate-visual';
import {pomuUltimateAssets} from './living-assets';
import {HAKI} from './haki-palette';

export function gear5Expression(time:number,reduced=false){
  if(reduced)return {x:1,y:1,bounce:0,eyePop:0};
  const summon=1-smooth(.1,.9,time),balloon=smooth(.9,1.8,time)*(1-smooth(2.2,2.5,time));
  const flatten=smooth(4.3,4.55,time)*(1-smooth(4.65,5.45,time));
  return {x:1+balloon*.32+flatten*.43-summon*.08,y:1-balloon*.13-flatten*.37+summon*.14,
    bounce:Math.sin(time*15)*summon*.28+Math.sin((time-4.3)*17)*flatten*.10,
    eyePop:smooth(1.3,1.42,time)*(1-smooth(1.52,1.68,time))};
}

const smooth = (a: number, b: number, t: number) => THREE.MathUtils.smoothstep(t, a, b);

function giantFistGeometry() {
  const parts: THREE.BufferGeometry[] = [];
  const rounded = (x:number,y:number,z:number,w:number,h:number,d:number,r:number) => {
    const geometry = new RoundedBoxGeometry(w,h,d,3,r);
    geometry.translate(x,y,z);parts.push(geometry);
  };
  rounded(0,0,0,.96,.78,1.08,.16);
  rounded(0,-.04,-.58,.72,.62,.3,.1);
  for(let i=0;i<4;i++)rounded((i-1.5)*.235,.13,.64,.235,.47,.34,.095);
  rounded(.58,-.08,.14,.34,.48,.5,.14);
  const merged=mergeGeometries(parts,false);
  parts.forEach(part=>part.dispose());
  if(!merged)throw new Error('Could not build Skybreaker fist');
  merged.computeVertexNormals();merged.computeBoundingSphere();
  return merged;
}

/** Curved pressure blades hug the knuckles and peel back along the wrist. */
function punchPressureGeometry() {
  const geometry = new THREE.BufferGeometry();
  const positions: number[] = [], uvs: number[] = [], accents: number[] = [], indices: number[] = [];
  const lanes = [
    { angle: -.55, sweep: 1.82, width: .18, length: 1.63, accent: 1 },
    { angle: 2.62, sweep: 1.44, width: .17, length: 1.58, accent: .85 },
    { angle: .34, sweep: .91, width: .085, length: 1.75, accent: .35 },
    { angle: 3.45, sweep: .97, width: .095, length: 1.68, accent: .45 },
    { angle: 1.55, sweep: .65, width: .07, length: 1.15, accent: .15 },
  ];
  const segments = 16;
  for (const lane of lanes) {
    const base = positions.length / 3;
    for (let i = 0; i <= segments; i++) {
      const q = i / segments;
      const taper = .03 + .97 * Math.sin(q * Math.PI) ** .62;
      const angle = lane.angle + lane.sweep * q;
      const radius = .94 + q * .31;
      for (const edge of [0, 1]) {
        const a = angle + (edge - .5) * lane.width * taper * 2;
        positions.push(Math.cos(a) * radius, Math.sin(a) * radius * .65,
          .69 - lane.length * q + (edge - .5) * lane.width * taper);
        uvs.push(q, edge);
        accents.push(lane.accent);
      }
      if (i === 0) continue;
      const a = base + (i - 1) * 2, b = a + 2;
      indices.push(a, a + 1, b, a + 1, b + 1, b);
    }
  }
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setAttribute('accent', new THREE.Float32BufferAttribute(accents, 1));
  geometry.setIndex(indices);
  return geometry;
}

function hakiSurface() {
  return new THREE.ShaderMaterial({
    vertexColors: true,
    uniforms: { force: { value: 0 } },
    vertexShader: `
      varying vec3 handNormal, pigment;
      varying float knuckle;
      void main() {
        handNormal = normalMatrix * normal;
        pigment = color.rgb;
        knuckle = position.z;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
      }
    `,
    fragmentShader: `
      varying vec3 handNormal, pigment;
      varying float knuckle;
      uniform float force;
      void main() {
        vec3 normal = normalize(handNormal);
        // Glossy metallic obsidian-black Armament Haki in true linear space (zero muddy matte-brown gamma lift!)
        float light = dot(normal, normalize(vec3(-.38, .54, .75)));
        float celBand = .24 * smoothstep(.04, .12, light) + .76 * smoothstep(.52, .62, light);
        float specSharp = pow(max(0., dot(normal, normalize(vec3(-.26, .66, .70)))), 36.0);
        float specAniso = pow(max(0., dot(normal, normalize(vec3(.22, .42, .88)))), 18.0);
        float iron = dot(pigment, vec3(.21, .72, .07));

        vec3 jetBlack = vec3(.003, .002, .006);
        vec3 obsidianSheen = vec3(.028, .022, .042);
        vec3 obsidian = mix(jetBlack, obsidianSheen, celBand) * (.78 + .32 * iron);
        // Razor-sharp silver-crimson metallic highlight across knuckles & fingers
        vec3 metallicSpec = mix(vec3(.92, .72, .82), vec3(1.0, .28, .40), force * .65);
        obsidian += metallicSpec * (specSharp * 1.35 + specAniso * .28);

        // Intense Conqueror's Haki crimson-black Fresnel rim concentrated on striking knuckles
        float edge = pow(1. - max(0., normal.z), 2.5);
        float front = smoothstep(-.30, .60, knuckle);
        float crimsonRim = smoothstep(.18, .72, edge) * (.45 + .55 * front);
        vec3 hakiGlow = mix(vec3(.88, .03, .10), vec3(1.25, .14, .22), force * front);
        vec3 color = obsidian + hakiGlow * crimsonRim * (.72 + force * .85);
        gl_FragColor = vec4(color, 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
}

/** Pomu's one-shot cartoon slam. Every object is cached and all motion follows cinematic time. */
export class SkybreakerCinematic {
  readonly group = new THREE.Group();
  private fist: THREE.Group;
  private fallbackFist:THREE.Mesh;
  private ink: THREE.Mesh;
  private cuff: THREE.Mesh;
  private arm: THREE.Mesh;
  private shadow: THREE.Mesh;
  private dent: THREE.Mesh;
  private rings: THREE.Mesh[] = [];
  private smoke: THREE.InstancedMesh;
  private stars: THREE.InstancedMesh;
  private dummy = new THREE.Object3D();
  private targetPosition = new THREE.Vector3();
  private cameraFocus = new THREE.Vector3();
  private cameraBounds = new THREE.Box3();
  private corner = new THREE.Vector3();
  private fit = new CinematicFit();
  private cameraBlend = new CinematicCamera();
  private cast = new CastSnapshot();
  private creases: THREE.LineSegments;
  private curls: THREE.InstancedMesh;
  private pressure: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private handMaterial = hakiSurface();
  private seamMaterial = new THREE.MeshBasicMaterial({ color: '#14060d' });
  private lightning:THREE.LineSegments;
  private sculpted=false;
  private wrist=new THREE.Vector3();
  private wristAnchor=new THREE.Vector3(0,-.015,-.82);
  private contactAnchor=new THREE.Vector3(0,.12,.81);
  private localFistBounds=new THREE.Box3();
  private contact=new THREE.Vector3();
  private direction=new THREE.Vector3();
  private right=new THREE.Vector3();
  private up=new THREE.Vector3();
  private poseMatrix=new THREE.Matrix4();
  private roll=new THREE.Quaternion();
  private strikeAxis=new THREE.Vector3(0,0,1);
  private path=[new THREE.Vector3(),new THREE.Vector3(),new THREE.Vector3(),new THREE.Vector3()];
  private armUniforms={armStart:{value:new THREE.Vector3()},armEnd:{value:new THREE.Vector3()},armControlA:{value:new THREE.Vector3()},armControlB:{value:new THREE.Vector3()},armRadius:{value:1}};
  private boltUniforms={boltTime:{value:0},boltStrength:{value:0}};
  private staged = {active:false,casterPosition:new THREE.Vector3(),fistCenter:new THREE.Vector3(),impact:new THREE.Vector3(),fistBounds:new THREE.Box3(),knuckleContact:new THREE.Vector3(),wristPosition:new THREE.Vector3(),strikeDirection:new THREE.Vector3(),armEndTangent:new THREE.Vector3(),expression:gear5Expression(0)};
  get staging() {return this.staged as Readonly<typeof this.staged>;}
  private fistGeometry: THREE.BufferGeometry;
  private disposed = false;
  constructor(scene: THREE.Scene, private profile: DetailProfile = 'desktop') {
    const mat = (color: string, opacity = 1) => new THREE.MeshBasicMaterial({color, transparent: opacity < 1, opacity, depthWrite: opacity === 1, side: THREE.DoubleSide, forceSinglePass:true});
    this.fistGeometry = giantFistGeometry();
    const fallbackColor = new Float32Array(this.fistGeometry.getAttribute('position').count * 3).fill(.11);
    this.fistGeometry.setAttribute('color', new THREE.BufferAttribute(fallbackColor, 3));
    this.fist = new THREE.Group();
    this.fallbackFist = new THREE.Mesh(this.fistGeometry, this.handMaterial);
    this.fist.add(this.fallbackFist);
    this.ink = new THREE.Mesh(this.fistGeometry, new THREE.MeshBasicMaterial({color:HAKI.ink, side:THREE.BackSide}));
    this.ink.scale.setScalar(1.045);
    this.cuff = new THREE.Mesh(new THREE.TorusGeometry(1, .19, 6, 24), mat('#fff6ee'));
    const armGeometry=new THREE.BufferGeometry();
    armGeometry.setAttribute('position',new THREE.BufferAttribute(new Float32Array(21*9*3),3));
    armGeometry.setAttribute('normal',new THREE.BufferAttribute(new Float32Array(21*9*3),3));
    const armPositions=armGeometry.attributes.position as THREE.BufferAttribute,armNormals=armGeometry.attributes.normal as THREE.BufferAttribute;
    for(let row=0;row<=20;row++)for(let side=0;side<=8;side++){const a=side/8*Math.PI*2,i=row*9+side;armPositions.setXYZ(i,Math.cos(a),row/20,Math.sin(a));armNormals.setXYZ(i,Math.cos(a),0,Math.sin(a));}
    const armIndices=[];for(let row=0;row<20;row++)for(let side=0;side<8;side++){const a=row*9+side;armIndices.push(a,a+9,a+1,a+1,a+9,a+10);}armGeometry.setIndex(armIndices);
    this.arm = new THREE.Mesh(armGeometry,new THREE.MeshToonMaterial({color:'#f8ede8'})); this.arm.frustumCulled=false;
    const armMaterial=this.arm.material as THREE.MeshToonMaterial;
    armMaterial.onBeforeCompile=shader=>{
      Object.assign(shader.uniforms,this.armUniforms);
      shader.vertexShader=String.raw`uniform vec3 armStart,armEnd,armControlA,armControlB;uniform float armRadius;
        vec3 armPoint(float q){float r=1.-q;return armStart*r*r*r+3.*armControlA*r*r*q+3.*armControlB*r*q*q+armEnd*q*q*q;}
        vec3 armTangent(float q){float r=1.-q;return normalize(3.*r*r*(armControlA-armStart)+6.*r*q*(armControlB-armControlA)+3.*q*q*(armEnd-armControlB)+vec3(.00001));}
        vec3 armU(float q){vec3 t=armTangent(q);return normalize(cross(t,abs(t.z)<.9?vec3(0,0,1):vec3(0,1,0)));}
        `+shader.vertexShader;
      shader.vertexShader=shader.vertexShader.replace('#include <beginnormal_vertex>',String.raw`#include <beginnormal_vertex>
        vec3 armAxis=armU(position.y);vec3 armV=normalize(cross(armTangent(position.y),armAxis));objectNormal=armAxis*position.x+armV*position.z;`);
      shader.vertexShader=shader.vertexShader.replace('#include <begin_vertex>',String.raw`#include <begin_vertex>
        transformed=armPoint(position.y)+(armAxis*position.x+armV*position.z)*armRadius*(.23+position.y*.77);`);
    };armMaterial.customProgramCacheKey=()=> 'gear5-elastic-arm-v178';
    this.arm.name='skybreaker-elastic-arm';this.fist.name='skybreaker-fist';
    const creaseGeo=new THREE.BufferGeometry(),creaseVertices=[];
    for(let i=0;i<4;i++){const x=(i-1.5)*.235;creaseVertices.push(x-.07,.372,.7,x+.07,.372,.7,x-.07,-.04,.79,x+.07,-.04,.79);}
    creaseVertices.push(.44,-.1,.45,.64,-.22,.37,-.34,-.23,.49,.24,-.23,.49);
    creaseGeo.setAttribute('position',new THREE.Float32BufferAttribute(creaseVertices,3));
    this.creases=new THREE.LineSegments(creaseGeo,new THREE.LineBasicMaterial({color:HAKI.ink}));
    const curlPoints=[];for(let i=0;i<25;i++){const a=i/24*Math.PI*2.8,r=.35+i/24*.65;curlPoints.push(new THREE.Vector3(Math.cos(a)*r,Math.sin(a)*r,0));}
    this.curls=new THREE.InstancedMesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(curlPoints),24,.12,5,false),mat('#fffaf3',.8),12);
    this.curls.frustumCulled=false;this.curls.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.pressure = new THREE.Mesh(punchPressureGeometry(), new THREE.ShaderMaterial({
      uniforms: { force: { value: 0 } },
      transparent: true, side: THREE.DoubleSide, forceSinglePass: true, depthWrite: false,
      vertexShader: `
        attribute float accent;
        varying vec2 blade;
        varying float brightness;
        void main() {
          blade = uv;
          brightness = accent;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
        }
      `,
      fragmentShader: `
        varying vec2 blade;
        varying float brightness;
        uniform float force;
        void main() {
          float tips = smoothstep(0., .16, blade.x) * (1. - smoothstep(.63, 1., blade.x));
          float edge = smoothstep(.0, .09, blade.y) * (1. - smoothstep(.84, 1., blade.y));
          float ivory = (1. - smoothstep(.11, .46, blade.x)) * brightness;
          float lip = 1. - smoothstep(.10, .58, blade.y);
          vec3 red = mix(vec3(.26, .008, .025), vec3(.90, .032, .11), brightness);
          vec3 colour = mix(red, vec3(1., .81, .72), ivory * (.52 + .48 * lip));
          gl_FragColor = vec4(colour, force * tips * edge * (.63 + .37 * brightness));
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
    }));
    this.pressure.name = 'skybreaker-strike-pressure';
    const boltGeo=new THREE.BufferGeometry(),bolts:number[]=[];
    for(let i=0;i<28;i++)for(let j=0;j<6;j++)for(const q of [j/6,(j+1)/6]){const a=i*Math.PI/14 + (j%2?.15:-.15),r=.64+q*2.35;bolts.push(Math.cos(a)*r,Math.sin(a)*r,q*1.35);}
    boltGeo.setAttribute('position',new THREE.Float32BufferAttribute(bolts,3));
    const boltMat=new THREE.LineBasicMaterial({color:HAKI.rim,transparent:true,opacity:.96});boltMat.onBeforeCompile=shader=>{Object.assign(shader.uniforms,this.boltUniforms);shader.vertexShader='uniform float boltTime;\n'+shader.vertexShader;shader.vertexShader=shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\ntransformed.z=(position.z-.42)*.95;transformed.xy*=1.+.22*sin(boltTime*18.+position.z*21.);transformed.x+=sin(position.z*43.+position.y*11.+boltTime*22.)*.20;transformed.y+=cos(position.z*37.-position.x*13.+boltTime*19.)*.18;');};boltMat.customProgramCacheKey=()=> 'gear5-haki-lightning-v3';
    this.lightning=new THREE.LineSegments(boltGeo,boltMat);this.lightning.frustumCulled=false;this.lightning.name='gear5-haki-lightning';
    this.shadow = new THREE.Mesh(new THREE.CircleGeometry(1, 48), mat(HAKI.ink, .24));
    this.dent = new THREE.Mesh(new THREE.CircleGeometry(1,72),new THREE.ShaderMaterial({
      uniforms:{age:{value:0},alpha:{value:0}},transparent:true,depthWrite:false,side:THREE.DoubleSide,forceSinglePass:true,
      vertexShader:'varying vec2 inkPoint;void main(){inkPoint=position.xy;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader:`varying vec2 inkPoint;uniform float age;uniform float alpha;
        void main(){float a=atan(inkPoint.y,inkPoint.x),r=length(inkPoint);
          float rebound=sin(min(age,1.)*3.14159);float warp=sin(a*9.+r*12.)*.026*rebound;
          float seams=pow(max(0.,sin((r+warp)*32.-age*5.)),18.);
          float lip=1.-smoothstep(.012,.05,abs(r-(.42+rebound*.16+sin(a*11.)*.025)));
          float spokes=pow(max(0.,sin(a*13.+r*6.)),26.)*smoothstep(.25,.5,r)*(1.-smoothstep(.75,.97,r));
          float ink=max(lip,max(seams*.38,spokes*.7))*(1.-smoothstep(.87,1.,r));
          gl_FragColor=vec4(mix(vec3(.12,.025,.045),vec3(.71,.07,.14),seams),alpha*ink);}`
    }));this.dent.name='skybreaker-ink-rebound';
    this.shadow.rotation.x = this.dent.rotation.x = -Math.PI / 2;
    for (let i = 0; i < 3; i++) {
      const ring = new THREE.Mesh(new THREE.RingGeometry(.94, 1.04, 72), mat(i === 1 ? HAKI.ink : HAKI.energy, .7));
      ring.rotation.x = -Math.PI / 2;
      this.rings.push(ring);
      this.group.add(ring);
    }
    const puffGeo = new THREE.SphereGeometry(1, 8, 6);
    this.smoke = new THREE.InstancedMesh(puffGeo, mat('#e7dcf1', .68), 32);
    this.stars = new THREE.InstancedMesh(impactStarGeometry(), mat(HAKI.rim, .85), 20);
    for (const mesh of [this.smoke, this.stars]) {
      mesh.frustumCulled = false;
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    }
    this.group.add(this.ink, this.fist, this.cuff, this.arm, this.shadow, this.dent, this.smoke, this.stars, this.creases, this.curls, this.pressure,this.lightning);
    this.group.visible = false;
    scene.add(this.group);
    this.fistGeometry.computeBoundingBox();this.localFistBounds.copy(this.fistGeometry.boundingBox!);
    this.setProfile(profile);
  }
  setProfile(profile: DetailProfile) {
    this.profile=profile;const sculpt=pomuUltimateAssets.fist(profile);
    this.pressure.geometry.setDrawRange(0, (profile === 'mobile' ? 3 : 5) * 16 * 6);
    if(sculpt){
      const hand = sculpt.getObjectByName('PomuHaki_Hand_' + profile) as THREE.Mesh;
      hand.material = this.handMaterial;
      const seams = sculpt.getObjectByName('PomuHaki_Seams_' + profile) as THREE.Mesh | undefined;
      if (seams) seams.material = this.seamMaterial;
      this.wristAnchor.copy(sculpt.getObjectByName('PomuFistWrist_'+profile)!.position);this.contactAnchor.copy(sculpt.getObjectByName('PomuFistContact_'+profile)!.position);
      this.localFistBounds.setFromObject(sculpt);this.fist.clear();this.fist.add(...sculpt.children);this.sculpted=true;}
    else if(this.sculpted){this.fist.clear();this.fist.add(this.fallbackFist);this.sculpted=false;this.wristAnchor.set(0,-.015,-.82);this.contactAnchor.set(0,.12,.81);this.fistGeometry.computeBoundingBox();this.localFistBounds.copy(this.fistGeometry.boundingBox!);}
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
  clear() {

    this.group.visible=false;this.group.position.set(0,0,0);this.group.rotation.set(0,0,0);this.cast.clear();this.cameraBlend.clear();this.staged.active=false;
    this.staged.casterPosition.set(0,0,0);this.staged.fistCenter.set(0,0,0);this.staged.impact.set(0,0,0);
    this.staged.fistBounds.makeEmpty();this.staged.expression=gear5Expression(5.6);
    for(const child of this.group.children){child.visible=false;child.position.set(0,0,0);child.rotation.set(0,0,0);if(child instanceof THREE.InstancedMesh)child.count=0;}
    const material=this.dent.material as THREE.ShaderMaterial;material.uniforms.age.value=material.uniforms.alpha.value=0;
    this.pressure.material.uniforms.force.value = this.handMaterial.uniforms.force.value = 0;
  }
  dispose() {
    if (this.disposed) return;
    this.disposed = true;this.clear();

    this.group.parent?.remove(this.group);
    const geometries = new Set<THREE.BufferGeometry>(), materials = new Set<THREE.Material>();
    geometries.add(this.fistGeometry);
    materials.add(this.handMaterial);
    materials.add(this.seamMaterial);
    this.group.traverse(object => {
      if (object instanceof THREE.Mesh || object instanceof THREE.LineSegments) {
        if(!object.geometry.userData.sharedLivingAsset){geometries.add(object.geometry);materials.add(object.material as THREE.Material);}
        if (object instanceof THREE.InstancedMesh) object.dispose();
      }
    });
    geometries.forEach(geometry => geometry.dispose());
    materials.forEach(material => material.dispose());
  }
  update(arena: Arena | undefined, camera: THREE.PerspectiveCamera, menu: boolean, reduced = false, cinematicCamera = true, anchor?: RenderAnchor, visual?: Readonly<UltimateVisualFrame>) {
    const shot = !menu && arena?.player.alive && arena.state!=='over' && arena.cinematic;
    this.group.visible = !this.disposed && !!shot && shot.kind === 'skybreaker';
    if (!this.group.visible || !shot || !arena) {this.clear();return;}
    this.cast.capture(arena,anchor);this.staged.active=true;this.staged.casterPosition.copy(this.cast.position);
    const t = shot.time, blast = Math.max(0, t - NUKE_BLAST);
    const windup = smooth(.9, 2.5, t), strike = smooth(2.65, NUKE_BLAST, t),retract=smooth(4.3,5.6,t);
    const fade = 1 - smooth(4.2, NUKE_DURATION, t);
    const summon = smooth(0, .9, t);
    const target = shot.impact;
    this.group.position.set(target.x, 0, target.z);

    this.staged.impact.set(target.x,0,target.z);
    const shoulderX = (anchor?.x ?? this.cast.position.x)-target.x, shoulderZ = (anchor?.z ?? this.cast.position.z)-target.z;
    const shoulderY=anchor?.y ?? 1;
    const bend=reduced?0:Math.sin(Math.PI*strike)*13;
    const sideOffset=reduced?5:13+windup*12;
    const headX = shoulderX * (1 - strike)-Math.sin(this.cast.angle)*(bend+sideOffset*(1-strike))+(shoulderX-Math.sin(this.cast.angle)*5)*retract;
    const headZ = shoulderZ * (1 - strike)+Math.cos(this.cast.angle)*(bend+sideOffset*(1-strike))+(shoulderZ+Math.cos(this.cast.angle)*5)*retract;
    // Colossal kaiju-titan Armament Haki fist dominating the sky (~1.65x bigger!)
    const baseSize=reduced?1.5+summon*4+windup*2:3.2+summon*6.8+smooth(1.65,2.5,t)*18.5;
    const fistSize=baseSize*(1-retract*.94);
    // Animate the knuckle contact, then offset the root by its authored anchor.
    // The final cubic tangent is vertical for every captured snake heading.
    const high=reduced?5+windup*4:14+windup*34;
    const [p0,p1,p2,p3]=this.path;
    p0.set(headX,high,headZ);p1.set(headX*.72,high-4,headZ*.72);p2.set(0,22,0);p3.set(0,-.46,0);
    const u=1-strike;
    this.contact.copy(p0).multiplyScalar(u*u*u).addScaledVector(p1,3*u*u*strike).addScaledVector(p2,3*u*strike*strike).addScaledVector(p3,strike*strike*strike);
    this.direction.copy(p1).sub(p0).multiplyScalar(3*u*u).addScaledVector(this.corner.copy(p2).sub(p1),6*u*strike).addScaledVector(this.corner.copy(p3).sub(p2),3*strike*strike).normalize();
    this.corner.set(Math.cos(this.cast.angle)*.92,-.30,Math.sin(this.cast.angle)*.92).normalize();
    this.direction.lerp(this.corner,1-smooth(0,.42,strike)).normalize();
    if(retract>0){this.contact.lerp(p0,retract);this.direction.lerp(this.corner,retract).normalize();}
    this.right.set(Math.sin(this.cast.angle),0,-Math.cos(this.cast.angle));
    this.right.addScaledVector(this.direction,-this.right.dot(this.direction)).normalize();
    this.up.crossVectors(this.direction,this.right).normalize();
    this.poseMatrix.makeBasis(this.right,this.up,this.direction);this.fist.quaternion.setFromRotationMatrix(this.poseMatrix);
    const wobble=reduced?0:Math.sin(t*3)*.035*windup*(1-strike)+Math.sin((t-4.3)*17)*retract*(1-retract)*.28;
    this.roll.setFromAxisAngle(this.strikeAxis,wobble);this.fist.quaternion.multiply(this.roll);
    const compression=reduced?0:smooth(2.05,2.5,t)*(1-strike),squash=reduced?0:smooth(3.30,3.4,t)*(1-smooth(3.50,3.75,t));
    this.fist.scale.set(fistSize*(1+compression*.12+squash*.09),fistSize*(1+compression*.12+squash*.07),fistSize*(1-compression*.24-squash*.12));
    this.corner.copy(this.contactAnchor).multiply(this.fist.scale).applyQuaternion(this.fist.quaternion);
    this.fist.position.copy(this.contact).sub(this.corner);this.fist.visible=t<5.55;this.ink.visible=this.fist.visible&&!this.sculpted;
    this.fist.updateMatrix();
    this.staged.fistCenter.copy(this.fist.position).add(this.group.position);
    this.staged.knuckleContact.copy(this.contact).add(this.group.position);this.staged.strikeDirection.copy(this.direction);
    this.staged.fistBounds.copy(this.localFistBounds).applyMatrix4(this.fist.matrix).translate(this.group.position);this.staged.expression=gear5Expression(t,reduced);
    this.ink.position.copy(this.fist.position);this.ink.quaternion.copy(this.fist.quaternion);this.ink.scale.copy(this.fist.scale).multiplyScalar(1.045);
    this.creases.visible=this.fist.visible&&!this.sculpted;this.creases.position.copy(this.fist.position);this.creases.quaternion.copy(this.fist.quaternion);this.creases.scale.copy(this.fist.scale);
    this.arm.visible=this.fist.visible;this.cuff.visible=this.fist.visible&&t<3.4;
    this.wrist.copy(this.wristAnchor).applyMatrix4(this.fist.matrix);this.staged.wristPosition.copy(this.wrist).add(this.group.position);
    this.cuff.position.copy(this.wrist);this.cuff.quaternion.copy(this.fist.quaternion);this.cuff.scale.setScalar(fistSize*.27);
    this.arm.position.set(0,0,0);this.arm.scale.setScalar(1);
    this.armUniforms.armStart.value.set(shoulderX,shoulderY,shoulderZ);this.armUniforms.armEnd.value.copy(this.wrist);this.armUniforms.armRadius.value=fistSize*.27;
    const reach=this.armUniforms.armStart.value.distanceTo(this.wrist),curve=Math.max(2,reach*.34);
    this.armUniforms.armControlA.value.copy(this.armUniforms.armStart.value).lerp(this.wrist,.24);this.armUniforms.armControlA.value.y+=reduced?3:12;
    this.armUniforms.armControlB.value.copy(this.wrist).addScaledVector(this.direction,-curve);
    this.staged.armEndTangent.copy(this.wrist).sub(this.armUniforms.armControlB.value).normalize();
    this.lightning.visible=!reduced&&!visual?.reducedFlashes&&t>0.65&&t<3.65;this.lightning.position.copy(this.fist.position);this.lightning.rotation.copy(this.fist.rotation);this.lightning.scale.copy(this.fist.scale).multiplyScalar(1.25 + strike * 0.45);this.boltUniforms.boltTime.value=t;
    this.shadow.visible = t < NUKE_BLAST;
    this.shadow.position.set(0,-.3,0);
    this.shadow.rotation.x=-Math.PI/2;this.shadow.scale.setScalar(8+windup*26-strike*10);
    (this.shadow.material as THREE.MeshBasicMaterial).opacity = .14 + strike * .28;
    this.dent.visible = blast > 0&&!(visual?.managed&&shot.detonated);
    this.dent.position.set(0,-.31,0);
    this.dent.rotation.x=-Math.PI/2;this.dent.scale.setScalar(reduced?20:20+Math.sin(Math.min(1,blast/.7)*Math.PI)*12+blast*9);
    const dentMaterial=this.dent.material as THREE.ShaderMaterial;dentMaterial.uniforms.age.value=reduced?0:blast;dentMaterial.uniforms.alpha.value=.62*fade;
    for (let i = 0; i < this.rings.length; i++) {
      const ring = this.rings[i];
      ring.visible = blast > i * .12 && (i === 0 || (!reduced && this.profile === 'desktop'));
      ring.position.set(0, -.27 + i * .012, 0);ring.rotation.x=-Math.PI/2;
      const age = Math.max(0, blast - i*.12);
      ring.scale.setScalar(3 + age * (115 + i*13));
      (ring.material as THREE.MeshBasicMaterial).opacity = .72 * Math.max(0, 1 - age / 1.45);
    }
    const smokeCount = reduced ? 8 : this.profile === 'mobile' ? 14 : 24;
    (this.smoke.material as THREE.MeshBasicMaterial).color.set(blast>0?HAKI.ash:'#fffaf3');
    (this.curls.material as THREE.MeshBasicMaterial).color.set(blast>0?HAKI.rim:'#fffaf3');
    this.smoke.visible=true;
    this.smoke.count = visual?.managed&&shot.detonated?0:blast > 0 ? smokeCount : (this.profile==='mobile'&&t>=.9?0:4);
    this.smoke.visible=this.smoke.count>0;
    for (let i = 0; i < this.smoke.count; i++) {
      const delay=i%5*.055,age=Math.max(0,blast-delay),linger=Math.min(1,Math.max(0,(2.2-delay-age)/(.6+i%3*.1)));
      const a = i * 2.399963, radius = blast > 0 ? 7 + age * (28 + i%5*3) : 2.5 + i%4;
      this.dummy.position.set((blast>0?0:shoulderX)+Math.cos(a)*radius, blast > 0 ? 1+Math.sin(Math.min(1,age)*Math.PI)*7+i%3 : shoulderY+1.5+i%3*.8, (blast>0?0:shoulderZ)+Math.sin(a)*radius);
      const size=(blast > 0 ? 3.2+i%4*.7 : .65)*(blast > 0 ? linger*Math.min(1,age/.2) : summon);
      this.dummy.scale.set(size*(1+i%3*.18),size*.8,size*1.2);
      this.dummy.rotation.set(0,0,0); this.dummy.updateMatrix(); this.smoke.setMatrixAt(i,this.dummy.matrix);
    }
    this.smoke.instanceMatrix.needsUpdate = true;
    this.stars.visible=!reduced && blast>0;
    this.stars.count = visual?.managed&&shot.detonated?0:!reduced && blast > 0 ? (this.profile === 'mobile' ? 8 : 20) : 0;
    for (let i = 0; i < this.stars.count; i++) {
      const a = i * 2.399963, radius = 5 + blast * (20+i%3*6);
      this.dummy.position.set(Math.cos(a)*radius,.2,Math.sin(a)*radius);
      this.dummy.rotation.set(0,a,0); this.dummy.scale.setScalar((3+i%3*.7)*fade);
      this.dummy.updateMatrix(); this.stars.setMatrixAt(i,this.dummy.matrix);
    }
    this.stars.instanceMatrix.needsUpdate = true;
    this.curls.visible=!reduced;this.curls.count=reduced||(visual?.managed&&shot.detonated)||this.profile==='mobile'?0:6;
    this.curls.visible=this.curls.count>0;
    for(let i=0;i<this.curls.count;i++){
      const a=i*2.39996,age=Math.max(0,blast-i%4*.06),r=blast>0?10+age*(20+i%3*4):3+i%3;
      const linger=blast>0?Math.max(0,1-age/(1.65+i%3*.18)):summon;
      this.dummy.position.set((blast>0?0:shoulderX)+Math.cos(a)*r,blast>0?4+age*7:shoulderY+1.6+i%2,(blast>0?0:shoulderZ)+Math.sin(a)*r);
      this.dummy.rotation.set(0,-this.cast.angle,a*.2+(reduced?0:t*.25));this.dummy.scale.setScalar((blast>0?3.5:.6)*linger);this.dummy.updateMatrix();this.curls.setMatrixAt(i,this.dummy.matrix);
    }this.curls.instanceMatrix.needsUpdate=true;
    const softened = reduced || visual?.reducedFlashes;
    const pressure = smooth(2.52, 2.83, t) * (1 - smooth(3.36, 3.46, t));
    this.pressure.visible = !reduced && pressure > .015;
    this.pressure.position.copy(this.fist.position);
    this.pressure.quaternion.copy(this.fist.quaternion);
    this.pressure.scale.copy(this.fist.scale).multiplyScalar(1 + pressure * .065);
    this.pressure.material.uniforms.force.value = pressure * (softened ? .48 : .91);
    this.handMaterial.uniforms.force.value = softened ? .12 : .26 + Math.max(pressure, .62 * windup * (1 - retract)) * .74;
    const frame = ultimateFrame('skybreaker', t, reduced);
    if(visual?.managed && blast>=0 && shot.detonated){
      for(const ring of this.rings)ring.visible=false;this.smoke.visible=false;this.stars.visible=false;this.curls.visible=false;
    }
    if (frame.cameraWeight > 0 && cinematicCamera) {
      const beat = evaluateUltimateCameraBeat('skybreaker', t, reduced);
      this.cameraBounds.min.set(shoulderX+target.x-3,0,shoulderZ+target.z-3);this.cameraBounds.max.set(shoulderX+target.x+3,5,shoulderZ+target.z+3);
      this.cameraBounds.union(this.staged.fistBounds);
      this.cameraBounds.expandByPoint(this.corner.copy(this.armUniforms.armControlA.value).add(this.group.position));
      this.cameraBounds.expandByPoint(this.corner.copy(this.armUniforms.armControlB.value).add(this.group.position));
      this.cameraBounds.getCenter(this.cameraFocus);this.corner.set(target.x,beat.focusLift,target.z);this.cameraFocus.lerp(this.corner,beat.impactFocusWeight);
      this.fit.fit(this.targetPosition,camera,this.cameraBounds,this.cameraFocus,this.cast.angle+beat.azimuthOffset,beat.elevation,beat.minDistance,beat.minHeight);
      this.targetPosition.y += beat.punchY;
      this.cameraBlend.blend(camera,this.targetPosition,this.cameraFocus,frame.cameraWeight,beat.rollRad);
    }
  }
}
