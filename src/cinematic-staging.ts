import * as THREE from 'three';
import { NUKE_BLAST, NUKE_DURATION, RADIUS, type Arena } from './simulation';
import type { UltimateKind } from './ultimate-presentation';
import type { RenderAnchor } from './vfx-anchors';

const smooth = (a: number, b: number, t: number) => THREE.MathUtils.smoothstep(t, a, b);

/** Presentation snapshot: never feeds positions back into the simulation. */
export class CastSnapshot {
  private shot?: Arena['cinematic'];
  private owner?: Arena;
  readonly position = new THREE.Vector3();
  angle = 0;
  capture(arena: Arena, anchor?: RenderAnchor) {
    if (this.shot !== arena.cinematic || this.owner !== arena) {
      this.shot = arena.cinematic; this.owner = arena;
      this.position.set(anchor?.x ?? arena.player.x, anchor?.y ?? 0, anchor?.z ?? arena.player.z);
      this.angle = arena.player.angle;
    }
  }
  clear() { this.shot = undefined; this.owner = undefined; this.position.set(0,0,0); this.angle = 0; }
}

/** Blend eye and focus, rather than blending a quaternion made from an already blended eye. */
export class CinematicCamera {
  private eye = new THREE.Vector3();
  private direction = new THREE.Vector3();
  private focus = new THREE.Vector3();
  private forward = new THREE.Vector3();
  private rollQuat = new THREE.Quaternion();
  blend(camera: THREE.PerspectiveCamera, target: THREE.Vector3, look: THREE.Vector3, weight: number, rollRad = 0) {
    if (weight <= 0) return;
    this.eye.copy(camera.position); camera.getWorldDirection(this.direction);
    this.focus.copy(this.eye).addScaledVector(this.direction, -this.eye.y / Math.min(-.001,this.direction.y));
    camera.position.lerpVectors(this.eye,target,weight);
    this.focus.lerp(look,weight); camera.lookAt(this.focus);
    if (Math.abs(rollRad) > 1e-4) {
      camera.getWorldDirection(this.forward);
      this.rollQuat.setFromAxisAngle(this.forward, rollRad * weight);
      camera.quaternion.premultiply(this.rollQuat);
    }
  }
  clear() { this.eye.set(0,0,0); this.direction.set(0,0,0); this.focus.set(0,0,0); }
}

/** Fit a cached world bounds box against both axes of the projected viewport. */
export class CinematicFit {
  private back = new THREE.Vector3();
  private right = new THREE.Vector3();
  private up = new THREE.Vector3();
  private corner = new THREE.Vector3();
  fit(
    out: THREE.Vector3,
    camera: THREE.PerspectiveCamera,
    bounds: THREE.Box3,
    look: THREE.Vector3,
    angle: number,
    elevation: number,
    minimum: number,
    minHeight = 32,
  ) {
    this.back.set(Math.cos(angle),elevation,Math.sin(angle)).normalize();
    this.right.set(this.back.z,0,-this.back.x).normalize(); this.up.crossVectors(this.back,this.right).normalize();
    const tanY=Math.tan(THREE.MathUtils.degToRad(camera.fov*.5)),tanX=tanY*camera.aspect;
    let distance=minimum;
    for(let i=0;i<8;i++) {
      this.corner.set(i&1?bounds.max.x:bounds.min.x,i&2?bounds.max.y:bounds.min.y,i&4?bounds.max.z:bounds.min.z).sub(look);
      const depth=this.corner.dot(this.back);
      distance=Math.max(distance,depth+Math.abs(this.corner.dot(this.right))/(tanX*.82),depth+Math.abs(this.corner.dot(this.up))/(tanY*.76));
    }
    out.copy(look).addScaledVector(this.back,distance); out.y=Math.max(out.y,minHeight);
    if(Math.hypot(out.x,out.z)>100)out.y=Math.max(out.y,64);
  }
}

/** Derivative-matched bow: exits forward, then curves around the muzzle on clamped edge casts. */
export function foxFlight(out: THREE.Vector3, tangent: THREE.Vector3, start: THREE.Vector3, end: THREE.Vector3, progress: number, radius: number) {
  const reverse = end.z < start.z;
  const lateral = reverse ? 26 : 0, lift = reverse ? 15 : 3;
  out.set(THREE.MathUtils.lerp(start.x,end.x,progress)+Math.sin(Math.PI*progress)*lateral,
    THREE.MathUtils.lerp(start.y,radius+.28,progress)+Math.sin(Math.PI*progress)*lift,
    THREE.MathUtils.lerp(start.z,end.z,progress)+(reverse ? Math.sin(Math.PI*progress)*24 : 0));
  tangent.set(end.x-start.x+Math.cos(Math.PI*progress)*Math.PI*lateral,
    radius+.28-start.y+Math.cos(Math.PI*progress)*Math.PI*lift,
    end.z-start.z+(reverse ? Math.cos(Math.PI*progress)*Math.PI*24 : 0)).normalize();
}

