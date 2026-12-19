"use client";

import { useMemo, useState, type FormEvent, type ReactNode } from "react";
import {
  allScopes,
  assignPolicy,
  AUDITORS,
  AZURE_ROLES,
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
  DEFENDER_PLANS,
  deletePolicyAssignment,
  deploymentTestPassed,
  dissociatePublicIp,
  DURATIONS,
  enableDefender,
  enableSecureTransfer,
  findDefinition,
  findSubscription,
  findWorkspace,
  isCompliant,
  LAB_WORKSPACE,
  landingZoneAzureProjectResources,
  landingZoneAzureTasks,
  latestDeploymentTest,
  latestScan,
  locationLabel,
  LOCATIONS,
  LOG_CATEGORIES,
  mgName,
  moveSubscription,
  planCount,
  POLICY_DEFINITIONS,
  principalOptions,
  REQUIRED_CATEGORIES,
  removeRoleAssignment,
  runComplianceScan,
  runDeploymentTest,
  saveDiagnosticSetting,
  scanSummary,
  scopeLabel,
  SECURITY_LEADS,
  SUBSCRIPTION_NAMES,
  TENANT_ID,
  validateAssignPolicy,
  validateAssignPolicyBasics,
  validateAssignPolicyParameters,
  validateAssignPolicyRemediation,
  validateCreateWorkspace,
  type AssignPolicyInput,
  type AzureRole,
  type DefenderPlan,
  type DiagnosticSetting,
  type GroupType,
  type LandingZoneState,
  type LogCategory,
  type PolicyAssignment,
  type PolicyDefinitionId,
  type PolicyEffect,
  type RoleAssignment,
  type RoleAssignmentInput,
  type SimResult,
} from "@/lib/console/wave3/landing-zone-azure-sim";
import type { NavGroup } from "../console-shell";
import { Modal } from "../dialogs";
import { GridIcon, PlayIcon, PlusIcon, RefreshIcon, ShieldGlyph, TrashIcon } from "../icons";
import {
  AzureCreateWizard,
  Checkbox,
  Command,
  CommandBar,
  DataTable,
  DeploymentComplete,
  DetailsCard,
  LabConsoleFrame,
  nowIso,
  PageHeading,
  RadioCards,
  ResourceHeader,
  RowLink,
  Select,
  StatusIndicator,
  Tabs,
  textareaClass,
  Toggle,
  useConsole,
  useLabState,
} from "../kit";
import { Breadcrumbs, FormSection } from "../page-parts";
import { Alert, Button, Card, Field, StatusPill, TextInput } from "../ui";

type PolicyPage = "compliance" | "remediation" | "definitions" | "assignments";
type MonitorPage = "workspaces" | "diagnostics";
type DefenderPage = "overview" | "environment";
type EntraPage = "groups" | "pim";

type View =
  | { name: "home" }
  | { name: "mg-list" }
  | { name: "policy"; page: PolicyPage }
  | { name: "policy-assign"; definition?: PolicyDefinitionId }
  | { name: "monitor"; page: MonitorPage }
  | { name: "workspace-create" }
  | { name: "workspace-deployment"; workspace: string; deploymentName: string }
  | { name: "workspace"; workspace: string }
  | { name: "diag-edit"; subscription: string; setting?: string }
  | { name: "defender"; page: DefenderPage }
  | { name: "defender-plans"; subscription: string }
  | { name: "entra"; page: EntraPage }
  | { name: "group-create" }
  | { name: "pim-assign"; type: "Eligible" | "Active" };

type Area = "home" | "mg" | "policy" | "monitor" | "defender" | "entra";

type Dialog =
  | { kind: "create-mg" }
  | { kind: "move"; subscription: string }
  | { kind: "remove-role"; assignment: RoleAssignment }
  | { kind: "delete-policy"; assignment: PolicyAssignment }
  | { kind: "remediate"; assignment: PolicyAssignment }
  | null;

type Go = (view: View) => void;
type Run = (result: SimResult, success?: string, next?: View) => string | null;

function areaOf(view: View): Area {
  switch (view.name) {
    case "home":
      return "home";
    case "mg-list":
      return "mg";
    case "policy":
    case "policy-assign":
      return "policy";
    case "monitor":
    case "workspace-create":
    case "workspace-deployment":
    case "workspace":
    case "diag-edit":
      return "monitor";
    case "defender":
    case "defender-plans":
      return "defender";
    default:
      return "entra";
  }
}

const deploymentNameFor = (iso: string) => `Microsoft.LogAnalyticsOMS-${iso.slice(0, 19).replace(/\D/g, "")}`;
const timeLabel = (iso: string) => iso.slice(11, 19) + " UTC";

const AREA_LABELS: Record<Exclude<Area, "home">, string> = {
  mg: "Management groups",
  policy: "Azure Policy",
  monitor: "Monitor",
  defender: "Microsoft Defender for Cloud",
  entra: "Microsoft Entra ID",
};

