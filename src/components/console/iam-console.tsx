"use client";

import { useMemo, useState, type ReactNode } from "react";
import {
  ACCOUNT_ID,
  assignRootMfa,
  AUTHENTICATOR_CODES,
  createGroup,
  createInitialIamState,
  createUser,
  DEFAULT_PASSWORD_POLICY,
  deleteGroup,
  deleteUser,
  detachUserPolicy,
  effectivePolicies,
  findGroup,
  findUser,
  groupArn,
  iamLabTasks,
  iamProjectResources,
  MANAGED_POLICIES,
  policyArn,
  S3_ACTIONS,
  setGroupPolicies,
  setPasswordPolicy,
  setUserGroups,
  simulate,
  userArn,
  validateCreateUserStep,
  validateGroupName,
  validateMfaDeviceName,
  type CreateUserInput,
  type IamResult,
  type IamState,
  type MfaDeviceType,
  type PasswordPolicy,
} from "@/lib/console/iam-sim";
import type { NavGroup } from "./console-shell";
import { ConfirmDialog, Modal } from "./dialogs";
import { ShieldGlyph } from "./icons";
import {
  AwsWizard,
  Checkbox,
  DataTable,
  DetailsCard,
  LabConsoleFrame,
  nowIso,
  PageHeading,
  RadioCards,
  RefreshButton,
  RowLink,
  Select,
  StatusIndicator,
  Tabs,
  useConsole,
} from "./kit";
import { Breadcrumbs, FormActions, FormSection } from "./page-parts";
import { Alert, Button, Card, Field, inputClass, KeyValue, StatusPill, TextInput } from "./ui";

type UserTab = "permissions" | "groups" | "security";

type View =
  | { name: "dashboard" }
  | { name: "users" }
  | { name: "create-user" }
  | { name: "user"; user: string; tab: UserTab }
  | { name: "groups" }
  | { name: "create-group" }
  | { name: "group"; group: string }
  | { name: "policies" }
  | { name: "account-settings" }
  | { name: "edit-password-policy" }
  | { name: "assign-mfa" }
  | { name: "simulator" };

type Dialog =
  | { kind: "delete-user"; user: string }
  | { kind: "delete-group"; group: string }
  | { kind: "add-to-groups"; user: string }
  | { kind: "group-permissions"; group: string }
  | null;

const dateFormat = new Intl.DateTimeFormat("en-US", { month: "long", day: "numeric", year: "numeric" });
const formatDate = (iso: string) => dateFormat.format(new Date(iso));

const iamCrumb = (go: (view: View) => void) => ({ label: "IAM", onClick: () => go({ name: "dashboard" }) });

export function IamConsole() {
  const [sim, setSim] = useState<IamState>(createInitialIamState);
  const [dialog, setDialog] = useState<Dialog>(null);
  const state = useConsole<View>({ name: "dashboard" }, { entries: { iam: { name: "dashboard" } } });
  const { view, go, setFlash } = state;
  const tasks = useMemo(() => iamLabTasks(sim), [sim]);

  /** Applies a simulator result. Returns the error message when it fails. */
  function run(result: IamResult, success?: string, next?: View): string | null {
    if (!result.ok) {
      return result.error;
    }
    setSim(result.state);
    if (next) {
      go(next, success ? { kind: "success", message: success } : null);
    } else {
      setFlash(success ? { kind: "success", message: success } : null);
    }
    return null;
  }

  const section = view.name;
  const navGroups: NavGroup[] = [
    { label: "", items: [{ label: "Dashboard", active: section === "dashboard", onSelect: () => go({ name: "dashboard" }) }] },
    {
      label: "Access management",
      items: [
        {
          label: "User groups",
          active: ["groups", "create-group", "group"].includes(section),
          onSelect: () => go({ name: "groups" }),
        },
        { label: "Users", active: ["users", "create-user", "user"].includes(section), onSelect: () => go({ name: "users" }) },
        { label: "Roles" },
        { label: "Policies", active: section === "policies", onSelect: () => go({ name: "policies" }) },
        { label: "Identity providers" },
        {
          label: "Account settings",
          active: ["account-settings", "edit-password-policy"].includes(section),
          onSelect: () => go({ name: "account-settings" }),
        },
      ],
    },
    {
      label: "Access reports",
      items: [{ label: "Access Analyzer" }, { label: "Credential report" }, { label: "Organization activity" }],
    },
    { label: "Tools", items: [{ label: "Policy simulator", active: section === "simulator", onSelect: () => go({ name: "simulator" }) }] },
  ];

  let content: ReactNode;
  switch (view.name) {
    case "dashboard":
      content = <DashboardView sim={sim} go={go} />;
      break;
    case "assign-mfa":
      content = (
        <AssignMfaView
          go={go}
          onAssign={(input) =>
            run(assignRootMfa(sim, input, nowIso()), `MFA device assigned. You can register up to 8 MFA devices.`, { name: "dashboard" })
          }
        />
      );
      break;
    case "account-settings":
      content = <AccountSettingsView sim={sim} go={go} />;
      break;
    case "edit-password-policy":
      content = (
        <EditPasswordPolicyView
          initial={sim.passwordPolicy}
          go={go}
          onSave={(policy) => run(setPasswordPolicy(sim, policy), "Password policy updated.", { name: "account-settings" })}
        />
      );
      break;
    case "groups":
      content = (
        <GroupsView
          sim={sim}
          go={go}
          onDelete={(group) => setDialog({ kind: "delete-group", group })}
        />
      );
      break;
    case "create-group":
      content = (
        <CreateGroupView
          sim={sim}
          go={go}
          onCreate={(input) => run(createGroup(sim, input, nowIso()), `${input.name.trim()} user group created.`, { name: "groups" })}
        />
      );
      break;
    case "group": {
      const group = findGroup(sim, view.group);
      content = group ? (
        <GroupDetailView
          sim={sim}
          groupName={group.name}
          go={go}
          onEditPermissions={() => setDialog({ kind: "group-permissions", group: group.name })}
          onRemovePolicy={(policy) =>
            run(setGroupPolicies(sim, group.name, group.policies.filter((item) => item !== policy)), `Policy ${policy} removed.`)
          }
        />
      ) : (
        <Alert kind="error">The user group no longer exists.</Alert>
      );
      break;
    }
    case "users":
      content = <UsersView sim={sim} go={go} onDelete={(user) => setDialog({ kind: "delete-user", user })} />;
      break;
    case "create-user":
      content = (
        <CreateUserView
          sim={sim}
          go={go}
          onCreate={(input) =>
            run(createUser(sim, input, nowIso()), `User created successfully. You can view and download the user's password below.`, {
              name: "user",
              user: input.name.trim(),
              tab: "permissions",
            })
          }
        />
      );
      break;
    case "user": {
      const user = findUser(sim, view.user);
      content = user ? (
        <UserDetailView
          sim={sim}
          userName={user.name}
          tab={view.tab}
          go={go}
          onTab={(tab) => state.setView({ ...view, tab })}
          onAddToGroups={() => setDialog({ kind: "add-to-groups", user: user.name })}
          onRemoveGroup={(group) =>
            run(setUserGroups(sim, user.name, user.groups.filter((item) => item !== group)), `Removed ${user.name} from ${group}.`)
          }
          onDetachPolicy={(policy) => run(detachUserPolicy(sim, user.name, policy), `Policy ${policy} removed.`)}
          onSimulate={() => go({ name: "simulator" })}
        />
      ) : (
        <Alert kind="error">The user no longer exists.</Alert>
      );
      break;
    }
    case "policies":
      content = <PoliciesView go={go} />;
      break;
    case "simulator":
      content = <SimulatorView sim={sim} onRun={(user, actions) => run(simulate(sim, user, actions))} />;
      break;
  }

  return (
    <LabConsoleFrame
      labId="secure-account"
      provider="aws"
      tasks={tasks}
      console={state}
      productLabel="IAM"
      productIcon={<ShieldGlyph width={14} height={14} />}
      navTitle="Identity and Access Management (IAM)"
      regionLabel="Global"
      navGroups={navGroups}
      resources={() => iamProjectResources(sim)}
    >
      {content}

      {dialog?.kind === "delete-user" && (
        <ConfirmDialog
          title={`Delete ${dialog.user}?`}
          description={<p>Deleting the user removes their sign-in, access keys and group memberships. You can&apos;t undo this.</p>}
          phrase={dialog.user}
          confirmLabel="Delete user"
          onClose={() => setDialog(null)}
          onConfirm={() => {
            run(deleteUser(sim, dialog.user), `User ${dialog.user} deleted.`, { name: "users" });
            setDialog(null);
          }}
        />
      )}
      {dialog?.kind === "delete-group" && (
        <ConfirmDialog
          title={`Delete ${dialog.group}?`}
          description={<p>Users in the group lose the permissions the group gives them.</p>}
          phrase={dialog.group}
          confirmLabel="Delete"
          onClose={() => setDialog(null)}
          onConfirm={() => {
            run(deleteGroup(sim, dialog.group), `User group ${dialog.group} deleted.`, { name: "groups" });
            setDialog(null);
          }}
        />
      )}
      {dialog?.kind === "add-to-groups" && (
        <AddToGroupsDialog
          sim={sim}
          userName={dialog.user}
          onClose={() => setDialog(null)}
          onSave={(groups) => {
            const user = findUser(sim, dialog.user);
            run(setUserGroups(sim, dialog.user, [...new Set([...(user?.groups ?? []), ...groups])]), `Added ${dialog.user} to ${groups.join(", ")}.`);
            setDialog(null);
          }}
        />
      )}
      {dialog?.kind === "group-permissions" && (
        <PolicyPickerDialog
          initial={findGroup(sim, dialog.group)?.policies ?? []}
          title={`Attach permission policies to ${dialog.group}`}
          onClose={() => setDialog(null)}
          onSave={(policies) => {
            run(setGroupPolicies(sim, dialog.group, policies), "Policies attached to the user group.");
            setDialog(null);
          }}
        />
      )}
    </LabConsoleFrame>
  );
}

