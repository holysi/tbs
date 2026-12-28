import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createTeamDraft, joinTeam, leaveTeam, selectTeam } from '../../source/game/siege-teams.ts';

test('編隊會加入目前的隊伍，滿員後改放到還有空位的隊伍，全滿時不變', () => {
  let draft = createTeamDraft([['a']], 2);
  assert.deepEqual(draft, { teams: [['a'], []], activeIndex: 1 });
  draft = joinTeam(selectTeam(draft, 0), 'b', 2);
  draft = joinTeam(draft, 'c', 2);
  assert.deepEqual(draft, { teams: [['a', 'b'], ['c']], activeIndex: 1 });
  draft = joinTeam(draft, 'd', 2);
  assert.equal(joinTeam(draft, 'e', 2), draft);
  assert.equal(joinTeam(draft, 'a', 3), draft);
});

test('移出武將後，選取停在空出位子的隊伍', () => {
  const draft = createTeamDraft([['a', 'b'], ['c']], 3);
  assert.deepEqual(leaveTeam(draft, 'b'), { teams: [['a'], ['c'], []], activeIndex: 0 });
  assert.equal(leaveTeam(draft, 'z'), draft);
});
