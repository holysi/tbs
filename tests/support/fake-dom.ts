type Listener = (event: FakeEvent) => void;

export class FakeEvent {
  type: string;
  key = '';
  ctrlKey = false;
  metaKey = false;
  shiftKey = false;
  defaultPrevented = false;
  returnValue: unknown = undefined;
  target: FakeElement | null = null;

  constructor(type: string, init?: Partial<FakeEvent>) {
    this.type = type;
    if (init !== undefined) {
      Object.assign(this, init);
    }
  }

  preventDefault(): void {
    this.defaultPrevented = true;
  }

  stopPropagation(): void {}
}

class FakeClassList {
  private readonly element: FakeElement;

  constructor(element: FakeElement) {
    this.element = element;
  }

  private readTokens(): string[] {
    return this.element.className
      .split(/\s+/)
      .map((token) => token.trim())
      .filter((token) => token.length > 0);
  }

  add(...tokens: string[]): void {
    const set = new Set(this.readTokens());
    for (const token of tokens) {
      if (token.length > 0) set.add(token);
    }
    this.element.className = [...set].join(' ');
  }

  remove(...tokens: string[]): void {
    const removal = new Set(tokens);
    this.element.className = this.readTokens()
      .filter((token) => !removal.has(token))
      .join(' ');
  }

  contains(token: string): boolean {
    return this.readTokens().includes(token);
  }

  toggle(token: string, force?: boolean): boolean {
    const present = this.contains(token);
    const shouldAdd = force ?? !present;
    if (shouldAdd) this.add(token);
    else this.remove(token);
    return shouldAdd;
  }
}

export class FakeElement {
  readonly tagName: string;
  readonly ownerDocument: FakeDocument;
  parentElement: FakeElement | null = null;
  children: FakeElement[] = [];
  className = '';
  readonly classList: FakeClassList;
  readonly style: Record<string, string> = {};
  readonly dataset: Record<string, string> = {};
  readonly attributes = new Map<string, string>();
  id = '';
  hidden = false;
  disabled = false;
  checked = false;
  value = '';
  type = '';
  min = '';
  max = '';
  step = '';
  placeholder = '';
  readOnly = false;
  tabIndex = 0;
  title = '';
  selected = false;
  scrollTop = 0;
  src = '';
  alt = '';
  htmlFor = '';
  complete = false;
  naturalWidth = 0;
  private ownText = '';
  private readonly listeners = new Map<string, Listener[]>();

  constructor(tagName: string, ownerDocument: FakeDocument) {
    this.tagName = tagName.toUpperCase();
    this.ownerDocument = ownerDocument;
    this.classList = new FakeClassList(this);
  }

  get firstElementChild(): FakeElement | null {
    return this.children[0] ?? null;
  }

  get textContent(): string {
    if (this.children.length === 0) return this.ownText;
    return this.ownText + this.children.map((child) => child.textContent).join('');
  }

  set textContent(next: string | null) {
    this.children.forEach((child) => {
      child.parentElement = null;
    });
    this.children = [];
    this.ownText = next ?? '';
  }

  append(...nodes: Array<FakeElement | string>): void {
    for (const node of nodes) {
      if (typeof node === 'string') {
        this.ownText += node;
      } else {
        if (node.parentElement !== null) {
          node.remove();
        }
        node.parentElement = this;
        this.children.push(node);
      }
    }
  }

  replaceChildren(...nodes: Array<FakeElement | string>): void {
    this.children.forEach((child) => {
      child.parentElement = null;
    });
    this.children = [];
    this.ownText = '';
    this.append(...nodes);
  }

  remove(): void {
    if (this.parentElement === null) return;
    this.parentElement.children = this.parentElement.children.filter((child) => child !== this);
    this.parentElement = null;
  }

  setAttribute(name: string, value: string): void {
    this.attributes.set(name, value);
    if (name === 'id') this.id = value;
    if (name === 'class') this.className = value;
    if (name.startsWith('data-')) {
      const camel = name
        .slice(5)
        .replace(/-([a-z])/g, (_, letter: string) => letter.toUpperCase());
      this.dataset[camel] = value;
    }
  }

