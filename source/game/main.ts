import type { SaveStorage } from '../contracts/save.ts';
import { loadGameContent } from '../content/load-game-content.ts';
import { loadTheme } from '../content/load-theme.ts';
import { battleEngine } from '../rules/battle/battle-engine.ts';
import { duelEngine } from '../rules/duel/duel-engine.ts';
import { createDungeonEngine } from '../rules/dungeon/dungeon-engine.ts';
import { createStrategyEngine } from '../rules/strategy/strategy-engine.ts';
import { createCollectionStore } from '../save/collection-store.ts';
import { createSaveStore } from '../save/save-store.ts';
import { applyTheme } from './apply-theme.ts';
import { renderLoadErrorScreen } from './render-problems-panel.ts';
import { selectWork, type SelectedWork } from './select-work.ts';
import { startGame } from './start-game.ts';
import { startMusic } from './start-music.ts';
import { startSound } from './start-sound.ts';

function createSeed(): number {
  return crypto.getRandomValues(new Uint32Array(1))[0] ?? 1;
}

function createBrowserStorage(prefix: string): SaveStorage {
  return {
    read: (name) => localStorage.getItem(prefix + name),
    write: (name, text) => localStorage.setItem(prefix + name, text),
    remove: (name) => localStorage.removeItem(prefix + name),
  };
}

function canLoadImage(address: string): Promise<boolean> {
  return new Promise((resolve) => {
    const image = new Image();
    image.onload = () => resolve(true);
    image.onerror = () => resolve(false);
    image.src = address;
  });
}

async function openWork(gameArea: HTMLElement, { contentAddress, savePrefix, collectionPrefix }: SelectedWork): Promise<void> {
  async function readText(path: string): Promise<string> {
    const response = await fetch(`${contentAddress}/${path}`);
    if (!response.ok) throw new Error(`無法讀取 ${path}`);
    return response.text();
  }

  async function loadLook() {
    const result = await loadTheme(readText, (path) => canLoadImage(`${contentAddress}/${path}`));
    const address = new URL(contentAddress, document.baseURI).href;
    applyTheme(document.documentElement, result.theme, address);
    return result.problems;
  }

  let firstLook: ReturnType<typeof loadLook> | null = loadLook();
  await firstLook;

  const sound = startSound({ gameArea, contentAddress, readText });
  document.addEventListener('click', (event) => {
    if (event.target instanceof Element && event.target.closest('button') !== null) {
      sound.play([{ sound: 'click', delaySeconds: 0 }]);
    }
  });
  const changeMusic = startMusic({ gameArea, contentAddress, readText });
  await startGame(gameArea, {
    battleEngine,
    duelEngine,
    dungeonEngine: createDungeonEngine(duelEngine),
    strategyEngine: createStrategyEngine(battleEngine),
    saveStore: createSaveStore(createBrowserStorage(savePrefix), () => new Date().toISOString()),
    collectionStore: createCollectionStore(createBrowserStorage(collectionPrefix)),
    async loadContent() {
      const look = firstLook ?? loadLook();
      firstLook = null;
      const [result, lookProblems] = await Promise.all([loadGameContent(readText), look]);
      return { ...result, problems: [...result.problems, ...lookProblems] };
    },
    createSeed,
    contentAddress,
    onSceneChange(scene) {
      changeMusic(scene);
      sound.setScene(scene);
    },
    onSounds: (cues) => sound.play(cues),
  });
}

const gameArea = document.querySelector<HTMLElement>('#game');

if (gameArea !== null) {
  const work = selectWork(location.search, gameArea.dataset['content'] ?? '');
  if ('reason' in work) {
    const problem = { file: '網址', entry: '作品', field: 'content', message: work.reason };
    renderLoadErrorScreen(gameArea, [problem], () => location.assign(location.pathname));
  } else {
    void openWork(gameArea, work);
  }
}
