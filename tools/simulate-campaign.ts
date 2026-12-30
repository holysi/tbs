import { loadContent } from '../source/content/load-content.ts';
import { selectScenario } from '../source/content/select-scenario.ts';
import type { PlayStyle } from '../source/contracts/simulation.ts';
import { playStyles } from '../source/rules/simulation/campaign-player.ts';
import { simulateCampaigns } from '../source/rules/simulation/campaign-simulation.ts';
import { finishSimulation } from '../source/rules/simulation/finish-simulation.ts';
import { findContentFolder, readContentText } from './content-folder.ts';

const { folder } = findContentFolder(process.env['TBS_CONTENT']);
const { content: work, problems } = await loadContent(path => readContentText(folder, path));
const scenarioId = process.env['TBS_SCENARIO'];
const content = work && scenarioId ? selectScenario(work, scenarioId) : work;
if (work && !content) throw new Error('劇本不存在：' + scenarioId);
if (!content?.campaign || problems.length) throw new Error('內容包錯誤：' + JSON.stringify(problems));
const { settings } = content.campaign;

const options = process.argv.slice(2);
const isStyle = (value: string): value is PlayStyle => Object.hasOwn(playStyles, value);
const style = options.find(isStyle) ?? 'eager';
const gameCount = Number(options.find(option => /^\d+$/.test(option)) ?? 200);
for (const option of options) {
  const [name, value] = option.split('=');
  if (value === undefined) continue;
  if (!Object.hasOwn(settings, name!) || !Number.isFinite(Number(value))) throw new Error('無法覆寫設定：' + option);
  Object.assign(settings, { [name!]: Number(value) });
}

const started = performance.now();
const { scale, victory, elimination, timeLimit, capture, attacks, defenses, rivals, middle, averageOfficers, initialSeed } =
  finishSimulation(simulateCampaigns(content, { style, gameCount }));
const percentage = (share: number) => (100 * share).toFixed(1) + '%';
const decimal = (value: number) => value.toFixed(2);

console.log('打法：' + playStyles[style] + '，' + gameCount + ' 局，起始種子 ' + initialSeed);
console.log('規模：' + scale.provinceCount + ' 領國、' + scale.factionCount + ' 勢力、' + scale.officerCount + ' 名武將、每方 ' +
  scale.unitsPerSide + ' 隊。自動打法依戰國版調整，規模不同時結果可能失準');
console.log('勝率：' + percentage(victory.share) + '，統一平均在第 ' + decimal(victory.averageTurn) + ' 回合');
console.log('失去所有領國：' + percentage(elimination.share) + '，平均在第 ' + decimal(elimination.averageTurn) + ' 回合');
console.log('超過回合限制：' + percentage(timeLimit.share) + '，平均握有 ' + decimal(timeLimit.averageProvinceCount) + ' 國');
if (content.campaign.scenario.goals?.protectedOfficerIds.length) {
  console.log('指定武將被俘：' + percentage(capture.share) + '，平均在第 ' + decimal(capture.averageTurn) + ' 回合');
}
for (const { factionId, share } of elimination.conquerors) {
  console.log('最後被' + content.factions.find(entry => entry.id === factionId)!.name + '消滅：' + percentage(share));
}
console.log('我方攻城成功：' + percentage(attacks.successShare) + '，其中無人防守 ' + percentage(attacks.undefendedShare) +
  '，每次平均 ' + decimal(attacks.averageRounds) + ' 輪，每局 ' + decimal(attacks.averagePerGame) + ' 次');
console.log('我方守城成功：' + percentage(defenses.successShare) + '，每局被攻 ' + decimal(defenses.averagePerGame) + ' 次，失守 ' + decimal(defenses.averageLost) + ' 次');
console.log('敵方互攻：每局 ' + decimal(rivals.averageAttacks) + ' 次，易主 ' + decimal(rivals.averageConquests) + ' 次');
console.log('第 ' + middle.turn + ' 回合存活敵方：' + decimal(middle.averageRivals) + ' 家，平均金錢 ' + decimal(middle.averageGold));
console.log('結束時我方武將：' + decimal(averageOfficers) + ' 人');
console.log('耗時：' + ((performance.now() - started) / 1000).toFixed(1) + ' 秒');
