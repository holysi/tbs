import type { GameContent } from '../contracts/content.ts';
import { formatWording } from '../content/wording.ts';
import type {
  DialogueLine,
  StoryChoice,
  StrategyEvent,
  StrategyState,
} from '../contracts/strategy.ts';
import { formatStrategyEvent } from './strategy-formatters.ts';

export type UnlockedSkillNotice = {
  officerId: string;
  officerName: string;
  skillId: string;
  skillName: string;
  description: string;
  cooldown: number;
};

export type StoryQueueItem =
  | {
      kind: 'dialogue';
      eventId: string;
      title: string;
      background: string;
      lines: DialogueLine[];
    }
  | {
      kind: 'choice';
      eventId: string;
      title: string;
      background: string;
      prompt: string;
      choices: StoryChoice[];
    }
  | {
      kind: 'picture';
      eventId: string;
      title: string;
      pictureId: string;
    }
  | {
      kind: 'reward';
      eventId: string;
      title: string;
      lines: string[];
    }
  | {
      kind: 'skill-unlocked';
      eventId: string;
      title: string;
      skills: UnlockedSkillNotice[];
    };

export type StoryQueue = {
  items: StoryQueueItem[];
  lineIndex: number;
};

export type ActiveStoryView =
  | {
      kind: 'dialogue';
      eventId: string;
      title: string;
      background: string;
      line: DialogueLine;
      lineNumber: number;
      totalLines: number;
      isLastLine: boolean;
      isNarration: boolean;
      hasPortrait: boolean;
    }
  | {
      kind: 'choice';
      eventId: string;
      title: string;
      background: string;
      prompt: string;
      choices: StoryChoice[];
    }
  | {
      kind: 'picture';
      eventId: string;
      title: string;
      pictureId: string;
    }
  | {
      kind: 'reward';
      eventId: string;
      title: string;
      lines: string[];
    }
  | {
      kind: 'skill-unlocked';
      eventId: string;
      title: string;
      skills: UnlockedSkillNotice[];
    };

export function createStoryQueue(): StoryQueue {
  return {
    items: [],
    lineIndex: 0,
  };
}

function appendRewardLine(
  items: StoryQueueItem[],
  eventId: string,
  title: string,
  text: string,
): void {
  const last = items[items.length - 1];
  if (last !== undefined && last.kind === 'reward' && last.eventId === eventId) {
    last.lines.push(text);
    return;
  }
  items.push({
    kind: 'reward',
    eventId,
    title,
    lines: [text],
  });
}

function appendSkillUnlock(
  items: StoryQueueItem[],
  eventId: string,
  title: string,
  entry: UnlockedSkillNotice,
): void {
  const last = items[items.length - 1];
  if (last !== undefined && last.kind === 'skill-unlocked' && last.eventId === eventId) {
    last.skills.push(entry);
    return;
  }
  items.push({
    kind: 'skill-unlocked',
    eventId,
    title,
    skills: [entry],
  });
}

function resolveOfficerDisplayName(
  state: StrategyState,
  content: GameContent,
  officerId: string,
): string {
  const fromState = state.officers.find((entry) => entry.officerId === officerId);
  if (fromState !== undefined) return fromState.name;
  const fromCharacter = content.characters.find((entry) => entry.id === officerId);
  if (fromCharacter !== undefined) return fromCharacter.name;
  return formatWording(content, 'story-unknown-officer');
}

