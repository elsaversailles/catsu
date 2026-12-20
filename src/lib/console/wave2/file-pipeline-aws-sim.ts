import { dyn } from "../../labs/guide-text";
/**
 * Simulator for the event-driven file pipeline lab on AWS: S3 buckets that
 * send events to EventBridge, a rule that routes Object Created events to an
 * SQS queue with a dead-letter queue, and a Lambda function that summarizes
 * each invoice into the processed bucket.
 *
 * Everything is pure: actions take a state and return a new one or an error
 * that explains the mistake the way AWS would. The pipeline only moves when
 * the learner runs `processPendingEvents`, so results are deterministic.
 */
import type { LabTask } from "@/lib/labs/project";
import type { ProjectResource } from "@/lib/labs/types";

export const ACCOUNT_ID = "123456789012";
export const REGION = "us-east-1";
export const REGION_LABEL = "US East (N. Virginia)";
export const QUEUE_NAME = "invoice-jobs";
export const DLQ_NAME = "invoice-jobs-dlq";
export const FUNCTION_NAME = "invoice-processor";
export const DEFAULT_FUNCTION_TIMEOUT = 30;
export const PROCESSOR_ROLE = "invoice-processor-role";
export const SQS_BASIC_ROLE = "lambda-sqs-basic-role";
export const GOOD_FILE = "invoice-1001.csv";
export const BAD_FILE = "invoice-1002.csv";
export const GOOD_OUTPUT = "processed/invoice-1001.json";

/* ---------------------------------------------------------------------- */
/* Types                                                                  */
/* ---------------------------------------------------------------------- */

export interface S3Object {
  key: string;
  body: string;
  size: number;
  contentType: string;
  lastModified: string;
}

export interface Bucket {
  name: string;
  createdAt: string;
  eventBridge: boolean;
  objects: S3Object[];
}

export type QueueType = "standard" | "fifo";

export interface QueueMessage {
  id: string;
  body: string;
  sentAt: string;
  receiveCount: number;
  /** Set when SQS moved the message here from a source queue. */
  movedFrom?: string;
}

export interface Queue {
  name: string;
  type: QueueType;
  createdAt: string;
  /** Seconds. */
  visibilityTimeout: number;
  /** Seconds. */
  retentionPeriod: number;
  /** Seconds. */
  deliveryDelay: number;
  /** Seconds. */
  receiveWaitTime: number;
  /** KB. */
  maxMessageSize: number;
  dlq: { queue: string; maxReceiveCount: number } | null;
  policy: string;
  messages: QueueMessage[];
}

export interface Rule {
  name: string;
  description: string;
  enabled: boolean;
  patternText: string;
  targetQueue: string;
  createdAt: string;
  matched: number;
  invocations: number;
  failedInvocations: number;
  lastFailure: string | null;
}

export interface RolePermissions {
  logs: boolean;
  sqs: boolean;
  s3Read: boolean;
  s3Write: boolean;
}

export interface Role {
  name: string;
  description: string;
  policies: string[];
  permissions: RolePermissions;
}

export interface Trigger {
  uuid: string;
  queue: string;
  batchSize: number;
  reportBatchItemFailures: boolean;
  enabled: boolean;
  createdAt: string;
}

export interface LogEvent {
  time: string;
  stream: string;
  message: string;
}

export interface LambdaFunction {
  name: string;
  runtime: string;
  architecture: "x86_64" | "arm64";
  role: string;
  timeout: number;
  memory: number;
  createdAt: string;
  triggers: Trigger[];
  logs: LogEvent[];
  invocations: number;
  errors: number;
}

export interface S3Event {
  id: string;
  detailType: "Object Created";
  bucket: string;
  key: string;
  size: number;
  time: string;
}

export interface FilePipelineState {
  buckets: Bucket[];
  queues: Queue[];
  rules: Rule[];
  functions: LambdaFunction[];
  roles: Role[];
  pendingEvents: S3Event[];
  /** Drives every fake ID, so results are deterministic. */
  counter: number;
  runs: number;
}

export type SimResult = { ok: true; state: FilePipelineState; notice?: string } | { ok: false; error: string };

/* ---------------------------------------------------------------------- */
/* Initial state, IDs and lookups                                         */
/* ---------------------------------------------------------------------- */

export function createInitialFilePipelineState(): FilePipelineState {
  return {
    buckets: [],
    queues: [],
    rules: [],
    functions: [],
    roles: [
      {
        name: PROCESSOR_ROLE,
        description: "Logs, SQS receive and delete, read the uploads bucket and write the processed bucket",
        policies: ["AWSLambdaBasicExecutionRole", "AWSLambdaSQSQueueExecutionRole", "InvoiceBucketsAccess"],
        permissions: { logs: true, sqs: true, s3Read: true, s3Write: true },
      },
      {
        name: SQS_BASIC_ROLE,
        description: "Logs and SQS receive and delete only (no Amazon S3 access)",
        policies: ["AWSLambdaBasicExecutionRole", "AWSLambdaSQSQueueExecutionRole"],
        permissions: { logs: true, sqs: true, s3Read: false, s3Write: false },
      },
    ],
    pendingEvents: [],
    counter: 0,
    runs: 0,
  };
}

/** A deterministic hex string for fake IDs. */
function hex(seed: number, length: number): string {
  let value = (seed * 2654435761 + 0x9e3779b9) >>> 0;
  let out = "";
  while (out.length < length) {
    value = (value * 1103515245 + 12345) >>> 0;
    out += value.toString(16).padStart(8, "0");
  }
  return out.slice(0, length);
}

