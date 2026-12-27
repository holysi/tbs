import type { Item, ItemCategory } from '../contracts/adventure.ts';
import type { AbilityName, AbilityScores, GameContent } from '../contracts/content.ts';
import type {
  OfficerState,
  StrategyCheck,
  StrategyEngine,
  StrategyState,
} from '../contracts/strategy.ts';
import { formatInteger, resolvePortraitAddress } from './battle-formatters.ts';

export type FamiliarityStageDisplay = {
  value: number;
  maximum: number;
  stageLabel: string;
  nextStageLabel: string | null;
  nextThreshold: number | null;
  remainingToNext: number;
  isMaximum: boolean;
};

export type ItemCategoryDisplay = {
  category: ItemCategory;
  label: string;
  colorClass: string;
};

export type ItemActionPreview = {
  item: Item;
  officerId: string | null;
  differenceLines: string[];
  replacedItemName: string | null;
  requiresPermanentConfirmation: boolean;
  extraNote: string | null;
  check: StrategyCheck;
};

export type PermitStatusDisplay = {
  hasPermit: boolean;
  itemId: string | null;
  itemName: string;
  isEnabled: boolean;
  canTrigger: boolean;
  reasons: string[];
  summaryText: string;
};

export type ShopCurrencyOffer = {
  currency: 'gold' | 'spirit-stone';
  price: number;
  priceText: string;
  canAfford: boolean;
  shortfall: number;
  shortfallText: string | null;
  check: StrategyCheck;
};

export type ShopOfferDisplay = {
  item: Item;
  ownedCount: number;
  goldOffer: ShopCurrencyOffer | null;
  spiritStoneOffer: ShopCurrencyOffer | null;
};

export type GalleryEntryDisplay = {
  pictureId: string;
  isUnlocked: boolean;
  displayName: string;
  description: string;
  imageAddress: string | null;
};

export type ProvinceDiscoverySummary = {
  foundCount: number;
  totalCount: number;
  isExhausted: boolean;
  summaryText: string;
};

const abilityNames: AbilityName[] = ['attack', 'defense', 'intellect', 'speed'];

const abilityDisplayLabels: Record<AbilityName, string> = {
  attack: '攻',
  defense: '防',
  intellect: '知',
  speed: '速',
};

const itemCategoryDisplays: Record<ItemCategory, ItemCategoryDisplay> = {
  special: {
    category: 'special',
    label: '特殊',
    colorClass: 'item-category-special',
  },
  consumable: {
    category: 'consumable',
    label: '消耗',
    colorClass: 'item-category-consumable',
  },
  equipment: {
    category: 'equipment',
    label: '單體裝備',
    colorClass: 'item-category-equipment',
  },
  'army-equipment': {
    category: 'army-equipment',
    label: '全體裝備',
    colorClass: 'item-category-army-equipment',
  },
  permit: {
    category: 'permit',
    label: '作戰許可證',
    colorClass: 'item-category-permit',
  },
};

export function isAdventureAvailable(content: GameContent): boolean {
  return content.adventure !== null;
}

export function formatItemCategory(category: ItemCategory): ItemCategoryDisplay {
  return itemCategoryDisplays[category];
}

export function countSpiritStones(
  state: StrategyState,
  content: GameContent,
): { label: string; count: number } | null {
  if (content.adventure === null) return null;
  const currencyItem = content.adventure.items.find((entry) => entry.effect.kind === 'currency');
  if (currencyItem === undefined) {
    return { label: '靈石', count: 0 };
  }
  const stack = state.inventory.find((entry) => entry.itemId === currencyItem.id);
  return {
    label: currencyItem.name,
    count: stack?.count ?? 0,
  };
}

export function describeFamiliarityStage(
  familiarity: number,
  maximumFamiliarity: number = 100,
): FamiliarityStageDisplay {
  const clampedValue = Math.max(0, Math.min(maximumFamiliarity, familiarity));
  if (clampedValue >= 100 || clampedValue >= maximumFamiliarity) {
    return {
      value: clampedValue,
      maximum: maximumFamiliarity,
      stageLabel: '羈絆',
      nextStageLabel: null,
      nextThreshold: null,
      remainingToNext: 0,
      isMaximum: true,
    };
  }
  if (clampedValue >= 60) {
    const nextThreshold = Math.min(100, maximumFamiliarity);
    return {
      value: clampedValue,
      maximum: maximumFamiliarity,
      stageLabel: '信賴',
      nextStageLabel: '羈絆',
      nextThreshold,
      remainingToNext: Math.max(0, nextThreshold - clampedValue),
      isMaximum: false,
    };
  }
  if (clampedValue >= 25) {
    const nextThreshold = Math.min(60, maximumFamiliarity);
    return {
      value: clampedValue,
      maximum: maximumFamiliarity,
      stageLabel: '相識',
      nextStageLabel: '信賴',
      nextThreshold,
      remainingToNext: Math.max(0, nextThreshold - clampedValue),
      isMaximum: false,
    };
  }
  const nextThreshold = Math.min(25, maximumFamiliarity);
  return {
    value: clampedValue,
    maximum: maximumFamiliarity,
    stageLabel: '尚未相識',
    nextStageLabel: '相識',
    nextThreshold,
    remainingToNext: Math.max(0, nextThreshold - clampedValue),
    isMaximum: false,
  };
}

