import type { ItemCategory } from '../contracts/adventure.ts';
import type { ContentProblem } from '../contracts/content.ts';
import type {
  ContentPack,
  EditableFile,
  EditorService,
  SimulationResult,
} from '../contracts/editor.ts';
import {
  addEntry,
  buildContentChanges,
  canRedo,
  canUndo,
  countUnsavedChanges,
  createEditorState,
  deleteEntry,
  duplicateEntry,
  type EditorState,
  findEntryById,
  getCollectionEntries,
  isEntryAdded,
  isEntryModified,
  isFileModified,
  isFileReadable,
  redoEditorState,
  resetStateWithPack,
  revertField,
  revertMultipleFields,
  undoEditorState,
  updateField,
  updateMultipleFields,
  validateIdentifier,
} from './editor-state.ts';
import { createButton, createElement, createImagePreview } from './element-helpers.ts';
import {
  collectionFiles,
  type EditorTab,
  formatFileLabel,
  itemCategoryMetadata,
  valueSections,
} from './field-catalog.ts';
import type { ProblemTarget } from './problem-navigation.ts';
import { findReferences } from './reference-finder.ts';
import { renderCharacterPanel } from './render-character-panel.ts';
import {
  renderConfirmDialog,
  renderCreateEntryDialog,
  renderDeleteBlockedDialog,
} from './render-dialogs.ts';
import { renderImagePickerDialog } from './render-image-picker.ts';
import { type NoticeState, renderProblemsDrawer } from './render-problems-drawer.ts';
import { renderValuesPanel } from './render-values-panel.ts';
import { filterEntriesByQuery } from './search.ts';

type ActiveModal =
  | { kind: 'create'; file: EditableFile; sourceId: string | null }
  | {
      kind: 'confirm';
      title: string;
      message: string;
      confirmLabel: string;
      confirmClassName?: string;
      onConfirm: () => void;
    }
  | { kind: 'delete-blocked'; entryName: string; references: ReturnType<typeof findReferences> }
  | {
      kind: 'image-picker';
      title: string;
      currentPath: string;
      fallbackText: string;
      accentColor?: string;
      onSelect: (imagePath: string) => void;
    };

function isRevisionConflictReason(reason: string): boolean {
  return /已被|改過|修改|更動|變更|版本|衝突|重新讀取|不同步|不一致|revision/i.test(reason);
}

function firstSelectableEntryId(state: EditorState, file: EditableFile): string | null {
  if (!collectionFiles.has(file)) return null;
  const entries = getCollectionEntries(state, file);
  const first = entries[0];
  return first !== undefined && typeof first['id'] === 'string' ? first['id'] : null;
}

