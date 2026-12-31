import type { ContentProblem, GameContent } from '../contracts/content.ts';
import type { OfficerState, StrategyEngine, StrategyState } from '../contracts/strategy.ts';
import { formatWording } from '../content/wording.ts';
import { isAdventureAvailable } from './adventure-formatters.ts';
import {
  formatInteger,
  getSurnameInitial,
  resolvePortraitAddress,
} from './battle-formatters.ts';
import { describeCampaignGoals } from './campaign-goals.ts';
import { createButton, createElement, createPortraitBox } from './element-helpers.ts';
import { buildMapPanel } from './render-province-map.ts';
import { buildProvinceDetailPanel, buildRearPanel } from './render-province-panel.ts';
import type { DestinationKind } from './station-targets.ts';
import {
  groupOfficersByProvince,
  isOfficerActionable,
  sortAndFilterPlayerOfficers,
  type OfficerSortMode,
} from './officer-list.ts';
import {
  buildOfficerAdventureSection,
  type AdventurePanelCallbacks,
  type AdventurePanelState,
} from './render-adventure-panels.ts';
import { buildCaptiveDetailPanel } from './render-captive-detail.ts';
import { createProblemsControl } from './render-problems-panel.ts';
import type {
  TalentPanelCallbacks,
  TalentPanelState,
} from './render-talent-panel.ts';
import {
  buildTopBarDisplay,
  describeTroopLimitSource,
  findLeadership,
  findProvinceName,
  formatOfficerStatusText,
  summarizeConstructionAction,
  summarizeReplenishAction,
  summarizeTrainingAction,
} from './strategy-formatters.ts';
import type { StrategyLogEntry } from './strategy-session.ts';

export type StrategySelection =
  | { kind: 'rear' }
  | { kind: 'province'; provinceId: string }
  | { kind: 'officer'; officerId: string }
  | { kind: 'captive'; officerId: string };

export type StrategyLeftTab = 'officers' | 'captives';

export type PendingStrategyConfirmation =
  | { kind: 'construct'; officerId: string }
  | { kind: 'scout'; provinceId: string }
  | { kind: 'train'; officerId: string }
  | { kind: 'persuade'; officerId: string; captiveId: string }
  | { kind: 'replenish-all' }
  | null;

export type StrategyScreenOptions = {
  content: GameContent;
  contentAddress: string;
  state: StrategyState;
  strategyEngine: StrategyEngine;
  logEntries: StrategyLogEntry[];
  problems: ContentProblem[];
  problemsExpanded: boolean;
  noticeMessage: string | null;
  errorMessage: string | null;
  leftTab: StrategyLeftTab;
  selection: StrategySelection;
  pickedOfficerIds: string[];
  replenishAmount: number;
  selectedPersuaderId: string | null;
  pendingConfirmation: PendingStrategyConfirmation;
  officerSortMode?: OfficerSortMode;
  showOnlyAvailableOfficers?: boolean;
  onToggleProblems: () => void;
  onReturnToTitle: () => void;
  onDismissMessages: () => void;
  onSelectLeftTab: (tab: StrategyLeftTab) => void;
  onSelectProvince: (provinceId: string) => void;
  onSelectRear: () => void;
  onSelectOfficer: (officerId: string) => void;
  onSelectCaptive: (officerId: string) => void;
  onPickOfficers: (officerIds: string[]) => void;
  onSelectDestination: (provinceId: string, destination: DestinationKind) => void;
  onOpenSiege: (provinceId: string) => void;
  onAssignWork: (kind: 'construct' | 'train', officerIds: string[]) => void;
  onReplenishOfficers: (officerIds: string[]) => void;
  onChangeReplenishAmount: (amount: number) => void;
  onSubmitReplenish: (officerId: string, troops: number) => void;
  onSelectPersuader: (officerId: string) => void;
  onSetPendingConfirmation: (confirmation: PendingStrategyConfirmation) => void;
  onConfirmConstruct: (officerId: string) => void;
  onConfirmTrain?: (officerId: string) => void;
  onConfirmPersuade: (officerId: string, captiveId: string) => void;
  onConfirmReplenishAll: () => void;
  onConfirmScout?: (provinceId: string) => void;
  onChangeOfficerSortMode?: (mode: OfficerSortMode) => void;
  onToggleOnlyAvailableOfficers?: (onlyAvailable: boolean) => void;
  onOpenSaveDialog: () => void;
  onOpenLoadDialog: () => void;
  onQuickSave?: () => void;
  onQuickLoad?: () => void;
  onRequestEndTurn: () => void;
  adventurePanelState?: AdventurePanelState;
  adventurePanelCallbacks?: AdventurePanelCallbacks;
  talentPanelState?: TalentPanelState;
  talentPanelCallbacks?: TalentPanelCallbacks;
  onOpenItemsDialog?: () => void;
  onOpenShopDialog?: () => void;
  onOpenGalleryDialog?: () => void;
};