export function extractStoryQueueItems(
  events: StrategyEvent[],
  state: StrategyState,
  content: GameContent,
): StoryQueueItem[] {
  const items: StoryQueueItem[] = [];
  let currentEventId = '';
  let currentTitle = '';
  let currentBackground = '';
  let inStoryEvent = false;
  let itemUsedInStep = false;

  for (const event of events) {
    if (event.kind === 'item-used') {
      itemUsedInStep = true;
      continue;
    }
    if (event.kind === 'story-started') {
      currentEventId = event.eventId;
      currentTitle = event.name;
      currentBackground = '';
      inStoryEvent = true;
      continue;
    }
    if (event.kind === 'dialogue-shown') {
      if (event.lines.length === 0) continue;
      currentEventId = event.eventId;
      currentBackground = event.background;
      items.push({
        kind: 'dialogue',
        eventId: event.eventId,
        title: currentTitle,
        background: event.background,
        lines: event.lines.map((line) => ({ ...line })),
      });
      continue;
    }
    if (event.kind === 'choice-offered') {
      currentEventId = event.eventId;
      items.push({
        kind: 'choice',
        eventId: event.eventId,
        title: currentTitle,
        background: currentBackground,
        prompt: event.prompt,
        choices: event.choices.map((choice) => ({
          id: choice.id,
          text: choice.text,
          lines: choice.lines.map((line) => ({ ...line })),
        })),
      });
      continue;
    }
    if (event.kind === 'picture-unlocked') {
      items.push({
        kind: 'picture',
        eventId: currentEventId,
        title: currentTitle,
        pictureId: event.pictureId,
      });
      continue;
    }
    if (event.kind === 'troop-limit-raised' || event.kind === 'skill-learned') {
      appendRewardLine(
        items,
        currentEventId,
        currentTitle,
        formatStrategyEvent(event, state, content),
      );
      continue;
    }
    if (event.kind === 'skill-unlocked') {
      const skill = content.adventure?.personalSkills.find(
        (entry) => entry.id === event.personalSkillId,
      );
      appendSkillUnlock(items, currentEventId, currentTitle, {
        officerId: event.officerId,
        officerName: resolveOfficerDisplayName(state, content, event.officerId),
        skillId: event.personalSkillId,
        skillName: skill?.name ?? '未知技能',
        description: skill?.description ?? '',
        cooldown: skill?.cooldown ?? 0,
      });
      continue;
    }
    if (event.kind === 'ability-raised' && (inStoryEvent || !itemUsedInStep)) {
      appendRewardLine(
        items,
        currentEventId,
        currentTitle,
        formatStrategyEvent(event, state, content),
      );
      continue;
    }
    if (
      inStoryEvent &&
      (event.kind === 'officer-joined' ||
        event.kind === 'gold-gained' ||
        event.kind === 'items-gained')
    ) {
      appendRewardLine(
        items,
        currentEventId,
        currentTitle,
        formatStrategyEvent(event, state, content),
      );
    }
  }

  return items;
}

export function appendStoryItems(queue: StoryQueue, newItems: StoryQueueItem[]): StoryQueue {
  if (newItems.length === 0) return queue;
  return {
    items: [...queue.items, ...newItems],
    lineIndex: queue.items.length === 0 ? 0 : queue.lineIndex,
  };
}

export function getCurrentStoryView(queue: StoryQueue): ActiveStoryView | null {
  const current = queue.items[0];
  if (current === undefined) return null;
  if (current.kind === 'dialogue') {
    const line = current.lines[queue.lineIndex];
    if (line === undefined) return null;
    return {
      kind: 'dialogue',
      eventId: current.eventId,
      title: current.title,
      background: current.background,
      line,
      lineNumber: queue.lineIndex + 1,
      totalLines: current.lines.length,
      isLastLine: queue.lineIndex >= current.lines.length - 1,
      isNarration: line.speakerName.trim() === '',
      hasPortrait: line.characterId.trim() !== '',
    };
  }
  if (current.kind === 'choice') {
    return {
      kind: 'choice',
      eventId: current.eventId,
      title: current.title,
      background: current.background,
      prompt: current.prompt,
      choices: current.choices,
    };
  }
  if (current.kind === 'picture') {
    return {
      kind: 'picture',
      eventId: current.eventId,
      title: current.title,
      pictureId: current.pictureId,
    };
  }
  if (current.kind === 'skill-unlocked') {
    return {
      kind: 'skill-unlocked',
      eventId: current.eventId,
      title: current.title,
      skills: current.skills,
    };
  }
  return {
    kind: 'reward',
    eventId: current.eventId,
    title: current.title,
    lines: current.lines,
  };
}

export function advanceStoryQueue(queue: StoryQueue): StoryQueue {
  const current = queue.items[0];
  if (current === undefined) return queue;
  if (current.kind === 'choice') {
    return queue;
  }
  if (current.kind === 'dialogue' && queue.lineIndex + 1 < current.lines.length) {
    return {
      items: queue.items,
      lineIndex: queue.lineIndex + 1,
    };
  }
  return {
    items: queue.items.slice(1),
    lineIndex: 0,
  };
}

export function skipCurrentStoryDialogue(queue: StoryQueue): StoryQueue {
  const current = queue.items[0];
  if (current === undefined || current.kind !== 'dialogue') {
    return queue;
  }
  return {
    items: queue.items.slice(1),
    lineIndex: 0,
  };
}

export function resolveStoryChoice(queue: StoryQueue, choiceId: string): StoryQueue {
  const current = queue.items[0];
  if (current === undefined || current.kind !== 'choice') {
    return queue;
  }
  const selected = current.choices.find((choice) => choice.id === choiceId);
  if (selected === undefined) {
    return queue;
  }
  const remaining = queue.items.slice(1);
  if (selected.lines.length === 0) {
    return {
      items: remaining,
      lineIndex: 0,
    };
  }
  const responseSegment: StoryQueueItem = {
    kind: 'dialogue',
    eventId: current.eventId,
    title: current.title,
    background: current.background,
    lines: selected.lines.map((line) => ({ ...line })),
  };
  return {
    items: [responseSegment, ...remaining],
    lineIndex: 0,
  };
}
