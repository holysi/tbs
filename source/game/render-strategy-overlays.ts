import type { GameContent } from '../contracts/content.ts';
import type { StrategyEngine, StrategyState } from '../contracts/strategy.ts';
import {
  formatInteger,
  getSurnameInitial,
  resolvePortraitAddress,
} from './battle-formatters.ts';
import type { ActiveDialogueView } from './dialogue-state.ts';
import {
  describeDefeatedEnemies,
  formatDungeonGrowthText,
  type DungeonResultSummary,
} from './duel-formatters.ts';
import { createButton, createElement, createPortraitBox } from './element-helpers.ts';
import { calculateCombinedStrength } from './strategy-formatters.ts';

export type DialogueOverlayOptions = {
  content: GameContent;
  contentAddress: string;
  dialogue: ActiveDialogueView;
  onAdvance: () => void;
  onSkip: () => void;
};

export type EnemySummaryOverlayOptions = {
  turn: number;
  lines: string[];
  onClose: () => void;
};

export type DefenderChoiceOverlayOptions = {
  content: GameContent;
  contentAddress: string;
  state: StrategyState;
  strategyEngine: StrategyEngine;
  selectedDefenderIds: string[];
  confirmingAbandon: boolean;
  errorMessage: string | null;
  onToggleDefender: (officerId: string) => void;
  onReplenishDefenders: () => void;
  onConfirmDefend: () => void;
  onRequestAbandon: () => void;
  onCancelAbandon: () => void;
  onConfirmAbandon: () => void;
};

export type EndTurnConfirmOverlayOptions = {
  remainingActionPoints: number;
  onConfirm: () => void;
  onCancel: () => void;
};

export type TalentRecruitedOverlayOptions = {
  content: GameContent;
  contentAddress: string;
  state: StrategyState;
  provinceId: string;
  searcherId: string;
  officerId: string;
  isRoaming: boolean;
  onClose: () => void;
};

export type DungeonSettlementOverlayOptions = {
  summary: DungeonResultSummary;
  logLines: string[];
  onClose: () => void;
};

export function createDialogueOverlay(options: DialogueOverlayOptions): HTMLElement {
  const { content, contentAddress, dialogue, onAdvance, onSkip } = options;
  const backdrop = createElement('div', 'modal-backdrop dialogue-backdrop');
  const dialog = createElement('div', 'modal-dialog dialogue-dialog');
  dialog.setAttribute('role', 'dialog');
  dialog.setAttribute('aria-modal', 'true');
  dialog.setAttribute('aria-label', dialogue.title !== '' ? dialogue.title : '劇情對話');

  const topRow = createElement('div', 'dialogue-header');
  topRow.append(
    createElement('span', 'dialogue-event-title', dialogue.title !== '' ? dialogue.title : '事件對話'),
    createElement('span', 'dialogue-progress', `${dialogue.lineNumber} / ${dialogue.totalLines}`),
  );
  dialog.append(topRow);

  const body = createElement('div', dialogue.isNarration ? 'dialogue-body is-narration' : 'dialogue-body');
  body.addEventListener('click', () => {
    onAdvance();
  });

  if (!dialogue.isNarration) {
    const character = content.characters.find((entry) => entry.id === dialogue.line.characterId);
    const faction =
      character === undefined
        ? undefined
        : content.factions.find((entry) => entry.id === character.factionId);
    const portraitAddress =
      character === undefined ? null : resolvePortraitAddress(contentAddress, character.portrait);
    const speakerLabel = dialogue.line.speakerName || character?.name || dialogue.line.characterId;
    body.append(
      createPortraitBox(
        portraitAddress,
        getSurnameInitial(speakerLabel),
        faction?.color ?? '#6b6b6b',
      ),
    );
  }

  const speechColumn = createElement('div', 'dialogue-speech-column');
  if (!dialogue.isNarration || dialogue.line.speakerName.trim() !== '') {
    speechColumn.append(createElement('div', 'dialogue-speaker', dialogue.line.speakerName));
  }
  speechColumn.append(createElement('p', 'dialogue-text', dialogue.line.text));
  body.append(speechColumn);
  dialog.append(body);

  const footer = createElement('div', 'dialogue-footer');
  footer.append(
    createElement('span', 'dialogue-hint', '按 Enter、空白鍵或點擊對話框繼續；按 Esc 可略過。'),
  );
  const actions = createElement('div', 'modal-actions');
  actions.append(
    createButton({
      className: 'secondary-button',
      text: '略過對話',
      focusKey: 'dialogue-skip',
      onClick: onSkip,
    }),
    createButton({
      className: 'primary-button',
      text: dialogue.isLastLine ? '完成' : '下一句',
      focusKey: 'dialogue-advance',
      onClick: onAdvance,
    }),
  );
  footer.append(actions);
  dialog.append(footer);
  backdrop.append(dialog);
  return backdrop;
}

