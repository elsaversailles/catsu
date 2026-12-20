import { plainGuideText } from "@/lib/labs/guide-text";
import { describe, expect, it } from "vitest";
import {
  AGGREGATE_QUERY,
  APP_NAME,
  CRAWLER_NAME,
  CURATED_PREFIX,
  DATABASE_NAME,
  DEFAULT_ATHENA_QUERY,
  ERROR_PREFIX,
  ERROR_QUERY,
  EVENT_HOUR,
  MALFORMED_CLICK,
  RAW_PREFIX,
  STREAM_NAME,
  TABLE_NAME,
  TRANSFORM_FUNCTION,
  bucketArn,
  createBucket,
  createCrawler,
  createDeliveryStream,
  createFlinkApplication,
  createFolder,
  createInitialStreamingAnalyticsState,
  createStream,
  defaultFlinkSql,
  deliverSampleRecords,
  findBucket,
  findTable,
  labApp,
  labCrawler,
  labDeliveryStream,
  labStream,
  pipelineReport,
  runAthenaQuery,
  runCrawler,
  runFlinkApplication,
  runProducer,
  runSavedAthenaQuery,
  setAthenaDatabase,
  streamingAnalyticsAwsResources,
  streamingAnalyticsAwsTasks,
  validateFlinkApplication,
  validateFlinkSql,
  type SimResult,
  type StreamingAnalyticsState,
} from "./streaming-analytics-aws-sim";

const NOW = "2026-01-15T10:05:00.000Z";
const BUCKET = "shop-clickstream-lake";
const DELIVERY = "clickstream-delivery";

function ok(result: SimResult): StreamingAnalyticsState {
  if (!result.ok) {
    throw new Error(result.error);
  }
  return result.state;
}

function withStream(state = createInitialStreamingAnalyticsState(), shardCount = 2): StreamingAnalyticsState {
  return ok(
    createStream(
      state,
      { name: STREAM_NAME, capacityMode: "provisioned", shardCount, recordSizeMiB: 1 },
      NOW,
    ),
  );
}

function withBucket(state = createInitialStreamingAnalyticsState()): StreamingAnalyticsState {
  return ok(createBucket(state, { name: BUCKET }, NOW));
}

function withDelivery(state: StreamingAnalyticsState): StreamingAnalyticsState {
  return ok(
    createDeliveryStream(
      state,
      {
        name: DELIVERY,
        sourceStream: STREAM_NAME,
        transformFunction: TRANSFORM_FUNCTION,
        bucket: BUCKET,
        prefix: RAW_PREFIX,
        errorPrefix: ERROR_PREFIX,
        bufferInterval: 60,
        bufferSizeMiB: 5,
        compression: "GZIP",
        retryDuration: 300,
        retryForever: false,
      },
      NOW,
    ),
  );
}

function withFlink(state: StreamingAnalyticsState): StreamingAnalyticsState {
  let next = ok(
    createFlinkApplication(state, { name: APP_NAME, runtime: "Flink 1.20", serviceRole: "ManagedFlinkServiceRole" }, NOW),
  );
  next = ok(validateFlinkApplication(next, APP_NAME, defaultFlinkSql(), NOW));
  return ok(runFlinkApplication(next, APP_NAME, NOW));
}

function withCrawler(state: StreamingAnalyticsState): StreamingAnalyticsState {
  let next = ok(
    createCrawler(
      state,
      {
        name: CRAWLER_NAME,
        source: `s3://${BUCKET}/${CURATED_PREFIX}`,
        role: "AWSGlueServiceRole-click-crawler",
        database: DATABASE_NAME,
        schedule: "on-demand",
      },
      NOW,
    ),
  );
  next = ok(runCrawler(next, CRAWLER_NAME, NOW));
  return ok(setAthenaDatabase(next, DATABASE_NAME));
}

function fullyBuilt(): StreamingAnalyticsState {
  let state = withStream();
  state = ok(runProducer(state, { partitionKey: "all" }, NOW));
  state = ok(runProducer(state, { partitionKey: "customerId" }, NOW));
  state = withBucket(state);
  state = withDelivery(state);
  state = ok(deliverSampleRecords(state, DELIVERY, NOW));
  state = withFlink(state);
  state = withCrawler(state);
  state = ok(runAthenaQuery(state, DEFAULT_ATHENA_QUERY, NOW));
  state = ok(runSavedAthenaQuery(state, "aggregate", NOW));
  state = ok(runSavedAthenaQuery(state, "errors", NOW));
  return state;
}

