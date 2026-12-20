import { dyn } from "../../labs/guide-text";
/**
 * Simulator for the Azure order saga lab.
 *
 * A Durable Functions orchestrator runs ReserveInventory, ChargePayment and
 * ShipOrder for each order. Cosmos DB keeps idempotency records, Service Bus
 * carries order requests, failures and completion events, and a Logic Apps
 * workflow handles the exception path. All actions are pure functions, and
 * time only moves when the learner starts an orchestration.
 */
import type { LabTask } from "@/lib/labs/project";
import type { ProjectResource } from "@/lib/labs/types";

/* ------------------------------------------------------------------------ */
/* Constants                                                                 */
/* ------------------------------------------------------------------------ */

export const SUBSCRIPTION = "Sandbox subscription";
export const SUBSCRIPTION_ID = "4f2a91c6-8d3e-4b7a-a1c5-6e0d2b9f7a13";
export const RESOURCE_GROUP = "rg-order-saga";
export const REGION = "eastus";
export const REGION_LABEL = "East US";

export const TASK_HUB = "OrderTaskHub";
export const ORCHESTRATOR = "OrderSagaOrchestrator";
export const GUARD_ACTIVITY = "CheckIdempotency";
export const IDEMPOTENCY_CONTAINER = "Idempotency";
export const IDEMPOTENCY_PARTITION_KEY = "/orderId";
export const REQUEST_QUEUE = "order-requests";
export const FAILURE_QUEUE = "order-failures";
export const EVENTS_TOPIC = "order-events";
export const SUBSCRIPTIONS = ["Notifications", "Audit"] as const;
export const LOGIC_APP_NAME = "order-exceptions";
export const DUPLICATE_WINDOW_MINUTES = 10;
export const ORDER_AMOUNT = "$49.00";
export const ORDER_SKU = "SKU-42";

export const FORWARD_STEPS: ActivityName[] = ["ReserveInventory", "ChargePayment", "ShipOrder"];
export const ACTIVITIES: ActivityName[] = ["ReserveInventory", "ChargePayment", "ShipOrder", "ReleaseInventory", "RefundPayment"];

/** Names owned by other tenants in the global Azure namespaces. */
export const TAKEN_FUNCTION_APP_NAMES = ["orders", "order-saga", "func-orders", "functions"];
export const TAKEN_COSMOS_NAMES = ["orders", "cosmos-orders", "saga-db"];
export const TAKEN_NAMESPACE_NAMES = ["orders-bus", "order-saga", "servicebus"];

export const SCENARIOS: Array<{ id: Scenario; label: string; description: string; expected: string }> = [
  {
    id: "happy",
    label: "Happy path",
    description: "Stock is available, the card is approved and the carrier confirms the shipment.",
    expected: "Completed: one charge and one shipment.",
  },
  {
    id: "out-of-stock",
    label: "Out of stock",
    description: "ReserveInventory fails because SKU-42 has no units left.",
    expected: "No reservation and no charge.",
  },
  {
    id: "payment-declined",
    label: "Payment declined",
    description: "Stock is reserved, then the card is declined.",
    expected: "No charge, and ReleaseInventory frees the reserved units.",
  },
  {
    id: "shipping-timeout",
    label: "Shipping timeout",
    description: "The carrier never confirms, so the 30-second shipping deadline passes.",
    expected: "RefundPayment, then ReleaseInventory, and one Logic Apps run for the failure message.",
  },
  {
    id: "duplicate-order",
    label: "Duplicate order",
    description: "The order API retries and sends the same order twice.",
    expected: "Exactly one charge for the order.",
  },
];

/* ------------------------------------------------------------------------ */
/* Types                                                                     */
/* ------------------------------------------------------------------------ */

export type SimResult = { ok: true; state: SagaState } | { ok: false; error: string };

export type HostingPlan = "Flex Consumption" | "Consumption" | "Functions Premium" | "App Service";
export type RuntimeStack = ".NET 8 (isolated)" | "Node.js 20" | "Python 3.11";
export type ActivityName = "ReserveInventory" | "ChargePayment" | "ShipOrder" | "ReleaseInventory" | "RefundPayment";
export type Scenario = "happy" | "out-of-stock" | "payment-declined" | "shipping-timeout" | "duplicate-order";
export type CompensationPlan =
  | "none"
  | "ReleaseInventory"
  | "RefundPayment"
  | "RefundPayment,ReleaseInventory"
  | "ReleaseInventory,RefundPayment";
export type InstanceIdSource = "random" | "orderId";
export type ServiceBusTier = "Basic" | "Standard" | "Premium";
export type LogicAppPlan = "Consumption" | "Standard";
export type TriggerMode = "peek-lock" | "auto-complete";
export type RunAfter = "Succeeded" | "Failed" | "Skipped" | "TimedOut";
export type RuntimeStatus = "Completed" | "Failed" | "Running";

export interface DurableConfig {
  taskHub: string;
  storageProvider: "Azure Storage";
  steps: ActivityName[];
  deployedAt: string;
}

export interface IdempotencyConfig {
  instanceIdSource: InstanceIdSource;
  guardActivity: boolean;
  /** "account/database/container" */
  container: string;
  configuredAt: string;
}

export interface ErrorHandlingConfig {
  maxAttempts: number;
  firstRetrySeconds: number;
  backoffCoefficient: number;
  shippingTimeoutSeconds: number;
  onPaymentDeclined: CompensationPlan;
  onShippingTimeout: CompensationPlan;
  /** "namespace/queue" */
  failureQueue: string;
  savedAt: string;
}

export interface HistoryEvent {
  seq: number;
  /** Seconds since the instance started. */
  at: number;
  eventType:
    | "ExecutionStarted"
    | "TaskScheduled"
    | "TaskCompleted"
    | "TaskFailed"
    | "TimerCreated"
    | "TimerFired"
    | "MessageSent"
    | "ExecutionCompleted"
    | "ExecutionFailed";
  name: string;
  detail: string;
}

export interface Ledger {
  inventory: "Not reserved" | "Reserved" | "Released" | "Shipped";
  payment: "Not charged" | "Charged" | "Refunded";
  charges: number;
  refunds: number;
  shipment: "Not shipped" | "Shipped" | "Timed out";
}

export interface OrchestrationInstance {
  instanceId: string;
  orderId: string;
  scenario: Scenario;
  runId: string;
  status: RuntimeStatus;
  output: string;
  createdAt: string;
  history: HistoryEvent[];
  ledger: Ledger;
  compensations: ActivityName[];
}

export interface FunctionApp {
  name: string;
  plan: HostingPlan;
  runtime: RuntimeStack;
  storageAccount: string;
  createdAt: string;
  durable: DurableConfig | null;
  idempotency: IdempotencyConfig | null;
  errorHandling: ErrorHandlingConfig | null;
  instances: OrchestrationInstance[];
}

export interface CosmosContainer {
  database: string;
  id: string;
  partitionKey: string;
  items: Array<{ id: string; orderId: string; status: string }>;
  createdAt: string;
}

export interface CosmosAccount {
  name: string;
  capacityMode: "Serverless" | "Provisioned throughput";
  createdAt: string;
  containers: CosmosContainer[];
}

export interface QueueMessage {
  messageId: string;
  sequenceNumber: number;
  label: string;
  orderId: string;
  body: string;
  enqueuedAt: string;
}

export interface Queue {
  name: string;
  maxDeliveryCount: number;
  duplicateDetection: boolean;
  duplicateWindowMinutes: number;
  deadLetterOnExpiration: boolean;
  messages: QueueMessage[];
  deadLetter: QueueMessage[];
  seenMessageIds: string[];
  createdAt: string;
}

export interface TopicSubscription {
  name: string;
  maxDeliveryCount: number;
  deadLetterOnExpiration: boolean;
  messages: QueueMessage[];
  peekedLabels: string[];
  createdAt: string;
}

export interface Topic {
  name: string;
  duplicateDetection: boolean;
  duplicateWindowMinutes: number;
  subscriptions: TopicSubscription[];
  seenMessageIds: string[];
  droppedDuplicates: number;
  createdAt: string;
}

export interface ServiceBusNamespace {
  name: string;
  tier: ServiceBusTier;
  createdAt: string;
  queues: Queue[];
  topics: Topic[];
}

export interface WorkflowDefinition {
  /** "namespace/queue", or "" when no trigger is set. */
  triggerQueue: string;
  triggerMode: TriggerMode;
  compensationScope: boolean;
  runAfter: RunAfter[];
  savedAt: string | null;
}

export interface LogicAppRun {
  id: string;
  orderId: string;
  status: "Succeeded" | "Failed";
  startedAt: string;
  trigger: string;
  actions: string[];
}

export interface LogicApp {
  name: string;
  plan: LogicAppPlan;
  state: "Enabled" | "Disabled";
  createdAt: string;
  workflow: WorkflowDefinition;
  runs: LogicAppRun[];
}

export interface ScenarioRun {
  id: string;
  scenario: Scenario;
  orderId: string;
  instanceIds: string[];
  charges: number;
  matched: boolean;
  verdict: string;
  notes: string[];
  idempotencyOn: boolean;
  startedAt: string;
}

