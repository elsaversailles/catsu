import { dyn } from "../../labs/guide-text";
/**
 * A pure, in-memory model of the parts of Azure Cosmos DB for NoSQL, Azure
 * Functions (Function App) and Azure API Management that Lab 7 (Azure) uses:
 * a serverless products container, HTTP-triggered CRUD functions that sign in
 * to Cosmos DB with a managed identity, and an API Management API imported
 * from the function app, with a Test console. Every action returns a new state
 * or an error worded like the portal's. Nothing here reads the clock or uses
 * randomness: callers pass `now`, and IDs and keys are derived from names.
 */
import type { LabTask } from "@/lib/labs/project";
import type { ProjectResource } from "@/lib/labs/types";

export const SUBSCRIPTION = "Sandbox subscription";
export const SUBSCRIPTION_ID = "4b7d1e92-3c6a-4f58-9e21-7a0c5d83f146";
export const RESOURCE_GROUP = "rg-products-api";
export const REGION_LABEL = "East US";

export const REGIONS = [
  { value: "eastus", label: "(US) East US", short: "East US" },
  { value: "westus2", label: "(US) West US 2", short: "West US 2" },
  { value: "westeurope", label: "(Europe) West Europe", short: "West Europe" },
  { value: "southeastasia", label: "(Asia Pacific) Southeast Asia", short: "Southeast Asia" },
] as const;
export type Region = (typeof REGIONS)[number]["value"];
export const regionLabel = (region: Region) => REGIONS.find((item) => item.value === region)?.short ?? region;

/** What the lab asks for. */
export const LAB_DATABASE = "ShopDB";
export const LAB_CONTAINER = "products";
export const LAB_PARTITION_KEY = "/category";
export const ENDPOINT_SETTING = "COSMOS_ENDPOINT";

/* ---------------------------------------------------------------------- */
/* Deterministic IDs                                                      */
/* ---------------------------------------------------------------------- */

/** FNV-1a based hex string, so IDs and keys are stable for a given name. */
export function hexFrom(seed: string, length: number): string {
  let out = "";
  let round = 0;
  let hash = 2166136261;
  while (out.length < length) {
    for (const char of `${seed}#${round}`) {
      hash ^= char.charCodeAt(0);
      hash = Math.imul(hash, 16777619) >>> 0;
    }
    out += hash.toString(16).padStart(8, "0");
    round += 1;
  }
  return out.slice(0, length);
}

