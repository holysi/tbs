import { lstatSync } from 'node:fs';
import { createServer, type IncomingMessage } from 'node:http';
import { extname, join, relative, sep } from 'node:path';
import { resolvePublicFile } from '../resolve-public-file.ts';
import { readRegular } from './pack.ts';
import { createEditor } from './service.ts';

const types = new Map([
  ['.html', 'text/html; charset=utf-8'], ['.js', 'text/javascript; charset=utf-8'],
  ['.css', 'text/css; charset=utf-8'], ['.json', 'application/json; charset=utf-8'],
  ['.png', 'image/png'], ['.webp', 'image/webp'], ['.svg', 'image/svg+xml'],
  ['.wav', 'audio/wav'], ['.mp3', 'audio/mpeg'],
]);

function staticFile(root: string, path: string) {
  const file = resolvePublicFile(root, path === '/' ? '/editor.html' : path);
  if (!file) return null;
  const type = types.get(extname(file));
  if (!type) return null;
  let folder = root;
  for (const part of relative(root, file).split(sep).slice(0, -1)) {
    folder = join(folder, part);
    if (!lstatSync(folder).isDirectory()) return null;
  }
  return { type, body: readRegular(file) };
}

async function readBody(request: IncomingMessage) {
  const limit = 5 * 1024 * 1024;
  if (Number(request.headers['content-length']) > limit) return null;
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of request.iterator({ destroyOnReturn: false })) {
    size += chunk.length;
    if (size > limit) return null;
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString('utf8');
}

export function startServer(root: string, name: string, port = 5171) {
  const editor = createEditor(root, name);
  const server = createServer(async (request, response) => {
    response.setHeader('Cache-Control', 'no-store');
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.setHeader('Content-Security-Policy', "default-src 'self'; style-src 'self' 'unsafe-inline'");
    function send(status: number, value: unknown) {
      response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
      response.end(JSON.stringify(typeof value === 'string' ? { reason: value } : value));
    }
    const address = server.address();
    const host = request.headers.host;
    if (!address || typeof address === 'string' ||
        (host !== 'localhost:' + address.port && host !== '127.0.0.1:' + address.port)) {
      return send(403, '主機不符');
    }
    const path = request.url?.split('?')[0] ?? '/';
    try {
      if (request.method === 'GET') {
        if (path === '/api/pack') return send(200, await editor.readPack());
        try {
          const file = staticFile(root, path);
          if (!file) return send(404, '找不到檔案');
          response.writeHead(200, { 'Content-Type': file.type }).end(file.body);
          return;
        } catch {
          return send(404, '無法讀取檔案');
        }
      }
      if (request.method !== 'POST') return send(405, '不支援此方法');
      if (request.headers.origin !== 'http://' + host) return send(403, '來源不符');
      if (request.headers['content-type']?.split(';')[0]?.trim().toLowerCase() !== 'application/json') {
        return send(415, '只接受 JSON 資料');
      }
      if (!['/api/check', '/api/save', '/api/simulate'].includes(path)) return send(404, '找不到指定服務');
      const body = await readBody(request);
      if (body === null) {
        request.resume();
        return send(413, '資料超過 5 MB');
      }
      const changes = JSON.parse(body)?.changes;
      if (!Array.isArray(changes)) return send(400, '缺少修改清單');
      if (path === '/api/check') return send(200, await editor.checkChanges(changes));
      if (path === '/api/save') return send(200, await editor.saveChanges(changes));
      return send(200, await editor.simulateBattles(changes));
    } catch (error) {
      if (error instanceof SyntaxError) return send(400, '資料格式錯誤');
      return send(500, '無法處理要求，請檢查內容包');
    }
  });
  return server.listen(port, '127.0.0.1');
}