export interface SagaState {
  functionApps: FunctionApp[];
  cosmosAccounts: CosmosAccount[];
  namespaces: ServiceBusNamespace[];
  logicApps: LogicApp[];
  runs: ScenarioRun[];
  errorPathValidated: boolean;
  counter: number;
}

export function createInitialSagaState(): SagaState {
  return {
    functionApps: [],
    cosmosAccounts: [],
    namespaces: [],
    logicApps: [],
    runs: [],
    errorPathValidated: false,
    counter: 0,
  };
}

/* ------------------------------------------------------------------------ */
/* Helpers                                                                   */
/* ------------------------------------------------------------------------ */

const fail = (error: string): SimResult => ({ ok: false, error });
const ok = (state: SagaState): SimResult => ({ ok: true, state });

function hash(text: string): number {
  let value = 2166136261;
  for (const char of text) {
    value ^= char.charCodeAt(0);
    value = Math.imul(value, 16777619) >>> 0;
  }
  return value >>> 0;
}

const hex = (value: number, length: number) => value.toString(16).padStart(length, "0").slice(-length);

/** A deterministic GUID-shaped ID. */
export function fakeGuid(seed: string): string {
  const a = hash(seed);
  const b = hash(`${seed}:b`);
  const c = hash(`${seed}:c`);
  return `${hex(a, 8)}-${hex(b, 4)}-4${hex(b >>> 16, 3)}-a${hex(c, 3)}-${hex(c >>> 8, 6)}${hex(a >>> 4, 6)}`;
}

export function nextOrderId(state: SagaState): string {
  return `ORD-${1001 + state.counter}`;
}

export const functionAppHost = (name: string) => `${name}.azurewebsites.net`;
export const namespaceHost = (name: string) => `${name}.servicebus.windows.net`;
export const cosmosEndpoint = (name: string) => `https://${name}.documents.azure.com:443/`;

export function storageAccountFor(appName: string): string {
  const cleaned = appName.toLowerCase().replace(/[^a-z0-9]/g, "");
  return `st${cleaned}`.slice(0, 20) + hex(hash(appName), 4);
}

export function findFunctionApp(state: SagaState, name: string) {
  return state.functionApps.find((app) => app.name === name);
}
export function findCosmosAccount(state: SagaState, name: string) {
  return state.cosmosAccounts.find((account) => account.name === name);
}
export function findNamespace(state: SagaState, name: string) {
  return state.namespaces.find((namespace) => namespace.name === name);
}
export function findQueue(namespace: ServiceBusNamespace | undefined, name: string) {
  return namespace?.queues.find((queue) => queue.name === name);
}
export function findTopic(namespace: ServiceBusNamespace | undefined, name: string) {
  return namespace?.topics.find((topic) => topic.name === name);
}
export function findSubscription(topic: Topic | undefined, name: string) {
  return topic?.subscriptions.find((subscription) => subscription.name === name);
}
export function findLogicApp(state: SagaState, name: string) {
  return state.logicApps.find((app) => app.name === name);
}
export function findInstance(app: FunctionApp | undefined, instanceId: string) {
  return app?.instances.find((instance) => instance.instanceId === instanceId);
}

/** Every Cosmos container as "account/database/container". */
export function containerRefs(state: SagaState): string[] {
  return state.cosmosAccounts.flatMap((account) =>
    account.containers.map((container) => `${account.name}/${container.database}/${container.id}`),
  );
}

export function findContainerRef(state: SagaState, ref: string) {
  const [accountName, database, id] = ref.split("/");
  const account = findCosmosAccount(state, accountName ?? "");
  const container = account?.containers.find((item) => item.database === database && item.id === id);
  return { account, container };
}

/** Every queue as "namespace/queue". */
export function queueRefs(state: SagaState): string[] {
  return state.namespaces.flatMap((namespace) => namespace.queues.map((queue) => `${namespace.name}/${queue.name}`));
}

export function findQueueRef(state: SagaState, ref: string) {
  const [namespaceName, queueName] = ref.split("/");
  const namespace = findNamespace(state, namespaceName ?? "");
  return { namespace, queue: findQueue(namespace, queueName ?? "") };
}

/** The function app the lab is built on: the first one with a deployed orchestrator, or the first one. */
export function labFunctionApp(state: SagaState): FunctionApp | undefined {
  return state.functionApps.find((app) => app.durable) ?? state.functionApps[0];
}

/** The Standard (or Premium) namespace holding the order-events topic, if any. */
export function eventsNamespace(state: SagaState): ServiceBusNamespace | undefined {
  return state.namespaces.find((namespace) => namespace.tier !== "Basic" && findTopic(namespace, EVENTS_TOPIC));
}

function requestQueue(state: SagaState): Queue | undefined {
  for (const namespace of state.namespaces) {
    const queue = findQueue(namespace, REQUEST_QUEUE);
    if (queue) return queue;
  }
  return undefined;
}

function updateApp(state: SagaState, name: string, change: (app: FunctionApp) => FunctionApp): SagaState {
  return { ...state, functionApps: state.functionApps.map((app) => (app.name === name ? change(app) : app)) };
}

function updateNamespace(state: SagaState, name: string, change: (namespace: ServiceBusNamespace) => ServiceBusNamespace): SagaState {
  return { ...state, namespaces: state.namespaces.map((namespace) => (namespace.name === name ? change(namespace) : namespace)) };
}

function updateCosmos(state: SagaState, name: string, change: (account: CosmosAccount) => CosmosAccount): SagaState {
  return { ...state, cosmosAccounts: state.cosmosAccounts.map((account) => (account.name === name ? change(account) : account)) };
}

function updateLogicApp(state: SagaState, name: string, change: (app: LogicApp) => LogicApp): SagaState {
  return { ...state, logicApps: state.logicApps.map((app) => (app.name === name ? change(app) : app)) };
}

/* ------------------------------------------------------------------------ */
/* Function App                                                              */
/* ------------------------------------------------------------------------ */

export function validateFunctionAppName(state: SagaState, raw: string): string | null {
  const name = raw.trim();
  if (!name) return "Enter a name for the function app.";
  if (name.length < 2 || name.length > 60) return "The name must be 2 to 60 characters long.";
  if (!/^[a-zA-Z0-9-]+$/.test(name)) return "Use only letters, numbers and hyphens.";
  if (name.startsWith("-") || name.endsWith("-")) return "The name can't start or end with a hyphen.";
  const lower = name.toLowerCase();
  if (state.functionApps.some((app) => app.name.toLowerCase() === lower)) {
    return `You already have a function app named ${name}.`;
  }
  if (TAKEN_FUNCTION_APP_NAMES.includes(lower)) {
    return `${functionAppHost(lower)} is already taken by another customer. Function app names become a public host name, so they must be unique across Azure. Try adding your initials, like func-orders-jd.`;
  }
  return null;
}

export function validateHostingPlan(plan: HostingPlan): string | null {
  if (plan === "Consumption" || plan === "Flex Consumption") return null;
  return `${plan} keeps instances warm and bills per hour. For this lab, choose Flex Consumption or Consumption: you pay per execution and the orchestrator scales to zero between orders.`;
}

export function createFunctionApp(
  state: SagaState,
  input: { name: string; plan: HostingPlan; runtime: RuntimeStack },
  now: string,
): SimResult {
  const name = input.name.trim();
  const error = validateFunctionAppName(state, name) ?? validateHostingPlan(input.plan);
  if (error) return fail(error);
  const app: FunctionApp = {
    name,
    plan: input.plan,
    runtime: input.runtime,
    storageAccount: storageAccountFor(name),
    createdAt: now,
    durable: null,
    idempotency: null,
    errorHandling: null,
    instances: [],
  };
  return ok({ ...state, functionApps: [...state.functionApps, app] });
}

export function validateTaskHub(raw: string): string | null {
  const hub = raw.trim();
  if (!hub) return "Enter a task hub name.";
  if (!/^[a-zA-Z][a-zA-Z0-9]{2,44}$/.test(hub)) {
    return "Task hub names must start with a letter, contain only letters and numbers, and be 3 to 45 characters long.";
  }
  if (hub !== TASK_HUB) {
    return `Name the task hub ${TASK_HUB}. Its history and instance tables are named after the hub, which makes this order saga easy to find in storage.`;
  }
  return null;
}

export function validateSteps(steps: Array<ActivityName | "">): string | null {
  if (steps.length !== 3 || steps.some((step) => !step)) return "Choose an activity for each of the three orchestrator steps.";
  const compensation = steps.find((step) => step === "ReleaseInventory" || step === "RefundPayment");
  if (compensation) {
    return `${compensation} is a compensating activity. It only runs when a later step fails, so it doesn't belong in the forward path.`;
  }
  if (new Set(steps).size !== 3) return "Each forward activity should run once. Use ReserveInventory, ChargePayment and ShipOrder.";
  if (steps[0] !== "ReserveInventory") {
    return "Reserve the stock first. If you charge or ship before the reservation succeeds, an out-of-stock order would already have taken the customer's money.";
  }
  if (steps[1] !== "ChargePayment") {
    return "Charge the payment before shipping. Shipping is the hardest step to undo, so it should run last, after the money is secured.";
  }
  return null;
}

