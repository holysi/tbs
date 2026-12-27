import type { BattleSide, BattleUnit } from '../contracts/battle.ts';
import type { ContentProblem, GameContent } from '../contracts/content.ts';
import {
  buildBattleSummary,
  buildTurnOrderDisplay,
  buildUnitDisplay,
  formatInteger,
} from './battle-formatters.ts';
import {
  fastEnemyDelayMilliseconds,
  type BattleSessionSnapshot,
} from './battle-session.ts';
import type { TargetCommandKind, TargetOption } from './battle-targeting.ts';
import { createButton, createElement, createPortraitBox } from './element-helpers.ts';
import { createProblemsControl } from './render-problems-panel.ts';

export type BattleScreenOptions = {
  content: GameContent;
  contentAddress: string;
  snapshot: BattleSessionSnapshot;
  problems: ContentProblem[];
  problemsExpanded: boolean;
  onToggleProblems: () => void;
  onToggleEnemySpeed: () => void;
  onSelectCommandKind: (commandKind: TargetCommandKind) => void;
  onCancelSelection: () => void;
  onSubmitTarget: (targetUnitId: string, turnSequence: number) => void;
  onSubmitWait: (turnSequence: number) => void;
  onRequestRetreat: () => void;
  onCancelRetreat: () => void;
  onConfirmRetreat: (turnSequence: number) => void;
  onRematch: () => void;
  onReturnToFormation: () => void;
};

function rowLabel(row: 'front' | 'back'): string {
  return row === 'front' ? '前排' : '後排';
}

function buildUnitCard(
  unit: BattleUnit,
  snapshot: BattleSessionSnapshot,
  content: GameContent,
  contentAddress: string,
  onSubmitTarget: (targetUnitId: string, turnSequence: number) => void,
): HTMLElement {
  const display = buildUnitDisplay(
    unit,
    snapshot.state.units,
    snapshot.state.activeUnitId,
    content,
    contentAddress,
  );
  const isSelectingTarget = snapshot.interaction.phase === 'selecting-target';
  const targetOption: TargetOption | undefined = isSelectingTarget
    ? snapshot.targetOptions.get(unit.unitId)
    : undefined;
  const isTargetable = targetOption !== undefined;

  const cardClasses = [
    'unit-card',
    `unit-side-${display.side}`,
    display.isActive ? 'is-active-unit' : '',
    display.isRouted ? 'is-routed' : '',
    isTargetable ? 'is-targetable' : '',
    isSelectingTarget && !isTargetable ? 'is-not-targetable' : '',
  ]
    .filter((name) => name !== '')
    .join(' ');

  const buttonOptions = {
    className: cardClasses,
    disabled: !isTargetable,
    focusKey: `battle-unit-${display.unitId}`,
    ariaLabel: isTargetable
      ? `選擇目標：${display.name}（${display.troopTypeName}），${targetOption.damageText ?? targetOption.actionText}${targetOption.advantageText !== null ? `，${targetOption.advantageText}` : ''}`
      : `${display.sideLabel} ${display.name}（${display.troopTypeName}），兵力 ${display.troopsText}`,
  };
  const card = createButton(
    isTargetable
      ? {
          ...buttonOptions,
          onClick: () => onSubmitTarget(display.unitId, snapshot.turnSequence),
        }
      : buttonOptions,
  );

  const mainRow = createElement('div', 'unit-card-main');
  mainRow.append(
    createPortraitBox(display.portraitAddress, display.surnameInitial, display.factionColor),
  );

  const details = createElement('div', 'unit-card-info');

  const header = createElement('div', 'unit-card-header');
  header.append(
    createElement('span', 'unit-name', display.name),
    createElement('span', 'troop-badge', display.troopTypeName),
  );
  if (display.isActive) {
    header.append(createElement('span', 'status-pill status-pill-active', '行動中'));
  } else if (display.isRouted) {
    header.append(createElement('span', 'status-pill status-pill-routed', '已擊潰'));
  }
  details.append(header);

  const troopsRow = createElement('div', 'troops-row');
  const barTrack = createElement('div', 'troops-bar-track');
  barTrack.setAttribute('role', 'progressbar');
  barTrack.setAttribute('aria-label', `${display.name}兵力`);
  barTrack.setAttribute('aria-valuemin', '0');
  barTrack.setAttribute('aria-valuemax', String(display.startingTroops));
  barTrack.setAttribute('aria-valuenow', String(display.troops));
  const barFill = createElement(
    'div',
    `troops-bar-fill ${display.troopPercentage <= 30 ? 'is-low' : ''}`,
  );
  barFill.style.width = `${display.troopPercentage}%`;
  barTrack.append(barFill);
  troopsRow.append(barTrack, createElement('span', 'troops-value', display.troopsText));
  details.append(troopsRow);

  const metricsRow = createElement('div', 'unit-stats-row');
  metricsRow.append(
    createElement('span', 'stat-chip', display.actionsText),
    createElement(
      'span',
      `stat-chip ${display.cooldownLeft > 0 ? 'stat-chip-cooldown' : 'stat-chip-ready'}`,
      display.cooldownText,
    ),
  );
  details.append(metricsRow);

  if (display.guardText !== null || display.shieldText !== null) {
    const statusRow = createElement('div', 'unit-status-row');
    if (display.guardText !== null) {
      statusRow.append(createElement('span', 'status-pill status-pill-guard', display.guardText));
    }
    if (display.shieldText !== null) {
      statusRow.append(createElement('span', 'status-pill status-pill-shield', display.shieldText));
    }
    details.append(statusRow);
  }

  mainRow.append(details);
  card.append(mainRow);

  if (targetOption !== undefined) {
    const targetBanner = createElement('div', 'target-preview-bar');
    targetBanner.append(
      createElement(
        'span',
        'target-damage-text',
        targetOption.damageText ?? targetOption.actionText,
      ),
    );
    if (targetOption.advantageText !== null) {
      targetBanner.append(createElement('span', 'advantage-pill', targetOption.advantageText));
    }
    card.append(targetBanner);
  }

  return card;
}

