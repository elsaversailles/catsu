/**
 * Guide text with emphasis. A lab's hint is built from a template, and the
 * parts filled in from the learner's own state (a resource name, a list of
 * what is still missing) read better in bold. Wrap each of those values in
 * `dyn(...)` where the hint is built; the guide renders the marked parts bold.
 *
 *   hint: `Still to test: ${dyn(remaining.join(", "))}.`
 *
 * The text stays a plain string, so it can be stored, compared and passed
 * around like any other. Use `plainGuideText` to read it without the marks.
 */

const MARK = "**";

/** Marks a value to be shown in bold. Empty values are left alone. */
export function dyn(value: string | number | boolean | null | undefined): string {
  const text = String(value ?? "");
  // A value that already holds a mark would end the bold early, so drop its marks.
  const clean = text.split(MARK).join("");
  return clean === "" ? "" : `${MARK}${clean}${MARK}`;
}

export interface GuideTextPart {
  text: string;
  bold: boolean;
}

/** Splits text into plain and bold parts. An unpaired mark is kept as plain text. */
export function parseGuideText(text: string): GuideTextPart[] {
  const pieces = text.split(MARK);
  if (pieces.length % 2 === 0) {
    return [{ text, bold: false }];
  }
  const parts: GuideTextPart[] = [];
  pieces.forEach((piece, index) => {
    if (piece !== "") {
      parts.push({ text: piece, bold: index % 2 === 1 });
    }
  });
  return parts;
}

/** The text as the learner reads it, without the marks. */
export function plainGuideText(text: string): string {
  return parseGuideText(text)
    .map((part) => part.text)
    .join("");
}
