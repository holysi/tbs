import type {
  DungeonEvent,
  DungeonRoom,
  DungeonRunState,
  ItemStack,
} from '../contracts/adventure.ts';
import type { GameContent } from '../contracts/content.ts';
import type {
  DuelCommand,
  DuelEngine,
  DuelEvent,
  DuelFighter,
  DuelState,
} from '../contracts/duel.ts';
import type { StrategyState } from '../contracts/strategy.ts';
import {
  formatInteger,
  getSurnameInitial,
  resolvePortraitAddress,
} from './battle-formatters.ts';

export type DuelFighterDisplay = {
  fighterId: string;
  side: 'player' | 'enemy';
  name: string;
  surnameInitial: string;
  portraitAddress: string | null;
  health: number;
  maximumHealth: number;
  healthText: string;
  healthPercentage: number;
  isActive: boolean;
  isFallen: boolean;
  isDefending: boolean;
  isProtected: boolean;
  skillName: string | null;
  skillCooldownText: string;
  cooldownLeft: number;
};

export type DuelTurnOrderItem = {
  fighterId: string;
  side: 'player' | 'enemy';
  sideLabel: string;
  name: string;
  isCurrent: boolean;
};

export type DuelHealingItemOption = {
  itemId: string;
  name: string;
  count: number;
  share: number;
};

export type DuelCommandSummary = {
  canAttack: boolean;
  canSkill: boolean;
  skillNeedsTarget: boolean;
  skillLabel: string;
  skillDescription: string;
  skillStatusText: string;
  skillEstimateText: string | null;
  canDefend: boolean;
  canUseItem: boolean;
  usableHealingItems: DuelHealingItemOption[];
  itemStatusText: string;
};

export type DuelTargetSelection =
  | { mode: 'attack' }
  | { mode: 'skill' }
  | { mode: 'use-item'; itemId: string };

export type DuelTargetOption = {
  targetFighterId: string;
  command: DuelCommand;
  previewText: string;
};

export type DungeonLevelUpPreview = {
  officerId: string;
  officerName: string;
  previousLevel: number;
  nextLevel: number;
  isMaximumLevel: boolean;
};

export type DungeonResultSummary = {
  result: 'cleared' | 'left' | 'defeated';
  headline: string;
  subtitle: string;
  loot: Array<{ itemId: string; name: string; count: number }>;
  usedItems: Array<{ itemId: string; name: string; count: number }>;
  isFirstClear: boolean;
  levelUps: DungeonLevelUpPreview[];
};

const roomKindLabels: Record<DungeonRoom['kind'], string> = {
  duel: '戰鬥',
  treasure: '寶箱',
  rest: '休息',
  boss: '頭目',
};

export function formatRoomKindLabel(kind: DungeonRoom['kind']): string {
  return roomKindLabels[kind];
}

function findFighterName(fighters: DuelFighter[], fighterId: string): string {
  return fighters.find((entry) => entry.fighterId === fighterId)?.name ?? fighterId;
}

function findItemName(content: GameContent, itemId: string): string {
  return content.adventure?.items.find((entry) => entry.id === itemId)?.name ?? itemId;
}

export function formatItemStackList(items: ItemStack[], content: GameContent): string {
  if (items.length === 0) return '無';
  return items
    .map((entry) => `${findItemName(content, entry.itemId)} ×${formatInteger(entry.count)}`)
    .join('、');
}