export async function startEditor(
  editorArea: HTMLElement,
  service: EditorService,
  contentAddress = '/content/sengoku',
): Promise<void> {
  let state: EditorState | null = null;
  let activeTab: EditorTab = 'characters';
  let activeValueSection: EditableFile = 'troop-types.json';
  const selectedEntryByFile: Partial<Record<EditableFile, string | null>> = {};
  const searchQueryByFile: Partial<Record<EditableFile, string>> = {};
  let hasDirtyVisit = false;
  let isBusy = false;
  let notice: NoticeState | null = null;
  let newProblems: ContentProblem[] = [];
  let existingProblems: ContentProblem[] = [];
  let simulationRunning = false;
  let simulationResult: SimulationResult | null = null;
  let simulationError: string | null = null;
  let activeModal: ActiveModal | null = null;
  let pendingFocusFieldPath: string | null = null;

  function activeFile(): EditableFile {
    return activeTab === 'characters' ? 'characters.json' : activeValueSection;
  }

  function ensureSelection(file: EditableFile): string | null {
    if (state === null || !collectionFiles.has(file)) return null;
    const current = selectedEntryByFile[file];
    const entries = getCollectionEntries(state, file);
    if (current !== undefined && current !== null) {
      if (entries.some((entry) => entry['id'] === current)) {
        return current;
      }
    }
    const fallback = firstSelectableEntryId(state, file);
    selectedEntryByFile[file] = fallback;
    return fallback;
  }

  function applyPack(pack: ContentPack): void {
    state = createEditorState(pack);
    hasDirtyVisit = false;
    newProblems = [];
    existingProblems = structuredClone(pack.problems);
    simulationResult = null;
    simulationError = null;
    ensureSelection('characters.json');
    ensureSelection(activeValueSection);
  }

  function guardSwitch(performSwitch: () => void): void {
    if (state === null || !hasDirtyVisit || countUnsavedChanges(state) === 0) {
      hasDirtyVisit = false;
      performSwitch();
      render();
      return;
    }
    activeModal = {
      kind: 'confirm',
      title: '目前有未存檔的修改',
      message:
        '目前正在編輯的資料有未存檔的修改。選擇「保留修改並切換」會暫時保留修改在編輯器中，不會遺失。',
      confirmLabel: '保留修改並切換',
      onConfirm: () => {
        activeModal = null;
        hasDirtyVisit = false;
        performSwitch();
        render();
      },
    };
    render();
  }

  function mutateState(updater: (current: EditorState) => EditorState): void {
    if (state === null) return;
    const next = updater(state);
    if (next === state) return;
    state = next;
    hasDirtyVisit = countUnsavedChanges(state) > 0;
    render();
  }

  function handleUndo(): void {
    if (state === null || !canUndo(state) || isBusy) return;
    state = undoEditorState(state);
    if (countUnsavedChanges(state) === 0) {
      hasDirtyVisit = false;
    }
    ensureSelection(activeFile());
    render();
  }

  function handleRedo(): void {
    if (state === null || !canRedo(state) || isBusy) return;
    state = redoEditorState(state);
    hasDirtyVisit = countUnsavedChanges(state) > 0;
    ensureSelection(activeFile());
    render();
  }

  async function handleCheck(): Promise<void> {
    if (state === null || isBusy) return;
    isBusy = true;
    render();
    try {
      const changes = buildContentChanges(state);
      const checkResult = await service.checkChanges(changes);
      newProblems = structuredClone(checkResult.newProblems);
      existingProblems = structuredClone(checkResult.existingProblems);
      if (newProblems.length === 0) {
        notice = {
          tone: 'success',
          message:
            existingProblems.length > 0
              ? `本次修改沒有新增問題（另有 ${existingProblems.length} 項原本就存在的問題）。`
              : '檢查通過，所有內容皆符合規格。',
        };
      } else {
        notice = {
          tone: 'error',
          message: `檢查發現 ${newProblems.length} 項新問題，請點擊下方問題項目跳轉修正。`,
        };
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : '檢查時發生未知錯誤。';
      notice = { tone: 'error', message };
    } finally {
      isBusy = false;
      render();
    }
  }

  async function handleSave(): Promise<void> {
    if (state === null || isBusy) return;
    const changes = buildContentChanges(state);
    if (changes.length === 0) {
      notice = { tone: 'info', message: '目前沒有尚未存檔的修改。' };
      render();
      return;
    }
    isBusy = true;
    render();
    try {
      const saveResult = await service.saveChanges(changes);
      if (saveResult.isSaved) {
        state = resetStateWithPack(saveResult.pack);
        hasDirtyVisit = false;
        newProblems = [];
        existingProblems = structuredClone(saveResult.pack.problems);
        notice = {
          tone: 'success',
          message: '存檔成功！重新整理遊戲即可看到效果。',
        };
      } else {
        newProblems = structuredClone(saveResult.problems);
        const shouldOfferReload =
          isRevisionConflictReason(saveResult.reason) || saveResult.problems.length === 0;
        notice = {
          tone: 'error',
          message: saveResult.reason || '存檔失敗，請檢視下方問題後再試。',
          offerReload: shouldOfferReload,
        };
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : '存檔時發生未知錯誤。';
      notice = { tone: 'error', message };
    } finally {
      isBusy = false;
      render();
    }
  }

  async function performReload(): Promise<void> {
    isBusy = true;
    activeModal = null;
    render();
    try {
      const freshPack = await service.readPack();
      applyPack(freshPack);
      notice = { tone: 'info', message: '已重新讀取最新內容包。' };
    } catch (error) {
      const message = error instanceof Error ? error.message : '重新讀取失敗。';
      notice = { tone: 'error', message };
    } finally {
      isBusy = false;
      render();
    }
  }

  function handleRequestReload(): void {
    if (state === null) {
      void performReload();
      return;
    }
    const unsavedCount = countUnsavedChanges(state);
    if (unsavedCount === 0) {
      void performReload();
      return;
    }
    activeModal = {
      kind: 'confirm',
      title: '確認重新讀取',
      message: `目前有 ${unsavedCount} 處未存檔的修改。重新讀取將會放棄目前的全部修改，確定要繼續嗎？`,
      confirmLabel: '放棄修改並重新讀取',
      confirmClassName: 'danger-button',
      onConfirm: () => {
        void performReload();
      },
    };
    render();
  }

  async function handleRunSimulation(): Promise<void> {
    if (state === null || simulationRunning) return;
    simulationRunning = true;
    simulationError = null;
    render();
    try {
      const changes = buildContentChanges(state);
      simulationResult = await service.simulateBattles(changes);
    } catch (error) {
      simulationResult = null;
      simulationError = error instanceof Error ? error.message : '執行合戰模擬時發生未知錯誤。';
    } finally {
      simulationRunning = false;
      render();
    }
  }

  function handleJumpToProblem(target: ProblemTarget): void {
    activeTab = target.tab;
    if (target.tab === 'values') {
      activeValueSection = target.section;
    }
    if (target.entryId !== null) {
      selectedEntryByFile[target.section] = target.entryId;
    }
    searchQueryByFile[target.section] = '';
    hasDirtyVisit = false;
    pendingFocusFieldPath = target.fieldPath;
    render();
  }

  function handleRequestDelete(file: EditableFile, entryId: string): void {
    if (state === null) return;
    const entry = findEntryById(getCollectionEntries(state, file), entryId);
    const entryName =
      entry !== undefined && typeof entry['name'] === 'string' && entry['name'].trim().length > 0
        ? entry['name']
        : entryId;
    const references = findReferences(state, file, entryId);
    if (references.length > 0) {
      activeModal = {
        kind: 'delete-blocked',
        entryName,
        references,
      };
      render();
      return;
    }
    activeModal = {
      kind: 'confirm',
      title: '確認刪除項目',
      message: `確定要刪除「${entryName}」嗎？刪除後仍可使用復原還原。`,
      confirmLabel: '確認刪除',
      confirmClassName: 'danger-button',
      onConfirm: () => {
        activeModal = null;
        if (state === null) return;
        state = deleteEntry(state, file, entryId);
        selectedEntryByFile[file] = firstSelectableEntryId(state, file);
        hasDirtyVisit = countUnsavedChanges(state) > 0;
        render();
      },
    };
    render();
  }

  function renderSidebar(currentState: EditorState): HTMLElement {
    const sidebar = createElement('aside', 'editor-sidebar');
    const file = activeFile();

    if (activeTab === 'values') {
      const sectionNav = createElement('div', 'value-section-nav');
      sectionNav.setAttribute('role', 'tablist');
      sectionNav.setAttribute('aria-label', '數值分組');
      for (const definition of valueSections) {
        const isActive = activeValueSection === definition.file;
        const modified = isFileModified(currentState, definition.file);
        const button = createButton({
          className: isActive ? 'section-nav-button is-active' : 'section-nav-button',
          role: 'tab',
          ariaSelected: isActive,
          onClick: () => {
            if (activeValueSection === definition.file) return;
            guardSwitch(() => {
              activeValueSection = definition.file;
              ensureSelection(definition.file);
            });
          },
        });
        button.append(createElement('span', 'section-nav-label', definition.label));
        if (modified) {
          button.append(createElement('span', 'section-dirty-dot', '已改'));
        }
        sectionNav.append(button);
      }
      sidebar.append(sectionNav);
    }

    const searchRow = createElement('div', 'sidebar-search-row');
    const searchInput = document.createElement('input');
    searchInput.type = 'search';
    searchInput.className = 'editor-input sidebar-search-input';
    searchInput.value = searchQueryByFile[file] ?? '';
    searchInput.placeholder = collectionFiles.has(file)
      ? `以中文搜尋${formatFileLabel(file)}⋯⋯`
      : `以中文搜尋${formatFileLabel(file)}欄位⋯⋯`;
    searchInput.setAttribute('aria-label', `搜尋${formatFileLabel(file)}`);
    searchInput.addEventListener('input', () => {
      searchQueryByFile[file] = searchInput.value;
      renderEntryListOnly();
    });
    searchRow.append(searchInput);
    sidebar.append(searchRow);

    if (collectionFiles.has(file)) {
      const selectedId = ensureSelection(file);
      const readable = isFileReadable(currentState, file);
      const actionBar = createElement('div', 'sidebar-actions');
      actionBar.append(
        createButton({
          className: 'secondary-button compact-button',
          text: '新增',
          disabled: !readable,
          onClick: () => {
            activeModal = { kind: 'create', file, sourceId: null };
            render();
          },
        }),
        createButton({
          className: 'secondary-button compact-button',
          text: '複製',
          disabled: !readable || selectedId === null,
          onClick: () => {
            if (selectedId === null) return;
            activeModal = { kind: 'create', file, sourceId: selectedId };
            render();
          },
        }),
        createButton({
          className: 'danger-button compact-button',
          text: '刪除',
          disabled: !readable || selectedId === null,
          onClick: () => {
            if (selectedId === null) return;
            handleRequestDelete(file, selectedId);
          },
        }),
      );
      sidebar.append(actionBar);
    }

    const listContainer = createElement('div', 'sidebar-list-scroll');
    listContainer.id = 'editor-sidebar-list';
    fillSidebarList(currentState, file, listContainer);
    sidebar.append(listContainer);

    return sidebar;
  }

  function fillSidebarList(
    currentState: EditorState,
    file: EditableFile,
    listContainer: HTMLElement,
  ): void {
    listContainer.replaceChildren();
    if (!collectionFiles.has(file)) {
      const sectionMeta = valueSections.find((entry) => entry.file === file);
      listContainer.append(
        createElement('p', 'sidebar-group-note', sectionMeta?.description ?? '於右側表單調整各項數值。'),
      );
      return;
    }

    if (!isFileReadable(currentState, file)) {
      listContainer.append(createElement('p', 'inline-error-text', '此資料檔無法讀取。'));
      return;
    }

    const query = searchQueryByFile[file] ?? '';
    const matchedIds = filterEntriesByQuery(currentState, file, query);
    const selectedId = ensureSelection(file);

    if (matchedIds.length === 0) {
      listContainer.append(createElement('p', 'empty-hint', '沒有符合搜尋條件的項目。'));
      return;
    }

    const entries = getCollectionEntries(currentState, file);
    const factions = getCollectionEntries(currentState, 'factions.json');
    const troopTypes = getCollectionEntries(currentState, 'troop-types.json');

    for (const entryId of matchedIds) {
      const entry = findEntryById(entries, entryId);
      if (entry === undefined) continue;
      const name =
        typeof entry['name'] === 'string' && entry['name'].trim().length > 0
          ? entry['name']
          : entryId;
      const isSelected = entryId === selectedId;
      const added = isEntryAdded(currentState, file, entryId);
      const modified = !added && isEntryModified(currentState, file, entryId);

      let extraClass = '';
      if (file === 'items.json') {
        const category = entry['category'] as ItemCategory;
        const meta = itemCategoryMetadata[category];
        if (meta !== undefined) extraClass = ` ${meta.colorClass}`;
      }

      const itemButton = createButton({
        className: isSelected
          ? `sidebar-entry-button is-selected${extraClass}`
          : `sidebar-entry-button${extraClass}`,
        ariaPressed: isSelected,
        onClick: () => {
          if (selectedEntryByFile[file] === entryId) return;
          guardSwitch(() => {
            selectedEntryByFile[file] = entryId;
          });
        },
      });
      itemButton.setAttribute('data-entry-id', entryId);

      if (file === 'characters.json' || file === 'duel-enemies.json') {
        const factionId = typeof entry['factionId'] === 'string' ? entry['factionId'] : '';
        const faction = findEntryById(factions, factionId);
        const accentColor =
          faction !== undefined && typeof faction['color'] === 'string'
            ? faction['color']
            : '#3a332c';
        const portrait = typeof entry['portrait'] === 'string' ? entry['portrait'] : '';
        itemButton.append(
          createImagePreview({
            contentAddress,
            relativePath: portrait,
            fallbackText: name,
            accentColor,
            sizeClass: 'is-small',
          }),
        );
      } else if (file === 'factions.json') {
        const swatch = createElement('span', 'faction-color-dot');
        swatch.style.backgroundColor =
          typeof entry['color'] === 'string' ? entry['color'] : '#6b6b6b';
        itemButton.append(swatch);
      }

      const textGroup = createElement('div', 'sidebar-entry-text');
      textGroup.append(createElement('span', 'sidebar-entry-name', name));

      let subtitle = '';
      if (file === 'characters.json') {
        const faction = findEntryById(factions, String(entry['factionId'] ?? ''));
        const troop = findEntryById(troopTypes, String(entry['troopTypeId'] ?? ''));
        const factionName = faction !== undefined && typeof faction['name'] === 'string' ? faction['name'] : '';
        const troopName = troop !== undefined && typeof troop['name'] === 'string' ? troop['name'] : '';
        subtitle = [factionName, troopName].filter((part) => part.length > 0).join('・');
      } else if (file === 'items.json') {
        const meta = itemCategoryMetadata[entry['category'] as ItemCategory];
        subtitle = meta?.label ?? '';
      } else if (file === 'troop-types.json') {
        subtitle = `攻 ${String(entry['attack'] ?? 0)} ／ 防 ${String(entry['defense'] ?? 0)}`;
      }
      if (subtitle.length > 0) {
        textGroup.append(createElement('span', 'sidebar-entry-meta', subtitle));
      }
      itemButton.append(textGroup);

      if (added) {
        itemButton.append(createElement('span', 'entry-status-tag is-added', '新增'));
      } else if (modified) {
        itemButton.append(createElement('span', 'entry-status-tag is-modified', '已改'));
      }

      listContainer.append(itemButton);
    }
  }

  function renderEntryListOnly(): void {
    if (state === null) return;
    const file = activeFile();
    if (collectionFiles.has(file)) {
      const listContainer = editorArea.querySelector<HTMLElement>('#editor-sidebar-list');
      if (listContainer !== null) {
        fillSidebarList(state, file, listContainer);
      }
    } else {
      const formContainer = editorArea.querySelector<HTMLElement>('#editor-main-scroll');
      if (formContainer !== null) {
        formContainer.replaceChildren(buildMainPanel(state));
      }
    }
  }

  function buildMainPanel(currentState: EditorState): HTMLElement {
    if (activeTab === 'characters') {
      const selectedCharacterId = ensureSelection('characters.json');
      if (selectedCharacterId === null) {
        return createElement('p', 'empty-hint', '目前沒有武將資料，請點選左側「新增」建立武將。');
      }
      return renderCharacterPanel({
        state: currentState,
        characterId: selectedCharacterId,
        contentAddress,
        onUpdateField: (file, entryId, fieldPath, value) =>
          mutateState((current) => updateField(current, file, entryId, fieldPath, value)),
        onRevertField: (file, entryId, fieldPath) =>
          mutateState((current) => revertField(current, file, entryId, fieldPath)),
        onOpenImagePicker: (pickerOptions) => {
          activeModal = {
            kind: 'image-picker',
            title: pickerOptions.title,
            currentPath: pickerOptions.currentPath,
            fallbackText: pickerOptions.fallbackText,
            accentColor: pickerOptions.accentColor,
            onSelect: (selectedPath) => {
              activeModal = null;
              pickerOptions.onSelect(selectedPath);
            },
          };
          render();
        },
      });
    }

    const selectedEntryId = ensureSelection(activeValueSection);
    return renderValuesPanel({
      state: currentState,
      section: activeValueSection,
      selectedEntryId,
      searchQuery: searchQueryByFile[activeValueSection] ?? '',
      contentAddress,
      simulationRunning,
      simulationResult,
      simulationError,
      onSelectEntry: (entryId) => {
        if (selectedEntryByFile[activeValueSection] === entryId) return;
        guardSwitch(() => {
          selectedEntryByFile[activeValueSection] = entryId;
        });
      },
      onUpdateField: (file, entryId, fieldPath, value) =>
        mutateState((current) => updateField(current, file, entryId, fieldPath, value)),
      onUpdateMultipleFields: (file, entryId, updates) =>
        mutateState((current) => updateMultipleFields(current, file, entryId, updates)),
      onRevertField: (file, entryId, fieldPath) =>
        mutateState((current) => revertField(current, file, entryId, fieldPath)),
      onRevertMultipleFields: (file, entryId, fieldPaths) =>
        mutateState((current) => revertMultipleFields(current, file, entryId, fieldPaths)),
      onOpenImagePicker: (pickerOptions) => {
        activeModal = {
          kind: 'image-picker',
          title: pickerOptions.title,
          currentPath: pickerOptions.currentPath,
          fallbackText: pickerOptions.fallbackText,
          onSelect: (selectedPath) => {
            activeModal = null;
            pickerOptions.onSelect(selectedPath);
          },
        };
        render();
      },
      onRunSimulation: () => {
        void handleRunSimulation();
      },
      onJumpToProblem: handleJumpToProblem,
    });
  }

  function renderModal(currentState: EditorState): HTMLElement | null {
    if (activeModal === null) return null;
    if (activeModal.kind === 'create') {
      const { file, sourceId } = activeModal;
      const isDuplicate = sourceId !== null;
      return renderCreateEntryDialog({
        title: isDuplicate ? `複製${formatFileLabel(file)}` : `新增${formatFileLabel(file)}`,
        description: isDuplicate
          ? '請輸入複製後的新固定代號，其餘欄位將沿用原項目設定。'
          : '請先輸入這筆新資料的固定代號，建立後即可於右側表單調整各項數值。',
        initialIdentifier: isDuplicate ? `${sourceId}-copy` : '',
        validate: (candidate) => validateIdentifier(currentState, file, candidate),
        confirmLabel: isDuplicate ? '確認複製' : '建立項目',
        onConfirm: (newId) => {
          activeModal = null;
          mutateState((current) =>
            isDuplicate ? duplicateEntry(current, file, sourceId, newId) : addEntry(current, file, newId),
          );
          selectedEntryByFile[file] = newId;
          hasDirtyVisit = true;
          render();
        },
        onCancel: () => {
          activeModal = null;
          render();
        },
      });
    }
    if (activeModal.kind === 'confirm') {
      return renderConfirmDialog({
        title: activeModal.title,
        message: activeModal.message,
        confirmLabel: activeModal.confirmLabel,
        ...(activeModal.confirmClassName !== undefined
          ? { confirmClassName: activeModal.confirmClassName }
          : {}),
        onConfirm: activeModal.onConfirm,
        onCancel: () => {
          activeModal = null;
          render();
        },
      });
    }
    if (activeModal.kind === 'delete-blocked') {
      return renderDeleteBlockedDialog({
        entryName: activeModal.entryName,
        references: activeModal.references,
        onClose: () => {
          activeModal = null;
          render();
        },
      });
    }
    return renderImagePickerDialog({
      state: currentState,
      contentAddress,
      title: activeModal.title,
      currentPath: activeModal.currentPath,
      fallbackText: activeModal.fallbackText,
      ...(activeModal.accentColor !== undefined ? { accentColor: activeModal.accentColor } : {}),
      onSelect: activeModal.onSelect,
      onClose: () => {
        activeModal = null;
        render();
      },
    });
  }

  function applyPendingFieldFocus(): void {
    if (pendingFocusFieldPath === null) return;
    const fieldPath = pendingFocusFieldPath;
    pendingFocusFieldPath = null;
    const input = editorArea.querySelector<HTMLElement>(
      `[data-field-input="${fieldPath}"]`,
    );
    const fieldWrapper = editorArea.querySelector<HTMLElement>(
      `[data-field-path="${fieldPath}"]`,
    );
    if (fieldWrapper !== null) {
      fieldWrapper.classList.add('is-highlighted-field');
      fieldWrapper.scrollIntoView({ block: 'center' });
    }
    if (input !== null) {
      input.focus();
    }
  }

  function render(): void {
    if (state === null) return;
    const currentState = state;
    const unsavedCount = countUnsavedChanges(currentState);

    const shell = createElement('div', 'editor-shell');

    const topBar = createElement('header', 'editor-top-bar');
    const brandGroup = createElement('div', 'editor-brand-group');
    brandGroup.append(
      createElement('span', 'editor-kamon', ''),
      createElement('h1', 'editor-pack-title', currentState.pack.name),
    );

    const tabBar = createElement('div', 'editor-tab-bar');
    tabBar.setAttribute('role', 'tablist');
    tabBar.setAttribute('aria-label', '編輯器分頁');
    tabBar.append(
      createButton({
        className: activeTab === 'characters' ? 'tab-button is-active' : 'tab-button',
        text: '角色',
        role: 'tab',
        ariaSelected: activeTab === 'characters',
        onClick: () => {
          if (activeTab === 'characters') return;
          guardSwitch(() => {
            activeTab = 'characters';
            ensureSelection('characters.json');
          });
        },
      }),
      createButton({
        className: activeTab === 'values' ? 'tab-button is-active' : 'tab-button',
        text: '數值',
        role: 'tab',
        ariaSelected: activeTab === 'values',
        onClick: () => {
          if (activeTab === 'values') return;
          guardSwitch(() => {
            activeTab = 'values';
            ensureSelection(activeValueSection);
          });
        },
      }),
    );

    const toolbar = createElement('div', 'editor-toolbar');
    toolbar.append(
      createElement(
        'span',
        unsavedCount > 0 ? 'unsaved-counter is-dirty' : 'unsaved-counter',
        `未存檔修改：${unsavedCount} 處`,
      ),
      createButton({
        className: 'secondary-button compact-button',
        text: '復原',
        title: '復原（Ctrl+Z）',
        disabled: !canUndo(currentState) || isBusy,
        onClick: handleUndo,
      }),
      createButton({
        className: 'secondary-button compact-button',
        text: '重做',
        title: '重做（Ctrl+Y）',
        disabled: !canRedo(currentState) || isBusy,
        onClick: handleRedo,
      }),
      createButton({
        className: 'secondary-button compact-button',
        text: '檢查',
        disabled: isBusy,
        onClick: () => {
          void handleCheck();
        },
      }),
      createButton({
        className: 'primary-button compact-button',
        text: isBusy ? '處理中⋯⋯' : '存檔',
        title: '存檔（Ctrl+S）',
        disabled: isBusy || unsavedCount === 0,
        onClick: () => {
          void handleSave();
        },
      }),
    );

    topBar.append(brandGroup, tabBar, toolbar);
    shell.append(topBar);

    const feedback = renderProblemsDrawer({
      state: currentState,
      notice,
      newProblems,
      existingProblems,
      onJumpToProblem: handleJumpToProblem,
      onRequestReload: handleRequestReload,
      onDismissNotice: () => {
        notice = null;
        render();
      },
    });
    if (feedback !== null) {
      shell.append(feedback);
    }

    const workspace = createElement('div', 'editor-workspace');
    const sidebar = renderSidebar(currentState);
    const mainScroll = createElement('section', 'editor-main-scroll');
    mainScroll.id = 'editor-main-scroll';
    mainScroll.append(buildMainPanel(currentState));
    workspace.append(sidebar, mainScroll);
    shell.append(workspace);

    const modal = renderModal(currentState);
    if (modal !== null) {
      shell.append(modal);
    }

    editorArea.replaceChildren(shell);
    applyPendingFieldFocus();
  }

  function renderLoadError(message: string): void {
    const errorBox = createElement('section', 'editor-load-error');
    errorBox.append(
      createElement('h1', 'editor-pack-title', '角色與數值編輯器'),
      createElement('p', 'inline-error-text', message),
      createButton({
        className: 'primary-button',
        text: '重新嘗試讀取',
        onClick: () => {
          void loadInitialPack();
        },
      }),
    );
    editorArea.replaceChildren(errorBox);
  }

  async function loadInitialPack(): Promise<void> {
    editorArea.replaceChildren(createElement('p', 'editor-loading-text', '正在讀取內容包⋯⋯'));
    try {
      const pack = await service.readPack();
      applyPack(pack);
      render();
    } catch (error) {
      const message = error instanceof Error ? error.message : '無法讀取內容包，請確認本機服務是否已啟動。';
      renderLoadError(message);
    }
  }

  window.addEventListener('beforeunload', (event) => {
    if (state !== null && countUnsavedChanges(state) > 0) {
      event.preventDefault();
      event.returnValue = '';
    }
  });

  window.addEventListener('keydown', (event) => {
    if (state === null) return;
    if (!event.ctrlKey && !event.metaKey) return;
    const lowered = event.key.toLowerCase();
    if (lowered === 's') {
      event.preventDefault();
      void handleSave();
      return;
    }
    if (lowered === 'z' && !event.shiftKey) {
      event.preventDefault();
      handleUndo();
      return;
    }
    if (lowered === 'y' || (lowered === 'z' && event.shiftKey)) {
      event.preventDefault();
      handleRedo();
    }
  });

  await loadInitialPack();
}
