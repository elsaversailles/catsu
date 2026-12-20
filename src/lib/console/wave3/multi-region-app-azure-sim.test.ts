import { plainGuideText } from "@/lib/labs/guide-text";
import { describe, expect, it } from "vitest";
import {
  addOrigin,
  CONFLICT_LABELS,
  createCosmosAccount,
  createFrontDoorProfile,
  createInitialMultiRegionState,
  createOriginGroup,
  createRoute,
  createStorageAccount,
  dataTierResilient,
  defaultCosmosInput,
  defaultFrontDoorInput,
  defaultOriginGroupInput,
  defaultRouteInput,
  defaultStorageInput,
  LAB_ENDPOINT,
  multiRegionAppAzureProjectResources,
  multiRegionAppAzureTasks,
  originHealth,
  refreshGameDay,
  regionsServed,
  restoreRegion,
  runTrafficTest,
  startGameDay,
  trafficRunOk,
  updateCosmosGlobal,
  updateHealthProbe,
  updateOrigin,
  updateStorageRedundancy,
  type CreateCosmosInput,
  type CreateStorageInput,
  type MultiRegionState,
  type SimResult,
} from "./multi-region-app-azure-sim";

const NOW = "2026-01-01T00:00:00.000Z";
const LATER = "2026-01-01T00:02:00.000Z";

function ok(result: SimResult): MultiRegionState {
  if (!result.ok) {
    throw new Error(result.error);
  }
  return result.state;
}

function errorOf(result: SimResult): string {
  if (result.ok) {
    throw new Error("Expected an error");
  }
  return result.error;
}

const task = (state: MultiRegionState, id: string) => multiRegionAppAzureTasks(state).find((item) => item.id === id)!;

function cosmosInput(overrides: Partial<CreateCosmosInput> = {}): CreateCosmosInput {
  return {
    ...defaultCosmosInput(),
    name: "cosmos-shop-va",
    regions: ["eastus", "westeurope"],
    multiRegionWrites: true,
    automaticFailover: true,
    ...overrides,
  };
}

function storageInput(overrides: Partial<CreateStorageInput> = {}): CreateStorageInput {
  return { ...defaultStorageInput(), name: "stglobalshopva", ...overrides };
}

function withDataTier(): MultiRegionState {
  let state = ok(createCosmosAccount(createInitialMultiRegionState(), cosmosInput(), NOW));
  state = ok(createStorageAccount(state, storageInput(), NOW));
  return state;
}

function withFrontDoor(): MultiRegionState {
  return ok(
    createFrontDoorProfile(withDataTier(), { ...defaultFrontDoorInput(), name: "fd-global-shop" }, NOW),
  );
}

function withOriginGroup(): MultiRegionState {
  const state = withFrontDoor();
  return ok(createOriginGroup(state, "fd-global-shop", defaultOriginGroupInput()));
}

function withRoute(): MultiRegionState {
  const state = withOriginGroup();
  return ok(createRoute(state, "fd-global-shop", defaultRouteInput(state.frontDoors[0])));
}

function fullyRouted(): MultiRegionState {
  return withRoute();
}

describe("Cosmos DB", () => {
  it("creates a NoSQL account with both Regions, multi-region writes and Last Writer Wins", () => {
    const state = ok(createCosmosAccount(createInitialMultiRegionState(), cosmosInput(), NOW));
    const account = state.cosmosAccounts[0];
    expect(account).toMatchObject({
      name: "cosmos-shop-va",
      api: "NoSQL",
      location: "eastus",
      regions: ["eastus", "westeurope"],
      multiRegionWrites: true,
      automaticFailover: true,
      defaultConsistency: "Session",
      conflictResolution: "LastWriterWins",
    });
  });

  it("teaches global uniqueness and name rules", () => {
    const state = createInitialMultiRegionState();
    expect(errorOf(createCosmosAccount(state, cosmosInput({ name: "" }), NOW))).toMatch(/must not be empty/);
    expect(errorOf(createCosmosAccount(state, cosmosInput({ name: "Cosmos_Shop" }), NOW))).toMatch(/3 to 44 characters/);
    expect(errorOf(createCosmosAccount(state, cosmosInput({ name: "cosmos-shop" }), NOW))).toMatch(/globally unique/);
    const once = ok(createCosmosAccount(state, cosmosInput(), NOW));
    expect(errorOf(createCosmosAccount(once, cosmosInput(), NOW))).toMatch(/already in use/);
  });

  it("keeps the primary location replicated and can enable multi-region writes later", () => {
    let state = ok(
      createCosmosAccount(
        createInitialMultiRegionState(),
        cosmosInput({ regions: ["eastus"], multiRegionWrites: false, automaticFailover: false }),
        NOW,
      ),
    );
    expect(errorOf(updateCosmosGlobal(state, "cosmos-shop-va", { regions: ["westeurope"], multiRegionWrites: true, automaticFailover: true, defaultConsistency: "Session", conflictResolution: "LastWriterWins" }))).toMatch(
      /primary location must stay/,
    );
    state = ok(
      updateCosmosGlobal(state, "cosmos-shop-va", {
        regions: ["eastus", "westeurope"],
        multiRegionWrites: true,
        automaticFailover: true,
        defaultConsistency: "Session",
        conflictResolution: "LastWriterWins",
      }),
    );
    expect(state.cosmosAccounts[0].multiRegionWrites).toBe(true);
    expect(task(state, "create-replica").done).toBe(false); // storage still missing
  });
});

