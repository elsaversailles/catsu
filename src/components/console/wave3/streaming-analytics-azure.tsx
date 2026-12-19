"use client";

/**
 * Lab 13 on Azure: clickstream analytics with Event Hubs, Stream Analytics,
 * Azure Data Lake Storage Gen2 and Synapse serverless SQL. The simulator
 * lives in streaming-analytics-azure-sim.ts; this file is the portal UI.
 */

import { useMemo, useState, type ReactNode } from "react";
import {
  addContainer,
  addJobInput,
  addJobOutput,
  addConsumerGroup,
  configureEventOrdering,
  CONSUMER_GROUP_NAME,
  createEventHub,
  createInitialStreamingAnalyticsState,
  createJob,
  createNamespace,
  createStorageAccount,
  createSynapseWorkspace,
  CURATED_CONTAINER,
  DEFAULT_STREAM_QUERY,
  defaultSynapseQuery,
  ERRORS_CONTAINER,
  ERRORS_OUTPUT_ALIAS,
  ERRORS_PATH_PATTERN,
  EVENT_HUB_NAME,
  EXTERNAL_TABLE_NAME,
  findContainer,
  findEventHub,
  findInput,
  findJob,
  findNamespace,
  findOutput,
  findStorageAccount,
  findWorkspace,
  INPUT_ALIAS,
  JOB_NAME,
  labAccount,
  labHub,
  labJob,
  labNamespace,
  labWorkspace,
  OUTPUT_ALIAS,
  OUTPUT_PATH_PATTERN,
  RAW_CONTAINER,
  REGION,
  REGION_LABEL,
  RESOURCE_GROUP,
  runSynapseQuery,
  saveStreamingQuery,
  sendEventBatch,
  startStreamingJob,
  stopStreamingJob,
  SUBSCRIPTION,
  SUBSCRIPTION_ID,
  streamingAnalyticsAzureResources,
  streamingAnalyticsAzureTasks,
  validateContainerName,
  validateEventOrdering,
  validateNamespaceName,
  validateStorageAccountName,
  validateStreamingQuery,
  validateSynapseQuery,
  validateWorkspaceName,
  VALIDATION_STATUS_QUERY,
  VALIDATION_SUMMARY_QUERY,
  validatePipeline,
  type ErrorPolicy,
  type EventHubsNamespace,
  type EventHubsTier,
  type EventOrdering,
  type HostingEnvironment,
  type OutOfOrderAction,
  type OutputWindow,
  type SimResult,
  type StorageAccount,
  type StorageContainer,
  type StreamAnalyticsJob,
  type StreamingAnalyticsState,
  type SynapseWorkspace,
} from "@/lib/console/wave3/streaming-analytics-azure-sim";
import type { NavGroup } from "../console-shell";
import { Modal } from "../dialogs";
import { BellIcon, FileIcon, GridIcon, RefreshIcon, ServerGlyph, StorageGlyph } from "../icons";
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
import { Alert, Button, Card, Field, KeyValue, StatusPill, TextInput } from "../ui";

/* ------------------------------------------------------------------------ */
/* Views                                                                     */
/* ------------------------------------------------------------------------ */

type EventHubPage = "overview" | "event-hubs" | "consumer-groups" | "data-generator";
type JobPage = "overview" | "inputs" | "outputs" | "query" | "event-ordering" | "monitoring";
type StoragePage = "overview" | "containers" | "configuration";
type SynapsePage = "overview" | "develop" | "sql-script" | "data";

type View =
  | { name: "home" }
  | { name: "eh-namespaces" }
  | { name: "eh-namespace-create" }
  | { name: "eh-namespace"; namespace: string; page: EventHubPage }
  | { name: "sa-jobs" }
  | { name: "sa-job-create" }
  | { name: "sa-job"; job: string; page: JobPage }
  | { name: "storage-list" }
  | { name: "storage-create" }
  | { name: "storage-account"; account: string; page: StoragePage }
  | { name: "storage-container"; account: string; container: string }
  | { name: "synapse-workspaces" }
  | { name: "synapse-create" }
  | { name: "synapse-workspace"; workspace: string; page: SynapsePage }
  | {
      name: "deployment";
      deployment: string;
      resources: Array<{ name: string; type: string }>;
      open: View;
    };

type Dialog =
  | { kind: "event-hub"; namespace: string }
  | { kind: "consumer-group"; namespace: string; hub: string }
  | { kind: "container"; account: string }
  | { kind: "input"; job: string }
  | { kind: "output"; job: string }
  | { kind: "start-job"; job: string }
  | { kind: "blob"; account: string; container: string; blob: string }
  | null;

type Area = "event-hubs" | "stream-analytics" | "data-lake" | "synapse" | "home";
type Go = (view: View) => void;

const AREA_LABEL: Record<Area, string> = {
  home: "Home",
  "event-hubs": "Event Hubs",
  "stream-analytics": "Stream Analytics",
  "data-lake": "Data Lake Storage",
  synapse: "Synapse Analytics",
};

const AREA_ICON: Record<Area, ReactNode> = {
  home: <GridIcon width={14} height={14} />,
  "event-hubs": <BellIcon width={14} height={14} />,
  "stream-analytics": <ServerGlyph width={14} height={14} />,
  "data-lake": <StorageGlyph width={14} height={14} />,
  synapse: <ServerGlyph width={14} height={14} />,
};

const dateFormat = new Intl.DateTimeFormat("en-US", {
  month: "numeric",
  day: "numeric",
  year: "numeric",
  hour: "numeric",
  minute: "2-digit",
  timeZone: "UTC",
});
const formatDate = (iso: string) => `${dateFormat.format(new Date(iso))} UTC`;
const deploymentStamp = (iso: string) => iso.replace(/\D/g, "").slice(0, 14);
const homeCrumb = (go: Go) => ({ label: "Home", onClick: () => go({ name: "home" }) });
const eventHubsCrumb = (go: Go) => ({ label: "Event Hubs", onClick: () => go({ name: "eh-namespaces" }) });
const jobsCrumb = (go: Go) => ({ label: "Stream Analytics jobs", onClick: () => go({ name: "sa-jobs" }) });
const storageCrumb = (go: Go) => ({ label: "Storage accounts", onClick: () => go({ name: "storage-list" }) });
const synapseCrumb = (go: Go) => ({ label: "Synapse workspaces", onClick: () => go({ name: "synapse-workspaces" }) });
const refresh = <Command label="Refresh" icon={<RefreshIcon width={14} height={14} />} />;

function areaOf(view: View): Area {
  switch (view.name) {
    case "home":
      return "home";
    case "eh-namespaces":
    case "eh-namespace-create":
    case "eh-namespace":
      return "event-hubs";
    case "sa-jobs":
    case "sa-job-create":
    case "sa-job":
      return "stream-analytics";
    case "storage-list":
    case "storage-create":
    case "storage-account":
    case "storage-container":
      return "data-lake";
    case "synapse-workspaces":
    case "synapse-create":
    case "synapse-workspace":
      return "synapse";
    case "deployment":
      return areaOf(view.open);
  }
}

/* ------------------------------------------------------------------------ */
/* Console                                                                   */
/* ------------------------------------------------------------------------ */

