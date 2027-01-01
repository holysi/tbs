import type { BattleSide, BattleUnit } from '../contracts/battle.ts';
import type { ContentProblem, GameContent } from '../contracts/content.ts';
import { formatWording } from '../content/wording.ts';
import { attachBattlefieldBackground } from './battlefield-background.ts';
import {
  buildBattleSummary,
  buildTurnOrderDisplay,
  buildUnitDisplay,
  formatEnemySpeedButtonText,
  formatInteger,
  formatStrikeChances,
} from './battle-formatters.ts';
import { assignHotkeys } from './battle-hotkeys.ts';
import { fastEnemyDelayMilliseconds } from './action-playback.ts';
import { type BattleSessionSnapshot } from './battle-session.ts';
import type { TargetCommandKind, TargetOption } from './battle-targeting.ts';
import { playUnitMotion } from './play-unit-motion.ts';
import type { EffectItem } from './battle-effects.ts';
import { playEffect } from './effect-stage.ts';
import { createTacticShowElement } from './render-tactic-show.ts';
import { createButton, createElement, createPortraitBox } from './element-helpers.ts';
import { createProblemsControl } from './render-problems-panel.ts';
import { listUnitAbilityTexts } from './unit-abilities.ts';

export type BattleScreenMode = 'practice' | 'campaign';

export type BattleScreenOptions = {
  content: GameContent;
  contentAddress: string;
  snapshot: BattleSessionSnapshot;
  mode?: BattleScreenMode;
  screenTitle?: string;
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
  onSkipTacticShow: () => void;
  onRematch?: () => void;
  onReturnToFormation?: () => void;
  onReturnToMap?: () => void;
};

type UnitCardView = {
  unitId: string;
  card: HTMLButtonElement;
  activePill: HTMLSpanElement;
  routedPill: HTMLSpanElement;
  barTrack: HTMLDivElement;
  barFill: HTMLDivElement;
  troopsValue: HTMLSpanElement;
  actionsChip: HTMLSpanElement;
  cooldownChip: HTMLSpanElement;
  statusRow: HTMLDivElement;
  guardPill: HTMLSpanElement;
  shieldPill: HTMLSpanElement;
  targetBanner: HTMLDivElement;
  targetDamageText: HTMLSpanElement;
  advantagePill: HTMLSpanElement;
  feedbackLayer: HTMLDivElement;
  feedbackBadges: Map<number, HTMLSpanElement>;
  playedEffects: WeakSet<EffectItem>;
};

type ActiveBattleView = {
  battleId: number;
  shell: HTMLDivElement;
  problemsSlot: HTMLDivElement;
  speedButton: HTMLButtonElement;
  turnOrderList: HTMLOListElement;
  unitCards: Map<string, UnitCardView>;
  commandPanelSlot: HTMLDivElement;
  battleLogList: HTMLOListElement;
  lastProblemsKey: string;
  lastTurnOrderKey: string;
  lastCommandKey: string;
  lastLogKey: string;
  lastMotionId: number;
  tacticShowId: number | null;
  tacticShowElement: HTMLElement | null;
  latestOptions: BattleScreenOptions;
};

const activeBattleViews = new WeakMap<HTMLElement, ActiveBattleView>();

function rowLabel(row: 'front' | 'back'): string {
  return row === 'front' ? '前排' : '後排';
}

function resolveScreenMode(options: BattleScreenOptions): BattleScreenMode {
  return options.mode ?? 'practice';
}

