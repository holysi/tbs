import type { AbilityName, GameContent } from '../contracts/content.ts';
import type {
  CampaignOutcome,
  OfficerState,
  ProvinceIntelligence,
  StrategyCheck,
  StrategyEngine,
  StrategyEvent,
  StrategyState,
} from '../contracts/strategy.ts';
import { formatWording } from '../content/wording.ts';
import { describeCampaignGoals, findGoals, listCapturedNames } from './campaign-goals.ts';
import { countSpiritStones, resolveCurrencyItemName } from './adventure-formatters.ts';
import { formatInteger } from './battle-formatters.ts';

export type TopBarDisplay = {
  turnText: string;
  actionPointsText: string;
  actionPointsHintText: string;
  goldText: string;
  spiritStoneText: string | null;
  powerText: string;
  costText: string;
  costTooltipText: string;
  incomeText: string;
  isCostExceeded: boolean;
  costWarningText: string | null;
};

export type ScoutActionPreview = {
  actionPointCost: number;
  goldCost: number;
  turns: number;
  remainingActionPoints: number;
  remainingGold: number;
  check: StrategyCheck;
};

export type ReplenishActionPreview = {
  officerId: string;
  troopsToAdd: number;
  goldCost: number;
  reserveTroops: number;
  resultingTroops: number;
  check: StrategyCheck;
};

export type ConstructionActionPreview = {
  officerId: string;
  actionPointCost: number;
  goldCost: number;
  powerGain: number;
  civilExperience: number;
  check: StrategyCheck;
};

export type TrainingActionPreview = {
  officerId: string;
  actionPointCost: number;
  goldCost: number;
  experienceGain: number;
  currentLevel: number;
  maximumLevel: number;
  currentExperience: number;
  experiencePerLevel: number;
  remainingToNextLevel: number;
  isMaximumLevel: boolean;
  check: StrategyCheck;
};

export type PersuasionActionPreview = {
  officerId: string;
  captiveId: string;
  actionPointCost: number;
  goldCost: number;
  initialTroops: number;
  captiveCost: number;
  currentTotalCost: number;
  resultingTotalCost: number;
  factionPower: number;
  currentExpectedIncome: number;
  resultingExpectedIncome: number;
  resultingExcessCost: number;
  resultingIncomeShare: number;
  check: StrategyCheck;
};

export type CampaignOutcomeDisplay = {
  isVictory: boolean;
  headline: string;
  reasonText: string;
  turnSummary: string;
};

const abilityLabels: Record<AbilityName, string> = {
  attack: '攻',
  defense: '防',
  intellect: '知',
  speed: '速',
};

export function findFactionName(content: GameContent, factionId: string): string {
  return content.factions.find((entry) => entry.id === factionId)?.name ?? factionId;
}

export function findProvinceName(content: GameContent, provinceId: string): string {
  return content.campaign?.scenario.provinces.find((entry) => entry.id === provinceId)?.name ?? provinceId;
}

export function findOfficerName(state: StrategyState, content: GameContent, officerId: string): string {
  const fromState = state.officers.find((entry) => entry.officerId === officerId);
  if (fromState !== undefined) return fromState.name;
  const fromCharacter = content.characters.find((entry) => entry.id === officerId);
  if (fromCharacter !== undefined) return fromCharacter.name;
  const fromAnonymous = content.campaign?.scenario.anonymousOfficers.find(
    (entry) => entry.id === officerId,
  );
  if (fromAnonymous !== undefined) return fromAnonymous.name;
  return officerId;
}

function findItemName(content: GameContent, itemId: string): string {
  return content.adventure?.items.find((entry) => entry.id === itemId)?.name ?? itemId;
}

function findDungeonName(content: GameContent, dungeonId: string): string {
  return content.adventure?.dungeons.find((entry) => entry.id === dungeonId)?.name ?? dungeonId;
}

function findPictureName(content: GameContent, pictureId: string): string {
  return content.adventure?.pictures.find((entry) => entry.id === pictureId)?.name ?? pictureId;
}

function findPersonalSkillName(content: GameContent, personalSkillId: string): string {
  return (
    content.adventure?.personalSkills.find((entry) => entry.id === personalSkillId)?.name ??
    personalSkillId
  );
}

