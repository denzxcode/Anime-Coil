import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { Arena, CHARACTERS, HEAD_HIT_RADIUS, KI_RADIUS, KI_RANGE, VEIL_RADIUS } from '../src/simulation.ts';
import { SkillEffects, SKILL_BURST_LIMIT, SKILL_TRAIL_LIMIT } from '../src/skill-effects.ts';
import { AbilityVfx2 } from '../src/ability-vfx-2.ts';
import { FoxUltimateVfx } from '../src/fox-ultimate-vfx.ts';
import { UltimateAftermath } from '../src/ultimate-aftermath.ts';
import { PurpleCinematic } from '../src/purple.ts';
import { SkybreakerCinematic } from '../src/skybreaker.ts';
import { headClearance, renderAnchor } from '../src/vfx-anchors.ts';
import { impactStarGeometry, ruptureSheetGeometry, spectralFistGeometry, spiritTailGeometry, taperedSlashGeometry } from '../src/vfx-geometry.ts';

test('custom anime VFX geometry is finite, shaped, and cached at construction', () => {
  for (const geometry of [spiritTailGeometry(), spectralFistGeometry('desktop'), taperedSlashGeometry(), impactStarGeometry(), ruptureSheetGeometry()]) {
    const attr = geometry.getAttribute('position');
    assert.ok(attr.count >= 3);
    for (const value of attr.array) assert.ok(Number.isFinite(value));
    geometry.dispose();
  }
  for (const character of CHARACTERS) {
    const small = headClearance(character.id, 1), large = headClearance(character.id, 3);
    assert.ok(small >= 1.2 && large <= 2.25);
  }
});

test('all E skills stay in six shared draws and follow the displayed head anchor', () => {
  for (const character of CHARACTERS) {
    const arena = new Arena(character.id, () => .5, 0, 0);
    const effects = new SkillEffects();
    effects.seed(arena);
    arena.activate(arena.player);
    effects.ingest(arena.events);
    const anchor = renderAnchor(character.id, 8, 2, -6, .4, 1.4);
    effects.update(arena, .2, .016, false, undefined, 'shibuya', new Map([[0,anchor]]));
    const meshes = effects.group.children as THREE.InstancedMesh[];
    assert.equal(meshes.length, 6);
    assert.ok(meshes.every(mesh => mesh.count <= mesh.instanceMatrix.count));
    if (character.id === 'nova') {
      const core = meshes[0], matrix = new THREE.Matrix4(), pos = new THREE.Vector3();
      core.getMatrixAt(0,matrix); pos.setFromMatrixPosition(matrix);
      assert.ok(pos.distanceTo(new THREE.Vector3(8+Math.cos(.4)*2.1,2,-6+Math.sin(.4)*2.1)) < 2);
    }
    const matrices = meshes.map(mesh => Array.from(mesh.instanceMatrix.array));
    effects.update(arena,.2,0,false,undefined,'shibuya',new Map([[0,anchor]]));
    assert.deepEqual(meshes.map(mesh => Array.from(mesh.instanceMatrix.array)), matrices);
    effects.clear(); assert.ok(meshes.every(mesh => mesh.count === 0));
    effects.dispose();
  }
});

test('Ki Cannon visual core keeps authoritative radius with a separate decorative wake', () => {
  const arena = new Arena('nova', () => .5, 0, 0), effects = new SkillEffects();
  effects.seed(arena);
  arena.projectiles.push({id:1,ownerId:0,x:5,z:3,previous:{x:4,z:3},direction:0,remaining:10,radius:KI_RADIUS});
  effects.update(arena,0,0,true);
  const core = effects.group.children[0] as THREE.InstancedMesh;
  const matrix = new THREE.Matrix4(), scale = new THREE.Vector3();
  core.getMatrixAt(0,matrix); matrix.decompose(new THREE.Vector3(),new THREE.Quaternion(),scale);
  assert.ok(Math.abs(scale.x-KI_RADIUS)<1e-6);
  effects.dispose();
});