export function StreamingAnalyticsAzureConsole() {
  const [sim, setSim] = useLabState<StreamingAnalyticsState>(createInitialStreamingAnalyticsState);
  const [dialog, setDialog] = useState<Dialog>(null);
  const state = useConsole<View>({ name: "eh-namespaces" }, {
    entries: {
      "event-hubs": { name: "eh-namespaces" },
      "stream-analytics": { name: "sa-jobs" },
      "data-lake": { name: "storage-list" },
      synapse: { name: "synapse-workspaces" },
    },
    isHome: (view) => view.name === "home",
  });
  const { view, go, setFlash } = state;
  const tasks = useMemo(() => streamingAnalyticsAzureTasks(sim), [sim]);
  const area = areaOf(view);

  function apply(result: SimResult, success?: string, next?: View): string | null {
    if (!result.ok) return result.error;
    setSim(result.state);
    const message = success ? { kind: "success" as const, message: success } : null;
    if (next) go(next, message);
    else setFlash(message);
    return null;
  }

  function deployed(
    result: SimResult,
    resourceName: string,
    resourceType: string,
    open: View,
  ): string | null {
    if (!result.ok) return result.error;
    setSim(result.state);
    const stamp = deploymentStamp(nowIso());
    go(
      {
        name: "deployment",
        deployment: `${resourceType.split("/")[0]}-${stamp}`,
        resources: [{ name: resourceName, type: resourceType }],
        open,
      },
      { kind: "success", message: `${resourceName} was created successfully.` },
    );
    return null;
  }

  /* Resource menus -------------------------------------------------------- */

  const namespace =
    view.name === "eh-namespace" ? findNamespace(sim, view.namespace) : undefined;
  const job = view.name === "sa-job" ? findJob(sim, view.job) : undefined;
  const account = view.name === "storage-account" || view.name === "storage-container"
    ? findStorageAccount(sim, view.account)
    : undefined;
  const workspace = view.name === "synapse-workspace" ? findWorkspace(sim, view.workspace) : undefined;

  let navTitle = AREA_LABEL[area];
  let navGroups: NavGroup[];
  if (namespace) {
    navTitle = namespace.name;
    const open = (page: EventHubPage) => go({ name: "eh-namespace", namespace: namespace.name, page });
    const page = view.name === "eh-namespace" ? view.page : "overview";
    navGroups = [
      {
        label: "",
        items: [
          { label: "Overview", active: page === "overview", onSelect: () => open("overview") },
          { label: "Activity log" },
          { label: "Tags" },
          { label: "Access control (IAM)" },
          { label: "Diagnose and solve problems" },
        ],
      },
      {
        label: "Entities",
        items: [
          { label: "Event Hubs", active: page === "event-hubs", onSelect: () => open("event-hubs") },
          { label: "Consumer groups", active: page === "consumer-groups", onSelect: () => open("consumer-groups") },
          { label: "Schema registry" },
        ],
      },
      {
        label: "Settings",
        items: [{ label: "Shared access policies" }, { label: "Scale" }, { label: "Networking" }, { label: "Properties" }, { label: "Locks" }],
      },
      { label: "Monitoring", items: [{ label: "Insights" }, { label: "Alerts" }, { label: "Metrics" }] },
      { label: "Lab tools", items: [{ label: "Data generator", active: page === "data-generator", onSelect: () => open("data-generator") }] },
      { label: "Navigate", items: [{ label: "All Event Hubs namespaces", onSelect: () => go({ name: "eh-namespaces" }) }] },
    ];
  } else if (job) {
    navTitle = job.name;
    const open = (page: JobPage) => go({ name: "sa-job", job: job.name, page });
    const page = view.name === "sa-job" ? view.page : "overview";
    navGroups = [
      {
        label: "",
        items: [
          { label: "Overview", active: page === "overview", onSelect: () => open("overview") },
          { label: "Activity log" },
          { label: "Access control (IAM)" },
          { label: "Tags" },
        ],
      },
      {
        label: "Job authoring",
        items: [
          { label: "Inputs", active: page === "inputs", onSelect: () => open("inputs") },
          { label: "Outputs", active: page === "outputs", onSelect: () => open("outputs") },
          { label: "Query", active: page === "query", onSelect: () => open("query") },
          { label: "Event ordering", active: page === "event-ordering", onSelect: () => open("event-ordering") },
        ],
      },
      {
        label: "Monitoring",
        items: [{ label: "Job monitoring", active: page === "monitoring", onSelect: () => open("monitoring") }, { label: "Metrics" }, { label: "Alerts" }, { label: "Diagnostic settings" }],
      },
      { label: "Settings", items: [{ label: "Scale" }, { label: "Locale" }, { label: "Properties" }, { label: "Locks" }] },
      { label: "Navigate", items: [{ label: "All Stream Analytics jobs", onSelect: () => go({ name: "sa-jobs" }) }] },
    ];
  } else if (account) {
    navTitle = account.name;
    const open = (page: StoragePage) => go({ name: "storage-account", account: account.name, page });
    const page = view.name === "storage-account" ? view.page : "containers";
    navGroups = [
      {
        label: "",
        items: [
          { label: "Overview", active: page === "overview", onSelect: () => open("overview") },
          { label: "Activity log" },
          { label: "Tags" },
          { label: "Diagnose and solve problems" },
          { label: "Access control (IAM)" },
          { label: "Data migration" },
          { label: "Events" },
          { label: "Storage browser" },
        ],
      },
      {
        label: "Data storage",
        items: [
          { label: "Containers", active: page === "containers" || view.name === "storage-container", onSelect: () => open("containers") },
          { label: "File shares" },
          { label: "Queues" },
          { label: "Tables" },
        ],
      },
      { label: "Security + networking", items: [{ label: "Networking" }, { label: "Access keys" }, { label: "Shared access signature" }, { label: "Encryption" }] },
      { label: "Data management", items: [{ label: "Redundancy" }, { label: "Data protection" }, { label: "Lifecycle management" }] },
      { label: "Settings", items: [{ label: "Configuration", active: page === "configuration", onSelect: () => open("configuration") }, { label: "Endpoints" }, { label: "Locks" }] },
      { label: "Monitoring", items: [{ label: "Insights" }, { label: "Alerts" }, { label: "Metrics" }] },
      { label: "Navigate", items: [{ label: "All storage accounts", onSelect: () => go({ name: "storage-list" }) }] },
    ];
  } else if (workspace) {
    navTitle = workspace.name;
    const open = (page: SynapsePage) => go({ name: "synapse-workspace", workspace: workspace.name, page });
    const page = view.name === "synapse-workspace" ? view.page : "overview";
    navGroups = [
      {
        label: "",
        items: [
          { label: "Overview", active: page === "overview", onSelect: () => open("overview") },
          { label: "Activity log" },
          { label: "Access control (IAM)" },
          { label: "Tags" },
        ],
      },
      {
        label: "Synapse Studio",
        items: [
          { label: "Develop", active: page === "develop", onSelect: () => open("develop") },
          { label: "Data", active: page === "data", onSelect: () => open("data") },
          { label: "Integrate" },
          { label: "Monitor" },
          { label: "Manage" },
        ],
      },
      {
        label: "Develop",
        items: [
          { label: "SQL script", active: page === "sql-script", onSelect: () => open("sql-script") },
          { label: "KQL script" },
          { label: "Notebook" },
        ],
      },
      {
        label: "Data",
        items: [{ label: "Workspace", active: page === "data", onSelect: () => open("data") }, { label: "Linked" }, { label: "Browse" }],
      },
      { label: "Settings", items: [{ label: "SQL pools" }, { label: "Apache Spark pools" }, { label: "Properties" }, { label: "Locks" }] },
      { label: "Navigate", items: [{ label: "All Synapse workspaces", onSelect: () => go({ name: "synapse-workspaces" }) }] },
    ];
  } else {
    const firstNamespace = labNamespace(sim);
    const firstJob = labJob(sim);
    const firstAccount = labAccount(sim);
    const firstWorkspace = labWorkspace(sim);
    const serviceItems = {
      "event-hubs": [
        { label: "Event Hubs", active: true, onSelect: () => go({ name: "eh-namespaces" }) },
        {
          label: "Consumer groups",
          onSelect: firstNamespace
            ? () => go({ name: "eh-namespace", namespace: firstNamespace.name, page: "consumer-groups" })
            : undefined,
        },
        {
          label: "Data generator",
          onSelect: firstNamespace
            ? () => go({ name: "eh-namespace", namespace: firstNamespace.name, page: "data-generator" })
            : undefined,
        },
      ],
      "stream-analytics": [
        { label: "Jobs", active: true, onSelect: () => go({ name: "sa-jobs" }) },
        {
          label: "Inputs",
          onSelect: firstJob ? () => go({ name: "sa-job", job: firstJob.name, page: "inputs" }) : undefined,
        },
        {
          label: "Outputs",
          onSelect: firstJob ? () => go({ name: "sa-job", job: firstJob.name, page: "outputs" }) : undefined,
        },
        {
          label: "Query",
          onSelect: firstJob ? () => go({ name: "sa-job", job: firstJob.name, page: "query" }) : undefined,
        },
      ],
      "data-lake": [
        { label: "Storage accounts", active: true, onSelect: () => go({ name: "storage-list" }) },
        {
          label: "Containers",
          onSelect: firstAccount ? () => go({ name: "storage-account", account: firstAccount.name, page: "containers" }) : undefined,
        },
      ],
      synapse: [
        { label: "Synapse workspaces", active: true, onSelect: () => go({ name: "synapse-workspaces" }) },
        {
          label: "Develop",
          onSelect: firstWorkspace ? () => go({ name: "synapse-workspace", workspace: firstWorkspace.name, page: "develop" }) : undefined,
        },
        {
          label: "SQL script",
          onSelect: firstWorkspace ? () => go({ name: "synapse-workspace", workspace: firstWorkspace.name, page: "sql-script" }) : undefined,
        },
        {
          label: "Data",
          onSelect: firstWorkspace ? () => go({ name: "synapse-workspace", workspace: firstWorkspace.name, page: "data" }) : undefined,
        },
      ],
      home: [],
    } satisfies Record<Area, NavGroup["items"]>;
    navGroups = [
      { label: AREA_LABEL[area], items: serviceItems[area] },
      {
        label: "Services",
        items: [
          { label: "Home", onSelect: () => go({ name: "home" }) },
          { label: "Resource groups" },
          { label: "All resources" },
        ],
      },
      { label: "Monitoring", items: [{ label: "Monitor" }, { label: "Activity log" }, { label: "Cost Management + Billing" }] },
    ];
  }

  /* Pages ----------------------------------------------------------------- */

  let content: ReactNode;
  switch (view.name) {
    case "home":
      content = <HomeView go={go} />;
      break;
    case "eh-namespaces":
      content = <NamespaceListView sim={sim} go={go} />;
      break;
    case "eh-namespace-create":
      content = (
        <CreateNamespaceView
          sim={sim}
          go={go}
          onCreate={(input) =>
            deployed(
              createNamespace(sim, input, nowIso()),
              input.name,
              "Microsoft.EventHub/namespaces",
              { name: "eh-namespace", namespace: input.name, page: "overview" },
            )
          }
        />
      );
      break;
    case "eh-namespace":
      content = namespace ? (
        <NamespaceView
          namespace={namespace}
          page={view.page}
          sim={sim}
          go={go}
          onNewHub={() => setDialog({ kind: "event-hub", namespace: namespace.name })}
          onNewConsumer={(hub) => setDialog({ kind: "consumer-group", namespace: namespace.name, hub })}
          onSend={(hub) => apply(
            sendEventBatch(sim, namespace.name, hub, nowIso()),
            "Sample batch sent (simulated). 8 delivered, 2 late and 2 malformed events; two hot-key events also went to partition 0.",
          )}
        />
      ) : (
        <NotFound go={go} />
      );
      break;
    case "sa-jobs":
      content = <JobListView sim={sim} go={go} />;
      break;
    case "sa-job-create":
      content = (
        <CreateJobView
          sim={sim}
          go={go}
          onCreate={(input) =>
            deployed(
              createJob(sim, input, nowIso()),
              input.name,
              "Microsoft.StreamAnalytics/streamingjobs",
              { name: "sa-job", job: input.name, page: "overview" },
            )
          }
        />
      );
      break;
    case "sa-job":
      content = job ? (
        <JobView
          job={job}
          page={view.page}
          sim={sim}
          go={go}
          onAddInput={() => setDialog({ kind: "input", job: job.name })}
          onAddOutput={() => setDialog({ kind: "output", job: job.name })}
          onStart={() => setDialog({ kind: "start-job", job: job.name })}
          onStop={() => apply(stopStreamingJob(sim, job.name), `${job.name} was stopped.`)}
          onSaveQuery={(query) => apply(saveStreamingQuery(sim, job.name, query), "The streaming query was saved.")}
          onSaveOrdering={(ordering) => apply(configureEventOrdering(sim, job.name, ordering), "Event ordering settings were saved.")}
        />
      ) : (
        <NotFound go={go} />
      );
      break;
    case "storage-list":
      content = <StorageListView sim={sim} go={go} />;
      break;
    case "storage-create":
      content = (
        <CreateStorageView
          sim={sim}
          go={go}
          onCreate={(input) =>
            deployed(
              createStorageAccount(sim, input, nowIso()),
              input.name,
              "Microsoft.Storage/storageAccounts",
              { name: "storage-account", account: input.name, page: "overview" },
            )
          }
        />
      );
      break;
    case "storage-account":
      content = account ? (
        <StorageAccountView
          account={account}
          page={view.page}
          go={go}
          onNewContainer={() => setDialog({ kind: "container", account: account.name })}
        />
      ) : (
        <NotFound go={go} />
      );
      break;
    case "storage-container": {
      const container = findContainer(account, view.container);
      content = account && container ? (
        <ContainerView
          account={account}
          container={container}
          go={go}
          onOpenBlob={(blob) => setDialog({ kind: "blob", account: account.name, container: container.name, blob })}
        />
      ) : (
        <NotFound go={go} />
      );
      break;
    }
    case "synapse-workspaces":
      content = <WorkspaceListView sim={sim} go={go} />;
      break;
    case "synapse-create":
      content = (
        <CreateWorkspaceView
          sim={sim}
          go={go}
          onCreate={(input) =>
            deployed(
              createSynapseWorkspace(sim, input, nowIso()),
              input.name,
              "Microsoft.Synapse/workspaces",
              { name: "synapse-workspace", workspace: input.name, page: "overview" },
            )
          }
        />
      );
      break;
    case "synapse-workspace":
      content = workspace ? (
        <WorkspaceView
          workspace={workspace}
          page={view.page}
          sim={sim}
          go={go}
          onRunQuery={(query) => apply(runSynapseQuery(sim, workspace.name, query, nowIso()), "Serverless SQL query completed. The external table now reads curated/clicks.")}
          onValidate={() => apply(validatePipeline(sim, workspace.name, nowIso()), "Both validation queries ran and the report was refreshed.")}
        />
      ) : (
        <NotFound go={go} />
      );
      break;
    case "deployment":
      content = (
        <DeploymentComplete
          deploymentName={view.deployment}
          resourceGroup={RESOURCE_GROUP}
          subscription={SUBSCRIPTION}
          resources={view.resources}
          onOpen={() => go(view.open)}
        />
      );
      break;
  }

  return (
    <LabConsoleFrame
      labId="streaming-analytics"
      provider="azure"
      tasks={tasks}
      console={state}
      productLabel={AREA_LABEL[area]}
      productIcon={AREA_ICON[area]}
      navTitle={navTitle}
      regionLabel={REGION_LABEL}
      navGroups={navGroups}
      resources={() => streamingAnalyticsAzureResources(sim)}
    >
      {content}
      {dialog?.kind === "event-hub" && (
        <EventHubDialog
          namespace={dialog.namespace}
          onClose={() => setDialog(null)}
          onCreate={(input) => {
            const error = apply(
              createEventHub(sim, dialog.namespace, input, nowIso()),
              `Event hub '${input.name}' was created with ${input.partitionCount} partitions.`,
            );
            if (!error) setDialog(null);
            return error;
          }}
        />
      )}
      {dialog?.kind === "consumer-group" && (
        <ConsumerGroupDialog
          namespace={dialog.namespace}
          hub={dialog.hub}
          onClose={() => setDialog(null)}
          onCreate={(name) => {
            const error = apply(
              addConsumerGroup(sim, dialog.namespace, dialog.hub, name, nowIso()),
              `Consumer group '${name}' was created.`,
            );
            if (!error) setDialog(null);
            return error;
          }}
        />
      )}
      {dialog?.kind === "container" && (
        <ContainerDialog
          account={findStorageAccount(sim, dialog.account)}
          onClose={() => setDialog(null)}
          onCreate={(name) => {
            const error = apply(
              addContainer(sim, dialog.account, name, nowIso()),
              `Successfully created storage container '${name}'.`,
            );
            if (!error) setDialog(null);
            return error;
          }}
        />
      )}
      {dialog?.kind === "input" && (
        <InputDialog
          sim={sim}
          job={findJob(sim, dialog.job)}
          onClose={() => setDialog(null)}
          onCreate={(input) => {
            const error = apply(
              addJobInput(sim, dialog.job, input, nowIso()),
              `Input '${input.name}' was added to ${dialog.job}.`,
            );
            if (!error) setDialog(null);
            return error;
          }}
        />
      )}
      {dialog?.kind === "output" && (
        <OutputDialog
          sim={sim}
          job={findJob(sim, dialog.job)}
          onClose={() => setDialog(null)}
          onCreate={(input) => {
            const error = apply(
              addJobOutput(sim, dialog.job, input, nowIso()),
              `Output '${input.name}' was added to ${dialog.job}.`,
            );
            if (!error) setDialog(null);
            return error;
          }}
        />
      )}
      {dialog?.kind === "start-job" && (
        <StartJobDialog
          job={findJob(sim, dialog.job)}
          onClose={() => setDialog(null)}
          onStart={(startTime) => {
            const error = apply(
              startStreamingJob(sim, dialog.job, startTime, nowIso()),
              "Job started (simulated) with Start time: Now. Three 60-second windows were written to curated/clicks.",
            );
            if (!error) setDialog(null);
            return error;
          }}
        />
      )}
      {dialog?.kind === "blob" && (
        <BlobDialog
          account={findStorageAccount(sim, dialog.account)}
          container={dialog.container}
          blob={dialog.blob}
          onClose={() => setDialog(null)}
        />
      )}
    </LabConsoleFrame>
  );
}

/* ------------------------------------------------------------------------ */
/* Shared form pieces                                                        */
/* ------------------------------------------------------------------------ */

function ProjectDetails() {
  return (
    <FormSection title="Project details">
      <Field id="subscription" label="Subscription">
        <TextInput id="subscription" value={SUBSCRIPTION} readOnly />
      </Field>
      <Field id="resource-group" label="Resource group">
        <TextInput id="resource-group" value={RESOURCE_GROUP} readOnly />
      </Field>
    </FormSection>
  );
}

function RegionField({ id }: { id: string }) {
  return (
    <Field id={id} label="Region">
      <Select id={id} value={REGION} onChange={() => undefined} options={[{ value: REGION, label: `(${REGION}) ${REGION_LABEL}` }]} />
    </Field>
  );
}

function ReviewSection({ title, items }: { title: string; items: Array<[string, ReactNode]> }) {
  return (
    <Card title={title} className="mb-4">
      <dl className="grid gap-4 border-t border-[#eef2f7] px-5 py-4 sm:grid-cols-2">
        {items.map(([label, value]) => (
          <KeyValue key={label} label={label}>{value}</KeyValue>
        ))}
      </dl>
    </Card>
  );
}