export function LandingZoneAzureConsole() {
  const [sim, setSim] = useLabState(createInitialLandingZoneState);
  const [dialog, setDialog] = useState<Dialog>(null);
  const state = useConsole<View>(
    { name: "mg-list" },
    {
      entries: {
        "management-groups": { name: "mg-list" },
        policy: { name: "policy", page: "compliance" },
        monitor: { name: "monitor", page: "workspaces" },
        defender: { name: "defender", page: "environment" },
        entra: { name: "entra", page: "groups" },
      },
      isHome: (view) => view.name === "home",
    },
  );
  const { view, go, setFlash } = state;
  const tasks = useMemo(() => landingZoneAzureTasks(sim), [sim]);

  const run: Run = (result, success, next) => {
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
  };

  function act(result: SimResult, success?: string) {
    const error = run(result, success);
    if (error) {
      setFlash({ kind: "error", message: error });
    }
  }

  const area = areaOf(view);
  const homeItem = { label: "Home", onSelect: () => go({ name: "home" }) };
  const related = (except: Exclude<Area, "home">): NavGroup => ({
    label: "Related services",
    items: [
      { label: "Management groups", area: "mg" as const, view: { name: "mg-list" } as View },
      { label: "Azure Policy", area: "policy" as const, view: { name: "policy", page: "compliance" } as View },
      { label: "Monitor", area: "monitor" as const, view: { name: "monitor", page: "workspaces" } as View },
      { label: "Microsoft Defender for Cloud", area: "defender" as const, view: { name: "defender", page: "environment" } as View },
      { label: "Microsoft Entra ID", area: "entra" as const, view: { name: "entra", page: "groups" } as View },
    ]
      .filter((item) => item.area !== except)
      .map((item) => ({ label: item.label, onSelect: () => go(item.view) }))
      .concat(homeItem),
  });

  let navGroups: NavGroup[] = [];
  let productLabel = "Home";
  let productIcon: ReactNode = <GridIcon width={14} height={14} />;
  let navTitle = "Home";

  if (area === "mg") {
    productLabel = AREA_LABELS.mg;
    navTitle = "Management groups";
    navGroups = [
      {
        label: "",
        items: [
          { label: "Management groups", active: true, onSelect: () => go({ name: "mg-list" }) },
          { label: "Settings" },
          { label: "Activity log" },
        ],
      },
      related("mg"),
    ];
  } else if (area === "policy") {
    productLabel = AREA_LABELS.policy;
    navTitle = "Policy";
    const current = view.name === "policy" ? view.page : "assignments";
    const item = (label: string, page: PolicyPage) => ({ label, active: current === page, onSelect: () => go({ name: "policy", page }) });
    navGroups = [
      { label: "", items: [{ label: "Overview" }, { label: "Getting started" }, item("Compliance", "compliance"), item("Remediation", "remediation"), { label: "Events" }] },
      { label: "Authoring", items: [item("Definitions", "definitions"), item("Assignments", "assignments"), { label: "Exemptions" }] },
      related("policy"),
    ];
  } else if (area === "monitor") {
    productLabel = AREA_LABELS.monitor;
    navTitle = "Monitor";
    const current: MonitorPage = view.name === "monitor" ? view.page : view.name === "diag-edit" ? "diagnostics" : "workspaces";
    const item = (label: string, page: MonitorPage) => ({ label, active: current === page, onSelect: () => go({ name: "monitor", page }) });
    navGroups = [
      { label: "", items: [{ label: "Overview" }, { label: "Activity log" }, { label: "Alerts" }, { label: "Metrics" }, { label: "Logs" }] },
      { label: "Settings", items: [item("Log Analytics workspaces", "workspaces"), item("Diagnostic settings", "diagnostics"), { label: "Data Collection Rules" }] },
      related("monitor"),
    ];
  } else if (area === "defender") {
    productLabel = AREA_LABELS.defender;
    productIcon = <ShieldGlyph width={14} height={14} />;
    navTitle = "Microsoft Defender for Cloud";
    const current: DefenderPage = view.name === "defender" ? view.page : "environment";
    navGroups = [
      {
        label: "General",
        items: [
          { label: "Defender for Cloud", active: current === "overview", onSelect: () => go({ name: "defender", page: "overview" }) },
          { label: "Getting started" },
          { label: "Recommendations" },
          { label: "Security alerts" },
          { label: "Inventory" },
        ],
      },
      {
        label: "Management",
        items: [
          { label: "Environment settings", active: current === "environment", onSelect: () => go({ name: "defender", page: "environment" }) },
          { label: "Security solutions" },
          { label: "Workflow automation" },
        ],
      },
      related("defender"),
    ];
  } else if (area === "entra") {
    productLabel = AREA_LABELS.entra;
    productIcon = <ShieldGlyph width={14} height={14} />;
    navTitle = "Microsoft Entra ID";
    const current: EntraPage = view.name === "entra" ? view.page : view.name === "group-create" ? "groups" : "pim";
    navGroups = [
      {
        label: "",
        items: [
          { label: "Overview" },
          { label: "Users" },
          { label: "Groups", active: current === "groups", onSelect: () => go({ name: "entra", page: "groups" }) },
          { label: "Roles and administrators" },
          { label: "Enterprise applications" },
        ],
      },
      {
        label: "Identity Governance",
        items: [{ label: "PIM", active: current === "pim", onSelect: () => go({ name: "entra", page: "pim" }) }, { label: "Access reviews" }],
      },
      related("entra"),
    ];
  }

  let content: ReactNode;
  switch (view.name) {
    case "home":
      content = <HomeView go={go} />;
      break;
    case "mg-list":
      content = (
        <ManagementGroupsView
          sim={sim}
          go={go}
          onCreate={() => setDialog({ kind: "create-mg" })}
          onMove={(subscription) => setDialog({ kind: "move", subscription })}
        />
      );
      break;
    case "policy":
      content = (
        <PolicyView
          sim={sim}
          page={view.page}
          go={go}
          onScan={() => act(runComplianceScan(sim, nowIso()), "Compliance scan finished. The results below show every assignment in scope.")}
          onTest={() => act(runDeploymentTest(sim, nowIso()), "Deployment test finished. Review each result below.")}
          onSecureTransfer={(name) => act(enableSecureTransfer(sim, name), `Secure transfer required is now enabled on ${name}. Run the compliance scan again to update the results.`)}
          onDissociate={(name) => act(dissociatePublicIp(sim, name), `The public IP address was dissociated from ${name}. Run the compliance scan again to update the results.`)}
          onRemediate={(assignment) => setDialog({ kind: "remediate", assignment })}
          onDelete={(assignment) => setDialog({ kind: "delete-policy", assignment })}
        />
      );
      break;
    case "policy-assign":
      content = (
        <AssignPolicyView
          key={view.definition ?? "none"}
          sim={sim}
          definition={view.definition}
          onCancel={() => go({ name: "policy", page: "assignments" })}
          onCreate={(input) => run(assignPolicy(sim, input, nowIso()), `Creating policy assignment '${input.name.trim()}' succeeded.`, { name: "policy", page: "assignments" })}
        />
      );
      break;
    case "monitor":
      content = view.page === "workspaces" ? <WorkspacesView sim={sim} go={go} /> : <DiagnosticSettingsView sim={sim} go={go} />;
      break;
    case "workspace-create":
      content = (
        <WorkspaceCreateView
          sim={sim}
          go={go}
          onCreate={(input) => {
            const now = nowIso();
            return run(createWorkspace(sim, input, now), undefined, {
              name: "workspace-deployment",
              workspace: input.name.trim(),
              deploymentName: deploymentNameFor(now),
            });
          }}
        />
      );
      break;
    case "workspace-deployment": {
      const ws = findWorkspace(sim, view.workspace);
      content = (
        <DeploymentComplete
          deploymentName={view.deploymentName}
          resourceGroup={ws?.resourceGroup ?? ""}
          subscription={ws?.subscription ?? ""}
          resources={[{ name: view.workspace, type: "Microsoft.OperationalInsights/workspaces" }]}
          onOpen={() => go({ name: "workspace", workspace: view.workspace })}
        />
      );
      break;
    }
    case "workspace":
      content = <WorkspaceView sim={sim} name={view.workspace} go={go} />;
      break;
    case "diag-edit":
      content = (
        <DiagnosticSettingView
          key={`${view.subscription}-${view.setting ?? "new"}`}
          sim={sim}
          subscription={view.subscription}
          settingName={view.setting}
          go={go}
          onSave={(input) =>
            run(saveDiagnosticSetting(sim, input), `Successfully updated diagnostic setting '${input.name.trim()}' for ${input.subscription}.`, {
              name: "monitor",
              page: "diagnostics",
            })
          }
        />
      );
      break;
    case "defender":
      content = <DefenderView sim={sim} page={view.page} go={go} />;
      break;
    case "defender-plans":
      content = (
        <DefenderPlansView
          key={view.subscription}
          sim={sim}
          subscription={view.subscription}
          go={go}
          onSave={(input) =>
            run(enableDefender(sim, input, nowIso()), `Defender plans and email notifications for ${input.subscription} were saved.`, {
              name: "defender",
              page: "environment",
            })
          }
        />
      );
      break;
    case "entra":
      content =
        view.page === "groups" ? (
          <GroupsView sim={sim} go={go} />
        ) : (
          <PimView sim={sim} go={go} onRemove={(assignment) => setDialog({ kind: "remove-role", assignment })} />
        );
      break;
    case "group-create":
      content = (
        <GroupCreateView
          go={go}
          onCreate={(input) => run(createGroup(sim, input), `Successfully created group ${input.name.trim()}.`, { name: "entra", page: "groups" })}
        />
      );
      break;
    case "pim-assign":
      content = (
        <PimAssignView
          key={view.type}
          sim={sim}
          type={view.type}
          go={go}
          onAssign={(input) =>
            run(
              createRoleAssignment(sim, input, nowIso()),
              `${input.principal} now has an ${input.type.toLowerCase()} ${input.role} assignment on ${scopeLabel(sim, input.scope)}.`,
              { name: "entra", page: "pim" },
            )
          }
        />
      );
      break;
  }

  return (
    <LabConsoleFrame
      labId="landing-zone"
      provider="azure"
      tasks={tasks}
      console={state}
      productLabel={productLabel}
      productIcon={productIcon}
      navTitle={navTitle}
      regionLabel="Global"
      navGroups={navGroups}
      resources={() => landingZoneAzureProjectResources(sim)}
    >
      {content}
      {dialog?.kind === "create-mg" && (
        <CreateManagementGroupDialog
          sim={sim}
          onClose={() => setDialog(null)}
          onCreate={(input) => {
            const error = run(createManagementGroup(sim, input, nowIso()), `Management group '${input.id.trim()}' was created.`);
            if (!error) {
              setDialog(null);
            }
            return error;
          }}
        />
      )}
      {dialog?.kind === "move" && (
        <MoveSubscriptionDialog
          sim={sim}
          subscription={dialog.subscription}
          onClose={() => setDialog(null)}
          onMove={(parentId) => {
            const error = run(moveSubscription(sim, dialog.subscription, parentId), `Moved ${dialog.subscription} to ${mgName(sim, parentId)}.`);
            if (!error) {
              setDialog(null);
            }
            return error;
          }}
        />
      )}
      {dialog?.kind === "remove-role" && (
        <Modal
          title="Remove assignment"
          onClose={() => setDialog(null)}
          footer={
            <>
              <Button onClick={() => setDialog(null)}>Cancel</Button>
              <Button
                variant="danger"
                onClick={() => {
                  act(
                    removeRoleAssignment(sim, dialog.assignment.id),
                    `Removed the ${dialog.assignment.role} assignment for ${dialog.assignment.principal} on ${scopeLabel(sim, dialog.assignment.scope)}.`,
                  );
                  setDialog(null);
                }}
              >
                Remove
              </Button>
            </>
          }
        >
          <p className="text-[13.5px] leading-6 text-[#334a68]">
            Remove the {dialog.assignment.type.toLowerCase()} <strong>{dialog.assignment.role}</strong> assignment for{" "}
            <strong>{dialog.assignment.principal}</strong> on {scopeLabel(sim, dialog.assignment.scope)}? The principal loses this access right away.
          </p>
        </Modal>
      )}
      {dialog?.kind === "delete-policy" && (
        <Modal
          title="Delete assignment"
          onClose={() => setDialog(null)}
          footer={
            <>
              <Button onClick={() => setDialog(null)}>No</Button>
              <Button
                variant="danger"
                onClick={() => {
                  act(deletePolicyAssignment(sim, dialog.assignment.id), `Deleted policy assignment '${dialog.assignment.name}'.`);
                  setDialog(null);
                }}
              >
                Yes
              </Button>
            </>
          }
        >
          <p className="text-[13.5px] leading-6 text-[#334a68]">
            Delete the assignment <strong>{dialog.assignment.name}</strong> on {scopeLabel(sim, dialog.assignment.scope)}? Resources in scope stop being evaluated
            against it.
          </p>
        </Modal>
      )}
      {dialog?.kind === "remediate" && (
        <RemediationDialog
          sim={sim}
          assignment={dialog.assignment}
          onClose={() => setDialog(null)}
          onRemediate={() => {
            const error = run(
              createRemediationTask(sim, dialog.assignment.id, nowIso()),
              `Remediation task for '${dialog.assignment.name}' succeeded. Diagnostic settings were deployed to ${dialog.assignment.workspace}.`,
              { name: "policy", page: "remediation" },
            );
            if (!error) {
              setDialog(null);
            }
            return error;
          }}
        />
      )}
    </LabConsoleFrame>
  );
}

/* ---------------------------------------------------------------------- */
/* Shared bits                                                            */
/* ---------------------------------------------------------------------- */

const homeCrumb = (go: Go) => ({ label: "Home", onClick: () => go({ name: "home" }) });

function ErrorBox({ error }: { error: string | null }) {
  return error ? (
    <div className="mt-4">
      <Alert kind="error">{error}</Alert>
    </div>
  ) : null;
}

