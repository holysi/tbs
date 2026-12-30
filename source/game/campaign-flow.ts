import type { SoundCue } from '../contracts/sound.ts';
import type { BattleEngine } from '../contracts/battle.ts';
import type { CollectionStore } from '../contracts/collection.ts';
import type { ContentProblem, GameContent } from '../contracts/content.ts';
import type { DuelEngine, DungeonEngine } from '../contracts/duel.ts';
import type { MusicScene } from '../contracts/music.ts';
import type { SaveStore } from '../contracts/save.ts';
import type { StrategyEngine, StrategyState } from '../contracts/strategy.ts';
import { formatWording } from '../content/wording.ts';
import type { BattleScheduler } from './action-playback.ts';
import { createAdventureFlowController } from './adventure-flow-controller.ts';
import { createBattleStage } from './battle-stage.ts';
import { createCampaignOverlays } from './campaign-overlays.ts';
import { captureFocusKey, captureScroll, restoreScroll } from './element-helpers.ts';
import { createStrategyFormationState, extractPlayerPlacements } from './formation-state.ts';
import { showQuickNotice } from './quick-notice.ts';
import { saveQuickly } from './quick-save.ts';
import { createRetreatSelection } from './retreat-choice.ts';
import { renderEndingScreen } from './render-title-screen.ts';
import { createSaveDialogController } from './save-dialog-controller.ts';
import { createSiegePreparation } from './siege-preparation.ts';
import { createSiegeRound } from './siege-round.ts';
import { createStrategyMap } from './strategy-map.ts';
import { createStrategySession, type StrategySessionSnapshot } from './strategy-session.ts';
import { createViewPreferences } from './view-preferences.ts';

export type CampaignFlowOptions = {
  gameArea: HTMLElement;
  content: GameContent;
  contentAddress: string;
  battleEngine: BattleEngine;
  strategyEngine: StrategyEngine;
  dungeonEngine: DungeonEngine;
  duelEngine: DuelEngine;
  saveStore: SaveStore;
  collectionStore: CollectionStore;
  problems: ContentProblem[];
  scheduler: BattleScheduler;
  onSceneChange: (scene: MusicScene) => void;
  onSounds?: ((cues: SoundCue[]) => void) | undefined;
  onQuickLoad: () => void;
  onLoadOtherScenario: (state: StrategyState, noticeMessage: string) => void;
  onReturnToTitle: () => void;
};

export type CampaignFlow = {
  startNewCampaign(seed: number): void;
  startLoadedCampaign(state: StrategyState, noticeMessage: string | null): void;
  handleKeyDown(event: KeyboardEvent): void;
  quickSave(): void;
  dispose(): void;
};

