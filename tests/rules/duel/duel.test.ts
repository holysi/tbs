import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { DuelCommand, DuelFighterSetup } from '../../../source/contracts/duel.ts';
import { duelEngine } from '../../../source/rules/duel/duel-engine.ts';
import { fighter, medicine, sample } from './sample.ts';

function duel(players: DuelFighterSetup[], enemies = [fighter('敵')]) {
  const content = sample();
  let state = duelEngine.createDuel({ players, enemies, seed: 5, healingItems: [medicine] }, content);
  return {
    content,
    get state() { return state; },
    choose: () => duelEngine.chooseCommand(state, content),
    commands: () => duelEngine.listCommands(state, content),
    estimate: (command: DuelCommand) => duelEngine.estimateDamage(state, command, content),
    act(command: DuelCommand) {
      const before = structuredClone(state);
      const step = duelEngine.applyCommand(state, command, content);
      assert.deepEqual(state, before);
      state = JSON.parse(JSON.stringify(step.state));
      return step.events;
    },
  };
}

const defend = { kind: 'defend' } as const;
const group = { kind: 'skill', skillId: 'strike-all', targetId: null } as const;
const attack = { kind: 'attack', targetId: '甲' } as const;

test('同時玩家優先，單體技能、冷卻和防禦到期', () => {
  const game = duel([fighter('甲', 'strike-one'), fighter('乙')]);
  assert.deepEqual(duelEngine.previewTurnOrder(game.state, 6), ['甲','乙','敵','甲','乙','敵']);
  assert.throws(() => game.act(group), /[一-龥]/);
  game.act(game.choose());
  assert.equal(game.state.fighters[2]!.health, 60);
  for (const remaining of [2, 1, 0]) {
    game.act(defend);
    game.act(defend);
    assert.equal(game.state.fighters[0]!.cooldowns[0]!.turnsLeft, remaining);
    assert.equal(game.state.fighters[0]!.isDefending, false);
    assert.equal(game.commands().some(command => command.kind === 'skill'), remaining === 0);
    game.act(defend);
  }
});

test('落空保留結界與防禦，命中同時消耗', () => {
  const game = duel([fighter('盾', 'protect-all'), fighter('甲')], [fighter('敵'), fighter('敵二')]);
  game.act({ ...group, skillId: 'protect-all' });
  game.act(defend);
  game.content.adventure.settings.duelMissChance = 1;
  assert.equal(game.act(attack)[0]!.kind, 'missed');
  assert.deepEqual(game.estimate(attack), { minimum: 4, maximum: 4 });
  game.content.adventure.settings.duelMissChance = 0;
  game.act(attack);
  assert.equal(game.state.fighters[1]!.health, 96);
  assert.equal(game.state.fighters[1]!.isProtected, false);
  assert.equal(game.state.fighters[0]!.isProtected, true);
});

test('全體技能分別計算防禦、爆擊和倒下', () => {
  const game = duel([fighter('甲', 'strike-all')], [fighter('敵'), { ...fighter('乙'), defense: 25, health: 25 }]);
  assert.deepEqual(game.choose(), group);
  assert.deepEqual(game.estimate(group), { minimum: 20, maximum: 40 });
  game.content.adventure.settings.duelCriticalChance = 1;
  assert.deepEqual(game.act(group).map(event => event.kind), ['damage','damage','fell']);
  assert.deepEqual(game.state.fighters.map(entry => entry.health), [100,40,0]);
});

test('治療不能選滿血，傷藥僅玩家能用且不可超量', () => {
  const game = duel([{ ...fighter('甲','heal-one'), health: 45 }, fighter('乙')]);
  assert.throws(() => game.act({ kind: 'skill', skillId: 'heal-one', targetId: '乙' }));
  assert.equal(game.estimate(game.choose()), null);
  game.act(game.choose());
  assert.equal(game.state.fighters[0]!.health, 85);
  const item = { kind: 'use-item', itemId: medicine.itemId, targetId: '甲' } as const;
  game.act(item);
  assert.equal(game.state.fighters[0]!.health, 100);
  assert.deepEqual(game.state.usedItems, [medicine]);
  game.act(attack);
  assert.throws(() => game.act(item));
  const enemy = duel([fighter('甲')], [{ ...fighter('敵'), health: 30 }]);
  enemy.act(defend);
  assert.throws(() => enemy.act({ ...item, targetId: '敵' }));
});

test('優先擊倒，其次在危急時用藥', () => {
  const game = duel([{ ...fighter('甲'), health: 30 }], [fighter('敵'), { ...fighter('乙'), health: 1 }]);
  assert.deepEqual(game.choose(), { kind: 'attack', targetId: '乙' });
  game.act(game.choose());
  game.act(defend);
  assert.equal(game.choose().kind, 'use-item');
  assert.throws(() => duelEngine.listCommands(game.state, { ...game.content, adventure: null }), /冒險/);
});

test('全體攻擊逐一抽取亂數，可以同時爆擊和落空', () => {
  const game = duel([fighter('甲', 'strike-all')], [fighter('敵'), fighter('乙')]);
  game.content.adventure.settings.duelMissChance = 0.7;
  game.content.adventure.settings.duelCriticalChance = 0.3;
  const events = game.act(group);
  assert.deepEqual(events.map(event => event.kind), ['damage', 'missed']);
  assert.deepEqual(game.state.fighters.map(entry => entry.health), [100, 40, 100]);
});

test('不能攻擊隊友、治療敵人或讓倒下者行動', () => {
  const game = duel([fighter('甲'), { ...fighter('乙'), health: 0 }], [{ ...fighter('敵'), health: 30 }]);
  assert.deepEqual(duelEngine.previewTurnOrder(game.state, 4), ['甲', '敵', '甲', '敵']);
  assert.throws(() => game.act(attack));
  assert.throws(() => game.act({ kind: 'skill', skillId: 'missing', targetId: '敵' }));
  for (const targetId of ['乙', '敵']) {
    assert.throws(() => game.act({ kind: 'use-item', itemId: medicine.itemId, targetId }));
  }
});

test('技能分別冷卻，拒絕未知或冷卻中的技能', () => {
  const player = fighter('甲', 'strike-one');
  player.skills.push(...fighter('甲', 'strike-all').skills);
  const game = duel([player]);
  assert.throws(() => game.act({ ...group, skillId: 'missing' }));
  game.act(group);
  game.act(defend);
  assert.throws(() => game.act(group));
  game.act(game.choose());
  assert.deepEqual(game.state.fighters[0]!.cooldowns.map(entry => entry.turnsLeft), [2, 1]);
});

test('多技能選擇最大傷害、最佳治療，能擊倒時優先攻擊', () => {
  const player = fighter('甲', 'strike-one');
  const heal = fighter('甲', 'heal-one').skills[0]!;
  player.skills.push(heal, { ...heal, id: 'stronger', power: 0.6 });
  assert.deepEqual(duel([player]).choose(), { kind: 'skill', skillId: 'strike-one', targetId: '敵' });
  player.health = 40;
  assert.deepEqual(duel([player]).choose(), { kind: 'skill', skillId: 'stronger', targetId: '甲' });
  assert.deepEqual(duel([player], [{ ...fighter('敵'), health: 35 }]).choose(),
    { kind: 'skill', skillId: 'strike-one', targetId: '敵' });
});

test('低體力時施放保護，不重複保護', () => {
  const game = duel([{ ...fighter('甲', 'protect-all'), health: 60 }]);
  assert.deepEqual(game.choose(), { ...group, skillId: 'protect-all' });
  game.state.fighters[0]!.isProtected = true;
  assert.equal(game.choose().kind, 'attack');
});
