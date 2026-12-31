import type { GameContent } from '../../contracts/content.ts';
import type { CampaignOutcome, OfficerState, StrategyStep } from '../../contracts/strategy.ts';
import { campaign, faction, officer } from './forces.ts';
import { nearestOwned, ownedProvinceIds, province } from './provinces.ts';
import { evacuate } from './retreat.ts';
import { settle } from './stationing.ts';
import { triggerStory } from './story.ts';

export function finish({ state, events }: StrategyStep, reason: CampaignOutcome['reason']) {
  state.phase = 'finished';
  state.waitingEnemyFactionIds = [];
  state.pendingBattle = null;
  state.pendingRetreat = null;
  state.outcome = { result: reason === 'unified' || reason === 'goal-reached' ? 'victory' : 'defeat', reason };
  events.push({ kind: 'campaign-ended', outcome: state.outcome });
}

export function capture(step: StrategyStep, entry: OfficerState, factionId: string) {
  entry.status = 'captive';
  entry.factionId = factionId;
  entry.locationProvinceId = '';
  entry.destinationProvinceId = '';
  step.events.push({ kind: 'officer-captured', officerId: entry.officerId });
}

function countServing({ state }: StrategyStep, factionId: string) {
  return state.officers.filter(entry => entry.factionId === factionId && entry.status === 'serving').length;
}

function release(entry: OfficerState, provinceId: string) {
  entry.status = 'free';
  entry.factionId = '';
  entry.originalFactionId = '';
  entry.isRoaming = true;
  entry.troops = 0;
  entry.locationProvinceId = provinceId;
  entry.destinationProvinceId = '';
}

function dissolve(step: StrategyStep, factionId: string, winnerFactionId: string, provinceId: string, content: GameContent) {
  const { state, events } = step;
  faction(state, factionId).isDefeated = true;
  events.push({ kind: 'faction-defeated', factionId });
  if (factionId === campaign(content).scenario.playerFactionId) return finish(step, 'no-provinces');
  state.waitingEnemyFactionIds = state.waitingEnemyFactionIds.filter(id => id !== factionId);
  state.officers = state.officers.filter(entry => entry.factionId !== factionId || !entry.isAnonymous);
  for (const entry of state.officers) {
    if (entry.factionId !== factionId) continue;
    if (winnerFactionId === campaign(content).scenario.playerFactionId) capture(step, entry, winnerFactionId);
    else if (countServing(step, winnerFactionId) >= campaign(content).settings.enemyMaximumOfficers) release(entry, provinceId);
    else {
      entry.factionId = winnerFactionId;
      settle(state, entry, [provinceId], content);
      events.push({ kind: 'officer-joined', officerId: entry.officerId, factionId: winnerFactionId });
    }
  }
}

function withdraw(step: StrategyStep, factionId: string, provinceId: string, reserves: number, content: GameContent) {
  const { state, events } = step;
  const losing = faction(state, factionId);
  const nearest = nearestOwned(state, factionId, provinceId, content)!;
  if (losing.capitalProvinceId === provinceId) {
    losing.capitalProvinceId = nearest;
    events.push({ kind: 'capital-moved', factionId, provinceId: nearest });
  }
  const troops = Math.floor(reserves * campaign(content).settings.fleeingReserveShare);
  if (troops) {
    province(state, nearest).reserves += troops;
    events.push({ kind: 'reserves-fled', factionId, fromProvinceId: provinceId, provinceId: nearest, troops });
  }
  for (const entry of state.officers) {
    if (entry.factionId === factionId && entry.destinationProvinceId === provinceId) entry.destinationProvinceId = '';
  }
}

export function conquer(step: StrategyStep, content: GameContent, isUndefended: boolean, winnerIds: string[]) {
  const { state, events } = step;
  const { scenario, settings } = campaign(content);
  const player = scenario.playerFactionId;
  const { provinceId, attackerFactionId: factionId, defenderFactionId: previousFactionId, remnants } = state.pendingBattle!;
  const target = province(state, provinceId);
  const { reserves } = target;
  target.factionId = factionId;
  target.reserves = 0;
  state.pendingBattle = null;
  state.phase = 'player-actions';
  if (factionId === player) state.scoutedProvinces = state.scoutedProvinces.filter(entry => entry.provinceId !== provinceId);
  const losing = faction(state, previousFactionId);
  losing.power = Math.max(0, losing.power - settings.powerPerProvince);
  faction(state, factionId).power += settings.powerPerProvince;
  events.push({ kind: 'province-taken', provinceId, previousFactionId, factionId, isUndefended });
  for (const id of winnerIds) {
    const entry = officer(state, id);
    entry.locationProvinceId = provinceId;
    entry.destinationProvinceId = '';
  }
  if (!ownedProvinceIds(state, previousFactionId).length) dissolve(step, previousFactionId, factionId, provinceId, content);
  else {
    withdraw(step, previousFactionId, provinceId, reserves, content);
    evacuate(step, previousFactionId, provinceId, remnants, content);
  }
  if (state.outcome) return;
  if (previousFactionId === player) state.waitingEnemyFactionIds = [];
  const goalIds = scenario.goals?.provinceIds ?? [];
  if (goalIds.length && goalIds.every(id => province(state, id).factionId === player)) return finish(step, 'goal-reached');
  if (state.provinces.every(entry => entry.factionId === player)) return finish(step, 'unified');
  if (factionId === player) triggerStory(step, content);
}
