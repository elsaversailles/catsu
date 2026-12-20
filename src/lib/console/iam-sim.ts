import { dyn } from "../labs/guide-text";
/**
 * A pure, in-memory model of the parts of AWS IAM that Lab 2 uses: root user
 * MFA, the account password policy, user groups, users, managed policies and
 * the policy simulator. Every action returns a new state or an error message
 * worded like the console's.
 */

import type { LabTask } from "@/lib/labs/project";
import type { ProjectResource } from "@/lib/labs/types";
import { verifyConsecutiveCodes } from "./totp";

export const ACCOUNT_ID = "123456789012";
export const LAB_USER = "mia";

export interface ManagedPolicy {
  name: string;
  type: "AWS managed" | "AWS managed - job function";
  description: string;
  /** Action patterns the policy allows, like "s3:Get*". */
  allows: string[];
}

export const MANAGED_POLICIES: ManagedPolicy[] = [
  {
    name: "AdministratorAccess",
    type: "AWS managed - job function",
    description: "Provides full access to AWS services and resources.",
    allows: ["*"],
  },
  {
    name: "PowerUserAccess",
    type: "AWS managed - job function",
    description: "Provides full access to AWS services and resources, but does not allow management of users and groups.",
    allows: ["s3:*", "ec2:*", "dynamodb:*", "cloudwatch:*"],
  },
  {
    name: "ReadOnlyAccess",
    type: "AWS managed - job function",
    description: "Provides read-only access to AWS services and resources.",
    allows: ["s3:Get*", "s3:List*", "ec2:Describe*", "dynamodb:Get*", "dynamodb:List*", "iam:Get*", "iam:List*"],
  },
  {
    name: "AmazonS3FullAccess",
    type: "AWS managed",
    description: "Provides full access to all buckets via the AWS Management Console.",
    allows: ["s3:*"],
  },
  {
    name: "AmazonS3ReadOnlyAccess",
    type: "AWS managed",
    description: "Provides read only access to all buckets via the AWS Management Console.",
    allows: ["s3:Get*", "s3:List*", "s3:Describe*"],
  },
  {
    name: "AmazonEC2ReadOnlyAccess",
    type: "AWS managed",
    description: "Provides read only access to Amazon EC2 via the AWS Management Console.",
    allows: ["ec2:Describe*"],
  },
  {
    name: "IAMUserChangePassword",
    type: "AWS managed",
    description: "Provides the ability for an IAM user to change their own password.",
    allows: ["iam:ChangePassword", "iam:GetAccountPasswordPolicy"],
  },
];

/** Policies that grant more than reading S3. */
const BROAD_POLICIES = new Set(["AdministratorAccess", "PowerUserAccess", "AmazonS3FullAccess"]);

export const S3_ACTIONS = ["s3:GetObject", "s3:ListBucket", "s3:PutObject", "s3:DeleteObject", "s3:DeleteBucket"];

export type MfaDeviceType = "passkey" | "authenticator" | "hardware";

export interface PasswordPolicy {
  custom: boolean;
  minLength: number;
  requireUppercase: boolean;
  requireLowercase: boolean;
  requireNumbers: boolean;
  requireSymbols: boolean;
  allowChange: boolean;
  expireDays: number | null;
  preventReuse: number | null;
}

export const DEFAULT_PASSWORD_POLICY: PasswordPolicy = {
  custom: false,
  minLength: 8,
  requireUppercase: false,
  requireLowercase: false,
  requireNumbers: false,
  requireSymbols: false,
  allowChange: true,
  expireDays: null,
  preventReuse: null,
};

export interface IamGroup {
  name: string;
  policies: string[];
  createdAt: string;
}

export interface IamUser {
  name: string;
  groups: string[];
  policies: string[];
  consoleAccess: boolean;
  resetRequired: boolean;
  createdAt: string;
}

export interface SimulationResult {
  action: string;
  decision: "allowed" | "implicitDeny";
  matchedPolicy: string | null;
}

export interface Simulation {
  user: string;
  results: SimulationResult[];
}

