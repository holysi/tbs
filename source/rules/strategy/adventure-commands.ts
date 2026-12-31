import type { GameContent } from '../../contracts/content.ts';
import type { StrategyCommand, StrategyState, StrategyStep } from '../../contracts/strategy.ts';
import { available, campaign, faction, officer } from './forces.ts';
import { explore } from './exploration.ts';
import { changeCount, itemEffect, raiseAbility, raiseFamiliarity } from './inventory.ts';
import { triggerStory } from './story.ts';
import { formatWording } from '../../content/wording.ts';

type AdventureCommand = Exclude<StrategyCommand, { kind: 'scout' | 'attack' | 'station' | 'send-team' | 'withdraw' | 'abandon-province' | 'retreat' | 'train' | 'search-talent' | 'construct' | 'persuade' |
  'replenish' | 'choose-defenders' | 'end-turn' }>;

export function adventureRejection(state: StrategyState, command: AdventureCommand, content: GameContent) {
  if (command.kind === 'record-choice') {
    const event = campaign(content).events.find(entry => entry.id === command.eventId);
    if (!event || !state.finishedEventIds.includes(event.id)) return '事件尚未觸發。';
    if (state.storyChoices.some(choice => choice.eventId === event.id)) return '此事件已經選擇過。';
    if (!event.results.some(result => result.kind === 'offer-choice' &&
        result.choices.some(choice => choice.id === command.choiceId))) return '選項不存在。';
    return;
  }
  if (!content.adventure) return '冒險內容無法使用。';
  const { items, settings, dungeons } = content.adventure;
  const player = campaign(content).scenario.playerFactionId;
  const owns = (provinceId: string) => state.provinces.some(entry => entry.provinceId === provinceId && entry.factionId === player);
  const serving = (id: string | null) => state.officers.find(entry => entry.officerId === id &&
    entry.status === 'serving' && entry.factionId === player);
  const count = (id: string | undefined) => state.inventory.find(stack => stack.itemId === id)?.count ?? 0;
  if (command.kind === 'explore' || command.kind === 'interact' || command.kind === 'enter-dungeon') {
    if (state.actionPoints <= 0) return '行動點數不足。';
    if (command.kind === 'enter-dungeon') {
      const { officerIds, dungeonId } = command;
      const dungeon = dungeons.find(entry => entry.id === dungeonId);
      if (!dungeon || !state.knownDungeonIds.includes(dungeonId)) return formatWording(content, 'rule-dungeon-unknown');
      if (!owns(dungeon.provinceId)) return formatWording(content, 'rule-dungeon-in-enemy-land');
      if (!officerIds.length || officerIds.length > 3) return formatWording(content, 'rule-party-size');
      if (new Set(officerIds).size !== officerIds.length) return formatWording(content, 'rule-officer-repeated');
      for (const id of officerIds) {
        const entry = serving(id);
        if (!entry || entry.hasActed || entry.availableFromTurn > state.turn) return formatWording(content, 'rule-officer-cannot-enter-dungeon');
      }
      return;
    }
    if (command.kind === 'explore') {
      if (!owns(command.provinceId)) return formatWording(content, 'rule-explore-own-land');
      const explorer = available(state, player).find(entry => entry.officerId === command.officerId);
      if (!explorer) return formatWording(content, 'rule-officer-cannot-explore');
      if (explorer.locationProvinceId !== command.provinceId) return formatWording(content, 'rule-explore-stationed-land');
      return;
    }
    const entry = serving(command.officerId);
    if (!entry) return formatWording(content, 'rule-interact-own-officer');
    if (entry.lastInteractionTurn === state.turn) return '本回合已互動。';
    if (entry.familiarity >= settings.maximumFamiliarity) return '熟悉度已滿。';
    return;
  }
  if (command.kind === 'buy-item') {
    const item = items.find(entry => entry.id === command.itemId);
    if (!item) return '找不到道具。';
    const gold = command.currency === 'gold';
    const price = gold ? item.goldPrice : item.spiritStonePrice;
    if (price === null) return '不能以此幣別購買。';
    const balance = gold ? faction(state, player).gold : count(items.find(entry => entry.effect.kind === 'currency')?.id);
    if (price > balance) return gold ? '金錢不足。' : formatWording(content, 'rule-spirit-stone-short');
    return;
  }
  const entry = serving(command.officerId);
  if (command.kind === 'use-item' || command.kind === 'equip') {
    if (!count(command.itemId)) return '背包沒有此道具。';
    const effect = itemEffect(content, command.itemId);
    if (command.kind === 'use-item') {
      if (effect?.kind === 'raise-all-familiarity') {
        if (command.officerId !== null || command.ability !== null) return formatWording(content, 'rule-army-item-target');
        return;
      }
      if (!entry) return formatWording(content, 'rule-choose-own-officer');
      if (effect?.kind === 'fill-troops') {
        if (command.ability !== null || entry.troops >= entry.troopLimit) return formatWording(content, 'rule-replenish-item-target');
      } else if (effect?.kind === 'raise-ability') {
        if (!command.ability || !Object.hasOwn(entry.abilities, command.ability)) return '請指定能力。';
        if (entry.abilities[command.ability] >= 9) return '能力已達上限。';
        if (entry.abilityItemUses >= effect.usesPerOfficer) return '已達使用次數上限。';
      } else return '此道具無法在戰略階段使用。';
      return;
    }
    if (!entry) return formatWording(content, 'rule-choose-own-officer');
    if (effect?.kind === 'battle-permit') {
      if (effect.troopTypeId !== entry.troopTypeId) return '兵種與許可證不符。';
      return;
    }
    if (effect?.kind === 'army-bonus') return;
    if (effect?.kind !== 'equip-abilities') return '此道具不能裝備。';
  }
  if (!entry) return formatWording(content, 'rule-choose-own-officer');
  if (command.kind === 'set-permit-enabled') {
    if (itemEffect(content, entry.equipment.specialItemId)?.kind !== 'battle-permit') return '尚未裝備許可證。';
    return;
  }
  if (command.kind === 'unequip') {
    if (command.slot === 'special') return entry.equipment.specialItemId ? undefined : '特殊欄位沒有裝備。';
    if (!entry.equipment.singleItemId) return '單體欄位沒有裝備。';
  }
  const current = itemEffect(content, entry.equipment.singleItemId);
  if (current?.kind === 'equip-abilities' && current.isPermanent) return '永久裝備不可卸除或替換。';
}

