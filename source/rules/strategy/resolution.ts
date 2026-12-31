import { triggerStory } from './story.ts';
import type { BattleSide, BattleState } from '../../contracts/battle.ts';
import type { GameContent } from '../../contracts/content.ts';
import type { StrategyStep } from '../../contracts/strategy.ts';
import { nextRandom } from '../shared/random.ts';
import { capture, finish } from './conquest.ts';
import { matchesRoster, roster } from './deployment.ts';
import { gainQuietly, reward } from './experience.ts';
import { campaign, officer } from './forces.ts';
import { garrisonId, loseGarrison } from './garrison.ts';
import { countGarrison, province } from './provinces.ts';
import { formatWording } from '../../content/wording.ts';

export function resolve(step: StrategyStep, battle: BattleState, content: GameContent) {
  const { state, events } = step;
  const siege = state.pendingBattle;
  if (!siege || state.phase !== 'battle' || !battle.outcome) throw new Error(formatWording(content, 'rule-no-finished-battle'));
  for (const side of ['attacker', 'defender'] as const) {
    const ids = battle.units.filter(unit => unit.side === side).map(unit => unit.unitId);
    if (!matchesRoster(roster(state, side, content), ids)) throw new Error(formatWording(content, 'rule-battle-units-mismatch'));
  }
  const { scenario, settings } = campaign(content);
  const protectedIds = scenario.goals?.protectedOfficerIds ?? [];
  const player = scenario.playerFactionId;
  const { attackerFactionId, defenderFactionId, provinceId, playerSide, round } = siege;
  const { winner, reason } = battle.outcome;
  const isAutomatic = attackerFactionId !== player && defenderFactionId !== player;
  const winnerFactionId = winner === 'attacker' ? attackerFactionId : defenderFactionId;
  events.push({ kind: 'battle-resolved', attackerFactionId, defenderFactionId, provinceId, winnerFactionId, isAutomatic, round });
  state.randomState = nextRandom(state.randomState).nextState;

  function rest(officerId: string, side: BattleSide) {
    const entry = officer(state, officerId);
    if (entry.troops && side === 'defender') siege!.remnants.push({ officerId, troops: entry.troops });
    if (entry.troops && side === 'attacker') province(state, entry.locationProvinceId).reserves += entry.troops;
    entry.troops = 0;
    entry.availableFromTurn = state.turn + 1 + settings.restTurns;
    events.push({ kind: 'officer-resting', officerId, availableFromTurn: entry.availableFromTurn });
  }

  for (const { unitId, characterId, troops, side } of battle.units) {
    const isGarrison = unitId === garrisonId;
    const previous = isGarrison ? countGarrison(state, provinceId, content) : officer(state, unitId).troops;
    if (characterId !== unitId || !Number.isInteger(troops) || troops < 0 || troops > previous) {
      throw new Error(formatWording(content, 'rule-battle-troops-mismatch'));
    }
    if (isGarrison) {
      loseGarrison(state, previous - troops);
      continue;
    }
    const entry = officer(state, unitId);
    entry.troops = troops;
    if (side === winner && troops) continue;
    const canCapture = entry.factionId === player ? protectedIds.includes(unitId) :
      winnerFactionId === player && !entry.isAnonymous;
    if (!troops && side !== winner && canCapture && reason !== 'retreat') {
      const random = nextRandom(state.randomState);
      state.randomState = random.nextState;
      if (random.value < settings.captureChance) {
        capture(step, entry, winnerFactionId);
        continue;
      }
    }
    rest(unitId, side);
  }
  for (const side of ['attacker', 'defender'] as const) {
    const factionId = side === 'attacker' ? attackerFactionId : defenderFactionId;
    const ids = roster(state, side, content).filter(id => id !== garrisonId);
    const amount = settings.sortieExperience + (winnerFactionId === factionId ? settings.victoryExperience : 0);
    if (factionId !== player) gainQuietly(state, ids, amount, content);
    else if (side === playerSide) reward(step, ids, winnerFactionId === player, content);
    if (side === winner) continue;
    const teams = side === 'attacker' ? siege.attackerTeams : siege.defenderTeams;
    for (const team of teams) if (team.officerIds.some(id => roster(state, side, content).includes(id))) team.isDefeated = true;
  }
  if (state.officers.some(entry => protectedIds.includes(entry.officerId) && entry.status === 'captive')) {
    return finish(step, 'officer-captured');
  }
  triggerStory(step, content);
}
