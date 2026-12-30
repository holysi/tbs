import type { DungeonCommand, DungeonEvent, DungeonRunState, ItemStack } from '../../contracts/adventure.ts';
import type { GameContent } from '../../contracts/content.ts';
import type { DuelEngine, DungeonEngine } from '../../contracts/duel.ts';
import { adventureContent, addItems } from '../duel/adventure.ts';
import { nextRandom } from '../shared/random.ts';
import { createEnemies, createEnemyFighterId } from './enemies.ts';
import { formatWording } from '../../content/wording.ts';

function findDungeon(content: GameContent, dungeonId: string) {
  const dungeon = adventureContent(content).dungeons.find(entry => entry.id === dungeonId);
  if (!dungeon?.floors.length) throw new Error(formatWording(content, 'rule-dungeon-missing', { id: dungeonId }));
  return dungeon;
}

export function createDungeonEngine(duelEngine: DuelEngine): DungeonEngine {
  function listCommands(state: DungeonRunState, content: GameContent): DungeonCommand[] {
    const dungeon = findDungeon(content, state.dungeonId);
    switch (state.phase) {
      case 'finished': return [];
      case 'duel': return duelEngine.listCommands(state.duel!, content).map(command => ({ kind: 'duel', command }));
      case 'floor-cleared': return [{ kind: 'go-deeper' }, { kind: 'leave' }];
      case 'choosing-room': {
        const rooms = dungeon.floors[state.floorIndex]!.rooms;
        const commands: DungeonCommand[] = rooms.map((_, roomIndex) => ({ kind: 'enter-room', roomIndex }));
        return [...commands, { kind: 'leave' }];
      }
    }
  }

  function chooseCommand(state: DungeonRunState, content: GameContent): DungeonCommand {
    if (state.duel) return { kind: 'duel', command: duelEngine.chooseCommand(state.duel, content) };
    const cleared = state.phase === 'floor-cleared';
    const party = state.fighters.filter(entry => !cleared || entry.health > 0);
    const health = party.reduce((sum, entry) => sum + entry.health / entry.maximumHealth, 0) / party.length;
    if (cleared) {
      return health < adventureContent(content).settings.delegationRetreatHealthShare
        ? { kind: 'leave' } : { kind: 'go-deeper' };
    }
    const rooms = findDungeon(content, state.dungeonId).floors[state.floorIndex]!.rooms;
    const rest = rooms.findIndex(room => room.kind === 'rest');
    const battle = rooms.findIndex(room => room.kind === 'duel' || room.kind === 'boss');
    const treasure = rooms.findIndex(room => room.kind === 'treasure');
    const roomIndex = health < 0.6 && rest >= 0 ? rest : battle >= 0 ? battle : Math.max(0, treasure);
    return { kind: 'enter-room', roomIndex };
  }

  const engine: DungeonEngine = {
    listCommands,
    runAutomatically(state, content) {
      const events: DungeonEvent[] = [];
      while (state.phase !== 'finished') {
        const step = engine.applyCommand(state, chooseCommand(state, content), content);
        events.push(...step.events);
        state = step.state;
      }
      return { state, events };
    },
    startRun(setup, content) {
      findDungeon(content, setup.dungeonId);
      const { fighters, healingItems } = structuredClone(setup);
      if (!fighters.some(entry => entry.health > 0) || fighters.length > 3 ||
        new Set(fighters.map(entry => entry.fighterId)).size !== fighters.length) {
        throw new Error(formatWording(content, 'rule-dungeon-party-size'));
      }
      return { dungeonId: setup.dungeonId, phase: 'choosing-room', floorIndex: 0, roomIndex: null,
        fighters, healingItems, usedItems: [], loot: [], defeatedEnemyIds: [], duel: null, result: null, randomState: setup.seed >>> 0 };
    },
    applyCommand(previous, command, content) {
      const dungeon = findDungeon(content, previous.dungeonId);
      const events: DungeonEvent[] = [];
      const state = structuredClone(previous);
      const { floorIndex } = state;
      function finish(result: 'cleared' | 'defeated' | 'left') {
        state.phase = 'finished';
        state.result = result;
        events.push({ kind: 'run-finished', result });
      }
      function clearFloor() {
        const room = dungeon.floors[floorIndex]!.rooms[state.roomIndex!]!;
        if (room.kind === 'rest') {
          for (const fighter of state.fighters) {
            if (fighter.health > 0) fighter.health = Math.min(fighter.maximumHealth,
              fighter.health + Math.round(fighter.maximumHealth * room.healShare));
          }
          events.push({ kind: 'party-rested', healShare: room.healShare });
        } else {
          const items: ItemStack[] = [];
          for (const drop of room.loot) {
            const random = nextRandom(state.randomState);
            state.randomState = random.nextState;
            if (random.value < drop.chance) {
              addItems(items, drop.itemId, drop.count);
              addItems(state.loot, drop.itemId, drop.count);
            }
          }
          if (items.length) events.push({ kind: 'loot-found', items });
        }
        events.push({ kind: 'floor-cleared', floorIndex });
        if (floorIndex + 1 === dungeon.floors.length) finish('cleared');
        else state.phase = 'floor-cleared';
      }
      if (command.kind === 'duel') {
        if (state.phase !== 'duel' || !state.duel) throw new Error('目前沒有進行中的個人戰。');
        const step = duelEngine.applyCommand(state.duel, command.command, content);
        for (const event of step.events) events.push({ kind: 'duel', event });
        const duel = step.state;
        state.duel = duel;
        if (duel.outcome) {
          for (const entry of duel.fighters) {
            if (entry.side === 'player') {
              state.fighters.find(fighter => fighter.fighterId === entry.fighterId)!.health = entry.health;
            }
          }
          const room = dungeon.floors[floorIndex]!.rooms[state.roomIndex!]!;
          if (room.kind === 'duel' || room.kind === 'boss') {
            state.defeatedEnemyIds.push(...room.enemyIds.filter((id, index) =>
              duel.fighters.some(entry => entry.fighterId === createEnemyFighterId(id, index) && entry.health <= 0)));
          }
          state.randomState = duel.randomState;
          state.healingItems = duel.healingItems;
          for (const item of duel.usedItems) addItems(state.usedItems, item.itemId, item.count);
          state.duel = null;
          if (duel.outcome === 'defeat') {
            state.loot = [];
            finish('defeated');
          } else clearFloor();
        }
      } else if (command.kind === 'leave' && (state.phase === 'choosing-room' || state.phase === 'floor-cleared')) {
        finish('left');
      } else if (command.kind === 'go-deeper' && state.phase === 'floor-cleared') {
        state.floorIndex++;
        state.roomIndex = null;
        state.phase = 'choosing-room';
      } else if (command.kind === 'enter-room' && state.phase === 'choosing-room') {
        const { roomIndex } = command;
        const room = dungeon.floors[floorIndex]!.rooms[roomIndex];
        if (!Number.isInteger(roomIndex) || !room) throw new Error('找不到指定房間。');
        state.roomIndex = roomIndex;
        events.push({ kind: 'room-entered', floorIndex, roomIndex });
        if (room.kind === 'duel' || room.kind === 'boss') {
          state.phase = 'duel';
          state.duel = duelEngine.createDuel({
            seed: state.randomState, players: state.fighters.filter(entry => entry.health > 0),
            enemies: createEnemies(room.enemyIds, adventureContent(content), content), healingItems: state.healingItems,
          }, content);
          events.push({ kind: 'duel-started',
            fighters: state.duel.fighters.map(({ fighterId, name, side }) => ({ fighterId, name, side })) });
        } else clearFloor();
      } else throw new Error(formatWording(content, 'rule-dungeon-command-unusable'));
      return { state, events };
    },
  };
  return engine;
}