describe("Storage", () => {
  it("creates a GRS account and can switch replication", () => {
    let state = ok(createStorageAccount(createInitialMultiRegionState(), storageInput({ redundancy: "LRS" }), NOW));
    expect(task(state, "create-replica").done).toBe(false);
    expect(errorOf(createStorageAccount(state, storageInput({ name: "stglobalshopva" }), NOW))).toMatch(/already taken/);
    expect(errorOf(createStorageAccount(state, storageInput({ name: "Bad_Name" }), NOW))).toMatch(/3 to 24 characters/);
    state = ok(updateStorageRedundancy(state, "stglobalshopva", "GZRS"));
    expect(state.storageAccounts[0].redundancy).toBe("GZRS");
  });
});

describe("Front Door", () => {
  it("creates a profile with the shop endpoint and validates it", () => {
    expect(errorOf(createFrontDoorProfile(withDataTier(), { ...defaultFrontDoorInput(), name: "" }, NOW))).toMatch(/must not be empty/);
    expect(
      errorOf(createFrontDoorProfile(withDataTier(), { ...defaultFrontDoorInput(), name: "fd", endpointHostName: "shop.example.com" }, NOW)),
    ).toMatch(/azurefd\.net/);
    const state = withFrontDoor();
    expect(state.frontDoors[0]).toMatchObject({ name: "fd-global-shop", tier: "Standard", endpoint: { hostName: LAB_ENDPOINT } });
  });

  it("creates an active-active origin group with the health probe", () => {
    const state = withOriginGroup();
    const group = state.frontDoors[0].originGroups[0];
    expect(group.name).toBe("og-shop");
    expect(group.origins.map((origin) => [origin.name, origin.priority, origin.weight])).toEqual([
      ["app-eastus", 1, 100],
      ["app-westeurope", 1, 100],
    ]);
    expect(group.probe).toEqual({ enabled: true, path: "/health", intervalSeconds: 30, protocol: "HTTPS" });
  });

  it("teaches bad origins, priorities and probes", () => {
    const state = withFrontDoor();
    const bad = defaultOriginGroupInput();
    bad.origins[0].priority = 6;
    expect(errorOf(createOriginGroup(state, "fd-global-shop", bad))).toMatch(/priority must be a whole number/);
    const badHost = defaultOriginGroupInput();
    badHost.origins[0].hostName = "not a host";
    expect(errorOf(createOriginGroup(state, "fd-global-shop", badHost))).toMatch(/valid host name/);
    const badProbe = defaultOriginGroupInput();
    badProbe.probe.path = "health";
    expect(errorOf(createOriginGroup(state, "fd-global-shop", badProbe))).toMatch(/must start with/);
    expect(errorOf(createOriginGroup(state, "fd-global-shop", { ...defaultOriginGroupInput(), name: "" }))).toMatch(/must not be empty/);
  });

  it("adds and edits origins from the Origins page", () => {
    let state = withOriginGroup();
    state = ok(
      addOrigin(state, "fd-global-shop", "og-shop", {
        name: "app-backup",
        hostName: "app-backup.azurewebsites.net",
        region: "westus2",
        priority: 2,
        weight: 50,
        enabled: true,
      }),
    );
    expect(state.frontDoors[0].originGroups[0].origins).toHaveLength(3);
    state = ok(
      updateOrigin(state, "fd-global-shop", "og-shop", "app-eastus", {
        name: "app-eastus",
        hostName: "app-eastus.azurewebsites.net",
        region: "eastus",
        priority: 1,
        weight: 100,
        enabled: true,
      }),
    );
    expect(state.frontDoors[0].originGroups[0].origins[0].priority).toBe(1);
    expect(errorOf(addOrigin(state, "fd-global-shop", "og-shop", { name: "app-eastus", hostName: "x.example.com", region: "eastus", priority: 1, weight: 100, enabled: true }))).toMatch(
      /already exists/,
    );
  });

  it("requires a route to a real origin group", () => {
    const state = withOriginGroup();
    const input = defaultRouteInput(state.frontDoors[0]);
    expect(errorOf(createRoute(state, "fd-global-shop", { ...input, originGroup: "missing" }))).toMatch(/was not found/);
    expect(errorOf(createRoute(state, "fd-global-shop", { ...input, patterns: ["*"] }))).toMatch(/must start with/);
    const routed = ok(createRoute(state, "fd-global-shop", input));
    expect(routed.frontDoors[0].routes[0]).toMatchObject({ originGroup: "og-shop", patterns: ["/*"], enabled: true });
  });

  it("updates the health probe", () => {
    let state = withRoute();
    expect(errorOf(updateHealthProbe(state, "fd-global-shop", "og-shop", { enabled: true, path: "health", intervalSeconds: 30, protocol: "HTTPS" }))).toMatch(
      /must start with/,
    );
    state = ok(updateHealthProbe(state, "fd-global-shop", "og-shop", { enabled: true, path: "/health", intervalSeconds: 30, protocol: "HTTPS" }));
    expect(state.frontDoors[0].originGroups[0].probe.path).toBe("/health");
  });
});