function HomeView({ go }: { go: Go }) {
  const cards: Array<{ title: string; body: string; view: View }> = [
    { title: "Management groups", body: "Arrange the three subscriptions into Platform, LandingZones and Sandbox.", view: { name: "mg-list" } },
    { title: "Monitor", body: "Central Log Analytics workspace and Activity Log diagnostic settings.", view: { name: "monitor", page: "workspaces" } },
    { title: "Microsoft Defender for Cloud", body: "Defender plans and security contacts per subscription.", view: { name: "defender", page: "environment" } },
    { title: "Microsoft Entra ID", body: "Groups and Privileged Identity Management.", view: { name: "entra", page: "groups" } },
    { title: "Azure Policy", body: "Guardrail assignments, compliance and remediation.", view: { name: "policy", page: "compliance" } },
  ];
  return (
    <div>
      <PageHeading title="Home" description="Open a service to build the landing zone." />
      <div className="grid gap-3 sm:grid-cols-3">
        {cards.map((card) => (
          <Card key={card.title}>
            <div className="px-5 py-4">
              <h2 className="font-semibold">{card.title}</h2>
              <p className="mt-1 text-[12.5px] leading-5 text-[#536780]">{card.body}</p>
              <Button variant="link" className="mt-2" onClick={() => go(card.view)}>
                Open {card.title}
              </Button>
            </div>
          </Card>
        ))}
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------------- */
/* Management groups                                                      */
/* ---------------------------------------------------------------------- */

interface TreeRow {
  key: string;
  name: string;
  id: string;
  kind: "Management group" | "Subscription";
  depth: number;
  parent: string;
}

function hierarchyRows(sim: LandingZoneState): TreeRow[] {
  const rows: TreeRow[] = [];
  const walk = (groupId: string, depth: number) => {
    const group = sim.managementGroups.find((item) => item.id === groupId);
    if (!group) {
      return;
    }
    rows.push({
      key: group.id,
      name: group.displayName,
      id: group.id,
      kind: "Management group",
      depth,
      parent: group.parentId ? mgName(sim, group.parentId) : "",
    });
    sim.managementGroups.filter((item) => item.parentId === groupId).forEach((child) => walk(child.id, depth + 1));
    sim.subscriptions
      .filter((sub) => sub.parentId === groupId)
      .forEach((sub) => rows.push({ key: sub.name, name: sub.name, id: sub.id, kind: "Subscription", depth: depth + 1, parent: group.displayName }));
  };
  walk(TENANT_ID, 0);
  return rows;
}

function ManagementGroupsView({
  sim,
  go,
  onCreate,
  onMove,
}: {
  sim: LandingZoneState;
  go: Go;
  onCreate: () => void;
  onMove: (subscription: string) => void;
}) {
  return (
    <div>
      <Breadcrumbs items={[homeCrumb(go), { label: "Management groups" }]} />
      <PageHeading
        title="Management groups"
        description="Organize subscriptions into a hierarchy. Policies and role assignments set on a management group are inherited by everything below it."
      />
      <CommandBar>
        <Command label="Create management group" icon={<PlusIcon />} onClick={onCreate} />
        <Command label="Refresh" icon={<RefreshIcon />} />
        <Command label="Start using management groups" />
      </CommandBar>
      <DataTable
        variant="azure"
        label="Management group hierarchy"
        filterPlaceholder="Search by name or ID"
        rows={hierarchyRows(sim)}
        rowKey={(row) => row.key}
        columns={[
          {
            header: "Name",
            text: (row) => row.name,
            cell: (row) => (
              <span style={{ paddingLeft: row.depth * 20 }} className="inline-flex items-center gap-2 font-medium text-[#142d4e]">
                <span aria-hidden="true" className="text-[#8b98aa]">
                  {row.kind === "Subscription" ? "▫" : "▸"}
                </span>
                {row.name}
              </span>
            ),
          },
          { header: "Type", cell: (row) => row.kind, text: (row) => row.kind },
          { header: "ID", cell: (row) => <span className="font-mono text-[12px]">{row.id}</span>, text: (row) => row.id },
          { header: "Parent", cell: (row) => row.parent || "--" },
          {
            header: "Actions",
            cell: (row) =>
              row.kind === "Subscription" ? (
                <Button variant="link" aria-label={`Move ${row.name}`} onClick={() => onMove(row.name)}>
                  Move
                </Button>
              ) : null,
          },
        ]}
      />
    </div>
  );
}

function CreateManagementGroupDialog({
  sim,
  onClose,
  onCreate,
}: {
  sim: LandingZoneState;
  onClose: () => void;
  onCreate: (input: { id: string; displayName: string; parentId: string }) => string | null;
}) {
  const [id, setId] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [parentId, setParentId] = useState(TENANT_ID);
  const [error, setError] = useState<string | null>(null);
  return (
    <Modal
      side
      title="Create management group"
      onClose={onClose}
      footer={
        <>
          <Button variant="primary" onClick={() => setError(onCreate({ id, displayName, parentId }))}>
            Submit
          </Button>
          <Button onClick={onClose}>Cancel</Button>
        </>
      }
    >
      <div className="space-y-4">
        <Field id="mg-id" label="Management group ID" description="Can't be updated after creation. Used in scopes, like /providers/Microsoft.Management/managementGroups/mg-platform.">
          <TextInput id="mg-id" value={id} onChange={(event) => setId(event.target.value)} />
        </Field>
        <Field id="mg-display" label="Management group display name" description="Leave blank to use the ID.">
          <TextInput id="mg-display" value={displayName} onChange={(event) => setDisplayName(event.target.value)} />
        </Field>
        <Field id="mg-parent" label="Parent management group">
          <Select
            id="mg-parent"
            value={parentId}
            onChange={setParentId}
            options={sim.managementGroups.map((group) => ({ value: group.id, label: group.displayName }))}
          />
        </Field>
        <ErrorBox error={error} />
      </div>
    </Modal>
  );
}

function MoveSubscriptionDialog({
  sim,
  subscription,
  onClose,
  onMove,
}: {
  sim: LandingZoneState;
  subscription: string;
  onClose: () => void;
  onMove: (parentId: string) => string | null;
}) {
  const sub = findSubscription(sim, subscription);
  const [parentId, setParentId] = useState("");
  const [error, setError] = useState<string | null>(null);
  return (
    <Modal
      side
      title="Move"
      onClose={onClose}
      footer={
        <>
          <Button variant="primary" onClick={() => setError(onMove(parentId))}>
            Save
          </Button>
          <Button onClick={onClose}>Cancel</Button>
        </>
      }
    >
      <div className="space-y-4 text-[13.5px]">
        <p>
          Subscription <strong>{subscription}</strong> is in <strong>{sub ? mgName(sim, sub.parentId) : "--"}</strong>. It will inherit the policies and role
          assignments of its new parent.
        </p>
        <Field id="move-parent" label="New parent management group">
          <Select
            id="move-parent"
            value={parentId}
            onChange={setParentId}
            options={[{ value: "", label: "Select a management group" }, ...sim.managementGroups.map((group) => ({ value: group.id, label: group.displayName }))]}
          />
        </Field>
        <ErrorBox error={error} />
      </div>
    </Modal>
  );
}

/* ---------------------------------------------------------------------- */
/* Monitor                                                                */
/* ---------------------------------------------------------------------- */

function WorkspacesView({ sim, go }: { sim: LandingZoneState; go: Go }) {
  return (
    <div>
      <Breadcrumbs items={[homeCrumb(go), { label: "Monitor" }, { label: "Log Analytics workspaces" }]} />
      <PageHeading title="Log Analytics workspaces" description="Store and query logs from every subscription in one place." />
      <CommandBar>
        <Command label="+ Create" onClick={() => go({ name: "workspace-create" })} />
        <Command label="Manage view" />
        <Command label="Refresh" icon={<RefreshIcon />} />
      </CommandBar>
      <DataTable
        variant="azure"
        label="Log Analytics workspaces"
        filterPlaceholder="Filter for any field..."
        rows={sim.workspaces}
        rowKey={(row) => row.name}
        emptyTitle="No Log Analytics workspaces to display"
        emptyBody="Create a workspace in platform-prod to collect the Activity Log of every subscription."
        columns={[
          { header: "Name", text: (row) => row.name, cell: (row) => <RowLink onClick={() => go({ name: "workspace", workspace: row.name })}>{row.name}</RowLink> },
          { header: "Resource group", cell: (row) => row.resourceGroup },
          { header: "Location", cell: (row) => locationLabel(row.location) },
          { header: "Subscription", cell: (row) => row.subscription, text: (row) => row.subscription },
        ]}
      />
    </div>
  );
}

function WorkspaceCreateView({
  sim,
  go,
  onCreate,
}: {
  sim: LandingZoneState;
  go: Go;
  onCreate: (input: ReturnType<typeof defaultWorkspaceInput>) => string | null;
}) {
  const [input, setInput] = useState(defaultWorkspaceInput);
  const [tab, setTab] = useState<"basics" | "review">("basics");
  const [error, setError] = useState<string | null>(null);
  const problem = validateCreateWorkspace(sim, input);
  const set = (patch: Partial<typeof input>) => setInput((current) => ({ ...current, ...patch }));
  return (
    <AzureCreateWizard
      title="Create Log Analytics workspace"
      breadcrumbs={[homeCrumb(go), { label: "Log Analytics workspaces", onClick: () => go({ name: "monitor", page: "workspaces" }) }, { label: "Create" }]}
      tabs={[
        { id: "basics", label: "Basics", enabled: true },
        { id: "tags", label: "Tags", enabled: false },
        { id: "review", label: "Review + Create", enabled: true },
      ]}
      tab={tab}
      onTab={setTab}
      valid={!problem}
      onCreate={() => setError(onCreate(input))}
      onCancel={() => go({ name: "monitor", page: "workspaces" })}
    >
      {tab === "basics" ? (
        <>
          <FormSection title="Project details">
            <Field id="ws-sub" label="Subscription">
              <Select id="ws-sub" value={input.subscription} onChange={(value) => set({ subscription: value })} options={SUBSCRIPTION_NAMES.map((name) => ({ value: name, label: name }))} />
            </Field>
            <Field id="ws-rg" label="Resource group">
              <TextInput id="ws-rg" value={input.resourceGroup} onChange={(event) => set({ resourceGroup: event.target.value })} />
            </Field>
          </FormSection>
          <FormSection title="Instance details">
            <Field id="ws-name" label="Name">
              <TextInput id="ws-name" value={input.name} onChange={(event) => set({ name: event.target.value })} />
            </Field>
            <Field id="ws-region" label="Region">
              <Select id="ws-region" value={input.location} onChange={(value) => set({ location: value })} options={LOCATIONS.map((item) => ({ value: item.value, label: item.label }))} />
            </Field>
            <p className="text-[12.5px] text-[#536780]">Pricing tier: Pay-as-you-go (Per GB 2018). Data retention: 30 days.</p>
          </FormSection>
        </>
      ) : (
        <>
          {problem && <Alert kind="error">{problem}</Alert>}
          <DetailsCard
            title="Basics"
            items={[
              { label: "Subscription", value: input.subscription },
              { label: "Resource group", value: input.resourceGroup },
              { label: "Name", value: input.name || "--" },
              { label: "Region", value: locationLabel(input.location) },
              { label: "Pricing tier", value: "Pay-as-you-go (Per GB 2018)" },
            ]}
          />
          {error && <Alert kind="error">{error}</Alert>}
        </>
      )}
    </AzureCreateWizard>
  );
}

function WorkspaceView({ sim, name, go }: { sim: LandingZoneState; name: string; go: Go }) {
  const ws = findWorkspace(sim, name);
  if (!ws) {
    return <Alert kind="error">Workspace {name} was not found.</Alert>;
  }
  const sources = SUBSCRIPTION_NAMES.filter((sub) => categoriesTo(sim, sub, ws.name).length > 0);
  return (
    <div>
      <ResourceHeader
        title={ws.name}
        subtitle="Log Analytics workspace"
        crumbs={[homeCrumb(go), { label: "Log Analytics workspaces", onClick: () => go({ name: "monitor", page: "workspaces" }) }, { label: ws.name }]}
      />
      <CommandBar>
        <Command label="Diagnostic settings" onClick={() => go({ name: "monitor", page: "diagnostics" })} />
        <Command label="Delete" icon={<TrashIcon />} />
      </CommandBar>
      <DetailsCard
        title="Essentials"
        items={[
          { label: "Resource group", value: ws.resourceGroup },
          { label: "Location", value: locationLabel(ws.location) },
          { label: "Subscription", value: ws.subscription },
          { label: "Workspace ID", value: <span className="font-mono text-[12px]">{ws.workspaceId}</span> },
          { label: "Pricing tier", value: "Pay-as-you-go" },
          { label: "Data retention", value: `${ws.retentionDays} days` },
        ]}
      />
      <Card title="Connected Activity Logs">
        <p className="border-t border-[#eef2f7] px-5 py-4 text-[13px] text-[#334a68]">
          {sources.length > 0 ? `Receiving the Activity Log from ${sources.join(", ")}.` : "No subscription sends its Activity Log here yet. Add diagnostic settings in Monitor."}
        </p>
      </Card>
    </div>
  );
}

function DiagnosticSettingsView({ sim, go }: { sim: LandingZoneState; go: Go }) {
  return (
    <div>
      <Breadcrumbs items={[homeCrumb(go), { label: "Monitor" }, { label: "Diagnostic settings" }]} />
      <PageHeading
        title="Monitor | Diagnostic settings"
        description="Subscription diagnostic settings export the Activity Log (administrative, security, policy and other events) to a destination."
      />
      <DataTable
        variant="azure"
        label="Subscription diagnostic settings"
        rows={SUBSCRIPTION_NAMES.map((name) => ({ name, settings: sim.diagnosticSettings.filter((item) => item.subscription === name) }))}
        rowKey={(row) => row.name}
        columns={[
          { header: "Subscription", cell: (row) => <span className="font-medium">{row.name}</span> },
          {
            header: "Diagnostic settings",
            cell: (row) =>
              row.settings.length === 0 ? (
                <StatusIndicator tone="stopped">Disabled</StatusIndicator>
              ) : (
                <span className="flex flex-wrap gap-2">
                  {row.settings.map((setting) => (
                    <Button
                      key={setting.name}
                      variant="link"
                      aria-label={`Edit setting ${setting.name} for ${row.name}`}
                      onClick={() => go({ name: "diag-edit", subscription: row.name, setting: setting.name })}
                    >
                      {setting.name}
                    </Button>
                  ))}
                </span>
              ),
          },
          {
            header: `Categories sent to ${LAB_WORKSPACE}`,
            cell: (row) => {
              const sent = categoriesTo(sim, row.name, LAB_WORKSPACE);
              return sent.length > 0 ? sent.join(", ") : "--";
            },
          },
          {
            header: "Actions",
            cell: (row) => (
              <Button variant="link" aria-label={`Add diagnostic setting for ${row.name}`} onClick={() => go({ name: "diag-edit", subscription: row.name })}>
                + Add diagnostic setting
              </Button>
            ),
          },
        ]}
      />
    </div>
  );
}

function DiagnosticSettingView({
  sim,
  subscription,
  settingName,
  go,
  onSave,
}: {
  sim: LandingZoneState;
  subscription: string;
  settingName?: string;
  go: Go;
  onSave: (input: { subscription: string; name: string; categories: LogCategory[]; sendToWorkspace: boolean; workspace: string }) => string | null;
}) {
  const existing: DiagnosticSetting | undefined = sim.diagnosticSettings.find((item) => item.subscription === subscription && item.name === settingName);
  const [name, setName] = useState(existing?.name ?? "");
  const [categories, setCategories] = useState<LogCategory[]>(existing?.categories ?? []);
  const [sendToWorkspace, setSendToWorkspace] = useState(Boolean(existing));
  const [workspace, setWorkspace] = useState(existing?.workspace ?? sim.workspaces[0]?.name ?? "");
  const [error, setError] = useState<string | null>(null);
  const toggle = (category: LogCategory, on: boolean) =>
    setCategories((current) => (on ? [...current, category] : current.filter((item) => item !== category)));
  return (
    <form
      onSubmit={(event: FormEvent) => {
        event.preventDefault();
        setError(onSave({ subscription, name, categories, sendToWorkspace, workspace }));
      }}
      noValidate
    >
      <Breadcrumbs items={[homeCrumb(go), { label: "Diagnostic settings", onClick: () => go({ name: "monitor", page: "diagnostics" }) }, { label: "Diagnostic setting" }]} />
      <PageHeading title="Diagnostic setting" description={`Subscription: ${subscription}`} />
      <CommandBar>
        <Button type="submit" variant="ghost">
          Save
        </Button>
        <Command label="Discard" onClick={() => go({ name: "monitor", page: "diagnostics" })} />
      </CommandBar>
      <Field id="diag-name" label="Diagnostic setting name">
        <TextInput id="diag-name" value={name} readOnly={Boolean(existing)} onChange={(event) => setName(event.target.value)} />
      </Field>
      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <Card title="Logs">
          <fieldset className="space-y-2 border-t border-[#eef2f7] px-5 py-4">
            <legend className="sr-only">Categories</legend>
            <p className="text-[13px] font-semibold">Categories</p>
            {LOG_CATEGORIES.map((category) => (
              <Checkbox key={category} label={category} checked={categories.includes(category)} onChange={(on) => toggle(category, on)} />
            ))}
          </fieldset>
        </Card>
        <Card title="Destination details">
          <div className="space-y-3 border-t border-[#eef2f7] px-5 py-4">
            <Checkbox label="Send to Log Analytics workspace" checked={sendToWorkspace} onChange={setSendToWorkspace} />
            {sendToWorkspace && (
              <div className="ml-6 space-y-3">
                <Field id="diag-ws" label="Log Analytics workspace">
                  <Select
                    id="diag-ws"
                    value={workspace}
                    onChange={setWorkspace}
                    options={
                      sim.workspaces.length > 0
                        ? sim.workspaces.map((ws) => ({ value: ws.name, label: `${ws.name} (${ws.subscription})` }))
                        : [{ value: "", label: "No workspaces found" }]
                    }
                  />
                </Field>
              </div>
            )}
            <Checkbox label="Archive to a storage account" checked={false} onChange={() => undefined} disabled />
            <Checkbox label="Stream to an event hub" checked={false} onChange={() => undefined} disabled />
            <Checkbox label="Send to partner solution" checked={false} onChange={() => undefined} disabled />
          </div>
        </Card>
      </div>
      <p className="mt-3 text-[12.5px] text-[#536780]">This lab needs {REQUIRED_CATEGORIES.join(", ")} from every subscription.</p>
      <ErrorBox error={error} />
    </form>
  );
}

/* ---------------------------------------------------------------------- */
/* Defender for Cloud                                                     */
/* ---------------------------------------------------------------------- */

function coverage(sim: LandingZoneState, sub: string) {
  const settings = sim.defender[sub as keyof typeof sim.defender];
  const count = planCount(settings);
  if (count === 0) {
    return <StatusIndicator tone="stopped">Off (foundational CSPM only)</StatusIndicator>;
  }
  return (
    <StatusIndicator tone={count === DEFENDER_PLANS.length ? "ok" : "pending"}>
      {count === DEFENDER_PLANS.length ? "Full" : "Partial"} ({count}/{DEFENDER_PLANS.length} plans)
    </StatusIndicator>
  );
}

function DefenderView({ sim, page, go }: { sim: LandingZoneState; page: DefenderPage; go: Go }) {
  const firstUnprotected = SUBSCRIPTION_NAMES.find((sub) => planCount(sim.defender[sub]) === 0) ?? "platform-prod";
  const enable = <Command label="Enable Defender for Cloud" icon={<ShieldGlyph width={14} height={14} />} onClick={() => go({ name: "defender-plans", subscription: firstUnprotected })} />;
  const rows = SUBSCRIPTION_NAMES.map((name) => ({ name, settings: sim.defender[name] }));
  const protectedCount = rows.filter((row) => planCount(row.settings) > 0).length;
  return (
    <div>
      <Breadcrumbs items={[homeCrumb(go), { label: "Microsoft Defender for Cloud" }]} />
      <PageHeading title={`Microsoft Defender for Cloud | ${page === "overview" ? "Overview" : "Environment settings"}`} />
      <CommandBar>
        {enable}
        <Command label="+ Add environment" />
        <Command label="Refresh" icon={<RefreshIcon />} />
      </CommandBar>
      {page === "overview" ? (
        <>
          <div className="mb-4 grid gap-3 sm:grid-cols-3">
            <DetailsCard title="Subscriptions" items={[{ label: "Protected by paid plans", value: `${protectedCount} of ${rows.length}` }]} columns={2} />
            <DetailsCard
              title="Workload protections"
              items={[{ label: "Plans on", value: String(rows.reduce((sum, row) => sum + planCount(row.settings), 0)) }]}
              columns={2}
            />
            <DetailsCard title="Secure score (simulated)" items={[{ label: "Score", value: `${40 + protectedCount * 15}%` }]} columns={2} />
          </div>
          <Alert kind="info">Defender plans are set per subscription in Environment settings. Each subscription also needs a security contact for alert emails.</Alert>
        </>
      ) : (
        <DataTable
          variant="azure"
          label="Environment settings"
          filterPlaceholder="Search by name"
          rows={rows}
          rowKey={(row) => row.name}
          columns={[
            {
              header: "Name",
              text: (row) => row.name,
              cell: (row) => <RowLink onClick={() => go({ name: "defender-plans", subscription: row.name })}>{row.name}</RowLink>,
            },
            { header: "Management group", cell: (row) => mgName(sim, findSubscription(sim, row.name)?.parentId ?? "") },
            { header: "Defender coverage", cell: (row) => coverage(sim, row.name) },
            { header: "Security contact", cell: (row) => row.settings.email || "--" },
          ]}
        />
      )}
    </div>
  );
}

function DefenderPlansView({
  sim,
  subscription: initial,
  go,
  onSave,
}: {
  sim: LandingZoneState;
  subscription: string;
  go: Go;
  onSave: (input: { subscription: string; plans: Record<DefenderPlan, boolean>; email: string; notifyHigh: boolean }) => string | null;
}) {
  const [subscription, setSubscription] = useState(initial);
  const current = sim.defender[subscription as keyof typeof sim.defender];
  const [plans, setPlans] = useState<Record<DefenderPlan, boolean>>({ ...current.plans });
  const [email, setEmail] = useState(current.email);
  const [notifyHigh, setNotifyHigh] = useState(current.notifyHigh);
  const [error, setError] = useState<string | null>(null);

  function switchTo(next: string) {
    const settings = sim.defender[next as keyof typeof sim.defender];
    setSubscription(next);
    setPlans({ ...settings.plans });
    setEmail(settings.email);
    setNotifyHigh(settings.notifyHigh);
    setError(null);
  }

  return (
    <div>
      <Breadcrumbs
        items={[
          homeCrumb(go),
          { label: "Microsoft Defender for Cloud", onClick: () => go({ name: "defender", page: "overview" }) },
          { label: "Environment settings", onClick: () => go({ name: "defender", page: "environment" }) },
          { label: subscription },
        ]}
      />
      <PageHeading title="Settings | Defender plans" description={`Subscription: ${subscription}`} />
      <CommandBar>
        <Command label="Save" onClick={() => setError(onSave({ subscription, plans, email, notifyHigh }))} />
        <Command
          label="Enable all plans"
          onClick={() => setPlans({ cspm: true, servers: true, storage: true, keyVault: true, arm: true })}
        />
      </CommandBar>
      <div className="mb-4 max-w-sm">
        <Field id="def-sub" label="Subscription">
          <Select id="def-sub" value={subscription} onChange={switchTo} options={SUBSCRIPTION_NAMES.map((name) => ({ value: name, label: name }))} />
        </Field>
      </div>
      <Card title="Defender plans" description="Foundational CSPM is free. Paid plans add threat protection for each workload type.">
        <div className="divide-y divide-[#eef2f7] border-t border-[#eef2f7]">
          {DEFENDER_PLANS.map((plan) => (
            <div key={plan.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3">
              <div>
                <p className="text-[13.5px] font-semibold">{plan.label}</p>
                <p className="text-[12.5px] text-[#536780]">{plan.pricing}</p>
              </div>
              <Toggle label={plan.label} onLabel="On" offLabel="Off" checked={plans[plan.id]} onChange={(on) => setPlans((value) => ({ ...value, [plan.id]: on }))} />
            </div>
          ))}
        </div>
      </Card>
      <FormSection title="Email notifications" description="Who gets notified when Defender for Cloud raises a security alert.">
        <Field id="def-email" label="Additional email addresses">
          <TextInput id="def-email" type="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="secops@contoso.com" />
        </Field>
        <Checkbox label="Notify about alerts with the following severity (or higher): High" checked={notifyHigh} onChange={setNotifyHigh} />
      </FormSection>
      <ErrorBox error={error} />
    </div>
  );
}

/* ---------------------------------------------------------------------- */
/* Entra ID and PIM                                                       */
/* ---------------------------------------------------------------------- */

function GroupsView({ sim, go }: { sim: LandingZoneState; go: Go }) {
  return (
    <div>
      <Breadcrumbs items={[homeCrumb(go), { label: "Microsoft Entra ID" }, { label: "Groups" }]} />
      <PageHeading title="Groups | All groups" description={`Contoso (${"contoso.onmicrosoft.com"})`} />
      <CommandBar>
        <Command label="New group" icon={<PlusIcon />} onClick={() => go({ name: "group-create" })} />
        <Command label="Download groups" />
        <Command label="Refresh" icon={<RefreshIcon />} />
      </CommandBar>
      <DataTable
        variant="azure"
        label="Groups"
        filterPlaceholder="Search mode Contains"
        rows={sim.groups}
        rowKey={(row) => row.name}
        columns={[
          { header: "Name", text: (row) => row.name, cell: (row) => <span className="font-medium text-[#2453d4]">{row.name}</span> },
          { header: "Object Id", cell: (row) => <span className="font-mono text-[12px]">{row.objectId}</span> },
          { header: "Group type", cell: (row) => row.type },
          { header: "Membership type", cell: () => "Assigned" },
          { header: "Source", cell: () => "Cloud" },
        ]}
      />
    </div>
  );
}

function GroupCreateView({
  go,
  onCreate,
}: {
  go: Go;
  onCreate: (input: { type: GroupType; name: string; description: string; roleAssignable: boolean }) => string | null;
}) {
  const [type, setType] = useState<GroupType>("Security");
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [roleAssignable, setRoleAssignable] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        setError(onCreate({ type, name, description, roleAssignable }));
      }}
    >
      <Breadcrumbs items={[homeCrumb(go), { label: "Groups", onClick: () => go({ name: "entra", page: "groups" }) }, { label: "New Group" }]} />
      <PageHeading title="New Group" />
      <div className="max-w-xl space-y-4">
        <Field id="grp-type" label="Group type" description="Security groups control access to resources. Microsoft 365 groups add a shared mailbox and Teams.">
          <Select id="grp-type" value={type} onChange={(value) => setType(value as GroupType)} options={[{ value: "Security", label: "Security" }, { value: "Microsoft 365", label: "Microsoft 365" }]} />
        </Field>
        <Field id="grp-name" label="Group name">
          <TextInput id="grp-name" value={name} onChange={(event) => setName(event.target.value)} />
        </Field>
        <Field id="grp-desc" label="Group description">
          <TextInput id="grp-desc" value={description} onChange={(event) => setDescription(event.target.value)} />
        </Field>
        <Toggle label="Microsoft Entra roles can be assigned to the group" onLabel="Yes" offLabel="No" checked={roleAssignable} onChange={setRoleAssignable} />
        <Field id="grp-membership" label="Membership type">
          <Select id="grp-membership" value="Assigned" onChange={() => undefined} disabled options={[{ value: "Assigned", label: "Assigned" }]} />
        </Field>
        <p className="text-[12.5px] text-[#536780]">Owners: No owners selected. Members: No members selected (members aren&apos;t part of this lab).</p>
      </div>
      <ErrorBox error={error} />
      <div className="mt-5 flex gap-2">
        <Button type="submit" variant="primary">
          Create
        </Button>
        <Button onClick={() => go({ name: "entra", page: "groups" })}>Cancel</Button>
      </div>
    </form>
  );
}

