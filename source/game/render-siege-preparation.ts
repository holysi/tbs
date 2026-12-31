import type { GameContent } from '../contracts/content.ts';
import type { StrategyEngine, StrategyState } from '../contracts/strategy.ts';
import { formatWording } from '../content/wording.ts';
import { formatInteger } from './battle-formatters.ts';
import { createButton, createElement } from './element-helpers.ts';
import { createOfficerTile } from './officer-tile.ts';
import { countRemainingGuards, forecastSiege } from './siege-summary.ts';
import type { TeamDraft } from './siege-teams.ts';
import {
  calculateCombinedStrength,
  findFactionName,
  findOfficerName,
  findProvinceName,
} from './strategy-formatters.ts';

export type SiegePreparationOverlayOptions = {
  content: GameContent;
  contentAddress: string;
  state: StrategyState;
  strategyEngine: StrategyEngine;
  side: 'attacker' | 'defender';
  provinceId: string;
  draft: TeamDraft;
  candidateIds: string[];
  confirmingAbandon: boolean;
  errorMessage: string | null;
  onSelectTeam: (index: number) => void;
  onJoinTeam: (officerId: string) => void;
  onLeaveTeam: (officerId: string) => void;
  onSplitAutomatically: () => void;
  onReplenish: (officerIds: string[]) => void;
  onConfirm: () => void;
  onCancel: () => void;
  onRequestAbandon: () => void;
  onCancelAbandon: () => void;
  onConfirmAbandon: () => void;
};

function sumTroops(state: StrategyState, officerIds: string[]): number {
  return state.officers
    .filter((entry) => officerIds.includes(entry.officerId))
    .reduce((sum, entry) => sum + entry.troops, 0);
}

function describeSituation(options: SiegePreparationOverlayOptions): HTMLElement {
  const { content, state, strategyEngine, side, provinceId, draft } = options;
  const box = createElement('div', 'strength-comparison-box');
  const { militia, garrisonTroops } = strategyEngine.summarizeProvince(state, provinceId, content);
  const isKnown = side === 'defender' || strategyEngine.inspectProvince(state, provinceId, content) !== null;
  const garrison = createElement(
    'div',
    'strength-column',
    formatWording(content, 'siege-garrison-summary', {
      troops: isKnown ? formatInteger(garrisonTroops) : `至少 ${formatInteger(militia)}`,
    }),
  );
  if (side === 'attacker') {
    const forecast = forecastSiege(state, provinceId, draft.teams, content, strategyEngine);
    const guard =
      forecast.enemyOfficerCount === 0
        ? formatWording(content, 'siege-no-defenders')
        : formatWording(content, 'siege-defender-count', {
            count: String(forecast.enemyOfficerCount),
            strength:
              forecast.enemyStrength === null
                ? '不明（尚未偵查）'
                : formatInteger(forecast.enemyStrength),
          });
    box.append(
      createElement('div', 'strength-column', `我方戰力：${formatInteger(forecast.selectedStrength)}`),
      createElement('div', 'strength-column', `守軍：${guard}`),
      garrison,
    );
    return box;
  }
  const attackers = state.pendingBattle!.attackerTeams;
  const attackerIds = attackers.flatMap((team) => team.officerIds);
  box.append(
    createElement(
      'div',
      'strength-column',
      `敵軍 ${attackers.length} 隊戰力：${formatInteger(calculateCombinedStrength(state.officers, attackerIds, content, strategyEngine))}`,
    ),
    createElement(
      'div',
      'strength-column',
      `我方戰力：${formatInteger(calculateCombinedStrength(state.officers, draft.teams.flat(), content, strategyEngine))}`,
    ),
    garrison,
  );
  return box;
}

function describeEnemyTeams(options: SiegePreparationOverlayOptions): HTMLElement {
  const { content, state } = options;
  const lines = state.pendingBattle!.attackerTeams.map((team, index) => {
    const names = team.officerIds.map((id) => findOfficerName(state, content, id)).join('、');
    return `第 ${index + 1} 隊：${names}（${formatInteger(sumTroops(state, team.officerIds))} 人）`;
  });
  return createElement('p', 'defender-enemy-roster', `敵方陣容　${lines.join('　')}`);
}

