import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { loadContent } from '../../source/content/load-content.ts';
import { simulateCampaigns } from '../../source/rules/simulation/campaign-simulation.ts';
import { finishSimulation } from '../../source/rules/simulation/finish-simulation.ts';

type Entry = Record<string, unknown> & { id: string };

const adventureFiles = ['adventure-settings.json', 'items.json', 'personal-skills.json', 'duel-enemies.json',
  'dungeons.json', 'discoveries.json', 'pictures.json'];
const readText = (path: string) => readFile('content/sengoku/' + path, 'utf8');

async function loadWithout(change: (file: string, value: any) => unknown = (_file, value) => value) {
  const readFiles: string[] = [];
  const result = await loadContent(async path => {
    readFiles.push(path);
    if (adventureFiles.includes(path)) throw new Error('不應讀取');
    const value = JSON.parse(await readText(path));
    return JSON.stringify(change(path, path === 'content.json' ? { ...value, usesAdventure: false } : value));
  });
  return { ...result, readFiles };
}

function removeReferences(file: string, value: any) {
  if (file === 'characters.json') return value.map((entry: Entry) => ({ ...entry, personalSkills: [] }));
  if (file !== 'story-events.json') return value;
  return [{ id: 'opening', name: '開場', conditions: [{ kind: 'turn-at-least', turn: 1 }],
    results: [{ kind: 'gain-gold', amount: 100 }] }];
}

test('關閉冒險系統後不讀取相關檔案，也不回報問題', async () => {
  const { content, problems, readFiles } = await loadWithout(removeReferences);
  assert.deepEqual(problems, []);
  assert.equal(content!.adventure, null);
  assert.ok(content!.campaign);
  assert.ok(readFiles.every(file => !adventureFiles.includes(file)));
});

test('仍引用已關閉的功能時指出位置，其他內容照常使用', async () => {
  const { content, problems } = await loadWithout((file, value) => {
    if (file === 'characters.json') {
      return value.map((entry: Entry, index: number) => index === 0 ? entry : { ...entry, personalSkills: [] });
    }
    if (file !== 'story-events.json') return value;
    return [
      { id: 'gift', name: '贈禮', conditions: [], results: [
        { kind: 'gain-gold', amount: 1 }, { kind: 'gain-item', itemId: 'any', count: 1 },
        { kind: 'unlock-picture', pictureId: 'any' },
        { kind: 'learn-skill', characterId: 'oda-nobunaga', personalSkillId: 'any' },
      ] },
      { id: 'close', name: '親近', conditions: [
        { kind: 'familiarity-at-least', characterId: 'oda-nobunaga', familiarity: 1 }], results: [] },
    ];
  });
  assert.deepEqual(problems.map(({ file, entry, field }) => [file, entry, field]), [
    ['characters.json', 'oda-nobunaga', 'personalSkills'],
    ['story-events.json', 'gift', 'results.2.kind'],
    ['story-events.json', 'gift', 'results.3.kind'],
    ['story-events.json', 'gift', 'results.4.kind'],
    ['story-events.json', 'close', 'conditions.1.kind'],
  ]);
  assert.ok(problems.every(problem => problem.message.includes('冒險系統已關閉')));
  assert.deepEqual(content!.campaign!.events.map(event => [event.id, event.results.length]), [['gift', 1]]);
  assert.ok(content!.characters.every(entry => entry.personalSkills.length === 0));
});

test('沒有寫開關時照常使用冒險系統，寫錯時回報', async () => {
  const { content } = await loadContent(readText);
  assert.ok(content!.adventure);
  assert.equal('usesAdventure' in content!, false);
  const invalid = await loadContent(async path => {
    const text = await readText(path);
    return path === 'content.json' ? JSON.stringify({ ...JSON.parse(text), usesAdventure: 'no' }) : text;
  });
  assert.equal(invalid.content, null);
  assert.equal(invalid.problems[0]!.field, 'usesAdventure');
});

test('關閉後可以從開局自動玩到結局，敵方照常行動', async () => {
  const { content } = await loadWithout(removeReferences);
  const report = finishSimulation(simulateCampaigns(content!, { style: 'eager', gameCount: 2 }));
  assert.equal(Math.round((report.victory.share + report.elimination.share + report.timeLimit.share) * 100), 100);
  assert.ok(report.rivals.averageAttacks > 0);
  assert.ok(report.attacks.averagePerGame > 0);
});
