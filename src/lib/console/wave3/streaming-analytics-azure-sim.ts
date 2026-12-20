import { dyn } from "../../labs/guide-text";
/**
 * Simulator for the Azure clickstream analytics lab.
 *
 * The lab wires Event Hubs partitions and consumer groups to a Stream
 * Analytics job, lands curated windows and malformed records in an ADLS Gen2
 * lake, and exposes the results through Synapse serverless SQL. All actions
 * are pure functions and time only moves when the learner starts the job,
 * sends a sample batch, or runs validation.
 */
import type { LabTask } from "@/lib/labs/project";
import type { ProjectResource } from "@/lib/labs/types";

/* ------------------------------------------------------------------------ */
/* Constants                                                                 */
/* ------------------------------------------------------------------------ */

export const SUBSCRIPTION = "Sandbox subscription";
export const SUBSCRIPTION_ID = "7c1d48e2-2e6a-4d9b-b7c1-0f6a2d5e9b31";
export const RESOURCE_GROUP = "rg-clickstream-analytics";
export const REGION = "eastus";
export const REGION_LABEL = "East US";

export const NAMESPACE_NAME = "eh-clickstream-lab";
export const EVENT_HUB_NAME = "clickstream";
export const CONSUMER_GROUP_NAME = "analytics";
export const STORAGE_ACCOUNT_NAME = "stclickstreamlab";
export const RAW_CONTAINER = "raw";
export const CURATED_CONTAINER = "curated";
export const ERRORS_CONTAINER = "errors";
export const JOB_NAME = "click-analytics";
export const INPUT_ALIAS = "click-in";
export const OUTPUT_ALIAS = "click-out";
export const ERRORS_OUTPUT_ALIAS = "errors";
export const WORKSPACE_NAME = "syn-clickstream-lab";
export const EXTERNAL_TABLE_NAME = "dbo.ClickWindows";
export const OUTPUT_PATH_PATTERN = "clicks/{date}/{time}";
export const ERRORS_PATH_PATTERN = "errors/{date}/{time}";

export const DEFAULT_STREAM_QUERY = `SELECT
    category,
    System.Timestamp() AS window_end,
    COUNT(*) AS event_count,
    SUM(CAST(duration_ms AS bigint)) AS total_duration_ms
INTO ${OUTPUT_ALIAS}
FROM ${INPUT_ALIAS} TIMESTAMP BY event_time
GROUP BY category, TumblingWindow(second, 60);`;

export const VALIDATION_SUMMARY_QUERY =
  "SELECT COUNT(*) AS total_windows, SUM(event_count) AS total_events FROM dbo.ClickWindows;";
export const VALIDATION_STATUS_QUERY =
  "SELECT status, COUNT(*) AS records FROM dbo.PipelineValidation GROUP BY status;";

export function defaultSynapseQuery(account: string): string {
  return `-- Synapse serverless SQL: describe curated files without copying them.
IF NOT EXISTS (SELECT * FROM sys.external_file_formats WHERE name = 'ClickJsonFormat')
    CREATE EXTERNAL FILE FORMAT ClickJsonFormat
    WITH (FORMAT_TYPE = JSON);
GO
IF NOT EXISTS (SELECT * FROM sys.external_data_sources WHERE name = 'CuratedLake')
    CREATE EXTERNAL DATA SOURCE CuratedLake
    WITH (LOCATION = 'https://${account}.dfs.core.windows.net/${CURATED_CONTAINER}');
GO
CREATE EXTERNAL TABLE ${EXTERNAL_TABLE_NAME} (
    category nvarchar(64),
    window_end datetime2,
    event_count bigint,
    total_duration_ms bigint
)
WITH (
    LOCATION = '/clicks/',
    DATA_SOURCE = CuratedLake,
    FILE_FORMAT = ClickJsonFormat
);
GO
SELECT category, window_end, event_count
FROM ${EXTERNAL_TABLE_NAME};`;
}

/** Names owned by other tenants in the global Azure namespaces. */
export const TAKEN_NAMESPACE_NAMES = ["clickstream", "clickstream-events", "eh-clickstream", "events-demo"];
export const TAKEN_STORAGE_NAMES = ["clickstream", "clickstreamlake", "stclickstream", "datalake", "adlsclicks"];
export const TAKEN_WORKSPACE_NAMES = ["clickstream", "synapse-clickstream", "clicksynapse"];

export type EventHubsTier = "Basic" | "Standard" | "Premium";
export type ErrorPolicy = "Drop" | "Retry";
export type OutOfOrderAction = "Adjust" | "Drop";
export type HostingEnvironment = "cloud" | "edge";
export type EventStatus = "delivered" | "late" | "malformed";

/* ------------------------------------------------------------------------ */
/* State                                                                     */
/* ------------------------------------------------------------------------ */

export interface ConsumerGroup {
  name: string;
  createdAt: string;
}

export interface EventHub {
  name: string;
  partitionCount: number;
  retentionDays: number;
  createdAt: string;
  consumerGroups: ConsumerGroup[];
}

export interface EventHubsNamespace {
  name: string;
  resourceGroup: string;
  region: string;
  tier: EventHubsTier;
  throughputUnits: number;
  createdAt: string;
  eventHubs: EventHub[];
}

export interface DataBlob {
  name: string;
  sizeBytes: number;
  contentType: string;
  content: string;
  lastModified: string;
  source: "stream-analytics" | "synapse";
}

export interface StorageContainer {
  name: string;
  createdAt: string;
  blobs: DataBlob[];
}

export interface StorageAccount {
  name: string;
  resourceGroup: string;
  region: string;
  performance: "Standard" | "Premium";
  redundancy: "LRS" | "ZRS" | "GRS";
  accessTier: "Hot" | "Cool";
  hierarchicalNamespace: boolean;
  createdAt: string;
  containers: StorageContainer[];
}

export interface JobInput {
  name: string;
  source: "Event Hubs";
  namespace: string;
  eventHub: string;
  consumerGroup: string;
  serialization: "JSON" | "Avro" | "CSV";
  createdAt: string;
}

export interface JobOutput {
  name: string;
  sink: "Data Lake Storage Gen2" | "Blob storage";
  account: string;
  container: string;
  pathPattern: string;
  errorPolicy: ErrorPolicy;
  createdAt: string;
}

export interface EventOrdering {
  lateArrivalToleranceSeconds: number;
  outOfOrderToleranceSeconds: number;
  action: OutOfOrderAction;
}

export interface OutputWindow {
  category: string;
  windowEnd: string;
  eventCount: number;
  totalDurationMs: number;
  source: "start" | "batch";
}

export interface JobMetrics {
  inputEvents: number;
  outputEvents: number;
  lateEvents: number;
  droppedEvents: number;
  malformedEvents: number;
  watermarkDelaySeconds: number;
  throughputEventsPerSecond: number;
}

export interface StreamAnalyticsJob {
  name: string;
  resourceGroup: string;
  region: string;
  hosting: HostingEnvironment;
  streamingUnits: number;
  createdAt: string;
  status: "Created" | "Running" | "Stopped";
  inputs: JobInput[];
  outputs: JobOutput[];
  query: string;
  querySaved: boolean;
  eventOrdering: EventOrdering;
  runs: number;
  startedAt: string | null;
  windows: OutputWindow[];
  metrics: JobMetrics;
}

