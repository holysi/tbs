import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import type { BattleCommand, BattleSetup, BattleState, BattleUnitSetup } from '../../../source/contracts/battle.ts';
import type { GameContent } from '../../../source/contracts/content.ts';
import { battleEngine } from '../../../source/rules/battle/battle-engine.ts';
import { nextRandom } from '../../../source/rules/shared/random.ts';

function read(name: string) {
  return JSON.parse(readFileSync('tests/samples/content/' + name + '.json', 'utf8'));
}

const content: GameContent = {
  ...read('content'), battleSettings: read('battle-settings'), troopTypes: read('troop-types'),
  factions: read('factions'), characters: read('characters'),
};
const types = content.troopTypes.map(type => type.id);

function team(prefix: string, names: string[]): BattleUnitSetup[] {
  return names.map((troopTypeId, index) => ({
    unitId: prefix + index, characterId: prefix + index, name: prefix + index, troopTypeId,
    troops: 1000, abilities: { attack: 5, defense: 5, speed: 5, intellect: 5 },
    position: { row: index < 3 ? 'front' : 'back', column: index % 3 },
  }));
}

function setup(attacker = types, defender = types): BattleSetup {
  return { seed: 1, attacker: team('攻', attacker), defender: team('守', defender) };
}

function battle(attacker: string[], defender: string[]) {
  return battleEngine.createBattle(setup(attacker, defender), content);
}

function act(state: BattleState, kind: 'attack' | 'trait', targetUnitId: string) {
  return battleEngine.applyCommand(state, { kind, targetUnitId }, content);
}

function wait(state: BattleState) {
  return battleEngine.applyCommand(state, { kind: 'wait' }, content);
}

function commands(state: BattleState) {
  return battleEngine.listCommands(state, content);
}

function estimate(source: string, target: string, kind: 'attack' | 'trait' = 'attack') {
  const state = battle([source], [target]);
  state.activeUnitId = '攻0';
  return battleEngine.estimateDamage(state, { kind, targetUnitId: '守0' }, content);
}

test('傷害範圍、四組相剋及逆向', () => {
  assert.deepEqual(estimate('gunner', 'cavalry'), { minimum: 154, maximum: 189, hasAdvantage: true });
  assert.deepEqual(estimate('gunner', 'ashigaru'), { minimum: 129, maximum: 157, hasAdvantage: false });
  assert.deepEqual(estimate('onmyoji', 'gunner'), { minimum: 135, maximum: 165, hasAdvantage: true });
  assert.deepEqual(estimate('cavalry', 'ashigaru', 'trait'), { minimum: 127, maximum: 156, hasAdvantage: true });
  assert.deepEqual(estimate('gunner', 'cavalry', 'trait'), { minimum: 231, maximum: 283, hasAdvantage: true });
  for (const type of content.troopTypes) {
    assert.equal(estimate(type.id, type.strongAgainst)?.hasAdvantage, true);
    assert.equal(estimate(type.strongAgainst, type.id)?.hasAdvantage, false);
  }
});

test('每種特性生效，冷卻只計自身後續行動', () => {
  for (const type of content.troopTypes) {
    let state = battle([type.id, 'gunner', 'gunner'], ['gunner']);
    state.activeUnitId = '攻0';
    const support = type.trait.kind.endsWith('ally');
    const command = commands(state).find(command => command.kind === 'trait')!;
    const estimate = battleEngine.estimateDamage(state, command, content);
    const step = battleEngine.applyCommand(state, command, content);
    if (support) {
      assert.equal(estimate, null);
      assert.equal(step.events[0]?.kind, type.id === 'ashigaru' ? 'guard-prepared' : 'shield-prepared');
    } else {
      const loss = 1000 - step.state.units[3]!.troops;
      assert.ok(estimate && loss >= estimate.minimum && loss <= estimate.maximum);
    }
    state = step.state;
    for (let remaining = type.trait.cooldown; remaining >= 0; remaining--) {
      while (state.activeUnitId !== '攻0') {
        assert.equal(state.units[0]!.cooldownLeft, remaining);
        assert.ok(state.activeUnitId);
        state = wait(state).state;
      }
      assert.equal(state.units[0]!.cooldownLeft, remaining);
      assert.equal(commands(state).some(command => command.kind === 'trait'), remaining === 0);
      state = wait(state).state;
    }
  }
});

