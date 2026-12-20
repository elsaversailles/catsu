import { dyn } from "../../labs/guide-text";
/**
 * Simulator for the clickstream analytics lab on AWS.
 *
 * Kinesis Data Streams ingests click events, a Firehose delivery stream lands
 * them in S3, a Managed Service for Apache Flink application builds one-minute
 * tumbling windows, and Glue plus Athena make the curated data queryable.
 * Everything is pure and deterministic: producers, delivery, application runs
 * and crawler runs only happen when the learner asks for them.
 */
import type { LabTask } from "@/lib/labs/project";
import type { ProjectResource } from "@/lib/labs/types";

export const ACCOUNT_ID = "123456789012";
export const REGION = "us-east-1";
export const REGION_LABEL = "US East (N. Virginia)";
export const STREAM_NAME = "clickstream";
export const EXPECTED_SHARDS = 2;
export const APP_NAME = "click-agg";
export const CRAWLER_NAME = "click-crawler";
export const DATABASE_NAME = "shop_analytics";
export const TABLE_NAME = "clicks_per_minute";
export const RAW_PREFIX = "raw/clicks/";
export const CURATED_PREFIX = "curated/";
export const ERROR_PREFIX = "errors/";
export const LATE_PREFIX = "errors/late/";
export const TRANSFORM_FUNCTION = "enrich-clicks";
export const EVENT_HOUR = "2026-01-15-10";
export const MIN_AGGREGATE_WINDOWS = 3;

export const PARTITION_KEYS = ["all", "customerId", "sessionId", "eventId"] as const;
export type PartitionKey = (typeof PARTITION_KEYS)[number];
export const GOOD_PARTITION_KEYS: PartitionKey[] = ["customerId", "sessionId", "eventId"];

export const LAMBDA_FUNCTIONS = [
  {
    name: TRANSFORM_FUNCTION,
    runtime: "Node.js 22.x",
    description: "Parses each click event, adds eventHour, and rejects malformed JSON.",
  },
];

export const RUNTIMES = ["Flink 1.20", "Flink 1.19"];
export const SERVICE_ROLES = ["ManagedFlinkServiceRole", "click-agg-service-role"];
export const GLUE_ROLES = ["AWSGlueServiceRole-click-crawler", "GlueLabRole"];
export const COMPRESSIONS = ["GZIP", "UNCOMPRESSED", "Snappy", "Zip"];

export interface KinesisStream {
  name: string;
  capacityMode: "on-demand" | "provisioned";
  shardCount: number;
  recordSizeMiB: number;
  createdAt: string;
}

export interface ProducerState {
  runs: number;
  lastKey: PartitionKey;
  shardMetrics: number[];
  hotShard: boolean;
  /** True once a fixed key produced a hot shard. */
  hotShardBefore: boolean;
  /** True once a good key spread the load evenly. */
  hotShardAfter: boolean;
  lastRunAt: string | null;
}

export interface LakeObject {
  key: string;
  size: number;
  records: number;
  lastModified: string;
  kind: "raw" | "error" | "curated" | "late";
}

export interface Bucket {
  name: string;
  createdAt: string;
  folders: string[];
  objects: LakeObject[];
}

export interface DeliveryStream {
  name: string;
  sourceStream: string;
  transformFunction: string | null;
  bucket: string;
  prefix: string;
  errorPrefix: string;
  bufferInterval: number;
  bufferSizeMiB: number;
  compression: string;
  retryDuration: number;
  retryForever: boolean;
  createdAt: string;
}

export interface DeliveryRun {
  streamName: string;
  ranAt: string;
  deliveredRecords: number;
  deliveredObjects: number;
  malformedRecords: number;
  rawKeys: string[];
  errorKeys: string[];
}

export interface FlinkWindow {
  windowStart: string;
  windowEnd: string;
  category: string;
  eventCount: number;
  revenue: number;
  eventHour: string;
}

export interface FlinkValidation {
  ok: boolean;
  errors: string[];
  constructs: {
    tumble: boolean;
    watermark: boolean;
    windowSeconds: number | null;
    groupByWindow: boolean;
    curatedOutput: boolean;
    lateHandled: boolean;
  };
}

export interface FlinkApp {
  name: string;
  runtime: string;
  serviceRole: string;
  code: string;
  validated: boolean;
  validationMessages: string[];
  running: boolean;
  createdAt: string;
  startedAt: string | null;
  runCount: number;
  windows: FlinkWindow[];
  lateCount: number;
  malformedCount: number;
}

export interface GlueDatabase {
  name: string;
  createdAt: string;
}

export interface GlueTable {
  name: string;
  database: string;
  location: string;
  columns: Array<{ name: string; type: string }>;
  partitionKeys: string[];
  createdAt: string;
}

export interface Crawler {
  name: string;
  source: string;
  role: string;
  database: string;
  schedule: "on-demand";
  createdAt: string;
  runs: number;
  status: "READY" | "COMPLETED";
  lastCrawlStatus: "Succeeded" | "Failed" | null;
  lastRunAt: string | null;
  table: string | null;
}

export type AthenaQueryKind = "manual" | "aggregate" | "errors";

export interface AthenaResult {
  kind: AthenaQueryKind;
  sql: string;
  ranAt: string;
  columns: string[];
  rows: Array<Record<string, string | number>>;
}

export interface AthenaState {
  database: string;
  queryText: string;
  lastResult: AthenaResult | null;
  catalogQueryRan: boolean;
  aggregate: { ran: boolean; result: AthenaResult | null };
  errors: { ran: boolean; result: AthenaResult | null };
}

export interface StreamingAnalyticsState {
  streams: KinesisStream[];
  producer: ProducerState;
  buckets: Bucket[];
  deliveryStreams: DeliveryStream[];
  delivery: DeliveryRun | null;
  apps: FlinkApp[];
  databases: GlueDatabase[];
  tables: GlueTable[];
  crawlers: Crawler[];
  athena: AthenaState;
  /** Drives deterministic object suffixes. */
  counter: number;
}

export type SimResult =
  | { ok: true; state: StreamingAnalyticsState; notice?: string }
  | { ok: false; error: string };

export const DEFAULT_ATHENA_QUERY = `SELECT window_start, category, event_count, eventHour
FROM clicks_per_minute
WHERE eventhour = '${EVENT_HOUR}'
LIMIT 10`;

export const AGGREGATE_QUERY = `SELECT window_start, category, event_count
FROM clicks_per_minute
ORDER BY window_start DESC
LIMIT 10`;

export const ERROR_QUERY = `SELECT status, COUNT(*) AS event_count
FROM pipeline_status
GROUP BY status`;

export function defaultFlinkSql(): string {
  return `CREATE TABLE clicks (
  event_time TIMESTAMP(3),
  customerId STRING,
  sessionId STRING,
  eventId STRING,
  category STRING,
  amount DOUBLE,
  WATERMARK FOR event_time AS event_time - INTERVAL '30' SECOND
) WITH (
  'connector' = 'kinesis',
  'stream' = '${STREAM_NAME}',
  'format' = 'json'
);

CREATE TABLE clicks_per_minute (
  window_start TIMESTAMP(3),
  window_end TIMESTAMP(3),
  category STRING,
  event_count BIGINT,
  revenue DOUBLE,
  eventHour STRING
) PARTITIONED BY (eventHour)
WITH (
  'connector' = 'filesystem',
  'path' = 's3://data-lake/${CURATED_PREFIX}',
  'format' = 'json'
);

-- Late records are side-output to s3://data-lake/${LATE_PREFIX}.
INSERT INTO clicks_per_minute
SELECT window_start, window_end, category, COUNT(*) AS event_count,
       SUM(amount) AS revenue, DATE_FORMAT(window_start, 'yyyy-MM-dd-HH') AS eventHour
FROM TABLE(
  TUMBLE(TABLE clicks, DESCRIPTOR(event_time), INTERVAL '1' MINUTE)
)
GROUP BY window_start, window_end, category;`;
}