export interface ClickEvent {
  id: string;
  status: EventStatus;
  partition: number;
  category: string;
  partitionKey: string;
  latencySeconds: number;
  detail: string;
}

export interface EventBatch {
  id: number;
  sentAt: string;
  events: ClickEvent[];
  /** Partition 0 received most events, a deliberately skewed distribution. */
  hotPartition: boolean;
}

export interface ValidationReport {
  green: boolean;
  totalWindows: number;
  sumEventCount: number;
  delivered: number;
  malformed: number;
  late: number;
  dropped: number;
  throughputEventsPerSecond: number;
  streamingUnits: number;
  statusRows: Array<{ status: EventStatus; records: number }>;
  checks: Array<{ label: string; ok: boolean; detail: string }>;
  generatedAt: string;
}

export interface SynapseWorkspace {
  name: string;
  resourceGroup: string;
  region: string;
  account: string;
  fileSystem: string;
  sqlAdmin: string;
  managedIdentity: boolean;
  createdAt: string;
  externalQueryRan: boolean;
  externalTable: string | null;
  sqlQuery: string;
  queryRuns: number;
  lastResults: OutputWindow[];
  summaryQueryRan: boolean;
  statusQueryRan: boolean;
  validationRuns: number;
  validationReport: ValidationReport | null;
}

export interface StreamingAnalyticsState {
  namespaces: EventHubsNamespace[];
  storageAccounts: StorageAccount[];
  jobs: StreamAnalyticsJob[];
  workspaces: SynapseWorkspace[];
  batches: EventBatch[];
  counter: number;
}

export type SimResult = { ok: true; state: StreamingAnalyticsState } | { ok: false; error: string };

export function createInitialStreamingAnalyticsState(): StreamingAnalyticsState {
  return {
    namespaces: [],
    storageAccounts: [],
    jobs: [],
    workspaces: [],
    batches: [],
    counter: 0,
  };
}

const clone = (state: StreamingAnalyticsState): StreamingAnalyticsState =>
  JSON.parse(JSON.stringify(state)) as StreamingAnalyticsState;
const fail = (error: string): SimResult => ({ ok: false, error });
const normalize = (value: string) => value.trim().replace(/\s+/g, " ").toUpperCase();
const same = (left: string, right: string) => left.trim().toLowerCase() === right.trim().toLowerCase();

/* ------------------------------------------------------------------------ */
/* Lookups                                                                   */
/* ------------------------------------------------------------------------ */

export const findNamespace = (state: StreamingAnalyticsState, name: string) =>
  state.namespaces.find((item) => same(item.name, name));
export const findEventHub = (namespace: EventHubsNamespace | undefined, name: string) =>
  namespace?.eventHubs.find((item) => same(item.name, name));
export const findConsumerGroup = (hub: EventHub | undefined, name: string) =>
  hub?.consumerGroups.find((item) => same(item.name, name));
export const findStorageAccount = (state: StreamingAnalyticsState, name: string) =>
  state.storageAccounts.find((item) => same(item.name, name));
export const findContainer = (account: StorageAccount | undefined, name: string) =>
  account?.containers.find((item) => same(item.name, name));
export const findJob = (state: StreamingAnalyticsState, name: string) =>
  state.jobs.find((item) => same(item.name, name));
export const findInput = (job: StreamAnalyticsJob | undefined, name: string) =>
  job?.inputs.find((item) => same(item.name, name));
export const findOutput = (job: StreamAnalyticsJob | undefined, name: string) =>
  job?.outputs.find((item) => same(item.name, name));
export const findWorkspace = (state: StreamingAnalyticsState, name: string) =>
  state.workspaces.find((item) => same(item.name, name));

/** The namespace with the lab's event hub, or the first namespace. */
export function labNamespace(state: StreamingAnalyticsState): EventHubsNamespace | undefined {
  return state.namespaces.find((item) => findEventHub(item, EVENT_HUB_NAME)) ?? state.namespaces[0];
}
export function labHub(state: StreamingAnalyticsState): EventHub | undefined {
  return findEventHub(labNamespace(state), EVENT_HUB_NAME);
}
export function labAccount(state: StreamingAnalyticsState): StorageAccount | undefined {
  return (
    state.storageAccounts.find(
      (account) =>
        account.hierarchicalNamespace &&
        findContainer(account, RAW_CONTAINER) &&
        findContainer(account, CURATED_CONTAINER) &&
        findContainer(account, ERRORS_CONTAINER),
    ) ?? state.storageAccounts[0]
  );
}
export function labJob(state: StreamingAnalyticsState): StreamAnalyticsJob | undefined {
  return findJob(state, JOB_NAME) ?? state.jobs[0];
}
export function labWorkspace(state: StreamingAnalyticsState): SynapseWorkspace | undefined {
  return state.workspaces[0];
}

/* ------------------------------------------------------------------------ */
/* Validation helpers                                                        */
/* ------------------------------------------------------------------------ */

export function validateNamespaceName(state: StreamingAnalyticsState, name: string): string | null {
  const value = name.trim();
  if (!value) return "Enter a namespace name.";
  if (!/^[a-z][a-z0-9-]{4,48}[a-z0-9]$/i.test(value)) {
    return "Namespace name must be 6 to 50 letters, numbers or hyphens, start with a letter and end with a letter or number.";
  }
  if (TAKEN_NAMESPACE_NAMES.includes(value.toLowerCase()) || findNamespace(state, value)) {
    return `The namespace ${value} is already taken. Event Hubs namespace names are unique across Azure, so add your initials or a number.`;
  }
  return null;
}

export function validateStorageAccountName(state: StreamingAnalyticsState, name: string): string | null {
  const value = name.trim();
  if (!value) return "Enter a storage account name.";
  if (!/^[a-z0-9]{3,24}$/.test(value)) {
    return "Storage account name must be 3 to 24 lowercase letters and numbers only.";
  }
  if (TAKEN_STORAGE_NAMES.includes(value) || findStorageAccount(state, value)) {
    return `The storage account name ${value} is already taken. Storage account names are global, so try a unique suffix.`;
  }
  return null;
}

export function validateContainerName(account: StorageAccount | undefined, name: string): string | null {
  const value = name.trim();
  if (!account) return "Create the Data Lake Storage account first.";
  if (!/^[a-z0-9](?:[a-z0-9-]{1,61}[a-z0-9])?$/.test(value)) {
    return "Container names must be 3 to 63 lowercase letters, numbers or hyphens, and start and end with a letter or number.";
  }
  if (findContainer(account, value)) return `The container ${value} already exists in ${account.name}.`;
  return null;
}

export function validateWorkspaceName(state: StreamingAnalyticsState, name: string): string | null {
  const value = name.trim();
  if (!value) return "Enter a Synapse workspace name.";
  if (!/^[a-z][a-z0-9-]{3,22}[a-z0-9]$/i.test(value)) {
    return "Workspace name must be 5 to 24 letters, numbers or hyphens, start with a letter and end with a letter or number.";
  }
  if (TAKEN_WORKSPACE_NAMES.includes(value.toLowerCase()) || findWorkspace(state, value)) {
    return `The Synapse workspace name ${value} is already taken. Workspace names are global, so add a unique suffix.`;
  }
  return null;
}

