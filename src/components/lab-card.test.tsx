import { render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { getLab } from "@/lib/labs/catalog";
import { PortfolioProvider } from "@/lib/portfolio-store";
import { LabCard } from "./lab-card";

const KEY = "portfolio-labs:portfolio:v1";

function seed(projects: Array<{ labId: string; provider: "aws" | "azure" }>) {
  window.localStorage.setItem(
    KEY,
    JSON.stringify({
      version: 1,
      profile: { displayName: "Ana", headline: "Cloud learner" },
      projects: projects.map((project) => ({ id: `${project.labId}-${project.provider}`, ...project })),
    }),
  );
}

function renderCard(labId: "static-website" | "secure-account") {
  return render(
    <PortfolioProvider>
      <ul>
        <LabCard lab={getLab(labId)} />
      </ul>
    </PortfolioProvider>,
  );
}

afterEach(() => window.localStorage.clear());

describe("LabCard", () => {
  it("invites the learner to start a lab they haven't finished", async () => {
    seed([{ labId: "secure-account", provider: "aws" }]);
    renderCard("static-website");
    expect(await screen.findByText(/Start lab/)).toBeInTheDocument();
    expect(screen.queryByText(/Completed/)).toBeNull();
    expect(screen.queryByText(/Redo lab/)).toBeNull();
  });

  it("marks the finished version of a lab and offers a redo", async () => {
    seed([{ labId: "static-website", provider: "aws" }]);
    renderCard("static-website");
    expect(await screen.findByText("Completed on AWS")).toBeInTheDocument();
    expect(screen.getByText(/Redo lab/)).toBeInTheDocument();
    expect(screen.queryByText(/Start lab/)).toBeNull();
    // Only the AWS version carries the "completed" note for screen readers.
    const aws = screen.getByText("AWS").closest("figure")!;
    const azure = screen.getByText("Azure").closest("figure")!;
    expect(within(aws).getByText("(completed)")).toBeInTheDocument();
    expect(within(azure).queryByText("(completed)")).toBeNull();
  });

  it("reads just 'Completed' once both versions are done", async () => {
    seed([
      { labId: "static-website", provider: "aws" },
      { labId: "static-website", provider: "azure" },
    ]);
    renderCard("static-website");
    expect(await screen.findByText("Completed")).toBeInTheDocument();
    expect(screen.getAllByText("(completed)")).toHaveLength(2);
  });
});