export function createInitialStreamingAnalyticsState(): StreamingAnalyticsState {
  return {
    streams: [],
    producer: {
      runs: 0,
      lastKey: "all",
      shardMetrics: [],
      hotShard: false,
      hotShardBefore: false,
      hotShardAfter: false,
      lastRunAt: null,
    },
    buckets: [],
    deliveryStreams: [],
    delivery: null,
    apps: [],
    databases: [],
    tables: [],
    crawlers: [],
    athena: {
      database: "",
      queryText: DEFAULT_ATHENA_QUERY,
      lastResult: null,
      catalogQueryRan: false,
      aggregate: { ran: false, result: null },
      errors: { ran: false, result: null },
    },
    counter: 0,
  };
}

export const streamArn = (name: string) => `arn:aws:kinesis:${REGION}:${ACCOUNT_ID}:stream/${name}`;
export const deliveryStreamArn = (name: string) =>
  `arn:aws:firehose:${REGION}:${ACCOUNT_ID}:deliverystream/${name}`;
export const bucketArn = (name: string) => `arn:aws:s3:::${name}`;
export const roleArn = (name: string) => `arn:aws:iam::${ACCOUNT_ID}:role/${name}`;
export const databaseArn = (name: string) => `arn:aws:glue:${REGION}:${ACCOUNT_ID}:database/${name}`;
export const tableArn = (database: string, table: string) =>
  `arn:aws:glue:${REGION}:${ACCOUNT_ID}:table/${database}/${table}`;
export const shardId = (index: number) => `shardId-${String(index).padStart(12, "0")}`;

export const findStream = (state: StreamingAnalyticsState, name: string) =>
  state.streams.find((stream) => stream.name === name);
export const labStream = (state: StreamingAnalyticsState) => findStream(state, STREAM_NAME);
export const findBucket = (state: StreamingAnalyticsState, name: string) =>
  state.buckets.find((bucket) => bucket.name === name);
export const findDeliveryStream = (state: StreamingAnalyticsState, name: string) =>
  state.deliveryStreams.find((stream) => stream.name === name);
export const labDeliveryStream = (state: StreamingAnalyticsState) =>
  state.deliveryStreams.find((stream) => stream.sourceStream === STREAM_NAME) ?? state.deliveryStreams[0];
export const findApp = (state: StreamingAnalyticsState, name: string) =>
  state.apps.find((app) => app.name === name);
export const labApp = (state: StreamingAnalyticsState) => findApp(state, APP_NAME) ?? state.apps[0];
export const findCrawler = (state: StreamingAnalyticsState, name: string) =>
  state.crawlers.find((crawler) => crawler.name === name);
export const labCrawler = (state: StreamingAnalyticsState) =>
  findCrawler(state, CRAWLER_NAME) ?? state.crawlers[0];
export const findTable = (state: StreamingAnalyticsState, database: string, table: string) =>
  state.tables.find((item) => item.database === database && item.name === table);
export const labTable = (state: StreamingAnalyticsState) =>
  findTable(state, DATABASE_NAME, TABLE_NAME);

/** The bucket Firehose writes to, or the first bucket the learner made. */
export function dataLakeBucket(state: StreamingAnalyticsState): Bucket | undefined {
  const delivery = labDeliveryStream(state);
  return (delivery ? findBucket(state, delivery.bucket) : undefined) ?? state.buckets[0];
}

function updateStream(
  state: StreamingAnalyticsState,
  name: string,
  change: (stream: KinesisStream) => KinesisStream,
): StreamingAnalyticsState {
  return { ...state, streams: state.streams.map((stream) => (stream.name === name ? change(stream) : stream)) };
}

function updateApp(
  state: StreamingAnalyticsState,
  name: string,
  change: (app: FlinkApp) => FlinkApp,
): StreamingAnalyticsState {
  return { ...state, apps: state.apps.map((app) => (app.name === name ? change(app) : app)) };
}

function updateBucket(
  state: StreamingAnalyticsState,
  name: string,
  change: (bucket: Bucket) => Bucket,
): StreamingAnalyticsState {
  return { ...state, buckets: state.buckets.map((bucket) => (bucket.name === name ? change(bucket) : bucket)) };
}

function addObjects(
  state: StreamingAnalyticsState,
  bucketName: string,
  objects: LakeObject[],
  folders: string[],
): StreamingAnalyticsState {
  return updateBucket(state, bucketName, (bucket) => {
    const keys = new Set(objects.map((object) => object.key));
    return {
      ...bucket,
      folders: [...new Set([...bucket.folders, ...folders])],
      objects: [...bucket.objects.filter((object) => !keys.has(object.key)), ...objects].sort((a, b) =>
        a.key.localeCompare(b.key),
      ),
    };
  });
}

const isInt = (value: number) => Number.isFinite(value) && Number.isInteger(value);
const trimSlashes = (value: string) => value.trim().replace(/^\/+|\/+$/g, "");
const withTrailingSlash = (value: string) => (value.endsWith("/") ? value : `${value}/`);

/* ---------------------------------------------------------------------- */
/* Amazon Kinesis Data Streams                                            */
/* ---------------------------------------------------------------------- */

export interface StreamInput {
  name: string;
  capacityMode: "on-demand" | "provisioned";
  shardCount: number;
  recordSizeMiB: number;
}

export function validateStreamName(state: StreamingAnalyticsState, raw: string): string | null {
  const name = raw.trim();
  if (!name) {
    return "Enter a data stream name.";
  }
  if (name.length > 128) {
    return "A data stream name can have up to 128 characters.";
  }
  if (!/^[A-Za-z0-9_.-]+$/.test(name)) {
    return "Data stream names can use only letters, numbers, hyphens (-), underscores (_) and periods (.).";
  }
  if (findStream(state, name)) {
    return `A data stream named ${name} already exists in this Region.`;
  }
  return null;
}

export function createStream(state: StreamingAnalyticsState, input: StreamInput, now: string): SimResult {
  const nameError = validateStreamName(state, input.name);
  if (nameError) {
    return { ok: false, error: nameError };
  }
  if (input.capacityMode !== "on-demand" && input.capacityMode !== "provisioned") {
    return { ok: false, error: "Choose either On-demand or Provisioned capacity mode." };
  }
  if (input.capacityMode === "provisioned" && (!isInt(input.shardCount) || input.shardCount < 1 || input.shardCount > 500)) {
    return { ok: false, error: "The number of shards must be a whole number between 1 and 500." };
  }
  if (!isInt(input.recordSizeMiB) || input.recordSizeMiB < 1 || input.recordSizeMiB > 10) {
    return { ok: false, error: "The maximum record size must be between 1 MiB and 10 MiB." };
  }
  const name = input.name.trim();
  // On-demand capacity starts with two shards for this workload, so the
  // learner can satisfy the same 2-shard design without provisioning them.
  const shardCount = input.capacityMode === "on-demand" ? EXPECTED_SHARDS : input.shardCount;
  const stream: KinesisStream = {
    name,
    capacityMode: input.capacityMode,
    shardCount,
    recordSizeMiB: input.recordSizeMiB,
    createdAt: now,
  };
  return { ok: true, state: { ...state, streams: [...state.streams, stream] } };
}

