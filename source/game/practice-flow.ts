import type { SoundCue } from '../contracts/sound.ts';
import type { BattleEngine } from '../contracts/battle.ts';
import type { ContentProblem, GameContent } from '../contracts/content.ts';
import type { BattleScheduler } from './action-playback.ts';
import { createBattleStage } from './battle-stage.ts';
import { buildBattleSetup } from './formation-state.ts';
import { createFallbackFormation, resolvePracticeRoster } from './practice-roster.ts';
import { createViewPreferences } from './view-preferences.ts';

export type PracticeFlowOptions = {
  gameArea: HTMLElement;
  content: GameContent;
  contentAddress: string;
  battleEngine: BattleEngine;
  createSeed: () => number;
  baseProblems: ContentProblem[];
  scheduler: BattleScheduler;
  onSounds?: ((cues: SoundCue[]) => void) | undefined;
  onReturnToTitle: () => void;
};

export type PracticeFlow = {
  start(): Promise<void>;
  handleKeyDown(event: KeyboardEvent): void;
  dispose(): void;
};

function buildPracticeRosterAddress(contentAddress: string): string {
  const normalized = contentAddress.trim().replace(/\/+$/, '');
  return normalized === '' ? '/practice-battle.json' : `${normalized}/practice-battle.json`;
}

async function fetchPracticeRoster(
  contentAddress: string,
  content: GameContent,
): Promise<ReturnType<typeof resolvePracticeRoster>> {
  const address = buildPracticeRosterAddress(contentAddress);
  try {
    const response = await fetch(address);
    if (!response.ok) {
      return createFallbackFormation(
        content,
        `讀取 practice-battle.json 失敗（HTTP ${response.status}），已改依內容順序配置雙方武將`,
      );
    }
    const rawText = await response.text();
    return resolvePracticeRoster(rawText, content);
  } catch {
    return createFallbackFormation(
      content,
      '無法連線讀取 practice-battle.json，已改依內容順序配置雙方武將',
    );
  }
}

export function createPracticeFlow(options: PracticeFlowOptions): PracticeFlow {
  const { content, contentAddress, createSeed, baseProblems, onReturnToTitle } = options;
  const preferences = createViewPreferences([...baseProblems]);
  let disposed = false;

  const stage = createBattleStage({
    mode: 'practice',
    gameArea: options.gameArea,
    content,
    contentAddress,
    battleEngine: options.battleEngine,
    scheduler: options.scheduler,
    preferences,
    onSounds: options.onSounds,
    onReturnToTitle() {
      stage.close();
      onReturnToTitle();
    },
  });

  return {
    async start(): Promise<void> {
      const { formation, problems } = await fetchPracticeRoster(contentAddress, content);
      if (disposed) return;
      preferences.problems = [...baseProblems, ...problems];
      preferences.areProblemsExpanded = false;
      stage.open({
        formation,
        playerSide: 'attacker',
        formationTitle: `${content.name}｜練習合戰布陣`,
        battleTitle: `${content.name}｜練習合戰`,
        createSetup: (chosenFormation) => buildBattleSetup(chosenFormation, content, createSeed()),
      });
    },

    handleKeyDown(event: KeyboardEvent): void {
      if (event.key === 'Escape') stage.handleEscapeKey();
    },

    dispose(): void {
      disposed = true;
      stage.close();
    },
  };
}
