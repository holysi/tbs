export function findFocusableElements(container: HTMLElement): HTMLElement[] {
  const selector =
    'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
  const matches = container.querySelectorAll<HTMLElement>(selector);
  const visible: HTMLElement[] = [];
  for (const element of matches) {
    if (element.hidden) continue;
    if (element.closest('[hidden]') !== null) continue;
    visible.push(element);
  }
  return visible;
}

export function trapDialogFocus(dialogElement: HTMLElement, event: KeyboardEvent): boolean {
  if (event.key !== 'Tab') return false;
  const focusable = findFocusableElements(dialogElement);
  if (focusable.length === 0) {
    event.preventDefault();
    return true;
  }
  const first = focusable[0]!;
  const last = focusable[focusable.length - 1]!;
  const active = document.activeElement;
  if (!(active instanceof HTMLElement) || !dialogElement.contains(active)) {
    event.preventDefault();
    first.focus();
    return true;
  }
  if (event.shiftKey && active === first) {
    event.preventDefault();
    last.focus();
    return true;
  }
  if (!event.shiftKey && active === last) {
    event.preventDefault();
    first.focus();
    return true;
  }
  return false;
}

export function focusFirstInDialog(
  dialogElement: HTMLElement,
  preferredFocusKey?: string,
): void {
  if (preferredFocusKey !== undefined) {
    const preferred = dialogElement.querySelector<HTMLElement>(
      `[data-focus-key="${preferredFocusKey}"]`,
    );
    if (preferred !== null && !(preferred instanceof HTMLButtonElement && preferred.disabled)) {
      preferred.focus();
      return;
    }
  }
  const focusable = findFocusableElements(dialogElement);
  const first = focusable[0];
  if (first !== undefined) {
    first.focus();
  }
}