export interface ProducerInput {
  partitionKey: PartitionKey;
}

export function runProducer(state: StreamingAnalyticsState, input: ProducerInput, now: string): SimResult {
  const stream = labStream(state);
  if (!stream) {
    return { ok: false, error: `Create the data stream ${STREAM_NAME} before running the producer.` };
  }
  if (!PARTITION_KEYS.includes(input.partitionKey)) {
    return { ok: false, error: "Choose a partition key for the producer." };
  }
  const total = 1200;
  const shards = Math.max(1, stream.shardCount);
  let metrics: number[];
  if (input.partitionKey === "all") {
    const others = 10;
    metrics = Array.from({ length: shards }, (_, index) => (index === 0 ? total - others * (shards - 1) : others));
  } else {
    const base = Math.floor(total / shards);
    const remainder = total % shards;
    metrics = Array.from({ length: shards }, (_, index) => base + (index < remainder ? 1 : 0));
  }
  const hotShard = input.partitionKey === "all" && shards > 1;
  const goodKey = GOOD_PARTITION_KEYS.includes(input.partitionKey);
  const producer: ProducerState = {
    runs: state.producer.runs + 1,
    lastKey: input.partitionKey,
    shardMetrics: metrics,
    hotShard,
    hotShardBefore: state.producer.hotShardBefore || hotShard,
    hotShardAfter: state.producer.hotShardAfter || (!hotShard && goodKey),
    lastRunAt: now,
  };
  const next = { ...updateStream(state, stream.name, (item) => ({ ...item })), producer };
  return {
    ok: true,
    state: next,
    notice: hotShard
      ? `The fixed partition key "all" sent ${metrics[0].toLocaleString()} of ${total.toLocaleString()} records to ${shardId(0)}. That is a hot shard.`
      : `The ${input.partitionKey} partition key spread ${total.toLocaleString()} records across ${shards} shards.`,
  };
}

/* ---------------------------------------------------------------------- */
/* Amazon S3                                                              */
/* ---------------------------------------------------------------------- */

const TAKEN_BUCKET_NAMES = new Set(["data", "test", "clicks", "clickstream", "analytics", "datalake"]);

export function validateBucketName(state: StreamingAnalyticsState, raw: string): string | null {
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
  if (TAKEN_BUCKET_NAMES.has(name)) {
    return `The bucket name "${name}" is already taken. Add a unique suffix, like "${name}-ana-2026".`;
  }
  return null;
}

export function createBucket(
  state: StreamingAnalyticsState,
  input: { name: string },
  now: string,
): SimResult {
  const error = validateBucketName(state, input.name);
  if (error) {
    return { ok: false, error };
  }
  const bucket: Bucket = { name: input.name.trim(), createdAt: now, folders: [], objects: [] };
  return { ok: true, state: { ...state, buckets: [...state.buckets, bucket] } };
}

export function createFolder(state: StreamingAnalyticsState, bucketName: string, rawFolder: string): SimResult {
  const bucket = findBucket(state, bucketName);
  if (!bucket) {
    return { ok: false, error: `The bucket "${bucketName}" doesn't exist.` };
  }
  const folder = trimSlashes(rawFolder);
  if (!folder) {
    return { ok: false, error: "Enter a folder name." };
  }
  if (folder.startsWith("/") || folder.includes("//")) {
    return { ok: false, error: "A folder name can't start with a slash or contain two adjacent slashes." };
  }
  if (!/^[A-Za-z0-9._/-]+$/.test(folder)) {
    return { ok: false, error: "Folder names can use letters, numbers, hyphens, underscores, periods and slashes." };
  }
  if (bucket.folders.includes(folder)) {
    return { ok: true, state, notice: `The folder ${folder}/ already exists.` };
  }
  return {
    ok: true,
    state: updateBucket(state, bucketName, (item) => ({ ...item, folders: [...item.folders, folder].sort() })),
  };
}

/* ---------------------------------------------------------------------- */
/* Amazon Data Firehose                                                   */
/* ---------------------------------------------------------------------- */

export interface DeliveryStreamInput {
  name: string;
  sourceStream: string;
  transformFunction: string;
  bucket: string;
  prefix: string;
  errorPrefix: string;
  bufferInterval: number;
  bufferSizeMiB: number;
  compression: string;
  retryDuration: number;
  retryForever: boolean;
}

export function validateDeliveryName(state: StreamingAnalyticsState, raw: string): string | null {
  const name = raw.trim();
  if (!name) {
    return "Enter a delivery stream name.";
  }
  if (name.length > 64) {
    return "A delivery stream name can have up to 64 characters.";
  }
  if (!/^[A-Za-z0-9_.-]+$/.test(name)) {
    return "Delivery stream names can use only letters, numbers, hyphens (-), underscores (_) and periods (.).";
  }
  if (findDeliveryStream(state, name)) {
    return `A delivery stream named ${name} already exists in this Region.`;
  }
  return null;
}

export function createDeliveryStream(
  state: StreamingAnalyticsState,
  input: DeliveryStreamInput,
  now: string,
): SimResult {
  const nameError = validateDeliveryName(state, input.name);
  if (nameError) {
    return { ok: false, error: nameError };
  }
  const source = findStream(state, input.sourceStream);
  if (!source) {
    return { ok: false, error: "Choose an existing Kinesis data stream as the source." };
  }
  if (input.transformFunction && input.transformFunction !== TRANSFORM_FUNCTION) {
    return { ok: false, error: `The Lambda function ${input.transformFunction} doesn't exist. Choose ${TRANSFORM_FUNCTION}.` };
  }
  const bucket = findBucket(state, input.bucket);
  if (!bucket) {
    return { ok: false, error: "Choose an existing Amazon S3 bucket as the destination. Create one in Amazon S3 first." };
  }
  if (input.prefix.startsWith("/")) {
    return { ok: false, error: "The S3 bucket prefix must not start with a slash." };
  }
  if (input.errorPrefix.startsWith("/")) {
    return { ok: false, error: "The error prefix must not start with a slash." };
  }
  if (!isInt(input.bufferInterval) || input.bufferInterval < 60 || input.bufferInterval > 900) {
    return { ok: false, error: "Buffer interval must be between 60 and 900 seconds." };
  }
  if (!isInt(input.bufferSizeMiB) || input.bufferSizeMiB < 1 || input.bufferSizeMiB > 128) {
    return { ok: false, error: "Buffer size must be between 1 MiB and 128 MiB." };
  }
  if (!COMPRESSIONS.includes(input.compression)) {
    return { ok: false, error: "Choose a supported compression format." };
  }
  if (!input.retryForever && (!isInt(input.retryDuration) || input.retryDuration < 0 || input.retryDuration > 7200)) {
    return { ok: false, error: "Retry duration must be between 0 and 7,200 seconds." };
  }
  const delivery: DeliveryStream = {
    name: input.name.trim(),
    sourceStream: input.sourceStream,
    transformFunction: input.transformFunction || null,
    bucket: input.bucket,
    prefix: withTrailingSlash(input.prefix.trim() || RAW_PREFIX),
    errorPrefix: withTrailingSlash(input.errorPrefix.trim() || ERROR_PREFIX),
    bufferInterval: input.bufferInterval,
    bufferSizeMiB: input.bufferSizeMiB,
    compression: input.compression,
    retryDuration: input.retryDuration,
    retryForever: input.retryForever,
    createdAt: now,
  };
  return { ok: true, state: { ...state, deliveryStreams: [...state.deliveryStreams, delivery] } };
}