export function createEnemySummaryOverlay(options: EnemySummaryOverlayOptions): HTMLElement {
  const { turn, lines, onClose } = options;
  const backdrop = createElement('div', 'modal-backdrop');
  const dialog = createElement('div', 'modal-dialog summary-dialog');
  dialog.setAttribute('role', 'dialog');
  dialog.setAttribute('aria-modal', 'true');
  dialog.setAttribute('aria-label', '敵方行動摘要');

  dialog.append(
    createElement('h2', 'modal-title', `第 ${turn} 回合開始｜敵方行動摘要`),
    createElement('p', 'modal-subtitle', '上一回合結束後的局勢變化如下：'),
  );

  const list = createElement('ul', 'summary-event-list');
  for (const line of lines) {
    list.append(createElement('li', 'summary-event-item', line));
  }
  dialog.append(list);

  const actions = createElement('div', 'modal-actions');
  actions.append(
    createButton({
      className: 'primary-button',
      text: '知道了',
      focusKey: 'enemy-summary-close',
      onClick: onClose,
    }),
  );
  dialog.append(actions);
  backdrop.append(dialog);
  return backdrop;
}

function createEmergencyReplenishBox(options: DefenderChoiceOverlayOptions): HTMLElement {
  const { content, state, strategyEngine, selectedDefenderIds, onReplenishDefenders } = options;
  const { scenario, settings } = content.campaign!;
  const plan = strategyEngine.planReplenishment(state, content, selectedDefenderIds);
  const gold = state.factions.find((entry) => entry.factionId === scenario.playerFactionId)?.gold ?? 0;
  const box = createElement('div', 'emergency-replenish-box');
  let message = `已選武將缺 ${formatInteger(plan.missingTotalTroops)} 人。`;
  if (selectedDefenderIds.length === 0) message = '請先選擇防守武將。';
  else if (plan.missingTotalTroops === 0) message = '已選武將兵力已滿，不需要補兵。';
  else if (plan.items.length === 0) message += '金錢不足，無法補兵。';
  else if (plan.isPartial) message += `金錢有限，只能補 ${formatInteger(plan.totalTroops)} 人。`;
  const text = createElement('div', 'emergency-replenish-text');
  text.append(
    createElement(
      'strong',
      '',
      `緊急補充兵員（費用是平時的 ${settings.emergencyReplenishPriceMultiplier} 倍，持有 ${formatInteger(gold)} 金）`,
    ),
    createElement('span', '', message),
  );
  box.append(
    text,
    createButton({
      className: 'secondary-button',
      text:
        plan.items.length === 0
          ? '緊急補兵'
          : `緊急補兵 +${formatInteger(plan.totalTroops)} 人／${formatInteger(plan.totalGold)} 金`,
      disabled: plan.items.length === 0,
      focusKey: 'defender-replenish',
      onClick: onReplenishDefenders,
    }),
  );
  return box;
}

