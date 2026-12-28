import { createElement } from './element-helpers.ts';

const hotkeys = ['Q', 'W', 'E', 'R', 'A', 'S', 'D', 'F'];

type HotkeyEvent = Pick<
  KeyboardEvent,
  'code' | 'repeat' | 'ctrlKey' | 'metaKey' | 'altKey' | 'target' | 'preventDefault'
>;

export function assignHotkeys(buttons: HTMLButtonElement[]): void {
  buttons.slice(0, hotkeys.length).forEach((button, index) => {
    const hotkey = hotkeys[index]!;
    button.dataset['hotkey'] = hotkey;
    button.setAttribute('aria-keyshortcuts', hotkey);
    const badge = createElement('span', 'hotkey-badge', hotkey);
    badge.setAttribute('aria-hidden', 'true');
    button.append(badge);
  });
}

export function findHotkey(event: HotkeyEvent): string | null {
  if (event.repeat || event.ctrlKey || event.metaKey || event.altKey) return null;
  const letter = event.code.startsWith('Key') ? event.code.slice('Key'.length) : '';
  return hotkeys.includes(letter) ? letter : null;
}

export function pressHotkey(event: HotkeyEvent, gameArea: HTMLElement): boolean {
  const hotkey = findHotkey(event);
  if (hotkey === null) return false;
  const button = gameArea.querySelector<HTMLButtonElement>(`.command-panel [data-hotkey="${hotkey}"]`);
  if (button === null) return false;
  event.preventDefault();
  if (!button.disabled) button.click();
  return true;
}