export function formatAbilityLabel(ability: AbilityName): string {
  return abilityLabels[ability];
}

export function formatSharePercentage(share: number): string {
  const clamped = Math.max(0, Math.min(1, share));
  const percentage = Math.round(clamped * 1000) / 10;
  return `${percentage}%`;
}

export function calculateCombinedStrength(
  officers: OfficerState[],
  officerIds: string[],
  content: GameContent,
  strategyEngine: StrategyEngine,
): number {
  let total = 0;
  for (const officerId of officerIds) {
    const officer = officers.find((entry) => entry.officerId === officerId);
    if (officer !== undefined) {
      total += strategyEngine.calculateOfficerStrength(officer, content);
    }
  }
  return total;
}

export function findLeadership(content: GameContent, officerId: string): number | null {
  return content.characters.find((entry) => entry.id === officerId)?.leadership ?? null;
}

export function describeTroopLimitSource(
  officer: OfficerState,
  content: GameContent,
  strategyEngine: StrategyEngine,
): string {
  const leadership = findLeadership(content, officer.officerId);
  if (leadership === null) return '';
  const extra =
    officer.troopLimit - strategyEngine.calculateTroopLimit(leadership, officer.level, content);
  if (extra > 0) {
    return formatWording(content, 'strategy-troop-limit-source-extra', {
      leadership: String(leadership),
      level: String(officer.level),
      extra: formatInteger(extra),
    });
  }
  return formatWording(content, 'strategy-troop-limit-source', {
    leadership: String(leadership),
    level: String(officer.level),
  });
}

export function findFactionIntelligence(
  state: StrategyState,
  factionId: string,
  content: GameContent,
  strategyEngine: StrategyEngine,
): ProvinceIntelligence | null {
  for (const province of state.provinces) {
    if (province.factionId !== factionId) continue;
    const intelligence = strategyEngine.inspectProvince(state, province.provinceId, content);
    if (intelligence !== null) return intelligence;
  }
  return null;
}

export function describeActionPointGrowth(
  power: number,
  content: GameContent,
  strategyEngine: StrategyEngine,
): string {
  const { points, nextPower } = strategyEngine.calculateActionPoints(power, content);
  if (nextPower === null) return `下回合有 ${points} 點行動，已達上限。`;
  const next = strategyEngine.calculateActionPoints(nextPower, content).points;
  return formatWording(content, 'strategy-action-points-next', {
    points: String(points),
    power: String(nextPower),
    next: String(next),
  });
}

export function buildTopBarDisplay(
  state: StrategyState,
  content: GameContent,
  strategyEngine: StrategyEngine,
): TopBarDisplay {
  const campaign = content.campaign;
  const spiritStoneInfo = countSpiritStones(state, content);
  const spiritStoneText =
    spiritStoneInfo === null
      ? null
      : `${spiritStoneInfo.label} ${formatInteger(spiritStoneInfo.count)}`;

  if (campaign === null) {
    return {
      turnText: `第 ${state.turn} 回合`,
      actionPointsText: `行動點 ${state.actionPoints}`,
      actionPointsHintText: '',
      goldText: '金錢 0',
      spiritStoneText,
      powerText: formatWording(content, 'strategy-power-metric', { power: '0' }),
      costText: formatWording(content, 'strategy-upkeep-metric', { cost: '0', power: '0' }),
      costTooltipText: formatWording(content, 'strategy-upkeep-tooltip-empty'),
      incomeText: '預計收入 +0',
      isCostExceeded: false,
      costWarningText: null,
    };
  }

  const { settings, scenario } = campaign;
  const summary = strategyEngine.summarizeFaction(state, scenario.playerFactionId, content);
  const lossPerExcessText = formatSharePercentage(settings.incomeLossPerExcessCost);
  const reductionShare = Math.max(0, Math.round((1 - summary.incomeShare) * 10000) / 10000);

  return {
    turnText: `第 ${state.turn} / ${settings.finalTurn} 回合`,
    actionPointsText: `行動點 ${state.actionPoints}`,
    actionPointsHintText: describeActionPointGrowth(summary.power, content, strategyEngine),
    goldText: `金錢 ${formatInteger(summary.gold)}`,
    spiritStoneText,
    powerText: formatWording(content, 'strategy-power-metric', {
      power: formatInteger(summary.power),
    }),
    costText: formatWording(content, 'strategy-upkeep-metric', {
      cost: formatInteger(summary.totalCost),
      power: formatInteger(summary.power),
    }),
    costTooltipText: formatWording(content, 'strategy-upkeep-tooltip', {
      loss: lossPerExcessText,
    }),
    incomeText: `預計收入 +${formatInteger(summary.expectedIncome)}`,
    isCostExceeded: summary.isCostExceeded,
    costWarningText: summary.isCostExceeded
      ? formatWording(content, 'strategy-upkeep-warning', {
          excess: formatInteger(summary.excessCost),
          reduction: formatSharePercentage(reductionShare),
        })
      : null,
  };
}

