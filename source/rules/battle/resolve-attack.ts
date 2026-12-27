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

  function drawRandom() {
    const random = nextRandom(state.randomState);
    state.randomState = random.nextState;
    return random.value;
  }

  function strike(from: BattleUnit, to: BattleUnit, isCounter: boolean) {
    const roll = settings.randomMinimum + drawRandom() * (settings.randomMaximum - settings.randomMinimum);
    const fate = drawRandom();
    const strikeDetails = {
      sourceUnitId: from.unitId, targetUnitId: to.unitId, isCounter, isTrait: isTrait && !isCounter,
    };
    if (fate < settings.missChance) {
      events.push({ kind: 'missed', ...strikeDetails });
      return;
    }
    const isCritical = fate < settings.missChance + settings.criticalChance;
    const actionMultiplier = isCounter ? settings.counterMultiplier :
      isTrait ? troopType(from, content).trait.damageMultiplier : 1;
    const multiplier = actionMultiplier * (isCritical ? settings.criticalMultiplier : 1);
    const result = damage(from, to, content, multiplier, roll);
    to.troops -= result.amount;
    events.push({ kind: 'damage', ...strikeDetails, ...result, isCritical });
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