function buildBattleColumn(
  side: BattleSide,
  row: 'front' | 'back',
  columnsPerRow: number,
  snapshot: BattleSessionSnapshot,
  content: GameContent,
  contentAddress: string,
  onSubmitTarget: (targetUnitId: string, turnSequence: number) => void,
): HTMLElement {
  const columnElement = createElement('div', `battlefield-column side-${side}`);
  const titleText = `${side === 'attacker' ? '我方' : '敵方'}${rowLabel(row)}`;
  columnElement.append(createElement('h3', 'column-heading', titleText));

  const slotList = createElement('div', 'slot-list');
  slotList.style.gridTemplateRows = `repeat(${columnsPerRow}, minmax(0, 1fr))`;
  for (let columnIndex = 0; columnIndex < columnsPerRow; columnIndex += 1) {
    const unit = snapshot.state.units.find(
      (entry) =>
        entry.side === side &&
        entry.position.row === row &&
        entry.position.column === columnIndex,
    );
    if (unit === undefined) {
      const emptyTile = createElement('div', 'battle-slot-empty');
      emptyTile.append(createElement('span', 'empty-slot-label', `${rowLabel(row)}空位`));
      slotList.append(emptyTile);
    } else {
      slotList.append(buildUnitCard(unit, snapshot, content, contentAddress, onSubmitTarget));
    }
  }
  columnElement.append(slotList);
  return columnElement;
}

function buildTurnOrderBar(
  snapshot: BattleSessionSnapshot,
  content: GameContent,
): HTMLElement {
  const bar = createElement('section', 'turn-order-bar');
  bar.setAttribute('aria-label', '接下來 8 次行動順序');
  bar.append(createElement('span', 'turn-order-label', '行動順序'));

  const list = createElement('ol', 'turn-order-list');
  const items = buildTurnOrderDisplay(
    snapshot.turnOrder,
    snapshot.state.units,
    snapshot.state.activeUnitId,
    content,
  );
  if (items.length === 0) {
    list.append(createElement('li', 'turn-order-empty', '已無後續行動'));
  } else {
    for (const item of items) {
      const chip = createElement(
        'li',
        `turn-chip turn-chip-${item.side} ${item.isCurrent ? 'is-current-turn' : ''}`,
      );
      if (item.isCurrent) {
        chip.setAttribute('aria-current', 'step');
      }
      chip.append(
        createElement('span', 'turn-chip-side', item.isCurrent ? '目前' : item.sideLabel),
        createElement('span', 'turn-chip-name', item.name),
        createElement('span', 'turn-chip-troop', item.troopTypeName),
      );
      list.append(chip);
    }
  }

  bar.append(list);
  return bar;
}

