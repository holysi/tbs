import assert from 'node:assert/strict';
import test from 'node:test';
import { content, end, engine, officerId, start } from './support.ts';

const search = { kind: 'search-talent', officerId, provinceId: 'owari' } as const;

test('在野人才依種子分布，移動只到相鄰領國', () => {
  const state = start();
  assert.deepEqual(state, start());
  const data = structuredClone(content);
  for (const chance of [0, 1]) {
    data.campaign!.settings.roamingMoveChance = chance;
    const next = engine.applyCommand(state, end, data).state;
    for (const entry of state.officers.filter(entry => entry.status === 'free')) {
      assert.equal(entry.factionId + entry.originalFactionId, '');
      const location = next.officers.find(value => value.officerId === entry.officerId)!.locationProvinceId;
      const province = data.campaign!.scenario.provinces.find(value => value.id === entry.locationProvinceId)!;
      if (entry.isRoaming && chance) assert.ok(province.neighborIds.includes(location));
      else assert.equal(location, province.id);
    }
  }
});

test('固定優先，失敗才判定流動，尋才消耗行動且不花錢', () => {
  const state = start();
  state.randomState = 1;
  for (const entry of state.officers) if (entry.isRoaming) entry.locationProvinceId = 'owari';
  assert.deepEqual(engine.countTalents(state, 'owari'), { settled: 1, roaming: 2 });
  const data = structuredClone(content);
  const settings = data.campaign!.settings;
  assert.equal(engine.calculateTalentChance(state.officers[0]!, data), 0.65);
  settings.talentChancePerNegotiation = 0;
  for (const chance of [1, 0.5, 0]) {
    settings.talentBaseChance = chance;
    const result = engine.applyCommand(state, search, data);
    assert.equal(result.state.officers[0]!.experience, settings.civilExperience);
    assert.deepEqual(result, engine.applyCommand(state, search, data));
    assert.equal(result.state.actionPoints, state.actionPoints - 1);
    assert.equal(result.state.factions[0]!.gold, state.factions[0]!.gold);
    assert.throws(() => engine.applyCommand(result.state, search, data));
    const event = result.events[0]!;
    if (!chance) assert.equal(event.kind, 'talent-not-recruited');
    else {
      assert.ok(event.kind === 'talent-recruited');
      assert.equal(event.isRoaming, chance !== 1);
      const entry = result.state.officers.find(value => value.officerId === event.officerId)!;
      assert.deepEqual([entry.status, entry.factionId, entry.isRoaming, entry.locationProvinceId, entry.hasActed],
        ['serving', 'oda', false, '', true]);
      assert.equal(entry.troops, Math.floor(entry.troopLimit * settings.recruitTroopShare));
      assert.ok(!result.events.some(value => value.kind === 'officer-joined'));
    }
  }
  assert.throws(() => engine.applyCommand(state, { ...search, provinceId: 'mino' }, data));
  assert.throws(() => engine.applyCommand({ ...state, actionPoints: 0 }, search, data));
  state.officers = state.officers.filter(entry => entry.status !== 'free');
  assert.throws(() => engine.applyCommand(state, search, data), /這裡目前沒有在野人才。/);
});

test('超額收入保留下限，敵我規則相同', () => {
  const state = start();
  for (const faction of state.factions) faction.power = 5;
  const summary = engine.summarizeFaction(state, 'oda', content);
  assert.deepEqual([summary.excessCost, summary.incomeShare, summary.expectedIncome], [18, 0.3, 15]);
  assert.equal(engine.summarizeFaction(state, 'azai', content).expectedIncome, 15);
});

test('超額仍能尋才，成功後劇情可讓另一名流動人才加入', () => {
  const state = start();
  state.factions[0]!.power = 1;
  const data = structuredClone(content);
  data.campaign!.settings.talentBaseChance = 1;
  assert.equal(engine.calculateTalentChance(state.officers[0]!, data), 1);
  data.campaign!.events = [{
    id: 'arrival', name: '來訪',
    conditions: [{ kind: 'character-in-service', characterId: 'settled-talent' }],
    results: [{ kind: 'character-joins', characterId: 'roaming-talent' }],
  }];
  const result = engine.applyCommand(state, search, data);
  assert.deepEqual(result.events.map(event => event.kind), ['talent-recruited', 'story-started', 'officer-joined', 'experience-gained']);
  const visitor = result.state.officers.find(entry => entry.officerId === 'roaming-talent')!;
  assert.deepEqual([visitor.status, visitor.locationProvinceId, visitor.isRoaming], ['serving', '', false]);
});

test('超額十二點時收入不因浮點誤差少一金', () => {
  const state = start();
  state.factions[0]!.power = 11;
  const summary = engine.summarizeFaction(state, 'oda', content);
  assert.deepEqual([summary.excessCost, summary.incomeShare, summary.expectedIncome], [12, 0.4, 44]);
});

test('疲勞武將仍計入防守戰力，休息中的武將排除，零兵力的武將標示需要補兵', () => {
  const state = start();
  const strength = engine.summarizeFaction(state, 'oda', content).strength;
  for (const entry of state.officers) if (entry.factionId === 'oda') entry.hasActed = true;
  assert.equal(engine.summarizeFaction(state, 'oda', content).strength, strength);
  state.officers[0]!.troops = 0;
  state.officers[1]!.availableFromTurn = 2;
  assert.deepEqual(engine.listDefenderChoices(state, 'oda').map(entry => entry.needsTroops), [false, true]);
  assert.ok(engine.summarizeFaction(state, 'oda', content).strength < strength);
});