export function formatAbilityDifferences(
  before: AbilityScores,
  after: AbilityScores,
): string[] {
  const lines: string[] = [];
  for (const ability of abilityNames) {
    const beforeValue = before[ability];
    const afterValue = after[ability];
    if (beforeValue === afterValue) continue;
    const delta = afterValue - beforeValue;
    const signedDelta = delta > 0 ? `+${delta}` : String(delta);
    lines.push(`${abilityDisplayLabels[ability]} ${beforeValue} → ${afterValue}（${signedDelta}）`);
  }
  return lines;
}

export function formatExplorationChancePercentage(chance: number): string {
  const clamped = Math.max(0, Math.min(1, chance));
  return `${Math.round(clamped * 100)}%`;
}

export function summarizeProvinceDiscoveries(
  state: StrategyState,
  provinceId: string,
  content: GameContent,
): ProvinceDiscoverySummary {
  const adventure = content.adventure;
  if (adventure === null) {
    return { foundCount: 0, totalCount: 0, isExhausted: true, summaryText: '' };
  }
  const discoveryList = adventure.discoveries.find((entry) => entry.provinceId === provinceId);
  const totalCount = discoveryList?.discoveries.length ?? 0;
  const progress = state.discoveryProgress.find((entry) => entry.provinceId === provinceId);
  const foundCount = Math.min(totalCount, progress?.foundCount ?? 0);
  const isExhausted = totalCount === 0 || foundCount >= totalCount;
  const summaryText = isExhausted
    ? `此領國發現已全數取得（成功可獲 ${formatInteger(adventure.settings.explorationExhaustedGold)} 金，失敗得 ${formatInteger(adventure.settings.explorationFailureGold)} 金）`
    : `探索進度：已發現 ${foundCount} / ${totalCount} 項（失敗仍可得 ${formatInteger(adventure.settings.explorationFailureGold)} 金）`;
  return { foundCount, totalCount, isExhausted, summaryText };
}

export function listDungeonEligibleOfficers(
  state: StrategyState,
  content: GameContent,
): OfficerState[] {
  const playerFactionId = content.campaign?.scenario.playerFactionId;
  if (playerFactionId === undefined) return [];
  return state.officers.filter(
    (officer) =>
      officer.factionId === playerFactionId &&
      officer.status === 'serving' &&
      !officer.hasActed &&
      officer.availableFromTurn <= state.turn,
  );
}

