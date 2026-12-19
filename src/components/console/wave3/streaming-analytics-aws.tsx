"use client";
/**
 * Lab 13 on AWS: clickstream analytics across Kinesis, Firehose, Managed
 * Flink, S3, Glue and Athena. The simulator lives in
 * streaming-analytics-aws-sim.ts; this file is the Cloudscape UI.
 */
import Alert from "@cloudscape-design/components/alert";
import Box from "@cloudscape-design/components/box";
import Button from "@cloudscape-design/components/button";
import Checkbox from "@cloudscape-design/components/checkbox";
import ColumnLayout from "@cloudscape-design/components/column-layout";
import Container from "@cloudscape-design/components/container";
import ContentLayout from "@cloudscape-design/components/content-layout";
import ExpandableSection from "@cloudscape-design/components/expandable-section";
import Form from "@cloudscape-design/components/form";
import FormField from "@cloudscape-design/components/form-field";
import Header from "@cloudscape-design/components/header";
import Input from "@cloudscape-design/components/input";
import KeyValuePairs from "@cloudscape-design/components/key-value-pairs";
import Select, { type SelectProps } from "@cloudscape-design/components/select";
import SpaceBetween from "@cloudscape-design/components/space-between";
import StatusIndicator from "@cloudscape-design/components/status-indicator";
import Table from "@cloudscape-design/components/table";
import Textarea from "@cloudscape-design/components/textarea";
import Tiles from "@cloudscape-design/components/tiles";
import { useMemo, useState, type FormEvent, type ReactNode } from "react";
import {
  AGGREGATE_QUERY,
  APP_NAME,
  CRAWLER_NAME,
  COMPRESSIONS,
  CURATED_PREFIX,
  DATABASE_NAME,
  DEFAULT_ATHENA_QUERY,
  ERROR_PREFIX,
  ERROR_QUERY,
  EVENT_HOUR,
  GLUE_ROLES,
  GOOD_PARTITION_KEYS,
  LAMBDA_FUNCTIONS,
  PARTITION_KEYS,
  RAW_PREFIX,
  REGION,
  REGION_LABEL,
  RUNTIMES,
  SERVICE_ROLES,
  STREAM_NAME,
  TABLE_NAME,
  TRANSFORM_FUNCTION,
  bucketArn,
  createBucket,
  createCrawler,
  createDeliveryStream,
  createInitialStreamingAnalyticsState,
  createFlinkApplication,
  createFolder,
  createStream,
  defaultFlinkSql,
  deliverSampleRecords,
  deliveryStreamArn,
  findApp,
  findBucket,
  findCrawler,
  findDeliveryStream,
  findStream,
  labTable,
  pipelineReport,
  runAthenaQuery,
  runCrawler,
  runFlinkApplication,
  runProducer,
  runSavedAthenaQuery,
  setAthenaDatabase,
  shardId,
  streamArn,
  streamingAnalyticsAwsResources,
  streamingAnalyticsAwsTasks,
  validateFlinkApplication,
  type AthenaResult,
  type Bucket,
  type Crawler,
  type DeliveryStream,
  type FlinkApp,
  type FlinkWindow,
  type PartitionKey,
  type SimResult,
  type StreamingAnalyticsState,
} from "@/lib/console/wave3/streaming-analytics-aws-sim";
import { AwsConsoleFrame } from "../aws/aws-frame";
import { Crumbs, Details, NOT_IN_LAB, Status } from "../aws/aws-ui";
import type { NavGroup } from "../console-shell";
import { nowIso, useConsole, useLabState, type Flash } from "../kit";

type View =
  | { name: "kinesis-streams" }
  | { name: "kinesis-create" }
  | { name: "kinesis-stream"; stream: string }
  | { name: "firehose-streams" }
  | { name: "firehose-create" }
  | { name: "firehose-stream"; delivery: string }
  | { name: "flink-apps" }
  | { name: "flink-create" }
  | { name: "flink-app"; app: string }
  | { name: "glue-crawlers" }
  | { name: "glue-crawler-create" }
  | { name: "glue-crawler"; crawler: string }
  | { name: "glue-databases" }
  | { name: "glue-tables" }
  | { name: "athena-query" }
  | { name: "s3-buckets" }
  | { name: "s3-create" }
  | { name: "s3-bucket"; bucket: string }
  | { name: "s3-folder"; bucket: string };

type Area = "kinesis" | "firehose" | "flink" | "glue" | "athena" | "s3";

const AREAS: Record<Area, { productLabel: string; navTitle: string; regionLabel: string }> = {
  kinesis: { productLabel: "Amazon Kinesis Data Streams", navTitle: "Amazon Kinesis", regionLabel: REGION_LABEL },
  firehose: { productLabel: "Amazon Data Firehose", navTitle: "Amazon Data Firehose", regionLabel: REGION_LABEL },
  flink: {
    productLabel: "Amazon Managed Service for Apache Flink",
    navTitle: "Amazon Managed Service for Apache Flink",
    regionLabel: REGION_LABEL,
  },
  glue: { productLabel: "AWS Glue", navTitle: "AWS Glue", regionLabel: REGION_LABEL },
  athena: { productLabel: "Amazon Athena", navTitle: "Amazon Athena", regionLabel: REGION_LABEL },
  s3: { productLabel: "Amazon S3", navTitle: "Amazon S3", regionLabel: "Global" },
};

const options = (values: string[]): SelectProps.Option[] => values.map((value) => ({ label: value, value }));
const option = (value: string): SelectProps.Option => ({ label: value, value });
const valueOf = (selected: SelectProps.Option | null): string => selected?.value ?? "";

function EmptyState({ title, text, action }: { title: string; text: string; action?: ReactNode }) {
  return (
    <Box textAlign="center" color="inherit">
      <SpaceBetween size="m">
        <div>
          <Box variant="strong" color="inherit">
            {title}
          </Box>
          <Box variant="p" color="inherit">
            {text}
          </Box>
        </div>
        {action}
      </SpaceBetween>
    </Box>
  );
}

function FormButtons({ onCancel, submitLabel }: { onCancel: () => void; submitLabel: string }) {
  return (
    <SpaceBetween direction="horizontal" size="xs">
      <Button formAction="none" variant="link" onClick={onCancel}>
        Cancel
      </Button>
      <Button variant="primary">{submitLabel}</Button>
    </SpaceBetween>
  );
}

function ResultTable({ result }: { result: AthenaResult }) {
  return (
    <Table
      variant="embedded"
      items={result.rows.map((row, index) => ({ id: `${index}`, ...row }))}
      trackBy="id"
      columnDefinitions={result.columns.map((column, index) => ({
        id: column,
        header: column,
        isRowHeader: index === 0,
        cell: (row: Record<string, string | number>) => String(row[column]),
      }))}
      empty={<EmptyState title="No rows" text="The query succeeded and returned no rows." />}
      ariaLabels={{ tableLabel: `Query results: ${result.kind}` }}
    />
  );
}

