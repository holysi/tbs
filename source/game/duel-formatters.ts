import type {
  DungeonEvent,
  DungeonRoom,
  DungeonRunState,
  ItemStack,
  PersonalSkill,
} from '../contracts/adventure.ts';
import type { AbilityName, GameContent } from '../contracts/content.ts';
import type {
  DuelCommand,
  DuelEngine,
  DuelEvent,
  DuelFighter,
  DuelState,
} from '../contracts/duel.ts';
import type { StrategyState, StrategyStep } from '../contracts/strategy.ts';
import { formatWording } from '../content/wording.ts';
import {
  formatInteger,
  getSurnameInitial,
  resolvePortraitAddress,
} from './battle-formatters.ts';
import { calculateDefeatExperience } from '../rules/dungeon/enemies.ts';
import { formatAbilityLabel } from './strategy-formatters.ts';

export type DuelFighterSkillDisplay = {
  skillId: string;
  name: string;
  cooldownTurnsLeft: number;
  statusText: string;
};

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
  skills: DuelFighterSkillDisplay[];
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

export type DuelSkillCommandOption = {
  skillId: string;
  name: string;
  description: string;
  kind: PersonalSkill['kind'];
  shortcutNumber: number;
  cooldownTurnsLeft: number;
  canUse: boolean;
  needsTarget: boolean;
  statusText: string;
  estimateText: string | null;
};

export type DuelCommandSummary = {
  canAttack: boolean;
  skills: DuelSkillCommandOption[];
  canDefend: boolean;
  canUseItem: boolean;
  usableHealingItems: DuelHealingItemOption[];
  itemStatusText: string;
};

export type DuelTargetSelection =
  | { mode: 'attack' }
  | { mode: 'skill'; skillId: string }
  | { mode: 'use-item'; itemId: string };

export type DuelTargetOption = {
  targetFighterId: string;
  command: DuelCommand;
  previewText: string;
};

export type DungeonOfficerGrowthSummary = {
  officerId: string;
  officerName: string;
  health: number;
  maximumHealth: number;
  experienceGained: number;
  previousLevel: number;
  nextLevel: number;
  levelsGained: number;
  raisedAbilities: AbilityName[];
  familiarityGained: number;
  unlockedSkillNames: string[];
  isMaximumLevel: boolean;
};

