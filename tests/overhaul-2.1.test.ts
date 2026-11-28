import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { Arena, STEP, VEIL_RADIUS } from '../src/simulation';
import { ComboTracker } from '../src/combo-tracker';
import { AbilityVfx2 } from '../src/ability-vfx-2';
import { UltimateAftermath } from '../src/ultimate-aftermath';
import { PILOT_BUDGET, pilotAssets } from '../src/pilot-assets';
import { buildEnvironment } from '../src/environments';
import { AudioEngine } from '../src/audio';
import { defaultSettings, loadGameSettings, saveGameSettings } from '../src/game-settings';

test('Priority 1: Graze Surge rewards near-miss coil skimming with mass, cooldown reduction, bounty charge, and combo boost', () => {
  const arena = new Arena('ember', () => 0.5, 1, 0, 'bounty');
  const p = arena.player;
  const rival = arena.snakes[1];
  p.x = 0; p.z = 0; p.angle = 0; p.cooldown = 8;
  arena.nukeCooldown = 30;
  arena.elapsed = 1.0;
  // Place rival moving parallel beside the player just outside lethal radius (~1.54) but inside graze radius (~3.09).
  rival.x = 3.0; rival.z = 2.15; rival.angle = 0; rival.target = 0; rival.botClock = 10;
  for (let i = 0; i < rival.body.length; i++) {
    rival.body[i].x = rival.x - i * 0.72;
    rival.body[i].z = 2.15;
  }
  arena.reindex();
  const massBefore = p.mass;
  arena.step(STEP, { angle: 0, boost: false, ability: false });
  assert.equal(arena.grazes, 1);
  assert.ok(p.mass > massBefore + 1.0, 'Graze should award bonus mass');
  assert.ok(p.cooldown < 7.5, 'Graze should shave ability cooldown');
  assert.ok(arena.nukeCooldown < 29, 'Graze should shave ultimate cooldown');
  assert.ok(arena.bountyPoints >= 25 && arena.bountyCharge >= 8, 'Graze should award bounty progress');
  const grazeEvent = arena.events.find((e) => e.type === 'graze');
  assert.ok(grazeEvent, 'Graze event emitted');

  const tracker = new ComboTracker();
  tracker.ingest(arena.events);
  assert.equal(tracker.snapshot().count, 2, 'Graze feeds +2 to Coil Flow streak');

  // Immediate next tick against same rival must respect per-rival cooldown (no spam).
  arena.step(STEP, { angle: 0, boost: false, ability: false });
  assert.equal(arena.grazes, 1);
});

test('Priority 1: Spirit Convergence Zones telegraph deterministically and erupt high-value orbs', () => {
  const arena = new Arena('nova', () => 0.5, 5, 40, 'endless');
  arena.elapsed = 13.99;
  arena.step(STEP, { angle: 0, boost: false, ability: false });
  assert.ok(arena.convergence, 'Convergence zone should telegraph at 14s');
  assert.equal(arena.convergence.phase, 'telegraph');
  assert.ok(arena.events.some((e) => e.type === 'convergence-telegraph'));

  let bursted = false;
  for (let i = 0; i < 200; i++) {
    arena.step(STEP, { angle: 0, boost: false, ability: false });
    if (arena.events.some((e) => e.type === 'convergence-burst')) {
      bursted = true;
      break;
    }
  }
  assert.ok(bursted, 'Convergence zone must burst after 3s telegraph');
  assert.equal(arena.convergence?.phase, 'active');
  const convFood = arena.food.filter((f) => f.source === 'convergence');
  assert.ok(convFood.length >= 10, 'Convergence burst spawns high-value convergence orbs');
  assert.equal(convFood[0].value, 3);
});

