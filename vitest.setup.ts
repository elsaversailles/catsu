import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterEach, beforeAll } from "vitest";

// Some test files run in the node environment, which has no window.
const hasWindow = typeof window !== "undefined";

beforeAll(() => {
  if (hasWindow) {
    // jsdom doesn't implement scrolling.
    window.scrollTo = () => {};
  }
});

afterEach(() => {
  if (hasWindow) {
    cleanup();
    window.localStorage.clear();
  }
});
