import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import type { ContentProblem } from '../../source/contracts/content.ts';
import { loadContent } from '../../source/content/load-content.ts';
import { checkWording } from '../../source/content/check-wording.ts';
import { formatWording, neutralWording } from '../../source/content/wording.ts';
import { findTexts } from '../../tools/find-texts.ts';
import { playBattleTexts } from '../support/play-battle-texts.ts';

const readText = (path: string) => readFile(`content/sengoku/${path}`, 'utf8');
const { content } = await loadContent(readText);
assert.ok(content);

function check(value: unknown): { wording: Record<string, string>; problems: ContentProblem[] } {
  const problems: ContentProblem[] = [];
  return { wording: checkWording(value, problems), problems };
}

test('句子代入有名稱的欄位，內容不會被當成欄位再次代入', () => {
  const wording = { 'battle-shield-prepared': '{target} 受到 {source} 的聖光保護。' };
  assert.equal(
    formatWording({ wording }, 'battle-shield-prepared', { source: '{target}', target: '亞瑟' }),
    '亞瑟 受到 {target} 的聖光保護。',
  );
});

test('缺少句子時使用中性文字並回報', () => {
  const { wording, problems } = check({});
  assert.deepEqual(wording, {});
  assert.deepEqual(problems.map((problem) => problem.entry).sort(), Object.keys(neutralWording).sort());
  assert.match(problems[0]!.message, /中性文字/);
  assert.equal(
    formatWording({}, 'battle-shield-triggered', { target: '亞瑟' }),
    neutralWording['battle-shield-triggered'].replace('{target}', '亞瑟'),
  );
});

test('欄位缺少、多餘、空白或不是文字時回報，並改用中性文字', () => {
  const { wording, problems } = check({
    ...content.wording,
    'battle-shield-prepared': '{source} 祈禱。',
    'battle-shield-triggered': '{target} 擋下 {amount}。',
    'battle-ended': '  ',
    unknown: '多餘的句子',
  });
  assert.equal(wording['battle-shield-prepared'], undefined);
  assert.equal(wording['battle-shield-triggered'], undefined);
  assert.equal(wording['battle-ended'], undefined);
  const messages = new Map(problems.map((problem) => [problem.entry, problem.message]));
  assert.match(messages.get('battle-shield-prepared')!, /缺少.*target/);
  assert.match(messages.get('battle-shield-triggered')!, /多餘.*amount/);
  assert.ok(messages.has('battle-ended'));
  assert.match(messages.get('unknown')!, /未知/);
  assert.equal(check(null).problems.length, 1);
  assert.equal(check([]).problems.length, 1);
});

test('缺少用語檔案時仍可載入內容', async () => {
  const result = await loadContent((path) =>
    path === 'wording.json' ? Promise.reject(new Error('找不到檔案')) : readText(path));
  assert.ok(result.content);
  assert.deepEqual(result.problems.map((problem) => problem.file), ['wording.json']);
});

test('內容包改寫句子後，合戰紀錄跟著改變', async () => {
  const changed = {
    ...content,
    wording: { ...content.wording, 'battle-ended': '會戰落幕：{result}（{reason}）。' },
  };
  const texts = playBattleTexts(changed, await readText('practice-battle.json'), 1);
  assert.match(texts.at(-1)!, /^會戰落幕：/);
});

test('戰國版合戰紀錄與基準完全相同', async () => {
  const expected = JSON.parse(await readFile('tests/samples/battle-texts.json', 'utf8')) as Record<string, string[]>;
  const roster = await readText('practice-battle.json');
  for (const [seed, texts] of Object.entries(expected)) {
    assert.deepEqual(playBattleTexts(content, roster, Number(seed)), texts);
  }
});

test('基準中的戰國版文字都還在程式或用語檔案中', async () => {
  const current = new Set(Object.values(content.wording ?? {}).map((text) => text.replace(/\{[a-zA-Z]+\}/g, '{}')));
  for (const folder of ['source/game', 'source/rules', 'source/save', 'source/content']) {
    for (const entry of readdirSync(folder, { recursive: true, encoding: 'utf8' })) {
      if (!entry.endsWith('.ts')) continue;
      for (const text of findTexts(readFileSync(join(folder, entry), 'utf8'))) current.add(text);
    }
  }
  const expected = JSON.parse(await readFile('tests/samples/screen-texts.json', 'utf8')) as string[];
  const replaced = JSON.parse(await readFile('tests/samples/replaced-texts.json', 'utf8')) as Record<string, string>;
  assert.deepEqual(expected.filter((text) => !current.has(replaced[text] ?? text)), []);
});
