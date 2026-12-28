import type { GameContent } from '../../contracts/content.ts';
import type { OfficerSkill, OfficerState } from '../../contracts/strategy.ts';

export function listPersonalSkills(entry: OfficerState, content: GameContent) {
  const result: OfficerSkill[] = [];
  if (entry.isAnonymous || !content.adventure) return result;
  const character = content.characters.find(value => value.id === entry.officerId);
  function add(id: string, requiredFamiliarity: number) {
    const skill = content.adventure?.personalSkills.find(value => value.id === id);
    if (!skill || result.some(value => value.skill.id === id)) return;
    result.push({ skill, requiredFamiliarity, isUnlocked: entry.familiarity >= requiredFamiliarity });
  }
  const skills = [...(character?.personalSkills ?? [])].sort((first, second) => first.familiarity - second.familiarity);
  for (const { personalSkillId, familiarity } of skills) {
    if (!entry.learnedSkillIds.includes(personalSkillId)) add(personalSkillId, familiarity);
  }
  for (const id of entry.learnedSkillIds) add(id, 0);
  return result;
}
