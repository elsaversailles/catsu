"use client";

import { useMemo, useState, type ReactNode } from "react";
import {
  addRoleAssignment,
  appHost,
  blobUrl,
  connectionSettings,
  createContainer,
  createEventSubscription,
  createFunction,
  createFunctionApp,
  createInitialFilePipelineState,
  createNamespace,
  createQueue,
  createStorageAccount,
  DEFAULT_EVENT_TYPES,
  defaultQueueInput,
  defaultSubjectFilter,
  deleteEventSubscription,
  deleteFunction,
  EVENT_SCHEMAS,
  eventTypeLabel,
  filePipelineAzureResources,
  filePipelineAzureTasks,
  findAccount,
  findApp,
  findContainer,
  findNamespace,
  findQueue,
  findSubscription,
  findSystemTopic,
  FUNCTION_TEMPLATES,
  LOCK_DURATIONS,
  lockLabel,
  namespaceHost,
  pipelineBacklog,
  processPendingEvents,
  PROCESSED,
  QUEUE_NAME,
  REDUNDANCY_OPTIONS,
  REGION_LABEL,
  RESOURCE_GROUP,
  ROLES,
  rolesFor,
  RUNTIME_VERSIONS,
  SAMPLE_FILES,
  setSystemIdentity,
  STORAGE_EVENT_TYPES,
  SUBSCRIPTION,
  SUBSCRIPTION_ID,
  subscriptionsFor,
  templateLabel,
  TIER_OPTIONS,
  updateEventSubscriptionFilters,
  updateQueue,
  uploadSampleFiles,
  UPLOADS,
  validateContainerName,
  validateEventSubscription,
  validateFunctionAppName,
  validateNamespaceName,
  validateQueue,
  validateStorageAccountName,
  type EventSchema,
  type EventSubscription,
  type FilePipelineState,
  type FunctionApp,
  type FunctionDef,
  type FunctionTemplate,
  type HostingPlan,
  type Message,
  type Namespace,
  type Queue,
  type Redundancy,
  type Runtime,
  type ScopeKind,
  type ServiceBusTier,
  type SimResult,
  type StorageAccount,
  type SubjectFilter,
} from "@/lib/console/wave2/file-pipeline-azure-sim";
import type { NavGroup } from "../console-shell";
import { Modal } from "../dialogs";
import { BellIcon, ChevronDownIcon, FileIcon, GridIcon, RefreshIcon, ServerGlyph, StorageGlyph } from "../icons";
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

type AccountPage = "overview" | "iam" | "events" | "containers";
type NamespacePage = "overview" | "iam" | "queues";
type QueuePage = "overview" | "properties" | "explorer";
type AppPage = "overview" | "functions" | "identity" | "env";
type FunctionTab = "code" | "integration" | "invocations";
type Scope = { kind: ScopeKind; name: string };

type View =
  | { name: "home" }
  | { name: "storage-list" }
  | { name: "storage-create" }
  | { name: "deployment"; deployment: string; resources: Array<{ name: string; type: string }>; open: View }
  | { name: "account"; account: string; page: AccountPage }
  | { name: "container"; account: string; container: string }
  | { name: "subscription-create"; account: string }
  | { name: "subscription"; subscription: string }
  | { name: "role-assign"; scope: Scope }
  | { name: "sb-list" }
  | { name: "sb-create" }
  | { name: "namespace"; namespace: string; page: NamespacePage }
  | { name: "queue"; namespace: string; queue: string; page: QueuePage }
  | { name: "eg-topics" }
  | { name: "system-topic"; topic: string }
  | { name: "func-list" }
  | { name: "func-hosting" }
  | { name: "func-create"; plan: HostingPlan }
  | { name: "app"; app: string; page: AppPage }
  | { name: "function"; app: string; fn: string; tab: FunctionTab };

type Dialog =
  | { kind: "new-container"; account: string }
  | { kind: "upload"; account: string; container: string }
  | { kind: "blob"; account: string; container: string; blob: string }
  | { kind: "new-queue"; namespace: string }
  | { kind: "message"; message: Message }
  | { kind: "new-function"; app: string }
  | { kind: "delete-subscription"; subscription: string }
  | { kind: "delete-function"; app: string; fn: string }
  | { kind: "identity-off"; app: string }
  | null;

type Go = (view: View) => void;
type Area = "storage" | "service-bus" | "event-grid" | "function-apps" | "home";

