import type {
  DungeonCommand,
  DungeonEvent,
  DungeonRoom,
  DungeonRunSetup,
  DungeonRunState,
  DungeonStep,
  ItemStack,
  LootChance,
} from '../../../source/contracts/adventure.ts';
import type { GameContent } from '../../../source/contracts/content.ts';
import type { DuelEngine, DuelFighterSetup, DungeonEngine } from '../../../source/contracts/duel.ts';

function nextRandom(seed: number): { value: number; nextSeed: number } {
  const nextSeed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  return { value: nextSeed / 4294967296, nextSeed };
}

function mergeLoot(target: ItemStack[], additions: ItemStack[]): void {
  for (const addition of additions) {
    if (addition.count <= 0) continue;
    const existing = target.find((entry) => entry.itemId === addition.itemId);
    if (existing !== undefined) {
      existing.count += addition.count;
    } else {
      target.push({ itemId: addition.itemId, count: addition.count });
    }
  }
}

function rollLoot(
  lootTable: LootChance[],
  randomState: number,
): { items: ItemStack[]; randomState: number } {
  let seed = randomState;
  const items: ItemStack[] = [];
  for (const entry of lootTable) {
    const roll = nextRandom(seed);
    seed = roll.nextSeed;
    if (roll.value <= entry.chance) {
      mergeLoot(items, [{ itemId: entry.itemId, count: entry.count }]);
    }
  }
  return { items, randomState: seed };
}

function buildEnemyFighters(enemyIds: string[], content: GameContent): DuelFighterSetup[] {
  const adventure = content.adventure;
  if (adventure === null) return [];
  const baseWait = adventure.settings.duelBaseWait;
  const waitPerSpeed = adventure.settings.duelWaitPerSpeed;
  return enemyIds.map((enemyId, index) => {
    const enemy = adventure.duelEnemies.find((entry) => entry.id === enemyId);
    if (enemy === undefined) {
      throw new Error(`找不到迷宮敵人：${enemyId}`);
    }
    const skill =
      enemy.personalSkillId === ''
        ? undefined
        : adventure.personalSkills.find((entry) => entry.id === enemy.personalSkillId);
    return {
      fighterId: `${enemy.id}-${index + 1}`,
      name: enemy.name,
      portrait: enemy.portrait,
      maximumHealth: enemy.health,
      health: enemy.health,
      attack: enemy.attack,
      defense: enemy.defense,
      wait: Math.max(1, baseWait - enemy.speed * waitPerSpeed),
      skills: skill === undefined ? [] : [structuredClone(skill)],
    };
  });
}

function averageAliveHealthShare(fighters: DuelFighterSetup[]): number {
  const alive = fighters.filter((entry) => entry.health > 0);
  if (alive.length === 0) return 0;
  const total = alive.reduce(
    (sum, entry) => sum + entry.health / Math.max(1, entry.maximumHealth),
    0,
  );
  return total / alive.length;
}

function chooseRoomIndex(rooms: DungeonRoom[], fighters: DuelFighterSetup[]): number {
  const healthShare = averageAliveHealthShare(fighters);
  if (healthShare < 0.6) {
    const restIndex = rooms.findIndex((room) => room.kind === 'rest');
    if (restIndex >= 0) return restIndex;
  }
  const combatIndex = rooms.findIndex((room) => room.kind === 'duel' || room.kind === 'boss');
  if (combatIndex >= 0) return combatIndex;
  const treasureIndex = rooms.findIndex((room) => room.kind === 'treasure');
  if (treasureIndex >= 0) return treasureIndex;
  return 0;
}

