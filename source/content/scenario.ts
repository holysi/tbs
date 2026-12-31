import type { Scenario } from '../contracts/strategy.ts';
import type { Report } from './validation.ts';
import { worded, type Message } from './wording.ts';

export function checkScenario(scenario: Scenario, factionIds: Set<string>, characterIds: Set<string>,
  troopIds: Set<string>, report: Report) {
  let valid = true;
  function reject(field: string, message: Message) {
    report(field, message);
    valid = false;
  }

  const provinces = new Map(scenario.provinces.map(province => [province.id, province]));
  if (provinces.size < 2) reject('provinces', worded('check-land-count'));
  scenario.provinces.forEach((province, index) => {
    const field = `provinces.${index + 1}`;
    if (provinces.get(province.id) !== province) reject(field + '.id', worded('check-land-repeated'));
    province.neighborIds.forEach((neighbor, position) => {
      const path = `${field}.neighborIds.${position + 1}`;
      const other = provinces.get(neighbor);
      if (!other) reject(path, worded('check-neighbor-missing'));
      else if (neighbor === province.id) reject(path, '不可與自己相鄰');
      else if (!other.neighborIds.includes(province.id)) reject(path, worded('check-neighbor-mutual'));
    });
  });
  const visited = new Set(scenario.provinces.slice(0, 1).map(province => province.id));
  for (const province of visited) {
    for (const neighbor of provinces.get(province)?.neighborIds ?? []) visited.add(neighbor);
  }
  if (visited.size !== provinces.size) reject('provinces', worded('check-land-connected'));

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
      if (!provinces.has(province)) reject(path, worded('check-missing-land'));
      if (occupied.has(province)) reject(path, worded('check-land-assigned-twice'));
      occupied.add(province);
    });
    faction.characterIds = faction.characterIds.filter((character, position) => {
      const path = `${field}.characterIds.${position + 1}`;
      if (!characterIds.has(character)) {
        report(path, worded('check-officer-id-skipped', { id: character }));
        return false;
      }
      if (assigned.has(character)) reject(path, worded('check-officer-assigned-twice'));
      assigned.add(character);
      return true;
    });
  });
  if (!starting.has(scenario.playerFactionId)) reject('playerFactionId', '玩家勢力不是起始勢力');
  for (const province of provinces.keys()) {
    if (!occupied.has(province)) reject('startingFactions', worded('check-land-unassigned', { id: province }));
  }
  const { provinceIds, protectedOfficerIds } = scenario.goals ?? { provinceIds: [], protectedOfficerIds: [] };
  const playerFaction = scenario.startingFactions.find(faction => faction.factionId === scenario.playerFactionId);
  provinceIds.forEach((province, index) => {
    const path = `goals.provinceIds.${index + 1}`;
    if (!provinces.has(province)) reject(path, worded('check-missing-land'));
    if (provinceIds.indexOf(province) !== index) reject(path, '目標重複');
  });
  if (provinceIds.length && provinceIds.every(province => playerFaction?.provinceIds.includes(province))) {
    reject('goals.provinceIds', '開局時就已達成目標');
  }
  protectedOfficerIds.forEach((officer, index) => {
    const path = `goals.protectedOfficerIds.${index + 1}`;
    if (!playerFaction?.characterIds.includes(officer)) reject(path, worded('check-protected-officer', { id: officer }));
    if (protectedOfficerIds.indexOf(officer) !== index) reject(path, '指定的對象重複');
  });
  const locations = new Set<string>();
  const pools = scenario.talentPools;
  function talents(ids: string[], field: string) {
    return ids.filter((id, index) => {
      const path = field + '.' + (index + 1);
      if (!characterIds.has(id)) report(path, worded('check-officer-skipped'));
      else if (assigned.has(id)) report(path, worded('check-officer-assigned-skipped'));
      else {
        assigned.add(id);
        return true;
      }
      return false;
    });
  }
  pools.settled = pools.settled.filter((group, index) => {
    const field = 'talentPools.settled.' + (index + 1);
    if (!provinces.has(group.provinceId)) report(field + '.provinceId', worded('check-land-skipped'));
    else if (locations.has(group.provinceId)) report(field + '.provinceId', worded('check-land-repeated-skipped'));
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
    if (officers.has(officer.id)) report(field + '.id', worded('check-officer-repeated'));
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