function buildTeams(options: SiegePreparationOverlayOptions): HTMLElement {
  const { content, state, side, draft, onSelectTeam, onLeaveTeam } = options;
  const teamSize = content.battleSettings.maximumUnitsPerSide;
  const grid = createElement('div', 'siege-team-grid');
  draft.teams.forEach((officerIds, index) => {
    const isActive = index === draft.activeIndex;
    const column = createElement('div', `siege-team ${isActive ? 'is-active' : ''}`);
    column.append(
      createButton({
        className: `tab-button ${isActive ? 'is-active-tab' : ''}`,
        text: `第 ${index + 1} 隊（${officerIds.length}／${teamSize}）`,
        focusKey: `siege-team-${index}`,
        ariaPressed: isActive,
        onClick: () => onSelectTeam(index),
      }),
    );
    for (const officerId of officerIds) {
      const location = state.officers.find((entry) => entry.officerId === officerId)?.locationProvinceId ?? '';
      column.append(
        createOfficerTile({
          ...options,
          officerId,
          isSelected: true,
          note: side === 'attacker' ? findProvinceName(content, location) : '移出',
          focusKey: `siege-member-${officerId}`,
          onClick: () => onLeaveTeam(officerId),
        }),
      );
    }
    if (officerIds.length === 0) {
      column.append(createElement('p', 'detail-hint', formatWording(content, 'siege-team-empty')));
    }
    column.append(
      createElement('p', 'siege-team-total', `兵力 ${formatInteger(sumTroops(state, officerIds))}`),
    );
    grid.append(column);
  });
  return grid;
}

function buildPool(options: SiegePreparationOverlayOptions): HTMLElement {
  const { content, state, strategyEngine, side, draft, candidateIds, onJoinTeam } = options;
  const teamSize = content.battleSettings.maximumUnitsPerSide;
  const chosen = draft.teams.flat();
  const isFull = draft.teams.every((team) => team.length >= teamSize);
  const needingTroops = new Set(
    side === 'attacker'
      ? []
      : strategyEngine
          .listDefenderChoices(state, content)
          .filter((entry) => entry.needsTroops)
          .map((entry) => entry.officerId),
  );
  const pool = createElement('div', 'siege-pool');
  const waiting = candidateIds.filter((id) => !chosen.includes(id));
  for (const officerId of waiting) {
    const location = state.officers.find((entry) => entry.officerId === officerId)?.locationProvinceId ?? '';
    const needsTroops = needingTroops.has(officerId);
    pool.append(
      createOfficerTile({
        ...options,
        officerId,
        note: needsTroops ? '需先補兵' : findProvinceName(content, location),
        isDisabled: isFull || needsTroops,
        focusKey: `siege-candidate-${officerId}`,
        onClick: () => onJoinTeam(officerId),
      }),
    );
  }
  if (waiting.length === 0) {
    pool.append(createElement('p', 'detail-hint', formatWording(content, 'siege-pool-empty')));
  }
  return pool;
}

function buildAbandonBox(options: SiegePreparationOverlayOptions): HTMLElement {
  const { content, provinceId, onCancelAbandon, onConfirmAbandon } = options;
  const box = createElement('div', 'confirm-warning-box');
  const buttons = createElement('div', 'modal-actions');
  buttons.append(
    createButton({
      className: 'secondary-button',
      text: formatWording(content, 'siege-abandon-cancel'),
      focusKey: 'abandon-cancel',
      onClick: onCancelAbandon,
    }),
    createButton({
      className: 'danger-button',
      text: formatWording(content, 'siege-abandon-confirm'),
      focusKey: 'abandon-confirm',
      onClick: onConfirmAbandon,
    }),
  );
  box.append(
    createElement(
      'p',
      'confirm-warning-text',
      formatWording(content, 'siege-abandon-warning', {
        province: findProvinceName(content, provinceId),
        power: String(content.campaign!.settings.powerPerProvince),
      }),
    ),
    buttons,
  );
  return box;
}

function buildReplenishButton(options: SiegePreparationOverlayOptions): HTMLElement {
  const { content, state, strategyEngine, side, draft, candidateIds, onReplenish } = options;
  const officerIds = side === 'attacker' ? draft.teams.flat() : candidateIds;
  const plan = strategyEngine.planReplenishment(state, content, officerIds);
  const label = side === 'attacker' ? '補兵' : '緊急補兵';
  const summary = `${label} +${formatInteger(plan.totalTroops)} 人／${formatInteger(plan.totalGold)} 金（預備兵 ${formatInteger(plan.totalReserveTroops)} 人）`;
  return createButton({
    className: 'secondary-button',
    text: plan.items.length > 0 ? summary : plan.missingTotalTroops === 0 ? `${label}（兵力已滿）` : `${label}（金錢不足）`,
    disabled: plan.items.length === 0,
    focusKey: 'siege-replenish',
    onClick: () => onReplenish(officerIds),
  });
}

