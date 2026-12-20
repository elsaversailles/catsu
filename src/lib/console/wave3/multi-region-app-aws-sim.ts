import { dyn } from "../../labs/guide-text";
/**
 * Pure simulator for Lab 12 (multi-region-app) on AWS.
 *
 * Models the parts of the console the lab teaches: a DynamoDB global table
 * with an us-west-2 replica, versioned S3 buckets with Cross-Region
 * Replication, Route 53 public hosted zone with latency records and HTTP
 * health checks, a traffic simulator, and a simulated Region game day.
 *
 * Nothing here is random or time based. Replica creation and health checks
 * move forward only when the learner chooses Refresh, and the game day is an
 * explicit action so tests are deterministic.
 */

import type { LabTask } from "@/lib/labs/project";
import type { ProjectResource } from "@/lib/labs/types";

export const ACCOUNT_ID = "123456789012";
export const PRIMARY_REGION = "us-east-1";
export const SECONDARY_REGION = "us-west-2";
export const PRIMARY_LABEL = "US East (N. Virginia)";
export const SECONDARY_LABEL = "US West (Oregon)";

export const LAB_TABLE = "Orders";
export const LAB_PARTITION_KEY = "orderId";
export const LAB_ZONE = "shop.example";
export const LAB_RECORD = "api.shop.example";
export const LAB_TTL = 60;
export const LAB_HEALTH_PATH = "/health";
export const REPLICATION_ROLE = "s3-replication-role";
export const REPLICATION_ROLE_ARN = `arn:aws:iam::${ACCOUNT_ID}:role/${REPLICATION_ROLE}`;

export type Region = typeof PRIMARY_REGION | typeof SECONDARY_REGION;
export type KeyType = "S" | "N" | "B";
export type CapacityMode = "on-demand" | "provisioned";
export type ReplicaStatus = "CREATING" | "ACTIVE";
export type HealthStatus = "Healthy" | "Unhealthy";
export type RoutingPolicy = "Latency" | "Simple" | "Failover" | "Geolocation" | "Weighted";
export type RecordType = "A" | "AAAA" | "CNAME";

export interface RegionOption {
  value: Region;
  label: string;
  endpoint: string;
}

export const REGION_OPTIONS: RegionOption[] = [
  { value: PRIMARY_REGION, label: PRIMARY_LABEL, endpoint: "alb-east" },
  { value: SECONDARY_REGION, label: SECONDARY_LABEL, endpoint: "alb-west" },
];

export const regionLabel = (region: Region) =>
  REGION_OPTIONS.find((option) => option.value === region)?.label ?? region;

export const regionEndpoint = (region: Region) =>
  REGION_OPTIONS.find((option) => option.value === region)?.endpoint ?? region;

export interface RegionReplica {
  region: Region;
  status: ReplicaStatus;
  addedAt: string;
}

export interface GlobalTable {
  name: string;
  status: "ACTIVE";
  partitionKey: string;
  keyType: KeyType;
  capacityMode: CapacityMode;
  pitr: boolean;
  replicas: RegionReplica[];
  createdAt: string;
}

export interface ReplicationRule {
  id: string;
  name: string;
  sourceBucket: string;
  destinationBucket: string;
  destinationRegion: Region;
  roleArn: string;
  enabled: boolean;
  createdAt: string;
}

export interface Bucket {
  name: string;
  region: Region;
  versioning: boolean;
  replication: ReplicationRule | null;
  createdAt: string;
}

export interface HealthCheck {
  id: string;
  name: string;
  protocol: "HTTP" | "HTTPS";
  port: number;
  path: string;
  region: Region;
  target: string;
  createdAt: string;
}

export interface LatencyRecord {
  id: string;
  name: string;
  type: RecordType;
  routingPolicy: RoutingPolicy;
  region: Region;
  endpoint: string;
  ttl: number;
  healthCheckId: string | null;
}

export interface HostedZone {
  id: string;
  name: string;
  type: "public" | "private";
  records: LatencyRecord[];
  createdAt: string;
}

export type TrafficLocation = "North America" | "Europe" | "Asia Pacific";

export interface TrafficResult {
  location: TrafficLocation;
  query: string;
  answer: string;
  latencyMs: number;
  region: Region | null;
  httpStatus: number;
  nearestRegion: Region;
}

export interface TrafficTest {
  id: string;
  at: string;
  phase: "normal" | "failover" | "recovered";
  results: TrafficResult[];
}

export interface DnsQuery {
  at: string;
  query: string;
  answer: string;
  region: Region | null;
  note: string;
}

export interface OrderFlow {
  before: number;
  inFlight: number;
  after: number;
  replicated: number;
  lost: number;
}

