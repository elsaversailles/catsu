"use client";

/**
 * Lab 12 on AWS: an active-active order application. The learner replicates
 * the data tier (DynamoDB global table and S3 Cross-Region Replication),
 * creates Route 53 latency records with health checks, proves routing from
 * three locations, survives a simulated us-east-1 outage, then restores the
 * Region and reads the recovery report.
 *
 * The side navigation, title and product label follow the service area of
 * the current page, like the real console does when moving between Route 53,
 * DynamoDB and S3.
 */

import Alert from "@cloudscape-design/components/alert";
import Box from "@cloudscape-design/components/box";
import Button from "@cloudscape-design/components/button";
import Checkbox from "@cloudscape-design/components/checkbox";
import Container from "@cloudscape-design/components/container";
import ContentLayout from "@cloudscape-design/components/content-layout";
import Form from "@cloudscape-design/components/form";
import FormField from "@cloudscape-design/components/form-field";
import Header from "@cloudscape-design/components/header";
import Input from "@cloudscape-design/components/input";
import Modal from "@cloudscape-design/components/modal";
import RadioGroup from "@cloudscape-design/components/radio-group";
import Select from "@cloudscape-design/components/select";
import SpaceBetween from "@cloudscape-design/components/space-between";
import StatusIndicator from "@cloudscape-design/components/status-indicator";
import Table from "@cloudscape-design/components/table";
import Tabs from "@cloudscape-design/components/tabs";
import Toggle from "@cloudscape-design/components/toggle";
import { useCallback, useMemo, useState, type FormEvent, type ReactNode } from "react";
import {
  addReplica,
  createBucket,
  createHealthCheck,
  createHostedZone,
  createInitialMultiRegionState,
  createLatencyRecord,
  createTable,
  findBucket,
  findHealthCheck,
  findTable,
  healthCheckStatus,
  LAB_HEALTH_PATH,
  LAB_RECORD,
  LAB_TTL,
  lastTrafficTest,
  multiRegionAppAwsResources,
  multiRegionAppAwsTasks,
  putBucketReplication,
  refreshHealthChecks,
  refreshReplicas,
  regionEndpoint,
  regionLabel,
  REGION_OPTIONS,
  REPLICATION_ROLE,
  REPLICATION_ROLE_ARN,
  restoreRegion,
  runTrafficTest,
  setBucketVersioning,
  setTablePitr,
  startGameDay,
  type Bucket,
  type CapacityMode,
  type GlobalTable,
  type HealthCheckInput,
  type HostedZone,
  type KeyType,
  type LatencyRecordInput,
  type MultiRegionState,
  type RecordType,
  type Region,
  type ReplicationInput,
  type RoutingPolicy,
  type SimResult,
} from "@/lib/console/wave3/multi-region-app-aws-sim";
import { AwsConsoleFrame } from "../aws/aws-frame";
import { Crumbs, Details, NOT_IN_LAB } from "../aws/aws-ui";
import type { NavGroup } from "../console-shell";
import { nowIso, useConsole, useLabState, type Flash } from "../kit";

type BucketTab = "objects" | "properties" | "management" | "permissions" | "metrics";
type TableTab = "overview" | "global" | "indexes" | "monitor" | "backups" | "additional";

type View =
  | { name: "r53-zones" }
  | { name: "r53-create-zone" }
  | { name: "r53-zone"; zoneId: string }
  | { name: "r53-create-record"; zoneId: string }
  | { name: "r53-health" }
  | { name: "r53-create-health" }
  | { name: "r53-traffic" }
  | { name: "ddb-tables" }
  | { name: "ddb-create" }
  | { name: "ddb-table"; table: string; tab: TableTab }
  | { name: "s3-buckets" }
  | { name: "s3-create" }
  | { name: "s3-bucket"; bucket: string; tab: BucketTab }
  | { name: "s3-replication"; bucket: string };

type Dialog =
  | { kind: "add-replica"; table: string }
  | { kind: "versioning"; bucket: string }
  | null;

const dateFormat = new Intl.DateTimeFormat("en-US", {
  month: "long",
  day: "numeric",
  year: "numeric",
  hour: "numeric",
  minute: "2-digit",
  timeZone: "UTC",
});
const formatDate = (iso: string) => `${dateFormat.format(new Date(iso))} UTC`;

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

function EmptyState({ title, body, action }: { title: string; body: ReactNode; action?: ReactNode }) {
  return (
    <Box textAlign="center" color="inherit">
      <SpaceBetween size="m">
        <div>
          <Box variant="strong" color="inherit">
            {title}
          </Box>
          <Box variant="p" color="inherit">
            {body}
          </Box>
        </div>
        {action}
      </SpaceBetween>
    </Box>
  );
}

const area = (view: View): "route53" | "dynamodb" | "s3" =>
  view.name.startsWith("ddb") ? "dynamodb" : view.name.startsWith("s3") ? "s3" : "route53";

