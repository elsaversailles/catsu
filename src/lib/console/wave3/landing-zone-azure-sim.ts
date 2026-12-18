/**
 * Pure, in-memory model of the Azure governance pieces Lab 15 (Azure) uses:
 * a management group hierarchy over three subscriptions (platform-prod,
 * app-prod, app-dev), a central Log Analytics workspace with subscription
 * diagnostic settings, Defender for Cloud plans, Entra groups with PIM role
 * assignments, Azure Policy assignments, compliance scans, remediation tasks
 * and a simulated deployment test.
 *
 * Every action returns a new state or an error worded to teach the mistake.
 * Policy decisions use one evaluation helper, so the compliance scan, the
 * deployment test and the lab tasks agree. Nothing reads the clock or uses
 * randomness: callers pass `now`, and ids come from names and counters.
 */
import type { LabTask } from "@/lib/labs/project";
import type { ProjectResource } from "@/lib/labs/types";

/* ---------------------------------------------------------------------- */
/* Constants                                                              */
/* ---------------------------------------------------------------------- */

export const TENANT_ID = "a3f1c9d2-6b7e-4f10-9c2a-5e8d7b6f4a21";
export const TENANT_ROOT_NAME = "Tenant Root Group";
export const TENANT_DOMAIN = "contoso.onmicrosoft.com";
export const ROOT_SCOPE = `mg:${TENANT_ID}`;

export const LAB_GROUPS = { platform: "mg-platform", landingZones: "mg-landingzones", sandbox: "mg-sandbox" } as const;
export const LAB_WORKSPACE = "law-platform";
export const PLATFORM_ADMINS = "Platform Admins";
export const AUDITORS = "Auditors";
export const SECURITY_LEADS = "Security Leads";
export const LEGACY_ADMIN = `legacy-admin@${TENANT_DOMAIN}`;
export const SECURITY_LEAD_USER = `security-lead@${TENANT_DOMAIN}`;
export const USERS = [LEGACY_ADMIN, SECURITY_LEAD_USER] as const;

export const SUBSCRIPTION_NAMES = ["platform-prod", "app-prod", "app-dev"] as const;
export type SubscriptionName = (typeof SUBSCRIPTION_NAMES)[number];

export const LOCATIONS = [
  { value: "eastus", label: "East US" },
  { value: "eastus2", label: "East US 2" },
  { value: "westus2", label: "West US 2" },
  { value: "northeurope", label: "North Europe" },
  { value: "westeurope", label: "West Europe" },
  { value: "uksouth", label: "UK South" },
  { value: "southeastasia", label: "Southeast Asia" },
  { value: "japaneast", label: "Japan East" },
] as const;
export const LAB_LOCATIONS = ["eastus", "westeurope", "southeastasia"];
export const locationLabel = (value: string) => LOCATIONS.find((item) => item.value === value)?.label ?? value;

export const LOG_CATEGORIES = [
  "Administrative",
  "Security",
  "ServiceHealth",
  "Alert",
  "Recommendation",
  "Policy",
  "Autoscale",
  "ResourceHealth",
] as const;
export type LogCategory = (typeof LOG_CATEGORIES)[number];
export const REQUIRED_CATEGORIES: LogCategory[] = ["Administrative", "Security", "Policy", "Alert", "Recommendation"];

export const DEFENDER_PLANS = [
  { id: "cspm", label: "Defender CSPM", pricing: "$5.11/billable resource/month" },
  { id: "servers", label: "Servers", pricing: "Plan 2: $15/server/month" },
  { id: "storage", label: "Storage", pricing: "$10/storage account/month" },
  { id: "keyVault", label: "Key Vault", pricing: "$0.25/vault/month" },
  { id: "arm", label: "Resource Manager", pricing: "$4/subscription/month" },
] as const;
export type DefenderPlan = (typeof DEFENDER_PLANS)[number]["id"];
export const REQUIRED_PLANS: DefenderPlan[] = ["cspm", "servers", "storage"];
export const DEFENDER_SUBSCRIPTIONS: SubscriptionName[] = ["platform-prod", "app-prod"];

export const AZURE_ROLES = ["Owner", "Contributor", "Reader", "User Access Administrator"] as const;
export type AzureRole = (typeof AZURE_ROLES)[number];
export const MAX_ACTIVATION_HOURS = 8;

export type PolicyEffect = "Deny" | "Audit" | "DeployIfNotExists" | "AuditIfNotExists" | "Disabled";
export type PolicyDefinitionId =
  | "allowed-locations"
  | "storage-secure-transfer"
  | "nic-no-public-ip"
  | "deploy-kv-diagnostics"
  | "allowed-vm-skus"
  | "require-tag"
  | "audit-managed-disks";

export interface PolicyDefinition {
  id: PolicyDefinitionId;
  displayName: string;
  description: string;
  category: string;
  definitionId: string;
  effects: PolicyEffect[];
  defaultEffect: PolicyEffect;
  /** Definitions outside the lab show in the list but can't be assigned. */
  inLab: boolean;
}

export const POLICY_DEFINITIONS: PolicyDefinition[] = [
  {
    id: "allowed-locations",
    displayName: "Allowed locations",
    description: "Restricts the locations your organization can specify when deploying resources.",
    category: "General",
    definitionId: "e56962a6-4747-49cd-b67b-bf8b01975c4c",
    effects: ["Deny", "Audit", "Disabled"],
    defaultEffect: "Deny",
    inLab: true,
  },
  {
    id: "storage-secure-transfer",
    displayName: "Secure transfer to storage accounts should be enabled",
    description: "Audit requirement of secure transfer (HTTPS only) in your storage account.",
    category: "Storage",
    definitionId: "404c3081-a854-4457-ae30-26a93ef643f9",
    effects: ["Audit", "Deny", "Disabled"],
    defaultEffect: "Audit",
    inLab: true,
  },
  {
    id: "nic-no-public-ip",
    displayName: "Network interfaces should not have public IPs",
    description: "Denies network interfaces that are configured with any public IP.",
    category: "Network",
    definitionId: "83a86a26-fd1f-447c-b59d-e51f44264114",
    effects: ["Deny"],
    defaultEffect: "Deny",
    inLab: true,
  },
  {
    id: "deploy-kv-diagnostics",
    displayName: "Deploy Diagnostic Settings for Key Vault to Log Analytics workspace",
    description: "Deploys diagnostic settings for Key Vault to stream logs to a Log Analytics workspace when any Key Vault is missing them.",
    category: "Monitoring",
    definitionId: "bef3f64c-5290-43b7-85b0-9b254eef4c47",
    effects: ["DeployIfNotExists", "Disabled"],
    defaultEffect: "DeployIfNotExists",
    inLab: true,
  },
  {
    id: "allowed-vm-skus",
    displayName: "Allowed virtual machine size SKUs",
    description: "Specifies a set of virtual machine size SKUs that your organization can deploy.",
    category: "Compute",
    definitionId: "cccc23c7-8427-4f53-ad12-b6a63eb452b3",
    effects: ["Deny"],
    defaultEffect: "Deny",
    inLab: false,
  },
  {
    id: "require-tag",
    displayName: "Require a tag on resources",
    description: "Enforces existence of a tag. Does not apply to resource groups.",
    category: "Tags",
    definitionId: "871b6d14-10aa-478d-b590-94f262ecfa99",
    effects: ["Deny"],
    defaultEffect: "Deny",
    inLab: false,
  },
  {
    id: "audit-managed-disks",
    displayName: "Audit VMs that do not use managed disks",
    description: "This policy audits VMs that do not use managed disks.",
    category: "Compute",
    definitionId: "06a78e20-9358-41c9-923c-fb736d382a4d",
    effects: ["Audit"],
    defaultEffect: "Audit",
    inLab: false,
  },
];
export const findDefinition = (id: string) => POLICY_DEFINITIONS.find((item) => item.id === id);
export const REQUIRED_POLICIES: PolicyDefinitionId[] = ["allowed-locations", "storage-secure-transfer", "nic-no-public-ip", "deploy-kv-diagnostics"];

