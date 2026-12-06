import * as THREE from 'three';
import {
  CHARACTERS,
  KI_CHARGE,
  VEIL_RADIUS,
  angleDelta,
  serpentScale,
  type CharacterId,
  type Serpent,
} from './simulation';
import { breathing, previewBlink, type PreviewMotion } from './presentation';
import { gear5Expression } from './skybreaker';
import type { AnimatedHeadVisual, CharacterAnimResult } from './overhaul-contract';

export interface LobbyHeroAnimParams {
  hero: THREE.Group;
  heroHead: THREE.Group | null;
  previewEyes: readonly THREE.Object3D[];
  heroId: CharacterId;
  previewMotion: PreviewMotion;
  time: number;
  dt: number;
  reducedMotion: boolean;
}

/**
 * Drives lobby showcase idle bobbing, character-distinct breathing/sway, blinking on all fighters,
 * selection reaction, outline sync, and gentle showcase rotation.
 */
export function animateLobbyHero(params: LobbyHeroAnimParams): void {
  const { hero, heroHead, previewEyes, heroId, previewMotion, time, dt, reducedMotion } = params;
  if (heroHead) {
    previewMotion.update(dt, reducedMotion);
    const reaction = previewMotion.reaction;
    for (const eye of previewEyes) eye.scale.y = previewBlink(time + 1.2, heroId, reducedMotion);

    const idle =
      heroId === 'ember' ? 2.45 : heroId === 'cloud' ? 2.15 : heroId === 'nova' ? 1.5 : 1.05;
    const bobAmp =
      heroId === 'eclipse' ? 0.085 : heroId === 'cloud' ? 0.075 : heroId === 'ember' ? 0.068 : 0.055;
    const secondaryWave = reducedMotion ? 0 : Math.sin(time * idle * 0.5 + 0.8) * 0.018;

    heroHead.position.y =
      1 + (reducedMotion ? 0 : Math.sin(time * idle) * bobAmp + secondaryWave + reaction * 0.13);

    const idlePitch =
      reducedMotion
        ? 0
        : heroId === 'ember'
          ? Math.sin(time * idle) * 0.025
          : heroId === 'nova'
            ? Math.sin(time * idle - 0.5) * 0.02
            : heroId === 'cloud'
              ? Math.sin(time * idle * 1.1) * 0.032
              : -0.02 + Math.sin(time * idle) * 0.015;
    heroHead.rotation.x = reducedMotion
      ? 0
      : idlePitch + reaction * (heroId === 'eclipse' ? 0.055 : heroId === 'nova' ? 0.095 : 0.045);

    const rollAmp = heroId === 'cloud' ? 0.042 : heroId === 'ember' ? 0.032 : 0.022;
    heroHead.rotation.z = reducedMotion
      ? 0
      : Math.sin(time * idle * 0.5) * rollAmp +
        reaction * (heroId === 'cloud' ? 0.11 : heroId === 'ember' ? -0.07 : heroId === 'nova' ? 0.035 : -0.025);

    const yawAmp = heroId === 'ember' ? 0.065 : heroId === 'cloud' ? 0.07 : 0.045;
    heroHead.rotation.y = 0.35 + (reducedMotion ? 0 : Math.sin(time * idle * 0.42) * yawAmp);
  }
  const previewOutline = hero.children.find(
    (child) => child instanceof THREE.Mesh && child.userData.sharedSilhouette,
  );
  if (previewOutline && heroHead) {
    previewOutline.position.copy(heroHead.position);
    previewOutline.rotation.copy(heroHead.rotation);
  }
  hero.rotation.y = reducedMotion ? 0 : Math.sin(time * 0.18) * 0.1;
}

export interface GameplayHeadAnimParams {
  visual: AnimatedHeadVisual;
  snake: Serpent;
  hasCinematic: boolean;
  cinematicTime?: number;
  formKind?: 'nine-tail' | 'skybreaker';
  time: number;
  boostIntensity: number;
  reducedMotion: boolean;
}

interface SecondaryMotionState {
  lastTime: number;
  smoothedBank: number;
  smoothedTurnLead: number;
  wasBoosting: boolean;
  boostPulse: number;
  wasActive: boolean;
  abilityPulse: number;
  wasCharging: boolean;
  chargeReleasePulse: number;
  lastKills: number;
  killPop: number;
  recoilTimer: number;
  recoilSign: number;
}

const headMotionStates = new WeakMap<THREE.Group, SecondaryMotionState>();

function getMotionState(head: THREE.Group, snake: Serpent, time: number): SecondaryMotionState {
  let state = headMotionStates.get(head);
  if (!state || time < state.lastTime - 0.001) {
    state = {
      lastTime: time,
      smoothedBank: 0,
      smoothedTurnLead: 0,
      wasBoosting: snake.boosting,
      boostPulse: 0,
      wasActive: snake.active > 0,
      abilityPulse: 0,
      wasCharging: !!snake.charge,
      chargeReleasePulse: 0,
      lastKills: snake.kills,
      killPop: 0,
      recoilTimer: 0,
      recoilSign: 1,
    };
    headMotionStates.set(head, state);
  }
  return state;
}