/* ---------------------------------------------------------------------- */
/* Dashboard and MFA                                                      */
/* ---------------------------------------------------------------------- */

function DashboardView({ sim, go }: { sim: IamState; go: (view: View) => void }) {
  const counts = [
    { label: "User groups", value: sim.groups.length, view: { name: "groups" } as View },
    { label: "Users", value: sim.users.length, view: { name: "users" } as View },
    { label: "Roles", value: 2, view: null },
    { label: "Policies", value: 0, view: { name: "policies" } as View },
    { label: "Identity providers", value: 0, view: null },
  ];
  return (
    <div>
      <PageHeading title="IAM Dashboard" info />
      <Card title="Security recommendations" count={2} className="mb-4">
        <ul className="divide-y divide-[#eef2f7] border-t border-[#eef2f7]">
          <li className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5">
            <div className="flex items-start gap-2.5">
              {sim.rootMfa ? <StatusIndicator tone="ok">Root user has MFA</StatusIndicator> : <StatusIndicator tone="error">Add MFA for root user</StatusIndicator>}
              <p className="text-[12.5px] text-[#536780]">
                {sim.rootMfa
                  ? "Having multi-factor authentication (MFA) for the root user improves security for this account."
                  : "Add MFA for the root user. The root user can do anything in the account, including closing it."}
              </p>
            </div>
            {!sim.rootMfa && (
              <Button variant="primary" onClick={() => go({ name: "assign-mfa" })}>
                Add MFA
              </Button>
            )}
          </li>
          <li className="flex flex-wrap items-center gap-2.5 px-5 py-3.5">
            <StatusIndicator tone="ok">Root user has no active access keys</StatusIndicator>
            <p className="text-[12.5px] text-[#536780]">Using access keys attached to an IAM user instead of the root user improves security.</p>
          </li>
        </ul>
      </Card>
      <Card title="IAM resources" description="Resources in this AWS account" className="mb-4">
        <dl className="grid grid-cols-2 gap-4 border-t border-[#eef2f7] px-5 py-4 sm:grid-cols-5">
          {counts.map((item) => (
            <div key={item.label}>
              <dt className="text-[12.5px] font-semibold text-[#536780]">{item.label}</dt>
              <dd className="mt-1 text-[22px] font-bold">
                {item.view ? (
                  <button type="button" onClick={() => go(item.view!)} className="text-[#2453d4] hover:underline">
                    {item.value}
                  </button>
                ) : (
                  <span className="text-[#334a68]">{item.value}</span>
                )}
              </dd>
            </div>
          ))}
        </dl>
      </Card>
      <DetailsCard
        title="AWS Account"
        columns={2}
        items={[
          { label: "Account ID", value: <span className="font-mono">{ACCOUNT_ID}</span> },
          { label: "Sign-in URL for IAM users in this account", value: <span className="break-all font-mono">https://{ACCOUNT_ID}.signin.aws.amazon.com/console</span> },
        ]}
      />
    </div>
  );
}

function AssignMfaView({
  go,
  onAssign,
}: {
  go: (view: View) => void;
  onAssign: (input: { deviceName: string; type: MfaDeviceType; code1: string; code2: string }) => string | null;
}) {
  const [step, setStep] = useState(0);
  const [deviceName, setDeviceName] = useState("");
  const [type, setType] = useState<MfaDeviceType>("authenticator");
  const [code1, setCode1] = useState("");
  const [code2, setCode2] = useState("");
  const [shown, setShown] = useState(1);
  const [error, setError] = useState<string | null>(null);

  return (
    <AwsWizard
      title="Assign MFA device"
      steps={["Select MFA device", "Set up device"]}
      step={step}
      onStep={setStep}
      onCancel={() => go({ name: "dashboard" })}
      submitLabel="Add MFA"
      error={error}
      validate={(current) => (current === 0 ? (validateMfaDeviceName(deviceName) ?? (type !== "authenticator" ? "This lab uses the simulated authenticator app. Choose Authenticator app." : null)) : null)}
      onSubmit={() => setError(onAssign({ deviceName, type, code1, code2 }))}
      breadcrumbs={[iamCrumb(go), { label: "Root user" }, { label: "Assign MFA device" }]}
    >
      {step === 0 ? (
        <>
          <FormSection title="MFA device name" description="Enter a meaningful name to identify this device.">
            <Field id="mfa-name" label="Device name" description="Maximum 128 characters. Use alphanumeric and '+ = , . @ - _' characters.">
              <TextInput id="mfa-name" value={deviceName} onChange={(event) => setDeviceName(event.target.value)} placeholder="root-phone" autoComplete="off" />
            </Field>
          </FormSection>
          <Card title="MFA device" description="Select an MFA device type to use with the root user." className="mt-4">
            <div className="border-t border-[#eef2f7] px-5 py-4">
              <RadioCards
                legend="MFA device"
                name="mfa-type"
                value={type}
                onChange={setType}
                columns={1}
                options={[
                  { value: "passkey", label: "Passkey or security key", description: "Authenticate using your fingerprint, face, or screen lock.", disabled: true },
                  { value: "authenticator", label: "Authenticator app", description: "Authenticate using a code generated by an app installed on your mobile device or computer." },
                  { value: "hardware", label: "Hardware TOTP token", description: "Authenticate using a code generated by a hardware token.", disabled: true },
                ]}
              />
            </div>
          </Card>
        </>
      ) : (
        <Card title="Set up device" className="mt-1">
          <ol className="space-y-5 border-t border-[#eef2f7] px-5 py-4 text-[13px] leading-6">
            <li>
              <p className="font-semibold">1. Install a compatible application on your mobile device or computer.</p>
              <p className="text-[#536780]">In this lab, a simulated authenticator app is shown below.</p>
            </li>
            <li>
              <p className="font-semibold">2. Use your authenticator app to scan the QR code.</p>
              <div className="mt-2 grid max-w-md gap-4 rounded-lg border border-dashed border-[#bfd0e7] bg-[#f8fafd] p-4 sm:grid-cols-2">
                <div aria-hidden="true" className="grid aspect-square w-28 grid-cols-7 gap-0.5 rounded bg-white p-2 ring-1 ring-[#d7e2f2]">
                  {Array.from({ length: 49 }, (_, index) => (
                    <span key={index} className={(index * 7 + (index % 5)) % 3 === 0 ? "bg-[#142d4e]" : "bg-white"} />
                  ))}
                </div>
                <div>
                  <p className="text-[12px] font-semibold uppercase tracking-wide text-[#536780]">Simulated authenticator</p>
                  <p className="mt-1 text-[12.5px] text-[#536780]">root@sandbox ({deviceName || "device"})</p>
                  <p className="mt-2 font-mono text-[24px] font-bold tracking-[0.2em]" aria-live="polite">
                    {AUTHENTICATOR_CODES[shown - 1]}
                  </p>
                  {shown === 1 && (
                    <Button variant="link" onClick={() => setShown(2)}>
                      Wait 30 seconds for the next code
                    </Button>
                  )}
                </div>
              </div>
            </li>
            <li>
              <p className="font-semibold">3. Type two consecutive MFA codes below.</p>
              <div className="mt-2 grid max-w-md gap-3 sm:grid-cols-2">
                <Field id="mfa-code-1" label="MFA code 1">
                  <TextInput id="mfa-code-1" inputMode="numeric" value={code1} onChange={(event) => setCode1(event.target.value)} autoComplete="one-time-code" />
                </Field>
                <Field id="mfa-code-2" label="MFA code 2">
                  <TextInput id="mfa-code-2" inputMode="numeric" value={code2} onChange={(event) => setCode2(event.target.value)} autoComplete="one-time-code" />
                </Field>
              </div>
            </li>
          </ol>
        </Card>
      )}
    </AwsWizard>
  );
}

/* ---------------------------------------------------------------------- */
/* Account settings                                                       */
/* ---------------------------------------------------------------------- */

function describePolicy(policy: PasswordPolicy): string[] {
  if (!policy.custom) {
    return [
      "Password minimum length: 8 characters",
      "Include a minimum of three of the following mix of character types: uppercase, lowercase, numbers, and non-alphanumeric characters",
      "Must not be identical to your AWS account name or email address",
    ];
  }
  const lines = [`Password minimum length: ${policy.minLength} characters`];
  if (policy.requireUppercase) lines.push("Require at least one uppercase letter from the Latin alphabet (A-Z)");
  if (policy.requireLowercase) lines.push("Require at least one lowercase letter from the Latin alphabet (a-z)");
  if (policy.requireNumbers) lines.push("Require at least one number");
  if (policy.requireSymbols) lines.push("Require at least one non-alphanumeric character (! @ # $ % ^ & * ( ) _ + - = [ ] { } | ')");
  lines.push(policy.expireDays ? `Password expires in ${policy.expireDays} day(s)` : "Never expire password");
  if (policy.allowChange) lines.push("Allow users to change their own password");
  if (policy.preventReuse) lines.push(`Remember last ${policy.preventReuse} password(s) and prevent reuse`);
  return lines;
}

function AccountSettingsView({ sim, go }: { sim: IamState; go: (view: View) => void }) {
  return (
    <div>
      <Breadcrumbs items={[iamCrumb(go), { label: "Account settings" }]} />
      <PageHeading title="Account settings" info />
      <Card
        title="Password policy"
        description="The password policy sets the password requirements for IAM users."
        actions={<Button onClick={() => go({ name: "edit-password-policy" })}>Edit</Button>}
        className="mb-4"
      >
        <div className="border-t border-[#eef2f7] px-5 py-4">
          <p className="text-[13px] font-semibold">
            {sim.passwordPolicy.custom ? "This AWS account uses a custom password policy." : "This AWS account uses the following default password policy:"}
          </p>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-[13px] text-[#334a68]">
            {describePolicy(sim.passwordPolicy).map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        </div>
      </Card>
      <Card title="Security Token Service (STS)" description="Session tokens from the global endpoint are valid in AWS Regions that are enabled by default.">
        <p className="border-t border-[#eef2f7] px-5 py-4 text-[13px] text-[#536780]">Not part of this lab.</p>
      </Card>
    </div>
  );
}

function EditPasswordPolicyView({
  initial,
  go,
  onSave,
}: {
  initial: PasswordPolicy;
  go: (view: View) => void;
  onSave: (policy: PasswordPolicy) => string | null;
}) {
  const [policy, setPolicy] = useState<PasswordPolicy>(initial.custom ? initial : { ...DEFAULT_PASSWORD_POLICY, custom: false });
  const [minLength, setMinLength] = useState(String(initial.minLength));
  const [expire, setExpire] = useState(initial.expireDays ? String(initial.expireDays) : "");
  const [reuse, setReuse] = useState(initial.preventReuse ? String(initial.preventReuse) : "");
  const [error, setError] = useState<string | null>(null);
  const update = (patch: Partial<PasswordPolicy>) => setPolicy((current) => ({ ...current, ...patch }));
  const cancel = () => go({ name: "account-settings" });

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        setError(
          onSave({
            ...policy,
            minLength: Number(minLength),
            expireDays: expire === "" ? null : Number(expire),
            preventReuse: reuse === "" ? null : Number(reuse),
          }),
        );
      }}
      noValidate
    >
      <Breadcrumbs items={[iamCrumb(go), { label: "Account settings", onClick: cancel }, { label: "Edit password policy" }]} />
      <PageHeading title="Edit password policy" info />
      <Card title="Password policy" className="mb-4">
        <div className="space-y-5 border-t border-[#eef2f7] px-5 py-4">
          <RadioCards
            legend="Password policy"
            name="policy-mode"
            value={policy.custom ? "custom" : "default"}
            onChange={(value) => update({ custom: value === "custom" })}
            options={[
              { value: "default", label: "IAM default", description: "Apply default password requirements." },
              { value: "custom", label: "Custom", description: "Apply customized password requirements." },
            ]}
          />
          {policy.custom && (
            <>
              <Field id="min-length" label="Password minimum length" description="Enforce a minimum length of characters. Needs to be between 6 and 128.">
                <div className="flex max-w-[200px] items-center gap-2">
                  <TextInput id="min-length" type="number" min={6} max={128} value={minLength} onChange={(event) => setMinLength(event.target.value)} />
                  <span className="text-[13px] text-[#536780]">characters</span>
                </div>
              </Field>
              <fieldset className="space-y-2">
                <legend className="text-[13px] font-semibold">Password strength</legend>
                <Checkbox label="Require at least one uppercase letter from the Latin alphabet (A-Z)" checked={policy.requireUppercase} onChange={(value) => update({ requireUppercase: value })} />
                <Checkbox label="Require at least one lowercase letter from the Latin alphabet (a-z)" checked={policy.requireLowercase} onChange={(value) => update({ requireLowercase: value })} />
                <Checkbox label="Require at least one number" checked={policy.requireNumbers} onChange={(value) => update({ requireNumbers: value })} />
                <Checkbox label="Require at least one non-alphanumeric character (! @ # $ % ^ & * ( ) _ + - = [ ] { } | ')" checked={policy.requireSymbols} onChange={(value) => update({ requireSymbols: value })} />
              </fieldset>
              <fieldset className="space-y-3">
                <legend className="text-[13px] font-semibold">Other requirements</legend>
                <Checkbox
                  label="Turn on password expiration"
                  checked={expire !== ""}
                  onChange={(value) => setExpire(value ? "90" : "")}
                />
                {expire !== "" && (
                  <div className="ml-6 flex max-w-[220px] items-center gap-2">
                    <input aria-label="Expire passwords in days" type="number" className={inputClass} value={expire} onChange={(event) => setExpire(event.target.value)} />
                    <span className="text-[13px] text-[#536780]">day(s)</span>
                  </div>
                )}
                <Checkbox label="Allow users to change their own password" checked={policy.allowChange} onChange={(value) => update({ allowChange: value })} />
                <Checkbox label="Prevent password reuse" checked={reuse !== ""} onChange={(value) => setReuse(value ? "5" : "")} />
                {reuse !== "" && (
                  <div className="ml-6 flex max-w-[220px] items-center gap-2">
                    <span className="text-[13px] text-[#536780]">Remember</span>
                    <input aria-label="Passwords to remember" type="number" className={inputClass} value={reuse} onChange={(event) => setReuse(event.target.value)} />
                    <span className="text-[13px] text-[#536780]">password(s)</span>
                  </div>
                )}
              </fieldset>
            </>
          )}
        </div>
      </Card>
      {error && <Alert kind="error">{error}</Alert>}
      <FormActions onCancel={cancel} submitLabel="Save changes" />
    </form>
  );
}

