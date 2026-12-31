import type { SoundCue } from '../contracts/sound.ts';
import type { BattleEngine } from '../contracts/battle.ts';
import type { CollectionStore } from '../contracts/collection.ts';
import type { ContentLoadResult, ContentProblem, GameContent } from '../contracts/content.ts';
import type { DuelEngine, DungeonEngine } from '../contracts/duel.ts';
import type { MusicScene } from '../contracts/music.ts';
import type { SaveStore } from '../contracts/save.ts';
import type { StrategyEngine, StrategyState } from '../contracts/strategy.ts';
import { selectScenario } from '../content/select-scenario.ts';
import type { BattleScheduler } from './action-playback.ts';
import { pressHotkey } from './battle-hotkeys.ts';
import { createCampaignFlow, type CampaignFlow } from './campaign-flow.ts';
import { createPracticeFlow, type PracticeFlow } from './practice-flow.ts';
import { showQuickNotice } from './quick-notice.ts';
import { renderLoadErrorScreen, renderLoadingScreen } from './render-problems-panel.ts';
import { createTitleFlow, type TitleFlow } from './title-flow.ts';

export type GameServices = {
  battleEngine: BattleEngine;
  strategyEngine: StrategyEngine;
  dungeonEngine: DungeonEngine;
  duelEngine: DuelEngine;
  saveStore: SaveStore;
  collectionStore: CollectionStore;
  loadContent: () => Promise<ContentLoadResult>;
  createSeed: () => number;
  contentAddress: string;
  onSceneChange?: (scene: MusicScene) => void;
  onSounds?: ((cues: SoundCue[]) => void) | undefined;
};

const activeCleanups = new WeakMap<HTMLElement, () => void>();

function createBrowserScheduler(): BattleScheduler {
  return {
    schedule(callback: () => void, delayMilliseconds: number): number {
      return window.setTimeout(callback, delayMilliseconds);
    },
    cancel(handle: number): void {
      window.clearTimeout(handle);
    },
  };
}

