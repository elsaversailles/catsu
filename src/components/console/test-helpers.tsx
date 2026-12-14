/**
 * Helpers for console tests. Each test file must still mock screenshots:
 *
 *   vi.mock("@/lib/capture", () => ({
 *     captureTarget: () => document.body,
 *     captureElement: vi.fn(async () => "data:image/jpeg;base64,SCREENSHOT"),
 *   }));
 */

import { render, screen, within } from "@testing-library/react";
import type userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { PortfolioProvider } from "@/lib/portfolio-store";
import type { CompletedProject } from "@/lib/labs/types";

export type User = ReturnType<typeof userEvent.setup>;

export function renderConsole(ui: ReactNode) {
  return render(<PortfolioProvider>{ui}</PortfolioProvider>);
}

export function guide() {
  return within(screen.getByRole("complementary", { name: "Lab guide" }));
}

/** Answers whichever question the guide is showing, `count` times. */
export async function answerQuestions(user: User, count: number) {
  for (let index = 0; index < count; index += 1) {
    const save = guide().getByRole("button", { name: "Save answer and continue" });
    const field = save.closest("form")!.querySelector("textarea")!;
    await user.type(field, `Answer ${index + 1}: what I learned in this step.`);
    await user.click(save);
  }
}

export async function fillReflection(user: User) {
  await user.type(guide().getByLabelText(/what did you build in this project/), "I built this project in a simulated console.");
  await user.type(guide().getByLabelText(/most challenging part/), "Getting the settings right took a few tries.");
  await user.type(guide().getByLabelText(/most rewarding part/), "Seeing every check in the guide turn green.");
}

/** Answers the current question, fills the reflection and finishes the lab. */
export async function finishLab(user: User) {
  await fillReflection(user);
  await user.click(guide().getByRole("button", { name: "Finish lab and create project" }));
  await screen.findByRole("heading", { name: "Your project page is ready." });
}

export function savedProjects(): CompletedProject[] {
  return JSON.parse(window.localStorage.getItem("portfolio-labs:portfolio:v1") ?? "null")?.projects ?? [];
}

export function completedCount(): number {
  const text = guide().getByText(/of \d+ tasks complete/).textContent ?? "";
  return Number(text.split(" ")[0]);
}
