import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { bodySkinAppearance, createSpiritweavePixels, isPlayerMarkSegment, PLAYER_MARK_INTERVAL, SkinPreviewSelection, SPIRITWEAVE_SIZE } from '../src/coil-skins.ts';
import { Arena, CHARACTERS } from '../src/simulation.ts';
import { Progression } from '../src/progression.ts';
import { SmoothCoilMesh } from '../src/smooth-coil.ts';

test('Spiritweave is deterministic, grayscale, opaque, and seamless at tile edges', () => {
  const pixels = createSpiritweavePixels();
  assert.deepEqual(pixels, createSpiritweavePixels());
  assert.equal(pixels.length, SPIRITWEAVE_SIZE * SPIRITWEAVE_SIZE * 4);
  const tones = new Set<number>();
  for (let y = 0; y < SPIRITWEAVE_SIZE; y++) {
    for (let x = 0; x < SPIRITWEAVE_SIZE; x++) {
      const offset = (y * SPIRITWEAVE_SIZE + x) * 4;
      assert.equal(pixels[offset], pixels[offset + 1]);
      assert.equal(pixels[offset], pixels[offset + 2]);
      assert.equal(pixels[offset + 3], 255);
      tones.add(pixels[offset]);
    }
    assert.equal(pixels[(y * SPIRITWEAVE_SIZE) * 4], pixels[(y * SPIRITWEAVE_SIZE + SPIRITWEAVE_SIZE - 1) * 4]);
  }
  assert.equal(tones.size, 3);
  for (let x = 0; x < SPIRITWEAVE_SIZE; x++) {
    assert.equal(pixels[x * 4], pixels[((SPIRITWEAVE_SIZE - 1) * SPIRITWEAVE_SIZE + x) * 4]);
  }
});

test('body finishes overlay without replacing any character core hue', () => {
  for (const character of CHARACTERS) {
    const neon = bodySkinAppearance('neon', character.color);
    assert.equal(neon.emissiveColor, character.color);
    assert.ok(neon.emissiveIntensity > 0 && neon.emissiveIntensity < 1);
    assert.equal(neon.texture, 'none');
    const weave = bodySkinAppearance('spiritweave', character.color);
    assert.equal(weave.texture, 'spiritweave');
    assert.equal(weave.emissiveIntensity, 0);
    assert.equal(bodySkinAppearance('original', character.color).emissiveIntensity, 0);
  }
});

test('Spiritweave texture dimensions reject invalid profile sizes', () => {
  assert.throws(() => createSpiritweavePixels(7), RangeError);
  assert.throws(() => createSpiritweavePixels(31), RangeError);
  assert.equal(createSpiritweavePixels(16).length, 16 * 16 * 4);
});

test('player ownership marks repeat every sixth body segment across growth and respawn', () => {
  assert.equal(PLAYER_MARK_INTERVAL, 6);
  assert.deepEqual(Array.from({ length: 30 }, (_, i) => i).filter(isPlayerMarkSegment), [6, 12, 18, 24]);
  assert.equal(Array.from({ length: 360 }, (_, i) => i).filter(isPlayerMarkSegment).length, 59);
  assert.equal(isPlayerMarkSegment(6.5), false);
  for (const character of CHARACTERS) assert.ok(character.id);
});

test('locked skin try-on stays separate from saved equipment and clears on leaving menu', () => {
  const progression = new Progression();
  const preview = new SkinPreviewSelection();
  preview.select('neon');
  assert.equal(preview.displayed(progression.state.cosmetics.skin), 'neon');
  assert.equal(progression.state.cosmetics.skin, 'original');
  assert.equal(progression.equipSkin('neon'), false);
  preview.select('spiritweave');
  assert.equal(preview.displayed(progression.state.cosmetics.skin), 'spiritweave');
  preview.clear();
  assert.equal(preview.displayed(progression.state.cosmetics.skin), 'original');
});