export function applyAdventure(step: StrategyStep, command: AdventureCommand, content: GameContent) {
  const { state, events } = step;
  const player = campaign(content).scenario.playerFactionId;
  if (command.kind === 'record-choice') {
    state.storyChoices.push({ eventId: command.eventId, choiceId: command.choiceId });
    return triggerStory(step, content);
  }
  const { settings, items } = content.adventure!;
  if (command.kind === 'enter-dungeon') {
    state.actionPoints--;
    for (const id of command.officerIds) officer(state, id).hasActed = true;
    state.pendingDungeon = { dungeonId: command.dungeonId, officerIds: [...command.officerIds] };
    state.phase = 'dungeon';
    return;
  }
  if (command.kind === 'buy-item') {
    const { itemId, currency } = command;
    const item = items.find(value => value.id === itemId)!;
    const price = (currency === 'gold' ? item.goldPrice : item.spiritStonePrice)!;
    if (currency === 'gold') faction(state, player).gold -= price;
    else changeCount(state, items.find(value => value.effect.kind === 'currency')!.id, -price);
    changeCount(state, itemId, 1);
    events.push({ kind: 'item-bought', itemId, currency, price });
    return;
  }
  if (command.kind === 'use-item') {
    const { itemId, officerId, ability } = command;
    const effect = itemEffect(content, itemId)!;
    changeCount(state, itemId, -1);
    events.push({ kind: 'item-used', itemId, officerId });
    if (effect.kind === 'raise-all-familiarity') {
      for (const entry of state.officers) {
        if (entry.factionId === player && entry.status === 'serving') raiseFamiliarity(step, entry, effect.amount, content);
      }
    } else {
      const entry = officer(state, officerId!);
      if (effect.kind === 'raise-ability') {
        entry.abilityItemUses++;
        raiseAbility(step, entry, ability!, effect.amount);
      } else entry.troops = entry.troopLimit;
    }
    return triggerStory(step, content);
  }
  const { officerId } = command;
  const entry = officer(state, officerId);
  if (command.kind === 'explore') {
    state.actionPoints--;
    entry.hasActed = true;
    return explore(step, entry, command.provinceId, content);
  }
  if (command.kind === 'interact') {
    state.actionPoints--;
    entry.lastInteractionTurn = state.turn;
    raiseFamiliarity(step, entry, settings.interactionFamiliarity, content);
    return triggerStory(step, content);
  }
  if (command.kind === 'set-permit-enabled') {
    entry.equipment.isPermitEnabled = command.isEnabled;
    return;
  }
  const single = command.kind === 'unequip' ? command.slot === 'single' :
    itemEffect(content, command.itemId)?.kind === 'equip-abilities';
  const slot = single ? 'singleItemId' : 'specialItemId';
  const old = entry.equipment[slot];
  if (old) {
    changeCount(state, old, 1);
    events.push({ kind: 'item-unequipped', officerId, itemId: old });
  }
  entry.equipment[slot] = command.kind === 'equip' ? command.itemId : null;
  if (command.kind === 'equip') {
    changeCount(state, command.itemId, -1);
    events.push({ kind: 'item-equipped', officerId, itemId: command.itemId });
  }
}
