import { createElement } from './element-helpers.ts';

const visibleMilliseconds = 2600;

let notice: HTMLElement | null = null;
let hideTimer = 0;

export function showQuickNotice(message: string, isError = false): void {
  if (notice === null) {
    notice = createElement('div');
    notice.setAttribute('role', 'status');
    document.body.append(notice);
  }
  notice.className = isError ? 'quick-notice is-error' : 'quick-notice';
  notice.textContent = message;
  notice.hidden = false;
  window.clearTimeout(hideTimer);
  hideTimer = window.setTimeout(() => {
    if (notice !== null) notice.hidden = true;
  }, visibleMilliseconds);
}
