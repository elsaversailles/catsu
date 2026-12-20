import { dyn } from "../labs/guide-text";
/**
 * A pure, in-memory model of the parts of Microsoft Entra ID and Azure RBAC
 * that Lab 2 (Azure) uses: security defaults, users, groups, role
 * assignments and Check access. Every action returns a new state or an error
 * message worded like the portal's.
 */

import type { LabTask } from "@/lib/labs/project";
import type { ProjectResource } from "@/lib/labs/types";

export const TENANT = {
  name: "Sandbox Tenant",
  id: "3c9e7b14-6a2f-4d8e-b5c1-0f9a2e6d7b43",
  domain: "sandboxlearner.onmicrosoft.com",
  license: "Microsoft Entra ID Free",
  country: "United States",
  dataLocation: "United States datacenters",
  notificationLanguage: "English",
};

export const SUBSCRIPTION_NAME = "Sandbox subscription";
export const SUBSCRIPTION_ID = "8f3c2a71-5d4e-4b9a-9c0f-2e6b1d7a4c58";
export const RESOURCE_GROUP = "rg-portfolio";
export const STORAGE_ACCOUNT = "stportfoliosite";
export const REGION = "East US";
export const LAB_ALIAS = "mia";
export const LAB_UPN = `${LAB_ALIAS}@${TENANT.domain}`;
export const ADMIN_UPN = `admin@${TENANT.domain}`;
/** The password the "Auto-generate password" option shows. */
export const AUTO_PASSWORD = "Kafo4829#Lumen";

export type ScopeKind = "subscription" | "resourceGroup" | "storage";

const SCOPE_RANK: Record<ScopeKind, number> = { subscription: 0, resourceGroup: 1, storage: 2 };

export function scopePath(scope: ScopeKind): string {
  const subscription = `/subscriptions/${SUBSCRIPTION_ID}`;
  const group = `${subscription}/resourceGroups/${RESOURCE_GROUP}`;
  if (scope === "subscription") return subscription;
  if (scope === "resourceGroup") return group;
  return `${group}/providers/Microsoft.Storage/storageAccounts/${STORAGE_ACCOUNT}`;
}

export function scopeName(scope: ScopeKind): string {
  return scope === "subscription" ? SUBSCRIPTION_NAME : scope === "resourceGroup" ? RESOURCE_GROUP : STORAGE_ACCOUNT;
}

/** True when an assignment made at `assigned` applies at `target` (same scope or inherited from a parent). */
export const appliesAt = (assigned: ScopeKind, target: ScopeKind) => SCOPE_RANK[assigned] <= SCOPE_RANK[target];

/** The Scope column on the Role assignments tab. */
export function scopeLabel(assigned: ScopeKind, viewing: ScopeKind): string {
  if (assigned === viewing) return "This resource";
  return assigned === "subscription" ? "Subscription (Inherited)" : "Resource group (Inherited)";
}

/* ---------------------------------------------------------------------- */
/* Roles                                                                  */
/* ---------------------------------------------------------------------- */

export interface RoleDefinition {
  name: string;
  description: string;
  category: string;
  privileged: boolean;
}

export const ROLES: RoleDefinition[] = [
  { name: "Reader", description: "View all resources, but does not allow you to make any changes.", category: "General", privileged: false },
  { name: "Storage Blob Data Reader", description: "Allows for read access to Azure Storage blob containers and data.", category: "Storage", privileged: false },
  { name: "Storage Blob Data Contributor", description: "Allows for read, write and delete access to Azure Storage blob containers and data.", category: "Storage", privileged: false },
  { name: "Storage Blob Data Owner", description: "Allows for full access to Azure Storage blob containers and data, including assigning POSIX access control.", category: "Storage", privileged: false },
  { name: "Storage Account Contributor", description: "Lets you manage storage accounts, including accessing storage account keys which provide full access to storage account data.", category: "Storage", privileged: false },
  { name: "Storage Queue Data Reader", description: "Allows for read access to Azure Storage queues and queue messages.", category: "Storage", privileged: false },
  { name: "Monitoring Reader", description: "Can read all monitoring data.", category: "Monitor", privileged: false },
  { name: "Owner", description: "Grants full access to manage all resources, including the ability to assign roles in Azure RBAC.", category: "General", privileged: true },
  { name: "Contributor", description: "Grants full access to manage all resources, but does not allow you to assign roles in Azure RBAC, manage assignments in Azure Blueprints, or share image galleries.", category: "General", privileged: true },
  { name: "User Access Administrator", description: "Lets you manage user access to Azure resources.", category: "General", privileged: true },
  { name: "Role Based Access Control Administrator", description: "Manage access to Azure resources by assigning roles using Azure RBAC. This role does not allow you to manage access using other ways, such as Azure Policy.", category: "General", privileged: true },
];

