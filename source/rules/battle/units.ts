import type { BattleState, BattleUnit, BattleUnitSetup } from '../../contracts/battle.ts';
import type { GameContent } from '../../contracts/content.ts';

export function troopType(unit: BattleUnitSetup, content: GameContent) {
  const type = content.troopTypes.find(entry => entry.id === unit.troopTypeId);
  if (!type) throw new Error('找不到兵種：' + unit.troopTypeId);
  return type;
}

export function findUnit(state: BattleState, unitId: string | null): BattleUnit {
  const unit = state.units.find(entry => entry.unitId === unitId);
  if (!unit) throw new Error('找不到指定部隊');
  return unit;
}

export function isCovered(state: BattleState, target: BattleUnit) {
  return target.position.row === 'back' && state.units.some(unit =>
    unit.side === target.side && unit.troops > 0 &&
    unit.position.row === 'front' && unit.position.column === target.position.column);
}
