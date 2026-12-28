const startTimes = new WeakMap<object, number>();

export function continueAnimation(element: HTMLElement, item: object, delayMilliseconds = 0): void {
  const now = performance.now();
  const startedAt = startTimes.get(item) ?? now;
  startTimes.set(item, startedAt);
  element.style.setProperty('--elapsed', `${startedAt - now + delayMilliseconds}ms`);
}
