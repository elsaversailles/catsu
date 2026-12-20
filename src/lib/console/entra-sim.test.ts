import { plainGuideText } from "@/lib/labs/guide-text";
import { describe, expect, it } from "vitest";
import {
  accessFor,
  addGroupMembers,
  assignRole,
  AUTO_PASSWORD,
  createGroup,
  createInitialEntraState,
  createUser,
  deleteUsers,
  entraLabTasks,
  entraProjectResources,
  findUserByUpn,
  LAB_UPN,
  objectId,
  recordCheckAccess,
  removeAssignments,
  scopeLabel,
  scopePath,
  setSecurityDefaults,
  TENANT,
  validateCreateUser,
  type CreateUserInput,
  type EntraResult,
  type EntraState,
  type NewGroupInput,
} from "./entra-sim";

const now = "2026-12-14T10:00:00.000Z";

function unwrap(result: EntraResult): EntraState {
  if (!result.ok) {
    throw new Error(result.error);
  }
  return result.state;
}

const mia: CreateUserInput = {
  alias: "mia",
  domain: TENANT.domain,
  deriveMailNickname: true,
  mailNickname: "",
  displayName: "Mia Santos",
  autoPassword: true,
  password: AUTO_PASSWORD,
  accountEnabled: true,
  firstName: "Mia",
  lastName: "Santos",
  jobTitle: "Web designer",
  department: "",
  usageLocation: "Philippines",
  groups: [],
};

const readers = (members: string[], type: NewGroupInput["type"] = "Security"): NewGroupInput => ({
  type,
  name: "Website readers",
  email: type === "Microsoft 365" ? "websitereaders" : "",
  description: "Can read the website files",
  rolesAssignable: false,
  owners: [],
  members,
});

const done = (state: EntraState) => Object.fromEntries(entraLabTasks(state).map((task) => [task.id, task.done]));
const hint = (state: EntraState, id: string) => entraLabTasks(state).find((task) => task.id === id)?.hint;

function withMiaInGroup(): { state: EntraState; miaId: string; groupId: string } {
  let state = unwrap(createUser(createInitialEntraState(), mia, now));
  const miaId = findUserByUpn(state, LAB_UPN)!.id;
  state = unwrap(createGroup(state, readers([miaId]), now));
  return { state, miaId, groupId: state.groups[0].id };
}

