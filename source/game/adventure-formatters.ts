import type { AdventureSettings, Item, ItemCategory } from '../contracts/adventure.ts';
import type { AbilityName, AbilityScores, GameContent } from '../contracts/content.ts';
import type {
  OfficerState,
  StrategyCheck,
  StrategyCommand,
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
  settings: Pick<
    AdventureSettings,
    'acquaintanceFamiliarity' | 'trustFamiliarity' | 'bondFamiliarity' | 'maximumFamiliarity'
  >,
): FamiliarityStageDisplay {
  const stages = [
    { label: '尚未相識', threshold: 0 },
    { label: '相識', threshold: settings.acquaintanceFamiliarity },
    { label: '信賴', threshold: settings.trustFamiliarity },
    { label: '羈絆', threshold: settings.bondFamiliarity },
  ];
  const nextStage = stages.find((stage) => familiarity < stage.threshold);
  const currentStage = stages.findLast((stage) => familiarity >= stage.threshold) ?? stages[0]!;
  return {
    value: familiarity,
    maximum: settings.maximumFamiliarity,
    stageLabel: currentStage.label,
    nextStageLabel: nextStage?.label ?? null,
    nextThreshold: nextStage?.threshold ?? null,
    remainingToNext: nextStage === undefined ? 0 : nextStage.threshold - familiarity,
    isMaximum: nextStage === undefined,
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

function previewCommand(
  state: StrategyState,
  command: StrategyCommand,
  content: GameContent,
  strategyEngine: StrategyEngine,
): { check: StrategyCheck; result: StrategyState | null } {
  const check = strategyEngine.checkCommand(state, command, content);
  return {
    check,
    result: check.isAllowed ? strategyEngine.applyCommand(state, command, content).state : null,
  };
}

function findOfficer(state: StrategyState | null, officerId: string): OfficerState | undefined {
  return state?.officers.find((entry) => entry.officerId === officerId);
}

function describeItemUse(
  state: StrategyState,
  result: StrategyState,
  item: Item,
  officer: OfficerState | null,
  ability: AbilityName | null,
  content: GameContent,
  strategyEngine: StrategyEngine,
): string[] {
  if (item.effect.kind === 'raise-all-familiarity') {
    const playerFactionId = content.campaign?.scenario.playerFactionId;
    return state.officers
      .filter((entry) => entry.factionId === playerFactionId && entry.status === 'serving')
      .map((entry) => {
        const after = findOfficer(result, entry.officerId) ?? entry;
        return `${entry.name} 熟悉度 ${entry.familiarity} → ${after.familiarity}`;
      });
  }
  if (officer === null) return [];
  const after = findOfficer(result, officer.officerId) ?? officer;
  if (item.effect.kind === 'fill-troops') {
    return [
      `兵力 ${formatInteger(officer.troops)} → ${formatInteger(after.troops)}（+${formatInteger(after.troops - officer.troops)}）`,
    ];
  }
  if (ability === null) return [];
  const differences = formatAbilityDifferences(
    strategyEngine.calculateAbilities(officer, content),
    strategyEngine.calculateAbilities(after, content),
  );
  if (differences.length > 0) return differences;
  return [
    `${abilityDisplayLabels[ability]} 基礎 ${officer.abilities[ability]} → ${after.abilities[ability]}（含裝備已達上限）`,
  ];
}

export function summarizeItemUseForOfficer(
  state: StrategyState,
  item: Item,
  officer: OfficerState | null,
  ability: AbilityName | null,
  content: GameContent,
  strategyEngine: StrategyEngine,
): ItemActionPreview {
  const { effect } = item;
  const affectsEveryone = effect.kind === 'raise-all-familiarity';
  const { check, result } = previewCommand(
    state,
    {
      kind: 'use-item',
      itemId: item.id,
      officerId: affectsEveryone ? null : (officer?.officerId ?? null),
      ability: effect.kind === 'raise-ability' ? ability : null,
    },
    content,
    strategyEngine,
  );
  let extraNote: string | null = null;
  if (effect.kind === 'heal-in-duel') extraNote = '此道具只能在迷宮個人戰中使用。';
  if (effect.kind === 'raise-ability' && officer !== null) {
    extraNote = `已使用次數：${officer.abilityItemUses} / ${effect.usesPerOfficer}`;
  }
  return {
    item,
    officerId: affectsEveryone ? null : (officer?.officerId ?? null),
    differenceLines:
      result === null ? [] : describeItemUse(state, result, item, officer, ability, content, strategyEngine),
    replacedItemName: null,
    requiresPermanentConfirmation: false,
    extraNote,
    check,
  };
}

function describeEquipment(
  result: StrategyState | null,
  item: Item,
  officer: OfficerState,
  content: GameContent,
  strategyEngine: StrategyEngine,
): string[] {
  const after = findOfficer(result, officer.officerId);
  if (item.effect.kind === 'army-bonus') {
    const label = item.effect.bonus === 'experience' ? '全軍經驗' : '全軍收入';
    return [`${label} +${Math.round(item.effect.share * 100)}%`];
  }
  if (item.effect.kind === 'battle-permit') {
    const { troopTypeId } = item.effect;
    const troopName = content.troopTypes.find((entry) => entry.id === troopTypeId)?.name ?? troopTypeId;
    const lines = [`適用兵種：${troopName}`];
    if (result !== null && after !== undefined) {
      lines.push(evaluatePermitStatus(result, after, content, strategyEngine).summaryText);
    }
    return lines;
  }
  if (after === undefined) return [];
  const differences = formatAbilityDifferences(
    strategyEngine.calculateAbilities(officer, content),
    strategyEngine.calculateAbilities(after, content),
  );
  return differences.length > 0 ? differences : ['裝備後各項能力無變化（已達上限或與目前相同）'];
}

function describeEquipmentNotes(
  state: StrategyState,
  item: Item,
  officer: OfficerState,
  replacedItemName: string | null,
  content: GameContent,
): string | null {
  const { effect } = item;
  if (effect.kind === 'equip-abilities' && effect.isPermanent) {
    return '注意：此裝備裝上後不可卸除，也無法以其他裝備替換。';
  }
  const notes: string[] = [];
  if (replacedItemName !== null) notes.push(`將替換「${replacedItemName}」並放回背包。`);
  if (effect.kind === 'army-bonus') {
    const isAlreadyActive = state.officers.some((entry) => {
      if (entry.factionId !== officer.factionId || entry.status !== 'serving') return false;
      if (entry.officerId === officer.officerId) return false;
      const equipped = content.adventure?.items.find(
        (candidate) => candidate.id === entry.equipment.specialItemId,
      );
      return equipped?.effect.kind === 'army-bonus' && equipped.effect.bonus === effect.bonus;
    });
    if (isAlreadyActive) {
      notes.push('提示：全軍已有其他武將裝備同類全體加成，同種加成僅會計算一次。');
    }
  }
  return notes.length > 0 ? notes.join(' ') : null;
}

export function summarizeEquipmentForOfficer(
  state: StrategyState,
  item: Item,
  officer: OfficerState,
  content: GameContent,
  strategyEngine: StrategyEngine,
): ItemActionPreview {
  const { check, result } = previewCommand(
    state,
    { kind: 'equip', itemId: item.id, officerId: officer.officerId },
    content,
    strategyEngine,
  );
  const previousItemId =
    item.effect.kind === 'equip-abilities'
      ? officer.equipment.singleItemId
      : officer.equipment.specialItemId;
  const replacedItemName =
    content.adventure?.items.find((entry) => entry.id === previousItemId)?.name ?? null;
  return {
    item,
    officerId: officer.officerId,
    differenceLines: describeEquipment(result, item, officer, content, strategyEngine),
    replacedItemName,
    requiresPermanentConfirmation: item.effect.kind === 'equip-abilities' && item.effect.isPermanent,
    extraNote: describeEquipmentNotes(state, item, officer, replacedItemName, content),
    check,
  };
}

export function evaluatePermitStatus(
  state: StrategyState,
  officer: OfficerState,
  content: GameContent,
  strategyEngine: StrategyEngine,
): PermitStatusDisplay {
  const permitItem = content.adventure?.items.find(
    (entry) => entry.id === officer.equipment.specialItemId,
  );
  if (permitItem?.effect.kind !== 'battle-permit') {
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
  const reasons = strategyEngine.listPermitObstacles(state, officer.officerId, content);
  const canTrigger = reasons.length === 0;
  return {
    hasPermit: true,
    itemId: permitItem.id,
    itemName: permitItem.name,
    isEnabled: officer.equipment.isPermitEnabled,
    canTrigger,
    reasons,
    summaryText: canTrigger
      ? '可於本回合結束時自動觸發（觸發後將標記為已行動）'
      : `目前無法觸發：${reasons.join('；')}`,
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
