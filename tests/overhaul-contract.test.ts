import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { HitstopController } from '../src/overhaul-contract';
import { CameraRig } from '../src/camera-rig';
import { animateGameplayHead, animateLobbyHero } from '../src/character-animator';
import { Arena } from '../src/simulation';
import { BoostMotion, PreviewMotion } from '../src/presentation';

test('HitstopController defaults inactive, bounds freeze duration, respects pause & reducedMotion', () => {
  const hs = new HitstopController();
  assert.equal(hs.active, false);
  assert.equal(hs.consume(1 / 60, false), false);

  hs.trigger(0.06, true);
  assert.equal(hs.active, false, 'reducedMotion suppresses hitstop');

  hs.trigger(0.5, false);
  assert.ok(hs.timeRemaining <= 0.14 + 1e-6, 'hitstop duration is upper-bounded');
  assert.equal(hs.consume(0.05, true), false, 'paused frame does not consume hitstop');
  assert.equal(hs.consume(0.05, false), true);
  hs.reset();
  assert.equal(hs.active, false);
});

test('CameraRig tracks focus, angle modes, micro-shake, impact cues, and resets cleanly', () => {
  const rig = new CameraRig();
  const cam = new THREE.PerspectiveCamera(43, 16 / 9, 0.1, 600);
  const arena = new Arena('ember', () => 0.5, 1, 0, 'endless');
  const boost = new BoostMotion();

  rig.snapFocus(10, -5);
  assert.equal(rig.focus.x, 10);
  assert.equal(rig.focus.z, -5);

  rig.setAngle('shallow');
  rig.triggerImpact({ kind: 'ki-impact', intensity: 0.8, shake: 0.4, fovKick: 3.5 }, false);
  assert.ok(rig.microShake > 0);
  assert.ok(rig.blastFovKick >= 3.5);

  rig.updateFov(cam, false, boost, false, true, 1 / 60, false);
  assert.ok(cam.fov > 43);

  rig.updateGameplayCamera(cam, arena, 1, 1.0, 1 / 60, false, false, true, boost);
  assert.ok(Number.isFinite(cam.position.x) && Number.isFinite(cam.position.y) && Number.isFinite(cam.position.z));

  rig.reset(cam);
  assert.equal(cam.fov, 43);
  assert.equal(rig.blastTrauma, 0);
  assert.equal(rig.microShake, 0);
});

test('character-animator drives lobby hero and gameplay head deterministically', () => {
  const hero = new THREE.Group();
  const head = new THREE.Group();
  const eye = new THREE.Object3D();
  hero.add(head);
  const pm = new PreviewMotion();
  pm.select();
  animateLobbyHero({ hero, heroHead: head, previewEyes: [eye], heroId: 'ember', previewMotion: pm, time: 1.2, dt: 1 / 60, reducedMotion: false });
  assert.ok(Number.isFinite(head.position.y));

  const arena = new Arena('cloud', () => 0.5, 0, 0, 'endless');
  const visual = {
    character: 'cloud' as const,
    head: new THREE.Group(),
    headOutline: new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial()),
    eyes: [new THREE.Object3D()],
    aura: new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial()),
  };
  const res = animateGameplayHead({
    visual,
    snake: arena.player,
    hasCinematic: false,
    time: 2.0,
    boostIntensity: 0.5,
    reducedMotion: false,
  });
  assert.equal(res.still, false);
  assert.ok(res.compression < 1);
  assert.equal(visual.head.visible, true);

  // Verify all sighted fighters (ember, nova, cloud) blink in gameplay; blindfolded eclipse holds 1
  for (const ch of ['ember', 'nova', 'cloud', 'eclipse'] as const) {
    const a = new Arena(ch, () => 0.5, 0, 0, 'endless');
    const eye = new THREE.Object3D();
    const vis = {
      character: ch,
      head: new THREE.Group(),
      headOutline: new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial()),
      eyes: [eye],
      aura: new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial()),
    };
    let blinked = false;
    for (let step = 0; step < 600; step++) {
      animateGameplayHead({ visual: vis, snake: a.player, hasCinematic: false, time: step * 0.02, boostIntensity: 0, reducedMotion: false });
      if (eye.scale.y < 0.5) { blinked = true; break; }
    }
    assert.equal(blinked, ch !== 'eclipse', `${ch} blink behavior mismatch`);
  }
});