export function createCampaignFlow(options: CampaignFlowOptions): CampaignFlow {
  const {
    gameArea,
    content,
    contentAddress,
    battleEngine,
    strategyEngine,
    dungeonEngine,
    duelEngine,
    saveStore,
    collectionStore,
    scheduler,
    onSceneChange,
    onSounds,
    onQuickLoad,
    onLoadOtherScenario,
    onReturnToTitle,
  } = options;
  const { scenario } = content.campaign!;
  const preferences = createViewPreferences(options.problems);
  let disposed = false;
  let stagedBattleSequence: number | null = null;

  const session = createStrategySession({
    strategyEngine,
    saveStore,
    content,
    onChange(snapshot) {
      if (disposed) return;
      siegePreparation.update(snapshot);
      collectionStore.recordState(snapshot.state, content);
      renderCurrentView();
    },
  });

  const adventureController = createAdventureFlowController({
    gameArea,
    content,
    contentAddress,
    strategyEngine,
    dungeonEngine,
    duelEngine,
    session,
    collectionStore,
    scheduler,
    preferences,
    onSounds,
    onRequestRender: renderCurrentView,
  });

  const battleStage = createBattleStage({
    mode: 'campaign',
    gameArea,
    content,
    contentAddress,
    battleEngine,
    scheduler,
    preferences,
    onSounds,
    onReturnToMap(finalState) {
      session.completeBattle(finalState, session.getSnapshot().battleSequence);
    },
  });

  const saveDialog = createSaveDialogController({
    gameArea,
    content,
    saveStore,
    session,
    onBeforeLoadState() {
      closeBattle();
      adventureController.resetDungeonState();
      adventureController.clearDelegatedSettlement();
      adventureController.closeModal();
    },
    onLoadOtherScenario,
    onRequestRender: renderCurrentView,
  });

  const siegeOptions = {
    content,
    contentAddress,
    strategyEngine,
    session,
    onRequestRender: renderCurrentView,
  };
  const siegePreparation = createSiegePreparation(siegeOptions);

  const overlays = createCampaignOverlays({
    gameArea,
    content,
    contentAddress,
    session,
    saveDialog,
    siegePreparation,
    siegeRound: createSiegeRound(siegeOptions),
    retreatSelection: createRetreatSelection(siegeOptions),
    adventureController,
    onRequestRender: renderCurrentView,
  });

  const strategyMap = createStrategyMap({
    gameArea,
    content,
    contentAddress,
    strategyEngine,
    session,
    adventureController,
    preferences,
    onRequestRender: renderCurrentView,
    onReturnToTitle,
    onOpenSaveDialog() {
      if (session.getSnapshot().state.phase === 'player-actions') saveDialog.open('save');
    },
    onOpenLoadDialog: () => saveDialog.open('load'),
    onQuickSave: quickSave,
    onQuickLoad,
    onRequestEndTurn: overlays.requestEndTurn,
    onOpenSiege: siegePreparation.openAttack,
  });

  function quickSave(): void {
    const { isSaved, message } = saveQuickly(saveStore, session.getSnapshot().state, content);
    showQuickNotice(message, !isSaved);
  }

  function closeBattle(): void {
    battleStage.close();
    stagedBattleSequence = null;
  }

  function openBattle({ state, battleSequence }: StrategySessionSnapshot): void {
    const { provinceId, playerSide, round } = state.pendingBattle!;
    const provinceName = scenario.provinces.find((entry) => entry.id === provinceId)?.name ?? provinceId;
    const battleTitle = `${provinceName}之戰｜${playerSide === 'attacker' ? '我方進攻' : '我方防守'}｜第 ${round} 輪`;
    stagedBattleSequence = battleSequence;
    battleStage.open({
      formation: createStrategyFormationState(
        strategyEngine.suggestPlacements(state, 'attacker', content),
        strategyEngine.suggestPlacements(state, 'defender', content),
        strategyEngine.listBattleOfficers(state, content),
      ),
      playerSide,
      formationTitle: formatWording(content, 'formation-screen-title', { title: battleTitle }),
      battleTitle,
      createSetup: (formation) =>
        strategyEngine.createBattleSetup(state, extractPlayerPlacements(formation, playerSide), content),
    });
  }

  function renderMap(snapshot: StrategySessionSnapshot): void {
    const focusKey = captureFocusKey(gameArea);
    const scrollPositions = captureScroll(gameArea);
    const shell = strategyMap.render(snapshot);
    const overlay = overlays.createCurrent(snapshot);
    const isStory =
      overlay !== null &&
      overlay.overlayKind.startsWith('story-') &&
      overlay.overlayKind !== 'story-skill-unlocked';
    onSceneChange(isStory ? 'story' : 'strategy-map');
    restoreScroll(gameArea, scrollPositions);
    overlays.show(overlay, shell, focusKey);
  }

  function renderCurrentView(): void {
    if (disposed) return;
    const snapshot = session.getSnapshot();
    const { state } = snapshot;

    if (state.phase === 'battle' && state.pendingBattle !== null) {
      onSceneChange('battle');
      adventureController.resetDungeonState();
      overlays.clear();
      if (stagedBattleSequence === snapshot.battleSequence) battleStage.render();
      else openBattle(snapshot);
      return;
    }

    closeBattle();
    if (state.phase === 'dungeon' && state.pendingDungeon !== null) {
      onSceneChange('dungeon');
      overlays.clear();
      adventureController.renderDungeonPhase(snapshot);
      return;
    }

    adventureController.resetDungeonState();
    if (state.phase === 'finished') {
      onSceneChange('strategy-map');
      overlays.clear();
      renderEndingScreen(gameArea, {
        content,
        state,
        strategyEngine,
        logEntries: snapshot.logEntries,
        onReturnToTitle,
      });
      return;
    }
    renderMap(snapshot);
  }

  return {
    startNewCampaign(seed: number): void {
      const playerFaction = scenario.startingFactions.find(
        (entry) => entry.factionId === scenario.playerFactionId,
      );
      strategyMap.reset(playerFaction?.provinceIds[0]);
      adventureController.clearDelegatedSettlement();
      siegePreparation.close();
      session.startNewCampaign(seed);
    },

    startLoadedCampaign(state: StrategyState, noticeMessage: string | null): void {
      const playerProvince = state.provinces.find(
        (entry) => entry.factionId === scenario.playerFactionId,
      );
      strategyMap.reset(playerProvince?.provinceId);
      adventureController.clearDelegatedSettlement();
      siegePreparation.close();
      session.loadCampaignState(state, noticeMessage);
    },

    quickSave,

    handleKeyDown(event: KeyboardEvent): void {
      if (disposed) return;
      const snapshot = session.getSnapshot();
      if (overlays.handleKeyDown(event, snapshot) || event.key !== 'Escape') return;
      if (snapshot.state.phase === 'battle') battleStage.handleEscapeKey();
      else if (strategyMap.handleEscapeKey()) event.preventDefault();
    },

    dispose(): void {
      disposed = true;
      battleStage.close();
      adventureController.dispose();
    },
  };
}
