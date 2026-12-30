import type { GameContent } from '../contracts/content.ts';
import type { ScenarioGoals, StrategyState } from '../contracts/strategy.ts';

export type CampaignGoalDisplay = {
  provinceNames: string[];
  protectedNames: string[];
  progressText: string | null;
  protectionText: string | null;
};

const noGoals: ScenarioGoals = { provinceIds: [], protectedOfficerIds: [] };

export function findGoals(content: GameContent): ScenarioGoals {
  return content.campaign?.scenario.goals ?? noGoals;
}

export function describeCampaignGoals(content: GameContent, state: StrategyState | null): CampaignGoalDisplay {
  const { provinceIds, protectedOfficerIds } = findGoals(content);
  const scenario = content.campaign?.scenario;
  const provinceNames = provinceIds.map((id) => scenario?.provinces.find((entry) => entry.id === id)?.name ?? id);
  const protectedNames = protectedOfficerIds.map(
    (id) => content.characters.find((entry) => entry.id === id)?.name ?? id,
  );
  const ownedCount = provinceIds.filter((id) =>
    state?.provinces.some((entry) => entry.provinceId === id && entry.factionId === scenario?.playerFactionId),
  ).length;
  return {
    provinceNames,
    protectedNames,
    progressText:
      provinceNames.length === 0
        ? null
        : `目標：佔領${provinceNames.join('、')}（${ownedCount}／${provinceNames.length}）`,
    protectionText: protectedNames.length === 0 ? null : `不可被俘：${protectedNames.join('、')}`,
  };
}

export function listCapturedNames(content: GameContent, state: StrategyState): string[] {
  const { protectedOfficerIds } = findGoals(content);
  return state.officers
    .filter((officer) => protectedOfficerIds.includes(officer.officerId) && officer.status === 'captive')
    .map((officer) => officer.name);
}
