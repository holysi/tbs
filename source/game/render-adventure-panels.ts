import type { EquipmentSlot } from '../contracts/adventure.ts';
import type { GameContent } from '../contracts/content.ts';
import type { OfficerState, StrategyEngine, StrategyState } from '../contracts/strategy.ts';
import { formatWording } from '../content/wording.ts';
import {
  describeFamiliarityStage,
  evaluatePermitStatus,
  formatExplorationChancePercentage,
  formatItemCategory,
  listDungeonEligibleOfficers,
  summarizeProvinceDiscoveries,
} from './adventure-formatters.ts';
import { formatInteger } from './battle-formatters.ts';
import { resolveHealingItemName } from './duel-formatters.ts';
import { createButton, createElement } from './element-helpers.ts';

export type AdventurePanelState = {
  selectedExplorerId: string | null;
  selectedDungeonId: string | null;
  selectedDungeonOfficerIds: string[];
  confirmingExplore: boolean;
  confirmingDungeon: boolean;
  confirmingDungeonMode?: 'manual' | 'delegate' | null;
};

export type AdventurePanelCallbacks = {
  onSelectExplorer: (officerId: string) => void;
  onRequestExplore: () => void;
  onCancelExplore: () => void;
  onConfirmExplore: (provinceId: string, officerId: string) => void;
  onSelectDungeon: (dungeonId: string) => void;
  onToggleDungeonOfficer: (officerId: string) => void;
  onRequestEnterDungeon: () => void;
  onRequestDelegateDungeon?: () => void;
  onCancelEnterDungeon: () => void;
  onConfirmEnterDungeon: (dungeonId: string, officerIds: string[]) => void;
  onConfirmDelegateDungeon?: (dungeonId: string, officerIds: string[]) => void;
  onInteractOfficer: (officerId: string) => void;
  onUnequipOfficer: (officerId: string, slot: EquipmentSlot) => void;
  onTogglePermitEnabled: (officerId: string, isEnabled: boolean) => void;
  onOpenItemsForOfficer: (officerId: string) => void;
};

