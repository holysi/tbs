import type { ContentProblem, GameContent } from '../contracts/content.ts';
import type { DuelFighter } from '../contracts/duel.ts';
import { formatWording } from '../content/wording.ts';
import { assignHotkeys } from './battle-hotkeys.ts';
import {
  formatEnemySpeedButtonText,
  resolvePortraitAddress,
} from './battle-formatters.ts';
import { fastEnemyDelayMilliseconds } from './action-playback.ts';
import {
  buildDuelFighterDisplay,
  buildDuelTurnOrderDisplay,
} from './duel-formatters.ts';
import type { DungeonSessionSnapshot } from './dungeon-session.ts';
import { continueAnimation } from './continue-animation.ts';
import { playEffect } from './effect-stage.ts';
import { createButton, createElement, createPortraitBox } from './element-helpers.ts';
import { createProblemsControl } from './render-problems-panel.ts';

export type DuelScreenOptions = {
  content: GameContent;
  contentAddress: string;
  snapshot: DungeonSessionSnapshot;
  problems: ContentProblem[];
  problemsExpanded: boolean;
  onToggleProblems: () => void;
  onToggleEnemySpeed: () => void;
  onSelectAttack: () => void;
  onSelectSkill: (skillId: string, turnSequence: number) => void;
  onSelectDefend: (turnSequence: number) => void;
  onSelectItem: (itemId?: string) => void;
  onCancelSelection: () => void;
  onSubmitTarget: (targetFighterId: string, turnSequence: number) => void;
};

function attachDuelBackground(
  shell: HTMLElement,
  contentAddress: string,
  backgroundPath: string,
): void {
  const address = resolvePortraitAddress(contentAddress, backgroundPath);
  if (address === null) return;
  const image = document.createElement('img');
  image.className = 'dungeon-background-image';
  image.alt = '';
  image.hidden = true;
  image.addEventListener('load', () => {
    image.hidden = false;
  });
  image.addEventListener('error', () => {
    image.remove();
  });
  image.src = address;
  shell.append(image);
  if (image.complete && image.naturalWidth > 0) {
    image.hidden = false;
  }
}

