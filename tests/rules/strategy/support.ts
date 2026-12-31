import { readFileSync } from 'node:fs';
import type { GameContent } from '../../../source/contracts/content.ts';
import type { StrategyCommand, StrategyState } from '../../../source/contracts/strategy.ts';
import { battleEngine } from '../../../source/rules/battle/battle-engine.ts';
import { createStrategyEngine } from '../../../source/rules/strategy/strategy-engine.ts';

function read(name: string) {
  return JSON.parse(readFileSync(new URL('../../samples/content/' + name + '.json', import.meta.url), 'utf8'));
}

export const content: GameContent = {
  ...read('content'), battleSettings: read('battle-settings'), troopTypes: read('troop-types'),
  factions: read('factions'), characters: read('characters'),
  adventure: { settings: read('adventure-settings'), items: read('items'), personalSkills: read('personal-skills'),
    duelEnemies: read('duel-enemies'), dungeons: read('dungeons'), discoveries: read('discoveries'), pictures: read('pictures') },
  campaign: { settings: read('strategy-settings'), scenario: read('scenario'), events: read('story-events') }, wording: read('wording'),
};
export const engine = createStrategyEngine(battleEngine);
export const start = () => engine.createCampaign(content, 7).state;
export const officerId = 'oda-nobunaga';
export const attack = { kind: 'attack' as const, provinceId: 'mino', teams: [[officerId]] };
export const end = { kind: 'end-turn' } as const;
export const send = { kind: 'send-team' as const, teamIndex: 0, isDelegated: false };

export function march(state: StrategyState, data = content, command: StrategyCommand = attack) {
  return engine.applyCommand(engine.applyCommand(state, command, data).state, send, data).state;
}

export function gather(state: StrategyState, factionId: string, provinceId: string) {
  for (const entry of state.officers) {
    if (entry.factionId === factionId && entry.status === 'serving') entry.locationProvinceId = provinceId;
  }
  return state;
}

export function own(state: StrategyState, provinceId: string, factionId = 'oda') {
  state.provinces.find(entry => entry.provinceId === provinceId)!.factionId = factionId;
}

export function battleFor(state: StrategyState, data = content) {
  const placements = engine.suggestPlacements(state, state.pendingBattle!.playerSide, data);
  return battleEngine.createBattle(engine.createBattleSetup(state, placements, data), data);
}
