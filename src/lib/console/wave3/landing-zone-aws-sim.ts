import { dyn } from "../../labs/guide-text";
/**
 * Pure simulator for Lab 15 (landing-zone) on AWS.
 *
 * Models a five-account organization: the OU tree in AWS Organizations,
 * service control policies with a small policy evaluator, an organization
 * CloudTrail trail writing to an S3 bucket, AWS Config recording and an
 * organization aggregator, GuardDuty with a delegated administrator, IAM
 * Identity Center permission sets and assignments, and a simulated
 * compliance check with remediation and deployment tests.
 *
 * Nothing here is random or time based. IDs come from counters and every
 * check or test is an explicit action so tests are deterministic.
 */
import type { LabTask } from "@/lib/labs/project";
import type { ProjectResource } from "@/lib/labs/types";

export const ROOT_ID = "r-lz01";
export const ORG_ID = "o-lz01example";
export const HOME_REGION = "us-east-1";
export const APPROVED_REGIONS = ["us-east-1", "us-west-2"];
export const MANAGEMENT_ACCOUNT_ID = "100000000001";
export const FULL_ACCESS_ID = "p-FullAWSAccess";
export const ACCOUNT_ROLE = "OrganizationAccountAccessRole";
export const SEEDED_PUBLIC_BUCKET = "dev-public-assets";
export const SEEDED_INSTANCE = "prod-api-server";
export const SEEDED_INSTANCE_ID = "i-0a1b2c3d4e5f60001";
export const REQUIRED_TAG = "CostCenter";
export const LAB_TRAIL = "org-trail";
export const LAB_AGGREGATOR = "org-aggregator";
export const LAB_BOUNDARY = "BoundaryForPlatform";
export const LAB_GROUPS = ["PlatformAdmins", "Auditors", "SecurityEngineers"];
export const MANAGED_POLICIES = ["AdministratorAccess", "PowerUserAccess", "ViewOnlyAccess", "ReadOnlyAccess", "SecurityAudit"];
export const REGION_OPTIONS = ["us-east-1", "us-west-2", "eu-west-1", "ap-southeast-1"];

export type SimResult = { ok: true; state: LandingZoneState } | { ok: false; error: string };

export interface OrgUnit {
  id: string;
  name: string;
  parentId: string;
  createdAt: string;
}

export interface Account {
  id: string;
  name: string;
  email: string;
  parentId: string;
  management: boolean;
  joinedMethod: "Created" | "Invited";
  joinedAt: string;
}

export interface Scp {
  id: string;
  name: string;
  description: string;
  content: string;
  awsManaged: boolean;
  targets: string[];
}

export interface Bucket {
  name: string;
  region: string;
  blockPublicAccess: boolean;
  cloudTrailPolicy: boolean;
  createdAt: string;
}

export interface Trail {
  name: string;
  arn: string;
  bucket: string;
  organizationTrail: boolean;
  allRegions: boolean;
  readEvents: boolean;
  writeEvents: boolean;
  logFileValidation: boolean;
  logging: boolean;
}

export interface Aggregator {
  name: string;
  arn: string;
  accountId: string;
  sourceType: "organization" | "accounts";
  sourceAccounts: string[];
  allRegions: boolean;
}

export interface PermissionSet {
  name: string;
  arn: string;
  description: string;
  type: "predefined" | "custom";
  managedPolicies: string[];
  boundary: { name: string; document: string } | null;
  sessionDuration: string;
}

export interface Assignment {
  group: string;
  permissionSet: string;
  accountId: string;
}

export interface SimRequest {
  label: string;
  action: string;
  region: string;
  context?: Record<string, string>;
  expected: "Allowed" | "Denied";
}

export interface SimOutcome extends SimRequest {
  decision: "Allowed" | "Explicitly denied" | "Implicitly denied";
  reason: string;
  asExpected: boolean;
}

export interface Finding {
  id: string;
  rule: string;
  resource: string;
  resourceType: string;
  accountName: string;
  status: "COMPLIANT" | "NON_COMPLIANT";
  detail: string;
}

export interface LandingZoneState {
  counter: number;
  ous: OrgUnit[];
  accounts: Account[];
  policies: Scp[];
  buckets: Bucket[];
  trails: Trail[];
  configRecording: boolean;
  aggregators: Aggregator[];
  guardDuty: { enabled: boolean; delegatedAdmin: string | null; autoEnable: boolean };
  permissionSets: PermissionSet[];
  assignments: Assignment[];
  policySimulation: SimOutcome[] | null;
  devBucketPublic: boolean;
  prodInstanceTags: Record<string, string>;
  remediations: string[];
  complianceRun: { at: string; findings: Finding[] } | null;
  deploymentTest: SimOutcome[] | null;
}

/* ---------------------------------------------------------------------- */
/* Seed                                                                    */
/* ---------------------------------------------------------------------- */

const SEED_TIME = "2025-01-06T09:00:00.000Z";

export const FULL_ACCESS_CONTENT = JSON.stringify(
  { Version: "2012-10-17", Statement: [{ Effect: "Allow", Action: "*", Resource: "*" }] },
  null,
  2,
);

export function createInitialLandingZoneState(): LandingZoneState {
  const accounts: Account[] = [
    { id: MANAGEMENT_ACCOUNT_ID, name: "management", email: "aws-management@example.com", parentId: ROOT_ID, management: true, joinedMethod: "Created", joinedAt: SEED_TIME },
    { id: "100000000002", name: "log-archive", email: "aws-log-archive@example.com", parentId: ROOT_ID, management: false, joinedMethod: "Invited", joinedAt: SEED_TIME },
    { id: "100000000003", name: "prod", email: "aws-prod@example.com", parentId: ROOT_ID, management: false, joinedMethod: "Invited", joinedAt: SEED_TIME },
  ];
  return {
    counter: 3,
    ous: [],
    accounts,
    policies: [
      {
        id: FULL_ACCESS_ID,
        name: "FullAWSAccess",
        description: "Allows access to every operation",
        content: FULL_ACCESS_CONTENT,
        awsManaged: true,
        targets: [ROOT_ID, ...accounts.map((account) => account.id)],
      },
    ],
    buckets: [],
    trails: [],
    configRecording: false,
    aggregators: [],
    guardDuty: { enabled: false, delegatedAdmin: null, autoEnable: false },
    permissionSets: [],
    assignments: [],
    policySimulation: null,
    devBucketPublic: true,
    prodInstanceTags: { Name: SEEDED_INSTANCE, Environment: "prod" },
    remediations: [],
    complianceRun: null,
    deploymentTest: null,
  };
}

/* ---------------------------------------------------------------------- */
/* Lookups                                                                 */
/* ---------------------------------------------------------------------- */

const ok = (state: LandingZoneState): SimResult => ({ ok: true, state });
const fail = (error: string): SimResult => ({ ok: false, error });

export const findAccount = (state: LandingZoneState, nameOrId: string) =>
  state.accounts.find((account) => account.id === nameOrId || account.name === nameOrId);
export const findOu = (state: LandingZoneState, nameOrId: string) =>
  state.ous.find((ou) => ou.id === nameOrId || (ou.parentId === ROOT_ID && ou.name === nameOrId));
export const findPolicy = (state: LandingZoneState, nameOrId: string) =>
  state.policies.find((policy) => policy.id === nameOrId || policy.name === nameOrId);
export const findBucket = (state: LandingZoneState, name: string) => state.buckets.find((bucket) => bucket.name === name);
export const findPermissionSet = (state: LandingZoneState, name: string) =>
  state.permissionSets.find((set) => set.name === name);