function NotFound({ go }: { go: Go }) {
  return (
    <Card>
      <div className="px-5 py-8 text-center">
        <p className="font-semibold">That resource is no longer available.</p>
        <Button className="mt-3" onClick={() => go({ name: "home" })}>Go home</Button>
      </div>
    </Card>
  );
}

function HomeView({ go }: { go: Go }) {
  const services: Array<{ title: string; description: string; view: View }> = [
    { title: "Event Hubs", description: "Ingest clickstream events into partitions and consumer groups.", view: { name: "eh-namespaces" } },
    { title: "Stream Analytics", description: "Window, filter and route the live event stream.", view: { name: "sa-jobs" } },
    { title: "Data Lake Storage", description: "Keep raw, curated and malformed data in ADLS Gen2.", view: { name: "storage-list" } },
    { title: "Synapse Analytics", description: "Query curated windows with serverless SQL.", view: { name: "synapse-workspaces" } },
  ];
  return (
    <div>
      <PageHeading title="Azure services" description="Open the services used by this clickstream analytics lab." />
      <div className="grid gap-3 sm:grid-cols-2">
        {services.map((service) => (
          <button key={service.title} type="button" onClick={() => go(service.view)} className="rounded-xl border border-[#d7e2f2] bg-white p-4 text-left hover:border-[#2453d4]">
            <span className="font-semibold text-[#142d4e]">{service.title}</span>
            <span className="mt-1 block text-[13px] leading-5 text-[#536780]">{service.description}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------------ */
/* Event Hubs                                                                */
/* ------------------------------------------------------------------------ */

function NamespaceListView({ sim, go }: { sim: StreamingAnalyticsState; go: Go }) {
  return (
    <div>
      <Breadcrumbs items={[homeCrumb(go), { label: "Event Hubs" }]} />
      <PageHeading
        title="Event Hubs"
        description="Big data streaming platform and event ingestion service. Create a namespace, then add an event hub and consumer groups."
        actions={<Button variant="primary" onClick={() => go({ name: "eh-namespace-create" })}>+ Create</Button>}
      />
      <CommandBar>
        <Command label="+ Create" onClick={() => go({ name: "eh-namespace-create" })} />
        {refresh}
        <Command label="Delete" />
      </CommandBar>
      <DataTable
        variant="azure"
        label="Event Hubs namespaces"
        rows={sim.namespaces}
        rowKey={(row) => row.name}
        filterPlaceholder="Filter for any field..."
        minWidth={760}
        emptyTitle="No Event Hubs namespaces"
        emptyBody="Create a Standard namespace with 1 throughput unit to start ingesting the clickstream."
        emptyAction={<Button variant="primary" onClick={() => go({ name: "eh-namespace-create" })}>+ Create</Button>}
        columns={[
          { header: "Name", text: (row) => row.name, cell: (row) => <RowLink onClick={() => go({ name: "eh-namespace", namespace: row.name, page: "overview" })}>{row.name}</RowLink> },
          { header: "Status", cell: () => <StatusIndicator tone="ok">Active</StatusIndicator> },
          { header: "Pricing tier", cell: (row) => row.tier },
          { header: "Throughput units", cell: (row) => row.throughputUnits },
          { header: "Event hubs", cell: (row) => row.eventHubs.length },
          { header: "Location", cell: () => REGION_LABEL },
        ]}
      />
    </div>
  );
}

function CreateNamespaceView({
  sim,
  go,
  onCreate,
}: {
  sim: StreamingAnalyticsState;
  go: Go;
  onCreate: (input: { name: string; region: string; tier: EventHubsTier; throughputUnits: number }) => string | null;
}) {
  const [tab, setTab] = useState<"basics" | "review">("basics");
  const [name, setName] = useState("");
  const [tier, setTier] = useState<EventHubsTier>("Standard");
  const [throughputUnits, setThroughputUnits] = useState("1");
  const [visited, setVisited] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const nameError = validateNamespaceName(sim, name);
  const throughput = Number(throughputUnits);
  const throughputError =
    !Number.isInteger(throughput) || throughput < 1 || throughput > 20
      ? "Throughput units must be a whole number from 1 to 20."
      : throughput !== 1
        ? "Use 1 throughput unit for this lab."
        : null;
  const tierError = tier === "Basic"
    ? "Basic only has the $Default consumer group and no Capture. Choose Standard for the analytics consumer group and lake pipeline."
    : tier !== "Standard"
      ? "Use the Standard tier for this lab."
      : null;
  const valid = !nameError && !tierError && !throughputError;
  const tabs = [
    { id: "basics", label: "Basics", enabled: true },
    { id: "advanced", label: "Advanced", enabled: false },
    { id: "networking", label: "Networking", enabled: false },
    { id: "tags", label: "Tags", enabled: false },
    { id: "review", label: "Review + create", enabled: true },
  ];

  return (
    <AzureCreateWizard
      title="Create namespace"
      breadcrumbs={[homeCrumb(go), eventHubsCrumb(go), { label: "Create namespace" }]}
      tabs={tabs}
      tab={tab}
      onTab={(next) => {
        if (next === "review") setVisited(true);
        setTab(next as "basics" | "review");
      }}
      valid={valid}
      onCreate={() => setSubmitError(onCreate({ name, region: REGION, tier, throughputUnits: throughput }))}
      onCancel={() => go({ name: "eh-namespaces" })}
    >
      {tab === "basics" && (
        <>
          <p className="text-[13px] leading-6 text-[#334a68]">
            An Event Hubs namespace is a management container for event hubs. Throughput units control ingress and egress capacity.
          </p>
          <ProjectDetails />
          <FormSection title="Instance details">
            <Field
              id="namespace-name"
              label="Namespace name"
              description="6 to 50 letters, numbers and hyphens. The name becomes <name>.servicebus.windows.net and must be unique across Azure."
              error={name.trim() || visited ? nameError : null}
            >
              <TextInput
                id="namespace-name"
                value={name}
                onChange={(event) => { setName(event.target.value); setSubmitError(null); }}
                aria-invalid={Boolean(nameError) || undefined}
                autoComplete="off"
              />
            </Field>
            <RegionField id="namespace-region" />
            <Field id="pricing-tier" label="Pricing tier" error={tierError}>
              <Select
                id="pricing-tier"
                value={tier}
                onChange={(value) => setTier(value as EventHubsTier)}
                options={[
                  { value: "Basic", label: "Basic" },
                  { value: "Standard", label: "Standard" },
                  { value: "Premium", label: "Premium (not part of this lab)", disabled: true },
                ]}
              />
            </Field>
            <Field id="throughput-units" label="Throughput units" description="1 throughput unit provides up to 1 MB/s ingress and 2 MB/s egress." error={throughputError}>
              <TextInput
                id="throughput-units"
                type="number"
                min={1}
                max={20}
                value={throughputUnits}
                onChange={(event) => setThroughputUnits(event.target.value)}
                aria-invalid={Boolean(throughputError) || undefined}
              />
            </Field>
            {tierError && <Alert kind="warning">{tierError}</Alert>}
          </FormSection>
        </>
      )}
      {tab === "review" && (
        <>
          {nameError && <Alert kind="error">Basics &gt; Namespace name: {nameError}</Alert>}
          {tierError && <Alert kind="error">Basics &gt; Pricing tier: {tierError}</Alert>}
          {throughputError && <Alert kind="error">Basics &gt; Throughput units: {throughputError}</Alert>}
          {submitError && <Alert kind="error">{submitError}</Alert>}
          <ReviewSection
            title="Basics"
            items={[
              ["Subscription", SUBSCRIPTION],
              ["Resource group", RESOURCE_GROUP],
              ["Namespace name", name.trim() ? `${name.trim()}.servicebus.windows.net` : "Not set"],
              ["Location", REGION_LABEL],
              ["Pricing tier", tier],
              ["Throughput units", throughputUnits || "Not set"],
            ]}
          />
        </>
      )}
    </AzureCreateWizard>
  );
}

function NamespaceView({
  namespace,
  page,
  sim,
  go,
  onNewHub,
  onNewConsumer,
  onSend,
}: {
  namespace: EventHubsNamespace;
  page: EventHubPage;
  sim: StreamingAnalyticsState;
  go: Go;
  onNewHub: () => void;
  onNewConsumer: (hub: string) => void;
  onSend: (hub: string) => string | null;
}) {
  const pageLabel = { overview: "", "event-hubs": "Event Hubs", "consumer-groups": "Consumer groups", "data-generator": "Data generator" }[page];
  const [hubName, setHubName] = useState(namespace.eventHubs[0]?.name ?? "");
  const hub = findEventHub(namespace, hubName) ?? namespace.eventHubs[0];
  const [sendError, setSendError] = useState<string | null>(null);
  const lastBatch = sim.batches[sim.batches.length - 1];

  return (
    <div>
      <ResourceHeader
        title={pageLabel ? `${namespace.name} | ${pageLabel}` : namespace.name}
        subtitle="Event Hubs Namespace"
        icon={<BellIcon width={20} height={20} />}
        crumbs={[homeCrumb(go), eventHubsCrumb(go), { label: namespace.name }]}
      />
      {page === "overview" && (
        <>
          <CommandBar>
            <Command label="Open Event Hubs" onClick={() => go({ name: "eh-namespace", namespace: namespace.name, page: "event-hubs" })} />
            <Command label="Data generator" onClick={() => go({ name: "eh-namespace", namespace: namespace.name, page: "data-generator" })} />
            {refresh}
            <Command label="Delete" />
          </CommandBar>
          <DetailsCard
            title="Essentials"
            items={[
              { label: "Resource group", value: namespace.resourceGroup },
              { label: "Location", value: REGION_LABEL },
              { label: "Subscription", value: SUBSCRIPTION },
              { label: "Subscription ID", value: SUBSCRIPTION_ID },
              { label: "Pricing tier", value: namespace.tier },
              { label: "Throughput units", value: namespace.throughputUnits },
              { label: "Hostname", value: `${namespace.name}.servicebus.windows.net` },
              { label: "Status", value: <StatusIndicator tone="ok">Active</StatusIndicator> },
            ]}
          />
          <Card title="Event hubs">
            <div className="border-t border-[#eef2f7] px-5 py-4">
              <p className="text-[13px] text-[#334a68]">{namespace.eventHubs.length} event hub{namespace.eventHubs.length === 1 ? "" : "s"} in this namespace.</p>
              <Button className="mt-3" onClick={() => go({ name: "eh-namespace", namespace: namespace.name, page: "event-hubs" })}>Manage event hubs</Button>
            </div>
          </Card>
        </>
      )}
      {page === "event-hubs" && (
        <>
          <CommandBar>
            <Command label="+ Create" onClick={onNewHub} />
            {refresh}
            <Command label="Delete" />
          </CommandBar>
          <DataTable
            variant="azure"
            label="Event hubs"
            rows={namespace.eventHubs}
            rowKey={(row) => row.name}
            filterPlaceholder="Search event hubs"
            emptyTitle="No event hubs"
            emptyBody={`Create ${EVENT_HUB_NAME} with 4 partitions.`}
            emptyAction={<Button variant="primary" onClick={onNewHub}>+ Create</Button>}
            columns={[
              { header: "Name", text: (row) => row.name, cell: (row) => <RowLink onClick={() => go({ name: "eh-namespace", namespace: namespace.name, page: "consumer-groups" })}>{row.name}</RowLink> },
              { header: "Status", cell: () => <StatusIndicator tone="ok">Active</StatusIndicator> },
              { header: "Partition count", cell: (row) => row.partitionCount },
              { header: "Retention", cell: (row) => `${row.retentionDays} day${row.retentionDays === 1 ? "" : "s"}` },
              { header: "Consumer groups", cell: (row) => row.consumerGroups.length },
            ]}
          />
        </>
      )}
      {page === "consumer-groups" && (
        <>
          <CommandBar>
            <Command label="+ Create" onClick={hub ? () => onNewConsumer(hub.name) : undefined} />
            {refresh}
            <Command label="Delete" />
          </CommandBar>
          {!hub ? (
            <Alert kind="warning">Create the {EVENT_HUB_NAME} event hub before adding a consumer group.</Alert>
          ) : (
            <>
              <div className="mb-4 max-w-md">
                <Field id="consumer-hub" label="Event hub">
                  <Select
                    id="consumer-hub"
                    value={hub.name}
                    onChange={setHubName}
                    options={namespace.eventHubs.map((item) => ({ value: item.name, label: item.name }))}
                  />
                </Field>
              </div>
              <p className="mb-3 text-[13px] leading-5 text-[#4b607a]">
                A consumer group is an independent view of the event stream. Stream Analytics reads through <strong>{CONSUMER_GROUP_NAME}</strong> without competing with other applications.
              </p>
              <DataTable
                variant="azure"
                label="Consumer groups"
                rows={hub.consumerGroups}
                rowKey={(row) => row.name}
                emptyTitle="No custom consumer groups"
                emptyBody={`Create ${CONSUMER_GROUP_NAME} for the Stream Analytics input.`}
                emptyAction={<Button variant="primary" onClick={() => onNewConsumer(hub.name)}>+ Create</Button>}
                columns={[
                  { header: "Name", text: (row) => row.name, cell: (row) => row.name },
                  { header: "Event hub", cell: () => hub.name },
                  { header: "Created", cell: (row) => formatDate(row.createdAt) },
                ]}
              />
            </>
          )}
        </>
      )}
      {page === "data-generator" && (
        <>
          <Alert kind="info" title="Simulated producer">
            Sends one deterministic batch with valid clicks, a late event inside tolerance, a late event outside tolerance, malformed JSON and a hot partition key.
          </Alert>
          <Card title="Data generator" className="mt-4">
            <div className="space-y-4 border-t border-[#eef2f7] px-5 py-4">
              <p className="text-[13px] leading-5 text-[#334a68]">
                Publish to {EVENT_HUB_NAME}. The batch contains 12 events and deliberately sends two <code>hot-sku</code> events to partition 0 so partition skew is visible in monitoring.
              </p>
              {sendError && <Alert kind="error">{sendError}</Alert>}
              <Button
                variant="primary"
                disabled={!hub}
                onClick={() => {
                  if (!hub) return;
                  const error = onSend(hub.name);
                  setSendError(error);
                }}
              >
                Send events (simulated)
              </Button>
              {lastBatch && (
                <div className="space-y-3">
                  <p className="text-[13px] font-semibold">Last batch: {lastBatch.events.length} events sent at {formatDate(lastBatch.sentAt)}</p>
                  {lastBatch.hotPartition && (
                    <Alert kind="warning">
                      Partition 0 received the hot-key events. The lab intentionally uses a skewed key; a production producer would choose a higher-cardinality partition key.
                    </Alert>
                  )}
                  <DataTable
                    variant="azure"
                    label="Generated events"
                    rows={lastBatch.events}
                    rowKey={(row) => row.id}
                    minWidth={760}
                    columns={[
                      { header: "Event", cell: (row) => row.id },
                      { header: "Status", cell: (row) => <StatusPill tone={row.status === "delivered" ? "on" : row.status === "late" ? "warn" : "off"}>{row.status}</StatusPill> },
                      { header: "Partition", cell: (row) => row.partition },
                      { header: "Category", cell: (row) => row.category },
                      { header: "Latency", cell: (row) => `${row.latencySeconds}s` },
                      { header: "Detail", cell: (row) => row.detail },
                    ]}
                  />
                </div>
              )}
            </div>
          </Card>
        </>
      )}
    </div>
  );
}

function EventHubDialog({
  namespace,
  onClose,
  onCreate,
}: {
  namespace: string;
  onClose: () => void;
  onCreate: (input: { name: string; partitionCount: number; retentionDays: number }) => string | null;
}) {
  const [name, setName] = useState("");
  const [partitions, setPartitions] = useState("4");
  const [error, setError] = useState<string | null>(null);
  return (
    <Modal
      title="Create event hub"
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button
            variant="primary"
            onClick={() => {
              const problem = onCreate({ name, partitionCount: Number(partitions), retentionDays: 1 });
              setError(problem);
            }}
          >
            Create
          </Button>
        </>
      }
    >
      <p className="mb-4 text-[13px] text-[#536780]">Namespace: {namespace}</p>
      {error && <Alert kind="error">{error}</Alert>}
      <div className="mt-3 space-y-4">
        <Field id="event-hub-name" label="Event hub name" description="Use clickstream so the job and Synapse query can find it.">
          <TextInput id="event-hub-name" value={name} onChange={(event) => setName(event.target.value)} autoComplete="off" />
        </Field>
        <Field id="partition-count" label="Partition count" description="Partitions are the unit of parallelism. This lab uses 4.">
          <TextInput id="partition-count" type="number" min={1} max={32} value={partitions} onChange={(event) => setPartitions(event.target.value)} />
        </Field>
        <Field id="retention" label="Message retention (days)">
          <TextInput id="retention" value="1" readOnly />
        </Field>
      </div>
    </Modal>
  );
}

function ConsumerGroupDialog({
  namespace,
  hub,
  onClose,
  onCreate,
}: {
  namespace: string;
  hub: string;
  onClose: () => void;
  onCreate: (name: string) => string | null;
}) {
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  return (
    <Modal
      title="Create consumer group"
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button variant="primary" onClick={() => setError(onCreate(name))}>Create</Button>
        </>
      }
    >
      <p className="mb-4 text-[13px] text-[#536780]">{namespace} / {hub}</p>
      {error && <Alert kind="error">{error}</Alert>}
      <Field id="consumer-group-name" label="Consumer group name" description="Use analytics for the Stream Analytics input.">
        <TextInput id="consumer-group-name" value={name} onChange={(event) => setName(event.target.value)} autoComplete="off" />
      </Field>
    </Modal>
  );
}

/* ------------------------------------------------------------------------ */
/* Data Lake Storage                                                         */
/* ------------------------------------------------------------------------ */

function StorageListView({ sim, go }: { sim: StreamingAnalyticsState; go: Go }) {
  return (
    <div>
      <Breadcrumbs items={[homeCrumb(go), { label: "Data Lake Storage" }]} />
      <PageHeading
        title="Data Lake Storage"
        description="Azure Data Lake Storage Gen2 is Blob Storage with a hierarchical namespace. Create an account with HNS enabled for directories and file-level security."
        actions={<Button variant="primary" onClick={() => go({ name: "storage-create" })}>+ Create</Button>}
      />
      <CommandBar>
        <Command label="+ Create" onClick={() => go({ name: "storage-create" })} />
        {refresh}
        <Command label="Delete" />
      </CommandBar>
      <DataTable
        variant="azure"
        label="Storage accounts"
        rows={sim.storageAccounts}
        rowKey={(row) => row.name}
        filterPlaceholder="Filter for any field..."
        minWidth={760}
        emptyTitle="No storage accounts"
        emptyBody="Create a Standard, LRS, Hot account and turn on hierarchical namespace on the Advanced tab."
        emptyAction={<Button variant="primary" onClick={() => go({ name: "storage-create" })}>+ Create</Button>}
        columns={[
          { header: "Name", text: (row) => row.name, cell: (row) => <RowLink onClick={() => go({ name: "storage-account", account: row.name, page: "overview" })}>{row.name}</RowLink> },
          { header: "Kind", cell: () => "StorageV2" },
          { header: "Performance", cell: (row) => row.performance },
          { header: "Replication", cell: (row) => row.redundancy },
          { header: "Hierarchical namespace", cell: (row) => row.hierarchicalNamespace ? "Enabled" : "Disabled" },
          { header: "Location", cell: () => REGION_LABEL },
        ]}
      />
    </div>
  );
}

function CreateStorageView({
  sim,
  go,
  onCreate,
}: {
  sim: StreamingAnalyticsState;
  go: Go;
  onCreate: (input: {
    name: string;
    region: string;
    performance: "Standard" | "Premium";
    redundancy: "LRS" | "ZRS" | "GRS";
    accessTier: "Hot" | "Cool";
    hierarchicalNamespace: boolean;
  }) => string | null;
}) {
  const [tab, setTab] = useState<"basics" | "advanced" | "review">("basics");
  const [name, setName] = useState("");
  const [performance, setPerformance] = useState<"Standard" | "Premium">("Standard");
  const [redundancy, setRedundancy] = useState<"LRS" | "ZRS" | "GRS">("LRS");
  const [accessTier, setAccessTier] = useState<"Hot" | "Cool">("Hot");
  // Off by default, like the portal. Turning it on makes the account ADLS Gen2.
  const [hns, setHns] = useState(false);
  const [visited, setVisited] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const nameError = validateStorageAccountName(sim, name);
  const performanceError = performance !== "Standard" ? "Use Standard performance for this lab." : null;
  const redundancyError = redundancy !== "LRS" ? "Use LRS so the account has three local copies at lower cost." : null;
  const accessTierError = accessTier !== "Hot" ? "Use Hot because the curated windows are queried frequently." : null;
  const hnsError = !hns ? "Turn on hierarchical namespace to make this an ADLS Gen2 lake." : null;
  const valid = !nameError && !performanceError && !redundancyError && !accessTierError && !hnsError;
  const tabs = [
    { id: "basics", label: "Basics", enabled: true },
    { id: "advanced", label: "Advanced", enabled: true },
    { id: "networking", label: "Networking", enabled: false },
    { id: "data-protection", label: "Data protection", enabled: false },
    { id: "encryption", label: "Encryption", enabled: false },
    { id: "tags", label: "Tags", enabled: false },
    { id: "review", label: "Review + create", enabled: true },
  ];

  return (
    <AzureCreateWizard
      title="Create a storage account"
      breadcrumbs={[homeCrumb(go), storageCrumb(go), { label: "Create a storage account" }]}
      tabs={tabs}
      tab={tab}
      onTab={(next) => {
        if (next === "review") setVisited(true);
        setTab(next as "basics" | "advanced" | "review");
      }}
      valid={valid}
      onCreate={() => setSubmitError(onCreate({ name, region: REGION, performance, redundancy, accessTier, hierarchicalNamespace: hns }))}
      onCancel={() => go({ name: "storage-list" })}
    >
      {tab === "basics" && (
        <>
          <p className="text-[13px] leading-6 text-[#334a68]">
            Azure Storage provides highly available, secure, durable and scalable cloud storage. Data Lake Storage Gen2 adds a hierarchical namespace to Blob Storage.
          </p>
          <ProjectDetails />
          <FormSection title="Instance details">
            <Field
              id="storage-name"
              label="Storage account name"
              description="3 to 24 lowercase letters and numbers. The name must be unique across all of Azure."
              error={name.trim() || visited ? nameError : null}
            >
              <TextInput
                id="storage-name"
                value={name}
                onChange={(event) => { setName(event.target.value); setSubmitError(null); }}
                aria-invalid={Boolean(nameError) || undefined}
                autoComplete="off"
              />
            </Field>
            <RegionField id="storage-region" />
            <RadioCards
              legend="Performance"
              name="performance"
              value={performance}
              onChange={setPerformance}
              options={[
                { value: "Standard", label: "Standard", description: "Recommended for most scenarios (general-purpose v2 account)" },
                { value: "Premium", label: "Premium", description: "Low-latency file or block blob workloads. Not needed for this lab." },
              ]}
            />
            {performanceError && <Alert kind="warning">{performanceError}</Alert>}
            <Field id="storage-redundancy" label="Redundancy" error={redundancyError}>
              <Select
                id="storage-redundancy"
                value={redundancy}
                onChange={(value) => setRedundancy(value as "LRS" | "ZRS" | "GRS")}
                options={[
                  { value: "LRS", label: "Locally-redundant storage (LRS)" },
                  { value: "ZRS", label: "Zone-redundant storage (ZRS)" },
                  { value: "GRS", label: "Geo-redundant storage (GRS)" },
                ]}
              />
            </Field>
            <RadioCards
              legend="Access tier"
              name="access-tier"
              value={accessTier}
              onChange={setAccessTier}
              options={[
                { value: "Hot", label: "Hot", description: "Optimized for frequently accessed data and new curated windows." },
                { value: "Cool", label: "Cool", description: "Lower storage cost, higher access cost and an early deletion window." },
              ]}
            />
            {accessTierError && <Alert kind="warning">{accessTierError}</Alert>}
          </FormSection>
        </>
      )}
      {tab === "advanced" && (
        <FormSection title="Data Lake Storage Gen2">
          <Toggle label="Enable hierarchical namespace" checked={hns} onChange={setHns} />
          <p className="text-[13px] leading-5 text-[#536780]">
            Hierarchical namespace organizes blobs into directories and enables file and directory-level access control. It is required for Azure Data Lake Storage Gen2 and cannot be changed after creation.
          </p>
          {hnsError && <Alert kind="error">{hnsError}</Alert>}
          <Checkbox label="Enable SFTP" checked={false} onChange={() => undefined} disabled />
          <Checkbox label="Enable network file system v3" checked={false} onChange={() => undefined} disabled />
        </FormSection>
      )}
      {tab === "review" && (
        <>
          {nameError && <Alert kind="error">Basics &gt; Storage account name: {nameError}</Alert>}
          {performanceError && <Alert kind="error">Basics &gt; Performance: {performanceError}</Alert>}
          {redundancyError && <Alert kind="error">Basics &gt; Redundancy: {redundancyError}</Alert>}
          {accessTierError && <Alert kind="error">Basics &gt; Access tier: {accessTierError}</Alert>}
          {hnsError && <Alert kind="error">Advanced &gt; Enable hierarchical namespace: {hnsError}</Alert>}
          {submitError && <Alert kind="error">{submitError}</Alert>}
          <ReviewSection
            title="Basics"
            items={[
              ["Subscription", SUBSCRIPTION],
              ["Resource group", RESOURCE_GROUP],
              ["Storage account name", name.trim() || "Not set"],
              ["Location", REGION_LABEL],
              ["Performance", performance],
              ["Replication", redundancy],
              ["Access tier", accessTier],
            ]}
          />
          <ReviewSection
            title="Advanced"
            items={[
              ["Hierarchical namespace", hns ? "Enabled" : "Disabled"],
              ["Secure transfer", "Enabled"],
              ["Allow anonymous access", "Disabled"],
            ]}
          />
        </>
      )}
    </AzureCreateWizard>
  );
}

function StorageAccountView({
  account,
  page,
  go,
  onNewContainer,
}: {
  account: StorageAccount;
  page: StoragePage;
  go: Go;
  onNewContainer: () => void;
}) {
  const pageLabel = { overview: "", containers: "Containers", configuration: "Configuration" }[page];
  return (
    <div>
      <ResourceHeader
        title={pageLabel ? `${account.name} | ${pageLabel}` : account.name}
        subtitle="Storage account"
        icon={<StorageGlyph width={20} height={20} />}
        crumbs={[homeCrumb(go), storageCrumb(go), { label: account.name }]}
      />
      {page === "overview" && (
        <>
          <CommandBar>
            <Command label="Open in Explorer" />
            <Command label="Containers" onClick={() => go({ name: "storage-account", account: account.name, page: "containers" })} />
            {refresh}
            <Command label="Delete" />
          </CommandBar>
          <DetailsCard
            title="Essentials"
            items={[
              { label: "Resource group", value: account.resourceGroup },
              { label: "Location", value: REGION_LABEL },
              { label: "Subscription", value: SUBSCRIPTION },
              { label: "Performance", value: account.performance },
              { label: "Replication", value: account.redundancy },
              { label: "Access tier", value: account.accessTier },
              { label: "Account kind", value: "StorageV2 (general purpose v2)" },
              { label: "Hierarchical namespace", value: account.hierarchicalNamespace ? "Enabled" : "Disabled" },
            ]}
          />
          <Card title="Data Lake Storage Gen2">
            <dl className="grid gap-4 border-t border-[#eef2f7] px-5 py-4 sm:grid-cols-3">
              <KeyValue label="DFS endpoint">{`https://${account.name}.dfs.core.windows.net/`}</KeyValue>
              <KeyValue label="Containers">
                <RowLink onClick={() => go({ name: "storage-account", account: account.name, page: "containers" })}>{account.containers.length} containers</RowLink>
              </KeyValue>
              <KeyValue label="Provisioning state"><StatusIndicator tone="ok">Succeeded</StatusIndicator></KeyValue>
            </dl>
          </Card>
        </>
      )}
      {page === "containers" && (
        <>
          <CommandBar>
            <Command label="+ Create" onClick={onNewContainer} />
            <Command label="Change access level" />
            {refresh}
            <Command label="Delete" />
          </CommandBar>
          <p className="mb-3 text-[13px] leading-5 text-[#4b607a]">
            Containers are file systems in Data Lake Storage Gen2. This lab uses <strong>raw</strong> for source data, <strong>curated</strong> for queryable windows and <strong>errors</strong> for malformed records.
          </p>
          <DataTable
            variant="azure"
            label="Containers"
            rows={account.containers}
            rowKey={(row) => row.name}
            filterPlaceholder="Search containers by prefix"
            minWidth={620}
            emptyTitle="You don't have any containers yet"
            emptyBody="Add raw, curated and errors so the pipeline has landing zones for source, valid and malformed data."
            emptyAction={<Button variant="primary" onClick={onNewContainer}>+ Create</Button>}
            columns={[
              { header: "Name", text: (row) => row.name, cell: (row) => <RowLink onClick={() => go({ name: "storage-container", account: account.name, container: row.name })}>{row.name}</RowLink> },
              { header: "Last modified", cell: (row) => formatDate(row.createdAt) },
              { header: "Public access level", cell: () => "Private" },
              { header: "Lease state", cell: () => "Available" },
              { header: "Blobs", cell: (row) => row.blobs.length },
            ]}
          />
        </>
      )}
      {page === "configuration" && (
        <DetailsCard
          title="Configuration"
          items={[
            { label: "Hierarchical namespace", value: account.hierarchicalNamespace ? "Enabled" : "Disabled" },
            { label: "Performance", value: account.performance },
            { label: "Replication", value: account.redundancy },
            { label: "Default access tier", value: account.accessTier },
            { label: "Secure transfer required", value: "Enabled" },
            { label: "Blob soft delete", value: "Enabled" },
          ]}
        />
      )}
    </div>
  );
}

function ContainerView({
  account,
  container,
  go,
  onOpenBlob,
}: {
  account: StorageAccount;
  container: StorageContainer;
  go: Go;
  onOpenBlob: (blob: string) => void;
}) {
  return (
    <div>
      <ResourceHeader
        title={container.name}
        subtitle="Container"
        icon={<StorageGlyph width={20} height={20} />}
        crumbs={[
          homeCrumb(go),
          storageCrumb(go),
          { label: account.name, onClick: () => go({ name: "storage-account", account: account.name, page: "containers" }) },
          { label: container.name },
        ]}
      />
      <CommandBar>
        <Command label="Upload" />
        <Command label="Change access level" />
        {refresh}
        <Command label="Delete" />
      </CommandBar>
      <DataTable
        variant="azure"
        label={`Blobs in ${container.name}`}
        rows={container.blobs}
        rowKey={(row) => row.name}
        filterPlaceholder="Search blobs by prefix"
        minWidth={680}
        emptyTitle="No blobs"
        emptyBody={container.name === ERRORS_CONTAINER ? "Malformed records appear here after the Data generator sends a batch." : "Window output appears here after the Stream Analytics job starts."}
        columns={[
          {
            header: "Name",
            text: (row) => row.name,
            cell: (row) => (
              <button type="button" onClick={() => onOpenBlob(row.name)} className="inline-flex items-center gap-1.5 font-medium text-[#2453d4] hover:underline">
                <FileIcon width={14} height={14} />
                {row.name}
              </button>
            ),
          },
          { header: "Modified", cell: (row) => formatDate(row.lastModified) },
          { header: "Access tier", cell: () => "Hot (Inferred)" },
          { header: "Blob type", cell: () => "Block blob" },
          { header: "Size", cell: (row) => `${row.sizeBytes} B` },
        ]}
      />
    </div>
  );
}

function ContainerDialog({
  account,
  onClose,
  onCreate,
}: {
  account: StorageAccount | undefined;
  onClose: () => void;
  onCreate: (name: string) => string | null;
}) {
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const validation = validateContainerName(account, name);
  return (
    <Modal
      title="New container"
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button variant="primary" onClick={() => setError(onCreate(name))}>Create</Button>
        </>
      }
    >
      {error && <Alert kind="error">{error}</Alert>}
      <Field id="container-name" label="Name" description="Use raw, curated or errors. Container names use lowercase letters, numbers and hyphens." error={name.trim() ? validation : null}>
        <TextInput id="container-name" value={name} onChange={(event) => setName(event.target.value)} autoComplete="off" />
      </Field>
    </Modal>
  );
}

function BlobDialog({
  account,
  container,
  blob,
  onClose,
}: {
  account: StorageAccount | undefined;
  container: string;
  blob: string;
  onClose: () => void;
}) {
  const item = findContainer(account, container)?.blobs.find((entry) => entry.name === blob);
  return (
    <Modal
      title={blob}
      onClose={onClose}
      wide
      footer={<Button onClick={onClose}>Close</Button>}
    >
      {!item ? (
        <Alert kind="error">The blob was not found.</Alert>
      ) : (
        <div className="space-y-3">
          <p className="text-[13px] text-[#536780]">{account?.name}/{container} · {item.contentType} · {item.sizeBytes} B</p>
          <label htmlFor="blob-content" className="block text-[13px] font-semibold">Blob content</label>
          <textarea id="blob-content" aria-label="Blob content" className={textareaClass} rows={10} readOnly value={item.content} />
        </div>
      )}
    </Modal>
  );
}

/* ------------------------------------------------------------------------ */
/* Stream Analytics                                                          */
/* ------------------------------------------------------------------------ */

function JobListView({ sim, go }: { sim: StreamingAnalyticsState; go: Go }) {
  return (
    <div>
      <Breadcrumbs items={[homeCrumb(go), { label: "Stream Analytics jobs" }]} />
      <PageHeading
        title="Stream Analytics jobs"
        description="Run real-time analytics over streaming data with SQL-like queries, event-time windows and configurable late-arrival handling."
        actions={<Button variant="primary" onClick={() => go({ name: "sa-job-create" })}>+ Create</Button>}
      />
      <CommandBar>
        <Command label="+ Create" onClick={() => go({ name: "sa-job-create" })} />
        {refresh}
        <Command label="Delete" />
      </CommandBar>
      <DataTable
        variant="azure"
        label="Stream Analytics jobs"
        rows={sim.jobs}
        rowKey={(row) => row.name}
        filterPlaceholder="Filter for any field..."
        minWidth={720}
        emptyTitle="No Stream Analytics jobs"
        emptyBody={`Create ${JOB_NAME} with Cloud hosting and 3 streaming units.`}
        emptyAction={<Button variant="primary" onClick={() => go({ name: "sa-job-create" })}>+ Create</Button>}
        columns={[
          { header: "Name", text: (row) => row.name, cell: (row) => <RowLink onClick={() => go({ name: "sa-job", job: row.name, page: "overview" })}>{row.name}</RowLink> },
          { header: "Status", cell: (row) => <StatusIndicator tone={row.status === "Running" ? "ok" : "stopped"}>{row.status}</StatusIndicator> },
          { header: "Hosting", cell: (row) => row.hosting === "cloud" ? "Cloud" : "Edge" },
          { header: "Streaming units", cell: (row) => row.streamingUnits },
          { header: "Inputs", cell: (row) => row.inputs.length },
          { header: "Outputs", cell: (row) => row.outputs.length },
          { header: "Location", cell: () => REGION_LABEL },
        ]}
      />
    </div>
  );
}

function CreateJobView({
  sim,
  go,
  onCreate,
}: {
  sim: StreamingAnalyticsState;
  go: Go;
  onCreate: (input: { name: string; region: string; hosting: HostingEnvironment; streamingUnits: number }) => string | null;
}) {
  const [tab, setTab] = useState<"basics" | "review">("basics");
  const [name, setName] = useState("");
  const [hosting, setHosting] = useState<HostingEnvironment>("cloud");
  const [units, setUnits] = useState("3");
  const [submitError, setSubmitError] = useState<string | null>(null);
  const unitCount = Number(units);
  const nameError = !name.trim() ? "Enter a job name." : findJob(sim, name) ? `A job named ${name} already exists.` : null;
  const unitsError = !Number.isInteger(unitCount) || unitCount < 1 || unitCount > 192 ? "Streaming units must be a whole number from 1 to 192." : null;
  const hostingError = hosting !== "cloud" ? "Use Cloud hosting for Event Hubs and Data Lake Storage." : null;
  const valid = !nameError && !unitsError && !hostingError;
  return (
    <AzureCreateWizard
      title="New Stream Analytics job"
      breadcrumbs={[homeCrumb(go), jobsCrumb(go), { label: "New Stream Analytics job" }]}
      tabs={[
        { id: "basics", label: "Basics", enabled: true },
        { id: "tags", label: "Tags", enabled: false },
        { id: "review", label: "Review + create", enabled: true },
      ]}
      tab={tab}
      onTab={(next) => setTab(next as "basics" | "review")}
      valid={valid}
      onCreate={() => setSubmitError(onCreate({ name, region: REGION, hosting, streamingUnits: unitCount }))}
      onCancel={() => go({ name: "sa-jobs" })}
    >
      {tab === "basics" && (
        <>
          <ProjectDetails />
          <FormSection title="Job details">
            <Field id="job-name" label="Job name" description="Use click-analytics for the input, output and query references." error={nameError}>
              <TextInput id="job-name" value={name} onChange={(event) => { setName(event.target.value); setSubmitError(null); }} autoComplete="off" />
            </Field>
            <RegionField id="job-region" />
            <RadioCards
              legend="Hosting environment"
              name="hosting"
              value={hosting}
              onChange={setHosting}
              options={[
                { value: "cloud", label: "Cloud", description: "Run the job in Azure with managed scale and connectors." },
                { value: "edge", label: "Edge", description: "Run on an IoT Edge device. Not part of this lab." },
              ]}
            />
            {hostingError && <Alert kind="warning">{hostingError}</Alert>}
            <Field id="streaming-units" label="Streaming units" description="One streaming unit is a blend of CPU and memory. Use 3 for this lab." error={unitsError}>
              <TextInput id="streaming-units" type="number" min={1} max={192} value={units} onChange={(event) => setUnits(event.target.value)} />
            </Field>
            {submitError && <Alert kind="error">{submitError}</Alert>}
          </FormSection>
        </>
      )}
      {tab === "review" && (
        <>
          {nameError && <Alert kind="error">Basics &gt; Job name: {nameError}</Alert>}
          {hostingError && <Alert kind="error">Basics &gt; Hosting environment: {hostingError}</Alert>}
          {unitsError && <Alert kind="error">Basics &gt; Streaming units: {unitsError}</Alert>}
          {submitError && <Alert kind="error">{submitError}</Alert>}
          <ReviewSection
            title="Basics"
            items={[
              ["Subscription", SUBSCRIPTION],
              ["Resource group", RESOURCE_GROUP],
              ["Job name", name.trim() || "Not set"],
              ["Location", REGION_LABEL],
              ["Hosting environment", hosting === "cloud" ? "Cloud" : "Edge"],
              ["Streaming units", units || "Not set"],
            ]}
          />
        </>
      )}
    </AzureCreateWizard>
  );
}

function JobView({
  job,
  page,
  sim,
  go,
  onAddInput,
  onAddOutput,
  onStart,
  onStop,
  onSaveQuery,
  onSaveOrdering,
}: {
  job: StreamAnalyticsJob;
  page: JobPage;
  sim: StreamingAnalyticsState;
  go: Go;
  onAddInput: () => void;
  onAddOutput: () => void;
  onStart: () => void;
  onStop: () => void;
  onSaveQuery: (query: string) => string | null;
  onSaveOrdering: (ordering: EventOrdering) => string | null;
}) {
  const pageLabel = {
    overview: "",
    inputs: "Inputs",
    outputs: "Outputs",
    query: "Query",
    "event-ordering": "Event ordering",
    monitoring: "Monitoring",
  }[page];
  const input = findInput(job, INPUT_ALIAS);
  const output = findOutput(job, OUTPUT_ALIAS);

  return (
    <div>
      <ResourceHeader
        title={pageLabel ? `${job.name} | ${pageLabel}` : job.name}
        subtitle="Stream Analytics job"
        icon={<ServerGlyph width={20} height={20} />}
        crumbs={[homeCrumb(go), jobsCrumb(go), { label: job.name }]}
      />
      {page === "overview" && (
        <>
          <CommandBar>
            <Command label="Start" onClick={onStart} />
            <Command label="Stop" onClick={job.status === "Running" ? onStop : undefined} />
            {refresh}
            <Command label="Delete" />
          </CommandBar>
          <DetailsCard
            title="Essentials"
            items={[
              { label: "Resource group", value: job.resourceGroup },
              { label: "Location", value: REGION_LABEL },
              { label: "Subscription", value: SUBSCRIPTION },
              { label: "Status", value: <StatusIndicator tone={job.status === "Running" ? "ok" : "stopped"}>{job.status}</StatusIndicator> },
              { label: "Hosting environment", value: job.hosting === "cloud" ? "Cloud" : "Edge" },
              { label: "Streaming units", value: job.streamingUnits },
              { label: "Inputs", value: job.inputs.length },
              { label: "Outputs", value: job.outputs.length },
              { label: "Runs", value: job.runs },
            ]}
          />
          <Card title="Job topology">
            <div className="space-y-3 border-t border-[#eef2f7] px-5 py-4">
              <p className="text-[13px] leading-5 text-[#334a68]">
                {input ? `${input.name}: ${input.namespace}/${input.eventHub} through ${input.consumerGroup} (${input.serialization})` : "No input configured"}
              </p>
              <p className="text-[13px] leading-5 text-[#334a68]">
                {output ? `${output.name}: ${output.account}/${output.container}/${output.pathPattern} (${output.errorPolicy} on errors)` : "No output configured"}
              </p>
              <div className="flex flex-wrap gap-2">
                <Button onClick={() => go({ name: "sa-job", job: job.name, page: "query" })}>Open Query</Button>
                <Button onClick={() => go({ name: "sa-job", job: job.name, page: "monitoring" })}>Open monitoring</Button>
              </div>
            </div>
          </Card>
        </>
      )}
      {page === "inputs" && (
        <>
          <CommandBar>
            <Command label="+ Add input" onClick={onAddInput} />
            {refresh}
            <Command label="Delete" />
          </CommandBar>
          <DataTable
            variant="azure"
            label="Inputs"
            rows={job.inputs}
            rowKey={(row) => row.name}
            emptyTitle="No inputs"
            emptyBody={`Add ${INPUT_ALIAS} from Event Hubs with the ${CONSUMER_GROUP_NAME} consumer group and JSON serialization.`}
            emptyAction={<Button variant="primary" onClick={onAddInput}>+ Add input</Button>}
            columns={[
              { header: "Name", text: (row) => row.name, cell: (row) => row.name },
              { header: "Source type", cell: (row) => row.source },
              { header: "Namespace", cell: (row) => row.namespace },
              { header: "Event hub", cell: (row) => row.eventHub },
              { header: "Consumer group", cell: (row) => row.consumerGroup },
              { header: "Serialization", cell: (row) => row.serialization },
            ]}
          />
        </>
      )}
      {page === "outputs" && (
        <>
          <CommandBar>
            <Command label="+ Add output" onClick={onAddOutput} />
            {refresh}
            <Command label="Delete" />
          </CommandBar>
          <p className="mb-3 text-[13px] leading-5 text-[#4b607a]">
            {OUTPUT_ALIAS} writes valid windows to curated. You can also add an output named errors to the errors container for malformed records.
          </p>
          <DataTable
            variant="azure"
            label="Outputs"
            rows={job.outputs}
            rowKey={(row) => row.name}
            emptyTitle="No outputs"
            emptyBody={`Add ${OUTPUT_ALIAS} to the curated container with ${OUTPUT_PATH_PATTERN} and the Drop error policy.`}
            emptyAction={<Button variant="primary" onClick={onAddOutput}>+ Add output</Button>}
            columns={[
              { header: "Name", text: (row) => row.name, cell: (row) => row.name },
              { header: "Sink", cell: (row) => row.sink },
              { header: "Storage account", cell: (row) => row.account },
              { header: "Container", cell: (row) => row.container },
              { header: "Path pattern", cell: (row) => row.pathPattern },
              { header: "Error policy", cell: (row) => row.errorPolicy },
            ]}
          />
        </>
      )}
      {page === "query" && (
        <QueryPage job={job} go={go} onStart={onStart} onSave={onSaveQuery} />
      )}
      {page === "event-ordering" && (
        <EventOrderingPage job={job} onSave={onSaveOrdering} />
      )}
      {page === "monitoring" && (
        <MonitoringPage job={job} sim={sim} />
      )}
    </div>
  );
}

/** The portal opens a new job's query with this placeholder template. */
const STARTER_STREAM_QUERY = `SELECT
    *
INTO
    [YourOutputAlias]
FROM
    [YourInputAlias]`;

function QueryPage({
  job,
  go,
  onStart,
  onSave,
}: {
  job: StreamAnalyticsJob;
  go: Go;
  onStart: () => void;
  onSave: (query: string) => string | null;
}) {
  const [query, setQuery] = useState(job.query || STARTER_STREAM_QUERY);
  const [error, setError] = useState<string | null>(null);
  const validation = validateStreamingQuery(query);
  return (
    <>
      <CommandBar>
        <Command label="Save query" onClick={() => setError(onSave(query))} />
        <Command label="Start" onClick={onStart} />
        <Command label="Event ordering" onClick={() => go({ name: "sa-job", job: job.name, page: "event-ordering" })} />
        {refresh}
      </CommandBar>
      <Card title="Query">
        <div className="space-y-4 border-t border-[#eef2f7] px-5 py-4">
          <p className="text-[13px] leading-5 text-[#4b607a]">
            Use SAQL against {INPUT_ALIAS}. <code>TIMESTAMP BY event_time</code> chooses event time, <code>TumblingWindow(second, 60)</code> creates one-minute buckets and <code>INTO {OUTPUT_ALIAS}</code> writes to the curated lake.
          </p>
          {error && <Alert kind="error">{error}</Alert>}
          {job.querySaved && !error && <Alert kind="success">Query saved. Start the job with Start time: Now to emit the windows.</Alert>}
          <Field id="streaming-query" label="Query" error={query.trim() && !job.querySaved ? validation : null}>
            <textarea
              id="streaming-query"
              aria-label="Query"
              className={textareaClass}
              rows={12}
              value={query}
              onChange={(event) => { setQuery(event.target.value); setError(null); }}
              spellCheck={false}
            />
          </Field>
          <div className="flex flex-wrap gap-2">
            <Button variant="primary" onClick={() => setError(onSave(query))}>Save query</Button>
            <Button onClick={onStart}>Start</Button>
          </div>
          <details className="rounded-lg border border-[#e3e9f2] px-4 py-3 text-[13px]">
            <summary className="cursor-pointer font-semibold text-[#142d4e]">Example: count clicks per category every minute</summary>
            <pre className="mt-3 overflow-x-auto whitespace-pre text-[12.5px] leading-5 text-[#334a68]">{DEFAULT_STREAM_QUERY}</pre>
          </details>
          <p className="text-[12.5px] leading-5 text-[#536780]">
            Watermarks use event ordering policy. Set late-arrival and out-of-order tolerances on the Event ordering page, not in the query.
          </p>
        </div>
      </Card>
    </>
  );
}

function EventOrderingPage({
  job,
  onSave,
}: {
  job: StreamAnalyticsJob;
  onSave: (ordering: EventOrdering) => string | null;
}) {
  const [late, setLate] = useState(String(job.eventOrdering.lateArrivalToleranceSeconds));
  const [outOfOrder, setOutOfOrder] = useState(String(job.eventOrdering.outOfOrderToleranceSeconds));
  const [action, setAction] = useState<OutOfOrderAction>(job.eventOrdering.action);
  const [error, setError] = useState<string | null>(null);
  const ordering: EventOrdering = {
    lateArrivalToleranceSeconds: Number(late),
    outOfOrderToleranceSeconds: Number(outOfOrder),
    action,
  };
  const validation = validateEventOrdering(ordering);
  return (
    <>
      <CommandBar>
        <Command label="Save event ordering" onClick={() => setError(onSave(ordering))} />
        {refresh}
      </CommandBar>
      <Card title="Event ordering">
        <div className="space-y-4 border-t border-[#eef2f7] px-5 py-4">
          <p className="text-[13px] leading-5 text-[#4b607a]">
            Stream Analytics uses the event-time watermark to close windows. Late-arrival tolerance decides how long a window waits. Out-of-order tolerance decides how long events can arrive out of sequence before the selected action runs.
          </p>
          {error && <Alert kind="error">{error}</Alert>}
          {job.eventOrdering.lateArrivalToleranceSeconds === 30 && job.eventOrdering.outOfOrderToleranceSeconds === 10 && !error && (
            <Alert kind="success">Late arrival 30 seconds and out-of-order 10 seconds are configured.</Alert>
          )}
          <Field id="late-arrival" label="Late arrival tolerance (seconds)" description="Use 30 seconds for this lab." error={validation}>
            <TextInput id="late-arrival" type="number" min={0} value={late} onChange={(event) => { setLate(event.target.value); setError(null); }} />
          </Field>
          <Field id="out-of-order" label="Out-of-order tolerance (seconds)" description="Use 10 seconds for this lab." error={validation}>
            <TextInput id="out-of-order" type="number" min={0} value={outOfOrder} onChange={(event) => { setOutOfOrder(event.target.value); setError(null); }} />
          </Field>
          <Field id="out-of-order-action" label="Out-of-order action" description="Adjust moves the event to the correct position. Drop discards events outside the tolerance.">
            <Select
              id="out-of-order-action"
              value={action}
              onChange={(value) => setAction(value as OutOfOrderAction)}
              options={[
                { value: "Adjust", label: "Adjust" },
                { value: "Drop", label: "Drop" },
              ]}
            />
          </Field>
          <Button variant="primary" onClick={() => setError(onSave(ordering))}>Save event ordering</Button>
        </div>
      </Card>
    </>
  );
}

function MonitoringPage({ job, sim }: { job: StreamAnalyticsJob; sim: StreamingAnalyticsState }) {
  const batches = sim.batches.length;
  return (
    <>
      <Alert kind="info" title="Monitoring (simulated)">
        Metrics change when the learner starts the job or sends a sample batch. No background timers run in this lab.
      </Alert>
      <div className="mt-4" />
      <DetailsCard
        title="Job monitoring"
        items={[
          { label: "Status", value: <StatusIndicator tone={job.status === "Running" ? "ok" : "stopped"}>{job.status}</StatusIndicator> },
          { label: "Input events", value: job.metrics.inputEvents },
          { label: "Output events", value: job.metrics.outputEvents },
          { label: "Watermark delay", value: `${job.metrics.watermarkDelaySeconds}s` },
          { label: "Late events", value: job.metrics.lateEvents },
          { label: "Dropped events", value: job.metrics.droppedEvents },
          { label: "Malformed events", value: job.metrics.malformedEvents },
          { label: "Throughput", value: `${job.metrics.throughputEventsPerSecond.toFixed(1)} events/s` },
          { label: "Sample batches", value: batches },
        ]}
      />
      <DataTable
        variant="azure"
        label="Output windows"
        rows={job.windows}
        rowKey={(row) => `${row.source}-${row.category}-${row.windowEnd}`}
        minWidth={640}
        emptyTitle="No output windows"
        emptyBody="Start the job to emit one-minute windows into curated/clicks."
        columns={[
          { header: "Category", cell: (row) => row.category },
          { header: "Window end", cell: (row) => formatDate(row.windowEnd) },
          { header: "Event count", cell: (row) => row.eventCount },
          { header: "Total duration (ms)", cell: (row) => row.totalDurationMs },
          { header: "Source", cell: (row) => row.source === "start" ? "Initial run" : "Generated batch" },
        ]}
      />
    </>
  );
}

function InputDialog({
  sim,
  job,
  onClose,
  onCreate,
}: {
  sim: StreamingAnalyticsState;
  job: StreamAnalyticsJob | undefined;
  onClose: () => void;
  onCreate: (input: { name: string; namespace: string; eventHub: string; consumerGroup: string; serialization: "JSON" | "Avro" | "CSV" }) => string | null;
}) {
  const firstNamespace = labNamespace(sim);
  const firstHub = labHub(sim);
  const [name, setName] = useState(INPUT_ALIAS);
  const [namespace, setNamespace] = useState(firstNamespace?.name ?? "");
  const [eventHub, setEventHub] = useState(firstHub?.name ?? EVENT_HUB_NAME);
  const [consumerGroup, setConsumerGroup] = useState(CONSUMER_GROUP_NAME);
  const [serialization, setSerialization] = useState<"JSON" | "Avro" | "CSV">("JSON");
  const [error, setError] = useState<string | null>(null);
  const selectedNamespace = findNamespace(sim, namespace);
  const selectedHub = findEventHub(selectedNamespace, eventHub);
  const hubOptions = selectedNamespace?.eventHubs ?? [];
  const groupOptions = selectedHub?.consumerGroups ?? [];
  return (
    <Modal
      title="Add input"
      onClose={onClose}
      wide
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button variant="primary" onClick={() => setError(onCreate({ name, namespace, eventHub, consumerGroup, serialization }))}>Add input</Button>
        </>
      }
    >
      <p className="mb-4 text-[13px] text-[#536780]">Job: {job?.name}</p>
      {error && <Alert kind="error">{error}</Alert>}
      <div className="mt-3 grid gap-4 sm:grid-cols-2">
        <Field id="input-alias" label="Input alias">
          <TextInput id="input-alias" value={name} onChange={(event) => setName(event.target.value)} autoComplete="off" />
        </Field>
        <Field id="input-source" label="Source type">
          <Select id="input-source" value="Event Hubs" onChange={() => undefined} options={[{ value: "Event Hubs", label: "Event Hub" }]} />
        </Field>
        <Field id="input-namespace" label="Event Hubs namespace">
          <Select
            id="input-namespace"
            value={namespace}
            onChange={(value) => {
              setNamespace(value);
              const nextHub = findNamespace(sim, value)?.eventHubs[0];
              setEventHub(nextHub?.name ?? "");
              setConsumerGroup(nextHub?.consumerGroups[0]?.name ?? "");
            }}
            options={sim.namespaces.map((item) => ({ value: item.name, label: item.name }))}
          />
        </Field>
        <Field id="input-event-hub" label="Event hub name">
          <Select
            id="input-event-hub"
            value={eventHub}
            onChange={(value) => {
              setEventHub(value);
              setConsumerGroup(findEventHub(selectedNamespace, value)?.consumerGroups[0]?.name ?? "");
            }}
            options={hubOptions.map((item) => ({ value: item.name, label: item.name }))}
          />
        </Field>
        <Field id="input-consumer-group" label="Consumer group">
          <Select
            id="input-consumer-group"
            value={consumerGroup}
            onChange={setConsumerGroup}
            options={groupOptions.length ? groupOptions.map((item) => ({ value: item.name, label: item.name })) : [{ value: "", label: "Create a consumer group first", disabled: true }]}
          />
        </Field>
        <Field id="input-serialization" label="Event serialization format">
          <Select
            id="input-serialization"
            value={serialization}
            onChange={(value) => setSerialization(value as "JSON" | "Avro" | "CSV")}
            options={[
              { value: "JSON", label: "JSON" },
              { value: "Avro", label: "Avro" },
              { value: "CSV", label: "CSV" },
            ]}
          />
        </Field>
      </div>
    </Modal>
  );
}

function OutputDialog({
  sim,
  job,
  onClose,
  onCreate,
}: {
  sim: StreamingAnalyticsState;
  job: StreamAnalyticsJob | undefined;
  onClose: () => void;
  onCreate: (input: { name: string; sink: "Data Lake Storage Gen2" | "Blob storage"; account: string; container: string; pathPattern: string; errorPolicy: ErrorPolicy }) => string | null;
}) {
  const firstAccount = labAccount(sim);
  const [name, setName] = useState(OUTPUT_ALIAS);
  const [sink, setSink] = useState<"Data Lake Storage Gen2" | "Blob storage">("Data Lake Storage Gen2");
  const [account, setAccount] = useState(firstAccount?.name ?? "");
  const [container, setContainer] = useState(CURATED_CONTAINER);
  const [pathPattern, setPathPattern] = useState(OUTPUT_PATH_PATTERN);
  const [errorPolicy, setErrorPolicy] = useState<ErrorPolicy>("Drop");
  const [error, setError] = useState<string | null>(null);
  const selectedAccount = findStorageAccount(sim, account);
  const containers = selectedAccount?.containers ?? [];
  return (
    <Modal
      title="Add output"
      onClose={onClose}
      wide
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button variant="primary" onClick={() => setError(onCreate({ name, sink, account, container, pathPattern, errorPolicy }))}>Add output</Button>
        </>
      }
    >
      <p className="mb-4 text-[13px] text-[#536780]">Job: {job?.name}</p>
      {error && <Alert kind="error">{error}</Alert>}
      <div className="mt-3 grid gap-4 sm:grid-cols-2">
        <Field id="output-alias" label="Output alias">
          <TextInput id="output-alias" value={name} onChange={(event) => setName(event.target.value)} autoComplete="off" />
        </Field>
        <Field id="output-sink" label="Sink">
          <Select
            id="output-sink"
            value={sink}
            onChange={(value) => setSink(value as "Data Lake Storage Gen2" | "Blob storage")}
            options={[
              { value: "Data Lake Storage Gen2", label: "Data Lake Storage Gen2" },
              { value: "Blob storage", label: "Blob storage" },
            ]}
          />
        </Field>
        <Field id="output-account" label="Storage account">
          <Select
            id="output-account"
            value={account}
            onChange={(value) => {
              setAccount(value);
              const nextAccount = findStorageAccount(sim, value);
              setContainer(findContainer(nextAccount, CURATED_CONTAINER)?.name ?? nextAccount?.containers[0]?.name ?? "");
            }}
            options={sim.storageAccounts.map((item) => ({ value: item.name, label: item.name }))}
          />
        </Field>
        <Field id="output-container" label="Container">
          <Select
            id="output-container"
            value={container}
            onChange={(value) => {
              setContainer(value);
              if (name === OUTPUT_ALIAS && value === CURATED_CONTAINER) setPathPattern(OUTPUT_PATH_PATTERN);
            }}
            options={containers.map((item) => ({ value: item.name, label: item.name }))}
          />
        </Field>
        <Field id="output-path" label="Path pattern" description="Use clicks/{date}/{time} for the curated output.">
          <TextInput id="output-path" value={pathPattern} onChange={(event) => setPathPattern(event.target.value)} />
        </Field>
        <Field id="output-error-policy" label="Error policy" description="Drop removes a failed write. Retry keeps trying until the write succeeds.">
          <Select
            id="output-error-policy"
            value={errorPolicy}
            onChange={(value) => setErrorPolicy(value as ErrorPolicy)}
            options={[
              { value: "Drop", label: "Drop" },
              { value: "Retry", label: "Retry" },
            ]}
          />
        </Field>
      </div>
      {name === ERRORS_OUTPUT_ALIAS && (
        <p className="mt-3 text-[12.5px] text-[#536780]">Recommended: container errors, path {ERRORS_PATH_PATTERN}.</p>
      )}
    </Modal>
  );
}

