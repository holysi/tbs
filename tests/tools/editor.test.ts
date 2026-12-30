import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { once } from 'node:events';
import { test, type TestContext } from 'node:test';
import type { EditableFile } from '../../source/contracts/editor.ts';
import { createEditor } from '../../tools/editor/service.ts';
import { startServer } from '../../tools/editor/server.ts';

function fixture(context: TestContext, replace = renameSync) {
  const root = mkdtempSync(join(tmpdir(), 'editor-'));
  context.after(() => rmSync(root, { recursive: true, force: true }));
  const folder = join(root, 'content', 'sample');
  cpSync('content/sengoku', folder, { recursive: true });
  const service = createEditor(root, 'sample', replace);
  const read = (file: string) => readFileSync(join(folder, file), 'utf8');
  async function change(file: EditableFile = 'battle-settings.json') {
    const original = (await service.readPack()).files.find(entry => entry.file === file)!;
    return { file, revision: original.revision, data: JSON.parse(read(file)) };
  }
  return { root, folder, service, read, change };
}

test('拒絕空白、未變更、重複、路徑、唯讀、無效及過期修改', async context => {
  const { folder, read, change, service } = fixture(context);
  const settings = await change();
  const original = read(settings.file);
  for (const changes of [[], [settings], [settings, settings], [{ ...settings, file: '../items.json' as EditableFile }],
    [{ ...settings, file: 'scenario.json' as EditableFile }], [{ ...settings, data: {} }]]) {
    assert.equal((await service.saveChanges(changes)).isSaved, false);
    assert.equal(read(settings.file), original);
  }
  settings.data.actionsPerUnit++;
  writeFileSync(join(folder, settings.file), original + ' ');
  const result = await service.saveChanges([settings]);
  assert.ok(!result.isSaved);
  assert.match(result.reason, /重新讀取/);
  assert.equal(read(settings.file), original + ' ');
  writeFileSync(join(folder, settings.file), '{');
  const broken = (await service.readPack()).files.find(entry => entry.file === settings.file)!;
  assert.equal(broken.isReadable, false);
  assert.equal(broken.data, null);
  assert.equal((await service.saveChanges([{ ...settings, revision: broken.revision }])).isSaved, false);
  assert.equal(read(settings.file), '{');
});

test('保留已有問題與無效項目，辨識重複問題和新缺圖', async context => {
  const { folder, service, change } = fixture(context);
  const characters = await change('characters.json');
  characters.data.push(characters.data[0]);
  writeFileSync(join(folder, characters.file), JSON.stringify(characters.data));
  writeFileSync(join(folder, 'sample.webp'), '');
  const duplicate = await change(characters.file);
  assert.deepEqual(duplicate.data, characters.data);
  duplicate.data.push(duplicate.data[0]);
  const check = await service.checkChanges([duplicate]);
  for (const problems of [check.newProblems, check.existingProblems]) {
    assert.equal(problems.filter(problem => problem.field === 'id').length, 1);
  }
  const missing = await change(characters.file);
  missing.data[0].portrait = 'missing.png';
  assert.ok((await service.checkChanges([missing])).newProblems.some(problem => problem.field === 'portrait'));
  const settings = await change();
  settings.data.actionsPerUnit++;
  const result = await service.saveChanges([settings]);
  assert.ok(result.isSaved && result.pack.imagePaths.includes('sample.webp'));
});

test('刪除六類被引用的資料時指出引用檔案', async context => {
  const { service, change } = fixture(context);
  for (const [file, reference] of [['characters.json', 'scenario.json'], ['items.json', 'discoveries.json'],
    ['personal-skills.json', 'characters.json'], ['duel-enemies.json', 'dungeons.json'],
    ['troop-types.json', 'characters.json'], ['factions.json', 'characters.json']] as const) {
    const deletion = await change(file);
    deletion.data.shift();
    const result = await service.saveChanges([deletion]);
    assert.ok(!result.isSaved && result.problems.some(problem => problem.file === reference), file);
  }
});

test('第二個檔案取代失敗會還原第一個', async context => {
  let calls = 0;
  const { service, change, read } = fixture(context, (from, to) => {
    if (++calls === 2) throw new Error('測試失敗');
    renameSync(from, to);
  });
  const settings = await change();
  const characters = await change('characters.json');
  const originals = [read(settings.file), read(characters.file)];
  settings.data.actionsPerUnit++;
  characters.data[0].name += '改';
  assert.equal((await service.saveChanges([settings, characters])).isSaved, false);
  assert.ok(calls >= 2);
  assert.deepEqual([read(settings.file), read(characters.file)], originals);
});