export function fakeUuid(seed: number): string {
  const h = hex(seed, 32);
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

function nextId(state: FilePipelineState): [string, FilePipelineState] {
  const counter = state.counter + 1;
  return [fakeUuid(counter), { ...state, counter }];
}

export const bucketArn = (name: string) => `arn:aws:s3:::${name}`;
export const queueArn = (name: string) => `arn:aws:sqs:${REGION}:${ACCOUNT_ID}:${name}`;
export const queueUrl = (name: string) => `https://sqs.${REGION}.amazonaws.com/${ACCOUNT_ID}/${name}`;
export const ruleArn = (name: string) => `arn:aws:events:${REGION}:${ACCOUNT_ID}:rule/${name}`;
export const BUS_ARN = `arn:aws:events:${REGION}:${ACCOUNT_ID}:event-bus/default`;
export const functionArn = (name: string) => `arn:aws:lambda:${REGION}:${ACCOUNT_ID}:function:${name}`;
export const roleArn = (name: string) => `arn:aws:iam::${ACCOUNT_ID}:role/${name}`;

export const findBucket = (state: FilePipelineState, name: string) => state.buckets.find((bucket) => bucket.name === name);
export const findQueue = (state: FilePipelineState, name: string) => state.queues.find((queue) => queue.name === name);
export const findRule = (state: FilePipelineState, name: string) => state.rules.find((rule) => rule.name === name);
export const findFunction = (state: FilePipelineState, name: string) => state.functions.find((fn) => fn.name === name);
export const findRole = (state: FilePipelineState, name: string) => state.roles.find((role) => role.name === name);

const isUploadsName = (name: string) => name.includes("uploads") && !name.includes("processed");
const isProcessedName = (name: string) => name.includes("processed") && !name.includes("uploads");

/** The learner's uploads bucket: the one with "uploads" in its name, preferring one that sends events. */
export function uploadsBucket(state: FilePipelineState): Bucket | undefined {
  const candidates = state.buckets.filter((bucket) => isUploadsName(bucket.name));
  return candidates.find((bucket) => bucket.eventBridge) ?? candidates[0];
}

export function processedBucket(state: FilePipelineState): Bucket | undefined {
  return state.buckets.find((bucket) => isProcessedName(bucket.name));
}

/** Seconds as the console shows them, like "3 minutes" or "4 days". */
export function formatDuration(seconds: number): string {
  const units: Array<[number, string]> = [
    [86400, "day"],
    [3600, "hour"],
    [60, "minute"],
  ];
  for (const [size, unit] of units) {
    if (seconds >= size && seconds % size === 0) {
      const count = seconds / size;
      return `${count} ${unit}${count === 1 ? "" : "s"}`;
    }
  }
  return `${seconds} second${seconds === 1 ? "" : "s"}`;
}

/* ---------------------------------------------------------------------- */
/* Amazon S3                                                              */
/* ---------------------------------------------------------------------- */

const TAKEN_BUCKETS = new Set(["invoices", "uploads", "processed", "invoice-uploads", "invoice-processed", "finance", "test", "data"]);

export function validateBucketName(state: FilePipelineState, raw: string): string | null {
  const name = raw.trim();
  if (!name) {
    return "Enter a bucket name.";
  }
  if (name.length < 3 || name.length > 63) {
    return "Bucket names must be between 3 and 63 characters long.";
  }
  if (!/^[a-z0-9][a-z0-9.-]*[a-z0-9]$/.test(name)) {
    return "Bucket names can use only lowercase letters, numbers, dots (.) and hyphens (-), and must begin and end with a letter or number.";
  }
  if (name.includes("..")) {
    return "Bucket names must not contain two adjacent periods.";
  }
  if (/^\d+\.\d+\.\d+\.\d+$/.test(name)) {
    return "Bucket names must not be formatted as an IP address.";
  }
  if (findBucket(state, name)) {
    return `You already own a bucket named "${name}". Choose a different name.`;
  }
  if (TAKEN_BUCKETS.has(name)) {
    return `A bucket named "${name}" already exists in another account. Bucket names are shared by every AWS account, so add something unique, like "${name}-ana-2025".`;
  }
  return null;
}

export function createBucket(state: FilePipelineState, input: { name: string }, now: string): SimResult {
  const error = validateBucketName(state, input.name);
  if (error) {
    return { ok: false, error };
  }
  const bucket: Bucket = { name: input.name.trim(), createdAt: now, eventBridge: false, objects: [] };
  return { ok: true, state: { ...state, buckets: [...state.buckets, bucket] } };
}

function updateBucket(state: FilePipelineState, name: string, change: (bucket: Bucket) => Bucket): FilePipelineState {
  return { ...state, buckets: state.buckets.map((bucket) => (bucket.name === name ? change(bucket) : bucket)) };
}

export function setBucketEventBridge(state: FilePipelineState, name: string, on: boolean): SimResult {
  if (!findBucket(state, name)) {
    return { ok: false, error: `The bucket "${name}" doesn't exist.` };
  }
  return { ok: true, state: updateBucket(state, name, (bucket) => ({ ...bucket, eventBridge: on })) };
}

export interface SampleFile {
  key: string;
  description: string;
  contentType: string;
  body: string;
}

export const SAMPLE_FILES: SampleFile[] = [
  {
    key: GOOD_FILE,
    description: "A valid invoice with three lines",
    contentType: "text/csv",
    body: [
      "invoice_id,line,description,quantity,unit_price,currency",
      "1001,1,Office chairs,4,129.50,USD",
      "1001,2,Standing desk,1,489.00,USD",
      "1001,3,Desk lamps,4,24.75,USD",
    ].join("\n"),
  },
  {
    key: BAD_FILE,
    description: "A broken invoice: one quantity is a word, not a number",
    contentType: "text/csv",
    body: [
      "invoice_id,line,description,quantity,unit_price,currency",
      "1002,1,Printer paper,10,6.25,USD",
      "1002,2,Toner cartridge,two,89.00,USD",
    ].join("\n"),
  },
  {
    key: "invoice-1003.json",
    description: "A valid invoice in JSON (optional)",
    contentType: "application/json",
    body: JSON.stringify(
      { invoice_id: "1003", currency: "USD", lines: [{ description: "Cloud training seats", quantity: 2, unit_price: 350 }] },
      null,
      2,
    ),
  },
];

const byteLength = (text: string) => new TextEncoder().encode(text).length;

function putObject(state: FilePipelineState, bucketName: string, object: Omit<S3Object, "size">, now: string): FilePipelineState {
  const full: S3Object = { ...object, size: byteLength(object.body) };
  let next = updateBucket(state, bucketName, (bucket) => ({
    ...bucket,
    objects: [...bucket.objects.filter((item) => item.key !== full.key), full].sort((a, b) => a.key.localeCompare(b.key)),
  }));
  const bucket = findBucket(next, bucketName);
  if (bucket?.eventBridge) {
    const [id, withId] = nextId(next);
    next = {
      ...withId,
      pendingEvents: [...withId.pendingEvents, { id, detailType: "Object Created", bucket: bucketName, key: full.key, size: full.size, time: now }],
    };
  }
  return next;
}

export function uploadSampleFiles(state: FilePipelineState, bucketName: string, keys: string[], now: string): SimResult {
  if (!findBucket(state, bucketName)) {
    return { ok: false, error: `The bucket "${bucketName}" doesn't exist.` };
  }
  if (keys.length === 0) {
    return { ok: false, error: "Add at least one file to upload." };
  }
  let next = state;
  for (const key of keys) {
    const file = SAMPLE_FILES.find((item) => item.key === key);
    if (!file) {
      return { ok: false, error: `Unknown sample file ${key}.` };
    }
    next = putObject(next, bucketName, { key: file.key, body: file.body, contentType: file.contentType, lastModified: now }, now);
  }
  return { ok: true, state: next };
}

/* ---------------------------------------------------------------------- */
/* Amazon SQS                                                             */
/* ---------------------------------------------------------------------- */

export interface QueueInput {
  name: string;
  type: QueueType;
  visibilityTimeout: number;
  retentionPeriod: number;
  deliveryDelay: number;
  receiveWaitTime: number;
  maxMessageSize: number;
  dlqEnabled: boolean;
  dlqQueue: string;
  maxReceiveCount: number;
}

export const DEFAULT_QUEUE_INPUT: QueueInput = {
  name: "",
  type: "standard",
  visibilityTimeout: 30,
  retentionPeriod: 4 * 86400,
  deliveryDelay: 0,
  receiveWaitTime: 0,
  maxMessageSize: 256,
  dlqEnabled: false,
  dlqQueue: "",
  maxReceiveCount: 10,
};

export function defaultQueuePolicy(name: string): string {
  return JSON.stringify(
    {
      Version: "2012-10-17",
      Id: "__default_policy_ID",
      Statement: [
        {
          Sid: "__owner_statement",
          Effect: "Allow",
          Principal: { AWS: `arn:aws:iam::${ACCOUNT_ID}:root` },
          Action: "SQS:*",
          Resource: queueArn(name),
        },
      ],
    },
    null,
    2,
  );
}

const isInt = (value: number) => Number.isFinite(value) && Number.isInteger(value);

function validateQueueSettings(state: FilePipelineState, name: string, input: QueueInput): string | null {
  if (!isInt(input.visibilityTimeout) || input.visibilityTimeout < 0 || input.visibilityTimeout > 43200) {
    return "Visibility timeout must be between 0 seconds and 12 hours.";
  }
  if (!isInt(input.retentionPeriod) || input.retentionPeriod < 60 || input.retentionPeriod > 1209600) {
    return "Message retention period must be between 1 minute and 14 days.";
  }
  if (!isInt(input.deliveryDelay) || input.deliveryDelay < 0 || input.deliveryDelay > 900) {
    return "Delivery delay must be between 0 seconds and 15 minutes.";
  }
  if (!isInt(input.receiveWaitTime) || input.receiveWaitTime < 0 || input.receiveWaitTime > 20) {
    return "Receive message wait time must be between 0 and 20 seconds.";
  }
  if (!isInt(input.maxMessageSize) || input.maxMessageSize < 1 || input.maxMessageSize > 256) {
    return "Maximum message size must be between 1 KB and 256 KB.";
  }
  if (input.dlqEnabled) {
    if (!input.dlqQueue) {
      return "Choose the queue to use as the dead-letter queue. Create it first if it isn't in the list.";
    }
    const dlq = findQueue(state, input.dlqQueue);
    if (!dlq) {
      return `The dead-letter queue ${input.dlqQueue} doesn't exist. Create it first.`;
    }
    if (dlq.name === name) {
      return "A queue can't be its own dead-letter queue. Choose a separate queue.";
    }
    if (dlq.type !== input.type) {
      return `The dead-letter queue must be the same type as the source queue. ${dlq.name} is a ${dlq.type === "fifo" ? "FIFO" : "Standard"} queue.`;
    }
    if (!isInt(input.maxReceiveCount) || input.maxReceiveCount < 1 || input.maxReceiveCount > 1000) {
      return "Maximum receives must be between 1 and 1,000.";
    }
  }
  return null;
}

export function validateQueueName(state: FilePipelineState, raw: string, type: QueueType): string | null {
  const name = raw.trim();
  if (!name) {
    return "Enter a queue name.";
  }
  if (name.length > 80) {
    return "A queue name can have up to 80 characters.";
  }
  const base = type === "fifo" ? name.replace(/\.fifo$/, "") : name;
  if (!/^[A-Za-z0-9_-]+$/.test(base)) {
    return "A queue name can use only alphanumeric characters, hyphens (-) and underscores (_).";
  }
  if (type === "fifo" && !name.endsWith(".fifo")) {
    return 'The name of a FIFO queue must end with the ".fifo" suffix.';
  }
  if (findQueue(state, name)) {
    return `A queue named ${name} already exists in this Region.`;
  }
  return null;
}

export function createQueue(state: FilePipelineState, input: QueueInput, now: string): SimResult {
  const name = input.name.trim();
  const error = validateQueueName(state, name, input.type) ?? validateQueueSettings(state, name, input);
  if (error) {
    return { ok: false, error };
  }
  const queue: Queue = {
    name,
    type: input.type,
    createdAt: now,
    visibilityTimeout: input.visibilityTimeout,
    retentionPeriod: input.retentionPeriod,
    deliveryDelay: input.deliveryDelay,
    receiveWaitTime: input.receiveWaitTime,
    maxMessageSize: input.maxMessageSize,
    dlq: input.dlqEnabled ? { queue: input.dlqQueue, maxReceiveCount: input.maxReceiveCount } : null,
    policy: defaultQueuePolicy(name),
    messages: [],
  };
  return { ok: true, state: { ...state, queues: [...state.queues, queue] }, notice: visibilityNotice(state, queue) ?? undefined };
}

function updateQueueIn(state: FilePipelineState, name: string, change: (queue: Queue) => Queue): FilePipelineState {
  return { ...state, queues: state.queues.map((queue) => (queue.name === name ? change(queue) : queue)) };
}

export function validatePolicy(text: string): string | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch (error) {
    return `The access policy isn't valid JSON: ${(error as Error).message}`;
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return "The access policy must be a JSON object with Version and Statement.";
  }
  const policy = parsed as { Version?: unknown; Statement?: unknown };
  if (policy.Version !== "2012-10-17") {
    return 'Invalid value for the parameter Policy: set "Version" to "2012-10-17".';
  }
  const statements = Array.isArray(policy.Statement) ? policy.Statement : policy.Statement ? [policy.Statement] : [];
  if (statements.length === 0) {
    return "Invalid value for the parameter Policy: the policy needs at least one statement.";
  }
  for (const statement of statements as Array<Record<string, unknown>>) {
    if (statement.Effect !== "Allow" && statement.Effect !== "Deny") {
      return 'Invalid value for the parameter Policy: each statement needs "Effect": "Allow" or "Deny".';
    }
    if (!statement.Principal || !statement.Action) {
      return "Invalid value for the parameter Policy: each statement needs a Principal and an Action.";
    }
  }
  return null;
}

