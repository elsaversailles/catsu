import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { PortfolioProvider } from "@/lib/portfolio-store";
import { BlobConsole } from "./blob-console";

const ACCOUNT = "anaportfolio";

function renderConsole() {
  return render(
    <PortfolioProvider>
      <BlobConsole />
    </PortfolioProvider>,
  );
}

const guide = () => within(screen.getByRole("complementary", { name: "Lab guide" }));
const nav = () => within(screen.getByRole("navigation", { name: `${ACCOUNT} navigation` }));
const dialog = () => within(screen.getByRole("dialog"));

vi.mock("@/lib/capture", () => ({
  captureTarget: () => document.body,
  captureElement: vi.fn(async () => "data:image/jpeg;base64,SCREENSHOT"),
}));

/** Answers whichever question the guide is showing, until the reflection unlocks. */
async function answerQuestions(user: ReturnType<typeof userEvent.setup>, count: number, first = 1) {
  for (let index = first - 1; index < first - 1 + count; index += 1) {
    const save = guide().getByRole("button", { name: "Save answer and continue" });
    const field = save.closest("form")!.querySelector("textarea")!;
    await user.type(field, `Answer ${index + 1}: what I learned in this step.`);
    await user.click(save);
  }
}

async function fillReflection(user: ReturnType<typeof userEvent.setup>) {
  await user.type(guide().getByLabelText(/what did you build in this project/), "I hosted a website from cloud storage.");
  await user.type(guide().getByLabelText(/most challenging part/), "Getting public access right took a few tries.");
  await user.type(guide().getByLabelText(/most rewarding part/), "Seeing my own page load from the endpoint.");
}