/* ---------------------------------------------------------------------- */
/* User groups                                                            */
/* ---------------------------------------------------------------------- */

function GroupsView({ sim, go, onDelete }: { sim: IamState; go: (view: View) => void; onDelete: (group: string) => void }) {
  const [selected, setSelected] = useState<string[]>([]);
  return (
    <div>
      <Breadcrumbs items={[iamCrumb(go), { label: "User groups" }]} />
      <DataTable
        label="User groups"
        title="User groups"
        description="A user group is a collection of IAM users. Use groups to specify permissions for a collection of users."
        rows={sim.groups}
        rowKey={(group) => group.name}
        selectable
        selected={selected}
        onSelect={setSelected}
        filterPlaceholder="Search"
        actions={
          <>
            <RefreshButton />
            <Button disabled={selected.length === 0} onClick={() => onDelete(selected[0])}>
              Delete
            </Button>
            <Button variant="primary" onClick={() => go({ name: "create-group" })}>
              Create group
            </Button>
          </>
        }
        emptyTitle="No resources to display"
        emptyBody="Create a group to give the same permissions to several users."
        columns={[
          { header: "Group name", text: (group) => group.name, cell: (group) => <RowLink onClick={() => go({ name: "group", group: group.name })}>{group.name}</RowLink> },
          { header: "Users", cell: (group) => sim.users.filter((user) => user.groups.includes(group.name)).length },
          { header: "Permissions", cell: (group) => (group.policies.length ? "Defined" : <span className="text-[#b0661f]">Not defined</span>) },
          { header: "Creation time", cell: (group) => formatDate(group.createdAt) },
        ]}
      />
    </div>
  );
}