export function StreamingAnalyticsAwsConsole() {
  const [sim, setSim] = useLabState<StreamingAnalyticsState>(createInitialStreamingAnalyticsState);
  const state = useConsole<View>(
    { name: "kinesis-streams" },
    {
      entries: {
        kinesis: { name: "kinesis-streams" },
        firehose: { name: "firehose-streams" },
        "managed-flink": { name: "flink-apps" },
        glue: { name: "glue-crawlers" },
        athena: { name: "athena-query" },
        s3: { name: "s3-buckets" },
      },
    },
  );
  const { view, go } = state;
  const tasks = useMemo(() => streamingAnalyticsAwsTasks(sim), [sim]);
  const area = view.name.split("-")[0] as Area;

  const run = (result: SimResult, success?: string, next?: View): string | null => {
    if (!result.ok) {
      return result.error;
    }
    setSim(result.state);
    let message: Flash = success ? { kind: "success", message: success } : null;
    if (result.notice) {
      message = { kind: success ? "success" : "info", message: success ? `${success} ${result.notice}` : result.notice };
    }
    if (next) {
      go(next, message);
    } else {
      state.setFlash(message);
    }
    return null;
  };

  const navGroups: NavGroup[] = {
    kinesis: [
      {
        label: "",
        items: [
          {
            label: "Data streams",
            active: view.name.startsWith("kinesis"),
            onSelect: () => go({ name: "kinesis-streams" }),
          },
          { label: "Data Firehose" },
          { label: "Managed Service for Apache Flink" },
          { label: "Data Analytics" },
        ],
      },
      { label: "Video streams", items: [{ label: "Video streams" }] },
    ],
    firehose: [
      {
        label: "Firehose",
        items: [
          {
            label: "Delivery streams",
            active: view.name.startsWith("firehose"),
            onSelect: () => go({ name: "firehose-streams" }),
          },
          { label: "Direct PUT" },
          { label: "Source settings" },
        ],
      },
      { label: "Monitoring", items: [{ label: "Monitoring" }, { label: "Events" }] },
    ],
    flink: [
      {
        label: "",
        items: [
          {
            label: "Applications",
            active: view.name.startsWith("flink"),
            onSelect: () => go({ name: "flink-apps" }),
          },
          { label: "Studio notebooks" },
          { label: "Streaming applications" },
        ],
      },
      { label: "Settings", items: [{ label: "Service role" }, { label: "Tags" }] },
    ],
    glue: [
      {
        label: "Data Catalog",
        items: [
          { label: "Databases", active: view.name === "glue-databases", onSelect: () => go({ name: "glue-databases" }) },
          { label: "Tables", active: view.name === "glue-tables", onSelect: () => go({ name: "glue-tables" }) },
          { label: "Crawlers", active: view.name.startsWith("glue-crawler"), onSelect: () => go({ name: "glue-crawlers" }) },
          { label: "Connections" },
        ],
      },
      { label: "ETL jobs", items: [{ label: "Jobs" }, { label: "Job runs" }] },
    ],
    athena: [
      {
        label: "",
        items: [
          { label: "Query editor", active: true, onSelect: () => go({ name: "athena-query" }) },
          { label: "Query history" },
          { label: "Saved queries" },
          { label: "Workgroups" },
        ],
      },
      { label: "Data sources", items: [{ label: "Data sources" }, { label: "Data catalogs" }] },
    ],
    s3: [
      {
        label: "Buckets",
        items: [
          {
            label: "General purpose buckets",
            active: view.name.startsWith("s3"),
            onSelect: () => go({ name: "s3-buckets" }),
          },
          { label: "Directory buckets" },
          { label: "Table buckets" },
        ],
      },
      { label: "Access management", items: [{ label: "Access Points" }, { label: "IAM Access Analyzer" }] },
    ],
  }[area];

  const notFound = (what: string, back: View) => (
    <Alert type="error" header={`${what} not found`} action={<Button onClick={() => go(back)}>Go back</Button>}>
      It no longer exists in this simulator.
    </Alert>
  );

  let content: ReactNode;
  switch (view.name) {
    case "kinesis-streams":
      content = (
        <StreamList
          sim={sim}
          onCreate={() => go({ name: "kinesis-create" })}
          onOpen={(stream) => go({ name: "kinesis-stream", stream })}
        />
      );
      break;
    case "kinesis-create":
      content = (
        <CreateStreamView
          onCancel={() => go({ name: "kinesis-streams" })}
          onSubmit={(input) =>
            run(createStream(sim, input, nowIso()), `Data stream ${input.name.trim()} was created successfully.`, {
              name: "kinesis-stream",
              stream: input.name.trim(),
            })
          }
        />
      );
      break;
    case "kinesis-stream": {
      const stream = findStream(sim, view.stream);
      content = stream ? (
        <StreamDetailView
          sim={sim}
          stream={stream}
          onBack={() => go({ name: "kinesis-streams" })}
          onRun={(partitionKey) => run(runProducer(sim, { partitionKey }, nowIso()))}
        />
      ) : (
        notFound("Data stream", { name: "kinesis-streams" })
      );
      break;
    }
    case "firehose-streams":
      content = (
        <DeliveryStreamList
          sim={sim}
          onCreate={() => go({ name: "firehose-create" })}
          onOpen={(delivery) => go({ name: "firehose-stream", delivery })}
        />
      );
      break;
    case "firehose-create":
      content = (
        <CreateDeliveryStreamView
          sim={sim}
          onCancel={() => go({ name: "firehose-streams" })}
          onSubmit={(input) =>
            run(
              createDeliveryStream(sim, input, nowIso()),
              `Delivery stream ${input.name.trim()} was created successfully.`,
              { name: "firehose-stream", delivery: input.name.trim() },
            )
          }
        />
      );
      break;
    case "firehose-stream": {
      const delivery = findDeliveryStream(sim, view.delivery);
      content = delivery ? (
        <DeliveryStreamDetailView
          sim={sim}
          delivery={delivery}
          onBack={() => go({ name: "firehose-streams" })}
          onDeliver={() => run(deliverSampleRecords(sim, delivery.name, nowIso()))}
        />
      ) : (
        notFound("Delivery stream", { name: "firehose-streams" })
      );
      break;
    }
    case "flink-apps":
      content = (
        <FlinkAppList
          sim={sim}
          onCreate={() => go({ name: "flink-create" })}
          onOpen={(app) => go({ name: "flink-app", app })}
        />
      );
      break;
    case "flink-create":
      content = (
        <CreateFlinkAppView
          onCancel={() => go({ name: "flink-apps" })}
          onSubmit={(input) =>
            run(createFlinkApplication(sim, input, nowIso()), `Application ${input.name.trim()} was created.`, {
              name: "flink-app",
              app: input.name.trim(),
            })
          }
        />
      );
      break;
    case "flink-app": {
      const app = findApp(sim, view.app);
      content = app ? (
        <FlinkAppDetailView
          key={app.name}
          app={app}
          onBack={() => go({ name: "flink-apps" })}
          onValidate={(code) => run(validateFlinkApplication(sim, app.name, code, nowIso()))}
          onRun={() => run(runFlinkApplication(sim, app.name, nowIso()))}
        />
      ) : (
        notFound("Application", { name: "flink-apps" })
      );
      break;
    }
    case "glue-crawlers":
      content = (
        <CrawlerList
          sim={sim}
          onCreate={() => go({ name: "glue-crawler-create" })}
          onOpen={(crawler) => go({ name: "glue-crawler", crawler })}
          onRun={(crawler) => run(runCrawler(sim, crawler, nowIso()))}
        />
      );
      break;
    case "glue-crawler-create":
      content = (
        <CreateCrawlerView
          sim={sim}
          onCancel={() => go({ name: "glue-crawlers" })}
          onSubmit={(input) =>
            run(createCrawler(sim, input, nowIso()), `Crawler ${input.name.trim()} was created.`, {
              name: "glue-crawler",
              crawler: input.name.trim(),
            })
          }
        />
      );
      break;
    case "glue-crawler": {
      const crawler = findCrawler(sim, view.crawler);
      content = crawler ? (
        <CrawlerDetailView
          sim={sim}
          crawler={crawler}
          onBack={() => go({ name: "glue-crawlers" })}
          onRun={() => run(runCrawler(sim, crawler.name, nowIso()))}
          onOpenTables={() => go({ name: "glue-tables" })}
        />
      ) : (
        notFound("Crawler", { name: "glue-crawlers" })
      );
      break;
    }
    case "glue-databases":
      content = <DatabaseList sim={sim} />;
      break;
    case "glue-tables":
      content = <TableList sim={sim} />;
      break;
    case "athena-query":
      content = <AthenaQueryView sim={sim} run={run} />;
      break;
    case "s3-buckets":
      content = (
        <BucketList
          sim={sim}
          onCreate={() => go({ name: "s3-create" })}
          onOpen={(bucket) => go({ name: "s3-bucket", bucket })}
        />
      );
      break;
    case "s3-create":
      content = (
        <CreateBucketView
          onCancel={() => go({ name: "s3-buckets" })}
          onSubmit={(name) =>
            run(createBucket(sim, { name }, nowIso()), `Bucket ${name.trim()} was created successfully.`, {
              name: "s3-bucket",
              bucket: name.trim(),
            })
          }
        />
      );
      break;
    case "s3-bucket":
    case "s3-folder": {
      const bucket = findBucket(sim, view.bucket);
      if (!bucket) {
        content = notFound("Bucket", { name: "s3-buckets" });
      } else if (view.name === "s3-folder") {
        content = (
          <CreateFolderView
            bucket={bucket}
            onCancel={() => go({ name: "s3-bucket", bucket: bucket.name })}
            onSubmit={(folder) =>
              run(createFolder(sim, bucket.name, folder), `Folder ${folder.replace(/^\/+|\/+$/g, "")}/ was created.`, {
                name: "s3-bucket",
                bucket: bucket.name,
              })
            }
          />
        );
      } else {
        content = (
          <BucketDetailView
            bucket={bucket}
            onBack={() => go({ name: "s3-buckets" })}
            onCreateFolder={() => go({ name: "s3-folder", bucket: bucket.name })}
          />
        );
      }
      break;
    }
  }

  return (
    <AwsConsoleFrame
      labId="streaming-analytics"
      provider="aws"
      tasks={tasks}
      console={state}
      productLabel={AREAS[area].productLabel}
      navTitle={AREAS[area].navTitle}
      regionLabel={AREAS[area].regionLabel}
      navGroups={navGroups}
      resources={() => streamingAnalyticsAwsResources(sim)}
    >
      {content}
    </AwsConsoleFrame>
  );
}

/* ---------------------------------------------------------------------- */
/* Amazon Kinesis Data Streams                                            */
/* ---------------------------------------------------------------------- */