function resolveOfficerPortrait(
  content: GameContent,
  contentAddress: string,
  officer: OfficerState,
): { portraitAddress: string | null; factionColor: string } {
  const character = content.characters.find((entry) => entry.id === officer.officerId);
  const faction = content.factions.find((entry) => entry.id === officer.factionId);
  return {
    portraitAddress:
      character === undefined ? null : resolvePortraitAddress(contentAddress, character.portrait),
    factionColor: faction?.color ?? '#6b6b6b',
  };
}

function createProvinceGroupHeader(provinceId: string, options: StrategyScreenOptions): HTMLElement {
  const { content, state, strategyEngine, selection, onSelectProvince, onSelectRear } = options;
  if (provinceId === '') {
    return createButton({
      className: `roster-group-header ${selection.kind === 'rear' ? 'is-selected' : ''}`,
      text: '後方待命',
      focusKey: 'roster-group-rear',
      ariaPressed: selection.kind === 'rear',
      onClick: onSelectRear,
    });
  }
  const summary = strategyEngine.summarizeProvince(state, provinceId, content);
  const isSelected = selection.kind === 'province' && selection.provinceId === provinceId;
  const header = createButton({
    className: `roster-group-header ${isSelected ? 'is-selected' : ''}`,
    focusKey: `roster-group-${provinceId}`,
    ariaPressed: isSelected,
    onClick: () => onSelectProvince(provinceId),
  });
  const provinceName = findProvinceName(content, provinceId);
  header.append(
    createElement(
      'strong',
      '',
      summary.isCapital
        ? formatWording(content, 'province-heading-capital', { name: provinceName })
        : provinceName,
    ),
    createElement(
      'span',
      '',
      formatWording(content, 'strategy-group-summary', {
        count: String(summary.officerIds.length),
        seats: String(summary.officerSeats),
        reserves: formatInteger(summary.reserves),
      }),
    ),
  );
  return header;
}

