import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { dirname, extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { findContentFolder } from './content-folder.ts';
import { isRegularPublicFile } from './is-regular-public-file.ts';
import { resolveFile, resolvePublicFile } from './resolve-public-file.ts';

const projectFolder = fileURLToPath(new URL('..', import.meta.url)).replace(/[\\/]$/, '');
const work = findContentFolder(process.env['TBS_CONTENT']);
const isDefaultWork = work.folder === join(projectFolder, 'content', 'sengoku');
const port = Number(process.env['TBS_PORT'] ?? 5170);
const allowedHosts = new Set([`localhost:${port}`, `127.0.0.1:${port}`]);
const contentTypes: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.wav': 'audio/wav',
  '.mp3': 'audio/mpeg',
};

const server = createServer(async (request, response) => {
  if (!allowedHosts.has(request.headers.host ?? '')) {
    response.writeHead(403).end();
    return;
  }
  if (request.method !== 'GET') {
    response.writeHead(405).end();
    return;
  }
  const requestPath = (request.url ?? '/').split('?')[0] ?? '/';
  const isWorkFile = !isDefaultWork && requestPath.startsWith(`/content/${work.name}/`);
  const rootFolder = isWorkFile ? dirname(work.folder) : projectFolder;
  const filePath = isWorkFile
    ? resolveFile(rootFolder, requestPath.slice('/content'.length))
    : resolvePublicFile(projectFolder, requestPath);
  const contentType = filePath === null ? undefined : contentTypes[extname(filePath)];
  if (filePath === null || contentType === undefined) {
    response.writeHead(404).end();
    return;
  }
  try {
    if (!isRegularPublicFile(rootFolder, filePath)) {
      response.writeHead(404).end();
      return;
    }
    const body = await readFile(filePath);
    response.writeHead(200, {
      'Content-Type': contentType,
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'self'; style-src 'self' 'unsafe-inline'",
    });
    response.end(body);
  } catch {
    response.writeHead(404).end();
  }
});

server.listen(port, '127.0.0.1', () => {
  console.log(`遊戲網址：http://localhost:${port}${isDefaultWork ? '' : `/?content=${work.name}`}`);
});
