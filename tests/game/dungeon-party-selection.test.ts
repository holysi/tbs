import assert from 'node:assert/strict';
import { test } from 'node:test';
import { listDungeonEligibleOfficers } from '../../source/game/adventure-formatters.ts';
import {
  createAdventureFlowController,
  type AdventureFlowControllerOptions,
} from '../../source/game/adventure-flow-controller.ts';
import { createStrategySession } from '../../source/game/strategy-session.ts';
import { battleEngine } from '../../source/rules/battle/battle-engine.ts';
import { createStrategyEngine } from '../../source/rules/strategy/strategy-engine.ts';
import { createFakeSaveStore } from './support/fake-save-store.ts';
import { loadSampleContent } from './support/sample-content.ts';

function openPanel() {
  const content = loadSampleContent();
  const { playerFactionId, startingFactions } = content.campaign!.scenario;
  const player = startingFactions.find((entry) => entry.factionId === playerFactionId)!;
  const rival = startingFactions.find((entry) => entry.factionId !== playerFactionId && entry.characterIds.length > 0)!;
  player.characterIds.push(rival.characterIds.pop()!);
  const strategyEngine = createStrategyEngine(battleEngine);
  const session = createStrategySession({
    strategyEngine,
    saveStore: createFakeSaveStore().store,
    content,
    onChange() {},
  });
  session.startNewCampaign(42);
  const controller = createAdventureFlowController({
    content,
    strategyEngine,
    session,
    onRequestRender() {},
  } as unknown as AdventureFlowControllerOptions);
  const eligibleIds = () =>
    listDungeonEligibleOfficers(session.getSnapshot().state, content).map((entry) => entry.officerId);
  return { session, controller, toggle: controller.getPanelCallbacks().onToggleDungeonOfficer, eligibleIds };
}

test('選好的武將先去行動後，不再佔用迷宮隊伍名額', () => {
  const { session, controller, toggle, eligibleIds } = openPanel();
  const [explorer, first, second, third] = eligibleIds();
  assert.ok(explorer && first && second && third);

  toggle(explorer);
  toggle(first);
  const submitted = session.submitCommand(
    { kind: 'explore', provinceId: 'owari', officerId: explorer },
    session.getSnapshot().commandSequence,
  );
  assert.equal(submitted, true);
  assert.equal(eligibleIds().includes(explorer), false);

  toggle(second);
  toggle(third);

  assert.deepEqual(controller.getPanelState().selectedDungeonOfficerIds, [first, second, third]);
});

test('迷宮隊伍最多三人，再點一次可以取消', () => {
  const { controller, toggle, eligibleIds } = openPanel();
  const [first, second, third, fourth] = eligibleIds();
  assert.ok(first && second && third && fourth);

  for (const officerId of [first, second, third, fourth]) toggle(officerId);
  assert.deepEqual(controller.getPanelState().selectedDungeonOfficerIds, [first, second, third]);

  toggle(second);
  toggle(fourth);
  assert.deepEqual(controller.getPanelState().selectedDungeonOfficerIds, [first, third, fourth]);
});
