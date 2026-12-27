import type { BattlePosition, BattleSetup, BattleSide, BattleState } from '../../../source/contracts/battle.ts';
import type { GameContent, TroopType } from '../../../source/contracts/content.ts';
import type {
  FactionState,
  FactionSummary,
  OfficerPlacement,
  OfficerState,
  ProvinceState,
  StrategyCheck,
  StrategyCommand,
  StrategyEngine,
  StrategyEvent,
  StrategyState,
  StrategyStep,
} from '../../../source/contracts/strategy.ts';

function requireCampaign(content: GameContent) {
  if (content.campaign === null) {
    throw new Error('缺少戰略內容資料，無法執行戰略規則');
  }
  return content.campaign;
}

function findTroopType(content: GameContent, troopTypeId: string): TroopType | undefined {
  return content.troopTypes.find((entry) => entry.id === troopTypeId);
}

function calculateOfficerStrength(officer: OfficerState, content: GameContent): number {
  const troopType = findTroopType(content, officer.troopTypeId);
  if (troopType === undefined || officer.troops <= 0) return 0;
  const bonus = content.battleSettings.abilityBonusPerPoint;
  const attackScore =
    troopType.attackAbility === 'intellect'
      ? officer.abilities.intellect
      : officer.abilities.attack;
  const effectiveAttack = troopType.attack * (1 + attackScore * bonus);
  const effectiveDefense = troopType.defense * (1 + officer.abilities.defense * bonus);
  return Math.round(officer.troops * (effectiveAttack + effectiveDefense));
}

function cloneState(state: StrategyState): StrategyState {
  return structuredClone(state);
}

function listAvailableForFaction(state: StrategyState, factionId: string): OfficerState[] {
  return state.officers.filter(
    (officer) =>
      officer.factionId === factionId &&
      officer.status === 'serving' &&
      officer.troops > 0 &&
      officer.availableFromTurn <= state.turn &&
      !officer.hasActed,
  );
}

function suggestForIds(
  officerIds: string[],
  officers: OfficerState[],
  content: GameContent,
): OfficerPlacement[] {
  const columnsPerRow = content.battleSettings.columnsPerRow;
  const occupied = new Set<string>();
  const placements: OfficerPlacement[] = [];

  for (const officerId of officerIds) {
    const officer = officers.find((entry) => entry.officerId === officerId);
    if (officer === undefined) continue;
    const troopType = findTroopType(content, officer.troopTypeId);
    const preferredRow = troopType?.attackReach === 'front' ? 'front' : 'back';
    const fallbackRow = preferredRow === 'front' ? 'back' : 'front';
    let chosen: BattlePosition | null = null;
    for (const row of [preferredRow, fallbackRow] as const) {
      for (let column = 0; column < columnsPerRow; column += 1) {
        const key = `${row}:${column}`;
        if (!occupied.has(key)) {
          occupied.add(key);
          chosen = { row, column };
          break;
        }
      }
      if (chosen !== null) break;
    }
    if (chosen !== null) {
      placements.push({ officerId, position: chosen });
    }
  }
  return placements;
}

export type FakeStrategyHooks = {
  enemyAttackOnEndTurn?: boolean;
  secondEnemyAttackAfterDefense?: boolean;
  failCommandMessage?: string;
};