export interface RecoveryReport {
  outageSeconds: number;
  requestsFailed: number;
  ordersLost: number;
  rtoSeconds: number;
}

export interface GameDay {
  started: boolean;
  outageRegion: Region;
  startedAt: string | null;
  refreshed: boolean;
  refreshedAt: string | null;
  restored: boolean;
  restoredAt: string | null;
  orders: OrderFlow;
  dnsQueries: DnsQuery[];
  failoverVerifiedAt: string | null;
  recoveryReport: RecoveryReport | null;
  rebalancedAt: string | null;
}

export interface MultiRegionState {
  tables: GlobalTable[];
  buckets: Bucket[];
  healthChecks: HealthCheck[];
  hostedZones: HostedZone[];
  trafficTests: TrafficTest[];
  gameDay: GameDay;
  routingVerifiedAt: string | null;
  nextId: number;
}

export type SimResult = { ok: true; state: MultiRegionState } | { ok: false; error: string };

const ok = (state: MultiRegionState): SimResult => ({ ok: true, state });
const fail = (error: string): SimResult => ({ ok: false, error });

const emptyGameDay = (): GameDay => ({
  started: false,
  outageRegion: PRIMARY_REGION,
  startedAt: null,
  refreshed: false,
  refreshedAt: null,
  restored: false,
  restoredAt: null,
  orders: { before: 0, inFlight: 0, after: 0, replicated: 0, lost: 0 },
  dnsQueries: [],
  failoverVerifiedAt: null,
  recoveryReport: null,
  rebalancedAt: null,
});

export function createInitialMultiRegionState(): MultiRegionState {
  return {
    tables: [],
    buckets: [],
    healthChecks: [],
    hostedZones: [],
    trafficTests: [],
    gameDay: emptyGameDay(),
    routingVerifiedAt: null,
    nextId: 1,
  };
}

/* ---------------------------------------------------------------------- */
/* Lookups                                                                */
/* ---------------------------------------------------------------------- */

export const findTable = (state: MultiRegionState, name: string) =>
  state.tables.find((table) => table.name === name);

export const findBucket = (state: MultiRegionState, name: string) =>
  state.buckets.find((bucket) => bucket.name === name);

export const findHealthCheck = (state: MultiRegionState, id: string | null) =>
  id ? state.healthChecks.find((check) => check.id === id) : undefined;

export const findHostedZone = (state: MultiRegionState, id: string) =>
  state.hostedZones.find((zone) => zone.id === id);

export const labHostedZone = (state: MultiRegionState) =>
  state.hostedZones.find((zone) => zone.name === LAB_ZONE && zone.type === "public");

export function healthCheckStatus(state: MultiRegionState, check: HealthCheck): HealthStatus {
  const outage = state.gameDay;
  if (outage.started && outage.refreshed && !outage.restored && check.region === outage.outageRegion) {
    return "Unhealthy";
  }
  return "Healthy";
}

export function replicationRoleOk(roleArn: string): boolean {
  return new RegExp(`^arn:aws:iam::${ACCOUNT_ID}:role/.*replication`, "i").test(roleArn.trim());
}

/* ---------------------------------------------------------------------- */
/* DynamoDB global table                                                  */
/* ---------------------------------------------------------------------- */

export interface CreateTableInput {
  name: string;
  partitionKey: string;
  keyType: KeyType;
  capacityMode: CapacityMode;
  pitr: boolean;
}

export const DEFAULT_CREATE_TABLE: CreateTableInput = {
  name: "",
  partitionKey: "",
  keyType: "S",
  capacityMode: "on-demand",
  pitr: false,
};

export const TABLE_NAME_RULE =
  "Table name must be between 3 and 255 characters, containing only letters, numbers, underscores (_), hyphens (-) and periods (.).";

export function createTable(state: MultiRegionState, input: CreateTableInput, now: string): SimResult {
  const name = input.name.trim();
  const partitionKey = input.partitionKey.trim();
  if (!name) {
    return fail("Enter a table name.");
  }
  if (name.length < 3 || name.length > 255 || !/^[A-Za-z0-9_.-]+$/.test(name)) {
    return fail(TABLE_NAME_RULE);
  }
  if (findTable(state, name)) {
    return fail(`Table already exists: ${name}`);
  }
  if (!partitionKey) {
    return fail("Enter a partition key name.");
  }
  if (partitionKey.length > 255) {
    return fail("The partition key name can be up to 255 characters.");
  }
  const table: GlobalTable = {
    name,
    status: "ACTIVE",
    partitionKey,
    keyType: input.keyType,
    capacityMode: input.capacityMode,
    pitr: input.pitr,
    replicas: [{ region: PRIMARY_REGION, status: "ACTIVE", addedAt: now }],
    createdAt: now,
  };
  return ok({ ...state, tables: [...state.tables, table] });
}