export function MultiRegionAppAwsConsole() {
  const [sim, setSim] = useLabState<MultiRegionState>(createInitialMultiRegionState);
  const [dialog, setDialog] = useState<Dialog>(null);
  const state = useConsole<View>(
    { name: "r53-zones" },
    {
      entries: {
        route53: { name: "r53-zones" },
        dynamodb: { name: "ddb-tables" },
        s3: { name: "s3-buckets" },
      },
    },
  );
  const { view, go, setFlash } = state;
  const tasks = useMemo(() => multiRegionAppAwsTasks(sim), [sim]);

  const run = useCallback(
    (result: SimResult, success?: string, next?: View): string | null => {
      if (!result.ok) {
        return result.error;
      }
      setSim(result.state);
      const message: Flash = success ? { kind: "success", message: success } : null;
      if (next) {
        go(next, message);
      } else {
        setFlash(message);
      }
      return null;
    },
    [go, setFlash, setSim],
  );

  const section = area(view);
  let navTitle: string;
  let navGroups: NavGroup[];
  if (section === "route53") {
    navTitle = "Route 53";
    navGroups = [
      {
        label: "",
        items: [
          {
            label: "Hosted zones",
            active: ["r53-zones", "r53-create-zone", "r53-zone", "r53-create-record"].includes(view.name),
            onSelect: () => go({ name: "r53-zones" }),
          },
          {
            label: "Health checks",
            active: ["r53-health", "r53-create-health"].includes(view.name),
            onSelect: () => go({ name: "r53-health" }),
          },
          {
            label: "Traffic simulator",
            active: view.name === "r53-traffic",
            onSelect: () => go({ name: "r53-traffic" }),
          },
          { label: "Registered domains" },
          { label: "Resolver" },
        ],
      },
      { label: "DNS management", items: [{ label: "Outbound endpoints" }, { label: "Inbound endpoints" }] },
    ];
  } else if (section === "dynamodb") {
    navTitle = "DynamoDB";
    navGroups = [
      {
        label: "",
        items: [
          { label: "Dashboard" },
          {
            label: "Tables",
            active: ["ddb-tables", "ddb-create", "ddb-table"].includes(view.name),
            onSelect: () => go({ name: "ddb-tables" }),
          },
          { label: "Explore items" },
          { label: "PartiQL editor" },
          { label: "Backups" },
          { label: "Global tables" },
          { label: "Settings" },
        ],
      },
      { label: "DAX", items: [{ label: "Clusters" }, { label: "Subnet groups" }] },
    ];
  } else {
    navTitle = "Amazon S3";
    navGroups = [
      {
        label: "Buckets",
        items: [
          {
            label: "General purpose buckets",
            active: true,
            onSelect: () => go({ name: "s3-buckets" }),
          },
          { label: "Directory buckets" },
          { label: "Table buckets" },
        ],
      },
      { label: "Access management", items: [{ label: "Access Points" }, { label: "IAM Access Analyzer" }] },
      { label: "Storage insights", items: [{ label: "Storage Lens" }, { label: "Batch Operations" }] },
    ];
  }

  let content: ReactNode;
  if (view.name === "r53-zones") {
    content = (
      <HostedZonesView
        sim={sim}
        onCreate={() => go({ name: "r53-create-zone" })}
        onOpen={(zoneId) => go({ name: "r53-zone", zoneId })}
        onStartGameDay={() => {
          const error = run(startGameDay(sim, nowIso()), "Game day started: the us-east-1 ALB is failing (simulated).");
          if (error) setFlash({ kind: "error", message: error });
        }}
        onRefresh={() => {
          const error = run(refreshHealthChecks(sim, nowIso()), "Health checks refreshed (simulated 60 seconds).");
          if (error) setFlash({ kind: "error", message: error });
        }}
        onRestore={() => {
          const error = run(
            restoreRegion(sim, nowIso()),
            "us-east-1 is healthy again. Run the traffic test to confirm balanced routing.",
          );
          if (error) setFlash({ kind: "error", message: error });
        }}
      />
    );
  } else if (view.name === "r53-create-zone") {
    content = (
      <CreateHostedZoneView
        onCancel={() => go({ name: "r53-zones" })}
        onCreate={(input) => {
          const result = createHostedZone(sim, input, nowIso());
          if (!result.ok) return result.error;
          const zone = result.state.hostedZones[result.state.hostedZones.length - 1];
          return run(result, `Successfully created hosted zone ${zone.name}.`, { name: "r53-zone", zoneId: zone.id });
        }}
      />
    );
  } else if (view.name === "r53-zone") {
    const zone = sim.hostedZones.find((entry) => entry.id === view.zoneId);
    content = zone ? (
      <HostedZoneDetailView
        sim={sim}
        zone={zone}
        onBack={() => go({ name: "r53-zones" })}
        onCreateRecord={() => go({ name: "r53-create-record", zoneId: zone.id })}
      />
    ) : (
      <Alert type="error" header="Hosted zone not found">
        The hosted zone no longer exists.
      </Alert>
    );
  } else if (view.name === "r53-create-record") {
    const zone = sim.hostedZones.find((entry) => entry.id === view.zoneId);
    content = zone ? (
      <CreateRecordView
        sim={sim}
        zone={zone}
        onCancel={() => go({ name: "r53-zone", zoneId: zone.id })}
        onCreate={(input) => {
          const result = createLatencyRecord(sim, zone.id, input);
          if (!result.ok) return result.error;
          return run(result, `Successfully created record for ${zone.name}.`, { name: "r53-zone", zoneId: zone.id });
        }}
      />
    ) : (
      <Alert type="error" header="Hosted zone not found">
        Create the hosted zone first.
      </Alert>
    );
  } else if (view.name === "r53-health") {
    content = (
      <HealthChecksView
        sim={sim}
        onCreate={() => go({ name: "r53-create-health" })}
        onRefresh={() => {
          const error = run(refreshHealthChecks(sim, nowIso()), "Health checks refreshed.");
          if (error) setFlash({ kind: "error", message: error });
        }}
      />
    );
  } else if (view.name === "r53-create-health") {
    content = (
      <CreateHealthCheckView
        onCancel={() => go({ name: "r53-health" })}
        onCreate={(input) => {
          const result = createHealthCheck(sim, input, nowIso());
          if (!result.ok) return result.error;
          return run(result, `Successfully created health check ${input.name.trim()}.`, { name: "r53-health" });
        }}
      />
    );
  } else if (view.name === "r53-traffic") {
    content = (
      <TrafficSimulatorView
        sim={sim}
        onRun={() => {
          const error = run(runTrafficTest(sim, nowIso()), "Traffic test complete.");
          if (error) setFlash({ kind: "error", message: error });
        }}
      />
    );
  } else if (view.name === "ddb-tables") {
    content = (
      <TablesView
        sim={sim}
        onCreate={() => go({ name: "ddb-create" })}
        onOpen={(name) => go({ name: "ddb-table", table: name, tab: "overview" })}
      />
    );
  } else if (view.name === "ddb-create") {
    content = (
      <CreateTableView
        onCancel={() => go({ name: "ddb-tables" })}
        onCreate={(input) => {
          const result = createTable(sim, input, nowIso());
          if (!result.ok) return result.error;
          return run(result, `The ${input.name.trim()} table was created successfully.`, {
            name: "ddb-table",
            table: input.name.trim(),
            tab: "overview",
          });
        }}
      />
    );
  } else if (view.name === "ddb-table") {
    const table = sim.tables.find((entry) => entry.name === view.table);
    content = table ? (
      <TableDetailView
        table={table}
        tab={view.tab}
        onTab={(tab) => go({ name: "ddb-table", table: table.name, tab })}
        onBack={() => go({ name: "ddb-tables" })}
        onTogglePitr={(enabled) => {
          const error = run(
            setTablePitr(sim, table.name, enabled),
            `Point-in-time recovery is now ${enabled ? "on" : "off"} for ${table.name}.`,
          );
          if (error) setFlash({ kind: "error", message: error });
        }}
        onRefresh={() => {
          setSim(refreshReplicas(sim));
          setFlash({ kind: "success", message: "Replica status refreshed." });
        }}
        onAddReplica={() => setDialog({ kind: "add-replica", table: table.name })}
      />
    ) : (
      <Alert type="error" header="Table not found">
        The table no longer exists.
      </Alert>
    );
  } else if (view.name === "s3-buckets") {
    content = (
      <BucketsView
        sim={sim}
        onCreate={() => go({ name: "s3-create" })}
        onOpen={(name) => go({ name: "s3-bucket", bucket: name, tab: "objects" })}
      />
    );
  } else if (view.name === "s3-create") {
    content = (
      <CreateBucketView
        onCancel={() => go({ name: "s3-buckets" })}
        onCreate={(input) => {
          const result = createBucket(sim, input, nowIso());
          if (!result.ok) return result.error;
          return run(result, `Successfully created bucket ${input.name.trim()}.`, { name: "s3-buckets" });
        }}
      />
    );
  } else if (view.name === "s3-bucket") {
    const bucket = findBucket(sim, view.bucket);
    content = bucket ? (
      <BucketDetailView
        bucket={bucket}
        tab={view.tab}
        onTab={(tab) => go({ name: "s3-bucket", bucket: bucket.name, tab })}
        onBack={() => go({ name: "s3-buckets" })}
        onEditVersioning={() => setDialog({ kind: "versioning", bucket: bucket.name })}
        onCreateRule={() => go({ name: "s3-replication", bucket: bucket.name })}
      />
    ) : (
      <Alert type="error" header="Bucket not found">
        The bucket no longer exists.
      </Alert>
    );
  } else {
    const bucket = findBucket(sim, view.bucket);
    content = bucket ? (
      <CreateReplicationView
        sim={sim}
        bucket={bucket}
        onCancel={() => go({ name: "s3-bucket", bucket: bucket.name, tab: "management" })}
        onCreate={(input) => {
          const result = putBucketReplication(sim, input, nowIso());
          if (!result.ok) return result.error;
          return run(result, `Successfully created replication rule ${input.ruleName.trim()}.`, {
            name: "s3-bucket",
            bucket: bucket.name,
            tab: "management",
          });
        }}
      />
    ) : (
      <Alert type="error" header="Bucket not found">
        Create the source bucket first.
      </Alert>
    );
  }

  const productLabel = section === "route53" ? "Route 53" : section === "dynamodb" ? "DynamoDB" : "S3";
  const close = () => setDialog(null);
  const dialogTable = dialog?.kind === "add-replica" ? findTable(sim, dialog.table) : undefined;
  const dialogBucket = dialog?.kind === "versioning" ? findBucket(sim, dialog.bucket) : undefined;

  return (
    <AwsConsoleFrame
      labId="multi-region-app"
      provider="aws"
      tasks={tasks}
      console={state}
      productLabel={productLabel}
      navTitle={navTitle}
      regionLabel={section === "dynamodb" ? "US East (N. Virginia)" : "Global"}
      navGroups={navGroups}
      resources={() => multiRegionAppAwsResources(sim)}
    >
      {content}
      {dialog?.kind === "add-replica" && dialogTable && (
        <AddReplicaModal
          table={dialogTable}
          onClose={close}
          onAdd={(region) => {
            const error = run(addReplica(sim, dialogTable.name, region, nowIso()), undefined);
            if (!error) close();
            return error;
          }}
        />
      )}
      {dialog?.kind === "versioning" && dialogBucket && (
        <VersioningModal
          bucket={dialogBucket}
          onClose={close}
          onSave={(enabled) => {
            const error = run(
              setBucketVersioning(sim, dialogBucket.name, enabled),
              `Bucket versioning ${enabled ? "enabled" : "suspended"} for ${dialogBucket.name}.`,
            );
            if (!error) close();
            return error;
          }}
        />
      )}
    </AwsConsoleFrame>
  );
}