export function updateQueue(state: FilePipelineState, name: string, input: QueueInput & { policy: string }): SimResult {
  const queue = findQueue(state, name);
  if (!queue) {
    return { ok: false, error: `The queue ${name} doesn't exist.` };
  }
  const error = validateQueueSettings(state, name, { ...input, type: queue.type }) ?? validatePolicy(input.policy);
  if (error) {
    return { ok: false, error };
  }
  const updated: Queue = {
    ...queue,
    visibilityTimeout: input.visibilityTimeout,
    retentionPeriod: input.retentionPeriod,
    deliveryDelay: input.deliveryDelay,
    receiveWaitTime: input.receiveWaitTime,
    maxMessageSize: input.maxMessageSize,
    dlq: input.dlqEnabled ? { queue: input.dlqQueue, maxReceiveCount: input.maxReceiveCount } : null,
    policy: input.policy,
  };
  return { ok: true, state: updateQueueIn(state, name, () => updated), notice: visibilityNotice(state, updated) ?? undefined };
}

export function deleteQueue(state: FilePipelineState, name: string): SimResult {
  if (!findQueue(state, name)) {
    return { ok: false, error: `The queue ${name} doesn't exist.` };
  }
  return {
    ok: true,
    state: {
      ...state,
      queues: state.queues.filter((queue) => queue.name !== name),
      functions: state.functions.map((fn) => ({ ...fn, triggers: fn.triggers.filter((trigger) => trigger.queue !== name) })),
    },
  };
}

export function sendMessage(state: FilePipelineState, queueName: string, body: string, now: string): SimResult {
  const queue = findQueue(state, queueName);
  if (!queue) {
    return { ok: false, error: `The queue ${queueName} doesn't exist.` };
  }
  if (!body.trim()) {
    return { ok: false, error: "Enter a message body." };
  }
  if (byteLength(body) > queue.maxMessageSize * 1024) {
    return { ok: false, error: `The message is larger than the queue's maximum message size of ${queue.maxMessageSize} KB.` };
  }
  const [id, next] = nextId(state);
  return {
    ok: true,
    state: updateQueueIn(next, queueName, (item) => ({ ...item, messages: [...item.messages, { id, body, sentAt: now, receiveCount: 0 }] })),
  };
}

/** The function timeout the queue must allow for: the processor's, or the 30-second default before it exists. */
export function processorTimeout(state: FilePipelineState): number {
  return findFunction(state, FUNCTION_NAME)?.timeout ?? DEFAULT_FUNCTION_TIMEOUT;
}

/** Explains the AWS recommendation when the visibility timeout is shorter than 6x the function timeout. */
function visibilityNotice(state: FilePipelineState, queue: Queue): string | null {
  if (queue.name !== QUEUE_NAME) {
    return null;
  }
  const timeout = processorTimeout(state);
  if (queue.visibilityTimeout < timeout * 6) {
    return `${queue.name} has a visibility timeout of ${queue.visibilityTimeout} seconds. AWS recommends at least 6 times the function timeout (6 x ${timeout} = ${timeout * 6} seconds), so a message isn't handed out again while Lambda is still working on it or retrying throttled batches.`;
  }
  return null;
}

function statementList(text: string): Array<Record<string, unknown>> {
  try {
    const parsed = JSON.parse(text) as { Statement?: unknown };
    const list = Array.isArray(parsed.Statement) ? parsed.Statement : parsed.Statement ? [parsed.Statement] : [];
    return list.filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === "object");
  } catch {
    return [];
  }
}

const asList = (value: unknown): unknown[] => (Array.isArray(value) ? value : value === undefined ? [] : [value]);

function wildcardMatch(pattern: string, value: string): boolean {
  const regex = new RegExp(`^${pattern.split("*").map((part) => part.replace(/[.+?^${}()|[\]\\]/g, "\\$&")).join(".*")}$`);
  return regex.test(value);
}

/** True when the queue's access policy lets EventBridge send messages for this rule. */
export function policyAllowsRule(queue: Queue, rule: string): boolean {
  const source = ruleArn(rule);
  return statementList(queue.policy).some((statement) => {
    if (statement.Effect !== "Allow") {
      return false;
    }
    const principal = statement.Principal;
    const services =
      principal === "*" ? ["*"] : principal && typeof principal === "object" ? asList((principal as { Service?: unknown }).Service) : [];
    if (!services.some((service) => service === "events.amazonaws.com" || service === "*")) {
      return false;
    }
    const actions = asList(statement.Action).map((action) => String(action).toLowerCase());
    if (!actions.some((action) => action === "sqs:sendmessage" || action === "sqs:*" || action === "*")) {
      return false;
    }
    const condition = statement.Condition as Record<string, Record<string, unknown>> | undefined;
    if (!condition) {
      return true;
    }
    const arns = [
      ...asList(condition.ArnEquals?.["aws:SourceArn"]).map((arn) => String(arn) === source),
      ...asList(condition.ArnLike?.["aws:SourceArn"]).map((arn) => wildcardMatch(String(arn), source)),
    ];
    return arns.length > 0 && arns.some(Boolean);
  });
}

/** Adds the statement the EventBridge console adds when it creates an SQS target. */
function withEventBridgeStatement(queue: Queue, rule: string): Queue {
  if (policyAllowsRule(queue, rule)) {
    return queue;
  }
  let parsed: { Version: string; Id?: string; Statement: unknown[] };
  try {
    const raw = JSON.parse(queue.policy) as { Version?: string; Id?: string; Statement?: unknown };
    parsed = { Version: raw.Version ?? "2012-10-17", Id: raw.Id, Statement: asList(raw.Statement) };
  } catch {
    parsed = JSON.parse(defaultQueuePolicy(queue.name));
  }
  parsed.Statement.push({
    Sid: `AWSEvents_${rule}_Id${hex(rule.length * 31 + queue.name.length, 6)}`,
    Effect: "Allow",
    Principal: { Service: "events.amazonaws.com" },
    Action: "sqs:SendMessage",
    Resource: queueArn(queue.name),
    Condition: { ArnEquals: { "aws:SourceArn": ruleArn(rule) } },
  });
  return { ...queue, policy: JSON.stringify(parsed, null, 2) };
}

/* ---------------------------------------------------------------------- */
/* EventBridge event patterns                                             */
/* ---------------------------------------------------------------------- */

export type PatternResult = { ok: true; pattern: Record<string, unknown> } | { ok: false; error: string };

function checkPatternNode(node: Record<string, unknown>, path: string): string | null {
  const keys = Object.keys(node);
  if (keys.length === 0) {
    return `Event pattern is not valid. Reason: Empty objects are not allowed${path ? ` at "${path}"` : ""}.`;
  }
  for (const key of keys) {
    const value = node[key];
    const here = path ? `${path}.${key}` : key;
    if (Array.isArray(value)) {
      if (value.length === 0) {
        return `Event pattern is not valid. Reason: Empty arrays are not allowed at "${here}".`;
      }
    } else if (value && typeof value === "object") {
      const error = checkPatternNode(value as Record<string, unknown>, here);
      if (error) {
        return error;
      }
    } else {
      return `Event pattern is not valid. Reason: "${here}" must be an object or an array. Put the value in square brackets, like ["${String(value)}"].`;
    }
  }
  return null;
}

