"use client";

/**
 * Lab 15 on AWS: a five-account landing zone. The learner builds the OU
 * tree in Organizations, centralizes CloudTrail, Config and GuardDuty,
 * grants access through IAM Identity Center permission sets, blocks unsafe
 * actions with SCPs and finally checks and remediates compliance.
 *
 * The side navigation, title and product label follow the service area of
 * the current page, like the real console does when moving between services.
 */

import Alert from "@cloudscape-design/components/alert";
import Box from "@cloudscape-design/components/box";
import Button from "@cloudscape-design/components/button";
import ButtonDropdown from "@cloudscape-design/components/button-dropdown";
import Checkbox from "@cloudscape-design/components/checkbox";
import Container from "@cloudscape-design/components/container";
import ContentLayout from "@cloudscape-design/components/content-layout";
import Form from "@cloudscape-design/components/form";
import FormField from "@cloudscape-design/components/form-field";
import Header from "@cloudscape-design/components/header";
import Input from "@cloudscape-design/components/input";
import Modal from "@cloudscape-design/components/modal";
import RadioGroup from "@cloudscape-design/components/radio-group";
import Select from "@cloudscape-design/components/select";
import SpaceBetween from "@cloudscape-design/components/space-between";
import StatusIndicator from "@cloudscape-design/components/status-indicator";
import Table from "@cloudscape-design/components/table";
import Tabs from "@cloudscape-design/components/tabs";
import Textarea from "@cloudscape-design/components/textarea";
import Wizard from "@cloudscape-design/components/wizard";
import { useCallback, useMemo, useState, type FormEvent, type ReactNode } from "react";
import {
  ACCOUNT_ROLE,
  applyRecommendedPolicy,
  attachPolicy,
  BOUNDARY_TEMPLATE,
  cloudTrailBucketPolicy,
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
  deleteAggregator,
  deletePermissionSet,
  deletePolicy,
  deleteTrail,
  detachPolicy,
  enableGuardDuty,
  findAccount,
  findBucket,
  findPolicy,
  HOME_REGION,
  LAB_BOUNDARY,
  LAB_GROUPS,
  landingZoneAwsResources,
  landingZoneAwsTasks,
  MANAGED_POLICIES,
  MANAGEMENT_ACCOUNT_ID,
  moveAccount,
  ORG_ID,
  REGION_OPTIONS,
  remediateFinding,
  removeAssignment,
  removeGuardDutyAdmin,
  REQUIRED_TAG,
  ROOT_ID,
  runComplianceCheck,
  runDeploymentTest,
  runPolicySimulation,
  SCP_TEMPLATES,
  setBlockPublicAccess,
  targetName,
  turnOnRecording,
  type AggregatorInput,
  type Assignment,
  type Bucket,
  type LandingZoneState,
  type PermissionSetInput,
  type Scp,
  type SimOutcome,
  type SimResult,
  type TrailInput,
} from "@/lib/console/wave3/landing-zone-aws-sim";
import { AwsConsoleFrame } from "../aws/aws-frame";
import { Crumbs, Details, NOT_IN_LAB } from "../aws/aws-ui";
import type { NavGroup } from "../console-shell";
import { nowIso, useConsole, useLabState, type Flash } from "../kit";

type BucketTab = "objects" | "properties" | "permissions";
type PolicyTab = "details" | "targets";

type View =
  | { name: "org-accounts" }
  | { name: "org-add-account" }
  | { name: "org-policies" }
  | { name: "org-create-policy" }
  | { name: "org-policy"; id: string; tab: PolicyTab }
  | { name: "org-compliance" }
  | { name: "sso-permission-sets" }
  | { name: "sso-create-ps" }
  | { name: "sso-assignments" }
  | { name: "sso-assign" }
  | { name: "ct-trails" }
  | { name: "ct-create" }
  | { name: "cfg-dashboard" }
  | { name: "cfg-aggregators" }
  | { name: "cfg-create-aggregator" }
  | { name: "gd-overview" }
  | { name: "gd-admin" }
  | { name: "s3-buckets" }
  | { name: "s3-create" }
  | { name: "s3-bucket"; bucket: string; tab: BucketTab };

type Dialog =
  | { kind: "create-ou" }
  | { kind: "move"; accountId: string }
  | { kind: "attach"; policyId: string }
  | { kind: "bpa"; bucket: string }
  | { kind: "tag" }
  | { kind: "delete"; title: string; body: string; action: () => SimResult; success: string; next?: View }
  | null;

type Area = "organizations" | "identity-center" | "cloudtrail" | "config" | "guardduty" | "s3";

const area = (view: View): Area => {
  if (view.name.startsWith("sso")) return "identity-center";
  if (view.name.startsWith("ct")) return "cloudtrail";
  if (view.name.startsWith("cfg")) return "config";
  if (view.name.startsWith("gd")) return "guardduty";
  if (view.name.startsWith("s3")) return "s3";
  return "organizations";
};

const PRODUCT: Record<Area, { label: string; nav: string; region: string }> = {
  organizations: { label: "Organizations", nav: "AWS Organizations", region: "Global" },
  "identity-center": { label: "IAM Identity Center", nav: "IAM Identity Center", region: "US East (N. Virginia)" },
  cloudtrail: { label: "CloudTrail", nav: "CloudTrail", region: "US East (N. Virginia)" },
  config: { label: "Config", nav: "AWS Config", region: "US East (N. Virginia)" },
  guardduty: { label: "GuardDuty", nav: "GuardDuty", region: "US East (N. Virginia)" },
  s3: { label: "S3", nav: "Amazon S3", region: "Global" },
};

const WIZARD_STRINGS = (submitButton: string) => ({
  stepNumberLabel: (number: number) => `Step ${number}`,
  collapsedStepsLabel: (number: number, count: number) => `Step ${number} of ${count}`,
  skipToButtonLabel: (target: { title: string }) => `Skip to ${target.title}`,
  navigationAriaLabel: "Steps",
  cancelButton: "Cancel",
  previousButton: "Previous",
  nextButton: "Next",
  submitButton,
  optional: "optional",
});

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

function EmptyState({ title, body, action }: { title: string; body: ReactNode; action?: ReactNode }) {
  return (
    <Box textAlign="center" color="inherit">
      <SpaceBetween size="m">
        <div>
          <Box variant="strong" color="inherit">
            {title}
          </Box>
          <Box variant="p" color="inherit">
            {body}
          </Box>
        </div>
        {action}
      </SpaceBetween>
    </Box>
  );
}

function Signed({ account }: { account: string }) {
  return <Box color="text-body-secondary">Signed in to the {account} account (simulated).</Box>;
}

function Decision({ outcome }: { outcome: SimOutcome }) {
  return (
    <StatusIndicator type={outcome.decision === "Allowed" ? "success" : "error"}>{outcome.decision}</StatusIndicator>
  );
}

function OutcomeTable({ title, outcomes, description }: { title: string; outcomes: SimOutcome[]; description: string }) {
  return (
    <Table
      variant="embedded"
      items={outcomes}
      header={
        <Header variant="h3" description={description}>
          {title}
        </Header>
      }
      columnDefinitions={[
        { id: "request", header: "Request", cell: (outcome) => outcome.label, isRowHeader: true },
        { id: "action", header: "Action", cell: (outcome) => <Box variant="code">{outcome.action}</Box> },
        { id: "region", header: "Region", cell: (outcome) => outcome.region },
        { id: "decision", header: "Decision", cell: (outcome) => <Decision outcome={outcome} /> },
        { id: "reason", header: "Reason", cell: (outcome) => outcome.reason },
        {
          id: "expected",
          header: "Expected",
          cell: (outcome) => (
            <StatusIndicator type={outcome.asExpected ? "success" : "warning"}>
              {outcome.asExpected ? `${outcome.expected} as expected` : `Expected ${outcome.expected}`}
            </StatusIndicator>
          ),
        },
      ]}
    />
  );
}

