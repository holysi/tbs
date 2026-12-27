import assert from 'node:assert/strict';
import test from 'node:test';
import type { StrategyCommand } from '../../../source/contracts/strategy.ts';
import { battleEngine } from '../../../source/rules/battle/battle-engine.ts';
import { nextRandom } from '../../../source/rules/shared/random.ts';
import { battleFor, content, end, engine } from './support.ts';

function play(seed: number, reload: boolean) {
  let state = engine.createCampaign(content, seed).state;
  while (!state.outcome) {
    if (reload) state = JSON.parse(JSON.stringify(state));
    const officerIds = engine.listAvailableOfficerIds(state, 'oda').slice(0, 4);
    if (state.phase === 'battle') {
      let battle = battleFor(state);
      while (!battle.outcome) {
        battle = battleEngine.applyCommand(battle, battleEngine.chooseCommand(battle, content), content).state;
      }
      state = engine.finishBattle(state, battle, content).state;
    } else {
      const commands: StrategyCommand[] = [end, { kind: 'choose-defenders', officerIds }];
      for (const provinceId of engine.listAttackableProvinceIds(state, content)) {
        commands.push({ kind: 'attack', provinceId, officerIds });
      }
      for (const officer of state.officers) {
        const { officerId, troops, troopLimit } = officer;
        commands.push({ kind: 'construct', officerId }, { kind: 'replenish', officerId, troops: troopLimit - troops });
        if (officerIds.length) commands.push({ kind: 'persuade', officerId: officerIds[0]!, captiveId: officerId });
      }
      const legal = commands.filter(command => engine.checkCommand(state, command, content).isAllowed);
      const random = nextRandom(seed);
      seed = random.nextState;
      state = engine.applyCommand(state, legal[Math.floor(random.value * legal.length)]!, content).state;
    }
    assert.ok(state.officers.every(entry => entry.troops >= 0 && entry.troops <= entry.troopLimit));
    assert.ok(state.factions.every(entry => entry.gold >= 0 && entry.power >= 0));
  }
  return state;
}

test('一百局隨機指令資源不為負，經過 JSON 後重播一致', () => {
  for (let seed = 0; seed < 100; seed++) assert.deepEqual(play(seed, false), play(seed, true));
});