/* ---------------------------------------------------------------------- */
/* Route 53: hosted zones                                                 */
/* ---------------------------------------------------------------------- */

function HostedZonesView({
  sim,
  onCreate,
  onOpen,
  onStartGameDay,
  onRefresh,
  onRestore,
}: {
  sim: MultiRegionState;
  onCreate: () => void;
  onOpen: (zoneId: string) => void;
  onStartGameDay: () => void;
  onRefresh: () => void;
  onRestore: () => void;
}) {
  const gameDay = sim.gameDay;
  return (
    <ContentLayout
      header={
        <Header
          variant="h1"
          description="DNS names for shop.example and the latency records that send shoppers to the closest healthy Region."
          actions={
            <SpaceBetween direction="horizontal" size="xs">
              {!gameDay.started && <Button onClick={onStartGameDay}>Start game day</Button>}
              {gameDay.started && !gameDay.restored && <Button onClick={onRestore}>Restore Region</Button>}
              <Button variant="primary" onClick={onCreate}>
                Create hosted zone
              </Button>
            </SpaceBetween>
          }
        >
          Hosted zones
        </Header>
      }
    >
      <SpaceBetween size="l">
        {gameDay.started && (
          <Container
            header={
              <Header
                variant="h2"
                description="A simulated outage. No real AWS resources are changed."
                actions={
                  !gameDay.restored && (
                    <Button onClick={onRefresh} iconName="refresh">
                      Refresh
                    </Button>
                  )
                }
              >
                Game day: us-east-1 outage
              </Header>
            }
          >
            <SpaceBetween size="m">
              <Alert
                type={gameDay.restored ? "success" : gameDay.refreshed ? "warning" : "info"}
                header={
                  gameDay.restored
                    ? "us-east-1 has been restored"
                    : gameDay.refreshed
                      ? "us-east-1 is Unhealthy"
                      : "The us-east-1 ALB is failing"
                }
              >
                {gameDay.restored
                  ? "Both Regions are healthy. Run the traffic test to confirm latency routing is balanced again."
                  : gameDay.refreshed
                    ? "After a simulated 60 seconds, Route 53 health checks mark us-east-1 Unhealthy. DNS answers now use us-west-2 only."
                    : "Start complete. Choose Refresh to run the health checks (simulated 60 seconds) and watch the DNS answers change."}
              </Alert>
              <Table
                variant="embedded"
                items={sim.healthChecks}
                columnDefinitions={[
                  { id: "name", header: "Health check", cell: (check) => check.name, isRowHeader: true },
                  { id: "region", header: "Region", cell: (check) => check.region },
                  {
                    id: "status",
                    header: "Status",
                    cell: (check) => {
                      const status = healthCheckStatus(sim, check);
                      return (
                        <StatusIndicator type={status === "Healthy" ? "success" : "error"}>{status}</StatusIndicator>
                      );
                    },
                  },
                ]}
                empty={<EmptyState title="No health checks" body="Create an HTTP /health health check for each Region." />}
              />
              {gameDay.refreshed && !gameDay.restored && (
                <>
                  <Header variant="h3">Recent DNS queries during failover</Header>
                  <Table
                    variant="embedded"
                    items={gameDay.dnsQueries}
                    columnDefinitions={[
                      { id: "query", header: "Query", cell: (query) => query.query, isRowHeader: true },
                      { id: "answer", header: "Resolver answer", cell: (query) => query.answer },
                      { id: "region", header: "Region", cell: (query) => query.region ?? "No answer" },
                      { id: "note", header: "Why", cell: (query) => query.note },
                    ]}
                    empty={<EmptyState title="No queries yet" body="Run the traffic test to generate DNS queries." />}
                  />
                  <Header variant="h3">Order writes before and after failover</Header>
                  <Details
                    columns={3}
                    items={[
                      { label: "Orders before game day", value: gameDay.orders.before.toLocaleString("en-US") },
                      { label: "In-flight writes at failure", value: String(gameDay.orders.inFlight) },
                      { label: "Order writes after failover", value: gameDay.orders.after.toLocaleString("en-US") },
                      {
                        label: "Orders replicated to us-west-2",
                        value: gameDay.orders.replicated.toLocaleString("en-US"),
                      },
                      { label: "Orders lost (RPO)", value: String(gameDay.orders.lost) },
                      { label: "Why nothing was lost", value: "Global tables replicated all six in-flight writes" },
                    ]}
                  />
                </>
              )}
            </SpaceBetween>
          </Container>
        )}
        {gameDay.recoveryReport && (
          <Container
            header={
              <Header variant="h2" description="Evidence from the simulated game day.">
                Recovery report
              </Header>
            }
          >
            <Details
              columns={4}
              items={[
                {
                  label: "Outage duration",
                  value: `${gameDay.recoveryReport.outageSeconds} seconds (${gameDay.recoveryReport.outageSeconds / 60} minutes)`,
                },
                { label: "Requests failed", value: String(gameDay.recoveryReport.requestsFailed) },
                { label: "Orders lost", value: String(gameDay.recoveryReport.ordersLost) },
                { label: "RTO", value: `${gameDay.recoveryReport.rtoSeconds} seconds` },
              ]}
            />
          </Container>
        )}
        <Table
          items={sim.hostedZones}
          columnDefinitions={[
            {
              id: "name",
              header: "Domain name",
              isRowHeader: true,
              cell: (zone) => (
                <Button variant="inline-link" onClick={() => onOpen(zone.id)}>
                  {zone.name}
                </Button>
              ),
            },
            { id: "type", header: "Type", cell: (zone) => (zone.type === "public" ? "Public" : "Private") },
            { id: "records", header: "Record count", cell: (zone) => String(zone.records.length) },
            { id: "created", header: "Created", cell: (zone) => formatDate(zone.createdAt) },
          ]}
          header={<Header counter={`(${sim.hostedZones.length})`}>Hosted zones</Header>}
          empty={
            <EmptyState
              title="No hosted zones"
              body="Create a public hosted zone for shop.example to route shoppers to both Regions."
              action={<Button onClick={onCreate}>Create hosted zone</Button>}
            />
          }
        />
      </SpaceBetween>
    </ContentLayout>
  );
}

function CreateHostedZoneView({
  onCancel,
  onCreate,
}: {
  onCancel: () => void;
  onCreate: (input: { name: string; type: "public" | "private" }) => string | null;
}) {
  const [name, setName] = useState("");
  const [type, setType] = useState<"public" | "private">("public");
  const [error, setError] = useState<string | null>(null);
  function submit(event: FormEvent) {
    event.preventDefault();
    setError(onCreate({ name, type }));
  }
  return (
    <form onSubmit={submit} noValidate>
      <SpaceBetween size="l">
        <Crumbs items={[{ label: "Hosted zones", onClick: onCancel }, { label: "Create hosted zone" }]} />
        <Form
          header={<Header variant="h1">Create hosted zone</Header>}
          actions={<FormButtons onCancel={onCancel} submitLabel="Create hosted zone" />}
          errorText={error ?? undefined}
        >
          <SpaceBetween size="l">
            <Container header={<Header variant="h2">Hosted zone configuration</Header>}>
              <SpaceBetween size="l">
                <FormField label="Domain name" description="The name that Route 53 hosts, for example shop.example.">
                  <Input value={name} onChange={({ detail }) => setName(detail.value)} placeholder="shop.example" />
                </FormField>
                <FormField label="Type" description="Public hosted zones answer queries from the internet.">
                  <RadioGroup
                    value={type}
                    onChange={({ detail }) => setType(detail.value as "public" | "private")}
                    items={[
                      {
                        value: "public",
                        label: "Public hosted zone",
                        description: "Use this for a public website such as shop.example.",
                      },
                      {
                        value: "private",
                        label: "Private hosted zone",
                        description: "Only associated VPCs can resolve the names.",
                      },
                    ]}
                  />
                </FormField>
              </SpaceBetween>
            </Container>
          </SpaceBetween>
        </Form>
      </SpaceBetween>
    </form>
  );
}