/** Query text is taught in the Query tab. Requirements map to SAQL clauses. */
export function validateStreamingQuery(query: string): string | null {
  const text = normalize(query).replace(/\s*\(\s*/g, "(");
  if (!text) return "Write a streaming query. Start with SELECT, then add the input, event time and window.";
  if (!text.includes("TIMESTAMP BY EVENT_TIME")) {
    return "Use event time with TIMESTAMP BY event_time so late events are assigned to the window when they happened.";
  }
  if (!text.includes("TUMBLINGWINDOW(")) {
    return "Add TumblingWindow(second, 60) to GROUP BY. Tumbling windows group events into fixed, non-overlapping 60-second buckets.";
  }
  if (!text.includes("GROUP BY")) {
    return "Add GROUP BY category, TumblingWindow(second, 60) so each category gets one result per minute.";
  }
  if (!text.includes(`INTO ${OUTPUT_ALIAS.toUpperCase()}`)) {
    return `Write the results INTO ${OUTPUT_ALIAS}, the Data Lake output that points at the curated container.`;
  }
  return null;
}

export function queryIsValid(query: string): boolean {
  return validateStreamingQuery(query) === null;
}

export function validateEventOrdering(ordering: EventOrdering): string | null {
  if (!Number.isInteger(ordering.lateArrivalToleranceSeconds) || ordering.lateArrivalToleranceSeconds < 0) {
    return "Late arrival tolerance must be a whole number of seconds, 0 or greater.";
  }
  if (!Number.isInteger(ordering.outOfOrderToleranceSeconds) || ordering.outOfOrderToleranceSeconds < 0) {
    return "Out-of-order tolerance must be a whole number of seconds, 0 or greater.";
  }
  if (!["Adjust", "Drop"].includes(ordering.action)) {
    return "Choose Adjust or Drop for the out-of-order event action.";
  }
  return null;
}

export function eventOrderingReady(job: StreamAnalyticsJob | undefined): boolean {
  return Boolean(
    job &&
      job.eventOrdering.lateArrivalToleranceSeconds === 30 &&
      job.eventOrdering.outOfOrderToleranceSeconds === 10,
  );
}

/* ------------------------------------------------------------------------ */
/* Event Hubs                                                                */
/* ------------------------------------------------------------------------ */

export interface CreateNamespaceInput {
  name: string;
  region?: string;
  tier: EventHubsTier;
  throughputUnits: number;
}

export function createNamespace(
  state: StreamingAnalyticsState,
  input: CreateNamespaceInput,
  now: string,
): SimResult {
  const nameError = validateNamespaceName(state, input.name);
  if (nameError) return fail(nameError);
  if (input.tier === "Basic") {
    return fail(
      "Basic can't run this lab: it has no Capture and only the $Default consumer group. Choose Standard so the analytics consumer group and the lake pipeline can be created.",
    );
  }
  if (input.tier !== "Standard") return fail("Use the Standard tier for this lab. Premium is not needed.");
  if (!Number.isInteger(input.throughputUnits) || input.throughputUnits < 1 || input.throughputUnits > 20) {
    return fail("Throughput units must be a whole number from 1 to 20. Use 1 for this lab.");
  }
  if (input.throughputUnits !== 1) {
    return fail("Use 1 throughput unit for this lab. The simulator's event volume fits comfortably in one unit.");
  }
  const next = clone(state);
  next.namespaces.push({
    name: input.name.trim(),
    resourceGroup: RESOURCE_GROUP,
    region: input.region || REGION,
    tier: input.tier,
    throughputUnits: input.throughputUnits,
    createdAt: now,
    eventHubs: [],
  });
  return { ok: true, state: next };
}

/** Alias matching the resource name used in the portal. */
export const createEventHubsNamespace = createNamespace;

export interface CreateEventHubInput {
  name: string;
  partitionCount: number;
  retentionDays?: number;
}

export function createEventHub(
  state: StreamingAnalyticsState,
  namespaceName: string,
  input: CreateEventHubInput,
  now: string,
): SimResult {
  const namespace = findNamespace(state, namespaceName);
  if (!namespace) return fail(`Event Hubs namespace ${namespaceName} was not found.`);
  const name = input.name.trim();
  if (!name) return fail("Enter an event hub name.");
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,255}$/.test(name)) {
    return fail("Event hub names can contain letters, numbers, periods, hyphens and underscores, up to 256 characters.");
  }
  if (findEventHub(namespace, name)) return fail(`The event hub ${name} already exists in ${namespace.name}.`);
  if (!Number.isInteger(input.partitionCount) || input.partitionCount < 1 || input.partitionCount > 32) {
    return fail("Partition count must be a whole number from 1 to 32. Use 4 so four consumers can read in parallel.");
  }
  const next = clone(state);
  findNamespace(next, namespaceName)!.eventHubs.push({
    name,
    partitionCount: input.partitionCount,
    retentionDays: input.retentionDays ?? 1,
    createdAt: now,
    consumerGroups: [],
  });
  return { ok: true, state: next };
}

export const createEventHubInstance = createEventHub;

export function createConsumerGroup(
  state: StreamingAnalyticsState,
  namespaceName: string,
  hubName: string,
  name: string,
  now: string,
): SimResult {
  const namespace = findNamespace(state, namespaceName);
  if (!namespace) return fail(`Event Hubs namespace ${namespaceName} was not found.`);
  if (namespace.tier === "Basic") {
    return fail(
      "Basic only has the $Default consumer group. Move the namespace to Standard, then create the analytics consumer group so Stream Analytics can read independently.",
    );
  }
  const hub = findEventHub(namespace, hubName);
  if (!hub) return fail(`Create the ${hubName} event hub before adding a consumer group.`);
  const value = name.trim();
  if (!value) return fail("Enter a consumer group name.");
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,49}$/.test(value)) {
    return fail("Consumer group names can contain letters, numbers, periods, hyphens and underscores, up to 50 characters.");
  }
  if (findConsumerGroup(hub, value)) return fail(`Consumer group ${value} already exists on ${hub.name}.`);
  const next = clone(state);
  const nextHub = findEventHub(findNamespace(next, namespaceName), hubName)!;
  nextHub.consumerGroups.push({ name: value, createdAt: now });
  return { ok: true, state: next };
}

export const addConsumerGroup = createConsumerGroup;

/* ------------------------------------------------------------------------ */
/* Data lake                                                                 */
/* ------------------------------------------------------------------------ */

export interface CreateStorageAccountInput {
  name: string;
  region?: string;
  performance?: "Standard" | "Premium";
  redundancy?: "LRS" | "ZRS" | "GRS";
  accessTier?: "Hot" | "Cool";
  hierarchicalNamespace: boolean;
}

