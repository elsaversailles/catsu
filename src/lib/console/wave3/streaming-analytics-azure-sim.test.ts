import { plainGuideText } from "@/lib/labs/guide-text";
import { describe, expect, it } from "vitest";
import {
  addContainer,
  addConsumerGroup,
  addJobInput,
  addJobOutput,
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
  EVENT_HUB_NAME,
  EXTERNAL_TABLE_NAME,
  findContainer,
  findStorageAccount,
  INPUT_ALIAS,
  JOB_NAME,
  OUTPUT_ALIAS,
  OUTPUT_PATH_PATTERN,
  RAW_CONTAINER,
  runSynapseQuery,
  saveStreamingQuery,
  sendEventBatch,
  startStreamingJob,
  streamingAnalyticsAzureResources,
  streamingAnalyticsAzureTasks,
  validateNamespaceName,
  validateStorageAccountName,
  validateStreamingQuery,
  validateSynapseQuery,
  validateWorkspaceName,
  type SimResult,
  type StreamingAnalyticsState,
  validatePipeline,
} from "./streaming-analytics-azure-sim";

const NOW = "2026-01-01T00:00:00.000Z";
const NAMESPACE = "eh-clickstream-lab";
const ACCOUNT = "stclickstreamlab";
const WORKSPACE = "syn-clickstream-lab";

function ok(result: SimResult): StreamingAnalyticsState {
  expect(result.ok).toBe(true);
  if (!result.ok) throw new Error(result.error);
  return result.state;
}

function error(result: SimResult): string {
  expect(result.ok).toBe(false);
  if (result.ok) throw new Error("Expected the action to fail");
  return result.error;
}

function withNamespace(): StreamingAnalyticsState {
  let state = createInitialStreamingAnalyticsState();
  state = ok(createNamespace(state, { name: NAMESPACE, tier: "Standard", throughputUnits: 1 }, NOW));
  state = ok(createEventHub(state, NAMESPACE, { name: EVENT_HUB_NAME, partitionCount: 4 }, NOW));
  state = ok(addConsumerGroup(state, NAMESPACE, EVENT_HUB_NAME, CONSUMER_GROUP_NAME, NOW));
  return state;
}

function withLake(): StreamingAnalyticsState {
  let state = withNamespace();
  state = ok(createStorageAccount(state, {
    name: ACCOUNT,
    performance: "Standard",
    redundancy: "LRS",
    accessTier: "Hot",
    hierarchicalNamespace: true,
  }, NOW));
  for (const container of [RAW_CONTAINER, CURATED_CONTAINER, ERRORS_CONTAINER]) {
    state = ok(addContainer(state, ACCOUNT, container, NOW));
  }
  return state;
}

function withJob(): StreamingAnalyticsState {
  let state = withLake();
  state = ok(createJob(state, { name: JOB_NAME, hosting: "cloud", streamingUnits: 3 }, NOW));
  state = ok(addJobInput(state, JOB_NAME, {
    name: INPUT_ALIAS,
    namespace: NAMESPACE,
    eventHub: EVENT_HUB_NAME,
    consumerGroup: CONSUMER_GROUP_NAME,
    serialization: "JSON",
  }, NOW));
  state = ok(addJobOutput(state, JOB_NAME, {
    name: OUTPUT_ALIAS,
    sink: "Data Lake Storage Gen2",
    account: ACCOUNT,
    container: CURATED_CONTAINER,
    pathPattern: OUTPUT_PATH_PATTERN,
    errorPolicy: "Drop",
  }, NOW));
  return state;
}

function withRunningJob(): StreamingAnalyticsState {
  let state = withJob();
  state = ok(saveStreamingQuery(state, JOB_NAME, DEFAULT_STREAM_QUERY));
  state = ok(configureEventOrdering(state, JOB_NAME, {
    lateArrivalToleranceSeconds: 30,
    outOfOrderToleranceSeconds: 10,
    action: "Adjust",
  }));
  state = ok(startStreamingJob(state, JOB_NAME, "Now", NOW));
  return state;
}

function withWorkspace(): StreamingAnalyticsState {
  let state = withRunningJob();
  state = ok(createSynapseWorkspace(state, {
    name: WORKSPACE,
    account: ACCOUNT,
    fileSystem: CURATED_CONTAINER,
    sqlAdmin: "sqladmin",
    managedIdentity: true,
  }, NOW));
  state = ok(runSynapseQuery(state, WORKSPACE, defaultSynapseQuery(ACCOUNT), NOW));
  return state;
}

function task(state: StreamingAnalyticsState, id: string) {
  const found = streamingAnalyticsAzureTasks(state).find((item) => item.id === id);
  expect(found, id).toBeDefined();
  return found!;
}