/* ---------------------------------------------------------------------- */
/* Types                                                                  */
/* ---------------------------------------------------------------------- */

/** A scope is "mg:<management group id>" or "sub:<subscription name>". */
export type Scope = string;

export interface ManagementGroup {
  id: string;
  displayName: string;
  parentId: string | null;
  createdAt: string | null;
}

export interface Subscription {
  name: SubscriptionName;
  id: string;
  parentId: string;
}

export interface Workspace {
  name: string;
  subscription: SubscriptionName;
  resourceGroup: string;
  location: string;
  retentionDays: number;
  workspaceId: string;
  createdAt: string;
}

export interface DiagnosticSetting {
  name: string;
  subscription: SubscriptionName;
  categories: LogCategory[];
  workspace: string;
}

export interface DefenderSettings {
  plans: Record<DefenderPlan, boolean>;
  email: string;
  notifyHigh: boolean;
  updatedAt: string | null;
}

export type GroupType = "Security" | "Microsoft 365";
export interface EntraGroup {
  name: string;
  objectId: string;
  type: GroupType;
  description: string;
  roleAssignable: boolean;
}

export interface Activation {
  maxHours: number;
  requireMfa: boolean;
  requireApproval: boolean;
  approver: string | null;
}

export interface RoleAssignment {
  id: string;
  principal: string;
  principalType: "Group" | "User";
  role: AzureRole;
  scope: Scope;
  type: "Eligible" | "Active";
  permanent: boolean;
  duration: string | null;
  activation: Activation | null;
  createdAt: string | null;
}

export interface PolicyAssignment {
  id: string;
  name: string;
  definition: PolicyDefinitionId;
  scope: Scope;
  effect: PolicyEffect;
  enforcement: "Enabled" | "Disabled";
  locations: string[];
  workspace: string | null;
  identity: { type: "None" | "SystemAssigned"; location: string | null; principalId: string | null };
  nonComplianceMessage: string;
  createdAt: string;
}

export type ResourceType = "Storage account" | "Network interface" | "Key vault";
export interface LabResource {
  name: string;
  type: ResourceType;
  subscription: SubscriptionName;
  resourceGroup: string;
  location: string;
  httpsOnly?: boolean;
  publicIp?: string | null;
  diagnosticsWorkspace?: string | null;
}

export interface AssignmentResult {
  assignmentId: string;
  evaluated: string[];
  noncompliant: string[];
}

export interface ComplianceScan {
  at: string;
  results: AssignmentResult[];
  guardrailsReady: boolean;
}

export interface RemediationTask {
  name: string;
  assignmentId: string;
  status: "Succeeded";
  resources: string[];
  createdAt: string;
}

export interface DeploymentCase {
  name: string;
  description: string;
  expected: "Denied" | "Succeeded";
  outcome: "Denied" | "Succeeded";
  message: string;
}

export interface DeploymentTestRun {
  at: string;
  cases: DeploymentCase[];
}

export interface LandingZoneState {
  managementGroups: ManagementGroup[];
  subscriptions: Subscription[];
  workspaces: Workspace[];
  diagnosticSettings: DiagnosticSetting[];
  defender: Record<SubscriptionName, DefenderSettings>;
  groups: EntraGroup[];
  roleAssignments: RoleAssignment[];
  policyAssignments: PolicyAssignment[];
  resources: LabResource[];
  scans: ComplianceScan[];
  /** Every resource name a scan has ever reported as noncompliant. */
  findingsSeen: string[];
  remediations: RemediationTask[];
  deploymentTests: DeploymentTestRun[];
  counter: number;
}

export type SimResult = { ok: true; state: LandingZoneState } | { ok: false; error: string };
const ok = (state: LandingZoneState): SimResult => ({ ok: true, state });
const fail = (error: string): SimResult => ({ ok: false, error });

/** The seeded resources that start out noncompliant once the guardrails are assigned. */
export const SEEDED_FINDINGS = ["nic-vm-dev-01", "stapplogsprod", "kv-app-prod"] as const;

/* ---------------------------------------------------------------------- */
/* Initial state                                                          */
/* ---------------------------------------------------------------------- */

const SUBSCRIPTION_IDS: Record<SubscriptionName, string> = {
  "platform-prod": "1b6f4e2a-3c8d-4a71-9e05-7d2f8c4b6a10",
  "app-prod": "4e9a7c21-5b3f-4d86-a1c0-2f7e9b3d5c42",
  "app-dev": "7c2d5f83-9a1e-4b64-8d37-6e0f1a9c2b75",
};

const offPlans = (): Record<DefenderPlan, boolean> => ({ cspm: false, servers: false, storage: false, keyVault: false, arm: false });

export function createInitialLandingZoneState(): LandingZoneState {
  return {
    managementGroups: [{ id: TENANT_ID, displayName: TENANT_ROOT_NAME, parentId: null, createdAt: null }],
    subscriptions: SUBSCRIPTION_NAMES.map((name) => ({ name, id: SUBSCRIPTION_IDS[name], parentId: TENANT_ID })),
    workspaces: [],
    diagnosticSettings: [],
    defender: {
      "platform-prod": { plans: offPlans(), email: "", notifyHigh: true, updatedAt: null },
      "app-prod": { plans: offPlans(), email: "", notifyHigh: true, updatedAt: null },
      "app-dev": { plans: offPlans(), email: "", notifyHigh: true, updatedAt: null },
    },
    groups: [
      {
        name: SECURITY_LEADS,
        objectId: "5d1e8b47-2c9a-4f63-b0d8-3a7c6e1f9b24",
        type: "Security",
        description: "Security team leads who approve privileged access.",
        roleAssignable: false,
      },
    ],
    roleAssignments: [
      {
        id: "ra-seed-owner",
        principal: LEGACY_ADMIN,
        principalType: "User",
        role: "Owner",
        scope: ROOT_SCOPE,
        type: "Active",
        permanent: true,
        duration: null,
        activation: null,
        createdAt: null,
      },
    ],
    policyAssignments: [],
    resources: [
      { name: "stappdevdata", type: "Storage account", subscription: "app-dev", resourceGroup: "rg-app-dev", location: "eastus", httpsOnly: true },
      { name: "nic-vm-dev-01", type: "Network interface", subscription: "app-dev", resourceGroup: "rg-app-dev", location: "eastus", publicIp: "pip-vm-dev-01" },
      { name: "stapplogsprod", type: "Storage account", subscription: "app-prod", resourceGroup: "rg-app-prod", location: "eastus", httpsOnly: false },
      { name: "nic-vm-prod-01", type: "Network interface", subscription: "app-prod", resourceGroup: "rg-app-prod", location: "eastus", publicIp: null },
      { name: "kv-app-prod", type: "Key vault", subscription: "app-prod", resourceGroup: "rg-app-prod", location: "westeurope", diagnosticsWorkspace: null },
      { name: "kv-platform", type: "Key vault", subscription: "platform-prod", resourceGroup: "rg-platform-management", location: "eastus", diagnosticsWorkspace: null },
    ],
    scans: [],
    findingsSeen: [],
    remediations: [],
    deploymentTests: [],
    counter: 1,
  };
}

/* ---------------------------------------------------------------------- */
/* Scopes and lookups                                                     */
/* ---------------------------------------------------------------------- */