export function createStorageAccount(
  state: StreamingAnalyticsState,
  input: CreateStorageAccountInput,
  now: string,
): SimResult {
  const nameError = validateStorageAccountName(state, input.name);
  if (nameError) return fail(nameError);
  if (input.performance && input.performance !== "Standard") {
    return fail("Choose Standard performance. Premium storage is designed for low-latency file workloads and is not needed here.");
  }
  if (input.redundancy && input.redundancy !== "LRS") {
    return fail("Use locally-redundant storage (LRS) for this lab. It keeps three copies in one datacenter and costs less.");
  }
  if (input.accessTier && input.accessTier !== "Hot") {
    return fail("Set the access tier to Hot. The curated windows are queried frequently, so Cool storage is not the right default.");
  }
  if (!input.hierarchicalNamespace) {
    return fail(
      "Turn on Enable hierarchical namespace on the Advanced tab. HNS adds real directories and file-level access control, which makes this storage account Azure Data Lake Storage Gen2.",
    );
  }
  const next = clone(state);
  next.storageAccounts.push({
    name: input.name.trim(),
    resourceGroup: RESOURCE_GROUP,
    region: input.region || REGION,
    performance: "Standard",
    redundancy: "LRS",
    accessTier: "Hot",
    hierarchicalNamespace: true,
    createdAt: now,
    containers: [],
  });
  return { ok: true, state: next };
}

export function createContainer(
  state: StreamingAnalyticsState,
  accountName: string,
  name: string,
  now: string,
): SimResult {
  const account = findStorageAccount(state, accountName);
  const error = validateContainerName(account, name);
  if (error) return fail(error);
  const next = clone(state);
  findStorageAccount(next, accountName)!.containers.push({ name: name.trim(), createdAt: now, blobs: [] });
  return { ok: true, state: next };
}

export const addContainer = createContainer;

/* ------------------------------------------------------------------------ */
/* Stream Analytics job                                                      */
/* ------------------------------------------------------------------------ */

export interface CreateJobInput {
  name: string;
  region?: string;
  hosting: HostingEnvironment;
  streamingUnits: number;
}

export function createJob(state: StreamingAnalyticsState, input: CreateJobInput, now: string): SimResult {
  const name = input.name.trim();
  if (!name) return fail("Enter a Stream Analytics job name.");
  if (!/^[A-Za-z0-9][A-Za-z0-9_-]{0,62}$/.test(name)) {
    return fail("Job names can contain letters, numbers, hyphens and underscores, up to 63 characters.");
  }
  if (findJob(state, name)) return fail(`A Stream Analytics job named ${name} already exists.`);
  if (input.hosting !== "cloud") {
    return fail("Use Cloud hosting. The job runs in Azure and connects directly to Event Hubs and Data Lake Storage.");
  }
  if (!Number.isInteger(input.streamingUnits) || input.streamingUnits < 1 || input.streamingUnits > 192) {
    return fail("Streaming units must be a whole number from 1 to 192. Use 3 for this lab.");
  }
  const next = clone(state);
  next.jobs.push({
    name,
    resourceGroup: RESOURCE_GROUP,
    region: input.region || REGION,
    hosting: input.hosting,
    streamingUnits: input.streamingUnits,
    createdAt: now,
    status: "Created",
    inputs: [],
    outputs: [],
    query: "",
    querySaved: false,
    // Portal defaults: 5 seconds late arrival, 0 seconds out of order.
    eventOrdering: {
      lateArrivalToleranceSeconds: 5,
      outOfOrderToleranceSeconds: 0,
      action: "Adjust",
    },
    runs: 0,
    startedAt: null,
    windows: [],
    metrics: {
      inputEvents: 0,
      outputEvents: 0,
      lateEvents: 0,
      droppedEvents: 0,
      malformedEvents: 0,
      watermarkDelaySeconds: 0,
      throughputEventsPerSecond: 0,
    },
  });
  return { ok: true, state: next };
}

export const createStreamAnalyticsJob = createJob;
export const createAnalyticsJob = createJob;

export interface AddJobInput {
  name: string;
  namespace: string;
  eventHub: string;
  consumerGroup: string;
  serialization: "JSON" | "Avro" | "CSV";
}

export function addJobInput(
  state: StreamingAnalyticsState,
  jobName: string,
  input: AddJobInput,
  now: string,
): SimResult {
  const job = findJob(state, jobName);
  if (!job) return fail(`Stream Analytics job ${jobName} was not found.`);
  const name = input.name.trim();
  if (!name) return fail("Enter an input alias.");
  if (findInput(job, name)) return fail(`The input alias ${name} is already used by ${job.name}.`);
  const namespace = findNamespace(state, input.namespace);
  if (!namespace) return fail("Choose the Event Hubs namespace that receives the clickstream.");
  const hub = findEventHub(namespace, input.eventHub);
  if (!hub) return fail(`Create the ${input.eventHub || EVENT_HUB_NAME} event hub first.`);
  if (!findConsumerGroup(hub, input.consumerGroup)) {
    return fail(
      `Consumer group ${input.consumerGroup || CONSUMER_GROUP_NAME} was not found on ${hub.name}. Create it in Event Hubs first so this job has an independent view of the stream.`,
    );
  }
  if (input.serialization !== "JSON") {
    return fail("Use JSON for the sample clickstream events. Avro and CSV would need a different event contract.");
  }
  const next = clone(state);
  findJob(next, jobName)!.inputs.push({
    name,
    source: "Event Hubs",
    namespace: namespace.name,
    eventHub: hub.name,
    consumerGroup: input.consumerGroup,
    serialization: input.serialization,
    createdAt: now,
  });
  return { ok: true, state: next };
}

export const addInput = addJobInput;

export interface AddJobOutput {
  name: string;
  sink: "Data Lake Storage Gen2" | "Blob storage";
  account: string;
  container: string;
  pathPattern: string;
  errorPolicy: ErrorPolicy;
}

export function addJobOutput(
  state: StreamingAnalyticsState,
  jobName: string,
  input: AddJobOutput,
  now: string,
): SimResult {
  const job = findJob(state, jobName);
  if (!job) return fail(`Stream Analytics job ${jobName} was not found.`);
  const name = input.name.trim();
  if (!name) return fail("Enter an output alias.");
  if (findOutput(job, name)) return fail(`The output alias ${name} is already used by ${job.name}.`);
  const account = findStorageAccount(state, input.account);
  if (!account) return fail("Choose the Data Lake Storage Gen2 account for this output.");
  if (!account.hierarchicalNamespace) {
    return fail(`${account.name} does not have a hierarchical namespace. Use a Data Lake Storage Gen2 account.`);
  }
  const container = findContainer(account, input.container);
  if (!container) return fail(`Container ${input.container || CURATED_CONTAINER} does not exist in ${account.name}.`);
  if (!input.pathPattern.trim()) {
    return fail("Add a path pattern such as clicks/{date}/{time} so each run writes to a separate folder.");
  }
  if (!["Drop", "Retry"].includes(input.errorPolicy)) {
    return fail("Choose Drop or Retry for the output error policy.");
  }
  const next = clone(state);
  findJob(next, jobName)!.outputs.push({
    name,
    sink: input.sink,
    account: account.name,
    container: container.name,
    pathPattern: input.pathPattern.trim(),
    errorPolicy: input.errorPolicy,
    createdAt: now,
  });
  return { ok: true, state: next };
}

export const addOutput = addJobOutput;

