import { dyn } from "../labs/guide-text";
/**
 * A pure, in-memory model of the parts of Azure Cosmos DB for NoSQL that Lab 4
 * uses: accounts (capacity mode and backup policy), databases, containers with
 * a partition key, JSON items with system properties, a small SQL query
 * engine with request charges, and the periodic-to-continuous backup
 * migration. Every action returns a new state or an error worded like the
 * portal's.
 */

import type { LabTask } from "@/lib/labs/project";
import type { ProjectResource } from "@/lib/labs/types";

export const SUBSCRIPTION = "Sandbox subscription";

export const LAB_DATABASE = "BakeryDB";
export const LAB_CONTAINER = "Orders";
export const LAB_PARTITION_KEY = "/customerId";

export const LOCATIONS = [
  { code: "eastus", name: "East US" },
  { code: "eastus2", name: "East US 2" },
  { code: "westus2", name: "West US 2" },
  { code: "westeurope", name: "West Europe" },
  { code: "southeastasia", name: "Southeast Asia" },
] as const;

export type Location = (typeof LOCATIONS)[number]["code"];

export const locationName = (code: string) => LOCATIONS.find((location) => location.code === code)?.name ?? code;

/** Names other Azure customers already use. Account names are global. */
export const TAKEN_ACCOUNT_NAMES = ["bakery", "orders", "cosmosdb", "test", "demo", "mycosmos"];

export type CapacityMode = "provisioned" | "serverless";
export type ContinuousTier = "Continuous7Days" | "Continuous30Days";
export type BackupChoice = "periodic" | ContinuousTier;

export type BackupPolicy =
  | { mode: "periodic"; intervalMinutes: number; retentionHours: number; redundancy: string }
  | { mode: "continuous"; tier: ContinuousTier; since: string };

export const PERIODIC_DEFAULT: BackupPolicy = {
  mode: "periodic",
  intervalMinutes: 240,
  retentionHours: 8,
  redundancy: "Geo-redundant backup storage",
};

export const TIER_LABELS: Record<ContinuousTier, string> = {
  Continuous7Days: "Continuous (7 days)",
  Continuous30Days: "Continuous (30 days)",
};

export const backupLabel = (policy: BackupPolicy) => (policy.mode === "periodic" ? "Periodic" : TIER_LABELS[policy.tier]);

export const SYSTEM_PROPERTIES = ["_rid", "_self", "_etag", "_attachments", "_ts"];

export type JsonObject = Record<string, unknown>;

export interface CosmosItem {
  body: JsonObject;
  rid: string;
  etag: string;
  ts: number;
}

export interface Container {
  uid: number;
  id: string;
  partitionKey: string;
  rid: string;
  items: CosmosItem[];
  createdAt: string;
}

export interface Database {
  id: string;
  rid: string;
  containers: Container[];
}

export interface ActivityEntry {
  operation: string;
  time: string;
}

export interface CosmosAccount {
  name: string;
  resourceGroup: string;
  location: Location;
  capacityMode: CapacityMode;
  freeTier: boolean;
  backup: BackupPolicy;
  createdAt: string;
  databases: Database[];
  activity: ActivityEntry[];
}

export interface QueryStats {
  requestCharge: number;
  retrievedCount: number;
  retrievedSize: number;
  outputCount: number;
  outputSize: number;
  indexHitCount: number;
  executionTimeMs: number;
  crossPartition: boolean;
}

export interface QueryRun {
  containerUid: number;
  query: string;
  /** The value of the partition key filter, when the query had one. */
  partitionValue: string | null;
  results: JsonObject[];
  stats: QueryStats;
  /** True once the learner opened the Query Stats tab for this run. */
  statsViewed: boolean;
}

export interface CosmosState {
  resourceGroups: string[];
  accounts: CosmosAccount[];
  queries: QueryRun[];
  counter: number;
}

export type CosmosResult = { ok: true; state: CosmosState } | { ok: false; error: string };

export function createInitialCosmosState(): CosmosState {
  return { resourceGroups: [], accounts: [], queries: [], counter: 1 };
}

const ok = (state: CosmosState): CosmosResult => ({ ok: true, state });
const fail = (error: string): CosmosResult => ({ ok: false, error });

