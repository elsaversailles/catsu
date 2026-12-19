"use client";

import { useMemo, useState, type ReactNode } from "react";
import {
  activeRevision,
  adminCredentials,
  appUrl,
  CODE_CHANGES,
  commitWorkflow,
  connectContinuousDeployment,
  containerCicdAzureResources,
  containerCicdAzureTasks,
  cpuLabel,
  CPU_OPTIONS,
  createAppValid,
  createContainerApp,
  createInitialCicdState,
  createRegistry,
  defaultCdInput,
  defaultCreateAppInput,
  defaultCreateRegistryInput,
  deleteContainerApp,
  disconnectContinuousDeployment,
  displayTag,
  environmentTypeLabel,
  federatedSubject,
  findApp,
  findEnvironment,
  findRegistry,
  findRegistryByServer,
  gateChecks,
  GITHUB_BRANCHES,
  GITHUB_ORG,
  GITHUB_REPO,
  imageRepository,
  imageTag,
  pushCommit,
  QUICKSTART_IMAGE,
  REGION_LABEL,
  regionLabel,
  REGIONS,
  registryRoleAssignments,
  RESOURCE_GROUP,
  revisionHealth,
  setAdminUser,
  shortSha,
  signInToGitHub,
  SKUS,
  SUBSCRIPTION,
  SUBSCRIPTION_ID,
  TENANT_ID,
  updateIngress,
  updateScale,
  validateCd,
  validateCreateApp,
  validateCreateRegistry,
  validateEnvironmentName,
  type CdAuth,
  type CdInput,
  type CicdState,
  type CodeChange,
  type ContainerApp,
  type CreateAppInput,
  type CreateRegistryInput,
  type EnvironmentType,
  type IngressTraffic,
  type JobRun,
  type Region,
  type Registry,
  type RegistryAuth,
  type RunStatus,
  type SimResult,
  type Sku,
  type Tag,
  type WorkflowRun,
} from "@/lib/console/wave2/container-cicd-azure-sim";
import type { NavGroup } from "../console-shell";
import { ConfirmDialog, Modal } from "../dialogs";
import { GridIcon, PlayIcon, RefreshIcon, ServerGlyph, StorageGlyph, TrashIcon } from "../icons";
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
  type Flash,
} from "../kit";
import { Breadcrumbs, FormSection } from "../page-parts";
import { Alert, Button, Card, Field, KeyValue, StatusPill, TextInput } from "../ui";

type RegistryPage = "overview" | "activity" | "iam" | "access-keys" | "repositories";
type AppPage = "overview" | "activity" | "revisions" | "containers" | "scale" | "ingress" | "identity" | "cd";

type View =
  | { name: "home" }
  | { name: "acr-list" }
  | { name: "acr-create" }
  | { name: "acr"; registry: string; page: RegistryPage; repo?: string }
  | { name: "aca-list" }
  | { name: "aca-create" }
  | { name: "aca"; app: string; page: AppPage }
  | { name: "deployment"; deployment: string; resources: Array<{ name: string; type: string }>; open: View };

type Area = "home" | "acr" | "aca";
type Go = (view: View) => void;

const ACR_LABEL = "Container registries";
const ACA_LABEL = "Container Apps";