export function LandingZoneAwsConsole() {
  const [sim, setSim] = useLabState<LandingZoneState>(createInitialLandingZoneState);
  const [dialog, setDialog] = useState<Dialog>(null);
  const state = useConsole<View>(
    { name: "org-accounts" },
    {
      entries: {
        organizations: { name: "org-accounts" },
        "identity-center": { name: "sso-permission-sets" },
        cloudtrail: { name: "ct-trails" },
        config: { name: "cfg-dashboard" },
        guardduty: { name: "gd-overview" },
        s3: { name: "s3-buckets" },
      },
    },
  );
  const { view, go, setFlash } = state;
  const tasks = useMemo(() => landingZoneAwsTasks(sim), [sim]);

  const run = useCallback(
    (result: SimResult, success?: string, next?: View): string | null => {
      if (!result.ok) return result.error;
      setSim(result.state);
      const message: Flash = success ? { kind: "success", message: success } : null;
      if (next) go(next, message);
      else setFlash(message);
      return null;
    },
    [go, setFlash, setSim],
  );
  const act = (result: SimResult, success: string) => {
    const error = run(result, success);
    if (error) setFlash({ kind: "error", message: error });
  };

  const section = area(view);
  const is = (...names: View["name"][]) => names.includes(view.name);
  let navGroups: NavGroup[];
  if (section === "organizations") {
    navGroups = [
      {
        label: "",
        items: [
          { label: "AWS accounts", active: is("org-accounts", "org-add-account"), onSelect: () => go({ name: "org-accounts" }) },
          { label: "Services" },
          { label: "Policies", active: is("org-policies", "org-create-policy", "org-policy"), onSelect: () => go({ name: "org-policies" }) },
          { label: "Compliance", active: is("org-compliance"), onSelect: () => go({ name: "org-compliance" }) },
          { label: "Settings" },
        ],
      },
    ];
  } else if (section === "identity-center") {
    navGroups = [
      { label: "", items: [{ label: "Dashboard" }, { label: "Users" }, { label: "Groups" }, { label: "Settings" }] },
      {
        label: "Multi-account permissions",
        items: [
          { label: "Permission sets", active: is("sso-permission-sets", "sso-create-ps"), onSelect: () => go({ name: "sso-permission-sets" }) },
          { label: "Assignments", active: is("sso-assignments", "sso-assign"), onSelect: () => go({ name: "sso-assignments" }) },
        ],
      },
      { label: "Application assignments", items: [{ label: "Applications" }] },
    ];
  } else if (section === "cloudtrail") {
    navGroups = [
      {
        label: "",
        items: [
          { label: "Dashboard" },
          { label: "Event history" },
          { label: "Insights" },
          { label: "Trails", active: true, onSelect: () => go({ name: "ct-trails" }) },
        ],
      },
      { label: "Lake", items: [{ label: "Dashboard" }, { label: "Query" }, { label: "Event data stores" }] },
    ];
  } else if (section === "config") {
    navGroups = [
      {
        label: "",
        items: [
          { label: "Dashboard", active: is("cfg-dashboard"), onSelect: () => go({ name: "cfg-dashboard" }) },
          { label: "Conformance packs" },
          { label: "Rules" },
          { label: "Resources" },
        ],
      },
      {
        label: "Aggregators",
        items: [
          { label: "Aggregators", active: is("cfg-aggregators", "cfg-create-aggregator"), onSelect: () => go({ name: "cfg-aggregators" }) },
          { label: "Conformance packs" },
          { label: "Rules" },
        ],
      },
    ];
  } else if (section === "guardduty") {
    navGroups = [
      {
        label: "",
        items: [
          { label: "Summary" },
          { label: "Findings" },
          { label: "Overview", active: is("gd-overview"), onSelect: () => go({ name: "gd-overview" }) },
        ],
      },
      {
        label: "Settings",
        items: [
          { label: "Accounts" },
          { label: "Delegated administrator", active: is("gd-admin"), onSelect: () => go({ name: "gd-admin" }) },
          { label: "Protection plans" },
        ],
      },
    ];
  } else {
    navGroups = [
      {
        label: "Buckets",
        items: [
          { label: "General purpose buckets", active: true, onSelect: () => go({ name: "s3-buckets" }) },
          { label: "Directory buckets" },
          { label: "Table buckets" },
        ],
      },
      { label: "Access management", items: [{ label: "Access Points" }, { label: "IAM Access Analyzer" }] },
    ];
  }

  const confirmDelete = (title: string, body: string, action: () => SimResult, success: string, next?: View) =>
    setDialog({ kind: "delete", title, body, action, success, next });

  let content: ReactNode;
  switch (view.name) {
    case "org-accounts":
      content = (
        <AccountsView
          sim={sim}
          onCreateOu={() => setDialog({ kind: "create-ou" })}
          onAddAccount={() => go({ name: "org-add-account" })}
          onMove={(accountId) => setDialog({ kind: "move", accountId })}
        />
      );
      break;
    case "org-add-account":
      content = (
        <AddAccountView
          onCancel={() => go({ name: "org-accounts" })}
          onCreate={(input) =>
            run(createAccount(sim, input, nowIso()), `Created AWS account ${input.name.trim()} in Root. Move it into an OU next.`, {
              name: "org-accounts",
            })
          }
        />
      );
      break;
    case "org-policies":
      content = (
        <PoliciesView
          sim={sim}
          onCreate={() => go({ name: "org-create-policy" })}
          onOpen={(id) => go({ name: "org-policy", id, tab: "details" })}
          onSimulate={() => act(runPolicySimulation(sim), "Policy simulation complete (simulated).")}
        />
      );
      break;
    case "org-create-policy":
      content = (
        <CreatePolicyView
          onCancel={() => go({ name: "org-policies" })}
          onCreate={(input) => {
            const result = createPolicy(sim, input);
            if (!result.ok) return result.error;
            const policy = result.state.policies[result.state.policies.length - 1];
            return run(result, `Created policy ${policy.name}. Attach it to a target from the Targets tab.`, {
              name: "org-policy",
              id: policy.id,
              tab: "targets",
            });
          }}
        />
      );
      break;
    case "org-policy": {
      const policy = findPolicy(sim, view.id);
      content = policy ? (
        <PolicyDetailView
          sim={sim}
          policy={policy}
          tab={view.tab}
          onTab={(tab) => go({ name: "org-policy", id: policy.id, tab })}
          onBack={() => go({ name: "org-policies" })}
          onAttach={() => setDialog({ kind: "attach", policyId: policy.id })}
          onDetach={(target) => act(detachPolicy(sim, policy.id, target), `Detached ${policy.name} from ${targetName(sim, target)}.`)}
          onDelete={() =>
            confirmDelete(
              `Delete ${policy.name}?`,
              "Deleting a policy can't be undone.",
              () => deletePolicy(sim, policy.id),
              `Deleted policy ${policy.name}.`,
              { name: "org-policies" },
            )
          }
        />
      ) : (
        <Alert type="error" header="Policy not found">
          The policy no longer exists.
        </Alert>
      );
      break;
    }
    case "org-compliance":
      content = (
        <ComplianceView
          sim={sim}
          onRun={() => act(runComplianceCheck(sim, nowIso()), "Compliance check complete. Results come from org-aggregator.")}
          onRemediate={(id) => {
            if (id === "required-tags") setDialog({ kind: "tag" });
            else act(remediateFinding(sim, id), "Remediation succeeded. Run the compliance check again to confirm.");
          }}
          onDeploymentTest={() => act(runDeploymentTest(sim), "Deployment test complete (simulated).")}
        />
      );
      break;
    case "sso-permission-sets":
      content = (
        <PermissionSetsView
          sim={sim}
          onCreate={() => go({ name: "sso-create-ps" })}
          onDelete={(name) =>
            confirmDelete(`Delete ${name}?`, "The permission set is removed from IAM Identity Center.", () => deletePermissionSet(sim, name), `Deleted permission set ${name}.`)
          }
        />
      );
      break;
    case "sso-create-ps":
      content = (
        <CreatePermissionSetView
          onCancel={() => go({ name: "sso-permission-sets" })}
          onCreate={(input) =>
            run(createPermissionSet(sim, input), `Created permission set ${input.name.trim()}.`, { name: "sso-permission-sets" })
          }
        />
      );
      break;
    case "sso-assignments":
      content = (
        <AssignmentsView
          sim={sim}
          onAssign={() => go({ name: "sso-assign" })}
          onRemove={(assignment) => act(removeAssignment(sim, assignment), "Removed the assignment.")}
        />
      );
      break;
    case "sso-assign":
      content = (
        <AssignView
          sim={sim}
          onCancel={() => go({ name: "sso-assignments" })}
          onSubmit={(input) =>
            run(createAssignments(sim, input), `Assigned ${input.permissionSet} to ${input.group}.`, { name: "sso-assignments" })
          }
        />
      );
      break;
    case "ct-trails":
      content = (
        <TrailsView
          sim={sim}
          onCreate={() => go({ name: "ct-create" })}
          onDelete={(name) =>
            confirmDelete(`Delete ${name}?`, "CloudTrail stops logging to this trail. Existing log files stay in S3.", () => deleteTrail(sim, name), `Deleted trail ${name}.`)
          }
        />
      );
      break;
    case "ct-create":
      content = (
        <CreateTrailView
          sim={sim}
          onCancel={() => go({ name: "ct-trails" })}
          onCreate={(input) => run(createTrail(sim, input), `Trail ${input.name.trim()} successfully created.`, { name: "ct-trails" })}
        />
      );
      break;
    case "cfg-dashboard":
      content = (
        <ConfigDashboardView
          sim={sim}
          onTurnOn={() => act(turnOnRecording(sim), "Recording turned on in every account and Region (simulated).")}
        />
      );
      break;
    case "cfg-aggregators":
      content = (
        <AggregatorsView
          sim={sim}
          onCreate={() => go({ name: "cfg-create-aggregator" })}
          onDelete={(name) =>
            confirmDelete(`Delete ${name}?`, "The aggregator stops collecting data.", () => deleteAggregator(sim, name), `Deleted aggregator ${name}.`)
          }
        />
      );
      break;
    case "cfg-create-aggregator":
      content = (
        <CreateAggregatorView
          sim={sim}
          onCancel={() => go({ name: "cfg-aggregators" })}
          onCreate={(input) =>
            run(createAggregator(sim, input), `Created aggregator ${input.name.trim()}.`, { name: "cfg-aggregators" })
          }
        />
      );
      break;
    case "gd-overview":
      content = <GuardDutyOverview sim={sim} onEnable={() => act(enableGuardDuty(sim), "GuardDuty is enabled in the management account.")} />;
      break;
    case "gd-admin":
      content = (
        <DelegatedAdminView
          sim={sim}
          onDelegate={(id) => run(delegateGuardDutyAdmin(sim, id), "Delegated administrator set. GuardDuty auto-enables in every member account.")}
          onRemove={() => act(removeGuardDutyAdmin(sim), "Removed the delegated administrator.")}
        />
      );
      break;
    case "s3-buckets":
      content = (
        <BucketsView
          sim={sim}
          onCreate={() => go({ name: "s3-create" })}
          onOpen={(bucket) => go({ name: "s3-bucket", bucket, tab: "objects" })}
        />
      );
      break;
    case "s3-create":
      content = (
        <CreateBucketView
          onCancel={() => go({ name: "s3-buckets" })}
          onCreate={(input) =>
            run(createBucket(sim, input, nowIso()), `Successfully created bucket ${input.name.trim()}.`, { name: "s3-buckets" })
          }
        />
      );
      break;
    case "s3-bucket": {
      const bucket = findBucket(sim, view.bucket);
      content = bucket ? (
        <BucketDetailView
          bucket={bucket}
          tab={view.tab}
          onTab={(tab) => go({ name: "s3-bucket", bucket: bucket.name, tab })}
          onBack={() => go({ name: "s3-buckets" })}
          onEditBpa={() => setDialog({ kind: "bpa", bucket: bucket.name })}
          onApplyPolicy={() =>
            act(applyRecommendedPolicy(sim, bucket.name), `Applied the recommended CloudTrail bucket policy to ${bucket.name}.`)
          }
        />
      ) : (
        <Alert type="error" header="Bucket not found">
          The bucket no longer exists.
        </Alert>
      );
      break;
    }
  }

  const close = () => setDialog(null);
  const product = PRODUCT[section];

  return (
    <AwsConsoleFrame
      labId="landing-zone"
      provider="aws"
      tasks={tasks}
      console={state}
      productLabel={product.label}
      navTitle={product.nav}
      regionLabel={product.region}
      navGroups={navGroups}
      resources={() => landingZoneAwsResources(sim)}
    >
      {content}
      {dialog?.kind === "create-ou" && (
        <CreateOuModal
          sim={sim}
          onClose={close}
          onCreate={(input) => {
            const error = run(createOrganizationalUnit(sim, input, nowIso()), `Created organizational unit ${input.name.trim()}.`);
            if (!error) close();
            return error;
          }}
        />
      )}
      {dialog?.kind === "move" && (
        <MoveAccountModal
          sim={sim}
          accountId={dialog.accountId}
          onClose={close}
          onMove={(destination) => {
            const name = findAccount(sim, dialog.accountId)?.name ?? dialog.accountId;
            const error = run(moveAccount(sim, dialog.accountId, destination), `Moved ${name} to ${targetName(sim, destination)}.`);
            if (!error) close();
            return error;
          }}
        />
      )}
      {dialog?.kind === "attach" && (
        <AttachPolicyModal
          sim={sim}
          policyId={dialog.policyId}
          onClose={close}
          onAttach={(target) => {
            const name = findPolicy(sim, dialog.policyId)?.name ?? "";
            const error = run(attachPolicy(sim, dialog.policyId, target), `Attached ${name} to ${targetName(sim, target)}.`);
            if (!error) close();
            return error;
          }}
        />
      )}
      {dialog?.kind === "bpa" && findBucket(sim, dialog.bucket) && (
        <BlockPublicAccessModal
          bucket={findBucket(sim, dialog.bucket)!}
          onClose={close}
          onSave={(enabled) => {
            const error = run(
              setBlockPublicAccess(sim, dialog.bucket, enabled),
              `Successfully edited Block Public Access settings for ${dialog.bucket}.`,
            );
            if (!error) close();
            return error;
          }}
        />
      )}
      {dialog?.kind === "tag" && (
        <TagModal
          onClose={close}
          onSave={(value) => {
            const error = run(
              remediateFinding(sim, "required-tags", value),
              "Remediation succeeded. Run the compliance check again to confirm.",
            );
            if (!error) close();
            return error;
          }}
        />
      )}
      {dialog?.kind === "delete" && (
        <DeleteModal
          title={dialog.title}
          body={dialog.body}
          onClose={close}
          onConfirm={() => {
            const error = run(dialog.action(), dialog.success, dialog.next);
            if (!error) close();
            return error;
          }}
        />
      )}
    </AwsConsoleFrame>
  );
}

