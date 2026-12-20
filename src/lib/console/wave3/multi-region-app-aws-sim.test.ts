import { plainGuideText } from "@/lib/labs/guide-text";
import { describe, expect, it } from "vitest";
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
  healthCheckStatus,
  LAB_HEALTH_PATH,
  LAB_TTL,
  lastTrafficTest,
  multiRegionAppAwsResources,
  multiRegionAppAwsTasks,
  putBucketReplication,
  refreshHealthChecks,
  refreshReplicas,
  REPLICATION_ROLE_ARN,
  restoreRegion,
  runTrafficTest,
  setBucketVersioning,
  setTablePitr,
  startGameDay,
  type MultiRegionState,
  type SimResult,
} from "./multi-region-app-aws-sim";

const NOW = "2025-06-02T09:00:00.000Z";
const LATER = "2025-06-02T09:01:00.000Z";

function ok(result: SimResult): MultiRegionState {
  if (!result.ok) throw new Error(result.error);
  return result.state;
}

function fail(result: SimResult): string {
  if (result.ok) throw new Error("Expected the action to fail");
  return result.error;
}

const done = (state: MultiRegionState, id: string) =>
  multiRegionAppAwsTasks(state).find((task) => task.id === id)!;

function withTable(state = createInitialMultiRegionState()): MultiRegionState {
  return ok(
    createTable(
      state,
      { name: "Orders", partitionKey: "orderId", keyType: "S", capacityMode: "on-demand", pitr: true },
      NOW,
    ),
  );
}

function withGlobalTable(state = createInitialMultiRegionState()): MultiRegionState {
  const table = withTable(state);
  return refreshReplicas(ok(addReplica(table, "Orders", "us-west-2", NOW)));
}

function withBuckets(state = createInitialMultiRegionState()): MultiRegionState {
  let next = ok(createBucket(state, { name: "shop-assets", region: "us-east-1", versioning: true }, NOW));
  next = ok(createBucket(next, { name: "shop-assets-replica", region: "us-west-2", versioning: true }, NOW));
  return ok(
    putBucketReplication(
      next,
      {
        sourceBucket: "shop-assets",
        ruleName: "replicate-all",
        destinationBucket: "shop-assets-replica",
        destinationRegion: "us-west-2",
        roleArn: REPLICATION_ROLE_ARN,
        enabled: true,
      },
      NOW,
    ),
  );
}

function withDataTier(state = createInitialMultiRegionState()): MultiRegionState {
  return withBuckets(withGlobalTable(state));
}

function withZone(state: MultiRegionState): { state: MultiRegionState; zoneId: string } {
  const next = ok(createHostedZone(state, { name: "shop.example", type: "public" }, NOW));
  return { state: next, zoneId: next.hostedZones[0].id };
}

function withHealthChecks(state: MultiRegionState): MultiRegionState {
  let next = ok(
    createHealthCheck(
      state,
      { name: "api-east-health", protocol: "HTTP", port: 80, path: "/health", region: "us-east-1", target: "alb-east" },
      NOW,
    ),
  );
  next = ok(
    createHealthCheck(
      next,
      { name: "api-west-health", protocol: "HTTP", port: 80, path: "/health", region: "us-west-2", target: "alb-west" },
      NOW,
    ),
  );
  return next;
}

function withRouting(state = withDataTier()): MultiRegionState {
  const zoned = withZone(state);
  let next = withHealthChecks(zoned.state);
  for (const [region, endpoint, check] of [
    ["us-east-1", "alb-east", "api-east-health"],
    ["us-west-2", "alb-west", "api-west-health"],
  ] as const) {
    const healthCheckId = next.healthChecks.find((entry) => entry.name === check)!.id;
    next = ok(
      createLatencyRecord(
        next,
        zoned.zoneId,
        { name: "api", type: "A", routingPolicy: "Latency", region, endpoint, ttl: LAB_TTL, healthCheckId },
      ),
    );
  }
  return next;
}