function createUnitCardView(
  unit: BattleUnit,
  options: BattleScreenOptions,
  getLatestOptions: () => BattleScreenOptions,
): UnitCardView {
  const playerSide = options.snapshot.playerSide;
  const display = buildUnitDisplay(
    unit,
    options.snapshot.state.units,
    options.snapshot.state.activeUnitId,
    options.content,
    options.contentAddress,
    playerSide,
  );
  const visualSide = display.isPlayer ? 'attacker' : 'defender';

  const card = createButton({
    className: `unit-card unit-side-${visualSide}`,
    disabled: true,
    focusKey: `battle-unit-${display.unitId}`,
    onClick: () => {
      const latest = getLatestOptions();
      latest.onSubmitTarget(display.unitId, latest.snapshot.turnSequence);
    },
  });

  card.append(
    createPortraitBox(display.portraitAddress, display.surnameInitial, display.factionColor),
  );

  const cardBody = createElement('div', 'unit-card-body');
  const details = createElement('div', 'unit-card-info');

  const header = createElement('div', 'unit-card-header');
  const activePill = createElement('span', 'status-pill status-pill-active', '行動中');
  const routedPill = createElement('span', 'status-pill status-pill-routed', '已擊潰');
  header.append(
    createElement('span', 'unit-name', display.name),
    createElement('span', 'troop-badge', display.troopTypeName),
    activePill,
    routedPill,
  );
  details.append(header);

  const troopsRow = createElement('div', 'troops-row');
  const barTrack = createElement('div', 'troops-bar-track');
  barTrack.setAttribute('role', 'progressbar');
  barTrack.setAttribute('aria-label', `${display.name}兵力`);
  barTrack.setAttribute('aria-valuemin', '0');
  barTrack.setAttribute('aria-valuemax', String(display.startingTroops));
  barTrack.setAttribute('aria-valuenow', String(display.troops));
  const barFill = createElement('div', 'troops-bar-fill');
  barFill.style.width = `${display.troopPercentage}%`;
  barTrack.append(barFill);
  const troopsValue = createElement('span', 'troops-value', display.troopsText);
  troopsRow.append(barTrack, troopsValue);
  details.append(troopsRow);

  const metricsRow = createElement('div', 'unit-stats-row');
  const actionsChip = createElement('span', 'stat-chip', display.actionsText);
  const cooldownChip = createElement('span', 'stat-chip', display.cooldownText);
  metricsRow.append(actionsChip, cooldownChip);
  details.append(metricsRow);

  const abilityRow = createElement('div', 'unit-ability-row');
  abilityRow.append(...listUnitAbilityTexts(unit).map((text) => createElement('span', 'unit-ability', text)));
  details.append(abilityRow);

  const statusRow = createElement('div', 'unit-status-row');
  const guardPill = createElement('span', 'status-pill status-pill-guard');
  const shieldPill = createElement('span', 'status-pill status-pill-shield');
  statusRow.append(guardPill, shieldPill);
  details.append(statusRow);

  cardBody.append(details);

  const targetBanner = createElement('div', 'target-preview-bar');
  const targetDamageText = createElement('span', 'target-damage-text');
  const advantagePill = createElement('span', 'advantage-pill');
  targetBanner.append(targetDamageText, advantagePill);
  cardBody.append(targetBanner);

  card.append(cardBody);

  const feedbackLayer = createElement('div', 'unit-feedback-layer');
  feedbackLayer.setAttribute('aria-hidden', 'true');
  card.append(feedbackLayer);

  return {
    unitId: display.unitId,
    card,
    activePill,
    routedPill,
    barTrack,
    barFill,
    troopsValue,
    actionsChip,
    cooldownChip,
    statusRow,
    guardPill,
    shieldPill,
    targetBanner,
    targetDamageText,
    advantagePill,
    feedbackLayer,
    feedbackBadges: new Map(),
    playedEffects: new WeakSet(),
  };
}

