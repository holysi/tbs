import type { GameContent } from '../../contracts/content.ts';
import type { ProvinceState, StrategyStep } from '../../contracts/strategy.ts';
import { campaign, officer } from './forces.ts';
import { musterMilitia } from './provinces.ts';
import { canDefend, replenishDefenders } from './replenishment.ts';
import { beginSiege, createTeams, listAbleDefenders, splitTeams } from './siege.ts';

export function invade(step: StrategyStep, content: GameContent, target: ProvinceState,
  attackerFactionId: string, teams: string[][]) {
  const { state, events } = step;
  const { scenario } = campaign(content);
  const { provinceId, factionId: defenderFactionId } = target;
  const playerSide = defenderFactionId === scenario.playerFactionId ? 'defender' : 'attacker';
  for (const id of teams.flat()) officer(state, id).hasActed = true;
  events.push({ kind: 'attack-declared', provinceId, attackerFactionId, defenderFactionId });
  if (playerSide === 'attacker') replenishDefenders(step, provinceId, defenderFactionId, content);
  state.pendingBattle = {
    provinceId, attackerFactionId, defenderFactionId, playerSide, attackerIds: [], defenderIds: [],
    attackerTeams: createTeams(teams), defenderTeams: [], remnants: [], round: 1, militia: musterMilitia(provinceId, content),
  };
  if (playerSide === 'defender' && canDefend(state, provinceId, defenderFactionId, content)) {
    state.phase = 'choosing-defenders';
    return;
  }
  beginSiege(step, splitTeams(state, listAbleDefenders(state, provinceId), content), content);
}