describe("traffic test", () => {
  it("sends all three locations to the nearest healthy origin and proves active-active", () => {
    let state = fullyRouted();
    state = ok(runTrafficTest(state, "fd-global-shop", NOW));
    const run = state.trafficRuns[0];
    expect(run.requests.map((request) => request.location)).toEqual(["North America", "Europe", "Asia Pacific"]);
    expect(run.requests.map((request) => request.origin)).toEqual(["app-eastus", "app-westeurope", "app-westeurope"]);
    expect(run.requests.every((request) => request.status === 200)).toBe(true);
    expect(run.requests[0].pop).toMatch(/Ashburn/);
    expect(trafficRunOk(run)).toBe(true);
    expect(regionsServed(run).sort()).toEqual(["eastus", "westeurope"]);
    expect(task(state, "verify-routing").done).toBe(true);
  });

  it("keeps one Region idle when an origin is priority 2", () => {
    let state = fullyRouted();
    state = ok(
      updateOrigin(state, "fd-global-shop", "og-shop", "app-westeurope", {
        name: "app-westeurope",
        hostName: "app-westeurope.azurewebsites.net",
        region: "westeurope",
        priority: 2,
        weight: 100,
        enabled: true,
      }),
    );
    expect(task(state, "configure-global-routing").done).toBe(false);
    expect(plainGuideText(task(state, "configure-global-routing").hint ?? "")).toMatch(/priority 2/);
    state = ok(runTrafficTest(state, "fd-global-shop", NOW));
    expect(regionsServed(state.trafficRuns[0])).toEqual(["eastus"]);
    expect(task(state, "verify-routing").done).toBe(false);
    expect(plainGuideText(task(state, "verify-routing").hint ?? "")).toMatch(/Only East US served traffic/);
  });

  it("teaches the missing route and probes", () => {
    let state = withOriginGroup();
    expect(errorOf(runTrafficTest(state, "fd-global-shop", NOW))).toMatch(/routing rule/);
    state = ok(createRoute(state, "fd-global-shop", defaultRouteInput(state.frontDoors[0])));
    state = ok(updateHealthProbe(state, "fd-global-shop", "og-shop", { enabled: false, path: "/health", intervalSeconds: 30, protocol: "HTTPS" }));
    expect(errorOf(runTrafficTest(state, "fd-global-shop", NOW))).toMatch(/Turn on health probes/);
    expect(task(state, "configure-global-routing").done).toBe(false);
  });
});

