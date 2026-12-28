import type { ProvinceSummary } from '../contracts/strategy.ts';
import { formatInteger } from './battle-formatters.ts';
import { createButton, createElement } from './element-helpers.ts';
import { isOfficerActionable } from './officer-list.ts';
import { createOfficerTile } from './officer-tile.ts';
import type { StrategyScreenOptions } from './render-strategy-screen.ts';
import { findOfficerName, formatOfficerStatusText } from './strategy-formatters.ts';

export function buildReserveCard(summary: ProvinceSummary): HTMLElement {
  const isOver = summary.reserves > summary.reserveLimit;
  const card = createElement('div', 'action-card reserve-card');
  const track = createElement('div', 'troops-bar-track');
  const fill = createElement('div', `troops-bar-fill ${isOver ? 'is-over-limit' : ''}`);
  const share = summary.reserveLimit > 0 ? Math.min(1, summary.reserves / summary.reserveLimit) : 0;
  fill.style.width = `${Math.round(share * 100)}%`;
  track.append(fill);
  card.append(
    createElement(
      'h3',
      'action-card-title',
      `預備兵 ${formatInteger(summary.reserves)}／${formatInteger(summary.reserveLimit)}`,
    ),
    track,
    createElement(
      'p',
      'detail-hint',
      isOver
        ? '超過上限，每回合有部分超額的預備兵返鄉。'
        : `每回合增加 ${formatInteger(summary.reserveGrowth)} 人。補兵時優先使用，花費較低。`,
    ),
    createElement(
      'p',
      'detail-hint',
      `連接 ${summary.pathCount} 條路。路越多，能駐守的武將、預備兵上限和城兵越多。`,
    ),
    createElement(
      'p',
      'detail-hint',
      `守備隊 ${formatInteger(summary.garrisonTroops)} 人，由城兵 ${formatInteger(summary.militia)} 人和預備兵組成，武將全部敗退後上場。`,
    ),
  );
  return card;
}

function buildOrders(officerIds: string[], options: StrategyScreenOptions): HTMLElement {
  const { content, state, strategyEngine, selection, onAssignWork, onReplenishOfficers } = options;
  const { settings, scenario } = content.campaign!;
  const gold = state.factions.find((entry) => entry.factionId === scenario.playerFactionId)?.gold ?? 0;
  const count = officerIds.length;
  const plan = strategyEngine.planReplenishment(state, content, officerIds);
  const card = createElement('div', 'action-card station-orders');
  const buttons = createElement('div', 'station-order-buttons');
  const addWork = (kind: 'construct' | 'train', label: string, price: number): void => {
    const isAllowed = officerIds.every(
      (officerId) => strategyEngine.checkCommand(state, { kind, officerId }, content).isAllowed,
    );
    buttons.append(
      createButton({
        className: 'secondary-button compact-button',
        text: `${label}（${count} 點、${formatInteger(price * count)} 金）`,
        disabled: !isAllowed || state.actionPoints < count || gold < price * count,
        focusKey: `station-${kind}`,
        onClick: () => onAssignWork(kind, officerIds),
      }),
    );
  };
  addWork('construct', '內政', settings.constructionGold);
  addWork('train', '鍛鍊', settings.trainingGold);
  if (plan.missingTotalTroops > 0) {
    buttons.append(
      createButton({
        className: 'secondary-button compact-button',
        text: `補兵 +${formatInteger(plan.totalTroops)} 人（${formatInteger(plan.totalGold)} 金）`,
        disabled: plan.items.length === 0,
        focusKey: 'station-replenish',
        onClick: () => onReplenishOfficers(officerIds),
      }),
    );
  }
  card.append(
    createElement(
      'h3',
      'action-card-title',
      officerIds.map((id) => findOfficerName(state, content, id)).join('、'),
    ),
    createElement(
      'p',
      'detail-hint',
      selection.kind === 'rear'
        ? '在地圖點綠框的城派駐，下回合抵達。'
        : '在地圖點綠框的城派駐（下回合抵達），或點紅框的城進攻。',
    ),
    buttons,
  );
  return card;
}

export function buildStationSection(
  officerIds: string[],
  seats: number | null,
  options: StrategyScreenOptions,
): HTMLElement {
  const { content, state, pickedOfficerIds, onPickOfficers } = options;
  const officers = state.officers.filter((entry) => officerIds.includes(entry.officerId));
  const readyIds = officers.filter((entry) => canPick(entry.officerId)).map((entry) => entry.officerId);
  const picked = pickedOfficerIds.filter((id) => readyIds.includes(id));

  function canPick(officerId: string): boolean {
    const officer = officers.find((entry) => entry.officerId === officerId)!;
    return isOfficerActionable({ ...officer, troops: 1 }, state.turn);
  }

  const section = createElement('div', 'station-section');
  const toolbar = createElement('div', 'station-toolbar');
  toolbar.append(
    createElement(
      'h3',
      'section-subheading',
      `駐守武將 ${officers.length}${seats === null ? '' : `／${seats}`}（已選 ${picked.length}）`,
    ),
    createButton({
      className: 'secondary-button compact-button',
      text: '全選',
      ariaLabel: '全選可行動的武將',
      disabled: readyIds.length === 0,
      focusKey: 'station-pick-all',
      onClick: () => onPickOfficers(readyIds),
    }),
    createButton({
      className: 'secondary-button compact-button',
      text: '清除',
      disabled: picked.length === 0,
      focusKey: 'station-pick-none',
      onClick: () => onPickOfficers([]),
    }),
  );
  const list = createElement('div', 'station-officer-list');
  for (const officer of officers) {
    const isPicked = picked.includes(officer.officerId);
    list.append(
      createOfficerTile({
        ...options,
        officerId: officer.officerId,
        note: formatOfficerStatusText(officer, state.turn, content),
        isSelected: isPicked,
        isDisabled: !canPick(officer.officerId),
        focusKey: `station-officer-${officer.officerId}`,
        onClick: () =>
          onPickOfficers(
            isPicked ? picked.filter((id) => id !== officer.officerId) : [...picked, officer.officerId],
          ),
      }),
    );
  }
  if (officers.length === 0) {
    list.append(createElement('p', 'detail-hint', '沒有武將，可以從其他城派駐過來。'));
  }
  section.append(toolbar, list);
  if (picked.length > 0) section.append(buildOrders(picked, options));
  return section;
}