export function parsePattern(text: string): PatternResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch (error) {
    return { ok: false, error: `Event pattern is not valid. Reason: ${(error as Error).message}` };
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return { ok: false, error: "Event pattern is not valid. Reason: Filter is not an object." };
  }
  const error = checkPatternNode(parsed as Record<string, unknown>, "");
  return error ? { ok: false, error } : { ok: true, pattern: parsed as Record<string, unknown> };
}

function matchLeaf(entries: unknown[], value: unknown): boolean {
  const values = Array.isArray(value) ? value : [value];
  return entries.some((entry) => {
    if (entry && typeof entry === "object") {
      const filter = entry as Record<string, unknown>;
      if ("exists" in filter) {
        return filter.exists === (value !== undefined);
      }
      if (value === undefined) {
        return false;
      }
      if (typeof filter.prefix === "string") {
        return values.some((item) => typeof item === "string" && item.startsWith(filter.prefix as string));
      }
      if (typeof filter.suffix === "string") {
        return values.some((item) => typeof item === "string" && item.endsWith(filter.suffix as string));
      }
      if ("anything-but" in filter) {
        const blocked = asList(filter["anything-but"]);
        return values.every((item) => !blocked.includes(item));
      }
      return false;
    }
    return value !== undefined && values.some((item) => item === entry);
  });
}

function matchNode(pattern: Record<string, unknown>, event: unknown): boolean {
  const record = event && typeof event === "object" ? (event as Record<string, unknown>) : {};
  return Object.entries(pattern).every(([key, rule]) => {
    const value = record[key];
    if (Array.isArray(rule)) {
      return matchLeaf(rule, value);
    }
    return matchNode(rule as Record<string, unknown>, value);
  });
}

export function patternMatches(patternText: string, event: unknown): boolean {
  const parsed = parsePattern(patternText);
  return parsed.ok && matchNode(parsed.pattern, event);
}

/** The event EventBridge receives from S3 for an upload, in the shape AWS sends. */
export function s3EventJson(event: Pick<S3Event, "id" | "detailType" | "bucket" | "key" | "size" | "time">): Record<string, unknown> {
  return {
    version: "0",
    id: event.id,
    "detail-type": event.detailType,
    source: "aws.s3",
    account: ACCOUNT_ID,
    time: event.time,
    region: REGION,
    resources: [bucketArn(event.bucket)],
    detail: {
      version: "0",
      bucket: { name: event.bucket },
      object: { key: event.key, size: event.size, etag: hex(event.key.length * 7 + event.size, 32), sequencer: hex(event.size, 18).toUpperCase() },
      "request-id": hex(event.key.length, 16).toUpperCase(),
      requester: ACCOUNT_ID,
      "source-ip-address": "203.0.113.15",
      reason: "PutObject",
    },
  };
}

/** A sample Object Created event for the wizard's "Sample event" panel. */
export function sampleEvent(bucket: string, key = GOOD_FILE): Record<string, unknown> {
  return s3EventJson({ id: "17793124-05d4-b198-2fde-7ededc63b103", detailType: "Object Created", bucket, key, size: 182, time: "2025-06-02T09:15:00Z" });
}

export interface PatternFormInput {
  /** Empty means any S3 event type. */
  eventTypes: string[];
  /** Empty means any bucket. */
  bucketName: string;
}

export const S3_EVENT_TYPES = ["Object Created", "Object Deleted", "Object Restore Completed", "Object Tags Added", "Object Storage Class Changed"];

/** The JSON the pattern form builds, like the console's preview. */
export function patternFromForm(input: PatternFormInput): string {
  const pattern: Record<string, unknown> = { source: ["aws.s3"] };
  if (input.eventTypes.length > 0) {
    pattern["detail-type"] = input.eventTypes;
  }
  if (input.bucketName.trim()) {
    pattern.detail = { bucket: { name: [input.bucketName.trim()] } };
  }
  return JSON.stringify(pattern, null, 2);
}

/** A short description of what a pattern matches, for the project page and Review step. */
export function patternSummary(patternText: string): string {
  const parsed = parsePattern(patternText);
  if (!parsed.ok) {
    return "Invalid pattern";
  }
  const pattern = parsed.pattern as {
    source?: unknown[];
    "detail-type"?: unknown[];
    detail?: { bucket?: { name?: unknown[] } };
  };
  const source = Array.isArray(pattern.source) ? pattern.source.join(", ") : "any source";
  const types = Array.isArray(pattern["detail-type"]) ? pattern["detail-type"].join(" or ") : "any event";
  const buckets = Array.isArray(pattern.detail?.bucket?.name) ? pattern.detail.bucket.name.join(", ") : "any bucket";
  return `${source} ${types} from ${buckets}`;
}

/** Checks the rule really routes uploads, and only uploads, to the queue. */
export function ruleProblem(state: FilePipelineState, rule: Rule): string | null {
  const uploads = uploadsBucket(state);
  if (!uploads) {
    return "Create the uploads bucket first so the rule has a bucket to filter on.";
  }
  const created = sampleEvent(uploads.name);
  if (!patternMatches(rule.patternText, created)) {
    return `The pattern on ${rule.name} doesn't match an Object Created event from ${uploads.name}. Use source aws.s3, detail-type "Object Created" and your uploads bucket name.`;
  }
  const deleted = { ...created, "detail-type": "Object Deleted" };
  if (patternMatches(rule.patternText, deleted)) {
    return `The pattern on ${rule.name} also matches Object Deleted events. Choose only the "Object Created" event type, so deleting a file doesn't start a job.`;
  }
  const other = sampleEvent(processedBucket(state)?.name ?? "another-bucket", GOOD_OUTPUT);
  if (patternMatches(rule.patternText, other)) {
    return `The pattern on ${rule.name} matches uploads to any bucket. Add a filter on detail.bucket.name for ${uploads.name}, so files the function writes don't start new jobs.`;
  }
  if (!rule.enabled) {
    return `${rule.name} is disabled. Enable it so it routes events.`;
  }
  if (rule.targetQueue !== QUEUE_NAME) {
    return `${rule.name} sends events to ${rule.targetQueue || "no target"}. Choose the ${QUEUE_NAME} queue as the target.`;
  }
  const queue = findQueue(state, QUEUE_NAME);
  if (!queue) {
    return `The target queue ${QUEUE_NAME} doesn't exist.`;
  }
  if (!policyAllowsRule(queue, rule.name)) {
    return `The access policy on ${QUEUE_NAME} doesn't let EventBridge (events.amazonaws.com) call sqs:SendMessage for ${rule.name}. Edit the queue's access policy, or edit the rule and keep "Update the queue's access policy" selected.`;
  }
  return null;
}

/* ---------------------------------------------------------------------- */
/* EventBridge rules                                                      */
/* ---------------------------------------------------------------------- */

export interface RuleInput {
  name: string;
  description: string;
  enabled: boolean;
  patternText: string;
  targetQueue: string;
  updateQueuePolicy: boolean;
}

export function validateRuleName(state: FilePipelineState, raw: string, editing?: string): string | null {
  const name = raw.trim();
  if (!name) {
    return "Enter a rule name.";
  }
  if (name.length > 64 || !/^[.\-_A-Za-z0-9]+$/.test(name)) {
    return "A rule name can have up to 64 characters: letters, numbers, dots (.), hyphens (-) and underscores (_).";
  }
  if (name !== editing && findRule(state, name)) {
    return `Rule ${name} already exists on EventBus default.`;
  }
  return null;
}

export function saveRule(state: FilePipelineState, input: RuleInput, now: string, editing?: string): SimResult {
  const name = editing ?? input.name.trim();
  const nameError = validateRuleName(state, name, editing);
  if (nameError) {
    return { ok: false, error: nameError };
  }
  const parsed = parsePattern(input.patternText);
  if (!parsed.ok) {
    return { ok: false, error: parsed.error };
  }
  const queue = findQueue(state, input.targetQueue);
  if (!queue) {
    return { ok: false, error: "Choose an SQS queue as the target." };
  }
  if (queue.type === "fifo") {
    return { ok: false, error: "FIFO queue targets need a message group ID. Use a Standard queue for this lab." };
  }
  const existing = editing ? findRule(state, editing) : undefined;
  const rule: Rule = {
    name,
    description: input.description.trim(),
    enabled: input.enabled,
    patternText: JSON.stringify(parsed.pattern, null, 2),
    targetQueue: queue.name,
    createdAt: existing?.createdAt ?? now,
    matched: existing?.matched ?? 0,
    invocations: existing?.invocations ?? 0,
    failedInvocations: existing?.failedInvocations ?? 0,
    lastFailure: existing?.lastFailure ?? null,
  };
  let next: FilePipelineState = {
    ...state,
    rules: existing ? state.rules.map((item) => (item.name === name ? rule : item)) : [...state.rules, rule],
  };
  if (input.updateQueuePolicy) {
    next = updateQueueIn(next, queue.name, (item) => withEventBridgeStatement(item, name));
  }
  return { ok: true, state: next };
}

