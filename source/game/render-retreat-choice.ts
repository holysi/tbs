import type { GameContent } from '../contracts/content.ts';
import type { RetreatChoice, StrategyCheck, StrategyEngine, StrategyState } from '../contracts/strategy.ts';
import { formatWording } from '../content/wording.ts';
import { formatInteger } from './battle-formatters.ts';
import { createElement, createButton } from './element-helpers.ts';
import { createOfficerTile } from './officer-tile.ts';
import { findOfficerName, findProvinceName } from './strategy-formatters.ts';

export type RetreatChoiceOverlayOptions = {
  content: GameContent;
  contentAddress: string;
  state: StrategyState;
  strategyEngine: StrategyEngine;
  choices: RetreatChoice[];
  check: StrategyCheck;
  errorMessage: string | null;
  onChoose: (officerId: string, provinceId: string) => void;
  onSuggest: () => void;
  onConfirm: () => void;
};

const waitingLabel = '後方待命';

function buildShelterOverview(options: RetreatChoiceOverlayOptions): HTMLElement {
  const { content, state, strategyEngine, choices } = options;
  const list = createElement('ul', 'retreat-shelter-list');
  for (const provinceId of strategyEngine.listRetreatProvinceIds(state, content)) {
    const summary = strategyEngine.summarizeProvince(state, provinceId, content);
    const chosen = choices.filter((entry) => entry.provinceId === provinceId).length;
    const current = summary.officerIds.length + summary.arrivingOfficerIds.length;
    const item = createElement('li', chosen > summary.freeSeats ? 'is-over' : '');
    const countText = chosen > 0 ? `${current} + ${chosen}` : String(current);
    const shelterText =
      current === 0
        ? formatWording(content, 'retreat-shelter-empty', {
            count: countText,
            seats: String(summary.officerSeats),
            reserves: formatInteger(summary.reserves),
          })
        : formatWording(content, 'retreat-shelter-occupied', {
            count: countText,
            seats: String(summary.officerSeats),
            reserves: formatInteger(summary.reserves),
          });
    item.append(
      createElement('strong', '', findProvinceName(content, provinceId)),
      createElement('span', '', shelterText),
    );
    list.append(item);
  }
  return list;
}

function buildChoiceRow(options: RetreatChoiceOverlayOptions, choice: RetreatChoice): HTMLElement {
  const { content, state, strategyEngine, onChoose } = options;
  const remnant =
    state.pendingRetreat!.remnants.find((entry) => entry.officerId === choice.officerId)?.troops ?? 0;
  const row = createElement('div', 'retreat-row');
  const select = document.createElement('select');
  select.className = 'text-input';
  select.dataset['focusKey'] = `retreat-${choice.officerId}`;
  select.setAttribute('aria-label', `${findOfficerName(state, content, choice.officerId)}撤退到`);
  for (const provinceId of [...strategyEngine.listRetreatProvinceIds(state, content), '']) {
    const option = document.createElement('option');
    option.value = provinceId;
    option.textContent = provinceId === '' ? waitingLabel : findProvinceName(content, provinceId);
    option.selected = provinceId === choice.provinceId;
    select.append(option);
  }
  select.addEventListener('change', () => onChoose(choice.officerId, select.value));
  row.append(
    createOfficerTile({
      ...options,
      officerId: choice.officerId,
      note: remnant > 0 ? `殘兵 ${formatInteger(remnant)}` : '',
    }),
    select,
  );
  return row;
}

export function createRetreatChoiceOverlay(options: RetreatChoiceOverlayOptions): HTMLElement {
  const { content, state, choices, check, errorMessage, onSuggest, onConfirm } = options;
  const provinceName = findProvinceName(content, state.pendingRetreat!.provinceId);
  const backdrop = createElement('div', 'modal-backdrop');
  const dialog = createElement('div', 'modal-dialog siege-dialog');
  dialog.setAttribute('role', 'dialog');
  dialog.setAttribute('aria-modal', 'true');
  dialog.setAttribute('aria-label', '選擇撤退地點');
  dialog.append(
    createElement(
      'h2',
      'modal-title',
      formatWording(content, 'retreat-dialog-title', { province: provinceName }),
    ),
    createElement(
      'p',
      'modal-subtitle',
      formatWording(content, 'retreat-dialog-subtitle'),
    ),
    buildShelterOverview(options),
  );
  const rows = createElement('div', 'retreat-rows');
  for (const choice of choices) rows.append(buildChoiceRow(options, choice));
  dialog.append(rows);
  const problem = errorMessage ?? (check.isAllowed ? null : check.reason);
  if (problem !== null) {
    const error = createElement('p', 'inline-error', problem);
    error.setAttribute('role', 'alert');
    dialog.append(error);
  }
  const actions = createElement('div', 'modal-actions');
  actions.append(
    createButton({
      className: 'secondary-button',
      text: '自動分配',
      focusKey: 'retreat-suggest',
      onClick: onSuggest,
    }),
    createButton({
      className: 'primary-button',
      text: '確認撤退',
      disabled: !check.isAllowed,
      focusKey: 'retreat-confirm',
      onClick: onConfirm,
    }),
  );
  dialog.append(actions);
  backdrop.append(dialog);
  return backdrop;
}
