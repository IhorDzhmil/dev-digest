/** Rough size for the editor; the exact number is in the run trace. */
export function approxTokens(text: string): number {
  return Math.ceil(text.length / 4);
}

export function isHeading(line: string): boolean {
  return /^#{1,6}\s/.test(line);
}
