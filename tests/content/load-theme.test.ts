import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { loadTheme } from '../../source/content/load-theme.ts';
import { neutralTheme } from '../../source/content/theme-colors.ts';

const readText = (path: string) => readFile('content/sengoku/' + path, 'utf8');
const sengoku = JSON.parse(await readText('theme.json'));
const load = (value: unknown, hasImage?: (path: string) => Promise<boolean>) =>
  loadTheme(async () => JSON.stringify(value), hasImage);

test('戰國版的樣式完整，沒有提醒', async () => {
  assert.deepEqual(await loadTheme(readText), { theme: sengoku, problems: [] });
});

test('缺少樣式檔或內容損壞時使用中性樣式並提醒', async () => {
  for (const read of [async () => { throw new Error('缺檔'); }, async () => '{', async () => '[]']) {
    const { theme, problems } = await loadTheme(read);
    assert.deepEqual(theme, neutralTheme);
    assert.equal(problems.length, 1);
    assert.equal(problems[0]!.file, 'theme.json');
  }
});

test('只有缺少或錯誤的項目改用中性樣式', async () => {
  const { paper, ...colors } = sengoku.colors;
  const { theme, problems } = await load({ ...sengoku, colors: { ...colors, ink: 'red', unknown: '#000000' } });
  assert.ok(paper);
  assert.deepEqual(theme.colors, { ...sengoku.colors, paper: neutralTheme.colors.paper, ink: neutralTheme.colors.ink });
  assert.deepEqual(problems.map(({ field }) => field).sort(), ['colors.ink', 'colors.paper', 'colors.unknown']);
});

test('不接受網址、函式或跳脫樣式的內容', async () => {
  const unsafe = ['url(https://example.com/a.png)', '#fff;background:url(//example.com)', 'var(--paper)', 'https://example.com'];
  for (const value of unsafe) {
    const { theme, problems } = await load({
      colors: { ...sengoku.colors, paper: value },
      fonts: { ...sengoku.fonts, body: [value] },
      images: { emblem: 'https://example.com/a.svg', titleBackground: '//example.com/a.png' },
    });
    assert.equal(theme.colors.paper, neutralTheme.colors.paper);
    assert.deepEqual(theme.fonts.body, neutralTheme.fonts.body);
    assert.deepEqual(theme.images, neutralTheme.images);
    assert.equal(problems.length, 4);
  }
});

test('找不到圖片時使用內建圖樣並提醒，空白表示刻意使用內建圖樣', async () => {
  const images = { emblem: 'theme/emblem.svg', titleBackground: 'theme/title.png' };
  const { theme, problems } = await load({ ...sengoku, images }, async path => path === images.emblem);
  assert.deepEqual(theme.images, { emblem: images.emblem, titleBackground: '' });
  assert.deepEqual(problems.map(({ field }) => field), ['images.titleBackground']);
});