function PolicyTable({ selected, onSelect }: { selected: string[]; onSelect: (policies: string[]) => void }) {
  return (
    <DataTable
      label="Permissions policies"
      title="Attach permissions policies"
      description="You can attach up to 10 policies to this user group. All the users in this group will have the permissions that are defined in the selected policies."
      rows={MANAGED_POLICIES}
      rowKey={(policy) => policy.name}
      selectable
      multiSelect
      selected={selected}
      onSelect={onSelect}
      filterPlaceholder="Filter by Type: All types"
      columns={[
        { header: "Policy name", text: (policy) => policy.name, cell: (policy) => <span className="font-medium text-[#142d4e]">{policy.name}</span> },
        { header: "Type", cell: (policy) => policy.type },
        { header: "Description", text: (policy) => policy.description, cell: (policy) => <span className="whitespace-normal">{policy.description}</span>, className: "min-w-[260px]" },
      ]}
    />
  );
}

function CreateGroupView({
  sim,
  go,
  onCreate,
}: {
  sim: IamState;
  go: (view: View) => void;
  onCreate: (input: { name: string; users: string[]; policies: string[] }) => string | null;
}) {
  const [name, setName] = useState("");
  const [users, setUsers] = useState<string[]>([]);
  const [policies, setPolicies] = useState<string[]>([]);
  const [showErrors, setShowErrors] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const nameError = validateGroupName(sim, name);
  const cancel = () => go({ name: "groups" });

  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        setShowErrors(true);
        if (!nameError) {
          setError(onCreate({ name, users, policies }));
        }
      }}
    >
      <Breadcrumbs items={[iamCrumb(go), { label: "User groups", onClick: cancel }, { label: "Create user group" }]} />
      <PageHeading title="Create user group" />
      <FormSection title="Name the group">
        <Field
          id="group-name"
          label="User group name"
          description="Enter a meaningful name to identify this group. Maximum 128 characters. Use alphanumeric and '+=,.@-_' characters."
          error={showErrors ? nameError : null}
        >
          <TextInput id="group-name" value={name} onChange={(event) => setName(event.target.value)} placeholder="WebsiteReaders" autoComplete="off" aria-invalid={Boolean(showErrors && nameError)} />
        </Field>
      </FormSection>
      <div className="mt-4">
        <DataTable
          label="Users"
          title="Add users to the group - optional"
          description="An IAM user can be a member of up to 10 groups."
          rows={sim.users}
          rowKey={(user) => user.name}
          selectable
          multiSelect
          selected={users}
          onSelect={setUsers}
          emptyTitle="No resources to display"
          columns={[
            { header: "User name", text: (user) => user.name, cell: (user) => user.name },
            { header: "Groups", cell: (user) => user.groups.length },
            { header: "Creation time", cell: (user) => formatDate(user.createdAt) },
          ]}
        />
      </div>
      <div className="mt-4">
        <PolicyTable selected={policies} onSelect={setPolicies} />
      </div>
      {error && (
        <div className="mt-4">
          <Alert kind="error">{error}</Alert>
        </div>
      )}
      <FormActions onCancel={cancel} submitLabel="Create user group" />
    </form>
  );
}