export function formatDuelEvent(event: DuelEvent, fighters: DuelFighter[]): string {
  switch (event.kind) {
    case 'damage': {
      const sourceName = findFighterName(fighters, event.sourceId);
      const targetName = findFighterName(fighters, event.targetId);
      const notes = [
        ...(event.isCritical ? ['爆擊'] : []),
        ...(event.isReduced ? ['減傷'] : []),
      ];
      const suffix = notes.length > 0 ? `（${notes.join('，')}）` : '';
      if (event.skillName !== null) {
        return `${sourceName} 發動「${event.skillName}」攻擊 ${targetName}，造成 ${formatInteger(event.amount)} 點傷害${suffix}。`;
      }
      return `${sourceName} 攻擊 ${targetName}，造成 ${formatInteger(event.amount)} 點傷害${suffix}。`;
    }
    case 'missed': {
      const sourceName = findFighterName(fighters, event.sourceId);
      const targetName = findFighterName(fighters, event.targetId);
      if (event.skillName !== null) {
        return `${sourceName} 的「${event.skillName}」攻擊 ${targetName}，但是落空了。`;
      }
      return `${sourceName} 攻擊 ${targetName}，但是落空了。`;
    }
    case 'healed': {
      const sourceName = findFighterName(fighters, event.sourceId);
      const targetName = findFighterName(fighters, event.targetId);
      return `${sourceName} 使用「${event.sourceName}」，為 ${targetName} 恢復 ${formatInteger(event.amount)} 點體力。`;
    }
    case 'defending': {
      const fighterName = findFighterName(fighters, event.fighterId);
      return `${fighterName} 採取防禦姿態，下一次受到的傷害減半。`;
    }
    case 'party-protected': {
      const sourceName = findFighterName(fighters, event.sourceId);
      return `${sourceName} 發動「${event.skillName}」，為全隊展開減傷結界。`;
    }
    case 'fell': {
      const fighterName = findFighterName(fighters, event.fighterId);
      return `${fighterName} 體力歸零，退場。`;
    }
    case 'duel-ended': {
      return event.outcome === 'victory' ? '個人戰勝利！' : '個人戰敗北，全隊退場。';
    }
  }
}

export function formatDungeonEvent(
  event: DungeonEvent,
  runState: DungeonRunState,
  content: GameContent,
  duelFighters?: DuelFighter[],
): string {
  const dungeon = content.adventure?.dungeons.find((entry) => entry.id === runState.dungeonId);
  switch (event.kind) {
    case 'room-entered': {
      const room = dungeon?.floors[event.floorIndex]?.rooms[event.roomIndex];
      const roomLabel = room === undefined ? '未知房間' : `${room.name}（${formatRoomKindLabel(room.kind)}）`;
      return `第 ${event.floorIndex + 1} 層：進入「${roomLabel}」。`;
    }
    case 'duel': {
      const fighters = duelFighters ?? runState.duel?.fighters ?? [];
      return formatDuelEvent(event.event, fighters);
    }
    case 'loot-found':
      return `取得戰利品：${formatItemStackList(event.items, content)}。`;
    case 'party-rested': {
      const percent = Math.round(event.healShare * 100);
      return `隊伍休息整頓，存活武將恢復 ${percent}% 最大體力。`;
    }
    case 'floor-cleared':
      return `通過第 ${event.floorIndex + 1} 層。`;
    case 'run-finished': {
      if (event.result === 'cleared') return '成功通關迷宮！';
      if (event.result === 'left') return '決定帶著目前戰利品離開迷宮。';
      return '迷宮探索失敗，失去本次取得的全部戰利品。';
    }
  }
}

export function buildDuelFighterDisplay(
  fighter: DuelFighter,
  activeFighterId: string | null,
  contentAddress: string,
): DuelFighterDisplay {
  const healthPercentage =
    fighter.maximumHealth > 0
      ? Math.max(0, Math.min(100, Math.round((fighter.health / fighter.maximumHealth) * 100)))
      : 0;
  const skillCooldownText =
    fighter.skill === null
      ? '無個人技能'
      : fighter.cooldownLeft > 0
        ? `${fighter.skill.name}：冷卻 ${fighter.cooldownLeft} 次`
        : `${fighter.skill.name}：可使用`;

  return {
    fighterId: fighter.fighterId,
    side: fighter.side,
    name: fighter.name,
    surnameInitial: getSurnameInitial(fighter.name),
    portraitAddress: resolvePortraitAddress(contentAddress, fighter.portrait),
    health: fighter.health,
    maximumHealth: fighter.maximumHealth,
    healthText: `${formatInteger(fighter.health)} / ${formatInteger(fighter.maximumHealth)}`,
    healthPercentage,
    isActive: fighter.fighterId === activeFighterId && fighter.health > 0,
    isFallen: fighter.health <= 0,
    isDefending: fighter.isDefending,
    isProtected: fighter.isProtected,
    skillName: fighter.skill?.name ?? null,
    skillCooldownText,
    cooldownLeft: fighter.cooldownLeft,
  };
}

