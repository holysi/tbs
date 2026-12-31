import { posix } from 'node:path';

const importedPath = /\bfrom\s+['"]([^'"]+)['"]|\bimport\s*\(?\s*['"]([^'"]+)['"]/g;
const editorFolders = ['source/editor/', 'tools/editor/', 'tests/editor/'];
const editorFiles = ['source/contracts/editor.ts', 'tools/edit-content.ts', 'tests/tools/editor.test.ts'];

function belongsToEditor(location: string): boolean {
  return editorFiles.includes(location) || editorFolders.some((folder) => location.startsWith(folder));
}

export function findForbiddenImports(location: string, text: string): string[] {
  const paths = [...text.matchAll(importedPath)].map((match) => match[1] ?? match[2] ?? '');
  return paths.filter((imported) => {
    if (!imported.startsWith('.')) return location.startsWith('source/');
    const target = posix.join(posix.dirname(location), imported);
    if (location.startsWith('source/rules/') && target.startsWith('source/game/')) return true;
    return belongsToEditor(target) && !belongsToEditor(location);
  });
}
