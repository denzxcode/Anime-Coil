import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { clampProgress } from '../src/loading-screen.ts';
import { ComboTracker, COMBO_WINDOW, comboTierFor } from '../src/combo-tracker.ts';
import { buildEnvironment } from '../src/environments.ts';
import { PROFILES } from '../src/worlds/types.ts';
import { AudioEngine } from '../src/audio.ts';
import { Leaderboard } from '../src/hud-feedback.ts';
import { HudMotion } from '../src/presentation.ts';
import { ui } from '../src/ui.ts';

test('kinetic loader progress clamps invalid and out-of-range values', () => {
  assert.equal(clampProgress(-0.5), 0);
  assert.equal(clampProgress(0.42), 0.42);
  assert.equal(clampProgress(2.4), 1);
  assert.equal(clampProgress(Number.NaN), 0);
  assert.equal(clampProgress(Number.POSITIVE_INFINITY), 0);
});

test('lobby markup contains no AI webp illustrations and includes both arenas and combo HUD', () => {
  assert.equal(ui.includes('/art/ember.webp'), false);
  assert.equal(ui.includes('/art/nova.webp'), false);
  assert.equal(ui.includes('/art/cloud.webp'), false);
  assert.equal(ui.includes('/art/eclipse.webp'), false);
  assert.ok(ui.includes('data-arena="shibuya"'));
  assert.ok(ui.includes('data-arena="shrine"'));
  assert.ok(ui.includes('id="combo-hud"'));
  assert.ok(ui.includes('id="result-combo"'));
});

test('ComboTracker builds streaks, emits tier-ups, decays when unpaused, and resets on death', () => {
  const tracker = new ComboTracker();
  assert.equal(tracker.snapshot().count, 0);
  assert.equal(tracker.snapshot().tier, 'none');

  const r1 = tracker.ingest([
    { type: 'collect', id: 0, x: 0, z: 0, source: 'natural' },
    { type: 'collect', id: 0, x: 1, z: 0, source: 'drop' },
  ]);
  assert.equal(r1.streak, 3);
  assert.equal(r1.dropCollected, true);
  assert.equal(r1.tierUp, 'flow');
  assert.equal(tracker.snapshot().label, 'COIL FLOW');

  // Paused updates must not decay active combo
  tracker.update(5, true);
  assert.equal(tracker.snapshot().count, 3);

  // Eliminations boost streak +3 and advance tier
  const r2 = tracker.ingest([
    { type: 'player-elimination', id: 1, x: 4, z: 4, sequence: 1 },
    { type: 'collect', id: 0, x: 2, z: 0, source: 'natural' },
  ]);
  assert.equal(r2.streak, 7);
  assert.equal(r2.tierUp, 'surge');
  assert.equal(comboTierFor(24).tier, 'transcendent');

  // Death clears current streak while retaining peak
  tracker.ingest([{ type: 'death', id: 0, x: 0, z: 0 }]);
  assert.equal(tracker.snapshot().count, 0);
  assert.equal(tracker.snapshot().peak, 7);

  // Decay clears streak after COMBO_WINDOW
  tracker.ingest([{ type: 'collect', id: 0, x: 0, z: 0, source: 'natural' }]);
  tracker.update(COMBO_WINDOW + 0.1, false);
  assert.equal(tracker.snapshot().count, 0);
});

test('Crimson Torii Courtyard stays within desktop and mobile budgets, animates embers, and disposes cleanly', () => {
  for (const profile of ['desktop', 'mobile'] as const) {
    const env = buildEnvironment('shrine', profile);
    const limits = PROFILES[profile];
    assert.ok(env.stats.drawCalls <= limits.maxCalls, `${profile} draws ${env.stats.drawCalls} <= ${limits.maxCalls}`);
    assert.ok(env.stats.triangles <= limits.maxTriangles, `${profile} tris ${env.stats.triangles} <= ${limits.maxTriangles}`);
    assert.ok(env.stats.materials <= 32, `${profile} materials ${env.stats.materials} <= 32`);
    assert.ok(env.landmarks.length >= 20);

    const embers = env.group.getObjectByName('ambient-particles') as THREE.Points;
    assert.ok(embers, 'shrine ambient embers exist');
    env.update({ time: 1.5, dt: 1 / 60, camera: { x: 0, z: 0 }, focus: { x: 15, z: -10 }, mode: 'game', paused: false, reducedMotion: false });
    assert.equal(embers.visible, true);
    assert.equal(embers.geometry.boundingSphere!.center.x, 15);

    env.update({ time: 2.0, dt: 1 / 60, camera: { x: 0, z: 0 }, focus: { x: 15, z: -10 }, mode: 'game', paused: false, reducedMotion: true });
    assert.equal(embers.visible, false);

    env.dispose();
    assert.equal(env.group.children.length, 0);
  }
});