function activationText(assignment: RoleAssignment) {
  if (!assignment.activation) {
    return "--";
  }
  const parts = [`Max ${assignment.activation.maxHours} h`];
  if (assignment.activation.requireApproval) {
    parts.push(`Approval (${assignment.activation.approver})`);
  }
  if (assignment.activation.requireMfa) {
    parts.push("MFA");
  }
  return parts.join(" · ");
}

function PimView({ sim, go, onRemove }: { sim: LandingZoneState; go: Go; onRemove: (assignment: RoleAssignment) => void }) {
  const [tab, setTab] = useState<"eligible" | "active" | "expired">("eligible");
  const rows = sim.roleAssignments.filter((item) => item.type === (tab === "eligible" ? "Eligible" : "Active"));
  return (
    <div>
      <Breadcrumbs items={[homeCrumb(go), { label: "Privileged Identity Management" }, { label: "Azure resources" }]} />
      <PageHeading
        title="Privileged Identity Management | Azure resources"
        description="Eligible assignments must be activated (just in time) before the role works. Active assignments work right away."
      />
      <CommandBar>
        <Command label="Create eligible assignment" icon={<PlusIcon />} onClick={() => go({ name: "pim-assign", type: "Eligible" })} />
        <Command label="Add active assignment" icon={<PlusIcon />} onClick={() => go({ name: "pim-assign", type: "Active" })} />
        <Command label="Settings" />
        <Command label="Refresh" icon={<RefreshIcon />} />
      </CommandBar>
      <Tabs
        label="Assignments"
        active={tab}
        onChange={setTab}
        tabs={[
          { id: "eligible", label: "Eligible assignments" },
          { id: "active", label: "Active assignments" },
          { id: "expired", label: "Expired assignments", disabled: true },
        ]}
      />
      <DataTable
        variant="azure"
        label={tab === "eligible" ? "Eligible assignments" : "Active assignments"}
        filterPlaceholder="Search by member name or principal name"
        rows={rows}
        rowKey={(row) => row.id}
        emptyTitle="No assignments"
        columns={[
          { header: "Name", text: (row) => row.principal, cell: (row) => <span className="font-medium">{row.principal}</span> },
          { header: "Principal type", cell: (row) => row.principalType },
          { header: "Role", text: (row) => row.role, cell: (row) => row.role },
          { header: "Resource", cell: (row) => scopeLabel(sim, row.scope) },
          { header: "Resource type", cell: (row) => (row.scope.startsWith("mg:") ? "Management group" : "Subscription") },
          { header: "End time", cell: (row) => (row.permanent ? "Permanent" : row.duration) },
          ...(tab === "eligible" ? [{ header: "On activation", cell: (row: RoleAssignment) => activationText(row) }] : []),
          {
            header: "Action",
            cell: (row) => (
              <Button variant="link" aria-label={`Remove ${row.principal} ${row.role} on ${scopeLabel(sim, row.scope)}`} onClick={() => onRemove(row)}>
                Remove
              </Button>
            ),
          },
        ]}
      />
    </div>
  );
}