function StreamList({
  sim,
  onCreate,
  onOpen,
}: {
  sim: StreamingAnalyticsState;
  onCreate: () => void;
  onOpen: (name: string) => void;
}) {
  return (
    <ContentLayout
      breadcrumbs={<Crumbs items={[{ label: "Amazon Kinesis" }, { label: "Data streams" }]} />}
      header={<Header variant="h1">Data streams</Header>}
    >
      <Table
        variant="container"
        items={sim.streams}
        trackBy="name"
        ariaLabels={{ tableLabel: "Kinesis data streams" }}
        header={
          <Header
            variant="h2"
            counter={`(${sim.streams.length})`}
            description="Data streams collect and store streaming data for real-time analytics."
            actions={
              <Button variant="primary" onClick={onCreate}>
                Create data stream
              </Button>
            }
          >
            Data streams
          </Header>
        }
        columnDefinitions={[
          {
            id: "name",
            header: "Name",
            isRowHeader: true,
            cell: (stream) => (
              <Button variant="inline-link" onClick={() => onOpen(stream.name)}>
                {stream.name}
              </Button>
            ),
          },
          { id: "status", header: "Status", cell: () => <Status tone="ok">Active</Status> },
          { id: "capacity", header: "Capacity mode", cell: (stream) => stream.capacityMode },
          { id: "shards", header: "Shards", cell: (stream) => String(stream.shardCount) },
          { id: "created", header: "Creation time", cell: (stream) => stream.createdAt },
        ]}
        empty={
          <EmptyState
            title="No data streams"
            text="Create a data stream to start collecting clickstream events."
            action={<Button onClick={onCreate}>Create data stream</Button>}
          />
        }
      />
    </ContentLayout>
  );
}

function CreateStreamView({
  onCancel,
  onSubmit,
}: {
  onCancel: () => void;
  onSubmit: (input: { name: string; capacityMode: "on-demand" | "provisioned"; shardCount: number; recordSizeMiB: number }) => string | null;
}) {
  const [name, setName] = useState(STREAM_NAME);
  const [capacityMode, setCapacityMode] = useState<"on-demand" | "provisioned">("provisioned");
  const [shardCount, setShardCount] = useState("2");
  const [recordSize, setRecordSize] = useState("1");
  const [error, setError] = useState<string | null>(null);

  function submit(event: FormEvent) {
    event.preventDefault();
    setError(
      onSubmit({
        name,
        capacityMode,
        shardCount: Number(shardCount),
        recordSizeMiB: Number(recordSize),
      }),
    );
  }

  return (
    <ContentLayout
      breadcrumbs={
        <Crumbs
          items={[
            { label: "Amazon Kinesis", onClick: onCancel },
            { label: "Data streams", onClick: onCancel },
            { label: "Create data stream" },
          ]}
        />
      }
      header={
        <Header variant="h1" description="Create a data stream to collect and store streaming data for 24 hours by default.">
          Create data stream
        </Header>
      }
    >
      <form onSubmit={submit} noValidate>
        <Form
          errorText={error}
          actions={<FormButtons onCancel={onCancel} submitLabel="Create data stream" />}
        >
          <SpaceBetween size="l">
            <Container header={<Header variant="h2">Data stream configuration</Header>}>
              <SpaceBetween size="l">
                <FormField
                  label="Data stream name"
                  description="The name must be unique per AWS account and Region. Use clickstream for this lab."
                >
                  <Input value={name} onChange={({ detail }) => setName(detail.value)} autoComplete={false} />
                </FormField>
                <FormField label="Capacity mode">
                  <Tiles
                    value={capacityMode}
                    onChange={({ detail }) => setCapacityMode(detail.value as "on-demand" | "provisioned")}
                    items={[
                      {
                        value: "on-demand",
                        label: "On-demand",
                        description: "Kinesis scales shards automatically. This simulator starts the stream with 2 shards.",
                      },
                      {
                        value: "provisioned",
                        label: "Provisioned",
                        description: "You specify the number of shards and manage capacity yourself.",
                      },
                    ]}
                  />
                </FormField>
                {capacityMode === "provisioned" && (
                  <FormField label="Number of shards" description="Use 2 shards for this lab.">
                    <Input
                      type="number"
                      value={shardCount}
                      onChange={({ detail }) => setShardCount(detail.value)}
                      inputMode="numeric"
                    />
                  </FormField>
                )}
                <FormField label="Maximum record size (MiB)" description="The largest record the producer can send, from 1 to 10 MiB.">
                  <Input
                    type="number"
                    value={recordSize}
                    onChange={({ detail }) => setRecordSize(detail.value)}
                    inputMode="numeric"
                  />
                </FormField>
              </SpaceBetween>
            </Container>
          </SpaceBetween>
        </Form>
      </form>
    </ContentLayout>
  );
}

function StreamDetailView({
  sim,
  stream,
  onBack,
  onRun,
}: {
  sim: StreamingAnalyticsState;
  stream: NonNullable<ReturnType<typeof findStream>>;
  onBack: () => void;
  onRun: (partitionKey: PartitionKey) => string | null;
}) {
  const [partitionKey, setPartitionKey] = useState<PartitionKey>("all");
  const [error, setError] = useState<string | null>(null);
  const producer = sim.producer;
  const total = producer.shardMetrics.reduce((sum, value) => sum + value, 0);
  const metrics = producer.shardMetrics.map((records, index) => ({
    id: shardId(index),
    records,
    share: total ? `${((records / total) * 100).toFixed(1)}%` : "0%",
    hot: producer.hotShard && index === 0,
  }));

  return (
    <ContentLayout
      breadcrumbs={
        <Crumbs
          items={[
            { label: "Amazon Kinesis", onClick: onBack },
            { label: "Data streams", onClick: onBack },
            { label: stream.name },
          ]}
        />
      }
      header={
        <Header
          variant="h1"
          actions={
            <SpaceBetween direction="horizontal" size="xs">
              <Button disabled disabledReason={NOT_IN_LAB}>
                Decrease retention
              </Button>
              <Button disabled disabledReason={NOT_IN_LAB}>
                Delete
              </Button>
            </SpaceBetween>
          }
        >
          {stream.name}
        </Header>
      }
    >
      <SpaceBetween size="l">
        <Container header={<Header variant="h2">Stream details</Header>}>
          <Details
            items={[
              { label: "Data stream ARN", value: streamArn(stream.name) },
              { label: "Status", value: <Status tone="ok">Active</Status> },
              { label: "Capacity mode", value: stream.capacityMode },
              { label: "Number of shards", value: String(stream.shardCount) },
              { label: "Maximum record size", value: `${stream.recordSizeMiB} MiB` },
              { label: "Region", value: `${REGION_LABEL} ${REGION}` },
            ]}
          />
        </Container>
        <Container
          header={
            <Header
              variant="h2"
              description="Sends 1,200 simulated click events. The fixed key 'all' creates a hot shard; customerId, sessionId and eventId spread the load."
            >
              Data generator (simulated)
            </Header>
          }
        >
          <SpaceBetween size="m">
            {error && <Alert type="error">{error}</Alert>}
            <ColumnLayout columns={2}>
              <FormField label="Partition key" description="The producer hashes this value to choose a shard.">
                <Select
                  selectedOption={option(partitionKey)}
                  onChange={({ detail }) => setPartitionKey((detail.selectedOption.value ?? "all") as PartitionKey)}
                  options={options([...PARTITION_KEYS])}
                />
              </FormField>
              <FormField label="Run the producer">
                <Button
                  variant="primary"
                  onClick={() => setError(onRun(partitionKey))}
                >
                  Run producer
                </Button>
              </FormField>
            </ColumnLayout>
            {producer.runs > 0 && (
              <Alert
                type={producer.hotShard ? "warning" : "success"}
                header={producer.hotShard ? "Hot shard detected" : "No hot shard"}
              >
                {producer.hotShard
                  ? `${shardId(0)} received ${producer.shardMetrics[0]?.toLocaleString()} of ${total.toLocaleString()} records. Choose ${GOOD_PARTITION_KEYS.join(", ")} and run the producer again.`
                  : `The ${producer.lastKey} key spread ${total.toLocaleString()} records evenly across ${producer.shardMetrics.length} shards.`}
              </Alert>
            )}
            <Table
              variant="embedded"
              items={metrics}
              trackBy="id"
              ariaLabels={{ tableLabel: "Shard metrics" }}
              header={<Header variant="h3">Incoming records by shard</Header>}
              columnDefinitions={[
                { id: "shard", header: "Shard", isRowHeader: true, cell: (row) => row.id },
                { id: "records", header: "Records", cell: (row) => row.records.toLocaleString() },
                { id: "share", header: "Share of records", cell: (row) => row.share },
                {
                  id: "status",
                  header: "Status",
                  cell: (row) => (row.hot ? <Status tone="error">Hot shard</Status> : <Status tone="ok">Balanced</Status>),
                },
              ]}
              empty={<EmptyState title="No metrics yet" text="Run the producer to see records per shard." />}
            />
          </SpaceBetween>
        </Container>
      </SpaceBetween>
    </ContentLayout>
  );
}

/* ---------------------------------------------------------------------- */
/* Amazon Data Firehose                                                   */
/* ---------------------------------------------------------------------- */

