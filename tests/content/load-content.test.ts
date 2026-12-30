import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { loadContent } from '../../source/content/load-content.ts';

function readText(path: string) {
  return readFile(`content/sengoku/${path}`, 'utf8');
}

function replace(file: string, text: string) {
  return loadContent(async path => path === file ? text : readText(path));
}

test('戰國內容包完整載入', async () => {
  const { content, problems } = await loadContent(readText);
  assert.deepEqual(problems, []);
  assert.equal(content?.troopTypes.length, 4);
  assert.equal(content?.characters.length, 100);
  assert.equal(content?.campaign?.scenario.provinces.length, 25);
  assert.equal(content?.campaign?.scenario.startingFactions.length, 7);
  const largest = content?.campaign?.scenario.startingFactions.find(entry => entry.factionId === 'takeda');
  assert.equal(largest?.provinceIds.length, 5);
  assert.equal(largest?.characterIds.length, 20);
  assert.equal(content?.campaign?.events.length, 74);
});

for (const file of ['content.json', 'battle-settings.json', 'characters.json', 'troop-types.json', 'factions.json']) {
  test(`${file} 讀取失敗、語法錯誤和結構錯誤都會回報`, async () => {
    const results = [
      await loadContent(path => path === file ? Promise.reject(new Error('找不到檔案')) : readText(path)),
      await replace(file, '{'),
      await replace(file, 'null'),
    ];
    for (const result of results) {
      assert.equal(result.content, null);
      assert.ok(result.problems.some(problem => problem.file === file && /[一-龥]/u.test(problem.message)));
    }
  });
}

test('勢力顏色只接受六碼十六進位色碼', async () => {
  for (const color of ['red', '#fff', '#12345g', 'url(https://example.com/a.png)', '#b8860b;']) {
    const factions = JSON.parse(await readText('factions.json'));
    factions[0].color = color;
    const { problems } = await replace('factions.json', JSON.stringify(factions));
    assert.ok(problems.some(problem => problem.file === 'factions.json' && problem.message.includes('色碼')), color);
  }
});

test('必要檔案逐欄檢查版本、範圍和亂數順序', async () => {
  for (const [file, changes] of [
    ['content.json', { formatVersion: 2, id: 'Bad', name: '' }],
    ['battle-settings.json', { actionsPerUnit: 0, columnsPerRow: 1.5, damageScale: -1, counterMultiplier: 999 }],
    ['battle-settings.json', { randomMaximum: 0.1 }],
    ['battle-settings.json', { criticalChance: 1.1 }],
    ['battle-settings.json', { missChance: 1.5 }],
  ] as const) {
    const original = JSON.parse(await readText(file));
    const result = await replace(file, JSON.stringify({ ...original, ...changes }));
    assert.equal(result.content, null);
    assert.deepEqual(result.problems.map(problem => problem.field).sort(), Object.keys(changes).sort());
  }
  const settings = await readText('battle-settings.json');
  const excessive = await replace('battle-settings.json',
    JSON.stringify({ ...JSON.parse(settings), missChance: 0.6, criticalChance: 0.6 }));
  assert.equal(excessive.content, null);
  assert.deepEqual(excessive.problems.map(problem => problem.field), ['criticalChance']);
  assert.equal((await replace('battle-settings.json', settings.replace('0.25', '1e999'))).content, null);
});

test('單筆武將多處錯誤仍保留其他武將', async () => {
  const characters = JSON.parse(await readText('characters.json'));
  const first = characters[0];
  first.abilities.attack = 10;
  first.abilities.speed = 0.5;
  first.strategy.construction = -1;
  first.leadership = 0;
  const { content, problems: allProblems } = await replace('characters.json', JSON.stringify(characters));
  const problems = allProblems.filter(problem => problem.file === 'characters.json');
  assert.deepEqual(content?.characters, characters.slice(1));
  assert.deepEqual(problems.map(problem => problem.field).sort(),
    ['abilities.attack', 'abilities.speed', 'leadership', 'strategy.construction']);
  assert.ok(problems.every(problem => problem.entry === first.id && problem.file === 'characters.json'));
});