describe("Kinesis data streams", () => {
  it("creates a provisioned stream with a name, shards and record size", () => {
    const state = withStream();
    expect(labStream(state)).toMatchObject({
      name: STREAM_NAME,
      capacityMode: "provisioned",
      shardCount: 2,
      recordSizeMiB: 1,
    });
    expect(bucketArn("anything")).toBe("arn:aws:s3:::anything");
  });

  it("starts on-demand capacity with two shards", () => {
    const state = ok(
      createStream(
        createInitialStreamingAnalyticsState(),
        { name: STREAM_NAME, capacityMode: "on-demand", shardCount: 8, recordSizeMiB: 2 },
        NOW,
      ),
    );
    expect(labStream(state)).toMatchObject({ capacityMode: "on-demand", shardCount: 2, recordSizeMiB: 2 });
  });

  it("teaches the naming, shard and record-size rules", () => {
    const empty = createInitialStreamingAnalyticsState();
    expect(createStream(empty, { name: " ", capacityMode: "provisioned", shardCount: 2, recordSizeMiB: 1 }, NOW)).toMatchObject({
      ok: false,
    });
    expect(createStream(empty, { name: "bad name", capacityMode: "provisioned", shardCount: 2, recordSizeMiB: 1 }, NOW)).toMatchObject({
      ok: false,
      error: expect.stringContaining("letters, numbers"),
    });
    expect(createStream(empty, { name: STREAM_NAME, capacityMode: "provisioned", shardCount: 0, recordSizeMiB: 1 }, NOW)).toMatchObject({
      ok: false,
      error: expect.stringContaining("between 1 and 500"),
    });
    expect(createStream(empty, { name: STREAM_NAME, capacityMode: "provisioned", shardCount: 2, recordSizeMiB: 11 }, NOW)).toMatchObject({
      ok: false,
      error: expect.stringContaining("between 1 MiB and 10 MiB"),
    });
    const once = withStream();
    expect(createStream(once, { name: STREAM_NAME, capacityMode: "provisioned", shardCount: 2, recordSizeMiB: 1 }, NOW)).toMatchObject({
      ok: false,
      error: expect.stringContaining("already exists"),
    });
  });

  it("shows the hot shard for the fixed key and removes it with customerId", () => {
    let state = withStream();
    state = ok(runProducer(state, { partitionKey: "all" }, NOW));
    expect(state.producer.shardMetrics).toEqual([1190, 10]);
    expect(state.producer.hotShard).toBe(true);
    expect(state.producer.hotShardBefore).toBe(true);
    expect(streamingAnalyticsAwsTasks(state)[0].done).toBe(false);

    state = ok(runProducer(state, { partitionKey: "customerId" }, NOW));
    expect(state.producer.shardMetrics).toEqual([600, 600]);
    expect(state.producer.hotShard).toBe(false);
    expect(state.producer.hotShardAfter).toBe(true);
    expect(streamingAnalyticsAwsTasks(state)[0].done).toBe(true);
  });

  it("spreads records for sessionId and eventId too", () => {
    for (const partitionKey of ["sessionId", "eventId"] as const) {
      let state = withStream();
      state = ok(runProducer(state, { partitionKey }, NOW));
      expect(state.producer.shardMetrics).toEqual([600, 600]);
      expect(streamingAnalyticsAwsTasks(state)[0].done).toBe(true);
    }
  });

  it("needs a producer run and two shards before the task is done", () => {
    const state = withStream();
    expect(streamingAnalyticsAwsTasks(state)[0].done).toBe(false);
    expect(plainGuideText(streamingAnalyticsAwsTasks(state)[0].hint ?? "")).toContain("run the data generator");
    const threeShards = withStream(createInitialStreamingAnalyticsState(), 3);
    const run = ok(runProducer(threeShards, { partitionKey: "all" }, NOW));
    expect(run.producer.shardMetrics).toEqual([1180, 10, 10]);
    expect(streamingAnalyticsAwsTasks(run)[0].done).toBe(false);
  });
});

