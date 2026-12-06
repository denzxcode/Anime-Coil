import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { Arena, CHARACTERS, bodyRadiusAt } from '../src/simulation.ts';
import { abilityFeedback } from '../src/ability-feedback.ts';
import { ComboTracker, COMBO_WINDOW } from '../src/combo-tracker.ts';
import { SkillEffects } from '../src/skill-effects.ts';

test('HUD distinguishes ready, charge, duration, cooldown and disabled states',()=>{
  const a=new Arena('nova',()=>.5,0,0);
  const ready=abilityFeedback(a.player,false,true);
  assert.equal(ready.state,'ready');
  assert.equal(ready.tacticalHint,'Shove & Slam');
  assert.equal(ready.readySoon,false);
  a.activate(a.player);
  assert.equal(abilityFeedback(a.player,false,true).state,'charging');
  assert.equal(abilityFeedback(a.player,false,true).disabled,true);
  a.player.charge=undefined;
  assert.equal(abilityFeedback(a.player,false,true).state,'cooldown');
  a.player.cooldown=1.2;
  assert.equal(abilityFeedback(a.player,false,true).readySoon,true);
  a.player.character='cloud'; a.player.active=1.5;
  const active=abilityFeedback(a.player,false,true);
  assert.equal(active.label,'Active 1.5s'); assert.equal(active.progress,.5);
  assert.equal(active.tacticalHint,'Whip Turn');
  for(const [cinematic,playing] of [[true,true],[false,false]]) assert.equal(abilityFeedback(a.player,cinematic,playing).state,'disabled');
  a.player.alive=false; assert.equal(abilityFeedback(a.player,false,true).state,'respawning');
  assert.equal(abilityFeedback(a.player,false,true).label,'Respawning…');
  assert.equal(abilityFeedback(a.player,false,true).disabled,true);
});

test('ComboTracker chains Ki Cannon hits, whip-snap/fox grazes, wall-slams, and preserves momentum on convergence burst', () => {
  const tracker = new ComboTracker();
  const r1 = tracker.ingest([{ type: 'ki-impact', id: 0, targetId: 1, x: 2, z: 0, tag: 'ki-point-blank' }]);
  assert.equal(r1.streak, 2);
  const r2 = tracker.ingest([{ type: 'graze', id: 0, targetId: 1, x: 3, z: 0, tag: 'whip-snap' }]);
  assert.equal(r2.streak, 5);
  assert.equal(r2.tierUp, 'flow');
  const r3 = tracker.ingest([{ type: 'player-elimination', id: 1, killerId: 0, x: 10, z: 0, sequence: 1, tag: 'wall-slam' }]);
  assert.equal(r3.streak, 10);
  assert.equal(r3.tierUp, 'surge');
  // Decay near timeout, then convergence-burst refreshes combo window cleanly
  tracker.update(COMBO_WINDOW, false);
  assert.ok(tracker.snapshot().remaining < 1.0);
  tracker.ingest([{ type: 'convergence-burst', id: 1, x: 5, z: 5 }]);
  assert.ok(tracker.snapshot().remaining >= COMBO_WINDOW - 1e-6);
});

test('skill effect pools are bounded, freeze with pause, and never mutate gameplay',()=>{
  for(const c of CHARACTERS) {
    const a=new Arena(c.id,()=>.5,0,0), fx=new SkillEffects();
    a.activate(a.player);
    fx.ingest(Array.from({length:500},()=>a.events[0]));
    const before=JSON.stringify([a.snakes,a.events,a.projectiles]);
    fx.update(a,1,.1,false);
    const meshes=fx.group.children as THREE.InstancedMesh[];
    for(const m of meshes) assert.ok(m.count<=m.instanceMatrix.count);
    const normalCount=meshes.reduce((n,m)=>n+m.count,0);
    const matrices=meshes.map(m=>Array.from(m.instanceMatrix.array));
    fx.update(a,1,0,false);
    assert.deepEqual(meshes.map(m=>Array.from(m.instanceMatrix.array)),matrices);
    assert.equal(JSON.stringify([a.snakes,a.events,a.projectiles]),before);
    fx.update(a,2,.1,true);
    assert.ok(meshes.reduce((n,m)=>n+m.count,0)<normalCount);
    fx.update(undefined,3,.1,false);
    assert.equal(meshes.reduce((n,m)=>n+m.count,0),0);
    let disposals=0;
    for(const m of meshes) { m.geometry.addEventListener('dispose',()=>disposals++); (m.material as THREE.Material).addEventListener('dispose',()=>disposals++); }
    fx.dispose(); fx.dispose(); assert.equal(disposals,meshes.length*2);
  }
});

test('ultimate transitions clear pending E particles and projectiles',()=>{
  const a=new Arena('nova',()=>.5,0,0), fx=new SkillEffects();
  a.activate(a.player); fx.ingest(a.events); fx.update(a,0,0,false);
  a.activateNuke(a.player); fx.ingest(a.events); fx.update(a,0,0,false);
  assert.equal(fx.group.visible,false);
  assert.equal((fx.group.children as THREE.InstancedMesh[]).reduce((n,m)=>n+m.count,0),0);
  fx.dispose();
});

test('equipped boost trails produce distinct visible marks beside the coil',()=>{
  for(const [style,expected] of [['original',4],['petals',1],['starlight',2]] as const){
    const arena=new Arena('ember',()=>.5,0,0),fx=new SkillEffects();
    fx.seed(arena);
    fx.setBoostTrail(style);
    arena.player.boosting=true;
    const before=JSON.stringify(arena.snakes);
    fx.update(arena,.1,.1,false);
    const meshes=fx.group.children as THREE.InstancedMesh[];
    assert.ok(meshes[expected].count>0,`${style} has its own visual mark`);
    if(style==='original'){
      const matrix=new THREE.Matrix4(),position=new THREE.Vector3();
      meshes[expected].getMatrixAt(0,matrix);position.setFromMatrixPosition(matrix);
      const point=arena.player.body[2];
      assert.ok(Math.hypot(position.x-point.x,position.z-point.z)>bodyRadiusAt(2,arena.player.body.length,arena.player.mass));
    }
    assert.equal(JSON.stringify(arena.snakes),before);
    const counts=meshes.map(mesh=>mesh.count);
    fx.update(arena,.1,0,false);
    assert.deepEqual(meshes.map(mesh=>mesh.count),counts,'pause does not emit another mark');
    fx.clear();
    assert.ok(meshes.every(mesh=>mesh.count===0));
    fx.update(arena,.2,.1,true);
    assert.ok(meshes.every(mesh=>mesh.count===0),'reduced motion removes decorative marks');
    fx.dispose();
  }
});
