import { dyn } from "../../labs/guide-text";
/**
 * Pure, in-memory model of the Azure pieces Lab 12 (Azure) uses: a Cosmos DB
 * account with multi-region writes, a geo-redundant storage account, and an
 * Azure Front Door profile whose origin group balances an East US origin and
 * a West Europe origin for shop.example.
 *
 * Every action returns a new state or an error worded like the portal. Traffic
 * decisions use one routing helper, so the traffic test, the game day and the
 * lab tasks agree. Nothing reads the clock or uses randomness: callers pass
 * `now`, and ids come from names and counters.
 */
import type { LabTask } from "@/lib/labs/project";
import type { ProjectResource } from "@/lib/labs/types";

export const SUBSCRIPTION = "Sandbox subscription";
export const SUBSCRIPTION_ID = "5f1c2b7e-9a4d-4c38-8f21-6d0e2b7a9c14";
export const RESOURCE_GROUP = "rg-global-shop";
export const LAB_ENDPOINT = "shop.example.azurefd.net";
export const LAB_PROFILE = "fd-global-shop";
export const LAB_ORIGIN_GROUP = "og-shop";
export const LAB_ORIGINS = [
  { name: "app-eastus", hostName: "app-eastus.azurewebsites.net", region: "eastus", regionName: "East US" },
  { name: "app-westeurope", hostName: "app-westeurope.azurewebsites.net", region: "westeurope", regionName: "West Europe" },
] as const;
export const LAB_PROBE = { path: "/health", intervalSeconds: 30, protocol: "HTTPS" } as const;
export const OPEN_SESSIONS = 128;
export const GAME_DAY_RPO_SECONDS = 300;

export const REGIONS = [
  { value: "eastus", label: "(US) East US", short: "East US" },
  { value: "westeurope", label: "(Europe) West Europe", short: "West Europe" },
  { value: "westus2", label: "(US) West US 2", short: "West US 2" },
  { value: "southeastasia", label: "(Asia Pacific) Southeast Asia", short: "Southeast Asia" },
] as const;
export type Region = (typeof REGIONS)[number]["value"];
export const regionLabel = (region: Region) => REGIONS.find((item) => item.value === region)?.short ?? region;

export type CapacityMode = "provisioned" | "serverless";
export type Consistency = "Strong" | "Bounded staleness" | "Session" | "Consistent prefix" | "Eventual";
export const CONSISTENCY_LEVELS: Consistency[] = ["Strong", "Bounded staleness", "Session", "Consistent prefix", "Eventual"];
export type ConflictResolution = "LastWriterWins" | "Custom";
export const CONFLICT_LABELS: Record<ConflictResolution, string> = {
  LastWriterWins: "Last Writer Wins",
  Custom: "Custom (stored procedure)",
};

export interface CosmosAccount {
  name: string;
  api: "NoSQL";
  resourceGroup: string;
  location: Region;
  capacityMode: CapacityMode;
  /** Replicate data globally: every region holding a copy, including location. */
  regions: Region[];
  multiRegionWrites: boolean;
  automaticFailover: boolean;
  defaultConsistency: Consistency;
  conflictResolution: ConflictResolution;
  createdAt: string;
}

export type StorageRedundancy = "LRS" | "ZRS" | "GRS" | "GZRS";
export const REDUNDANCY_LABELS: Record<StorageRedundancy, string> = {
  LRS: "Locally-redundant storage (LRS)",
  ZRS: "Zone-redundant storage (ZRS)",
  GRS: "Geo-redundant storage (GRS)",
  GZRS: "Geo-zone-redundant storage (GZRS)",
};
export const isGeoRedundant = (redundancy: StorageRedundancy) => redundancy === "GRS" || redundancy === "GZRS";

export interface StorageAccount {
  name: string;
  resourceGroup: string;
  location: Region;
  redundancy: StorageRedundancy;
  /** Object replication copies block blobs to the paired region. */
  objectReplication: boolean;
  createdAt: string;
}

export type FrontDoorTier = "Standard" | "Premium";
export interface FdEndpoint {
  name: string;
  hostName: string;
}

export interface FdOrigin {
  name: string;
  hostName: string;
  region: Region;
  priority: number;
  weight: number;
  enabled: boolean;
  httpPort: number;
  httpsPort: number;
}

export interface FdHealthProbe {
  enabled: boolean;
  path: string;
  intervalSeconds: number;
  protocol: "HTTP" | "HTTPS";
}

export interface FdOriginGroup {
  name: string;
  origins: FdOrigin[];
  probe: FdHealthProbe;
}

export interface FdRoute {
  name: string;
  endpointName: string;
  patterns: string[];
  originGroup: string;
  forwardingProtocol: "HttpsOnly" | "HttpOnly" | "Match";
  httpsRedirect: boolean;
  enabled: boolean;
}

export interface FrontDoorProfile {
  name: string;
  tier: FrontDoorTier;
  resourceGroup: string;
  endpoint: FdEndpoint;
  originGroups: FdOriginGroup[];
  routes: FdRoute[];
  createdAt: string;
}

export type OriginHealth = "Healthy" | "Unhealthy";
export type GameDayPhase = "idle" | "started" | "outage" | "restored";

export interface TrafficRequest {
  location: "North America" | "Europe" | "Asia Pacific";
  pop: string;
  origin: string | null;
  region: Region | null;
  latencyMs: number;
  status: number;
  note: string;
}

export interface TrafficRun {
  id: number;
  at: string;
  requests: TrafficRequest[];
}

export interface RecoveryReport {
  restoredAt: string;
  rtoSeconds: number;
  requestsFailed: number;
  ordersLost: number;
  rpoSeconds: number;
}

export interface GameDay {
  phase: GameDayPhase;
  startedAt: string | null;
  refreshedAt: string | null;
  recentRequests: TrafficRequest[];
  openSessions: number;
  sessionTokensValid: boolean;
  ordersLost: number;
  rpoSeconds: number;
  /** Set once during the outage, and stays true after the Region returns. */
  outageVerified: boolean;
  report: RecoveryReport | null;
}

