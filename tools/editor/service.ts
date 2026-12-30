import { renameSync } from 'node:fs';
import { isDeepStrictEqual } from 'node:util';
import type { ContentChange, EditorService } from '../../source/contracts/editor.ts';
import { compare, validate } from './check.ts';
import { editable, packFolder, snapshot } from './pack.ts';
import { conflict, saveFiles } from './save.ts';
import { runSimulation } from './simulation.ts';

function reject(reason: string) {
  return { reason, problems: [{ file: 'content.json', entry: '整份檔案', field: '修改', message: reason }] };
}

export function createEditor(root: string, name: string, replace = renameSync): EditorService {
  let saving = false;
  let simulating = false;
  function read() {
    return snapshot(packFolder(root, name));
  }

  async function readPack() {
    const { texts, files, imagePaths, name } = read();
    const { problems } = await validate(texts, files, imagePaths);
    return { files, imagePaths, name, problems };
  }

  async function prepare(changes: ContentChange[]) {
    const { files, texts, imagePaths } = read();
    const updated = new Map(texts);
    const pending: ContentChange[] = [];
    const seen = new Set<string>();
    for (const change of changes) {
      if (!change || !editable.has(change.file) || !Object.hasOwn(change, 'data')) return reject('修改的檔案或資料不合法');
      if (seen.has(change.file)) return reject('同一檔案不可重複修改');
      seen.add(change.file);
      const original = files.find(entry => entry.file === change.file)!;
      if (!original.isReadable) return reject('檔案無法讀取，不可覆蓋');
      if (change.revision !== original.revision) return reject(conflict);
      if (isDeepStrictEqual(original.data, change.data)) continue;
      updated.set(change.file, JSON.stringify(change.data, null, 2) + '\n');
      pending.push(change);
    }
    const before = await validate(texts, files, imagePaths);
    const changed = files.map(original => {
      const change = pending.find(entry => entry.file === original.file);
      return change ? { ...original, data: change.data } : original;
    });
    const after = await validate(updated, changed, imagePaths);
    const check = compare(before.problems, after.problems);
    return { check, pending, updated, before: before.content, after: after.content };
  }

  return {
    readPack,
    async checkChanges(changes) {
      const result = await prepare(changes);
      if ('reason' in result) return { newProblems: result.problems, existingProblems: [] };
      return result.check;
    },
    async saveChanges(changes) {
      if (saving) return { isSaved: false, ...reject('正在存檔，請稍後再試') };
      saving = true;
      try {
        const result = await prepare(changes);
        if ('reason' in result) return { isSaved: false, ...result };
        if (!result.pending.length) return { isSaved: false, ...reject('沒有修改') };
        const problems = result.check.newProblems;
        if (problems.length) return { isSaved: false, reason: '請先修正新增的問題', problems };
        const reason = saveFiles(root, name, result.pending, result.updated, replace);
        if (reason) return { isSaved: false, reason, problems: [] };
        return { isSaved: true, pack: await readPack() };
      } catch {
        return { isSaved: false, ...reject('無法存檔，請檢查內容包與檔案權限') };
      } finally {
        saving = false;
      }
    },
    async simulateBattles(changes) {
      if (simulating) return { isFinished: false, ...reject('正在執行合戰模擬，請稍後再試') };
      simulating = true;
      try {
        const result = await prepare(changes);
        if ('reason' in result) return { isFinished: false, ...result };
        const problems = result.check.newProblems;
        if (problems.length || !result.before || !result.after) {
          return { isFinished: false, reason: '請先修正內容包問題', problems: problems.length ? problems : result.check.existingProblems };
        }
        return await runSimulation(result.before, result.after);
      } finally {
        simulating = false;
      }
    },
  };
}
