import assert from 'node:assert/strict';
import test from 'node:test';
import { startEditor } from '../../source/editor/start-editor.ts';
import { FakeEvent, installFakeDom, type FakeElement } from './support/fake-dom.ts';
import { createFakeEditorService, createSampleContentPack } from './support/fake-editor-service.ts';

function setInputValue(input: FakeElement, nextValue: string, eventType: 'input' | 'change' = 'change'): void {
  input.value = nextValue;
  input.dispatchEvent(new FakeEvent(eventType));
}

function findButtonByText(container: FakeElement, text: string): FakeElement {
  const button = container
    .querySelectorAll('button')
    .find((candidate) => candidate.textContent.trim() === text);
  assert.ok(button !== undefined, `找不到按鈕：${text}`);
  return button;
}

async function flushMicrotasks(): Promise<void> {
  await Promise.resolve();
  await Promise.resolve();
}

test('載入編輯器後修改欄位可復原重做並只送出修改檔案與顯示存檔提示', async () => {
  const dom = installFakeDom();
  try {
    const controller = createFakeEditorService();
    await startEditor(dom.root as unknown as HTMLElement, controller.service);

    assert.equal(dom.root.textContent.includes('戰國架空戰略遊戲'), true);
    assert.equal(dom.root.textContent.includes('未存檔修改：0 處'), true);

    const attackInput = dom.root.querySelector('input[data-field-input="abilities.attack"]');
    assert.ok(attackInput !== null);
    setInputValue(attackInput, '9');
    assert.equal(dom.root.textContent.includes('未存檔修改：1 處'), true);

    dom.window.dispatchEvent(new FakeEvent('keydown', { key: 'z', ctrlKey: true }));
    assert.equal(dom.root.textContent.includes('未存檔修改：0 處'), true);

    dom.window.dispatchEvent(new FakeEvent('keydown', { key: 'y', ctrlKey: true }));
    assert.equal(dom.root.textContent.includes('未存檔修改：1 處'), true);

    dom.window.dispatchEvent(new FakeEvent('keydown', { key: 's', ctrlKey: true }));
    await flushMicrotasks();

    assert.equal(controller.saveCalls.length, 1);
    assert.deepEqual(
      controller.saveCalls[0]?.map((entry) => entry.file),
      ['characters.json'],
    );
    assert.equal(dom.root.textContent.includes('重新整理遊戲即可看到效果'), true);
    assert.equal(dom.root.textContent.includes('未存檔修改：0 處'), true);
  } finally {
    dom.restore();
  }
});

test('容易遺漏的情況五：未存檔關閉頁面與切換資料時先提醒且不遺失修改', async () => {
  const dom = installFakeDom();
  try {
    const controller = createFakeEditorService();
    await startEditor(dom.root as unknown as HTMLElement, controller.service);

    const cleanUnload = new FakeEvent('beforeunload');
    dom.window.dispatchEvent(cleanUnload);
    assert.equal(cleanUnload.defaultPrevented, false);

    const nameInput = dom.root.querySelector('input[data-field-input="name"]');
    assert.ok(nameInput !== null);
    setInputValue(nameInput, '織田上總介信長');

    const dirtyUnload = new FakeEvent('beforeunload');
    dom.window.dispatchEvent(dirtyUnload);
    assert.equal(dirtyUnload.defaultPrevented, true);

    const hideyoshiButton = dom.root.querySelector('button[data-entry-id="kinoshita-hideyoshi"]');
    assert.ok(hideyoshiButton !== null);
    hideyoshiButton.click();

    const dialog = dom.root.querySelector('[role="dialog"]');
    assert.ok(dialog !== null, '切換未存檔項目時應跳出提醒對話框');
    assert.equal(dialog.textContent.includes('未存檔'), true);

    findButtonByText(dialog, '取消').click();
    const stillNobunaga = dom.root.querySelector('input[data-field-input="name"]');
    assert.equal(stillNobunaga?.value, '織田上總介信長');

    hideyoshiButton.click();
    const switchDialog = dom.root.querySelector('[role="dialog"]');
    assert.ok(switchDialog !== null);
    findButtonByText(switchDialog, '保留修改並切換').click();

    const hideyoshiName = dom.root.querySelector('input[data-field-input="name"]');
    assert.equal(hideyoshiName?.value, '木下秀吉');
    assert.equal(dom.root.textContent.includes('未存檔修改：1 處'), true);
  } finally {
    dom.restore();
  }
});

