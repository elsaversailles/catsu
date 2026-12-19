import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AccountValue } from "@/lib/account/account-provider";
import { AccountMenu } from "./account-menu";

const account = vi.hoisted(() => ({ value: null as unknown as AccountValue }));

vi.mock("@/lib/account/account-provider", () => ({ useAccount: () => account.value }));

const signIn = vi.fn(async () => {});
const signOut = vi.fn(async () => true);

beforeEach(() => {
  account.value = { status: "signed-out", user: null, signIn, signOut };
});

describe("AccountMenu", () => {
  it("shows Sign in when signed out and starts sign-in on click", async () => {
    render(<AccountMenu />);
    await userEvent.click(screen.getByRole("button", { name: "Sign in" }));
    expect(signIn).toHaveBeenCalledTimes(1);
  });

  it("shows only a placeholder while loading", () => {
    account.value = { ...account.value, status: "loading" };
    render(<AccountMenu />);
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("shows the name and email in the menu and signs out", async () => {
    account.value = {
      status: "signed-in",
      user: { id: "u1", name: "Ada Lovelace", email: "ada@example.com", image: null },
      signIn,
      signOut,
    };
    render(<AccountMenu />);
    const button = screen.getByRole("button", { name: /Account menu for Ada Lovelace/ });
    expect(button).toHaveAttribute("aria-haspopup", "menu");
    await userEvent.click(button);
    expect(screen.getByText("ada@example.com")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("menuitem", { name: "Sign out" }));
    expect(signOut).toHaveBeenCalledTimes(1);
  });

  it("closes on Escape and returns focus to the button", async () => {
    account.value = {
      status: "signed-in",
      user: { id: "u1", name: "Ada Lovelace", email: "ada@example.com", image: null },
      signIn,
      signOut,
    };
    render(<AccountMenu />);
    const button = screen.getByRole("button", { name: /Account menu/ });
    await userEvent.click(button);
    expect(screen.getByRole("menu")).toBeInTheDocument();
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    expect(button).toHaveFocus();
  });
});