/**
 * Drives gameplay head pose, natural turn banking, boost/ability anticipation & follow-through,
 * impact recoil wobble, blinking for ALL fighters, transformed expressions, and ground aura styling.
 */
export function animateGameplayHead(params: GameplayHeadAnimParams): CharacterAnimResult {
  const { visual: v, snake: s, hasCinematic, cinematicTime, formKind, time, boostIntensity, reducedMotion } = params;
  const c = CHARACTERS.find((entry) => entry.id === s.character)!;

  v.head.visible = !formKind;
  // All 4 fighters blink naturally in gameplay (never gated to ember-only!).
  for (const eye of v.eyes) {
    eye.scale.y = previewBlink(time + s.id * 0.37, s.character, reducedMotion || !!formKind || s.frozen);
  }
  if (v.formHead) v.formHead.visible = !!formKind;
  v.headOutline.visible = !formKind;
  if (v.formOutline) v.formOutline.visible = !!formKind;

  v.aura.visible = s.id === 0 || s.active > 0 || s.frozen || s.slowed;
  (v.aura.material as THREE.MeshBasicMaterial).color.set(
    s.frozen ? '#547a8e' : s.slowed ? '#ad8bcf' : c.color,
  );
  (v.aura.material as THREE.MeshBasicMaterial).opacity = s.character === 'eclipse' && s.active > 0 ? 0.82 : 0.65;

  // Secondary motion state update (purely cosmetic, never mutates Serpent)
  const state = getMotionState(v.head, s, time);
  const dt = Math.max(0, Math.min(0.1, time - state.lastTime));
  state.lastTime = time;

  const size = serpentScale(s.mass);
  const headSize = size * 1.12;
  const still = reducedMotion || s.frozen || hasCinematic || s.active > 0 || !!s.charge;
  const elastic = !reducedMotion && !s.frozen && s.character === 'cloud' && s.active > 0;
  const boostPose = s.id === 0 ? boostIntensity : s.boosting ? 1 : 0;
  const foxPose = s.character === 'ember' && s.active > 0;
  const veilPose = s.character === 'eclipse' && s.active > 0;

  if (reducedMotion || s.frozen || hasCinematic) {
    state.smoothedBank = 0;
    state.smoothedTurnLead = 0;
    state.boostPulse = 0;
    state.abilityPulse = 0;
    state.chargeReleasePulse = 0;
    state.killPop = 0;
    state.recoilTimer = 0;
    state.wasBoosting = s.boosting;
    state.wasActive = s.active > 0;
    state.wasCharging = !!s.charge;
    state.lastKills = s.kills;
  } else {
    // 1. Boost anticipation on start / follow-through recovery on release
    if (s.boosting && !state.wasBoosting) state.boostPulse = 1;
    else if (!s.boosting && state.wasBoosting) state.boostPulse = -0.65;
    state.wasBoosting = s.boosting;
    if (dt > 0 && state.boostPulse !== 0) {
      const decay = Math.exp(-dt * 9.5);
      state.boostPulse *= decay;
      if (Math.abs(state.boostPulse) < 0.005) state.boostPulse = 0;
    }

    // 2. E-ability cast anticipation & Ki Cannon charge/release follow-through
    const isActive = s.active > 0;
    if (isActive && !state.wasActive) state.abilityPulse = 1;
    state.wasActive = isActive;
    if (dt > 0 && state.abilityPulse > 0) {
      state.abilityPulse = Math.max(0, state.abilityPulse - dt * 3.4);
    }

    const isCharging = !!s.charge;
    if (state.wasCharging && !isCharging) state.chargeReleasePulse = 1;
    state.wasCharging = isCharging;
    if (dt > 0 && state.chargeReleasePulse > 0) {
      state.chargeReleasePulse = Math.max(0, state.chargeReleasePulse - dt * 4.2);
    }

    // 3. Direct KO subtle celebratory pop
    if (s.kills > state.lastKills) state.killPop = 1;
    state.lastKills = s.kills;
    if (dt > 0 && state.killPop > 0) {
      state.killPop = Math.max(0, state.killPop - dt * 4.5);
    }

    // 4. Impact recoil wobble from knockback hits
    if (s.knockback && s.knockback.remaining > 0) {
      if (state.recoilTimer <= 0.05) {
        const cross = Math.cos(s.angle) * s.knockback.z - Math.sin(s.angle) * s.knockback.x;
        state.recoilSign = cross >= 0 ? 1 : -1;
      }
      state.recoilTimer = Math.max(state.recoilTimer, Math.min(0.42, s.knockback.remaining + 0.16));
    } else if (dt > 0 && state.recoilTimer > 0) {
      state.recoilTimer = Math.max(0, state.recoilTimer - dt);
    }

    // 5. Natural turn banking (roll) & subtle turn-in yaw anticipation
    const turnDelta = angleDelta(s.previousAngle, s.angle);
    const maxBank = elastic ? 0.28 : foxPose ? 0.20 : 0.15;
    const bankGain = elastic ? 4.4 : foxPose ? 3.2 : 2.5;
    const targetBank = THREE.MathUtils.clamp(turnDelta * bankGain, -maxBank, maxBank);
    const targetLead = THREE.MathUtils.clamp(turnDelta * 0.9, -0.10, 0.10);
    const bankLerp = dt > 0 ? 1 - Math.exp(-dt * 14) : 0.35;
    state.smoothedBank += (targetBank - state.smoothedBank) * bankLerp;
    state.smoothedTurnLead += (targetLead - state.smoothedTurnLead) * bankLerp;
  }

  // Bodies and collisions use the current fixed-step state. Rendering
  // an older interpolated head makes a hit register ahead of its face.
  const hx = s.x;
  const hz = s.z;

  const chargeProgress =
    !reducedMotion && s.charge ? THREE.MathUtils.clamp(1 - s.charge.remaining / KI_CHARGE, 0, 1) : 0;
  const recoilRatio = state.recoilTimer / 0.42;
  const recoilWobble =
    !reducedMotion && state.recoilTimer > 0
      ? Math.sin(state.recoilTimer * 40) * recoilRatio * 0.24 * state.recoilSign
      : 0;

  const squash = elastic ? 1 + Math.sin(time * 12) * 0.13 : 1;
  const compression = reducedMotion ? 1 : 1 - boostPose * (foxPose ? 0.045 : 0.025);
  const boostAnticipateY = state.boostPulse > 0 ? -0.055 * state.boostPulse : -0.025 * state.boostPulse;
  const abilityStretchY =
    state.abilityPulse > 0
      ? Math.sin(state.abilityPulse * Math.PI) * (s.character === 'cloud' ? 0.14 : 0.07)
      : 0;
  const recoilSquash = recoilRatio > 0 ? Math.sin(recoilRatio * Math.PI) * 0.08 : 0;
  const killBounce = state.killPop > 0 ? Math.sin(state.killPop * Math.PI) * 0.08 : 0;
  const veilHover = !reducedMotion && !s.frozen && veilPose ? 0.12 * Math.min(1, s.active * 2) : 0;

  v.head.scale.set(
    headSize * (1 + recoilSquash * 0.7 - chargeProgress * 0.06 + killBounce * 0.4),
    headSize * squash * compression * (1 + abilityStretchY - recoilSquash * 0.6 + killBounce * 0.6),
    headSize * (1 + Math.max(0, state.boostPulse) * 0.07 + state.chargeReleasePulse * 0.08),
  );

  v.head.position.set(
    hx,
    (0.58 +
      breathing(time, s.id, s.boosting, still) +
      boostAnticipateY +
      veilHover +
      killBounce * 0.65) *
      size,
    hz,
  );

  const pitchBase = reducedMotion ? 0 : boostPose * (foxPose ? 0.16 : 0.08);
  const pitchAnticipation =
    reducedMotion
      ? 0
      : state.boostPulse * 0.075 -
        chargeProgress * 0.16 -
        state.chargeReleasePulse * 0.22 +
        (foxPose ? state.abilityPulse * 0.14 : 0) -
        (veilPose ? 0.08 : 0);

  const rollTotal = reducedMotion
    ? 0
    : state.smoothedBank +
      recoilWobble +
      (s.character === 'cloud' && state.abilityPulse > 0
        ? Math.sin(state.abilityPulse * Math.PI * 2) * 0.14
        : 0);

  v.head.rotation.set(
    pitchBase + pitchAnticipation,
    Math.PI / 2 - s.angle - (reducedMotion ? 0 : state.smoothedTurnLead),
    rollTotal,
  );

  v.headOutline.scale.copy(v.head.scale).multiplyScalar(1.006);
  v.headOutline.position.copy(v.head.position);
  v.headOutline.rotation.copy(v.head.rotation);

  if (v.formHead && v.formOutline) {
    v.formHead.position.copy(v.head.position);
    v.formHead.rotation.copy(v.head.rotation);
    v.formHead.scale.copy(v.head.scale);
    v.formOutline.position.copy(v.headOutline.position);
    v.formOutline.rotation.copy(v.headOutline.rotation);
    v.formOutline.scale.copy(v.headOutline.scale);
    if (formKind === 'skybreaker' && hasCinematic && cinematicTime !== undefined) {
      const expression = gear5Expression(cinematicTime, reducedMotion);
      const eyes = v.formHead.userData.expressionPivot as THREE.Object3D | undefined;
      for (const object of [v.formHead, v.formOutline]) {
        object.scale.x *= expression.x;
        object.scale.y *= expression.y;
        object.position.y += expression.bounce * size;
      }
      if (eyes) {
        eyes.position.z = expression.eyePop * 0.14;
        eyes.scale.set(1 + expression.eyePop * 0.12, 1 + expression.eyePop * 0.3, 1);
      }
    }
  }

  v.aura.position.set(hx, -0.35, hz);
  v.aura.rotation.z = s.frozen || reducedMotion ? 0 : time * 0.8;
  const auraScale =
    s.active > 0
      ? s.character === 'eclipse'
        ? VEIL_RADIUS / 1.68
        : s.character === 'nova'
          ? size
          : 1.4 * size
      : size;
  v.aura.scale.setScalar(auraScale);

  return { still, elastic, compression };
}
