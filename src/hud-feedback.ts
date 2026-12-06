import { HudMotion, type PresentationFrame } from './presentation';
import type { GameEvent } from './simulation';
import type { MapId } from './maps';

export function arenaBadgeLabel(mapId: MapId): string {
  return mapId === 'shrine' ? 'CRIMSON TORII' : 'NEO-SHIBUYA';
}

export type CombatFeedbackKind = 'hit-confirm' | 'knockback' | 'ko' | 'multi-ko' | 'tag';

export interface CombatFeedbackCue {
  readonly kind: CombatFeedbackKind;
  readonly label: string;
  readonly sub: string;
  readonly intensity: number;
  readonly duration: number;
}

function formatTagLabel(tag: string): string {
  return tag.trim().replace(/[-_]+/g, ' ').toUpperCase().slice(0, 22);
}

const CAST_CUE_MAP: Record<string, { label: string; sub: string; duration: number }> = {
  'fox-rush': { label: 'FOX RUSH', sub: 'SURGE', duration: 0.72 },
  'ki-charge': { label: 'KI CHARGE', sub: 'CHARGING', duration: 0.65 },
  'ki-launch': { label: 'KI CANNON', sub: 'FIRE', duration: 0.72 },
  'elastic-twist': { label: 'ELASTIC TWIST', sub: 'WHIP ACTIVE', duration: 0.75 },
  'infinity-veil': { label: 'INFINITY VEIL', sub: 'DOMAIN', duration: 0.78 },
};

/**
 * Extracts at most one high-priority, restrained combat HUD micro-feedback cue from a step's events.
 * Consumes optional `GameEventFeelFields` (`intensity`, `knockbackStrength`, `comboCount`, `tag`).
 */
