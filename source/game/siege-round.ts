import type { GameContent } from '../contracts/content.ts';
import type { StrategyEngine } from '../contracts/strategy.ts';
import { createSiegeRoundOverlay } from './render-siege-round.ts';
import type { ScreenOverlay } from './screen-overlay.ts';
import type { StrategySession, StrategySessionSnapshot } from './strategy-session.ts';

export type SiegeRoundOptions = {
  content: GameContent;
  contentAddress: string;
  strategyEngine: StrategyEngine;
  session: StrategySession;
  onRequestRender: () => void;
};

export type SiegeRound = {
  createOverlay(snapshot: StrategySessionSnapshot): ScreenOverlay | null;
};

export function createSiegeRound(options: SiegeRoundOptions): SiegeRound {
  const { content, contentAddress, strategyEngine, session, onRequestRender } = options;
  let selection = { commandSequence: -1, teamIndex: 0 };

  return {
    createOverlay(snapshot: StrategySessionSnapshot): ScreenOverlay | null {
      const { state, commandSequence, siegeLines, errorMessage } = snapshot;
      if (state.phase !== 'choosing-team' || state.pendingBattle === null) return null;
      const siege = strategyEngine.viewSiege(state, content);
      if (selection.commandSequence !== commandSequence) {
        selection = { commandSequence, teamIndex: siege.ownTeams.findIndex((team) => team.isNext) };
      }
      return {
        overlayKind: 'siege-round',
        preferredFocusKey: 'siege-fight',
        element: createSiegeRoundOverlay({
          content,
          contentAddress,
          state,
          siege,
          roundLines: siegeLines,
          selectedTeamIndex: selection.teamIndex,
          errorMessage,
          onSelectTeam(teamIndex) {
            selection = { commandSequence, teamIndex };
            onRequestRender();
          },
          onFight(isDelegated) {
            session.submitCommand(
              { kind: 'send-team', teamIndex: selection.teamIndex, isDelegated },
              commandSequence,
            );
          },
          onWithdraw: () => session.submitCommand({ kind: 'withdraw' }, commandSequence),
        }),
      };
    },
  };
}
