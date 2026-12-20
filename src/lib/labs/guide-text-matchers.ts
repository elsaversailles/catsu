import { plainGuideText } from "./guide-text";

/** For tests: matches a hint by what the learner reads, ignoring the bold marks. */
export function hintMatching(pattern: RegExp) {
  return { asymmetricMatch: (actual: unknown) => typeof actual === "string" && pattern.test(plainGuideText(actual)) };
}

/** For tests: matches a hint that reads exactly `text`, ignoring the bold marks. */
export function hintEquals(text: string) {
  return { asymmetricMatch: (actual: unknown) => typeof actual === "string" && plainGuideText(actual) === text };
}
