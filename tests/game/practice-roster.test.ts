import assert from 'node:assert/strict';
import { test } from 'node:test';
import { resolvePracticeRoster } from '../../source/game/practice-roster.ts';
import { loadSampleContent, readSamplePracticeRosterText } from './support/sample-content.ts';

test('讀取正式練習名單並依兵種射程分配前後排', () => {
  const content = loadSampleContent();
  const result = resolvePracticeRoster(readSamplePracticeRosterText(), content);

  assert.equal(result.problems.length, 0);
  assert.deepEqual(
    result.formation.attacker.map((unit) => unit.characterId),
    ['oda-nobunaga', 'kinoshita-hideyoshi', 'maeda-toshiie', 'akechi-mitsuhide'],
  );
  assert.deepEqual(
    result.formation.defender.map((unit) => unit.characterId),
    ['matsudaira-motoyasu', 'taigen-sessai', 'azai-nagamasa', 'saika-magoichi'],
  );

  const hideyoshi = result.formation.attacker.find(
    (unit) => unit.characterId === 'kinoshita-hideyoshi',
  );
  const nobunaga = result.formation.attacker.find((unit) => unit.characterId === 'oda-nobunaga');
  assert.equal(hideyoshi?.position.row, 'front');
  assert.equal(nobunaga?.position.row, 'back');
});

test('名單缺少武將時略過缺席者並保留其餘武將', () => {
  const content = loadSampleContent();
  const rosterWithMissing = JSON.stringify({
    attacker: ['oda-nobunaga', 'missing-general', 'kinoshita-hideyoshi'],
    defender: ['matsudaira-motoyasu', 'unknown-warrior', 'azai-nagamasa'],
  });
  const result = resolvePracticeRoster(rosterWithMissing, content);

  assert.deepEqual(
    result.formation.attacker.map((unit) => unit.characterId),
    ['oda-nobunaga', 'kinoshita-hideyoshi'],
  );
  assert.deepEqual(
    result.formation.defender.map((unit) => unit.characterId),
    ['matsudaira-motoyasu', 'azai-nagamasa'],
  );
  assert.equal(result.problems.length, 2);
});

test('名單 JSON 損毀時依內容順序各取 4 名武將', () => {
  const content = loadSampleContent();
  const result = resolvePracticeRoster('{ 壞掉的資料', content);

  assert.deepEqual(
    result.formation.attacker.map((unit) => unit.characterId),
    content.characters.slice(0, 4).map((character) => character.id),
  );
  assert.deepEqual(
    result.formation.defender.map((unit) => unit.characterId),
    content.characters.slice(4, 8).map((character) => character.id),
  );
  assert.equal(result.problems.length, 1);
});

test('名單格式不合法或任一方無人時改依內容順序補齊', () => {
  const content = loadSampleContent();
  const brokenShape = resolvePracticeRoster(JSON.stringify({ attacker: 'not-array' }), content);
  assert.equal(brokenShape.formation.attacker.length, 4);
  assert.equal(brokenShape.formation.defender.length, 4);
  assert.ok(brokenShape.problems.length > 0);

  const emptySide = resolvePracticeRoster(
    JSON.stringify({ attacker: ['nobody-here'], defender: ['matsudaira-motoyasu'] }),
    content,
  );
  assert.ok(emptySide.formation.attacker.length > 0);
  assert.ok(emptySide.formation.defender.length > 0);
  assert.ok(emptySide.problems.length > 0);
});