describe("initial state", () => {
  it("starts with security defaults off and an inherited Owner for the admin", () => {
    const state = createInitialEntraState();
    expect(state.securityDefaults.enabled).toBe(false);
    expect(state.assignments).toEqual([expect.objectContaining({ role: "Owner", scope: "subscription" })]);
    expect(Object.values(done(state)).every((value) => !value)).toBe(true);
    expect(objectId(5)).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-a[0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(objectId(5)).toBe(objectId(5));
  });
});

describe("security defaults", () => {
  it("turns on, and needs a reason to turn off", () => {
    const on = unwrap(setSecurityDefaults(createInitialEntraState(), true, null));
    expect(done(on)["security-defaults"]).toBe(true);
    expect(setSecurityDefaults(on, false, null)).toEqual({ ok: false, error: expect.stringMatching(/reason/) });
    expect(unwrap(setSecurityDefaults(on, false, "conditional-access")).securityDefaults).toEqual({
      enabled: false,
      reason: "conditional-access",
    });
  });
});

describe("users", () => {
  it("validates like the portal", () => {
    expect(validateCreateUser({ ...mia, alias: "mia santos", displayName: "" })).toEqual({
      alias: expect.stringMatching(/can contain letters/),
      displayName: "This field is required.",
    });
    expect(validateCreateUser({ ...mia, autoPassword: false, password: "short" }).password).toMatch(/8 to 256/);
    expect(validateCreateUser({ ...mia, alias: ".mia" }).alias).toMatch(/period/);
  });

  it("rejects a duplicate user principal name", () => {
    const state = unwrap(createUser(createInitialEntraState(), mia, now));
    expect(createUser(state, { ...mia, alias: "MIA" }, now)).toEqual({
      ok: false,
      error: "Another object with the same value for property userPrincipalName already exists.",
    });
    expect(done(state)["create-user"]).toBe(true);
  });

  it("hints when the account is disabled or the UPN is wrong", () => {
    const disabled = unwrap(createUser(createInitialEntraState(), { ...mia, accountEnabled: false }, now));
    expect(done(disabled)["create-user"]).toBe(false);
    expect(plainGuideText(hint(disabled, "create-user") ?? "")).toMatch(/disabled/);
    const wrong = unwrap(createUser(createInitialEntraState(), { ...mia, alias: "msantos" }, now));
    expect(plainGuideText(hint(wrong, "create-user") ?? "")).toMatch(/msantos@/);
  });

  it("won't delete the signed-in admin", () => {
    const state = createInitialEntraState();
    expect(deleteUsers(state, [state.users[0].id]).ok).toBe(false);
  });
});

describe("groups", () => {
  it("needs a security group with Mia as a member", () => {
    let state = unwrap(createUser(createInitialEntraState(), mia, now));
    const miaId = findUserByUpn(state, LAB_UPN)!.id;
    const m365 = unwrap(createGroup(state, readers([miaId], "Microsoft 365"), now));
    expect(done(m365)["create-group"]).toBe(false);
    expect(plainGuideText(hint(m365, "create-group") ?? "")).toMatch(/Microsoft 365 group/);

    state = unwrap(createGroup(state, readers([]), now));
    expect(plainGuideText(hint(state, "create-group") ?? "")).toMatch(/Add Mia to Website readers/);
    state = unwrap(addGroupMembers(state, state.groups[0].id, [miaId]));
    expect(done(state)["create-group"]).toBe(true);
  });

  it("requires a name and, for Microsoft 365, an email", () => {
    const state = createInitialEntraState();
    expect(createGroup(state, { ...readers([]), name: " " }, now)).toEqual({ ok: false, error: "This field is required." });
    expect(createGroup(state, { ...readers([], "Microsoft 365"), email: "" }, now).ok).toBe(false);
  });
});

describe("role assignments", () => {
  it("completes with Storage Blob Data Reader for the group at the resource group", () => {
    const { state: start, groupId } = withMiaInGroup();
    const state = unwrap(assignRole(start, { role: "Storage Blob Data Reader", principalIds: [groupId], scope: "resourceGroup", description: "" }, now));
    expect(done(state)["assign-role"]).toBe(true);
    expect(assignRole(state, { role: "Storage Blob Data Reader", principalIds: [groupId], scope: "resourceGroup", description: "" }, now)).toEqual({
      ok: false,
      error: "The role assignment already exists.",
    });
    expect(scopePath("resourceGroup")).toMatch(/^\/subscriptions\/.+\/resourceGroups\/rg-portfolio$/);
    expect(scopeLabel("subscription", "resourceGroup")).toBe("Subscription (Inherited)");
  });

  it("hints about direct, too-broad and subscription-wide assignments", () => {
    const { state: start, miaId, groupId } = withMiaInGroup();
    const direct = unwrap(assignRole(start, { role: "Storage Blob Data Reader", principalIds: [miaId], scope: "resourceGroup", description: "" }, now));
    expect(done(direct)["assign-role"]).toBe(false);
    expect(plainGuideText(hint(direct, "assign-role") ?? "")).toMatch(/assign it to the group so access follows membership/i);

    const broad = unwrap(assignRole(start, { role: "Contributor", principalIds: [groupId], scope: "resourceGroup", description: "" }, now));
    expect(plainGuideText(hint(broad, "assign-role") ?? "")).toMatch(/more than reading/);
    const both = unwrap(assignRole(broad, { role: "Reader", principalIds: [groupId], scope: "storage", description: "" }, now));
    expect(done(both)["assign-role"]).toBe(false);
    const fixed = unwrap(removeAssignments(both, [both.assignments.find((item) => item.role === "Contributor")!.id]));
    expect(done(fixed)["assign-role"]).toBe(true);

    const wide = unwrap(assignRole(start, { role: "Reader", principalIds: [groupId], scope: "subscription", description: "" }, now));
    expect(plainGuideText(hint(wide, "assign-role") ?? "")).toMatch(/subscription/);
  });
});

describe("check access", () => {
  it("shows the role coming from the group and completes the lab", () => {
    const { state: start, miaId, groupId } = withMiaInGroup();
    let state = unwrap(setSecurityDefaults(start, true, null));
    state = unwrap(assignRole(state, { role: "Storage Blob Data Reader", principalIds: [groupId], scope: "resourceGroup", description: "" }, now));

    const groupCheck = unwrap(recordCheckAccess(state, groupId, "resourceGroup", now));
    expect(done(groupCheck)["check-access"]).toBe(false);
    expect(plainGuideText(hint(groupCheck, "check-access") ?? "")).toMatch(/Mia herself/);

    state = unwrap(recordCheckAccess(state, miaId, "storage", now));
    expect(accessFor(state, miaId, "storage")).toEqual([
      expect.objectContaining({ via: "Group: Website readers", assignment: expect.objectContaining({ role: "Storage Blob Data Reader" }) }),
    ]);
    expect(Object.values(done(state)).every(Boolean)).toBe(true);
    const resources = entraProjectResources(state);
    expect(resources).toHaveLength(5);
    expect(resources[4].value).toBe("Mia Santos: Storage Blob Data Reader · Group: Website readers. Deny assignments: none");
  });

  it("hints when the role is below the checked scope", () => {
    const { state: start, miaId, groupId } = withMiaInGroup();
    let state = unwrap(assignRole(start, { role: "Reader", principalIds: [groupId], scope: "storage", description: "" }, now));
    state = unwrap(recordCheckAccess(state, miaId, "resourceGroup", now));
    expect(done(state)["check-access"]).toBe(false);
    expect(plainGuideText(hint(state, "check-access") ?? "")).toMatch(/isn't assigned at rg-portfolio/);
  });
});