test('every E skill has a distinct confirmed activation and an essential reduced-motion cue', () => {
  for (const character of CHARACTERS) {
    const arena=new Arena(character.id,()=>.5,0,0),effects=new SkillEffects();
    assert.equal(arena.activate(arena.player),true);
    effects.ingest(arena.events);
    effects.update(arena,.12,.016,false);
    const [cores,,ribbons,aims,slashes,stars]=effects.group.children as THREE.InstancedMesh[];
    if(character.id==='ember') assert.ok(slashes.count>=5 && stars.count>=1);
    if(character.id==='nova') assert.ok(cores.count>=2 && aims.count===1 && ribbons.count>=1);
    if(character.id==='cloud') assert.ok(ribbons.count>=5 && stars.count>=1);
    if(character.id==='eclipse') assert.ok(ribbons.count>=2);
    effects.clear();
    effects.ingest(arena.events);
    effects.update(arena,.12,.016,true);
    if(character.id==='nova') assert.equal(aims.count,1);
    if(character.id==='eclipse') assert.ok(ribbons.count>=1);
    assert.ok((effects.group.children as THREE.InstancedMesh[]).every(mesh=>mesh.count<=mesh.instanceMatrix.count));
    effects.dispose();
  }
});

test('Ki Cannon aim stays locked after steering and the shot keeps a fixed core', () => {
  const arena=new Arena('nova',()=>.5,0,0),effects=new SkillEffects();
  arena.activate(arena.player);
  arena.player.angle=Math.PI/2;
  const anchor=renderAnchor('nova',8,2,-6,Math.PI/2,1);
  effects.update(arena,.1,0,false,undefined,'shibuya',new Map([[0,anchor]]));
  const aims=effects.group.children[3] as THREE.InstancedMesh;
  const matrix=new THREE.Matrix4(),position=new THREE.Vector3();
  aims.getMatrixAt(0,matrix);position.setFromMatrixPosition(matrix);
  assert.ok(Math.abs(position.x-(8+HEAD_HIT_RADIUS+KI_RADIUS+.1+KI_RANGE/2))<.02);
  assert.ok(Math.abs(position.z+6)<.2);
  effects.dispose();
});

test('Fox Rush ribbons follow the coil path and reduced motion removes their history', () => {
  const arena=new Arena('ember',()=>.5,0,0),effects=new SkillEffects();
  arena.player.active=3;
  effects.update(arena,.08,.08,false);
  const slashes=effects.group.children[4] as THREE.InstancedMesh;
  assert.ok(slashes.count>=4);
  const matrix=new THREE.Matrix4(),left=new THREE.Vector3(),right=new THREE.Vector3();
  slashes.getMatrixAt(2,matrix);left.setFromMatrixPosition(matrix);
  slashes.getMatrixAt(3,matrix);right.setFromMatrixPosition(matrix);
  assert.ok(Math.hypot((left.x+right.x)/2-arena.player.body[2].x,
    (left.z+right.z)/2-arena.player.body[2].z)<.02);
  effects.update(arena,.18,.1,true);
  assert.equal(slashes.count,2,'only static head flames remain');
  effects.clear();assert.ok((effects.group.children as THREE.InstancedMesh[]).every(mesh=>mesh.count===0));
  effects.dispose();
});

test('Pomu has the same active spring treatment on player and AI', () => {
  const arena=new Arena('cloud',()=>.5,1,0),effects=new SkillEffects();
  effects.seed(arena);
  const bot=arena.snakes[1];bot.character='cloud';bot.mass=arena.player.mass;
  for(const snake of [arena.player,bot]) {snake.active=3;snake.previousAngle=snake.angle-.1;}
  effects.update(arena,.2,0,false);
  const rings=effects.group.children[2] as THREE.InstancedMesh;
  assert.equal(rings.count,6);
  const a=new THREE.Matrix4(),b=new THREE.Matrix4(),scaleA=new THREE.Vector3(),scaleB=new THREE.Vector3();
  rings.getMatrixAt(0,a);rings.getMatrixAt(3,b);
  a.decompose(new THREE.Vector3(),new THREE.Quaternion(),scaleA);
  b.decompose(new THREE.Vector3(),new THREE.Quaternion(),scaleB);
  assert.ok(Math.abs(scaleA.x-scaleB.x)<1e-6);
  effects.dispose();
});

test('Infinity Veil always shows its exact field radius without implying immunity', () => {
  const arena=new Arena('eclipse',()=>.5,0,0),effects=new SkillEffects();
  effects.seed(arena);
  arena.player.active=.08;
  effects.update(arena,1,0,true);
  const rings=effects.group.children[2] as THREE.InstancedMesh;
  assert.equal(rings.count,1);
  const matrix=new THREE.Matrix4(),scale=new THREE.Vector3();
  rings.getMatrixAt(0,matrix);matrix.decompose(new THREE.Vector3(),new THREE.Quaternion(),scale);
  assert.ok(Math.abs(scale.x-VEIL_RADIUS)<1e-6);
  arena.player.active=0;effects.update(arena,1,0,true);assert.equal(rings.count,0);
  effects.dispose();
});