const dateFormat = new Intl.DateTimeFormat("en-US", { month: "numeric", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit", second: "2-digit", timeZone: "UTC" });
const formatDate = (iso: string) => `${dateFormat.format(new Date(iso))} UTC`;
const deploymentStamp = (iso: string) => iso.replace(/\D/g, "").slice(0, 14);
const formatSize = (bytes: number) => (bytes < 1024 ? `${bytes} B` : `${(bytes / 1024).toFixed(2)} KiB`);
const toInt = (value: string) => (value.trim() === "" ? Number.NaN : Number(value));
const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;

const homeCrumb = (go: Go) => ({ label: "Home", onClick: () => go({ name: "home" }) });
const storageCrumb = (go: Go) => ({ label: "Storage accounts", onClick: () => go({ name: "storage-list" }) });
const busCrumb = (go: Go) => ({ label: "Service Bus", onClick: () => go({ name: "sb-list" }) });
const gridCrumb = (go: Go) => ({ label: "Event Grid", onClick: () => go({ name: "eg-topics" }) });
const appsCrumb = (go: Go) => ({ label: "Function App", onClick: () => go({ name: "func-list" }) });

/** The storage account the portal creates for a function app's host. */
const hostStorageName = (app: string) => `st${app.replace(/[^a-z0-9]/gi, "").toLowerCase().slice(0, 20)}`;

const refresh = <Command label="Refresh" icon={<RefreshIcon width={14} height={14} />} onClick={() => undefined} />;

function areaOf(view: View): Area {
  switch (view.name) {
    case "home":
      return "home";
    case "storage-list":
    case "storage-create":
    case "account":
    case "container":
    case "subscription-create":
    case "subscription":
      return "storage";
    case "role-assign":
      return view.scope.kind === "storage" ? "storage" : "service-bus";
    case "sb-list":
    case "sb-create":
    case "namespace":
    case "queue":
      return "service-bus";
    case "eg-topics":
    case "system-topic":
      return "event-grid";
    case "deployment":
      return areaOf(view.open);
    default:
      return "function-apps";
  }
}

const AREA_LABEL: Record<Area, string> = {
  home: "Home",
  storage: "Storage accounts",
  "service-bus": "Service Bus",
  "event-grid": "Event Grid",
  "function-apps": "Function App",
};

const AREA_ICON: Record<Area, ReactNode> = {
  home: <GridIcon width={14} height={14} />,
  storage: <StorageGlyph width={14} height={14} />,
  "service-bus": <BellIcon width={14} height={14} />,
  "event-grid": <BellIcon width={14} height={14} />,
  "function-apps": <ServerGlyph width={14} height={14} />,
};

/* ------------------------------------------------------------------------ */
/* Console                                                                   */
/* ------------------------------------------------------------------------ */

export function FilePipelineAzureConsole() {
  const [sim, setSim] = useLabState<FilePipelineState>(createInitialFilePipelineState);
  const [dialog, setDialog] = useState<Dialog>(null);
  const state = useConsole<View>({ name: "storage-list" }, {
    entries: {
      storage: { name: "storage-list" },
      "service-bus": { name: "sb-list" },
      "event-grid": { name: "eg-topics" },
      "function-apps": { name: "func-list" },
    },
    isHome: (view) => view.name === "home",
  });
  const { view, go, setFlash } = state;
  const tasks = useMemo(() => filePipelineAzureTasks(sim), [sim]);

  /** Applies a simulator result. Returns the error message when it fails. */
  function apply(result: SimResult, success?: string, next?: View): string | null {
    if (!result.ok) {
      return result.error;
    }
    setSim(result.state);
    const message = success ? { kind: "success" as const, message: success } : null;
    if (next) {
      go(next, message);
    } else {
      setFlash(message);
    }
    return null;
  }

  function processPipeline() {
    const result = processPendingEvents(sim, nowIso());
    if (result.ok) {
      setSim(result.state);
      setFlash({ kind: "info", message: `Simulated run ${result.state.runs} finished. See the pipeline trace for what happened.` });
    }
  }

  const helper = <PipelineHelper sim={sim} onRun={processPipeline} />;
  const area = areaOf(view);

  /* Resource menus ------------------------------------------------------- */

  const accountName =
    view.name === "account" || view.name === "container" || view.name === "subscription-create"
      ? view.account
      : view.name === "subscription"
        ? findSubscription(sim, view.subscription)?.account
        : view.name === "role-assign" && view.scope.kind === "storage"
          ? view.scope.name
          : undefined;
  const account = accountName ? findAccount(sim, accountName) : undefined;
  const namespaceName =
    view.name === "namespace" || view.name === "queue" ? view.namespace : view.name === "role-assign" && view.scope.kind === "namespace" ? view.scope.name : undefined;
  const namespace = namespaceName ? findNamespace(sim, namespaceName) : undefined;
  const app = view.name === "app" || view.name === "function" ? findApp(sim, view.app) : undefined;
  const topic = view.name === "system-topic" ? sim.systemTopics.find((item) => item.name === view.topic) : undefined;

  let navTitle = AREA_LABEL[area];
  let navGroups: NavGroup[];
  if (account) {
    navTitle = account.name;
    const page: AccountPage | "none" =
      view.name === "account"
        ? view.page
        : view.name === "container"
          ? "containers"
          : view.name === "subscription" || view.name === "subscription-create"
            ? "events"
            : view.name === "role-assign"
              ? "iam"
              : "none";
    const open = (next: AccountPage) => go({ name: "account", account: account.name, page: next });
    navGroups = [
      {
        label: "",
        items: [
          { label: "Overview", active: page === "overview", onSelect: () => open("overview") },
          { label: "Activity log" },
          { label: "Tags" },
          { label: "Diagnose and solve problems" },
          { label: "Access control (IAM)", active: page === "iam", onSelect: () => open("iam") },
          { label: "Data migration" },
          { label: "Events", active: page === "events", onSelect: () => open("events") },
          { label: "Storage browser" },
        ],
      },
      {
        label: "Data storage",
        items: [
          { label: "Containers", active: page === "containers", onSelect: () => open("containers") },
          { label: "File shares" },
          { label: "Queues" },
          { label: "Tables" },
        ],
      },
      { label: "Security + networking", items: [{ label: "Networking" }, { label: "Access keys" }, { label: "Shared access signature" }, { label: "Encryption" }] },
      { label: "Data management", items: [{ label: "Redundancy" }, { label: "Data protection" }, { label: "Lifecycle management" }] },
      { label: "Settings", items: [{ label: "Configuration" }, { label: "Endpoints" }, { label: "Locks" }] },
      { label: "Monitoring", items: [{ label: "Insights" }, { label: "Alerts" }, { label: "Metrics" }] },
      { label: "Navigate", items: [{ label: "All storage accounts", onSelect: () => go({ name: "storage-list" }) }] },
    ];
  } else if (namespace && view.name === "queue") {
    const queue = findQueue(namespace, view.queue);
    navTitle = queue?.name ?? view.queue;
    const open = (next: QueuePage) => go({ name: "queue", namespace: namespace.name, queue: view.queue, page: next });
    navGroups = [
      {
        label: "",
        items: [
          { label: "Overview", active: view.page === "overview", onSelect: () => open("overview") },
          { label: "Access control (IAM)" },
          { label: "Diagnose and solve problems" },
          { label: "Service Bus Explorer", active: view.page === "explorer", onSelect: () => open("explorer") },
        ],
      },
      { label: "Settings", items: [{ label: "Shared access policies" }, { label: "Properties", active: view.page === "properties", onSelect: () => open("properties") }, { label: "Locks" }] },
      { label: "Monitoring", items: [{ label: "Metrics" }] },
      { label: "Navigate", items: [{ label: `All queues in ${namespace.name}`, onSelect: () => go({ name: "namespace", namespace: namespace.name, page: "queues" }) }] },
    ];
  } else if (namespace) {
    navTitle = namespace.name;
    const page: NamespacePage = view.name === "namespace" ? view.page : "iam";
    const open = (next: NamespacePage) => go({ name: "namespace", namespace: namespace.name, page: next });
    navGroups = [
      {
        label: "",
        items: [
          { label: "Overview", active: page === "overview", onSelect: () => open("overview") },
          { label: "Activity log" },
          { label: "Access control (IAM)", active: page === "iam", onSelect: () => open("iam") },
          { label: "Tags" },
          { label: "Diagnose and solve problems" },
        ],
      },
      { label: "Settings", items: [{ label: "Shared access policies" }, { label: "Scale" }, { label: "Networking" }, { label: "Encryption" }, { label: "Identity" }, { label: "Properties" }, { label: "Locks" }] },
      { label: "Entities", items: [{ label: "Queues", active: page === "queues", onSelect: () => open("queues") }, { label: "Topics" }] },
      { label: "Monitoring", items: [{ label: "Insights" }, { label: "Alerts" }, { label: "Metrics" }] },
      { label: "Navigate", items: [{ label: "All Service Bus namespaces", onSelect: () => go({ name: "sb-list" }) }] },
    ];
  } else if (app) {
    navTitle = app.name;
    const page: AppPage = view.name === "app" ? view.page : "functions";
    const open = (next: AppPage) => go({ name: "app", app: app.name, page: next });
    navGroups = [
      {
        label: "",
        items: [
          { label: "Overview", active: page === "overview", onSelect: () => open("overview") },
          { label: "Activity log" },
          { label: "Access control (IAM)" },
          { label: "Tags" },
          { label: "Diagnose and solve problems" },
        ],
      },
      { label: "Functions", items: [{ label: "Functions", active: page === "functions", onSelect: () => open("functions") }, { label: "App keys" }, { label: "App files" }] },
      { label: "Deployment", items: [{ label: "Deployment Center" }] },
      {
        label: "Settings",
        items: [
          { label: "Environment variables", active: page === "env", onSelect: () => open("env") },
          { label: "Configuration" },
          { label: "Authentication" },
          { label: "Application Insights" },
          { label: "Identity", active: page === "identity", onSelect: () => open("identity") },
          { label: "Networking" },
          { label: "Scale and concurrency" },
          { label: "Properties" },
          { label: "Locks" },
        ],
      },
      { label: "Monitoring", items: [{ label: "Alerts" }, { label: "Metrics" }, { label: "Logs" }] },
      { label: "Navigate", items: [{ label: "All function apps", onSelect: () => go({ name: "func-list" }) }] },
    ];
  } else if (topic) {
    navTitle = topic.name;
    navGroups = [
      {
        label: "",
        items: [
          { label: "Overview", active: true, onSelect: () => go({ name: "system-topic", topic: topic.name }) },
          { label: "Activity log" },
          { label: "Access control (IAM)" },
          { label: "Tags" },
          { label: "Diagnose and solve problems" },
        ],
      },
      { label: "Settings", items: [{ label: "Identity" }, { label: "Properties" }, { label: "Locks" }] },
      { label: "Monitoring", items: [{ label: "Alerts" }, { label: "Metrics" }, { label: "Diagnostic settings" }] },
      { label: "Navigate", items: [{ label: "All system topics", onSelect: () => go({ name: "eg-topics" }) }] },
    ];
  } else {
    const services: NavGroup = {
      label: "Services",
      items: [
        { label: "Home", active: view.name === "home", onSelect: () => go({ name: "home" }) },
        { label: "Storage accounts", active: area === "storage", onSelect: () => go({ name: "storage-list" }) },
        { label: "Service Bus", active: area === "service-bus", onSelect: () => go({ name: "sb-list" }) },
        { label: "Event Grid", active: area === "event-grid", onSelect: () => go({ name: "eg-topics" }) },
        { label: "Function App", active: area === "function-apps", onSelect: () => go({ name: "func-list" }) },
        { label: "Resource groups" },
        { label: "All resources" },
      ],
    };
    navGroups =
      area === "event-grid"
        ? [
            {
              label: "Event Grid",
              items: [{ label: "Get started" }, { label: "Topics" }, { label: "System topics", active: true, onSelect: () => go({ name: "eg-topics" }) }, { label: "Domains" }, { label: "Namespaces" }, { label: "Partner configurations" }],
            },
            services,
          ]
        : [services, { label: "Monitoring", items: [{ label: "Monitor" }, { label: "Activity log" }, { label: "Cost Management + Billing" }] }];
  }

  /* Pages ------------------------------------------------------------------ */

  let content: ReactNode;
  switch (view.name) {
    case "home":
      content = <HomeView sim={sim} go={go} />;
      break;
    case "storage-list":
      content = <StorageListView sim={sim} go={go} />;
      break;
    case "storage-create":
      content = (
        <CreateStorageView
          sim={sim}
          go={go}
          onCreate={(input) => {
            const name = input.name.trim();
            const now = nowIso();
            return apply(createStorageAccount(sim, input, now), undefined, {
              name: "deployment",
              deployment: `Microsoft.StorageAccount-${deploymentStamp(now)}`,
              resources: [{ name, type: "Microsoft.Storage/storageAccounts" }],
              open: { name: "account", account: name, page: "overview" },
            });
          }}
        />
      );
      break;
    case "deployment":
      content = <DeploymentComplete deploymentName={view.deployment} resourceGroup={RESOURCE_GROUP} subscription={SUBSCRIPTION} resources={view.resources} onOpen={() => go(view.open)} />;
      break;
    case "account":
      content = account ? (
        <AccountView
          sim={sim}
          account={account}
          page={view.page}
          go={go}
          helper={helper}
          onNewContainer={() => setDialog({ kind: "new-container", account: account.name })}
          onUpload={(container) => setDialog({ kind: "upload", account: account.name, container })}
        />
      ) : (
        <NotFound go={go} />
      );
      break;
    case "container": {
      const container = findContainer(account, view.container);
      content =
        account && container ? (
          <ContainerView
            account={account}
            containerName={container.name}
            go={go}
            helper={helper}
            onUpload={() => setDialog({ kind: "upload", account: account.name, container: container.name })}
            onOpenBlob={(blob) => setDialog({ kind: "blob", account: account.name, container: container.name, blob })}
          />
        ) : (
          <NotFound go={go} />
        );
      break;
    }
    case "subscription-create":
      content = account ? (
        <CreateSubscriptionView
          sim={sim}
          account={account}
          go={go}
          onCreate={(input) =>
            apply(createEventSubscription(sim, account.name, input, nowIso()), `Successfully created event subscription '${input.name.trim()}'.`, {
              name: "account",
              account: account.name,
              page: "events",
            })
          }
        />
      ) : (
        <NotFound go={go} />
      );
      break;
    case "subscription": {
      const subscription = findSubscription(sim, view.subscription);
      content = subscription ? (
        <SubscriptionView
          key={subscription.name}
          sim={sim}
          subscription={subscription}
          go={go}
          onDelete={() => setDialog({ kind: "delete-subscription", subscription: subscription.name })}
          onSave={(types, subject) =>
            apply(updateEventSubscriptionFilters(sim, subscription.name, types, subject), `Successfully updated event subscription '${subscription.name}'.`)
          }
        />
      ) : (
        <NotFound go={go} />
      );
      break;
    }
    case "role-assign":
      content =
        (view.scope.kind === "storage" ? account : namespace) ? (
          <RoleAssignmentView
            sim={sim}
            scope={view.scope}
            go={go}
            onAssign={(role, member) => {
              const back: View =
                view.scope.kind === "storage" ? { name: "account", account: view.scope.name, page: "iam" } : { name: "namespace", namespace: view.scope.name, page: "iam" };
              return apply(addRoleAssignment(sim, view.scope, role, member), `Added role assignment. ${member} was added as ${role} for ${view.scope.name}.`, back);
            }}
          />
        ) : (
          <NotFound go={go} />
        );
      break;
    case "sb-list":
      content = <NamespaceListView sim={sim} go={go} />;
      break;
    case "sb-create":
      content = (
        <CreateNamespaceView
          sim={sim}
          go={go}
          onCreate={(input) => {
            const name = input.name.trim();
            const now = nowIso();
            return apply(createNamespace(sim, input, now), undefined, {
              name: "deployment",
              deployment: `${name}-${deploymentStamp(now)}`,
              resources: [{ name, type: "Microsoft.ServiceBus/namespaces" }],
              open: { name: "namespace", namespace: name, page: "overview" },
            });
          }}
        />
      );
      break;
    case "namespace":
      content = namespace ? (
        <NamespaceView sim={sim} namespace={namespace} page={view.page} go={go} onNewQueue={() => setDialog({ kind: "new-queue", namespace: namespace.name })} />
      ) : (
        <NotFound go={go} />
      );
      break;
    case "queue": {
      const queue = findQueue(namespace, view.queue);
      content =
        namespace && queue ? (
          <QueueView
            key={`${queue.name}-${view.page}`}
            namespace={namespace}
            queue={queue}
            page={view.page}
            go={go}
            helper={helper}
            onOpenMessage={(message) => setDialog({ kind: "message", message })}
            onSave={(input) => apply(updateQueue(sim, namespace.name, queue.name, input), `Successfully updated queue '${queue.name}'.`)}
          />
        ) : (
          <NotFound go={go} />
        );
      break;
    }
    case "eg-topics":
      content = <SystemTopicsView sim={sim} go={go} />;
      break;
    case "system-topic":
      content = topic ? <SystemTopicView sim={sim} topicName={topic.name} go={go} /> : <NotFound go={go} />;
      break;
    case "func-list":
      content = <FunctionAppListView sim={sim} go={go} />;
      break;
    case "func-hosting":
      content = <HostingView go={go} />;
      break;
    case "func-create":
      content = (
        <CreateFunctionAppView
          sim={sim}
          plan={view.plan}
          go={go}
          onCreate={(input) => {
            const name = input.name.trim();
            const now = nowIso();
            return apply(createFunctionApp(sim, input, now), undefined, {
              name: "deployment",
              deployment: `Microsoft.Web-FunctionApp-Portal-${deploymentStamp(now).slice(4)}`,
              resources: [
                { name, type: "Microsoft.Web/sites" },
                { name: `ASP-rginvoicepipeline-${name.length.toString(16).padStart(4, "0")}`, type: "Microsoft.Web/serverfarms" },
                { name: hostStorageName(name), type: "Microsoft.Storage/storageAccounts" },
              ],
              open: { name: "app", app: name, page: "overview" },
            });
          }}
        />
      );
      break;
    case "app":
      content = app ? (
        <AppView
          key={`${app.name}-${view.page}`}
          sim={sim}
          app={app}
          page={view.page}
          go={go}
          onNewFunction={() => setDialog({ kind: "new-function", app: app.name })}
          onIdentity={(enabled) => {
            if (!enabled && app.identity.enabled) {
              setDialog({ kind: "identity-off", app: app.name });
              return;
            }
            apply(setSystemIdentity(sim, app.name, enabled), enabled ? `System assigned managed identity turned on for '${app.name}'.` : undefined);
          }}
        />
      ) : (
        <NotFound go={go} />
      );
      break;
    case "function": {
      const fn = app?.functions.find((item) => item.name === view.fn);
      content =
        app && fn ? (
          <FunctionView
            app={app}
            fn={fn}
            tab={view.tab}
            go={go}
            helper={helper}
            onDelete={() => setDialog({ kind: "delete-function", app: app.name, fn: fn.name })}
          />
        ) : (
          <NotFound go={go} />
        );
      break;
    }
  }

  const closeDialog = () => setDialog(null);

  return (
    <LabConsoleFrame
      labId="file-pipeline"
      provider="azure"
      tasks={tasks}
      console={state}
      productLabel={AREA_LABEL[area]}
      productIcon={AREA_ICON[area]}
      navTitle={navTitle}
      regionLabel={REGION_LABEL}
      navGroups={navGroups}
      resources={() => filePipelineAzureResources(sim)}
    >
      {content}

      {dialog?.kind === "new-container" && findAccount(sim, dialog.account) && (
        <NewContainerPanel
          account={findAccount(sim, dialog.account)!}
          onClose={closeDialog}
          onCreate={(name) => {
            const error = apply(createContainer(sim, dialog.account, name, nowIso()), `Successfully created storage container '${name.trim()}'.`);
            if (!error) {
              setDialog(null);
            }
            return error;
          }}
        />
      )}
      {dialog?.kind === "upload" && findAccount(sim, dialog.account) && (
        <UploadPanel
          account={findAccount(sim, dialog.account)!}
          initialContainer={dialog.container}
          onClose={closeDialog}
          onUpload={(container, files, overwrite) => {
            const error = apply(
              uploadSampleFiles(sim, dialog.account, container, files, overwrite, nowIso()),
              `Successfully uploaded ${plural(files.length, "blob")} to ${container}.`,
              { name: "container", account: dialog.account, container },
            );
            if (!error) {
              setDialog(null);
            }
            return error;
          }}
        />
      )}
      {dialog?.kind === "blob" && <BlobPanel sim={sim} account={dialog.account} container={dialog.container} blob={dialog.blob} onClose={closeDialog} />}
      {dialog?.kind === "new-queue" && findNamespace(sim, dialog.namespace) && (
        <CreateQueuePanel
          namespace={findNamespace(sim, dialog.namespace)!}
          onClose={closeDialog}
          onCreate={(input) => {
            const error = apply(createQueue(sim, dialog.namespace, input, nowIso()), `Successfully created queue '${input.name.trim()}'.`, {
              name: "namespace",
              namespace: dialog.namespace,
              page: "queues",
            });
            if (!error) {
              setDialog(null);
            }
            return error;
          }}
        />
      )}
      {dialog?.kind === "message" && <MessagePanel message={dialog.message} onClose={closeDialog} />}
      {dialog?.kind === "new-function" && findApp(sim, dialog.app) && (
        <CreateFunctionPanel
          sim={sim}
          app={findApp(sim, dialog.app)!}
          onClose={closeDialog}
          onCreate={(input) => {
            const error = apply(createFunction(sim, dialog.app, input, nowIso()), `Successfully created function '${input.name.trim()}'.`, {
              name: "function",
              app: dialog.app,
              fn: input.name.trim(),
              tab: "integration",
            });
            if (!error) {
              setDialog(null);
            }
            return error;
          }}
        />
      )}
      {dialog?.kind === "delete-subscription" && (
        <YesNoDialog
          title="Delete event subscription"
          onClose={closeDialog}
          onYes={() => {
            const sub = findSubscription(sim, dialog.subscription);
            apply(deleteEventSubscription(sim, dialog.subscription), `Deleted event subscription '${dialog.subscription}'.`, {
              name: "account",
              account: sub?.account ?? "",
              page: "events",
            });
            setDialog(null);
          }}
        >
          Delete {dialog.subscription}? New uploads stop raising events into its endpoint. The system topic stays.
        </YesNoDialog>
      )}
      {dialog?.kind === "delete-function" && (
        <YesNoDialog
          title="Delete function"
          onClose={closeDialog}
          onYes={() => {
            apply(deleteFunction(sim, dialog.app, dialog.fn), `Deleted function '${dialog.fn}'.`, { name: "app", app: dialog.app, page: "functions" });
            setDialog(null);
          }}
        >
          Delete {dialog.fn} from {dialog.app}? Messages in its queue wait until another function receives them.
        </YesNoDialog>
      )}
      {dialog?.kind === "identity-off" && (
        <YesNoDialog
          title="Disable system assigned managed identity"
          onClose={closeDialog}
          onYes={() => {
            apply(setSystemIdentity(sim, dialog.app, false), `System assigned managed identity turned off for '${dialog.app}'.`);
            setDialog(null);
          }}
        >
          Turning off the identity deletes it from Microsoft Entra ID, and its role assignments are removed. The function can no longer read the queue or the
          storage account.
        </YesNoDialog>
      )}
    </LabConsoleFrame>
  );
}

/* ------------------------------------------------------------------------ */
/* Shared pieces                                                             */
/* ------------------------------------------------------------------------ */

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

function YesNoDialog({ title, children, onYes, onClose }: { title: string; children: ReactNode; onYes: () => void; onClose: () => void }) {
  return (
    <Modal
      title={title}
      onClose={onClose}
      footer={
        <>
          <Button variant="danger" onClick={onYes}>
            Yes
          </Button>
          <Button onClick={onClose}>No</Button>
        </>
      }
    >
      <p className="text-[13.5px] leading-6 text-[#334a68]">{children}</p>
    </Modal>
  );
}

/** A command with a dropdown, like "+ Add" on Access control (IAM). */
function CommandMenu({ label, items }: { label: string; items: Array<{ label: string; onClick?: () => void }> }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="relative">
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        className="inline-flex h-8 items-center gap-1.5 rounded-md px-2.5 text-[13px] font-medium text-[#142d4e] hover:bg-[#edf3ff] hover:text-[#1d42b0]"
      >
        {label}
        <ChevronDownIcon width={14} height={14} aria-hidden="true" />
      </button>
      {open && (
        <div role="menu" aria-label={label} className="absolute left-0 top-full z-20 mt-1 min-w-[220px] rounded-lg border border-[#d7e2f2] bg-white py-1 shadow-lg">
          {items.map((item) => (
            <button
              key={item.label}
              type="button"
              role="menuitem"
              disabled={!item.onClick}
              title={item.onClick ? undefined : "Not part of this lab"}
              onClick={() => {
                setOpen(false);
                item.onClick?.();
              }}
              className="block w-full px-3 py-1.5 text-left text-[13px] text-[#142d4e] hover:bg-[#edf3ff] disabled:cursor-not-allowed disabled:text-[#a7b2c2] disabled:hover:bg-transparent"
            >
              {item.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function ProjectDetails() {
  return (
    <FormSection
      title="Project details"
      description="Select the subscription to manage deployed resources and costs. Use resource groups like folders to organize and manage all your resources."
    >
      <Field id="subscription" label="Subscription">
        <Select id="subscription" value={SUBSCRIPTION} onChange={() => undefined} options={[{ value: SUBSCRIPTION, label: SUBSCRIPTION }]} disabled />
      </Field>
      <Field id="resource-group" label="Resource group">
        <Select id="resource-group" value={RESOURCE_GROUP} onChange={() => undefined} options={[{ value: RESOURCE_GROUP, label: RESOURCE_GROUP }]} />
      </Field>
    </FormSection>
  );
}

function RegionField({ id, label = "Region" }: { id: string; label?: string }) {
  return (
    <Field id={id} label={label}>
      <Select
        id={id}
        value="eastus"
        onChange={() => undefined}
        options={[
          { value: "eastus", label: "(US) East US" },
          { value: "westus2", label: "(US) West US 2", disabled: true },
          { value: "westeurope", label: "(Europe) West Europe", disabled: true },
        ]}
      />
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

function SectionTitle({ children }: { children: ReactNode }) {
  return <h2 className="mb-2 font-[family-name:var(--font-inter)] text-[17px] font-bold">{children}</h2>;
}

/** Lab helper: moves the simulated pipeline forward one step. */
function PipelineHelper({ sim, onRun }: { sim: FilePipelineState; onRun: () => void }) {
  const backlog = pipelineBacklog(sim);
  const dead = sim.namespaces.reduce((sum, namespace) => sum + namespace.queues.reduce((total, queue) => total + queue.deadLetter.length, 0), 0);
  return (
    <section aria-label="Pipeline trace (simulated)" className="mt-4 rounded-xl border border-[#f0d3a8] bg-[#fffaf3] px-5 py-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="font-[family-name:var(--font-inter)] text-[15px] font-bold">Pipeline trace (simulated)</h2>
          <p className="mt-0.5 max-w-2xl text-[12.5px] leading-5 text-[#536780]">
            Lab helper, not an Azure feature. In Azure this happens within seconds. Here, each run delivers waiting events to the queue, then gives every
            waiting message one delivery attempt by the function.
          </p>
        </div>
        <Button variant="primary" onClick={onRun}>
          Process pending events (simulated)
        </Button>
      </div>
      <dl className="mt-3 grid gap-3 sm:grid-cols-3">
        <KeyValue label="Events waiting in Event Grid">{backlog.events}</KeyValue>
        <KeyValue label="Active messages in queues">{backlog.messages}</KeyValue>
        <KeyValue label="Dead-lettered messages">{dead}</KeyValue>
      </dl>
      {sim.lastRun && (
        <div className="mt-3 border-t border-[#f0d3a8] pt-3">
          <p className="text-[12.5px] font-semibold text-[#80481b]">Run {sim.runs}</p>
          <ul aria-label="Last run" className="mt-1 list-disc space-y-0.5 pl-5 text-[12.5px] leading-5 text-[#334a68]">
            {sim.lastRun.map((line, index) => (
              <li key={`${index}-${line}`}>{line}</li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

/* ------------------------------------------------------------------------ */
/* Home                                                                      */
/* ------------------------------------------------------------------------ */

function HomeView({ sim, go }: { sim: FilePipelineState; go: Go }) {
  const services: Array<{ label: string; icon: ReactNode; view: View }> = [
    { label: "Storage accounts", icon: <StorageGlyph width={22} height={22} />, view: { name: "storage-list" } },
    { label: "Service Bus", icon: <BellIcon width={22} height={22} />, view: { name: "sb-list" } },
    { label: "Event Grid", icon: <BellIcon width={22} height={22} />, view: { name: "eg-topics" } },
    { label: "Function App", icon: <ServerGlyph width={22} height={22} />, view: { name: "func-list" } },
  ];
  const recent: Array<{ name: string; type: string; view: View }> = [
    ...sim.storageAccounts.map((item) => ({ name: item.name, type: "Storage account", view: { name: "account", account: item.name, page: "overview" } as View })),
    ...sim.namespaces.map((item) => ({ name: item.name, type: "Service Bus Namespace", view: { name: "namespace", namespace: item.name, page: "overview" } as View })),
    ...sim.systemTopics.map((item) => ({ name: item.name, type: "Event Grid System Topic", view: { name: "system-topic", topic: item.name } as View })),
    ...sim.functionApps.map((item) => ({ name: item.name, type: "Function App", view: { name: "app", app: item.name, page: "overview" } as View })),
  ];
  return (
    <div>
      <PageHeading title="Home" description={`${SUBSCRIPTION}. Resource group ${RESOURCE_GROUP} is ready in ${REGION_LABEL}.`} />
      <Card title="Azure services" className="mb-4">
        <div className="grid grid-cols-2 gap-3 border-t border-[#eef2f7] px-5 py-4 sm:grid-cols-4">
          {services.map((service) => (
            <button
              key={service.label}
              type="button"
              onClick={() => go(service.view)}
              className="flex flex-col items-center gap-2 rounded-lg px-2 py-3 text-center text-[12.5px] font-medium text-[#142d4e] hover:bg-[#edf3ff]"
            >
              <span className="grid size-11 place-items-center rounded-lg bg-[#2453d4] text-white">{service.icon}</span>
              {service.label}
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
                  <td className="px-5 py-2.5">
                    <RowLink onClick={() => go(item.view)}>{item.name}</RowLink>
                  </td>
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

/* ------------------------------------------------------------------------ */
/* Storage accounts                                                          */
/* ------------------------------------------------------------------------ */

function StorageListView({ sim, go }: { sim: FilePipelineState; go: Go }) {
  return (
    <div>
      <Breadcrumbs items={[homeCrumb(go), { label: "Storage accounts" }]} />
      <PageHeading title="Storage accounts" description={`${SUBSCRIPTION} · Default Directory`} />
      <CommandBar>
        <Command label="+ Create" onClick={() => go({ name: "storage-create" })} />
        <Command label="Restore" />
        <Command label="Manage view" />
        {refresh}
        <Command label="Export to CSV" />
        <Command label="Assign tags" />
        <Command label="Delete" />
      </CommandBar>
      <DataTable
        variant="azure"
        label="Storage accounts"
        rows={sim.storageAccounts}
        rowKey={(row) => row.name}
        filterPlaceholder="Filter for any field..."
        minWidth={760}
        emptyTitle="No storage accounts to display"
        emptyBody="A storage account holds your blob containers. Create one for the invoice uploads and their summaries."
        emptyAction={
          <Button variant="primary" onClick={() => go({ name: "storage-create" })}>
            Create
          </Button>
        }
        columns={[
          { header: "Name", text: (row) => row.name, cell: (row) => <RowLink onClick={() => go({ name: "account", account: row.name, page: "overview" })}>{row.name}</RowLink> },
          { header: "Type", cell: () => "Storage account" },
          { header: "Kind", cell: () => "StorageV2" },
          { header: "Resource group", text: (row) => row.resourceGroup, cell: (row) => row.resourceGroup },
          { header: "Location", cell: () => REGION_LABEL },
          { header: "Replication", text: (row) => row.redundancy, cell: (row) => row.redundancy },
          { header: "Subscription", cell: () => SUBSCRIPTION },
        ]}
      />
    </div>
  );
}

type StorageTab = "basics" | "advanced" | "networking" | "data-protection" | "encryption" | "tags" | "review";

function CreateStorageView({ sim, go, onCreate }: { sim: FilePipelineState; go: Go; onCreate: (input: { name: string; redundancy: Redundancy }) => string | null }) {
  const [tab, setTab] = useState<StorageTab>("basics");
  const [name, setName] = useState("");
  const [redundancy, setRedundancy] = useState<Redundancy>("GRS");
  const [visited, setVisited] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const error = validateStorageAccountName(sim, name);
  const showError = name.trim() !== "" || visited ? error : null;
  const enabled = new Set<StorageTab>(["basics", "review"]);
  const tabs = (
    [
      ["basics", "Basics"],
      ["advanced", "Advanced"],
      ["networking", "Networking"],
      ["data-protection", "Data protection"],
      ["encryption", "Encryption"],
      ["tags", "Tags"],
      ["review", "Review + create"],
    ] as Array<[StorageTab, string]>
  ).map(([id, label]) => ({ id, label, enabled: enabled.has(id) }));
  const option = REDUNDANCY_OPTIONS.find((item) => item.value === redundancy)!;

  return (
    <AzureCreateWizard<StorageTab>
      title="Create a storage account"
      breadcrumbs={[homeCrumb(go), storageCrumb(go), { label: "Create a storage account" }]}
      tabs={tabs}
      tab={tab}
      onTab={(next) => {
        if (next === "review") {
          setVisited(true);
        }
        setTab(next);
      }}
      valid={!error}
      onCreate={() => setSubmitError(onCreate({ name, redundancy }))}
      onCancel={() => go({ name: "storage-list" })}
    >
      {tab === "basics" && (
        <>
          <p className="text-[13px] leading-6 text-[#334a68]">
            Azure Storage is a Microsoft-managed service providing cloud storage that is highly available, secure, durable, scalable, and redundant.
          </p>
          <ProjectDetails />
          <FormSection title="Instance details">
            <Field id="storage-name" label="Storage account name" description="3 to 24 lowercase letters and numbers. The name must be unique across all of Azure." error={showError}>
              <TextInput
                id="storage-name"
                value={name}
                onChange={(event) => {
                  setName(event.target.value);
                  setSubmitError(null);
                }}
                aria-invalid={Boolean(showError) || undefined}
                autoComplete="off"
                spellCheck={false}
              />
            </Field>
            <RegionField id="storage-region" />
            <fieldset>
              <legend className="text-[13px] font-semibold">Performance</legend>
              <div className="mt-1.5 space-y-1.5 text-[13px]">
                <label className="flex items-center gap-2">
                  <input type="radio" name="performance" checked readOnly className="size-4 accent-[#2453d4]" />
                  Standard: Recommended for most scenarios (general-purpose v2 account)
                </label>
                <label className="flex items-center gap-2 text-[#a7b2c2]" title="Not part of this lab">
                  <input type="radio" name="performance" disabled className="size-4" />
                  Premium: Recommended for scenarios that require low latency
                </label>
              </div>
            </fieldset>
            <Field id="storage-redundancy" label="Redundancy" description={option.description}>
              <Select
                id="storage-redundancy"
                value={redundancy}
                onChange={(value) => setRedundancy(value as Redundancy)}
                options={REDUNDANCY_OPTIONS.map((item) => ({ value: item.value, label: item.label }))}
              />
            </Field>
          </FormSection>
        </>
      )}
      {tab === "review" && (
        <>
          {visited && error && <Alert kind="error">Basics &gt; Storage account name: {error}</Alert>}
          {submitError && <Alert kind="error">{submitError}</Alert>}
          <ReviewSection
            title="Basics"
            items={[
              ["Subscription", SUBSCRIPTION],
              ["Resource group", RESOURCE_GROUP],
              ["Location", REGION_LABEL],
              ["Storage account name", name.trim() || "Not set"],
              ["Primary service", "Azure Blob Storage or Azure Data Lake Storage Gen 2"],
              ["Performance", "Standard"],
              ["Replication", option.label],
            ]}
          />
          <ReviewSection
            title="Advanced"
            items={[
              ["Allow enabling anonymous access on individual containers", "Disabled"],
              ["Secure transfer", "Enabled"],
              ["Default access tier", "Hot"],
            ]}
          />
        </>
      )}
    </AzureCreateWizard>
  );
}

function AccountView({
  sim,
  account,
  page,
  go,
  helper,
  onNewContainer,
  onUpload,
}: {
  sim: FilePipelineState;
  account: StorageAccount;
  page: AccountPage;
  go: Go;
  helper: ReactNode;
  onNewContainer: () => void;
  onUpload: (container: string) => void;
}) {
  const pageLabel = { overview: "", iam: "Access control (IAM)", events: "Events", containers: "Containers" }[page];
  return (
    <div>
      <ResourceHeader
        title={pageLabel ? `${account.name} | ${pageLabel}` : account.name}
        subtitle="Storage account"
        crumbs={[homeCrumb(go), storageCrumb(go), { label: account.name }]}
      />
      {page === "overview" && <AccountOverview sim={sim} account={account} go={go} />}
      {page === "containers" && (
        <>
          <CommandBar>
            <Command label="+ Container" onClick={onNewContainer} />
            <Command label="Upload" onClick={account.containers.length ? () => onUpload(findContainer(account, UPLOADS)?.name ?? account.containers[0].name) : undefined} />
            <Command label="Change access level" />
            <Command label="Restore containers" />
            {refresh}
            <Command label="Delete" />
          </CommandBar>
          <DataTable
            variant="azure"
            label="Containers"
            rows={account.containers}
            rowKey={(row) => row.name}
            filterPlaceholder="Search containers by prefix"
            minWidth={560}
            emptyTitle="You don't have any containers yet"
            emptyBody="Containers hold blobs, like folders. Add one for uploads and one for processed summaries."
            columns={[
              { header: "Name", text: (row) => row.name, cell: (row) => <RowLink onClick={() => go({ name: "container", account: account.name, container: row.name })}>{row.name}</RowLink> },
              { header: "Last modified", cell: (row) => formatDate(row.createdAt) },
              { header: "Anonymous access level", cell: () => "Private" },
              { header: "Lease state", cell: () => "Available" },
              { header: "Blobs", cell: (row) => row.blobs.length },
            ]}
          />
        </>
      )}
      {page === "events" && <EventsPage sim={sim} account={account} go={go} helper={helper} />}
      {page === "iam" && <IamPage assignments={account.roleAssignments} onAdd={() => go({ name: "role-assign", scope: { kind: "storage", name: account.name } })} />}
    </div>
  );
}

function AccountOverview({ sim, account, go }: { sim: FilePipelineState; account: StorageAccount; go: Go }) {
  const subscriptions = subscriptionsFor(sim, account.name);
  return (
    <>
      <CommandBar>
        <Command label="Open in Explorer" />
        <Command label="Delete" />
        <Command label="Move" />
        {refresh}
      </CommandBar>
      <DetailsCard
        title="Essentials"
        items={[
          { label: "Resource group", value: account.resourceGroup },
          { label: "Location", value: REGION_LABEL },
          { label: "Subscription", value: SUBSCRIPTION },
          { label: "Subscription ID", value: SUBSCRIPTION_ID },
          { label: "Performance", value: "Standard" },
          { label: "Replication", value: REDUNDANCY_OPTIONS.find((item) => item.value === account.redundancy)?.label },
          { label: "Account kind", value: "StorageV2 (general purpose v2)" },
          { label: "Provisioning state", value: "Succeeded" },
          { label: "Created", value: formatDate(account.createdAt) },
        ]}
      />
      <Card title="Properties">
        <dl className="grid gap-4 border-t border-[#eef2f7] px-5 py-4 sm:grid-cols-3">
          <KeyValue label="Blob service endpoint">{`https://${account.name}.blob.core.windows.net/`}</KeyValue>
          <KeyValue label="Containers">
            <RowLink onClick={() => go({ name: "account", account: account.name, page: "containers" })}>{plural(account.containers.length, "container")}</RowLink>
          </KeyValue>
          <KeyValue label="Event subscriptions">
            <RowLink onClick={() => go({ name: "account", account: account.name, page: "events" })}>{plural(subscriptions.length, "subscription")}</RowLink>
          </KeyValue>
          <KeyValue label="Anonymous blob access">
            <StatusPill tone="on">Disabled</StatusPill>
          </KeyValue>
        </dl>
      </Card>
    </>
  );
}

function ContainerView({
  account,
  containerName,
  go,
  helper,
  onUpload,
  onOpenBlob,
}: {
  account: StorageAccount;
  containerName: string;
  go: Go;
  helper: ReactNode;
  onUpload: () => void;
  onOpenBlob: (blob: string) => void;
}) {
  const container = findContainer(account, containerName)!;
  return (
    <div>
      <ResourceHeader
        title={container.name}
        subtitle="Container"
        crumbs={[homeCrumb(go), storageCrumb(go), { label: account.name, onClick: () => go({ name: "account", account: account.name, page: "containers" }) }, { label: container.name }]}
      />
      <CommandBar>
        <Command label="Upload" onClick={onUpload} />
        <Command label="Change access level" />
        {refresh}
        <Command label="Delete" />
        <Command label="Change tier" />
      </CommandBar>
      <p className="mb-2 text-[12.5px] text-[#536780]">
        Authentication method: Microsoft Entra user account (simulated) · Location: {container.name} · Anonymous access level: Private
      </p>
      <DataTable
        variant="azure"
        label={`Blobs in ${container.name}`}
        rows={container.blobs}
        rowKey={(row) => row.name}
        filterPlaceholder="Search blobs by prefix (case-sensitive)"
        minWidth={640}
        emptyTitle="No results"
        emptyBody={container.name === PROCESSED ? "The processor function writes one JSON summary here for each invoice it processes." : "Upload the sample invoices to start the pipeline."}
        columns={[
          {
            header: "Name",
            text: (row) => row.name,
            cell: (row) => (
              <button type="button" onClick={() => onOpenBlob(row.name)} className="inline-flex items-center gap-1.5 font-medium text-[#2453d4] hover:underline">
                <FileIcon width={14} height={14} aria-hidden="true" />
                {row.name}
              </button>
            ),
          },
          { header: "Modified", cell: (row) => formatDate(row.lastModified) },
          { header: "Access tier", cell: () => "Hot (Inferred)" },
          { header: "Blob type", cell: () => "Block blob" },
          { header: "Size", cell: (row) => formatSize(row.sizeBytes) },
          { header: "Content type", cell: (row) => row.contentType },
        ]}
      />
      {helper}
    </div>
  );
}

function NewContainerPanel({ account, onClose, onCreate }: { account: StorageAccount; onClose: () => void; onCreate: (name: string) => string | null }) {
  const [name, setName] = useState("");
  const [tried, setTried] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fieldError = tried || name ? validateContainerName(account, name) : null;
  return (
    <Modal
      title="New container"
      side
      onClose={onClose}
      footer={
        <>
          <Button
            variant="primary"
            onClick={() => {
              setTried(true);
              if (!validateContainerName(account, name)) {
                setError(onCreate(name));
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
        <Field id="container-name" label="Name" error={fieldError}>
          <TextInput id="container-name" value={name} onChange={(event) => setName(event.target.value)} autoComplete="off" spellCheck={false} aria-invalid={Boolean(fieldError) || undefined} />
        </Field>
        <Field id="container-access" label="Anonymous access level" description="Anonymous access is disabled on this storage account, so the container is private.">
          <Select
            id="container-access"
            value="private"
            onChange={() => undefined}
            options={[
              { value: "private", label: "Private (no anonymous access)" },
              { value: "blob", label: "Blob (anonymous read access for blobs only)", disabled: true },
              { value: "container", label: "Container (anonymous read access for containers and blobs)", disabled: true },
            ]}
          />
        </Field>
        {error && <Alert kind="error">{error}</Alert>}
      </div>
    </Modal>
  );
}

function UploadPanel({
  account,
  initialContainer,
  onClose,
  onUpload,
}: {
  account: StorageAccount;
  initialContainer: string;
  onClose: () => void;
  onUpload: (container: string, files: string[], overwrite: boolean) => string | null;
}) {
  const [container, setContainer] = useState(initialContainer);
  const [files, setFiles] = useState<string[]>([]);
  const [overwrite, setOverwrite] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <Modal
      title="Upload blob"
      side
      onClose={onClose}
      footer={
        <>
          <Button variant="primary" onClick={() => setError(onUpload(container, files, overwrite))}>
            Upload
          </Button>
          <Button onClick={onClose}>Cancel</Button>
        </>
      }
    >
      <div className="space-y-4">
        <Alert kind="info" title="Sample files (simulated)">
          This lab doesn&apos;t read files from your computer. Pick the sample invoices instead.
        </Alert>
        <fieldset className="space-y-2">
          <legend className="text-[13px] font-semibold text-[#142d4e]">Files</legend>
          {SAMPLE_FILES.map((file) => (
            <Checkbox
              key={file.name}
              label={file.name}
              description={file.description}
              checked={files.includes(file.name)}
              onChange={(checked) => setFiles((current) => (checked ? [...current, file.name] : current.filter((item) => item !== file.name)))}
            />
          ))}
        </fieldset>
        <Checkbox label="Overwrite if files already exist" checked={overwrite} onChange={setOverwrite} />
        <Field id="upload-container" label="Select an existing container">
          <Select id="upload-container" value={container} onChange={setContainer} options={account.containers.map((item) => ({ value: item.name, label: item.name }))} />
        </Field>
        {error && <Alert kind="error">{error}</Alert>}
      </div>
    </Modal>
  );
}

function BlobPanel({ sim, account, container, blob, onClose }: { sim: FilePipelineState; account: string; container: string; blob: string; onClose: () => void }) {
  const item = findContainer(findAccount(sim, account), container)?.blobs.find((entry) => entry.name === blob);
  return (
    <Modal title={blob} side onClose={onClose}>
      {item ? (
        <div className="space-y-4">
          <dl className="grid gap-3">
            <KeyValue label="URL">{blobUrl(account, container, blob)}</KeyValue>
            <KeyValue label="Last modified">{formatDate(item.lastModified)}</KeyValue>
            <KeyValue label="Size">{formatSize(item.sizeBytes)}</KeyValue>
            <KeyValue label="Content type">{item.contentType}</KeyValue>
            <KeyValue label="Written by (simulated)">{item.source === "function" ? "The processor function's managed identity" : "You, through the portal"}</KeyValue>
          </dl>
          <div>
            <label htmlFor="blob-content" className="block text-[13px] font-semibold">
              Blob content
            </label>
            <textarea id="blob-content" readOnly rows={10} value={item.content} className={`${textareaClass} mt-1.5`} />
          </div>
        </div>
      ) : (
        <p className="text-[13px]">The blob no longer exists.</p>
      )}
    </Modal>
  );
}

/* ------------------------------------------------------------------------ */
/* Events and Event Grid                                                     */
/* ------------------------------------------------------------------------ */

function EventsPage({ sim, account, go, helper }: { sim: FilePipelineState; account: StorageAccount; go: Go; helper: ReactNode }) {
  const [tab, setTab] = useState<"started" | "subscriptions">("subscriptions");
  const topic = findSystemTopic(sim, account.name);
  const subscriptions = subscriptionsFor(sim, account.name);
  const deliveries = sim.deliveries.filter((item) => subscriptions.some((sub) => sub.name === item.subscription)).slice(-12).reverse();
  return (
    <>
      <CommandBar>
        <Command label="+ Event Subscription" onClick={() => go({ name: "subscription-create", account: account.name })} />
        {refresh}
      </CommandBar>
      <Tabs
        label="Events"
        tabs={[
          { id: "started", label: "Get Started" },
          { id: "subscriptions", label: "Event Subscriptions" },
        ]}
        active={tab}
        onChange={setTab}
      />
      {tab === "started" ? (
        <Card title="Respond to storage events with Event Grid">
          <div className="space-y-2 border-t border-[#eef2f7] px-5 py-4 text-[13px] leading-6 text-[#334a68]">
            <p>
              Your storage account publishes events like Blob Created to an Event Grid system topic. An event subscription filters those events and sends the
              matching ones to an endpoint, such as a Service Bus queue.
            </p>
            <p>Choose + Event Subscription to create the subscription. If the account has no system topic yet, Event Grid creates one with the name you give.</p>
          </div>
        </Card>
      ) : (
        <>
          <p className="mb-3 text-[13px] text-[#334a68]">
            System topic:{" "}
            {topic ? (
              <RowLink onClick={() => go({ name: "system-topic", topic: topic.name })}>{topic.name}</RowLink>
            ) : (
              <span className="text-[#536780]">none yet. Your first event subscription creates it.</span>
            )}
          </p>
          <DataTable
            variant="azure"
            label="Event subscriptions"
            rows={subscriptions}
            rowKey={(row) => row.name}
            minWidth={760}
            emptyTitle="No event subscriptions"
            emptyBody="Create an event subscription to send Blob Created events to the Service Bus queue."
            columns={[
              { header: "Name", text: (row) => row.name, cell: (row) => <RowLink onClick={() => go({ name: "subscription", subscription: row.name })}>{row.name}</RowLink> },
              { header: "Endpoint", cell: (row) => `Service Bus Queue: ${row.endpoint.queue}` },
              { header: "Event types", cell: (row) => row.eventTypes.map(eventTypeLabel).join(", ") },
              { header: "Subject filter", cell: (row) => subjectSummary(row.subject) },
              { header: "Matched", cell: (row) => row.matched },
              { header: "Filtered out", cell: (row) => row.filtered },
            ]}
          />
          <div className="mt-4">
            <SectionTitle>Recent deliveries (simulated)</SectionTitle>
            <DataTable
              variant="azure"
              label="Recent deliveries"
              rows={deliveries}
              rowKey={(row) => `${row.eventId}-${row.subscription}`}
              minWidth={720}
              emptyTitle="No events yet"
              emptyBody="Upload a file, then choose Process pending events (simulated)."
              columns={[
                { header: "Subject", cell: (row) => <span className="font-mono text-[12px]">{row.subject}</span> },
                { header: "Subscription", cell: (row) => row.subscription },
                {
                  header: "Outcome",
                  cell: (row) => (
                    <StatusIndicator tone={row.outcome === "Delivered" ? (row.subject.includes(`/containers/${PROCESSED}/`) ? "error" : "ok") : row.outcome === "Failed" ? "error" : "stopped"}>
                      {row.outcome === "Delivered" && row.subject.includes(`/containers/${PROCESSED}/`) ? "Delivered (loop)" : row.outcome}
                    </StatusIndicator>
                  ),
                },
              ]}
            />
          </div>
        </>
      )}
      {helper}
    </>
  );
}

function subjectSummary(subject: SubjectFilter): string {
  if (!subject.enabled || (!subject.beginsWith && !subject.endsWith)) {
    return "None";
  }
  return [subject.beginsWith && `Begins with ${subject.beginsWith}`, subject.endsWith && `Ends with ${subject.endsWith}`].filter(Boolean).join("; ");
}

function EventTypesField({ value, onChange }: { value: string[]; onChange: (value: string[]) => void }) {
  return (
    <fieldset>
      <legend className="text-[13px] font-semibold text-[#142d4e]">Filter to Event Types</legend>
      <p className="mt-0.5 text-[12.5px] text-[#536780]">{value.length ? `${value.length} selected` : "None selected"}</p>
      <div className="mt-2 grid gap-2 sm:grid-cols-2">
        {STORAGE_EVENT_TYPES.map((type) => (
          <Checkbox
            key={type.value}
            label={type.label}
            checked={value.includes(type.value)}
            onChange={(checked) => onChange(checked ? [...value, type.value] : value.filter((item) => item !== type.value))}
          />
        ))}
      </div>
    </fieldset>
  );
}

function SubjectFilterFields({ value, onChange, error }: { value: SubjectFilter; onChange: (value: SubjectFilter) => void; error?: string | null }) {
  return (
    <div className="space-y-4">
      <Checkbox
        label="Enable subject filtering"
        description="Only events whose subject begins or ends with these values are delivered. Blob subjects look like /blobServices/default/containers/<container>/blobs/<name>."
        checked={value.enabled}
        onChange={(enabled) => onChange({ ...value, enabled })}
      />
      {value.enabled && (
        <>
          <Field id="subject-begins" label="Subject Begins With" error={error}>
            <TextInput
              id="subject-begins"
              value={value.beginsWith}
              placeholder="/blobServices/default/containers/mycontainer/blobs/log"
              onChange={(event) => onChange({ ...value, beginsWith: event.target.value })}
              autoComplete="off"
              spellCheck={false}
            />
          </Field>
          <Field id="subject-ends" label="Subject Ends With">
            <TextInput id="subject-ends" value={value.endsWith} placeholder=".jpg" onChange={(event) => onChange({ ...value, endsWith: event.target.value })} autoComplete="off" spellCheck={false} />
          </Field>
          <Checkbox label="Case-sensitive subject matching" checked={value.caseSensitive} onChange={(caseSensitive) => onChange({ ...value, caseSensitive })} />
        </>
      )}
    </div>
  );
}

type SubscriptionTab = "basic" | "filters" | "features" | "delivery" | "editor";

function CreateSubscriptionView({
  sim,
  account,
  go,
  onCreate,
}: {
  sim: FilePipelineState;
  account: StorageAccount;
  go: Go;
  onCreate: (input: Parameters<typeof createEventSubscription>[2]) => string | null;
}) {
  const topic = findSystemTopic(sim, account.name);
  const [tab, setTab] = useState<SubscriptionTab>("basic");
  const [name, setName] = useState("");
  const [schema, setSchema] = useState<EventSchema>("EventGridSchema");
  const [topicName, setTopicName] = useState("");
  const [eventTypes, setEventTypes] = useState<string[]>(DEFAULT_EVENT_TYPES);
  const [endpointType, setEndpointType] = useState("");
  const [endpoint, setEndpoint] = useState<{ namespace: string; queue: string } | null>(null);
  const [picking, setPicking] = useState(false);
  const [subject, setSubject] = useState<SubjectFilter>(defaultSubjectFilter());
  const [tried, setTried] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const input = { name, schema, systemTopicName: topicName, eventTypes, endpoint: endpointType === "ServiceBusQueue" ? endpoint : null, subject };
  const errors = validateEventSubscription(sim, account.name, input);
  const show = (key: keyof typeof errors) => (tried ? errors[key] : null);
  const problems = (
    [
      ["Basic", "Name", errors.name],
      ["Basic", "System Topic Name", errors.systemTopicName],
      ["Basic", "Filter to Event Types", errors.eventTypes],
      ["Basic", "Endpoint", errors.endpoint],
      ["Filters", "Subject Filters", errors.subject],
    ] as Array<[string, string, string | null]>
  ).filter(([, , error]) => error);

  function create() {
    setTried(true);
    if (problems.length === 0) {
      setSubmitError(onCreate(input));
    }
  }

  return (
    <div>
      <Breadcrumbs
        items={[homeCrumb(go), storageCrumb(go), { label: account.name, onClick: () => go({ name: "account", account: account.name, page: "events" }) }, { label: "Events", onClick: () => go({ name: "account", account: account.name, page: "events" }) }, { label: "Create Event Subscription" }]}
      />
      <PageHeading title="Create Event Subscription" description="Event Grid" />
      <Tabs<SubscriptionTab>
        label="Create Event Subscription"
        tabs={[
          { id: "basic", label: "Basic" },
          { id: "filters", label: "Filters" },
          { id: "features", label: "Additional Features", disabled: true },
          { id: "delivery", label: "Delivery Properties", disabled: true },
          { id: "editor", label: "Advanced Editor", disabled: true },
        ]}
        active={tab}
        onChange={setTab}
      />
      {tab === "basic" && (
        <>
          <p className="text-[13px] leading-6 text-[#334a68]">
            Event Subscriptions listen for events emitted by the topic resource and send them to the endpoint resource.
          </p>
          <FormSection title="Event Subscription Details">
            <Field id="es-name" label="Name" error={show("name")}>
              <TextInput id="es-name" value={name} onChange={(event) => setName(event.target.value)} autoComplete="off" spellCheck={false} aria-invalid={Boolean(show("name")) || undefined} />
            </Field>
            <Field id="es-schema" label="Event Schema">
              <Select id="es-schema" value={schema} onChange={(value) => setSchema(value as EventSchema)} options={EVENT_SCHEMAS.map((item) => ({ value: item.value, label: item.label }))} />
            </Field>
          </FormSection>
          <FormSection title="Topic Details" description="Pick a topic resource for which events should be pushed to your destination.">
            <dl className="grid gap-3 sm:grid-cols-2">
              <KeyValue label="Topic Type">Storage account</KeyValue>
              <KeyValue label="Source Resource">{account.name}</KeyValue>
            </dl>
            {topic ? (
              <KeyValue label="System Topic Name">{topic.name}</KeyValue>
            ) : (
              <Field id="es-topic" label="System Topic Name" description="The account has no system topic yet. Event Grid creates one with this name." error={show("systemTopicName")}>
                <TextInput id="es-topic" value={topicName} onChange={(event) => setTopicName(event.target.value)} autoComplete="off" spellCheck={false} />
              </Field>
            )}
          </FormSection>
          <FormSection title="Event Types" description="Pick which event types get pushed to your destination.">
            <EventTypesField value={eventTypes} onChange={setEventTypes} />
            {show("eventTypes") && <Alert kind="error">{show("eventTypes")}</Alert>}
          </FormSection>
          <FormSection title="Endpoint Details" description="Pick an event handler to receive your events.">
            <Field id="es-endpoint-type" label="Endpoint Type">
              <Select
                id="es-endpoint-type"
                value={endpointType}
                onChange={setEndpointType}
                options={[
                  { value: "", label: "Select an endpoint type" },
                  { value: "AzureFunction", label: "Azure Function", disabled: true },
                  { value: "StorageQueue", label: "Storage Queues", disabled: true },
                  { value: "EventHub", label: "Event Hubs", disabled: true },
                  { value: "HybridConnection", label: "Hybrid Connections", disabled: true },
                  { value: "ServiceBusQueue", label: "Service Bus Queue" },
                  { value: "ServiceBusTopic", label: "Service Bus Topic", disabled: true },
                  { value: "WebHook", label: "Web Hook", disabled: true },
                ]}
              />
            </Field>
            {endpointType === "ServiceBusQueue" && (
              <div>
                <p className="text-[13px] font-semibold">Endpoint</p>
                <p className="mt-0.5 text-[13px] text-[#334a68]">
                  {endpoint ? `${endpoint.namespace}/${endpoint.queue}` : "No endpoint selected"}{" "}
                  <Button variant="link" onClick={() => setPicking(true)}>
                    {endpoint ? "Change Selection" : "Configure an endpoint"}
                  </Button>
                </p>
              </div>
            )}
            {show("endpoint") && <Alert kind="error">{show("endpoint")}</Alert>}
          </FormSection>
        </>
      )}
      {tab === "filters" && (
        <>
          <FormSection title="Subject Filters" description="Apply filters to the subject of each event. Only events with matching subjects get delivered.">
            <SubjectFilterFields value={subject} onChange={setSubject} error={show("subject")} />
          </FormSection>
          <FormSection title="Advanced Filters" description="Filter on attributes of each event. Only events that match all filters get delivered.">
            <Button disabled title="Not part of this lab">
              + Add new filter
            </Button>
          </FormSection>
        </>
      )}
      <div className="mt-4 space-y-3">
        {tried && problems.length > 0 && (
          <Alert kind="error" title="Fix these before you create the subscription">
            <ul className="list-disc pl-5">
              {problems.map(([tabName, field, error]) => (
                <li key={field}>
                  {tabName} &gt; {field}: {error}
                </li>
              ))}
            </ul>
          </Alert>
        )}
        {submitError && <Alert kind="error">{submitError}</Alert>}
      </div>
      <div className="sticky bottom-0 mt-5 flex flex-wrap gap-2 border-t border-[#d7e2f2] bg-[#f5f5f5] py-3">
        <Button variant="primary" onClick={create}>
          Create
        </Button>
        <Button variant="ghost" onClick={() => go({ name: "account", account: account.name, page: "events" })}>
          Cancel
        </Button>
      </div>
      {picking && (
        <EndpointPanel
          sim={sim}
          initial={endpoint}
          onClose={() => setPicking(false)}
          onConfirm={(value) => {
            setEndpoint(value);
            setPicking(false);
          }}
        />
      )}
    </div>
  );
}

function EndpointPanel({
  sim,
  initial,
  onClose,
  onConfirm,
}: {
  sim: FilePipelineState;
  initial: { namespace: string; queue: string } | null;
  onClose: () => void;
  onConfirm: (value: { namespace: string; queue: string }) => void;
}) {
  const [namespace, setNamespace] = useState(initial?.namespace ?? sim.namespaces[0]?.name ?? "");
  const queues = findNamespace(sim, namespace)?.queues ?? [];
  const [queue, setQueue] = useState(initial?.queue ?? queues[0]?.name ?? "");
  const queueValue = queues.some((item) => item.name === queue) ? queue : (queues[0]?.name ?? "");
  return (
    <Modal
      title="Select Service Bus Queue"
      side
      onClose={onClose}
      footer={
        <Button variant="primary" disabled={!namespace || !queueValue} onClick={() => onConfirm({ namespace, queue: queueValue })}>
          Confirm Selection
        </Button>
      }
    >
      {sim.namespaces.length === 0 ? (
        <Alert kind="warning">No Service Bus namespaces found in {RESOURCE_GROUP}. Create the namespace and the {QUEUE_NAME} queue first (task 2).</Alert>
      ) : (
        <div className="space-y-4">
          <Field id="ep-subscription" label="Subscription">
            <Select id="ep-subscription" value={SUBSCRIPTION} onChange={() => undefined} options={[{ value: SUBSCRIPTION, label: SUBSCRIPTION }]} disabled />
          </Field>
          <Field id="ep-group" label="Resource group">
            <Select id="ep-group" value={RESOURCE_GROUP} onChange={() => undefined} options={[{ value: RESOURCE_GROUP, label: RESOURCE_GROUP }]} />
          </Field>
          <Field id="ep-namespace" label="Service Bus Namespace">
            <Select id="ep-namespace" value={namespace} onChange={setNamespace} options={sim.namespaces.map((item) => ({ value: item.name, label: item.name }))} />
          </Field>
          <Field id="ep-queue" label="Service Bus Queue" error={queues.length === 0 ? `${namespace} has no queues yet.` : null}>
            <Select id="ep-queue" value={queueValue} onChange={setQueue} options={queues.map((item) => ({ value: item.name, label: item.name }))} disabled={queues.length === 0} />
          </Field>
        </div>
      )}
    </Modal>
  );
}

function SubscriptionView({
  sim,
  subscription,
  go,
  onDelete,
  onSave,
}: {
  sim: FilePipelineState;
  subscription: EventSubscription;
  go: Go;
  onDelete: () => void;
  onSave: (types: string[], subject: SubjectFilter) => string | null;
}) {
  const [types, setTypes] = useState<string[]>(subscription.eventTypes);
  const [subject, setSubject] = useState<SubjectFilter>(subscription.subject);
  const [error, setError] = useState<string | null>(null);
  const account = subscription.account;
  return (
    <div>
      <ResourceHeader
        title={subscription.name}
        subtitle="Event Subscription"
        icon={<BellIcon width={20} height={20} />}
        crumbs={[homeCrumb(go), storageCrumb(go), { label: account, onClick: () => go({ name: "account", account, page: "overview" }) }, { label: "Events", onClick: () => go({ name: "account", account, page: "events" }) }, { label: subscription.name }]}
      />
      <CommandBar>
        <Command label="Delete" onClick={onDelete} />
        {refresh}
      </CommandBar>
      <DetailsCard
        title="Essentials"
        items={[
          { label: "Event Schema", value: EVENT_SCHEMAS.find((item) => item.value === subscription.schema)?.label },
          { label: "Topic", value: subscription.systemTopic },
          { label: "Endpoint Type", value: "Service Bus Queue" },
          { label: "Endpoint", value: `${subscription.endpoint.namespace}/${subscription.endpoint.queue}` },
          { label: "Provisioning state", value: "Succeeded" },
          { label: "Matched / filtered out", value: `${subscription.matched} / ${subscription.filtered}` },
        ]}
      />
      <Tabs
        label="Event subscription settings"
        tabs={[
          { id: "filters", label: "Filters" },
          { id: "features", label: "Additional Features", disabled: true },
          { id: "delivery", label: "Delivery Properties", disabled: true },
        ]}
        active="filters"
        onChange={() => undefined}
      />
      <FormSection title="Event Types">
        <EventTypesField value={types} onChange={setTypes} />
      </FormSection>
      <FormSection title="Subject Filters">
        <SubjectFilterFields value={subject} onChange={setSubject} />
      </FormSection>
      {error && (
        <div className="mt-4">
          <Alert kind="error">{error}</Alert>
        </div>
      )}
      <div className="mt-4 flex gap-2">
        <Button variant="primary" onClick={() => setError(onSave(types, subject))}>
          Save
        </Button>
        <Button
          variant="ghost"
          onClick={() => {
            setTypes(subscription.eventTypes);
            setSubject(subscription.subject);
            setError(null);
          }}
        >
          Discard
        </Button>
      </div>
      {sim.loopEvents > 0 && !subscription.subject.enabled && (
        <div className="mt-4">
          <Alert kind="warning" title="Events loop back into the queue">
            {plural(sim.loopEvents, "event")} for blobs in {PROCESSED}/ went back into the queue. The function wrote them, so each one triggers it again.
          </Alert>
        </div>
      )}
    </div>
  );
}

function SystemTopicsView({ sim, go }: { sim: FilePipelineState; go: Go }) {
  return (
    <div>
      <Breadcrumbs items={[homeCrumb(go), gridCrumb(go), { label: "System topics" }]} />
      <PageHeading title="Event Grid | System topics" description={SUBSCRIPTION} />
      <div className="mb-4">
        <Alert kind="info" title="Event subscriptions for storage events start on the storage account">
          A system topic represents the events an Azure service publishes, like Blob Created. To subscribe to your storage account&apos;s events, open the
          storage account&apos;s Events page and choose + Event Subscription. That also creates the system topic.{" "}
          <button type="button" className="font-semibold underline" onClick={() => go({ name: "storage-list" })}>
            Go to Storage accounts
          </button>
        </Alert>
      </div>
      <CommandBar>
        <Command label="+ Create" title="In this lab, the storage account's Events page creates the system topic" />
        <Command label="Manage view" />
        {refresh}
        <Command label="Delete" />
      </CommandBar>
      <DataTable
        variant="azure"
        label="System topics"
        rows={sim.systemTopics}
        rowKey={(row) => row.name}
        filterPlaceholder="Filter for any field..."
        minWidth={720}
        emptyTitle="No Event Grid system topics to display"
        emptyBody="Your first event subscription on the storage account creates its system topic."
        columns={[
          { header: "Name", text: (row) => row.name, cell: (row) => <RowLink onClick={() => go({ name: "system-topic", topic: row.name })}>{row.name}</RowLink> },
          { header: "Topic type", cell: () => "Microsoft.Storage.StorageAccounts" },
          { header: "Source", text: (row) => row.account, cell: (row) => row.account },
          { header: "Resource group", cell: () => RESOURCE_GROUP },
          { header: "Location", cell: () => REGION_LABEL },
          { header: "Event subscriptions", cell: (row) => subscriptionsFor(sim, row.account).length },
        ]}
      />
    </div>
  );
}

function SystemTopicView({ sim, topicName, go }: { sim: FilePipelineState; topicName: string; go: Go }) {
  const topic = sim.systemTopics.find((item) => item.name === topicName)!;
  const subscriptions = subscriptionsFor(sim, topic.account);
  return (
    <div>
      <ResourceHeader title={topic.name} subtitle="Event Grid System Topic" icon={<BellIcon width={20} height={20} />} crumbs={[homeCrumb(go), gridCrumb(go), { label: topic.name }]} />
      <CommandBar>
        <Command label="+ Event Subscription" onClick={() => go({ name: "subscription-create", account: topic.account })} />
        <Command label="Delete" />
        {refresh}
      </CommandBar>
      <DetailsCard
        title="Essentials"
        items={[
          { label: "Resource group", value: RESOURCE_GROUP },
          { label: "Location", value: REGION_LABEL },
          { label: "Topic type", value: "Storage Accounts (Blob & GPv2)" },
          { label: "Source resource", value: <RowLink onClick={() => go({ name: "account", account: topic.account, page: "events" })}>{topic.account}</RowLink> },
          { label: "Published events", value: topic.published },
          { label: "Matched events", value: subscriptions.reduce((sum, item) => sum + item.matched, 0) },
        ]}
      />
      <SectionTitle>Event subscriptions</SectionTitle>
      <DataTable
        variant="azure"
        label="Event subscriptions"
        rows={subscriptions}
        rowKey={(row) => row.name}
        minWidth={560}
        emptyTitle="No event subscriptions"
        columns={[
          { header: "Name", text: (row) => row.name, cell: (row) => <RowLink onClick={() => go({ name: "subscription", subscription: row.name })}>{row.name}</RowLink> },
          { header: "Endpoint", cell: (row) => `Service Bus Queue: ${row.endpoint.queue}` },
          { header: "Subject filter", cell: (row) => subjectSummary(row.subject) },
        ]}
      />
    </div>
  );
}

/* ------------------------------------------------------------------------ */
/* Access control (IAM)                                                      */
/* ------------------------------------------------------------------------ */

function IamPage({ assignments, onAdd }: { assignments: Array<{ role: string; principal: string; principalId: string }>; onAdd: () => void }) {
  const rows = [
    { key: "owner", name: "Sandbox learner", type: "User", role: "Owner", scope: "Subscription (Inherited)" },
    ...assignments.map((item) => ({ key: `${item.role}-${item.principal}`, name: item.principal, type: "Function App (managed identity)", role: item.role, scope: "This resource" })),
  ];
  return (
    <>
      <CommandBar>
        <CommandMenu label="+ Add" items={[{ label: "Add role assignment", onClick: onAdd }, { label: "Add co-administrator" }, { label: "Add custom role" }]} />
        <Command label="Download role assignments" />
        <Command label="Edit columns" />
        {refresh}
        <Command label="Remove" />
      </CommandBar>
      <Tabs
        label="Access control"
        tabs={[
          { id: "check", label: "Check access", disabled: true },
          { id: "assignments", label: "Role assignments" },
          { id: "roles", label: "Roles", disabled: true },
          { id: "deny", label: "Deny assignments", disabled: true },
        ]}
        active="assignments"
        onChange={() => undefined}
      />
      <DataTable
        variant="azure"
        label="Role assignments"
        rows={rows}
        rowKey={(row) => row.key}
        filterPlaceholder="Search by name or email"
        minWidth={640}
        columns={[
          { header: "Name", text: (row) => row.name, cell: (row) => row.name },
          { header: "Type", cell: (row) => row.type },
          { header: "Role", text: (row) => row.role, cell: (row) => row.role },
          { header: "Scope", cell: (row) => row.scope },
          { header: "Condition", cell: () => "None" },
        ]}
      />
    </>
  );
}

type RoleTab = "role" | "members" | "conditions" | "review";

function RoleAssignmentView({ sim, scope, go, onAssign }: { sim: FilePipelineState; scope: Scope; go: Go; onAssign: (role: string, member: string) => string | null }) {
  const [tab, setTab] = useState<RoleTab>("role");
  const [role, setRole] = useState<string | null>(null);
  const [members, setMembers] = useState<string[]>([]);
  const [picking, setPicking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const roles = ROLES[scope.kind];
  const back: View = scope.kind === "storage" ? { name: "account", account: scope.name, page: "iam" } : { name: "namespace", namespace: scope.name, page: "iam" };
  const order: RoleTab[] = ["role", "members", "review"];
  const index = order.indexOf(tab);
  const problem = !role ? "Select a role on the Role tab." : members.length === 0 ? "Select a member on the Members tab." : null;
  const app = members[0] ? findApp(sim, members[0]) : undefined;

  function reviewAndAssign() {
    if (tab !== "review") {
      setError(null);
      setTab("review");
      return;
    }
    if (problem) {
      setError(problem);
      return;
    }
    setError(onAssign(role!, members[0]));
  }

  return (
    <div>
      <Breadcrumbs
        items={[homeCrumb(go), scope.kind === "storage" ? storageCrumb(go) : busCrumb(go), { label: scope.name, onClick: () => go(back) }, { label: "Access control (IAM)", onClick: () => go(back) }, { label: "Add role assignment" }]}
      />
      <PageHeading title="Add role assignment" />
      <Tabs<RoleTab>
        label="Add role assignment"
        tabs={[
          { id: "role", label: "Role" },
          { id: "members", label: "Members" },
          { id: "conditions", label: "Conditions", disabled: true },
          { id: "review", label: "Review + assign" },
        ]}
        active={tab}
        onChange={(next) => {
          setError(null);
          setTab(next);
        }}
      />
      {tab === "role" && (
        <>
          <p className="mb-3 text-[13px] leading-6 text-[#334a68]">
            A role definition is a collection of permissions. Job function roles allow management of specific resources. Pick the least privileged role
            that lets the function do its job.
          </p>
          <Tabs
            label="Role type"
            tabs={[
              { id: "job", label: "Job function roles" },
              { id: "privileged", label: "Privileged administrator roles", disabled: true },
            ]}
            active="job"
            onChange={() => undefined}
          />
          <DataTable
            variant="azure"
            label="Roles"
            rows={roles}
            rowKey={(row) => row.name}
            selectable
            selected={role ? [role] : []}
            onSelect={(keys) => setRole(keys[0] ?? null)}
            filterPlaceholder="Search by role name, description, permission, or ID"
            minWidth={640}
            columns={[
              { header: "Name", text: (row) => row.name, cell: (row) => <span className="font-medium">{row.name}</span> },
              { header: "Description", text: (row) => row.description, cell: (row) => <span className="whitespace-normal">{row.description}</span> },
              { header: "Type", cell: () => "BuiltInRole" },
            ]}
          />
        </>
      )}
      {tab === "members" && (
        <Card>
          <div className="space-y-4 px-5 py-4">
            <KeyValue label="Selected role">{role ?? "No role selected"}</KeyValue>
            <RadioCards
              legend="Assign access to"
              name="assign-to"
              value="identity"
              onChange={() => undefined}
              columns={2}
              options={[
                { value: "user", label: "User, group, or service principal", disabled: true },
                { value: "identity", label: "Managed identity", description: "The function app's system-assigned identity signs in without any secret." },
              ]}
            />
            <div>
              <p className="text-[13px] font-semibold">Members</p>
              <Button className="mt-1.5" onClick={() => setPicking(true)}>
                + Select members
              </Button>
              {members.length > 0 && (
                <table aria-label="Selected members" className="mt-3 w-full text-left text-[13px]">
                  <thead>
                    <tr className="border-b border-[#d7e2f2] text-[12.5px] font-semibold text-[#334a68]">
                      <th scope="col" className="py-1.5 pr-3">Name</th>
                      <th scope="col" className="py-1.5 pr-3">Object ID</th>
                      <th scope="col" className="py-1.5">Type</th>
                    </tr>
                  </thead>
                  <tbody>
                    {members.map((member) => (
                      <tr key={member}>
                        <td className="py-1.5 pr-3">{member}</td>
                        <td className="py-1.5 pr-3 font-mono text-[12px]">{findApp(sim, member)?.identity.principalId}</td>
                        <td className="py-1.5">Function App</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </Card>
      )}
      {tab === "review" && (
        <ReviewSection
          title="Review + assign"
          items={[
            ["Role", role ?? "Not selected"],
            ["Scope", `/subscriptions/${SUBSCRIPTION_ID}/resourceGroups/${RESOURCE_GROUP}/providers/${scope.kind === "storage" ? "Microsoft.Storage/storageAccounts" : "Microsoft.ServiceBus/namespaces"}/${scope.name}`],
            ["Members", app ? `${app.name} (Function App, ${app.identity.principalId})` : "Not selected"],
            ["Condition", "None"],
          ]}
        />
      )}
      {error && (
        <div className="mt-4">
          <Alert kind="error">{error}</Alert>
        </div>
      )}
      <div className="sticky bottom-0 mt-5 flex flex-wrap gap-2 border-t border-[#d7e2f2] bg-[#f5f5f5] py-3">
        <Button variant="primary" onClick={reviewAndAssign}>
          Review + assign
        </Button>
        <Button disabled={index <= 0} onClick={() => setTab(order[index - 1])}>
          Previous
        </Button>
        <Button disabled={index >= order.length - 1} onClick={() => setTab(order[index + 1])}>
          Next
        </Button>
        <Button variant="ghost" onClick={() => go(back)}>
          Cancel
        </Button>
      </div>
      {picking && (
        <SelectMembersPanel
          sim={sim}
          initial={members}
          onClose={() => setPicking(false)}
          onSelect={(value) => {
            setMembers(value);
            setPicking(false);
          }}
        />
      )}
    </div>
  );
}

function SelectMembersPanel({ sim, initial, onClose, onSelect }: { sim: FilePipelineState; initial: string[]; onClose: () => void; onSelect: (members: string[]) => void }) {
  const apps = sim.functionApps.filter((item) => item.identity.enabled);
  const [chosen, setChosen] = useState<string[]>(initial);
  return (
    <Modal
      title="Select managed identities"
      side
      onClose={onClose}
      footer={
        <>
          <Button variant="primary" disabled={chosen.length === 0} onClick={() => onSelect(chosen.slice(0, 1))}>
            Select
          </Button>
          <Button onClick={onClose}>Close</Button>
        </>
      }
    >
      <div className="space-y-4">
        <Field id="mi-subscription" label="Subscription">
          <Select id="mi-subscription" value={SUBSCRIPTION} onChange={() => undefined} options={[{ value: SUBSCRIPTION, label: SUBSCRIPTION }]} disabled />
        </Field>
        <Field id="mi-type" label="Managed identity">
          <Select id="mi-type" value="function-app" onChange={() => undefined} options={[{ value: "function-app", label: `Function App (${apps.length})` }]} />
        </Field>
        {apps.length === 0 ? (
          <Alert kind="warning">
            No managed identities found. Turn on the system-assigned identity on the function app&apos;s Settings &gt; Identity page first.
          </Alert>
        ) : (
          <fieldset className="space-y-2">
            <legend className="text-[13px] font-semibold">Select</legend>
            {apps.map((item) => (
              <Checkbox
                key={item.name}
                label={item.name}
                description={`/subscriptions/${SUBSCRIPTION_ID}/resourceGroups/${RESOURCE_GROUP}/providers/Microsoft.Web/sites/${item.name}`}
                checked={chosen.includes(item.name)}
                onChange={(checked) => setChosen(checked ? [item.name] : [])}
              />
            ))}
          </fieldset>
        )}
      </div>
    </Modal>
  );
}

/* ------------------------------------------------------------------------ */
/* Service Bus                                                               */
/* ------------------------------------------------------------------------ */

function NamespaceListView({ sim, go }: { sim: FilePipelineState; go: Go }) {
  return (
    <div>
      <Breadcrumbs items={[homeCrumb(go), { label: "Service Bus" }]} />
      <PageHeading title="Service Bus" description={`${SUBSCRIPTION} · Default Directory`} />
      <CommandBar>
        <Command label="+ Create" onClick={() => go({ name: "sb-create" })} />
        <Command label="Manage view" />
        {refresh}
        <Command label="Export to CSV" />
        <Command label="Delete" />
      </CommandBar>
      <DataTable
        variant="azure"
        label="Service Bus namespaces"
        rows={sim.namespaces}
        rowKey={(row) => row.name}
        filterPlaceholder="Filter for any field..."
        minWidth={720}
        emptyTitle="No Service Bus namespaces to display"
        emptyBody="A namespace is the container for your queues. Create one for the invoice jobs."
        emptyAction={
          <Button variant="primary" onClick={() => go({ name: "sb-create" })}>
            Create
          </Button>
        }
        columns={[
          { header: "Name", text: (row) => row.name, cell: (row) => <RowLink onClick={() => go({ name: "namespace", namespace: row.name, page: "overview" })}>{row.name}</RowLink> },
          { header: "Status", cell: () => <StatusIndicator tone="ok">Active</StatusIndicator> },
          { header: "Resource group", cell: (row) => row.resourceGroup },
          { header: "Location", cell: () => REGION_LABEL },
          { header: "Pricing tier", text: (row) => row.tier, cell: (row) => row.tier },
          { header: "Subscription", cell: () => SUBSCRIPTION },
        ]}
      />
    </div>
  );
}

type NamespaceTab = "basics" | "advanced" | "networking" | "tags" | "review";

function CreateNamespaceView({ sim, go, onCreate }: { sim: FilePipelineState; go: Go; onCreate: (input: { name: string; tier: ServiceBusTier }) => string | null }) {
  const [tab, setTab] = useState<NamespaceTab>("basics");
  const [name, setName] = useState("");
  const [tier, setTier] = useState<ServiceBusTier>("Standard");
  const [visited, setVisited] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const error = validateNamespaceName(sim, name);
  const showError = name.trim() !== "" || visited ? error : null;
  const tabs = (
    [
      ["basics", "Basics", true],
      ["advanced", "Advanced", false],
      ["networking", "Networking", false],
      ["tags", "Tags", false],
      ["review", "Review + create", true],
    ] as Array<[NamespaceTab, string, boolean]>
  ).map(([id, label, enabled]) => ({ id, label, enabled }));
  const option = TIER_OPTIONS.find((item) => item.value === tier)!;
  return (
    <AzureCreateWizard<NamespaceTab>
      title="Create namespace"
      breadcrumbs={[homeCrumb(go), busCrumb(go), { label: "Create namespace" }]}
      tabs={tabs}
      tab={tab}
      onTab={(next) => {
        if (next === "review") {
          setVisited(true);
        }
        setTab(next);
      }}
      valid={!error}
      onCreate={() => setSubmitError(onCreate({ name, tier }))}
      onCancel={() => go({ name: "sb-list" })}
    >
      {tab === "basics" && (
        <>
          <ProjectDetails />
          <FormSection title="Instance details">
            <Field id="ns-name" label="Namespace name" description="6 to 50 letters, numbers and hyphens. The name becomes <name>.servicebus.windows.net, so it must be unique across Azure." error={showError}>
              <TextInput id="ns-name" value={name} onChange={(event) => setName(event.target.value)} aria-invalid={Boolean(showError) || undefined} autoComplete="off" spellCheck={false} />
            </Field>
            <RegionField id="ns-location" label="Location" />
            <Field id="ns-tier" label="Pricing tier" description={option.description}>
              <Select id="ns-tier" value={tier} onChange={(value) => setTier(value as ServiceBusTier)} options={TIER_OPTIONS.map((item) => ({ value: item.value, label: item.label, disabled: item.disabled }))} />
            </Field>
          </FormSection>
        </>
      )}
      {tab === "review" && (
        <>
          {visited && error && <Alert kind="error">Basics &gt; Namespace name: {error}</Alert>}
          {submitError && <Alert kind="error">{submitError}</Alert>}
          <ReviewSection
            title="Basics"
            items={[
              ["Subscription", SUBSCRIPTION],
              ["Resource group", RESOURCE_GROUP],
              ["Namespace name", name.trim() ? namespaceHost(name.trim()) : "Not set"],
              ["Location", REGION_LABEL],
              ["Pricing tier", tier],
            ]}
          />
        </>
      )}
    </AzureCreateWizard>
  );
}

function NamespaceView({ sim, namespace, page, go, onNewQueue }: { sim: FilePipelineState; namespace: Namespace; page: NamespacePage; go: Go; onNewQueue: () => void }) {
  const pageLabel = { overview: "", iam: "Access control (IAM)", queues: "Queues" }[page];
  const topicsNote = namespace.tier === "Basic" ? "Topics aren't available on the Basic tier" : "Not part of this lab";
  const queuesTable = (
    <DataTable
      variant="azure"
      label="Queues"
      rows={namespace.queues}
      rowKey={(row) => row.name}
      filterPlaceholder="Search to filter items..."
      minWidth={720}
      emptyTitle="No queues yet"
      emptyBody={`Add the ${QUEUE_NAME} queue. Event Grid sends one message per uploaded file, and the function receives them.`}
      columns={[
        { header: "Name", text: (row) => row.name, cell: (row) => <RowLink onClick={() => go({ name: "queue", namespace: namespace.name, queue: row.name, page: "overview" })}>{row.name}</RowLink> },
        { header: "Status", cell: () => <StatusIndicator tone="ok">Active</StatusIndicator> },
        { header: "Max size", cell: (row) => `${row.maxSizeGb} GB` },
        { header: "Max delivery count", cell: (row) => row.maxDeliveryCount },
        { header: "Active message count", cell: (row) => row.active.length },
        { header: "Dead-letter message count", cell: (row) => row.deadLetter.length },
      ]}
    />
  );
  return (
    <div>
      <ResourceHeader
        title={pageLabel ? `${namespace.name} | ${pageLabel}` : namespace.name}
        subtitle="Service Bus Namespace"
        icon={<BellIcon width={20} height={20} />}
        crumbs={[homeCrumb(go), busCrumb(go), { label: namespace.name }]}
      />
      {page === "overview" && (
        <>
          <CommandBar>
            <Command label="+ Queue" onClick={onNewQueue} />
            <Command label="+ Topic" title={topicsNote} />
            <Command label="Delete" />
            {refresh}
          </CommandBar>
          <DetailsCard
            title="Essentials"
            items={[
              { label: "Resource group", value: namespace.resourceGroup },
              { label: "Status", value: "Active" },
              { label: "Location", value: REGION_LABEL },
              { label: "Subscription", value: SUBSCRIPTION },
              { label: "Host name", value: namespaceHost(namespace.name) },
              { label: "Pricing tier", value: namespace.tier },
              { label: "Created", value: formatDate(namespace.createdAt) },
            ]}
          />
          {queuesTable}
        </>
      )}
      {page === "queues" && (
        <>
          <CommandBar>
            <Command label="+ Queue" onClick={onNewQueue} />
            {refresh}
          </CommandBar>
          {queuesTable}
        </>
      )}
      {page === "iam" && <IamPage assignments={namespace.roleAssignments} onAdd={() => go({ name: "role-assign", scope: { kind: "namespace", name: namespace.name } })} />}
      {page !== "iam" && sim.eventSubscriptions.length === 0 && namespace.queues.some((queue) => queue.name === QUEUE_NAME) && (
        <p className="mt-3 text-[12.5px] text-[#536780]">Next: the storage account&apos;s Events page sends Blob Created events to this queue.</p>
      )}
    </div>
  );
}

function CreateQueuePanel({ namespace, onClose, onCreate }: { namespace: Namespace; onClose: () => void; onCreate: (input: ReturnType<typeof defaultQueueInput>) => string | null }) {
  const defaults = defaultQueueInput();
  const [name, setName] = useState("");
  const [size, setSize] = useState(String(defaults.maxSizeGb));
  const [count, setCount] = useState(String(defaults.maxDeliveryCount));
  const [ttl, setTtl] = useState(String(defaults.ttlDays));
  const [lock, setLock] = useState(String(defaults.lockDurationSeconds));
  const [deadLetter, setDeadLetter] = useState(defaults.deadLetterOnExpiration);
  const [tried, setTried] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const input = { name, maxSizeGb: Number(size), maxDeliveryCount: toInt(count), lockDurationSeconds: Number(lock), ttlDays: toInt(ttl), deadLetterOnExpiration: deadLetter };
  const errors = validateQueue(namespace, input);
  const basic = namespace.tier === "Basic";
  return (
    <Modal
      title="Create queue"
      side
      onClose={onClose}
      footer={
        <>
          <Button
            variant="primary"
            onClick={() => {
              setTried(true);
              if (!errors.name && !errors.maxDeliveryCount && !errors.ttlDays) {
                setError(onCreate(input));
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
        <Field id="queue-name" label="Name" error={tried ? errors.name : null}>
          <TextInput id="queue-name" value={name} onChange={(event) => setName(event.target.value)} autoComplete="off" spellCheck={false} />
        </Field>
        <Field id="queue-size" label="Max queue size">
          <Select id="queue-size" value={size} onChange={setSize} options={[1, 2, 3, 4, 5].map((value) => ({ value: String(value), label: `${value} GB` }))} />
        </Field>
        <Field id="queue-count" label="Max delivery count" description="How many times a message is delivered before it moves to the dead-letter queue. 1 to 2000." error={tried ? errors.maxDeliveryCount : null}>
          <TextInput id="queue-count" inputMode="numeric" value={count} onChange={(event) => setCount(event.target.value)} autoComplete="off" />
        </Field>
        <Field id="queue-ttl" label="Message time to live (days)" error={tried ? errors.ttlDays : null}>
          <TextInput id="queue-ttl" inputMode="numeric" value={ttl} onChange={(event) => setTtl(event.target.value)} autoComplete="off" />
        </Field>
        <Field id="queue-lock" label="Lock duration" description="How long a receiver holds a message before Service Bus makes it available again.">
          <Select id="queue-lock" value={lock} onChange={setLock} options={LOCK_DURATIONS.map((item) => ({ value: String(item.value), label: item.label }))} />
        </Field>
        <div className="space-y-2.5">
          <Checkbox label="Enable auto-delete on idle queue" checked={false} onChange={() => undefined} disabled />
          <Checkbox label="Enable duplicate detection" description={basic ? "Not available on the Basic tier." : undefined} checked={false} onChange={() => undefined} disabled />
          <Checkbox
            label="Enable dead lettering on message expiration"
            description="Messages that expire move to the dead-letter queue instead of being deleted."
            checked={deadLetter}
            onChange={setDeadLetter}
          />
          <Checkbox label="Enable partitioning" checked={false} onChange={() => undefined} disabled />
          <Checkbox label="Enable sessions" description={basic ? "Not available on the Basic tier." : undefined} checked={false} onChange={() => undefined} disabled />
          <Checkbox label="Forward messages to queue/topic" checked={false} onChange={() => undefined} disabled />
        </div>
        {error && <Alert kind="error">{error}</Alert>}
      </div>
    </Modal>
  );
}

function QueueView({
  namespace,
  queue,
  page,
  go,
  helper,
  onOpenMessage,
  onSave,
}: {
  namespace: Namespace;
  queue: Queue;
  page: QueuePage;
  go: Go;
  helper: ReactNode;
  onOpenMessage: (message: Message) => void;
  onSave: (input: { maxDeliveryCount: number; lockDurationSeconds: number; ttlDays: number; deadLetterOnExpiration: boolean }) => string | null;
}) {
  const pageLabel = { overview: "", properties: "Properties", explorer: "Service Bus Explorer" }[page];
  return (
    <div>
      <ResourceHeader
        title={pageLabel ? `${queue.name} | ${pageLabel}` : `${queue.name} (${namespace.name}/${queue.name})`}
        subtitle="Service Bus Queue"
        icon={<BellIcon width={20} height={20} />}
        crumbs={[homeCrumb(go), busCrumb(go), { label: namespace.name, onClick: () => go({ name: "namespace", namespace: namespace.name, page: "queues" }) }, { label: queue.name }]}
      />
      {page === "overview" && (
        <>
          <CommandBar>
            <Command label="Delete" />
            {refresh}
          </CommandBar>
          <DetailsCard
            title="Essentials"
            items={[
              { label: "Namespace", value: namespace.name },
              { label: "Queue URL", value: `https://${namespaceHost(namespace.name)}/${queue.name}` },
              { label: "Max delivery count", value: queue.maxDeliveryCount },
              { label: "Lock duration", value: lockLabel(queue.lockDurationSeconds) },
              { label: "Message time to live", value: `${queue.ttlDays} days` },
              { label: "Dead lettering on message expiration", value: queue.deadLetterOnExpiration ? "Enabled" : "Disabled" },
            ]}
          />
          <Card title="Message counts">
            <dl className="grid gap-4 border-t border-[#eef2f7] px-5 py-4 sm:grid-cols-3">
              <KeyValue label="Active message count">{queue.active.length}</KeyValue>
              <KeyValue label="Dead-letter message count">{queue.deadLetter.length}</KeyValue>
              <KeyValue label="Scheduled message count">0</KeyValue>
            </dl>
          </Card>
          {helper}
        </>
      )}
      {page === "properties" && <QueueProperties queue={queue} onSave={onSave} />}
      {page === "explorer" && <ExplorerPage queue={queue} helper={helper} onOpenMessage={onOpenMessage} />}
    </div>
  );
}

function QueueProperties({ queue, onSave }: { queue: Queue; onSave: (input: { maxDeliveryCount: number; lockDurationSeconds: number; ttlDays: number; deadLetterOnExpiration: boolean }) => string | null }) {
  const [count, setCount] = useState(String(queue.maxDeliveryCount));
  const [lock, setLock] = useState(String(queue.lockDurationSeconds));
  const [ttl, setTtl] = useState(String(queue.ttlDays));
  const [deadLetter, setDeadLetter] = useState(queue.deadLetterOnExpiration);
  const [error, setError] = useState<string | null>(null);
  return (
    <>
      <CommandBar>
        <Command label="Save changes" onClick={() => setError(onSave({ maxDeliveryCount: toInt(count), lockDurationSeconds: Number(lock), ttlDays: toInt(ttl), deadLetterOnExpiration: deadLetter }))} />
        <Command
          label="Discard changes"
          onClick={() => {
            setCount(String(queue.maxDeliveryCount));
            setLock(String(queue.lockDurationSeconds));
            setTtl(String(queue.ttlDays));
            setDeadLetter(queue.deadLetterOnExpiration);
            setError(null);
          }}
        />
      </CommandBar>
      <Card>
        <div className="space-y-4 px-5 py-4">
          <Field id="prop-count" label="Max delivery count" description="1 to 2000.">
            <TextInput id="prop-count" inputMode="numeric" value={count} onChange={(event) => setCount(event.target.value)} autoComplete="off" />
          </Field>
          <Field id="prop-lock" label="Lock duration">
            <Select id="prop-lock" value={lock} onChange={setLock} options={LOCK_DURATIONS.map((item) => ({ value: String(item.value), label: item.label }))} />
          </Field>
          <Field id="prop-ttl" label="Message time to live (days)">
            <TextInput id="prop-ttl" inputMode="numeric" value={ttl} onChange={(event) => setTtl(event.target.value)} autoComplete="off" />
          </Field>
          <Checkbox label="Enable dead lettering on message expiration" checked={deadLetter} onChange={setDeadLetter} />
          {error && <Alert kind="error">{error}</Alert>}
        </div>
      </Card>
    </>
  );
}

function ExplorerPage({ queue, helper, onOpenMessage }: { queue: Queue; helper: ReactNode; onOpenMessage: (message: Message) => void }) {
  const [source, setSource] = useState<"queue" | "dead-letter">("queue");
  const [peeked, setPeeked] = useState<Message[] | null>(null);
  return (
    <>
      <CommandBar>
        <Command label="Send messages" />
        <Command label="Re-send selected messages" />
        {refresh}
      </CommandBar>
      <p className="mb-3 text-[13px] text-[#334a68]">
        Peek mode shows messages without locking or removing them. Active: {queue.active.length} · Dead-letter: {queue.deadLetter.length}
      </p>
      <Tabs
        label="Message source"
        tabs={[
          { id: "queue", label: "Queue" },
          { id: "dead-letter", label: "Dead-letter" },
        ]}
        active={source}
        onChange={(next) => {
          setSource(next);
          setPeeked(null);
        }}
      />
      <div className="mb-3">
        <Button variant="primary" onClick={() => setPeeked(source === "queue" ? queue.active : queue.deadLetter)}>
          Peek from start
        </Button>
      </div>
      {peeked && (
        <DataTable
          variant="azure"
          label={source === "queue" ? "Queue messages" : "Dead-letter messages"}
          rows={peeked}
          rowKey={(row) => String(row.sequenceNumber)}
          minWidth={760}
          emptyTitle="No messages"
          emptyBody={source === "queue" ? "No active messages right now." : "Nothing has been dead-lettered."}
          columns={[
            { header: "Sequence number", cell: (row) => <RowLink onClick={() => onOpenMessage(row)}>{row.sequenceNumber}</RowLink> },
            { header: "Message ID", cell: (row) => <span className="font-mono text-[12px]">{row.messageId}</span> },
            { header: "Subject", cell: (row) => `${row.container}/${row.blob}` },
            { header: "Enqueued time", cell: (row) => formatDate(row.enqueuedTime) },
            { header: "Delivery count", cell: (row) => row.deliveryCount },
            ...(source === "dead-letter" ? [{ header: "Dead-letter reason", cell: (row: Message) => row.deadLetterReason ?? "" }] : []),
          ]}
        />
      )}
      {helper}
    </>
  );
}

function MessagePanel({ message, onClose }: { message: Message; onClose: () => void }) {
  return (
    <Modal title={`Message ${message.sequenceNumber}`} side onClose={onClose}>
      <div className="space-y-4">
        <dl className="grid gap-3">
          <KeyValue label="Sequence number">{message.sequenceNumber}</KeyValue>
          <KeyValue label="Message ID">{message.messageId}</KeyValue>
          <KeyValue label="Enqueued time">{formatDate(message.enqueuedTime)}</KeyValue>
          <KeyValue label="Delivery count">{message.deliveryCount}</KeyValue>
          <KeyValue label="Content type">application/json</KeyValue>
          {message.deadLetterReason && <KeyValue label="DeadLetterReason">{message.deadLetterReason}</KeyValue>}
          {message.deadLetterErrorDescription && <KeyValue label="DeadLetterErrorDescription">{message.deadLetterErrorDescription}</KeyValue>}
        </dl>
        <div>
          <label htmlFor="message-body" className="block text-[13px] font-semibold">
            Message body
          </label>
          <textarea id="message-body" readOnly rows={14} value={message.body} className={`${textareaClass} mt-1.5`} />
        </div>
      </div>
    </Modal>
  );
}

/* ------------------------------------------------------------------------ */
/* Function App                                                              */
/* ------------------------------------------------------------------------ */

function FunctionAppListView({ sim, go }: { sim: FilePipelineState; go: Go }) {
  return (
    <div>
      <Breadcrumbs items={[homeCrumb(go), { label: "Function App" }]} />
      <PageHeading title="Function App" description={`${SUBSCRIPTION} · Default Directory`} />
      <CommandBar>
        <Command label="+ Create" onClick={() => go({ name: "func-hosting" })} />
        <Command label="Manage view" />
        {refresh}
        <Command label="Export to CSV" />
        <Command label="Delete" />
      </CommandBar>
      <DataTable
        variant="azure"
        label="Function apps"
        rows={sim.functionApps}
        rowKey={(row) => row.name}
        filterPlaceholder="Filter for any field..."
        minWidth={760}
        emptyTitle="No function apps to display"
        emptyBody="A function app hosts the code that summarizes each invoice."
        emptyAction={
          <Button variant="primary" onClick={() => go({ name: "func-hosting" })}>
            Create
          </Button>
        }
        columns={[
          { header: "Name", text: (row) => row.name, cell: (row) => <RowLink onClick={() => go({ name: "app", app: row.name, page: "overview" })}>{row.name}</RowLink> },
          { header: "Status", cell: () => <StatusIndicator tone="ok">Running</StatusIndicator> },
          { header: "Location", cell: () => REGION_LABEL },
          { header: "Pricing tier", cell: (row) => row.plan },
          { header: "Runtime stack", cell: (row) => `${row.runtime} ${row.version}` },
          { header: "Resource group", cell: (row) => row.resourceGroup },
        ]}
      />
    </div>
  );
}

function HostingView({ go }: { go: Go }) {
  const [plan, setPlan] = useState<HostingPlan | "premium" | "app-service" | "aca">("Flex Consumption");
  return (
    <div>
      <Breadcrumbs items={[homeCrumb(go), appsCrumb(go), { label: "Create Function App" }]} />
      <PageHeading title="Create Function App" description="Select a hosting option. You can't change the hosting plan after the app is created." />
      <RadioCards
        legend="Hosting plans"
        name="hosting"
        value={plan}
        onChange={setPlan}
        columns={1}
        options={[
          { value: "Flex Consumption", label: "Flex Consumption", badge: "Recommended", description: "Pay for the time your code runs, scale to zero, and use managed identities and virtual networks. Linux only." },
          { value: "Consumption", label: "Consumption", description: "The classic serverless plan: pay per execution and scale to zero." },
          { value: "premium", label: "Functions Premium", description: "Pre-warmed instances for no cold start. Not part of this lab.", disabled: true },
          { value: "app-service", label: "App Service", description: "Run on dedicated App Service plan instances. Not part of this lab.", disabled: true },
          { value: "aca", label: "Container Apps environment", description: "Run containerized functions. Not part of this lab.", disabled: true },
        ]}
      />
      <div className="mt-5 flex gap-2">
        <Button variant="primary" onClick={() => (plan === "Flex Consumption" || plan === "Consumption") && go({ name: "func-create", plan })}>
          Select
        </Button>
        <Button variant="ghost" onClick={() => go({ name: "func-list" })}>
          Cancel
        </Button>
      </div>
    </div>
  );
}

type AppTab = "basics" | "storage" | "networking" | "monitoring" | "deployment" | "authentication" | "tags" | "review";

function CreateFunctionAppView({
  sim,
  plan,
  go,
  onCreate,
}: {
  sim: FilePipelineState;
  plan: HostingPlan;
  go: Go;
  onCreate: (input: { name: string; plan: HostingPlan; runtime: Runtime; version: string }) => string | null;
}) {
  const [tab, setTab] = useState<AppTab>("basics");
  const [name, setName] = useState("");
  const [runtime, setRuntime] = useState<Runtime | "">("");
  const [version, setVersion] = useState("");
  const [visited, setVisited] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const nameError = validateFunctionAppName(sim, name);
  const runtimeError = runtime ? null : "Select a runtime stack.";
  const showName = name.trim() !== "" || visited ? nameError : null;
  const versions = runtime ? RUNTIME_VERSIONS[runtime] : [];
  const versionValue = versions.includes(version) ? version : (versions[0] ?? "");
  const enabled = new Set<AppTab>(["basics", "review"]);
  const tabs = (
    [
      ["basics", "Basics"],
      ["storage", "Storage"],
      ["networking", "Networking"],
      ["monitoring", "Monitoring"],
      ["deployment", "Deployment"],
      ["authentication", "Authentication"],
      ["tags", "Tags"],
      ["review", "Review + create"],
    ] as Array<[AppTab, string]>
  ).map(([id, label]) => ({ id, label, enabled: enabled.has(id) }));

  return (
    <AzureCreateWizard<AppTab>
      title={`Create Function App (${plan})`}
      breadcrumbs={[homeCrumb(go), appsCrumb(go), { label: "Create Function App" }]}
      tabs={tabs}
      tab={tab}
      onTab={(next) => {
        if (next === "review") {
          setVisited(true);
        }
        setTab(next);
      }}
      valid={!nameError && !runtimeError}
      onCreate={() => runtime && setSubmitError(onCreate({ name, plan, runtime, version: versionValue }))}
      onCancel={() => go({ name: "func-list" })}
    >
      {tab === "basics" && (
        <>
          <ProjectDetails />
          <FormSection title="Instance Details">
            <Field id="app-name" label="Function App name" description="Your app's address becomes <name>.azurewebsites.net, so the name must be unique across Azure." error={showName}>
              <TextInput id="app-name" value={name} onChange={(event) => setName(event.target.value)} aria-invalid={Boolean(showName) || undefined} autoComplete="off" spellCheck={false} />
            </Field>
            <Field id="app-runtime" label="Runtime stack" error={visited ? runtimeError : null}>
              <Select
                id="app-runtime"
                value={runtime}
                onChange={(value) => setRuntime(value as Runtime | "")}
                options={[
                  { value: "", label: "Select a runtime stack" },
                  { value: "dotnet", label: ".NET", disabled: true },
                  { value: "java", label: "Java", disabled: true },
                  { value: "Node.js", label: "Node.js" },
                  { value: "Python", label: "Python" },
                  { value: "powershell", label: "PowerShell Core", disabled: true },
                ]}
              />
            </Field>
            <Field id="app-version" label="Version">
              <Select id="app-version" value={versionValue} onChange={setVersion} options={versions.map((item) => ({ value: item, label: item }))} disabled={!runtime} />
            </Field>
            <RegionField id="app-region" />
            {plan === "Flex Consumption" && <KeyValue label="Instance size">2048 MB</KeyValue>}
            <KeyValue label="Operating System">Linux</KeyValue>
          </FormSection>
        </>
      )}
      {tab === "review" && (
        <>
          {visited && nameError && <Alert kind="error">Basics &gt; Function App name: {nameError}</Alert>}
          {visited && runtimeError && <Alert kind="error">Basics &gt; Runtime stack: {runtimeError}</Alert>}
          {submitError && <Alert kind="error">{submitError}</Alert>}
          <ReviewSection
            title="Basics"
            items={[
              ["Subscription", SUBSCRIPTION],
              ["Resource group", RESOURCE_GROUP],
              ["Name", name.trim() || "Not set"],
              ["Hosting plan", plan],
              ["Runtime stack", runtime ? `${runtime} ${versionValue}` : "Not set"],
              ["Region", REGION_LABEL],
            ]}
          />
          <ReviewSection
            title="Storage and monitoring"
            items={[
              ["Host storage account", "(New) a storage account for the Functions host"],
              ["Application Insights", "Enabled"],
            ]}
          />
        </>
      )}
    </AzureCreateWizard>
  );
}

function functionsTable(app: FunctionApp, go: Go) {
  return (
    <DataTable
      variant="azure"
      label="Functions"
      rows={app.functions}
      rowKey={(row) => row.name}
      filterPlaceholder="Filter by name..."
      minWidth={520}
      emptyTitle="No functions yet"
      emptyBody="Create a function from the Azure Service Bus Queue trigger template so it runs for each message in the queue."
      columns={[
        { header: "Name", text: (row) => row.name, cell: (row) => <RowLink onClick={() => go({ name: "function", app: app.name, fn: row.name, tab: "code" })}>{row.name}</RowLink> },
        { header: "Trigger", cell: (row) => templateLabel(row.template) },
        { header: "Status", cell: () => <StatusIndicator tone="ok">Enabled</StatusIndicator> },
      ]}
    />
  );
}

function AppView({
  sim,
  app,
  page,
  go,
  onNewFunction,
  onIdentity,
}: {
  sim: FilePipelineState;
  app: FunctionApp;
  page: AppPage;
  go: Go;
  onNewFunction: () => void;
  onIdentity: (enabled: boolean) => void;
}) {
  const pageLabel = { overview: "", functions: "Functions", identity: "Identity", env: "Environment variables" }[page];
  return (
    <div>
      <ResourceHeader
        title={pageLabel ? `${app.name} | ${pageLabel}` : app.name}
        subtitle="Function App"
        icon={<ServerGlyph width={20} height={20} />}
        crumbs={[homeCrumb(go), appsCrumb(go), { label: app.name }]}
      />
      {page === "overview" && (
        <>
          <CommandBar>
            <Command label="Browse" />
            <Command label="Stop" />
            <Command label="Restart" />
            {refresh}
            <Command label="Delete" />
          </CommandBar>
          <DetailsCard
            title="Essentials"
            items={[
              { label: "Resource group", value: app.resourceGroup },
              { label: "Status", value: "Running" },
              { label: "Location", value: REGION_LABEL },
              { label: "Subscription", value: SUBSCRIPTION },
              { label: "Default domain", value: appHost(app.name) },
              { label: "Operating System", value: "Linux" },
              { label: "Hosting plan", value: app.plan },
              { label: "Runtime version", value: `${app.runtime} ${app.version}` },
              { label: "Managed identity", value: app.identity.enabled ? "System assigned: On" : "Off" },
            ]}
          />
          {app.hostError && (
            <div className="mb-4">
              <Alert kind="error" title="Function host error">
                {app.hostError}
              </Alert>
            </div>
          )}
          <SectionTitle>Functions</SectionTitle>
          {functionsTable(app, go)}
        </>
      )}
      {page === "functions" && (
        <>
          <CommandBar>
            <Command label="Create function" onClick={onNewFunction} />
            {refresh}
            <Command label="Delete" />
          </CommandBar>
          {functionsTable(app, go)}
        </>
      )}
      {page === "identity" && <IdentityPage sim={sim} app={app} onSave={onIdentity} />}
      {page === "env" && <EnvironmentPage app={app} />}
    </div>
  );
}

function IdentityPage({ sim, app, onSave }: { sim: FilePipelineState; app: FunctionApp; onSave: (enabled: boolean) => void }) {
  const [status, setStatus] = useState(app.identity.enabled);
  const assignments = [
    ...sim.namespaces.flatMap((namespace) => rolesFor(namespace.roleAssignments, app.name).map((role) => ({ role, resource: namespace.name, type: "Service Bus Namespace" }))),
    ...sim.storageAccounts.flatMap((account) => rolesFor(account.roleAssignments, app.name).map((role) => ({ role, resource: account.name, type: "Storage account" }))),
  ];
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
      <p className="mb-3 max-w-3xl text-[13px] leading-6 text-[#334a68]">
        A system assigned managed identity is restricted to one per resource and is tied to the lifecycle of this resource. You can grant permissions to the
        managed identity by using Azure role-based access control (Azure RBAC). The managed identity is authenticated with Microsoft Entra ID, so you
        don&apos;t have to store any credentials in code.
      </p>
      <CommandBar>
        <Command label="Save" onClick={() => onSave(status)} />
        <Command label="Discard" onClick={() => setStatus(app.identity.enabled)} />
        {refresh}
      </CommandBar>
      <Card>
        <div className="space-y-4 px-5 py-4">
          <Toggle label="Status" checked={status} onChange={setStatus} onLabel="On" offLabel="Off" />
          {app.identity.enabled && (
            <>
              <KeyValue label="Object (principal) ID">{app.identity.principalId}</KeyValue>
              <div>
                <p className="text-[13px] font-semibold">Azure role assignments</p>
                {assignments.length === 0 ? (
                  <p className="mt-0.5 text-[12.5px] text-[#536780]">None yet. Add them from each resource&apos;s Access control (IAM) page.</p>
                ) : (
                  <ul className="mt-1 list-disc pl-5 text-[13px] text-[#334a68]">
                    {assignments.map((item) => (
                      <li key={`${item.role}-${item.resource}`}>
                        {item.role} on {item.resource} ({item.type})
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </>
          )}
        </div>
      </Card>
    </>
  );
}

function EnvironmentPage({ app }: { app: FunctionApp }) {
  const settings = [
    { name: "APPLICATIONINSIGHTS_CONNECTION_STRING", value: "InstrumentationKey=(hidden);IngestionEndpoint=https://eastus-8.in.applicationinsights.azure.com/" },
    { name: "AzureWebJobsStorage__accountName", value: hostStorageName(app.name) },
    { name: "FUNCTIONS_EXTENSION_VERSION", value: "~4" },
    ...(app.plan === "Consumption" ? [{ name: "FUNCTIONS_WORKER_RUNTIME", value: app.runtime === "Node.js" ? "node" : "python" }] : []),
    ...app.functions.flatMap(connectionSettings),
  ];
  return (
    <>
      <Tabs
        label="Environment variables"
        tabs={[
          { id: "app", label: "App settings" },
          { id: "conn", label: "Connection strings", disabled: true },
        ]}
        active="app"
        onChange={() => undefined}
      />
      <DataTable
        variant="azure"
        label="App settings"
        rows={settings}
        rowKey={(row) => row.name}
        minWidth={640}
        columns={[
          { header: "Name", cell: (row) => <span className="font-mono text-[12.5px]">{row.name}</span> },
          { header: "Value", cell: (row) => <span className="font-mono text-[12px]">{row.value}</span> },
          { header: "Source", cell: () => "App Service" },
        ]}
      />
    </>
  );
}

type TemplateStep = "template" | "details";

function CreateFunctionPanel({
  sim,
  app,
  onClose,
  onCreate,
}: {
  sim: FilePipelineState;
  app: FunctionApp;
  onClose: () => void;
  onCreate: (input: { name: string; template: FunctionTemplate; namespace: string; queue: string; auth: "identity" | "connectionString" }) => string | null;
}) {
  const [step, setStep] = useState<TemplateStep>("template");
  const [template, setTemplate] = useState<FunctionTemplate>("HttpTrigger");
  const [name, setName] = useState("");
  const [namespace, setNamespace] = useState("");
  const [auth, setAuth] = useState<"identity" | "connectionString">("identity");
  const [queue, setQueue] = useState("myqueue");
  const [error, setError] = useState<string | null>(null);
  const serviceBus = template === "ServiceBusQueueTrigger";

  return (
    <Modal
      title="Create function"
      wide
      onClose={onClose}
      footer={
        step === "template" ? (
          <>
            <Button
              variant="primary"
              onClick={() => {
                setName(`${template}1`);
                setStep("details");
              }}
            >
              Next
            </Button>
            <Button onClick={onClose}>Cancel</Button>
          </>
        ) : (
          <>
            <Button onClick={() => setStep("template")}>Previous</Button>
            <Button variant="primary" onClick={() => setError(onCreate({ name, template, namespace, queue, auth }))}>
              Create
            </Button>
            <Button onClick={onClose}>Cancel</Button>
          </>
        )
      }
    >
      {step === "template" ? (
        <RadioCards
          legend="Select a template"
          name="template"
          value={template}
          onChange={setTemplate}
          columns={1}
          options={FUNCTION_TEMPLATES.map((item) => ({ value: item.value, label: item.label, description: item.description }))}
        />
      ) : (
        <div className="space-y-4">
          <p className="text-[13px] text-[#334a68]">
            Template details: <span className="font-semibold">{templateLabel(template)}</span>
          </p>
          <Field id="fn-name" label="Function name">
            <TextInput id="fn-name" value={name} onChange={(event) => setName(event.target.value)} autoComplete="off" spellCheck={false} />
          </Field>
          {serviceBus && (
            <>
              <Field id="fn-connection" label="Service Bus connection" description="The portal saves the connection as an app setting on the function app.">
                <Select
                  id="fn-connection"
                  value={namespace}
                  onChange={setNamespace}
                  options={[{ value: "", label: "Select a namespace" }, ...sim.namespaces.map((item) => ({ value: item.name, label: `${item.name} (${namespaceHost(item.name)})` }))]}
                />
              </Field>
              <RadioCards
                legend="Authentication type"
                name="fn-auth"
                value={auth}
                onChange={setAuth}
                columns={2}
                options={[
                  { value: "identity", label: "Managed identity", badge: "Recommended", description: "No secret to store or rotate. Give the identity a role on the namespace." },
                  { value: "connectionString", label: "Connection string", description: "Stores a shared access key in the app settings. Anyone who can read settings gets the key." },
                ]}
              />
              <Field id="fn-queue" label="Queue name">
                <TextInput id="fn-queue" value={queue} onChange={(event) => setQueue(event.target.value)} autoComplete="off" spellCheck={false} />
              </Field>
            </>
          )}
          {app.plan === "Flex Consumption" && (
            <p className="text-[12.5px] text-[#536780]">Flex Consumption apps run the code from a deployment package. The simulated portal adds the code for you.</p>
          )}
          {error && <Alert kind="error">{error}</Alert>}
        </div>
      )}
    </Modal>
  );
}

function functionCode(app: FunctionApp, fn: FunctionDef): { file: string; code: string } {
  const connection = fn.template === "ServiceBusQueueTrigger" ? `${fn.namespace.replace(/-/g, "")}_SERVICEBUS` : "";
  if (app.runtime === "Python") {
    const trigger =
      fn.template === "ServiceBusQueueTrigger"
        ? [
            `@app.service_bus_queue_trigger(arg_name="msg", queue_name="${fn.queue}", connection="${connection}")`,
            `def ${fn.name}(msg: func.ServiceBusMessage):`,
            "    # Each message is the Event Grid event for one new blob.",
            "    event = json.loads(msg.get_body().decode())",
            "    account_url, container, blob_name = split_blob_url(event[\"data\"][\"url\"])",
            "    service = BlobServiceClient(account_url, credential=credential)",
            "    text = service.get_blob_client(container, blob_name).download_blob().readall().decode()",
            "    # Raises on a malformed invoice, so Service Bus delivers the message again.",
            "    summary = json.loads(text) if blob_name.endswith(\".json\") else summarize_invoice(text)",
            "    output = blob_name.rsplit(\".\", 1)[0] + \".json\"",
            `    service.get_blob_client("${PROCESSED}", output).upload_blob(json.dumps(summary), overwrite=True)`,
          ]
        : [`# ${templateLabel(fn.template)}: this template doesn't read the ${QUEUE_NAME} queue.`, `def ${fn.name}(req):`, "    return \"Hello\""];
    return {
      file: "function_app.py",
      code: [
        "import json",
        "import azure.functions as func",
        "from azure.identity import DefaultAzureCredential",
        "from azure.storage.blob import BlobServiceClient",
        "from invoice import split_blob_url, summarize_invoice",
        "",
        "app = func.FunctionApp()",
        "credential = DefaultAzureCredential()  # the function app's managed identity",
        "",
        ...trigger,
      ].join("\n"),
    };
  }
  const body =
    fn.template === "ServiceBusQueueTrigger"
      ? [
          `app.serviceBusQueue("${fn.name}", {`,
          `  connection: "${connection}",`,
          `  queueName: "${fn.queue}",`,
          "  handler: async (event, context) => {",
          "    // Each message is the Event Grid event for one new blob.",
          "    const url = new URL(event.data.url);",
          "    const [, container, ...path] = url.pathname.split(\"/\");",
          "    const blobName = path.join(\"/\");",
          "    const service = new BlobServiceClient(url.origin, credential);",
          "    const text = (await service.getContainerClient(container).getBlobClient(blobName).downloadToBuffer()).toString();",
          "    // Throws on a malformed invoice, so Service Bus delivers the message again.",
          "    const summary = blobName.endsWith(\".json\") ? JSON.parse(text) : summarizeInvoice(text);",
          "    const output = blobName.replace(/\\.[^.]+$/, \"\") + \".json\";",
          `    await service.getContainerClient("${PROCESSED}").getBlockBlobClient(output).upload(JSON.stringify(summary), JSON.stringify(summary).length);`,
          `    context.log("Wrote ${PROCESSED}/" + output);`,
          "  },",
          "});",
        ]
      : [`// ${templateLabel(fn.template)}: this template doesn't read the ${QUEUE_NAME} queue.`, `app.http("${fn.name}", { handler: async () => ({ body: "Hello" }) });`];
  return {
    file: `src/functions/${fn.name}.js`,
    code: [
      "const { app } = require(\"@azure/functions\");",
      "const { DefaultAzureCredential } = require(\"@azure/identity\");",
      "const { BlobServiceClient } = require(\"@azure/storage-blob\");",
      "const { summarizeInvoice } = require(\"../lib/invoice\");",
      "",
      "const credential = new DefaultAzureCredential(); // the function app's managed identity",
      "",
      ...body,
    ].join("\n"),
  };
}

function FunctionView({ app, fn, tab, go, helper, onDelete }: { app: FunctionApp; fn: FunctionDef; tab: FunctionTab; go: Go; helper: ReactNode; onDelete: () => void }) {
  const code = functionCode(app, fn);
  const invocations = app.invocations.filter((item) => item.functionName === fn.name);
  const successes = invocations.filter((item) => item.status === "Success").length;
  const setting = connectionSettings(fn)[0];
  return (
    <div>
      <ResourceHeader
        title={`${fn.name} | ${{ code: "Code + Test", integration: "Integration", invocations: "Invocations" }[tab]}`}
        subtitle="Function"
        icon={<ServerGlyph width={20} height={20} />}
        crumbs={[homeCrumb(go), appsCrumb(go), { label: app.name, onClick: () => go({ name: "app", app: app.name, page: "functions" }) }, { label: fn.name }]}
      />
      <CommandBar>
        <Command label="Enable" />
        <Command label="Disable" />
        <Command label="Delete" onClick={onDelete} />
        {refresh}
      </CommandBar>
      <Tabs<FunctionTab | "logs" | "metrics">
        label="Function"
        tabs={[
          { id: "code", label: "Code + Test" },
          { id: "integration", label: "Integration" },
          { id: "invocations", label: "Invocations" },
          { id: "logs", label: "Logs", disabled: true },
          { id: "metrics", label: "Metrics", disabled: true },
        ]}
        active={tab}
        onChange={(next) => next !== "logs" && next !== "metrics" && go({ name: "function", app: app.name, fn: fn.name, tab: next })}
      />
      {tab === "code" && (
        <div>
          <label htmlFor="fn-code" className="block text-[13px] font-semibold">
            {code.file}
          </label>
          <p className="mt-0.5 text-[12.5px] text-[#536780]">Read-only in this lab. Test/Run isn&apos;t part of this lab: upload files to trace the pipeline instead.</p>
          <textarea id="fn-code" readOnly rows={22} value={code.code} className={`${textareaClass} mt-1.5`} />
        </div>
      )}
      {tab === "integration" && (
        <div className="grid gap-4 lg:grid-cols-3">
          <Card title="Trigger">
            <dl className="space-y-3 border-t border-[#eef2f7] px-5 py-4">
              <KeyValue label="Type">{fn.template === "ServiceBusQueueTrigger" ? "Azure Service Bus (message)" : templateLabel(fn.template)}</KeyValue>
              {fn.template === "ServiceBusQueueTrigger" && (
                <>
                  <KeyValue label="Queue name">{fn.queue}</KeyValue>
                  <KeyValue label="Service Bus connection">{setting?.name}</KeyValue>
                  <KeyValue label="Authentication">{fn.auth === "identity" ? "Managed identity" : "Connection string"}</KeyValue>
                </>
              )}
            </dl>
          </Card>
          <Card title="Function">
            <dl className="space-y-3 border-t border-[#eef2f7] px-5 py-4">
              <KeyValue label="Name">{fn.name}</KeyValue>
              <KeyValue label="Runtime">{`${app.runtime} ${app.version}`}</KeyValue>
            </dl>
          </Card>
          <Card title="Outputs">
            <p className="border-t border-[#eef2f7] px-5 py-4 text-[13px] leading-6 text-[#334a68]">
              {fn.template === "ServiceBusQueueTrigger"
                ? `Writes one JSON summary per invoice to the ${PROCESSED} container with the Blob Storage SDK, signed in as the function app's managed identity.`
                : "None."}
            </p>
          </Card>
        </div>
      )}
      {tab === "invocations" && (
        <>
          {app.hostError && (
            <div className="mb-4">
              <Alert kind="error" title="Function host error">
                {app.hostError}
              </Alert>
            </div>
          )}
          <dl className="mb-3 grid gap-3 sm:grid-cols-2">
            <KeyValue label="Success count">{successes}</KeyValue>
            <KeyValue label="Error count">{invocations.length - successes}</KeyValue>
          </dl>
          <DataTable
            variant="azure"
            label="Invocations"
            rows={invocations}
            rowKey={(row) => row.id}
            minWidth={820}
            emptyTitle="No invocations yet"
            emptyBody="Invocations appear after the function receives a message from the queue."
            columns={[
              { header: "Date (UTC)", cell: (row) => formatDate(row.date) },
              { header: "Success", cell: (row) => <StatusIndicator tone={row.status === "Success" ? "ok" : "error"}>{row.status}</StatusIndicator> },
              { header: "Message for", cell: (row) => row.blob },
              { header: "Delivery count", cell: (row) => row.deliveryCount },
              { header: "Duration (ms)", cell: (row) => row.durationMs },
              { header: "Result", cell: (row) => <span className="block max-w-[420px] whitespace-normal">{row.message}</span> },
            ]}
          />
          {helper}
        </>
      )}
    </div>
  );
}
