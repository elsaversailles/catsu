import { plainGuideText } from "@/lib/labs/guide-text";
import { describe, expect, it } from "vitest";
import {
  applyRecommendedPolicy,
  attachPolicy,
  BOUNDARY_TEMPLATE,
  createAccount,
  createAggregator,
  createAssignments,
  createBucket,
  createInitialLandingZoneState,
  createOrganizationalUnit,
  createPermissionSet,
  createPolicy,
  createTrail,
  delegateGuardDutyAdmin,
  deletePermissionSet,
  deletePolicy,
  deleteTrail,
  detachPolicy,
  enableGuardDuty,
  evaluateScps,
  findAccount,
  findOu,
  findPolicy,
  FULL_ACCESS_ID,
  landingZoneAwsResources,
  landingZoneAwsTasks,
  MANAGEMENT_ACCOUNT_ID,
  moveAccount,
  parsePolicy,
  remediateFinding,
  ROOT_ID,
  runComplianceCheck,
  runDeploymentTest,
  runPolicySimulation,
  SCP_TEMPLATES,
  setBlockPublicAccess,
  turnOnRecording,
  type LandingZoneState,
  type PermissionSetInput,
  type SimResult,
  type TrailInput,
} from "./landing-zone-aws-sim";

const AT = "2025-02-01T10:00:00.000Z";

function must(result: SimResult): LandingZoneState {
  if (!result.ok) throw new Error(result.error);
  return result.state;
}

function error(result: SimResult): string {
  if (result.ok) throw new Error("Expected the action to fail");
  return result.error;
}

const done = (state: LandingZoneState, id: string) => landingZoneAwsTasks(state).find((task) => task.id === id)!;

function structure(): LandingZoneState {
  let state = createInitialLandingZoneState();
  for (const name of ["Security", "Infrastructure", "Workloads"]) {
    state = must(createOrganizationalUnit(state, { name, parentId: ROOT_ID }, AT));
  }
  state = must(createAccount(state, { name: "audit", email: "aws-audit@example.com", roleName: "" }, AT));
  state = must(createAccount(state, { name: "dev", email: "aws-dev@example.com", roleName: "" }, AT));
  const security = findOu(state, "Security")!.id;
  const workloads = findOu(state, "Workloads")!.id;
  state = must(moveAccount(state, "log-archive", security));
  state = must(moveAccount(state, "audit", security));
  state = must(moveAccount(state, "prod", workloads));
  state = must(moveAccount(state, "dev", workloads));
  return state;
}

const TRAIL: TrailInput = {
  name: "org-trail",
  bucket: "lz-org-trail-logs",
  organizationTrail: true,
  allRegions: true,
  readEvents: true,
  writeEvents: true,
  logFileValidation: true,
};

function security(state = structure()): LandingZoneState {
  let next = must(createBucket(state, { name: "lz-org-trail-logs", region: "us-east-1", blockPublicAccess: true }, AT));
  next = must(applyRecommendedPolicy(next, "lz-org-trail-logs"));
  next = must(createTrail(next, TRAIL));
  next = must(turnOnRecording(next));
  next = must(
    createAggregator(next, {
      name: "org-aggregator",
      accountId: findAccount(next, "audit")!.id,
      sourceType: "organization",
      sourceAccounts: "",
      allRegions: true,
    }),
  );
  next = must(enableGuardDuty(next));
  return must(delegateGuardDutyAdmin(next, findAccount(next, "audit")!.id));
}

const VIEW_ONLY: PermissionSetInput = {
  type: "predefined",
  managedPolicies: ["ViewOnlyAccess"],
  useBoundary: false,
  boundaryName: "",
  boundaryDocument: "",
  name: "ViewOnlyAccess",
  description: "",
  sessionDuration: "1 hour",
};
const PLATFORM: PermissionSetInput = {
  type: "custom",
  managedPolicies: ["PowerUserAccess"],
  useBoundary: true,
  boundaryName: "BoundaryForPlatform",
  boundaryDocument: BOUNDARY_TEMPLATE,
  name: "PlatformAdmin",
  description: "",
  sessionDuration: "4 hours",
};