export function deployOrchestrator(
  state: SagaState,
  appName: string,
  input: { taskHub: string; steps: Array<ActivityName | ""> },
  now: string,
): SimResult {
  const app = findFunctionApp(state, appName);
  if (!app) return fail(`Function app ${appName} was not found.`);
  const error = validateTaskHub(input.taskHub) ?? validateSteps(input.steps);
  if (error) return fail(error);
  const durable: DurableConfig = {
    taskHub: input.taskHub.trim(),
    storageProvider: "Azure Storage",
    steps: input.steps as ActivityName[],
    deployedAt: now,
  };
  return ok(updateApp(state, appName, (current) => ({ ...current, durable })));
}

/** The functions the app shows on its Functions page. */
export function functionsOf(app: FunctionApp): Array<{ name: string; trigger: string }> {
  if (!app.durable) return [];
  const list = [
    { name: "OrderStarter", trigger: "HTTP (and Service Bus queue order-requests when it exists)" },
    { name: ORCHESTRATOR, trigger: "Orchestration" },
    ...ACTIVITIES.map((name) => ({ name, trigger: "Activity" })),
    { name: "PublishOrderEvent", trigger: "Activity" },
  ];
  if (app.idempotency?.guardActivity) list.splice(2, 0, { name: GUARD_ACTIVITY, trigger: "Activity" });
  return list;
}

/* ------------------------------------------------------------------------ */
/* Cosmos DB                                                                 */
/* ------------------------------------------------------------------------ */

export function validateCosmosName(state: SagaState, raw: string): string | null {
  const name = raw.trim();
  if (!name) return "Enter an account name.";
  if (!/^[a-z0-9][a-z0-9-]{1,42}[a-z0-9]$/.test(name)) {
    return "Use 3 to 44 lowercase letters, numbers and hyphens. The name can't start or end with a hyphen.";
  }
  if (state.cosmosAccounts.some((account) => account.name === name)) return `You already have an account named ${name}.`;
  if (TAKEN_COSMOS_NAMES.includes(name)) {
    return `${name}.documents.azure.com is already taken. Cosmos DB account names must be unique across Azure.`;
  }
  return null;
}

export function createCosmosAccount(
  state: SagaState,
  input: { name: string; capacityMode: CosmosAccount["capacityMode"] },
  now: string,
): SimResult {
  const name = input.name.trim();
  const error = validateCosmosName(state, name);
  if (error) return fail(error);
  const account: CosmosAccount = { name, capacityMode: input.capacityMode, createdAt: now, containers: [] };
  return ok({ ...state, cosmosAccounts: [...state.cosmosAccounts, account] });
}