export function setTablePitr(state: MultiRegionState, tableName: string, enabled: boolean): SimResult {
  const table = findTable(state, tableName);
  if (!table) {
    return fail(`Requested resource not found: Table: ${tableName} not found`);
  }
  return ok({
    ...state,
    tables: state.tables.map((entry) => (entry.name === tableName ? { ...entry, pitr: enabled } : entry)),
  });
}

export function addReplica(state: MultiRegionState, tableName: string, region: Region, now: string): SimResult {
  const table = findTable(state, tableName);
  if (!table) {
    return fail(`Requested resource not found: Table: ${tableName} not found`);
  }
  if (!table.pitr) {
    return fail("Turn on point-in-time recovery before adding a replica. Global tables use PITR to replicate changes to the new Region.");
  }
  if (table.replicas.some((replica) => replica.region === region)) {
    return fail(`A replica already exists in ${regionLabel(region)} (${region}).`);
  }
  return ok({
    ...state,
    tables: state.tables.map((entry) =>
      entry.name === tableName
        ? { ...entry, replicas: [...entry.replicas, { region, status: "CREATING", addedAt: now }] }
        : entry,
    ),
  });
}

/** Creating a replica finishes the next time the learner chooses Refresh. */
export function refreshReplicas(state: MultiRegionState): MultiRegionState {
  return {
    ...state,
    tables: state.tables.map((table) => ({
      ...table,
      replicas: table.replicas.map((replica) =>
        replica.status === "CREATING" ? { ...replica, status: "ACTIVE" } : replica,
      ),
    })),
  };
}

/* ---------------------------------------------------------------------- */
/* S3 buckets and replication                                             */
/* ---------------------------------------------------------------------- */

export interface CreateBucketInput {
  name: string;
  region: Region;
  versioning: boolean;
}

export const BUCKET_NAME_RULE =
  "Bucket name must be between 3 and 63 characters, using only lowercase letters, numbers, dots (.) and hyphens (-).";

export function createBucket(state: MultiRegionState, input: CreateBucketInput, now: string): SimResult {
  const name = input.name.trim();
  if (name.length < 3 || name.length > 63 || !/^[a-z0-9][a-z0-9.-]*[a-z0-9]$/.test(name)) {
    return fail(BUCKET_NAME_RULE);
  }
  if (findBucket(state, name)) {
    return fail(`You already own a bucket named ${name}. Bucket names must be unique within this lab.`);
  }
  const bucket: Bucket = {
    name,
    region: input.region,
    versioning: input.versioning,
    replication: null,
    createdAt: now,
  };
  return ok({ ...state, buckets: [...state.buckets, bucket] });
}

export function setBucketVersioning(state: MultiRegionState, bucketName: string, enabled: boolean): SimResult {
  const bucket = findBucket(state, bucketName);
  if (!bucket) {
    return fail(`The bucket ${bucketName} does not exist.`);
  }
  return ok({
    ...state,
    buckets: state.buckets.map((entry) => (entry.name === bucketName ? { ...entry, versioning: enabled } : entry)),
  });
}

export interface ReplicationInput {
  sourceBucket: string;
  ruleName: string;
  destinationBucket: string;
  destinationRegion: Region;
  roleArn: string;
  enabled: boolean;
}

export function putBucketReplication(state: MultiRegionState, input: ReplicationInput, now: string): SimResult {
  const source = findBucket(state, input.sourceBucket);
  if (!source) {
    return fail(`The source bucket ${input.sourceBucket} does not exist.`);
  }
  if (!source.versioning) {
    return fail("Enable versioning on the source bucket before creating a replication rule.");
  }
  const destination = findBucket(state, input.destinationBucket);
  if (!destination) {
    return fail("The destination bucket does not exist. Create it in us-west-2 first, then try again.");
  }
  if (!destination.versioning) {
    return fail("Enable versioning on the destination bucket. S3 replication needs versioning on both buckets.");
  }
  if (destination.name === source.name) {
    return fail("The destination bucket must be different from the source bucket.");
  }
  if (destination.region === source.region) {
    return fail("Cross-Region Replication needs a destination bucket in a different Region. Choose a bucket in us-west-2.");
  }
  if (!input.ruleName.trim()) {
    return fail("Enter a replication rule name.");
  }
  if (!replicationRoleOk(input.roleArn)) {
    return fail(
      "The IAM role must let S3 read the source bucket and replicate objects to the destination. Choose the s3-replication-role.",
    );
  }
  const rule: ReplicationRule = {
    id: `rule-${state.nextId}`,
    name: input.ruleName.trim(),
    sourceBucket: source.name,
    destinationBucket: destination.name,
    destinationRegion: destination.region,
    roleArn: input.roleArn.trim(),
    enabled: input.enabled,
    createdAt: now,
  };
  return ok({
    ...state,
    nextId: state.nextId + 1,
    buckets: state.buckets.map((entry) => (entry.name === source.name ? { ...entry, replication: rule } : entry)),
  });
}