/* ---------------------------------------------------------------------- */
/* Shared modals                                                           */
/* ---------------------------------------------------------------------- */

function SimpleModal({
  header,
  submitLabel,
  onClose,
  onSubmit,
  error,
  children,
}: {
  header: string;
  submitLabel: string;
  onClose: () => void;
  onSubmit: () => void;
  error: string | null;
  children: ReactNode;
}) {
  return (
    <Modal
      visible
      header={header}
      onDismiss={onClose}
      closeAriaLabel="Close dialog"
      footer={
        <Box float="right">
          <SpaceBetween direction="horizontal" size="xs">
            <Button variant="link" onClick={onClose}>
              Cancel
            </Button>
            <Button variant="primary" onClick={onSubmit}>
              {submitLabel}
            </Button>
          </SpaceBetween>
        </Box>
      }
    >
      <SpaceBetween size="m">
        {children}
        {error && (
          <Alert type="error" header="The action didn't complete">
            {error}
          </Alert>
        )}
      </SpaceBetween>
    </Modal>
  );
}

function DeleteModal({ title, body, onClose, onConfirm }: { title: string; body: string; onClose: () => void; onConfirm: () => string | null }) {
  const [error, setError] = useState<string | null>(null);
  return (
    <SimpleModal header={title} submitLabel="Delete" onClose={onClose} onSubmit={() => setError(onConfirm())} error={error}>
      <Box>{body}</Box>
    </SimpleModal>
  );
}

/* ---------------------------------------------------------------------- */
/* Organizations: AWS accounts                                             */
/* ---------------------------------------------------------------------- */

interface TreeRow {
  id: string;
  name: string;
  kind: "root" | "ou" | "account";
  depth: number;
  email?: string;
  joined?: string;
  management?: boolean;
}

function treeRows(sim: LandingZoneState): TreeRow[] {
  const rows: TreeRow[] = [{ id: ROOT_ID, name: "Root", kind: "root", depth: 0 }];
  const walk = (parentId: string, depth: number) => {
    for (const ou of sim.ous.filter((entry) => entry.parentId === parentId)) {
      rows.push({ id: ou.id, name: ou.name, kind: "ou", depth });
      walk(ou.id, depth + 1);
    }
    for (const account of sim.accounts.filter((entry) => entry.parentId === parentId)) {
      rows.push({
        id: account.id,
        name: account.name,
        kind: "account",
        depth,
        email: account.email,
        joined: account.joinedMethod,
        management: account.management,
      });
    }
  };
  walk(ROOT_ID, 1);
  return rows;
}

function AccountsView({
  sim,
  onCreateOu,
  onAddAccount,
  onMove,
}: {
  sim: LandingZoneState;
  onCreateOu: () => void;
  onAddAccount: () => void;
  onMove: (accountId: string) => void;
}) {
  const rows = treeRows(sim);
  return (
    <ContentLayout
      header={
        <Header
          variant="h1"
          description={`Organization ${ORG_ID}. Group accounts into organizational units (OUs) so policies apply to the right accounts.`}
          actions={
            <SpaceBetween direction="horizontal" size="xs">
              <Button onClick={onCreateOu}>Create organizational unit</Button>
              <Button variant="primary" onClick={onAddAccount}>
                Add an AWS account
              </Button>
            </SpaceBetween>
          }
        >
          AWS accounts
        </Header>
      }
    >
      <Table
        items={rows}
        trackBy="id"
        header={
          <Header counter={`(${sim.accounts.length} accounts, ${sim.ous.length} OUs)`} description="Hierarchy view. Accounts you create start in Root.">
            Organizational structure
          </Header>
        }
        columnDefinitions={[
          {
            id: "name",
            header: "Name",
            isRowHeader: true,
            cell: (row) => (
              <span style={{ paddingLeft: row.depth * 20 }}>
                {row.kind === "account" ? row.name : <Box variant="strong" display="inline">{row.name}</Box>}
                {row.management && <Box variant="small" display="inline"> (management account)</Box>}
              </span>
            ),
          },
          {
            id: "type",
            header: "Type",
            cell: (row) => (row.kind === "root" ? "Root" : row.kind === "ou" ? "Organizational unit" : "AWS account"),
          },
          { id: "id", header: "ID", cell: (row) => row.id },
          { id: "email", header: "Email", cell: (row) => row.email ?? "-" },
          { id: "joined", header: "Joined", cell: (row) => row.joined ?? "-" },
          {
            id: "actions",
            header: "Actions",
            cell: (row) =>
              row.kind === "account" ? (
                <Button variant="inline-link" ariaLabel={`Move ${row.name}`} onClick={() => onMove(row.id)}>
                  Move
                </Button>
              ) : (
                "-"
              ),
          },
        ]}
      />
    </ContentLayout>
  );
}

function CreateOuModal({
  sim,
  onClose,
  onCreate,
}: {
  sim: LandingZoneState;
  onClose: () => void;
  onCreate: (input: { name: string; parentId: string }) => string | null;
}) {
  const [name, setName] = useState("");
  const [parentId, setParentId] = useState(ROOT_ID);
  const [error, setError] = useState<string | null>(null);
  const options = [{ label: "Root", value: ROOT_ID }, ...sim.ous.map((ou) => ({ label: ou.name, value: ou.id }))];
  return (
    <SimpleModal header="Create organizational unit" submitLabel="Create organizational unit" onClose={onClose} onSubmit={() => setError(onCreate({ name, parentId }))} error={error}>
      <FormField label="Parent" description="The new OU is created inside this parent.">
        <Select
          selectedOption={options.find((option) => option.value === parentId) ?? options[0]}
          onChange={({ detail }) => setParentId(detail.selectedOption.value ?? ROOT_ID)}
          options={options}
        />
      </FormField>
      <FormField label="Organizational unit name" description="Up to 128 characters, for example Security.">
        <Input value={name} onChange={({ detail }) => setName(detail.value)} placeholder="Security" />
      </FormField>
    </SimpleModal>
  );
}

function MoveAccountModal({
  sim,
  accountId,
  onClose,
  onMove,
}: {
  sim: LandingZoneState;
  accountId: string;
  onClose: () => void;
  onMove: (destination: string) => string | null;
}) {
  const account = findAccount(sim, accountId);
  const [destination, setDestination] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  return (
    <SimpleModal
      header={`Move AWS account ${account?.name ?? ""}`}
      submitLabel="Move AWS account"
      onClose={onClose}
      onSubmit={() => setError(destination ? onMove(destination) : "Choose a destination.")}
      error={error}
    >
      <Box>Currently in {account ? targetName(sim, account.parentId) : "-"}. SCPs from the destination apply as soon as the account moves.</Box>
      <FormField label="Destination">
        <RadioGroup
          value={destination}
          onChange={({ detail }) => setDestination(detail.value)}
          items={[{ value: ROOT_ID, label: "Root" }, ...sim.ous.map((ou) => ({ value: ou.id, label: ou.name, description: ou.id }))]}
        />
      </FormField>
    </SimpleModal>
  );
}

function AddAccountView({
  onCancel,
  onCreate,
}: {
  onCancel: () => void;
  onCreate: (input: { name: string; email: string; roleName: string }) => string | null;
}) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [roleName, setRoleName] = useState(ACCOUNT_ROLE);
  const [error, setError] = useState<string | null>(null);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    setError(onCreate({ name, email, roleName }));
  };
  return (
    <form onSubmit={submit} noValidate>
      <SpaceBetween size="l">
        <Crumbs items={[{ label: "AWS accounts", onClick: onCancel }, { label: "Add an AWS account" }]} />
        <Form
          header={<Header variant="h1" description="Create a new account that is part of your organization.">Add an AWS account</Header>}
          actions={<FormButtons onCancel={onCancel} submitLabel="Create AWS account" />}
          errorText={error ?? undefined}
        >
          <Container header={<Header variant="h2">Create an AWS account</Header>}>
            <SpaceBetween size="l">
              <FormField label="AWS account name" description="For example audit or dev.">
                <Input value={name} onChange={({ detail }) => setName(detail.value)} placeholder="audit" />
              </FormField>
              <FormField label="Email address of the account's owner" description="Must be unique. It becomes the root user email of the new account.">
                <Input value={email} onChange={({ detail }) => setEmail(detail.value)} type="email" placeholder="aws-audit@example.com" />
              </FormField>
              <FormField label="IAM role name" description="Organizations creates this role so the management account can access the new account.">
                <Input value={roleName} onChange={({ detail }) => setRoleName(detail.value)} />
              </FormField>
            </SpaceBetween>
          </Container>
        </Form>
      </SpaceBetween>
    </form>
  );
}

