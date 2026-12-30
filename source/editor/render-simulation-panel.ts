import type { ContentProblem } from '../contracts/content.ts';
import type { BattleSimulation, MatchupResult } from '../contracts/battle-simulation.ts';
import type { SimulationResult } from '../contracts/editor.ts';
import { type EditorState, getCollectionEntries } from './editor-state.ts';
import { createButton, createElement } from './element-helpers.ts';
import { formatPercent, roundDecimal, shareToPercent } from './percentage.ts';
import {
  formatProblemDisplay,
  type ProblemTarget,
  resolveProblemTarget,
} from './problem-navigation.ts';

export type SimulationPanelOptions = {
  state: EditorState;
  isRunning: boolean;
  result: SimulationResult | null;
  errorMessage: string | null;
  onRunSimulation: () => void;
  onJumpToProblem: (target: ProblemTarget) => void;
};

function formatPercentagePointDelta(beforeShare: number, afterShare: number): {
  text: string;
  isMajor: boolean;
} {
  const deltaPoints = roundDecimal(shareToPercent(afterShare) - shareToPercent(beforeShare), 1);
  const sign = deltaPoints > 0 ? '+' : '';
  return {
    text: `${sign}${deltaPoints.toFixed(1)} 百分點`,
    isMajor: Math.abs(deltaPoints) > 5,
  };
}

function buildTroopNameLookup(state: EditorState): Map<string, string> {
  const lookup = new Map<string, string>();
  for (const troop of getCollectionEntries(state, 'troop-types.json')) {
    if (typeof troop['id'] === 'string') {
      const name = typeof troop['name'] === 'string' && troop['name'].trim().length > 0
        ? troop['name']
        : troop['id'];
      lookup.set(troop['id'], name);
    }
  }
  return lookup;
}

function renderSummaryTable(before: BattleSimulation, after: BattleSimulation): HTMLElement {
  const table = createElement('table', 'editor-table simulation-summary-table');
  const head = createElement('thead');
  const headerRow = createElement('tr');
  for (const label of ['項目', '修改前', '修改後', '變化']) {
    headerRow.append(createElement('th', '', label));
  }
  head.append(headerRow);

  const body = createElement('tbody');
  const winDelta = formatPercentagePointDelta(before.attackerWinShare, after.attackerWinShare);
  const remainingDelta = formatPercentagePointDelta(
    before.averageRemainingShare,
    after.averageRemainingShare,
  );
  const actionDelta = roundDecimal(after.averageActionCount - before.averageActionCount, 2);
  const actionSign = actionDelta > 0 ? '+' : '';

  const rows: Array<{ label: string; beforeText: string; afterText: string; deltaText: string; isMajor: boolean }> = [
    {
      label: '模擬場次',
      beforeText: `${before.battleCount} 場`,
      afterText: `${after.battleCount} 場`,
      deltaText: '相同亂數種子',
      isMajor: false,
    },
    {
      label: '進攻方勝率',
      beforeText: formatPercent(before.attackerWinShare, 1),
      afterText: formatPercent(after.attackerWinShare, 1),
      deltaText: winDelta.isMajor ? `${winDelta.text}（顯著變化）` : winDelta.text,
      isMajor: winDelta.isMajor,
    },
    {
      label: '勝方平均剩餘兵力',
      beforeText: formatPercent(before.averageRemainingShare, 1),
      afterText: formatPercent(after.averageRemainingShare, 1),
      deltaText: remainingDelta.isMajor ? `${remainingDelta.text}（顯著變化）` : remainingDelta.text,
      isMajor: remainingDelta.isMajor,
    },
    {
      label: '平均行動次數',
      beforeText: `${before.averageActionCount.toFixed(1)} 次`,
      afterText: `${after.averageActionCount.toFixed(1)} 次`,
      deltaText: `${actionSign}${actionDelta.toFixed(1)} 次`,
      isMajor: false,
    },
  ];

  for (const row of rows) {
    const tableRow = createElement('tr', row.isMajor ? 'is-major-change' : '');
    tableRow.append(
      createElement('th', '', row.label),
      createElement('td', '', row.beforeText),
      createElement('td', '', row.afterText),
      createElement('td', '', row.deltaText),
    );
    body.append(tableRow);
  }

  table.append(head, body);
  return table;
}

function indexMatchups(matchups: MatchupResult[]): Map<string, MatchupResult> {
  const map = new Map<string, MatchupResult>();
  for (const entry of matchups) {
    map.set(`${entry.attackerTroopTypeId}=>${entry.defenderTroopTypeId}`, entry);
  }
  return map;
}

