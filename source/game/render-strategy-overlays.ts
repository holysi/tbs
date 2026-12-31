import type { GameContent } from '../contracts/content.ts';
import type { StrategyState } from '../contracts/strategy.ts';
import { formatWording } from '../content/wording.ts';
import { isAdventureAvailable } from './adventure-formatters.ts';
import {
  formatInteger,
  getSurnameInitial,
  resolvePortraitAddress,
} from './battle-formatters.ts';
import type { ActiveDialogueView } from './dialogue-state.ts';
import {
  describeDefeatedEnemies,
  formatDungeonGrowthText,
  resolveHealingItemName,
  type DungeonResultSummary,
} from './duel-formatters.ts';
import { createButton, createElement, createPortraitBox } from './element-helpers.ts';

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
  content: GameContent;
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
        getSurnameInitial(speakerLabel, content),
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
  dialog.setAttribute('aria-label', formatWording(content, 'talent-recruited-dialog-label'));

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
    createElement('h2', 'modal-title', formatWording(content, 'talent-recruited-title')),
    createElement(
      'p',
      'modal-subtitle',
      formatWording(content, 'talent-recruited-subtitle', {
        searcher: searcher?.name ?? searcherId,
        province: provinceName,
        pool: poolLabel,
      }),
    ),
  );

  const profileRow = createElement('div', 'detail-officer-profile talent-recruited-profile');
  profileRow.append(
    createPortraitBox(
      portraitAddress,
      getSurnameInitial(officerName, content),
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
    const troopsText =
      leadership === undefined
        ? `兵力 ${formatInteger(officer.troops)} / ${formatInteger(officer.troopLimit)}`
        : formatWording(content, 'talent-recruited-troops-with-leadership', {
            troops: formatInteger(officer.troops),
            limit: formatInteger(officer.troopLimit),
            leadership: String(leadership),
            level: String(officer.level),
          });
    summary.append(createElement('p', 'detail-meta', troopsText));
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
      [formatWording(content, 'strategy-stat-leadership'), leadership ?? '－'],
      ...(isAdventureAvailable(content) ? [['探索', strategy.exploration] as [string, number]] : []),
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
  const { content, summary, logLines, onClose } = options;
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
      formatWording(content, 'province-dungeon-delegate-note', {
        item: resolveHealingItemName(content),
      }),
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
  growthBox.append(
    createElement(
      'h3',
      'section-subheading',
      formatWording(content, 'strategy-dungeon-growth-heading'),
    ),
  );
  const growthList = createElement('ul', 'result-unit-list');
  growthList.append(
    createElement(
      'li',
      'result-unit-item',
      describeDefeatedEnemies(summary.defeatedEnemyCount, summary.defeatExperience, content),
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