  getAttribute(name: string): string | null {
    if (name === 'id' && this.id !== '') return this.id;
    if (name === 'class' && this.className !== '') return this.className;
    if (name === 'type' && this.type !== '') return this.type;
    if (name.startsWith('data-')) {
      const camel = name
        .slice(5)
        .replace(/-([a-z])/g, (_, letter: string) => letter.toUpperCase());
      if (Object.hasOwn(this.dataset, camel)) return this.dataset[camel]!;
    }
    return this.attributes.get(name) ?? null;
  }

  removeAttribute(name: string): void {
    this.attributes.delete(name);
    if (name.startsWith('data-')) {
      const camel = name
        .slice(5)
        .replace(/-([a-z])/g, (_, letter: string) => letter.toUpperCase());
      delete this.dataset[camel];
    }
  }

  addEventListener(type: string, listener: Listener): void {
    const existing = this.listeners.get(type) ?? [];
    existing.push(listener);
    this.listeners.set(type, existing);
  }

  removeEventListener(type: string, listener: Listener): void {
    const existing = this.listeners.get(type);
    if (existing === undefined) return;
    this.listeners.set(
      type,
      existing.filter((entry) => entry !== listener),
    );
  }

  dispatchEvent(event: FakeEvent): boolean {
    if (event.target === null) {
      event.target = this;
    }
    const handlers = [...(this.listeners.get(event.type) ?? [])];
    for (const handler of handlers) {
      handler(event);
    }
    return !event.defaultPrevented;
  }

  click(): void {
    if (this.disabled) return;
    if (this.tagName === 'INPUT' && this.type === 'checkbox') {
      this.checked = !this.checked;
      this.dispatchEvent(new FakeEvent('change'));
    }
    this.dispatchEvent(new FakeEvent('click'));
  }

  focus(): void {
    this.ownerDocument.activeElement = this;
  }

  scrollIntoView(): void {}

  contains(other: FakeElement | null): boolean {
    let cursor = other;
    while (cursor !== null) {
      if (cursor === this) return true;
      cursor = cursor.parentElement;
    }
    return false;
  }

  closest(selector: string): FakeElement | null {
    let cursor: FakeElement | null = this;
    while (cursor !== null) {
      if (matchesSelector(cursor, selector)) return cursor;
      cursor = cursor.parentElement;
    }
    return null;
  }

  querySelector(selector: string): FakeElement | null {
    return this.querySelectorAll(selector)[0] ?? null;
  }

  querySelectorAll(selector: string): FakeElement[] {
    const selectors = selector
      .split(',')
      .map((part) => part.trim())
      .filter((part) => part.length > 0);
    const results: FakeElement[] = [];
    const visit = (node: FakeElement): void => {
      for (const child of node.children) {
        if (selectors.some((part) => matchesSelector(child, part))) {
          results.push(child);
        }
        visit(child);
      }
    };
    visit(this);
    return results;
  }
}

function matchesSimpleSelector(element: FakeElement, selector: string): boolean {
  let remaining = selector.trim();
  if (remaining.length === 0) return false;

  const notMatches = [...remaining.matchAll(/:not\(([^)]+)\)/g)];
  for (const match of notMatches) {
    if (matchesSimpleSelector(element, match[1]!)) return false;
  }
  remaining = remaining.replace(/:not\([^)]+\)/g, '');

  const attrMatches = [...remaining.matchAll(/\[([^\]=]+)(?:="([^"]*)")?\]/g)];
  for (const match of attrMatches) {
    const name = match[1]!;
    const expected = match[2];
    if (name === 'disabled') {
      if (!element.disabled) return false;
      continue;
    }
    if (name === 'hidden') {
      if (!element.hidden) return false;
      continue;
    }
    const actual = element.getAttribute(name);
    if (actual === null) return false;
    if (expected !== undefined && actual !== expected) return false;
  }
  remaining = remaining.replace(/\[[^\]]+\]/g, '');

  const classMatches = [...remaining.matchAll(/\.([a-zA-Z0-9_-]+)/g)];
  for (const match of classMatches) {
    if (!element.classList.contains(match[1]!)) return false;
  }
  remaining = remaining.replace(/\.[a-zA-Z0-9_-]+/g, '');

  const idMatch = /#([a-zA-Z0-9_-]+)/.exec(remaining);
  if (idMatch !== null) {
    if (element.id !== idMatch[1]) return false;
    remaining = remaining.replace(/#[a-zA-Z0-9_-]+/, '');
  }

  if (remaining.length > 0) {
    if (element.tagName !== remaining.toUpperCase()) return false;
  }

  return true;
}