test('同時防守先行、布陣順序、待機和同比例結算', () => {
  let state = battle(['ashigaru'], ['ashigaru', 'ashigaru']);
  assert.deepEqual(battleEngine.previewTurnOrder(state, content, 4), ['守0', '守1', '攻0', '守0']);
  assert.equal(state.units[1]!.nextActionAt, 80);
  const step = wait(state);
  assert.deepEqual(step.events, [{ kind: 'waited', sourceUnitId: '守0' }]);
  assert.equal(step.state.units[1]!.nextActionAt, 160);
  while (!state.outcome) state = wait(state).state;
  assert.deepEqual(state.outcome, { winner: 'defender', reason: 'remaining-troops' });
  assert.deepEqual(commands(state), []);
  assert.deepEqual(battleEngine.previewTurnOrder(state, content, 8), []);
  assert.throws(() => wait(state), /[一-龥]/);
});

test('同一排的前衛倒下後，近戰能攻擊該排後衛，其他排仍受掩護', () => {
  const state = battle(['cavalry'], ['ashigaru', 'ashigaru', 'gunner', 'gunner']);
  const defenders = state.units.filter(unit => unit.side === 'defender');
  defenders[2]!.position = { row: 'back', column: 0 };
  defenders[3]!.position = { row: 'back', column: 1 };
  state.activeUnitId = '攻0';
  const targets = () => commands(state).flatMap(command => command.kind === 'attack' ? [command.targetUnitId] : []);
  assert.deepEqual(targets(), ['守0', '守1']);
  defenders[1]!.troops = 0;
  assert.deepEqual(targets(), ['守0', '守3']);
  defenders[2]!.position.column = 2;
  assert.deepEqual(targets(), ['守0', '守2', '守3']);
});

test('前衛倒下後立即開放同排後衛，擊潰不反擊', () => {
  const state = battle(['cavalry', 'cavalry'], ['ashigaru', 'gunner']);
  state.units[3]!.position = { row: 'back', column: 0 };
  state.units[2]!.troops = 1;
  assert.throws(() => act(state, 'attack', '守1'), /[一-龥]/);
  assert.ok(act(state, 'trait', '守1'));
  const step = act(state, 'attack', '守0');
  assert.deepEqual(step.events.map(event => event.kind), ['damage', 'routed']);
  assert.ok(act(step.state, 'attack', '守1'));
});

test('護衛先於承受者式神，原目標保有式神，護衛者倒下時解除', () => {
  const state = battle(['cavalry'], ['ashigaru', 'gunner']);
  state.activeUnitId = '守0';
  const guarded = act(state, 'trait', '守1').state;
  guarded.units[1]!.isShielded = true;
  guarded.units[2]!.isShielded = true;
  const blocked = act(guarded, 'attack', '守1');
  assert.deepEqual(blocked.events.map(event => event.kind), ['guard-triggered', 'shield-triggered']);
  assert.equal(blocked.state.randomState, guarded.randomState);
  assert.equal(blocked.state.units[1]!.isShielded, false);
  assert.equal(blocked.state.units[2]!.isShielded, true);
  assert.equal(blocked.state.units[2]!.guardedByUnitId, null);
  guarded.units[1]!.isShielded = false;
  const hit = act(guarded, 'attack', '守1').events[1]!;
  assert.ok(hit.kind === 'damage' && hit.hasAdvantage && hit.targetUnitId === '守0');
  guarded.units[1]!.troops = 1;
  assert.equal(act(guarded, 'attack', '守0').state.units[2]!.guardedByUnitId, null);
});

test('反擊使用受擊後兵力，略過護衛與式神，受兵種限制', () => {
  const state = battle(['cavalry', 'gunner'], ['ashigaru']);
  state.units[0]!.isShielded = true;
  state.units[0]!.guardedByUnitId = '攻1';
  const fixed = structuredClone(content);
  fixed.battleSettings.randomMinimum = fixed.battleSettings.randomMaximum = 1;
  const step = battleEngine.applyCommand(state, { kind: 'attack', targetUnitId: '守0' }, fixed);
  assert.equal(step.state.units[2]!.troops, 882);
  assert.equal(step.state.units[0]!.troops, 962);
  assert.equal(step.events.length, 2);
  for (const source of types) {
    const duel = battle([source], ['gunner']);
    duel.activeUnitId = '攻0';
    assert.equal(act(duel, 'attack', '守0').events.length, 1);
    duel.activeUnitId = '守0';
    assert.equal(act(duel, 'attack', '攻0').events.length, 1);
  }
});