function GroupDetailView({
  sim,
  groupName,
  go,
  onEditPermissions,
  onRemovePolicy,
}: {
  sim: IamState;
  groupName: string;
  go: (view: View) => void;
  onEditPermissions: () => void;
  onRemovePolicy: (policy: string) => void;
}) {
  const group = findGroup(sim, groupName)!;
  const [tab, setTab] = useState<"users" | "permissions" | "access-advisor">("users");
  const members = sim.users.filter((user) => user.groups.includes(group.name));
  return (
    <div>
      <Breadcrumbs items={[iamCrumb(go), { label: "User groups", onClick: () => go({ name: "groups" }) }, { label: group.name }]} />
      <PageHeading title={group.name} info />
      <DetailsCard
        title="Summary"
        items={[
          { label: "User group name", value: group.name },
          { label: "Creation time", value: formatDate(group.createdAt) },
          { label: "ARN", value: <span className="break-all font-mono text-[12.5px]">{groupArn(group.name)}</span> },
        ]}
      />
      <Tabs
        label="Group details"
        active={tab}
        onChange={setTab}
        tabs={[
          { id: "users", label: `Users (${members.length})` },
          { id: "permissions", label: "Permissions" },
          { id: "access-advisor", label: "Access Advisor", disabled: true },
        ]}
      />
      {tab === "users" ? (
        <DataTable
          label="Users in this group"
          title="Users in this group"
          rows={members}
          rowKey={(user) => user.name}
          emptyTitle="No resources to display"
          columns={[
            { header: "User name", cell: (user) => <RowLink onClick={() => go({ name: "user", user: user.name, tab: "permissions" })}>{user.name}</RowLink> },
            { header: "Creation time", cell: (user) => formatDate(user.createdAt) },
          ]}
        />
      ) : (
        <DataTable
          label="Permissions policies"
          title="Permissions policies"
          description="You can attach up to 10 managed policies."
          rows={group.policies}
          rowKey={(policy) => policy}
          actions={<Button variant="primary" onClick={onEditPermissions}>Add permissions</Button>}
          emptyTitle="No resources to display"
          columns={[
            { header: "Policy name", cell: (policy) => <span className="font-medium">{policy}</span> },
            { header: "Type", cell: (policy) => MANAGED_POLICIES.find((item) => item.name === policy)?.type },
            { header: "", cell: (policy) => <Button variant="link" onClick={() => onRemovePolicy(policy)}>Remove</Button> },
          ]}
        />
      )}
    </div>
  );
}