function PimAssignView({
  sim,
  type,
  go,
  onAssign,
}: {
  sim: LandingZoneState;
  type: "Eligible" | "Active";
  go: Go;
  onAssign: (input: RoleAssignmentInput) => string | null;
}) {
  const [input, setInput] = useState<RoleAssignmentInput>(() => defaultRoleAssignmentInput(type));
  const [error, setError] = useState<string | null>(null);
  const set = (patch: Partial<RoleAssignmentInput>) => setInput((current) => ({ ...current, ...patch }));
  const eligible = input.type === "Eligible";
  const members = principalOptions(sim);
  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        setError(onAssign(input));
      }}
    >
      <Breadcrumbs items={[homeCrumb(go), { label: "Privileged Identity Management", onClick: () => go({ name: "entra", page: "pim" }) }, { label: "Add assignments" }]} />
      <PageHeading title="Add assignments" description="Privileged Identity Management | Azure resources" />
      <FormSection title="Membership">
        <Field id="pim-scope" label="Resource">
          <Select id="pim-scope" value={input.scope} onChange={(value) => set({ scope: value })} options={[{ value: "", label: "Select a resource" }, ...allScopes(sim)]} />
        </Field>
        <Field id="pim-role" label="Select role">
          <Select id="pim-role" value={input.role} onChange={(value) => set({ role: value as AzureRole })} options={AZURE_ROLES.map((role) => ({ value: role, label: role }))} />
        </Field>
        <Field id="pim-member" label="Select member(s)">
          <Select id="pim-member" value={input.principal} onChange={(value) => set({ principal: value })} options={[{ value: "", label: "No member selected" }, ...members.map((name) => ({ value: name, label: name }))]} />
        </Field>
      </FormSection>
      <FormSection title="Setting">
        <RadioCards
          legend="Assignment type"
          name="pim-type"
          value={input.type}
          onChange={(value) => set({ type: value })}
          options={[
            { value: "Eligible", label: "Eligible", description: "The member must activate the role, just in time, before using it." },
            { value: "Active", label: "Active", description: "The role works right away, without activation." },
          ]}
        />
        <Checkbox label={eligible ? "Permanently eligible" : "Permanently assigned"} checked={input.permanent} onChange={(on) => set({ permanent: on })} />
        {!input.permanent && (
          <Field id="pim-duration" label="Assignment ends after">
            <Select id="pim-duration" value={input.duration} onChange={(value) => set({ duration: value })} options={DURATIONS.map((item) => ({ value: item, label: item }))} />
          </Field>
        )}
      </FormSection>
      {eligible && (
        <FormSection
          title="Activation"
          description="In the portal these rules live in PIM Settings for the role. This lab sets them together with the eligible assignment."
        >
          <Field id="pim-hours" label="Activation maximum duration (hours)">
            <TextInput id="pim-hours" inputMode="decimal" value={input.maxHours} onChange={(event) => set({ maxHours: event.target.value })} />
          </Field>
          <Checkbox label="On activation, require Azure MFA" checked={input.requireMfa} onChange={(on) => set({ requireMfa: on })} />
          <Checkbox label="Require approval to activate" checked={input.requireApproval} onChange={(on) => set({ requireApproval: on })} />
          {input.requireApproval && (
            <Field id="pim-approver" label="Select approver(s)" description={`Pick someone outside the eligible group, like ${SECURITY_LEADS}.`}>
              <Select id="pim-approver" value={input.approver} onChange={(value) => set({ approver: value })} options={[{ value: "", label: "No approver selected" }, ...members.map((name) => ({ value: name, label: name }))]} />
            </Field>
          )}
        </FormSection>
      )}
      <ErrorBox error={error} />
      <div className="mt-5 flex gap-2">
        <Button type="submit" variant="primary">
          Assign
        </Button>
        <Button onClick={() => go({ name: "entra", page: "pim" })}>Cancel</Button>
      </div>
      <p className="mt-3 text-[12.5px] text-[#536780]">Tip: give {AUDITORS} Reader only. Auditors read evidence; they don&apos;t change resources.</p>
    </form>
  );
}