export function formatOfficerStatusText(
  officer: OfficerState,
  currentTurn: number,
  content: GameContent,
): string {
  if (officer.destinationProvinceId !== '') {
    return `前往${findProvinceName(content, officer.destinationProvinceId)}`;
  }
  if (officer.availableFromTurn > currentTurn) {
    return `第 ${officer.availableFromTurn} 回合恢復`;
  }
  if (officer.hasActed) {
    return '已行動';
  }
  if (officer.troops <= 0) {
    return '兵力為 0（需補兵）';
  }
  return '可行動';
}

export function formatStrategyEvent(
  event: StrategyEvent,
  state: StrategyState,
  content: GameContent,
): string {
  switch (event.kind) {
    case 'turn-started':
      return `進入第 ${event.turn} 回合。`;
    case 'income-received':
      return event.isReduced
        ? formatWording(content, 'strategy-event-income-reduced', {
            gold: formatInteger(event.gold),
          })
        : `取得回合收入 ${formatInteger(event.gold)} 金。`;
    case 'attack-declared': {
      const attackerName = findFactionName(content, event.attackerFactionId);
      const defenderName = findFactionName(content, event.defenderFactionId);
      const provinceName = findProvinceName(content, event.provinceId);
      return `${attackerName}向${defenderName}的「${provinceName}」發動進攻。`;
    }
    case 'battle-resolved': {
      const provinceName = findProvinceName(content, event.provinceId);
      const winnerName = findFactionName(content, event.winnerFactionId);
      return formatWording(
        content,
        event.isAutomatic
          ? 'strategy-event-battle-resolved-auto'
          : 'strategy-event-battle-resolved',
        {
          province: provinceName,
          round: String(event.round),
          winner: winnerName,
        },
      );
    }
    case 'province-held': {
      const provinceName = findProvinceName(content, event.provinceId);
      const attackerName = findFactionName(content, event.attackerFactionId);
      const defenderName = findFactionName(content, event.factionId);
      return event.isWithdrawal
        ? formatWording(content, 'strategy-event-province-held-withdrawal', {
            attacker: attackerName,
            province: provinceName,
            defender: defenderName,
          })
        : `${defenderName}擊退${attackerName}，守住「${provinceName}」。`;
    }
    case 'officers-stationed': {
      const names = event.officerIds.map((id) => findOfficerName(state, content, id)).join('、');
      return `${names}前往「${findProvinceName(content, event.provinceId)}」，下回合抵達。`;
    }
    case 'officer-arrived':
      return `${findOfficerName(state, content, event.officerId)}抵達「${findProvinceName(content, event.provinceId)}」。`;
    case 'officer-retreated': {
      const officerName = findOfficerName(state, content, event.officerId);
      if (event.provinceId === '') {
        return formatWording(content, 'strategy-event-officer-retreated-rear', {
          officer: officerName,
        });
      }
      const remnantText =
        event.troops > 0 ? `，殘兵 ${formatInteger(event.troops)} 人編入預備兵` : '';
      return `${officerName}撤退到「${findProvinceName(content, event.provinceId)}」${remnantText}。`;
    }
    case 'reserves-fled':
      return `「${findProvinceName(content, event.fromProvinceId)}」的預備兵 ${formatInteger(event.troops)} 人逃往「${findProvinceName(content, event.provinceId)}」。`;
    case 'reserves-dismissed':
      return `超過上限的預備兵返鄉 ${formatInteger(event.troops)} 人。`;
    case 'capital-moved':
      return formatWording(content, 'strategy-event-capital-moved', {
        faction: findFactionName(content, event.factionId),
        province: findProvinceName(content, event.provinceId),
      });
    case 'province-taken': {
      const provinceName = findProvinceName(content, event.provinceId);
      const winnerName = findFactionName(content, event.factionId);
      const previousName = findFactionName(content, event.previousFactionId);
      if (event.isUndefended) {
        return formatWording(content, 'strategy-event-province-taken-undefended', {
          province: provinceName,
          winner: winnerName,
          previous: previousName,
        });
      }
      return `${winnerName}攻陷並佔領${previousName}的「${provinceName}」。`;
    }
    case 'power-increased': {
      const factionName = findFactionName(content, event.factionId);
      if (event.officerId !== null) {
        const officerName = findOfficerName(state, content, event.officerId);
        return formatWording(content, 'strategy-event-power-increased-officer', {
          officer: officerName,
          faction: factionName,
          amount: formatInteger(event.amount),
        });
      }
      return formatWording(content, 'strategy-event-power-increased-faction', {
        faction: factionName,
      });
    }
    case 'troops-replenished': {
      const factionName = findFactionName(content, event.factionId);
      const label = event.isEmergency ? '緊急補充兵力' : '補充兵力';
      if (event.officerId !== null) {
        const officerName = findOfficerName(state, content, event.officerId);
        return `${officerName}${label} ${formatInteger(event.troops)} 人（預備兵 ${formatInteger(event.reserveTroops)} 人，花費 ${formatInteger(event.gold)} 金）。`;
      }
      return event.isEmergency
        ? `${factionName}防守部隊緊急補充兵力 ${formatInteger(event.troops)} 人（花費 ${formatInteger(event.gold)} 金）。`
        : `${factionName}全軍補充兵力 ${formatInteger(event.troops)} 人。`;
    }
    case 'officer-resting': {
      const officerName = findOfficerName(state, content, event.officerId);
      return `${officerName}部隊潰敗，休養至第 ${event.availableFromTurn} 回合恢復。`;
    }
    case 'officer-captured': {
      const officerName = findOfficerName(state, content, event.officerId);
      return findGoals(content).protectedOfficerIds.includes(event.officerId)
        ? `${officerName}被敵方俘虜。`
        : `${officerName}成為我方俘虜。`;
    }
    case 'officer-joined': {
      const officerName = findOfficerName(state, content, event.officerId);
      const factionName = findFactionName(content, event.factionId);
      return formatWording(content, 'strategy-event-officer-joined', {
        officer: officerName,
        faction: factionName,
      });
    }
    case 'officer-returned': {
      const officerName = findOfficerName(state, content, event.officerId);
      const factionName = findFactionName(content, event.factionId);
      return `${officerName}返回${factionName}陣營。`;
    }
    case 'talent-recruited': {
      const provinceName = findProvinceName(content, event.provinceId);
      const searcherName = findOfficerName(state, content, event.searcherId);
      const officerName = findOfficerName(state, content, event.officerId);
      const poolLabel = event.isRoaming ? '流動人才' : '固定人才';
      return formatWording(content, 'strategy-event-talent-recruited', {
        searcher: searcherName,
        province: provinceName,
        pool: poolLabel,
        officer: officerName,
      });
    }
    case 'talent-not-recruited': {
      const provinceName = findProvinceName(content, event.provinceId);
      const searcherName = findOfficerName(state, content, event.searcherId);
      return formatWording(content, 'strategy-event-talent-not-recruited', {
        searcher: searcherName,
        province: provinceName,
      });
    }
    case 'province-scouted': {
      const provinceName = findProvinceName(content, event.provinceId);
      return `偵查「${provinceName}」（花費 ${formatInteger(event.gold)} 金），情報有效至第 ${event.untilTurn} 回合。`;
    }
    case 'officer-trained': {
      const officerName = findOfficerName(state, content, event.officerId);
      return `${officerName}完成鍛鍊（花費 ${formatInteger(event.gold)} 金）。`;
    }
    case 'experience-gained': {
      const officerName = findOfficerName(state, content, event.officerId);
      return `${officerName}獲得 ${formatInteger(event.amount)} 點經驗。`;
    }
    case 'level-gained': {
      const officerName = findOfficerName(state, content, event.officerId);
      if (event.ability !== null) {
        return `${officerName}升至第 ${event.level} 級，${formatAbilityLabel(event.ability)} +1、兵力上限提升。`;
      }
      return `${officerName}升至第 ${event.level} 級，兵力上限提升。`;
    }
    case 'faction-defeated': {
      const factionName = findFactionName(content, event.factionId);
      return formatWording(content, 'strategy-event-faction-defeated', { faction: factionName });
    }
    case 'story-started':
      return `觸發事件：「${event.name}」。`;
    case 'dialogue-shown': {
      const firstSpeaker = event.lines[0]?.speakerName ?? '';
      return firstSpeaker !== ''
        ? `展開劇情對話（${firstSpeaker}等人，共 ${event.lines.length} 句）。`
        : `展開劇情旁白（共 ${event.lines.length} 句）。`;
    }
    case 'choice-offered':
      return `劇情選項：${event.prompt}`;
    case 'picture-unlocked':
      return `解鎖獎勵圖片：「${findPictureName(content, event.pictureId)}」。`;
    case 'ability-raised': {
      const officerName = findOfficerName(state, content, event.officerId);
      return `${officerName}的${formatAbilityLabel(event.ability)} +${formatInteger(event.amount)}。`;
    }
    case 'troop-limit-raised': {
      const officerName = findOfficerName(state, content, event.officerId);
      return `${officerName}的兵力上限 +${formatInteger(event.amount)}。`;
    }
    case 'skill-learned': {
      const officerName = findOfficerName(state, content, event.officerId);
      const skillName = findPersonalSkillName(content, event.personalSkillId);
      return `${officerName}習得個人技能「${skillName}」。`;
    }
    case 'skill-unlocked': {
      const officerName = findOfficerName(state, content, event.officerId);
      const skillName = findPersonalSkillName(content, event.personalSkillId);
      return `${officerName}解鎖個人技能「${skillName}」！`;
    }
    case 'exploration-failed': {
      const provinceName = findProvinceName(content, event.provinceId);
      const officerName = findOfficerName(state, content, event.officerId);
      return `${officerName}探索「${provinceName}」未有斬獲，獲得 ${formatInteger(event.gold)} 金。`;
    }
    case 'dungeon-discovered': {
      const provinceName = findProvinceName(content, event.provinceId);
      const dungeonName = findDungeonName(content, event.dungeonId);
      return `在「${provinceName}」發現迷宮「${dungeonName}」！`;
    }
    case 'items-gained': {
      const itemSummary = event.items
        .map((entry) => `${findItemName(content, entry.itemId)} ×${formatInteger(entry.count)}`)
        .join('、');
      return `獲得道具：${itemSummary}。`;
    }
    case 'item-used': {
      const itemName = findItemName(content, event.itemId);
      if (event.officerId !== null) {
        const officerName = findOfficerName(state, content, event.officerId);
        return `對${officerName}使用了「${itemName}」。`;
      }
      return `使用了「${itemName}」。`;
    }
    case 'item-equipped': {
      const officerName = findOfficerName(state, content, event.officerId);
      const itemName = findItemName(content, event.itemId);
      return `${officerName}裝備了「${itemName}」。`;
    }
    case 'item-unequipped': {
      const officerName = findOfficerName(state, content, event.officerId);
      const itemName = findItemName(content, event.itemId);
      return `${officerName}卸除了「${itemName}」。`;
    }
    case 'item-bought': {
      const itemName = findItemName(content, event.itemId);
      if (event.currency === 'gold') {
        return `購入「${itemName}」（花費 ${formatInteger(event.price)} 金）。`;
      }
      return formatWording(content, 'shop-bought-currency', {
        name: itemName,
        price: formatInteger(event.price),
        item: resolveCurrencyItemName(content),
      });
    }
    case 'familiarity-raised': {
      const officerName = findOfficerName(state, content, event.officerId);
      return `${officerName}的熟悉度 +${formatInteger(event.amount)}。`;
    }
    case 'permit-triggered': {
      const officerName = findOfficerName(state, content, event.officerId);
      const targetName = findOfficerName(state, content, event.targetOfficerId);
      return `${officerName}觸發作戰許可證襲擊${targetName}（敵損 ${formatInteger(event.targetTroopsLost)} 人，我損 ${formatInteger(event.ownTroopsLost)} 人）。`;
    }
    case 'dungeon-finished': {
      const dungeonName = findDungeonName(content, event.dungeonId);
      if (event.result === 'cleared') {
        return event.isFirstClear
          ? formatWording(content, 'strategy-event-dungeon-first-clear', { dungeon: dungeonName })
          : `迷宮「${dungeonName}」再次通關。`;
      }
      if (event.result === 'left') {
        return `帶著戰利品離開迷宮「${dungeonName}」。`;
      }
      return `迷宮「${dungeonName}」探索失敗，失去本次戰利品。`;
    }
    case 'gold-gained':
      return `獲得額外資金 ${formatInteger(event.amount)} 金。`;
    case 'campaign-ended': {
      const outcomeDisplay = formatCampaignOutcome(event.outcome, state, content);
      return `戰局結束：${outcomeDisplay.headline}（${outcomeDisplay.reasonText}）。`;
    }
  }
}

