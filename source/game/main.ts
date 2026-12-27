import { loadContent } from '../content/load-content.ts';
import { battleEngine } from '../rules/battle/battle-engine.ts';
import { startGame } from './start-game.ts';

const contentAddress = '/content/sengoku';

async function readText(path: string): Promise<string> {
  const response = await fetch(`${contentAddress}/${path}`);
  if (!response.ok) throw new Error(`無法讀取 ${path}`);
  return response.text();
}

function createSeed(): number {
  return crypto.getRandomValues(new Uint32Array(1))[0] ?? 1;
}

const gameArea = document.querySelector<HTMLElement>('#game');

if (gameArea !== null) {
  void startGame(gameArea, {
    battleEngine,
    loadContent: () => loadContent(readText),
    createSeed,
    contentAddress,
  });
}
