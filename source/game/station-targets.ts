import type { GameContent } from '../contracts/content.ts';
import type { StrategyEngine, StrategyState } from '../contracts/strategy.ts';

export type DestinationKind = 'station' | 'attack' | 'full';

export const destinationLabels: Record<DestinationKind, string> = {
  station: '派駐',
  attack: '進攻',
  full: '空位不足',
};

export function listDestinations(
  state: StrategyState,
  officerIds: string[],
  content: GameContent,
  strategyEngine: StrategyEngine,
): Map<string, DestinationKind> {
  const destinations = new Map<string, DestinationKind>();
  if (officerIds.length === 0 || state.phase !== 'player-actions') return destinations;
  for (const provinceId of strategyEngine.listStationableProvinceIds(state, officerIds, content)) {
    const command = { kind: 'station', provinceId, officerIds } as const;
    const { isAllowed } = strategyEngine.checkCommand(state, command, content);
    destinations.set(provinceId, isAllowed ? 'station' : 'full');
  }
  const teams = strategyEngine.suggestTeams(state, officerIds, content);
  const canTakeAll = teams.flat().length === officerIds.length;
  for (const provinceId of strategyEngine.listAttackableProvinceIds(state, content)) {
    const command = { kind: 'attack', provinceId, teams } as const;
    if (canTakeAll && strategyEngine.checkCommand(state, command, content).isAllowed) {
      destinations.set(provinceId, 'attack');
    }
  }
  return destinations;
}
