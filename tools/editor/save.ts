import { constants, copyFileSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { ContentChange } from '../../source/contracts/editor.ts';
import { packFolder, readRegular, revision } from './pack.ts';

export const conflict = '檔案已被修改，請重新讀取內容包';

function createBackup(root: string) {
  const base = join(root, '.editor-backups');
  mkdirSync(base, { recursive: true });
  if (!lstatSync(base).isDirectory()) throw new Error('備份位置必須是一般資料夾');
  const previous = readdirSync(base, { withFileTypes: true })
    .filter(entry => entry.isDirectory() && /^\d{13}$/.test(entry.name))
    .map(entry => entry.name).sort();
  const time = Math.max(Date.now(), Number(previous.at(-1) ?? 0) + 1);
  const folder = join(base, String(time));
  mkdirSync(folder);
  return { folder, expired: previous.slice(0, -19).map(name => join(base, name)) };
}

export function saveFiles(root: string, name: string, changes: ContentChange[], texts: Map<string, string>,
  replace: typeof renameSync) {
  const folder = packFolder(root, name);
  const temporary = mkdtempSync(join(folder, '.editor-'));
  let backup: ReturnType<typeof createBackup> | undefined;
  const replaced: string[] = [];
  let reason = '存檔失敗，請檢查檔案與備份資料夾的權限';
  try {
    for (const { file } of changes) {
      const path = join(temporary, file);
      const text = texts.get(file)!;
      writeFileSync(path, text, { flag: 'wx' });
      if (readRegular(path).toString('utf8') !== text) throw new Error('暫存檔驗證失敗');
    }
    backup = createBackup(root);
    for (const change of changes) {
      const original = join(folder, change.file);
      const copy = join(backup.folder, change.file);
      if (!lstatSync(original).isFile()) throw new Error('禁止備份連結');
      copyFileSync(original, copy, constants.COPYFILE_EXCL);
      if (revision(readRegular(copy)) !== change.revision) throw new Error(conflict);
    }
    for (const change of changes) {
      const original = join(packFolder(root, name), change.file);
      if (revision(readRegular(original)) !== change.revision) throw new Error(conflict);
      replace(join(temporary, change.file), original);
      replaced.push(change.file);
    }
    for (const path of backup.expired) rmSync(path, { recursive: true });
    return null;
  } catch (error) {
    if (error instanceof Error && error.message === conflict) reason = conflict;
    if (backup) {
      let restored = true;
      for (const file of replaced.reverse()) {
        try {
          const staged = join(temporary, file);
          copyFileSync(join(backup.folder, file), staged, constants.COPYFILE_EXCL);
          renameSync(staged, join(packFolder(root, name), file));
        } catch {
          restored = false;
          reason = '還原失敗，請使用備份資料夾中的原檔復原';
          console.error(file + ' 還原失敗');
        }
      }
      if (restored) rmSync(backup.folder, { recursive: true });
    }
    return reason;
  } finally {
    rmSync(temporary, { recursive: true, force: true });
  }
}