export function summarizeScoutAction(
  state: StrategyState,
  provinceId: string,
  content: GameContent,
  strategyEngine: StrategyEngine,
): ScoutActionPreview {
  const campaign = content.campaign!;
  const { settings, scenario } = campaign;
  const faction = state.factions.find((entry) => entry.factionId === scenario.playerFactionId);
  return {
    actionPointCost: 1,
    goldCost: settings.scoutingGold,
    turns: settings.scoutingTurns,
    remainingActionPoints: state.actionPoints,
    remainingGold: faction?.gold ?? 0,
    check: strategyEngine.checkCommand(state, { kind: 'scout', provinceId }, content),
  };
}

export function summarizeReplenishAction(
  state: StrategyState,
  officer: OfficerState,
  troops: number,
  content: GameContent,
  strategyEngine: StrategyEngine,
): ReplenishActionPreview {
  const missing = Math.max(0, officer.troopLimit - officer.troops);
  const clampedTroops = Number.isFinite(troops) ? Math.max(0, Math.min(missing, Math.floor(troops))) : 0;
  const quote =
    clampedTroops > 0
      ? strategyEngine.quoteReplenishment(state, officer.officerId, clampedTroops, content)
      : { gold: 0, reserveTroops: 0 };
  const check: StrategyCheck =
    clampedTroops <= 0
      ? { isAllowed: false, reason: missing === 0 ? '兵力已滿' : '請輸入大於 0 的補兵人數' }
      : strategyEngine.checkCommand(
          state,
          { kind: 'replenish', officerId: officer.officerId, troops: clampedTroops },
          content,
        );

  return {
    officerId: officer.officerId,
    troopsToAdd: clampedTroops,
    goldCost: quote.gold,
    reserveTroops: quote.reserveTroops,
    resultingTroops: officer.troops + clampedTroops,
    check,
  };
}

