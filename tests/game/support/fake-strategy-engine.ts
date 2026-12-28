import type {
  DungeonRunSetup,
  DungeonRunState,
  ItemStack,
} from '../../../source/contracts/adventure.ts';
import type { BattlePosition, BattleSetup, BattleSide, BattleState } from '../../../source/contracts/battle.ts';
import type { AbilityScores, GameContent, TroopType } from '../../../source/contracts/content.ts';
import type { DuelFighterSetup } from '../../../source/contracts/duel.ts';
import type {
  ActionPointAllowance,
  DefenderChoice,
  FactionState,
  FactionSummary,
  OfficerPlacement,
  OfficerSkill,
  OfficerState,
  ProvinceIntelligence,
  ProvinceState,
  ScoutedOfficer,
  StrategyCheck,
  StrategyCommand,
  StrategyEngine,
  StrategyEvent,
  StrategyState,
  StrategyStep,
  TalentCount,
} from '../../../source/contracts/strategy.ts';

function requireCampaign(content: GameContent) {
  if (content.campaign === null) {
    throw new Error('缺少戰略內容資料，無法執行戰略規則');
  }
  return content.campaign;
}

function findTroopType(content: GameContent, troopTypeId: string): TroopType | undefined {
  return content.troopTypes.find((entry) => entry.id === troopTypeId);
}

function clampAbility(value: number): number {
  return Math.max(0, Math.min(9, value));
}

function addInventoryItem(inventory: ItemStack[], itemId: string, count: number): void {
  if (count <= 0) return;
  const existing = inventory.find((entry) => entry.itemId === itemId);
  if (existing !== undefined) {
    existing.count += count;
    return;
  }
  inventory.push({ itemId, count });
}

function removeInventoryItem(inventory: ItemStack[], itemId: string, count: number): boolean {
  const existing = inventory.find((entry) => entry.itemId === itemId);
  if (existing === undefined || existing.count < count) return false;
  existing.count -= count;
  if (existing.count === 0) {
    const index = inventory.indexOf(existing);
    if (index >= 0) inventory.splice(index, 1);
  }
  return true;
}

function findCurrencyItemId(content: GameContent): string | null {
  return content.adventure?.items.find((entry) => entry.effect.kind === 'currency')?.id ?? null;
}

function countInventoryItem(inventory: ItemStack[], itemId: string): number {
  return inventory.find((entry) => entry.itemId === itemId)?.count ?? 0;
}

function calculateAbilitiesWithEquipment(officer: OfficerState, content: GameContent): AbilityScores {
  const result: AbilityScores = { ...officer.abilities };
  if (content.adventure === null) return result;
  const equippedIds = [officer.equipment.singleItemId, officer.equipment.specialItemId];
  for (const itemId of equippedIds) {
    if (itemId === null) continue;
    const item = content.adventure.items.find((entry) => entry.id === itemId);
    if (item === undefined || item.effect.kind !== 'equip-abilities') continue;
    if (item.effect.abilities.attack !== undefined) {
      result.attack = clampAbility(result.attack + item.effect.abilities.attack);
    }
    if (item.effect.abilities.defense !== undefined) {
      result.defense = clampAbility(result.defense + item.effect.abilities.defense);
    }
    if (item.effect.abilities.intellect !== undefined) {
      result.intellect = clampAbility(result.intellect + item.effect.abilities.intellect);
    }
    if (item.effect.abilities.speed !== undefined) {
      result.speed = clampAbility(result.speed + item.effect.abilities.speed);
    }
  }
  return result;
}

function calculateOfficerStrength(officer: OfficerState, content: GameContent): number {
  const troopType = findTroopType(content, officer.troopTypeId);
  if (troopType === undefined || officer.troops <= 0) return 0;
  const abilities = calculateAbilitiesWithEquipment(officer, content);
  const bonus = content.battleSettings.abilityBonusPerPoint;
  const attackScore =
    troopType.attackAbility === 'intellect' ? abilities.intellect : abilities.attack;
  const effectiveAttack = troopType.attack * (1 + attackScore * bonus);
  const effectiveDefense = troopType.defense * (1 + abilities.defense * bonus);
  return Math.round(officer.troops * (effectiveAttack + effectiveDefense));
}

function cloneState(state: StrategyState): StrategyState {
  return structuredClone(state);
}

function listAvailableForFaction(state: StrategyState, factionId: string): OfficerState[] {
  return state.officers.filter(
    (officer) =>
      officer.factionId === factionId &&
      officer.status === 'serving' &&
      officer.troops > 0 &&
      officer.availableFromTurn <= state.turn &&
      !officer.hasActed,
  );
}

function listDungeonEligibleForFaction(state: StrategyState, factionId: string): OfficerState[] {
  return state.officers.filter(
    (officer) =>
      officer.factionId === factionId &&
      officer.status === 'serving' &&
      officer.availableFromTurn <= state.turn &&
      !officer.hasActed,
  );
}

function suggestForIds(
  officerIds: string[],
  officers: OfficerState[],
  content: GameContent,
): OfficerPlacement[] {
  const columnsPerRow = content.battleSettings.columnsPerRow;
  const occupied = new Set<string>();
  const placements: OfficerPlacement[] = [];

  for (const officerId of officerIds) {
    const officer = officers.find((entry) => entry.officerId === officerId);
    if (officer === undefined) continue;
    const troopType = findTroopType(content, officer.troopTypeId);
    const preferredRow = troopType?.attackReach === 'front' ? 'front' : 'back';
    const fallbackRow = preferredRow === 'front' ? 'back' : 'front';
    let chosen: BattlePosition | null = null;
    for (const row of [preferredRow, fallbackRow] as const) {
      for (let column = 0; column < columnsPerRow; column += 1) {
        const key = `${row}:${column}`;
        if (!occupied.has(key)) {
          occupied.add(key);
          chosen = { row, column };
          break;
        }
      }
      if (chosen !== null) break;
    }
    if (chosen !== null) {
      placements.push({ officerId, position: chosen });
    }
  }
  return placements;
}

export type FakeStrategyHooks = {
  enemyAttackOnEndTurn?: boolean;
  secondEnemyAttackAfterDefense?: boolean;
  failCommandMessage?: string;
  explorationSucceeds?: boolean;
  talentSearchResult?: 'settled' | 'roaming' | 'fail';
};

