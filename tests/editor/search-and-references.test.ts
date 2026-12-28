import assert from 'node:assert/strict';
import test from 'node:test';
import {
  calculateDuelPreview,
  calculateTroopTypeAverages,
  describeCharacterTalentPool,
} from '../../source/editor/character-metrics.ts';
import { addEntry, createEditorState } from '../../source/editor/editor-state.ts';
import { findReferences } from '../../source/editor/reference-finder.ts';
import { filterEntriesByQuery, filterImagePathsByQuery } from '../../source/editor/search.ts';
import { createSampleContentPack } from './support/fake-editor-service.ts';

test('中文搜尋可篩選武將道具與圖片素材', () => {
  const pack = createSampleContentPack();
  const state = createEditorState(pack);

  const matchedCharacters = filterEntriesByQuery(state, 'characters.json', '信長');
  assert.deepEqual(matchedCharacters, ['oda-nobunaga']);

  const matchedGunners = filterEntriesByQuery(state, 'characters.json', '鐵砲');
  assert.equal(matchedGunners.includes('oda-nobunaga'), true);
  assert.equal(matchedGunners.includes('saika-magoichi'), true);
  assert.equal(matchedGunners.length, 17);

  const matchedItems = filterEntriesByQuery(state, 'items.json', '許可證');
  assert.equal(matchedItems.length, 4);

  const matchedImages = filterImagePathsByQuery(state, '信長');
  assert.deepEqual(matchedImages, ['characters/oda-nobunaga/portrait-normal.png']);
});

test('刪除仍被引用的武將道具或技能時列出所有引用位置', () => {
  const pack = createSampleContentPack();
  let state = createEditorState(pack);

  const characterReferences = findReferences(state, 'characters.json', 'oda-nobunaga');
  assert.equal(characterReferences.some((entry) => entry.source === '勢力配置'), true);
  assert.equal(characterReferences.some((entry) => entry.source === '劇情事件'), true);

  const itemReferences = findReferences(state, 'items.json', 'healing-salve');
  assert.equal(itemReferences.some((entry) => entry.source === '迷宮'), true);
  assert.equal(itemReferences.some((entry) => entry.source === '領國探索'), true);

  const skillReferences = findReferences(state, 'personal-skills.json', 'triple-volley');
  assert.equal(skillReferences.some((entry) => entry.source === '武將'), true);

  const secondSlotSkillReferences = findReferences(state, 'personal-skills.json', 'aimed-shot');
  assert.equal(
    secondSlotSkillReferences.some((entry) => entry.source === '武將' && entry.detail.includes('織田信長')),
    true,
  );

  const enemySkillReferences = findReferences(state, 'personal-skills.json', 'wild-swing');
  assert.equal(enemySkillReferences.some((entry) => entry.source === '迷宮敵人'), true);

  const storySkillReferences = findReferences(state, 'personal-skills.json', 'demon-king-command');
  assert.equal(storySkillReferences.some((entry) => entry.source === '劇情事件'), true);

  const settledTalentReferences = findReferences(state, 'characters.json', 'ikeda-tsuneoki');
  assert.equal(
    settledTalentReferences.some(
      (entry) => entry.source === '勢力配置' && entry.detail.includes('尾張') && entry.detail.includes('固定人才'),
    ),
    true,
  );

  const roamingTalentReferences = findReferences(state, 'characters.json', 'maeda-keiji');
  assert.equal(
    roamingTalentReferences.some(
      (entry) => entry.source === '勢力配置' && entry.detail.includes('流動人才'),
    ),
    true,
  );

  state = addEntry(state, 'characters.json', 'unreferenced-general');
  assert.deepEqual(findReferences(state, 'characters.json', 'unreferenced-general'), []);
});

test('辨識武將所屬人才庫為固定人才、流動人才或不屬於人才庫', () => {
  const pack = createSampleContentPack();
  const state = createEditorState(pack);

  assert.equal(describeCharacterTalentPool(state, 'ikeda-tsuneoki'), '固定人才（尾張）');
  assert.equal(describeCharacterTalentPool(state, 'maeda-keiji'), '流動人才');
  assert.equal(describeCharacterTalentPool(state, 'oda-nobunaga'), '不屬於人才庫');
});

test('計算同兵種平均值與等級一和等級十的個人戰數值', () => {
  const pack = createSampleContentPack();
  const state = createEditorState(pack);

  const averages = calculateTroopTypeAverages(state, 'gunner');
  assert.equal(averages.attack, 5.1);
  assert.equal(averages.defense, 4.2);
  assert.equal(averages.intellect, 6.1);
  assert.equal(averages.speed, 5.2);

  const nobunagaPreview = calculateDuelPreview(state, 'oda-nobunaga');
  assert.ok(nobunagaPreview !== null);
  assert.equal(nobunagaPreview.levelOneHealth, 120);
  assert.equal(nobunagaPreview.levelOneAttack, 26);
  assert.equal(nobunagaPreview.levelTenHealth, 300);
  assert.equal(nobunagaPreview.levelTenAttack, 48);

  const mitsuhidePreview = calculateDuelPreview(state, 'akechi-mitsuhide');
  assert.ok(mitsuhidePreview !== null);
  assert.equal(mitsuhidePreview.attackAbility, 'intellect');
  assert.equal(mitsuhidePreview.levelOneAttack, 28);
  assert.equal(mitsuhidePreview.levelTenAttack, 48);
});