test('缺少代號按順序定位，拒絕非法代號，重複只留第一筆', async () => {
  const [first] = JSON.parse(await readText('characters.json'));
  const entries = [null, { ...first, id: undefined }, { ...first, id: 'bad_id' }, first, { ...first, name: '重複' }];
  const result = await replace('characters.json', JSON.stringify(entries));
  assert.deepEqual(result.content?.characters, [first]);
  assert.deepEqual(result.problems.filter(problem => problem.file === 'characters.json').map(problem => problem.entry), ['第 1 筆', '第 2 筆', 'bad_id', first.id]);
});

test('立繪限相對路徑', async () => {
  const characters = JSON.parse(await readText('characters.json'));
  for (const path of ['../a', '/a', 'a:b', 'a\\b', '', 'a/../b']) {
    characters[0].portrait = path;
    const result = await replace('characters.json', JSON.stringify(characters));
    assert.equal(result.content?.characters.length, 99);
    assert.equal(result.problems[0]?.field, 'portrait');
  }
});

test('停用不合法兵種與其武將，保留失去相剋目標的兵種', async () => {
  const troops = JSON.parse(await readText('troop-types.json'));
  troops[0].trait.cooldown = -1;
  troops[0].baseWait = 1.5;
  troops[0].ignoredDefenseShare = 2;
  troops[1].trait.cooldown = 0;
  const { content, problems } = await replace('troop-types.json', JSON.stringify(troops));
  assert.equal(content?.troopTypes.length, 3);
  assert.equal(content?.troopTypes[0]?.strongAgainst, '');
  assert.equal(content?.characters.length, 67);
  for (const field of ['trait.cooldown', 'baseWait', 'ignoredDefenseShare', 'strongAgainst', 'troopTypeId']) {
    assert.ok(problems.some(problem => problem.field === field));
  }
});

test('武將引用不存在的勢力時略過該筆', async () => {
  const characters = JSON.parse(await readText('characters.json'));
  characters[0].factionId = 'missing';
  const result = await replace('characters.json', JSON.stringify(characters));
  assert.equal(result.content?.characters.length, 99);
  assert.equal(result.problems[0]?.field, 'factionId');
});

test('沒有兵種或武將時無法載入', async () => {
  for (const file of ['troop-types.json', 'characters.json']) {
    const result = await replace(file, '[]');
    assert.equal(result.content, null);
    assert.ok(result.problems.some(problem => problem.file === file));
  }
});

test('未知欄位和特殊鍵只回報，不帶入結果或改變原型', async () => {
  const original = await readText('characters.json');
  const changed = original.replace('{', '{"__proto__":{"polluted":true},"constructor":1,"extra":1,')
    .replace('"attack":', '"prototype":2,"attack":');
  const result = await replace('characters.json', changed);
  assert.deepEqual(result.content?.characters, JSON.parse(original));
  assert.equal(result.problems.length, 4);
  assert.equal('polluted' in {}, false);
});

test('亂數範圍錯誤仍回報其他檔案的問題', async () => {
  const result = await loadContent(async path => {
    if (path === 'characters.json') return '[]';
    const text = await readText(path);
    return path === 'battle-settings.json' ? text.replace('1.1', '0.1') : text;
  });
  assert.equal(result.content, null);
  assert.deepEqual(result.problems.map(problem => problem.file), ['battle-settings.json', 'characters.json']);
});

test('兵種可以沒有相剋對象', async () => {
  const troops = JSON.parse(await readText('troop-types.json'));
  troops[0].strongAgainst = '';
  const { content, problems } = await replace('troop-types.json', JSON.stringify(troops));
  assert.deepEqual(problems, []);
  assert.equal(content?.troopTypes.length, 4);
});

test('必要戰略檔損壞仍能練習合戰，事件檔損壞只停用事件', async () => {
  for (const file of ['scenario.json', 'strategy-settings.json', 'story-events.json']) {
    for (const result of [
      await replace(file, '{'), await replace(file, 'null'),
      await loadContent(path => path === file ? Promise.reject(new Error('缺檔')) : readText(path)),
    ]) {
      assert.equal(result.content?.characters.length, 100);
      assert.equal(result.content?.troopTypes.length, 4);
      if (file === 'story-events.json') assert.deepEqual(result.content?.campaign?.events, []);
      else assert.equal(result.content?.campaign, null);
      assert.ok(result.problems.some(problem => problem.file === file));
    }
  }
});

