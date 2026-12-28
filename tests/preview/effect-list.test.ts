import assert from 'node:assert/strict';
import test from 'node:test';
import { listEffects } from '../../source/preview/effect-list.ts';
import { sample } from '../rules/duel/sample.ts';

test('試聽清單列出 17 種音效，每個兵種和技能各出現一次', () => {
  const content = sample();
  const entries = listEffects(content);
  assert.equal(entries.length, 17);
  const uses = entries.flatMap((entry) => entry.uses);
  for (const troopType of content.troopTypes) {
    assert.equal(uses.filter((use) => use === `${troopType.name}的普通攻擊`).length, 1);
    assert.equal(uses.filter((use) => use.includes(`戰法「${troopType.trait.name}」`)).length, 1);
  }
  for (const skill of content.adventure.personalSkills) {
    assert.equal(uses.filter((use) => use === `技能「${skill.name}」`).length, 1);
  }
});