function HostedZoneDetailView({
  sim,
  zone,
  onBack,
  onCreateRecord,
}: {
  sim: MultiRegionState;
  zone: HostedZone;
  onBack: () => void;
  onCreateRecord: () => void;
}) {
  return (
    <ContentLayout
      header={
        <Header
          variant="h1"
          actions={
            <Button variant="primary" onClick={onCreateRecord}>
              Create record
            </Button>
          }
        >
          {zone.name}
        </Header>
      }
    >
      <SpaceBetween size="l">
        <Crumbs items={[{ label: "Hosted zones", onClick: onBack }, { label: zone.name }]} />
        <Container header={<Header variant="h2">Hosted zone details</Header>}>
          <Details
            columns={3}
            items={[
              { label: "Hosted zone ID", value: zone.id },
              { label: "Type", value: zone.type === "public" ? "Public" : "Private" },
              { label: "Record count", value: String(zone.records.length) },
            ]}
          />
        </Container>
        <Alert type="info" header="Global endpoint">
          {LAB_RECORD} is the public endpoint. Like a CloudFront-style global endpoint, it sends each shopper to a
          Region, and Route 53 latency records choose the closest healthy one.
        </Alert>
        <Table
          items={zone.records}
          columnDefinitions={[
            { id: "name", header: "Record name", cell: (record) => record.name, isRowHeader: true },
            { id: "type", header: "Type", cell: (record) => record.type },
            { id: "routing", header: "Routing policy", cell: (record) => record.routingPolicy },
            { id: "region", header: "Region", cell: (record) => record.region },
            { id: "value", header: "Value", cell: (record) => record.endpoint },
            { id: "ttl", header: "TTL (seconds)", cell: (record) => String(record.ttl) },
            {
              id: "health",
              header: "Health check",
              cell: (record) => {
                const check = findHealthCheck(sim, record.healthCheckId);
                if (!check) return "None";
                const status = healthCheckStatus(sim, check);
                return (
                  <SpaceBetween direction="horizontal" size="xs">
                    <span>{check.name}</span>
                    <StatusIndicator type={status === "Healthy" ? "success" : "error"}>{status}</StatusIndicator>
                  </SpaceBetween>
                );
              },
            },
          ]}
          header={<Header counter={`(${zone.records.length})`}>Records</Header>}
          empty={
            <EmptyState
              title="No records"
              body="Create latency records for api.shop.example in us-east-1 and us-west-2."
              action={<Button onClick={onCreateRecord}>Create record</Button>}
            />
          }
        />
      </SpaceBetween>
    </ContentLayout>
  );
}

function CreateRecordView({
  sim,
  zone,
  onCancel,
  onCreate,
}: {
  sim: MultiRegionState;
  zone: HostedZone;
  onCancel: () => void;
  onCreate: (input: LatencyRecordInput) => string | null;
}) {
  const [name, setName] = useState("api");
  const [type, setType] = useState<RecordType>("A");
  const [routingPolicy, setRoutingPolicy] = useState<RoutingPolicy>("Latency");
  const [region, setRegion] = useState<Region>("us-east-1");
  const [endpoint, setEndpoint] = useState("alb-east");
  const [ttl, setTtl] = useState(String(LAB_TTL));
  const [healthCheckId, setHealthCheckId] = useState("__none__");
  const [error, setError] = useState<string | null>(null);

  function submit(event: FormEvent) {
    event.preventDefault();
    setError(
      onCreate({
        name,
        type,
        routingPolicy,
        region,
        endpoint,
        ttl: Number(ttl),
        healthCheckId: healthCheckId === "__none__" ? null : healthCheckId,
      }),
    );
  }

  const healthOptions = [
    { label: "No health check", value: "__none__" },
    ...sim.healthChecks.map((check) => ({
      label: `${check.name} (${check.protocol} ${check.path}, ${check.region})`,
      value: check.id,
    })),
  ];
  const selectedHealth = healthOptions.find((option) => option.value === healthCheckId) ?? healthOptions[0];

  return (
    <form onSubmit={submit} noValidate>
      <SpaceBetween size="l">
        <Crumbs
          items={[
            { label: "Hosted zones", onClick: () => undefined },
            { label: zone.name, onClick: onCancel },
            { label: "Create record" },
          ]}
        />
        <Form
          header={<Header variant="h1">Create record</Header>}
          actions={<FormButtons onCancel={onCancel} submitLabel="Create record" />}
          errorText={error ?? undefined}
        >
          <SpaceBetween size="l">
            {sim.healthChecks.length === 0 && (
              <Alert type="info" header="Create health checks first">
                Create an HTTP /health health check for each Region, then associate one with each latency record.
              </Alert>
            )}
            <Container header={<Header variant="h2">Record configuration</Header>}>
              <SpaceBetween size="l">
                <FormField label="Record name" description={`The full name becomes ${name || "api"}.${zone.name}.`}>
                  <Input value={name} onChange={({ detail }) => setName(detail.value)} placeholder="api" />
                </FormField>
                <FormField label="Record type">
                  <Select
                    selectedOption={{ label: type, value: type }}
                    onChange={({ detail }) => setType((detail.selectedOption.value as RecordType) ?? "A")}
                    options={["A", "AAAA", "CNAME"].map((value) => ({ label: value, value }))}
                  />
                </FormField>
                <FormField label="Routing policy">
                  <Select
                    selectedOption={{ label: routingPolicy, value: routingPolicy }}
                    onChange={({ detail }) =>
                      setRoutingPolicy((detail.selectedOption.value as RoutingPolicy) ?? "Latency")
                    }
                    options={["Latency", "Simple", "Failover", "Geolocation", "Weighted"].map((value) => ({
                      label: value,
                      value,
                    }))}
                  />
                </FormField>
                <FormField label="Region" description="The Region this latency record answers for.">
                  <Select
                    selectedOption={{ label: `${regionLabel(region)} (${region})`, value: region }}
                    onChange={({ detail }) => {
                      const next = (detail.selectedOption.value as Region) ?? "us-east-1";
                      setRegion(next);
                      setEndpoint(regionEndpoint(next));
                    }}
                    options={REGION_OPTIONS.map((option) => ({
                      label: `${option.label} (${option.value})`,
                      value: option.value,
                    }))}
                  />
                </FormField>
                <FormField label="Endpoint" description="The simulated ALB endpoint returned by the resolver.">
                  <Select
                    selectedOption={{ label: endpoint, value: endpoint }}
                    onChange={({ detail }) => setEndpoint(detail.selectedOption.value ?? "alb-east")}
                    options={[
                      { label: "alb-east", value: "alb-east" },
                      { label: "alb-west", value: "alb-west" },
                    ]}
                  />
                </FormField>
                <FormField label="TTL (seconds)" description="60 seconds keeps failover prompt.">
                  <Input
                    type="number"
                    value={ttl}
                    onChange={({ detail }) => setTtl(detail.value)}
                    inputMode="numeric"
                  />
                </FormField>
                <FormField label="Health check" description="Choose the HTTP /health check in the same Region.">
                  <Select
                    selectedOption={selectedHealth}
                    onChange={({ detail }) => setHealthCheckId(detail.selectedOption.value ?? "__none__")}
                    options={healthOptions}
                  />
                </FormField>
              </SpaceBetween>
            </Container>
          </SpaceBetween>
        </Form>
      </SpaceBetween>
    </form>
  );
}

