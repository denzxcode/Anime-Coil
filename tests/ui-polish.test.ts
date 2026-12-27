import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { HudLifetime, HudMotion, HUD_MODE_LABELS, MATCH_HINT_DURATION, PreviewMotion, previewBlink, UI_ACCENTS } from '../src/presentation.ts';
import { arenaBadgeLabel, CombatMicroFeedback, combatCueFromEvents } from '../src/hud-feedback.ts';
import { ui } from '../src/ui.ts';
import { createHead } from '../src/models.ts';
import { CHARACTERS } from '../src/simulation.ts';

test('opening hint fades after four active seconds, freezes on pause, and returns on restart', () => {
  const life = new HudLifetime();
  life.start();
  assert.equal(MATCH_HINT_DURATION, 4);
  const frame = { time: 0, dt: .1, paused: false, reducedMotion: false };
  for (let i = 0; i < 35; i++) life.update(frame);
  assert.ok(life.hintOpacity > 0 && life.hintOpacity < 1);
  const hint = life.hintRemaining;
  life.update({ ...frame, dt: 10, paused: true });
  assert.equal(life.hintRemaining, hint);
  for (let i = 0; i < 5; i++) life.update({ ...frame, reducedMotion: true });
  assert.equal(life.hintOpacity, 0);
  life.start(); assert.equal(life.hintOpacity, 1);
  life.dismissHint(); assert.equal(life.hintOpacity, 0);
  life.clear(); assert.equal(life.hintRemaining, 0);
});

test('all mode labels stay inside the Energy card with stable mode IDs', () => {
  assert.deepEqual(HUD_MODE_LABELS, { endless: 'ENDLESS', sprint: '3-MINUTE SPRINT', bounty: 'BOUNTY HUNT', practice: 'GUIDED PRACTICE' });
  const scoreStart = ui.indexOf('class="hud-score"');
  const mode = ui.indexOf('id="hud-mode"');
  const right = ui.indexOf('class="hud-right"');
  assert.ok(scoreStart < mode && mode < right);
  assert.equal(ui.includes('class="hud-center"'), false);
});

test('preview reactions replace previous selections and clear for reduced motion', () => {
  const motion = new PreviewMotion();
  motion.select(); motion.update(.1, false); assert.ok(motion.reaction > 0);
  const strength = motion.reaction;
  motion.update(0, false); assert.equal(motion.reaction, strength);
  motion.select(); assert.equal(motion.reaction, 0);
  motion.update(.1, false); assert.equal(motion.reaction, strength);
  motion.update(0, true); assert.equal(motion.reaction, 0);
  motion.select(); motion.update(.2, false); motion.reset(); assert.equal(motion.reaction, 0);
});

test('blinks are bounded, disabled for Shiro and reduced motion, and never change shared models', () => {
  for (const { id } of CHARACTERS) {
    for (let i = 0; i < 1000; i++) {
      const blink = previewBlink(i / 100, id, false);
      assert.ok(blink >= .08 && blink <= 1);
      assert.equal(previewBlink(i / 100, id, true), 1);
      if (id === 'eclipse') assert.equal(blink, 1);
    }
    const a = createHead(id), b = createHead(id);
    const eyeA = a.children.find(n => n.userData.previewEye)!;
    const eyeB = b.children.find(n => n.userData.previewEye)!;
    assert.notEqual(eyeA, eyeB);
    eyeA.scale.y = .08;
    assert.equal(eyeB.scale.y, 1);
  }
});

test('selection feedback replaces handles, caps scale, and honors reduced motion', () => {
  const keys: Keyframe[][] = [];
  const animations: { cancelled: boolean }[] = [];
  const node = { animate(frames: Keyframe[]) {
    keys.push(frames);
    const handle = { cancelled: false, currentTime: 0, pause() {}, cancel() { this.cancelled = true; } };
    animations.push(handle); return handle;
  } } as unknown as HTMLElement;
  const motion = new HudMotion();
  motion.selection(node); motion.selection(node);
  assert.equal(motion.count, 1); assert.equal(animations[0].cancelled, true);
  assert.equal(keys[0][1].transform, 'scale(1.04)');
  motion.update({ time: 1, dt: .1, paused: false, reducedMotion: true });
  motion.selection(node); assert.equal(motion.count, 0);
});

