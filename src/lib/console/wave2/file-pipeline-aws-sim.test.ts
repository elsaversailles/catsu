import { plainGuideText } from "@/lib/labs/guide-text";
import { describe, expect, it } from "vitest";
import {
  addSqsTrigger,
  BAD_FILE,
  createBucket,
  createFunction,
  createInitialFilePipelineState,
  createQueue,
  DEFAULT_QUEUE_INPUT,
  defaultQueuePolicy,
  deleteFunction,
  DLQ_NAME,
  filePipelineAwsResources,
  filePipelineAwsTasks,
  findBucket,
  findFunction,
  findQueue,
  findRule,
  FUNCTION_NAME,
  GOOD_FILE,
  GOOD_OUTPUT,
  messageKey,
  parsePattern,
  patternFromForm,
  patternMatches,
  policyAllowsRule,
  processPendingEvents,
  PROCESSOR_ROLE,
  QUEUE_NAME,
  sampleEvent,
  saveRule,
  sendMessage,
  setBucketEventBridge,
  setFunctionRole,
  SQS_BASIC_ROLE,
  summarizeInvoice,
  SAMPLE_FILES,
  updateQueue,
  uploadSampleFiles,
  type FilePipelineState,
  type QueueInput,
  type RuleInput,
  type SimResult,
} from "./file-pipeline-aws-sim";

const NOW = "2025-06-02T09:00:00.000Z";
const UPLOADS = "invoices-ana-uploads";
const PROCESSED = "invoices-ana-processed";

function ok(result: SimResult): FilePipelineState {
  if (!result.ok) {
    throw new Error(result.error);
  }
  return result.state;
}

function fail(result: SimResult): string {
  if (result.ok) {
    throw new Error("Expected the action to fail");
  }
  return result.error;
}

const done = (state: FilePipelineState, id: string) => filePipelineAwsTasks(state).find((task) => task.id === id)!;

const queueInput = (overrides: Partial<QueueInput> = {}): QueueInput => ({ ...DEFAULT_QUEUE_INPUT, ...overrides });

const goodPattern = (bucket = UPLOADS) => patternFromForm({ eventTypes: ["Object Created"], bucketName: bucket });

const ruleInput = (overrides: Partial<RuleInput> = {}): RuleInput => ({
  name: "invoice-uploads",
  description: "",
  enabled: true,
  patternText: goodPattern(),
  targetQueue: QUEUE_NAME,
  updateQueuePolicy: true,
  ...overrides,
});

function withBuckets(): FilePipelineState {
  let state = createInitialFilePipelineState();
  state = ok(createBucket(state, { name: UPLOADS }, NOW));
  state = ok(createBucket(state, { name: PROCESSED }, NOW));
  return ok(setBucketEventBridge(state, UPLOADS, true));
}

function withQueues(state = withBuckets()): FilePipelineState {
  state = ok(createQueue(state, queueInput({ name: DLQ_NAME, retentionPeriod: 14 * 86400 }), NOW));
  return ok(createQueue(state, queueInput({ name: QUEUE_NAME, visibilityTimeout: 180, dlqEnabled: true, dlqQueue: DLQ_NAME, maxReceiveCount: 3 }), NOW));
}

function withRule(state = withQueues()): FilePipelineState {
  return ok(saveRule(state, ruleInput(), NOW));
}

function withProcessor(state = withRule(), role = PROCESSOR_ROLE, report = true): FilePipelineState {
  state = ok(createFunction(state, { name: FUNCTION_NAME, runtime: "python3.13", architecture: "x86_64", roleMode: "existing", existingRole: role }, NOW));
  return ok(addSqsTrigger(state, FUNCTION_NAME, { queue: QUEUE_NAME, batchSize: 10, reportBatchItemFailures: report, enabled: true }, NOW));
}

function upload(state: FilePipelineState, keys = [GOOD_FILE, BAD_FILE]): FilePipelineState {
  return ok(uploadSampleFiles(state, UPLOADS, keys, NOW));
}

