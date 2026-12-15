import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { BillingConsole } from "./billing-console";
import { answerQuestions, completedCount, finishLab, guide, renderConsole, savedProjects, type User } from "./test-helpers";

vi.mock("@/lib/capture", () => ({
  captureTarget: () => document.body,
  captureElement: vi.fn(async () => "data:image/jpeg;base64,SCREENSHOT"),
}));

const nav = () => within(screen.getByRole("navigation", { name: "Billing and Cost Management navigation" }));
const textbox = (name: string) => screen.getByRole("textbox", { name });
const textboxes = (name: string) => screen.getAllByRole("textbox", { name });

/** Opens a Cloudscape Select (a button named by its label) and picks an option. */
async function choose(user: User, trigger: HTMLElement, option: string) {
  await user.click(trigger);
  await user.click(screen.getByRole("option", { name: option }));
}

const selectButton = (label: string) => screen.getAllByRole("button", { name: new RegExp(`^${label}\\b`) });

describe("BillingConsole", () => {
  it("walks through the budget lab and saves the project", async () => {
    const user = userEvent.setup();
    renderConsole(<BillingConsole />);
    expect(screen.getByRole("heading", { level: 1, name: "Home" })).toBeInTheDocument();

    // A customized budget with only an actual alert, and a missing amount first.
    await user.click(nav().getByRole("link", { name: "Budgets" }));
    await user.click(screen.getAllByRole("button", { name: "Create budget" })[0]);
    await user.click(screen.getByRole("radio", { name: /Customize \(advanced\)/ }));
    expect(screen.getByRole("heading", { level: 1, name: "Choose budget type" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Next" }));
    await user.type(textbox("Budget name"), "Team budget");
    await user.click(screen.getByRole("button", { name: "Next" }));
    expect(screen.getAllByText(/Enter a budgeted amount greater than 0/)[0]).toBeInTheDocument();
    await user.type(textbox("Enter your budgeted amount ($)"), "50");
    await user.click(screen.getByRole("button", { name: "Next" }));
    expect(screen.getByRole("heading", { level: 1, name: "Configure alerts" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Add an alert threshold" }));
    await user.type(textbox("Threshold"), "80");
    await user.type(textbox("Email recipients"), "team-at-example");
    await user.click(screen.getByRole("button", { name: "Next" }));
    expect(screen.getAllByText(/isn't a valid email address/)[0]).toBeInTheDocument();
    await user.clear(textbox("Email recipients"));
    await user.type(textbox("Email recipients"), "team@example.com");
    expect(screen.getByText(/actual cost is greater than 80.00% \(\$40.00\)/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Next" }));
    await user.click(screen.getByRole("button", { name: "Next" }));
    await user.click(screen.getByRole("button", { name: "Create budget" }));
    expect(screen.getByRole("status")).toHaveTextContent("You've created the budget Team budget.");
    const budgets = within(screen.getByRole("table", { name: "Budgets" }));
    expect(budgets.getByText("$50.00")).toBeInTheDocument();
    await answerQuestions(user, 1);
    expect(guide().getByText(/You only have actual alerts/)).toBeInTheDocument();

    // Add a forecasted alert from the budget's detail page.
    await user.click(budgets.getByRole("button", { name: "Team budget" }));
    await user.click(screen.getAllByRole("button", { name: "Edit" })[0]);
    await user.click(screen.getByRole("button", { name: "Next" }));
    await user.click(screen.getByRole("button", { name: "Add an alert threshold" }));
    await user.type(textboxes("Threshold")[1], "100");
    await choose(user, selectButton("Trigger")[1], "Forecasted");
    await user.type(textboxes("Email recipients")[1], "team@example.com");
    await user.click(screen.getByRole("button", { name: "Next" }));
    await user.click(screen.getByRole("button", { name: "Next" }));
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(screen.getByRole("status")).toHaveTextContent("You've updated the budget Team budget.");
    expect(within(screen.getByRole("table", { name: "Alerts" })).getByText("Forecasted")).toBeInTheDocument();
    await answerQuestions(user, 1);

    // Cost allocation tags only list keys that resources use.
    await user.click(nav().getByRole("link", { name: "Cost allocation tags" }));
    expect(screen.queryByRole("checkbox", { name: "Select Project" })).toBeNull();

    // Tag three resources, then the last one.
    await user.click(nav().getByRole("link", { name: "Tag Editor" }));
    await user.click(screen.getByRole("button", { name: "Search resources" }));
    for (const id of ["i-0f3a9c2b7d18e4a61", "vol-04b7e2d9c1a8f3e52", "team-website-assets"]) {
      await user.click(screen.getByRole("checkbox", { name: `Select ${id}` }));
    }
    await user.click(screen.getByRole("button", { name: /Manage tags of selected resources/ }));
    await user.click(screen.getByRole("button", { name: "Add tag" }));
    await user.type(textboxes("Tag key").at(-1)!, "Project");
    await user.type(textboxes("Tag value").at(-1)!, "portfolio");
    await user.click(screen.getByRole("button", { name: "Review and apply tag changes" }));
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Apply changes to all selected" }));
    expect(screen.getByRole("status")).toHaveTextContent("Tag changes were applied to all 3 selected resources.");
    expect(guide().getByText(/3 of 4 resources have the Project tag/)).toBeInTheDocument();

    await user.click(screen.getByRole("checkbox", { name: "Select orders" }));
    await user.click(screen.getByRole("button", { name: /Manage tags of selected resources/ }));
    await user.click(screen.getByRole("button", { name: "Add tag" }));
    await user.type(textbox("Tag key"), "Project");
    await user.type(textbox("Tag value"), "portfolio");
    await user.click(screen.getByRole("button", { name: "Review and apply tag changes" }));
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Apply changes to all selected" }));
    await answerQuestions(user, 1);

    // Cost Explorer can't group by the tag until it's active.
    await user.click(nav().getByRole("link", { name: "Cost Explorer" }));
    await choose(user, selectButton("Dimension")[0], "Tag");
    expect(screen.getByText(/No active cost allocation tags/)).toBeInTheDocument();

    await user.click(nav().getByRole("link", { name: "Cost allocation tags" }));
    await user.click(screen.getByRole("checkbox", { name: "Select Project" }));
    await user.click(screen.getByRole("button", { name: "Activate" }));
    const dialog = within(screen.getByRole("dialog"));
    expect(dialog.getByText(/up to 24 hours/)).toBeInTheDocument();
    await user.click(dialog.getByRole("button", { name: "Activate" }));
    expect(within(screen.getByRole("table", { name: "User-defined cost allocation tags" })).getByText("Active")).toBeInTheDocument();
    await answerQuestions(user, 1);

    await user.click(nav().getByRole("link", { name: "Cost Explorer" }));
    await choose(user, selectButton("Dimension")[0], "Tag");
    await choose(user, selectButton("Tag")[0], "Project");
    const breakdown = within(screen.getByRole("table", { name: "Cost and usage breakdown" }));
    expect(breakdown.getByText("Project: portfolio")).toBeInTheDocument();
    expect(breakdown.getByText("No tag key: Project")).toBeInTheDocument();
    await answerQuestions(user, 1);
    expect(completedCount()).toBe(5);

    await finishLab(user);
    await waitFor(() => {
      const [project] = savedProjects();
      expect(project).toMatchObject({ id: "budget-alerts-aws", labNumber: 3, provider: "aws" });
      expect(project.rationale).toBe("Answer 1: what I learned in this step.");
      expect(project.writeUp?.sections).toHaveLength(5);
    });
  });

  it("creates a monthly cost budget from the template", async () => {
    const user = userEvent.setup();
    renderConsole(<BillingConsole />);
    await user.click(nav().getByRole("link", { name: "Budgets" }));
    await user.click(screen.getAllByRole("button", { name: "Create budget" })[0]);
    expect(textbox("Budget name")).toHaveValue("My Monthly Cost Budget");
    await user.click(screen.getByRole("button", { name: "Create budget" }));
    expect(screen.getAllByText(/Enter a budgeted amount greater than 0/)[0]).toBeInTheDocument();
    expect(screen.getAllByText("Enter at least one email recipient.")[0]).toBeInTheDocument();
    await user.type(textbox("Enter your budgeted amount ($)"), "50");
    await user.type(textbox("Email recipients"), "team@example.com");
    await user.click(screen.getByRole("button", { name: "Create budget" }));
    expect(screen.getByRole("status")).toHaveTextContent("You've created the budget My Monthly Cost Budget.");
    await answerQuestions(user, 2);
    expect(completedCount()).toBe(2);

    // Duplicate names are rejected.
    await user.click(screen.getAllByRole("button", { name: "Create budget" })[0]);
    await user.type(textbox("Enter your budgeted amount ($)"), "20");
    await user.type(textbox("Email recipients"), "team@example.com");
    await user.click(screen.getByRole("button", { name: "Create budget" }));
    expect(screen.getAllByText(/already exists/)[0]).toBeInTheDocument();
  });
});
