import type { GameContent } from '../../contracts/content.ts';
import type { CampaignOptions, CampaignScale, CampaignSimulation, PlayStyle, SimulationSteps } from '../../contracts/simulation.ts';
import type { StrategyEvent, StrategyState } from '../../contracts/strategy.ts';
import { battleEngine } from '../battle/battle-engine.ts';
import { duelEngine } from '../duel/duel-engine.ts';
import { createDungeonEngine } from '../dungeon/dungeon-engine.ts';
import { createStrategyEngine } from '../strategy/strategy-engine.ts';
import { createCampaignPlayer } from './campaign-player.ts';

const engine = createStrategyEngine(battleEngine);
const dungeonEngine = createDungeonEngine(duelEngine);
const initialSeed = 20261228;
const middleTurn = 20;

function playCampaign(content: GameContent, style: PlayStyle, seed: number) {
  const player = content.campaign!.scenario.playerFactionId;
  const chooseAction = createCampaignPlayer(engine, content, style);
  let state: StrategyState = engine.createCampaign(content, seed).state;
  const counts = { sieges: 0, conquests: 0, undefended: 0, rounds: 0, attacked: 0, held: 0, lost: 0, rivalSieges: 0, rivalConquests: 0 };
  const middle: { rivals: number; gold: number }[] = [];
  let lastConqueror = '';
  while (!state.outcome) {
    const { turn } = state;
    let events: StrategyEvent[];
    if (state.phase === 'dungeon') {
      const run = dungeonEngine.runAutomatically(dungeonEngine.startRun(engine.createDungeonSetup(state, content), content), content).state;
      ({ state, events } = engine.finishDungeon(state, run, content));
    } else {
      ({ state, events } = engine.applyCommand(state, chooseAction(state), content));
    }
    for (const event of events) {
      if (event.kind === 'attack-declared') {
        if (event.attackerFactionId === player) counts.sieges++;
        else if (event.defenderFactionId === player) counts.attacked++;
        else counts.rivalSieges++;
      } else if (event.kind === 'battle-resolved' && event.attackerFactionId === player) counts.rounds++;
      else if (event.kind === 'province-held' && event.factionId === player) counts.held++;
      else if (event.kind === 'province-taken') {
        if (event.factionId === player) {
          counts.conquests++;
          if (event.isUndefended) counts.undefended++;
        } else if (event.previousFactionId === player) {
          counts.lost++;
          lastConqueror = event.factionId;
        } else counts.rivalConquests++;
      }
    }
    if (state.turn !== turn && state.turn === middleTurn) {
      const rivals = state.factions.filter(entry => entry.factionId !== player && !entry.isDefeated);
      middle.push({ rivals: rivals.length, gold: rivals.reduce((sum, entry) => sum + entry.gold, 0) / rivals.length });
    }
  }
  const { reason, result } = state.outcome;
  return { ...counts, middle, reason, result, turn: state.turn, conqueror: reason === 'no-provinces' ? lastConqueror : '',
    provinces: state.provinces.filter(entry => entry.factionId === player).length,
    officers: state.officers.filter(entry => entry.factionId === player && entry.status === 'serving').length };
}

function measureScale(content: GameContent): CampaignScale {
  const { scenario } = content.campaign!;
  return {
    provinceCount: scenario.provinces.length,
    factionCount: scenario.startingFactions.length,
    officerCount: content.characters.length,
    unitsPerSide: content.battleSettings.maximumUnitsPerSide,
  };
}

export function* simulateCampaigns(
  content: GameContent, { style, gameCount }: CampaignOptions,
): SimulationSteps<CampaignSimulation> {
  if (!content.campaign) throw new Error('內容包沒有戰役，無法模擬');
  const results: ReturnType<typeof playCampaign>[] = [];
  for (let index = 0; index < gameCount; index++) {
    results.push(playCampaign(content, style, initialSeed + index));
    yield { finished: index + 1, total: gameCount };
  }
  const share = (count: number, total: number) => total ? count / total : 0;
  const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);
  const average = (values: number[]) => share(sum(values), values.length);
  const collect = (key: 'sieges' | 'conquests' | 'undefended' | 'rounds' | 'attacked' | 'held' | 'lost' | 'rivalSieges' | 'rivalConquests' | 'officers') =>
    results.map(entry => entry[key]);
  const ended = (reason: string) => results.filter(entry => entry.reason === reason);
  const won = results.filter(entry => entry.result === 'victory');
  const middle = results.flatMap(entry => entry.middle);
  const sieges = sum(collect('sieges'));
  const conquests = sum(collect('conquests'));
  return {
    style, gameCount, initialSeed, scale: measureScale(content),
    victory: { share: share(won.length, gameCount), averageTurn: average(won.map(entry => entry.turn)) },
    elimination: {
      share: share(ended('no-provinces').length, gameCount),
      averageTurn: average(ended('no-provinces').map(entry => entry.turn)),
      conquerors: content.factions.map(({ id }) =>
        ({ factionId: id, share: share(results.filter(entry => entry.conqueror === id).length, gameCount) }))
        .filter(entry => entry.share > 0),
    },
    timeLimit: {
      share: share(ended('time-limit').length, gameCount),
      averageProvinceCount: average(ended('time-limit').map(entry => entry.provinces)),
    },
    capture: {
      share: share(ended('officer-captured').length, gameCount),
      averageTurn: average(ended('officer-captured').map(entry => entry.turn)),
    },
    attacks: {
      successShare: share(conquests, sieges), undefendedShare: share(sum(collect('undefended')), conquests),
      averageRounds: share(sum(collect('rounds')), sieges), averagePerGame: average(collect('sieges')),
    },
    defenses: {
      successShare: share(sum(collect('held')), sum(collect('attacked'))),
      averagePerGame: average(collect('attacked')), averageLost: average(collect('lost')),
    },
    rivals: { averageAttacks: average(collect('rivalSieges')), averageConquests: average(collect('rivalConquests')) },
    middle: {
      turn: middleTurn, averageRivals: average(middle.map(entry => entry.rivals)), averageGold: average(middle.map(entry => entry.gold)),
    },
    averageOfficers: average(collect('officers')),
  };
}
