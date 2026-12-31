import { loadContent } from '../source/content/load-content.ts';
import { selectScenario } from '../source/content/select-scenario.ts';
import { simulateDungeons } from '../source/rules/simulation/dungeon-simulation.ts';
import { finishSimulation } from '../source/rules/simulation/finish-simulation.ts';
import { findContentFolder, readContentText } from './content-folder.ts';

const { folder } = findContentFolder(process.env['TBS_CONTENT']);
const { content: work, problems } = await loadContent(path => readContentText(folder, path));
const scenarioId = process.env['TBS_SCENARIO'];
const content = work && scenarioId ? selectScenario(work, scenarioId) : work;
if (work && !content) throw new Error('劇本不存在：' + scenarioId);
if (!content?.adventure || problems.length) throw new Error('內容包錯誤：' + JSON.stringify(problems));
const { partyIds, healingItemId, runsPerGroup, initialSeed, results } = finishSimulation(simulateDungeons(content));
const findName = (entries: { id: string; name: string }[], id: string) => entries.find(entry => entry.id === id)?.name ?? id;
const percentage = (share: number) => (100 * share).toFixed(1) + '%';
const healing = healingItemId ? '，攜帶' + findName(content.adventure.items, healingItemId) + ' 1 個' : '';

console.log(partyIds.map(id => findName(content.characters, id)).join('、') + healing + '，自動攻略');
console.log(`每組 ${runsPerGroup} 次，起始種子 ${initialSeed}，平均值含戰敗，行動計入敵我雙方`);
console.log('迷宮\t等級\t熟悉度\t通關率\t平均剩餘體力比例\t平均行動次數');
for (const { dungeonId, level, familiarity, clearedShare, averageHealthShare, averageActionCount } of results) {
  console.log([findName(content.adventure.dungeons, dungeonId), level, familiarity,
    percentage(clearedShare), percentage(averageHealthShare), averageActionCount.toFixed(2)].join('\t'));
}