function DeliveryStreamList({
  sim,
  onCreate,
  onOpen,
}: {
  sim: StreamingAnalyticsState;
  onCreate: () => void;
  onOpen: (name: string) => void;
}) {
  return (
    <ContentLayout
      breadcrumbs={<Crumbs items={[{ label: "Amazon Data Firehose" }, { label: "Delivery streams" }]} />}
      header={<Header variant="h1">Delivery streams</Header>}
    >
      <Table
        variant="container"
        items={sim.deliveryStreams}
        trackBy="name"
        ariaLabels={{ tableLabel: "Firehose delivery streams" }}
        header={
          <Header
            variant="h2"
            counter={`(${sim.deliveryStreams.length})`}
            description="Delivery streams load streaming data into Amazon S3 and other destinations."
            actions={
              <Button variant="primary" onClick={onCreate}>
                Create delivery stream
              </Button>
            }
          >
            Delivery streams
          </Header>
        }
        columnDefinitions={[
          {
            id: "name",
            header: "Name",
            isRowHeader: true,
            cell: (delivery) => (
              <Button variant="inline-link" onClick={() => onOpen(delivery.name)}>
                {delivery.name}
              </Button>
            ),
          },
          { id: "status", header: "Status", cell: () => <Status tone="ok">Active</Status> },
          { id: "source", header: "Source", cell: (delivery) => delivery.sourceStream },
          { id: "destination", header: "Destination", cell: (delivery) => `Amazon S3: ${delivery.bucket}` },
          { id: "created", header: "Creation time", cell: (delivery) => delivery.createdAt },
        ]}
        empty={
          <EmptyState
            title="No delivery streams"
            text="Create a delivery stream to load clickstream events into your data lake."
            action={<Button onClick={onCreate}>Create delivery stream</Button>}
          />
        }
      />
    </ContentLayout>
  );
}

function CreateDeliveryStreamView({
  sim,
  onCancel,
  onSubmit,
}: {
  sim: StreamingAnalyticsState;
  onCancel: () => void;
  onSubmit: (input: {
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
  }) => string | null;
}) {
  const [name, setName] = useState("clickstream-delivery");
  const [sourceStream, setSourceStream] = useState(sim.streams[0]?.name ?? "");
  const [transformFunction, setTransformFunction] = useState(TRANSFORM_FUNCTION);
  const [bucket, setBucket] = useState(sim.buckets[0]?.name ?? "");
  const [prefix, setPrefix] = useState(RAW_PREFIX);
  const [errorPrefix, setErrorPrefix] = useState(ERROR_PREFIX);
  const [bufferInterval, setBufferInterval] = useState("60");
  const [bufferSize, setBufferSize] = useState("5");
  const [compression, setCompression] = useState("GZIP");
  const [retryDuration, setRetryDuration] = useState("300");
  const [retryForever, setRetryForever] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function submit(event: FormEvent) {
    event.preventDefault();
    setError(
      onSubmit({
        name,
        sourceStream,
        transformFunction,
        bucket,
        prefix,
        errorPrefix,
        bufferInterval: Number(bufferInterval),
        bufferSizeMiB: Number(bufferSize),
        compression,
        retryDuration: Number(retryDuration),
        retryForever,
      }),
    );
  }

  return (
    <ContentLayout
      breadcrumbs={
        <Crumbs
          items={[
            { label: "Amazon Data Firehose", onClick: onCancel },
            { label: "Delivery streams", onClick: onCancel },
            { label: "Create delivery stream" },
          ]}
        />
      }
      header={<Header variant="h1">Create delivery stream</Header>}
    >
      <form onSubmit={submit} noValidate>
        <Form errorText={error} actions={<FormButtons onCancel={onCancel} submitLabel="Create delivery stream" />}>
          <SpaceBetween size="l">
            <Container header={<Header variant="h2">Source</Header>}>
              <SpaceBetween size="l">
                <FormField label="Delivery stream name" description="The name must be unique in this account and Region.">
                  <Input value={name} onChange={({ detail }) => setName(detail.value)} autoComplete={false} />
                </FormField>
                <FormField label="Source" description="Choose the Kinesis data stream that receives click events.">
                  <Select
                    selectedOption={option("Amazon Kinesis Data Streams")}
                    options={[option("Amazon Kinesis Data Streams")]}
                    disabled
                  />
                </FormField>
                <FormField label="Kinesis data stream">
                  <Select
                    selectedOption={sourceStream ? option(sourceStream) : null}
                    onChange={({ detail }) => setSourceStream(valueOf(detail.selectedOption))}
                    options={sim.streams.map((stream) => ({ label: stream.name, value: stream.name }))}
                    placeholder="Choose a data stream"
                    empty="Create the Kinesis data stream first"
                  />
                </FormField>
              </SpaceBetween>
            </Container>
            <Container
              header={
                <Header
                  variant="h2"
                  description="enrich-clicks parses JSON, adds eventHour, and sends malformed records to the error prefix."
                >
                  Transform and convert records
                </Header>
              }
            >
              <FormField label="Transform source records with AWS Lambda">
                <Select
                  selectedOption={transformFunction ? option(transformFunction) : { label: "None", value: "" }}
                  onChange={({ detail }) => setTransformFunction(valueOf(detail.selectedOption))}
                  options={[
                    { label: "None", value: "" },
                    ...LAMBDA_FUNCTIONS.map((fn) => ({ label: fn.name, value: fn.name, description: fn.runtime })),
                  ]}
                />
              </FormField>
            </Container>
            <Container header={<Header variant="h2">Destination</Header>}>
              <SpaceBetween size="l">
                <FormField label="Destination">
                  <Select selectedOption={option("Amazon S3")} options={[option("Amazon S3")]} disabled />
                </FormField>
                {sim.buckets.length === 0 && (
                  <Alert type="info" header="Create a destination bucket">
                    Open Amazon S3 from the search bar and create a general purpose bucket first.
                  </Alert>
                )}
                <FormField label="S3 bucket">
                  <Select
                    selectedOption={bucket ? option(bucket) : null}
                    onChange={({ detail }) => setBucket(valueOf(detail.selectedOption))}
                    options={sim.buckets.map((item) => ({ label: item.name, value: item.name }))}
                    placeholder="Choose an S3 bucket"
                    empty="No buckets in this account"
                  />
                </FormField>
                <ColumnLayout columns={2}>
                  <FormField label="S3 bucket prefix" description={`Use ${RAW_PREFIX} for raw clicks.`}>
                    <Input value={prefix} onChange={({ detail }) => setPrefix(detail.value)} />
                  </FormField>
                  <FormField label="S3 bucket error prefix" description={`Use ${ERROR_PREFIX} for failed records.`}>
                    <Input value={errorPrefix} onChange={({ detail }) => setErrorPrefix(detail.value)} />
                  </FormField>
                </ColumnLayout>
              </SpaceBetween>
            </Container>
            <Container header={<Header variant="h2">Buffering, compression and retry</Header>}>
              <SpaceBetween size="l">
                <ColumnLayout columns={2}>
                  <FormField label="Buffer interval (seconds)" description="60 to 900 seconds. Use 60 seconds for this lab.">
                    <Input
                      type="number"
                      value={bufferInterval}
                      onChange={({ detail }) => setBufferInterval(detail.value)}
                      inputMode="numeric"
                    />
                  </FormField>
                  <FormField label="Buffer size (MiB)" description="1 to 128 MiB. Use 1 to 5 MiB for this lab.">
                    <Input
                      type="number"
                      value={bufferSize}
                      onChange={({ detail }) => setBufferSize(detail.value)}
                      inputMode="numeric"
                    />
                  </FormField>
                </ColumnLayout>
                <FormField label="Compression">
                  <Select
                    selectedOption={option(compression)}
                    onChange={({ detail }) => setCompression(valueOf(detail.selectedOption))}
                    options={options(COMPRESSIONS)}
                  />
                </FormField>
                <Checkbox checked={retryForever} onChange={({ detail }) => setRetryForever(detail.checked)}>
                  Retry forever (not recommended)
                </Checkbox>
                {!retryForever && (
                  <FormField label="Retry duration (seconds)" description="0 to 7,200 seconds. A bounded retry avoids endless delivery attempts.">
                    <Input
                      type="number"
                      value={retryDuration}
                      onChange={({ detail }) => setRetryDuration(detail.value)}
                      inputMode="numeric"
                    />
                  </FormField>
                )}
              </SpaceBetween>
            </Container>
          </SpaceBetween>
        </Form>
      </form>
    </ContentLayout>
  );
}

