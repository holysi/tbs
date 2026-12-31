import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import type { Theme } from '../../source/contracts/theme.ts';
import { neutralTheme } from '../../source/content/theme-colors.ts';
import { applyTheme, listThemeProperties } from '../../source/game/apply-theme.ts';

const readStyle = (name: string) => readFileSync(`public/styles/${name}.css`, 'utf8');
const imageProperties = ['--emblem-image', '--title-background-image'];

test('樣式表的預設值就是中性樣式', () => {
  const root = /:root \{\n(.*?)\n\}/s.exec(readStyle('game'))![1]!;
  const defaults = [...root.matchAll(/(--[\w-]+): (.*?);/g)].map((match) => [match[1]!, match[2]!]);
  assert.deepEqual(defaults, listThemeProperties(neutralTheme));
});

test('畫面用到的樣式變數都可以由作品提供', () => {
  const known = new Set([...listThemeProperties(neutralTheme).map(([name]) => name), ...imageProperties]);
  for (const name of ['game', 'stationing', 'gallery', 'effects']) {
    const text = readStyle(name);
    const local = new Set([...text.matchAll(/^\s+(--[\w-]+):/gm)].map((match) => match[1]!));
    for (const [, used] of text.matchAll(/var\((--[\w-]+)/g)) {
      assert.ok(known.has(used!) || local.has(used!) || !/^--(paper|ink|accent|font|washi|gold)/.test(used!), `${name}：${used}`);
    }
  }
});

test('套用後設定所有變數，圖片只使用作品內的位址', () => {
  const values = new Map<string, string>();
  const root = {
    style: { setProperty: (name: string, value: string) => values.set(name, value), removeProperty: (name: string) => values.delete(name) },
    dataset: {} as Record<string, string>,
  };
  const target = root as unknown as HTMLElement;
  const theme: Theme = { ...neutralTheme, images: { emblem: 'theme/em"blem.svg', titleBackground: '' } };
  applyTheme(target, theme, 'http://localhost/content/medieval');
  assert.equal(values.get('--paper'), neutralTheme.colors.paper);
  assert.equal(values.get('--emblem-image'), 'url("http://localhost/content/medieval/theme/em%22blem.svg")');
  assert.deepEqual(root.dataset, { emblem: 'image' });
  applyTheme(target, neutralTheme, 'http://localhost/content/medieval');
  assert.equal(values.has('--emblem-image'), false);
  assert.deepEqual(root.dataset, {});
});
