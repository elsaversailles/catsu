"use client";

import Alert from "@cloudscape-design/components/alert";
import Badge from "@cloudscape-design/components/badge";
import Box from "@cloudscape-design/components/box";
import Button from "@cloudscape-design/components/button";
import Checkbox from "@cloudscape-design/components/checkbox";
import Container from "@cloudscape-design/components/container";
import ContentLayout from "@cloudscape-design/components/content-layout";
import CopyToClipboard from "@cloudscape-design/components/copy-to-clipboard";
import Form from "@cloudscape-design/components/form";
import FormField from "@cloudscape-design/components/form-field";
import Grid from "@cloudscape-design/components/grid";
import Header from "@cloudscape-design/components/header";
import Input from "@cloudscape-design/components/input";
import Link from "@cloudscape-design/components/link";
import Modal from "@cloudscape-design/components/modal";
import Pagination from "@cloudscape-design/components/pagination";
import RadioGroup from "@cloudscape-design/components/radio-group";
import Select from "@cloudscape-design/components/select";
import SpaceBetween from "@cloudscape-design/components/space-between";
import Table from "@cloudscape-design/components/table";
import Tabs from "@cloudscape-design/components/tabs";
import TextFilter from "@cloudscape-design/components/text-filter";
import Tiles from "@cloudscape-design/components/tiles";
import Wizard from "@cloudscape-design/components/wizard";
import { useCallback, useMemo, useState, type ReactNode } from "react";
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
import { AwsConsoleFrame } from "./aws/aws-frame";
import { ConfirmModal, Crumbs, Details, NOT_IN_LAB, Status } from "./aws/aws-ui";
import type { NavGroup } from "./console-shell";
import { nowIso, useConsole, useLabState, type Flash } from "./kit";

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

type ManagedPolicy = (typeof MANAGED_POLICIES)[number];

const dateFormat = new Intl.DateTimeFormat("en-US", { month: "long", day: "numeric", year: "numeric" });
const formatDate = (iso: string) => dateFormat.format(new Date(iso));

const info = <Link variant="info">Info</Link>;
const SIGN_IN_URL = `https://${ACCOUNT_ID}.signin.aws.amazon.com/console`;

const iamCrumb = (go: (view: View) => void) => ({ label: "IAM", onClick: () => go({ name: "dashboard" }) });

/** Case-insensitive match for the tables' text filters. */
const matches = (query: string, ...texts: string[]) => texts.some((text) => text.toLowerCase().includes(query.trim().toLowerCase()));

const pagination = (
  <Pagination
    currentPageIndex={1}
    pagesCount={1}
    ariaLabels={{ nextPageLabel: "Next page", previousPageLabel: "Previous page", pageLabel: (page) => `Page ${page}` }}
  />
);

/** A table's empty state. */
function Empty({ title, body, action }: { title: string; body?: ReactNode; action?: ReactNode }) {
  return (
    <Box textAlign="center" color="inherit">
      <SpaceBetween size="m">
        <div>
          <Box variant="strong" color="inherit">
            {title}
          </Box>
          {body && (
            <Box variant="p" color="inherit">
              {body}
            </Box>
          )}
        </div>
        {action}
      </SpaceBetween>
    </Box>
  );
}

function wizardStrings(title: string, submitButton: string) {
  return {
    stepNumberLabel: (step: number) => `Step ${step}`,
    collapsedStepsLabel: (step: number, count: number) => `Step ${step} of ${count}`,
    skipToButtonLabel: (step: { title: string }) => `Skip to ${step.title}`,
    navigationAriaLabel: `${title} steps`,
    cancelButton: "Cancel",
    previousButton: "Previous",
    nextButton: "Next",
    submitButton,
    optional: "optional",
  };
}