/* ---------------------------------------------------------------------- */
/* Organizations: policies                                                 */
/* ---------------------------------------------------------------------- */

function PoliciesView({
  sim,
  onCreate,
  onOpen,
  onSimulate,
}: {
  sim: LandingZoneState;
  onCreate: () => void;
  onOpen: (id: string) => void;
  onSimulate: () => void;
}) {
  return (
    <ContentLayout
      header={
        <Header
          variant="h1"
          description="Service control policies (SCPs) set the maximum permissions for accounts in an OU. They never grant access on their own."
          actions={
            <Button variant="primary" onClick={onCreate}>
              Create policy
            </Button>
          }
        >
          Service control policies
        </Header>
      }
    >
      <SpaceBetween size="l">
        <Alert type="info" header="Service control policies are enabled">
          FullAWSAccess is attached to Root, every OU and every account. Add deny policies on top of it.
        </Alert>
        <Table
          items={sim.policies}
          trackBy="id"
          header={<Header counter={`(${sim.policies.length})`}>Available policies</Header>}
          columnDefinitions={[
            {
              id: "name",
              header: "Policy name",
              isRowHeader: true,
              cell: (policy) => (
                <Button variant="inline-link" onClick={() => onOpen(policy.id)}>
                  {policy.name}
                </Button>
              ),
            },
            { id: "type", header: "Type", cell: (policy) => (policy.awsManaged ? "AWS managed policy" : "Customer managed policy") },
            { id: "description", header: "Description", cell: (policy) => policy.description || "-" },
            {
              id: "targets",
              header: "Attached to",
              cell: (policy) => (policy.targets.length ? policy.targets.map((target) => targetName(sim, target)).join(", ") : "Not attached"),
            },
          ]}
        />
        <Container
          header={
            <Header
              variant="h2"
              description="Evaluates requests as the PlatformAdmin role in the prod account against every SCP from Root down to prod."
              actions={<Button onClick={onSimulate}>Run policy simulation (simulated)</Button>}
            >
              Policy simulator (simulated)
            </Header>
          }
        >
          {sim.policySimulation ? (
            <OutcomeTable
              title="Simulation results"
              outcomes={sim.policySimulation}
              description="Permission sets can't override a Deny in an SCP."
            />
          ) : (
            <Box color="text-body-secondary">Run the simulation after attaching your guardrails to Workloads.</Box>
          )}
        </Container>
      </SpaceBetween>
    </ContentLayout>
  );
}

function CreatePolicyView({
  onCancel,
  onCreate,
}: {
  onCancel: () => void;
  onCreate: (input: { name: string; description: string; content: string }) => string | null;
}) {
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [content, setContent] = useState(
    JSON.stringify({ Version: "2012-10-17", Statement: [{ Sid: "Statement1", Effect: "Deny", Action: [], Resource: "*" }] }, null, 2),
  );
  const [error, setError] = useState<string | null>(null);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    setError(onCreate({ name, description, content }));
  };
  return (
    <form onSubmit={submit} noValidate>
      <SpaceBetween size="l">
        <Crumbs items={[{ label: "Policies", onClick: onCancel }, { label: "Service control policies", onClick: onCancel }, { label: "Create new service control policy" }]} />
        <Form
          header={<Header variant="h1">Create new service control policy</Header>}
          actions={<FormButtons onCancel={onCancel} submitLabel="Create policy" />}
          errorText={error ?? undefined}
        >
          <SpaceBetween size="l">
            <Container header={<Header variant="h2">Details</Header>}>
              <SpaceBetween size="l">
                <FormField label="Policy name" description="Letters, numbers and + = , . @ - _ only.">
                  <Input value={name} onChange={({ detail }) => setName(detail.value)} placeholder="DenyUnapprovedRegions" />
                </FormField>
                <FormField label="Policy description - optional">
                  <Input value={description} onChange={({ detail }) => setDescription(detail.value)} />
                </FormField>
              </SpaceBetween>
            </Container>
            <Container
              header={
                <Header
                  variant="h2"
                  description="Write the policy in JSON. Start from a template (simulated helper), then read each statement."
                  actions={
                    <ButtonDropdown
                      items={SCP_TEMPLATES.map((template) => ({ id: template.id, text: template.label }))}
                      onItemClick={({ detail }) => {
                        const template = SCP_TEMPLATES.find((entry) => entry.id === detail.id);
                        if (!template) return;
                        setContent(template.content);
                        if (!name) setName(template.name);
                        if (!description) setDescription(template.description);
                      }}
                    >
                      Insert template
                    </ButtonDropdown>
                  }
                >
                  Policy
                </Header>
              }
            >
              <FormField label="Policy document" description="SCPs can be up to 5,120 characters. Principal isn't supported.">
                <Textarea value={content} onChange={({ detail }) => setContent(detail.value)} rows={18} spellcheck={false} />
              </FormField>
            </Container>
          </SpaceBetween>
        </Form>
      </SpaceBetween>
    </form>
  );
}

function PolicyDetailView({
  sim,
  policy,
  tab,
  onTab,
  onBack,
  onAttach,
  onDetach,
  onDelete,
}: {
  sim: LandingZoneState;
  policy: Scp;
  tab: PolicyTab;
  onTab: (tab: PolicyTab) => void;
  onBack: () => void;
  onAttach: () => void;
  onDetach: (target: string) => void;
  onDelete: () => void;
}) {
  const targets = policy.targets.map((id) => ({
    id,
    name: targetName(sim, id),
    type: id === ROOT_ID ? "Root" : id.startsWith("ou-") ? "Organizational unit" : "AWS account",
  }));
  return (
    <ContentLayout
      header={
        <Header
          variant="h1"
          actions={
            <Button onClick={onDelete} disabled={policy.awsManaged} disabledReason="AWS managed policies can't be deleted.">
              Delete
            </Button>
          }
        >
          {policy.name}
        </Header>
      }
    >
      <SpaceBetween size="l">
        <Crumbs items={[{ label: "Service control policies", onClick: onBack }, { label: policy.name }]} />
        <Container header={<Header variant="h2">Policy details</Header>}>
          <Details
            items={[
              { label: "Policy ID", value: policy.id },
              { label: "Type", value: policy.awsManaged ? "AWS managed policy" : "Customer managed policy" },
              { label: "Description", value: policy.description || "-" },
            ]}
          />
        </Container>
        <Tabs
          activeTabId={tab}
          onChange={({ detail }) => onTab(detail.activeTabId as PolicyTab)}
          tabs={[
            {
              id: "details",
              label: "Content",
              content: <Textarea value={policy.content} readOnly rows={16} ariaLabel="Policy content" />,
            },
            {
              id: "targets",
              label: "Targets",
              content: (
                <Table
                  items={targets}
                  trackBy="id"
                  header={
                    <Header
                      counter={`(${targets.length})`}
                      actions={<Button onClick={onAttach}>Attach</Button>}
                      description="Accounts and OUs this policy applies to. OUs pass it down to every account inside."
                    >
                      Targets
                    </Header>
                  }
                  columnDefinitions={[
                    { id: "name", header: "Name", cell: (target) => target.name, isRowHeader: true },
                    { id: "type", header: "Type", cell: (target) => target.type },
                    { id: "id", header: "ID", cell: (target) => target.id },
                    {
                      id: "detach",
                      header: "Actions",
                      cell: (target) => (
                        <Button variant="inline-link" ariaLabel={`Detach from ${target.name}`} onClick={() => onDetach(target.id)}>
                          Detach
                        </Button>
                      ),
                    },
                  ]}
                  empty={<EmptyState title="Not attached" body="Attach this policy to the Workloads OU." action={<Button onClick={onAttach}>Attach</Button>} />}
                />
              ),
            },
          ]}
        />
      </SpaceBetween>
    </ContentLayout>
  );
}

function AttachPolicyModal({
  sim,
  policyId,
  onClose,
  onAttach,
}: {
  sim: LandingZoneState;
  policyId: string;
  onClose: () => void;
  onAttach: (target: string) => string | null;
}) {
  const policy = findPolicy(sim, policyId);
  const [target, setTarget] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const items = treeRows(sim).map((row) => ({
    value: row.id,
    label: row.name,
    description: row.kind === "root" ? "Root" : row.kind === "ou" ? `Organizational unit ${row.id}` : `AWS account ${row.id}`,
  }));
  return (
    <SimpleModal
      header={`Attach ${policy?.name ?? "policy"}`}
      submitLabel="Attach policy"
      onClose={onClose}
      onSubmit={() => setError(target ? onAttach(target) : "Choose a target.")}
      error={error}
    >
      <FormField label="Target" description="Attach guardrails to an OU so every account inside inherits them.">
        <RadioGroup value={target} onChange={({ detail }) => setTarget(detail.value)} items={items} />
      </FormField>
    </SimpleModal>
  );
}

/* ---------------------------------------------------------------------- */
/* Organizations: compliance (simulated)                                   */
/* ---------------------------------------------------------------------- */