/* ---------------------------------------------------------------------- */
/* Route 53 health checks, hosted zones and records                       */
/* ---------------------------------------------------------------------- */

export interface HealthCheckInput {
  name: string;
  protocol: "HTTP" | "HTTPS";
  port: number;
  path: string;
  region: Region;
  target: string;
}

export function createHealthCheck(state: MultiRegionState, input: HealthCheckInput, now: string): SimResult {
  const name = input.name.trim();
  if (!name) {
    return fail("Enter a health check name.");
  }
  if (state.healthChecks.some((check) => check.name === name)) {
    return fail(`A health check named ${name} already exists.`);
  }
  if (!Number.isInteger(input.port) || input.port < 1 || input.port > 65535) {
    return fail("Port must be a whole number from 1 to 65535.");
  }
  const path = input.path.trim();
  if (!path.startsWith("/")) {
    return fail("The health check path must start with a slash, like /health.");
  }
  if (!input.target.trim()) {
    return fail("Choose the endpoint the health check monitors.");
  }
  const check: HealthCheck = {
    id: `hc-${state.nextId}`,
    name,
    protocol: input.protocol,
    port: input.port,
    path,
    region: input.region,
    target: input.target.trim(),
    createdAt: now,
  };
  return ok({ ...state, healthChecks: [...state.healthChecks, check], nextId: state.nextId + 1 });
}

export interface HostedZoneInput {
  name: string;
  type: "public" | "private";
}

export function createHostedZone(state: MultiRegionState, input: HostedZoneInput, now: string): SimResult {
  const name = input.name.trim().toLowerCase().replace(/\.$/, "");
  if (!/^[a-z0-9.-]+\.[a-z]{2,}$/.test(name)) {
    return fail("Enter a valid domain name, like shop.example.");
  }
  if (state.hostedZones.some((zone) => zone.name === name)) {
    return fail(`A hosted zone for ${name} already exists. Open it to add records.`);
  }
  const zone: HostedZone = {
    id: `Z${String(state.nextId).padStart(8, "0")}`,
    name,
    type: input.type,
    records: [],
    createdAt: now,
  };
  return ok({ ...state, hostedZones: [...state.hostedZones, zone], nextId: state.nextId + 1 });
}

export interface LatencyRecordInput {
  name: string;
  type: RecordType;
  routingPolicy: RoutingPolicy;
  region: Region;
  endpoint: string;
  ttl: number;
  healthCheckId: string | null;
}

export function createLatencyRecord(
  state: MultiRegionState,
  zoneId: string,
  input: LatencyRecordInput,
): SimResult {
  const zone = findHostedZone(state, zoneId);
  if (!zone) {
    return fail("The hosted zone no longer exists.");
  }
  const raw = input.name.trim().toLowerCase().replace(/\.$/, "");
  if (!raw) {
    return fail("Enter a record name.");
  }
  if (!Number.isInteger(input.ttl) || input.ttl < 1 || input.ttl > 172800) {
    return fail("TTL must be a whole number of seconds between 1 and 172800.");
  }
  if (!input.endpoint.trim()) {
    return fail("Enter the endpoint value for the record.");
  }
  if (input.healthCheckId && !findHealthCheck(state, input.healthCheckId)) {
    return fail("The selected health check no longer exists. Choose another health check.");
  }
  const name = raw.includes(".") ? raw : `${raw}.${zone.name}`;
  const record: LatencyRecord = {
    id: `rec-${state.nextId}`,
    name,
    type: input.type,
    routingPolicy: input.routingPolicy,
    region: input.region,
    endpoint: input.endpoint.trim(),
    ttl: input.ttl,
    healthCheckId: input.healthCheckId,
  };
  const duplicate = zone.records.some(
    (entry) =>
      entry.name === record.name &&
      entry.type === record.type &&
      entry.routingPolicy === record.routingPolicy &&
      entry.region === record.region &&
      entry.endpoint === record.endpoint &&
      entry.ttl === record.ttl &&
      entry.healthCheckId === record.healthCheckId,
  );
  if (duplicate) {
    return fail("That record already exists in the hosted zone.");
  }
  return ok({
    ...state,
    nextId: state.nextId + 1,
    hostedZones: state.hostedZones.map((entry) =>
      entry.id === zoneId ? { ...entry, records: [...entry.records, record] } : entry,
    ),
  });
}

