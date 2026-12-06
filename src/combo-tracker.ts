import type { GameEvent } from './simulation';

export type ComboTier = 'none' | 'flow' | 'surge' | 'overdrive' | 'transcendent';

export interface ComboState {
  readonly count: number;
  readonly peak: number;
  readonly remaining: number;
  readonly ratio: number;
  readonly tier: ComboTier;
  readonly label: string;
}

export interface ComboIngestResult {
  collected: number;
  dropCollected: boolean;
  tierUp: Exclude<ComboTier, 'none'> | null;
  streak: number;
}

export const COMBO_WINDOW = 2.4;

export function comboTierFor(count: number): { tier: ComboTier; label: string } {
  if (count >= 24) return { tier: 'transcendent', label: 'TRANSCENDENT' };
  if (count >= 14) return { tier: 'overdrive', label: 'OVERDRIVE' };
  if (count >= 7) return { tier: 'surge', label: 'SURGE' };
  if (count >= 3) return { tier: 'flow', label: 'COIL FLOW' };
  return { tier: 'none', label: '' };
}

/**
 * Presentation-only momentum & streak tracker for orb collection and KOs.
 * Zero-allocation hot paths; never mutates authoritative simulation state.
 */
export class ComboTracker {
  private count = 0;
  private peak = 0;
  private remaining = 0;
  private lastTier: ComboTier = 'none';
  private readonly ingestResult: ComboIngestResult = { collected: 0, dropCollected: false, tierUp: null, streak: 0 };
  private readonly stateView: { count: number; peak: number; remaining: number; ratio: number; tier: ComboTier; label: string } = {
    count: 0,
    peak: 0,
    remaining: 0,
    ratio: 0,
    tier: 'none',
    label: '',
  };

  reset() {
    this.count = 0;
    this.peak = 0;
    this.remaining = 0;
    this.lastTier = 'none';
  }

  ingest(events: readonly GameEvent[]): Readonly<ComboIngestResult> {
    const out = this.ingestResult;
    out.collected = 0;
    out.dropCollected = false;
    out.tierUp = null;
    if (events.length === 0) {
      out.streak = this.count;
      return out;
    }
    for (const event of events) {
      if (event.type === 'death' && event.id === 0) {
        this.count = 0;
        this.remaining = 0;
        this.lastTier = 'none';
        continue;
      }
      if (event.type === 'collect' && event.id === 0) {
        const weight = event.source === 'convergence' ? 3 : event.source === 'drop' ? 2 : 1;
        this.count += weight;
        if (event.source === 'drop' || event.source === 'convergence') out.dropCollected = true;
        this.remaining = Math.max(this.remaining, COMBO_WINDOW);
        out.collected++;
      } else if (event.type === 'graze' && event.id === 0) {
        const bonus = event.tag === 'whip-snap' || event.tag === 'fox-graze' ? 1 : 0;
        this.count += 2 + bonus;
        this.remaining = Math.max(this.remaining, COMBO_WINDOW + 0.45);
      } else if (event.type === 'ki-impact' && event.id === 0) {
        this.count += 2;
        this.remaining = Math.max(this.remaining, COMBO_WINDOW + 0.45);
      } else if (event.type === 'player-elimination') {
        const bonus = event.bounty || event.tag === 'wall-slam' || event.tag === 'coil-slam' ? 2 : 0;
        this.count += 3 + bonus;
        this.remaining = Math.max(this.remaining, COMBO_WINDOW + 0.65);
      } else if (event.type === 'convergence-burst' && this.count > 0) {
        this.remaining = Math.max(this.remaining, COMBO_WINDOW);
      }
    }
    if (this.count > this.peak) this.peak = this.count;
    const { tier } = comboTierFor(this.count);
    if (tier !== 'none' && tier !== this.lastTier) {
      out.tierUp = tier;
      this.lastTier = tier;
    }
    out.streak = this.count;
    return out;
  }

  update(dt: number, paused: boolean) {
    if (paused || this.remaining <= 0) return;
    this.remaining = Math.max(0, this.remaining - Math.max(0, dt));
    if (this.remaining <= 0) {
      this.count = 0;
      this.lastTier = 'none';
    }
  }

  snapshot(): ComboState {
    const { tier, label } = comboTierFor(this.count);
    const v = this.stateView;
    v.count = this.count;
    v.peak = this.peak;
    v.remaining = this.remaining;
    v.ratio = this.count > 0 ? Math.max(0, Math.min(1, this.remaining / COMBO_WINDOW)) : 0;
    v.tier = tier;
    v.label = label;
    return v;
  }
}