export interface MultiRegionState {
  resourceGroups: string[];
  cosmosAccounts: CosmosAccount[];
  storageAccounts: StorageAccount[];
  frontDoors: FrontDoorProfile[];
  trafficRuns: TrafficRun[];
  gameDay: GameDay;
  nextRunId: number;
}

export type SimResult = { ok: true; state: MultiRegionState } | { ok: false; error: string };

const fail = (error: string): SimResult => ({ ok: false, error });
const ok = (state: MultiRegionState): SimResult => ({ ok: true, state });

export const initialGameDay = (): GameDay => ({
  phase: "idle",
  startedAt: null,
  refreshedAt: null,
  recentRequests: [],
  openSessions: 0,
  sessionTokensValid: false,
  ordersLost: 0,
  rpoSeconds: 0,
  outageVerified: false,
  report: null,
});

export function createInitialMultiRegionState(): MultiRegionState {
  return {
    resourceGroups: [RESOURCE_GROUP],
    cosmosAccounts: [],
    storageAccounts: [],
    frontDoors: [],
    trafficRuns: [],
    gameDay: initialGameDay(),
    nextRunId: 1,
  };
}

/* ---------------------------------------------------------------------- */
/* Lookups                                                                */
/* ---------------------------------------------------------------------- */

export const findCosmos = (state: MultiRegionState, name: string) => state.cosmosAccounts.find((account) => account.name === name);
export const findStorage = (state: MultiRegionState, name: string) => state.storageAccounts.find((account) => account.name === name);
export const findFrontDoor = (state: MultiRegionState, name: string) => state.frontDoors.find((profile) => profile.name === name);
export const labProfile = (state: MultiRegionState) => state.frontDoors[0];
export const labOriginGroup = (state: MultiRegionState) => labProfile(state)?.originGroups[0];
export const labCosmos = (state: MultiRegionState) => state.cosmosAccounts[0];
export const labStorage = (state: MultiRegionState) => state.storageAccounts[0];

/** Deterministic fake resource id, for details panels and tests. */
export const resourceId = (type: string, name: string) =>
  `/subscriptions/${SUBSCRIPTION_ID}/resourceGroups/${RESOURCE_GROUP}/providers/${type}/${name}`;

/* ---------------------------------------------------------------------- */
/* Cosmos DB                                                              */
/* ---------------------------------------------------------------------- */

export interface CreateCosmosInput {
  resourceGroup: string;
  name: string;
  location: Region;
  capacityMode: CapacityMode;
  regions: Region[];
  multiRegionWrites: boolean;
  automaticFailover: boolean;
  defaultConsistency: Consistency;
  conflictResolution: ConflictResolution;
}

export const defaultCosmosInput = (): CreateCosmosInput => ({
  resourceGroup: RESOURCE_GROUP,
  name: "",
  location: "eastus",
  capacityMode: "provisioned",
  regions: ["eastus"],
  multiRegionWrites: false,
  automaticFailover: false,
  defaultConsistency: "Session",
  conflictResolution: "LastWriterWins",
});

/** Names other learners already took (Cosmos account names are global DNS names). */
export const TAKEN_COSMOS_NAMES = ["cosmos-shop", "shop-cosmos", "orders-cosmos", "cosmos-global"];

export function cosmosNameError(state: MultiRegionState, name: string): string | null {
  const value = name.trim();
  if (!value) {
    return "The value must not be empty.";
  }
  if (!/^[a-z0-9][a-z0-9-]{1,42}[a-z0-9]$/.test(value)) {
    return "The account name must be 3 to 44 characters: lowercase letters, numbers and hyphens, and it can't start or end with a hyphen.";
  }
  if (TAKEN_COSMOS_NAMES.includes(value) || state.cosmosAccounts.some((account) => account.name === value)) {
    return `The account name '${value}' is already in use. Cosmos DB account names are globally unique, so pick another one.`;
  }
  return null;
}

export function validateCreateCosmos(state: MultiRegionState, input: CreateCosmosInput): Array<[string, string | null]> {
  const regionError = input.regions.includes(input.location)
    ? null
    : "The primary location must be one of the replicated regions.";
  return [
    ["Basics > Resource group", input.resourceGroup.trim() ? null : "The value must not be empty."],
    ["Basics > Account name", cosmosNameError(state, input.name)],
    ["Global Distribution > Regions", regionError],
  ];
}

export function createCosmosAccount(state: MultiRegionState, input: CreateCosmosInput, now: string): SimResult {
  const problem = validateCreateCosmos(state, input).find(([, error]) => error);
  if (problem) {
    return fail(`${problem[0]}: ${problem[1]}`);
  }
  const account: CosmosAccount = {
    name: input.name.trim(),
    api: "NoSQL",
    resourceGroup: input.resourceGroup.trim(),
    location: input.location,
    capacityMode: input.capacityMode,
    regions: [...new Set(input.regions)],
    multiRegionWrites: input.multiRegionWrites,
    automaticFailover: input.automaticFailover,
    defaultConsistency: input.defaultConsistency,
    conflictResolution: input.conflictResolution,
    createdAt: now,
  };
  return ok({ ...state, cosmosAccounts: [...state.cosmosAccounts, account] });
}

export interface CosmosGlobalInput {
  regions: Region[];
  multiRegionWrites: boolean;
  automaticFailover: boolean;
  defaultConsistency: Consistency;
  conflictResolution: ConflictResolution;
}

