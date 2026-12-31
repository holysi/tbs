import type { OfficerState } from '../contracts/strategy.ts';
import { formatWording } from '../content/wording.ts';
import { formatInteger } from './battle-formatters.ts';
import { createButton, createElement } from './element-helpers.ts';
import { isOfficerActionable } from './officer-list.ts';
import type { StrategyScreenOptions } from './render-strategy-screen.ts';
import { findProvinceName } from './strategy-formatters.ts';

export function buildRosterGroupHeader(
  provinceId: string,
  officers: OfficerState[],
  options: StrategyScreenOptions,
): HTMLElement {
  const { content, state, strategyEngine, selection, onSelectProvince, onSelectRear } = options;
  const collapsedIds = options.collapsedProvinceIds ?? [];
  const isCollapsed = collapsedIds.includes(provinceId);
  const isRear = provinceId === '';
  const name = isRear ? '後方待命' : findProvinceName(content, provinceId);
  const key = isRear ? 'rear' : provinceId;
  const isSelected = isRear
    ? selection.kind === 'rear'
    : selection.kind === 'province' && selection.provinceId === provinceId;
  const actionable = String(officers.filter((entry) => isOfficerActionable(entry, state.turn)).length);
  const summary = isRear ? null : strategyEngine.summarizeProvince(state, provinceId, content);
  const heading = summary?.isCapital ? formatWording(content, 'province-heading-capital', { name }) : name;
  const summaryText = summary === null
    ? `${officers.length} 人｜可行動 ${actionable}`
    : isCollapsed
      ? formatWording(content, 'strategy-group-summary-collapsed', {
          count: String(summary.officerIds.length),
          seats: String(summary.officerSeats),
          actionable,
        })
      : formatWording(content, 'strategy-group-summary', {
          count: String(summary.officerIds.length),
          seats: String(summary.officerSeats),
          reserves: formatInteger(summary.reserves),
        });

  const row = createElement('div', `roster-group-row ${isSelected ? 'is-selected' : ''}`);
  const header = createButton({
    className: `roster-group-header ${isSelected ? 'is-selected' : ''}`,
    focusKey: `roster-group-${key}`,
    ariaPressed: isSelected,
    onClick: () => (isRear ? onSelectRear() : onSelectProvince(provinceId)),
  });
  header.append(
    createElement('strong', '', heading),
    createElement('span', '', summaryText),
  );
  row.append(
    createButton({
      className: 'roster-fold-button',
      text: isCollapsed ? '▶' : '▼',
      ariaLabel: `${isCollapsed ? '展開' : '收合'}${name}`,
      ariaExpanded: !isCollapsed,
      focusKey: `roster-fold-${key}`,
      onClick: () =>
        options.onChangeCollapsedProvinces?.(
          isCollapsed ? collapsedIds.filter((id) => id !== provinceId) : [...collapsedIds, provinceId],
        ),
    }),
    header,
  );
  return row;
}

export function buildFoldAllButton(provinceIds: string[], options: StrategyScreenOptions): HTMLElement {
  const collapsedIds = options.collapsedProvinceIds ?? [];
  const isAllCollapsed = provinceIds.every((id) => collapsedIds.includes(id));
  return createButton({
    className: 'roster-sort-button roster-fold-all-button',
    text: isAllCollapsed ? '全部展開' : '全部收合',
    focusKey: 'roster-fold-all',
    onClick: () => options.onChangeCollapsedProvinces?.(isAllCollapsed ? [] : provinceIds),
  });
}