export interface UltimateCameraBeat {
  readonly kind: UltimateKind;
  readonly azimuthOffset: number;
  readonly elevation: number;
  readonly minDistance: number;
  readonly minHeight: number;
  readonly impactFocusWeight: number;
  readonly focusLift: number;
  readonly fovOffset: number;
  readonly rollRad: number;
  readonly punchY: number;
}

/**
 * Distinct, smooth (C1-continuous), framing-safe camera trajectory choreography for all 4 ultimates:
 * - `fox`: heroic low-angle Kurama reveal -> sweeping charge arc -> tight singularity push -> rapid detonation pull-back + dutch-tilt snap
 * - `spirit`: sweeping ascending orbital crane shot framing rising sky sphere -> zenith hang -> dramatic plunging drop on release
 * - `skybreaker`: kinetic close-up on Pomu Gear 5 -> snappy whip-pan ascending the colossal arm -> vertical slam impact punch
 * - `purple`: eerie slow oblique 3D push-in during Blue+Red convergence -> dread compression pull -> sharp whip-recoil + eclipse snap
 */
export function evaluateUltimateCameraBeat(
  kind: UltimateKind,
  time: number,
  reduced = false,
): UltimateCameraBeat {
  const t = Math.max(0, Math.min(NUKE_DURATION, time));
  const blast = Math.max(0, t - NUKE_BLAST);

  if (reduced) {
    return {
      kind,
      azimuthOffset: kind === 'fox' ? 0.65 : kind === 'purple' ? 0.6 : 0.8,
      elevation: kind === 'fox' ? 0.24 : 0.45,
      minDistance: kind === 'fox' ? 45 : kind === 'skybreaker' ? 32 : 55,
      minHeight: 32,
      impactFocusWeight: smooth(3.4, 4.1, t) * 0.65,
      focusLift: kind === 'fox' ? 14 : kind === 'spirit' ? 10 : 6,
      fovOffset: 0,
      rollRad: 0,
      punchY: 0,
    };
  }

  if (kind === 'fox') {
    const reveal = smooth(0.0, 0.85, t);
    const chargeArc = smooth(0.8, 2.55, t);
    const launchPush = smooth(2.5, 3.32, t);
    const blastSnap = smooth(3.36, 3.52, t) * (1 - smooth(3.75, 4.45, t));
    const aftermath = smooth(3.4, 4.15, t);
    const settle = smooth(4.35, 5.5, t);

    return {
      kind,
      azimuthOffset: 0.34 + reveal * 0.22 + chargeArc * 0.62 + launchPush * 0.18 - blastSnap * 0.14,
      elevation: 0.16 + chargeArc * 0.08 + launchPush * 0.11 + aftermath * 0.14,
      minDistance: 40 + chargeArc * 6 - launchPush * 6 + aftermath * 38 - settle * 12,
      minHeight: 22 + aftermath * 10,
      impactFocusWeight: aftermath * 0.76,
      focusLift: 13 + chargeArc * 3 + aftermath * 3,
      fovOffset: -launchPush * (1 - aftermath) * 3.4 + blastSnap * 7.8,
      rollRad: launchPush * (1 - aftermath) * 0.036 - blastSnap * 0.072,
      punchY: blast > 0 && blast < 0.16 ? Math.sin((blast / 0.16) * Math.PI) * 1.45 : 0,
    };
  }

  if (kind === 'spirit') {
    const ascend = smooth(0.0, 2.35, t);
    const zenith = smooth(2.15, 2.55, t) * (1 - smooth(2.75, 3.25, t));
    const drop = smooth(2.4, 3.4, t);
    const aftermath = smooth(3.4, 4.15, t);
    const settle = smooth(4.3, 5.5, t);

    return {
      kind,
      azimuthOffset: 0.42 + ascend * 0.96 + drop * 0.34 + aftermath * 0.14,
      elevation: 0.28 + ascend * 0.18 + zenith * 0.08 + drop * 0.24 + aftermath * 0.22,
      minDistance: 54 + ascend * 12 - drop * 6 + aftermath * 28 - settle * 14,
      minHeight: 26 + drop * 6,
      impactFocusWeight: smooth(2.75, 3.4, t) * 0.34 + aftermath * 0.44,
      focusLift: 6 + ascend * 8 - drop * 4 + aftermath * 4,
      fovOffset: -zenith * 2.2 + drop * (1 - aftermath) * 3.8 + smooth(3.4, 3.55, t) * (1 - smooth(3.8, 4.4, t)) * 5.2,
      rollRad: Math.sin(ascend * Math.PI) * 0.025 + drop * (1 - aftermath) * -0.04,
      punchY: blast > 0 && blast < 0.15 ? Math.sin((blast / 0.15) * Math.PI) * 1.65 : 0,
    };
  }

  if (kind === 'skybreaker') {
    const closeUp = 1 - smooth(0.65, 1.25, t);
    const whipUp = smooth(0.85, 2.45, t);
    const slam = smooth(2.6, 3.4, t);
    const impactPunch = smooth(3.38, 3.52, t) * (1 - smooth(3.75, 4.35, t));
    const recovery = smooth(3.4, 4.15, t);
    const settle = smooth(4.15, 5.4, t);

    return {
      kind,
      azimuthOffset: 0.44 + whipUp * 0.72 + slam * 0.22 - impactPunch * 0.12,
      elevation: 0.30 + whipUp * 0.22 + slam * 0.18 + recovery * 0.28,
      minDistance: 16 + whipUp * 36 - closeUp * 2 + recovery * (34 - 24 * settle),
      minHeight: 18 + whipUp * 12 + recovery * 6,
      impactFocusWeight: slam * 0.25 + recovery * 0.48,
      focusLift: 4 + whipUp * 7 - slam * 3 + recovery * 2,
      fovOffset: -closeUp * 2.4 + slam * (1 - recovery) * 4.2 + impactPunch * 6.4,
      rollRad: whipUp * (1 - slam) * -0.045 + slam * (1 - recovery) * 0.055 - impactPunch * 0.068,
      punchY: blast > 0 && blast < 0.18 ? -Math.sin((blast / 0.18) * Math.PI) * 1.9 : 0,
    };
  }

  // `purple`: eerie slow oblique 3D push-in during Blue+Red convergence -> compression dread pull -> sharp whip-recoil + eclipse snap
  const pushIn = smooth(0.0, 1.45, t);
  const converge = smooth(1.15, 2.48, t);
  const compress = smooth(2.5, 3.36, t);
  const eclipseSnap = smooth(3.38, 3.54, t) * (1 - smooth(3.85, 4.55, t));
  const aftermath = smooth(3.4, 4.2, t);
  const settle = smooth(4.35, 5.55, t);

  return {
    kind: 'purple',
    azimuthOffset: 0.35 + pushIn * 0.38 + converge * 0.56 + compress * 0.24 + eclipseSnap * 0.28,
    elevation: 0.46 - pushIn * 0.08 + converge * 0.12 + compress * 0.22 + aftermath * 0.16,
    minDistance: 48 - pushIn * 11 + converge * 8 + compress * 26 + aftermath * 22 - settle * 18,
    minHeight: 24 + compress * 8,
    impactFocusWeight: aftermath * 0.85,
    focusLift: 4.5 + converge * 1.5 - aftermath * 4.0,
    fovOffset: -converge * (1 - aftermath) * 3.0 + eclipseSnap * 8.6,
    rollRad: converge * (1 - aftermath) * 0.028 + compress * (1 - aftermath) * 0.036 - eclipseSnap * 0.082,
    punchY: blast > 0 && blast < 0.16 ? Math.sin((blast / 0.16) * Math.PI) * 1.5 : 0,
  };
}

