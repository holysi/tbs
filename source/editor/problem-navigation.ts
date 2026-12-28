import type { ContentProblem } from '../contracts/content.ts';
import type { EditableFile } from '../contracts/editor.ts';
import { type EditorState, getCollectionEntries } from './editor-state.ts';
import {
  collectionFiles,
  type EditorTab,
  editableFiles,
  formatFieldLabel,
  formatFileLabel,
} from './field-catalog.ts';

export type ProblemTarget = {
  tab: EditorTab;
  section: EditableFile;
  entryId: string | null;
  fieldPath: string | null;
};

function isEditableFile(file: string): file is EditableFile {
  return editableFiles.some((candidate) => candidate === file);
}

function resolveEntryId(state: EditorState, file: EditableFile, entryLabel: string): string | null {
  if (!collectionFiles.has(file)) return null;
  const entries = getCollectionEntries(state, file);
  const direct = entries.find((entry) => entry['id'] === entryLabel);
  if (direct !== undefined && typeof direct['id'] === 'string') {
    return direct['id'];
  }
  const indexMatch = /^第\s*(\d+)\s*筆$/.exec(entryLabel.trim());
  if (indexMatch !== null) {
    const index = Number(indexMatch[1]) - 1;
    const byIndex = entries[index];
    if (byIndex !== undefined && typeof byIndex['id'] === 'string') {
      return byIndex['id'];
    }
  }
  const first = entries[0];
  return first !== undefined && typeof first['id'] === 'string' ? first['id'] : null;
}

function normalizeFieldPath(file: EditableFile, rawField: string): string | null {
  if (rawField === '' || rawField === '整筆' || rawField === '檔案' || rawField === '格式' || rawField === '清單') {
    return null;
  }
  if (file === 'adventure-settings.json' && rawField === '個人戰') {
    return 'duelMissChance';
  }
  if (rawField.startsWith('growthAbilities.')) {
    return 'growthAbilities';
  }
  if (rawField.startsWith('personalSkills.')) {
    return 'personalSkills';
  }
  return rawField;
}

export function resolveProblemTarget(state: EditorState, problem: ContentProblem): ProblemTarget | null {
  if (!isEditableFile(problem.file)) return null;
  const tab: EditorTab = problem.file === 'characters.json' ? 'characters' : 'values';
  const entryId = resolveEntryId(state, problem.file, problem.entry);
  const fieldPath = normalizeFieldPath(problem.file, problem.field);
  return {
    tab,
    section: problem.file,
    entryId,
    fieldPath,
  };
}

function resolveEntryDisplayName(state: EditorState, problem: ContentProblem): string {
  if (problem.entry === '' || problem.entry === '整份檔案' || problem.entry === '第 1 筆') {
    if (!collectionFiles.has(problem.file as EditableFile)) return '';
  }
  if (isEditableFile(problem.file) && collectionFiles.has(problem.file)) {
    const entries = getCollectionEntries(state, problem.file);
    const direct = entries.find((entry) => entry['id'] === problem.entry);
    if (direct !== undefined && typeof direct['name'] === 'string' && direct['name'].trim().length > 0) {
      return direct['name'];
    }
    const indexMatch = /^第\s*(\d+)\s*筆$/.exec(problem.entry.trim());
    if (indexMatch !== null) {
      const index = Number(indexMatch[1]) - 1;
      const byIndex = entries[index];
      if (byIndex !== undefined && typeof byIndex['name'] === 'string' && byIndex['name'].trim().length > 0) {
        return byIndex['name'];
      }
      return problem.entry;
    }
  }
  if (/^[a-z0-9-]+$/.test(problem.entry)) {
    return `代號「${problem.entry}」`;
  }
  return problem.entry;
}

export function formatProblemDisplay(state: EditorState, problem: ContentProblem): string {
  const fileLabel = formatFileLabel(problem.file);
  const entryLabel = resolveEntryDisplayName(state, problem);
  const fieldLabel = formatFieldLabel(problem.file, problem.field);
  const parts = [fileLabel];
  if (entryLabel.length > 0) parts.push(entryLabel);
  if (fieldLabel.length > 0) parts.push(fieldLabel);
  return `${parts.join('・')}：${problem.message}`;
}