test('逐欄驗證戰略數值', async () => {
  const file = 'strategy-settings.json';
  const settings = JSON.parse(await readText(file));
  const inconsistent = await replace(file, JSON.stringify({ ...settings, maximumActionPoints: settings.baseActionPoints - 1 }));
  assert.equal(inconsistent.problems[0]?.field, 'maximumActionPoints');
  const positive = ['baseActionPoints', 'powerPerActionPoint', 'maximumActionPoints', 'scoutingTurns', 'baseTroopLimit', 'finalTurn', 'goldPerPower', 'costAbilityDivisor', 'costTroopDivisor',
    'replenishTroopsPerPurchase', 'constructionAbilityDivisor', 'experiencePerLevel', 'maximumLevel', 'enemyFirstAttackTurn', 'enemyAttackIntervalTurns', 'baseOfficerSeats', 'maximumOfficerSeats',
    'capitalOfficerSeats', 'maximumSiegeTeams', 'siegesPerTurn', 'provincesPerExtraSiege', 'enemyMaximumOfficers'];
  for (const field of Object.keys(settings)) {
    const invalid = ['captureChance', 'recruitTroopShare', 'incomeLossPerExcessCost', 'minimumIncomeShare',
      'talentBaseChance', 'talentChancePerNegotiation', 'roamingMoveChance', 'enemyMarchTroopShare',
      'startingReserveShare', 'excessReserveLossShare', 'fleeingReserveShare', 'cityDefenseShare', 'garrisonDefenseShare'].includes(field) ? [-1, 1.1] :
      field === 'garrisonTroopTypeId' ? ['missing', 3] :
      field === 'enemyAttackStrengthShare' ? [0] : ['enemyTroopBonusShare', 'enemyGoldReserveShare', 'enemyPowerTargetShare', 'reserveGrowthPerPower',
        'enemyWithdrawStrengthShare'].includes(field) ? [-0.1, '1'] : [positive.includes(field) ? 0 : -1, 0.5];
    for (const value of invalid) {
      const result = await replace(file, JSON.stringify({ ...settings, [field]: value }));
      assert.equal(result.content?.campaign, null);
      assert.equal(result.problems[0]?.field, field);
    }
  }
});

test('情境檢查地圖路徑、座標、鄰接、連通、歸屬和唯一性', async () => {
  const original = await readText('scenario.json');
  const changes: ((scenario: ReturnType<typeof JSON.parse>) => void)[] = [
    value => value.mapImage = '../map',
    value => value.battleBackground = '../battle',
    value => value.provinces[0].mapPosition.horizontal = -1,
    value => value.provinces[0].mapPosition.vertical = 101,
    value => value.provinces.push(value.provinces[0]),
    value => value.provinces.length = 1,
    value => value.provinces[0].neighborIds.push('missing'),
    value => value.provinces[0].neighborIds.push('owari'),
    value => value.provinces[0].neighborIds.pop(),
    value => { value.provinces[4].neighborIds = []; value.provinces[2].neighborIds.pop(); },
    value => value.startingFactions[0].provinceIds.pop(),
    value => value.startingFactions[0].provinceIds.push('mino'),
    value => value.startingFactions[0].provinceIds.push('missing'),
    value => value.startingFactions[0].factionId = 'missing',
    value => value.startingFactions[1].factionId = 'oda',
    value => value.playerFactionId = 'missing',
    value => value.startingFactions[1].characterIds.push('oda-nobunaga'),
  ];
  for (const change of changes) {
    const scenario = JSON.parse(original);
    change(scenario);
    const result = await replace('scenario.json', JSON.stringify(scenario));
    assert.equal(result.content?.campaign, null, String(change));
    assert.ok(result.problems.some(problem => problem.file === 'scenario.json'));
  }
});

test('只略過無效的起始武將引用與無名武將', async () => {
  const scenario = JSON.parse(await readText('scenario.json'));
  const originalIds = [...scenario.startingFactions[0].characterIds];
  scenario.startingFactions[0].characterIds.push('missing');
  scenario.anonymousOfficers = JSON.parse(await readFile('tests/samples/content/scenario.json', 'utf8')).anonymousOfficers;
  const first = scenario.anonymousOfficers[0];
  const validOfficers = scenario.anonymousOfficers.length;
  scenario.anonymousOfficers.push(first, { ...first, id: 'oda-nobunaga' }, { ...first, id: 'one', factionId: 'missing' },
    { ...first, id: 'two', troopTypeId: 'missing' }, null);
  const result = await replace('scenario.json', JSON.stringify(scenario));
  assert.equal(result.content?.campaign?.scenario.anonymousOfficers.length, validOfficers);
  assert.deepEqual(result.content?.campaign?.scenario.startingFactions[0]?.characterIds, originalIds);
  assert.equal(result.problems.length, 6);
});