export function buildDuelTurnOrderDisplay(
  fighterIds: string[],
  fighters: DuelFighter[],
  activeFighterId: string | null,
): DuelTurnOrderItem[] {
  const items: DuelTurnOrderItem[] = [];
  for (let index = 0; index < fighterIds.length; index += 1) {
    const fighterId = fighterIds[index];
    if (fighterId === undefined) continue;
    const fighter = fighters.find((entry) => entry.fighterId === fighterId);
    if (fighter === undefined) continue;
    items.push({
      fighterId: fighter.fighterId,
      side: fighter.side,
      sideLabel: fighter.side === 'player' ? '我方' : '敵方',
      name: fighter.name,
      isCurrent: index === 0 && fighter.fighterId === activeFighterId,
    });
  }
  return items;
}

export function summarizeDuelCommands(
  state: DuelState,
  commands: DuelCommand[],
  content: GameContent,
  duelEngine: DuelEngine,
): DuelCommandSummary {
  const activeFighter = state.fighters.find((entry) => entry.fighterId === state.activeFighterId);
  const canAttack = commands.some((command) => command.kind === 'attack');
  const skillCommands = commands.filter((command) => command.kind === 'skill');
  const canSkill = skillCommands.length > 0;
  const canDefend = commands.some((command) => command.kind === 'defend');

  const skill = activeFighter?.skill ?? null;
  const skillNeedsTarget =
    skill !== null && (skill.kind === 'strike-one' || skill.kind === 'heal-one');
  const skillLabel = skill === null ? '個人技能' : `技能：${skill.name}`;
  const skillDescription = skill?.description ?? '此武將尚未習得個人技能';

  let skillStatusText = '';
  if (skill === null) {
    skillStatusText = '無個人技能';
  } else if (activeFighter !== undefined && activeFighter.cooldownLeft > 0) {
    skillStatusText = `冷卻中（尚需 ${activeFighter.cooldownLeft} 次行動）`;
  } else if (!canSkill && skill.kind === 'heal-one') {
    skillStatusText = '全隊體力已滿，無需治療';
  } else if (!canSkill) {
    skillStatusText = '目前無法使用';
  }

  let skillEstimateText: string | null = null;
  if (canSkill && skill !== null && skill.kind === 'strike-all') {
    const estimate = duelEngine.estimateDamage(state, { kind: 'skill', targetId: null }, content);
    if (estimate !== null) {
      skillEstimateText = `預估全體各 ${formatInteger(estimate.minimum)}–${formatInteger(estimate.maximum)} 傷害`;
    }
  }

  const itemCommandIds = new Set(
    commands
      .filter((command): command is Extract<DuelCommand, { kind: 'use-item' }> => command.kind === 'use-item')
      .map((command) => command.itemId),
  );
  const usableHealingItems: DuelHealingItemOption[] = [];
  for (const stack of state.healingItems) {
    if (stack.count <= 0 || !itemCommandIds.has(stack.itemId)) continue;
    const item = content.adventure?.items.find((entry) => entry.id === stack.itemId);
    if (item === undefined || item.effect.kind !== 'heal-in-duel') continue;
    usableHealingItems.push({
      itemId: item.id,
      name: item.name,
      count: stack.count,
      share: item.effect.share,
    });
  }

  const hasAnyHealingItem = state.healingItems.some((stack) => stack.count > 0);
  const canUseItem = usableHealingItems.length > 0;
  const itemStatusText = canUseItem
    ? usableHealingItems.map((entry) => `${entry.name} ×${entry.count}`).join('、')
    : hasAnyHealingItem
      ? '全隊體力已滿'
      : '沒有剩餘傷藥';

  return {
    canAttack,
    canSkill,
    skillNeedsTarget,
    skillLabel,
    skillDescription,
    skillStatusText,
    skillEstimateText,
    canDefend,
    canUseItem,
    usableHealingItems,
    itemStatusText,
  };
}

