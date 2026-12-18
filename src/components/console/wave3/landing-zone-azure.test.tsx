import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { CloudLab } from "@/components/cloud/cloud-console";
import { answerQuestions, completedCount, finishLab, renderConsole, savedProjects, type User } from "../test-helpers";
import { LandingZoneAzureConsole } from "./landing-zone-azure";

vi.mock("@/lib/capture", () => ({
  captureTarget: () => document.body,
  captureElement: vi.fn(async () => "data:image/jpeg;base64,SCREENSHOT"),
}));

const nav = () => within(screen.getByRole("navigation", { name: / navigation$/ }));
const commands = () => within(screen.getByRole("toolbar", { name: "Commands" }));
const dialog = () => within(screen.getByRole("dialog"));

async function openService(user: User, query: string, name: string) {
  const search = screen.getByRole("combobox", { name: "Search services" });
  await user.clear(search);
  await user.type(search, query);
  const list = screen.getByRole("listbox", { name: "Services" });
  const option = within(list).getByRole("option", { name: new RegExp(`^${name}`) });
  await user.click(within(option).getByRole("button"));
}

async function createGroup(user: User, id: string) {
  await user.click(commands().getByRole("button", { name: "Create management group" }));
  await user.type(dialog().getByLabelText("Management group ID"), id);
  await user.click(dialog().getByRole("button", { name: "Submit" }));
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
}

async function move(user: User, subscription: string, parent: string) {
  await user.click(screen.getByRole("button", { name: `Move ${subscription}` }));
  await user.selectOptions(dialog().getByLabelText("New parent management group"), parent);
  await user.click(dialog().getByRole("button", { name: "Save" }));
  expect(screen.getByText(`Moved ${subscription} to ${parent}.`)).toBeInTheDocument();
}

async function addDiagnostics(user: User, subscription: string) {
  await user.click(screen.getByRole("button", { name: `Add diagnostic setting for ${subscription}` }));
  await user.type(screen.getByLabelText("Diagnostic setting name"), "activity-to-law");
  for (const category of ["Administrative", "Security", "Alert", "Recommendation", "Policy"]) {
    await user.click(screen.getByRole("checkbox", { name: category }));
  }
  await user.click(screen.getByRole("checkbox", { name: "Send to Log Analytics workspace" }));
  expect(screen.getByLabelText("Log Analytics workspace")).toHaveValue("law-platform");
  await user.click(screen.getByRole("button", { name: "Save" }));
  expect(screen.getByRole("heading", { level: 1, name: "Monitor | Diagnostic settings" })).toBeInTheDocument();
}

async function enableDefender(user: User, subscription: string) {
  await user.click(commands().getByRole("button", { name: "Enable Defender for Cloud" }));
  expect(screen.getByRole("heading", { level: 1, name: "Settings | Defender plans" })).toBeInTheDocument();
  expect(screen.getByLabelText("Subscription")).toHaveValue(subscription);
  for (const plan of ["Defender CSPM", "Servers", "Storage"]) {
    await user.click(within(screen.getByRole("radiogroup", { name: plan })).getByRole("radio", { name: "On" }));
  }
  await user.type(screen.getByLabelText("Additional email addresses"), "secops@contoso.com");
  await user.click(commands().getByRole("button", { name: "Save" }));
  expect(screen.getByText(`Defender plans and email notifications for ${subscription} were saved.`)).toBeInTheDocument();
}

async function newGroup(user: User, name: string) {
  await user.click(commands().getByRole("button", { name: "New group" }));
  expect(screen.getByLabelText("Group type")).toHaveValue("Security");
  await user.type(screen.getByLabelText("Group name"), name);
  await user.click(screen.getByRole("button", { name: "Create" }));
  expect(screen.getByText(`Successfully created group ${name}.`)).toBeInTheDocument();
}