export function targetName(state: LandingZoneState, id: string): string {
  if (id === ROOT_ID) return "Root";
  return state.ous.find((ou) => ou.id === id)?.name ?? findAccount(state, id)?.name ?? id;
}

/** Root first, then the OU path, then the account itself. */
export function pathTo(state: LandingZoneState, id: string): string[] {
  const path: string[] = [];
  let current: string | undefined = id;
  while (current) {
    path.unshift(current);
    if (current === ROOT_ID) break;
    const parent: string | undefined =
      state.ous.find((ou) => ou.id === current)?.parentId ?? state.accounts.find((account) => account.id === current)?.parentId;
    current = parent;
  }
  return path;
}

export function accountsIn(state: LandingZoneState, parentId: string) {
  return state.accounts.filter((account) => account.parentId === parentId);
}

export function inOu(state: LandingZoneState, accountName: string, ouName: string): boolean {
  const account = findAccount(state, accountName);
  const ou = findOu(state, ouName);
  return Boolean(account && ou && account.parentId === ou.id);
}

const nextId = (state: LandingZoneState) => state.counter + 1;
const accountId = (n: number) => String(100000000000 + n);
const ouId = (n: number) => `ou-lz01-${String(n).padStart(8, "0")}`;
const policyId = (n: number) => `p-${String(n).padStart(8, "0")}`;

/* ---------------------------------------------------------------------- */
/* Organizations: OUs and accounts                                         */
/* ---------------------------------------------------------------------- */

export function createOrganizationalUnit(
  state: LandingZoneState,
  input: { name: string; parentId: string },
  at: string,
): SimResult {
  const name = input.name.trim();
  if (!name) return fail("Enter a name for the organizational unit.");
  if (name.length > 128 || !/^[\w .&+-]+$/.test(name)) {
    return fail("The OU name can have up to 128 letters, numbers, spaces and the characters . & + - _.");
  }
  if (input.parentId !== ROOT_ID && !state.ous.some((ou) => ou.id === input.parentId)) {
    return fail("Choose Root or an existing organizational unit as the parent.");
  }
  if (state.ous.some((ou) => ou.parentId === input.parentId && ou.name.toLowerCase() === name.toLowerCase())) {
    return fail(`DuplicateOrganizationalUnitException: An OU named ${name} already exists in ${targetName(state, input.parentId)}.`);
  }
  const n = nextId(state);
  const id = ouId(n);
  return ok({
    ...state,
    counter: n,
    ous: [...state.ous, { id, name, parentId: input.parentId, createdAt: at }],
    // Organizations attaches FullAWSAccess to every new OU.
    policies: state.policies.map((policy) =>
      policy.id === FULL_ACCESS_ID ? { ...policy, targets: [...policy.targets, id] } : policy,
    ),
  });
}

export function createAccount(
  state: LandingZoneState,
  input: { name: string; email: string; roleName: string },
  at: string,
): SimResult {
  const name = input.name.trim();
  const email = input.email.trim().toLowerCase();
  if (!name) return fail("Enter an AWS account name.");
  if (name.length > 50) return fail("The account name can have up to 50 characters.");
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
    return fail("Enter a valid email address for the account's root user, for example aws-audit@example.com.");
  }
  if (state.accounts.some((account) => account.email === email)) {
    return fail(
      `EmailAlreadyExistsException: ${email} is already used by another AWS account. Every account needs its own unique root user email address.`,
    );
  }
  if (state.accounts.some((account) => account.name.toLowerCase() === name.toLowerCase())) {
    return fail(`An account named ${name} is already in the organization. Choose a different name.`);
  }
  const roleName = input.roleName.trim() || ACCOUNT_ROLE;
  if (!/^[\w+=,.@-]{1,64}$/.test(roleName)) return fail("The IAM role name can use letters, numbers and + = , . @ - _.");
  const n = nextId(state);
  const id = accountId(n);
  return ok({
    ...state,
    counter: n,
    accounts: [...state.accounts, { id, name, email, parentId: ROOT_ID, management: false, joinedMethod: "Created", joinedAt: at }],
    policies: state.policies.map((policy) =>
      policy.id === FULL_ACCESS_ID ? { ...policy, targets: [...policy.targets, id] } : policy,
    ),
  });
}

export function moveAccount(state: LandingZoneState, accountIdOrName: string, destinationId: string): SimResult {
  const account = findAccount(state, accountIdOrName);
  if (!account) return fail("That account is not in the organization.");
  if (destinationId !== ROOT_ID && !state.ous.some((ou) => ou.id === destinationId)) {
    return fail("Choose Root or an organizational unit as the destination.");
  }
  if (account.parentId === destinationId) {
    return fail(`DuplicateAccountException: ${account.name} is already in ${targetName(state, destinationId)}. Choose a different destination.`);
  }
  return ok({
    ...state,
    accounts: state.accounts.map((entry) => (entry.id === account.id ? { ...entry, parentId: destinationId } : entry)),
  });
}

/* ---------------------------------------------------------------------- */
/* Policy documents and the evaluator                                      */
/* ---------------------------------------------------------------------- */

interface Statement {
  Sid?: string;
  Effect: "Allow" | "Deny";
  Action?: string | string[];
  NotAction?: string | string[];
  Resource?: string | string[];
  Condition?: Record<string, Record<string, string | string[] | boolean>>;
}

const SUPPORTED_OPERATORS = ["StringEquals", "StringNotEquals", "StringLike", "StringNotLike", "Bool"];

/** Parses a policy document and explains the first problem it finds. */
export function parsePolicy(content: string, kind: "scp" | "boundary"): { ok: true; statements: Statement[] } | { ok: false; error: string } {
  let doc: unknown;
  try {
    doc = JSON.parse(content);
  } catch (error) {
    return { ok: false, error: `This policy contains a JSON syntax error: ${(error as Error).message}` };
  }
  if (!doc || typeof doc !== "object" || Array.isArray(doc)) {
    return { ok: false, error: "A policy must be a JSON object with Version and Statement." };
  }
  const record = doc as Record<string, unknown>;
  if (record.Version !== "2012-10-17") {
    return { ok: false, error: 'Set "Version": "2012-10-17". It is the current policy language version.' };
  }
  const raw = record.Statement;
  const list = Array.isArray(raw) ? raw : raw && typeof raw === "object" ? [raw] : null;
  if (!list || list.length === 0) return { ok: false, error: "Add at least one statement in the Statement element." };
  const statements: Statement[] = [];
  for (const [index, item] of list.entries()) {
    const label = `Statement ${index + 1}`;
    if (!item || typeof item !== "object") return { ok: false, error: `${label} must be an object.` };
    const st = item as Record<string, unknown>;
    if (st.Effect !== "Allow" && st.Effect !== "Deny") {
      return { ok: false, error: `${label}: Effect must be "Allow" or "Deny".` };
    }
    if ("Principal" in st || "NotPrincipal" in st) {
      return {
        ok: false,
        error:
          kind === "scp"
            ? `${label}: SCPs don't support the Principal element. An SCP applies to every principal in the accounts it is attached to.`
            : `${label}: A permissions boundary doesn't use Principal. It applies to the role it is attached to.`,
      };
    }
    const hasAction = "Action" in st;
    const hasNotAction = "NotAction" in st;
    if (hasAction === hasNotAction) {
      return { ok: false, error: `${label}: use exactly one of Action or NotAction.` };
    }
    const actions = (hasAction ? st.Action : st.NotAction) as unknown;
    const actionList = typeof actions === "string" ? [actions] : Array.isArray(actions) ? actions : null;
    if (!actionList || actionList.length === 0 || actionList.some((action) => typeof action !== "string" || !/^(\*|[a-z0-9-]+:[A-Za-z0-9*?]+)$/.test(action))) {
      return { ok: false, error: `${label}: each action must look like service:Operation, for example ec2:RunInstances or s3:*.` };
    }
    if (st.Condition !== undefined) {
      if (!st.Condition || typeof st.Condition !== "object") return { ok: false, error: `${label}: Condition must be an object.` };
      for (const operator of Object.keys(st.Condition as object)) {
        if (!SUPPORTED_OPERATORS.includes(operator)) {
          return {
            ok: false,
            error: `${label}: the condition operator ${operator} isn't supported in this lab. Use StringEquals, StringNotEquals, StringLike, StringNotLike or Bool.`,
          };
        }
      }
    }
    statements.push(st as unknown as Statement);
  }
  return { ok: true, statements };
}