export function configureEventOrdering(
  state: StreamingAnalyticsState,
  jobName: string,
  ordering: EventOrdering,
): SimResult {
  const job = findJob(state, jobName);
  if (!job) return fail(`Stream Analytics job ${jobName} was not found.`);
  const error = validateEventOrdering(ordering);
  if (error) return fail(error);
  const next = clone(state);
  findJob(next, jobName)!.eventOrdering = { ...ordering };
  return { ok: true, state: next };
}

export const configureOrdering = configureEventOrdering;

export function saveStreamingQuery(state: StreamingAnalyticsState, jobName: string, query: string): SimResult {
  const job = findJob(state, jobName);
  if (!job) return fail(`Stream Analytics job ${jobName} was not found.`);
  const error = validateStreamingQuery(query);
  if (error) return fail(error);
  const next = clone(state);
  const nextJob = findJob(next, jobName)!;
  nextJob.query = query;
  nextJob.querySaved = true;
  return { ok: true, state: next };
}

export const saveQuery = saveStreamingQuery;

function writeWindowBlobs(job: StreamAnalyticsJob, account: StorageAccount, windows: OutputWindow[], now: string) {
  const curated = findContainer(account, CURATED_CONTAINER);
  if (!curated) return;
  const stamp = now.replace(/\D/g, "").slice(0, 14) || `run${job.runs}`;
  const content = windows.map((window) => JSON.stringify(window)).join("\n");
  curated.blobs.push({
    name: `clicks/${stamp.slice(0, 8)}/${stamp.slice(8, 14) || "000000"}/windows-run-${job.runs}.json`,
    sizeBytes: content.length,
    contentType: "application/json",
    content,
    lastModified: now,
    source: "stream-analytics",
  });
}

export function startStreamingJob(
  state: StreamingAnalyticsState,
  jobName: string,
  startTime: "Now" | "When last stopped" | "Custom time",
  now: string,
): SimResult {
  const job = findJob(state, jobName);
  if (!job) return fail(`Stream Analytics job ${jobName} was not found.`);
  if (job.status === "Running") return fail(`${job.name} is already running. Stop it before starting it again.`);
  if (!job.querySaved || !queryIsValid(job.query)) {
    return fail("Save a valid query first. It needs TIMESTAMP BY event_time, TumblingWindow, GROUP BY and INTO click-out.");
  }
  if (!eventOrderingReady(job)) {
    return fail("Set Event ordering to a late-arrival tolerance of 30 seconds and an out-of-order tolerance of 10 seconds, then save it.");
  }
  if (!findInput(job, INPUT_ALIAS)) {
    return fail(`Add the ${INPUT_ALIAS} Event Hubs input with the ${CONSUMER_GROUP_NAME} consumer group before starting.`);
  }
  const output = findOutput(job, OUTPUT_ALIAS);
  if (!output) return fail(`Add the ${OUTPUT_ALIAS} Data Lake output before starting.`);
  if (startTime !== "Now") {
    return fail("Choose Start time: Now. The simulator replays a deterministic batch from the current clock.");
  }
  const next = clone(state);
  const nextJob = findJob(next, jobName)!;
  nextJob.status = "Running";
  nextJob.startedAt = now;
  nextJob.runs += 1;
  const windows: OutputWindow[] = [
    { category: "shoes", windowEnd: "2026-01-01T00:01:00.000Z", eventCount: 4, totalDurationMs: 6200, source: "start" },
    { category: "books", windowEnd: "2026-01-01T00:01:00.000Z", eventCount: 3, totalDurationMs: 4100, source: "start" },
    { category: "games", windowEnd: "2026-01-01T00:01:00.000Z", eventCount: 2, totalDurationMs: 2900, source: "start" },
  ];
  nextJob.windows.push(...windows);
  nextJob.metrics.outputEvents += windows.reduce((sum, window) => sum + window.eventCount, 0);
  nextJob.metrics.watermarkDelaySeconds = 2;
  const account = findStorageAccount(next, output.account);
  if (account) writeWindowBlobs(nextJob, account, windows, now);
  return { ok: true, state: next };
}

export const startJob = startStreamingJob;
export const startAnalyticsJob = startStreamingJob;

export function stopStreamingJob(state: StreamingAnalyticsState, jobName: string): SimResult {
  const job = findJob(state, jobName);
  if (!job) return fail(`Stream Analytics job ${jobName} was not found.`);
  if (job.status !== "Running") return fail(`${job.name} is not running.`);
  const next = clone(state);
  findJob(next, jobName)!.status = "Stopped";
  return { ok: true, state: next };
}

/* ------------------------------------------------------------------------ */
/* Deterministic data generator and monitoring                               */
/* ------------------------------------------------------------------------ */

/**
 * One deterministic batch: 8 delivered clicks, 2 late clicks (one inside the
 * 30-second tolerance, one outside), 2 malformed records, and 2 extra clicks
 * whose key hashes to partition 0. Late events are still counted as late.
 */
function buildBatch(id: number, now: string): EventBatch {
  const events: ClickEvent[] = [
    { id: `b${id}-01`, status: "delivered", partition: 0, category: "shoes", partitionKey: "user-101", latencySeconds: 1, detail: "Valid click" },
    { id: `b${id}-02`, status: "delivered", partition: 1, category: "shoes", partitionKey: "user-102", latencySeconds: 1, detail: "Valid click" },
    { id: `b${id}-03`, status: "delivered", partition: 2, category: "books", partitionKey: "user-103", latencySeconds: 1, detail: "Valid click" },
    { id: `b${id}-04`, status: "delivered", partition: 3, category: "games", partitionKey: "user-104", latencySeconds: 1, detail: "Valid click" },
    { id: `b${id}-05`, status: "delivered", partition: 1, category: "books", partitionKey: "user-105", latencySeconds: 1, detail: "Valid click" },
    { id: `b${id}-06`, status: "delivered", partition: 2, category: "games", partitionKey: "user-106", latencySeconds: 1, detail: "Valid click" },
    { id: `b${id}-07`, status: "delivered", partition: 0, category: "clearance", partitionKey: "hot-sku", latencySeconds: 1, detail: "Valid click, but the partition key creates skew" },
    { id: `b${id}-08`, status: "delivered", partition: 0, category: "clearance", partitionKey: "hot-sku", latencySeconds: 1, detail: "Valid click, but the partition key creates skew" },
    { id: `b${id}-09`, status: "late", partition: 0, category: "shoes", partitionKey: "user-107", latencySeconds: 20, detail: "20 seconds late: adjusted into its event-time window" },
    { id: `b${id}-10`, status: "late", partition: 3, category: "books", partitionKey: "user-108", latencySeconds: 90, detail: "90 seconds late: beyond the 30-second tolerance and dropped" },
    { id: `b${id}-11`, status: "malformed", partition: 0, category: "unknown", partitionKey: "bad-json-1", latencySeconds: 1, detail: "Malformed JSON: missing category and event_time" },
    { id: `b${id}-12`, status: "malformed", partition: 1, category: "unknown", partitionKey: "bad-json-2", latencySeconds: 1, detail: "Malformed JSON: event_time is not a timestamp" },
  ];
  return { id, sentAt: now, events, hotPartition: true };
}

