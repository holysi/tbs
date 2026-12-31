import type { DungeonRoom } from '../contracts/adventure.ts';
import type { ContentProblem, GameContent } from '../contracts/content.ts';
import type { StrategyState, StrategyStep } from '../contracts/strategy.ts';
import { formatWording } from '../content/wording.ts';
import {
  formatEnemySpeedButtonText,
  formatInteger,
  getSurnameInitial,
  resolvePortraitAddress,
} from './battle-formatters.ts';
import { fastEnemyDelayMilliseconds } from './action-playback.ts';
import {
  buildDungeonResultSummary,
  describeDefeatedEnemies,
  formatDungeonGrowthText,
  formatItemStackList,
  formatRoomKindLabel,
  resolveHealingItemName,
} from './duel-formatters.ts';
import type { DungeonSessionSnapshot } from './dungeon-session.ts';
import { createButton, createElement, createPortraitBox } from './element-helpers.ts';
import { calculateDefeatExperience } from '../rules/dungeon/enemies.ts';
import { createProblemsControl } from './render-problems-panel.ts';

export type DungeonScreenOptions = {
  content: GameContent;
  contentAddress: string;
  strategyState: StrategyState;
  finishStep?: StrategyStep | null;
  snapshot: DungeonSessionSnapshot;
  problems: ContentProblem[];
  problemsExpanded: boolean;
  onToggleProblems: () => void;
  onToggleEnemySpeed: () => void;
  onEnterRoom: (roomIndex: number, turnSequence: number) => void;
  onGoDeeper: (turnSequence: number) => void;
  onLeaveDungeon: (turnSequence: number) => void;
  onReturnToMap: () => void;
  onRetryStart?: () => void;
};

