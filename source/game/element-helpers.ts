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

export type ButtonOptions = {
  className?: string;
  text?: string;
  disabled?: boolean;
  focusKey?: string;
  ariaLabel?: string;
  ariaPressed?: boolean;
  ariaExpanded?: boolean;
  onClick?: () => void;
};

export function createButton(options: ButtonOptions): HTMLButtonElement {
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
  if (options.focusKey !== undefined) {
    button.dataset['focusKey'] = options.focusKey;
  }
  if (options.ariaLabel !== undefined) {
    button.setAttribute('aria-label', options.ariaLabel);
  }
  if (options.ariaPressed !== undefined) {
    button.setAttribute('aria-pressed', options.ariaPressed ? 'true' : 'false');
  }
  if (options.ariaExpanded !== undefined) {
    button.setAttribute('aria-expanded', options.ariaExpanded ? 'true' : 'false');
  }
  if (options.onClick !== undefined) {
    button.addEventListener('click', options.onClick);
  }
  return button;
}

export function createPortraitBox(
  portraitAddress: string | null,
  surnameInitial: string,
  factionColor: string,
): HTMLElement {
  const frame = createElement('div', 'portrait-frame');
  frame.style.borderColor = factionColor;

  const crest = createElement('span', 'portrait-initial', surnameInitial);
  crest.setAttribute('aria-hidden', 'true');
  frame.append(crest);

  if (portraitAddress !== null) {
    const image = document.createElement('img');
    image.className = 'portrait-image';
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
    image.src = portraitAddress;
    frame.append(image);
    if (image.complete && image.naturalWidth > 0) {
      image.hidden = false;
      crest.hidden = true;
    }
  }

  return frame;
}

export function captureFocusKey(container: HTMLElement): string | null {
  const activeElement = document.activeElement;
  if (!(activeElement instanceof HTMLElement)) return null;
  if (!container.contains(activeElement)) return null;
  return activeElement.dataset['focusKey'] ?? null;
}

export function restoreFocusByKey(container: HTMLElement, focusKey: string | null): void {
  if (focusKey === null) return;
  const candidates = container.querySelectorAll<HTMLElement>('[data-focus-key]');
  for (const candidate of candidates) {
    if (candidate.dataset['focusKey'] !== focusKey) continue;
    if (candidate instanceof HTMLButtonElement && candidate.disabled) return;
    candidate.focus();
    return;
  }
}