export function summarizeConstructionAction(
  state: StrategyState,
  officer: OfficerState,
  content: GameContent,
  strategyEngine: StrategyEngine,
): ConstructionActionPreview {
  const settings = content.campaign?.settings;
  const goldCost = settings?.constructionGold ?? 0;
  const powerGain =
    settings === undefined ? 0 : strategyEngine.calculateConstructionPower(officer, content);
  const check = strategyEngine.checkCommand(
    state,
    { kind: 'construct', officerId: officer.officerId },
    content,
  );
  return {
    officerId: officer.officerId,
    actionPointCost: 1,
    goldCost,
    powerGain,
    civilExperience: settings?.civilExperience ?? 0,
    check,
  };
}

export function summarizeTrainingAction(
  state: StrategyState,
  officer: OfficerState,
  content: GameContent,
  strategyEngine: StrategyEngine,
): TrainingActionPreview {
  const settings = content.campaign?.settings;
  const goldCost = settings?.trainingGold ?? 0;
  const experienceGain = settings?.trainingExperience ?? 0;
  const maximumLevel = settings?.maximumLevel ?? 10;
  const experiencePerLevel = settings?.experiencePerLevel ?? 100;
  const isMaximumLevel = officer.level >= maximumLevel;
  const remainingToNextLevel = isMaximumLevel
    ? 0
    : Math.max(0, experiencePerLevel - officer.experience);
  const check = strategyEngine.checkCommand(
    state,
    { kind: 'train', officerId: officer.officerId },
    content,
  );
  return {
    officerId: officer.officerId,
    actionPointCost: 1,
    goldCost,
    experienceGain,
    currentLevel: officer.level,
    maximumLevel,
    currentExperience: officer.experience,
    experiencePerLevel,
    remainingToNextLevel,
    isMaximumLevel,
    check,
  };
}

