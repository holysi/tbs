import { inspectProvince } from './scouting.ts';
import { listPersonalSkills } from './personal-skills.ts';
import { gainExperience } from './experience.ts';
import { applyAdventure } from './adventure-commands.ts';
import { calculateAbilities } from './inventory.ts';
import { calculateExplorationChance, createDungeonSetup, finishDungeon } from './exploration.ts';
import { listPermitObstacles, triggerPermits } from './permits.ts';
import type { BattleEngine } from '../../contracts/battle.ts';
import type { StrategyEngine, StrategyStep } from '../../contracts/strategy.ts';
import { checkCommand } from './commands.ts';
import { conquer } from './conquest.ts';
import { describeFighter } from './garrison.ts';
import { summarizeProvince } from './provinces.ts';
import { applyRetreat, listRetreatProvinceIds, suggestRetreat } from './retreat.ts';
import { beginSiege, calculateSiegeLimit, endSiege, fightAutomatically, finishRound, sendTeams, splitTeams, viewSiege } from './siege.ts';
import { listStationable, sendToStation, settle } from './stationing.ts';
import { createCampaign } from './create-campaign.ts';
import { createBattleSetup, suggestPlacements } from './deployment.ts';
import { calculateActionPoints, calculateConstructionPower, calculateTroopLimit, calculateOfficerCost, calculatePersuasionGold, summarizeFaction } from './economy.ts';
import { continueEnemies } from './enemy-turn.ts';
import { attackersOf, available, calculateOfficerStrength, campaign, faction, officer, readyOfficers, targets } from './forces.ts';
import { invade } from './invasion.ts';
import { calculateTalentChance, countTalents, searchTalent } from './talents.ts';
import { planReplenishment, quoteReplenishment, replenish } from './replenishment.ts';

