import type { BattleEngine } from '../../contracts/battle.ts';
import type { GameContent } from '../../contracts/content.ts';
import type { OfficerState, StrategyState, StrategyStep } from '../../contracts/strategy.ts';
import { finish } from './conquest.ts';
import { calculateActionPoints, calculateConstructionPower, calculateReplenishGold, summarizeFaction } from './economy.ts';
import { available, campaign, faction, fullTroops } from './forces.ts';
import { planAssault } from './enemy-assault.ts';
import { redeploy } from './enemy-stationing.ts';
import { growReserves } from './provinces.ts';
import { fightOut } from './siege.ts';
import { arriveAtStations } from './stationing.ts';
import { replenishOfficers } from './replenishment.ts';
import { gainQuietly } from './experience.ts';
import { invade } from './invasion.ts';
import { countTalents, moveTalents, recruitTalent } from './talents.ts';
import { triggerStory } from './story.ts';

function nextTurn(step: StrategyStep, content: GameContent) {
  const { state, events } = step;
  const { settings, scenario } = campaign(content);
  const player = scenario.playerFactionId;
  if (state.turn >= settings.finalTurn) return finish(step, 'time-limit');
  state.turn++;
  state.siegesThisTurn = 0;
  moveTalents(state, content);
  arriveAtStations(step, player);
  const dismissed = growReserves(state, content);
  state.phase = 'player-actions';
  state.actionPoints = calculateActionPoints(faction(state, player).power, content).points;
  state.scoutedProvinces = state.scoutedProvinces.filter(entry => entry.untilTurn >= state.turn);
  events.push({ kind: 'turn-started', turn: state.turn });
  for (const entry of state.officers) {
    entry.hasActed = false;
    if (entry.factionId !== player && entry.status === 'serving' && entry.availableFromTurn === state.turn) {
      events.push({ kind: 'officer-returned', officerId: entry.officerId, factionId: entry.factionId });
    }
  }
  const { expectedIncome, isCostExceeded } = summarizeFaction(state, player, content);
  faction(state, player).gold += expectedIncome;
  for (const entry of state.factions) {
    if (entry.factionId !== player && !entry.isDefeated) {
      entry.gold += summarizeFaction(state, entry.factionId, content).expectedIncome;
    }
  }
  events.push({ kind: 'income-received', gold: expectedIncome, isReduced: isCostExceeded });
  if (dismissed) events.push({ kind: 'reserves-dismissed', troops: dismissed });
  triggerStory(step, content);
}

function replenishArmy(step: StrategyStep, factionId: string, content: GameContent) {
  const serving = step.state.officers.filter(entry => entry.factionId === factionId && entry.status === 'serving')
    .sort((first, second) => fullTroops(second, content) - fullTroops(first, content));
  return replenishOfficers(step, factionId, serving, content, false);
}

function recruit({ state, events }: StrategyStep, factionId: string, idle: OfficerState[], content: GameContent) {
  const serving = state.officers.filter(entry => entry.factionId === factionId && entry.status === 'serving');
  if (serving.length >= campaign(content).settings.enemyMaximumOfficers) return null;
  const [searcher] = idle.filter(({ locationProvinceId }) => {
    const { settled, roaming } = countTalents(state, locationProvinceId);
    return locationProvinceId !== '' && settled + roaming > 0;
  }).sort((first, second) => second.strategy.negotiation - first.strategy.negotiation);
  if (!searcher) return null;
  const found = recruitTalent(state, searcher.locationProvinceId, searcher, content);
  if (found) events.push({ kind: 'officer-joined', officerId: found.officerId, factionId });
  return searcher;
}

function mainArmy(state: StrategyState, factionId: string, content: GameContent) {
  return state.officers.filter(entry => entry.factionId === factionId && entry.status === 'serving')
    .sort((first, second) => fullTroops(second, content) - fullTroops(first, content))
    .slice(0, content.battleSettings.maximumUnitsPerSide);
}

function calculateReserveGold(state: StrategyState, factionId: string, content: GameContent) {
  const troops = mainArmy(state, factionId, content).reduce((sum, entry) => sum + fullTroops(entry, content), 0);
  return Math.ceil(calculateReplenishGold(troops, content, true) * campaign(content).settings.enemyGoldReserveShare);
}

function develop(state: StrategyState, factionId: string, idle: OfficerState[], points: number, reserve: number, content: GameContent) {
  const { settings } = campaign(content);
  const treasury = faction(state, factionId);
  const remaining = [...idle];
  let amount = 0;
  for (; points > 0 && remaining.length; points--) {
    const { power, totalCost } = summarizeFaction(state, factionId, content);
    const trainee = remaining.find(entry => entry.level < settings.maximumLevel);
    const isShortOfPower = power < totalCost * settings.enemyPowerTargetShare;
    const isConstructing = !trainee || isShortOfPower;
    const gold = isConstructing ? settings.constructionGold : settings.trainingGold;
    if (treasury.gold < gold + (isShortOfPower ? 0 : reserve)) break;
    const entry = isConstructing ?
      [...remaining].sort((first, second) => second.strategy.construction - first.strategy.construction)[0]! : trainee;
    remaining.splice(remaining.indexOf(entry), 1);
    treasury.gold -= gold;
    gainQuietly(state, [entry.officerId], isConstructing ? settings.civilExperience : settings.trainingExperience, content);
    if (!isConstructing) continue;
    const gained = calculateConstructionPower(entry, content);
    treasury.power += gained;
    amount += gained;
  }
  return amount;
}

function act(step: StrategyStep, factionId: string, content: GameContent) {
  const { state, events } = step;
  let { points } = calculateActionPoints(faction(state, factionId).power, content);
  if (replenishArmy(step, factionId, content)) points--;
  const reserve = calculateReserveGold(state, factionId, content);
  const canAfford = faction(state, factionId).gold >= reserve;
  const assault = canAfford ? planAssault(state, factionId, points, content) : null;
  const attackerIds = assault?.teams.flat() ?? [];
  points -= assault?.teams.length ?? 0;
  let idle = available(state, factionId).filter(entry => !attackerIds.includes(entry.officerId))
    .sort((first, second) => fullTroops(second, content) - fullTroops(first, content));
  const searcher = points > 0 ? recruit(step, factionId, idle, content) : null;
  if (searcher) {
    points--;
    idle = idle.filter(entry => entry !== searcher);
  }
  redeploy(state, factionId, idle, content);
  const amount = develop(state, factionId, idle.filter(entry => !entry.hasActed), points, reserve, content);
  if (amount) events.push({ kind: 'power-increased', factionId, officerId: null, amount });
  if (assault) invade(step, content, assault.target, factionId, assault.teams);
}

export function continueEnemies(step: StrategyStep, content: GameContent, engine: BattleEngine) {
  const { state } = step;
  fightOut(step, content, engine);
  while (state.phase === 'player-actions' && state.waitingEnemyFactionIds.length) {
    const factionId = state.waitingEnemyFactionIds.shift()!;
    if (faction(state, factionId).isDefeated) continue;
    act(step, factionId, content);
    fightOut(step, content, engine);
  }
  if (state.phase === 'player-actions') nextTurn(step, content);
}