export const mgScope = (id: string): Scope => `mg:${id}`;
export const subScope = (name: string): Scope => `sub:${name}`;
export const findGroup = (state: LandingZoneState, id: string) => state.managementGroups.find((group) => group.id === id);
export const findSubscription = (state: LandingZoneState, name: string) => state.subscriptions.find((sub) => sub.name === name);
export const findWorkspace = (state: LandingZoneState, name: string) => state.workspaces.find((ws) => ws.name === name);
export const findEntraGroup = (state: LandingZoneState, name: string) => state.groups.find((group) => group.name.toLowerCase() === name.toLowerCase());

export function mgName(state: LandingZoneState, id: string): string {
  return findGroup(state, id)?.displayName ?? id;
}

export function scopeExists(state: LandingZoneState, scope: Scope): boolean {
  if (scope.startsWith("mg:")) {
    return Boolean(findGroup(state, scope.slice(3)));
  }
  if (scope.startsWith("sub:")) {
    return Boolean(findSubscription(state, scope.slice(4)));
  }
  return false;
}

export function scopeLabel(state: LandingZoneState, scope: Scope): string {
  if (scope.startsWith("mg:")) {
    return mgName(state, scope.slice(3));
  }
  return scope.slice(4);
}

/** Every scope a subscription inherits from: itself, its management groups, then the root. */
export function ancestorScopes(state: LandingZoneState, subscription: string): Scope[] {
  const sub = findSubscription(state, subscription);
  if (!sub) {
    return [];
  }
  const scopes: Scope[] = [subScope(sub.name)];
  let current: string | null = sub.parentId;
  while (current) {
    scopes.push(mgScope(current));
    current = findGroup(state, current)?.parentId ?? null;
  }
  return scopes;
}

function depthOf(state: LandingZoneState, id: string): number {
  let depth = 0;
  let current = findGroup(state, id);
  while (current?.parentId) {
    depth += 1;
    current = findGroup(state, current.parentId);
  }
  return depth;
}

/** Scopes for selects: management groups in hierarchy order, then subscriptions. */
export function allScopes(state: LandingZoneState): Array<{ value: Scope; label: string }> {
  return [
    ...state.managementGroups.map((group) => ({ value: mgScope(group.id), label: `${group.displayName} (management group)` })),
    ...state.subscriptions.map((sub) => ({ value: subScope(sub.name), label: `${sub.name} (subscription)` })),
  ];
}

/* ---------------------------------------------------------------------- */
/* Task 1: management groups                                              */
/* ---------------------------------------------------------------------- */

export interface CreateManagementGroupInput {
  id: string;
  displayName: string;
  parentId: string;
}

export function validateCreateManagementGroup(state: LandingZoneState, input: CreateManagementGroupInput): string | null {
  const id = input.id.trim();
  if (!id) {
    return "Enter a management group ID. The ID is used in scopes and policy assignments and can't be changed later.";
  }
  if (id.length > 90) {
    return "The management group ID can be at most 90 characters.";
  }
  if (!/^[A-Za-z0-9\-_.()]+$/.test(id) || id.endsWith(".")) {
    return "The management group ID can only use letters, numbers, hyphens, underscores, periods and parentheses, and can't end with a period.";
  }
  if (state.managementGroups.some((group) => group.id.toLowerCase() === id.toLowerCase())) {
    return `The management group ID '${id}' is already in use. IDs must be unique in the tenant.`;
  }
  const parent = findGroup(state, input.parentId);
  if (!parent) {
    return "Choose a parent management group.";
  }
  if (depthOf(state, parent.id) >= 6) {
    return "A management group tree supports up to six levels of depth below the root. Choose a parent higher in the tree.";
  }
  return null;
}

export function createManagementGroup(state: LandingZoneState, input: CreateManagementGroupInput, now: string): SimResult {
  const error = validateCreateManagementGroup(state, input);
  if (error) {
    return fail(error);
  }
  const id = input.id.trim();
  const group: ManagementGroup = { id, displayName: input.displayName.trim() || id, parentId: input.parentId, createdAt: now };
  return ok({ ...state, managementGroups: [...state.managementGroups, group] });
}

export function moveSubscription(state: LandingZoneState, subscription: string, parentId: string): SimResult {
  const sub = findSubscription(state, subscription);
  if (!sub) {
    return fail(`Subscription ${subscription} was not found.`);
  }
  const parent = findGroup(state, parentId);
  if (!parent) {
    return fail("Choose the management group to move the subscription to.");
  }
  if (sub.parentId === parentId) {
    return fail(`${sub.name} is already in ${parent.displayName}. Choose a different parent management group.`);
  }
  return ok({
    ...state,
    subscriptions: state.subscriptions.map((item) => (item.name === sub.name ? { ...item, parentId } : item)),
  });
}

const EXPECTED_PARENTS: Record<SubscriptionName, string> = {
  "platform-prod": LAB_GROUPS.platform,
  "app-prod": LAB_GROUPS.landingZones,
  "app-dev": LAB_GROUPS.landingZones,
};

function structureProblem(state: LandingZoneState): string | null {
  for (const id of Object.values(LAB_GROUPS)) {
    const group = findGroup(state, id);
    if (!group) {
      return `Create the ${id} management group under ${TENANT_ROOT_NAME} (Create management group).`;
    }
    if (group.parentId !== TENANT_ID) {
      return `${id} sits under ${mgName(state, group.parentId ?? "")}. Platform, LandingZones and Sandbox should all be direct children of ${TENANT_ROOT_NAME}.`;
    }
  }
  for (const sub of state.subscriptions) {
    const want = EXPECTED_PARENTS[sub.name];
    if (sub.parentId !== want) {
      const why =
        sub.name === "platform-prod"
          ? "Shared platform services (logging, security) live under Platform."
          : sub.name === "app-dev" && sub.parentId === LAB_GROUPS.sandbox
            ? "Sandbox is for throwaway experiments. app-dev runs the real app, so it belongs in LandingZones with the same guardrails as production."
            : "Application workloads live under LandingZones so they inherit its guardrails.";
      return `Move ${sub.name} from ${mgName(state, sub.parentId)} to ${want}. ${why}`;
    }
  }
  return null;
}

/* ---------------------------------------------------------------------- */
/* Task 2: logs and security                                              */
/* ---------------------------------------------------------------------- */

export interface CreateWorkspaceInput {
  subscription: string;
  resourceGroup: string;
  name: string;
  location: string;
}

export const defaultWorkspaceInput = (): CreateWorkspaceInput => ({
  subscription: "platform-prod",
  resourceGroup: "rg-platform-management",
  name: "",
  location: "eastus",
});

export function validateCreateWorkspace(state: LandingZoneState, input: CreateWorkspaceInput): string | null {
  if (!findSubscription(state, input.subscription)) {
    return "Choose a subscription for the workspace.";
  }
  const rg = input.resourceGroup.trim();
  if (!rg) {
    return "Enter a resource group name for the workspace.";
  }
  if (!/^[A-Za-z0-9\-_.()]{1,90}$/.test(rg) || rg.endsWith(".")) {
    return "Resource group names can use letters, numbers, hyphens, underscores, periods and parentheses (up to 90 characters).";
  }
  const name = input.name.trim();
  if (!name) {
    return "Enter a name for the Log Analytics workspace.";
  }
  if (name.length < 4 || name.length > 63 || !/^[A-Za-z0-9][A-Za-z0-9-]*[A-Za-z0-9]$/.test(name)) {
    return "The workspace name must be 4 to 63 characters, use only letters, numbers and hyphens, and start and end with a letter or number.";
  }
  if (state.workspaces.some((ws) => ws.name.toLowerCase() === name.toLowerCase())) {
    return `A workspace named ${name} already exists in this resource group.`;
  }
  if (!LOCATIONS.some((item) => item.value === input.location)) {
    return "Choose a region for the workspace.";
  }
  return null;
}