test('拒絕不合法布陣', () => {
  const invalid: ((input: BattleSetup) => void)[] = [
    input => input.attacker = [],
    input => input.defender = team('守', [...types, 'gunner']),
    input => input.attacker[0]!.position.column = 1,
    input => input.attacker[0]!.position.column = 3,
    input => input.attacker[0]!.position.column = -1,
    input => input.attacker[0]!.unitId = '守0',
    input => input.attacker[0]!.troopTypeId = '未知',
    input => input.attacker[0]!.troops = 0,
    input => input.attacker[0]!.troops = 1.5,
    input => input.attacker[0]!.abilities.speed = 10,
    input => input.attacker[0]!.abilities.intellect = -1,
    input => input.attacker[0]!.abilities.attack = 1.5,
  ];
  for (const change of invalid) {
    const input = setup();
    change(input);
    assert.throws(() => battleEngine.createBattle(input, content), /[一-龥]/);
  }
});

test('撤退不消耗行動，防守方不可撤退，拒絕非法目標', () => {
  const state = battle(['ashigaru'], ['ashigaru']);
  const retreat: BattleCommand = { kind: 'retreat' };
  assert.throws(() => battleEngine.applyCommand(state, retreat, content), /[一-龥]/);
  assert.throws(() => act(state, 'trait', '守0'), /[一-龥]/);
  const attacker = wait(state).state;
  const step = battleEngine.applyCommand(attacker, retreat, content);
  assert.deepEqual(step.state.units, attacker.units);
  assert.deepEqual(step.events, [{ kind: 'battle-ended', outcome: { winner: 'defender', reason: 'retreat' } }]);
});

function choose(state: BattleState) {
  return battleEngine.chooseCommand(state, content);
}

test('自動選擇能擊潰敵軍時優先攻擊兵力較多的目標', () => {
  const state = battle(['ashigaru', 'gunner', 'cavalry'], ['gunner', 'gunner']);
  state.activeUnitId = '攻0';
  state.units[3]!.troops = 120;
  state.units[4]!.troops = 125;
  assert.deepEqual(choose(state), { kind: 'attack', targetUnitId: '守1' });
});

test('自動選擇避開有式神的目標', () => {
  const state = battle(['gunner'], ['ashigaru', 'ashigaru']);
  state.activeUnitId = '攻0';
  state.units[1]!.isShielded = true;
  assert.deepEqual(choose(state), { kind: 'trait', targetUnitId: '守1' });
});

test('自動選擇只在能擋下的傷害較多時使用式神', () => {
  const state = battle(['onmyoji', 'cavalry'], ['gunner']);
  state.activeUnitId = '攻0';
  assert.deepEqual(choose(state), { kind: 'trait', targetUnitId: '攻1' });
  state.units[2]!.troops = 300;
  assert.deepEqual(choose(state), { kind: 'attack', targetUnitId: '守0' });
});

test('敵方沒有剩餘行動時自動選擇不使用式神', () => {
  const state = battle(['onmyoji', 'cavalry'], ['gunner']);
  state.activeUnitId = '攻0';
  state.units[2]!.actionsLeft = 0;
  assert.deepEqual(choose(state), { kind: 'attack', targetUnitId: '守0' });
});

test('相同種子重播與中途存讀相同，查詢和行動不改動輸入', () => {
  function replay(save: boolean) {
    let state = battle(types, types);
    const history = [];
    while (!state.outcome) {
      const original = structuredClone(state);
      const command = battleEngine.chooseCommand(state, content);
      battleEngine.previewTurnOrder(state, content, 8);
      const step = battleEngine.applyCommand(state, command, content);
      assert.deepEqual(state, original);
      history.push(step);
      state = save ? JSON.parse(JSON.stringify(step.state)) : step.state;
    }
    return history;
  }
  assert.deepEqual(replay(false), replay(false));
  assert.deepEqual(replay(false), replay(true));
});