test('容易遺漏的情況三：刪除仍被引用的武將時列出引用位置並擋下刪除', async () => {
  const dom = installFakeDom();
  try {
    const controller = createFakeEditorService();
    await startEditor(dom.root as unknown as HTMLElement, controller.service);

    assert.equal(dom.root.textContent.includes('勢力配置'), true);
    assert.equal(dom.root.textContent.includes('劇情事件'), true);

    const deleteButton = findButtonByText(dom.root, '刪除');
    deleteButton.click();

    const dialog = dom.root.querySelector('[role="dialog"]');
    assert.ok(dialog !== null);
    assert.equal(dialog.textContent.includes('無法刪除'), true);
    assert.equal(dialog.textContent.includes('勢力配置'), true);
    assert.equal(dialog.textContent.includes('劇情事件'), true);
    assert.ok(dom.root.querySelector('button[data-entry-id="oda-nobunaga"]') !== null);
  } finally {
    dom.restore();
  }
});

test('版本不符存檔失敗時提供重新讀取並要求確認放棄修改', async () => {
  const dom = installFakeDom();
  try {
    const controller = createFakeEditorService();
    await startEditor(dom.root as unknown as HTMLElement, controller.service);

    const attackInput = dom.root.querySelector('input[data-field-input="abilities.attack"]');
    assert.ok(attackInput !== null);
    setInputValue(attackInput, '8');

    controller.setNextSaveResult({
      isSaved: false,
      reason: '檔案已被其他程式修改，請重新讀取。',
      problems: [],
    });

    findButtonByText(dom.root, '存檔').click();
    await flushMicrotasks();

    assert.equal(dom.root.textContent.includes('檔案已被其他程式修改'), true);
    const reloadButton = findButtonByText(dom.root, '重新讀取');
    reloadButton.click();

    const confirmDialog = dom.root.querySelector('[role="dialog"]');
    assert.ok(confirmDialog !== null);
    assert.equal(confirmDialog.textContent.includes('放棄'), true);

    findButtonByText(confirmDialog, '放棄修改並重新讀取').click();
    await flushMicrotasks();

    assert.equal(controller.readCount(), 2);
    assert.equal(dom.root.textContent.includes('未存檔修改：0 處'), true);
  } finally {
    dom.restore();
  }
});

test('檢查回報新舊問題分開顯示且點擊問題可跳到對應欄位', async () => {
  const dom = installFakeDom();
  try {
    const pack = createSampleContentPack({
      problems: [
        {
          file: 'factions.json',
          entry: 'oda',
          field: 'color',
          message: '既有問題範例',
        },
      ],
    });
    const controller = createFakeEditorService(pack);
    await startEditor(dom.root as unknown as HTMLElement, controller.service);

    controller.setNextCheckResult({
      newProblems: [
        {
          file: 'battle-settings.json',
          entry: '第 1 筆',
          field: 'missChance',
          message: '落空和爆擊機率相加不可超過 1',
        },
      ],
      existingProblems: [
        {
          file: 'factions.json',
          entry: 'oda',
          field: 'color',
          message: '既有問題範例',
        },
      ],
    });

    findButtonByText(dom.root, '檢查').click();
    await flushMicrotasks();

    assert.equal(dom.root.textContent.includes('本次修改產生的問題'), true);
    assert.equal(dom.root.textContent.includes('原本就存在的問題'), true);

    const problemButton = dom.root
      .querySelectorAll('button.problem-jump-button')
      .find((entry) => entry.textContent.includes('落空機率'));
    assert.ok(problemButton !== undefined);
    problemButton.click();

    const missInput = dom.root.querySelector('input[data-field-input="missChance"]');
    assert.ok(missInput !== null);
    assert.equal(dom.document.activeElement, missInput);
  } finally {
    dom.restore();
  }
});

test('數值分頁支援百分比轉換、不販售切換與合戰模擬顯著變化標記', async () => {
  const dom = installFakeDom();
  try {
    const controller = createFakeEditorService();
    await startEditor(dom.root as unknown as HTMLElement, controller.service);

    findButtonByText(dom.root, '數值').click();
    findButtonByText(dom.root, '合戰').click();

    const missInput = dom.root.querySelector('input[data-field-input="missChance"]');
    assert.ok(missInput !== null);
    assert.equal(missInput.value, '8');
    setInputValue(missInput, '30');

    findButtonByText(dom.root, '模擬 1,000 場合戰').click();
    await flushMicrotasks();

    assert.equal(controller.simulateCalls.length, 1);
    const battleChange = controller.simulateCalls[0]?.find((entry) => entry.file === 'battle-settings.json');
    assert.ok(battleChange !== undefined);
    assert.equal((battleChange.data as Record<string, unknown>)['missChance'], 0.3);

    assert.equal(dom.root.textContent.includes('顯著變化'), true);
    assert.equal(dom.root.querySelectorAll('.matchup-cell.is-major-change').length > 0, true);
  } finally {
    dom.restore();
  }
});