test('crowded E events remain bounded and a rejected cooldown press adds no burst', () => {
  const arena=new Arena('ember',()=>.5,20,0),effects=new SkillEffects();
  for(const snake of arena.snakes) {snake.character='ember';snake.active=3;}
  const events=Array.from({length:500},(_,i)=>({type:'ability' as const,id:i%21,character:'ember' as const,x:i,z:0,direction:0}));
  effects.ingest(events);
  effects.update(arena,.2,.1,false);
  const state=effects as unknown as {bursts:unknown[];trails:unknown[]};
  assert.ok(state.bursts.length<=SKILL_BURST_LIMIT && state.trails.length<=SKILL_TRAIL_LIMIT);
  assert.ok((effects.group.children as THREE.InstancedMesh[]).every(mesh=>mesh.count<=mesh.instanceMatrix.count));
  effects.clear();arena.events=[];
  arena.player.cooldown=5;
  assert.equal(arena.activate(arena.player),false);
  effects.ingest(arena.events);assert.equal(state.bursts.length,0);
  effects.dispose();
});

test('mobile skill profile retains each core cue with fewer decorative instances', () => {
  for(const id of ['ember','nova','cloud','eclipse'] as const) {
    const counts: number[][]=[];
    for(const profile of ['desktop','mobile'] as const) {
      const arena=new Arena(id,()=>.5,0,0),effects=new SkillEffects();
      effects.setProfile(profile);effects.seed(arena);
      arena.activate(arena.player);effects.ingest(arena.events);
      effects.update(arena,.18,.08,false);
      counts.push((effects.group.children as THREE.InstancedMesh[]).map(mesh=>mesh.count));
      effects.dispose();
    }
    assert.ok(counts[1].reduce((a,b)=>a+b,0)<=counts[0].reduce((a,b)=>a+b,0));
    assert.ok(counts[1].some(count=>count>0),`${id} remains visible on mobile`);
  }
});

test('Skybreaker silhouette is bounded on both profiles and clears after cinematic', () => {
  for (const profile of ['desktop','mobile'] as const) {
    const scene=new THREE.Scene(), effect=new SkybreakerCinematic(scene,profile);
    const arena=new Arena('cloud',()=>.5,0,0),camera=new THREE.PerspectiveCamera(43,1,.1,600);
    arena.activateNuke(arena.player);
    arena.cinematic!.time=2;
    camera.position.set(0,45,30);camera.lookAt(0,0,0);
    effect.update(arena,camera,false);
    assert.ok(effect.group.children.length <= (profile==='mobile'?16:24));
    effect.group.traverse(child=>{ if(child instanceof THREE.InstancedMesh) assert.ok(child.count<=child.instanceMatrix.count); });
    effect.clear();assert.equal(effect.group.visible,false);
    effect.dispose();effect.dispose();assert.equal(scene.children.length,0);
  }
});

test('boost wake tapers along the sampled coil and clears when motion is reduced', () => {
  const arena = new Arena('ember', () => .5, 0, 0);
  const effects = new SkillEffects();
  const [, , , aims, slashes] = effects.group.children as THREE.InstancedMesh[];
  arena.player.boosting = true;
  effects.update(arena, .04, .04, false);
  effects.update(arena, .07, .03, false);
  assert.equal(aims.count, 0);
  assert.equal(slashes.count, 2);
  const left = new THREE.Matrix4();
  const right = new THREE.Matrix4();
  slashes.getMatrixAt(0, left);
  slashes.getMatrixAt(1, right);
  const center = new THREE.Vector3().setFromMatrixPosition(left)
    .add(new THREE.Vector3().setFromMatrixPosition(right)).multiplyScalar(.5);
  const sampled = arena.player.body[2];
  assert.ok(Math.hypot(center.x - sampled.x, center.z - sampled.z) < 1e-5);
  assert.ok(new THREE.Vector3().setFromMatrixScale(left).x < new THREE.Vector3().setFromMatrixScale(right).x);

  effects.update(arena, .07, 0, false);
  const frozen = new THREE.Matrix4();
  slashes.getMatrixAt(0, frozen);
  assert.deepEqual(frozen.elements, left.elements);
  effects.update(arena, .10, .03, true);
  assert.equal(slashes.count, 0);
  effects.update(arena, .16, .06, false);
  assert.equal(slashes.count, 0);
  effects.dispose();
});

