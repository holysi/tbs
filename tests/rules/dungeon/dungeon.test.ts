import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { DungeonCommand, DungeonRoom } from '../../../source/contracts/adventure.ts';
import { createDungeonEngine } from '../../../source/rules/dungeon/dungeon-engine.ts';
import { duelEngine } from '../../../source/rules/duel/duel-engine.ts';
import { nextRandom } from '../../../source/rules/shared/random.ts';
import { fighter, medicine, sample } from '../duel/sample.ts';

const engine = createDungeonEngine(duelEngine);
const enter = { kind: 'enter-room', roomIndex: 0 } as const;
const deeper = { kind: 'go-deeper' } as const;
const leave = { kind: 'leave' } as const;

function run() {
  const content = sample();
  const dungeon = content.adventure.dungeons[0]!;
  const enemy = content.adventure.duelEnemies[0]!;
  const setup = { seed: 7, dungeonId: dungeon.id, fighters: [fighter('甲')], healingItems: [medicine] };
  const loot = [{ ...medicine, chance: 1 }, { ...medicine, chance: 0 }];
  const rooms: DungeonRoom[] = [
    { kind: 'treasure', name: '', loot },
    { kind: 'duel', name: '', enemyIds: [enemy.id, enemy.id], loot },
    { kind: 'rest', name: '', healShare: 0.3 },
    { kind: 'boss', name: '', enemyIds: [enemy.id], loot },
  ];
  dungeon.floors = rooms.map(room => ({ rooms: [room] }));
  let state = engine.startRun(setup, content);
  return {
    setup, content, enemy,
    get state() { return state; },
    act(command: DungeonCommand) {
      const before = structuredClone(state);
      const step = engine.applyCommand(state, command, content);
      assert.deepEqual(state, before);
      assert.deepEqual(engine.applyCommand(JSON.parse(JSON.stringify(before)), command, content), step);
      state = step.state;
    },
  };
}

test('拒絕無效隊伍、迷宮與階段，可在選房或過層時離開', () => {
  for (const treasure of [false, true]) {
    const game = run();
    for (const fighters of [[], Array(4).fill(fighter('甲'))]) {
      assert.throws(() => engine.startRun({ ...game.setup, fighters }, game.content));
    }
    assert.throws(() => engine.startRun({ ...game.setup, dungeonId: '' }, game.content));
    assert.throws(() => game.act(deeper));
    if (treasure) game.act(enter);
    game.act(leave);
    assert.equal(game.state.result, 'left');
    assert.deepEqual(game.state.loot, treasure ? [medicine] : []);
    assert.deepEqual(engine.listCommands(game.state, game.content), []);
  }
});

test('戰敗失去寶箱，保留用藥紀錄', () => {
  const game = run();
  game.enemy.attack = 1000;
  game.state.fighters[0]!.health = 10;
  game.act(enter);
  game.act(deeper);
  game.act(enter);
  assert.throws(() => game.act(leave));
  assert.deepEqual(game.state.duel!.fighters.slice(1).map(entry => entry.name), [game.enemy.name+'甲',game.enemy.name+'乙']);
  game.act({ kind: 'duel', command: duelEngine.chooseCommand(game.state.duel!, game.content) });
  assert.equal(game.state.duel!.healingItems.length, 0);
  for (let index = 0; index < 10 && game.state.duel; index++) {
    game.act({ kind: 'duel', command: game.state.duel.activeFighterId === '甲'
      ? { kind: 'defend' } : duelEngine.chooseCommand(game.state.duel, game.content) });
  }
  assert.equal(game.state.result, 'defeated');
  assert.deepEqual(game.state.loot, []);
  assert.deepEqual(game.state.usedItems, [medicine]);
  assert.equal(game.state.healingItems[0]?.count ?? 0, 0);
});

test('倒下者不休息也不再上場，頭目戰後直接通關', () => {
  const game = run();
  game.state.fighters.push({ ...fighter('乙'), health: 50, attack: 999, wait: 100 });
  game.state.fighters[0]!.health = 1;
  game.state.fighters[0]!.wait = 200;
  game.enemy.health = 1;
  game.enemy.attack = 2;
  game.enemy.personalSkillId = '';
  game.act(enter);
  game.act(deeper);
  game.act(enter);
  fight(game);
  const remaining = game.state.fighters[1]!.health;
  assert.ok(remaining > 0 && remaining < 50);
  game.act(deeper);
  game.act(enter);
  assert.deepEqual(game.state.fighters.map(entry => entry.health), [0, remaining + 30]);
  game.act(deeper);
  game.act(enter);
  assert.equal(engine.listCommands(game.state, game.content).length > 0, true);
  assert.equal(engine.listCommands(game.state, game.content).some(entry => entry.kind === 'leave'), false);
  assert.equal(game.state.duel?.fighters.length, 2);
  fight(game);
  assert.equal(game.state.result, 'cleared');
  assert.deepEqual(game.state.loot, [{ ...medicine, count: 3 }]);
});

