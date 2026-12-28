import type { GameContent } from '../../contracts/content.ts';
import type { CampaignOutcome, OfficerState, StrategyStep } from '../../contracts/strategy.ts';
import { campaign, faction } from './forces.ts';
import { triggerStory } from './story.ts';

export function finish({ state, events }: StrategyStep, reason: CampaignOutcome['reason']) {
  state.phase = 'finished';
  state.waitingEnemyFactionIds = [];
  state.pendingBattle = null;
  state.outcome = { result: reason === 'unified' ? 'victory' : 'defeat', reason };
  events.push({ kind: 'campaign-ended', outcome: state.outcome });
}

export function capture(step: StrategyStep, entry: OfficerState, factionId: string) {
  entry.status = 'captive';
  entry.factionId = factionId;
  step.events.push({ kind: 'officer-captured', officerId: entry.officerId });
}

export function conquer(step: StrategyStep, content: GameContent, isUndefended: boolean) {
  const { state, events } = step;
  const { scenario, settings } = campaign(content);
  const player = scenario.playerFactionId;
  const { provinceId, attackerFactionId: factionId, defenderFactionId: previousFactionId } = state.pendingBattle!;
  state.provinces.find(entry => entry.provinceId === provinceId)!.factionId = factionId;
  if (factionId === player) state.scoutedProvinces = state.scoutedProvinces.filter(entry => entry.provinceId !== provinceId);
  const losing = faction(state, previousFactionId);
  losing.power = Math.max(0, losing.power - settings.powerPerProvince);
  faction(state, factionId).power += settings.powerPerProvince;
  events.push({ kind: 'province-taken', provinceId, previousFactionId, factionId, isUndefended });
  if (!state.provinces.some(entry => entry.factionId === previousFactionId)) {
    losing.isDefeated = true;
    events.push({ kind: 'faction-defeated', factionId: previousFactionId });
    if (previousFactionId === player) return finish(step, 'no-provinces');
    state.waitingEnemyFactionIds = state.waitingEnemyFactionIds.filter(id => id !== previousFactionId);
    state.officers = state.officers.filter(entry => entry.factionId !== previousFactionId || !entry.isAnonymous);
    for (const entry of state.officers) {
      if (entry.factionId !== previousFactionId) continue;
      if (factionId === player) capture(step, entry, factionId);
      else {
        entry.factionId = factionId;
        events.push({ kind: 'officer-joined', officerId: entry.officerId, factionId });
      }
    }
  }
  if (previousFactionId === player) state.waitingEnemyFactionIds = [];
  if (state.provinces.every(entry => entry.factionId === player)) return finish(step, 'unified');
  if (factionId === player) triggerStory(step, content);
}