export function guidFrom(seed: string): string {
  const h = hexFrom(seed, 32);
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

/* ---------------------------------------------------------------------- */
/* Types                                                                  */
/* ---------------------------------------------------------------------- */

export type CapacityMode = "provisioned" | "serverless";
export type ProductItem = Record<string, unknown> & { id: string };

export interface CosmosContainer {
  id: string;
  partitionKey: string;
  items: ProductItem[];
}

export interface CosmosDatabase {
  id: string;
  containers: CosmosContainer[];
}

export type CosmosDataRole = "Cosmos DB Built-in Data Reader" | "Cosmos DB Built-in Data Contributor";
export const DATA_ROLES: Array<{ value: CosmosDataRole; id: string; description: string }> = [
  {
    value: "Cosmos DB Built-in Data Reader",
    id: "00000000-0000-0000-0000-000000000001",
    description: "Read items, run queries and read the change feed.",
  },
  {
    value: "Cosmos DB Built-in Data Contributor",
    id: "00000000-0000-0000-0000-000000000002",
    description: "Read, create, replace and delete items, and run queries.",
  },
];

export interface DataRoleAssignment {
  id: string;
  role: CosmosDataRole;
  /** The function app whose system-assigned identity is the principal. */
  principalName: string;
  principalId: string;
  scope: string;
}

export interface CosmosAccount {
  name: string;
  resourceGroup: string;
  location: Region;
  capacityMode: CapacityMode;
  freeTier: boolean;
  endpoint: string;
  createdAt: string;
  databases: CosmosDatabase[];
  roleAssignments: DataRoleAssignment[];
}

export type HostingPlan = "flex" | "consumption" | "premium" | "appservice";
export const HOSTING_PLANS: Array<{ value: HostingPlan; label: string; description: string; billing: string; badge?: string }> = [
  {
    value: "flex",
    label: "Flex Consumption",
    description: "Get high scalability with compute choices, virtual networking, and pay-as-you-go billing.",
    billing: "Pay per execution, scales to zero",
    badge: "Recommended",
  },
  {
    value: "consumption",
    label: "Consumption",
    description: "Pay for compute resources when your functions are running (pay-as-you-go).",
    billing: "Pay per execution, scales to zero",
  },
  {
    value: "premium",
    label: "Functions Premium",
    description: "Scale with pre-warmed instances that avoid cold starts, with virtual network integration.",
    billing: "Billed per instance hour, at least one instance always on",
  },
  {
    value: "appservice",
    label: "App Service",
    description: "Run functions on an App Service plan you already pay for, with predictable costs.",
    billing: "Billed per instance hour for the plan",
  },
];
export const planLabel = (plan: HostingPlan) => HOSTING_PLANS.find((item) => item.value === plan)!.label;
export const isPayPerUse = (plan: HostingPlan) => plan === "flex" || plan === "consumption";

export type RuntimeVersion = "22" | "20";
export type HttpMethod = "GET" | "POST" | "PUT" | "DELETE" | "PATCH";
export const HTTP_METHODS: HttpMethod[] = ["GET", "POST", "PUT", "DELETE", "PATCH"];
export type AuthLevel = "function" | "anonymous" | "admin";
export const AUTH_LEVELS: Array<{ value: AuthLevel; label: string; description: string }> = [
  { value: "function", label: "Function", description: "Callers need a function key. API Management gets its own key when you import the app." },
  { value: "anonymous", label: "Anonymous", description: "Anyone who knows the URL can call the function." },
  { value: "admin", label: "Admin", description: "Callers need the master key. Too powerful to share with an API gateway." },
];
export const authLabel = (level: AuthLevel) => AUTH_LEVELS.find((item) => item.value === level)!.label;

export interface HttpFunction {
  name: string;
  template: "HTTP trigger";
  authLevel: AuthLevel;
  route: string;
  methods: HttpMethod[];
}

export interface AppSetting {
  name: string;
  value: string;
}

export interface FunctionApp {
  name: string;
  resourceGroup: string;
  plan: HostingPlan;
  runtime: "Node.js";
  version: RuntimeVersion;
  region: Region;
  hostname: string;
  identity: { enabled: boolean; principalId: string | null };
  appSettings: AppSetting[];
  functions: HttpFunction[];
  createdAt: string;
}

export type ApimTier = "Consumption" | "Developer" | "Basic" | "Standard" | "Premium";
export const APIM_TIERS: Array<{ value: ApimTier; label: string; description: string }> = [
  { value: "Consumption", label: "Consumption (99.95% SLA)", description: "Serverless: pay per call, with a free monthly allowance. Ready in minutes." },
  { value: "Developer", label: "Developer (no SLA)", description: "For evaluation only. Billed every hour, no SLA." },
  { value: "Basic", label: "Basic (99.95% SLA)", description: "Entry-level production tier, billed every hour per unit." },
  { value: "Standard", label: "Standard (99.95% SLA)", description: "Medium-volume production tier, billed every hour per unit." },
  { value: "Premium", label: "Premium (99.95% or 99.99% SLA)", description: "Multi-region and virtual network support, billed every hour per unit." },
];

export type ApimProduct = "Starter" | "Unlimited";
export const APIM_PRODUCTS: ApimProduct[] = ["Starter", "Unlimited"];

export interface ApimOperation {
  id: string;
  displayName: string;
  method: HttpMethod;
  /** Like "/products/{id}". */
  urlTemplate: string;
  functionName: string;
}

export interface ApimApi {
  name: string;
  displayName: string;
  suffix: string;
  functionApp: string;
  products: ApimProduct[];
  operations: ApimOperation[];
  createdAt: string;
}

export interface ApimService {
  name: string;
  resourceGroup: string;
  region: Region;
  tier: ApimTier;
  organization: string;
  adminEmail: string;
  gatewayUrl: string;
  subscriptionKey: string;
  apis: ApimApi[];
  createdAt: string;
}

export type CrudKind = "create" | "list" | "read" | "update" | "delete";

export interface TestRun {
  service: string;
  api: string;
  operation: string;
  method: HttpMethod;
  kind: CrudKind | null;
  status: number;
  /** The function's error when Cosmos DB RBAC blocked the call. */
  blockedByRbac: boolean;
}

export interface ActivityEntry {
  operation: string;
  resource: string;
  time: string;
}

export interface ServerlessState {
  accounts: CosmosAccount[];
  functionApps: FunctionApp[];
  apimServices: ApimService[];
  testRuns: TestRun[];
  activity: ActivityEntry[];
}

export type SimResult = { ok: true; state: ServerlessState } | { ok: false; error: string };

const ok = (state: ServerlessState): SimResult => ({ ok: true, state });
const fail = (error: string): SimResult => ({ ok: false, error });

export function createInitialServerlessState(): ServerlessState {
  return { accounts: [], functionApps: [], apimServices: [], testRuns: [], activity: [] };
}

const log = (state: ServerlessState, operation: string, resource: string, now: string): ActivityEntry[] => [
  ...state.activity,
  { operation, resource, time: now },
];

/* ---------------------------------------------------------------------- */
/* Lookups                                                                */
/* ---------------------------------------------------------------------- */

export const findAccount = (state: ServerlessState, name: string) => state.accounts.find((item) => item.name === name);
export const findFunctionApp = (state: ServerlessState, name: string) => state.functionApps.find((item) => item.name === name);
export const findApim = (state: ServerlessState, name: string) => state.apimServices.find((item) => item.name === name);
export const findApi = (service: ApimService, name: string) => service.apis.find((item) => item.name === name);
export const findDatabase = (account: CosmosAccount, id: string) => account.databases.find((item) => item.id === id);
export const findContainer = (account: CosmosAccount, database: string, container: string) =>
  findDatabase(account, database)?.containers.find((item) => item.id === container);
export const findFunction = (app: FunctionApp, name: string) => app.functions.find((item) => item.name.toLowerCase() === name.toLowerCase());
export const appSetting = (app: FunctionApp, name: string) => app.appSettings.find((item) => item.name === name)?.value;

export const cosmosEndpoint = (name: string) => `https://${name}.documents.azure.com:443/`;
export const functionHostname = (name: string) => `${name}.azurewebsites.net`;
export const gatewayUrl = (name: string) => `https://${name}.azure-api.net`;
export const apiUrl = (service: ApimService, api: ApimApi) => `${service.gatewayUrl}/${api.suffix}`;

/** "https://x.documents.azure.com:443/" and "https://x.documents.azure.com" are the same endpoint. */
export function normalizeEndpoint(value: string): string {
  return value.trim().toLowerCase().replace(/\/+$/, "").replace(/:443$/, "");
}

/** The account an app's COSMOS_ENDPOINT setting points at, if it exists. */
export function endpointAccount(state: ServerlessState, app: FunctionApp): CosmosAccount | undefined {
  const value = appSetting(app, ENDPOINT_SETTING);
  if (value === undefined) {
    return undefined;
  }
  return state.accounts.find((account) => normalizeEndpoint(account.endpoint) === normalizeEndpoint(value));
}

export function rolesFor(account: CosmosAccount, app: FunctionApp): CosmosDataRole[] {
  if (!app.identity.enabled || !app.identity.principalId) {
    return [];
  }
  return account.roleAssignments.filter((item) => item.principalId === app.identity.principalId).map((item) => item.role);
}

/* ---------------------------------------------------------------------- */
/* Azure Cosmos DB                                                        */
/* ---------------------------------------------------------------------- */

export const ACCOUNT_NAME_RULE =
  "The name can contain only lowercase letters, numbers and the '-' character, must be between 3 and 44 characters long, and can't start or end with '-'.";
export const TAKEN_ACCOUNT_NAMES = ["cosmos", "products", "shop", "cosmosdb", "productsdb"];

export interface CreateCosmosInput {
  resourceGroup: string;
  name: string;
  location: Region;
  capacityMode: CapacityMode;
  freeTier: boolean;
}

export function defaultCreateCosmosInput(): CreateCosmosInput {
  return { resourceGroup: "", name: "", location: "eastus", capacityMode: "provisioned", freeTier: false };
}

export function validateCreateCosmos(state: ServerlessState, input: CreateCosmosInput) {
  const name = input.name.trim();
  let nameError: string | null = null;
  if (!name) {
    nameError = "The value must not be empty.";
  } else if (name.length < 3 || name.length > 44 || !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(name)) {
    nameError = ACCOUNT_NAME_RULE;
  } else if (TAKEN_ACCOUNT_NAMES.includes(name) || findAccount(state, name)) {
    nameError = `The account name '${name}' is already in use. Account names are global: they become part of the URI ${cosmosEndpoint(name)}.`;
  }
  return {
    resourceGroup: input.resourceGroup === RESOURCE_GROUP ? null : "Select a resource group.",
    name: nameError,
  };
}

export function createCosmosAccount(state: ServerlessState, input: CreateCosmosInput, now: string): SimResult {
  const errors = validateCreateCosmos(state, input);
  const first = errors.resourceGroup ?? errors.name;
  if (first) {
    return fail(first);
  }
  const name = input.name.trim();
  const account: CosmosAccount = {
    name,
    resourceGroup: input.resourceGroup,
    location: input.location,
    capacityMode: input.capacityMode,
    freeTier: input.capacityMode === "provisioned" && input.freeTier,
    endpoint: cosmosEndpoint(name),
    createdAt: now,
    databases: [],
    roleAssignments: [],
  };
  return ok({ ...state, accounts: [...state.accounts, account], activity: log(state, "Create or Update Cosmos DB Account", name, now) });
}

export function deleteCosmosAccount(state: ServerlessState, name: string, now: string): SimResult {
  if (!findAccount(state, name)) {
    return fail(`The Cosmos DB account '${name}' wasn't found.`);
  }
  return ok({ ...state, accounts: state.accounts.filter((item) => item.name !== name), activity: log(state, "Delete Cosmos DB Account", name, now) });
}

function validateResourceId(value: string, label: string): string | null {
  const id = value.trim();
  if (!id) {
    return `${label} is required.`;
  }
  if (id.length > 255 || /[/\\#?]/.test(id) || id.endsWith(" ")) {
    return `${label} can't contain '/', '\\', '#' or '?', or end with a space.`;
  }
  return null;
}

export function validatePartitionKey(path: string): string | null {
  const value = path.trim();
  if (!value) {
    return "Partition key is required.";
  }
  if (!value.startsWith("/")) {
    return "The partition key path must start with a forward slash (/), like /category.";
  }
  if (!/^(\/[^/\s]+)+$/.test(value)) {
    return `The partition key path '${value}' is invalid. Use a property path like /category.`;
  }
  return null;
}

export interface NewContainerInput {
  databaseMode: "new" | "existing";
  databaseId: string;
  containerId: string;
  partitionKey: string;
}

export function validateNewContainer(account: CosmosAccount, input: NewContainerInput) {
  const databaseId = input.databaseId.trim();
  let database = validateResourceId(input.databaseId, "Database id");
  if (!database && input.databaseMode === "new" && findDatabase(account, databaseId)) {
    database = "Resource with specified id or name already exists.";
  }
  if (!database && input.databaseMode === "existing" && !findDatabase(account, databaseId)) {
    database = "Choose an existing database.";
  }
  let container = validateResourceId(input.containerId, "Container id");
  if (!container && findContainer(account, databaseId, input.containerId.trim())) {
    container = "Resource with specified id or name already exists.";
  }
  return { database, container, partitionKey: validatePartitionKey(input.partitionKey) };
}

export function createContainer(state: ServerlessState, accountName: string, input: NewContainerInput, now: string): SimResult {
  const account = findAccount(state, accountName);
  if (!account) {
    return fail(`The Cosmos DB account '${accountName}' wasn't found.`);
  }
  const errors = validateNewContainer(account, input);
  const first = errors.database ?? errors.container ?? errors.partitionKey;
  if (first) {
    return fail(first);
  }
  const databaseId = input.databaseId.trim();
  const container: CosmosContainer = { id: input.containerId.trim(), partitionKey: input.partitionKey.trim(), items: [] };
  const databases = findDatabase(account, databaseId)
    ? account.databases.map((db) => (db.id === databaseId ? { ...db, containers: [...db.containers, container] } : db))
    : [...account.databases, { id: databaseId, containers: [container] }];
  return ok({
    ...state,
    accounts: state.accounts.map((item) => (item.name === accountName ? { ...item, databases } : item)),
    activity: log(state, "Create SQL container", `${accountName}/${databaseId}/${container.id}`, now),
  });
}

export function deleteContainer(state: ServerlessState, accountName: string, databaseId: string, containerId: string, now: string): SimResult {
  const account = findAccount(state, accountName);
  if (!account || !findContainer(account, databaseId, containerId)) {
    return fail(`The container '${containerId}' wasn't found.`);
  }
  const databases = account.databases.map((db) =>
    db.id === databaseId ? { ...db, containers: db.containers.filter((item) => item.id !== containerId) } : db,
  );
  return ok({
    ...state,
    accounts: state.accounts.map((item) => (item.name === accountName ? { ...item, databases } : item)),
    activity: log(state, "Delete SQL container", `${accountName}/${databaseId}/${containerId}`, now),
  });
}

/** Simulated stand-in for `az cosmosdb sql role assignment create`. */
export function assignDataRole(
  state: ServerlessState,
  accountName: string,
  input: { role: CosmosDataRole; functionApp: string },
  now: string,
): SimResult {
  const account = findAccount(state, accountName);
  if (!account) {
    return fail(`The Cosmos DB account '${accountName}' wasn't found.`);
  }
  const app = findFunctionApp(state, input.functionApp);
  if (!app) {
    return fail("Select a member.");
  }
  if (!app.identity.enabled || !app.identity.principalId) {
    return fail(
      `${app.name} has no system-assigned managed identity, so there's no principal to assign the role to. Turn it on in the function app's Settings > Identity first.`,
    );
  }
  if (account.roleAssignments.some((item) => item.principalId === app.identity.principalId && item.role === input.role)) {
    return fail(`${app.name} already has the ${input.role} role on this account.`);
  }
  const assignment: DataRoleAssignment = {
    id: guidFrom(`${account.name}/${app.identity.principalId}/${input.role}`),
    role: input.role,
    principalName: app.name,
    principalId: app.identity.principalId,
    scope: "/",
  };
  return ok({
    ...state,
    accounts: state.accounts.map((item) => (item.name === accountName ? { ...item, roleAssignments: [...item.roleAssignments, assignment] } : item)),
    activity: log(state, "Create SQL role assignment", `${accountName}/${input.role} for ${app.name}`, now),
  });
}

export function removeDataRole(state: ServerlessState, accountName: string, id: string, now: string): SimResult {
  const account = findAccount(state, accountName);
  if (!account || !account.roleAssignments.some((item) => item.id === id)) {
    return fail("The role assignment wasn't found.");
  }
  return ok({
    ...state,
    accounts: state.accounts.map((item) =>
      item.name === accountName ? { ...item, roleAssignments: item.roleAssignments.filter((assignment) => assignment.id !== id) } : item,
    ),
    activity: log(state, "Delete SQL role assignment", `${accountName}/${id}`, now),
  });
}

/* ---------------------------------------------------------------------- */
/* Function App                                                           */
/* ---------------------------------------------------------------------- */

export const FUNCTION_APP_NAME_RULE =
  "The name can contain only letters, numbers and hyphens, must be between 2 and 60 characters long, and can't start or end with a hyphen.";
/** Names other Azure customers already use: app names are global, they become <name>.azurewebsites.net. */
export const TAKEN_APP_NAMES = ["func-api", "products-api", "api", "functions", "func-products"];

export interface CreateFunctionAppInput {
  plan: HostingPlan;
  resourceGroup: string;
  name: string;
  version: RuntimeVersion;
  region: Region;
  identity: boolean;
}

export function defaultCreateFunctionAppInput(plan: HostingPlan): CreateFunctionAppInput {
  return { plan, resourceGroup: "", name: "", version: "22", region: "eastus", identity: false };
}

export function validateCreateFunctionApp(state: ServerlessState, input: CreateFunctionAppInput) {
  const name = input.name.trim();
  let nameError: string | null = null;
  if (!name) {
    nameError = "The value must not be empty.";
  } else if (name.length < 2 || name.length > 60 || !/^[A-Za-z0-9]+(-[A-Za-z0-9]+)*$/.test(name)) {
    nameError = FUNCTION_APP_NAME_RULE;
  } else if (TAKEN_APP_NAMES.includes(name.toLowerCase()) || state.functionApps.some((app) => app.name.toLowerCase() === name.toLowerCase())) {
    nameError = `The app name '${name}' is not available. App names are global because they become ${functionHostname(name.toLowerCase())}. Try another name, like func-products-api.`;
  }
  return {
    resourceGroup: input.resourceGroup === RESOURCE_GROUP ? null : "Select a resource group.",
    name: nameError,
  };
}

const DEFAULT_SETTINGS = (name: string): AppSetting[] => [
  { name: "APPLICATIONINSIGHTS_CONNECTION_STRING", value: `InstrumentationKey=${guidFrom(`${name}/ai`)};IngestionEndpoint=https://eastus-8.in.applicationinsights.azure.com/` },
  { name: "AzureWebJobsStorage__accountName", value: `st${hexFrom(name, 10)}` },
  { name: "FUNCTIONS_EXTENSION_VERSION", value: "~4" },
  { name: "FUNCTIONS_WORKER_RUNTIME", value: "node" },
];

export function createFunctionApp(state: ServerlessState, input: CreateFunctionAppInput, now: string): SimResult {
  const errors = validateCreateFunctionApp(state, input);
  const first = errors.resourceGroup ?? errors.name;
  if (first) {
    return fail(first);
  }
  const name = input.name.trim();
  const app: FunctionApp = {
    name,
    resourceGroup: input.resourceGroup,
    plan: input.plan,
    runtime: "Node.js",
    version: input.version,
    region: input.region,
    hostname: functionHostname(name.toLowerCase()),
    identity: { enabled: input.identity, principalId: input.identity ? guidFrom(`${name}/identity`) : null },
    appSettings: DEFAULT_SETTINGS(name),
    functions: [],
    createdAt: now,
  };
  return ok({ ...state, functionApps: [...state.functionApps, app], activity: log(state, "Create Web App", name, now) });
}

export function deleteFunctionApp(state: ServerlessState, name: string, now: string): SimResult {
  if (!findFunctionApp(state, name)) {
    return fail(`The function app '${name}' wasn't found.`);
  }
  return ok({ ...state, functionApps: state.functionApps.filter((item) => item.name !== name), activity: log(state, "Delete Web App", name, now) });
}

function updateApp(state: ServerlessState, name: string, change: (app: FunctionApp) => FunctionApp): ServerlessState {
  return { ...state, functionApps: state.functionApps.map((item) => (item.name === name ? change(item) : item)) };
}

/**
 * Turns the system-assigned identity on or off. Turning it off deletes the
 * identity: its role assignments stop working, and turning it back on creates
 * a new principal that needs new role assignments.
 */
export function setSystemIdentity(state: ServerlessState, appName: string, enabled: boolean, now: string): SimResult {
  const app = findFunctionApp(state, appName);
  if (!app) {
    return fail(`The function app '${appName}' wasn't found.`);
  }
  if (app.identity.enabled === enabled) {
    return ok(state);
  }
  const generation = state.activity.filter((item) => item.resource === appName && item.operation.startsWith("Update identity")).length;
  const principalId = enabled ? guidFrom(`${appName}/identity${generation === 0 ? "" : `/${generation}`}`) : null;
  const next = updateApp(state, appName, (item) => ({ ...item, identity: { enabled, principalId } }));
  return ok({ ...next, activity: log(state, `Update identity (${enabled ? "On" : "Off"})`, appName, now) });
}

export const SETTING_NAME_RULE = "App setting names can only contain letters, numbers (0-9), periods ('.'), and underscores ('_').";

export function validateAppSettings(settings: AppSetting[]): string | null {
  const seen = new Set<string>();
  for (const setting of settings) {
    const name = setting.name.trim();
    if (!name) {
      return "App setting name is required.";
    }
    if (!/^[A-Za-z0-9._]+$/.test(name)) {
      return `'${name}': ${SETTING_NAME_RULE}`;
    }
    if (seen.has(name.toLowerCase())) {
      return `An app setting named '${name}' already exists. App setting names must be unique.`;
    }
    seen.add(name.toLowerCase());
  }
  return null;
}

export function saveAppSettings(state: ServerlessState, appName: string, settings: AppSetting[], now: string): SimResult {
  if (!findFunctionApp(state, appName)) {
    return fail(`The function app '${appName}' wasn't found.`);
  }
  const error = validateAppSettings(settings);
  if (error) {
    return fail(error);
  }
  const clean = settings.map((item) => ({ name: item.name.trim(), value: item.value.trim() }));
  const next = updateApp(state, appName, (app) => ({ ...app, appSettings: clean }));
  return ok({ ...next, activity: log(state, "Update application settings", appName, now) });
}

export interface NewFunctionInput {
  name: string;
  authLevel: AuthLevel;
  route: string;
  methods: HttpMethod[];
}

export function normalizeRoute(route: string): string {
  return route.trim().replace(/\/+$/, "");
}

export function validateNewFunction(app: FunctionApp, input: NewFunctionInput) {
  const name = input.name.trim();
  let nameError: string | null = null;
  if (!name) {
    nameError = "A function name is required.";
  } else if (!/^[A-Za-z][A-Za-z0-9_-]{0,127}$/.test(name)) {
    nameError = "The name must start with a letter and can contain only letters, numbers, '-' and '_'.";
  } else if (findFunction(app, name)) {
    nameError = `A function named '${name}' already exists in ${app.name}.`;
  }
  const route = normalizeRoute(input.route);
  let routeError: string | null = null;
  if (!route) {
    routeError = "Enter a route template, like products or products/{id}.";
  } else if (route.startsWith("/")) {
    routeError = "Don't start the route with '/'. The route is relative: Functions adds it after https://<app>/api/.";
  } else if (/^api(\/|$)/i.test(route)) {
    routeError = "Don't include 'api/' in the route. Functions adds the /api prefix for you, so this would become /api/api/...";
  } else if (!/^[A-Za-z0-9_\-{}/.:?]+$/.test(route) || /\{\}/.test(route)) {
    routeError = "The route can contain letters, numbers, '/', '-', '_' and route parameters in braces, like {id}.";
  } else {
    const clash = app.functions.find(
      (fn) => routeShape(fn.route) === routeShape(route) && fn.methods.some((method) => input.methods.includes(method)),
    );
    if (clash) {
      const shared = clash.methods.filter((method) => input.methods.includes(method)).join(", ");
      routeError = `${clash.name} already handles ${shared} ${clash.route}. Two functions can't share a method and route.`;
    }
  }
  return {
    name: nameError,
    route: routeError,
    methods: input.methods.length === 0 ? "Select at least one HTTP method." : null,
  };
}

export function createFunction(state: ServerlessState, appName: string, input: NewFunctionInput, now: string): SimResult {
  const app = findFunctionApp(state, appName);
  if (!app) {
    return fail(`The function app '${appName}' wasn't found.`);
  }
  const errors = validateNewFunction(app, input);
  const first = errors.name ?? errors.route ?? errors.methods;
  if (first) {
    return fail(first);
  }
  const fn: HttpFunction = {
    name: input.name.trim(),
    template: "HTTP trigger",
    authLevel: input.authLevel,
    route: normalizeRoute(input.route),
    methods: HTTP_METHODS.filter((method) => input.methods.includes(method)),
  };
  const next = updateApp(state, appName, (item) => ({ ...item, functions: [...item.functions, fn] }));
  return ok({ ...next, activity: log(state, "Create function", `${appName}/${fn.name}`, now) });
}

export function deleteFunction(state: ServerlessState, appName: string, fnName: string, now: string): SimResult {
  const app = findFunctionApp(state, appName);
  if (!app || !findFunction(app, fnName)) {
    return fail(`The function '${fnName}' wasn't found.`);
  }
  const next = updateApp(state, appName, (item) => ({ ...item, functions: item.functions.filter((fn) => fn.name !== fnName) }));
  return ok({ ...next, activity: log(state, "Delete function", `${appName}/${fnName}`, now) });
}

/* ---------------------------------------------------------------------- */
/* Routes and CRUD behavior                                               */
/* ---------------------------------------------------------------------- */

const ITEM_ROUTE = /^products\/\{([A-Za-z][A-Za-z0-9]*)\}$/i;

/** "products" for the collection, "products/{}" for one item, anything else as typed. */
export function routeShape(route: string): string {
  const value = normalizeRoute(route).replace(/^\/+/, "");
  if (value.toLowerCase() === "products") {
    return "products";
  }
  if (ITEM_ROUTE.test(value)) {
    return "products/{}";
  }
  return value.toLowerCase().replace(/\{[^}]*\}/g, "{}");
}

/** The route parameter name in "products/{id}", or null. */
export function routeParam(route: string): string | null {
  const match = normalizeRoute(route).replace(/^\/+/, "").match(ITEM_ROUTE);
  return match ? match[1] : null;
}

export function crudKind(method: HttpMethod, route: string): CrudKind | null {
  const shape = routeShape(route);
  if (shape === "products") {
    return method === "POST" ? "create" : method === "GET" ? "list" : null;
  }
  if (shape === "products/{}") {
    return method === "GET" ? "read" : method === "PUT" ? "update" : method === "DELETE" ? "delete" : null;
  }
  return null;
}

/** The four operations the lab needs, plus the optional list. */
export const CRUD: Array<{ kind: CrudKind; method: HttpMethod; route: string; name: string; status: number; required: boolean }> = [
  { kind: "create", method: "POST", route: "products", name: "createProduct", status: 201, required: true },
  { kind: "read", method: "GET", route: "products/{id}", name: "getProduct", status: 200, required: true },
  { kind: "update", method: "PUT", route: "products/{id}", name: "updateProduct", status: 200, required: true },
  { kind: "delete", method: "DELETE", route: "products/{id}", name: "deleteProduct", status: 204, required: true },
  { kind: "list", method: "GET", route: "products", name: "listProducts", status: 200, required: false },
];
const REQUIRED_CRUD = CRUD.filter((item) => item.required);

export const crudLabel = (item: { method: HttpMethod; route: string }) => `${item.method} ${item.route}`;

/** The function in an app that handles a method and route shape. */
export function handlerFor(app: FunctionApp, method: HttpMethod, route: string): HttpFunction | undefined {
  return app.functions.find((fn) => fn.methods.includes(method) && routeShape(fn.route) === routeShape(route));
}

/** The JavaScript (Node.js v4 programming model) the template generates. */
export function functionCode(fn: HttpFunction): string {
  const methods = fn.methods.map((method) => `'${method}'`).join(", ");
  const param = routeParam(fn.route) ?? "id";
  const kinds = new Set(fn.methods.map((method) => crudKind(method, fn.route)));
  const lines = [
    "const { app } = require('@azure/functions');",
    "const { CosmosClient } = require('@azure/cosmos');",
    "const { DefaultAzureCredential } = require('@azure/identity');",
    "",
    "// Signs in with the function app's managed identity: no keys in code or settings.",
    "const client = new CosmosClient({",
    `  endpoint: process.env.${ENDPOINT_SETTING},`,
    "  aadCredentials: new DefaultAzureCredential(),",
    "});",
    `const container = client.database('${LAB_DATABASE}').container('${LAB_CONTAINER}');`,
    "",
    `app.http('${fn.name}', {`,
    `  methods: [${methods}],`,
    `  authLevel: '${fn.authLevel}',`,
    `  route: '${fn.route}',`,
    "  handler: async (request, context) => {",
  ];
  const id = `request.params.${param}`;
  const find = [
    `    const { resources } = await container.items`,
    `      .query({ query: 'SELECT * FROM c WHERE c.id = @id', parameters: [{ name: '@id', value: ${id} }] })`,
    "      .fetchAll();",
    "    const existing = resources[0];",
    "    if (!existing) return { status: 404, jsonBody: { error: 'NotFound' } };",
  ];
  if (kinds.has("create")) {
    lines.push(
      ...(fn.methods.length > 1 ? ["    if (request.method === 'POST') {"] : []),
      "    const product = await request.json();",
      "    const { resource } = await container.items.create(product);",
      "    return { status: 201, jsonBody: resource };",
      ...(fn.methods.length > 1 ? ["    }"] : []),
    );
  }
  if (kinds.has("list")) {
    lines.push("    const { resources } = await container.items.readAll().fetchAll();", "    return { status: 200, jsonBody: resources };");
  }
  if (kinds.has("read") || kinds.has("update") || kinds.has("delete")) {
    lines.push(...find);
    if (kinds.has("read")) {
      lines.push(...(fn.methods.length > 1 ? ["    if (request.method === 'GET')"] : []), "    return { status: 200, jsonBody: existing };");
    }
    if (kinds.has("update")) {
      lines.push(
        ...(fn.methods.length > 1 ? ["    if (request.method === 'PUT') {"] : []),
        "    const changes = await request.json();",
        `    const { resource } = await container.item(existing.id, existing.category).replace({ ...changes, id: existing.id });`,
        "    return { status: 200, jsonBody: resource };",
        ...(fn.methods.length > 1 ? ["    }"] : []),
      );
    }
    if (kinds.has("delete")) {
      lines.push("    await container.item(existing.id, existing.category).delete();", "    return { status: 204 };");
    }
  }
  if (kinds.size === 1 && kinds.has(null)) {
    lines.push("    context.log(`Http function processed request for url \"${request.url}\"`);", "    return { body: 'Hello, world!' };");
  }
  lines.push("  },", "});");
  return lines.join("\n");
}

/* ---------------------------------------------------------------------- */
/* API Management                                                         */
/* ---------------------------------------------------------------------- */

export const APIM_NAME_RULE =
  "The service name must start with a letter, can contain only letters, numbers and hyphens, can't end with a hyphen, and must be 1 to 50 characters long.";
export const TAKEN_APIM_NAMES = ["apim", "apim-products", "products", "api", "contoso"];

export interface CreateApimInput {
  resourceGroup: string;
  region: Region;
  name: string;
  organization: string;
  adminEmail: string;
  tier: ApimTier;
}

export function defaultCreateApimInput(): CreateApimInput {
  return { resourceGroup: "", region: "eastus", name: "", organization: "", adminEmail: "", tier: "Developer" };
}

export function validateCreateApim(state: ServerlessState, input: CreateApimInput) {
  const name = input.name.trim();
  let nameError: string | null = null;
  if (!name) {
    nameError = "The value must not be empty.";
  } else if (name.length > 50 || !/^[A-Za-z][A-Za-z0-9-]*$/.test(name) || name.endsWith("-")) {
    nameError = APIM_NAME_RULE;
  } else if (TAKEN_APIM_NAMES.includes(name.toLowerCase()) || state.apimServices.some((item) => item.name.toLowerCase() === name.toLowerCase())) {
    nameError = `The service name '${name}' is already in use. It becomes ${name.toLowerCase()}.azure-api.net, so it must be globally unique. Add something of your own, like apim-products-yourname.`;
  }
  const email = input.adminEmail.trim();
  return {
    resourceGroup: input.resourceGroup === RESOURCE_GROUP ? null : "Select a resource group.",
    name: nameError,
    organization: input.organization.trim() ? null : "The value must not be empty.",
    adminEmail: !email ? "The value must not be empty." : /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? null : "Enter a valid email address.",
  };
}

export function createApimService(state: ServerlessState, input: CreateApimInput, now: string): SimResult {
  const errors = validateCreateApim(state, input);
  const first = errors.resourceGroup ?? errors.name ?? errors.organization ?? errors.adminEmail;
  if (first) {
    return fail(first);
  }
  const name = input.name.trim();
  const service: ApimService = {
    name,
    resourceGroup: input.resourceGroup,
    region: input.region,
    tier: input.tier,
    organization: input.organization.trim(),
    adminEmail: input.adminEmail.trim(),
    gatewayUrl: gatewayUrl(name.toLowerCase()),
    subscriptionKey: hexFrom(`${name}/all-access`, 32),
    apis: [],
    createdAt: now,
  };
  return ok({ ...state, apimServices: [...state.apimServices, service], activity: log(state, "Create or Update API Management Service", name, now) });
}

export function deleteApimService(state: ServerlessState, name: string, now: string): SimResult {
  if (!findApim(state, name)) {
    return fail(`The API Management service '${name}' wasn't found.`);
  }
  return ok({
    ...state,
    apimServices: state.apimServices.filter((item) => item.name !== name),
    testRuns: state.testRuns.filter((run) => run.service !== name),
    activity: log(state, "Delete API Management Service", name, now),
  });
}

export const apiNameFrom = (displayName: string) =>
  displayName
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

/** One operation per function and HTTP method, like the portal's Function App import. */
export function operationsFor(app: FunctionApp, functionNames: string[]): ApimOperation[] {
  return app.functions
    .filter((fn) => functionNames.includes(fn.name))
    .flatMap((fn) =>
      fn.methods.map((method) => ({
        id: fn.methods.length > 1 ? `${method.toLowerCase()}-${fn.name.toLowerCase()}` : fn.name.toLowerCase(),
        displayName: fn.methods.length > 1 ? `${fn.name} (${method})` : fn.name,
        method,
        urlTemplate: `/${fn.route}`,
        functionName: fn.name,
      })),
    );
}

export interface ImportApiInput {
  functionApp: string;
  functions: string[];
  displayName: string;
  name: string;
  suffix: string;
  products: ApimProduct[];
}

export function validateImportApi(state: ServerlessState, service: ApimService, input: ImportApiInput) {
  const name = input.name.trim();
  const suffix = input.suffix.trim().replace(/^\/+|\/+$/g, "");
  const app = findFunctionApp(state, input.functionApp);
  let functionApp: string | null = null;
  if (!app) {
    functionApp = "Select a function app.";
  } else if (app.functions.length === 0) {
    functionApp = `${app.name} has no functions yet. Create the HTTP-triggered functions in the function app first.`;
  } else if (input.functions.length === 0) {
    functionApp = "Select at least one function to import.";
  }
  let nameError: string | null = null;
  if (!input.displayName.trim()) {
    nameError = "Display name is required.";
  } else if (!name || !/^[a-z0-9][a-z0-9-]*$/i.test(name)) {
    nameError = "Name can contain only letters, numbers and hyphens.";
  } else if (findApi(service, name)) {
    nameError = `An API named '${name}' already exists in ${service.name}. Select it and choose Import to add functions to it.`;
  }
  let suffixError: string | null = null;
  if (!suffix) {
    suffixError = "API URL suffix is required. It separates this API's URLs from other APIs on the same gateway.";
  } else if (!/^[A-Za-z0-9\-_./]+$/.test(suffix)) {
    suffixError = "The API URL suffix can contain only letters, numbers, '-', '_', '.' and '/'.";
  } else if (service.apis.some((api) => api.suffix.toLowerCase() === suffix.toLowerCase())) {
    suffixError = `Another API already uses the URL suffix '${suffix}'.`;
  }
  return { functionApp, name: nameError, suffix: suffixError };
}

export function importFunctionAppApi(state: ServerlessState, serviceName: string, input: ImportApiInput, now: string): SimResult {
  const service = findApim(state, serviceName);
  if (!service) {
    return fail(`The API Management service '${serviceName}' wasn't found.`);
  }
  const errors = validateImportApi(state, service, input);
  const first = errors.functionApp ?? errors.name ?? errors.suffix;
  if (first) {
    return fail(first);
  }
  const app = findFunctionApp(state, input.functionApp)!;
  const api: ApimApi = {
    name: input.name.trim(),
    displayName: input.displayName.trim(),
    suffix: input.suffix.trim().replace(/^\/+|\/+$/g, ""),
    functionApp: app.name,
    products: APIM_PRODUCTS.filter((product) => input.products.includes(product)),
    operations: operationsFor(app, input.functions),
    createdAt: now,
  };
  return ok({
    ...state,
    apimServices: state.apimServices.map((item) => (item.name === serviceName ? { ...item, apis: [...item.apis, api] } : item)),
    activity: log(state, "Create or Update API", `${serviceName}/${api.name}`, now),
  });
}

/** Import > Function App on an existing API: adds operations it doesn't have yet. */
export function appendFunctions(state: ServerlessState, serviceName: string, apiName: string, functionApp: string, functions: string[], now: string): SimResult {
  const service = findApim(state, serviceName);
  const api = service && findApi(service, apiName);
  if (!service || !api) {
    return fail(`The API '${apiName}' wasn't found.`);
  }
  const app = findFunctionApp(state, functionApp);
  if (!app) {
    return fail("Select a function app.");
  }
  if (functions.length === 0) {
    return fail("Select at least one function to import.");
  }
  const added = operationsFor(app, functions).filter(
    (op) => !api.operations.some((existing) => existing.method === op.method && routeShape(existing.urlTemplate) === routeShape(op.urlTemplate)),
  );
  if (added.length === 0) {
    return fail(`${api.displayName} already has an operation for every selected function.`);
  }
  const operations = [...api.operations.filter((existing) => !added.some((op) => op.id === existing.id)), ...added];
  return ok({
    ...state,
    apimServices: state.apimServices.map((item) =>
      item.name === serviceName
        ? { ...item, apis: item.apis.map((entry) => (entry.name === apiName ? { ...entry, functionApp: app.name, operations } : entry)) }
        : item,
    ),
    activity: log(state, "Create or Update API", `${serviceName}/${apiName}`, now),
  });
}

export function deleteApi(state: ServerlessState, serviceName: string, apiName: string, now: string): SimResult {
  const service = findApim(state, serviceName);
  if (!service || !findApi(service, apiName)) {
    return fail(`The API '${apiName}' wasn't found.`);
  }
  return ok({
    ...state,
    apimServices: state.apimServices.map((item) => (item.name === serviceName ? { ...item, apis: item.apis.filter((api) => api.name !== apiName) } : item)),
    testRuns: state.testRuns.filter((run) => !(run.service === serviceName && run.api === apiName)),
    activity: log(state, "Delete API", `${serviceName}/${apiName}`, now),
  });
}

/** The required CRUD operations an API doesn't have, or has pointing at a function that's gone. */
export function missingOperations(state: ServerlessState, api: ApimApi) {
  const app = findFunctionApp(state, api.functionApp);
  return REQUIRED_CRUD.filter(
    (need) =>
      !api.operations.some((op) => {
        if (op.method !== need.method || routeShape(op.urlTemplate) !== routeShape(need.route)) {
          return false;
        }
        const fn = app && findFunction(app, op.functionName);
        return Boolean(fn && fn.methods.includes(op.method) && routeShape(fn.route) === routeShape(need.route));
      }),
  );
}

/* ---------------------------------------------------------------------- */
/* The Test console                                                       */
/* ---------------------------------------------------------------------- */

export interface TestRequest {
  operationId: string;
  /** Template parameter values, like { id: "p-1001" }. */
  params: Record<string, string>;
  subscriptionKey: string;
  body: string;
}

export interface TestResponse {
  status: number;
  statusText: string;
  requestUrl: string;
  headers: Array<[string, string]>;
  body: string;
  trace: Array<{ source: string; message: string }>;
}

export const STATUS_TEXT: Record<number, string> = {
  200: "OK",
  201: "Created",
  204: "No Content",
  400: "Bad Request",
  401: "Unauthorized",
  404: "Not Found",
  409: "Conflict",
  500: "Internal Server Error",
  502: "Bad Gateway",
};

export const SAMPLE_PRODUCT = { id: "p-1001", name: "Trail mug", category: "kitchen", price: 14 };
export const sampleBody = (method: HttpMethod) =>
  method === "POST" ? JSON.stringify(SAMPLE_PRODUCT, null, 2) : method === "PUT" ? JSON.stringify({ ...SAMPLE_PRODUCT, price: 12 }, null, 2) : "";

/** Template parameters in an operation's URL, like ["id"] for /products/{id}. */
export const templateParams = (urlTemplate: string) => [...urlTemplate.matchAll(/\{([^}]+)\}/g)].map((match) => match[1]);