test('同時存檔只成功一次，格式正確且只保留最新二十份', async context => {
  const { service, root, change, read } = fixture(context);
  const backups = join(root, '.editor-backups');
  let previous = '';
  for (let index = 0; index < 21; index++) {
    const settings = await change();
    previous = read(settings.file);
    settings.data.damageScale += 0.001;
    const results = await Promise.all([service.saveChanges([settings]), service.saveChanges([settings])]);
    assert.deepEqual(results.map(result => result.isSaved), [true, false]);
    assert.equal(read(settings.file), JSON.stringify(settings.data, null, 2) + '\n');
  }
  const names = readdirSync(backups).sort();
  assert.equal(names.length, 20);
  assert.equal(readFileSync(join(backups, names.at(-1)!, 'battle-settings.json'), 'utf8'), previous);
});

test('拒絕符號連結與越界內容包', async context => {
  const { root, folder, service, change } = fixture(context);
  const settings = await change();
  settings.data.actionsPerUnit++;
  const path = join(folder, settings.file);
  renameSync(path, path + '.original');
  symlinkSync(process.platform === 'win32' ? folder : path + '.original', path, 'junction');
  assert.equal((await service.saveChanges([settings])).isSaved, false);
  symlinkSync(folder, join(root, 'content', 'linked'), 'junction');
  for (const name of ['linked', '../sample']) {
    await assert.rejects(async () => createEditor(root, name).readPack());
  }
  symlinkSync(folder, join(root, '.editor-backups'), 'junction');
  const characters = await change('characters.json');
  characters.data[0].name += '改';
  assert.equal((await service.saveChanges([characters])).isSaved, false);
});

test('模擬重播一致，套用修改會改變統計', async context => {
  const { service, change } = fixture(context);
  const settings = await change();
  settings.data.actionsPerUnit = 1;
  const result = await service.simulateBattles([settings]);
  assert.ok(result.isFinished);
  assert.equal(result.before.battleCount, 1000);
  assert.equal(result.before.matchups.length, 16);
  assert.ok(result.before.averageActionCount > result.after.averageActionCount);
  assert.deepEqual(await service.simulateBattles([settings]), result);
});

test('同時要求模擬時只執行一次，結束後可以再次模擬', async context => {
  const { service } = fixture(context);
  const [first, second] = await Promise.all([service.simulateBattles([]), service.simulateBattles([])]);
  assert.equal(first.isFinished, true);
  assert.ok(!second.isFinished);
  assert.match(second.reason, /正在執行合戰模擬/);
  assert.equal((await service.simulateBattles([])).isFinished, true);
});

test('本機服務拒絕不符的主機、來源、格式、大小和寫入路徑', async context => {
  const { root } = fixture(context);
  const server = startServer(root, 'sample', 0);
  context.after(() => { server.close(); });
  await once(server, 'listening');
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  assert.equal(address.address, '127.0.0.1');
  const origin = 'http://127.0.0.1:' + address.port;
  const headers = { origin, 'content-type': 'application/json' };
  const post = (extra = {}, body = '{"changes":[]}', path = '/api/check') =>
    fetch(origin + path, { method: 'POST', headers: { ...headers, ...extra }, body });
  const pack = await fetch(origin + '/api/pack');
  assert.equal(pack.status, 200);
  assert.equal(pack.headers.get('x-content-type-options'), 'nosniff');
  assert.ok(pack.headers.get('content-security-policy'));
  assert.equal(pack.headers.get('access-control-allow-origin'), null);
  assert.equal((await post()).status, 200);
  assert.equal((await post({ origin: 'http://localhost:' + address.port })).status, 403);
  assert.equal((await post({ origin: '' })).status, 403);
  assert.equal((await post({ 'content-type': 'text/plain' })).status, 415);
  assert.equal((await post({}, ' '.repeat(5242881))).status, 413);
  assert.equal((await post({}, '{')).status, 400);
  assert.equal((await post({}, '{}', '/content/sample/items.json')).status, 404);
  assert.equal((await fetch(origin + '/content/sample/items.json')).status, 200);
  assert.equal((await fetch(origin + '/package.json')).status, 404);
  const { request } = await import('node:http');
  const invalid = request(origin + '/api/pack', { headers: { host: 'example.org' } });
  invalid.end();
  const [response] = await once(invalid, 'response');
  assert.equal(response.statusCode, 403);
  response.resume();
});

