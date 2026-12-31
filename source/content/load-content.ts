import type { AdventureContent } from '../contracts/adventure.ts';
import { adventureSettings, discoveryFields, dungeonFields, enemyFields, itemFields, personalSkill, picture, reference } from './adventure-fields.ts';
import { checkScenario } from './scenario.ts';
import { scenarioFields, strategySettings } from './strategy-fields.ts';
import { eventFields, resolveEvents } from './story-events.ts';
import type { ContentLoadResult, ContentProblem, GameContent, PlayableScenario } from '../contracts/content.ts';
import type { Scenario } from '../contracts/strategy.ts';
import { character, faction, manifest, settings, troopType } from './content-fields.ts';
import { isRecord, reporter, type Report } from './validation.ts';
import { checkWording } from './check-wording.ts';
import { worded } from './wording.ts';

export type ReadText = (path: string) => Promise<string>;

function entryName(value: unknown, index: number) {
  return isRecord(value) && typeof value.id === 'string' && value.id.trim() ? value.id : `第 ${index + 1} 筆`;
}

export async function loadContent(readText: ReadText): Promise<ContentLoadResult> {
  const problems: ContentProblem[] = [];
  let wording: Record<string, string> = {};
  const createReport = (file: string, entry: string) => reporter(problems, file, entry, { wording });

  async function read(file: string): Promise<unknown> {
    const report = createReport(file, '整份檔案');
    let text: string;
    try {
      text = await readText(file);
    } catch {
      report('檔案', '無法讀取檔案');
      return undefined;
    }
    try {
      return JSON.parse(text);
    } catch {
      report('格式', '不是合法的 JSON');
      return undefined;
    }
  }

  async function list<Value extends { id: string }>(file: string,
    parse: (value: unknown, report: Report, field: string) => Value | undefined): Promise<Value[]> {
    const data = await read(file);
    if (data === undefined) return [];
    if (!Array.isArray(data)) {
      createReport(file, '整份檔案')('格式', '必須是陣列');
      return [];
    }
    const entries = new Map<string, Value>();
    data.forEach((value: unknown, index) => {
      const report = createReport(file, entryName(value, index));
      const entry = parse(value, report, '');
      if (!entry) return;
      if (entries.has(entry.id)) report('id', '代號重複，保留第一筆');
      else entries.set(entry.id, entry);
    });
    return [...entries.values()];
  }

  const sentences = await read('wording.json');
  if (sentences !== undefined) wording = checkWording(sentences, problems);

  const metadata = await read('content.json');
  const description = metadata === undefined ? undefined :
    manifest(metadata, createReport('content.json', entryName(metadata, 0)), '');
  const usesAdventure = description?.usesAdventure ?? true;
  const configuration = await read('battle-settings.json');
  const reportSettings = createReport('battle-settings.json', '第 1 筆');
  let battleSettings = configuration === undefined ? undefined : settings(configuration, reportSettings, '');
  if (battleSettings && battleSettings.randomMaximum < battleSettings.randomMinimum) {
    reportSettings('randomMaximum', '亂數上限不可小於下限');
    battleSettings = undefined;
  }
  if (battleSettings && battleSettings.missChance + battleSettings.criticalChance > 1) {
    reportSettings('criticalChance', '落空和爆擊機率相加不可超過 1');
    battleSettings = undefined;
  }

  if (battleSettings && battleSettings.maximumUnitsPerSide > battleSettings.columnsPerRow * 2) {
    reportSettings('maximumUnitsPerSide', `每方最多 ${battleSettings.columnsPerRow * 2} 隊，超過前後兩排的站位格數`);
    battleSettings = undefined;
  }

  const factions = await list('factions.json', faction);
  const troopTypes = await list('troop-types.json', troopType);
  const factionIds = new Set(factions.map(entry => entry.id));
  const troopIds = new Set(troopTypes.map(entry => entry.id));
  for (const troop of troopTypes) {
    if (troop.strongAgainst !== '' && !troopIds.has(troop.strongAgainst)) {
      createReport('troop-types.json', troop.id)('strongAgainst', '相剋目標不存在，已取消相剋');
      troop.strongAgainst = '';
    }
  }

  const characters = (await list('characters.json', character)).filter(entry => {
    const report = createReport('characters.json', entry.id);
    const hasFaction = factionIds.has(entry.factionId);
    const hasTroop = troopIds.has(entry.troopTypeId);
    if (!hasFaction) report('factionId', '所屬勢力不存在');
    if (!hasTroop) report('troopTypeId', '指定兵種不存在');
    return hasFaction && hasTroop;
  });

  if (!troopTypes.length) createReport('troop-types.json', '整份檔案')('清單', '沒有可用兵種');
  if (!characters.length) createReport('characters.json', '整份檔案')('清單', worded('check-no-officers'));
  if (!usesAdventure) {
    for (const entry of characters) {
      if (entry.personalSkills.length) createReport('characters.json', entry.id)('personalSkills', '冒險系統已關閉，已略過個人技能');
      entry.personalSkills = [];
    }
  }
  async function loadAdventure(provinces: { id: string }[]): Promise<AdventureContent | null> {
    const file = 'adventure-settings.json';
    const report = createReport(file, '整份檔案');
    const data = await read(file);
    const settings = data === undefined ? undefined : adventureSettings(data, report, '');
    const items = await list('items.json', itemFields(troopIds));
    const personalSkills = await list('personal-skills.json', personalSkill);
    if (!items.length) createReport('items.json', '整份檔案')('清單', '沒有可用道具');
    if (!personalSkills.length) createReport('personal-skills.json', '整份檔案')('清單', '沒有可用個人技能');
    if (!settings || !items.length || !personalSkills.length) return null;
    if (settings.duelMissChance + settings.duelCriticalChance > 1 ||
        settings.duelRandomMinimum > settings.duelRandomMaximum || settings.duelBaseWait <= 9 * settings.duelWaitPerSpeed) {
      report('個人戰', '命中機率、亂數範圍或待機時間不合法');
      return null;
    }
    if (settings.acquaintanceFamiliarity >= settings.trustFamiliarity ||
        settings.trustFamiliarity >= settings.bondFamiliarity || settings.bondFamiliarity > settings.maximumFamiliarity) {
      report('bondFamiliarity', '相識、信賴、羈絆的熟悉度必須依序遞增，且不可超過熟悉度上限');
      return null;
    }
    const skill = reference(personalSkills, '個人技能不存在');
    for (const entry of characters) {
      const report = createReport('characters.json', entry.id);
      const seen = new Set<string>();
      entry.personalSkills = entry.personalSkills.filter(({ personalSkillId }, index) => {
        const field = 'personalSkills.' + (index + 1) + '.personalSkillId';
        if (!skill(personalSkillId, report, field)) return false;
        if (seen.has(personalSkillId)) {
          report(field, '已略過重複技能');
          return false;
        }
        seen.add(personalSkillId);
        return true;
      });
    }
    const duelEnemies = await list('duel-enemies.json', enemyFields(skill));
    const province = reference(provinces, worded('check-missing-land'));
    const item = reference(items, '道具不存在');
    const dungeons = await list('dungeons.json', dungeonFields(province, reference(duelEnemies, '敵人不存在'), item));
    const pictures = await list('pictures.json', picture);
    return { settings, items, personalSkills, duelEnemies, dungeons, discoveries: [], pictures };
  }

  async function loadDiscoveries(folder: string, scenario: Scenario, shared: AdventureContent): Promise<AdventureContent> {
    const owned = new Set(scenario.provinces.map(({ id }) => id));
    const dungeons = shared.dungeons.filter(({ provinceId }) => owned.has(provinceId));
    const parse = discoveryFields(reference(scenario.provinces, worded('check-missing-land')),
      reference(dungeons, worded('check-missing-dungeon')), reference(shared.items, '道具不存在'));
    const groups = await list(folder + 'discoveries.json', (value, notify, field) => {
      const group = parse(value, notify, field);
      return group && { id: group.provinceId, group };
    });
    return { ...shared, dungeons, discoveries: groups.map(entry => entry.group) };
  }

  function listFolders(names: string[]) {
    const report = createReport('content.json', description?.id ?? '整份檔案');
    return names.filter((name, index) => {
      if (names.indexOf(name) === index) return true;
      report(`scenarios.${index + 1}`, `劇本 ${name} 重複，已略過`);
      return false;
    });
  }

  async function loadScenarios(names: string[]): Promise<PlayableScenario[]> {
    const configuration = await read('strategy-settings.json');
    const drafts = [];
    for (const name of ['', ...listFolders(names)]) {
      const folder = name && `scenarios/${name}/`;
      const data = await read(folder + 'scenario.json');
      const report = createReport(folder + 'scenario.json', entryName(data, 0));
      const scenario = data === undefined ? undefined : scenarioFields(data, report, '');
      if (scenario && name && scenario.id !== name) report('id', '劇本代號必須和資料夾名稱相同');
      else if (scenario) drafts.push({ folder, scenario, report });
    }
    const reportSettings = createReport('strategy-settings.json', '第 1 筆');
    const settings = configuration === undefined ? undefined :
      strategySettings(configuration, reportSettings, '');
    if (settings && settings.maximumActionPoints < settings.baseActionPoints) {
      reportSettings('maximumActionPoints', '行動點上限不能小於基礎行動點');
      return [];
    }
    if (settings && !troopIds.has(settings.garrisonTroopTypeId)) {
      reportSettings('garrisonTroopTypeId', '守備隊兵種不存在');
      return [];
    }
    const characterIds = new Set(characters.map(character => character.id));
    const known = new Set<string>();
    const playable = drafts.filter(({ scenario, report }) => {
      if (!checkScenario(scenario, factionIds, characterIds, troopIds, report)) return false;
      if (known.has(scenario.id)) {
        report('id', '劇本代號重複，已略過');
        return false;
      }
      known.add(scenario.id);
      return true;
    });
    if (!settings || !playable.length) return [];
    const shared = usesAdventure ? await loadAdventure(drafts.flatMap(({ scenario }) => scenario.provinces)) : null;
    const scenarios = [];
    for (const { folder, scenario } of playable) {
      const provinces = new Set(scenario.provinces.map(province => province.id));
      const adventure = shared && await loadDiscoveries(folder, scenario, shared);
      const file = folder + 'story-events.json';
      const events = await list(file, eventFields(provinces, characterIds, adventure, usesAdventure));
      scenarios.push({ campaign: { settings, scenario, events: resolveEvents(events, problems, file) }, adventure });
    }
    return scenarios;
  }

  if (!description || !battleSettings || !troopTypes.length || !characters.length) return { content: null, problems };
  const scenarios = await loadScenarios(description.scenarios);
  const content: GameContent = {
    id: description.id, name: description.name, formatVersion: description.formatVersion, revision: description.revision,
    battleSettings, factions, troopTypes, characters,
    campaign: scenarios[0]?.campaign ?? null, adventure: scenarios[0]?.adventure ?? null, wording,
  };
  if (description.scenarios.length) content.scenarios = scenarios;
  return { content, problems };
}
