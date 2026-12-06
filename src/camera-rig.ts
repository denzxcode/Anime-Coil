import * as THREE from 'three';
import type { Arena } from './simulation';
import type { BoostMotion } from './presentation';
import type { CameraAngleChoice } from './game-settings';
import type { ImpactCue } from './overhaul-contract';

/**
 * Owns gameplay follow-camera framing, FOV modulation, micro-shake, and post-blast trauma.
 * Extracted from `GameRenderer` so the `animation` specialist can iterate without touching `renderer.ts`.
 */
export class CameraRig {
  readonly focus = new THREE.Vector3();
  private readonly focusTarget = new THREE.Vector3();
  readonly gameplayPosition = new THREE.Vector3();
  readonly gameplayRotation = new THREE.Quaternion();

  cameraAngle: CameraAngleChoice = 'classic';
  boostCamera = 0;
  microShake = 0;
  microShakePeak = 0;
  blastTrauma = 0;
  blastFovKick = 0;
  baseFov = 43;
  menuFov = 55;

  setAngle(angle: CameraAngleChoice): void {
    this.cameraAngle = angle;
  }

  snapFocus(x: number, z: number): void {
    this.focus.set(x, 0, z);
    this.focusTarget.set(x, 0, z);
  }

  triggerMicroShake(strength = 0.55): void {
    this.microShake = Math.max(this.microShake, 0.22);
    this.microShakePeak = Math.max(this.microShakePeak, strength);
  }

  triggerBlast(reducedMotion: boolean, trauma = 0.92, fovKick = 11.5): void {
    if (reducedMotion) return;
    this.blastTrauma = Math.max(this.blastTrauma, trauma);
    this.blastFovKick = Math.max(this.blastFovKick, fovKick);
  }

  triggerImpact(cue: ImpactCue, reducedMotion: boolean): void {
    if (cue.shake && cue.shake > 0) this.triggerMicroShake(cue.shake);
    if (!reducedMotion && cue.fovKick && cue.fovKick > 0) {
      this.blastFovKick = Math.min(14, Math.max(this.blastFovKick, cue.fovKick));
    }
  }

  reset(camera?: THREE.PerspectiveCamera): void {
    this.boostCamera = 0;
    this.microShake = 0;
    this.microShakePeak = 0;
    this.blastTrauma = 0;
    this.blastFovKick = 0;
    if (camera) {
      camera.fov = this.baseFov;
      camera.updateProjectionMatrix();
    }
  }

  updateFov(
    camera: THREE.PerspectiveCamera,
    menu: boolean,
    boostMotion: BoostMotion,
    reducedMotion: boolean,
    cinematicCameraEnabled: boolean,
    dt: number,
    paused: boolean,
  ): void {
    const nextFov = menu
      ? this.menuFov
      : boostMotion.fov(reducedMotion) + (!reducedMotion && cinematicCameraEnabled ? this.blastFovKick : 0);
    if (Math.abs(nextFov - camera.fov) > 0.005) {
      camera.fov = nextFov;
      camera.updateProjectionMatrix();
    }
    if (!paused) {
      if (this.blastTrauma > 0) this.blastTrauma = Math.max(0, this.blastTrauma - dt * 1.15);
      if (this.blastFovKick > 0) this.blastFovKick = Math.max(0, this.blastFovKick - dt * 16.5);
    }
  }

  updateGameplayCamera(
    camera: THREE.PerspectiveCamera,
    arena: Arena,
    alpha: number,
    time: number,
    dt: number,
    paused: boolean,
    reducedMotion: boolean,
    cinematicCameraEnabled: boolean,
    boostMotion: BoostMotion,
  ): void {
    const p = arena.player;
    const zoom =
      (42 + Math.min(17, p.mass * 0.055)) *
      Math.max(1, 0.85 / camera.aspect);
    this.focusTarget.set(
      p.previous.x + (p.x - p.previous.x) * alpha,
      0,
      p.previous.z + (p.z - p.previous.z) * alpha,
    );
    this.focus.lerp(this.focusTarget, 1 - Math.exp(-dt * 8));
    this.boostCamera = boostMotion.cameraOffset(reducedMotion);
    if (this.microShake > 0 && !paused) {
      this.microShake = Math.max(0, this.microShake - dt);
      if (this.microShake === 0) this.microShakePeak = 0;
    }
    const shakeAmp =
      !reducedMotion && cinematicCameraEnabled && !arena.cinematic && this.microShake > 0
        ? (this.microShake / 0.22) * this.microShakePeak
        : 0;
    const shakeX = shakeAmp ? Math.sin(time * 95) * shakeAmp : 0;
    const shakeZ = shakeAmp ? Math.cos(time * 82) * shakeAmp * 0.7 : 0;
    const shallow = this.cameraAngle === 'shallow';
    const camY = shallow ? zoom * 0.86 : zoom;
    const camZ = shallow ? zoom * 0.78 : zoom * 0.57;
    const lookNorth = shallow ? -4.0 : 0;
    camera.position.set(
      this.focus.x - Math.cos(p.angle) * this.boostCamera + shakeX,
      this.focus.y + camY,
      this.focus.z - Math.sin(p.angle) * this.boostCamera + camZ + shakeZ,
    );
    camera.lookAt(
      this.focus.x + Math.cos(p.angle) * this.boostCamera * 0.55,
      0,
      this.focus.z + Math.sin(p.angle) * this.boostCamera * 0.55 + lookNorth,
    );
  }

  captureGameplayPose(camera: THREE.PerspectiveCamera): void {
    this.gameplayPosition.copy(camera.position);
    this.gameplayRotation.copy(camera.quaternion);
  }

  restoreIfCinematicDisabled(
    camera: THREE.PerspectiveCamera,
    cinematicCameraEnabled: boolean,
    hasCinematic: boolean,
  ): void {
    if (!cinematicCameraEnabled && hasCinematic) {
      camera.position.copy(this.gameplayPosition);
      camera.quaternion.copy(this.gameplayRotation);
      camera.updateMatrixWorld();
    }
  }

  applyPostBlastTrauma(
    camera: THREE.PerspectiveCamera,
    menu: boolean,
    time: number,
    reducedMotion: boolean,
    cinematicCameraEnabled: boolean,
  ): void {
    if (!menu && !reducedMotion && cinematicCameraEnabled && this.blastTrauma > 0.005) {
      const tr = this.blastTrauma * this.blastTrauma;
      camera.position.x += Math.sin(time * 74.0) * tr * 2.8;
      camera.position.y += Math.cos(time * 63.0) * tr * 2.1;
      camera.position.z += Math.sin(time * 89.0 + 1.3) * tr * 2.8;
      camera.updateMatrixWorld();
    }
  }
}