describe("game day", () => {
  it("fails East US, keeps orders and sessions, then restores with a report", () => {
    let state = fullyRouted();
    expect(errorOf(refreshGameDay(state, NOW))).toMatch(/Start the game day first/);
    state = ok(startGameDay(state, NOW));
    expect(state.gameDay.phase).toBe("started");
    expect(errorOf(startGameDay(state, NOW))).toMatch(/already running/);
    state = ok(refreshGameDay(state, LATER));
    expect(state.gameDay.phase).toBe("outage");
    expect(state.gameDay.recentRequests.every((request) => request.region === "westeurope" && request.status === 200)).toBe(true);
    expect(state.gameDay.ordersLost).toBe(0);
    expect(state.gameDay.openSessions).toBe(128);
    expect(state.gameDay.sessionTokensValid).toBe(true);
    expect(state.gameDay.rpoSeconds).toBe(0);
    expect(originHealth(state, state.frontDoors[0].originGroups[0].origins[0])).toBe("Unhealthy");
    expect(task(state, "failover-region").done).toBe(true);
    expect(task(state, "restore-region").done).toBe(false);

    state = ok(restoreRegion(state, LATER));
    expect(state.gameDay.phase).toBe("restored");
    expect(state.gameDay.report).toMatchObject({ rtoSeconds: 90, requestsFailed: 0, ordersLost: 0, rpoSeconds: 0 });
    expect(state.gameDay.recentRequests.map((request) => request.region)).toContain("eastus");
    expect(originHealth(state, state.frontDoors[0].originGroups[0].origins[0])).toBe("Healthy");
    expect(task(state, "failover-region").done).toBe(true);
    expect(task(state, "restore-region").done).toBe(true);
  });

  it("shows lost orders when the data tier is not multi-region, and can be rerun", () => {
    let state = withRoute();
    state = ok(updateStorageRedundancy(state, "stglobalshopva", "LRS"));
    expect(dataTierResilient(state)).toBe(false);
    state = ok(startGameDay(state, NOW));
    state = ok(refreshGameDay(state, LATER));
    expect(state.gameDay.ordersLost).toBe(42);
    expect(state.gameDay.rpoSeconds).toBe(300);
    expect(task(state, "failover-region").done).toBe(false);
    expect(plainGuideText(task(state, "failover-region").hint ?? "")).toMatch(/lost 42 orders/);
    state = ok(restoreRegion(state, LATER));
    expect(task(state, "restore-region").done).toBe(true);
    // Fix the data tier and run a clean game day.
    state = ok(updateStorageRedundancy(state, "stglobalshopva", "GRS"));
    state = ok(startGameDay(state, NOW));
    state = ok(refreshGameDay(state, LATER));
    expect(state.gameDay.ordersLost).toBe(0);
    expect(task(state, "failover-region").done).toBe(true);
    expect(task(state, "restore-region").done).toBe(false);
  });
});

describe("tasks and project", () => {
  it("starts with every task open", () => {
    const state = createInitialMultiRegionState();
    expect(multiRegionAppAzureTasks(state).map((item) => item.id)).toEqual([
      "create-replica",
      "configure-global-routing",
      "verify-routing",
      "failover-region",
      "restore-region",
    ]);
    expect(multiRegionAppAzureTasks(state).every((item) => !item.done)).toBe(true);
  });

  it("completes every task and lists the resources that were built", () => {
    let state = fullyRouted();
    expect(task(state, "create-replica").done).toBe(true);
    expect(task(state, "configure-global-routing").done).toBe(true);
    state = ok(runTrafficTest(state, "fd-global-shop", NOW));
    state = ok(startGameDay(state, NOW));
    state = ok(refreshGameDay(state, LATER));
    state = ok(restoreRegion(state, LATER));
    expect(multiRegionAppAzureTasks(state).every((item) => item.done)).toBe(true);

    const resources = multiRegionAppAzureProjectResources(state);
    const value = (label: string) => resources.find((item) => item.label === label)?.value;
    expect(value("Cosmos DB")).toMatch(/cosmos-shop-va \(NoSQL, East US \+ West Europe, Session consistency, multi-region writes on, Last Writer Wins/);
    expect(value("Storage account")).toMatch(/stglobalshopva \(GRS/);
    expect(value("Front Door")).toBe(`fd-global-shop (Standard) at https://${LAB_ENDPOINT}`);
    expect(value("Origin group")).toMatch(/app-eastus \(East US, priority 1, weight 100\), app-westeurope \(West Europe, priority 1, weight 100\)/);
    expect(value("Health probes")).toBe("HTTPS /health every 30s");
    expect(value("Game day")).toMatch(/RPO 0s, RTO 1m 30s, requests failed 0, orders lost 0/);
    expect(CONFLICT_LABELS.LastWriterWins).toBe("Last Writer Wins");
  });
});