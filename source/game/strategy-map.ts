import type { GameContent } from '../contracts/content.ts';
import type { StrategyCommand, StrategyEngine, StrategyState } from '../contracts/strategy.ts';
import type { AdventureFlowController } from './adventure-flow-controller.ts';
import type { OfficerSortMode } from './officer-list.ts';
import {
  renderStrategyScreen,
  type PendingStrategyConfirmation,
  type StrategyLeftTab,
  type StrategySelection,
} from './render-strategy-screen.ts';
import type { TalentPanelCallbacks, TalentPanelState } from './render-talent-panel.ts';
import type { StrategySession, StrategySessionSnapshot } from './strategy-session.ts';
import type { ViewPreferences } from './view-preferences.ts';

export type StrategyMapOptions = {
  gameArea: HTMLElement;
  content: GameContent;
  contentAddress: string;
  strategyEngine: StrategyEngine;
  session: StrategySession;
  adventureController: AdventureFlowController;
  preferences: ViewPreferences;
  onRequestRender: () => void;
  onReturnToTitle: () => void;
  onOpenSaveDialog: () => void;
  onOpenLoadDialog: () => void;
  onQuickSave: () => void;
  onQuickLoad: () => void;
  onRequestEndTurn: () => void;
};

export type StrategyMap = {
  reset(selectedProvinceId: string | undefined): void;
  render(snapshot: StrategySessionSnapshot): HTMLElement;
  handleEscapeKey(): boolean;
};