export function createWorkspace(state: LandingZoneState, input: CreateWorkspaceInput, now: string): SimResult {
  const error = validateCreateWorkspace(state, input);
  if (error) {
    return fail(error);
  }
  const name = input.name.trim();
  const workspace: Workspace = {
    name,
    subscription: input.subscription as SubscriptionName,
    resourceGroup: input.resourceGroup.trim(),
    location: input.location,
    retentionDays: 30,
    workspaceId: fakeGuid(`${name}-${state.counter}`),
    createdAt: now,
  };
  return ok({ ...state, workspaces: [...state.workspaces, workspace], counter: state.counter + 1 });
}

export interface DiagnosticSettingInput {
  subscription: string;
  name: string;
  categories: LogCategory[];
  sendToWorkspace: boolean;
  workspace: string;
}

export function validateDiagnosticSetting(state: LandingZoneState, input: DiagnosticSettingInput): string | null {
  if (!findSubscription(state, input.subscription)) {
    return "Choose the subscription whose Activity Log you want to export.";
  }
  const name = input.name.trim();
  if (!name) {
    return "Enter a diagnostic setting name.";
  }
  if (!/^[A-Za-z0-9\-_ ]{1,64}$/.test(name)) {
    return "The diagnostic setting name can use letters, numbers, spaces, hyphens and underscores (up to 64 characters).";
  }
  if (input.categories.length === 0) {
    return "Select at least one log category. Without categories, the setting sends nothing.";
  }
  if (!input.sendToWorkspace) {
    return "Select at least one destination. Choose Send to Log Analytics workspace so the logs land in one place you can query.";
  }
  if (!findWorkspace(state, input.workspace)) {
    return state.workspaces.length === 0
      ? "There is no Log Analytics workspace yet. Create one under Log Analytics workspaces first."
      : "Choose the Log Analytics workspace to send the logs to.";
  }
  const others = state.diagnosticSettings.filter((item) => item.subscription === input.subscription && item.name !== name);
  if (!state.diagnosticSettings.some((item) => item.subscription === input.subscription && item.name === name) && others.length >= 5) {
    return "A subscription can have at most five diagnostic settings. Edit an existing setting instead.";
  }
  for (const other of others) {
    if (other.workspace === input.workspace) {
      const overlap = input.categories.find((category) => other.categories.includes(category));
      if (overlap) {
        return `The ${overlap} category is already sent to ${other.workspace} by the setting '${other.name}'. A category can go to each destination only once. Edit that setting instead.`;
      }
    }
  }
  return null;
}

/** Adds a subscription diagnostic setting, or updates the one with the same name. */
export function saveDiagnosticSetting(state: LandingZoneState, input: DiagnosticSettingInput): SimResult {
  const error = validateDiagnosticSetting(state, input);
  if (error) {
    return fail(error);
  }
  const name = input.name.trim();
  const setting: DiagnosticSetting = {
    name,
    subscription: input.subscription as SubscriptionName,
    categories: LOG_CATEGORIES.filter((category) => input.categories.includes(category)),
    workspace: input.workspace,
  };
  const exists = state.diagnosticSettings.some((item) => item.subscription === setting.subscription && item.name === name);
  return ok({
    ...state,
    diagnosticSettings: exists
      ? state.diagnosticSettings.map((item) => (item.subscription === setting.subscription && item.name === name ? setting : item))
      : [...state.diagnosticSettings, setting],
  });
}

export function deleteDiagnosticSetting(state: LandingZoneState, subscription: string, name: string): SimResult {
  if (!state.diagnosticSettings.some((item) => item.subscription === subscription && item.name === name)) {
    return fail(`Diagnostic setting ${name} was not found.`);
  }
  return ok({ ...state, diagnosticSettings: state.diagnosticSettings.filter((item) => !(item.subscription === subscription && item.name === name)) });
}

/** The categories a subscription sends to a workspace across all its settings. */
export function categoriesTo(state: LandingZoneState, subscription: string, workspace: string): LogCategory[] {
  const set = new Set<LogCategory>();
  for (const item of state.diagnosticSettings) {
    if (item.subscription === subscription && item.workspace === workspace) {
      item.categories.forEach((category) => set.add(category));
    }
  }
  return LOG_CATEGORIES.filter((category) => set.has(category));
}

export const isValidEmail = (value: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value.trim());

export interface DefenderInput {
  subscription: string;
  plans: Record<DefenderPlan, boolean>;
  email: string;
  notifyHigh: boolean;
}

export function validateDefender(state: LandingZoneState, input: DefenderInput): string | null {
  if (!findSubscription(state, input.subscription)) {
    return "Choose the subscription to protect.";
  }
  const anyOn = Object.values(input.plans).some(Boolean);
  if (!anyOn) {
    return "Turn on at least one Defender plan. With every plan off, the subscription only gets the free foundational CSPM.";
  }
  if (!input.email.trim()) {
    return "Enter a security contact email. Defender for Cloud sends alert notifications there, so a paid plan without a contact can go unnoticed.";
  }
  if (!isValidEmail(input.email)) {
    return `'${input.email.trim()}' is not a valid email address. Use a monitored mailbox like secops@contoso.com.`;
  }
  return null;
}

export function enableDefender(state: LandingZoneState, input: DefenderInput, now: string): SimResult {
  const error = validateDefender(state, input);
  if (error) {
    return fail(error);
  }
  const sub = input.subscription as SubscriptionName;
  return ok({
    ...state,
    defender: { ...state.defender, [sub]: { plans: { ...input.plans }, email: input.email.trim(), notifyHigh: input.notifyHigh, updatedAt: now } },
  });
}

export const planCount = (settings: DefenderSettings) => Object.values(settings.plans).filter(Boolean).length;

function securityProblem(state: LandingZoneState): string | null {
  const ws = findWorkspace(state, LAB_WORKSPACE);
  if (!ws) {
    return `Create the Log Analytics workspace ${LAB_WORKSPACE} in platform-prod (Monitor > Log Analytics workspaces).`;
  }
  if (ws.subscription !== "platform-prod") {
    return `${LAB_WORKSPACE} is in ${ws.subscription}. Central logs belong in the platform-prod subscription, managed by the platform team.`;
  }
  for (const sub of SUBSCRIPTION_NAMES) {
    const sent = categoriesTo(state, sub, LAB_WORKSPACE);
    const missing = REQUIRED_CATEGORIES.filter((category) => !sent.includes(category));
    if (missing.length > 0) {
      return `${sub} doesn't send ${missing.join(", ")} to ${LAB_WORKSPACE}. Add a diagnostic setting for ${sub} (Monitor > Diagnostic settings).`;
    }
  }
  for (const sub of DEFENDER_SUBSCRIPTIONS) {
    const settings = state.defender[sub];
    const missing = REQUIRED_PLANS.filter((plan) => !settings.plans[plan]);
    if (missing.length > 0) {
      const labels = missing.map((plan) => DEFENDER_PLANS.find((item) => item.id === plan)?.label ?? plan);
      return `Turn on ${labels.join(", ")} for ${sub} with Enable Defender for Cloud.`;
    }
    if (!isValidEmail(settings.email)) {
      return `Add a valid security contact email for ${sub} in Defender for Cloud.`;
    }
  }
  return null;
}

/* ---------------------------------------------------------------------- */
/* Task 3: groups and PIM                                                 */
/* ---------------------------------------------------------------------- */

export interface CreateGroupInput {
  type: GroupType;
  name: string;
  description: string;
  roleAssignable: boolean;
}

export function validateCreateGroup(state: LandingZoneState, input: CreateGroupInput): string | null {
  const name = input.name.trim();
  if (!name) {
    return "Enter a group name.";
  }
  if (name.length > 256) {
    return "The group name can be at most 256 characters.";
  }
  if (findEntraGroup(state, name)) {
    return `A group named ${name} already exists. Use a unique name so role assignments are easy to audit.`;
  }
  return null;
}