export interface IamState {
  rootMfa: { deviceName: string; type: MfaDeviceType; assignedAt: string } | null;
  passwordPolicy: PasswordPolicy;
  groups: IamGroup[];
  users: IamUser[];
  simulation: Simulation | null;
}

export type IamResult = { ok: true; state: IamState } | { ok: false; error: string };

export function createInitialIamState(): IamState {
  return {
    rootMfa: null,
    passwordPolicy: { ...DEFAULT_PASSWORD_POLICY },
    groups: [],
    users: [],
    simulation: null,
  };
}

const ok = (state: IamState): IamResult => ({ ok: true, state });
const fail = (error: string): IamResult => ({ ok: false, error });

export const findUser = (state: IamState, name: string) =>
  state.users.find((user) => user.name.toLowerCase() === name.trim().toLowerCase());
export const findGroup = (state: IamState, name: string) =>
  state.groups.find((group) => group.name.toLowerCase() === name.trim().toLowerCase());
export const findPolicy = (name: string) => MANAGED_POLICIES.find((policy) => policy.name === name);

export const userArn = (name: string) => `arn:aws:iam::${ACCOUNT_ID}:user/${name}`;
export const groupArn = (name: string) => `arn:aws:iam::${ACCOUNT_ID}:group/${name}`;
export const policyArn = (name: string) =>
  `arn:aws:iam::aws:policy/${findPolicy(name)?.type === "AWS managed - job function" ? "job-function/" : ""}${name}`;

/* ---------------------------------------------------------------------- */
/* Root user MFA                                                          */
/* ---------------------------------------------------------------------- */

export function validateMfaDeviceName(name: string): string | null {
  const value = name.trim();
  if (!value) {
    return "Enter a device name.";
  }
  if (value.length > 128 || !/^[\w+=,.@-]+$/.test(value)) {
    return "The device name can have up to 128 characters. Valid characters: A-Z, a-z, 0-9, and + = , . @ _ - (hyphen).";
  }
  return null;
}

/**
 * Registers the root user's MFA device. `secret` is the key behind the QR code
 * the console showed; the two codes must be consecutive codes it produces.
 */
export function assignRootMfa(
  state: IamState,
  input: { deviceName: string; type: MfaDeviceType; secret: string; code1: string; code2: string },
  now: string,
): IamResult {
  const nameError = validateMfaDeviceName(input.deviceName);
  if (nameError) {
    return fail(nameError);
  }
  if (input.type !== "authenticator") {
    return fail("This lab uses an authenticator app. Choose Authenticator app.");
  }
  const [code1, code2] = [input.code1.trim(), input.code2.trim()];
  if (!/^\d{6}$/.test(code1) || !/^\d{6}$/.test(code2)) {
    return fail("MFA codes must be 6 digits.");
  }
  if (!verifyConsecutiveCodes(input.secret, code1, code2, Date.parse(now))) {
    return fail("The MFA codes you entered aren't valid. Enter two consecutive codes from your authenticator app, in order.");
  }
  return ok({ ...state, rootMfa: { deviceName: input.deviceName.trim(), type: input.type, assignedAt: now } });
}

/* ---------------------------------------------------------------------- */
/* Password policy                                                        */
/* ---------------------------------------------------------------------- */

export function setPasswordPolicy(state: IamState, policy: PasswordPolicy): IamResult {
  if (!policy.custom) {
    return ok({ ...state, passwordPolicy: { ...DEFAULT_PASSWORD_POLICY } });
  }
  if (!Number.isInteger(policy.minLength) || policy.minLength < 6 || policy.minLength > 128) {
    return fail("Password minimum length must be a number from 6 to 128.");
  }
  if (policy.expireDays !== null && (!Number.isInteger(policy.expireDays) || policy.expireDays < 1 || policy.expireDays > 1095)) {
    return fail("Password expiration must be a number of days from 1 to 1095.");
  }
  if (policy.preventReuse !== null && (!Number.isInteger(policy.preventReuse) || policy.preventReuse < 1 || policy.preventReuse > 24)) {
    return fail("Remember between 1 and 24 previous passwords.");
  }
  return ok({ ...state, passwordPolicy: { ...policy } });
}