test('命令列保留編隊、勝率、相剋與耗時格式', async () => {
  const { execFileSync } = await import('node:child_process');
  const output = execFileSync(process.execPath, ['tools/simulate-battles.ts'], { encoding: 'utf8' });
  const lines = output.trimEnd().split('\n');
  assert.match(lines.pop()!, /^模擬耗時 \d+\.\d{3} 秒$/);
  assert.equal(lines[0], '起始種子 20261228，每組對戰攻守各 50 場，共 59500 場');
  assert.equal(lines[1], '各編隊對其他編隊的平均勝率');
  assert.equal(lines[37], '含該兵種的編隊平均勝率');
  assert.equal(lines[42], '同兵種編隊對被剋制兵種的勝率，每組攻守各 500 場');
  assert.equal(lines.length, 47);
  for (const line of lines.slice(2).filter(line => line.includes('%'))) assert.match(line, / \d+\.\d{2}%$/);
});

test('模擬逾時時中止工作執行緒', async context => {
  const { read } = fixture(context);
  const { loadContent } = await import('../../source/content/load-content.ts');
  const { runSimulation } = await import('../../tools/editor/simulation.ts');
  const { content } = await loadContent(async file => read(file));
  assert.ok(content);
  const result = await runSimulation(content, content, 1);
  assert.ok(!result.isFinished && result.reason.includes('中止'));
});

test('已有錯誤導致略過冒險資料時仍能偵測技能刪除', async context => {
  const { folder, change, service } = fixture(context);
  writeFileSync(join(folder, 'scenario.json'), '{');
  const skills = await change('personal-skills.json');
  skills.data.shift();
  const result = await service.saveChanges([skills]);
  assert.ok(!result.isSaved && result.problems.some(problem => problem.field.endsWith('.personalSkillId')));
});

test('本機服務提供編輯器與建置檔案，存檔時只更新指定內容包', async context => {
  const { root, folder, change, read } = fixture(context);
  const { mkdirSync } = await import('node:fs');
  for (const name of ['public', 'build']) mkdirSync(join(root, name));
  writeFileSync(join(root, 'public', 'editor.html'), '編輯器');
  writeFileSync(join(root, 'build', 'sample.js'), '測試');
  symlinkSync(folder, join(root, 'build', 'linked'), 'junction');
  const server = startServer(root, 'sample', 0);
  context.after(() => { server.close(); });
  await once(server, 'listening');
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  const origin = 'http://127.0.0.1:' + address.port;
  assert.equal(await (await fetch(origin)).text(), '編輯器');
  assert.equal(await (await fetch(origin + '/build/sample.js')).text(), '測試');
  assert.equal((await fetch(origin + '/build/linked/items.json')).status, 404);
  const settings = await change();
  const characters = await change('characters.json');
  settings.data.actionsPerUnit++;
  characters.data[0].name += '改';
  const response = await fetch(origin + '/api/save', {
    method: 'POST', headers: { origin, 'content-type': 'application/json; charset=utf-8' },
    body: JSON.stringify({ changes: [settings, characters] }),
  });
  assert.ok((await response.json()).isSaved);
  assert.deepEqual(JSON.parse(read(settings.file)), settings.data);
  assert.deepEqual(JSON.parse(read(characters.file)), characters.data);
});

test('劇本損壞時仍拒絕無效道具並可儲存合法修改', async context => {
  const { folder, change, service } = fixture(context);
  writeFileSync(join(folder, 'scenario.json'), '{');
  const items = await change('items.json');
  items.data[0].goldPrice = -1;
  const result = await service.saveChanges([items]);
  assert.ok(!result.isSaved && result.problems.some(problem => problem.field === 'goldPrice'));
  items.data[0].goldPrice = 10;
  assert.ok((await service.saveChanges([items])).isSaved);
});

test('固定及流動人才均不可刪除', async context => {
  const { service, change, read } = fixture(context);
  const { talentPools } = JSON.parse(read('scenario.json'));
  for (const characterId of [talentPools.settled[0].characterIds[0], talentPools.roamingCharacterIds[0]]) {
    const deletion = await change('characters.json');
    deletion.data = deletion.data.filter((entry: { id: string }) => entry.id !== characterId);
    const result = await service.saveChanges([deletion]);
    assert.ok(!result.isSaved && result.problems.some(problem => problem.field.startsWith('talentPools.')));
  }
});
