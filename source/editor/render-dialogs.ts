import {
  createButton,
  createElement,
  focusFirstInDialog,
  trapDialogFocus,
} from './element-helpers.ts';
import type { ReferenceLocation } from './reference-finder.ts';

function wrapModal(title: string, onCancel: () => void, content: HTMLElement[]): HTMLElement {
  const backdrop = createElement('div', 'editor-modal-backdrop');
  const dialog = createElement('div', 'editor-modal');
  dialog.setAttribute('role', 'dialog');
  dialog.setAttribute('aria-modal', 'true');
  dialog.setAttribute('aria-label', title);

  const header = createElement('div', 'modal-header');
  header.append(createElement('h2', 'modal-title', title));
  dialog.append(header, ...content);

  dialog.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      onCancel();
      return;
    }
    trapDialogFocus(dialog, event);
  });

  backdrop.append(dialog);
  focusFirstInDialog(dialog);
  return backdrop;
}

export function renderCreateEntryDialog(options: {
  title: string;
  description: string;
  initialIdentifier: string;
  validate: (identifier: string) => string | null;
  confirmLabel: string;
  onConfirm: (identifier: string) => void;
  onCancel: () => void;
}): HTMLElement {
  const body = createElement('div', 'modal-body');
  body.append(createElement('p', 'modal-message', options.description));

  const label = createElement('label', 'field-label', '固定代號');
  label.htmlFor = 'new-entry-identifier-input';

  const input = document.createElement('input');
  input.id = 'new-entry-identifier-input';
  input.type = 'text';
  input.className = 'editor-input';
  input.value = options.initialIdentifier;
  input.placeholder = '例如：new-general';

  const hint = createElement(
    'p',
    'field-description',
    '只能使用小寫英文、數字和連字號，建立後不可修改，因為存檔與其他內容會引用此代號。',
  );
  const errorBox = createElement('p', 'modal-error', '');
  errorBox.hidden = true;

  const actions = createElement('div', 'modal-actions');
  const confirmButton = createButton({
    className: 'primary-button',
    text: options.confirmLabel,
    onClick: () => {
      const error = options.validate(input.value);
      if (error !== null) {
        errorBox.textContent = error;
        errorBox.hidden = false;
        input.focus();
        return;
      }
      options.onConfirm(input.value.trim());
    },
  });
  const cancelButton = createButton({
    className: 'secondary-button',
    text: '取消',
    onClick: options.onCancel,
  });

  function updateValidation(): void {
    const error = options.validate(input.value);
    if (error !== null) {
      errorBox.textContent = error;
      errorBox.hidden = false;
      confirmButton.disabled = true;
    } else {
      errorBox.textContent = '';
      errorBox.hidden = true;
      confirmButton.disabled = false;
    }
  }

  input.addEventListener('input', updateValidation);
  input.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && !confirmButton.disabled) {
      event.preventDefault();
      options.onConfirm(input.value.trim());
    }
  });
  updateValidation();

  body.append(label, input, hint, errorBox);
  actions.append(cancelButton, confirmButton);
  return wrapModal(options.title, options.onCancel, [body, actions]);
}

export function renderConfirmDialog(options: {
  title: string;
  message: string;
  confirmLabel: string;
  confirmClassName?: string;
  cancelLabel?: string;
  onConfirm: () => void;
  onCancel: () => void;
}): HTMLElement {
  const body = createElement('div', 'modal-body');
  body.append(createElement('p', 'modal-message', options.message));

  const actions = createElement('div', 'modal-actions');
  actions.append(
    createButton({
      className: 'secondary-button',
      text: options.cancelLabel ?? '取消',
      onClick: options.onCancel,
    }),
    createButton({
      className: options.confirmClassName ?? 'primary-button',
      text: options.confirmLabel,
      onClick: options.onConfirm,
    }),
  );

  return wrapModal(options.title, options.onCancel, [body, actions]);
}

export function renderDeleteBlockedDialog(options: {
  entryName: string;
  references: ReferenceLocation[];
  onClose: () => void;
}): HTMLElement {
  const body = createElement('div', 'modal-body');
  body.append(
    createElement(
      'p',
      'modal-message',
      `「${options.entryName}」仍被其他內容引用，無法刪除。請先移除或調整以下引用位置：`,
    ),
  );
  const list = createElement('ul', 'reference-list');
  for (const reference of options.references) {
    list.append(createElement('li', 'reference-item', `${reference.source}：${reference.detail}`));
  }
  body.append(list);

  const actions = createElement('div', 'modal-actions');
  actions.append(
    createButton({
      className: 'primary-button',
      text: '知道了',
      onClick: options.onClose,
    }),
  );

  return wrapModal('無法刪除項目', options.onClose, [body, actions]);
}