describe("Amazon S3 data lake", () => {
  it("validates bucket names and creates folders", () => {
    const empty = createInitialStreamingAnalyticsState();
    expect(createBucket(empty, { name: "AB" }, NOW)).toMatchObject({ ok: false });
    expect(createBucket(empty, { name: "clickstream" }, NOW)).toMatchObject({
      ok: false,
      error: expect.stringContaining("already taken"),
    });
    let state = withBucket(empty);
    expect(createBucket(state, { name: BUCKET }, NOW)).toMatchObject({
      ok: false,
      error: expect.stringContaining("already own"),
    });
    state = ok(createFolder(state, BUCKET, "raw/clicks"));
    expect(findBucket(state, BUCKET)?.folders).toContain("raw/clicks");
    expect(createFolder(state, BUCKET, " ")).toMatchObject({ ok: false, error: "Enter a folder name." });
  });
});

describe("Firehose delivery", () => {
  it("requires an existing stream and bucket and validates buffering", () => {
    const empty = createInitialStreamingAnalyticsState();
    const valid = {
      name: DELIVERY,
      sourceStream: STREAM_NAME,
      transformFunction: TRANSFORM_FUNCTION,
      bucket: BUCKET,
      prefix: RAW_PREFIX,
      errorPrefix: ERROR_PREFIX,
      bufferInterval: 60,
      bufferSizeMiB: 5,
      compression: "GZIP",
      retryDuration: 300,
      retryForever: false,
    };
    expect(createDeliveryStream(empty, valid, NOW)).toMatchObject({ ok: false, error: expect.stringContaining("Kinesis") });
    let state = withBucket(withStream());
    expect(createDeliveryStream(state, { ...valid, bufferInterval: 59 }, NOW)).toMatchObject({
      ok: false,
      error: "Buffer interval must be between 60 and 900 seconds.",
    });
    expect(createDeliveryStream(state, { ...valid, bufferSizeMiB: 129 }, NOW)).toMatchObject({
      ok: false,
      error: "Buffer size must be between 1 MiB and 128 MiB.",
    });
    expect(createDeliveryStream(state, { ...valid, transformFunction: "missing" }, NOW)).toMatchObject({
      ok: false,
      error: expect.stringContaining("doesn't exist"),
    });
    state = withDelivery(state);
    expect(labDeliveryStream(state)).toMatchObject({
      sourceStream: STREAM_NAME,
      transformFunction: TRANSFORM_FUNCTION,
      prefix: RAW_PREFIX,
      errorPrefix: ERROR_PREFIX,
      bufferInterval: 60,
      bufferSizeMiB: 5,
      compression: "GZIP",
    });
  });

  it("marks the task done only with the right source, transform, prefixes, buffer and retry", () => {
    const state = withDelivery(withBucket(withStream()));
    expect(streamingAnalyticsAwsTasks(state)[1].done).toBe(true);

    const wrong = ok(
      createDeliveryStream(
        withBucket(withStream()),
        {
          name: "other-delivery",
          sourceStream: STREAM_NAME,
          transformFunction: "",
          bucket: BUCKET,
          prefix: "raw/",
          errorPrefix: "failed/",
          bufferInterval: 300,
          bufferSizeMiB: 8,
          compression: "UNCOMPRESSED",
          retryDuration: 300,
          retryForever: true,
        },
        NOW,
      ),
    );
    expect(streamingAnalyticsAwsTasks(wrong)[1].done).toBe(false);
    const hint = streamingAnalyticsAwsTasks(wrong)[1].hint;
    expect(hint).toContain("transform");
  });

  it("delivers valid records to raw/clicks/ and malformed records to errors/", () => {
    let state = withDelivery(withBucket(withStream()));
    state = ok(deliverSampleRecords(state, DELIVERY, NOW));
    const bucket = findBucket(state, BUCKET);
    expect(state.delivery).toMatchObject({ deliveredRecords: 5, malformedRecords: 1, deliveredObjects: 1 });
    expect(state.delivery?.rawKeys[0]).toContain(RAW_PREFIX);
    expect(state.delivery?.errorKeys[0]).toContain(ERROR_PREFIX);
    expect(bucket?.objects.some((object) => object.key === state.delivery?.rawKeys[0])).toBe(true);
    expect(bucket?.objects.some((object) => object.key === state.delivery?.errorKeys[0] && object.kind === "error")).toBe(true);
    expect(bucket?.objects.find((object) => object.kind === "raw")?.records).toBe(5);
    expect(bucket?.folders).toContain("raw/clicks");
    expect(bucket?.folders).toContain("errors");
  });

  it("delivers without a transform but does not add eventHour or error output", () => {
    let state = withBucket(withStream());
    state = ok(
      createDeliveryStream(
        state,
        {
          name: DELIVERY,
          sourceStream: STREAM_NAME,
          transformFunction: "",
          bucket: BUCKET,
          prefix: RAW_PREFIX,
          errorPrefix: ERROR_PREFIX,
          bufferInterval: 60,
          bufferSizeMiB: 5,
          compression: "GZIP",
          retryDuration: 300,
          retryForever: false,
        },
        NOW,
      ),
    );
    state = ok(deliverSampleRecords(state, DELIVERY, NOW));
    expect(state.delivery).toMatchObject({ deliveredRecords: 6, malformedRecords: 0, errorKeys: [] });
    expect(findBucket(state, BUCKET)?.objects[0].records).toBe(6);
    expect(MALFORMED_CLICK).toContain("evt-broken");
  });
});

