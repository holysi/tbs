import assert from 'node:assert/strict';
import test from 'node:test';
import { createHttpEditorService } from '../../source/editor/http-service.ts';
import { createSampleContentPack } from './support/fake-editor-service.ts';

test('本機服務客戶端依規格送出四個端點請求並以繁體中文回報失敗', async () => {
  const calls: Array<{ url: string; method: string; body: string | null }> = [];
  const samplePack = createSampleContentPack();

  const fakeFetch: typeof fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input.toString();
    const method = init?.method ?? 'GET';
    const body = typeof init?.body === 'string' ? init.body : null;
    calls.push({ url, method, body });

    if (url === '/api/pack') {
      return new Response(JSON.stringify(samplePack), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    if (url === '/api/check') {
      return new Response(JSON.stringify({ newProblems: [], existingProblems: [] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    if (url === '/api/save') {
      return new Response(JSON.stringify({ isSaved: true, pack: samplePack }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    return new Response(JSON.stringify({ message: '伺服器忙碌中' }), {
      status: 503,
      headers: { 'Content-Type': 'application/json' },
    });
  }) as typeof fetch;

  const service = createHttpEditorService(fakeFetch);
  const pack = await service.readPack();
  assert.equal(pack.name, samplePack.name);

  await service.checkChanges([]);
  await service.saveChanges([]);
  await assert.rejects(() => service.simulateBattles([]), /伺服器忙碌中/);

  assert.deepEqual(
    calls.map((entry) => `${entry.method} ${entry.url}`),
    ['GET /api/pack', 'POST /api/check', 'POST /api/save', 'POST /api/simulate'],
  );
});
