export function createElement<TagName extends keyof HTMLElementTagNameMap>(
  tagName: TagName,
  className?: string,
  text?: string,
): HTMLElementTagNameMap[TagName] {
  const element = document.createElement(tagName);
  if (className !== undefined && className !== '') {
    element.className = className;
  }
  if (text !== undefined) {
    element.textContent = text;
  }
  return element;
}

export type EditorButtonOptions = {
  className?: string;
  text?: string;
  disabled?: boolean;
  ariaLabel?: string;
  ariaPressed?: boolean;
  ariaSelected?: boolean;
  role?: string;
  title?: string;
  onClick?: () => void;
};

export function createButton(options: EditorButtonOptions): HTMLButtonElement {
  const button = document.createElement('button');
  button.type = 'button';
  if (options.className !== undefined && options.className !== '') {
    button.className = options.className;
  }
  if (options.text !== undefined) {
    button.textContent = options.text;
  }
  if (options.disabled === true) {
    button.disabled = true;
  }
  if (options.ariaLabel !== undefined) {
    button.setAttribute('aria-label', options.ariaLabel);
  }
  if (options.ariaPressed !== undefined) {
    button.setAttribute('aria-pressed', options.ariaPressed ? 'true' : 'false');
  }
  if (options.ariaSelected !== undefined) {
    button.setAttribute('aria-selected', options.ariaSelected ? 'true' : 'false');
  }
  if (options.role !== undefined) {
    button.setAttribute('role', options.role);
  }
  if (options.title !== undefined) {
    button.setAttribute('title', options.title);
  }
  if (options.onClick !== undefined) {
    button.addEventListener('click', options.onClick);
  }
  return button;
}

export function resolveImageAddress(contentAddress: string, relativePath: string): string | null {
  const trimmed = relativePath.trim();
  if (trimmed.length === 0) return null;
  if (trimmed.startsWith('/') || trimmed.includes('..') || trimmed.includes('\\') || trimmed.includes(':')) {
    return null;
  }
  const cleanBase = contentAddress.trim().replace(/\/+$/, '');
  return `${cleanBase}/${trimmed}`;
}

export function extractFallbackInitial(name: string): string {
  const trimmed = name.trim();
  return trimmed.length > 0 ? [...trimmed][0]! : '將';
}

export function createImagePreview(options: {
  contentAddress: string;
  relativePath: string;
  fallbackText: string;
  accentColor?: string;
  sizeClass?: string;
}): HTMLElement {
  const frame = createElement(
    'div',
    options.sizeClass !== undefined ? `editor-portrait-frame ${options.sizeClass}` : 'editor-portrait-frame',
  );
  if (options.accentColor !== undefined && options.accentColor.trim().length > 0) {
    frame.style.borderColor = options.accentColor;
  }

  const crest = createElement('span', 'editor-portrait-initial', extractFallbackInitial(options.fallbackText));
  crest.setAttribute('aria-hidden', 'true');
  frame.append(crest);

  const imageAddress = resolveImageAddress(options.contentAddress, options.relativePath);
  if (imageAddress !== null) {
    const image = document.createElement('img');
    image.className = 'editor-portrait-image';
    image.alt = '';
    image.hidden = true;
    image.addEventListener('load', () => {
      image.hidden = false;
      crest.hidden = true;
    });
    image.addEventListener('error', () => {
      image.remove();
      crest.hidden = false;
    });
    image.src = imageAddress;
    frame.append(image);
    if (image.complete && image.naturalWidth > 0) {
      image.hidden = false;
      crest.hidden = true;
    }
  }

  return frame;
}

export function findFocusableElements(container: HTMLElement): HTMLElement[] {
  const selector =
    'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
  const candidates = container.querySelectorAll<HTMLElement>(selector);
  const visible: HTMLElement[] = [];
  for (const element of candidates) {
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

export function focusFirstInDialog(dialogElement: HTMLElement): void {
  const focusable = findFocusableElements(dialogElement);
  const first = focusable[0];
  if (first !== undefined) {
    first.focus();
  }
}