const toList = (value: string | string[] | boolean | undefined): string[] =>
  value === undefined ? [] : Array.isArray(value) ? value.map(String) : [String(value)];

const wildcard = (pattern: string) =>
  new RegExp(`^${pattern.replace(/[.+^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*").replace(/\?/g, ".")}$`, "i");

function actionMatches(statement: Statement, action: string): boolean {
  if (statement.Action !== undefined) return toList(statement.Action).some((pattern) => wildcard(pattern).test(action));
  return !toList(statement.NotAction).some((pattern) => wildcard(pattern).test(action));
}

function conditionMatches(statement: Statement, request: SimRequest): boolean {
  if (!statement.Condition) return true;
  const context: Record<string, string> = { "aws:requestedregion": request.region };
  for (const [key, value] of Object.entries(request.context ?? {})) context[key.toLowerCase()] = value;
  return Object.entries(statement.Condition).every(([operator, block]) =>
    Object.entries(block).every(([rawKey, rawValues]) => {
      const actual = context[rawKey.toLowerCase()];
      const values = toList(rawValues);
      switch (operator) {
        case "StringEquals":
          return actual !== undefined && values.includes(actual);
        case "StringNotEquals":
          // Negated operators match when the key is missing.
          return actual === undefined || !values.includes(actual);
        case "StringLike":
          return actual !== undefined && values.some((pattern) => wildcard(pattern).test(actual));
        case "StringNotLike":
          return actual === undefined || !values.some((pattern) => wildcard(pattern).test(actual));
        case "Bool":
          return actual !== undefined && values.map((entry) => entry.toLowerCase()).includes(actual.toLowerCase());
        default:
          return false;
      }
    }),
  );
}

/** Evaluates one request against one document's statements. */
function evaluateDocument(statements: Statement[], request: SimRequest): "Deny" | "Allow" | null {
  let allowed = false;
  for (const statement of statements) {
    if (!actionMatches(statement, request.action) || !conditionMatches(statement, request)) continue;
    if (statement.Effect === "Deny") return "Deny";
    allowed = true;
  }
  return allowed ? "Allow" : null;
}

/** Evaluates a request against a single policy document. */
export function evaluatePolicyContent(content: string, request: SimRequest): "Deny" | "Allow" | null {
  const parsed = parsePolicy(content, "scp");
  return parsed.ok ? evaluateDocument(parsed.statements, request) : null;
}

/**
 * The SCP decision for a request in an account: any matching Deny on the
 * path wins; otherwise every level (Root, each OU, the account) needs a
 * policy that allows the action. The management account is never limited.
 */
export function evaluateScps(
  state: LandingZoneState,
  accountIdOrName: string,
  request: SimRequest,
): { decision: SimOutcome["decision"]; reason: string } {
  const account = findAccount(state, accountIdOrName);
  if (!account) return { decision: "Implicitly denied", reason: "The account is not in the organization." };
  if (account.management) return { decision: "Allowed", reason: "SCPs never restrict the management account." };
  const path = pathTo(state, account.id);
  for (const target of path) {
    for (const policy of state.policies.filter((entry) => entry.targets.includes(target))) {
      if (evaluatePolicyContent(policy.content, request) === "Deny") {
        return { decision: "Explicitly denied", reason: `Denied by ${policy.name} on ${targetName(state, target)}` };
      }
    }
  }
  for (const target of path) {
    const allowed = state.policies
      .filter((entry) => entry.targets.includes(target))
      .some((policy) => evaluatePolicyContent(policy.content, request) === "Allow");
    if (!allowed) {
      return { decision: "Implicitly denied", reason: `No policy attached to ${targetName(state, target)} allows ${request.action}` };
    }
  }
  return { decision: "Allowed", reason: "Allowed by FullAWSAccess at every level; no SCP denies it" };
}

function runRequests(state: LandingZoneState, accountName: string, requests: SimRequest[]): SimOutcome[] {
  return requests.map((request) => {
    const result = evaluateScps(state, accountName, request);
    const denied = result.decision !== "Allowed";
    return { ...request, ...result, asExpected: request.expected === (denied ? "Denied" : "Allowed") };
  });
}

/* ---------------------------------------------------------------------- */
/* SCP templates and actions                                               */
/* ---------------------------------------------------------------------- */

export const GLOBAL_SERVICE_ACTIONS = [
  "iam:*",
  "organizations:*",
  "sts:*",
  "sso:*",
  "route53:*",
  "cloudfront:*",
  "support:*",
  "budgets:*",
];

export const SCP_TEMPLATES: Array<{ id: string; label: string; name: string; description: string; content: string }> = [
  {
    id: "regions",
    label: "Deny unapproved Regions",
    name: "DenyUnapprovedRegions",
    description: "Deny requests outside us-east-1 and us-west-2, except global services",
    content: JSON.stringify(
      {
        Version: "2012-10-17",
        Statement: [
          {
            Sid: "DenyOutsideApprovedRegions",
            Effect: "Deny",
            NotAction: GLOBAL_SERVICE_ACTIONS,
            Resource: "*",
            Condition: { StringNotEquals: { "aws:RequestedRegion": APPROVED_REGIONS } },
          },
        ],
      },
      null,
      2,
    ),
  },
  {
    id: "security",
    label: "Protect security services",
    name: "ProtectSecurityServices",
    description: "Stop member accounts from turning off CloudTrail, Config and GuardDuty",
    content: JSON.stringify(
      {
        Version: "2012-10-17",
        Statement: [
          {
            Sid: "ProtectSecurityServices",
            Effect: "Deny",
            Action: [
              "cloudtrail:StopLogging",
              "cloudtrail:DeleteTrail",
              "config:DeleteConfigurationRecorder",
              "config:StopConfigurationRecorder",
              "guardduty:DeleteDetector",
            ],
            Resource: "*",
          },
        ],
      },
      null,
      2,
    ),
  },
  {
    id: "storage",
    label: "Deny public storage",
    name: "DenyPublicStorage",
    description: "Keep S3 Block Public Access on and block public ACLs",
    content: JSON.stringify(
      {
        Version: "2012-10-17",
        Statement: [
          {
            Sid: "KeepBlockPublicAccess",
            Effect: "Deny",
            Action: ["s3:PutBucketPublicAccessBlock", "s3:PutAccountPublicAccessBlock"],
            Resource: "*",
          },
          {
            Sid: "DenyPublicAcls",
            Effect: "Deny",
            Action: ["s3:CreateBucket", "s3:PutBucketAcl", "s3:PutObjectAcl"],
            Resource: "*",
            Condition: { StringEquals: { "s3:x-amz-acl": ["public-read", "public-read-write", "authenticated-read"] } },
          },
        ],
      },
      null,
      2,
    ),
  },
];

