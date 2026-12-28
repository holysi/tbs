import type { BattleSetup, BattleState, BattleUnit } from '../../contracts/battle.ts';
import type { GameContent } from '../../contracts/content.ts';
import { nextUnit, waitTime } from './turns.ts';

export function createBattle(setup: BattleSetup, content: GameContent): BattleState {
  const { maximumUnitsPerSide, columnsPerRow, actionsPerUnit } = content.battleSettings;
  const units: BattleUnit[] = [];
  for (const side of ['attacker', 'defender'] as const) {
    const team = setup[side];
    if (!team?.length || team.length > maximumUnitsPerSide) {
      throw new Error('每方應派出一至' + maximumUnitsPerSide + '支部隊');
    }
    const positions = new Set<string>();
    for (const unit of team) {
      if (units.some(other => other.unitId === unit.unitId)) throw new Error('部隊代號重複');
      const { row, column } = unit.position ?? {};
      if ((row !== 'front' && row !== 'back') || !Number.isInteger(column) ||
          column < 0 || column >= columnsPerRow) throw new Error('布陣位置超出範圍');
      if (positions.has(row + column)) throw new Error('布陣位置重複');
      positions.add(row + column);
      if (!Number.isInteger(unit.troops) || unit.troops <= 0) throw new Error('兵力必須是正整數');
      const { damageReduction = 0 } = unit;
      if (!(damageReduction >= 0 && damageReduction < 1)) throw new Error('減傷比例必須介於 0 和 1 之間');
      for (const name of ['attack', 'defense', 'intellect', 'speed'] as const) {
        const score = unit.abilities?.[name];
        if (!Number.isInteger(score) || score < 0 || score > 9) throw new Error('能力必須是 0 到 9 的整數');
      }
      units.push({
        ...unit, abilities: { ...unit.abilities }, position: { ...unit.position }, side,
        startingTroops: unit.troops, nextActionAt: waitTime(unit, content), actionsLeft: actionsPerUnit,
        cooldownLeft: 0, guardedByUnitId: null, isShielded: false,
      });
    }
  }
  return { units, activeUnitId: nextUnit(units)?.unitId ?? null, randomState: setup.seed >>> 0, outcome: null };
}
