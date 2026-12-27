import assert from 'node:assert/strict';
import test from 'node:test';
import {
  addEntry,
  buildContentChanges,
  canRedo,
  canUndo,
  countUnsavedChanges,
  createEditorState,
  deleteEntry,
  duplicateEntry,
  isFieldModified,
  redoEditorState,
  revertField,
  undoEditorState,
  updateField,
  validateIdentifier,
} from '../../source/editor/editor-state.ts';
import { createSampleContentPack } from './support/fake-editor-service.ts';

test('復原與重做可完整還原修改並在分岔後清除重做紀錄', () => {
  const pack = createSampleContentPack();
  let state = createEditorState(pack);
  assert.equal(canUndo(state), false);
  assert.equal(canRedo(state), false);
  assert.equal(countUnsavedChanges(state), 0);

  state = updateField(state, 'characters.json', 'oda-nobunaga', 'abilities.attack', 9);
  assert.equal(countUnsavedChanges(state), 1);
  assert.equal(isFieldModified(state, 'characters.json', 'oda-nobunaga', 'abilities.attack'), true);
  assert.equal(canUndo(state), true);

  state = updateField(state, 'characters.json', 'oda-nobunaga', 'abilities.speed', 8);
  assert.equal(countUnsavedChanges(state), 2);

  state = undoEditorState(state);
  assert.equal(countUnsavedChanges(state), 1);
  assert.equal(isFieldModified(state, 'characters.json', 'oda-nobunaga', 'abilities.speed'), false);
  assert.equal(canRedo(state), true);

  state = redoEditorState(state);
  assert.equal(countUnsavedChanges(state), 2);
  assert.equal(isFieldModified(state, 'characters.json', 'oda-nobunaga', 'abilities.speed'), true);

  state = undoEditorState(state);
  state = updateField(state, 'characters.json', 'oda-nobunaga', 'name', '織田上總介');
  assert.equal(canRedo(state), false);
  assert.equal(countUnsavedChanges(state), 2);
});

test('單一欄位還原與改回原值時修改數量歸零', () => {
  const pack = createSampleContentPack();
  let state = createEditorState(pack);

  state = updateField(state, 'battle-settings.json', null, 'missChance', 0.12);
  state = updateField(state, 'battle-settings.json', null, 'criticalChance', 0.15);
  assert.equal(countUnsavedChanges(state), 2);

  state = revertField(state, 'battle-settings.json', null, 'missChance');
  assert.equal(countUnsavedChanges(state), 1);
  assert.equal(isFieldModified(state, 'battle-settings.json', null, 'missChance'), false);

  state = updateField(state, 'battle-settings.json', null, 'criticalChance', 0.1);
  assert.equal(countUnsavedChanges(state), 0);
  assert.deepEqual(buildContentChanges(state), []);
});

test('代號檢查只允許小寫英文數字與連字號且不可重複', () => {
  const pack = createSampleContentPack();
  const state = createEditorState(pack);

  assert.equal(validateIdentifier(state, 'characters.json', 'new-general-1'), null);
  assert.notEqual(validateIdentifier(state, 'characters.json', ''), null);
  assert.notEqual(validateIdentifier(state, 'characters.json', 'Oda-New'), null);
  assert.notEqual(validateIdentifier(state, 'characters.json', 'new_general'), null);
  assert.notEqual(validateIdentifier(state, 'characters.json', '新武將'), null);
  assert.notEqual(validateIdentifier(state, 'characters.json', 'oda-nobunaga'), null);
});

test('只送出改過的檔案且不送出無法讀取的檔案', () => {
  const pack = createSampleContentPack({
    fileOverrides: {
      'factions.json': { isReadable: false, data: null },
    },
  });
  let state = createEditorState(pack);
  assert.deepEqual(buildContentChanges(state), []);

  state = updateField(state, 'characters.json', 'oda-nobunaga', 'abilities.attack', 8);
  state = updateField(state, 'battle-settings.json', null, 'actionsPerUnit', 7);

  const changes = buildContentChanges(state);
  assert.deepEqual(
    changes.map((entry) => entry.file),
    ['characters.json', 'battle-settings.json'],
  );
  assert.equal(changes[0]?.revision, 'rev-characters.json-1');
  assert.equal(changes[1]?.revision, 'rev-battle-settings.json-1');
});

test('沒有碰過的欄位和未知欄位在修改後保持不變', () => {
  const basePack = createSampleContentPack();
  const charactersFile = basePack.files.find((entry) => entry.file === 'characters.json')!;
  const characters = structuredClone(charactersFile.data) as Record<string, unknown>[];
  characters[0] = {
    ...characters[0],
    customNote: '保留此未知欄位',
    nestedExtra: { tag: 'v2', count: 3 },
  };
  const battleFile = basePack.files.find((entry) => entry.file === 'battle-settings.json')!;
  const battleSettings = {
    ...(structuredClone(battleFile.data) as Record<string, unknown>),
    futureFlag: true,
  };

  const pack = createSampleContentPack({
    fileOverrides: {
      'characters.json': { data: characters },
      'battle-settings.json': { data: battleSettings },
    },
  });

  let state = createEditorState(pack);
  state = updateField(state, 'characters.json', 'oda-nobunaga', 'abilities.attack', 9);
  state = updateField(state, 'battle-settings.json', null, 'missChance', 0.12);

  const changes = buildContentChanges(state);
  const changedCharacters = changes.find((entry) => entry.file === 'characters.json')?.data as Record<string, unknown>[];
  const changedNobunaga = changedCharacters.find((entry) => entry['id'] === 'oda-nobunaga')!;
  assert.equal(changedNobunaga['customNote'], '保留此未知欄位');
  assert.deepEqual(changedNobunaga['nestedExtra'], { tag: 'v2', count: 3 });
  assert.equal(changedNobunaga['portrait'], 'characters/oda-nobunaga/portrait-normal.png');

  const changedBattle = changes.find((entry) => entry.file === 'battle-settings.json')?.data as Record<string, unknown>;
  assert.equal(changedBattle['futureFlag'], true);
  assert.equal(changedBattle['damageScale'], 0.25);
});

test('新增複製與刪除項目正確更新修改數量', () => {
  const pack = createSampleContentPack();
  let state = createEditorState(pack);

  state = addEntry(state, 'characters.json', 'toyotomi-test');
  assert.equal(countUnsavedChanges(state), 1);

  state = duplicateEntry(state, 'characters.json', 'oda-nobunaga', 'oda-copy');
  assert.equal(countUnsavedChanges(state), 2);

  state = deleteEntry(state, 'characters.json', 'toyotomi-test');
  assert.equal(countUnsavedChanges(state), 1);

  state = deleteEntry(state, 'characters.json', 'oda-copy');
  assert.equal(countUnsavedChanges(state), 0);
});