export function updateCosmosGlobal(state: MultiRegionState, name: string, input: CosmosGlobalInput): SimResult {
  const account = findCosmos(state, name);
  if (!account) {
    return fail(`Azure Cosmos DB account '${name}' was not found.`);
  }
  if (!input.regions.includes(account.location)) {
    return fail("The primary location must stay in the replicated regions. Remove a different region instead.");
  }
  const accounts = state.cosmosAccounts.map((item) =>
    item.name === name
      ? {
          ...item,
          regions: [...new Set(input.regions)],
          multiRegionWrites: input.multiRegionWrites,
          automaticFailover: input.automaticFailover,
          defaultConsistency: input.defaultConsistency,
          conflictResolution: input.conflictResolution,
        }
      : item,
  );
  return ok({ ...state, cosmosAccounts: accounts });
}

/* ---------------------------------------------------------------------- */
/* Storage                                                                */
/* ---------------------------------------------------------------------- */

export interface CreateStorageInput {
  resourceGroup: string;
  name: string;
  location: Region;
  redundancy: StorageRedundancy;
  objectReplication: boolean;
}

export const defaultStorageInput = (): CreateStorageInput => ({
  resourceGroup: RESOURCE_GROUP,
  name: "",
  location: "eastus",
  redundancy: "GRS",
  objectReplication: false,
});

export const TAKEN_STORAGE_NAMES = ["shopstorage", "ordersstorage", "globalshopstore"];

export function storageNameError(state: MultiRegionState, name: string): string | null {
  const value = name.trim();
  if (!value) {
    return "The value must not be empty.";
  }
  if (!/^[a-z0-9]{3,24}$/.test(value)) {
    return "The storage account name must be 3 to 24 characters: lowercase letters and numbers only.";
  }
  if (TAKEN_STORAGE_NAMES.includes(value) || state.storageAccounts.some((account) => account.name === value)) {
    return `The storage account name '${value}' is already taken. Storage account names are globally unique, so pick another one.`;
  }
  return null;
}

export function validateCreateStorage(state: MultiRegionState, input: CreateStorageInput): Array<[string, string | null]> {
  return [
    ["Basics > Resource group", input.resourceGroup.trim() ? null : "The value must not be empty."],
    ["Basics > Storage account name", storageNameError(state, input.name)],
  ];
}

export function createStorageAccount(state: MultiRegionState, input: CreateStorageInput, now: string): SimResult {
  const problem = validateCreateStorage(state, input).find(([, error]) => error);
  if (problem) {
    return fail(`${problem[0]}: ${problem[1]}`);
  }
  const account: StorageAccount = {
    name: input.name.trim(),
    resourceGroup: input.resourceGroup.trim(),
    location: input.location,
    redundancy: input.redundancy,
    objectReplication: input.objectReplication,
    createdAt: now,
  };
  return ok({ ...state, storageAccounts: [...state.storageAccounts, account] });
}

export function updateStorageRedundancy(state: MultiRegionState, name: string, redundancy: StorageRedundancy): SimResult {
  if (!findStorage(state, name)) {
    return fail(`Storage account '${name}' was not found.`);
  }
  return ok({
    ...state,
    storageAccounts: state.storageAccounts.map((account) => (account.name === name ? { ...account, redundancy } : account)),
  });
}

export function addObjectReplication(state: MultiRegionState, name: string): SimResult {
  const account = findStorage(state, name);
  if (!account) {
    return fail(`Storage account '${name}' was not found.`);
  }
  if (!isGeoRedundant(account.redundancy)) {
    return fail("Object replication needs a geo-redundant account. Change the replication to GRS or GZRS first.");
  }
  return ok({
    ...state,
    storageAccounts: state.storageAccounts.map((item) => (item.name === name ? { ...item, objectReplication: true } : item)),
  });
}

/* ---------------------------------------------------------------------- */
/* Front Door                                                             */
/* ---------------------------------------------------------------------- */

export interface CreateFrontDoorInput {
  resourceGroup: string;
  name: string;
  tier: FrontDoorTier;
  endpointHostName: string;
}

export const defaultFrontDoorInput = (): CreateFrontDoorInput => ({
  resourceGroup: RESOURCE_GROUP,
  name: "",
  tier: "Standard",
  endpointHostName: LAB_ENDPOINT,
});

export function validateCreateFrontDoor(state: MultiRegionState, input: CreateFrontDoorInput): Array<[string, string | null]> {
  const name = input.name.trim();
  let nameError: string | null = null;
  if (!name) {
    nameError = "The value must not be empty.";
  } else if (!/^[a-zA-Z0-9][a-zA-Z0-9-]{0,88}[a-zA-Z0-9]$/.test(name)) {
    nameError = "Use 1 to 90 letters, numbers or hyphens, starting and ending with a letter or number.";
  } else if (state.frontDoors.some((profile) => profile.name === name)) {
    nameError = `A Front Door profile named '${name}' already exists.`;
  }
  const host = input.endpointHostName.trim();
  let hostError: string | null = null;
  if (!host) {
    hostError = "The value must not be empty.";
  } else if (!/^[a-z0-9][a-z0-9.-]*\.azurefd\.net$/.test(host)) {
    hostError = "The endpoint hostname must be a valid name ending in .azurefd.net.";
  }
  return [
    ["Basics > Resource group", input.resourceGroup.trim() ? null : "The value must not be empty."],
    ["Basics > Name", nameError],
    ["Basics > Endpoint hostname", hostError],
  ];
}

export function createFrontDoorProfile(state: MultiRegionState, input: CreateFrontDoorInput, now: string): SimResult {
  const problem = validateCreateFrontDoor(state, input).find(([, error]) => error);
  if (problem) {
    return fail(`${problem[0]}: ${problem[1]}`);
  }
  const host = input.endpointHostName.trim();
  const profile: FrontDoorProfile = {
    name: input.name.trim(),
    tier: input.tier,
    resourceGroup: input.resourceGroup.trim(),
    endpoint: { name: host.replace(/\.azurefd\.net$/, ""), hostName: host },
    originGroups: [],
    routes: [],
    createdAt: now,
  };
  return ok({ ...state, frontDoors: [...state.frontDoors, profile] });
}

