import type { AdventureSettings } from '../../contracts/adventure.ts';
import type { DuelFighter } from '../../contracts/duel.ts';

export type ProtectedFighter = DuelFighter & { protectionPower?: number };

export function damage(source: DuelFighter, target: ProtectedFighter, settings: AdventureSettings,
  power: number, roll: number, critical = false) {
  const base = source.attack * 100 / (100 + target.defense * settings.duelDefenseWeight);
  const defense = target.isDefending ? settings.duelDefendShare : 1;
  const protection = target.isProtected ? target.protectionPower ?? settings.duelDefendShare : 1;
  const multiplier = critical ? settings.duelCriticalMultiplier : 1;
  const amount = Math.round(base * power * roll * defense * protection * multiplier);
  return Math.min(target.health, Math.max(1, amount));
}
