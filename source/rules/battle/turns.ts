import type { BattleState, BattleUnit, BattleUnitSetup } from '../../contracts/battle.ts';
import type { GameContent } from '../../contracts/content.ts';
import { findUnit, troopType } from './units.ts';

export function waitTime(unit: BattleUnitSetup, content: GameContent) {
  return Math.max(1, troopType(unit, content).baseWait -
    unit.abilities.speed * content.battleSettings.waitReductionPerSpeed);
}

export function nextUnit(units: BattleUnit[]): BattleUnit | null {
  let next: BattleUnit | null = null;
  for (const unit of units) {
    if (unit.troops <= 0 || unit.actionsLeft <= 0) continue;
    if (!next || unit.nextActionAt < next.nextActionAt ||
        (unit.nextActionAt === next.nextActionAt && unit.side === 'defender' && next.side === 'attacker')) {
      next = unit;
    }
  }
  return next;
}

export function previewTurnOrder(state: BattleState, content: GameContent, count: number) {
  const order: string[] = [];
  if (state.outcome) return order;
  const copy = { ...state, units: state.units.map(unit => ({ ...unit })) };
  let active: BattleUnit | null = findUnit(copy, state.activeUnitId);
  while (active && order.length < count) {
    order.push(active.unitId);
    active.actionsLeft--;
    active.nextActionAt += waitTime(active, content);
    active = nextUnit(copy.units);
  }
  return order;
}