test('道具不販售切換、效果種類聯動還原與立繪選擇器和新增刪除流程', async () => {
  const dom = installFakeDom();
  try {
    const controller = createFakeEditorService();
    await startEditor(dom.root as unknown as HTMLElement, controller.service);

    findButtonByText(dom.root, '選擇立繪').click();
    const pickerDialog = dom.root.querySelector('[role="dialog"]');
    assert.ok(pickerDialog !== null);
    const pickerSearch = pickerDialog.querySelector('input[type="search"]');
    assert.ok(pickerSearch !== null);
    setInputValue(pickerSearch, '秀吉', 'input');
    const hideyoshiThumb = pickerDialog.querySelector(
      'button[data-image-path="characters/kinoshita-hideyoshi/portrait-normal.png"]',
    );
    assert.ok(hideyoshiThumb !== null);
    hideyoshiThumb.click();
    assert.equal(dom.root.textContent.includes('未存檔修改：1 處'), true);

    const revertPortrait = dom.root.querySelector('button.revert-field-button');
    assert.ok(revertPortrait !== null);
    revertPortrait.click();
    assert.equal(dom.root.textContent.includes('未存檔修改：0 處'), true);

    findButtonByText(dom.root, '新增').click();
    const createDialog = dom.root.querySelector('[role="dialog"]');
    assert.ok(createDialog !== null);
    const idInput = createDialog.querySelector('#new-entry-identifier-input');
    assert.ok(idInput !== null);
    setInputValue(idInput, 'INVALID_ID', 'input');
    assert.equal(findButtonByText(createDialog, '建立項目').disabled, true);
    setInputValue(idInput, 'test-new-hero', 'input');
    assert.equal(findButtonByText(createDialog, '建立項目').disabled, false);
    findButtonByText(createDialog, '建立項目').click();

    assert.ok(dom.root.querySelector('button[data-entry-id="test-new-hero"]') !== null);
    findButtonByText(dom.root, '刪除').click();
    const confirmDeleteDialog = dom.root.querySelector('[role="dialog"]');
    assert.ok(confirmDeleteDialog !== null);
    findButtonByText(confirmDeleteDialog, '確認刪除').click();
    assert.equal(dom.root.querySelector('button[data-entry-id="test-new-hero"]'), null);
    assert.equal(dom.root.textContent.includes('未存檔修改：0 處'), true);

    findButtonByText(dom.root, '數值').click();
    findButtonByText(dom.root, '道具').click();

    const healingButton = dom.root.querySelector('button[data-entry-id="healing-salve"]');
    assert.ok(healingButton !== null);
    assert.equal(healingButton.classList.contains('item-category-consumable'), true);
    healingButton.click();

    const notForSaleCheckbox = dom.root.querySelector('input[data-not-for-sale="goldPrice"]');
    assert.ok(notForSaleCheckbox !== null);
    assert.equal(notForSaleCheckbox.checked, false);
    notForSaleCheckbox.click();

    findButtonByText(dom.root, '存檔').click();
    await flushMicrotasks();

    assert.equal(controller.saveCalls.length, 1);
    const savedItems = controller.saveCalls[0]?.[0]?.data as Record<string, unknown>[];
    const savedHealing = savedItems.find((entry) => entry['id'] === 'healing-salve');
    assert.equal(savedHealing?.['goldPrice'], null);

    const effectKindSelect = dom.root.querySelector('select[data-field-input="effect.kind"]');
    assert.ok(effectKindSelect !== null);
    setInputValue(effectKindSelect, 'currency');
    assert.ok(dom.root.querySelector('.item-banner-card.item-category-special') !== null);

    const revertEffectButton = dom.root.querySelector(
      '[data-field-path="effect.kind"] button.revert-field-button',
    );
    assert.ok(revertEffectButton !== null);
    revertEffectButton.click();
    assert.ok(dom.root.querySelector('.item-banner-card.item-category-consumable') !== null);
    assert.equal(dom.root.textContent.includes('未存檔修改：0 處'), true);
  } finally {
    dom.restore();
  }
});