/* ---------------------------------------------------------------------- */
/* Routing and traffic simulation                                         */
/* ---------------------------------------------------------------------- */

interface LocationPlan {
  location: TrafficLocation;
  nearest: Region;
  order: Region[];
  latency: [number, number];
}

const LOCATION_PLANS: LocationPlan[] = [
  { location: "North America", nearest: PRIMARY_REGION, order: [PRIMARY_REGION, SECONDARY_REGION], latency: [18, 46] },
  { location: "Europe", nearest: PRIMARY_REGION, order: [PRIMARY_REGION, SECONDARY_REGION], latency: [74, 121] },
  { location: "Asia Pacific", nearest: SECONDARY_REGION, order: [SECONDARY_REGION, PRIMARY_REGION], latency: [88, 132] },
];

export const TRAFFIC_LOCATIONS = LOCATION_PLANS.map((plan) => plan.location);

function latencyRecords(state: MultiRegionState, region: Region): LatencyRecord[] {
  const zone = labHostedZone(state);
  return (
    zone?.records.filter(
      (record) =>
        record.name === LAB_RECORD &&
        record.type === "A" &&
        record.routingPolicy === "Latency" &&
        record.region === region,
    ) ?? []
  );
}

function resolveLocation(state: MultiRegionState, plan: LocationPlan): TrafficResult {
  for (const [index, region] of plan.order.entries()) {
    for (const record of latencyRecords(state, region)) {
      const check = findHealthCheck(state, record.healthCheckId);
      if (!check || healthCheckStatus(state, check) !== "Healthy") continue;
      return {
        location: plan.location,
        query: LAB_RECORD,
        answer: record.endpoint,
        latencyMs: plan.latency[index],
        region,
        httpStatus: 200,
        nearestRegion: plan.nearest,
      };
    }
  }
  return {
    location: plan.location,
    query: LAB_RECORD,
    answer: "No healthy record",
    latencyMs: 0,
    region: null,
    httpStatus: 503,
    nearestRegion: plan.nearest,
  };
}

export function lastTrafficTest(state: MultiRegionState): TrafficTest | undefined {
  return state.trafficTests[state.trafficTests.length - 1];
}

function bothRegionsHealthy(state: MultiRegionState): boolean {
  return REGION_OPTIONS.every((option) => {
    const check = state.healthChecks.find(
      (entry) => entry.region === option.value && healthCheckStatus(state, entry) === "Healthy",
    );
    return Boolean(check);
  });
}

export function runTrafficTest(state: MultiRegionState, now: string): SimResult {
  if (!labHostedZone(state)) {
    return fail(`Create the public hosted zone ${LAB_ZONE} and its latency records before running a traffic test.`);
  }
  const results = LOCATION_PLANS.map((plan) => resolveLocation(state, plan));
  const phase: TrafficTest["phase"] = state.gameDay.restored
    ? "recovered"
    : state.gameDay.started
      ? "failover"
      : "normal";
  const test: TrafficTest = { id: `tt-${state.nextId}`, at: now, phase, results };
  let next: MultiRegionState = {
    ...state,
    trafficTests: [...state.trafficTests, test],
    nextId: state.nextId + 1,
  };
  const allNearest = results.every(
    (result) => result.httpStatus === 200 && result.region !== null && result.region === result.nearestRegion,
  );
  if (!next.routingVerifiedAt && allNearest && bothRegionsHealthy(next)) {
    next = { ...next, routingVerifiedAt: now };
  }
  const outage = next.gameDay;
  const allWest = results.every((result) => result.httpStatus === 200 && result.region === SECONDARY_REGION);
  if (
    !outage.failoverVerifiedAt &&
    outage.started &&
    outage.refreshed &&
    !outage.restored &&
    allWest &&
    outage.orders.lost === 0
  ) {
    next = { ...next, gameDay: { ...outage, failoverVerifiedAt: now } };
  }
  const recovered = next.gameDay;
  const balanced =
    results.every((result) => result.httpStatus === 200) &&
    new Set(results.map((result) => result.region)).size === 2;
  if (recovered.restored && !recovered.rebalancedAt && balanced) {
    next = { ...next, gameDay: { ...recovered, rebalancedAt: now } };
  }
  return ok(next);
}

/* ---------------------------------------------------------------------- */
/* Game day                                                               */
/* ---------------------------------------------------------------------- */

