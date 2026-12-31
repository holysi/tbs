import type { GameContent } from '../contracts/content.ts';

export function selectScenario(content: GameContent, scenarioId: unknown): GameContent | null {
  if (content.campaign?.scenario.id === scenarioId) return content;
  const chosen = content.scenarios?.find(({ campaign }) => campaign.scenario.id === scenarioId);
  return chosen ? { ...content, ...chosen } : null;
}

export function hasScenarioChoice(content: GameContent) {
  return (content.scenarios?.length ?? 0) > 1;
}
