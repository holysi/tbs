import type { ContentProblem } from '../contracts/content.ts';
import { createButton, createElement } from './element-helpers.ts';

function formatProblemLine(problem: ContentProblem): string {
  return `${problem.file}｜${problem.entry}｜${problem.field}：${problem.message}`;
}

export function renderLoadingScreen(container: HTMLElement): void {
  const panel = createElement('section', 'status-screen');
  const card = createElement('div', 'status-card');
  card.append(
    createElement('div', 'kamon-emblem'),
    createElement('h1', 'status-title', '正在載入遊戲內容'),
    createElement('p', 'status-message', '請稍候，正在讀取角色、兵種與戰鬥設定。'),
  );
  panel.append(card);
  container.replaceChildren(panel);
}

export function renderLoadErrorScreen(
  container: HTMLElement,
  problems: ContentProblem[],
  onRetry: () => void,
): void {
  const panel = createElement('section', 'status-screen');
  const card = createElement('div', 'status-card status-card-error');
  card.append(
    createElement('div', 'kamon-emblem'),
    createElement('h1', 'status-title', '無法載入遊戲內容'),
    createElement('p', 'status-message', '請確認內容包檔案是否完整，修正後可重新載入。'),
  );

  const list = createElement('ul', 'problem-list');
  if (problems.length === 0) {
    list.append(createElement('li', 'problem-item', '內容載入器未回傳可用的遊戲內容。'));
  } else {
    for (const problem of problems) {
      list.append(createElement('li', 'problem-item', formatProblemLine(problem)));
    }
  }
  card.append(list);

  const actions = createElement('div', 'status-actions');
  actions.append(
    createButton({
      className: 'primary-button',
      text: '重新載入',
      focusKey: 'reload-content',
      onClick: onRetry,
    }),
  );
  card.append(actions);
  panel.append(card);
  container.replaceChildren(panel);
}

export function createProblemsControl(
  problems: ContentProblem[],
  isExpanded: boolean,
  onToggle: () => void,
): HTMLElement | null {
  if (problems.length === 0) return null;

  const wrapper = createElement('div', 'problems-control');
  const toggleButton = createButton({
    className: 'warning-button',
    text: isExpanded
      ? `收合內容問題（${problems.length}）`
      : `內容問題（${problems.length}）`,
    focusKey: 'problems-toggle',
    ariaExpanded: isExpanded,
    onClick: onToggle,
  });
  wrapper.append(toggleButton);

  if (isExpanded) {
    const popover = createElement('div', 'problems-popover');
    popover.setAttribute('role', 'region');
    popover.setAttribute('aria-label', '內容載入問題清單');
    popover.append(
      createElement('h2', 'problems-popover-title', `載入時發現 ${problems.length} 項問題（不影響啟動）`),
    );
    const list = createElement('ul', 'problem-list');
    for (const problem of problems) {
      list.append(createElement('li', 'problem-item', formatProblemLine(problem)));
    }
    popover.append(list);
    wrapper.append(popover);
  }

  return wrapper;
}
