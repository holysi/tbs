import assert from 'node:assert/strict';
import test from 'node:test';
import { assignHotkeys, findHotkey, pressHotkey } from '../../source/game/battle-hotkeys.ts';
import { installFakeDom } from '../editor/support/fake-dom.ts';

function keyEvent(code: string, changes = {}) {
  return { code, repeat: false, ctrlKey: false, metaKey: false, altKey: false, target: null,
    preventDefault() {}, ...changes };
}

test('按鍵依實體位置辨識，不受中文輸入法影響，組合鍵和長按不觸發', () => {
  assert.deepEqual(['KeyQ', 'KeyW', 'KeyE', 'KeyR', 'KeyA', 'KeyS', 'KeyD', 'KeyF'].map(code => findHotkey(keyEvent(code))),
    ['Q', 'W', 'E', 'R', 'A', 'S', 'D', 'F']);
  assert.equal(findHotkey(keyEvent('KeyM')), null);
  assert.equal(findHotkey(keyEvent('Digit1')), null);
  for (const changes of [{ ctrlKey: true }, { metaKey: true }, { altKey: true }, { repeat: true }]) {
    assert.equal(findHotkey(keyEvent('KeyQ', changes)), null);
  }
});

test('快捷鍵依按鈕順序指定，按下時觸發可用的按鈕', () => {
  const dom = installFakeDom();
  try {
    const buttons = Array.from({ length: 9 }, () => document.createElement('button'));
    assignHotkeys(buttons);
    assert.deepEqual(buttons.map(button => button.dataset['hotkey']), ['Q', 'W', 'E', 'R', 'A', 'S', 'D', 'F', undefined]);
    const pressed: string[] = [];
    let isDisabled = false;
    const area = { querySelector: () => ({ get disabled() { return isDisabled; }, click: () => pressed.push('按下') }) };
    assert.equal(pressHotkey(keyEvent('KeyW'), area as unknown as HTMLElement), true);
    isDisabled = true;
    pressHotkey(keyEvent('KeyW'), area as unknown as HTMLElement);
    assert.deepEqual(pressed, ['按下']);
    const empty = { querySelector: () => null };
    assert.equal(pressHotkey(keyEvent('KeyW'), empty as unknown as HTMLElement), false);
  } finally {
    dom.restore();
  }
});
