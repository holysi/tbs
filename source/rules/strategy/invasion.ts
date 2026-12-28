import type { GameContent } from '../../contracts/content.ts';
import type { ProvinceState, StrategyStep } from '../../contracts/strategy.ts';
import { conquer } from './conquest.ts';
import { gainQuietly, reward } from './experience.ts';
import { campaign, strongestDefenders } from './forces.ts';
import { canReplenishDefenders, replenishDefenders } from './replenishment.ts';

export function invade(step: StrategyStep, content: GameContent, target: ProvinceState,
  attackerFactionId: string, attackerIds: string[]) {
  const { state, events } = step;
  const { scenario, settings } = campaign(content);
  const { provinceId, factionId: defenderFactionId } = target;
  const playerSide = defenderFactionId === scenario.playerFactionId ? 'defender' : 'attacker';
  events.push({ kind: 'attack-declared', provinceId, attackerFactionId, defenderFactionId });
  if (playerSide === 'attacker') replenishDefenders(step, defenderFactionId, content);
  const canRally = playerSide === 'defender' && canReplenishDefenders(state, defenderFactionId, content);
  const defenderIds = strongestDefenders(state, defenderFactionId, content).map(entry => entry.officerId);
  state.pendingBattle = { provinceId, attackerFactionId, defenderFactionId, attackerIds, defenderIds, playerSide };
  if (!defenderIds.length && !canRally) {
    if (attackerFactionId === scenario.playerFactionId) reward(step, attackerIds, false, content);
    else gainQuietly(state, attackerIds, settings.sortieExperience, content);
    conquer(step, content, true);
    state.pendingBattle = null;
  } else if (playerSide === 'defender') {
    state.pendingBattle.defenderIds = [];
    state.phase = 'choosing-defenders';
  } else {
    state.phase = 'battle';
  }
}