export function summarizeItemUseForOfficer(
  state: StrategyState,
  item: Item,
  officer: OfficerState | null,
  ability: AbilityName | null,
  content: GameContent,
  strategyEngine: StrategyEngine,
): ItemActionPreview {
  const adventure = content.adventure;
  if (adventure === null) {
    return {
      item,
      officerId: officer?.officerId ?? null,
      differenceLines: [],
      replacedItemName: null,
      requiresPermanentConfirmation: false,
      extraNote: null,
      check: { isAllowed: false, reason: '冒險內容未載入' },
    };
  }

  if (item.effect.kind === 'raise-all-familiarity') {
    const playerFactionId = content.campaign?.scenario.playerFactionId ?? '';
    const maximum = adventure.settings.maximumFamiliarity;
    const amount = item.effect.amount;
    const differenceLines = state.officers
      .filter((entry) => entry.factionId === playerFactionId && entry.status === 'serving')
      .map((entry) => {
        const nextValue = Math.min(maximum, entry.familiarity + amount);
        return `${entry.name} 熟悉度 ${entry.familiarity} → ${nextValue}`;
      });
    const check = strategyEngine.checkCommand(
      state,
      { kind: 'use-item', itemId: item.id, officerId: null, ability: null },
      content,
    );
    return {
      item,
      officerId: null,
      differenceLines,
      replacedItemName: null,
      requiresPermanentConfirmation: false,
      extraNote: null,
      check,
    };
  }

  if (officer === null) {
    return {
      item,
      officerId: null,
      differenceLines: [],
      replacedItemName: null,
      requiresPermanentConfirmation: false,
      extraNote: null,
      check: { isAllowed: false, reason: '請先選擇一名武將' },
    };
  }

  if (item.effect.kind === 'fill-troops') {
    const added = Math.max(0, officer.troopLimit - officer.troops);
    const check = strategyEngine.checkCommand(
      state,
      { kind: 'use-item', itemId: item.id, officerId: officer.officerId, ability: null },
      content,
    );
    return {
      item,
      officerId: officer.officerId,
      differenceLines: [
        `兵力 ${formatInteger(officer.troops)} → ${formatInteger(officer.troopLimit)}（+${formatInteger(added)}）`,
      ],
      replacedItemName: null,
      requiresPermanentConfirmation: false,
      extraNote: null,
      check,
    };
  }

  if (item.effect.kind === 'raise-ability') {
    const check = strategyEngine.checkCommand(
      state,
      { kind: 'use-item', itemId: item.id, officerId: officer.officerId, ability },
      content,
    );
    const differenceLines: string[] = [];
    if (ability !== null) {
      const beforeEffective = strategyEngine.calculateAbilities(officer, content);
      const simulatedOfficer: OfficerState = {
        ...officer,
        abilities: {
          ...officer.abilities,
          [ability]: Math.min(9, officer.abilities[ability] + item.effect.amount),
        },
      };
      const afterEffective = strategyEngine.calculateAbilities(simulatedOfficer, content);
      const effectiveDifferences = formatAbilityDifferences(beforeEffective, afterEffective);
      if (effectiveDifferences.length > 0) {
        differenceLines.push(...effectiveDifferences);
      } else {
        const baseBefore = officer.abilities[ability];
        const baseAfter = Math.min(9, baseBefore + item.effect.amount);
        differenceLines.push(
          `${abilityDisplayLabels[ability]} 基礎 ${baseBefore} → ${baseAfter}（含裝備已達上限 9）`,
        );
      }
    }
    return {
      item,
      officerId: officer.officerId,
      differenceLines,
      replacedItemName: null,
      requiresPermanentConfirmation: false,
      extraNote: `已使用次數：${officer.abilityItemUses} / ${item.effect.usesPerOfficer}`,
      check,
    };
  }

  return {
    item,
    officerId: officer.officerId,
    differenceLines: [],
    replacedItemName: null,
    requiresPermanentConfirmation: false,
    extraNote: item.effect.kind === 'heal-in-duel' ? '此道具只能在迷宮個人戰中使用。' : null,
    check: { isAllowed: false, reason: '此道具無法在戰略畫面直接使用' },
  };
}

