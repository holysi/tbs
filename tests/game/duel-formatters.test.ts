import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { DuelEvent } from '../../source/contracts/duel.ts';
import { extractDuelFeedback } from '../../source/game/duel-feedback.ts';
import {
  buildDuelTargetOptions,
  buildDuelTurnOrderDisplay,
  formatDuelEvent,
  formatDungeonEvent,
  formatRoomKindLabel,
  summarizeDuelCommands,
} from '../../source/game/duel-formatters.ts';
import { loadSampleContent } from './support/sample-content.ts';
import { createStrategyEngine } from '../../source/rules/strategy/strategy-engine.ts';
import { battleEngine } from '../../source/rules/battle/battle-engine.ts';
import { createDungeonEngine } from '../../source/rules/dungeon/dungeon-engine.ts';
import { duelEngine } from '../../source/rules/duel/duel-engine.ts';

test('房間種類標示清楚區分戰鬥、寶箱、休息與頭目', () => {
  assert.equal(formatRoomKindLabel('duel'), '戰鬥');
  assert.equal(formatRoomKindLabel('treasure'), '寶箱');
  assert.equal(formatRoomKindLabel('rest'), '休息');
  assert.equal(formatRoomKindLabel('boss'), '頭目');
});

test('格式化全部個人戰事件文字與受擊回饋', () => {
  const content = loadSampleContent();
  const strategyEngine = createStrategyEngine(battleEngine);
  const baseState = strategyEngine.createCampaign(content, 11).state;
  const dungeonState = strategyEngine.applyCommand(
    { ...baseState, knownDungeonIds: ['abandoned-mine'], inventory: [{ itemId: 'healing-salve', count: 1 }] },
    { kind: 'enter-dungeon', dungeonId: 'abandoned-mine', officerIds: ['oda-nobunaga', 'kinoshita-hideyoshi'] },
    content,
  ).state;

  const setup = strategyEngine.createDungeonSetup(dungeonState, content);
  const dungeonEngine = createDungeonEngine(duelEngine);
  const run = dungeonEngine.startRun(setup, content);
  const inDuel = dungeonEngine.applyCommand(run, { kind: 'enter-room', roomIndex: 0 }, content).state;
  const duel = inDuel.duel!;
  const player = duel.fighters.find((entry) => entry.side === 'player')!;
  const enemy = duel.fighters.find((entry) => entry.side === 'enemy')!;

  const events: DuelEvent[] = [
    {
      kind: 'damage',
      sourceId: player.fighterId,
      targetId: enemy.fighterId,
      amount: 32,
      skillName: '三段擊',
      isCritical: true,
      isReduced: false,
    },
    {
      kind: 'damage',
      sourceId: enemy.fighterId,
      targetId: player.fighterId,
      amount: 8,
      skillName: null,
      isCritical: false,
      isReduced: true,
    },
    { kind: 'missed', sourceId: player.fighterId, targetId: enemy.fighterId, skillName: null },
    { kind: 'healed', sourceId: player.fighterId, targetId: player.fighterId, amount: 60, sourceName: '傷藥' },
    { kind: 'defending', fighterId: player.fighterId },
    { kind: 'party-protected', sourceId: player.fighterId, skillName: '桔梗結界' },
    { kind: 'fell', fighterId: enemy.fighterId },
    { kind: 'duel-ended', outcome: 'victory' },
  ];

  const texts = events.map((event) => formatDuelEvent(event, duel.fighters, content));
  assert.match(texts[0] ?? '', /三段擊.*32.*爆擊/);
  assert.match(texts[1] ?? '', /8.*減傷/);
  assert.match(texts[2] ?? '', /落空/);
  assert.match(texts[3] ?? '', /傷藥.*60/);
  assert.match(texts[4] ?? '', /防禦/);
  assert.match(texts[5] ?? '', /桔梗結界/);
  assert.match(texts[6] ?? '', /倒下|退場/);
  assert.match(texts[7] ?? '', /勝利/);

  const feedback = extractDuelFeedback(events, content);
  assert.ok(feedback.some((item) => item.kind === 'critical' && item.text.includes('32')));
  assert.ok(feedback.some((item) => item.kind === 'reduced' && item.text.includes('8')));
  assert.ok(feedback.some((item) => item.kind === 'missed' && item.text === '落空'));
  assert.ok(feedback.some((item) => item.kind === 'healed' && item.text.includes('60')));
});

test('個人戰行動順序顯示 6 次，且目標顯示預估傷害或恢復量', () => {
  const content = loadSampleContent();
  const strategyEngine = createStrategyEngine(battleEngine);
  const baseState = strategyEngine.createCampaign(content, 11).state;
  const dungeonState = strategyEngine.applyCommand(
    { ...baseState, knownDungeonIds: ['abandoned-mine'], inventory: [{ itemId: 'healing-salve', count: 2 }] },
    { kind: 'enter-dungeon', dungeonId: 'abandoned-mine', officerIds: ['oda-nobunaga'] },
    content,
  ).state;

  const setup = strategyEngine.createDungeonSetup(dungeonState, content);
  const dungeonEngine = createDungeonEngine(duelEngine);
  const run = dungeonEngine.startRun(setup, content);
  const entered = dungeonEngine.applyCommand(run, { kind: 'enter-room', roomIndex: 0 }, content);
  const duel = entered.state.duel!;

  const orderIds = duelEngine.previewTurnOrder(duel, 6);
  const orderItems = buildDuelTurnOrderDisplay(orderIds, duel.fighters, duel.activeFighterId);
  assert.equal(orderItems.length, 6);
  assert.equal(orderItems[0]?.isCurrent, true);

  const commands = duelEngine.listCommands(duel, content);
  const summary = summarizeDuelCommands(duel, commands, content, duelEngine);
  assert.equal(summary.canAttack, true);
  assert.equal(summary.skills.length >= 1, true);
  assert.equal(summary.skills[0]?.canUse, true);
  assert.equal(summary.canDefend, true);

  const attackTargets = buildDuelTargetOptions(duel, commands, { mode: 'attack' }, content, duelEngine);
  assert.ok(attackTargets.size >= 1);
  for (const option of attackTargets.values()) {
    assert.match(option.previewText, /預估傷害/);
  }

  const woundedDuel = {
    ...duel,
    fighters: duel.fighters.map((fighter) =>
      fighter.side === 'player' ? { ...fighter, health: Math.floor(fighter.maximumHealth / 2) } : fighter,
    ),
  };
  const woundedCommands = duelEngine.listCommands(woundedDuel, content);
  const itemTargets = buildDuelTargetOptions(
    woundedDuel,
    woundedCommands,
    { mode: 'use-item', itemId: 'healing-salve' },
    content,
    duelEngine,
  );
  assert.equal(itemTargets.size, 1);
  const healOption = [...itemTargets.values()][0]!;
  assert.match(healOption.previewText, /預估恢復.*\+/);

  const roomEventText = formatDungeonEvent(
    { kind: 'party-rested', healShare: 0.3 },
    entered.state,
    content,
  );
  assert.match(roomEventText, /30%/);
});
