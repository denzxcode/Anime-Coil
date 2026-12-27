import type * as THREE from 'three';
import type { CharacterId } from './simulation';

export type ImpactKind =
  | 'graze'
  | 'ki-impact'
  | 'elimination'
  | 'ability'
  | 'convergence'
  | 'blast';

/** Cross-domain feel cue emitted by combat/VFX and consumed by camera, audio, and hitstop. */
export interface ImpactCue {
  readonly kind: ImpactKind;
  readonly intensity: number;
  readonly hitstopSec?: number;
  readonly shake?: number;
  readonly fovKick?: number;
  readonly x?: number;
  readonly z?: number;
}

/**
 * Additive optional feel metadata permitted on `GameEvent` without altering
 * deterministic simulation rules or differential replay parity when omitted.
 */
export interface GameEventFeelFields {
  intensity?: number;
  hitstop?: number;
  knockbackStrength?: number;
  comboCount?: number;
  tag?: string;
}

/**
 * Bounded visual/simulation impact-freeze controller (main-loop owned).
 * Defaults to inactive (0s) so baseline gameplay and seeded benchmarks are unchanged.
 */
export class HitstopController {
  private remaining = 0;

  get active(): boolean {
    return this.remaining > 1e-6;
  }

  get timeRemaining(): number {
    return this.remaining;
  }

  trigger(seconds: number, reducedMotion = false): void {
    if (reducedMotion || !Number.isFinite(seconds) || seconds <= 0) return;
    const clamped = Math.min(0.14, seconds);
    if (clamped > this.remaining) this.remaining = clamped;
  }

  /** Returns true while the freeze frame holds and simulation stepping should pause. */
  consume(dt: number, paused = false): boolean {
    if (paused || this.remaining <= 1e-6) return false;
    this.remaining = Math.max(0, this.remaining - Math.max(0, Math.min(dt, 0.1)));
    return true;
  }

  reset(): void {
    this.remaining = 0;
  }
}

/** Structural view of a snake visual's head/form/aura nodes animated by `character-animator.ts`. */
export interface AnimatedHeadVisual {
  readonly character: CharacterId;
  readonly head: THREE.Group;
  readonly headOutline: THREE.Mesh;
  readonly eyes: readonly THREE.Object3D[];
  readonly formHead?: THREE.Group;
  readonly formOutline?: THREE.Mesh;
  readonly aura: THREE.Mesh;
}

export interface CharacterAnimResult {
  readonly still: boolean;
  readonly elastic: boolean;
  readonly compression: number;
}