describe("Managed Flink application", () => {
  it("validates the required Flink SQL constructs", () => {
    const valid = validateFlinkSql(defaultFlinkSql());
    expect(valid.ok).toBe(true);
    expect(valid.constructs).toMatchObject({
      tumble: true,
      watermark: true,
      windowSeconds: 30,
      groupByWindow: true,
      curatedOutput: true,
      lateHandled: true,
    });

    const missing = validateFlinkSql("SELECT * FROM clicks");
    expect(missing.ok).toBe(false);
    expect(missing.errors.join(" ")).toContain("TUMBLE");
    expect(missing.errors.join(" ")).toContain("WATERMARK");
    expect(missing.errors.join(" ")).toContain("GROUP BY");
    expect(missing.errors.join(" ")).toContain("curated");
  });

  it("requires a 30-second watermark, one-minute window and grouped output", () => {
    const bad = validateFlinkSql(
      `CREATE TABLE clicks (event_time TIMESTAMP(3), WATERMARK FOR event_time AS event_time - INTERVAL '10' SECOND)
       SELECT window_start, COUNT(*) FROM TABLE(TUMBLE(TABLE clicks, DESCRIPTOR(event_time), INTERVAL '5' MINUTE))
       GROUP BY window_start WITH ('path' = 's3://data-lake/curated/clicks_per_minute/')`,
    );
    expect(bad.ok).toBe(false);
    expect(bad.errors.join(" ")).toContain("30 seconds");
    expect(bad.errors.join(" ")).toContain("one-minute");
  });

  it("creates, validates and runs the application, then writes window output", () => {
    let state = withBucket();
    state = ok(
      createFlinkApplication(state, { name: APP_NAME, runtime: "Flink 1.20", serviceRole: "ManagedFlinkServiceRole" }, NOW),
    );
    expect(labApp(state)).toMatchObject({ runtime: "Flink 1.20", validated: false, running: false });
    expect(runFlinkApplication(state, APP_NAME, NOW)).toMatchObject({
      ok: false,
      error: "Validate the application code before you run it.",
    });
    state = ok(validateFlinkApplication(state, APP_NAME, defaultFlinkSql(), NOW));
    expect(labApp(state)?.validated).toBe(true);
    state = ok(runFlinkApplication(state, APP_NAME, NOW));
    const app = labApp(state);
    expect(app).toMatchObject({ running: true, runCount: 1, lateCount: 1, malformedCount: 1 });
    expect(app?.windows).toHaveLength(4);
    expect(app?.windows[0]).toMatchObject({ category: "electronics", eventCount: 12, eventHour: EVENT_HOUR });
    const bucket = findBucket(state, BUCKET);
    expect(bucket?.objects.filter((object) => object.kind === "curated")).toHaveLength(4);
    expect(bucket?.objects.some((object) => object.key.startsWith(`${CURATED_PREFIX}${TABLE_NAME}/`))).toBe(true);
    expect(bucket?.objects.some((object) => object.kind === "late")).toBe(true);
    expect(streamingAnalyticsAwsTasks(state)[2].done).toBe(true);
  });

  it("teaches missing application settings", () => {
    const empty = createInitialStreamingAnalyticsState();
    expect(createFlinkApplication(empty, { name: " ", runtime: "Flink 1.20", serviceRole: "role" }, NOW)).toMatchObject({
      ok: false,
    });
    expect(createFlinkApplication(empty, { name: APP_NAME, runtime: "Flink 1.18", serviceRole: "role" }, NOW)).toMatchObject({
      ok: false,
      error: expect.stringContaining("1.20 or 1.19"),
    });
    expect(createFlinkApplication(empty, { name: APP_NAME, runtime: "Flink 1.20", serviceRole: "" }, NOW)).toMatchObject({
      ok: false,
      error: expect.stringContaining("service role"),
    });
  });

  it("does not mark the task done without late handling", () => {
    let state = withBucket();
    state = ok(
      createFlinkApplication(state, { name: APP_NAME, runtime: "Flink 1.20", serviceRole: "ManagedFlinkServiceRole" }, NOW),
    );
    const noLate = defaultFlinkSql().replace(
      "-- Late records are side-output to s3://data-lake/errors/late/.",
      "-- Records that arrive after the watermark are discarded.",
    );
    state = ok(validateFlinkApplication(state, APP_NAME, noLate, NOW));
    state = ok(runFlinkApplication(state, APP_NAME, NOW));
    expect(labApp(state)?.lateCount).toBe(0);
    expect(streamingAnalyticsAwsTasks(state)[2].done).toBe(false);
    expect(plainGuideText(streamingAnalyticsAwsTasks(state)[2].hint ?? "")).toContain("late-record side output");
  });
});

