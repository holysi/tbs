const wordsBeforePattern = new Set(['return', 'typeof', 'case', 'in', 'of', 'delete', 'void', 'throw', 'new', 'else', 'do', 'await', 'yield']);
const symbolsBeforePattern = '(,=:[!&|?{};+-*%<>~^';

function endOfQuotedText(text: string, start: number, quote: string): number {
  let index = start + 1;
  while (index < text.length && text[index] !== quote) {
    index += text[index] === '\\' ? 2 : 1;
  }
  return index + 1;
}

function endOfPattern(text: string, start: number): number {
  let index = start + 1;
  let insideBrackets = false;
  while (index < text.length && text[index] !== '\n') {
    const character = text[index];
    if (character === '\\') {
      index += 2;
      continue;
    }
    if (character === '[') insideBrackets = true;
    if (character === ']') insideBrackets = false;
    if (character === '/' && !insideBrackets) return index + 1;
    index += 1;
  }
  return index;
}

function lineNumberAt(text: string, index: number): number {
  return text.slice(0, index).split('\n').length;
}

function canStartPattern(previousText: string): boolean {
  const trimmed = previousText.trimEnd();
  if (trimmed === '') return true;
  const lastWord = trimmed.match(/[A-Za-z]+$/)?.[0];
  if (lastWord !== undefined) return wordsBeforePattern.has(lastWord);
  return symbolsBeforePattern.includes(trimmed.at(-1) ?? '');
}

export function findScriptComments(text: string): number[] {
  const lines: number[] = [];
  const templateDepths: number[] = [];
  let braceDepth = 0;
  let index = 0;

  const skipTemplateText = (start: number): number => {
    let position = start;
    while (position < text.length) {
      if (text[position] === '\\') {
        position += 2;
      } else if (text[position] === '`') {
        return position + 1;
      } else if (text.startsWith('${', position)) {
        templateDepths.push(braceDepth);
        braceDepth += 1;
        return position + 2;
      } else {
        position += 1;
      }
    }
    return position;
  };

  while (index < text.length) {
    const character = text[index];
    if (character === '"' || character === "'") {
      index = endOfQuotedText(text, index, character);
    } else if (character === '`') {
      index = skipTemplateText(index + 1);
    } else if (text.startsWith('//', index)) {
      lines.push(lineNumberAt(text, index));
      const lineEnd = text.indexOf('\n', index);
      index = lineEnd === -1 ? text.length : lineEnd;
    } else if (text.startsWith('/*', index)) {
      lines.push(lineNumberAt(text, index));
      const commentEnd = text.indexOf('*/', index + 2);
      index = commentEnd === -1 ? text.length : commentEnd + 2;
    } else if (character === '/' && canStartPattern(text.slice(0, index))) {
      index = endOfPattern(text, index);
    } else if (character === '{') {
      braceDepth += 1;
      index += 1;
    } else if (character === '}') {
      braceDepth -= 1;
      index += 1;
      if (templateDepths.at(-1) === braceDepth) {
        templateDepths.pop();
        index = skipTemplateText(index);
      }
    } else {
      index += 1;
    }
  }
  return lines;
}

export function findMarkedComments(text: string, marker: string): number[] {
  const lines: number[] = [];
  let index = text.indexOf(marker);
  while (index !== -1) {
    lines.push(lineNumberAt(text, index));
    index = text.indexOf(marker, index + marker.length);
  }
  return lines;
}