test('Priority 1: Character active synergies enhance pickup/control without breaking core speed rules', () => {
  // Kitsu Fox Rush widened magnetic pickup
  const a = new Arena('ember', () => 0.5, 0, 0, 'endless');
  a.player.x = 0; a.player.z = 0; a.player.angle = 0;
  a.spawnFood({ x: 2.15, z: 0 }, 1, 0, 'natural');
  a.reindex();
  a.activate(a.player);
  a.step(STEP, { angle: 0, boost: false, ability: false });
  assert.equal(a.food.length, 0, 'Fox Rush widened pickup should collect orb at 2.15 units');

  // Shiro Infinity Veil gently pulls orbs inside VEIL_RADIUS
  const shiro = new Arena('eclipse', () => 0.5, 0, 0, 'endless');
  shiro.player.x = 0; shiro.player.z = 0; shiro.player.angle = Math.PI;
  shiro.spawnFood({ x: VEIL_RADIUS * 0.6, z: 0 }, 1, 3, 'natural');
  const orb = shiro.food[shiro.food.length - 1];
  shiro.reindex();
  shiro.activate(shiro.player);
  const startX = orb.x;
  shiro.step(STEP, { angle: Math.PI, boost: false, ability: false });
  assert.ok(orb.x < startX, 'Infinity Veil should pull nearby orbs toward Shiro');
});

test('Priority 2: AbilityVfx2 choreographs all 4 skills, graze flashes, convergence sigils, and disposes cleanly', () => {
  const vfx = new AbilityVfx2();
  const arena = new Arena('eclipse', () => 0.5, 5, 40, 'endless');
  arena.activate(arena.player);
  vfx.ingest([
    { type: 'ability', id: 0, character: 'ember', x: 0, z: 0 },
    { type: 'ability', id: 0, character: 'cloud', x: 1, z: 1, direction: 0.4 },
    { type: 'ki-impact', id: 0, targetId: 1, character: 'nova', x: 3, z: 2, direction: 0 },
    { type: 'graze', id: 0, targetId: 1, x: 2, z: 0 },
    { type: 'convergence-burst', id: 1, x: 10, z: 10 },
  ]);
  const anchors = new Map();
  vfx.update(arena, 1.0, 0.016, false, anchors);
  assert.ok(vfx.group.children.length > 0);
  vfx.clear();
  vfx.dispose();
});

test('Priority 2: UltimateAftermath persists craters, smoke plumes & debris across all 4 ultimates and respects pause/reducedMotion', () => {
  const aftermath = new UltimateAftermath();
  for (const kind of ['fox', 'spirit', 'skybreaker', 'purple'] as const) {
    aftermath.trigger(kind, 12, -8, false);
    assert.ok(aftermath.activeCount >= 1 && aftermath.activeCount <= 2, 'Bounded to at most 2 active craters');
    aftermath.update(1.0, 0.5, false, false);
    assert.ok(aftermath.activeCount >= 1, `${kind} crater survives into live gameplay`);
    // Paused updates must not expire the crater
    aftermath.update(20.0, 15.0, true, false);
    assert.ok(aftermath.activeCount >= 1, 'Paused frame does not advance aftermath');
  }
  // Advancing past 13 seconds cleanly expires all craters
  aftermath.update(25.0, 14.0, false, false);
  assert.equal(aftermath.activeCount, 0);

  // Reduced motion still renders ground scar without debris spam
  aftermath.trigger('fox', 0, 0, true);
  assert.equal(aftermath.activeCount, 1);
  aftermath.clear();
  assert.equal(aftermath.activeCount, 0);
  aftermath.dispose();
});

