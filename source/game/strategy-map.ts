import type { GameContent } from '../contracts/content.ts';
import type { OfficerState, StrategyCommand, StrategyEngine, StrategyState } from '../contracts/strategy.ts';
import { formatWording } from '../content/wording.ts';
import type { AdventureFlowController } from './adventure-flow-controller.ts';
import { placeMap, type MapPosition } from './map-panning.ts';
import { canPickOfficer, type OfficerSortMode } from './officer-list.ts';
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
  onOpenSiege: (provinceId: string, officerIds: string[]) => void;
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
    onOpenSiege,
  } = options;
  const { scenario } = content.campaign!;

  let leftTab: StrategyLeftTab = 'officers';
  let selection: StrategySelection = selectProvince(undefined);
  let pickedOfficerIds: string[] = [];
  let replenishAmount = 100;
  let selectedPersuaderId: string | null = null;
  let pendingConfirmation: PendingStrategyConfirmation = null;
  let officerSortMode: OfficerSortMode = 'availability';
  let showOnlyAvailableOfficers = false;
  let collapsedProvinceIds: string[] = [];
  let mapPosition: MapPosition | null = null;
  let revealedProvinceId: string | null = null;
  let talentPanelState: TalentPanelState = { selectedSearcherId: null, confirmingSearch: false };

  function selectProvince(provinceId: string | undefined): StrategySelection {
    return { kind: 'province', provinceId: provinceId ?? scenario.provinces[0]?.id ?? '' };
  }

  function findCapitalProvinceId(state: StrategyState): string | null {
    return (
      state.factions.find((entry) => entry.factionId === scenario.playerFactionId)?.capitalProvinceId ?? null
    );
  }

  function submit(command: StrategyCommand): void {
    session.submitCommand(command, session.getSnapshot().commandSequence);
  }

  function isAtSelection({ officerId, locationProvinceId }: OfficerState): boolean {
    if (selection.kind === 'rear') return locationProvinceId === '';
    if (selection.kind === 'officer') return selection.officerId === officerId && locationProvinceId === '';
    return selection.kind === 'province' && selection.provinceId === locationProvinceId;
  }

  function ensureSelectionValid(state: StrategyState): void {
    pickedOfficerIds = pickedOfficerIds.filter((id) =>
      state.officers.some(
        (entry) => entry.officerId === id && !entry.hasActed && isAtSelection(entry),
      ),
    );
    if (selection.kind === 'province' || selection.kind === 'rear') return;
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
    const shell = renderStrategyScreen(gameArea, {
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
      pickedOfficerIds,
      replenishAmount,
      selectedPersuaderId,
      pendingConfirmation,
      officerSortMode,
      showOnlyAvailableOfficers,
      collapsedProvinceIds,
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
      onSelectRear() {
        selection = { kind: 'rear' };
        pickedOfficerIds = [];
        pendingConfirmation = null;
        onRequestRender();
      },
      onSelectProvince(provinceId) {
        selection = { kind: 'province', provinceId };
        revealedProvinceId = provinceId;
        pickedOfficerIds = [];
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
        const isWaiting =
          officer !== undefined && officer.locationProvinceId === '' && canPickOfficer(officer, state.turn);
        pickedOfficerIds = isWaiting ? [officerId] : [];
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
      onPickOfficers(officerIds) {
        pickedOfficerIds = officerIds;
        onRequestRender();
      },
      onSelectDestination(provinceId, destination) {
        if (destination === 'attack') onOpenSiege(provinceId, pickedOfficerIds);
        else if (destination === 'station') {
          submit({ kind: 'station', provinceId, officerIds: pickedOfficerIds });
        } else {
          const { freeSeats } = strategyEngine.summarizeProvince(state, provinceId, content);
          session.setNotice(
            formatWording(content, 'station-seats-short-notice', {
              free: String(freeSeats),
              picked: String(pickedOfficerIds.length),
            }),
          );
        }
      },
      onOpenSiege: (provinceId) => onOpenSiege(provinceId, []),
      onAssignWork(kind, officerIds) {
        session.submitCommands(
          officerIds.map((officerId) => ({ kind, officerId })),
          session.getSnapshot().commandSequence,
        );
      },
      onReplenishOfficers(officerIds) {
        session.submitReplenishAll(session.getSnapshot().commandSequence, officerIds);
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
      onChangeCollapsedProvinces(provinceIds) {
        collapsedProvinceIds = provinceIds;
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
    mapPosition =
      placeMap(shell, {
        position: mapPosition,
        centeredProvinceId:
          selection.kind === 'province' ? selection.provinceId : findCapitalProvinceId(state),
        revealedProvinceId,
        onMove(position) {
          mapPosition = position;
        },
      }) ?? mapPosition;
    revealedProvinceId = null;
    return shell;
  }

  return {
    render,

    reset(selectedProvinceId: string | undefined): void {
      selection = selectProvince(selectedProvinceId);
      leftTab = 'officers';
      officerSortMode = 'availability';
      showOnlyAvailableOfficers = false;
      collapsedProvinceIds = [];
      mapPosition = null;
      revealedProvinceId = null;
      talentPanelState = { selectedSearcherId: null, confirmingSearch: false };
      pickedOfficerIds = [];
      pendingConfirmation = null;
    },

    handleEscapeKey(): boolean {
      if (talentPanelState.confirmingSearch) {
        talentPanelState = { ...talentPanelState, confirmingSearch: false };
      } else if (pendingConfirmation !== null) {
        pendingConfirmation = null;
      } else if (pickedOfficerIds.length > 0) {
        pickedOfficerIds = [];
      } else {
        return false;
      }
      onRequestRender();
      return true;
    },
  };
}
