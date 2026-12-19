import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { S3Console } from "@/components/console/s3-console";
import { answerQuestions, guide, renderConsole, type User } from "@/components/console/test-helpers";
import { readLocalSnapshot, writeLocalSnapshot, type LabSnapshot } from "@/lib/progress/lab-snapshot";
import { CloudLab } from "./cloud-console";

vi.mock("@/lib/capture", () => ({
  captureTarget: () => document.body,
  captureElement: vi.fn(async () => "data:image/jpeg;base64,SCREENSHOT"),
}));

const lab = <CloudLab labId="static-website" provider="aws" tour={false} console={S3Console} />;

async function workThroughFirstTask(user: User) {
  await user.click(screen.getAllByRole("button", { name: /Amazon S3/ })[0]);
  await user.click(screen.getAllByRole("button", { name: "Create bucket" })[0]);
  await user.type(screen.getByRole("textbox", { name: "Bucket name" }), "ana-portfolio-site");
  await user.click(screen.getByRole("button", { name: "Create bucket" }));
  await answerQuestions(user, 1);
}

describe("lab progress", () => {
  it("restores the sim, answers and place after a refresh", async () => {
    const user = userEvent.setup();
    const first = renderConsole(lab);
    await workThroughFirstTask(user);
    expect(guide().getByText("1 of 6 tasks complete")).toBeInTheDocument();
    // Unmounting is what a refresh does: pending changes are written.
    first.unmount();
    expect(readLocalSnapshot("static-website", "aws")?.answers).toHaveProperty("create-bucket");

    renderConsole(lab);
    expect(guide().getByText("1 of 6 tasks complete")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1, name: "Buckets" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "ana-portfolio-site" })).toBeInTheDocument();
    expect(guide().getByRole("button", { name: /^Edit answer for/ })).toBeInTheDocument();
  });

  it("starts the lab again after Start over is confirmed", async () => {
    const user = userEvent.setup();
    renderConsole(lab);
    await workThroughFirstTask(user);
    await user.click(guide().getByRole("button", { name: "Start over" }));
    await user.click(guide().getByRole("button", { name: "Yes, start over" }));
    expect(guide().getByText("0 of 6 tasks complete")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1, name: /Console Home/ })).toBeInTheDocument();
    expect(readLocalSnapshot("static-website", "aws")).toBeNull();
  });

  it("starts fresh with a notice when the saved lab is from an older version", async () => {
    const stale: LabSnapshot = {
      format: 1,
      labId: "static-website",
      provider: "aws",
      stateVersion: 99,
      sim: {},
      answers: { "create-bucket": "An old answer that no longer applies." },
      reflection: { intro: "", hardest: "", rewarding: "" },
      startedAt: 1,
      captured: [],
      place: "service",
      recent: ["s3"],
      updatedAt: 1,
      revision: 0,
      dirty: true,
    };
    writeLocalSnapshot(stale);
    renderConsole(lab);
    expect(await screen.findByText(/was updated since your last visit/)).toBeInTheDocument();
    expect(guide().getByText("0 of 6 tasks complete")).toBeInTheDocument();
    expect(readLocalSnapshot("static-website", "aws")).toBeNull();
  });
});