describe("multi-region simulator: data tier", () => {
  it("teaches the table settings", () => {
    const empty = createInitialMultiRegionState();
    expect(
      fail(createTable(empty, { name: "", partitionKey: "orderId", keyType: "S", capacityMode: "on-demand", pitr: false }, NOW)),
    ).toMatch(/table name/i);
    expect(
      fail(createTable(empty, { name: "Orders", partitionKey: "", keyType: "S", capacityMode: "on-demand", pitr: false }, NOW)),
    ).toMatch(/partition key/);
    const state = withTable();
    expect(
      fail(createTable(state, { name: "Orders", partitionKey: "orderId", keyType: "S", capacityMode: "on-demand", pitr: true }, NOW)),
    ).toMatch(/already exists/);
  });

  it("creates the replica as CREATING and activates it on Refresh", () => {
    let state = withTable();
    state = ok(setTablePitr(state, "Orders", false));
    expect(fail(addReplica(state, "Orders", "us-west-2", NOW))).toMatch(/point-in-time recovery/);
    state = ok(setTablePitr(state, "Orders", true));
    state = ok(addReplica(state, "Orders", "us-west-2", NOW));
    expect(state.tables[0].replicas.find((replica) => replica.region === "us-west-2")?.status).toBe("CREATING");
    expect(fail(addReplica(state, "Orders", "us-west-2", NOW))).toMatch(/already exists/);
    state = refreshReplicas(state);
    expect(state.tables[0].replicas.every((replica) => replica.status === "ACTIVE")).toBe(true);
  });

  it("requires versioned buckets, another Region and the replication role", () => {
    let state = ok(
      createBucket(createInitialMultiRegionState(), { name: "shop-assets", region: "us-east-1", versioning: false }, NOW),
    );
    state = ok(createBucket(state, { name: "shop-assets-replica", region: "us-west-2", versioning: true }, NOW));
    const input = {
      sourceBucket: "shop-assets",
      ruleName: "all",
      destinationBucket: "shop-assets-replica",
      destinationRegion: "us-west-2" as const,
      roleArn: REPLICATION_ROLE_ARN,
      enabled: true,
    };
    expect(fail(putBucketReplication(state, input, NOW))).toMatch(/versioning on the source/);
    state = ok(setBucketVersioning(state, "shop-assets", true));
    state = ok(setBucketVersioning(state, "shop-assets-replica", false));
    expect(fail(putBucketReplication(state, input, NOW))).toMatch(/versioning on the destination/);
    state = ok(setBucketVersioning(state, "shop-assets-replica", true));
    expect(
      fail(putBucketReplication(state, { ...input, roleArn: "arn:aws:iam::123456789012:role/read-only-role" }, NOW)),
    ).toMatch(/s3-replication-role/);
    const next = ok(putBucketReplication(state, input, NOW));
    expect(findBucket(next, "shop-assets")?.replication?.destinationBucket).toBe("shop-assets-replica");
  });

  it("finishes task 1 only when the global table and replicated buckets are ready", () => {
    let state = withGlobalTable();
    expect(done(state, "create-replica").done).toBe(false);
    expect(plainGuideText(done(state, "create-replica").hint ?? "")).toMatch(/assets/);
    state = withBuckets(state);
    expect(done(state, "create-replica").done).toBe(true);
  });
});

describe("multi-region simulator: routing", () => {
  it("validates hosted zones, health checks and records", () => {
    const empty = createInitialMultiRegionState();
    expect(fail(createHostedZone(empty, { name: "not a domain", type: "public" }, NOW))).toMatch(/valid domain/);
    const zoned = withZone(empty);
    expect(fail(createHostedZone(zoned.state, { name: "shop.example", type: "public" }, NOW))).toMatch(/already exists/);
    expect(
      fail(
        createHealthCheck(
          zoned.state,
          { name: "bad", protocol: "HTTP", port: 80, path: "health", region: "us-east-1", target: "alb-east" },
          NOW,
        ),
      ),
    ).toMatch(/start with a slash/);
    expect(
      fail(
        createLatencyRecord(
          zoned.state,
          zoned.zoneId,
          {
            name: "api",
            type: "A",
            routingPolicy: "Latency",
            region: "us-east-1",
            endpoint: "alb-east",
            ttl: 60,
            healthCheckId: "hc-missing",
          },
        ),
      ),
    ).toMatch(/no longer exists/);
    expect(fail(runTrafficTest(empty, NOW))).toMatch(/hosted zone/);
  });

  it("requires a health-checked latency record in each Region at TTL 60", () => {
    const zoned = withZone(withDataTier());
    let state = withHealthChecks(zoned.state);
    expect(done(state, "configure-global-routing").done).toBe(false);
    const east = state.healthChecks.find((entry) => entry.name === "api-east-health")!;
    state = ok(
      createLatencyRecord(
        state,
        zoned.zoneId,
        {
          name: "api",
          type: "A",
          routingPolicy: "Latency",
          region: "us-east-1",
          endpoint: "alb-east",
          ttl: 300,
          healthCheckId: east.id,
        },
      ),
    );
    expect(plainGuideText(done(state, "configure-global-routing").hint ?? "")).toMatch(/TTL 300/);
    const west = state.healthChecks.find((entry) => entry.name === "api-west-health")!;
    state = ok(
      createLatencyRecord(
        state,
        zoned.zoneId,
        {
          name: "api",
          type: "A",
          routingPolicy: "Latency",
          region: "us-west-2",
          endpoint: "alb-west",
          ttl: 60,
          healthCheckId: west.id,
        },
      ),
    );
    expect(done(state, "configure-global-routing").done).toBe(false);
    state = ok(
      createLatencyRecord(
        state,
        zoned.zoneId,
        {
          name: "api",
          type: "A",
          routingPolicy: "Latency",
          region: "us-east-1",
          endpoint: "alb-east",
          ttl: 60,
          healthCheckId: east.id,
        },
      ),
    );
    expect(done(state, "configure-global-routing").done).toBe(true);
    expect(findHealthCheck(state, east.id)?.path).toBe(LAB_HEALTH_PATH);
  });

  it("routes each location to the nearest healthy Region", () => {
    let state = withRouting();
    state = ok(runTrafficTest(state, NOW));
    const test = lastTrafficTest(state)!;
    expect(test.results.map((result) => [result.location, result.region, result.httpStatus])).toEqual([
      ["North America", "us-east-1", 200],
      ["Europe", "us-east-1", 200],
      ["Asia Pacific", "us-west-2", 200],
    ]);
    expect(
      test.results.every(
        (result) => result.answer === (result.region === "us-east-1" ? "alb-east" : "alb-west"),
      ),
    ).toBe(true);
    expect(done(state, "verify-routing").done).toBe(true);
  });
});