export function buildDuelTargetOptions(
  state: DuelState,
  commands: DuelCommand[],
  selection: DuelTargetSelection,
  content: GameContent,
  duelEngine: DuelEngine,
): Map<string, DuelTargetOption> {
  const options = new Map<string, DuelTargetOption>();
  const activeFighter = state.fighters.find((entry) => entry.fighterId === state.activeFighterId);

  for (const command of commands) {
    if (selection.mode === 'attack' && command.kind === 'attack') {
      const estimate = duelEngine.estimateDamage(state, command, content);
      const previewText =
        estimate === null
          ? '攻擊目標'
          : `預估傷害 ${formatInteger(estimate.minimum)}–${formatInteger(estimate.maximum)}`;
      options.set(command.targetId, {
        targetFighterId: command.targetId,
        command,
        previewText,
      });
    } else if (selection.mode === 'skill' && command.kind === 'skill' && command.targetId !== null) {
      const skill = activeFighter?.skill;
      if (skill?.kind === 'heal-one') {
        const target = state.fighters.find((entry) => entry.fighterId === command.targetId);
        const healAmount =
          target === undefined
            ? 0
            : Math.min(target.maximumHealth - target.health, Math.round(target.maximumHealth * skill.power));
        options.set(command.targetId, {
          targetFighterId: command.targetId,
          command,
          previewText: `預估恢復 +${formatInteger(healAmount)} 體力`,
        });
      } else {
        const estimate = duelEngine.estimateDamage(state, command, content);
        const previewText =
          estimate === null
            ? '施展個人技能'
            : `預估傷害 ${formatInteger(estimate.minimum)}–${formatInteger(estimate.maximum)}`;
        options.set(command.targetId, {
          targetFighterId: command.targetId,
          command,
          previewText,
        });
      }
    } else if (
      selection.mode === 'use-item' &&
      command.kind === 'use-item' &&
      command.itemId === selection.itemId
    ) {
      const item = content.adventure?.items.find((entry) => entry.id === command.itemId);
      const share = item?.effect.kind === 'heal-in-duel' ? item.effect.share : 0;
      const target = state.fighters.find((entry) => entry.fighterId === command.targetId);
      const healAmount =
        target === undefined
          ? 0
          : Math.min(target.maximumHealth - target.health, Math.round(target.maximumHealth * share));
      options.set(command.targetId, {
        targetFighterId: command.targetId,
        command,
        previewText: `預估恢復 +${formatInteger(healAmount)} 體力`,
      });
    }
  }

  return options;
}

export function buildDungeonResultSummary(
  runState: DungeonRunState,
  strategyState: StrategyState,
  content: GameContent,
): DungeonResultSummary {
  const result = runState.result ?? 'left';
  const maximumLevel = content.campaign?.settings.maximumLevel ?? 10;
  const isFirstClear =
    result === 'cleared' && !strategyState.clearedDungeonIds.includes(runState.dungeonId);

  const headline =
    result === 'cleared'
      ? '迷宮通關！'
      : result === 'left'
        ? '平安撤離迷宮'
        : '迷宮探索失敗';
  const subtitle =
    result === 'cleared'
      ? isFirstClear
        ? '首次擊敗頭目！參戰武將全部提升 1 級，並帶回所有戰利品。'
        : '再次擊敗頭目，帶回本次取得的全部戰利品。'
      : result === 'left'
        ? '已安全帶著目前取得的戰利品返回戰略地圖。'
        : '全隊體力歸零，失去本次取得的戰利品（已使用的傷藥仍會扣除）。';

  const loot = runState.loot.map((entry) => ({
    itemId: entry.itemId,
    name: findItemName(content, entry.itemId),
    count: entry.count,
  }));
  const usedItems = runState.usedItems.map((entry) => ({
    itemId: entry.itemId,
    name: findItemName(content, entry.itemId),
    count: entry.count,
  }));

  const levelUps: DungeonLevelUpPreview[] = [];
  if (isFirstClear && strategyState.pendingDungeon !== null) {
    for (const officerId of strategyState.pendingDungeon.officerIds) {
      const officer = strategyState.officers.find((entry) => entry.officerId === officerId);
      if (officer === undefined) continue;
      const isMaximumLevel = officer.level >= maximumLevel;
      levelUps.push({
        officerId: officer.officerId,
        officerName: officer.name,
        previousLevel: officer.level,
        nextLevel: isMaximumLevel ? officer.level : officer.level + 1,
        isMaximumLevel,
      });
    }
  }

  return {
    result,
    headline,
    subtitle,
    loot,
    usedItems,
    isFirstClear,
    levelUps,
  };
}
