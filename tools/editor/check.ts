import { checkSkippedFiles } from './skipped-files.ts';
import { loadContent } from '../../source/content/load-content.ts';
import { isRecord } from '../../source/content/validation.ts';
import type { ContentProblem } from '../../source/contracts/content.ts';
import type { ContentCheck, ContentFile } from '../../source/contracts/editor.ts';

const imageFields = new Set(['portrait', 'icon', 'image', 'background', 'mapImage', 'battleBackground']);
const references = new Map([
  ['characterId', 'characters.json'], ['characterIds', 'characters.json'],
  ['roamingCharacterIds', 'characters.json'],
  ['factionId', 'factions.json'], ['playerFactionId', 'factions.json'],
  ['troopTypeId', 'troop-types.json'], ['strongAgainst', 'troop-types.json'],
  ['itemId', 'items.json'], ['personalSkillId', 'personal-skills.json'], ['enemyIds', 'duel-enemies.json'],
]);

function inspectFields(files: ContentFile[], images: Set<string>, problems: ContentProblem[]) {
  const identifiers = new Map<string, Set<unknown>>();
  for (const { file, data } of files) {
    if (Array.isArray(data)) identifiers.set(file, new Set(data.filter(isRecord).map(entry => entry.id)));
  }
  for (const { file, data } of files) {
    const entries: unknown[] = Array.isArray(data) ? data : [data];
    entries.forEach((value, index) => {
      const entry = isRecord(value) && typeof value.id === 'string' ? value.id : '第 ' + (index + 1) + ' 筆';
      function visit(current: unknown, field: string, key: string) {
        if (Array.isArray(current)) {
          current.forEach((child, position) => visit(child, field + '.' + (position + 1), key));
        } else if (isRecord(current)) {
          for (const [name, child] of Object.entries(current)) visit(child, field ? field + '.' + name : name, name);
        } else if (typeof current === 'string' && current) {
          if (imageFields.has(key) && !images.has(current)) {
            problems.push({ file, entry, field, message: '找不到圖片 ' + current });
          }
          const target = references.get(key);
          if (target && !identifiers.get(target)?.has(current) &&
              !problems.some(problem => problem.file === file && problem.entry === entry && problem.field === field)) {
            problems.push({ file, entry, field, message: '找不到引用的代號 ' + current });
          }
        }
      }
      visit(value, '', '');
    });
  }
}

export async function validate(texts: Map<string, string>, files: ContentFile[], imagePaths: string[]) {
  const visited = new Set<string>();
  const result = await loadContent(async file => {
    visited.add(file);
    const text = texts.get(file);
    if (text === undefined) throw new Error('無法讀取檔案');
    return text;
  });
  if (files.some(entry => !visited.has(entry.file))) checkSkippedFiles(files, visited, result.problems);
  inspectFields(files, new Set(imagePaths), result.problems);
  return result;
}

export function compare(before: ContentProblem[], after: ContentProblem[]): ContentCheck {
  const counts = new Map<string, number>();
  const result: ContentCheck = { newProblems: [], existingProblems: [] };
  for (const problem of before) {
    const key = JSON.stringify(problem);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  for (const problem of after) {
    const key = JSON.stringify(problem);
    const count = counts.get(key) ?? 0;
    if (count) {
      result.existingProblems.push(problem);
      counts.set(key, count - 1);
    } else result.newProblems.push(problem);
  }
  return result;
}
