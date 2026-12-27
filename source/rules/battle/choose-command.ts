import type { BattleCommand, BattleState, BattleUnit } from '../../contracts/battle.ts';
import type { GameContent } from '../../contracts/content.ts';
import { listCommands } from './commands.ts';
import { damage, offensiveTrait } from './damage.ts';
import { findUnit, troopType } from './units.ts';

const routBonus = 1.5;
const shieldRemovalShare = 0.3;

function expectedDamage(source: BattleUnit, target: BattleUnit, content: GameContent, multiplier: number) {
  const { randomMinimum, randomMaximum } = content.battleSettings;
  return damage(source, target, content, multiplier, (randomMinimum + randomMaximum) / 2).amount;
}

function expectedCounter(source: BattleUnit, receiver: BattleUnit, remainingTroops: number, content: GameContent) {
  const canCounter = troopType(source, content).provokesCounter && troopType(receiver, content).canCounter;
  if (!canCounter || remainingTroops <= 0) return 0;
  const weakened = { ...receiver, troops: remainingTroops };
  return expectedDamage(weakened, source, content, content.battleSettings.counterMultiplier);
}

function attackScore(
  state: BattleState, source: BattleUnit, target: BattleUnit, multiplier: number, content: GameContent,
) {
  const receiver = target.guardedByUnitId === null ? target : findUnit(state, target.guardedByUnitId);
  const dealt = expectedDamage(source, receiver, content, multiplier);
  if (receiver.isShielded) return dealt * shieldRemovalShare;
  if (dealt >= receiver.troops) return dealt * routBonus;
  return dealt - expectedCounter(source, receiver, receiver.troops - dealt, content);
}

function strongestThreat(state: BattleState, ally: BattleUnit, content: GameContent) {
  let strongest: { enemy: BattleUnit; multiplier: number; amount: number } | null = null;
  const frontStands = state.units.some(unit =>
    unit.side === ally.side && unit.troops > 0 && unit.position.row === 'front');
  for (const enemy of state.units) {
    if (enemy.side === ally.side || enemy.troops <= 0 || enemy.actionsLeft <= 0) continue;
    const { attackReach, trait } = troopType(enemy, content);
    const traitReady = enemy.cooldownLeft === 0 && offensiveTrait(trait.kind);
    const reachable = attackReach === 'all' || ally.position.row === 'front' || !frontStands || traitReady;
    if (!reachable) continue;
    const multiplier = traitReady ? trait.damageMultiplier : 1;
    const amount = expectedDamage(enemy, ally, content, multiplier);
    if (strongest === null || amount > strongest.amount) strongest = { enemy, multiplier, amount };
  }
  return strongest;
}

function supportScore(state: BattleState, source: BattleUnit, ally: BattleUnit, content: GameContent) {
  if (ally.isShielded || ally.guardedByUnitId !== null) return 0;
  const threat = strongestThreat(state, ally, content);
  if (threat === null) return 0;
  if (troopType(source, content).trait.kind === 'shield-ally' || source.isShielded) return threat.amount;
  const received = expectedDamage(threat.enemy, source, content, threat.multiplier);
  return threat.amount - received + expectedCounter(threat.enemy, source, source.troops - received, content);
}

export function chooseCommand(state: BattleState, content: GameContent): BattleCommand {
  const source = findUnit(state, state.activeUnitId);
  const trait = troopType(source, content).trait;
  let best: BattleCommand = { kind: 'wait' };
  let bestScore = 0;
  for (const command of listCommands(state, content)) {
    if (!('targetUnitId' in command)) continue;
    const target = findUnit(state, command.targetUnitId);
    const score = target.side === source.side
      ? supportScore(state, source, target, content)
      : attackScore(state, source, target, command.kind === 'trait' ? trait.damageMultiplier : 1, content);
    if (score > bestScore) {
      best = command;
      bestScore = score;
    }
  }
  return best;
}