function updateUnitCardView(
  cardView: UnitCardView,
  unit: BattleUnit,
  options: BattleScreenOptions,
): void {
  const { snapshot, content, contentAddress } = options;
  const display = buildUnitDisplay(
    unit,
    snapshot.state.units,
    snapshot.state.activeUnitId,
    content,
    contentAddress,
    snapshot.playerSide,
  );
  const visualSide = display.isPlayer ? 'attacker' : 'defender';
  const isSelectingTarget = snapshot.interaction.phase === 'selecting-target';
  const targetOption: TargetOption | undefined = isSelectingTarget
    ? snapshot.targetOptions.get(unit.unitId)
    : undefined;
  const isTargetable = targetOption !== undefined;

  cardView.card.className = [
    'unit-card',
    `unit-side-${visualSide}`,
    display.isActive ? 'is-active-unit' : '',
    display.isRouted ? 'is-routed' : '',
    isTargetable ? 'is-targetable' : '',
    isSelectingTarget && !isTargetable ? 'is-not-targetable' : '',
  ]
    .filter((name) => name !== '')
    .join(' ');
  cardView.card.disabled = !isTargetable;
  cardView.card.setAttribute(
    'aria-label',
    isTargetable
      ? `選擇目標：${display.name}（${display.troopTypeName}），${targetOption.damageText ?? targetOption.actionText}${targetOption.advantageText !== null ? `，${targetOption.advantageText}` : ''}`
      : `${display.sideLabel} ${display.name}（${display.troopTypeName}），兵力 ${display.troopsText}`,
  );

  cardView.activePill.hidden = !display.isActive;
  cardView.routedPill.hidden = display.isActive || !display.isRouted;

  cardView.barTrack.setAttribute('aria-valuenow', String(display.troops));
  cardView.barFill.className =
    display.troopPercentage <= 30 ? 'troops-bar-fill is-low' : 'troops-bar-fill';
  cardView.barFill.style.width = `${display.troopPercentage}%`;
  cardView.troopsValue.textContent = display.troopsText;

  cardView.actionsChip.textContent = display.actionsText;
  cardView.cooldownChip.className = `stat-chip ${display.cooldownLeft > 0 ? 'stat-chip-cooldown' : 'stat-chip-ready'}`;
  cardView.cooldownChip.textContent = display.cooldownText;

  cardView.guardPill.hidden = display.guardText === null;
  cardView.guardPill.textContent = display.guardText ?? '';
  cardView.shieldPill.hidden = display.shieldText === null;
  cardView.shieldPill.textContent = display.shieldText ?? '';
  cardView.statusRow.hidden = display.guardText === null && display.shieldText === null;

  if (targetOption !== undefined) {
    cardView.targetBanner.hidden = false;
    cardView.targetDamageText.textContent = targetOption.damageText ?? targetOption.actionText;
    cardView.advantagePill.hidden = targetOption.advantageText === null;
    cardView.advantagePill.textContent = targetOption.advantageText ?? '';
  } else {
    cardView.targetBanner.hidden = true;
  }

  const unitFeedback = snapshot.feedbackItems.filter((item) => item.unitId === unit.unitId);
  const activeIds = new Set(unitFeedback.map((item) => item.id));
  for (const [feedbackId, badgeElement] of cardView.feedbackBadges) {
    if (!activeIds.has(feedbackId)) {
      badgeElement.remove();
      cardView.feedbackBadges.delete(feedbackId);
    }
  }
  for (const item of unitFeedback) {
    if (cardView.feedbackBadges.has(item.id)) continue;
    const badgeElement = createElement(
      'span',
      `unit-feedback-badge unit-feedback-${item.kind}`,
      item.text,
    );
    badgeElement.style.setProperty('--elapsed', `${item.delayMilliseconds ?? 0}ms`);
    cardView.feedbackLayer.append(badgeElement);
    cardView.feedbackBadges.set(item.id, badgeElement);
  }

  for (const item of snapshot.effectItems) {
    if (item.targetId !== unit.unitId || cardView.playedEffects.has(item)) continue;
    cardView.playedEffects.add(item);
    playEffect(item, cardView.card);
  }
}

function buildBattleColumn(
  side: BattleSide,
  isPlayerColumn: boolean,
  row: 'front' | 'back',
  columnsPerRow: number,
  options: BattleScreenOptions,
  unitCards: Map<string, UnitCardView>,
  getLatestOptions: () => BattleScreenOptions,
): HTMLElement {
  const visualSide = isPlayerColumn ? 'attacker' : 'defender';
  const columnElement = createElement('div', `battlefield-column side-${visualSide}`);
  const titleText = `${isPlayerColumn ? '我方' : '敵方'}${rowLabel(row)}`;
  columnElement.append(createElement('h3', 'column-heading', titleText));

  const slotList = createElement('div', 'slot-list');
  slotList.style.gridTemplateRows = `repeat(${columnsPerRow}, minmax(0, 1fr))`;
  for (let columnIndex = 0; columnIndex < columnsPerRow; columnIndex += 1) {
    const unit = options.snapshot.state.units.find(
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
      const cardView = createUnitCardView(unit, options, getLatestOptions);
      unitCards.set(unit.unitId, cardView);
      slotList.append(cardView.card);
    }
  }
  columnElement.append(slotList);
  return columnElement;
}