function ComplianceView({
  sim,
  onRun,
  onRemediate,
  onDeploymentTest,
}: {
  sim: LandingZoneState;
  onRun: () => void;
  onRemediate: (id: string) => void;
  onDeploymentTest: () => void;
}) {
  const findings = sim.complianceRun?.findings ?? [];
  const open = findings.filter((finding) => finding.status === "NON_COMPLIANT").length;
  return (
    <ContentLayout
      header={
        <Header
          variant="h1"
          description="A simulated organization-wide view that reads AWS Config rule results from org-aggregator."
          actions={
            <SpaceBetween direction="horizontal" size="xs">
              <Button onClick={onDeploymentTest}>Deployment test (simulated)</Button>
              <Button variant="primary" onClick={onRun}>
                Run compliance check
              </Button>
            </SpaceBetween>
          }
        >
          Compliance
        </Header>
      }
    >
      <SpaceBetween size="l">
        {sim.complianceRun && (
          <Alert type={open ? "warning" : "success"} header={open ? `${open} noncompliant resources` : "All resources are compliant"}>
            {open ? "Remediate each finding, then run the compliance check again." : "Keep this result as audit evidence."}
          </Alert>
        )}
        <Table
          items={findings}
          trackBy="id"
          header={<Header counter={`(${findings.length})`}>Findings</Header>}
          columnDefinitions={[
            { id: "resource", header: "Resource", cell: (finding) => finding.resource, isRowHeader: true },
            { id: "rule", header: "Rule", cell: (finding) => <Box variant="code">{finding.rule}</Box> },
            { id: "type", header: "Resource type", cell: (finding) => finding.resourceType },
            { id: "account", header: "Account", cell: (finding) => finding.accountName },
            {
              id: "status",
              header: "Compliance",
              cell: (finding) => (
                <StatusIndicator type={finding.status === "COMPLIANT" ? "success" : "error"}>
                  {finding.status === "COMPLIANT" ? "Compliant" : "Noncompliant"}
                </StatusIndicator>
              ),
            },
            { id: "detail", header: "Detail", cell: (finding) => finding.detail },
            {
              id: "action",
              header: "Actions",
              cell: (finding) => {
                if (finding.status === "COMPLIANT") return "-";
                if (sim.remediations.includes(finding.id)) return <StatusIndicator type="pending">Remediated, run the check again</StatusIndicator>;
                if (finding.id !== "s3-public" && finding.id !== "required-tags") return "Fix in the lab task";
                return (
                  <Button ariaLabel={`Remediate ${finding.resource}`} onClick={() => onRemediate(finding.id)}>
                    Remediate
                  </Button>
                );
              },
            },
          ]}
          empty={<EmptyState title="No results yet" body="Choose Run compliance check to evaluate every account." />}
        />
        <Container
          header={
            <Header variant="h2" description="Tries three S3 deployments in prod through the SCPs on Workloads. Nothing is deployed.">
              Deployment test (simulated)
            </Header>
          }
        >
          {sim.deploymentTest ? (
            <OutcomeTable title="Deployment results" outcomes={sim.deploymentTest} description="Requests made as PlatformAdmin in prod." />
          ) : (
            <Box color="text-body-secondary">Choose Deployment test (simulated) after remediating.</Box>
          )}
        </Container>
      </SpaceBetween>
    </ContentLayout>
  );
}

function TagModal({ onClose, onSave }: { onClose: () => void; onSave: (value: string) => string | null }) {
  const [value, setValue] = useState("");
  const [error, setError] = useState<string | null>(null);
  return (
    <SimpleModal header="Remediate: add required tag" submitLabel="Remediate" onClose={onClose} onSubmit={() => setError(onSave(value))} error={error}>
      <Box>Adds the {REQUIRED_TAG} tag to prod-api-server with the AWS-AddRequiredTags remediation (simulated).</Box>
      <FormField label={`${REQUIRED_TAG} tag value`}>
        <Input value={value} onChange={({ detail }) => setValue(detail.value)} placeholder="1234" />
      </FormField>
    </SimpleModal>
  );
}

/* ---------------------------------------------------------------------- */
/* IAM Identity Center                                                     */
/* ---------------------------------------------------------------------- */

function PermissionSetsView({ sim, onCreate, onDelete }: { sim: LandingZoneState; onCreate: () => void; onDelete: (name: string) => void }) {
  return (
    <ContentLayout
      header={
        <Header
          variant="h1"
          description="A permission set is a template of policies. Identity Center creates a role from it in each account you assign it to."
          actions={
            <Button variant="primary" onClick={onCreate}>
              Create permission set
            </Button>
          }
        >
          Permission sets
        </Header>
      }
    >
      <Table
        items={sim.permissionSets}
        trackBy="name"
        header={<Header counter={`(${sim.permissionSets.length})`}>Permission sets</Header>}
        columnDefinitions={[
          { id: "name", header: "Name", cell: (set) => set.name, isRowHeader: true },
          { id: "policies", header: "AWS managed policies", cell: (set) => set.managedPolicies.join(", ") },
          { id: "boundary", header: "Permissions boundary", cell: (set) => set.boundary?.name ?? "None" },
          { id: "session", header: "Session duration", cell: (set) => set.sessionDuration },
          {
            id: "delete",
            header: "Actions",
            cell: (set) => (
              <Button variant="inline-link" ariaLabel={`Delete ${set.name}`} onClick={() => onDelete(set.name)}>
                Delete
              </Button>
            ),
          },
        ]}
        empty={
          <EmptyState title="No permission sets" body="Create ViewOnlyAccess and PlatformAdmin." action={<Button onClick={onCreate}>Create permission set</Button>} />
        }
      />
    </ContentLayout>
  );
}

const PS_STEPS = ["Select permission set type", "Specify policies and permissions boundary", "Specify permission set details", "Review and create"];
const SESSION_OPTIONS = ["1 hour", "2 hours", "4 hours", "8 hours", "12 hours"];

function CreatePermissionSetView({ onCancel, onCreate }: { onCancel: () => void; onCreate: (input: PermissionSetInput) => string | null }) {
  const [step, setStep] = useState(0);
  const [type, setType] = useState<"predefined" | "custom">("predefined");
  const [predefined, setPredefined] = useState("ViewOnlyAccess");
  const [custom, setCustom] = useState<string[]>([]);
  const [useBoundary, setUseBoundary] = useState(false);
  const [boundaryName, setBoundaryName] = useState("");
  const [boundaryDocument, setBoundaryDocument] = useState("");
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [session, setSession] = useState("1 hour");
  const [error, setError] = useState<string | null>(null);

  const policies = type === "predefined" ? [predefined] : custom;
  const input: PermissionSetInput = {
    type,
    managedPolicies: policies,
    useBoundary,
    boundaryName,
    boundaryDocument,
    name,
    description,
    sessionDuration: session,
  };

  const navigate = (index: number) => {
    setError(null);
    if (index > step && step === 1 && type === "custom" && custom.length === 0) {
      setError("Choose at least one AWS managed policy.");
      return;
    }
    if (index >= 2 && !name && type === "predefined") setName(predefined);
    setStep(index);
  };

  let body: ReactNode;
  if (step === 0) {
    body = (
      <Container header={<Header variant="h2">Permission set type</Header>}>
        <SpaceBetween size="l">
          <RadioGroup
            value={type}
            onChange={({ detail }) => setType(detail.value as "predefined" | "custom")}
            items={[
              { value: "predefined", label: "Predefined permission set", description: "Use one AWS managed policy, such as ViewOnlyAccess." },
              { value: "custom", label: "Custom permission set", description: "Combine policies and add a permissions boundary." },
            ]}
          />
          {type === "predefined" && (
            <FormField label="Policy for predefined permission set">
              <RadioGroup
                value={predefined}
                onChange={({ detail }) => setPredefined(detail.value)}
                items={MANAGED_POLICIES.map((policy) => ({ value: policy, label: policy }))}
              />
            </FormField>
          )}
        </SpaceBetween>
      </Container>
    );
  } else if (step === 1) {
    body =
      type === "predefined" ? (
        <Container header={<Header variant="h2">Policies</Header>}>
          <Box>Predefined permission sets use {predefined}. Choose Next.</Box>
        </Container>
      ) : (
        <SpaceBetween size="l">
          <Container header={<Header variant="h2">AWS managed policies</Header>}>
            <SpaceBetween size="xs">
              {MANAGED_POLICIES.map((policy) => (
                <Checkbox
                  key={policy}
                  checked={custom.includes(policy)}
                  onChange={({ detail }) => setCustom(detail.checked ? [...custom, policy] : custom.filter((entry) => entry !== policy))}
                >
                  {policy}
                </Checkbox>
              ))}
            </SpaceBetween>
          </Container>
          <Container
            header={
              <Header variant="h2" description="The boundary sets the maximum permissions the role can ever have, even if its policies allow more.">
                Permissions boundary
              </Header>
            }
          >
            <SpaceBetween size="l">
              <Checkbox checked={useBoundary} onChange={({ detail }) => setUseBoundary(detail.checked)}>
                Use a customer managed policy as a permissions boundary
              </Checkbox>
              {useBoundary && (
                <>
                  <FormField label="Policy name" description="This customer managed policy must exist in every account you assign the permission set to.">
                    <Input value={boundaryName} onChange={({ detail }) => setBoundaryName(detail.value)} placeholder={LAB_BOUNDARY} />
                  </FormField>
                  <FormField
                    label="Boundary policy document (simulated)"
                    description="In the lab, this document is deployed as the customer managed policy in each assigned account."
                    secondaryControl={
                      <Button
                        formAction="none"
                        onClick={() => {
                          setBoundaryDocument(BOUNDARY_TEMPLATE);
                          if (!boundaryName) setBoundaryName(LAB_BOUNDARY);
                        }}
                      >
                        Use example boundary
                      </Button>
                    }
                  >
                    <Textarea value={boundaryDocument} onChange={({ detail }) => setBoundaryDocument(detail.value)} rows={14} spellcheck={false} />
                  </FormField>
                </>
              )}
            </SpaceBetween>
          </Container>
        </SpaceBetween>
      );
  } else if (step === 2) {
    body = (
      <Container header={<Header variant="h2">Permission set details</Header>}>
        <SpaceBetween size="l">
          <FormField label="Permission set name" description="Up to 32 characters.">
            <Input value={name} onChange={({ detail }) => setName(detail.value)} placeholder="PlatformAdmin" />
          </FormField>
          <FormField label="Description - optional">
            <Input value={description} onChange={({ detail }) => setDescription(detail.value)} />
          </FormField>
          <FormField label="Session duration">
            <Select
              selectedOption={{ label: session, value: session }}
              onChange={({ detail }) => setSession(detail.selectedOption.value ?? "1 hour")}
              options={SESSION_OPTIONS.map((option) => ({ label: option, value: option }))}
            />
          </FormField>
        </SpaceBetween>
      </Container>
    );
  } else {
    body = (
      <Container header={<Header variant="h2">Review</Header>}>
        <Details
          columns={2}
          items={[
            { label: "Name", value: name || "-" },
            { label: "Type", value: type === "predefined" ? "Predefined" : "Custom" },
            { label: "AWS managed policies", value: policies.join(", ") || "None" },
            { label: "Permissions boundary", value: type === "custom" && useBoundary ? boundaryName || "-" : "None" },
            { label: "Session duration", value: session },
          ]}
        />
      </Container>
    );
  }

  return (
    <ContentLayout header={<Crumbs items={[{ label: "Permission sets", onClick: onCancel }, { label: "Create permission set" }]} />}>
      <Wizard
        activeStepIndex={step}
        onNavigate={({ detail }) => navigate(detail.requestedStepIndex)}
        onCancel={onCancel}
        onSubmit={() => setError(onCreate(input))}
        i18nStrings={WIZARD_STRINGS("Create")}
        steps={PS_STEPS.map((title, index) => ({ title, content: index === step ? body : null, errorText: index === step ? (error ?? undefined) : undefined }))}
      />
    </ContentLayout>
  );
}