export function summarizeEquipmentForOfficer(
  state: StrategyState,
  item: Item,
  officer: OfficerState,
  content: GameContent,
  strategyEngine: StrategyEngine,
): ItemActionPreview {
  const adventure = content.adventure;
  if (adventure === null) {
    return {
      item,
      officerId: officer.officerId,
      differenceLines: [],
      replacedItemName: null,
      requiresPermanentConfirmation: false,
      extraNote: null,
      check: { isAllowed: false, reason: '冒險內容未載入' },
    };
  }

  const check = strategyEngine.checkCommand(
    state,
    { kind: 'equip', itemId: item.id, officerId: officer.officerId },
    content,
  );

  if (item.effect.kind === 'equip-abilities') {
    const beforeAbilities = strategyEngine.calculateAbilities(officer, content);
    const simulatedOfficer: OfficerState = {
      ...officer,
      equipment: {
        ...officer.equipment,
        singleItemId: item.id,
      },
    };
    const afterAbilities = strategyEngine.calculateAbilities(simulatedOfficer, content);
    const differenceLines = formatAbilityDifferences(beforeAbilities, afterAbilities);
    if (differenceLines.length === 0) {
      differenceLines.push('裝備後各項能力無變化（已達上限 9 或與目前相同）');
    }
    const previousItem =
      officer.equipment.singleItemId === null
        ? undefined
        : adventure.items.find((entry) => entry.id === officer.equipment.singleItemId);
    const extraNote = item.effect.isPermanent
      ? '注意：此裝備裝上後不可卸除，也無法以其他裝備替換。'
      : previousItem !== undefined
        ? `將替換「${previousItem.name}」並放回背包。`
        : null;
    return {
      item,
      officerId: officer.officerId,
      differenceLines,
      replacedItemName: previousItem?.name ?? null,
      requiresPermanentConfirmation: item.effect.isPermanent,
      extraNote,
      check,
    };
  }

  const previousSpecial =
    officer.equipment.specialItemId === null
      ? undefined
      : adventure.items.find((entry) => entry.id === officer.equipment.specialItemId);

  if (item.effect.kind === 'army-bonus') {
    const bonusKind = item.effect.bonus;
    const percent = Math.round(item.effect.share * 100);
    const bonusText =
      bonusKind === 'experience' ? `全軍經驗 +${percent}%` : `全軍收入 +${percent}%`;
    const playerFactionId = content.campaign?.scenario.playerFactionId ?? '';
    const sameBonusAlreadyEquipped = state.officers.some((entry) => {
      if (entry.factionId !== playerFactionId || entry.status !== 'serving') return false;
      if (entry.officerId === officer.officerId) return false;
      const equipped = adventure.items.find((candidate) => candidate.id === entry.equipment.specialItemId);
      return equipped?.effect.kind === 'army-bonus' && equipped.effect.bonus === bonusKind;
    });
    const extraNotes: string[] = [];
    if (previousSpecial !== undefined) {
      extraNotes.push(`將替換「${previousSpecial.name}」並放回背包。`);
    }
    if (sameBonusAlreadyEquipped) {
      extraNotes.push('提示：全軍已有其他武將裝備同類全體加成，同種加成僅會計算一次。');
    }
    return {
      item,
      officerId: officer.officerId,
      differenceLines: [bonusText],
      replacedItemName: previousSpecial?.name ?? null,
      requiresPermanentConfirmation: false,
      extraNote: extraNotes.length > 0 ? extraNotes.join(' ') : null,
      check,
    };
  }

  if (item.effect.kind === 'battle-permit') {
    const requiredTroopTypeId = item.effect.troopTypeId;
    const requiredTroopName =
      content.troopTypes.find((entry) => entry.id === requiredTroopTypeId)?.name ??
      requiredTroopTypeId;
    const simulatedOfficer: OfficerState = {
      ...officer,
      equipment: {
        ...officer.equipment,
        specialItemId: item.id,
      },
    };
    const permitStatus = evaluatePermitStatus(state, simulatedOfficer, content, strategyEngine);
    const differenceLines = [`適用兵種：${requiredTroopName}`, permitStatus.summaryText];
    return {
      item,
      officerId: officer.officerId,
      differenceLines,
      replacedItemName: previousSpecial?.name ?? null,
      requiresPermanentConfirmation: false,
      extraNote:
        previousSpecial !== undefined ? `將替換「${previousSpecial.name}」並放回背包。` : null,
      check,
    };
  }

  return {
    item,
    officerId: officer.officerId,
    differenceLines: [],
    replacedItemName: null,
    requiresPermanentConfirmation: false,
    extraNote: null,
    check,
  };
}

export function evaluatePermitStatus(
  state: StrategyState,
  officer: OfficerState,
  content: GameContent,
  strategyEngine: StrategyEngine,
): PermitStatusDisplay {
  const adventure = content.adventure;
  const specialItemId = officer.equipment.specialItemId;
  const permitItem =
    adventure === null || specialItemId === null
      ? undefined
      : adventure.items.find((entry) => entry.id === specialItemId);

  if (adventure === null || permitItem === undefined || permitItem.effect.kind !== 'battle-permit') {
    return {
      hasPermit: false,
      itemId: null,
      itemName: '',
      isEnabled: false,
      canTrigger: false,
      reasons: [],
      summaryText: '未裝備作戰許可證',
    };
  }

  const reasons: string[] = [];
  if (!officer.equipment.isPermitEnabled) {
    reasons.push('目前已停用');
  }
  if (officer.availableFromTurn > state.turn) {
    reasons.push(`武將休養中（第 ${officer.availableFromTurn} 回合恢復）`);
  }
  if (officer.hasActed) {
    reasons.push('本回合已行動');
  }
  const minimumTroops = adventure.settings.permitMinimumTroops;
  if (officer.troops <= minimumTroops) {
    reasons.push(
      `兵力需超過 ${formatInteger(minimumTroops)} 人（目前 ${formatInteger(officer.troops)} 人）`,
    );
  }
  const requiredTroopTypeId = permitItem.effect.troopTypeId;
  if (requiredTroopTypeId !== officer.troopTypeId) {
    const requiredName =
      content.troopTypes.find((entry) => entry.id === requiredTroopTypeId)?.name ??
      requiredTroopTypeId;
    reasons.push(`兵種不相符（需${requiredName}）`);
  }

  const attackableProvinceIds = strategyEngine.listAttackableProvinceIds(state, content);
  const adjacentEnemyFactionIds = new Set<string>();
  for (const provinceId of attackableProvinceIds) {
    const owner = state.provinces.find((entry) => entry.provinceId === provinceId)?.factionId;
    if (owner !== undefined) adjacentEnemyFactionIds.add(owner);
  }
  const hasAdjacentEnemyTarget = [...adjacentEnemyFactionIds].some(
    (factionId) => strategyEngine.listAvailableOfficerIds(state, factionId).length > 0,
  );
  if (!hasAdjacentEnemyTarget) {
    reasons.push('沒有相鄰且有可用守軍的敵方勢力');
  }

  const canTrigger = reasons.length === 0;
  const summaryText = canTrigger
    ? '可於本回合結束時自動觸發（觸發後將標記為已行動）'
    : `目前無法觸發：${reasons.join('；')}`;

  return {
    hasPermit: true,
    itemId: permitItem.id,
    itemName: permitItem.name,
    isEnabled: officer.equipment.isPermitEnabled,
    canTrigger,
    reasons,
    summaryText,
  };
}

