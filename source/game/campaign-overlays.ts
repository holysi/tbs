import type { GameContent } from '../contracts/content.ts';
import type { AdventureFlowController } from './adventure-flow-controller.ts';
import type { DefenderChoice } from './defender-choice.ts';
import { focusFirstInDialog, trapDialogFocus } from './dialog-focus.ts';
import { captureFocusKey, restoreFocusByKey } from './element-helpers.ts';
import {
  createEndTurnConfirmOverlay,
  createEnemySummaryOverlay,
  createTalentRecruitedOverlay,
} from './render-strategy-overlays.ts';
import type { SaveDialogController } from './save-dialog-controller.ts';
import type { ScreenOverlay } from './screen-overlay.ts';
import type { StrategySession, StrategySessionSnapshot } from './strategy-session.ts';

export type CampaignOverlaysOptions = {
  gameArea: HTMLElement;
  content: GameContent;
  contentAddress: string;
  session: StrategySession;
  saveDialog: SaveDialogController;
  defenderChoice: DefenderChoice;
  adventureController: AdventureFlowController;
  onRequestRender: () => void;
};

export type CampaignOverlays = {
  requestEndTurn(): void;
  createCurrent(snapshot: StrategySessionSnapshot): ScreenOverlay | null;
  show(overlay: ScreenOverlay | null, shell: HTMLElement, previousFocusKey: string | null): void;
  clear(): void;
  handleKeyDown(event: KeyboardEvent, snapshot: StrategySessionSnapshot): boolean;
};

export function createCampaignOverlays(options: CampaignOverlaysOptions): CampaignOverlays {
  const {
    gameArea,
    content,
    contentAddress,
    session,
    saveDialog,
    defenderChoice,
    adventureController,
    onRequestRender,
  } = options;

  let confirmingEndTurn = false;
  let returnFocusKey: string | null = null;
  let shownOverlayKind: string | null = null;

  function endTurn(): void {
    confirmingEndTurn = false;
    session.submitCommand({ kind: 'end-turn' }, session.getSnapshot().commandSequence);
  }

  function cancelEndTurn(): void {
    confirmingEndTurn = false;
    onRequestRender();
    restoreFocusByKey(gameArea, returnFocusKey);
    returnFocusKey = null;
  }

  function createSaveOverlay(snapshot: StrategySessionSnapshot): ScreenOverlay | null {
    const overlay = saveDialog.createOverlay(snapshot.state);
    return overlay === null ? null : { ...overlay, overlayKind: 'save' };
  }

  function createSummaryOverlay(snapshot: StrategySessionSnapshot): ScreenOverlay | null {
    if (snapshot.enemySummaryLines.length === 0) return null;
    return {
      overlayKind: 'enemy-summary',
      preferredFocusKey: 'enemy-summary-close',
      element: createEnemySummaryOverlay({
        turn: snapshot.state.turn,
        lines: snapshot.enemySummaryLines,
        onClose: () => session.dismissEnemySummary(),
      }),
    };
  }

  function createTalentOverlay(snapshot: StrategySessionSnapshot): ScreenOverlay | null {
    if (snapshot.recruitedTalent === null) return null;
    return {
      overlayKind: 'talent-recruited',
      preferredFocusKey: 'talent-recruited-close',
      element: createTalentRecruitedOverlay({
        content,
        contentAddress,
        state: snapshot.state,
        ...snapshot.recruitedTalent,
        onClose: () => session.dismissRecruitedTalent(),
      }),
    };
  }

  function createEndTurnOverlay(snapshot: StrategySessionSnapshot): ScreenOverlay | null {
    if (!confirmingEndTurn) return null;
    return {
      overlayKind: 'end-turn',
      preferredFocusKey: 'end-turn-cancel',
      element: createEndTurnConfirmOverlay({
        remainingActionPoints: snapshot.state.actionPoints,
        onConfirm: endTurn,
        onCancel: cancelEndTurn,
      }),
    };
  }

  function dismissWithKey(event: KeyboardEvent, dismiss: () => void): void {
    if (event.key !== 'Escape' && event.key !== 'Enter') return;
    event.preventDefault();
    dismiss();
  }

  return {
    requestEndTurn(): void {
      const { state } = session.getSnapshot();
      if (state.phase !== 'player-actions') return;
      if (state.actionPoints === 0) {
        endTurn();
        return;
      }
      returnFocusKey = captureFocusKey(gameArea);
      confirmingEndTurn = true;
      onRequestRender();
    },

    createCurrent(snapshot: StrategySessionSnapshot): ScreenOverlay | null {
      return (
        createSaveOverlay(snapshot) ??
        defenderChoice.createOverlay(snapshot) ??
        createSummaryOverlay(snapshot) ??
        createTalentOverlay(snapshot) ??
        adventureController.createSettlementOverlayIfActive() ??
        adventureController.createStoryOverlayIfActive(snapshot) ??
        adventureController.createModalOverlay(snapshot) ??
        createEndTurnOverlay(snapshot)
      );
    },

    show(overlay: ScreenOverlay | null, shell: HTMLElement, previousFocusKey: string | null): void {
      const previousKind = shownOverlayKind;
      shownOverlayKind = overlay?.overlayKind ?? null;
      if (overlay === null) {
        if (previousKind !== null && returnFocusKey !== null) {
          restoreFocusByKey(gameArea, returnFocusKey);
          returnFocusKey = null;
        } else {
          restoreFocusByKey(gameArea, previousFocusKey);
        }
        return;
      }
      shell.append(overlay.element);
      const dialog = overlay.element.querySelector<HTMLElement>('[role="dialog"]');
      if (dialog === null) return;
      const canKeepFocus =
        previousKind === overlay.overlayKind &&
        previousFocusKey !== null &&
        dialog.querySelector(`[data-focus-key="${previousFocusKey}"]`) !== null;
      if (canKeepFocus) restoreFocusByKey(dialog, previousFocusKey);
      else focusFirstInDialog(dialog, overlay.preferredFocusKey);
    },

    clear(): void {
      saveDialog.clearSilent();
      confirmingEndTurn = false;
      shownOverlayKind = null;
    },

    handleKeyDown(event: KeyboardEvent, snapshot: StrategySessionSnapshot): boolean {
      const dialog = gameArea.querySelector<HTMLElement>('[role="dialog"]');
      if (dialog !== null && trapDialogFocus(dialog, event)) return true;

      if (saveDialog.isOpen()) {
        if (event.key === 'Escape') {
          event.preventDefault();
          saveDialog.handleEscapeKey();
        }
        return true;
      }
      if (snapshot.state.phase === 'choosing-defenders') {
        if (event.key === 'Escape' && defenderChoice.handleEscapeKey()) event.preventDefault();
        return true;
      }
      if (snapshot.enemySummaryLines.length > 0) {
        dismissWithKey(event, () => session.dismissEnemySummary());
        return true;
      }
      if (snapshot.recruitedTalent !== null) {
        dismissWithKey(event, () => session.dismissRecruitedTalent());
        return true;
      }
      if (adventureController.handleKeyDown(event, snapshot)) return true;
      if (confirmingEndTurn) {
        if (event.key === 'Escape') {
          event.preventDefault();
          cancelEndTurn();
        }
        return true;
      }
      return false;
    },
  };
}