export interface OriginInput {
  name: string;
  hostName: string;
  region: Region;
  priority: number;
  weight: number;
  enabled: boolean;
}

export interface CreateOriginGroupInput {
  name: string;
  origins: OriginInput[];
  probe: FdHealthProbe;
}

export const defaultOriginGroupInput = (): CreateOriginGroupInput => ({
  name: LAB_ORIGIN_GROUP,
  origins: LAB_ORIGINS.map((origin) => ({
    name: origin.name,
    hostName: origin.hostName,
    region: origin.region as Region,
    priority: 1,
    weight: 100,
    enabled: true,
  })),
  probe: { enabled: true, path: LAB_PROBE.path, intervalSeconds: LAB_PROBE.intervalSeconds, protocol: LAB_PROBE.protocol },
});

export function validateOrigin(origin: OriginInput): string | null {
  if (!origin.name.trim()) {
    return "Each origin needs a name.";
  }
  if (!/^[a-zA-Z0-9][a-zA-Z0-9.-]*\.[a-z]{2,}$/.test(origin.hostName.trim())) {
    return `Origin '${origin.name}' needs a valid host name, like app-eastus.azurewebsites.net.`;
  }
  if (!Number.isInteger(origin.priority) || origin.priority < 1 || origin.priority > 5) {
    return `Origin '${origin.name}' priority must be a whole number from 1 to 5.`;
  }
  if (!Number.isInteger(origin.weight) || origin.weight < 1 || origin.weight > 1000) {
    return `Origin '${origin.name}' weight must be a whole number from 1 to 1000.`;
  }
  return null;
}

export function validateOriginGroup(state: MultiRegionState, profileName: string, input: CreateOriginGroupInput): string | null {
  const profile = findFrontDoor(state, profileName);
  if (!profile) {
    return `Front Door profile '${profileName}' was not found.`;
  }
  const name = input.name.trim();
  if (!name) {
    return "The origin group name must not be empty.";
  }
  if (profile.originGroups.some((group) => group.name === name)) {
    return `Origin group '${name}' already exists in ${profileName}.`;
  }
  if (input.origins.length === 0) {
    return "Add at least one origin to the origin group.";
  }
  const names = new Set<string>();
  for (const origin of input.origins) {
    const problem = validateOrigin(origin);
    if (problem) {
      return problem;
    }
    const key = origin.name.trim().toLowerCase();
    if (names.has(key)) {
      return `Origin names must be unique in the group. '${origin.name}' appears more than once.`;
    }
    names.add(key);
  }
  if (input.probe.enabled) {
    if (!input.probe.path.trim().startsWith("/")) {
      return "The health probe path must start with /.";
    }
    if (!Number.isInteger(input.probe.intervalSeconds) || input.probe.intervalSeconds < 5 || input.probe.intervalSeconds > 255) {
      return "The health probe interval must be a whole number from 5 to 255 seconds.";
    }
  }
  return null;
}

export function createOriginGroup(state: MultiRegionState, profileName: string, input: CreateOriginGroupInput): SimResult {
  const problem = validateOriginGroup(state, profileName, input);
  if (problem) {
    return fail(problem);
  }
  const group: FdOriginGroup = {
    name: input.name.trim(),
    origins: input.origins.map((origin) => ({
      name: origin.name.trim(),
      hostName: origin.hostName.trim(),
      region: origin.region,
      priority: origin.priority,
      weight: origin.weight,
      enabled: origin.enabled,
      httpPort: 80,
      httpsPort: 443,
    })),
    probe: { ...input.probe, path: input.probe.path.trim() || "/" },
  };
  return ok({
    ...state,
    frontDoors: state.frontDoors.map((profile) =>
      profile.name === profileName ? { ...profile, originGroups: [...profile.originGroups, group] } : profile,
    ),
  });
}

export function addOrigin(state: MultiRegionState, profileName: string, groupName: string, input: OriginInput): SimResult {
  const profile = findFrontDoor(state, profileName);
  const group = profile?.originGroups.find((item) => item.name === groupName);
  if (!profile || !group) {
    return fail(`Origin group '${groupName}' was not found in ${profileName}.`);
  }
  const problem = validateOrigin(input);
  if (problem) {
    return fail(problem);
  }
  if (group.origins.some((origin) => origin.name.toLowerCase() === input.name.trim().toLowerCase())) {
    return fail(`An origin named '${input.name.trim()}' already exists in ${groupName}.`);
  }
  const origin: FdOrigin = {
    name: input.name.trim(),
    hostName: input.hostName.trim(),
    region: input.region,
    priority: input.priority,
    weight: input.weight,
    enabled: input.enabled,
    httpPort: 80,
    httpsPort: 443,
  };
  return ok({
    ...state,
    frontDoors: state.frontDoors.map((item) =>
      item.name === profileName
        ? {
            ...item,
            originGroups: item.originGroups.map((entry) =>
              entry.name === groupName ? { ...entry, origins: [...entry.origins, origin] } : entry,
            ),
          }
        : item,
    ),
  });
}

export function updateOrigin(
  state: MultiRegionState,
  profileName: string,
  groupName: string,
  originName: string,
  input: OriginInput,
): SimResult {
  const profile = findFrontDoor(state, profileName);
  const group = profile?.originGroups.find((item) => item.name === groupName);
  if (!profile || !group || !group.origins.some((origin) => origin.name === originName)) {
    return fail(`Origin '${originName}' was not found in ${groupName}.`);
  }
  const problem = validateOrigin(input);
  if (problem) {
    return fail(problem);
  }
  return ok({
    ...state,
    frontDoors: state.frontDoors.map((item) =>
      item.name === profileName
        ? {
            ...item,
            originGroups: item.originGroups.map((entry) =>
              entry.name === groupName
                ? {
                    ...entry,
                    origins: entry.origins.map((origin) =>
                      origin.name === originName
                        ? {
                            ...origin,
                            name: input.name.trim(),
                            hostName: input.hostName.trim(),
                            region: input.region,
                            priority: input.priority,
                            weight: input.weight,
                            enabled: input.enabled,
                          }
                        : origin,
                    ),
                  }
                : entry,
            ),
          }
        : item,
    ),
  });
}