export function createGroup(state: LandingZoneState, input: CreateGroupInput): SimResult {
  const error = validateCreateGroup(state, input);
  if (error) {
    return fail(error);
  }
  const name = input.name.trim();
  const group: EntraGroup = {
    name,
    objectId: fakeGuid(`group-${name}-${state.counter}`),
    type: input.type,
    description: input.description.trim(),
    roleAssignable: input.roleAssignable,
  };
  return ok({ ...state, groups: [...state.groups, group], counter: state.counter + 1 });
}

export const principalOptions = (state: LandingZoneState) => [...state.groups.map((group) => group.name), ...USERS];

export interface RoleAssignmentInput {
  scope: Scope;
  role: AzureRole;
  principal: string;
  type: "Eligible" | "Active";
  permanent: boolean;
  duration: string;
  maxHours: string;
  requireMfa: boolean;
  requireApproval: boolean;
  approver: string;
}

export const DURATIONS = ["1 month", "3 months", "6 months", "1 year"];

export const defaultRoleAssignmentInput = (type: "Eligible" | "Active"): RoleAssignmentInput => ({
  scope: "",
  role: type === "Eligible" ? "Contributor" : "Reader",
  principal: "",
  type,
  permanent: false,
  duration: "1 year",
  maxHours: "8",
  requireMfa: false,
  requireApproval: false,
  approver: "",
});

export function validateRoleAssignment(state: LandingZoneState, input: RoleAssignmentInput): string | null {
  if (!scopeExists(state, input.scope)) {
    return "Choose the resource (scope) for the assignment: a management group or a subscription.";
  }
  if (!AZURE_ROLES.includes(input.role)) {
    return "Choose a role.";
  }
  if (!principalOptions(state).includes(input.principal)) {
    return "Select a member: the group or user who gets the role.";
  }
  if (
    state.roleAssignments.some(
      (item) => item.principal === input.principal && item.role === input.role && item.scope === input.scope && item.type === input.type,
    )
  ) {
    return `${input.principal} already has an ${input.type.toLowerCase()} ${input.role} assignment at ${scopeLabel(state, input.scope)}.`;
  }
  if (!input.permanent && !DURATIONS.includes(input.duration)) {
    return "Choose how long the assignment lasts, or select the permanent option.";
  }
  if (input.type === "Eligible") {
    const hours = Number(input.maxHours);
    if (!/^\d+(\.5)?$/.test(input.maxHours.trim()) || hours < 1 || hours > 24) {
      return "Activation maximum duration must be a number of hours from 1 to 24.";
    }
    if (input.requireApproval && !input.approver) {
      return "Require approval to activate is on, so select at least one approver.";
    }
    if (input.requireApproval && input.approver === input.principal) {
      return `${input.principal} can't approve its own activation. Choose an approver outside the group, like ${SECURITY_LEADS}.`;
    }
    if (input.requireApproval && !principalOptions(state).includes(input.approver)) {
      return "The approver must be a user or group in your directory.";
    }
  }
  return null;
}

export function createRoleAssignment(state: LandingZoneState, input: RoleAssignmentInput, now: string): SimResult {
  const error = validateRoleAssignment(state, input);
  if (error) {
    return fail(error);
  }
  const assignment: RoleAssignment = {
    id: `ra-${state.counter}`,
    principal: input.principal,
    principalType: USERS.includes(input.principal as (typeof USERS)[number]) ? "User" : "Group",
    role: input.role,
    scope: input.scope,
    type: input.type,
    permanent: input.permanent,
    duration: input.permanent ? null : input.duration,
    activation:
      input.type === "Eligible"
        ? {
            maxHours: Number(input.maxHours),
            requireMfa: input.requireMfa,
            requireApproval: input.requireApproval,
            approver: input.requireApproval ? input.approver : null,
          }
        : null,
    createdAt: now,
  };
  return ok({ ...state, roleAssignments: [...state.roleAssignments, assignment], counter: state.counter + 1 });
}

export function removeRoleAssignment(state: LandingZoneState, id: string): SimResult {
  if (!state.roleAssignments.some((item) => item.id === id)) {
    return fail("That role assignment no longer exists.");
  }
  return ok({ ...state, roleAssignments: state.roleAssignments.filter((item) => item.id !== id) });
}

const LZ_SCOPE = mgScope(LAB_GROUPS.landingZones);

function eligibleAdmin(state: LandingZoneState) {
  return state.roleAssignments.find(
    (item) => item.principal === PLATFORM_ADMINS && item.role === "Contributor" && item.scope === LZ_SCOPE && item.type === "Eligible",
  );
}

function accessProblem(state: LandingZoneState): string | null {
  for (const name of [PLATFORM_ADMINS, AUDITORS]) {
    const group = findEntraGroup(state, name);
    if (!group) {
      return `Create the ${name} group in Microsoft Entra ID (Groups > New group).`;
    }
    if (group.type !== "Security") {
      return `${name} is a Microsoft 365 group. Use a Security group for access control; Microsoft 365 groups are for collaboration (mailbox, Teams).`;
    }
  }
  if (!findGroup(state, LAB_GROUPS.landingZones)) {
    return `Create ${LAB_GROUPS.landingZones} first so access can be scoped to it.`;
  }
  const eligible = eligibleAdmin(state);
  if (!eligible || !eligible.activation) {
    return `In PIM, choose Create eligible assignment: Contributor for ${PLATFORM_ADMINS} on ${LAB_GROUPS.landingZones}.`;
  }
  if (eligible.activation.maxHours > MAX_ACTIVATION_HOURS) {
    return `The eligible Contributor activation lasts up to ${eligible.activation.maxHours} hours. Keep it at ${MAX_ACTIVATION_HOURS} hours or less so elevated access expires the same working day. Remove it and create it again.`;
  }
  if (!eligible.activation.requireApproval || !eligible.activation.requireMfa) {
    return "The eligible Contributor assignment must require both MFA and approval on activation. Remove it and create it again with both options on.";
  }
  const standing = state.roleAssignments.find(
    (item) => item.principal === PLATFORM_ADMINS && item.type === "Active" && (item.role === "Owner" || item.role === "Contributor"),
  );
  if (standing) {
    return `${PLATFORM_ADMINS} also has an active ${standing.role} assignment at ${scopeLabel(state, standing.scope)}. That is standing access; remove it so the group must activate through PIM.`;
  }
  const reader = state.roleAssignments.find(
    (item) => item.principal === AUDITORS && item.role === "Reader" && item.scope === LZ_SCOPE && item.type === "Active",
  );
  if (!reader) {
    return `Give ${AUDITORS} an active Reader assignment on ${LAB_GROUPS.landingZones} (PIM > Add active assignment).`;
  }
  const auditorWrite = state.roleAssignments.find((item) => item.principal === AUDITORS && item.role !== "Reader");
  if (auditorWrite) {
    return `${AUDITORS} has ${auditorWrite.role} at ${scopeLabel(state, auditorWrite.scope)}. Auditors only need Reader; remove the extra assignment.`;
  }
  const owner = state.roleAssignments.find((item) => item.role === "Owner" && item.type === "Active" && item.scope === ROOT_SCOPE);
  if (owner) {
    return `${owner.principal} still has a standing Owner assignment at ${TENANT_ROOT_NAME}. Remove it in PIM (Active assignments).`;
  }
  return null;
}

/* ---------------------------------------------------------------------- */
/* Task 4: Azure Policy                                                   */
/* ---------------------------------------------------------------------- */