function buildLeftRosterPanel(options: StrategyScreenOptions): HTMLElement {
  const {
    content,
    contentAddress,
    state,
    strategyEngine,
    leftTab,
    selection,
    pendingConfirmation,
    onSelectLeftTab,
    onSelectOfficer,
    onSelectCaptive,
    onSetPendingConfirmation,
    onConfirmReplenishAll,
  } = options;
  const campaign = content.campaign!;
  const playerFactionId = campaign.scenario.playerFactionId;
  const settings = campaign.settings;

  const playerOfficers = state.officers.filter(
    (officer) => officer.factionId === playerFactionId && officer.status === 'serving',
  );
  const captives = state.officers.filter(
    (officer) => officer.factionId === playerFactionId && officer.status === 'captive',
  );

  const panel = createElement('aside', 'strategy-left-panel');
  panel.setAttribute('aria-label', formatWording(content, 'strategy-roster-panel-label'));

  const tabBar = createElement('div', 'roster-tabs');
  tabBar.setAttribute('role', 'tablist');
  tabBar.append(
    createButton({
      className: `tab-button ${leftTab === 'officers' ? 'is-active-tab' : ''}`,
      text: formatWording(content, 'strategy-officers-tab', {
        count: String(playerOfficers.length),
      }),
      focusKey: 'tab-officers',
      ariaPressed: leftTab === 'officers',
      onClick: () => onSelectLeftTab('officers'),
    }),
    createButton({
      className: `tab-button ${leftTab === 'captives' ? 'is-active-tab' : ''}`,
      text: `俘虜（${captives.length}）`,
      focusKey: 'tab-captives',
      ariaPressed: leftTab === 'captives',
      onClick: () => onSelectLeftTab('captives'),
    }),
  );
  panel.append(tabBar);

  if (leftTab === 'officers') {
    const sortMode = options.officerSortMode ?? 'availability';
    const onlyAvailable = options.showOnlyAvailableOfficers ?? false;
    const actionableCount = playerOfficers.filter((officer) =>
      isOfficerActionable(officer, state.turn),
    ).length;
    const displayedOfficers = sortAndFilterPlayerOfficers(playerOfficers, {
      currentTurn: state.turn,
      sortMode,
      onlyAvailable,
      content,
      strategyEngine,
    });

    const controlsBar = createElement('div', 'roster-controls-bar');
    const sortRow = createElement('div', 'roster-sort-row');
    sortRow.append(createElement('span', 'roster-sort-label', '排序'));
    const sortChoices: Array<{ mode: OfficerSortMode; label: string }> = [
      { mode: 'availability', label: '可行動' },
      { mode: 'troop-type', label: '兵種' },
      { mode: 'strength', label: '戰力' },
    ];
    for (const choice of sortChoices) {
      const isActive = sortMode === choice.mode;
      sortRow.append(
        createButton({
          className: `roster-sort-button ${isActive ? 'is-active' : ''}`,
          text: choice.label,
          focusKey: `officer-sort-${choice.mode}`,
          ariaPressed: isActive,
          onClick: () => options.onChangeOfficerSortMode?.(choice.mode),
        }),
      );
    }

    const filterLabel = createElement('label', 'roster-filter-toggle');
    const filterCheckbox = document.createElement('input');
    filterCheckbox.type = 'checkbox';
    filterCheckbox.checked = onlyAvailable;
    filterCheckbox.dataset['focusKey'] = 'officer-filter-available';
    filterCheckbox.addEventListener('change', () => {
      options.onToggleOnlyAvailableOfficers?.(filterCheckbox.checked);
    });
    filterLabel.append(
      filterCheckbox,
      createElement('span', 'roster-filter-text', `只看可行動（${actionableCount}）`),
    );
    controlsBar.append(sortRow, filterLabel);
    panel.append(controlsBar);

    const replenishPlan = strategyEngine.planReplenishment(state, content);
    const bulkArea = createElement('div', 'bulk-replenish-bar');
    const isPlayerActions = state.phase === 'player-actions';
    const canBulkReplenish = isPlayerActions && replenishPlan.items.length > 0;

    if (pendingConfirmation?.kind === 'replenish-all') {
      const confirmBox = createElement('div', 'inline-confirm-box');
      const description = replenishPlan.isPartial
        ? formatWording(content, 'strategy-replenish-all-partial-confirm', {
            count: String(replenishPlan.items.length),
            troops: formatInteger(replenishPlan.totalTroops),
            gold: formatInteger(replenishPlan.totalGold),
          })
        : formatWording(content, 'strategy-replenish-all-confirm', {
            count: String(replenishPlan.items.length),
            troops: formatInteger(replenishPlan.totalTroops),
            gold: formatInteger(replenishPlan.totalGold),
          });
      confirmBox.append(createElement('p', 'inline-confirm-text', description));
      const confirmButtons = createElement('div', 'inline-confirm-actions');
      confirmButtons.append(
        createButton({
          className: 'primary-button compact-button',
          text: '確認全部補滿',
          focusKey: 'confirm-replenish-all',
          onClick: onConfirmReplenishAll,
        }),
        createButton({
          className: 'secondary-button compact-button',
          text: '取消',
          focusKey: 'cancel-replenish-all',
          onClick: () => onSetPendingConfirmation(null),
        }),
      );
      confirmBox.append(confirmButtons);
      bulkArea.append(confirmBox);
    } else {
      const buttonLabel =
        replenishPlan.missingTotalTroops === 0
          ? '全部補滿（全員滿編）'
          : replenishPlan.items.length === 0
            ? '全部補滿（金錢不足）'
            : `全部補滿（+${formatInteger(replenishPlan.totalTroops)} 人／${formatInteger(replenishPlan.totalGold)} 金）`;
      bulkArea.append(
        createButton({
          className: 'secondary-button bulk-replenish-button',
          text: buttonLabel,
          disabled: !canBulkReplenish,
          focusKey: 'request-replenish-all',
          onClick: () => onSetPendingConfirmation({ kind: 'replenish-all' }),
        }),
      );
    }
    panel.append(bulkArea);

    const list = createElement('div', 'roster-scroll-list');
    if (displayedOfficers.length === 0) {
      list.append(
        createElement(
          'p',
          'roster-empty-message',
          formatWording(content, 'strategy-no-actionable-officers'),
        ),
      );
    }
    const buildOfficerCard = (officer: OfficerState): HTMLElement => {
      const isSelected = selection.kind === 'officer' && selection.officerId === officer.officerId;
      const troopType = content.troopTypes.find((entry) => entry.id === officer.troopTypeId);
      const statusText = formatOfficerStatusText(officer, state.turn, content);
      const { portraitAddress, factionColor } = resolveOfficerPortrait(content, contentAddress, officer);
      const isReady = statusText === '可行動';

      const card = createButton({
        className: `roster-card ${isSelected ? 'is-selected' : ''} ${isReady ? 'is-ready' : 'is-unavailable'}`,
        focusKey: `roster-officer-${officer.officerId}`,
        ariaPressed: isSelected,
        onClick: () => onSelectOfficer(officer.officerId),
      });
      card.append(
        createPortraitBox(portraitAddress, getSurnameInitial(officer.name, content), factionColor),
      );
      const info = createElement('div', 'roster-card-info');
      const header = createElement('div', 'roster-card-header');
      header.append(
        createElement('span', 'unit-name', officer.name),
        createElement('span', 'troop-badge', troopType?.name ?? officer.troopTypeId),
      );
      const levelText =
        officer.level >= settings.maximumLevel
          ? `等級 ${officer.level}（滿級）`
          : `等級 ${officer.level}｜經驗 ${officer.experience}/${settings.experiencePerLevel}`;
      info.append(
        header,
        createElement('div', 'roster-card-meta', levelText),
        createElement(
          'div',
          'roster-card-meta',
          `兵力 ${formatInteger(officer.troops)} / ${formatInteger(officer.troopLimit)}`,
        ),
        createElement(
          'div',
          `roster-status-tag ${isReady ? 'is-ready-tag' : 'is-busy-tag'}`,
          statusText,
        ),
      );
      card.append(info);
      return card;
    };
    const groups = groupOfficersByProvince(displayedOfficers, state, content, strategyEngine);
    for (const { provinceId, officers } of groups) {
      list.append(
        createProvinceGroupHeader(provinceId, options),
        ...officers.map(buildOfficerCard),
      );
    }
    panel.append(list);
  } else {
    const list = createElement('div', 'roster-scroll-list');
    if (captives.length === 0) {
      list.append(createElement('p', 'roster-empty-message', '目前沒有俘虜。'));
    } else {
      for (const captive of captives) {
        const isSelected = selection.kind === 'captive' && selection.officerId === captive.officerId;
        const troopType = content.troopTypes.find((entry) => entry.id === captive.troopTypeId);
        const originalFaction = content.factions.find(
          (entry) => entry.id === captive.originalFactionId,
        );
        const character = content.characters.find((entry) => entry.id === captive.officerId);
        const portraitAddress =
          character === undefined ? null : resolvePortraitAddress(contentAddress, character.portrait);
        const cost = strategyEngine.calculateOfficerCost(captive, content);

        const card = createButton({
          className: `roster-card ${isSelected ? 'is-selected' : ''}`,
          focusKey: `roster-captive-${captive.officerId}`,
          ariaPressed: isSelected,
          onClick: () => onSelectCaptive(captive.officerId),
        });
        card.append(
          createPortraitBox(
            portraitAddress,
            getSurnameInitial(captive.name, content),
            originalFaction?.color ?? '#6b6b6b',
          ),
        );
        const info = createElement('div', 'roster-card-info');
        const header = createElement('div', 'roster-card-header');
        header.append(
          createElement('span', 'unit-name', captive.name),
          createElement('span', 'troop-badge', troopType?.name ?? captive.troopTypeId),
        );
        info.append(
          header,
          createElement('div', 'roster-card-meta', `原屬：${originalFaction?.name ?? captive.originalFactionId}`),
          createElement(
            'div',
            'roster-card-meta',
            `養兵負擔 ${cost}｜兵力上限 ${formatInteger(captive.troopLimit)}`,
          ),
        );
        card.append(info);
        list.append(card);
      }
    }
    panel.append(list);
  }

  return panel;
}

