import { act, renderHook, waitFor } from "@testing-library/react";
import { createElement, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { project, signedInAccount, stubFetch, USER_ID } from "@/test/account-fixtures";
import type { AccountValue } from "./account/account-provider";
import { OWNER_KEY } from "./account/local-data";
import { emptyPortfolio, PortfolioProvider, readPortfolio, usePortfolio, usePortfolioSync } from "./portfolio-store";

const accountRef = vi.hoisted(() => ({ current: null as AccountValue | null }));
vi.mock("./account/account-provider", () => ({
  useAccount: () =>
    accountRef.current ?? { status: "signed-out", user: null, signIn: async () => {}, signOut: async () => true },
}));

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

describe("portfolio sync with the account", () => {
  const account = { value: signedInAccount() };
  beforeEach(() => {
    account.value = signedInAccount();
    accountRef.current = account.value;
    window.localStorage.setItem(OWNER_KEY, USER_ID);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });
  const wrapper = ({ children }: { children: ReactNode }) => createElement(PortfolioProvider, null, children);

  it("replaces this browser's portfolio with the account's", async () => {
    stubFetch(() => ({ status: 200, body: { profile: { displayName: "Ana", headline: "Builder" }, projects: [project()] } }));
    const { result } = renderHook(() => usePortfolio(), { wrapper });
    await waitFor(() => expect(result.current.portfolio.projects).toHaveLength(1));
    expect(result.current.portfolio.profile.displayName).toBe("Ana");
  });

  it("sends a finished project and a debounced profile to the account", async () => {
    const calls = stubFetch((call) =>
      call.method === "GET" ? { status: 200, body: { profile: null, projects: [] } } : { status: 200, body: {} },
    );
    const { result } = renderHook(() => usePortfolio(), { wrapper });
    await waitFor(() => expect(calls.some((call) => call.url === "/api/portfolio")).toBe(true));
    await act(() => new Promise((resolve) => setTimeout(resolve, 0)));
    act(() => result.current.saveProject(project()));
    await waitFor(() =>
      expect(calls.some((call) => call.method === "PUT" && call.url === "/api/portfolio/projects/static-website-aws")).toBe(true),
    );
    act(() => {
      result.current.updateProfile({ displayName: "A" });
      result.current.updateProfile({ displayName: "An" });
      result.current.updateProfile({ displayName: "Ana" });
    });
    await waitFor(() => expect(calls.filter((call) => call.url === "/api/portfolio/profile")).toHaveLength(1), {
      timeout: 3000,
    });
    expect(calls.find((call) => call.url === "/api/portfolio/profile")?.body).toMatchObject({ displayName: "Ana" });
  });

  it("keeps the change and reports it when the account can't be reached", async () => {
    stubFetch((call) => (call.method === "GET" ? { status: 200, body: { profile: null, projects: [] } } : { status: 500 }));
    const { result } = renderHook(() => ({ portfolio: usePortfolio(), sync: usePortfolioSync() }), { wrapper });
    await waitFor(() => expect(result.current.portfolio.hydrated).toBe(true));
    await act(() => new Promise((resolve) => setTimeout(resolve, 50)));
    act(() => result.current.portfolio.saveProject(project()));
    await waitFor(() => expect(result.current.sync.syncError).toBe(true));
    expect(result.current.portfolio.portfolio.projects).toHaveLength(1);
  });
});