function renderTurnOrderItems(
  list: HTMLOListElement,
  snapshot: BattleSessionSnapshot,
  content: GameContent,
): void {
  const items = buildTurnOrderDisplay(
    snapshot.turnOrder,
    snapshot.state.units,
    snapshot.state.activeUnitId,
    content,
    snapshot.playerSide,
  );
  if (items.length === 0) {
    list.replaceChildren(createElement('li', 'turn-order-empty', '已無後續行動'));
    return;
  }
  const elements: HTMLLIElement[] = [];
  for (const item of items) {
    const visualSide = item.isPlayer ? 'attacker' : 'defender';
    const chip = createElement(
      'li',
      `turn-chip turn-chip-${visualSide} ${item.isCurrent ? 'is-current-turn' : ''}`,
    );
    if (item.isCurrent) {
      chip.setAttribute('aria-current', 'step');
    }
    const name = createElement('span', 'turn-chip-name', item.name);
    name.title = item.name;
    chip.append(
      createElement('span', 'turn-chip-side', item.isCurrent ? '目前' : item.sideLabel),
      name,
      createElement('span', 'turn-chip-troop', item.troopTypeName),
    );
    elements.push(chip);
  }
  list.replaceChildren(...elements);
}

function renderBattleLogItems(
  list: HTMLOListElement,
  snapshot: BattleSessionSnapshot,
  content: Pick<GameContent, 'wording'>,
): void {
  if (snapshot.logEntries.length === 0) {
    list.replaceChildren(
      createElement('li', 'battle-log-empty', formatWording(content, 'battle-log-empty', {})),
    );
    return;
  }
  const elements: HTMLLIElement[] = [];
  for (let index = 0; index < snapshot.logEntries.length; index += 1) {
    const entry = snapshot.logEntries[index];
    if (entry === undefined) continue;
    elements.push(
      createElement(
        'li',
        `battle-log-item ${index === 0 ? 'is-latest-log' : ''}`,
        entry.text,
      ),
    );
  }
  list.replaceChildren(...elements);
}

function buildBattleLogPanel(
  snapshot: BattleSessionSnapshot,
  content: Pick<GameContent, 'wording'>,
): HTMLElement {
  const panel = createElement('section', 'battle-log-panel');
  panel.setAttribute('aria-label', '戰況紀錄');
  panel.append(createElement('h2', 'panel-heading', '戰況紀錄'));

  const list = createElement('ol', 'battle-log-list');
  list.setAttribute('aria-live', 'polite');
  renderBattleLogItems(list, snapshot, content);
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

  let headingText = formatWording(content, 'battle-waiting-update', {});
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

  if (snapshot.interaction.phase === 'confirming-retreat' && snapshot.playerSide === 'attacker') {
    const confirmBox = createElement('div', 'retreat-confirm-box');
    confirmBox.append(
      createElement(
        'p',
        'retreat-confirm-text',
        '確定要撤退嗎？撤退會視為本場戰敗，但可保留目前所有剩餘兵力。',
      ),
    );
    const confirmActions = createElement('div', 'retreat-confirm-actions');
    const confirmButtons = [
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
    ];
    assignHotkeys(confirmButtons);
    confirmActions.append(...confirmButtons);
    confirmBox.append(confirmActions);
    panel.append(confirmBox);
    return panel;
  }

  const showRetreat = snapshot.playerSide === 'attacker';
  const buttonsGrid = createElement(
    'div',
    showRetreat ? 'command-buttons-grid' : 'command-buttons-grid is-three-columns',
  );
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
      activeTroop?.attackReach === 'front' ? '攻擊前排，或前方沒有掩護的後排' : '可攻擊任意存活敵軍',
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

  const commandButtons = [attackButton, traitButton, waitButton];

  if (showRetreat) {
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
    commandButtons.push(retreatButton);
  }
  assignHotkeys(commandButtons);
  buttonsGrid.append(...commandButtons);

  panel.append(buttonsGrid);

  const hintText =
    snapshot.interaction.phase === 'selecting-target'
      ? `請點選戰場上標示的合法目標以執行「${isSelectingAttack ? '攻擊' : summary.traitLabel}」，或按 Esc 取消。${formatStrikeChances(content.battleSettings)}`
      : snapshot.interaction.phase === 'enemy-waiting'
        ? '敵方正在下達指令，目前無法操作我方指令。'
        : showRetreat
          ? '請選擇指令，可按按鈕上標示的按鍵。'
          : '我方為防守方，不可撤退。請選擇指令，可按按鈕上標示的按鍵。';
  panel.append(createElement('p', 'command-hint', hintText));

  return panel;
}