export function buildProvinceAdventureSection(
  provinceId: string,
  state: StrategyState,
  content: GameContent,
  strategyEngine: StrategyEngine,
  panelState: AdventurePanelState,
  callbacks: AdventurePanelCallbacks,
  talentSection?: HTMLElement | null,
): HTMLElement | null {
  const adventure = content.adventure;
  const campaign = content.campaign;
  if (adventure === null || campaign === null) return null;

  const wrapper = createElement('div', 'adventure-detail-stack');
  const playerFactionId = campaign.scenario.playerFactionId;
  const availableIds = strategyEngine
    .listAvailableOfficerIds(state, playerFactionId)
    .filter((id) => state.officers.some((entry) => entry.officerId === id && entry.locationProvinceId === provinceId));
  const discoverySummary = summarizeProvinceDiscoveries(state, provinceId, content);

  const civilExperience = campaign.settings.civilExperience;
  const exploreCard = createElement('div', 'action-card');
  exploreCard.append(
    createElement('h3', 'action-card-title', formatWording(content, 'province-explore-title')),
    createElement(
      'p',
      'action-cost-line',
      formatWording(content, 'province-explore-cost', {
        experience: formatInteger(civilExperience),
      }),
    ),
    createElement('p', 'detail-hint', discoverySummary.summaryText),
  );

  if (availableIds.length === 0) {
    exploreCard.append(
      createElement('p', 'inline-error', formatWording(content, 'province-explore-no-officers')),
    );
  } else {
    const selectedExplorerId =
      panelState.selectedExplorerId !== null && availableIds.includes(panelState.selectedExplorerId)
        ? panelState.selectedExplorerId
        : availableIds[0]!;
    const selectedExplorer = state.officers.find((entry) => entry.officerId === selectedExplorerId)!;

    const picker = createElement('div', 'compact-officer-picker');
    for (const officerId of availableIds) {
      const officer = state.officers.find((entry) => entry.officerId === officerId);
      if (officer === undefined) continue;
      const chance = strategyEngine.calculateExplorationChance(officer, content);
      const isSelected = officerId === selectedExplorerId;
      const button = createButton({
        className: `compact-picker-button ${isSelected ? 'is-selected' : ''}`,
        focusKey: `explore-officer-${officerId}`,
        ariaPressed: isSelected,
        onClick: () => callbacks.onSelectExplorer(officerId),
      });
      button.append(
        createElement('span', 'compact-picker-name', officer.name),
        createElement(
          'span',
          'compact-picker-meta',
          `探索 ${officer.strategy.exploration}｜成功率 ${formatExplorationChancePercentage(chance)}`,
        ),
      );
      picker.append(button);
    }
    exploreCard.append(picker);

    const check = strategyEngine.checkCommand(
      state,
      { kind: 'explore', provinceId, officerId: selectedExplorer.officerId },
      content,
    );
    if (!check.isAllowed) {
      exploreCard.append(createElement('p', 'inline-error', check.reason));
    }

    if (panelState.confirmingExplore && check.isAllowed) {
      const chance = strategyEngine.calculateExplorationChance(selectedExplorer, content);
      const confirmBox = createElement('div', 'inline-confirm-box');
      confirmBox.append(
        createElement(
          'p',
          'inline-confirm-text',
          formatWording(content, 'province-explore-confirm', {
            name: selectedExplorer.name,
            chance: formatExplorationChancePercentage(chance),
          }),
        ),
      );
      const buttons = createElement('div', 'inline-confirm-actions');
      buttons.append(
        createButton({
          className: 'primary-button compact-button',
          text: '確認探索',
          focusKey: 'confirm-explore',
          onClick: () => callbacks.onConfirmExplore(provinceId, selectedExplorer.officerId),
        }),
        createButton({
          className: 'secondary-button compact-button',
          text: '取消',
          focusKey: 'cancel-explore',
          onClick: callbacks.onCancelExplore,
        }),
      );
      confirmBox.append(buttons);
      exploreCard.append(confirmBox);
    } else {
      exploreCard.append(
        createButton({
          className: 'primary-button compact-button',
          text: `派遣 ${selectedExplorer.name} 探索`,
          disabled: !check.isAllowed,
          focusKey: 'request-explore',
          onClick: callbacks.onRequestExplore,
        }),
      );
    }
  }
  wrapper.append(exploreCard);
  if (talentSection !== undefined && talentSection !== null) {
    wrapper.append(talentSection);
  }

  const provinceDungeons = adventure.dungeons.filter(
    (dungeon) => dungeon.provinceId === provinceId && state.knownDungeonIds.includes(dungeon.id),
  );
  if (provinceDungeons.length > 0) {
    const dungeonCard = createElement('div', 'action-card');
    dungeonCard.append(createElement('h3', 'action-card-title', '已發現的迷宮'));

    const activeDungeon =
      provinceDungeons.find((entry) => entry.id === panelState.selectedDungeonId) ??
      provinceDungeons[0]!;

    if (provinceDungeons.length > 1) {
      const dungeonSelector = createElement('div', 'dungeon-selector-row');
      for (const dungeon of provinceDungeons) {
        const isSelected = dungeon.id === activeDungeon.id;
        dungeonSelector.append(
          createButton({
            className: `secondary-button compact-button ${isSelected ? 'is-selected' : ''}`,
            text: dungeon.name,
            focusKey: `select-dungeon-${dungeon.id}`,
            ariaPressed: isSelected,
            onClick: () => callbacks.onSelectDungeon(dungeon.id),
          }),
        );
      }
      dungeonCard.append(dungeonSelector);
    }

    const isCleared = state.clearedDungeonIds.includes(activeDungeon.id);
    const delegableIds = strategyEngine.listDelegableDungeonIds(state, content);
    const canDelegate = delegableIds.includes(activeDungeon.id);
    const dungeonHeader = createElement('div', 'dungeon-info-header');
    dungeonHeader.append(
      createElement('strong', 'dungeon-info-name', activeDungeon.name),
      createElement(
        'span',
        `dungeon-clear-badge ${isCleared ? 'is-cleared' : ''}`,
        isCleared ? '已首次通關' : '首次通關全隊 +1 級',
      ),
    );
    dungeonCard.append(
      dungeonHeader,
      createElement('p', 'detail-hint', activeDungeon.description),
      createElement(
        'p',
        'action-cost-line',
        formatWording(content, 'province-dungeon-cost', {
          floors: String(activeDungeon.floors.length),
        }),
      ),
    );

    const eligibleOfficers = listDungeonEligibleOfficers(state, content);
    const eligibleIds = new Set(eligibleOfficers.map((entry) => entry.officerId));
    const validSelectedIds = panelState.selectedDungeonOfficerIds.filter((id) =>
      eligibleIds.has(id),
    );

    if (eligibleOfficers.length === 0) {
      dungeonCard.append(
        createElement('p', 'inline-error', formatWording(content, 'province-dungeon-no-officers')),
      );
    } else {
      const picker = createElement('div', 'compact-officer-picker');
      for (const officer of eligibleOfficers) {
        const isSelected = validSelectedIds.includes(officer.officerId);
        const disabledByLimit = !isSelected && validSelectedIds.length >= 3;
        const unlockedSkillCount = strategyEngine
          .listPersonalSkills(officer, content)
          .filter((entry) => entry.isUnlocked).length;
        const button = createButton({
          className: `compact-picker-button ${isSelected ? 'is-selected' : ''}`,
          disabled: disabledByLimit,
          focusKey: `dungeon-officer-${officer.officerId}`,
          ariaPressed: isSelected,
          onClick: () => callbacks.onToggleDungeonOfficer(officer.officerId),
        });
        const troopNote =
          officer.troops <= 0
            ? `等級 ${officer.level}｜可用技能 ${unlockedSkillCount} 個｜兵力 0（個人戰可出戰）`
            : `等級 ${officer.level}｜可用技能 ${unlockedSkillCount} 個｜兵力 ${formatInteger(officer.troops)}`;
        button.append(
          createElement('span', 'compact-picker-name', officer.name),
          createElement('span', 'compact-picker-meta', troopNote),
        );
        picker.append(button);
      }
      dungeonCard.append(picker);

      const check = strategyEngine.checkCommand(
        state,
        { kind: 'enter-dungeon', dungeonId: activeDungeon.id, officerIds: validSelectedIds },
        content,
      );
      if (!check.isAllowed) {
        dungeonCard.append(createElement('p', 'inline-error', check.reason));
      }

      const confirmMode =
        panelState.confirmingDungeonMode ?? (panelState.confirmingDungeon ? 'manual' : null);

      if (confirmMode === 'delegate' && canDelegate && check.isAllowed) {
        const names = validSelectedIds
          .map((id) => state.officers.find((entry) => entry.officerId === id)?.name ?? id)
          .join('、');
        const confirmBox = createElement('div', 'inline-confirm-box');
        confirmBox.append(
          createElement(
            'p',
            'inline-confirm-text',
            formatWording(content, 'province-dungeon-delegate-confirm', {
              names,
              dungeon: activeDungeon.name,
              item: resolveHealingItemName(content),
            }),
          ),
        );
        const buttons = createElement('div', 'inline-confirm-actions');
        buttons.append(
          createButton({
            className: 'primary-button compact-button',
            text: '確認委任電腦',
            focusKey: 'confirm-delegate-dungeon',
            onClick: () =>
              callbacks.onConfirmDelegateDungeon?.(activeDungeon.id, validSelectedIds),
          }),
          createButton({
            className: 'secondary-button compact-button',
            text: '取消',
            focusKey: 'cancel-enter-dungeon',
            onClick: callbacks.onCancelEnterDungeon,
          }),
        );
        confirmBox.append(buttons);
        dungeonCard.append(confirmBox);
      } else if (confirmMode === 'manual' && check.isAllowed) {
        const names = validSelectedIds
          .map((id) => state.officers.find((entry) => entry.officerId === id)?.name ?? id)
          .join('、');
        const confirmBox = createElement('div', 'inline-confirm-box');
        confirmBox.append(
          createElement(
            'p',
            'inline-confirm-text',
            `確定派遣 ${names} 親自攻略「${activeDungeon.name}」？（消耗 1 點行動）`,
          ),
        );
        const buttons = createElement('div', 'inline-confirm-actions');
        buttons.append(
          createButton({
            className: 'primary-button compact-button',
            text: '確認親自攻略',
            focusKey: 'confirm-enter-dungeon',
            onClick: () => callbacks.onConfirmEnterDungeon(activeDungeon.id, validSelectedIds),
          }),
          createButton({
            className: 'secondary-button compact-button',
            text: '取消',
            focusKey: 'cancel-enter-dungeon',
            onClick: callbacks.onCancelEnterDungeon,
          }),
        );
        confirmBox.append(buttons);
        dungeonCard.append(confirmBox);
      } else {
        const actionRow = createElement('div', 'dungeon-entry-actions');
        actionRow.append(
          createButton({
            className: 'primary-button compact-button',
            text: `親自攻略（已選 ${validSelectedIds.length} / 3 名）`,
            disabled: !check.isAllowed,
            focusKey: 'request-enter-dungeon',
            onClick: callbacks.onRequestEnterDungeon,
          }),
        );
        if (canDelegate) {
          actionRow.append(
            createButton({
              className: 'secondary-button compact-button',
              text: `委任電腦（已選 ${validSelectedIds.length} / 3 名）`,
              disabled: !check.isAllowed,
              focusKey: 'request-delegate-dungeon',
              onClick: () => callbacks.onRequestDelegateDungeon?.(),
            }),
          );
        }
        dungeonCard.append(
          actionRow,
          createElement(
            'p',
            'detail-hint dungeon-delegation-note',
            canDelegate
              ? formatWording(content, 'province-dungeon-delegate-note', {
                  item: resolveHealingItemName(content),
                })
              : '通關一次後可以委任',
          ),
        );
      }
    }
    wrapper.append(dungeonCard);
  }

  return wrapper;
}

