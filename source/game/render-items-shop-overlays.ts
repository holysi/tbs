import type { EquipmentSlot, Item, ItemCategory } from '../contracts/adventure.ts';
import type { AbilityName, GameContent } from '../contracts/content.ts';
import type { StrategyEngine, StrategyState } from '../contracts/strategy.ts';
import { formatWording } from '../content/wording.ts';
import {
  buildShopOffers,
  countSpiritStones,
  evaluatePermitStatus,
  formatItemCategory,
  resolveCurrencyItemName,
  summarizeEquipmentForOfficer,
  summarizeItemUseForOfficer,
} from './adventure-formatters.ts';
import {
  formatInteger,
  getSurnameInitial,
  resolvePortraitAddress,
} from './battle-formatters.ts';
import { createButton, createElement } from './element-helpers.ts';
import { formatAbilityLabel } from './strategy-formatters.ts';

export type ItemsOverlayState = {
  selectedItemId: string | null;
  selectedOfficerId: string | null;
  selectedAbility: AbilityName;
  confirmingPermanentEquip: boolean;
  feedbackMessage: string | null;
  isErrorFeedback: boolean;
};

export type ItemsOverlayOptions = {
  content: GameContent;
  contentAddress: string;
  state: StrategyState;
  strategyEngine: StrategyEngine;
  viewState: ItemsOverlayState;
  onSelectItem: (itemId: string) => void;
  onSelectOfficer: (officerId: string) => void;
  onSelectAbility: (ability: AbilityName) => void;
  onUseItem: (itemId: string, officerId: string | null, ability: AbilityName | null) => void;
  onRequestEquip: (itemId: string, officerId: string, isPermanent: boolean) => void;
  onConfirmPermanentEquip: (itemId: string, officerId: string) => void;
  onCancelPermanentEquip: () => void;
  onUnequip: (officerId: string, slot: EquipmentSlot) => void;
  onTogglePermitEnabled: (officerId: string, isEnabled: boolean) => void;
  onClose: () => void;
};

export type ShopOverlayOptions = {
  content: GameContent;
  contentAddress: string;
  state: StrategyState;
  strategyEngine: StrategyEngine;
  feedbackMessage: string | null;
  isErrorFeedback: boolean;
  onBuyItem: (itemId: string, currency: 'gold' | 'spirit-stone') => void;
  onClose: () => void;
};

const abilityChoices: AbilityName[] = ['attack', 'defense', 'intellect', 'speed'];

export function createItemIconBox(
  iconAddress: string | null,
  itemName: string,
  category: ItemCategory,
  content: Pick<GameContent, 'wording'>,
): HTMLElement {
  const categoryDisplay = formatItemCategory(category);
  const box = createElement('div', `item-icon-box ${categoryDisplay.colorClass}`);
  const initial = createElement('span', 'item-icon-fallback', getSurnameInitial(itemName, content));
  initial.setAttribute('aria-hidden', 'true');
  box.append(initial);

  if (iconAddress !== null) {
    const image = document.createElement('img');
    image.className = 'item-icon-image';
    image.alt = '';
    image.hidden = true;
    image.addEventListener('load', () => {
      image.hidden = false;
      initial.hidden = true;
    });
    image.addEventListener('error', () => {
      image.remove();
      initial.hidden = false;
    });
    image.src = iconAddress;
    box.append(image);
    if (image.complete && image.naturalWidth > 0) {
      image.hidden = false;
      initial.hidden = true;
    }
  }

  return box;
}

function isEquippableItem(item: Item): boolean {
  return (
    item.effect.kind === 'equip-abilities' ||
    item.effect.kind === 'army-bonus' ||
    item.effect.kind === 'battle-permit'
  );
}