export function deleteRule(state: FilePipelineState, name: string): SimResult {
  if (!findRule(state, name)) {
    return { ok: false, error: `Rule ${name} does not exist on EventBus default.` };
  }
  return { ok: true, state: { ...state, rules: state.rules.filter((rule) => rule.name !== name) } };
}

/* ---------------------------------------------------------------------- */
/* AWS Lambda                                                             */
/* ---------------------------------------------------------------------- */

export const RUNTIMES = [
  { value: "python3.13", label: "Python 3.13" },
  { value: "nodejs22.x", label: "Node.js 22.x" },
  { value: "python3.12", label: "Python 3.12" },
  { value: "nodejs20.x", label: "Node.js 20.x" },
  { value: "java21", label: "Java 21" },
  { value: "dotnet8", label: ".NET 8 (C#/F#/PowerShell)" },
  { value: "ruby3.3", label: "Ruby 3.3" },
];
export const LAB_RUNTIMES = ["python3.13", "nodejs22.x"];
export const runtimeLabel = (value: string) => RUNTIMES.find((item) => item.value === value)?.label ?? value;

export interface FunctionInput {
  name: string;
  runtime: string;
  architecture: "x86_64" | "arm64";
  roleMode: "new" | "existing";
  existingRole: string;
}

export function createFunction(state: FilePipelineState, input: FunctionInput, now: string): SimResult {
  const name = input.name.trim();
  if (!name) {
    return { ok: false, error: "Enter a function name." };
  }
  if (name.length > 64 || !/^[A-Za-z0-9_-]+$/.test(name)) {
    return { ok: false, error: "Function names can have up to 64 characters: letters, numbers, hyphens (-) and underscores (_)." };
  }
  if (findFunction(state, name)) {
    return { ok: false, error: `Function already exist: ${name}` };
  }
  if (!RUNTIMES.some((runtime) => runtime.value === input.runtime)) {
    return { ok: false, error: "Choose a runtime." };
  }
  let next = state;
  let role = input.existingRole;
  if (input.roleMode === "new") {
    role = `${name}-role-${hex(name.length * 13 + state.counter, 8)}`;
    next = {
      ...next,
      roles: [
        ...next.roles,
        {
          name: role,
          description: "Created with basic Lambda permissions: upload logs to CloudWatch Logs only",
          policies: [`AWSLambdaBasicExecutionRole-${hex(name.length, 8)}`],
          permissions: { logs: true, sqs: false, s3Read: false, s3Write: false },
        },
      ],
    };
  } else if (!findRole(next, role)) {
    return { ok: false, error: "Choose an existing role." };
  }
  const fn: LambdaFunction = {
    name,
    runtime: input.runtime,
    architecture: input.architecture,
    role,
    timeout: DEFAULT_FUNCTION_TIMEOUT,
    memory: 128,
    createdAt: now,
    triggers: [],
    logs: [],
    invocations: 0,
    errors: 0,
  };
  return { ok: true, state: { ...next, functions: [...next.functions, fn] } };
}

export function deleteFunction(state: FilePipelineState, name: string): SimResult {
  if (!findFunction(state, name)) {
    return { ok: false, error: `Function not found: ${functionArn(name)}` };
  }
  return { ok: true, state: { ...state, functions: state.functions.filter((fn) => fn.name !== name) } };
}

function updateFunction(state: FilePipelineState, name: string, change: (fn: LambdaFunction) => LambdaFunction): FilePipelineState {
  return { ...state, functions: state.functions.map((fn) => (fn.name === name ? change(fn) : fn)) };
}

export function setFunctionRole(state: FilePipelineState, name: string, role: string): SimResult {
  if (!findFunction(state, name)) {
    return { ok: false, error: `Function not found: ${functionArn(name)}` };
  }
  if (!findRole(state, role)) {
    return { ok: false, error: "Choose an existing role." };
  }
  return { ok: true, state: updateFunction(state, name, (fn) => ({ ...fn, role })) };
}

export interface TriggerInput {
  queue: string;
  batchSize: number;
  reportBatchItemFailures: boolean;
  enabled: boolean;
}

export function addSqsTrigger(state: FilePipelineState, functionName: string, input: TriggerInput, now: string): SimResult {
  const fn = findFunction(state, functionName);
  if (!fn) {
    return { ok: false, error: `Function not found: ${functionArn(functionName)}` };
  }
  const queue = findQueue(state, input.queue);
  if (!queue) {
    return { ok: false, error: "Choose an SQS queue." };
  }
  if (!isInt(input.batchSize) || input.batchSize < 1 || input.batchSize > 10) {
    return {
      ok: false,
      error: "Enter a batch size from 1 to 10. Batches larger than 10 need a batch window, which this lab doesn't use.",
    };
  }
  if (fn.triggers.some((trigger) => trigger.queue === queue.name)) {
    return {
      ok: false,
      error: `An event source mapping with SQS arn (" ${queueArn(queue.name)} ") and function (" ${fn.name} ") already exists.`,
    };
  }
  const role = findRole(state, fn.role);
  if (!role?.permissions.sqs) {
    return {
      ok: false,
      error: `The provided execution role does not have permissions to call ReceiveMessage on SQS. The role ${fn.role} only has basic Lambda permissions. Choose a role that allows sqs:ReceiveMessage, sqs:DeleteMessage and sqs:GetQueueAttributes.`,
    };
  }
  if (queue.visibilityTimeout < fn.timeout) {
    return {
      ok: false,
      error: `Invalid parameter: Queue visibility timeout: ${queue.visibilityTimeout} seconds is less than Function timeout: ${fn.timeout} seconds. Edit ${queue.name} and raise its visibility timeout to at least ${fn.timeout * 6} seconds (6 x the function timeout).`,
    };
  }
  const [uuid, next] = nextId(state);
  const trigger: Trigger = { uuid, queue: queue.name, batchSize: input.batchSize, reportBatchItemFailures: input.reportBatchItemFailures, enabled: input.enabled, createdAt: now };
  const result = updateFunction(next, functionName, (item) => ({ ...item, triggers: [...item.triggers, trigger] }));
  const notice =
    queue.visibilityTimeout < fn.timeout * 6
      ? `The trigger was added, but ${queue.name} has a visibility timeout of ${queue.visibilityTimeout} seconds. AWS recommends at least 6 x the function timeout (${fn.timeout * 6} seconds). Edit the queue to raise it.`
      : undefined;
  return { ok: true, state: result, notice };
}

export function deleteTrigger(state: FilePipelineState, functionName: string, uuid: string): SimResult {
  if (!findFunction(state, functionName)) {
    return { ok: false, error: `Function not found: ${functionArn(functionName)}` };
  }
  return { ok: true, state: updateFunction(state, functionName, (fn) => ({ ...fn, triggers: fn.triggers.filter((trigger) => trigger.uuid !== uuid) })) };
}

/** The processor's source, as the Code tab shows it. The simulation runs the same logic. */
export function functionCode(runtime: string): string {
  if (runtime.startsWith("nodejs")) {
    return [
      'import { S3Client, GetObjectCommand, PutObjectCommand } from "@aws-sdk/client-s3";',
      "",
      "const s3 = new S3Client({});",
      "const OUTPUT_BUCKET = process.env.OUTPUT_BUCKET;",
      "// Matches the trigger's Report batch item failures setting.",
      'const REPORT_FAILURES = process.env.REPORT_BATCH_ITEM_FAILURES === "true";',
      "",
      "export const handler = async (event) => {",
      "  const batchItemFailures = [];",
      "  for (const record of event.Records) {",
      "    try {",
      "      const s3Event = JSON.parse(record.body);",
      "      const { bucket, object } = s3Event.detail;",
      "      const file = await s3.send(new GetObjectCommand({ Bucket: bucket.name, Key: object.key }));",
      "      const summary = summarize(object.key, await file.Body.transformToString());",
      "      await s3.send(new PutObjectCommand({",
      "        Bucket: OUTPUT_BUCKET,",
      "        Key: `processed/invoice-${summary.invoice_id}.json`,",
      "        Body: JSON.stringify(summary),",
      "      }));",
      "    } catch (error) {",
      "      console.error(`${error.name}: ${error.message}`);",
      "      batchItemFailures.push({ itemIdentifier: record.messageId });",
      "    }",
      "  }",
      "  if (batchItemFailures.length && !REPORT_FAILURES) {",
      "    throw new Error(`${batchItemFailures.length} record(s) failed`);",
      "  }",
      "  return { batchItemFailures };",
      "};",
    ].join("\n");
  }
  return [
    "import json, os",
    "import boto3",
    "",
    's3 = boto3.client("s3")',
    'OUTPUT_BUCKET = os.environ["OUTPUT_BUCKET"]',
    "# Matches the trigger's Report batch item failures setting.",
    'REPORT_FAILURES = os.environ.get("REPORT_BATCH_ITEM_FAILURES") == "true"',
    "",
    "def lambda_handler(event, context):",
    "    failures = []",
    '    for record in event["Records"]:',
    "        try:",
    '            detail = json.loads(record["body"])["detail"]',
    '            bucket, key = detail["bucket"]["name"], detail["object"]["key"]',
    '            body = s3.get_object(Bucket=bucket, Key=key)["Body"].read().decode()',
    "            summary = summarize(key, body)  # raises ValueError on bad rows",
    "            s3.put_object(",
    "                Bucket=OUTPUT_BUCKET,",
    "                Key=f\"processed/invoice-{summary['invoice_id']}.json\",",
    "                Body=json.dumps(summary),",
    "            )",
    "        except Exception as error:",
    '            print(f"[ERROR] {type(error).__name__}: {error}")',
    '            failures.append({"itemIdentifier": record["messageId"]})',
    "    if failures and not REPORT_FAILURES:",
    '        raise RuntimeError(f"{len(failures)} record(s) failed")',
    '    return {"batchItemFailures": failures}',
  ].join("\n");
}