export function startGameDay(state: MultiRegionState, now: string): SimResult {
  if (!routingComplete(state)) {
    return fail(
      "Finish the Route 53 setup first: a public shop.example hosted zone, HTTP /health checks and latency records for both Regions with TTL 60.",
    );
  }
  if (state.gameDay.started) {
    return fail("The game day has already run. Restore the Region and review the recovery report.");
  }
  const gameDay: GameDay = {
    ...emptyGameDay(),
    started: true,
    startedAt: now,
    // Six writes were in flight when us-east-1 failed. Global tables had
    // already replicated them, so the retry in us-west-2 loses nothing.
    orders: { before: 1284, inFlight: 6, after: 1290, replicated: 1290, lost: 0 },
  };
  return ok({ ...state, gameDay });
}

export function refreshHealthChecks(state: MultiRegionState, now: string): SimResult {
  const gameDay = state.gameDay;
  if (!gameDay.started || gameDay.restored || gameDay.refreshed) {
    return ok(state);
  }
  const refreshed: GameDay = { ...gameDay, refreshed: true, refreshedAt: now };
  const next: MultiRegionState = { ...state, gameDay: refreshed };
  const dnsQueries = LOCATION_PLANS.map((plan) => {
    const result = resolveLocation(next, plan);
    return {
      at: now,
      query: LAB_RECORD,
      answer: result.answer,
      region: result.region,
      note: `${regionLabel(PRIMARY_REGION)} health check is Unhealthy; ${result.region ? `answered from ${result.region}` : "no healthy answer"}`,
    };
  });
  return ok({ ...next, gameDay: { ...refreshed, dnsQueries } });
}

export function restoreRegion(state: MultiRegionState, now: string): SimResult {
  const gameDay = state.gameDay;
  if (!gameDay.started) {
    return fail("Start the game day before restoring a Region.");
  }
  if (gameDay.restored) {
    return fail("us-east-1 has already been restored.");
  }
  if (!gameDay.refreshed) {
    return fail("Refresh the health checks first so the outage is visible before you restore the Region.");
  }
  const report: RecoveryReport = {
    outageSeconds: 180,
    requestsFailed: 0,
    ordersLost: gameDay.orders.lost,
    rtoSeconds: 60,
  };
  return ok({
    ...state,
    gameDay: {
      ...gameDay,
      restored: true,
      restoredAt: now,
      recoveryReport: report,
    },
  });
}

/* ---------------------------------------------------------------------- */
/* Lab tasks and project resources                                        */
/* ---------------------------------------------------------------------- */

export function labTable(state: MultiRegionState): GlobalTable | undefined {
  return state.tables.find(
    (table) =>
      table.name === LAB_TABLE &&
      table.partitionKey === LAB_PARTITION_KEY &&
      table.keyType === "S" &&
      table.capacityMode === "on-demand",
  );
}

function replicaActive(table: GlobalTable | undefined, region: Region): boolean {
  return Boolean(table?.replicas.some((replica) => replica.region === region && replica.status === "ACTIVE"));
}

function assetsReplicationReady(state: MultiRegionState): boolean {
  const source = state.buckets.find(
    (bucket) =>
      bucket.region === PRIMARY_REGION &&
      bucket.name.includes("assets") &&
      bucket.versioning &&
      bucket.replication?.enabled,
  );
  const rule = source?.replication;
  if (!source || !rule || !replicationRoleOk(rule.roleArn)) return false;
  const destination = findBucket(state, rule.destinationBucket);
  return Boolean(
    destination &&
      destination.region === SECONDARY_REGION &&
      destination.name.includes("replica") &&
      destination.versioning,
  );
}

function recordReady(state: MultiRegionState, region: Region): boolean {
  return latencyRecords(state, region).some((record) => {
    if (record.endpoint !== regionEndpoint(region) || record.ttl !== LAB_TTL) return false;
    const check = findHealthCheck(state, record.healthCheckId);
    return Boolean(
      check &&
        check.region === region &&
        check.protocol === "HTTP" &&
        check.path === LAB_HEALTH_PATH,
    );
  });
}

export function routingComplete(state: MultiRegionState): boolean {
  return Boolean(labHostedZone(state) && recordReady(state, PRIMARY_REGION) && recordReady(state, SECONDARY_REGION));
}