export function createPolicy(
  state: LandingZoneState,
  input: { name: string; description: string; content: string },
): SimResult {
  const name = input.name.trim();
  if (!name) return fail("Enter a policy name.");
  if (!/^[\w+=,.@-]{1,128}$/.test(name)) return fail("Policy names can use letters, numbers and + = , . @ - _ (no spaces).");
  if (state.policies.some((policy) => policy.name.toLowerCase() === name.toLowerCase())) {
    return fail(`DuplicatePolicyException: A policy named ${name} already exists.`);
  }
  if (input.content.length > 5120) {
    return fail(`The policy is ${input.content.length} characters. SCPs can be at most 5,120 characters.`);
  }
  const parsed = parsePolicy(input.content, "scp");
  if (!parsed.ok) return fail(parsed.error);
  const n = nextId(state);
  return ok({
    ...state,
    counter: n,
    policies: [
      ...state.policies,
      { id: policyId(n), name, description: input.description.trim(), content: input.content, awsManaged: false, targets: [] },
    ],
  });
}

export function attachPolicy(state: LandingZoneState, policyIdOrName: string, targetId: string): SimResult {
  const policy = findPolicy(state, policyIdOrName);
  if (!policy) return fail("That policy doesn't exist.");
  const validTarget =
    targetId === ROOT_ID || state.ous.some((ou) => ou.id === targetId) || state.accounts.some((account) => account.id === targetId);
  if (!validTarget) return fail("Choose Root, an OU or an account as the target.");
  if (policy.targets.includes(targetId)) {
    return fail(`DuplicatePolicyAttachmentException: ${policy.name} is already attached to ${targetName(state, targetId)}.`);
  }
  if (state.policies.filter((entry) => entry.targets.includes(targetId)).length >= 5) {
    return fail(`ConstraintViolationException: ${targetName(state, targetId)} already has 5 SCPs, the maximum per target.`);
  }
  return ok({
    ...state,
    policies: state.policies.map((entry) => (entry.id === policy.id ? { ...entry, targets: [...entry.targets, targetId] } : entry)),
  });
}

export function detachPolicy(state: LandingZoneState, policyIdOrName: string, targetId: string): SimResult {
  const policy = findPolicy(state, policyIdOrName);
  if (!policy || !policy.targets.includes(targetId)) return fail("That policy isn't attached to this target.");
  if (state.policies.filter((entry) => entry.targets.includes(targetId)).length === 1) {
    return fail(
      `ConstraintViolationException: You can't detach the last policy from ${targetName(state, targetId)}. Every target needs at least one SCP; without one, every action would be denied.`,
    );
  }
  return ok({
    ...state,
    policies: state.policies.map((entry) =>
      entry.id === policy.id ? { ...entry, targets: entry.targets.filter((target) => target !== targetId) } : entry,
    ),
  });
}

export function deletePolicy(state: LandingZoneState, policyIdOrName: string): SimResult {
  const policy = findPolicy(state, policyIdOrName);
  if (!policy) return fail("That policy doesn't exist.");
  if (policy.awsManaged) return fail("You can't delete an AWS managed policy.");
  if (policy.targets.length > 0) {
    return fail(`PolicyInUseException: ${policy.name} is attached to ${policy.targets.length} target(s). Detach it from every target first.`);
  }
  return ok({ ...state, policies: state.policies.filter((entry) => entry.id !== policy.id) });
}

export const POLICY_SIMULATION: SimRequest[] = [
  { label: "Launch an EC2 instance in eu-west-1", action: "ec2:RunInstances", region: "eu-west-1", expected: "Denied" },
  { label: "Stop CloudTrail logging", action: "cloudtrail:StopLogging", region: "us-east-1", expected: "Denied" },
  { label: "Turn off S3 Block Public Access", action: "s3:PutBucketPublicAccessBlock", region: "us-east-1", expected: "Denied" },
  { label: "Read an S3 object in us-east-1", action: "s3:GetObject", region: "us-east-1", expected: "Allowed" },
];

/** Runs the simulator as the PlatformAdmin role in the prod account. */
export function runPolicySimulation(state: LandingZoneState): SimResult {
  if (!findAccount(state, "prod")) return fail("The prod account isn't in the organization.");
  return ok({ ...state, policySimulation: runRequests(state, "prod", POLICY_SIMULATION) });
}

/* ---------------------------------------------------------------------- */
/* S3                                                                      */
/* ---------------------------------------------------------------------- */

export function createBucket(
  state: LandingZoneState,
  input: { name: string; region: string; blockPublicAccess: boolean },
  at: string,
): SimResult {
  const name = input.name.trim();
  if (!name) return fail("Enter a bucket name.");
  if (!/^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/.test(name) || name.includes("..")) {
    return fail("Bucket names must be 3 to 63 characters: lowercase letters, numbers, dots and hyphens, starting and ending with a letter or number.");
  }
  if (name === SEEDED_PUBLIC_BUCKET || state.buckets.some((bucket) => bucket.name === name)) {
    return fail(`BucketAlreadyExists: ${name} is taken. Bucket names are unique across all AWS accounts.`);
  }
  if (!REGION_OPTIONS.includes(input.region)) return fail("Choose a Region.");
  return ok({
    ...state,
    buckets: [...state.buckets, { name, region: input.region, blockPublicAccess: input.blockPublicAccess, cloudTrailPolicy: false, createdAt: at }],
  });
}

export function setBlockPublicAccess(state: LandingZoneState, name: string, enabled: boolean): SimResult {
  const bucket = findBucket(state, name);
  if (!bucket) return fail("Bucket not found.");
  return ok({ ...state, buckets: state.buckets.map((entry) => (entry.name === name ? { ...entry, blockPublicAccess: enabled } : entry)) });
}

export function cloudTrailBucketPolicy(bucket: string): string {
  return JSON.stringify(
    {
      Version: "2012-10-17",
      Statement: [
        {
          Sid: "AWSCloudTrailAclCheck",
          Effect: "Allow",
          Principal: { Service: "cloudtrail.amazonaws.com" },
          Action: "s3:GetBucketAcl",
          Resource: `arn:aws:s3:::${bucket}`,
        },
        {
          Sid: "AWSCloudTrailOrganizationWrite",
          Effect: "Allow",
          Principal: { Service: "cloudtrail.amazonaws.com" },
          Action: "s3:PutObject",
          Resource: `arn:aws:s3:::${bucket}/AWSLogs/${ORG_ID}/*`,
          Condition: { StringEquals: { "s3:x-amz-acl": "bucket-owner-full-control" } },
        },
      ],
    },
    null,
    2,
  );
}

export function applyRecommendedPolicy(state: LandingZoneState, name: string): SimResult {
  const bucket = findBucket(state, name);
  if (!bucket) return fail("Bucket not found.");
  return ok({ ...state, buckets: state.buckets.map((entry) => (entry.name === name ? { ...entry, cloudTrailPolicy: true } : entry)) });
}

/* ---------------------------------------------------------------------- */
/* CloudTrail                                                              */
/* ---------------------------------------------------------------------- */

export interface TrailInput {
  name: string;
  bucket: string;
  organizationTrail: boolean;
  allRegions: boolean;
  readEvents: boolean;
  writeEvents: boolean;
  logFileValidation: boolean;
}