/* ---------------------------------------------------------------------- */
/* Invoice summaries (what the function code does)                        */
/* ---------------------------------------------------------------------- */

export interface InvoiceSummary {
  invoice_id: string;
  lines: number;
  total: number;
  currency: string;
  source: string;
}

function toNumber(raw: unknown, label: string, file: string, line: number): number {
  const value = typeof raw === "number" ? raw : Number(String(raw ?? "").trim());
  if (raw === undefined || raw === "" || !Number.isFinite(value)) {
    throw new Error(`ValueError: ${file} line ${line}: ${label} "${String(raw ?? "")}" is not a number`);
  }
  return value;
}

/** Summarizes an invoice file, or throws with the error the function would log. */
export function summarizeInvoice(key: string, body: string, source: string): InvoiceSummary {
  if (key.endsWith(".json")) {
    let data: { invoice_id?: unknown; currency?: unknown; lines?: unknown };
    try {
      data = JSON.parse(body);
    } catch (error) {
      throw new Error(`JSONDecodeError: ${key}: ${(error as Error).message}`);
    }
    if (!Array.isArray(data.lines) || data.lines.length === 0) {
      throw new Error(`ValueError: ${key}: "lines" must be a non-empty list`);
    }
    const total = data.lines.reduce((sum: number, line: Record<string, unknown>, index: number) => {
      return sum + toNumber(line.quantity, "quantity", key, index + 1) * toNumber(line.unit_price, "unit_price", key, index + 1);
    }, 0);
    return { invoice_id: String(data.invoice_id ?? key.replace(/\D/g, "")), lines: data.lines.length, total: Math.round(total * 100) / 100, currency: String(data.currency ?? "USD"), source };
  }
  if (!key.endsWith(".csv")) {
    throw new Error(`ValueError: ${key}: only .csv and .json invoices are supported`);
  }
  const [header, ...rows] = body.split(/\r?\n/).filter((row) => row.trim());
  const columns = (header ?? "").split(",").map((column) => column.trim());
  const index = (name: string) => columns.indexOf(name);
  if (index("quantity") < 0 || index("unit_price") < 0 || index("invoice_id") < 0) {
    throw new Error(`KeyError: ${key}: the header needs invoice_id, quantity and unit_price`);
  }
  if (rows.length === 0) {
    throw new Error(`ValueError: ${key}: the invoice has no lines`);
  }
  let total = 0;
  rows.forEach((row, rowIndex) => {
    const cells = row.split(",");
    total += toNumber(cells[index("quantity")], "quantity", key, rowIndex + 1) * toNumber(cells[index("unit_price")], "unit_price", key, rowIndex + 1);
  });
  const first = rows[0].split(",");
  return {
    invoice_id: first[index("invoice_id")].trim(),
    lines: rows.length,
    total: Math.round(total * 100) / 100,
    currency: (first[index("currency")] ?? "USD").trim() || "USD",
    source,
  };
}

/* ---------------------------------------------------------------------- */
/* Running the pipeline                                                   */
/* ---------------------------------------------------------------------- */

export interface PipelineRun {
  state: FilePipelineState;
  summary: string;
  tone: "success" | "warning" | "info";
}

const MAX_ROUNDS = 8;

function addSeconds(iso: string, seconds: number): string {
  const base = Date.parse(iso);
  return new Date((Number.isFinite(base) ? base : 0) + seconds * 1000).toISOString();
}

interface RecordOutcome {
  ok: boolean;
  lines: string[];
}

/** Runs the processor on one SQS record, writing output on success. */
function invokeRecord(
  state: FilePipelineState,
  fn: LambdaFunction,
  message: QueueMessage,
  time: string,
): { state: FilePipelineState; outcome: RecordOutcome } {
  const role = findRole(state, fn.role);
  const roleName = fn.role;
  let detail: { bucket?: { name?: string }; object?: { key?: string } };
  try {
    detail = (JSON.parse(message.body) as { detail?: typeof detail }).detail ?? {};
  } catch {
    return { state, outcome: { ok: false, lines: [`[ERROR] JSONDecodeError: the message body isn't JSON: ${message.body.slice(0, 40)}`] } };
  }
  const bucketName = detail.bucket?.name;
  const key = detail.object?.key;
  if (!bucketName || !key) {
    return { state, outcome: { ok: false, lines: ["[ERROR] KeyError: 'detail': the message isn't an S3 event from EventBridge"] } };
  }
  const lines = [`[INFO] Processing s3://${bucketName}/${key} (message ${message.id.slice(0, 8)}, receive count ${message.receiveCount})`];
  if (key.startsWith("processed/")) {
    lines.push(`[WARN] Skipped s3://${bucketName}/${key}: it's an output file, not an upload. Check the rule's bucket filter.`);
    return { state, outcome: { ok: true, lines } };
  }
  const denied = (action: string, resource: string) =>
    `[ERROR] ClientError: An error occurred (AccessDenied) when calling the ${action} operation: User: arn:aws:sts::${ACCOUNT_ID}:assumed-role/${roleName}/${fn.name} is not authorized to perform: s3:${action} on resource: "${resource}" because no identity-based policy allows the s3:${action} action`;
  if (!role?.permissions.s3Read || !isUploadsName(bucketName)) {
    lines.push(denied("GetObject", `${bucketArn(bucketName)}/${key}`));
    return { state, outcome: { ok: false, lines } };
  }
  const object = findBucket(state, bucketName)?.objects.find((item) => item.key === key);
  if (!object) {
    lines.push("[ERROR] NoSuchKey: An error occurred (NoSuchKey) when calling the GetObject operation: The specified key does not exist.");
    return { state, outcome: { ok: false, lines } };
  }
  let summary: InvoiceSummary;
  try {
    summary = summarizeInvoice(key, object.body, `s3://${bucketName}/${key}`);
  } catch (error) {
    lines.push(`[ERROR] ${(error as Error).message}`);
    return { state, outcome: { ok: false, lines } };
  }
  const output = processedBucket(state);
  if (!output) {
    lines.push("[ERROR] KeyError: 'OUTPUT_BUCKET': create the processed bucket (a name with \"processed\" in it) so the function has somewhere to write.");
    return { state, outcome: { ok: false, lines } };
  }
  const outputKey = `processed/invoice-${summary.invoice_id}.json`;
  if (!role.permissions.s3Write) {
    lines.push(denied("PutObject", `${bucketArn(output.name)}/${outputKey}`));
    return { state, outcome: { ok: false, lines } };
  }
  const next = putObject(state, output.name, { key: outputKey, body: JSON.stringify(summary, null, 2), contentType: "application/json", lastModified: time }, time);
  lines.push(`[INFO] Wrote s3://${output.name}/${outputKey}: ${summary.lines} line(s), total ${summary.total.toFixed(2)} ${summary.currency}`);
  return { state: next, outcome: { ok: true, lines } };
}

/**
 * Moves everything through the pipeline: pending S3 events go to the
 * EventBridge default bus, matching rules send them to their queues, and
 * Lambda polls each queue with a trigger, retrying failed messages once per
 * visibility timeout until SQS moves them to the dead-letter queue.
 */
