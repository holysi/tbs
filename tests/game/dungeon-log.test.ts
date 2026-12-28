import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { loadContent } from '../../source/content/load-content.ts';
import { formatDungeonLog } from '../../source/game/duel-formatters.ts';
import { battleEngine } from '../../source/rules/battle/battle-engine.ts';
import { duelEngine } from '../../source/rules/duel/duel-engine.ts';
import { createDungeonEngine } from '../../source/rules/dungeon/dungeon-engine.ts';
import { createStrategyEngine } from '../../source/rules/strategy/strategy-engine.ts';

test('委任紀錄用名字稱呼每場戰鬥的敵我，不顯示內部代號', async () => {
  const { content } = await loadContent((path) => readFile('content/sengoku/' + path, 'utf8'));
  assert.ok(content);
  const strategyEngine = createStrategyEngine(battleEngine);
  const dungeonEngine = createDungeonEngine(duelEngine);
  const state = structuredClone(strategyEngine.createCampaign(content, 5).state);
  state.knownDungeonIds = ['abandoned-mine'];
  const entered = strategyEngine.applyCommand(state, {
    kind: 'enter-dungeon', dungeonId: 'abandoned-mine',
    officerIds: ['oda-nobunaga', 'kinoshita-hideyoshi', 'maeda-toshiie'],
  }, content).state;
  const run = dungeonEngine.startRun(strategyEngine.createDungeonSetup(entered, content), content);
  const step = dungeonEngine.runAutomatically(run, content);
  const log = formatDungeonLog(step.events, step.state, content);
  assert.ok(log.some((line) => line.startsWith('遭遇')));
  assert.ok(log.some((line) => line.includes('織田信長')));
  assert.deepEqual(log.filter((line) => /[a-z]{2,}-/.test(line)), []);
});