function buildBattleLogPanel(snapshot: BattleSessionSnapshot): HTMLElement {
  const panel = createElement('section', 'battle-log-panel');
  panel.setAttribute('aria-label', '戰況紀錄');
  panel.append(createElement('h2', 'panel-heading', '戰況紀錄'));

  const list = createElement('ol', 'battle-log-list');
  list.setAttribute('aria-live', 'polite');
  if (snapshot.logEntries.length === 0) {
    list.append(createElement('li', 'battle-log-empty', '合戰開始，等待部隊行動。'));
  } else {
    for (let index = 0; index < snapshot.logEntries.length; index += 1) {
      const entry = snapshot.logEntries[index];
      if (entry === undefined) continue;
      list.append(
        createElement(
          'li',
          `battle-log-item ${index === 0 ? 'is-latest-log' : ''}`,
          entry.text,
        ),
      );
    }
  }
  panel.append(list);
  return panel;
}

function buildCommandPanel(options: BattleScreenOptions): HTMLElement {
  const {
    content,
    snapshot,
    onSelectCommandKind,
    onCancelSelection,
    onSubmitWait,
    onRequestRetreat,
    onCancelRetreat,
    onConfirmRetreat,
  } = options;

  const panel = createElement('section', 'command-panel');
  panel.setAttribute('aria-label', '指令面板');

  const activeUnit = snapshot.state.units.find(
    (unit) => unit.unitId === snapshot.state.activeUnitId,
  );
  const activeTroop =
    activeUnit === undefined
      ? undefined
      : content.troopTypes.find((entry) => entry.id === activeUnit.troopTypeId);

  const isPlayerTurn =
    snapshot.interaction.phase === 'player-idle' ||
    snapshot.interaction.phase === 'selecting-target' ||
    snapshot.interaction.phase === 'confirming-retreat';

  let headingText = '等待合戰更新';
  if (snapshot.interaction.phase === 'enemy-waiting' && activeUnit !== undefined) {
    headingText = `敵方行動中：${activeUnit.name}（${activeTroop?.name ?? ''}）`;
  } else if (isPlayerTurn && activeUnit !== undefined) {
    headingText = `輪到我方：${activeUnit.name}（${activeTroop?.name ?? ''}）｜剩餘行動 ${activeUnit.actionsLeft}`;
  } else if (snapshot.interaction.phase === 'busy') {
    headingText = '正在結算行動…';
  }

  const headerRow = createElement('div', 'command-header-row');
  const heading = createElement('h2', 'panel-heading', headingText);
  heading.setAttribute('aria-live', 'polite');
  headerRow.append(heading);

  if (snapshot.interaction.phase === 'selecting-target') {
    headerRow.append(
      createButton({
        className: 'secondary-button compact-button',
        text: '取消選擇（Esc）',
        focusKey: 'cancel-selection',
        onClick: onCancelSelection,
      }),
    );
  }
  panel.append(headerRow);

  if (snapshot.interaction.phase === 'confirming-retreat') {
    const confirmBox = createElement('div', 'retreat-confirm-box');
    confirmBox.append(
      createElement(
        'p',
        'retreat-confirm-text',
        '確定要撤退嗎？撤退會視為本場戰敗，但可保留目前所有剩餘兵力。',
      ),
    );
    const confirmActions = createElement('div', 'retreat-confirm-actions');
    confirmActions.append(
      createButton({
        className: 'danger-button',
        text: '確認撤退',
        focusKey: 'confirm-retreat',
        onClick: () => onConfirmRetreat(snapshot.turnSequence),
      }),
      createButton({
        className: 'secondary-button',
        text: '取消',
        focusKey: 'cancel-retreat',
        onClick: onCancelRetreat,
      }),
    );
    confirmBox.append(confirmActions);
    panel.append(confirmBox);
    return panel;
  }

  const buttonsGrid = createElement('div', 'command-buttons-grid');
  const summary = snapshot.availableCommands;
  const isSelectingAttack =
    snapshot.interaction.phase === 'selecting-target' &&
    snapshot.interaction.commandKind === 'attack';
  const isSelectingTrait =
    snapshot.interaction.phase === 'selecting-target' &&
    snapshot.interaction.commandKind === 'trait';

  const attackButton = createButton({
    className: `command-button ${isSelectingAttack ? 'is-command-selected' : ''}`,
    disabled: !isPlayerTurn || !summary.canAttack,
    focusKey: 'command-attack',
    ariaPressed: isSelectingAttack,
    onClick: () => onSelectCommandKind('attack'),
  });
  attackButton.append(
    createElement('span', 'command-button-title', '攻擊'),
    createElement(
      'span',
      'command-button-note',
      activeTroop?.attackReach === 'front' ? '攻擊敵方前排（前排全滅可打後排）' : '可攻擊任意存活敵軍',
    ),
  );

  const traitButton = createButton({
    className: `command-button ${isSelectingTrait ? 'is-command-selected' : ''}`,
    disabled: !isPlayerTurn || !summary.canTrait,
    focusKey: 'command-trait',
    ariaPressed: isSelectingTrait,
    onClick: () => onSelectCommandKind('trait'),
  });
  traitButton.append(
    createElement('span', 'command-button-title', summary.traitLabel),
    createElement(
      'span',
      'command-button-note',
      summary.canTrait ? summary.traitDescription : summary.traitStatusText,
    ),
  );

  const waitButton = createButton({
    className: 'command-button',
    disabled: !isPlayerTurn || !summary.canWait,
    focusKey: 'command-wait',
    onClick: () => onSubmitWait(snapshot.turnSequence),
  });
  waitButton.append(
    createElement('span', 'command-button-title', '待機'),
    createElement('span', 'command-button-note', '消耗 1 次行動並推進冷卻'),
  );

  const retreatButton = createButton({
    className: 'command-button command-button-retreat',
    disabled: !isPlayerTurn || !summary.canRetreat,
    focusKey: 'command-retreat',
    onClick: onRequestRetreat,
  });
  retreatButton.append(
    createElement('span', 'command-button-title', '撤退'),
    createElement('span', 'command-button-note', '立即撤離戰場（需二次確認）'),
  );

  buttonsGrid.append(attackButton, traitButton, waitButton, retreatButton);
  panel.append(buttonsGrid);

  const hintText =
    snapshot.interaction.phase === 'selecting-target'
      ? `請點選戰場上標示的合法目標以執行「${isSelectingAttack ? '攻擊' : summary.traitLabel}」，或按 Esc 取消。`
      : snapshot.interaction.phase === 'enemy-waiting'
        ? '敵方正在下達指令，目前無法操作我方指令。'
        : '請選擇指令。可使用 Tab 與 Enter 鍵操作全部按鈕。';
  panel.append(createElement('p', 'command-hint', hintText));

  return panel;
}