export const findAccount = (state: CosmosState, name: string) => state.accounts.find((account) => account.name === name);
export const findDatabase = (account: CosmosAccount, id: string) => account.databases.find((database) => database.id === id);
export const findContainer = (account: CosmosAccount, databaseId: string, containerId: string) =>
  findDatabase(account, databaseId)?.containers.find((container) => container.id === containerId);

export const accountUri = (name: string) => `https://${name}.documents.azure.com:443/`;

/** Deterministic resource ids shaped like Cosmos DB's _rid values. */
function makeRid(counter: number, length: number): string {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
  let value = counter * 7919 + 104729;
  let rid = "";
  for (let index = 0; index < length; index += 1) {
    rid += alphabet[value % alphabet.length];
    value = Math.floor(value / alphabet.length) + (index + 1) * 31;
  }
  return rid;
}

function updateAccount(state: CosmosState, name: string, update: (account: CosmosAccount) => CosmosAccount): CosmosState {
  return { ...state, accounts: state.accounts.map((account) => (account.name === name ? update(account) : account)) };
}

function updateContainer(
  state: CosmosState,
  accountName: string,
  databaseId: string,
  containerId: string,
  update: (container: Container) => Container,
): CosmosState {
  return updateAccount(state, accountName, (account) => ({
    ...account,
    databases: account.databases.map((database) =>
      database.id === databaseId
        ? { ...database, containers: database.containers.map((container) => (container.id === containerId ? update(container) : container)) }
        : database,
    ),
  }));
}

const log = (account: CosmosAccount, operation: string, time: string): CosmosAccount => ({
  ...account,
  activity: [{ operation, time }, ...account.activity],
});

/* ---------------------------------------------------------------------- */
/* Accounts                                                               */
/* ---------------------------------------------------------------------- */

export interface CreateAccountInput {
  resourceGroup: string;
  newResourceGroup: boolean;
  name: string;
  location: Location;
  capacityMode: CapacityMode;
  freeTier: boolean;
  backup: BackupChoice;
}

export const ACCOUNT_NAME_RULE =
  "The name can contain only lowercase letters, numbers and the '-' character, must be between 3 and 44 characters long, and must be globally unique.";

export function validateAccountName(state: CosmosState, name: string): string | null {
  const value = name.trim();
  if (!value) {
    return "The value must not be empty.";
  }
  if (value.length < 3 || value.length > 44 || !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(value)) {
    return ACCOUNT_NAME_RULE;
  }
  if (TAKEN_ACCOUNT_NAMES.includes(value) || findAccount(state, value)) {
    return `The account name '${value}' is already in use.`;
  }
  return null;
}

export function validateResourceGroup(state: CosmosState, name: string, isNew: boolean): string | null {
  const value = name.trim();
  if (!value) {
    return isNew ? "The value must not be empty." : "Select a resource group.";
  }
  if (!isNew) {
    return state.resourceGroups.includes(value) ? null : "Select a resource group.";
  }
  if (value.length > 90 || !/^[\w.()-]+$/.test(value) || value.endsWith(".")) {
    return "Resource group names only allow alphanumeric characters, periods, underscores, hyphens and parenthesis and cannot end in a period.";
  }
  if (state.resourceGroups.some((group) => group.toLowerCase() === value.toLowerCase())) {
    return "A resource group with this name already exists in the selected subscription.";
  }
  return null;
}

export function validateCreateAccount(state: CosmosState, input: CreateAccountInput) {
  return {
    resourceGroup: validateResourceGroup(state, input.resourceGroup, input.newResourceGroup),
    name: validateAccountName(state, input.name),
  };
}

export function createAccount(state: CosmosState, input: CreateAccountInput, now: string): CosmosResult {
  const errors = validateCreateAccount(state, input);
  const first = errors.resourceGroup ?? errors.name;
  if (first) {
    return fail(first);
  }
  const resourceGroup = input.resourceGroup.trim();
  const account: CosmosAccount = {
    name: input.name.trim(),
    resourceGroup,
    location: input.location,
    capacityMode: input.capacityMode,
    freeTier: input.capacityMode === "provisioned" && input.freeTier,
    backup: input.backup === "periodic" ? { ...PERIODIC_DEFAULT } : { mode: "continuous", tier: input.backup, since: now },
    createdAt: now,
    databases: [],
    activity: [{ operation: "Create or Update Cosmos DB Account", time: now }],
  };
  return ok({
    ...state,
    resourceGroups: state.resourceGroups.includes(resourceGroup) ? state.resourceGroups : [...state.resourceGroups, resourceGroup],
    accounts: [...state.accounts, account],
  });
}

