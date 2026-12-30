import type { SaveSlot, SaveSlotId } from '../contracts/save.ts';
import { formatWording, type Wording } from '../content/wording.ts';
import { createButton, createElement } from './element-helpers.ts';
import { formatSaveSlotDisplay, formatSaveSlotTitle } from './save-formatters.ts';

const maximumImportBytes = 1024 * 1024;

export type SaveDialogMode = 'save' | 'load';

export type PendingSaveConfirmation =
  | { kind: 'overwrite'; slotId: SaveSlotId }
  | { kind: 'load'; slotId: SaveSlotId }
  | { kind: 'import-overwrite'; slotId: SaveSlotId; text: string };

export type SaveDialogOptions = {
  content: Wording;
  mode: SaveDialogMode;
  canSave: boolean;
  slots: SaveSlot[];
  noteInput: string;
  feedbackMessage: string | null;
  isErrorFeedback: boolean;
  pendingConfirmation: PendingSaveConfirmation | null;
  onChangeMode: (mode: SaveDialogMode) => void;
  onChangeNote: (note: string) => void;
  onRequestSave: (slotId: SaveSlotId) => void;
  onRequestLoad: (slotId: SaveSlotId) => void;
  onExportSlot: (slotId: SaveSlotId) => void;
  onImportTextSelected: (slotId: SaveSlotId, text: string) => void;
  onImportError: (message: string) => void;
  onConfirmPending: () => void;
  onCancelPending: () => void;
  onClose: () => void;
};