export function createFakeStrategyEngine(hooks: FakeStrategyHooks = {}): StrategyEngine {
  let triggeredSecondAttack = false;

  const engine: StrategyEngine = {
    createCampaign(content: GameContent, seed: number): StrategyStep {
      const campaign = requireCampaign(content);
      const { scenario, events: storyEvents } = campaign;
      const factions: FactionState[] = scenario.startingFactions.map((entry) => ({
        factionId: entry.factionId,
        power: entry.power,
        gold: entry.gold,
        isDefeated: false,
      }));
      const provinces: ProvinceState[] = [];
      for (const entry of scenario.startingFactions) {
        for (const provinceId of entry.provinceIds) {
          provinces.push({ provinceId, factionId: entry.factionId });
        }
      }

      const assignedCharacterIds = new Map<string, string>();
      for (const entry of scenario.startingFactions) {
        for (const characterId of entry.characterIds) {
          assignedCharacterIds.set(characterId, entry.factionId);
        }
      }

      const settledProvinceByCharacterId = new Map<string, string>();
      for (const pool of scenario.talentPools.settled) {
        for (const characterId of pool.characterIds) {
          settledProvinceByCharacterId.set(characterId, pool.provinceId);
        }
      }

      const roamingCharacterIds = new Set(scenario.talentPools.roamingCharacterIds);
      const scenarioProvinceIds = scenario.provinces.map((entry) => entry.id);
      let roamingCursor = Math.abs(seed);

      const officers: OfficerState[] = content.characters.map((character) => {
        const ownerFactionId = assignedCharacterIds.get(character.id) ?? '';
        const settledProvinceId = settledProvinceByCharacterId.get(character.id);
        const isRoamingTalent = ownerFactionId === '' && settledProvinceId === undefined && roamingCharacterIds.has(character.id);
        let status: OfficerState['status'] = 'absent';
        let locationProvinceId = '';
        let isRoaming = false;
        if (ownerFactionId !== '') {
          status = 'serving';
        } else if (settledProvinceId !== undefined) {
          status = 'free';
          locationProvinceId = settledProvinceId;
        } else if (isRoamingTalent) {
          status = 'free';
          locationProvinceId =
            scenarioProvinceIds.length > 0
              ? scenarioProvinceIds[roamingCursor % scenarioProvinceIds.length]!
              : '';
          roamingCursor += 1;
          isRoaming = true;
        }
        const startingTroopLimit = engine.calculateTroopLimit(character.leadership, 1, content);
        return {
          officerId: character.id,
          name: character.name,
          isAnonymous: false,
          factionId: ownerFactionId,
          originalFactionId: ownerFactionId,
          status,
          locationProvinceId,
          isRoaming,
          troopTypeId: character.troopTypeId,
          abilities: { ...character.abilities },
          strategy: { ...character.strategy },
          growthAbilities: [...character.growthAbilities],
          level: 1,
          experience: 0,
          troops: startingTroopLimit,
          troopLimit: startingTroopLimit,
          hasActed: false,
          availableFromTurn: 1,
          learnedSkillIds: [],
          familiarity: 0,
          lastInteractionTurn: 0,
          abilityItemUses: 0,
          equipment: {
            singleItemId: null,
            specialItemId: null,
            isPermitEnabled: true,
          },
        };
      });

      for (const anonymous of scenario.anonymousOfficers) {
        officers.push({
          officerId: anonymous.id,
          name: anonymous.name,
          isAnonymous: true,
          factionId: anonymous.factionId,
          originalFactionId: anonymous.factionId,
          status: 'serving',
          locationProvinceId: '',
          isRoaming: false,
          troopTypeId: anonymous.troopTypeId,
          abilities: { ...anonymous.abilities },
          strategy: { exploration: 0, negotiation: 0, construction: 0 },
          growthAbilities: [],
          level: 1,
          experience: 0,
          troops: anonymous.troopLimit,
          troopLimit: anonymous.troopLimit,
          hasActed: false,
          availableFromTurn: 1,
          learnedSkillIds: [],
          familiarity: 0,
          lastInteractionTurn: 0,
          abilityItemUses: 0,
          equipment: {
            singleItemId: null,
            specialItemId: null,
            isPermitEnabled: true,
          },
        });
      }

      const events: StrategyEvent[] = [{ kind: 'turn-started', turn: 1 }];
      const finishedEventIds: string[] = [];
      for (const story of storyEvents) {
        const matchesTurnOne = story.conditions.every(
          (condition) => condition.kind === 'turn-at-least' && condition.turn <= 1,
        );
        if (!matchesTurnOne) continue;
        finishedEventIds.push(story.id);
        events.push({ kind: 'story-started', eventId: story.id, name: story.name });
        for (const result of story.results) {
          if (result.kind === 'show-dialogue') {
            events.push({
              kind: 'dialogue-shown',
              eventId: story.id,
              lines: result.lines.map((line) => ({ ...line })),
              background: result.background,
            });
          }
        }
      }

      const playerStartingPower =
        factions.find((entry) => entry.factionId === scenario.playerFactionId)?.power ?? 0;
      const initialActionPoints = engine.calculateActionPoints(playerStartingPower, content).points;

      return {
        state: {
          scenarioId: scenario.id,
          turn: 1,
          phase: 'player-actions',
          actionPoints: initialActionPoints,
          randomState: seed,
          factions,
          provinces,
          scoutedProvinces: [],
          officers,
          finishedEventIds,
          waitingEnemyFactionIds: [],
          pendingBattle: null,
          pendingDungeon: null,
          inventory: [],
          discoveryProgress: [],
          knownDungeonIds: [],
          clearedDungeonIds: [],
          storyChoices: [],
          unlockedPictureIds: [],
          outcome: null,
        },
        events,
      };
    },

    checkCommand(state: StrategyState, command: StrategyCommand, content: GameContent): StrategyCheck {
      const campaign = requireCampaign(content);
      const { scenario, settings } = campaign;
      if (state.phase === 'finished') {
        return { isAllowed: false, reason: '戰局已經結束' };
      }
      if (hooks.failCommandMessage !== undefined) {
        return { isAllowed: false, reason: hooks.failCommandMessage };
      }

      if (command.kind === 'record-choice') {
        const story = campaign.events.find((entry) => entry.id === command.eventId);
        if (story === undefined) {
          return { isAllowed: false, reason: '找不到對應的事件' };
        }
        if (state.storyChoices.some((entry) => entry.eventId === command.eventId)) {
          return { isAllowed: false, reason: '此事件已記錄過選項' };
        }
        const choiceExists = story.results.some(
          (result) =>
            result.kind === 'offer-choice' &&
            result.choices.some((choice) => choice.id === command.choiceId),
        );
        if (!choiceExists) {
          return { isAllowed: false, reason: '找不到對應的選項' };
        }
        return { isAllowed: true };
      }

      if (command.kind === 'choose-defenders') {
        if (state.phase !== 'choosing-defenders' || state.pendingBattle === null) {
          return { isAllowed: false, reason: '目前不需要選擇防守武將' };
        }
        if (command.officerIds.length > content.battleSettings.maximumUnitsPerSide) {
          return { isAllowed: false, reason: '防守武將超出人數上限' };
        }
        const defenderIds = new Set(
          engine.listDefenderChoices(state, scenario.playerFactionId).map((choice) => choice.officerId),
        );
        for (const officerId of command.officerIds) {
          if (!defenderIds.has(officerId)) {
            return { isAllowed: false, reason: '選取了不可出戰的武將' };
          }
        }
        return { isAllowed: true };
      }

      if (state.phase !== 'player-actions') {
        return { isAllowed: false, reason: '目前不在玩家行動階段' };
      }

      const playerFaction = state.factions.find((entry) => entry.factionId === scenario.playerFactionId);
      if (playerFaction === undefined) {
        return { isAllowed: false, reason: '找不到玩家勢力' };
      }

      if (command.kind === 'end-turn') {
        return { isAllowed: true };
      }

      if (command.kind === 'replenish') {
        const officer = state.officers.find((entry) => entry.officerId === command.officerId);
        if (officer === undefined || officer.factionId !== scenario.playerFactionId || officer.status !== 'serving') {
          return { isAllowed: false, reason: '找不到可補兵的我方武將' };
        }
        const missing = officer.troopLimit - officer.troops;
        if (!Number.isSafeInteger(command.troops) || command.troops <= 0 || command.troops > missing) {
          return { isAllowed: false, reason: '補兵數量超出缺額或不合法' };
        }
        const cost = engine.calculateReplenishGold(command.troops, content);
        if (playerFaction.gold < cost) {
          return { isAllowed: false, reason: '金錢不足，無法補充兵力' };
        }
        return { isAllowed: true };
      }

      if (
        command.kind === 'use-item' ||
        command.kind === 'equip' ||
        command.kind === 'unequip' ||
        command.kind === 'set-permit-enabled' ||
        command.kind === 'buy-item'
      ) {
        if (content.adventure === null) {
          return { isAllowed: false, reason: '冒險內容未載入，無法執行此操作' };
        }
        if (command.kind === 'buy-item') {
          const item = content.adventure.items.find((entry) => entry.id === command.itemId);
          if (item === undefined) return { isAllowed: false, reason: '找不到此道具' };
          if (command.currency === 'gold') {
            if (item.goldPrice === null) return { isAllowed: false, reason: '此道具不可使用金錢購買' };
            if (playerFaction.gold < item.goldPrice) return { isAllowed: false, reason: '金錢不足' };
            return { isAllowed: true };
          }
          if (item.spiritStonePrice === null) {
            return { isAllowed: false, reason: '此道具不可使用靈石兌換' };
          }
          const currencyId = findCurrencyItemId(content);
          const stones = currencyId === null ? 0 : countInventoryItem(state.inventory, currencyId);
          if (stones < item.spiritStonePrice) return { isAllowed: false, reason: '靈石不足' };
          return { isAllowed: true };
        }

        if (command.kind === 'use-item') {
          const item = content.adventure.items.find((entry) => entry.id === command.itemId);
          if (item === undefined) return { isAllowed: false, reason: '找不到此道具' };
          if (countInventoryItem(state.inventory, command.itemId) <= 0) {
            return { isAllowed: false, reason: '背包中沒有此道具' };
          }
          if (item.effect.kind === 'heal-in-duel') {
            return { isAllowed: false, reason: '此道具只能在個人戰中使用' };
          }
          if (item.effect.kind === 'raise-all-familiarity') {
            if (command.officerId !== null) return { isAllowed: false, reason: '此道具不需指定武將' };
            return { isAllowed: true };
          }
          if (item.effect.kind === 'fill-troops') {
            const officer = state.officers.find(
              (entry) =>
                entry.officerId === command.officerId &&
                entry.factionId === scenario.playerFactionId &&
                entry.status === 'serving',
            );
            if (officer === undefined) return { isAllowed: false, reason: '請選擇我方武將' };
            if (officer.troops >= officer.troopLimit) return { isAllowed: false, reason: '兵力已滿' };
            return { isAllowed: true };
          }
          if (item.effect.kind === 'raise-ability') {
            const officer = state.officers.find(
              (entry) =>
                entry.officerId === command.officerId &&
                entry.factionId === scenario.playerFactionId &&
                entry.status === 'serving',
            );
            if (officer === undefined) return { isAllowed: false, reason: '請選擇我方武將' };
            if (command.ability === null) return { isAllowed: false, reason: '請選擇要提升的能力' };
            if (officer.abilityItemUses >= item.effect.usesPerOfficer) {
              return { isAllowed: false, reason: '此武將已達道具強化次數上限' };
            }
            if (officer.abilities[command.ability] >= 9) {
              return { isAllowed: false, reason: '該項能力已達上限 9' };
            }
            return { isAllowed: true };
          }
          return { isAllowed: false, reason: '此道具無法直接使用' };
        }

        if (command.kind === 'equip') {
          const item = content.adventure.items.find((entry) => entry.id === command.itemId);
          if (item === undefined) return { isAllowed: false, reason: '找不到此裝備' };
          if (countInventoryItem(state.inventory, command.itemId) <= 0) {
            return { isAllowed: false, reason: '背包中沒有此裝備' };
          }
          const officer = state.officers.find(
            (entry) =>
              entry.officerId === command.officerId &&
              entry.factionId === scenario.playerFactionId &&
              entry.status === 'serving',
          );
          if (officer === undefined) return { isAllowed: false, reason: '請選擇我方武將' };
          if (item.effect.kind === 'equip-abilities') {
            if (officer.equipment.singleItemId !== null) {
              const current = content.adventure.items.find(
                (entry) => entry.id === officer.equipment.singleItemId,
              );
              if (current?.effect.kind === 'equip-abilities' && current.effect.isPermanent) {
                return { isAllowed: false, reason: '目前已裝備不可卸除的裝備，無法替換' };
              }
            }
            return { isAllowed: true };
          }
          if (item.effect.kind === 'army-bonus') {
            return { isAllowed: true };
          }
          if (item.effect.kind === 'battle-permit') {
            if (item.effect.troopTypeId !== officer.troopTypeId) {
              return { isAllowed: false, reason: '兵種與作戰許可證不相符' };
            }
            return { isAllowed: true };
          }
          return { isAllowed: false, reason: '此道具不可裝備' };
        }

        if (command.kind === 'unequip') {
          const officer = state.officers.find(
            (entry) =>
              entry.officerId === command.officerId &&
              entry.factionId === scenario.playerFactionId &&
              entry.status === 'serving',
          );
          if (officer === undefined) return { isAllowed: false, reason: '找不到我方武將' };
          const equippedId =
            command.slot === 'single'
              ? officer.equipment.singleItemId
              : officer.equipment.specialItemId;
          if (equippedId === null) return { isAllowed: false, reason: '該欄位目前沒有裝備' };
          const equippedItem = content.adventure.items.find((entry) => entry.id === equippedId);
          if (equippedItem?.effect.kind === 'equip-abilities' && equippedItem.effect.isPermanent) {
            return { isAllowed: false, reason: '此裝備不可卸除' };
          }
          return { isAllowed: true };
        }

        const officer = state.officers.find(
          (entry) =>
            entry.officerId === command.officerId &&
            entry.factionId === scenario.playerFactionId &&
            entry.status === 'serving',
        );
        if (officer === undefined) return { isAllowed: false, reason: '找不到我方武將' };
        const specialItem = content.adventure.items.find(
          (entry) => entry.id === officer.equipment.specialItemId,
        );
        if (specialItem?.effect.kind !== 'battle-permit') {
          return { isAllowed: false, reason: '此武將未裝備作戰許可證' };
        }
        return { isAllowed: true };
      }

      if (command.kind === 'scout') {
        const province = state.provinces.find((entry) => entry.provinceId === command.provinceId);
        if (province === undefined) {
          return { isAllowed: false, reason: '找不到指定的領國。' };
        }
        if (province.factionId === scenario.playerFactionId) {
          return { isAllowed: false, reason: '無法偵查我方領國。' };
        }
        const activeIntel = state.scoutedProvinces.find(
          (entry) => entry.provinceId === command.provinceId && entry.untilTurn >= state.turn,
        );
        if (activeIntel !== undefined) {
          return {
            isAllowed: false,
            reason: `此領國的情報仍然有效（至第 ${activeIntel.untilTurn} 回合結束）。`,
          };
        }
        if (state.actionPoints <= 0) {
          return { isAllowed: false, reason: '剩餘行動點數不足。' };
        }
        if (playerFaction.gold < settings.scoutingGold) {
          return { isAllowed: false, reason: '金錢不足，無法進行偵查。' };
        }
        return { isAllowed: true };
      }

      if (state.actionPoints <= 0) {
        return { isAllowed: false, reason: '剩餘行動點數不足' };
      }

      if (command.kind === 'explore') {
        if (content.adventure === null) {
          return { isAllowed: false, reason: '冒險內容未載入，無法探索' };
        }
        const province = state.provinces.find((entry) => entry.provinceId === command.provinceId);
        if (province === undefined || province.factionId !== scenario.playerFactionId) {
          return { isAllowed: false, reason: '只能探索我方領國' };
        }
        const available = engine.listAvailableOfficerIds(state, scenario.playerFactionId);
        if (!available.includes(command.officerId)) {
          return { isAllowed: false, reason: '此武將目前無法探索' };
        }
        return { isAllowed: true };
      }

      if (command.kind === 'search-talent') {
        const province = state.provinces.find((entry) => entry.provinceId === command.provinceId);
        if (province === undefined || province.factionId !== scenario.playerFactionId) {
          return { isAllowed: false, reason: '只能在我方領國尋才' };
        }
        const available = engine.listAvailableOfficerIds(state, scenario.playerFactionId);
        if (!available.includes(command.officerId)) {
          return { isAllowed: false, reason: '此武將目前無法尋才' };
        }
        const talents = engine.countTalents(state, command.provinceId);
        if (talents.settled + talents.roaming <= 0) {
          return { isAllowed: false, reason: '這裡目前沒有在野人才。' };
        }
        return { isAllowed: true };
      }

      if (command.kind === 'enter-dungeon') {
        if (content.adventure === null) {
          return { isAllowed: false, reason: '冒險內容未載入，無法進入迷宮' };
        }
        const dungeon = content.adventure.dungeons.find((entry) => entry.id === command.dungeonId);
        if (dungeon === undefined || !state.knownDungeonIds.includes(dungeon.id)) {
          return { isAllowed: false, reason: '尚未發現此迷宮' };
        }
        const province = state.provinces.find((entry) => entry.provinceId === dungeon.provinceId);
        if (province === undefined || province.factionId !== scenario.playerFactionId) {
          return { isAllowed: false, reason: '迷宮所在領國目前不屬我方' };
        }
        if (command.officerIds.length === 0 || command.officerIds.length > 3) {
          return { isAllowed: false, reason: '進入迷宮需指派 1 到 3 名武將' };
        }
        const eligibleIds = new Set(
          listDungeonEligibleForFaction(state, scenario.playerFactionId).map(
            (entry) => entry.officerId,
          ),
        );
        const seen = new Set<string>();
        for (const officerId of command.officerIds) {
          if (seen.has(officerId) || !eligibleIds.has(officerId)) {
            return { isAllowed: false, reason: '包含不可進入迷宮或重複的武將' };
          }
          seen.add(officerId);
        }
        return { isAllowed: true };
      }

      if (command.kind === 'interact') {
        if (content.adventure === null) {
          return { isAllowed: false, reason: '冒險內容未載入，無法互動' };
        }
        const officer = state.officers.find(
          (entry) =>
            entry.officerId === command.officerId &&
            entry.factionId === scenario.playerFactionId &&
            entry.status === 'serving',
        );
        if (officer === undefined) return { isAllowed: false, reason: '找不到可互動的我方武將' };
        if (officer.lastInteractionTurn === state.turn) {
          return { isAllowed: false, reason: '本回合已與此武將互動過' };
        }
        if (officer.familiarity >= content.adventure.settings.maximumFamiliarity) {
          return { isAllowed: false, reason: '熟悉度已達上限' };
        }
        return { isAllowed: true };
      }

      if (command.kind === 'attack') {
        const attackable = engine.listAttackableProvinceIds(state, content);
        if (!attackable.includes(command.provinceId)) {
          return { isAllowed: false, reason: '目標領國無法進攻' };
        }
        if (command.officerIds.length === 0 || command.officerIds.length > content.battleSettings.maximumUnitsPerSide) {
          return { isAllowed: false, reason: '進攻需指派 1 到 4 名武將' };
        }
        const available = new Set(engine.listAvailableOfficerIds(state, scenario.playerFactionId));
        const seen = new Set<string>();
        for (const officerId of command.officerIds) {
          if (seen.has(officerId) || !available.has(officerId)) {
            return { isAllowed: false, reason: '包含不可出戰或重複的武將' };
          }
          seen.add(officerId);
        }
        return { isAllowed: true };
      }

      if (command.kind === 'construct') {
        const available = engine.listAvailableOfficerIds(state, scenario.playerFactionId);
        if (!available.includes(command.officerId)) {
          return { isAllowed: false, reason: '此武將本回合無法執行建設' };
        }
        if (playerFaction.gold < settings.constructionGold) {
          return { isAllowed: false, reason: '金錢不足，無法進行建設' };
        }
        return { isAllowed: true };
      }

      if (command.kind === 'train') {
        const officer = state.officers.find((entry) => entry.officerId === command.officerId);
        const available = engine.listAvailableOfficerIds(state, scenario.playerFactionId);
        if (officer === undefined || !available.includes(command.officerId)) {
          return { isAllowed: false, reason: '此武將本回合無法執行鍛鍊。' };
        }
        if (officer.level >= settings.maximumLevel) {
          return { isAllowed: false, reason: '武將已達等級上限。' };
        }
        if (playerFaction.gold < settings.trainingGold) {
          return { isAllowed: false, reason: '金錢不足，無法進行鍛鍊。' };
        }
        return { isAllowed: true };
      }

      if (command.kind === 'persuade') {
        const available = engine.listAvailableOfficerIds(state, scenario.playerFactionId);
        const persuader = state.officers.find((entry) => entry.officerId === command.officerId);
        const captive = state.officers.find((entry) => entry.officerId === command.captiveId);
        if (persuader === undefined || !available.includes(command.officerId)) {
          return { isAllowed: false, reason: '指派的勸誘武將目前無法行動' };
        }
        if (captive === undefined || captive.status !== 'captive' || captive.factionId !== scenario.playerFactionId) {
          return { isAllowed: false, reason: '目標不是我方俘虜' };
        }
        const goldNeeded = engine.calculatePersuasionGold(persuader, content);
        if (playerFaction.gold < goldNeeded) {
          return { isAllowed: false, reason: '金錢不足，無法勸誘此俘虜' };
        }
        return { isAllowed: true };
      }

      return { isAllowed: false, reason: '不支援的指令' };
    },

    applyCommand(state: StrategyState, command: StrategyCommand, content: GameContent): StrategyStep {
      const check = engine.checkCommand(state, command, content);
      if (!check.isAllowed) {
        throw new Error(check.reason);
      }

      const campaign = requireCampaign(content);
      const { scenario, settings } = campaign;
      const next = cloneState(state);
      const playerFaction = next.factions.find((entry) => entry.factionId === scenario.playerFactionId)!;
      const events: StrategyEvent[] = [];

      if (command.kind === 'record-choice') {
        next.storyChoices.push({ eventId: command.eventId, choiceId: command.choiceId });
        return { state: next, events };
      }

      if (command.kind === 'scout') {
        next.actionPoints -= 1;
        playerFaction.gold -= settings.scoutingGold;
        const untilTurn = next.turn + settings.scoutingTurns - 1;
        next.scoutedProvinces = [
          ...next.scoutedProvinces.filter((entry) => entry.provinceId !== command.provinceId),
          { provinceId: command.provinceId, untilTurn },
        ];
        events.push({
          kind: 'province-scouted',
          provinceId: command.provinceId,
          untilTurn,
          gold: settings.scoutingGold,
        });
        return { state: next, events };
      }

      if (command.kind === 'explore') {
        const adventure = content.adventure!;
        const officer = next.officers.find((entry) => entry.officerId === command.officerId)!;
        next.actionPoints -= 1;
        officer.hasActed = true;
        const succeeded = hooks.explorationSucceeds !== false;
        if (!succeeded) {
          playerFaction.gold += adventure.settings.explorationFailureGold;
          events.push({
            kind: 'exploration-failed',
            provinceId: command.provinceId,
            officerId: officer.officerId,
            gold: adventure.settings.explorationFailureGold,
          });
          grantExperience(next, officer, settings.civilExperience, content, events);
          return { state: next, events };
        }
        const provinceList = adventure.discoveries.find(
          (entry) => entry.provinceId === command.provinceId,
        );
        let progress = next.discoveryProgress.find((entry) => entry.provinceId === command.provinceId);
        if (progress === undefined) {
          progress = { provinceId: command.provinceId, foundCount: 0 };
          next.discoveryProgress.push(progress);
        }
        const discovery = provinceList?.discoveries[progress.foundCount];
        if (discovery === undefined) {
          playerFaction.gold += adventure.settings.explorationExhaustedGold;
          events.push({ kind: 'gold-gained', amount: adventure.settings.explorationExhaustedGold });
          grantExperience(next, officer, settings.civilExperience, content, events);
          return { state: next, events };
        }
        progress.foundCount += 1;
        if (discovery.kind === 'dungeon') {
          if (!next.knownDungeonIds.includes(discovery.dungeonId)) {
            next.knownDungeonIds.push(discovery.dungeonId);
          }
          events.push({
            kind: 'dungeon-discovered',
            provinceId: command.provinceId,
            dungeonId: discovery.dungeonId,
          });
        } else if (discovery.kind === 'item') {
          addInventoryItem(next.inventory, discovery.itemId, discovery.count);
          events.push({
            kind: 'items-gained',
            items: [{ itemId: discovery.itemId, count: discovery.count }],
          });
        } else {
          playerFaction.gold += discovery.amount;
          events.push({ kind: 'gold-gained', amount: discovery.amount });
        }
        grantExperience(next, officer, settings.civilExperience, content, events);
        return { state: next, events };
      }

      if (command.kind === 'search-talent') {
        const searcher = next.officers.find((entry) => entry.officerId === command.officerId)!;
        next.actionPoints -= 1;
        searcher.hasActed = true;
        if (hooks.talentSearchResult === 'fail') {
          events.push({
            kind: 'talent-not-recruited',
            provinceId: command.provinceId,
            searcherId: searcher.officerId,
          });
          grantExperience(next, searcher, settings.civilExperience, content, events);
          return { state: next, events };
        }
        const settledCandidates = next.officers.filter(
          (entry) =>
            entry.status === 'free' &&
            entry.locationProvinceId === command.provinceId &&
            !entry.isRoaming,
        );
        const roamingCandidates = next.officers.filter(
          (entry) =>
            entry.status === 'free' &&
            entry.locationProvinceId === command.provinceId &&
            entry.isRoaming,
        );
        const target =
          hooks.talentSearchResult === 'roaming'
            ? roamingCandidates[0] ?? settledCandidates[0]
            : settledCandidates[0] ?? roamingCandidates[0];
        if (target === undefined) {
          events.push({
            kind: 'talent-not-recruited',
            provinceId: command.provinceId,
            searcherId: searcher.officerId,
          });
          grantExperience(next, searcher, settings.civilExperience, content, events);
          return { state: next, events };
        }
        const wasRoaming = target.isRoaming;
        target.status = 'serving';
        target.factionId = scenario.playerFactionId;
        target.originalFactionId = scenario.playerFactionId;
        target.locationProvinceId = '';
        target.isRoaming = false;
        target.troops = Math.floor(target.troopLimit * settings.recruitTroopShare);
        target.hasActed = true;
        events.push({
          kind: 'talent-recruited',
          provinceId: command.provinceId,
          searcherId: searcher.officerId,
          officerId: target.officerId,
          isRoaming: wasRoaming,
        });
        grantExperience(next, searcher, settings.civilExperience, content, events);
        return { state: next, events };
      }

      if (command.kind === 'enter-dungeon') {
        next.actionPoints -= 1;
        for (const officerId of command.officerIds) {
          const officer = next.officers.find((entry) => entry.officerId === officerId);
          if (officer !== undefined) officer.hasActed = true;
        }
        next.phase = 'dungeon';
        next.pendingDungeon = {
          dungeonId: command.dungeonId,
          officerIds: [...command.officerIds],
        };
        return { state: next, events };
      }

      if (command.kind === 'interact') {
        const adventure = content.adventure!;
        const officer = next.officers.find((entry) => entry.officerId === command.officerId)!;
        next.actionPoints -= 1;
        officer.lastInteractionTurn = next.turn;
        raiseFamiliarity(officer, adventure.settings.interactionFamiliarity, content, events);
        return { state: next, events };
      }

      if (command.kind === 'buy-item') {
        const adventure = content.adventure!;
        const item = adventure.items.find((entry) => entry.id === command.itemId)!;
        if (command.currency === 'gold') {
          playerFaction.gold -= item.goldPrice!;
          addInventoryItem(next.inventory, item.id, 1);
          events.push({
            kind: 'item-bought',
            itemId: item.id,
            currency: 'gold',
            price: item.goldPrice!,
          });
        } else {
          const currencyId = findCurrencyItemId(content)!;
          removeInventoryItem(next.inventory, currencyId, item.spiritStonePrice!);
          addInventoryItem(next.inventory, item.id, 1);
          events.push({
            kind: 'item-bought',
            itemId: item.id,
            currency: 'spirit-stone',
            price: item.spiritStonePrice!,
          });
        }
        return { state: next, events };
      }

      if (command.kind === 'use-item') {
        const adventure = content.adventure!;
        const item = adventure.items.find((entry) => entry.id === command.itemId)!;
        removeInventoryItem(next.inventory, item.id, 1);
        events.push({ kind: 'item-used', itemId: item.id, officerId: command.officerId });
        if (item.effect.kind === 'fill-troops') {
          const officer = next.officers.find((entry) => entry.officerId === command.officerId)!;
          officer.troops = officer.troopLimit;
        } else if (item.effect.kind === 'raise-ability' && command.ability !== null) {
          const officer = next.officers.find((entry) => entry.officerId === command.officerId)!;
          officer.abilities[command.ability] = clampAbility(
            officer.abilities[command.ability] + item.effect.amount,
          );
          officer.abilityItemUses += 1;
          events.push({
            kind: 'ability-raised',
            officerId: officer.officerId,
            ability: command.ability,
            amount: item.effect.amount,
          });
        } else if (item.effect.kind === 'raise-all-familiarity') {
          for (const officer of next.officers) {
            if (officer.factionId !== scenario.playerFactionId || officer.status !== 'serving') continue;
            raiseFamiliarity(officer, item.effect.amount, content, events);
          }
        }
        return { state: next, events };
      }

      if (command.kind === 'equip') {
        const adventure = content.adventure!;
        const item = adventure.items.find((entry) => entry.id === command.itemId)!;
        const officer = next.officers.find((entry) => entry.officerId === command.officerId)!;
        removeInventoryItem(next.inventory, item.id, 1);
        if (item.effect.kind === 'equip-abilities') {
          if (officer.equipment.singleItemId !== null) {
            addInventoryItem(next.inventory, officer.equipment.singleItemId, 1);
          }
          officer.equipment.singleItemId = item.id;
        } else {
          if (officer.equipment.specialItemId !== null) {
            addInventoryItem(next.inventory, officer.equipment.specialItemId, 1);
          }
          officer.equipment.specialItemId = item.id;
        }
        events.push({ kind: 'item-equipped', itemId: item.id, officerId: officer.officerId });
        return { state: next, events };
      }

      if (command.kind === 'unequip') {
        const officer = next.officers.find((entry) => entry.officerId === command.officerId)!;
        const itemId =
          command.slot === 'single'
            ? officer.equipment.singleItemId!
            : officer.equipment.specialItemId!;
        if (command.slot === 'single') {
          officer.equipment.singleItemId = null;
        } else {
          officer.equipment.specialItemId = null;
        }
        addInventoryItem(next.inventory, itemId, 1);
        events.push({ kind: 'item-unequipped', itemId, officerId: officer.officerId });
        return { state: next, events };
      }

      if (command.kind === 'set-permit-enabled') {
        const officer = next.officers.find((entry) => entry.officerId === command.officerId)!;
        officer.equipment.isPermitEnabled = command.isEnabled;
        return { state: next, events };
      }

      if (command.kind === 'replenish') {
        const officer = next.officers.find((entry) => entry.officerId === command.officerId)!;
        const gold = engine.calculateReplenishGold(command.troops, content);
        playerFaction.gold -= gold;
        officer.troops += command.troops;
        events.push({
          kind: 'troops-replenished',
          factionId: scenario.playerFactionId,
          officerId: officer.officerId,
          troops: command.troops,
          gold,
        });
        return { state: next, events };
      }

      if (command.kind === 'construct') {
        const officer = next.officers.find((entry) => entry.officerId === command.officerId)!;
        const gain =
          settings.constructionBasePower +
          Math.floor(officer.strategy.construction / settings.constructionAbilityDivisor);
        next.actionPoints -= 1;
        playerFaction.gold -= settings.constructionGold;
        playerFaction.power += gain;
        officer.hasActed = true;
        events.push({
          kind: 'power-increased',
          factionId: scenario.playerFactionId,
          officerId: officer.officerId,
          amount: gain,
        });
        grantExperience(next, officer, settings.civilExperience, content, events);
        return { state: next, events };
      }

      if (command.kind === 'train') {
        const officer = next.officers.find((entry) => entry.officerId === command.officerId)!;
        next.actionPoints -= 1;
        playerFaction.gold -= settings.trainingGold;
        officer.hasActed = true;
        events.push({
          kind: 'officer-trained',
          officerId: officer.officerId,
          gold: settings.trainingGold,
        });
        grantExperience(next, officer, settings.trainingExperience, content, events);
        return { state: next, events };
      }

      if (command.kind === 'persuade') {
        const persuader = next.officers.find((entry) => entry.officerId === command.officerId)!;
        const captive = next.officers.find((entry) => entry.officerId === command.captiveId)!;
        const gold = engine.calculatePersuasionGold(persuader, content);
        next.actionPoints -= 1;
        playerFaction.gold -= gold;
        persuader.hasActed = true;
        captive.status = 'serving';
        captive.troops = Math.floor(captive.troopLimit * settings.recruitTroopShare);
        captive.hasActed = true;
        events.push({
          kind: 'officer-joined',
          officerId: captive.officerId,
          factionId: scenario.playerFactionId,
        });
        grantExperience(next, persuader, settings.civilExperience, content, events);
        return { state: next, events };
      }

      if (command.kind === 'attack') {
        const province = next.provinces.find((entry) => entry.provinceId === command.provinceId)!;
        const defenderFactionId = province.factionId;
        next.actionPoints -= 1;
        for (const officerId of command.officerIds) {
          const officer = next.officers.find((entry) => entry.officerId === officerId);
          if (officer !== undefined) officer.hasActed = true;
        }
        events.push({
          kind: 'attack-declared',
          provinceId: command.provinceId,
          attackerFactionId: scenario.playerFactionId,
          defenderFactionId,
        });
        const defenders = listAvailableForFaction(next, defenderFactionId).slice(0, 4);
        if (defenders.length === 0) {
          province.factionId = scenario.playerFactionId;
          next.scoutedProvinces = next.scoutedProvinces.filter(
            (entry) => entry.provinceId !== command.provinceId,
          );
          playerFaction.power += settings.powerPerProvince;
          const enemyFaction = next.factions.find((entry) => entry.factionId === defenderFactionId);
          if (enemyFaction !== undefined) {
            enemyFaction.power = Math.max(0, enemyFaction.power - settings.powerPerProvince);
          }
          events.push({
            kind: 'province-taken',
            provinceId: command.provinceId,
            previousFactionId: defenderFactionId,
            factionId: scenario.playerFactionId,
            isUndefended: true,
          });
          return { state: next, events };
        }
        next.phase = 'battle';
        next.pendingBattle = {
          provinceId: command.provinceId,
          attackerFactionId: scenario.playerFactionId,
          defenderFactionId,
          attackerIds: [...command.officerIds],
          defenderIds: defenders.map((entry) => entry.officerId),
          playerSide: 'attacker',
        };
        return { state: next, events };
      }

      if (command.kind === 'choose-defenders') {
        const pending = next.pendingBattle!;
        if (command.officerIds.length === 0) {
          const province = next.provinces.find((entry) => entry.provinceId === pending.provinceId)!;
          province.factionId = pending.attackerFactionId;
          playerFaction.power = Math.max(0, playerFaction.power - settings.powerPerProvince);
          next.pendingBattle = null;
          events.push({
            kind: 'province-taken',
            provinceId: pending.provinceId,
            previousFactionId: scenario.playerFactionId,
            factionId: pending.attackerFactionId,
            isUndefended: true,
          });
          const remainingPlayerProvinces = next.provinces.filter(
            (entry) => entry.factionId === scenario.playerFactionId,
          );
          if (remainingPlayerProvinces.length === 0) {
            next.phase = 'finished';
            next.outcome = { result: 'defeat', reason: 'no-provinces' };
            events.push({ kind: 'campaign-ended', outcome: next.outcome });
            return { state: next, events };
          }
          return finishEnemyPhaseAndStartNextTurn(next, events, content);
        }
        next.pendingBattle = {
          ...pending,
          defenderIds: [...command.officerIds],
        };
        next.phase = 'battle';
        return { state: next, events };
      }

      if (hooks.enemyAttackOnEndTurn === true) {
        const playerProvince = next.provinces.find((entry) => entry.factionId === scenario.playerFactionId);
        const enemyFaction = next.factions.find(
          (entry) => entry.factionId !== scenario.playerFactionId && !entry.isDefeated,
        );
        if (playerProvince !== undefined && enemyFaction !== undefined) {
          const enemyAttackers = listAvailableForFaction(next, enemyFaction.factionId).slice(0, 4);
          const remainingEnemies = next.factions
            .filter(
              (entry) =>
                entry.factionId !== scenario.playerFactionId &&
                entry.factionId !== enemyFaction.factionId &&
                !entry.isDefeated,
            )
            .map((entry) => entry.factionId);
          events.push({
            kind: 'attack-declared',
            provinceId: playerProvince.provinceId,
            attackerFactionId: enemyFaction.factionId,
            defenderFactionId: scenario.playerFactionId,
          });
          next.phase = 'choosing-defenders';
          next.waitingEnemyFactionIds = remainingEnemies;
          next.pendingBattle = {
            provinceId: playerProvince.provinceId,
            attackerFactionId: enemyFaction.factionId,
            defenderFactionId: scenario.playerFactionId,
            attackerIds: enemyAttackers.map((entry) => entry.officerId),
            defenderIds: [],
            playerSide: 'defender',
          };
          return { state: next, events };
        }
      }

      for (const faction of next.factions) {
        if (faction.factionId === scenario.playerFactionId || faction.isDefeated) continue;
        faction.power += settings.enemyConstructionPower;
        events.push({
          kind: 'power-increased',
          factionId: faction.factionId,
          officerId: null,
          amount: settings.enemyConstructionPower,
        });
      }
      return finishEnemyPhaseAndStartNextTurn(next, events, content);
    },

    listAttackableProvinceIds(state: StrategyState, content: GameContent): string[] {
      const campaign = requireCampaign(content);
      const playerProvinceIds = new Set(
        state.provinces
          .filter((entry) => entry.factionId === campaign.scenario.playerFactionId)
          .map((entry) => entry.provinceId),
      );
      const attackable = new Set<string>();
      for (const province of campaign.scenario.provinces) {
        if (!playerProvinceIds.has(province.id)) continue;
        for (const neighborId of province.neighborIds) {
          if (!playerProvinceIds.has(neighborId)) {
            attackable.add(neighborId);
          }
        }
      }
      return campaign.scenario.provinces
        .map((province) => province.id)
        .filter((provinceId) => attackable.has(provinceId));
    },

    listAvailableOfficerIds(state: StrategyState, factionId: string): string[] {
      return listAvailableForFaction(state, factionId).map((officer) => officer.officerId);
    },

    listDefenderChoices(state: StrategyState, factionId: string): DefenderChoice[] {
      const eligible = state.officers.filter(
        (officer) =>
          officer.factionId === factionId &&
          officer.status === 'serving' &&
          officer.troops > 0 &&
          officer.availableFromTurn <= state.turn,
      );
      const fresh: DefenderChoice[] = [];
      const tired: DefenderChoice[] = [];
      for (const officer of eligible) {
        if (officer.hasActed) {
          tired.push({ officerId: officer.officerId, isTired: true });
        } else {
          fresh.push({ officerId: officer.officerId, isTired: false });
        }
      }
      return [...fresh, ...tired];
    },

    countTalents(state: StrategyState, provinceId: string): TalentCount {
      let settled = 0;
      let roaming = 0;
      for (const officer of state.officers) {
        if (officer.status !== 'free' || officer.locationProvinceId !== provinceId) continue;
        if (officer.isRoaming) roaming += 1;
        else settled += 1;
      }
      return { settled, roaming };
    },

    calculateTalentChance(officer: OfficerState, content: GameContent): number {
      const settings = requireCampaign(content).settings;
      return Math.min(
        1,
        settings.talentBaseChance + officer.strategy.negotiation * settings.talentChancePerNegotiation,
      );
    },

    suggestPlacements(state: StrategyState, side: BattleSide, content: GameContent): OfficerPlacement[] {
      if (state.pendingBattle === null) return [];
      const ids =
        side === 'attacker' ? state.pendingBattle.attackerIds : state.pendingBattle.defenderIds;
      return suggestForIds(ids, state.officers, content);
    },

    createBattleSetup(
      state: StrategyState,
      playerPlacements: OfficerPlacement[],
      content: GameContent,
    ): BattleSetup {
      if (state.pendingBattle === null) {
        throw new Error('目前沒有待進行的合戰');
      }
      const pending = state.pendingBattle;
      const enemySide: BattleSide = pending.playerSide === 'attacker' ? 'defender' : 'attacker';
      const enemyPlacements = engine.suggestPlacements(state, enemySide, content);

      const toUnits = (placements: OfficerPlacement[]) =>
        placements.map((placement) => {
          const officer = state.officers.find((entry) => entry.officerId === placement.officerId);
          if (officer === undefined) {
            throw new Error(`找不到出戰武將：${placement.officerId}`);
          }
          return {
            unitId: officer.officerId,
            characterId: officer.officerId,
            name: officer.name,
            troopTypeId: officer.troopTypeId,
            abilities: calculateAbilitiesWithEquipment(officer, content),
            troops: officer.troops,
            position: { ...placement.position },
          };
        });

      return {
        seed: state.randomState + 1,
        attacker: pending.playerSide === 'attacker' ? toUnits(playerPlacements) : toUnits(enemyPlacements),
        defender: pending.playerSide === 'defender' ? toUnits(playerPlacements) : toUnits(enemyPlacements),
      };
    },

    listPersonalSkills(officer: OfficerState, content: GameContent): OfficerSkill[] {
      if (officer.isAnonymous || content.adventure === null) return [];
      const skillsById = new Map(
        content.adventure.personalSkills.map((entry) => [entry.id, entry]),
      );
      const result: OfficerSkill[] = [];
      const seen = new Set<string>();
      const character = content.characters.find((entry) => entry.id === officer.officerId);
      if (character !== undefined) {
        const sorted = [...character.personalSkills].sort(
          (left, right) => left.familiarity - right.familiarity,
        );
        for (const entry of sorted) {
          if (seen.has(entry.personalSkillId)) continue;
          const skill = skillsById.get(entry.personalSkillId);
          if (skill === undefined) continue;
          seen.add(entry.personalSkillId);
          result.push({
            skill: structuredClone(skill),
            requiredFamiliarity: entry.familiarity,
            isUnlocked: officer.familiarity >= entry.familiarity,
          });
        }
      }
      for (const skillId of officer.learnedSkillIds) {
        if (seen.has(skillId)) continue;
        const skill = skillsById.get(skillId);
        if (skill === undefined) continue;
        seen.add(skillId);
        result.push({
          skill: structuredClone(skill),
          requiredFamiliarity: 0,
          isUnlocked: true,
        });
      }
      return result;
    },

    listDelegableDungeonIds(state: StrategyState, content: GameContent): string[] {
      if (content.adventure === null || content.campaign === null) return [];
      const playerFactionId = content.campaign.scenario.playerFactionId;
      const ownedProvinceIds = new Set(
        state.provinces
          .filter((entry) => entry.factionId === playerFactionId)
          .map((entry) => entry.provinceId),
      );
      return content.adventure.dungeons
        .filter(
          (dungeon) =>
            state.knownDungeonIds.includes(dungeon.id) &&
            state.clearedDungeonIds.includes(dungeon.id) &&
            ownedProvinceIds.has(dungeon.provinceId),
        )
        .map((dungeon) => dungeon.id);
    },

    createDungeonSetup(state: StrategyState, content: GameContent): DungeonRunSetup {
      if (content.adventure === null || state.phase !== 'dungeon' || state.pendingDungeon === null) {
        throw new Error('目前沒有待進行的迷宮探索');
      }
      const adventure = content.adventure;
      const settings = adventure.settings;
      const fighters: DuelFighterSetup[] = state.pendingDungeon.officerIds.map((officerId) => {
        const officer = state.officers.find((entry) => entry.officerId === officerId);
        if (officer === undefined) {
          throw new Error(`找不到迷宮武將：${officerId}`);
        }
        const abilities = calculateAbilitiesWithEquipment(officer, content);
        const troopType = findTroopType(content, officer.troopTypeId);
        const attackAbility =
          troopType?.attackAbility === 'intellect' ? abilities.intellect : abilities.attack;
        const character = content.characters.find((entry) => entry.id === officer.officerId);
        const unlockedSkills = engine
          .listPersonalSkills(officer, content)
          .filter((entry) => entry.isUnlocked)
          .map((entry) => entry.skill);
        const maximumHealth = settings.duelBaseHealth + officer.level * settings.duelHealthPerLevel;
        return {
          fighterId: officer.officerId,
          name: officer.name,
          portrait: character?.portrait ?? '',
          maximumHealth,
          health: maximumHealth,
          attack:
            settings.duelBaseAttack +
            officer.level * settings.duelAttackPerLevel +
            attackAbility * settings.duelAttackPerAbility,
          defense: settings.duelBaseDefense + officer.level + abilities.defense,
          wait: Math.max(1, settings.duelBaseWait - abilities.speed * settings.duelWaitPerSpeed),
          skills: unlockedSkills,
        };
      });

      const healingItems: ItemStack[] = state.inventory
        .filter((stack) => {
          const item = adventure.items.find((entry) => entry.id === stack.itemId);
          return item?.effect.kind === 'heal-in-duel' && stack.count > 0;
        })
        .map((stack) => ({ ...stack }));

      return {
        dungeonId: state.pendingDungeon.dungeonId,
        seed: (state.randomState + 17) >>> 0,
        fighters,
        healingItems,
      };
    },

    finishDungeon(state: StrategyState, run: DungeonRunState, content: GameContent): StrategyStep {
      if (
        content.adventure === null ||
        state.phase !== 'dungeon' ||
        state.pendingDungeon === null ||
        run.phase !== 'finished' ||
        run.result === null ||
        run.dungeonId !== state.pendingDungeon.dungeonId
      ) {
        throw new Error('目前無法結算此迷宮探索');
      }
      const campaign = requireCampaign(content);
      const adventure = content.adventure;
      const next = cloneState(state);
      const events: StrategyEvent[] = [];

      for (const used of run.usedItems) {
        if (!removeInventoryItem(next.inventory, used.itemId, used.count)) {
          throw new Error('迷宮消耗道具數量超過背包持有數量');
        }
      }
      if (run.loot.length > 0) {
        for (const item of run.loot) {
          addInventoryItem(next.inventory, item.itemId, item.count);
        }
        events.push({ kind: 'items-gained', items: run.loot.map((entry) => ({ ...entry })) });
      }

      const isFirstClear =
        run.result === 'cleared' && !next.clearedDungeonIds.includes(run.dungeonId);
      if (isFirstClear) {
        next.clearedDungeonIds.push(run.dungeonId);
        for (const officerId of next.pendingDungeon!.officerIds) {
          const officer = next.officers.find((entry) => entry.officerId === officerId);
          if (officer === undefined || officer.level >= campaign.settings.maximumLevel) continue;
          applySingleLevelUp(officer, campaign.settings.troopLimitPerLevel, events);
        }
      }

      const leftWithoutCompletingRoom =
        run.floorIndex === 0 && run.result === 'left' && run.roomIndex === null;
      if (!leftWithoutCompletingRoom) {
        const experienceReward =
          run.result === 'cleared'
            ? adventure.settings.dungeonClearExperience
            : adventure.settings.dungeonAttemptExperience;
        for (const officerId of next.pendingDungeon!.officerIds) {
          const officer = next.officers.find((entry) => entry.officerId === officerId);
          if (officer === undefined) continue;
          grantExperience(next, officer, experienceReward, content, events);
          if (run.result === 'cleared') {
            raiseFamiliarity(officer, adventure.settings.dungeonFamiliarity, content, events);
          }
        }
      }

      events.push({
        kind: 'dungeon-finished',
        dungeonId: run.dungeonId,
        result: run.result,
        isFirstClear,
      });

      next.pendingDungeon = null;
      next.phase = 'player-actions';
      next.randomState = (run.randomState + 1) >>> 0;
      return { state: next, events };
    },

    calculateAbilities(officer: OfficerState, content: GameContent): AbilityScores {
      return calculateAbilitiesWithEquipment(officer, content);
    },

    calculateExplorationChance(officer: OfficerState, content: GameContent): number {
      if (content.adventure === null) return 0;
      const settings = content.adventure.settings;
      return Math.min(
        1,
        settings.explorationBaseChance +
          officer.strategy.exploration * settings.explorationChancePerAbility,
      );
    },

    finishBattle(state: StrategyState, battle: BattleState, content: GameContent): StrategyStep {
      if (state.phase !== 'battle' || state.pendingBattle === null || battle.outcome === null) {
        throw new Error('目前無法結算此合戰');
      }
      const campaign = requireCampaign(content);
      const { scenario, settings } = campaign;
      const next = cloneState(state);
      const pending = next.pendingBattle!;
      const events: StrategyEvent[] = [];

      for (const unit of battle.units) {
        const officer = next.officers.find((entry) => entry.officerId === unit.unitId);
        if (officer !== undefined) {
          const wasTiredDefender =
            pending.playerSide === 'defender' &&
            officer.factionId === scenario.playerFactionId &&
            officer.hasActed;
          officer.troops = unit.troops;
          if (officer.factionId === scenario.playerFactionId) {
            officer.hasActed = true;
            if (wasTiredDefender) {
              officer.availableFromTurn = Math.max(officer.availableFromTurn, next.turn + 2);
            }
          }
        }
      }

      const winnerFactionId =
        battle.outcome.winner === 'attacker'
          ? pending.attackerFactionId
          : pending.defenderFactionId;

      events.push({
        kind: 'battle-resolved',
        provinceId: pending.provinceId,
        attackerFactionId: pending.attackerFactionId,
        defenderFactionId: pending.defenderFactionId,
        winnerFactionId,
        isAutomatic: false,
      });

      if (battle.outcome.winner === 'attacker') {
        const province = next.provinces.find((entry) => entry.provinceId === pending.provinceId);
        if (province !== undefined) {
          province.factionId = pending.attackerFactionId;
        }
        if (pending.attackerFactionId === scenario.playerFactionId) {
          next.scoutedProvinces = next.scoutedProvinces.filter(
            (entry) => entry.provinceId !== pending.provinceId,
          );
        }
        const winnerFaction = next.factions.find((entry) => entry.factionId === pending.attackerFactionId);
        const loserFaction = next.factions.find((entry) => entry.factionId === pending.defenderFactionId);
        if (winnerFaction !== undefined) winnerFaction.power += settings.powerPerProvince;
        if (loserFaction !== undefined) {
          loserFaction.power = Math.max(0, loserFaction.power - settings.powerPerProvince);
        }
        events.push({
          kind: 'province-taken',
          provinceId: pending.provinceId,
          previousFactionId: pending.defenderFactionId,
          factionId: pending.attackerFactionId,
          isUndefended: false,
        });
      }

      next.pendingBattle = null;
      next.randomState = battle.randomState + 1;

      const playerProvinces = next.provinces.filter(
        (entry) => entry.factionId === scenario.playerFactionId,
      );
      if (playerProvinces.length === next.provinces.length) {
        next.phase = 'finished';
        next.outcome = { result: 'victory', reason: 'unified' };
        events.push({ kind: 'campaign-ended', outcome: next.outcome });
        return { state: next, events };
      }
      if (playerProvinces.length === 0) {
        next.phase = 'finished';
        next.outcome = { result: 'defeat', reason: 'no-provinces' };
        events.push({ kind: 'campaign-ended', outcome: next.outcome });
        return { state: next, events };
      }

      if (pending.playerSide === 'defender') {
        if (hooks.secondEnemyAttackAfterDefense === true && !triggeredSecondAttack) {
          triggeredSecondAttack = true;
          const secondEnemyId = next.waitingEnemyFactionIds[0];
          if (secondEnemyId !== undefined && playerProvinces[0] !== undefined) {
            const enemyAttackers = listAvailableForFaction(next, secondEnemyId).slice(0, 4);
            next.waitingEnemyFactionIds = next.waitingEnemyFactionIds.slice(1);
            next.phase = 'choosing-defenders';
            next.pendingBattle = {
              provinceId: playerProvinces[0].provinceId,
              attackerFactionId: secondEnemyId,
              defenderFactionId: scenario.playerFactionId,
              attackerIds: enemyAttackers.map((entry) => entry.officerId),
              defenderIds: [],
              playerSide: 'defender',
            };
            events.push({
              kind: 'attack-declared',
              provinceId: playerProvinces[0].provinceId,
              attackerFactionId: secondEnemyId,
              defenderFactionId: scenario.playerFactionId,
            });
            return { state: next, events };
          }
        }
        for (const waitingId of next.waitingEnemyFactionIds) {
          const faction = next.factions.find((entry) => entry.factionId === waitingId);
          if (faction !== undefined && !faction.isDefeated) {
            faction.power += settings.enemyConstructionPower;
            events.push({
              kind: 'power-increased',
              factionId: faction.factionId,
              officerId: null,
              amount: settings.enemyConstructionPower,
            });
          }
        }
        next.waitingEnemyFactionIds = [];
        return finishEnemyPhaseAndStartNextTurn(next, events, content);
      }

      next.phase = 'player-actions';
      return { state: next, events };
    },

    summarizeFaction(state: StrategyState, factionId: string, content: GameContent): FactionSummary {
      const campaign = requireCampaign(content);
      const { settings } = campaign;
      const faction = state.factions.find((entry) => entry.factionId === factionId);
      const power = faction?.power ?? 0;
      const gold = faction?.gold ?? 0;
      const serving = state.officers.filter(
        (officer) => officer.factionId === factionId && officer.status === 'serving',
      );
      const totalCost = serving.reduce(
        (sum, officer) => sum + engine.calculateOfficerCost(officer, content),
        0,
      );
      const excessCost =
        factionId === campaign.scenario.playerFactionId ? Math.max(0, totalCost - power) : 0;
      const isCostExceeded = excessCost > 0;
      const rawIncomeShare = 1 - excessCost * settings.incomeLossPerExcessCost;
      const roundedShare = Math.round(rawIncomeShare * 10000) / 10000;
      const incomeShare = isCostExceeded
        ? Math.max(settings.minimumIncomeShare, roundedShare)
        : 1;
      const rawIncome = power * settings.goldPerPower;
      const expectedIncome =
        factionId === campaign.scenario.playerFactionId
          ? Math.floor(rawIncome * incomeShare)
          : rawIncome;
      const provinceIds = state.provinces
        .filter((entry) => entry.factionId === factionId)
        .map((entry) => entry.provinceId);
      const topStrengths = listAvailableForFaction(state, factionId)
        .map((officer) => calculateOfficerStrength(officer, content))
        .sort((left, right) => right - left)
        .slice(0, content.battleSettings.maximumUnitsPerSide);
      const strength = topStrengths.reduce((sum, value) => sum + value, 0);

      return {
        factionId,
        power,
        gold,
        totalCost,
        expectedIncome,
        isCostExceeded,
        excessCost,
        incomeShare,
        provinceIds,
        strength,
      };
    },

    calculateOfficerCost(officer: OfficerState, content: GameContent): number {
      const settings = requireCampaign(content).settings;
      const abilitySum =
        officer.abilities.attack +
        officer.abilities.defense +
        officer.abilities.intellect +
        officer.abilities.speed;
      return (
        Math.ceil(abilitySum / settings.costAbilityDivisor) +
        Math.floor(officer.troopLimit / settings.costTroopDivisor)
      );
    },

    calculatePersuasionGold(officer: OfficerState, content: GameContent): number {
      const settings = requireCampaign(content).settings;
      return Math.max(
        0,
        settings.persuasionGold - officer.strategy.negotiation * settings.persuasionDiscountPerNegotiation,
      );
    },

    calculateTroopLimit(leadership: number, level: number, content: GameContent): number {
      const settings = requireCampaign(content).settings;
      return (
        settings.baseTroopLimit +
        leadership * settings.troopLimitPerLeadership +
        (level - 1) * settings.troopLimitPerLevel
      );
    },

    calculateActionPoints(power: number, content: GameContent): ActionPointAllowance {
      const settings = requireCampaign(content).settings;
      const clampedPower = Math.max(0, power);
      const bonusPoints = Math.floor(clampedPower / settings.powerPerActionPoint);
      const points = Math.min(settings.maximumActionPoints, settings.baseActionPoints + bonusPoints);
      const nextPower =
        points >= settings.maximumActionPoints
          ? null
          : (bonusPoints + 1) * settings.powerPerActionPoint;
      return { points, nextPower };
    },

    inspectProvince(
      state: StrategyState,
      provinceId: string,
      content: GameContent,
    ): ProvinceIntelligence | null {
      const campaign = requireCampaign(content);
      const provinceState = state.provinces.find((entry) => entry.provinceId === provinceId);
      if (
        provinceState === undefined ||
        provinceState.factionId === campaign.scenario.playerFactionId
      ) {
        return null;
      }
      const scouted = state.scoutedProvinces.find(
        (entry) => entry.provinceId === provinceId && entry.untilTurn >= state.turn,
      );
      if (scouted === undefined) {
        return null;
      }
      const factionSummary = engine.summarizeFaction(state, provinceState.factionId, content);
      const officers: ScoutedOfficer[] = state.officers
        .filter(
          (officer) =>
            officer.factionId === provinceState.factionId && officer.status === 'serving',
        )
        .sort((left, right) => right.troops - left.troops)
        .map((officer) => ({
          officerId: officer.officerId,
          name: officer.name,
          troopTypeId: officer.troopTypeId,
          level: officer.level,
          troops: officer.troops,
          isReady: officer.troops > 0 && officer.availableFromTurn <= state.turn,
        }));
      const talentIds = state.officers
        .filter(
          (officer) =>
            officer.status === 'free' && officer.locationProvinceId === provinceId,
        )
        .map((officer) => officer.officerId);

      return {
        provinceId,
        factionId: provinceState.factionId,
        untilTurn: scouted.untilTurn,
        power: factionSummary.power,
        strength: factionSummary.strength,
        officers,
        talentIds,
      };
    },

    calculateReplenishGold(troops: number, content: GameContent): number {
      const settings = requireCampaign(content).settings;
      if (troops <= 0) return 0;
      return Math.ceil(troops / settings.replenishTroopsPerPurchase) * settings.replenishGoldPerPurchase;
    },
  };

  function applySingleLevelUp(
    officer: OfficerState,
    troopLimitPerLevel: number,
    events: StrategyEvent[],
  ): void {
    officer.level += 1;
    officer.troopLimit += troopLimitPerLevel;
    let raisedAbility = null;
    if (officer.level % 2 === 0 && officer.growthAbilities.length > 0) {
      const ability =
        officer.growthAbilities[Math.floor(officer.level / 2 - 1) % officer.growthAbilities.length]!;
      if (officer.abilities[ability] < 9) {
        officer.abilities[ability] += 1;
        raisedAbility = ability;
      }
    }
    events.push({
      kind: 'level-gained',
      officerId: officer.officerId,
      level: officer.level,
      ability: raisedAbility,
    });
  }

  function grantExperience(
    state: StrategyState,
    officer: OfficerState,
    baseAmount: number,
    content: GameContent,
    events: StrategyEvent[],
  ): void {
    const campaign = content.campaign;
    if (campaign === null || baseAmount <= 0 || officer.level >= campaign.settings.maximumLevel) {
      return;
    }
    let multiplier = 1;
    if (content.adventure !== null) {
      const hasExperienceBonus = state.officers.some((entry) => {
        if (entry.factionId !== campaign.scenario.playerFactionId || entry.status !== 'serving') {
          return false;
        }
        const item = content.adventure?.items.find(
          (candidate) => candidate.id === entry.equipment.specialItemId,
        );
        return item?.effect.kind === 'army-bonus' && item.effect.bonus === 'experience';
      });
      if (hasExperienceBonus) {
        const bonusItem = content.adventure.items.find(
          (candidate) =>
            candidate.effect.kind === 'army-bonus' && candidate.effect.bonus === 'experience',
        );
        if (bonusItem?.effect.kind === 'army-bonus') {
          multiplier += bonusItem.effect.share;
        }
      }
    }
    const gained = Math.round(baseAmount * multiplier);
    if (gained <= 0) return;
    officer.experience += gained;
    events.push({ kind: 'experience-gained', officerId: officer.officerId, amount: gained });
    while (
      officer.level < campaign.settings.maximumLevel &&
      officer.experience >= campaign.settings.experiencePerLevel
    ) {
      officer.experience -= campaign.settings.experiencePerLevel;
      applySingleLevelUp(officer, campaign.settings.troopLimitPerLevel, events);
    }
    if (officer.level >= campaign.settings.maximumLevel) {
      officer.experience = 0;
    }
  }

  function raiseFamiliarity(
    officer: OfficerState,
    amount: number,
    content: GameContent,
    events: StrategyEvent[],
  ): void {
    const adventure = content.adventure;
    if (adventure === null || amount <= 0) return;
    const before = officer.familiarity;
    officer.familiarity = Math.min(adventure.settings.maximumFamiliarity, before + amount);
    const gained = officer.familiarity - before;
    if (gained <= 0) return;
    events.push({ kind: 'familiarity-raised', officerId: officer.officerId, amount: gained });

    const character = content.characters.find((entry) => entry.id === officer.officerId);
    if (character === undefined) return;
    const sorted = [...character.personalSkills].sort(
      (left, right) => left.familiarity - right.familiarity,
    );
    const seen = new Set<string>();
    for (const entry of sorted) {
      if (seen.has(entry.personalSkillId)) continue;
      seen.add(entry.personalSkillId);
      if (entry.familiarity > before && entry.familiarity <= officer.familiarity) {
        if (adventure.personalSkills.some((skill) => skill.id === entry.personalSkillId)) {
          events.push({
            kind: 'skill-unlocked',
            officerId: officer.officerId,
            personalSkillId: entry.personalSkillId,
          });
        }
      }
    }
  }

  function finishEnemyPhaseAndStartNextTurn(
    next: StrategyState,
    events: StrategyEvent[],
    content: GameContent,
  ): StrategyStep {
    const campaign = requireCampaign(content);
    const { scenario, settings } = campaign;
    if (next.turn >= settings.finalTurn) {
      next.phase = 'finished';
      next.outcome = { result: 'defeat', reason: 'time-limit' };
      events.push({ kind: 'campaign-ended', outcome: next.outcome });
      return { state: next, events };
    }

    next.turn += 1;
    next.phase = 'player-actions';
    next.scoutedProvinces = next.scoutedProvinces.filter((entry) => entry.untilTurn >= next.turn);
    const playerFactionBefore = next.factions.find(
      (entry) => entry.factionId === scenario.playerFactionId,
    )!;
    next.actionPoints = engine.calculateActionPoints(playerFactionBefore.power, content).points;
    next.waitingEnemyFactionIds = [];
    for (const officer of next.officers) {
      if (officer.factionId === scenario.playerFactionId) {
        officer.hasActed = false;
      }
    }
    const summary = engine.summarizeFaction(next, scenario.playerFactionId, content);
    const playerFaction = next.factions.find((entry) => entry.factionId === scenario.playerFactionId)!;
    playerFaction.gold += summary.expectedIncome;
    events.push({ kind: 'turn-started', turn: next.turn });
    events.push({
      kind: 'income-received',
      gold: summary.expectedIncome,
      isReduced: summary.isCostExceeded,
    });
    return { state: next, events };
  }

  return engine;
}
