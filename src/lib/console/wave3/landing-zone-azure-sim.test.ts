import { plainGuideText } from "@/lib/labs/guide-text";
import { describe, expect, it } from "vitest";
import {
  assignPolicy,
  AUDITORS,
  categoriesTo,
  createGroup,
  createInitialLandingZoneState,
  createManagementGroup,
  createRemediationTask,
  createRoleAssignment,
  createWorkspace,
  defaultAssignPolicyInput,
  defaultRoleAssignmentInput,
  defaultWorkspaceInput,
  deletePolicyAssignment,
  deploymentTestPassed,
  dissociatePublicIp,
  effectiveAssignments,
  enableDefender,
  enableSecureTransfer,
  fakeGuid,
  landingZoneAzureProjectResources,
  landingZoneAzureTasks,
  latestDeploymentTest,
  latestScan,
  mgScope,
  moveSubscription,
  PLATFORM_ADMINS,
  REQUIRED_CATEGORIES,
  removeRoleAssignment,
  ROOT_SCOPE,
  runComplianceScan,
  runDeploymentTest,
  saveDiagnosticSetting,
  scanSummary,
  SECURITY_LEADS,
  TENANT_ID,
  type AssignPolicyInput,
  type DefenderPlan,
  type LandingZoneState,
  type RoleAssignmentInput,
  type SimResult,
} from "./landing-zone-azure-sim";

const NOW = "2025-03-01T10:00:00.000Z";

function must(result: SimResult): LandingZoneState {
  if (!result.ok) {
    throw new Error(result.error);
  }
  return result.state;
}

function error(result: SimResult): string {
  if (result.ok) {
    throw new Error("Expected the action to fail");
  }
  return result.error;
}

const done = (state: LandingZoneState, id: string) => landingZoneAzureTasks(state).find((task) => task.id === id)!;

function structure(state = createInitialLandingZoneState()) {
  let next = state;
  for (const id of ["mg-platform", "mg-landingzones", "mg-sandbox"]) {
    next = must(createManagementGroup(next, { id, displayName: "", parentId: TENANT_ID }, NOW));
  }
  next = must(moveSubscription(next, "platform-prod", "mg-platform"));
  next = must(moveSubscription(next, "app-prod", "mg-landingzones"));
  return must(moveSubscription(next, "app-dev", "mg-landingzones"));
}

const plans = (on: DefenderPlan[]): Record<DefenderPlan, boolean> => ({
  cspm: on.includes("cspm"),
  servers: on.includes("servers"),
  storage: on.includes("storage"),
  keyVault: on.includes("keyVault"),
  arm: on.includes("arm"),
});

function security(state: LandingZoneState) {
  let next = must(createWorkspace(state, { ...defaultWorkspaceInput(), name: "law-platform" }, NOW));
  for (const subscription of ["platform-prod", "app-prod", "app-dev"]) {
    next = must(
      saveDiagnosticSetting(next, { subscription, name: "activity-to-law", categories: REQUIRED_CATEGORIES, sendToWorkspace: true, workspace: "law-platform" }),
    );
  }
  for (const subscription of ["platform-prod", "app-prod"]) {
    next = must(enableDefender(next, { subscription, plans: plans(["cspm", "servers", "storage"]), email: "secops@contoso.com", notifyHigh: true }, NOW));
  }
  return next;
}

const eligibleInput = (overrides: Partial<RoleAssignmentInput> = {}): RoleAssignmentInput => ({
  ...defaultRoleAssignmentInput("Eligible"),
  scope: mgScope("mg-landingzones"),
  principal: PLATFORM_ADMINS,
  maxHours: "8",
  requireMfa: true,
  requireApproval: true,
  approver: SECURITY_LEADS,
  ...overrides,
});

