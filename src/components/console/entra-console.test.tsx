import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { EntraConsole } from "./entra-console";
import { answerQuestions, completedCount, finishLab, guide, renderConsole, savedProjects, type User } from "./test-helpers";

vi.mock("@/lib/capture", () => ({
  captureTarget: () => document.body,
  captureElement: vi.fn(async () => "data:image/jpeg;base64,SCREENSHOT"),
}));

const nav = () => within(screen.getByRole("navigation", { name: / navigation$/ }));

async function pickInPanel(user: User, search: string, name: RegExp) {
  const panel = within(screen.getByRole("dialog"));
  await user.type(panel.getByLabelText("Search by name or email address"), search);
  await user.click(panel.getByRole("checkbox", { name }));
  await user.click(panel.getByRole("button", { name: "Select" }));
}

async function newGroup(user: User, type: string, name: string) {
  await user.click(screen.getByRole("button", { name: "New group" }));
  await user.selectOptions(screen.getByLabelText("Group type"), type);
  await user.type(screen.getByLabelText(/^Group name/), name);
  await user.click(screen.getByRole("button", { name: "No members selected" }));
  await pickInPanel(user, "mia", /Mia Santos/);
  expect(screen.getByRole("button", { name: "1 member selected" })).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "Create" }));
}

