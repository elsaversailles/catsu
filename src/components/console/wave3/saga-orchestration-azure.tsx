"use client";
/**
 * Lab 16 on Azure: an order saga with Durable Functions, Cosmos DB
 * idempotency records, Service Bus queues and topics, and a Logic Apps
 * exception workflow. The simulator lives in saga-orchestration-azure-sim.ts;
 * this file is the portal UI.
 */
import { useMemo, useState, type ReactNode } from "react";
import {
  ACTIVITIES,
  addContainer,
  configureErrorHandling,
  configureIdempotency,
  containerRefs,
  cosmosEndpoint,
  createCosmosAccount,
  createFunctionApp,
  createInitialSagaState,
  createLogicApp,
  createNamespace,
  createQueue,
  createSubscription,
  createTopic,
  DEFAULT_ERROR_HANDLING,
  deleteContainer,
  deleteQueue,
  deleteTopic,
  deployOrchestrator,
  DUPLICATE_WINDOW_MINUTES,
  errorHandlingFieldErrors,
  errorPathChecks,
  EVENTS_TOPIC,
  FAILURE_QUEUE,
  findCosmosAccount,
  findFunctionApp,
  findInstance,
  findLogicApp,
  findNamespace,
  findSubscription,
  findTopic,
  functionAppHost,
  functionsOf,
  GUARD_ACTIVITY,
  IDEMPOTENCY_CONTAINER,
  IDEMPOTENCY_PARTITION_KEY,
  LOGIC_APP_NAME,
  namespaceHost,
  nextOrderId,
  ORCHESTRATOR,
  peekSubscription,
  queueRefs,
  REGION,
  REGION_LABEL,
  REQUEST_QUEUE,
  RESOURCE_GROUP,
  sagaAzureResources,
  sagaAzureTasks,
  saveErrorHandling,
  saveWorkflow,
  SCENARIOS,
  startOrchestration,
  SUBSCRIPTION,
  SUBSCRIPTION_ID,
  TASK_HUB,
  validateCosmosName,
  validateFunctionAppName,
  validateHostingPlan,
  validateLogicAppName,
  validateLogicAppPlan,
  validateNamespaceName,
  type ActivityName,
  type CompensationPlan,
  type CosmosAccount,
  type ErrorHandlingInput,
  type FunctionApp,
  type HostingPlan,
  type InstanceIdSource,
  type LogicApp,
  type OrchestrationInstance,
  type QueueInput,
  type RunAfter,
  type RuntimeStack,
  type SagaState,
  type Scenario,
  type ServiceBusNamespace,
  type ServiceBusTier,
  type SimResult,
  type Topic,
  type TriggerMode,
  type LogicAppPlan,
} from "@/lib/console/wave3/saga-orchestration-azure-sim";
import type { NavGroup } from "../console-shell";
import { Modal } from "../dialogs";
import { BellIcon, GridIcon, RefreshIcon, ServerGlyph, TableGlyph } from "../icons";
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
  useConsole,
  useLabState,
} from "../kit";
import { Breadcrumbs, FormSection } from "../page-parts";
import { Alert, Button, Card, Field, KeyValue, TextInput } from "../ui";

/* ------------------------------------------------------------------------ */
/* Views                                                                     */
/* ------------------------------------------------------------------------ */

type FunctionPage = "overview" | "functions" | "durable" | "orchestrations";
type NamespacePage = "overview" | "queues" | "topics";
type CosmosPage = "overview" | "data-explorer";
type LogicPage = "overview" | "designer" | "runs";

type View =
  | { name: "home" }
  | { name: "logic-list" }
  | { name: "logic-create" }
  | { name: "logic-app"; app: string; page: LogicPage }
  | { name: "func-list" }
  | { name: "func-create" }
  | { name: "func-app"; app: string; page: FunctionPage }
  | { name: "func-instance"; app: string; instance: string }
  | { name: "sb-list" }
  | { name: "sb-create" }
  | { name: "sb-namespace"; namespace: string; page: NamespacePage }
  | { name: "sb-topic"; namespace: string; topic: string }
  | { name: "sb-subscription"; namespace: string; topic: string; subscription: string }
  | { name: "cosmos-list" }
  | { name: "cosmos-create" }
  | { name: "cosmos-account"; account: string; page: CosmosPage }
  | { name: "deployment"; deployment: string; resources: Array<{ name: string; type: string }>; open: View };

type Dialog =
  | { kind: "queue"; namespace: string }
  | { kind: "topic"; namespace: string }
  | { kind: "subscription"; namespace: string; topic: string }
  | { kind: "container"; account: string }
  | { kind: "start"; app: string }
  | { kind: "idempotency"; app: string }
  | { kind: "error-handling" }
  | null;

type Area = "home" | "logic-apps" | "function-apps" | "service-bus" | "cosmos";
type Go = (view: View) => void;
type Apply = (result: SimResult, success?: string, next?: View) => string | null;

const AREA_LABEL: Record<Area, string> = {
  home: "Home",
  "logic-apps": "Logic Apps",
  "function-apps": "Function App",
  "service-bus": "Service Bus",
  cosmos: "Azure Cosmos DB",
};