function access(state: LandingZoneState) {
  let next = must(createGroup(state, { type: "Security", name: PLATFORM_ADMINS, description: "", roleAssignable: false }));
  next = must(createGroup(next, { type: "Security", name: AUDITORS, description: "", roleAssignable: false }));
  next = must(createRoleAssignment(next, eligibleInput(), NOW));
  next = must(
    createRoleAssignment(next, { ...defaultRoleAssignmentInput("Active"), scope: mgScope("mg-landingzones"), principal: AUDITORS, role: "Reader" }, NOW),
  );
  return must(removeRoleAssignment(next, "ra-seed-owner"));
}

const policy = (overrides: Partial<AssignPolicyInput>): AssignPolicyInput => ({
  ...defaultAssignPolicyInput(),
  scope: mgScope("mg-landingzones"),
  ...overrides,
});

function guardrails(state: LandingZoneState) {
  let next = must(
    assignPolicy(state, policy({ definition: "allowed-locations", name: "Allowed locations", effect: "Deny", locations: ["eastus", "westeurope", "southeastasia"] }), NOW),
  );
  next = must(assignPolicy(next, policy({ definition: "storage-secure-transfer", name: "Secure transfer", effect: "Audit" }), NOW));
  next = must(assignPolicy(next, policy({ definition: "nic-no-public-ip", name: "No public IPs on NICs", effect: "Deny" }), NOW));
  return must(
    assignPolicy(
      next,
      policy({ definition: "deploy-kv-diagnostics", name: "Key Vault diagnostics", effect: "DeployIfNotExists", workspace: "law-platform", createIdentity: true }),
      NOW,
    ),
  );
}

const dineId = (state: LandingZoneState) => state.policyAssignments.find((item) => item.definition === "deploy-kv-diagnostics")!.id;

