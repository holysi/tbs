import type { BattleEngine, BattleSide } from '../../contracts/battle.ts';
import type { GameContent } from '../../contracts/content.ts';
import type { PendingBattle, SiegeTeam, SiegeTeamView, SiegeView, StrategyState, StrategyStep } from '../../contracts/strategy.ts';
import { conquer } from './conquest.ts';
import { createBattleSetup, suggestPlacements } from './deployment.ts';
import { gainQuietly, reward } from './experience.ts';
import { calculateStrength, campaign, defendersOf, officer, rank } from './forces.ts';
import { describeFighter, garrisonId } from './garrison.ts';
import { countGarrison, ownedProvinceIds, province } from './provinces.ts';
import { resolve } from './resolution.ts';
import { activeReport } from './scouting.ts';
import { formatWording } from '../../content/wording.ts';

const teamsOf = (siege: PendingBattle, side: BattleSide) => side === 'attacker' ? siege.attackerTeams : siege.defenderTeams;

export function splitTeams(state: StrategyState, officerIds: string[], content: GameContent) {
  const size = content.battleSettings.maximumUnitsPerSide;
  const ordered = rank(officerIds.map(id => officer(state, id)), content, officerIds.length).map(entry => entry.officerId);
  return Array.from({ length: Math.min(campaign(content).settings.maximumSiegeTeams, Math.ceil(ordered.length / size)) },
    (_, index) => ordered.slice(index * size, (index + 1) * size));
}

export function calculateSiegeLimit(state: StrategyState, content: GameContent) {
  const { settings, scenario } = campaign(content);
  return settings.siegesPerTurn +
    Math.floor(ownedProvinceIds(state, scenario.playerFactionId).length / settings.provincesPerExtraSiege);
}

export function createTeams(teams: string[][]): SiegeTeam[] {
  return teams.map(officerIds => ({ officerIds: [...officerIds], isDefeated: false }));
}

export function isGarrison(team: SiegeTeam) {
  return team.officerIds.includes(garrisonId);
}

export function fightersOf(state: StrategyState, team: SiegeTeam) {
  if (team.isDefeated) return [];
  return team.officerIds.filter(id => id === garrisonId || officer(state, id).troops > 0 && officer(state, id).status === 'serving');
}

function teamStrength(state: StrategyState, team: SiegeTeam, content: GameContent) {
  return fightersOf(state, team).reduce((sum, id) => sum + calculateStrength(describeFighter(state, id, content), content), 0);
}

function chooseTeam(state: StrategyState, side: BattleSide, content: GameContent) {
  const teams = teamsOf(state.pendingBattle!, side);
  const standing = teams.map((team, index) => ({ index, isDefeated: team.isDefeated, strength: teamStrength(state, team, content) }))
    .filter(entry => !entry.isDefeated).sort((first, second) =>
      Number(isGarrison(teams[first.index]!)) - Number(isGarrison(teams[second.index]!)) || second.strength - first.strength);
  return standing[0]!.index;
}

function undefended(step: StrategyStep, content: GameContent) {
  const { state } = step;
  const { attackerFactionId, attackerTeams } = state.pendingBattle!;
  const attackerIds = attackerTeams.flatMap(team => team.officerIds);
  const { scenario, settings } = campaign(content);
  if (attackerFactionId === scenario.playerFactionId) reward(step, attackerIds, false, content);
  else gainQuietly(state, attackerIds, settings.sortieExperience, content);
  conquer(step, content, true, attackerTeams[0]!.officerIds);
}

export function beginSiege(step: StrategyStep, defenderTeams: string[][], content: GameContent) {
  const { state } = step;
  const siege = state.pendingBattle!;
  const hasGarrison = countGarrison(state, siege.provinceId, content) > 0;
  siege.defenderTeams = createTeams(hasGarrison ? [...defenderTeams, [garrisonId]] : defenderTeams);
  if (!siege.defenderTeams.length) return undefended(step, content);
  state.phase = 'choosing-team';
}

export function sendTeams(step: StrategyStep, content: GameContent, playerTeamIndex: number | null) {
  const { state } = step;
  const siege = state.pendingBattle!;
  const player = campaign(content).scenario.playerFactionId;
  const pickIds = (side: BattleSide, factionId: string) => {
    const index = factionId === player && playerTeamIndex !== null ? playerTeamIndex : chooseTeam(state, side, content);
    return fightersOf(state, teamsOf(siege, side)[index]!);
  };
  const attackerIds = pickIds('attacker', siege.attackerFactionId);
  siege.defenderIds = pickIds('defender', siege.defenderFactionId);
  siege.attackerIds = attackerIds;
  state.phase = 'battle';
}

