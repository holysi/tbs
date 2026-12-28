import type { BattleEvent, BattleUnit } from '../contracts/battle.ts';
import type { EffectKind, GameContent } from '../contracts/content.ts';
import type { DuelEvent, DuelFighter } from '../contracts/duel.ts';
import type { SoundCue, SoundName } from '../contracts/sound.ts';

const soundSpacingSeconds = 0.22;

export type EffectHit = {
  targetId: string;
  effect: EffectKind;
  isCritical: boolean;
  isMissed: boolean;
};

export type EffectItem = {
  id: number;
  targetId: string;
  effect: EffectKind;
  isCritical: boolean;
};

export function describeBattleHits(
  events: BattleEvent[],
  units: BattleUnit[],
  content: GameContent,
): EffectHit[] {
  function findEffect(unitId: string, isTrait: boolean): EffectKind {
    const unit = units.find((entry) => entry.unitId === unitId);
    const troopType = content.troopTypes.find((entry) => entry.id === unit?.troopTypeId);
    if (troopType === undefined) return 'slash';
    return isTrait ? troopType.trait.effect : troopType.attackEffect;
  }
  const hits: EffectHit[] = [];
  for (const event of events) {
    if (event.kind === 'damage' || event.kind === 'missed') {
      hits.push({
        targetId: event.targetUnitId,
        effect: findEffect(event.sourceUnitId, event.isTrait),
        isCritical: event.kind === 'damage' && event.isCritical,
        isMissed: event.kind === 'missed',
      });
    } else if (event.kind === 'guard-prepared' || event.kind === 'shield-prepared') {
      hits.push({
        targetId: event.targetUnitId,
        effect: findEffect(event.sourceUnitId, true),
        isCritical: false,
        isMissed: false,
      });
    }
  }
  return hits;
}

export function describeDuelHits(
  events: DuelEvent[],
  fighters: DuelFighter[],
  content: GameContent,
): EffectHit[] {
  function findEffect(skillName: string | null, fallback: EffectKind): EffectKind {
    const skill = content.adventure?.personalSkills.find((entry) => entry.name === skillName);
    return skill?.effect ?? fallback;
  }
  const hits: EffectHit[] = [];
  for (const event of events) {
    if (event.kind === 'damage' || event.kind === 'missed') {
      hits.push({
        targetId: event.targetId,
        effect: findEffect(event.skillName, 'slash'),
        isCritical: event.kind === 'damage' && event.isCritical,
        isMissed: event.kind === 'missed',
      });
    } else if (event.kind === 'healed') {
      hits.push({
        targetId: event.targetId,
        effect: findEffect(event.sourceName, 'heal'),
        isCritical: false,
        isMissed: false,
      });
    } else if (event.kind === 'defending') {
      hits.push({ targetId: event.fighterId, effect: 'guard', isCritical: false, isMissed: false });
    } else if (event.kind === 'party-protected') {
      const side = fighters.find((entry) => entry.fighterId === event.sourceId)?.side;
      for (const fighter of fighters) {
        if (fighter.side !== side || fighter.health <= 0) continue;
        hits.push({
          targetId: fighter.fighterId,
          effect: findEffect(event.skillName, 'barrier'),
          isCritical: false,
          isMissed: false,
        });
      }
    }
  }
  return hits;
}

export function createEffectItems(hits: EffectHit[], startingId: number): EffectItem[] {
  return hits
    .filter((hit) => !hit.isMissed)
    .map(({ targetId, effect, isCritical }, index) => ({
      id: startingId + index,
      targetId,
      effect,
      isCritical,
    }));
}

export function createSoundCues(hits: EffectHit[], hasFallen: boolean): SoundCue[] {
  const cues: SoundCue[] = [];
  let delaySeconds = 0;
  function add(sound: SoundName): void {
    if (cues.some((cue) => cue.sound === sound)) return;
    cues.push({ sound, delaySeconds });
    delaySeconds += soundSpacingSeconds;
  }
  for (const hit of hits) add(hit.isMissed ? 'missed' : hit.effect);
  if (hits.some((hit) => hit.isCritical)) cues.push({ sound: 'critical', delaySeconds: 0 });
  if (hasFallen) cues.push({ sound: 'fallen', delaySeconds });
  return cues;
}