export function combatCueFromEvents(events: readonly GameEvent[]): CombatFeedbackCue | null {
  let koCount = 0;
  let koIntensity = 0;
  let koTag = '';
  let bestHit: CombatFeedbackCue | null = null;
  let bestCustom: CombatFeedbackCue | null = null;

  for (const event of events) {
    if (event.type === 'player-elimination') {
      koCount++;
      koIntensity = Math.max(koIntensity, event.intensity ?? 1);
      if (event.tag) koTag = event.tag;
      continue;
    }
    if (event.type === 'ki-impact' && (event.id === 0 || event.targetId === 0)) {
      const knock = event.knockbackStrength ?? 0;
      const intensity = Math.max(0.7, Math.min(1.6, event.intensity ?? (knock >= 1.15 ? 1.25 : 0.95)));
      const isWallSlam = event.tag === 'wall-slam' || knock >= 1.35;
      const isHeavyKnock = knock >= 1.05 || event.tag === 'knockback';
      const candidate: CombatFeedbackCue = event.id === 0
        ? isWallSlam
          ? { kind: 'knockback', label: 'WALL SLAM', sub: 'HEAVY IMPACT', intensity, duration: 0.95 }
          : isHeavyKnock
            ? { kind: 'knockback', label: 'KNOCKBACK', sub: 'KI SHOVE', intensity, duration: 0.85 }
            : { kind: 'hit-confirm', label: 'HIT CONFIRM', sub: 'KI LANCE', intensity, duration: 0.72 }
        : isWallSlam
          ? { kind: 'knockback', label: 'WALL SLAM', sub: 'SHOVED', intensity, duration: 0.85 }
          : { kind: 'knockback', label: 'KI HIT', sub: 'STAGGERED', intensity, duration: 0.72 };
      if (!bestHit || candidate.intensity > bestHit.intensity) bestHit = candidate;
      continue;
    }
    if (event.type === 'graze' && event.id === 0 && event.tag) {
      const rawTag = event.tag.trim().toLowerCase();
      const intensity = Math.max(0.7, Math.min(1.5, event.intensity ?? 0.9));
      const candidate: CombatFeedbackCue = rawTag === 'whip-snap'
        ? { kind: 'knockback', label: 'WHIP SNAP', sub: 'KNOCKBACK', intensity, duration: 0.82 }
        : rawTag === 'fox-graze'
          ? { kind: 'hit-confirm', label: 'FOX GRAZE', sub: '+FLOW · -CD', intensity, duration: 0.78 }
          : { kind: 'hit-confirm', label: formatTagLabel(event.tag), sub: 'GRAZE SURGE', intensity, duration: 0.75 };
      if (!bestHit || candidate.intensity > bestHit.intensity) bestHit = candidate;
      continue;
    }
    if (event.type === 'ki-launch' && event.id === 0) {
      const mapped = CAST_CUE_MAP['ki-launch'];
      const intensity = Math.max(0.65, Math.min(1.3, event.intensity ?? 0.8));
      const candidate: CombatFeedbackCue = { kind: 'tag', label: mapped.label, sub: mapped.sub, intensity, duration: mapped.duration };
      if (!bestCustom || candidate.intensity > bestCustom.intensity) bestCustom = candidate;
      continue;
    }
    if (event.type === 'ability' && event.id === 0 && event.tag) {
      const key = event.tag.trim().toLowerCase();
      const mapped = CAST_CUE_MAP[key];
      const intensity = Math.max(0.65, Math.min(1.3, event.intensity ?? 0.8));
      const candidate: CombatFeedbackCue = mapped
        ? { kind: 'tag', label: mapped.label, sub: mapped.sub, intensity, duration: mapped.duration }
        : { kind: 'tag', label: formatTagLabel(event.tag), sub: 'ACTIVE', intensity, duration: 0.72 };
      if (!bestCustom || candidate.intensity > bestCustom.intensity) bestCustom = candidate;
      continue;
    }
    if ((event.id === 0 || event.targetId === 0) && event.tag && event.type !== 'collect' && event.type !== 'death' && event.type !== 'nuke' && event.type !== 'blast') {
      const key = event.tag.trim().toLowerCase();
      const mapped = CAST_CUE_MAP[key];
      const label = mapped ? mapped.label : formatTagLabel(event.tag);
      if (!label) continue;
      const intensity = Math.max(0.65, Math.min(1.5, event.intensity ?? 0.9));
      const sub = mapped
        ? mapped.sub
        : event.comboCount && event.comboCount >= 2
          ? `CHAIN ×${event.comboCount}`
          : event.knockbackStrength && event.knockbackStrength >= 1
            ? 'KNOCKBACK'
            : 'ACTIVE';
      const candidate: CombatFeedbackCue = { kind: 'tag', label, sub, intensity, duration: 0.78 };
      if (!bestCustom || candidate.intensity > bestCustom.intensity) bestCustom = candidate;
    }
  }

  if (koCount >= 2) {
    const label = koCount === 2 ? 'DOUBLE KO' : koCount === 3 ? 'TRIPLE KO' : `MULTI KO ×${koCount}`;
    const sub = koTag ? formatTagLabel(koTag) : `+${koCount * 3} FLOW`;
    return {
      kind: 'multi-ko',
      label,
      sub,
      intensity: Math.min(1.6, Math.max(1.15, koIntensity + koCount * 0.12)),
      duration: 1.15,
    };
  }
  if (koCount === 1) {
    return {
      kind: 'ko',
      label: 'KO CONFIRM',
      sub: koTag ? formatTagLabel(koTag) : 'DIRECT ELIM',
      intensity: Math.min(1.4, Math.max(0.95, koIntensity)),
      duration: 0.88,
    };
  }
  return bestHit ?? bestCustom;
}

/** Deterministic, pause-safe HUD micro-feedback state for combat hit-confirm / knockback / multi-KO. */
export class CombatMicroFeedback {
  private cue: CombatFeedbackCue | null = null;
  private remaining = 0;
  private age = 0;

  get active(): boolean {
    return this.cue !== null && this.remaining > 0;
  }

  get current(): CombatFeedbackCue | null {
    return this.active ? this.cue : null;
  }