describe("file pipeline simulator: buckets", () => {
  it("creates buckets and rejects names that are taken or invalid", () => {
    const state = createInitialFilePipelineState();
    expect(fail(createBucket(state, { name: "invoices" }, NOW))).toMatch(/already exists in another account/);
    expect(fail(createBucket(state, { name: "Invoices_Uploads" }, NOW))).toMatch(/lowercase letters/);
    expect(fail(createBucket(state, { name: "ab" }, NOW))).toMatch(/between 3 and 63/);
    const next = ok(createBucket(state, { name: UPLOADS }, NOW));
    expect(fail(createBucket(next, { name: UPLOADS }, NOW))).toMatch(/You already own/);
    expect(findBucket(next, UPLOADS)?.eventBridge).toBe(false);
  });

  it("finishes the first task only when the uploads bucket alone sends events", () => {
    let state = createInitialFilePipelineState();
    state = ok(createBucket(state, { name: UPLOADS }, NOW));
    expect(plainGuideText(done(state, "create-buckets").hint ?? "")).toMatch(/contains "processed"/);
    state = ok(createBucket(state, { name: PROCESSED }, NOW));
    expect(plainGuideText(done(state, "create-buckets").hint ?? "")).toMatch(/Send notifications to Amazon EventBridge/);
    state = ok(setBucketEventBridge(state, PROCESSED, true));
    state = ok(setBucketEventBridge(state, UPLOADS, true));
    expect(plainGuideText(done(state, "create-buckets").hint ?? "")).toMatch(/off on invoices-ana-processed/);
    state = ok(setBucketEventBridge(state, PROCESSED, false));
    expect(done(state, "create-buckets").done).toBe(true);
  });
});