function PolicyPickerDialog({
  initial,
  title,
  onClose,
  onSave,
}: {
  initial: string[];
  title: string;
  onClose: () => void;
  onSave: (policies: string[]) => void;
}) {
  const [policies, setPolicies] = useState(initial);
  return (
    <Modal
      title={title}
      onClose={onClose}
      wide
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" onClick={() => onSave(policies)}>
            Attach policies
          </Button>
        </>
      }
    >
      <PolicyTable selected={policies} onSelect={setPolicies} />
    </Modal>
  );
}

/* ---------------------------------------------------------------------- */
/* Users                                                                  */
/* ---------------------------------------------------------------------- */

function UsersView({ sim, go, onDelete }: { sim: IamState; go: (view: View) => void; onDelete: (user: string) => void }) {
  const [selected, setSelected] = useState<string[]>([]);
  return (
    <div>
      <Breadcrumbs items={[iamCrumb(go), { label: "Users" }]} />
      <DataTable
        label="Users"
        title="Users"
        description="An IAM user is an identity with long-term credentials that is used to interact with AWS in an account."
        rows={sim.users}
        rowKey={(user) => user.name}
        selectable
        selected={selected}
        onSelect={setSelected}
        filterPlaceholder="Search"
        actions={
          <>
            <RefreshButton />
            <Button disabled={selected.length === 0} onClick={() => onDelete(selected[0])}>
              Delete
            </Button>
            <Button variant="primary" onClick={() => go({ name: "create-user" })}>
              Create user
            </Button>
          </>
        }
        emptyTitle="No resources to display"
        columns={[
          { header: "User name", text: (user) => user.name, cell: (user) => <RowLink onClick={() => go({ name: "user", user: user.name, tab: "permissions" })}>{user.name}</RowLink> },
          { header: "Groups", cell: (user) => user.groups.length },
          { header: "Last activity", cell: () => "-" },
          { header: "MFA", cell: () => "-" },
          { header: "Password age", cell: (user) => (user.consoleAccess ? "Today" : "-") },
          { header: "Console last sign-in", cell: (user) => (user.consoleAccess ? "Never" : "-") },
        ]}
      />
    </div>
  );
}

const STEP_NAMES = ["Specify user details", "Set permissions", "Review and create"];

function CreateUserView({
  sim,
  go,
  onCreate,
}: {
  sim: IamState;
  go: (view: View) => void;
  onCreate: (input: CreateUserInput) => string | null;
}) {
  const [step, setStep] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [input, setInput] = useState<CreateUserInput>({
    name: "",
    consoleAccess: false,
    accessType: "identity-center",
    passwordMode: "autogenerated",
    customPassword: "",
    resetRequired: true,
    permissionMode: "group",
    groups: [],
    policies: [],
  });
  const update = (patch: Partial<CreateUserInput>) => setInput((current) => ({ ...current, ...patch }));
  const cancel = () => go({ name: "users" });

  return (
    <AwsWizard
      title="Create user"
      steps={STEP_NAMES}
      step={step}
      onStep={setStep}
      onCancel={cancel}
      submitLabel="Create user"
      validate={(current) => validateCreateUserStep(sim, input, current)}
      error={error}
      onSubmit={() => setError(onCreate(input))}
      breadcrumbs={[iamCrumb(go), { label: "Users", onClick: cancel }, { label: "Create user" }]}
    >
      {step === 0 && (
        <FormSection title="User details">
          <Field id="user-name" label="User name" description="The user name can have up to 64 characters. Valid characters: A-Z, a-z, 0-9, and + = , . @ _ - (hyphen)">
            <TextInput id="user-name" value={input.name} onChange={(event) => update({ name: event.target.value })} autoComplete="off" spellCheck={false} />
          </Field>
          <Checkbox
            label="Provide user access to the AWS Management Console - optional"
            description="If you're providing console access to a person, it's a best practice to manage their access in IAM Identity Center."
            checked={input.consoleAccess}
            onChange={(value) => update({ consoleAccess: value })}
          />
          {input.consoleAccess && (
            <>
              <RadioCards
                legend="Are you providing console access to a person?"
                name="access-type"
                value={input.accessType}
                onChange={(value) => update({ accessType: value })}
                columns={1}
                options={[
                  { value: "identity-center", label: "Specify a user in Identity Center", badge: "Recommended", description: "We recommend that you use Identity Center to provide console access to a person." },
                  { value: "iam-user", label: "I want to create an IAM user", description: "We recommend that you create IAM users only if you need to enable programmatic access through access keys, service-specific credentials, or a backup credential for emergency account access." },
                ]}
              />
              {input.accessType === "iam-user" && (
                <>
                  <RadioCards
                    legend="Console password"
                    name="password-mode"
                    value={input.passwordMode}
                    onChange={(value) => update({ passwordMode: value })}
                    columns={1}
                    options={[
                      { value: "autogenerated", label: "Autogenerated password", description: "You can view the password after you create the user." },
                      { value: "custom", label: "Custom password", description: "Enter a custom password for the user." },
                    ]}
                  />
                  {input.passwordMode === "custom" && (
                    <Field id="custom-password" label="Custom password" description={describePolicy(sim.passwordPolicy)[0]}>
                      <TextInput id="custom-password" type="password" value={input.customPassword} onChange={(event) => update({ customPassword: event.target.value })} />
                    </Field>
                  )}
                  <Checkbox
                    label="Users must create a new password at next sign-in - Recommended"
                    description="Users automatically get the IAMUserChangePassword policy to allow them to change their own password."
                    checked={input.resetRequired}
                    onChange={(value) => update({ resetRequired: value })}
                  />
                </>
              )}
            </>
          )}
        </FormSection>
      )}

      {step === 1 && (
        <>
          <Card title="Permissions options" className="mt-1">
            <div className="border-t border-[#eef2f7] px-5 py-4">
              <RadioCards
                legend="Permissions options"
                name="permission-mode"
                value={input.permissionMode}
                onChange={(value) => update({ permissionMode: value })}
                columns={3}
                options={[
                  { value: "group", label: "Add user to group", description: "Add user to an existing group, or create a new group. We recommend using groups to manage user permissions by job function." },
                  { value: "copy", label: "Copy permissions", description: "Copy all group memberships, attached managed policies, and inline policies from an existing user.", disabled: true },
                  { value: "direct", label: "Attach policies directly", description: "Attach a managed policy directly to a user. As a best practice, we recommend attaching policies to a group instead." },
                ]}
              />
            </div>
          </Card>
          {input.permissionMode === "group" ? (
            <DataTable
              label="User groups"
              title="User groups"
              rows={sim.groups}
              rowKey={(group) => group.name}
              selectable
              multiSelect
              selected={input.groups}
              onSelect={(groups) => update({ groups })}
              filterPlaceholder="Search"
              emptyTitle="No groups"
              emptyBody="Create a user group first, then come back to add the user to it."
              columns={[
                { header: "Group name", text: (group) => group.name, cell: (group) => group.name },
                { header: "Users", cell: (group) => sim.users.filter((user) => user.groups.includes(group.name)).length },
                { header: "Attached policies", cell: (group) => group.policies.join(", ") || "-" },
              ]}
            />
          ) : (
            <>
              <Alert kind="warning">As a best practice, we recommend attaching policies to a group instead.</Alert>
              <PolicyTable selected={input.policies} onSelect={(policies) => update({ policies })} />
            </>
          )}
        </>
      )}

      {step === 2 && (
        <>
          <DetailsCard
            title="User details"
            items={[
              { label: "User name", value: input.name.trim() },
              { label: "Console password type", value: input.consoleAccess ? (input.passwordMode === "custom" ? "Custom password" : "Autogenerated") : "None" },
              { label: "Require password reset", value: input.consoleAccess && input.resetRequired ? "Yes" : "No" },
            ]}
          />
          <DataTable
            label="Permissions summary"
            title="Permissions summary"
            rows={[
              ...(input.permissionMode === "group" ? input.groups.map((name) => ({ name, type: "Group", usedAs: "Permissions group" })) : []),
              ...(input.permissionMode === "direct" ? input.policies.map((name) => ({ name, type: "AWS managed", usedAs: "Permissions policy" })) : []),
              ...(input.consoleAccess && input.resetRequired ? [{ name: "IAMUserChangePassword", type: "AWS managed", usedAs: "Permissions policy" }] : []),
            ]}
            rowKey={(row) => row.name}
            emptyTitle="No permissions"
            emptyBody="This user won't be able to do anything until you give them permissions."
            columns={[
              { header: "Name", cell: (row) => row.name },
              { header: "Type", cell: (row) => row.type },
              { header: "Used as", cell: (row) => row.usedAs },
            ]}
          />
        </>
      )}
    </AwsWizard>
  );
}

