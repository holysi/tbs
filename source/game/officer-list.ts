import type { GameContent } from '../contracts/content.ts';
import type { OfficerState, StrategyEngine, StrategyState } from '../contracts/strategy.ts';

export type OfficerSortMode = 'availability' | 'troop-type' | 'strength';

export type OfficerListOptions = {
  currentTurn: number;
  sortMode: OfficerSortMode;
  onlyAvailable: boolean;
  content: GameContent;
  strategyEngine: StrategyEngine;
};

export function isOfficerActionable(officer: OfficerState, currentTurn: number): boolean {
  return (
    officer.status === 'serving' &&
    !officer.hasActed &&
    officer.availableFromTurn <= currentTurn &&
    officer.troops > 0
  );
}

function resolveAvailabilityRank(officer: OfficerState, currentTurn: number): number {
  if (officer.availableFromTurn > currentTurn) return 3;
  if (officer.hasActed) return 2;
  if (officer.troops <= 0) return 1;
  return 0;
}

export function sortAndFilterPlayerOfficers(
  officers: OfficerState[],
  options: OfficerListOptions,
): OfficerState[] {
  const { currentTurn, sortMode, onlyAvailable, content, strategyEngine } = options;
  const filtered = onlyAvailable
    ? officers.filter((officer) => isOfficerActionable(officer, currentTurn))
    : officers;

  const troopOrder = new Map<string, number>(
    content.troopTypes.map((troopType, index) => [troopType.id, index]),
  );

  const decorated = filtered.map((officer, originalIndex) => ({
    officer,
    originalIndex,
    availabilityRank: resolveAvailabilityRank(officer, currentTurn),
    troopOrderIndex: troopOrder.get(officer.troopTypeId) ?? Number.MAX_SAFE_INTEGER,
    strength: strategyEngine.calculateOfficerStrength(officer, content),
  }));

  decorated.sort((left, right) => {
    if (sortMode === 'availability') {
      if (left.availabilityRank !== right.availabilityRank) {
        return left.availabilityRank - right.availabilityRank;
      }
      if (left.strength !== right.strength) {
        return right.strength - left.strength;
      }
      return left.originalIndex - right.originalIndex;
    }

    if (sortMode === 'troop-type') {
      if (left.troopOrderIndex !== right.troopOrderIndex) {
        return left.troopOrderIndex - right.troopOrderIndex;
      }
      if (left.strength !== right.strength) {
        return right.strength - left.strength;
      }
      if (left.availabilityRank !== right.availabilityRank) {
        return left.availabilityRank - right.availabilityRank;
      }
      return left.originalIndex - right.originalIndex;
    }

    if (left.strength !== right.strength) {
      return right.strength - left.strength;
    }
    if (left.availabilityRank !== right.availabilityRank) {
      return left.availabilityRank - right.availabilityRank;
    }
    return left.originalIndex - right.originalIndex;
  });

  return decorated.map((entry) => entry.officer);
}

export function canPickOfficer(officer: OfficerState, currentTurn: number): boolean {
  return isOfficerActionable({ ...officer, troops: 1 }, currentTurn);
}

export function listRearOfficers(state: StrategyState, content: GameContent): OfficerState[] {
  const { playerFactionId } = content.campaign!.scenario;
  return state.officers.filter(
    (entry) => entry.status === 'serving' && entry.factionId === playerFactionId && entry.locationProvinceId === '',
  );
}

export type OfficerGroup = { provinceId: string; officers: OfficerState[] };

export function groupOfficersByProvince(
  officers: OfficerState[],
  state: StrategyState,
  content: GameContent,
  strategyEngine: StrategyEngine,
): OfficerGroup[] {
  const playerFactionId = content.campaign!.scenario.playerFactionId;
  const owned = state.provinces
    .filter((entry) => entry.factionId === playerFactionId)
    .map(({ provinceId }) => strategyEngine.summarizeProvince(state, provinceId, content))
    .sort((left, right) => Number(right.isCapital) - Number(left.isCapital));
  const groups = [...owned.map((entry) => entry.provinceId), ''].map((provinceId) => ({
    provinceId,
    officers: officers.filter((officer) => officer.locationProvinceId === provinceId),
  }));
  return groups.filter((group) => group.provinceId !== '' || group.officers.length > 0);
}