export function summarizePersuasionAction(
  state: StrategyState,
  persuader: OfficerState,
  captive: OfficerState,
  content: GameContent,
  strategyEngine: StrategyEngine,
): PersuasionActionPreview {
  const campaign = content.campaign;
  const playerFactionId = campaign?.scenario.playerFactionId ?? '';
  const summary =
    campaign === null
      ? null
      : strategyEngine.summarizeFaction(state, playerFactionId, content);
  const simulatedState: StrategyState = {
    ...state,
    officers: state.officers.map((entry) =>
      entry.officerId === captive.officerId
        ? { ...entry, status: 'serving', factionId: playerFactionId }
        : entry,
    ),
  };
  const resultingSummary =
    campaign === null
      ? null
      : strategyEngine.summarizeFaction(simulatedState, playerFactionId, content);
  const goldCost = strategyEngine.calculatePersuasionGold(persuader, content);
  const captiveCost = strategyEngine.calculateOfficerCost(captive, content);
  const initialTroops =
    campaign === null
      ? 0
      : Math.floor(captive.troopLimit * campaign.settings.recruitTroopShare);
  const check = strategyEngine.checkCommand(
    state,
    { kind: 'persuade', officerId: persuader.officerId, captiveId: captive.officerId },
    content,
  );
  return {
    officerId: persuader.officerId,
    captiveId: captive.officerId,
    actionPointCost: 1,
    goldCost,
    initialTroops,
    captiveCost,
    currentTotalCost: summary?.totalCost ?? 0,
    resultingTotalCost: resultingSummary?.totalCost ?? (summary?.totalCost ?? 0) + captiveCost,
    factionPower: resultingSummary?.power ?? summary?.power ?? 0,
    currentExpectedIncome: summary?.expectedIncome ?? 0,
    resultingExpectedIncome: resultingSummary?.expectedIncome ?? summary?.expectedIncome ?? 0,
    resultingExcessCost: resultingSummary?.excessCost ?? 0,
    resultingIncomeShare: resultingSummary?.incomeShare ?? 1,
    check,
  };
}