function renderResultBody(options: BattleScreenOptions): HTMLElement {
  const { content, snapshot, onRematch, onReturnToFormation, onReturnToMap } = options;
  const mode = resolveScreenMode(options);
  const summary = buildBattleSummary(snapshot.state, content, snapshot.playerSide);

  const resultSection = createElement('section', 'result-section');
  if (summary === null) {
    resultSection.append(
      createElement('p', 'status-message', formatWording(content, 'battle-finished-notice', {})),
    );
    return resultSection;
  }

  const banner = createElement(
    'div',
    `result-banner ${summary.isPlayerVictory ? 'result-victory' : 'result-defeat'}`,
  );
  banner.append(
    createElement('h2', 'result-headline', summary.headlineText),
    createElement('p', 'result-winner', summary.winnerText),
    createElement('p', 'result-reason', `勝負原因：${summary.reasonText}`),
  );
  resultSection.append(banner);

  const columns = createElement('div', 'result-columns');

  const playerCard = createElement('div', 'result-side-card');
  playerCard.append(
    createElement(
      'h3',
      'result-side-title',
      `我方剩餘兵力：${formatInteger(summary.playerTotalTroops)} / ${formatInteger(summary.playerStartingTroops)}（${summary.playerPercentage}%）`,
    ),
  );
  const playerList = createElement('ul', 'result-unit-list');
  for (const unit of summary.playerUnits) {
    playerList.append(
      createElement(
        'li',
        `result-unit-item ${unit.isRouted ? 'is-routed' : ''}`,
        `${unit.name}（${unit.troopTypeName}）：${unit.troopsText}`,
      ),
    );
  }
  playerCard.append(playerList);

  const enemyCard = createElement('div', 'result-side-card');
  enemyCard.append(
    createElement(
      'h3',
      'result-side-title',
      `敵方剩餘兵力：${formatInteger(summary.enemyTotalTroops)} / ${formatInteger(summary.enemyStartingTroops)}（${summary.enemyPercentage}%）`,
    ),
  );
  const enemyList = createElement('ul', 'result-unit-list');
  for (const unit of summary.enemyUnits) {
    enemyList.append(
      createElement(
        'li',
        `result-unit-item ${unit.isRouted ? 'is-routed' : ''}`,
        `${unit.name}（${unit.troopTypeName}）：${unit.troopsText}`,
      ),
    );
  }
  enemyCard.append(enemyList);

  columns.append(playerCard, enemyCard, buildBattleLogPanel(snapshot, content));
  resultSection.append(columns);

  const actions = createElement('div', 'result-actions');
  if (mode === 'campaign') {
    actions.append(
      createButton({
        className: 'primary-button',
        text: '返回地圖',
        focusKey: 'return-map',
        onClick: () => {
          onReturnToMap?.();
        },
      }),
    );
  } else {
    actions.append(
      createButton({
        className: 'primary-button',
        text: '再戰一場',
        focusKey: 'rematch-battle',
        onClick: () => {
          onRematch?.();
        },
      }),
      createButton({
        className: 'secondary-button',
        text: formatWording(content, 'battle-adjust-formation', {}),
        focusKey: 'return-formation',
        onClick: () => {
          onReturnToFormation?.();
        },
      }),
    );
  }
  resultSection.append(actions);

  return resultSection;
}

