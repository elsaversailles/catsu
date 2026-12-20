import { dyn } from "../../labs/guide-text";
/**
 * Simulator for the Azure file-processing pipeline lab: a storage account with
 * uploads and processed containers, an Event Grid system topic and event
 * subscription, a Service Bus queue with dead-lettering, and a Functions
 * processor with a managed identity.
 *
 * Every action is a pure function `(state, input) => { ok, state } | { ok: false, error }`.
 * Time only moves when the learner runs `processPendingEvents`, so the trace
 * through the pipeline is deterministic.
 */
import type { LabTask } from "@/lib/labs/project";
import type { ProjectResource } from "@/lib/labs/types";

/* ------------------------------------------------------------------------ */
/* Constants                                                                 */
/* ------------------------------------------------------------------------ */

export const SUBSCRIPTION = "Sandbox subscription";
export const SUBSCRIPTION_ID = "5f2c9a71-0c3e-4b8d-9a6e-3d1f0b7c2e44";
export const RESOURCE_GROUP = "rg-invoice-pipeline";
export const REGION = "eastus";
export const REGION_LABEL = "East US";
export const UPLOADS = "uploads";
export const PROCESSED = "processed";
export const QUEUE_NAME = "invoice-jobs";
export const FUNCTION_NAME = "ProcessInvoice";
export const SUBJECT_PREFIX = "/blobServices/default/containers/uploads/";
export const BLOB_CREATED = "Microsoft.Storage.BlobCreated";
export const BLOB_DELETED = "Microsoft.Storage.BlobDeleted";
export const RECEIVER_ROLE = "Azure Service Bus Data Receiver";
export const BLOB_CONTRIBUTOR_ROLE = "Storage Blob Data Contributor";

/** Names "someone else" already owns. Storage, Service Bus and Function App names are global. */
export const TAKEN_STORAGE_NAMES = ["invoices", "invoicestorage", "storage", "finance", "stinvoices"];
export const TAKEN_NAMESPACE_NAMES = ["sb-invoices", "invoices-bus", "servicebus-test"];
export const TAKEN_APP_NAMES = ["func-invoices", "invoice-processor", "functionapp"];

export type Redundancy = "LRS" | "ZRS" | "GRS" | "GZRS";
export const REDUNDANCY_OPTIONS: Array<{ value: Redundancy; label: string; description: string }> = [
  { value: "LRS", label: "Locally-redundant storage (LRS)", description: "Lowest-cost option with basic protection against server rack and drive failures." },
  { value: "GRS", label: "Geo-redundant storage (GRS)", description: "Intermediate option with failover capabilities in a secondary region." },
  { value: "ZRS", label: "Zone-redundant storage (ZRS)", description: "Intermediate option with protection against datacenter-level failures." },
  { value: "GZRS", label: "Geo-zone-redundant storage (GZRS)", description: "Optimal data protection solution that includes the offerings of both GRS and ZRS." },
];

export type ServiceBusTier = "Basic" | "Standard" | "Premium";
export const TIER_OPTIONS: Array<{ value: ServiceBusTier; label: string; description: string; disabled?: boolean }> = [
  { value: "Basic", label: "Basic", description: "Queues only, up to 256 KB messages. Enough for this pipeline." },
  { value: "Standard", label: "Standard", description: "Queues and topics with subscriptions, sessions and duplicate detection." },
  { value: "Premium", label: "Premium", description: "Dedicated capacity for high throughput. Not part of this lab.", disabled: true },
];

export type HostingPlan = "Flex Consumption" | "Consumption";
export type Runtime = "Node.js" | "Python";
export const RUNTIME_VERSIONS: Record<Runtime, string[]> = { "Node.js": ["22 LTS", "20 LTS"], Python: ["3.12", "3.11"] };

export type EventSchema = "EventGridSchema" | "CloudEventSchemaV1_0";
export const EVENT_SCHEMAS: Array<{ value: EventSchema; label: string }> = [
  { value: "EventGridSchema", label: "Event Grid Schema" },
  { value: "CloudEventSchemaV1_0", label: "Cloud Event Schema v1.0" },
];

export const STORAGE_EVENT_TYPES: Array<{ value: string; label: string }> = [
  { value: BLOB_CREATED, label: "Blob Created" },
  { value: BLOB_DELETED, label: "Blob Deleted" },
  { value: "Microsoft.Storage.BlobRenamed", label: "Blob Renamed" },
  { value: "Microsoft.Storage.DirectoryCreated", label: "Directory Created" },
  { value: "Microsoft.Storage.DirectoryRenamed", label: "Directory Renamed" },
  { value: "Microsoft.Storage.DirectoryDeleted", label: "Directory Deleted" },
  { value: "Microsoft.Storage.BlobTierChanged", label: "Blob Tier Changed" },
  { value: "Microsoft.Storage.AsyncOperationInitiated", label: "Async Operation Initiated" },
  { value: "Microsoft.Storage.BlobInventoryPolicyCompleted", label: "Blob Inventory Policy Completed" },
  { value: "Microsoft.Storage.LifecyclePolicyCompleted", label: "Lifecycle Policy Completed" },
];
export const DEFAULT_EVENT_TYPES = [BLOB_CREATED, BLOB_DELETED];
export const eventTypeLabel = (value: string) => STORAGE_EVENT_TYPES.find((item) => item.value === value)?.label ?? value;

export type FunctionTemplate = "ServiceBusQueueTrigger" | "HttpTrigger" | "BlobTrigger" | "EventGridTrigger" | "TimerTrigger";
export const FUNCTION_TEMPLATES: Array<{ value: FunctionTemplate; label: string; description: string }> = [
  { value: "HttpTrigger", label: "HTTP trigger", description: "A function that runs whenever it receives an HTTP request." },
  { value: "TimerTrigger", label: "Timer trigger", description: "A function that runs on a schedule." },
  { value: "BlobTrigger", label: "Azure Blob Storage trigger", description: "A function that runs whenever a blob is added to a specified container." },
  { value: "EventGridTrigger", label: "Azure Event Grid trigger", description: "A function that runs whenever an Event Grid event is delivered to it." },
  { value: "ServiceBusQueueTrigger", label: "Azure Service Bus Queue trigger", description: "A function that runs whenever a message is added to a specified Service Bus queue." },
];
export const templateLabel = (value: FunctionTemplate) => FUNCTION_TEMPLATES.find((item) => item.value === value)?.label ?? value;

export type ScopeKind = "storage" | "namespace";
export const ROLES: Record<ScopeKind, Array<{ name: string; description: string }>> = {
  storage: [
    { name: "Reader", description: "View all resources, but does not allow you to make any changes." },
    { name: "Storage Blob Data Contributor", description: "Allows for read, write and delete access to Azure Storage blob containers and data." },
    { name: "Storage Blob Data Owner", description: "Allows for full access to Azure Storage blob containers and data, including assigning POSIX access control." },
    { name: "Storage Blob Data Reader", description: "Allows for read access to Azure Storage blob containers and data." },
    { name: "Storage Queue Data Contributor", description: "Allows for read, write, and delete access to Azure Storage queues and queue messages." },
  ],
  namespace: [
    { name: "Reader", description: "View all resources, but does not allow you to make any changes." },
    { name: "Azure Service Bus Data Owner", description: "Allows for full access to Azure Service Bus resources." },
    { name: "Azure Service Bus Data Receiver", description: "Allows for receive access to Azure Service Bus resources." },
    { name: "Azure Service Bus Data Sender", description: "Allows for send access to Azure Service Bus resources." },
  ],
};
const STORAGE_READ_ROLES = ["Storage Blob Data Reader", "Storage Blob Data Contributor", "Storage Blob Data Owner"];
const STORAGE_WRITE_ROLES = ["Storage Blob Data Contributor", "Storage Blob Data Owner"];
const RECEIVE_ROLES = [RECEIVER_ROLE, "Azure Service Bus Data Owner"];

export const LOCK_DURATIONS: Array<{ value: number; label: string }> = [
  { value: 5, label: "5 seconds" },
  { value: 30, label: "30 seconds" },
  { value: 60, label: "1 minute" },
  { value: 120, label: "2 minutes" },
  { value: 300, label: "5 minutes" },
];
export const lockLabel = (seconds: number) => LOCK_DURATIONS.find((item) => item.value === seconds)?.label ?? `${seconds} seconds`;