function DeliveryStreamDetailView({
  sim,
  delivery,
  onBack,
  onDeliver,
}: {
  sim: StreamingAnalyticsState;
  delivery: DeliveryStream;
  onBack: () => void;
  onDeliver: () => string | null;
}) {
  const [error, setError] = useState<string | null>(null);
  const run = sim.delivery?.streamName === delivery.name ? sim.delivery : null;
  return (
    <ContentLayout
      breadcrumbs={
        <Crumbs
          items={[
            { label: "Amazon Data Firehose", onClick: onBack },
            { label: "Delivery streams", onClick: onBack },
            { label: delivery.name },
          ]}
        />
      }
      header={
        <Header
          variant="h1"
          actions={
            <Button disabled disabledReason={NOT_IN_LAB}>
              Delete
            </Button>
          }
        >
          {delivery.name}
        </Header>
      }
    >
      <SpaceBetween size="l">
        <Container header={<Header variant="h2">Delivery stream details</Header>}>
          <Details
            items={[
              { label: "Delivery stream ARN", value: deliveryStreamArn(delivery.name) },
              { label: "Status", value: <Status tone="ok">Active</Status> },
              { label: "Source", value: `Kinesis data stream ${delivery.sourceStream}` },
              { label: "Transform", value: delivery.transformFunction ?? "None" },
              { label: "Destination", value: `s3://${delivery.bucket}/${delivery.prefix}` },
              { label: "Error output", value: `s3://${delivery.bucket}/${delivery.errorPrefix}` },
              { label: "Buffer hints", value: `${delivery.bufferInterval} seconds or ${delivery.bufferSizeMiB} MiB` },
              { label: "Compression", value: delivery.compression },
              {
                label: "Retry",
                value: delivery.retryForever ? "Retry forever" : `${delivery.retryDuration} seconds`,
              },
            ]}
          />
        </Container>
        <Container
          header={
            <Header
              variant="h2"
              description="Sends 6 sample records: 5 valid click events and 1 malformed record. The transform adds eventHour and routes failures to the error prefix."
              actions={
                <Button variant="primary" onClick={() => setError(onDeliver())}>
                  Deliver sample records
                </Button>
              }
            >
              Delivery test (simulated)
            </Header>
          }
        >
          <SpaceBetween size="m">
            {error && <Alert type="error">{error}</Alert>}
            {!run && <Box color="text-body-secondary">No sample records delivered yet.</Box>}
            {run && (
              <Alert type="success" header="Sample records delivered">
                {run.deliveredRecords} records delivered in {run.deliveredObjects} object. {run.malformedRecords} malformed
                record routed to the error prefix.
              </Alert>
            )}
            {run && (
              <Table
                variant="embedded"
                items={[
                  ...run.rawKeys.map((key) => ({ key, type: "Delivered" })),
                  ...run.errorKeys.map((key) => ({ key, type: "Error output" })),
                ]}
                trackBy="key"
                ariaLabels={{ tableLabel: "Delivered objects" }}
                columnDefinitions={[
                  { id: "key", header: "S3 object", isRowHeader: true, cell: (row) => row.key },
                  { id: "type", header: "Output", cell: (row) => row.type },
                  { id: "bucket", header: "Bucket", cell: () => delivery.bucket },
                ]}
              />
            )}
          </SpaceBetween>
        </Container>
      </SpaceBetween>
    </ContentLayout>
  );
}

/* ---------------------------------------------------------------------- */
/* Amazon Managed Service for Apache Flink                                */
/* ---------------------------------------------------------------------- */

function FlinkAppList({
  sim,
  onCreate,
  onOpen,
}: {
  sim: StreamingAnalyticsState;
  onCreate: () => void;
  onOpen: (name: string) => void;
}) {
  return (
    <ContentLayout
      breadcrumbs={<Crumbs items={[{ label: "Amazon Managed Service for Apache Flink" }, { label: "Applications" }]} />}
      header={<Header variant="h1">Applications</Header>}
    >
      <Table
        variant="container"
        items={sim.apps}
        trackBy="name"
        ariaLabels={{ tableLabel: "Managed Flink applications" }}
        header={
          <Header
            variant="h2"
            counter={`(${sim.apps.length})`}
            description="Managed Service for Apache Flink runs stateful stream processing applications."
            actions={
              <Button variant="primary" onClick={onCreate}>
                Create application
              </Button>
            }
          >
            Applications
          </Header>
        }
        columnDefinitions={[
          {
            id: "name",
            header: "Application name",
            isRowHeader: true,
            cell: (app) => (
              <Button variant="inline-link" onClick={() => onOpen(app.name)}>
                {app.name}
              </Button>
            ),
          },
          {
            id: "status",
            header: "Status",
            cell: (app) => <Status tone={app.running ? "ok" : "neutral"}>{app.running ? "Running" : "Ready"}</Status>,
          },
          { id: "runtime", header: "Runtime", cell: (app) => app.runtime },
          { id: "version", header: "Version", cell: (app) => `1.${app.runCount}` },
          { id: "created", header: "Creation time", cell: (app) => app.createdAt },
        ]}
        empty={
          <EmptyState
            title="No applications"
            text="Create a Managed Flink application to aggregate clickstream events in time windows."
            action={<Button onClick={onCreate}>Create application</Button>}
          />
        }
      />
    </ContentLayout>
  );
}

function CreateFlinkAppView({
  onCancel,
  onSubmit,
}: {
  onCancel: () => void;
  onSubmit: (input: { name: string; runtime: string; serviceRole: string }) => string | null;
}) {
  const [name, setName] = useState(APP_NAME);
  const [runtime, setRuntime] = useState("Flink 1.20");
  const [serviceRole, setServiceRole] = useState(SERVICE_ROLES[0]);
  const [error, setError] = useState<string | null>(null);

  function submit(event: FormEvent) {
    event.preventDefault();
    setError(onSubmit({ name, runtime, serviceRole }));
  }

  return (
    <ContentLayout
      breadcrumbs={
        <Crumbs
          items={[
            { label: "Amazon Managed Service for Apache Flink", onClick: onCancel },
            { label: "Applications", onClick: onCancel },
            { label: "Create application" },
          ]}
        />
      }
      header={<Header variant="h1">Create application</Header>}
    >
      <form onSubmit={submit} noValidate>
        <Form errorText={error} actions={<FormButtons onCancel={onCancel} submitLabel="Create application" />}>
          <Container header={<Header variant="h2">Application configuration</Header>}>
            <SpaceBetween size="l">
              <FormField label="Application name" description={`Use ${APP_NAME} for this lab.`}>
                <Input value={name} onChange={({ detail }) => setName(detail.value)} autoComplete={false} />
              </FormField>
              <FormField label="Runtime" description="Flink 1.20 is required for this lab.">
                <Select
                  selectedOption={option(runtime)}
                  onChange={({ detail }) => setRuntime(valueOf(detail.selectedOption))}
                  options={options(RUNTIMES)}
                />
              </FormField>
              <FormField
                label="Service role"
                description="The role lets the application read Kinesis and write to Amazon S3."
              >
                <Select
                  selectedOption={option(serviceRole)}
                  onChange={({ detail }) => setServiceRole(valueOf(detail.selectedOption))}
                  options={options(SERVICE_ROLES)}
                />
              </FormField>
            </SpaceBetween>
          </Container>
        </Form>
      </form>
    </ContentLayout>
  );
}

function FlinkAppDetailView({
  app,
  onBack,
  onValidate,
  onRun,
}: {
  app: FlinkApp;
  onBack: () => void;
  onValidate: (code: string) => string | null;
  onRun: () => string | null;
}) {
  const [code, setCode] = useState(app.code || defaultFlinkSql());
  const [error, setError] = useState<string | null>(null);
  return (
    <ContentLayout
      breadcrumbs={
        <Crumbs
          items={[
            { label: "Amazon Managed Service for Apache Flink", onClick: onBack },
            { label: "Applications", onClick: onBack },
            { label: app.name },
          ]}
        />
      }
      header={
        <Header
          variant="h1"
          actions={
            <Button disabled disabledReason={NOT_IN_LAB}>
              Stop application
            </Button>
          }
        >
          {app.name}
        </Header>
      }
    >
      <SpaceBetween size="l">
        <Container header={<Header variant="h2">Application details</Header>}>
          <Details
            items={[
              { label: "Application name", value: app.name },
              {
                label: "Status",
                value: <Status tone={app.running ? "ok" : "neutral"}>{app.running ? "Running" : "Ready"}</Status>,
              },
              { label: "Runtime", value: app.runtime },
              { label: "Service role", value: app.serviceRole },
              { label: "Application version", value: `1.${app.runCount}` },
              { label: "Started", value: app.startedAt ?? "Not started" },
            ]}
          />
        </Container>
        <Container
          header={
            <Header
              variant="h2"
              description="The SQL reads clicks, builds one-minute windows, writes clicks_per_minute to curated/ and side-outputs late records."
            >
              Application code
            </Header>
          }
        >
          <SpaceBetween size="m">
            {error && <Alert type="error">{error}</Alert>}
            <FormField label="Flink SQL" stretch>
              <Textarea value={code} onChange={({ detail }) => setCode(detail.value)} rows={22} spellcheck={false} />
            </FormField>
            <SpaceBetween direction="horizontal" size="xs">
              <Button variant="primary" onClick={() => setError(onValidate(code))}>
                Validate application
              </Button>
              <Button onClick={() => setError(onRun())} disabled={!app.validated}>
                Run application
              </Button>
            </SpaceBetween>
            {app.validationMessages.length > 0 && (
              <Alert type="error" header="Application code has validation errors">
                <ul>
                  {app.validationMessages.map((message) => (
                    <li key={message}>{message}</li>
                  ))}
                </ul>
              </Alert>
            )}
            {app.validated && (
              <Alert type="success" header="Application code validated">
                TUMBLE window, 30-second event-time watermark, grouped windows and curated output are present. Late-record
                handling: {/late/i.test(app.code) ? "configured" : "missing"}.
              </Alert>
            )}
          </SpaceBetween>
        </Container>
        {app.running && (
          <Container
            header={
              <Header
                variant="h2"
                description={`${app.lateCount} late record and ${app.malformedCount} malformed record in this run.`}
              >
                Window outputs
              </Header>
            }
          >
            <SpaceBetween size="m">
              <KeyValuePairs
                columns={3}
                items={[
                  { label: "Windows emitted", value: String(app.windows.length) },
                  { label: "Late records", value: String(app.lateCount) },
                  { label: "Malformed records", value: String(app.malformedCount) },
                ]}
              />
              <WindowTable windows={app.windows} />
            </SpaceBetween>
          </Container>
        )}
      </SpaceBetween>
    </ContentLayout>
  );
}

