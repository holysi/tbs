import type { GameContent } from '../contracts/content.ts';
import type { StrategyEngine, StrategyState } from '../contracts/strategy.ts';
import { formatWording } from '../content/wording.ts';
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
    createElement('h3', 'action-card-title', formatWording(content, 'talent-search-title')),
    createElement(
      'p',
      'action-cost-line',
      formatWording(content, 'talent-search-cost', {
        experience: formatInteger(civilExperience),
      }),
    ),
    createElement(
      'p',
      'detail-hint talent-count-line',
      formatWording(content, 'talent-pool-count', {
        settled: String(talentCount.settled),
        roaming: String(talentCount.roaming),
      }),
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
          formatWording(content, 'talent-searcher-meta', {
            negotiation: String(officer.strategy.negotiation),
            chance: formatSharePercentage(chance),
          }),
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
          formatWording(content, 'talent-search-confirm', {
            name: selectedSearcher.name,
            province: provinceName,
            chance: formatSharePercentage(chance),
          }),
        ),
      );
      const buttons = createElement('div', 'inline-confirm-actions');
      buttons.append(
        createButton({
          className: 'primary-button compact-button',
          text: formatWording(content, 'talent-search-confirm-button'),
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
          text: formatWording(content, 'talent-search-button', { name: selectedSearcher.name }),
          disabled: !check.isAllowed,
          focusKey: 'request-search-talent',
          onClick: callbacks.onRequestSearch,
        }),
      );
    }
  } else {
    const disabledReason =
      totalTalents <= 0
        ? formatWording(content, 'rule-no-talent')
        : formatWording(content, 'talent-no-searchers');
    talentCard.append(
      createElement('p', 'inline-error', disabledReason),
      createButton({
        className: 'primary-button compact-button',
        text: formatWording(content, 'talent-search-unavailable-button'),
        disabled: true,
        focusKey: 'request-search-talent',
      }),
    );
  }

  return talentCard;
}