const fillTemplate = (template: string, params: Record<string, string>) =>
  template.replace(/\{([^}]+)\}/g, (_, key: string) => encodeURIComponent(params[key] ?? ""));

const RU_CHARGE: Record<CrudKind, string> = { create: "6.29", read: "2.83", list: "2.90", update: "10.67", delete: "6.29" };
const RBAC_ACTION: Record<CrudKind, string> = { create: "create", read: "executeQuery", list: "readFeed", update: "replace", delete: "delete" };

/**
 * Sends a request from the APIM Test tab through the simulated gateway, the
 * function and Cosmos DB, and records the result. Data changes stick.
 */
export function sendTestRequest(
  state: ServerlessState,
  serviceName: string,
  apiName: string,
  request: TestRequest,
): { state: ServerlessState; response: TestResponse } {
  const service = findApim(state, serviceName);
  const api = service && findApi(service, apiName);
  const operation = api?.operations.find((op) => op.id === request.operationId);
  if (!service || !api || !operation) {
    return {
      state,
      response: { status: 404, statusText: "Not Found", requestUrl: "", headers: [], body: '{ "statusCode": 404, "message": "Resource not found" }', trace: [] },
    };
  }
  const path = fillTemplate(operation.urlTemplate, request.params);
  const requestUrl = `${apiUrl(service, api)}${path}`;
  const trace: TestResponse["trace"] = [
    { source: "api-inspector", message: `Request is being forwarded to API '${api.displayName}', operation '${operation.displayName}'.` },
  ];
  let nextState = state;
  const finish = (status: number, body: unknown, options: { kind?: CrudKind | null; rbac?: boolean; json?: boolean } = {}) => {
    const text = body === null ? "" : typeof body === "string" ? body : JSON.stringify(body, null, 2);
    const headers: Array<[string, string]> = [
      ["content-length", String(text.length)],
      ...(text ? ([["content-type", options.json === false ? "text/plain; charset=utf-8" : "application/json; charset=utf-8"]] as Array<[string, string]>) : []),
      ["date", "Mon, 06 Oct 2025 15:04:05 GMT"],
      ["request-context", `appId=cid-v1:${guidFrom(`${api.functionApp}/ai`)}`],
      ["vary", "Origin"],
    ];
    const run: TestRun = {
      service: serviceName,
      api: apiName,
      operation: operation.id,
      method: operation.method,
      kind: options.kind ?? null,
      status,
      blockedByRbac: Boolean(options.rbac),
    };
    return {
      state: { ...nextState, testRuns: [...nextState.testRuns, run] },
      response: { status, statusText: STATUS_TEXT[status] ?? "", requestUrl, headers, body: text, trace },
    };
  };

  // 1. Gateway: the subscription key.
  const key = request.subscriptionKey.trim();
  if (!key) {
    trace.push({ source: "authentication", message: "Subscription key was not found in the request." });
    return finish(401, {
      statusCode: 401,
      message: "Access denied due to missing subscription key. Make sure to include subscription key when making requests to an API.",
    });
  }
  if (key !== service.subscriptionKey) {
    trace.push({ source: "authentication", message: "Subscription key is not valid." });
    return finish(401, {
      statusCode: 401,
      message: "Access denied due to invalid subscription key. Make sure to provide a valid key for an active subscription.",
    });
  }
  trace.push({ source: "authentication", message: "Subscription key accepted: Built-in all-access subscription." });

  // 2. Gateway: forward to the function app with its host key.
  const app = findFunctionApp(state, api.functionApp);
  const backendUrl = `https://${app?.hostname ?? functionHostname(api.functionApp.toLowerCase())}/api${path}`;
  trace.push({ source: "set-backend-service", message: `Backend service URL was changed to '${backendUrl}' (x-functions-key: apim-${service.name}).` });
  if (!app) {
    trace.push({ source: "forward-request", message: `Error occured while calling backend service: the host name ${functionHostname(api.functionApp.toLowerCase())} could not be resolved.` });
    return finish(500, { statusCode: 500, message: "Internal server error" });
  }
  const fn = findFunction(app, operation.functionName);
  if (!fn || !fn.methods.includes(operation.method) || routeShape(fn.route) !== routeShape(operation.urlTemplate)) {
    trace.push({ source: "forward-request", message: `Backend returned 404: no function in ${app.name} handles ${operation.method} /api${operation.urlTemplate}.` });
    return finish(404, null);
  }
  trace.push({ source: "forward-request", message: `Request sent to function '${fn.name}' (${fn.methods.join(", ")} /api/${fn.route}).` });

  const kind = crudKind(operation.method, fn.route);
  if (!kind) {
    trace.push({ source: "function", message: `${fn.name} has no products handler for ${operation.method} ${fn.route}.` });
    return finish(200, "Hello, world!", { json: false });
  }

  // 3. Function: request body.
  let payload: Record<string, unknown> | null = null;
  if (kind === "create" || kind === "update") {
    try {
      const parsed: unknown = JSON.parse(request.body);
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        throw new Error("not an object");
      }
      payload = parsed as Record<string, unknown>;
    } catch {
      trace.push({ source: "function", message: `${fn.name}: request.json() failed.` });
      return finish(400, { error: "BadRequest", message: "The request body must be a JSON object, like { \"id\": \"p-1001\", \"category\": \"kitchen\" }." }, { kind });
    }
  }

  // 4. Function: Cosmos DB client settings and sign-in.
  const endpoint = appSetting(app, ENDPOINT_SETTING);
  if (endpoint === undefined || !endpoint.trim()) {
    trace.push({ source: "function", message: `${fn.name}: process.env.${ENDPOINT_SETTING} is undefined.` });
    return finish(500, { error: "InternalServerError", message: `The app setting ${ENDPOINT_SETTING} is not set, so the function doesn't know which Cosmos DB account to call.` }, { kind });
  }
  const account = endpointAccount(state, app);
  if (!account) {
    trace.push({ source: "function", message: `${fn.name}: getaddrinfo ENOTFOUND for ${endpoint.trim()}.` });
    return finish(500, { error: "InternalServerError", message: `getaddrinfo ENOTFOUND: ${endpoint.trim()} isn't a Cosmos DB account endpoint. Copy the URI from the account's Overview.` }, { kind });
  }
  if (!app.identity.enabled || !app.identity.principalId) {
    trace.push({ source: "function", message: `${fn.name}: DefaultAzureCredential failed to retrieve a token.` });
    return finish(500, {
      error: "CredentialUnavailableError",
      message: "ManagedIdentityCredential: No managed identity endpoint found. The function app has no system-assigned identity, so it can't sign in to Cosmos DB.",
    }, { kind });
  }
  trace.push({ source: "function", message: `${fn.name}: signed in to ${account.name} as the managed identity ${app.identity.principalId}.` });
  const roles = rolesFor(account, app);
  const writes = kind === "create" || kind === "update" || kind === "delete";
  const allowed = roles.includes("Cosmos DB Built-in Data Contributor") || (!writes && roles.includes("Cosmos DB Built-in Data Reader"));
  if (!allowed) {
    const message = `Request blocked by Auth ${account.name} : Request is blocked because principal [${app.identity.principalId}] does not have required RBAC permissions to perform action [Microsoft.DocumentDB/databaseAccounts/sqlDatabases/containers/items/${RBAC_ACTION[kind]}] on resource [dbs/${LAB_DATABASE}/colls/${LAB_CONTAINER}]. Learn more: https://aka.ms/cosmos-native-rbac.`;
    trace.push({ source: "cosmos-db", message: `403 Forbidden (substatus 5301): ${message}` });
    return finish(500, { error: "Forbidden", message }, { kind, rbac: true });
  }

  // 5. Cosmos DB: the container.
  const container = findContainer(account, LAB_DATABASE, LAB_CONTAINER);
  if (!container) {
    trace.push({ source: "cosmos-db", message: `404 Not Found: dbs/${LAB_DATABASE}/colls/${LAB_CONTAINER}.` });
    return finish(500, {
      error: "NotFound",
      message: `Resource Not Found. The container ${LAB_CONTAINER} in database ${LAB_DATABASE} doesn't exist in ${account.name}. Learn more: https://aka.ms/cosmosdb-tsg-not-found`,
    }, { kind });
  }
  const pkProperty = container.partitionKey.replace(/^\//, "").split("/")[0];
  const id = request.params[templateParams(operation.urlTemplate)[0] ?? "id"] ?? "";
  const setItems = (items: ProductItem[]) => {
    nextState = {
      ...nextState,
      accounts: nextState.accounts.map((acc) =>
        acc.name === account.name
          ? {
              ...acc,
              databases: acc.databases.map((db) =>
                db.id === LAB_DATABASE ? { ...db, containers: db.containers.map((c) => (c.id === LAB_CONTAINER ? { ...c, items } : c)) } : db,
              ),
            }
          : acc,
      ),
    };
  };
  const charge = (status: number) =>
    trace.push({ source: "cosmos-db", message: `${status} from ${LAB_DATABASE}/${LAB_CONTAINER}, request charge ${RU_CHARGE[kind]} RUs.` });
  const existing = container.items.find((item) => item.id === id);

  switch (kind) {
    case "create": {
      const product = payload!;
      if (typeof product.id !== "string" || !product.id.trim()) {
        trace.push({ source: "cosmos-db", message: "400 Bad Request: the item has no id." });
        return finish(400, { error: "BadRequest", message: "The product needs a string id, like \"p-1001\"." }, { kind });
      }
      if (product[pkProperty] === undefined || product[pkProperty] === null || product[pkProperty] === "") {
        trace.push({ source: "cosmos-db", message: `400 Bad Request: the item has no value for the partition key ${container.partitionKey}.` });
        return finish(400, { error: "BadRequest", message: `The product needs a ${pkProperty}. It's the container's partition key (${container.partitionKey}).` }, { kind });
      }
      if (container.items.some((item) => item.id === product.id && item[pkProperty] === product[pkProperty])) {
        charge(409);
        return finish(409, { error: "Conflict", message: "Entity with the specified id already exists in the system." }, { kind });
      }
      const item = { ...product, id: product.id } as ProductItem;
      setItems([...container.items, item]);
      charge(201);
      return finish(201, item, { kind });
    }
    case "list":
      charge(200);
      return finish(200, container.items, { kind });
    case "read":
      charge(existing ? 200 : 404);
      return existing ? finish(200, existing, { kind }) : finish(404, { error: "NotFound" }, { kind });
    case "update": {
      if (!existing) {
        charge(404);
        return finish(404, { error: "NotFound" }, { kind });
      }
      const changes = payload!;
      if (changes[pkProperty] !== undefined && changes[pkProperty] !== existing[pkProperty]) {
        trace.push({ source: "cosmos-db", message: "400 Bad Request: PartitionKey extracted from document doesn't match the one specified in the header." });
        return finish(400, {
          error: "BadRequest",
          message: `${pkProperty} can't change: it's the partition key. Delete the product and create it again in the new ${pkProperty}.`,
        }, { kind });
      }
      const item = { ...changes, [pkProperty]: existing[pkProperty], id: existing.id } as ProductItem;
      setItems(container.items.map((entry) => (entry.id === existing.id ? item : entry)));
      charge(200);
      return finish(200, item, { kind });
    }
    case "delete":
      if (!existing) {
        charge(404);
        return finish(404, { error: "NotFound" }, { kind });
      }
      setItems(container.items.filter((entry) => entry.id !== existing.id));
      charge(204);
      return finish(204, null, { kind });
  }
}

