import type { CollectionStore } from '../contracts/collection.ts';
import type { ContentProblem, GameContent } from '../contracts/content.ts';
import type { SaveSlotId, SaveStore } from '../contracts/save.ts';
import type { StrategyState } from '../contracts/strategy.ts';
import { selectScenario } from '../content/select-scenario.ts';
import { focusFirstInDialog, trapDialogFocus } from './dialog-focus.ts';
import { captureFocusKey, restoreFocusByKey } from './element-helpers.ts';
import { countGallery } from './gallery-entries.ts';
import { createGalleryView, galleryCloseKey, type GalleryView } from './gallery-view.ts';
import {
  createSaveDialogOverlay,
  type PendingSaveConfirmation,
} from './render-save-dialog.ts';
import { renderScenarioIntroScreen, renderTitleScreen } from './render-title-screen.ts';
import { buildExportFileName } from './save-formatters.ts';
import { buildTitleAvailability } from './title-availability.ts';

export type TitleFlowOptions = {
  gameArea: HTMLElement;
  content: GameContent;
  contentAddress: string;
  saveStore: SaveStore;
  collectionStore: CollectionStore;
  problems: ContentProblem[];
  onStartNewCampaign: (scenarioId: string) => void;
  onEnterLoadedCampaign: (state: StrategyState, noticeMessage: string | null) => void;
  onEnterPracticeBattle: () => void;
};

export type TitleFlow = {
  showTitle(): void;
  handleKeyDown(event: KeyboardEvent): void;
  dispose(): void;
};

