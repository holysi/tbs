import assert from 'node:assert/strict';
import test from 'node:test';
import type { GameContent } from '../../source/contracts/content.ts';
import type { CampaignOutcome, StrategyState } from '../../source/contracts/strategy.ts';
import { describeCampaignGoals } from '../../source/game/campaign-goals.ts';
import { renderScenarioIntroScreen } from '../../source/game/render-title-screen.ts';
import { formatCampaignOutcome, formatStrategyEvent } from '../../source/game/strategy-formatters.ts';
import { battleEngine } from '../../source/rules/battle/battle-engine.ts';
import { createStrategyEngine } from '../../source/rules/strategy/strategy-engine.ts';
import { installFakeDom } from '../support/fake-dom.ts';
import { loadSampleContent } from './support/sample-content.ts';

const engine = createStrategyEngine(battleEngine);

function withGoals(): { content: GameContent; state: StrategyState } {
  const content = loadSampleContent();
  content.campaign!.scenario.goals = {
    provinceIds: ['owari', 'mino'],
    protectedOfficerIds: ['oda-nobunaga', 'maeda-toshiie'],
  };
  return { content, state: engine.createCampaign(content, 7).state };
}

function readIntro(content: GameContent): string {
  const dom = installFakeDom();
  try {
    renderScenarioIntroScreen(dom.root as unknown as HTMLElement, {
      content,
      problems: [],
      problemsExpanded: false,
      onToggleProblems() {},
      onSelectScenario() {},
      onConfirmStart() {},
      onReturnToTitle() {},
    });
    return dom.root.textContent;
  } finally {
    dom.restore();
  }
}

test('戰略畫面說明指定目標的進度與不可被俘的武將', () => {
  const { content, state } = withGoals();
  const display = describeCampaignGoals(content, state);
  assert.equal(display.progressText, '目標：佔領尾張、美濃（1／2）');
  assert.equal(display.protectionText, '不可被俘：織田信長、前田利家');
  const plain = describeCampaignGoals(loadSampleContent(), state);
  assert.equal(plain.progressText, null);
  assert.equal(plain.protectionText, null);
});

test('新局介紹說明指定目標與失敗條件，沒有設定時維持原本說明', () => {
  const custom = readIntro(withGoals().content);
  assert.match(custom, /回合前佔領尾張、美濃/);
  assert.match(custom, /織田信長、前田利家任何一人被俘/);
  const plain = readIntro(loadSampleContent());
  assert.match(plain, /統一全部 5 國/);
  assert.doesNotMatch(plain, /失敗條件/);
});

test('結局與紀錄說明達成的目標或被俘的武將', () => {
  const { content, state } = withGoals();
  const describe = (outcome: CampaignOutcome) => formatCampaignOutcome(outcome, state, content);
  assert.equal(describe({ result: 'victory', reason: 'goal-reached' }).headline, '達成目標');
  assert.equal(describe({ result: 'victory', reason: 'goal-reached' }).reasonText, '已佔領尾張、美濃。');
  assert.match(describe({ result: 'defeat', reason: 'time-limit' }).reasonText, /仍未達成目標/);
  const captured = state.officers.find((entry) => entry.officerId === 'oda-nobunaga')!;
  captured.status = 'captive';
  captured.factionId = 'azai';
  assert.equal(describe({ result: 'defeat', reason: 'officer-captured' }).reasonText, '織田信長被敵方俘虜。');
  assert.equal(
    formatStrategyEvent({ kind: 'officer-captured', officerId: 'oda-nobunaga' }, state, content),
    '織田信長被敵方俘虜。',
  );
});