export function createItemsOverlay(options: ItemsOverlayOptions): HTMLElement {
  const {
    content,
    contentAddress,
    state,
    strategyEngine,
    viewState,
    onSelectItem,
    onSelectOfficer,
    onSelectAbility,
    onUseItem,
    onRequestEquip,
    onConfirmPermanentEquip,
    onCancelPermanentEquip,
    onUnequip,
    onTogglePermitEnabled,
    onClose,
  } = options;

  const backdrop = createElement('div', 'modal-backdrop');
  const dialog = createElement('div', 'modal-dialog adventure-modal-dialog');
  dialog.setAttribute('role', 'dialog');
  dialog.setAttribute('aria-modal', 'true');
  dialog.setAttribute('aria-label', '道具與裝備');

  const adventure = content.adventure;
  const campaign = content.campaign;
  if (adventure === null || campaign === null) {
    backdrop.append(dialog);
    return backdrop;
  }

  const header = createElement('div', 'modal-header-row');
  header.append(
    createElement('h2', 'modal-title', '道具與裝備'),
    createButton({
      className: 'secondary-button compact-button',
      text: '關閉（Esc）',
      focusKey: 'items-dialog-close',
      onClick: onClose,
    }),
  );
  dialog.append(header);

  if (viewState.feedbackMessage !== null) {
    const banner = createElement(
      'p',
      viewState.isErrorFeedback ? 'inline-error' : 'inline-notice',
      viewState.feedbackMessage,
    );
    banner.setAttribute('role', viewState.isErrorFeedback ? 'alert' : 'status');
    dialog.append(banner);
  }

  const playerOfficers = state.officers.filter(
    (entry) => entry.factionId === campaign.scenario.playerFactionId && entry.status === 'serving',
  );
  const ownedEntries = state.inventory
    .filter((stack) => stack.count > 0)
    .map((stack) => ({
      stack,
      item: adventure.items.find((entry) => entry.id === stack.itemId),
    }))
    .filter((entry): entry is { stack: { itemId: string; count: number }; item: Item } =>
      entry.item !== undefined,
    );

  const selectedOwned =
    ownedEntries.find((entry) => entry.item.id === viewState.selectedItemId) ?? ownedEntries[0];
  const selectedOfficer =
    playerOfficers.find((entry) => entry.officerId === viewState.selectedOfficerId) ??
    playerOfficers[0] ??
    null;

  const mainGrid = createElement('div', 'items-modal-grid');

  const inventorySection = createElement('section', 'items-list-column');
  inventorySection.append(createElement('h3', 'section-subheading', '持有道具'));
  const listContainer = createElement('div', 'items-scroll-list');
  if (ownedEntries.length === 0) {
    listContainer.append(
      createElement('p', 'detail-hint', '背包目前沒有任何道具。可透過探索、迷宮或商店取得。'),
    );
  } else {
    for (const { stack, item } of ownedEntries) {
      const categoryDisplay = formatItemCategory(item.category);
      const isSelected = selectedOwned?.item.id === item.id;
      const card = createButton({
        className: `item-row-card ${categoryDisplay.colorClass} ${isSelected ? 'is-selected' : ''}`,
        focusKey: `inventory-item-${item.id}`,
        ariaPressed: isSelected,
        onClick: () => onSelectItem(item.id),
      });
      card.append(
        createItemIconBox(
          resolvePortraitAddress(contentAddress, item.icon),
          item.name,
          item.category,
          content,
        ),
      );
      const details = createElement('div', 'item-row-details');
      const titleRow = createElement('div', 'item-row-header');
      titleRow.append(
        createElement('span', 'item-row-name', item.name),
        createElement('span', `item-category-tag ${categoryDisplay.colorClass}`, categoryDisplay.label),
        createElement('span', 'item-row-count', `×${formatInteger(stack.count)}`),
      );
      details.append(titleRow, createElement('p', 'item-row-description', item.description));
      card.append(details);
      listContainer.append(card);
    }
  }
  inventorySection.append(listContainer);

  const actionSection = createElement('section', 'items-action-column');
  actionSection.append(createElement('h3', 'section-subheading', '使用與裝備'));

  if (selectedOwned === undefined) {
    actionSection.append(createElement('p', 'detail-hint', '請從左側選擇一項道具。'));
  } else {
    const item = selectedOwned.item;
    const categoryDisplay = formatItemCategory(item.category);
    const detailHeader = createElement('div', `item-detail-banner ${categoryDisplay.colorClass}`);
    detailHeader.append(
      createItemIconBox(
        resolvePortraitAddress(contentAddress, item.icon),
        item.name,
        item.category,
        content,
      ),
    );
    const detailText = createElement('div', 'item-detail-text');
    detailText.append(
      createElement('div', 'item-detail-title', `${item.name}（持有 ${formatInteger(selectedOwned.stack.count)}）`),
      createElement('span', `item-category-tag ${categoryDisplay.colorClass}`, categoryDisplay.label),
      createElement('p', 'item-row-description', item.description),
    );
    detailHeader.append(detailText);
    actionSection.append(detailHeader);

    if (item.effect.kind === 'currency') {
      actionSection.append(
        createElement(
          'p',
          'detail-hint',
          formatWording(content, 'shop-currency-item-hint', { item: item.name }),
        ),
      );
    } else if (item.effect.kind === 'heal-in-duel') {
      actionSection.append(
        createElement(
          'p',
          'detail-hint',
          formatWording(content, 'shop-healing-item-hint', { item: item.name }),
        ),
      );
    } else if (item.effect.kind === 'raise-all-familiarity') {
      const preview = summarizeItemUseForOfficer(state, item, null, null, content, strategyEngine);
      const differenceList = createElement('ul', 'preview-difference-list');
      for (const line of preview.differenceLines) {
        differenceList.append(createElement('li', 'preview-difference-item', line));
      }
      actionSection.append(differenceList);
      if (!preview.check.isAllowed) {
        actionSection.append(createElement('p', 'inline-error', preview.check.reason));
      }
      actionSection.append(
        createButton({
          className: 'primary-button compact-button',
          text: `使用「${item.name}」`,
          disabled: !preview.check.isAllowed,
          focusKey: 'items-confirm-use',
          onClick: () => onUseItem(item.id, null, null),
        }),
      );
    } else if (selectedOfficer !== null) {
      actionSection.append(
        createElement('p', 'persuader-label', formatWording(content, 'shop-select-officer')),
      );
      const officerPicker = createElement('div', 'compact-officer-picker');
      for (const officer of playerOfficers) {
        const isSelected = officer.officerId === selectedOfficer.officerId;
        const troopName =
          content.troopTypes.find((entry) => entry.id === officer.troopTypeId)?.name ??
          officer.troopTypeId;
        const button = createButton({
          className: `compact-picker-button ${isSelected ? 'is-selected' : ''}`,
          focusKey: `item-target-officer-${officer.officerId}`,
          ariaPressed: isSelected,
          onClick: () => onSelectOfficer(officer.officerId),
        });
        button.append(
          createElement('span', 'compact-picker-name', `${officer.name}（${troopName}）`),
          createElement(
            'span',
            'compact-picker-meta',
            `兵力 ${formatInteger(officer.troops)}/${formatInteger(officer.troopLimit)}`,
          ),
        );
        officerPicker.append(button);
      }
      actionSection.append(officerPicker);

      if (item.effect.kind === 'raise-ability') {
        actionSection.append(createElement('p', 'persuader-label', '選擇要提升的能力'));
        const abilityRow = createElement('div', 'ability-picker-row');
        for (const ability of abilityChoices) {
          const isSelected = viewState.selectedAbility === ability;
          abilityRow.append(
            createButton({
              className: `secondary-button compact-button ${isSelected ? 'is-selected' : ''}`,
              text: `${formatAbilityLabel(ability)}（目前 ${selectedOfficer.abilities[ability]}）`,
              focusKey: `item-ability-${ability}`,
              ariaPressed: isSelected,
              onClick: () => onSelectAbility(ability),
            }),
          );
        }
        actionSection.append(abilityRow);
      }

      const preview = isEquippableItem(item)
        ? summarizeEquipmentForOfficer(state, item, selectedOfficer, content, strategyEngine)
        : summarizeItemUseForOfficer(
            state,
            item,
            selectedOfficer,
            item.effect.kind === 'raise-ability' ? viewState.selectedAbility : null,
            content,
            strategyEngine,
          );

      if (preview.differenceLines.length > 0) {
        const differenceBox = createElement('div', 'preview-difference-box');
        differenceBox.append(createElement('strong', 'preview-difference-title', '使用／裝備前後差異'));
        const differenceList = createElement('ul', 'preview-difference-list');
        for (const line of preview.differenceLines) {
          differenceList.append(createElement('li', 'preview-difference-item', line));
        }
        differenceBox.append(differenceList);
        actionSection.append(differenceBox);
      }
      if (preview.extraNote !== null) {
        actionSection.append(createElement('p', 'detail-hint', preview.extraNote));
      }
      if (!preview.check.isAllowed) {
        actionSection.append(createElement('p', 'inline-error', preview.check.reason));
      }

      if (isEquippableItem(item)) {
        if (viewState.confirmingPermanentEquip && preview.requiresPermanentConfirmation && preview.check.isAllowed) {
          const confirmBox = createElement('div', 'confirm-warning-box');
          confirmBox.append(
            createElement(
              'p',
              'confirm-warning-text',
              `「${item.name}」裝上後無法卸除，也無法用其他裝備替換。確定要為 ${selectedOfficer.name} 裝備嗎？`,
            ),
          );
          const buttons = createElement('div', 'inline-confirm-actions');
          buttons.append(
            createButton({
              className: 'danger-button compact-button',
              text: '確認裝備（不可卸除）',
              focusKey: 'confirm-permanent-equip',
              onClick: () => onConfirmPermanentEquip(item.id, selectedOfficer.officerId),
            }),
            createButton({
              className: 'secondary-button compact-button',
              text: '取消',
              focusKey: 'cancel-permanent-equip',
              onClick: onCancelPermanentEquip,
            }),
          );
          confirmBox.append(buttons);
          actionSection.append(confirmBox);
        } else {
          actionSection.append(
            createButton({
              className: 'primary-button compact-button',
              text: `為 ${selectedOfficer.name} 裝備「${item.name}」`,
              disabled: !preview.check.isAllowed,
              focusKey: 'items-confirm-equip',
              onClick: () =>
                onRequestEquip(
                  item.id,
                  selectedOfficer.officerId,
                  preview.requiresPermanentConfirmation,
                ),
            }),
          );
        }
      } else {
        actionSection.append(
          createButton({
            className: 'primary-button compact-button',
            text: `對 ${selectedOfficer.name} 使用「${item.name}」`,
            disabled: !preview.check.isAllowed,
            focusKey: 'items-confirm-use',
            onClick: () =>
              onUseItem(
                item.id,
                selectedOfficer.officerId,
                item.effect.kind === 'raise-ability' ? viewState.selectedAbility : null,
              ),
          }),
        );
      }
    }
  }

  const equippedSection = createElement('div', 'equipped-overview-section');
  equippedSection.append(createElement('h3', 'section-subheading', '全軍已裝備與作戰許可證狀態'));
  const equippedOfficers = playerOfficers.filter(
    (entry) => entry.equipment.singleItemId !== null || entry.equipment.specialItemId !== null,
  );
  if (equippedOfficers.length === 0) {
    equippedSection.append(
      createElement('p', 'detail-hint', formatWording(content, 'shop-no-equipped-officers')),
    );
  } else {
    for (const officer of equippedOfficers) {
      const row = createElement('div', 'equipped-officer-card');
      row.append(createElement('strong', 'equipped-officer-name', officer.name));
      if (officer.equipment.singleItemId !== null) {
        const single = adventure.items.find((entry) => entry.id === officer.equipment.singleItemId);
        if (single !== undefined) {
          const isPermanent =
            single.effect.kind === 'equip-abilities' && single.effect.isPermanent;
          const line = createElement('div', 'equipment-slot-row');
          line.append(createElement('span', 'equipment-item-name', `單體：${single.name}`));
          if (isPermanent) {
            line.append(createElement('span', 'permanent-lock-badge', '不可卸除'));
          } else {
            line.append(
              createButton({
                className: 'secondary-button compact-button',
                text: '卸除',
                focusKey: `modal-unequip-single-${officer.officerId}`,
                onClick: () => onUnequip(officer.officerId, 'single'),
              }),
            );
          }
          row.append(line);
        }
      }
      if (officer.equipment.specialItemId !== null) {
        const special = adventure.items.find((entry) => entry.id === officer.equipment.specialItemId);
        if (special !== undefined) {
          const line = createElement('div', 'equipment-slot-row');
          line.append(createElement('span', 'equipment-item-name', `特殊：${special.name}`));
          line.append(
            createButton({
              className: 'secondary-button compact-button',
              text: '卸除',
              focusKey: `modal-unequip-special-${officer.officerId}`,
              onClick: () => onUnequip(officer.officerId, 'special'),
            }),
          );
          row.append(line);
        }
      }
      const permitStatus = evaluatePermitStatus(state, officer, content, strategyEngine);
      if (permitStatus.hasPermit) {
        const permitLine = createElement('div', 'equipment-slot-row');
        permitLine.append(
          createElement('span', 'permit-status-summary', permitStatus.summaryText),
          createButton({
            className: 'secondary-button compact-button',
            text: permitStatus.isEnabled ? '停用' : '啟用',
            focusKey: `modal-toggle-permit-${officer.officerId}`,
            onClick: () => onTogglePermitEnabled(officer.officerId, !permitStatus.isEnabled),
          }),
        );
        row.append(permitLine);
      }
      equippedSection.append(row);
    }
  }
  actionSection.append(equippedSection);

  mainGrid.append(inventorySection, actionSection);
  dialog.append(mainGrid);
  backdrop.append(dialog);
  return backdrop;
}