export interface SampleFile {
  name: string;
  description: string;
  content: string;
}

/** Lab helper files for the Upload panel. */
export const SAMPLE_FILES: SampleFile[] = [
  {
    name: "invoice-1001.csv",
    description: "A valid invoice with three line items",
    content: [
      "invoice_id,vendor,description,amount",
      "1001,Contoso Supplies,Printer paper,48.50",
      "1001,Contoso Supplies,Toner cartridge,129.99",
      "1001,Contoso Supplies,Delivery,15.00",
    ].join("\n"),
  },
  {
    name: "invoice-1002.csv",
    description: "A malformed invoice: one row is missing its amount, another uses semicolons",
    content: [
      "invoice_id,vendor,description,amount",
      "1002,Fabrikam Office,Desk chair,",
      "1002,Fabrikam Office;Monitor arm;89.00",
    ].join("\n"),
  },
];

/* ------------------------------------------------------------------------ */
/* State                                                                     */
/* ------------------------------------------------------------------------ */

export interface RoleAssignment {
  role: string;
  /** The function app whose system-assigned identity holds the role. */
  principal: string;
  principalId: string;
}

export interface Blob {
  name: string;
  sizeBytes: number;
  contentType: string;
  content: string;
  lastModified: string;
  /** Who wrote it: the learner's upload, or the processor function. */
  source: "upload" | "function";
  /** False when it was uploaded before any event subscription existed. */
  eventRaised: boolean;
}

export interface Container {
  name: string;
  createdAt: string;
  blobs: Blob[];
}

export interface StorageAccount {
  name: string;
  resourceGroup: string;
  redundancy: Redundancy;
  createdAt: string;
  containers: Container[];
  roleAssignments: RoleAssignment[];
}

export interface SubjectFilter {
  enabled: boolean;
  beginsWith: string;
  endsWith: string;
  caseSensitive: boolean;
}

export interface SystemTopic {
  name: string;
  account: string;
  createdAt: string;
  published: number;
}

export interface EventSubscription {
  name: string;
  account: string;
  systemTopic: string;
  schema: EventSchema;
  eventTypes: string[];
  endpoint: { namespace: string; queue: string };
  subject: SubjectFilter;
  createdAt: string;
  matched: number;
  filtered: number;
}

export interface Message {
  sequenceNumber: number;
  messageId: string;
  /** The event subject, for example /blobServices/default/containers/uploads/blobs/invoice-1001.csv. */
  subject: string;
  account: string;
  container: string;
  blob: string;
  body: string;
  enqueuedTime: string;
  deliveryCount: number;
  deadLetterReason?: string;
  deadLetterErrorDescription?: string;
}

export interface Queue {
  name: string;
  maxSizeGb: number;
  maxDeliveryCount: number;
  lockDurationSeconds: number;
  ttlDays: number;
  deadLetterOnExpiration: boolean;
  createdAt: string;
  active: Message[];
  deadLetter: Message[];
}

export interface Namespace {
  name: string;
  resourceGroup: string;
  tier: ServiceBusTier;
  createdAt: string;
  queues: Queue[];
  roleAssignments: RoleAssignment[];
}

export interface FunctionDef {
  name: string;
  template: FunctionTemplate;
  /** Service Bus trigger settings. Empty for other templates. */
  namespace: string;
  queue: string;
  auth: "identity" | "connectionString";
  createdAt: string;
}

export interface Invocation {
  id: string;
  functionName: string;
  date: string;
  status: "Success" | "Error";
  /** The blob path the message pointed at, like uploads/invoice-1001.csv. */
  blob: string;
  deliveryCount: number;
  durationMs: number;
  message: string;
}

export interface FunctionApp {
  name: string;
  resourceGroup: string;
  plan: HostingPlan;
  runtime: Runtime;
  version: string;
  createdAt: string;
  identity: { enabled: boolean; principalId: string };
  functions: FunctionDef[];
  invocations: Invocation[];
  /** The latest host error, like a trigger listener that couldn't start. */
  hostError: string | null;
}

export interface PendingEvent {
  id: string;
  type: string;
  account: string;
  container: string;
  blob: string;
  subject: string;
  time: string;
  contentLength: number;
}

export interface EventDelivery {
  eventId: string;
  subject: string;
  subscription: string;
  outcome: "Delivered" | "Filtered out" | "Failed";
  detail: string;
  time: string;
}

export interface FilePipelineState {
  storageAccounts: StorageAccount[];
  namespaces: Namespace[];
  systemTopics: SystemTopic[];
  eventSubscriptions: EventSubscription[];
  functionApps: FunctionApp[];
  pendingEvents: PendingEvent[];
  deliveries: EventDelivery[];
  /** How many events for blobs in processed/ went back into a queue. */
  loopEvents: number;
  counter: number;
  runs: number;
  lastRun: string[] | null;
}

export type SimResult = { ok: true; state: FilePipelineState } | { ok: false; error: string };

export function createInitialFilePipelineState(): FilePipelineState {
  return {
    storageAccounts: [],
    namespaces: [],
    systemTopics: [],
    eventSubscriptions: [],
    functionApps: [],
    pendingEvents: [],
    deliveries: [],
    loopEvents: 0,
    counter: 0,
    runs: 0,
    lastRun: null,
  };
}

const clone = (state: FilePipelineState): FilePipelineState => JSON.parse(JSON.stringify(state)) as FilePipelineState;
const fail = (error: string): SimResult => ({ ok: false, error });