function WindowTable({ windows }: { windows: FlinkWindow[] }) {
  return (
    <Table
      variant="embedded"
      items={windows}
      trackBy="windowStart"
      ariaLabels={{ tableLabel: "Window outputs" }}
      columnDefinitions={[
        { id: "start", header: "window_start", isRowHeader: true, cell: (window) => window.windowStart },
        { id: "end", header: "window_end", cell: (window) => window.windowEnd },
        { id: "category", header: "category", cell: (window) => window.category },
        { id: "count", header: "event_count", cell: (window) => String(window.eventCount) },
        { id: "revenue", header: "revenue", cell: (window) => window.revenue.toFixed(2) },
        { id: "hour", header: "eventHour", cell: (window) => window.eventHour },
      ]}
    />
  );
}

/* ---------------------------------------------------------------------- */
/* AWS Glue                                                               */
/* ---------------------------------------------------------------------- */

function CrawlerList({
  sim,
  onCreate,
  onOpen,
  onRun,
}: {
  sim: StreamingAnalyticsState;
  onCreate: () => void;
  onOpen: (name: string) => void;
  onRun: (name: string) => string | null;
}) {
  const [selected, setSelected] = useState<Crawler | null>(null);
  const [error, setError] = useState<string | null>(null);
  return (
    <ContentLayout
      breadcrumbs={<Crumbs items={[{ label: "AWS Glue" }, { label: "Crawlers" }]} />}
      header={<Header variant="h1">Crawlers</Header>}
    >
      <SpaceBetween size="m">
        {error && <Alert type="error">{error}</Alert>}
        <Table
          variant="container"
          items={sim.crawlers}
          trackBy="name"
          selectionType="single"
          selectedItems={selected ? sim.crawlers.filter((crawler) => crawler.name === selected.name) : []}
          onSelectionChange={({ detail }) => setSelected(detail.selectedItems[0] ?? null)}
          ariaLabels={{
            tableLabel: "Glue crawlers",
            selectionGroupLabel: "Crawler selection",
            itemSelectionLabel: (_, crawler) => `Select ${crawler.name}`,
          }}
          header={
            <Header
              variant="h2"
              counter={`(${sim.crawlers.length})`}
              description="Crawlers scan data stores and populate the Glue Data Catalog."
              actions={
                <SpaceBetween direction="horizontal" size="xs">
                  <Button
                    disabled={!selected}
                    disabledReason={selected ? undefined : "Select a crawler"}
                    onClick={() => selected && setError(onRun(selected.name))}
                  >
                    Run crawler
                  </Button>
                  <Button variant="primary" onClick={onCreate}>
                    Add crawler
                  </Button>
                </SpaceBetween>
              }
            >
              Crawlers
            </Header>
          }
          columnDefinitions={[
            {
              id: "name",
              header: "Name",
              isRowHeader: true,
              cell: (crawler) => (
                <Button variant="inline-link" onClick={() => onOpen(crawler.name)}>
                  {crawler.name}
                </Button>
              ),
            },
            {
              id: "status",
              header: "Status",
              cell: (crawler) => (
                <Status tone={crawler.lastCrawlStatus === "Succeeded" ? "ok" : "neutral"}>
                  {crawler.lastCrawlStatus === "Succeeded" ? "Completed" : crawler.status}
                </Status>
              ),
            },
            { id: "database", header: "Database", cell: (crawler) => crawler.database },
            { id: "schedule", header: "Schedule", cell: () => "On demand" },
            { id: "source", header: "Data source", cell: (crawler) => crawler.source },
          ]}
          empty={
            <EmptyState
              title="No crawlers"
              text="Add a crawler to discover the curated table and its eventHour partition."
              action={<Button onClick={onCreate}>Add crawler</Button>}
            />
          }
        />
      </SpaceBetween>
    </ContentLayout>
  );
}

function CreateCrawlerView({
  sim,
  onCancel,
  onSubmit,
}: {
  sim: StreamingAnalyticsState;
  onCancel: () => void;
  onSubmit: (input: { name: string; source: string; role: string; database: string; schedule: string }) => string | null;
}) {
  const sources = sim.buckets.flatMap((bucket) => [
    `s3://${bucket.name}/${CURATED_PREFIX}`,
    `s3://${bucket.name}/${RAW_PREFIX}`,
  ]);
  const [name, setName] = useState(CRAWLER_NAME);
  const [source, setSource] = useState(sources[0] ?? "");
  const [role, setRole] = useState(GLUE_ROLES[0]);
  const [database, setDatabase] = useState(DATABASE_NAME);
  const [schedule, setSchedule] = useState("on-demand");
  const [error, setError] = useState<string | null>(null);

  function submit(event: FormEvent) {
    event.preventDefault();
    setError(onSubmit({ name, source, role, database, schedule }));
  }

  return (
    <ContentLayout
      breadcrumbs={
        <Crumbs
          items={[
            { label: "AWS Glue", onClick: onCancel },
            { label: "Crawlers", onClick: onCancel },
            { label: "Add crawler" },
          ]}
        />
      }
      header={<Header variant="h1">Add crawler</Header>}
    >
      <form onSubmit={submit} noValidate>
        <Form errorText={error} actions={<FormButtons onCancel={onCancel} submitLabel="Create crawler" />}>
          <SpaceBetween size="l">
            {sim.buckets.length === 0 && (
              <Alert type="info" header="Create the data lake bucket first">
                The crawler needs an S3 data source. Create a bucket in Amazon S3 and deliver or write curated data to it.
              </Alert>
            )}
            <Container header={<Header variant="h2">Crawler properties</Header>}>
              <SpaceBetween size="l">
                <FormField label="Crawler name" description={`Use ${CRAWLER_NAME} for this lab.`}>
                  <Input value={name} onChange={({ detail }) => setName(detail.value)} autoComplete={false} />
                </FormField>
                <FormField label="IAM role" description="The role lets Glue read the data source and write to the Data Catalog.">
                  <Select
                    selectedOption={option(role)}
                    onChange={({ detail }) => setRole(valueOf(detail.selectedOption))}
                    options={options(GLUE_ROLES)}
                  />
                </FormField>
              </SpaceBetween>
            </Container>
            <Container header={<Header variant="h2">Data source</Header>}>
              <FormField label="S3 data source" description={`Choose the curated aggregates, s3://bucket/${CURATED_PREFIX}.`}>
                <Select
                  selectedOption={source ? option(source) : null}
                  onChange={({ detail }) => setSource(valueOf(detail.selectedOption))}
                  options={options(sources)}
                  placeholder="Choose an S3 data source"
                  empty="Create an S3 bucket first"
                />
              </FormField>
            </Container>
            <Container header={<Header variant="h2">Output and schedule</Header>}>
              <SpaceBetween size="l">
                <FormField label="Database" description={`Use ${DATABASE_NAME}. The crawler creates it if it doesn't exist.`}>
                  <Input value={database} onChange={({ detail }) => setDatabase(detail.value)} autoComplete={false} />
                </FormField>
                <FormField label="Schedule">
                  <Select
                    selectedOption={{ label: "Run on demand", value: "on-demand" }}
                    onChange={({ detail }) => setSchedule(valueOf(detail.selectedOption))}
                    options={[{ label: "Run on demand", value: "on-demand" }]}
                  />
                </FormField>
              </SpaceBetween>
            </Container>
          </SpaceBetween>
        </Form>
      </form>
    </ContentLayout>
  );
}