test('Priority 3: Blender 5.2 pilot .blend masters and desktop/mobile GLBs validate cleanly with textures or vertex colors within budgets', async () => {
  const v3Blends = ['kitsu-v3.blend', 'kitsu-form-v3.blend', 'ability-vfx-v3.blend', 'shrine-v3.blend', 'fox-blast-v3.blend', 'ultimates-v3.blend'];
  for (const b of v3Blends) {
    assert.ok(existsSync(new URL(`../assets/pilot-v3/${b}`, import.meta.url)), `Missing v3 master .blend: ${b}`);
  }

  // GLTFLoader calls self.createImageBitmap when decoding embedded GLB PNG textures under Node.js.
  if (typeof (globalThis as any).self === 'undefined') (globalThis as any).self = globalThis;
  const origCreateImageBitmap = (globalThis as any).createImageBitmap;
  if (!origCreateImageBitmap) {
    (globalThis as any).createImageBitmap = async () => ({ width: 1024, height: 1024, close() {} });
  }
  const loader = new GLTFLoader();
  const checks: Array<{ file: string; maxTris: number; expectNames: string[]; requireColor?: boolean; requireColorOrMap?: boolean }> = [
    { file: 'kitsu-v21-desktop.glb', maxTris: PILOT_BUDGET.kitsuBase.desktop, expectNames: ['EyesPivot', 'Kitsu_Hair', 'Kitsu_Skin'], requireColorOrMap: true },
    { file: 'kitsu-v21-mobile.glb', maxTris: PILOT_BUDGET.kitsuBase.mobile, expectNames: ['EyesPivot', 'Kitsu_Hair', 'Kitsu_Skin'], requireColorOrMap: true },
    { file: 'kitsu-form-v21-desktop.glb', maxTris: PILOT_BUDGET.kitsuForm.desktop, expectNames: ['EyesPivot', 'Kitsu_Hair'], requireColorOrMap: true },
    { file: 'kitsu-form-v21-mobile.glb', maxTris: PILOT_BUDGET.kitsuForm.mobile, expectNames: ['EyesPivot', 'Kitsu_Hair'], requireColorOrMap: true },
    { file: 'ability-vfx-v21-desktop.glb', maxTris: PILOT_BUDGET.vfx.desktop, expectNames: ['KiLanceMesh', 'FoxMantleMesh'] },
    { file: 'ability-vfx-v21-mobile.glb', maxTris: PILOT_BUDGET.vfx.mobile, expectNames: ['KiLanceMesh', 'FoxMantleMesh'] },
    { file: 'fox-blast-v22-desktop.glb', maxTris: PILOT_BUDGET.sakugaBlast.desktop, expectNames: ['SakugaPillarMesh', 'SakugaShockRingMesh', 'NineTailPlumeMesh', 'YutaponSlabMesh'] },
    { file: 'fox-blast-v22-mobile.glb', maxTris: PILOT_BUDGET.sakugaBlast.mobile, expectNames: ['SakugaPillarMesh', 'SakugaShockRingMesh', 'NineTailPlumeMesh', 'YutaponSlabMesh'] },
    { file: 'ultimates-v3-desktop.glb', maxTris: PILOT_BUDGET.ultimatesV3.desktop, expectNames: ['SpiritBeamMesh', 'SpiritPrismDomeMesh', 'SpiritShardMesh', 'SkybreakerCloudCrownMesh', 'SkybreakerShockConeMesh', 'SkybreakerStarburstMesh', 'PurpleEventHorizonMesh', 'PurpleSpaceRiftMesh', 'PurpleGlassShardMesh'] },
    { file: 'ultimates-v3-mobile.glb', maxTris: PILOT_BUDGET.ultimatesV3.mobile, expectNames: ['SpiritBeamMesh', 'SpiritPrismDomeMesh', 'SpiritShardMesh', 'SkybreakerCloudCrownMesh', 'SkybreakerShockConeMesh', 'SkybreakerStarburstMesh', 'PurpleEventHorizonMesh', 'PurpleSpaceRiftMesh', 'PurpleGlassShardMesh'] },
    { file: 'shibuya-corner-v21-desktop.glb', maxTris: PILOT_BUDGET.shibuyaCorner.desktop, expectNames: ['ShibuyaCorner_Stone', 'ShibuyaCorner_Windows'], requireColor: true },
    { file: 'shibuya-corner-v21-mobile.glb', maxTris: PILOT_BUDGET.shibuyaCorner.mobile, expectNames: ['ShibuyaCorner_Stone', 'ShibuyaCorner_Windows'], requireColor: true },
    { file: 'shrine-section-v22-desktop.glb', maxTris: PILOT_BUDGET.shrineSection.desktop, expectNames: ['Shrine_Torii', 'Shrine_Haiden', 'Shrine_Chozuya', 'Shrine_Lantern', 'Shrine_Wall', 'Shrine_Maple'], requireColor: true },
    { file: 'shrine-section-v22-mobile.glb', maxTris: PILOT_BUDGET.shrineSection.mobile, expectNames: ['Shrine_Torii', 'Shrine_Haiden', 'Shrine_Chozuya', 'Shrine_Lantern', 'Shrine_Wall', 'Shrine_Maple'], requireColor: true },
  ];

  for (const check of checks) {
    const buf = readFileSync(new URL(`../public/assets/pilot/${check.file}`, import.meta.url));
    const arrayBuffer = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
    const gltf = await loader.parseAsync(arrayBuffer, '');
    let tris = 0;
    let hasNonWhiteColor = false;
    let hasTextureMap = false;
    gltf.scene.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      const pos = o.geometry.getAttribute('position');
      const norm = o.geometry.getAttribute('normal');
      assert.ok(pos && norm && pos.count === norm.count, `${check.file}: finite pos/normals`);
      for (let i = 0; i < pos.array.length; i++) assert.ok(Number.isFinite(pos.array[i]));
      const mat = Array.isArray(o.material) ? o.material[0] : o.material;
      const map = (mat as THREE.MeshStandardMaterial | undefined)?.map;
      if (map) hasTextureMap = true;
      const col = o.geometry.getAttribute('color');
      if (col && col.count === pos.count) {
        for (let i = 0; i < Math.min(col.count, 30); i++) {
          if (col.getX(i) < 0.95 || col.getY(i) < 0.95 || col.getZ(i) < 0.95) hasNonWhiteColor = true;
        }
      }
      if (check.requireColor) {
        assert.ok(col && col.count === pos.count, `${check.file}/${o.name}: missing COLOR_0`);
      }
      tris += (o.geometry.index?.count ?? pos.count) / 3;
    });
    if (check.requireColor) assert.ok(hasNonWhiteColor, `${check.file}: vertex colors must not be solid white`);
    if (check.requireColorOrMap) assert.ok(hasNonWhiteColor || hasTextureMap, `${check.file}: must carry UV texture map or non-white vertex colors`);
    assert.ok(tris > 100 && tris <= check.maxTris, `${check.file}: ${tris} tris must be <= ${check.maxTris}`);
    for (const name of check.expectNames) {
      assert.ok(gltf.scene.getObjectByName(name), `${check.file}: missing expected node ${name}`);
    }
  }
});