export function removeOrigin(state: MultiRegionState, profileName: string, groupName: string, originName: string): SimResult {
  const profile = findFrontDoor(state, profileName);
  const group = profile?.originGroups.find((item) => item.name === groupName);
  if (!profile || !group) {
    return fail(`Origin group '${groupName}' was not found in ${profileName}.`);
  }
  return ok({
    ...state,
    frontDoors: state.frontDoors.map((item) =>
      item.name === profileName
        ? {
            ...item,
            originGroups: item.originGroups.map((entry) =>
              entry.name === groupName ? { ...entry, origins: entry.origins.filter((origin) => origin.name !== originName) } : entry,
            ),
          }
        : item,
    ),
  });
}

export function updateHealthProbe(state: MultiRegionState, profileName: string, groupName: string, probe: FdHealthProbe): SimResult {
  const profile = findFrontDoor(state, profileName);
  if (!profile?.originGroups.some((group) => group.name === groupName)) {
    return fail(`Origin group '${groupName}' was not found in ${profileName}.`);
  }
  if (probe.enabled && !probe.path.trim().startsWith("/")) {
    return fail("The health probe path must start with /.");
  }
  if (probe.enabled && (!Number.isInteger(probe.intervalSeconds) || probe.intervalSeconds < 5 || probe.intervalSeconds > 255)) {
    return fail("The health probe interval must be a whole number from 5 to 255 seconds.");
  }
  return ok({
    ...state,
    frontDoors: state.frontDoors.map((item) =>
      item.name === profileName
        ? {
            ...item,
            originGroups: item.originGroups.map((group) =>
              group.name === groupName ? { ...group, probe: { ...probe, path: probe.path.trim() || "/" } } : group,
            ),
          }
        : item,
    ),
  });
}

export interface CreateRouteInput {
  name: string;
  endpointName: string;
  patterns: string[];
  originGroup: string;
  forwardingProtocol: FdRoute["forwardingProtocol"];
  httpsRedirect: boolean;
}

export const defaultRouteInput = (profile: FrontDoorProfile): CreateRouteInput => ({
  name: "route-shop",
  endpointName: profile.endpoint.name,
  patterns: ["/*"],
  originGroup: profile.originGroups[0]?.name ?? "",
  forwardingProtocol: "HttpsOnly",
  httpsRedirect: true,
});

export function createRoute(state: MultiRegionState, profileName: string, input: CreateRouteInput): SimResult {
  const profile = findFrontDoor(state, profileName);
  if (!profile) {
    return fail(`Front Door profile '${profileName}' was not found.`);
  }
  if (!input.name.trim()) {
    return fail("The route name must not be empty.");
  }
  if (profile.routes.some((route) => route.name === input.name.trim())) {
    return fail(`A route named '${input.name.trim()}' already exists.`);
  }
  if (input.endpointName !== profile.endpoint.name) {
    return fail(`Endpoint '${input.endpointName}' was not found in ${profileName}.`);
  }
  if (!profile.originGroups.some((group) => group.name === input.originGroup)) {
    return fail(`Origin group '${input.originGroup}' was not found in ${profileName}.`);
  }
  const patterns = input.patterns.map((pattern) => pattern.trim()).filter(Boolean);
  if (patterns.length === 0 || patterns.some((pattern) => !pattern.startsWith("/"))) {
    return fail("Patterns to match must start with /, like /*.");
  }
  const route: FdRoute = {
    name: input.name.trim(),
    endpointName: input.endpointName,
    patterns,
    originGroup: input.originGroup,
    forwardingProtocol: input.forwardingProtocol,
    httpsRedirect: input.httpsRedirect,
    enabled: true,
  };
  return ok({
    ...state,
    frontDoors: state.frontDoors.map((item) => (item.name === profileName ? { ...item, routes: [...item.routes, route] } : item)),
  });
}

export function deleteRoute(state: MultiRegionState, profileName: string, routeName: string): SimResult {
  const profile = findFrontDoor(state, profileName);
  if (!profile) {
    return fail(`Front Door profile '${profileName}' was not found.`);
  }
  return ok({
    ...state,
    frontDoors: state.frontDoors.map((item) =>
      item.name === profileName ? { ...item, routes: item.routes.filter((route) => route.name !== routeName) } : item,
    ),
  });
}

/* ---------------------------------------------------------------------- */
/* Traffic and health                                                     */
/* ---------------------------------------------------------------------- */

export function originHealth(state: MultiRegionState, origin: FdOrigin): OriginHealth {
  if (state.gameDay.phase === "outage" && origin.region === "eastus") {
    return "Unhealthy";
  }
  return "Healthy";
}

const LOCATION_POPS: Record<TrafficRequest["location"], { pop: string; latency: Partial<Record<Region, number>> }> = {
  "North America": { pop: "Ashburn, VA, USA", latency: { eastus: 24, westeurope: 86, westus2: 62, southeastasia: 196 } },
  Europe: { pop: "Amsterdam, Netherlands", latency: { eastus: 92, westeurope: 12, westus2: 138, southeastasia: 172 } },
  "Asia Pacific": { pop: "Singapore", latency: { eastus: 218, westeurope: 164, westus2: 176, southeastasia: 8 } },
};
const TEST_LOCATIONS = Object.keys(LOCATION_POPS) as Array<TrafficRequest["location"]>;

/**
 * Front Door picks the nearest healthy origin among the lowest-priority
 * origins (priority 1 is highest). Weight breaks ties inside one Region.
 * Returns the requests a traffic test from three locations would make.
 */
