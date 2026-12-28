import type { SoundCue } from '../contracts/sound.ts';
import type { BattleEngine } from '../contracts/battle.ts';
import type { ContentLoadResult, ContentProblem, GameContent } from '../contracts/content.ts';
import type { DuelEngine, DungeonEngine } from '../contracts/duel.ts';
import type { MusicScene } from '../contracts/music.ts';
import type { SaveStore } from '../contracts/save.ts';
import type { StrategyEngine, StrategyState } from '../contracts/strategy.ts';
import type { BattleScheduler } from './battle-session.ts';
import { createCampaignFlow, type CampaignFlow } from './campaign-flow.ts';
import { createPracticeFlow, type PracticeFlow } from './practice-flow.ts';
import { renderLoadErrorScreen, renderLoadingScreen } from './render-problems-panel.ts';
import { createTitleFlow, type TitleFlow } from './title-flow.ts';

export type GameServices = {
  battleEngine: BattleEngine;
  strategyEngine: StrategyEngine;
  dungeonEngine: DungeonEngine;
  duelEngine: DuelEngine;
  saveStore: SaveStore;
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
      saveStore: services.saveStore,
      problems,
      onStartNewCampaign() {
        enterCampaignFlow(null, null);
      },
      onEnterLoadedCampaign(state, noticeMessage) {
        enterCampaignFlow(state, noticeMessage);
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
  ): void {
    if (disposed || loadedContent === null || loadedContent.campaign === null) return;
    clearActiveFlow();
    const campaignFlow = createCampaignFlow({
      gameArea,
      content: loadedContent,
      contentAddress: services.contentAddress,
      battleEngine: services.battleEngine,
      strategyEngine: services.strategyEngine,
      dungeonEngine: services.dungeonEngine,
      duelEngine: services.duelEngine,
      saveStore: services.saveStore,
      problems,
      scheduler,
      onSceneChange: changeScene,
      onSounds: services.onSounds,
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

  function handleKeyDown(event: KeyboardEvent): void {
    if (disposed || activeFlow === null) return;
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
    problems = [...loadResult.problems];
    showTitleFlow();
  }

  await loadAndInitialize();
}