function access(state = security()): LandingZoneState {
  let next = must(createPermissionSet(state, VIEW_ONLY));
  next = must(createPermissionSet(next, PLATFORM));
  const prod = findAccount(next, "prod")!.id;
  const dev = findAccount(next, "dev")!.id;
  next = must(createAssignments(next, { group: "PlatformAdmins", permissionSet: "PlatformAdmin", accountIds: [prod] }));
  return must(createAssignments(next, { group: "Auditors", permissionSet: "ViewOnlyAccess", accountIds: [prod, dev] }));
}

function guardrails(state = access()): LandingZoneState {
  let next = state;
  const workloads = findOu(next, "Workloads")!.id;
  for (const template of SCP_TEMPLATES) {
    next = must(createPolicy(next, { name: template.name, description: template.description, content: template.content }));
    next = must(attachPolicy(next, template.name, workloads));
  }
  return must(runPolicySimulation(next));
}

describe("landing zone simulator: organization structure", () => {
  it("starts with management, log-archive and prod in Root and FullAWSAccess attached", () => {
    const state = createInitialLandingZoneState();
    expect(state.accounts.map((account) => account.name)).toEqual(["management", "log-archive", "prod"]);
    expect(state.accounts.every((account) => account.parentId === ROOT_ID)).toBe(true);
    expect(findPolicy(state, FULL_ACCESS_ID)!.targets).toContain(ROOT_ID);
    expect(done(state, "create-structure").done).toBe(false);
  });

  it("creates OUs with FullAWSAccess attached and rejects duplicates and bad names", () => {
    let state = must(createOrganizationalUnit(createInitialLandingZoneState(), { name: "Security", parentId: ROOT_ID }, AT));
    const ou = findOu(state, "Security")!;
    expect(ou.id).toMatch(/^ou-lz01-\d{8}$/);
    expect(findPolicy(state, FULL_ACCESS_ID)!.targets).toContain(ou.id);
    expect(error(createOrganizationalUnit(state, { name: "security", parentId: ROOT_ID }, AT))).toMatch(/DuplicateOrganizationalUnitException/);
    expect(error(createOrganizationalUnit(state, { name: "", parentId: ROOT_ID }, AT))).toMatch(/Enter a name/);
    expect(error(createOrganizationalUnit(state, { name: "Bad/Name", parentId: ROOT_ID }, AT))).toMatch(/128 letters/);
    expect(error(createOrganizationalUnit(state, { name: "X", parentId: "ou-missing" }, AT))).toMatch(/parent/);
    state = must(createOrganizationalUnit(state, { name: "Child", parentId: ou.id }, AT));
    expect(state.ous).toHaveLength(2);
  });

  it("creates accounts with unique emails and moves them", () => {
    let state = createInitialLandingZoneState();
    expect(error(createAccount(state, { name: "audit", email: "aws-prod@example.com", roleName: "" }, AT))).toMatch(
      /EmailAlreadyExistsException.*unique/,
    );
    expect(error(createAccount(state, { name: "audit", email: "not-an-email", roleName: "" }, AT))).toMatch(/valid email/);
    expect(error(createAccount(state, { name: "prod", email: "x@example.com", roleName: "" }, AT))).toMatch(/already in the organization/);
    state = must(createAccount(state, { name: "audit", email: "AWS-Audit@example.com", roleName: "" }, AT));
    const audit = findAccount(state, "audit")!;
    expect(audit.email).toBe("aws-audit@example.com");
    expect(audit.id).toMatch(/^\d{12}$/);
    expect(audit.parentId).toBe(ROOT_ID);
    expect(error(moveAccount(state, "audit", ROOT_ID))).toMatch(/already in Root/);
    expect(error(moveAccount(state, "audit", "ou-nope"))).toMatch(/destination/);
  });

  it("finishes the structure task only with every account in place", () => {
    const state = structure();
    expect(done(state, "create-structure").done).toBe(true);
    const moved = must(moveAccount(state, "dev", ROOT_ID));
    expect(plainGuideText(done(moved, "create-structure").hint ?? "")).toMatch(/Move dev from Root to the Workloads OU/);
  });
});

