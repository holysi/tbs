import type { AbilityName, GameContent, TroopType } from '../contracts/content.ts';
import type {
  CampaignOutcome,
  OfficerState,
  StrategyCheck,
  StrategyEngine,
  StrategyEvent,
  StrategyState,
} from '../contracts/strategy.ts';
import { formatInteger } from './battle-formatters.ts';

export type TopBarDisplay = {
  turnText: string;
  actionPointsText: string;
  goldText: string;
  powerText: string;
  costText: string;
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
  enemyStrength: number;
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
  check: StrategyCheck;
};

export type PersuasionActionPreview = {
  officerId: string;
  captiveId: string;
  actionPointCost: number;
  goldCost: number;
  initialTroops: number;
  captiveCost: number;
  resultingTotalCost: number;
  factionPower: number;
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

export function formatAbilityLabel(ability: AbilityName): string {
  return abilityLabels[ability];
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

export function buildTopBarDisplay(
  state: StrategyState,
  content: GameContent,
  strategyEngine: StrategyEngine,
): TopBarDisplay {
  const campaign = content.campaign;
  if (campaign === null) {
    return {
      turnText: `第 ${state.turn} 回合`,
      actionPointsText: `行動點 ${state.actionPoints}`,
      goldText: '金錢 0',
      powerText: '國力 0',
      costText: '總 COST 0 / 0',
      incomeText: '預計收入 +0',
      isCostExceeded: false,
      costWarningText: null,
    };
  }

  const { settings, scenario } = campaign;
  const summary = strategyEngine.summarizeFaction(state, scenario.playerFactionId, content);

  return {
    turnText: `第 ${state.turn} / ${settings.finalTurn} 回合`,
    actionPointsText: `行動點 ${state.actionPoints} / ${settings.actionPointsPerTurn}`,
    goldText: `金錢 ${formatInteger(summary.gold)}`,
    powerText: `國力 ${formatInteger(summary.power)}`,
    costText: `總 COST ${formatInteger(summary.totalCost)} / ${formatInteger(summary.power)}`,
    incomeText: `預計收入 +${formatInteger(summary.expectedIncome)}`,
    isCostExceeded: summary.isCostExceeded,
    costWarningText: summary.isCostExceeded ? '總 COST 超過國力，下回合收入減半' : null,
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
        ? `取得回合收入 ${formatInteger(event.gold)} 金（因總 COST 超過國力，收入減半）。`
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
  const enemySummary =
    defenderFactionId === ''
      ? null
      : strategyEngine.summarizeFaction(state, defenderFactionId, content);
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
    enemyStrength: enemySummary?.strength ?? 0,
    check,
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
    resultingTotalCost: (summary?.totalCost ?? 0) + captiveCost,
    factionPower: summary?.power ?? 0,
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