function buildOfficerDetailPanel(
  officerId: string,
  options: StrategyScreenOptions,
): HTMLElement {
  const {
    content,
    contentAddress,
    state,
    strategyEngine,
    replenishAmount,
    pendingConfirmation,
    onChangeReplenishAmount,
    onSubmitReplenish,
    onSetPendingConfirmation,
    onConfirmConstruct,
  } = options;
  const campaign = content.campaign!;
  const officer = state.officers.find((entry) => entry.officerId === officerId);
  const container = createElement('div', 'detail-content');
  if (officer === undefined) {
    container.append(
      createElement('p', 'detail-empty', formatWording(content, 'strategy-officer-not-found')),
    );
    return container;
  }

  const troopType = content.troopTypes.find((entry) => entry.id === officer.troopTypeId);
  const strongAgainst =
    troopType !== undefined && troopType.strongAgainst !== ''
      ? content.troopTypes.find((entry) => entry.id === troopType.strongAgainst)?.name ?? ''
      : '';
  const cost = strategyEngine.calculateOfficerCost(officer, content);
  const statusText = formatOfficerStatusText(officer, state.turn, content);
  const { portraitAddress, factionColor } = resolveOfficerPortrait(content, contentAddress, officer);

  const profileRow = createElement('div', 'detail-officer-profile');
  profileRow.append(
    createPortraitBox(portraitAddress, getSurnameInitial(officer.name, content), factionColor),
  );
  const profileInfo = createElement('div', 'detail-officer-summary');
  profileInfo.append(
    createElement('h2', 'detail-heading', officer.name),
    createElement(
      'p',
      'detail-subtitle',
      `${troopType?.name ?? officer.troopTypeId}${strongAgainst !== '' ? `（剋制：${strongAgainst}）` : ''}｜養兵負擔 ${cost}｜${statusText}`,
    ),
    createElement(
      'p',
      'detail-meta',
      `等級 ${officer.level}｜經驗 ${officer.experience} / ${campaign.settings.experiencePerLevel}｜兵力 ${formatInteger(officer.troops)} / ${formatInteger(officer.troopLimit)}${describeTroopLimitSource(officer, content, strategyEngine)}`,
    ),
  );
  profileRow.append(profileInfo);
  container.append(profileRow);

  const effective = strategyEngine.calculateAbilities(officer, content);
  const formatAbilityValue = (base: number, total: number): string =>
    total !== base ? `${total}（+${total - base}）` : String(total);
  const statsGrid = createElement('dl', 'officer-stats-grid');
  const abilityItems: Array<[string, string]> = [
    ['攻', formatAbilityValue(officer.abilities.attack, effective.attack)],
    ['防', formatAbilityValue(officer.abilities.defense, effective.defense)],
    ['知', formatAbilityValue(officer.abilities.intellect, effective.intellect)],
    ['速', formatAbilityValue(officer.abilities.speed, effective.speed)],
    [
      formatWording(content, 'strategy-stat-leadership'),
      String(findLeadership(content, officer.officerId) ?? '－'),
    ],
    ...(isAdventureAvailable(content) ? [['探索', String(officer.strategy.exploration)] as [string, string]] : []),
    ['交涉', String(officer.strategy.negotiation)],
    ['建設', String(officer.strategy.construction)],
  ];
  for (const [label, value] of abilityItems) {
    const statCell = createElement('div', 'officer-stat-cell');
    statCell.append(
      createElement('dt', 'officer-stat-label', label),
      createElement('dd', 'officer-stat-value', value),
    );
    statsGrid.append(statCell);
  }
  container.append(statsGrid);

  const replenishCard = createElement('div', 'action-card');
  replenishCard.append(createElement('h3', 'action-card-title', '補充兵力（不消耗行動點）'));
  const missing = Math.max(0, officer.troopLimit - officer.troops);
  if (missing === 0) {
    replenishCard.append(
      createElement('p', 'detail-hint', formatWording(content, 'strategy-officer-troops-full')),
    );
  } else {
    const currentAmount = Math.max(1, Math.min(missing, replenishAmount > 0 ? replenishAmount : Math.min(100, missing)));
    const preview = summarizeReplenishAction(state, officer, currentAmount, content, strategyEngine);

    const quickRow = createElement('div', 'replenish-controls');
    const hundredTarget = Math.min(100, missing);
    quickRow.append(
      createButton({
        className: 'secondary-button compact-button',
        text: `+${hundredTarget}`,
        focusKey: 'replenish-preset-100',
        onClick: () => onChangeReplenishAmount(hundredTarget),
      }),
      createButton({
        className: 'secondary-button compact-button',
        text: `補滿（+${missing}）`,
        focusKey: 'replenish-preset-full',
        onClick: () => onChangeReplenishAmount(missing),
      }),
    );

    const numberInput = document.createElement('input');
    numberInput.type = 'number';
    numberInput.className = 'text-input replenish-number-input';
    numberInput.min = '1';
    numberInput.max = String(missing);
    numberInput.value = String(currentAmount);
    numberInput.setAttribute('aria-label', '補兵數量');
    numberInput.dataset['focusKey'] = 'replenish-amount-input';
    numberInput.addEventListener('change', () => {
      const parsed = Number.parseInt(numberInput.value, 10);
      if (Number.isFinite(parsed) && parsed > 0) {
        onChangeReplenishAmount(Math.min(missing, parsed));
      }
    });
    quickRow.append(numberInput);
    replenishCard.append(quickRow);

    replenishCard.append(
      createElement(
        'p',
        'action-cost-line',
        `花費：金錢 ${formatInteger(preview.goldCost)}、預備兵 ${formatInteger(preview.reserveTroops)} 人｜效果：兵力 ${formatInteger(officer.troops)} → ${formatInteger(preview.resultingTroops)}`,
      ),
    );
    if (!preview.check.isAllowed) {
      replenishCard.append(createElement('p', 'inline-error', preview.check.reason));
    }
    replenishCard.append(
      createButton({
        className: 'primary-button compact-button',
        text: `確認補兵（+${formatInteger(preview.troopsToAdd)} 人／${formatInteger(preview.goldCost)} 金）`,
        disabled: !preview.check.isAllowed,
        focusKey: 'confirm-replenish',
        onClick: () => onSubmitReplenish(officer.officerId, preview.troopsToAdd),
      }),
    );
  }
  container.append(replenishCard);

  const trainCard = createElement('div', 'action-card');
  trainCard.append(createElement('h3', 'action-card-title', '鍛鍊'));
  const trainingPreview = summarizeTrainingAction(state, officer, content, strategyEngine);
  trainCard.append(
    createElement(
      'p',
      'action-cost-line',
      `花費：${trainingPreview.actionPointCost} 點行動、金錢 ${formatInteger(trainingPreview.goldCost)}｜效果：獲得 ${formatInteger(trainingPreview.experienceGain)} 經驗值`,
    ),
    createElement(
      'p',
      'detail-hint',
      trainingPreview.isMaximumLevel
        ? `目前等級 ${trainingPreview.currentLevel}（已達等級上限 ${trainingPreview.maximumLevel}）`
        : `目前經驗 ${formatInteger(trainingPreview.currentExperience)} / ${formatInteger(trainingPreview.experiencePerLevel)}｜距離升級還差 ${formatInteger(trainingPreview.remainingToNextLevel)} 經驗值`,
    ),
  );
  if (!trainingPreview.check.isAllowed) {
    trainCard.append(createElement('p', 'inline-error', trainingPreview.check.reason));
  }
  if (
    pendingConfirmation?.kind === 'train' &&
    pendingConfirmation.officerId === officer.officerId &&
    trainingPreview.check.isAllowed
  ) {
    const confirmBox = createElement('div', 'inline-confirm-box');
    confirmBox.append(
      createElement(
        'p',
        'inline-confirm-text',
        `確定讓 ${officer.name} 進行鍛鍊？（花費 1 點行動、${formatInteger(trainingPreview.goldCost)} 金，獲得 ${formatInteger(trainingPreview.experienceGain)} 經驗值）`,
      ),
    );
    const buttons = createElement('div', 'inline-confirm-actions');
    buttons.append(
      createButton({
        className: 'primary-button compact-button',
        text: '確認鍛鍊',
        focusKey: 'confirm-train',
        onClick: () => options.onConfirmTrain?.(officer.officerId),
      }),
      createButton({
        className: 'secondary-button compact-button',
        text: '取消',
        focusKey: 'cancel-train',
        onClick: () => onSetPendingConfirmation(null),
      }),
    );
    confirmBox.append(buttons);
    trainCard.append(confirmBox);
  } else {
    trainCard.append(
      createButton({
        className: 'primary-button compact-button',
        text: '執行鍛鍊',
        disabled: !trainingPreview.check.isAllowed,
        focusKey: 'request-train',
        onClick: () =>
          onSetPendingConfirmation({ kind: 'train', officerId: officer.officerId }),
      }),
    );
  }
  container.append(trainCard);

  const constructCard = createElement('div', 'action-card');
  constructCard.append(createElement('h3', 'action-card-title', '內政建設'));
  const constructionPreview = summarizeConstructionAction(state, officer, content, strategyEngine);
  constructCard.append(
    createElement(
      'p',
      'action-cost-line',
      formatWording(content, 'strategy-construct-cost', {
        actionPoints: String(constructionPreview.actionPointCost),
        gold: formatInteger(constructionPreview.goldCost),
        power: String(constructionPreview.powerGain),
        experience: formatInteger(constructionPreview.civilExperience),
      }),
    ),
  );
  if (!constructionPreview.check.isAllowed) {
    constructCard.append(createElement('p', 'inline-error', constructionPreview.check.reason));
  }
  if (
    pendingConfirmation?.kind === 'construct' &&
    pendingConfirmation.officerId === officer.officerId &&
    constructionPreview.check.isAllowed
  ) {
    const confirmBox = createElement('div', 'inline-confirm-box');
    confirmBox.append(
      createElement(
        'p',
        'inline-confirm-text',
        formatWording(content, 'strategy-construct-confirm', {
          name: officer.name,
          gold: formatInteger(constructionPreview.goldCost),
          power: String(constructionPreview.powerGain),
        }),
      ),
    );
    const buttons = createElement('div', 'inline-confirm-actions');
    buttons.append(
      createButton({
        className: 'primary-button compact-button',
        text: '確認建設',
        focusKey: 'confirm-construct',
        onClick: () => onConfirmConstruct(officer.officerId),
      }),
      createButton({
        className: 'secondary-button compact-button',
        text: '取消',
        focusKey: 'cancel-construct',
        onClick: () => onSetPendingConfirmation(null),
      }),
    );
    confirmBox.append(buttons);
    constructCard.append(confirmBox);
  } else {
    constructCard.append(
      createButton({
        className: 'primary-button compact-button',
        text: '執行建設',
        disabled: !constructionPreview.check.isAllowed,
        focusKey: 'request-construct',
        onClick: () =>
          onSetPendingConfirmation({ kind: 'construct', officerId: officer.officerId }),
      }),
    );
  }
  container.append(constructCard);

  if (options.adventurePanelCallbacks !== undefined) {
    const officerAdventure = buildOfficerAdventureSection(
      officer,
      state,
      content,
      strategyEngine,
      options.adventurePanelCallbacks,
    );
    if (officerAdventure !== null) container.append(officerAdventure);
  }
  return container;
}

