import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AccountValue } from "@/lib/account/account-provider";
import { OWNER_KEY, PORTFOLIO_KEY, UNCLAIMED_KEY } from "@/lib/account/local-data";
import { emptyPortfolio, PortfolioProvider } from "@/lib/portfolio-store";
import { project, signedInAccount, stubFetch, USER_ID } from "@/test/account-fixtures";
import { ImportProgressDialog } from "./import-progress-dialog";

const account = vi.hoisted(() => ({ value: null as AccountValue | null }));
vi.mock("@/lib/account/account-provider", () => ({
  useAccount: () =>
    account.value ?? { status: "signed-out", user: null, signIn: async () => {}, signOut: async () => true },
}));

const browserPortfolio = { ...emptyPortfolio, projects: [project()] };

beforeEach(() => {
  account.value = signedInAccount();
  window.localStorage.setItem(PORTFOLIO_KEY, JSON.stringify(browserPortfolio));
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe("ImportProgressDialog", () => {
  it("counts what was found and offers both choices", async () => {
    const onAdd = vi.fn();
    const onSkip = vi.fn();
    const user = userEvent.setup();
    render(<ImportProgressDialog projects={1} labs={2} busy={false} failed={false} onAdd={onAdd} onSkip={onSkip} />);
    expect(screen.getByRole("dialog", { name: "Add your saved work?" })).toHaveTextContent(
      "1 finished project and 2 labs in progress",
    );
    await user.click(screen.getByRole("button", { name: "Add to my account" }));
    await user.click(screen.getByRole("button", { name: "Not now" }));
    expect(onAdd).toHaveBeenCalledTimes(1);
    expect(onSkip).toHaveBeenCalledTimes(1);
  });

  it("adds this browser's work to the account on first sign-in", async () => {
    const calls = stubFetch((call) =>
      call.url === "/api/portfolio" ? { status: 200, body: { profile: null, projects: [project()] } } : { status: 200, body: {} },
    );
    const user = userEvent.setup();
    render(<PortfolioProvider>page</PortfolioProvider>);
    await user.click(await screen.findByRole("button", { name: "Add to my account" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    const sent = calls.find((call) => call.url === "/api/portfolio/import");
    expect(sent?.method).toBe("POST");
    expect(sent?.body).toMatchObject({ projects: [{ id: "static-website-aws" }], labs: [] });
    expect(window.localStorage.getItem(OWNER_KEY)).toBe(USER_ID);
  });

  it("keeps the browser's work aside when the learner says Not now", async () => {
    stubFetch(() => ({ status: 200, body: { profile: null, projects: [] } }));
    const user = userEvent.setup();
    render(<PortfolioProvider>page</PortfolioProvider>);
    await user.click(await screen.findByRole("button", { name: "Not now" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(JSON.parse(window.localStorage.getItem(UNCLAIMED_KEY) ?? "null")?.projects).toHaveLength(1);
    expect(JSON.parse(window.localStorage.getItem(PORTFOLIO_KEY) ?? "null")?.projects).toHaveLength(0);
    expect(window.localStorage.getItem(OWNER_KEY)).toBe(USER_ID);
  });

  it("doesn't ask when signed out", () => {
    account.value = null;
    render(<PortfolioProvider>page</PortfolioProvider>);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});