export function deleteAccount(state: CosmosState, name: string): CosmosResult {
  if (!findAccount(state, name)) {
    return fail(`The Resource 'Microsoft.DocumentDB/databaseAccounts/${name}' was not found.`);
  }
  return ok({ ...state, accounts: state.accounts.filter((account) => account.name !== name) });
}

/** Periodic to continuous is a one-way migration. */
export function migrateToContinuous(state: CosmosState, accountName: string, tier: ContinuousTier, now: string): CosmosResult {
  const account = findAccount(state, accountName);
  if (!account) {
    return fail(`The Resource 'Microsoft.DocumentDB/databaseAccounts/${accountName}' was not found.`);
  }
  if (account.backup.mode === "continuous") {
    return fail("This account already uses continuous backup. You can't go back to periodic backup.");
  }
  return ok(
    updateAccount(state, accountName, (current) =>
      log({ ...current, backup: { mode: "continuous", tier, since: now } }, "Migrate backup policy to continuous mode", now),
    ),
  );
}

/* ---------------------------------------------------------------------- */
/* Databases and containers                                               */
/* ---------------------------------------------------------------------- */

export interface NewContainerInput {
  databaseMode: "new" | "existing";
  databaseId: string;
  containerId: string;
  partitionKey: string;
}

function validateResourceId(value: string, label: string): string | null {
  if (!value.trim()) {
    return `${label} is required.`;
  }
  if (/[/\\#?]/.test(value) || value.endsWith(" ") || value.length > 255) {
    return `${label} can't contain the characters /, \\, # or ?, can't end with a space and can be up to 255 characters.`;
  }
  return null;
}

export function validatePartitionKey(path: string): string | null {
  const value = path.trim();
  if (!value) {
    return "Partition key is required.";
  }
  if (!value.startsWith("/")) {
    return "The partition key path must start with a forward slash (/), like /customerId.";
  }
  if (!/^(\/[^/\s]+)+$/.test(value)) {
    return `The partition key path '${value}' is invalid. Use a property path like /customerId.`;
  }
  return null;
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

export function createContainer(state: CosmosState, accountName: string, input: NewContainerInput, now: string): CosmosResult {
  const account = findAccount(state, accountName);
  if (!account) {
    return fail("The account was not found.");
  }
  const errors = validateNewContainer(account, input);
  const first = errors.database ?? errors.container ?? errors.partitionKey;
  if (first) {
    return fail(first);
  }
  const databaseId = input.databaseId.trim();
  const container: Container = {
    uid: state.counter,
    id: input.containerId.trim(),
    partitionKey: input.partitionKey.trim(),
    rid: makeRid(state.counter, 8),
    items: [],
    createdAt: now,
  };
  const databases = findDatabase(account, databaseId)
    ? account.databases.map((database) => (database.id === databaseId ? { ...database, containers: [...database.containers, container] } : database))
    : [...account.databases, { id: databaseId, rid: makeRid(state.counter + 500, 6), containers: [container] }];
  const next = updateAccount(state, accountName, (current) => log({ ...current, databases }, "Create SQL container", now));
  return ok({ ...next, counter: state.counter + 1 });
}

export function deleteContainer(state: CosmosState, accountName: string, databaseId: string, containerId: string, now: string): CosmosResult {
  const account = findAccount(state, accountName);
  if (!account || !findContainer(account, databaseId, containerId)) {
    return fail("Entity with the specified id does not exist in the system.");
  }
  return ok(
    updateAccount(state, accountName, (current) =>
      log(
        {
          ...current,
          databases: current.databases.map((database) =>
            database.id === databaseId ? { ...database, containers: database.containers.filter((container) => container.id !== containerId) } : database,
          ),
        },
        "Delete SQL container",
        now,
      ),
    ),
  );
}

/* ---------------------------------------------------------------------- */
/* Items                                                                  */
/* ---------------------------------------------------------------------- */

export const NEW_ITEM_TEMPLATE = '{\n    "id": "replace_with_new_document_id"\n}';

/** Reads a value by partition key path, like /customerId or /address/zip. */
export function valueAtPath(body: JsonObject, path: string): unknown {
  return path
    .split("/")
    .filter(Boolean)
    .reduce<unknown>((value, part) => (value && typeof value === "object" ? (value as JsonObject)[part] : undefined), body);
}

const partitionValueOf = (container: Container, body: JsonObject) => JSON.stringify(valueAtPath(body, container.partitionKey) ?? null);

/** The item as Data Explorer shows it, with system properties. */
export function withSystemProperties(container: Container, databaseRid: string, item: CosmosItem): JsonObject {
  return {
    ...item.body,
    _rid: item.rid,
    _self: `dbs/${databaseRid}==/colls/${container.rid}=/docs/${item.rid}==/`,
    _etag: item.etag,
    _attachments: "attachments/",
    _ts: item.ts,
  };
}

export function parseItem(text: string): { ok: true; body: JsonObject } | { ok: false; error: string } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch (error) {
    return { ok: false, error: `Invalid JSON: ${error instanceof Error ? error.message : "check the syntax"}` };
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return { ok: false, error: "Invalid JSON: an item must be a JSON object." };
  }
  const body = Object.fromEntries(Object.entries(parsed as JsonObject).filter(([key]) => !SYSTEM_PROPERTIES.includes(key)));
  return { ok: true, body };
}

export type SaveTarget = { kind: "new" } | { kind: "update"; id: string; partitionValue: string };

export function saveItem(
  state: CosmosState,
  accountName: string,
  databaseId: string,
  containerId: string,
  text: string,
  target: SaveTarget,
  now: string,
): CosmosResult {
  const account = findAccount(state, accountName);
  const container = account && findContainer(account, databaseId, containerId);
  if (!container) {
    return fail("Entity with the specified id does not exist in the system.");
  }
  const parsed = parseItem(text);
  if (!parsed.ok) {
    return fail(parsed.error);
  }
  const { body } = parsed;
  if (!("id" in body)) {
    return fail("The input content is invalid because the required properties - 'id; ' - are missing");
  }
  if (typeof body.id !== "string" || !body.id.trim()) {
    return fail("One of the specified inputs is invalid");
  }
  if (/[/\\#?]/.test(body.id)) {
    return fail("The id can't contain the characters /, \\, # or ?.");
  }
  const partition = partitionValueOf(container, body);
  const sameKey = (item: CosmosItem) => item.body.id === body.id && partitionValueOf(container, item.body) === partition;
  if (target.kind === "new" && container.items.some(sameKey)) {
    return fail("Entity with the specified id already exists in the system.");
  }
  if (target.kind === "update") {
    if (partition !== target.partitionValue) {
      return fail("PartitionKey extracted from document doesn't match the one specified in the header.");
    }
    if (!container.items.some(sameKey)) {
      return fail("Entity with the specified id does not exist in the system.");
    }
  }
  const ts = Math.floor(Date.parse(now) / 1000);
  const item: CosmosItem = {
    body,
    rid: makeRid(state.counter, 10),
    etag: `"${state.counter.toString(16).padStart(8, "0")}-0000-0100-0000-${ts.toString(16)}0000"`,
    ts,
  };
  const next = updateContainer(state, accountName, databaseId, containerId, (current) => ({
    ...current,
    items:
      target.kind === "new"
        ? [...current.items, item]
        : current.items.map((existing) => (sameKey(existing) ? { ...item, rid: existing.rid } : existing)),
  }));
  return ok({ ...next, counter: state.counter + 1 });
}

export function deleteItem(state: CosmosState, accountName: string, databaseId: string, containerId: string, id: string, partitionValue: string): CosmosResult {
  const account = findAccount(state, accountName);
  const container = account && findContainer(account, databaseId, containerId);
  if (!container) {
    return fail("Entity with the specified id does not exist in the system.");
  }
  return ok(
    updateContainer(state, accountName, databaseId, containerId, (current) => ({
      ...current,
      items: current.items.filter((item) => !(item.body.id === id && partitionValueOf(current, item.body) === partitionValue)),
    })),
  );
}

export const itemPartitionValue = (container: Container, item: CosmosItem) => partitionValueOf(container, item.body);

/* ---------------------------------------------------------------------- */
/* SQL queries                                                            */
/* ---------------------------------------------------------------------- */

export const DEFAULT_QUERY = "SELECT * FROM c";

interface ParsedQuery {
  alias: string;
  conditions: Array<{ field: string; value: string | number | boolean | null }>;
  orderBy: { field: string; descending: boolean } | null;
}

const TOKEN_PATTERN = /'(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*"|[A-Za-z_]\w*|\d+(?:\.\d+)?|\S/g;

export function parseQuery(text: string): { ok: true; query: ParsedQuery } | { ok: false; error: string } {
  const tokens = text.match(TOKEN_PATTERN) ?? [];
  let index = 0;
  const peek = () => tokens[index];
  const isWord = (word: string) => peek()?.toUpperCase() === word;
  const syntaxError = () =>
    ({ ok: false, error: peek() === undefined ? "Syntax error, unexpected end-of-file." : `Syntax error, incorrect syntax near '${peek()}'.` }) as const;
  const identifier = () => (peek() && /^[A-Za-z_]\w*$/.test(peek()) ? tokens[index++] : null);

  for (const word of ["SELECT", "*", "FROM"]) {
    if (!isWord(word)) return syntaxError();
    index += 1;
  }
  const alias = identifier();
  if (!alias || ["WHERE", "ORDER"].includes(alias.toUpperCase())) {
    index -= alias ? 1 : 0;
    return syntaxError();
  }

  const property = (): string | { error: string } | null => {
    const start = index;
    const name = identifier();
    if (!name) return null;
    if (peek() !== ".") {
      index = start;
      return null;
    }
    if (name !== alias) {
      return { error: `Identifier '${name}' could not be resolved.` };
    }
    index += 1;
    const field = identifier();
    if (!field) return null;
    return field;
  };

  const conditions: ParsedQuery["conditions"] = [];
  if (isWord("WHERE")) {
    index += 1;
    for (;;) {
      const field = property();
      if (field && typeof field === "object") return { ok: false, error: field.error };
      if (!field || peek() !== "=") return syntaxError();
      index += 1;
      let token = peek();
      let negative = false;
      if (token === "-") {
        negative = true;
        index += 1;
        token = peek();
      }
      let value: string | number | boolean | null;
      if (token === undefined) return syntaxError();
      if (/^['"]/.test(token)) {
        if (negative) return syntaxError();
        value = token.slice(1, -1).replace(/\\(.)/g, "$1");
      } else if (/^\d/.test(token)) {
        value = Number(token) * (negative ? -1 : 1);
      } else if (!negative && ["true", "false", "null"].includes(token)) {
        value = token === "null" ? null : token === "true";
      } else {
        return syntaxError();
      }
      index += 1;
      conditions.push({ field, value });
      if (isWord("AND")) {
        index += 1;
        continue;
      }
      break;
    }
  }

  let orderBy: ParsedQuery["orderBy"] = null;
  if (isWord("ORDER")) {
    index += 1;
    if (!isWord("BY")) return syntaxError();
    index += 1;
    const field = property();
    if (field && typeof field === "object") return { ok: false, error: field.error };
    if (!field) return syntaxError();
    let descending = false;
    if (isWord("ASC") || isWord("DESC")) {
      descending = isWord("DESC");
      index += 1;
    }
    orderBy = { field, descending };
  }
  if (peek() === ";") index += 1;
  if (index < tokens.length) return syntaxError();
  return { ok: true, query: { alias, conditions, orderBy } };
}

const round2 = (value: number) => Math.round(value * 100) / 100;
const jsonSize = (value: unknown) => new TextEncoder().encode(JSON.stringify(value)).length;

function compareJson(a: unknown, b: unknown): number {
  if (a === undefined && b === undefined) return 0;
  if (a === undefined) return -1;
  if (b === undefined) return 1;
  if (typeof a === "number" && typeof b === "number") return a - b;
  const left = String(a);
  const right = String(b);
  return left < right ? -1 : left > right ? 1 : 0;
}

/** Runs a query in Data Explorer and records its results and stats. */
export function runQuery(state: CosmosState, accountName: string, databaseId: string, containerId: string, text: string): CosmosResult {
  const account = findAccount(state, accountName);
  const database = account && findDatabase(account, databaseId);
  const container = account && findContainer(account, databaseId, containerId);
  if (!database || !container) {
    return fail("Entity with the specified id does not exist in the system.");
  }
  const parsed = parseQuery(text);
  if (!parsed.ok) {
    return fail(parsed.error);
  }
  const { conditions, orderBy } = parsed.query;
  const pkPath = container.partitionKey.split("/").filter(Boolean);
  const pkCondition = pkPath.length === 1 ? conditions.find((condition) => condition.field === pkPath[0]) : undefined;
  const scope = pkCondition
    ? container.items.filter((item) => valueAtPath(item.body, container.partitionKey) === pkCondition.value)
    : container.items;
  let results = scope.filter((item) => conditions.every((condition) => item.body[condition.field] === condition.value));
  if (orderBy) {
    results = [...results].sort((a, b) => compareJson(a.body[orderBy.field], b.body[orderBy.field]) * (orderBy.descending ? -1 : 1));
  }
  const output = results.map((item) => withSystemProperties(container, database.rid, item));
  const retrieved = scope.map((item) => withSystemProperties(container, database.rid, item));
  const partitions = new Set(container.items.map((item) => partitionValueOf(container, item.body))).size || 1;
  const crossPartition = !pkCondition;
  // Simulated request charge: a base cost, a cost per document read, and a
  // fan-out cost for every partition a cross-partition query has to visit.
  const requestCharge = round2(2.79 + 0.06 * retrieved.length + (crossPartition ? 0.4 * partitions : 0) + (orderBy ? 0.25 : 0));
  const run: QueryRun = {
    containerUid: container.uid,
    query: text.trim(),
    partitionValue: pkCondition ? String(pkCondition.value) : null,
    results: output,
    stats: {
      requestCharge,
      retrievedCount: retrieved.length,
      retrievedSize: jsonSize(retrieved),
      outputCount: output.length,
      outputSize: jsonSize(output),
      indexHitCount: output.length,
      executionTimeMs: round2(0.03 + 0.01 * retrieved.length),
      crossPartition,
    },
    statsViewed: false,
  };
  return ok({ ...state, queries: [...state.queries, run] });
}

/** Records that the learner opened Query Stats for the run at `index`. */
export function viewQueryStats(state: CosmosState, index: number): CosmosState {
  const run = state.queries[index];
  if (!run || run.statsViewed) {
    return state;
  }
  return { ...state, queries: state.queries.map((item, position) => (position === index ? { ...item, statsViewed: true } : item)) };
}

/* ---------------------------------------------------------------------- */
/* Lab tasks                                                              */
/* ---------------------------------------------------------------------- */

export const labAccount = (state: CosmosState) => state.accounts.find((account) => account.capacityMode === "serverless");

export function labContainer(state: CosmosState): Container | undefined {
  const account = labAccount(state);
  const container = account && findContainer(account, LAB_DATABASE, LAB_CONTAINER);
  return container?.partitionKey === LAB_PARTITION_KEY ? container : undefined;
}

function containerHint(account: CosmosAccount): string | null {
  const database = findDatabase(account, LAB_DATABASE) ?? account.databases.find((item) => item.id.toLowerCase() === LAB_DATABASE.toLowerCase());
  const anyContainer = account.databases.flatMap((item) => item.containers)[0];
  if (!database) {
    return anyContainer ? `Create the container in a database named ${dyn(LAB_DATABASE)}. Database ids are case-sensitive.` : null;
  }
  if (database.id !== LAB_DATABASE) {
    return `Name the database ${dyn(LAB_DATABASE)}. Database ids are case-sensitive.`;
  }
  const container = database.containers.find((item) => item.id === LAB_CONTAINER);
  if (!container) {
    return database.containers.length ? `Name the container ${dyn(LAB_CONTAINER)}. Container ids are case-sensitive.` : null;
  }
  return `Orders uses the partition key ${dyn(container.partitionKey)}. The app reads orders by customer, so /customerId keeps each customer's orders in one partition. A container's partition key can't be changed: delete the container and create it again.`;
}

export function cosmosLabTasks(state: CosmosState): LabTask[] {
  const account = labAccount(state);
  const provisioned = state.accounts.find((item) => item.capacityMode === "provisioned");
  const container = labContainer(state);
  const items = container?.items ?? [];
  const withCustomer = items.filter((item) => typeof item.body.customerId === "string" && item.body.customerId);
  const counts = new Map<string, number>();
  for (const item of withCustomer) {
    counts.set(String(item.body.customerId), (counts.get(String(item.body.customerId)) ?? 0) + 1);
  }
  const busiest = [...counts.entries()].sort((a, b) => b[1] - a[1])[0];
  const itemsDone = withCustomer.length >= 3 && Boolean(busiest && busiest[1] >= 2);
  const missing = items.length - withCustomer.length;
  const runs = container ? state.queries.filter((run) => run.containerUid === container.uid) : [];
  const goodRun = (run: QueryRun) => run.partitionValue !== null && run.stats.outputCount >= 2;
  const queryDone = runs.some((run) => goodRun(run) && run.statsViewed);
  const lastRun = runs[runs.length - 1];

  let itemsHint: string | null = null;
  if (container && !itemsDone && items.length > 0) {
    if (missing > 0) {
      itemsHint = `${dyn(missing)} item(s) have no customerId. Every order needs a customerId, so it's stored in that customer's partition.`;
    } else if (withCustomer.length >= 3) {
      itemsHint = "Every item has a different customerId. Add a second order for one customer.";
    } else {
      itemsHint = `The container has ${dyn(items.length)} item(s). Add at least three orders, two of them for the same customer.`;
    }
  }

  let queryHint: string | null = null;
  if (!queryDone && runs.some(goodRun)) {
    queryHint = "Your query found the orders. Open the Query Stats tab to see its request charge.";
  } else if (!queryDone && lastRun) {
    queryHint =
      lastRun.partitionValue === null
        ? "That query read every partition. Add a filter like WHERE c.customerId = \"cust-001\" so it reads only one customer's partition."
        : `Your last query returned ${dyn(lastRun.stats.outputCount)} item(s). Filter on a customer with two or more orders${dyn(busiest && busiest[1] >= 2 ? `, like ${busiest[0]}` : "")}.`;
  }

  return [
    {
      id: "create-account",
      title: "Create a serverless Cosmos DB account",
      detail: "Create an Azure Cosmos DB account with the API for NoSQL and the Serverless capacity mode.",
      done: Boolean(account),
      hint:
        !account && provisioned
          ? `${dyn(provisioned.name)} uses provisioned throughput, and an account can't be switched to serverless. Delete it and create a new account with Serverless.`
          : null,
    },
    {
      id: "create-container",
      title: "Create the Orders container",
      detail: "In Data Explorer, create a new database BakeryDB and a container Orders with the partition key /customerId.",
      done: Boolean(container),
      hint: !container && account ? containerHint(account) : null,
    },
    {
      id: "add-items",
      title: "Add orders as JSON items",
      detail: "Add at least three items with an id and a customerId. Give one customer two orders, and add fields like orderDate, item and total.",
      done: itemsDone,
      hint: itemsHint,
    },
    {
      id: "query-items",
      title: "Query one customer's orders",
      detail: "Open a New SQL Query and run SELECT * FROM c WHERE c.customerId = \"...\" for a customer with two or more orders. Check the request charge on the Query Stats tab.",
      done: queryDone,
      hint: queryHint,
    },
    {
      id: "continuous-backup",
      title: "Turn on continuous backup",
      detail: "On the account's Backup & Restore page, change the backup policy from periodic to continuous.",
      done: account?.backup.mode === "continuous",
      hint: null,
    },
  ];
}

export function cosmosProjectResources(state: CosmosState): ProjectResource[] {
  const account = labAccount(state);
  const container = labContainer(state);
  const items = container?.items ?? [];
  const customers = new Set(items.map((item) => String(item.body.customerId))).size;
  const run = container
    ? [...state.queries].reverse().find((item) => item.containerUid === container.uid && item.partitionValue !== null && item.stats.outputCount >= 2 && item.statsViewed)
    : undefined;
  return [
    {
      label: "Cosmos DB account",
      value: account ? `${account.name}: API for NoSQL, serverless, ${locationName(account.location)}` : "Not created",
    },
    { label: "Database and container", value: container ? `${LAB_DATABASE} / ${LAB_CONTAINER}, partition key ${LAB_PARTITION_KEY}` : "Not created" },
    { label: "Items", value: `${items.length} orders for ${customers} customers` },
    {
      label: "Query",
      value: run ? `${run.query}: ${run.stats.outputCount} items, ${run.stats.requestCharge} RUs (single partition)` : "Not run",
    },
    { label: "Backup policy", value: account ? backupLabel(account.backup) : "Periodic" },
  ];
}
