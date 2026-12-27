import { CHARACTERS, KI_CHARGE, type CharacterId, type Serpent } from './simulation';

const TACTICAL_HINTS: Record<CharacterId, string> = {
  ember: 'Dash & Graze',
  nova: 'Shove & Slam',
  cloud: 'Whip Turn',
  eclipse: 'Slow & Siphon',
};

const clamp01 = (v: number) => (v <= 0 ? 0 : v >= 1 ? 1 : v);

export function abilityFeedback(player: Serpent, cinematic: boolean, playing: boolean) {
  const c = CHARACTERS.find((item) => item.id === player.character)!;
  const tacticalHint = TACTICAL_HINTS[player.character];
  const disabled = !player.alive || !playing || cinematic || player.cooldown > 0;
  if (!player.alive) return { state: 'respawning', label: 'Respawning…', progress: 0, disabled: true, readySoon: false, tacticalHint };
  if (!playing || cinematic) return { state: 'disabled', label: 'Unavailable', progress: 0, disabled: true, readySoon: false, tacticalHint };
  if (player.charge) {
    return {
      state: 'charging',
      label: `Charging ${player.charge.remaining.toFixed(1)}s`,
      progress: clamp01(1 - player.charge.remaining / KI_CHARGE),
      disabled,
      readySoon: false,
      tacticalHint,
    };
  }
  if (player.active > 0 && player.character !== 'nova') {
    return {
      state: 'active',
      label: `Active ${player.active.toFixed(1)}s`,
      progress: clamp01(player.active / c.duration),
      disabled,
      readySoon: false,
      tacticalHint,
    };
  }
  if (player.cooldown > 0) {
    return {
      state: 'cooldown',
      label: `${player.cooldown.toFixed(1)}s`,
      progress: clamp01(1 - player.cooldown / c.cooldown),
      disabled,
      readySoon: player.cooldown <= 1.5,
      tacticalHint,
    };
  }
  return { state: 'ready', label: 'Ready', progress: 1, disabled, readySoon: false, tacticalHint };
}