function renderErrorBody(options: BattleScreenOptions): HTMLElement {
  const mode = resolveScreenMode(options);
  const message =
    options.snapshot.interaction.phase === 'error'
      ? options.snapshot.interaction.message
      : formatWording(options.content, 'battle-unknown-error', {});
  const section = createElement('section', 'battle-error-section');
  const card = createElement('div', 'status-card status-card-error');
  card.append(
    createElement('h2', 'status-title', formatWording(options.content, 'battle-cannot-continue', {})),
    createElement('p', 'status-message', message),
  );
  const actions = createElement('div', 'status-actions');
  actions.append(
    createButton({
      className: 'primary-button',
      text:
        mode === 'campaign'
          ? formatWording(options.content, 'battle-return-formation-restart', {})
          : formatWording(options.content, 'battle-return-formation-screen', {}),
      focusKey: 'return-formation-error',
      onClick: () => {
        if (options.onReturnToFormation !== undefined) {
          options.onReturnToFormation();
        } else {
          options.onReturnToMap?.();
        }
      },
    }),
  );
  card.append(actions);
  section.append(card);
  return section;
}

function createTopBarForStaticScreen(options: BattleScreenOptions): HTMLElement {
  const {
    content,
    snapshot,
    problems,
    problemsExpanded,
    onToggleProblems,
    onToggleEnemySpeed,
    onReturnToFormation,
  } = options;
  const mode = resolveScreenMode(options);

  const topBar = createElement('header', 'top-bar');
  const headingGroup = createElement('div', 'heading-group');
  headingGroup.append(
    createElement('span', 'emblem-mark'),
    createElement(
      'h1',
      'screen-title',
      options.screenTitle ?? formatWording(content, 'battle-screen-title', { title: content.name }),
    ),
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
      text: formatEnemySpeedButtonText(isFast),
      focusKey: 'speed-toggle',
      ariaPressed: isFast,
      onClick: onToggleEnemySpeed,
    }),
  );
  if (mode === 'practice' && onReturnToFormation !== undefined) {
    topControls.append(
      createButton({
        className: 'secondary-button',
        text: formatWording(content, 'battle-return-formation', {}),
        focusKey: 'leave-battle',
        onClick: onReturnToFormation,
      }),
    );
  }
  topBar.append(topControls);
  return topBar;
}