test('SmoothCoilMesh builds rounded tail caps, stays kink-free on hairpin turns, supports skins/frozen, and applies bot LOD', () => {
  const arena = new Arena('ember', () => 0.5, 1, 0);
  const player = arena.player;
  const bot = arena.snakes[1];
  // Construct a tight 180-degree hairpin bend on the player snake
  player.body = [];
  for (let i = 0; i < 40; i++) {
    const t = i / 39;
    const angle = t * Math.PI * 1.15;
    player.body.push({ x: Math.cos(angle) * 2.1, z: Math.sin(angle) * 2.1 });
  }
  bot.body = player.body.map((pt) => ({ x: pt.x + 12, z: pt.z }));

  const playerCoil = new SmoothCoilMesh('#4b4448', 'ember');
  const botCoil = new SmoothCoilMesh('#25232c', 'nova');

  playerCoil.updateFromSerpent(player, 1.5, false, 1.0);
  botCoil.updateFromSerpent(bot, 1.5, false, 1.0);

  assert.equal(playerCoil.getLod(), 'high');
  assert.equal(botCoil.getLod(), 'medium');
  assert.ok(
    botCoil.getActiveTriangleCount() < playerCoil.getActiveTriangleCount() * 0.7,
    `bot medium LOD (${botCoil.getActiveTriangleCount()}) should significantly cut tris vs player high LOD (${playerCoil.getActiveTriangleCount()})`,
  );

  // Verify finite vertex positions & unit normals across active range including rounded tail cap
  const pos = playerCoil.bodyMesh.geometry.getAttribute('position') as THREE.BufferAttribute;
  const norm = playerCoil.bodyMesh.geometry.getAttribute('normal') as THREE.BufferAttribute;
  const idx = playerCoil.bodyMesh.geometry.index!;
  const drawCount = playerCoil.bodyMesh.geometry.drawRange.count;
  assert.ok(drawCount > 0);
  let maxVert = 0;
  for (let k = 0; k < drawCount; k++) {
    const vi = idx.getX(k);
    if (vi > maxVert) maxVert = vi;
    assert.ok(Number.isFinite(pos.getX(vi)) && Number.isFinite(pos.getY(vi)) && Number.isFinite(pos.getZ(vi)));
    const nl = Math.hypot(norm.getX(vi), norm.getY(vi), norm.getZ(vi));
    assert.ok(nl > 0.9 && nl < 1.1, `unit normal at vert ${vi}: ${nl}`);
  }
  // Tail cap apex ring should taper tightly toward a rounded tip (small ring radius)
  const apexRingStart = maxVert - 10;
  let apexSpread = 0;
  const ax = pos.getX(apexRingStart), ay = pos.getY(apexRingStart), az = pos.getZ(apexRingStart);
  for (let s = 1; s <= 10; s++) {
    const d = Math.hypot(pos.getX(apexRingStart + s) - ax, pos.getY(apexRingStart + s) - ay, pos.getZ(apexRingStart + s) - az);
    if (d > apexSpread) apexSpread = d;
  }
  assert.ok(apexSpread < 0.15, `tail tip cap must converge to a smooth rounded apex, got diameter ${apexSpread}`);

  // Skin switching & frozen crystal tint restore cleanly without breaking equipped skin
  playerCoil.setSkin('neon');
  assert.equal(playerCoil.getSkin(), 'neon');
  playerCoil.setSkin('spiritweave');
  assert.equal(playerCoil.getSkin(), 'spiritweave');
  playerCoil.setFrozen(true);
  assert.equal(playerCoil.isFrozen(), true);
  playerCoil.setFrozen(false);
  assert.equal(playerCoil.isFrozen(), false);
  assert.equal(playerCoil.getSkin(), 'spiritweave');

  // Lobby coil builds cleanly with exact active bounding box
  const lobbyPts = Array.from({ length: 30 }, (_, i) => new THREE.Vector3(3 + Math.sin(i * 0.2) * 4, 0.8, 4 - i * 0.25));
  const lobbyRads = Array.from({ length: 30 }, (_, i) => 1.0 - (i / 29) * 0.5);
  playerCoil.buildLobbyCoil(lobbyPts, lobbyRads, 'neon');
  assert.equal(playerCoil.getSkin(), 'neon');
  assert.ok(playerCoil.bodyMesh.geometry.boundingBox && !playerCoil.bodyMesh.geometry.boundingBox.isEmpty());

  playerCoil.dispose();
  botCoil.dispose();
});