/* ---------------------------------------------------------------------- */
/* Azure Policy                                                           */
/* ---------------------------------------------------------------------- */

function PolicyView({
  sim,
  page,
  go,
  onScan,
  onTest,
  onSecureTransfer,
  onDissociate,
  onRemediate,
  onDelete,
}: {
  sim: LandingZoneState;
  page: PolicyPage;
  go: Go;
  onScan: () => void;
  onTest: () => void;
  onSecureTransfer: (name: string) => void;
  onDissociate: (name: string) => void;
  onRemediate: (assignment: PolicyAssignment) => void;
  onDelete: (assignment: PolicyAssignment) => void;
}) {
  const titles: Record<PolicyPage, string> = { compliance: "Compliance", remediation: "Remediation", definitions: "Definitions", assignments: "Assignments" };
  return (
    <div>
      <Breadcrumbs items={[homeCrumb(go), { label: "Policy" }, { label: titles[page] }]} />
      <PageHeading title={`Policy | ${titles[page]}`} />
      {page === "compliance" && (
        <ComplianceView sim={sim} go={go} onScan={onScan} onTest={onTest} onSecureTransfer={onSecureTransfer} onDissociate={onDissociate} onRemediate={onRemediate} />
      )}
      {page === "remediation" && <RemediationView sim={sim} onRemediate={onRemediate} />}
      {page === "definitions" && <DefinitionsView go={go} />}
      {page === "assignments" && <AssignmentsView sim={sim} go={go} onDelete={onDelete} />}
    </div>
  );
}