function renderResultBody(options: BattleScreenOptions): HTMLElement {
  const { content, snapshot, onRematch, onReturnToFormation } = options;
  const summary = buildBattleSummary(snapshot.state, content);

  const resultSection = createElement('section', 'result-section');
  if (summary === null) {
    resultSection.append(createElement('p', 'status-message', '合戰已結束。'));
    return resultSection;
  }

  const banner = createElement(
    'div',
    `result-banner ${summary.winner === 'attacker' ? 'result-victory' : 'result-defeat'}`,
  );
  banner.append(
    createElement('h2', 'result-winner', summary.winnerText),
    createElement('p', 'result-reason', `勝負原因：${summary.reasonText}`),
  );
  resultSection.append(banner);

  const columns = createElement('div', 'result-columns');

  const attackerCard = createElement('div', 'result-side-card');
  attackerCard.append(
    createElement(
      'h3',
      'result-side-title',
      `我方剩餘兵力：${formatInteger(summary.attackerTotalTroops)} / ${formatInteger(summary.attackerStartingTroops)}（${summary.attackerPercentage}%）`,
    ),
  );
  const attackerList = createElement('ul', 'result-unit-list');
  for (const unit of summary.attackerUnits) {
    attackerList.append(
      createElement(
        'li',
        `result-unit-item ${unit.isRouted ? 'is-routed' : ''}`,
        `${unit.name}（${unit.troopTypeName}）：${unit.troopsText}`,
      ),
    );
  }
  attackerCard.append(attackerList);

  const defenderCard = createElement('div', 'result-side-card');
  defenderCard.append(
    createElement(
      'h3',
      'result-side-title',
      `敵方剩餘兵力：${formatInteger(summary.defenderTotalTroops)} / ${formatInteger(summary.defenderStartingTroops)}（${summary.defenderPercentage}%）`,
    ),
  );
  const defenderList = createElement('ul', 'result-unit-list');
  for (const unit of summary.defenderUnits) {
    defenderList.append(
      createElement(
        'li',
        `result-unit-item ${unit.isRouted ? 'is-routed' : ''}`,
        `${unit.name}（${unit.troopTypeName}）：${unit.troopsText}`,
      ),
    );
  }
  defenderCard.append(defenderList);

  columns.append(attackerCard, defenderCard, buildBattleLogPanel(snapshot));
  resultSection.append(columns);

  const actions = createElement('div', 'result-actions');
  actions.append(
    createButton({
      className: 'primary-button',
      text: '再戰一場',
      focusKey: 'rematch-battle',
      onClick: onRematch,
    }),
    createButton({
      className: 'secondary-button',
      text: '調整布陣',
      focusKey: 'return-formation',
      onClick: onReturnToFormation,
    }),
  );
  resultSection.append(actions);

  return resultSection;
}