export function createDefenderChoiceOverlay(options: DefenderChoiceOverlayOptions): HTMLElement {
  const {
    content,
    contentAddress,
    state,
    strategyEngine,
    selectedDefenderIds,
    confirmingAbandon,
    errorMessage,
    onToggleDefender,
    onConfirmDefend,
    onRequestAbandon,
    onCancelAbandon,
    onConfirmAbandon,
  } = options;

  const backdrop = createElement('div', 'modal-backdrop');
  const dialog = createElement('div', 'modal-dialog defender-dialog');
  dialog.setAttribute('role', 'dialog');
  dialog.setAttribute('aria-modal', 'true');
  dialog.setAttribute('aria-label', '防守領國');

  const pending = state.pendingBattle;
  const campaign = content.campaign;
  if (pending === null || campaign === null) {
    return backdrop;
  }

  const province = campaign.scenario.provinces.find((entry) => entry.id === pending.provinceId);
  const attackerFaction = content.factions.find((entry) => entry.id === pending.attackerFactionId);
  const attackerStrength = calculateCombinedStrength(state.officers, pending.attackerIds, content, strategyEngine);
  const selectedStrength = calculateCombinedStrength(state.officers, selectedDefenderIds, content, strategyEngine);
  const defenderChoices = strategyEngine.listDefenderChoices(
    state,
    campaign.scenario.playerFactionId,
  );
  const hasTiredChoices = defenderChoices.some((choice) => choice.isTired);
  const maximumUnits = content.battleSettings.maximumUnitsPerSide;

  dialog.append(
    createElement('h2', 'modal-title', '領國遭受進攻！'),
    createElement(
      'p',
      'modal-subtitle',
      `${attackerFaction?.name ?? pending.attackerFactionId}向我方「${province?.name ?? pending.provinceId}」發動進攻。`,
    ),
  );

  const comparison = createElement('div', 'strength-comparison-box');
  comparison.append(
    createElement(
      'div',
      'strength-column',
      `敵方進攻部隊（${pending.attackerIds.length} 隊）戰力：${formatInteger(attackerStrength)}`,
    ),
    createElement(
      'div',
      'strength-column',
      `我方已選防守（${selectedDefenderIds.length} / ${maximumUnits} 名）戰力：${formatInteger(selectedStrength)}`,
    ),
  );
  dialog.append(comparison);

  const attackerListText = pending.attackerIds
    .map((officerId) => {
      const officer = state.officers.find((entry) => entry.officerId === officerId);
      if (officer === undefined) return officerId;
      const troopName =
        content.troopTypes.find((entry) => entry.id === officer.troopTypeId)?.name ??
        officer.troopTypeId;
      return `${officer.name}（${troopName} ${formatInteger(officer.troops)} 人）`;
    })
    .join('、');
  dialog.append(createElement('p', 'defender-enemy-roster', `敵方陣容：${attackerListText}`));

  if (hasTiredChoices) {
    dialog.append(
      createElement(
        'p',
        'tired-notice-banner',
        '標示「疲勞」的武將本回合已行動，參加防守後，下回合必須休息。',
      ),
    );
  }

  if (errorMessage !== null) {
    const errorBanner = createElement('p', 'inline-error', errorMessage);
    errorBanner.setAttribute('role', 'alert');
    dialog.append(errorBanner);
  }

  if (confirmingAbandon) {
    const confirmBox = createElement('div', 'confirm-warning-box');
    confirmBox.append(
      createElement(
        'p',
        'confirm-warning-text',
        `確定要放棄「${province?.name ?? pending.provinceId}」嗎？放棄後將直接失守，我方國力將減少 ${campaign.settings.powerPerProvince}。`,
      ),
    );
    const confirmActions = createElement('div', 'modal-actions');
    confirmActions.append(
      createButton({
        className: 'secondary-button',
        text: '返回選擇武將',
        focusKey: 'abandon-cancel',
        onClick: onCancelAbandon,
      }),
      createButton({
        className: 'danger-button',
        text: '確認放棄領國',
        focusKey: 'abandon-confirm',
        onClick: onConfirmAbandon,
      }),
    );
    confirmBox.append(confirmActions);
    dialog.append(confirmBox);
    backdrop.append(dialog);
    return backdrop;
  }

  const pickerList = createElement('div', 'officer-picker-list');
  if (defenderChoices.length === 0) {
    pickerList.append(
      createElement('p', 'detail-hint', '目前沒有可出戰防守的武將，僅能放棄領國。'),
    );
  }
  for (const choice of defenderChoices) {
    const officerId = choice.officerId;
    const officer = state.officers.find((entry) => entry.officerId === officerId);
    if (officer === undefined) continue;
    const isSelected = selectedDefenderIds.includes(officerId);
    const troopType = content.troopTypes.find((entry) => entry.id === officer.troopTypeId);
    const character = content.characters.find((entry) => entry.id === officer.officerId);
    const faction = content.factions.find((entry) => entry.id === officer.factionId);
    const portraitAddress =
      character === undefined ? null : resolvePortraitAddress(contentAddress, character.portrait);
    const disabledByLimit = !isSelected && selectedDefenderIds.length >= maximumUnits;

    const optionButton = createButton({
      className: `officer-picker-item ${isSelected ? 'is-selected' : ''} ${choice.isTired ? 'is-tired' : ''}`,
      disabled: disabledByLimit,
      focusKey: `defender-option-${officerId}`,
      ariaPressed: isSelected,
      onClick: () => onToggleDefender(officerId),
    });
    optionButton.append(
      createPortraitBox(
        portraitAddress,
        getSurnameInitial(officer.name),
        faction?.color ?? '#6b6b6b',
      ),
    );
    const details = createElement('div', 'officer-picker-details');
    const nameRow = createElement('div', 'officer-picker-name-row');
    nameRow.append(
      createElement('span', 'officer-picker-name', `${officer.name}（${troopType?.name ?? ''}）`),
    );
    if (choice.isTired) {
      nameRow.append(createElement('span', 'tired-badge', '疲勞'));
    }
    if (choice.needsTroops) {
      nameRow.append(createElement('span', 'tired-badge', '需補兵才能出戰'));
    }
    details.append(
      nameRow,
      createElement(
        'div',
        'officer-picker-meta',
        `兵力 ${formatInteger(officer.troops)} / ${formatInteger(officer.troopLimit)}｜戰力 ${formatInteger(strategyEngine.calculateOfficerStrength(officer, content))}`,
      ),
    );
    if (choice.isTired) {
      details.append(
        createElement('div', 'officer-picker-tired-note', '參加防守後，下回合必須休息'),
      );
    }
    optionButton.append(
      details,
      createElement('span', 'officer-picker-tag', isSelected ? '已選取' : '選擇'),
    );
    pickerList.append(optionButton);
  }
  dialog.append(pickerList);
  dialog.append(createEmergencyReplenishBox(options));

  const check = strategyEngine.checkCommand(
    state,
    { kind: 'choose-defenders', officerIds: selectedDefenderIds },
    content,
  );
  if (!check.isAllowed) {
    dialog.append(createElement('p', 'inline-error', check.reason));
  }

  const actions = createElement('div', 'modal-actions');
  actions.append(
    createButton({
      className: 'danger-button',
      text: '放棄領國',
      focusKey: 'defender-abandon',
      onClick: onRequestAbandon,
    }),
    createButton({
      className: 'primary-button',
      text: '出戰防守',
      focusKey: 'defender-confirm',
      disabled: selectedDefenderIds.length === 0 || !check.isAllowed,
      onClick: onConfirmDefend,
    }),
  );
  dialog.append(actions);
  backdrop.append(dialog);
  return backdrop;
}

