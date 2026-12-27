import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { loadContent } from '../../source/content/load-content.ts';

function readText(path: string) {
  return readFile(`content/sengoku/${path}`, 'utf8');
}

function replace(file: string, text: string) {
  return loadContent(async path => path === file ? text : readText(path));
}

test('戰國內容包完整載入', async () => {
  const { content, problems } = await loadContent(readText);
  assert.deepEqual(problems, []);
  assert.equal(content?.troopTypes.length, 4);
  assert.equal(content?.characters.length, 8);
});

for (const file of ['content.json', 'battle-settings.json', 'characters.json', 'troop-types.json', 'factions.json']) {
  test(`${file} 讀取失敗、語法錯誤和結構錯誤都會回報`, async () => {
    const results = [
      await loadContent(path => path === file ? Promise.reject(new Error('找不到檔案')) : readText(path)),
      await replace(file, '{'),
      await replace(file, 'null'),
    ];
    for (const result of results) {
      assert.equal(result.content, null);
      assert.ok(result.problems.some(problem => problem.file === file && /[一-龥]/u.test(problem.message)));
    }
  });
}

test('必要檔案逐欄檢查版本、範圍和亂數順序', async () => {
  for (const [file, changes] of [
    ['content.json', { formatVersion: 2, id: 'Bad', name: '' }],
    ['battle-settings.json', { actionsPerUnit: 0, columnsPerRow: 1.5, damageScale: -1, counterMultiplier: 999 }],
    ['battle-settings.json', { randomMaximum: 0.1 }],
    ['battle-settings.json', { criticalChance: 1.1 }],
    ['battle-settings.json', { missChance: 1.5 }],
  ] as const) {
    const original = JSON.parse(await readText(file));
    const result = await replace(file, JSON.stringify({ ...original, ...changes }));
    assert.equal(result.content, null);
    assert.deepEqual(result.problems.map(problem => problem.field).sort(), Object.keys(changes).sort());
  }
  const settings = await readText('battle-settings.json');
  const excessive = await replace('battle-settings.json',
    JSON.stringify({ ...JSON.parse(settings), missChance: 0.6, criticalChance: 0.6 }));
  assert.equal(excessive.content, null);
  assert.deepEqual(excessive.problems.map(problem => problem.field), ['criticalChance']);
  assert.equal((await replace('battle-settings.json', settings.replace('0.25', '1e999'))).content, null);
});

test('單筆武將多處錯誤仍保留其他七人', async () => {
  const characters = JSON.parse(await readText('characters.json'));
  const first = characters[0];
  first.abilities.attack = 10;
  first.abilities.speed = 0.5;
  first.strategy.construction = -1;
  first.startingTroopLimit = 0;
  const { content, problems } = await replace('characters.json', JSON.stringify(characters));
  assert.deepEqual(content?.characters, characters.slice(1));
  assert.deepEqual(problems.map(problem => problem.field).sort(),
    ['abilities.attack', 'abilities.speed', 'startingTroopLimit', 'strategy.construction']);
  assert.ok(problems.every(problem => problem.entry === first.id && problem.file === 'characters.json'));
});

test('缺少代號按順序定位，拒絕非法代號，重複只留第一筆', async () => {
  const [first] = JSON.parse(await readText('characters.json'));
  const entries = [null, { ...first, id: undefined }, { ...first, id: 'bad_id' }, first, { ...first, name: '重複' }];
  const result = await replace('characters.json', JSON.stringify(entries));
  assert.deepEqual(result.content?.characters, [first]);
  assert.deepEqual(result.problems.map(problem => problem.entry), ['第 1 筆', '第 2 筆', 'bad_id', first.id]);
});

test('立繪限相對路徑', async () => {
  const characters = JSON.parse(await readText('characters.json'));
  for (const path of ['../a', '/a', 'a:b', 'a\\b', '', 'a/../b']) {
    characters[0].portrait = path;
    const result = await replace('characters.json', JSON.stringify(characters));
    assert.equal(result.content?.characters.length, 7);
    assert.equal(result.problems[0]?.field, 'portrait');
  }
});

test('停用不合法兵種與其武將，保留失去相剋目標的兵種', async () => {
  const troops = JSON.parse(await readText('troop-types.json'));
  troops[0].trait.cooldown = -1;
  troops[0].baseWait = 1.5;
  troops[0].ignoredDefenseShare = 2;
  troops[1].trait.cooldown = 0;
  const { content, problems } = await replace('troop-types.json', JSON.stringify(troops));
  assert.equal(content?.troopTypes.length, 3);
  assert.equal(content?.troopTypes[0]?.strongAgainst, '');
  assert.equal(content?.characters.length, 6);
  for (const field of ['trait.cooldown', 'baseWait', 'ignoredDefenseShare', 'strongAgainst', 'troopTypeId']) {
    assert.ok(problems.some(problem => problem.field === field));
  }
});

test('武將引用不存在的勢力時略過該筆', async () => {
  const characters = JSON.parse(await readText('characters.json'));
  characters[0].factionId = 'missing';
  const result = await replace('characters.json', JSON.stringify(characters));
  assert.equal(result.content?.characters.length, 7);
  assert.equal(result.problems[0]?.field, 'factionId');
});

test('沒有兵種或武將時無法載入', async () => {
  for (const file of ['troop-types.json', 'characters.json']) {
    const result = await replace(file, '[]');
    assert.equal(result.content, null);
    assert.ok(result.problems.some(problem => problem.file === file));
  }
});

test('未知欄位和特殊鍵只回報，不帶入結果或改變原型', async () => {
  const original = await readText('characters.json');
  const changed = original.replace('{', '{"__proto__":{"polluted":true},"constructor":1,"extra":1,')
    .replace('"attack":', '"prototype":2,"attack":');
  const result = await replace('characters.json', changed);
  assert.deepEqual(result.content?.characters, JSON.parse(original));
  assert.equal(result.problems.length, 4);
  assert.equal('polluted' in {}, false);
});

test('亂數範圍錯誤仍回報其他檔案的問題', async () => {
  const result = await loadContent(async path => {
    if (path === 'characters.json') return '[]';
    const text = await readText(path);
    return path === 'battle-settings.json' ? text.replace('1.1', '0.1') : text;
  });
  assert.equal(result.content, null);
  assert.deepEqual(result.problems.map(problem => problem.file), ['battle-settings.json', 'characters.json']);
});

test('兵種可以沒有相剋對象', async () => {
  const troops = JSON.parse(await readText('troop-types.json'));
  troops[0].strongAgainst = '';
  const { content, problems } = await replace('troop-types.json', JSON.stringify(troops));
  assert.deepEqual(problems, []);
  assert.equal(content?.troopTypes.length, 4);
});