export function processPendingEvents(state: FilePipelineState, now: string): PipelineRun {
  let s: FilePipelineState = { ...state, runs: state.runs + 1 };
  const notes: string[] = [];
  const warnings: string[] = [];
  let eventsIn = 0;
  let matchedTotal = 0;
  let sentTotal = 0;
  let invocationsTotal = 0;
  let failedInvocations = 0;
  let written = 0;
  const movedToDlq: string[] = [];
  let tick = 0;

  for (let round = 0; round < MAX_ROUNDS; round += 1) {
    const events = s.pendingEvents;
    s = { ...s, pendingEvents: [] };
    // 1. EventBridge: match each event against the enabled rules on the default bus.
    for (const event of events) {
      eventsIn += 1;
      const json = s3EventJson(event);
      for (const rule of s.rules) {
        if (!rule.enabled || !patternMatches(rule.patternText, json)) {
          continue;
        }
        matchedTotal += 1;
        const queue = findQueue(s, rule.targetQueue);
        let failure: string | null = null;
        if (!queue) {
          failure = `the target queue ${rule.targetQueue} doesn't exist`;
        } else if (!policyAllowsRule(queue, rule.name)) {
          failure = `the access policy on ${queue.name} doesn't allow events.amazonaws.com to call sqs:SendMessage`;
        }
        if (failure) {
          warnings.push(`EventBridge couldn't deliver ${event.key} to ${rule.targetQueue}: ${failure}.`);
          s = { ...s, rules: s.rules.map((item) => (item.name === rule.name ? { ...item, matched: item.matched + 1, failedInvocations: item.failedInvocations + 1, lastFailure: failure } : item)) };
          continue;
        }
        const [id, withId] = nextId(s);
        s = {
          ...withId,
          rules: withId.rules.map((item) => (item.name === rule.name ? { ...item, matched: item.matched + 1, invocations: item.invocations + 1 } : item)),
        };
        s = updateQueueIn(s, rule.targetQueue, (item) => ({
          ...item,
          messages: [...item.messages, { id, body: JSON.stringify(json), sentAt: addSeconds(now, tick), receiveCount: 0 }],
        }));
        sentTotal += 1;
      }
    }

    // 2. Lambda: poll every queue that has an enabled trigger.
    let worked = false;
    for (const fn of s.functions) {
      for (const trigger of fn.triggers) {
        if (!trigger.enabled) {
          continue;
        }
        const role = findRole(s, fn.role);
        if (!role?.permissions.sqs) {
          warnings.push(`${fn.name} can't poll ${trigger.queue}: its role ${fn.role} doesn't allow sqs:ReceiveMessage.`);
          continue;
        }
        for (let attempt = 0; attempt < MAX_ROUNDS; attempt += 1) {
          const queue = findQueue(s, trigger.queue);
          if (!queue || queue.messages.length === 0) {
            break;
          }
          // SQS moves a message to the dead-letter queue once its receive count reaches maxReceiveCount.
          const dlq = queue.dlq ? findQueue(s, queue.dlq.queue) : undefined;
          if (queue.dlq && dlq) {
            const limit = queue.dlq.maxReceiveCount;
            const moving = queue.messages.filter((message) => message.receiveCount >= limit);
            if (moving.length > 0) {
              s = updateQueueIn(s, queue.name, (item) => ({ ...item, messages: item.messages.filter((message) => message.receiveCount < limit) }));
              s = updateQueueIn(s, dlq.name, (item) => ({
                ...item,
                messages: [...item.messages, ...moving.map((message) => ({ ...message, movedFrom: queue.name, sentAt: addSeconds(now, tick) }))],
              }));
              for (const message of moving) {
                movedToDlq.push(messageKey(message) ?? message.id);
                notes.push(`SQS moved ${messageKey(message) ?? "a message"} to ${dlq.name} after ${message.receiveCount} receives.`);
              }
            }
          }
          const visible = findQueue(s, queue.name)?.messages ?? [];
          if (visible.length === 0) {
            break;
          }
          worked = true;
          const time = addSeconds(now, tick);
          const stream = `${time.slice(0, 10).replace(/-/g, "/")}/[$LATEST]${hex(s.runs * 17 + fn.name.length, 32)}`;
          const remaining: QueueMessage[] = [];
          for (let start = 0; start < visible.length; start += trigger.batchSize) {
            const batch = visible.slice(start, start + trigger.batchSize).map((message) => ({ ...message, receiveCount: message.receiveCount + 1 }));
            const [requestId, withId] = nextId(s);
            s = withId;
            const log: string[] = [`START RequestId: ${requestId} Version: $LATEST`];
            const failed: QueueMessage[] = [];
            for (const message of batch) {
              const result = invokeRecord(s, fn, message, time);
              s = result.state;
              log.push(...result.outcome.lines);
              if (result.outcome.ok) {
                if (result.outcome.lines.some((line) => line.startsWith("[INFO] Wrote"))) {
                  written += 1;
                }
              } else {
                failed.push(message);
              }
            }
            const batchFailed = failed.length > 0 && !trigger.reportBatchItemFailures;
            if (batchFailed) {
              log.push(`[ERROR] RuntimeError: ${failed.length} record(s) failed. Report batch item failures is off, so all ${batch.length} message(s) in this batch return to the queue.`);
              remaining.push(...batch);
              if (batch.length > failed.length) {
                warnings.push(
                  `Report batch item failures is off on the ${trigger.queue} trigger, so messages that succeeded were retried with the ones that failed.`,
                );
              }
            } else {
              if (failed.length > 0) {
                log.push(`[INFO] Returned batchItemFailures for ${failed.length} message(s). Only those return to the queue.`);
              }
              remaining.push(...failed);
            }
            const duration = 90 + ((s.counter * 37) % 140);
            log.push(`END RequestId: ${requestId}`);
            log.push(`REPORT RequestId: ${requestId}\tDuration: ${duration}.00 ms\tBilled Duration: ${duration} ms\tMemory Size: ${fn.memory} MB\tMax Memory Used: ${68 + (s.counter % 9)} MB`);
            invocationsTotal += 1;
            if (failed.length > 0) {
              failedInvocations += 1;
            }
            s = updateFunction(s, fn.name, (item) => ({
              ...item,
              invocations: item.invocations + 1,
              errors: item.errors + (batchFailed ? 1 : 0),
              logs: [...item.logs, ...log.map((message) => ({ time, stream, message }))],
            }));
          }
          // Successful messages are deleted; the rest become visible again after the visibility timeout.
          s = updateQueueIn(s, queue.name, (item) => ({ ...item, messages: remaining }));
          tick += Math.max(queue.visibilityTimeout, 1);
          if (!queue.dlq && remaining.length > 0 && attempt >= 4) {
            warnings.push(`${queue.name} has no dead-letter queue, so failing messages keep coming back until the retention period ends.`);
            break;
          }
        }
      }
    }
    if (s.pendingEvents.length === 0 && !worked) {
      break;
    }
  }

  if (eventsIn === 0 && invocationsTotal === 0) {
    const waiting = s.queues.reduce((sum, queue) => sum + queue.messages.length, 0);
    return {
      state: s,
      tone: "info",
      summary:
        waiting > 0
          ? `No new events. ${waiting} message(s) are waiting in queues that have no Lambda trigger.`
          : "No pending events. Upload a file to a bucket that sends events to EventBridge, then try again.",
    };
  }
  const parts = [
    `${eventsIn} event(s) reached the default event bus and matched rules ${matchedTotal} time(s).`,
    `${sentTotal} message(s) were sent to SQS.`,
    `Lambda ran ${invocationsTotal} invocation(s), ${failedInvocations} with failed records, and wrote ${written} file(s).`,
    ...(eventsIn > 0 && matchedTotal === 0 ? ["No rule matched these events, so nothing was sent to the queue. Check the rule's event pattern."] : []),
    ...notes,
    ...[...new Set(warnings)],
  ];
  return { state: s, summary: parts.join(" "), tone: warnings.length > 0 || (eventsIn > 0 && matchedTotal === 0) ? "warning" : "success" };
}

/** The S3 key an SQS message is about, when its body is an S3 event. */
export function messageKey(message: QueueMessage): string | null {
  try {
    const key = (JSON.parse(message.body) as { detail?: { object?: { key?: unknown } } }).detail?.object?.key;
    return typeof key === "string" ? key : null;
  } catch {
    return null;
  }
}

/* ---------------------------------------------------------------------- */
/* Tasks and project                                                      */
/* ---------------------------------------------------------------------- */

function bucketsProblem(state: FilePipelineState): string | null {
  const uploads = uploadsBucket(state);
  const processed = processedBucket(state);
  if (state.buckets.length === 0) {
    return null;
  }
  if (!uploads) {
    return 'Create the uploads bucket: a globally unique name that contains "uploads", like invoices-ana-uploads.';
  }
  if (!processed) {
    return 'Create the output bucket: a globally unique name that contains "processed", like invoices-ana-processed.';
  }
  if (!uploads.eventBridge) {
    return `Open ${uploads.name}, go to Properties, and turn on "Send notifications to Amazon EventBridge for all events in this bucket".`;
  }
  if (processed.eventBridge) {
    return `Turn EventBridge notifications off on ${processed.name}. Only uploads should start jobs; the function's own output files shouldn't.`;
  }
  return null;
}