export interface AssignPolicyInput {
  scope: Scope;
  definition: PolicyDefinitionId | "";
  name: string;
  enforcement: "Enabled" | "Disabled";
  effect: PolicyEffect;
  locations: string[];
  workspace: string;
  createIdentity: boolean;
  identityLocation: string;
  nonComplianceMessage: string;
}

export const defaultAssignPolicyInput = (): AssignPolicyInput => ({
  scope: "",
  definition: "",
  name: "",
  enforcement: "Enabled",
  effect: "Deny",
  locations: [],
  workspace: "",
  createIdentity: false,
  identityLocation: "eastus",
  nonComplianceMessage: "",
});

export function validateAssignPolicyBasics(state: LandingZoneState, input: AssignPolicyInput): string | null {
  if (!scopeExists(state, input.scope)) {
    return "Choose a scope: the management group or subscription the policy applies to.";
  }
  const definition = findDefinition(input.definition);
  if (!definition) {
    return "Choose a policy definition.";
  }
  if (!definition.inLab) {
    return `${definition.displayName} is not part of this lab. Choose one of the four guardrail policies.`;
  }
  const name = input.name.trim();
  if (!name) {
    return "Enter an assignment name.";
  }
  if (name.length > 128) {
    return "The assignment name can be at most 128 characters.";
  }
  const duplicate = state.policyAssignments.find((item) => item.definition === definition.id && item.scope === input.scope);
  if (duplicate) {
    return `${definition.displayName} is already assigned at ${scopeLabel(state, input.scope)} as '${duplicate.name}'. Delete that assignment before adding it again.`;
  }
  return null;
}

export function validateAssignPolicyParameters(state: LandingZoneState, input: AssignPolicyInput): string | null {
  const definition = findDefinition(input.definition);
  if (!definition) {
    return "Choose a policy definition on the Basics tab.";
  }
  if (!definition.effects.includes(input.effect)) {
    return `${definition.displayName} supports these effects: ${definition.effects.join(", ")}.`;
  }
  if (definition.id === "allowed-locations" && input.locations.length === 0) {
    return "Select at least one allowed location. With an empty list, every deployment in scope would be denied.";
  }
  if (definition.id === "deploy-kv-diagnostics" && !findWorkspace(state, input.workspace)) {
    return "Choose the Log Analytics workspace the diagnostic settings should send logs to.";
  }
  return null;
}

export function validateAssignPolicyRemediation(input: AssignPolicyInput): string | null {
  if (input.effect === "DeployIfNotExists" && !input.createIdentity) {
    return "This policy uses the deployIfNotExists effect, so it needs a managed identity. Select Create a Managed Identity (system assigned) so Azure Policy can deploy the diagnostic settings during remediation.";
  }
  if (input.createIdentity && !LOCATIONS.some((item) => item.value === input.identityLocation)) {
    return "Choose a location for the system-assigned managed identity.";
  }
  return null;
}

export function validateAssignPolicy(state: LandingZoneState, input: AssignPolicyInput): string | null {
  return validateAssignPolicyBasics(state, input) ?? validateAssignPolicyParameters(state, input) ?? validateAssignPolicyRemediation(input);
}

export function assignPolicy(state: LandingZoneState, input: AssignPolicyInput, now: string): SimResult {
  const error = validateAssignPolicy(state, input);
  if (error) {
    return fail(error);
  }
  const definition = findDefinition(input.definition)!;
  const assignment: PolicyAssignment = {
    id: `pa-${state.counter}`,
    name: input.name.trim(),
    definition: definition.id,
    scope: input.scope,
    effect: input.effect,
    enforcement: input.enforcement,
    locations: definition.id === "allowed-locations" ? LOCATIONS.map((item) => item.value).filter((value) => input.locations.includes(value)) : [],
    workspace: definition.id === "deploy-kv-diagnostics" ? input.workspace : null,
    identity: input.createIdentity
      ? { type: "SystemAssigned", location: input.identityLocation, principalId: fakeGuid(`mi-${input.name}-${state.counter}`) }
      : { type: "None", location: null, principalId: null },
    nonComplianceMessage: input.nonComplianceMessage.trim(),
    createdAt: now,
  };
  return ok({ ...state, policyAssignments: [...state.policyAssignments, assignment], counter: state.counter + 1 });
}

export function deletePolicyAssignment(state: LandingZoneState, id: string): SimResult {
  if (!state.policyAssignments.some((item) => item.id === id)) {
    return fail("That policy assignment no longer exists.");
  }
  return ok({ ...state, policyAssignments: state.policyAssignments.filter((item) => item.id !== id) });
}

export const sameSet = (a: string[], b: string[]) => a.length === b.length && a.every((item) => b.includes(item));

function guardrailProblem(state: LandingZoneState): string | null {
  if (!findGroup(state, LAB_GROUPS.landingZones)) {
    return `Create ${LAB_GROUPS.landingZones} first; the guardrails are assigned there.`;
  }
  const at = (id: PolicyDefinitionId) => state.policyAssignments.find((item) => item.definition === id && item.scope === LZ_SCOPE);
  for (const id of REQUIRED_POLICIES) {
    const assignment = at(id);
    const definition = findDefinition(id)!;
    if (!assignment) {
      return `Assign '${definition.displayName}' on ${LAB_GROUPS.landingZones} (Policy > Assignments > Assign policy).`;
    }
    if (assignment.enforcement !== "Enabled") {
      return `'${assignment.name}' has policy enforcement Disabled, so it never blocks or deploys anything. Delete it and assign it again with enforcement Enabled.`;
    }
    if (assignment.effect === "Disabled") {
      return `'${assignment.name}' uses the Disabled effect, so it is never evaluated. Delete it and assign it again.`;
    }
    if (id === "allowed-locations") {
      if (assignment.effect !== "Deny") {
        return `'${assignment.name}' uses ${assignment.effect}, which only reports. Use Deny so deployments to other regions are blocked.`;
      }
      if (!sameSet(assignment.locations, LAB_LOCATIONS)) {
        return `'${assignment.name}' allows ${assignment.locations.map(locationLabel).join(", ")}. The approved regions are exactly East US, West Europe and Southeast Asia.`;
      }
    }
    if (id === "deploy-kv-diagnostics") {
      if (assignment.effect !== "DeployIfNotExists") {
        return `'${assignment.name}' must use DeployIfNotExists so it can fix resources.`;
      }
      if (assignment.identity.type !== "SystemAssigned") {
        return `'${assignment.name}' has no managed identity, so remediation can't deploy anything.`;
      }
      if (assignment.workspace !== LAB_WORKSPACE) {
        return `'${assignment.name}' sends logs to ${assignment.workspace}. Point it at ${LAB_WORKSPACE}, the central workspace.`;
      }
    }
  }
  return null;
}

/* ---------------------------------------------------------------------- */
/* Evaluation                                                             */
/* ---------------------------------------------------------------------- */

/** The assignments that apply to a subscription through inheritance. */
export function effectiveAssignments(state: LandingZoneState, subscription: string): PolicyAssignment[] {
  const scopes = ancestorScopes(state, subscription);
  return state.policyAssignments.filter((item) => scopes.includes(item.scope));
}

type Candidate = Pick<LabResource, "name" | "type" | "location" | "httpsOnly" | "publicIp" | "diagnosticsWorkspace">;

/** null when the assignment doesn't apply to the resource. */
export function isCompliant(assignment: PolicyAssignment, resource: Candidate): boolean | null {
  if (assignment.effect === "Disabled") {
    return null;
  }
  switch (assignment.definition) {
    case "allowed-locations":
      return assignment.locations.includes(resource.location);
    case "storage-secure-transfer":
      return resource.type === "Storage account" ? Boolean(resource.httpsOnly) : null;
    case "nic-no-public-ip":
      return resource.type === "Network interface" ? !resource.publicIp : null;
    case "deploy-kv-diagnostics":
      return resource.type === "Key vault" ? Boolean(resource.diagnosticsWorkspace) : null;
    default:
      return null;
  }
}