const AREA_ICON: Record<Area, ReactNode> = {
  home: <GridIcon width={14} height={14} />,
  "logic-apps": <GridIcon width={14} height={14} />,
  "function-apps": <ServerGlyph width={14} height={14} />,
  "service-bus": <BellIcon width={14} height={14} />,
  cosmos: <TableGlyph width={14} height={14} />,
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
const logicCrumb = (go: Go) => ({ label: "Logic Apps", onClick: () => go({ name: "logic-list" }) });
const funcCrumb = (go: Go) => ({ label: "Function App", onClick: () => go({ name: "func-list" }) });
const busCrumb = (go: Go) => ({ label: "Service Bus", onClick: () => go({ name: "sb-list" }) });
const cosmosCrumb = (go: Go) => ({ label: "Azure Cosmos DB", onClick: () => go({ name: "cosmos-list" }) });
const refresh = <Command label="Refresh" icon={<RefreshIcon width={14} height={14} />} />;

const SCENARIO_LABEL = Object.fromEntries(SCENARIOS.map((scenario) => [scenario.id, scenario.label])) as Record<Scenario, string>;

const COMPENSATION_OPTIONS: Array<{ value: CompensationPlan; label: string }> = [
  { value: "none", label: "None (let the exception fail the orchestration)" },
  { value: "ReleaseInventory", label: "ReleaseInventory" },
  { value: "RefundPayment", label: "RefundPayment" },
  { value: "RefundPayment,ReleaseInventory", label: "RefundPayment, then ReleaseInventory" },
  { value: "ReleaseInventory,RefundPayment", label: "ReleaseInventory, then RefundPayment" },
];

const RUN_AFTER_OPTIONS: Array<{ value: RunAfter; label: string }> = [
  { value: "Succeeded", label: "is successful" },
  { value: "Failed", label: "has failed" },
  { value: "Skipped", label: "is skipped" },
  { value: "TimedOut", label: "has timed out" },
];

function areaOf(view: View): Area {
  switch (view.name) {
    case "home":
      return "home";
    case "logic-list":
    case "logic-create":
    case "logic-app":
      return "logic-apps";
    case "func-list":
    case "func-create":
    case "func-app":
    case "func-instance":
      return "function-apps";
    case "sb-list":
    case "sb-create":
    case "sb-namespace":
    case "sb-topic":
    case "sb-subscription":
      return "service-bus";
    case "cosmos-list":
    case "cosmos-create":
    case "cosmos-account":
      return "cosmos";
    case "deployment":
      return areaOf(view.open);
  }
}

function statusTone(status: OrchestrationInstance["status"]) {
  return status === "Completed" ? "ok" : status === "Failed" ? "error" : "pending";
}

/* ------------------------------------------------------------------------ */
/* Console                                                                   */
/* ------------------------------------------------------------------------ */

export function SagaOrchestrationAzureConsole() {
  const [sim, setSim] = useLabState<SagaState>(createInitialSagaState);
  const [dialog, setDialog] = useState<Dialog>(null);
  const state = useConsole<View>({ name: "logic-list" }, {
    entries: {
      "logic-apps": { name: "logic-list" },
      "function-apps": { name: "func-list" },
      "service-bus": { name: "sb-list" },
      cosmos: { name: "cosmos-list" },
    },
    isHome: (view) => view.name === "home",
  });
  const { view, go, setFlash } = state;
  const tasks = useMemo(() => sagaAzureTasks(sim), [sim]);
  const area = areaOf(view);

  const apply: Apply = (result, success, next) => {
    if (!result.ok) return result.error;
    setSim(result.state);
    const message = success ? { kind: "success" as const, message: success } : null;
    if (next) go(next, message);
    else setFlash(message);
    return null;
  };

  function deployed(result: SimResult, resourceName: string, resourceType: string, open: View): string | null {
    if (!result.ok) return result.error;
    setSim(result.state);
    go(
      {
        name: "deployment",
        deployment: `${resourceType.split("/")[0]}-${deploymentStamp(nowIso())}`,
        resources: [{ name: resourceName, type: resourceType }],
        open,
      },
      { kind: "success", message: `${resourceName} was created successfully.` },
    );
    return null;
  }

  /** Closes the dialog when the action worked; otherwise returns the error for the dialog to show. */
  const inDialog = (result: SimResult, success: string, next?: View) => {
    const error = apply(result, success, next);
    if (!error) setDialog(null);
    return error;
  };

  /* Resource menus -------------------------------------------------------- */

  const functionApp = view.name === "func-app" || view.name === "func-instance" ? findFunctionApp(sim, view.app) : undefined;
  const namespace =
    view.name === "sb-namespace" || view.name === "sb-topic" || view.name === "sb-subscription" ? findNamespace(sim, view.namespace) : undefined;
  const cosmos = view.name === "cosmos-account" ? findCosmosAccount(sim, view.account) : undefined;
  const logicApp = view.name === "logic-app" ? findLogicApp(sim, view.app) : undefined;

  let navTitle = AREA_LABEL[area];
  let navGroups: NavGroup[];
  if (functionApp) {
    navTitle = functionApp.name;
    const open = (page: FunctionPage) => go({ name: "func-app", app: functionApp.name, page });
    const page = view.name === "func-app" ? view.page : "orchestrations";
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
      {
        label: "Functions",
        items: [
          { label: "Functions", active: page === "functions", onSelect: () => open("functions") },
          { label: "App keys" },
          { label: "Durable Functions", active: page === "durable", onSelect: () => open("durable") },
          { label: "Orchestrations", active: page === "orchestrations", onSelect: () => open("orchestrations") },
        ],
      },
      { label: "Settings", items: [{ label: "Environment variables" }, { label: "Configuration" }, { label: "Identity" }, { label: "Scale out" }] },
      { label: "Monitoring", items: [{ label: "Application Insights" }, { label: "Logs" }, { label: "Metrics" }] },
      { label: "Navigate", items: [{ label: "All function apps", onSelect: () => go({ name: "func-list" }) }] },
    ];
  } else if (namespace) {
    navTitle = namespace.name;
    const open = (page: NamespacePage) => go({ name: "sb-namespace", namespace: namespace.name, page });
    const page = view.name === "sb-namespace" ? view.page : "topics";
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
      {
        label: "Entities",
        items: [
          { label: "Queues", active: page === "queues", onSelect: () => open("queues") },
          { label: "Topics", active: page === "topics", onSelect: () => open("topics") },
        ],
      },
      { label: "Settings", items: [{ label: "Shared access policies" }, { label: "Scale" }, { label: "Geo-Recovery" }, { label: "Networking" }, { label: "Properties" }] },
      { label: "Monitoring", items: [{ label: "Insights" }, { label: "Alerts" }, { label: "Metrics" }] },
      { label: "Navigate", items: [{ label: "All Service Bus namespaces", onSelect: () => go({ name: "sb-list" }) }] },
    ];
  } else if (cosmos) {
    navTitle = cosmos.name;
    const open = (page: CosmosPage) => go({ name: "cosmos-account", account: cosmos.name, page });
    const page = view.name === "cosmos-account" ? view.page : "overview";
    navGroups = [
      {
        label: "",
        items: [
          { label: "Overview", active: page === "overview", onSelect: () => open("overview") },
          { label: "Activity log" },
          { label: "Access control (IAM)" },
          { label: "Tags" },
          { label: "Quick start" },
          { label: "Data Explorer", active: page === "data-explorer", onSelect: () => open("data-explorer") },
        ],
      },
      { label: "Settings", items: [{ label: "Replicate data globally" }, { label: "Default consistency" }, { label: "Backup & Restore" }, { label: "Networking" }, { label: "Keys" }] },
      { label: "Monitoring", items: [{ label: "Insights" }, { label: "Alerts" }, { label: "Metrics" }] },
      { label: "Navigate", items: [{ label: "All Cosmos DB accounts", onSelect: () => go({ name: "cosmos-list" }) }] },
    ];
  } else if (logicApp) {
    navTitle = logicApp.name;
    const open = (page: LogicPage) => go({ name: "logic-app", app: logicApp.name, page });
    const page = view.name === "logic-app" ? view.page : "overview";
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
      {
        label: "Development Tools",
        items: [
          { label: "Designer", active: page === "designer", onSelect: () => open("designer") },
          { label: "Code view" },
          { label: "Runs", active: page === "runs", onSelect: () => open("runs") },
          { label: "Versions" },
          { label: "API connections" },
        ],
      },
      { label: "Settings", items: [{ label: "Workflow settings" }, { label: "Authorization" }, { label: "Identity" }, { label: "Properties" }] },
      { label: "Monitoring", items: [{ label: "Alerts" }, { label: "Metrics" }, { label: "Diagnostic settings" }] },
      { label: "Navigate", items: [{ label: "Logic Apps", onSelect: () => go({ name: "logic-list" }) }] },
    ];
  } else {
    const firstApp = sim.functionApps[0];
    const firstNamespace = sim.namespaces[0];
    const firstCosmos = sim.cosmosAccounts[0];
    const items: Record<Area, NavGroup["items"]> = {
      home: [],
      "logic-apps": [
        { label: "Logic Apps", active: true, onSelect: () => go({ name: "logic-list" }) },
        { label: "Integration accounts" },
        { label: "API connections" },
      ],
      "function-apps": [
        { label: "Function App", active: true, onSelect: () => go({ name: "func-list" }) },
        { label: "Durable Functions", onSelect: firstApp ? () => go({ name: "func-app", app: firstApp.name, page: "durable" }) : undefined },
        { label: "Orchestrations", onSelect: firstApp ? () => go({ name: "func-app", app: firstApp.name, page: "orchestrations" }) : undefined },
      ],
      "service-bus": [
        { label: "Service Bus", active: true, onSelect: () => go({ name: "sb-list" }) },
        { label: "Queues", onSelect: firstNamespace ? () => go({ name: "sb-namespace", namespace: firstNamespace.name, page: "queues" }) : undefined },
        { label: "Topics", onSelect: firstNamespace ? () => go({ name: "sb-namespace", namespace: firstNamespace.name, page: "topics" }) : undefined },
      ],
      cosmos: [
        { label: "Azure Cosmos DB", active: true, onSelect: () => go({ name: "cosmos-list" }) },
        { label: "Data Explorer", onSelect: firstCosmos ? () => go({ name: "cosmos-account", account: firstCosmos.name, page: "data-explorer" }) : undefined },
      ],
    };
    navGroups = [{ label: "", items: items[area] }];
  }

  /* Pages ------------------------------------------------------------------ */

  let content: ReactNode;
  switch (view.name) {
    case "home":
      content = <HomeView go={go} />;
      break;
    case "logic-list":
      content = <LogicListView sim={sim} go={go} onConfigure={() => setDialog({ kind: "error-handling" })} />;
      break;
    case "logic-create":
      content = (
        <CreateLogicAppView
          sim={sim}
          go={go}
          onCreate={(input) =>
            deployed(createLogicApp(sim, input, nowIso()), input.name.trim(), "Microsoft.Logic/workflows", { name: "logic-app", app: input.name.trim(), page: "overview" })
          }
        />
      );
      break;
    case "logic-app":
      content = logicApp ? (
        <LogicAppView
          key={logicApp.name}
          app={logicApp}
          page={view.page}
          sim={sim}
          go={go}
          onConfigure={() => setDialog({ kind: "error-handling" })}
          onSave={(input) => apply(saveWorkflow(sim, logicApp.name, input, nowIso()), `Saved the ${logicApp.name} workflow.`)}
        />
      ) : (
        <NotFound go={go} />
      );
      break;
    case "func-list":
      content = <FunctionListView sim={sim} go={go} />;
      break;
    case "func-create":
      content = (
        <CreateFunctionAppView
          sim={sim}
          go={go}
          onCreate={(input) =>
            deployed(createFunctionApp(sim, input, nowIso()), input.name.trim(), "Microsoft.Web/sites", { name: "func-app", app: input.name.trim(), page: "overview" })
          }
        />
      );
      break;
    case "func-app":
      content = functionApp ? (
        <FunctionAppView
          key={functionApp.name}
          app={functionApp}
          page={view.page}
          sim={sim}
          go={go}
          apply={apply}
          onStart={() => setDialog({ kind: "start", app: functionApp.name })}
          onIdempotency={() => setDialog({ kind: "idempotency", app: functionApp.name })}
        />
      ) : (
        <NotFound go={go} />
      );
      break;
    case "func-instance": {
      const instance = findInstance(functionApp, view.instance);
      content = functionApp && instance ? <InstanceView app={functionApp} instance={instance} sim={sim} go={go} /> : <NotFound go={go} />;
      break;
    }
    case "sb-list":
      content = <NamespaceListView sim={sim} go={go} />;
      break;
    case "sb-create":
      content = (
        <CreateNamespaceView
          sim={sim}
          go={go}
          onCreate={(input) =>
            deployed(createNamespace(sim, input, nowIso()), input.name.trim(), "Microsoft.ServiceBus/namespaces", {
              name: "sb-namespace",
              namespace: input.name.trim(),
              page: "overview",
            })
          }
        />
      );
      break;
    case "sb-namespace":
      content = namespace ? (
        <NamespaceView
          namespace={namespace}
          page={view.page}
          sim={sim}
          go={go}
          apply={apply}
          onNewQueue={() => setDialog({ kind: "queue", namespace: namespace.name })}
          onNewTopic={() => setDialog({ kind: "topic", namespace: namespace.name })}
        />
      ) : (
        <NotFound go={go} />
      );
      break;
    case "sb-topic": {
      const topic = findTopic(namespace, view.topic);
      content =
        namespace && topic ? (
          <TopicView namespace={namespace} topic={topic} go={go} onNewSubscription={() => setDialog({ kind: "subscription", namespace: namespace.name, topic: topic.name })} />
        ) : (
          <NotFound go={go} />
        );
      break;
    }
    case "sb-subscription": {
      const topic = findTopic(namespace, view.topic);
      const subscription = findSubscription(topic, view.subscription);
      content =
        namespace && topic && subscription ? (
          <SubscriptionView
            namespace={namespace}
            topic={topic}
            subscriptionName={subscription.name}
            go={go}
            onPeek={() =>
              apply(
                peekSubscription(sim, namespace.name, topic.name, subscription.name),
                `Peeked ${subscription.messages.length} message${subscription.messages.length === 1 ? "" : "s"} from ${subscription.name}. Peek doesn't lock or remove messages.`,
              )
            }
          />
        ) : (
          <NotFound go={go} />
        );
      break;
    }
    case "cosmos-list":
      content = <CosmosListView sim={sim} go={go} />;
      break;
    case "cosmos-create":
      content = (
        <CreateCosmosView
          sim={sim}
          go={go}
          onCreate={(input) =>
            deployed(createCosmosAccount(sim, input, nowIso()), input.name.trim(), "Microsoft.DocumentDB/databaseAccounts", {
              name: "cosmos-account",
              account: input.name.trim(),
              page: "overview",
            })
          }
        />
      );
      break;
    case "cosmos-account":
      content = cosmos ? (
        <CosmosAccountView
          account={cosmos}
          page={view.page}
          sim={sim}
          go={go}
          apply={apply}
          onNewContainer={() => setDialog({ kind: "container", account: cosmos.name })}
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

  const close = () => setDialog(null);

  return (
    <LabConsoleFrame
      labId="saga-orchestration"
      provider="azure"
      tasks={tasks}
      console={state}
      productLabel={AREA_LABEL[area]}
      productIcon={AREA_ICON[area]}
      navTitle={navTitle}
      regionLabel={REGION_LABEL}
      navGroups={navGroups}
      resources={() => sagaAzureResources(sim)}
    >
      {content}
      {dialog?.kind === "queue" && (
        <QueueDialog
          namespace={findNamespace(sim, dialog.namespace)}
          onClose={close}
          onCreate={(input) => inDialog(createQueue(sim, dialog.namespace, input, nowIso()), `Queue '${input.name.trim()}' was created.`)}
        />
      )}
      {dialog?.kind === "topic" && (
        <TopicDialog
          namespace={findNamespace(sim, dialog.namespace)}
          onClose={close}
          onCreate={(input) => inDialog(createTopic(sim, dialog.namespace, input, nowIso()), `Topic '${input.name.trim()}' was created.`)}
        />
      )}
      {dialog?.kind === "subscription" && (
        <SubscriptionDialog
          topic={dialog.topic}
          onClose={close}
          onCreate={(input) =>
            inDialog(createSubscription(sim, dialog.namespace, dialog.topic, input, nowIso()), `Subscription '${input.name.trim()}' was created on ${dialog.topic}.`)
          }
        />
      )}
      {dialog?.kind === "container" && (
        <ContainerDialog
          onClose={close}
          onCreate={(input) => inDialog(addContainer(sim, dialog.account, input, nowIso()), `Container '${input.id.trim()}' was created in ${input.database.trim()}.`)}
        />
      )}
      {dialog?.kind === "start" && (
        <StartOrchestrationDialog
          defaultOrderId={nextOrderId(sim)}
          onClose={close}
          onStart={(input) => {
            const result = startOrchestration(sim, dialog.app, input, nowIso());
            const run = result.ok ? result.state.runs[0] : undefined;
            return inDialog(
              result,
              run
                ? `Started ${SCENARIO_LABEL[run.scenario]} for ${run.orderId}. ${run.matched ? "Result matches the expected outcome" : "Result doesn't match yet"}: ${run.verdict}`
                : "Started.",
            );
          }}
        />
      )}
      {dialog?.kind === "idempotency" && (
        <IdempotencyDialog
          sim={sim}
          app={findFunctionApp(sim, dialog.app)}
          onClose={close}
          onSave={(input) =>
            inDialog(
              configureIdempotency(sim, dialog.app, input, nowIso()),
              `Idempotency is on: the orderId is the instance ID and ${GUARD_ACTIVITY} guards the activities (simulated redeploy).`,
            )
          }
        />
      )}
      {dialog?.kind === "error-handling" && (
        <ErrorHandlingDialog
          sim={sim}
          onClose={close}
          onValidate={() => inDialog(configureErrorHandling(sim), "Error path validated: retries, the shipping timer, compensation, the failure queue and the exception workflow all line up.")}
        />
      )}
    </LabConsoleFrame>
  );
}

/* ------------------------------------------------------------------------ */
/* Shared pieces                                                             */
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
      <Select id={id} value={REGION} onChange={() => undefined} options={[{ value: REGION, label: `(US) ${REGION_LABEL}` }]} />
    </Field>
  );
}