describe("Glue crawler and Athena", () => {
  it("creates the crawler and database, then discovers the curated table", () => {
    let state = withBucket(withStream());
    expect(
      createCrawler(
        state,
        {
          name: CRAWLER_NAME,
          source: `s3://${BUCKET}/${CURATED_PREFIX}`,
          role: "AWSGlueServiceRole-click-crawler",
          database: "Shop-Analytics",
          schedule: "on-demand",
        },
        NOW,
      ),
    ).toMatchObject({ ok: false, error: expect.stringContaining("lowercase") });
    state = ok(
      createCrawler(
        state,
        {
          name: CRAWLER_NAME,
          source: `s3://${BUCKET}/${CURATED_PREFIX}`,
          role: "AWSGlueServiceRole-click-crawler",
          database: DATABASE_NAME,
          schedule: "on-demand",
        },
        NOW,
      ),
    );
    expect(state.databases.map((database) => database.name)).toContain(DATABASE_NAME);
    state = ok(runCrawler(state, CRAWLER_NAME, NOW));
    expect(labCrawler(state)).toMatchObject({ runs: 1, lastCrawlStatus: "Succeeded", table: TABLE_NAME });
    expect(findTable(state, DATABASE_NAME, TABLE_NAME)).toMatchObject({
      location: `s3://${BUCKET}/${CURATED_PREFIX}`,
      partitionKeys: ["eventHour"],
    });
  });

  it("requires a curated source and a successful Athena query for the task", () => {
    let state = withBucket(withStream());
    state = ok(
      createCrawler(
        state,
        {
          name: CRAWLER_NAME,
          source: `s3://${BUCKET}/${RAW_PREFIX}`,
          role: "AWSGlueServiceRole-click-crawler",
          database: DATABASE_NAME,
          schedule: "on-demand",
        },
        NOW,
      ),
    );
    state = ok(runCrawler(state, CRAWLER_NAME, NOW));
    expect(findTable(state, DATABASE_NAME, TABLE_NAME)).toBeUndefined();
    expect(streamingAnalyticsAwsTasks(state)[3].done).toBe(false);
    expect(plainGuideText(streamingAnalyticsAwsTasks(state)[3].hint ?? "")).toContain("curated data");
  });

  it("teaches Athena database and partition filters", () => {
    let state = withCrawler(withBucket(withStream()));
    expect(setAthenaDatabase(state, "missing")).toMatchObject({ ok: false, error: expect.stringContaining("doesn't exist") });
    expect(runAthenaQuery(state, "DELETE FROM clicks_per_minute", NOW)).toMatchObject({
      ok: false,
      error: "Only SELECT statements can be run in this lab.",
    });
    expect(runAthenaQuery(state, "SELECT * FROM clicks_per_minute", NOW)).toMatchObject({
      ok: false,
      error: expect.stringContaining("scans every partition"),
    });
    expect(
      runAthenaQuery(state, "SELECT * FROM clicks_per_minute WHERE category = 'books'", NOW),
    ).toMatchObject({ ok: false, error: expect.stringContaining("eventHour partition") });
    expect(runAthenaQuery(state, "SELECT * FROM other_table WHERE eventhour = 'x'", NOW)).toMatchObject({
      ok: false,
      error: expect.stringContaining("curated table"),
    });

    state = ok(runAthenaQuery(state, DEFAULT_ATHENA_QUERY, NOW));
    expect(state.athena.catalogQueryRan).toBe(true);
    expect(state.athena.lastResult?.columns).toContain("eventhour");
    expect(streamingAnalyticsAwsTasks(state)[3].done).toBe(true);
  });

  it("runs the aggregate and error validation queries", () => {
    let state = withCrawler(withFlink(withBucket(withStream())));
    state = ok(runAthenaQuery(state, DEFAULT_ATHENA_QUERY, NOW));
    expect(runSavedAthenaQuery(state, "aggregate", NOW)).toMatchObject({ ok: true });
    state = ok(runSavedAthenaQuery(state, "aggregate", NOW));
    expect(state.athena.aggregate.result?.sql).toBe(AGGREGATE_QUERY);
    expect(state.athena.aggregate.result?.rows).toHaveLength(4);
    expect(state.athena.aggregate.result?.columns).toEqual(["window_start", "category", "event_count"]);

    state = ok(runSavedAthenaQuery(state, "errors", NOW));
    expect(state.athena.errors.result?.sql).toBe(ERROR_QUERY);
    expect(state.athena.errors.result?.rows).toEqual([
      { status: "late", event_count: 1 },
      { status: "malformed", event_count: 0 },
    ]);
  });

  it("refuses the aggregate check before the Flink app writes curated rows", () => {
    const state = withCrawler(withBucket(withStream()));
    expect(runSavedAthenaQuery(state, "aggregate", NOW)).toMatchObject({
      ok: false,
      error: expect.stringContaining("no window rows"),
    });
  });
});