function AssignmentsView({
  sim,
  onAssign,
  onRemove,
}: {
  sim: LandingZoneState;
  onAssign: () => void;
  onRemove: (assignment: Assignment) => void;
}) {
  const rows = sim.assignments.map((assignment) => ({ ...assignment, key: `${assignment.group}|${assignment.permissionSet}|${assignment.accountId}` }));
  return (
    <ContentLayout
      header={
        <Header
          variant="h1"
          description="Give groups access to accounts by pairing them with permission sets. No long-lived IAM users needed."
          actions={
            <Button variant="primary" onClick={onAssign}>
              Assign users or groups
            </Button>
          }
        >
          Assignments
        </Header>
      }
    >
      <Table
        items={rows}
        trackBy="key"
        header={<Header counter={`(${rows.length})`}>Account assignments</Header>}
        columnDefinitions={[
          { id: "group", header: "Group", cell: (row) => row.group, isRowHeader: true },
          { id: "set", header: "Permission set", cell: (row) => row.permissionSet },
          { id: "account", header: "AWS account", cell: (row) => `${findAccount(sim, row.accountId)?.name ?? row.accountId} (${row.accountId})` },
          { id: "status", header: "Provisioning", cell: () => <StatusIndicator>Provisioned</StatusIndicator> },
          {
            id: "remove",
            header: "Actions",
            cell: (row) => (
              <Button
                variant="inline-link"
                ariaLabel={`Remove ${row.group} ${row.permissionSet} ${findAccount(sim, row.accountId)?.name ?? ""}`}
                onClick={() => onRemove(row)}
              >
                Remove
              </Button>
            ),
          },
        ]}
        empty={<EmptyState title="No assignments" body="Assign PlatformAdmins and Auditors to the workload accounts." />}
      />
    </ContentLayout>
  );
}

function AssignView({
  sim,
  onCancel,
  onSubmit,
}: {
  sim: LandingZoneState;
  onCancel: () => void;
  onSubmit: (input: { group: string; permissionSet: string; accountIds: string[] }) => string | null;
}) {
  const [accounts, setAccounts] = useState<string[]>([]);
  const [group, setGroup] = useState<string | null>(null);
  const [permissionSet, setPermissionSet] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!group) return setError("Choose a group.");
    if (!permissionSet) return setError("Choose a permission set. Create one first if the list is empty.");
    setError(onSubmit({ group, permissionSet, accountIds: accounts }));
  };
  return (
    <form onSubmit={submit} noValidate>
      <SpaceBetween size="l">
        <Crumbs items={[{ label: "Assignments", onClick: onCancel }, { label: "Assign users or groups" }]} />
        <Form
          header={<Header variant="h1">Assign users or groups</Header>}
          actions={<FormButtons onCancel={onCancel} submitLabel="Submit" />}
          errorText={error ?? undefined}
        >
          <SpaceBetween size="l">
            <Container header={<Header variant="h2">AWS accounts</Header>}>
              <SpaceBetween size="xs">
                {sim.accounts.map((account) => (
                  <Checkbox
                    key={account.id}
                    checked={accounts.includes(account.id)}
                    onChange={({ detail }) =>
                      setAccounts(detail.checked ? [...accounts, account.id] : accounts.filter((entry) => entry !== account.id))
                    }
                    description={`${account.id} · ${targetName(sim, account.parentId)}`}
                  >
                    {account.name}
                  </Checkbox>
                ))}
              </SpaceBetween>
            </Container>
            <Container header={<Header variant="h2">Users and groups</Header>}>
              <FormField label="Group">
                <Select
                  selectedOption={group ? { label: group, value: group } : null}
                  onChange={({ detail }) => setGroup(detail.selectedOption.value ?? null)}
                  options={LAB_GROUPS.map((entry) => ({ label: entry, value: entry }))}
                  placeholder="Choose a group"
                />
              </FormField>
            </Container>
            <Container header={<Header variant="h2">Permission sets</Header>}>
              <FormField label="Permission set">
                <Select
                  selectedOption={permissionSet ? { label: permissionSet, value: permissionSet } : null}
                  onChange={({ detail }) => setPermissionSet(detail.selectedOption.value ?? null)}
                  options={sim.permissionSets.map((set) => ({ label: set.name, value: set.name, description: set.managedPolicies.join(", ") }))}
                  placeholder="Choose a permission set"
                  empty="No permission sets yet"
                />
              </FormField>
            </Container>
          </SpaceBetween>
        </Form>
      </SpaceBetween>
    </form>
  );
}

/* ---------------------------------------------------------------------- */
/* CloudTrail                                                              */
/* ---------------------------------------------------------------------- */

function TrailsView({ sim, onCreate, onDelete }: { sim: LandingZoneState; onCreate: () => void; onDelete: (name: string) => void }) {
  return (
    <ContentLayout
      header={
        <Header
          variant="h1"
          description="A trail delivers API activity to an S3 bucket. An organization trail logs every account."
          actions={
            <Button variant="primary" onClick={onCreate}>
              Create trail
            </Button>
          }
        >
          Trails
        </Header>
      }
    >
      <SpaceBetween size="l">
        <Signed account={`management (${MANAGEMENT_ACCOUNT_ID})`} />
        <Table
          items={sim.trails}
          trackBy="name"
          header={<Header counter={`(${sim.trails.length})`}>Trails</Header>}
          columnDefinitions={[
            { id: "name", header: "Name", cell: (trail) => trail.name, isRowHeader: true },
            { id: "region", header: "Home region", cell: () => HOME_REGION },
            { id: "multi", header: "Multi-region trail", cell: (trail) => (trail.allRegions ? "Yes" : "No") },
            { id: "org", header: "Organization trail", cell: (trail) => (trail.organizationTrail ? "Yes" : "No") },
            { id: "events", header: "Management events", cell: (trail) => [trail.readEvents && "Read", trail.writeEvents && "Write"].filter(Boolean).join(", ") },
            { id: "validation", header: "Log file validation", cell: (trail) => (trail.logFileValidation ? "Enabled" : "Disabled") },
            { id: "bucket", header: "S3 bucket", cell: (trail) => trail.bucket },
            { id: "status", header: "Status", cell: (trail) => <StatusIndicator>{trail.logging ? "Logging" : "Off"}</StatusIndicator> },
            {
              id: "delete",
              header: "Actions",
              cell: (trail) => (
                <Button variant="inline-link" ariaLabel={`Delete ${trail.name}`} onClick={() => onDelete(trail.name)}>
                  Delete
                </Button>
              ),
            },
          ]}
          empty={<EmptyState title="No trails" body="Create org-trail for the whole organization." action={<Button onClick={onCreate}>Create trail</Button>} />}
        />
      </SpaceBetween>
    </ContentLayout>
  );
}

const TRAIL_STEPS = ["Choose trail attributes", "Choose log events", "Review and create"];

