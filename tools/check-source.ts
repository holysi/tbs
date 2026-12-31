import { readdirSync, readFileSync } from 'node:fs';
import { extname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { findMarkedComments, findScriptComments } from './find-comments.ts';
import { findEraTerms } from './find-era-terms.ts';
import { findForbiddenImports } from './find-forbidden-imports.ts';

const projectFolder = fileURLToPath(new URL('..', import.meta.url));
const checkedFolders = ['source', 'tools', 'tests', 'public', 'content'];
const readableName = /^[a-z0-9]+(-[a-z0-9]+)*(\.[a-z0-9]+)+$/;
const readableFolder = /^[a-z0-9]+(-[a-z0-9]+)*$/;

function findCommentLines(path: string, text: string): number[] {
  const extension = extname(path);
  if (extension === '.ts' || extension === '.js') return findScriptComments(text);
  if (extension === '.css') return findMarkedComments(text, '/*');
  if (extension === '.html' || extension === '.svg') return findMarkedComments(text, '<!--');
  return [];
}

const problems: string[] = [];

for (const folder of checkedFolders) {
  for (const entry of readdirSync(join(projectFolder, folder), { recursive: true, withFileTypes: true })) {
    const path = join(entry.parentPath, entry.name);
    const location = relative(projectFolder, path).replaceAll('\\', '/');
    const namePattern = entry.isDirectory() ? readableFolder : readableName;
    if (!namePattern.test(entry.name)) problems.push(`${location}：名稱只能用小寫英文、數字和連字號`);
    if (!entry.isFile()) continue;
    const text = readFileSync(path, 'utf8');
    for (const line of findCommentLines(path, text)) problems.push(`${location}:${line}：不可使用註解`);
    for (const imported of findForbiddenImports(location, text)) problems.push(`${location}：不可引用 ${imported}`);
    for (const sentence of findEraTerms(location, text)) problems.push(`${location}：時代用語要放進 wording.json：${sentence}`);
  }
}

if (problems.length > 0) {
  console.error(problems.join('\n'));
  process.exitCode = 1;
} else {
  console.log('原始碼檢查通過');
}
