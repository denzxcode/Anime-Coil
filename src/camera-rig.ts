import * as THREE from 'three';
import type { Arena } from './simulation';
import type { BoostMotion } from './presentation';
import type { CameraAngleChoice } from './game-settings';
import type { ImpactCue } from './overhaul-contract';
import { evaluateUltimateCameraBeat } from './cinematic-staging';
import { ultimateFrame } from './ultimate-presentation';

/**
 * Owns gameplay follow-camera framing, FOV modulation, crisp impact recoil/shake,
 * ultimate cinematic FOV/roll accents, and post-blast trauma.
 * Extracted from `GameRenderer` so the `animation` specialist can iterate without touching `renderer.ts`.
 */
export class CameraRig {
  readonly focus = new THREE.Vector3();
  private readonly focusTarget = new THREE.Vector3();
  private readonly lookAhead = new THREE.Vector3();
  private readonly recoilOffset = new THREE.Vector3();
  private readonly forwardAxis = new THREE.Vector3();
  private readonly rollQuat = new THREE.Quaternion();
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

  private impactShakeTime = 0;
  private impactShakeDuration = 0.22;
  private impactShakeAmp = 0;
  private cinematicFovOffset = 0;
  private cinematicRollRad = 0;
  private hasActiveCinematic = false;

  setAngle(angle: CameraAngleChoice): void {
    this.cameraAngle = angle;
  }