test('戰略設定顯示五個新欄位並移除超額負擔舊欄位，角色面板唯讀顯示所屬人才庫', async () => {
  const dom = installFakeDom();
  try {
    const controller = createFakeEditorService();
    await startEditor(dom.root as unknown as HTMLElement, controller.service);

    const odaPoolInput = dom.root.querySelector('input[data-field-input="talentPool"]');
    assert.ok(odaPoolInput !== null);
    assert.equal(odaPoolInput.readOnly, true);
    assert.equal(odaPoolInput.value, '不屬於人才庫');

    const ikedaButton = dom.root.querySelector('button[data-entry-id="ikeda-tsuneoki"]');
    assert.ok(ikedaButton !== null);
    ikedaButton.click();
    const ikedaPoolInput = dom.root.querySelector('input[data-field-input="talentPool"]');
    assert.ok(ikedaPoolInput !== null);
    assert.equal(ikedaPoolInput.readOnly, true);
    assert.equal(ikedaPoolInput.value, '固定人才（尾張）');

    const keijiButton = dom.root.querySelector('button[data-entry-id="maeda-keiji"]');
    assert.ok(keijiButton !== null);
    keijiButton.click();
    const keijiPoolInput = dom.root.querySelector('input[data-field-input="talentPool"]');
    assert.ok(keijiPoolInput !== null);
    assert.equal(keijiPoolInput.readOnly, true);
    assert.equal(keijiPoolInput.value, '流動人才');

    findButtonByText(dom.root, '數值').click();
    findButtonByText(dom.root, '戰略與經濟').click();

    assert.equal(dom.root.querySelector('[data-field-input="exceededCostIncomeShare"]'), null);
    assert.equal(dom.root.textContent.includes('COST'), false);

    const expectedFields: Array<[string, string]> = [
      ['incomeLossPerExcessCost', '5'],
      ['minimumIncomeShare', '30'],
      ['talentBaseChance', '35'],
      ['talentChancePerNegotiation', '5'],
      ['roamingMoveChance', '50'],
    ];
    for (const [fieldPath, expectedValue] of expectedFields) {
      const input = dom.root.querySelector(`input[data-field-input="${fieldPath}"]`);
      assert.ok(input !== null, `應顯示戰略設定欄位：${fieldPath}`);
      assert.equal(input.value, expectedValue);
    }

    const lossInput = dom.root.querySelector('input[data-field-input="incomeLossPerExcessCost"]');
    assert.ok(lossInput !== null);
    setInputValue(lossInput, '7');

    findButtonByText(dom.root, '存檔').click();
    await flushMicrotasks();

    assert.equal(controller.saveCalls.length, 1);
    const savedStrategy = controller.saveCalls[0]?.find(
      (entry) => entry.file === 'strategy-settings.json',
    );
    assert.ok(savedStrategy !== undefined);
    assert.equal((savedStrategy.data as Record<string, unknown>)['incomeLossPerExcessCost'], 0.07);
  } finally {
    dom.restore();
  }
});

