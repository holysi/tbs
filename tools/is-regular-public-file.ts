import { lstatSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

export function isRegularPublicFile(rootFolder: string, targetPath: string): boolean {
  let currentFolder = rootFolder;
  for (const segment of relative(rootFolder, targetPath).split(sep).slice(0, -1)) {
    currentFolder = join(currentFolder, segment);
    if (!lstatSync(currentFolder).isDirectory()) return false;
  }
  return lstatSync(targetPath).isFile();
}