export function strengthRuleCount(policy: PasswordPolicy): number {
  return [policy.requireUppercase, policy.requireLowercase, policy.requireNumbers, policy.requireSymbols].filter(Boolean)
    .length;
}

/* ---------------------------------------------------------------------- */
/* Groups and users                                                       */
/* ---------------------------------------------------------------------- */

const NAME_PATTERN = /^[\w+=,.@-]+$/;

export function validateGroupName(state: IamState, name: string): string | null {
  const value = name.trim();
  if (!value) {
    return "Enter a group name.";
  }
  if (value.length > 128 || !NAME_PATTERN.test(value)) {
    return "Maximum 128 characters. Use alphanumeric and '+=,.@-_' characters.";
  }
  if (findGroup(state, value)) {
    return `A group with the name ${value} already exists.`;
  }
  return null;
}

export function createGroup(
  state: IamState,
  input: { name: string; users: string[]; policies: string[] },
  now: string,
): IamResult {
  const error = validateGroupName(state, input.name);
  if (error) {
    return fail(error);
  }
  if (input.policies.length > 10) {
    return fail("You can attach up to 10 managed policies to a group.");
  }
  const name = input.name.trim();
  return ok({
    ...state,
    groups: [...state.groups, { name, policies: [...input.policies], createdAt: now }],
    users: state.users.map((user) =>
      input.users.includes(user.name) ? { ...user, groups: [...new Set([...user.groups, name])] } : user,
    ),
  });
}

export function deleteGroup(state: IamState, name: string): IamResult {
  if (!findGroup(state, name)) {
    return fail(`The group ${name} doesn't exist.`);
  }
  return ok({
    ...state,
    groups: state.groups.filter((group) => group.name !== name),
    users: state.users.map((user) => ({ ...user, groups: user.groups.filter((item) => item !== name) })),
  });
}

export function setGroupPolicies(state: IamState, groupName: string, policies: string[]): IamResult {
  if (!findGroup(state, groupName)) {
    return fail(`The group ${groupName} doesn't exist.`);
  }
  return ok({
    ...state,
    groups: state.groups.map((group) => (group.name === groupName ? { ...group, policies: [...policies] } : group)),
  });
}

export function validateUserName(state: IamState, name: string): string | null {
  const value = name.trim();
  if (!value) {
    return "Enter a user name.";
  }
  if (value.length > 64 || !NAME_PATTERN.test(value)) {
    return "The user name can have up to 64 characters. Valid characters: A-Z, a-z, 0-9, and + = , . @ _ - (hyphen).";
  }
  if (findUser(state, value)) {
    return `A user with the name ${value} already exists.`;
  }
  return null;
}

export interface CreateUserInput {
  name: string;
  consoleAccess: boolean;
  /** The console asks whether access is for a person and recommends IAM Identity Center. */
  accessType: "identity-center" | "iam-user";
  passwordMode: "autogenerated" | "custom";
  customPassword: string;
  resetRequired: boolean;
  permissionMode: "group" | "copy" | "direct";
  groups: string[];
  policies: string[];
}

export function checkPassword(policy: PasswordPolicy, password: string): string | null {
  const problems: string[] = [];
  if (password.length < policy.minLength) {
    problems.push(`at least ${policy.minLength} characters`);
  }
  if (policy.requireUppercase && !/[A-Z]/.test(password)) problems.push("an uppercase letter");
  if (policy.requireLowercase && !/[a-z]/.test(password)) problems.push("a lowercase letter");
  if (policy.requireNumbers && !/\d/.test(password)) problems.push("a number");
  if (policy.requireSymbols && !/[^A-Za-z0-9]/.test(password)) problems.push("a non-alphanumeric character");
  return problems.length ? `The password doesn't meet the account password policy. It needs ${problems.join(", ")}.` : null;
}

export function validateCreateUserStep(state: IamState, input: CreateUserInput, step: number): string | null {
  if (step === 0) {
    const error = validateUserName(state, input.name);
    if (error) {
      return error;
    }
    if (input.consoleAccess && input.accessType === "identity-center") {
      return "IAM Identity Center isn't part of this lab. Choose \"I want to create an IAM user\".";
    }
    if (input.consoleAccess && input.passwordMode === "custom") {
      return checkPassword(state.passwordPolicy, input.customPassword);
    }
  }
  return null;
}

