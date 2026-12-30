import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type {
  BattleSettings,
  Character,
  Faction,
  GameContent,
  TroopType,
} from '../../../source/contracts/content.ts';
import type { AdventureContent } from '../../../source/contracts/adventure.ts';
import type { Scenario, StoryEvent, StrategySettings } from '../../../source/contracts/strategy.ts';

const projectFolder = fileURLToPath(new URL('../../..', import.meta.url));
const contentFolder = join(projectFolder, 'tests', 'samples', 'content');

function readJsonFile<Value>(fileName: string): Value {
  const rawText = readFileSync(join(contentFolder, fileName), 'utf8');
  return JSON.parse(rawText) as Value;
}

export function loadSampleContent(): GameContent {
  const manifest = readJsonFile<{ id: string; name: string; formatVersion: number }>('content.json');
  const battleSettings = readJsonFile<BattleSettings>('battle-settings.json');
  const factions = readJsonFile<Faction[]>('factions.json');
  const troopTypes = readJsonFile<TroopType[]>('troop-types.json');
  const characters = readJsonFile<Character[]>('characters.json');
  return {
    id: manifest.id,
    name: manifest.name,
    formatVersion: manifest.formatVersion,
    revision: 1,
    wording: readJsonFile<Record<string, string>>('wording.json'),
    battleSettings,
    factions,
    troopTypes,
    characters,
    campaign: {
      settings: readJsonFile<StrategySettings>('strategy-settings.json'),
      scenario: readJsonFile<Scenario>('scenario.json'),
      events: readJsonFile<StoryEvent[]>('story-events.json'),
    },
    adventure: {
      settings: readJsonFile<AdventureContent['settings']>('adventure-settings.json'),
      items: readJsonFile<AdventureContent['items']>('items.json'),
      personalSkills: readJsonFile<AdventureContent['personalSkills']>('personal-skills.json'),
      duelEnemies: readJsonFile<AdventureContent['duelEnemies']>('duel-enemies.json'),
      dungeons: readJsonFile<AdventureContent['dungeons']>('dungeons.json'),
      discoveries: readJsonFile<AdventureContent['discoveries']>('discoveries.json'),
      pictures: readJsonFile<AdventureContent['pictures']>('pictures.json'),
    },
  };
}

export function loadInvasionContent(): GameContent {
  const content = loadSampleContent();
  const campaign = content.campaign!;
  campaign.settings.enemyFirstAttackTurn = 1;
  campaign.settings.enemyAttackStrengthShare = 100;
  for (const province of campaign.scenario.provinces) {
    if (province.id === 'owari') province.neighborIds = ['mikawa'];
    if (province.id === 'mino') province.neighborIds = ['omi'];
    if (province.id === 'mikawa') province.neighborIds = ['owari', 'suruga'];
  }
  return content;
}

export function readSamplePracticeRosterText(): string {
  return readFileSync(join(contentFolder, 'practice-battle.json'), 'utf8');
}
