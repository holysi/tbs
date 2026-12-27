import type { BattleCommand, BattleState } from '../../contracts/battle.ts';
import type { GameContent } from '../../contracts/content.ts';
import { offensiveTrait } from './damage.ts';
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
