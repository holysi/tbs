export function describeError(error: unknown, fallbackMessage: string): string {
  return error instanceof Error && error.message.trim() !== '' ? error.message : fallbackMessage;
}