function renderErrorBody(message: string, onReturnToFormation: () => void): HTMLElement {
  const section = createElement('section', 'battle-error-section');
  const card = createElement('div', 'status-card status-card-error');
  card.append(
    createElement('h2', 'status-title', '合戰無法繼續'),
    createElement('p', 'status-message', message),
  );
  const actions = createElement('div', 'status-actions');
  actions.append(
    createButton({
      className: 'primary-button',
      text: '返回布陣畫面',
      focusKey: 'return-formation-error',
      onClick: onReturnToFormation,
    }),
  );
  card.append(actions);
  section.append(card);
  return section;
}

export function renderBattleScreen(container: HTMLElement, options: BattleScreenOptions): void {
  const {
    content,
    contentAddress,
    snapshot,
    problems,
    problemsExpanded,
    onToggleProblems,
    onToggleEnemySpeed,
    onSubmitTarget,
    onReturnToFormation,
  } = options;

  const shell = createElement('div', 'game-shell battle-shell');

  const topBar = createElement('header', 'top-bar');
  const headingGroup = createElement('div', 'heading-group');
  headingGroup.append(
    createElement('span', 'kamon-mark'),
    createElement('h1', 'screen-title', `${content.name}｜合戰`),
  );
  topBar.append(headingGroup);

  const isFast = snapshot.enemyDelayMilliseconds === fastEnemyDelayMilliseconds;
  const topControls = createElement('div', 'top-controls');
  const problemsControl = createProblemsControl(problems, problemsExpanded, onToggleProblems);
  if (problemsControl !== null) {
    topControls.append(problemsControl);
  }
  topControls.append(
    createButton({
      className: `secondary-button ${isFast ? 'is-speed-fast' : ''}`,
      text: isFast ? '敵方速度：快速（200 毫秒）' : '敵方速度：標準（700 毫秒）',
      focusKey: 'speed-toggle',
      ariaPressed: isFast,
      onClick: onToggleEnemySpeed,
    }),
    createButton({
      className: 'secondary-button',
      text: '返回布陣',
      focusKey: 'leave-battle',
      onClick: onReturnToFormation,
    }),
  );
  topBar.append(topControls);
  shell.append(topBar);

  if (snapshot.interaction.phase === 'error') {
    shell.append(renderErrorBody(snapshot.interaction.message, onReturnToFormation));
    container.replaceChildren(shell);
    return;
  }

  if (snapshot.interaction.phase === 'ended') {
    shell.append(renderResultBody(options));
    container.replaceChildren(shell);
    return;
  }

  shell.append(buildTurnOrderBar(snapshot, content));

  const battlefield = createElement('section', 'battlefield-board');
  battlefield.setAttribute('aria-label', '合戰戰場');
  const columnsPerRow = content.battleSettings.columnsPerRow;

  const attackerGroup = createElement('div', 'side-group side-group-attacker');
  const attackerColumns = createElement('div', 'side-columns');
  attackerColumns.append(
    buildBattleColumn(
      'attacker',
      'back',
      columnsPerRow,
      snapshot,
      content,
      contentAddress,
      onSubmitTarget,
    ),
    buildBattleColumn(
      'attacker',
      'front',
      columnsPerRow,
      snapshot,
      content,
      contentAddress,
      onSubmitTarget,
    ),
  );
  attackerGroup.append(attackerColumns);

  const centerDivider = createElement('div', 'battlefield-divider');
  centerDivider.setAttribute('aria-hidden', 'true');
  centerDivider.append(createElement('span', 'divider-crest', '合'));

  const defenderGroup = createElement('div', 'side-group side-group-defender');
  const defenderColumns = createElement('div', 'side-columns');
  defenderColumns.append(
    buildBattleColumn(
      'defender',
      'front',
      columnsPerRow,
      snapshot,
      content,
      contentAddress,
      onSubmitTarget,
    ),
    buildBattleColumn(
      'defender',
      'back',
      columnsPerRow,
      snapshot,
      content,
      contentAddress,
      onSubmitTarget,
    ),
  );
  defenderGroup.append(defenderColumns);

  battlefield.append(attackerGroup, centerDivider, defenderGroup);
  shell.append(battlefield);

  const bottomArea = createElement('div', 'battle-bottom-area');
  bottomArea.append(buildCommandPanel(options), buildBattleLogPanel(snapshot));
  shell.append(bottomArea);

  container.replaceChildren(shell);
}