function CrawlerDetailView({
  sim,
  crawler,
  onBack,
  onRun,
  onOpenTables,
}: {
  sim: StreamingAnalyticsState;
  crawler: Crawler;
  onBack: () => void;
  onRun: () => string | null;
  onOpenTables: () => void;
}) {
  const [error, setError] = useState<string | null>(null);
  const table = crawler.table ? labTable(sim) : undefined;
  return (
    <ContentLayout
      breadcrumbs={
        <Crumbs
          items={[
            { label: "AWS Glue", onClick: onBack },
            { label: "Crawlers", onClick: onBack },
            { label: crawler.name },
          ]}
        />
      }
      header={
        <Header
          variant="h1"
          actions={
            <Button variant="primary" onClick={() => setError(onRun())}>
              Run crawler
            </Button>
          }
        >
          {crawler.name}
        </Header>
      }
    >
      <SpaceBetween size="l">
        {error && <Alert type="error">{error}</Alert>}
        <Container header={<Header variant="h2">Crawler details</Header>}>
          <Details
            items={[
              { label: "Name", value: crawler.name },
              { label: "Data source", value: crawler.source },
              { label: "IAM role", value: crawler.role },
              { label: "Database", value: crawler.database },
              { label: "Schedule", value: "On demand" },
              { label: "Runs", value: String(crawler.runs) },
              {
                label: "Last crawl status",
                value: crawler.lastCrawlStatus ? (
                  <Status tone="ok">{crawler.lastCrawlStatus}</Status>
                ) : (
                  "Not run"
                ),
              },
              { label: "Last run", value: crawler.lastRunAt ?? "Not run" },
            ]}
          />
        </Container>
        {crawler.lastCrawlStatus === "Succeeded" && (
          <Alert
            type="success"
            header="Crawl completed"
            action={<Button onClick={onOpenTables}>View tables</Button>}
          >
            The crawler added {crawler.database}.{crawler.table}
            {crawler.table === TABLE_NAME ? " with partition key eventHour." : "."}
          </Alert>
        )}
        {table && (
          <Container header={<Header variant="h2">Discovered table</Header>}>
            <Details
              columns={2}
              items={[
                { label: "Table", value: table.name },
                { label: "Database", value: table.database },
                { label: "Location", value: table.location },
                { label: "Partition keys", value: table.partitionKeys.join(", ") || "None" },
                { label: "Columns", value: table.columns.map((column) => `${column.name} (${column.type})`).join(", ") },
              ]}
            />
          </Container>
        )}
      </SpaceBetween>
    </ContentLayout>
  );
}

function DatabaseList({ sim }: { sim: StreamingAnalyticsState }) {
  return (
    <ContentLayout
      breadcrumbs={<Crumbs items={[{ label: "AWS Glue" }, { label: "Data Catalog" }, { label: "Databases" }]} />}
      header={<Header variant="h1">Databases</Header>}
    >
      <Table
        variant="container"
        items={sim.databases}
        trackBy="name"
        ariaLabels={{ tableLabel: "Glue databases" }}
        header={<Header variant="h2" counter={`(${sim.databases.length})`}>Databases</Header>}
        columnDefinitions={[
          { id: "name", header: "Name", isRowHeader: true, cell: (database) => database.name },
          { id: "tables", header: "Tables", cell: (database) => String(sim.tables.filter((table) => table.database === database.name).length) },
          { id: "created", header: "Creation time", cell: (database) => database.createdAt },
        ]}
        empty={<EmptyState title="No databases" text="Create and run a crawler to create the Glue database." />}
      />
    </ContentLayout>
  );
}

function TableList({ sim }: { sim: StreamingAnalyticsState }) {
  return (
    <ContentLayout
      breadcrumbs={<Crumbs items={[{ label: "AWS Glue" }, { label: "Data Catalog" }, { label: "Tables" }]} />}
      header={<Header variant="h1">Tables</Header>}
    >
      <Table
        variant="container"
        items={sim.tables}
        trackBy="name"
        ariaLabels={{ tableLabel: "Glue tables" }}
        header={<Header variant="h2" counter={`(${sim.tables.length})`}>Tables</Header>}
        columnDefinitions={[
          { id: "name", header: "Table name", isRowHeader: true, cell: (table) => table.name },
          { id: "database", header: "Database", cell: (table) => table.database },
          { id: "location", header: "Location", cell: (table) => table.location },
          { id: "partitions", header: "Partition keys", cell: (table) => table.partitionKeys.join(", ") || "None" },
        ]}
        empty={<EmptyState title="No tables" text="Run the crawler on the curated data source to add clicks_per_minute." />}
      />
    </ContentLayout>
  );
}

/* ---------------------------------------------------------------------- */
/* Amazon Athena                                                          */
/* ---------------------------------------------------------------------- */

function AthenaQueryView({
  sim,
  run,
}: {
  sim: StreamingAnalyticsState;
  run: (result: SimResult, success?: string, next?: View) => string | null;
}) {
  const [query, setQuery] = useState(sim.athena.queryText || DEFAULT_ATHENA_QUERY);
  const [error, setError] = useState<string | null>(null);
  const databases = sim.databases.map((database) => database.name);
  const selectedDatabase = sim.athena.database;
  const report = pipelineReport(sim);

  // Keep the editor's query in sync when a saved query is run.
  return (
    <ContentLayout
      breadcrumbs={<Crumbs items={[{ label: "Amazon Athena" }, { label: "Query editor" }]} />}
      header={<Header variant="h1">Query editor</Header>}
    >
      <ColumnLayout columns={2} variant="text-grid">
        <SpaceBetween size="l">
          <Container header={<Header variant="h2">Query settings</Header>}>
            <SpaceBetween size="l">
              <FormField label="Database" description="Choose the Glue database created by the crawler.">
                <Select
                  selectedOption={selectedDatabase ? option(selectedDatabase) : null}
                  onChange={({ detail }) => {
                    const name = valueOf(detail.selectedOption);
                    const result = setAthenaDatabase(sim, name);
                    if (result.ok) {
                      run({ ok: true, state: result.state });
                    } else {
                      setError(result.error);
                    }
                  }}
                  options={options(databases)}
                  placeholder="Select a database"
                  empty="Run the Glue crawler first"
                />
              </FormField>
              <FormField label="Workgroup">
                <Select selectedOption={option("primary")} options={[option("primary")]} disabled />
              </FormField>
            </SpaceBetween>
          </Container>
          <Container
            header={
              <Header
                variant="h2"
                actions={
                  <Button
                    onClick={() => {
                      setQuery(DEFAULT_ATHENA_QUERY);
                      setError(null);
                    }}
                  >
                    New query
                  </Button>
                }
              >
                Query 1
              </Header>
            }
          >
            <SpaceBetween size="m">
              {error && <Alert type="error">{error}</Alert>}
              <FormField
                label="New query"
                description={`Default: SELECT ... FROM ${TABLE_NAME} WHERE eventhour = '${EVENT_HOUR}'. Add an eventHour or $path filter to limit the scan.`}
                stretch
              >
                <Textarea value={query} onChange={({ detail }) => setQuery(detail.value)} rows={8} spellcheck={false} />
              </FormField>
              <SpaceBetween direction="horizontal" size="xs">
                <Button variant="primary" onClick={() => setError(run(runAthenaQuery(sim, query, nowIso())))}>
                  Run query
                </Button>
              </SpaceBetween>
            </SpaceBetween>
          </Container>
          {sim.athena.lastResult && (
            <Container
              header={
                <Header
                  variant="h2"
                  description={`${sim.athena.lastResult.rows.length} rows returned. Query type: ${sim.athena.lastResult.kind}.`}
                >
                  Query results
                </Header>
              }
            >
              <ResultTable result={sim.athena.lastResult} />
            </Container>
          )}
        </SpaceBetween>
        <SpaceBetween size="l">
          <Container header={<Header variant="h2">Validation queries</Header>}>
            <SpaceBetween size="m">
              <ExpandableSection headerText="Aggregate check" defaultExpanded>
                <SpaceBetween size="s">
                  <Box variant="code">{AGGREGATE_QUERY}</Box>
                  <Button onClick={() => setError(run(runSavedAthenaQuery(sim, "aggregate", nowIso())))}>
                    Run aggregate check
                  </Button>
                  {sim.athena.aggregate.result && (
                    <ResultTable result={sim.athena.aggregate.result} />
                  )}
                  {sim.athena.aggregate.ran && (
                    <StatusIndicator type={report.aggregateOk ? "success" : "error"}>
                      {sim.athena.aggregate.result?.rows.length ?? 0} windows returned. Expected at least 3.
                    </StatusIndicator>
                  )}
                </SpaceBetween>
              </ExpandableSection>
              <ExpandableSection headerText="Error check">
                <SpaceBetween size="s">
                  <Box variant="code">{ERROR_QUERY}</Box>
                  <Button onClick={() => setError(run(runSavedAthenaQuery(sim, "errors", nowIso())))}>
                    Run error check
                  </Button>
                  {sim.athena.errors.result && <ResultTable result={sim.athena.errors.result} />}
                  {sim.athena.errors.ran && (
                    <StatusIndicator type={report.errorOk ? "success" : "error"}>
                      Expected 1 late and 1 malformed record.
                    </StatusIndicator>
                  )}
                </SpaceBetween>
              </ExpandableSection>
            </SpaceBetween>
          </Container>
          <Container header={<Header variant="h2">Pipeline report</Header>}>
            <SpaceBetween size="m">
              {report.allGreen ? (
                <Alert type="success" header="All checks passed">
                  The curated data is queryable, late and malformed records are accounted for, and the hot shard is fixed.
                </Alert>
              ) : (
                <Alert type="warning" header="Pipeline report needs attention">
                  Run the missing steps, then run both validation queries again.
                </Alert>
              )}
              <Table
                variant="embedded"
                items={[
                  {
                    check: "Delivered records",
                    value: String(report.deliveredRecords),
                    ok: report.deliveredOk,
                    status: report.deliveredOk ? "Delivered" : "No delivery run",
                  },
                  {
                    check: "Malformed records",
                    value: String(report.malformedRecords),
                    ok: report.malformedRecords === 1,
                    status: report.malformedRecords === 1 ? "Expected" : "Expected 1",
                  },
                  {
                    check: "Late records",
                    value: String(report.lateRecords),
                    ok: report.lateRecords === 1,
                    status: report.lateRecords === 1 ? "Expected" : "Expected 1",
                  },
                  {
                    check: "Hot shard before",
                    value: report.hotShardBefore,
                    ok: true,
                    status: "Observed",
                  },
                  {
                    check: "Hot shard after",
                    value: report.hotShardAfter,
                    ok: report.hotShardOk,
                    status: report.hotShardOk ? "Fixed" : "Not fixed",
                  },
                  {
                    check: "Aggregate windows",
                    value: String(report.aggregateWindows),
                    ok: report.aggregateOk,
                    status: report.aggregateOk ? "At least 3" : "Run aggregate check",
                  },
                  {
                    check: "Error check",
                    value: `${report.lateRecords} late, ${report.malformedRecords} malformed`,
                    ok: report.errorOk,
                    status: report.errorOk ? "Expected counts" : "Run error check",
                  },
                  {
                    check: "Estimated cost (simulated)",
                    value: `$${report.estimatedCostUsd.toFixed(2)}/day`,
                    ok: true,
                    status: "Estimate",
                  },
                ]}
                trackBy="check"
                ariaLabels={{ tableLabel: "Pipeline report" }}
                columnDefinitions={[
                  { id: "check", header: "Check", isRowHeader: true, cell: (row) => row.check },
                  { id: "value", header: "Value", cell: (row) => row.value },
                  {
                    id: "status",
                    header: "Status",
                    cell: (row) => <StatusIndicator type={row.ok ? "success" : "error"}>{row.status}</StatusIndicator>,
                  },
                ]}
              />
            </SpaceBetween>
          </Container>
        </SpaceBetween>
      </ColumnLayout>
    </ContentLayout>
  );
}