function replicaHint(state: MultiRegionState): string | null {
  const named = state.tables.find((table) => table.name === LAB_TABLE);
  const loose = state.tables.find((table) => table.name.toLowerCase() === LAB_TABLE.toLowerCase());
  if (!named) {
    return loose
      ? `Table names are case-sensitive. Create the table as ${dyn(LAB_TABLE)}, not ${dyn(loose.name)}.`
      : `In DynamoDB, create a table named ${dyn(LAB_TABLE)} with partition key ${dyn(LAB_PARTITION_KEY)} (String), on-demand capacity and point-in-time recovery.`;
  }
  if (named.partitionKey !== LAB_PARTITION_KEY) {
    return `The partition key is ${dyn(named.partitionKey)}. The order app looks up orders by ${dyn(LAB_PARTITION_KEY)}, so create the table again with ${dyn(LAB_PARTITION_KEY)} (String).`;
  }
  if (named.keyType !== "S") {
    return "Order IDs are text like order-1001. Use the String key type for orderId.";
  }
  if (named.capacityMode !== "on-demand") {
    return "The table uses provisioned capacity. A new app with unknown traffic fits on-demand. Create the table with on-demand capacity.";
  }
  if (!named.pitr) {
    return "Turn on point-in-time recovery (PITR) on the Orders table. Global tables need PITR before a replica can be added.";
  }
  if (!replicaActive(named, SECONDARY_REGION)) {
    return "On the Orders table, open the Global tables tab, choose Add replica for US West (Oregon), then choose Refresh until the replica status is ACTIVE.";
  }
  const source = state.buckets.find((bucket) => bucket.name.includes("assets"));
  if (!source) {
    return "In S3, create a bucket whose name contains assets in us-east-1, then enable bucket versioning.";
  }
  if (!source.versioning) {
    return `Enable bucket versioning on ${dyn(source.name)}. Replication needs versioning on the source bucket.`;
  }
  const destination = state.buckets.find((bucket) => bucket.name.includes("replica"));
  if (!destination) {
    return "Create a destination bucket whose name contains replica in us-west-2, and enable versioning on it too.";
  }
  if (destination.region !== SECONDARY_REGION) {
    return `The destination bucket is in ${dyn(destination.region)}. Create the replica bucket in us-west-2.`;
  }
  if (!destination.versioning) {
    return `Enable bucket versioning on ${dyn(destination.name)} before creating the replication rule.`;
  }
  if (!source.replication) {
    return `On ${dyn(source.name)}, open Management and create a replication rule to ${dyn(destination.name)} using the s3-replication-role.`;
  }
  if (!source.replication.enabled) {
    return "Enable the replication rule on the assets bucket.";
  }
  if (!replicationRoleOk(source.replication.roleArn)) {
    return "The replication rule needs the s3-replication-role so S3 can read the source and write the destination.";
  }
  return "Check that the replica bucket name contains replica, is in us-west-2 and has versioning enabled.";
}

function routingHint(state: MultiRegionState): string | null {
  const zone = state.hostedZones.find((entry) => entry.name === LAB_ZONE);
  if (!zone) {
    return `In Route 53, create a public hosted zone for ${dyn(LAB_ZONE)}.`;
  }
  if (zone.type !== "public") {
    return "The hosted zone is private. Create a public hosted zone so internet clients can resolve api.shop.example.";
  }
  const checks = state.healthChecks.filter((check) => check.protocol === "HTTP" && check.path === LAB_HEALTH_PATH);
  if (checks.length < 2) {
    return "Create one HTTP health check with path /health for each Region before creating the records.";
  }
  for (const option of REGION_OPTIONS) {
    const records = zone.records.filter(
      (entry) => entry.name === LAB_RECORD && entry.type === "A" && entry.routingPolicy === "Latency" && entry.region === option.value,
    );
    if (records.length === 0) {
      return `Create a latency A record for ${dyn(LAB_RECORD)} in ${dyn(option.value)}, pointing to ${dyn(option.endpoint)}.`;
    }
    const record = records[0];
    if (record.endpoint !== option.endpoint) {
      return `The ${dyn(option.value)} record points to ${dyn(record.endpoint)}. Point it to ${dyn(option.endpoint)}.`;
    }
    if (record.ttl !== LAB_TTL) {
      return `The ${dyn(option.value)} record has TTL ${dyn(record.ttl)}. Use TTL 60 so resolvers notice a failover quickly.`;
    }
    const check = findHealthCheck(state, record.healthCheckId);
    if (!check) {
      return `Associate the ${dyn(option.value)} latency record with its HTTP /health health check.`;
    }
    if (check.region !== option.value || check.path !== LAB_HEALTH_PATH || check.protocol !== "HTTP") {
      return `The health check on the ${dyn(option.value)} record must be an HTTP /health check for ${dyn(option.value)}.`;
    }
  }
  return "Check that both latency records are type A, use TTL 60 and have a health check in the same Region.";
}

