import type { GameContent } from '../../contracts/content.ts';
import type { OfficerState, PendingRetreat, RetreatChoice, StrategyState, StrategyStep } from '../../contracts/strategy.ts';
import { campaign, officer } from './forces.ts';
import { freeSeats, neighbors, ownedProvinceIds, owns, province, stationed, summarizeProvince } from './provinces.ts';
import { formatWording } from '../../content/wording.ts';

function isEmpty(state: StrategyState, provinceId: string, content: GameContent) {
  const { officerIds, arrivingOfficerIds } = summarizeProvince(state, provinceId, content);
  return officerIds.length + arrivingOfficerIds.length === 0;
}

function countSeats(state: StrategyState, provinceIds: string[], content: GameContent) {
  return provinceIds.reduce((sum, id) => sum + freeSeats(state, id, content), 0);
}

function listShelters(state: StrategyState, factionId: string, provinceId: string, officerCount: number, content: GameContent) {
  const open = ownedProvinceIds(state, factionId).filter(id => freeSeats(state, id, content) > 0);
  const near = neighbors(provinceId, content);
  const preferred = open.filter(id => near.includes(id) || isEmpty(state, id, content));
  return countSeats(state, preferred, content) >= officerCount ? preferred : open;
}

function suggest(state: StrategyState, factionId: string, { provinceId, officerIds }: PendingRetreat, content: GameContent): RetreatChoice[] {
  const shelters = listShelters(state, factionId, provinceId, officerIds.length, content).map(id => ({
    id, count: stationed(state, factionId, id).length, seats: freeSeats(state, id, content),
    isExposed: neighbors(id, content).some(neighbor => !owns(state, factionId, neighbor)),
  }));
  return officerIds.map(id => officer(state, id)).sort((first, second) => second.troopLimit - first.troopLimit)
    .map(({ officerId }) => {
      const [shelter] = shelters.filter(entry => entry.seats > 0).sort((first, second) =>
        Number(first.count > 0) - Number(second.count > 0) ||
        Number(second.isExposed) - Number(first.isExposed) || first.count - second.count);
      if (!shelter) return { officerId, provinceId: '' };
      shelter.count++;
      shelter.seats--;
      return { officerId, provinceId: shelter.id };
    });
}

function pending(state: StrategyState, content: GameContent) {
  if (!state.pendingRetreat) throw new Error(formatWording(content, 'rule-no-retreat'));
  return state.pendingRetreat;
}

export function listRetreatProvinceIds(state: StrategyState, content: GameContent) {
  const { provinceId, officerIds } = pending(state, content);
  return listShelters(state, campaign(content).scenario.playerFactionId, provinceId, officerIds.length, content);
}

export function suggestRetreat(state: StrategyState, content: GameContent) {
  return suggest(state, campaign(content).scenario.playerFactionId, pending(state, content), content);
}

export function retreatRejection(state: StrategyState, choices: RetreatChoice[], content: GameContent) {
  const { officerIds } = pending(state, content);
  if (choices.length !== officerIds.length || !officerIds.every(id => choices.some(entry => entry.officerId === id))) {
    return formatWording(content, 'rule-retreat-choice-missing');
  }
  const shelters = listRetreatProvinceIds(state, content);
  const seats = countSeats(state, shelters, content);
  const waiting = choices.filter(entry => entry.provinceId === '').length;
  if (waiting > Math.max(0, officerIds.length - seats)) return '還有空位時不能留在後方待命。';
  for (const { provinceId } of choices) {
    if (provinceId === '') continue;
    if (!shelters.includes(provinceId)) return formatWording(content, 'rule-retreat-unreachable');
    if (choices.filter(entry => entry.provinceId === provinceId).length > freeSeats(state, provinceId, content)) {
      return formatWording(content, 'rule-seats-short');
    }
  }
}

export function applyRetreat({ state, events }: StrategyStep, { remnants }: PendingRetreat, choices: RetreatChoice[]) {
  for (const { officerId, provinceId } of choices) {
    const entry = officer(state, officerId);
    entry.locationProvinceId = provinceId;
    entry.destinationProvinceId = '';
    entry.hasActed = true;
    const troops = remnants.find(value => value.officerId === officerId)?.troops ?? 0;
    if (provinceId) province(state, provinceId).reserves += troops;
    events.push({ kind: 'officer-retreated', officerId, factionId: entry.factionId, provinceId, troops });
  }
}

function leaveForDestination(step: StrategyStep, entry: OfficerState, retreat: PendingRetreat) {
  if (!entry.destinationProvinceId || !owns(step.state, entry.factionId, entry.destinationProvinceId)) return false;
  applyRetreat(step, retreat, [{ officerId: entry.officerId, provinceId: entry.destinationProvinceId }]);
  return true;
}

export function evacuate(step: StrategyStep, factionId: string, provinceId: string, remnants: PendingRetreat['remnants'], content: GameContent) {
  const { state } = step;
  const retreat: PendingRetreat = { provinceId, remnants, officerIds: [] };
  retreat.officerIds = stationed(state, factionId, provinceId).filter(entry => !leaveForDestination(step, entry, retreat))
    .map(entry => entry.officerId);
  if (!retreat.officerIds.length) return;
  for (const id of retreat.officerIds) officer(state, id).destinationProvinceId = '';
  const shelters = listShelters(state, factionId, provinceId, retreat.officerIds.length, content);
  if (factionId === campaign(content).scenario.playerFactionId && shelters.length > 1) {
    retreat.remnants = remnants.filter(entry => retreat.officerIds.includes(entry.officerId));
    state.pendingRetreat = retreat;
    state.phase = 'choosing-retreat';
    return;
  }
  applyRetreat(step, retreat, suggest(state, factionId, retreat, content));
}