export function createUser(state: IamState, input: CreateUserInput, now: string): IamResult {
  for (const step of [0, 1]) {
    const error = validateCreateUserStep(state, input, step);
    if (error) {
      return fail(error);
    }
  }
  const groups = input.permissionMode === "group" ? input.groups.filter((name) => findGroup(state, name)) : [];
  const policies = input.permissionMode === "direct" ? input.policies : [];
  const user: IamUser = {
    name: input.name.trim(),
    groups,
    policies,
    consoleAccess: input.consoleAccess,
    resetRequired: input.consoleAccess && input.resetRequired,
    createdAt: now,
  };
  return ok({ ...state, users: [...state.users, user] });
}

export function deleteUser(state: IamState, name: string): IamResult {
  if (!findUser(state, name)) {
    return fail(`The user ${name} doesn't exist.`);
  }
  return ok({
    ...state,
    users: state.users.filter((user) => user.name !== name),
    simulation: state.simulation?.user === name ? null : state.simulation,
  });
}

export function setUserGroups(state: IamState, userName: string, groups: string[]): IamResult {
  if (!findUser(state, userName)) {
    return fail(`The user ${userName} doesn't exist.`);
  }
  return ok({
    ...state,
    users: state.users.map((user) => (user.name === userName ? { ...user, groups: [...groups] } : user)),
  });
}

export function detachUserPolicy(state: IamState, userName: string, policy: string): IamResult {
  if (!findUser(state, userName)) {
    return fail(`The user ${userName} doesn't exist.`);
  }
  return ok({
    ...state,
    users: state.users.map((user) =>
      user.name === userName ? { ...user, policies: user.policies.filter((item) => item !== policy) } : user,
    ),
  });
}

/** Every policy that applies to a user, with where it came from. */
export function effectivePolicies(state: IamState, user: IamUser): Array<{ policy: string; via: string }> {
  const direct = user.policies.map((policy) => ({ policy, via: "Attached directly" }));
  const fromGroups = user.groups.flatMap((groupName) =>
    (findGroup(state, groupName)?.policies ?? []).map((policy) => ({ policy, via: `Group ${groupName}` })),
  );
  return [...direct, ...fromGroups];
}

function matches(pattern: string, action: string): boolean {
  const regex = new RegExp(`^${pattern.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*")}$`, "i");
  return regex.test(action);
}

/** Evaluates actions against a user's identity-based policies, like the IAM policy simulator. */
export function simulate(state: IamState, userName: string, actions: string[]): IamResult {
  const user = findUser(state, userName);
  if (!user) {
    return fail("Choose a user to simulate.");
  }
  if (actions.length === 0) {
    return fail("Select at least one action.");
  }
  const policies = effectivePolicies(state, user);
  const results: SimulationResult[] = actions.map((action) => {
    const match = policies.find(({ policy }) => findPolicy(policy)?.allows.some((pattern) => matches(pattern, action)));
    return { action, decision: match ? "allowed" : "implicitDeny", matchedPolicy: match?.policy ?? null };
  });
  return ok({ ...state, simulation: { user: user.name, results } });
}

/* ---------------------------------------------------------------------- */
/* Lab tasks                                                              */
/* ---------------------------------------------------------------------- */

/** A group that grants S3 read access and nothing broader. */
export function isReaderGroup(group: IamGroup): boolean {
  return group.policies.includes("AmazonS3ReadOnlyAccess") && !group.policies.some((policy) => BROAD_POLICIES.has(policy));
}

export function labGroup(state: IamState): IamGroup | undefined {
  return state.groups.find(isReaderGroup);
}

export function labUser(state: IamState): IamUser | undefined {
  return findUser(state, LAB_USER);
}

