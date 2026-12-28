import type { GameContent } from '../../contracts/content.ts';
import type { OfficerState, StrategyState, StrategyStep } from '../../contracts/strategy.ts';
import { nextRandom } from '../shared/random.ts';
import { campaign, officer } from './forces.ts';
import { settle } from './stationing.ts';
import { triggerStory } from './story.ts';

function draw(state: { randomState: number }) {
  const random = nextRandom(state.randomState);
  state.randomState = random.nextState;
  return random.value;
}

export function pick<Value>(state: { randomState: number }, values: Value[]) {
  return values[Math.floor(draw(state) * values.length)]!;
}

export function moveTalents(state: StrategyState, content: GameContent) {
  const { scenario, settings } = campaign(content);
  for (const entry of state.officers) {
    if (entry.status !== 'free' || !entry.isRoaming || draw(state) >= settings.roamingMoveChance) continue;
    const province = scenario.provinces.find(value => value.id === entry.locationProvinceId)!;
    entry.locationProvinceId = pick(state, province.neighborIds);
  }
}

function localTalents(state: StrategyState, provinceId: string) {
  return state.officers.filter(entry => entry.status === 'free' && entry.locationProvinceId === provinceId);
}

export function countTalents(state: StrategyState, provinceId: string) {
  const entries = localTalents(state, provinceId);
  const roaming = entries.filter(entry => entry.isRoaming).length;
  return { settled: entries.length - roaming, roaming };
}

export function calculateTalentChance(entry: OfficerState, content: GameContent) {
  const { talentBaseChance, talentChancePerNegotiation } = campaign(content).settings;
  return Math.min(1, talentBaseChance + entry.strategy.negotiation * talentChancePerNegotiation);
}

export function recruitTalent(state: StrategyState, provinceId: string, searcher: OfficerState, content: GameContent) {
  const chance = calculateTalentChance(searcher, content);
  const entries = localTalents(state, provinceId);
  for (const isRoaming of [false, true]) {
    const candidates = entries.filter(entry => entry.isRoaming === isRoaming);
    if (!candidates.length || draw(state) >= chance) continue;
    const recruit = pick(state, candidates);
    recruit.status = 'serving';
    recruit.factionId = searcher.factionId;
    recruit.isRoaming = false;
    settle(state, recruit, [provinceId], content);
    recruit.troops = Math.floor(recruit.troopLimit * campaign(content).settings.recruitTroopShare);
    return { officerId: recruit.officerId, isRoaming };
  }
  return null;
}

export function searchTalent(step: StrategyStep, provinceId: string, searcherId: string, content: GameContent) {
  const { state, events } = step;
  const searcher = officer(state, searcherId);
  state.actionPoints--;
  searcher.hasActed = true;
  const found = recruitTalent(state, provinceId, searcher, content);
  if (!found) {
    events.push({ kind: 'talent-not-recruited', provinceId, searcherId });
    return;
  }
  officer(state, found.officerId).hasActed = true;
  events.push({ kind: 'talent-recruited', provinceId, searcherId, ...found });
  triggerStory(step, content);
}
