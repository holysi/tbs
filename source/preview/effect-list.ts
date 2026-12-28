import type { GameContent } from '../contracts/content.ts';
import type { SoundName } from '../contracts/sound.ts';
import { effectKinds } from '../content/effect-kinds.ts';
import { battleEffectLabels } from '../editor/field-catalog.ts';

export type EffectEntry = { sound: SoundName; name: string; uses: string[] };

const fixedUses: Partial<Record<SoundName, string>> = {
  slash: '個人戰的普通攻擊',
  guard: '個人戰的防禦',
  heal: '傷藥等治療道具',
};

export function listEffects(content: GameContent): EffectEntry[] {
  const effects = effectKinds.map((sound) => {
    const fixedUse = fixedUses[sound];
    return {
      sound,
      name: battleEffectLabels[sound],
      uses: [
        ...content.troopTypes
          .filter((troopType) => troopType.attackEffect === sound)
          .map((troopType) => `${troopType.name}的普通攻擊`),
        ...content.troopTypes
          .filter((troopType) => troopType.trait.effect === sound)
          .map((troopType) => `${troopType.name}的戰法「${troopType.trait.name}」`),
        ...(content.adventure?.personalSkills ?? [])
          .filter((skill) => skill.effect === sound)
          .map((skill) => `技能「${skill.name}」`),
        ...(fixedUse === undefined ? [] : [fixedUse]),
      ],
    };
  });
  return [
    ...effects,
    { sound: 'critical', name: '爆擊', uses: ['任何攻擊爆擊時，和攻擊的音效一起播放'] },
    { sound: 'missed', name: '落空', uses: ['任何攻擊落空時，沒有畫面特效'] },
    { sound: 'fallen', name: '退場', uses: ['部隊潰走或武將倒下時，沒有畫面特效'] },
    { sound: 'tactic', name: '戰法發動', uses: ['戰法演出開始時'] },
    { sound: 'click', name: '按鈕點擊', uses: ['點擊任何按鈕時'] },
  ];
}
