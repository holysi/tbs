import type { EffectItem } from './battle-effects.ts';
import { createElement } from './element-helpers.ts';

const partCount = 4;
const startTimes = new WeakMap<object, number>();

export function createEffectElement(item: EffectItem): HTMLElement {
  const classNames = `battle-effect effect-${item.effect} ${item.isCritical ? 'is-critical' : ''}`;
  const element = createElement('span', classNames.trim());
  for (let index = 0; index < partCount; index += 1) {
    element.append(createElement('span', 'effect-part'));
  }
  return element;
}

export function continueAnimation(element: HTMLElement, item: object): void {
  const now = performance.now();
  const startedAt = startTimes.get(item) ?? now;
  startTimes.set(item, startedAt);
  element.style.setProperty('--elapsed', `${startedAt - now}ms`);
}