export function createTrail(state: LandingZoneState, input: TrailInput): SimResult {
  const name = input.name.trim();
  if (!name) return fail("Enter a trail name.");
  if (!/^[A-Za-z0-9][\w.-]{2,127}$/.test(name)) {
    return fail("Trail names are 3 to 128 characters: letters, numbers, periods, underscores and hyphens, starting with a letter or number.");
  }
  if (state.trails.some((trail) => trail.name === name)) return fail(`TrailAlreadyExistsException: A trail named ${name} already exists.`);
  if (!input.bucket) return fail("Choose an S3 bucket for the log files. Create one in S3 first if you don't have one.");
  const bucket = findBucket(state, input.bucket);
  if (!bucket) return fail(`S3BucketDoesNotExistException: The bucket ${input.bucket} doesn't exist.`);
  if (!bucket.cloudTrailPolicy) {
    return fail(
      `InsufficientS3BucketPolicyException: Incorrect S3 bucket policy is detected for bucket: ${bucket.name}. In S3, open the bucket's Permissions tab and choose Apply recommended policy so CloudTrail can write logs.`,
    );
  }
  if (!input.readEvents && !input.writeEvents) {
    return fail("Choose at least one API activity type (Read or Write) for management events.");
  }
  return ok({
    ...state,
    trails: [
      ...state.trails,
      {
        ...input,
        name,
        arn: `arn:aws:cloudtrail:${HOME_REGION}:${MANAGEMENT_ACCOUNT_ID}:trail/${name}`,
        logging: true,
      },
    ],
  });
}

export function deleteTrail(state: LandingZoneState, name: string): SimResult {
  if (!state.trails.some((trail) => trail.name === name)) return fail("Trail not found.");
  return ok({ ...state, trails: state.trails.filter((trail) => trail.name !== name) });
}

/* ---------------------------------------------------------------------- */
/* Config and GuardDuty                                                    */
/* ---------------------------------------------------------------------- */

export function turnOnRecording(state: LandingZoneState): SimResult {
  if (state.configRecording) return fail("The configuration recorder is already recording.");
  return ok({ ...state, configRecording: true });
}

export interface AggregatorInput {
  name: string;
  accountId: string;
  sourceType: "organization" | "accounts";
  sourceAccounts: string;
  allRegions: boolean;
}

export function createAggregator(state: LandingZoneState, input: AggregatorInput): SimResult {
  const name = input.name.trim();
  if (!name) return fail("Enter an aggregator name.");
  if (!/^[\w-]{1,256}$/.test(name)) return fail("Aggregator names can use letters, numbers, hyphens and underscores.");
  if (state.aggregators.some((aggregator) => aggregator.name === name)) return fail(`An aggregator named ${name} already exists.`);
  const owner = findAccount(state, input.accountId);
  if (!owner) return fail("Choose the account the aggregator is created in.");
  const sourceAccounts = input.sourceAccounts.split(/[\s,]+/).filter(Boolean);
  if (input.sourceType === "accounts") {
    if (sourceAccounts.length === 0) return fail("Enter at least one source account ID, or choose Add my organization.");
    const bad = sourceAccounts.find((id) => !/^\d{12}$/.test(id));
    if (bad) return fail(`${bad} isn't a 12-digit AWS account ID.`);
  }
  return ok({
    ...state,
    aggregators: [
      ...state.aggregators,
      {
        name,
        arn: `arn:aws:config:${HOME_REGION}:${owner.id}:config-aggregator/${name}`,
        accountId: owner.id,
        sourceType: input.sourceType,
        sourceAccounts: input.sourceType === "accounts" ? sourceAccounts : [],
        allRegions: input.allRegions,
      },
    ],
  });
}

export function deleteAggregator(state: LandingZoneState, name: string): SimResult {
  if (!state.aggregators.some((aggregator) => aggregator.name === name)) return fail("Aggregator not found.");
  return ok({ ...state, aggregators: state.aggregators.filter((aggregator) => aggregator.name !== name) });
}

export function enableGuardDuty(state: LandingZoneState): SimResult {
  if (state.guardDuty.enabled) return fail("GuardDuty is already enabled in this account.");
  return ok({ ...state, guardDuty: { ...state.guardDuty, enabled: true } });
}

export function delegateGuardDutyAdmin(state: LandingZoneState, rawId: string): SimResult {
  const id = rawId.trim();
  if (!state.guardDuty.enabled) return fail("Enable GuardDuty in the management account first. Then you can delegate administration.");
  if (!/^\d{12}$/.test(id)) return fail("Enter the 12-digit account ID of the delegated administrator.");
  const account = findAccount(state, id);
  if (!account) return fail(`AccountNotFoundException: ${id} isn't a member of this organization.`);
  if (account.management) {
    return fail(
      "ConstraintViolationException: You can't register the management account as a delegated administrator. Choose a member account, such as audit.",
    );
  }
  if (state.guardDuty.delegatedAdmin === id) return fail(`${account.name} is already the delegated administrator.`);
  return ok({ ...state, guardDuty: { ...state.guardDuty, delegatedAdmin: id, autoEnable: true } });
}

export function removeGuardDutyAdmin(state: LandingZoneState): SimResult {
  if (!state.guardDuty.delegatedAdmin) return fail("No delegated administrator is set.");
  return ok({ ...state, guardDuty: { ...state.guardDuty, delegatedAdmin: null, autoEnable: false } });
}

/* ---------------------------------------------------------------------- */
/* IAM Identity Center                                                     */
/* ---------------------------------------------------------------------- */

export const BOUNDARY_TEMPLATE = JSON.stringify(
  {
    Version: "2012-10-17",
    Statement: [
      { Sid: "AllowWithinBoundary", Effect: "Allow", Action: "*", Resource: "*" },
      {
        Sid: "DenyLongLivedCredentials",
        Effect: "Deny",
        Action: ["iam:CreateUser", "iam:CreateAccessKey"],
        Resource: "*",
      },
    ],
  },
  null,
  2,
);

export interface PermissionSetInput {
  type: "predefined" | "custom";
  managedPolicies: string[];
  boundaryName: string;
  boundaryDocument: string;
  useBoundary: boolean;
  name: string;
  description: string;
  sessionDuration: string;
}

export function createPermissionSet(state: LandingZoneState, input: PermissionSetInput): SimResult {
  const name = input.name.trim();
  if (!name) return fail("Enter a permission set name.");
  if (!/^[\w+=,.@-]{1,32}$/.test(name)) return fail("Permission set names are up to 32 characters: letters, numbers and + = , . @ - _.");
  if (state.permissionSets.some((set) => set.name.toLowerCase() === name.toLowerCase())) {
    return fail(`ConflictException: A permission set named ${name} already exists.`);
  }
  if (input.managedPolicies.length === 0) {
    return fail("Choose at least one AWS managed policy. A permission set with no policies grants nothing.");
  }
  const unknown = input.managedPolicies.find((policy) => !MANAGED_POLICIES.includes(policy));
  if (unknown) return fail(`${unknown} isn't an AWS managed policy in this lab.`);
  if (input.type === "predefined" && input.managedPolicies.length !== 1) return fail("A predefined permission set uses exactly one policy.");
  let boundary: PermissionSet["boundary"] = null;
  if (input.type === "custom" && input.useBoundary) {
    const boundaryName = input.boundaryName.trim();
    if (!/^[\w+=,.@-]{1,128}$/.test(boundaryName)) {
      return fail("Enter the customer managed policy name to use as the permissions boundary, for example BoundaryForPlatform.");
    }
    const parsed = parsePolicy(input.boundaryDocument, "boundary");
    if (!parsed.ok) return fail(`Permissions boundary: ${parsed.error}`);
    boundary = { name: boundaryName, document: input.boundaryDocument };
  }
  const n = nextId(state);
  return ok({
    ...state,
    counter: n,
    permissionSets: [
      ...state.permissionSets,
      {
        name,
        arn: `arn:aws:sso:::permissionSet/ssoins-lz01/ps-${String(n).padStart(16, "0")}`,
        description: input.description.trim(),
        type: input.type,
        managedPolicies: [...input.managedPolicies],
        boundary,
        sessionDuration: input.sessionDuration || "1 hour",
      },
    ],
  });
}

