import { describe, expect, it } from "vitest";
import { emptyPortfolio, readPortfolio } from "./portfolio-store";

describe("portfolio storage", () => {
  it("returns an empty portfolio when nothing has been saved", () => {
    expect(readPortfolio(null)).toEqual(emptyPortfolio);
  });

  it("returns an empty portfolio for malformed JSON", () => {
    expect(readPortfolio("{not json")).toEqual(emptyPortfolio);
  });

  it("rejects data with the wrong shape", () => {
    expect(readPortfolio(JSON.stringify({ version: 1, projects: [] }))).toEqual(
      emptyPortfolio,
    );
  });

  it("reads a saved portfolio", () => {
    const saved = {
      ...emptyPortfolio,
      profile: { displayName: "Ana", headline: "Cloud learner" },
    };
    expect(readPortfolio(JSON.stringify(saved))).toEqual(saved);
  });
});