export function createStrategyMap(options: StrategyMapOptions): StrategyMap {
  const {
    gameArea,
    content,
    contentAddress,
    strategyEngine,
    session,
    adventureController,
    preferences,
    onRequestRender,
    onReturnToTitle,
    onOpenSaveDialog,
    onOpenLoadDialog,
    onQuickSave,
    onQuickLoad,
    onRequestEndTurn,
  } = options;
  const { scenario } = content.campaign!;

  let leftTab: StrategyLeftTab = 'officers';
  let selection: StrategySelection = selectProvince(undefined);
  let selectedAttackerIds: string[] = [];
  let replenishAmount = 100;
  let selectedPersuaderId: string | null = null;
  let pendingConfirmation: PendingStrategyConfirmation = null;
  let officerSortMode: OfficerSortMode = 'availability';
  let showOnlyAvailableOfficers = false;
  let talentPanelState: TalentPanelState = { selectedSearcherId: null, confirmingSearch: false };

  function selectProvince(provinceId: string | undefined): StrategySelection {
    return { kind: 'province', provinceId: provinceId ?? scenario.provinces[0]?.id ?? '' };
  }

  function submit(command: StrategyCommand): void {
    session.submitCommand(command, session.getSnapshot().commandSequence);
  }

  function ensureSelectionValid(state: StrategyState): void {
    if (selection.kind === 'province') return;
    const { officerId } = selection;
    const expectedStatus = selection.kind === 'officer' ? 'serving' : 'captive';
    const isValid = state.officers.some(
      (entry) =>
        entry.officerId === officerId &&
        entry.factionId === scenario.playerFactionId &&
        entry.status === expectedStatus,
    );
    if (isValid) return;
    if (selection.kind === 'captive') leftTab = 'officers';
    selection = selectProvince(
      state.provinces.find((entry) => entry.factionId === scenario.playerFactionId)?.provinceId,
    );
  }

  function render(snapshot: StrategySessionSnapshot): HTMLElement {
    const { state } = snapshot;
    ensureSelectionValid(state);
    return renderStrategyScreen(gameArea, {
      content,
      contentAddress,
      state,
      strategyEngine,
      logEntries: snapshot.logEntries,
      problems: preferences.problems,
      problemsExpanded: preferences.areProblemsExpanded,
      noticeMessage: snapshot.noticeMessage,
      errorMessage: snapshot.errorMessage,
      leftTab,
      selection,
      selectedAttackerIds,
      replenishAmount,
      selectedPersuaderId,
      pendingConfirmation,
      officerSortMode,
      showOnlyAvailableOfficers,
      onToggleProblems() {
        preferences.areProblemsExpanded = !preferences.areProblemsExpanded;
        onRequestRender();
      },
      onReturnToTitle,
      onDismissMessages() {
        session.clearMessages();
      },
      onSelectLeftTab(tab) {
        leftTab = tab;
        pendingConfirmation = null;
        onRequestRender();
      },
      onSelectProvince(provinceId) {
        selection = { kind: 'province', provinceId };
        pendingConfirmation = null;
        talentPanelState = { ...talentPanelState, confirmingSearch: false };
        adventureController.resetPanelState();
        onRequestRender();
      },
      onSelectOfficer(officerId) {
        selection = { kind: 'officer', officerId };
        leftTab = 'officers';
        pendingConfirmation = null;
        talentPanelState = { ...talentPanelState, confirmingSearch: false };
        adventureController.resetPanelState();
        const officer = state.officers.find((entry) => entry.officerId === officerId);
        if (officer !== undefined) {
          const missing = Math.max(0, officer.troopLimit - officer.troops);
          replenishAmount = Math.min(100, missing);
        }
        onRequestRender();
      },
      onSelectCaptive(officerId) {
        selection = { kind: 'captive', officerId };
        leftTab = 'captives';
        pendingConfirmation = null;
        onRequestRender();
      },
      onToggleAttacker(officerId) {
        pendingConfirmation = null;
        if (selectedAttackerIds.includes(officerId)) {
          selectedAttackerIds = selectedAttackerIds.filter((id) => id !== officerId);
        } else if (selectedAttackerIds.length < content.battleSettings.maximumUnitsPerSide) {
          selectedAttackerIds = [...selectedAttackerIds, officerId];
        }
        onRequestRender();
      },
      onChangeReplenishAmount(amount) {
        replenishAmount = amount;
        onRequestRender();
      },
      onSubmitReplenish(officerId, troops) {
        pendingConfirmation = null;
        submit({ kind: 'replenish', officerId, troops });
      },
      onSelectPersuader(officerId) {
        selectedPersuaderId = officerId;
        pendingConfirmation = null;
        onRequestRender();
      },
      onSetPendingConfirmation(confirmation) {
        pendingConfirmation = confirmation;
        onRequestRender();
      },
      onConfirmAttack(provinceId, officerIds) {
        pendingConfirmation = null;
        selectedAttackerIds = [];
        submit({ kind: 'attack', provinceId, officerIds });
      },
      onConfirmConstruct(officerId) {
        pendingConfirmation = null;
        submit({ kind: 'construct', officerId });
      },
      onConfirmScout(provinceId) {
        pendingConfirmation = null;
        submit({ kind: 'scout', provinceId });
      },
      onConfirmTrain(officerId) {
        pendingConfirmation = null;
        submit({ kind: 'train', officerId });
      },
      onConfirmPersuade(officerId, captiveId) {
        pendingConfirmation = null;
        submit({ kind: 'persuade', officerId, captiveId });
      },
      onConfirmReplenishAll() {
        pendingConfirmation = null;
        session.submitReplenishAll(session.getSnapshot().commandSequence);
      },
      onChangeOfficerSortMode(mode) {
        officerSortMode = mode;
        onRequestRender();
      },
      onToggleOnlyAvailableOfficers(onlyAvailable) {
        showOnlyAvailableOfficers = onlyAvailable;
        onRequestRender();
      },
      onOpenSaveDialog,
      onOpenLoadDialog,
      onQuickSave,
      onQuickLoad,
      onOpenItemsDialog: () => adventureController.openModal('items'),
      onOpenShopDialog: () => adventureController.openModal('shop'),
      onOpenGalleryDialog: () => adventureController.openModal('gallery'),
      adventurePanelState: adventureController.getPanelState(),
      adventurePanelCallbacks: adventureController.getPanelCallbacks(),
      talentPanelState,
      talentPanelCallbacks: {
        onSelectSearcher(officerId) {
          talentPanelState = { selectedSearcherId: officerId, confirmingSearch: false };
          onRequestRender();
        },
        onRequestSearch() {
          talentPanelState = { ...talentPanelState, confirmingSearch: true };
          adventureController.resetPanelState();
          onRequestRender();
        },
        onCancelSearch() {
          talentPanelState = { ...talentPanelState, confirmingSearch: false };
          onRequestRender();
        },
        onConfirmSearch(provinceId, officerId) {
          talentPanelState = { ...talentPanelState, confirmingSearch: false };
          submit({ kind: 'search-talent', provinceId, officerId });
        },
      } satisfies TalentPanelCallbacks,
      onRequestEndTurn,
    });
  }

  return {
    render,

    reset(selectedProvinceId: string | undefined): void {
      selection = selectProvince(selectedProvinceId);
      leftTab = 'officers';
      officerSortMode = 'availability';
      showOnlyAvailableOfficers = false;
      talentPanelState = { selectedSearcherId: null, confirmingSearch: false };
      selectedAttackerIds = [];
      pendingConfirmation = null;
    },

    handleEscapeKey(): boolean {
      if (talentPanelState.confirmingSearch) {
        talentPanelState = { ...talentPanelState, confirmingSearch: false };
      } else if (pendingConfirmation !== null) {
        pendingConfirmation = null;
      } else {
        return false;
      }
      onRequestRender();
      return true;
    },
  };
}
