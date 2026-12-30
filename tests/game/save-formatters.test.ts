import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { SaveSlot } from '../../source/contracts/save.ts';
import {
  buildExportFileName,
  formatSaveSlotDisplay,
  formatSaveSlotTitle,
  formatSavedTime,
} from '../../source/game/save-formatters.ts';
import { loadSampleContent } from './support/sample-content.ts';

test('格式化自動存檔與手動存檔欄位的空白、正常與損壞文字', () => {
  const content = loadSampleContent();
  assert.equal(formatSaveSlotTitle('automatic'), '自動存檔');
  assert.equal(formatSaveSlotTitle('manual-3'), '欄位 3');

  const emptySlot: SaveSlot = { slotId: 'manual-1', status: 'empty' };
  const emptyDisplay = formatSaveSlotDisplay(emptySlot, content);
  assert.equal(emptyDisplay.title, '欄位 1');
  assert.equal(emptyDisplay.statusLabel, '空白');
  assert.match(emptyDisplay.detailText, /尚無存檔/);

  const readySlot: SaveSlot = {
    slotId: 'automatic',
    status: 'ready',
    summary: {
      slotId: 'automatic',
      savedAt: '2026-12-28 21:30',
      note: '攻打三河前',
      turn: 5,
      provinceCount: 2,
    },
  };
  const readyDisplay = formatSaveSlotDisplay(readySlot, content);
  assert.equal(readyDisplay.title, '自動存檔');
  assert.equal(readyDisplay.statusLabel, '可讀取');
  assert.match(readyDisplay.detailText, /第 5 回合/);
  assert.match(readyDisplay.detailText, /2 國/);
  assert.match(readyDisplay.detailText, /2026-12-28 21:30/);
  assert.equal(readyDisplay.noteText, '攻打三河前');

  const damagedSlot: SaveSlot = {
    slotId: 'manual-2',
    status: 'damaged',
    reason: '檢查碼不相符，存檔內容已損毀',
  };
  const damagedDisplay = formatSaveSlotDisplay(damagedSlot, content);
  assert.equal(damagedDisplay.title, '欄位 2');
  assert.equal(damagedDisplay.statusLabel, '損壞');
  assert.match(damagedDisplay.detailText, /檢查碼不相符/);

  assert.equal(buildExportFileName('manual-4'), 'tbs-save-manual-4.json');
  assert.equal(buildExportFileName('automatic'), 'tbs-save-automatic.json');
});

test('存檔時間以本機時區顯示，無法解析時保留原文', () => {
  const time = new Date(2026, 11, 28, 1, 5);
  assert.equal(formatSavedTime(time.toISOString()), '2026-12-28 01:05');
  assert.equal(formatSavedTime('未知時間'), '未知時間');
});