export function IamConsole() {
  const [sim, setSim] = useLabState<IamState>(createInitialIamState);
  const [dialog, setDialog] = useState<Dialog>(null);
  const state = useConsole<View>({ name: "dashboard" }, { entries: { iam: { name: "dashboard" } } });
  const { view, go, setFlash } = state;
  const tasks = useMemo(() => iamLabTasks(sim), [sim]);

  /** Applies a simulator result. Returns the error message when it fails. */
  const run = useCallback(
    (result: IamResult, success?: string, next?: View): string | null => {
      if (!result.ok) {
        return result.error;
      }
      setSim(result.state);
      const message: Flash = success ? { kind: "success", message: success } : null;
      if (next) {
        go(next, message);
      } else {
        setFlash(message);
      }
      return null;
    },
    [go, setFlash, setSim],
  );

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
      content = <GroupsView sim={sim} go={go} onDelete={(group) => setDialog({ kind: "delete-group", group })} />;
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
        <Alert type="error">The user group no longer exists.</Alert>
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
        <Alert type="error">The user no longer exists.</Alert>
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
    <AwsConsoleFrame
      labId="secure-account"
      provider="aws"
      tasks={tasks}
      console={state}
      productLabel="IAM"
      navTitle="Identity and Access Management (IAM)"
      regionLabel="Global"
      navGroups={navGroups}
      resources={() => iamProjectResources(sim)}
    >
      {content}

      {dialog?.kind === "delete-user" && (
        <ConfirmModal
          title={`Delete ${dialog.user}?`}
          description="Deleting the user removes their sign-in, access keys and group memberships. You can't undo this."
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
        <ConfirmModal
          title={`Delete ${dialog.group}?`}
          description="Users in the group lose the permissions the group gives them."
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
    </AwsConsoleFrame>
  );
}

/* ---------------------------------------------------------------------- */
/* Dashboard and MFA                                                      */
/* ---------------------------------------------------------------------- */

function DashboardView({ sim, go }: { sim: IamState; go: (view: View) => void }) {
  const counts: Array<{ label: string; value: number; view: View | null }> = [
    { label: "User groups", value: sim.groups.length, view: { name: "groups" } },
    { label: "Users", value: sim.users.length, view: { name: "users" } },
    { label: "Roles", value: 2, view: null },
    { label: "Policies", value: 0, view: { name: "policies" } },
    { label: "Identity providers", value: 0, view: null },
  ];
  return (
    <ContentLayout
      header={
        <Header variant="h1" info={info}>
          IAM Dashboard
        </Header>
      }
    >
      <SpaceBetween size="l">
        <Container header={<Header variant="h2" counter="(2)">Security recommendations</Header>}>
          <SpaceBetween size="l">
            <SpaceBetween direction="horizontal" size="m" alignItems="center">
              {sim.rootMfa ? <Status tone="ok">Root user has MFA</Status> : <Status tone="error">Add MFA for root user</Status>}
              <Box color="text-body-secondary">
                {sim.rootMfa
                  ? "Having multi-factor authentication (MFA) for the root user improves security for this account."
                  : "Add MFA for the root user. The root user can do anything in the account, including closing it."}
              </Box>
              {!sim.rootMfa && (
                <Button variant="primary" onClick={() => go({ name: "assign-mfa" })}>
                  Add MFA
                </Button>
              )}
            </SpaceBetween>
            <SpaceBetween direction="horizontal" size="m" alignItems="center">
              <Status tone="ok">Root user has no active access keys</Status>
              <Box color="text-body-secondary">Using access keys attached to an IAM user instead of the root user improves security.</Box>
            </SpaceBetween>
          </SpaceBetween>
        </Container>

        <Container header={<Header variant="h2" description="Resources in this AWS account">IAM resources</Header>}>
          <Details
            columns={4}
            items={counts.map((item) => ({
              label: item.label,
              value: (
                <Box variant="awsui-value-large">
                  {item.view ? (
                    <Button variant="inline-link" onClick={() => go(item.view!)}>
                      {String(item.value)}
                    </Button>
                  ) : (
                    item.value
                  )}
                </Box>
              ),
            }))}
          />
        </Container>

        <Container header={<Header variant="h2">AWS Account</Header>}>
          <Details
            columns={2}
            items={[
              { label: "Account ID", value: <Box variant="code">{ACCOUNT_ID}</Box> },
              { label: "Sign-in URL for IAM users in this account", value: <Box variant="code">{SIGN_IN_URL}</Box> },
            ]}
          />
        </Container>
      </SpaceBetween>
    </ContentLayout>
  );
}

/** The simulated authenticator's QR code: decoration only. */
function FakeQrCode() {
  return (
    <div
      aria-hidden="true"
      style={{
        display: "grid",
        gridTemplateColumns: "repeat(7, 1fr)",
        gap: 2,
        width: 112,
        height: 112,
        padding: 8,
        background: "#fff",
        border: "1px solid #d1d5db",
        borderRadius: 4,
      }}
    >
      {Array.from({ length: 49 }, (_, index) => (
        <span key={index} style={{ background: (index * 7 + (index % 5)) % 3 === 0 ? "#0f1b2a" : "#fff" }} />
      ))}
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
  const [stepError, setStepError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const cancel = () => go({ name: "dashboard" });

  const validate = (current: number) =>
    current === 0
      ? (validateMfaDeviceName(deviceName) ?? (type !== "authenticator" ? "This lab uses the simulated authenticator app. Choose Authenticator app." : null))
      : null;

  function navigate(target: number) {
    const problem = target > step ? validate(step) : null;
    setStepError(problem);
    if (!problem) {
      setStep(target);
      window.scrollTo?.({ top: 0 });
    }
  }

  const errorText = stepError ?? error;

  return (
    <ContentLayout breadcrumbs={<Crumbs items={[iamCrumb(go), { label: "Root user" }, { label: "Assign MFA device" }]} />}>
      <Wizard
        activeStepIndex={step}
        onNavigate={({ detail }) => navigate(detail.requestedStepIndex)}
        onCancel={cancel}
        onSubmit={() => {
          const problem = validate(step);
          setStepError(problem);
          if (!problem) {
            setError(onAssign({ deviceName, type, code1, code2 }));
          }
        }}
        i18nStrings={wizardStrings("Assign MFA device", "Add MFA")}
        steps={[
          {
            title: "Select MFA device",
            errorText: step === 0 ? errorText : undefined,
            content: (
              <SpaceBetween size="l">
                <Container header={<Header variant="h2" description="Enter a meaningful name to identify this device.">MFA device name</Header>}>
                  <FormField label="Device name" description="Maximum 128 characters. Use alphanumeric and '+ = , . @ - _' characters.">
                    <Input value={deviceName} onChange={({ detail }) => setDeviceName(detail.value)} placeholder="root-phone" autoComplete={false} />
                  </FormField>
                </Container>
                <Container header={<Header variant="h2" description="Select an MFA device type to use with the root user.">MFA device</Header>}>
                  <Tiles
                    ariaLabel="MFA device"
                    value={type}
                    onChange={({ detail }) => setType(detail.value as MfaDeviceType)}
                    columns={1}
                    items={[
                      {
                        value: "passkey",
                        label: "Passkey or security key",
                        description: "Authenticate using your fingerprint, face, or screen lock.",
                        disabled: true,
                      },
                      {
                        value: "authenticator",
                        label: "Authenticator app",
                        description: "Authenticate using a code generated by an app installed on your mobile device or computer.",
                      },
                      {
                        value: "hardware",
                        label: "Hardware TOTP token",
                        description: "Authenticate using a code generated by a hardware token.",
                        disabled: true,
                      },
                    ]}
                  />
                </Container>
              </SpaceBetween>
            ),
          },
          {
            title: "Set up device",
            errorText: step === 1 ? errorText : undefined,
            content: (
              <Container header={<Header variant="h2">Set up device</Header>}>
                <SpaceBetween size="l">
                  <div>
                    <Box variant="strong">1. Install a compatible application on your mobile device or computer.</Box>
                    <Box color="text-body-secondary">In this lab, a simulated authenticator app is shown below.</Box>
                  </div>
                  <SpaceBetween size="s">
                    <Box variant="strong">2. Use your authenticator app to scan the QR code.</Box>
                    <SpaceBetween direction="horizontal" size="l" alignItems="center">
                      <FakeQrCode />
                      <div>
                        <Box variant="awsui-key-label">Simulated authenticator</Box>
                        <Box color="text-body-secondary">root@sandbox ({deviceName || "device"})</Box>
                        <div aria-live="polite">
                          <Box variant="awsui-value-large" fontWeight="bold">
                            {AUTHENTICATOR_CODES[shown - 1]}
                          </Box>
                        </div>
                        {shown === 1 && (
                          <Button variant="inline-link" onClick={() => setShown(2)}>
                            Wait 30 seconds for the next code
                          </Button>
                        )}
                      </div>
                    </SpaceBetween>
                  </SpaceBetween>
                  <SpaceBetween size="s">
                    <Box variant="strong">3. Type two consecutive MFA codes below.</Box>
                    <SpaceBetween direction="horizontal" size="m">
                      <FormField label="MFA code 1">
                        <Input inputMode="numeric" value={code1} onChange={({ detail }) => setCode1(detail.value)} autoComplete="one-time-code" />
                      </FormField>
                      <FormField label="MFA code 2">
                        <Input inputMode="numeric" value={code2} onChange={({ detail }) => setCode2(detail.value)} autoComplete="one-time-code" />
                      </FormField>
                    </SpaceBetween>
                  </SpaceBetween>
                </SpaceBetween>
              </Container>
            ),
          },
        ]}
      />
    </ContentLayout>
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
    <ContentLayout
      breadcrumbs={<Crumbs items={[iamCrumb(go), { label: "Account settings" }]} />}
      header={
        <Header variant="h1" info={info}>
          Account settings
        </Header>
      }
    >
      <SpaceBetween size="l">
        <Container
          header={
            <Header
              variant="h2"
              description="The password policy sets the password requirements for IAM users."
              actions={<Button onClick={() => go({ name: "edit-password-policy" })}>Edit</Button>}
            >
              Password policy
            </Header>
          }
        >
          <SpaceBetween size="xs">
            <Box variant="strong">
              {sim.passwordPolicy.custom ? "This AWS account uses a custom password policy." : "This AWS account uses the following default password policy:"}
            </Box>
            <ul style={{ margin: 0, paddingLeft: 20 }}>
              {describePolicy(sim.passwordPolicy).map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          </SpaceBetween>
        </Container>
        <Container
          header={
            <Header variant="h2" description="Session tokens from the global endpoint are valid in AWS Regions that are enabled by default.">
              Security Token Service (STS)
            </Header>
          }
        >
          <Box color="text-body-secondary">{NOT_IN_LAB}.</Box>
        </Container>
      </SpaceBetween>
    </ContentLayout>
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
    <ContentLayout
      breadcrumbs={<Crumbs items={[iamCrumb(go), { label: "Account settings", onClick: cancel }, { label: "Edit password policy" }]} />}
      header={
        <Header variant="h1" info={info}>
          Edit password policy
        </Header>
      }
    >
      <form
        noValidate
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
      >
        <Form errorText={error} actions={<FormButtons onCancel={cancel} submitLabel="Save changes" />}>
          <Container header={<Header variant="h2">Password policy</Header>}>
            <SpaceBetween size="l">
              <Tiles
                ariaLabel="Password policy"
                value={policy.custom ? "custom" : "default"}
                onChange={({ detail }) => update({ custom: detail.value === "custom" })}
                columns={2}
                items={[
                  { value: "default", label: "IAM default", description: "Apply default password requirements." },
                  { value: "custom", label: "Custom", description: "Apply customized password requirements." },
                ]}
              />
              {policy.custom && (
                <>
                  <FormField
                    label="Password minimum length"
                    description="Enforce a minimum length of characters. Needs to be between 6 and 128."
                    constraintText="characters"
                  >
                    <Input type="number" inputMode="numeric" value={minLength} onChange={({ detail }) => setMinLength(detail.value)} />
                  </FormField>
                  <SpaceBetween size="xs">
                    <Box variant="awsui-key-label">Password strength</Box>
                    <Checkbox checked={policy.requireUppercase} onChange={({ detail }) => update({ requireUppercase: detail.checked })}>
                      Require at least one uppercase letter from the Latin alphabet (A-Z)
                    </Checkbox>
                    <Checkbox checked={policy.requireLowercase} onChange={({ detail }) => update({ requireLowercase: detail.checked })}>
                      Require at least one lowercase letter from the Latin alphabet (a-z)
                    </Checkbox>
                    <Checkbox checked={policy.requireNumbers} onChange={({ detail }) => update({ requireNumbers: detail.checked })}>
                      Require at least one number
                    </Checkbox>
                    <Checkbox checked={policy.requireSymbols} onChange={({ detail }) => update({ requireSymbols: detail.checked })}>
                      Require at least one non-alphanumeric character (! @ # $ % ^ &amp; * ( ) _ + - = [ ] {"{ }"} | &apos;)
                    </Checkbox>
                  </SpaceBetween>
                  <SpaceBetween size="xs">
                    <Box variant="awsui-key-label">Other requirements</Box>
                    <Checkbox checked={expire !== ""} onChange={({ detail }) => setExpire(detail.checked ? "90" : "")}>
                      Turn on password expiration
                    </Checkbox>
                    {expire !== "" && (
                      <SpaceBetween direction="horizontal" size="xs" alignItems="center">
                        <Input type="number" ariaLabel="Expire passwords in days" value={expire} onChange={({ detail }) => setExpire(detail.value)} />
                        <Box color="text-body-secondary">day(s)</Box>
                      </SpaceBetween>
                    )}
                    <Checkbox checked={policy.allowChange} onChange={({ detail }) => update({ allowChange: detail.checked })}>
                      Allow users to change their own password
                    </Checkbox>
                    <Checkbox checked={reuse !== ""} onChange={({ detail }) => setReuse(detail.checked ? "5" : "")}>
                      Prevent password reuse
                    </Checkbox>
                    {reuse !== "" && (
                      <SpaceBetween direction="horizontal" size="xs" alignItems="center">
                        <Box color="text-body-secondary">Remember</Box>
                        <Input type="number" ariaLabel="Passwords to remember" value={reuse} onChange={({ detail }) => setReuse(detail.value)} />
                        <Box color="text-body-secondary">password(s)</Box>
                      </SpaceBetween>
                    )}
                  </SpaceBetween>
                </>
              )}
            </SpaceBetween>
          </Container>
        </Form>
      </form>
    </ContentLayout>
  );
}

/** The Save / Cancel row under every edit page. */
function FormButtons({ onCancel, submitLabel }: { onCancel: () => void; submitLabel: string }) {
  return (
    <SpaceBetween direction="horizontal" size="xs">
      <Button formAction="none" variant="link" onClick={onCancel}>
        Cancel
      </Button>
      <Button variant="primary">{submitLabel}</Button>
    </SpaceBetween>
  );
}

/* ---------------------------------------------------------------------- */
/* User groups                                                            */
/* ---------------------------------------------------------------------- */

function GroupsView({ sim, go, onDelete }: { sim: IamState; go: (view: View) => void; onDelete: (group: string) => void }) {
  const [query, setQuery] = useState("");
  const [selectedName, setSelectedName] = useState<string | null>(null);
  const selected = selectedName ? findGroup(sim, selectedName) : undefined;
  const rows = sim.groups.filter((group) => matches(query, group.name));

  return (
    <ContentLayout breadcrumbs={<Crumbs items={[iamCrumb(go), { label: "User groups" }]} />}>
      <Table
        variant="full-page"
        items={rows}
        trackBy="name"
        selectionType="single"
        selectedItems={selected ? [selected] : []}
        onSelectionChange={({ detail }) => setSelectedName(detail.selectedItems[0]?.name ?? null)}
        ariaLabels={{
          selectionGroupLabel: "User group selection",
          itemSelectionLabel: (_, group) => `Select ${group.name}`,
          tableLabel: "User groups",
        }}
        header={
          <Header
            variant="h1"
            counter={`(${sim.groups.length})`}
            info={info}
            description="A user group is a collection of IAM users. Use groups to specify permissions for a collection of users."
            actions={
              <SpaceBetween direction="horizontal" size="xs">
                <Button iconName="refresh" ariaLabel="Refresh" onClick={() => setQuery((value) => value)} />
                <Button disabled={!selected} onClick={() => selected && onDelete(selected.name)}>
                  Delete
                </Button>
                <Button variant="primary" onClick={() => go({ name: "create-group" })}>
                  Create group
                </Button>
              </SpaceBetween>
            }
          >
            User groups
          </Header>
        }
        filter={
          <TextFilter
            filteringText={query}
            onChange={({ detail }) => setQuery(detail.filteringText)}
            filteringPlaceholder="Search"
            filteringAriaLabel="Search user groups"
          />
        }
        pagination={pagination}
        columnDefinitions={[
          {
            id: "name",
            header: "Group name",
            isRowHeader: true,
            cell: (group) => (
              <Button variant="inline-link" onClick={() => go({ name: "group", group: group.name })}>
                {group.name}
              </Button>
            ),
          },
          { id: "users", header: "Users", cell: (group) => sim.users.filter((user) => user.groups.includes(group.name)).length },
          {
            id: "permissions",
            header: "Permissions",
            cell: (group) => (group.policies.length ? "Defined" : <Status tone="pending">Not defined</Status>),
          },
          { id: "created", header: "Creation time", cell: (group) => formatDate(group.createdAt) },
        ]}
        empty={
          sim.groups.length === 0 ? (
            <Empty title="No resources to display" body="Create a group to give the same permissions to several users." />
          ) : (
            <Empty title="No matches" body={`No user groups match "${query}".`} />
          )
        }
      />
    </ContentLayout>
  );
}

function PolicyTable({
  selected,
  onSelect,
  variant = "container",
}: {
  selected: string[];
  onSelect: (policies: string[]) => void;
  variant?: "container" | "embedded";
}) {
  const [query, setQuery] = useState("");
  const rows = MANAGED_POLICIES.filter((policy) => matches(query, policy.name, policy.description));
  return (
    <Table<ManagedPolicy>
      variant={variant}
      items={rows}
      trackBy="name"
      selectionType="multi"
      selectedItems={MANAGED_POLICIES.filter((policy) => selected.includes(policy.name))}
      onSelectionChange={({ detail }) => onSelect(detail.selectedItems.map((policy) => policy.name))}
      ariaLabels={{
        selectionGroupLabel: "Policy selection",
        allItemsSelectionLabel: () => "Select all policies",
        itemSelectionLabel: (_, policy) => `Select ${policy.name}`,
        tableLabel: "Permissions policies",
      }}
      header={
        <Header
          variant="h2"
          counter={selected.length ? `(${selected.length}/${MANAGED_POLICIES.length})` : `(${MANAGED_POLICIES.length})`}
          description="You can attach up to 10 policies to this user group. All the users in this group will have the permissions that are defined in the selected policies."
        >
          Attach permissions policies
        </Header>
      }
      filter={
        <TextFilter
          filteringText={query}
          onChange={({ detail }) => setQuery(detail.filteringText)}
          filteringPlaceholder="Filter by Type: All types"
          filteringAriaLabel="Filter policies"
        />
      }
      columnDefinitions={[
        { id: "name", header: "Policy name", isRowHeader: true, cell: (policy) => policy.name },
        { id: "type", header: "Type", cell: (policy) => policy.type },
        { id: "description", header: "Description", cell: (policy) => policy.description, minWidth: 260 },
      ]}
      wrapLines
      empty={<Empty title="No matches" body={`No policies match "${query}".`} />}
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
    <ContentLayout
      breadcrumbs={<Crumbs items={[iamCrumb(go), { label: "User groups", onClick: cancel }, { label: "Create user group" }]} />}
      header={<Header variant="h1">Create user group</Header>}
    >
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
        <Form errorText={error} actions={<FormButtons onCancel={cancel} submitLabel="Create user group" />}>
          <SpaceBetween size="l">
            <Container header={<Header variant="h2">Name the group</Header>}>
              <FormField
                label="User group name"
                description="Enter a meaningful name to identify this group. Maximum 128 characters. Use alphanumeric and '+=,.@-_' characters."
                errorText={showErrors ? nameError : null}
              >
                <Input
                  value={name}
                  onChange={({ detail }) => setName(detail.value)}
                  placeholder="WebsiteReaders"
                  autoComplete={false}
                  invalid={Boolean(showErrors && nameError)}
                />
              </FormField>
            </Container>
            <Table
              variant="container"
              items={sim.users}
              trackBy="name"
              selectionType="multi"
              selectedItems={sim.users.filter((user) => users.includes(user.name))}
              onSelectionChange={({ detail }) => setUsers(detail.selectedItems.map((user) => user.name))}
              ariaLabels={{
                selectionGroupLabel: "User selection",
                allItemsSelectionLabel: () => "Select all users",
                itemSelectionLabel: (_, user) => `Select ${user.name}`,
                tableLabel: "Users",
              }}
              header={
                <Header variant="h2" counter={`(${sim.users.length})`} description="An IAM user can be a member of up to 10 groups.">
                  Add users to the group - optional
                </Header>
              }
              columnDefinitions={[
                { id: "name", header: "User name", isRowHeader: true, cell: (user) => user.name },
                { id: "groups", header: "Groups", cell: (user) => user.groups.length },
                { id: "created", header: "Creation time", cell: (user) => formatDate(user.createdAt) },
              ]}
              empty={<Empty title="No resources to display" />}
            />
            <PolicyTable selected={policies} onSelect={setPolicies} />
          </SpaceBetween>
        </Form>
      </form>
    </ContentLayout>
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
  const [tab, setTab] = useState<"users" | "permissions">("users");
  const members = sim.users.filter((user) => user.groups.includes(group.name));
  const policies = group.policies.map((name) => ({ name }));

  return (
    <ContentLayout
      breadcrumbs={<Crumbs items={[iamCrumb(go), { label: "User groups", onClick: () => go({ name: "groups" }) }, { label: group.name }]} />}
      header={
        <Header variant="h1" info={info}>
          {group.name}
        </Header>
      }
    >
      <SpaceBetween size="l">
        <Container header={<Header variant="h2">Summary</Header>}>
          <Details
            items={[
              { label: "User group name", value: group.name },
              { label: "Creation time", value: formatDate(group.createdAt) },
              {
                label: "ARN",
                value: (
                  <CopyToClipboard
                    variant="inline"
                    textToCopy={groupArn(group.name)}
                    copyButtonAriaLabel="Copy ARN"
                    copySuccessText="ARN copied"
                    copyErrorText="ARN couldn't be copied"
                  />
                ),
              },
            ]}
          />
        </Container>
        <Tabs
          ariaLabel="Group details"
          activeTabId={tab}
          onChange={({ detail }) => setTab(detail.activeTabId as "users" | "permissions")}
          tabs={[
            {
              id: "users",
              label: `Users (${members.length})`,
              content: (
                <Table
                  variant="container"
                  items={members}
                  trackBy="name"
                  ariaLabels={{ tableLabel: "Users in this group" }}
                  header={
                    <Header variant="h2" counter={`(${members.length})`}>
                      Users in this group
                    </Header>
                  }
                  columnDefinitions={[
                    {
                      id: "name",
                      header: "User name",
                      isRowHeader: true,
                      cell: (user) => (
                        <Button variant="inline-link" onClick={() => go({ name: "user", user: user.name, tab: "permissions" })}>
                          {user.name}
                        </Button>
                      ),
                    },
                    { id: "created", header: "Creation time", cell: (user) => formatDate(user.createdAt) },
                  ]}
                  empty={<Empty title="No resources to display" />}
                />
              ),
            },
            {
              id: "permissions",
              label: "Permissions",
              content: (
                <Table
                  variant="container"
                  items={policies}
                  trackBy="name"
                  ariaLabels={{ tableLabel: "Permissions policies" }}
                  header={
                    <Header
                      variant="h2"
                      counter={`(${policies.length})`}
                      description="You can attach up to 10 managed policies."
                      actions={
                        <Button variant="primary" onClick={onEditPermissions}>
                          Add permissions
                        </Button>
                      }
                    >
                      Permissions policies
                    </Header>
                  }
                  columnDefinitions={[
                    { id: "name", header: "Policy name", isRowHeader: true, cell: (policy) => policy.name },
                    { id: "type", header: "Type", cell: (policy) => MANAGED_POLICIES.find((item) => item.name === policy.name)?.type },
                    {
                      id: "actions",
                      header: "",
                      cell: (policy) => (
                        <Button variant="inline-link" ariaLabel={`Remove ${policy.name}`} onClick={() => onRemovePolicy(policy.name)}>
                          Remove
                        </Button>
                      ),
                    },
                  ]}
                  empty={<Empty title="No resources to display" />}
                />
              ),
            },
            { id: "access-advisor", label: "Access Advisor", disabled: true, disabledReason: NOT_IN_LAB },
          ]}
        />
      </SpaceBetween>
    </ContentLayout>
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
      visible
      size="large"
      header={title}
      onDismiss={onClose}
      closeAriaLabel="Close dialog"
      footer={
        <Box float="right">
          <SpaceBetween direction="horizontal" size="xs">
            <Button variant="link" onClick={onClose}>
              Cancel
            </Button>
            <Button variant="primary" onClick={() => onSave(policies)}>
              Attach policies
            </Button>
          </SpaceBetween>
        </Box>
      }
    >
      <PolicyTable selected={policies} onSelect={setPolicies} variant="embedded" />
    </Modal>
  );
}

/* ---------------------------------------------------------------------- */
/* Users                                                                  */
/* ---------------------------------------------------------------------- */

function UsersView({ sim, go, onDelete }: { sim: IamState; go: (view: View) => void; onDelete: (user: string) => void }) {
  const [query, setQuery] = useState("");
  const [selectedName, setSelectedName] = useState<string | null>(null);
  const selected = selectedName ? findUser(sim, selectedName) : undefined;
  const rows = sim.users.filter((user) => matches(query, user.name));

  return (
    <ContentLayout breadcrumbs={<Crumbs items={[iamCrumb(go), { label: "Users" }]} />}>
      <Table
        variant="full-page"
        items={rows}
        trackBy="name"
        selectionType="single"
        selectedItems={selected ? [selected] : []}
        onSelectionChange={({ detail }) => setSelectedName(detail.selectedItems[0]?.name ?? null)}
        ariaLabels={{
          selectionGroupLabel: "User selection",
          itemSelectionLabel: (_, user) => `Select ${user.name}`,
          tableLabel: "Users",
        }}
        header={
          <Header
            variant="h1"
            counter={`(${sim.users.length})`}
            info={info}
            description="An IAM user is an identity with long-term credentials that is used to interact with AWS in an account."
            actions={
              <SpaceBetween direction="horizontal" size="xs">
                <Button iconName="refresh" ariaLabel="Refresh" onClick={() => setQuery((value) => value)} />
                <Button disabled={!selected} onClick={() => selected && onDelete(selected.name)}>
                  Delete
                </Button>
                <Button variant="primary" onClick={() => go({ name: "create-user" })}>
                  Create user
                </Button>
              </SpaceBetween>
            }
          >
            Users
          </Header>
        }
        filter={
          <TextFilter
            filteringText={query}
            onChange={({ detail }) => setQuery(detail.filteringText)}
            filteringPlaceholder="Search"
            filteringAriaLabel="Search users"
          />
        }
        pagination={pagination}
        columnDefinitions={[
          {
            id: "name",
            header: "User name",
            isRowHeader: true,
            cell: (user) => (
              <Button variant="inline-link" onClick={() => go({ name: "user", user: user.name, tab: "permissions" })}>
                {user.name}
              </Button>
            ),
          },
          { id: "groups", header: "Groups", cell: (user) => user.groups.length },
          { id: "activity", header: "Last activity", cell: () => "-" },
          { id: "mfa", header: "MFA", cell: () => "-" },
          { id: "password-age", header: "Password age", cell: (user) => (user.consoleAccess ? "Today" : "-") },
          { id: "sign-in", header: "Console last sign-in", cell: (user) => (user.consoleAccess ? "Never" : "-") },
        ]}
        empty={
          sim.users.length === 0 ? (
            <Empty title="No resources to display" />
          ) : (
            <Empty title="No matches" body={`No users match "${query}".`} />
          )
        }
      />
    </ContentLayout>
  );
}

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
  const [stepError, setStepError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [groupQuery, setGroupQuery] = useState("");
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
  const errorText = stepError ?? error;

  function navigate(target: number) {
    const problem = target > step ? validateCreateUserStep(sim, input, step) : null;
    setStepError(problem);
    if (!problem) {
      setStep(target);
      window.scrollTo?.({ top: 0 });
    }
  }

  const groupRows = sim.groups.filter((group) => matches(groupQuery, group.name));
  const summary = [
    ...(input.permissionMode === "group" ? input.groups.map((name) => ({ name, type: "Group", usedAs: "Permissions group" })) : []),
    ...(input.permissionMode === "direct" ? input.policies.map((name) => ({ name, type: "AWS managed", usedAs: "Permissions policy" })) : []),
    ...(input.consoleAccess && input.resetRequired ? [{ name: "IAMUserChangePassword", type: "AWS managed", usedAs: "Permissions policy" }] : []),
  ];

  return (
    <ContentLayout breadcrumbs={<Crumbs items={[iamCrumb(go), { label: "Users", onClick: cancel }, { label: "Create user" }]} />}>
      <Wizard
        activeStepIndex={step}
        onNavigate={({ detail }) => navigate(detail.requestedStepIndex)}
        onCancel={cancel}
        onSubmit={() => {
          const problem = validateCreateUserStep(sim, input, step);
          setStepError(problem);
          if (!problem) {
            setError(onCreate(input));
          }
        }}
        i18nStrings={wizardStrings("Create user", "Create user")}
        steps={[
          {
            title: "Specify user details",
            errorText: step === 0 ? errorText : undefined,
            content: (
              <Container header={<Header variant="h2">User details</Header>}>
                <SpaceBetween size="l">
                  <FormField
                    label="User name"
                    description="The user name can have up to 64 characters. Valid characters: A-Z, a-z, 0-9, and + = , . @ _ - (hyphen)"
                  >
                    <Input value={input.name} onChange={({ detail }) => update({ name: detail.value })} autoComplete={false} spellcheck={false} />
                  </FormField>
                  <Checkbox
                    checked={input.consoleAccess}
                    onChange={({ detail }) => update({ consoleAccess: detail.checked })}
                    description="If you're providing console access to a person, it's a best practice to manage their access in IAM Identity Center."
                  >
                    Provide user access to the AWS Management Console - optional
                  </Checkbox>
                  {input.consoleAccess && (
                    <>
                      <FormField label="Are you providing console access to a person?" stretch>
                        <Tiles
                          value={input.accessType}
                          onChange={({ detail }) => update({ accessType: detail.value as CreateUserInput["accessType"] })}
                          columns={1}
                          items={[
                            {
                              value: "identity-center",
                              label: (
                                <SpaceBetween direction="horizontal" size="xs">
                                  <span>Specify a user in Identity Center</span>
                                  <Badge color="green">Recommended</Badge>
                                </SpaceBetween>
                              ),
                              description: "We recommend that you use Identity Center to provide console access to a person.",
                            },
                            {
                              value: "iam-user",
                              label: "I want to create an IAM user",
                              description:
                                "We recommend that you create IAM users only if you need to enable programmatic access through access keys, service-specific credentials, or a backup credential for emergency account access.",
                            },
                          ]}
                        />
                      </FormField>
                      {input.accessType === "iam-user" && (
                        <>
                          <FormField label="Console password">
                            <RadioGroup
                              value={input.passwordMode}
                              onChange={({ detail }) => update({ passwordMode: detail.value as CreateUserInput["passwordMode"] })}
                              items={[
                                { value: "autogenerated", label: "Autogenerated password", description: "You can view the password after you create the user." },
                                { value: "custom", label: "Custom password", description: "Enter a custom password for the user." },
                              ]}
                            />
                          </FormField>
                          {input.passwordMode === "custom" && (
                            <FormField label="Custom password" description={describePolicy(sim.passwordPolicy)[0]}>
                              <Input type="password" value={input.customPassword} onChange={({ detail }) => update({ customPassword: detail.value })} />
                            </FormField>
                          )}
                          <Checkbox
                            checked={input.resetRequired}
                            onChange={({ detail }) => update({ resetRequired: detail.checked })}
                            description="Users automatically get the IAMUserChangePassword policy to allow them to change their own password."
                          >
                            Users must create a new password at next sign-in - Recommended
                          </Checkbox>
                        </>
                      )}
                    </>
                  )}
                </SpaceBetween>
              </Container>
            ),
          },
          {
            title: "Set permissions",
            errorText: step === 1 ? errorText : undefined,
            content: (
              <SpaceBetween size="l">
                <Container header={<Header variant="h2">Permissions options</Header>}>
                  <Tiles
                    ariaLabel="Permissions options"
                    value={input.permissionMode}
                    onChange={({ detail }) => update({ permissionMode: detail.value as CreateUserInput["permissionMode"] })}
                    columns={3}
                    items={[
                      {
                        value: "group",
                        label: "Add user to group",
                        description:
                          "Add user to an existing group, or create a new group. We recommend using groups to manage user permissions by job function.",
                      },
                      {
                        value: "copy",
                        label: "Copy permissions",
                        description: "Copy all group memberships, attached managed policies, and inline policies from an existing user.",
                        disabled: true,
                      },
                      {
                        value: "direct",
                        label: "Attach policies directly",
                        description: "Attach a managed policy directly to a user. As a best practice, we recommend attaching policies to a group instead.",
                      },
                    ]}
                  />
                </Container>
                {input.permissionMode === "group" ? (
                  <Table
                    variant="container"
                    items={groupRows}
                    trackBy="name"
                    selectionType="multi"
                    selectedItems={sim.groups.filter((group) => input.groups.includes(group.name))}
                    onSelectionChange={({ detail }) => update({ groups: detail.selectedItems.map((group) => group.name) })}
                    ariaLabels={{
                      selectionGroupLabel: "User group selection",
                      allItemsSelectionLabel: () => "Select all user groups",
                      itemSelectionLabel: (_, group) => `Select ${group.name}`,
                      tableLabel: "User groups",
                    }}
                    header={
                      <Header variant="h2" counter={`(${sim.groups.length})`}>
                        User groups
                      </Header>
                    }
                    filter={
                      <TextFilter
                        filteringText={groupQuery}
                        onChange={({ detail }) => setGroupQuery(detail.filteringText)}
                        filteringPlaceholder="Search"
                        filteringAriaLabel="Search user groups"
                      />
                    }
                    columnDefinitions={[
                      { id: "name", header: "Group name", isRowHeader: true, cell: (group) => group.name },
                      { id: "users", header: "Users", cell: (group) => sim.users.filter((user) => user.groups.includes(group.name)).length },
                      { id: "policies", header: "Attached policies", cell: (group) => group.policies.join(", ") || "-" },
                    ]}
                    empty={
                      sim.groups.length === 0 ? (
                        <Empty title="No groups" body="Create a user group first, then come back to add the user to it." />
                      ) : (
                        <Empty title="No matches" body={`No user groups match "${groupQuery}".`} />
                      )
                    }
                  />
                ) : (
                  <>
                    <Alert type="warning">As a best practice, we recommend attaching policies to a group instead.</Alert>
                    <PolicyTable selected={input.policies} onSelect={(policies) => update({ policies })} />
                  </>
                )}
              </SpaceBetween>
            ),
          },
          {
            title: "Review and create",
            errorText: step === 2 ? errorText : undefined,
            content: (
              <SpaceBetween size="l">
                <Container header={<Header variant="h2">User details</Header>}>
                  <Details
                    items={[
                      { label: "User name", value: input.name.trim() },
                      {
                        label: "Console password type",
                        value: input.consoleAccess ? (input.passwordMode === "custom" ? "Custom password" : "Autogenerated") : "None",
                      },
                      { label: "Require password reset", value: input.consoleAccess && input.resetRequired ? "Yes" : "No" },
                    ]}
                  />
                </Container>
                <Table
                  variant="container"
                  items={summary}
                  trackBy="name"
                  ariaLabels={{ tableLabel: "Permissions summary" }}
                  header={<Header variant="h2">Permissions summary</Header>}
                  columnDefinitions={[
                    { id: "name", header: "Name", isRowHeader: true, cell: (row) => row.name },
                    { id: "type", header: "Type", cell: (row) => row.type },
                    { id: "used-as", header: "Used as", cell: (row) => row.usedAs },
                  ]}
                  empty={<Empty title="No permissions" body="This user won't be able to do anything until you give them permissions." />}
                />
              </SpaceBetween>
            ),
          },
        ]}
      />
    </ContentLayout>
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
  const policies = effectivePolicies(sim, user).map((row) => ({ ...row, id: `${row.policy}-${row.via}` }));
  const groups = user.groups.map((name) => ({ name }));

  return (
    <ContentLayout
      breadcrumbs={<Crumbs items={[iamCrumb(go), { label: "Users", onClick: () => go({ name: "users" }) }, { label: user.name }]} />}
      header={
        <Header variant="h1" info={info} actions={<Button onClick={onSimulate}>Simulate</Button>}>
          {user.name}
        </Header>
      }
    >
      <SpaceBetween size="l">
        <Container header={<Header variant="h2">Summary</Header>}>
          <Details
            items={[
              {
                label: "ARN",
                value: (
                  <CopyToClipboard
                    variant="inline"
                    textToCopy={userArn(user.name)}
                    copyButtonAriaLabel="Copy ARN"
                    copySuccessText="ARN copied"
                    copyErrorText="ARN couldn't be copied"
                  />
                ),
              },
              {
                label: "Console access",
                value: user.consoleAccess ? (user.resetRequired ? "Enabled, password reset required" : "Enabled without MFA") : "Disabled",
              },
              { label: "Created", value: formatDate(user.createdAt) },
            ]}
          />
        </Container>
        <Tabs
          ariaLabel="User details"
          activeTabId={tab}
          onChange={({ detail }) => onTab(detail.activeTabId as UserTab)}
          tabs={[
            {
              id: "permissions",
              label: "Permissions",
              content: (
                <Table
                  variant="container"
                  items={policies}
                  trackBy="id"
                  ariaLabels={{ tableLabel: "Permissions policies" }}
                  header={
                    <Header
                      variant="h2"
                      counter={`(${policies.length})`}
                      description="Permissions are defined by policies attached to the user directly or through groups."
                    >
                      Permissions policies
                    </Header>
                  }
                  columnDefinitions={[
                    { id: "name", header: "Policy name", isRowHeader: true, cell: (row) => row.policy },
                    { id: "type", header: "Type", cell: (row) => MANAGED_POLICIES.find((item) => item.name === row.policy)?.type },
                    { id: "via", header: "Attached via", cell: (row) => row.via },
                    {
                      id: "actions",
                      header: "",
                      cell: (row) =>
                        row.via === "Attached directly" ? (
                          <Button variant="inline-link" ariaLabel={`Remove ${row.policy}`} onClick={() => onDetachPolicy(row.policy)}>
                            Remove
                          </Button>
                        ) : null,
                    },
                  ]}
                  empty={<Empty title="No resources to display" />}
                />
              ),
            },
            {
              id: "groups",
              label: `Groups (${user.groups.length})`,
              content: (
                <Table
                  variant="container"
                  items={groups}
                  trackBy="name"
                  ariaLabels={{ tableLabel: "User groups membership" }}
                  header={
                    <Header
                      variant="h2"
                      counter={`(${groups.length})`}
                      description="A user group is a collection of IAM users. Use groups to specify permissions for a collection of users."
                      actions={
                        <Button variant="primary" onClick={onAddToGroups}>
                          Add user to groups
                        </Button>
                      }
                    >
                      User groups membership
                    </Header>
                  }
                  columnDefinitions={[
                    {
                      id: "name",
                      header: "Group name",
                      isRowHeader: true,
                      cell: (group) => (
                        <Button variant="inline-link" onClick={() => go({ name: "group", group: group.name })}>
                          {group.name}
                        </Button>
                      ),
                    },
                    { id: "policies", header: "Attached policies", cell: (group) => findGroup(sim, group.name)?.policies.join(", ") || "-" },
                    {
                      id: "actions",
                      header: "",
                      cell: (group) => (
                        <Button variant="inline-link" ariaLabel={`Remove from ${group.name}`} onClick={() => onRemoveGroup(group.name)}>
                          Remove
                        </Button>
                      ),
                    },
                  ]}
                  empty={<Empty title="No resources to display" />}
                />
              ),
            },
            {
              id: "security",
              label: "Security credentials",
              content: (
                <Container header={<Header variant="h2">Console sign-in</Header>}>
                  <Details
                    items={[
                      { label: "Console sign-in link", value: <Box variant="code">{SIGN_IN_URL}</Box> },
                      { label: "Console password", value: user.consoleAccess ? "Set (never used)" : "Not enabled" },
                      { label: "Multi-factor authentication (MFA)", value: <Status tone="stopped">No MFA devices</Status> },
                    ]}
                  />
                </Container>
              ),
            },
            { id: "access-advisor", label: "Access Advisor", disabled: true, disabledReason: NOT_IN_LAB },
          ]}
        />
      </SpaceBetween>
    </ContentLayout>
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
      visible
      size="large"
      header={`Add ${userName} to groups`}
      onDismiss={onClose}
      closeAriaLabel="Close dialog"
      footer={
        <Box float="right">
          <SpaceBetween direction="horizontal" size="xs">
            <Button variant="link" onClick={onClose}>
              Cancel
            </Button>
            <Button variant="primary" disabled={groups.length === 0} onClick={() => onSave(groups)}>
              Add to groups
            </Button>
          </SpaceBetween>
        </Box>
      }
    >
      <Table
        variant="embedded"
        items={available}
        trackBy="name"
        selectionType="multi"
        selectedItems={available.filter((group) => groups.includes(group.name))}
        onSelectionChange={({ detail }) => setGroups(detail.selectedItems.map((group) => group.name))}
        ariaLabels={{
          selectionGroupLabel: "User group selection",
          allItemsSelectionLabel: () => "Select all user groups",
          itemSelectionLabel: (_, group) => `Select ${group.name}`,
          tableLabel: "User groups",
        }}
        header={
          <Header variant="h2" counter={`(${available.length})`}>
            User groups
          </Header>
        }
        columnDefinitions={[
          { id: "name", header: "Group name", isRowHeader: true, cell: (group) => group.name },
          { id: "policies", header: "Attached policies", cell: (group) => group.policies.join(", ") || "-" },
        ]}
        empty={<Empty title="No other groups" />}
      />
    </Modal>
  );
}

/* ---------------------------------------------------------------------- */
/* Policies and the policy simulator                                      */
/* ---------------------------------------------------------------------- */

function PoliciesView({ go }: { go: (view: View) => void }) {
  const [query, setQuery] = useState("");
  const rows = MANAGED_POLICIES.filter((policy) => matches(query, policy.name, policy.description));
  return (
    <ContentLayout breadcrumbs={<Crumbs items={[iamCrumb(go), { label: "Policies" }]} />}>
      <Table<ManagedPolicy>
        variant="full-page"
        items={rows}
        trackBy="name"
        ariaLabels={{ tableLabel: "Policies" }}
        header={
          <Header
            variant="h1"
            counter={`(${MANAGED_POLICIES.length})`}
            info={info}
            description="A policy is an object in AWS that defines permissions."
          >
            Policies
          </Header>
        }
        filter={
          <TextFilter
            filteringText={query}
            onChange={({ detail }) => setQuery(detail.filteringText)}
            filteringPlaceholder="Filter by Type"
            filteringAriaLabel="Filter policies"
          />
        }
        pagination={pagination}
        wrapLines
        columnDefinitions={[
          { id: "name", header: "Policy name", isRowHeader: true, cell: (policy) => policy.name },
          { id: "type", header: "Type", cell: (policy) => policy.type },
          { id: "arn", header: "ARN", cell: (policy) => <Box variant="code">{policyArn(policy.name)}</Box> },
          { id: "description", header: "Description", cell: (policy) => policy.description, minWidth: 260 },
        ]}
        empty={<Empty title="No matches" body={`No policies match "${query}".`} />}
      />
    </ContentLayout>
  );
}

function SimulatorView({ sim, onRun }: { sim: IamState; onRun: (user: string, actions: string[]) => string | null }) {
  const [user, setUser] = useState(sim.simulation?.user ?? sim.users[0]?.name ?? "");
  const [actions, setActions] = useState<string[]>(sim.simulation?.results.map((result) => result.action) ?? []);
  const [error, setError] = useState<string | null>(null);
  const results = sim.simulation && sim.simulation.user === user ? sim.simulation.results : null;
  const userOptions = sim.users.map((item) => ({ value: item.name, label: item.name }));
  const selectedUser = findUser(sim, user);
  const serviceOption = { value: "s3", label: "Amazon S3" };

  return (
    <ContentLayout
      header={
        <Header
          variant="h1"
          description="Test the identity-based policies attached to a user. The simulator evaluates the policies and shows whether each action is allowed or denied."
        >
          IAM Policy Simulator
        </Header>
      }
    >
      <Grid gridDefinition={[{ colspan: { default: 12, l: 3 } }, { colspan: { default: 12, l: 9 } }]}>
        <Container header={<Header variant="h2">Users, Groups, and Roles</Header>}>
          <SpaceBetween size="m">
            {sim.users.length === 0 ? (
              <Box color="text-body-secondary">No users yet. Create a user first.</Box>
            ) : (
              <FormField label="Users">
                <Select
                  selectedOption={userOptions.find((option) => option.value === user) ?? null}
                  onChange={({ detail }) => setUser(detail.selectedOption.value ?? "")}
                  options={userOptions}
                  ariaLabel="Users"
                />
              </FormField>
            )}
            {selectedUser && (
              <SpaceBetween size="xxs">
                <Box variant="awsui-key-label">Policies</Box>
                {effectivePolicies(sim, selectedUser).map((row) => (
                  <Box key={`${row.policy}-${row.via}`} fontSize="body-s">
                    ✓ {row.policy}{" "}
                    <Box variant="span" color="text-body-secondary" fontSize="body-s">
                      ({row.via})
                    </Box>
                  </Box>
                ))}
              </SpaceBetween>
            )}
          </SpaceBetween>
        </Container>
        <SpaceBetween size="l">
          <Container header={<Header variant="h2">Policy Simulator</Header>}>
            <SpaceBetween size="l">
              <Grid gridDefinition={[{ colspan: { default: 12, s: 6 } }, { colspan: { default: 12, s: 6 } }]}>
                <FormField label="Select service">
                  <Select selectedOption={serviceOption} options={[serviceOption]} onChange={() => undefined} ariaLabel="Select service" />
                </FormField>
                <SpaceBetween size="xs">
                  <Box variant="awsui-key-label">Select actions</Box>
                  {S3_ACTIONS.map((action) => (
                    <Checkbox
                      key={action}
                      checked={actions.includes(action)}
                      onChange={({ detail }) =>
                        setActions((current) => (detail.checked ? [...current, action] : current.filter((item) => item !== action)))
                      }
                    >
                      {action}
                    </Checkbox>
                  ))}
                </SpaceBetween>
              </Grid>
              {error && <Alert type="error">{error}</Alert>}
              <Button
                variant="primary"
                disabled={!user}
                onClick={() => setError(onRun(user, S3_ACTIONS.filter((action) => actions.includes(action))))}
              >
                Run Simulation
              </Button>
            </SpaceBetween>
          </Container>
          {results && (
            <Table
              variant="container"
              items={results}
              trackBy="action"
              ariaLabels={{ tableLabel: "Simulation results" }}
              header={<Header variant="h2">Results</Header>}
              columnDefinitions={[
                { id: "service", header: "Service", cell: () => "Amazon S3" },
                { id: "action", header: "Action", isRowHeader: true, cell: (result) => result.action.replace("s3:", "") },
                { id: "resource", header: "Resource", cell: () => "*" },
                {
                  id: "permission",
                  header: "Permission",
                  cell: (result) =>
                    result.decision === "allowed" ? (
                      <Status tone="ok">allowed · 1 matching statement ({result.matchedPolicy})</Status>
                    ) : (
                      <Status tone="error">denied · Implicitly denied (no matching statements)</Status>
                    ),
                },
              ]}
            />
          )}
        </SpaceBetween>
      </Grid>
    </ContentLayout>
  );
}