async function assignPolicy(user: User, definition: string, setup?: () => Promise<void>) {
  await user.click(commands().getByRole("button", { name: "Assign policy" }));
  expect(screen.getByRole("heading", { level: 1, name: "Assign policy" })).toBeInTheDocument();
  await user.selectOptions(screen.getByLabelText("Scope"), "mg:mg-landingzones");
  await user.selectOptions(screen.getByLabelText("Policy definition"), definition);
  await setup?.();
  await user.click(screen.getByRole("button", { name: "Review + create" }));
  expect(screen.getByText("Validation passed")).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "Create" }));
  expect(screen.getByRole("heading", { level: 1, name: "Policy | Assignments" })).toBeInTheDocument();
}

describe("LandingZoneAzureConsole", () => {
  it("builds the landing zone, remediates compliance and saves the project", async () => {
    const user = userEvent.setup();
    renderConsole(<CloudLab labId="landing-zone" provider="azure" tour={false} console={LandingZoneAzureConsole} />);

    // 1. Management group hierarchy.
    await openService(user, "Management groups", "Management groups");
    expect(screen.getByRole("heading", { level: 1, name: "Management groups" })).toBeInTheDocument();
    await createGroup(user, "mg-platform");
    await createGroup(user, "mg-landingzones");
    await createGroup(user, "mg-sandbox");
    await user.click(commands().getByRole("button", { name: "Create management group" }));
    await user.type(dialog().getByLabelText("Management group ID"), "mg-sandbox");
    await user.click(dialog().getByRole("button", { name: "Submit" }));
    expect(dialog().getByText(/already in use/)).toBeInTheDocument();
    await user.click(dialog().getByRole("button", { name: "Cancel" }));
    await move(user, "platform-prod", "mg-platform");
    await move(user, "app-prod", "mg-landingzones");
    await move(user, "app-dev", "mg-landingzones");
    await answerQuestions(user, 1);
    expect(completedCount()).toBe(1);

    // 2. Central logs and Defender for Cloud.
    await openService(user, "Monitor", "Monitor");
    expect(screen.getByRole("heading", { level: 1, name: "Log Analytics workspaces" })).toBeInTheDocument();
    await user.click(commands().getByRole("button", { name: "+ Create" }));
    expect(screen.getByLabelText("Subscription")).toHaveValue("platform-prod");
    await user.type(screen.getByLabelText("Name"), "law-platform");
    await user.click(screen.getByRole("button", { name: "Review + create" }));
    expect(screen.getByText("Validation passed")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Create" }));
    expect(screen.getByText("Your deployment is complete")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Go to resource" }));
    expect(screen.getByRole("heading", { level: 1, name: "law-platform" })).toBeInTheDocument();

    await user.click(nav().getByRole("button", { name: "Diagnostic settings" }));
    await user.click(screen.getByRole("button", { name: "Add diagnostic setting for platform-prod" }));
    await user.type(screen.getByLabelText("Diagnostic setting name"), "empty");
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(screen.getByText(/Select at least one log category/)).toBeInTheDocument();
    await user.click(commands().getByRole("button", { name: "Discard" }));
    for (const subscription of ["platform-prod", "app-prod", "app-dev"]) {
      await addDiagnostics(user, subscription);
    }
    const diag = within(screen.getByRole("table", { name: "Subscription diagnostic settings" }));
    expect(diag.getAllByText("Administrative, Security, Alert, Recommendation, Policy")).toHaveLength(3);

    await openService(user, "Defender for Cloud", "Microsoft Defender for Cloud");
    expect(screen.getByRole("heading", { level: 1, name: "Microsoft Defender for Cloud | Environment settings" })).toBeInTheDocument();
    await user.click(commands().getByRole("button", { name: "Enable Defender for Cloud" }));
    await user.click(within(screen.getByRole("radiogroup", { name: "Defender CSPM" })).getByRole("radio", { name: "On" }));
    await user.type(screen.getByLabelText("Additional email addresses"), "secops");
    await user.click(commands().getByRole("button", { name: "Save" }));
    expect(screen.getByText(/'secops' is not a valid email address/)).toBeInTheDocument();
    await user.click(nav().getByRole("button", { name: "Environment settings" }));
    await enableDefender(user, "platform-prod");
    await enableDefender(user, "app-prod");
    await answerQuestions(user, 1);
    expect(completedCount()).toBe(2);

    // 3. Groups and PIM.
    await openService(user, "Entra ID", "Microsoft Entra ID");
    expect(screen.getByRole("heading", { level: 1, name: "Groups | All groups" })).toBeInTheDocument();
    await newGroup(user, "Platform Admins");
    await newGroup(user, "Auditors");
    await user.click(nav().getByRole("button", { name: "PIM" }));
    expect(screen.getByRole("heading", { level: 1, name: "Privileged Identity Management | Azure resources" })).toBeInTheDocument();
    await user.click(commands().getByRole("button", { name: "Create eligible assignment" }));
    await user.selectOptions(screen.getByLabelText("Resource"), "mg:mg-landingzones");
    expect(screen.getByLabelText("Select role")).toHaveValue("Contributor");
    await user.selectOptions(screen.getByLabelText("Select member(s)"), "Platform Admins");
    expect(screen.getByLabelText("Activation maximum duration (hours)")).toHaveValue("8");
    await user.click(screen.getByRole("checkbox", { name: "On activation, require Azure MFA" }));
    await user.click(screen.getByRole("checkbox", { name: "Require approval to activate" }));
    await user.click(screen.getByRole("button", { name: "Assign" }));
    expect(screen.getByText(/select at least one approver/)).toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText(/^Select approver/), "Security Leads");
    await user.click(screen.getByRole("button", { name: "Assign" }));
    const eligible = within(screen.getByRole("table", { name: "Eligible assignments" }));
    expect(eligible.getByText("Max 8 h · Approval (Security Leads) · MFA")).toBeInTheDocument();

    await user.click(commands().getByRole("button", { name: "Add active assignment" }));
    await user.selectOptions(screen.getByLabelText("Resource"), "mg:mg-landingzones");
    expect(screen.getByLabelText("Select role")).toHaveValue("Reader");
    await user.selectOptions(screen.getByLabelText("Select member(s)"), "Auditors");
    await user.click(screen.getByRole("button", { name: "Assign" }));
    await user.click(screen.getByRole("tab", { name: "Active assignments" }));
    await user.click(screen.getByRole("button", { name: "Remove legacy-admin@contoso.onmicrosoft.com Owner on Tenant Root Group" }));
    await user.click(dialog().getByRole("button", { name: "Remove" }));
    const active = within(screen.getByRole("table", { name: "Active assignments" }));
    expect(active.queryByText("legacy-admin@contoso.onmicrosoft.com")).not.toBeInTheDocument();
    expect(active.getByText("Auditors")).toBeInTheDocument();
    await answerQuestions(user, 1);
    expect(completedCount()).toBe(3);

    // 4. Policy guardrails on mg-landingzones.
    await openService(user, "Policy", "Azure Policy");
    expect(screen.getByRole("heading", { level: 1, name: "Policy | Compliance" })).toBeInTheDocument();
    await user.click(nav().getByRole("button", { name: "Assignments" }));
    await assignPolicy(user, "allowed-locations", async () => {
      await user.click(screen.getByRole("tab", { name: "Parameters" }));
      expect(screen.getByLabelText("Effect")).toHaveValue("Deny");
      for (const location of ["East US (eastus)", "West Europe (westeurope)", "Southeast Asia (southeastasia)"]) {
        await user.click(screen.getByRole("checkbox", { name: location }));
      }
    });
    await assignPolicy(user, "storage-secure-transfer");
    await assignPolicy(user, "nic-no-public-ip");

    await user.click(commands().getByRole("button", { name: "Assign policy" }));
    await user.selectOptions(screen.getByLabelText("Scope"), "mg:mg-landingzones");
    await user.selectOptions(screen.getByLabelText("Policy definition"), "deploy-kv-diagnostics");
    await user.click(screen.getByRole("tab", { name: "Parameters" }));
    await user.selectOptions(screen.getByLabelText("Log Analytics workspace"), "law-platform");
    await user.click(screen.getByRole("button", { name: "Review + create" }));
    expect(screen.getByText(/needs a managed identity/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Create" })).toBeDisabled();
    await user.click(screen.getByRole("tab", { name: "Remediation" }));
    await user.click(screen.getByRole("checkbox", { name: /^Create a Managed Identity/ }));
    await user.click(screen.getByRole("button", { name: "Review + create" }));
    expect(screen.getByText("Validation passed")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Create" }));
    const assignments = within(screen.getByRole("table", { name: "Policy assignments" }));
    expect(assignments.getAllByText("mg-landingzones")).toHaveLength(4);
    expect(assignments.getByText("System assigned")).toBeInTheDocument();
    await answerQuestions(user, 1);
    expect(completedCount()).toBe(4);

    // 5. Scan, remediate, fix, rescan and run the deployment test.
    await user.click(nav().getByRole("button", { name: "Compliance" }));
    await user.click(commands().getByRole("button", { name: "Run compliance scan" }));
    const findings = within(screen.getByRole("table", { name: "Non-compliant resources" }));
    expect(findings.getByText("nic-vm-dev-01")).toBeInTheDocument();
    expect(findings.getByText("stapplogsprod")).toBeInTheDocument();
    expect(findings.getByText("kv-app-prod")).toBeInTheDocument();
    expect(screen.getByText("40%")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Enable secure transfer on stapplogsprod" }));
    await user.click(screen.getByRole("button", { name: "Dissociate public IP from nic-vm-dev-01" }));
    await user.click(screen.getByRole("button", { name: "Create remediation task for kv-app-prod" }));
    expect(dialog().getByText("kv-app-prod")).toBeInTheDocument();
    await user.click(dialog().getByRole("button", { name: "Remediate" }));
    expect(screen.getByRole("heading", { level: 1, name: "Policy | Remediation" })).toBeInTheDocument();
    const remediations = within(screen.getByRole("table", { name: "Remediation tasks" }));
    expect(remediations.getByText("Succeeded")).toBeInTheDocument();

    await user.click(nav().getByRole("button", { name: "Compliance" }));
    await user.click(commands().getByRole("button", { name: "Run compliance scan" }));
    expect(screen.getByText("100%")).toBeInTheDocument();
    expect(screen.getByText("Every resource in scope is compliant")).toBeInTheDocument();
    await user.click(commands().getByRole("button", { name: "Deployment test (simulated)" }));
    const results = within(screen.getByRole("table", { name: "Deployment test results" }));
    expect(results.getAllByText("Denied")).toHaveLength(4);
    expect(results.getByText(/RequestDisallowedByPolicy: Resource 'stnortheutest'/)).toBeInTheDocument();
    expect(screen.getByText("Guardrails behave as designed")).toBeInTheDocument();
    await answerQuestions(user, 1);
    expect(completedCount()).toBe(5);

    await finishLab(user);
    await waitFor(() => {
      const [project] = savedProjects();
      expect(project).toMatchObject({ id: "landing-zone-azure", labId: "landing-zone", labNumber: 15, provider: "azure", serviceName: "Management Groups" });
      expect(project.writeUp?.sections).toHaveLength(5);
      const value = (label: string) => project.resources.find((item) => item.label === label)?.value;
      expect(project.resources).toHaveLength(7);
      expect(value("Management groups")).toBe("Tenant Root Group > mg-platform (platform-prod), mg-landingzones (app-prod, app-dev), mg-sandbox");
      expect(value("Central logging")).toMatch(/^law-platform in platform-prod .*Activity Log from platform-prod, app-prod, app-dev$/);
      expect(value("Defender for Cloud")).toMatch(/platform-prod \(Defender CSPM, Servers, Storage\); app-prod \(Defender CSPM, Servers, Storage\); security contact secops@contoso.com/);
      expect(value("Privileged access")).toMatch(/Platform Admins eligible Contributor on mg-landingzones \(max 8 h, approval by Security Leads, MFA\).*standing root Owner removed/);
      expect(value("Policy assignments")).toMatch(/Allowed locations \(Deny: eastus, westeurope, southeastasia\)/);
      expect(value("Compliance")).toMatch(/^100% compliant \(5 of 5 resources\)/);
      expect(value("Deployment test")).toBe("stnortheutest denied, nic-test-public denied, steastustest succeeded");
    });
  });
});