export function routeRequests(state: MultiRegionState, group: FdOriginGroup): TrafficRequest[] {
  const usable = group.origins.filter((origin) => origin.enabled && originHealth(state, origin) === "Healthy");
  const bestPriority = usable.length > 0 ? Math.min(...usable.map((origin) => origin.priority)) : null;
  const preferred = bestPriority === null ? [] : usable.filter((origin) => origin.priority === bestPriority);
  return TEST_LOCATIONS.map((location) => {
    const info = LOCATION_POPS[location];
    if (preferred.length === 0) {
      return {
        location,
        pop: info.pop,
        origin: null,
        region: null,
        latencyMs: 0,
        status: 503,
        note: "No healthy origin is available, so Front Door returned 503.",
      };
    }
    const ranked = [...preferred].sort((a, b) => {
      const latencyA = info.latency[a.region] ?? 250;
      const latencyB = info.latency[b.region] ?? 250;
      if (latencyA !== latencyB) return latencyA - latencyB;
      if (b.weight !== a.weight) return b.weight - a.weight;
      return a.name.localeCompare(b.name);
    });
    const chosen = ranked[0];
    const latency = info.latency[chosen.region] ?? 250;
    return {
      location,
      pop: info.pop,
      origin: chosen.name,
      region: chosen.region,
      latencyMs: latency,
      status: 200,
      note: `Served by the nearest healthy origin in ${regionLabel(chosen.region)} (priority ${chosen.priority}).`,
    };
  });
}

export function trafficRunOk(run: TrafficRun): boolean {
  return run.requests.length === TEST_LOCATIONS.length && run.requests.every((request) => request.status === 200);
}

export function regionsServed(run: TrafficRun): Region[] {
  return [...new Set(run.requests.filter((request) => request.status === 200 && request.region).map((request) => request.region as Region))];
}

export function runTrafficTest(state: MultiRegionState, profileName: string, now: string): SimResult {
  const profile = findFrontDoor(state, profileName);
  if (!profile) {
    return fail(`Front Door profile '${profileName}' was not found.`);
  }
  const route = profile.routes.find((item) => item.enabled && item.endpointName === profile.endpoint.name);
  if (!route) {
    return fail("Add a routing rule from the endpoint to an origin group before running the traffic test.");
  }
  const group = profile.originGroups.find((item) => item.name === route.originGroup);
  if (!group || group.origins.length === 0) {
    return fail("The route's origin group has no origins. Add app-eastus and app-westeurope first.");
  }
  if (!group.probe.enabled) {
    return fail("Turn on health probes for the origin group first, so Front Door knows which origins are healthy.");
  }
  const run: TrafficRun = { id: state.nextRunId, at: now, requests: routeRequests(state, group) };
  return ok({ ...state, trafficRuns: [...state.trafficRuns, run], nextRunId: state.nextRunId + 1 });
}

export function dataTierResilient(state: MultiRegionState): boolean {
  const cosmos = labCosmos(state);
  const storage = labStorage(state);
  const cosmosOk = Boolean(
    cosmos &&
      cosmos.api === "NoSQL" &&
      cosmos.location === "eastus" &&
      cosmos.regions.includes("eastus") &&
      cosmos.regions.includes("westeurope") &&
      cosmos.multiRegionWrites &&
      cosmos.defaultConsistency === "Session" &&
      cosmos.conflictResolution === "LastWriterWins",
  );
  return Boolean(cosmosOk && storage && isGeoRedundant(storage.redundancy));
}

export function dataTierRpoSeconds(state: MultiRegionState): number {
  return dataTierResilient(state) ? 0 : GAME_DAY_RPO_SECONDS;
}

export function startGameDay(state: MultiRegionState, now: string): SimResult {
  const profile = labProfile(state);
  const group = labOriginGroup(state);
  if (!profile || !group) {
    return fail("Create the Front Door profile and its origin group before starting the game day.");
  }
  if (!group.origins.some((origin) => origin.region === "eastus") || !group.origins.some((origin) => origin.region === "westeurope")) {
    return fail("The game day needs one origin in East US and one in West Europe.");
  }
  if (state.gameDay.phase === "started") {
    return fail("The game day is already running. Choose Refresh to see the health probe results.");
  }
  if (state.gameDay.phase === "outage") {
    return fail("The East US Region is already down. Restore it before starting another game day.");
  }
  if (state.gameDay.phase === "restored") {
    // A new game day replaces the old report, so the learner can redo the
    // drill after fixing the data tier. The tasks then have to be re-proved.
    return ok({
      ...state,
      gameDay: {
        ...initialGameDay(),
        phase: "started",
        startedAt: now,
      },
    });
  }
  return ok({
    ...state,
    gameDay: {
      ...initialGameDay(),
      phase: "started",
      startedAt: now,
    },
  });
}

/** The explicit time-based step: health probes notice the outage. */
export function refreshGameDay(state: MultiRegionState, now: string): SimResult {
  if (state.gameDay.phase === "idle") {
    return fail("Start the game day first.");
  }
  if (state.gameDay.phase === "restored") {
    return fail("The Region is already restored. The recovery report is below.");
  }
  const group = labOriginGroup(state);
  if (!group) {
    return fail("The origin group is missing. Create it before running the game day.");
  }
  const resilient = dataTierResilient(state);
  const outageState: MultiRegionState = { ...state, gameDay: { ...state.gameDay, phase: "outage" } };
  const requests = routeRequests(outageState, group).map((request) => ({
    ...request,
    note:
      request.region === "westeurope"
        ? `East US failed its ${group.probe.path} probe, so Front Door sent this request to West Europe.`
        : request.note,
  }));
  const onlyWestEurope = requests.every((request) => request.status === 200 && request.region === "westeurope");
  const ordersLost = resilient ? 0 : 42;
  return ok({
    ...state,
    gameDay: {
      ...state.gameDay,
      phase: "outage",
      refreshedAt: now,
      recentRequests: requests,
      openSessions: OPEN_SESSIONS,
      sessionTokensValid: resilient,
      ordersLost,
      rpoSeconds: dataTierRpoSeconds(state),
      outageVerified: state.gameDay.outageVerified || (onlyWestEurope && ordersLost === 0),
    },
  });
}

