import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { CloudLab } from "@/components/cloud/cloud-console";
import {
  answerQuestions,
  completedCount,
  finishLab,
  guide,
  renderConsole,
  savedProjects,
  type User,
} from "../test-helpers";
import { LandingZoneAwsConsole } from "./landing-zone-aws";

vi.mock("@/lib/capture", () => ({
  captureTarget: () => document.body,
  captureElement: vi.fn(async () => "data:image/jpeg;base64,SCREENSHOT"),
}));

const nav = (title: string) => within(screen.getByRole("navigation", { name: `${title} navigation` }));
const dialog = () => within(screen.getByRole("dialog"));
const shown = (text: RegExp | string) => screen.getAllByText(text, { ignore: "script, style, [hidden]" })[0];

async function openService(user: User, query: string, name: RegExp) {
  const search = screen.getByRole("combobox", { name: "Search services" });
  await user.clear(search);
  await user.type(search, query);
  const match = screen.getAllByRole("option").find((element) => name.test(element.textContent ?? ""));
  if (!match) throw new Error(`No search result matches ${name}`);
  await user.click(match);
}

async function choose(user: User, label: string, option: string | RegExp) {
  await user.click(screen.getByRole("button", { name: new RegExp(`^${label.replace(/[*()]/g, "\\$&")}`) }));
  await user.click(screen.getByRole("option", { name: option }));
}

async function submitButton(user: User, name: string) {
  const buttons = screen.getAllByRole("button", { name });
  await user.click(buttons[buttons.length - 1]);
}

async function createOu(user: User, name: string) {
  await user.click(screen.getByRole("button", { name: "Create organizational unit" }));
  await user.type(dialog().getByRole("textbox", { name: "Organizational unit name" }), name);
  await user.click(dialog().getByRole("button", { name: "Create organizational unit" }));
  expect(shown(`Created organizational unit ${name}.`)).toBeInTheDocument();
}

async function addAccount(user: User, name: string, email: string) {
  await user.click(screen.getByRole("button", { name: "Add an AWS account" }));
  await user.type(screen.getByRole("textbox", { name: "AWS account name" }), name);
  await user.type(screen.getByRole("textbox", { name: "Email address of the account's owner" }), email);
  await submitButton(user, "Create AWS account");
}

async function move(user: User, account: string, ou: RegExp) {
  await user.click(screen.getByRole("button", { name: `Move ${account}` }));
  await user.click(dialog().getByRole("radio", { name: ou }));
  await user.click(dialog().getByRole("button", { name: "Move AWS account" }));
}

async function createScp(user: User, template: string, name: string) {
  await user.click(screen.getAllByRole("button", { name: "Create policy" })[0]);
  await user.click(screen.getByRole("button", { name: "Insert template" }));
  await user.click(screen.getByRole("menuitem", { name: template }));
  await submitButton(user, "Create policy");
  expect(shown(`Created policy ${name}. Attach it to a target from the Targets tab.`)).toBeInTheDocument();
  await user.click(screen.getAllByRole("button", { name: "Attach" })[0]);
  await user.click(dialog().getByRole("radio", { name: /^Workloads/ }));
  await user.click(dialog().getByRole("button", { name: "Attach policy" }));
  expect(shown(`Attached ${name} to Workloads.`)).toBeInTheDocument();
  await user.click(nav("AWS Organizations").getByRole("link", { name: "Policies" }));
}

async function assign(user: User, accounts: string[], group: string, set: RegExp) {
  await user.click(screen.getByRole("button", { name: "Assign users or groups" }));
  for (const account of accounts) {
    await user.click(screen.getByRole("checkbox", { name: account }));
  }
  await choose(user, "Group", group);
  await choose(user, "Permission set", set);
  await submitButton(user, "Submit");
}