export const findRole = (name: string) => ROLES.find((role) => role.name === name);

/** Roles that let Mia read the website files. */
export const READ_ROLES = new Set(["Storage Blob Data Reader", "Reader"]);
/** Roles that allow more than reading. */
export const BROAD_ROLES = new Set([
  "Owner",
  "Contributor",
  "User Access Administrator",
  "Role Based Access Control Administrator",
  "Storage Blob Data Contributor",
  "Storage Blob Data Owner",
  "Storage Account Contributor",
]);

/* ---------------------------------------------------------------------- */
/* State                                                                  */
/* ---------------------------------------------------------------------- */

export type DisableReason =
  | "conditional-access"
  | "conditional-access-soon"
  | "too-many-prompts"
  | "app-issues"
  | "other";

export const DISABLE_REASONS: Array<{ value: DisableReason; label: string }> = [
  { value: "conditional-access", label: "My organization is using Conditional Access" },
  { value: "conditional-access-soon", label: "My organization plans to use Conditional Access soon" },
  { value: "too-many-prompts", label: "My users are getting too many sign-in challenges" },
  { value: "app-issues", label: "My organization can't use apps or devices that need legacy authentication" },
  { value: "other", label: "Other" },
];

export interface EntraUser {
  id: string;
  upn: string;
  displayName: string;
  mailNickname: string;
  accountEnabled: boolean;
  userType: "Member";
  firstName: string;
  lastName: string;
  jobTitle: string;
  department: string;
  usageLocation: string;
  createdAt: string;
}

export type GroupType = "Security" | "Microsoft 365";

export interface EntraGroup {
  id: string;
  name: string;
  description: string;
  type: GroupType;
  email: string | null;
  rolesAssignable: boolean;
  owners: string[];
  members: string[];
  createdAt: string;
}

export interface RoleAssignment {
  id: string;
  role: string;
  principalId: string;
  scope: ScopeKind;
  description: string;
  createdAt: string;
}

export interface EntraState {
  securityDefaults: { enabled: boolean; reason: DisableReason | null };
  users: EntraUser[];
  groups: EntraGroup[];
  assignments: RoleAssignment[];
  checkAccess: { principalId: string; scope: ScopeKind; checkedAt: string } | null;
  nextId: number;
}

export type EntraResult = { ok: true; state: EntraState } | { ok: false; error: string };

const ok = (state: EntraState): EntraResult => ({ ok: true, state });
const fail = (error: string): EntraResult => ({ ok: false, error });