/* ---------------------------------------------------------------------- */
/* Route 53: health checks                                                */
/* ---------------------------------------------------------------------- */

function HealthChecksView({
  sim,
  onCreate,
  onRefresh,
}: {
  sim: MultiRegionState;
  onCreate: () => void;
  onRefresh: () => void;
}) {
  return (
    <ContentLayout
      header={
        <Header
          variant="h1"
          description="Health checks tell Route 53 whether each regional endpoint can take traffic."
          actions={
            <SpaceBetween direction="horizontal" size="xs">
              <Button onClick={onRefresh} iconName="refresh">
                Refresh
              </Button>
              <Button variant="primary" onClick={onCreate}>
                Create health check
              </Button>
            </SpaceBetween>
          }
        >
          Health checks
        </Header>
      }
    >
      <Table
        items={sim.healthChecks}
        columnDefinitions={[
          { id: "name", header: "Name", cell: (check) => check.name, isRowHeader: true },
          { id: "protocol", header: "Protocol", cell: (check) => check.protocol },
          { id: "port", header: "Port", cell: (check) => String(check.port) },
          { id: "path", header: "Path", cell: (check) => check.path },
          { id: "target", header: "Endpoint", cell: (check) => check.target },
          { id: "region", header: "Region", cell: (check) => check.region },
          {
            id: "status",
            header: "Status",
            cell: (check) => {
              const status = healthCheckStatus(sim, check);
              return <StatusIndicator type={status === "Healthy" ? "success" : "error"}>{status}</StatusIndicator>;
            },
          },
        ]}
        header={<Header counter={`(${sim.healthChecks.length})`}>Health checks</Header>}
        empty={
          <EmptyState
            title="No health checks"
            body="Create one HTTP /health health check for alb-east and one for alb-west."
            action={<Button onClick={onCreate}>Create health check</Button>}
          />
        }
      />
    </ContentLayout>
  );
}

function CreateHealthCheckView({
  onCancel,
  onCreate,
}: {
  onCancel: () => void;
  onCreate: (input: HealthCheckInput) => string | null;
}) {
  const [name, setName] = useState("");
  const [protocol, setProtocol] = useState<"HTTP" | "HTTPS">("HTTP");
  const [port, setPort] = useState("80");
  const [path, setPath] = useState(LAB_HEALTH_PATH);
  const [region, setRegion] = useState<Region>("us-east-1");
  const [target, setTarget] = useState("alb-east");
  const [error, setError] = useState<string | null>(null);

  function submit(event: FormEvent) {
    event.preventDefault();
    setError(onCreate({ name, protocol, port: Number(port), path, region, target }));
  }

  return (
    <form onSubmit={submit} noValidate>
      <SpaceBetween size="l">
        <Crumbs items={[{ label: "Health checks", onClick: onCancel }, { label: "Create health check" }]} />
        <Form
          header={<Header variant="h1">Create health check</Header>}
          actions={<FormButtons onCancel={onCancel} submitLabel="Create health check" />}
          errorText={error ?? undefined}
        >
          <SpaceBetween size="l">
            <Container header={<Header variant="h2">Health check configuration</Header>}>
              <SpaceBetween size="l">
                <FormField label="Name">
                  <Input value={name} onChange={({ detail }) => setName(detail.value)} placeholder="api-east-health" />
                </FormField>
                <FormField label="What to monitor">
                  <RadioGroup
                    value="endpoint"
                    onChange={() => undefined}
                    items={[
                      { value: "endpoint", label: "Endpoint", description: "Monitor the ALB endpoint directly." },
                      {
                        value: "calculated",
                        label: "Calculated health check",
                        description: "Combine other health checks (not part of this lab).",
                        disabled: true,
                      },
                    ]}
                  />
                </FormField>
                <FormField label="Protocol">
                  <Select
                    selectedOption={{ label: protocol, value: protocol }}
                    onChange={({ detail }) => setProtocol((detail.selectedOption.value as "HTTP" | "HTTPS") ?? "HTTP")}
                    options={[
                      { label: "HTTP", value: "HTTP" },
                      { label: "HTTPS", value: "HTTPS" },
                    ]}
                  />
                </FormField>
                <FormField label="Port">
                  <Input type="number" value={port} onChange={({ detail }) => setPort(detail.value)} inputMode="numeric" />
                </FormField>
                <FormField label="Path" description="The request path Route 53 checks.">
                  <Input value={path} onChange={({ detail }) => setPath(detail.value)} placeholder="/health" />
                </FormField>
                <FormField label="Region">
                  <Select
                    selectedOption={{ label: `${regionLabel(region)} (${region})`, value: region }}
                    onChange={({ detail }) => {
                      const next = (detail.selectedOption.value as Region) ?? "us-east-1";
                      setRegion(next);
                      setTarget(regionEndpoint(next));
                    }}
                    options={REGION_OPTIONS.map((option) => ({
                      label: `${option.label} (${option.value})`,
                      value: option.value,
                    }))}
                  />
                </FormField>
                <FormField label="Endpoint">
                  <Select
                    selectedOption={{ label: target, value: target }}
                    onChange={({ detail }) => setTarget(detail.selectedOption.value ?? "alb-east")}
                    options={[
                      { label: "alb-east", value: "alb-east" },
                      { label: "alb-west", value: "alb-west" },
                    ]}
                  />
                </FormField>
              </SpaceBetween>
            </Container>
          </SpaceBetween>
        </Form>
      </SpaceBetween>
    </form>
  );
}

/* ---------------------------------------------------------------------- */
/* Route 53: traffic simulator                                            */
/* ---------------------------------------------------------------------- */

function TrafficSimulatorView({ sim, onRun }: { sim: MultiRegionState; onRun: () => void }) {
  const test = lastTrafficTest(sim);
  const allNearest = Boolean(
    test?.results.every((result) => result.httpStatus === 200 && result.region === result.nearestRegion),
  );
  const allWest = Boolean(
    test?.results.every((result) => result.httpStatus === 200 && result.region === "us-west-2"),
  );
  return (
    <ContentLayout
      header={
        <Header
          variant="h1"
          description="Send simulated DNS queries for api.shop.example from three locations and watch which Region answers."
          actions={
            <Button variant="primary" onClick={onRun} iconName="angle-right">
              Run traffic test
            </Button>
          }
        >
          Traffic simulator
        </Header>
      }
    >
      <SpaceBetween size="l">
        <Alert type="info" header="Simulated traffic">
          The queries use your hosted zone, latency records and health checks. Nothing leaves this browser.
        </Alert>
        {test ? (
          <>
            <Alert
              type={allNearest ? "success" : allWest ? "warning" : "error"}
              header={
                allNearest
                  ? "Every location reached its nearest healthy Region"
                  : allWest
                    ? "Every location was served by us-west-2"
                    : "Some locations did not get a healthy answer"
              }
            >
              {test.phase === "failover"
                ? "The us-east-1 health check is Unhealthy, so Route 53 answers with us-west-2 for every location."
                : test.phase === "recovered"
                  ? "The Region is restored and latency routing is balanced again."
                  : "Latency records choose the Region with the lowest latency for each location."}
            </Alert>
            <Table
              items={test.results}
              columnDefinitions={[
                { id: "location", header: "Location", cell: (result) => result.location, isRowHeader: true },
                { id: "query", header: "Query", cell: (result) => result.query },
                { id: "answer", header: "Resolver answer", cell: (result) => result.answer },
                { id: "latency", header: "Latency", cell: (result) => `${result.latencyMs} ms` },
                { id: "region", header: "Chosen Region", cell: (result) => result.region ?? "No healthy Region" },
                {
                  id: "http",
                  header: "HTTP status",
                  cell: (result) => (
                    <StatusIndicator type={result.httpStatus === 200 ? "success" : "error"}>
                      {result.httpStatus === 200 ? "200 OK" : `${result.httpStatus} Service Unavailable`}
                    </StatusIndicator>
                  ),
                },
              ]}
              header={<Header counter="(3)">Traffic test results</Header>}
            />
            <Box color="text-body-secondary">Last run: {formatDate(test.at)}</Box>
          </>
        ) : (
          <Container>
            <EmptyState
              title="No traffic test yet"
              body="Run a test to see the resolver answer, latency and chosen Region for North America, Europe and Asia Pacific."
              action={<Button onClick={onRun}>Run traffic test</Button>}
            />
          </Container>
        )}
      </SpaceBetween>
    </ContentLayout>
  );
}