export function deletePermissionSet(state: LandingZoneState, name: string): SimResult {
  if (!findPermissionSet(state, name)) return fail("Permission set not found.");
  if (state.assignments.some((assignment) => assignment.permissionSet === name)) {
    return fail(`ConflictException: ${name} is provisioned to accounts. Remove its assignments first, then delete it.`);
  }
  return ok({ ...state, permissionSets: state.permissionSets.filter((set) => set.name !== name) });
}

export function createAssignments(
  state: LandingZoneState,
  input: { group: string; permissionSet: string; accountIds: string[] },
): SimResult {
  if (input.accountIds.length === 0) return fail("Select at least one AWS account.");
  if (!LAB_GROUPS.includes(input.group)) return fail("Choose a group.");
  if (!findPermissionSet(state, input.permissionSet)) return fail("Choose a permission set. Create one first if the list is empty.");
  const added: Assignment[] = [];
  for (const id of input.accountIds) {
    const account = findAccount(state, id);
    if (!account) return fail(`${id} isn't in the organization.`);
    if (state.assignments.some((entry) => entry.group === input.group && entry.permissionSet === input.permissionSet && entry.accountId === id)) {
      return fail(`${input.group} already has ${input.permissionSet} in ${account.name}.`);
    }
    added.push({ group: input.group, permissionSet: input.permissionSet, accountId: id });
  }
  return ok({ ...state, assignments: [...state.assignments, ...added] });
}

export function removeAssignment(state: LandingZoneState, target: Assignment): SimResult {
  const exists = state.assignments.some(
    (entry) => entry.group === target.group && entry.permissionSet === target.permissionSet && entry.accountId === target.accountId,
  );
  if (!exists) return fail("Assignment not found.");
  return ok({
    ...state,
    assignments: state.assignments.filter(
      (entry) => !(entry.group === target.group && entry.permissionSet === target.permissionSet && entry.accountId === target.accountId),
    ),
  });
}

/* ---------------------------------------------------------------------- */
/* Compliance                                                              */
/* ---------------------------------------------------------------------- */

function computeFindings(state: LandingZoneState): Finding[] {
  const findings: Finding[] = [];
  if (findAccount(state, "dev")) {
    findings.push({
      id: "s3-public",
      rule: "s3-bucket-public-read-prohibited",
      resource: SEEDED_PUBLIC_BUCKET,
      resourceType: "AWS::S3::Bucket",
      accountName: "dev",
      status: state.devBucketPublic ? "NON_COMPLIANT" : "COMPLIANT",
      detail: state.devBucketPublic
        ? "Block Public Access is off and the bucket ACL grants public-read."
        : "Block Public Access is on and the public ACL was removed.",
    });
  }
  const tagged = Boolean(state.prodInstanceTags[REQUIRED_TAG]);
  findings.push({
    id: "required-tags",
    rule: "required-tags",
    resource: `${SEEDED_INSTANCE} (${SEEDED_INSTANCE_ID})`,
    resourceType: "AWS::EC2::Instance",
    accountName: "prod",
    status: tagged ? "COMPLIANT" : "NON_COMPLIANT",
    detail: tagged ? `${REQUIRED_TAG}=${state.prodInstanceTags[REQUIRED_TAG]}` : `The required tag ${REQUIRED_TAG} is missing.`,
  });
  const trailOk = state.trails.some((trail) => trail.organizationTrail && trail.allRegions && trail.logging);
  findings.push({
    id: "cloudtrail",
    rule: "multi-region-cloudtrail-enabled",
    resource: "Organization",
    resourceType: "AWS::::Account",
    accountName: "all accounts",
    status: trailOk ? "COMPLIANT" : "NON_COMPLIANT",
    detail: trailOk ? "An organization trail logs every Region." : "No multi-Region organization trail is logging.",
  });
  findings.push({
    id: "guardduty",
    rule: "guardduty-enabled-centralized",
    resource: "Organization",
    resourceType: "AWS::::Account",
    accountName: "all accounts",
    status: state.guardDuty.enabled && state.guardDuty.delegatedAdmin ? "COMPLIANT" : "NON_COMPLIANT",
    detail: state.guardDuty.delegatedAdmin ? "GuardDuty is managed from the delegated administrator." : "GuardDuty has no delegated administrator.",
  });
  return findings;
}

export function runComplianceCheck(state: LandingZoneState, at: string): SimResult {
  if (!state.configRecording) {
    return fail("AWS Config isn't recording. Open Config and turn on recording so there is configuration data to evaluate.");
  }
  if (!state.aggregators.some((aggregator) => aggregator.sourceType === "organization")) {
    return fail(`No organization aggregator found. Create ${LAB_AGGREGATOR} in Config so results from every account are collected in one place.`);
  }
  return ok({ ...state, complianceRun: { at, findings: computeFindings(state) } });
}

export function remediateFinding(state: LandingZoneState, findingId: string, tagValue = ""): SimResult {
  const finding = state.complianceRun?.findings.find((entry) => entry.id === findingId);
  if (!finding) return fail("Run the compliance check first.");
  if (findingId === "s3-public") {
    if (!state.devBucketPublic) return fail(`${SEEDED_PUBLIC_BUCKET} is already private.`);
    return ok({ ...state, devBucketPublic: false, remediations: [...state.remediations, findingId] });
  }
  if (findingId === "required-tags") {
    if (state.prodInstanceTags[REQUIRED_TAG]) return fail(`${SEEDED_INSTANCE} already has a ${REQUIRED_TAG} tag.`);
    const value = tagValue.trim();
    if (!value) return fail(`Enter a value for the ${REQUIRED_TAG} tag, for example 1234.`);
    if (value.length > 256) return fail("Tag values can have up to 256 characters.");
    return ok({
      ...state,
      prodInstanceTags: { ...state.prodInstanceTags, [REQUIRED_TAG]: value },
      remediations: [...state.remediations, findingId],
    });
  }
  return fail("This finding is fixed by completing the matching lab task, not by a remediation action.");
}

export const DEPLOYMENT_TESTS: SimRequest[] = [
  {
    label: "Create a public bucket in prod (ACL public-read)",
    action: "s3:CreateBucket",
    region: "us-east-1",
    context: { "s3:x-amz-acl": "public-read" },
    expected: "Denied",
  },
  { label: "Create a bucket in eu-west-1", action: "s3:CreateBucket", region: "eu-west-1", context: { "s3:x-amz-acl": "private" }, expected: "Denied" },
  {
    label: "Create a private, tagged bucket in us-east-1",
    action: "s3:CreateBucket",
    region: "us-east-1",
    context: { "s3:x-amz-acl": "private" },
    expected: "Allowed",
  },
];

export function runDeploymentTest(state: LandingZoneState): SimResult {
  if (!findAccount(state, "prod")) return fail("The prod account isn't in the organization.");
  return ok({ ...state, deploymentTest: runRequests(state, "prod", DEPLOYMENT_TESTS) });
}

/* ---------------------------------------------------------------------- */
/* Task checks                                                             */
/* ---------------------------------------------------------------------- */

const OU_NAMES = ["Security", "Infrastructure", "Workloads"];
const PLACEMENT: Array<[string, string]> = [
  ["log-archive", "Security"],
  ["audit", "Security"],
  ["prod", "Workloads"],
  ["dev", "Workloads"],
];