test('角色面板可增刪調整個人技能與解鎖熟悉度，達三個時新增按鈕停用，數值面板顯示成長與委任新欄位', async () => {
  const dom = installFakeDom();
  try {
    const controller = createFakeEditorService();
    await startEditor(dom.root as unknown as HTMLElement, controller.service);

    const addSkillButton = dom.root.querySelector('button[data-action="add-personal-skill"]');
    assert.ok(addSkillButton !== null);
    assert.equal(addSkillButton.disabled, false);

    const initialSelects = dom.root.querySelectorAll('select[data-skill-select-index]');
    assert.equal(initialSelects.length, 2);
    assert.equal(dom.root.querySelector('input[data-field-input="personalSkillId"]'), null);

    addSkillButton.click();
    assert.equal(dom.root.querySelectorAll('select[data-skill-select-index]').length, 3);
    const addAfterThird = dom.root.querySelector('button[data-action="add-personal-skill"]');
    assert.ok(addAfterThird !== null);
    assert.equal(addAfterThird.disabled, true);

    const thirdFamiliarity = dom.root.querySelector('input[data-skill-familiarity-index="2"]');
    assert.ok(thirdFamiliarity !== null);
    setInputValue(thirdFamiliarity, '60');

    const removeSecond = dom.root.querySelector('button[data-skill-remove-index="1"]');
    assert.ok(removeSecond !== null);
    removeSecond.click();
    assert.equal(dom.root.querySelectorAll('select[data-skill-select-index]').length, 2);
    const addAfterRemove = dom.root.querySelector('button[data-action="add-personal-skill"]');
    assert.ok(addAfterRemove !== null);
    assert.equal(addAfterRemove.disabled, false);

    findButtonByText(dom.root, '存檔').click();
    await flushMicrotasks();

    assert.equal(controller.saveCalls.length, 1);
    const savedCharacters = controller.saveCalls[0]?.find(
      (entry) => entry.file === 'characters.json',
    )?.data as Record<string, unknown>[];
    const savedNobunaga = savedCharacters.find((entry) => entry['id'] === 'oda-nobunaga');
    const savedSkills = savedNobunaga?.['personalSkills'] as Array<{
      personalSkillId: string;
      familiarity: number;
    }>;
    assert.equal(savedSkills.length, 2);
    assert.equal(savedSkills[1]?.familiarity, 60);

    findButtonByText(dom.root, '數值').click();
    findButtonByText(dom.root, '戰略與經濟').click();

    const newStrategyFields: Array<[string, string]> = [
      ['civilExperience', '30'],
      ['trainingGold', '150'],
      ['trainingExperience', '80'],
    ];
    for (const [fieldPath, expectedValue] of newStrategyFields) {
      const input = dom.root.querySelector(`input[data-field-input="${fieldPath}"]`);
      assert.ok(input !== null, `應顯示戰略設定新欄位：${fieldPath}`);
      assert.equal(input.value, expectedValue);
    }

    findButtonByText(dom.root, '個人戰與探索').click();

    const newAdventureFields: Array<[string, string]> = [
      ['dungeonClearExperience', '60'],
      ['dungeonAttemptExperience', '20'],
      ['dungeonFamiliarity', '5'],
      ['delegationRetreatHealthShare', '35'],
    ];
    for (const [fieldPath, expectedValue] of newAdventureFields) {
      const input = dom.root.querySelector(`input[data-field-input="${fieldPath}"]`);
      assert.ok(input !== null, `應顯示個人戰與探索新欄位：${fieldPath}`);
      assert.equal(input.value, expectedValue);
    }
  } finally {
    dom.restore();
  }
});

test('武將面板以統御取代起始兵力並即時顯示換算等級 1 兵力上限，數值面板更新行動點與偵查與統御設定', async () => {
  const dom = installFakeDom();
  try {
    const controller = createFakeEditorService();
    await startEditor(dom.root as unknown as HTMLElement, controller.service);

    assert.equal(dom.root.querySelector('[data-field-input="startingTroopLimit"]'), null);
    const leadershipInput = dom.root.querySelector('input[data-field-input="leadership"]');
    assert.ok(leadershipInput !== null);
    const initialLeadership = Number(leadershipInput.value);
    assert.ok(initialLeadership >= 1 && initialLeadership <= 10);

    const troopLimitPreview = dom.root.querySelector('input[data-field-input="levelOneTroopLimit"]');
    assert.ok(troopLimitPreview !== null);
    assert.equal(troopLimitPreview.readOnly, true);
    assert.equal(
      troopLimitPreview.value,
      `${(400 + initialLeadership * 100).toLocaleString('zh-Hant')} 人`,
    );

    setInputValue(leadershipInput, '10');
    const updatedPreview = dom.root.querySelector('input[data-field-input="levelOneTroopLimit"]');
    assert.ok(updatedPreview !== null);
    assert.equal(updatedPreview.value, '1,400 人');

    findButtonByText(dom.root, '存檔').click();
    await flushMicrotasks();

    assert.equal(controller.saveCalls.length, 1);
    const savedCharacters = controller.saveCalls[0]?.find(
      (entry) => entry.file === 'characters.json',
    )?.data as Record<string, unknown>[];
    const savedNobunaga = savedCharacters.find((entry) => entry['id'] === 'oda-nobunaga');
    assert.equal(savedNobunaga?.['leadership'], 10);
    assert.equal(savedNobunaga?.['startingTroopLimit'], undefined);

    findButtonByText(dom.root, '數值').click();
    findButtonByText(dom.root, '戰略與經濟').click();

    assert.equal(dom.root.querySelector('[data-field-input="actionPointsPerTurn"]'), null);
    const newFields: Array<[string, string]> = [
      ['baseActionPoints', '3'],
      ['powerPerActionPoint', '25'],
      ['maximumActionPoints', '8'],
      ['scoutingGold', '30'],
      ['scoutingTurns', '3'],
      ['baseTroopLimit', '400'],
      ['troopLimitPerLeadership', '100'],
    ];
    for (const [fieldPath, expectedValue] of newFields) {
      const input = dom.root.querySelector(`input[data-field-input="${fieldPath}"]`);
      assert.ok(input !== null, `應顯示新的戰略設定欄位：${fieldPath}`);
      assert.equal(input.value, expectedValue);
    }
  } finally {
    dom.restore();
  }
});
