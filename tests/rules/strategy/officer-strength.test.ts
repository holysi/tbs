import assert from 'node:assert/strict';
import { test } from 'node:test';
import { content, engine, officerId, start } from './support.ts';

test('戰力計入裝備加成，且我方戰力等於各出戰武將戰力的總和', () => {
  const state = start();
  const entry = state.officers.find(value => value.officerId === officerId)!;
  const plain = engine.calculateOfficerStrength(entry, content);
  entry.equipment.singleItemId = 'ogre-mask';
  assert.ok(engine.calculateOfficerStrength(entry, content) > plain);
  const total = state.officers.filter(value => value.factionId === 'oda' && value.status === 'serving')
    .reduce((sum, value) => sum + engine.calculateOfficerStrength(value, content), 0);
  assert.equal(engine.summarizeFaction(state, 'oda', content).strength, total);
});
