import type { SaveStorage } from '../contracts/save.ts';
import { loadGameContent } from '../content/load-game-content.ts';
import { battleEngine } from '../rules/battle/battle-engine.ts';
import { duelEngine } from '../rules/duel/duel-engine.ts';
import { createDungeonEngine } from '../rules/dungeon/dungeon-engine.ts';
import { createStrategyEngine } from '../rules/strategy/strategy-engine.ts';
import { createCollectionStore } from '../save/collection-store.ts';
import { createSaveStore } from '../save/save-store.ts';
import { startGame } from './start-game.ts';
import { startMusic } from './start-music.ts';
import { startSound } from './start-sound.ts';

const contentAddress = './content/sengoku';

async function readText(path: string): Promise<string> {
  const response = await fetch(`${contentAddress}/${path}`);
  if (!response.ok) throw new Error(`無法讀取 ${path}`);
  return response.text();
}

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

const gameArea = document.querySelector<HTMLElement>('#game');

if (gameArea !== null) {
  const sound = startSound({ gameArea, contentAddress, readText });
  document.addEventListener('click', (event) => {
    if (event.target instanceof Element && event.target.closest('button') !== null) {
      sound.play([{ sound: 'click', delaySeconds: 0 }]);
    }
  });
  const changeMusic = startMusic({ gameArea, contentAddress, readText });
  void startGame(gameArea, {
    battleEngine,
    duelEngine,
    dungeonEngine: createDungeonEngine(duelEngine),
    strategyEngine: createStrategyEngine(battleEngine),
    saveStore: createSaveStore(createBrowserStorage('tbs-save:'), () => new Date().toISOString()),
    collectionStore: createCollectionStore(createBrowserStorage('tbs-collection:')),
    loadContent: () => loadGameContent(readText),
    createSeed,
    contentAddress,
    onSceneChange(scene) {
      changeMusic(scene);
      sound.setScene(scene);
    },
    onSounds: (cues) => sound.play(cues),
  });
}