/* ---------------------------------------------------------------------- */
/* Tasks and project                                                      */
/* ---------------------------------------------------------------------- */

const goodContainer = (account: CosmosAccount) => findContainer(account, LAB_DATABASE, LAB_CONTAINER)?.partitionKey === LAB_PARTITION_KEY;
const goodAccount = (account: CosmosAccount) => account.capacityMode === "serverless" && goodContainer(account);

function goodAppAccess(state: ServerlessState, app: FunctionApp): boolean {
  const account = endpointAccount(state, app);
  return Boolean(
    isPayPerUse(app.plan) && app.identity.enabled && account && rolesFor(account, app).includes("Cosmos DB Built-in Data Contributor"),
  );
}

const hasCrud = (app: FunctionApp) =>
  REQUIRED_CRUD.every((need) => {
    const fn = handlerFor(app, need.method, need.route);
    return fn?.authLevel === "function";
  });

const goodApi = (state: ServerlessState, service: ApimService, api: ApimApi) =>
  service.tier === "Consumption" && missingOperations(state, api).length === 0;

/** The account the lab is about: the one that's done, else the newest. */
export function labAccount(state: ServerlessState): CosmosAccount | undefined {
  return state.accounts.find(goodAccount) ?? state.accounts[state.accounts.length - 1];
}