function structureHint(state: LandingZoneState): string | null {
  const missingOu = OU_NAMES.find((name) => !findOu(state, name));
  if (missingOu) return `Create the ${dyn(missingOu)} OU directly under Root with Create organizational unit.`;
  for (const [account, ou] of PLACEMENT) {
    const entry = findAccount(state, account);
    if (!entry) return `Add an AWS account named ${dyn(account)} with its own unique email address.`;
    if (!inOu(state, account, ou)) return `Move ${dyn(account)} from ${dyn(targetName(state, entry.parentId))} to the ${dyn(ou)} OU.`;
  }
  return null;
}

export function orgTrail(state: LandingZoneState) {
  return state.trails.find((trail) => trail.name === LAB_TRAIL);
}

function trailHint(state: LandingZoneState): string | null {
  const trail = orgTrail(state);
  if (!trail) {
    if (state.buckets.length === 0) return "In S3, create the log bucket for log-archive with Block all public access on.";
    if (!state.buckets.some((bucket) => bucket.cloudTrailPolicy)) {
      return "Open the log bucket's Permissions tab in S3 and choose Apply recommended policy so CloudTrail can write to it.";
    }
    return `In CloudTrail, choose Create trail and name it ${dyn(LAB_TRAIL)}.`;
  }
  if (!trail.organizationTrail) return `${dyn(LAB_TRAIL)} only logs the management account. Delete it and recreate it with Enable for all accounts in my organization.`;
  if (!trail.allRegions) return `${dyn(LAB_TRAIL)} logs one Region. Recreate it as a multi-Region trail so activity in every Region is recorded.`;
  if (!trail.readEvents || !trail.writeEvents) return `${dyn(LAB_TRAIL)} must log both Read and Write management events. Recreate it with both selected.`;
  if (!trail.logFileValidation) return `Turn on log file validation for ${dyn(LAB_TRAIL)} so you can prove logs weren't changed. Recreate the trail with it enabled.`;
  const bucket = findBucket(state, trail.bucket);
  if (!bucket?.blockPublicAccess) return `Turn on Block all public access for ${dyn(trail.bucket)}. Audit logs must never be public.`;
  return null;
}

function securityHint(state: LandingZoneState): string | null {
  const trail = trailHint(state);
  if (trail) return trail;
  const audit = findAccount(state, "audit");
  if (!state.configRecording) return "In Config, turn on recording (simulated) so every account records resource changes.";
  const aggregator = state.aggregators.find((entry) => entry.name === LAB_AGGREGATOR);
  if (!aggregator) return `In Config, create the aggregator ${dyn(LAB_AGGREGATOR)} in the audit account with Add my organization as the source.`;
  if (aggregator.sourceType !== "organization") return `${dyn(LAB_AGGREGATOR)} lists individual accounts. Recreate it with Add my organization so new accounts are included automatically.`;
  if (!audit || aggregator.accountId !== audit.id) return `Create ${dyn(LAB_AGGREGATOR)} in the audit account, not ${dyn(targetName(state, aggregator.accountId))}. Security tooling belongs in audit.`;
  if (!aggregator.allRegions) return `${dyn(LAB_AGGREGATOR)} should include all current and future AWS Regions.`;
  if (!state.guardDuty.enabled) return "In GuardDuty, choose Enable GuardDuty.";
  if (!audit || state.guardDuty.delegatedAdmin !== audit.id) {
    return state.guardDuty.delegatedAdmin
      ? "Make the audit account the GuardDuty delegated administrator, not the log-archive or workload accounts."
      : `In GuardDuty, open Delegated administrator and delegate the audit account${dyn(audit ? ` (${audit.id})` : "")}.`;
  }
  return null;
}

/** Explains what the boundary still needs, or null when it is right. */
export function boundaryProblem(set: PermissionSet | undefined): string | null {
  if (!set?.boundary) {
    return `PlatformAdmin has no permissions boundary. Without ${LAB_BOUNDARY}, PowerUserAccess holders could still create IAM users and access keys. Delete it, then recreate it with the boundary.`;
  }
  if (set.boundary.name !== LAB_BOUNDARY) return `Name the permissions boundary policy ${LAB_BOUNDARY}.`;
  const parsed = parsePolicy(set.boundary.document, "boundary");
  if (!parsed.ok) return parsed.error;
  const probe = (action: string) => evaluateDocument(parsed.statements, { label: action, action, region: HOME_REGION, expected: "Denied" });
  if (probe("iam:CreateUser") !== "Deny" || probe("iam:CreateAccessKey") !== "Deny") {
    return `${LAB_BOUNDARY} must deny iam:CreateUser and iam:CreateAccessKey so nobody can create long-lived credentials.`;
  }
  if (probe("ec2:RunInstances") !== "Allow") {
    return `${LAB_BOUNDARY} has no Allow statement. A boundary only permits what it allows, so add Allow * alongside the denies.`;
  }
  return null;
}

const hasAssignment = (state: LandingZoneState, group: string, set: string, account: string) => {
  const id = findAccount(state, account)?.id;
  return Boolean(id && state.assignments.some((entry) => entry.group === group && entry.permissionSet === set && entry.accountId === id));
};

function accessHint(state: LandingZoneState): string | null {
  const view = findPermissionSet(state, "ViewOnlyAccess");
  if (!view) return "Create a permission set named ViewOnlyAccess from the predefined ViewOnlyAccess policy.";
  if (!view.managedPolicies.includes("ViewOnlyAccess") || view.managedPolicies.length !== 1) {
    return "ViewOnlyAccess should use only the ViewOnlyAccess managed policy.";
  }
  const admin = findPermissionSet(state, "PlatformAdmin");
  if (!admin) return "Create a custom permission set named PlatformAdmin with PowerUserAccess and a permissions boundary.";
  if (!admin.managedPolicies.includes("PowerUserAccess") || admin.managedPolicies.includes("AdministratorAccess")) {
    return "PlatformAdmin should use PowerUserAccess, not AdministratorAccess. Recreate it with least privilege.";
  }
  const boundary = boundaryProblem(admin);
  if (boundary) return boundary;
  if (!hasAssignment(state, "PlatformAdmins", "PlatformAdmin", "prod")) return "In Assignments, assign the PlatformAdmins group the PlatformAdmin permission set in prod.";
  if (!hasAssignment(state, "Auditors", "ViewOnlyAccess", "prod") || !hasAssignment(state, "Auditors", "ViewOnlyAccess", "dev")) {
    return "In Assignments, assign the Auditors group ViewOnlyAccess in both prod and dev.";
  }
  return null;
}

const GUARDRAIL_NAMES = ["DenyUnapprovedRegions", "ProtectSecurityServices", "DenyPublicStorage"];

