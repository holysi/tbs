import type { GameContent } from '../contracts/content.ts';
import type { StrategyCheck, StrategyEngine, StrategyState } from '../contracts/strategy.ts';
import { calculateCombinedStrength, findProvinceName } from './strategy-formatters.ts';

export type SiegeForecast = {
  actionPointCost: number;
  powerGain: number;
  selectedStrength: number;
  enemyStrength: number | null;
  enemyOfficerCount: number;
  check: StrategyCheck;
};

export type RemainingGuard = { provinceId: string; provinceName: string; count: number };

export function forecastSiege(
  state: StrategyState,
  provinceId: string,
  teams: string[][],
  content: GameContent,
  strategyEngine: StrategyEngine,
): SiegeForecast {
  const filled = teams.filter((team) => team.length > 0);
  return {
    actionPointCost: filled.length,
    powerGain: content.campaign!.settings.powerPerProvince,
    selectedStrength: calculateCombinedStrength(state.officers, filled.flat(), content, strategyEngine),
    enemyStrength: strategyEngine.inspectProvince(state, provinceId, content)?.strength ?? null,
    enemyOfficerCount: strategyEngine.summarizeProvince(state, provinceId, content).officerIds.length,
    check: strategyEngine.checkCommand(state, { kind: 'attack', provinceId, teams: filled }, content),
  };
}

export function countRemainingGuards(
  state: StrategyState,
  officerIds: string[],
  content: GameContent,
): RemainingGuard[] {
  const chosen = state.officers.filter((entry) => officerIds.includes(entry.officerId));
  const provinceIds = [...new Set(chosen.map((entry) => entry.locationProvinceId))];
  return provinceIds.map((provinceId) => ({
    provinceId,
    provinceName: findProvinceName(content, provinceId),
    count: state.officers.filter(
      (entry) =>
        entry.status === 'serving' &&
        entry.factionId === chosen[0]!.factionId &&
        entry.locationProvinceId === provinceId &&
        entry.troops > 0 &&
        entry.availableFromTurn <= state.turn &&
        !officerIds.includes(entry.officerId),
    ).length,
  }));
}