export function createShopOverlay(options: ShopOverlayOptions): HTMLElement {
  const {
    content,
    contentAddress,
    state,
    strategyEngine,
    feedbackMessage,
    isErrorFeedback,
    onBuyItem,
    onClose,
  } = options;

  const backdrop = createElement('div', 'modal-backdrop');
  const dialog = createElement('div', 'modal-dialog adventure-modal-dialog');
  dialog.setAttribute('role', 'dialog');
  dialog.setAttribute('aria-modal', 'true');
  dialog.setAttribute('aria-label', '商店');

  const campaign = content.campaign;
  if (content.adventure === null || campaign === null) {
    backdrop.append(dialog);
    return backdrop;
  }

  const playerFaction = state.factions.find(
    (entry) => entry.factionId === campaign.scenario.playerFactionId,
  );
  const gold = playerFaction?.gold ?? 0;
  const spiritStoneInfo = countSpiritStones(state, content);

  const header = createElement('div', 'modal-header-row');
  header.append(
    createElement('h2', 'modal-title', '商店（購物不消耗行動點）'),
    createButton({
      className: 'secondary-button compact-button',
      text: '關閉（Esc）',
      focusKey: 'shop-dialog-close',
      onClick: onClose,
    }),
  );
  dialog.append(header);

  const walletRow = createElement('div', 'shop-wallet-bar');
  walletRow.append(
    createElement('span', 'metric-pill', `持有金錢 ${formatInteger(gold)} 金`),
    createElement(
      'span',
      'metric-pill',
      formatWording(content, 'shop-currency-balance', {
        item: spiritStoneInfo?.label ?? resolveCurrencyItemName(content),
        count: formatInteger(spiritStoneInfo?.count ?? 0),
      }),
    ),
  );
  dialog.append(walletRow);

  if (feedbackMessage !== null) {
    const banner = createElement(
      'p',
      isErrorFeedback ? 'inline-error' : 'inline-notice',
      feedbackMessage,
    );
    banner.setAttribute('role', isErrorFeedback ? 'alert' : 'status');
    dialog.append(banner);
  }

  const offers = buildShopOffers(state, content, strategyEngine);
  const list = createElement('div', 'shop-offers-list');
  for (const offer of offers) {
    const categoryDisplay = formatItemCategory(offer.item.category);
    const card = createElement('div', `shop-offer-card ${categoryDisplay.colorClass}`);
    card.append(
      createItemIconBox(
        resolvePortraitAddress(contentAddress, offer.item.icon),
        offer.item.name,
        offer.item.category,
        content,
      ),
    );
    const details = createElement('div', 'item-row-details');
    const titleRow = createElement('div', 'item-row-header');
    titleRow.append(
      createElement('span', 'item-row-name', offer.item.name),
      createElement('span', `item-category-tag ${categoryDisplay.colorClass}`, categoryDisplay.label),
      createElement('span', 'item-row-count', `持有 ${formatInteger(offer.ownedCount)}`),
    );
    details.append(titleRow, createElement('p', 'item-row-description', offer.item.description));
    card.append(details);

    const buyColumn = createElement('div', 'shop-buy-column');
    const currencyOffers = [offer.goldOffer, offer.spiritStoneOffer].filter(
      (entry): entry is NonNullable<typeof entry> => entry !== null,
    );
    for (const currencyOffer of currencyOffers) {
      const actionLabel = currencyOffer.currency === 'gold' ? '購買' : '兌換';
      buyColumn.append(
        createButton({
          className: 'primary-button compact-button',
          text: `${actionLabel}（${currencyOffer.priceText}）`,
          disabled: !currencyOffer.check.isAllowed,
          focusKey: `shop-buy-${offer.item.id}-${currencyOffer.currency}`,
          onClick: () => onBuyItem(offer.item.id, currencyOffer.currency),
        }),
      );
      if (currencyOffer.shortfallText !== null) {
        buyColumn.append(createElement('span', 'shop-shortfall-text', currencyOffer.shortfallText));
      } else if (!currencyOffer.check.isAllowed) {
        buyColumn.append(createElement('span', 'shop-shortfall-text', currencyOffer.check.reason));
      }
    }
    card.append(buyColumn);
    list.append(card);
  }
  dialog.append(list);

  backdrop.append(dialog);
  return backdrop;
}