/* ---------------------------------------------------------------------- */
/* DynamoDB                                                               */
/* ---------------------------------------------------------------------- */

function TablesView({
  sim,
  onCreate,
  onOpen,
}: {
  sim: MultiRegionState;
  onCreate: () => void;
  onOpen: (name: string) => void;
}) {
  return (
    <ContentLayout
      header={
        <Header
          variant="h1"
          description="NoSQL tables. The Orders table is the order system of record."
          actions={
            <Button variant="primary" onClick={onCreate}>
              Create table
            </Button>
          }
        >
          Tables
        </Header>
      }
    >
      <Table
        items={sim.tables}
        columnDefinitions={[
          {
            id: "name",
            header: "Name",
            isRowHeader: true,
            cell: (table) => (
              <Button variant="inline-link" onClick={() => onOpen(table.name)}>
                {table.name}
              </Button>
            ),
          },
          { id: "status", header: "Status", cell: (table) => <StatusIndicator type="success">{table.status}</StatusIndicator> },
          {
            id: "key",
            header: "Partition key",
            cell: (table) => `${table.partitionKey} (${table.keyType})`,
          },
          {
            id: "capacity",
            header: "Capacity mode",
            cell: (table) => (table.capacityMode === "on-demand" ? "On-demand" : "Provisioned"),
          },
          {
            id: "pitr",
            header: "Point-in-time recovery",
            cell: (table) => (
              <StatusIndicator type={table.pitr ? "success" : "stopped"}>{table.pitr ? "On" : "Off"}</StatusIndicator>
            ),
          },
          {
            id: "regions",
            header: "Regions",
            cell: (table) => table.replicas.map((replica) => replica.region).join(", "),
          },
        ]}
        header={<Header counter={`(${sim.tables.length})`}>Tables</Header>}
        empty={
          <EmptyState
            title="No tables"
            body="Create the Orders table with partition key orderId and on-demand capacity."
            action={<Button onClick={onCreate}>Create table</Button>}
          />
        }
      />
    </ContentLayout>
  );
}

function CreateTableView({
  onCancel,
  onCreate,
}: {
  onCancel: () => void;
  onCreate: (input: {
    name: string;
    partitionKey: string;
    keyType: KeyType;
    capacityMode: CapacityMode;
    pitr: boolean;
  }) => string | null;
}) {
  const [name, setName] = useState("");
  const [partitionKey, setPartitionKey] = useState("");
  const [keyType, setKeyType] = useState<KeyType>("S");
  const [capacityMode, setCapacityMode] = useState<CapacityMode>("on-demand");
  const [pitr, setPitr] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function submit(event: FormEvent) {
    event.preventDefault();
    setError(onCreate({ name, partitionKey, keyType, capacityMode, pitr }));
  }

  return (
    <form onSubmit={submit} noValidate>
      <SpaceBetween size="l">
        <Crumbs items={[{ label: "Tables", onClick: onCancel }, { label: "Create table" }]} />
        <Form
          header={<Header variant="h1">Create table</Header>}
          actions={<FormButtons onCancel={onCancel} submitLabel="Create table" />}
          errorText={error ?? undefined}
        >
          <SpaceBetween size="l">
            <Container header={<Header variant="h2">Table details</Header>}>
              <SpaceBetween size="l">
                <FormField label="Table name">
                  <Input value={name} onChange={({ detail }) => setName(detail.value)} placeholder="Orders" />
                </FormField>
                <FormField label="Partition key" description="The app looks up one order with this key.">
                  <Input
                    value={partitionKey}
                    onChange={({ detail }) => setPartitionKey(detail.value)}
                    placeholder="orderId"
                  />
                </FormField>
                <FormField label="Partition key type">
                  <Select
                    selectedOption={{ label: keyType === "S" ? "String" : keyType === "N" ? "Number" : "Binary", value: keyType }}
                    onChange={({ detail }) => setKeyType((detail.selectedOption.value as KeyType) ?? "S")}
                    options={[
                      { label: "String", value: "S" },
                      { label: "Number", value: "N" },
                      { label: "Binary", value: "B" },
                    ]}
                  />
                </FormField>
              </SpaceBetween>
            </Container>
            <Container header={<Header variant="h2">Settings</Header>}>
              <SpaceBetween size="l">
                <FormField label="Capacity mode" description="On-demand fits a new app with unknown traffic.">
                  <RadioGroup
                    value={capacityMode}
                    onChange={({ detail }) => setCapacityMode(detail.value as CapacityMode)}
                    items={[
                      {
                        value: "on-demand",
                        label: "On-demand",
                        description: "Pay per request. No capacity planning needed.",
                      },
                      {
                        value: "provisioned",
                        label: "Provisioned",
                        description: "Set read and write capacity units yourself.",
                      },
                    ]}
                  />
                </FormField>
                <Checkbox checked={pitr} onChange={({ detail }) => setPitr(detail.checked)}>
                  Point-in-time recovery (PITR)
                </Checkbox>
              </SpaceBetween>
            </Container>
          </SpaceBetween>
        </Form>
      </SpaceBetween>
    </form>
  );
}

function TableDetailView({
  table,
  tab,
  onTab,
  onBack,
  onTogglePitr,
  onRefresh,
  onAddReplica,
}: {
  table: GlobalTable;
  tab: TableTab;
  onTab: (tab: TableTab) => void;
  onBack: () => void;
  onTogglePitr: (enabled: boolean) => void;
  onRefresh: () => void;
  onAddReplica: () => void;
}) {
  return (
    <ContentLayout
      header={
        <Header variant="h1" description={`Amazon DynamoDB table in us-east-1`}>
          {table.name}
        </Header>
      }
    >
      <SpaceBetween size="l">
        <Crumbs items={[{ label: "Tables", onClick: onBack }, { label: table.name }]} />
        <Tabs
          activeTabId={tab}
          onChange={({ detail }) => onTab(detail.activeTabId as TableTab)}
          tabs={[
            {
              id: "overview",
              label: "Overview",
              content: (
                <SpaceBetween size="l">
                  <Container header={<Header variant="h2">Table details</Header>}>
                    <Details
                      columns={3}
                      items={[
                        { label: "Table name", value: table.name },
                        { label: "Status", value: table.status },
                        { label: "Partition key", value: `${table.partitionKey} (${table.keyType})` },
                        {
                          label: "Capacity mode",
                          value: table.capacityMode === "on-demand" ? "On-demand" : "Provisioned",
                        },
                        { label: "Created", value: formatDate(table.createdAt) },
                        { label: "Home Region", value: "us-east-1" },
                      ]}
                    />
                  </Container>
                  <Container header={<Header variant="h2">Point-in-time recovery</Header>}>
                    <SpaceBetween size="s">
                      <Box color="text-body-secondary">
                        PITR lets you restore the table to any second in the last 35 days. Global tables require it.
                      </Box>
                      <Toggle checked={table.pitr} onChange={({ detail }) => onTogglePitr(detail.checked)}>
                        Point-in-time recovery
                      </Toggle>
                    </SpaceBetween>
                  </Container>
                </SpaceBetween>
              ),
            },
            {
              id: "global",
              label: "Global tables",
              content: (
                <Container
                  header={
                    <Header
                      variant="h2"
                      actions={
                        <SpaceBetween direction="horizontal" size="xs">
                          <Button onClick={onRefresh} iconName="refresh">
                            Refresh
                          </Button>
                          <Button variant="primary" onClick={onAddReplica}>
                            Add replica
                          </Button>
                        </SpaceBetween>
                      }
                    >
                      Replicas
                    </Header>
                  }
                >
                  <SpaceBetween size="m">
                    <Alert type="info" header="Multi-Region replication">
                      Add a replica in US West (Oregon). It is created as CREATING and becomes ACTIVE after you choose
                      Refresh.
                    </Alert>
                    <Table
                      variant="embedded"
                      items={table.replicas}
                      columnDefinitions={[
                        { id: "region", header: "Region", cell: (replica) => replica.region, isRowHeader: true },
                        {
                          id: "status",
                          header: "Status",
                          cell: (replica) => (
                            <StatusIndicator type={replica.status === "ACTIVE" ? "success" : "pending"}>
                              {replica.status}
                            </StatusIndicator>
                          ),
                        },
                        { id: "added", header: "Added", cell: (replica) => formatDate(replica.addedAt) },
                      ]}
                    />
                  </SpaceBetween>
                </Container>
              ),
            },
            { id: "indexes", label: "Indexes", disabled: true, disabledReason: NOT_IN_LAB, content: null },
            { id: "monitor", label: "Monitor", disabled: true, disabledReason: NOT_IN_LAB, content: null },
            { id: "backups", label: "Backups", disabled: true, disabledReason: NOT_IN_LAB, content: null },
            { id: "additional", label: "Additional settings", disabled: true, disabledReason: NOT_IN_LAB, content: null },
          ]}
        />
      </SpaceBetween>
    </ContentLayout>
  );
}

