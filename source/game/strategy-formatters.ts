import type { AbilityName, GameContent, TroopType } from '../contracts/content.ts';
import type {
  CampaignOutcome,
  OfficerState,
  ProvinceIntelligence,
  StrategyCheck,
  StrategyEngine,
  StrategyEvent,
  StrategyState,
} from '../contracts/strategy.ts';
import { countSpiritStones } from './adventure-formatters.ts';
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

export type AttackActionPreview = {
  provinceId: string;
  provinceName: string;
  defenderFactionName: string;
  actionPointCost: number;
  goldCost: number;
  powerGain: number;
  selectedStrength: number;
  enemyStrength: number | null;
  check: StrategyCheck;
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

export type ReplenishPlanItem = {
  officerId: string;
  officerName: string;
  troops: number;
  gold: number;
};

export type ReplenishAllPlan = {
  items: ReplenishPlanItem[];
  totalTroops: number;
  totalGold: number;
  missingTotalTroops: number;
  isPartial: boolean;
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

function findFactionName(content: GameContent, factionId: string): string {
  return content.factions.find((entry) => entry.id === factionId)?.name ?? factionId;
}

function findProvinceName(content: GameContent, provinceId: string): string {
  return content.campaign?.scenario.provinces.find((entry) => entry.id === provinceId)?.name ?? provinceId;
}

function findOfficerName(state: StrategyState, content: GameContent, officerId: string): string {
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

function findTroopType(content: GameContent, troopTypeId: string): TroopType | undefined {
  return content.troopTypes.find((entry) => entry.id === troopTypeId);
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

export function calculateOfficerStrength(officer: OfficerState, content: GameContent): number {
  const troopType = findTroopType(content, officer.troopTypeId);
  if (troopType === undefined || officer.troops <= 0) return 0;
  const bonusPerPoint = content.battleSettings.abilityBonusPerPoint;
  const attackAbility =
    troopType.attackAbility === 'intellect'
      ? officer.abilities.intellect
      : officer.abilities.attack;
  const effectiveAttack = troopType.attack * (1 + attackAbility * bonusPerPoint);
  const effectiveDefense = troopType.defense * (1 + officer.abilities.defense * bonusPerPoint);
  return Math.round(officer.troops * (effectiveAttack + effectiveDefense));
}

export function calculateCombinedStrength(
  officers: OfficerState[],
  officerIds: string[],
  content: GameContent,
): number {
  let total = 0;
  for (const officerId of officerIds) {
    const officer = officers.find((entry) => entry.officerId === officerId);
    if (officer !== undefined) {
      total += calculateOfficerStrength(officer, content);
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
  const extraText = extra > 0 ? `，其他加成 +${formatInteger(extra)}` : '';
  return `（統御 ${leadership}，等級 ${officer.level}${extraText}）`;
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
  return `下回合有 ${points} 點行動。國力 ${nextPower} 時增加為 ${next} 點。`;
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
      powerText: '國力 0',
      costText: '養兵負擔 0／國力 0',
      costTooltipText: '武將越多、越強，負擔越高。超過國力時會減少回合收入。建設和佔領可以提高國力。',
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
    powerText: `國力 ${formatInteger(summary.power)}`,
    costText: `養兵負擔 ${formatInteger(summary.totalCost)}／國力 ${formatInteger(summary.power)}`,
    costTooltipText: `武將越多、越強，負擔越高。超過國力時，每超過 1 點，收入就減少 ${lossPerExcessText}。建設和佔領可以提高國力。`,
    incomeText: `預計收入 +${formatInteger(summary.expectedIncome)}`,
    isCostExceeded: summary.isCostExceeded,
    costWarningText: summary.isCostExceeded
      ? `養兵負擔超過國力 ${formatInteger(summary.excessCost)} 點，收入減少 ${formatSharePercentage(reductionShare)}`
      : null,
  };
}

export function formatOfficerStatusText(officer: OfficerState, currentTurn: number): string {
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
        ? `取得回合收入 ${formatInteger(event.gold)} 金（因養兵負擔超過國力，收入減少）。`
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
      const modeSuffix = event.isAutomatic ? '（自動交戰）' : '';
      return `「${provinceName}」合戰分出勝負，由${winnerName}獲勝${modeSuffix}。`;
    }
    case 'province-taken': {
      const provinceName = findProvinceName(content, event.provinceId);
      const winnerName = findFactionName(content, event.factionId);
      const previousName = findFactionName(content, event.previousFactionId);
      if (event.isUndefended) {
        return `「${provinceName}」無守軍，${winnerName}直接佔領原屬${previousName}的領國。`;
      }
      return `${winnerName}攻陷並佔領${previousName}的「${provinceName}」。`;
    }
    case 'power-increased': {
      const factionName = findFactionName(content, event.factionId);
      if (event.officerId !== null) {
        const officerName = findOfficerName(state, content, event.officerId);
        return `${officerName}完成建設，${factionName}國力 +${formatInteger(event.amount)}。`;
      }
      return `${factionName}進行內政建設，國力 +${formatInteger(event.amount)}。`;
    }
    case 'troops-replenished': {
      const factionName = findFactionName(content, event.factionId);
      if (event.officerId !== null) {
        const officerName = findOfficerName(state, content, event.officerId);
        return `${officerName}補充兵力 ${formatInteger(event.troops)} 人（花費 ${formatInteger(event.gold)} 金）。`;
      }
      return `${factionName}全軍補充兵力 ${formatInteger(event.troops)} 人。`;
    }
    case 'officer-resting': {
      const officerName = findOfficerName(state, content, event.officerId);
      return `${officerName}部隊潰敗，休養至第 ${event.availableFromTurn} 回合恢復。`;
    }
    case 'officer-captured': {
      const officerName = findOfficerName(state, content, event.officerId);
      return `${officerName}成為我方俘虜。`;
    }
    case 'officer-joined': {
      const officerName = findOfficerName(state, content, event.officerId);
      const factionName = findFactionName(content, event.factionId);
      return `${officerName}加入${factionName}麾下。`;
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
      return `${searcherName}在「${provinceName}」尋才成功，登用${poolLabel}「${officerName}」。`;
    }
    case 'talent-not-recruited': {
      const provinceName = findProvinceName(content, event.provinceId);
      const searcherName = findOfficerName(state, content, event.searcherId);
      return `${searcherName}在「${provinceName}」尋才未獲回應，未能登用人才。`;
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
      return `${factionName}失去所有領國，勢力滅亡。`;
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
      const currencyUnit = event.currency === 'gold' ? '金' : '顆靈石';
      return `購入「${itemName}」（花費 ${formatInteger(event.price)} ${currencyUnit}）。`;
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
          ? `迷宮「${dungeonName}」首次通關，參戰武將等級提升！`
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
      const outcomeDisplay = formatCampaignOutcome(event.outcome, state.turn);
      return `戰局結束：${outcomeDisplay.headline}（${outcomeDisplay.reasonText}）。`;
    }
  }
}

export function summarizeAttackAction(
  state: StrategyState,
  provinceId: string,
  officerIds: string[],
  content: GameContent,
  strategyEngine: StrategyEngine,
): AttackActionPreview {
  const provinceName = findProvinceName(content, provinceId);
  const provinceState = state.provinces.find((entry) => entry.provinceId === provinceId);
  const defenderFactionId = provinceState?.factionId ?? '';
  const defenderFactionName = findFactionName(content, defenderFactionId);
  const intelligence = findFactionIntelligence(state, defenderFactionId, content, strategyEngine);
  const selectedStrength = calculateCombinedStrength(state.officers, officerIds, content);
  const check = strategyEngine.checkCommand(
    state,
    { kind: 'attack', provinceId, officerIds },
    content,
  );

  return {
    provinceId,
    provinceName,
    defenderFactionName,
    actionPointCost: 1,
    goldCost: 0,
    powerGain: content.campaign?.settings.powerPerProvince ?? 0,
    selectedStrength,
    enemyStrength: intelligence?.strength ?? null,
    check,
  };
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
  const goldCost =
    clampedTroops > 0 ? strategyEngine.calculateReplenishGold(clampedTroops, content) : 0;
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
    goldCost,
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
    settings === undefined
      ? 0
      : settings.constructionBasePower +
        Math.floor(officer.strategy.construction / settings.constructionAbilityDivisor);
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

export function planReplenishAll(
  state: StrategyState,
  content: GameContent,
  strategyEngine: StrategyEngine,
): ReplenishAllPlan {
  const campaign = content.campaign;
  if (campaign === null) {
    return { items: [], totalTroops: 0, totalGold: 0, missingTotalTroops: 0, isPartial: false };
  }
  const { scenario, settings } = campaign;
  const playerFaction = state.factions.find((entry) => entry.factionId === scenario.playerFactionId);
  let remainingGold = playerFaction?.gold ?? 0;

  const playerOfficers = state.officers.filter(
    (officer) => officer.factionId === scenario.playerFactionId && officer.status === 'serving',
  );

  let missingTotalTroops = 0;
  let totalTroops = 0;
  let totalGold = 0;
  const items: ReplenishPlanItem[] = [];

  for (const officer of playerOfficers) {
    const missing = Math.max(0, officer.troopLimit - officer.troops);
    if (missing <= 0) continue;
    missingTotalTroops += missing;

    const fullCost = strategyEngine.calculateReplenishGold(missing, content);
    if (remainingGold >= fullCost) {
      items.push({
        officerId: officer.officerId,
        officerName: officer.name,
        troops: missing,
        gold: fullCost,
      });
      remainingGold -= fullCost;
      totalTroops += missing;
      totalGold += fullCost;
      continue;
    }

    if (settings.replenishGoldPerPurchase <= 0) {
      items.push({
        officerId: officer.officerId,
        officerName: officer.name,
        troops: missing,
        gold: 0,
      });
      totalTroops += missing;
      continue;
    }

    const affordableBatches = Math.floor(remainingGold / settings.replenishGoldPerPurchase);
    if (affordableBatches <= 0) continue;
    const partialTroops = Math.min(missing, affordableBatches * settings.replenishTroopsPerPurchase);
    if (partialTroops <= 0) continue;
    const partialCost = strategyEngine.calculateReplenishGold(partialTroops, content);
    if (partialCost > remainingGold) continue;

    items.push({
      officerId: officer.officerId,
      officerName: officer.name,
      troops: partialTroops,
      gold: partialCost,
    });
    remainingGold -= partialCost;
    totalTroops += partialTroops;
    totalGold += partialCost;
  }

  return {
    items,
    totalTroops,
    totalGold,
    missingTotalTroops,
    isPartial: totalTroops < missingTotalTroops,
  };
}

export function formatCampaignOutcome(
  outcome: CampaignOutcome,
  turn: number,
): CampaignOutcomeDisplay {
  const isVictory = outcome.result === 'victory';
  const headline = isVictory ? '天下統一' : '戰敗';
  let reasonText = '';
  if (outcome.reason === 'unified') {
    reasonText = '已佔領全部領國，完成統一大業。';
  } else if (outcome.reason === 'no-provinces') {
    reasonText = '已失去所有領國，勢力滅亡。';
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
