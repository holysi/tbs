import { readFile } from 'node:fs/promises';
import { loadContent } from '../../source/content/load-content.ts';

const readSengoku = (path: string) => readFile('content/sengoku/' + path, 'utf8');
const folder = 'scenarios/rise-of-kai/';

async function createFiles(): Promise<Map<string, any>> {
  const scenario = JSON.parse(await readSengoku('scenario.json'));
  const discoveries = JSON.parse(await readSengoku('discoveries.json'));
  return new Map<string, any>([
    ['content.json', { ...JSON.parse(await readSengoku('content.json')), scenarios: ['rise-of-kai'] }],
    [folder + 'scenario.json', {
      ...scenario, id: 'rise-of-kai', name: '武田篇', introduction: '以武田家的角度統一天下。',
      playerFactionId: 'takeda', goals: { provinceIds: ['mikawa'], protectedOfficerIds: ['takeda-shingen'] },
    }],
    [folder + 'story-events.json', [{ id: 'opening', name: '甲斐之虎',
      conditions: [{ kind: 'turn-at-least', turn: 1 }], results: [{ kind: 'gain-gold', amount: 50 }] }]],
    [folder + 'discoveries.json', discoveries.slice(0, 1)],
  ]);
}

export async function loadTwoScenarios(change: (files: Map<string, any>) => void = () => {}) {
  const files = await createFiles();
  change(files);
  return loadContent(async path => files.has(path) ? JSON.stringify(files.get(path)) : readSengoku(path));
}