export interface SampleClick {
  eventId: string;
  eventTime: string;
  customerId: string;
  sessionId: string;
  category: string;
  amount: number;
}

export const SAMPLE_CLICKS: SampleClick[] = [
  { eventId: "evt-1001", eventTime: "2026-01-15T10:00:05Z", customerId: "c-42", sessionId: "s-9001", category: "electronics", amount: 129.5 },
  { eventId: "evt-1002", eventTime: "2026-01-15T10:00:19Z", customerId: "c-17", sessionId: "s-9002", category: "books", amount: 32 },
  { eventId: "evt-1003", eventTime: "2026-01-15T10:00:31Z", customerId: "c-42", sessionId: "s-9003", category: "home", amount: 64.25 },
  { eventId: "evt-1004", eventTime: "2026-01-15T10:00:44Z", customerId: "c-88", sessionId: "s-9004", category: "electronics", amount: 499 },
  { eventId: "evt-1005", eventTime: "2026-01-15T10:00:58Z", customerId: "c-17", sessionId: "s-9005", category: "books", amount: 18.75 },
];

export const MALFORMED_CLICK = '{"eventId":"evt-broken","eventTime":"2026-01-15T10:01:02Z","customerId":';

function enrichedRecord(click: SampleClick): string {
  return JSON.stringify({
    eventId: click.eventId,
    event_time: click.eventTime,
    customerId: click.customerId,
    sessionId: click.sessionId,
    category: click.category,
    amount: click.amount,
    eventHour: EVENT_HOUR,
  });
}

export function deliverSampleRecords(
  state: StreamingAnalyticsState,
  deliveryName: string,
  now: string,
): SimResult {
  const deliveryStream = findDeliveryStream(state, deliveryName);
  if (!deliveryStream) {
    return { ok: false, error: `The delivery stream ${deliveryName} doesn't exist.` };
  }
  const bucket = findBucket(state, deliveryStream.bucket);
  if (!bucket) {
    return { ok: false, error: `The destination bucket ${deliveryStream.bucket} doesn't exist.` };
  }
  if (!findStream(state, deliveryStream.sourceStream)) {
    return { ok: false, error: `The source data stream ${deliveryStream.sourceStream} doesn't exist.` };
  }
  const counter = state.counter + 1;
  const transformed = deliveryStream.transformFunction === TRANSFORM_FUNCTION;
  const validRecords = SAMPLE_CLICKS.map(enrichedRecord);
  const rawRecords = transformed ? validRecords : [...validRecords, MALFORMED_CLICK];
  const rawKey = `${withTrailingSlash(deliveryStream.prefix)}2026/01/15/10/${deliveryStream.name}-${counter}.gz`;
  const objects: LakeObject[] = [
    {
      key: rawKey,
      size: rawRecords.join("\n").length,
      records: rawRecords.length,
      lastModified: now,
      kind: "raw",
    },
  ];
  const errorKeys: string[] = [];
  let malformedRecords = 0;
  const folders = [trimSlashes(deliveryStream.prefix)];
  if (transformed) {
    malformedRecords = 1;
    const errorKey = `${withTrailingSlash(deliveryStream.errorPrefix)}2026/01/15/10/${deliveryStream.name}-${counter}-error.gz`;
    errorKeys.push(errorKey);
    folders.push(trimSlashes(deliveryStream.errorPrefix));
    objects.push({
      key: errorKey,
      size: MALFORMED_CLICK.length + 96,
      records: 1,
      lastModified: now,
      kind: "error",
    });
  }
  let next = addObjects({ ...state, counter }, bucket.name, objects, folders);
  const run: DeliveryRun = {
    streamName: deliveryStream.name,
    ranAt: now,
    deliveredRecords: rawRecords.length,
    deliveredObjects: 1,
    malformedRecords,
    rawKeys: [rawKey],
    errorKeys,
  };
  next = { ...next, delivery: run };
  return {
    ok: true,
    state: next,
    notice: transformed
      ? `Delivered ${rawRecords.length} records to s3://${bucket.name}/${rawKey} and routed 1 malformed record to ${errorKeys[0]}.`
      : `Delivered ${rawRecords.length} records without a transform. eventHour was not added and the malformed record was not routed to the error prefix.`,
  };
}

/* ---------------------------------------------------------------------- */
/* Amazon Managed Service for Apache Flink                                */
/* ---------------------------------------------------------------------- */

export interface FlinkAppInput {
  name: string;
  runtime: string;
  serviceRole: string;
}