function matchesSelector(element: FakeElement, selector: string): boolean {
  const parts = selector.trim().split(/\s+/);
  if (parts.length === 1) {
    return matchesSimpleSelector(element, parts[0]!);
  }
  const targetPart = parts[parts.length - 1]!;
  if (!matchesSimpleSelector(element, targetPart)) return false;
  let ancestor = element.parentElement;
  let partIndex = parts.length - 2;
  while (ancestor !== null && partIndex >= 0) {
    if (matchesSimpleSelector(ancestor, parts[partIndex]!)) {
      partIndex -= 1;
    }
    ancestor = ancestor.parentElement;
  }
  return partIndex < 0;
}

export class FakeDocument {
  readonly body: FakeElement;
  activeElement: FakeElement | null = null;

  constructor() {
    this.body = new FakeElement('body', this);
  }

  createElement(tagName: string): FakeElement {
    return new FakeElement(tagName, this);
  }

  createElementNS(_namespace: string, tagName: string): FakeElement {
    return new FakeElement(tagName, this);
  }

  querySelector(selector: string): FakeElement | null {
    return this.body.querySelector(selector);
  }

  querySelectorAll(selector: string): FakeElement[] {
    return this.body.querySelectorAll(selector);
  }
}

export class FakeWindow {
  private readonly listeners = new Map<string, Listener[]>();

  addEventListener(type: string, listener: Listener): void {
    const existing = this.listeners.get(type) ?? [];
    existing.push(listener);
    this.listeners.set(type, existing);
  }

  removeEventListener(type: string, listener: Listener): void {
    const existing = this.listeners.get(type);
    if (existing === undefined) return;
    this.listeners.set(
      type,
      existing.filter((entry) => entry !== listener),
    );
  }

  dispatchEvent(event: FakeEvent): boolean {
    const handlers = [...(this.listeners.get(event.type) ?? [])];
    for (const handler of handlers) {
      handler(event);
    }
    return !event.defaultPrevented;
  }
}

export type FakeDomEnvironment = {
  document: FakeDocument;
  window: FakeWindow;
  root: FakeElement;
  restore: () => void;
};

export function installFakeDom(): FakeDomEnvironment {
  const fakeDocument = new FakeDocument();
  const fakeWindow = new FakeWindow();
  const root = fakeDocument.createElement('main');
  root.id = 'editor';
  fakeDocument.body.append(root);

  const globalTarget = globalThis as Record<string, unknown>;
  const previousKeys = [
    'document',
    'window',
    'HTMLElement',
    'HTMLButtonElement',
    'HTMLInputElement',
    'HTMLSelectElement',
    'HTMLTextAreaElement',
  ] as const;
  const savedValues = new Map<string, unknown>();
  for (const key of previousKeys) {
    savedValues.set(key, globalTarget[key]);
  }

  globalTarget['document'] = fakeDocument;
  globalTarget['window'] = fakeWindow;
  globalTarget['HTMLElement'] = FakeElement;
  globalTarget['HTMLButtonElement'] = FakeElement;
  globalTarget['HTMLInputElement'] = FakeElement;
  globalTarget['HTMLSelectElement'] = FakeElement;
  globalTarget['HTMLTextAreaElement'] = FakeElement;

  return {
    document: fakeDocument,
    window: fakeWindow,
    root,
    restore: () => {
      for (const key of previousKeys) {
        const previous = savedValues.get(key);
        if (previous === undefined) delete globalTarget[key];
        else globalTarget[key] = previous;
      }
    },
  };
}