describe("landing zone (Azure) simulator", () => {
  it("starts with three subscriptions under the tenant root and a standing Owner", () => {
    const state = createInitialLandingZoneState();
    expect(state.subscriptions.map((sub) => sub.parentId)).toEqual([TENANT_ID, TENANT_ID, TENANT_ID]);
    expect(state.roleAssignments[0]).toMatchObject({ role: "Owner", scope: ROOT_SCOPE, type: "Active", permanent: true });
    expect(landingZoneAzureTasks(state).map((task) => task.done)).toEqual([false, false, false, false, false]);
    expect(landingZoneAzureTasks(state).map((task) => task.id)).toEqual([
      "create-structure",
      "centralize-security",
      "configure-access",
      "apply-guardrails",
      "verify-compliance",
    ]);
  });

  describe("management groups", () => {
    it("creates groups and moves subscriptions", () => {
      const state = structure();
      expect(state.managementGroups.map((group) => group.id)).toEqual([TENANT_ID, "mg-platform", "mg-landingzones", "mg-sandbox"]);
      expect(state.managementGroups[1].displayName).toBe("mg-platform");
      expect(done(state, "create-structure").done).toBe(true);
    });

    it("teaches ID rules, uniqueness and moves", () => {
      const state = createInitialLandingZoneState();
      expect(error(createManagementGroup(state, { id: "", displayName: "", parentId: TENANT_ID }, NOW))).toMatch(/Enter a management group ID/);
      expect(error(createManagementGroup(state, { id: "mg platform", displayName: "", parentId: TENANT_ID }, NOW))).toMatch(/letters, numbers/);
      const one = must(createManagementGroup(state, { id: "mg-platform", displayName: "", parentId: TENANT_ID }, NOW));
      expect(error(createManagementGroup(one, { id: "MG-PLATFORM", displayName: "", parentId: TENANT_ID }, NOW))).toMatch(/already in use/);
      expect(error(moveSubscription(one, "platform-prod", TENANT_ID))).toMatch(/already in Tenant Root Group/);
      expect(error(moveSubscription(one, "platform-prod", "nope"))).toMatch(/Choose the management group/);
    });

    it("explains why app-dev does not belong in Sandbox", () => {
      const state = must(moveSubscription(structure(), "app-dev", "mg-sandbox"));
      expect(plainGuideText(done(state, "create-structure").hint ?? "")).toMatch(/Sandbox is for throwaway experiments/);
    });

    it("requires the groups to be direct children of the root", () => {
      let state = must(createManagementGroup(createInitialLandingZoneState(), { id: "mg-platform", displayName: "", parentId: TENANT_ID }, NOW));
      state = must(createManagementGroup(state, { id: "mg-landingzones", displayName: "", parentId: "mg-platform" }, NOW));
      state = must(createManagementGroup(state, { id: "mg-sandbox", displayName: "", parentId: TENANT_ID }, NOW));
      expect(plainGuideText(done(state, "create-structure").hint ?? "")).toMatch(/mg-landingzones sits under mg-platform/);
    });
  });

  describe("logs and security", () => {
    it("completes with the workspace, diagnostic settings and Defender plans", () => {
      const state = security(structure());
      expect(categoriesTo(state, "app-dev", "law-platform")).toEqual(["Administrative", "Security", "Alert", "Recommendation", "Policy"]);
      expect(done(state, "centralize-security").done).toBe(true);
    });

    it("validates the workspace name and subscription", () => {
      const state = createInitialLandingZoneState();
      expect(error(createWorkspace(state, { ...defaultWorkspaceInput(), name: "law" }, NOW))).toMatch(/4 to 63 characters/);
      expect(error(createWorkspace(state, { ...defaultWorkspaceInput(), name: "-law-platform" }, NOW))).toMatch(/start and end/);
      const wrong = must(createWorkspace(state, { ...defaultWorkspaceInput(), subscription: "app-dev", name: "law-platform" }, NOW));
      expect(plainGuideText(done(wrong, "centralize-security").hint ?? "")).toMatch(/Central logs belong in the platform-prod subscription/);
      expect(error(createWorkspace(wrong, { ...defaultWorkspaceInput(), name: "LAW-platform" }, NOW))).toMatch(/already exists/);
    });

    it("teaches diagnostic setting mistakes", () => {
      const base = { subscription: "app-prod", name: "activity", categories: REQUIRED_CATEGORIES, sendToWorkspace: true, workspace: "law-platform" };
      const empty = createInitialLandingZoneState();
      expect(error(saveDiagnosticSetting(empty, base))).toMatch(/no Log Analytics workspace yet/);
      const state = must(createWorkspace(empty, { ...defaultWorkspaceInput(), name: "law-platform" }, NOW));
      expect(error(saveDiagnosticSetting(state, { ...base, categories: [] }))).toMatch(/at least one log category/);
      expect(error(saveDiagnosticSetting(state, { ...base, sendToWorkspace: false }))).toMatch(/at least one destination/);
      const saved = must(saveDiagnosticSetting(state, { ...base, categories: ["Administrative"] }));
      expect(error(saveDiagnosticSetting(saved, { ...base, name: "second" }))).toMatch(/Administrative category is already sent/);
      const updated = must(saveDiagnosticSetting(saved, base));
      expect(updated.diagnosticSettings).toHaveLength(1);
      expect(updated.diagnosticSettings[0].categories).toHaveLength(5);
    });

    it("requires all five categories and Defender plans with a contact", () => {
      let state = must(createWorkspace(structure(), { ...defaultWorkspaceInput(), name: "law-platform" }, NOW));
      state = must(
        saveDiagnosticSetting(state, { subscription: "platform-prod", name: "a", categories: ["Administrative", "Security"], sendToWorkspace: true, workspace: "law-platform" }),
      );
      expect(plainGuideText(done(state, "centralize-security").hint ?? "")).toMatch(/platform-prod doesn't send Policy, Alert, Recommendation/);
      const input = { subscription: "app-prod", plans: plans(["cspm"]), email: "", notifyHigh: true };
      expect(error(enableDefender(state, { ...input, plans: plans([]) }, NOW))).toMatch(/at least one Defender plan/);
      expect(error(enableDefender(state, input, NOW))).toMatch(/security contact email/);
      expect(error(enableDefender(state, { ...input, email: "secops" }, NOW))).toMatch(/not a valid email/);
      const partial = security(structure());
      const weak = must(enableDefender(partial, { ...input, email: "secops@contoso.com" }, NOW));
      expect(plainGuideText(done(weak, "centralize-security").hint ?? "")).toMatch(/Turn on Servers, Storage for app-prod/);
    });
  });

  describe("privileged access", () => {
    it("completes with groups, eligible Contributor, active Reader and no root Owner", () => {
      const state = access(structure());
      expect(state.roleAssignments.find((item) => item.principal === PLATFORM_ADMINS)?.activation).toEqual({
        maxHours: 8,
        requireMfa: true,
        requireApproval: true,
        approver: SECURITY_LEADS,
      });
      expect(done(state, "configure-access").done).toBe(true);
    });

    it("teaches group and assignment validation", () => {
      let state = must(createGroup(structure(), { type: "Security", name: PLATFORM_ADMINS, description: "", roleAssignable: false }));
      expect(error(createGroup(state, { type: "Security", name: "platform admins", description: "", roleAssignable: false }))).toMatch(/already exists/);
      expect(error(createRoleAssignment(state, eligibleInput({ scope: "" }), NOW))).toMatch(/Choose the resource/);
      expect(error(createRoleAssignment(state, eligibleInput({ principal: "Nobody" }), NOW))).toMatch(/Select a member/);
      expect(error(createRoleAssignment(state, eligibleInput({ maxHours: "30" }), NOW))).toMatch(/from 1 to 24/);
      expect(error(createRoleAssignment(state, eligibleInput({ approver: "" }), NOW))).toMatch(/select at least one approver/);
      expect(error(createRoleAssignment(state, eligibleInput({ approver: PLATFORM_ADMINS }), NOW))).toMatch(/can't approve its own activation/);
      state = must(createRoleAssignment(state, eligibleInput(), NOW));
      expect(error(createRoleAssignment(state, eligibleInput(), NOW))).toMatch(/already has an eligible Contributor/);
    });

    it("flags long activations, missing MFA, standing access and the root Owner", () => {
      const groups = (state: LandingZoneState) =>
        must(createGroup(must(createGroup(state, { type: "Security", name: PLATFORM_ADMINS, description: "", roleAssignable: false })), { type: "Security", name: AUDITORS, description: "", roleAssignable: false }));
      const long = must(createRoleAssignment(groups(structure()), eligibleInput({ maxHours: "12" }), NOW));
      expect(plainGuideText(done(long, "configure-access").hint ?? "")).toMatch(/up to 12 hours/);
      const noMfa = must(createRoleAssignment(groups(structure()), eligibleInput({ requireMfa: false }), NOW));
      expect(plainGuideText(done(noMfa, "configure-access").hint ?? "")).toMatch(/both MFA and approval/);
      const standing = must(
        createRoleAssignment(access(structure()), { ...defaultRoleAssignmentInput("Active"), scope: mgScope("mg-landingzones"), principal: PLATFORM_ADMINS, role: "Owner" }, NOW),
      );
      expect(plainGuideText(done(standing, "configure-access").hint ?? "")).toMatch(/standing access/);
      let owner = groups(structure());
      owner = must(createRoleAssignment(owner, eligibleInput(), NOW));
      owner = must(
        createRoleAssignment(owner, { ...defaultRoleAssignmentInput("Active"), scope: mgScope("mg-landingzones"), principal: AUDITORS, role: "Reader" }, NOW),
      );
      expect(plainGuideText(done(owner, "configure-access").hint ?? "")).toMatch(/standing Owner assignment at Tenant Root Group/);
      const m365 = must(createGroup(structure(), { type: "Microsoft 365", name: PLATFORM_ADMINS, description: "", roleAssignable: false }));
      expect(plainGuideText(done(m365, "configure-access").hint ?? "")).toMatch(/Use a Security group/);
    });
  });

  describe("policy guardrails", () => {
    it("completes with the four assignments on mg-landingzones and inherits to both app subscriptions", () => {
      const state = guardrails(security(structure()));
      expect(done(state, "apply-guardrails").done).toBe(true);
      expect(effectiveAssignments(state, "app-dev")).toHaveLength(4);
      expect(effectiveAssignments(state, "platform-prod")).toHaveLength(0);
      expect(state.policyAssignments[3].identity.type).toBe("SystemAssigned");
    });

    it("teaches assignment mistakes", () => {
      const state = security(structure());
      expect(error(assignPolicy(state, policy({ scope: "", definition: "allowed-locations", name: "x" }), NOW))).toMatch(/Choose a scope/);
      expect(error(assignPolicy(state, policy({ definition: "require-tag", name: "x" }), NOW))).toMatch(/not part of this lab/);
      expect(error(assignPolicy(state, policy({ definition: "allowed-locations", name: "" }), NOW))).toMatch(/Enter an assignment name/);
      expect(error(assignPolicy(state, policy({ definition: "allowed-locations", name: "x", locations: [] }), NOW))).toMatch(/at least one allowed location/);
      expect(error(assignPolicy(state, policy({ definition: "nic-no-public-ip", name: "x", effect: "Audit" }), NOW))).toMatch(/supports these effects: Deny/);
      expect(
        error(assignPolicy(state, policy({ definition: "deploy-kv-diagnostics", name: "x", effect: "DeployIfNotExists", workspace: "law-platform" }), NOW)),
      ).toMatch(/needs a managed identity/);
      expect(error(assignPolicy(state, policy({ definition: "deploy-kv-diagnostics", name: "x", effect: "DeployIfNotExists", createIdentity: true }), NOW))).toMatch(
        /Choose the Log Analytics workspace/,
      );
      const once = must(assignPolicy(state, policy({ definition: "nic-no-public-ip", name: "x" }), NOW));
      expect(error(assignPolicy(once, policy({ definition: "nic-no-public-ip", name: "y" }), NOW))).toMatch(/already assigned/);
    });

    it("flags the wrong effect, regions or enforcement", () => {
      const base = security(structure());
      const audit = must(assignPolicy(base, policy({ definition: "allowed-locations", name: "loc", effect: "Audit", locations: ["eastus", "westeurope", "southeastasia"] }), NOW));
      expect(plainGuideText(done(audit, "apply-guardrails").hint ?? "")).toMatch(/uses Audit, which only reports/);
      const regions = must(assignPolicy(base, policy({ definition: "allowed-locations", name: "loc", locations: ["eastus", "northeurope"] }), NOW));
      expect(plainGuideText(done(regions, "apply-guardrails").hint ?? "")).toMatch(/allows East US, North Europe/);
      const off = must(
        assignPolicy(base, policy({ definition: "allowed-locations", name: "loc", enforcement: "Disabled", locations: ["eastus", "westeurope", "southeastasia"] }), NOW),
      );
      expect(plainGuideText(done(off, "apply-guardrails").hint ?? "")).toMatch(/enforcement Disabled/);
      const removed = must(deletePolicyAssignment(off, off.policyAssignments[0].id));
      expect(removed.policyAssignments).toHaveLength(0);
    });
  });

  describe("compliance", () => {
    it("finds the seeded issues, remediates, fixes, rescans and runs the deployment test", () => {
      let state = guardrails(security(structure()));
      expect(error(createRemediationTask(state, dineId(state), NOW))).toMatch(/Run a compliance scan first/);
      state = must(runComplianceScan(state, NOW));
      const first = latestScan(state)!;
      expect(first.results.flatMap((item) => item.noncompliant).sort()).toEqual(["kv-app-prod", "nic-vm-dev-01", "stapplogsprod"]);
      expect(scanSummary(first)).toMatchObject({ total: 5, noncompliant: 3 });
      expect(plainGuideText(done(state, "verify-compliance").hint ?? "")).toMatch(/Create a remediation task/);

      const secureTransfer = state.policyAssignments.find((item) => item.definition === "storage-secure-transfer")!;
      expect(error(createRemediationTask(state, secureTransfer.id, NOW))).toMatch(/Only deployIfNotExists and modify/);
      state = must(createRemediationTask(state, dineId(state), NOW));
      expect(state.remediations[0]).toMatchObject({ status: "Succeeded", resources: ["kv-app-prod"] });
      expect(state.resources.find((item) => item.name === "kv-app-prod")?.diagnosticsWorkspace).toBe("law-platform");
      expect(state.resources.find((item) => item.name === "kv-platform")?.diagnosticsWorkspace).toBeNull();
      expect(error(createRemediationTask(state, dineId(state), NOW))).toMatch(/found no noncompliant resources/);

      state = must(enableSecureTransfer(state, "stapplogsprod"));
      expect(error(enableSecureTransfer(state, "stapplogsprod"))).toMatch(/already enabled/);
      state = must(dissociatePublicIp(state, "nic-vm-dev-01"));
      expect(error(dissociatePublicIp(state, "nic-vm-dev-01"))).toMatch(/no public IP/);
      expect(plainGuideText(done(state, "verify-compliance").hint ?? "")).toMatch(/Run the compliance scan again/);
      state = must(runComplianceScan(state, NOW));
      expect(scanSummary(latestScan(state)!)).toMatchObject({ percent: 100, noncompliant: 0 });
      expect(plainGuideText(done(state, "verify-compliance").hint ?? "")).toMatch(/Deployment test/);

      state = must(runDeploymentTest(state, NOW));
      const test = latestDeploymentTest(state)!;
      expect(test.cases.map((item) => item.outcome)).toEqual(["Denied", "Denied", "Succeeded"]);
      expect(test.cases[0].message).toMatch(/RequestDisallowedByPolicy: Resource 'stnortheutest' was disallowed by policy 'Allowed locations'/);
      expect(deploymentTestPassed(test)).toBe(true);

      state = access(state);
      expect(landingZoneAzureTasks(state).every((task) => task.done)).toBe(true);
      const resources = landingZoneAzureProjectResources(state);
      expect(resources.length).toBeGreaterThanOrEqual(5);
      expect(resources.length).toBeLessThanOrEqual(7);
      const value = (label: string) => resources.find((item) => item.label === label)?.value;
      expect(value("Management groups")).toBe("Tenant Root Group > mg-platform (platform-prod), mg-landingzones (app-prod, app-dev), mg-sandbox");
      expect(value("Compliance")).toMatch(/^100% compliant \(5 of 5 resources\)/);
      expect(value("Deployment test")).toBe("stnortheutest denied, nic-test-public denied, steastustest succeeded");
      expect(value("Privileged access")).toMatch(/standing root Owner removed/);
    });

    it("needs assignments to scan and reports a failing deployment test", () => {
      const state = security(structure());
      expect(error(runComplianceScan(state, NOW))).toMatch(/no policy assignments yet/);
      const tested = must(runDeploymentTest(state, NOW));
      expect(latestDeploymentTest(tested)!.cases.map((item) => item.outcome)).toEqual(["Succeeded", "Succeeded", "Succeeded"]);
      expect(deploymentTestPassed(latestDeploymentTest(tested))).toBe(false);
    });

    it("does not let Audit or disabled enforcement block deployments", () => {
      let state = security(structure());
      state = must(
        assignPolicy(state, policy({ definition: "allowed-locations", name: "loc", enforcement: "Disabled", locations: ["eastus", "westeurope", "southeastasia"] }), NOW),
      );
      state = must(runDeploymentTest(state, NOW));
      expect(latestDeploymentTest(state)!.cases[0].outcome).toBe("Succeeded");
    });
  });

  it("derives stable GUID-shaped ids", () => {
    expect(fakeGuid("law-platform")).toBe(fakeGuid("law-platform"));
    expect(fakeGuid("law-platform")).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-a[0-9a-f]{3}-[0-9a-f]{12}$/);
  });
});