const dateFormat = new Intl.DateTimeFormat("en-US", { month: "numeric", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" });
const formatDate = (iso: string) => dateFormat.format(new Date(iso));

const homeCrumb = (go: Go) => ({ label: "Home", onClick: () => go({ name: "home" }) });
const acrCrumb = (go: Go) => ({ label: ACR_LABEL, onClick: () => go({ name: "acr-list" }) });
const acaCrumb = (go: Go) => ({ label: ACA_LABEL, onClick: () => go({ name: "aca-list" }) });
const refreshCommand = <Command label="Refresh" icon={<RefreshIcon width={14} height={14} />} onClick={() => undefined} />;
const pageTitle = (name: string, page: string | null) => (page ? `${name} | ${page}` : name);

function areaOf(view: View): Area {
  switch (view.name) {
    case "home":
      return "home";
    case "acr-list":
    case "acr-create":
    case "acr":
      return "acr";
    case "aca-list":
    case "aca-create":
    case "aca":
      return "aca";
    case "deployment":
      return areaOf(view.open);
  }
}

const AREA_LABEL: Record<Area, string> = { home: "Home", acr: ACR_LABEL, aca: ACA_LABEL };
const AREA_ICON: Record<Area, ReactNode> = {
  home: <GridIcon width={14} height={14} />,
  acr: <StorageGlyph width={14} height={14} />,
  aca: <ServerGlyph width={14} height={14} />,
};

/** The flash message after a push or commit, describing the workflow run it started. */
function runFlash(before: CicdState, after: CicdState, prefix: string): Flash {
  if (after.runs.length === before.runs.length) {
    const branch = after.apps.find((app) => app.cd)?.cd?.branch ?? "main";
    return { kind: "info", message: `${prefix} No workflow ran: the workflow only runs on pushes to ${branch}.` };
  }
  const run = after.runs[after.runs.length - 1];
  if (run.status === "success") {
    return {
      kind: "success",
      message: `${prefix} Workflow run #${run.number} succeeded${run.deployedRevision ? ` and deployed revision ${run.deployedRevision} with 100% of traffic` : ""}.`,
    };
  }
  const job = run.jobs.find((item) => item.status === "failure");
  const step = job?.steps.find((item) => item.status === "failure");
  const skipped = run.jobs.filter((item) => item.status === "skipped").map((item) => item.name);
  return {
    kind: run.deployedRevision ? "warning" : "error",
    message: `${prefix} Workflow run #${run.number} failed at "${step?.name ?? "a step"}" in ${job?.name ?? "a job"}.${skipped.length > 0 ? ` ${skipped.join(", ")} was skipped.` : ""}${
      run.deployedRevision ? ` ${run.deployedRevision} was deployed anyway, because the deploy job didn't wait for the tests.` : ""
    }`,
  };
}

export function ContainerCicdAzureConsole() {
  const [sim, setSim] = useLabState<CicdState>(createInitialCicdState);
  const [deleting, setDeleting] = useState<string | null>(null);
  const state = useConsole<View>(
    { name: "acr-list" },
    {
      entries: { "container-registry": { name: "acr-list" }, "container-apps": { name: "aca-list" } },
      isHome: (view) => view.name === "home",
    },
  );
  const { view, go, setFlash } = state;
  const tasks = useMemo(() => containerCicdAzureTasks(sim), [sim]);

  /** Applies a simulator result. Returns the error message when it fails. */
  function run(result: SimResult, success?: Flash | string, next?: View): string | null {
    if (!result.ok) {
      return result.error;
    }
    setSim(result.state);
    const flash: Flash = typeof success === "string" ? { kind: "success", message: success } : (success ?? null);
    if (next) {
      go(next, flash);
    } else {
      setFlash(flash);
    }
    return null;
  }

  /** Applies a result that may start a workflow run, and reports the run. */
  function runWorkflow(result: SimResult, prefix: (next: CicdState) => string): string | null {
    if (!result.ok) {
      return result.error;
    }
    setSim(result.state);
    setFlash(runFlash(sim, result.state, prefix(result.state)));
    return null;
  }

  const area = areaOf(view);
  const registry = view.name === "acr" ? findRegistry(sim, view.registry) : undefined;
  const app = view.name === "aca" ? findApp(sim, view.app) : undefined;

  let navTitle = AREA_LABEL[area];
  let navGroups: NavGroup[];
  if (view.name === "acr" && registry) {
    navTitle = registry.name;
    const open = (page: RegistryPage) => go({ name: "acr", registry: registry.name, page });
    const item = (label: string, page: RegistryPage) => ({ label, active: view.page === page, onSelect: () => open(page) });
    navGroups = [
      {
        label: "",
        items: [item("Overview", "overview"), item("Activity log", "activity"), item("Access control (IAM)", "iam"), { label: "Tags" }, { label: "Quick start" }, { label: "Events" }],
      },
      {
        label: "Settings",
        items: [item("Access keys", "access-keys"), { label: "Encryption" }, { label: "Identity" }, { label: "Networking" }, { label: "Microsoft Defender for Cloud" }, { label: "Properties" }, { label: "Locks" }],
      },
      { label: "Services", items: [item("Repositories", "repositories"), { label: "Webhooks" }, { label: "Geo-replications" }, { label: "Tasks" }, { label: "Cache" }] },
      { label: "Repository permissions", items: [{ label: "Tokens" }, { label: "Scope maps" }] },
      { label: "Monitoring", items: [{ label: "Metrics" }, { label: "Diagnostic settings" }, { label: "Logs" }] },
      { label: "Navigate", items: [{ label: "All container registries", onSelect: () => go({ name: "acr-list" }) }, { label: "Home", onSelect: () => go({ name: "home" }) }] },
    ];
  } else if (view.name === "aca" && app) {
    navTitle = app.name;
    const open = (page: AppPage) => go({ name: "aca", app: app.name, page });
    const item = (label: string, page: AppPage) => ({ label, active: view.page === page, onSelect: () => open(page) });
    navGroups = [
      {
        label: "",
        items: [
          item("Overview", "overview"),
          item("Activity log", "activity"),
          { label: "Access control (IAM)" },
          { label: "Tags" },
          { label: "Diagnose and solve problems" },
          { label: "Microsoft Defender for Cloud" },
        ],
      },
      { label: "Application", items: [item("Revisions and replicas", "revisions"), item("Containers", "containers"), item("Scale", "scale"), { label: "Volumes" }] },
      { label: "Networking", items: [item("Ingress", "ingress"), { label: "Custom domains" }, { label: "CORS" }] },
      {
        label: "Settings",
        items: [
          item("Continuous deployment", "cd"),
          { label: "Secrets" },
          item("Identity", "identity"),
          { label: "Authentication" },
          { label: "Service Connector" },
          { label: "Locks" },
        ],
      },
      { label: "Monitoring", items: [{ label: "Alerts" }, { label: "Metrics" }, { label: "Logs" }, { label: "Log stream" }, { label: "Console" }] },
      { label: "Navigate", items: [{ label: "All container apps", onSelect: () => go({ name: "aca-list" }) }, { label: "Home", onSelect: () => go({ name: "home" }) }] },
    ];
  } else {
    navGroups = [
      {
        label: "Services",
        items: [
          { label: "Home", active: area === "home", onSelect: () => go({ name: "home" }) },
          { label: ACR_LABEL, active: area === "acr", onSelect: () => go({ name: "acr-list" }) },
          { label: ACA_LABEL, active: area === "aca", onSelect: () => go({ name: "aca-list" }) },
          { label: "Resource groups" },
          { label: "All resources" },
        ],
      },
      { label: "Monitoring", items: [{ label: "Monitor" }, { label: "Activity log" }, { label: "Cost Management + Billing" }] },
    ];
  }

  let content: ReactNode;
  switch (view.name) {
    case "home":
      content = <HomeView sim={sim} go={go} />;
      break;
    case "acr-list":
      content = <RegistryListView sim={sim} go={go} />;
      break;
    case "acr-create":
      content = (
        <RegistryCreateView
          sim={sim}
          go={go}
          onCreate={(input) => {
            const name = input.name.trim();
            return run(createRegistry(sim, input, nowIso()), undefined, {
              name: "deployment",
              deployment: `Microsoft.ContainerRegistry-${name}`,
              resources: [{ name, type: "Microsoft.ContainerRegistry/registries" }],
              open: { name: "acr", registry: name, page: "overview" },
            });
          }}
        />
      );
      break;
    case "acr":
      content = registry ? (
        <RegistryView
          key={`${registry.name}-${view.page}-${view.repo ?? ""}`}
          sim={sim}
          registry={registry}
          page={view.page}
          repo={view.repo}
          go={go}
          onAdminUser={(enabled) =>
            run(setAdminUser(sim, registry.name, enabled, nowIso()), enabled ? `Enabled the admin user on ${registry.name}.` : `Disabled the admin user on ${registry.name}.`)
          }
        />
      ) : (
        <NotFound go={go} />
      );
      break;
    case "aca-list":
      content = <AppListView sim={sim} go={go} />;
      break;
    case "aca-create":
      content = (
        <AppCreateView
          sim={sim}
          go={go}
          onCreate={(input) => {
            const name = input.name.trim();
            const resources = [
              ...(input.newEnvironment ? [{ name: input.newEnvironment.name.trim(), type: "Microsoft.App/managedEnvironments" }] : []),
              { name, type: "Microsoft.App/containerApps" },
              ...(!input.useQuickstart && input.auth === "identity" ? [{ name: `AcrPull for ${name}`, type: "Microsoft.Authorization/roleAssignments" }] : []),
            ];
            return run(createContainerApp(sim, input, nowIso()), undefined, {
              name: "deployment",
              deployment: `Microsoft.ContainerApp-${name}`,
              resources,
              open: { name: "aca", app: name, page: "overview" },
            });
          }}
        />
      );
      break;
    case "aca":
      content = app ? (
        <AppView
          key={`${app.name}-${view.page}`}
          sim={sim}
          app={app}
          page={view.page}
          go={go}
          onDelete={() => setDeleting(app.name)}
          onIngress={(input) => run(updateIngress(sim, app.name, input, nowIso()), `Saved the ingress settings of ${app.name}.`)}
          onScale={(input) => {
            const result = updateScale(sim, app.name, input, nowIso());
            const revision = result.ok ? activeRevision(findApp(result.state, app.name)!)?.name : "";
            return run(result, `Created revision ${revision} with min ${input.min.trim()} and max ${input.max.trim()} replicas.`);
          }}
          onSignIn={() => setSim(signInToGitHub(sim))}
          onConnect={(input) => runWorkflow(connectContinuousDeployment(sim, app.name, input, nowIso()), () => `Continuous deployment is set up and the workflow file was committed to ${input.branch}.`)}
          onDisconnect={() => run(disconnectContinuousDeployment(sim, app.name, nowIso()), `Disconnected continuous deployment from ${app.name} and removed the workflow file.`)}
          onCommit={(text, message) =>
            runWorkflow(commitWorkflow(sim, text, message, nowIso()), (next) => {
              const commit = next.commits[next.commits.length - 1];
              return `Committed ${shortSha(commit.sha)} "${commit.message}" to ${commit.branch}.`;
            })
          }
          onPush={(change) =>
            runWorkflow(pushCommit(sim, change, nowIso()), (next) => {
              const commit = next.commits[next.commits.length - 1];
              return `Pushed ${shortSha(commit.sha)} "${commit.message}" to main.`;
            })
          }
        />
      ) : (
        <NotFound go={go} />
      );
      break;
    case "deployment":
      content = (
        <DeploymentComplete deploymentName={view.deployment} resourceGroup={RESOURCE_GROUP} subscription={SUBSCRIPTION} resources={view.resources} onOpen={() => go(view.open)} />
      );
      break;
  }

  return (
    <LabConsoleFrame
      labId="container-cicd"
      provider="azure"
      tasks={tasks}
      console={state}
      productLabel={AREA_LABEL[area]}
      productIcon={AREA_ICON[area]}
      navTitle={navTitle}
      regionLabel={REGION_LABEL}
      navGroups={navGroups}
      resources={() => containerCicdAzureResources(sim)}
    >
      {content}
      {deleting && (
        <ConfirmDialog
          title={`Delete ${deleting}`}
          description={<p>Deleting the container app deletes its revisions and its system-assigned identity. Continuous deployment is disconnected and the workflow file is removed. The environment and the registry stay.</p>}
          phrase={deleting}
          confirmLabel="Delete"
          onClose={() => setDeleting(null)}
          onConfirm={() => {
            run(deleteContainerApp(sim, deleting, nowIso()), `Deleted container app '${deleting}'.`, { name: "aca-list" });
            setDeleting(null);
          }}
        />
      )}
    </LabConsoleFrame>
  );
}

/* ---------------------------------------------------------------------- */
/* Shared pieces                                                          */
/* ---------------------------------------------------------------------- */

function NotFound({ go }: { go: Go }) {
  return (
    <Alert kind="error" title="Resource not found">
      The resource no longer exists.{" "}
      <button type="button" className="font-semibold underline" onClick={() => go({ name: "home" })}>
        Go to Home
      </button>
    </Alert>
  );
}

function ProjectDetails({ prefix, resourceGroup, onResourceGroup, error }: { prefix: string; resourceGroup: string; onResourceGroup: (value: string) => void; error: string | null }) {
  return (
    <FormSection
      title="Project details"
      description="Select the subscription to manage deployed resources and costs. Use resource groups like folders to organize and manage all your resources."
    >
      <Field id={`${prefix}-subscription`} label="Subscription">
        <Select id={`${prefix}-subscription`} value={SUBSCRIPTION} onChange={() => undefined} options={[{ value: SUBSCRIPTION, label: SUBSCRIPTION }]} disabled />
      </Field>
      <Field id={`${prefix}-resource-group`} label="Resource group" error={error}>
        <Select
          id={`${prefix}-resource-group`}
          value={resourceGroup}
          onChange={onResourceGroup}
          options={[
            { value: "", label: "Select a resource group" },
            { value: RESOURCE_GROUP, label: RESOURCE_GROUP },
          ]}
        />
      </Field>
    </FormSection>
  );
}

function RegionSelect({ id, label, value, onChange }: { id: string; label: string; value: Region; onChange: (value: Region) => void }) {
  return (
    <Field id={id} label={label}>
      <Select id={id} value={value} onChange={(next) => onChange(next as Region)} options={REGIONS.map((region) => ({ value: region.value, label: region.label }))} />
    </Field>
  );
}

function ReviewSection({ title, items }: { title: string; items: Array<[string, ReactNode]> }) {
  return (
    <Card title={title} className="mt-4">
      <dl className="grid gap-4 border-t border-[#eef2f7] px-5 py-4 sm:grid-cols-2">
        {items.map(([label, value]) => (
          <KeyValue key={label} label={label}>
            {value}
          </KeyValue>
        ))}
      </dl>
    </Card>
  );
}

function ReviewErrors({ errors }: { errors: Array<[string, string | null]> }) {
  const list = errors.filter(([, error]) => error);
  if (list.length === 0) {
    return null;
  }
  return (
    <Alert kind="error">
      <ul className="list-disc pl-4">
        {list.map(([label, error]) => (
          <li key={label}>
            {label}: {error}
          </li>
        ))}
      </ul>
    </Alert>
  );
}

function TagsEditor({ tags, onChange }: { tags: Tag[]; onChange: (tags: Tag[]) => void }) {
  const rows = [...tags, { name: "", value: "" }];
  const update = (index: number, change: Partial<Tag>) => {
    const next = rows.map((row, at) => (at === index ? { ...row, ...change } : row));
    onChange(next.filter((row) => row.name || row.value));
  };
  return (
    <Card title="Tags" description="Tags are name/value pairs that let you group resources for billing and management, like project: booking-web.">
      <div className="space-y-2 border-t border-[#eef2f7] px-5 py-4">
        {rows.map((row, index) => (
          <div key={index} className="grid gap-2 sm:grid-cols-2">
            <TextInput aria-label={`Tag name ${index + 1}`} placeholder="Name" value={row.name} onChange={(event) => update(index, { name: event.target.value })} />
            <TextInput aria-label={`Tag value ${index + 1}`} placeholder="Value" value={row.value} onChange={(event) => update(index, { value: event.target.value })} />
          </div>
        ))}
      </div>
    </Card>
  );
}

const tagsText = (tags: Tag[]) => (tags.length > 0 ? tags.map((tag) => `${tag.name}: ${tag.value}`).join(", ") : "None");

function ActivityLog({ sim, resource }: { sim: CicdState; resource: string }) {
  const rows = sim.activity
    .map((entry, index) => ({ ...entry, index }))
    .filter((entry) => entry.resource === resource)
    .reverse();
  return (
    <DataTable
      variant="azure"
      label="Activity log"
      rows={rows}
      rowKey={(row) => String(row.index)}
      columns={[
        { header: "Operation name", cell: (row) => row.operation, text: (row) => row.operation },
        { header: "Status", cell: () => <StatusIndicator tone="ok">Succeeded</StatusIndicator> },
        { header: "Time", cell: (row) => formatDate(row.time) },
        { header: "Event initiated by", cell: (row) => (row.operation.includes("workflow run") ? "GitHub Actions (simulated)" : "Sandbox user") },
      ]}
      emptyTitle="No events"
      emptyBody="Operations on this resource show up here."
    />
  );
}

function Mono({ children }: { children: ReactNode }) {
  return <span className="break-all font-mono text-[12.5px]">{children}</span>;
}

/* ---------------------------------------------------------------------- */
/* Home                                                                   */
/* ---------------------------------------------------------------------- */

function HomeView({ sim, go }: { sim: CicdState; go: Go }) {
  const services: Array<{ label: string; icon: ReactNode; view: View | null }> = [
    { label: ACR_LABEL, icon: <StorageGlyph width={22} height={22} />, view: { name: "acr-list" } },
    { label: ACA_LABEL, icon: <ServerGlyph width={22} height={22} />, view: { name: "aca-list" } },
    { label: "Resource groups", icon: <GridIcon width={22} height={22} />, view: null },
    { label: "Monitor", icon: <PlayIcon width={22} height={22} />, view: null },
  ];
  const recent: Array<{ name: string; type: string; view: View | null }> = [
    ...sim.registries.map((item) => ({ name: item.name, type: "Container registry", view: { name: "acr", registry: item.name, page: "overview" } as View })),
    ...sim.apps.map((item) => ({ name: item.name, type: "Container App", view: { name: "aca", app: item.name, page: "overview" } as View })),
    ...sim.environments.map((item) => ({ name: item.name, type: "Container Apps Environment", view: null })),
  ];
  return (
    <div>
      <PageHeading title="Home" description={`${SUBSCRIPTION}. Resource group ${RESOURCE_GROUP} is ready in ${REGION_LABEL}.`} />
      <Card title="Azure services" className="mb-4">
        <div className="grid grid-cols-2 gap-3 border-t border-[#eef2f7] px-5 py-4 sm:grid-cols-4">
          {services.map((item) => (
            <button
              key={item.label}
              type="button"
              disabled={!item.view}
              title={item.view ? undefined : "Not part of this lab"}
              onClick={() => item.view && go(item.view)}
              className="flex flex-col items-center gap-2 rounded-lg px-2 py-3 text-center text-[12.5px] font-medium text-[#142d4e] hover:bg-[#edf3ff] disabled:cursor-not-allowed disabled:text-[#a7b2c2] disabled:hover:bg-transparent"
            >
              <span className={`grid size-11 place-items-center rounded-lg ${item.view ? "bg-[#2453d4] text-white" : "bg-[#eef2f7] text-[#a7b2c2]"}`}>{item.icon}</span>
              {item.label}
            </button>
          ))}
        </div>
      </Card>
      <Card title="Resources" description="Recent">
        <div className="overflow-x-auto border-t border-[#eef2f7]">
          <table aria-label="Recent resources" className="w-full min-w-[420px] text-left text-[13.5px]">
            <thead>
              <tr className="border-b border-[#d7e2f2] text-[12.5px] font-semibold text-[#334a68]">
                <th scope="col" className="px-5 py-2">Name</th>
                <th scope="col" className="px-3 py-2">Type</th>
              </tr>
            </thead>
            <tbody>
              {recent.map((item) => (
                <tr key={`${item.type}-${item.name}`} className="border-b border-[#eef2f7]">
                  <td className="px-5 py-2.5">{item.view ? <RowLink onClick={() => go(item.view!)}>{item.name}</RowLink> : item.name}</td>
                  <td className="px-3 py-2.5 text-[#334a68]">{item.type}</td>
                </tr>
              ))}
              <tr>
                <td className="px-5 py-2.5 text-[#536780]">{RESOURCE_GROUP}</td>
                <td className="px-3 py-2.5 text-[#334a68]">Resource group</td>
              </tr>
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}

/* ---------------------------------------------------------------------- */
/* Container registries                                                   */
/* ---------------------------------------------------------------------- */

function RegistryListView({ sim, go }: { sim: CicdState; go: Go }) {
  return (
    <div>
      <Breadcrumbs items={[homeCrumb(go), { label: ACR_LABEL }]} />
      <PageHeading title={ACR_LABEL} description={SUBSCRIPTION} />
      <CommandBar>
        <Command label="+ Create" onClick={() => go({ name: "acr-create" })} />
        <Command label="Manage view" />
        {refreshCommand}
        <Command label="Export to CSV" />
        <Command label="Open query" />
      </CommandBar>
      <DataTable
        variant="azure"
        label="Container registries"
        filterPlaceholder="Filter for any field..."
        rows={sim.registries}
        rowKey={(row) => row.name}
        columns={[
          { header: "Name", cell: (row) => <RowLink onClick={() => go({ name: "acr", registry: row.name, page: "overview" })}>{row.name}</RowLink>, text: (row) => row.name },
          { header: "Type", cell: () => "Container registry" },
          { header: "Resource group", cell: (row) => row.resourceGroup, text: (row) => row.resourceGroup },
          { header: "Location", cell: (row) => regionLabel(row.location) },
          { header: "Pricing plan", cell: (row) => row.sku, text: (row) => row.sku },
          { header: "Login server", cell: (row) => row.loginServer, text: (row) => row.loginServer },
        ]}
        emptyTitle="No container registries to display"
        emptyBody="Store and manage private container images and Helm charts. Container Apps, App Service and Kubernetes pull images from here."
        emptyAction={
          <Button variant="primary" onClick={() => go({ name: "acr-create" })}>
            Create
          </Button>
        }
      />
    </div>
  );
}

type RegistryTab = "basics" | "networking" | "encryption" | "tags" | "review";

function RegistryCreateView({ sim, go, onCreate }: { sim: CicdState; go: Go; onCreate: (input: CreateRegistryInput) => string | null }) {
  const [input, setInput] = useState<CreateRegistryInput>(defaultCreateRegistryInput);
  const [tab, setTab] = useState<RegistryTab>("basics");
  const [visited, setVisited] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const errors = validateCreateRegistry(sim, input);
  const valid = !errors.name && !errors.resourceGroup;
  const show = (error: string | null) => (visited || (error && input.name.trim() && error !== "The value must not be empty.") ? error : null);
  const update = (change: Partial<CreateRegistryInput>) => {
    setInput((current) => ({ ...current, ...change }));
    setSubmitError(null);
  };
  const premium = input.sku === "Premium";
  const tabs: Array<{ id: RegistryTab; label: string; enabled: boolean }> = [
    { id: "basics", label: "Basics", enabled: true },
    { id: "networking", label: "Networking", enabled: true },
    { id: "encryption", label: "Encryption", enabled: true },
    { id: "tags", label: "Tags", enabled: true },
    { id: "review", label: "Review + create", enabled: true },
  ];
  return (
    <AzureCreateWizard<RegistryTab>
      title="Create container registry"
      breadcrumbs={[homeCrumb(go), acrCrumb(go), { label: "Create container registry" }]}
      tabs={tabs}
      tab={tab}
      onTab={(next) => {
        if (next === "review") {
          setVisited(true);
        }
        setTab(next);
      }}
      valid={valid}
      onCreate={() => setSubmitError(onCreate(input))}
      onCancel={() => go({ name: "acr-list" })}
    >
      {tab === "basics" && (
        <>
          <p className="text-[13px] leading-6 text-[#334a68]">
            Azure Container Registry is a private registry for hosting container images. Use it to store the images your apps deploy, close to where they run.
          </p>
          <ProjectDetails prefix="acr" resourceGroup={input.resourceGroup} onResourceGroup={(resourceGroup) => update({ resourceGroup })} error={visited ? errors.resourceGroup : null} />
          <FormSection title="Instance details">
            <Field
              id="acr-name"
              label="Registry name"
              description={input.name.trim() ? `Login server: ${input.name.trim().toLowerCase()}.azurecr.io` : "Must be unique across Azure: 5 to 50 letters and numbers, no hyphens."}
              error={show(errors.name)}
            >
              <TextInput
                id="acr-name"
                value={input.name}
                onChange={(event) => update({ name: event.target.value })}
                placeholder="crbookingweb"
                autoComplete="off"
                spellCheck={false}
                aria-invalid={Boolean(show(errors.name)) || undefined}
              />
            </Field>
            <RegionSelect id="acr-location" label="Location" value={input.location} onChange={(location) => update({ location })} />
            <Checkbox
              label="Use availability zones"
              description={premium ? "Spreads the registry across zones in the region." : "Availability zones need the Premium pricing plan."}
              checked={premium && input.availabilityZones}
              disabled={!premium}
              onChange={(availabilityZones) => update({ availabilityZones })}
            />
            <Field id="acr-sku" label="Pricing plan" description={SKUS.find((item) => item.value === input.sku)?.detail}>
              <Select id="acr-sku" value={input.sku} onChange={(sku) => update({ sku: sku as Sku })} options={SKUS.map((item) => ({ value: item.value, label: item.label }))} />
            </Field>
          </FormSection>
        </>
      )}
      {tab === "networking" && (
        <FormSection title="Network connectivity">
          {premium ? (
            <RadioCards
              legend="Connectivity configuration"
              name="acr-connectivity"
              value="public"
              onChange={() => undefined}
              options={[
                { value: "public", label: "Public access (all networks)", description: "Clients connect over HTTPS and sign in with Microsoft Entra ID." },
                { value: "private", label: "Private access (Recommended)", description: "Connect through a private endpoint in a virtual network.", disabled: true },
              ]}
            />
          ) : (
            <Alert kind="info">Connectivity configuration needs the Premium pricing plan. Your registry uses public access over HTTPS, and every push and pull still needs Microsoft Entra sign-in.</Alert>
          )}
        </FormSection>
      )}
      {tab === "encryption" && (
        <FormSection title="Encryption">
          <p className="text-[13px] leading-6 text-[#334a68]">Images are always encrypted at rest with Microsoft-managed keys.</p>
          {premium ? (
            <Toggle label="Customer-managed key" checked={false} onChange={() => undefined} />
          ) : (
            <Alert kind="info">Customer-managed keys need the Premium pricing plan.</Alert>
          )}
        </FormSection>
      )}
      {tab === "tags" && <TagsEditor tags={input.tags} onChange={(tags) => update({ tags })} />}
      {tab === "review" && (
        <>
          <ReviewErrors
            errors={[
              ["Basics > Resource group", errors.resourceGroup],
              ["Basics > Registry name", errors.name],
            ]}
          />
          <ReviewSection
            title="Basics"
            items={[
              ["Subscription", SUBSCRIPTION],
              ["Resource group", input.resourceGroup || "None"],
              ["Location", regionLabel(input.location)],
              ["Registry name", input.name.trim() || "None"],
              ["Pricing plan", input.sku],
              ["Availability zones", premium && input.availabilityZones ? "Enabled" : "Disabled"],
              ["Admin user", "Disabled"],
              ["Public network access", "Enabled"],
              ["Tags", tagsText(input.tags)],
            ]}
          />
          {submitError && <Alert kind="error">{submitError}</Alert>}
        </>
      )}
    </AzureCreateWizard>
  );
}

const REGISTRY_PAGE_LABEL: Record<RegistryPage, string | null> = {
  overview: null,
  activity: "Activity log",
  iam: "Access control (IAM)",
  "access-keys": "Access keys",
  repositories: "Repositories",
};

function RegistryView({
  sim,
  registry,
  page,
  repo,
  go,
  onAdminUser,
}: {
  sim: CicdState;
  registry: Registry;
  page: RegistryPage;
  repo?: string;
  go: Go;
  onAdminUser: (enabled: boolean) => string | null;
}) {
  return (
    <div>
      <ResourceHeader
        title={pageTitle(registry.name, REGISTRY_PAGE_LABEL[page])}
        subtitle="Container registry"
        crumbs={[homeCrumb(go), acrCrumb(go), { label: registry.name }]}
        icon={<StorageGlyph width={20} height={20} />}
      />
      {page === "overview" && <RegistryOverview sim={sim} registry={registry} go={go} />}
      {page === "activity" && <ActivityLog sim={sim} resource={registry.name} />}
      {page === "iam" && <RegistryIam sim={sim} registry={registry} />}
      {page === "access-keys" && <AccessKeys registry={registry} onAdminUser={onAdminUser} />}
      {page === "repositories" && <Repositories registry={registry} repo={repo} go={go} />}
    </div>
  );
}

function RegistryOverview({ sim, registry, go }: { sim: CicdState; registry: Registry; go: Go }) {
  return (
    <>
      <CommandBar>
        <Command label="Import image" />
        <Command label="Move" />
        {refreshCommand}
        <Command label="Delete" icon={<TrashIcon width={14} height={14} />} />
      </CommandBar>
      <DetailsCard
        title="Essentials"
        items={[
          { label: "Resource group", value: registry.resourceGroup },
          { label: "Location", value: regionLabel(registry.location) },
          { label: "Subscription", value: SUBSCRIPTION },
          { label: "Subscription ID", value: SUBSCRIPTION_ID },
          { label: "Login server", value: <Mono>{registry.loginServer}</Mono> },
          { label: "Creation date", value: formatDate(registry.createdAt) },
          { label: "Pricing plan", value: registry.sku },
          { label: "Provisioning state", value: "Succeeded" },
          { label: "Admin user", value: registry.adminUserEnabled ? "Enabled" : "Disabled" },
          { label: "Tags", value: tagsText(registry.tags) },
        ]}
      />
      <Card title="Repositories">
        <div className="border-t border-[#eef2f7] px-5 py-4 text-[13px]">
          <ul className="space-y-1">
            {registry.repositories.map((item) => (
              <li key={item.name}>
                <RowLink onClick={() => go({ name: "acr", registry: registry.name, page: "repositories", repo: item.name })}>{item.name}</RowLink>{" "}
                <span className="text-[#536780]">
                  {item.tags.length} tag{item.tags.length === 1 ? "" : "s"}
                </span>
              </li>
            ))}
          </ul>
        </div>
      </Card>
      {registry.adminUserEnabled && (
        <div className="mt-4">
          <Alert kind="warning">The admin user is enabled. Anyone with its password can push and pull every image. Turn it off in Settings &gt; Access keys.</Alert>
        </div>
      )}
      {registryRoleAssignments(sim, registry).length === 0 && (
        <div className="mt-4">
          <Alert kind="info">No app can pull from this registry yet. When a container app uses a managed identity, it gets the AcrPull role here.</Alert>
        </div>
      )}
    </>
  );
}

function RegistryIam({ sim, registry }: { sim: CicdState; registry: Registry }) {
  const rows = [
    { role: "Owner", principal: "Sandbox user", type: "User", scope: "Subscription (inherited)" },
    ...registryRoleAssignments(sim, registry).map((item) => ({ ...item, scope: "This resource" })),
  ];
  return (
    <>
      <CommandBar>
        <Command label="+ Add" />
        <Command label="Download role assignments" />
        {refreshCommand}
      </CommandBar>
      <p className="mb-3 text-[13px] text-[#334a68]">
        AcrPull lets an identity pull images. AcrPush lets it push and pull. Apps and workflows get only the role they need.
      </p>
      <DataTable
        variant="azure"
        label="Role assignments"
        rows={rows}
        rowKey={(row) => `${row.role}-${row.principal}`}
        columns={[
          { header: "Name", cell: (row) => row.principal, text: (row) => row.principal },
          { header: "Type", cell: (row) => row.type },
          { header: "Role", cell: (row) => row.role, text: (row) => row.role },
          { header: "Scope", cell: (row) => row.scope },
        ]}
      />
    </>
  );
}

function AccessKeys({ registry, onAdminUser }: { registry: Registry; onAdminUser: (enabled: boolean) => string | null }) {
  const creds = adminCredentials(registry);
  return (
    <>
      <CommandBar>{refreshCommand}</CommandBar>
      <Card>
        <dl className="grid gap-4 px-5 py-4 sm:grid-cols-2">
          <KeyValue label="Registry name">{registry.name}</KeyValue>
          <KeyValue label="Login server">
            <Mono>{registry.loginServer}</Mono>
          </KeyValue>
        </dl>
        <div className="space-y-3 border-t border-[#eef2f7] px-5 py-4">
          <Toggle label="Admin user" checked={registry.adminUserEnabled} onChange={(enabled) => onAdminUser(enabled)} />
          <p className="text-[12.5px] leading-5 text-[#536780]">
            The admin user is a single username and two passwords with full push and pull rights on every repository. Keep it off: Container Apps can pull with a managed identity and the AcrPull role instead, so there&apos;s no shared password to leak or rotate.
          </p>
          {registry.adminUserEnabled && (
            <>
              <Alert kind="warning">Admin user enabled. Anyone with one of these passwords can push and pull every image.</Alert>
              <dl className="grid gap-4 sm:grid-cols-3">
                <KeyValue label="Username">{creds.username}</KeyValue>
                <KeyValue label="password">
                  <Mono>{creds.password}</Mono>
                </KeyValue>
                <KeyValue label="password2">
                  <Mono>{creds.password2}</Mono>
                </KeyValue>
              </dl>
            </>
          )}
        </div>
      </Card>
    </>
  );
}

function Repositories({ registry, repo, go }: { registry: Registry; repo?: string; go: Go }) {
  const selected = repo ? registry.repositories.find((item) => item.name === repo) : undefined;
  if (selected) {
    return (
      <>
        <Breadcrumbs items={[{ label: "Repositories", onClick: () => go({ name: "acr", registry: registry.name, page: "repositories" }) }, { label: selected.name }]} />
        <h2 className="mb-3 font-[family-name:var(--font-inter)] text-[17px] font-bold">{selected.name}</h2>
        <CommandBar>
          {refreshCommand}
          <Command label="Delete" />
        </CommandBar>
        <DataTable
          variant="azure"
          label={`Tags in ${selected.name}`}
          rows={[...selected.tags].reverse()}
          rowKey={(row) => row.tag}
          columns={[
            { header: "Tag", cell: (row) => <Mono>{row.tag}</Mono>, text: (row) => row.tag },
            { header: "Digest", cell: (row) => <Mono>{row.digest.slice(0, 19)}…</Mono> },
            { header: "Last modified", cell: (row) => formatDate(row.pushedAt) },
            { header: "Pushed by", cell: (row) => row.pushedBy, text: (row) => row.pushedBy },
          ]}
        />
      </>
    );
  }
  return (
    <>
      <CommandBar>{refreshCommand}</CommandBar>
      <div className="mb-3">
        <Alert kind="info">
          A team member already pushed {registry.repositories[0]?.name}:{registry.repositories[0]?.tags[0]?.tag} to this registry (simulated). Images from workflow runs are tagged with the commit SHA.
        </Alert>
      </div>
      <DataTable
        variant="azure"
        label="Repositories"
        filterPlaceholder="Search to filter repositories..."
        rows={registry.repositories}
        rowKey={(row) => row.name}
        columns={[
          { header: "Repository", cell: (row) => <RowLink onClick={() => go({ name: "acr", registry: registry.name, page: "repositories", repo: row.name })}>{row.name}</RowLink>, text: (row) => row.name },
          { header: "Tags", cell: (row) => String(row.tags.length) },
          { header: "Last updated", cell: (row) => formatDate(row.tags[row.tags.length - 1].pushedAt) },
        ]}
      />
    </>
  );
}

/* ---------------------------------------------------------------------- */
/* Container Apps                                                         */
/* ---------------------------------------------------------------------- */

function AppListView({ sim, go }: { sim: CicdState; go: Go }) {
  return (
    <div>
      <Breadcrumbs items={[homeCrumb(go), { label: ACA_LABEL }]} />
      <PageHeading title={ACA_LABEL} description={SUBSCRIPTION} />
      <CommandBar>
        <Command label="+ Create" onClick={() => go({ name: "aca-create" })} />
        <Command label="Manage view" />
        {refreshCommand}
        <Command label="Export to CSV" />
      </CommandBar>
      <DataTable
        variant="azure"
        label="Container apps"
        filterPlaceholder="Filter for any field..."
        rows={sim.apps}
        rowKey={(row) => row.name}
        columns={[
          { header: "Name", cell: (row) => <RowLink onClick={() => go({ name: "aca", app: row.name, page: "overview" })}>{row.name}</RowLink>, text: (row) => row.name },
          { header: "Resource group", cell: (row) => row.resourceGroup },
          { header: "Location", cell: (row) => regionLabel(row.location) },
          { header: "Container Apps Environment", cell: (row) => row.environment, text: (row) => row.environment },
          { header: "Status", cell: () => <StatusIndicator tone="ok">Running</StatusIndicator> },
        ]}
        emptyTitle="No container apps to display"
        emptyBody="Run containerized apps and microservices without managing servers. Each change to the app creates a revision you can roll back to."
        emptyAction={
          <Button variant="primary" onClick={() => go({ name: "aca-create" })}>
            Create
          </Button>
        }
      />
    </div>
  );
}

type AppTab = "basics" | "container" | "bindings" | "ingress" | "tags" | "review";
const NEW_ENV = "__new__";

function AppCreateView({ sim, go, onCreate }: { sim: CicdState; go: Go; onCreate: (input: CreateAppInput) => string | null }) {
  const [input, setInput] = useState<CreateAppInput>(defaultCreateAppInput);
  const [tab, setTab] = useState<AppTab>("basics");
  const [visited, setVisited] = useState(false);
  const [envOpen, setEnvOpen] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const errors = validateCreateApp(sim, input);
  const valid = createAppValid(errors);
  const show = (error: string | null) => (visited || (error && error !== "The value must not be empty." && !error.startsWith("Select")) ? error : null);
  const update = (change: Partial<CreateAppInput>) => {
    setInput((current) => ({ ...current, ...change }));
    setSubmitError(null);
  };
  const registry = findRegistry(sim, input.registry);
  const repo = registry?.repositories.find((item) => item.name === input.image);
  const environments = sim.environments.filter((env) => env.location === input.region);
  const size = CPU_OPTIONS.find((item) => item.cpu === input.cpu) ?? CPU_OPTIONS[1];
  const imageText = input.useQuickstart ? QUICKSTART_IMAGE : registry && input.image && input.tag ? `${registry.loginServer}/${input.image}:${input.tag}` : "None";
  const tabs: Array<{ id: AppTab; label: string; enabled: boolean }> = [
    { id: "basics", label: "Basics", enabled: true },
    { id: "container", label: "Container", enabled: true },
    { id: "bindings", label: "Bindings", enabled: false },
    { id: "ingress", label: "Ingress", enabled: true },
    { id: "tags", label: "Tags", enabled: true },
    { id: "review", label: "Review + create", enabled: true },
  ];
  return (
    <>
      <AzureCreateWizard<AppTab>
        title="Create Container App"
        breadcrumbs={[homeCrumb(go), acaCrumb(go), { label: "Create Container App" }]}
        tabs={tabs}
        tab={tab}
        onTab={(next) => {
          if (next === "review") {
            setVisited(true);
          }
          setTab(next);
        }}
        valid={valid}
        onCreate={() => setSubmitError(onCreate(input))}
        onCancel={() => go({ name: "aca-list" })}
      >
        {tab === "basics" && (
          <>
            <p className="text-[13px] leading-6 text-[#334a68]">
              Azure Container Apps runs containers without servers to manage. It scales on HTTP traffic and keeps every change as a revision.
            </p>
            <ProjectDetails prefix="aca" resourceGroup={input.resourceGroup} onResourceGroup={(resourceGroup) => update({ resourceGroup })} error={visited ? errors.resourceGroup : null} />
            <FormSection title="Container app details">
              <Field id="aca-name" label="Container app name" error={show(errors.name)}>
                <TextInput
                  id="aca-name"
                  value={input.name}
                  onChange={(event) => update({ name: event.target.value })}
                  placeholder="ca-booking-web"
                  autoComplete="off"
                  spellCheck={false}
                  aria-invalid={Boolean(show(errors.name)) || undefined}
                />
              </Field>
              <RadioCards
                legend="Deployment source"
                name="aca-source"
                value="image"
                onChange={() => undefined}
                options={[
                  { value: "image", label: "Container image", description: "Deploy an image from a registry." },
                  { value: "code", label: "Source code or artifact", description: "Build from code in the portal.", disabled: true },
                ]}
              />
              <RegionSelect id="aca-region" label="Region" value={input.region} onChange={(region) => update({ region, environment: "", newEnvironment: null })} />
              <Field id="aca-env" label="Container Apps environment" description="Apps in the same environment share a virtual network and logging." error={show(errors.environment)}>
                <div className="flex gap-2">
                  <Select
                    id="aca-env"
                    value={input.newEnvironment ? NEW_ENV : input.environment}
                    onChange={(value) => (value === NEW_ENV ? undefined : update({ environment: value, newEnvironment: null }))}
                    options={[
                      { value: "", label: "Select an environment" },
                      ...environments.map((env) => ({ value: env.name, label: `${env.name} (${environmentTypeLabel(env.type)})` })),
                      ...(input.newEnvironment ? [{ value: NEW_ENV, label: `(new) ${input.newEnvironment.name}` }] : []),
                    ]}
                  />
                  <Button onClick={() => setEnvOpen(true)}>Create new</Button>
                </div>
              </Field>
            </FormSection>
          </>
        )}
        {tab === "container" && (
          <>
            <FormSection title="Container">
              <Checkbox
                label="Use quickstart image"
                description="A sample hello-world image from Microsoft. Uncheck it to deploy your own image."
                checked={input.useQuickstart}
                onChange={(useQuickstart) => update({ useQuickstart })}
              />
              {input.useQuickstart ? (
                <Alert kind="info">Image: {QUICKSTART_IMAGE}. It listens on port 80.</Alert>
              ) : (
                <>
                  <Field id="aca-container-name" label="Name" description="The container's name inside the app.">
                    <TextInput
                      id="aca-container-name"
                      value={input.containerName}
                      placeholder={input.name.trim() || "booking-web"}
                      onChange={(event) => update({ containerName: event.target.value })}
                      autoComplete="off"
                    />
                  </Field>
                  <RadioCards
                    legend="Image source"
                    name="aca-image-source"
                    value="acr"
                    onChange={() => undefined}
                    options={[
                      { value: "acr", label: "Azure Container Registry" },
                      { value: "dockerhub", label: "Docker Hub or other registries", disabled: true },
                    ]}
                  />
                  <Field id="aca-registry" label="Registry" error={show(errors.registry)}>
                    <Select
                      id="aca-registry"
                      value={input.registry}
                      onChange={(value) => update({ registry: value, image: "", tag: "" })}
                      options={[{ value: "", label: "Select a registry" }, ...sim.registries.map((item) => ({ value: item.name, label: item.loginServer }))]}
                    />
                  </Field>
                  <Field id="aca-image" label="Image" error={show(errors.image)}>
                    <Select
                      id="aca-image"
                      value={input.image}
                      disabled={!registry}
                      onChange={(value) => update({ image: value, tag: "" })}
                      options={[{ value: "", label: "Select an image" }, ...(registry?.repositories ?? []).map((item) => ({ value: item.name, label: item.name }))]}
                    />
                  </Field>
                  <Field id="aca-tag" label="Image tag" error={show(errors.tag)}>
                    <Select
                      id="aca-tag"
                      value={input.tag}
                      disabled={!repo}
                      onChange={(tag) => update({ tag })}
                      options={[{ value: "", label: "Select a tag" }, ...(repo?.tags ?? []).map((item) => ({ value: item.tag, label: displayTag(item.tag) }))]}
                    />
                  </Field>
                  <RadioCards<RegistryAuth>
                    legend="Authentication type"
                    name="aca-auth"
                    value={input.auth}
                    onChange={(auth) => update({ auth })}
                    options={[
                      { value: "identity", label: "Managed identity", description: "The app signs in to the registry with its own identity. No password is stored." },
                      { value: "admin", label: "Admin credentials", description: "Uses the registry's admin username and password, saved as a secret in the app." },
                    ]}
                  />
                  {input.auth === "identity" ? (
                    <Field id="aca-identity" label="Managed identity" description={registry ? `The AcrPull role on ${registry.name} is assigned to this identity when the app is created.` : undefined}>
                      <Select id="aca-identity" value="system" onChange={() => undefined} options={[{ value: "system", label: "System-assigned identity" }]} />
                    </Field>
                  ) : (
                    errors.auth && <Alert kind="error">{errors.auth}</Alert>
                  )}
                </>
              )}
            </FormSection>
            <FormSection title="Container resource allocation">
              <Field id="aca-cpu" label="CPU and Memory">
                <Select id="aca-cpu" value={size.cpu} onChange={(cpu) => update({ cpu })} options={CPU_OPTIONS.map((item) => ({ value: item.cpu, label: cpuLabel(item.cpu, item.memory) }))} />
              </Field>
            </FormSection>
          </>
        )}
        {tab === "ingress" && (
          <FormSection title="Application ingress settings" description="Ingress gives the app an HTTPS endpoint and sends requests to the port your container listens on.">
            <Checkbox label="Ingress" description="Enabled" checked={input.ingressEnabled} onChange={(ingressEnabled) => update({ ingressEnabled })} />
            {input.ingressEnabled && (
              <>
                <RadioCards<IngressTraffic | "vnet">
                  legend="Ingress traffic"
                  name="aca-traffic"
                  value={input.ingressTraffic}
                  onChange={(ingressTraffic) => update({ ingressTraffic: ingressTraffic as IngressTraffic })}
                  columns={1}
                  options={[
                    { value: "environment", label: "Limited to Container Apps Environment", description: "Only other apps in the same environment can call it." },
                    { value: "vnet", label: "Limited to VNet", description: "Needs a custom virtual network.", disabled: true },
                    { value: "anywhere", label: "Accepting traffic from anywhere", description: "The app gets a public URL." },
                  ]}
                />
                <KeyValue label="Ingress type">HTTP</KeyValue>
                <Checkbox label="Insecure connections" description="Allowed (plain HTTP on port 80 isn't redirected to HTTPS)" checked={input.insecure} onChange={(insecure) => update({ insecure })} />
                <Field id="aca-port" label="Target port" description="The port your container listens on." error={show(errors.targetPort)}>
                  <TextInput id="aca-port" inputMode="numeric" value={input.targetPort} onChange={(event) => update({ targetPort: event.target.value })} />
                </Field>
              </>
            )}
          </FormSection>
        )}
        {tab === "tags" && <TagsEditor tags={input.tags} onChange={(tags) => update({ tags })} />}
        {tab === "review" && (
          <>
            <ReviewErrors
              errors={[
                ["Basics > Resource group", errors.resourceGroup],
                ["Basics > Container app name", errors.name],
                ["Basics > Container Apps environment", errors.environment],
                ["Container > Registry", errors.registry],
                ["Container > Image", errors.image],
                ["Container > Image tag", errors.tag],
                ["Container > Authentication type", errors.auth],
                ["Ingress > Target port", errors.targetPort],
              ]}
            />
            <ReviewSection
              title="Basics"
              items={[
                ["Subscription", SUBSCRIPTION],
                ["Resource group", input.resourceGroup || "None"],
                ["Container app name", input.name.trim() || "None"],
                ["Region", regionLabel(input.region)],
                [
                  "Container Apps environment",
                  input.newEnvironment ? `(new) ${input.newEnvironment.name} (${environmentTypeLabel(input.newEnvironment.type)})` : input.environment || "None",
                ],
              ]}
            />
            <ReviewSection
              title="Container"
              items={[
                ["Image", <Mono key="image">{imageText}</Mono>],
                ["Registry authentication", input.useQuickstart ? "None (public image)" : input.auth === "identity" ? "Managed identity (system-assigned, AcrPull)" : "Admin credentials"],
                ["CPU and Memory", cpuLabel(size.cpu, size.memory)],
              ]}
            />
            <ReviewSection
              title="Ingress"
              items={[
                ["Ingress", input.ingressEnabled ? "Enabled" : "Disabled"],
                ["Ingress traffic", input.ingressEnabled ? (input.ingressTraffic === "anywhere" ? "Accepting traffic from anywhere" : "Limited to Container Apps Environment") : "None"],
                ["Target port", input.ingressEnabled ? input.targetPort : "None"],
                ["Tags", tagsText(input.tags)],
              ]}
            />
            {submitError && <Alert kind="error">{submitError}</Alert>}
          </>
        )}
      </AzureCreateWizard>
      {envOpen && (
        <EnvironmentModal
          sim={sim}
          onClose={() => setEnvOpen(false)}
          onCreate={(name, type) => {
            update({ newEnvironment: { name, type }, environment: "" });
            setEnvOpen(false);
          }}
        />
      )}
    </>
  );
}

function EnvironmentModal({ sim, onClose, onCreate }: { sim: CicdState; onClose: () => void; onCreate: (name: string, type: EnvironmentType) => void }) {
  const [name, setName] = useState("");
  const [type, setType] = useState<EnvironmentType>("consumption");
  const [error, setError] = useState<string | null>(null);
  return (
    <Modal
      title="Create Container Apps environment"
      side
      onClose={onClose}
      footer={
        <>
          <Button
            variant="primary"
            onClick={() => {
              const problem = validateEnvironmentName(sim, name);
              setError(problem);
              if (!problem) {
                onCreate(name.trim(), type);
              }
            }}
          >
            Create
          </Button>
          <Button onClick={onClose}>Cancel</Button>
        </>
      }
    >
      <div className="space-y-4">
        <Field id="env-name" label="Environment name" error={error}>
          <TextInput id="env-name" value={name} placeholder="cae-booking" onChange={(event) => setName(event.target.value)} autoComplete="off" spellCheck={false} />
        </Field>
        <RadioCards<EnvironmentType>
          legend="Environment type"
          name="env-type"
          value={type}
          onChange={setType}
          columns={1}
          options={[
            { value: "consumption", label: "Consumption only", description: "Serverless: pay per second of CPU and memory your replicas use. Good for web apps with changing traffic." },
            { value: "workload-profiles", label: "Workload profiles", description: "A Consumption profile plus dedicated profiles for apps that need reserved hardware." },
          ]}
        />
        <KeyValue label="Zone redundancy">Disabled</KeyValue>
      </div>
    </Modal>
  );
}

const APP_PAGE_LABEL: Record<AppPage, string | null> = {
  overview: null,
  activity: "Activity log",
  revisions: "Revisions and replicas",
  containers: "Containers",
  scale: "Scale",
  ingress: "Ingress",
  identity: "Identity",
  cd: "Continuous deployment",
};

interface AppActions {
  onDelete: () => void;
  onIngress: (input: { enabled: boolean; traffic: IngressTraffic; targetPort: string; insecure: boolean }) => string | null;
  onScale: (input: { min: string; max: string }) => string | null;
  onSignIn: () => void;
  onConnect: (input: CdInput) => string | null;
  onDisconnect: () => string | null;
  onCommit: (text: string, message: string) => string | null;
  onPush: (change: CodeChange) => string | null;
}

function AppView({ sim, app, page, go, ...actions }: { sim: CicdState; app: ContainerApp; page: AppPage; go: Go } & AppActions) {
  return (
    <div>
      <ResourceHeader
        title={pageTitle(app.name, APP_PAGE_LABEL[page])}
        subtitle="Container App"
        crumbs={[homeCrumb(go), acaCrumb(go), { label: app.name }]}
        icon={<ServerGlyph width={20} height={20} />}
      />
      {page === "overview" && <AppOverview sim={sim} app={app} go={go} onDelete={actions.onDelete} />}
      {page === "activity" && <ActivityLog sim={sim} resource={app.name} />}
      {page === "revisions" && <RevisionsPage app={app} />}
      {page === "containers" && <ContainersPage sim={sim} app={app} />}
      {page === "scale" && <ScalePage app={app} onSave={actions.onScale} />}
      {page === "ingress" && <IngressPage sim={sim} app={app} onSave={actions.onIngress} />}
      {page === "identity" && <IdentityPage sim={sim} app={app} />}
      {page === "cd" && <ContinuousDeploymentPage sim={sim} app={app} go={go} {...actions} />}
    </div>
  );
}

function FailingRevisionAlert({ app }: { app: ContainerApp }) {
  const current = activeRevision(app);
  const health = current ? revisionHealth(app, current) : null;
  if (!current || !health?.message) {
    return null;
  }
  return (
    <div className="mb-4">
      <Alert kind="error" title={`Revision ${current.name} is not running`}>
        {health.message}
      </Alert>
    </div>
  );
}

function AppOverview({ sim, app, go, onDelete }: { sim: CicdState; app: ContainerApp; go: Go; onDelete: () => void }) {
  const env = findEnvironment(sim, app.environment);
  const current = activeRevision(app);
  return (
    <>
      <CommandBar>
        {refreshCommand}
        <Command label="Start" />
        <Command label="Stop" />
        <Command label="Delete" icon={<TrashIcon width={14} height={14} />} onClick={onDelete} />
      </CommandBar>
      <FailingRevisionAlert app={app} />
      <DetailsCard
        title="Essentials"
        items={[
          { label: "Resource group", value: app.resourceGroup },
          { label: "Status", value: <StatusIndicator tone="ok">Running</StatusIndicator> },
          { label: "Location", value: regionLabel(app.location) },
          { label: "Subscription", value: SUBSCRIPTION },
          { label: "Subscription ID", value: SUBSCRIPTION_ID },
          { label: "Application Url", value: app.ingress.enabled && app.ingress.traffic === "anywhere" ? <Mono>{appUrl(sim, app)}</Mono> : "None (no external ingress)" },
          { label: "Container Apps Environment", value: env ? `${env.name} (${environmentTypeLabel(env.type)})` : app.environment },
          { label: "Revision mode", value: "Single" },
          {
            label: "Latest revision",
            value: current ? (
              <RowLink onClick={() => go({ name: "aca", app: app.name, page: "revisions" })}>{current.name}</RowLink>
            ) : (
              "None"
            ),
          },
          { label: "Image", value: <Mono>{app.container.image}</Mono> },
          { label: "Continuous deployment", value: app.cd ? `${app.cd.org}/${app.cd.repo} (${app.cd.branch})` : "Not set up" },
          { label: "Tags", value: tagsText(app.tags) },
        ]}
      />
    </>
  );
}

function TrafficSplit({ app }: { app: ContainerApp }) {
  const active = app.revisions.filter((rev) => rev.active && rev.traffic > 0);
  return (
    <Card title="Traffic split" description="Single revision mode: the newest healthy revision always gets 100% of traffic. Multiple revision mode lets you split traffic for blue-green or canary releases." className="mb-4">
      <div className="border-t border-[#eef2f7] px-5 py-4">
        <div role="img" aria-label={`Traffic: ${active.map((rev) => `${rev.name} ${rev.traffic}%`).join(", ") || "none"}`} className="flex h-6 overflow-hidden rounded-full bg-[#eef2f7]">
          {active.map((rev) => (
            <div key={rev.name} style={{ width: `${rev.traffic}%` }} className="grid place-items-center bg-[#2453d4] text-[11px] font-semibold text-white">
              {rev.traffic}%
            </div>
          ))}
        </div>
        <ul className="mt-2 space-y-0.5 text-[12.5px] text-[#334a68]">
          {active.map((rev) => (
            <li key={rev.name}>
              <span className="font-mono">{rev.name}</span>: {rev.traffic}%
            </li>
          ))}
        </ul>
      </div>
    </Card>
  );
}

function RevisionsPage({ app }: { app: ContainerApp }) {
  const [tab, setTab] = useState<"active" | "inactive">("active");
  const rows = [...app.revisions].reverse().filter((rev) => (tab === "active" ? rev.active : !rev.active));
  const statusTone = (status: string) => (status === "Running" ? "ok" : status === "Failed" ? "error" : "stopped");
  return (
    <>
      <CommandBar>
        <Command label="Create new revision" />
        <Command label="Choose revision mode" />
        {refreshCommand}
      </CommandBar>
      <p className="mb-3 text-[13px] text-[#334a68]">
        Revision mode: <span className="font-semibold">Single</span>. A revision is a snapshot of the app&apos;s image and scale settings. Each deploy creates a new one and the old one is deactivated.
      </p>
      <FailingRevisionAlert app={app} />
      <TrafficSplit app={app} />
      <Tabs
        label="Revisions"
        tabs={[
          { id: "active", label: "Active revisions" },
          { id: "inactive", label: "Inactive revisions" },
        ]}
        active={tab}
        onChange={setTab}
      />
      <DataTable
        variant="azure"
        label={tab === "active" ? "Active revisions" : "Inactive revisions"}
        rows={rows}
        rowKey={(row) => row.name}
        minWidth={820}
        columns={[
          { header: "Name", cell: (row) => <Mono>{row.name}</Mono>, text: (row) => row.name },
          { header: "Date created", cell: (row) => formatDate(row.createdAt) },
          {
            header: "Running status",
            cell: (row) => {
              const health = revisionHealth(app, row);
              return <StatusIndicator tone={statusTone(health.status)}>{health.status}</StatusIndicator>;
            },
          },
          { header: "Traffic", cell: (row) => `${row.traffic}%` },
          { header: "Replicas", cell: (row) => String(revisionHealth(app, row).replicas) },
          { header: "Image tag", cell: (row) => <Mono>{displayTag(imageTag(row.image))}</Mono> },
          {
            header: "Created by",
            cell: (row) => (
              <span>
                {row.createdBy}
                {row.failingTests && (
                  <span className="ml-1.5">
                    <StatusPill tone="warn">Tests failed</StatusPill>
                  </span>
                )}
              </span>
            ),
          },
        ]}
        emptyTitle={tab === "active" ? "No active revisions" : "No inactive revisions"}
        emptyBody={tab === "inactive" ? "Older revisions show up here after a new one replaces them." : undefined}
      />
    </>
  );
}

function ContainersPage({ sim, app }: { sim: CicdState; app: ContainerApp }) {
  const registry = findRegistryByServer(sim, app.container.registryServer);
  return (
    <>
      <CommandBar>
        <Command label="Edit and deploy" />
        {refreshCommand}
      </CommandBar>
      <DetailsCard
        title={app.container.name}
        columns={2}
        items={[
          { label: "Image source", value: registry ? "Azure Container Registry" : "Docker Hub or other registries" },
          { label: "Registry", value: registry?.loginServer ?? "mcr.microsoft.com" },
          { label: "Image", value: imageRepository(app.container.image) },
          { label: "Image tag", value: <Mono>{displayTag(imageTag(app.container.image))}</Mono> },
          {
            label: "Authentication",
            value: app.container.auth === "identity" ? "Managed identity (system-assigned)" : app.container.auth === "admin" ? "Admin credentials (secret)" : "None (public image)",
          },
          { label: "CPU and Memory", value: cpuLabel(app.container.cpu, app.container.memory) },
          { label: "Listening port", value: app.quickstart ? "80" : "8080 (from the image's EXPOSE 8080)" },
        ]}
      />
    </>
  );
}

function ScalePage({ app, onSave }: { app: ContainerApp; onSave: (input: { min: string; max: string }) => string | null }) {
  const [min, setMin] = useState(String(app.scale.min));
  const [max, setMax] = useState(String(app.scale.max));
  const [error, setError] = useState<string | null>(null);
  return (
    <>
      <p className="mb-4 max-w-3xl text-[13px] leading-6 text-[#334a68]">
        Scale settings are part of the revision, so saving them creates a new revision. With min replicas 0, the app scales to zero when idle and the next request waits for a cold start.
      </p>
      <Card title="Scale rule setting">
        <div className="grid gap-4 border-t border-[#eef2f7] px-5 py-4 sm:grid-cols-2">
          <Field id="scale-min" label="Min replicas">
            <TextInput id="scale-min" inputMode="numeric" value={min} onChange={(event) => setMin(event.target.value)} />
          </Field>
          <Field id="scale-max" label="Max replicas">
            <TextInput id="scale-max" inputMode="numeric" value={max} onChange={(event) => setMax(event.target.value)} />
          </Field>
        </div>
        <div className="border-t border-[#eef2f7] px-5 py-4">
          <DataTable
            variant="azure"
            label="Scale rules"
            rows={[{ name: "http-scaler", type: "HTTP scaling", detail: "10 concurrent requests per replica" }]}
            rowKey={(row) => row.name}
            columns={[
              { header: "Scale rule name", cell: (row) => row.name },
              { header: "Type", cell: (row) => row.type },
              { header: "Rule", cell: (row) => row.detail },
            ]}
          />
        </div>
      </Card>
      {error && (
        <div className="mt-4">
          <Alert kind="error">{error}</Alert>
        </div>
      )}
      <div className="mt-4">
        <Button variant="primary" onClick={() => setError(onSave({ min, max }))}>
          Save as a new revision
        </Button>
      </div>
    </>
  );
}

function IngressPage({ sim, app, onSave }: { sim: CicdState; app: ContainerApp; onSave: (input: { enabled: boolean; traffic: IngressTraffic; targetPort: string; insecure: boolean }) => string | null }) {
  const [enabled, setEnabled] = useState(app.ingress.enabled);
  const [traffic, setTraffic] = useState<IngressTraffic>(app.ingress.traffic);
  const [port, setPort] = useState(String(app.ingress.targetPort));
  const [insecure, setInsecure] = useState(app.ingress.insecure);
  const [error, setError] = useState<string | null>(null);
  return (
    <>
      <FailingRevisionAlert app={app} />
      <Card>
        <div className="space-y-5 px-5 py-5">
          <Checkbox label="Ingress" description="Enabled" checked={enabled} onChange={setEnabled} />
          {enabled && (
            <>
              <RadioCards<IngressTraffic | "vnet">
                legend="Ingress traffic"
                name="ingress-traffic"
                value={traffic}
                onChange={(value) => setTraffic(value as IngressTraffic)}
                columns={1}
                options={[
                  { value: "environment", label: "Limited to Container Apps Environment", description: "Only other apps in the same environment can call it." },
                  { value: "vnet", label: "Limited to VNet", description: "Needs a custom virtual network.", disabled: true },
                  { value: "anywhere", label: "Accepting traffic from anywhere", description: "The app gets a public URL." },
                ]}
              />
              <KeyValue label="Ingress type">HTTP</KeyValue>
              <Checkbox label="Insecure connections" description="Allowed (plain HTTP on port 80 isn't redirected to HTTPS)" checked={insecure} onChange={setInsecure} />
              <Field id="ingress-port" label="Target port" description="The port your container listens on.">
                <TextInput id="ingress-port" inputMode="numeric" value={port} onChange={(event) => setPort(event.target.value)} />
              </Field>
              <KeyValue label="Application Url">{traffic === "anywhere" ? <Mono>{appUrl(sim, app)}</Mono> : "Internal only"}</KeyValue>
            </>
          )}
        </div>
      </Card>
      {error && (
        <div className="mt-4">
          <Alert kind="error">{error}</Alert>
        </div>
      )}
      <div className="mt-4 flex gap-2">
        <Button variant="primary" onClick={() => setError(onSave({ enabled, traffic, targetPort: port, insecure }))}>
          Save
        </Button>
      </div>
    </>
  );
}

function IdentityPage({ sim, app }: { sim: CicdState; app: ContainerApp }) {
  const registry = findRegistryByServer(sim, app.container.registryServer);
  const roles = registry && app.container.auth === "identity" ? [{ role: "AcrPull", scope: registry.name }] : [];
  return (
    <>
      <Tabs
        label="Identity"
        tabs={[
          { id: "system", label: "System assigned" },
          { id: "user", label: "User assigned", disabled: true },
        ]}
        active="system"
        onChange={() => undefined}
      />
      <Card>
        <dl className="grid gap-4 px-5 py-4 sm:grid-cols-2">
          <KeyValue label="Status">On</KeyValue>
          <KeyValue label="Object (principal) ID">
            <Mono>{app.principalId}</Mono>
          </KeyValue>
        </dl>
      </Card>
      <h2 className="mb-2 mt-5 font-[family-name:var(--font-inter)] text-[15px] font-bold">Azure role assignments</h2>
      <DataTable
        variant="azure"
        label="Azure role assignments"
        rows={roles}
        rowKey={(row) => row.role}
        columns={[
          { header: "Role", cell: (row) => row.role },
          { header: "Resource", cell: (row) => row.scope },
          { header: "Resource type", cell: () => "Container registry" },
        ]}
        emptyTitle="No role assignments"
        emptyBody="This identity has no roles yet."
      />
    </>
  );
}

/* ---------------------------------------------------------------------- */
/* Continuous deployment and GitHub Actions (simulated)                   */
/* ---------------------------------------------------------------------- */

function ContinuousDeploymentPage({ sim, app, go, ...actions }: { sim: CicdState; app: ContainerApp; go: Go } & AppActions) {
  const [editing, setEditing] = useState(false);
  const [pushing, setPushing] = useState(false);
  const cd = app.cd;
  if (!cd) {
    return <CdSetupForm sim={sim} app={app} onSignIn={actions.onSignIn} onConnect={actions.onConnect} />;
  }
  if (editing && sim.workflow) {
    return (
      <WorkflowEditor
        path={sim.workflow.path}
        initial={sim.workflow.text}
        onCancel={() => setEditing(false)}
        onCommit={(text, message) => {
          const error = actions.onCommit(text, message);
          if (!error) {
            setEditing(false);
          }
          return error;
        }}
      />
    );
  }
  const registry = findRegistry(sim, cd.registry);
  return (
    <>
      <CommandBar>
        <Command label="Edit workflow" onClick={() => setEditing(true)} />
        <Command label="Disconnect" onClick={() => actions.onDisconnect()} />
        {refreshCommand}
      </CommandBar>
      <DetailsCard
        title="GitHub Actions settings"
        items={[
          { label: "Repository", value: `${cd.org}/${cd.repo}` },
          { label: "Branch", value: cd.branch },
          { label: "Workflow file", value: <Mono>{cd.workflowPath}</Mono> },
          { label: "Dockerfile location", value: <Mono>{cd.dockerfile}</Mono> },
          { label: "Registry", value: registry?.loginServer ?? cd.registry },
          { label: "Image", value: cd.image },
          { label: "Authentication type", value: cd.auth === "identity" ? "User-assigned identity (OpenID Connect)" : "Service principal (client secret)" },
          { label: cd.auth === "identity" ? "Identity" : "Service principal", value: cd.principalName },
          { label: "Repository secrets", value: <Mono>{cd.secrets.join(", ")}</Mono> },
          { label: "Tenant ID", value: <Mono>{TENANT_ID}</Mono> },
        ]}
      />
      {cd.auth === "identity" ? (
        <div className="mb-4">
          <Alert kind="info">
            The workflow signs in with OpenID Connect: GitHub issues a short-lived token for <span className="font-mono">{federatedSubject(cd)}</span>, and the federated credential on {cd.principalName} trusts only that subject. No password is stored in GitHub. The identity has AcrPush on the registry and Contributor on {app.name}.
          </Alert>
        </div>
      ) : (
        <div className="mb-4">
          <Alert kind="warning">
            The workflow signs in with a service principal secret stored in {cd.secrets[0]}. It works, but the secret expires and anyone who reads it can sign in as {cd.principalName}. User-assigned identity with OpenID Connect avoids storing a secret: Disconnect and set it up again to switch.
          </Alert>
        </div>
      )}
      <GitHubActionsPanel sim={sim} onPush={() => setPushing(true)} />
      {pushing && <PushCommitModal sim={sim} onClose={() => setPushing(false)} onPush={actions.onPush} />}
      <p className="mt-4 text-[12.5px] text-[#536780]">
        New revisions show up on{" "}
        <button type="button" className="font-semibold text-[#2453d4] hover:underline" onClick={() => go({ name: "aca", app: app.name, page: "revisions" })}>
          Revisions and replicas
        </button>
        .
      </p>
    </>
  );
}

function CdSetupForm({ sim, app, onSignIn, onConnect }: { sim: CicdState; app: ContainerApp; onSignIn: () => void; onConnect: (input: CdInput) => string | null }) {
  const [input, setInput] = useState<CdInput>(() => defaultCdInput(sim));
  const [tried, setTried] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const errors = validateCd(sim, input);
  const show = (value: string | null) => (tried ? value : null);
  const update = (change: Partial<CdInput>) => {
    setInput((current) => ({ ...current, ...change }));
    setError(null);
  };
  return (
    <>
      <p className="mb-2 max-w-3xl text-[13px] leading-6 text-[#334a68]">
        Continuous deployment adds a GitHub Actions workflow to your repository. On every push it builds the image with your Dockerfile, pushes it to your registry and deploys it to {app.name} as a new revision.
      </p>
      <FormSection title="GitHub">
        {sim.githubAccount ? (
          <>
            <p className="text-[13px] text-[#334a68]">
              Signed in as <span className="font-semibold">{sim.githubAccount}</span> (simulated).
            </p>
            <Field id="cd-org" label="Organization" error={show(errors.org)}>
              <Select id="cd-org" value={input.org} onChange={(org) => update({ org, repo: "", branch: "" })} options={[{ value: "", label: "Select an organization" }, { value: GITHUB_ORG, label: GITHUB_ORG }]} />
            </Field>
            <Field id="cd-repo" label="Repository" error={show(errors.repo)}>
              <Select
                id="cd-repo"
                value={input.repo}
                disabled={!input.org}
                onChange={(repo) => update({ repo, branch: "" })}
                options={[{ value: "", label: "Select a repository" }, { value: GITHUB_REPO, label: GITHUB_REPO }]}
              />
            </Field>
            <Field id="cd-branch" label="Branch" error={show(errors.branch)}>
              <Select
                id="cd-branch"
                value={input.branch}
                disabled={!input.repo}
                onChange={(branch) => update({ branch })}
                options={[{ value: "", label: "Select a branch" }, ...GITHUB_BRANCHES.map((branch) => ({ value: branch, label: branch }))]}
              />
            </Field>
          </>
        ) : (
          <>
            <p className="text-[13px] text-[#334a68]">Azure needs access to your GitHub account to add the workflow file and the secrets it uses.</p>
            <div>
              <Button variant="primary" onClick={onSignIn}>
                Sign in with GitHub (simulated)
              </Button>
            </div>
            {show(errors.github) && <Alert kind="error">{errors.github}</Alert>}
          </>
        )}
      </FormSection>
      <FormSection title="Repository configuration">
        <Field id="cd-dockerfile" label="Dockerfile location" description="Path from the root of the repository." error={show(errors.dockerfile)}>
          <TextInput id="cd-dockerfile" value={input.dockerfile} onChange={(event) => update({ dockerfile: event.target.value })} autoComplete="off" spellCheck={false} />
        </Field>
      </FormSection>
      <FormSection title="Registry settings">
        <RadioCards
          legend="Repository source"
          name="cd-source"
          value="acr"
          onChange={() => undefined}
          options={[
            { value: "acr", label: "Azure Container Registry" },
            { value: "dockerhub", label: "Docker Hub or other registries", disabled: true },
          ]}
        />
        <Field id="cd-registry" label="Registry" error={show(errors.registry)}>
          <Select id="cd-registry" value={input.registry} onChange={(registry) => update({ registry })} options={[{ value: "", label: "Select a registry" }, ...sim.registries.map((item) => ({ value: item.name, label: item.loginServer }))]} />
        </Field>
        <Field id="cd-image" label="Image" description="Each run tags the image with the commit SHA." error={show(errors.image)}>
          <TextInput id="cd-image" value={input.image} onChange={(event) => update({ image: event.target.value })} autoComplete="off" spellCheck={false} />
        </Field>
      </FormSection>
      <FormSection title="Azure access" description="How the workflow signs in to Azure to push the image and update the app.">
        <RadioCards<CdAuth>
          legend="Authentication type"
          name="cd-auth"
          value={input.auth}
          onChange={(auth) => update({ auth })}
          columns={1}
          options={[
            {
              value: "identity",
              label: "User-assigned identity",
              badge: "Recommended",
              description: `Creates id-${app.name} with a federated credential for ${input.org || GITHUB_ORG}/${input.repo || GITHUB_REPO} on ${input.branch || "main"}. The workflow signs in with OpenID Connect, so no secret is stored in GitHub.`,
            },
            {
              value: "sp",
              label: "Service principal",
              description: "Creates a service principal and stores its client secret as a repository secret. The secret expires and must be rotated.",
            },
          ]}
        />
      </FormSection>
      {error && !Object.values(errors).includes(error) && (
        <div className="mt-4">
          <Alert kind="error">{error}</Alert>
        </div>
      )}
      <div className="mt-4">
        <Button
          variant="primary"
          onClick={() => {
            setTried(true);
            setError(onConnect(input));
          }}
        >
          Start continuous deployment
        </Button>
      </div>
    </>
  );
}

function WorkflowEditor({ path, initial, onCancel, onCommit }: { path: string; initial: string; onCancel: () => void; onCommit: (text: string, message: string) => string | null }) {
  const fileName = path.slice(path.lastIndexOf("/") + 1);
  const [text, setText] = useState(initial);
  const [message, setMessage] = useState(`Update ${fileName}`);
  const [error, setError] = useState<string | null>(null);
  const { parse, checks } = gateChecks(text);
  return (
    <>
      <h2 className="mb-1 font-[family-name:var(--font-inter)] text-[17px] font-bold">Edit workflow</h2>
      <p className="mb-3 max-w-3xl text-[13px] leading-6 text-[#334a68]">
        You&apos;re editing the workflow file in {GITHUB_ORG}/{GITHUB_REPO} (simulated). Jobs run in parallel on fresh runners unless a job lists the jobs it waits for under needs:.
      </p>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_280px]">
        <div className="space-y-3">
          <Field id="workflow-text" label={path}>
            <textarea
              id="workflow-text"
              className={textareaClass}
              rows={34}
              spellCheck={false}
              value={text}
              onChange={(event) => {
                setText(event.target.value);
                setError(null);
              }}
            />
          </Field>
          <Field id="workflow-message" label="Commit message">
            <TextInput id="workflow-message" value={message} onChange={(event) => setMessage(event.target.value)} />
          </Field>
          {error && <Alert kind="error">{error}</Alert>}
          <div className="flex flex-wrap gap-2">
            <Button variant="primary" onClick={() => setError(onCommit(text, message))}>
              Commit changes (simulated)
            </Button>
            <Button onClick={onCancel}>Cancel</Button>
          </div>
        </div>
        <Card title="Test gate checklist (lab helper)" headingLevel={3}>
          <ul aria-label="Test gate checklist" className="space-y-1.5 border-t border-[#eef2f7] px-5 py-4 text-[12.5px] leading-5">
            {checks.map((check) => (
              <li key={check.label} className={`flex items-start gap-2 ${check.ok ? "text-[#007048]" : "text-[#536780]"}`}>
                <span aria-hidden="true">{check.ok ? "✓" : "○"}</span>
                <span>
                  {check.label}
                  <span className="sr-only">{check.ok ? " (done)" : " (to do)"}</span>
                </span>
              </li>
            ))}
          </ul>
          {!parse.ok && <p className="border-t border-[#eef2f7] px-5 py-3 text-[12.5px] leading-5 text-[#b52b3a]">{parse.error}</p>}
          <div className="border-t border-[#eef2f7] px-5 py-3 text-[12px] leading-5 text-[#536780]">
            <p className="font-semibold text-[#334a68]">Shape of a job</p>
            <pre className="mt-1 whitespace-pre font-mono text-[11.5px] text-[#142d4e]">{"  test:\n    runs-on: ubuntu-latest\n    steps:\n      - uses: actions/checkout@v4\n      - run: npm ci\n      - run: npm test"}</pre>
          </div>
        </Card>
      </div>
    </>
  );
}

function PushCommitModal({ sim, onClose, onPush }: { sim: CicdState; onClose: () => void; onPush: (change: CodeChange) => string | null }) {
  const [change, setChange] = useState<CodeChange>(sim.testsPass ? "break" : "fix");
  const [error, setError] = useState<string | null>(null);
  return (
    <Modal
      title="Push a commit (simulated)"
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button
            variant="primary"
            onClick={() => {
              const problem = onPush(change);
              setError(problem);
              if (!problem) {
                onClose();
              }
            }}
          >
            Push to main
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        <p className="text-[13px] leading-6 text-[#334a68]">
          Pick a change a teammate is shipping to {GITHUB_ORG}/{GITHUB_REPO}. Pushing it to main starts the workflow.
        </p>
        <RadioCards<CodeChange>
          legend="Change"
          name="push-change"
          value={change}
          onChange={(value) => {
            setChange(value);
            setError(null);
          }}
          columns={1}
          options={CODE_CHANGES.map((item) => ({ value: item.value, label: item.label, description: item.detail }))}
        />
        {error && <Alert kind="error">{error}</Alert>}
      </div>
    </Modal>
  );
}

const runTone = (status: RunStatus) => (status === "success" ? "ok" : status === "failure" ? "error" : "stopped");
const runLabel = (status: RunStatus) => (status === "success" ? "Success" : status === "failure" ? "Failure" : "Skipped");
const duration = (seconds: number) => (seconds >= 60 ? `${Math.floor(seconds / 60)}m ${seconds % 60}s` : `${seconds}s`);
const runSeconds = (run: WorkflowRun) => run.jobs.reduce((sum, job) => sum + job.seconds, 0);

function GitHubActionsPanel({ sim, onPush }: { sim: CicdState; onPush: () => void }) {
  const [tab, setTab] = useState<"runs" | "file">("runs");
  const [selected, setSelected] = useState<number | null>(null);
  const [seenRuns, setSeenRuns] = useState(sim.runs.length);
  if (seenRuns !== sim.runs.length) {
    // A new run started: show it.
    setSeenRuns(sim.runs.length);
    setSelected(null);
  }
  const latest = sim.runs[sim.runs.length - 1];
  const shown = selected !== null ? sim.runs.find((run) => run.number === selected) : latest;
  const branch = sim.apps.find((app) => app.cd)?.cd?.branch ?? "main";
  return (
    <Card
      title="GitHub Actions (simulated)"
      description={
        <>
          Repository {GITHUB_ORG}/{GITHUB_REPO} · Branch {branch} · Tests {sim.testsPass ? "passing on main" : "failing on main"}
        </>
      }
      actions={
        <Button variant="primary" onClick={onPush}>
          Push a commit (simulated)
        </Button>
      }
    >
      <div className="border-t border-[#eef2f7] px-5 pt-3">
        <Tabs
          label="GitHub Actions"
          tabs={[
            { id: "runs", label: "Workflow runs" },
            { id: "file", label: "Workflow file" },
          ]}
          active={tab}
          onChange={setTab}
        />
        {tab === "runs" && (
          <div className="pb-4">
            <DataTable
              variant="azure"
              label="Workflow runs"
              rows={[...sim.runs].reverse()}
              rowKey={(row) => String(row.number)}
              minWidth={700}
              columns={[
                {
                  header: "Run",
                  cell: (row) => (
                    <RowLink onClick={() => setSelected(row.number)}>
                      #{row.number} {row.title}
                    </RowLink>
                  ),
                },
                { header: "Status", cell: (row) => <StatusIndicator tone={runTone(row.status)}>{runLabel(row.status)}</StatusIndicator> },
                { header: "Commit", cell: (row) => <Mono>{shortSha(row.sha)}</Mono> },
                { header: "Branch", cell: (row) => row.branch },
                { header: "Event", cell: (row) => row.event },
                { header: "Duration", cell: (row) => duration(runSeconds(row)) },
                { header: "Deployed", cell: (row) => row.deployedRevision ?? "No" },
              ]}
              emptyTitle="No workflow runs yet"
            />
            {shown && <RunDetail key={shown.number} run={shown} />}
          </div>
        )}
        {tab === "file" && sim.workflow && (
          <div className="pb-4">
            <p className="mb-2 font-mono text-[12.5px] text-[#334a68]">{sim.workflow.path}</p>
            <pre aria-label="Workflow file" className="max-h-[480px] overflow-auto rounded-lg border border-[#d7e2f2] bg-[#f8fafd] p-3 font-mono text-[12px] leading-5 text-[#142d4e]">
              {sim.workflow.text}
            </pre>
          </div>
        )}
      </div>
    </Card>
  );
}

function RunDetail({ run }: { run: WorkflowRun }) {
  return (
    <section aria-label={`Run #${run.number}`} className="mt-4 rounded-xl border border-[#d7e2f2] bg-white">
      <div className="flex flex-wrap items-start justify-between gap-2 px-4 py-3">
        <div>
          <h3 className="font-[family-name:var(--font-inter)] text-[15px] font-bold">
            Run #{run.number}: {run.title}
          </h3>
          <p className="text-[12.5px] text-[#536780]">
            Triggered via push to {run.branch} · commit <span className="font-mono">{shortSha(run.sha)}</span> · {formatDate(run.createdAt)}
          </p>
        </div>
        <StatusIndicator tone={runTone(run.status)}>{runLabel(run.status)}</StatusIndicator>
      </div>
      <ol aria-label="Jobs" className="flex flex-wrap items-center gap-2 border-t border-[#eef2f7] px-4 py-3 text-[12.5px]">
        {run.jobs.map((job, index) => (
          <li key={job.name} className="flex items-center gap-2">
            {index > 0 && <span aria-hidden="true">{job.needs.length > 0 ? "→" : "+"}</span>}
            <span className="rounded-full border border-[#d7e2f2] px-2.5 py-1">
              <StatusIndicator tone={runTone(job.status)}>
                {job.name}: {runLabel(job.status)}
              </StatusIndicator>
            </span>
          </li>
        ))}
      </ol>
      <div className="space-y-3 border-t border-[#eef2f7] px-4 py-3">
        {run.jobs.map((job) => (
          <JobDetail key={job.name} job={job} />
        ))}
      </div>
    </section>
  );
}

function JobDetail({ job }: { job: JobRun }) {
  return (
    <div>
      <p className="text-[13px] font-semibold text-[#142d4e]">
        {job.name}
        <span className="ml-2 font-normal text-[#536780]">
          {job.status === "skipped" ? `Skipped: needs ${job.needs.join(", ")}, which didn't succeed` : `${runLabel(job.status)} in ${duration(job.seconds)}`}
        </span>
      </p>
      {job.steps.length > 0 && (
        <ul className="mt-1 space-y-1">
          {job.steps.map((step, index) => (
            <li key={`${index}-${step.name}`}>
              <details open={step.status === "failure"} className="rounded-md border border-[#eef2f7]">
                <summary className="cursor-pointer px-3 py-1.5 text-[12.5px]">
                  <StatusIndicator tone={runTone(step.status)}>{step.name}</StatusIndicator>
                </summary>
                {step.log.length > 0 && (
                  <pre className="overflow-x-auto border-t border-[#eef2f7] bg-[#0f1b2d] px-3 py-2 font-mono text-[11.5px] leading-5 text-[#e2e8f0]">{step.log.join("\n")}</pre>
                )}
              </details>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