export function createSiegePreparationOverlay(options: SiegePreparationOverlayOptions): HTMLElement {
  const { content, state, strategyEngine, side, provinceId, draft, confirmingAbandon, errorMessage } = options;
  const isAttack = side === 'attacker';
  const provinceName = findProvinceName(content, provinceId);
  const { settings } = content.campaign!;
  const teams = draft.teams.filter((team) => team.length > 0);
  const attackerName = isAttack ? '' : findFactionName(content, state.pendingBattle!.attackerFactionId);
  const title = isAttack ? `出兵攻打「${provinceName}」` : `${attackerName}進攻「${provinceName}」！`;

  const backdrop = createElement('div', 'modal-backdrop');
  const dialog = createElement('div', 'modal-dialog siege-dialog');
  dialog.setAttribute('role', 'dialog');
  dialog.setAttribute('aria-modal', 'true');
  dialog.setAttribute(
    'aria-label',
    isAttack ? '編隊出兵' : formatWording(content, 'siege-defend-dialog-label'),
  );
  dialog.append(
    createElement('h2', 'modal-title', title),
    createElement(
      'p',
      'modal-subtitle',
      isAttack
        ? formatWording(content, 'siege-attack-subtitle', {
            teams: String(settings.maximumSiegeTeams),
            actionPoints: String(state.actionPoints),
            remaining: String(strategyEngine.calculateSiegeLimit(state, content) - state.siegesThisTurn),
          })
        : formatWording(content, 'siege-defend-subtitle'),
    ),
    describeSituation(options),
  );
  if (!isAttack) dialog.append(describeEnemyTeams(options));
  if (errorMessage !== null) {
    const error = createElement('p', 'inline-error', errorMessage);
    error.setAttribute('role', 'alert');
    dialog.append(error);
  }
  if (confirmingAbandon) {
    dialog.append(buildAbandonBox(options));
    backdrop.append(dialog);
    return backdrop;
  }

  dialog.append(
    buildTeams(options),
    createElement(
      'h3',
      'section-subheading',
      formatWording(content, 'siege-pool-heading', { team: String(draft.activeIndex + 1) }),
    ),
    buildPool(options),
  );
  const chosen = teams.flat();
  if (isAttack && chosen.length > 0) {
    const guards = countRemainingGuards(state, chosen, content).map(({ provinceName: name, count }) =>
      count > 0
        ? formatWording(content, 'siege-guard-remaining', { province: name, count: String(count) })
        : formatWording(content, 'siege-guard-garrison-only', { province: name }),
    );
    dialog.append(createElement('p', 'detail-hint', `出兵後，${guards.join('，')}。`));
  }

  const check = isAttack
    ? forecastSiege(state, provinceId, draft.teams, content, strategyEngine).check
    : strategyEngine.checkCommand(state, { kind: 'choose-defenders', teams }, content);
  if (!check.isAllowed) dialog.append(createElement('p', 'inline-error', check.reason));

  const actions = createElement('div', 'modal-actions');
  actions.append(
    isAttack
      ? createButton({
          className: 'secondary-button',
          text: '取消',
          focusKey: 'siege-cancel',
          onClick: options.onCancel,
        })
      : createButton({
          className: 'danger-button',
          text: formatWording(content, 'siege-abandon-button'),
          focusKey: 'defender-abandon',
          onClick: options.onRequestAbandon,
        }),
    createButton({
      className: 'secondary-button',
      text: '自動分隊',
      focusKey: 'siege-automatic',
      onClick: options.onSplitAutomatically,
    }),
    buildReplenishButton(options),
    createButton({
      className: 'primary-button',
      text: isAttack ? `出兵（${teams.length} 點行動）` : formatWording(content, 'siege-defend-confirm'),
      disabled: !check.isAllowed,
      focusKey: 'siege-confirm',
      onClick: options.onConfirm,
    }),
  );
  dialog.append(actions);
  backdrop.append(dialog);
  return backdrop;
}
