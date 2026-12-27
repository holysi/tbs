import type { BattleEvent, BattleState, BattleUnit } from '../../contracts/battle.ts';
import type { GameContent } from '../../contracts/content.ts';
import { nextRandom } from '../shared/random.ts';
import { damage } from './damage.ts';
import { findUnit, troopType } from './units.ts';

export function resolveAttack(previous: BattleState, targetUnitId: string, isTrait: boolean, content: GameContent) {
  const state = { ...previous, units: previous.units.map(unit => ({ ...unit })) };
  const source = findUnit(state, state.activeUnitId);
  const target = findUnit(state, targetUnitId);
  const events: BattleEvent[] = [];
  const settings = content.battleSettings;

  function strike(from: BattleUnit, to: BattleUnit, isCounter: boolean) {
    const random = nextRandom(state.randomState);
    state.randomState = random.nextState;
    const roll = settings.randomMinimum + random.value * (settings.randomMaximum - settings.randomMinimum);
    const multiplier = isCounter ? settings.counterMultiplier : isTrait ? troopType(from, content).trait.damageMultiplier : 1;
    const result = damage(from, to, content, multiplier, roll);
    to.troops -= result.amount;
    events.push({
      kind: 'damage', sourceUnitId: from.unitId, targetUnitId: to.unitId,
      isCounter, isTrait: isTrait && !isCounter, ...result,
    });
    if (to.troops === 0) {
      events.push({ kind: 'routed', targetUnitId: to.unitId });
      for (const unit of state.units) {
        if (unit.guardedByUnitId === to.unitId) unit.guardedByUnitId = null;
      }
    }
  }

  let receiver = target;
  if (target.guardedByUnitId !== null) {
    receiver = findUnit(state, target.guardedByUnitId);
    target.guardedByUnitId = null;
    events.push({ kind: 'guard-triggered', sourceUnitId: receiver.unitId, targetUnitId: target.unitId });
  }
  if (receiver.isShielded) {
    receiver.isShielded = false;
    events.push({ kind: 'shield-triggered', targetUnitId: receiver.unitId });
    return { state, events };
  }
  strike(source, receiver, false);
  if (receiver.troops > 0 && troopType(source, content).provokesCounter && troopType(receiver, content).canCounter) {
    strike(receiver, source, true);
  }
  return { state, events };
}
