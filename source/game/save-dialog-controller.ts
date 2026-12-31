import type { GameContent } from '../contracts/content.ts';
import type { SaveSlotId, SaveStore } from '../contracts/save.ts';
import type { StrategyState } from '../contracts/strategy.ts';
import { captureFocusKey, restoreFocusByKey } from './element-helpers.ts';
import {
  createSaveDialogOverlay,
  type PendingSaveConfirmation,
  type SaveDialogMode,
} from './render-save-dialog.ts';
import { buildExportFileName } from './save-formatters.ts';
import type { StrategySession } from './strategy-session.ts';

type SaveDialogState = {
  mode: SaveDialogMode;
  noteInput: string;
  feedbackMessage: string | null;
  isErrorFeedback: boolean;
  pendingConfirmation: PendingSaveConfirmation | null;
};

export type SaveDialogControllerOptions = {
  gameArea: HTMLElement;
  content: GameContent;
  saveStore: SaveStore;
  session: StrategySession;
  onBeforeLoadState: () => void;
  onLoadOtherScenario: (state: StrategyState, noticeMessage: string) => void;
  onRequestRender: () => void;
};

export type SaveDialogController = {
  isOpen(): boolean;
  open(mode: SaveDialogMode): void;
  close(): void;
  clearSilent(): void;
  createOverlay(state: StrategyState): { element: HTMLElement; preferredFocusKey: string } | null;
  handleEscapeKey(): boolean;
};