describe("EntraConsole", () => {
  it("walks through the secure account lab and saves the project", async () => {
    const user = userEvent.setup();
    renderConsole(<EntraConsole />);
    expect(screen.getByRole("heading", { level: 1, name: "Home" })).toBeInTheDocument();

    // Security defaults, from the Overview > Properties tab.
    await user.click(nav().getByRole("button", { name: "Microsoft Entra ID" }));
    expect(screen.getByRole("heading", { level: 1, name: "Sandbox Tenant | Overview" })).toBeInTheDocument();
    expect(screen.getByText("sandboxlearner.onmicrosoft.com")).toBeInTheDocument();
    await user.click(screen.getByRole("tab", { name: "Properties" }));
    expect(screen.getByText(/created with security defaults turned off/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Manage security defaults" }));
    await user.selectOptions(screen.getByRole("combobox", { name: "Security defaults" }), "enabled");
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Save" }));
    expect(screen.getByText("Successfully saved security defaults.")).toBeInTheDocument();
    expect(screen.getByText("Security defaults are enabled.")).toBeInTheDocument();
    await answerQuestions(user, 1);

    // Mia's user, forgetting the display name first.
    await user.click(nav().getByRole("button", { name: "Users" }));
    await user.click(screen.getByRole("button", { name: /New user/ }));
    expect(screen.getByRole("menuitem", { name: "Invite external user" })).toBeDisabled();
    await user.click(screen.getByRole("menuitem", { name: "Create new user" }));
    await user.type(screen.getByLabelText(/^User principal name/), "mia");
    expect(screen.getByLabelText(/^Mail nickname/)).toHaveValue("mia");
    await user.click(screen.getByRole("button", { name: "Review + create" }));
    expect(screen.getByText(/Validation failed/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Create" })).toBeDisabled();
    await user.click(screen.getByRole("tab", { name: "Basics" }));
    expect(screen.getByText("This field is required.")).toBeInTheDocument();
    await user.type(screen.getByLabelText(/^Display name/), "Mia Santos");
    await user.click(screen.getByRole("tab", { name: "Properties" }));
    await user.type(screen.getByLabelText("First name"), "Mia");
    await user.type(screen.getByLabelText("Last name"), "Santos");
    await user.type(screen.getByLabelText("Job title"), "Web designer");
    await user.click(screen.getByRole("button", { name: "Review + create" }));
    expect(screen.getByText("Validation passed")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Create" }));
    expect(screen.getByText("Successfully created user Mia Santos.")).toBeInTheDocument();
    expect(screen.getByRole("cell", { name: "mia@sandboxlearner.onmicrosoft.com" })).toBeInTheDocument();
    await answerQuestions(user, 1);

    // A Microsoft 365 group is the wrong kind of group.
    await user.click(nav().getByRole("button", { name: "Groups" }));
    await newGroup(user, "Microsoft 365", "Website team");
    expect(screen.getByText("Successfully created group Website team.")).toBeInTheDocument();
    expect(guide().getByText(/Website team is a Microsoft 365 group/)).toBeInTheDocument();
    expect(completedCount()).toBe(2);

    await newGroup(user, "Security", "Website readers");
    expect(screen.getByText("Successfully created group Website readers.")).toBeInTheDocument();
    await answerQuestions(user, 1);
    expect(completedCount()).toBe(3);

    // Role assignment on rg-portfolio.
    await user.click(nav().getByRole("button", { name: "Home" }));
    await user.click(nav().getByRole("button", { name: "Resource groups" }));
    await user.click(screen.getByRole("button", { name: "rg-portfolio" }));
    expect(screen.getByRole("button", { name: "stportfoliosite" })).toBeInTheDocument();
    await user.click(nav().getByRole("button", { name: "Access control (IAM)" }));
    await user.click(screen.getByRole("tab", { name: "Role assignments" }));
    expect(screen.getByText("Subscription (Inherited)")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /^\+ Add/ }));
    expect(screen.getByRole("menuitem", { name: "Add co-administrator" })).toBeDisabled();
    await user.click(screen.getByRole("menuitem", { name: "Add role assignment" }));
    await user.click(screen.getByRole("button", { name: "Next" }));
    expect(screen.getByText("Select a role to continue.")).toBeInTheDocument();
    await user.click(screen.getByRole("radio", { name: "Select Storage Blob Data Reader" }));
    await user.click(screen.getByRole("button", { name: "Next" }));
    await user.click(screen.getByRole("button", { name: "+ Select members" }));
    await pickInPanel(user, "Website readers", /Website readers/);
    await user.click(screen.getByRole("button", { name: "Review + assign" }));
    expect(screen.getByText(/\/resourceGroups\/rg-portfolio$/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Review + assign" }));
    expect(
      screen.getByText("Added role assignment. Website readers was added as Storage Blob Data Reader for rg-portfolio."),
    ).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: "Storage Blob Data Reader (1)" })).toBeInTheDocument();
    await answerQuestions(user, 1);
    expect(completedCount()).toBe(4);

    // Check access for Mia.
    await user.click(screen.getByRole("tab", { name: "Check access" }));
    await user.click(screen.getByRole("button", { name: "Check access" }));
    const panel = within(screen.getByRole("dialog"));
    await user.type(panel.getByLabelText("Search by name or email address"), "Mia");
    await user.click(panel.getByRole("button", { name: /Mia Santos/ }));
    expect(panel.getByRole("heading", { name: "Mia Santos assignments - rg-portfolio" })).toBeInTheDocument();
    expect(panel.getByText("Storage Blob Data Reader · Group: Website readers")).toBeInTheDocument();
    expect(panel.getByText("No deny assignments found.")).toBeInTheDocument();
    await user.click(panel.getByRole("button", { name: "Close" }));
    await answerQuestions(user, 1);
    expect(completedCount()).toBe(5);

    await finishLab(user);
    await waitFor(() => {
      const [project] = savedProjects();
      expect(project).toMatchObject({ id: "secure-account-azure", labNumber: 2, provider: "azure", serviceName: "Microsoft Entra ID" });
      expect(project.rationale).toBe("Answer 1: what I learned in this step.");
      expect(project.writeUp?.sections).toHaveLength(5);
      expect(project.resources.map((resource) => resource.value)).toEqual(
        expect.arrayContaining([
          expect.stringMatching(/^Enabled/),
          "Mia Santos (mia@sandboxlearner.onmicrosoft.com), account enabled",
          expect.stringMatching(/^Website readers \(Security/),
          expect.stringMatching(/^Storage Blob Data Reader for Website readers at rg-portfolio/),
          "Mia Santos: Storage Blob Data Reader · Group: Website readers. Deny assignments: none",
        ]),
      );
    });
    expect(guide().getByRole("button", { name: "Project saved" })).toBeDisabled();
  });

  it("rejects a duplicate user principal name on create", async () => {
    const user = userEvent.setup();
    renderConsole(<EntraConsole />);
    await user.click(nav().getByRole("button", { name: "Microsoft Entra ID" }));
    await user.click(nav().getByRole("button", { name: "Users" }));
    await user.click(screen.getByRole("button", { name: /New user/ }));
    await user.click(screen.getByRole("menuitem", { name: "Create new user" }));
    await user.type(screen.getByLabelText(/^User principal name/), "admin");
    await user.type(screen.getByLabelText(/^Display name/), "Second admin");
    await user.click(screen.getByRole("button", { name: "Review + create" }));
    await user.click(screen.getByRole("button", { name: "Create" }));
    expect(screen.getByText("Another object with the same value for property userPrincipalName already exists.")).toBeInTheDocument();
  });
});