export function validateFlinkSql(code: string): FlinkValidation {
  const sql = code.replace(/\s+/g, " ").trim();
  const errors: string[] = [];
  const tumble = /\bTUMBLE\s*\(/i.test(sql);
  const descriptor = /DESCRIPTOR\s*\(\s*event_time\s*\)/i.test(sql);
  const oneMinute = /INTERVAL\s+'1'\s*MINUTE/i.test(sql);
  const watermark = /WATERMARK\s+FOR\s+event_time/i.test(sql);
  const thirtySeconds = /INTERVAL\s+'30'\s*SECOND/i.test(sql);
  const groupByWindow = /GROUP\s+BY/i.test(sql) && /window_(start|end)/i.test(sql);
  const curatedOutput = /clicks_per_minute/i.test(sql) && /s3:\/\//i.test(sql) && /curated\//i.test(sql);
  const lateHandled = /late/i.test(sql);
  if (!tumble) {
    errors.push("Add a tumbling window: TUMBLE(TABLE clicks, DESCRIPTOR(event_time), INTERVAL '1' MINUTE).");
  } else {
    if (!descriptor) {
      errors.push("Use DESCRIPTOR(event_time) so the window is based on event time.");
    }
    if (!oneMinute) {
      errors.push("Use a one-minute window: INTERVAL '1' MINUTE.");
    }
  }
  if (!watermark) {
    errors.push("Define event time with WATERMARK FOR event_time AS event_time - INTERVAL '30' SECOND.");
  } else if (!thirtySeconds) {
    errors.push("Set the event-time watermark to 30 seconds for this lab.");
  }
  if (!groupByWindow) {
    errors.push("Group the aggregates by the window columns, for example GROUP BY window_start, window_end, category.");
  }
  if (!curatedOutput) {
    errors.push("Write the aggregates to the S3 curated path and the clicks_per_minute table, like s3://data-lake/curated/.");
  }
  return {
    ok: errors.length === 0,
    errors,
    constructs: {
      tumble,
      watermark,
      windowSeconds: thirtySeconds ? 30 : null,
      groupByWindow,
      curatedOutput,
      lateHandled,
    },
  };
}

export function createFlinkApplication(
  state: StreamingAnalyticsState,
  input: FlinkAppInput,
  now: string,
): SimResult {
  const name = input.name.trim();
  if (!name) {
    return { ok: false, error: "Enter an application name." };
  }
  if (!/^[A-Za-z0-9_.-]+$/.test(name)) {
    return { ok: false, error: "Application names can use only letters, numbers, hyphens (-), underscores (_) and periods (.)." };
  }
  if (findApp(state, name)) {
    return { ok: false, error: `An application named ${name} already exists in this Region.` };
  }
  if (!RUNTIMES.includes(input.runtime)) {
    return { ok: false, error: "Choose Apache Flink runtime 1.20 or 1.19." };
  }
  if (!input.serviceRole.trim()) {
    return { ok: false, error: "Choose a service role so the application can read Kinesis and write to S3." };
  }
  const app: FlinkApp = {
    name,
    runtime: input.runtime,
    serviceRole: input.serviceRole,
    code: defaultFlinkSql(),
    validated: false,
    validationMessages: [],
    running: false,
    createdAt: now,
    startedAt: null,
    runCount: 0,
    windows: [],
    lateCount: 0,
    malformedCount: 0,
  };
  return { ok: true, state: { ...state, apps: [...state.apps, app] } };
}

export function validateFlinkApplication(
  state: StreamingAnalyticsState,
  appName: string,
  code: string,
  now: string,
): SimResult {
  const app = findApp(state, appName);
  if (!app) {
    return { ok: false, error: `The application ${appName} doesn't exist.` };
  }
  void now;
  const validation = validateFlinkSql(code);
  const updated: FlinkApp = {
    ...app,
    code,
    validated: validation.ok,
    validationMessages: validation.errors,
    // Editing code stops the previous run, like updating an application in AWS.
    running: validation.ok ? app.running : false,
    windows: validation.ok ? app.windows : [],
    lateCount: validation.ok ? app.lateCount : 0,
    malformedCount: validation.ok ? app.malformedCount : 0,
    startedAt: validation.ok ? app.startedAt : null,
  };
  const notice = validation.ok
    ? "Application code is valid."
    : `Validation found ${validation.errors.length} issue${validation.errors.length === 1 ? "" : "s"}.`;
  return { ok: true, state: updateApp(state, appName, () => updated), notice };
}

const FLINK_WINDOWS: FlinkWindow[] = [
  { windowStart: "2026-01-15T10:00:00Z", windowEnd: "2026-01-15T10:01:00Z", category: "electronics", eventCount: 12, revenue: 1280.5, eventHour: EVENT_HOUR },
  { windowStart: "2026-01-15T10:01:00Z", windowEnd: "2026-01-15T10:02:00Z", category: "books", eventCount: 8, revenue: 240, eventHour: EVENT_HOUR },
  { windowStart: "2026-01-15T10:02:00Z", windowEnd: "2026-01-15T10:03:00Z", category: "home", eventCount: 5, revenue: 310.25, eventHour: EVENT_HOUR },
  { windowStart: "2026-01-15T10:03:00Z", windowEnd: "2026-01-15T10:04:00Z", category: "electronics", eventCount: 10, revenue: 980, eventHour: EVENT_HOUR },
];

export function runFlinkApplication(state: StreamingAnalyticsState, appName: string, now: string): SimResult {
  const app = findApp(state, appName);
  if (!app) {
    return { ok: false, error: `The application ${appName} doesn't exist.` };
  }
  if (!app.validated) {
    return { ok: false, error: "Validate the application code before you run it." };
  }
  const bucket = dataLakeBucket(state);
  if (!bucket) {
    return { ok: false, error: "Create the Amazon S3 data lake bucket before running the application." };
  }
  const counter = state.counter + 1;
  const lateHandled = /late/i.test(app.code);
  const lateCount = lateHandled ? 1 : 0;
  const malformedCount = 1;
  const objects: LakeObject[] = FLINK_WINDOWS.map((window, index) => ({
    key: `${CURATED_PREFIX}${TABLE_NAME}/eventHour=${window.eventHour}/part-${counter}-${index}.json`,
    size: 180 + index,
    records: 1,
    lastModified: now,
    kind: "curated",
  }));
  const folders = [trimSlashes(CURATED_PREFIX), `${trimSlashes(CURATED_PREFIX)}/${TABLE_NAME}`];
  if (lateHandled) {
    objects.push({
      key: `${LATE_PREFIX}late-${counter}.json`,
      size: 148,
      records: 1,
      lastModified: now,
      kind: "late",
    });
    folders.push(trimSlashes(LATE_PREFIX));
  }
  let next = addObjects({ ...state, counter }, bucket.name, objects, folders);
  const updated: FlinkApp = {
    ...app,
    running: true,
    startedAt: now,
    runCount: app.runCount + 1,
    windows: FLINK_WINDOWS,
    lateCount,
    malformedCount,
  };
  next = updateApp(next, appName, () => updated);
  return {
    ok: true,
    state: next,
    notice: `The application is running. ${FLINK_WINDOWS.length} windows were written to s3://${bucket.name}/${CURATED_PREFIX}${TABLE_NAME}/, with ${lateCount} late record and ${malformedCount} malformed record.`,
  };
}

/* ---------------------------------------------------------------------- */
/* AWS Glue                                                               */
/* ---------------------------------------------------------------------- */

export interface CrawlerInput {
  name: string;
  source: string;
  role: string;
  database: string;
  schedule: string;
}

export function crawlerSourceBucket(source: string): string | null {
  const match = /^s3:\/\/([^/]+)/.exec(source.trim());
  return match ? match[1] : null;
}

export function createCrawler(state: StreamingAnalyticsState, input: CrawlerInput, now: string): SimResult {
  const name = input.name.trim();
  if (!name) {
    return { ok: false, error: "Enter a crawler name." };
  }
  if (!/^[A-Za-z0-9_-]+$/.test(name)) {
    return { ok: false, error: "Crawler names can use only letters, numbers, hyphens (-) and underscores (_)." };
  }
  if (findCrawler(state, name)) {
    return { ok: false, error: `A crawler named ${name} already exists.` };
  }
  const bucketName = crawlerSourceBucket(input.source);
  if (!bucketName || !findBucket(state, bucketName)) {
    return { ok: false, error: "Choose an existing S3 data source, like s3://your-bucket/curated/." };
  }
  if (!input.role.trim()) {
    return { ok: false, error: "Choose an IAM role so Glue can read the data source." };
  }
  const database = input.database.trim();
  if (!database) {
    return { ok: false, error: "Enter a Glue database name." };
  }
  if (!/^[a-z0-9_]+$/.test(database)) {
    return { ok: false, error: "Glue database names can use only lowercase letters, numbers and underscores (_)." };
  }
  if (input.schedule !== "on-demand") {
    return { ok: false, error: "This lab uses an on-demand crawler schedule. Run the crawler when you are ready." };
  }
  const databases = state.databases.some((item) => item.name === database)
    ? state.databases
    : [...state.databases, { name: database, createdAt: now }];
  const crawler: Crawler = {
    name,
    source: input.source.trim(),
    role: input.role,
    database,
    schedule: "on-demand",
    createdAt: now,
    runs: 0,
    status: "READY",
    lastCrawlStatus: null,
    lastRunAt: null,
    table: null,
  };
  return { ok: true, state: { ...state, databases, crawlers: [...state.crawlers, crawler] } };
}

export function runCrawler(state: StreamingAnalyticsState, crawlerName: string, now: string): SimResult {
  const crawler = findCrawler(state, crawlerName);
  if (!crawler) {
    return { ok: false, error: `The crawler ${crawlerName} doesn't exist.` };
  }
  const bucketName = crawlerSourceBucket(crawler.source);
  const bucket = bucketName ? findBucket(state, bucketName) : undefined;
  if (!bucket) {
    return { ok: false, error: "The crawler's S3 data source bucket doesn't exist." };
  }
  const curated = /\/curated\/?$/.test(crawler.source) || crawler.source.includes("/curated/");
  const tableName = curated ? TABLE_NAME : "clicks";
  const table: GlueTable = {
    name: tableName,
    database: crawler.database,
    location: crawler.source,
    columns: curated
      ? [
          { name: "window_start", type: "timestamp" },
          { name: "window_end", type: "timestamp" },
          { name: "category", type: "string" },
          { name: "event_count", type: "bigint" },
          { name: "revenue", type: "double" },
        ]
      : [
          { name: "eventid", type: "string" },
          { name: "event_time", type: "timestamp" },
          { name: "customerid", type: "string" },
          { name: "category", type: "string" },
          { name: "amount", type: "double" },
        ],
    partitionKeys: curated ? ["eventHour"] : [],
    createdAt: now,
  };
  const tables = [
    ...state.tables.filter((item) => !(item.database === table.database && item.name === table.name)),
    table,
  ];
  const updated: Crawler = {
    ...crawler,
    runs: crawler.runs + 1,
    status: "COMPLETED",
    lastCrawlStatus: "Succeeded",
    lastRunAt: now,
    table: tableName,
  };
  return {
    ok: true,
    state: {
      ...state,
      tables,
      crawlers: state.crawlers.map((item) => (item.name === crawlerName ? updated : item)),
    },
    notice: `Crawler run succeeded. It added the ${crawler.database}.${tableName} table${curated ? " with the eventHour partition" : ""}.`,
  };
}

/* ---------------------------------------------------------------------- */
/* Amazon Athena                                                          */
/* ---------------------------------------------------------------------- */

export function setAthenaDatabase(state: StreamingAnalyticsState, database: string): SimResult {
  if (!database) {
    return { ok: false, error: "Choose a database." };
  }
  if (!state.databases.some((item) => item.name === database)) {
    return { ok: false, error: `The database ${database} doesn't exist. Run the Glue crawler to create it.` };
  }
  return { ok: true, state: { ...state, athena: { ...state.athena, database } } };
}

export function setAthenaQuery(state: StreamingAnalyticsState, query: string): StreamingAnalyticsState {
  return { ...state, athena: { ...state.athena, queryText: query } };
}

function rowsForWindows(windows: FlinkWindow[]): Array<Record<string, string | number>> {
  return windows.map((window) => ({
    window_start: window.windowStart,
    window_end: window.windowEnd,
    category: window.category,
    event_count: window.eventCount,
    revenue: window.revenue,
    eventhour: window.eventHour,
  }));
}

export function runAthenaQuery(state: StreamingAnalyticsState, rawQuery: string, now: string): SimResult {
  const sql = rawQuery.trim();
  if (!sql) {
    return { ok: false, error: "Enter a SQL query." };
  }
  if (!/^select\b/i.test(sql)) {
    return { ok: false, error: "Only SELECT statements can be run in this lab." };
  }
  if (!state.athena.database) {
    return { ok: false, error: "Choose the shop_analytics database before you run the query." };
  }
  if (!/\bfrom\s+clicks_per_minute\b/i.test(sql)) {
    return {
      ok: false,
      error: `Query the curated table, for example: SELECT * FROM ${TABLE_NAME} WHERE eventhour = '${EVENT_HOUR}'.`,
    };
  }
  if (!findTable(state, state.athena.database, TABLE_NAME)) {
    return {
      ok: false,
      error: `The table ${TABLE_NAME} doesn't exist in ${state.athena.database}. Run the Glue crawler on the curated data source first.`,
    };
  }
  if (!/\bwhere\b/i.test(sql)) {
    return {
      ok: false,
      error: `This query scans every partition. Add WHERE eventhour = '${EVENT_HOUR}' (or a $path filter) to read only the curated partition.`,
    };
  }
  if (!/eventhour/i.test(sql) && !/\$path/i.test(sql)) {
    return {
      ok: false,
      error: `Filter on the eventHour partition, for example WHERE eventhour = '${EVENT_HOUR}', so the Athena scan stays small.`,
    };
  }
  const app = labApp(state);
  const rows = app?.running ? rowsForWindows(app.windows) : [];
  const result: AthenaResult = {
    kind: "manual",
    sql,
    ranAt: now,
    columns: ["window_start", "window_end", "category", "event_count", "revenue", "eventhour"],
    rows,
  };
  return {
    ok: true,
    state: {
      ...state,
      athena: { ...state.athena, queryText: sql, lastResult: result, catalogQueryRan: true },
    },
    notice: `Query succeeded. ${rows.length} row${rows.length === 1 ? "" : "s"} returned from ${TABLE_NAME}.`,
  };
}

export function runSavedAthenaQuery(
  state: StreamingAnalyticsState,
  kind: "aggregate" | "errors",
  now: string,
): SimResult {
  if (kind === "aggregate") {
    if (!findTable(state, state.athena.database, TABLE_NAME)) {
      return { ok: false, error: `The table ${TABLE_NAME} doesn't exist yet. Create and run the Glue crawler first.` };
    }
    const app = labApp(state);
    if (!app || !app.running || app.windows.length === 0) {
      return {
        ok: false,
        error: "The curated table has no window rows yet. Run the Flink application, then run this query again.",
      };
    }
    const rows = rowsForWindows(app.windows)
      .sort((a, b) => String(b.window_start).localeCompare(String(a.window_start)))
      .slice(0, 10)
      .map((row) => ({ window_start: row.window_start, category: row.category, event_count: row.event_count }));
    const result: AthenaResult = {
      kind,
      sql: AGGREGATE_QUERY,
      ranAt: now,
      columns: ["window_start", "category", "event_count"],
      rows,
    };
    return {
      ok: true,
      state: {
        ...state,
        athena: {
          ...state.athena,
          lastResult: result,
          aggregate: { ran: true, result },
        },
      },
      notice: `Aggregate check returned ${rows.length} windows.`,
    };
  }
  const app = labApp(state);
  const late = app?.running ? app.lateCount : 0;
  const malformed = state.delivery?.malformedRecords ?? 0;
  const rows = [
    { status: "late", event_count: late },
    { status: "malformed", event_count: malformed },
  ];
  const result: AthenaResult = {
    kind,
    sql: ERROR_QUERY,
    ranAt: now,
    columns: ["status", "event_count"],
    rows,
  };
  return {
    ok: true,
    state: {
      ...state,
      athena: {
        ...state.athena,
        lastResult: result,
        errors: { ran: true, result },
      },
    },
    notice: `Error check found ${late} late record and ${malformed} malformed record.`,
  };
}

/* ---------------------------------------------------------------------- */
/* Pipeline report, tasks and resources                                   */
/* ---------------------------------------------------------------------- */

export interface PipelineReport {
  deliveredRecords: number;
  malformedRecords: number;
  lateRecords: number;
  hotShardBefore: string;
  hotShardAfter: string;
  hotShardOk: boolean;
  aggregateWindows: number;
  aggregateOk: boolean;
  errorOk: boolean;
  deliveredOk: boolean;
  estimatedCostUsd: number;
  allGreen: boolean;
}

export function estimatedDailyCost(state: StreamingAnalyticsState): number {
  const shards = labStream(state)?.shardCount ?? 0;
  const delivery = state.delivery ? 0.08 : 0;
  const flink = labApp(state)?.running ? 2.4 : 0;
  const athena = (state.athena.catalogQueryRan ? 0.01 : 0) +
    (state.athena.aggregate.ran ? 0.02 : 0) +
    (state.athena.errors.ran ? 0.01 : 0);
  return Math.round((shards * 0.015 * 24 + delivery + flink + athena) * 100) / 100;
}

export function pipelineReport(state: StreamingAnalyticsState): PipelineReport {
  const app = labApp(state);
  const deliveredRecords = state.delivery?.deliveredRecords ?? 0;
  const malformedRecords = state.delivery?.malformedRecords ?? 0;
  const lateRecords = app?.running ? app.lateCount : 0;
  const producer = state.producer;
  const goodKey = GOOD_PARTITION_KEYS.includes(producer.lastKey);
  const hotShardOk =
    producer.runs > 0 &&
    goodKey &&
    !producer.hotShard &&
    (labStream(state)?.shardCount ?? 0) === EXPECTED_SHARDS;
  const aggregateWindows = state.athena.aggregate.result?.rows.length ?? 0;
  const aggregateOk = state.athena.aggregate.ran && aggregateWindows >= MIN_AGGREGATE_WINDOWS;
  const errorOk = state.athena.errors.ran && lateRecords === 1 && malformedRecords === 1;
  const deliveredOk = deliveredRecords > 0;
  return {
    deliveredRecords,
    malformedRecords,
    lateRecords,
    hotShardBefore: producer.hotShardBefore ? "Hot shard reproduced" : "Not reproduced",
    hotShardAfter:
      producer.runs === 0 ? "Not run" : producer.hotShard ? "Hot shard still present" : "No hot shard",
    hotShardOk,
    aggregateWindows,
    aggregateOk,
    errorOk,
    deliveredOk,
    estimatedCostUsd: estimatedDailyCost(state),
    allGreen: deliveredOk && malformedRecords === 1 && lateRecords === 1 && hotShardOk && aggregateOk && errorOk,
  };
}

export function streamingAnalyticsAwsTasks(state: StreamingAnalyticsState): LabTask[] {
  const stream = labStream(state);
  const producer = state.producer;
  const streamDone =
    Boolean(stream) &&
    stream!.shardCount === EXPECTED_SHARDS &&
    producer.runs > 0 &&
    GOOD_PARTITION_KEYS.includes(producer.lastKey) &&
    !producer.hotShard;

  const delivery = labDeliveryStream(state);
  const deliveryBucket = delivery ? findBucket(state, delivery.bucket) : undefined;
  const deliveryConfigDone =
    Boolean(delivery) &&
    delivery!.sourceStream === STREAM_NAME &&
    Boolean(deliveryBucket) &&
    delivery!.transformFunction === TRANSFORM_FUNCTION &&
    trimSlashes(delivery!.prefix) === trimSlashes(RAW_PREFIX) &&
    trimSlashes(delivery!.errorPrefix) === trimSlashes(ERROR_PREFIX) &&
    delivery!.bufferInterval <= 60 &&
    delivery!.bufferSizeMiB >= 1 &&
    delivery!.bufferSizeMiB <= 5 &&
    delivery!.compression === "GZIP" &&
    !delivery!.retryForever;

  const app = labApp(state);
  const appDone =
    Boolean(app) &&
    app!.runtime === "Flink 1.20" &&
    app!.validated &&
    app!.running &&
    app!.windows.length >= MIN_AGGREGATE_WINDOWS &&
    app!.lateCount === 1 &&
    app!.malformedCount === 1;

  const crawler = labCrawler(state);
  const crawlerDone =
    Boolean(crawler) &&
    crawler!.source.includes(`/${CURATED_PREFIX}`) &&
    crawler!.database === DATABASE_NAME &&
    crawler!.runs > 0 &&
    crawler!.lastCrawlStatus === "Succeeded" &&
    Boolean(labTable(state));
  const catalogDone = crawlerDone && state.athena.database === DATABASE_NAME && state.athena.catalogQueryRan;

  const report = pipelineReport(state);
  const verifyDone = state.athena.aggregate.ran && state.athena.errors.ran && report.allGreen;

  return [
    {
      id: "create-stream",
      title: "Create and scale the stream",
      detail: `In Kinesis Data Streams, create the data stream ${STREAM_NAME} with 2 shards (provisioned, or on-demand which starts with 2). Open it and run the data generator (simulated) with the fixed key "all" to see the hot shard, then choose customerId, sessionId or eventId and run it again. Keep the maximum record size between 1 and 10 MiB.`,
      done: streamDone,
      hint: streamDone ? null : streamHint(state),
    },
    {
      id: "route-to-lake",
      title: "Deliver events to the data lake",
      detail: `Create a destination S3 bucket, then a Firehose delivery stream from ${STREAM_NAME}. Use the ${TRANSFORM_FUNCTION} Lambda transform, prefix ${RAW_PREFIX}, error prefix ${ERROR_PREFIX}, a 60-second buffer interval with 1-5 MiB buffer size, GZIP compression and bounded retries. Deliver sample records to check the raw and error objects.`,
      done: deliveryConfigDone,
      hint: deliveryConfigDone ? null : deliveryHint(state),
    },
    {
      id: "process-windows",
      title: "Build the streaming application",
      detail: `Create the Managed Flink application ${APP_NAME} on runtime Flink 1.20. Its Flink SQL must use TUMBLE(TABLE clicks, DESCRIPTOR(event_time), INTERVAL '1' MINUTE), a 30-second event-time watermark, GROUP BY window, output to s3://.../${CURATED_PREFIX}${TABLE_NAME}/ and handle late records. Validate the application, then run it and check the window output.`,
      done: appDone,
      hint: appDone ? null : appHint(state),
    },
    {
      id: "catalog-data",
      title: "Catalog and query",
      detail: `In Glue, add the crawler ${CRAWLER_NAME} with the s3://your-bucket/${CURATED_PREFIX} data source, an IAM role, database ${DATABASE_NAME} and an on-demand schedule. Run it so it creates ${TABLE_NAME} partitioned by eventHour. Then in Athena Query editor, choose ${DATABASE_NAME} and run a SELECT from ${TABLE_NAME} with WHERE eventhour = '${EVENT_HOUR}' (or a $path filter).`,
      done: catalogDone,
      hint: catalogDone ? null : catalogHint(state),
    },
    {
      id: "verify-results",
      title: "Validate the pipeline",
      detail:
        "In Athena, run both saved validation queries: the aggregate check needs at least 3 windows, and the error check expects 1 late and 1 malformed record. Then review the Pipeline report and make sure every check is green.",
      done: verifyDone,
      hint: verifyDone ? null : verifyHint(state),
    },
  ];
}

function streamHint(state: StreamingAnalyticsState): string {
  const stream = labStream(state);
  if (!stream) {
    return `Create the Kinesis data stream ${dyn(STREAM_NAME)} with ${dyn(EXPECTED_SHARDS)} shards.`;
  }
  if (stream.shardCount !== EXPECTED_SHARDS) {
    return `The stream has ${dyn(stream.shardCount)} shard(s). Use ${dyn(EXPECTED_SHARDS)} shards: choose Provisioned with ${dyn(EXPECTED_SHARDS)}, or On-demand.`;
  }
  if (state.producer.runs === 0) {
    return `Open ${dyn(STREAM_NAME)} and run the data generator (simulated). Try the fixed key "all" first to see the hot shard.`;
  }
  if (!GOOD_PARTITION_KEYS.includes(state.producer.lastKey)) {
    return `The partition key "${dyn(state.producer.lastKey)}" puts every record on one shard. Choose customerId, sessionId or eventId and run the producer again.`;
  }
  if (state.producer.hotShard) {
    return "The latest run still shows a hot shard. Choose a high-cardinality key like customerId and run the producer again.";
  }
  return "Run the producer with customerId, sessionId or eventId selected.";
}

function deliveryHint(state: StreamingAnalyticsState): string {
  const delivery = labDeliveryStream(state);
  if (!delivery) {
    return "Create an S3 bucket, then create a Firehose delivery stream in Amazon Data Firehose.";
  }
  if (delivery.sourceStream !== STREAM_NAME || !findStream(state, delivery.sourceStream)) {
    return `Set the delivery stream source to the Kinesis data stream ${dyn(STREAM_NAME)}.`;
  }
  if (!findBucket(state, delivery.bucket)) {
    return "Choose an existing S3 bucket as the delivery destination.";
  }
  if (delivery.transformFunction !== TRANSFORM_FUNCTION) {
    return `Choose the ${dyn(TRANSFORM_FUNCTION)} Lambda transform so JSON is parsed and eventHour is added.`;
  }
  if (trimSlashes(delivery.prefix) !== trimSlashes(RAW_PREFIX)) {
    return `Set the destination prefix to ${dyn(RAW_PREFIX)}.`;
  }
  if (trimSlashes(delivery.errorPrefix) !== trimSlashes(ERROR_PREFIX)) {
    return `Set the error prefix to ${dyn(ERROR_PREFIX)}.`;
  }
  if (delivery.bufferInterval > 60) {
    return "Set the buffer interval to 60 seconds or less so the lab's records arrive promptly.";
  }
  if (delivery.bufferSizeMiB < 1 || delivery.bufferSizeMiB > 5) {
    return "Set the buffer size between 1 MiB and 5 MiB.";
  }
  if (delivery.compression !== "GZIP") {
    return "Turn on GZIP compression for the delivered objects.";
  }
  if (delivery.retryForever) {
    return "Use a bounded retry duration instead of retrying forever.";
  }
  return "Review the delivery stream settings.";
}

function appHint(state: StreamingAnalyticsState): string {
  const app = labApp(state);
  if (!app) {
    return `Create the Managed Flink application ${dyn(APP_NAME)} with runtime Flink 1.20.`;
  }
  if (app.runtime !== "Flink 1.20") {
    return "This lab expects the Flink 1.20 runtime. Create the application again with Flink 1.20.";
  }
  if (!app.validated) {
    return app.validationMessages.length
      ? `Fix the Flink SQL: ${dyn(app.validationMessages[0])}`
      : "Open the application, review the Flink SQL and choose Validate application.";
  }
  if (!app.running) {
    return "Choose Run application to start the windowed aggregation.";
  }
  if (app.windows.length < MIN_AGGREGATE_WINDOWS) {
    return "Run the application until at least 3 window outputs appear.";
  }
  if (app.lateCount !== 1 || app.malformedCount !== 1) {
    return "Keep the late-record side output in the SQL so late events are handled, then validate and run again.";
  }
  return "Validate and run the application again.";
}

function catalogHint(state: StreamingAnalyticsState): string {
  const crawler = labCrawler(state);
  if (!crawler) {
    return `Create the Glue crawler ${dyn(CRAWLER_NAME)} with the s3://your-bucket/${dyn(CURATED_PREFIX)} data source.`;
  }
  if (!crawler.source.includes(`/${CURATED_PREFIX}`)) {
    return `Point the crawler at the curated data, s3://your-bucket/${dyn(CURATED_PREFIX)}, not the raw clicks.`;
  }
  if (crawler.database !== DATABASE_NAME) {
    return `Set the crawler target database to ${dyn(DATABASE_NAME)}.`;
  }
  if (crawler.runs === 0 || crawler.lastCrawlStatus !== "Succeeded") {
    return "Choose Run crawler and wait for the crawl to succeed.";
  }
  if (!labTable(state)) {
    return `The crawler must add the ${dyn(TABLE_NAME)} table partitioned by eventHour.`;
  }
  if (state.athena.database !== DATABASE_NAME) {
    return `In Athena Query editor, choose the ${dyn(DATABASE_NAME)} database.`;
  }
  if (!state.athena.catalogQueryRan) {
    return `Run a SELECT from ${dyn(TABLE_NAME)} with WHERE eventhour = '${dyn(EVENT_HOUR)}' (or a $path filter).`;
  }
  return "Run the Athena query on the curated table.";
}

function verifyHint(state: StreamingAnalyticsState): string {
  const report = pipelineReport(state);
  if (!state.athena.aggregate.ran) {
    return "Run the Aggregate check saved query in Athena.";
  }
  if (!state.athena.errors.ran) {
    return "Run the Error check saved query in Athena.";
  }
  if (!report.deliveredOk) {
    return "The pipeline report shows no delivered records. Run Deliver sample records on the Firehose delivery stream.";
  }
  if (report.malformedRecords !== 1) {
    return "The error check expects 1 malformed record. Use the enrich-clicks transform and deliver sample records again.";
  }
  if (report.lateRecords !== 1) {
    return "The error check expects 1 late record. Keep the late side output in the Flink SQL, then validate and run the application.";
  }
  if (!report.hotShardOk) {
    return "The hot shard check is not green. Use 2 shards with customerId, sessionId or eventId and run the producer again.";
  }
  if (!report.aggregateOk) {
    return `The aggregate check needs at least ${dyn(MIN_AGGREGATE_WINDOWS)} windows. Run the Flink application, then the crawler, then the aggregate query.`;
  }
  return "Review the Pipeline report and make sure every check is green.";
}

export function streamingAnalyticsAwsResources(state: StreamingAnalyticsState): ProjectResource[] {
  const stream = labStream(state);
  const delivery = labDeliveryStream(state);
  const bucket = dataLakeBucket(state);
  const app = labApp(state);
  const crawler = labCrawler(state);
  const table = labTable(state);
  const report = pipelineReport(state);
  return [
    {
      label: "Kinesis stream",
      value: stream
        ? `${stream.name}: ${stream.shardCount} shards, ${stream.capacityMode}, partition key ${state.producer.lastKey}, ${stream.recordSizeMiB} MiB record limit`
        : "Not created",
    },
    {
      label: "Firehose delivery stream",
      value: delivery
        ? `${delivery.name}: ${delivery.sourceStream} to s3://${delivery.bucket}/${delivery.prefix} (${delivery.compression}, errors ${delivery.errorPrefix})`
        : "Not created",
    },
    {
      label: "S3 data lake",
      value: bucket
        ? `s3://${bucket.name}/${RAW_PREFIX} and s3://${bucket.name}/${CURATED_PREFIX}${TABLE_NAME}/`
        : "Not created",
    },
    {
      label: "Flink application",
      value: app
        ? `${app.name}: ${app.runtime}, 1-minute TUMBLE windows, 30-second watermark, ${app.running ? "running" : "stopped"}`
        : "Not created",
    },
    {
      label: "Glue Data Catalog",
      value: table
        ? `${DATABASE_NAME}.${TABLE_NAME} at ${table.location} (partitions: ${table.partitionKeys.join(", ") || "none"})`
        : crawler
          ? `${crawler.database} (crawler ${crawler.name} has not created ${TABLE_NAME})`
          : "Not created",
    },
    {
      label: "Athena validation",
      value: `${report.aggregateWindows} windows, ${report.lateRecords} late, ${report.malformedRecords} malformed, hot shard ${report.hotShardOk ? "fixed" : "not fixed"}, estimated $${report.estimatedCostUsd.toFixed(2)}/day`,
    },
  ];
}