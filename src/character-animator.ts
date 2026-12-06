import * as THREE from 'three';
import {
  CHARACTERS,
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
 * Drives lobby showcase idle bobbing, blinking, selection reaction, outline sync, and gentle sway.
 * Extracted from `GameRenderer` so the `animation` specialist can iterate independently.
 */
export function animateLobbyHero(params: LobbyHeroAnimParams): void {
  const { hero, heroHead, previewEyes, heroId, previewMotion, time, dt, reducedMotion } = params;
  if (heroHead) {
    previewMotion.update(dt, reducedMotion);
    const reaction = previewMotion.reaction;
    for (const eye of previewEyes) eye.scale.y = previewBlink(time + 1.2, heroId, reducedMotion);
    const idle = heroId === 'ember' ? 2.4 : heroId === 'cloud' ? 2 : heroId === 'nova' ? 1.4 : 0.9;
    heroHead.position.y = 1 + (reducedMotion ? 0 : Math.sin(time * idle) * 0.07 + reaction * 0.12);
    heroHead.rotation.x = reducedMotion
      ? 0
      : reaction * (heroId === 'eclipse' ? 0.055 : heroId === 'nova' ? 0.09 : 0.035);
    heroHead.rotation.z = reducedMotion
      ? 0
      : Math.sin(time * idle * 0.5) * 0.025 + reaction * (heroId === 'cloud' ? 0.1 : heroId === 'ember' ? -0.065 : 0);
    heroHead.rotation.y = 0.35 + (reducedMotion ? 0 : Math.sin(time * idle * 0.4) * 0.05);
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

/**
 * Drives gameplay head pose, breathing, boost compression, elastic squash/tilt, blinking,
 * transformed head expressions (Gear 5 eye-pop), and ground aura styling.
 */
export function animateGameplayHead(params: GameplayHeadAnimParams): CharacterAnimResult {
  const { visual: v, snake: s, hasCinematic, cinematicTime, formKind, time, boostIntensity, reducedMotion } = params;
  const c = CHARACTERS.find((entry) => entry.id === s.character)!;

  v.head.visible = !formKind;
  if (s.character === 'ember') {
    for (const eye of v.eyes) eye.scale.y = previewBlink(time + s.id * 0.37, s.character, reducedMotion || !!formKind);
  }
  if (v.formHead) v.formHead.visible = !!formKind;
  v.headOutline.visible = !formKind;
  if (v.formOutline) v.formOutline.visible = !!formKind;

  v.aura.visible = s.id === 0 || s.active > 0 || s.frozen || s.slowed;
  (v.aura.material as THREE.MeshBasicMaterial).color.set(
    s.frozen ? '#547a8e' : s.slowed ? '#ad8bcf' : c.color,
  );
  (v.aura.material as THREE.MeshBasicMaterial).opacity = s.character === 'eclipse' && s.active > 0 ? 0.82 : 0.65;

  // Bodies and collisions use the current fixed-step state. Rendering
  // an older interpolated head makes a hit register ahead of its face.
  const hx = s.x;
  const hz = s.z;
  const size = serpentScale(s.mass);
  const headSize = size * 1.12;
  v.head.scale.setScalar(headSize);
  const still = reducedMotion || s.frozen || hasCinematic || s.active > 0 || !!s.charge;
  v.head.position.set(hx, (0.58 + breathing(time, s.id, s.boosting, still)) * size, hz);
  const elastic = !reducedMotion && !s.frozen && s.character === 'cloud' && s.active > 0;
  const squash = elastic ? 1 + Math.sin(time * 11) * 0.12 : 1;
  const boostPose = s.id === 0 ? boostIntensity : s.boosting ? 1 : 0;
  const foxPose = s.character === 'ember' && s.active > 0;
  const compression = reducedMotion ? 1 : 1 - boostPose * (foxPose ? 0.045 : 0.025);
  v.head.scale.y = headSize * squash * compression;
  v.head.rotation.set(
    reducedMotion ? 0 : boostPose * (foxPose ? 0.16 : 0.08),
    Math.PI / 2 - s.angle,
    elastic ? THREE.MathUtils.clamp(angleDelta(s.previousAngle, s.angle) * 2, -0.16, 0.16) : 0,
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
