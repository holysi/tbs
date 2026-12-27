import type { ContentProblem } from '../contracts/content.ts';
import type { EditorState } from './editor-state.ts';
import { createButton, createElement } from './element-helpers.ts';
import {
  formatProblemDisplay,
  type ProblemTarget,
  resolveProblemTarget,
} from './problem-navigation.ts';

export type NoticeState = {
  tone: 'info' | 'success' | 'warning' | 'error';
  message: string;
  offerReload?: boolean;
};

export type ProblemsDrawerOptions = {
  state: EditorState;
  notice: NoticeState | null;
  newProblems: ContentProblem[];
  existingProblems: ContentProblem[];
  onJumpToProblem: (target: ProblemTarget) => void;
  onRequestReload: () => void;
  onDismissNotice: () => void;
};

function renderProblemGroup(
  title: string,
  groupClassName: string,
  state: EditorState,
  problems: ContentProblem[],
  onJumpToProblem: (target: ProblemTarget) => void,
): HTMLElement {
  const section = createElement('section', `problem-group ${groupClassName}`);
  section.append(createElement('h3', 'problem-group-title', `${title}（${problems.length} 項）`));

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
      item.append(createElement('span', 'problem-readonly-text', `${text}（此檔案於目前編輯器為唯讀）`));
    }
    list.append(item);
  }

  section.append(list);
  return section;
}

export function renderProblemsDrawer(options: ProblemsDrawerOptions): HTMLElement | null {
  const hasNotice = options.notice !== null;
  const hasNew = options.newProblems.length > 0;
  const hasExisting = options.existingProblems.length > 0;
  if (!hasNotice && !hasNew && !hasExisting) return null;

  const container = createElement('div', 'editor-feedback-region');

  if (options.notice !== null) {
    const banner = createElement('div', `notice-banner tone-${options.notice.tone}`);
    banner.setAttribute('role', 'status');
    banner.append(createElement('span', 'notice-text', options.notice.message));

    const actions = createElement('div', 'notice-actions');
    if (options.notice.offerReload === true) {
      actions.append(
        createButton({
          className: 'warning-button compact-button',
          text: '重新讀取',
          onClick: options.onRequestReload,
        }),
      );
    }
    actions.append(
      createButton({
        className: 'secondary-button compact-button',
        text: '關閉提示',
        onClick: options.onDismissNotice,
      }),
    );
    banner.append(actions);
    container.append(banner);
  }

  if (hasNew || hasExisting) {
    const drawer = createElement('div', 'problems-drawer');
    if (hasNew) {
      drawer.append(
        renderProblemGroup(
          '本次修改產生的問題',
          'is-new-problems',
          options.state,
          options.newProblems,
          options.onJumpToProblem,
        ),
      );
    }
    if (hasExisting) {
      drawer.append(
        renderProblemGroup(
          '原本就存在的問題',
          'is-existing-problems',
          options.state,
          options.existingProblems,
          options.onJumpToProblem,
        ),
      );
    }
    container.append(drawer);
  }

  return container;
}