function StartJobDialog({
  job,
  onClose,
  onStart,
}: {
  job: StreamAnalyticsJob | undefined;
  onClose: () => void;
  onStart: (startTime: "Now" | "When last stopped" | "Custom time") => string | null;
}) {
  const [startTime, setStartTime] = useState<"Now" | "When last stopped" | "Custom time">("Now");
  const [error, setError] = useState<string | null>(null);
  return (
    <Modal
      title="Start job"
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button variant="primary" onClick={() => setError(onStart(startTime))}>Start job</Button>
        </>
      }
    >
      <p className="mb-4 text-[13px] text-[#536780]">Start {job?.name}. The simulator runs one deterministic pass and writes window files to the curated output.</p>
      {error && <Alert kind="error">{error}</Alert>}
      <Field id="start-time" label="Start time" description="Now starts from the current point in the stream.">
        <Select
          id="start-time"
          value={startTime}
          onChange={(value) => setStartTime(value as "Now" | "When last stopped" | "Custom time")}
          options={[
            { value: "Now", label: "Now" },
            { value: "When last stopped", label: "When last stopped" },
            { value: "Custom time", label: "Custom time", disabled: true },
          ]}
        />
      </Field>
      <p className="mt-3 text-[12.5px] text-[#536780]">This is a simulated start. No Azure resources are created.</p>
    </Modal>
  );
}