export function labFunctionApp(state: ServerlessState): FunctionApp | undefined {
  return (
    state.functionApps.find((app) => goodAppAccess(state, app) && hasCrud(app)) ??
    state.functionApps.find((app) => goodAppAccess(state, app)) ??
    state.functionApps[state.functionApps.length - 1]
  );
}

export function labApim(state: ServerlessState): { service: ApimService; api?: ApimApi } | undefined {
  for (const service of state.apimServices) {
    const api = service.apis.find((item) => goodApi(state, service, item));
    if (api) {
      return { service, api };
    }
  }
  const service = state.apimServices.find((item) => item.apis.length > 0) ?? state.apimServices[state.apimServices.length - 1];
  return service ? { service, api: service.apis[service.apis.length - 1] } : undefined;
}

const succeeded = (state: ServerlessState, kind: CrudKind) =>
  state.testRuns.some((run) => run.kind === kind && run.status === CRUD.find((item) => item.kind === kind)!.status);

export function serverlessApiAzureTasks(state: ServerlessState): LabTask[] {
  // 1. Cosmos DB
  const account = labAccount(state);
  const cosmosDone = state.accounts.some(goodAccount);
  let cosmosHint: string | null = null;
  if (account && !cosmosDone) {
    const container = findContainer(account, LAB_DATABASE, LAB_CONTAINER);
    const elsewhere = account.databases.find((db) => db.id !== LAB_DATABASE && db.containers.some((c) => c.id === LAB_CONTAINER));
    if (account.capacityMode === "provisioned") {
      cosmosHint = `${dyn(account.name)} uses provisioned throughput, which bills for reserved RU/s every hour even when nobody calls the API. A small shop's API has spiky, low traffic, so serverless (pay per request) fits better. The capacity mode can't be changed in this lab: delete the account and create a serverless one.`;
    } else if (container && container.partitionKey !== LAB_PARTITION_KEY) {
      cosmosHint = `${dyn(LAB_CONTAINER)} is partitioned by ${dyn(container.partitionKey)}. The API reads and lists products by category, so use ${dyn(LAB_PARTITION_KEY)}. A partition key can't be changed: delete the container and create it again.`;
    } else if (elsewhere) {
      cosmosHint = `${dyn(LAB_CONTAINER)} is in database ${dyn(elsewhere.id)}. The functions look for it in ${dyn(LAB_DATABASE)}.`;
    } else {
      cosmosHint = `Open Data Explorer on ${dyn(account.name)} and choose New Container: database id ${dyn(LAB_DATABASE)} (create new), container id ${dyn(LAB_CONTAINER)}, partition key ${dyn(LAB_PARTITION_KEY)}.`;
    }
  }

  // 2. Function app, identity, role and setting
  const app = labFunctionApp(state);
  const appDone = state.functionApps.some((item) => goodAppAccess(state, item));
  let appHint: string | null = null;
  if (app && !appDone) {
    const target = endpointAccount(state, app) ?? labAccount(state);
    const setting = appSetting(app, ENDPOINT_SETTING);
    const roles = target ? rolesFor(target, app) : [];
    if (!isPayPerUse(app.plan)) {
      appHint = `${dyn(app.name)} uses the ${dyn(planLabel(app.plan))} plan, which keeps instances running and billing all day. Choose Flex Consumption (or Consumption) so the shop pays only when the API is called. The plan can't be changed: delete the app and create it again.`;
    } else if (!app.identity.enabled) {
      appHint = `Turn on the system-assigned managed identity in ${dyn(app.name)}'s Settings > Identity, so the functions can sign in to Cosmos DB without a key.`;
    } else if (!target) {
      appHint = "Create the Cosmos DB account first (task 1), then give the function app access to it.";
    } else if (!roles.includes("Cosmos DB Built-in Data Contributor")) {
      appHint = roles.includes("Cosmos DB Built-in Data Reader")
        ? `Cosmos DB Built-in Data Reader can only read. The API also creates, updates and deletes products, so assign Cosmos DB Built-in Data Contributor to ${dyn(app.name)} on ${dyn(target.name)}.`
        : `${dyn(app.name)}'s identity has no data role on ${dyn(target.name)}. On the Cosmos DB account, open Data plane role assignments (simulated) and assign Cosmos DB Built-in Data Contributor to ${dyn(app.name)}.`;
    } else if (setting === undefined) {
      appHint = `Add the app setting ${dyn(ENDPOINT_SETTING)} with the account URI ${dyn(target.endpoint)} in ${dyn(app.name)}'s Settings > Environment variables, so the code knows which account to call.`;
    } else {
      appHint = `${dyn(ENDPOINT_SETTING)} is '${dyn(setting)}'. Set it to ${dyn(target.endpoint)}, the URI on the Cosmos DB account's Overview.`;
    }
  }

  // 3. Functions
  const fnApp = state.functionApps.find(hasCrud) ?? app;
  const fnDone = state.functionApps.some(hasCrud);
  let fnHint: string | null = null;
  if (fnApp && !fnDone && fnApp.functions.length > 0) {
    const fn = REQUIRED_CRUD.map((need) => handlerFor(fnApp, need.method, need.route)).find((item) => item && item.authLevel !== "function");
    const missing = REQUIRED_CRUD.filter((need) => !handlerFor(fnApp, need.method, need.route));
    if (fn) {
      fnHint = `${dyn(fn.name)} uses the ${dyn(authLabel(fn.authLevel))} authorization level. ${
        fn.authLevel === "anonymous" ? "Anyone could call it directly and skip API Management." : "Admin needs the master key, which is too powerful to give to the gateway."
      } Delete it and create it again with Function.`;
    } else if (missing.length > 0) {
      fnHint = `Still missing: ${dyn(missing.map(crudLabel).join(", "))}.`;
    }
  }

  // 4. API Management
  const apim = labApim(state);
  const apiDone = state.apimServices.some((service) => service.apis.some((api) => goodApi(state, service, api)));
  let apiHint: string | null = null;
  if (apim && !apiDone) {
    if (apim.service.tier !== "Consumption") {
      apiHint = `${dyn(apim.service.name)} uses the ${dyn(apim.service.tier)} tier, which bills every hour whether or not anyone calls the API. Consumption bills per call and fits a small serverless API. The tier can't be changed in this lab: delete the instance and create a Consumption one.`;
    } else if (apim.api) {
      const missing = missingOperations(state, apim.api);
      apiHint = `${dyn(apim.api.displayName)} has no working operation for ${dyn(missing.map(crudLabel).join(", "))}. Create the missing functions in the function app, then select the API, choose Import and pick Function App again to add them.`;
    }
  }

  // 5. Tests
  const kinds: CrudKind[] = ["create", "read", "update", "delete"];
  const testDone = kinds.every((kind) => succeeded(state, kind));
  let testHint: string | null = null;
  const last = state.testRuns[state.testRuns.length - 1];
  if (!testDone && last) {
    const remaining = kinds.filter((kind) => !succeeded(state, kind)).map((kind) => CRUD.find((item) => item.kind === kind)!.method);
    if (last.blockedByRbac) {
      testHint =
        "Cosmos DB blocked the function: its managed identity doesn't have a data role that allows this action. Assign Cosmos DB Built-in Data Contributor to the function app on the Cosmos DB account, then send the request again.";
    } else if (last.status === 401) {
      testHint = "API Management rejected the call because the Ocp-Apim-Subscription-Key header is missing or wrong. Put the key back (it's prefilled on the Test tab).";
    } else if (last.status === 404 && last.kind && last.kind !== "create") {
      testHint = `No product has that id. Send POST first to create one, then use the same id. Still to test: ${dyn(remaining.join(", "))}.`;
    } else if (last.status >= 400) {
      testHint = `The last request returned ${dyn(last.status)} ${dyn(STATUS_TEXT[last.status] ?? "")}. Read the response body and the trace to see which step failed. Still to test: ${dyn(remaining.join(", "))}.`;
    } else {
      testHint = `Still to test: ${dyn(remaining.join(", "))}.`;
    }
  }

  return [
    {
      id: "create-cosmos",
      title: "Create the products container",
      detail: `Create an Azure Cosmos DB for NoSQL account in ${RESOURCE_GROUP} with the Serverless capacity mode. Then in Data Explorer create the container ${LAB_CONTAINER} in a new database ${LAB_DATABASE}, with partition key ${LAB_PARTITION_KEY}.`,
      done: cosmosDone,
      hint: cosmosHint,
    },
    {
      id: "create-function-app",
      title: "Create the function app",
      detail: `Create a Node.js 22 function app (for example func-products-api) on the Flex Consumption plan with a system-assigned managed identity. Assign it Cosmos DB Built-in Data Contributor on the account, and add the app setting ${ENDPOINT_SETTING} with the account URI.`,
      done: appDone,
      hint: appHint,
    },
    {
      id: "add-functions",
      title: "Add the CRUD functions",
      detail:
        "On the function app's Functions page, create HTTP trigger functions with the Function authorization level: createProduct (POST products), getProduct (GET products/{id}), updateProduct (PUT products/{id}) and deleteProduct (DELETE products/{id}).",
      done: fnDone,
      hint: fnHint,
    },
    {
      id: "import-api",
      title: "Publish the API in API Management",
      detail:
        "Create an API Management service (for example apim-products-yourname) on the Consumption tier. On its APIs page choose + Add API > Function App, pick your function app and all its functions, name it Products API with the URL suffix products-api.",
      done: apiDone,
      hint: apiHint,
    },
    {
      id: "test-crud",
      title: "Test every CRUD operation",
      detail:
        "Select the Products API and open the Test tab. Send createProduct (201), getProduct (200), updateProduct (200) and deleteProduct (204) with the same product id. Check the item in Data Explorer between calls.",
      done: testDone,
      hint: testHint,
    },
  ];
}

