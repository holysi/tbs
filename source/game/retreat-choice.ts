import type { GameContent } from '../contracts/content.ts';
import type { RetreatChoice, StrategyEngine } from '../contracts/strategy.ts';
import { createRetreatChoiceOverlay } from './render-retreat-choice.ts';
import type { ScreenOverlay } from './screen-overlay.ts';
import type { StrategySession, StrategySessionSnapshot } from './strategy-session.ts';

export type RetreatSelectionOptions = {
  content: GameContent;
  contentAddress: string;
  strategyEngine: StrategyEngine;
  session: StrategySession;
  onRequestRender: () => void;
};

export type RetreatSelection = {
  createOverlay(snapshot: StrategySessionSnapshot): ScreenOverlay | null;
};

export function createRetreatSelection(options: RetreatSelectionOptions): RetreatSelection {
  const { content, contentAddress, strategyEngine, session, onRequestRender } = options;
  let choices: RetreatChoice[] = [];
  let chosenSequence = -1;

  return {
    createOverlay(snapshot: StrategySessionSnapshot): ScreenOverlay | null {
      const { state, commandSequence, errorMessage } = snapshot;
      if (state.phase !== 'choosing-retreat' || state.pendingRetreat === null) return null;
      if (chosenSequence !== commandSequence) {
        choices = strategyEngine.suggestRetreat(state, content);
        chosenSequence = commandSequence;
      }
      return {
        overlayKind: 'retreat-choice',
        preferredFocusKey: 'retreat-confirm',
        element: createRetreatChoiceOverlay({
          content,
          contentAddress,
          state,
          strategyEngine,
          choices,
          check: strategyEngine.checkCommand(state, { kind: 'retreat', choices }, content),
          errorMessage,
          onChoose(officerId, provinceId) {
            choices = choices.map((entry) => (entry.officerId === officerId ? { officerId, provinceId } : entry));
            onRequestRender();
          },
          onSuggest() {
            choices = strategyEngine.suggestRetreat(state, content);
            onRequestRender();
          },
          onConfirm: () => session.submitCommand({ kind: 'retreat', choices }, commandSequence),
        }),
      };
    },
  };
}