function triggerTextDownload(fileName: string, text: string): void {
  const blob = new Blob([text], { type: 'application/json;charset=utf-8' });
  const address = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = address;
  link.download = fileName;
  document.body.append(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(address);
}

export function createSaveDialogController(
  options: SaveDialogControllerOptions,
): SaveDialogController {
  const { gameArea, content, saveStore, session, onBeforeLoadState, onLoadOtherScenario, onRequestRender } = options;

  let saveDialog: SaveDialogState | null = null;
  let returnFocusKey: string | null = null;

  function executeSaveSlot(slotId: SaveSlotId): void {
    if (saveDialog === null) return;
    const snapshot = session.getSnapshot();
    if (snapshot.state.phase !== 'player-actions') {
      saveDialog = {
        ...saveDialog,
        feedbackMessage: '只有玩家行動階段可以存檔。',
        isErrorFeedback: true,
        pendingConfirmation: null,
      };
      onRequestRender();
      return;
    }
    try {
      const result = saveStore.save(slotId, snapshot.state, saveDialog.noteInput, content);
      saveDialog = {
        ...saveDialog,
        feedbackMessage: result.isSaved ? '存檔成功。' : `存檔失敗：${result.reason}`,
        isErrorFeedback: !result.isSaved,
        pendingConfirmation: null,
      };
    } catch (error) {
      saveDialog = {
        ...saveDialog,
        feedbackMessage:
          error instanceof Error && error.message.trim() !== ''
            ? `存檔失敗：${error.message}`
            : '存檔時發生未知錯誤。',
        isErrorFeedback: true,
        pendingConfirmation: null,
      };
    }
    onRequestRender();
  }

  function executeLoadSlot(slotId: SaveSlotId): void {
    try {
      const result = saveStore.load(slotId, content);
      if (!result.isLoaded) {
        if (saveDialog !== null) {
          saveDialog = {
            ...saveDialog,
            feedbackMessage: `讀檔失敗：${result.reason}`,
            isErrorFeedback: true,
            pendingConfirmation: null,
          };
          onRequestRender();
        }
        return;
      }
      saveDialog = null;
      onBeforeLoadState();
      const notice = result.isBackup
        ? '正式存檔損壞，已自動改用備份存檔復原。'
        : '已成功讀取存檔。';
      if (result.state.scenarioId === content.campaign?.scenario.id) session.loadCampaignState(result.state, notice);
      else onLoadOtherScenario(result.state, notice);
    } catch (error) {
      if (saveDialog !== null) {
        saveDialog = {
          ...saveDialog,
          feedbackMessage:
            error instanceof Error && error.message.trim() !== ''
              ? `讀檔失敗：${error.message}`
              : '讀檔時發生未知錯誤。',
          isErrorFeedback: true,
          pendingConfirmation: null,
        };
        onRequestRender();
      }
    }
  }

  function executeImportSlot(slotId: SaveSlotId, text: string): void {
    if (saveDialog === null) return;
    try {
      const result = saveStore.importText(slotId, text, content);
      saveDialog = {
        ...saveDialog,
        feedbackMessage: result.isSaved ? '已成功匯入存檔。' : `匯入失敗：${result.reason}`,
        isErrorFeedback: !result.isSaved,
        pendingConfirmation: null,
      };
    } catch (error) {
      saveDialog = {
        ...saveDialog,
        feedbackMessage:
          error instanceof Error && error.message.trim() !== ''
            ? `匯入失敗：${error.message}`
            : '匯入存檔時發生未知錯誤。',
        isErrorFeedback: true,
        pendingConfirmation: null,
      };
    }
    onRequestRender();
  }

  function close(): void {
    saveDialog = null;
    onRequestRender();
    restoreFocusByKey(gameArea, returnFocusKey);
    returnFocusKey = null;
  }

  return {
    isOpen(): boolean {
      return saveDialog !== null;
    },

    open(mode: SaveDialogMode): void {
      returnFocusKey = captureFocusKey(gameArea);
      saveDialog = {
        mode,
        noteInput: '',
        feedbackMessage: null,
        isErrorFeedback: false,
        pendingConfirmation: null,
      };
      onRequestRender();
    },

    close,

    clearSilent(): void {
      saveDialog = null;
    },

    createOverlay(state: StrategyState) {
      if (saveDialog === null) return null;
      const slots = saveStore.listSlots(content);
      const element = createSaveDialogOverlay({
        content,
        mode: saveDialog.mode,
        canSave: state.phase === 'player-actions',
        slots,
        noteInput: saveDialog.noteInput,
        feedbackMessage: saveDialog.feedbackMessage,
        isErrorFeedback: saveDialog.isErrorFeedback,
        pendingConfirmation: saveDialog.pendingConfirmation,
        onChangeMode(nextMode) {
          if (saveDialog === null) return;
          saveDialog = {
            ...saveDialog,
            mode: nextMode,
            pendingConfirmation: null,
            feedbackMessage: null,
          };
          onRequestRender();
        },
        onChangeNote(note) {
          if (saveDialog === null) return;
          saveDialog = { ...saveDialog, noteInput: note };
        },
        onRequestSave(slotId) {
          if (saveDialog === null) return;
          const slot = slots.find((entry) => entry.slotId === slotId);
          if (slot !== undefined && slot.status !== 'empty') {
            saveDialog = {
              ...saveDialog,
              pendingConfirmation: { kind: 'overwrite', slotId },
              feedbackMessage: null,
            };
            onRequestRender();
            return;
          }
          executeSaveSlot(slotId);
        },
        onRequestLoad(slotId) {
          if (saveDialog === null) return;
          saveDialog = {
            ...saveDialog,
            pendingConfirmation: { kind: 'load', slotId },
            feedbackMessage: null,
          };
          onRequestRender();
        },
        onExportSlot(slotId) {
          if (saveDialog === null) return;
          const exportedText = saveStore.exportText(slotId, content);
          if (exportedText === null) {
            saveDialog = {
              ...saveDialog,
              feedbackMessage: '匯出失敗：無法讀取此欄位存檔。',
              isErrorFeedback: true,
            };
            onRequestRender();
            return;
          }
          triggerTextDownload(buildExportFileName(slotId), exportedText);
          saveDialog = {
            ...saveDialog,
            feedbackMessage: `已匯出 ${buildExportFileName(slotId)}。`,
            isErrorFeedback: false,
          };
          onRequestRender();
        },
        onImportTextSelected(slotId, text) {
          if (saveDialog === null) return;
          const slot = slots.find((entry) => entry.slotId === slotId);
          if (slot !== undefined && slot.status !== 'empty') {
            saveDialog = {
              ...saveDialog,
              pendingConfirmation: { kind: 'import-overwrite', slotId, text },
              feedbackMessage: null,
            };
            onRequestRender();
            return;
          }
          executeImportSlot(slotId, text);
        },
        onImportError(message) {
          if (saveDialog === null) return;
          saveDialog = {
            ...saveDialog,
            feedbackMessage: message,
            isErrorFeedback: true,
            pendingConfirmation: null,
          };
          onRequestRender();
        },
        onConfirmPending() {
          if (saveDialog === null || saveDialog.pendingConfirmation === null) return;
          const pending = saveDialog.pendingConfirmation;
          if (pending.kind === 'overwrite') {
            executeSaveSlot(pending.slotId);
          } else if (pending.kind === 'load') {
            executeLoadSlot(pending.slotId);
          } else {
            executeImportSlot(pending.slotId, pending.text);
          }
        },
        onCancelPending() {
          if (saveDialog === null) return;
          saveDialog = { ...saveDialog, pendingConfirmation: null };
          onRequestRender();
        },
        onClose: close,
      });
      return {
        element,
        preferredFocusKey:
          saveDialog.pendingConfirmation !== null ? 'save-confirm-cancel' : 'save-dialog-close',
      };
    },

    handleEscapeKey(): boolean {
      if (saveDialog === null) return false;
      if (saveDialog.pendingConfirmation !== null) {
        saveDialog = { ...saveDialog, pendingConfirmation: null };
        onRequestRender();
      } else {
        close();
      }
      return true;
    },
  };
}
