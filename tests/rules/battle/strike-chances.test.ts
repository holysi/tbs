import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import type { BattleUnitSetup } from '../../../source/contracts/battle.ts';
import type { BattleSettings, GameContent } from '../../../source/contracts/content.ts';
import { battleEngine } from '../../../source/rules/battle/battle-engine.ts';

function read(name: string) {
  return JSON.parse(readFileSync('tests/samples/content/' + name + '.json', 'utf8'));
}

function contentWith(settings: Partial<BattleSettings>): GameContent {
  return {
    ...read('content'), battleSettings: { ...read('battle-settings'), ...settings },
    troopTypes: read('troop-types'), factions: read('factions'), characters: read('characters'),
  };
}

function cavalry(unitId: string): BattleUnitSetup {
  return {
    unitId, characterId: unitId, name: unitId, troopTypeId: 'cavalry', troops: 1000,
    abilities: { attack: 5, defense: 5, speed: 5, intellect: 5 }, position: { row: 'front', column: 0 },
  };
}

function strikeOnce(content: GameContent, seed = 1) {
  const state = battleEngine.createBattle({ seed, attacker: [cavalry('攻')], defender: [cavalry('守')] }, content);
  state.activeUnitId = '攻';
  return battleEngine.applyCommand(state, { kind: 'attack', targetUnitId: '守' }, content);
}

function damageAmounts(content: GameContent) {
  return strikeOnce(content).events.flatMap(event => event.kind === 'damage' ? [event.amount] : []);
}

test('攻擊和反擊都可能落空，落空時不減少兵力', () => {
  const step = strikeOnce(contentWith({ missChance: 1 }));
  assert.deepEqual(step.events, [
    { kind: 'missed', sourceUnitId: '攻', targetUnitId: '守', isCounter: false, isTrait: false },
    { kind: 'missed', sourceUnitId: '守', targetUnitId: '攻', isCounter: true, isTrait: false },
  ]);
  assert.deepEqual(step.state.units.map(unit => unit.troops), [1000, 1000]);
  assert.deepEqual(step.state.units.map(unit => unit.actionsLeft), [5, 6]);
});

test('攻擊和反擊都可能爆擊，傷害乘上爆擊倍率', () => {
  const [normalAttack] = damageAmounts(contentWith({}));
  const content = contentWith({ criticalChance: 1 });
  const [criticalAttack] = damageAmounts(content);
  assert.ok(normalAttack !== undefined && criticalAttack !== undefined);
  assert.ok(Math.abs(criticalAttack - normalAttack * content.battleSettings.criticalMultiplier) <= 1);
  const flags = strikeOnce(content).events.map(event => event.kind === 'damage' && event.isCritical);
  assert.deepEqual(flags, [true, true]);
});

test('長期比例接近設定的機率', () => {
  const content = contentWith({ missChance: 0.08, criticalChance: 0.1 });
  const counts = { missed: 0, critical: 0 };
  const attempts = 5000;
  for (let seed = 0; seed < attempts; seed++) {
    const [first] = strikeOnce(content, seed * 7919).events;
    if (first?.kind === 'missed') counts.missed++;
    if (first?.kind === 'damage' && first.isCritical) counts.critical++;
  }
  assert.ok(Math.abs(counts.missed / attempts - 0.08) < 0.02);
  assert.ok(Math.abs(counts.critical / attempts - 0.1) < 0.02);
});

test('相同種子的爆擊和落空結果相同', () => {
  const content = contentWith({ missChance: 0.3, criticalChance: 0.3 });
  assert.deepEqual(strikeOnce(content, 42), strikeOnce(content, 42));
});