export function createSaveDialogOverlay(options: SaveDialogOptions): HTMLElement {
  const {
    content,
    mode,
    canSave,
    slots,
    noteInput,
    feedbackMessage,
    isErrorFeedback,
    pendingConfirmation,
    onChangeMode,
    onChangeNote,
    onRequestSave,
    onRequestLoad,
    onExportSlot,
    onImportTextSelected,
    onImportError,
    onConfirmPending,
    onCancelPending,
    onClose,
  } = options;

  const backdrop = createElement('div', 'modal-backdrop');
  const dialog = createElement('div', 'modal-dialog save-dialog');
  dialog.setAttribute('role', 'dialog');
  dialog.setAttribute('aria-modal', 'true');
  dialog.setAttribute('aria-label', mode === 'save' ? '儲存進度' : '讀取存檔');

  const header = createElement('div', 'save-dialog-header');
  header.append(createElement('h2', 'modal-title', mode === 'save' ? '儲存進度' : '讀取存檔'));

  const headerControls = createElement('div', 'save-mode-tabs');
  if (canSave) {
    headerControls.append(
      createButton({
        className: `tab-button ${mode === 'save' ? 'is-active-tab' : ''}`,
        text: '存檔',
        focusKey: 'save-tab-save',
        ariaPressed: mode === 'save',
        onClick: () => onChangeMode('save'),
      }),
    );
  }
  headerControls.append(
    createButton({
      className: `tab-button ${mode === 'load' ? 'is-active-tab' : ''}`,
      text: '讀檔',
      focusKey: 'save-tab-load',
      ariaPressed: mode === 'load',
      onClick: () => onChangeMode('load'),
    }),
    createButton({
      className: 'secondary-button compact-button',
      text: '關閉（Esc）',
      focusKey: 'save-dialog-close',
      onClick: onClose,
    }),
  );
  header.append(headerControls);
  dialog.append(header);

  if (mode === 'save' && canSave) {
    const noteRow = createElement('div', 'save-note-row');
    const noteLabel = createElement('label', 'save-note-label', '存檔備註（最多 60 字）');
    noteLabel.htmlFor = 'save-note-input';
    const noteField = document.createElement('input');
    noteField.id = 'save-note-input';
    noteField.type = 'text';
    noteField.className = 'text-input save-note-input';
    noteField.maxLength = 60;
    noteField.value = noteInput;
    noteField.placeholder = formatWording(content, 'save-note-placeholder');
    noteField.dataset['focusKey'] = 'save-note-input';
    noteField.addEventListener('input', () => {
      onChangeNote(noteField.value);
    });
    noteRow.append(noteLabel, noteField);
    dialog.append(noteRow);
  }

  if (feedbackMessage !== null) {
    const feedback = createElement(
      'div',
      isErrorFeedback ? 'save-feedback is-error' : 'save-feedback is-notice',
      feedbackMessage,
    );
    feedback.setAttribute('role', isErrorFeedback ? 'alert' : 'status');
    dialog.append(feedback);
  }

  if (pendingConfirmation !== null) {
    const confirmBox = createElement('div', 'confirm-warning-box');
    const slotTitle = formatSaveSlotTitle(pendingConfirmation.slotId);
    let questionText = '';
    let confirmLabel = '確認';
    if (pendingConfirmation.kind === 'overwrite') {
      questionText = `${slotTitle} 已有存檔資料，確定要覆蓋儲存嗎？`;
      confirmLabel = '確認覆蓋';
    } else if (pendingConfirmation.kind === 'load') {
      questionText = `確定要讀取「${slotTitle}」嗎？目前尚未儲存的進度將會遺失。`;
      confirmLabel = '確認讀取';
    } else {
      questionText = `${slotTitle} 已有存檔資料，確定要用匯入的檔案覆蓋嗎？`;
      confirmLabel = '確認匯入覆蓋';
    }
    confirmBox.append(createElement('p', 'confirm-warning-text', questionText));
    const confirmActions = createElement('div', 'modal-actions');
    confirmActions.append(
      createButton({
        className: 'secondary-button',
        text: '取消',
        focusKey: 'save-confirm-cancel',
        onClick: onCancelPending,
      }),
      createButton({
        className: 'primary-button',
        text: confirmLabel,
        focusKey: 'save-confirm-accept',
        onClick: onConfirmPending,
      }),
    );
    confirmBox.append(confirmActions);
    dialog.append(confirmBox);
  }

  const slotList = createElement('div', 'save-slot-list');
  for (const slot of slots) {
    const display = formatSaveSlotDisplay(slot, content);
    const row = createElement(
      'div',
      `save-slot-row save-slot-${display.status} ${display.isAutomatic ? 'is-automatic-slot' : ''}`,
    );

    const info = createElement('div', 'save-slot-info');
    const titleLine = createElement('div', 'save-slot-title-line');
    titleLine.append(
      createElement('span', 'save-slot-title', display.title),
      createElement('span', `save-status-badge status-${display.status}`, display.statusLabel),
    );
    info.append(titleLine, createElement('div', 'save-slot-detail', display.detailText));
    if (display.noteText !== '') {
      info.append(createElement('div', 'save-slot-note', `備註：${display.noteText}`));
    }
    row.append(info);

    const actions = createElement('div', 'save-slot-actions');

    if (mode === 'save' && canSave && !display.isAutomatic) {
      actions.append(
        createButton({
          className: 'primary-button compact-button',
          text: display.status === 'empty' ? '儲存' : '覆蓋存檔',
          focusKey: `save-write-${display.slotId}`,
          onClick: () => onRequestSave(display.slotId),
        }),
      );
    }

    if (mode === 'load') {
      actions.append(
        createButton({
          className: 'primary-button compact-button',
          text: '讀取',
          disabled: display.status !== 'ready',
          focusKey: `save-load-${display.slotId}`,
          onClick: () => onRequestLoad(display.slotId),
        }),
      );
    }

    if (display.status === 'ready') {
      actions.append(
        createButton({
          className: 'secondary-button compact-button',
          text: '匯出',
          focusKey: `save-export-${display.slotId}`,
          onClick: () => onExportSlot(display.slotId),
        }),
      );
    }

    if (!display.isAutomatic) {
      const fileInput = document.createElement('input');
      fileInput.type = 'file';
      fileInput.accept = '.json,application/json';
      fileInput.hidden = true;
      fileInput.addEventListener('change', () => {
        const selectedFile = fileInput.files?.[0];
        fileInput.value = '';
        if (selectedFile === undefined) return;
        if (selectedFile.size > maximumImportBytes) {
          onImportError('匯入失敗：存檔檔案不可超過 1 MB。');
          return;
        }
        void selectedFile.text().then((text) => {
          onImportTextSelected(display.slotId, text);
        });
      });

      actions.append(
        fileInput,
        createButton({
          className: 'secondary-button compact-button',
          text: '匯入',
          focusKey: `save-import-${display.slotId}`,
          onClick: () => fileInput.click(),
        }),
      );
    }

    row.append(actions);
    slotList.append(row);
  }
  dialog.append(slotList);

  backdrop.append(dialog);
  return backdrop;
}