function attachDungeonBackground(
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

function describeRoomDetails(room: DungeonRoom, content: GameContent): string {
  const adventure = content.adventure;
  if (room.kind === 'rest') {
    return `恢復存活隊友 ${Math.round(room.healShare * 100)}% 最大體力`;
  }
  if (room.kind === 'treasure') {
    return '可直接取得寶箱中的戰利品';
  }
  const enemyNames = room.enemyIds.map(
    (id) => adventure?.duelEnemies.find((entry) => entry.id === id)?.name ?? id,
  );
  return `敵人：${enemyNames.join('、')}｜全數打敗後每人經驗 +${formatInteger(calculateDefeatExperience(room.enemyIds, content))}`;
}

export function renderDungeonScreen(
  container: HTMLElement,
  options: DungeonScreenOptions,
): void {
  const {
    content,
    contentAddress,
    strategyState,
    finishStep,
    snapshot,
    problems,
    problemsExpanded,
    onToggleProblems,
    onToggleEnemySpeed,
    onEnterRoom,
    onGoDeeper,
    onLeaveDungeon,
    onReturnToMap,
    onRetryStart,
  } = options;

  const dungeon = content.adventure?.dungeons.find(
    (entry) => entry.id === snapshot.state.dungeonId,
  );
  const dungeonName = dungeon?.name ?? snapshot.state.dungeonId;
  const totalFloors = dungeon?.floors.length ?? 1;
  const currentFloorNumber = snapshot.state.floorIndex + 1;

  const shell = createElement('div', 'game-shell dungeon-shell');
  if (dungeon !== undefined) {
    attachDungeonBackground(shell, contentAddress, dungeon.background);
  }

  const topBar = createElement('header', 'top-bar dungeon-top-bar');
  const headingGroup = createElement('div', 'heading-group');
  headingGroup.append(
    createElement('span', 'emblem-mark'),
    createElement(
      'h1',
      'screen-title',
      `${dungeonName}｜第 ${currentFloorNumber} / ${totalFloors} 層`,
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
      focusKey: 'dungeon-speed-toggle',
      ariaPressed: isFast,
      onClick: onToggleEnemySpeed,
    }),
  );
  topBar.append(topControls);
  shell.append(topBar);

  if (snapshot.interaction.phase === 'error') {
    const errorSection = createElement('section', 'battle-error-section');
    const card = createElement('div', 'status-card status-card-error');
    card.append(
      createElement('h2', 'status-title', '迷宮無法繼續'),
      createElement('p', 'status-message', snapshot.interaction.message),
    );
    const actions = createElement('div', 'status-actions');
    if (onRetryStart !== undefined) {
      actions.append(
        createButton({
          className: 'primary-button',
          text: '重新嘗試',
          focusKey: 'dungeon-retry',
          onClick: onRetryStart,
        }),
      );
    }
    actions.append(
      createButton({
        className: 'secondary-button',
        text: '返回地圖',
        focusKey: 'dungeon-error-return',
        onClick: onReturnToMap,
      }),
    );
    card.append(actions);
    errorSection.append(card);
    shell.append(errorSection);
    container.replaceChildren(shell);
    return;
  }

  if (snapshot.state.phase === 'finished') {
    const summary = buildDungeonResultSummary(
      snapshot.state,
      strategyState,
      content,
      finishStep,
      false,
    );
    const resultSection = createElement('section', 'result-section dungeon-result-section');
    const bannerClass =
      summary.result === 'defeated'
        ? 'result-banner result-defeat'
        : 'result-banner result-victory';
    const banner = createElement('div', bannerClass);
    banner.append(
      createElement('h2', 'result-headline', summary.headline),
      createElement('p', 'result-reason', summary.subtitle),
    );
    resultSection.append(banner);

    const columns = createElement('div', 'result-columns');

    const lootCard = createElement('div', 'result-side-card');
    lootCard.append(createElement('h3', 'result-side-title', '本次戰利品與消耗'));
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
          createElement('li', 'result-unit-item', `獲得：${entry.name} ×${formatInteger(entry.count)}`),
        );
      }
    }
    if (summary.usedItems.length > 0) {
      for (const used of summary.usedItems) {
        lootList.append(
          createElement(
            'li',
            'result-unit-item',
            `已消耗：${used.name} ×${formatInteger(used.count)}（將從背包扣除）`,
          ),
        );
      }
    } else {
      lootList.append(createElement('li', 'result-unit-item', '用掉的道具：無'));
    }
    lootCard.append(lootList);

    const partyCard = createElement('div', 'result-side-card');
    partyCard.append(createElement('h3', 'result-side-title', '隊伍成長與狀態'));
    const partyList = createElement('ul', 'result-unit-list');
    partyList.append(
      createElement(
        'li',
        'result-unit-item',
        describeDefeatedEnemies(summary.defeatedEnemyCount, summary.defeatExperience, content),
      ),
    );
    for (const growth of summary.officerGrowths) {
      partyList.append(
        createElement(
          'li',
          `result-unit-item ${growth.health <= 0 ? 'is-routed' : ''}`,
          formatDungeonGrowthText(growth),
        ),
      );
    }
    partyCard.append(partyList);

    const logPanel = createElement('section', 'battle-log-panel');
    logPanel.append(createElement('h2', 'panel-heading', '迷宮紀錄'));
    const logList = createElement('ol', 'battle-log-list');
    for (let index = 0; index < snapshot.logEntries.length; index += 1) {
      const entry = snapshot.logEntries[index]!;
      logList.append(
        createElement('li', `battle-log-item ${index === 0 ? 'is-latest-log' : ''}`, entry.text),
      );
    }
    logPanel.append(logList);

    columns.append(lootCard, partyCard, logPanel);
    resultSection.append(columns);

    const actions = createElement('div', 'result-actions');
    actions.append(
      createButton({
        className: 'primary-button',
        text: '返回地圖',
        focusKey: 'dungeon-return-map',
        onClick: onReturnToMap,
      }),
    );
    resultSection.append(actions);
    shell.append(resultSection);
    container.replaceChildren(shell);
    return;
  }

  const contentGrid = createElement('div', 'dungeon-main-grid');

  const statusSidebar = createElement('aside', 'dungeon-status-panel');
  statusSidebar.append(createElement('h2', 'panel-heading', '探索隊伍'));
  const partyList = createElement('div', 'dungeon-party-list');
  for (const fighter of snapshot.state.fighters) {
    const percent =
      fighter.maximumHealth > 0
        ? Math.max(0, Math.min(100, Math.round((fighter.health / fighter.maximumHealth) * 100)))
        : 0;
    const card = createElement(
      'div',
      `dungeon-party-card ${fighter.health <= 0 ? 'is-fallen' : ''}`,
    );
    card.append(
      createPortraitBox(
        resolvePortraitAddress(contentAddress, fighter.portrait),
        getSurnameInitial(fighter.name, content),
        'var(--ally)',
      ),
    );
    const details = createElement('div', 'dungeon-party-details');
    const nameRow = createElement('div', 'roster-card-header');
    nameRow.append(createElement('span', 'unit-name', fighter.name));
    if (fighter.health <= 0) {
      nameRow.append(createElement('span', 'status-pill status-pill-routed', '退場'));
    }
    const barTrack = createElement('div', 'troops-bar-track');
    const barFill = createElement(
      'div',
      percent <= 30 ? 'troops-bar-fill is-low' : 'troops-bar-fill',
    );
    barFill.style.width = `${percent}%`;
    barTrack.append(barFill);
    details.append(
      nameRow,
      barTrack,
      createElement(
        'div',
        'roster-card-meta',
        `體力 ${formatInteger(fighter.health)} / ${formatInteger(fighter.maximumHealth)}`,
      ),
    );
    card.append(details);
    partyList.append(card);
  }
  statusSidebar.append(partyList);

  const bagBox = createElement('div', 'dungeon-bag-box');
  const { defeatedEnemyIds } = snapshot.state;
  bagBox.append(
    createElement('h3', 'section-subheading', '打敗的敵人'),
    createElement(
      'p',
      'detail-hint',
      defeatedEnemyIds.length === 0
        ? '尚未打敗敵人。'
        : `${formatInteger(defeatedEnemyIds.length)} 名，每人經驗 +${formatInteger(calculateDefeatExperience(defeatedEnemyIds, content))}（結算時獲得）`,
    ),
    createElement('h3', 'section-subheading', '目前戰利品'),
    createElement(
      'p',
      'detail-hint',
      snapshot.state.loot.length === 0
        ? '尚未取得戰利品。'
        : formatItemStackList(snapshot.state.loot, content),
    ),
    createElement(
      'h3',
      'section-subheading',
      formatWording(content, 'dungeon-carried-healing-items', {
        item: resolveHealingItemName(content, snapshot.state.healingItems),
      }),
    ),
    createElement(
      'p',
      'detail-hint',
      snapshot.state.healingItems.length === 0
        ? formatWording(content, 'dungeon-no-healing-item', { item: resolveHealingItemName(content) })
        : formatItemStackList(snapshot.state.healingItems, content),
    ),
  );
  statusSidebar.append(bagBox);

  const stagePanel = createElement('section', 'dungeon-stage-panel');
  if (snapshot.state.phase === 'choosing-room') {
    const floor = dungeon?.floors[snapshot.state.floorIndex];
    stagePanel.append(
      createElement('h2', 'dungeon-stage-title', `第 ${currentFloorNumber} 層｜請選擇前進路線`),
      createElement('p', 'detail-hint', '體力在各層之間不會自動恢復。隨時可以帶著已取得的戰利品撤離。'),
    );

    const roomGrid = createElement('div', 'dungeon-rooms-grid');
    const rooms = floor?.rooms ?? [];
    for (let roomIndex = 0; roomIndex < rooms.length; roomIndex += 1) {
      const room = rooms[roomIndex]!;
      const roomCard = createButton({
        className: `dungeon-room-card room-kind-${room.kind}`,
        focusKey: `dungeon-room-${roomIndex}`,
        onClick: () => onEnterRoom(roomIndex, snapshot.turnSequence),
      });
      roomCard.append(
        createElement('span', `room-kind-badge room-badge-${room.kind}`, formatRoomKindLabel(room.kind)),
        createElement('strong', 'dungeon-room-name', room.name),
        createElement('p', 'dungeon-room-description', describeRoomDetails(room, content)),
      );
      roomGrid.append(roomCard);
    }
    stagePanel.append(roomGrid);

    const leaveRow = createElement('div', 'dungeon-stage-actions');
    leaveRow.append(
      createButton({
        className: 'secondary-button',
        text: '帶著戰利品離開',
        focusKey: 'dungeon-leave',
        onClick: () => onLeaveDungeon(snapshot.turnSequence),
      }),
    );
    stagePanel.append(leaveRow);
  } else if (snapshot.state.phase === 'floor-cleared') {
    const warningHealingItemName = resolveHealingItemName(
      content,
      snapshot.state.usedItems.length > 0
        ? snapshot.state.usedItems
        : snapshot.state.healingItems,
    );
    stagePanel.append(
      createElement('h2', 'dungeon-stage-title', `已通過第 ${currentFloorNumber} 層`),
      createElement(
        'div',
        'confirm-warning-box',
        formatWording(content, 'dungeon-floor-cleared-warning', { item: warningHealingItemName }),
      ),
    );
    const actionsRow = createElement('div', 'dungeon-stage-actions');
    actionsRow.append(
      createButton({
        className: 'primary-button',
        text: `繼續深入（前往第 ${currentFloorNumber + 1} 層）`,
        focusKey: 'dungeon-go-deeper',
        onClick: () => onGoDeeper(snapshot.turnSequence),
      }),
      createButton({
        className: 'secondary-button',
        text: '帶著戰利品離開',
        focusKey: 'dungeon-leave',
        onClick: () => onLeaveDungeon(snapshot.turnSequence),
      }),
    );
    stagePanel.append(actionsRow);
  }

  contentGrid.append(statusSidebar, stagePanel);
  shell.append(contentGrid);

  const logPanel = createElement('section', 'battle-log-panel dungeon-log-panel');
  logPanel.append(createElement('h2', 'panel-heading', '探索紀錄'));
  const logList = createElement('ol', 'battle-log-list');
  logList.setAttribute('aria-live', 'polite');
  if (snapshot.logEntries.length === 0) {
    logList.append(createElement('li', 'battle-log-empty', '已踏入迷宮入口。'));
  } else {
    for (let index = 0; index < snapshot.logEntries.length; index += 1) {
      const entry = snapshot.logEntries[index]!;
      logList.append(
        createElement('li', `battle-log-item ${index === 0 ? 'is-latest-log' : ''}`, entry.text),
      );
    }
  }
  logPanel.append(logList);
  shell.append(logPanel);

  container.replaceChildren(shell);
}