describe("BlobConsole", () => {
  it("walks through the full Azure static website lab and saves the project", async () => {
    const user = userEvent.setup();
    renderConsole();

    expect(screen.getByRole("heading", { level: 1, name: "Storage accounts" })).toBeInTheDocument();
    expect(screen.getByText("No storage accounts to display")).toBeInTheDocument();

    // Create wizard: a taken name fails validation on the review tab.
    await user.click(screen.getByRole("button", { name: "Create storage account" }));
    await user.type(screen.getByLabelText("Resource group"), "rg-portfolio");
    await user.type(screen.getByLabelText("Storage account name"), "storage");
    await user.click(screen.getByRole("button", { name: "Review + create" }));
    expect(screen.getByRole("alert")).toHaveTextContent(/Validation failed/);
    expect(screen.getByRole("button", { name: "Create" })).toBeDisabled();

    await user.click(screen.getByRole("tab", { name: "Basics" }));
    expect(screen.getByText(/already taken/)).toBeInTheDocument();
    const name = screen.getByLabelText("Storage account name");
    await user.clear(name);
    await user.type(name, ACCOUNT);

    await user.click(screen.getByRole("tab", { name: "Advanced" }));
    expect(screen.getByRole("checkbox", { name: /Allow enabling anonymous access/ })).not.toBeChecked();

    await user.click(screen.getByRole("button", { name: "Review + create" }));
    expect(screen.getByText("Validation passed")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Create" }));
    expect(screen.getByRole("heading", { name: "Your deployment is complete" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Go to resource" }));
    expect(guide().getByLabelText(/What is a resource group/)).toBeInTheDocument();
    await answerQuestions(user, 1);
    expect(guide().getByText(/1 of 5 tasks complete/)).toBeInTheDocument();

    // Turn on the static website. The endpoint exists but has no page yet.
    await user.click(nav().getByRole("button", { name: "Static website" }));
    await user.click(screen.getByRole("radio", { name: "Enabled" }));
    await user.type(screen.getByLabelText("Index document name"), "index.html");
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(screen.getByRole("status")).toHaveTextContent("Saved the static website settings.");
    await answerQuestions(user, 1, 2);
    await user.click(screen.getByRole("button", { name: /z13\.web\.core\.windows\.net/ }));
    expect(dialog().getByText(/WebContentNotFound/)).toBeInTheDocument();
    await user.click(dialog().getByRole("button", { name: "Close" }));

    // Upload to $web with the Cool tier, then fix it.
    await user.click(nav().getByRole("button", { name: "Containers" }));
    await user.click(screen.getByRole("button", { name: "$web" }));
    await user.click(screen.getAllByRole("button", { name: "Upload" })[0]);
    await user.click(dialog().getByRole("button", { name: "Browse for files" }));
    const title = dialog().getByLabelText("Page title");
    await user.clear(title);
    await user.type(title, "Ana's Azure site");
    await user.selectOptions(dialog().getByLabelText("Access tier"), "Cool");
    await user.click(dialog().getByRole("button", { name: "Upload" }));
    expect(screen.getByRole("cell", { name: "Cool" })).toBeInTheDocument();
    expect(guide().getByText(/charges more for each read/)).toBeInTheDocument();

    await user.click(screen.getByRole("checkbox", { name: "Select index.html" }));
    await user.click(screen.getByRole("button", { name: "Change tier" }));
    await user.click(dialog().getByRole("radio", { name: /^Hot/ }));
    await user.click(dialog().getByRole("button", { name: "Save" }));
    expect(screen.getByRole("cell", { name: "Hot" })).toBeInTheDocument();

    // The website endpoint works even though anonymous blob access is off.
    await user.click(nav().getByRole("button", { name: "Static website" }));
    await user.click(screen.getByRole("button", { name: /z13\.web\.core\.windows\.net/ }));
    expect(dialog().getByText(/200 OK/)).toBeInTheDocument();
    expect(dialog().getByText("Ana's Azure site")).toBeInTheDocument();
    await user.click(dialog().getByRole("button", { name: "Close" }));

    // The plain blob URL stays blocked.
    await user.click(nav().getByRole("button", { name: "Containers" }));
    await user.click(screen.getByRole("button", { name: "$web" }));
    await user.click(screen.getByRole("button", { name: "index.html" }));
    await user.click(dialog().getByRole("button", { name: "Open URL" }));
    expect(dialog().getByText(/PublicAccessNotPermitted/)).toBeInTheDocument();
    await user.click(dialog().getByRole("button", { name: "Close" }));

    await answerQuestions(user, 3, 3);
    expect(guide().getByText(/5 of 5 tasks complete/)).toBeInTheDocument();
    await fillReflection(user);
    await user.click(guide().getByRole("button", { name: "Finish lab and create project" }));

    expect(await screen.findByRole("heading", { name: "Your project page is ready." })).toBeInTheDocument();
    expect(screen.getByText("Lab complete · Microsoft Azure")).toBeInTheDocument();
    await waitFor(() => {
      const saved = JSON.parse(window.localStorage.getItem("portfolio-labs:portfolio:v1") ?? "null");
      expect(saved.projects).toHaveLength(1);
      expect(saved.projects[0]).toMatchObject({
        id: "static-website-azure",
        provider: "azure",
        containerName: ACCOUNT,
        siteTitle: "Ana's Azure site",
        tier: "Hot",
        rationale: "Answer 3: what I learned in this step.",
      });
      expect(saved.projects[0].writeUp.sections.map((section: { taskId: string }) => section.taskId)).toEqual([
        "create-account",
        "static-website",
        "upload-index",
        "visit-site",
        "compare-blob-url",
      ]);
      expect(saved.projects[0].writeUp.sections[0].imageKey).toBe("project:static-website-azure:create-account");
    });
  });

  it("refuses to overwrite a blob unless Overwrite is selected", async () => {
    const user = userEvent.setup();
    renderConsole();

    await user.click(screen.getByRole("button", { name: "Create storage account" }));
    await user.type(screen.getByLabelText("Resource group"), "rg-portfolio");
    await user.type(screen.getByLabelText("Storage account name"), ACCOUNT);
    await user.click(screen.getByRole("button", { name: "Review + create" }));
    await user.click(screen.getByRole("button", { name: "Create" }));
    await user.click(screen.getByRole("button", { name: "Go to resource" }));
    await user.click(nav().getByRole("button", { name: "Static website" }));
    await user.click(screen.getByRole("radio", { name: "Enabled" }));
    await user.type(screen.getByLabelText("Index document name"), "index.html");
    await user.click(screen.getByRole("button", { name: "Save" }));
    await user.click(nav().getByRole("button", { name: "Containers" }));
    await user.click(screen.getByRole("button", { name: "$web" }));

    for (let attempt = 0; attempt < 2; attempt += 1) {
      await user.click(screen.getAllByRole("button", { name: "Upload" })[0]);
      await user.click(dialog().getByRole("button", { name: "Browse for files" }));
      await user.click(dialog().getByRole("button", { name: "Upload" }));
    }
    expect(dialog().getByRole("alert")).toHaveTextContent(/Overwrite if files already exist/);
    await user.click(dialog().getByRole("checkbox", { name: "Overwrite if files already exist" }));
    await user.click(dialog().getByRole("button", { name: "Upload" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});