test('AudioEngine pentatonic collect, loading cues, and arena ambience honor mute and lifecycle', () => {
  class Param {
    value = 1;
    setTargetAtTime(v: number) { this.value = v; }
    setValueAtTime(v: number) { this.value = v; }
    exponentialRampToValueAtTime(v: number) { this.value = v; }
  }
  class MockNode {
    gain = new Param();
    frequency = new Param();
    threshold = new Param();
    knee = new Param();
    ratio = new Param();
    attack = new Param();
    release = new Param();
    started = false;
    stopped = false;
    disconnected = false;
    loop = false;
    type = 'sine';
    buffer: unknown;
    onended: (() => void) | null = null;
    connect() {}
    disconnect() { this.disconnected = true; }
    start() { this.started = true; }
    stop() { this.stopped = true; this.onended?.(); }
  }
  const ctx = {
    currentTime: 2,
    sampleRate: 44100,
    destination: {},
    state: 'running',
    sources: [] as MockNode[],
    oscillators: [] as MockNode[],
    createGain: () => new MockNode(),
    createDynamicsCompressor: () => new MockNode(),
    createBufferSource() { const n = new MockNode(); this.sources.push(n); return n; },
    createOscillator() { const n = new MockNode(); this.oscillators.push(n); return n; },
    createBiquadFilter: () => new MockNode(),
    createBuffer: (_c: number, len: number) => ({ getChannelData: () => new Float32Array(len) }),
    decodeAudioData: async () => ({ duration: 1 }),
    resume: async () => {},
    suspend: async () => {},
  };
  const audio = new AudioEngine(
    () => ctx as unknown as AudioContext,
    (async () => ({ ok: true, arrayBuffer: async () => new ArrayBuffer(8) })) as unknown as typeof fetch,
  );
  audio.unlock();
  assert.equal(ctx.sources.length, 0, 'unlock never starts ambience');

  audio.loadingCue('ready');
  assert.ok(ctx.oscillators.length >= 2);

  const beforeCollect = ctx.oscillators.length;
  audio.collect(4, true);
  assert.ok(ctx.oscillators.length > beforeCollect);

  audio.setAmbience(true, 'shibuya');
  assert.equal(ctx.sources.filter(s => s.loop && !s.stopped).length, 1);

  audio.setAmbience(true, 'shrine');
  assert.equal(ctx.sources.filter(s => s.loop && !s.stopped).length, 1);

  audio.enabled = false;
  assert.equal(ctx.sources.filter(s => s.loop && !s.stopped).length, 0);
});

test('Leaderboard rank swap uses horizontal translateX rather than overlapping translateY', () => {
  const frames: Keyframe[][] = [];
  const makeNode = (tag: string) => {
    const el: any = {
      tagName: tag,
      className: '',
      textContent: '',
      children: [] as any[],
      append(...nodes: any[]) { this.children.push(...nodes); },
      insertBefore(node: any, ref: any) {
        const idx = this.children.indexOf(node);
        if (idx >= 0) this.children.splice(idx, 1);
        const refIdx = ref ? this.children.indexOf(ref) : -1;
        if (refIdx >= 0) this.children.splice(refIdx, 0, node);
        else this.children.push(node);
      },
      remove() {},
      get firstElementChild() { return this.children[0] ?? null; },
      getBoundingClientRect: () => ({ height: 22 }),
      animate(k: Keyframe[]) { frames.push(k); return { currentTime: 0, pause() {}, cancel() {} }; },
    };
    return el;
  };
  const root = makeNode('div');
  root.ownerDocument = { createElement: (tag: string) => makeNode(tag) };
  const motion = new HudMotion();
  const board = new Leaderboard(root, motion);
  board.update([{ id: 1, name: 'A', mass: 30 }, { id: 2, name: 'B', mass: 20 }]);
  board.update([{ id: 2, name: 'B', mass: 35 }, { id: 1, name: 'A', mass: 30 }]);
  assert.ok(frames.length >= 2);
  for (const seq of frames) {
    assert.ok(String(seq[0].transform).includes('translateX'));
    assert.equal(String(seq[0].transform).includes('translateY'), false);
  }
});