function ComplianceView({
  sim,
  go,
  onScan,
  onTest,
  onSecureTransfer,
  onDissociate,
  onRemediate,
}: {
  sim: LandingZoneState;
  go: Go;
  onScan: () => void;
  onTest: () => void;
  onSecureTransfer: (name: string) => void;
  onDissociate: (name: string) => void;
  onRemediate: (assignment: PolicyAssignment) => void;
}) {
  const scan = latestScan(sim);
  const summary = scan ? scanSummary(scan) : null;
  const test = latestDeploymentTest(sim);
  const findings = scan
    ? scan.results.flatMap((result) => {
        const assignment = sim.policyAssignments.find((item) => item.id === result.assignmentId);
        return assignment
          ? result.noncompliant.map((name) => ({ key: `${assignment.id}-${name}`, name, assignment, resource: sim.resources.find((item) => item.name === name)! }))
          : [];
      })
    : [];

  function fix(row: (typeof findings)[number]) {
    if (isCompliant(row.assignment, row.resource) !== false) {
      return <StatusPill tone="on">Fixed, scan again to update</StatusPill>;
    }
    if (row.assignment.definition === "storage-secure-transfer") {
      return (
        <Button variant="link" aria-label={`Enable secure transfer on ${row.name}`} onClick={() => onSecureTransfer(row.name)}>
          Enable secure transfer
        </Button>
      );
    }
    if (row.assignment.definition === "nic-no-public-ip") {
      return (
        <Button variant="link" aria-label={`Dissociate public IP from ${row.name}`} onClick={() => onDissociate(row.name)}>
          Dissociate public IP
        </Button>
      );
    }
    if (row.assignment.definition === "deploy-kv-diagnostics") {
      return (
        <Button variant="link" aria-label={`Create remediation task for ${row.name}`} onClick={() => onRemediate(row.assignment)}>
          Create remediation task
        </Button>
      );
    }
    return "--";
  }

  return (
    <>
      <CommandBar>
        <Command label="Assign policy" icon={<PlusIcon />} onClick={() => go({ name: "policy-assign" })} />
        <Command label="Assign initiative" />
        <Command label="Run compliance scan" icon={<RefreshIcon />} onClick={onScan} />
        <Command label="Deployment test (simulated)" icon={<PlayIcon />} onClick={onTest} />
      </CommandBar>
      <p className="mb-4 text-[12.5px] text-[#536780]">
        Run compliance scan starts an on-demand evaluation (simulated here; in Azure it is <span className="font-mono">az policy state trigger-scan</span>).
        Deployment test (simulated) tries three deployments against your Deny assignments.
      </p>
      {!scan || !summary ? (
        <Card title="No compliance data yet">
          <p className="border-t border-[#eef2f7] px-5 py-4 text-[13px] text-[#334a68]">Assign policies, then choose Run compliance scan.</p>
        </Card>
      ) : (
        <>
          <DetailsCard
            title="Overall resource compliance"
            columns={4}
            items={[
              { label: "Resource compliance", value: `${summary.percent}%` },
              { label: "Compliant resources", value: `${summary.compliant} of ${summary.total}` },
              { label: "Non-compliant resources", value: String(summary.noncompliant) },
              { label: "Last evaluated", value: timeLabel(scan.at) },
            ]}
          />
          <h2 className="mb-2 mt-4 text-[15px] font-semibold">Policy assignments</h2>
          <DataTable
            variant="azure"
            label="Policy compliance"
            rows={sim.policyAssignments}
            rowKey={(row) => row.id}
            columns={[
              { header: "Name", cell: (row) => <span className="font-medium">{row.name}</span> },
              { header: "Scope", cell: (row) => scopeLabel(sim, row.scope) },
              {
                header: "Compliance state",
                cell: (row) => {
                  const result = scan.results.find((item) => item.assignmentId === row.id);
                  if (!result) {
                    return <StatusIndicator tone="neutral">Not started</StatusIndicator>;
                  }
                  return result.noncompliant.length > 0 ? (
                    <StatusIndicator tone="error">Non-compliant</StatusIndicator>
                  ) : (
                    <StatusIndicator tone="ok">Compliant</StatusIndicator>
                  );
                },
              },
              {
                header: "Non-compliant resources",
                cell: (row) => {
                  const result = scan.results.find((item) => item.assignmentId === row.id);
                  return result ? `${result.noncompliant.length} of ${result.evaluated.length}` : "--";
                },
              },
            ]}
          />
          <h2 className="mb-2 mt-4 text-[15px] font-semibold">Non-compliant resources</h2>
          <DataTable
            variant="azure"
            label="Non-compliant resources"
            rows={findings}
            rowKey={(row) => row.key}
            emptyTitle="Every resource in scope is compliant"
            columns={[
              { header: "Resource", cell: (row) => <span className="font-medium">{row.name}</span> },
              { header: "Type", cell: (row) => row.resource.type },
              { header: "Subscription", cell: (row) => row.resource.subscription },
              { header: "Location", cell: (row) => locationLabel(row.resource.location) },
              { header: "Policy assignment", cell: (row) => row.assignment.name },
              { header: "Action", cell: (row) => fix(row) },
            ]}
          />
        </>
      )}
      {test && (
        <>
          <h2 className="mb-2 mt-4 text-[15px] font-semibold">Deployment test results (simulated)</h2>
          <DataTable
            variant="azure"
            label="Deployment test results"
            rows={test.cases}
            rowKey={(row) => row.name}
            columns={[
              { header: "Deployment", cell: (row) => <span className="font-medium">{row.description}</span> },
              { header: "Expected", cell: (row) => row.expected },
              {
                header: "Result",
                cell: (row) => <StatusIndicator tone={row.outcome === row.expected ? "ok" : "error"}>{row.outcome}</StatusIndicator>,
              },
              { header: "Message", className: "whitespace-normal min-w-[280px]", cell: (row) => row.message },
            ]}
          />
          <div className="mt-3">
            {deploymentTestPassed(test) ? (
              <Alert kind="success" title="Guardrails behave as designed">
                Out-of-region and public-IP deployments were denied, and the compliant storage account deployed.
              </Alert>
            ) : (
              <Alert kind="warning" title="Some results don't match what the guardrails should do">
                Check the Deny assignments on mg-landingzones, then run the deployment test again.
              </Alert>
            )}
          </div>
        </>
      )}
    </>
  );
}

function RemediationView({ sim, onRemediate }: { sim: LandingZoneState; onRemediate: (assignment: PolicyAssignment) => void }) {
  const remediable = sim.policyAssignments.filter((item) => item.effect === "DeployIfNotExists");
  return (
    <>
      <h2 className="mb-2 text-[15px] font-semibold">Policies to remediate</h2>
      <DataTable
        variant="azure"
        label="Policies to remediate"
        rows={remediable}
        rowKey={(row) => row.id}
        emptyTitle="No deployIfNotExists or modify assignments"
        emptyBody="Only policies that deploy or modify resources can be remediated by a task."
        columns={[
          { header: "Policy assignment", cell: (row) => <span className="font-medium">{row.name}</span> },
          { header: "Scope", cell: (row) => scopeLabel(sim, row.scope) },
          { header: "Effect", cell: (row) => row.effect },
          { header: "Managed identity", cell: (row) => (row.identity.type === "SystemAssigned" ? "System assigned" : "None") },
          {
            header: "Action",
            cell: (row) => (
              <Button variant="link" aria-label={`Remediate ${row.name}`} onClick={() => onRemediate(row)}>
                Remediate
              </Button>
            ),
          },
        ]}
      />
      <h2 className="mb-2 mt-4 text-[15px] font-semibold">Remediation tasks</h2>
      <DataTable
        variant="azure"
        label="Remediation tasks"
        rows={sim.remediations}
        rowKey={(row) => row.name}
        emptyTitle="No remediation tasks"
        columns={[
          { header: "Remediation task", cell: (row) => <span className="font-medium">{row.name}</span> },
          { header: "Policy assignment", cell: (row) => sim.policyAssignments.find((item) => item.id === row.assignmentId)?.name ?? "Deleted assignment" },
          { header: "Status", cell: (row) => <StatusIndicator tone="ok">{row.status}</StatusIndicator> },
          { header: "Resources remediated", cell: (row) => row.resources.join(", ") },
        ]}
      />
    </>
  );
}

function RemediationDialog({
  sim,
  assignment,
  onClose,
  onRemediate,
}: {
  sim: LandingZoneState;
  assignment: PolicyAssignment;
  onClose: () => void;
  onRemediate: () => string | null;
}) {
  const [error, setError] = useState<string | null>(null);
  const flagged = latestScan(sim)?.results.find((item) => item.assignmentId === assignment.id)?.noncompliant ?? [];
  return (
    <Modal
      side
      title="New remediation task"
      onClose={onClose}
      footer={
        <>
          <Button variant="primary" onClick={() => setError(onRemediate())}>
            Remediate
          </Button>
          <Button onClick={onClose}>Cancel</Button>
        </>
      }
    >
      <div className="space-y-3 text-[13.5px]">
        <p>
          Policy assignment: <strong>{assignment.name}</strong>
        </p>
        <p>Scope: {scopeLabel(sim, assignment.scope)}</p>
        <p>
          Resources to remediate (from the last compliance scan): <strong>{flagged.length > 0 ? flagged.join(", ") : "none"}</strong>
        </p>
        <p className="text-[12.5px] text-[#536780]">
          The assignment&apos;s system-assigned managed identity deploys the missing diagnostic settings. This task completes right away in the lab.
        </p>
        <ErrorBox error={error} />
      </div>
    </Modal>
  );
}

function DefinitionsView({ go }: { go: Go }) {
  return (
    <DataTable
      variant="azure"
      label="Policy definitions"
      filterPlaceholder="Search by name or ID"
      rows={POLICY_DEFINITIONS}
      rowKey={(row) => row.id}
      columns={[
        { header: "Name", text: (row) => row.displayName, className: "whitespace-normal min-w-[260px]", cell: (row) => <span className="font-medium">{row.displayName}</span> },
        { header: "Type", cell: () => "Built-in" },
        { header: "Category", text: (row) => row.category, cell: (row) => row.category },
        { header: "Effects", cell: (row) => row.effects.join(", ") },
        {
          header: "Action",
          cell: (row) => (
            <Button
              variant="link"
              aria-label={`Assign ${row.displayName}`}
              disabled={!row.inLab}
              title={row.inLab ? undefined : "Not part of this lab"}
              onClick={() => go({ name: "policy-assign", definition: row.id })}
            >
              Assign
            </Button>
          ),
        },
      ]}
    />
  );
}