export function sendEventBatch(
  state: StreamingAnalyticsState,
  namespaceName: string,
  hubName: string,
  now: string,
): SimResult {
  const namespace = findNamespace(state, namespaceName);
  if (!namespace) return fail(`Event Hubs namespace ${namespaceName} was not found.`);
  const hub = findEventHub(namespace, hubName);
  if (!hub) return fail(`Create the ${hubName} event hub before sending events.`);
  const next = clone(state);
  next.counter += 1;
  const batch = buildBatch(next.counter, now);
  next.batches.push(batch);

  const job = labJob(next);
  if (job?.status === "Running") {
    const delivered = batch.events.filter((event) => event.status === "delivered").length;
    const late = batch.events.filter((event) => event.status === "late").length;
    const malformed = batch.events.filter((event) => event.status === "malformed").length;
    const lateDropped = batch.events.filter(
      (event) => event.status === "late" && event.latencySeconds > job.eventOrdering.lateArrivalToleranceSeconds,
    ).length;
    const acceptedLate = late - lateDropped;
    job.metrics.inputEvents += batch.events.length;
    job.metrics.lateEvents += late;
    job.metrics.malformedEvents += malformed;
    job.metrics.droppedEvents += lateDropped + malformed;
    job.metrics.outputEvents += delivered + acceptedLate;
    job.metrics.watermarkDelaySeconds = 20;
    job.metrics.throughputEventsPerSecond = Math.round((batch.events.length / 60) * 10) / 10;

    const batchWindows: OutputWindow[] = [
      { category: "shoes", windowEnd: "2026-01-01T00:02:00.000Z", eventCount: 3, totalDurationMs: 4500, source: "batch" },
      { category: "books", windowEnd: "2026-01-01T00:02:00.000Z", eventCount: 2, totalDurationMs: 2400, source: "batch" },
      { category: "games", windowEnd: "2026-01-01T00:02:00.000Z", eventCount: 2, totalDurationMs: 2600, source: "batch" },
      { category: "clearance", windowEnd: "2026-01-01T00:02:00.000Z", eventCount: 2, totalDurationMs: 1800, source: "batch" },
    ];
    // One late event is inside tolerance and joins its window; the other is dropped.
    job.windows.push(...batchWindows);

    const output = findOutput(job, OUTPUT_ALIAS);
    const account = output ? findStorageAccount(next, output.account) : labAccount(next);
    const errors = findContainer(account, ERRORS_CONTAINER);
    if (errors) {
      const malformedEvents = batch.events.filter((event) => event.status === "malformed");
      const content = malformedEvents.map((event) => JSON.stringify(event)).join("\n");
      errors.blobs.push({
        name: `malformed/batch-${batch.id}.json`,
        sizeBytes: content.length,
        contentType: "application/json",
        content,
        lastModified: now,
        source: "stream-analytics",
      });
    }
    if (account) writeWindowBlobs(job, account, batchWindows, now);
  }
  return { ok: true, state: next };
}

export const sendEvents = sendEventBatch;
export const generateEvents = sendEventBatch;

/* ------------------------------------------------------------------------ */
/* Synapse workspace, serverless external table and validation               */
/* ------------------------------------------------------------------------ */

export interface CreateWorkspaceInput {
  name: string;
  region?: string;
  account: string;
  fileSystem: string;
  sqlAdmin: string;
  managedIdentity: boolean;
}

export function createSynapseWorkspace(
  state: StreamingAnalyticsState,
  input: CreateWorkspaceInput,
  now: string,
): SimResult {
  const nameError = validateWorkspaceName(state, input.name);
  if (nameError) return fail(nameError);
  const account = findStorageAccount(state, input.account);
  if (!account) return fail("Choose the Data Lake Storage Gen2 account that holds the curated and errors containers.");
  if (!account.hierarchicalNamespace) {
    return fail(`${account.name} is not Data Lake Storage Gen2. Enable hierarchical namespace on a storage account first.`);
  }
  const fileSystem = findContainer(account, input.fileSystem);
  if (!fileSystem) return fail(`File system ${input.fileSystem || CURATED_CONTAINER} does not exist in ${account.name}.`);
  if (!input.sqlAdmin.trim()) return fail("Enter a SQL admin login for the workspace.");
  if (!input.managedIdentity) {
    return fail(
      "Turn on managed identity access and grant it Storage Blob Data Contributor on the lake. Synapse needs that identity to read curated files.",
    );
  }
  const next = clone(state);
  next.workspaces.push({
    name: input.name.trim(),
    resourceGroup: RESOURCE_GROUP,
    region: input.region || REGION,
    account: account.name,
    fileSystem: fileSystem.name,
    sqlAdmin: input.sqlAdmin.trim(),
    managedIdentity: true,
    createdAt: now,
    externalQueryRan: false,
    externalTable: null,
    sqlQuery: "",
    queryRuns: 0,
    lastResults: [],
    summaryQueryRan: false,
    statusQueryRan: false,
    validationRuns: 0,
    validationReport: null,
  });
  return { ok: true, state: next };
}

export const createWorkspace = createSynapseWorkspace;

export function validateSynapseQuery(query: string): string | null {
  const text = normalize(query);
  if (!text) return "Write a serverless SQL script that describes the curated files.";
  const external = text.includes("CREATE EXTERNAL TABLE") || text.includes("OPENROWSET");
  if (!external) {
    return "Add CREATE EXTERNAL TABLE or OPENROWSET so serverless SQL reads the curated files in place.";
  }
  if (!text.includes("DATA_SOURCE")) {
    return "Add a DATA_SOURCE that points at the curated file system in your Data Lake Storage Gen2 account.";
  }
  if (!text.includes("FILE_FORMAT")) {
    return "Add a FILE_FORMAT such as ClickJsonFormat so serverless SQL knows how to parse the window files.";
  }
  if (!text.includes("SELECT")) return "Add a SELECT statement to read the windows through the external table.";
  if (!text.includes("CURATED") || !text.includes("CLICKS")) {
    return "Point the external table at the curated file system and the clicks/ folder written by Stream Analytics.";
  }
  return null;
}

export function runSynapseQuery(
  state: StreamingAnalyticsState,
  workspaceName: string,
  query: string,
  // Kept so every action shares the (state, input, now) shape.
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  now: string,
): SimResult {
  const workspace = findWorkspace(state, workspaceName);
  if (!workspace) return fail(`Synapse workspace ${workspaceName} was not found.`);
  const error = validateSynapseQuery(query);
  if (error) return fail(error);
  const job = labJob(state);
  if (!job || job.status !== "Running" || job.windows.length === 0) {
    return fail("No curated windows are available yet. Start the Stream Analytics job with Start time: Now, then run this query again.");
  }
  const next = clone(state);
  const nextWorkspace = findWorkspace(next, workspaceName)!;
  const nextJob = labJob(next)!;
  nextWorkspace.externalQueryRan = true;
  nextWorkspace.externalTable = EXTERNAL_TABLE_NAME;
  nextWorkspace.sqlQuery = query;
  nextWorkspace.queryRuns += 1;
  nextWorkspace.lastResults = nextJob.windows.map((window) => ({ ...window }));
  return { ok: true, state: next };
}