function createActiveBattleView(options: BattleScreenOptions): ActiveBattleView {
  const mode = resolveScreenMode(options);
  const playerSide = options.snapshot.playerSide;
  const enemySide: BattleSide = playerSide === 'attacker' ? 'defender' : 'attacker';

  const shell = createElement('div', 'game-shell battle-shell');

  const topBar = createElement('header', 'top-bar');
  const headingGroup = createElement('div', 'heading-group');
  headingGroup.append(
    createElement('span', 'emblem-mark'),
    createElement(
      'h1',
      'screen-title',
      options.screenTitle ??
        formatWording(options.content, 'battle-screen-title', { title: options.content.name }),
    ),
  );
  topBar.append(headingGroup);

  const topControls = createElement('div', 'top-controls');
  const problemsSlot = createElement('div', 'problems-slot');
  const speedButton = createButton({
    className: 'secondary-button',
    focusKey: 'speed-toggle',
    onClick: () => view.latestOptions.onToggleEnemySpeed(),
  });
  topControls.append(problemsSlot, speedButton);
  if (mode === 'practice') {
    const leaveButton = createButton({
      className: 'secondary-button',
      text: formatWording(options.content, 'battle-return-formation', {}),
      focusKey: 'leave-battle',
      onClick: () => view.latestOptions.onReturnToFormation?.(),
    });
    topControls.append(leaveButton);
  }
  topBar.append(topControls);
  shell.append(topBar);

  const turnOrderBar = createElement('section', 'turn-order-bar');
  turnOrderBar.setAttribute('aria-label', '接下來 8 次行動順序');
  turnOrderBar.append(createElement('span', 'turn-order-label', '行動順序'));
  const turnOrderList = createElement('ol', 'turn-order-list');
  turnOrderBar.append(turnOrderList);
  shell.append(turnOrderBar);

  const battlefield = createElement('section', 'battlefield-board');
  battlefield.setAttribute('aria-label', formatWording(options.content, 'battle-board-label', {}));
  attachBattlefieldBackground(battlefield, options.contentAddress, options.content);
  const columnsPerRow = options.content.battleSettings.columnsPerRow;
  const unitCards = new Map<string, UnitCardView>();
  const getLatestOptions = (): BattleScreenOptions => view.latestOptions;

  const playerGroup = createElement('div', 'side-group side-group-attacker');
  const playerColumns = createElement('div', 'side-columns');
  playerColumns.append(
    buildBattleColumn(playerSide, true, 'back', columnsPerRow, options, unitCards, getLatestOptions),
    buildBattleColumn(playerSide, true, 'front', columnsPerRow, options, unitCards, getLatestOptions),
  );
  playerGroup.append(playerColumns);

  const centerDivider = createElement('div', 'battlefield-divider');
  centerDivider.setAttribute('aria-hidden', 'true');
  centerDivider.append(
    createElement('span', 'divider-crest', formatWording(options.content, 'battle-divider-crest', {})),
  );

  const enemyGroup = createElement('div', 'side-group side-group-defender');
  const enemyColumns = createElement('div', 'side-columns');
  enemyColumns.append(
    buildBattleColumn(enemySide, false, 'front', columnsPerRow, options, unitCards, getLatestOptions),
    buildBattleColumn(enemySide, false, 'back', columnsPerRow, options, unitCards, getLatestOptions),
  );
  enemyGroup.append(enemyColumns);

  battlefield.append(playerGroup, centerDivider, enemyGroup);
  shell.append(battlefield);

  const bottomArea = createElement('div', 'battle-bottom-area');
  const commandPanelSlot = createElement('div', 'command-panel-slot');
  const logPanel = createElement('section', 'battle-log-panel');
  logPanel.setAttribute('aria-label', '戰況紀錄');
  logPanel.append(createElement('h2', 'panel-heading', '戰況紀錄'));
  const battleLogList = createElement('ol', 'battle-log-list');
  battleLogList.setAttribute('aria-live', 'polite');
  logPanel.append(battleLogList);

  bottomArea.append(commandPanelSlot, logPanel);
  shell.append(bottomArea);

  const view: ActiveBattleView = {
    battleId: options.snapshot.battleId,
    shell,
    problemsSlot,
    speedButton,
    turnOrderList,
    unitCards,
    commandPanelSlot,
    battleLogList,
    lastProblemsKey: '',
    lastTurnOrderKey: '',
    lastCommandKey: '',
    lastLogKey: '',
    lastMotionId: 0,
    tacticShowId: null,
    tacticShowElement: null,
    latestOptions: options,
  };
  return view;
}

function updateTacticShow(view: ActiveBattleView, options: BattleScreenOptions): void {
  const { tacticShow, playerSide } = options.snapshot;
  if (view.tacticShowId === (tacticShow?.id ?? null)) return;
  view.tacticShowElement?.remove();
  view.tacticShowElement = null;
  view.tacticShowId = tacticShow?.id ?? null;
  if (tacticShow === null) return;
  view.tacticShowElement = createTacticShowElement(
    tacticShow,
    options.contentAddress,
    tacticShow.side === playerSide,
    () => view.latestOptions.onSkipTacticShow(),
    options.content,
  );
  view.shell.append(view.tacticShowElement);
}