export function createStrategyEngine(battleEngine: BattleEngine): StrategyEngine {
  return {
    calculateActionPoints, calculateTroopLimit, inspectProvince,
    calculateAbilities, calculateExplorationChance, createDungeonSetup, finishDungeon,
    createCampaign, checkCommand, createBattleSetup, suggestPlacements, calculateOfficerCost,
    calculatePersuasionGold, quoteReplenishment, summarizeFaction, summarizeProvince, viewSiege,
    listRetreatProvinceIds, suggestRetreat, suggestTeams: splitTeams, listStationableProvinceIds: listStationable,
    calculateOfficerStrength, calculateConstructionPower, planReplenishment, listPermitObstacles,
    calculateTalentChance, countTalents, listPersonalSkills,
    listDelegableDungeonIds(state, content) {
      const player = campaign(content).scenario.playerFactionId;
      return (content.adventure?.dungeons ?? []).filter(({ id, provinceId }) =>
        state.knownDungeonIds.includes(id) && state.clearedDungeonIds.includes(id) &&
        state.provinces.some(entry => entry.provinceId === provinceId && entry.factionId === player)).map(entry => entry.id);
    },
    listBattleOfficers(state, content) {
      const { attackerIds, defenderIds } = state.pendingBattle ?? { attackerIds: [], defenderIds: [] };
      return [...attackerIds, ...defenderIds].map(id => describeFighter(state, id, content));
    },
    listAttackerIds(state, provinceId, content) {
      return attackersOf(state, campaign(content).scenario.playerFactionId, provinceId, content).map(entry => entry.officerId);
    },
    listDefenderChoices(state, content) {
      return readyOfficers(state, campaign(content).scenario.playerFactionId)
        .filter(entry => entry.locationProvinceId === state.pendingBattle?.provinceId)
        .map(entry => ({ officerId: entry.officerId, needsTroops: entry.troops === 0 }))
        .sort((first, second) => Number(first.needsTroops) - Number(second.needsTroops));
    },
    listAvailableOfficerIds(state, factionId) {
      return available(state, factionId).map(entry => entry.officerId);
    },
    calculateSiegeLimit,
    listAttackableProvinceIds(state, content) {
      return targets(state, campaign(content).scenario.playerFactionId, content).map(entry => entry.provinceId);
    },
    finishBattle(previous, battle, content) {
      const step: StrategyStep = { state: structuredClone(previous), events: [] };
      finishRound(step, battle, content);
      if (previous.pendingBattle?.playerSide === 'defender') continueEnemies(step, content, battleEngine);
      return step;
    },
    applyCommand(previous, command, content) {
      const check = checkCommand(previous, command, content);
      if (!check.isAllowed) throw new Error(check.reason);
      const state = structuredClone(previous);
      const step: StrategyStep = { state, events: [] };
      const { scenario, settings } = campaign(content);
      const factionId = scenario.playerFactionId;
      const player = faction(state, factionId);
      if (command.kind === 'end-turn') {
        triggerPermits(step, content);
        state.waitingEnemyFactionIds = state.factions.filter(entry =>
          entry.factionId !== factionId && !entry.isDefeated).map(entry => entry.factionId);
        continueEnemies(step, content, battleEngine);
      } else if (command.kind === 'choose-defenders') {
        beginSiege(step, command.teams, content);
      } else if (command.kind === 'abandon-province') {
        conquer(step, content, true, state.pendingBattle!.attackerTeams[0]!.officerIds);
        continueEnemies(step, content, battleEngine);
      } else if (command.kind === 'send-team') {
        const { playerSide } = state.pendingBattle!;
        sendTeams(step, content, command.teamIndex);
        if (command.isDelegated) {
          fightAutomatically(step, content, battleEngine);
          if (playerSide === 'defender') continueEnemies(step, content, battleEngine);
        }
      } else if (command.kind === 'withdraw') {
        endSiege(step);
      } else if (command.kind === 'retreat') {
        applyRetreat(step, state.pendingRetreat!, command.choices);
        state.pendingRetreat = null;
        state.phase = 'player-actions';
        continueEnemies(step, content, battleEngine);
      } else if (command.kind === 'station') {
        sendToStation(step, command.officerIds, command.provinceId);
      } else if (command.kind === 'replenish') {
        const { officerId, troops } = command;
        const quote = quoteReplenishment(state, officerId, troops, content);
        replenish(state, { officerId, ...quote });
        step.events.push({ kind: 'troops-replenished', factionId, officerId, ...quote, isEmergency: state.phase === 'choosing-defenders' });
      } else if (command.kind === 'scout') {
        const { provinceId } = command;
        const untilTurn = state.turn + settings.scoutingTurns - 1;
        state.actionPoints--;
        player.gold -= settings.scoutingGold;
        state.scoutedProvinces.push({ provinceId, untilTurn });
        step.events.push({ kind: 'province-scouted', provinceId, untilTurn, gold: settings.scoutingGold });
      } else if (command.kind === 'search-talent') {
        searchTalent(step, command.provinceId, command.officerId, content);
      } else if (command.kind === 'attack') {
        state.actionPoints -= command.teams.length;
        state.siegesThisTurn++;
        const target = state.provinces.find(entry => entry.provinceId === command.provinceId)!;
        invade(step, content, target, factionId, command.teams);
      } else if (command.kind === 'train' || command.kind === 'construct' || command.kind === 'persuade') {
        const { officerId } = command;
        const entry = officer(state, officerId);
        state.actionPoints--;
        entry.hasActed = true;
        if (command.kind === 'train') {
          player.gold -= settings.trainingGold;
          step.events.push({ kind: 'officer-trained', officerId, gold: settings.trainingGold });
          gainExperience(step, entry, settings.trainingExperience, content);
        } else if (command.kind === 'construct') {
          const amount = calculateConstructionPower(entry, content);
          player.gold -= settings.constructionGold;
          player.power += amount;
          step.events.push({ kind: 'power-increased', factionId, officerId, amount });
        } else {
          const captive = officer(state, command.captiveId);
          player.gold -= calculatePersuasionGold(entry, content);
          captive.status = 'serving';
          settle(state, captive, [], content);
          captive.hasActed = true;
          captive.availableFromTurn = state.turn;
          captive.troops = Math.floor(captive.troopLimit * settings.recruitTroopShare);
          step.events.push({ kind: 'officer-joined', officerId: captive.officerId, factionId });
        }
      } else applyAdventure(step, command, content);
      if (command.kind === 'construct' || command.kind === 'persuade' ||
          command.kind === 'explore' || command.kind === 'search-talent') {
        gainExperience(step, officer(state, command.officerId), settings.civilExperience, content);
      }
      return step;
    },
  };
}