export function createFakeDungeonEngine(duelEngine: DuelEngine): DungeonEngine {
  const engine: DungeonEngine = {
    startRun(setup: DungeonRunSetup): DungeonRunState {
      return {
        dungeonId: setup.dungeonId,
        phase: 'choosing-room',
        floorIndex: 0,
        roomIndex: null,
        randomState: setup.seed >>> 0,
        fighters: structuredClone(setup.fighters),
        healingItems: setup.healingItems.map((entry) => ({ ...entry })),
        usedItems: [],
        defeatedEnemyIds: [],
        loot: [],
        duel: null,
        result: null,
      };
    },

    listCommands(state: DungeonRunState, content: GameContent): DungeonCommand[] {
      if (state.phase === 'finished') return [];
      const dungeon = content.adventure?.dungeons.find((entry) => entry.id === state.dungeonId);
      if (dungeon === undefined) return [];

      if (state.phase === 'choosing-room') {
        const floor = dungeon.floors[state.floorIndex];
        const commands: DungeonCommand[] = [];
        if (floor !== undefined) {
          for (let roomIndex = 0; roomIndex < floor.rooms.length; roomIndex += 1) {
            commands.push({ kind: 'enter-room', roomIndex });
          }
        }
        commands.push({ kind: 'leave' });
        return commands;
      }

      if (state.phase === 'floor-cleared') {
        return [{ kind: 'go-deeper' }, { kind: 'leave' }];
      }

      if (state.phase === 'duel' && state.duel !== null) {
        return duelEngine
          .listCommands(state.duel, content)
          .map((command) => ({ kind: 'duel' as const, command }));
      }

      return [];
    },

    applyCommand(
      state: DungeonRunState,
      command: DungeonCommand,
      content: GameContent,
    ): DungeonStep {
      const dungeon = content.adventure?.dungeons.find((entry) => entry.id === state.dungeonId);
      if (dungeon === undefined) {
        throw new Error('找不到對應的迷宮資料');
      }

      const next = structuredClone(state);
      const events: DungeonEvent[] = [];

      if (command.kind === 'leave') {
        if (next.phase !== 'choosing-room' && next.phase !== 'floor-cleared') {
          throw new Error('目前階段無法離開迷宮');
        }
        next.phase = 'finished';
        next.result = 'left';
        events.push({ kind: 'run-finished', result: 'left' });
        return { state: next, events };
      }

      if (command.kind === 'go-deeper') {
        if (next.phase !== 'floor-cleared') {
          throw new Error('尚未通過本層，無法深入下一層');
        }
        next.floorIndex += 1;
        next.roomIndex = null;
        next.phase = 'choosing-room';
        return { state: next, events };
      }

      if (command.kind === 'enter-room') {
        if (next.phase !== 'choosing-room') {
          throw new Error('目前無法選擇房間');
        }
        const floor = dungeon.floors[next.floorIndex];
        const room = floor?.rooms[command.roomIndex];
        if (room === undefined) {
          throw new Error('找不到指定的房間');
        }
        next.roomIndex = command.roomIndex;
        events.push({
          kind: 'room-entered',
          floorIndex: next.floorIndex,
          roomIndex: command.roomIndex,
        });

        if (room.kind === 'treasure') {
          const rolled = rollLoot(room.loot, next.randomState);
          next.randomState = rolled.randomState;
          if (rolled.items.length > 0) {
            mergeLoot(next.loot, rolled.items);
            events.push({ kind: 'loot-found', items: rolled.items });
          }
          events.push({ kind: 'floor-cleared', floorIndex: next.floorIndex });
          if (next.floorIndex >= dungeon.floors.length - 1) {
            next.phase = 'finished';
            next.result = 'cleared';
            events.push({ kind: 'run-finished', result: 'cleared' });
          } else {
            next.phase = 'floor-cleared';
          }
          return { state: next, events };
        }

        if (room.kind === 'rest') {
          for (const fighter of next.fighters) {
            if (fighter.health <= 0) continue;
            fighter.health = Math.min(
              fighter.maximumHealth,
              fighter.health + Math.round(fighter.maximumHealth * room.healShare),
            );
          }
          events.push({ kind: 'party-rested', healShare: room.healShare });
          events.push({ kind: 'floor-cleared', floorIndex: next.floorIndex });
          if (next.floorIndex >= dungeon.floors.length - 1) {
            next.phase = 'finished';
            next.result = 'cleared';
            events.push({ kind: 'run-finished', result: 'cleared' });
          } else {
            next.phase = 'floor-cleared';
          }
          return { state: next, events };
        }

        const enemies = buildEnemyFighters(room.enemyIds, content);
        const duel = duelEngine.createDuel(
          {
            seed: next.randomState,
            players: next.fighters.filter((entry) => entry.health > 0),
            enemies,
            healingItems: next.healingItems,
          },
          content,
        );
        next.duel = duel;
        next.phase = 'duel';
        return { state: next, events };
      }

      if (command.kind === 'duel') {
        if (next.phase !== 'duel' || next.duel === null) {
          throw new Error('目前沒有進行中的個人戰');
        }
        const duelStep = duelEngine.applyCommand(next.duel, command.command, content);
        next.duel = duelStep.state;
        next.randomState = duelStep.state.randomState;
        for (const duelEvent of duelStep.events) {
          events.push({ kind: 'duel', event: duelEvent });
        }

        if (duelStep.state.outcome !== null) {
          for (const updatedFighter of duelStep.state.fighters) {
            if (updatedFighter.side !== 'player') continue;
            const partyMember = next.fighters.find(
              (entry) => entry.fighterId === updatedFighter.fighterId,
            );
            if (partyMember !== undefined) {
              partyMember.health = updatedFighter.health;
            }
          }
          next.healingItems = duelStep.state.healingItems.map((entry) => ({ ...entry }));
          mergeLoot(next.usedItems, duelStep.state.usedItems);
          const foughtRoom = dungeon.floors[next.floorIndex]?.rooms[next.roomIndex ?? 0];
          if (foughtRoom !== undefined && (foughtRoom.kind === 'duel' || foughtRoom.kind === 'boss')) {
            const enemies = duelStep.state.fighters.filter((entry) => entry.side === 'enemy');
            next.defeatedEnemyIds.push(
              ...foughtRoom.enemyIds.filter((_, index) => (enemies[index]?.health ?? 1) <= 0),
            );
          }
          next.duel = null;

          if (duelStep.state.outcome === 'defeat') {
            next.loot = [];
            next.phase = 'finished';
            next.result = 'defeated';
            events.push({ kind: 'run-finished', result: 'defeated' });
            return { state: next, events };
          }

          const room = dungeon.floors[next.floorIndex]?.rooms[next.roomIndex ?? 0];
          if (room !== undefined && (room.kind === 'duel' || room.kind === 'boss')) {
            const rolled = rollLoot(room.loot, next.randomState);
            next.randomState = rolled.randomState;
            if (rolled.items.length > 0) {
              mergeLoot(next.loot, rolled.items);
              events.push({ kind: 'loot-found', items: rolled.items });
            }
          }
          events.push({ kind: 'floor-cleared', floorIndex: next.floorIndex });
          if (next.floorIndex >= dungeon.floors.length - 1) {
            next.phase = 'finished';
            next.result = 'cleared';
            events.push({ kind: 'run-finished', result: 'cleared' });
          } else {
            next.phase = 'floor-cleared';
          }
        }
        return { state: next, events };
      }

      throw new Error('不支援的迷宮指令');
    },

    runAutomatically(state: DungeonRunState, content: GameContent): DungeonStep {
      let current = structuredClone(state);
      const allEvents: DungeonEvent[] = [];
      const dungeon = content.adventure?.dungeons.find((entry) => entry.id === current.dungeonId);
      const retreatShare = content.adventure?.settings.delegationRetreatHealthShare ?? 0.35;
      let guard = 0;

      while (current.phase !== 'finished' && guard < 1000) {
        guard += 1;
        let command: DungeonCommand;
        if (current.phase === 'choosing-room') {
          const rooms = dungeon?.floors[current.floorIndex]?.rooms ?? [];
          command = {
            kind: 'enter-room',
            roomIndex: chooseRoomIndex(rooms, current.fighters),
          };
        } else if (current.phase === 'duel' && current.duel !== null) {
          command = {
            kind: 'duel',
            command: duelEngine.chooseCommand(current.duel, content),
          };
        } else if (current.phase === 'floor-cleared') {
          const share = averageAliveHealthShare(current.fighters);
          command = share < retreatShare ? { kind: 'leave' } : { kind: 'go-deeper' };
        } else {
          break;
        }
        const step = engine.applyCommand(current, command, content);
        current = step.state;
        allEvents.push(...step.events);
      }

      return { state: current, events: allEvents };
    },
  };

  return engine;
}