/* ------------------------------------------------------------------------ */
/* Synapse Analytics                                                         */
/* ------------------------------------------------------------------------ */

function WorkspaceListView({ sim, go }: { sim: StreamingAnalyticsState; go: Go }) {
  return (
    <div>
      <Breadcrumbs items={[homeCrumb(go), { label: "Synapse workspaces" }]} />
      <PageHeading
        title="Azure Synapse Analytics"
        description="Synapse serverless SQL queries data in your lake without a dedicated SQL pool. Create a workspace linked to the curated Data Lake file system."
        actions={<Button variant="primary" onClick={() => go({ name: "synapse-create" })}>+ Create</Button>}
      />
      <CommandBar>
        <Command label="+ Create" onClick={() => go({ name: "synapse-create" })} />
        {refresh}
        <Command label="Delete" />
      </CommandBar>
      <DataTable
        variant="azure"
        label="Synapse workspaces"
        rows={sim.workspaces}
        rowKey={(row) => row.name}
        filterPlaceholder="Filter for any field..."
        minWidth={720}
        emptyTitle="No Synapse workspaces"
        emptyBody="Create a workspace using the Data Lake Storage Gen2 account and curated file system."
        emptyAction={<Button variant="primary" onClick={() => go({ name: "synapse-create" })}>+ Create</Button>}
        columns={[
          { header: "Name", text: (row) => row.name, cell: (row) => <RowLink onClick={() => go({ name: "synapse-workspace", workspace: row.name, page: "overview" })}>{row.name}</RowLink> },
          { header: "Status", cell: () => <StatusIndicator tone="ok">Online</StatusIndicator> },
          { header: "Managed virtual network", cell: () => "Disabled" },
          { header: "Data Lake account", cell: (row) => row.account },
          { header: "File system", cell: (row) => row.fileSystem },
          { header: "Location", cell: () => REGION_LABEL },
        ]}
      />
    </div>
  );
}