function AddReplicaModal({
  table,
  onClose,
  onAdd,
}: {
  table: GlobalTable;
  onClose: () => void;
  onAdd: (region: Region) => string | null;
}) {
  const [region, setRegion] = useState<Region>("us-west-2");
  const [error, setError] = useState<string | null>(null);
  return (
    <Modal
      visible
      header="Add replica"
      onDismiss={onClose}
      closeAriaLabel="Close dialog"
      footer={
        <Box float="right">
          <SpaceBetween direction="horizontal" size="xs">
            <Button variant="link" onClick={onClose}>
              Cancel
            </Button>
            <Button variant="primary" onClick={() => setError(onAdd(region))}>
              Add replica
            </Button>
          </SpaceBetween>
        </Box>
      }
    >
      <SpaceBetween size="m">
        <Box>
          Create a replica of <strong>{table.name}</strong> in another Region. DynamoDB copies the table data and
          keeps it in sync.
        </Box>
        <FormField label="Region">
          <Select
            selectedOption={{ label: `${regionLabel(region)} (${region})`, value: region }}
            onChange={({ detail }) => setRegion((detail.selectedOption.value as Region) ?? "us-west-2")}
            options={REGION_OPTIONS.map((option) => ({
              label: `${option.label} (${option.value})`,
              value: option.value,
            }))}
          />
        </FormField>
        {error && <Alert type="error">{error}</Alert>}
      </SpaceBetween>
    </Modal>
  );
}

/* ---------------------------------------------------------------------- */
/* S3                                                                     */
/* ---------------------------------------------------------------------- */

function BucketsView({
  sim,
  onCreate,
  onOpen,
}: {
  sim: MultiRegionState;
  onCreate: () => void;
  onOpen: (name: string) => void;
}) {
  return (
    <ContentLayout
      header={
        <Header
          variant="h1"
          description="General purpose buckets store the product images and other assets for shop.example."
          actions={
            <Button variant="primary" onClick={onCreate}>
              Create bucket
            </Button>
          }
        >
          General purpose buckets
        </Header>
      }
    >
      <Table
        items={sim.buckets}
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
          { id: "region", header: "AWS Region", cell: (bucket) => bucket.region },
          {
            id: "versioning",
            header: "Versioning",
            cell: (bucket) => (
              <StatusIndicator type={bucket.versioning ? "success" : "stopped"}>
                {bucket.versioning ? "Enabled" : "Suspended"}
              </StatusIndicator>
            ),
          },
          {
            id: "replication",
            header: "Replication",
            cell: (bucket) =>
              bucket.replication ? `To ${bucket.replication.destinationBucket}` : "Not configured",
          },
        ]}
        header={<Header counter={`(${sim.buckets.length})`}>General purpose buckets</Header>}
        empty={
          <EmptyState
            title="No buckets"
            body="Create an assets bucket in us-east-1 and a replica bucket in us-west-2."
            action={<Button onClick={onCreate}>Create bucket</Button>}
          />
        }
      />
    </ContentLayout>
  );
}

function CreateBucketView({
  onCancel,
  onCreate,
}: {
  onCancel: () => void;
  onCreate: (input: { name: string; region: Region; versioning: boolean }) => string | null;
}) {
  const [name, setName] = useState("");
  const [region, setRegion] = useState<Region>("us-east-1");
  const [versioning, setVersioning] = useState("disabled");
  const [error, setError] = useState<string | null>(null);

  function submit(event: FormEvent) {
    event.preventDefault();
    setError(onCreate({ name, region, versioning: versioning === "enabled" }));
  }

  return (
    <form onSubmit={submit} noValidate>
      <SpaceBetween size="l">
        <Crumbs items={[{ label: "General purpose buckets", onClick: onCancel }, { label: "Create bucket" }]} />
        <Form
          header={<Header variant="h1">Create bucket</Header>}
          actions={<FormButtons onCancel={onCancel} submitLabel="Create bucket" />}
          errorText={error ?? undefined}
        >
          <SpaceBetween size="l">
            <Container header={<Header variant="h2">General configuration</Header>}>
              <SpaceBetween size="l">
                <FormField
                  label="Bucket name"
                  description="Use a name containing assets for the source bucket, or replica for the destination bucket."
                >
                  <Input value={name} onChange={({ detail }) => setName(detail.value)} placeholder="shop-assets" />
                </FormField>
                <FormField label="AWS Region">
                  <Select
                    selectedOption={{ label: `${regionLabel(region)} (${region})`, value: region }}
                    onChange={({ detail }) => setRegion((detail.selectedOption.value as Region) ?? "us-east-1")}
                    options={REGION_OPTIONS.map((option) => ({
                      label: `${option.label} (${option.value})`,
                      value: option.value,
                    }))}
                  />
                </FormField>
              </SpaceBetween>
            </Container>
            <Container header={<Header variant="h2">Bucket Versioning</Header>}>
              <RadioGroup
                value={versioning}
                onChange={({ detail }) => setVersioning(detail.value)}
                items={[
                  { value: "disabled", label: "Disable", description: "Objects have one version." },
                  {
                    value: "enabled",
                    label: "Enable",
                    description: "Keep multiple versions of an object. Required for replication.",
                  },
                ]}
              />
            </Container>
          </SpaceBetween>
        </Form>
      </SpaceBetween>
    </form>
  );
}