describe("LandingZoneAwsConsole", () => {
  it("opens the Organizations AWS accounts page when rendered on its own", () => {
    renderConsole(<LandingZoneAwsConsole />);
    expect(screen.getByRole("heading", { level: 1, name: "AWS accounts" })).toBeInTheDocument();
    expect(nav("AWS Organizations").getByRole("link", { name: "AWS accounts" })).toBeInTheDocument();
    expect(nav("AWS Organizations").getByRole("link", { name: "Policies" })).toBeInTheDocument();
    expect(nav("AWS Organizations").getByRole("link", { name: "Compliance" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Create organizational unit" })).toBeInTheDocument();
  });

  it("walks through the landing zone lab and saves the project", async () => {
    const user = userEvent.setup();
    renderConsole(<CloudLab labId="landing-zone" provider="aws" tour={false} console={LandingZoneAwsConsole} />);

    // 1. OUs and accounts.
    await openService(user, "organizations", /AWS Organizations/);
    await user.click(nav("AWS Organizations").getByRole("link", { name: "AWS accounts" }));
    for (const ou of ["Security", "Infrastructure", "Workloads"]) {
      await createOu(user, ou);
    }
    await addAccount(user, "audit", "aws-prod@example.com");
    expect(shown(/EmailAlreadyExistsException/)).toBeInTheDocument();
    await user.clear(screen.getByRole("textbox", { name: "Email address of the account's owner" }));
    await user.type(screen.getByRole("textbox", { name: "Email address of the account's owner" }), "aws-audit@example.com");
    await submitButton(user, "Create AWS account");
    expect(shown("Created AWS account audit in Root. Move it into an OU next.")).toBeInTheDocument();
    await addAccount(user, "dev", "aws-dev@example.com");
    await move(user, "log-archive", /^Security/);
    await move(user, "audit", /^Security/);
    await move(user, "prod", /^Workloads/);
    await move(user, "dev", /^Workloads/);
    expect(shown("Moved dev to Workloads.")).toBeInTheDocument();
    await answerQuestions(user, 1);
    expect(completedCount()).toBe(1);

    // 2. Log bucket, organization trail, Config aggregator and GuardDuty.
    await openService(user, "s3", /Amazon S3/);
    await user.click(screen.getAllByRole("button", { name: "Create bucket" })[0]);
    await user.type(screen.getByRole("textbox", { name: "Bucket name" }), "lz-org-trail-logs");
    await submitButton(user, "Create bucket");
    expect(shown("Successfully created bucket lz-org-trail-logs.")).toBeInTheDocument();

    await openService(user, "cloudtrail", /CloudTrail/);
    await user.click(nav("CloudTrail").getByRole("link", { name: "Trails" }));
    await user.click(screen.getAllByRole("button", { name: "Create trail" })[0]);
    await user.type(screen.getByRole("textbox", { name: "Trail name" }), "org-trail");
    await user.click(screen.getByRole("checkbox", { name: /Enable for all accounts in my organization/ }));
    await choose(user, "Trail log bucket name", /lz-org-trail-logs/);
    await user.click(screen.getByRole("button", { name: "Next" }));
    await user.click(screen.getByRole("button", { name: "Next" }));
    await submitButton(user, "Create trail");
    expect(shown(/InsufficientS3BucketPolicyException/)).toBeInTheDocument();

    await openService(user, "s3", /Amazon S3/);
    await user.click(screen.getByRole("button", { name: "lz-org-trail-logs" }));
    await user.click(screen.getByRole("tab", { name: "Permissions" }));
    await user.click(screen.getByRole("button", { name: "Apply recommended policy" }));
    expect(shown("Applied the recommended CloudTrail bucket policy to lz-org-trail-logs.")).toBeInTheDocument();

    await openService(user, "cloudtrail", /CloudTrail/);
    await user.click(screen.getAllByRole("button", { name: "Create trail" })[0]);
    await user.type(screen.getByRole("textbox", { name: "Trail name" }), "org-trail");
    await user.click(screen.getByRole("checkbox", { name: /Enable for all accounts in my organization/ }));
    await choose(user, "Trail log bucket name", /lz-org-trail-logs/);
    await user.click(screen.getByRole("button", { name: "Next" }));
    await user.click(screen.getByRole("button", { name: "Next" }));
    await submitButton(user, "Create trail");
    expect(shown("Trail org-trail successfully created.")).toBeInTheDocument();

    await openService(user, "config", /AWS Config/);
    await user.click(screen.getByRole("button", { name: "Turn on recording (simulated)" }));
    await user.click(nav("AWS Config").getByRole("link", { name: "Aggregators" }));
    await user.click(screen.getAllByRole("button", { name: "Create aggregator" })[0]);
    await user.type(screen.getByRole("textbox", { name: "Aggregator name" }), "org-aggregator");
    await choose(user, "Aggregator account (simulated)", /^audit/);
    await user.click(screen.getByRole("checkbox", { name: "Include all current and future AWS Regions" }));
    await submitButton(user, "Create aggregator");
    expect(shown("Created aggregator org-aggregator.")).toBeInTheDocument();

    await openService(user, "guardduty", /GuardDuty/);
    await user.click(screen.getByRole("button", { name: "Enable GuardDuty" }));
    await user.click(nav("GuardDuty").getByRole("link", { name: "Delegated administrator" }));
    const adminId = screen.getByRole("textbox", { name: "Delegated administrator account ID" });
    await user.type(adminId, "100000000001");
    await user.click(screen.getByRole("button", { name: "Delegate" }));
    expect(shown(/can't register the management account/)).toBeInTheDocument();
    await user.clear(adminId);
    await user.type(adminId, "100000000007");
    await user.click(screen.getByRole("button", { name: "Delegate" }));
    expect(shown("Delegated administrator set. GuardDuty auto-enables in every member account.")).toBeInTheDocument();
    await answerQuestions(user, 1);
    expect(completedCount()).toBe(2);

    // 3. Permission sets and assignments.
    await openService(user, "identity center", /IAM Identity Center/);
    await user.click(nav("IAM Identity Center").getByRole("link", { name: "Permission sets" }));
    await user.click(screen.getAllByRole("button", { name: "Create permission set" })[0]);
    await user.click(screen.getByRole("button", { name: "Next" }));
    await user.click(screen.getByRole("button", { name: "Next" }));
    expect(screen.getByRole("textbox", { name: /Permission set name/ })).toHaveValue("ViewOnlyAccess");
    await user.click(screen.getByRole("button", { name: "Next" }));
    await user.click(screen.getByRole("button", { name: "Create" }));
    expect(shown("Created permission set ViewOnlyAccess.")).toBeInTheDocument();

    await user.click(screen.getAllByRole("button", { name: "Create permission set" })[0]);
    await user.click(screen.getByRole("radio", { name: /^Custom permission set/ }));
    await user.click(screen.getByRole("button", { name: "Next" }));
    await user.click(screen.getByRole("checkbox", { name: "PowerUserAccess" }));
    await user.click(screen.getByRole("checkbox", { name: /Use a customer managed policy as a permissions boundary/ }));
    await user.click(screen.getByRole("button", { name: "Use example boundary" }));
    await user.click(screen.getByRole("button", { name: "Next" }));
    await user.type(screen.getByRole("textbox", { name: /Permission set name/ }), "PlatformAdmin");
    await user.click(screen.getByRole("button", { name: "Next" }));
    expect(screen.getByText("BoundaryForPlatform")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Create" }));
    expect(shown("Created permission set PlatformAdmin.")).toBeInTheDocument();

    await user.click(nav("IAM Identity Center").getByRole("link", { name: "Assignments" }));
    await assign(user, ["prod"], "PlatformAdmins", /^PlatformAdmin/);
    expect(shown("Assigned PlatformAdmin to PlatformAdmins.")).toBeInTheDocument();
    await assign(user, ["prod", "dev"], "Auditors", /^ViewOnlyAccess/);
    expect(shown("Assigned ViewOnlyAccess to Auditors.")).toBeInTheDocument();
    await answerQuestions(user, 1);
    expect(completedCount()).toBe(3);

    // 4. SCP guardrails on Workloads and the policy simulator.
    await openService(user, "organizations", /AWS Organizations/);
    await user.click(nav("AWS Organizations").getByRole("link", { name: "Policies" }));
    await createScp(user, "Deny unapproved Regions", "DenyUnapprovedRegions");
    await createScp(user, "Protect security services", "ProtectSecurityServices");
    await createScp(user, "Deny public storage", "DenyPublicStorage");
    await user.click(screen.getByRole("button", { name: "Run policy simulation (simulated)" }));
    const results = screen.getByRole("table", { name: "Simulation results" });
    expect(within(results).getAllByText("Explicitly denied")).toHaveLength(3);
    expect(within(results).getByText("Allowed")).toBeInTheDocument();
    await answerQuestions(user, 1);
    expect(completedCount()).toBe(4);

    // 5. Compliance check, remediation and deployment test.
    await user.click(nav("AWS Organizations").getByRole("link", { name: "Compliance" }));
    await user.click(screen.getByRole("button", { name: "Run compliance check" }));
    expect(shown("2 noncompliant resources")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Remediate dev-public-assets" }));
    await user.click(screen.getByRole("button", { name: "Remediate prod-api-server (i-0a1b2c3d4e5f60001)" }));
    await user.type(dialog().getByRole("textbox", { name: "CostCenter tag value" }), "1234");
    await user.click(dialog().getByRole("button", { name: "Remediate" }));
    await user.click(screen.getByRole("button", { name: "Run compliance check" }));
    expect(shown("All resources are compliant")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Deployment test (simulated)" }));
    const deployments = screen.getByRole("table", { name: "Deployment results" });
    expect(within(deployments).getAllByText("Explicitly denied")).toHaveLength(2);
    expect(within(deployments).getByText("Allowed")).toBeInTheDocument();
    await answerQuestions(user, 1);
    expect(completedCount()).toBe(5);
    await finishLab(user);

    await waitFor(() => expect(savedProjects()).toHaveLength(1));
    const project = savedProjects()[0];
    expect(project.labId).toBe("landing-zone");
    expect(project.provider).toBe("aws");
    const resources = Object.fromEntries(project.resources.map((row) => [row.label, row.value]));
    expect(resources.Organization).toBe("Root r-lz01: Security (log-archive, audit), Infrastructure, Workloads (prod, dev)");
    expect(resources["Organization trail"]).toBe(
      "org-trail -> lz-org-trail-logs (organization, all Regions, read + write, log file validation on)",
    );
    expect(resources["Config and GuardDuty"]).toBe(
      "org-aggregator in audit (organization, all Regions); GuardDuty enabled, delegated administrator audit (100000000007)",
    );
    expect(resources["Permission sets"]).toBe("ViewOnlyAccess (ViewOnlyAccess), PlatformAdmin (PowerUserAccess + BoundaryForPlatform)");
    expect(resources.Assignments).toBe("PlatformAdmins -> PlatformAdmin -> prod; Auditors -> ViewOnlyAccess -> prod, dev");
    expect(resources["SCPs on Workloads"]).toBe("DenyUnapprovedRegions, ProtectSecurityServices, DenyPublicStorage");
    expect(resources.Compliance).toBe("2 findings remediated; deployment test 3/3 as expected");
    expect(project.writeUp?.sections.map((section) => section.taskId)).toEqual([
      "create-structure",
      "centralize-security",
      "configure-access",
      "apply-guardrails",
      "verify-compliance",
    ]);
    expect(guide().getByText(/5 of 5 tasks complete/)).toBeInTheDocument();
  }, 180_000);
});