export const runServerlessQuery = runSynapseQuery;

export function validatePipeline(
  state: StreamingAnalyticsState,
  workspaceName: string,
  now: string,
): SimResult {
  const workspace = findWorkspace(state, workspaceName);
  if (!workspace) return fail(`Synapse workspace ${workspaceName} was not found.`);
  if (!workspace.externalQueryRan || !workspace.externalTable) {
    return fail("Run the curated windows query first so dbo.ClickWindows exists in serverless SQL.");
  }
  const job = labJob(state);
  if (!job || job.status !== "Running") return fail("Start the Stream Analytics job before validating the pipeline.");
  const batch = state.batches[state.batches.length - 1];
  if (!batch) return fail("Send a sample batch from Event Hubs > Data generator, then run validation again.");
  const account = findStorageAccount(state, workspace.account);
  const errors = findContainer(account, ERRORS_CONTAINER);
  if (!errors) return fail("Create the errors container. Malformed records need a durable place for review.");

  const delivered = batch.events.filter((event) => event.status === "delivered").length;
  const late = batch.events.filter((event) => event.status === "late").length;
  const malformed = batch.events.filter((event) => event.status === "malformed").length;
  const droppedLate = batch.events.filter(
    (event) => event.status === "late" && event.latencySeconds > job.eventOrdering.lateArrivalToleranceSeconds,
  ).length;
  const totalWindows = job.windows.length;
  const sumEventCount = job.windows.reduce((sum, window) => sum + window.eventCount, 0);
  const statusRows: ValidationReport["statusRows"] = [
    { status: "delivered", records: delivered },
    { status: "late", records: late },
    { status: "malformed", records: malformed },
  ];
  const malformedBlob = errors.blobs.some((blob) => blob.source === "stream-analytics");
  const checks: ValidationReport["checks"] = [
    { label: "Curated windows", ok: totalWindows > 0 && sumEventCount > 0, detail: `${totalWindows} windows, ${sumEventCount} events` },
    { label: "Delivered events", ok: delivered > 0, detail: `${delivered} valid events reached the output` },
    { label: "Malformed events", ok: malformed > 0 && malformedBlob, detail: `${malformed} records written to ${ERRORS_CONTAINER}` },
    { label: "Late events", ok: late > 0, detail: `${late} late events observed; ${droppedLate} dropped by tolerance` },
    { label: "Throughput units", ok: job.streamingUnits === 3, detail: `${job.streamingUnits} SU handled ${(batch.events.length / 60).toFixed(1)} events/second` },
  ];
  const green = checks.every((check) => check.ok);
  const report: ValidationReport = {
    green,
    totalWindows,
    sumEventCount,
    delivered,
    malformed,
    late,
    dropped: droppedLate + malformed,
    throughputEventsPerSecond: Math.round((batch.events.length / 60) * 10) / 10,
    streamingUnits: job.streamingUnits,
    statusRows,
    checks,
    generatedAt: now,
  };
  const next = clone(state);
  const nextWorkspace = findWorkspace(next, workspaceName)!;
  nextWorkspace.summaryQueryRan = true;
  nextWorkspace.statusQueryRan = true;
  nextWorkspace.validationRuns += 1;
  nextWorkspace.validationReport = report;
  return { ok: true, state: next };
}

export const runValidation = validatePipeline;

/* ------------------------------------------------------------------------ */
/* Tasks and project resources                                               */
/* ------------------------------------------------------------------------ */

function createStreamDone(state: StreamingAnalyticsState): boolean {
  return state.namespaces.some(
    (namespace) =>
      namespace.tier === "Standard" &&
      namespace.throughputUnits === 1 &&
      namespace.eventHubs.some(
        (hub) =>
          hub.name === EVENT_HUB_NAME &&
          hub.partitionCount === 4 &&
          hub.consumerGroups.some((group) => group.name === CONSUMER_GROUP_NAME),
      ),
  );
}

function routeDone(state: StreamingAnalyticsState): boolean {
  const account = labAccount(state);
  const job = labJob(state);
  const input = findInput(job, INPUT_ALIAS);
  const output = findOutput(job, OUTPUT_ALIAS);
  return Boolean(
    account?.hierarchicalNamespace &&
      findContainer(account, RAW_CONTAINER) &&
      findContainer(account, CURATED_CONTAINER) &&
      findContainer(account, ERRORS_CONTAINER) &&
      job?.name === JOB_NAME &&
      job.hosting === "cloud" &&
      job.streamingUnits === 3 &&
      input?.consumerGroup === CONSUMER_GROUP_NAME &&
      input.serialization === "JSON" &&
      output?.container === CURATED_CONTAINER &&
      output.pathPattern === OUTPUT_PATH_PATTERN &&
      output.errorPolicy === "Drop",
  );
}

function processDone(state: StreamingAnalyticsState): boolean {
  const job = labJob(state);
  return Boolean(job?.querySaved && queryIsValid(job.query) && eventOrderingReady(job) && job.status === "Running");
}

function catalogDone(state: StreamingAnalyticsState): boolean {
  const workspace = labWorkspace(state);
  return Boolean(workspace?.externalQueryRan && workspace.externalTable === EXTERNAL_TABLE_NAME);
}

function verifyDone(state: StreamingAnalyticsState): boolean {
  const workspace = labWorkspace(state);
  return Boolean(
    workspace?.summaryQueryRan &&
      workspace.statusQueryRan &&
      workspace.validationReport?.green,
  );
}

