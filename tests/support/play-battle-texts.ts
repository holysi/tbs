import type { GameContent } from '../../source/contracts/content.ts';
import { formatBattleEvent } from '../../source/game/battle-formatters.ts';
import { buildBattleSetup } from '../../source/game/formation-state.ts';
import { resolvePracticeRoster } from '../../source/game/practice-roster.ts';
import { battleEngine } from '../../source/rules/battle/battle-engine.ts';

export function playBattleTexts(content: GameContent, rosterText: string, seed: number): string[] {
  const { formation } = resolvePracticeRoster(rosterText, content);
  let state = battleEngine.createBattle(buildBattleSetup(formation, content, seed), content);
  const texts: string[] = [];
  while (state.outcome === null) {
    const step = battleEngine.applyCommand(state, battleEngine.chooseCommand(state, content), content);
    texts.push(...step.events.map((event) => formatBattleEvent(event, step.state.units, content)));
    state = step.state;
  }
  return texts;
}