  get opacity(): number {
    if (!this.cue || this.remaining <= 0) return 0;
    const fadeOut = Math.min(1, this.remaining / 0.22);
    const fadeIn = Math.min(1, this.age / 0.06);
    return Number((fadeIn * fadeOut).toFixed(3));
  }

  ingest(events: readonly GameEvent[], suppress = false): CombatFeedbackCue | null {
    if (suppress) return null;
    const next = combatCueFromEvents(events);
    if (!next) return null;
    if (this.cue && this.remaining > 0 && this.cue.kind === 'multi-ko' && next.kind !== 'multi-ko') {
      return null;
    }
    this.cue = next;
    this.remaining = next.duration;
    this.age = 0;
    return next;
  }

  update(frame: Readonly<Pick<PresentationFrame, 'dt' | 'paused'>>, suppress = false): void {
    if (suppress) {
      this.reset();
      return;
    }
    if (frame.paused || !this.cue) return;
    const step = Math.max(0, Math.min(frame.dt, 0.1));
    this.age += step;
    this.remaining = Math.max(0, this.remaining - step);
    if (this.remaining <= 0) this.cue = null;
  }

  reset(): void {
    this.cue = null;
    this.remaining = 0;
    this.age = 0;
  }
}

export class HudChanges {
  private score?: number;
  private rank?: number;
  private skillCooling = false;
  private ultimateCooling = false;
  reset() { this.score = this.rank = undefined; this.skillCooling = this.ultimateCooling = false; }
  update(score: number, rank: number, skillCooldown: number, ultimateCooldown: number, playing: boolean) {
    const result = {
      score: this.score !== undefined && score > this.score,
      rank: this.rank !== undefined && rank !== this.rank,
      skillReady: playing && this.skillCooling && skillCooldown <= 0,
      ultimateReady: playing && this.ultimateCooling && ultimateCooldown <= 0,
    };
    this.score = score; this.rank = rank;
    // Pausing must not consume a pending readiness transition.
    if (playing) { this.skillCooling = skillCooldown > 0; this.ultimateCooling = ultimateCooldown > 0; }
    return result;
  }
}

export interface Leader { readonly id: number; readonly name: string; readonly mass: number }
interface Row { node: HTMLElement; rank: HTMLElement; name: HTMLElement; score: HTMLElement; index: number }
export const setText = (node: HTMLElement, text: string) => { if (node.textContent !== text) node.textContent = text; };

/** Only changed text/order is touched; surviving IDs retain their DOM nodes. */
export class Leaderboard {
  private rows = new Map<number, Row>();
  constructor(private root: HTMLElement, private motion: HudMotion) { }
  update(leaders: readonly Leader[]) {
    const top = leaders.slice(0, 5);
    for (const [id, row] of this.rows) if (!top.some(s => s.id === id)) {
      this.motion.forget(row.node); row.node.remove(); this.rows.delete(id);
    }
    for (let i = 0; i < top.length; i++) {
      const s = top[i]; let row = this.rows.get(s.id);
      if (!row) {
        const doc = this.root.ownerDocument;
        const node = doc.createElement('div'), rank = doc.createElement('span'), name = doc.createElement('b'), score = doc.createElement('span');
        node.className = `leader-row${s.id === 0 ? ' you' : ''}`;
        node.append(rank, name, score);
        row = { node, rank, name, score, index: i }; this.rows.set(s.id, row);
      }
      setText(row.rank, String(i + 1)); setText(row.name, s.name); setText(row.score, String(Math.floor(s.mass * 10)));
      if (this.root.children[i] !== row.node) this.root.insertBefore(row.node, this.root.children[i] ?? null);
      if (row.index !== i) {
        const direction = row.index > i ? -1 : 1;
        this.motion.animate(
          row.node,
          [
            { opacity: 0.72, transform: `translateX(${direction * 6}px)` },
            { opacity: 1, transform: 'translateX(0)' },
          ],
          180,
        );
      }
      row.index = i;
    }
  }
  clear() { for (const row of this.rows.values()) { this.motion.forget(row.node); row.node.remove(); } this.rows.clear(); }
}