test('旁白與向後引用有效，錯誤事件和依賴它的事件停用', async () => {
  const line = { characterId: '', speakerName: '旁白', text: '開場' };
  const events = [
    { id: 'first', conditions: [{ kind: 'event-finished', eventId: 'second' }] },
    { id: 'second', results: [{ kind: 'show-dialogue', background: '', lines: [line] }] },
    { id: 'third', conditions: [{ kind: 'event-finished', eventId: 'fourth' }] },
    { id: 'fourth', conditions: [{ kind: 'event-finished', eventId: 'missing' }] },
    { id: 'fifth', conditions: [{ kind: 'province-owned', provinceId: 'missing' }] },
    { id: 'sixth', conditions: [{ kind: 'character-in-service', characterId: 'missing' }] },
    { id: 'seventh', results: [{ kind: 'character-joins', characterId: 'missing' }] },
    { id: 'eighth', results: [{ kind: 'show-dialogue', background: '', lines: [{ ...line, characterId: 'missing' }] }] },
    { id: 'ninth', results: [{ kind: 'unknown' }] },
  ].map(event => ({ name: '事件', conditions: [], results: [], ...event }));
  const result = await replace('story-events.json', JSON.stringify(events));
  assert.deepEqual(result.content?.campaign?.events, events.slice(0, 2));
  assert.equal(result.problems.length, 7);
});

test('冒險主檔損壞保留劇情，附屬檔錯誤只停用相關資料', async () => {
  for (const file of ['items.json', 'adventure-settings.json', 'personal-skills.json']) {
    const { content } = await replace(file, '{');
    assert.equal(content?.adventure, null);
    assert.equal(content?.campaign?.events.length, 74);
    assert.ok(content.campaign.events.every(event => event.results.every(result =>
      !['unlock-picture', 'gain-item', 'learn-skill'].includes(result.kind))));
  }
  for (const file of ['duel-enemies.json', 'pictures.json', 'discoveries.json', 'dungeons.json']) {
    const result = await replace(file, '{');
    assert.equal(result.content?.adventure?.items.length, 15);
    assert.ok(result.problems.some(problem => problem.file === file));
  }
});

test('技能、兵種、戰利品與發現引用逐筆隔離', async () => {
  const loaded = await loadContent(async path => {
    const data = JSON.parse(await readText(path));
    if (path === 'characters.json') data[0].personalSkills[0].personalSkillId = 'missing';
    if (path === 'duel-enemies.json') data[0].personalSkillId = 'missing';
    if (path === 'items.json') {
      data.at(-1).effect.troopTypeId = 'missing';
      data[1].goldPrice = 0;
    }
    if (path === 'discoveries.json') data.push(data.at(-1));
    return JSON.stringify(data);
  });
  assert.equal(loaded.content?.characters.length, 100);
  assert.equal(loaded.content?.adventure?.items.length, 13);
  for (const file of ['characters', 'duel-enemies', 'items', 'dungeons', 'discoveries']) {
    assert.ok(loaded.problems.some(problem => problem.file === file + '.json'));
  }
});

test('迷宮層數、房間數、機率、引用與數量均須合法', async () => {
  const original = await readText('dungeons.json');
  for (const change of [
    { provinceId: 'missing' }, { floors: [] }, { floors: [{ rooms: [] }] },
    { floors: [{ rooms: Array(4).fill({ kind: 'rest', name: '休息', healShare: 0.3 }) }] },
    ...[{ chance: 2 }, { count: 0 }, { itemId: 'missing' }].map(fields => ({
      floors: [{ rooms: [{ kind: 'treasure', name: '寶物', loot: [{ itemId: 'banquet', chance: 1, count: 1, ...fields }] }] }],
    })),
  ]) {
    const [first, second] = JSON.parse(original);
    const loaded = await replace('dungeons.json', JSON.stringify([{ ...first, ...change }, second]));
    assert.deepEqual(loaded.content?.adventure?.dungeons, [second]);
    assert.ok(loaded.problems.some(problem => problem.file === 'discoveries.json'));
  }
});