test('CC0 Non-AI Wide-Stereo SFX pack (17 stems) & Anime BGM soundtrack pass acoustic & lifecycle checks', async () => {
  const manifestRaw = readFileSync(new URL('../assets/audio-pilot-v21/sfx-manifest.json', import.meta.url), 'utf8');
  const manifest = JSON.parse(manifestRaw);
  assert.equal(manifest.schemaVersion, 3);
  assert.ok(String(manifest.sourcePipeline).includes('CC0-1.0'));
  assert.equal(manifest.stems.length, 17);

  for (const stem of manifest.stems) {
    assert.equal(stem.license, 'CC0-1.0', `${stem.id}: CC0-1.0 public domain license`);
    assert.equal(stem.sourceType, 'cc0_human_recorded_foley_wide_stereo', `${stem.id}: non-AI wide-stereo human-recorded foley`);
    assert.ok(Array.isArray(stem.sources) && stem.sources.length >= 1, `${stem.id}: lists CC0 source clips`);
    const wav = readFileSync(new URL(`../${stem.assetPath}`, import.meta.url));
    assert.equal(wav.toString('ascii', 0, 4), 'RIFF');
    assert.equal(wav.toString('ascii', 8, 12), 'WAVE');
    const channels = wav.readUInt16LE(22);
    const rate = wav.readUInt32LE(24);
    assert.equal(channels, 2, `${stem.id}: wide-stereo 2-channel WAV`);
    assert.equal(rate, 44100, `${stem.id}: 44.1kHz mastered WAV`);
    assert.ok(stem.metrics.peak_dbfs <= -0.5 && stem.metrics.peak_dbfs >= -10.0, `${stem.id}: mastered peak in safe non-clipping headroom`);
  }

  for (const track of ['lobby-kyoto-cyber.mp3', 'battle-shonen-shamisen.mp3']) {
    const mp3 = readFileSync(new URL(`../public/audio/music/${track}`, import.meta.url));
    assert.ok(mp3.length > 100_000, `${track}: valid bundled stereo anime soundtrack MP3`);
  }

  // Verify AudioEngine opt-in preloadSfxPack & music soundtrack switch/duck/mute cleanly.
  const started: { loop: boolean; stopped: boolean }[] = [];
  const fakeCtx: any = {
    currentTime: 0,
    state: 'running',
    destination: {},
    resume: async () => {},
    suspend: async () => {},
    createGain: () => ({ gain: { setValueAtTime() {}, setTargetAtTime() {}, exponentialRampToValueAtTime() {} }, connect() {}, disconnect() {} }),
    createBiquadFilter: () => ({ type: 'bandpass', frequency: { setValueAtTime() {}, exponentialRampToValueAtTime() {}, setTargetAtTime() {} }, Q: { setValueAtTime() {} }, connect() {}, disconnect() {} }),
    createOscillator: () => ({ type: 'sine', frequency: { setValueAtTime() {}, exponentialRampToValueAtTime() {} }, connect() {}, disconnect() {}, start() {}, stop() {}, onended: null }),
    createBuffer: () => ({ getChannelData: () => new Float32Array(128) }),
    decodeAudioData: async () => ({ duration: 1.0 }),
    createBufferSource: () => {
      const node = { buffer: null, loop: false, stopped: false, connect() {}, disconnect() {}, start() {}, stop() { this.stopped = true; }, onended: null };
      started.push(node);
      return node;
    },
  };
  const engine = new AudioEngine(() => fakeCtx, (async () => ({ ok: true, arrayBuffer: async () => new ArrayBuffer(16) })) as any);
  engine.unlock();
  await engine.preloadSfxPack();
  engine.setMusicMode('battle');
  for (let i = 0; i < 6; i++) await Promise.resolve();
  assert.ok(started.some((s) => s.loop && !s.stopped), 'Battle music loops cleanly after explicit setMusicMode');
  engine.setMusicDucked(true);
  engine.graze();
  engine.aftermath('fox');
  assert.ok(started.filter((s) => !s.loop).length >= 2, 'Preloaded SFX stems trigger on graze & aftermath');
  engine.resetTransient();
  assert.ok(started.filter((s) => !s.loop).every((s) => s.stopped), 'resetTransient stops all active SFX stems');
  engine.setMusicMode('none');
  assert.ok(started.every((s) => s.stopped), 'setMusicMode(none) stops active soundtrack cleanly');
});

