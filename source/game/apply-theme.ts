import type { Theme } from '../contracts/theme.ts';

const plainFontNames = new Set(['serif', 'sans-serif', 'monospace', 'cursive', 'fantasy', 'system-ui', '-apple-system']);

function formatName(name: string): string {
  return `--${name.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`)}`;
}

function formatFonts(names: string[]): string {
  return names.map((name) => (plainFontNames.has(name) ? name : `'${name}'`)).join(', ');
}

export function listThemeProperties(theme: Theme): [string, string][] {
  return [
    ...Object.entries(theme.colors).map(([name, value]): [string, string] => [formatName(name), value]),
    ...Object.entries(theme.fonts).map(([name, value]): [string, string] => [`--font-${name}`, formatFonts(value)]),
  ];
}

export function applyTheme(root: HTMLElement, theme: Theme, contentAddress: string): void {
  for (const [name, value] of listThemeProperties(theme)) root.style.setProperty(name, value);
  for (const name of ['emblem', 'titleBackground'] as const) {
    const property = `${formatName(name)}-image`;
    const path = theme.images[name];
    if (path === '') {
      root.style.removeProperty(property);
      delete root.dataset[name];
    } else {
      const address = path.split('/').map(encodeURIComponent).join('/');
      root.style.setProperty(property, `url("${contentAddress}/${address}")`);
      root.dataset[name] = 'image';
    }
  }
}
