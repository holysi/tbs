import type { BattleCommand, BattleState } from '../../contracts/battle.ts';
import type { GameContent } from '../../contracts/content.ts';
import { attackPower, damage, offensiveTrait } from './damage.ts';
import { findUnit, troopType } from './units.ts';

export function listCommands(state: BattleState, content: GameContent): BattleCommand[] {
  if (state.outcome) return [];
  const source = findUnit(state, state.activeUnitId);
  const { attackReach, trait } = troopType(source, content);
  const enemies = state.units.filter(unit => unit.side !== source.side && unit.troops > 0);
  const unrestricted = attackReach === 'all' || !enemies.some(unit => unit.position.row === 'front');
  const commands: BattleCommand[] = [];
  for (const enemy of enemies) {
    if (unrestricted || enemy.position.row === 'front') {
      commands.push({ kind: 'attack', targetUnitId: enemy.unitId });
    }
  }
  if (source.cooldownLeft === 0) {
    const targets = offensiveTrait(trait.kind) ? enemies : state.units.filter(unit =>
      unit.side === source.side && unit !== source && unit.troops > 0 &&
      (trait.kind === 'guard-ally' ? unit.guardedByUnitId === null : !unit.isShielded));
    for (const target of targets) commands.push({ kind: 'trait', targetUnitId: target.unitId });
  }
  commands.push({ kind: 'wait' });
  if (source.side === 'attacker') commands.push({ kind: 'retreat' });
  return commands;
}

export function chooseCommand(state: BattleState, content: GameContent): BattleCommand {
  const source = findUnit(state, state.activeUnitId);
  const trait = troopType(source, content).trait;
  const { randomMinimum, randomMaximum } = content.battleSettings;
  const average = (randomMinimum + randomMaximum) / 2;
  let best: BattleCommand = { kind: 'wait' };
  let priority = 0;
  let score = 0;
  for (const command of listCommands(state, content)) {
    if (!('targetUnitId' in command)) continue;
    const target = findUnit(state, command.targetUnitId);
    const support = target.side === source.side;
    const multiplier = command.kind === 'trait' ? trait.damageMultiplier : 1;
    const value = support ? attackPower(target, content) : damage(source, target, content, multiplier, average).amount;
    const rank = support ? 2 : value === target.troops ? 3 : 1;
    if (rank > priority || (rank === priority && value > score)) {
      best = command;
      priority = rank;
      score = value;
    }
  }
  return best;
}
