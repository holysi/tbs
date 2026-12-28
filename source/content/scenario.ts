import type { Scenario } from '../contracts/strategy.ts';
import type { Report } from './validation.ts';

export function checkScenario(scenario: Scenario, factionIds: Set<string>, characterIds: Set<string>,
  troopIds: Set<string>, report: Report) {
  let valid = true;
  function reject(field: string, message: string) {
    report(field, message);
    valid = false;
  }

  const provinces = new Map(scenario.provinces.map(province => [province.id, province]));
  if (provinces.size < 2) reject('provinces', '至少需要兩個領國');
  scenario.provinces.forEach((province, index) => {
    const field = `provinces.${index + 1}`;
    if (provinces.get(province.id) !== province) reject(field + '.id', '領國代號重複');
    province.neighborIds.forEach((neighbor, position) => {
      const path = `${field}.neighborIds.${position + 1}`;
      const other = provinces.get(neighbor);
      if (!other) reject(path, '相鄰領國不存在');
      else if (neighbor === province.id) reject(path, '不可與自己相鄰');
      else if (!other.neighborIds.includes(province.id)) reject(path, '領國必須互相鄰接');
    });
  });
  const visited = new Set(scenario.provinces.slice(0, 1).map(province => province.id));
  for (const province of visited) {
    for (const neighbor of provinces.get(province)?.neighborIds ?? []) visited.add(neighbor);
  }
  if (visited.size !== provinces.size) reject('provinces', '所有領國必須連通');

  const starting = new Set<string>();
  const occupied = new Set<string>();
  const assigned = new Set<string>();
  scenario.startingFactions.forEach((faction, index) => {
    const field = `startingFactions.${index + 1}`;
    if (!factionIds.has(faction.factionId)) reject(field + '.factionId', '勢力不存在');
    if (starting.has(faction.factionId)) reject(field + '.factionId', '起始勢力重複');
    starting.add(faction.factionId);
    faction.provinceIds.forEach((province, position) => {
      const path = `${field}.provinceIds.${position + 1}`;
      if (!provinces.has(province)) reject(path, '領國不存在');
      if (occupied.has(province)) reject(path, '領國重複分配');
      occupied.add(province);
    });
    faction.characterIds = faction.characterIds.filter((character, position) => {
      const path = `${field}.characterIds.${position + 1}`;
      if (!characterIds.has(character)) {
        report(path, `武將 ${character} 不存在，已略過`);
        return false;
      }
      if (assigned.has(character)) reject(path, '武將重複分配');
      assigned.add(character);
      return true;
    });
  });
  if (!starting.has(scenario.playerFactionId)) reject('playerFactionId', '玩家勢力不是起始勢力');
  for (const province of provinces.keys()) {
    if (!occupied.has(province)) reject('startingFactions', `領國 ${province} 未分配`);
  }
  const locations = new Set<string>();
  const pools = scenario.talentPools;
  function talents(ids: string[], field: string) {
    return ids.filter((id, index) => {
      const path = field + '.' + (index + 1);
      if (!characterIds.has(id)) report(path, '武將不存在，已略過');
      else if (assigned.has(id)) report(path, '武將已分配，已略過');
      else {
        assigned.add(id);
        return true;
      }
      return false;
    });
  }
  pools.settled = pools.settled.filter((group, index) => {
    const field = 'talentPools.settled.' + (index + 1);
    if (!provinces.has(group.provinceId)) report(field + '.provinceId', '領國不存在，已略過');
    else if (locations.has(group.provinceId)) report(field + '.provinceId', '領國重複，已略過');
    else {
      locations.add(group.provinceId);
      group.characterIds = talents(group.characterIds, field + '.characterIds');
      return true;
    }
    return false;
  });
  pools.roamingCharacterIds = talents(pools.roamingCharacterIds, 'talentPools.roamingCharacterIds');
  const officers = new Set(characterIds);
  scenario.anonymousOfficers = scenario.anonymousOfficers.filter(officer => {
    const field = `anonymousOfficers.${officer.id}`;
    if (officers.has(officer.id)) report(field + '.id', '武將代號重複');
    else if (!starting.has(officer.factionId)) report(field + '.factionId', '所屬不是起始勢力');
    else if (!troopIds.has(officer.troopTypeId)) report(field + '.troopTypeId', '兵種不存在');
    else {
      officers.add(officer.id);
      return true;
    }
    return false;
  });
  return valid;
}
