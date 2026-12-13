import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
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
    expect(guide().getByText(/1 of 6 tasks complete/)).toBeInTheDocument();

    // Turn on the static website. The endpoint exists but has no page yet.
    await user.click(nav().getByRole("button", { name: "Static website" }));
    await user.click(screen.getByRole("radio", { name: "Enabled" }));
    await user.type(screen.getByLabelText("Index document name"), "index.html");
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(screen.getByRole("status")).toHaveTextContent("Saved the static website settings.");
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

    expect(guide().getByText(/5 of 6 tasks complete/)).toBeInTheDocument();

    await user.type(
      guide().getByLabelText(/Why does the Hot access tier fit/),
      "Visitors read the page every day, and Hot has the cheapest reads.",
    );
    await user.click(guide().getByRole("button", { name: "Finish lab and create project" }));

    expect(screen.getByRole("heading", { name: "Your project page is ready." })).toBeInTheDocument();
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
      });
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
