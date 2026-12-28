import type { BattleCommand, BattleState, BattleUnit } from '../../contracts/battle.ts';
import type { GameContent, TraitKind } from '../../contracts/content.ts';
import { findUnit, troopType } from './units.ts';

export function offensiveTrait(kind: TraitKind) {
  return kind === 'charge' || kind === 'volley';
}

export function attackPower(unit: BattleUnit, content: GameContent) {
  const type = troopType(unit, content);
  return unit.troops * type.attack * (1 + unit.abilities[type.attackAbility] * content.battleSettings.abilityBonusPerPoint);
}

export function damage(source: BattleUnit, target: BattleUnit, content: GameContent, multiplier: number, roll: number) {
  const attacker = troopType(source, content);
  const defender = troopType(target, content);
  const settings = content.battleSettings;
  const defense = defender.defense * (1 + target.abilities.defense * settings.abilityBonusPerPoint);
  const hasAdvantage = attacker.strongAgainst === defender.id;
  const base = attackPower(source, content) * settings.damageScale /
    (100 + settings.defenseWeight * defense * (1 - attacker.ignoredDefenseShare));
  const scaled = base * (1 - (target.damageReduction ?? 0)) * multiplier * (hasAdvantage ? settings.advantageMultiplier : 1) * roll;
  return { amount: Math.min(target.troops, Math.max(1, Math.round(scaled))), hasAdvantage };
}

export function estimateDamage(state: BattleState, command: BattleCommand, content: GameContent) {
  if (state.outcome || !('targetUnitId' in command)) return null;
  const source = findUnit(state, state.activeUnitId);
  const trait = troopType(source, content).trait;
  if (command.kind === 'trait' && !offensiveTrait(trait.kind)) return null;
  const target = findUnit(state, command.targetUnitId);
  const multiplier = command.kind === 'trait' ? trait.damageMultiplier : 1;
  const { randomMinimum, randomMaximum } = content.battleSettings;
  const minimum = damage(source, target, content, multiplier, randomMinimum);
  const maximum = damage(source, target, content, multiplier, randomMaximum);
  return { minimum: minimum.amount, maximum: maximum.amount, hasAdvantage: minimum.hasAdvantage };
}