function ReviewSection({ title, items }: { title: string; items: Array<[string, ReactNode]> }) {
  return (
    <Card title={title} className="mb-4">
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

function NotFound({ go }: { go: Go }) {
  return (
    <Card>
      <div className="px-5 py-8 text-center">
        <p className="font-semibold">That resource is no longer available.</p>
        <Button className="mt-3" onClick={() => go({ name: "home" })}>
          Go home
        </Button>
      </div>
    </Card>
  );
}

function HomeView({ go }: { go: Go }) {
  const services: Array<{ title: string; description: string; view: View }> = [
    { title: "Logic Apps", description: "Handle failed orders with an exception workflow.", view: { name: "logic-list" } },
    { title: "Function App", description: "Run the Durable Functions order orchestrator.", view: { name: "func-list" } },
    { title: "Service Bus", description: "Queue order requests and failures, and publish order events.", view: { name: "sb-list" } },
    { title: "Azure Cosmos DB", description: "Keep one idempotency record per order.", view: { name: "cosmos-list" } },
  ];
  return (
    <div>
      <PageHeading title="Azure services" description="Open the services used by this order saga lab." />
      <div className="grid gap-3 sm:grid-cols-2">
        {services.map((service) => (
          <button
            key={service.title}
            type="button"
            onClick={() => go(service.view)}
            className="rounded-xl border border-[#d7e2f2] bg-white p-4 text-left hover:border-[#2453d4]"
          >
            <span className="font-semibold text-[#142d4e]">{service.title}</span>
            <span className="mt-1 block text-[13px] leading-5 text-[#536780]">{service.description}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

function CodeBlock({ label, children }: { label: string; children: string }) {
  return (
    <pre aria-label={label} className="overflow-x-auto rounded-lg border border-[#d7e2f2] bg-[#0f1b2d] px-4 py-3 font-mono text-[12px] leading-5 text-[#e6edf7]">
      {children}
    </pre>
  );
}

/** A small hook for the Basics + Review create blades. */
function useCreateTabs() {
  const [tab, setTab] = useState<"basics" | "review">("basics");
  const [visited, setVisited] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  return {
    tab,
    visited,
    submitError,
    setSubmitError,
    onTab: (next: string) => {
      if (next === "review") setVisited(true);
      setTab(next as "basics" | "review");
    },
  };
}

/* ------------------------------------------------------------------------ */
/* Logic Apps                                                                */
/* ------------------------------------------------------------------------ */

function LogicListView({ sim, go, onConfigure }: { sim: SagaState; go: Go; onConfigure: () => void }) {
  return (
    <div>
      <Breadcrumbs items={[homeCrumb(go), { label: "Logic Apps" }]} />
      <PageHeading
        title="Logic Apps"
        description="Automate workflows that connect apps and services. This lab's exception workflow processes failed orders from Service Bus."
        actions={
          <Button variant="primary" onClick={() => go({ name: "logic-create" })}>
            + Create
          </Button>
        }
      />
      <CommandBar>
        <Command label="+ Add" onClick={() => go({ name: "logic-create" })} />
        <Command label="Configure error handling" onClick={onConfigure} />
        {refresh}
        <Command label="Enable" />
        <Command label="Disable" />
        <Command label="Delete" />
      </CommandBar>
      <DataTable
        variant="azure"
        label="Logic apps"
        rows={sim.logicApps}
        rowKey={(row) => row.name}
        filterPlaceholder="Filter for any field..."
        emptyTitle="No logic apps to display"
        emptyBody={`Create a Consumption logic app named ${LOGIC_APP_NAME} to handle orders that fail after compensation.`}
        emptyAction={
          <Button variant="primary" onClick={() => go({ name: "logic-create" })}>
            Create logic app
          </Button>
        }
        columns={[
          { header: "Name", text: (row) => row.name, cell: (row) => <RowLink onClick={() => go({ name: "logic-app", app: row.name, page: "overview" })}>{row.name}</RowLink> },
          { header: "Plan", cell: (row) => row.plan },
          { header: "Status", cell: (row) => <StatusIndicator tone={row.state === "Enabled" ? "ok" : "stopped"}>{row.state}</StatusIndicator> },
          { header: "Runs", cell: (row) => row.runs.length },
          { header: "Resource group", cell: () => RESOURCE_GROUP },
          { header: "Location", cell: () => REGION_LABEL },
        ]}
      />
    </div>
  );
}

function CreateLogicAppView({ sim, go, onCreate }: { sim: SagaState; go: Go; onCreate: (input: { name: string; plan: LogicAppPlan }) => string | null }) {
  const tabs = useCreateTabs();
  const [name, setName] = useState("");
  const [plan, setPlan] = useState<LogicAppPlan>("Standard");
  const nameError = validateLogicAppName(sim, name);
  const planError = validateLogicAppPlan(plan);
  const valid = !nameError && !planError;
  return (
    <AzureCreateWizard
      title="Create Logic App"
      breadcrumbs={[homeCrumb(go), logicCrumb(go), { label: "Create Logic App" }]}
      tabs={[
        { id: "basics", label: "Basics", enabled: true },
        { id: "storage", label: "Storage", enabled: false },
        { id: "monitoring", label: "Monitoring", enabled: false },
        { id: "tags", label: "Tags", enabled: false },
        { id: "review", label: "Review + create", enabled: true },
      ]}
      tab={tabs.tab}
      onTab={tabs.onTab}
      valid={valid}
      onCreate={() => tabs.setSubmitError(onCreate({ name, plan }))}
      onCancel={() => go({ name: "logic-list" })}
    >
      {tabs.tab === "basics" && (
        <>
          <ProjectDetails />
          <FormSection title="Instance details">
            <Field id="logic-app-name" label="Logic App name" description={`Name it ${LOGIC_APP_NAME}.`} error={name.trim() || tabs.visited ? nameError : null}>
              <TextInput id="logic-app-name" value={name} onChange={(event) => setName(event.target.value)} autoComplete="off" aria-invalid={Boolean(name.trim() && nameError) || undefined} />
            </Field>
            <RegionField id="logic-app-region" />
          </FormSection>
          <FormSection title="Plan">
            <RadioCards
              legend="Plan type"
              name="logic-plan"
              value={plan}
              onChange={setPlan}
              columns={2}
              options={[
                { value: "Standard", label: "Standard", description: "Single tenant. Workflow Service Plan billed per hour, many workflows per app." },
                { value: "Consumption", label: "Consumption", description: "Multi-tenant. Billed per action run, one workflow per logic app." },
              ]}
            />
            {planError && <Alert kind="warning">{planError}</Alert>}
          </FormSection>
        </>
      )}
      {tabs.tab === "review" && (
        <>
          {nameError && <Alert kind="error">Basics &gt; Logic App name: {nameError}</Alert>}
          {planError && <Alert kind="error">Basics &gt; Plan type: {planError}</Alert>}
          {tabs.submitError && <Alert kind="error">{tabs.submitError}</Alert>}
          <ReviewSection
            title="Basics"
            items={[
              ["Subscription", SUBSCRIPTION],
              ["Resource group", RESOURCE_GROUP],
              ["Logic App name", name.trim() || "Not set"],
              ["Region", REGION_LABEL],
              ["Plan type", plan],
            ]}
          />
        </>
      )}
    </AzureCreateWizard>
  );
}

function LogicAppView({
  app,
  page,
  sim,
  go,
  onConfigure,
  onSave,
}: {
  app: LogicApp;
  page: LogicPage;
  sim: SagaState;
  go: Go;
  onConfigure: () => void;
  onSave: (input: { triggerQueue: string; triggerMode: TriggerMode; compensationScope: boolean; runAfter: RunAfter[] }) => string | null;
}) {
  const pageLabel = { overview: "", designer: "Logic app designer", runs: "Runs history" }[page];
  return (
    <div>
      <ResourceHeader
        title={pageLabel ? `${app.name} | ${pageLabel}` : app.name}
        subtitle={`Logic app (${app.plan})`}
        icon={<GridIcon width={20} height={20} />}
        crumbs={[homeCrumb(go), logicCrumb(go), { label: app.name }]}
      />
      {page === "overview" && (
        <>
          <CommandBar>
            <Command label="Edit" onClick={() => go({ name: "logic-app", app: app.name, page: "designer" })} />
            <Command label="Configure error handling" onClick={onConfigure} />
            {refresh}
            <Command label="Disable" />
            <Command label="Delete" />
          </CommandBar>
          <DetailsCard
            title="Essentials"
            items={[
              { label: "Resource group", value: RESOURCE_GROUP },
              { label: "Location", value: REGION_LABEL },
              { label: "Subscription", value: SUBSCRIPTION },
              { label: "Subscription ID", value: SUBSCRIPTION_ID },
              { label: "Plan", value: app.plan },
              { label: "Status", value: <StatusIndicator tone={app.state === "Enabled" ? "ok" : "stopped"}>{app.state}</StatusIndicator> },
              { label: "Trigger", value: app.workflow.triggerQueue ? `Service Bus queue ${app.workflow.triggerQueue.split("/")[1]} (${app.workflow.triggerMode})` : "No trigger yet" },
              { label: "Runs", value: app.runs.length },
            ]}
          />
          <div className="mt-4">
            <Alert kind="info" title="How this workflow fits the saga">
              The orchestrator compensates its own steps. When an order needs a person to follow up, it sends a message to {FAILURE_QUEUE}. This workflow
              picks it up with peek-lock, notifies the customer, and only completes the message when every action succeeded.
            </Alert>
          </div>
        </>
      )}
      {page === "designer" && <DesignerPage app={app} sim={sim} onSave={onSave} />}
      {page === "runs" && (
        <>
          <CommandBar>
            {refresh}
            <Command label="Cancel run" />
          </CommandBar>
          <DataTable
            variant="azure"
            label="Runs history"
            rows={app.runs}
            rowKey={(row) => row.id}
            emptyTitle="No runs yet"
            emptyBody={`Runs appear when a message arrives in the trigger queue. Start a Shipping timeout orchestration to send one to ${FAILURE_QUEUE}.`}
            minWidth={760}
            columns={[
              { header: "Identifier", cell: (row) => <span className="font-mono text-[12.5px]">{row.id}</span> },
              { header: "Status", cell: (row) => <StatusIndicator tone={row.status === "Succeeded" ? "ok" : "error"}>{row.status}</StatusIndicator> },
              { header: "Order", cell: (row) => row.orderId },
              { header: "Start time", cell: (row) => formatDate(row.startedAt) },
              { header: "Actions", cell: (row) => <span className="whitespace-normal">{row.actions.join("; ")}</span>, className: "min-w-[320px]" },
            ]}
          />
        </>
      )}
    </div>
  );
}

function DesignerPage({
  app,
  sim,
  onSave,
}: {
  app: LogicApp;
  sim: SagaState;
  onSave: (input: { triggerQueue: string; triggerMode: TriggerMode; compensationScope: boolean; runAfter: RunAfter[] }) => string | null;
}) {
  const [triggerQueue, setTriggerQueue] = useState(app.workflow.triggerQueue);
  const [triggerMode, setTriggerMode] = useState<TriggerMode>(app.workflow.triggerMode);
  const [compensationScope, setCompensationScope] = useState(app.workflow.compensationScope);
  const [runAfter, setRunAfter] = useState<RunAfter[]>(app.workflow.runAfter.length ? app.workflow.runAfter : ["Succeeded"]);
  const [error, setError] = useState<string | null>(null);
  const queues = queueRefs(sim);
  const save = () => setError(onSave({ triggerQueue, triggerMode, compensationScope, runAfter }));
  return (
    <>
      <CommandBar>
        <Command label="Save" onClick={save} />
        <Command label="Discard" />
        <Command label="Run" />
        <Command label="Parameters" />
        <Command label="Code view" />
      </CommandBar>
      {error && (
        <div className="mb-4">
          <Alert kind="error">{error}</Alert>
        </div>
      )}
      <div className="mx-auto max-w-2xl space-y-3">
        <Card title="Trigger: When a message is received in a queue">
          <div className="space-y-4 border-t border-[#eef2f7] px-5 py-4">
            <Field id="trigger-queue" label="Queue name" description="Service Bus connection: the namespace that holds the failure queue.">
              <Select
                id="trigger-queue"
                value={triggerQueue}
                onChange={setTriggerQueue}
                options={[{ value: "", label: queues.length ? "Choose a queue" : "No queues yet: create one in Service Bus" }, ...queues.map((ref) => ({ value: ref, label: ref.replace("/", " / ") }))]}
              />
            </Field>
            <Field id="trigger-mode" label="Message completion" description="Peek-lock keeps the message locked until the run finishes. Auto-complete deletes it as soon as it is read.">
              <Select
                id="trigger-mode"
                value={triggerMode}
                onChange={(value) => setTriggerMode(value as TriggerMode)}
                options={[
                  { value: "peek-lock", label: "Peek-lock (complete at the end of the run)" },
                  { value: "auto-complete", label: "Auto-complete" },
                ]}
              />
            </Field>
          </div>
        </Card>
        <p className="text-center text-[18px] text-[#8b98aa]" aria-hidden>
          ↓
        </p>
        <Card title="Scope: Process failure">
          <ul className="list-disc space-y-1 border-t border-[#eef2f7] px-9 py-3 text-[13px] text-[#334a68]">
            <li>Parse JSON: failure message body</li>
            <li>Send an email (simulated): notify the customer</li>
            <li>Create a support case (simulated)</li>
          </ul>
        </Card>
        <p className="text-center text-[18px] text-[#8b98aa]" aria-hidden>
          ↓
        </p>
        <Card title="Scope: Compensate">
          <div className="space-y-3 border-t border-[#eef2f7] px-5 py-4">
            <Checkbox
              label="Add the Compensate scope"
              description="Dead-letters the message with a reason and alerts operations when the Process failure scope doesn't succeed."
              checked={compensationScope}
              onChange={setCompensationScope}
            />
            {compensationScope && (
              <fieldset>
                <legend className="text-[13px] font-semibold text-[#142d4e]">Run after: Process failure</legend>
                <div className="mt-2 grid gap-2 sm:grid-cols-2">
                  {RUN_AFTER_OPTIONS.map((option) => (
                    <Checkbox
                      key={option.value}
                      label={option.label}
                      checked={runAfter.includes(option.value)}
                      onChange={(checked) => setRunAfter((current) => (checked ? [...current, option.value] : current.filter((item) => item !== option.value)))}
                    />
                  ))}
                </div>
              </fieldset>
            )}
          </div>
        </Card>
        <p className="text-center text-[18px] text-[#8b98aa]" aria-hidden>
          ↓
        </p>
        <Card title="Complete the message in a queue">
          <p className="border-t border-[#eef2f7] px-5 py-3 text-[13px] text-[#334a68]">Runs after Process failure is successful, so the message is only removed once it was handled.</p>
        </Card>
        {app.workflow.savedAt && <p className="text-[12.5px] text-[#536780]">Last saved {formatDate(app.workflow.savedAt)}.</p>}
      </div>
    </>
  );
}

function ErrorHandlingDialog({ sim, onClose, onValidate }: { sim: SagaState; onClose: () => void; onValidate: () => string | null }) {
  const [error, setError] = useState<string | null>(null);
  const checks = errorPathChecks(sim);
  return (
    <Modal
      title="Configure error handling"
      onClose={onClose}
      wide
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" onClick={() => setError(onValidate())}>
            Validate error path
          </Button>
        </>
      }
    >
      <p className="mb-3 text-[13px] leading-5 text-[#334a68]">
        The saga&apos;s error path spans three services. Durable Functions retries and compensates, Service Bus holds failures, and {LOGIC_APP_NAME} handles them.
        Validation checks that the pieces line up.
      </p>
      {error && (
        <div className="mb-3">
          <Alert kind="error">{error}</Alert>
        </div>
      )}
      <ul aria-label="Error path checks" className="space-y-2">
        {checks.map((check) => (
          <li key={check.label} className="flex items-start justify-between gap-3 rounded-lg border border-[#d7e2f2] px-3 py-2 text-[13px]">
            <span>{check.label}</span>
            <StatusIndicator tone={check.ok ? "ok" : "error"}>{check.ok ? "Ready" : "Missing"}</StatusIndicator>
          </li>
        ))}
      </ul>
      {sim.errorPathValidated && <p className="mt-3 text-[12.5px] text-[#007048]">Last validation passed.</p>}
    </Modal>
  );
}

/* ------------------------------------------------------------------------ */
/* Function App                                                              */
/* ------------------------------------------------------------------------ */

function FunctionListView({ sim, go }: { sim: SagaState; go: Go }) {
  return (
    <div>
      <Breadcrumbs items={[homeCrumb(go), { label: "Function App" }]} />
      <PageHeading
        title="Function App"
        description="Run event-driven code without managing servers. Durable Functions adds stateful orchestrations on top."
        actions={
          <Button variant="primary" onClick={() => go({ name: "func-create" })}>
            + Create
          </Button>
        }
      />
      <CommandBar>
        <Command label="+ Create" onClick={() => go({ name: "func-create" })} />
        {refresh}
        <Command label="Start" />
        <Command label="Stop" />
        <Command label="Delete" />
      </CommandBar>
      <DataTable
        variant="azure"
        label="Function apps"
        rows={sim.functionApps}
        rowKey={(row) => row.name}
        filterPlaceholder="Filter for any field..."
        emptyTitle="No function apps to display"
        emptyBody="Create a function app on Flex Consumption or Consumption to host the order orchestrator."
        emptyAction={
          <Button variant="primary" onClick={() => go({ name: "func-create" })}>
            Create Function App
          </Button>
        }
        columns={[
          { header: "Name", text: (row) => row.name, cell: (row) => <RowLink onClick={() => go({ name: "func-app", app: row.name, page: "overview" })}>{row.name}</RowLink> },
          { header: "Status", cell: () => <StatusIndicator tone="ok">Running</StatusIndicator> },
          { header: "Plan", cell: (row) => row.plan },
          { header: "Runtime stack", cell: (row) => row.runtime },
          { header: "Location", cell: () => REGION_LABEL },
        ]}
      />
    </div>
  );
}

function CreateFunctionAppView({
  sim,
  go,
  onCreate,
}: {
  sim: SagaState;
  go: Go;
  onCreate: (input: { name: string; plan: HostingPlan; runtime: RuntimeStack }) => string | null;
}) {
  const tabs = useCreateTabs();
  const [name, setName] = useState("");
  const [plan, setPlan] = useState<HostingPlan>("Functions Premium");
  const [runtime, setRuntime] = useState<RuntimeStack>(".NET 8 (isolated)");
  const nameError = validateFunctionAppName(sim, name);
  const planError = validateHostingPlan(plan);
  const valid = !nameError && !planError;
  return (
    <AzureCreateWizard
      title="Create Function App"
      breadcrumbs={[homeCrumb(go), funcCrumb(go), { label: "Create Function App" }]}
      tabs={[
        { id: "basics", label: "Basics", enabled: true },
        { id: "storage", label: "Storage", enabled: false },
        { id: "networking", label: "Networking", enabled: false },
        { id: "monitoring", label: "Monitoring", enabled: false },
        { id: "deployment", label: "Deployment", enabled: false },
        { id: "tags", label: "Tags", enabled: false },
        { id: "review", label: "Review + create", enabled: true },
      ]}
      tab={tabs.tab}
      onTab={tabs.onTab}
      valid={valid}
      onCreate={() => tabs.setSubmitError(onCreate({ name, plan, runtime }))}
      onCancel={() => go({ name: "func-list" })}
    >
      {tabs.tab === "basics" && (
        <>
          <FormSection title="Hosting">
            <RadioCards
              legend="Hosting option"
              name="hosting-plan"
              value={plan}
              onChange={setPlan}
              columns={2}
              options={[
                { value: "Flex Consumption", label: "Flex Consumption", badge: "Recommended", description: "Pay per execution, scale to zero, fast scale-out." },
                { value: "Consumption", label: "Consumption", description: "Classic serverless plan, pay per execution." },
                { value: "Functions Premium", label: "Functions Premium", description: "Always-ready instances, billed per hour." },
                { value: "App Service", label: "App Service", description: "Run on a dedicated App Service plan." },
              ]}
            />
            {planError && <Alert kind="warning">{planError}</Alert>}
          </FormSection>
          <ProjectDetails />
          <FormSection title="Instance details">
            <Field
              id="function-app-name"
              label="Function App name"
              description="The name becomes <name>.azurewebsites.net, so it must be unique across Azure."
              error={name.trim() || tabs.visited ? nameError : null}
            >
              <TextInput
                id="function-app-name"
                value={name}
                onChange={(event) => {
                  setName(event.target.value);
                  tabs.setSubmitError(null);
                }}
                autoComplete="off"
                aria-invalid={Boolean(name.trim() && nameError) || undefined}
              />
            </Field>
            <Field id="runtime-stack" label="Runtime stack">
              <Select
                id="runtime-stack"
                value={runtime}
                onChange={(value) => setRuntime(value as RuntimeStack)}
                options={[
                  { value: ".NET 8 (isolated)", label: ".NET 8 (isolated worker)" },
                  { value: "Node.js 20", label: "Node.js 20 LTS" },
                  { value: "Python 3.11", label: "Python 3.11" },
                ]}
              />
            </Field>
            <RegionField id="function-region" />
          </FormSection>
        </>
      )}
      {tabs.tab === "review" && (
        <>
          {nameError && <Alert kind="error">Basics &gt; Function App name: {nameError}</Alert>}
          {planError && <Alert kind="error">Basics &gt; Hosting option: {planError}</Alert>}
          {tabs.submitError && <Alert kind="error">{tabs.submitError}</Alert>}
          <ReviewSection
            title="Basics"
            items={[
              ["Subscription", SUBSCRIPTION],
              ["Resource group", RESOURCE_GROUP],
              ["Name", name.trim() ? functionAppHost(name.trim()) : "Not set"],
              ["Hosting option", plan],
              ["Runtime stack", runtime],
              ["Region", REGION_LABEL],
            ]}
          />
        </>
      )}
    </AzureCreateWizard>
  );
}

function FunctionAppView({
  app,
  page,
  sim,
  go,
  apply,
  onStart,
  onIdempotency,
}: {
  app: FunctionApp;
  page: FunctionPage;
  sim: SagaState;
  go: Go;
  apply: Apply;
  onStart: () => void;
  onIdempotency: () => void;
}) {
  const pageLabel = { overview: "", functions: "Functions", durable: "Durable Functions", orchestrations: "Orchestrations" }[page];
  return (
    <div>
      <ResourceHeader
        title={pageLabel ? `${app.name} | ${pageLabel}` : app.name}
        subtitle="Function App"
        icon={<ServerGlyph width={20} height={20} />}
        crumbs={[homeCrumb(go), funcCrumb(go), { label: app.name }]}
      />
      {page === "overview" && (
        <>
          <CommandBar>
            <Command label="Browse" />
            {refresh}
            <Command label="Stop" />
            <Command label="Restart" />
            <Command label="Delete" />
          </CommandBar>
          <DetailsCard
            title="Essentials"
            items={[
              { label: "Resource group", value: RESOURCE_GROUP },
              { label: "Location", value: REGION_LABEL },
              { label: "Subscription", value: SUBSCRIPTION },
              { label: "Default domain", value: functionAppHost(app.name) },
              { label: "Plan", value: app.plan },
              { label: "Runtime stack", value: app.runtime },
              { label: "Storage account", value: app.storageAccount },
              { label: "Orchestrator", value: app.durable ? `Deployed to ${app.durable.taskHub}` : "Not deployed" },
            ]}
          />
          <div className="mt-4">
            <Alert kind="info" title="Next step">
              Open Durable Functions to set the task hub and the orchestrator&apos;s activities, then deploy.
              <div className="mt-2">
                <Button onClick={() => go({ name: "func-app", app: app.name, page: "durable" })}>Open Durable Functions</Button>
              </div>
            </Alert>
          </div>
        </>
      )}
      {page === "functions" && (
        <>
          <CommandBar>
            <Command label="+ Create" />
            {refresh}
            <Command label="Delete" />
          </CommandBar>
          <DataTable
            variant="azure"
            label="Functions"
            rows={functionsOf(app)}
            rowKey={(row) => row.name}
            emptyTitle="No functions yet"
            emptyBody="Deploy the orchestrator from Durable Functions to add the starter, orchestrator and activity functions."
            columns={[
              { header: "Name", cell: (row) => row.name },
              { header: "Trigger", cell: (row) => row.trigger },
              { header: "Status", cell: () => <StatusIndicator tone="ok">Enabled</StatusIndicator> },
            ]}
          />
        </>
      )}
      {page === "durable" && <DurablePage key={app.durable?.deployedAt ?? "new"} app={app} sim={sim} apply={apply} onIdempotency={onIdempotency} />}
      {page === "orchestrations" && <OrchestrationsPage app={app} sim={sim} go={go} onStart={onStart} />}
    </div>
  );
}

function orchestratorCode(app: FunctionApp, steps: Array<ActivityName | "">): string {
  const handling = app.errorHandling;
  const idempotent = app.idempotency;
  const call = (name: string) =>
    handling ? `await context.CallActivityAsync("${name}", order, retry);` : `await context.CallActivityAsync("${name}", order);`;
  const lines = [
    `[Function("${ORCHESTRATOR}")]`,
    "public static async Task<string> Run([OrchestrationTrigger] TaskOrchestrationContext context)",
    "{",
    "    var order = context.GetInput<Order>();",
  ];
  if (handling) {
    lines.push(
      `    var retry = TaskOptions.FromRetryPolicy(new RetryPolicy(${handling.maxAttempts}, TimeSpan.FromSeconds(${handling.firstRetrySeconds}), ${handling.backoffCoefficient}));`,
    );
  }
  if (idempotent?.guardActivity) lines.push(`    if (!await context.CallActivityAsync<bool>("${GUARD_ACTIVITY}", order.OrderId)) return "Duplicate";`);
  for (const step of steps) lines.push(`    ${step ? call(step) : "// Choose an activity"}`);
  lines.push('    return "OrderCompleted";', "}");
  return lines.join("\n");
}

function DurablePage({ app, sim, apply, onIdempotency }: { app: FunctionApp; sim: SagaState; apply: Apply; onIdempotency: () => void }) {
  const [taskHub, setTaskHub] = useState(app.durable?.taskHub ?? app.name.replace(/[^a-zA-Z0-9]/g, ""));
  const [steps, setSteps] = useState<Array<ActivityName | "">>(app.durable?.steps ?? ["", "", ""]);
  const [deployError, setDeployError] = useState<string | null>(null);
  const deploy = () =>
    setDeployError(
      apply(
        deployOrchestrator(sim, app.name, { taskHub, steps }, nowIso()),
        `Deployed ${ORCHESTRATOR} and its activities to task hub ${taskHub.trim()} (simulated).`,
      ),
    );
  return (
    <>
      <CommandBar>
        <Command label="Deploy (simulated)" onClick={deploy} />
        <Command label="Configure idempotency" onClick={onIdempotency} />
        {refresh}
      </CommandBar>
      <div className="space-y-4">
        <Card title="Orchestrator" description="host.json extension settings and the orchestrator's forward path.">
          <div className="space-y-4 border-t border-[#eef2f7] px-5 py-4">
            {deployError && <Alert kind="error">{deployError}</Alert>}
            <div className="grid gap-4 sm:grid-cols-2">
              <Field id="task-hub" label="Task hub name" description={`extensions.durableTask.hubName. Use ${TASK_HUB}.`}>
                <TextInput id="task-hub" value={taskHub} onChange={(event) => setTaskHub(event.target.value)} autoComplete="off" />
              </Field>
              <Field id="storage-provider" label="Storage provider">
                <Select
                  id="storage-provider"
                  value="Azure Storage"
                  onChange={() => undefined}
                  options={[
                    { value: "Azure Storage", label: `Azure Storage (${app.storageAccount})` },
                    { value: "Netherite", label: "Netherite (not part of this lab)", disabled: true },
                    { value: "MSSQL", label: "Microsoft SQL (not part of this lab)", disabled: true },
                  ]}
                />
              </Field>
            </div>
            <div className="grid gap-4 sm:grid-cols-3">
              {steps.map((step, index) => (
                <Field key={index} id={`step-${index + 1}`} label={`Step ${index + 1} activity`}>
                  <Select
                    id={`step-${index + 1}`}
                    value={step}
                    onChange={(value) => setSteps((current) => current.map((item, position) => (position === index ? (value as ActivityName | "") : item)))}
                    options={[{ value: "", label: "Choose an activity" }, ...ACTIVITIES.map((name) => ({ value: name, label: name }))]}
                  />
                </Field>
              ))}
            </div>
            <CodeBlock label="Orchestrator code">{orchestratorCode(app, steps)}</CodeBlock>
            <div className="flex flex-wrap items-center gap-3">
              <Button variant="primary" onClick={deploy}>
                Deploy (simulated)
              </Button>
              {app.durable ? (
                <StatusIndicator tone="ok">Deployed {formatDate(app.durable.deployedAt)}</StatusIndicator>
              ) : (
                <StatusIndicator tone="stopped">Not deployed</StatusIndicator>
              )}
            </div>
          </div>
        </Card>
        <Card
          title="Idempotency"
          description="Make a repeated start harmless."
          actions={<Button onClick={onIdempotency}>Configure idempotency</Button>}
        >
          <dl className="grid gap-4 border-t border-[#eef2f7] px-5 py-4 sm:grid-cols-3">
            <KeyValue label="Instance ID">{app.idempotency ? "orderId from the request" : "Random GUID (default)"}</KeyValue>
            <KeyValue label="Guard activity">{app.idempotency?.guardActivity ? `${GUARD_ACTIVITY} (Cosmos conditional create)` : "None"}</KeyValue>
            <KeyValue label="Idempotency container">{app.idempotency?.container.replace(/\//g, " / ") ?? "Not set"}</KeyValue>
          </dl>
        </Card>
        <ErrorHandlingCard key={app.errorHandling?.savedAt ?? "unsaved"} app={app} sim={sim} apply={apply} />
      </div>
    </>
  );
}

function ErrorHandlingCard({ app, sim, apply }: { app: FunctionApp; sim: SagaState; apply: Apply }) {
  const saved = app.errorHandling;
  const [form, setForm] = useState<Record<keyof ErrorHandlingInput, string>>(() => {
    const source = saved ?? DEFAULT_ERROR_HANDLING;
    return {
      maxAttempts: String(source.maxAttempts),
      firstRetrySeconds: String(source.firstRetrySeconds),
      backoffCoefficient: String(source.backoffCoefficient),
      shippingTimeoutSeconds: String(source.shippingTimeoutSeconds),
      onPaymentDeclined: source.onPaymentDeclined,
      onShippingTimeout: source.onShippingTimeout,
      failureQueue: source.failureQueue,
    };
  });
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const input: ErrorHandlingInput = {
    maxAttempts: Number(form.maxAttempts),
    firstRetrySeconds: Number(form.firstRetrySeconds),
    backoffCoefficient: Number(form.backoffCoefficient),
    shippingTimeoutSeconds: Number(form.shippingTimeoutSeconds),
    onPaymentDeclined: form.onPaymentDeclined as CompensationPlan,
    onShippingTimeout: form.onShippingTimeout as CompensationPlan,
    failureQueue: form.failureQueue,
  };
  const errors = submitted ? errorHandlingFieldErrors(sim, input) : {};
  const set = (key: keyof ErrorHandlingInput) => (value: string) => setForm((current) => ({ ...current, [key]: value }));
  const queues = queueRefs(sim);
  const number = (key: "maxAttempts" | "firstRetrySeconds" | "backoffCoefficient" | "shippingTimeoutSeconds", label: string, description: string) => (
    <Field id={`eh-${key}`} label={label} description={description} error={errors[key]}>
      <TextInput id={`eh-${key}`} type="number" value={form[key]} onChange={(event) => set(key)(event.target.value)} aria-invalid={Boolean(errors[key]) || undefined} />
    </Field>
  );
  return (
    <Card title="Error handling" description="Retry policy for activities, the shipping deadline, compensating activities and the failure queue.">
      <div className="space-y-4 border-t border-[#eef2f7] px-5 py-4">
        {error && <Alert kind="error">{error}</Alert>}
        <div className="grid gap-4 sm:grid-cols-3">
          {number("maxAttempts", "Max number of attempts", "RetryPolicy maxNumberOfAttempts, including the first call.")}
          {number("firstRetrySeconds", "First retry interval (seconds)", "Wait before the first retry.")}
          {number("backoffCoefficient", "Backoff coefficient", "Each wait is the previous one times this value.")}
        </div>
        {number("shippingTimeoutSeconds", "Shipping timer (seconds)", "context.CreateTimer races ShipOrder. When it fires first, the saga compensates.")}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field id="eh-onPaymentDeclined" label="Compensation when payment is declined" error={errors.onPaymentDeclined}>
            <Select id="eh-onPaymentDeclined" value={form.onPaymentDeclined} onChange={set("onPaymentDeclined")} options={COMPENSATION_OPTIONS} />
          </Field>
          <Field id="eh-onShippingTimeout" label="Compensation when shipping times out" error={errors.onShippingTimeout}>
            <Select id="eh-onShippingTimeout" value={form.onShippingTimeout} onChange={set("onShippingTimeout")} options={COMPENSATION_OPTIONS} />
          </Field>
        </div>
        <Field id="eh-failureQueue" label="Failure queue" description="Compensated orders that need a follow-up are sent here for the exception workflow." error={errors.failureQueue}>
          <Select
            id="eh-failureQueue"
            value={form.failureQueue}
            onChange={set("failureQueue")}
            options={[{ value: "", label: queues.length ? "Choose a queue" : "No queues yet: create one in Service Bus" }, ...queues.map((ref) => ({ value: ref, label: ref.replace("/", " / ") }))]}
          />
        </Field>
        <div className="flex flex-wrap items-center gap-3">
          <Button
            variant="primary"
            onClick={() => {
              setSubmitted(true);
              setError(apply(saveErrorHandling(sim, app.name, input, nowIso()), "Saved the retry policy, shipping timer and compensation (simulated redeploy)."));
            }}
          >
            Save error handling
          </Button>
          {saved ? <StatusIndicator tone="ok">Saved {formatDate(saved.savedAt)}</StatusIndicator> : <StatusIndicator tone="stopped">Not configured</StatusIndicator>}
        </div>
      </div>
    </Card>
  );
}

function IdempotencyDialog({
  sim,
  app,
  onClose,
  onSave,
}: {
  sim: SagaState;
  app: FunctionApp | undefined;
  onClose: () => void;
  onSave: (input: { instanceIdSource: InstanceIdSource; guardActivity: boolean; container: string }) => string | null;
}) {
  const containers = containerRefs(sim);
  const [instanceIdSource, setInstanceIdSource] = useState<InstanceIdSource>(app?.idempotency?.instanceIdSource ?? "random");
  const [guardActivity, setGuardActivity] = useState(app?.idempotency?.guardActivity ?? false);
  const [container, setContainer] = useState(app?.idempotency?.container ?? containers.find((ref) => ref.endsWith(`/${IDEMPOTENCY_CONTAINER}`)) ?? "");
  const [error, setError] = useState<string | null>(null);
  return (
    <Modal
      title="Configure idempotency"
      onClose={onClose}
      wide
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" onClick={() => setError(onSave({ instanceIdSource, guardActivity, container }))}>
            Save
          </Button>
        </>
      }
    >
      {error && (
        <div className="mb-3">
          <Alert kind="error">{error}</Alert>
        </div>
      )}
      <div className="space-y-4">
        <RadioCards
          legend="Instance ID"
          name="instance-id"
          value={instanceIdSource}
          onChange={setInstanceIdSource}
          columns={2}
          options={[
            { value: "random", label: "Random GUID", description: "Default. Every start creates a new instance." },
            { value: "orderId", label: "orderId from the request", description: "A second start for the same order finds the existing instance." },
          ]}
        />
        <Checkbox
          label={`Add the ${GUARD_ACTIVITY} guard activity`}
          description="Runs first and creates the order's record with a conditional write (If-None-Match: *). If the record exists, the saga stops before ChargePayment."
          checked={guardActivity}
          onChange={setGuardActivity}
        />
        <Field id="idempotency-container" label="Idempotency container" description={`A Cosmos DB container partitioned on ${IDEMPOTENCY_PARTITION_KEY}.`}>
          <Select
            id="idempotency-container"
            value={container}
            onChange={setContainer}
            options={[
              { value: "", label: containers.length ? "Choose a container" : "No containers yet: create one in Cosmos DB" },
              ...containers.map((ref) => ({ value: ref, label: ref.replace(/\//g, " / ") })),
            ]}
          />
        </Field>
        <p className="text-[12.5px] leading-5 text-[#536780]">
          Service Bus adds a second layer: duplicate detection on {REQUEST_QUEUE} drops a repeated MessageId within its {DUPLICATE_WINDOW_MINUTES}-minute window.
        </p>
      </div>
    </Modal>
  );
}

function OrchestrationsPage({ app, sim, go, onStart }: { app: FunctionApp; sim: SagaState; go: Go; onStart: () => void }) {
  return (
    <>
      <CommandBar>
        <Command label="Start orchestration" onClick={onStart} />
        {refresh}
        <Command label="Terminate" />
        <Command label="Purge history" />
      </CommandBar>
      {!app.durable && (
        <div className="mb-4">
          <Alert kind="warning">Deploy the orchestrator from Durable Functions before you start an orchestration.</Alert>
        </div>
      )}
      <Card title="Scenario results" description="The latest run of each failure scenario and whether it matched the expected outcome." className="mb-4">
        <div className="overflow-x-auto border-t border-[#eef2f7]">
          <table aria-label="Scenario results" className="w-full min-w-[720px] text-left text-[13.5px]">
            <thead>
              <tr className="border-b border-[#d7e2f2] text-[12.5px] font-semibold text-[#334a68]">
                <th scope="col" className="px-5 py-2">Scenario</th>
                <th scope="col" className="px-3 py-2">Expected</th>
                <th scope="col" className="px-3 py-2">Order</th>
                <th scope="col" className="px-3 py-2">Result</th>
              </tr>
            </thead>
            <tbody>
              {SCENARIOS.map((scenario) => {
                const run = sim.runs.find((item) => item.scenario === scenario.id);
                const proven = sim.runs.some((item) => item.scenario === scenario.id && item.matched);
                return (
                  <tr key={scenario.id} className="border-b border-[#eef2f7] last:border-b-0 align-top">
                    <td className="whitespace-nowrap px-5 py-2.5 font-medium">{scenario.label}</td>
                    <td className="px-3 py-2.5 text-[#334a68]">{scenario.expected}</td>
                    <td className="whitespace-nowrap px-3 py-2.5">{run?.orderId ?? "-"}</td>
                    <td className="px-3 py-2.5">
                      {run ? (
                        <>
                          <StatusIndicator tone={run.matched ? "ok" : "error"}>{run.matched ? "Matches" : "Doesn't match"}</StatusIndicator>
                          <p className="mt-0.5 text-[12.5px] text-[#536780]">{run.verdict}</p>
                          {!run.matched && proven && <p className="text-[12.5px] text-[#536780]">An earlier run matched.</p>}
                        </>
                      ) : (
                        <StatusIndicator tone="neutral">Not run</StatusIndicator>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>
      <DataTable
        variant="azure"
        label="Orchestration instances"
        rows={app.instances}
        rowKey={(row) => `${row.runId}:${row.instanceId}`}
        filterPlaceholder="Filter by instance ID or order..."
        minWidth={900}
        emptyTitle="No orchestration instances"
        emptyBody="Choose Start orchestration and pick a scenario."
        columns={[
          {
            header: "Instance ID",
            text: (row) => `${row.instanceId} ${row.orderId}`,
            cell: (row) => <RowLink onClick={() => go({ name: "func-instance", app: app.name, instance: row.instanceId })}>{row.instanceId}</RowLink>,
          },
          { header: "Order", cell: (row) => row.orderId },
          { header: "Scenario", cell: (row) => SCENARIO_LABEL[row.scenario] },
          { header: "Runtime status", cell: (row) => <StatusIndicator tone={statusTone(row.status)}>{row.status}</StatusIndicator> },
          { header: "Charges", cell: (row) => row.ledger.charges },
          { header: "Output", cell: (row) => <span className="whitespace-normal">{row.output}</span>, className: "min-w-[280px]" },
          { header: "Created", cell: (row) => formatDate(row.createdAt) },
        ]}
      />
    </>
  );
}

function StartOrchestrationDialog({
  defaultOrderId,
  onClose,
  onStart,
}: {
  defaultOrderId: string;
  onClose: () => void;
  onStart: (input: { scenario: Scenario; orderId: string }) => string | null;
}) {
  const [scenario, setScenario] = useState<Scenario>("happy");
  const [orderId, setOrderId] = useState(defaultOrderId);
  const [error, setError] = useState<string | null>(null);
  const selected = SCENARIOS.find((item) => item.id === scenario)!;
  return (
    <Modal
      title="Start orchestration"
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" onClick={() => setError(onStart({ scenario, orderId }))}>
            Start
          </Button>
        </>
      }
    >
      {error && (
        <div className="mb-3">
          <Alert kind="error">{error}</Alert>
        </div>
      )}
      <div className="space-y-4">
        <Field id="orchestrator-name" label="Orchestrator">
          <TextInput id="orchestrator-name" value={ORCHESTRATOR} readOnly />
        </Field>
        <Field id="scenario" label="Scenario (simulated)" description={selected.description}>
          <Select id="scenario" value={scenario} onChange={(value) => setScenario(value as Scenario)} options={SCENARIOS.map((item) => ({ value: item.id, label: item.label }))} />
        </Field>
        <Field id="order-id" label="Order ID" description="Sent as the orderId in the request body.">
          <TextInput id="order-id" value={orderId} onChange={(event) => setOrderId(event.target.value)} autoComplete="off" />
        </Field>
      </div>
    </Modal>
  );
}

function InstanceView({ app, instance, sim, go }: { app: FunctionApp; instance: OrchestrationInstance; sim: SagaState; go: Go }) {
  const run = sim.runs.find((item) => item.id === instance.runId);
  return (
    <div>
      <ResourceHeader
        title={`${instance.instanceId}`}
        subtitle={`Orchestration instance of ${ORCHESTRATOR}`}
        icon={<ServerGlyph width={20} height={20} />}
        crumbs={[homeCrumb(go), funcCrumb(go), { label: app.name, onClick: () => go({ name: "func-app", app: app.name, page: "orchestrations" }) }, { label: instance.instanceId }]}
      />
      <CommandBar>
        <Command label="Back to orchestrations" onClick={() => go({ name: "func-app", app: app.name, page: "orchestrations" })} />
        {refresh}
        <Command label="Rewind" />
        <Command label="Terminate" />
      </CommandBar>
      <DetailsCard
        title="Instance"
        items={[
          { label: "Runtime status", value: <StatusIndicator tone={statusTone(instance.status)}>{instance.status}</StatusIndicator> },
          { label: "Order", value: instance.orderId },
          { label: "Scenario", value: SCENARIO_LABEL[instance.scenario] },
          { label: "Task hub", value: app.durable?.taskHub ?? "-" },
          { label: "Created", value: formatDate(instance.createdAt) },
          { label: "Output", value: instance.output },
        ]}
      />
      <div className="mt-4">
        <DetailsCard
          title="Ledger"
          columns={4}
          items={[
            { label: "Inventory", value: instance.ledger.inventory },
            { label: "Payment", value: instance.ledger.payment },
            { label: "Charges", value: instance.ledger.charges },
            { label: "Refunds", value: instance.ledger.refunds },
            { label: "Shipment", value: instance.ledger.shipment },
            { label: "Compensations", value: instance.compensations.length ? instance.compensations.join(", then ") : "None" },
          ]}
        />
      </div>
      {run && run.notes.length > 0 && (
        <div className="mt-4">
          <Alert kind="info" title="Duplicate starts">
            <ul className="list-disc pl-5">
              {run.notes.map((note) => (
                <li key={note}>{note}</li>
              ))}
            </ul>
          </Alert>
        </div>
      )}
      <h2 className="mb-2 mt-5 font-[family-name:var(--font-inter)] text-[16px] font-bold">History</h2>
      <DataTable
        variant="azure"
        label="Orchestration history"
        rows={instance.history}
        rowKey={(row) => String(row.seq)}
        minWidth={760}
        columns={[
          { header: "#", cell: (row) => row.seq },
          { header: "Elapsed", cell: (row) => `+${row.at.toFixed(1)} s` },
          { header: "Event type", cell: (row) => row.eventType },
          { header: "Name", cell: (row) => row.name },
          { header: "Details", cell: (row) => <span className="whitespace-normal">{row.detail}</span>, className: "min-w-[340px]" },
        ]}
      />
    </div>
  );
}

/* ------------------------------------------------------------------------ */
/* Service Bus                                                               */
/* ------------------------------------------------------------------------ */

function NamespaceListView({ sim, go }: { sim: SagaState; go: Go }) {
  return (
    <div>
      <Breadcrumbs items={[homeCrumb(go), { label: "Service Bus" }]} />
      <PageHeading
        title="Service Bus"
        description="Reliable cloud messaging with queues and publish-subscribe topics."
        actions={
          <Button variant="primary" onClick={() => go({ name: "sb-create" })}>
            + Create
          </Button>
        }
      />
      <CommandBar>
        <Command label="+ Create" onClick={() => go({ name: "sb-create" })} />
        {refresh}
        <Command label="Delete" />
      </CommandBar>
      <DataTable
        variant="azure"
        label="Service Bus namespaces"
        rows={sim.namespaces}
        rowKey={(row) => row.name}
        filterPlaceholder="Filter for any field..."
        emptyTitle="No Service Bus namespaces"
        emptyBody="Create a Standard namespace for the order queues and the order-events topic."
        emptyAction={
          <Button variant="primary" onClick={() => go({ name: "sb-create" })}>
            Create Service Bus namespace
          </Button>
        }
        columns={[
          { header: "Name", text: (row) => row.name, cell: (row) => <RowLink onClick={() => go({ name: "sb-namespace", namespace: row.name, page: "overview" })}>{row.name}</RowLink> },
          { header: "Status", cell: () => <StatusIndicator tone="ok">Active</StatusIndicator> },
          { header: "Pricing tier", cell: (row) => row.tier },
          { header: "Queues", cell: (row) => row.queues.length },
          { header: "Topics", cell: (row) => row.topics.length },
          { header: "Location", cell: () => REGION_LABEL },
        ]}
      />
    </div>
  );
}

function CreateNamespaceView({ sim, go, onCreate }: { sim: SagaState; go: Go; onCreate: (input: { name: string; tier: ServiceBusTier }) => string | null }) {
  const tabs = useCreateTabs();
  const [name, setName] = useState("");
  const [tier, setTier] = useState<ServiceBusTier>("Basic");
  const nameError = validateNamespaceName(sim, name);
  return (
    <AzureCreateWizard
      title="Create namespace"
      breadcrumbs={[homeCrumb(go), busCrumb(go), { label: "Create namespace" }]}
      tabs={[
        { id: "basics", label: "Basics", enabled: true },
        { id: "advanced", label: "Advanced", enabled: false },
        { id: "networking", label: "Networking", enabled: false },
        { id: "tags", label: "Tags", enabled: false },
        { id: "review", label: "Review + create", enabled: true },
      ]}
      tab={tabs.tab}
      onTab={tabs.onTab}
      valid={!nameError}
      onCreate={() => tabs.setSubmitError(onCreate({ name, tier }))}
      onCancel={() => go({ name: "sb-list" })}
    >
      {tabs.tab === "basics" && (
        <>
          <ProjectDetails />
          <FormSection title="Namespace details">
            <Field
              id="namespace-name"
              label="Namespace name"
              description="6 to 50 characters. The name becomes <name>.servicebus.windows.net."
              error={name.trim() || tabs.visited ? nameError : null}
            >
              <TextInput id="namespace-name" value={name} onChange={(event) => setName(event.target.value)} autoComplete="off" aria-invalid={Boolean(name.trim() && nameError) || undefined} />
            </Field>
            <RegionField id="namespace-region" />
            <Field id="pricing-tier" label="Pricing tier" description="Basic has queues only. Standard adds topics, duplicate detection and transactions.">
              <Select
                id="pricing-tier"
                value={tier}
                onChange={(value) => setTier(value as ServiceBusTier)}
                options={[
                  { value: "Basic", label: "Basic" },
                  { value: "Standard", label: "Standard" },
                  { value: "Premium", label: "Premium (not part of this lab)", disabled: true },
                ]}
              />
            </Field>
            {tier === "Basic" && <Alert kind="warning">Basic can&apos;t host the {EVENTS_TOPIC} topic or detect duplicate messages. This saga needs Standard.</Alert>}
          </FormSection>
        </>
      )}
      {tabs.tab === "review" && (
        <>
          {nameError && <Alert kind="error">Basics &gt; Namespace name: {nameError}</Alert>}
          {tabs.submitError && <Alert kind="error">{tabs.submitError}</Alert>}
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

function NamespaceView({
  namespace,
  page,
  sim,
  go,
  apply,
  onNewQueue,
  onNewTopic,
}: {
  namespace: ServiceBusNamespace;
  page: NamespacePage;
  sim: SagaState;
  go: Go;
  apply: Apply;
  onNewQueue: () => void;
  onNewTopic: () => void;
}) {
  const pageLabel = { overview: "", queues: "Queues", topics: "Topics" }[page];
  const [selected, setSelected] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const open = (next: NamespacePage) => go({ name: "sb-namespace", namespace: namespace.name, page: next });
  return (
    <div>
      <ResourceHeader
        title={pageLabel ? `${namespace.name} | ${pageLabel}` : namespace.name}
        subtitle="Service Bus Namespace"
        icon={<BellIcon width={20} height={20} />}
        crumbs={[homeCrumb(go), busCrumb(go), { label: namespace.name }]}
      />
      {error && (
        <div className="mb-4">
          <Alert kind="error" onDismiss={() => setError(null)}>
            {error}
          </Alert>
        </div>
      )}
      {page === "overview" && (
        <>
          <CommandBar>
            <Command label="+ Queue" onClick={onNewQueue} />
            <Command label="+ Topic" onClick={onNewTopic} />
            {refresh}
            <Command label="Delete" />
          </CommandBar>
          <DetailsCard
            title="Essentials"
            items={[
              { label: "Resource group", value: RESOURCE_GROUP },
              { label: "Location", value: REGION_LABEL },
              { label: "Subscription", value: SUBSCRIPTION },
              { label: "Subscription ID", value: SUBSCRIPTION_ID },
              { label: "Pricing tier", value: namespace.tier },
              { label: "Host name", value: namespaceHost(namespace.name) },
              { label: "Queues", value: namespace.queues.length },
              { label: "Topics", value: namespace.topics.length },
            ]}
          />
          <div className="mt-4 flex gap-2">
            <Button onClick={() => open("queues")}>Open queues</Button>
            <Button onClick={() => open("topics")}>Open topics</Button>
          </div>
        </>
      )}
      {page === "queues" && (
        <>
          <CommandBar>
            <Command label="+ Queue" onClick={onNewQueue} />
            {refresh}
            <Command
              label="Delete"
              onClick={
                selected.length
                  ? () => {
                      setError(apply(deleteQueue(sim, namespace.name, selected[0]!), `Queue '${selected[0]}' was deleted.`));
                      setSelected([]);
                    }
                  : undefined
              }
            />
          </CommandBar>
          <QueueTable namespace={namespace} selected={selected} onSelect={setSelected} />
        </>
      )}
      {page === "topics" && (
        <>
          <CommandBar>
            <Command label="+ Topic" onClick={onNewTopic} />
            {refresh}
          </CommandBar>
          {namespace.tier === "Basic" && (
            <div className="mb-4">
              <Alert kind="warning">Topics aren&apos;t available in the Basic tier. Use a Standard namespace for {EVENTS_TOPIC}.</Alert>
            </div>
          )}
          <DataTable
            variant="azure"
            label="Topics"
            rows={namespace.topics}
            rowKey={(row) => row.name}
            filterPlaceholder="Search to filter items..."
            emptyTitle="No topics yet"
            emptyBody={`Choose + Topic to create ${EVENTS_TOPIC} with duplicate detection.`}
            minWidth={760}
            columns={[
              { header: "Name", text: (row) => row.name, cell: (row) => <RowLink onClick={() => go({ name: "sb-topic", namespace: namespace.name, topic: row.name })}>{row.name}</RowLink> },
              { header: "Status", cell: () => <StatusIndicator tone="ok">Active</StatusIndicator> },
              { header: "Duplicate detection", cell: (row) => (row.duplicateDetection ? `On (${row.duplicateWindowMinutes} min)` : "Off") },
              { header: "Subscriptions", cell: (row) => row.subscriptions.length },
              {
                header: "Actions",
                cell: (row) => (
                  <button
                    type="button"
                    className="text-[#b52b3a] hover:underline"
                    onClick={() => setError(apply(deleteTopic(sim, namespace.name, row.name), `Topic '${row.name}' was deleted.`))}
                  >
                    Delete {row.name}
                  </button>
                ),
              },
            ]}
          />
        </>
      )}
    </div>
  );
}

function QueueTable({ namespace, selected, onSelect }: { namespace: ServiceBusNamespace; selected: string[]; onSelect: (keys: string[]) => void }) {
  return (
    <DataTable
      variant="azure"
      label="Queues"
      rows={namespace.queues}
      rowKey={(row) => row.name}
      selectable
      selected={selected}
      onSelect={onSelect}
      filterPlaceholder="Search to filter items..."
      emptyTitle="No queues yet"
      emptyBody={`Choose + Queue to create ${REQUEST_QUEUE} (duplicate detection) and ${FAILURE_QUEUE} (dead-lettering).`}
      minWidth={860}
      columns={[
        { header: "Name", text: (row) => row.name, cell: (row) => <span className="font-medium">{row.name}</span> },
        { header: "Status", cell: () => <StatusIndicator tone="ok">Active</StatusIndicator> },
        { header: "Max delivery count", cell: (row) => row.maxDeliveryCount },
        { header: "Duplicate detection", cell: (row) => (row.duplicateDetection ? `On (${row.duplicateWindowMinutes} min)` : "Off") },
        { header: "Dead-letter on expiration", cell: (row) => (row.deadLetterOnExpiration ? "Enabled" : "Disabled") },
        { header: "Active messages", cell: (row) => row.messages.length },
        { header: "Dead-letter messages", cell: (row) => row.deadLetter.length },
      ]}
    />
  );
}

function TopicView({ namespace, topic, go, onNewSubscription }: { namespace: ServiceBusNamespace; topic: Topic; go: Go; onNewSubscription: () => void }) {
  return (
    <div>
      <ResourceHeader
        title={topic.name}
        subtitle="Service Bus Topic"
        icon={<BellIcon width={20} height={20} />}
        crumbs={[homeCrumb(go), busCrumb(go), { label: namespace.name, onClick: () => go({ name: "sb-namespace", namespace: namespace.name, page: "topics" }) }, { label: topic.name }]}
      />
      <CommandBar>
        <Command label="+ Subscription" onClick={onNewSubscription} />
        {refresh}
        <Command label="Delete" />
      </CommandBar>
      <DetailsCard
        title="Essentials"
        items={[
          { label: "Namespace", value: namespace.name },
          { label: "Status", value: <StatusIndicator tone="ok">Active</StatusIndicator> },
          { label: "Duplicate detection", value: topic.duplicateDetection ? `On, ${topic.duplicateWindowMinutes}-minute window` : "Off" },
          { label: "Duplicates dropped", value: topic.droppedDuplicates },
          { label: "Subscriptions", value: topic.subscriptions.length },
          { label: "Message time to live", value: "14 days" },
        ]}
      />
      <h2 className="mb-2 mt-5 font-[family-name:var(--font-inter)] text-[16px] font-bold">Subscriptions</h2>
      <DataTable
        variant="azure"
        label="Subscriptions"
        rows={topic.subscriptions}
        rowKey={(row) => row.name}
        emptyTitle="No subscriptions yet"
        emptyBody="A topic only delivers to subscriptions that exist when a message is published. Add Notifications and Audit before running orders."
        emptyAction={<Button onClick={onNewSubscription}>+ Subscription</Button>}
        columns={[
          {
            header: "Name",
            text: (row) => row.name,
            cell: (row) => <RowLink onClick={() => go({ name: "sb-subscription", namespace: namespace.name, topic: topic.name, subscription: row.name })}>{row.name}</RowLink>,
          },
          { header: "Status", cell: () => <StatusIndicator tone="ok">Active</StatusIndicator> },
          { header: "Max delivery count", cell: (row) => row.maxDeliveryCount },
          { header: "Active messages", cell: (row) => row.messages.length },
        ]}
      />
    </div>
  );
}

function SubscriptionView({
  namespace,
  topic,
  subscriptionName,
  go,
  onPeek,
}: {
  namespace: ServiceBusNamespace;
  topic: Topic;
  subscriptionName: string;
  go: Go;
  onPeek: () => string | null;
}) {
  const subscription = findSubscription(topic, subscriptionName)!;
  const [peeked, setPeeked] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <div>
      <ResourceHeader
        title={`${subscription.name} | Service Bus Explorer`}
        subtitle="Service Bus Subscription"
        icon={<BellIcon width={20} height={20} />}
        crumbs={[
          homeCrumb(go),
          busCrumb(go),
          { label: namespace.name, onClick: () => go({ name: "sb-namespace", namespace: namespace.name, page: "topics" }) },
          { label: topic.name, onClick: () => go({ name: "sb-topic", namespace: namespace.name, topic: topic.name }) },
          { label: subscription.name },
        ]}
      />
      <CommandBar>
        <Command
          label="Peek from start"
          onClick={() => {
            const problem = onPeek();
            setError(problem);
            if (!problem) setPeeked(true);
          }}
        />
        <Command label="Receive messages" />
        <Command label="Send messages" />
        {refresh}
      </CommandBar>
      {error && (
        <div className="mb-4">
          <Alert kind="error">{error}</Alert>
        </div>
      )}
      <DetailsCard
        title="Essentials"
        items={[
          { label: "Topic", value: topic.name },
          { label: "Mode", value: "Peek mode" },
          { label: "Active messages", value: subscription.messages.length },
          { label: "Dead-letter messages", value: 0 },
          { label: "Max delivery count", value: subscription.maxDeliveryCount },
          { label: "Dead-letter on expiration", value: subscription.deadLetterOnExpiration ? "Enabled" : "Disabled" },
        ]}
      />
      <h2 className="mb-2 mt-5 font-[family-name:var(--font-inter)] text-[16px] font-bold">Messages</h2>
      {peeked || subscription.peekedLabels.length ? (
        <DataTable
          variant="azure"
          label="Peeked messages"
          rows={subscription.messages}
          rowKey={(row) => String(row.sequenceNumber)}
          minWidth={860}
          emptyTitle="No messages"
          emptyBody="Run an orchestration that completes or fails. The orchestrator publishes OrderCompleted or OrderFailed to the topic."
          columns={[
            { header: "Sequence number", cell: (row) => row.sequenceNumber },
            { header: "Message ID", cell: (row) => <span className="font-mono text-[12.5px]">{row.messageId}</span> },
            { header: "Subject", cell: (row) => row.label },
            { header: "Enqueued time", cell: (row) => formatDate(row.enqueuedAt) },
            { header: "Body", cell: (row) => <span className="font-mono text-[12px]">{row.body}</span> },
          ]}
        />
      ) : (
        <Card>
          <p className="px-5 py-6 text-[13px] text-[#536780]">Choose Peek from start to read the messages without removing them.</p>
        </Card>
      )}
    </div>
  );
}

function NumberField({ id, label, value, onChange, description }: { id: string; label: string; value: string; onChange: (value: string) => void; description?: string }) {
  return (
    <Field id={id} label={label} description={description}>
      <TextInput id={id} type="number" value={value} onChange={(event) => onChange(event.target.value)} />
    </Field>
  );
}

function DialogFooter({ onClose, onCreate, label = "Create" }: { onClose: () => void; onCreate: () => void; label?: string }) {
  return (
    <>
      <Button variant="ghost" onClick={onClose}>
        Cancel
      </Button>
      <Button variant="primary" onClick={onCreate}>
        {label}
      </Button>
    </>
  );
}

function QueueDialog({ namespace, onClose, onCreate }: { namespace: ServiceBusNamespace | undefined; onClose: () => void; onCreate: (input: QueueInput) => string | null }) {
  const [name, setName] = useState("");
  const [maxDelivery, setMaxDelivery] = useState("10");
  const [duplicateDetection, setDuplicateDetection] = useState(false);
  const [windowMinutes, setWindowMinutes] = useState("10");
  const [deadLetter, setDeadLetter] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const basic = namespace?.tier === "Basic";
  const create = () =>
    setError(
      onCreate({
        name,
        maxDeliveryCount: Number(maxDelivery),
        duplicateDetection,
        duplicateWindowMinutes: Number(windowMinutes),
        deadLetterOnExpiration: deadLetter,
      }),
    );
  return (
    <Modal title="Create queue" onClose={onClose} footer={<DialogFooter onClose={onClose} onCreate={create} />}>
      <p className="mb-3 text-[13px] text-[#536780]">Namespace: {namespace?.name}</p>
      {error && (
        <div className="mb-3">
          <Alert kind="error">{error}</Alert>
        </div>
      )}
      <div className="space-y-4">
        <Field id="queue-name" label="Name">
          <TextInput id="queue-name" value={name} onChange={(event) => setName(event.target.value)} autoComplete="off" />
        </Field>
        <Field id="queue-size" label="Max queue size">
          <TextInput id="queue-size" value="1 GB" readOnly />
        </Field>
        <NumberField id="queue-max-delivery" label="Max delivery count" value={maxDelivery} onChange={setMaxDelivery} description="After this many failed deliveries, a message moves to the dead-letter queue." />
        <Field id="queue-ttl" label="Message time to live">
          <TextInput id="queue-ttl" value="14 days" readOnly />
        </Field>
        <Field id="queue-lock" label="Lock duration">
          <TextInput id="queue-lock" value="1 minute" readOnly />
        </Field>
        <Checkbox
          label="Enable duplicate detection"
          description={basic ? "Requires the Standard or Premium tier." : "Drops a message whose MessageId was already seen within the window. Can't be changed after creation."}
          checked={duplicateDetection}
          onChange={setDuplicateDetection}
          disabled={basic}
        />
        {duplicateDetection && (
          <NumberField id="queue-duplicate-window" label="Duplicate detection window (minutes)" value={windowMinutes} onChange={setWindowMinutes} />
        )}
        <Checkbox
          label="Enable dead lettering on message expiration"
          description="Expired messages move to the $DeadLetterQueue sub-queue instead of being deleted."
          checked={deadLetter}
          onChange={setDeadLetter}
        />
        <Checkbox label="Enable sessions" description="Not part of this lab." checked={false} onChange={() => undefined} disabled />
        <Checkbox label="Enable partitioning" description="Not part of this lab." checked={false} onChange={() => undefined} disabled />
      </div>
    </Modal>
  );
}

function TopicDialog({
  namespace,
  onClose,
  onCreate,
}: {
  namespace: ServiceBusNamespace | undefined;
  onClose: () => void;
  onCreate: (input: { name: string; duplicateDetection: boolean; duplicateWindowMinutes: number }) => string | null;
}) {
  const [name, setName] = useState("");
  const [duplicateDetection, setDuplicateDetection] = useState(false);
  const [windowMinutes, setWindowMinutes] = useState("10");
  const [error, setError] = useState<string | null>(null);
  const create = () => setError(onCreate({ name, duplicateDetection, duplicateWindowMinutes: Number(windowMinutes) }));
  return (
    <Modal title="Create topic" onClose={onClose} footer={<DialogFooter onClose={onClose} onCreate={create} />}>
      <p className="mb-3 text-[13px] text-[#536780]">
        Namespace: {namespace?.name} ({namespace?.tier})
      </p>
      {error && (
        <div className="mb-3">
          <Alert kind="error">{error}</Alert>
        </div>
      )}
      <div className="space-y-4">
        <Field id="topic-name" label="Name">
          <TextInput id="topic-name" value={name} onChange={(event) => setName(event.target.value)} autoComplete="off" />
        </Field>
        <Field id="topic-size" label="Max topic size">
          <TextInput id="topic-size" value="1 GB" readOnly />
        </Field>
        <Field id="topic-ttl" label="Message time to live">
          <TextInput id="topic-ttl" value="14 days" readOnly />
        </Field>
        <Checkbox
          label="Enable duplicate detection"
          description="Drops a republished event whose MessageId was already seen. Can't be changed after creation."
          checked={duplicateDetection}
          onChange={setDuplicateDetection}
        />
        {duplicateDetection && <NumberField id="topic-duplicate-window" label="Duplicate detection window (minutes)" value={windowMinutes} onChange={setWindowMinutes} />}
        <Checkbox label="Enable partitioning" description="Not part of this lab." checked={false} onChange={() => undefined} disabled />
      </div>
    </Modal>
  );
}

function SubscriptionDialog({
  topic,
  onClose,
  onCreate,
}: {
  topic: string;
  onClose: () => void;
  onCreate: (input: { name: string; maxDeliveryCount: number; deadLetterOnExpiration: boolean }) => string | null;
}) {
  const [name, setName] = useState("");
  const [maxDelivery, setMaxDelivery] = useState("10");
  const [deadLetter, setDeadLetter] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const create = () => setError(onCreate({ name, maxDeliveryCount: Number(maxDelivery), deadLetterOnExpiration: deadLetter }));
  return (
    <Modal title="Create subscription" onClose={onClose} footer={<DialogFooter onClose={onClose} onCreate={create} />}>
      <p className="mb-3 text-[13px] text-[#536780]">Topic: {topic}</p>
      {error && (
        <div className="mb-3">
          <Alert kind="error">{error}</Alert>
        </div>
      )}
      <div className="space-y-4">
        <Field id="subscription-name" label="Name" description="Each consumer gets its own subscription, so it receives its own copy of every event.">
          <TextInput id="subscription-name" value={name} onChange={(event) => setName(event.target.value)} autoComplete="off" />
        </Field>
        <NumberField id="subscription-max-delivery" label="Max delivery count" value={maxDelivery} onChange={setMaxDelivery} />
        <Checkbox label="Enable dead lettering on message expiration" checked={deadLetter} onChange={setDeadLetter} />
        <Checkbox label="Enable sessions" description="Not part of this lab." checked={false} onChange={() => undefined} disabled />
      </div>
    </Modal>
  );
}

/* ------------------------------------------------------------------------ */
/* Cosmos DB                                                                 */
/* ------------------------------------------------------------------------ */

function CosmosListView({ sim, go }: { sim: SagaState; go: Go }) {
  return (
    <div>
      <Breadcrumbs items={[homeCrumb(go), { label: "Azure Cosmos DB" }]} />
      <PageHeading
        title="Azure Cosmos DB"
        description="Fully managed NoSQL database. This lab keeps one idempotency record per order."
        actions={
          <Button variant="primary" onClick={() => go({ name: "cosmos-create" })}>
            + Create
          </Button>
        }
      />
      <CommandBar>
        <Command label="+ Create" onClick={() => go({ name: "cosmos-create" })} />
        {refresh}
        <Command label="Delete" />
      </CommandBar>
      <DataTable
        variant="azure"
        label="Azure Cosmos DB accounts"
        rows={sim.cosmosAccounts}
        rowKey={(row) => row.name}
        filterPlaceholder="Filter for any field..."
        emptyTitle="No Azure Cosmos DB accounts to display"
        emptyBody={`Create an account for NoSQL, then add the ${IDEMPOTENCY_CONTAINER} container.`}
        emptyAction={
          <Button variant="primary" onClick={() => go({ name: "cosmos-create" })}>
            Create Azure Cosmos DB account
          </Button>
        }
        columns={[
          { header: "Name", text: (row) => row.name, cell: (row) => <RowLink onClick={() => go({ name: "cosmos-account", account: row.name, page: "overview" })}>{row.name}</RowLink> },
          { header: "Status", cell: () => <StatusIndicator tone="ok">Online</StatusIndicator> },
          { header: "API", cell: () => "NoSQL" },
          { header: "Capacity mode", cell: (row) => row.capacityMode },
          { header: "Location", cell: () => REGION_LABEL },
        ]}
      />
    </div>
  );
}

function CreateCosmosView({
  sim,
  go,
  onCreate,
}: {
  sim: SagaState;
  go: Go;
  onCreate: (input: { name: string; capacityMode: CosmosAccount["capacityMode"] }) => string | null;
}) {
  const tabs = useCreateTabs();
  const [name, setName] = useState("");
  const [capacityMode, setCapacityMode] = useState<CosmosAccount["capacityMode"]>("Serverless");
  const nameError = validateCosmosName(sim, name);
  return (
    <AzureCreateWizard
      title="Create Azure Cosmos DB Account - Azure Cosmos DB for NoSQL"
      breadcrumbs={[homeCrumb(go), cosmosCrumb(go), { label: "Create Azure Cosmos DB Account" }]}
      tabs={[
        { id: "basics", label: "Basics", enabled: true },
        { id: "global", label: "Global Distribution", enabled: false },
        { id: "networking", label: "Networking", enabled: false },
        { id: "backup", label: "Backup Policy", enabled: false },
        { id: "encryption", label: "Encryption", enabled: false },
        { id: "tags", label: "Tags", enabled: false },
        { id: "review", label: "Review + create", enabled: true },
      ]}
      tab={tabs.tab}
      onTab={tabs.onTab}
      valid={!nameError}
      onCreate={() => tabs.setSubmitError(onCreate({ name, capacityMode }))}
      onCancel={() => go({ name: "cosmos-list" })}
    >
      {tabs.tab === "basics" && (
        <>
          <ProjectDetails />
          <FormSection title="Instance Details">
            <Field id="cosmos-name" label="Account Name" description="3 to 44 lowercase letters, numbers and hyphens." error={name.trim() || tabs.visited ? nameError : null}>
              <TextInput id="cosmos-name" value={name} onChange={(event) => setName(event.target.value)} autoComplete="off" aria-invalid={Boolean(name.trim() && nameError) || undefined} />
            </Field>
            <RegionField id="cosmos-region" />
            <RadioCards
              legend="Capacity mode"
              name="capacity-mode"
              value={capacityMode}
              onChange={setCapacityMode}
              options={[
                { value: "Provisioned throughput", label: "Provisioned throughput", description: "Reserve RU/s for steady traffic." },
                { value: "Serverless", label: "Serverless", description: "Pay per request. A good fit for small, bursty idempotency writes." },
              ]}
            />
          </FormSection>
        </>
      )}
      {tabs.tab === "review" && (
        <>
          {nameError && <Alert kind="error">Basics &gt; Account Name: {nameError}</Alert>}
          {tabs.submitError && <Alert kind="error">{tabs.submitError}</Alert>}
          <ReviewSection
            title="Basics"
            items={[
              ["Subscription", SUBSCRIPTION],
              ["Resource group", RESOURCE_GROUP],
              ["Account name", name.trim() || "Not set"],
              ["API", "Azure Cosmos DB for NoSQL"],
              ["Location", REGION_LABEL],
              ["Capacity mode", capacityMode],
            ]}
          />
        </>
      )}
    </AzureCreateWizard>
  );
}

function CosmosAccountView({
  account,
  page,
  sim,
  go,
  apply,
  onNewContainer,
}: {
  account: CosmosAccount;
  page: CosmosPage;
  sim: SagaState;
  go: Go;
  apply: Apply;
  onNewContainer: () => void;
}) {
  const [selected, setSelected] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  return (
    <div>
      <ResourceHeader
        title={page === "data-explorer" ? `${account.name} | Data Explorer` : account.name}
        subtitle="Azure Cosmos DB account"
        icon={<TableGlyph width={20} height={20} />}
        crumbs={[homeCrumb(go), cosmosCrumb(go), { label: account.name }]}
      />
      {page === "overview" && (
        <>
          <CommandBar>
            <Command label="+ Add Container" onClick={onNewContainer} />
            <Command label="Data Explorer" onClick={() => go({ name: "cosmos-account", account: account.name, page: "data-explorer" })} />
            {refresh}
            <Command label="Delete account" />
          </CommandBar>
          <DetailsCard
            title="Essentials"
            items={[
              { label: "Resource group", value: RESOURCE_GROUP },
              { label: "Status", value: <StatusIndicator tone="ok">Online</StatusIndicator> },
              { label: "Subscription", value: SUBSCRIPTION },
              { label: "URI", value: cosmosEndpoint(account.name) },
              { label: "Capacity mode", value: account.capacityMode },
              { label: "Containers", value: account.containers.length },
            ]}
          />
        </>
      )}
      {page === "data-explorer" && (
        <>
          <CommandBar>
            <Command label="New container" onClick={onNewContainer} />
            <Command label="New database" />
            {refresh}
            <Command
              label="Delete container"
              onClick={
                selected.length
                  ? () => {
                      const [database, id] = selected[0]!.split("/");
                      setError(apply(deleteContainer(sim, account.name, database!, id!), `Container '${id}' was deleted.`));
                      setSelected([]);
                    }
                  : undefined
              }
            />
          </CommandBar>
          {error && (
            <div className="mb-4">
              <Alert kind="error">{error}</Alert>
            </div>
          )}
          <DataTable
            variant="azure"
            label="Containers"
            rows={account.containers}
            rowKey={(row) => `${row.database}/${row.id}`}
            selectable
            selected={selected}
            onSelect={setSelected}
            emptyTitle="No containers yet"
            emptyBody={`Choose New container. Create ${IDEMPOTENCY_CONTAINER} with partition key ${IDEMPOTENCY_PARTITION_KEY}.`}
            columns={[
              { header: "Database", cell: (row) => row.database },
              { header: "Container", cell: (row) => <span className="font-medium">{row.id}</span> },
              { header: "Partition key", cell: (row) => <span className="font-mono text-[12.5px]">{row.partitionKey}</span> },
              { header: "Items", cell: (row) => row.items.length },
            ]}
          />
          <p className="mt-2 text-[12.5px] text-[#536780]">A container&apos;s partition key can&apos;t be changed after creation. To fix one, delete the container and create it again.</p>
        </>
      )}
    </div>
  );
}

function ContainerDialog({ onClose, onCreate }: { onClose: () => void; onCreate: (input: { database: string; id: string; partitionKey: string }) => string | null }) {
  const [database, setDatabase] = useState("orders");
  const [id, setId] = useState("");
  const [partitionKey, setPartitionKey] = useState("");
  const [error, setError] = useState<string | null>(null);
  const create = () => setError(onCreate({ database, id, partitionKey }));
  return (
    <Modal title="New Container" onClose={onClose} side footer={<DialogFooter onClose={onClose} onCreate={create} label="OK" />}>
      {error && (
        <div className="mb-3">
          <Alert kind="error">{error}</Alert>
        </div>
      )}
      <div className="space-y-4">
        <Field id="database-id" label="Database id" description="Create new, or use an existing database id.">
          <TextInput id="database-id" value={database} onChange={(event) => setDatabase(event.target.value)} autoComplete="off" />
        </Field>
        <Field id="container-id" label="Container id">
          <TextInput id="container-id" value={id} onChange={(event) => setId(event.target.value)} autoComplete="off" />
        </Field>
        <Field id="partition-key" label="Partition key" description="A JSON path like /orderId. Items with the same value share a logical partition.">
          <TextInput id="partition-key" value={partitionKey} onChange={(event) => setPartitionKey(event.target.value)} placeholder="/orderId" autoComplete="off" />
        </Field>
      </div>
    </Modal>
  );
}