function settleSurvivors(step: StrategyStep, isWithdrawal: boolean) {
  const { state, events } = step;
  const { provinceId, defenderFactionId, attackerFactionId, remnants } = state.pendingBattle!;
  province(state, provinceId).reserves += remnants.reduce((sum, entry) => sum + entry.troops, 0);
  events.push({ kind: 'province-held', provinceId, factionId: defenderFactionId, attackerFactionId, isWithdrawal });
  state.pendingBattle = null;
  state.phase = 'player-actions';
}

export function endSiege(step: StrategyStep) {
  settleSurvivors(step, true);
}

export function continueSiege(step: StrategyStep, content: GameContent) {
  const { state } = step;
  const siege = state.pendingBattle!;
  const standing = (side: BattleSide) => teamsOf(siege, side).some(team => !team.isDefeated);
  if (!standing('attacker')) return settleSurvivors(step, false);
  if (!standing('defender')) return conquer(step, content, false, fightersOf(state, siege.attackerTeams.find(team =>
    team.officerIds.some(id => siege.attackerIds.includes(id)))!));
  siege.round++;
  siege.attackerIds = [];
  siege.defenderIds = [];
  state.phase = 'choosing-team';
}

function isHopeless(state: StrategyState, content: GameContent) {
  const siege = state.pendingBattle!;
  if (siege.attackerFactionId === campaign(content).scenario.playerFactionId || siege.round === 1) return false;
  const strength = (side: BattleSide) => teamsOf(siege, side).reduce((sum, team) => sum + teamStrength(state, team, content), 0);
  return strength('attacker') < strength('defender') * campaign(content).settings.enemyWithdrawStrengthShare;
}

export function reconsiderAttack(step: StrategyStep, content: GameContent) {
  if (step.state.phase === 'choosing-team' && isHopeless(step.state, content)) endSiege(step);
}

export function fightAutomatically(step: StrategyStep, content: GameContent, engine: BattleEngine) {
  const placements = suggestPlacements(step.state, step.state.pendingBattle!.playerSide, content);
  let battle = engine.createBattle(createBattleSetup(step.state, placements, content), content);
  while (!battle.outcome) battle = engine.applyCommand(battle, engine.chooseCommand(battle, content), content).state;
  finishRound(step, battle, content);
}

export function finishRound(step: StrategyStep, battle: Parameters<typeof resolve>[1], content: GameContent) {
  resolve(step, battle, content);
  if (step.state.outcome) return;
  continueSiege(step, content);
  reconsiderAttack(step, content);
}

export function isPlayerFighting(state: StrategyState, content: GameContent) {
  const { playerFactionId } = campaign(content).scenario;
  const siege = state.pendingBattle!;
  if (siege.attackerFactionId === playerFactionId) return true;
  return siege.defenderFactionId === playerFactionId && siege.defenderTeams.some(team => !team.isDefeated && !isGarrison(team));
}

export function fightOut(step: StrategyStep, content: GameContent, engine: BattleEngine) {
  while (step.state.phase === 'choosing-team' && !isPlayerFighting(step.state, content)) {
    sendTeams(step, content, null);
    fightAutomatically(step, content, engine);
  }
}

export function viewSiege(state: StrategyState, content: GameContent): SiegeView {
  const siege = state.pendingBattle;
  if (!siege) throw new Error(formatWording(content, 'rule-no-siege'));
  const { provinceId, playerSide, round } = siege;
  const enemySide = playerSide === 'attacker' ? 'defender' : 'attacker';
  const isKnown = playerSide === 'defender' || round > 1 || Boolean(activeReport(state, provinceId));
  const view = (side: BattleSide, isVisible: boolean) => {
    const nextIndex = teamsOf(siege, side).some(team => !team.isDefeated) ? chooseTeam(state, side, content) : -1;
    return teamsOf(siege, side).map((team, index): SiegeTeamView => ({
      officerIds: team.isDefeated ? [...team.officerIds] : fightersOf(state, team), isDefeated: team.isDefeated,
      isGarrison: isGarrison(team), isNext: index === nextIndex,
      troops: isVisible ? fightersOf(state, team).reduce((sum, id) => sum + describeFighter(state, id, content).troops, 0) : null,
    }));
  };
  return {
    provinceId, playerSide, round,
    enemyFactionId: enemySide === 'attacker' ? siege.attackerFactionId : siege.defenderFactionId,
    ownTeams: view(playerSide, true), enemyTeams: view(enemySide, isKnown),
  };
}

export function listAbleDefenders(state: StrategyState, provinceId: string) {
  return defendersOf(state, provinceId).map(entry => entry.officerId);
}