function BucketDetailView({
  bucket,
  tab,
  onTab,
  onBack,
  onEditVersioning,
  onCreateRule,
}: {
  bucket: Bucket;
  tab: BucketTab;
  onTab: (tab: BucketTab) => void;
  onBack: () => void;
  onEditVersioning: () => void;
  onCreateRule: () => void;
}) {
  return (
    <ContentLayout
      header={
        <Header variant="h1" description={`Amazon S3 bucket in ${bucket.region}`}>
          {bucket.name}
        </Header>
      }
    >
      <SpaceBetween size="l">
        <Crumbs items={[{ label: "General purpose buckets", onClick: onBack }, { label: bucket.name }]} />
        <Tabs
          activeTabId={tab}
          onChange={({ detail }) => onTab(detail.activeTabId as BucketTab)}
          tabs={[
            {
              id: "objects",
              label: "Objects",
              content: (
                <Container>
                  <EmptyState title="No objects" body="The app writes product assets here. Uploads are not part of this lab." />
                </Container>
              ),
            },
            {
              id: "properties",
              label: "Properties",
              content: (
                <SpaceBetween size="l">
                  <Container header={<Header variant="h2">Bucket details</Header>}>
                    <Details
                      columns={3}
                      items={[
                        { label: "Bucket name", value: bucket.name },
                        { label: "AWS Region", value: bucket.region },
                        { label: "Created", value: formatDate(bucket.createdAt) },
                      ]}
                    />
                  </Container>
                  <Container
                    header={
                      <Header
                        variant="h2"
                        actions={<Button onClick={onEditVersioning}>Edit</Button>}
                      >
                        Bucket Versioning
                      </Header>
                    }
                  >
                    <SpaceBetween size="s">
                      <StatusIndicator type={bucket.versioning ? "success" : "stopped"}>
                        {bucket.versioning ? "Enabled" : "Suspended"}
                      </StatusIndicator>
                      <Box color="text-body-secondary">
                        Versioning keeps multiple variants of an object. It must be enabled on both buckets before
                        replication can be configured.
                      </Box>
                    </SpaceBetween>
                  </Container>
                </SpaceBetween>
              ),
            },
            {
              id: "management",
              label: "Management",
              content: (
                <Container
                  header={
                    <Header
                      variant="h2"
                      actions={
                        <Button variant="primary" onClick={onCreateRule}>
                          Create replication rule
                        </Button>
                      }
                    >
                      Replication rules
                    </Header>
                  }
                >
                  <SpaceBetween size="m">
                    <Alert type="info">
                      Cross-Region Replication copies new object versions to a destination bucket in another Region.
                    </Alert>
                    {bucket.replication ? (
                      <Table
                        variant="embedded"
                        items={[bucket.replication]}
                        columnDefinitions={[
                          { id: "name", header: "Rule name", cell: (rule) => rule.name, isRowHeader: true },
                          {
                            id: "status",
                            header: "Status",
                            cell: (rule) => (
                              <StatusIndicator type={rule.enabled ? "success" : "stopped"}>
                                {rule.enabled ? "Enabled" : "Disabled"}
                              </StatusIndicator>
                            ),
                          },
                          { id: "destination", header: "Destination", cell: (rule) => `${rule.destinationBucket} (${rule.destinationRegion})` },
                          { id: "role", header: "IAM role", cell: (rule) => rule.roleArn.split("/").pop() },
                        ]}
                      />
                    ) : (
                      <EmptyState
                        title="No replication rules"
                        body="Create a rule to replicate this bucket to a versioned bucket in us-west-2."
                        action={<Button onClick={onCreateRule}>Create replication rule</Button>}
                      />
                    )}
                  </SpaceBetween>
                </Container>
              ),
            },
            { id: "permissions", label: "Permissions", disabled: true, disabledReason: NOT_IN_LAB, content: null },
            { id: "metrics", label: "Metrics", disabled: true, disabledReason: NOT_IN_LAB, content: null },
          ]}
        />
      </SpaceBetween>
    </ContentLayout>
  );
}

function CreateReplicationView({
  sim,
  bucket,
  onCancel,
  onCreate,
}: {
  sim: MultiRegionState;
  bucket: Bucket;
  onCancel: () => void;
  onCreate: (input: ReplicationInput) => string | null;
}) {
  const others = sim.buckets.filter((entry) => entry.name !== bucket.name);
  const [ruleName, setRuleName] = useState("");
  const [enabled, setEnabled] = useState(true);
  const [destination, setDestination] = useState(others[0]?.name ?? "");
  const [roleArn, setRoleArn] = useState("");
  const [error, setError] = useState<string | null>(null);
  const destinationBucket = findBucket(sim, destination);

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!destinationBucket) {
      setError("Create a destination bucket in us-west-2 first.");
      return;
    }
    setError(
      onCreate({
        sourceBucket: bucket.name,
        ruleName,
        destinationBucket: destinationBucket.name,
        destinationRegion: destinationBucket.region,
        roleArn,
        enabled,
      }),
    );
  }

  return (
    <form onSubmit={submit} noValidate>
      <SpaceBetween size="l">
        <Crumbs
          items={[
            { label: "General purpose buckets", onClick: () => undefined },
            { label: bucket.name, onClick: onCancel },
            { label: "Create replication rule" },
          ]}
        />
        <Form
          header={<Header variant="h1">Create replication rule</Header>}
          actions={<FormButtons onCancel={onCancel} submitLabel="Create replication rule" />}
          errorText={error ?? undefined}
        >
          <SpaceBetween size="l">
            {!bucket.versioning && (
              <Alert type="warning" header="Versioning is off">
                Enable versioning on {bucket.name} before you save the replication rule.
              </Alert>
            )}
            {others.length === 0 && (
              <Alert type="info" header="Create the destination bucket first">
                Create a second bucket in us-west-2 with a name containing replica, enable versioning, then return
                here.
              </Alert>
            )}
            <Container header={<Header variant="h2">Replication rule configuration</Header>}>
              <SpaceBetween size="l">
                <FormField label="Replication rule name">
                  <Input value={ruleName} onChange={({ detail }) => setRuleName(detail.value)} placeholder="replicate-all" />
                </FormField>
                <Checkbox checked={enabled} onChange={({ detail }) => setEnabled(detail.checked)}>
                  Status: Enabled
                </Checkbox>
                <FormField label="Source bucket">
                  <Input value={bucket.name} disabled />
                </FormField>
                <FormField label="Destination bucket" description="Choose a versioned bucket in us-west-2.">
                  <Select
                    selectedOption={
                      destinationBucket
                        ? { label: `${destinationBucket.name} (${destinationBucket.region})`, value: destinationBucket.name }
                        : null
                    }
                    onChange={({ detail }) => setDestination(detail.selectedOption.value ?? "")}
                    options={others.map((entry) => ({
                      label: `${entry.name} (${entry.region})${entry.versioning ? "" : ", versioning off"}`,
                      value: entry.name,
                    }))}
                    placeholder="Choose a destination bucket"
                  />
                </FormField>
                <FormField label="Destination Region">
                  <Input value={destinationBucket?.region ?? ""} disabled />
                </FormField>
                <FormField
                  label="IAM role"
                  description="The role must let S3 read this bucket and write the destination bucket."
                >
                  <Select
                    selectedOption={
                      roleArn
                        ? {
                            label: roleArn.split("/").pop() ?? roleArn,
                            value: roleArn,
                          }
                        : null
                    }
                    onChange={({ detail }) => setRoleArn(detail.selectedOption.value ?? "")}
                    options={[
                      {
                        label: REPLICATION_ROLE,
                        value: REPLICATION_ROLE_ARN,
                        description: "Allows S3 to read the source and replicate objects to the destination",
                      },
                      {
                        label: "read-only-role",
                        value: "arn:aws:iam::123456789012:role/read-only-role",
                        description: "Read access only. It cannot write replica objects.",
                      },
                    ]}
                    placeholder="Choose an IAM role"
                  />
                </FormField>
              </SpaceBetween>
            </Container>
          </SpaceBetween>
        </Form>
      </SpaceBetween>
    </form>
  );
}

function VersioningModal({
  bucket,
  onClose,
  onSave,
}: {
  bucket: Bucket;
  onClose: () => void;
  onSave: (enabled: boolean) => string | null;
}) {
  const [enabled, setEnabled] = useState(bucket.versioning);
  const [error, setError] = useState<string | null>(null);
  return (
    <Modal
      visible
      header={`Edit bucket versioning: ${bucket.name}`}
      onDismiss={onClose}
      closeAriaLabel="Close dialog"
      footer={
        <Box float="right">
          <SpaceBetween direction="horizontal" size="xs">
            <Button variant="link" onClick={onClose}>
              Cancel
            </Button>
            <Button variant="primary" onClick={() => setError(onSave(enabled))}>
              Save changes
            </Button>
          </SpaceBetween>
        </Box>
      }
    >
      <SpaceBetween size="m">
        <Box>
          Versioning must be enabled on both the source and destination buckets before you create a replication
          rule.
        </Box>
        <RadioGroup
          value={enabled ? "enabled" : "suspended"}
          onChange={({ detail }) => setEnabled(detail.value === "enabled")}
          items={[
            { value: "enabled", label: "Enable" },
            { value: "suspended", label: "Suspend" },
          ]}
        />
        {error && <Alert type="error">{error}</Alert>}
      </SpaceBetween>
    </Modal>
  );
}