export function createEndTurnConfirmOverlay(options: EndTurnConfirmOverlayOptions): HTMLElement {
  const { remainingActionPoints, onConfirm, onCancel } = options;
  const backdrop = createElement('div', 'modal-backdrop');
  const dialog = createElement('div', 'modal-dialog confirm-dialog');
  dialog.setAttribute('role', 'dialog');
  dialog.setAttribute('aria-modal', 'true');
  dialog.setAttribute('aria-label', '確認結束回合');

  dialog.append(
    createElement('h2', 'modal-title', '確認結束本回合'),
    createElement(
      'p',
      'modal-subtitle',
      `目前尚有 ${remainingActionPoints} 點行動未使用。確定要直接結束本回合，讓敵對勢力開始行動嗎？`,
    ),
  );

  const actions = createElement('div', 'modal-actions');
  actions.append(
    createButton({
      className: 'secondary-button',
      text: '取消',
      focusKey: 'end-turn-cancel',
      onClick: onCancel,
    }),
    createButton({
      className: 'primary-button',
      text: '確認結束回合',
      focusKey: 'end-turn-confirm',
      onClick: onConfirm,
    }),
  );
  dialog.append(actions);
  backdrop.append(dialog);
  return backdrop;
}

export function createTalentRecruitedOverlay(options: TalentRecruitedOverlayOptions): HTMLElement {
  const { content, contentAddress, state, provinceId, searcherId, officerId, isRoaming, onClose } =
    options;
  const backdrop = createElement('div', 'modal-backdrop');
  const dialog = createElement('div', 'modal-dialog talent-recruited-dialog');
  dialog.setAttribute('role', 'dialog');
  dialog.setAttribute('aria-modal', 'true');
  dialog.setAttribute('aria-label', '尋才登用成功');

  const provinceName =
    content.campaign?.scenario.provinces.find((entry) => entry.id === provinceId)?.name ??
    provinceId;
  const searcher = state.officers.find((entry) => entry.officerId === searcherId);
  const officer = state.officers.find((entry) => entry.officerId === officerId);
  const character = content.characters.find((entry) => entry.id === officerId);
  const leadership = character?.leadership;
  const officerName = officer?.name ?? character?.name ?? officerId;
  const troopTypeId = officer?.troopTypeId ?? character?.troopTypeId ?? '';
  const troopType = content.troopTypes.find((entry) => entry.id === troopTypeId);
  const factionId = officer?.factionId ?? content.campaign?.scenario.playerFactionId ?? '';
  const faction = content.factions.find((entry) => entry.id === factionId);
  const portraitAddress =
    character === undefined ? null : resolvePortraitAddress(contentAddress, character.portrait);
  const poolLabel = isRoaming ? '流動人才' : '固定人才';

  dialog.append(
    createElement('h2', 'modal-title', '尋才登用成功！'),
    createElement(
      'p',
      'modal-subtitle',
      `${searcher?.name ?? searcherId}在「${provinceName}」成功登用${poolLabel}。`,
    ),
  );

  const profileRow = createElement('div', 'detail-officer-profile talent-recruited-profile');
  profileRow.append(
    createPortraitBox(
      portraitAddress,
      getSurnameInitial(officerName),
      faction?.color ?? '#6b6b6b',
    ),
  );
  const summary = createElement('div', 'detail-officer-summary');
  const titleLine = createElement('div', 'talent-recruited-title-row');
  titleLine.append(
    createElement('h3', 'detail-heading', officerName),
    createElement('span', 'talent-pool-badge', poolLabel),
  );
  summary.append(
    titleLine,
    createElement('p', 'detail-subtitle', `兵種：${troopType?.name ?? troopTypeId}`),
  );
  if (officer !== undefined) {
    summary.append(
      createElement(
        'p',
        'detail-meta',
        `兵力 ${formatInteger(officer.troops)} / ${formatInteger(officer.troopLimit)}${leadership === undefined ? '' : `（統御 ${leadership}，等級 ${officer.level}）`}`,
      ),
    );
  }
  profileRow.append(summary);
  dialog.append(profileRow);

  const abilities = officer?.abilities ?? character?.abilities;
  const strategy = officer?.strategy ?? character?.strategy;
  if (abilities !== undefined && strategy !== undefined) {
    const statsGrid = createElement('dl', 'officer-stats-grid');
    const statItems: Array<[string, number | string]> = [
      ['攻', abilities.attack],
      ['防', abilities.defense],
      ['知', abilities.intellect],
      ['速', abilities.speed],
      ['統御', leadership ?? '－'],
      ['探索', strategy.exploration],
      ['交涉', strategy.negotiation],
      ['建設', strategy.construction],
    ];
    for (const [label, value] of statItems) {
      const cell = createElement('div', 'officer-stat-cell');
      cell.append(
        createElement('dt', 'officer-stat-label', label),
        createElement('dd', 'officer-stat-value', String(value)),
      );
      statsGrid.append(cell);
    }
    dialog.append(statsGrid);
  }

  const actions = createElement('div', 'modal-actions');
  actions.append(
    createButton({
      className: 'primary-button',
      text: '確認',
      focusKey: 'talent-recruited-close',
      onClick: onClose,
    }),
  );
  dialog.append(actions);
  backdrop.append(dialog);
  return backdrop;
}