test('pickup and death accents remain distinct, bounded, and respect reduced motion', () => {
  for (const profile of ['desktop', 'mobile'] as const) {
    const arena = new Arena('nova', () => .5, 0, 0);
    const effects = new SkillEffects();
    effects.setProfile(profile);
    const [, sparks, rings, , , stars] = effects.group.children as THREE.InstancedMesh[];
    effects.ingest([
      {type: 'collect', id: 0, x: 2, z: 4},
      {type: 'collect', id: 0, x: 3, z: 5},
      {type: 'death', id: 1, x: -2, z: 5, killerId: 0},
      {type: 'player-elimination', id: 1, x: -2, z: 5},
    ], true, .4);
    effects.update(arena, .04, .04, false);
    assert.equal(rings.count, 1);
    assert.equal(stars.count, 2);
    assert.equal(sparks.count, profile === 'mobile' ? 7 : 10);
    assert.ok(stars.geometry.getAttribute('normal').getY(0) > .99);

    effects.update(arena, .07, .03, true);
    assert.equal(rings.count, 1);
    assert.equal(stars.count, 0);
    assert.equal(sparks.count, 0);
    effects.update(arena, .46, .39, false);
    assert.equal(rings.count, 0);
    assert.equal(stars.count, 0);
    assert.equal(sparks.count, 0);
    effects.dispose();
  }
});

test('FoxUltimateVfx consolidates arena-wiper detonation into <=8 instanced draws and clears cleanly', () => {
  const fx = new FoxUltimateVfx();
  fx.trigger(12, -8);
  fx.update(0.18, false);
  let visibleDraws = 0;
  fx.group.traverse((o) => {
    if (!(o instanceof THREE.Mesh) || !o.visible) return;
    if (o instanceof THREE.InstancedMesh && o.count === 0) return;
    visibleDraws++;
  });
  assert.ok(visibleDraws >= 5 && visibleDraws <= 8, `expected 5..8 consolidated draws, got ${visibleDraws}`);
  fx.update(1.0, false);
  const shockDome = fx.group.getObjectByName('fox-arena-shock-dome') as THREE.Mesh | undefined;
  assert.ok(shockDome && shockDome.visible && shockDome.scale.x >= 100, 'Fox shock dome expands to arena-wiper scale');
  assert.equal(fx.getFlipbookQuality(), '8x8-2048');
  fx.setFlipbookQuality('6x6-1024');
  assert.equal(fx.getFlipbookQuality(), '6x6-1024');
  fx.clear();
  assert.equal(fx.group.visible, false);
  assert.equal(fx.isActive(), false);
  fx.dispose();
});

test('AbilityVfx2 hides during ultimates, renders Pomu whip-ring & Shiro volumetric dome, and pools hit-confirm sparks', () => {
  const vfx = new AbilityVfx2();
  const anchors = new Map();

  // Pomu Elastic Twist shows dedicated stretching whip-arc ring
  const pomu = new Arena('cloud', () => 0.5, 1, 0);
  pomu.activate(pomu.player);
  vfx.ingest(pomu.events);
  vfx.update(pomu, 0.2, 0.016, false, anchors);
  const whipRing = vfx.group.getObjectByName('pomu-elastic-whip-ring');
  assert.ok(whipRing && whipRing.visible, 'Pomu whip-arc ring should be visible when active');

  // Shiro Infinity Veil shows 3D translucent volumetric spatial dome
  const shiro = new Arena('eclipse', () => 0.5, 1, 0);
  shiro.activate(shiro.player);
  vfx.ingest(shiro.events);
  vfx.update(shiro, 0.4, 0.016, false, anchors);
  const veilDome = vfx.group.getObjectByName('shiro-veil-spatial-dome');
  assert.ok(veilDome && veilDome.visible, 'Shiro volumetric spatial dome should be visible when active');

  // Hit-confirm elimination & ki-impact events use existing pools without extra draw calls
  const childCountBefore = vfx.group.children.length;
  vfx.ingest([
    { type: 'player-elimination', id: 2, x: 5, z: -3, intensity: 1.3 },
    { type: 'ki-impact', id: 0, targetId: 2, x: 6, z: -2, direction: 0.4, intensity: 1.2, knockbackStrength: 1.6 },
  ]);
  vfx.update(shiro, 0.5, 0.016, false, anchors);
  assert.equal(vfx.group.children.length, childCountBefore);
  const hitCross = vfx.group.getObjectByName('ability-vfx-hit-cross') as THREE.InstancedMesh | undefined;
  assert.ok(hitCross && hitCross.visible && hitCross.count >= 2, 'pooled sakuga hit-confirm cross-flashes should trigger');

  // Fox Rush spawns pooled speed-afterimage rings
  const kitsu = new Arena('ember', () => 0.5, 1, 0);
  kitsu.activate(kitsu.player);
  vfx.ingest(kitsu.events);
  vfx.update(kitsu, 0.65, 0.07, false, anchors);
  vfx.update(kitsu, 0.72, 0.07, false, anchors);
  const foxRings = vfx.group.getObjectByName('fox-rush-afterimage-rings') as THREE.InstancedMesh | undefined;
  assert.ok(foxRings && foxRings.visible && foxRings.count >= 1, 'Fox Rush sonic afterimage rings should spawn');

  // Hides cleanly during ultimates (0 stray draws!)
  shiro.activateNuke(shiro.player);
  vfx.update(shiro, 0.6, 0.016, false, anchors);
  assert.equal(vfx.group.visible, false);
  vfx.dispose();
});

