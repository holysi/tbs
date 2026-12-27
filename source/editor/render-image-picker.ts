import { describeImagePath } from './character-metrics.ts';
import type { EditorState } from './editor-state.ts';
import {
  createButton,
  createElement,
  createImagePreview,
  focusFirstInDialog,
  trapDialogFocus,
} from './element-helpers.ts';
import { filterImagePathsByQuery } from './search.ts';

export type ImagePickerOptions = {
  state: EditorState;
  contentAddress: string;
  title: string;
  currentPath: string;
  fallbackText: string;
  accentColor?: string;
  onSelect: (imagePath: string) => void;
  onClose: () => void;
};

export function renderImagePickerDialog(options: ImagePickerOptions): HTMLElement {
  const backdrop = createElement('div', 'editor-modal-backdrop');
  const dialog = createElement('div', 'editor-modal image-picker-modal');
  dialog.setAttribute('role', 'dialog');
  dialog.setAttribute('aria-modal', 'true');
  dialog.setAttribute('aria-label', options.title);

  const header = createElement('div', 'modal-header');
  header.append(
    createElement('h2', 'modal-title', options.title),
    createButton({
      className: 'secondary-button compact-button',
      text: '關閉',
      onClick: options.onClose,
    }),
  );

  const searchBar = createElement('div', 'image-picker-search');
  const searchInput = document.createElement('input');
  searchInput.type = 'search';
  searchInput.className = 'editor-input';
  searchInput.placeholder = '以中文或關鍵字搜尋素材⋯⋯';
  searchInput.setAttribute('aria-label', '搜尋圖片素材');
  searchBar.append(searchInput);

  const grid = createElement('div', 'image-picker-grid');

  function renderGrid(query: string): void {
    const matched = filterImagePathsByQuery(options.state, query);
    grid.replaceChildren();
    if (matched.length === 0) {
      grid.append(createElement('p', 'empty-hint', '找不到符合條件的圖片素材。'));
      return;
    }
    for (const imagePath of matched) {
      const info = describeImagePath(options.state, imagePath);
      const isSelected = imagePath === options.currentPath;
      const card = createButton({
        className: isSelected ? 'image-choice-card is-selected' : 'image-choice-card',
        ariaPressed: isSelected,
        onClick: () => options.onSelect(imagePath),
      });
      card.setAttribute('data-image-path', imagePath);
      card.append(
        createImagePreview({
          contentAddress: options.contentAddress,
          relativePath: imagePath,
          fallbackText: options.fallbackText,
          sizeClass: 'is-thumbnail',
          ...(options.accentColor !== undefined ? { accentColor: options.accentColor } : {}),
        }),
        createElement('span', 'image-choice-label', info.label),
      );
      grid.append(card);
    }
  }

  searchInput.addEventListener('input', () => renderGrid(searchInput.value));
  renderGrid('');

  dialog.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      options.onClose();
      return;
    }
    trapDialogFocus(dialog, event);
  });

  dialog.append(header, searchBar, grid);
  backdrop.append(dialog);
  focusFirstInDialog(dialog);
  return backdrop;
}
