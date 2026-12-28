import type { GameContent } from '../contracts/content.ts';
import type { StrategyEngine, StrategyState } from '../contracts/strategy.ts';
import { formatInteger } from './battle-formatters.ts';
import { createButton, createElement } from './element-helpers.ts';
import { formatSharePercentage } from './strategy-formatters.ts';

export type TalentPanelState = {
  selectedSearcherId: string | null;
  confirmingSearch: boolean;
};

export type TalentPanelCallbacks = {
  onSelectSearcher: (officerId: string) => void;
  onRequestSearch: () => void;
  onCancelSearch: () => void;
  onConfirmSearch: (provinceId: string, officerId: string) => void;
};

export function buildProvinceTalentSection(
  provinceId: string,
  state: StrategyState,
  content: GameContent,
  strategyEngine: StrategyEngine,
  panelState: TalentPanelState,
  callbacks: TalentPanelCallbacks,
): HTMLElement {
  const campaign = content.campaign!;
  const playerFactionId = campaign.scenario.playerFactionId;
  const province = campaign.scenario.provinces.find((entry) => entry.id === provinceId);
  const provinceName = province?.name ?? provinceId;
  const availableIds = strategyEngine
    .listAvailableOfficerIds(state, playerFactionId)
    .filter((id) => state.officers.some((entry) => entry.officerId === id && entry.locationProvinceId === provinceId));
  const talentCount = strategyEngine.countTalents(state, provinceId);
  const totalTalents = talentCount.settled + talentCount.roaming;

  const civilExperience = campaign.settings.civilExperience;
  const talentCard = createElement('div', 'action-card talent-search-card');
  talentCard.append(
    createElement('h3', 'action-card-title', '尋才'),
    createElement(
      'p',
      'action-cost-line',
      `花費：1 點行動、金錢 0｜在領國尋找並登用在野人才，執行武將得到 ${formatInteger(civilExperience)} 經驗值`,
    ),
    createElement(
      'p',
      'detail-hint talent-count-line',
      `在野人才：固定人才 ${talentCount.settled} 名、流動人才 ${talentCount.roaming} 名`,
    ),
  );

  if (availableIds.length > 0) {
    const selectedSearcherId =
      panelState.selectedSearcherId !== null && availableIds.includes(panelState.selectedSearcherId)
        ? panelState.selectedSearcherId
        : availableIds[0]!;
    const selectedSearcher = state.officers.find(
      (entry) => entry.officerId === selectedSearcherId,
    )!;

    const picker = createElement('div', 'compact-officer-picker');
    for (const officerId of availableIds) {
      const officer = state.officers.find((entry) => entry.officerId === officerId);
      if (officer === undefined) continue;
      const chance = strategyEngine.calculateTalentChance(officer, content);
      const isSelected = officerId === selectedSearcherId;
      const button = createButton({
        className: `compact-picker-button ${isSelected ? 'is-selected' : ''}`,
        focusKey: `talent-officer-${officerId}`,
        ariaPressed: isSelected,
        onClick: () => callbacks.onSelectSearcher(officerId),
      });
      button.append(
        createElement('span', 'compact-picker-name', officer.name),
        createElement(
          'span',
          'compact-picker-meta',
          `交涉 ${officer.strategy.negotiation}｜登用機率 ${formatSharePercentage(chance)}`,
        ),
      );
      picker.append(button);
    }
    talentCard.append(picker);

    const check = strategyEngine.checkCommand(
      state,
      { kind: 'search-talent', provinceId, officerId: selectedSearcher.officerId },
      content,
    );
    if (!check.isAllowed) {
      talentCard.append(createElement('p', 'inline-error', check.reason));
    }

    if (panelState.confirmingSearch && check.isAllowed) {
      const chance = strategyEngine.calculateTalentChance(selectedSearcher, content);
      const confirmBox = createElement('div', 'inline-confirm-box');
      confirmBox.append(
        createElement(
          'p',
          'inline-confirm-text',
          `確定指派 ${selectedSearcher.name} 在「${provinceName}」尋才？（消耗 1 點行動，登用機率 ${formatSharePercentage(chance)}）`,
        ),
      );
      const buttons = createElement('div', 'inline-confirm-actions');
      buttons.append(
        createButton({
          className: 'primary-button compact-button',
          text: '確認尋才',
          focusKey: 'confirm-search-talent',
          onClick: () => callbacks.onConfirmSearch(provinceId, selectedSearcher.officerId),
        }),
        createButton({
          className: 'secondary-button compact-button',
          text: '取消',
          focusKey: 'cancel-search-talent',
          onClick: callbacks.onCancelSearch,
        }),
      );
      confirmBox.append(buttons);
      talentCard.append(confirmBox);
    } else {
      talentCard.append(
        createButton({
          className: 'primary-button compact-button',
          text: `派遣 ${selectedSearcher.name} 尋才`,
          disabled: !check.isAllowed,
          focusKey: 'request-search-talent',
          onClick: callbacks.onRequestSearch,
        }),
      );
    }
  } else {
    const disabledReason =
      totalTalents <= 0 ? '這裡目前沒有在野人才。' : '這座城沒有可派遣尋才的武將。';
    talentCard.append(
      createElement('p', 'inline-error', disabledReason),
      createButton({
        className: 'primary-button compact-button',
        text: '執行尋才',
        disabled: true,
        focusKey: 'request-search-talent',
      }),
    );
  }

  return talentCard;
}
