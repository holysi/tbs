import assert from 'node:assert/strict';
import test from 'node:test';
import { createEditorState } from '../../source/editor/editor-state.ts';
import {
  formatProblemDisplay,
  resolveProblemTarget,
} from '../../source/editor/problem-navigation.ts';
import { createSampleContentPack } from './support/fake-editor-service.ts';

test('問題可對應到正確的分頁區段項目與欄位', () => {
  const pack = createSampleContentPack();
  const state = createEditorState(pack);

  const characterTarget = resolveProblemTarget(state, {
    file: 'characters.json',
    entry: 'oda-nobunaga',
    field: 'abilities.attack',
    message: '能力必須是 0 到 9 的整數',
  });
  assert.deepEqual(characterTarget, {
    tab: 'characters',
    section: 'characters.json',
    entryId: 'oda-nobunaga',
    fieldPath: 'abilities.attack',
  });

  const troopTarget = resolveProblemTarget(state, {
    file: 'troop-types.json',
    entry: '第 1 筆',
    field: 'trait.cooldown',
    message: '必須是零以上的整數',
  });
  assert.deepEqual(troopTarget, {
    tab: 'values',
    section: 'troop-types.json',
    entryId: 'ashigaru',
    fieldPath: 'trait.cooldown',
  });

  const itemTarget = resolveProblemTarget(state, {
    file: 'items.json',
    entry: 'healing-salve',
    field: 'effect.share',
    message: '比例必須介於 0 和 1 之間',
  });
  assert.deepEqual(itemTarget, {
    tab: 'values',
    section: 'items.json',
    entryId: 'healing-salve',
    fieldPath: 'effect.share',
  });

  const settingsTarget = resolveProblemTarget(state, {
    file: 'battle-settings.json',
    entry: '第 1 筆',
    field: 'criticalChance',
    message: '落空和爆擊機率相加不可超過 1',
  });
  assert.deepEqual(settingsTarget, {
    tab: 'values',
    section: 'battle-settings.json',
    entryId: null,
    fieldPath: 'criticalChance',
  });

  const growthTarget = resolveProblemTarget(state, {
    file: 'characters.json',
    entry: 'oda-nobunaga',
    field: 'growthAbilities.2',
    message: '必須是以下其中一種',
  });
  assert.deepEqual(growthTarget, {
    tab: 'characters',
    section: 'characters.json',
    entryId: 'oda-nobunaga',
    fieldPath: 'growthAbilities',
  });
});

test('問題顯示文字全為繁體中文且不露出英文欄位名稱', () => {
  const pack = createSampleContentPack();
  const state = createEditorState(pack);

  const display = formatProblemDisplay(state, {
    file: 'characters.json',
    entry: 'oda-nobunaga',
    field: 'abilities.attack',
    message: '能力必須是 0 到 9 的整數',
  });

  assert.equal(display.includes('織田信長'), true);
  assert.equal(display.includes('攻擊'), true);
  assert.equal(display.includes('abilities'), false);
  assert.equal(display.includes('.json'), false);
});
