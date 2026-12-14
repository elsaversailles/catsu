import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { CostConsole } from "./cost-console";
import { answerQuestions, completedCount, finishLab, guide, renderConsole, savedProjects, type User } from "./test-helpers";

vi.mock("@/lib/capture", () => ({
  captureTarget: () => document.body,
  captureElement: vi.fn(async () => "data:image/jpeg;base64,SCREENSHOT"),
}));

const nav = () => within(screen.getByRole("navigation", { name: /navigation$/ }));

async function addTag(user: User, name: string, value: string) {
  await user.type(screen.getAllByLabelText("Tag name").at(-1)!, name);
  await user.type(screen.getAllByLabelText("Tag value").at(-2)!, value);
}

describe("CostConsole", () => {
  it("walks through the Azure cost lab and saves the project", async () => {
    const user = userEvent.setup();
    renderConsole(<CostConsole />);
    expect(screen.getByRole("heading", { level: 1, name: "Cost Management | Budgets" })).toBeInTheDocument();

    // Cost analysis has no tags to group by yet.
    await user.click(nav().getByRole("button", { name: "Cost analysis" }));
    expect(screen.getByRole("option", { name: /no tags found/ })).toBeDisabled();

    // Create a budget: validation first, then a budget with only an actual alert.
    await user.click(nav().getByRole("button", { name: "Budgets" }));
    await user.click(screen.getByRole("button", { name: "+ Add" }));
    expect(screen.getByRole("tab", { name: "Create a budget" })).toHaveAttribute("aria-selected", "true");
    await user.click(screen.getByRole("button", { name: "Next >" }));
    expect(screen.getByText("Budget name is required.")).toBeInTheDocument();
    await user.type(screen.getByLabelText("Name"), "team budget");
    expect(screen.getByText(/letters, numbers, underscores, and hyphens/)).toBeInTheDocument();
    await user.clear(screen.getByLabelText("Name"));
    await user.type(screen.getByLabelText("Name"), "team-monthly");
    expect(screen.getByLabelText("Reset period")).toHaveValue("Monthly");
    expect(screen.getByText(/Suggested budget: \$50.00/)).toBeInTheDocument();
    await user.type(screen.getByLabelText("Amount ($)"), "50");
    await user.click(screen.getByRole("button", { name: "Next >" }));
    expect(screen.getByRole("tab", { name: "Set alerts" })).toHaveAttribute("aria-selected", "true");
    await user.type(screen.getAllByLabelText("% of budget")[0], "80");
    expect(within(screen.getByRole("table", { name: "Alert conditions" })).getByText("$40.00")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Create" }));
    expect(screen.getByText(/at least one alert recipient/)).toBeInTheDocument();
    await user.type(screen.getAllByLabelText("Alert recipient email")[0], "team@example.com");
    await user.click(screen.getByRole("button", { name: "Create" }));
    expect(screen.getByText("Budget team-monthly was created.")).toBeInTheDocument();
    const budgets = within(screen.getByRole("table", { name: "Budgets" }));
    expect(budgets.getByText("$50.00")).toBeInTheDocument();
    await answerQuestions(user, 1);
    expect(guide().getByText(/only have Actual alerts/)).toBeInTheDocument();

    // Month-to-date spend (about $32) hasn't reached 80% ($40), so no alert has fired.
    await user.click(nav().getByRole("button", { name: "Cost alerts" }));
    expect(screen.getByText("No alerts")).toBeInTheDocument();

    // Add a forecasted condition.
    await user.click(nav().getByRole("button", { name: "Budgets" }));
    await user.click(screen.getByRole("button", { name: "team-monthly" }));
    await user.click(screen.getByRole("button", { name: "Next >" }));
    await user.selectOptions(screen.getAllByLabelText("Type")[1], "Forecasted");
    await user.type(screen.getAllByLabelText("% of budget")[1], "100");
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(screen.getByText("Budget team-monthly was updated.")).toBeInTheDocument();
    await answerQuestions(user, 1);

    // Tagging only the resource group isn't enough.
    await user.click(nav().getByRole("button", { name: "Resource groups" }));
    await user.click(screen.getByRole("button", { name: "rg-portfolio" }));
    await user.click(nav().getByRole("button", { name: "Tags" }));
    expect(screen.getByText(/aren't inherited by the resources/)).toBeInTheDocument();
    await addTag(user, "Project", "portfolio");
    await user.click(screen.getByRole("button", { name: "Apply" }));
    expect(screen.getByText("Successfully saved tags for rg-portfolio.")).toBeInTheDocument();
    expect(guide().getByText(/Resource group tags aren't inherited/)).toBeInTheDocument();

    // Assign tags to three resources at once, then tag the last one on its own Tags page.
    await user.click(nav().getByRole("button", { name: "Overview" }));
    for (const name of ["stportfolio01", "vm-portfolio-web", "cosmos-portfolio"]) {
      await user.click(screen.getByRole("checkbox", { name: `Select ${name}` }));
    }
    await user.click(screen.getByRole("button", { name: "Assign tags" }));
    const panel = within(screen.getByRole("dialog", { name: "Assign tags" }));
    await user.type(panel.getByLabelText("Tag name"), "Project");
    await user.type(panel.getAllByLabelText("Tag value")[0], "portfolio");
    await user.click(panel.getByRole("button", { name: "Save" }));
    expect(screen.getByText("Successfully assigned tags to 3 resources.")).toBeInTheDocument();
    expect(guide().getByText(/3 of 4 resources/)).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "pip-portfolio-web" }));
    await user.click(nav().getByRole("button", { name: "Tags" }));
    await addTag(user, "Project", "portfolio");
    await user.click(screen.getByRole("button", { name: "Apply" }));
    await answerQuestions(user, 1);

    // A Read-only lock is the wrong choice; a Delete lock blocks the delete.
    await user.click(nav().getByRole("button", { name: "rg-portfolio" }));
    await user.click(screen.getByRole("button", { name: "stportfolio01" }));
    await user.click(nav().getByRole("button", { name: "Locks" }));
    await user.click(screen.getByRole("button", { name: "+ Add" }));
    await user.type(screen.getByLabelText("Lock name"), "keep-storage");
    await user.selectOptions(screen.getByLabelText("Lock type"), "ReadOnly");
    await user.click(screen.getByRole("button", { name: "OK" }));
    expect(screen.getByText("Added lock keep-storage.")).toBeInTheDocument();
    expect(guide().getByText(/Read-only lock also blocks changes/)).toBeInTheDocument();

    await user.click(nav().getByRole("button", { name: "Access keys" }));
    await user.click(screen.getByRole("button", { name: "Show keys" }));
    expect(screen.getByText(/listKeys\/action/)).toBeInTheDocument();

    await user.click(nav().getByRole("button", { name: "Locks" }));
    await user.click(screen.getByRole("button", { name: "Delete lock keep-storage" }));
    await user.click(screen.getByRole("button", { name: "+ Add" }));
    await user.type(screen.getByLabelText("Lock name"), "keep-storage");
    await user.selectOptions(screen.getByLabelText("Lock type"), "CanNotDelete");
    await user.type(screen.getByLabelText("Notes"), "Website files");
    await user.click(screen.getByRole("button", { name: "OK" }));
    expect(within(screen.getByRole("table", { name: "Locks" })).getAllByRole("cell")[1]).toHaveTextContent("Delete");

    await user.click(nav().getByRole("button", { name: "Overview" }));
    await user.click(screen.getByRole("button", { name: "Delete" }));
    const confirm = within(screen.getByRole("dialog"));
    await user.type(confirm.getByRole("textbox"), "stportfolio01");
    await user.click(confirm.getByRole("button", { name: "Delete" }));
    expect(screen.getByText(/cannot perform delete operation because following scope\(s\) are locked/)).toBeInTheDocument();
    await answerQuestions(user, 1);

    // Group costs by the Project tag.
    await user.click(nav().getByRole("button", { name: "rg-portfolio" }));
    await user.click(nav().getByRole("button", { name: "Cost analysis" }));
    await user.selectOptions(screen.getByLabelText("Group by"), "tag:Project");
    const breakdown = within(screen.getByRole("table", { name: "Cost breakdown" }));
    expect(breakdown.getByText("portfolio")).toBeInTheDocument();
    expect(breakdown.getByRole("columnheader", { name: "Tag: Project" })).toBeInTheDocument();
    await answerQuestions(user, 1);
    expect(completedCount()).toBe(5);

    await finishLab(user);
    await waitFor(() => {
      const [project] = savedProjects();
      expect(project).toMatchObject({ id: "budget-alerts-azure", labNumber: 3, provider: "azure" });
      expect(project.rationale).toBe("Answer 1: what I learned in this step.");
      expect(project.writeUp?.sections).toHaveLength(5);
    });
  });

  it("warns that nothing stops a delete without a lock", async () => {
    const user = userEvent.setup();
    renderConsole(<CostConsole />);
    await user.click(nav().getByRole("button", { name: "Resource groups" }));
    await user.click(screen.getByRole("button", { name: "rg-portfolio" }));
    await user.click(screen.getByRole("button", { name: "stportfolio01" }));
    await user.click(screen.getByRole("button", { name: "Delete" }));
    const confirm = within(screen.getByRole("dialog"));
    expect(confirm.getByRole("button", { name: "Delete" })).toBeDisabled();
    await user.type(confirm.getByRole("textbox"), "stportfolio01");
    await user.click(confirm.getByRole("button", { name: "Delete" }));
    expect(screen.getByText(/Nothing stopped this delete/)).toBeInTheDocument();
  });
});
