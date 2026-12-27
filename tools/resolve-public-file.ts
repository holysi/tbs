import { join, normalize, sep } from 'node:path';

const servedFolders: Record<string, string> = {
  build: 'build',
  content: 'content',
};

export function resolvePublicFile(projectFolder: string, requestPath: string): string | null {
  let decodedPath: string;
  try {
    decodedPath = decodeURIComponent(requestPath);
  } catch {
    return null;
  }
  if (decodedPath.includes('\0') || decodedPath.includes('\\')) return null;
  const parts = decodedPath.split('/').filter((part) => part !== '');
  if (parts.some((part) => part === '..' || part.startsWith('.') || part.includes(':'))) return null;
  const servedFolder = servedFolders[parts[0] ?? ''];
  const baseFolder = join(projectFolder, servedFolder ?? 'public');
  const remainingParts = servedFolder === undefined ? parts : parts.slice(1);
  const filePath = normalize(join(baseFolder, ...(remainingParts.length > 0 ? remainingParts : ['index.html'])));
  return filePath.startsWith(baseFolder + sep) ? filePath : null;
}