test('PurpleCinematic avoids scene PointLights to prevent first-cast shader recompilation stalls', () => {
  const scene = new THREE.Scene();
  const purple = new PurpleCinematic(scene, 'desktop');
  let pointLights = 0;
  purple.group.traverse((o) => {
    if (o instanceof THREE.PointLight) pointLights++;
  });
  assert.equal(pointLights, 0, 'PurpleCinematic must not add PointLights into the active scene graph');
  purple.dispose();
});

test('PurpleCinematic makes both Azure Blue and Reversal Red prominently visible during t=0.4-1.2s buildup', () => {
  const scene = new THREE.Scene();
  const purple = new PurpleCinematic(scene, 'desktop');
  const arena = new Arena('eclipse', () => 0.5, 0, 0);
  const camera = new THREE.PerspectiveCamera(43, 16 / 9, 0.1, 600);
  arena.activateNuke(arena.player);
  for (const t of [0.45, 1.2]) {
    arena.cinematic!.time = t;
    camera.position.set(0, 48, 27);
    camera.lookAt(0, 0, 0);
    purple.update(arena, camera, false);
    const blue = purple.group.getObjectByName('purple-blue-attraction') as THREE.Mesh;
    const red = purple.group.getObjectByName('purple-red-repulsion') as THREE.Mesh;
    assert.ok(blue.visible && red.visible, `both Blue and Red must be visible at t=${t}`);
    assert.ok(blue.scale.x >= 2.2 && red.scale.x >= 2.0, `orbs should be bold at t=${t}`);
  }
  purple.dispose();
});

test('UltimateAftermath hides empty pools and keeps smooth celestial Spirit dome even after setSakugaMeshes', () => {
  const aftermath = new UltimateAftermath();
  const lowPolyDome = new THREE.SphereGeometry(1, 10, 5);
  aftermath.setSakugaMeshes({ spiritPrismDome: lowPolyDome });
  aftermath.trigger('spirit', 0, 0, false);
  aftermath.update(0.2, 0.1, false, false);
  let maxSphereVerts = 0;
  aftermath.group.traverse((o) => {
    if (o instanceof THREE.Mesh && o.visible && o.geometry instanceof THREE.SphereGeometry) {
      maxSphereVerts = Math.max(maxSphereVerts, o.geometry.getAttribute('position').count);
    }
  });
  assert.ok(maxSphereVerts > lowPolyDome.getAttribute('position').count, 'Spirit dome keeps smooth high-segment geometry');
  // Verify arena-wiper scale across spirit, skybreaker, and purple
  for (const kind of ['spirit', 'skybreaker', 'purple'] as const) {
    aftermath.trigger(kind, 0, 0, false);
    for (let s = 0; s < 10; s++) aftermath.update(0.08 * (s + 1), 0.08, false, false);
    let maxScale = 0;
    aftermath.group.traverse((o) => {
      if (o instanceof THREE.Mesh && o.visible) {
        maxScale = Math.max(maxScale, o.scale.x, o.scale.z);
      }
    });
    assert.ok(maxScale >= 100, `${kind} aftermath should sweep to arena-wiper scale (>=100u), got ${maxScale}`);
  }
  aftermath.clear();
  aftermath.group.traverse((o) => {
    if (o instanceof THREE.InstancedMesh) assert.equal(o.visible, false, 'empty instanced pools stay hidden');
  });
  lowPolyDome.dispose();
  aftermath.dispose();
});