export function buildShopOffers(
  state: StrategyState,
  content: GameContent,
  strategyEngine: StrategyEngine,
): ShopOfferDisplay[] {
  const adventure = content.adventure;
  const campaign = content.campaign;
  if (adventure === null || campaign === null) return [];

  const playerFaction = state.factions.find(
    (entry) => entry.factionId === campaign.scenario.playerFactionId,
  );
  const gold = playerFaction?.gold ?? 0;
  const spiritStoneInfo = countSpiritStones(state, content);
  const spiritStones = spiritStoneInfo?.count ?? 0;
  const spiritStoneLabel = spiritStoneInfo?.label ?? '靈石';

  const offers: ShopOfferDisplay[] = [];
  for (const item of adventure.items) {
    if (item.goldPrice === null && item.spiritStonePrice === null) continue;
    const ownedCount = state.inventory.find((entry) => entry.itemId === item.id)?.count ?? 0;

    let goldOffer: ShopCurrencyOffer | null = null;
    if (item.goldPrice !== null) {
      const shortfall = Math.max(0, item.goldPrice - gold);
      const check = strategyEngine.checkCommand(
        state,
        { kind: 'buy-item', itemId: item.id, currency: 'gold' },
        content,
      );
      goldOffer = {
        currency: 'gold',
        price: item.goldPrice,
        priceText: `${formatInteger(item.goldPrice)} 金`,
        canAfford: shortfall === 0,
        shortfall,
        shortfallText: shortfall > 0 ? `金錢不足，還差 ${formatInteger(shortfall)} 金` : null,
        check,
      };
    }

    let spiritStoneOffer: ShopCurrencyOffer | null = null;
    if (item.spiritStonePrice !== null) {
      const shortfall = Math.max(0, item.spiritStonePrice - spiritStones);
      const check = strategyEngine.checkCommand(
        state,
        { kind: 'buy-item', itemId: item.id, currency: 'spirit-stone' },
        content,
      );
      spiritStoneOffer = {
        currency: 'spirit-stone',
        price: item.spiritStonePrice,
        priceText: `${formatInteger(item.spiritStonePrice)} ${spiritStoneLabel}`,
        canAfford: shortfall === 0,
        shortfall,
        shortfallText:
          shortfall > 0
            ? `${spiritStoneLabel}不足，還差 ${formatInteger(shortfall)} 顆${spiritStoneLabel}`
            : null,
        check,
      };
    }

    offers.push({
      item,
      ownedCount,
      goldOffer,
      spiritStoneOffer,
    });
  }
  return offers;
}

export function buildGalleryEntries(
  state: StrategyState,
  content: GameContent,
  contentAddress: string,
): GalleryEntryDisplay[] {
  const adventure = content.adventure;
  if (adventure === null) return [];
  const unlockedSet = new Set(state.unlockedPictureIds);
  return adventure.pictures.map((picture) => {
    const isUnlocked = unlockedSet.has(picture.id);
    if (!isUnlocked) {
      return {
        pictureId: picture.id,
        isUnlocked: false,
        displayName: '尚未解鎖',
        description: '',
        imageAddress: null,
      };
    }
    return {
      pictureId: picture.id,
      isUnlocked: true,
      displayName: picture.name,
      description: picture.description,
      imageAddress: resolvePortraitAddress(contentAddress, picture.image),
    };
  });
}