test('一千場隨機合戰在行動上限內結束且兵力非負', () => {
  let seed = 0;
  function pick<Value>(values: Value[]) {
    const random = nextRandom(seed);
    seed = random.nextState;
    return values[Math.floor(random.value * values.length)]!;
  }
  function army() {
    return Array.from({ length: pick([1, 2, 3, 4]) }, () => pick(types));
  }
  for (let index = 0; index < 1000; index++) {
    const input = setup(army(), army());
    input.seed = seed;
    let state = battleEngine.createBattle(input, content);
    let remaining = state.units.length * content.battleSettings.actionsPerUnit;
    while (!state.outcome) {
      assert.ok(remaining-- > 0);
      const command = pick(commands(state).filter(command => command.kind !== 'retreat'));
      const step = battleEngine.applyCommand(state, command, content);
      state = step.state;
      assert.ok(state.units.every(unit => unit.troops >= 0));
      if (state.outcome) assert.equal(step.events.at(-1)?.kind, 'battle-ended');
    }
  }
});

test('預估忽略護衛與式神，傷害封頂，最後一隊潰敗立即結束', () => {
  const state = battle(['cavalry'], ['ashigaru']);
  state.units[1]!.troops = 1;
  state.units[1]!.isShielded = true;
  const command: BattleCommand = { kind: 'attack', targetUnitId: '守0' };
  assert.deepEqual(battleEngine.estimateDamage(state, command, content),
    { minimum: 1, maximum: 1, hasAdvantage: true });
  state.units[1]!.isShielded = false;
  const step = battleEngine.applyCommand(state, command, content);
  assert.deepEqual(step.events.map(event => event.kind), ['damage', 'routed', 'battle-ended']);
  assert.deepEqual(step.state.outcome, { winner: 'attacker', reason: 'all-routed' });
  assert.equal(step.state.activeUnitId, null);
});

test('待機最少為一，剩餘兵力以比例判定', () => {
  const modified = structuredClone(content);
  modified.battleSettings.waitReductionPerSpeed = 100;
  modified.battleSettings.actionsPerUnit = 1;
  const input = setup(['gunner'], ['gunner', 'gunner']);
  const state = battleEngine.createBattle(input, modified);
  assert.equal(state.units[0]!.nextActionAt, 1);
  state.units[1]!.troops = 999;
  assert.deepEqual(wait(wait(wait(state).state).state).state.outcome,
    { winner: 'attacker', reason: 'remaining-troops' });
});

test('式神與護衛實際施放後不重複選同一目標，預估仍以原目標為準', () => {
  const state = battle(['gunner'], ['onmyoji', 'ashigaru', 'gunner']);
  const shielded = act(state, 'trait', '守1').state;
  assert.equal(shielded.units[2]!.isShielded, true);
  const guarded = wait(act(shielded, 'trait', '守2').state).state;
  assert.equal(guarded.units[3]!.guardedByUnitId, '守1');
  const command: BattleCommand = { kind: 'attack', targetUnitId: '守2' };
  assert.deepEqual(battleEngine.estimateDamage(guarded, command, content), estimate('gunner', 'gunner'));
  const step = battleEngine.applyCommand(guarded, command, content);
  assert.deepEqual(step.events, [
    { kind: 'guard-triggered', sourceUnitId: '守1', targetUnitId: '守2' },
    { kind: 'shield-triggered', targetUnitId: '守1' },
  ]);
  for (const [activeUnitId, targetUnitId] of [['守0', '守1'], ['守1', '守2']] as const) {
    const ready = structuredClone(guarded);
    ready.activeUnitId = activeUnitId;
    for (const unit of ready.units) unit.cooldownLeft = 0;
    assert.throws(() => act(ready, 'trait', targetUnitId), /[一-龥]/);
  }
});

test('陰陽師依知力加成，普攻與特性同樣可擊潰時依清單順序', () => {
  const state = battle(['onmyoji'], ['gunner']);
  const command: BattleCommand = { kind: 'attack', targetUnitId: '守0' };
  state.units[0]!.abilities.attack = 0;
  state.units[0]!.abilities.intellect = 9;
  assert.equal(battleEngine.estimateDamage(state, command, content)?.minimum, 157);
  const duel = battle(['cavalry'], ['gunner']);
  duel.units[1]!.troops = 1;
  assert.deepEqual(battleEngine.chooseCommand(duel, content), command);
});