export function streamingAnalyticsAzureTasks(state: StreamingAnalyticsState): LabTask[] {
  const namespace = labNamespace(state);
  const hub = labHub(state);
  const account = labAccount(state);
  const job = labJob(state);
  const workspace = labWorkspace(state);

  let streamHint: string | null = null;
  if (!createStreamDone(state)) {
    if (!namespace) {
      streamHint = "Create an Event Hubs namespace with the Standard tier and 1 throughput unit.";
    } else if (!hub) {
      streamHint = `Open ${dyn(namespace.name)} > Event Hubs and create the ${dyn(EVENT_HUB_NAME)} event hub with 4 partitions.`;
    } else if (hub.partitionCount !== 4) {
      streamHint = `${dyn(hub.name)} has ${dyn(hub.partitionCount)} partitions. Create an event hub with 4 partitions so four consumers can read in parallel.`;
    } else if (!findConsumerGroup(hub, CONSUMER_GROUP_NAME)) {
      streamHint = `On ${dyn(hub.name)}, open Consumer groups and add ${dyn(CONSUMER_GROUP_NAME)}. Stream Analytics uses it as an independent reader.`;
    }
  }

  let routeHint: string | null = null;
  if (!routeDone(state)) {
    if (!account?.hierarchicalNamespace) {
      routeHint = "Create a Data Lake Storage Gen2 account. On Advanced, turn on Enable hierarchical namespace.";
    } else {
      const missing = [RAW_CONTAINER, CURATED_CONTAINER, ERRORS_CONTAINER].filter((name) => !findContainer(account, name));
      if (missing.length) {
        routeHint = `Add the ${dyn(missing.join(", "))} container${dyn(missing.length === 1 ? "" : "s")} to ${dyn(account.name)}.`;
      } else if (!job) {
        routeHint = `Create the ${dyn(JOB_NAME)} Stream Analytics job with Cloud hosting and 3 streaming units.`;
      } else if (!findInput(job, INPUT_ALIAS)) {
        routeHint = `Add the ${dyn(INPUT_ALIAS)} Event Hubs input using the ${dyn(CONSUMER_GROUP_NAME)} consumer group.`;
      } else if (!findOutput(job, OUTPUT_ALIAS)) {
        routeHint = `Add the ${dyn(OUTPUT_ALIAS)} output to ${dyn(CURATED_CONTAINER)} with path pattern ${dyn(OUTPUT_PATH_PATTERN)}.`;
      }
    }
  }

  let processHint: string | null = null;
  if (!processDone(state)) {
    if (!job?.querySaved || !queryIsValid(job.query)) {
      processHint = "In Query, include TIMESTAMP BY event_time, TumblingWindow(second, 60), GROUP BY category and INTO click-out, then save.";
    } else if (!eventOrderingReady(job)) {
      processHint = "Open Event ordering and set late arrival to 30 seconds and out-of-order to 10 seconds, then save.";
    } else if (job.status !== "Running") {
      processHint = "Choose Start on the Query page, keep Start time: Now, and start the job.";
    }
  }

  let catalogHint: string | null = null;
  if (!catalogDone(state)) {
    if (!workspace) {
      catalogHint = "Create a Synapse workspace using the Data Lake Storage Gen2 account and the curated file system.";
    } else {
      catalogHint = "Open Synapse Studio > Develop > New SQL script and run the serverless query to create dbo.ClickWindows.";
    }
  }

  let verifyHint: string | null = null;
  if (!verifyDone(state)) {
    if (state.batches.length === 0) {
      verifyHint = "Send a sample batch from Event Hubs > Data generator, then run Validate pipeline in Synapse.";
    } else if (!workspace?.externalQueryRan) {
      verifyHint = "Create the external table first in Synapse Studio, then run the validation queries.";
    } else if (!workspace.validationReport) {
      verifyHint = "Open SQL script > Pipeline validation and run the two saved validation queries.";
    } else if (!workspace.validationReport.green) {
      verifyHint = "Review the failed validation checks, fix the pipeline and run validation again.";
    }
  }

  return [
    {
      id: "create-stream",
      title: "Create the Event Hubs namespace",
      detail: `Create a Standard Event Hubs namespace with 1 throughput unit, then add the ${EVENT_HUB_NAME} event hub with 4 partitions and the ${CONSUMER_GROUP_NAME} consumer group.`,
      done: createStreamDone(state),
      hint: streamHint,
    },
    {
      id: "route-to-lake",
      title: "Create the data lake",
      detail: `Create an HNS-enabled Data Lake Storage Gen2 account with the ${RAW_CONTAINER}, ${CURATED_CONTAINER} and ${ERRORS_CONTAINER} containers. Create ${JOB_NAME} (Cloud, 3 streaming units), wire ${INPUT_ALIAS} to the ${CONSUMER_GROUP_NAME} consumer group, and wire ${OUTPUT_ALIAS} to ${CURATED_CONTAINER} at ${OUTPUT_PATH_PATTERN} with the Drop error policy.`,
      done: routeDone(state),
      hint: routeHint,
    },
    {
      id: "process-windows",
      title: "Write the streaming query",
      detail: `In Query, use TIMESTAMP BY event_time, TumblingWindow(second, 60), GROUP BY category and INTO ${OUTPUT_ALIAS}. In Event ordering, set late arrival to 30 seconds and out-of-order to 10 seconds. Save and start the job with Start time: Now.`,
      done: processDone(state),
      hint: processHint,
    },
    {
      id: "catalog-data",
      title: "Query the lake with Synapse",
      detail: `Create a Synapse workspace with managed identity access to the Data Lake Storage Gen2 account and ${CURATED_CONTAINER} file system. In Synapse Studio, open Develop > New SQL script and run the serverless script that creates ${EXTERNAL_TABLE_NAME} with DATA_SOURCE and FILE_FORMAT.`,
      done: catalogDone(state),
      hint: catalogHint,
    },
    {
      id: "verify-results",
      title: "Validate the pipeline",
      detail: "Send a sample batch from Event Hubs > Data generator. In Synapse SQL script > Pipeline validation, run both saved queries and the Validate pipeline report to check total windows, sum(event_count), delivered, malformed, late and throughput.",
      done: verifyDone(state),
      hint: verifyHint,
    },
  ];
}

export const streamingAnalyticsTasks = streamingAnalyticsAzureTasks;

export function streamingAnalyticsAzureResources(state: StreamingAnalyticsState): ProjectResource[] {
  const namespace = labNamespace(state);
  const hub = labHub(state);
  const account = labAccount(state);
  const job = labJob(state);
  const input = findInput(job, INPUT_ALIAS);
  const output = findOutput(job, OUTPUT_ALIAS);
  const workspace = labWorkspace(state);
  const report = workspace?.validationReport;
  const containers = account?.containers.map((container) => container.name).join(", ") || "none";
  return [
    {
      label: "Event Hubs stream",
      value: namespace && hub
        ? `${namespace.name} (${namespace.tier}, ${namespace.throughputUnits} throughput unit): ${hub.name} with ${hub.partitionCount} partitions, consumer group ${CONSUMER_GROUP_NAME}`
        : "None",
    },
    {
      label: "Data lake",
      value: account
        ? `${account.name} (${account.performance}, ${account.redundancy}, HNS ${account.hierarchicalNamespace ? "enabled" : "disabled"}); containers ${containers}`
        : "None",
    },
    {
      label: "Stream Analytics job",
      value: job
        ? `${job.name} (${job.hosting}, ${job.streamingUnits} SU): ${input ? `${input.name} on ${input.consumerGroup}` : "no input"} -> ${output ? `${output.name} to ${output.container} at ${output.pathPattern}` : "no output"}; error policy ${output?.errorPolicy ?? "not set"}`
        : "None",
    },
    {
      label: "Window and event ordering",
      value: job
        ? `${job.querySaved && queryIsValid(job.query) ? "60-second tumbling window, TIMESTAMP BY event_time" : "query not saved"}; late arrival ${job.eventOrdering.lateArrivalToleranceSeconds}s, out-of-order ${job.eventOrdering.outOfOrderToleranceSeconds}s (${job.eventOrdering.action}); ${job.status}`
        : "None",
    },
    {
      label: "Synapse serverless SQL",
      value: workspace
        ? `${workspace.name} on ${workspace.account}/${workspace.fileSystem}: ${workspace.externalTable ?? "no external table"}${workspace.externalQueryRan ? ", query completed" : ""}`
        : "None",
    },
    {
      label: "Validation",
      value: report
        ? `${report.green ? "Green" : "Needs attention"}: ${report.totalWindows} windows, sum(event_count) ${report.sumEventCount}, ${report.delivered} delivered, ${report.malformed} malformed, ${report.late} late, ${report.dropped} dropped, ${report.throughputEventsPerSecond} events/s on ${report.streamingUnits} SU`
        : "Not run",
    },
  ];
}

export const streamingAnalyticsResources = streamingAnalyticsAzureResources;