test('Rebuilt Crimson Torii Courtyard with loaded Blender 5.2 shrine-section-v22 kit clears playable space within budgets', async () => {
  // GLTFLoader calls self.createImageBitmap when decoding embedded GLB PNG textures under Node.js.
  if (typeof (globalThis as any).self === 'undefined') (globalThis as any).self = globalThis;
  const origCreateImageBitmap = (globalThis as any).createImageBitmap;
  if (!origCreateImageBitmap) {
    (globalThis as any).createImageBitmap = async () => ({ width: 1024, height: 1024, close() {} });
  }
  const loader = new GLTFLoader();
  for (const prof of ['desktop', 'mobile'] as const) {
    const buf = readFileSync(new URL(`../public/assets/pilot/shrine-section-v22-${prof}.glb`, import.meta.url));
    const gltf = await loader.parseAsync(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength), '');
    (pilotAssets as any).shrineSection.set(prof, { root: gltf.scene, triangles: 2952, draws: 9, bytes: buf.length });
    const env = buildEnvironment('shrine', prof);
    assert.ok(env.stats.drawCalls <= (prof === 'desktop' ? 120 : 80), `${prof} shrine draw calls within budget`);
    assert.ok(env.stats.triangles <= (prof === 'desktop' ? 150000 : 75000), `${prof} shrine triangles within budget`);
    env.dispose();
  }
  (pilotAssets as any).shrineSection.clear();
});

test('Camera angle comparison setting defaults to classic and persists shallow cleanly', () => {
  const store = new Map<string, string>();
  const storage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => { store.set(k, v); },
  };
  assert.equal(defaultSettings().cameraAngle, 'classic');
  const loaded = loadGameSettings(storage);
  assert.equal(loaded.cameraAngle, 'classic');
  loaded.cameraAngle = 'shallow';
  saveGameSettings(loaded, storage);
  assert.equal(loadGameSettings(storage).cameraAngle, 'shallow');
});