function CreateWorkspaceView({
  sim,
  go,
  onCreate,
}: {
  sim: StreamingAnalyticsState;
  go: Go;
  onCreate: (input: {
    name: string;
    region: string;
    account: string;
    fileSystem: string;
    sqlAdmin: string;
    managedIdentity: boolean;
  }) => string | null;
}) {
  const accounts = sim.storageAccounts.filter((account) => account.hierarchicalNamespace);
  const [tab, setTab] = useState<"basics" | "security" | "review">("basics");
  const [name, setName] = useState("");
  const [account, setAccount] = useState(accounts[0]?.name ?? "");
  const [fileSystem, setFileSystem] = useState(CURATED_CONTAINER);
  const [sqlAdmin, setSqlAdmin] = useState("sqladmin");
  const [sqlPassword, setSqlPassword] = useState("LabPassw0rd!");
  const [managedIdentity, setManagedIdentity] = useState(true);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const selectedAccount = findStorageAccount(sim, account);
  const nameError = validateWorkspaceName(sim, name);
  const accountError = !account ? "Create the Data Lake Storage Gen2 account first." : null;
  const fileSystemError = !findContainer(selectedAccount, fileSystem) ? `Create the ${CURATED_CONTAINER} file system first.` : null;
  const adminError = !sqlAdmin.trim() ? "Enter a SQL admin login." : null;
  const passwordError = sqlPassword.length < 8 ? "Use at least 8 characters for the simulated SQL admin password." : null;
  const identityError = !managedIdentity ? "Turn on managed identity so Synapse can read the lake." : null;
  const valid = !nameError && !accountError && !fileSystemError && !adminError && !passwordError && !identityError;
  return (
    <AzureCreateWizard
      title="Create Synapse workspace"
      breadcrumbs={[homeCrumb(go), synapseCrumb(go), { label: "Create Synapse workspace" }]}
      tabs={[
        { id: "basics", label: "Basics", enabled: true },
        { id: "security", label: "Security", enabled: true },
        { id: "networking", label: "Networking", enabled: false },
        { id: "tags", label: "Tags", enabled: false },
        { id: "review", label: "Review + create", enabled: true },
      ]}
      tab={tab}
      onTab={(next) => setTab(next as "basics" | "security" | "review")}
      valid={valid}
      onCreate={() => setSubmitError(onCreate({ name, region: REGION, account, fileSystem, sqlAdmin, managedIdentity }))}
      onCancel={() => go({ name: "synapse-workspaces" })}
    >
      {tab === "basics" && (
        <>
          <ProjectDetails />
          <FormSection title="Workspace details">
            <Field id="workspace-name" label="Workspace name" description="Use a globally unique name, for example syn-clickstream-lab." error={nameError}>
              <TextInput id="workspace-name" value={name} onChange={(event) => { setName(event.target.value); setSubmitError(null); }} autoComplete="off" />
            </Field>
            <RegionField id="workspace-region" />
            <Field id="workspace-account" label="Data Lake Storage Gen2 account" description="The workspace's managed identity receives Storage Blob Data Contributor on this account." error={accountError}>
              <Select
                id="workspace-account"
                value={account}
                onChange={(value) => {
                  setAccount(value);
                  const next = findStorageAccount(sim, value);
                  setFileSystem(findContainer(next, CURATED_CONTAINER)?.name ?? next?.containers[0]?.name ?? "");
                }}
                options={accounts.length ? accounts.map((item) => ({ value: item.name, label: item.name })) : [{ value: "", label: "Create an HNS-enabled account first", disabled: true }]}
              />
            </Field>
            <Field id="workspace-filesystem" label="File system" description="Use curated for the window files." error={fileSystemError}>
              <Select
                id="workspace-filesystem"
                value={fileSystem}
                onChange={setFileSystem}
                options={(selectedAccount?.containers ?? []).map((item) => ({ value: item.name, label: item.name }))}
              />
            </Field>
            <Checkbox
              label="Use managed identity for Data Lake access"
              description="Grants the workspace identity Storage Blob Data Contributor on the selected account (simulated)."
              checked={managedIdentity}
              onChange={setManagedIdentity}
            />
            {identityError && <Alert kind="warning">{identityError}</Alert>}
            {submitError && <Alert kind="error">{submitError}</Alert>}
          </FormSection>
        </>
      )}
      {tab === "security" && (
        <FormSection title="SQL admin credentials">
          <Field id="sql-admin" label="SQL admin login" error={adminError}>
            <TextInput id="sql-admin" value={sqlAdmin} onChange={(event) => setSqlAdmin(event.target.value)} autoComplete="off" />
          </Field>
          <Field id="sql-password" label="SQL admin password" description="Simulated credential only. Use at least 8 characters." error={passwordError}>
            <TextInput id="sql-password" type="password" value={sqlPassword} onChange={(event) => setSqlPassword(event.target.value)} autoComplete="new-password" />
          </Field>
        </FormSection>
      )}
      {tab === "review" && (
        <>
          {nameError && <Alert kind="error">Basics &gt; Workspace name: {nameError}</Alert>}
          {accountError && <Alert kind="error">Basics &gt; Data Lake Storage Gen2 account: {accountError}</Alert>}
          {fileSystemError && <Alert kind="error">Basics &gt; File system: {fileSystemError}</Alert>}
          {identityError && <Alert kind="error">Basics &gt; Managed identity: {identityError}</Alert>}
          {adminError && <Alert kind="error">Security &gt; SQL admin login: {adminError}</Alert>}
          {passwordError && <Alert kind="error">Security &gt; SQL admin password: {passwordError}</Alert>}
          {submitError && <Alert kind="error">{submitError}</Alert>}
          <ReviewSection
            title="Basics"
            items={[
              ["Subscription", SUBSCRIPTION],
              ["Resource group", RESOURCE_GROUP],
              ["Workspace name", name.trim() || "Not set"],
              ["Location", REGION_LABEL],
              ["Data Lake account", account || "Not set"],
              ["File system", fileSystem || "Not set"],
              ["Managed identity access", managedIdentity ? "Enabled" : "Disabled"],
            ]}
          />
          <ReviewSection title="Security" items={[["SQL admin login", sqlAdmin || "Not set"], ["SQL admin password", "••••••••"]]} />
        </>
      )}
    </AzureCreateWizard>
  );
}