describe("pipeline report, tasks and resources", () => {
  it("turns every task done and makes the report all green", () => {
    const state = fullyBuilt();
    const tasks = streamingAnalyticsAwsTasks(state);
    expect(tasks.map((task) => task.id)).toEqual([
      "create-stream",
      "route-to-lake",
      "process-windows",
      "catalog-data",
      "verify-results",
    ]);
    for (const task of tasks) {
      expect(task.done, task.id).toBe(true);
      expect(task.hint).toBeNull();
    }
    const report = pipelineReport(state);
    expect(report).toMatchObject({
      deliveredRecords: 5,
      malformedRecords: 1,
      lateRecords: 1,
      hotShardBefore: "Hot shard reproduced",
      hotShardAfter: "No hot shard",
      hotShardOk: true,
      aggregateWindows: 4,
      aggregateOk: true,
      errorOk: true,
      deliveredOk: true,
      allGreen: true,
    });
    expect(report.estimatedCostUsd).toBeGreaterThan(0);
  });

  it("keeps verify-results open until both saved queries ran", () => {
    let state = fullyBuilt();
    state = { ...state, athena: { ...state.athena, aggregate: { ran: false, result: null } } };
    expect(streamingAnalyticsAwsTasks(state)[4].done).toBe(false);
    expect(plainGuideText(streamingAnalyticsAwsTasks(state)[4].hint ?? "")).toContain("Aggregate check");
  });

  it("lists the six project resources", () => {
    const state = fullyBuilt();
    const resources = streamingAnalyticsAwsResources(state);
    expect(resources).toHaveLength(6);
    const values = Object.fromEntries(resources.map((row) => [row.label, row.value]));
    expect(values["Kinesis stream"]).toContain("2 shards");
    expect(values["Kinesis stream"]).toContain("customerId");
    expect(values["Firehose delivery stream"]).toContain(`s3://${BUCKET}/${RAW_PREFIX}`);
    expect(values["S3 data lake"]).toContain(`${CURATED_PREFIX}${TABLE_NAME}/`);
    expect(values["Flink application"]).toContain("30-second watermark");
    expect(values["Glue Data Catalog"]).toContain(`${DATABASE_NAME}.${TABLE_NAME}`);
    expect(values["Glue Data Catalog"]).toContain("eventHour");
    expect(values["Athena validation"]).toContain("4 windows, 1 late, 1 malformed");
    expect(values["Athena validation"]).toContain("hot shard fixed");
  });

  it("returns not-created resource values before the learner builds anything", () => {
    const resources = streamingAnalyticsAwsResources(createInitialStreamingAnalyticsState());
    expect(resources.map((row) => row.value)).toEqual([
      "Not created",
      "Not created",
      "Not created",
      "Not created",
      "Not created",
      expect.stringContaining("0 windows"),
    ]);
  });
});