export type DungeonResultSummary = {
  dungeonName: string;
  result: 'cleared' | 'left' | 'defeated';
  isDelegated: boolean;
  headline: string;
  subtitle: string;
  loot: Array<{ itemId: string; name: string; count: number }>;
  usedItems: Array<{ itemId: string; name: string; count: number }>;
  defeatedEnemyCount: number;
  defeatExperience: number;
  isFirstClear: boolean;
  officerGrowths: DungeonOfficerGrowthSummary[];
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

type NamedFighter = Pick<DuelFighter, 'fighterId' | 'name'>;

function findFighterName(fighters: NamedFighter[], fighterId: string): string {
  return fighters.find((entry) => entry.fighterId === fighterId)?.name ?? fighterId;
}

function findItemName(content: GameContent, itemId: string): string {
  return content.adventure?.items.find((entry) => entry.id === itemId)?.name ?? itemId;
}

export function resolveHealingItemName(
  content: GameContent,
  stacks: ItemStack[] = [],
): string {
  const stackIds = [
    ...new Set(stacks.filter((entry) => entry.count > 0).map((entry) => entry.itemId)),
  ];
  if (stackIds.length === 1) {
    return findItemName(content, stackIds[0]!);
  }
  if (stackIds.length > 1) return formatWording(content, 'healing-item-name');
  const healingItems = (content.adventure?.items ?? []).filter(
    (entry) => entry.effect.kind === 'heal-in-duel',
  );
  return healingItems.length === 1 ? healingItems[0]!.name : formatWording(content, 'healing-item-name');
}

export function formatItemStackList(items: ItemStack[], content: GameContent): string {
  if (items.length === 0) return '無';
  return items
    .map((entry) => `${findItemName(content, entry.itemId)} ×${formatInteger(entry.count)}`)
    .join('、');
}

export function formatDuelEvent(
  event: DuelEvent,
  fighters: NamedFighter[],
  content: Pick<GameContent, 'wording'>,
): string {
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
      return formatWording(content, 'duel-party-protected', {
        source: sourceName,
        skill: event.skillName,
      });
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
  duelFighters?: NamedFighter[],
): string {
  const dungeon = content.adventure?.dungeons.find((entry) => entry.id === runState.dungeonId);
  switch (event.kind) {
    case 'room-entered': {
      const room = dungeon?.floors[event.floorIndex]?.rooms[event.roomIndex];
      const roomLabel = room === undefined ? '未知房間' : `${room.name}（${formatRoomKindLabel(room.kind)}）`;
      return `第 ${event.floorIndex + 1} 層：進入「${roomLabel}」。`;
    }
    case 'duel-started': {
      const enemies = event.fighters.filter((entry) => entry.side === 'enemy');
      return `遭遇${enemies.map((entry) => entry.name).join('、')}。`;
    }
    case 'duel': {
      const fighters = duelFighters ?? runState.duel?.fighters ?? [];
      return formatDuelEvent(event.event, fighters, content);
    }
    case 'loot-found':
      return `取得戰利品：${formatItemStackList(event.items, content)}。`;
    case 'party-rested': {
      const percent = Math.round(event.healShare * 100);
      return formatWording(content, 'dungeon-party-rested', { percent: String(percent) });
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

export function formatDungeonLog(
  events: DungeonEvent[],
  runState: DungeonRunState,
  content: GameContent,
): string[] {
  let fighters: NamedFighter[] = [];
  return events.map((event) => {
    if (event.kind === 'duel-started') fighters = event.fighters;
    return formatDungeonEvent(event, runState, content, fighters);
  });
}

export function buildDuelFighterDisplay(
  fighter: DuelFighter,
  activeFighterId: string | null,
  contentAddress: string,
  content: Pick<GameContent, 'wording'>,
): DuelFighterDisplay {
  const healthPercentage =
    fighter.maximumHealth > 0
      ? Math.max(0, Math.min(100, Math.round((fighter.health / fighter.maximumHealth) * 100)))
      : 0;
  const skills: DuelFighterSkillDisplay[] = fighter.skills.map((skill) => {
    const cooldownTurnsLeft =
      fighter.cooldowns.find((entry) => entry.skillId === skill.id)?.turnsLeft ?? 0;
    return {
      skillId: skill.id,
      name: skill.name,
      cooldownTurnsLeft,
      statusText:
        cooldownTurnsLeft > 0
          ? `${skill.name}：冷卻 ${cooldownTurnsLeft} 回合`
          : `${skill.name}：可用`,
    };
  });

  return {
    fighterId: fighter.fighterId,
    side: fighter.side,
    name: fighter.name,
    surnameInitial: getSurnameInitial(fighter.name, content),
    portraitAddress: resolvePortraitAddress(contentAddress, fighter.portrait),
    health: fighter.health,
    maximumHealth: fighter.maximumHealth,
    healthText: `${formatInteger(fighter.health)} / ${formatInteger(fighter.maximumHealth)}`,
    healthPercentage,
    isActive: fighter.fighterId === activeFighterId && fighter.health > 0,
    isFallen: fighter.health <= 0,
    isDefending: fighter.isDefending,
    isProtected: fighter.isProtected,
    skills,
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
  const canDefend = commands.some((command) => command.kind === 'defend');

  const skills: DuelSkillCommandOption[] = (activeFighter?.skills ?? []).map((skill, index) => {
    const cooldownTurnsLeft =
      activeFighter?.cooldowns.find((entry) => entry.skillId === skill.id)?.turnsLeft ?? 0;
    const matchingCommands = commands.filter(
      (command): command is Extract<DuelCommand, { kind: 'skill' }> =>
        command.kind === 'skill' && command.skillId === skill.id,
    );
    const canUse = matchingCommands.length > 0;
    const needsTarget = skill.kind === 'strike-one' || skill.kind === 'heal-one';

    let statusText = '';
    if (cooldownTurnsLeft > 0) {
      statusText = `冷卻中（剩餘 ${cooldownTurnsLeft} 回合）`;
    } else if (!canUse && skill.kind === 'heal-one') {
      statusText = '全隊體力已滿，無需治療';
    } else if (!canUse) {
      statusText = '目前無法使用';
    }

    let estimateText: string | null = null;
    if (canUse && skill.kind === 'strike-all') {
      const estimate = duelEngine.estimateDamage(
        state,
        { kind: 'skill', skillId: skill.id, targetId: null },
        content,
      );
      if (estimate !== null) {
        estimateText = `預估全體各 ${formatInteger(estimate.minimum)}–${formatInteger(estimate.maximum)} 傷害`;
      }
    }

    return {
      skillId: skill.id,
      name: skill.name,
      description: skill.description,
      kind: skill.kind,
      shortcutNumber: index + 1,
      cooldownTurnsLeft,
      canUse,
      needsTarget,
      statusText,
      estimateText,
    };
  });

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
      : formatWording(content, 'duel-no-healing-item', { item: resolveHealingItemName(content) });

  return {
    canAttack,
    skills,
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
    } else if (
      selection.mode === 'skill' &&
      command.kind === 'skill' &&
      command.skillId === selection.skillId &&
      command.targetId !== null
    ) {
      const skill = activeFighter?.skills.find((entry) => entry.id === selection.skillId);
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

export function formatDungeonGrowthText(growth: DungeonOfficerGrowthSummary): string {
  const parts: string[] = [
    `體力 ${formatInteger(growth.health)} / ${formatInteger(growth.maximumHealth)}`,
  ];
  parts.push(
    growth.experienceGained > 0
      ? `經驗 +${formatInteger(growth.experienceGained)}`
      : '未獲得經驗',
  );
  if (growth.levelsGained > 0) {
    const abilityNotes = growth.raisedAbilities.map(
      (ability) => `${formatAbilityLabel(ability)} +1`,
    );
    const abilitySuffix = abilityNotes.length > 0 ? `（${abilityNotes.join('、')}）` : '';
    parts.push(`等級 ${growth.previousLevel} → ${growth.nextLevel}${abilitySuffix}`);
  } else if (growth.isMaximumLevel) {
    parts.push(`等級 ${growth.nextLevel}（已達上限）`);
  }
  if (growth.familiarityGained > 0) {
    parts.push(`熟悉度 +${formatInteger(growth.familiarityGained)}`);
  }
  if (growth.unlockedSkillNames.length > 0) {
    parts.push(`解鎖技能：${growth.unlockedSkillNames.join('、')}`);
  }
  return `${growth.officerName}：${parts.join('｜')}`;
}

export function describeDefeatedEnemies(
  count: number,
  experience: number,
  content: Pick<GameContent, 'wording'>,
): string {
  if (count === 0) return '沒有打敗敵人，未獲得經驗值。';
  return formatWording(content, 'dungeon-defeated-enemies', {
    count: formatInteger(count),
    experience: formatInteger(experience),
  });
}

export function buildDungeonResultSummary(
  runState: DungeonRunState,
  beforeStrategyState: StrategyState,
  content: GameContent,
  finishStep?: StrategyStep | null,
  isDelegated: boolean = false,
): DungeonResultSummary {
  const result = runState.result ?? 'left';
  const maximumLevel = content.campaign?.settings.maximumLevel ?? 10;
  const dungeonName =
    content.adventure?.dungeons.find((entry) => entry.id === runState.dungeonId)?.name ??
    '迷宮';
  const finishEvents = finishStep?.events ?? [];
  const afterState = finishStep?.state ?? beforeStrategyState;

  const finishedEvent = finishEvents.find((event) => event.kind === 'dungeon-finished');
  const isFirstClear =
    finishedEvent?.kind === 'dungeon-finished'
      ? finishedEvent.isFirstClear
      : result === 'cleared' && !beforeStrategyState.clearedDungeonIds.includes(runState.dungeonId);

  const headline =
    result === 'cleared'
      ? '迷宮通關！'
      : result === 'left'
        ? '平安撤離迷宮'
        : '迷宮探索失敗';
  const subtitle =
    result === 'cleared'
      ? isFirstClear
        ? formatWording(content, 'dungeon-first-clear-summary', {})
        : '再次擊敗頭目，帶回本次取得的全部戰利品並獲得經驗值與熟悉度。'
      : result === 'left'
        ? '已安全帶著目前取得的戰利品返回戰略地圖。'
        : formatWording(content, 'dungeon-defeated-summary', {
            item: resolveHealingItemName(content, runState.usedItems),
          });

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

  const officerGrowths: DungeonOfficerGrowthSummary[] = runState.fighters.map((fighter) => {
    const beforeOfficer = beforeStrategyState.officers.find(
      (entry) => entry.officerId === fighter.fighterId,
    );
    const afterOfficer = afterState.officers.find(
      (entry) => entry.officerId === fighter.fighterId,
    );
    const experienceGained = finishEvents
      .filter(
        (event): event is Extract<typeof event, { kind: 'experience-gained' }> =>
          event.kind === 'experience-gained' && event.officerId === fighter.fighterId,
      )
      .reduce((sum, event) => sum + event.amount, 0);
    const levelEvents = finishEvents.filter(
      (event): event is Extract<typeof event, { kind: 'level-gained' }> =>
        event.kind === 'level-gained' && event.officerId === fighter.fighterId,
    );
    const familiarityGained = finishEvents
      .filter(
        (event): event is Extract<typeof event, { kind: 'familiarity-raised' }> =>
          event.kind === 'familiarity-raised' && event.officerId === fighter.fighterId,
      )
      .reduce((sum, event) => sum + event.amount, 0);
    const unlockedSkillNames = finishEvents
      .filter(
        (event): event is Extract<typeof event, { kind: 'skill-unlocked' }> =>
          event.kind === 'skill-unlocked' && event.officerId === fighter.fighterId,
      )
      .map(
        (event) =>
          content.adventure?.personalSkills.find((entry) => entry.id === event.personalSkillId)
            ?.name ?? '未知技能',
      );
    const previousLevel = beforeOfficer?.level ?? 1;
    const nextLevel =
      afterOfficer?.level ??
      (levelEvents.length > 0 ? levelEvents[levelEvents.length - 1]!.level : previousLevel);
    const raisedAbilities = levelEvents
      .map((event) => event.ability)
      .filter((ability): ability is AbilityName => ability !== null);

    return {
      officerId: fighter.fighterId,
      officerName: fighter.name,
      health: fighter.health,
      maximumHealth: fighter.maximumHealth,
      experienceGained,
      previousLevel,
      nextLevel,
      levelsGained: Math.max(0, nextLevel - previousLevel),
      raisedAbilities,
      familiarityGained,
      unlockedSkillNames,
      isMaximumLevel: nextLevel >= maximumLevel,
    };
  });

  return {
    dungeonName,
    result,
    isDelegated,
    headline,
    subtitle,
    loot,
    usedItems,
    defeatedEnemyCount: runState.defeatedEnemyIds.length,
    defeatExperience: calculateDefeatExperience(runState.defeatedEnemyIds, content),
    isFirstClear,
    officerGrowths,
  };
}
