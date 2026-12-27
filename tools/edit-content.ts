import { fileURLToPath } from 'node:url';
import { startServer } from './editor/server.ts';

const root = fileURLToPath(new URL('..', import.meta.url));
const server = startServer(root, process.env['TBS_CONTENT'] ?? 'sengoku');
server.once('listening', () => console.log('編輯器網址：http://localhost:5171'));
server.once('error', () => {
  console.error('無法啟動編輯器，請檢查連接埠 5171 是否已被使用');
  process.exitCode = 1;
});