function WorkspaceView({
  workspace,
  page,
  sim,
  go,
  onRunQuery,
  onValidate,
}: {
  workspace: SynapseWorkspace;
  page: SynapsePage;
  sim: StreamingAnalyticsState;
  go: Go;
  onRunQuery: (query: string) => string | null;
  onValidate: () => string | null;
}) {
  const pageLabel = { overview: "", develop: "Develop", "sql-script": "SQL script", data: "Data" }[page];
  return (
    <div>
      <ResourceHeader
        title={page === "overview" ? workspace.name : `${workspace.name} | ${pageLabel}`}
        subtitle="Synapse workspace"
        icon={<ServerGlyph width={20} height={20} />}
        crumbs={[homeCrumb(go), synapseCrumb(go), { label: workspace.name }]}
      />
      {page === "overview" && (
        <>
          <CommandBar>
            <Command label="Open Synapse Studio" onClick={() => go({ name: "synapse-workspace", workspace: workspace.name, page: "develop" })} />
            {refresh}
            <Command label="Delete" />
          </CommandBar>
          <DetailsCard
            title="Essentials"
            items={[
              { label: "Resource group", value: workspace.resourceGroup },
              { label: "Location", value: REGION_LABEL },
              { label: "Subscription", value: SUBSCRIPTION },
              { label: "Workspace status", value: <StatusIndicator tone="ok">Online</StatusIndicator> },
              { label: "Data Lake account", value: workspace.account },
              { label: "File system", value: workspace.fileSystem },
              { label: "SQL admin", value: workspace.sqlAdmin },
              { label: "Managed identity", value: workspace.managedIdentity ? "Enabled" : "Disabled" },
            ]}
          />
          <Card title="Serverless SQL">
            <div className="space-y-3 border-t border-[#eef2f7] px-5 py-4">
              <p className="text-[13px] leading-5 text-[#334a68]">
                Use the built-in serverless SQL endpoint to query curated files through an external table. No dedicated SQL pool is needed.
              </p>
              <Button variant="primary" onClick={() => go({ name: "synapse-workspace", workspace: workspace.name, page: "develop" })}>Open Synapse Studio</Button>
            </div>
          </Card>
        </>
      )}
      {page === "develop" && (
        <>
          <CommandBar>
            <Command label="New SQL script" onClick={() => go({ name: "synapse-workspace", workspace: workspace.name, page: "sql-script" })} />
            <Command label="New notebook" />
            {refresh}
          </CommandBar>
          <PageHeading title="Develop" description="Create SQL scripts, notebooks and data flows in Synapse Studio." />
          <DataTable
            variant="azure"
            label="Develop resources"
            rows={workspace.sqlQuery || workspace.externalQueryRan ? [{ name: "SQL script 1", type: "SQL script", table: workspace.externalTable ?? "Not run" }] : []}
            rowKey={(row) => row.name}
            emptyTitle="No SQL scripts"
            emptyBody="Choose New SQL script to create the external table over curated/clicks."
            emptyAction={<Button variant="primary" onClick={() => go({ name: "synapse-workspace", workspace: workspace.name, page: "sql-script" })}>New SQL script</Button>}
            columns={[
              { header: "Name", cell: (row) => <RowLink onClick={() => go({ name: "synapse-workspace", workspace: workspace.name, page: "sql-script" })}>{row.name}</RowLink> },
              { header: "Type", cell: (row) => row.type },
              { header: "External table", cell: (row) => row.table },
            ]}
          />
        </>
      )}
      {page === "data" && (
        <>
          <CommandBar>{refresh}</CommandBar>
          <PageHeading title="Data" description="Workspace data and linked services available to serverless SQL." />
          <div className="grid gap-4 lg:grid-cols-2">
            <Card title="Workspace">
              <div className="border-t border-[#eef2f7] px-5 py-4">
                <p className="text-[13px] font-semibold">{workspace.externalTable ?? "No external tables"}</p>
                <p className="mt-1 text-[12.5px] text-[#536780]">{workspace.externalTable ? "Serverless SQL external table over curated/clicks" : "Run the curated windows query first."}</p>
              </div>
            </Card>
            <Card title="Linked">
              <dl className="grid gap-4 border-t border-[#eef2f7] px-5 py-4">
                <KeyValue label="Azure Data Lake Storage Gen2">{workspace.account}/{workspace.fileSystem}</KeyValue>
                <KeyValue label="Authentication">{workspace.managedIdentity ? "Managed identity" : "None"}</KeyValue>
                <KeyValue label="Raw files">{findContainer(findStorageAccount(sim, workspace.account), RAW_CONTAINER)?.blobs.length ?? 0} files</KeyValue>
                <KeyValue label="Curated files">{findContainer(findStorageAccount(sim, workspace.account), CURATED_CONTAINER)?.blobs.length ?? 0} files</KeyValue>
                <KeyValue label="Error files">{findContainer(findStorageAccount(sim, workspace.account), ERRORS_CONTAINER)?.blobs.length ?? 0} files</KeyValue>
              </dl>
            </Card>
          </div>
        </>
      )}
      {page === "sql-script" && (
        <SqlScriptView workspace={workspace} onRunQuery={onRunQuery} onValidate={onValidate} />
      )}
    </div>
  );
}