test('固定種子重播與五百次隨機迷宮都能結束', () => {
  const content = sample();
  Object.assign(content.adventure.settings, { duelMissChance: 0.08, duelCriticalChance: 0.1,
    duelRandomMinimum: 0.9, duelRandomMaximum: 1.1 });
  function play(seed: number) {
    const dungeon = content.adventure.dungeons[seed % content.adventure.dungeons.length]!;
    let state = engine.startRun({ seed, dungeonId: dungeon.id, fighters: [fighter('甲','strike-all')], healingItems: [medicine] }, content);
    let route = seed;
    for (let index = 0; !state.result && index < 500; index++) {
      const rooms = dungeon.floors[state.floorIndex]!.rooms;
      const random = nextRandom(route);
      route = random.nextState;
      const command: DungeonCommand = state.duel ? { kind: 'duel', command: duelEngine.chooseCommand(state.duel, content) }
        : state.phase === 'floor-cleared' ? deeper : { ...enter, roomIndex: Math.floor(random.value * rooms.length) };
      state = engine.applyCommand(state, command, content).state;
      assert.ok((state.duel?.fighters ?? state.fighters).every(entry => entry.health >= 0));
    }
    assert.ok(state.result);
    return state;
  }
  assert.deepEqual(play(7), play(7));
  for (let seed = 0; seed < 500; seed++) play(seed);
});

function fight(game: ReturnType<typeof run>) {
  for (let index = 0; index < 100 && game.state.duel; index++) {
    game.act({ kind: 'duel', command: duelEngine.chooseCommand(game.state.duel, game.content) });
  }
  assert.equal(game.state.duel, null);
}

test('第一戰用完傷藥後下一戰不能再用，戰敗仍累計消耗', () => {
  const game = run();
  const player = game.state.fighters[0]!;
  player.health = 10;
  player.attack = 10;
  game.enemy.health = 30;
  game.enemy.attack = 1;
  game.enemy.personalSkillId = '';
  game.act(enter);
  game.act(deeper);
  game.act(enter);
  fight(game);
  assert.deepEqual(game.state.usedItems, [medicine]);
  assert.deepEqual(game.state.healingItems, []);
  game.act(deeper);
  game.act(enter);
  game.enemy.attack = 1000;
  game.enemy.health = 1000;
  game.act(deeper);
  game.act(enter);
  assert.throws(() => game.act({ kind: 'duel', command: { kind: 'use-item', itemId: medicine.itemId, targetId: '甲' } }));
  fight(game);
  assert.equal(game.state.result, 'defeated');
  assert.ok(game.state.defeatedEnemyIds.length > 0);
  assert.ok(game.state.defeatedEnemyIds.every(id => id === game.enemy.id));
  assert.deepEqual(game.state.usedItems, [medicine]);
  assert.deepEqual(game.state.loot, []);
});

test('委任與手動通關相同，低體力撤退保留寶物', () => {
  const game = run();
  game.content.adventure.dungeons[0]!.floors.splice(1, 2);
  game.state.fighters[0]!.attack = 10000;
  const automatic = engine.runAutomatically(game.state, game.content);
  assert.deepEqual(automatic, engine.runAutomatically(game.state, game.content));
  game.act(enter);
  game.state.fighters[0]!.health = 1;
  const retreat = engine.runAutomatically(game.state, game.content);
  assert.equal(retreat.state.result, 'left');
  assert.deepEqual(retreat.state.loot, [medicine]);
  game.state.fighters[0]!.health = 100;
  game.act(deeper);
  game.act(enter);
  while (game.state.duel) game.act({ kind: 'duel', command: duelEngine.chooseCommand(game.state.duel, game.content) });
  assert.equal(automatic.state.result, 'cleared');
  assert.deepEqual(automatic.state, game.state);
});

test('低於六成體力優先休息，否則優先戰鬥，可從個人戰續跑', () => {
  const game = run();
  const dungeon = game.content.adventure.dungeons[0]!;
  dungeon.floors = [{ rooms: dungeon.floors.flatMap(floor => floor.rooms) }];
  game.state.fighters[0]!.health = 59;
  const rest = engine.runAutomatically(game.state, game.content);
  assert.deepEqual(rest.events[0], { kind: 'room-entered', floorIndex: 0, roomIndex: 2 });
  game.state.fighters[0]!.health = 60;
  const battle = engine.runAutomatically(game.state, game.content);
  assert.deepEqual(battle.events[0], { kind: 'room-entered', floorIndex: 0, roomIndex: 1 });
  game.act({ kind: 'enter-room', roomIndex: 1 });
  assert.deepEqual(engine.runAutomatically(game.state, game.content), { state: battle.state, events: battle.events.slice(2) });
});
