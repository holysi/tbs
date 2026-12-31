import type { AdventureContent } from '../contracts/adventure.ts';
import { bounded, reference as adventureReference } from './adventure-fields.ts';
import type { ContentProblem } from '../contracts/content.ts';
import type { EventCondition, EventResult, StoryEvent } from '../contracts/strategy.ts';
import { choice, positiveInteger, growthAbility, imagePath, identifier, nonnegativeInteger, text } from './content-fields.ts';
import { arrayOf, isRecord, record, reporter, type Rule } from './validation.ts';
import { worded, type Message } from './wording.ts';

const adventureResults = ['gain-item', 'unlock-picture', 'learn-skill'];

function isAdventureResult(entry: unknown) {
  return isRecord(entry) && typeof entry.kind === 'string' && adventureResults.includes(entry.kind);
}

export function eventFields(provinces: Set<string>, characters: Set<string>, adventure: AdventureContent | null,
  usesAdventure: boolean): Rule<StoryEvent> {
  function reference(entries: Set<string>, message: Message): Rule<string> {
    return (value, report, field) => {
      if (typeof value === 'string' && entries.has(value)) return value;
      report(field, message);
      return undefined;
    };
  }
  const characterId = reference(characters, worded('check-missing-officer'));
  const condition: Rule<EventCondition> = (value, report, field) => {
    const kind = isRecord(value) && value.kind;
    switch (kind) {
      case 'turn-at-least':
        return record({ kind: choice(kind), turn: nonnegativeInteger })(value, report, field);
      case 'province-count-at-least':
        return record({ kind: choice(kind), count: nonnegativeInteger })(value, report, field);
      case 'province-owned':
        return record({ kind: choice(kind), provinceId: reference(provinces, worded('check-missing-land')) })(value, report, field);
      case 'character-in-service':
        return record({ kind: choice(kind), characterId })(value, report, field);
      case 'choice-made':
        return record({ kind: choice(kind), eventId: identifier, choiceId: identifier })(value, report, field);
      case 'familiarity-at-least':
        if (!usesAdventure) {
          report(field + '.kind', '冒險系統已關閉，無法達成此條件');
          return undefined;
        }
        return record({ kind: choice(kind), characterId, familiarity: nonnegativeInteger })(value, report, field);
      case 'event-finished':
        return record({ kind: choice(kind), eventId: identifier })(value, report, field);
      default:
        report(field + '.kind', '不支援此事件條件');
    }
  };
  const optional = (parse: Rule<string>): Rule<string> =>
    (value, report, field) => value === '' ? '' : parse(value, report, field);
  const lines = arrayOf(record({ characterId: optional(characterId), speakerName: optional(text), text }));
  const itemId = adventureReference(adventure?.items ?? [], '道具不存在');
  const pictureId = adventureReference(adventure?.pictures ?? [], '圖片不存在');
  const personalSkillId = adventureReference(adventure?.personalSkills ?? [], '技能不存在');
  const result: Rule<EventResult> = (value, report, field) => {
    const kind = isRecord(value) && value.kind;
    switch (kind) {
      case 'gain-gold':
        return record({ kind: choice(kind), amount: nonnegativeInteger })(value, report, field);
      case 'character-joins':
        return record({ kind: choice(kind), characterId })(value, report, field);
      case 'show-dialogue':
        return record({ kind: choice(kind), lines, background: optional(imagePath) })(value, report, field);
      case 'offer-choice':
        return record({ kind: choice(kind), prompt: text, choices: bounded(record({ id: identifier, text, lines })) })(value, report, field);
      case 'gain-item':
        return record({ kind: choice(kind), itemId, count: positiveInteger })(value, report, field);
      case 'unlock-picture':
        return record({ kind: choice(kind), pictureId })(value, report, field);
      case 'learn-skill':
        return record({ kind: choice(kind), characterId, personalSkillId })(value, report, field);
      case 'raise-ability':
        return record({ kind: choice(kind), characterId, ability: growthAbility, amount: positiveInteger })(value, report, field);
      case 'raise-troop-limit':
        return record({ kind: choice(kind), characterId, amount: positiveInteger })(value, report, field);
      default:
        report(field + '.kind', '不支援此事件結果');
    }
  };
  const parse = record<StoryEvent>({ id: identifier, name: text, conditions: arrayOf(condition), results: arrayOf(result) });
  return (value, report, field) => {
    if (!adventure && isRecord(value) && Array.isArray(value.results)) {
      if (!usesAdventure) {
        value.results.forEach((entry, index) => {
          if (isAdventureResult(entry)) report(`results.${index + 1}.kind`, '冒險系統已關閉，已略過此結果');
        });
      }
      value = { ...value, results: value.results.filter(entry => !isAdventureResult(entry)) };
    }
    const event = parse(value, report, field);
    const offers = event?.results.filter(entry => entry.kind === 'offer-choice') ?? [];
    const choices = offers.flatMap(entry => entry.choices.map(option => option.id));
    if (offers.length > 1 || choices.length !== new Set(choices).size) {
      report('results', '事件選項重複');
      return undefined;
    }
    return event;
  };
}

export function resolveEvents(events: StoryEvent[], problems: ContentProblem[], file = 'story-events.json') {
  const remaining = new Set(events.map(event => event.id));
  let previousSize;
  do {
    previousSize = remaining.size;
    events = events.filter(event => {
      const index = event.conditions.findIndex(condition =>
        (condition.kind === 'event-finished' || condition.kind === 'choice-made') &&
        (!remaining.has(condition.eventId) || condition.kind === 'choice-made' &&
          !events.find(entry => entry.id === condition.eventId)?.results.some(result =>
            result.kind === 'offer-choice' && result.choices.some(option => option.id === condition.choiceId))));
      if (index < 0) return true;
      reporter(problems, file, event.id)(`conditions.${index + 1}.eventId`, '指定事件或選項不存在');
      remaining.delete(event.id);
      return false;
    });
  } while (remaining.size < previousSize);
  return events;
}