export async function startGame(
  gameArea: HTMLElement,
  services: GameServices,
): Promise<void> {
  const previousCleanup = activeCleanups.get(gameArea);
  if (previousCleanup !== undefined) {
    previousCleanup();
  }

  let disposed = false;
  let loadedContent: GameContent | null = null;
  let problems: ContentProblem[] = [];
  let activeFlow: TitleFlow | PracticeFlow | CampaignFlow | null = null;
  const scheduler = createBrowserScheduler();
  const changeScene = (scene: MusicScene): void => services.onSceneChange?.(scene);

  function clearActiveFlow(): void {
    if (activeFlow !== null) {
      activeFlow.dispose();
      activeFlow = null;
    }
  }

  function showTitleFlow(): void {
    if (disposed || loadedContent === null) return;
    clearActiveFlow();
    const titleFlow = createTitleFlow({
      gameArea,
      content: loadedContent,
      contentAddress: services.contentAddress,
      saveStore: services.saveStore,
      collectionStore: services.collectionStore,
      problems,
      onStartNewCampaign(scenarioId) {
        enterCampaignFlow(null, null, scenarioId);
      },
      onEnterLoadedCampaign(state, noticeMessage) {
        enterCampaignFlow(state, noticeMessage, state.scenarioId);
      },
      onEnterPracticeBattle() {
        enterPracticeFlow();
      },
    });
    activeFlow = titleFlow;
    changeScene('strategy-map');
    titleFlow.showTitle();
  }

  function enterCampaignFlow(
    loadedState: StrategyState | null,
    noticeMessage: string | null,
    scenarioId: string,
  ): void {
    if (disposed || loadedContent === null) return;
    const content = selectScenario(loadedContent, scenarioId) ?? loadedContent;
    if (content.campaign === null) return;
    clearActiveFlow();
    const campaignFlow = createCampaignFlow({
      gameArea,
      content,
      contentAddress: services.contentAddress,
      battleEngine: services.battleEngine,
      strategyEngine: services.strategyEngine,
      dungeonEngine: services.dungeonEngine,
      duelEngine: services.duelEngine,
      saveStore: services.saveStore,
      collectionStore: services.collectionStore,
      problems,
      scheduler,
      onSceneChange: changeScene,
      onSounds: services.onSounds,
      onQuickLoad: loadQuickly,
      onLoadOtherScenario(state, message) {
        enterCampaignFlow(state, message, state.scenarioId);
      },
      onReturnToTitle() {
        showTitleFlow();
      },
    });
    activeFlow = campaignFlow;
    if (loadedState === null) {
      campaignFlow.startNewCampaign(services.createSeed());
    } else {
      campaignFlow.startLoadedCampaign(loadedState, noticeMessage);
    }
  }

  function enterPracticeFlow(): void {
    if (disposed || loadedContent === null) return;
    clearActiveFlow();
    const practiceFlow = createPracticeFlow({
      gameArea,
      content: loadedContent,
      contentAddress: services.contentAddress,
      battleEngine: services.battleEngine,
      createSeed: services.createSeed,
      baseProblems: problems,
      scheduler,
      onSounds: services.onSounds,
      onReturnToTitle() {
        showTitleFlow();
      },
    });
    activeFlow = practiceFlow;
    changeScene('battle');
    void practiceFlow.start();
  }

  function loadQuickly(): void {
    if (disposed || loadedContent === null || loadedContent.campaign === null) return;
    const result = services.saveStore.load('quick', loadedContent);
    if (!result.isLoaded) {
      showQuickNotice(`快速讀檔失敗：${result.reason}`, true);
      return;
    }
    enterCampaignFlow(
      result.state,
      result.isBackup ? '快速存檔損壞，已自動改用備份存檔復原。' : null,
      result.state.scenarioId,
    );
    showQuickNotice(`已讀取快速存檔（第 ${result.state.turn} 回合）。`);
  }

  function handleQuickKey(event: KeyboardEvent): boolean {
    if (event.key !== 'F5' && event.key !== 'F6') return false;
    if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return false;
    event.preventDefault();
    if (event.repeat) return true;
    if (event.key === 'F6') loadQuickly();
    else if (activeFlow !== null && 'quickSave' in activeFlow) activeFlow.quickSave();
    else showQuickNotice('目前沒有進行中的戰役，無法快速存檔。', true);
    return true;
  }

  function handleKeyDown(event: KeyboardEvent): void {
    if (disposed || handleQuickKey(event) || activeFlow === null) return;
    if (pressHotkey(event, gameArea)) return;
    activeFlow.handleKeyDown(event);
  }

  window.addEventListener('keydown', handleKeyDown);
  activeCleanups.set(gameArea, () => {
    disposed = true;
    clearActiveFlow();
    window.removeEventListener('keydown', handleKeyDown);
  });

  async function loadAndInitialize(): Promise<void> {
    if (disposed) return;
    clearActiveFlow();
    renderLoadingScreen(gameArea);

    let loadResult: ContentLoadResult;
    try {
      loadResult = await services.loadContent();
    } catch (error) {
      if (disposed) return;
      const message =
        error instanceof Error && error.message.trim() !== ''
          ? error.message
          : '載入遊戲內容時發生未知錯誤';
      renderLoadErrorScreen(
        gameArea,
        [{ file: 'content', entry: '全部', field: 'load', message }],
        () => {
          void loadAndInitialize();
        },
      );
      return;
    }

    if (disposed) return;
    if (loadResult.content === null) {
      renderLoadErrorScreen(gameArea, loadResult.problems, () => {
        void loadAndInitialize();
      });
      return;
    }

    loadedContent = loadResult.content;
    if (typeof document !== 'undefined') document.title = loadedContent.name;
    problems = [...loadResult.problems];
    showTitleFlow();
  }

  await loadAndInitialize();
}
