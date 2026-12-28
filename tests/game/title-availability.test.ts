import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildTitleAvailability } from '../../source/game/title-availability.ts';
import { createFakeSaveStore } from './support/fake-save-store.ts';
import { loadSampleContent } from './support/sample-content.ts';
import { createStrategyEngine } from '../../source/rules/strategy/strategy-engine.ts';
import { battleEngine } from '../../source/rules/battle/battle-engine.ts';

test('戰略內容檔案損壞（campaign 為 null）時僅練習合戰可用並說明原因', () => {
  const baseContent = loadSampleContent();
  const brokenContent = { ...baseContent, campaign: null };
  const saveController = createFakeSaveStore();

  const availability = buildTitleAvailability(brokenContent, saveController.store, [
    {
      file: 'scenario.json',
      entry: '全部',
      field: 'provinces',
      message: '領國資料格式錯誤',
    },
  ]);

  assert.equal(availability.canContinue, false);
  assert.equal(availability.canStartNewCampaign, false);
  assert.equal(availability.canLoadSave, false);
  assert.equal(availability.canPracticeBattle, true);
  assert.ok(availability.campaignDisabledReason !== null);
  assert.match(availability.campaignDisabledReason, /scenario\.json|戰略/);
});

test('有正常自動存檔時才可按繼續遊戲，損壞時停用並說明原因', () => {
  const content = loadSampleContent();
  const engine = createStrategyEngine(battleEngine);
  const saveController = createFakeSaveStore();

  const emptyAvailability = buildTitleAvailability(content, saveController.store, []);
  assert.equal(emptyAvailability.canContinue, false);
  assert.equal(emptyAvailability.canStartNewCampaign, true);
  assert.equal(emptyAvailability.canLoadSave, true);
  assert.equal(emptyAvailability.canPracticeBattle, true);

  const initialState = engine.createCampaign(content, 7).state;
  saveController.store.save('automatic', initialState, '自動存檔', content);
  const readyAvailability = buildTitleAvailability(content, saveController.store, []);
  assert.equal(readyAvailability.canContinue, true);
  assert.equal(readyAvailability.continueHint, '第 1 回合｜1 國');

  saveController.setDamaged('automatic', '自動存檔檢查碼不相符');
  const damagedAvailability = buildTitleAvailability(content, saveController.store, []);
  assert.equal(damagedAvailability.canContinue, false);
  assert.match(damagedAvailability.continueHint ?? '', /檢查碼不相符/);
});