export function createDungeonSettlementOverlay(
  options: DungeonSettlementOverlayOptions,
): HTMLElement {
  const { summary, logLines, onClose } = options;
  const backdrop = createElement('div', 'modal-backdrop');
  const dialog = createElement('div', 'modal-dialog dungeon-settlement-dialog');
  dialog.setAttribute('role', 'dialog');
  dialog.setAttribute('aria-modal', 'true');
  dialog.setAttribute('aria-label', `${summary.dungeonName}委任電腦結算`);

  const header = createElement('div', 'settlement-header-row');
  header.append(
    createElement('span', 'settlement-mode-badge', '委任電腦結算'),
    createElement(
      'span',
      `settlement-result-badge ${summary.result === 'defeated' ? 'is-defeat' : 'is-victory'}`,
      summary.headline,
    ),
  );
  dialog.append(
    header,
    createElement('h2', 'modal-title', `${summary.dungeonName}｜${summary.headline}`),
    createElement('p', 'modal-subtitle', summary.subtitle),
    createElement(
      'p',
      'detail-hint',
      '委任會自動使用傷藥，體力太低時會自動撤退。',
    ),
  );

  const grid = createElement('div', 'settlement-columns');

  const lootBox = createElement('div', 'settlement-card');
  lootBox.append(createElement('h3', 'section-subheading', '戰利品與用掉的道具'));
  const lootList = createElement('ul', 'result-unit-list');
  if (summary.loot.length === 0) {
    lootList.append(
      createElement(
        'li',
        'result-unit-item',
        summary.result === 'defeated' ? '戰敗失去本次全部戰利品。' : '本次未取得戰利品。',
      ),
    );
  } else {
    for (const entry of summary.loot) {
      lootList.append(
        createElement('li', 'result-unit-item', `戰利品：${entry.name} ×${formatInteger(entry.count)}`),
      );
    }
  }
  if (summary.usedItems.length === 0) {
    lootList.append(createElement('li', 'result-unit-item', '用掉的道具：無'));
  } else {
    for (const used of summary.usedItems) {
      lootList.append(
        createElement('li', 'result-unit-item', `已消耗：${used.name} ×${formatInteger(used.count)}`),
      );
    }
  }
  lootBox.append(lootList);

  const growthBox = createElement('div', 'settlement-card');
  growthBox.append(createElement('h3', 'section-subheading', '武將經驗、升級與熟悉度'));
  const growthList = createElement('ul', 'result-unit-list');
  growthList.append(
    createElement(
      'li',
      'result-unit-item',
      describeDefeatedEnemies(summary.defeatedEnemyCount, summary.defeatExperience),
    ),
  );
  for (const growth of summary.officerGrowths) {
    growthList.append(
      createElement(
        'li',
        `result-unit-item ${growth.health <= 0 ? 'is-routed' : ''}`,
        formatDungeonGrowthText(growth),
      ),
    );
  }
  growthBox.append(growthList);

  grid.append(lootBox, growthBox);
  dialog.append(grid);

  if (logLines.length > 0) {
    const logSection = createElement('div', 'settlement-log-box');
    logSection.append(createElement('h3', 'section-subheading', '攻略過程紀錄'));
    const logList = createElement('ol', 'settlement-log-list');
    for (const line of logLines) {
      logList.append(createElement('li', 'battle-log-item', line));
    }
    logSection.append(logList);
    dialog.append(logSection);
  }

  const actions = createElement('div', 'modal-actions');
  actions.append(
    createButton({
      className: 'primary-button',
      text: '確認',
      focusKey: 'dungeon-settlement-close',
      onClick: onClose,
    }),
  );
  dialog.append(actions);
  backdrop.append(dialog);
  return backdrop;
}
