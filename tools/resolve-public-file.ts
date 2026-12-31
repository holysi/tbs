import { join, normalize, sep } from 'node:path';

const servedFolders: Record<string, string> = {
  build: 'build',
  content: 'content',
};

function readParts(requestPath: string): string[] | null {
  let decodedPath: string;
  try {
    decodedPath = decodeURIComponent(requestPath);
  } catch {
    return null;
  }
  if (decodedPath.includes('\0') || decodedPath.includes('\\')) return null;
  const parts = decodedPath.split('/').filter((part) => part !== '');
  return parts.some((part) => part === '..' || part.startsWith('.') || part.includes(':')) ? null : parts;
}

function joinInside(folder: string, parts: string[]): string | null {
  const filePath = normalize(join(folder, ...parts));
  return filePath.startsWith(folder + sep) ? filePath : null;
}

export function resolveFile(folder: string, requestPath: string): string | null {
  const parts = readParts(requestPath);
  return parts === null ? null : joinInside(folder, parts);
}

export function resolvePublicFile(projectFolder: string, requestPath: string): string | null {
  const parts = readParts(requestPath);
  if (parts === null) return null;
  const servedFolder = servedFolders[parts[0] ?? ''];
  const remainingParts = servedFolder === undefined ? parts : parts.slice(1);
  return joinInside(
    join(projectFolder, servedFolder ?? 'public'),
    remainingParts.length > 0 ? remainingParts : ['index.html'],
  );
}
