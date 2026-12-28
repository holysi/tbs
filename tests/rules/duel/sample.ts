import { readFileSync } from 'node:fs';
import type { AdventureContent, PersonalSkill } from '../../../source/contracts/adventure.ts';
import type { GameContent } from '../../../source/contracts/content.ts';
import type { DuelFighterSetup } from '../../../source/contracts/duel.ts';

function read(name: string) {
  return JSON.parse(readFileSync(new URL('../../samples/content/' + name + '.json', import.meta.url), 'utf8'));
}

export function sample(): GameContent & { adventure: AdventureContent } {
  return {
    ...read('content'), battleSettings: read('battle-settings'), characters: read('characters'),
    factions: read('factions'), troopTypes: read('troop-types'), campaign: null,
    adventure: {
      settings: { ...read('adventure-settings'), duelMissChance: 0, duelCriticalChance: 0,
        duelRandomMinimum: 1, duelRandomMaximum: 1 },
      items: read('items'), personalSkills: read('personal-skills'), duelEnemies: read('duel-enemies'),
      dungeons: read('dungeons'), discoveries: [], pictures: [],
    },
  };
}

export function fighter(fighterId: string, kind?: PersonalSkill['kind']): DuelFighterSetup {
  return {
    fighterId, name: fighterId, portrait: '', maximumHealth: 100, health: 100,
    wait: 10, attack: 20, defense: 0,
    skills: kind ? [{ kind, id: kind, name: kind, description: '', cooldown: 2, effect: 'slash',
      power: kind.startsWith('strike') ? 2 : 0.4 }] : [],
  };
}

export const medicine = { itemId: sample().adventure.items.find(item => item.effect.kind === 'heal-in-duel')!.id, count: 1 };