function SqlScriptView({
  workspace,
  onRunQuery,
  onValidate,
}: {
  workspace: SynapseWorkspace;
  onRunQuery: (query: string) => string | null;
  onValidate: () => string | null;
}) {
  const [tab, setTab] = useState<"windows" | "validation">("windows");
  const [query, setQuery] = useState(workspace.sqlQuery || defaultSynapseQuery(workspace.account));
  const [error, setError] = useState<string | null>(null);
  const validation = validateSynapseQuery(query);
  const report = workspace.validationReport;
  return (
    <>
      <CommandBar>
        {tab === "windows" ? (
          <Command label="Run query" onClick={() => setError(onRunQuery(query))} />
        ) : (
          <>
            <Command label="Run query" onClick={() => setError(onValidate())} />
            <Command label="Validate pipeline" onClick={() => setError(onValidate())} />
          </>
        )}
        <Command label="Save" />
        {refresh}
      </CommandBar>
      <div className="mb-3 flex flex-wrap items-center gap-2 text-[12.5px] text-[#536780]">
        <span>Synapse Studio</span><span>/</span><span>Develop</span><span>/</span><span>SQL script 1</span>
        <StatusPill tone="neutral">Serverless SQL</StatusPill>
      </div>
      <Tabs
        label="SQL script sections"
        active={tab}
        onChange={setTab}
        tabs={[
          { id: "windows", label: "Curated windows" },
          { id: "validation", label: "Pipeline validation" },
        ]}
      />
      {tab === "windows" && (
        <div className="space-y-4">
          <Card title="Curated windows query">
            <div className="space-y-4 border-t border-[#eef2f7] px-5 py-4">
              <p className="text-[13px] leading-5 text-[#4b607a]">
                The script creates a JSON file format, a data source at {workspace.account}/{workspace.fileSystem}, and an external table over the <code>clicks/</code> folder. It then SELECTs the windows without copying them into a dedicated pool.
              </p>
              {error && <Alert kind="error">{error}</Alert>}
              {workspace.externalQueryRan && !error && <Alert kind="success">Query completed. {EXTERNAL_TABLE_NAME} now reads {workspace.account}/{CURATED_CONTAINER}/clicks.</Alert>}
              <Field id="synapse-query" label="SQL query" error={query.trim() && !workspace.externalQueryRan ? validation : null}>
                <textarea
                  id="synapse-query"
                  aria-label="SQL query"
                  className={textareaClass}
                  rows={18}
                  value={query}
                  onChange={(event) => { setQuery(event.target.value); setError(null); }}
                  spellCheck={false}
                />
              </Field>
              <Button variant="primary" onClick={() => setError(onRunQuery(query))}>Run query</Button>
            </div>
          </Card>
          <ResultsTable rows={workspace.lastResults} />
        </div>
      )}
      {tab === "validation" && (
        <div className="space-y-4">
          <Card title="Saved validation queries">
            <div className="space-y-4 border-t border-[#eef2f7] px-5 py-4">
              <p className="text-[13px] leading-5 text-[#4b607a]">
                Run query executes both saved queries against serverless SQL and builds the report. The second query groups the Data generator events by status.
              </p>
              {error && <Alert kind="error">{error}</Alert>}
              <Field id="summary-query" label="Total windows and sum(event_count)">
                <textarea id="summary-query" aria-label="Summary query" className={textareaClass} rows={3} readOnly value={VALIDATION_SUMMARY_QUERY} />
              </Field>
              <Field id="status-query" label="Status counts">
                <textarea id="status-query" aria-label="Status query" className={textareaClass} rows={3} readOnly value={VALIDATION_STATUS_QUERY} />
              </Field>
              <div className="flex flex-wrap gap-2">
                <Button variant="primary" onClick={() => setError(onValidate())}>Run query</Button>
                <Button onClick={() => setError(onValidate())}>Validate pipeline</Button>
              </div>
            </div>
          </Card>
          {report && <ValidationReportView report={report} />}
        </div>
      )}
    </>
  );
}

function ResultsTable({ rows }: { rows: OutputWindow[] }) {
  return (
    <DataTable
      variant="azure"
      label="Query results"
      rows={rows}
      rowKey={(row) => `${row.source}-${row.category}-${row.windowEnd}`}
      minWidth={620}
      emptyTitle="No query results"
      emptyBody="Run the query to read the curated windows."
      columns={[
        { header: "category", cell: (row) => row.category },
        { header: "window_end", cell: (row) => row.windowEnd },
        { header: "event_count", cell: (row) => row.eventCount },
        { header: "total_duration_ms", cell: (row) => row.totalDurationMs },
      ]}
    />
  );
}

function ValidationReportView({ report }: { report: NonNullable<SynapseWorkspace["validationReport"]> }) {
  return (
    <Card title="Pipeline validation report">
      <div className="space-y-4 border-t border-[#eef2f7] px-5 py-4">
        <Alert kind={report.green ? "success" : "error"} title={report.green ? "All validation checks passed" : "Pipeline validation needs attention"}>
          {report.green
            ? "Curated windows are queryable and malformed records are isolated in the errors container."
            : "Review the failed checks, fix the pipeline and run validation again."}
        </Alert>
        <dl className="grid gap-4 sm:grid-cols-3">
          <KeyValue label="Total windows">{report.totalWindows}</KeyValue>
          <KeyValue label="sum(event_count)">{report.sumEventCount}</KeyValue>
          <KeyValue label="Delivered">{report.delivered}</KeyValue>
          <KeyValue label="Malformed">{report.malformed}</KeyValue>
          <KeyValue label="Late">{report.late}</KeyValue>
          <KeyValue label="Dropped">{report.dropped}</KeyValue>
          <KeyValue label="Throughput">{`${report.throughputEventsPerSecond.toFixed(1)} events/s`}</KeyValue>
          <KeyValue label="Streaming units">{report.streamingUnits}</KeyValue>
          <KeyValue label="Queries run">2 of 2</KeyValue>
        </dl>
        <DataTable
          variant="azure"
          label="Validation checks"
          rows={report.checks}
          rowKey={(row) => row.label}
          columns={[
            { header: "Check", cell: (row) => row.label },
            { header: "Result", cell: (row) => <StatusIndicator tone={row.ok ? "ok" : "error"}>{row.ok ? "Passed" : "Failed"}</StatusIndicator> },
            { header: "Detail", cell: (row) => row.detail },
          ]}
        />
        <DataTable
          variant="azure"
          label="Status counts"
          rows={report.statusRows}
          rowKey={(row) => row.status}
          columns={[
            { header: "status", cell: (row) => row.status },
            { header: "records", cell: (row) => row.records },
          ]}
        />
      </div>
    </Card>
  );
}

export default StreamingAnalyticsAzureConsole;