export function createFakeStrategyEngine(hooks: FakeStrategyHooks = {}): StrategyEngine {
  let triggeredSecondAttack = false;

  const engine: StrategyEngine = {
    createCampaign(content: GameContent, seed: number): StrategyStep {
      const campaign = requireCampaign(content);
      const { scenario, settings, events: storyEvents } = campaign;
      const factions: FactionState[] = scenario.startingFactions.map((entry) => ({
        factionId: entry.factionId,
        power: entry.power,
        gold: entry.gold,
        isDefeated: false,
      }));
      const provinces: ProvinceState[] = [];
      for (const entry of scenario.startingFactions) {
        for (const provinceId of entry.provinceIds) {
          provinces.push({ provinceId, factionId: entry.factionId });
        }
      }

      const assignedCharacterIds = new Map<string, string>();
      for (const entry of scenario.startingFactions) {
        for (const characterId of entry.characterIds) {
          assignedCharacterIds.set(characterId, entry.factionId);
        }
      }

      const officers: OfficerState[] = content.characters.map((character) => {
        const ownerFactionId = assignedCharacterIds.get(character.id) ?? '';
        return {
          officerId: character.id,
          name: character.name,
          isAnonymous: false,
          factionId: ownerFactionId,
          originalFactionId: ownerFactionId,
          status: ownerFactionId === '' ? 'absent' : 'serving',
          troopTypeId: character.troopTypeId,
          abilities: { ...character.abilities },
          strategy: { ...character.strategy },
          growthAbilities: [...character.growthAbilities],
          level: 1,
          experience: 0,
          troops: character.startingTroopLimit,
          troopLimit: character.startingTroopLimit,
          hasActed: false,
          availableFromTurn: 1,
        };
      });

      for (const anonymous of scenario.anonymousOfficers) {
        officers.push({
          officerId: anonymous.id,
          name: anonymous.name,
          isAnonymous: true,
          factionId: anonymous.factionId,
          originalFactionId: anonymous.factionId,
          status: 'serving',
          troopTypeId: anonymous.troopTypeId,
          abilities: { ...anonymous.abilities },
          strategy: { exploration: 0, negotiation: 0, construction: 0 },
          growthAbilities: [],
          level: 1,
          experience: 0,
          troops: anonymous.troopLimit,
          troopLimit: anonymous.troopLimit,
          hasActed: false,
          availableFromTurn: 1,
        });
      }

      const events: StrategyEvent[] = [{ kind: 'turn-started', turn: 1 }];
      const finishedEventIds: string[] = [];
      for (const story of storyEvents) {
        const matchesTurnOne = story.conditions.every(
          (condition) => condition.kind === 'turn-at-least' && condition.turn <= 1,
        );
        if (!matchesTurnOne) continue;
        finishedEventIds.push(story.id);
        events.push({ kind: 'story-started', eventId: story.id, name: story.name });
        for (const result of story.results) {
          if (result.kind === 'show-dialogue') {
            events.push({
              kind: 'dialogue-shown',
              eventId: story.id,
              lines: result.lines.map((line) => ({ ...line })),
            });
          }
        }
      }

      return {
        state: {
          scenarioId: scenario.id,
          turn: 1,
          phase: 'player-actions',
          actionPoints: settings.actionPointsPerTurn,
          randomState: seed,
          factions,
          provinces,
          officers,
          finishedEventIds,
          waitingEnemyFactionIds: [],
          pendingBattle: null,
          outcome: null,
        },
        events,
      };
    },

    checkCommand(state: StrategyState, command: StrategyCommand, content: GameContent): StrategyCheck {
      const campaign = requireCampaign(content);
      const { scenario, settings } = campaign;
      if (state.phase === 'finished') {
        return { isAllowed: false, reason: '戰局已經結束' };
      }
      if (hooks.failCommandMessage !== undefined) {
        return { isAllowed: false, reason: hooks.failCommandMessage };
      }

      if (command.kind === 'choose-defenders') {
        if (state.phase !== 'choosing-defenders' || state.pendingBattle === null) {
          return { isAllowed: false, reason: '目前不需要選擇防守武將' };
        }
        if (command.officerIds.length > content.battleSettings.maximumUnitsPerSide) {
          return { isAllowed: false, reason: '防守武將超出人數上限' };
        }
        const available = new Set(engine.listAvailableOfficerIds(state, scenario.playerFactionId));
        for (const officerId of command.officerIds) {
          if (!available.has(officerId)) {
            return { isAllowed: false, reason: '選取了不可出戰的武將' };
          }
        }
        return { isAllowed: true };
      }

      if (state.phase !== 'player-actions') {
        return { isAllowed: false, reason: '目前不在玩家行動階段' };
      }

      const playerFaction = state.factions.find((entry) => entry.factionId === scenario.playerFactionId);
      if (playerFaction === undefined) {
        return { isAllowed: false, reason: '找不到玩家勢力' };
      }

      if (command.kind === 'end-turn') {
        return { isAllowed: true };
      }

      if (command.kind === 'replenish') {
        const officer = state.officers.find((entry) => entry.officerId === command.officerId);
        if (officer === undefined || officer.factionId !== scenario.playerFactionId || officer.status !== 'serving') {
          return { isAllowed: false, reason: '找不到可補兵的我方武將' };
        }
        const missing = officer.troopLimit - officer.troops;
        if (!Number.isSafeInteger(command.troops) || command.troops <= 0 || command.troops > missing) {
          return { isAllowed: false, reason: '補兵數量超出缺額或不合法' };
        }
        const cost = engine.calculateReplenishGold(command.troops, content);
        if (playerFaction.gold < cost) {
          return { isAllowed: false, reason: '金錢不足，無法補充兵力' };
        }
        return { isAllowed: true };
      }

      if (state.actionPoints <= 0) {
        return { isAllowed: false, reason: '剩餘行動點數不足' };
      }

      if (command.kind === 'attack') {
        const attackable = engine.listAttackableProvinceIds(state, content);
        if (!attackable.includes(command.provinceId)) {
          return { isAllowed: false, reason: '目標領國無法進攻' };
        }
        if (command.officerIds.length === 0 || command.officerIds.length > content.battleSettings.maximumUnitsPerSide) {
          return { isAllowed: false, reason: '進攻需指派 1 到 4 名武將' };
        }
        const available = new Set(engine.listAvailableOfficerIds(state, scenario.playerFactionId));
        const seen = new Set<string>();
        for (const officerId of command.officerIds) {
          if (seen.has(officerId) || !available.has(officerId)) {
            return { isAllowed: false, reason: '包含不可出戰或重複的武將' };
          }
          seen.add(officerId);
        }
        return { isAllowed: true };
      }

      if (command.kind === 'construct') {
        const available = engine.listAvailableOfficerIds(state, scenario.playerFactionId);
        if (!available.includes(command.officerId)) {
          return { isAllowed: false, reason: '此武將本回合無法執行建設' };
        }
        if (playerFaction.gold < settings.constructionGold) {
          return { isAllowed: false, reason: '金錢不足，無法進行建設' };
        }
        return { isAllowed: true };
      }

      if (command.kind === 'persuade') {
        const available = engine.listAvailableOfficerIds(state, scenario.playerFactionId);
        const persuader = state.officers.find((entry) => entry.officerId === command.officerId);
        const captive = state.officers.find((entry) => entry.officerId === command.captiveId);
        if (persuader === undefined || !available.includes(command.officerId)) {
          return { isAllowed: false, reason: '指派的勸誘武將目前無法行動' };
        }
        if (captive === undefined || captive.status !== 'captive' || captive.factionId !== scenario.playerFactionId) {
          return { isAllowed: false, reason: '目標不是我方俘虜' };
        }
        const summary = engine.summarizeFaction(state, scenario.playerFactionId, content);
        const captiveCost = engine.calculateOfficerCost(captive, content);
        if (summary.isCostExceeded || summary.totalCost + captiveCost > summary.power) {
          return { isAllowed: false, reason: '國力不足，勸誘後總 COST 會超過國力' };
        }
        const goldNeeded = engine.calculatePersuasionGold(persuader, content);
        if (playerFaction.gold < goldNeeded) {
          return { isAllowed: false, reason: '金錢不足，無法勸誘此俘虜' };
        }
        return { isAllowed: true };
      }

      return { isAllowed: false, reason: '不支援的指令' };
    },

    applyCommand(state: StrategyState, command: StrategyCommand, content: GameContent): StrategyStep {
      const check = engine.checkCommand(state, command, content);
      if (!check.isAllowed) {
        throw new Error(check.reason);
      }

      const campaign = requireCampaign(content);
      const { scenario, settings } = campaign;
      const next = cloneState(state);
      const playerFaction = next.factions.find((entry) => entry.factionId === scenario.playerFactionId)!;
      const events: StrategyEvent[] = [];

      if (command.kind === 'replenish') {
        const officer = next.officers.find((entry) => entry.officerId === command.officerId)!;
        const gold = engine.calculateReplenishGold(command.troops, content);
        playerFaction.gold -= gold;
        officer.troops += command.troops;
        events.push({
          kind: 'troops-replenished',
          factionId: scenario.playerFactionId,
          officerId: officer.officerId,
          troops: command.troops,
          gold,
        });
        return { state: next, events };
      }

      if (command.kind === 'construct') {
        const officer = next.officers.find((entry) => entry.officerId === command.officerId)!;
        const gain =
          settings.constructionBasePower +
          Math.floor(officer.strategy.construction / settings.constructionAbilityDivisor);
        next.actionPoints -= 1;
        playerFaction.gold -= settings.constructionGold;
        playerFaction.power += gain;
        officer.hasActed = true;
        events.push({
          kind: 'power-increased',
          factionId: scenario.playerFactionId,
          officerId: officer.officerId,
          amount: gain,
        });
        return { state: next, events };
      }

      if (command.kind === 'persuade') {
        const persuader = next.officers.find((entry) => entry.officerId === command.officerId)!;
        const captive = next.officers.find((entry) => entry.officerId === command.captiveId)!;
        const gold = engine.calculatePersuasionGold(persuader, content);
        next.actionPoints -= 1;
        playerFaction.gold -= gold;
        persuader.hasActed = true;
        captive.status = 'serving';
        captive.troops = Math.floor(captive.troopLimit * settings.recruitTroopShare);
        captive.hasActed = true;
        events.push({
          kind: 'officer-joined',
          officerId: captive.officerId,
          factionId: scenario.playerFactionId,
        });
        return { state: next, events };
      }

      if (command.kind === 'attack') {
        const province = next.provinces.find((entry) => entry.provinceId === command.provinceId)!;
        const defenderFactionId = province.factionId;
        next.actionPoints -= 1;
        for (const officerId of command.officerIds) {
          const officer = next.officers.find((entry) => entry.officerId === officerId);
          if (officer !== undefined) officer.hasActed = true;
        }
        events.push({
          kind: 'attack-declared',
          provinceId: command.provinceId,
          attackerFactionId: scenario.playerFactionId,
          defenderFactionId,
        });
        const defenders = listAvailableForFaction(next, defenderFactionId).slice(0, 4);
        if (defenders.length === 0) {
          province.factionId = scenario.playerFactionId;
          playerFaction.power += settings.powerPerProvince;
          const enemyFaction = next.factions.find((entry) => entry.factionId === defenderFactionId);
          if (enemyFaction !== undefined) {
            enemyFaction.power = Math.max(0, enemyFaction.power - settings.powerPerProvince);
          }
          events.push({
            kind: 'province-taken',
            provinceId: command.provinceId,
            previousFactionId: defenderFactionId,
            factionId: scenario.playerFactionId,
            isUndefended: true,
          });
          return { state: next, events };
        }
        next.phase = 'battle';
        next.pendingBattle = {
          provinceId: command.provinceId,
          attackerFactionId: scenario.playerFactionId,
          defenderFactionId,
          attackerIds: [...command.officerIds],
          defenderIds: defenders.map((entry) => entry.officerId),
          playerSide: 'attacker',
        };
        return { state: next, events };
      }

      if (command.kind === 'choose-defenders') {
        const pending = next.pendingBattle!;
        if (command.officerIds.length === 0) {
          const province = next.provinces.find((entry) => entry.provinceId === pending.provinceId)!;
          province.factionId = pending.attackerFactionId;
          playerFaction.power = Math.max(0, playerFaction.power - settings.powerPerProvince);
          next.pendingBattle = null;
          events.push({
            kind: 'province-taken',
            provinceId: pending.provinceId,
            previousFactionId: scenario.playerFactionId,
            factionId: pending.attackerFactionId,
            isUndefended: true,
          });
          const remainingPlayerProvinces = next.provinces.filter(
            (entry) => entry.factionId === scenario.playerFactionId,
          );
          if (remainingPlayerProvinces.length === 0) {
            next.phase = 'finished';
            next.outcome = { result: 'defeat', reason: 'no-provinces' };
            events.push({ kind: 'campaign-ended', outcome: next.outcome });
            return { state: next, events };
          }
          return finishEnemyPhaseAndStartNextTurn(next, events, content);
        }
        next.pendingBattle = {
          ...pending,
          defenderIds: [...command.officerIds],
        };
        next.phase = 'battle';
        return { state: next, events };
      }

      if (hooks.enemyAttackOnEndTurn === true) {
        const playerProvince = next.provinces.find((entry) => entry.factionId === scenario.playerFactionId);
        const enemyFaction = next.factions.find(
          (entry) => entry.factionId !== scenario.playerFactionId && !entry.isDefeated,
        );
        if (playerProvince !== undefined && enemyFaction !== undefined) {
          const enemyAttackers = listAvailableForFaction(next, enemyFaction.factionId).slice(0, 4);
          const remainingEnemies = next.factions
            .filter(
              (entry) =>
                entry.factionId !== scenario.playerFactionId &&
                entry.factionId !== enemyFaction.factionId &&
                !entry.isDefeated,
            )
            .map((entry) => entry.factionId);
          events.push({
            kind: 'attack-declared',
            provinceId: playerProvince.provinceId,
            attackerFactionId: enemyFaction.factionId,
            defenderFactionId: scenario.playerFactionId,
          });
          next.phase = 'choosing-defenders';
          next.waitingEnemyFactionIds = remainingEnemies;
          next.pendingBattle = {
            provinceId: playerProvince.provinceId,
            attackerFactionId: enemyFaction.factionId,
            defenderFactionId: scenario.playerFactionId,
            attackerIds: enemyAttackers.map((entry) => entry.officerId),
            defenderIds: [],
            playerSide: 'defender',
          };
          return { state: next, events };
        }
      }

      for (const faction of next.factions) {
        if (faction.factionId === scenario.playerFactionId || faction.isDefeated) continue;
        faction.power += settings.enemyConstructionPower;
        events.push({
          kind: 'power-increased',
          factionId: faction.factionId,
          officerId: null,
          amount: settings.enemyConstructionPower,
        });
      }
      return finishEnemyPhaseAndStartNextTurn(next, events, content);
    },

    listAttackableProvinceIds(state: StrategyState, content: GameContent): string[] {
      const campaign = requireCampaign(content);
      const playerProvinceIds = new Set(
        state.provinces
          .filter((entry) => entry.factionId === campaign.scenario.playerFactionId)
          .map((entry) => entry.provinceId),
      );
      const attackable = new Set<string>();
      for (const province of campaign.scenario.provinces) {
        if (!playerProvinceIds.has(province.id)) continue;
        for (const neighborId of province.neighborIds) {
          if (!playerProvinceIds.has(neighborId)) {
            attackable.add(neighborId);
          }
        }
      }
      return campaign.scenario.provinces
        .map((province) => province.id)
        .filter((provinceId) => attackable.has(provinceId));
    },

    listAvailableOfficerIds(state: StrategyState, factionId: string): string[] {
      return listAvailableForFaction(state, factionId).map((officer) => officer.officerId);
    },

    suggestPlacements(state: StrategyState, side: BattleSide, content: GameContent): OfficerPlacement[] {
      if (state.pendingBattle === null) return [];
      const ids =
        side === 'attacker' ? state.pendingBattle.attackerIds : state.pendingBattle.defenderIds;
      return suggestForIds(ids, state.officers, content);
    },

    createBattleSetup(
      state: StrategyState,
      playerPlacements: OfficerPlacement[],
      content: GameContent,
    ): BattleSetup {
      if (state.pendingBattle === null) {
        throw new Error('目前沒有待進行的合戰');
      }
      const pending = state.pendingBattle;
      const enemySide: BattleSide = pending.playerSide === 'attacker' ? 'defender' : 'attacker';
      const enemyPlacements = engine.suggestPlacements(state, enemySide, content);

      const toUnits = (placements: OfficerPlacement[]) =>
        placements.map((placement) => {
          const officer = state.officers.find((entry) => entry.officerId === placement.officerId);
          if (officer === undefined) {
            throw new Error(`找不到出戰武將：${placement.officerId}`);
          }
          return {
            unitId: officer.officerId,
            characterId: officer.officerId,
            name: officer.name,
            troopTypeId: officer.troopTypeId,
            abilities: { ...officer.abilities },
            troops: officer.troops,
            position: { ...placement.position },
          };
        });

      return {
        seed: state.randomState + 1,
        attacker: pending.playerSide === 'attacker' ? toUnits(playerPlacements) : toUnits(enemyPlacements),
        defender: pending.playerSide === 'defender' ? toUnits(playerPlacements) : toUnits(enemyPlacements),
      };
    },

    finishBattle(state: StrategyState, battle: BattleState, content: GameContent): StrategyStep {
      if (state.phase !== 'battle' || state.pendingBattle === null || battle.outcome === null) {
        throw new Error('目前無法結算此合戰');
      }
      const campaign = requireCampaign(content);
      const { scenario, settings } = campaign;
      const next = cloneState(state);
      const pending = next.pendingBattle!;
      const events: StrategyEvent[] = [];

      for (const unit of battle.units) {
        const officer = next.officers.find((entry) => entry.officerId === unit.unitId);
        if (officer !== undefined) {
          officer.troops = unit.troops;
          if (officer.factionId === scenario.playerFactionId) {
            officer.hasActed = true;
          }
        }
      }

      const winnerFactionId =
        battle.outcome.winner === 'attacker'
          ? pending.attackerFactionId
          : pending.defenderFactionId;

      events.push({
        kind: 'battle-resolved',
        provinceId: pending.provinceId,
        attackerFactionId: pending.attackerFactionId,
        defenderFactionId: pending.defenderFactionId,
        winnerFactionId,
        isAutomatic: false,
      });

      if (battle.outcome.winner === 'attacker') {
        const province = next.provinces.find((entry) => entry.provinceId === pending.provinceId);
        if (province !== undefined) {
          province.factionId = pending.attackerFactionId;
        }
        const winnerFaction = next.factions.find((entry) => entry.factionId === pending.attackerFactionId);
        const loserFaction = next.factions.find((entry) => entry.factionId === pending.defenderFactionId);
        if (winnerFaction !== undefined) winnerFaction.power += settings.powerPerProvince;
        if (loserFaction !== undefined) {
          loserFaction.power = Math.max(0, loserFaction.power - settings.powerPerProvince);
        }
        events.push({
          kind: 'province-taken',
          provinceId: pending.provinceId,
          previousFactionId: pending.defenderFactionId,
          factionId: pending.attackerFactionId,
          isUndefended: false,
        });
      }

      next.pendingBattle = null;
      next.randomState = battle.randomState + 1;

      const playerProvinces = next.provinces.filter(
        (entry) => entry.factionId === scenario.playerFactionId,
      );
      if (playerProvinces.length === next.provinces.length) {
        next.phase = 'finished';
        next.outcome = { result: 'victory', reason: 'unified' };
        events.push({ kind: 'campaign-ended', outcome: next.outcome });
        return { state: next, events };
      }
      if (playerProvinces.length === 0) {
        next.phase = 'finished';
        next.outcome = { result: 'defeat', reason: 'no-provinces' };
        events.push({ kind: 'campaign-ended', outcome: next.outcome });
        return { state: next, events };
      }

      if (pending.playerSide === 'defender') {
        if (hooks.secondEnemyAttackAfterDefense === true && !triggeredSecondAttack) {
          triggeredSecondAttack = true;
          const secondEnemyId = next.waitingEnemyFactionIds[0];
          if (secondEnemyId !== undefined && playerProvinces[0] !== undefined) {
            const enemyAttackers = listAvailableForFaction(next, secondEnemyId).slice(0, 4);
            next.waitingEnemyFactionIds = next.waitingEnemyFactionIds.slice(1);
            next.phase = 'choosing-defenders';
            next.pendingBattle = {
              provinceId: playerProvinces[0].provinceId,
              attackerFactionId: secondEnemyId,
              defenderFactionId: scenario.playerFactionId,
              attackerIds: enemyAttackers.map((entry) => entry.officerId),
              defenderIds: [],
              playerSide: 'defender',
            };
            events.push({
              kind: 'attack-declared',
              provinceId: playerProvinces[0].provinceId,
              attackerFactionId: secondEnemyId,
              defenderFactionId: scenario.playerFactionId,
            });
            return { state: next, events };
          }
        }
        for (const waitingId of next.waitingEnemyFactionIds) {
          const faction = next.factions.find((entry) => entry.factionId === waitingId);
          if (faction !== undefined && !faction.isDefeated) {
            faction.power += settings.enemyConstructionPower;
            events.push({
              kind: 'power-increased',
              factionId: faction.factionId,
              officerId: null,
              amount: settings.enemyConstructionPower,
            });
          }
        }
        next.waitingEnemyFactionIds = [];
        return finishEnemyPhaseAndStartNextTurn(next, events, content);
      }

      next.phase = 'player-actions';
      return { state: next, events };
    },

    summarizeFaction(state: StrategyState, factionId: string, content: GameContent): FactionSummary {
      const campaign = requireCampaign(content);
      const { settings } = campaign;
      const faction = state.factions.find((entry) => entry.factionId === factionId);
      const power = faction?.power ?? 0;
      const gold = faction?.gold ?? 0;
      const serving = state.officers.filter(
        (officer) => officer.factionId === factionId && officer.status === 'serving',
      );
      const totalCost = serving.reduce(
        (sum, officer) => sum + engine.calculateOfficerCost(officer, content),
        0,
      );
      const isCostExceeded = factionId === campaign.scenario.playerFactionId && totalCost > power;
      const rawIncome = power * settings.goldPerPower;
      const expectedIncome = isCostExceeded
        ? Math.floor(rawIncome * settings.exceededCostIncomeShare)
        : rawIncome;
      const provinceIds = state.provinces
        .filter((entry) => entry.factionId === factionId)
        .map((entry) => entry.provinceId);
      const topStrengths = listAvailableForFaction(state, factionId)
        .map((officer) => calculateOfficerStrength(officer, content))
        .sort((left, right) => right - left)
        .slice(0, content.battleSettings.maximumUnitsPerSide);
      const strength = topStrengths.reduce((sum, value) => sum + value, 0);

      return {
        factionId,
        power,
        gold,
        totalCost,
        expectedIncome,
        isCostExceeded,
        provinceIds,
        strength,
      };
    },

    calculateOfficerCost(officer: OfficerState, content: GameContent): number {
      const settings = requireCampaign(content).settings;
      const abilitySum =
        officer.abilities.attack +
        officer.abilities.defense +
        officer.abilities.intellect +
        officer.abilities.speed;
      return (
        Math.ceil(abilitySum / settings.costAbilityDivisor) +
        Math.floor(officer.troopLimit / settings.costTroopDivisor)
      );
    },

    calculatePersuasionGold(officer: OfficerState, content: GameContent): number {
      const settings = requireCampaign(content).settings;
      return Math.max(
        0,
        settings.persuasionGold - officer.strategy.negotiation * settings.persuasionDiscountPerNegotiation,
      );
    },

    calculateReplenishGold(troops: number, content: GameContent): number {
      const settings = requireCampaign(content).settings;
      if (troops <= 0) return 0;
      return Math.ceil(troops / settings.replenishTroopsPerPurchase) * settings.replenishGoldPerPurchase;
    },
  };

  function finishEnemyPhaseAndStartNextTurn(
    next: StrategyState,
    events: StrategyEvent[],
    content: GameContent,
  ): StrategyStep {
    const campaign = requireCampaign(content);
    const { scenario, settings } = campaign;
    if (next.turn >= settings.finalTurn) {
      next.phase = 'finished';
      next.outcome = { result: 'defeat', reason: 'time-limit' };
      events.push({ kind: 'campaign-ended', outcome: next.outcome });
      return { state: next, events };
    }

    next.turn += 1;
    next.phase = 'player-actions';
    next.actionPoints = settings.actionPointsPerTurn;
    next.waitingEnemyFactionIds = [];
    for (const officer of next.officers) {
      if (officer.factionId === scenario.playerFactionId) {
        officer.hasActed = false;
      }
    }
    const summary = engine.summarizeFaction(next, scenario.playerFactionId, content);
    const playerFaction = next.factions.find((entry) => entry.factionId === scenario.playerFactionId)!;
    playerFaction.gold += summary.expectedIncome;
    events.push({ kind: 'turn-started', turn: next.turn });
    events.push({
      kind: 'income-received',
      gold: summary.expectedIncome,
      isReduced: summary.isCostExceeded,
    });
    return { state: next, events };
  }

  return engine;
}
