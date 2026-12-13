import { describe, expect, it } from "vitest";
import { isContainerNameValid } from "./static-website";

describe("isContainerNameValid", () => {
  it("applies S3 bucket naming rules", () => {
    expect(isContainerNameValid("aws", "my-first-site")).toBe(true);
    expect(isContainerNameValid("aws", "my.first.site")).toBe(true);
    expect(isContainerNameValid("aws", "My-First-Site")).toBe(false);
    expect(isContainerNameValid("aws", "ab")).toBe(false);
    expect(isContainerNameValid("aws", "-starts-with-hyphen")).toBe(false);
    expect(isContainerNameValid("aws", "double..dots")).toBe(false);
    expect(isContainerNameValid("aws", "dot.-hyphen")).toBe(false);
  });

  it("applies Azure storage account naming rules", () => {
    expect(isContainerNameValid("azure", "myfirstsite")).toBe(true);
    expect(isContainerNameValid("azure", "my-first-site")).toBe(false);
    expect(isContainerNameValid("azure", "a".repeat(25))).toBe(false);
    expect(isContainerNameValid("azure", "UPPER")).toBe(false);
  });
});