  snapFocus(x: number, z: number): void {
    this.focus.set(x, 0, z);
    this.focusTarget.set(x, 0, z);
    this.lookAhead.set(0, 0, 0);
    this.recoilOffset.set(0, 0, 0);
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

  /**
   * Applies crisp, readable, drift-free combat impact feedback (quadratic-damped micro-shake,
   * directional impulse recoil that springs back strictly to 0, and subtle snappy FOV punch).
   */
  triggerImpact(cue: ImpactCue, reducedMotion: boolean): void {
    const intensity = THREE.MathUtils.clamp(cue.intensity, 0, 1.5);
    if (reducedMotion || intensity <= 0) return;

    if (cue.kind === 'blast') {
      this.triggerBlast(false, Math.min(1.1, 0.72 + intensity * 0.3), cue.fovKick ?? 11.5);
      return;
    }

    let duration = 0.18;
    let defaultShake = 0.35 + intensity * 0.35;
    let defaultFov = 1.4 + intensity * 1.4;
    let recoilStrength = 0.35 * intensity;

    if (cue.kind === 'graze') {
      duration = 0.14;
      defaultShake = 0.18 + intensity * 0.18;
      defaultFov = 0.9 + intensity * 1.0;
      recoilStrength = 0.18 * intensity;
    } else if (cue.kind === 'ki-impact') {
      duration = 0.21;
      defaultShake = 0.38 + intensity * 0.38;
      defaultFov = 1.6 + intensity * 1.6;
      recoilStrength = 0.58 * intensity;
    } else if (cue.kind === 'elimination') {
      duration = 0.23;
      defaultShake = 0.44 + intensity * 0.42;
      defaultFov = 2.0 + intensity * 1.9;
      recoilStrength = 0.68 * intensity;
    } else if (cue.kind === 'convergence') {
      duration = 0.25;
      defaultShake = 0.32 + intensity * 0.34;
      defaultFov = 1.4 + intensity * 1.4;
      recoilStrength = 0.42 * intensity;
    } else if (cue.kind === 'ability') {
      duration = 0.16;
      defaultShake = 0.20 + intensity * 0.24;
      defaultFov = 1.1 + intensity * 1.2;
      recoilStrength = 0.24 * intensity;
    }

    const amp = Math.min(1.1, cue.shake !== undefined && cue.shake > 0 ? cue.shake : defaultShake);
    this.impactShakeDuration = Math.max(this.impactShakeDuration, duration);
    this.impactShakeTime = Math.max(this.impactShakeTime, duration);
    this.impactShakeAmp = Math.max(this.impactShakeAmp, amp);
    this.microShake = Math.max(this.microShake, duration);
    this.microShakePeak = Math.max(this.microShakePeak, amp);

    const fovKick = Math.min(14, cue.fovKick !== undefined && cue.fovKick > 0 ? cue.fovKick : defaultFov);
    this.blastFovKick = Math.min(14, Math.max(this.blastFovKick, fovKick));

    if (cue.x !== undefined && cue.z !== undefined && recoilStrength > 0.01) {
      const dx = this.focus.x - cue.x;
      const dz = this.focus.z - cue.z;
      const len = Math.hypot(dx, dz);
      if (len > 0.05) {
        const clamped = Math.min(0.95, recoilStrength);
        this.recoilOffset.x = THREE.MathUtils.clamp(this.recoilOffset.x + (dx / len) * clamped, -1.1, 1.1);
        this.recoilOffset.z = THREE.MathUtils.clamp(this.recoilOffset.z + (dz / len) * clamped, -1.1, 1.1);
      }
    }
  }

  setCinematicFovOffset(offset: number): void {
    this.cinematicFovOffset = THREE.MathUtils.clamp(offset, -6, 10);
  }

  reset(camera?: THREE.PerspectiveCamera): void {
    this.boostCamera = 0;
    this.microShake = 0;
    this.microShakePeak = 0;
    this.blastTrauma = 0;
    this.blastFovKick = 0;
    this.impactShakeTime = 0;
    this.impactShakeDuration = 0.22;
    this.impactShakeAmp = 0;
    this.cinematicFovOffset = 0;
    this.cinematicRollRad = 0;
    this.hasActiveCinematic = false;
    this.lookAhead.set(0, 0, 0);
    this.recoilOffset.set(0, 0, 0);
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
    const allowDynamic = !reducedMotion && cinematicCameraEnabled;
    const dynamicFov = allowDynamic
      ? Math.min(14, this.blastFovKick) + (this.hasActiveCinematic ? this.cinematicFovOffset : 0)
      : 0;
    const nextFov = menu
      ? this.menuFov
      : THREE.MathUtils.clamp(boostMotion.fov(reducedMotion) + dynamicFov, 36, 60);
    if (Math.abs(nextFov - camera.fov) > 0.005) {
      camera.fov = nextFov;
      camera.updateProjectionMatrix();
    }
    if (!paused) {
      if (this.blastTrauma > 0) this.blastTrauma = Math.max(0, this.blastTrauma - dt * 1.25);
      if (this.blastFovKick > 0) this.blastFovKick = Math.max(0, this.blastFovKick - dt * 17.5);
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

    // Sync distinct ultimate cinematic FOV/roll choreography beats automatically from arena.cinematic
    if (arena.cinematic) {
      this.hasActiveCinematic = true;
      const beat = evaluateUltimateCameraBeat(arena.cinematic.kind, arena.cinematic.time, reducedMotion);
      const camWeight = ultimateFrame(arena.cinematic.kind, arena.cinematic.time, reducedMotion).cameraWeight;
      this.cinematicFovOffset = cinematicCameraEnabled && !reducedMotion ? beat.fovOffset * camWeight : 0;
      this.cinematicRollRad = cinematicCameraEnabled && !reducedMotion ? beat.rollRad * camWeight : 0;
    } else {
      this.hasActiveCinematic = false;
      this.cinematicFovOffset = 0;
      this.cinematicRollRad = 0;
    }

    const zoom =
      (42 + Math.min(17, p.mass * 0.055)) *
      Math.max(1, 0.85 / camera.aspect);
    this.focusTarget.set(
      p.previous.x + (p.x - p.previous.x) * alpha,
      0,
      p.previous.z + (p.z - p.previous.z) * alpha,
    );
    this.focus.lerp(this.focusTarget, 1 - Math.exp(-dt * 8.5));
    this.boostCamera = boostMotion.cameraOffset(reducedMotion);

    // Subtle damped forward sightline lead (zeroed in reducedMotion or cinematics; zero drift)
    const leadMag = !reducedMotion && !arena.cinematic ? (p.boosting ? 1.85 : 0.85) : 0;
    const targetLeadX = Math.cos(p.angle) * leadMag;
    const targetLeadZ = Math.sin(p.angle) * leadMag;
    const leadAlpha = dt > 0 ? 1 - Math.exp(-dt * 5.2) : 0.15;
    this.lookAhead.x += (targetLeadX - this.lookAhead.x) * leadAlpha;
    this.lookAhead.z += (targetLeadZ - this.lookAhead.z) * leadAlpha;

    if (!paused) {
      if (this.microShake > 0) {
        this.microShake = Math.max(0, this.microShake - dt);
        if (this.microShake === 0) this.microShakePeak = 0;
      }
      if (this.impactShakeTime > 0) {
        this.impactShakeTime = Math.max(0, this.impactShakeTime - dt);
        if (this.impactShakeTime === 0) this.impactShakeAmp = 0;
      }
      // Exponential spring decay guarantees recoil returns strictly to (0, 0) with zero drift
      if (this.recoilOffset.lengthSq() > 1e-6) {
        this.recoilOffset.multiplyScalar(Math.exp(-dt * 15));
        if (this.recoilOffset.lengthSq() < 1e-5) this.recoilOffset.set(0, 0, 0);
      }
    }

    const allowShake = !reducedMotion && cinematicCameraEnabled && !arena.cinematic;
    let shakeAmp = 0;
    if (allowShake) {
      const legacyT = this.microShake > 0 ? this.microShake / 0.22 : 0;
      const legacyAmp = legacyT * legacyT * this.microShakePeak;
      const impactT =
        this.impactShakeTime > 0 ? this.impactShakeTime / Math.max(0.08, this.impactShakeDuration) : 0;
      const impactAmp = impactT * impactT * this.impactShakeAmp;
      shakeAmp = Math.min(1.15, Math.max(legacyAmp, impactAmp));
    }

    const shakeX = shakeAmp
      ? (Math.sin(time * 92) * 0.72 + Math.sin(time * 147 + 0.9) * 0.28) * shakeAmp
      : 0;
    const shakeZ = shakeAmp
      ? (Math.cos(time * 84) * 0.72 + Math.cos(time * 133 + 1.4) * 0.28) * shakeAmp * 0.74
      : 0;
    const recoilX = allowShake ? this.recoilOffset.x : 0;
    const recoilZ = allowShake ? this.recoilOffset.z : 0;

    const shallow = this.cameraAngle === 'shallow';
    const camY = shallow ? zoom * 0.86 : zoom;
    const camZ = shallow ? zoom * 0.78 : zoom * 0.57;
    const lookNorth = shallow ? -4.0 : 0;

    camera.position.set(
      this.focus.x + this.lookAhead.x * 0.35 - Math.cos(p.angle) * this.boostCamera + shakeX + recoilX,
      this.focus.y + camY,
      this.focus.z + this.lookAhead.z * 0.35 - Math.sin(p.angle) * this.boostCamera + camZ + shakeZ + recoilZ,
    );
    camera.lookAt(
      this.focus.x + this.lookAhead.x + Math.cos(p.angle) * this.boostCamera * 0.55,
      0,
      this.focus.z + this.lookAhead.z + Math.sin(p.angle) * this.boostCamera * 0.55 + lookNorth,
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
    if (menu || reducedMotion || !cinematicCameraEnabled) return;
    let touched = false;
    if (this.hasActiveCinematic && Math.abs(this.cinematicRollRad) > 1e-4) {
      camera.getWorldDirection(this.forwardAxis);
      this.rollQuat.setFromAxisAngle(this.forwardAxis, this.cinematicRollRad);
      camera.quaternion.premultiply(this.rollQuat);
      touched = true;
    }
    if (this.blastTrauma > 0.005) {
      const tr = this.blastTrauma * this.blastTrauma;
      camera.position.x += Math.sin(time * 74.0) * tr * 2.4;
      camera.position.y += Math.cos(time * 63.0) * tr * 1.85;
      camera.position.z += Math.sin(time * 89.0 + 1.3) * tr * 2.4;
      touched = true;
    }
    if (touched) camera.updateMatrixWorld();
  }
}
