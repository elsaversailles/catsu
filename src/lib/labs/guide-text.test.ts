import { describe, expect, it } from "vitest";
import { dyn, parseGuideText, plainGuideText } from "./guide-text";

describe("guide text", () => {
  it("marks dynamic values and splits them back into parts", () => {
    const text = `Still to test: ${dyn("GET /a, DELETE /a")}.`;
    expect(parseGuideText(text)).toEqual([
      { text: "Still to test: ", bold: false },
      { text: "GET /a, DELETE /a", bold: true },
      { text: ".", bold: false },
    ]);
    expect(plainGuideText(text)).toBe("Still to test: GET /a, DELETE /a.");
  });

  it("handles several values, numbers and empty values", () => {
    expect(parseGuideText(`${dyn("a")} and ${dyn(2)}${dyn("")}`).map((part) => part.bold)).toEqual([true, false, true]);
  });

  it("cannot be broken by a value that holds a mark", () => {
    expect(plainGuideText(`x ${dyn("a**b")} y`)).toBe("x ab y");
  });

  it("keeps an unpaired mark as plain text", () => {
    expect(parseGuideText("2 ** 3")).toEqual([{ text: "2 ** 3", bold: false }]);
  });
});