export function evaluate(state: LandingZoneState): AssignmentResult[] {
  return state.policyAssignments.map((assignment) => {
    const evaluated: string[] = [];
    const noncompliant: string[] = [];
    for (const resource of state.resources) {
      if (!ancestorScopes(state, resource.subscription).includes(assignment.scope)) {
        continue;
      }
      const result = isCompliant(assignment, resource);
      if (result === null) {
        continue;
      }
      evaluated.push(resource.name);
      if (!result) {
        noncompliant.push(resource.name);
      }
    }
    return { assignmentId: assignment.id, evaluated, noncompliant };
  });
}

/** Simulated on-demand evaluation, like `az policy state trigger-scan`. */
export function runComplianceScan(state: LandingZoneState, now: string): SimResult {
  if (state.policyAssignments.length === 0) {
    return fail("There are no policy assignments yet. A compliance scan evaluates resources against assignments, so assign policies first.");
  }
  const results = evaluate(state);
  const found = results.flatMap((item) => item.noncompliant);
  const scan: ComplianceScan = { at: now, results, guardrailsReady: guardrailProblem(state) === null };
  return ok({
    ...state,
    scans: [...state.scans, scan],
    findingsSeen: [...new Set([...state.findingsSeen, ...found])],
  });
}

export const latestScan = (state: LandingZoneState): ComplianceScan | undefined => state.scans[state.scans.length - 1];

export function scanSummary(scan: ComplianceScan) {
  const evaluated = new Set(scan.results.flatMap((item) => item.evaluated));
  const noncompliant = new Set(scan.results.flatMap((item) => item.noncompliant));
  const total = evaluated.size;
  const compliant = total - noncompliant.size;
  return { total, compliant, noncompliant: noncompliant.size, percent: total === 0 ? 100 : Math.round((compliant / total) * 100) };
}

export function createRemediationTask(state: LandingZoneState, assignmentId: string, now: string): SimResult {
  const assignment = state.policyAssignments.find((item) => item.id === assignmentId);
  if (!assignment) {
    return fail("Choose the policy assignment to remediate.");
  }
  if (assignment.effect !== "DeployIfNotExists") {
    return fail(
      `'${assignment.name}' uses the ${assignment.effect} effect. Only deployIfNotExists and modify policies can be remediated by a task; fix those resources yourself.`,
    );
  }
  if (assignment.identity.type !== "SystemAssigned") {
    return fail(`'${assignment.name}' has no managed identity, so the remediation task has no permission to deploy.`);
  }
  const scan = latestScan(state);
  if (!scan) {
    return fail("Run a compliance scan first so the remediation task knows which resources are noncompliant.");
  }
  const flagged = scan.results.find((item) => item.assignmentId === assignment.id)?.noncompliant ?? [];
  const targets = flagged.filter((name) => {
    const resource = state.resources.find((item) => item.name === name);
    return resource ? isCompliant(assignment, resource) === false : false;
  });
  if (targets.length === 0) {
    return fail(`The last compliance scan found no noncompliant resources for '${assignment.name}'. Run a compliance scan again if you expect some.`);
  }
  const task: RemediationTask = {
    name: `${slug(assignment.name)}-remediation-${state.counter}`,
    assignmentId: assignment.id,
    status: "Succeeded",
    resources: targets,
    createdAt: now,
  };
  return ok({
    ...state,
    resources: state.resources.map((item) => (targets.includes(item.name) ? { ...item, diagnosticsWorkspace: assignment.workspace } : item)),
    remediations: [...state.remediations, task],
    counter: state.counter + 1,
  });
}

export function enableSecureTransfer(state: LandingZoneState, name: string): SimResult {
  const resource = state.resources.find((item) => item.name === name);
  if (!resource || resource.type !== "Storage account") {
    return fail(`Storage account ${name} was not found.`);
  }
  if (resource.httpsOnly) {
    return fail(`Secure transfer is already enabled on ${name}.`);
  }
  return ok({ ...state, resources: state.resources.map((item) => (item.name === name ? { ...item, httpsOnly: true } : item)) });
}

export function dissociatePublicIp(state: LandingZoneState, name: string): SimResult {
  const resource = state.resources.find((item) => item.name === name);
  if (!resource || resource.type !== "Network interface") {
    return fail(`Network interface ${name} was not found.`);
  }
  if (!resource.publicIp) {
    return fail(`${name} has no public IP address.`);
  }
  return ok({ ...state, resources: state.resources.map((item) => (item.name === name ? { ...item, publicIp: null } : item)) });
}

const TEST_CASES: Array<{ candidate: Candidate; subscription: SubscriptionName; description: string; expected: "Denied" | "Succeeded" }> = [
  {
    candidate: { name: "stnortheutest", type: "Storage account", location: "northeurope", httpsOnly: true },
    subscription: "app-prod",
    description: "Storage account in North Europe (app-prod)",
    expected: "Denied",
  },
  {
    candidate: { name: "nic-test-public", type: "Network interface", location: "eastus", publicIp: "pip-test-public" },
    subscription: "app-dev",
    description: "Network interface with a public IP (app-dev)",
    expected: "Denied",
  },
  {
    candidate: { name: "steastustest", type: "Storage account", location: "eastus", httpsOnly: true },
    subscription: "app-prod",
    description: "Storage account in East US with secure transfer (app-prod)",
    expected: "Succeeded",
  },
];

/** Simulated ARM deployments: Deny assignments with enforcement on block them. */
export function runDeploymentTest(state: LandingZoneState, now: string): SimResult {
  const cases: DeploymentCase[] = TEST_CASES.map((test) => {
    const blocking = effectiveAssignments(state, test.subscription).find(
      (assignment) => assignment.effect === "Deny" && assignment.enforcement === "Enabled" && isCompliant(assignment, test.candidate) === false,
    );
    return {
      name: test.candidate.name,
      description: test.description,
      expected: test.expected,
      outcome: blocking ? "Denied" : "Succeeded",
      message: blocking
        ? `RequestDisallowedByPolicy: Resource '${test.candidate.name}' was disallowed by policy '${blocking.name}' (${findDefinition(blocking.definition)?.displayName}).${blocking.nonComplianceMessage ? ` ${blocking.nonComplianceMessage}` : ""}`
        : "Deployment succeeded.",
    };
  });
  return ok({ ...state, deploymentTests: [...state.deploymentTests, { at: now, cases }] });
}

export const latestDeploymentTest = (state: LandingZoneState) => state.deploymentTests[state.deploymentTests.length - 1];
export const deploymentTestPassed = (run: DeploymentTestRun | undefined) => Boolean(run && run.cases.every((item) => item.outcome === item.expected));