export function buildOfficerAdventureSection(
  officer: OfficerState,
  state: StrategyState,
  content: GameContent,
  strategyEngine: StrategyEngine,
  callbacks: AdventurePanelCallbacks,
): HTMLElement | null {
  const adventure = content.adventure;
  if (adventure === null) return null;

  const wrapper = createElement('div', 'adventure-detail-stack');

  const familiarityCard = createElement('div', 'action-card');
  const stage = describeFamiliarityStage(officer.familiarity, adventure.settings);
  const familiarityHeader = createElement('div', 'familiarity-header');
  familiarityHeader.append(
    createElement('h3', 'action-card-title', '熟悉度與互動'),
    createElement('span', 'familiarity-stage-badge', stage.stageLabel),
  );
  familiarityCard.append(familiarityHeader);

  const barTrack = createElement('div', 'troops-bar-track');
  const barFill = createElement('div', 'troops-bar-fill familiarity-bar-fill');
  const fillPercent = stage.maximum > 0 ? Math.round((stage.value / stage.maximum) * 100) : 0;
  barFill.style.width = `${fillPercent}%`;
  barTrack.append(barFill);

  const nextHint = stage.isMaximum
    ? `已達最高階段「${stage.stageLabel}」（${stage.value} / ${stage.maximum}）`
    : `目前 ${stage.value} / ${stage.maximum}｜下一階段「${stage.nextStageLabel}」（門檻 ${stage.nextThreshold}，還差 ${stage.remainingToNext}）`;

  familiarityCard.append(
    barTrack,
    createElement('p', 'detail-hint', nextHint),
    createElement(
      'p',
      'action-cost-line',
      formatWording(content, 'strategy-interact-cost', {
        amount: String(adventure.settings.interactionFamiliarity),
      }),
    ),
  );

  const interactCheck = strategyEngine.checkCommand(
    state,
    { kind: 'interact', officerId: officer.officerId },
    content,
  );
  if (!interactCheck.isAllowed) {
    familiarityCard.append(createElement('p', 'inline-error', interactCheck.reason));
  }
  familiarityCard.append(
    createButton({
      className: 'primary-button compact-button',
      text: `與 ${officer.name} 互動`,
      disabled: !interactCheck.isAllowed,
      focusKey: 'officer-interact',
      onClick: () => callbacks.onInteractOfficer(officer.officerId),
    }),
  );
  wrapper.append(familiarityCard);

  const skillCard = createElement('div', 'action-card');
  skillCard.append(createElement('h3', 'action-card-title', '個人技能'));
  const officerSkills = strategyEngine.listPersonalSkills(officer, content);
  if (officerSkills.length === 0) {
    skillCard.append(createElement('p', 'detail-hint', '無個人技能。'));
  } else {
    const skillList = createElement('div', 'officer-skill-list');
    for (const entry of officerSkills) {
      const skillItem = createElement(
        'div',
        `officer-skill-item ${entry.isUnlocked ? 'is-unlocked-skill' : 'is-locked-skill'}`,
      );
      const header = createElement('div', 'officer-skill-header');
      header.append(
        createElement('span', 'officer-skill-name', entry.skill.name),
        createElement('span', 'skill-cooldown-tag', `冷卻 ${entry.skill.cooldown} 次行動`),
        createElement(
          'span',
          `skill-status-badge ${entry.isUnlocked ? 'is-unlocked' : 'is-locked'}`,
          entry.isUnlocked
            ? '已解鎖'
            : `熟悉度 ${formatInteger(entry.requiredFamiliarity)} 解鎖（目前 ${formatInteger(officer.familiarity)}）`,
        ),
      );
      skillItem.append(header, createElement('p', 'detail-hint', entry.skill.description));
      skillList.append(skillItem);
    }
    skillCard.append(skillList);
  }
  wrapper.append(skillCard);

  const equipmentCard = createElement('div', 'action-card');
  const equipmentHeader = createElement('div', 'familiarity-header');
  equipmentHeader.append(
    createElement('h3', 'action-card-title', '目前裝備'),
    createButton({
      className: 'secondary-button compact-button',
      text: '開啟道具管理',
      focusKey: 'officer-open-items',
      onClick: () => callbacks.onOpenItemsForOfficer(officer.officerId),
    }),
  );
  equipmentCard.append(equipmentHeader);

  const singleItem =
    officer.equipment.singleItemId === null
      ? undefined
      : adventure.items.find((entry) => entry.id === officer.equipment.singleItemId);
  const singleRow = createElement('div', 'equipment-slot-row');
  if (singleItem === undefined) {
    singleRow.append(
      createElement('span', 'equipment-slot-label', '單體裝備：'),
      createElement('span', 'detail-hint', '無'),
    );
  } else {
    const categoryDisplay = formatItemCategory(singleItem.category);
    const isPermanent =
      singleItem.effect.kind === 'equip-abilities' && singleItem.effect.isPermanent;
    singleRow.append(
      createElement('span', 'equipment-slot-label', '單體裝備：'),
      createElement('span', `item-category-tag ${categoryDisplay.colorClass}`, categoryDisplay.label),
      createElement('span', 'equipment-item-name', `${singleItem.name}（${singleItem.description}）`),
    );
    if (isPermanent) {
      singleRow.append(createElement('span', 'permanent-lock-badge', '不可卸除'));
    } else {
      const unequipCheck = strategyEngine.checkCommand(
        state,
        { kind: 'unequip', slot: 'single', officerId: officer.officerId },
        content,
      );
      singleRow.append(
        createButton({
          className: 'secondary-button compact-button',
          text: '卸除',
          disabled: !unequipCheck.isAllowed,
          focusKey: `unequip-single-${officer.officerId}`,
          onClick: () => callbacks.onUnequipOfficer(officer.officerId, 'single'),
        }),
      );
    }
  }
  equipmentCard.append(singleRow);

  const specialItem =
    officer.equipment.specialItemId === null
      ? undefined
      : adventure.items.find((entry) => entry.id === officer.equipment.specialItemId);
  const specialRow = createElement('div', 'equipment-slot-row');
  if (specialItem === undefined) {
    specialRow.append(
      createElement('span', 'equipment-slot-label', '特殊裝備：'),
      createElement('span', 'detail-hint', '無'),
    );
  } else {
    const categoryDisplay = formatItemCategory(specialItem.category);
    const unequipCheck = strategyEngine.checkCommand(
      state,
      { kind: 'unequip', slot: 'special', officerId: officer.officerId },
      content,
    );
    specialRow.append(
      createElement('span', 'equipment-slot-label', '特殊裝備：'),
      createElement('span', `item-category-tag ${categoryDisplay.colorClass}`, categoryDisplay.label),
      createElement('span', 'equipment-item-name', `${specialItem.name}（${specialItem.description}）`),
      createButton({
        className: 'secondary-button compact-button',
        text: '卸除',
        disabled: !unequipCheck.isAllowed,
        focusKey: `unequip-special-${officer.officerId}`,
        onClick: () => callbacks.onUnequipOfficer(officer.officerId, 'special'),
      }),
    );
  }
  equipmentCard.append(specialRow);

  const permitStatus = evaluatePermitStatus(state, officer, content, strategyEngine);
  if (permitStatus.hasPermit) {
    const permitBox = createElement(
      'div',
      `permit-status-box ${permitStatus.canTrigger ? 'is-ready' : 'is-blocked'}`,
    );
    const toggleCheck = strategyEngine.checkCommand(
      state,
      {
        kind: 'set-permit-enabled',
        officerId: officer.officerId,
        isEnabled: !permitStatus.isEnabled,
      },
      content,
    );
    const permitHeader = createElement('div', 'permit-status-header');
    permitHeader.append(
      createElement(
        'span',
        'permit-status-title',
        `作戰許可證狀態：${permitStatus.isEnabled ? '已啟用' : '已停用'}`,
      ),
      createButton({
        className: 'secondary-button compact-button',
        text: permitStatus.isEnabled ? '停用許可證' : '啟用許可證',
        disabled: !toggleCheck.isAllowed,
        focusKey: `toggle-permit-${officer.officerId}`,
        onClick: () => callbacks.onTogglePermitEnabled(officer.officerId, !permitStatus.isEnabled),
      }),
    );
    permitBox.append(permitHeader, createElement('p', 'permit-status-summary', permitStatus.summaryText));
    equipmentCard.append(permitBox);
  }

  wrapper.append(equipmentCard);
  return wrapper;
}
