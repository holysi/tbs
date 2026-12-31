const chinese = /\p{Script=Han}/u;

export function findTexts(source: string): string[] {
  const found: string[] = [];

  function keep(text: string): void {
    if (chinese.test(text)) found.push(text);
  }

  function readQuoted(start: number, quote: string): number {
    let index = start;
    let text = '';
    while (index < source.length && source[index] !== quote) {
      if (source[index] === '\\') index += 1;
      text += source[index];
      index += 1;
    }
    keep(text);
    return index + 1;
  }

  function readTemplate(start: number): number {
    let index = start;
    let text = '';
    while (index < source.length && source[index] !== '`') {
      if (source.startsWith('${', index)) {
        index = readCode(index + 2, true);
        text += '{}';
        continue;
      }
      if (source[index] === '\\') index += 1;
      text += source[index];
      index += 1;
    }
    keep(text);
    return index + 1;
  }

  function readCode(start: number, isInsideTemplate: boolean): number {
    let index = start;
    let depth = 0;
    while (index < source.length) {
      const character = source[index]!;
      if (character === '"' || character === "'") {
        index = readQuoted(index + 1, character);
      } else if (character === '`') {
        index = readTemplate(index + 1);
      } else {
        if (character === '{') depth += 1;
        if (character === '}') {
          if (isInsideTemplate && depth === 0) return index + 1;
          depth -= 1;
        }
        index += 1;
      }
    }
    return index;
  }

  readCode(0, false);
  return found;
}