export function restoreRegion(state: MultiRegionState, now: string): SimResult {
  if (state.gameDay.phase !== "outage") {
    return fail("Refresh the game day first, so the East US outage is in effect.");
  }
  const group = labOriginGroup(state);
  if (!group) {
    return fail("The origin group is missing.");
  }
  const rtoSeconds = Math.max(30, group.probe.intervalSeconds * 3);
  const requests = routeRequests({ ...state, gameDay: { ...state.gameDay, phase: "restored" } }, group);
  return ok({
    ...state,
    gameDay: {
      ...state.gameDay,
      phase: "restored",
      recentRequests: requests,
      report: {
        restoredAt: now,
        rtoSeconds,
        requestsFailed: 0,
        ordersLost: state.gameDay.ordersLost,
        rpoSeconds: dataTierRpoSeconds(state),
      },
    },
  });
}

/* ---------------------------------------------------------------------- */
/* Tasks                                                                  */
/* ---------------------------------------------------------------------- */

function cosmosMissing(cosmos: CosmosAccount | undefined): string | null {
  if (!cosmos) {
    return "Create an Azure Cosmos DB for NoSQL account in East US, then replicate it to West Europe.";
  }
  if (cosmos.location !== "eastus") {
    return `${cosmos.name} has primary location ${regionLabel(cosmos.location)}. The shop's primary Region is East US.`;
  }
  if (!cosmos.regions.includes("eastus") || !cosmos.regions.includes("westeurope")) {
    return `Replicate data globally on ${cosmos.name}: add West Europe so the account has East US and West Europe.`;
  }
  if (!cosmos.multiRegionWrites) {
    return `Enable multi-region writes on ${cosmos.name} so both Regions can accept orders.`;
  }
  if (cosmos.conflictResolution !== "LastWriterWins") {
    return "Set the conflict resolution policy to Last Writer Wins so concurrent writes resolve automatically.";
  }
  if (cosmos.defaultConsistency !== "Session") {
    return `Default consistency is ${cosmos.defaultConsistency}. Use Session consistency so a shopper reads their own writes.`;
  }
  if (!cosmos.automaticFailover) {
    return `Turn on automatic failover for ${cosmos.name}.`;
  }
  return null;
}

function frontDoorMissing(state: MultiRegionState): string | null {
  const profile = labProfile(state);
  if (!profile) {
    return `Create a Standard or Premium Front Door profile with endpoint ${LAB_ENDPOINT}.`;
  }
  if (profile.endpoint.hostName !== LAB_ENDPOINT) {
    return `The endpoint is ${profile.endpoint.hostName}. The shop uses ${LAB_ENDPOINT}.`;
  }
  const group = profile.originGroups[0];
  if (!group) {
    return `In ${profile.name} > Origin groups, choose + Create and create ${LAB_ORIGIN_GROUP} with app-eastus and app-westeurope.`;
  }
  const east = group.origins.find((origin) => origin.name === "app-eastus");
  const west = group.origins.find((origin) => origin.name === "app-westeurope");
  if (!east || !west) {
    return `${group.name} needs origins named app-eastus and app-westeurope, each with its App Service host name.`;
  }
  if (east.priority !== 1 || west.priority !== 1) {
    return `Active-active needs priority 1 on both origins. ${east.name} is priority ${east.priority} and ${west.name} is priority ${west.priority}; priority 2 would make one Region a passive standby.`;
  }
  if (!group.probe.enabled) {
    return `Turn on health probes for ${group.name}.`;
  }
  if (group.probe.path !== LAB_PROBE.path || group.probe.intervalSeconds !== LAB_PROBE.intervalSeconds || group.probe.protocol !== LAB_PROBE.protocol) {
    return `Set the health probe to HTTPS ${LAB_PROBE.path} every ${LAB_PROBE.intervalSeconds} seconds so Front Door detects a Region outage.`;
  }
  const route = profile.routes.find((item) => item.enabled && item.originGroup === group.name);
  if (!route) {
    return `Add a routing rule from https://${profile.endpoint.hostName}/ to ${group.name}.`;
  }
  return null;
}

