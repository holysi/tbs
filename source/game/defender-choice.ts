import type { GameContent } from '../contracts/content.ts';
import type { StrategyEngine } from '../contracts/strategy.ts';
import { createDefenderChoiceOverlay } from './render-strategy-overlays.ts';
import type { ScreenOverlay } from './screen-overlay.ts';
import type { StrategySession, StrategySessionSnapshot } from './strategy-session.ts';

export type DefenderChoiceOptions = {
  content: GameContent;
  contentAddress: string;
  strategyEngine: StrategyEngine;
  session: StrategySession;
  onRequestRender: () => void;
};

export type DefenderChoice = {
  update(snapshot: StrategySessionSnapshot): void;
  createOverlay(snapshot: StrategySessionSnapshot): ScreenOverlay | null;
  handleEscapeKey(): boolean;
};

export function createDefenderChoice(options: DefenderChoiceOptions): DefenderChoice {
  const { content, contentAddress, strategyEngine, session, onRequestRender } = options;
  const maximumUnits = content.battleSettings.maximumUnitsPerSide;
  let selectedIds: string[] = [];
  let confirmingAbandon = false;
  let wasChoosing = false;

  function suggestDefenders(snapshot: StrategySessionSnapshot): string[] {
    const ready = strategyEngine
      .listDefenderChoices(snapshot.state, content.campaign!.scenario.playerFactionId)
      .filter((choice) => !choice.needsTroops);
    const fresh = ready.filter((choice) => !choice.isTired);
    return (fresh.length > 0 ? fresh : ready).map((choice) => choice.officerId).slice(0, maximumUnits);
  }

  function setConfirmingAbandon(isConfirming: boolean): void {
    confirmingAbandon = isConfirming;
    onRequestRender();
  }

  function submitDefenders(officerIds: string[]): void {
    selectedIds = [];
    confirmingAbandon = false;
    session.submitCommand(
      { kind: 'choose-defenders', officerIds },
      session.getSnapshot().commandSequence,
    );
  }

  return {
    update(snapshot: StrategySessionSnapshot): void {
      const isChoosing = snapshot.state.phase === 'choosing-defenders';
      if (isChoosing && !wasChoosing) {
        selectedIds = suggestDefenders(snapshot);
        confirmingAbandon = false;
      }
      wasChoosing = isChoosing;
    },

    createOverlay(snapshot: StrategySessionSnapshot): ScreenOverlay | null {
      const { state } = snapshot;
      if (state.phase !== 'choosing-defenders' || state.pendingBattle === null) return null;
      return {
        overlayKind: 'defenders',
        preferredFocusKey: confirmingAbandon ? 'abandon-cancel' : undefined,
        element: createDefenderChoiceOverlay({
          content,
          contentAddress,
          state,
          strategyEngine,
          selectedDefenderIds: selectedIds,
          confirmingAbandon,
          errorMessage: snapshot.errorMessage,
          onToggleDefender(officerId) {
            if (selectedIds.includes(officerId)) {
              selectedIds = selectedIds.filter((id) => id !== officerId);
            } else if (selectedIds.length < maximumUnits) {
              selectedIds = [...selectedIds, officerId];
            }
            onRequestRender();
          },
          onReplenishDefenders() {
            session.submitReplenishAll(session.getSnapshot().commandSequence, selectedIds);
          },
          onConfirmDefend: () => submitDefenders(selectedIds),
          onRequestAbandon: () => setConfirmingAbandon(true),
          onCancelAbandon: () => setConfirmingAbandon(false),
          onConfirmAbandon: () => submitDefenders([]),
        }),
      };
    },

    handleEscapeKey(): boolean {
      if (!confirmingAbandon) return false;
      setConfirmingAbandon(false);
      return true;
    },
  };
}