function UserDetailView({
  sim,
  userName,
  tab,
  go,
  onTab,
  onAddToGroups,
  onRemoveGroup,
  onDetachPolicy,
  onSimulate,
}: {
  sim: IamState;
  userName: string;
  tab: UserTab;
  go: (view: View) => void;
  onTab: (tab: UserTab) => void;
  onAddToGroups: () => void;
  onRemoveGroup: (group: string) => void;
  onDetachPolicy: (policy: string) => void;
  onSimulate: () => void;
}) {
  const user = findUser(sim, userName)!;
  const policies = effectivePolicies(sim, user);
  return (
    <div>
      <Breadcrumbs items={[iamCrumb(go), { label: "Users", onClick: () => go({ name: "users" }) }, { label: user.name }]} />
      <PageHeading title={user.name} info actions={<Button onClick={onSimulate}>Simulate</Button>} />
      <DetailsCard
        title="Summary"
        items={[
          { label: "ARN", value: <span className="break-all font-mono text-[12.5px]">{userArn(user.name)}</span> },
          { label: "Console access", value: user.consoleAccess ? (user.resetRequired ? "Enabled, password reset required" : "Enabled without MFA") : "Disabled" },
          { label: "Created", value: formatDate(user.createdAt) },
        ]}
      />
      <Tabs
        label="User details"
        active={tab}
        onChange={onTab}
        tabs={[
          { id: "permissions", label: "Permissions" },
          { id: "groups", label: `Groups (${user.groups.length})` },
          { id: "security", label: "Security credentials" },
        ]}
      />
      {tab === "permissions" && (
        <DataTable
          label="Permissions policies"
          title="Permissions policies"
          description="Permissions are defined by policies attached to the user directly or through groups."
          rows={policies}
          rowKey={(row) => `${row.policy}-${row.via}`}
          emptyTitle="No resources to display"
          columns={[
            { header: "Policy name", cell: (row) => <span className="font-medium">{row.policy}</span> },
            { header: "Type", cell: (row) => MANAGED_POLICIES.find((item) => item.name === row.policy)?.type },
            { header: "Attached via", cell: (row) => row.via },
            {
              header: "",
              cell: (row) => (row.via === "Attached directly" ? <Button variant="link" onClick={() => onDetachPolicy(row.policy)}>Remove</Button> : null),
            },
          ]}
        />
      )}
      {tab === "groups" && (
        <DataTable
          label="User groups membership"
          title="User groups membership"
          description="A user group is a collection of IAM users. Use groups to specify permissions for a collection of users."
          rows={user.groups}
          rowKey={(group) => group}
          actions={<Button variant="primary" onClick={onAddToGroups}>Add user to groups</Button>}
          emptyTitle="No resources to display"
          columns={[
            { header: "Group name", cell: (group) => <RowLink onClick={() => go({ name: "group", group })}>{group}</RowLink> },
            { header: "Attached policies", cell: (group) => findGroup(sim, group)?.policies.join(", ") || "-" },
            { header: "", cell: (group) => <Button variant="link" onClick={() => onRemoveGroup(group)}>Remove</Button> },
          ]}
        />
      )}
      {tab === "security" && (
        <Card title="Console sign-in">
          <dl className="grid gap-4 border-t border-[#eef2f7] px-5 py-4 sm:grid-cols-3">
            <KeyValue label="Console sign-in link">
              <span className="break-all font-mono text-[12.5px]">https://{ACCOUNT_ID}.signin.aws.amazon.com/console</span>
            </KeyValue>
            <KeyValue label="Console password">{user.consoleAccess ? "Set (never used)" : "Not enabled"}</KeyValue>
            <KeyValue label="Multi-factor authentication (MFA)">
              <StatusPill tone="off">No MFA devices</StatusPill>
            </KeyValue>
          </dl>
        </Card>
      )}
    </div>
  );
}

