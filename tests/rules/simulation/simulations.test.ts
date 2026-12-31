import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { loadContent } from '../../../source/content/load-content.ts';
import type { GameContent } from '../../../source/contracts/content.ts';
import { simulateBattles, simulateBattlesInSteps } from '../../../source/rules/battle/battle-simulation.ts';
import { simulateCampaigns } from '../../../source/rules/simulation/campaign-simulation.ts';
import { simulateDungeons } from '../../../source/rules/simulation/dungeon-simulation.ts';
import { finishSimulation } from '../../../source/rules/simulation/finish-simulation.ts';
import { loadSampleContent } from '../../game/support/sample-content.ts';

const content = loadSampleContent();

function withUnits(maximumUnitsPerSide: number): GameContent {
  return { ...content, battleSettings: { ...content.battleSettings, maximumUnitsPerSide } };
}

test('合戰模擬使用內容包的每方人數', () => {
  const small = simulateBattles(withUnits(1));
  const large = simulateBattles(withUnits(6));
  assert.ok(large.averageActionCount > small.averageActionCount * 3);
  assert.deepEqual(large.matchups, small.matchups);
});

test('戰役與迷宮模擬以相同內容得到相同結果，並列出規模', () => {
  const options = { style: 'eager', gameCount: 3 } as const;
  const first = finishSimulation(simulateCampaigns(content, options));
  assert.deepEqual(finishSimulation(simulateCampaigns(content, options)), first);
  assert.equal(first.scale.provinceCount, content.campaign!.scenario.provinces.length);
  assert.equal(first.scale.unitsPerSide, content.battleSettings.maximumUnitsPerSide);
  const dungeons = finishSimulation(simulateDungeons(content));
  assert.equal(dungeons.results.length, content.adventure!.dungeons.length * 12);
  assert.ok(dungeons.results.every((entry) => entry.clearedShare >= 0 && entry.clearedShare <= 1));
});

test('開局武將超過三名時，迷宮模擬只派出前三名', async () => {
  const { content: sengoku } = await loadContent((path) => readFile(`content/sengoku/${path}`, 'utf8'));
  const { scenario } = sengoku!.campaign!;
  const starting = scenario.startingFactions.find((entry) => entry.factionId === scenario.playerFactionId)!.characterIds;
  assert.ok(starting.length > 3);
  assert.deepEqual(finishSimulation(simulateDungeons(sengoku!)).partyIds, starting.slice(0, 3));
});

test('模擬逐步回報進度，可以在中途停止', () => {
  for (const steps of [
    simulateBattlesInSteps(content),
    simulateCampaigns(content, { style: 'eager', gameCount: 100 }),
    simulateDungeons(content),
  ]) {
    const step = steps.next();
    assert.ok(!step.done && step.value.finished === 1 && step.value.total > 1);
    steps.return(undefined as never);
    assert.equal(steps.next().done, true);
  }
});

test('沒有戰役或迷宮時說明無法模擬', () => {
  const empty: GameContent = { ...content, campaign: null, adventure: null };
  assert.throws(() => simulateCampaigns(empty, { style: 'eager', gameCount: 1 }).next(), /沒有戰役/);
  assert.throws(() => simulateDungeons(empty).next(), /沒有迷宮或戰役/);
});

test('每方人數超過布陣格數時回報問題', async () => {
  const read = (path: string) => readFile(`content/sengoku/${path}`, 'utf8');
  const result = await loadContent(async (path) => path === 'battle-settings.json'
    ? JSON.stringify({ ...JSON.parse(await read(path)), maximumUnitsPerSide: 7 })
    : read(path));
  assert.equal(result.content, null);
  const [problem] = result.problems;
  assert.equal(problem!.field, 'maximumUnitsPerSide');
  assert.match(problem!.message, /布陣格數/);
});