/* ---------------------------------------------------------------------- */
/* Amazon S3                                                              */
/* ---------------------------------------------------------------------- */

function BucketList({
  sim,
  onCreate,
  onOpen,
}: {
  sim: StreamingAnalyticsState;
  onCreate: () => void;
  onOpen: (name: string) => void;
}) {
  return (
    <ContentLayout
      breadcrumbs={<Crumbs items={[{ label: "Amazon S3" }, { label: "Buckets" }]} />}
      header={<Header variant="h1">Buckets</Header>}
    >
      <Table
        variant="container"
        items={sim.buckets}
        trackBy="name"
        ariaLabels={{ tableLabel: "General purpose buckets" }}
        header={
          <Header
            variant="h2"
            counter={`(${sim.buckets.length})`}
            description="Buckets are containers for data stored in Amazon S3."
            actions={
              <Button variant="primary" onClick={onCreate}>
                Create bucket
              </Button>
            }
          >
            General purpose buckets
          </Header>
        }
        columnDefinitions={[
          {
            id: "name",
            header: "Name",
            isRowHeader: true,
            cell: (bucket) => (
              <Button variant="inline-link" onClick={() => onOpen(bucket.name)}>
                {bucket.name}
              </Button>
            ),
          },
          { id: "region", header: "AWS Region", cell: () => `${REGION_LABEL} ${REGION}` },
          { id: "created", header: "Creation date", cell: (bucket) => bucket.createdAt },
        ]}
        empty={
          <EmptyState
            title="No buckets"
            text="Create a general purpose bucket for the raw and curated data lake folders."
            action={<Button onClick={onCreate}>Create bucket</Button>}
          />
        }
      />
    </ContentLayout>
  );
}

function CreateBucketView({ onCancel, onSubmit }: { onCancel: () => void; onSubmit: (name: string) => string | null }) {
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  function submit(event: FormEvent) {
    event.preventDefault();
    setError(onSubmit(name));
  }
  return (
    <ContentLayout
      breadcrumbs={
        <Crumbs
          items={[
            { label: "Amazon S3", onClick: onCancel },
            { label: "Buckets", onClick: onCancel },
            { label: "Create bucket" },
          ]}
        />
      }
      header={<Header variant="h1">Create bucket</Header>}
    >
      <form onSubmit={submit} noValidate>
        <Form errorText={error} actions={<FormButtons onCancel={onCancel} submitLabel="Create bucket" />}>
          <Container header={<Header variant="h2">General configuration</Header>}>
            <SpaceBetween size="l">
              <Details columns={1} items={[{ label: "AWS Region", value: `${REGION_LABEL} ${REGION}` }]} />
              <FormField
                label="Bucket name"
                description='The name must be unique across all AWS accounts. Try "shop-clickstream-lake".'
              >
                <Input value={name} onChange={({ detail }) => setName(detail.value)} autoComplete={false} />
              </FormField>
              <FormField label="Object Ownership">
                <Select selectedOption={option("ACLs disabled (recommended)")} options={[option("ACLs disabled (recommended)")]} disabled />
              </FormField>
              <FormField label="Block Public Access">
                <Select selectedOption={option("Block all public access")} options={[option("Block all public access")]} disabled />
              </FormField>
            </SpaceBetween>
          </Container>
        </Form>
      </form>
    </ContentLayout>
  );
}

function BucketDetailView({
  bucket,
  onBack,
  onCreateFolder,
}: {
  bucket: Bucket;
  onBack: () => void;
  onCreateFolder: () => void;
}) {
  return (
    <ContentLayout
      breadcrumbs={
        <Crumbs
          items={[
            { label: "Amazon S3", onClick: onBack },
            { label: "Buckets", onClick: onBack },
            { label: bucket.name },
          ]}
        />
      }
      header={
        <Header
          variant="h1"
          actions={
            <SpaceBetween direction="horizontal" size="xs">
              <Button onClick={onCreateFolder}>Create folder</Button>
              <Button disabled disabledReason={NOT_IN_LAB}>
                Upload
              </Button>
              <Button disabled disabledReason={NOT_IN_LAB}>
                Delete
              </Button>
            </SpaceBetween>
          }
        >
          {bucket.name}
        </Header>
      }
    >
      <SpaceBetween size="l">
        <Container header={<Header variant="h2">Bucket details</Header>}>
          <Details
            items={[
              { label: "Amazon resource name", value: bucketArn(bucket.name) },
              { label: "AWS Region", value: `${REGION_LABEL} ${REGION}` },
              { label: "Creation date", value: bucket.createdAt },
              { label: "Folders", value: String(bucket.folders.length) },
              { label: "Objects", value: String(bucket.objects.length) },
            ]}
          />
        </Container>
        <Container header={<Header variant="h2">Folders</Header>}>
          <Table
            variant="embedded"
            items={bucket.folders.map((folder) => ({ folder }))}
            trackBy="folder"
            ariaLabels={{ tableLabel: "Bucket folders" }}
            columnDefinitions={[
              { id: "folder", header: "Folder", isRowHeader: true, cell: (row) => `${row.folder}/` },
              { id: "uri", header: "S3 URI", cell: (row) => `s3://${bucket.name}/${row.folder}/` },
            ]}
            empty={<EmptyState title="No folders" text="Create the raw/clicks folder for the data lake." />}
          />
        </Container>
        <Container header={<Header variant="h2">Objects</Header>}>
          <Table
            variant="embedded"
            items={bucket.objects}
            trackBy="key"
            ariaLabels={{ tableLabel: "Bucket objects" }}
            columnDefinitions={[
              { id: "key", header: "Key", isRowHeader: true, cell: (object) => object.key },
              { id: "kind", header: "Type", cell: (object) => object.kind },
              { id: "records", header: "Records", cell: (object) => String(object.records) },
              { id: "size", header: "Size", cell: (object) => `${object.size} B` },
              { id: "modified", header: "Last modified", cell: (object) => object.lastModified },
            ]}
            empty={<EmptyState title="No objects" text="Delivered and curated objects will appear here." />}
          />
        </Container>
      </SpaceBetween>
    </ContentLayout>
  );
}

function CreateFolderView({
  bucket,
  onCancel,
  onSubmit,
}: {
  bucket: Bucket;
  onCancel: () => void;
  onSubmit: (folder: string) => string | null;
}) {
  const [folder, setFolder] = useState(RAW_PREFIX.replace(/\/$/, ""));
  const [error, setError] = useState<string | null>(null);
  function submit(event: FormEvent) {
    event.preventDefault();
    setError(onSubmit(folder));
  }
  return (
    <ContentLayout
      breadcrumbs={
        <Crumbs
          items={[
            { label: "Amazon S3", onClick: onCancel },
            { label: bucket.name, onClick: onCancel },
            { label: "Create folder" },
          ]}
        />
      }
      header={<Header variant="h1">Create folder</Header>}
    >
      <form onSubmit={submit} noValidate>
        <Form errorText={error} actions={<FormButtons onCancel={onCancel} submitLabel="Create folder" />}>
          <Container header={<Header variant="h2">Folder</Header>}>
            <FormField label="Folder name" description={`Use ${RAW_PREFIX} for raw clicks. Slashes create the hierarchy.`}>
              <Input value={folder} onChange={({ detail }) => setFolder(detail.value)} autoComplete={false} />
            </FormField>
          </Container>
        </Form>
      </form>
    </ContentLayout>
  );
}