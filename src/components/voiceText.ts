/** Strips emoji/markdown so the voice reads naturally. */
export function forSpeech(text: string): string {
  return text
    .replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/gu, "")
    .replace(/[*_#>`]/g, "")
    .replace(/(^|\s)\d+\)\s*/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
}
