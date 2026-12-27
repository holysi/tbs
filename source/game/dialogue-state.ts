import type { DialogueLine } from '../contracts/strategy.ts';

export type DialogueSegment = {
  eventId: string;
  title: string;
  lines: DialogueLine[];
  background?: string;
};

export type DialogueQueue = {
  segments: DialogueSegment[];
  lineIndex: number;
};

export type ActiveDialogueView = {
  eventId: string;
  title: string;
  background: string;
  line: DialogueLine;
  lineNumber: number;
  totalLines: number;
  isLastLine: boolean;
  isNarration: boolean;
  hasPortrait: boolean;
};

export function createDialogueQueue(): DialogueQueue {
  return {
    segments: [],
    lineIndex: 0,
  };
}

export function enqueueDialogueSegment(
  queue: DialogueQueue,
  segment: DialogueSegment,
): DialogueQueue {
  if (segment.lines.length === 0) return queue;
  return {
    segments: [
      ...queue.segments,
      {
        eventId: segment.eventId,
        title: segment.title,
        background: segment.background ?? '',
        lines: segment.lines.map((line) => ({ ...line })),
      },
    ],
    lineIndex: queue.segments.length === 0 ? 0 : queue.lineIndex,
  };
}

export function getCurrentDialogueView(queue: DialogueQueue): ActiveDialogueView | null {
  const segment = queue.segments[0];
  if (segment === undefined) return null;
  const line = segment.lines[queue.lineIndex];
  if (line === undefined) return null;
  return {
    eventId: segment.eventId,
    title: segment.title,
    background: segment.background ?? '',
    line,
    lineNumber: queue.lineIndex + 1,
    totalLines: segment.lines.length,
    isLastLine: queue.lineIndex >= segment.lines.length - 1,
    isNarration: line.speakerName.trim() === '',
    hasPortrait: line.characterId.trim() !== '',
  };
}

export function advanceDialogueQueue(queue: DialogueQueue): DialogueQueue {
  const segment = queue.segments[0];
  if (segment === undefined) return queue;
  if (queue.lineIndex + 1 < segment.lines.length) {
    return {
      segments: queue.segments,
      lineIndex: queue.lineIndex + 1,
    };
  }
  return {
    segments: queue.segments.slice(1),
    lineIndex: 0,
  };
}

export function skipCurrentDialogueSegment(queue: DialogueQueue): DialogueQueue {
  if (queue.segments.length === 0) return queue;
  return {
    segments: queue.segments.slice(1),
    lineIndex: 0,
  };
}