/** A deterministic GUID-shaped object ID. */
export function objectId(seed: number): string {
  let value = (Math.imul(seed + 7, 2654435761) >>> 0) ^ 0x5bd1e995;
  let hex = "";
  while (hex.length < 32) {
    value = (Math.imul(value, 1664525) + 1013904223) >>> 0;
    hex += value.toString(16).padStart(8, "0");
  }
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

const CREATED = "2026-01-05T09:00:00.000Z";

export function createInitialEntraState(): EntraState {
  const admin: EntraUser = {
    id: objectId(1),
    upn: ADMIN_UPN,
    displayName: "Sandbox Learner",
    mailNickname: "admin",
    accountEnabled: true,
    userType: "Member",
    firstName: "Sandbox",
    lastName: "Learner",
    jobTitle: "",
    department: "",
    usageLocation: "United States",
    createdAt: CREATED,
  };
  return {
    securityDefaults: { enabled: false, reason: null },
    users: [admin],
    groups: [],
    assignments: [
      { id: objectId(2), role: "Owner", principalId: admin.id, scope: "subscription", description: "", createdAt: CREATED },
    ],
    checkAccess: null,
    nextId: 3,
  };
}

export const findUser = (state: EntraState, id: string) => state.users.find((user) => user.id === id);
export const findUserByUpn = (state: EntraState, upn: string) =>
  state.users.find((user) => user.upn.toLowerCase() === upn.trim().toLowerCase());
export const findGroup = (state: EntraState, id: string) => state.groups.find((group) => group.id === id);

export interface Principal {
  id: string;
  name: string;
  detail: string;
  type: "User" | "Group";
}

export function findPrincipal(state: EntraState, id: string): Principal | undefined {
  const user = findUser(state, id);
  if (user) return { id, name: user.displayName, detail: user.upn, type: "User" };
  const group = findGroup(state, id);
  if (group) return { id, name: group.name, detail: `${group.type} group`, type: "Group" };
  return undefined;
}

export function allPrincipals(state: EntraState): Principal[] {
  return [...state.users.map((user) => user.id), ...state.groups.map((group) => group.id)].map(
    (id) => findPrincipal(state, id)!,
  );
}

/* ---------------------------------------------------------------------- */
/* Security defaults                                                      */
/* ---------------------------------------------------------------------- */

export function setSecurityDefaults(state: EntraState, enabled: boolean, reason: DisableReason | null): EntraResult {
  if (enabled) {
    return ok({ ...state, securityDefaults: { enabled: true, reason: null } });
  }
  if (state.securityDefaults.enabled && !reason) {
    return fail("Select a reason for disabling security defaults.");
  }
  return ok({ ...state, securityDefaults: { enabled: false, reason: reason ?? state.securityDefaults.reason } });
}

/* ---------------------------------------------------------------------- */
/* Users                                                                  */
/* ---------------------------------------------------------------------- */

export interface CreateUserInput {
  alias: string;
  domain: string;
  deriveMailNickname: boolean;
  mailNickname: string;
  displayName: string;
  autoPassword: boolean;
  password: string;
  accountEnabled: boolean;
  firstName: string;
  lastName: string;
  jobTitle: string;
  department: string;
  usageLocation: string;
  groups: string[];
}

export type UserField = "alias" | "mailNickname" | "displayName" | "password";

const ALIAS_PATTERN = /^[A-Za-z0-9'._!#^~-]+$/;
const ALIAS_MESSAGE =
  "The user principal name can contain letters (A-Z, a-z), numbers (0-9) and these characters: ' . - _ ! # ^ ~. It can't start or end with a period.";

function aliasError(value: string, label: string): string | null {
  if (!value) return "This field is required.";
  if (value.length > 64) return `The ${label} can have up to 64 characters.`;
  if (!ALIAS_PATTERN.test(value) || value.startsWith(".") || value.endsWith(".") || value.includes("..")) {
    return label === "user principal name"
      ? ALIAS_MESSAGE
      : "The mail nickname can contain letters, numbers and these characters: ' . - _ ! # ^ ~.";
  }
  return null;
}

export function checkUserPassword(password: string): string | null {
  const kinds = [/[A-Z]/, /[a-z]/, /\d/, /[^A-Za-z0-9]/].filter((pattern) => pattern.test(password)).length;
  if (password.length < 8 || password.length > 256 || kinds < 3) {
    return "The password must have 8 to 256 characters and use three of these: uppercase letters, lowercase letters, numbers and symbols.";
  }
  return null;
}

/** Field errors on the Basics tab, like the portal's inline validation. */
export function validateCreateUser(input: CreateUserInput): Partial<Record<UserField, string>> {
  const errors: Partial<Record<UserField, string>> = {};
  const alias = aliasError(input.alias.trim(), "user principal name");
  if (alias) errors.alias = alias;
  if (!input.deriveMailNickname) {
    const nickname = aliasError(input.mailNickname.trim(), "mail nickname");
    if (nickname) errors.mailNickname = nickname;
  }
  if (!input.displayName.trim()) {
    errors.displayName = "This field is required.";
  } else if (input.displayName.trim().length > 256) {
    errors.displayName = "The display name can have up to 256 characters.";
  }
  if (!input.autoPassword) {
    const password = checkUserPassword(input.password);
    if (password) errors.password = password;
  }
  return errors;
}

export function createUser(state: EntraState, input: CreateUserInput, now: string): EntraResult {
  const errors = validateCreateUser(input);
  const first = Object.values(errors)[0];
  if (first) {
    return fail(first);
  }
  if (input.domain !== TENANT.domain) {
    return fail("Choose a verified domain for this tenant.");
  }
  const alias = input.alias.trim();
  const upn = `${alias}@${input.domain}`;
  if (findUserByUpn(state, upn)) {
    return fail("Another object with the same value for property userPrincipalName already exists.");
  }
  const user: EntraUser = {
    id: objectId(state.nextId),
    upn,
    displayName: input.displayName.trim(),
    mailNickname: input.deriveMailNickname ? alias : input.mailNickname.trim(),
    accountEnabled: input.accountEnabled,
    userType: "Member",
    firstName: input.firstName.trim(),
    lastName: input.lastName.trim(),
    jobTitle: input.jobTitle.trim(),
    department: input.department.trim(),
    usageLocation: input.usageLocation,
    createdAt: now,
  };
  return ok({
    ...state,
    nextId: state.nextId + 1,
    users: [...state.users, user],
    groups: state.groups.map((group) =>
      input.groups.includes(group.id) ? { ...group, members: [...group.members, user.id] } : group,
    ),
  });
}

export function deleteUsers(state: EntraState, ids: string[]): EntraResult {
  if (ids.length === 0) {
    return fail("Select at least one user.");
  }
  const admin = findUserByUpn(state, ADMIN_UPN);
  if (admin && ids.includes(admin.id)) {
    return fail("You can't delete your own account.");
  }
  const gone = new Set(ids);
  return ok({
    ...state,
    users: state.users.filter((user) => !gone.has(user.id)),
    groups: state.groups.map((group) => ({
      ...group,
      members: group.members.filter((id) => !gone.has(id)),
      owners: group.owners.filter((id) => !gone.has(id)),
    })),
    assignments: state.assignments.filter((assignment) => !gone.has(assignment.principalId)),
    checkAccess: state.checkAccess && gone.has(state.checkAccess.principalId) ? null : state.checkAccess,
  });
}

/* ---------------------------------------------------------------------- */
/* Groups                                                                 */
/* ---------------------------------------------------------------------- */

export interface NewGroupInput {
  type: GroupType;
  name: string;
  email: string;
  description: string;
  rolesAssignable: boolean;
  owners: string[];
  members: string[];
}

export function validateNewGroup(state: EntraState, input: NewGroupInput): { name?: string; email?: string } {
  const errors: { name?: string; email?: string } = {};
  const name = input.name.trim();
  if (!name) {
    errors.name = "This field is required.";
  } else if (name.length > 256) {
    errors.name = "The group name can have up to 256 characters.";
  }
  if (input.type === "Microsoft 365") {
    const email = input.email.trim();
    if (!email) {
      errors.email = "This field is required.";
    } else if (!/^[A-Za-z0-9._-]+$/.test(email) || email.length > 64) {
      errors.email = "The group email address can contain letters, numbers, periods, hyphens and underscores.";
    } else if (state.groups.some((group) => group.email?.toLowerCase() === email.toLowerCase())) {
      errors.email = "Another object with the same value for property mailNickname already exists.";
    }
  }
  return errors;
}

/** Suggests a mail nickname from a group name, like the portal does. */
export const suggestGroupEmail = (name: string) => name.trim().replace(/[^A-Za-z0-9._-]+/g, "").slice(0, 64);

export function createGroup(state: EntraState, input: NewGroupInput, now: string): EntraResult {
  const errors = validateNewGroup(state, input);
  const first = errors.name ?? errors.email;
  if (first) {
    return fail(first);
  }
  const known = (ids: string[]) => [...new Set(ids)].filter((id) => findUser(state, id));
  const group: EntraGroup = {
    id: objectId(state.nextId),
    name: input.name.trim(),
    description: input.description.trim(),
    type: input.type,
    email: input.type === "Microsoft 365" ? `${input.email.trim()}@${TENANT.domain}` : null,
    rolesAssignable: input.rolesAssignable,
    owners: known(input.owners),
    members: known(input.members),
    createdAt: now,
  };
  return ok({ ...state, nextId: state.nextId + 1, groups: [...state.groups, group] });
}

export function addGroupMembers(state: EntraState, groupId: string, userIds: string[]): EntraResult {
  const group = findGroup(state, groupId);
  if (!group) {
    return fail("The group no longer exists.");
  }
  if (userIds.length === 0) {
    return fail("Select at least one member.");
  }
  const members = [...new Set([...group.members, ...userIds.filter((id) => findUser(state, id))])];
  return ok({ ...state, groups: state.groups.map((item) => (item.id === groupId ? { ...item, members } : item)) });
}

export function removeGroupMembers(state: EntraState, groupId: string, userIds: string[]): EntraResult {
  const group = findGroup(state, groupId);
  if (!group) {
    return fail("The group no longer exists.");
  }
  return ok({
    ...state,
    groups: state.groups.map((item) =>
      item.id === groupId ? { ...item, members: item.members.filter((id) => !userIds.includes(id)) } : item,
    ),
  });
}

export function deleteGroup(state: EntraState, groupId: string): EntraResult {
  if (!findGroup(state, groupId)) {
    return fail("The group no longer exists.");
  }
  return ok({
    ...state,
    groups: state.groups.filter((group) => group.id !== groupId),
    assignments: state.assignments.filter((assignment) => assignment.principalId !== groupId),
    checkAccess: state.checkAccess?.principalId === groupId ? null : state.checkAccess,
  });
}

/* ---------------------------------------------------------------------- */
/* Role assignments                                                       */
/* ---------------------------------------------------------------------- */

export interface AssignRoleInput {
  role: string;
  principalIds: string[];
  scope: ScopeKind;
  description: string;
}

export function assignRole(state: EntraState, input: AssignRoleInput, now: string): EntraResult {
  if (!findRole(input.role)) {
    return fail("Select a role.");
  }
  if (input.principalIds.length === 0) {
    return fail("Select at least one member.");
  }
  if (input.principalIds.some((id) => !findPrincipal(state, id))) {
    return fail("One of the selected members no longer exists.");
  }
  if (
    input.principalIds.some((id) =>
      state.assignments.some((item) => item.role === input.role && item.principalId === id && item.scope === input.scope),
    )
  ) {
    return fail("The role assignment already exists.");
  }
  const added = input.principalIds.map((principalId, index) => ({
    id: objectId(state.nextId + index),
    role: input.role,
    principalId,
    scope: input.scope,
    description: input.description.trim(),
    createdAt: now,
  }));
  return ok({ ...state, nextId: state.nextId + added.length, assignments: [...state.assignments, ...added] });
}

export function removeAssignments(state: EntraState, ids: string[]): EntraResult {
  if (ids.length === 0) {
    return fail("Select at least one role assignment.");
  }
  return ok({ ...state, assignments: state.assignments.filter((assignment) => !ids.includes(assignment.id)) });
}

/** Role assignments that apply at a scope, including inherited ones. */
export const assignmentsAt = (state: EntraState, scope: ScopeKind) =>
  state.assignments.filter((assignment) => appliesAt(assignment.scope, scope));

/** The groups a user is a member of. */
export const groupsOf = (state: EntraState, userId: string) => state.groups.filter((group) => group.members.includes(userId));

export interface AccessEntry {
  assignment: RoleAssignment;
  /** "Direct" or the group that gives the role. */
  via: string;
  group: EntraGroup | null;
}

/** What Check access shows for a user or group at a scope. */
export function accessFor(state: EntraState, principalId: string, scope: ScopeKind): AccessEntry[] {
  const groups = findUser(state, principalId) ? groupsOf(state, principalId) : [];
  return assignmentsAt(state, scope).flatMap((assignment): AccessEntry[] => {
    if (assignment.principalId === principalId) {
      return [{ assignment, via: "Direct", group: null }];
    }
    const group = groups.find((item) => item.id === assignment.principalId);
    return group ? [{ assignment, via: `Group: ${group.name}`, group }] : [];
  });
}

export function recordCheckAccess(state: EntraState, principalId: string, scope: ScopeKind, now: string): EntraResult {
  if (!findPrincipal(state, principalId)) {
    return fail("Select a user, group, or service principal.");
  }
  return ok({ ...state, checkAccess: { principalId, scope, checkedAt: now } });
}

/* ---------------------------------------------------------------------- */
/* Lab tasks                                                              */
/* ---------------------------------------------------------------------- */

export const labUser = (state: EntraState) => findUserByUpn(state, LAB_UPN);

/** Security groups that have Mia as a member. */
export function labGroups(state: EntraState): EntraGroup[] {
  const mia = labUser(state);
  return mia ? groupsOf(state, mia.id).filter((group) => group.type === "Security") : [];
}

/** Assignments that reach Mia, directly or through any of her groups. */
function miaAssignments(state: EntraState): RoleAssignment[] {
  const mia = labUser(state);
  if (!mia) return [];
  const principals = new Set([mia.id, ...groupsOf(state, mia.id).map((group) => group.id)]);
  return state.assignments.filter((assignment) => principals.has(assignment.principalId));
}

/** Read-role assignments to one of Mia's security groups at the resource group or storage account. */
export function qualifyingAssignments(state: EntraState): RoleAssignment[] {
  const groups = new Set(labGroups(state).map((group) => group.id));
  return state.assignments.filter(
    (assignment) => groups.has(assignment.principalId) && READ_ROLES.has(assignment.role) && assignment.scope !== "subscription",
  );
}

function roleDone(state: EntraState): boolean {
  const reaching = miaAssignments(state);
  return (
    qualifyingAssignments(state).length > 0 &&
    !reaching.some((assignment) => BROAD_ROLES.has(assignment.role) || assignment.scope === "subscription")
  );
}

function principalName(state: EntraState, id: string) {
  return findPrincipal(state, id)?.name ?? "A deleted principal";
}

export function entraLabTasks(state: EntraState): LabTask[] {
  const mia = labUser(state);
  const userDone = Boolean(mia && mia.displayName && mia.accountEnabled);
  let userHint: string | null = null;
  if (mia && !mia.accountEnabled) {
    userHint = "Mia's account is disabled, so she can't sign in. Delete the user and create it again with Account enabled checked.";
  } else if (!mia) {
    const lookalike = state.users.find((user) => user.upn !== ADMIN_UPN && /mia/i.test(`${user.upn} ${user.displayName}`));
    if (lookalike) {
      userHint = `That user's principal name is ${dyn(lookalike.upn)}. Create Mia as ${dyn(LAB_UPN)}.`;
    }
  }

  const securityGroups = labGroups(state);
  const groupDone = userDone && securityGroups.length > 0;
  let groupHint: string | null = null;
  if (mia && !groupDone) {
    const m365 = groupsOf(state, mia.id).find((group) => group.type === "Microsoft 365");
    const ownedOnly = state.groups.find((group) => group.type === "Security" && group.owners.includes(mia.id));
    const emptySecurity = state.groups.find((group) => group.type === "Security");
    if (m365) {
      groupHint = `${dyn(m365.name)} is a Microsoft 365 group, made for collaboration (mailbox, shared files). Create a Security group to manage access to Azure resources.`;
    } else if (ownedOnly) {
      groupHint = `Mia is an owner of ${dyn(ownedOnly.name)}, not a member. Owners manage a group; only members get its access. Add her on the Members page.`;
    } else if (emptySecurity) {
      groupHint = `Add Mia to ${dyn(emptySecurity.name)} as a member.`;
    }
  }

  const assignDone = groupDone && roleDone(state);
  let roleHint: string | null = null;
  if (mia && groupDone && !assignDone) {
    const reaching = miaAssignments(state);
    const broad = reaching.find((assignment) => BROAD_ROLES.has(assignment.role));
    const wide = reaching.find((assignment) => assignment.scope === "subscription");
    const direct = reaching.find((assignment) => assignment.principalId === mia.id && READ_ROLES.has(assignment.role));
    const otherGroup = state.assignments.find(
      (assignment) =>
        READ_ROLES.has(assignment.role) &&
        findGroup(state, assignment.principalId) &&
        !securityGroups.some((group) => group.id === assignment.principalId),
    );
    if (broad) {
      roleHint = `${dyn(principalName(state, broad.principalId))} has ${dyn(broad.role)} on ${dyn(scopeName(broad.scope))}. That allows more than reading the website files. Remove it on the Role assignments tab.`;
    } else if (wide) {
      roleHint = `${dyn(wide.role)} is assigned at the subscription, so it covers every resource group. Assign it at ${dyn(RESOURCE_GROUP)} instead.`;
    } else if (direct) {
      roleHint = "The role is assigned to Mia directly. Assign it to the group so access follows membership.";
    } else if (otherGroup) {
      roleHint = `${dyn(principalName(state, otherGroup.principalId))} doesn't give Mia access. Assign the role to the security group she's a member of.`;
    }
  }

  const check = state.checkAccess;
  const checkedMia = Boolean(mia && check && check.principalId === mia.id);
  const checkShowsGroupRole = Boolean(
    mia &&
      check &&
      accessFor(state, mia.id, check.scope).some(
        (entry) => entry.group?.type === "Security" && READ_ROLES.has(entry.assignment.role) && entry.assignment.scope !== "subscription",
      ),
  );
  const checkDone = assignDone && checkedMia && checkShowsGroupRole;
  let checkHint: string | null = null;
  if (assignDone && check && !checkDone) {
    if (!checkedMia) {
      checkHint = `You checked ${dyn(principalName(state, check.principalId))}. Run Check access for Mia herself to see how she gets access.`;
    } else {
      checkHint = `The role isn't assigned at ${dyn(scopeName(check.scope))} or above. Run Check access where you assigned the role.`;
    }
  }

  return [
    {
      id: "security-defaults",
      title: "Turn on security defaults",
      detail: "In Microsoft Entra ID, open Properties and select Manage security defaults. Set Security defaults to Enabled and save.",
      done: state.securityDefaults.enabled,
      hint: null,
    },
    {
      id: "create-user",
      title: "Create Mia's user account",
      detail: `In Users, create ${LAB_UPN} with a display name, and leave Account enabled checked.`,
      done: userDone,
      hint: userHint,
    },
    {
      id: "create-group",
      title: "Create a security group for Mia",
      detail: "In Groups, create a Security group (for example, Website readers) with Mia as a member.",
      done: groupDone,
      hint: groupHint,
    },
    {
      id: "assign-role",
      title: "Give the group read access to the website files",
      detail: `Open ${RESOURCE_GROUP} > Access control (IAM) and add a role assignment: Storage Blob Data Reader (or Reader) for the group, at the resource group or the storage account.`,
      done: assignDone,
      hint: roleHint,
    },
    {
      id: "check-access",
      title: "Check Mia's access",
      detail: "On the Access control (IAM) page, select Check access, look up Mia, and confirm the role comes from her group.",
      done: checkDone,
      hint: checkHint,
    },
  ];
}

export function entraProjectResources(state: EntraState): ProjectResource[] {
  const mia = labUser(state);
  const assignment = qualifyingAssignments(state)[0];
  const group = assignment ? findGroup(state, assignment.principalId) : labGroups(state)[0];
  const check = state.checkAccess;
  const checkEntry =
    mia && check && check.principalId === mia.id
      ? accessFor(state, mia.id, check.scope).find((entry) => entry.group && READ_ROLES.has(entry.assignment.role))
      : undefined;
  return [
    {
      label: "Security defaults",
      value: state.securityDefaults.enabled ? "Enabled: MFA registration for all users, MFA for admins, legacy authentication blocked" : "Disabled",
    },
    {
      label: "User",
      value: mia ? `${mia.displayName} (${mia.upn}), account enabled` : "None",
    },
    {
      label: "Security group",
      value: group ? `${group.name} (Security, Assigned membership, ${group.members.length} member${group.members.length === 1 ? "" : "s"})` : "None",
    },
    {
      label: "Role assignment",
      value: assignment
        ? `${assignment.role} for ${group?.name ?? "the group"} at ${scopeName(assignment.scope)} (${scopePath(assignment.scope)})`
        : "None",
    },
    {
      label: "Check access",
      value: checkEntry
        ? `${mia?.displayName}: ${checkEntry.assignment.role} · ${checkEntry.via}. Deny assignments: none`
        : "Not run",
    },
  ];
}
