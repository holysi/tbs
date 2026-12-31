import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import type { GameContent } from '../../source/contracts/content.ts';
import { loadContent } from '../../source/content/load-content.ts';
import { ruleWording } from '../../source/content/rule-wording.ts';
import { battleEngine } from '../../source/rules/battle/battle-engine.ts';
import { describeGarrison } from '../../source/rules/strategy/garrison.ts';
import { createStrategyEngine } from '../../source/rules/strategy/strategy-engine.ts';
import { decode, encode } from '../../source/save/save-format.ts';

const eraWords = /武將|領國|合戰|靈石|傷藥|攻城|守城|在野|統御|城裡|這座城/;
const readText = (path: string) => readFile(`content/sengoku/${path}`, 'utf8');
const wording = JSON.parse(await readText('wording.json')) as Record<string, string>;
const medievalWording = {
  ...wording,
  'rule-scout-own-land': '不能偵查我方采邑。',
  'rule-garrison-name': '{province}衛兵',
  'check-missing-land': '采邑不存在',
  'check-land-count': '至少需要兩個采邑',
  'check-leadership-range': '指揮必須是 1 到 10 的整數',
  'save-officer-removed': '找不到騎士「{name}」',
};

function load(changes: Record<string, unknown>) {
  return loadContent(async (path) => path in changes ? JSON.stringify(changes[path]) : readText(path));
}

const { content } = await load({ 'wording.json': medievalWording });
assert.ok(content?.campaign);
const engine = createStrategyEngine(battleEngine);
const { state } = engine.createCampaign(content, 7);
const ownProvinceId = state.provinces.find(
  (entry) => entry.factionId === content.campaign!.scenario.playerFactionId)!.provinceId;

test('改寫內容包後，指令被拒絕的理由與守備隊名稱跟著改變', () => {
  const check = engine.checkCommand(state, { kind: 'scout', provinceId: ownProvinceId }, content);
  assert.ok(!check.isAllowed);
  assert.equal(check.reason, '不能偵查我方采邑。');
  const province = content.campaign!.scenario.provinces.find((entry) => entry.id === ownProvinceId)!;
  assert.equal(describeGarrison(state, ownProvinceId, content).name, province.name + '衛兵');
});

test('改寫內容包後，資料檢查與存檔的說明跟著改變', async () => {
  const scenario = JSON.parse(await readText('scenario.json'));
  const characters = JSON.parse(await readText('characters.json'));
  const events = JSON.parse(await readText('story-events.json'));
  characters[0].leadership = 99;
  events[0].conditions = [{ kind: 'province-owned', provinceId: 'nowhere' }];
  const { problems } = await load({ 'wording.json': medievalWording, 'characters.json': characters, 'story-events.json': events });
  const messages = problems.map((problem) => problem.message);
  assert.ok(messages.includes('指揮必須是 1 到 10 的整數'), messages.join());
  assert.ok(messages.includes('采邑不存在'), messages.join());
  const small = await load({ 'wording.json': medievalWording, 'scenario.json': { ...scenario, provinces: scenario.provinces.slice(0, 1) } });
  assert.ok(small.problems.some((problem) => problem.message === '至少需要兩個采邑'));

  const removed = state.officers.find((entry) => entry.status === 'serving' && !entry.isAnonymous)!;
  const reduced: GameContent = { ...content, characters: content.characters.filter((entry) => entry.id !== removed.officerId) };
  assert.equal(decode(encode(state, '', '2026-12-31T00:00:00.000Z', content), reduced).reason, `找不到騎士「${removed.name}」`);
});

test('規則的中性文字不含時代用語', () => {
  for (const [key, text] of Object.entries(ruleWording)) assert.doesNotMatch(text, eraWords, key);
});