test('不合法的劇情獎勵與選項依賴只停用相關事件', async () => {
  const events = [
    { kind: 'gain-item', itemId: 'missing', count: 1 },
    { kind: 'unlock-picture', pictureId: 'missing' },
    { kind: 'learn-skill', characterId: 'oda-nobunaga', personalSkillId: 'missing' },
    { kind: 'raise-ability', characterId: 'missing', ability: 'attack', amount: 1 },
    { kind: 'offer-choice', prompt: '選擇', choices: [{ id: 'one', text: '一', lines: [] }] },
  ].map((result, index) => ({ id: 'event-' + index, name: '事件', conditions: [], results: [result] }));
  const branch = { id: 'branch', name: '分支', conditions: [
    { kind: 'choice-made', eventId: 'event-4', choiceId: 'missing' }], results: [] };
  const result = await replace('story-events.json', JSON.stringify([...events, branch]));
  assert.deepEqual(result.content?.campaign?.events, events.slice(-1));
  assert.equal(result.problems.length, 5);
});

test('人才庫必填，無效及重複引用逐筆略過', async () => {
  const scenario = JSON.parse(await readText('scenario.json'));
  const pools = scenario.talentPools;
  const original = structuredClone(pools);
  pools.settled.push(pools.settled[0], { provinceId: 'missing', characterIds: [] });
  pools.roamingCharacterIds.push('missing', pools.settled[0].characterIds[0], 'oda-nobunaga');
  const result = await replace('scenario.json', JSON.stringify(scenario));
  assert.deepEqual(result.content?.campaign?.scenario.talentPools, original);
  assert.equal(result.problems.length, 5);
  for (const talentPools of [undefined, { settled: [] }, { roamingCharacterIds: [] }]) {
    const loaded = await replace('scenario.json', JSON.stringify({ ...scenario, talentPools }));
    assert.ok(!loaded.content?.campaign);
  }
});

test('略過重複、錯誤門檻和第四個技能，保留武將與空清單', async () => {
  const characters = JSON.parse(await readText('characters.json'));
  const [first, second] = characters[0].personalSkills;
  characters[0].personalSkills = [first, first, { ...second, familiarity: -1 }, second];
  characters[1].personalSkills = [];
  const { content, problems } = await replace('characters.json', JSON.stringify(characters));
  assert.deepEqual(content?.characters[0]?.personalSkills, [first]);
  assert.deepEqual(content?.characters[1]?.personalSkills, []);
  assert.equal(problems.length, 3);
});

test('迷宮成長設定拒絕負值、小數經驗與超出範圍的撤退比例', async () => {
  const file = 'adventure-settings.json';
  const settings = JSON.parse(await readText(file));
  for (const field of ['dungeonStrengthPerExperience', 'dungeonFamiliarity', 'delegationRetreatHealthShare']) {
    for (const value of [-1, field === 'delegationRetreatHealthShare' ? 1.1 : 0.5]) {
      const result = await replace(file, JSON.stringify({ ...settings, [field]: value }));
      assert.ok(result.problems.some(problem => problem.field === field));
    }
  }
});

test('統御接受兩端整數並拒絕小數與超出範圍的值', async () => {
  const characters = JSON.parse(await readText('characters.json'));
  for (const leadership of [0, 1, 1.5, 10, 11]) {
    characters[0].leadership = leadership;
    const result = await replace('characters.json', JSON.stringify(characters));
    assert.equal(result.problems.some(problem => problem.field === 'leadership'), ![1, 10].includes(leadership));
  }
});

test('熟悉度階段門檻必須依序遞增且不超過上限', async () => {
  const file = 'adventure-settings.json';
  const settings = JSON.parse(await readText(file));
  for (const change of [{ acquaintanceFamiliarity: 60 }, { trustFamiliarity: 100 }, { bondFamiliarity: 101 }]) {
    const { problems } = await replace(file, JSON.stringify({ ...settings, ...change }));
    assert.ok(problems.some(problem => problem.file === file && problem.field === 'bondFamiliarity'));
  }
});
