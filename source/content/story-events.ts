import type { ContentProblem } from '../contracts/content.ts';
import type { EventCondition, EventResult, StoryEvent } from '../contracts/strategy.ts';
import { choice, identifier, nonnegativeInteger, text } from './content-fields.ts';
import { arrayOf, isRecord, record, reporter, type Rule } from './validation.ts';

export function eventFields(provinces: Set<string>, characters: Set<string>) {
  function reference(entries: Set<string>, name: string): Rule<string> {
    return (value, report, field) => {
      if (typeof value === 'string' && entries.has(value)) return value;
      report(field, name + '不存在');
      return undefined;
    };
  }
  const characterId = reference(characters, '武將');
  const condition: Rule<EventCondition> = (value, report, field) => {
    const kind = isRecord(value) && value.kind;
    switch (kind) {
      case 'turn-at-least':
        return record({ kind: choice(kind), turn: nonnegativeInteger })(value, report, field);
      case 'province-count-at-least':
        return record({ kind: choice(kind), count: nonnegativeInteger })(value, report, field);
      case 'province-owned':
        return record({ kind: choice(kind), provinceId: reference(provinces, '領國') })(value, report, field);
      case 'character-in-service':
        return record({ kind: choice(kind), characterId })(value, report, field);
      case 'event-finished':
        return record({ kind: choice(kind), eventId: identifier })(value, report, field);
      default:
        report(field + '.kind', '不支援此事件條件');
    }
  };
  const result: Rule<EventResult> = (value, report, field) => {
    const kind = isRecord(value) && value.kind;
    switch (kind) {
      case 'gain-gold':
        return record({ kind: choice(kind), amount: nonnegativeInteger })(value, report, field);
      case 'character-joins':
        return record({ kind: choice(kind), characterId })(value, report, field);
      case 'show-dialogue':
        return record({ kind: choice(kind), lines: arrayOf(record({
          characterId: (entry, notify, path) => entry === '' ? '' : characterId(entry, notify, path),
          speakerName: text, text,
        })) })(value, report, field);
      default:
        report(field + '.kind', '不支援此事件結果');
    }
  };
  return record<StoryEvent>({ id: identifier, name: text, conditions: arrayOf(condition), results: arrayOf(result) });
}

export function resolveEvents(events: StoryEvent[], problems: ContentProblem[]) {
  const remaining = new Set(events.map(event => event.id));
  let previousSize;
  do {
    previousSize = remaining.size;
    events = events.filter(event => {
      const index = event.conditions.findIndex(condition =>
        condition.kind === 'event-finished' && !remaining.has(condition.eventId));
      if (index < 0) return true;
      reporter(problems, 'story-events.json', event.id)(`conditions.${index + 1}.eventId`, '指定事件不存在');
      remaining.delete(event.id);
      return false;
    });
  } while (remaining.size < previousSize);
  return events;
}
