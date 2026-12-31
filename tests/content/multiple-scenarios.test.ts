import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { loadContent } from '../../source/content/load-content.ts';
import { selectScenario } from '../../source/content/select-scenario.ts';
import { simulateCampaigns } from '../../source/rules/simulation/campaign-simulation.ts';
import { finishSimulation } from '../../source/rules/simulation/finish-simulation.ts';
import { loadTwoScenarios } from '../support/second-scenario.ts';

const folder = 'scenarios/rise-of-kai/';

test('一款作品可以有兩個劇本，各有自己的勢力、勝敗條件、事件與探索發現', async () => {
  const { content, problems } = await loadTwoScenarios();
  assert.deepEqual(problems, []);
  assert.deepEqual(content!.scenarios!.map(entry => entry.campaign.scenario.id), ['rise-of-owari', 'rise-of-kai']);
  assert.equal(content!.campaign!.scenario.playerFactionId, 'oda');
  const second = selectScenario(content!, 'rise-of-kai')!;
  assert.equal(second.campaign!.scenario.playerFactionId, 'takeda');
  assert.deepEqual(second.campaign!.scenario.goals!.provinceIds, ['mikawa']);
  assert.deepEqual(second.campaign!.events.map(event => event.id), ['opening']);
  assert.equal(second.adventure!.discoveries.length, 1);
  assert.equal(second.adventure!.items, content!.adventure!.items);
  assert.equal(second.campaign!.settings, content!.campaign!.settings);
  assert.equal(selectScenario(content!, 'missing'), null);
});

test('沒有列出其他劇本時維持原本格式', async () => {
  const { content } = await loadContent(path => readFile('content/sengoku/' + path, 'utf8'));
  assert.equal('scenarios' in content!, false);
  assert.equal(selectScenario(content!, 'rise-of-owari'), content);
  assert.equal(selectScenario(content!, 'missing'), null);
});

test('一個劇本有錯時指出檔案，另一個仍可遊玩', async () => {
  const second = await loadTwoScenarios(files => { files.get(folder + 'scenario.json').playerFactionId = 'nobody'; });
  assert.ok(second.problems.length > 0 && second.problems.every(({ file }) => file === folder + 'scenario.json'));
  assert.deepEqual(second.content!.scenarios!.map(entry => entry.campaign.scenario.id), ['rise-of-owari']);
  const first = await loadTwoScenarios(files => { files.set('scenario.json', {}); });
  assert.ok(first.problems.every(({ file }) => file === 'scenario.json'));
  assert.equal(first.content!.campaign!.scenario.id, 'rise-of-kai');
  assert.ok(first.content!.adventure);
});

test('劇本代號必須和資料夾相同且不可重複，事件問題指出所屬劇本', async () => {
  const renamed = await loadTwoScenarios(files => { files.get(folder + 'scenario.json').id = 'rise-of-owari'; });
  assert.deepEqual(renamed.problems.map(({ file, field }) => [file, field]), [[folder + 'scenario.json', 'id']]);
  const repeated = await loadTwoScenarios(files => { files.get('content.json').scenarios.push('rise-of-kai'); });
  assert.deepEqual(repeated.problems.map(({ file, field }) => [file, field]), [['content.json', 'scenarios.2']]);
  assert.equal(repeated.content!.scenarios!.length, 2);
  const event = await loadTwoScenarios(files => {
    files.get(folder + 'story-events.json')[0].conditions = [{ kind: 'event-finished', eventId: 'missing' }];
  });
  assert.deepEqual(event.problems.map(({ file }) => file), [folder + 'story-events.json']);
});

test('劇本清單有無效代號時只略過該筆，其他劇本仍可遊玩', async () => {
  const mixed = await loadTwoScenarios(files => { files.get('content.json').scenarios.unshift('INVALID', 5); });
  assert.deepEqual(mixed.problems.map(({ file, field }) => [file, field]), [['content.json', 'scenarios.1'], ['content.json', 'scenarios.2']]);
  assert.deepEqual(mixed.content!.scenarios!.map(entry => entry.campaign.scenario.id), ['rise-of-owari', 'rise-of-kai']);
  const broken = await loadTwoScenarios(files => { files.get('content.json').scenarios = 'rise-of-kai'; });
  assert.deepEqual(broken.problems.map(({ file, field }) => [file, field]), [['content.json', 'scenarios']]);
  assert.equal(broken.content!.campaign!.scenario.id, 'rise-of-owari');
});

test('兩個劇本都能自動玩到結局', async () => {
  const { content } = await loadTwoScenarios();
  for (const { campaign } of content!.scenarios!) {
    const report = finishSimulation(simulateCampaigns(selectScenario(content!, campaign.scenario.id)!, { style: 'eager', gameCount: 2 }));
    const finished = report.victory.share + report.elimination.share + report.timeLimit.share + report.capture.share;
    assert.equal(Math.round(finished * 100), 100);
  }
});
