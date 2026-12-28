import assert from 'node:assert/strict';
import test from 'node:test';
import { saveQuickly } from '../../source/game/quick-save.ts';
import { createSaveStore } from '../../source/save/save-store.ts';
import { attack, content, engine, start } from '../rules/strategy/support.ts';

function createStore() {
  const files = new Map<string, string>();
  return createSaveStore({
    read: name => files.get(name) ?? null,
    write: (name, text) => void files.set(name, text),
    remove: name => void files.delete(name),
  }, () => '2026-12-28T10:00:00.000Z');
}

test('快速存檔和自動存檔使用不同欄位，互不覆蓋', () => {
  const store = createStore();
  const state = start();
  store.save('automatic', state, '自動存檔', content);
  const later = { ...state, turn: 4 };
  assert.equal(saveQuickly(store, later, content).isSaved, true);
  const automatic = store.load('automatic', content);
  const quick = store.load('quick', content);
  assert.ok(automatic.isLoaded && automatic.state.turn === 1);
  assert.ok(quick.isLoaded && quick.state.turn === 4);
});

test('合戰中快速存檔後可以從布陣重新開始', () => {
  const store = createStore();
  const siege = engine.applyCommand(start(), attack, content).state;
  const { state } = engine.applyCommand(siege, { kind: 'send-team', teamIndex: 0, isDelegated: false }, content);
  assert.equal(state.phase, 'battle');
  const result = saveQuickly(store, state, content);
  assert.match(result.message, /布陣/);
  const loaded = store.load('quick', content);
  assert.ok(loaded.isLoaded);
  assert.deepEqual(loaded.state, state);
});

test('戰役結束後不能快速存檔', () => {
  const store = createStore();
  const result = saveQuickly(store, { ...start(), phase: 'finished' }, content);
  assert.equal(result.isSaved, false);
  assert.equal(store.load('quick', content).isLoaded, false);
});