function AddToGroupsDialog({
  sim,
  userName,
  onClose,
  onSave,
}: {
  sim: IamState;
  userName: string;
  onClose: () => void;
  onSave: (groups: string[]) => void;
}) {
  const user = findUser(sim, userName);
  const available = sim.groups.filter((group) => !user?.groups.includes(group.name));
  const [groups, setGroups] = useState<string[]>([]);
  return (
    <Modal
      title={`Add ${userName} to groups`}
      onClose={onClose}
      wide
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" disabled={groups.length === 0} onClick={() => onSave(groups)}>
            Add to groups
          </Button>
        </>
      }
    >
      <DataTable
        label="User groups"
        title="User groups"
        rows={available}
        rowKey={(group) => group.name}
        selectable
        multiSelect
        selected={groups}
        onSelect={setGroups}
        emptyTitle="No other groups"
        columns={[
          { header: "Group name", cell: (group) => group.name },
          { header: "Attached policies", cell: (group) => group.policies.join(", ") || "-" },
        ]}
      />
    </Modal>
  );
}

/* ---------------------------------------------------------------------- */
/* Policies and the policy simulator                                      */
/* ---------------------------------------------------------------------- */

function PoliciesView({ go }: { go: (view: View) => void }) {
  return (
    <div>
      <Breadcrumbs items={[iamCrumb(go), { label: "Policies" }]} />
      <DataTable
        label="Policies"
        title="Policies"
        description="A policy is an object in AWS that defines permissions."
        rows={MANAGED_POLICIES}
        rowKey={(policy) => policy.name}
        filterPlaceholder="Filter by Type"
        columns={[
          { header: "Policy name", text: (policy) => policy.name, cell: (policy) => <span className="font-medium">{policy.name}</span> },
          { header: "Type", cell: (policy) => policy.type },
          { header: "ARN", cell: (policy) => <span className="font-mono text-[12px]">{policyArn(policy.name)}</span> },
          { header: "Description", text: (policy) => policy.description, cell: (policy) => <span className="whitespace-normal">{policy.description}</span>, className: "min-w-[260px]" },
        ]}
      />
    </div>
  );
}

function SimulatorView({ sim, onRun }: { sim: IamState; onRun: (user: string, actions: string[]) => string | null }) {
  const [user, setUser] = useState(sim.simulation?.user ?? sim.users[0]?.name ?? "");
  const [actions, setActions] = useState<string[]>(sim.simulation?.results.map((result) => result.action) ?? []);
  const [error, setError] = useState<string | null>(null);
  const results = sim.simulation && sim.simulation.user === user ? sim.simulation.results : null;

  return (
    <div>
      <PageHeading
        title="IAM Policy Simulator"
        description="Test the identity-based policies attached to a user. The simulator evaluates the policies and shows whether each action is allowed or denied."
      />
      <div className="grid gap-4 lg:grid-cols-[260px_minmax(0,1fr)]">
        <Card title="Users, Groups, and Roles" headingLevel={2}>
          <div className="space-y-3 border-t border-[#eef2f7] px-5 py-4">
            {sim.users.length === 0 ? (
              <p className="text-[13px] text-[#536780]">No users yet. Create a user first.</p>
            ) : (
              <Field id="sim-user" label="Users">
                <Select id="sim-user" value={user} onChange={setUser} options={sim.users.map((item) => ({ value: item.name, label: item.name }))} />
              </Field>
            )}
            {user && findUser(sim, user) && (
              <div className="text-[12.5px] text-[#536780]">
                <p className="font-semibold text-[#142d4e]">Policies</p>
                <ul className="mt-1 space-y-0.5">
                  {effectivePolicies(sim, findUser(sim, user)!).map((row) => (
                    <li key={`${row.policy}-${row.via}`}>
                      ✓ {row.policy} <span className="text-[#8b98aa]">({row.via})</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </Card>
        <Card title="Policy Simulator">
          <div className="space-y-4 border-t border-[#eef2f7] px-5 py-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <Field id="sim-service" label="Select service">
                <Select id="sim-service" value="s3" onChange={() => undefined} options={[{ value: "s3", label: "Amazon S3" }]} />
              </Field>
              <fieldset>
                <legend className="text-[13px] font-semibold">Select actions</legend>
                <div className="mt-1.5 space-y-1.5">
                  {S3_ACTIONS.map((action) => (
                    <label key={action} className="flex items-center gap-2 font-mono text-[12.5px]">
                      <input
                        type="checkbox"
                        checked={actions.includes(action)}
                        onChange={(event) =>
                          setActions((current) => (event.target.checked ? [...current, action] : current.filter((item) => item !== action)))
                        }
                        className="size-4 accent-[#2453d4]"
                      />
                      {action}
                    </label>
                  ))}
                </div>
              </fieldset>
            </div>
            {error && <Alert kind="error">{error}</Alert>}
            <Button
              variant="primary"
              disabled={!user}
              onClick={() => setError(onRun(user, S3_ACTIONS.filter((action) => actions.includes(action))))}
            >
              Run Simulation
            </Button>
          </div>
          {results && (
            <div className="overflow-x-auto border-t border-[#eef2f7]">
              <table aria-label="Simulation results" className="w-full min-w-[560px] text-left text-[13.5px]">
                <thead>
                  <tr className="border-b border-[#d7e2f2] text-[12.5px] font-semibold text-[#334a68]">
                    <th scope="col" className="px-5 py-2">Service</th>
                    <th scope="col" className="px-3 py-2">Action</th>
                    <th scope="col" className="px-3 py-2">Resource</th>
                    <th scope="col" className="px-3 py-2">Permission</th>
                  </tr>
                </thead>
                <tbody>
                  {results.map((result) => (
                    <tr key={result.action} className="border-b border-[#eef2f7] last:border-b-0">
                      <td className="px-5 py-2.5">Amazon S3</td>
                      <td className="px-3 py-2.5 font-mono text-[12.5px]">{result.action.replace("s3:", "")}</td>
                      <td className="px-3 py-2.5">*</td>
                      <td className="px-3 py-2.5">
                        {result.decision === "allowed" ? (
                          <StatusIndicator tone="ok">allowed · 1 matching statement ({result.matchedPolicy})</StatusIndicator>
                        ) : (
                          <StatusIndicator tone="error">denied · Implicitly denied (no matching statements)</StatusIndicator>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