function createMetricWithTooltip(
  name: string,
  extraClass: string,
  text: string,
  explanation: string,
): HTMLElement {
  const wrapper = createElement('span', 'upkeep-metric-wrapper');
  const trigger = createElement('span', `metric-pill upkeep-metric-trigger ${extraClass}`, text);
  trigger.tabIndex = 0;
  trigger.title = explanation;
  trigger.setAttribute('aria-describedby', `${name}-metric-tooltip`);
  const tooltip = createElement('span', 'metric-tooltip', explanation);
  tooltip.id = `${name}-metric-tooltip`;
  tooltip.setAttribute('role', 'tooltip');
  wrapper.append(trigger, tooltip);
  return wrapper;
}

export function renderStrategyScreen(
  container: HTMLElement,
  options: StrategyScreenOptions,
): HTMLElement {
  const {
    content,
    state,
    strategyEngine,
    logEntries,
    problems,
    problemsExpanded,
    noticeMessage,
    errorMessage,
    selection,
    onToggleProblems,
    onReturnToTitle,
    onDismissMessages,
    onOpenSaveDialog,
    onOpenLoadDialog,
    onRequestEndTurn,
  } = options;
  const campaign = content.campaign!;
  const topDisplay = buildTopBarDisplay(state, content, strategyEngine);

  const shell = createElement('div', 'game-shell strategy-shell');

  const topBar = createElement('header', 'top-bar strategy-top-bar');
  const headingGroup = createElement('div', 'heading-group');
  headingGroup.append(
    createElement('span', 'emblem-mark'),
    createElement('h1', 'screen-title', campaign.scenario.name),
  );
  topBar.append(headingGroup);

  const metricsBar = createElement('div', 'strategy-metrics-bar');
  metricsBar.append(
    createElement('span', 'metric-pill metric-turn', topDisplay.turnText),
    createMetricWithTooltip(
      'action-point',
      'metric-action',
      topDisplay.actionPointsText,
      topDisplay.actionPointsHintText,
    ),
    createElement('span', 'metric-pill', topDisplay.goldText),
  );
  if (topDisplay.spiritStoneText !== null) {
    metricsBar.append(createElement('span', 'metric-pill metric-spirit-stone', topDisplay.spiritStoneText));
  }
  metricsBar.append(
    createMetricWithTooltip(
      'upkeep',
      topDisplay.isCostExceeded ? 'metric-warning' : '',
      topDisplay.costText,
      topDisplay.costTooltipText,
    ),
    createElement('span', 'metric-pill', topDisplay.incomeText),
  );
  if (topDisplay.costWarningText !== null) {
    const warning = createElement('span', 'cost-warning-pill', topDisplay.costWarningText);
    warning.setAttribute('role', 'status');
    metricsBar.append(warning);
  }
  const goals = describeCampaignGoals(content, state);
  for (const goalText of [goals.progressText, goals.protectionText]) {
    if (goalText !== null) metricsBar.append(createElement('span', 'metric-pill metric-goal', goalText));
  }
  topBar.append(metricsBar);

  const topControls = createElement('div', 'top-controls');
  const problemsControl = createProblemsControl(problems, problemsExpanded, onToggleProblems);
  if (problemsControl !== null) {
    topControls.append(problemsControl);
  }
  topControls.append(
    createButton({
      className: 'secondary-button compact-button',
      text: '標題',
      focusKey: 'strategy-return-title',
      onClick: onReturnToTitle,
    }),
  );
  topBar.append(topControls);
  shell.append(topBar);

  const middleGrid = createElement('div', 'strategy-main-grid');
  middleGrid.append(buildLeftRosterPanel(options));

  const centerColumn = createElement('div', 'strategy-center-column');
  if (errorMessage !== null || noticeMessage !== null) {
    const banner = createElement(
      'div',
      errorMessage !== null ? 'strategy-message-banner is-error' : 'strategy-message-banner is-notice',
    );
    banner.setAttribute('role', errorMessage !== null ? 'alert' : 'status');
    banner.append(
      createElement('span', 'strategy-message-text', errorMessage ?? noticeMessage ?? ''),
      createButton({
        className: 'secondary-button compact-button',
        text: '關閉',
        focusKey: 'dismiss-strategy-message',
        onClick: onDismissMessages,
      }),
    );
    centerColumn.append(banner);
  }
  centerColumn.append(buildMapPanel(options));
  middleGrid.append(centerColumn);

  const rightPanel = createElement('aside', 'strategy-right-panel');
  rightPanel.setAttribute('aria-label', '詳細資料與行動面板');
  rightPanel.dataset['scrollScope'] = JSON.stringify(selection);
  if (selection.kind === 'rear') {
    rightPanel.append(buildRearPanel(options));
  } else if (selection.kind === 'province') {
    rightPanel.append(buildProvinceDetailPanel(selection.provinceId, options));
  } else if (selection.kind === 'officer') {
    rightPanel.append(buildOfficerDetailPanel(selection.officerId, options));
  } else {
    rightPanel.append(buildCaptiveDetailPanel(selection.officerId, options));
  }
  middleGrid.append(rightPanel);
  shell.append(middleGrid);

  const bottomBar = createElement('footer', 'strategy-bottom-bar');
  const logPanel = createElement('section', 'strategy-log-panel');
  logPanel.setAttribute('aria-label', '最近事件紀錄');
  logPanel.append(createElement('h2', 'panel-heading', '事件紀錄'));
  const logList = createElement('ol', 'strategy-log-list');
  logList.setAttribute('aria-live', 'polite');
  if (logEntries.length === 0) {
    logList.append(createElement('li', 'battle-log-empty', '尚無事件紀錄。'));
  } else {
    for (let index = 0; index < logEntries.length; index += 1) {
      const entry = logEntries[index]!;
      logList.append(
        createElement(
          'li',
          `battle-log-item ${index === 0 ? 'is-latest-log' : ''}`,
          entry.text,
        ),
      );
    }
  }
  logPanel.append(logList);

  const bottomActions = createElement('div', 'strategy-bottom-actions');
  const canSave = state.phase === 'player-actions';
  if (content.adventure !== null) {
    bottomActions.append(
      createButton({ className: 'secondary-button', text: '道具', disabled: !canSave, focusKey: 'strategy-items', onClick: () => options.onOpenItemsDialog?.() }),
      createButton({ className: 'secondary-button', text: '商店', disabled: !canSave, focusKey: 'strategy-shop', onClick: () => options.onOpenShopDialog?.() }),
      createButton({ className: 'secondary-button', text: '圖鑑', focusKey: 'strategy-gallery', onClick: () => options.onOpenGalleryDialog?.() }),
    );
  }
  bottomActions.append(
    createButton({ className: 'secondary-button save-action', text: '存檔', disabled: !canSave, focusKey: 'strategy-save', onClick: onOpenSaveDialog }),
    createButton({ className: 'secondary-button save-action', text: '讀檔', focusKey: 'strategy-load', onClick: onOpenLoadDialog }),
    createButton({ className: 'secondary-button save-action', text: '快存 F5', ariaLabel: '快速存檔', focusKey: 'strategy-quick-save', onClick: () => options.onQuickSave?.() }),
    createButton({ className: 'secondary-button save-action', text: '快讀 F6', ariaLabel: '快速讀檔', focusKey: 'strategy-quick-load', onClick: () => options.onQuickLoad?.() }),
    createButton({ className: 'primary-button end-turn-button', text: '結束回合', disabled: state.phase !== 'player-actions', focusKey: 'strategy-end-turn', onClick: onRequestEndTurn }),
  );
  bottomBar.append(logPanel, bottomActions);
  shell.append(bottomBar);

  container.replaceChildren(shell);
  return shell;
}
