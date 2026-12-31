import { formatWording } from '../content/wording.ts';
import { isAdventureAvailable } from './adventure-formatters.ts';
import {
  formatInteger,
  getSurnameInitial,
  resolvePortraitAddress,
} from './battle-formatters.ts';
import { createButton, createElement, createPortraitBox } from './element-helpers.ts';
import type { StrategyScreenOptions } from './render-strategy-screen.ts';
import {
  describeTroopLimitSource,
  findLeadership, formatSharePercentage, summarizePersuasionAction } from './strategy-formatters.ts';

export function buildCaptiveDetailPanel(
  captiveId: string,
  options: StrategyScreenOptions,
): HTMLElement {
  const {
    content,
    contentAddress,
    state,
    strategyEngine,
    selectedPersuaderId,
    pendingConfirmation,
    onSelectPersuader,
    onSetPendingConfirmation,
    onConfirmPersuade,
  } = options;
  const campaign = content.campaign!;
  const captive = state.officers.find(
    (entry) => entry.officerId === captiveId && entry.status === 'captive',
  );
  const container = createElement('div', 'detail-content');
  if (captive === undefined) {
    container.append(createElement('p', 'detail-empty', '找不到此俘虜資料。'));
    return container;
  }

  const troopType = content.troopTypes.find((entry) => entry.id === captive.troopTypeId);
  const originalFaction = content.factions.find((entry) => entry.id === captive.originalFactionId);
  const character = content.characters.find((entry) => entry.id === captive.officerId);
  const portraitAddress =
    character === undefined ? null : resolvePortraitAddress(contentAddress, character.portrait);
  const captiveCost = strategyEngine.calculateOfficerCost(captive, content);

  const profileRow = createElement('div', 'detail-officer-profile');
  profileRow.append(
    createPortraitBox(
      portraitAddress,
      getSurnameInitial(captive.name, content),
      originalFaction?.color ?? '#6b6b6b',
    ),
  );
  const profileInfo = createElement('div', 'detail-officer-summary');
  profileInfo.append(
    createElement('h2', 'detail-heading', captive.name),
    createElement(
      'p',
      'detail-subtitle',
      `俘虜｜原屬：${originalFaction?.name ?? captive.originalFactionId}｜${troopType?.name ?? captive.troopTypeId}`,
    ),
    createElement(
      'p',
      'detail-meta',
      `養兵負擔 ${captiveCost}｜兵力上限 ${formatInteger(captive.troopLimit)}${describeTroopLimitSource(captive, content, strategyEngine)}`,
    ),
  );
  profileRow.append(profileInfo);
  container.append(profileRow);

  const statsGrid = createElement('dl', 'officer-stats-grid');
  const abilityItems: Array<[string, number | string]> = [
    ['攻', captive.abilities.attack],
    ['防', captive.abilities.defense],
    ['知', captive.abilities.intellect],
    ['速', captive.abilities.speed],
    [formatWording(content, 'strategy-stat-leadership'), findLeadership(content, captive.officerId) ?? '－'],
    ...(isAdventureAvailable(content) ? [['探索', captive.strategy.exploration] as [string, number]] : []),
    ['交涉', captive.strategy.negotiation],
    ['建設', captive.strategy.construction],
  ];
  for (const [label, value] of abilityItems) {
    const statCell = createElement('div', 'officer-stat-cell');
    statCell.append(
      createElement('dt', 'officer-stat-label', label),
      createElement('dd', 'officer-stat-value', String(value)),
    );
    statsGrid.append(statCell);
  }
  container.append(statsGrid);

  const persuadeCard = createElement('div', 'action-card');
  persuadeCard.append(createElement('h3', 'action-card-title', '勸誘加入'));

  const availableIds = strategyEngine.listAvailableOfficerIds(
    state,
    campaign.scenario.playerFactionId,
  );
  if (availableIds.length === 0) {
    persuadeCard.append(
      createElement('p', 'inline-error', formatWording(content, 'captive-no-persuaders')),
    );
    container.append(persuadeCard);
    return container;
  }

  const chosenPersuaderId =
    selectedPersuaderId !== null && availableIds.includes(selectedPersuaderId)
      ? selectedPersuaderId
      : availableIds[0]!;
  const persuader = state.officers.find((entry) => entry.officerId === chosenPersuaderId)!;

  const persuaderSelectLabel = createElement(
    'label',
    'persuader-label',
    formatWording(content, 'captive-select-persuader'),
  );
  persuaderSelectLabel.htmlFor = 'persuader-select';
  const select = document.createElement('select');
  select.id = 'persuader-select';
  select.className = 'text-input persuader-select';
  select.dataset['focusKey'] = 'persuader-select';
  for (const officerId of availableIds) {
    const candidate = state.officers.find((entry) => entry.officerId === officerId);
    if (candidate === undefined) continue;
    const option = document.createElement('option');
    option.value = candidate.officerId;
    option.textContent = `${candidate.name}（交涉 ${candidate.strategy.negotiation}／費用 ${formatInteger(strategyEngine.calculatePersuasionGold(candidate, content))} 金）`;
    option.selected = candidate.officerId === chosenPersuaderId;
    select.append(option);
  }
  select.addEventListener('change', () => {
    onSelectPersuader(select.value);
  });
  persuadeCard.append(persuaderSelectLabel, select);

  const preview = summarizePersuasionAction(state, persuader, captive, content, strategyEngine);
  const reductionShare = Math.max(
    0,
    Math.round((1 - preview.resultingIncomeShare) * 10000) / 10000,
  );
  const incomeChangeText =
    preview.resultingExpectedIncome !== preview.currentExpectedIncome
      ? `預計收入：+${formatInteger(preview.currentExpectedIncome)} → +${formatInteger(preview.resultingExpectedIncome)}（收入減少 ${formatSharePercentage(reductionShare)}）`
      : preview.resultingExcessCost > 0
        ? `預計收入：+${formatInteger(preview.resultingExpectedIncome)}（收入減少 ${formatSharePercentage(reductionShare)}）`
        : `預計收入維持 +${formatInteger(preview.resultingExpectedIncome)}`;
  const civilExperience = campaign.settings.civilExperience;
  persuadeCard.append(
    createElement(
      'p',
      'action-cost-line',
      formatWording(content, 'captive-persuade-cost', {
        actionPoints: String(preview.actionPointCost),
        gold: formatInteger(preview.goldCost),
        troops: formatInteger(preview.initialTroops),
        experience: formatInteger(civilExperience),
      }),
    ),
    createElement(
      'p',
      'action-cost-line',
      formatWording(content, 'captive-persuade-upkeep', {
        before: formatInteger(preview.currentTotalCost),
        after: formatInteger(preview.resultingTotalCost),
        power: formatInteger(preview.factionPower),
        income: incomeChangeText,
      }),
    ),
  );
  if (!preview.check.isAllowed) {
    persuadeCard.append(createElement('p', 'inline-error', preview.check.reason));
  }

  if (
    pendingConfirmation?.kind === 'persuade' &&
    pendingConfirmation.captiveId === captive.officerId &&
    pendingConfirmation.officerId === persuader.officerId &&
    preview.check.isAllowed
  ) {
    const confirmBox = createElement('div', 'inline-confirm-box');
    confirmBox.append(
      createElement(
        'p',
        'inline-confirm-text',
        `確定指派 ${persuader.name} 花費 ${formatInteger(preview.goldCost)} 金勸誘 ${captive.name} 加入？`,
      ),
    );
    const buttons = createElement('div', 'inline-confirm-actions');
    buttons.append(
      createButton({
        className: 'primary-button compact-button',
        text: '確認勸誘',
        focusKey: 'confirm-persuade',
        onClick: () => onConfirmPersuade(persuader.officerId, captive.officerId),
      }),
      createButton({
        className: 'secondary-button compact-button',
        text: '取消',
        focusKey: 'cancel-persuade',
        onClick: () => onSetPendingConfirmation(null),
      }),
    );
    confirmBox.append(buttons);
    persuadeCard.append(confirmBox);
  } else {
    persuadeCard.append(
      createButton({
        className: 'primary-button compact-button',
        text: '執行勸誘',
        disabled: !preview.check.isAllowed,
        focusKey: 'request-persuade',
        onClick: () =>
          onSetPendingConfirmation({
            kind: 'persuade',
            officerId: persuader.officerId,
            captiveId: captive.officerId,
          }),
      }),
    );
  }

  container.append(persuadeCard);
  return container;
}