/** A deterministic GUID-shaped id from a counter or seed. */
export function fakeGuid(seed: string | number): string {
  const text = String(seed);
  let hex = "";
  for (let salt = 0; hex.length < 32; salt += 1) {
    let hash = 5381 + salt * 977;
    for (let index = 0; index < text.length; index += 1) {
      hash = ((hash << 5) + hash + text.charCodeAt(index)) >>> 0;
    }
    hex += hash.toString(16).padStart(8, "0");
  }
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

/* ------------------------------------------------------------------------ */
/* Lookups                                                                   */
/* ------------------------------------------------------------------------ */

export const findAccount = (state: FilePipelineState, name: string) => state.storageAccounts.find((item) => item.name === name);
export const findContainer = (account: StorageAccount | undefined, name: string) => account?.containers.find((item) => item.name === name);
export const findNamespace = (state: FilePipelineState, name: string) => state.namespaces.find((item) => item.name === name);
export const findQueue = (namespace: Namespace | undefined, name: string) => namespace?.queues.find((item) => item.name === name);
export const findApp = (state: FilePipelineState, name: string) => state.functionApps.find((item) => item.name === name);
export const findSystemTopic = (state: FilePipelineState, account: string) => state.systemTopics.find((item) => item.account === account);
export const findSubscription = (state: FilePipelineState, name: string) => state.eventSubscriptions.find((item) => item.name === name);
export const subscriptionsFor = (state: FilePipelineState, account: string) => state.eventSubscriptions.filter((item) => item.account === account);

export const blobSubject = (container: string, blob: string) => `/blobServices/default/containers/${container}/blobs/${blob}`;
export const blobUrl = (account: string, container: string, blob: string) => `https://${account}.blob.core.windows.net/${container}/${blob}`;
export const namespaceHost = (namespace: string) => `${namespace}.servicebus.windows.net`;
export const appHost = (app: string) => `${app}.azurewebsites.net`;
export const accountResourceId = (account: string) =>
  `/subscriptions/${SUBSCRIPTION_ID}/resourceGroups/${RESOURCE_GROUP}/providers/Microsoft.Storage/storageAccounts/${account}`;

/** The storage account that has both lab containers, or the first one. */
export function labAccount(state: FilePipelineState): StorageAccount | undefined {
  return state.storageAccounts.find(hasBothContainers) ?? state.storageAccounts[0];
}

function hasBothContainers(account: StorageAccount): boolean {
  return Boolean(findContainer(account, UPLOADS) && findContainer(account, PROCESSED));
}

/** The namespace and queue named invoice-jobs, or the first queue anywhere. */
export function labQueue(state: FilePipelineState): { namespace: Namespace; queue: Queue } | undefined {
  for (const namespace of state.namespaces) {
    const queue = findQueue(namespace, QUEUE_NAME);
    if (queue) {
      return { namespace, queue };
    }
  }
  return undefined;
}

function hasRole(assignments: RoleAssignment[], app: string, roles: string[]): boolean {
  return assignments.some((item) => item.principal === app && roles.includes(item.role));
}

export function rolesFor(assignments: RoleAssignment[], app: string): string[] {
  return assignments.filter((item) => item.principal === app).map((item) => item.role);
}

/* ------------------------------------------------------------------------ */
/* Storage accounts and containers                                           */
/* ------------------------------------------------------------------------ */

export function validateStorageAccountName(state: FilePipelineState, name: string): string | null {
  const value = name.trim();
  if (!value) {
    return "The value must not be empty.";
  }
  if (!/^[a-z0-9]{3,24}$/.test(value)) {
    return "Storage account name must be between 3 and 24 characters in length and use numbers and lower-case letters only.";
  }
  if (TAKEN_STORAGE_NAMES.includes(value) || findAccount(state, value)) {
    return `The storage account named ${value} is already taken. Storage account names are unique across all of Azure, so try adding your initials or a number.`;
  }
  return null;
}

export interface CreateAccountInput {
  name: string;
  redundancy: Redundancy;
}

export function createStorageAccount(state: FilePipelineState, input: CreateAccountInput, now: string): SimResult {
  const error = validateStorageAccountName(state, input.name);
  if (error) {
    return fail(error);
  }
  const next = clone(state);
  next.storageAccounts.push({
    name: input.name.trim(),
    resourceGroup: RESOURCE_GROUP,
    redundancy: input.redundancy,
    createdAt: now,
    containers: [],
    roleAssignments: [],
  });
  return { ok: true, state: next };
}

export function validateContainerName(account: StorageAccount, name: string): string | null {
  const value = name.trim();
  if (!value) {
    return "The value must not be empty.";
  }
  if (value.length < 3 || value.length > 63 || !/^[a-z0-9](?:[a-z0-9]|-(?=[a-z0-9]))*$/.test(value)) {
    return "This name may only contain lowercase letters, numbers, and hyphens, and must begin with a letter or a number. Each hyphen must be preceded and followed by a non-hyphen character. The name must also be between 3 and 63 characters long.";
  }
  if (findContainer(account, value)) {
    return "A container with this name already exists.";
  }
  return null;
}

export function createContainer(state: FilePipelineState, accountName: string, name: string, now: string): SimResult {
  const account = findAccount(state, accountName);
  if (!account) {
    return fail(`Storage account ${accountName} was not found.`);
  }
  const error = validateContainerName(account, name);
  if (error) {
    return fail(error);
  }
  const next = clone(state);
  findAccount(next, accountName)!.containers.push({ name: name.trim(), createdAt: now, blobs: [] });
  return { ok: true, state: next };
}

/** Uploads lab sample files. Raises a Blob Created event when the account has an event subscription. */
export function uploadSampleFiles(
  state: FilePipelineState,
  accountName: string,
  containerName: string,
  files: string[],
  overwrite: boolean,
  now: string,
): SimResult {
  const account = findAccount(state, accountName);
  const container = findContainer(account, containerName);
  if (!account || !container) {
    return fail(`Container ${containerName} was not found.`);
  }
  if (files.length === 0) {
    return fail("Select at least one file to upload.");
  }
  const existing = files.find((file) => container.blobs.some((blob) => blob.name === file));
  if (existing && !overwrite) {
    return fail(`The specified blob already exists: ${existing}. Select "Overwrite if files already exist" to replace it.`);
  }
  const next = clone(state);
  for (const file of files) {
    const sample = SAMPLE_FILES.find((item) => item.name === file);
    if (!sample) {
      return fail(`${file} is not one of the sample files.`);
    }
    writeBlob(next, accountName, containerName, { name: sample.name, content: sample.content, contentType: "text/csv", source: "upload" }, now);
  }
  return { ok: true, state: next };
}

/** Writes a blob and, if the account has subscriptions, queues a Blob Created event in Event Grid. */
function writeBlob(
  state: FilePipelineState,
  accountName: string,
  containerName: string,
  blob: { name: string; content: string; contentType: string; source: Blob["source"] },
  now: string,
) {
  const container = findContainer(findAccount(state, accountName), containerName)!;
  const eventRaised = subscriptionsFor(state, accountName).length > 0;
  const entry: Blob = { ...blob, sizeBytes: blob.content.length, lastModified: now, eventRaised };
  const index = container.blobs.findIndex((item) => item.name === blob.name);
  if (index >= 0) {
    container.blobs[index] = entry;
  } else {
    container.blobs.push(entry);
  }
  if (eventRaised) {
    state.counter += 1;
    state.pendingEvents.push({
      id: fakeGuid(`event-${state.counter}`),
      type: BLOB_CREATED,
      account: accountName,
      container: containerName,
      blob: blob.name,
      subject: blobSubject(containerName, blob.name),
      time: now,
      contentLength: entry.sizeBytes,
    });
  }
}

/* ------------------------------------------------------------------------ */
/* Service Bus                                                               */
/* ------------------------------------------------------------------------ */

export function validateNamespaceName(state: FilePipelineState, name: string): string | null {
  const value = name.trim();
  if (!value) {
    return "The value must not be empty.";
  }
  if (value.length < 6 || value.length > 50) {
    return "The namespace name must be between 6 and 50 characters long.";
  }
  if (!/^[A-Za-z][A-Za-z0-9-]*[A-Za-z0-9]$/.test(value)) {
    return "The namespace name can contain only letters, numbers, and hyphens. It must start with a letter, and it must end with a letter or number.";
  }
  if (/-(sb|mgmt)$/i.test(value)) {
    return "The namespace name can't end with -sb or -mgmt.";
  }
  if (TAKEN_NAMESPACE_NAMES.includes(value.toLowerCase()) || state.namespaces.some((item) => item.name.toLowerCase() === value.toLowerCase())) {
    return `The namespace ${value}.servicebus.windows.net is already in use. Namespace names are unique across all of Azure.`;
  }
  return null;
}

export interface CreateNamespaceInput {
  name: string;
  tier: ServiceBusTier;
}

export function createNamespace(state: FilePipelineState, input: CreateNamespaceInput, now: string): SimResult {
  const error = validateNamespaceName(state, input.name);
  if (error) {
    return fail(error);
  }
  if (input.tier === "Premium") {
    return fail("The Premium tier isn't part of this lab. Choose Basic or Standard.");
  }
  const next = clone(state);
  next.namespaces.push({ name: input.name.trim(), resourceGroup: RESOURCE_GROUP, tier: input.tier, createdAt: now, queues: [], roleAssignments: [] });
  return { ok: true, state: next };
}

export interface QueueInput {
  name: string;
  maxSizeGb: number;
  maxDeliveryCount: number;
  lockDurationSeconds: number;
  ttlDays: number;
  deadLetterOnExpiration: boolean;
}

export const defaultQueueInput = (): QueueInput => ({
  name: "",
  maxSizeGb: 1,
  maxDeliveryCount: 10,
  lockDurationSeconds: 60,
  ttlDays: 14,
  deadLetterOnExpiration: false,
});

export interface QueueErrors {
  name: string | null;
  maxDeliveryCount: string | null;
  ttlDays: string | null;
}

export function validateQueue(namespace: Namespace, input: QueueInput, existing?: string): QueueErrors {
  const name = input.name.trim();
  let nameError: string | null = null;
  if (!existing) {
    if (!name) {
      nameError = "The value must not be empty.";
    } else if (name.length > 260 || !/^[A-Za-z0-9](?:[A-Za-z0-9._/-]*[A-Za-z0-9])?$/.test(name)) {
      nameError = "The queue name can contain only letters, numbers, periods, hyphens, underscores and forward slashes, and must start and end with a letter or number.";
    } else if (findQueue(namespace, name)) {
      nameError = `A queue named ${name} already exists in ${namespace.name}.`;
    }
  }
  const count = input.maxDeliveryCount;
  const countError =
    !Number.isInteger(count) || count < 1 || count > 2000 ? "Max delivery count must be a whole number between 1 and 2000." : null;
  const ttl = input.ttlDays;
  const ttlError = !Number.isInteger(ttl) || ttl < 1 || ttl > 14 ? (namespace.tier === "Basic" ? "On the Basic tier, message time to live can be 1 to 14 days." : "Enter a time to live between 1 and 14 days.") : null;
  return { name: nameError, maxDeliveryCount: countError, ttlDays: ttlError };
}

const firstError = (errors: QueueErrors) => errors.name ?? errors.maxDeliveryCount ?? errors.ttlDays;

export function createQueue(state: FilePipelineState, namespaceName: string, input: QueueInput, now: string): SimResult {
  const namespace = findNamespace(state, namespaceName);
  if (!namespace) {
    return fail(`Namespace ${namespaceName} was not found.`);
  }
  const error = firstError(validateQueue(namespace, input));
  if (error) {
    return fail(error);
  }
  const next = clone(state);
  findNamespace(next, namespaceName)!.queues.push({
    name: input.name.trim(),
    maxSizeGb: input.maxSizeGb,
    maxDeliveryCount: input.maxDeliveryCount,
    lockDurationSeconds: input.lockDurationSeconds,
    ttlDays: input.ttlDays,
    deadLetterOnExpiration: input.deadLetterOnExpiration,
    createdAt: now,
    active: [],
    deadLetter: [],
  });
  return { ok: true, state: next };
}

export function updateQueue(
  state: FilePipelineState,
  namespaceName: string,
  queueName: string,
  input: Pick<QueueInput, "maxDeliveryCount" | "lockDurationSeconds" | "ttlDays" | "deadLetterOnExpiration">,
): SimResult {
  const namespace = findNamespace(state, namespaceName);
  const queue = findQueue(namespace, queueName);
  if (!namespace || !queue) {
    return fail(`Queue ${queueName} was not found.`);
  }
  const error = firstError(validateQueue(namespace, { ...input, name: queueName, maxSizeGb: queue.maxSizeGb }, queueName));
  if (error) {
    return fail(error);
  }
  const next = clone(state);
  Object.assign(findQueue(findNamespace(next, namespaceName), queueName)!, input);
  return { ok: true, state: next };
}

/* ------------------------------------------------------------------------ */
/* Event Grid                                                                */
/* ------------------------------------------------------------------------ */

export interface EventSubscriptionInput {
  name: string;
  schema: EventSchema;
  systemTopicName: string;
  eventTypes: string[];
  endpoint: { namespace: string; queue: string } | null;
  subject: SubjectFilter;
}

export const defaultSubjectFilter = (): SubjectFilter => ({ enabled: false, beginsWith: "", endsWith: "", caseSensitive: false });

export interface EventSubscriptionErrors {
  name: string | null;
  systemTopicName: string | null;
  eventTypes: string | null;
  endpoint: string | null;
  subject: string | null;
}

export function validateEventSubscription(state: FilePipelineState, accountName: string, input: EventSubscriptionInput): EventSubscriptionErrors {
  const name = input.name.trim();
  const topic = findSystemTopic(state, accountName);
  const topicName = input.systemTopicName.trim();
  let nameError: string | null = null;
  if (!name) {
    nameError = "The value must not be empty.";
  } else if (!/^[A-Za-z0-9-]{3,64}$/.test(name)) {
    nameError = "Event subscription name must be between 3 and 64 characters and use letters, numbers and hyphens only.";
  } else if (findSubscription(state, name)) {
    nameError = `An event subscription named ${name} already exists.`;
  }
  let topicError: string | null = null;
  if (!topic) {
    if (!topicName) {
      topicError = "Enter a name for the system topic. Event Grid creates it for this storage account.";
    } else if (!/^[A-Za-z0-9-]{3,128}$/.test(topicName)) {
      topicError = "System topic name must be between 3 and 128 characters and use letters, numbers and hyphens only.";
    } else if (state.systemTopics.some((item) => item.name === topicName)) {
      topicError = `A system topic named ${topicName} already exists.`;
    }
  }
  const eventTypes = input.eventTypes.length === 0 ? "Select at least one event type." : null;
  let endpoint: string | null = null;
  if (!input.endpoint) {
    endpoint = "Select an endpoint: choose Configure an endpoint and pick the Service Bus queue.";
  } else if (!findQueue(findNamespace(state, input.endpoint.namespace), input.endpoint.queue)) {
    endpoint = `Queue ${input.endpoint.queue} was not found in ${input.endpoint.namespace}.`;
  }
  const subject = validateSubject(input.subject);
  return { name: nameError, systemTopicName: topicError, eventTypes, endpoint, subject };
}

function validateSubject(subject: SubjectFilter): string | null {
  if (subject.enabled && !subject.beginsWith.trim() && !subject.endsWith.trim()) {
    return "Subject filtering is enabled, but Subject Begins With and Subject Ends With are both empty. Enter a filter or turn subject filtering off.";
  }
  return null;
}

export function createEventSubscription(state: FilePipelineState, accountName: string, input: EventSubscriptionInput, now: string): SimResult {
  if (!findAccount(state, accountName)) {
    return fail(`Storage account ${accountName} was not found.`);
  }
  const errors = validateEventSubscription(state, accountName, input);
  const error = errors.name ?? errors.systemTopicName ?? errors.eventTypes ?? errors.endpoint ?? errors.subject;
  if (error) {
    return fail(error);
  }
  const next = clone(state);
  let topic = findSystemTopic(next, accountName);
  if (!topic) {
    topic = { name: input.systemTopicName.trim(), account: accountName, createdAt: now, published: 0 };
    next.systemTopics.push(topic);
  }
  next.eventSubscriptions.push({
    name: input.name.trim(),
    account: accountName,
    systemTopic: topic.name,
    schema: input.schema,
    eventTypes: [...input.eventTypes],
    endpoint: { ...input.endpoint! },
    subject: trimSubject(input.subject),
    createdAt: now,
    matched: 0,
    filtered: 0,
  });
  return { ok: true, state: next };
}

const trimSubject = (subject: SubjectFilter): SubjectFilter => ({
  ...subject,
  beginsWith: subject.enabled ? subject.beginsWith.trim() : "",
  endsWith: subject.enabled ? subject.endsWith.trim() : "",
});

/** Saves the Filters tab of an existing event subscription. */
export function updateEventSubscriptionFilters(state: FilePipelineState, name: string, eventTypes: string[], subject: SubjectFilter): SimResult {
  if (!findSubscription(state, name)) {
    return fail(`Event subscription ${name} was not found.`);
  }
  if (eventTypes.length === 0) {
    return fail("Select at least one event type.");
  }
  const error = validateSubject(subject);
  if (error) {
    return fail(error);
  }
  const next = clone(state);
  const subscription = findSubscription(next, name)!;
  subscription.eventTypes = [...eventTypes];
  subscription.subject = trimSubject(subject);
  return { ok: true, state: next };
}

export function deleteEventSubscription(state: FilePipelineState, name: string): SimResult {
  if (!findSubscription(state, name)) {
    return fail(`Event subscription ${name} was not found.`);
  }
  const next = clone(state);
  next.eventSubscriptions = next.eventSubscriptions.filter((item) => item.name !== name);
  return { ok: true, state: next };
}

export function subjectMatches(filter: SubjectFilter, subject: string): boolean {
  if (!filter.enabled) {
    return true;
  }
  const fold = (value: string) => (filter.caseSensitive ? value : value.toLowerCase());
  const text = fold(subject);
  return (!filter.beginsWith || text.startsWith(fold(filter.beginsWith))) && (!filter.endsWith || text.endsWith(fold(filter.endsWith)));
}

/* ------------------------------------------------------------------------ */
/* Function App                                                              */
/* ------------------------------------------------------------------------ */

export function validateFunctionAppName(state: FilePipelineState, name: string): string | null {
  const value = name.trim();
  if (!value) {
    return "The value must not be empty.";
  }
  if (value.length < 2 || value.length > 60 || !/^[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?$/.test(value)) {
    return "The name must be 2 to 60 characters: letters, numbers and hyphens, and it can't start or end with a hyphen.";
  }
  if (TAKEN_APP_NAMES.includes(value.toLowerCase()) || state.functionApps.some((item) => item.name.toLowerCase() === value.toLowerCase())) {
    return `The app name ${value} is not available. ${value}.azurewebsites.net is already in use, and Function App names are unique across all of Azure.`;
  }
  return null;
}

export interface CreateFunctionAppInput {
  name: string;
  plan: HostingPlan;
  runtime: Runtime;
  version: string;
}

export function createFunctionApp(state: FilePipelineState, input: CreateFunctionAppInput, now: string): SimResult {
  const error = validateFunctionAppName(state, input.name);
  if (error) {
    return fail(error);
  }
  if (!RUNTIME_VERSIONS[input.runtime]?.includes(input.version)) {
    return fail(`Version ${input.version} isn't available for ${input.runtime}.`);
  }
  const next = clone(state);
  const name = input.name.trim();
  next.functionApps.push({
    name,
    resourceGroup: RESOURCE_GROUP,
    plan: input.plan,
    runtime: input.runtime,
    version: input.version,
    createdAt: now,
    identity: { enabled: false, principalId: "" },
    functions: [],
    invocations: [],
    hostError: null,
  });
  return { ok: true, state: next };
}

export function setSystemIdentity(state: FilePipelineState, appName: string, enabled: boolean): SimResult {
  if (!findApp(state, appName)) {
    return fail(`Function app ${appName} was not found.`);
  }
  const next = clone(state);
  const app = findApp(next, appName)!;
  app.identity = { enabled, principalId: enabled ? fakeGuid(`identity-${appName}`) : "" };
  if (!enabled) {
    // Turning the identity off deletes it, and its role assignments go with it.
    for (const account of next.storageAccounts) {
      account.roleAssignments = account.roleAssignments.filter((item) => item.principal !== appName);
    }
    for (const namespace of next.namespaces) {
      namespace.roleAssignments = namespace.roleAssignments.filter((item) => item.principal !== appName);
    }
  }
  return { ok: true, state: next };
}

export interface CreateFunctionInput {
  name: string;
  template: FunctionTemplate;
  namespace: string;
  queue: string;
  auth: "identity" | "connectionString";
}

export function validateFunction(app: FunctionApp, state: FilePipelineState, input: CreateFunctionInput): string | null {
  const name = input.name.trim();
  if (!name) {
    return "New Function: the value must not be empty.";
  }
  if (!/^[A-Za-z][A-Za-z0-9_-]{0,127}$/.test(name)) {
    return "The function name must start with a letter and can contain only letters, numbers, underscores and hyphens.";
  }
  if (app.functions.some((item) => item.name.toLowerCase() === name.toLowerCase())) {
    return `A function named ${name} already exists in ${app.name}.`;
  }
  if (input.template === "ServiceBusQueueTrigger") {
    if (!findNamespace(state, input.namespace)) {
      return "Service Bus connection: select the namespace that holds the queue.";
    }
    if (!input.queue.trim()) {
      return "Queue name: the value must not be empty.";
    }
  }
  return null;
}

export function createFunction(state: FilePipelineState, appName: string, input: CreateFunctionInput, now: string): SimResult {
  const app = findApp(state, appName);
  if (!app) {
    return fail(`Function app ${appName} was not found.`);
  }
  const error = validateFunction(app, state, input);
  if (error) {
    return fail(error);
  }
  const next = clone(state);
  const serviceBus = input.template === "ServiceBusQueueTrigger";
  findApp(next, appName)!.functions.push({
    name: input.name.trim(),
    template: input.template,
    namespace: serviceBus ? input.namespace : "",
    queue: serviceBus ? input.queue.trim() : "",
    auth: input.auth,
    createdAt: now,
  });
  return { ok: true, state: next };
}

export function deleteFunction(state: FilePipelineState, appName: string, functionName: string): SimResult {
  const app = findApp(state, appName);
  if (!app || !app.functions.some((item) => item.name === functionName)) {
    return fail(`Function ${functionName} was not found.`);
  }
  const next = clone(state);
  const target = findApp(next, appName)!;
  target.functions = target.functions.filter((item) => item.name !== functionName);
  return { ok: true, state: next };
}

/** The app setting names the trigger's connection uses, like the portal creates them. */
export function connectionSettings(fn: FunctionDef): Array<{ name: string; value: string }> {
  if (fn.template !== "ServiceBusQueueTrigger") {
    return [];
  }
  const prefix = `${fn.namespace.replace(/-/g, "")}_SERVICEBUS`;
  return fn.auth === "identity"
    ? [{ name: `${prefix}__fullyQualifiedNamespace`, value: namespaceHost(fn.namespace) }]
    : [{ name: prefix, value: `Endpoint=sb://${namespaceHost(fn.namespace)}/;SharedAccessKeyName=RootManageSharedAccessKey;SharedAccessKey=(hidden)` }];
}

/* ------------------------------------------------------------------------ */
/* Role assignments                                                          */
/* ------------------------------------------------------------------------ */

export function addRoleAssignment(state: FilePipelineState, scope: { kind: ScopeKind; name: string }, role: string, appName: string): SimResult {
  if (!ROLES[scope.kind].some((item) => item.name === role)) {
    return fail("Select a role.");
  }
  const app = findApp(state, appName);
  if (!app) {
    return fail("Select a member.");
  }
  if (!app.identity.enabled) {
    return fail(`${appName} has no managed identity. Turn on the system-assigned identity in its Settings > Identity page first.`);
  }
  const next = clone(state);
  const target = scope.kind === "storage" ? findAccount(next, scope.name) : findNamespace(next, scope.name);
  if (!target) {
    return fail(`${scope.name} was not found.`);
  }
  if (target.roleAssignments.some((item) => item.role === role && item.principal === appName)) {
    return fail(`The role assignment already exists: ${appName} already has ${role} on ${scope.name}.`);
  }
  target.roleAssignments.push({ role, principal: appName, principalId: app.identity.principalId });
  return { ok: true, state: next };
}

/* ------------------------------------------------------------------------ */
/* Processing                                                                */
/* ------------------------------------------------------------------------ */

function eventBody(event: PendingEvent, schema: EventSchema): string {
  const data = {
    api: "PutBlob",
    contentType: event.blob.endsWith(".json") ? "application/json" : "text/csv",
    contentLength: event.contentLength,
    blobType: "BlockBlob",
    url: blobUrl(event.account, event.container, event.blob),
  };
  const body =
    schema === "EventGridSchema"
      ? {
          topic: accountResourceId(event.account),
          subject: event.subject,
          eventType: event.type,
          id: event.id,
          data,
          dataVersion: "",
          metadataVersion: "1",
          eventTime: event.time,
        }
      : { specversion: "1.0", type: event.type, source: accountResourceId(event.account), id: event.id, time: event.time, subject: event.subject, data };
  return JSON.stringify(body, null, 2);
}

/** Parses an invoice CSV. Returns a summary or the first problem found. */
export function summarizeInvoice(content: string): { ok: true; summary: Record<string, unknown> } | { ok: false; error: string } {
  const lines = content.split("\n").map((line) => line.trim()).filter(Boolean);
  if (lines[0] !== "invoice_id,vendor,description,amount") {
    return { ok: false, error: "Line 1: expected the header invoice_id,vendor,description,amount." };
  }
  let total = 0;
  const items: Array<{ description: string; amount: number }> = [];
  for (let index = 1; index < lines.length; index += 1) {
    const columns = lines[index].split(",");
    if (columns.length !== 4) {
      return { ok: false, error: `Line ${index + 1}: expected 4 comma-separated columns but found ${columns.length}.` };
    }
    const amount = Number(columns[3]);
    if (columns[3].trim() === "" || !Number.isFinite(amount)) {
      return { ok: false, error: `Line ${index + 1}: amount '${columns[3]}' is not a number.` };
    }
    total += amount;
    items.push({ description: columns[2], amount });
  }
  const first = lines[1]?.split(",") ?? [];
  return {
    ok: true,
    summary: { invoiceId: first[0] ?? "", vendor: first[1] ?? "", lineItems: items.length, total: Math.round(total * 100) / 100, currency: "USD" },
  };
}

const outputName = (blob: string) => `${blob.replace(/\.[^.]+$/, "")}.json`;

/** Runs the processor for one message. Returns the written blob or the error. */
function runProcessor(state: FilePipelineState, app: FunctionApp, message: Message): { ok: true; output: string } | { ok: false; error: string } {
  const account = findAccount(state, message.account);
  if (!app.identity.enabled) {
    return { ok: false, error: "ManagedIdentityCredential authentication unavailable. No managed identity is turned on for this function app, so it can't sign in to Blob Storage." };
  }
  if (!account || !hasRole(account.roleAssignments, app.name, STORAGE_READ_ROLES)) {
    return {
      ok: false,
      error: `Reading ${message.container}/${message.blob} failed: 403 AuthorizationPermissionMismatch. This request is not authorized to perform this operation using this permission. The identity of ${app.name} has no blob data role on ${message.account}.`,
    };
  }
  const blob = findContainer(account, message.container)?.blobs.find((item) => item.name === message.blob);
  if (!blob) {
    return { ok: false, error: `404 BlobNotFound: The specified blob ${message.container}/${message.blob} does not exist.` };
  }
  let summary: Record<string, unknown>;
  if (blob.name.endsWith(".json")) {
    // The code treats a .json file as a summary that's already done and rewrites it.
    summary = JSON.parse(blob.content) as Record<string, unknown>;
  } else {
    const parsed = summarizeInvoice(blob.content);
    if (!parsed.ok) {
      return { ok: false, error: `InvoiceParseError in ${message.blob}: ${parsed.error}` };
    }
    summary = { ...parsed.summary, sourceBlob: `${message.container}/${message.blob}` };
  }
  if (!hasRole(account.roleAssignments, app.name, STORAGE_WRITE_ROLES)) {
    return {
      ok: false,
      error: `Uploading ${PROCESSED}/${outputName(message.blob)} failed: 403 AuthorizationPermissionMismatch. This request is not authorized to perform this operation using this permission. Storage Blob Data Reader can read blobs but not write them.`,
    };
  }
  if (!findContainer(account, PROCESSED)) {
    return { ok: false, error: `404 ContainerNotFound: The specified container ${PROCESSED} does not exist in ${account.name}.` };
  }
  return { ok: true, output: JSON.stringify(summary, null, 2) };
}

function listenerError(state: FilePipelineState, app: FunctionApp, fn: FunctionDef): string | null {
  const namespace = findNamespace(state, fn.namespace);
  const host = namespaceHost(fn.namespace);
  if (!namespace || !findQueue(namespace, fn.queue)) {
    return `The listener for function 'Functions.${fn.name}' was unable to start. The messaging entity 'sb://${host}/${fn.queue}' could not be found.`;
  }
  if (fn.auth === "connectionString") {
    return null;
  }
  if (!app.identity.enabled) {
    return `The listener for function 'Functions.${fn.name}' was unable to start. ManagedIdentityCredential authentication unavailable: ${app.name} has no managed identity turned on.`;
  }
  if (!hasRole(namespace.roleAssignments, app.name, RECEIVE_ROLES)) {
    return `The listener for function 'Functions.${fn.name}' was unable to start. Unauthorized access. 'Listen' claim(s) are required to perform this operation. Resource: 'sb://${host}/${fn.queue}'.`;
  }
  return null;
}

/**
 * One simulated pass through the pipeline: Event Grid delivers every pending
 * event to matching subscriptions, then each Service Bus trigger takes one
 * delivery attempt at every active message in its queue.
 */
export function processPendingEvents(state: FilePipelineState, now: string): SimResult {
  const next = clone(state);
  const report: string[] = [];
  next.runs += 1;

  // 1. Event Grid
  const events = next.pendingEvents;
  next.pendingEvents = [];
  for (const event of events) {
    const topic = findSystemTopic(next, event.account);
    if (topic) {
      topic.published += 1;
    }
    for (const subscription of subscriptionsFor(next, event.account)) {
      const path = `${event.container}/${event.blob}`;
      if (!subscription.eventTypes.includes(event.type) || !subjectMatches(subscription.subject, event.subject)) {
        subscription.filtered += 1;
        next.deliveries.push({ eventId: event.id, subject: event.subject, subscription: subscription.name, outcome: "Filtered out", detail: "The subject or event type didn't match the filters.", time: now });
        report.push(`Event Grid: ${path} was filtered out by ${subscription.name}.`);
        continue;
      }
      const queue = findQueue(findNamespace(next, subscription.endpoint.namespace), subscription.endpoint.queue);
      if (!queue) {
        next.deliveries.push({ eventId: event.id, subject: event.subject, subscription: subscription.name, outcome: "Failed", detail: `Queue ${subscription.endpoint.queue} was not found.`, time: now });
        report.push(`Event Grid: delivering ${path} failed because queue ${subscription.endpoint.queue} was not found.`);
        continue;
      }
      subscription.matched += 1;
      next.counter += 1;
      queue.active.push({
        sequenceNumber: next.counter,
        messageId: fakeGuid(`message-${next.counter}`).replace(/-/g, ""),
        subject: event.subject,
        account: event.account,
        container: event.container,
        blob: event.blob,
        body: eventBody(event, subscription.schema),
        enqueuedTime: now,
        deliveryCount: 0,
      });
      next.deliveries.push({ eventId: event.id, subject: event.subject, subscription: subscription.name, outcome: "Delivered", detail: `Sent to Service Bus queue ${queue.name}.`, time: now });
      if (event.container === PROCESSED) {
        next.loopEvents += 1;
        report.push(`Event Grid: ${path} was written by the function, and ${subscription.name} sent it back to ${queue.name}. That's a loop.`);
      } else {
        report.push(`Event Grid: ${path} was delivered to ${queue.name}.`);
      }
    }
  }

  // 2. Functions
  for (const app of next.functionApps) {
    app.hostError = null;
    for (const fn of app.functions.filter((item) => item.template === "ServiceBusQueueTrigger")) {
      const error = listenerError(next, app, fn);
      if (error) {
        app.hostError = error;
        const waiting = findQueue(findNamespace(next, fn.namespace), fn.queue)?.active.length ?? 0;
        report.push(`${app.name}: ${error}${waiting ? ` ${waiting} message${waiting === 1 ? "" : "s"} stay in the queue.` : ""}`);
        continue;
      }
      const queue = findQueue(findNamespace(next, fn.namespace), fn.queue)!;
      const batch = queue.active;
      queue.active = [];
      for (const message of batch) {
        message.deliveryCount += 1;
        const result = runProcessor(next, app, message);
        next.counter += 1;
        const path = `${message.container}/${message.blob}`;
        if (result.ok) {
          const output = outputName(message.blob);
          writeBlob(next, message.account, PROCESSED, { name: output, content: result.output, contentType: "application/json", source: "function" }, now);
          app.invocations.unshift({
            id: fakeGuid(`invocation-${next.counter}`),
            functionName: fn.name,
            date: now,
            status: "Success",
            blob: path,
            deliveryCount: message.deliveryCount,
            durationMs: 180 + (next.counter % 7) * 23,
            message: `Wrote ${PROCESSED}/${output}.`,
          });
          report.push(`${fn.name}: processed ${path} and wrote ${PROCESSED}/${output}.`);
          continue;
        }
        app.invocations.unshift({
          id: fakeGuid(`invocation-${next.counter}`),
          functionName: fn.name,
          date: now,
          status: "Error",
          blob: path,
          deliveryCount: message.deliveryCount,
          durationMs: 95 + (next.counter % 5) * 17,
          message: result.error,
        });
        if (message.deliveryCount >= queue.maxDeliveryCount) {
          message.deadLetterReason = "MaxDeliveryCountExceeded";
          message.deadLetterErrorDescription = `Message could not be consumed after ${queue.maxDeliveryCount} delivery attempts.`;
          queue.deadLetter.push(message);
          report.push(`${fn.name}: ${path} failed on delivery ${message.deliveryCount} of ${queue.maxDeliveryCount} and moved to the dead-letter queue.`);
        } else {
          queue.active.push(message);
          report.push(`${fn.name}: ${path} failed on delivery ${message.deliveryCount} of ${queue.maxDeliveryCount}. The message goes back to the queue for another try.`);
        }
      }
    }
  }

  if (report.length === 0) {
    report.push("Nothing to process: there are no pending events and no messages waiting for a function.");
  }
  next.lastRun = report;
  return { ok: true, state: next };
}

/** Pending events and active messages: what the next run would work on. */
export function pipelineBacklog(state: FilePipelineState): { events: number; messages: number } {
  return {
    events: state.pendingEvents.length,
    messages: state.namespaces.reduce((sum, namespace) => sum + namespace.queues.reduce((total, queue) => total + queue.active.length, 0), 0),
  };
}

/* ------------------------------------------------------------------------ */
/* Tasks                                                                     */
/* ------------------------------------------------------------------------ */

const sameText = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

function subscriptionProblem(state: FilePipelineState, subscription: EventSubscription): string | null {
  const types = subscription.eventTypes;
  if (!types.includes(BLOB_CREATED)) {
    return `${subscription.name} doesn't include Blob Created, so new uploads never reach the queue. Select Blob Created on its Filters tab.`;
  }
  if (types.length > 1) {
    const extra = types.filter((type) => type !== BLOB_CREATED).map(eventTypeLabel).join(", ");
    return `${subscription.name} also sends ${extra}. Only new files need a summary, so a delete would queue a job for a file that's gone. Keep only Blob Created in Filter to Event Types.`;
  }
  if (subscription.endpoint.queue !== QUEUE_NAME || !findQueue(findNamespace(state, subscription.endpoint.namespace), QUEUE_NAME)) {
    return `${subscription.name} sends events to ${subscription.endpoint.queue}. Delete it and create one whose endpoint is the Service Bus queue ${QUEUE_NAME}.`;
  }
  if (subscription.schema !== "EventGridSchema") {
    return `${subscription.name} uses the Cloud Event Schema, but the processor reads Event Grid Schema fields. The schema can't be changed after creation: delete it and create one with Event Grid Schema.`;
  }
  if (!subscription.subject.enabled || (!subscription.subject.beginsWith && !subscription.subject.endsWith)) {
    const loop = state.loopEvents > 0 ? ` It already happened ${state.loopEvents} time${state.loopEvents === 1 ? "" : "s"}.` : "";
    return `${subscription.name} has no subject filter. The function's own writes to processed/ raise Blob Created events too, and they go back into the queue: an endless loop.${loop} On its Filters tab, choose Enable subject filtering and set Subject Begins With to ${SUBJECT_PREFIX}`;
  }
  const begins = subscription.subject.beginsWith;
  if (!sameText(begins, SUBJECT_PREFIX)) {
    const missingSlash = sameText(`${begins}/`, SUBJECT_PREFIX);
    return missingSlash
      ? `Subject Begins With is ${begins}. Without the trailing slash it also matches a container named uploads-archive. Use ${SUBJECT_PREFIX}`
      : `Subject Begins With is '${begins}', which doesn't match only the uploads container. Blob subjects look like /blobServices/default/containers/<container>/blobs/<name>, so use ${SUBJECT_PREFIX}`;
  }
  if (subscription.subject.caseSensitive && begins !== SUBJECT_PREFIX) {
    return `Case-sensitive matching is on, and '${begins}' doesn't match the subject's case. Use ${SUBJECT_PREFIX} exactly.`;
  }
  const ends = subscription.subject.endsWith;
  if (ends && !sameText(ends, ".csv")) {
    return `Subject Ends With is '${ends}', so invoice .csv files never match. Clear it, or use .csv.`;
  }
  return null;
}

export const goodSubscription = (state: FilePipelineState) => state.eventSubscriptions.find((item) => subscriptionProblem(state, item) === null);

function functionProblem(state: FilePipelineState, app: FunctionApp): string | null {
  const fn = app.functions.find((item) => item.template === "ServiceBusQueueTrigger" && item.queue === QUEUE_NAME) ?? app.functions.find((item) => item.template === "ServiceBusQueueTrigger") ?? app.functions[0];
  if (!fn) {
    return `${app.name} has no functions yet. Open Functions and choose Create function.`;
  }
  if (fn.template !== "ServiceBusQueueTrigger") {
    return `${fn.name} uses the ${templateLabel(fn.template)} template. The jobs wait in a Service Bus queue, so create a function from the Azure Service Bus Queue trigger template.`;
  }
  if (fn.queue !== QUEUE_NAME || !findQueue(findNamespace(state, fn.namespace), QUEUE_NAME)) {
    return `${fn.name} listens to the queue '${fn.queue}' in ${fn.namespace}. Delete it and create one whose Queue name is ${QUEUE_NAME}, in the namespace that holds it.`;
  }
  if (fn.name !== FUNCTION_NAME) {
    return `The function is named ${fn.name}. Name it ${FUNCTION_NAME} so the trace and the project match: delete it and create it again.`;
  }
  if (fn.auth !== "identity") {
    return `${fn.name} connects with a connection string, which keeps a shared access key in the app settings. Prefer the managed identity: delete the function and create it again with Managed identity authentication.`;
  }
  if (!app.identity.enabled) {
    return `${app.name} has no managed identity yet. Turn on the system-assigned identity in Settings > Identity, then give it roles.`;
  }
  const namespace = findNamespace(state, fn.namespace)!;
  const busRoles = rolesFor(namespace.roleAssignments, app.name);
  if (!busRoles.includes(RECEIVER_ROLE)) {
    return busRoles.includes("Azure Service Bus Data Owner")
      ? `Azure Service Bus Data Owner works, but it can also send messages and manage ${namespace.name}. Give ${app.name} only ${RECEIVER_ROLE} (least privilege).`
      : `${app.name} can't receive from ${namespace.name}. On the namespace, open Access control (IAM) > + Add > Add role assignment and give its managed identity ${RECEIVER_ROLE}.`;
  }
  const account = labAccount(state);
  const blobRoles = account ? rolesFor(account.roleAssignments, app.name) : [];
  if (!blobRoles.includes(BLOB_CONTRIBUTOR_ROLE)) {
    if (blobRoles.includes("Storage Blob Data Owner")) {
      return `Storage Blob Data Owner works, but it can also manage access control on ${account?.name}. Give ${app.name} only ${BLOB_CONTRIBUTOR_ROLE} (least privilege).`;
    }
    if (blobRoles.includes("Storage Blob Data Reader")) {
      return `Storage Blob Data Reader lets ${app.name} read uploads but not write summaries to processed. Give it ${BLOB_CONTRIBUTOR_ROLE} on ${account?.name}.`;
    }
    return `${app.name} can't read uploads or write summaries yet. On the storage account${account ? ` ${account.name}` : ""}, open Access control (IAM) > + Add > Add role assignment and give its managed identity ${BLOB_CONTRIBUTOR_ROLE}.`;
  }
  return null;
}

export const goodFunctionApp = (state: FilePipelineState) => state.functionApps.find((app) => functionProblem(state, app) === null);

function processedOutput(state: FilePipelineState): Blob | undefined {
  return findContainer(labAccount(state), PROCESSED)?.blobs.find((blob) => blob.name === "invoice-1001.json" && blob.source === "function");
}

function deadLettered(state: FilePipelineState, blob: string): Message | undefined {
  return labQueue(state)?.queue.deadLetter.find(
    (message) => message.container === UPLOADS && message.blob === blob && message.deadLetterReason === "MaxDeliveryCountExceeded",
  );
}

/** Loop work still in flight: messages or matching events for blobs in processed/. */
export function loopActive(state: FilePipelineState): boolean {
  const messages = state.namespaces.some((namespace) => namespace.queues.some((queue) => queue.active.some((message) => message.container === PROCESSED)));
  const events = state.pendingEvents.some(
    (event) =>
      event.container === PROCESSED &&
      subscriptionsFor(state, event.account).some((item) => item.eventTypes.includes(event.type) && subjectMatches(item.subject, event.subject)),
  );
  return messages || events;
}

function lastError(state: FilePipelineState, blob: string): string | undefined {
  for (const app of state.functionApps) {
    const found = app.invocations.find((item) => item.blob === `${UPLOADS}/${blob}` && item.status === "Error");
    if (found) {
      return found.message;
    }
  }
  return undefined;
}

function testProblem(state: FilePipelineState): string | null {
  const account = labAccount(state);
  const uploads = findContainer(account, UPLOADS);
  const host = state.functionApps.find((app) => app.hostError);
  if (loopActive(state)) {
    return `Loop: the function's summaries in processed/ are raising events that go back into ${QUEUE_NAME}. Add the subject filter ${SUBJECT_PREFIX} to the event subscription, then process again until the loop drains.`;
  }
  const silent = uploads?.blobs.find((blob) => !blob.eventRaised && SAMPLE_FILES.some((file) => file.name === blob.name));
  if (silent && !processedOutput(state) && !deadLettered(state, silent.name)) {
    return `${silent.name} was uploaded before the event subscription existed, so it raised no event. Upload it again with "Overwrite if files already exist" selected.`;
  }
  if (host) {
    return `${host.name} can't receive messages: ${host.hostError} Fix the function's setup from task 4, then process again.`;
  }
  const good = deadLettered(state, "invoice-1001.csv");
  if (good && !processedOutput(state)) {
    return `The good file invoice-1001.csv was dead-lettered too. Last error: ${lastError(state, "invoice-1001.csv") ?? "unknown"} Fix the cause, then upload it again.`;
  }
  const queue = labQueue(state)?.queue;
  const retrying = queue?.active.find((message) => message.blob === "invoice-1002.csv");
  if (retrying && retrying.deliveryCount > 0 && queue) {
    return `invoice-1002.csv failed ${retrying.deliveryCount} of ${queue.maxDeliveryCount} deliveries. Process again to watch it move to the dead-letter queue.`;
  }
  const { events, messages } = pipelineBacklog(state);
  if (events + messages > 0) {
    return `${events} event${events === 1 ? "" : "s"} and ${messages} message${messages === 1 ? "" : "s"} are waiting. Choose Process pending events (simulated).`;
  }
  return null;
}

export function filePipelineAzureTasks(state: FilePipelineState): LabTask[] {
  const account = labAccount(state);
  const storageDone = state.storageAccounts.some(hasBothContainers);
  let storageHint: string | null = null;
  if (account && !storageDone) {
    const missing = [UPLOADS, PROCESSED].filter((name) => !findContainer(account, name));
    storageHint = `${dyn(account.name)} still needs the ${dyn(missing.join(" and "))} container${dyn(missing.length === 1 ? "" : "s")}. Open Data storage > Containers and choose + Container.`;
  }

  const lab = labQueue(state);
  const queueDone = Boolean(lab && lab.queue.maxDeliveryCount === 3);
  let queueHint: string | null = null;
  if (!queueDone && state.namespaces.length > 0) {
    if (!lab) {
      const other = state.namespaces.flatMap((namespace) => namespace.queues)[0];
      queueHint = other
        ? `Your queue is named ${dyn(other.name)}. The event subscription and function expect ${dyn(QUEUE_NAME)}: add a queue with that name.`
        : `Open Entities > Queues on ${dyn(state.namespaces[0].name)} and choose + Queue.`;
    } else {
      queueHint = `${dyn(QUEUE_NAME)} has a max delivery count of ${dyn(lab.queue.maxDeliveryCount)}, so a broken invoice would be retried ${dyn(lab.queue.maxDeliveryCount)} times before it's dead-lettered. Set it to 3 in Settings > Properties.`;
    }
  }

  const subscriptionDone = Boolean(goodSubscription(state));
  const lastSubscription = state.eventSubscriptions[state.eventSubscriptions.length - 1];
  const subscriptionHint = !subscriptionDone && lastSubscription ? subscriptionProblem(state, lastSubscription) : null;

  const functionDone = Boolean(goodFunctionApp(state));
  const functionHint = !functionDone && state.functionApps.length > 0 ? functionProblem(state, state.functionApps[state.functionApps.length - 1]) : null;

  const testDone = Boolean(processedOutput(state) && deadLettered(state, "invoice-1002.csv") && !loopActive(state) && subscriptionDone);
  let testHint: string | null = null;
  if (!testDone) {
    testHint = testProblem(state);
    if (!testHint && processedOutput(state) && deadLettered(state, "invoice-1002.csv") && !subscriptionDone) {
      testHint = "Both files went through, but the event subscription still needs the uploads subject filter (task 3) so the function can't loop.";
    }
  }

  return [
    {
      id: "create-storage",
      title: "Create the storage account and containers",
      detail: `Create a Standard storage account in ${RESOURCE_GROUP} with a globally unique name (3 to 24 lowercase letters and numbers). Then, in Data storage > Containers, add two private containers: ${UPLOADS} and ${PROCESSED}.`,
      done: storageDone,
      hint: storageHint,
    },
    {
      id: "create-queue",
      title: "Create the Service Bus queue",
      detail: `Create a Service Bus namespace (the Basic tier supports queues). On the namespace, open Entities > Queues and add ${QUEUE_NAME} with a max delivery count of 3, a lock duration such as 1 minute, and dead-lettering on message expiration.`,
      done: queueDone,
      hint: queueHint,
    },
    {
      id: "create-subscription",
      title: "Subscribe to blob-created events",
      detail: `On the storage account's Events page, add an event subscription with the Event Grid Schema and a new system topic. Keep only Blob Created, send events to the Service Bus queue ${QUEUE_NAME}, and on the Filters tab enable subject filtering with Subject Begins With ${SUBJECT_PREFIX}`,
      done: subscriptionDone,
      hint: subscriptionHint,
    },
    {
      id: "create-function",
      title: "Connect the processor function",
      detail: `Create a Function App (Flex Consumption or Consumption, Node.js or Python). Add the function ${FUNCTION_NAME} from the Azure Service Bus Queue trigger template on ${QUEUE_NAME} with managed identity authentication. Turn on its system-assigned identity, then give it ${RECEIVER_ROLE} on the namespace and ${BLOB_CONTRIBUTOR_ROLE} on the storage account.`,
      done: functionDone,
      hint: functionHint,
    },
    {
      id: "test-pipeline",
      title: "Trace good and bad files through the pipeline",
      detail: `Upload invoice-1001.csv (valid) and invoice-1002.csv (malformed) to ${UPLOADS}, then choose Process pending events (simulated) until the good file has a summary in ${PROCESSED} and the bad one is in the dead-letter queue. Check the queue's Service Bus Explorer and the function's Invocations.`,
      done: testDone,
      hint: testHint,
    },
  ];
}

/* ------------------------------------------------------------------------ */
/* Project                                                                   */
/* ------------------------------------------------------------------------ */

export function filePipelineAzureResources(state: FilePipelineState): ProjectResource[] {
  const account = labAccount(state);
  const lab = labQueue(state);
  const subscription = goodSubscription(state) ?? state.eventSubscriptions[state.eventSubscriptions.length - 1];
  const app = goodFunctionApp(state) ?? state.functionApps[0];
  const fn = app?.functions.find((item) => item.template === "ServiceBusQueueTrigger") ?? app?.functions[0];
  const processed = findContainer(account, PROCESSED)?.blobs.filter((blob) => blob.source === "function").length ?? 0;
  const dead = lab?.queue.deadLetter.length ?? 0;
  const redundancy = account?.redundancy ?? "";
  const filterText = subscription
    ? [
        subscription.eventTypes.map(eventTypeLabel).join(", "),
        subscription.subject.enabled && subscription.subject.beginsWith ? `subject begins with ${subscription.subject.beginsWith}` : "no subject filter",
      ].join("; ")
    : "";
  return [
    {
      label: "Storage account",
      value: account
        ? `${account.name} (Standard, ${redundancy}) in ${account.resourceGroup}; private containers ${account.containers.map((item) => item.name).join(" and ") || "none"}`
        : "None",
    },
    {
      label: "Service Bus queue",
      value: lab
        ? `${lab.namespace.name}/${lab.queue.name} (${lab.namespace.tier} tier): max delivery count ${lab.queue.maxDeliveryCount}, lock duration ${lockLabel(lab.queue.lockDurationSeconds)}, dead-letter on expiration ${lab.queue.deadLetterOnExpiration ? "on" : "off"}`
        : "None",
    },
    {
      label: "Event subscription",
      value: subscription
        ? `${subscription.name} on system topic ${subscription.systemTopic} to Service Bus queue ${subscription.endpoint.queue}: ${filterText}`
        : "None",
    },
    {
      label: "Function App",
      value: app
        ? `${app.name} (${app.plan}, ${app.runtime} ${app.version})${fn ? `: ${fn.name}, ${templateLabel(fn.template)}${fn.queue ? ` on ${fn.queue}` : ""}` : ""}`
        : "None",
    },
    {
      label: "Managed identity access",
      value:
        app && app.identity.enabled
          ? [
              ...(lab ? rolesFor(lab.namespace.roleAssignments, app.name).map((role) => `${role} on ${lab.namespace.name}`) : []),
              ...(account ? rolesFor(account.roleAssignments, app.name).map((role) => `${role} on ${account.name}`) : []),
            ].join("; ") || "System-assigned identity with no roles"
          : "None",
    },
    {
      label: "Pipeline results",
      value: `${processed} summar${processed === 1 ? "y" : "ies"} written to ${PROCESSED}; ${dead} message${dead === 1 ? "" : "s"} dead-lettered${dead ? " (MaxDeliveryCountExceeded)" : ""}`,
    },
  ];
}