function queueProblem(state: FilePipelineState): string | null {
  const queue = findQueue(state, QUEUE_NAME);
  const dlq = findQueue(state, DLQ_NAME);
  if (state.queues.length === 0) {
    return null;
  }
  if (!dlq) {
    return `Create the dead-letter queue ${DLQ_NAME} (Standard) first, so ${QUEUE_NAME} can point to it.`;
  }
  if (dlq.type !== "standard") {
    return `${DLQ_NAME} must be a Standard queue.`;
  }
  if (!queue) {
    return `Now create ${QUEUE_NAME} (Standard), with ${DLQ_NAME} as its dead-letter queue.`;
  }
  if (queue.type !== "standard") {
    return `${QUEUE_NAME} must be a Standard queue.`;
  }
  if (!queue.dlq || queue.dlq.queue !== DLQ_NAME) {
    return `Edit ${QUEUE_NAME}: enable the dead-letter queue and choose ${DLQ_NAME}.`;
  }
  if (queue.dlq.maxReceiveCount !== 3) {
    return `Maximum receives is ${queue.dlq.maxReceiveCount}. Set it to 3, so a failing file is tried three times before it moves to ${DLQ_NAME}.`;
  }
  const timeout = processorTimeout(state);
  if (queue.visibilityTimeout < timeout * 6) {
    return `The visibility timeout is ${queue.visibilityTimeout} seconds. Edit ${QUEUE_NAME} and set it to at least ${timeout * 6} seconds: AWS recommends 6 times the function timeout (${timeout} seconds).`;
  }
  return null;
}

function labRule(state: FilePipelineState): Rule | undefined {
  return state.rules.find((rule) => ruleProblem(state, rule) === null) ?? state.rules[state.rules.length - 1];
}

function processorProblem(state: FilePipelineState): string | null {
  const fn = findFunction(state, FUNCTION_NAME);
  if (state.functions.length === 0) {
    return null;
  }
  if (!fn) {
    return `Name the function ${FUNCTION_NAME}.`;
  }
  if (!LAB_RUNTIMES.includes(fn.runtime)) {
    return `${fn.name} uses ${runtimeLabel(fn.runtime)}. The lab's processor code is written for Python 3.13 or Node.js 22.x: delete the function and create it again with one of those.`;
  }
  const role = findRole(state, fn.role);
  if (!role?.permissions.s3Read || !role.permissions.s3Write || !role.permissions.sqs) {
    return `The role ${fn.role} can't ${role?.permissions.sqs ? "read the uploads bucket or write the processed bucket" : "receive SQS messages or use the buckets"}. On the Configuration tab, edit Permissions and choose ${PROCESSOR_ROLE}.`;
  }
  const trigger = fn.triggers.find((item) => item.queue === QUEUE_NAME);
  if (!trigger) {
    return `Choose Add trigger on ${fn.name}, then SQS and the ${QUEUE_NAME} queue.`;
  }
  if (!trigger.enabled) {
    return `The ${QUEUE_NAME} trigger is disabled. Delete it and add it again with Activate trigger selected.`;
  }
  return null;
}

function pipelineHint(state: FilePipelineState): string | null {
  const uploads = uploadsBucket(state);
  if (!uploads || uploads.objects.length === 0) {
    return null;
  }
  if (!uploads.objects.some((object) => object.key === GOOD_FILE) || !uploads.objects.some((object) => object.key === BAD_FILE)) {
    return `Upload both ${dyn(GOOD_FILE)} and ${dyn(BAD_FILE)} to ${dyn(uploads.name)}.`;
  }
  if (state.pendingEvents.length > 0) {
    return "Events are waiting on the bus. Choose Process pending events (simulated) to move them through the pipeline.";
  }
  if (state.runs === 0) {
    return "Choose Process pending events (simulated) to move the uploads through the pipeline.";
  }
  if (!uploads.eventBridge) {
    return `${dyn(uploads.name)} doesn't send events to EventBridge, so uploads don't start jobs. Turn notifications on in its Properties tab, then upload again.`;
  }
  const rule = labRule(state);
  const problem = rule ? ruleProblem(state, rule) : "Create the EventBridge rule first.";
  if (problem) {
    return problem;
  }
  const processorIssue = processorProblem(state);
  if (processorIssue) {
    return processorIssue;
  }
  const fn = findFunction(state, FUNCTION_NAME);
  if (fn?.logs.some((log) => log.message.includes("AccessDenied"))) {
    return `The function's logs show AccessDenied. Check its role, then upload the files again and process the events.`;
  }
  return "Check the function's Monitor tab and both queues, then upload the files again and process the events.";
}

function dlqHasBadFile(state: FilePipelineState): boolean {
  const queue = findQueue(state, QUEUE_NAME);
  const dlq = queue?.dlq ? findQueue(state, queue.dlq.queue) : undefined;
  return Boolean(dlq?.messages.some((message) => messageKey(message) === BAD_FILE));
}

export function filePipelineAwsTasks(state: FilePipelineState): LabTask[] {
  const bucketsIssue = bucketsProblem(state);
  const bucketsDone = state.buckets.length > 0 && bucketsIssue === null;
  const queueIssue = queueProblem(state);
  const queueDone = state.queues.length > 0 && queueIssue === null;
  const rule = labRule(state);
  const ruleIssue = rule ? ruleProblem(state, rule) : null;
  const ruleDone = Boolean(rule) && ruleIssue === null;
  const processorIssue = processorProblem(state);
  const processorDone = state.functions.length > 0 && processorIssue === null;
  const output = processedBucket(state);
  const goodDone = Boolean(output?.objects.some((object) => object.key === GOOD_OUTPUT));
  const pipelineDone = goodDone && dlqHasBadFile(state);
  return [
    {
      id: "create-buckets",
      title: "Create the upload and output buckets",
      detail:
        'In Amazon S3, create two buckets with globally unique names: one containing "uploads" and one containing "processed". On the uploads bucket only, open Properties and turn on "Send notifications to Amazon EventBridge for all events in this bucket".',
      done: bucketsDone,
      hint: bucketsDone ? null : bucketsIssue,
    },
    {
      id: "create-queue",
      title: "Create the queue and its dead-letter queue",
      detail: `In Amazon SQS, create the Standard queue ${DLQ_NAME} first. Then create the Standard queue ${QUEUE_NAME} with a visibility timeout of at least 180 seconds (6 x the 30-second function timeout) and a dead-letter queue: ${DLQ_NAME}, maximum receives 3.`,
      done: queueDone,
      hint: queueDone ? null : queueIssue,
    },
    {
      id: "create-rule",
      title: "Route upload events to the queue",
      detail: `In EventBridge, create a rule on the default event bus with an event pattern: source aws.s3, detail-type "Object Created", and detail.bucket.name set to your uploads bucket. Choose the SQS queue ${QUEUE_NAME} as the target and let EventBridge update the queue's access policy.`,
      done: ruleDone,
      hint: ruleDone ? null : ruleIssue,
    },
    {
      id: "create-processor",
      title: "Connect the processor function",
      detail: `In Lambda, create ${FUNCTION_NAME} (Python 3.13 or Node.js 22.x) with the existing role ${PROCESSOR_ROLE}. Then choose Add trigger, pick SQS and ${QUEUE_NAME}, and keep a batch size from 1 to 10. Turning on Report batch item failures is recommended.`,
      done: processorDone,
      hint: processorDone ? null : processorIssue,
    },
    {
      id: "test-pipeline",
      title: "Trace good and bad files through the pipeline",
      detail: `Upload ${GOOD_FILE} and ${BAD_FILE} from the lab's sample files to the uploads bucket, then choose Process pending events (simulated). Check that ${GOOD_OUTPUT} appears in the processed bucket and that the broken file ends up in ${DLQ_NAME} after 3 tries.`,
      done: pipelineDone,
      hint: pipelineDone ? null : pipelineHint(state),
    },
  ];
}

export function filePipelineAwsResources(state: FilePipelineState): ProjectResource[] {
  const uploads = uploadsBucket(state);
  const processed = processedBucket(state);
  const queue = findQueue(state, QUEUE_NAME);
  const dlq = findQueue(state, DLQ_NAME);
  const rule = labRule(state);
  const fn = findFunction(state, FUNCTION_NAME);
  const trigger = fn?.triggers.find((item) => item.queue === QUEUE_NAME);
  const processedFiles = processed?.objects.filter((object) => object.key.startsWith("processed/")).length ?? 0;
  return [
    {
      label: "S3 buckets",
      value: `${uploads?.name ?? "No uploads bucket"} (EventBridge notifications ${uploads?.eventBridge ? "on" : "off"}) and ${processed?.name ?? "no processed bucket"}`,
    },
    {
      label: "SQS queue",
      value: queue ? `${queue.name}, Standard, visibility timeout ${queue.visibilityTimeout} seconds` : "Not created",
    },
    {
      label: "Dead-letter queue",
      value: dlq ? `${dlq.name}, maximum receives ${queue?.dlq?.maxReceiveCount ?? "not set"}` : "Not created",
    },
    {
      label: "EventBridge rule",
      value: rule ? `${rule.name} on the default bus: ${patternSummary(rule.patternText)}, target ${rule.targetQueue}` : "Not created",
    },
    {
      label: "Lambda function",
      value: fn
        ? `${fn.name} (${runtimeLabel(fn.runtime)}, role ${fn.role}), SQS trigger ${trigger ? `batch size ${trigger.batchSize}${trigger.reportBatchItemFailures ? ", reports batch item failures" : ""}` : "not added"}`
        : "Not created",
    },
    {
      label: "Pipeline results",
      value: `${processedFiles} file(s) processed, ${dlq?.messages.length ?? 0} message(s) in the dead-letter queue`,
    },
  ];
}