export function formatCampaignOutcome(
  outcome: CampaignOutcome,
  state: StrategyState,
  content: GameContent,
): CampaignOutcomeDisplay {
  const isVictory = outcome.result === 'victory';
  const { turn } = state;
  const { provinceNames } = describeCampaignGoals(content, state);
  const victoryHeadline =
    outcome.reason === 'goal-reached' ? '達成目標' : formatWording(content, 'outcome-victory-headline');
  const headline = isVictory ? victoryHeadline : '戰敗';
  let reasonText = '';
  if (outcome.reason === 'unified') {
    reasonText = formatWording(content, 'outcome-victory-reason');
  } else if (outcome.reason === 'no-provinces') {
    reasonText = formatWording(content, 'outcome-defeat-no-provinces');
  } else if (outcome.reason === 'goal-reached') {
    reasonText = `已佔領${provinceNames.join('、')}。`;
  } else if (outcome.reason === 'officer-captured') {
    reasonText = `${listCapturedNames(content, state).join('、')}被敵方俘虜。`;
  } else if (provinceNames.length > 0) {
    reasonText = `第 ${turn} 回合結束時仍未達成目標。`;
  } else {
    reasonText = `第 ${turn} 回合結束時仍未完成統一。`;
  }
  return {
    isVictory,
    headline,
    reasonText,
    turnSummary: `歷經 ${turn} 回合`,
  };
}