export function multiRegionAppAwsTasks(state: MultiRegionState): LabTask[] {
  const table = labTable(state);
  const replicaDone = Boolean(
    table && table.pitr && replicaActive(table, PRIMARY_REGION) && replicaActive(table, SECONDARY_REGION),
  );
  const s3Done = assetsReplicationReady(state);
  const gameDay = state.gameDay;
  return [
    {
      id: "create-replica",
      title: "Replicate the data tier",
      detail:
        "Create the Orders table with partition key orderId (String), on-demand capacity and PITR, then add an ACTIVE us-west-2 replica from the Global tables tab. Create versioned S3 buckets for assets and replica, with a Cross-Region Replication rule to us-west-2.",
      done: replicaDone && s3Done,
      hint: replicaDone && s3Done ? null : replicaHint(state),
    },
    {
      id: "configure-global-routing",
      title: "Route users to both Regions",
      detail:
        "Create the public shop.example hosted zone, one HTTP /health check per Region, and two latency A records for api.shop.example (alb-east and alb-west), each with its health check and TTL 60.",
      done: routingComplete(state),
      hint: routingComplete(state) ? null : routingHint(state),
    },
    {
      id: "verify-routing",
      title: "Test global routing",
      detail:
        "Open the Route 53 traffic simulator and run a test. North America, Europe and Asia Pacific must all receive HTTP 200 from their nearest healthy Region.",
      done: Boolean(state.routingVerifiedAt),
      hint: state.routingVerifiedAt
        ? null
        : "Open Traffic simulator and choose Run traffic test. Each location must answer 200 from its nearest healthy Region.",
    },
    {
      id: "failover-region",
      title: "Survive a Region outage",
      detail:
        "On Hosted zones choose Start game day (simulated), then Refresh so the us-east-1 health check turns Unhealthy. Run the traffic test again and confirm every location is served by us-west-2 with zero lost orders.",
      done: Boolean(gameDay.failoverVerifiedAt),
      hint: gameDay.failoverVerifiedAt
        ? null
        : !gameDay.started
          ? "On the Route 53 Hosted zones page, choose Start game day (simulated)."
          : !gameDay.refreshed
            ? "Choose Refresh on Hosted zones. After a simulated 60 seconds, the us-east-1 health check becomes Unhealthy."
            : "Run the traffic test again. Every location must be served by us-west-2 while the us-east-1 health check is Unhealthy.",
    },
    {
      id: "restore-region",
      title: "Recover and prove resilience",
      detail:
        "Choose Restore Region on Hosted zones, read the recovery report, then run the traffic test again to show both Regions healthy and latency routing balanced.",
      done: Boolean(gameDay.restored && gameDay.recoveryReport && gameDay.rebalancedAt),
      hint:
        gameDay.restored && gameDay.recoveryReport && gameDay.rebalancedAt
          ? null
          : !gameDay.restored
            ? "Choose Restore Region on Hosted zones, then run the traffic test again."
            : "Run the traffic test again after the restore. Both Regions must be healthy and serving traffic.",
    },
  ];
}

export function multiRegionAppAwsResources(state: MultiRegionState): ProjectResource[] {
  const table = labTable(state) ?? findTable(state, LAB_TABLE);
  const source = state.buckets.find((bucket) => bucket.name.includes("assets") && bucket.replication);
  const destination = source?.replication ? findBucket(state, source.replication.destinationBucket) : undefined;
  const zone = labHostedZone(state);
  const checks = state.healthChecks.filter(
    (check) => check.protocol === "HTTP" && check.path === LAB_HEALTH_PATH,
  );
  const gameDay = state.gameDay;
  const report = gameDay.recoveryReport;
  return [
    {
      label: "Global table",
      value: table
        ? `${table.name} (orderId String, on-demand, PITR ${table.pitr ? "on" : "off"}, replicas us-east-1 + us-west-2 ${replicaActive(table, SECONDARY_REGION) ? "ACTIVE" : "pending"})`
        : "Not created",
    },
    {
      label: "S3 replication",
      value:
        source && destination
          ? `${source.name} -> ${destination.name} (${destination.region}, versioned, Cross-Region Replication)`
          : "Not configured",
    },
    {
      label: "Hosted zone",
      value: zone
        ? `${zone.name} (public), ${LAB_RECORD} latency A records alb-east/alb-west, TTL 60`
        : "Not created",
    },
    {
      label: "Health checks",
      value:
        checks.length > 0
          ? checks.map((check) => `${check.name} (HTTP ${check.path}, ${check.region})`).join("; ")
          : "Not created",
    },
    {
      label: "Failover result",
      value: gameDay.failoverVerifiedAt
        ? `us-east-1 outage: all locations served by us-west-2, ${gameDay.orders.lost} orders lost`
        : "Not tested",
    },
    {
      label: "RPO / RTO",
      value: report
        ? `RPO ${report.ordersLost} orders, RTO ${report.rtoSeconds} s, outage ${report.outageSeconds} s, requests failed ${report.requestsFailed}`
        : "Not measured",
    },
  ];
}