function CreateTrailView({ sim, onCancel, onCreate }: { sim: LandingZoneState; onCancel: () => void; onCreate: (input: TrailInput) => string | null }) {
  const [step, setStep] = useState(0);
  const [input, setInput] = useState<TrailInput>({
    name: "",
    bucket: "",
    organizationTrail: false,
    allRegions: true,
    readEvents: true,
    writeEvents: true,
    logFileValidation: true,
  });
  const [error, setError] = useState<string | null>(null);
  const set = (patch: Partial<TrailInput>) => setInput((current) => ({ ...current, ...patch }));
  const bucketOptions = sim.buckets.map((bucket) => ({ label: bucket.name, value: bucket.name, description: bucket.region }));

  let body: ReactNode;
  if (step === 0) {
    body = (
      <SpaceBetween size="l">
        <Container header={<Header variant="h2">General details</Header>}>
          <SpaceBetween size="l">
            <FormField label="Trail name" description="3 to 128 characters. Only letters, numbers, periods, underscores and dashes.">
              <Input value={input.name} onChange={({ detail }) => set({ name: detail.value })} placeholder="org-trail" />
            </FormField>
            <Checkbox
              checked={input.organizationTrail}
              onChange={({ detail }) => set({ organizationTrail: detail.checked })}
              description="Log events for every account in your organization. Member accounts can see the trail but can't change it."
            >
              Enable for all accounts in my organization
            </Checkbox>
            <Checkbox
              checked={input.allRegions}
              onChange={({ detail }) => set({ allRegions: detail.checked })}
              description="Record activity in every current and future Region."
            >
              Multi-region trail
            </Checkbox>
            <FormField label="Storage location">
              <RadioGroup
                value="existing"
                onChange={() => undefined}
                items={[
                  { value: "new", label: "Create new S3 bucket", disabled: true, description: NOT_IN_LAB },
                  { value: "existing", label: "Use existing S3 bucket" },
                ]}
              />
            </FormField>
            <FormField label="Trail log bucket name" description="Create the bucket in S3 first and apply the recommended CloudTrail policy.">
              <Select
                selectedOption={bucketOptions.find((option) => option.value === input.bucket) ?? null}
                onChange={({ detail }) => set({ bucket: detail.selectedOption.value ?? "" })}
                options={bucketOptions}
                placeholder="Choose a bucket"
                empty="No buckets. Create one in S3."
              />
            </FormField>
            <Checkbox
              checked={input.logFileValidation}
              onChange={({ detail }) => set({ logFileValidation: detail.checked })}
              description="CloudTrail delivers a signed digest file every hour so you can prove logs weren't changed."
            >
              Log file validation
            </Checkbox>
          </SpaceBetween>
        </Container>
      </SpaceBetween>
    );
  } else if (step === 1) {
    body = (
      <SpaceBetween size="l">
        <Container header={<Header variant="h2">Events</Header>}>
          <SpaceBetween size="xs">
            <Checkbox checked disabled description="Capture management operations, such as creating users or stopping logging.">
              Management events
            </Checkbox>
            <Checkbox checked={false} disabled description={NOT_IN_LAB}>
              Data events
            </Checkbox>
            <Checkbox checked={false} disabled description={NOT_IN_LAB}>
              Insights events
            </Checkbox>
          </SpaceBetween>
        </Container>
        <Container header={<Header variant="h2">Management events</Header>}>
          <FormField label="API activity" description="Choose the activities you want to log.">
            <SpaceBetween size="xs">
              <Checkbox checked={input.readEvents} onChange={({ detail }) => set({ readEvents: detail.checked })}>
                Read
              </Checkbox>
              <Checkbox checked={input.writeEvents} onChange={({ detail }) => set({ writeEvents: detail.checked })}>
                Write
              </Checkbox>
            </SpaceBetween>
          </FormField>
        </Container>
      </SpaceBetween>
    );
  } else {
    body = (
      <Container header={<Header variant="h2">Review</Header>}>
        <Details
          columns={2}
          items={[
            { label: "Trail name", value: input.name || "-" },
            { label: "Organization trail", value: input.organizationTrail ? "Yes" : "No" },
            { label: "Multi-region trail", value: input.allRegions ? "Yes" : "No" },
            { label: "S3 bucket", value: input.bucket || "-" },
            { label: "Log file validation", value: input.logFileValidation ? "Enabled" : "Disabled" },
            { label: "API activity", value: [input.readEvents && "Read", input.writeEvents && "Write"].filter(Boolean).join(", ") || "None" },
          ]}
        />
      </Container>
    );
  }

  return (
    <ContentLayout header={<Crumbs items={[{ label: "Trails", onClick: onCancel }, { label: "Create trail" }]} />}>
      <Wizard
        activeStepIndex={step}
        onNavigate={({ detail }) => {
          setError(null);
          setStep(detail.requestedStepIndex);
        }}
        onCancel={onCancel}
        onSubmit={() => setError(onCreate(input))}
        i18nStrings={WIZARD_STRINGS("Create trail")}
        steps={TRAIL_STEPS.map((title, index) => ({ title, content: index === step ? body : null, errorText: index === step ? (error ?? undefined) : undefined }))}
      />
    </ContentLayout>
  );
}

/* ---------------------------------------------------------------------- */
/* Config                                                                  */
/* ---------------------------------------------------------------------- */

function ConfigDashboardView({ sim, onTurnOn }: { sim: LandingZoneState; onTurnOn: () => void }) {
  return (
    <ContentLayout
      header={
        <Header variant="h1" description="AWS Config records how resources are configured and evaluates them against rules.">
          Dashboard
        </Header>
      }
    >
      <SpaceBetween size="l">
        <Container
          header={
            <Header
              variant="h2"
              actions={
                <Button onClick={onTurnOn} disabled={sim.configRecording} disabledReason="Recording is already on.">
                  Turn on recording (simulated)
                </Button>
              }
              description="In a real landing zone, a CloudFormation StackSet turns on the recorder in every account. Here it is one simulated step."
            >
              Configuration recorder
            </Header>
          }
        >
          <Details
            items={[
              {
                label: "Recording status",
                value: <StatusIndicator type={sim.configRecording ? "success" : "stopped"}>{sim.configRecording ? "Recording" : "Not recording"}</StatusIndicator>,
              },
              { label: "Resource types", value: sim.configRecording ? "All supported resource types" : "-" },
              { label: "Accounts", value: sim.configRecording ? `${sim.accounts.length} accounts, every Region` : "-" },
            ]}
          />
        </Container>
        <Container header={<Header variant="h2">Aggregated view</Header>}>
          <Box>
            {sim.aggregators.length
              ? `${sim.aggregators.length} aggregator(s): ${sim.aggregators.map((aggregator) => aggregator.name).join(", ")}`
              : "No aggregators. Create one under Aggregators to see every account in one place."}
          </Box>
        </Container>
      </SpaceBetween>
    </ContentLayout>
  );
}

function AggregatorsView({ sim, onCreate, onDelete }: { sim: LandingZoneState; onCreate: () => void; onDelete: (name: string) => void }) {
  return (
    <ContentLayout
      header={
        <Header
          variant="h1"
          description="An aggregator collects Config data from multiple accounts and Regions into one account."
          actions={
            <Button variant="primary" onClick={onCreate}>
              Create aggregator
            </Button>
          }
        >
          Aggregators
        </Header>
      }
    >
      <Table
        items={sim.aggregators}
        trackBy="name"
        header={<Header counter={`(${sim.aggregators.length})`}>Aggregators</Header>}
        columnDefinitions={[
          { id: "name", header: "Name", cell: (aggregator) => aggregator.name, isRowHeader: true },
          { id: "account", header: "Aggregator account", cell: (aggregator) => `${targetName(sim, aggregator.accountId)} (${aggregator.accountId})` },
          {
            id: "source",
            header: "Source",
            cell: (aggregator) => (aggregator.sourceType === "organization" ? "Organization" : aggregator.sourceAccounts.join(", ")),
          },
          { id: "regions", header: "Regions", cell: (aggregator) => (aggregator.allRegions ? "All current and future Regions" : HOME_REGION) },
          {
            id: "delete",
            header: "Actions",
            cell: (aggregator) => (
              <Button variant="inline-link" ariaLabel={`Delete ${aggregator.name}`} onClick={() => onDelete(aggregator.name)}>
                Delete
              </Button>
            ),
          },
        ]}
        empty={<EmptyState title="No aggregators" body="Create org-aggregator in the audit account." action={<Button onClick={onCreate}>Create aggregator</Button>} />}
      />
    </ContentLayout>
  );
}

function CreateAggregatorView({
  sim,
  onCancel,
  onCreate,
}: {
  sim: LandingZoneState;
  onCancel: () => void;
  onCreate: (input: AggregatorInput) => string | null;
}) {
  const [input, setInput] = useState<AggregatorInput>({
    name: "",
    accountId: MANAGEMENT_ACCOUNT_ID,
    sourceType: "organization",
    sourceAccounts: "",
    allRegions: false,
  });
  const [error, setError] = useState<string | null>(null);
  const set = (patch: Partial<AggregatorInput>) => setInput((current) => ({ ...current, ...patch }));
  const accountOptions = sim.accounts.map((account) => ({ label: `${account.name} (${account.id})`, value: account.id }));
  const submit = (event: FormEvent) => {
    event.preventDefault();
    setError(onCreate(input));
  };
  return (
    <form onSubmit={submit} noValidate>
      <SpaceBetween size="l">
        <Crumbs items={[{ label: "Aggregators", onClick: onCancel }, { label: "Create aggregator" }]} />
        <Form
          header={<Header variant="h1">Create aggregator</Header>}
          actions={<FormButtons onCancel={onCancel} submitLabel="Create aggregator" />}
          errorText={error ?? undefined}
        >
          <SpaceBetween size="l">
            <Container header={<Header variant="h2">Aggregator details</Header>}>
              <SpaceBetween size="l">
                <FormField label="Aggregator name">
                  <Input value={input.name} onChange={({ detail }) => set({ name: detail.value })} placeholder="org-aggregator" />
                </FormField>
                <FormField label="Aggregator account (simulated)" description="The account that owns the aggregator. Security tooling belongs in audit.">
                  <Select
                    selectedOption={accountOptions.find((option) => option.value === input.accountId) ?? null}
                    onChange={({ detail }) => set({ accountId: detail.selectedOption.value ?? MANAGEMENT_ACCOUNT_ID })}
                    options={accountOptions}
                  />
                </FormField>
              </SpaceBetween>
            </Container>
            <Container header={<Header variant="h2">Select source accounts</Header>}>
              <SpaceBetween size="l">
                <RadioGroup
                  value={input.sourceType}
                  onChange={({ detail }) => set({ sourceType: detail.value as AggregatorInput["sourceType"] })}
                  items={[
                    { value: "organization", label: "Add my organization", description: "Every account, including accounts added later." },
                    { value: "accounts", label: "Add individual account IDs" },
                  ]}
                />
                {input.sourceType === "accounts" && (
                  <FormField label="Account IDs" description="Separate IDs with commas.">
                    <Input value={input.sourceAccounts} onChange={({ detail }) => set({ sourceAccounts: detail.value })} />
                  </FormField>
                )}
                {input.sourceType === "organization" && (
                  <FormField label="IAM role">
                    <Input value="AWSConfigRoleForOrganizations (created for you)" disabled onChange={() => undefined} />
                  </FormField>
                )}
              </SpaceBetween>
            </Container>
            <Container header={<Header variant="h2">Regions</Header>}>
              <Checkbox checked={input.allRegions} onChange={({ detail }) => set({ allRegions: detail.checked })}>
                Include all current and future AWS Regions
              </Checkbox>
            </Container>
          </SpaceBetween>
        </Form>
      </SpaceBetween>
    </form>
  );
}

/* ---------------------------------------------------------------------- */
/* GuardDuty                                                               */
/* ---------------------------------------------------------------------- */