function guardrailPolicyProblem(state: LandingZoneState, name: string): string | null {
  const policy = findPolicy(state, name);
  if (!policy) return `Create the SCP ${name}. Choose Create policy and start from the template.`;
  const decide = (action: string, region = HOME_REGION, context?: Record<string, string>) =>
    evaluatePolicyContent(policy.content, { label: action, action, region, context, expected: "Denied" });
  if (decide("s3:GetObject") === "Deny") return `${name} denies s3:GetObject in us-east-1. Narrow it so normal reads still work.`;
  if (name === "DenyUnapprovedRegions") {
    if (decide("ec2:RunInstances", "eu-west-1") !== "Deny") return `${name} must deny requests where aws:RequestedRegion isn't us-east-1 or us-west-2.`;
    if (decide("ec2:RunInstances", "us-west-2") === "Deny") return `${name} denies us-west-2. Both us-east-1 and us-west-2 are approved.`;
    if (decide("iam:CreateRole", "eu-west-1") === "Deny") {
      return `${name} would block global services like IAM. List them in NotAction (for example iam:*, organizations:*, sts:*).`;
    }
  }
  if (name === "ProtectSecurityServices") {
    const required = ["cloudtrail:StopLogging", "cloudtrail:DeleteTrail", "config:DeleteConfigurationRecorder", "config:StopConfigurationRecorder", "guardduty:DeleteDetector"];
    const missing = required.find((action) => decide(action) !== "Deny");
    if (missing) return `${name} must deny ${missing}.`;
  }
  if (name === "DenyPublicStorage") {
    if (decide("s3:PutBucketPublicAccessBlock") !== "Deny") return `${name} must deny s3:PutBucketPublicAccessBlock so nobody can turn off Block Public Access.`;
    if (decide("s3:PutBucketAcl", HOME_REGION, { "s3:x-amz-acl": "public-read" }) !== "Deny") {
      return `${name} must deny public ACLs: s3:PutBucketAcl and s3:CreateBucket when s3:x-amz-acl is public-read.`;
    }
  }
  const workloads = findOu(state, "Workloads");
  if (!workloads || !policy.targets.includes(workloads.id)) return `Attach ${name} to the Workloads OU from the policy's Targets tab.`;
  return null;
}

function guardrailHint(state: LandingZoneState): string | null {
  for (const name of GUARDRAIL_NAMES) {
    const problem = guardrailPolicyProblem(state, name);
    if (problem) return problem;
  }
  if (!state.policySimulation) return "On the Policies page, choose Run policy simulation (simulated) to test the guardrails in prod.";
  const off = state.policySimulation.find((outcome) => !outcome.asExpected);
  if (off) return `The simulation result for "${dyn(off.label)}" was ${dyn(off.decision)}. Fix the policies, then run the simulation again.`;
  return null;
}

function complianceHint(state: LandingZoneState): string | null {
  if (!state.complianceRun) return "On the Compliance page, choose Run compliance check.";
  if (!state.remediations.includes("s3-public")) return `Remediate the public bucket ${dyn(SEEDED_PUBLIC_BUCKET)} in dev.`;
  if (!state.remediations.includes("required-tags")) return `Remediate ${dyn(SEEDED_INSTANCE)} in prod by adding the ${dyn(REQUIRED_TAG)} tag.`;
  const open = state.complianceRun.findings.find((finding) => finding.status === "NON_COMPLIANT");
  if (open) return `${dyn(open.resource)} still shows NON_COMPLIANT for ${dyn(open.rule)}. Run the compliance check again after remediating.`;
  if (!state.deploymentTest) return "Choose Deployment test (simulated) to prove the guardrails block bad deployments in prod.";
  const off = state.deploymentTest.find((outcome) => !outcome.asExpected);
  if (off) return `"${dyn(off.label)}" was ${dyn(off.decision)}. Check the SCPs on Workloads, then run the deployment test again.`;
  return null;
}

export function landingZoneAwsTasks(state: LandingZoneState): LabTask[] {
  const hints = [
    structureHint(state),
    securityHint(state),
    accessHint(state),
    guardrailHint(state),
    complianceHint(state),
  ];
  const meta: Array<[string, string, string]> = [
    [
      "create-structure",
      "Organize accounts and OUs",
      "Create Security, Infrastructure and Workloads OUs under Root. Put log-archive and audit in Security, and prod and dev in Workloads.",
    ],
    [
      "centralize-security",
      "Centralize logs and threat detection",
      "Create a private log bucket with the CloudTrail bucket policy, the organization trail org-trail, an organization Config aggregator in audit, and make audit the GuardDuty delegated administrator.",
    ],
    [
      "configure-access",
      "Grant access through permission sets",
      "Create ViewOnlyAccess and PlatformAdmin (PowerUserAccess with the BoundaryForPlatform boundary), then assign them to groups in prod and dev.",
    ],
    [
      "apply-guardrails",
      "Block unsafe actions with SCPs",
      "Create DenyUnapprovedRegions, ProtectSecurityServices and DenyPublicStorage, attach them to Workloads and run the policy simulation.",
    ],
    [
      "verify-compliance",
      "Test and remediate compliance",
      "Run the compliance check, remediate the public dev bucket and the untagged prod instance, check again and run the deployment test.",
    ],
  ];
  return meta.map(([id, title, detail], index) => ({ id, title, detail, done: hints[index] === null, hint: hints[index] }));
}

/* ---------------------------------------------------------------------- */
/* Project resources                                                       */
/* ---------------------------------------------------------------------- */

export function landingZoneAwsResources(state: LandingZoneState): ProjectResource[] {
  const ouSummary = state.ous
    .filter((ou) => ou.parentId === ROOT_ID)
    .map((ou) => {
      const names = accountsIn(state, ou.id).map((account) => account.name);
      return names.length ? `${ou.name} (${names.join(", ")})` : ou.name;
    })
    .join(", ");
  const trail = orgTrail(state);
  const aggregator = state.aggregators.find((entry) => entry.name === LAB_AGGREGATOR);
  const admin = state.guardDuty.delegatedAdmin ? findAccount(state, state.guardDuty.delegatedAdmin) : undefined;
  const sets = state.permissionSets
    .map((set) =>
      set.boundary ? `${set.name} (${set.managedPolicies.join(", ")} + ${set.boundary.name})` : `${set.name} (${set.managedPolicies.join(", ")})`,
    )
    .join(", ");
  const grouped = new Map<string, string[]>();
  for (const entry of state.assignments) {
    const key = `${entry.group} -> ${entry.permissionSet}`;
    grouped.set(key, [...(grouped.get(key) ?? []), findAccount(state, entry.accountId)?.name ?? entry.accountId]);
  }
  const assignments = [...grouped.entries()].map(([key, accounts]) => `${key} -> ${accounts.join(", ")}`).join("; ");
  const workloads = findOu(state, "Workloads");
  const scps = workloads
    ? state.policies.filter((policy) => !policy.awsManaged && policy.targets.includes(workloads.id)).map((policy) => policy.name)
    : [];
  const blocked = state.deploymentTest?.filter((outcome) => outcome.asExpected).length ?? 0;
  return [
    { label: "Organization", value: `Root ${ROOT_ID}: ${ouSummary || "no OUs yet"}` },
    {
      label: "Organization trail",
      value: trail
        ? `${trail.name} -> ${trail.bucket} (${trail.organizationTrail ? "organization" : "single account"}, ${trail.allRegions ? "all Regions" : "one Region"}, ${[trail.readEvents && "read", trail.writeEvents && "write"].filter(Boolean).join(" + ")}, log file validation ${trail.logFileValidation ? "on" : "off"})`
        : "Not created",
    },
    {
      label: "Config and GuardDuty",
      value: `${aggregator ? `${aggregator.name} in ${targetName(state, aggregator.accountId)} (${aggregator.sourceType === "organization" ? "organization" : "accounts"}, ${aggregator.allRegions ? "all Regions" : "some Regions"})` : "No aggregator"}; GuardDuty ${state.guardDuty.enabled ? "enabled" : "off"}${admin ? `, delegated administrator ${admin.name} (${admin.id})` : ""}`,
    },
    { label: "Permission sets", value: sets || "None" },
    { label: "Assignments", value: assignments || "None" },
    { label: "SCPs on Workloads", value: scps.length ? scps.join(", ") : "None" },
    {
      label: "Compliance",
      value: `${state.remediations.length} findings remediated; deployment test ${blocked}/${DEPLOYMENT_TESTS.length} as expected`,
    },
  ];
}