export function validateContainer(account: CosmosAccount | undefined, input: { database: string; id: string; partitionKey: string }): string | null {
  const database = input.database.trim();
  const id = input.id.trim();
  const key = input.partitionKey.trim();
  if (!database) return "Enter a database id.";
  if (!id) return "Enter a container id.";
  if (/[/\\#?]/.test(database) || /[/\\#?]/.test(id)) return "Ids can't contain /, \\, # or ?.";
  if (account?.containers.some((container) => container.database === database && container.id === id)) {
    return `Container ${id} already exists in ${database}.`;
  }
  if (!key) return "Enter a partition key path, like /orderId.";
  if (!key.startsWith("/") || key.length < 2) return "A partition key is a JSON path that starts with a slash, like /orderId.";
  return null;
}

export function addContainer(
  state: SagaState,
  accountName: string,
  input: { database: string; id: string; partitionKey: string },
  now: string,
): SimResult {
  const account = findCosmosAccount(state, accountName);
  if (!account) return fail(`Cosmos DB account ${accountName} was not found.`);
  const error = validateContainer(account, input);
  if (error) return fail(error);
  const container: CosmosContainer = {
    database: input.database.trim(),
    id: input.id.trim(),
    partitionKey: input.partitionKey.trim(),
    items: [],
    createdAt: now,
  };
  return ok(updateCosmos(state, accountName, (current) => ({ ...current, containers: [...current.containers, container] })));
}

export function deleteContainer(state: SagaState, accountName: string, database: string, id: string): SimResult {
  const account = findCosmosAccount(state, accountName);
  if (!account?.containers.some((container) => container.database === database && container.id === id)) {
    return fail(`Container ${id} was not found.`);
  }
  const next = updateCosmos(state, accountName, (current) => ({
    ...current,
    containers: current.containers.filter((container) => !(container.database === database && container.id === id)),
  }));
  return ok(next);
}

/* ------------------------------------------------------------------------ */
/* Service Bus                                                               */
/* ------------------------------------------------------------------------ */

export function validateNamespaceName(state: SagaState, raw: string): string | null {
  const name = raw.trim();
  if (!name) return "Enter a namespace name.";
  if (name.length < 6 || name.length > 50) return "The namespace name must be 6 to 50 characters long.";
  if (!/^[a-zA-Z][a-zA-Z0-9-]*[a-zA-Z0-9]$/.test(name)) {
    return "Start with a letter, end with a letter or number, and use only letters, numbers and hyphens.";
  }
  const lower = name.toLowerCase();
  if (state.namespaces.some((namespace) => namespace.name.toLowerCase() === lower)) return `You already have a namespace named ${name}.`;
  if (TAKEN_NAMESPACE_NAMES.includes(lower)) {
    return `${namespaceHost(lower)} is already taken. Namespace names must be unique across Azure.`;
  }
  return null;
}

export function createNamespace(state: SagaState, input: { name: string; tier: ServiceBusTier }, now: string): SimResult {
  const name = input.name.trim();
  const error = validateNamespaceName(state, name);
  if (error) return fail(error);
  if (input.tier === "Premium") return fail("Premium uses dedicated messaging units and isn't part of this lab. Choose Standard.");
  const namespace: ServiceBusNamespace = { name, tier: input.tier, createdAt: now, queues: [], topics: [] };
  return ok({ ...state, namespaces: [...state.namespaces, namespace] });
}

export function validateEntityName(raw: string, kind: "queue" | "topic" | "subscription"): string | null {
  const name = raw.trim();
  if (!name) return `Enter a ${kind} name.`;
  const max = kind === "subscription" ? 50 : 260;
  if (name.length > max) return `The ${kind} name can be at most ${max} characters.`;
  if (!/^[a-zA-Z0-9][a-zA-Z0-9._-]*$/.test(name)) return "Start with a letter or number and use only letters, numbers, periods, hyphens and underscores.";
  return null;
}

function validateDuplicateWindow(tier: ServiceBusTier, enabled: boolean, minutes: number): string | null {
  if (!enabled) return null;
  if (tier === "Basic") {
    return "Duplicate detection needs the Standard or Premium tier. Basic namespaces can't remember message IDs, so create a Standard namespace.";
  }
  if (!Number.isInteger(minutes) || minutes < 1 || minutes > 10080) {
    return "The duplicate detection window must be a whole number of minutes from 1 to 10080 (7 days).";
  }
  return null;
}

export interface QueueInput {
  name: string;
  maxDeliveryCount: number;
  duplicateDetection: boolean;
  duplicateWindowMinutes: number;
  deadLetterOnExpiration: boolean;
}

export function createQueue(state: SagaState, namespaceName: string, input: QueueInput, now: string): SimResult {
  const namespace = findNamespace(state, namespaceName);
  if (!namespace) return fail(`Namespace ${namespaceName} was not found.`);
  const name = input.name.trim();
  const error =
    validateEntityName(name, "queue") ??
    (findQueue(namespace, name) || findTopic(namespace, name) ? `An entity named ${name} already exists in ${namespace.name}.` : null) ??
    (!Number.isInteger(input.maxDeliveryCount) || input.maxDeliveryCount < 1 || input.maxDeliveryCount > 2000
      ? "Max delivery count must be a whole number from 1 to 2000."
      : null) ??
    validateDuplicateWindow(namespace.tier, input.duplicateDetection, input.duplicateWindowMinutes);
  if (error) return fail(error);
  const queue: Queue = {
    name,
    maxDeliveryCount: input.maxDeliveryCount,
    duplicateDetection: input.duplicateDetection,
    duplicateWindowMinutes: input.duplicateDetection ? input.duplicateWindowMinutes : 0,
    deadLetterOnExpiration: input.deadLetterOnExpiration,
    messages: [],
    deadLetter: [],
    seenMessageIds: [],
    createdAt: now,
  };
  return ok(updateNamespace(state, namespaceName, (current) => ({ ...current, queues: [...current.queues, queue] })));
}

export function deleteQueue(state: SagaState, namespaceName: string, queueName: string): SimResult {
  const namespace = findNamespace(state, namespaceName);
  if (!findQueue(namespace, queueName)) return fail(`Queue ${queueName} was not found.`);
  return ok(updateNamespace(state, namespaceName, (current) => ({ ...current, queues: current.queues.filter((queue) => queue.name !== queueName) })));
}

export function createTopic(
  state: SagaState,
  namespaceName: string,
  input: { name: string; duplicateDetection: boolean; duplicateWindowMinutes: number },
  now: string,
): SimResult {
  const namespace = findNamespace(state, namespaceName);
  if (!namespace) return fail(`Namespace ${namespaceName} was not found.`);
  if (namespace.tier === "Basic") {
    return fail("Topics need the Standard or Premium tier. Basic namespaces only support queues, so create a Standard namespace for order events.");
  }
  const name = input.name.trim();
  const error =
    validateEntityName(name, "topic") ??
    (findQueue(namespace, name) || findTopic(namespace, name) ? `An entity named ${name} already exists in ${namespace.name}.` : null) ??
    validateDuplicateWindow(namespace.tier, input.duplicateDetection, input.duplicateWindowMinutes);
  if (error) return fail(error);
  const topic: Topic = {
    name,
    duplicateDetection: input.duplicateDetection,
    duplicateWindowMinutes: input.duplicateDetection ? input.duplicateWindowMinutes : 0,
    subscriptions: [],
    seenMessageIds: [],
    droppedDuplicates: 0,
    createdAt: now,
  };
  return ok(updateNamespace(state, namespaceName, (current) => ({ ...current, topics: [...current.topics, topic] })));
}

export function deleteTopic(state: SagaState, namespaceName: string, topicName: string): SimResult {
  const namespace = findNamespace(state, namespaceName);
  if (!findTopic(namespace, topicName)) return fail(`Topic ${topicName} was not found.`);
  return ok(updateNamespace(state, namespaceName, (current) => ({ ...current, topics: current.topics.filter((topic) => topic.name !== topicName) })));
}

export function createSubscription(
  state: SagaState,
  namespaceName: string,
  topicName: string,
  input: { name: string; maxDeliveryCount: number; deadLetterOnExpiration: boolean },
  now: string,
): SimResult {
  const namespace = findNamespace(state, namespaceName);
  const topic = findTopic(namespace, topicName);
  if (!topic) return fail(`Topic ${topicName} was not found.`);
  const name = input.name.trim();
  const error =
    validateEntityName(name, "subscription") ??
    (findSubscription(topic, name) ? `Subscription ${name} already exists on ${topic.name}.` : null) ??
    (!Number.isInteger(input.maxDeliveryCount) || input.maxDeliveryCount < 1 || input.maxDeliveryCount > 2000
      ? "Max delivery count must be a whole number from 1 to 2000."
      : null);
  if (error) return fail(error);
  const subscription: TopicSubscription = {
    name,
    maxDeliveryCount: input.maxDeliveryCount,
    deadLetterOnExpiration: input.deadLetterOnExpiration,
    messages: [],
    peekedLabels: [],
    createdAt: now,
  };
  return ok(
    updateNamespace(state, namespaceName, (current) => ({
      ...current,
      topics: current.topics.map((item) => (item.name === topicName ? { ...item, subscriptions: [...item.subscriptions, subscription] } : item)),
    })),
  );
}

/** Service Bus Explorer "Peek from start": reads messages without locking or removing them. */
export function peekSubscription(state: SagaState, namespaceName: string, topicName: string, subscriptionName: string): SimResult {
  const namespace = findNamespace(state, namespaceName);
  const subscription = findSubscription(findTopic(namespace, topicName), subscriptionName);
  if (!subscription) return fail(`Subscription ${subscriptionName} was not found.`);
  const labels = [...new Set(subscription.messages.map((message) => message.label))];
  return ok(
    updateNamespace(state, namespaceName, (current) => ({
      ...current,
      topics: current.topics.map((topic) =>
        topic.name === topicName
          ? {
              ...topic,
              subscriptions: topic.subscriptions.map((item) => (item.name === subscriptionName ? { ...item, peekedLabels: labels } : item)),
            }
          : topic,
      ),
    })),
  );
}

/* ------------------------------------------------------------------------ */
/* Idempotency and error handling                                            */
/* ------------------------------------------------------------------------ */

export function validateIdempotency(
  state: SagaState,
  app: FunctionApp | undefined,
  input: { instanceIdSource: InstanceIdSource; guardActivity: boolean; container: string },
): string | null {
  if (!app?.durable) return "Deploy the orchestrator first. Idempotency settings are part of the orchestrator code.";
  if (!input.container) {
    return `Create the ${IDEMPOTENCY_CONTAINER} container in Cosmos DB first, with partition key ${IDEMPOTENCY_PARTITION_KEY}, then choose it here.`;
  }
  const { container } = findContainerRef(state, input.container);
  if (!container) return "The selected container no longer exists. Choose another container.";
  if (container.id !== IDEMPOTENCY_CONTAINER) {
    return `Use a dedicated container named ${IDEMPOTENCY_CONTAINER} for idempotency records, so they don't mix with order documents.`;
  }
  if (container.partitionKey !== IDEMPOTENCY_PARTITION_KEY) {
    return `The ${container.id} container is partitioned on ${container.partitionKey}. Recreate it with ${IDEMPOTENCY_PARTITION_KEY}, so each order's record lives in one logical partition and the conditional create checks the same key every time.`;
  }
  if (input.instanceIdSource !== "orderId") {
    return "A random instance ID gives every retried request a brand-new orchestration. Use the orderId as the instance ID, so a second start finds the first instance instead of creating another.";
  }
  if (!input.guardActivity) {
    return `The instance ID alone doesn't protect activities that replay or retry. Add the ${GUARD_ACTIVITY} guard activity, so ChargePayment only runs after a conditional create of the order's record succeeds.`;
  }
  return null;
}

export function configureIdempotency(
  state: SagaState,
  appName: string,
  input: { instanceIdSource: InstanceIdSource; guardActivity: boolean; container: string },
  now: string,
): SimResult {
  const app = findFunctionApp(state, appName);
  if (!app) return fail(`Function app ${appName} was not found.`);
  const error = validateIdempotency(state, app, input);
  if (error) return fail(error);
  const idempotency: IdempotencyConfig = { ...input, configuredAt: now };
  return ok(updateApp(state, appName, (current) => ({ ...current, idempotency })));
}

export type ErrorHandlingInput = Omit<ErrorHandlingConfig, "savedAt">;

export const DEFAULT_ERROR_HANDLING: ErrorHandlingInput = {
  maxAttempts: 1,
  firstRetrySeconds: 5,
  backoffCoefficient: 1,
  shippingTimeoutSeconds: 300,
  onPaymentDeclined: "none",
  onShippingTimeout: "none",
  failureQueue: "",
};

/** Field-level checks for the retry policy and compensation form. */
export function errorHandlingFieldErrors(state: SagaState, input: ErrorHandlingInput): Partial<Record<keyof ErrorHandlingInput, string>> {
  const errors: Partial<Record<keyof ErrorHandlingInput, string>> = {};
  if (!Number.isInteger(input.maxAttempts) || input.maxAttempts < 1 || input.maxAttempts > 10) {
    errors.maxAttempts = "Max number of attempts must be a whole number from 1 to 10.";
  } else if (input.maxAttempts !== 3) {
    errors.maxAttempts =
      input.maxAttempts < 3
        ? "With fewer than 3 attempts, one transient carrier blip fails the order. Use 3 attempts."
        : "More than 3 attempts holds the order for a long time and hammers a struggling service. Use 3 attempts.";
  }
  if (!Number.isFinite(input.firstRetrySeconds) || input.firstRetrySeconds <= 0) {
    errors.firstRetrySeconds = "First retry interval must be greater than 0 seconds.";
  } else if (input.firstRetrySeconds !== 1) {
    errors.firstRetrySeconds = "Use a 1-second first retry interval, so a quick transient error is retried right away.";
  }
  if (!Number.isFinite(input.backoffCoefficient) || input.backoffCoefficient < 1) {
    errors.backoffCoefficient = "The backoff coefficient must be 1 or more.";
  } else if (input.backoffCoefficient !== 2) {
    errors.backoffCoefficient = "A coefficient of 1 retries at a fixed interval. Use 2, so the waits grow to 1 s, then 2 s, and give the service time to recover.";
  }
  if (!Number.isInteger(input.shippingTimeoutSeconds) || input.shippingTimeoutSeconds < 1 || input.shippingTimeoutSeconds > 3600) {
    errors.shippingTimeoutSeconds = "The shipping timer must be a whole number of seconds from 1 to 3600.";
  } else if (input.shippingTimeoutSeconds !== 30) {
    errors.shippingTimeoutSeconds = "Set the durable timer to 30 seconds. That is the carrier's confirmation deadline in this lab.";
  }
  if (input.onPaymentDeclined === "none") {
    errors.onPaymentDeclined = "Stock was already reserved when the card is declined. Without ReleaseInventory those units stay locked forever.";
  } else if (input.onPaymentDeclined !== "ReleaseInventory") {
    errors.onPaymentDeclined = "The charge failed, so there is no payment to refund. Only run ReleaseInventory.";
  }
  if (input.onShippingTimeout === "ReleaseInventory,RefundPayment") {
    errors.onShippingTimeout = "Compensate in the reverse order of the forward steps. ChargePayment ran after ReserveInventory, so RefundPayment runs first.";
  } else if (input.onShippingTimeout !== "RefundPayment,ReleaseInventory") {
    errors.onShippingTimeout = "Both earlier steps succeeded before shipping timed out, so both must be undone: RefundPayment, then ReleaseInventory.";
  }
  if (!input.failureQueue) {
    errors.failureQueue = `Create the ${FAILURE_QUEUE} queue in Service Bus first, then choose it here.`;
  } else {
    const { queue } = findQueueRef(state, input.failureQueue);
    if (!queue) errors.failureQueue = "The selected queue no longer exists.";
    else if (queue.name !== FAILURE_QUEUE) errors.failureQueue = `Send failures to the ${FAILURE_QUEUE} queue. The exception workflow is triggered by that queue.`;
    else if (!queue.deadLetterOnExpiration) {
      errors.failureQueue = `${FAILURE_QUEUE} has dead-lettering on message expiration turned off, so expired failure messages would be lost. Recreate it with dead-lettering turned on.`;
    }
  }
  return errors;
}

export function saveErrorHandling(state: SagaState, appName: string, input: ErrorHandlingInput, now: string): SimResult {
  const app = findFunctionApp(state, appName);
  if (!app) return fail(`Function app ${appName} was not found.`);
  if (!app.durable) return fail("Deploy the orchestrator first. Retry policies and compensation are part of the orchestrator code.");
  const errors = Object.values(errorHandlingFieldErrors(state, input));
  if (errors.length) return fail(errors[0]!);
  const errorHandling: ErrorHandlingConfig = { ...input, savedAt: now };
  return ok(updateApp(state, appName, (current) => ({ ...current, errorHandling })));
}

/* ------------------------------------------------------------------------ */
/* Logic Apps                                                                */
/* ------------------------------------------------------------------------ */

export function validateLogicAppName(state: SagaState, raw: string): string | null {
  const name = raw.trim();
  if (!name) return "Enter a logic app name.";
  if (name.length > 80) return "The name can be at most 80 characters.";
  if (!/^[a-zA-Z0-9][a-zA-Z0-9_.()-]*$/.test(name)) return "Use letters, numbers, hyphens, underscores, periods and parentheses.";
  if (state.logicApps.some((app) => app.name.toLowerCase() === name.toLowerCase())) return `A logic app named ${name} already exists in ${RESOURCE_GROUP}.`;
  return null;
}

export function validateLogicAppPlan(plan: LogicAppPlan): string | null {
  if (plan === "Standard") {
    return "Standard is a single-tenant plan billed per hour for many workflows. Use Consumption for order-exceptions: it is billed per action and only runs when a failure arrives.";
  }
  return null;
}

export function createLogicApp(state: SagaState, input: { name: string; plan: LogicAppPlan }, now: string): SimResult {
  const name = input.name.trim();
  const error = validateLogicAppName(state, name) ?? validateLogicAppPlan(input.plan);
  if (error) return fail(error);
  const app: LogicApp = {
    name,
    plan: input.plan,
    state: "Enabled",
    createdAt: now,
    workflow: { triggerQueue: "", triggerMode: "peek-lock", compensationScope: false, runAfter: [], savedAt: null },
    runs: [],
  };
  return ok({ ...state, logicApps: [...state.logicApps, app] });
}

export function saveWorkflow(
  state: SagaState,
  name: string,
  input: Omit<WorkflowDefinition, "savedAt">,
  now: string,
): SimResult {
  const app = findLogicApp(state, name);
  if (!app) return fail(`Logic app ${name} was not found.`);
  if (!input.triggerQueue) return fail("Add a trigger first. Choose the Service Bus queue whose messages start this workflow.");
  if (!findQueueRef(state, input.triggerQueue).queue) return fail("The selected queue no longer exists.");
  if (input.compensationScope && input.runAfter.length === 0) {
    return fail("Choose at least one run after condition for the Compensate scope. With none selected, the scope can never run.");
  }
  const workflow: WorkflowDefinition = { ...input, runAfter: input.compensationScope ? input.runAfter : [], savedAt: now };
  return ok(updateLogicApp(state, name, (current) => ({ ...current, workflow })));
}

function sameRunAfter(values: RunAfter[]) {
  return values.length === 2 && values.includes("Failed") && values.includes("TimedOut");
}

/** True when a logic app's exception workflow is triggered correctly and compensates on failure. */
export function workflowReady(app: LogicApp | undefined): boolean {
  if (!app || app.plan !== "Consumption" || app.state !== "Enabled") return false;
  const flow = app.workflow;
  return (
    Boolean(flow.savedAt) &&
    flow.triggerQueue.endsWith(`/${FAILURE_QUEUE}`) &&
    flow.triggerMode === "peek-lock" &&
    flow.compensationScope &&
    sameRunAfter(flow.runAfter)
  );
}

export interface ErrorPathCheck {
  label: string;
  ok: boolean;
  problem: string;
}

/** The checklist "Configure error handling" validates, in order. */
export function errorPathChecks(state: SagaState): ErrorPathCheck[] {
  const app = labFunctionApp(state);
  const handling = app?.errorHandling;
  const failureQueue = handling ? findQueueRef(state, handling.failureQueue).queue : undefined;
  const logicApp = findLogicApp(state, LOGIC_APP_NAME);
  const flow = logicApp?.workflow;
  const handlingOk = Boolean(handling && Object.keys(errorHandlingFieldErrors(state, handling)).length === 0);
  return [
    {
      label: "Activity retry policy: 3 attempts, 1 s first retry, backoff coefficient 2",
      ok: handlingOk,
      problem: app?.durable
        ? `Open ${app.name} > Durable Functions and save the error handling settings (retry policy, 30-second timer and compensation).`
        : "Create the function app and deploy the orchestrator first.",
    },
    {
      label: "30-second durable timer on ShipOrder, compensation in reverse order",
      ok: handlingOk,
      problem: "Save the shipping timer and compensation settings in Durable Functions.",
    },
    {
      label: `Failures sent to ${FAILURE_QUEUE} with dead-lettering`,
      ok: Boolean(failureQueue && failureQueue.name === FAILURE_QUEUE && failureQueue.deadLetterOnExpiration && handlingOk),
      problem: `Create the ${FAILURE_QUEUE} queue with dead-lettering on message expiration, then choose it as the failure queue in Durable Functions.`,
    },
    {
      label: `Consumption logic app ${LOGIC_APP_NAME}`,
      ok: Boolean(logicApp && logicApp.plan === "Consumption" && logicApp.state === "Enabled"),
      problem: `Create a logic app named ${LOGIC_APP_NAME} with the Consumption plan.`,
    },
    {
      label: `Trigger: message received in ${FAILURE_QUEUE} (peek-lock)`,
      ok: Boolean(flow?.savedAt && flow.triggerQueue.endsWith(`/${FAILURE_QUEUE}`) && flow.triggerMode === "peek-lock"),
      problem:
        flow?.triggerMode === "auto-complete"
          ? "Auto-complete removes the message before the workflow finishes, so a failed run loses it. Use peek-lock, so failed runs are retried and finally dead-lettered."
          : `In the designer, trigger the workflow on the ${FAILURE_QUEUE} queue with peek-lock, then save.`,
    },
    {
      label: "Compensate scope runs after Failed and TimedOut",
      ok: Boolean(flow?.savedAt && flow.compensationScope && sameRunAfter(flow.runAfter)),
      problem: flow?.runAfter.includes("Succeeded")
        ? "The Compensate scope must not run after Succeeded, or every healthy message would trigger compensation. Select only has failed and has timed out."
        : "Add the Compensate scope and set its run after to has failed and has timed out, then save.",
    },
  ];
}

export function configureErrorHandling(state: SagaState): SimResult {
  const problem = errorPathChecks(state).find((check) => !check.ok);
  if (problem) return fail(problem.problem);
  return ok({ ...state, errorPathValidated: true });
}

/* ------------------------------------------------------------------------ */
/* Orchestrations                                                            */
/* ------------------------------------------------------------------------ */

interface Builder {
  history: HistoryEvent[];
  at: number;
}

function push(builder: Builder, eventType: HistoryEvent["eventType"], name: string, detail: string, advance = 0.2) {
  builder.at = Math.round((builder.at + advance) * 10) / 10;
  builder.history.push({ seq: builder.history.length + 1, at: builder.at, eventType, name, detail });
}

function message(label: string, orderId: string, sequenceNumber: number, now: string, body: Record<string, unknown>): QueueMessage {
  return {
    messageId: `${orderId}-${label}`,
    sequenceNumber,
    label,
    orderId,
    body: JSON.stringify({ type: label, orderId, ...body }),
    enqueuedAt: now,
  };
}

/** Publishes an order event to order-events, honoring topic duplicate detection. */
function publish(state: SagaState, builder: Builder, label: string, orderId: string, now: string, body: Record<string, unknown>): SagaState {
  const namespace = eventsNamespace(state);
  const topic = findTopic(namespace, EVENTS_TOPIC);
  if (!namespace || !topic) {
    push(builder, "TaskCompleted", "PublishOrderEvent", `No ${EVENTS_TOPIC} topic in a Standard namespace yet, so ${label} was not published.`);
    return state;
  }
  push(builder, "TaskScheduled", "PublishOrderEvent", `${label} for ${orderId}`);
  const id = `${orderId}-${label}`;
  if (topic.duplicateDetection && topic.seenMessageIds.includes(id)) {
    push(builder, "TaskCompleted", "PublishOrderEvent", `Service Bus dropped duplicate MessageId ${id} (duplicate detection on ${EVENTS_TOPIC}).`);
    return updateNamespace(state, namespace.name, (current) => ({
      ...current,
      topics: current.topics.map((item) => (item.name === topic.name ? { ...item, droppedDuplicates: item.droppedDuplicates + 1 } : item)),
    }));
  }
  const count = topic.subscriptions.length;
  push(
    builder,
    "TaskCompleted",
    "PublishOrderEvent",
    count
      ? `Sent ${label} to ${EVENTS_TOPIC}. Copied to ${topic.subscriptions.map((item) => item.name).join(" and ")}.`
      : `Sent ${label} to ${EVENTS_TOPIC}, but the topic has no subscriptions, so no consumer received it.`,
  );
  return updateNamespace(state, namespace.name, (current) => ({
    ...current,
    topics: current.topics.map((item) =>
      item.name === topic.name
        ? {
            ...item,
            seenMessageIds: [...item.seenMessageIds, id],
            subscriptions: item.subscriptions.map((subscription) => ({
              ...subscription,
              messages: [...subscription.messages, message(label, orderId, subscription.messages.length + 1, now, body)],
            })),
          }
        : item,
    ),
  }));
}

/** Sends a failure message to the failure queue and lets the exception workflow process it. */
function sendFailure(state: SagaState, builder: Builder, handling: ErrorHandlingConfig, orderId: string, reason: string, now: string): SagaState {
  const { namespace, queue } = findQueueRef(state, handling.failureQueue);
  if (!namespace || !queue) {
    push(builder, "MessageSent", "order-failures", "The failure queue was not found, so the failure message was lost.");
    return state;
  }
  const failure = message("OrderFailure", orderId, queue.messages.length + queue.deadLetter.length + 1, now, { reason, compensated: true });
  push(builder, "MessageSent", queue.name, `Sent failure message ${failure.messageId} to ${queue.name}.`);
  const ref = `${namespace.name}/${queue.name}`;
  const logicApp = state.logicApps.find((app) => app.workflow.triggerQueue === ref && workflowReady(app));
  let next = updateNamespace(state, namespace.name, (current) => ({
    ...current,
    queues: current.queues.map((item) => (item.name === queue.name ? { ...item, messages: logicApp ? item.messages : [...item.messages, failure] } : item)),
  }));
  if (logicApp) {
    const run: LogicAppRun = {
      id: `08585${hex(hash(`${logicApp.name}:${orderId}:${logicApp.runs.length}`), 8).toUpperCase()}${String(logicApp.runs.length + 1).padStart(4, "0")}`,
      orderId,
      status: "Succeeded",
      startedAt: now,
      trigger: `When a message is received in a queue (peek-lock): ${queue.name}`,
      actions: [
        "Parse failure message: Succeeded",
        "Notify customer and open a support case: Succeeded",
        "Compensate (run after: has failed, has timed out): Skipped, nothing failed",
        "Complete the message in a queue: Succeeded",
      ],
    };
    next = updateLogicApp(next, logicApp.name, (current) => ({ ...current, runs: [...current.runs, run] }));
  }
  return next;
}

const newLedger = (): Ledger => ({ inventory: "Not reserved", payment: "Not charged", charges: 0, refunds: 0, shipment: "Not shipped" });

/** Runs one orchestration instance through the saga with the app's current configuration. */
function runInstance(
  state: SagaState,
  app: FunctionApp,
  input: { instanceId: string; orderId: string; scenario: Scenario; runId: string; duplicate?: boolean },
  now: string,
): { state: SagaState; instance: OrchestrationInstance } {
  const builder: Builder = { history: [], at: 0 };
  const ledger = newLedger();
  const compensations: ActivityName[] = [];
  const handling = app.errorHandling;
  const idempotency = app.idempotency;
  const { orderId, scenario } = input;
  let next = state;
  builder.history.push({ seq: 1, at: 0, eventType: "ExecutionStarted", name: ORCHESTRATOR, detail: `Input: { "orderId": "${orderId}", "sku": "${ORDER_SKU}", "amount": "${ORDER_AMOUNT}" }` });

  const finish = (status: RuntimeStatus, output: string) => {
    push(builder, status === "Completed" ? "ExecutionCompleted" : "ExecutionFailed", ORCHESTRATOR, output);
    const instance: OrchestrationInstance = {
      instanceId: input.instanceId,
      orderId,
      scenario,
      runId: input.runId,
      status,
      output,
      createdAt: now,
      history: builder.history,
      ledger,
      compensations,
    };
    return { state: next, instance };
  };

  if (idempotency?.guardActivity) {
    push(builder, "TaskScheduled", GUARD_ACTIVITY, `Conditional create of { id: "${orderId}" } in ${IDEMPOTENCY_CONTAINER} (${IDEMPOTENCY_PARTITION_KEY})`);
    const { account, container } = findContainerRef(next, idempotency.container);
    const exists = container?.items.some((item) => item.id === orderId);
    if (exists || input.duplicate) {
      push(builder, "TaskCompleted", GUARD_ACTIVITY, `409 Conflict: a record for ${orderId} already exists. Skipping the saga so nothing runs twice.`);
      return finish("Completed", `Duplicate: ${orderId} was already processed. No activities ran.`);
    }
    push(builder, "TaskCompleted", GUARD_ACTIVITY, `201 Created: idempotency record for ${orderId}.`);
    if (account && container) {
      next = updateCosmos(next, account.name, (current) => ({
        ...current,
        containers: current.containers.map((item) =>
          item === container ? { ...item, items: [...item.items, { id: orderId, orderId, status: "Started" }] } : item,
        ),
      }));
    }
  }

  // ReserveInventory
  push(builder, "TaskScheduled", "ReserveInventory", `Reserve 1 x ${ORDER_SKU}`);
  if (scenario === "out-of-stock") {
    push(builder, "TaskFailed", "ReserveInventory", `OutOfStockException: ${ORDER_SKU} has 0 units available.${handling ? " Not retried: business errors are excluded from the retry policy." : ""}`);
    if (!handling) return finish("Failed", "Unhandled OutOfStockException. No stock was reserved and nothing was charged.");
    next = publish(next, builder, "OrderFailed", orderId, now, { reason: "OutOfStock" });
    return finish("Completed", "OrderFailed: OutOfStock. Nothing to compensate.");
  }
  push(builder, "TaskCompleted", "ReserveInventory", `Reserved 1 x ${ORDER_SKU} (reservation RSV-${orderId}).`);
  ledger.inventory = "Reserved";

  // ChargePayment
  push(builder, "TaskScheduled", "ChargePayment", `Charge ${ORDER_AMOUNT}`);
  if (scenario === "payment-declined") {
    push(builder, "TaskFailed", "ChargePayment", `PaymentDeclinedException: card declined by the issuer.${handling ? " Not retried: a decline won't succeed on retry." : ""}`);
    if (!handling) return finish("Failed", "Unhandled PaymentDeclinedException. The reserved stock is still locked.");
    push(builder, "TaskScheduled", "ReleaseInventory", `Compensation: release RSV-${orderId}`);
    push(builder, "TaskCompleted", "ReleaseInventory", `Released 1 x ${ORDER_SKU}.`);
    compensations.push("ReleaseInventory");
    ledger.inventory = "Released";
    next = publish(next, builder, "OrderFailed", orderId, now, { reason: "PaymentDeclined" });
    return finish("Completed", "OrderFailed: PaymentDeclined. Compensated with ReleaseInventory.");
  }
  push(builder, "TaskCompleted", "ChargePayment", `Charged ${ORDER_AMOUNT} (payment PAY-${orderId}).`);
  ledger.payment = "Charged";
  ledger.charges = 1;

  // ShipOrder
  if (handling) {
    push(builder, "TimerCreated", "ShippingDeadline", `Durable timer fires in ${handling.shippingTimeoutSeconds} s unless ShipOrder confirms first.`);
  }
  push(builder, "TaskScheduled", "ShipOrder", "Book carrier pickup");
  if (scenario === "shipping-timeout") {
    const attempts = handling?.maxAttempts ?? 1;
    let wait = handling?.firstRetrySeconds ?? 0;
    for (let attempt = 1; attempt <= attempts; attempt += 1) {
      const retry = attempt < attempts ? ` Retrying in ${wait} s.` : "";
      push(builder, "TaskFailed", "ShipOrder", `Attempt ${attempt} of ${attempts}: CarrierTimeoutException, no confirmation.${retry}`, attempt === 1 ? 5 : wait + 5);
      wait = wait * (handling?.backoffCoefficient ?? 1);
    }
    if (!handling) {
      ledger.shipment = "Timed out";
      return finish("Failed", "Unhandled CarrierTimeoutException. The customer is still charged and the stock is still reserved.");
    }
    builder.at = handling.shippingTimeoutSeconds - 0.2;
    push(builder, "TimerFired", "ShippingDeadline", `Shipping deadline passed after ${handling.shippingTimeoutSeconds} s.`);
    ledger.shipment = "Timed out";
    for (const step of handling.onShippingTimeout.split(",") as ActivityName[]) {
      if (step === "RefundPayment") {
        push(builder, "TaskScheduled", "RefundPayment", `Compensation: refund PAY-${orderId}`);
        push(builder, "TaskCompleted", "RefundPayment", `Refunded ${ORDER_AMOUNT}.`);
        ledger.payment = "Refunded";
        ledger.refunds += 1;
      } else {
        push(builder, "TaskScheduled", "ReleaseInventory", `Compensation: release RSV-${orderId}`);
        push(builder, "TaskCompleted", "ReleaseInventory", `Released 1 x ${ORDER_SKU}.`);
        ledger.inventory = "Released";
      }
      compensations.push(step);
    }
    next = sendFailure(next, builder, handling, orderId, "ShippingTimeout", now);
    next = publish(next, builder, "OrderFailed", orderId, now, { reason: "ShippingTimeout" });
    return finish("Completed", "OrderFailed: ShippingTimeout. Compensated with RefundPayment, then ReleaseInventory.");
  }
  push(builder, "TaskCompleted", "ShipOrder", `Shipped with tracking TRK-${hex(hash(orderId), 8).toUpperCase()}.`, 1.5);
  ledger.shipment = "Shipped";
  ledger.inventory = "Shipped";
  next = publish(next, builder, "OrderCompleted", orderId, now, { amount: ORDER_AMOUNT });
  return finish("Completed", `OrderCompleted: ${orderId} charged once and shipped.`);
}

function evaluate(scenario: Scenario, instances: OrchestrationInstance[], logicAppRuns: number): { matched: boolean; verdict: string } {
  const [first] = instances;
  const charges = instances.reduce((sum, item) => sum + item.ledger.charges, 0);
  switch (scenario) {
    case "happy":
      return first.status === "Completed" && charges === 1 && first.ledger.shipment === "Shipped"
        ? { matched: true, verdict: "Completed with one charge and one shipment." }
        : { matched: false, verdict: "The happy path didn't complete with one charge and a shipment." };
    case "out-of-stock":
      return charges === 0 && first.ledger.inventory === "Not reserved"
        ? { matched: true, verdict: "Stopped at ReserveInventory. No reservation and no charge." }
        : { matched: false, verdict: "The out-of-stock order reserved or charged something." };
    case "payment-declined":
      return charges === 0 && first.ledger.inventory === "Released"
        ? { matched: true, verdict: "No charge, and ReleaseInventory freed the reserved units." }
        : { matched: false, verdict: "The reserved stock is still locked. Add ReleaseInventory as the compensation for a declined payment." };
    case "shipping-timeout": {
      const order = first.compensations.join(",");
      if (order !== "RefundPayment,ReleaseInventory" || first.ledger.refunds !== 1) {
        return { matched: false, verdict: "The timeout wasn't compensated with RefundPayment, then ReleaseInventory. Add the 30-second timer and the compensation in Durable Functions." };
      }
      if (logicAppRuns !== 1) {
        return { matched: false, verdict: `The ${LOGIC_APP_NAME} logic app ran ${logicAppRuns} times for this order. It should run once, triggered by ${FAILURE_QUEUE}.` };
      }
      return { matched: true, verdict: "Refunded, then released, and the exception workflow ran once." };
    }
    case "duplicate-order":
      return charges === 1
        ? { matched: true, verdict: "Two starts, one charge." }
        : { matched: false, verdict: `The same order was charged ${charges} times. Use the orderId as the instance ID and add the idempotency guard.` };
  }
}

export function validateOrderId(raw: string): string | null {
  const id = raw.trim();
  if (!id) return "Enter an order ID.";
  if (!/^[A-Za-z0-9-]{3,40}$/.test(id)) return "Order IDs use 3 to 40 letters, numbers and hyphens, like ORD-1001.";
  return null;
}

/** "Start orchestration": starts the order saga for one scenario and records the result. */
export function startOrchestration(
  state: SagaState,
  appName: string,
  input: { scenario: Scenario; orderId: string },
  now: string,
): SimResult {
  const app = findFunctionApp(state, appName);
  if (!app) return fail(`Function app ${appName} was not found.`);
  if (!app.durable) return fail("Deploy the orchestrator from Durable Functions before starting an orchestration.");
  const orderId = input.orderId.trim();
  const idError = validateOrderId(orderId);
  if (idError) return fail(idError);
  const byOrder = app.idempotency?.instanceIdSource === "orderId";
  const existing = app.instances.find((instance) => instance.instanceId === orderId);
  if (byOrder && existing) {
    return fail(
      `An orchestration with instance ID ${orderId} already exists (${existing.status}). Because the orderId is the instance ID, a repeated start returns the existing instance instead of running the saga again. Use a new order ID to run another scenario.`,
    );
  }
  const counter = state.counter + 1;
  const runId = `run-${counter}`;
  const instanceIdFor = (copy: number) => (byOrder ? orderId : fakeGuid(`${app.name}:${orderId}:${counter}:${copy}`).replace(/-/g, ""));
  let next: SagaState = { ...state, counter };
  const created: OrchestrationInstance[] = [];
  const notes: string[] = [];
  const logicApp = findLogicApp(next, LOGIC_APP_NAME);
  const runsBefore = logicApp?.runs.filter((run) => run.orderId === orderId).length ?? 0;

  const scenario = input.scenario === "duplicate-order" ? "happy" : input.scenario;
  const first = runInstance(next, findFunctionApp(next, appName)!, { instanceId: instanceIdFor(1), orderId, scenario, runId }, now);
  next = first.state;
  created.push({ ...first.instance, scenario: input.scenario });

  if (input.scenario === "duplicate-order") {
    const queue = requestQueue(next);
    if (queue?.duplicateDetection) {
      notes.push(`Service Bus dropped the second request: MessageId ${orderId} was already seen in ${queue.name} within the ${queue.duplicateWindowMinutes}-minute duplicate detection window.`);
    }
    if (byOrder) {
      notes.push(`OrderStarter found instance ${orderId} already exists and returned its status (202) instead of starting a second saga.`);
    }
    if (!queue?.duplicateDetection && !byOrder) {
      const current = findFunctionApp(next, appName)!;
      const second = runInstance(next, current, { instanceId: instanceIdFor(2), orderId, scenario: "happy", runId, duplicate: Boolean(current.idempotency?.guardActivity) }, now);
      next = second.state;
      created.push({ ...second.instance, scenario: input.scenario });
      notes.push(
        current.idempotency?.guardActivity
          ? `The second request started instance ${second.instance.instanceId}, but ${GUARD_ACTIVITY} found the existing record and skipped the saga.`
          : `The second request started instance ${second.instance.instanceId} and ran the whole saga again.`,
      );
    } else if (app.idempotency?.guardActivity) {
      notes.push(`${GUARD_ACTIVITY} is also in place, so even a replayed activity can't charge twice.`);
    }
  }

  const runsAfter = findLogicApp(next, LOGIC_APP_NAME)?.runs.filter((run) => run.orderId === orderId).length ?? 0;
  const { matched, verdict } = evaluate(input.scenario, created, runsAfter - runsBefore);
  const run: ScenarioRun = {
    id: runId,
    scenario: input.scenario,
    orderId,
    instanceIds: created.map((instance) => instance.instanceId),
    charges: created.reduce((sum, item) => sum + item.ledger.charges, 0),
    matched,
    verdict,
    notes,
    idempotencyOn: Boolean(app.idempotency),
    startedAt: now,
  };
  next = updateApp(next, appName, (current) => ({ ...current, instances: [...created, ...current.instances] }));
  return ok({ ...next, runs: [run, ...next.runs] });
}

/** The latest run for each scenario. */
export function latestRun(state: SagaState, scenario: Scenario): ScenarioRun | undefined {
  return state.runs.find((run) => run.scenario === scenario);
}

/* ------------------------------------------------------------------------ */
/* Tasks                                                                     */
/* ------------------------------------------------------------------------ */

function orchestrationDone(state: SagaState): boolean {
  const app = labFunctionApp(state);
  if (!app?.durable || validateHostingPlan(app.plan)) return false;
  return app.instances.some(
    (instance) => instance.status === "Completed" && instance.ledger.charges === 1 && instance.ledger.shipment === "Shipped",
  );
}

function idempotencyContainer(state: SagaState) {
  return state.cosmosAccounts
    .flatMap((account) => account.containers)
    .find((container) => container.id === IDEMPOTENCY_CONTAINER && container.partitionKey === IDEMPOTENCY_PARTITION_KEY);
}

function duplicateDetectionReady(state: SagaState) {
  const queue = requestQueue(state);
  return Boolean(queue?.duplicateDetection && queue.duplicateWindowMinutes === DUPLICATE_WINDOW_MINUTES);
}

function idempotencyDone(state: SagaState): boolean {
  const app = labFunctionApp(state);
  return (
    Boolean(idempotencyContainer(state)) &&
    duplicateDetectionReady(state) &&
    Boolean(app?.idempotency) &&
    state.runs.some((run) => run.scenario === "duplicate-order" && run.idempotencyOn && run.charges === 1)
  );
}

function errorHandlingDone(state: SagaState): boolean {
  return state.errorPathValidated && errorPathChecks(state).every((check) => check.ok);
}

function eventsReady(state: SagaState) {
  const namespace = state.namespaces.find((item) => item.tier === "Standard" && findTopic(item, EVENTS_TOPIC));
  const topic = findTopic(namespace, EVENTS_TOPIC);
  return { namespace, topic };
}

function eventsDone(state: SagaState): boolean {
  const { topic } = eventsReady(state);
  if (!topic?.duplicateDetection) return false;
  return SUBSCRIPTIONS.every((name) => {
    const subscription = findSubscription(topic, name);
    return Boolean(subscription && subscription.peekedLabels.includes("OrderCompleted") && subscription.peekedLabels.includes("OrderFailed"));
  });
}

function scenariosDone(state: SagaState): boolean {
  return SCENARIOS.every((scenario) => state.runs.some((run) => run.scenario === scenario.id && run.matched));
}

export function sagaAzureTasks(state: SagaState): LabTask[] {
  const app = labFunctionApp(state);

  let buildHint: string | null = null;
  if (!orchestrationDone(state)) {
    if (!app) buildHint = "Open Function App and choose + Create. Pick Flex Consumption or Consumption and a unique name.";
    else if (!app.durable) buildHint = `Open ${dyn(app.name)} > Durable Functions. Set the task hub to ${dyn(TASK_HUB)}, order the activities ReserveInventory, ChargePayment, ShipOrder, then Deploy (simulated).`;
    else buildHint = `Open ${dyn(app.name)} > Orchestrations, choose Start orchestration with the Happy path scenario, and check it Completed.`;
  }

  let idempotencyHint: string | null = null;
  if (!idempotencyDone(state)) {
    if (!idempotencyContainer(state)) idempotencyHint = `In Cosmos DB, create an account and a container named ${dyn(IDEMPOTENCY_CONTAINER)} with partition key ${dyn(IDEMPOTENCY_PARTITION_KEY)}.`;
    else if (!duplicateDetectionReady(state)) idempotencyHint = `In Service Bus, create a namespace and the ${dyn(REQUEST_QUEUE)} queue with duplicate detection and a ${dyn(DUPLICATE_WINDOW_MINUTES)}-minute window.`;
    else if (!app?.idempotency) idempotencyHint = "In Durable Functions, choose Configure idempotency: orderId as the instance ID plus the guard activity.";
    else idempotencyHint = "Start orchestration with the Duplicate order scenario and confirm the order was charged once.";
  }

  let failureHint: string | null = null;
  if (!errorHandlingDone(state)) {
    const problem = errorPathChecks(state).find((check) => !check.ok);
    failureHint = problem ? problem.problem : "Open Logic Apps and choose Configure error handling to validate the error path.";
  }

  let eventsHint: string | null = null;
  if (!eventsDone(state)) {
    const { topic } = eventsReady(state);
    if (!topic) eventsHint = `In a Standard Service Bus namespace, open Topics and choose + Topic to create ${dyn(EVENTS_TOPIC)} with duplicate detection.`;
    else if (!topic.duplicateDetection) eventsHint = `${dyn(EVENTS_TOPIC)} has duplicate detection off. Delete it and create it again with duplicate detection turned on.`;
    else if (SUBSCRIPTIONS.some((name) => !findSubscription(topic, name))) eventsHint = `Add the ${dyn(SUBSCRIPTIONS.join(" and "))} subscriptions to ${dyn(EVENTS_TOPIC)}.`;
    else eventsHint = "Run one successful and one failed order, then open each subscription's Service Bus Explorer and choose Peek from start.";
  }

  let scenarioHint: string | null = null;
  if (!scenariosDone(state)) {
    const missing = SCENARIOS.filter((scenario) => !state.runs.some((run) => run.scenario === scenario.id && run.matched));
    scenarioHint = `Still to prove: ${dyn(missing.map((scenario) => scenario.label).join(", "))}. Use Start orchestration on the Orchestrations page.`;
  }

  return [
    {
      id: "create-workflow",
      title: "Build the durable orchestration",
      detail: `Create a Function App on a Consumption plan, set the task hub to ${TASK_HUB}, have the orchestrator call ReserveInventory, ChargePayment and ShipOrder, deploy it and run one order to Completed.`,
      done: orchestrationDone(state),
      hint: buildHint,
    },
    {
      id: "add-idempotency",
      title: "Make the workflow idempotent",
      detail: `Add a Cosmos DB ${IDEMPOTENCY_CONTAINER} container (${IDEMPOTENCY_PARTITION_KEY}), turn on ${DUPLICATE_WINDOW_MINUTES}-minute duplicate detection on ${REQUEST_QUEUE}, use the orderId as the instance ID with a guard activity, and prove a duplicate start charges once.`,
      done: idempotencyDone(state),
      hint: idempotencyHint,
    },
    {
      id: "handle-failures",
      title: "Add retries, timeouts and compensation",
      detail: `Retry activities 3 times with backoff, add a 30-second shipping timer and compensation, send failures to ${FAILURE_QUEUE} with dead-lettering, and build the ${LOGIC_APP_NAME} exception workflow.`,
      done: errorHandlingDone(state),
      hint: failureHint,
    },
    {
      id: "publish-events",
      title: "Publish order events",
      detail: `Create the ${EVENTS_TOPIC} topic in a Standard namespace with duplicate detection, add the Notifications and Audit subscriptions, and see a success and a failure event in both.`,
      done: eventsDone(state),
      hint: eventsHint,
    },
    {
      id: "run-scenarios",
      title: "Prove the saga under failure",
      detail: "Start orchestrations for the happy path, out of stock, payment declined, shipping timeout and duplicate order scenarios, and check each history and ledger.",
      done: scenariosDone(state),
      hint: scenarioHint,
    },
  ];
}

export function sagaAzureResources(state: SagaState): ProjectResource[] {
  const app = labFunctionApp(state);
  const container = state.cosmosAccounts.find((account) =>
    account.containers.some((item) => item.id === IDEMPOTENCY_CONTAINER && item.partitionKey === IDEMPOTENCY_PARTITION_KEY),
  );
  const { namespace, topic } = eventsReady(state);
  const failure = app?.errorHandling ? findQueueRef(state, app.errorHandling.failureQueue) : undefined;
  const logicApp = findLogicApp(state, LOGIC_APP_NAME);
  const matched = SCENARIOS.filter((scenario) => state.runs.some((run) => run.scenario === scenario.id && run.matched));
  return [
    {
      label: "Function App",
      value: app ? `${functionAppHost(app.name)} (${app.plan}, ${app.runtime})` : "Not created",
    },
    {
      label: "Durable orchestration",
      value: app?.durable
        ? `${ORCHESTRATOR} in task hub ${app.durable.taskHub}: ${app.durable.steps.join(" -> ")}${app.idempotency ? `; instance ID = orderId, ${GUARD_ACTIVITY} guard` : ""}`
        : "Not deployed",
    },
    {
      label: "Idempotency store",
      value: container ? `${container.name}/orders/${IDEMPOTENCY_CONTAINER} (partition key ${IDEMPOTENCY_PARTITION_KEY})` : "Not created",
    },
    {
      label: "Error handling",
      value: app?.errorHandling
        ? `Retry ${app.errorHandling.maxAttempts} attempts, ${app.errorHandling.firstRetrySeconds} s first retry, backoff ${app.errorHandling.backoffCoefficient}; ${app.errorHandling.shippingTimeoutSeconds} s shipping timer; failures to ${failure?.queue?.name ?? FAILURE_QUEUE} with DLQ`
        : "Not configured",
    },
    {
      label: "Exception workflow",
      value: logicApp ? `${logicApp.name} (${logicApp.plan}), ${logicApp.runs.length} run${logicApp.runs.length === 1 ? "" : "s"}` : "Not created",
    },
    {
      label: "Order events",
      value:
        namespace && topic
          ? `${namespaceHost(namespace.name)} (${namespace.tier}): ${topic.name}${topic.duplicateDetection ? " with duplicate detection" : ""} -> ${topic.subscriptions.map((item) => item.name).join(", ") || "no subscriptions"}`
          : "Not created",
    },
    {
      label: "Scenarios proven",
      value: `${matched.length} of ${SCENARIOS.length}${matched.length ? `: ${matched.map((scenario) => scenario.label).join(", ")}` : ""}`,
    },
  ];
}
