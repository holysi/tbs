import type { BattleEngine } from '../../contracts/battle.ts';
import type { GameContent } from '../../contracts/content.ts';
import type { OfficerState, StrategyState, StrategyStep } from '../../contracts/strategy.ts';
import { finish } from './conquest.ts';
import { createBattleSetup, suggestPlacements } from './deployment.ts';
import { calculateActionPoints, calculateConstructionPower, calculateReplenishGold, summarizeFaction } from './economy.ts';
import { available, campaign, faction, fullTroops, strongest, targets } from './forces.ts';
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

function replenishArmy({ state, events }: StrategyStep, factionId: string, content: GameContent) {
  const { replenishGoldPerPurchase, replenishTroopsPerPurchase } = campaign(content).settings;
  const treasury = faction(state, factionId);
  const serving = state.officers.filter(entry => entry.factionId === factionId && entry.status === 'serving')
    .sort((first, second) => fullTroops(second, content) - fullTroops(first, content));
  let totalTroops = 0;
  let totalGold = 0;
  for (const entry of serving) {
    const affordable = replenishGoldPerPurchase === 0 ? Infinity :
      Math.floor(treasury.gold / replenishGoldPerPurchase) * replenishTroopsPerPurchase;
    const troops = Math.max(0, Math.min(fullTroops(entry, content) - entry.troops, affordable));
    if (!troops) continue;
    const gold = calculateReplenishGold(troops, content);
    entry.troops += troops;
    treasury.gold -= gold;
    totalTroops += troops;
    totalGold += gold;
  }
  if (!totalTroops) return false;
  events.push({ kind: 'troops-replenished', factionId, officerId: null, troops: totalTroops, gold: totalGold });
  return true;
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

function improve(state: StrategyState, entry: OfficerState, content: GameContent) {
  const { settings } = campaign(content);
  const treasury = faction(state, entry.factionId);
  const { isCostExceeded } = summarizeFaction(state, entry.factionId, content);
  const isConstructing = isCostExceeded || entry.level >= settings.maximumLevel;
  const gold = isConstructing ? settings.constructionGold : settings.trainingGold;
  if (treasury.gold < gold) return null;
  treasury.gold -= gold;
  gainQuietly(state, [entry.officerId], isConstructing ? settings.civilExperience : settings.trainingExperience, content);
  if (!isConstructing) return 0;
  const power = calculateConstructionPower(entry, content);
  treasury.power += power;
  return power;
}

function act(step: StrategyStep, factionId: string, content: GameContent) {
  const { state, events } = step;
  let { points } = calculateActionPoints(faction(state, factionId).power, content);
  if (replenishArmy(step, factionId, content)) points--;
  const army = strongest(state, factionId, content);
  const target = points > 0 ? chooseTarget(state, factionId, army, content) : null;
  const attackerIds = target ? army.map(entry => entry.officerId) : [];
  if (target) points--;
  let idle = available(state, factionId).filter(entry => !attackerIds.includes(entry.officerId))
    .sort((first, second) => first.level - second.level);
  const searcher = points > 0 ? recruit(step, factionId, idle, content) : null;
  if (searcher) {
    points--;
    idle = idle.filter(entry => entry !== searcher);
  }
  let amount = 0;
  for (const entry of idle.slice(0, points)) {
    const power = improve(state, entry, content);
    if (power === null) break;
    amount += power;
  }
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
