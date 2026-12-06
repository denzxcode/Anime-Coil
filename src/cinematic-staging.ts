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
    out.copy(look).addScaledVector(this.back,distance);
    out.y=Math.max(out.y,minHeight);
    // Smooth perimeter scenery clearance prevents any vertical pop during wide arena-wiper pull-backs
    const sceneryClearance = smooth(RADIUS - 24, RADIUS - 8, Math.hypot(out.x, out.z));
    out.y = THREE.MathUtils.lerp(out.y, Math.max(64, out.y), sceneryClearance);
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
 * Distinct, smooth (C1-continuous), arena-wiper scale camera choreography for all 4 ultimates:
 * - `fox`: heroic low-angle Kurama + 2x Bijuudama charge arc -> tight singularity hold -> high-speed wide-angle catastrophe pull-back showcasing full 115u firestorm & flame pillar
 * - `spirit`: sweeping ascending orbital crane framing mini-sun Genki sphere & 110u light ribbons -> zenith dive -> massive high-vista pull-back framing the full 125u celestial hemisphere
 * - `skybreaker`: kinetic Gear 5 close-up -> rising whip-pan up the kaiju-titan Haki fist -> slamming chase -> rapid catastrophe pull-back & vertical thud framing 130u Haki shock rings
 * - `purple`: eerie oblique 3D push-in on enlarged Blue+Red spheres -> dread compression pull -> sweeping wide-angle eclipse pull-back showcasing full 130u void fracture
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
      elevation: kind === 'fox' ? 0.28 : 0.5,
      minDistance: kind === 'fox' ? 68 : kind === 'skybreaker' ? 54 : 78,
      minHeight: 36,
      impactFocusWeight: smooth(3.4, 4.1, t) * 0.65,
      focusLift: kind === 'fox' ? 14 : kind === 'spirit' ? 12 : 7,
      fovOffset: 0,
      rollRad: 0,
      punchY: 0,
    };
  }

  if (kind === 'fox') {
    const reveal = smooth(0.0, 0.85, t);
    const chargeArc = smooth(0.8, 2.55, t);
    const launchHold = smooth(2.5, 3.22, t);
    const catastrophe = smooth(3.22, 3.92, t);
    const blastSnap = smooth(3.34, 3.54, t) * (1 - smooth(3.92, 4.75, t));
    const settle = smooth(4.35, 5.55, t);

    return {
      kind,
      azimuthOffset: 0.34 + reveal * 0.22 + chargeArc * 0.62 + launchHold * 0.16 - blastSnap * 0.14 + catastrophe * 0.18,
      elevation: 0.14 + chargeArc * 0.08 + launchHold * 0.09 + catastrophe * 0.25 - settle * 0.08,
      minDistance: 48 + chargeArc * 10 - launchHold * 6 + catastrophe * 76 - settle * 38,
      minHeight: 20 + chargeArc * 4 + catastrophe * 26 - settle * 10,
      impactFocusWeight: catastrophe * 0.72,
      focusLift: 14 + chargeArc * 4 + catastrophe * 4,
      fovOffset: -launchHold * (1 - catastrophe) * 3.4 + blastSnap * 10.6,
      rollRad: launchHold * (1 - catastrophe) * 0.036 - blastSnap * 0.068,
      punchY: blast > 0 && blast < 0.18 ? Math.sin((blast / 0.18) * Math.PI) * 1.9 : 0,
    };
  }

  if (kind === 'spirit') {
    const ascend = smooth(0.0, 2.35, t);
    const zenith = smooth(2.1, 2.55, t) * (1 - smooth(2.75, 3.2, t));
    const drop = smooth(2.4, 3.28, t);
    const catastrophe = smooth(3.22, 3.92, t);
    const blastSnap = smooth(3.34, 3.55, t) * (1 - smooth(3.95, 4.75, t));
    const settle = smooth(4.35, 5.55, t);

    return {
      kind,
      azimuthOffset: 0.40 + ascend * 0.98 + drop * 0.32 + catastrophe * 0.24,
      elevation: 0.25 + ascend * 0.19 + zenith * 0.07 + drop * 0.18 + catastrophe * 0.24 - settle * 0.12,
      minDistance: 62 + ascend * 16 - drop * 6 + catastrophe * 66 - settle * 44,
      minHeight: 26 + ascend * 6 + catastrophe * 24 - settle * 12,
      impactFocusWeight: smooth(2.7, 3.35, t) * 0.34 + catastrophe * 0.44,
      focusLift: 8 + ascend * 10 - drop * 4 + catastrophe * 6,
      fovOffset: -zenith * 2.5 + drop * (1 - catastrophe) * 4.2 + blastSnap * 10.2,
      rollRad: Math.sin(ascend * Math.PI) * 0.024 + drop * (1 - catastrophe) * -0.038 + blastSnap * 0.042,
      punchY: blast > 0 && blast < 0.18 ? Math.sin((blast / 0.18) * Math.PI) * 2.1 : 0,
    };
  }

  if (kind === 'skybreaker') {
    const closeUp = 1 - smooth(0.65, 1.25, t);
    const whipUp = smooth(0.85, 2.48, t);
    const slam = smooth(2.55, 3.28, t);
    const catastrophe = smooth(3.22, 3.90, t);
    const impactPunch = smooth(3.36, 3.54, t) * (1 - smooth(3.92, 4.65, t));
    const settle = smooth(4.25, 5.5, t);

    return {
      kind,
      azimuthOffset: 0.42 + whipUp * 0.74 + slam * 0.22 - impactPunch * 0.14 + catastrophe * 0.16,
      elevation: 0.26 + whipUp * 0.22 + slam * 0.16 + catastrophe * 0.26 - settle * 0.10,
      minDistance: 20 + whipUp * 48 - closeUp * 2 + catastrophe * 68 - settle * 48,
      minHeight: 16 + whipUp * 14 + catastrophe * 22 - settle * 10,
      impactFocusWeight: slam * 0.26 + catastrophe * 0.48,
      focusLift: 5 + whipUp * 11 - slam * 4 + catastrophe * 4,
      fovOffset: -closeUp * 2.4 + slam * (1 - catastrophe) * 4.6 + impactPunch * 10.4,
      rollRad: whipUp * (1 - slam) * -0.045 + slam * (1 - catastrophe) * 0.052 - impactPunch * 0.072,
      punchY: blast > 0 && blast < 0.20 ? -Math.sin((blast / 0.20) * Math.PI) * 2.4 : 0,
    };
  }

  // `purple`: oblique 3D push-in on enlarged Blue+Red -> dread compression pull -> monumental 130u void catastrophe pull-back
  const pushIn = smooth(0.0, 1.4, t);
  const converge = smooth(1.15, 2.45, t);
  const compress = smooth(2.45, 3.26, t);
  const catastrophe = smooth(3.22, 3.92, t);
  const eclipseSnap = smooth(3.36, 3.56, t) * (1 - smooth(3.95, 4.8, t));
  const settle = smooth(4.35, 5.55, t);

  return {
    kind: 'purple',
    azimuthOffset: 0.34 + pushIn * 0.36 + converge * 0.56 + compress * 0.22 + catastrophe * 0.32 + eclipseSnap * 0.14,
    elevation: 0.42 - pushIn * 0.06 + converge * 0.10 + compress * 0.16 + catastrophe * 0.20 - settle * 0.08,
    minDistance: 54 - pushIn * 10 + converge * 16 + compress * 26 + catastrophe * 56 - settle * 46,
    minHeight: 24 + compress * 10 + catastrophe * 20 - settle * 10,
    impactFocusWeight: catastrophe * 0.85,
    focusLift: 5.5 + converge * 2.0 + catastrophe * 2.5 - settle * 4.0,
    fovOffset: -converge * (1 - catastrophe) * 3.2 + eclipseSnap * 11.2,
    rollRad: converge * (1 - catastrophe) * 0.028 + compress * (1 - catastrophe) * 0.036 - eclipseSnap * 0.078,
    punchY: blast > 0 && blast < 0.18 ? Math.sin((blast / 0.18) * Math.PI) * 2.0 : 0,
  };
}

const purpleBack = new THREE.Vector3();

/**
 * Computes an eerie 3D oblique camera pose for Hollow Purple (push-in on enlarged Blue+Red ->
 * vertigo convergence -> dread compression pull -> monumental arena-wiper eclipse pull-back),
 * keeping full arena visibility and smooth stage continuity across all aspect ratios.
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