function buildFighterCard(
  fighter: DuelFighter,
  options: DuelScreenOptions,
): HTMLElement {
  const { snapshot, contentAddress, onSubmitTarget } = options;
  const duel = snapshot.state.duel!;
  const display = buildDuelFighterDisplay(
    fighter,
    duel.activeFighterId,
    contentAddress,
    options.content,
  );
  const isSelectingTarget = snapshot.interaction.phase === 'duel-selecting-target';
  const targetOption = isSelectingTarget
    ? snapshot.duelTargetOptions.get(fighter.fighterId)
    : undefined;
  const isTargetable = targetOption !== undefined;
  const visualSide = display.side === 'player' ? 'attacker' : 'defender';

  const card = createButton({
    className: [
      'unit-card',
      'duel-fighter-card',
      `unit-side-${visualSide}`,
      display.isActive ? 'is-active-unit' : '',
      display.isFallen ? 'is-routed' : '',
      isTargetable ? 'is-targetable' : '',
      isSelectingTarget && !isTargetable ? 'is-not-targetable' : '',
    ]
      .filter((name) => name !== '')
      .join(' '),
    disabled: !isTargetable,
    focusKey: `duel-fighter-${display.fighterId}`,
    ariaLabel: isTargetable
      ? `選擇目標：${display.name}，${targetOption.previewText}`
      : `${display.side === 'player' ? '我方' : '敵方'} ${display.name}，體力 ${display.healthText}`,
    onClick: () => onSubmitTarget(display.fighterId, snapshot.turnSequence),
  });

  card.append(
    createPortraitBox(
      display.portraitAddress,
      display.surnameInitial,
      display.side === 'player' ? 'var(--ally)' : 'var(--enemy)',
    ),
  );

  const cardBody = createElement('div', 'unit-card-body');
  const details = createElement('div', 'unit-card-info');

  const header = createElement('div', 'unit-card-header');
  header.append(createElement('span', 'unit-name', display.name));
  if (display.isActive) {
    header.append(createElement('span', 'status-pill status-pill-active', '行動中'));
  } else if (display.isFallen) {
    header.append(createElement('span', 'status-pill status-pill-routed', '退場'));
  }
  details.append(header);

  const healthRow = createElement('div', 'troops-row');
  const barTrack = createElement('div', 'troops-bar-track');
  barTrack.setAttribute('role', 'progressbar');
  barTrack.setAttribute('aria-label', `${display.name}體力`);
  barTrack.setAttribute('aria-valuemin', '0');
  barTrack.setAttribute('aria-valuemax', String(display.maximumHealth));
  barTrack.setAttribute('aria-valuenow', String(display.health));
  const barFill = createElement(
    'div',
    display.healthPercentage <= 30 ? 'troops-bar-fill is-low' : 'troops-bar-fill',
  );
  barFill.style.width = `${display.healthPercentage}%`;
  barTrack.append(barFill);
  healthRow.append(barTrack, createElement('span', 'troops-value', display.healthText));
  details.append(healthRow);

  const statsRow = createElement('div', 'unit-stats-row duel-skill-chips-row');
  if (display.skills.length === 0) {
    statsRow.append(createElement('span', 'stat-chip', '無個人技能'));
  } else {
    for (const skill of display.skills) {
      statsRow.append(
        createElement(
          'span',
          `stat-chip ${skill.cooldownTurnsLeft > 0 ? 'stat-chip-cooldown' : 'stat-chip-ready'}`,
          skill.statusText,
        ),
      );
    }
  }
  details.append(statsRow);

  if (display.isDefending || display.isProtected) {
    const statusRow = createElement('div', 'unit-status-row');
    if (display.isDefending) {
      statusRow.append(createElement('span', 'status-pill status-pill-guard', '防禦中'));
    }
    if (display.isProtected) {
      statusRow.append(
        createElement(
          'span',
          'status-pill status-pill-shield',
          formatWording(options.content, 'duel-protected-status', {}),
        ),
      );
    }
    details.append(statusRow);
  }

  cardBody.append(details);

  if (targetOption !== undefined) {
    const previewBar = createElement('div', 'target-preview-bar');
    previewBar.append(createElement('span', 'target-damage-text', targetOption.previewText));
    cardBody.append(previewBar);
  }
  card.append(cardBody);

  const fighterFeedback = snapshot.feedbackItems.filter(
    (item) => item.fighterId === fighter.fighterId,
  );
  const fighterEffects = snapshot.effectItems.filter(
    (item) => item.targetId === fighter.fighterId,
  );
  for (const item of fighterEffects) playEffect(item, card);
  if (fighterFeedback.length > 0) {
    const feedbackLayer = createElement('div', 'unit-feedback-layer');
    feedbackLayer.setAttribute('aria-hidden', 'true');
    for (const item of fighterFeedback) {
      const badge = createElement('span', `unit-feedback-badge duel-feedback-${item.kind}`, item.text);
      continueAnimation(badge, item, item.delayMilliseconds);
      feedbackLayer.append(badge);
    }
    card.append(feedbackLayer);
  }

  return card;
}