function renderMatchupMatrix(
  state: EditorState,
  before: BattleSimulation,
  after: BattleSimulation,
): HTMLElement {
  const wrapper = createElement('div', 'matchup-matrix-wrapper');
  wrapper.append(
    createElement('h4', 'subsection-title', '兵種對戰表（橫列為進攻方、直欄為防守方，改變超過 5 個百分點將特別標示）'),
  );

  const nameLookup = buildTroopNameLookup(state);
  const troopIds: string[] = [];
  const seen = new Set<string>();
  for (const entry of [...before.matchups, ...after.matchups]) {
    if (!seen.has(entry.attackerTroopTypeId)) {
      seen.add(entry.attackerTroopTypeId);
      troopIds.push(entry.attackerTroopTypeId);
    }
    if (!seen.has(entry.defenderTroopTypeId)) {
      seen.add(entry.defenderTroopTypeId);
      troopIds.push(entry.defenderTroopTypeId);
    }
  }

  const beforeMap = indexMatchups(before.matchups);
  const afterMap = indexMatchups(after.matchups);

  const table = createElement('table', 'editor-table matchup-table');
  const head = createElement('thead');
  const headRow = createElement('tr');
  headRow.append(createElement('th', '', '進攻 ＼ 防守'));
  for (const defenderId of troopIds) {
    headRow.append(createElement('th', '', nameLookup.get(defenderId) ?? defenderId));
  }
  head.append(headRow);

  const body = createElement('tbody');
  for (const attackerId of troopIds) {
    const tableRow = createElement('tr');
    tableRow.append(createElement('th', '', nameLookup.get(attackerId) ?? attackerId));
    for (const defenderId of troopIds) {
      const key = `${attackerId}=>${defenderId}`;
      const beforeMatch = beforeMap.get(key);
      const afterMatch = afterMap.get(key);
      const cell = createElement('td', 'matchup-cell');

      if (beforeMatch === undefined && afterMatch === undefined) {
        cell.textContent = '—';
      } else if (beforeMatch !== undefined && afterMatch !== undefined) {
        const delta = formatPercentagePointDelta(
          beforeMatch.attackerWinShare,
          afterMatch.attackerWinShare,
        );
        if (delta.isMajor) {
          cell.classList.add('is-major-change');
        }
        cell.append(
          createElement(
            'div',
            'matchup-win-rate',
            `${formatPercent(beforeMatch.attackerWinShare, 1)} → ${formatPercent(afterMatch.attackerWinShare, 1)}`,
          ),
          createElement(
            'div',
            delta.isMajor ? 'matchup-delta is-major' : 'matchup-delta',
            delta.isMajor ? `顯著變化 ${delta.text}` : delta.text,
          ),
          createElement(
            'div',
            'matchup-remaining',
            `剩餘兵力 ${formatPercent(afterMatch.averageRemainingShare, 1)}`,
          ),
        );
      } else {
        const active = afterMatch ?? beforeMatch!;
        cell.append(
          createElement('div', 'matchup-win-rate', formatPercent(active.attackerWinShare, 1)),
          createElement(
            'div',
            'matchup-remaining',
            `剩餘兵力 ${formatPercent(active.averageRemainingShare, 1)}`,
          ),
        );
      }
      tableRow.append(cell);
    }
    body.append(tableRow);
  }

  table.append(head, body);
  wrapper.append(table);
  return wrapper;
}

function renderSimulationProblems(
  state: EditorState,
  problems: ContentProblem[],
  onJumpToProblem: (target: ProblemTarget) => void,
): HTMLElement {
  const list = createElement('ul', 'problem-items');
  for (const problem of problems) {
    const item = createElement('li', 'problem-item');
    const text = formatProblemDisplay(state, problem);
    const target = resolveProblemTarget(state, problem);
    if (target !== null) {
      item.append(
        createButton({
          className: 'problem-jump-button',
          text,
          onClick: () => onJumpToProblem(target),
        }),
      );
    } else {
      item.append(createElement('span', 'problem-readonly-text', text));
    }
    list.append(item);
  }
  return list;
}

export function renderSimulationPanel(options: SimulationPanelOptions): HTMLElement {
  const panel = createElement('section', 'editor-card simulation-panel');
  const header = createElement('div', 'section-header');
  const titleGroup = createElement('div');
  titleGroup.append(
    createElement('h3', 'section-title', '合戰數值模擬'),
    createElement(
      'p',
      'section-subtitle',
      '使用目前的修改內容與原本檔案以相同亂數種子各跑 1,000 場合戰，立即檢視平衡變化。',
    ),
  );
  const runButton = createButton({
    className: 'primary-button',
    text: options.isRunning ? '模擬中⋯⋯' : '模擬 1,000 場合戰',
    disabled: options.isRunning,
    onClick: options.onRunSimulation,
  });
  header.append(titleGroup, runButton);
  panel.append(header);

  if (options.errorMessage !== null) {
    panel.append(createElement('p', 'inline-error-text', options.errorMessage));
  }

  if (options.result !== null) {
    if (!options.result.isFinished) {
      panel.append(createElement('p', 'inline-error-text', options.result.reason));
      if (options.result.problems.length > 0) {
        panel.append(
          renderSimulationProblems(options.state, options.result.problems, options.onJumpToProblem),
        );
      }
    } else {
      panel.append(
        renderSummaryTable(options.result.before, options.result.after),
        renderMatchupMatrix(options.state, options.result.before, options.result.after),
      );
    }
  }

  return panel;
}