describe("streaming analytics Azure simulator", () => {
  it("teaches Event Hubs global names, Standard tier, partitions and consumer groups", () => {
    let state = createInitialStreamingAnalyticsState();
    expect(validateNamespaceName(state, "ab")).toMatch(/6 to 50/);
    expect(validateNamespaceName(state, "clickstream")).toMatch(/already taken/);
    expect(error(createNamespace(state, { name: NAMESPACE, tier: "Basic", throughputUnits: 1 }, NOW))).toMatch(
      /Basic.*Capture.*\$Default consumer group/,
    );
    expect(error(createNamespace(state, { name: NAMESPACE, tier: "Standard", throughputUnits: 2 }, NOW))).toMatch(/Use 1 throughput unit/);
    state = ok(createNamespace(state, { name: NAMESPACE, tier: "Standard", throughputUnits: 1 }, NOW));
    expect(error(createEventHub(state, NAMESPACE, { name: EVENT_HUB_NAME, partitionCount: 0 }, NOW))).toMatch(/1 to 32/);
    state = ok(createEventHub(state, NAMESPACE, { name: EVENT_HUB_NAME, partitionCount: 4 }, NOW));
    state = ok(addConsumerGroup(state, NAMESPACE, EVENT_HUB_NAME, CONSUMER_GROUP_NAME, NOW));
    expect(error(addConsumerGroup(state, NAMESPACE, EVENT_HUB_NAME, CONSUMER_GROUP_NAME, NOW))).toMatch(/already exists/);
    expect(task(state, "create-stream").done).toBe(true);
    expect(task(state, "create-stream").hint).toBeNull();
  });

  it("requires HNS, Standard/LRS/Hot and all three lake containers", () => {
    let state = withNamespace();
    expect(validateStorageAccountName(state, "stclickstream")).toMatch(/already taken/);
    expect(error(createStorageAccount(state, {
      name: ACCOUNT,
      performance: "Standard",
      redundancy: "LRS",
      accessTier: "Hot",
      hierarchicalNamespace: false,
    }, NOW))).toMatch(/Enable hierarchical namespace/);
    expect(error(createStorageAccount(state, {
      name: ACCOUNT,
      performance: "Premium",
      redundancy: "LRS",
      accessTier: "Hot",
      hierarchicalNamespace: true,
    }, NOW))).toMatch(/Standard performance/);
    state = ok(createStorageAccount(state, {
      name: ACCOUNT,
      performance: "Standard",
      redundancy: "LRS",
      accessTier: "Hot",
      hierarchicalNamespace: true,
    }, NOW));
    expect(error(addContainer(state, ACCOUNT, "Raw", NOW))).toMatch(/lowercase/);
    for (const container of [RAW_CONTAINER, CURATED_CONTAINER]) {
      state = ok(addContainer(state, ACCOUNT, container, NOW));
    }
    expect(task(state, "route-to-lake").done).toBe(false);
    expect(plainGuideText(task(state, "route-to-lake").hint ?? "")).toMatch(/errors/);
    state = ok(addContainer(state, ACCOUNT, ERRORS_CONTAINER, NOW));
    expect(findContainer(findStorageAccount(state, ACCOUNT), ERRORS_CONTAINER)?.name).toBe("errors");
  });

  it("wires the job input and output before the routing task turns green", () => {
    let state = withLake();
    expect(error(createJob(state, { name: JOB_NAME, hosting: "edge", streamingUnits: 3 }, NOW))).toMatch(/Cloud hosting/);
    state = ok(createJob(state, { name: JOB_NAME, hosting: "cloud", streamingUnits: 3 }, NOW));
    expect(error(addJobInput(state, JOB_NAME, {
      name: INPUT_ALIAS,
      namespace: NAMESPACE,
      eventHub: EVENT_HUB_NAME,
      consumerGroup: "missing",
      serialization: "JSON",
    }, NOW))).toMatch(/was not found/);
    state = ok(addJobInput(state, JOB_NAME, {
      name: INPUT_ALIAS,
      namespace: NAMESPACE,
      eventHub: EVENT_HUB_NAME,
      consumerGroup: CONSUMER_GROUP_NAME,
      serialization: "JSON",
    }, NOW));
    expect(task(state, "route-to-lake").done).toBe(false);
    expect(plainGuideText(task(state, "route-to-lake").hint ?? "")).toMatch(/click-out/);
    expect(error(addJobOutput(state, JOB_NAME, {
      name: OUTPUT_ALIAS,
      sink: "Data Lake Storage Gen2",
      account: ACCOUNT,
      container: "missing",
      pathPattern: OUTPUT_PATH_PATTERN,
      errorPolicy: "Drop",
    }, NOW))).toMatch(/does not exist/);
    state = ok(addJobOutput(state, JOB_NAME, {
      name: OUTPUT_ALIAS,
      sink: "Data Lake Storage Gen2",
      account: ACCOUNT,
      container: CURATED_CONTAINER,
      pathPattern: OUTPUT_PATH_PATTERN,
      errorPolicy: "Drop",
    }, NOW));
    expect(task(state, "route-to-lake").done).toBe(true);
  });

  it("validates event-time SAQL, saves event ordering, and starts deterministic windows", () => {
    let state = withJob();
    expect(validateStreamingQuery("SELECT * FROM click-in")).toMatch(/TIMESTAMP BY event_time/);
    expect(error(saveStreamingQuery(state, JOB_NAME, "SELECT * FROM click-in"))).toMatch(/TIMESTAMP BY event_time/);
    state = ok(saveStreamingQuery(state, JOB_NAME, DEFAULT_STREAM_QUERY));
    expect(error(startStreamingJob(state, JOB_NAME, "Now", NOW))).toMatch(/late-arrival tolerance of 30/);
    state = ok(configureEventOrdering(state, JOB_NAME, {
      lateArrivalToleranceSeconds: 30,
      outOfOrderToleranceSeconds: 10,
      action: "Adjust",
    }));
    state = ok(startStreamingJob(state, JOB_NAME, "Now", NOW));
    expect(task(state, "process-windows").done).toBe(true);
    const job = state.jobs[0];
    expect(job.status).toBe("Running");
    expect(job.windows).toHaveLength(3);
    expect(job.windows.reduce((sum, window) => sum + window.eventCount, 0)).toBe(9);
    const curated = findContainer(findStorageAccount(state, ACCOUNT), CURATED_CONTAINER);
    expect(curated?.blobs.some((blob) => blob.name.includes("clicks/") && blob.name.endsWith(".json"))).toBe(true);
  });

  it("requires a sample batch before the validation report can run", () => {
    const state = withWorkspace();
    expect(task(state, "catalog-data").done).toBe(true);
    expect(error(validatePipeline(state, WORKSPACE, NOW))).toMatch(/Send a sample batch/);
    expect(plainGuideText(task(state, "verify-results").hint ?? "")).toMatch(/Data generator/);
  });

  it("queries the lake with Synapse, sends a mixed batch and produces a green report", () => {
    let state = withRunningJob();
    expect(validateWorkspaceName(state, "synapse-clickstream")).toMatch(/already taken/);
    expect(error(createSynapseWorkspace(state, {
      name: WORKSPACE,
      account: ACCOUNT,
      fileSystem: CURATED_CONTAINER,
      sqlAdmin: "sqladmin",
      managedIdentity: false,
    }, NOW))).toMatch(/managed identity/);
    expect(validateSynapseQuery("SELECT 1")).toMatch(/CREATE EXTERNAL TABLE/);
    state = ok(createSynapseWorkspace(state, {
      name: WORKSPACE,
      account: ACCOUNT,
      fileSystem: CURATED_CONTAINER,
      sqlAdmin: "sqladmin",
      managedIdentity: true,
    }, NOW));
    state = ok(runSynapseQuery(state, WORKSPACE, defaultSynapseQuery(ACCOUNT), NOW));
    expect(task(state, "catalog-data").done).toBe(true);
    expect(state.workspaces[0].externalTable).toBe(EXTERNAL_TABLE_NAME);

    state = ok(sendEventBatch(state, NAMESPACE, EVENT_HUB_NAME, NOW));
    expect(state.batches[0].events.map((event) => event.status)).toEqual([
      "delivered", "delivered", "delivered", "delivered",
      "delivered", "delivered", "delivered", "delivered",
      "late", "late", "malformed", "malformed",
    ]);
    expect(state.jobs[0].metrics.inputEvents).toBe(12);
    expect(state.jobs[0].metrics.lateEvents).toBe(2);
    expect(state.jobs[0].metrics.malformedEvents).toBe(2);
    const errors = findContainer(findStorageAccount(state, ACCOUNT), ERRORS_CONTAINER);
    expect(errors?.blobs.some((blob) => blob.name.startsWith("malformed/"))).toBe(true);

    const beforeValidation = task(state, "verify-results");
    expect(beforeValidation.done).toBe(false);
    expect(plainGuideText(beforeValidation.hint ?? "")).toMatch(/Pipeline validation/);
    state = ok(validatePipeline(state, WORKSPACE, NOW));
    expect(task(state, "verify-results").done).toBe(true);
    const report = state.workspaces[0].validationReport!;
    expect(report.green).toBe(true);
    expect(state.workspaces[0].summaryQueryRan).toBe(true);
    expect(state.workspaces[0].statusQueryRan).toBe(true);
    expect(report.totalWindows).toBe(7);
    expect(report.sumEventCount).toBe(18);
    expect(report.statusRows).toEqual([
      { status: "delivered", records: 8 },
      { status: "late", records: 2 },
      { status: "malformed", records: 2 },
    ]);

    const tasks = streamingAnalyticsAzureTasks(state);
    expect(tasks.map((item) => item.id)).toEqual([
      "create-stream",
      "route-to-lake",
      "process-windows",
      "catalog-data",
      "verify-results",
    ]);
    expect(tasks.every((item) => item.done)).toBe(true);

    const resources = streamingAnalyticsAzureResources(state);
    expect(resources).toHaveLength(6);
    expect(resources.find((item) => item.label === "Event Hubs stream")?.value).toContain(`${EVENT_HUB_NAME} with 4 partitions`);
    expect(resources.find((item) => item.label === "Stream Analytics job")?.value).toContain("3 SU");
    expect(resources.find((item) => item.label === "Validation")?.value).toContain("18");
  });
});