function userDone(state: IamState, user: IamUser | undefined): boolean {
  return Boolean(
    user &&
      user.consoleAccess &&
      user.resetRequired &&
      user.policies.length === 0 &&
      user.groups.some((name) => {
        const group = findGroup(state, name);
        return group && isReaderGroup(group);
      }) &&
      // No other group may give her more than read access.
      user.groups.every((name) => !(findGroup(state, name)?.policies ?? []).some((policy) => BROAD_POLICIES.has(policy))),
  );
}

export function iamLabTasks(state: IamState): LabTask[] {
  const policy = state.passwordPolicy;
  const policyDone = policy.custom && policy.minLength >= 12 && strengthRuleCount(policy) >= 2;
  const broadGroup = state.groups.find((group) => group.policies.some((item) => BROAD_POLICIES.has(item)));
  const group = labGroup(state);
  const user = labUser(state);
  const done = userDone(state, user);
  const sim = state.simulation;
  const decision = (action: string) => sim?.results.find((result) => result.action === action)?.decision;
  const testDone = Boolean(
    done && sim && user && sim.user === user.name && decision("s3:GetObject") === "allowed" && decision("s3:PutObject") === "implicitDeny",
  );

  let userHint: string | null = null;
  if (user && !done) {
    if (user.policies.length > 0) {
      userHint = "Mia has policies attached directly. Remove them and give her access through the group.";
    } else if (!user.consoleAccess) {
      userHint = "Mia needs console access. Delete the user and create her again with console access turned on.";
    } else if (!user.resetRequired) {
      userHint = "Mia should create her own password at first sign-in. Recreate the user with that option selected.";
    } else {
      userHint = group ? `Add Mia to the ${dyn(group.name)} group.` : "Finish the user group first, then add Mia to it.";
    }
  }

  let testHint: string | null = null;
  if (sim && done && !testDone) {
    testHint = sim.user !== user?.name ? "Simulate Mia's user, not another one." : "Include both s3:GetObject and s3:PutObject in the simulation.";
  }

  return [
    {
      id: "root-mfa",
      title: "Add MFA for the root user",
      detail: "On the IAM dashboard, follow the security recommendation to assign an authenticator app to the root user.",
      done: Boolean(state.rootMfa),
      hint: null,
    },
    {
      id: "password-policy",
      title: "Set a stronger password policy",
      detail: "In Account settings, switch to a custom policy: at least 12 characters and at least two character rules.",
      done: policyDone,
      hint:
        policy.custom && !policyDone
          ? policy.minLength < 12
            ? `The minimum length is ${dyn(policy.minLength)}. Set it to at least 12.`
            : "Require at least two kinds of characters, like uppercase letters and numbers."
          : null,
    },
    {
      id: "create-group",
      title: "Create a read-only user group",
      detail: "Create a user group that can read Amazon S3 and nothing else. Attach AmazonS3ReadOnlyAccess.",
      done: Boolean(group),
      hint:
        !group && broadGroup
          ? `${dyn(broadGroup.name)} has a policy that allows much more than reading. Least privilege means AmazonS3ReadOnlyAccess only.`
          : null,
    },
    {
      id: "create-user",
      title: "Create Mia's IAM user",
      detail: `Create a user named ${LAB_USER} with console access, make her reset her password at first sign-in, and add her to the group.`,
      done,
      hint: userHint,
    },
    {
      id: "test-access",
      title: "Test Mia's permissions",
      detail: "In the policy simulator, run s3:GetObject and s3:PutObject for Mia. Reading should be allowed and writing denied.",
      done: testDone,
      hint: testHint,
    },
  ];
}

export function iamProjectResources(state: IamState): ProjectResource[] {
  const group = labGroup(state);
  const policy = state.passwordPolicy;
  return [
    { label: "Root user MFA", value: state.rootMfa ? `Authenticator app (${state.rootMfa.deviceName})` : "Not assigned" },
    {
      label: "Password policy",
      value: `Minimum ${policy.minLength} characters, ${strengthRuleCount(policy)} character rules`,
    },
    { label: "User group", value: group ? `${group.name} (${group.policies.join(", ")})` : "None" },
    { label: "IAM user", value: `${LAB_USER}, console access, password reset at first sign-in` },
    { label: "Policy simulator", value: "s3:GetObject allowed, s3:PutObject denied" },
  ];
}