describe("file pipeline simulator: queues", () => {
  it("validates names, settings and the dead-letter queue", () => {
    const state = withBuckets();
    expect(fail(createQueue(state, queueInput({ name: "invoice jobs" }), NOW))).toMatch(/alphanumeric/);
    expect(fail(createQueue(state, queueInput({ name: "jobs", type: "fifo" }), NOW))).toMatch(/\.fifo/);
    expect(fail(createQueue(state, queueInput({ name: QUEUE_NAME, visibilityTimeout: 50000 }), NOW))).toMatch(/12 hours/);
    expect(fail(createQueue(state, queueInput({ name: QUEUE_NAME, dlqEnabled: true, dlqQueue: "" }), NOW))).toMatch(/Create it first/);
    const fifo = ok(createQueue(state, queueInput({ name: "jobs-dlq.fifo", type: "fifo" }), NOW));
    expect(fail(createQueue(fifo, queueInput({ name: QUEUE_NAME, dlqEnabled: true, dlqQueue: "jobs-dlq.fifo", maxReceiveCount: 3 }), NOW))).toMatch(
      /same type as the source queue/,
    );
    const dlq = ok(createQueue(state, queueInput({ name: DLQ_NAME }), NOW));
    expect(fail(createQueue(dlq, queueInput({ name: DLQ_NAME }), NOW))).toMatch(/already exists/);
    expect(fail(createQueue(dlq, queueInput({ name: QUEUE_NAME, dlqEnabled: true, dlqQueue: DLQ_NAME, maxReceiveCount: 0 }), NOW))).toMatch(/1 and 1,000/);
  });

  it("explains the 6x visibility timeout recommendation and accepts the fix", () => {
    let state = ok(createQueue(withBuckets(), queueInput({ name: DLQ_NAME }), NOW));
    const short = createQueue(state, queueInput({ name: QUEUE_NAME, dlqEnabled: true, dlqQueue: DLQ_NAME, maxReceiveCount: 3 }), NOW);
    expect(short.ok && short.notice).toMatch(/6 x 30 = 180 seconds/);
    state = ok(short);
    expect(plainGuideText(done(state, "create-queue").hint ?? "")).toMatch(/at least 180 seconds/);
    const queue = findQueue(state, QUEUE_NAME)!;
    state = ok(updateQueue(state, QUEUE_NAME, { ...queueInput({ name: QUEUE_NAME, dlqEnabled: true, dlqQueue: DLQ_NAME, maxReceiveCount: 5, visibilityTimeout: 180 }), policy: queue.policy }));
    expect(plainGuideText(done(state, "create-queue").hint ?? "")).toMatch(/Set it to 3/);
    state = ok(updateQueue(state, QUEUE_NAME, { ...queueInput({ name: QUEUE_NAME, dlqEnabled: true, dlqQueue: DLQ_NAME, maxReceiveCount: 3, visibilityTimeout: 180 }), policy: queue.policy }));
    expect(done(state, "create-queue").done).toBe(true);
    expect(fail(updateQueue(state, QUEUE_NAME, { ...queueInput(), policy: "{ nope" }))).toMatch(/isn't valid JSON/);
  });

  it("asks for the dead-letter queue first", () => {
    const state = ok(createQueue(withBuckets(), queueInput({ name: QUEUE_NAME, visibilityTimeout: 180 }), NOW));
    expect(plainGuideText(done(state, "create-queue").hint ?? "")).toMatch(/Create the dead-letter queue invoice-jobs-dlq/);
  });
});

describe("file pipeline simulator: rules", () => {
  it("parses and matches event patterns like EventBridge", () => {
    expect(parsePattern("{").ok).toBe(false);
    const leaf = parsePattern('{"source": "aws.s3"}');
    expect(!leaf.ok && leaf.error).toMatch(/must be an object or an array/);
    expect(parsePattern("{}").ok).toBe(false);
    expect(patternMatches(goodPattern(), sampleEvent(UPLOADS))).toBe(true);
    expect(patternMatches(goodPattern(), sampleEvent(PROCESSED))).toBe(false);
    expect(patternMatches('{"detail": {"object": {"key": [{"suffix": ".csv"}]}}}', sampleEvent(UPLOADS))).toBe(true);
    expect(patternMatches('{"detail": {"object": {"key": [{"prefix": "processed/"}]}}}', sampleEvent(UPLOADS))).toBe(false);
  });

  it("accepts a pattern without a bucket filter or with Object Deleted, but doesn't finish the task", () => {
    let state = ok(saveRule(withQueues(), ruleInput({ patternText: patternFromForm({ eventTypes: ["Object Created"], bucketName: "" }) }), NOW));
    expect(plainGuideText(done(state, "create-rule").hint ?? "")).toMatch(/matches uploads to any bucket/);
    state = ok(saveRule(state, ruleInput({ patternText: patternFromForm({ eventTypes: ["Object Deleted"], bucketName: UPLOADS }) }), NOW, "invoice-uploads"));
    expect(plainGuideText(done(state, "create-rule").hint ?? "")).toMatch(/doesn't match an Object Created event/);
    expect(fail(saveRule(state, ruleInput(), NOW))).toBe("Rule invoice-uploads already exists on EventBus default.");
    state = ok(saveRule(state, ruleInput(), NOW, "invoice-uploads"));
    expect(done(state, "create-rule").done).toBe(true);
  });

  it("needs the queue policy to allow EventBridge", () => {
    let state = ok(saveRule(withQueues(), ruleInput({ updateQueuePolicy: false }), NOW));
    expect(policyAllowsRule(findQueue(state, QUEUE_NAME)!, "invoice-uploads")).toBe(false);
    expect(plainGuideText(done(state, "create-rule").hint ?? "")).toMatch(/access policy/);
    // A pipeline run shows the failed delivery.
    state = upload(withProcessor(state));
    const run = processPendingEvents(state, NOW);
    expect(run.tone).toBe("warning");
    expect(run.summary).toMatch(/couldn't deliver invoice-1001.csv/);
    expect(findRule(run.state, "invoice-uploads")?.failedInvocations).toBe(2);
    // Saving again with the policy update fixes it.
    state = ok(saveRule(run.state, ruleInput(), NOW, "invoice-uploads"));
    expect(policyAllowsRule(findQueue(state, QUEUE_NAME)!, "invoice-uploads")).toBe(true);
    expect(done(state, "create-rule").done).toBe(true);
  });

  it("rejects a missing target and invalid JSON", () => {
    expect(fail(saveRule(withQueues(), ruleInput({ targetQueue: "" }), NOW))).toMatch(/Choose an SQS queue/);
    expect(fail(saveRule(withQueues(), ruleInput({ patternText: '{"source": ["aws.s3"],}' }), NOW))).toMatch(/Event pattern is not valid/);
    expect(fail(saveRule(withQueues(), ruleInput({ name: "bad name" }), NOW))).toMatch(/up to 64 characters/);
  });
});

describe("file pipeline simulator: processor", () => {
  it("rejects an SQS trigger when the role has only basic permissions", () => {
    let state = ok(createFunction(withRule(), { name: FUNCTION_NAME, runtime: "nodejs22.x", architecture: "arm64", roleMode: "new", existingRole: "" }, NOW));
    expect(findFunction(state, FUNCTION_NAME)?.role).toMatch(/^invoice-processor-role-/);
    expect(fail(createFunction(state, { name: FUNCTION_NAME, runtime: "nodejs22.x", architecture: "arm64", roleMode: "new", existingRole: "" }, NOW))).toBe(
      "Function already exist: invoice-processor",
    );
    const error = fail(addSqsTrigger(state, FUNCTION_NAME, { queue: QUEUE_NAME, batchSize: 10, reportBatchItemFailures: true, enabled: true }, NOW));
    expect(error).toMatch(/does not have permissions to call ReceiveMessage on SQS/);
    expect(plainGuideText(done(state, "create-processor").hint ?? "")).toMatch(/choose invoice-processor-role/);
    state = ok(setFunctionRole(state, FUNCTION_NAME, PROCESSOR_ROLE));
    expect(fail(addSqsTrigger(state, FUNCTION_NAME, { queue: QUEUE_NAME, batchSize: 50, reportBatchItemFailures: true, enabled: true }, NOW))).toMatch(/1 to 10/);
    state = ok(addSqsTrigger(state, FUNCTION_NAME, { queue: QUEUE_NAME, batchSize: 10, reportBatchItemFailures: true, enabled: true }, NOW));
    expect(done(state, "create-processor").done).toBe(true);
    expect(fail(addSqsTrigger(state, FUNCTION_NAME, { queue: QUEUE_NAME, batchSize: 10, reportBatchItemFailures: true, enabled: true }, NOW))).toMatch(/already exists/);
  });

  it("checks the visibility timeout against the function timeout when the trigger is added", () => {
    let state = ok(createQueue(withBuckets(), queueInput({ name: DLQ_NAME }), NOW));
    state = ok(createQueue(state, queueInput({ name: QUEUE_NAME, visibilityTimeout: 20, dlqEnabled: true, dlqQueue: DLQ_NAME, maxReceiveCount: 3 }), NOW));
    state = ok(createFunction(state, { name: FUNCTION_NAME, runtime: "python3.13", architecture: "x86_64", roleMode: "existing", existingRole: PROCESSOR_ROLE }, NOW));
    expect(fail(addSqsTrigger(state, FUNCTION_NAME, { queue: QUEUE_NAME, batchSize: 10, reportBatchItemFailures: false, enabled: true }, NOW))).toMatch(
      /Queue visibility timeout: 20 seconds is less than Function timeout: 30 seconds/,
    );
    const queue = findQueue(state, QUEUE_NAME)!;
    state = ok(updateQueue(state, QUEUE_NAME, { ...queueInput({ visibilityTimeout: 60, dlqEnabled: true, dlqQueue: DLQ_NAME, maxReceiveCount: 3 }), policy: queue.policy }));
    const added = addSqsTrigger(state, FUNCTION_NAME, { queue: QUEUE_NAME, batchSize: 10, reportBatchItemFailures: false, enabled: true }, NOW);
    expect(added.ok && added.notice).toMatch(/recommends at least 6 x the function timeout \(180 seconds\)/);
  });

  it("flags a runtime the processor code isn't written for and allows deleting the function", () => {
    let state = ok(createFunction(withRule(), { name: FUNCTION_NAME, runtime: "java21", architecture: "x86_64", roleMode: "existing", existingRole: PROCESSOR_ROLE }, NOW));
    expect(plainGuideText(done(state, "create-processor").hint ?? "")).toMatch(/Python 3.13 or Node.js 22.x/);
    state = ok(deleteFunction(state, FUNCTION_NAME));
    expect(state.functions).toHaveLength(0);
  });
});

describe("file pipeline simulator: pipeline", () => {
  it("summarizes valid invoices and explains broken ones", () => {
    const good = SAMPLE_FILES.find((file) => file.key === GOOD_FILE)!;
    expect(summarizeInvoice(good.key, good.body, "s3://x").total).toBe(1106);
    const bad = SAMPLE_FILES.find((file) => file.key === BAD_FILE)!;
    expect(() => summarizeInvoice(bad.key, bad.body, "s3://x")).toThrow('quantity "two" is not a number');
    const json = SAMPLE_FILES.find((file) => file.key.endsWith(".json"))!;
    expect(summarizeInvoice(json.key, json.body, "s3://x").total).toBe(700);
  });

  it("processes the good file and moves the bad file to the DLQ after 3 receives", () => {
    const state = upload(withProcessor());
    expect(state.pendingEvents).toHaveLength(2);
    expect(plainGuideText(done(state, "test-pipeline").hint ?? "")).toMatch(/Process pending events/);
    const run = processPendingEvents(state, NOW);
    expect(run.summary).toMatch(/SQS moved invoice-1002.csv to invoice-jobs-dlq after 3 receives/);
    const output = findBucket(run.state, PROCESSED)!.objects.find((object) => object.key === GOOD_OUTPUT);
    expect(JSON.parse(output!.body)).toMatchObject({ invoice_id: "1001", lines: 3, total: 1106 });
    expect(findQueue(run.state, QUEUE_NAME)?.messages).toHaveLength(0);
    const dlq = findQueue(run.state, DLQ_NAME)!;
    expect(dlq.messages.map(messageKey)).toEqual([BAD_FILE]);
    expect(dlq.messages[0].receiveCount).toBe(3);
    const logs = findFunction(run.state, FUNCTION_NAME)!.logs.map((log) => log.message);
    expect(logs.filter((line) => line.includes('quantity "two" is not a number'))).toHaveLength(3);
    expect(logs.some((line) => line.startsWith("REPORT RequestId:"))).toBe(true);
    expect(filePipelineAwsTasks(run.state).every((task) => task.done)).toBe(true);
    const resources = filePipelineAwsResources(run.state);
    expect(resources).toHaveLength(6);
    expect(resources.find((item) => item.label === "Pipeline results")?.value).toBe("1 file(s) processed, 1 message(s) in the dead-letter queue");
    expect(resources.find((item) => item.label === "EventBridge rule")?.value).toMatch(/aws\.s3 Object Created from invoices-ana-uploads/);
  });

  it("retries the whole batch when Report batch item failures is off", () => {
    const run = processPendingEvents(upload(withProcessor(withRule(), PROCESSOR_ROLE, false)), NOW);
    expect(findQueue(run.state, DLQ_NAME)?.messages.map(messageKey).sort()).toEqual([GOOD_FILE, BAD_FILE]);
    expect(run.summary).toMatch(/messages that succeeded were retried/);
  });

  it("logs AccessDenied when the role can't read the uploads bucket", () => {
    const run = processPendingEvents(upload(withProcessor(withRule(), SQS_BASIC_ROLE)), NOW);
    const logs = findFunction(run.state, FUNCTION_NAME)!.logs.map((log) => log.message);
    expect(logs.some((line) => line.includes("(AccessDenied) when calling the GetObject operation"))).toBe(true);
    expect(findBucket(run.state, PROCESSED)!.objects).toHaveLength(0);
    expect(done(run.state, "test-pipeline").done).toBe(false);
    expect(plainGuideText(done(run.state, "test-pipeline").hint ?? "")).toMatch(/choose invoice-processor-role/);
  });

  it("matches nothing with an Object Deleted pattern", () => {
    let state = ok(saveRule(withQueues(), ruleInput({ patternText: patternFromForm({ eventTypes: ["Object Deleted"], bucketName: UPLOADS }) }), NOW));
    state = upload(withProcessor(state));
    const run = processPendingEvents(state, NOW);
    expect(run.summary).toMatch(/No rule matched these events/);
    expect(findQueue(run.state, QUEUE_NAME)?.messages).toHaveLength(0);
  });

  it("does nothing when the uploads bucket doesn't send events, and skips output files without a bucket filter", () => {
    let state = ok(setBucketEventBridge(withProcessor(), UPLOADS, false));
    state = upload(state);
    expect(state.pendingEvents).toHaveLength(0);
    expect(processPendingEvents(state, NOW).summary).toMatch(/No pending events/);

    state = ok(setBucketEventBridge(withProcessor(), PROCESSED, true));
    state = ok(saveRule(state, ruleInput({ patternText: patternFromForm({ eventTypes: ["Object Created"], bucketName: "" }) }), NOW, "invoice-uploads"));
    const run = processPendingEvents(upload(state, [GOOD_FILE]), NOW);
    const logs = findFunction(run.state, FUNCTION_NAME)!.logs.map((log) => log.message);
    expect(logs.some((line) => line.includes("it's an output file, not an upload"))).toBe(true);
  });

  it("delivers messages sent by hand and keeps a policy without EventBridge strict", () => {
    let state = withProcessor();
    state = ok(sendMessage(state, QUEUE_NAME, "hello", NOW));
    const run = processPendingEvents(state, NOW);
    expect(findFunction(run.state, FUNCTION_NAME)!.logs.some((log) => log.message.includes("JSONDecodeError"))).toBe(true);
    expect(findQueue(run.state, DLQ_NAME)?.messages).toHaveLength(1);
    expect(policyAllowsRule({ ...findQueue(state, QUEUE_NAME)!, policy: defaultQueuePolicy(QUEUE_NAME) }, "invoice-uploads")).toBe(false);
  });
});
