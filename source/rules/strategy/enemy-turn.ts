import type { BattleEngine } from '../../contracts/battle.ts';
import type { GameContent } from '../../contracts/content.ts';
import type { OfficerState, StrategyState, StrategyStep } from '../../contracts/strategy.ts';
import { finish } from './conquest.ts';
import { createBattleSetup, suggestPlacements } from './deployment.ts';
import { calculateActionPoints, calculateConstructionPower, calculateReplenishGold, summarizeFaction } from './economy.ts';
import { available, campaign, faction, fullTroops, strongest, targets } from './forces.ts';
import { replenishOfficers } from './replenishment.ts';
import { gainQuietly } from './experience.ts';
import { invade } from './invasion.ts';
import { resolve } from './resolution.ts';
import { countTalents, moveTalents, recruitTalent } from './talents.ts';
import { triggerStory } from './story.ts';

function nextTurn(step: StrategyStep, content: GameContent) {
  const { state, events } = step;
  const { settings, scenario } = campaign(content);
  const player = scenario.playerFactionId;
  if (state.turn >= settings.finalTurn) return finish(step, 'time-limit');
  state.turn++;
  moveTalents(state, content);
  state.phase = 'player-actions';
  state.actionPoints = calculateActionPoints(faction(state, player).power, content).points;
  state.scoutedProvinces = state.scoutedProvinces.filter(entry => entry.untilTurn >= state.turn);
  events.push({ kind: 'turn-started', turn: state.turn });
  for (const entry of state.officers) {
    if (entry.factionId === player) entry.hasActed = false;
    else if (entry.status === 'serving' && entry.availableFromTurn === state.turn) {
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
  triggerStory(step, content);
}

function chooseTarget(state: StrategyState, factionId: string, army: { strength: number }[], content: GameContent) {
  const { settings } = campaign(content);
  if (state.turn < settings.enemyFirstAttackTurn || !army.length) return null;
  let threshold = army.reduce((sum, entry) => sum + entry.strength, 0) * settings.enemyAttackStrengthShare;
  let target = null;
  for (const province of targets(state, factionId, content)) {
    const { strength } = summarizeFaction(state, province.factionId, content);
    if (strength < threshold) {
      threshold = strength;
      target = province;
    }
  }
  return target;
}

function replenishArmy(step: StrategyStep, factionId: string, content: GameContent) {
  const serving = step.state.officers.filter(entry => entry.factionId === factionId && entry.status === 'serving')
    .sort((first, second) => fullTroops(second, content) - fullTroops(first, content));
  return replenishOfficers(step, factionId, serving, content, false);
}

function recruit({ state, events }: StrategyStep, factionId: string, idle: OfficerState[], content: GameContent) {
  const serving = state.officers.filter(entry => entry.factionId === factionId && entry.status === 'serving');
  if (!idle.length || serving.length >= campaign(content).settings.enemyMaximumOfficers) return null;
  const province = state.provinces.find(({ provinceId, factionId: owner }) => {
    const { settled, roaming } = countTalents(state, provinceId);
    return owner === factionId && settled + roaming > 0;
  });
  if (!province) return null;
  const searcher = [...idle].sort((first, second) => second.strategy.negotiation - first.strategy.negotiation)[0]!;
  const found = recruitTalent(state, province.provinceId, searcher, content);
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

function canMarch(state: StrategyState, factionId: string, reserve: number, content: GameContent) {
  const army = mainArmy(state, factionId, content);
  const troops = army.reduce((sum, entry) => sum + (entry.availableFromTurn <= state.turn ? entry.troops : 0), 0);
  const capacity = army.reduce((sum, entry) => sum + fullTroops(entry, content), 0);
  return faction(state, factionId).gold >= reserve && troops >= capacity * campaign(content).settings.enemyMarchTroopShare;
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
  const army = strongest(state, factionId, content);
  const reserve = calculateReserveGold(state, factionId, content);
  const target = points > 0 && canMarch(state, factionId, reserve, content) ? chooseTarget(state, factionId, army, content) : null;
  const attackerIds = target ? army.map(entry => entry.officerId) : [];
  if (target) points--;
  let idle = available(state, factionId).filter(entry => !attackerIds.includes(entry.officerId))
    .sort((first, second) => fullTroops(second, content) - fullTroops(first, content));
  const searcher = points > 0 ? recruit(step, factionId, idle, content) : null;
  if (searcher) {
    points--;
    idle = idle.filter(entry => entry !== searcher);
  }
  const amount = develop(state, factionId, idle, points, reserve, content);
  if (amount) events.push({ kind: 'power-increased', factionId, officerId: null, amount });
  if (target) invade(step, content, target, factionId, attackerIds);
}

export function continueEnemies(step: StrategyStep, content: GameContent, engine: BattleEngine) {
  const { state } = step;
  while (!state.outcome && state.waitingEnemyFactionIds.length) {
    const factionId = state.waitingEnemyFactionIds.shift()!;
    if (faction(state, factionId).isDefeated) continue;
    act(step, factionId, content);
    if (state.phase === 'choosing-defenders') return;
    if (state.phase === 'battle') {
      const placements = suggestPlacements(state, 'attacker', content);
      let battle = engine.createBattle(createBattleSetup(state, placements, content), content);
      while (!battle.outcome) {
        battle = engine.applyCommand(battle, engine.chooseCommand(battle, content), content).state;
      }
      resolve(step, battle, content);
    }
  }
  if (!state.outcome) nextTurn(step, content);
}
