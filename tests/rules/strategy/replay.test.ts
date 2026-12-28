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
      const commands: StrategyCommand[] = [end, { kind: 'abandon-province' }, { kind: 'withdraw' }];
      for (const provinceId of engine.listAttackableProvinceIds(state, content)) {
        commands.push({ kind: 'attack', provinceId,
          teams: engine.suggestTeams(state, engine.listAttackerIds(state, provinceId, content), content) });
      }
      for (const isDelegated of [false, true]) {
        for (const teamIndex of [0, 1]) commands.push({ kind: 'send-team', teamIndex, isDelegated });
      }
      if (state.phase === 'choosing-defenders') {
        const able = engine.listDefenderChoices(state, content).filter(entry => !entry.needsTroops);
        commands.push({ kind: 'choose-defenders', teams: engine.suggestTeams(state, able.map(entry => entry.officerId), content) });
      }
      if (state.phase === 'choosing-retreat') commands.push({ kind: 'retreat', choices: engine.suggestRetreat(state, content) });
      for (const id of officerIds) {
        for (const provinceId of engine.listStationableProvinceIds(state, [id], content)) {
          commands.push({ kind: 'station', officerIds: [id], provinceId });
        }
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
    assert.ok(state.provinces.every(entry => entry.reserves >= 0));
    assert.ok(state.officers.every(entry => entry.status !== 'serving' || entry.locationProvinceId === '' || state.outcome ||
      state.provinces.some(({ provinceId, factionId }) => provinceId === entry.locationProvinceId && factionId === entry.factionId) ||
      state.pendingRetreat?.officerIds.includes(entry.officerId)));
    assert.ok(state.factions.every(entry => entry.gold >= 0 && entry.power >= 0));
  }
  return state;
}

test('一百局隨機指令資源不為負，經過 JSON 後重播一致', () => {
  for (let seed = 0; seed < 100; seed++) assert.deepEqual(play(seed, false), play(seed, true));
});
