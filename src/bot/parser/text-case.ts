/**
 * The tokenizer works on lowercased text. These helpers put the user's own
 * letter case back into the reminder text it extracts.
 */

/**
 * Maps each word of `lowered` (a lowercased subsequence of `original`'s words)
 * back to the word as the user typed it. Matches from the end, since the
 * reminder text usually follows the date/time part. A word that can't be
 * matched stays lowercased.
 */
export function restoreCase(lowered: string, original: string): string {
  const originalWords = original.split(" ");
  const words = lowered.split(" ");
  const restored: string[] = new Array(words.length);

  let searchFrom = originalWords.length - 1;
  for (let i = words.length - 1; i >= 0; i--) {
    let k = searchFrom;
    while (k >= 0 && originalWords[k].toLowerCase() !== words[i]) k--;
    if (k < 0) {
      restored[i] = words[i];
    } else {
      restored[i] = originalWords[k];
      searchFrom = k - 1;
    }
  }

  return restored.join(" ");
}

/**
 * Lowercases the first letter so the text reads as a phrase inside a sentence
 * ("Сделать зарядку" → "сделать зарядку"). Leaves abbreviations alone
 * ("МТС оплатить" stays as is).
 */
export function lowerFirst(text: string): string {
  if (text.length === 0) return text;
  const [first, second] = Array.from(text);
  const secondIsUpper =
    second !== undefined && second !== second.toLowerCase();
  if (secondIsUpper) return text;
  return first.toLowerCase() + text.slice(first.length);
}