const purpleBack = new THREE.Vector3();

/**
 * Computes an eerie 3D oblique camera pose for Hollow Purple (push-in on Blue+Red ->
 * vertigo convergence -> dread pull-back -> whip-recoil eclipse snap), keeping full
 * arena visibility and smooth stage continuity across all aspect ratios.
 */
export function stagePurpleCamera(
  outEye: THREE.Vector3,
  outLook: THREE.Vector3,
  camera: THREE.PerspectiveCamera,
  playerX: number,
  playerZ: number,
  playerAngle: number,
  time: number,
  reduced = false,
): UltimateCameraBeat {
  const beat = evaluateUltimateCameraBeat('purple', time, reduced);
  const aspectScale = Math.max(1, 0.85 / Math.max(0.4, camera.aspect));
  const angle = playerAngle + beat.azimuthOffset;
  const dist = beat.minDistance * aspectScale;
  purpleBack.set(Math.cos(angle), beat.elevation, Math.sin(angle)).normalize();
  outLook.set(playerX, beat.focusLift, playerZ);
  outEye.copy(outLook).addScaledVector(purpleBack, dist);
  outEye.y = Math.max(beat.minHeight, outEye.y) + beat.punchY;
  const sceneryClearance = smooth(RADIUS - 24, RADIUS - 8, Math.hypot(outEye.x, outEye.z));
  outEye.y = THREE.MathUtils.lerp(outEye.y, Math.max(64, outEye.y), sceneryClearance);
  return beat;
}
