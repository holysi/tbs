import type { GameContent } from '../../contracts/content.ts';
import type { OfficerState, ProvinceState, StrategyState } from '../../contracts/strategy.ts';
import { attackersOf, calculateOfficerStrength, calculateStrength, campaign, defendersOf, fullTroops, officer, sumStrength, targets } from './forces.ts';
import { describeGarrison } from './garrison.ts';
import { neighbors, owns } from './provinces.ts';
import { splitTeams } from './siege.ts';

export type Assault = { target: ProvinceState; teams: string[][] };

function measureDefence(state: StrategyState, provinceId: string, content: GameContent) {
  const defenders = defendersOf(state, provinceId);
  const strength = defenders.length ? sumStrength(defenders, content) :
    calculateStrength(describeGarrison(state, provinceId, content), content);
  return strength / (1 - campaign(content).settings.cityDefenseShare);
}

function keepGuards(state: StrategyState, factionId: string, targetId: string, candidates: OfficerState[], content: GameContent) {
  const isExposed = (provinceId: string) => neighbors(provinceId, content)
    .some(id => id !== targetId && !owns(state, factionId, id));
  const guards = new Set<OfficerState>();
  for (const provinceId of new Set(candidates.map(entry => entry.locationProvinceId))) {
    if (!isExposed(provinceId)) continue;
    const local = defendersOf(state, provinceId);
    if (local.some(entry => !candidates.includes(entry))) continue;
    guards.add(local.reduce((weakest, entry) =>
      calculateOfficerStrength(entry, content) < calculateOfficerStrength(weakest, content) ? entry : weakest));
  }
  return candidates.filter(entry => !guards.has(entry));
}

function isFullEnough(state: StrategyState, teams: string[][], content: GameContent) {
  const entries = teams.flat().map(id => officer(state, id));
  const troops = entries.reduce((sum, entry) => sum + entry.troops, 0);
  const capacity = entries.reduce((sum, entry) => sum + fullTroops(entry, content), 0);
  return troops >= capacity * campaign(content).settings.enemyMarchTroopShare;
}

function isMarching(state: StrategyState, factionId: string, content: GameContent) {
  const { enemyFirstAttackTurn, enemyAttackIntervalTurns } = campaign(content).settings;
  const order = state.factions.findIndex(entry => entry.factionId === factionId);
  return state.turn >= enemyFirstAttackTurn && (state.turn + order) % enemyAttackIntervalTurns === 0;
}

export function planAssault(state: StrategyState, factionId: string, points: number, content: GameContent): Assault | null {
  const { settings } = campaign(content);
  if (!isMarching(state, factionId, content)) return null;
  let best: Assault | null = null;
  let lowestShare = settings.enemyAttackStrengthShare;
  for (const target of targets(state, factionId, content)) {
    const candidates = keepGuards(state, factionId, target.provinceId,
      attackersOf(state, factionId, target.provinceId, content), content);
    const teams = splitTeams(state, candidates.map(entry => entry.officerId), content).slice(0, Math.max(0, points));
    const measure = (chosen: string[][]) => sumStrength(chosen.flat().map(id => officer(state, id)), content);
    const defence = measureDefence(state, target.provinceId, content);
    if (!teams.length || !isFullEnough(state, teams, content)) continue;
    const share = defence / measure(teams);
    if (share >= lowestShare) continue;
    while (teams.length > 1 && defence < measure(teams.slice(0, -1)) * settings.enemyAttackStrengthShare) teams.pop();
    lowestShare = share;
    best = { target, teams };
  }
  return best;
}