type TitleLoadDialogState = {
  feedbackMessage: string | null;
  isErrorFeedback: boolean;
  pendingConfirmation: PendingSaveConfirmation | null;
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

export function createTitleFlow(options: TitleFlowOptions): TitleFlow {
  const {
    gameArea,
    content,
    contentAddress,
    saveStore,
    collectionStore,
    problems,
    onStartNewCampaign,
    onEnterLoadedCampaign,
    onEnterPracticeBattle,
  } = options;

  let disposed = false;
  let problemsExpanded = false;
  let currentSubView: 'title' | 'intro' = 'title';
  let errorMessage: string | null = null;
  let loadDialog: TitleLoadDialogState | null = null;
  let returnFocusKey: string | null = null;
  let galleryView: GalleryView | null = null;
  let introContent = content;

  function openGallery(): void {
    returnFocusKey = captureFocusKey(gameArea);
    galleryView = createGalleryView({
      content,
      contentAddress,
      reading: collectionStore.read(content),
      onClose: closeGallery,
    });
    renderTitle();
  }

  function closeGallery(): void {
    galleryView = null;
    renderTitle();
    restoreFocusByKey(gameArea, returnFocusKey);
    returnFocusKey = null;
  }

  function executeLoad(slotId: SaveSlotId): void {
    try {
      const result = saveStore.load(slotId, content);
      if (!result.isLoaded) {
        if (loadDialog !== null) {
          loadDialog = {
            feedbackMessage: `讀檔失敗：${result.reason}`,
            isErrorFeedback: true,
            pendingConfirmation: null,
          };
        } else {
          errorMessage = `繼續遊戲失敗：${result.reason}`;
        }
        renderTitle();
        return;
      }
      loadDialog = null;
      errorMessage = null;
      const notice = result.isBackup ? '正式存檔損壞，已自動改用備份存檔復原。' : null;
      onEnterLoadedCampaign(result.state, notice);
    } catch (error) {
      const message =
        error instanceof Error && error.message.trim() !== ''
          ? error.message
          : '讀取存檔時發生未知錯誤';
      if (loadDialog !== null) {
        loadDialog = {
          feedbackMessage: `讀檔失敗：${message}`,
          isErrorFeedback: true,
          pendingConfirmation: null,
        };
      } else {
        errorMessage = `繼續遊戲失敗：${message}`;
      }
      renderTitle();
    }
  }

  function executeImport(slotId: SaveSlotId, text: string): void {
    if (loadDialog === null) return;
    try {
      const result = saveStore.importText(slotId, text, content);
      if (result.isSaved) collectionStore.recordSaves(saveStore, content);
      loadDialog = {
        feedbackMessage: result.isSaved ? '已成功匯入存檔。' : `匯入失敗：${result.reason}`,
        isErrorFeedback: !result.isSaved,
        pendingConfirmation: null,
      };
    } catch (error) {
      loadDialog = {
        feedbackMessage:
          error instanceof Error && error.message.trim() !== ''
            ? `匯入失敗：${error.message}`
            : '匯入存檔時發生未知錯誤',
        isErrorFeedback: true,
        pendingConfirmation: null,
      };
    }
    renderTitle();
  }

  function renderIntro(): void {
    if (disposed || introContent.campaign === null) return;
    const { id: scenarioId } = introContent.campaign.scenario;
    const focusKey = captureFocusKey(gameArea);
    currentSubView = 'intro';
    renderScenarioIntroScreen(gameArea, {
      content: introContent,
      onSelectScenario(id) {
        introContent = selectScenario(content, id) ?? introContent;
        renderIntro();
      },
      problems,
      problemsExpanded,
      onToggleProblems() {
        problemsExpanded = !problemsExpanded;
        renderIntro();
      },
      onConfirmStart() {
        onStartNewCampaign(scenarioId);
      },
      onReturnToTitle() {
        renderTitle();
      },
    });
    restoreFocusByKey(gameArea, focusKey);
  }

  function renderTitle(): void {
    if (disposed) return;
    const focusKey = captureFocusKey(gameArea);
    const hadDialog = gameArea.querySelector('[role="dialog"]') !== null;
    currentSubView = 'title';
    const availability = buildTitleAvailability(content, saveStore, problems);

    renderTitleScreen(gameArea, {
      content,
      availability,
      galleryCounts: countGallery(collectionStore.read(content).collection, content),
      problems,
      problemsExpanded,
      errorMessage,
      onToggleProblems() {
        problemsExpanded = !problemsExpanded;
        renderTitle();
      },
      onContinue() {
        errorMessage = null;
        executeLoad('automatic');
      },
      onStartNewCampaign() {
        errorMessage = null;
        renderIntro();
      },
      onOpenLoadDialog() {
        errorMessage = null;
        returnFocusKey = captureFocusKey(gameArea);
        loadDialog = {
          feedbackMessage: null,
          isErrorFeedback: false,
          pendingConfirmation: null,
        };
        renderTitle();
      },
      onOpenGallery: openGallery,
      onStartPracticeBattle() {
        onEnterPracticeBattle();
      },
    });

    if (galleryView !== null) {
      gameArea.firstElementChild?.append(galleryView.element);
      focusFirstInDialog(galleryView.element, galleryCloseKey);
      return;
    }

    if (loadDialog !== null && content.campaign !== null) {
      const slots = saveStore.listSlots(content);
      const overlay = createSaveDialogOverlay({
        content,
        mode: 'load',
        canSave: false,
        slots,
        noteInput: '',
        feedbackMessage: loadDialog.feedbackMessage,
        isErrorFeedback: loadDialog.isErrorFeedback,
        pendingConfirmation: loadDialog.pendingConfirmation,
        onChangeMode() {},
        onChangeNote() {},
        onRequestSave() {},
        onRequestLoad(slotId) {
          if (loadDialog === null) return;
          loadDialog = {
            ...loadDialog,
            pendingConfirmation: { kind: 'load', slotId },
            feedbackMessage: null,
          };
          renderTitle();
        },
        onExportSlot(slotId) {
          if (loadDialog === null) return;
          const exported = saveStore.exportText(slotId, content);
          if (exported === null) {
            loadDialog = {
              ...loadDialog,
              feedbackMessage: '匯出失敗：無法讀取此欄位存檔。',
              isErrorFeedback: true,
            };
            renderTitle();
            return;
          }
          triggerTextDownload(buildExportFileName(slotId), exported);
          loadDialog = {
            ...loadDialog,
            feedbackMessage: `已匯出 ${buildExportFileName(slotId)}。`,
            isErrorFeedback: false,
          };
          renderTitle();
        },
        onImportTextSelected(slotId, text) {
          if (loadDialog === null) return;
          const slot = slots.find((entry) => entry.slotId === slotId);
          if (slot !== undefined && slot.status !== 'empty') {
            loadDialog = {
              ...loadDialog,
              pendingConfirmation: { kind: 'import-overwrite', slotId, text },
              feedbackMessage: null,
            };
            renderTitle();
            return;
          }
          executeImport(slotId, text);
        },
        onImportError(message) {
          if (loadDialog === null) return;
          loadDialog = { feedbackMessage: message, isErrorFeedback: true, pendingConfirmation: null };
          renderTitle();
        },
        onConfirmPending() {
          if (loadDialog === null || loadDialog.pendingConfirmation === null) return;
          const pending = loadDialog.pendingConfirmation;
          if (pending.kind === 'load') {
            executeLoad(pending.slotId);
          } else if (pending.kind === 'import-overwrite') {
            executeImport(pending.slotId, pending.text);
          }
        },
        onCancelPending() {
          if (loadDialog === null) return;
          loadDialog = { ...loadDialog, pendingConfirmation: null };
          renderTitle();
        },
        onClose() {
          loadDialog = null;
          renderTitle();
          restoreFocusByKey(gameArea, returnFocusKey);
          returnFocusKey = null;
        },
      });
      gameArea.firstElementChild?.append(overlay);
      const dialogElement = overlay.querySelector<HTMLElement>('[role="dialog"]');
      if (dialogElement !== null) {
        if (!hadDialog) {
          focusFirstInDialog(
            dialogElement,
            loadDialog.pendingConfirmation !== null ? 'save-confirm-cancel' : 'save-dialog-close',
          );
        } else if (focusKey !== null) {
          restoreFocusByKey(dialogElement, focusKey);
        }
      }
      return;
    }

    restoreFocusByKey(gameArea, focusKey);
  }

  return {
    showTitle(): void {
      loadDialog = null;
      galleryView = null;
      errorMessage = null;
      problemsExpanded = false;
      collectionStore.recordSaves(saveStore, content);
      renderTitle();
    },

    handleKeyDown(event: KeyboardEvent): void {
      if (disposed) return;
      if (galleryView !== null) {
        if (trapDialogFocus(galleryView.element, event) || event.key !== 'Escape') return;
        event.preventDefault();
        if (!galleryView.closePreview()) closeGallery();
        return;
      }
      if (currentSubView === 'title' && loadDialog !== null) {
        const dialogElement = gameArea.querySelector<HTMLElement>('[role="dialog"]');
        if (dialogElement !== null && trapDialogFocus(dialogElement, event)) {
          return;
        }
        if (event.key === 'Escape') {
          event.preventDefault();
          if (loadDialog.pendingConfirmation !== null) {
            loadDialog = { ...loadDialog, pendingConfirmation: null };
            renderTitle();
          } else {
            loadDialog = null;
            renderTitle();
            restoreFocusByKey(gameArea, returnFocusKey);
            returnFocusKey = null;
          }
        }
        return;
      }
      if (currentSubView === 'intro' && event.key === 'Escape') {
        event.preventDefault();
        renderTitle();
      }
    },

    dispose(): void {
      disposed = true;
    },
  };
}
