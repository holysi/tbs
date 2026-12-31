import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { basename, isAbsolute, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export type ContentFolder = { name: string; folder: string };

const defaultFolder = fileURLToPath(new URL('../content/sengoku', import.meta.url));

export function findContentFolder(selected: string | undefined): ContentFolder {
  const folder = resolve(selected || defaultFolder);
  const name = basename(folder);
  if (!existsSync(folder)) throw new Error('找不到內容包資料夾：' + folder);
  if (!/^[a-z0-9-]+$/.test(name)) throw new Error('內容包資料夾名稱只能使用小寫英文、數字和連字號：' + name);
  if (!existsSync(join(folder, 'content.json'))) throw new Error('內容包資料夾缺少 content.json：' + folder);
  return { name, folder };
}

export async function readContentText(folder: string, path: string): Promise<string> {
  const target = resolve(folder, path);
  const location = relative(folder, target);
  if (location.startsWith('..') || isAbsolute(location)) throw new Error('不可讀取內容包以外的檔案：' + path);
  return readFile(target, 'utf8');
}