describe("multi-region simulator: game day and recovery", () => {
  it("fails the game day until routing exists", () => {
    const state = createInitialMultiRegionState();
    expect(fail(startGameDay(state, NOW))).toMatch(/Finish the Route 53 setup/);
    expect(fail(restoreRegion(state, NOW))).toMatch(/Start the game day/);
  });

  it("turns the us-east-1 health check Unhealthy after Refresh and moves every location", () => {
    let state = withRouting();
    state = ok(runTrafficTest(state, NOW));
    state = ok(startGameDay(state, LATER));
    expect(state.gameDay.orders).toMatchObject({ inFlight: 6, lost: 0 });
    expect(state.healthChecks.every((check) => healthCheckStatus(state, check) === "Healthy")).toBe(true);
    state = ok(refreshHealthChecks(state, LATER));
    expect(healthCheckStatus(state, state.healthChecks.find((check) => check.region === "us-east-1")!)).toBe(
      "Unhealthy",
    );
    expect(healthCheckStatus(state, state.healthChecks.find((check) => check.region === "us-west-2")!)).toBe(
      "Healthy",
    );
    expect(state.gameDay.dnsQueries).toHaveLength(3);
    expect(state.gameDay.dnsQueries.every((query) => query.region === "us-west-2")).toBe(true);
    state = ok(runTrafficTest(state, LATER));
    expect(
      lastTrafficTest(state)?.results.every(
        (result) => result.region === "us-west-2" && result.httpStatus === 200,
      ),
    ).toBe(true);
    expect(done(state, "failover-region").done).toBe(true);
  });

  it("restores the Region, reports RPO/RTO and rebalances after a new test", () => {
    let state = withRouting();
    state = ok(runTrafficTest(state, NOW));
    state = ok(startGameDay(state, LATER));
    expect(fail(restoreRegion(state, LATER))).toMatch(/Refresh the health checks/);
    state = ok(refreshHealthChecks(state, LATER));
    state = ok(runTrafficTest(state, LATER));
    state = ok(restoreRegion(state, LATER));
    expect(state.gameDay.recoveryReport).toEqual({
      outageSeconds: 180,
      requestsFailed: 0,
      ordersLost: 0,
      rtoSeconds: 60,
    });
    expect(done(state, "restore-region").done).toBe(false);
    expect(state.healthChecks.every((check) => healthCheckStatus(state, check) === "Healthy")).toBe(true);
    state = ok(runTrafficTest(state, LATER));
    expect(new Set(lastTrafficTest(state)?.results.map((result) => result.region))).toEqual(
      new Set(["us-east-1", "us-west-2"]),
    );
    expect(done(state, "restore-region").done).toBe(true);
  });

  it("summarizes the build as project resources", () => {
    let state = withRouting();
    state = ok(runTrafficTest(state, NOW));
    state = ok(startGameDay(state, LATER));
    state = ok(refreshHealthChecks(state, LATER));
    state = ok(runTrafficTest(state, LATER));
    state = ok(restoreRegion(state, LATER));
    state = ok(runTrafficTest(state, LATER));
    const resources = Object.fromEntries(
      multiRegionAppAwsResources(state).map((row) => [row.label, row.value]),
    );
    expect(resources["Global table"]).toMatch(/Orders.*us-east-1 \+ us-west-2 ACTIVE/);
    expect(resources["S3 replication"]).toMatch(/shop-assets -> shop-assets-replica \(us-west-2/);
    expect(resources["Hosted zone"]).toMatch(/shop.example.*api.shop.example.*TTL 60/);
    expect(resources["Health checks"]).toMatch(/api-east-health.*api-west-health/);
    expect(resources["Failover result"]).toMatch(/all locations served by us-west-2, 0 orders lost/);
    expect(resources["RPO \/ RTO"]).toMatch(/RPO 0 orders, RTO 60 s/);
  });
});