function complianceProblem(state: LandingZoneState): string | null {
  if (state.scans.length === 0) {
    return "Open Policy > Compliance and choose Run compliance scan.";
  }
  const missingSeen = SEEDED_FINDINGS.filter((name) => !state.findingsSeen.includes(name));
  if (missingSeen.length > 0) {
    return `The scans haven't flagged ${missingSeen.join(", ")} yet. Finish the four guardrail assignments, then run the compliance scan again.`;
  }
  const dine = state.policyAssignments.find((item) => item.definition === "deploy-kv-diagnostics" && item.scope === LZ_SCOPE);
  if (!state.remediations.some((task) => task.assignmentId === dine?.id && task.resources.includes("kv-app-prod"))) {
    return "Create a remediation task for the deployIfNotExists diagnostics assignment (Policy > Remediation).";
  }
  const storage = state.resources.find((item) => item.name === "stapplogsprod");
  if (!storage?.httpsOnly) {
    return "stapplogsprod still allows HTTP. Enable secure transfer on it from the Compliance details.";
  }
  const nic = state.resources.find((item) => item.name === "nic-vm-dev-01");
  if (nic?.publicIp) {
    return "nic-vm-dev-01 still has a public IP. Dissociate it from the Compliance details.";
  }
  const scan = latestScan(state)!;
  if (!scan.guardrailsReady || scanSummary(scan).noncompliant > 0) {
    return "Run the compliance scan again to prove every resource in scope is compliant now.";
  }
  const test = latestDeploymentTest(state);
  if (!test) {
    return "Choose Deployment test (simulated) on the Compliance page.";
  }
  if (!deploymentTestPassed(test)) {
    const wrong = test.cases.find((item) => item.outcome !== item.expected)!;
    return `${wrong.description} was ${wrong.outcome.toLowerCase()} but should be ${wrong.expected.toLowerCase()}. Check the Deny assignments, then run the deployment test again.`;
  }
  return null;
}

/* ---------------------------------------------------------------------- */
/* Tasks and project                                                      */
/* ---------------------------------------------------------------------- */

export function landingZoneAzureTasks(state: LandingZoneState): LabTask[] {
  const checks = [
    {
      id: "create-structure",
      title: "Organize subscriptions with management groups",
      detail: `Create mg-platform, mg-landingzones and mg-sandbox under ${TENANT_ROOT_NAME}, then move platform-prod to mg-platform and app-prod and app-dev to mg-landingzones.`,
      problem: structureProblem(state),
    },
    {
      id: "centralize-security",
      title: "Centralize logs and security",
      detail: `Create ${LAB_WORKSPACE} in platform-prod, send each subscription's Administrative, Security, Policy, Alert and Recommendation logs to it, and enable Defender for Cloud plans on platform-prod and app-prod with a security contact.`,
      problem: securityProblem(state),
    },
    {
      id: "configure-access",
      title: "Secure privileged access",
      detail: `Create ${PLATFORM_ADMINS} and ${AUDITORS}, make ${PLATFORM_ADMINS} eligible for Contributor on mg-landingzones (8 hours max, approval and MFA), give ${AUDITORS} active Reader, and remove the standing Owner at the root.`,
      problem: accessProblem(state),
    },
    {
      id: "apply-guardrails",
      title: "Enforce Azure Policy",
      detail: "On mg-landingzones, assign Allowed locations (Deny), secure transfer for storage, no public IPs on network interfaces, and Key Vault diagnostic settings (deployIfNotExists with a managed identity).",
      problem: guardrailProblem(state),
    },
    {
      id: "verify-compliance",
      title: "Test and remediate compliance",
      detail: "Run a compliance scan, remediate the diagnostics finding with a task, fix the other two resources, scan again and run the deployment test.",
      problem: complianceProblem(state),
    },
  ];
  return checks.map(({ problem, ...task }) => ({ ...task, done: problem === null, hint: problem }));
}

export function landingZoneAzureProjectResources(state: LandingZoneState): ProjectResource[] {
  const childrenOf = (id: string) => {
    const subs = state.subscriptions.filter((sub) => sub.parentId === id).map((sub) => sub.name);
    return subs.length > 0 ? ` (${subs.join(", ")})` : "";
  };
  const groups = state.managementGroups
    .filter((group) => group.parentId === TENANT_ID)
    .map((group) => `${group.id}${childrenOf(group.id)}`)
    .join(", ");
  const ws = findWorkspace(state, LAB_WORKSPACE);
  const exported = SUBSCRIPTION_NAMES.filter((sub) => REQUIRED_CATEGORIES.every((category) => categoriesTo(state, sub, LAB_WORKSPACE).includes(category)));
  const protectedSubs = SUBSCRIPTION_NAMES.filter((sub) => planCount(state.defender[sub]) > 0).map((sub) => {
    const plans = DEFENDER_PLANS.filter((plan) => state.defender[sub].plans[plan.id]).map((plan) => plan.label);
    return `${sub} (${plans.join(", ")})`;
  });
  const contact = state.defender["platform-prod"].email || state.defender["app-prod"].email;
  const eligible = eligibleAdmin(state);
  const reader = state.roleAssignments.find((item) => item.principal === AUDITORS && item.role === "Reader" && item.type === "Active");
  const ownerGone = !state.roleAssignments.some((item) => item.role === "Owner" && item.type === "Active" && item.scope === ROOT_SCOPE);
  const lzPolicies = state.policyAssignments.filter((item) => item.scope === LZ_SCOPE);
  const policyText = lzPolicies
    .map((item) => {
      const name = findDefinition(item.definition)?.displayName ?? item.definition;
      if (item.definition === "allowed-locations") {
        return `${name} (${item.effect}: ${item.locations.join(", ")})`;
      }
      if (item.definition === "deploy-kv-diagnostics") {
        return `${name} (${item.effect}, system-assigned identity, to ${item.workspace})`;
      }
      return `${name} (${item.effect})`;
    })
    .join("; ");
  const scan = latestScan(state);
  const summary = scan ? scanSummary(scan) : null;
  const test = latestDeploymentTest(state);
  return [
    { label: "Management groups", value: `${TENANT_ROOT_NAME} > ${groups || "no child groups"}` },
    {
      label: "Central logging",
      value: ws
        ? `${ws.name} in ${ws.subscription} (${locationLabel(ws.location)}, ${ws.retentionDays}-day retention); Activity Log from ${exported.length > 0 ? exported.join(", ") : "no subscriptions"}`
        : "No Log Analytics workspace",
    },
    {
      label: "Defender for Cloud",
      value: protectedSubs.length > 0 ? `${protectedSubs.join("; ")}; security contact ${contact || "not set"}` : "No paid plans enabled",
    },
    {
      label: "Privileged access",
      value: [
        eligible?.activation
          ? `${PLATFORM_ADMINS} eligible Contributor on ${scopeLabel(state, eligible.scope)} (max ${eligible.activation.maxHours} h${eligible.activation.requireApproval ? `, approval by ${eligible.activation.approver}` : ""}${eligible.activation.requireMfa ? ", MFA" : ""})`
          : `${PLATFORM_ADMINS} has no eligible assignment`,
        reader ? `${AUDITORS} active Reader on ${scopeLabel(state, reader.scope)}` : `${AUDITORS} has no Reader assignment`,
        ownerGone ? "standing root Owner removed" : "standing root Owner still present",
      ].join("; "),
    },
    { label: "Policy assignments", value: lzPolicies.length > 0 ? `${LAB_GROUPS.landingZones}: ${policyText}` : "None" },
    {
      label: "Compliance",
      value: summary
        ? `${summary.percent}% compliant (${summary.compliant} of ${summary.total} resources); remediation tasks: ${state.remediations.map((task) => `${task.name} fixed ${task.resources.join(", ")}`).join("; ") || "none"}`
        : "Not scanned",
    },
    {
      label: "Deployment test",
      value: test ? test.cases.map((item) => `${item.name} ${item.outcome.toLowerCase()}`).join(", ") : "Not run",
    },
  ];
}

/* ---------------------------------------------------------------------- */
/* Helpers                                                                */
/* ---------------------------------------------------------------------- */

function slug(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "assignment";
}

/** A stable, GUID-shaped id derived from a seed string. */
export function fakeGuid(seed: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let index = 0; index < seed.length; index += 1) {
    const code = seed.charCodeAt(index);
    h1 = Math.imul(h1 ^ code, 16777619) >>> 0;
    h2 = Math.imul(h2 + code, 2246822519) >>> 0;
  }
  const hex = (h1.toString(16).padStart(8, "0") + h2.toString(16).padStart(8, "0")).repeat(2);
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}