function GuardDutyOverview({ sim, onEnable }: { sim: LandingZoneState; onEnable: () => void }) {
  const enabled = sim.guardDuty.enabled;
  return (
    <ContentLayout
      header={
        <Header
          variant="h1"
          description="GuardDuty watches CloudTrail, VPC flow logs and DNS logs for threats."
          actions={!enabled && <Button variant="primary" onClick={onEnable}>Enable GuardDuty</Button>}
        >
          Overview
        </Header>
      }
    >
      <SpaceBetween size="l">
        <Signed account={`management (${MANAGEMENT_ACCOUNT_ID})`} />
        <Container header={<Header variant="h2">Detector</Header>}>
          <Details
            items={[
              { label: "Status", value: <StatusIndicator type={enabled ? "success" : "stopped"}>{enabled ? "Enabled" : "Not enabled"}</StatusIndicator> },
              { label: "Detector ID", value: enabled ? "12abc34d567e8fa901bc2d34e56789f0" : "-" },
              {
                label: "Delegated administrator",
                value: sim.guardDuty.delegatedAdmin ? `${targetName(sim, sim.guardDuty.delegatedAdmin)} (${sim.guardDuty.delegatedAdmin})` : "None",
              },
              { label: "Findings (simulated)", value: enabled ? "0 high, 0 medium, 0 low" : "-" },
            ]}
          />
        </Container>
      </SpaceBetween>
    </ContentLayout>
  );
}

function DelegatedAdminView({
  sim,
  onDelegate,
  onRemove,
}: {
  sim: LandingZoneState;
  onDelegate: (id: string) => string | null;
  onRemove: () => void;
}) {
  const [id, setId] = useState("");
  const [error, setError] = useState<string | null>(null);
  const admin = sim.guardDuty.delegatedAdmin;
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const result = onDelegate(id);
    setError(result);
    if (!result) setId("");
  };
  return (
    <ContentLayout
      header={
        <Header variant="h1" description="Let a member account manage GuardDuty for the whole organization.">
          Delegated administrator
        </Header>
      }
    >
      <SpaceBetween size="l">
        <form onSubmit={submit} noValidate>
          <Form errorText={error ?? undefined} actions={<Button variant="primary">Delegate</Button>}>
            <Container header={<Header variant="h2">Delegated administrator</Header>}>
              <FormField label="Delegated administrator account ID" description="Enter the 12-digit ID of the account that will manage GuardDuty.">
                <Input value={id} onChange={({ detail }) => setId(detail.value)} placeholder="123456789012" inputMode="numeric" />
              </FormField>
            </Container>
          </Form>
        </form>
        <Container
          header={
            <Header variant="h2" actions={admin && <Button onClick={onRemove}>Remove</Button>}>
              Current delegated administrator
            </Header>
          }
        >
          <Details
            items={[
              { label: "Account", value: admin ? `${targetName(sim, admin)} (${admin})` : "None" },
              { label: "Auto-enable", value: sim.guardDuty.autoEnable ? "All accounts" : "Off" },
            ]}
          />
        </Container>
        <Table
          items={sim.accounts}
          trackBy="id"
          header={<Header counter={`(${sim.accounts.length})`}>Accounts</Header>}
          columnDefinitions={[
            { id: "name", header: "Account", cell: (account) => account.name, isRowHeader: true },
            { id: "id", header: "Account ID", cell: (account) => account.id },
            {
              id: "status",
              header: "GuardDuty",
              cell: (account) => {
                const on = account.management ? sim.guardDuty.enabled : Boolean(admin);
                return <StatusIndicator type={on ? "success" : "stopped"}>{on ? "Enabled" : "Not enabled"}</StatusIndicator>;
              },
            },
          ]}
        />
      </SpaceBetween>
    </ContentLayout>
  );
}

/* ---------------------------------------------------------------------- */
/* S3                                                                      */
/* ---------------------------------------------------------------------- */

function BucketsView({ sim, onCreate, onOpen }: { sim: LandingZoneState; onCreate: () => void; onOpen: (bucket: string) => void }) {
  return (
    <ContentLayout
      header={
        <Header
          variant="h1"
          description="Buckets are containers for data stored in S3."
          actions={
            <Button variant="primary" onClick={onCreate}>
              Create bucket
            </Button>
          }
        >
          General purpose buckets
        </Header>
      }
    >
      <SpaceBetween size="l">
        <Signed account="log-archive" />
        <Table
          items={sim.buckets}
          trackBy="name"
          header={<Header counter={`(${sim.buckets.length})`}>General purpose buckets</Header>}
          columnDefinitions={[
            {
              id: "name",
              header: "Name",
              isRowHeader: true,
              cell: (bucket) => (
                <Button variant="inline-link" onClick={() => onOpen(bucket.name)}>
                  {bucket.name}
                </Button>
              ),
            },
            { id: "region", header: "AWS Region", cell: (bucket) => bucket.region },
            { id: "access", header: "Access", cell: (bucket) => (bucket.blockPublicAccess ? "Bucket and objects not public" : "Objects can be public") },
            { id: "policy", header: "Bucket policy", cell: (bucket) => (bucket.cloudTrailPolicy ? "CloudTrail recommended policy" : "None") },
          ]}
          empty={<EmptyState title="No buckets" body="Create the log bucket for the organization trail." action={<Button onClick={onCreate}>Create bucket</Button>} />}
        />
      </SpaceBetween>
    </ContentLayout>
  );
}

function CreateBucketView({
  onCancel,
  onCreate,
}: {
  onCancel: () => void;
  onCreate: (input: { name: string; region: string; blockPublicAccess: boolean }) => string | null;
}) {
  const [name, setName] = useState("");
  const [region, setRegion] = useState(HOME_REGION);
  const [blockPublicAccess, setBlockPublicAccess] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    setError(onCreate({ name, region, blockPublicAccess }));
  };
  return (
    <form onSubmit={submit} noValidate>
      <SpaceBetween size="l">
        <Crumbs items={[{ label: "General purpose buckets", onClick: onCancel }, { label: "Create bucket" }]} />
        <Form
          header={<Header variant="h1">Create bucket</Header>}
          actions={<FormButtons onCancel={onCancel} submitLabel="Create bucket" />}
          errorText={error ?? undefined}
        >
          <SpaceBetween size="l">
            <Container header={<Header variant="h2">General configuration</Header>}>
              <SpaceBetween size="l">
                <FormField label="AWS Region">
                  <Select
                    selectedOption={{ label: region, value: region }}
                    onChange={({ detail }) => setRegion(detail.selectedOption.value ?? HOME_REGION)}
                    options={REGION_OPTIONS.map((option) => ({ label: option, value: option }))}
                  />
                </FormField>
                <FormField label="Bucket name" description="Bucket names must be globally unique, for example lz-org-trail-logs.">
                  <Input value={name} onChange={({ detail }) => setName(detail.value)} placeholder="lz-org-trail-logs" />
                </FormField>
              </SpaceBetween>
            </Container>
            <Container header={<Header variant="h2" description="Public access is granted through ACLs, bucket policies or both.">Block Public Access settings for this bucket</Header>}>
              <Checkbox checked={blockPublicAccess} onChange={({ detail }) => setBlockPublicAccess(detail.checked)}>
                Block all public access
              </Checkbox>
            </Container>
          </SpaceBetween>
        </Form>
      </SpaceBetween>
    </form>
  );
}

function BucketDetailView({
  bucket,
  tab,
  onTab,
  onBack,
  onEditBpa,
  onApplyPolicy,
}: {
  bucket: Bucket;
  tab: BucketTab;
  onTab: (tab: BucketTab) => void;
  onBack: () => void;
  onEditBpa: () => void;
  onApplyPolicy: () => void;
}) {
  return (
    <ContentLayout header={<Header variant="h1">{bucket.name}</Header>}>
      <SpaceBetween size="l">
        <Crumbs items={[{ label: "General purpose buckets", onClick: onBack }, { label: bucket.name }]} />
        <Tabs
          activeTabId={tab}
          onChange={({ detail }) => onTab(detail.activeTabId as BucketTab)}
          tabs={[
            {
              id: "objects",
              label: "Objects",
              content: (
                <Container header={<Header variant="h2">Objects</Header>}>
                  <Box color="text-body-secondary">CloudTrail writes log files under AWSLogs/{ORG_ID}/ once the trail is logging.</Box>
                </Container>
              ),
            },
            {
              id: "properties",
              label: "Properties",
              content: (
                <Container header={<Header variant="h2">Bucket overview</Header>}>
                  <Details
                    items={[
                      { label: "AWS Region", value: bucket.region },
                      { label: "Amazon Resource Name (ARN)", value: `arn:aws:s3:::${bucket.name}` },
                      { label: "Account", value: "log-archive" },
                    ]}
                  />
                </Container>
              ),
            },
            {
              id: "permissions",
              label: "Permissions",
              content: (
                <SpaceBetween size="l">
                  <Container
                    header={
                      <Header variant="h2" actions={<Button onClick={onEditBpa}>Edit</Button>}>
                        Block public access (bucket settings)
                      </Header>
                    }
                  >
                    <StatusIndicator type={bucket.blockPublicAccess ? "success" : "warning"}>
                      Block all public access: {bucket.blockPublicAccess ? "On" : "Off"}
                    </StatusIndicator>
                  </Container>
                  <Container
                    header={
                      <Header
                        variant="h2"
                        description="CloudTrail needs permission to check the bucket ACL and write log files for the organization."
                        actions={
                          <Button onClick={onApplyPolicy} disabled={bucket.cloudTrailPolicy} disabledReason="The recommended policy is already applied.">
                            Apply recommended policy
                          </Button>
                        }
                      >
                        Bucket policy
                      </Header>
                    }
                  >
                    {bucket.cloudTrailPolicy ? (
                      <Textarea value={cloudTrailBucketPolicy(bucket.name)} readOnly rows={16} ariaLabel="Bucket policy" />
                    ) : (
                      <Box color="text-body-secondary">No policy to display.</Box>
                    )}
                  </Container>
                </SpaceBetween>
              ),
            },
          ]}
        />
      </SpaceBetween>
    </ContentLayout>
  );
}

function BlockPublicAccessModal({ bucket, onClose, onSave }: { bucket: Bucket; onClose: () => void; onSave: (enabled: boolean) => string | null }) {
  const [enabled, setEnabled] = useState(bucket.blockPublicAccess);
  const [error, setError] = useState<string | null>(null);
  return (
    <SimpleModal header="Edit Block public access (bucket settings)" submitLabel="Save changes" onClose={onClose} onSubmit={() => setError(onSave(enabled))} error={error}>
      <Checkbox checked={enabled} onChange={({ detail }) => setEnabled(detail.checked)}>
        Block all public access
      </Checkbox>
    </SimpleModal>
  );
}