function AssignmentsView({ sim, go, onDelete }: { sim: LandingZoneState; go: Go; onDelete: (assignment: PolicyAssignment) => void }) {
  return (
    <>
      <CommandBar>
        <Command label="Assign policy" icon={<PlusIcon />} onClick={() => go({ name: "policy-assign" })} />
        <Command label="Assign initiative" />
        <Command label="Refresh" icon={<RefreshIcon />} />
      </CommandBar>
      <DataTable
        variant="azure"
        label="Policy assignments"
        filterPlaceholder="Filter by name"
        rows={sim.policyAssignments}
        rowKey={(row) => row.id}
        emptyTitle="No policy assignments"
        emptyBody="Assign the guardrail policies to mg-landingzones so both app subscriptions inherit them."
        columns={[
          { header: "Name", text: (row) => row.name, cell: (row) => <span className="font-medium">{row.name}</span> },
          { header: "Scope", cell: (row) => scopeLabel(sim, row.scope) },
          { header: "Definition", className: "whitespace-normal min-w-[220px]", cell: (row) => findDefinition(row.definition)?.displayName },
          { header: "Effect", cell: (row) => row.effect },
          { header: "Enforcement", cell: (row) => row.enforcement },
          { header: "Managed identity", cell: (row) => (row.identity.type === "SystemAssigned" ? "System assigned" : "None") },
          {
            header: "Action",
            cell: (row) => (
              <Button variant="link" aria-label={`Delete assignment ${row.name}`} onClick={() => onDelete(row)}>
                Delete assignment
              </Button>
            ),
          },
        ]}
      />
    </>
  );
}

type AssignTab = "basics" | "parameters" | "remediation" | "messages" | "review";

function AssignPolicyView({
  sim,
  definition: preset,
  onCancel,
  onCreate,
}: {
  sim: LandingZoneState;
  definition?: PolicyDefinitionId;
  onCancel: () => void;
  onCreate: (input: AssignPolicyInput) => string | null;
}) {
  const [input, setInput] = useState<AssignPolicyInput>(() => {
    const base = defaultAssignPolicyInput();
    const definition = preset ? findDefinition(preset) : undefined;
    return definition ? { ...base, definition: definition.id, name: definition.displayName, effect: definition.defaultEffect } : base;
  });
  const [tab, setTab] = useState<AssignTab>("basics");
  const [error, setError] = useState<string | null>(null);
  const set = (patch: Partial<AssignPolicyInput>) => setInput((current) => ({ ...current, ...patch }));
  const definition = findDefinition(input.definition);
  const problem = validateAssignPolicy(sim, input);
  const tabProblem =
    tab === "basics"
      ? null
      : tab === "parameters"
        ? validateAssignPolicyParameters(sim, input)
        : tab === "remediation"
          ? validateAssignPolicyRemediation(input)
          : null;

  function chooseDefinition(id: string) {
    const next = findDefinition(id);
    setInput((current) => ({
      ...current,
      definition: (next?.id ?? "") as PolicyDefinitionId | "",
      name: !current.name || POLICY_DEFINITIONS.some((item) => item.displayName === current.name) ? (next?.displayName ?? "") : current.name,
      effect: next?.defaultEffect ?? "Deny",
      createIdentity: next?.defaultEffect === "DeployIfNotExists" ? current.createIdentity : false,
    }));
  }

  return (
    <AzureCreateWizard
      title="Assign policy"
      breadcrumbs={[{ label: "Policy", onClick: onCancel }, { label: "Assign policy" }]}
      tabs={[
        { id: "basics", label: "Basics", enabled: true },
        { id: "parameters", label: "Parameters", enabled: true },
        { id: "remediation", label: "Remediation", enabled: true },
        { id: "messages", label: "Non-compliance messages", enabled: true },
        { id: "review", label: "Review + create", enabled: true },
      ]}
      tab={tab}
      onTab={(next) => {
        setTab(next);
        setError(null);
      }}
      valid={!problem}
      onCreate={() => setError(onCreate(input))}
      onCancel={onCancel}
    >
      {tab === "basics" && (
        <FormSection title="Basics">
          <Field id="pa-scope" label="Scope" description="The policy applies to this scope and everything below it.">
            <Select id="pa-scope" value={input.scope} onChange={(value) => set({ scope: value })} options={[{ value: "", label: "Select a scope" }, ...allScopes(sim)]} />
          </Field>
          <p className="text-[12.5px] text-[#536780]">Exclusions: none (optional, not part of this lab).</p>
          <Field id="pa-definition" label="Policy definition">
            <Select
              id="pa-definition"
              value={input.definition}
              onChange={chooseDefinition}
              options={[
                { value: "", label: "Select a policy definition" },
                ...POLICY_DEFINITIONS.filter((item) => item.inLab).map((item) => ({ value: item.id, label: item.displayName })),
              ]}
            />
          </Field>
          <Field id="pa-name" label="Assignment name">
            <TextInput id="pa-name" value={input.name} onChange={(event) => set({ name: event.target.value })} />
          </Field>
          <Toggle
            label="Policy enforcement"
            checked={input.enforcement === "Enabled"}
            onChange={(on) => set({ enforcement: on ? "Enabled" : "Disabled" })}
          />
          {validateAssignPolicyBasics(sim, input) && input.scope && input.definition && (
            <Alert kind="warning">{validateAssignPolicyBasics(sim, input)}</Alert>
          )}
        </FormSection>
      )}
      {tab === "parameters" && (
        <FormSection title="Parameters">
          {!definition ? (
            <p className="text-[13px]">Choose a policy definition on the Basics tab first.</p>
          ) : (
            <>
              <Field id="pa-effect" label="Effect" description="Deny blocks requests, Audit only reports, DeployIfNotExists deploys a missing setting.">
                <Select
                  id="pa-effect"
                  value={input.effect}
                  onChange={(value) => set({ effect: value as PolicyEffect })}
                  options={definition.effects.map((effect) => ({ value: effect, label: effect }))}
                />
              </Field>
              {definition.id === "allowed-locations" && (
                <fieldset className="space-y-2">
                  <legend className="text-[13px] font-semibold">Allowed locations</legend>
                  {LOCATIONS.map((location) => (
                    <Checkbox
                      key={location.value}
                      label={`${location.label} (${location.value})`}
                      checked={input.locations.includes(location.value)}
                      onChange={(on) =>
                        set({ locations: on ? [...input.locations, location.value] : input.locations.filter((item) => item !== location.value) })
                      }
                    />
                  ))}
                </fieldset>
              )}
              {definition.id === "deploy-kv-diagnostics" && (
                <Field id="pa-workspace" label="Log Analytics workspace">
                  <Select
                    id="pa-workspace"
                    value={input.workspace}
                    onChange={(value) => set({ workspace: value })}
                    options={[{ value: "", label: "Select a workspace" }, ...sim.workspaces.map((ws) => ({ value: ws.name, label: `${ws.name} (${ws.subscription})` }))]}
                  />
                </Field>
              )}
            </>
          )}
        </FormSection>
      )}
      {tab === "remediation" && (
        <FormSection title="Remediation" description="Policies with the deployIfNotExists or modify effect need a managed identity to change resources.">
          <Checkbox label="Create a remediation task" description="Create it from Policy > Remediation after the first compliance scan." checked={false} onChange={() => undefined} disabled />
          <Checkbox
            label="Create a Managed Identity"
            description="Type: System assigned managed identity. It gets Log Analytics Contributor and Monitoring Contributor at the assignment scope."
            checked={input.createIdentity}
            onChange={(on) => set({ createIdentity: on })}
          />
          {input.createIdentity && (
            <Field id="pa-identity-location" label="System assigned identity location">
              <Select id="pa-identity-location" value={input.identityLocation} onChange={(value) => set({ identityLocation: value })} options={LOCATIONS.map((item) => ({ value: item.value, label: item.label }))} />
            </Field>
          )}
        </FormSection>
      )}
      {tab === "messages" && (
        <FormSection title="Non-compliance messages" description="Shown to people whose deployment is denied.">
          <Field id="pa-message" label="Non-compliance message">
            <textarea id="pa-message" className={textareaClass} rows={3} value={input.nonComplianceMessage} onChange={(event) => set({ nonComplianceMessage: event.target.value })} />
          </Field>
        </FormSection>
      )}
      {tab === "review" && (
        <>
          {problem && <Alert kind="error">{problem}</Alert>}
          <DetailsCard
            title="Review"
            items={[
              { label: "Scope", value: input.scope ? scopeLabel(sim, input.scope) : "--" },
              { label: "Policy definition", value: definition?.displayName ?? "--" },
              { label: "Assignment name", value: input.name || "--" },
              { label: "Policy enforcement", value: input.enforcement },
              { label: "Effect", value: input.effect },
              { label: "Allowed locations", value: input.locations.length > 0 ? input.locations.join(", ") : "--" },
              { label: "Log Analytics workspace", value: input.workspace || "--" },
              { label: "Managed identity", value: input.createIdentity ? `System assigned (${locationLabel(input.identityLocation)})` : "None" },
            ]}
          />
        </>
      )}
      {tabProblem && <Alert kind="warning">{tabProblem}</Alert>}
      {error && <Alert kind="error">{error}</Alert>}
    </AzureCreateWizard>
  );
}