function updateActiveBattleView(view: ActiveBattleView, options: BattleScreenOptions): void {
  view.latestOptions = options;
  const { snapshot, content, problems, problemsExpanded } = options;

  const problemsKey = `${problems.length}:${problemsExpanded ? 'open' : 'closed'}`;
  if (problemsKey !== view.lastProblemsKey) {
    view.lastProblemsKey = problemsKey;
    const control = createProblemsControl(problems, problemsExpanded, () => {
      view.latestOptions.onToggleProblems();
    });
    if (control === null) {
      view.problemsSlot.replaceChildren();
    } else {
      view.problemsSlot.replaceChildren(control);
    }
  }

  const isFast = snapshot.enemyDelayMilliseconds === fastEnemyDelayMilliseconds;
  view.speedButton.className = `secondary-button ${isFast ? 'is-speed-fast' : ''}`;
  view.speedButton.textContent = formatEnemySpeedButtonText(isFast);
  view.speedButton.setAttribute('aria-pressed', isFast ? 'true' : 'false');

  const turnOrderKey = `${snapshot.turnSequence}:${snapshot.state.activeUnitId ?? ''}:${snapshot.turnOrder.join(',')}`;
  if (turnOrderKey !== view.lastTurnOrderKey) {
    view.lastTurnOrderKey = turnOrderKey;
    renderTurnOrderItems(view.turnOrderList, snapshot, content);
  }

  for (const unit of snapshot.state.units) {
    const cardView = view.unitCards.get(unit.unitId);
    if (cardView !== undefined) {
      updateUnitCardView(cardView, unit, options);
    }
  }

  for (const item of snapshot.motionItems) {
    if (item.id <= view.lastMotionId) continue;
    view.lastMotionId = item.id;
    const unit = snapshot.state.units.find((entry) => entry.unitId === item.unitId);
    const cardView = view.unitCards.get(item.unitId);
    if (unit === undefined || cardView === undefined) continue;
    playUnitMotion(cardView.card, item, unit.side === snapshot.playerSide);
  }
  updateTacticShow(view, options);

  const interactionKey =
    snapshot.interaction.phase === 'selecting-target'
      ? `selecting-target:${snapshot.interaction.commandKind}`
      : snapshot.interaction.phase;
  const commandKey = [
    snapshot.turnSequence,
    snapshot.state.activeUnitId ?? '',
    interactionKey,
    snapshot.availableCommands.canAttack ? '1' : '0',
    snapshot.availableCommands.canTrait ? '1' : '0',
    snapshot.availableCommands.canWait ? '1' : '0',
    snapshot.availableCommands.canRetreat ? '1' : '0',
    snapshot.availableCommands.traitStatusText,
  ].join('|');
  if (commandKey !== view.lastCommandKey) {
    view.lastCommandKey = commandKey;
    view.commandPanelSlot.replaceChildren(buildCommandPanel(options));
  }

  const latestLogId = snapshot.logEntries[0]?.id ?? 0;
  const logKey = `${snapshot.logEntries.length}:${latestLogId}`;
  if (logKey !== view.lastLogKey) {
    view.lastLogKey = logKey;
    renderBattleLogItems(view.battleLogList, snapshot, content);
  }
}

export function renderBattleScreen(container: HTMLElement, options: BattleScreenOptions): void {
  const { snapshot } = options;

  if (snapshot.interaction.phase === 'error') {
    activeBattleViews.delete(container);
    const shell = createElement('div', 'game-shell battle-shell');
    shell.append(createTopBarForStaticScreen(options), renderErrorBody(options));
    container.replaceChildren(shell);
    return;
  }

  if (snapshot.interaction.phase === 'ended') {
    activeBattleViews.delete(container);
    const shell = createElement('div', 'game-shell battle-shell');
    shell.append(createTopBarForStaticScreen(options), renderResultBody(options));
    container.replaceChildren(shell);
    return;
  }

  let view = activeBattleViews.get(container);
  if (
    view === undefined ||
    view.battleId !== snapshot.battleId ||
    view.shell.parentElement !== container
  ) {
    view = createActiveBattleView(options);
    activeBattleViews.set(container, view);
    container.replaceChildren(view.shell);
  }

  updateActiveBattleView(view, options);
}