export function serverlessApiAzureProjectResources(state: ServerlessState): ProjectResource[] {
  const account = labAccount(state);
  const app = labFunctionApp(state);
  const apim = labApim(state);
  const container = account ? findContainer(account, LAB_DATABASE, LAB_CONTAINER) : undefined;
  const access = account && app ? rolesFor(account, app) : [];
  const crudFunctions = app ? CRUD.map((need) => handlerFor(app, need.method, need.route)).filter((fn): fn is HttpFunction => Boolean(fn)) : [];
  const tested = (["create", "read", "update", "delete"] as CrudKind[]).filter((kind) => succeeded(state, kind));
  return [
    {
      label: "Cosmos DB account",
      value: account ? `${account.name} (Azure Cosmos DB for NoSQL, ${account.capacityMode === "serverless" ? "Serverless" : "Provisioned throughput"}, ${regionLabel(account.location)})` : "Not created",
    },
    {
      label: "Container",
      value: container ? `${LAB_DATABASE}/${container.id}, partition key ${container.partitionKey}` : "Not created",
    },
    {
      label: "Function app",
      value: app
        ? `${app.name} (${planLabel(app.plan)}, Node.js ${app.version}): ${[...new Set(crudFunctions.map((fn) => fn.name))].join(", ") || "no functions"}`
        : "Not created",
    },
    {
      label: "Identity and access",
      value: app?.identity.enabled
        ? `System-assigned managed identity with ${access.length > 0 ? access.join(", ") : "no data role"}${account ? ` on ${account.name}` : ""}`
        : "No managed identity",
    },
    {
      label: "API Management",
      value: apim ? `${apim.service.name} (${apim.service.tier} tier)` : "Not created",
    },
    {
      label: "API URL",
      value: apim?.api ? `${apiUrl(apim.service, apim.api)} (${apim.api.displayName}, ${apim.api.operations.length} operations)` : "Not published",
    },
    {
      label: "Tests",
      value: tested.length > 0 ? `${tested.map((kind) => CRUD.find((item) => item.kind === kind)!.method).join(", ")} succeeded through API Management` : "Not tested",
    },
  ];
}