describe("landing zone simulator: centralized security", () => {
  it("validates buckets, bucket policy and Block Public Access", () => {
    const state = structure();
    expect(error(createBucket(state, { name: "Bad_Name", region: "us-east-1", blockPublicAccess: true }, AT))).toMatch(/3 to 63/);
    expect(error(createBucket(state, { name: "dev-public-assets", region: "us-east-1", blockPublicAccess: true }, AT))).toMatch(
      /BucketAlreadyExists/,
    );
    let next = must(createBucket(state, { name: "lz-logs", region: "us-east-1", blockPublicAccess: false }, AT));
    expect(error(createTrail(next, { ...TRAIL, bucket: "lz-logs" }))).toMatch(/InsufficientS3BucketPolicyException.*Apply recommended policy/);
    next = must(applyRecommendedPolicy(next, "lz-logs"));
    next = must(createTrail(next, { ...TRAIL, bucket: "lz-logs" }));
    expect(plainGuideText(done(next, "centralize-security").hint ?? "")).toMatch(/Block all public access/);
    next = must(setBlockPublicAccess(next, "lz-logs", true));
    expect(plainGuideText(done(next, "centralize-security").hint ?? "")).toMatch(/turn on recording/);
  });

  it("teaches each trail setting through hints and validation", () => {
    let state = must(createBucket(structure(), { name: "lz-org-trail-logs", region: "us-east-1", blockPublicAccess: true }, AT));
    state = must(applyRecommendedPolicy(state, "lz-org-trail-logs"));
    expect(error(createTrail(state, { ...TRAIL, bucket: "" }))).toMatch(/Choose an S3 bucket/);
    expect(error(createTrail(state, { ...TRAIL, readEvents: false, writeEvents: false }))).toMatch(/Read or Write/);
    const cases: Array<[Partial<TrailInput>, RegExp]> = [
      [{ organizationTrail: false }, /all accounts in my organization/],
      [{ allRegions: false }, /multi-Region/],
      [{ readEvents: false }, /both Read and Write/],
      [{ logFileValidation: false }, /log file validation/],
    ];
    for (const [change, hint] of cases) {
      const next = must(createTrail(state, { ...TRAIL, ...change }));
      expect(plainGuideText(done(next, "centralize-security").hint ?? "")).toMatch(hint);
      expect(error(createTrail(next, TRAIL))).toMatch(/TrailAlreadyExistsException/);
      expect(must(deleteTrail(next, "org-trail")).trails).toHaveLength(0);
    }
  });

  it("checks the aggregator and GuardDuty delegation", () => {
    let state = must(createBucket(structure(), { name: "lz-org-trail-logs", region: "us-east-1", blockPublicAccess: true }, AT));
    state = must(applyRecommendedPolicy(state, "lz-org-trail-logs"));
    state = must(createTrail(state, TRAIL));
    state = must(turnOnRecording(state));
    expect(error(turnOnRecording(state))).toMatch(/already recording/);
    expect(
      error(createAggregator(state, { name: "x", accountId: "audit", sourceType: "accounts", sourceAccounts: "", allRegions: true })),
    ).toMatch(/at least one source account/);
    const wrongAccount = must(
      createAggregator(state, { name: "org-aggregator", accountId: MANAGEMENT_ACCOUNT_ID, sourceType: "organization", sourceAccounts: "", allRegions: true }),
    );
    expect(plainGuideText(done(wrongAccount, "centralize-security").hint ?? "")).toMatch(/audit account, not management/);
    state = must(
      createAggregator(state, { name: "org-aggregator", accountId: "audit", sourceType: "organization", sourceAccounts: "", allRegions: true }),
    );
    expect(plainGuideText(done(state, "centralize-security").hint ?? "")).toMatch(/Enable GuardDuty/);
    expect(error(delegateGuardDutyAdmin(state, findAccount(state, "audit")!.id))).toMatch(/Enable GuardDuty/);
    state = must(enableGuardDuty(state));
    expect(error(delegateGuardDutyAdmin(state, MANAGEMENT_ACCOUNT_ID))).toMatch(/can't register the management account/);
    expect(error(delegateGuardDutyAdmin(state, "123"))).toMatch(/12-digit/);
    expect(error(delegateGuardDutyAdmin(state, "999999999999"))).toMatch(/AccountNotFoundException/);
    const logArchive = must(delegateGuardDutyAdmin(state, findAccount(state, "log-archive")!.id));
    expect(plainGuideText(done(logArchive, "centralize-security").hint ?? "")).toMatch(/audit account the GuardDuty delegated administrator/);
    state = must(delegateGuardDutyAdmin(state, findAccount(state, "audit")!.id));
    expect(state.guardDuty.autoEnable).toBe(true);
    expect(done(state, "centralize-security").done).toBe(true);
  });
});

describe("landing zone simulator: Identity Center", () => {
  it("validates permission sets and hints at a missing boundary", () => {
    const state = security();
    expect(error(createPermissionSet(state, { ...VIEW_ONLY, managedPolicies: [] }))).toMatch(/at least one AWS managed policy/);
    expect(error(createPermissionSet(state, { ...VIEW_ONLY, name: "has space" }))).toMatch(/32 characters/);
    expect(error(createPermissionSet(state, { ...PLATFORM, boundaryDocument: "{" }))).toMatch(/Permissions boundary: .*JSON/);
    let next = must(createPermissionSet(state, VIEW_ONLY));
    expect(error(createPermissionSet(next, VIEW_ONLY))).toMatch(/ConflictException/);
    next = must(createPermissionSet(next, { ...PLATFORM, useBoundary: false }));
    expect(plainGuideText(done(next, "configure-access").hint ?? "")).toMatch(/no permissions boundary/);
    next = must(deletePermissionSet(next, "PlatformAdmin"));
    const denyOnly = JSON.stringify({
      Version: "2012-10-17",
      Statement: [{ Effect: "Deny", Action: ["iam:CreateUser", "iam:CreateAccessKey"], Resource: "*" }],
    });
    const withDenyOnly = must(createPermissionSet(next, { ...PLATFORM, boundaryDocument: denyOnly }));
    expect(plainGuideText(done(withDenyOnly, "configure-access").hint ?? "")).toMatch(/no Allow statement/);
    const allowOnly = JSON.stringify({ Version: "2012-10-17", Statement: [{ Effect: "Allow", Action: "*", Resource: "*" }] });
    const withAllowOnly = must(createPermissionSet(next, { ...PLATFORM, boundaryDocument: allowOnly }));
    expect(plainGuideText(done(withAllowOnly, "configure-access").hint ?? "")).toMatch(/must deny iam:CreateUser/);
  });

  it("assigns groups to accounts and blocks deleting a provisioned permission set", () => {
    let state = must(createPermissionSet(security(), VIEW_ONLY));
    const prod = findAccount(state, "prod")!.id;
    expect(error(createAssignments(state, { group: "Auditors", permissionSet: "ViewOnlyAccess", accountIds: [] }))).toMatch(/at least one/);
    expect(error(createAssignments(state, { group: "Auditors", permissionSet: "Missing", accountIds: [prod] }))).toMatch(/Choose a permission set/);
    state = must(createAssignments(state, { group: "Auditors", permissionSet: "ViewOnlyAccess", accountIds: [prod] }));
    expect(error(createAssignments(state, { group: "Auditors", permissionSet: "ViewOnlyAccess", accountIds: [prod] }))).toMatch(/already has/);
    expect(error(deletePermissionSet(state, "ViewOnlyAccess"))).toMatch(/Remove its assignments first/);
  });

  it("completes the access task", () => {
    expect(done(access(), "configure-access").done).toBe(true);
  });
});

describe("landing zone simulator: SCPs", () => {
  it("parses policy documents with teaching errors", () => {
    expect(parsePolicy("{", "scp")).toMatchObject({ ok: false, error: expect.stringMatching(/JSON syntax error/) });
    expect(parsePolicy('{"Version":"2008-10-17","Statement":[]}', "scp")).toMatchObject({ error: expect.stringMatching(/2012-10-17/) });
    expect(
      parsePolicy('{"Version":"2012-10-17","Statement":[{"Effect":"Deny","Principal":"*","Action":"s3:*"}]}', "scp"),
    ).toMatchObject({ error: expect.stringMatching(/don't support the Principal/) });
    expect(
      parsePolicy('{"Version":"2012-10-17","Statement":[{"Effect":"Deny","Action":"s3:*","NotAction":"iam:*"}]}', "scp"),
    ).toMatchObject({ error: expect.stringMatching(/exactly one of Action or NotAction/) });
    expect(
      parsePolicy('{"Version":"2012-10-17","Statement":[{"Effect":"Deny","Action":"s3:*","Condition":{"IpAddress":{}}}]}', "scp"),
    ).toMatchObject({ error: expect.stringMatching(/isn't supported/) });
  });

  it("creates, attaches, detaches and deletes policies", () => {
    let state = access();
    const template = SCP_TEMPLATES[0];
    expect(error(createPolicy(state, { name: "Has Space", description: "", content: template.content }))).toMatch(/no spaces/);
    expect(error(createPolicy(state, { name: "FullAWSAccess", description: "", content: template.content }))).toMatch(/DuplicatePolicyException/);
    state = must(createPolicy(state, { name: template.name, description: "", content: template.content }));
    const workloads = findOu(state, "Workloads")!.id;
    state = must(attachPolicy(state, template.name, workloads));
    expect(error(attachPolicy(state, template.name, workloads))).toMatch(/DuplicatePolicyAttachmentException/);
    expect(error(deletePolicy(state, template.name))).toMatch(/PolicyInUseException/);
    expect(error(deletePolicy(state, "FullAWSAccess"))).toMatch(/AWS managed/);
    const infra = findOu(state, "Infrastructure")!.id;
    expect(error(detachPolicy(state, FULL_ACCESS_ID, infra))).toMatch(/last policy/);
    state = must(detachPolicy(state, template.name, workloads));
    state = must(deletePolicy(state, template.name));
    expect(findPolicy(state, template.name)).toBeUndefined();
  });

  it("evaluates SCPs along the OU path", () => {
    const state = guardrails();
    const request = { label: "", action: "ec2:RunInstances", region: "eu-west-1", expected: "Denied" as const };
    expect(evaluateScps(state, "prod", request)).toMatchObject({ decision: "Explicitly denied", reason: expect.stringMatching(/DenyUnapprovedRegions on Workloads/) });
    expect(evaluateScps(state, "log-archive", request).decision).toBe("Allowed");
    expect(evaluateScps(state, "management", request)).toMatchObject({ decision: "Allowed", reason: expect.stringMatching(/management account/) });
    expect(evaluateScps(state, "prod", { ...request, action: "iam:CreateRole" }).decision).toBe("Allowed");
    // Removing FullAWSAccess from Workloads leaves only denies: everything is implicitly denied.
    let broken = must(detachPolicy(state, FULL_ACCESS_ID, findOu(state, "Workloads")!.id));
    broken = must(runPolicySimulation(broken));
    expect(broken.policySimulation!.find((outcome) => outcome.action === "s3:GetObject")!.decision).toBe("Implicitly denied");
    expect(plainGuideText(done(broken, "apply-guardrails").hint ?? "")).toMatch(/Read an S3 object/);
  });

  it("hints when a Region policy forgets global services, and completes with the templates", () => {
    let state = access();
    const noGlobal = JSON.stringify({
      Version: "2012-10-17",
      Statement: [{ Effect: "Deny", Action: "*", Resource: "*", Condition: { StringNotEquals: { "aws:RequestedRegion": ["us-east-1", "us-west-2"] } } }],
    });
    state = must(createPolicy(state, { name: "DenyUnapprovedRegions", description: "", content: noGlobal }));
    expect(plainGuideText(done(state, "apply-guardrails").hint ?? "")).toMatch(/global services/);
    expect(plainGuideText(done(access(), "apply-guardrails").hint ?? "")).toMatch(/Create the SCP DenyUnapprovedRegions/);
    const finished = guardrails();
    expect(finished.policySimulation!.map((outcome) => outcome.decision)).toEqual([
      "Explicitly denied",
      "Explicitly denied",
      "Explicitly denied",
      "Allowed",
    ]);
    expect(done(finished, "apply-guardrails").done).toBe(true);
  });
});

describe("landing zone simulator: compliance", () => {
  it("requires Config data before a compliance check", () => {
    expect(error(runComplianceCheck(structure(), AT))).toMatch(/isn't recording/);
    const recording = must(turnOnRecording(structure()));
    expect(error(runComplianceCheck(recording, AT))).toMatch(/No organization aggregator/);
  });

  it("finds, remediates and verifies the seeded findings, then runs the deployment test", () => {
    let state = guardrails();
    expect(error(remediateFinding(state, "s3-public"))).toMatch(/Run the compliance check first/);
    state = must(runComplianceCheck(state, AT));
    const open = state.complianceRun!.findings.filter((finding) => finding.status === "NON_COMPLIANT");
    expect(open.map((finding) => finding.resource)).toEqual(["dev-public-assets", "prod-api-server (i-0a1b2c3d4e5f60001)"]);
    state = must(remediateFinding(state, "s3-public"));
    expect(error(remediateFinding(state, "s3-public"))).toMatch(/already private/);
    expect(error(remediateFinding(state, "required-tags", " "))).toMatch(/Enter a value/);
    state = must(remediateFinding(state, "required-tags", "1234"));
    expect(plainGuideText(done(state, "verify-compliance").hint ?? "")).toMatch(/Run the compliance check again/);
    state = must(runComplianceCheck(state, AT));
    expect(state.complianceRun!.findings.every((finding) => finding.status === "COMPLIANT")).toBe(true);
    expect(plainGuideText(done(state, "verify-compliance").hint ?? "")).toMatch(/Deployment test/);
    state = must(runDeploymentTest(state));
    expect(state.deploymentTest!.map((outcome) => outcome.decision)).toEqual(["Explicitly denied", "Explicitly denied", "Allowed"]);
    expect(landingZoneAwsTasks(state).every((task) => task.done)).toBe(true);

    const resources = landingZoneAwsResources(state);
    expect(resources.length).toBeGreaterThanOrEqual(5);
    expect(resources.length).toBeLessThanOrEqual(7);
    const rows = Object.fromEntries(resources.map((row) => [row.label, row.value]));
    expect(rows.Organization).toBe("Root r-lz01: Security (log-archive, audit), Infrastructure, Workloads (prod, dev)");
    expect(rows["Organization trail"]).toBe(
      "org-trail -> lz-org-trail-logs (organization, all Regions, read + write, log file validation on)",
    );
    expect(rows["SCPs on Workloads"]).toBe("DenyUnapprovedRegions, ProtectSecurityServices, DenyPublicStorage");
    expect(rows.Compliance).toBe("2 findings remediated; deployment test 3/3 as expected");
  });

  it("fails the deployment test without guardrails", () => {
    const state = must(runDeploymentTest(access()));
    expect(state.deploymentTest!.filter((outcome) => !outcome.asExpected)).toHaveLength(2);
  });
});