export function multiRegionAppAzureTasks(state: MultiRegionState): LabTask[] {
  const cosmos = labCosmos(state);
  const storage = labStorage(state);
  const cosmosProblem = cosmosMissing(cosmos);
  let createReplicaDone = !cosmosProblem;
  let replicaHint: string | null = cosmosProblem;
  if (!storage) {
    createReplicaDone = false;
    replicaHint = cosmosProblem ?? "Create a storage account in East US with GRS or GZRS replication.";
  } else if (!isGeoRedundant(storage.redundancy)) {
    createReplicaDone = false;
    replicaHint = `${dyn(storage.name)} uses ${dyn(storage.redundancy)}. Change its replication to GRS or GZRS on the Configuration page.`;
  }

  const routingProblem = frontDoorMissing(state);
  const lastRun = state.trafficRuns[state.trafficRuns.length - 1];
  let verifyDone = false;
  let verifyHint: string | null = null;
  if (!lastRun) {
    verifyHint = "Open Front Door > Frontend manager and choose Run traffic test.";
  } else if (!trafficRunOk(lastRun)) {
    verifyHint = "One or more simulated requests failed. Check that both origins are enabled and healthy, then run the test again.";
  } else {
    const served = regionsServed(lastRun);
    verifyDone = served.includes("eastus") && served.includes("westeurope");
    if (!verifyDone) {
      verifyHint = `Only ${dyn(served.map(regionLabel).join(", ") || "no Region")} served traffic. Active-active needs both origins at priority 1 with weight 100, so North America, Europe and Asia Pacific all get an answer.`;
    }
  }

  const game = state.gameDay;
  const failoverDone = game.outageVerified;
  let failoverHint: string | null = null;
  if (!failoverDone) {
    if (game.phase === "idle") {
      failoverHint = "Open Front Door > Overview and choose Start game day.";
    } else if (game.phase === "started") {
      failoverHint = "Choose Refresh on Overview. The East US health probe should go Unhealthy and traffic should move to West Europe.";
    } else if (game.phase === "outage") {
      failoverHint =
        game.ordersLost > 0
          ? `The outage lost ${dyn(game.ordersLost)} orders: the data tier is not multi-region yet. Fix Cosmos DB multi-region writes with Last Writer Wins and GRS/GZRS storage, then restore and run the game day again.`
          : "Traffic is not fully on West Europe yet. Check the origin health and the recent requests on Overview.";
    } else if (game.phase === "restored") {
      failoverHint =
        "The last game day did not prove zero lost orders. Fix the data tier, then choose Start game day again for a clean run.";
    }
  }

  const report = game.report;
  const restoreDone = Boolean(report && game.phase === "restored");
  let restoreHint: string | null = null;
  if (!restoreDone) {
    restoreHint =
      game.phase === "outage"
        ? "Choose Restore region on Overview, then review the recovery report."
        : "Run the game day first. Restore region becomes available once East US is down.";
  }

  return [
    {
      id: "create-replica",
      title: "Make the data tier multi-region",
      detail: `In Azure Cosmos DB create a NoSQL account in East US (provisioned throughput or serverless), use Replicate data globally to add West Europe, turn on multi-region writes and automatic failover, keep Default consistency Session with Last Writer Wins conflict resolution. Then create a Storage account with GRS or GZRS replication, not LRS.`,
      done: createReplicaDone,
      hint: replicaHint,
    },
    {
      id: "configure-global-routing",
      title: "Route users through Front Door",
      detail: `Create a Standard or Premium Front Door profile with endpoint ${LAB_ENDPOINT}. In Origin groups choose + Create to make ${LAB_ORIGIN_GROUP} with origins app-eastus and app-westeurope (both priority 1, weight 100) and a health probe on HTTPS ${LAB_PROBE.path} every 30 seconds. Add a routing rule from https://${LAB_ENDPOINT}/ to the origin group.`,
      done: routingProblem === null,
      hint: routingProblem,
    },
    {
      id: "verify-routing",
      title: "Test global routing",
      detail:
        "In Front Door > Frontend manager choose Run traffic test. Requests go from North America, Europe and Asia Pacific. Each location should get a 200 from the nearest healthy origin, and both Regions should serve some traffic.",
      done: verifyDone,
      hint: verifyHint,
    },
    {
      id: "failover-region",
      title: "Survive a Region outage",
      detail:
        "On Front Door > Overview choose Start game day, then Refresh. The East US origin should go Unhealthy, every recent request should be served by West Europe, open sessions should stay valid through multi-region writes and session tokens, and orders lost should be 0.",
      done: failoverDone,
      hint: failoverHint,
    },
    {
      id: "restore-region",
      title: "Recover and prove resilience",
      detail:
        "Choose Restore region on Overview. East US should become healthy again, traffic should rebalance across both Regions, and the recovery report should show the RTO, 0 failed requests and 0 lost orders.",
      done: restoreDone,
      hint: restoreHint,
    },
  ];
}

/* ---------------------------------------------------------------------- */
/* Project resources                                                      */
/* ---------------------------------------------------------------------- */

const rtoLabel = (seconds: number) => (seconds >= 60 ? `${Math.floor(seconds / 60)}m ${seconds % 60}s` : `${seconds}s`);

export function multiRegionAppAzureProjectResources(state: MultiRegionState): ProjectResource[] {
  const cosmos = labCosmos(state);
  const storage = labStorage(state);
  const profile = labProfile(state);
  const group = labOriginGroup(state);
  const game = state.gameDay;
  return [
    {
      label: "Cosmos DB",
      value: cosmos
        ? `${cosmos.name} (${cosmos.api}, ${cosmos.regions.map(regionLabel).join(" + ")}, ${cosmos.defaultConsistency} consistency, multi-region writes ${cosmos.multiRegionWrites ? "on" : "off"}, ${CONFLICT_LABELS[cosmos.conflictResolution]} conflict resolution)`
        : "Not created",
    },
    {
      label: "Storage account",
      value: storage
        ? `${storage.name} (${storage.redundancy}${storage.objectReplication ? ", object replication to the paired region" : ""}, ${regionLabel(storage.location)})`
        : "Not created",
    },
    {
      label: "Front Door",
      value: profile ? `${profile.name} (${profile.tier}) at https://${profile.endpoint.hostName}` : "Not created",
    },
    {
      label: "Origin group",
      value: group
        ? `${group.name}: ${group.origins
            .map((origin) => `${origin.name} (${regionLabel(origin.region)}, priority ${origin.priority}, weight ${origin.weight})`)
            .join(", ")}`
        : "Not created",
    },
    {
      label: "Health probes",
      value: group
        ? group.probe.enabled
          ? `${group.probe.protocol} ${group.probe.path} every ${group.probe.intervalSeconds}s`
          : "Disabled"
        : "Not configured",
    },
    {
      label: "Game day",
      value: game.report
        ? `Outage survived on West Europe; RPO ${game.report.rpoSeconds}s, RTO ${rtoLabel(game.report.rtoSeconds)}, requests failed ${game.report.requestsFailed}, orders lost ${game.report.ordersLost}`
        : game.outageVerified
          ? `East US outage verified: only West Europe served traffic, orders lost ${game.ordersLost}, RPO ${game.rpoSeconds}s; recovery report not shown yet`
          : "Not run",
    },
  ];
}