test('each stable character ID has a distinct complete UI accent', () => {
  assert.equal(new Set(CHARACTERS.map(c => UI_ACCENTS[c.id].ink)).size, 4);
  for (const { id } of CHARACTERS) for (const color of Object.values(UI_ACCENTS[id])) assert.match(color, /^#[0-9a-f]{6}$/);
});

test('header arena badge switches dynamically and overhaul CSS protects sightlines & distinct ultimate cards', () => {
  assert.equal(arenaBadgeLabel('shibuya'), 'NEO-SHIBUYA');
  assert.equal(arenaBadgeLabel('shrine'), 'CRIMSON TORII');
  assert.ok(ui.includes('id="brand-arena-tag"'));
  assert.ok(ui.includes('class="brand-arena-shibuya">NEO-SHIBUYA'));
  assert.ok(ui.includes('class="brand-arena-shrine">CRIMSON TORII'));
  assert.ok(ui.includes('class="cinema-title-frame"'));
  assert.ok(ui.includes('id="combat-feedback"'));

  const css = readFileSync(new URL('../src/overhaul.css', import.meta.url), 'utf8');
  assert.match(css, /#skill-visual\s*\{[\s\S]*left:\s*max\(20px/);
  assert.match(css, /#cinematic\.fox\s+#cinema-stage::before/);
  assert.match(css, /#cinematic\.spirit\s+#cinema-stage::before/);
  assert.match(css, /#cinematic\.skybreaker\s+#cinema-stage::before/);
  assert.match(css, /#cinematic\.purple\s+#cinema-stage::before/);
  assert.match(css, /\.settings-sheet\s+\.settings-section\s+\.settings-reset/);
  assert.match(css, /:root\[data-theme\]\s+\.joystick\s*\{[\s\S]*bottom:\s*calc\(52px/);
  assert.match(css, /#menu:has\(\.arena-choice\[data-arena="shrine"\]\[aria-pressed="true"\]\)\s+\.brand-arena-shrine/);
});

test('CombatMicroFeedback consumes GameEventFeelFields cleanly and respects pause & suppression', () => {
  const fb = new CombatMicroFeedback();
  assert.equal(fb.active, false);

  const wallSlam = combatCueFromEvents([
    { type: 'ki-impact', id: 0, targetId: 2, x: 5, z: 5, intensity: 1.35, knockbackStrength: 1.4, tag: 'wall-slam' },
  ]);
  assert.equal(wallSlam?.kind, 'knockback');
  assert.equal(wallSlam?.label, 'WALL SLAM');

  const multi = fb.ingest([
    { type: 'player-elimination', id: 1, x: 0, z: 0, sequence: 1, intensity: 1.1 },
    { type: 'player-elimination', id: 2, x: 2, z: 0, sequence: 2, intensity: 1.2 },
  ]);
  assert.equal(multi?.kind, 'multi-ko');
  assert.equal(multi?.label, 'DOUBLE KO');
  assert.equal(fb.active, true);

  // Lower-priority hit-confirm does not overwrite an active multi-KO banner.
  assert.equal(fb.ingest([{ type: 'ki-impact', id: 0, targetId: 3, x: 0, z: 0 }]), null);

  // Pausing freezes the banner timer.
  fb.update({ dt: 0.1, paused: false });
  const opacityActive = fb.opacity;
  assert.ok(opacityActive > 0);
  fb.update({ dt: 0.1, paused: true });
  assert.equal(fb.opacity, opacityActive);

  // Suppression during cinematics clears immediately.
  fb.update({ dt: 0.05, paused: false }, true);
  assert.equal(fb.active, false);

  // Non-impact casts use crisp accurate subtitles and never print "IMPACT".
  const kiFire = combatCueFromEvents([{ type: 'ki-launch', id: 0, x: 0, z: 0, tag: 'ki-launch' }]);
  assert.deepEqual({ label: kiFire?.label, sub: kiFire?.sub }, { label: 'KI CANNON', sub: 'FIRE' });
  const whipCast = combatCueFromEvents([{ type: 'ability', id: 0, x: 0, z: 0, tag: 'elastic-twist' }]);
  assert.deepEqual({ label: whipCast?.label, sub: whipCast?.sub }, { label: 'ELASTIC TWIST', sub: 'WHIP ACTIVE' });
  const veilCast = combatCueFromEvents([{ type: 'ability', id: 0, x: 0, z: 0, tag: 'infinity-veil' }]);
  assert.deepEqual({ label: veilCast?.label, sub: veilCast?.sub }, { label: 'INFINITY VEIL', sub: 'DOMAIN' });
  const rushCast = combatCueFromEvents([{ type: 'ability', id: 0, x: 0, z: 0, tag: 'fox-rush' }]);
  assert.deepEqual({ label: rushCast?.label, sub: rushCast?.sub }, { label: 'FOX RUSH', sub: 'SURGE' });
  const rivalKiHit = combatCueFromEvents([{ type: 'ki-impact', id: 3, targetId: 0, x: 0, z: 0, tag: 'ki-impact' }]);
  assert.deepEqual({ label: rivalKiHit?.label, sub: rivalKiHit?.sub }, { label: 'KI HIT', sub: 'STAGGERED' });

  // Fox ultimate title uses vivid solid gold foreground (never darkened transparent background-clip).
  const css = readFileSync(new URL('../src/overhaul.css', import.meta.url), 'utf8');
  assert.match(css, /#cinematic\.fox\s+#cinema-name\s*\{[\s\S]*color:\s*#fff3c9;/);
});