export function renderDuelScreen(
  container: HTMLElement,
  options: DuelScreenOptions,
): void {
  const {
    content,
    contentAddress,
    snapshot,
    problems,
    problemsExpanded,
    onToggleProblems,
    onToggleEnemySpeed,
    onSelectAttack,
    onSelectSkill,
    onSelectDefend,
    onSelectItem,
    onCancelSelection,
  } = options;

  const duel = snapshot.state.duel;
  if (duel === null) return;

  const dungeon = content.adventure?.dungeons.find(
    (entry) => entry.id === snapshot.state.dungeonId,
  );
  const floorNumber = snapshot.state.floorIndex + 1;
  const room =
    snapshot.state.roomIndex === null
      ? undefined
      : dungeon?.floors[snapshot.state.floorIndex]?.rooms[snapshot.state.roomIndex];
  const titleText = `${dungeon?.name ?? snapshot.state.dungeonId}｜第 ${floorNumber} 層${room !== undefined ? `｜${room.name}` : ''}`;

  const shell = createElement('div', 'game-shell battle-shell duel-shell');
  if (dungeon !== undefined) {
    attachDuelBackground(shell, contentAddress, dungeon.background);
  }

  const topBar = createElement('header', 'top-bar');
  const headingGroup = createElement('div', 'heading-group');
  headingGroup.append(
    createElement('span', 'emblem-mark'),
    createElement('h1', 'screen-title', titleText),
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
      focusKey: 'duel-speed-toggle',
      ariaPressed: isFast,
      onClick: onToggleEnemySpeed,
    }),
  );
  topBar.append(topControls);
  shell.append(topBar);

  const turnOrderBar = createElement('section', 'turn-order-bar');
  turnOrderBar.setAttribute('aria-label', '接下來 6 次行動順序');
  turnOrderBar.append(createElement('span', 'turn-order-label', '行動順序'));
  const turnOrderList = createElement('ol', 'turn-order-list');
  const orderItems = buildDuelTurnOrderDisplay(
    snapshot.duelTurnOrder,
    duel.fighters,
    duel.activeFighterId,
  );
  for (const item of orderItems) {
    const visualSide = item.side === 'player' ? 'attacker' : 'defender';
    const chip = createElement(
      'li',
      `turn-chip turn-chip-${visualSide} ${item.isCurrent ? 'is-current-turn' : ''}`,
    );
    if (item.isCurrent) {
      chip.setAttribute('aria-current', 'step');
    }
    chip.append(
      createElement('span', 'turn-chip-side', item.isCurrent ? '目前' : item.sideLabel),
      createElement('span', 'turn-chip-name', item.name),
    );
    turnOrderList.append(chip);
  }
  turnOrderBar.append(turnOrderList);
  shell.append(turnOrderBar);

  const arena = createElement('section', 'duel-arena-board');
  arena.setAttribute('aria-label', '個人戰戰場');

  const playerColumn = createElement('div', 'duel-side-column side-attacker');
  playerColumn.append(
    createElement('h2', 'column-heading', formatWording(content, 'duel-player-heading', {})),
  );
  const playerList = createElement('div', 'duel-fighter-list');
  for (const fighter of duel.fighters.filter((entry) => entry.side === 'player')) {
    playerList.append(buildFighterCard(fighter, options));
  }
  playerColumn.append(playerList);

  const divider = createElement('div', 'battlefield-divider');
  divider.append(createElement('span', 'battlefield-divider-label', '對決'));

  const enemyColumn = createElement('div', 'duel-side-column side-defender');
  enemyColumn.append(createElement('h2', 'column-heading', '敵方'));
  const enemyList = createElement('div', 'duel-fighter-list');
  for (const fighter of duel.fighters.filter((entry) => entry.side === 'enemy')) {
    enemyList.append(buildFighterCard(fighter, options));
  }
  enemyColumn.append(enemyList);

  arena.append(playerColumn, divider, enemyColumn);
  shell.append(arena);

  const bottomArea = createElement('div', 'battle-bottom-area');

  const commandPanel = createElement('section', 'command-panel');
  commandPanel.setAttribute('aria-label', '個人戰指令面板');

  const activeFighter = duel.fighters.find((entry) => entry.fighterId === duel.activeFighterId);
  const isPlayerTurn =
    snapshot.interaction.phase === 'duel-player-idle' ||
    snapshot.interaction.phase === 'duel-selecting-target' ||
    snapshot.interaction.phase === 'duel-choosing-item';

  let headingText = '等待個人戰更新';
  if (snapshot.interaction.phase === 'duel-enemy-waiting' && activeFighter !== undefined) {
    headingText = `敵方行動中：${activeFighter.name}`;
  } else if (isPlayerTurn && activeFighter !== undefined) {
    headingText = `輪到我方：${activeFighter.name}`;
  } else if (snapshot.interaction.phase === 'busy') {
    headingText = '正在結算行動…';
  }

  const commandHeader = createElement('div', 'command-header-row');
  commandHeader.append(createElement('h2', 'panel-heading', headingText));
  if (
    snapshot.interaction.phase === 'duel-selecting-target' ||
    snapshot.interaction.phase === 'duel-choosing-item'
  ) {
    commandHeader.append(
      createButton({
        className: 'secondary-button compact-button',
        text: '取消選擇（Esc）',
        focusKey: 'duel-cancel-selection',
        onClick: onCancelSelection,
      }),
    );
  }
  commandPanel.append(commandHeader);

  if (snapshot.interaction.phase === 'duel-choosing-item') {
    const itemPicker = createElement('div', 'duel-item-picker-row');
    const itemButtons = snapshot.duelCommands.usableHealingItems.map((item) =>
        createButton({
          className: 'secondary-button compact-button',
          text: `${item.name} ×${item.count}（恢復 ${Math.round(item.share * 100)}%）`,
          focusKey: `duel-pick-item-${item.itemId}`,
          onClick: () => onSelectItem(item.itemId),
        }),
    );
    assignHotkeys(itemButtons);
    itemPicker.append(...itemButtons);
    commandPanel.append(itemPicker);
  } else {
    const summary = snapshot.duelCommands;
    const isSelectingAttack =
      snapshot.interaction.phase === 'duel-selecting-target' &&
      snapshot.interaction.selection.mode === 'attack';
    const selectedSkillId =
      snapshot.interaction.phase === 'duel-selecting-target' &&
      snapshot.interaction.selection.mode === 'skill'
        ? snapshot.interaction.selection.skillId
        : null;
    const isSelectingItem =
      snapshot.interaction.phase === 'duel-selecting-target' &&
      snapshot.interaction.selection.mode === 'use-item';

    const commandStack = createElement('div', 'duel-commands-stack');
    const basicGrid = createElement('div', 'command-buttons-grid is-three-columns duel-basic-commands-row');

    const attackButton = createButton({
      className: `command-button duel-command-button ${isSelectingAttack ? 'is-command-selected' : ''}`,
      disabled: !isPlayerTurn || !summary.canAttack,
      focusKey: 'duel-command-attack',
      ariaPressed: isSelectingAttack,
      onClick: onSelectAttack,
    });
    attackButton.append(
      createElement('span', 'command-button-title', '攻擊'),
      createElement('span', 'command-button-note', '選擇存活敵人普通攻擊'),
    );

    const defendButton = createButton({
      className: 'command-button duel-command-button',
      disabled: !isPlayerTurn || !summary.canDefend,
      focusKey: 'duel-command-defend',
      onClick: () => onSelectDefend(snapshot.turnSequence),
    });
    defendButton.append(
      createElement('span', 'command-button-title', '防禦'),
      createElement('span', 'command-button-note', '下次減傷一半並推進冷卻'),
    );

    const itemButton = createButton({
      className: `command-button duel-command-button ${isSelectingItem ? 'is-command-selected' : ''}`,
      disabled: !isPlayerTurn || !summary.canUseItem,
      focusKey: 'duel-command-item',
      ariaPressed: isSelectingItem,
      onClick: () => onSelectItem(),
    });
    itemButton.append(
      createElement('span', 'command-button-title', '道具'),
      createElement('span', 'command-button-note', summary.itemStatusText),
    );

    const commandButtons = [attackButton, defendButton, itemButton];
    basicGrid.append(...commandButtons);
    commandStack.append(basicGrid);

    const skillRow = createElement('div', 'duel-skill-commands-row');
    if (summary.skills.length === 0) {
      skillRow.append(
        createElement(
          'p',
          'detail-hint duel-no-skill-hint',
          formatWording(content, 'duel-no-skills-hint', {}),
        ),
      );
    } else {
      for (const skill of summary.skills) {
        const isSelected = selectedSkillId === skill.skillId;
        const skillButton = createButton({
          className: `command-button duel-command-button duel-skill-button ${isSelected ? 'is-command-selected' : ''}`,
          disabled: !isPlayerTurn || !skill.canUse,
          focusKey: `duel-command-skill-${skill.skillId}`,
          ariaPressed: isSelected,
          onClick: () => onSelectSkill(skill.skillId, snapshot.turnSequence),
        });
        skillButton.dataset['skillId'] = skill.skillId;
        skillButton.dataset['shortcut'] = String(skill.shortcutNumber);
        skillButton.append(
          createElement('span', 'command-button-title', skill.name),
          createElement(
            'span',
            'command-button-note',
            skill.canUse ? (skill.estimateText ?? skill.description) : skill.statusText,
          ),
        );
        commandButtons.push(skillButton);
        skillRow.append(skillButton);
      }
    }
    assignHotkeys(commandButtons);
    commandStack.append(skillRow);
    commandPanel.append(commandStack);
  }

  const settings = content.adventure?.settings;
  const chanceNote =
    settings === undefined
      ? ''
      : `每次攻擊有 ${Math.round(settings.duelMissChance * 100)}% 落空、${Math.round(settings.duelCriticalChance * 100)}% 爆擊（×${settings.duelCriticalMultiplier}）。`;
  const hintText =
    snapshot.interaction.phase === 'duel-selecting-target'
      ? `請點選標示的合法目標，或按 Esc 取消。${chanceNote}`
      : snapshot.interaction.phase === 'duel-enemy-waiting'
        ? '敵方正在行動中…'
        : `請選擇個人戰指令，可按按鈕上標示的按鍵。${chanceNote}`;
  commandPanel.append(createElement('p', 'command-hint', hintText));

  const logPanel = createElement('section', 'battle-log-panel');
  logPanel.append(createElement('h2', 'panel-heading', '戰鬥紀錄'));
  const logList = createElement('ol', 'battle-log-list');
  logList.setAttribute('aria-live', 'polite');
  for (let index = 0; index < snapshot.logEntries.length; index += 1) {
    const entry = snapshot.logEntries[index]!;
    logList.append(
      createElement('li', `battle-log-item ${index === 0 ? 'is-latest-log' : ''}`, entry.text),
    );
  }
  logPanel.append(logList);

  bottomArea.append(commandPanel, logPanel);
  shell.append(bottomArea);

  container.replaceChildren(shell);
}
