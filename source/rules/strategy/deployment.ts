import type { BattleSetup, BattleSide } from '../../contracts/battle.ts';
import type { GameContent } from '../../contracts/content.ts';
import type { OfficerPlacement, StrategyState } from '../../contracts/strategy.ts';
import { nextRandom } from '../shared/random.ts';
import { campaign, troopType } from './forces.ts';
import { describeFighter, garrisonId } from './garrison.ts';

export function roster(state: StrategyState, side: BattleSide) {
  if (!state.pendingBattle) throw new Error('目前沒有待處理的合戰。');
  return side === 'attacker' ? state.pendingBattle.attackerIds : state.pendingBattle.defenderIds;
}

export function matchesRoster(expected: string[], actual: string[]) {
  return expected.length === actual.length && expected.every(id => actual.includes(id));
}

export function suggestPlacements(state: StrategyState, side: BattleSide, content: GameContent): OfficerPlacement[] {
  const counts = { front: 0, back: 0 };
  return roster(state, side).map(officerId => {
    const preferred = troopType(describeFighter(state, officerId, content), content).attackReach === 'front' ? 'front' : 'back';
    const row = counts[preferred] < content.battleSettings.columnsPerRow ? preferred : preferred === 'front' ? 'back' : 'front';
    return { officerId, position: { row, column: counts[row]++ } };
  });
}

export function createBattleSetup(state: StrategyState, playerPlacements: OfficerPlacement[], content: GameContent): BattleSetup {
  const pending = state.pendingBattle;
  if (!pending || state.phase !== 'battle') throw new Error('目前不能開始合戰。');
  if (!matchesRoster(roster(state, pending.playerSide), playerPlacements.map(entry => entry.officerId))) {
    throw new Error('布陣武將與出戰名單不符。');
  }
  const { cityDefenseShare, garrisonDefenseShare } = campaign(content).settings;
  function deploy(side: BattleSide) {
    const placements = pending!.playerSide === side ? playerPlacements : suggestPlacements(state, side, content);
    return placements.map(({ officerId, position }) => {
      const damageReduction = side === 'attacker' ? 0 : officerId === garrisonId ? garrisonDefenseShare : cityDefenseShare;
      const { name, troopTypeId, troops, abilities } = describeFighter(state, officerId, content);
      return { unitId: officerId, characterId: officerId, name, troopTypeId, abilities, troops, position: { ...position },
        ...(damageReduction ? { damageReduction } : {}) };
    });
  }
  return { seed: nextRandom(state.randomState).nextState, attacker: deploy('attacker'), defender: deploy('defender') };
}
