import { dyn } from "../labs/guide-text";
/**
 * A pure, in-memory model of the parts of Amazon DynamoDB that Lab 4 uses:
 * tables with a partition key and an optional sort key, items in DynamoDB
 * JSON, Query and Scan with read capacity accounting, and point-in-time
 * recovery. Every action returns a new state or an error worded like the
 * console's.
 */

import type { LabTask } from "@/lib/labs/project";
import type { ProjectResource } from "@/lib/labs/types";

export const ACCOUNT_ID = "123456789012";
export const REGION = "us-east-1";
export const REGION_LABEL = "US East (N. Virginia)";

export const LAB_TABLE = "Orders";
export const LAB_PARTITION_KEY = "customerId";
export const LAB_SORT_KEY = "orderDate";

export type KeyType = "S" | "N" | "B";

export const KEY_TYPE_LABELS: Record<KeyType, string> = { S: "String", N: "Number", B: "Binary" };

export type AttributeValue =
  | { S: string }
  | { N: string }
  | { B: string }
  | { BOOL: boolean }
  | { NULL: true }
  | { L: AttributeValue[] }
  | { M: Record<string, AttributeValue> };

export type Item = Record<string, AttributeValue>;

export interface KeyAttribute {
  name: string;
  type: KeyType;
}

export type CapacityMode = "on-demand" | "provisioned";
export type TableClass = "STANDARD" | "STANDARD_INFREQUENT_ACCESS";

export interface Pitr {
  recoveryPeriodDays: number;
  enabledAt: string;
}

export interface Table {
  /** Internal id, so runs against a deleted table don't count for a new one. */
  id: number;
  name: string;
  status: "CREATING" | "ACTIVE";
  partitionKey: KeyAttribute;
  sortKey: KeyAttribute | null;
  capacityMode: CapacityMode;
  readCapacity: number;
  writeCapacity: number;
  tableClass: TableClass;
  tags: Array<{ key: string; value: string }>;
  items: Item[];
  pitr: Pitr | null;
  createdAt: string;
}

export type SortOperator = "=" | "<" | "<=" | ">" | ">=" | "between" | "begins_with";

export const SORT_OPERATORS: Array<{ value: SortOperator; label: string }> = [
  { value: "=", label: "Equal to" },
  { value: "<=", label: "Less than or equal to" },
  { value: "<", label: "Less than" },
  { value: ">=", label: "Greater than or equal to" },
  { value: ">", label: "Greater than" },
  { value: "between", label: "Between" },
  { value: "begins_with", label: "Begins with" },
];

export type FilterCondition = "=" | "<>" | "begins_with" | "contains" | "exists";

export const FILTER_CONDITIONS: Array<{ value: FilterCondition; label: string }> = [
  { value: "=", label: "Equal to" },
  { value: "<>", label: "Not equal to" },
  { value: "begins_with", label: "Begins with" },
  { value: "contains", label: "Contains" },
  { value: "exists", label: "Exists" },
];

export interface ReadFilter {
  attribute: string;
  type: "S" | "N" | "BOOL";
  condition: FilterCondition;
  value: string;
}

export interface ReadRequest {
  mode: "scan" | "query";
  partitionValue: string;
  sortCondition: { operator: SortOperator; value: string; value2: string } | null;
  filters: ReadFilter[];
}

export interface ReadRun {
  tableId: number;
  table: string;
  mode: "scan" | "query";
  partitionValue: string | null;
  filterCount: number;
  items: Item[];
  scanned: number;
  returned: number;
  bytesRead: number;
  rcu: number;
}

export interface DynamoState {
  tables: Table[];
  runs: ReadRun[];
  nextId: number;
}

export type DynamoResult = { ok: true; state: DynamoState } | { ok: false; error: string };

export function createInitialDynamoState(): DynamoState {
  return { tables: [], runs: [], nextId: 1 };
}

const ok = (state: DynamoState): DynamoResult => ({ ok: true, state });
const fail = (error: string): DynamoResult => ({ ok: false, error });

export const findTable = (state: DynamoState, name: string) => state.tables.find((table) => table.name === name);

export const tableArn = (name: string) => `arn:aws:dynamodb:${REGION}:${ACCOUNT_ID}:table/${name}`;

function updateTable(state: DynamoState, name: string, update: (table: Table) => Table): DynamoState {
  return { ...state, tables: state.tables.map((table) => (table.name === name ? update(table) : table)) };
}

/* ---------------------------------------------------------------------- */
/* Attribute values                                                       */
/* ---------------------------------------------------------------------- */

export const typeOf = (value: AttributeValue): string => Object.keys(value)[0];

const utf8Length = (text: string) => new TextEncoder().encode(text).length;

/** Approximate item size, using the rules DynamoDB uses for billing. */
export function valueSize(value: AttributeValue): number {
  if ("S" in value) return utf8Length(value.S);
  if ("N" in value) return Math.ceil(value.N.replace(/[-.]/g, "").replace(/^0+/, "").length / 2) + 1;
  if ("B" in value) return Math.ceil((value.B.length * 3) / 4);
  if ("BOOL" in value || "NULL" in value) return 1;
  if ("L" in value) return 3 + value.L.reduce((sum, entry) => sum + 1 + valueSize(entry), 0);
  return 3 + Object.entries(value.M).reduce((sum, [name, entry]) => sum + utf8Length(name) + 1 + valueSize(entry), 0);
}

export function itemSize(item: Item): number {
  return Object.entries(item).reduce((sum, [name, value]) => sum + utf8Length(name) + valueSize(value), 0);
}

/** A value as plain JSON, for "View DynamoDB JSON" turned off and table cells. */
export function toPlain(value: AttributeValue): unknown {
  if ("S" in value) return value.S;
  if ("N" in value) return Number(value.N);
  if ("B" in value) return value.B;
  if ("BOOL" in value) return value.BOOL;
  if ("NULL" in value) return null;
  if ("L" in value) return value.L.map(toPlain);
  return Object.fromEntries(Object.entries(value.M).map(([name, entry]) => [name, toPlain(entry)]));
}

export function displayValue(value: AttributeValue | undefined): string {
  if (!value) return "";
  if ("S" in value) return value.S;
  if ("N" in value) return value.N;
  if ("B" in value) return value.B;
  return JSON.stringify(toPlain(value));
}

/** Converts plain JSON to a DynamoDB attribute value. */
export function fromPlain(value: unknown): AttributeValue {
  if (value === null) return { NULL: true };
  if (typeof value === "string") return { S: value };
  if (typeof value === "number") return { N: String(value) };
  if (typeof value === "boolean") return { BOOL: value };
  if (Array.isArray(value)) return { L: value.map(fromPlain) };
  return { M: Object.fromEntries(Object.entries(value as Record<string, unknown>).map(([name, entry]) => [name, fromPlain(entry)])) };
}

const NUMBER_PATTERN = /^-?\d+(\.\d+)?([eE][-+]?\d+)?$/;

function parseTyped(value: unknown, path: string): AttributeValue | string {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return `Unexpected value for ${path}. In DynamoDB JSON, each value is an object with a type, like {"S": "text"}.`;
  }
  const entries = Object.entries(value as Record<string, unknown>);
  if (entries.length !== 1) {
    return `Supplied AttributeValue for ${path} has multiple or no data types. Use exactly one, like {"S": "text"}.`;
  }
  const [type, inner] = entries[0];
  switch (type) {
    case "S":
    case "B":
      return typeof inner === "string" ? ({ [type]: inner } as AttributeValue) : `The ${type} value for ${path} must be a string.`;
    case "N":
      return typeof inner === "string" && NUMBER_PATTERN.test(inner.trim())
        ? { N: inner.trim() }
        : `The N value for ${path} must be a number in quotes, like {"N": "12"}.`;
    case "BOOL":
      return typeof inner === "boolean" ? { BOOL: inner } : `The BOOL value for ${path} must be true or false.`;
    case "NULL":
      return inner === true ? { NULL: true } : `The NULL value for ${path} must be true.`;
    case "L": {
      if (!Array.isArray(inner)) return `The L value for ${path} must be a list.`;
      const list: AttributeValue[] = [];
      for (const [index, entry] of inner.entries()) {
        const parsed = parseTyped(entry, `${path}[${index}]`);
        if (typeof parsed === "string") return parsed;
        list.push(parsed);
      }
      return { L: list };
    }
    case "M": {
      if (!inner || typeof inner !== "object" || Array.isArray(inner)) return `The M value for ${path} must be an object.`;
      const map: Record<string, AttributeValue> = {};
      for (const [name, entry] of Object.entries(inner as Record<string, unknown>)) {
        const parsed = parseTyped(entry, `${path}.${name}`);
        if (typeof parsed === "string") return parsed;
        map[name] = parsed;
      }
      return { M: map };
    }
    default:
      return `Unsupported data type "${type}" for ${path}. This lab supports S, N, B, BOOL, NULL, L and M.`;
  }
}

/** Parses the JSON view of the item editor. */
export function parseItemJson(text: string, dynamodbJson: boolean): { ok: true; item: Item } | { ok: false; error: string } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { ok: false, error: "The JSON isn't valid. Check for missing quotes, commas or brackets." };
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return { ok: false, error: "An item must be a JSON object." };
  }
  const item: Item = {};
  for (const [name, value] of Object.entries(parsed as Record<string, unknown>)) {
    if (!dynamodbJson) {
      item[name] = fromPlain(value);
      continue;
    }
    const typed = parseTyped(value, name);
    if (typeof typed === "string") {
      return { ok: false, error: typed };
    }
    item[name] = typed;
  }
  return { ok: true, item };
}

export function itemToJson(item: Item, dynamodbJson: boolean): string {
  return JSON.stringify(
    dynamodbJson ? item : Object.fromEntries(Object.entries(item).map(([name, value]) => [name, toPlain(value)])),
    null,
    2,
  );
}

/* ---------------------------------------------------------------------- */
/* Tables                                                                 */
/* ---------------------------------------------------------------------- */

export interface CreateTableInput {
  name: string;
  partitionKey: KeyAttribute;
  /** A blank sort key name means no sort key. */
  sortKey: KeyAttribute;
  settings: "default" | "customize";
  tableClass: TableClass;
  capacityMode: CapacityMode;
  readCapacity: number;
  writeCapacity: number;
  tags: Array<{ key: string; value: string }>;
}

export const DEFAULT_CREATE_TABLE: CreateTableInput = {
  name: "",
  partitionKey: { name: "", type: "S" },
  sortKey: { name: "", type: "S" },
  settings: "default",
  tableClass: "STANDARD",
  capacityMode: "on-demand",
  readCapacity: 5,
  writeCapacity: 5,
  tags: [],
};

export const TABLE_NAME_RULE =
  "Table name must be between 3 and 255 characters, containing only letters, numbers, underscores (_), hyphens (-), and periods (.).";

export function validateTableName(state: DynamoState, name: string): string | null {
  const value = name.trim();
  if (!value) {
    return "Table name is required.";
  }
  if (value.length < 3 || value.length > 255 || !/^[A-Za-z0-9_.-]+$/.test(value)) {
    return TABLE_NAME_RULE;
  }
  if (findTable(state, value)) {
    return `Table already exists: ${value}`;
  }
  return null;
}

export function validateKeyName(name: string, label: "Partition key" | "Sort key"): string | null {
  if (!name.trim()) {
    return `Enter a ${label.toLowerCase()} name.`;
  }
  if (name.trim().length > 255) {
    return `The ${label.toLowerCase()} name can be up to 255 characters.`;
  }
  return null;
}

export function validateCreateTable(state: DynamoState, input: CreateTableInput): Record<string, string | null> {
  const pk = input.partitionKey.name.trim();
  const sk = input.sortKey.name.trim();
  const custom = input.settings === "customize";
  const capacity = (value: number, label: string) =>
    Number.isInteger(value) && value >= 1 && value <= 40000 ? null : `${label} must be a whole number from 1 to 40,000.`;
  return {
    name: validateTableName(state, input.name),
    partitionKey: validateKeyName(pk, "Partition key"),
    sortKey: sk && sk === pk ? "The partition key and sort key must have different names." : sk.length > 255 ? "The sort key name can be up to 255 characters." : null,
    readCapacity: custom && input.capacityMode === "provisioned" ? capacity(input.readCapacity, "Read capacity units") : null,
    writeCapacity: custom && input.capacityMode === "provisioned" ? capacity(input.writeCapacity, "Write capacity units") : null,
    tags: input.tags.some((tag) => !tag.key.trim()) ? "Tag key is required." : null,
  };
}

export function createTable(state: DynamoState, input: CreateTableInput, now: string): DynamoResult {
  const errors = validateCreateTable(state, input);
  const first = Object.values(errors).find(Boolean);
  if (first) {
    return fail(first);
  }
  const custom = input.settings === "customize";
  const sortName = input.sortKey.name.trim();
  const table: Table = {
    id: state.nextId,
    name: input.name.trim(),
    status: "CREATING",
    partitionKey: { name: input.partitionKey.name.trim(), type: input.partitionKey.type },
    sortKey: sortName ? { name: sortName, type: input.sortKey.type } : null,
    capacityMode: custom ? input.capacityMode : "on-demand",
    readCapacity: custom && input.capacityMode === "provisioned" ? input.readCapacity : 0,
    writeCapacity: custom && input.capacityMode === "provisioned" ? input.writeCapacity : 0,
    tableClass: custom ? input.tableClass : "STANDARD",
    tags: input.tags.map((tag) => ({ key: tag.key.trim(), value: tag.value.trim() })),
    items: [],
    pitr: null,
    createdAt: now,
  };
  return ok({ ...state, tables: [...state.tables, table], nextId: state.nextId + 1 });
}

/** Table creation finishes the next time the learner refreshes or opens a table. */
export function activateTables(state: DynamoState): DynamoState {
  if (state.tables.every((table) => table.status === "ACTIVE")) {
    return state;
  }
  return { ...state, tables: state.tables.map((table) => ({ ...table, status: "ACTIVE" })) };
}

export function deleteTable(state: DynamoState, name: string): DynamoResult {
  if (!findTable(state, name)) {
    return fail(`Requested resource not found: Table: ${name} not found`);
  }
  return ok({ ...state, tables: state.tables.filter((table) => table.name !== name) });
}

export function updatePitr(
  state: DynamoState,
  tableName: string,
  input: { enabled: boolean; recoveryPeriodDays: number },
  now: string,
): DynamoResult {
  const table = findTable(state, tableName);
  if (!table) {
    return fail(`Requested resource not found: Table: ${tableName} not found`);
  }
  if (!input.enabled) {
    return ok(updateTable(state, tableName, (current) => ({ ...current, pitr: null })));
  }
  const days = input.recoveryPeriodDays;
  if (!Number.isInteger(days) || days < 1 || days > 35) {
    return fail("The backup recovery period must be a whole number of days from 1 to 35.");
  }
  return ok(
    updateTable(state, tableName, (current) => ({
      ...current,
      pitr: { recoveryPeriodDays: days, enabledAt: current.pitr?.enabledAt ?? now },
    })),
  );
}

/* ---------------------------------------------------------------------- */
/* Items                                                                  */
/* ---------------------------------------------------------------------- */

export const itemKey = (table: Table, item: Item) =>
  [displayValue(item[table.partitionKey.name]), table.sortKey ? displayValue(item[table.sortKey.name]) : ""].join("|");

function checkKey(item: Item, key: KeyAttribute): string | null {
  const value = item[key.name];
  if (!value) {
    return `One or more parameter values were invalid: Missing the key ${key.name} in the item`;
  }
  const actual = typeOf(value);
  if (actual !== key.type) {
    return `One or more parameter values were invalid: Type mismatch for key ${key.name} expected: ${key.type} actual: ${actual}`;
  }
  const raw = displayValue(value);
  if (raw === "") {
    return `One or more parameter values are not valid. The AttributeValue for a key attribute cannot contain an empty string value. Key: ${key.name}`;
  }
  return null;
}

/** Creates an item ("create" fails if the key exists) or replaces one. */
export function putItem(state: DynamoState, tableName: string, item: Item, mode: "create" | "replace"): DynamoResult {
  const table = findTable(state, tableName);
  if (!table) {
    return fail("Requested resource not found");
  }
  for (const [name, value] of Object.entries(item)) {
    if (!name.trim()) {
      return fail("One or more parameter values were invalid: An attribute name can't be empty.");
    }
    if ("N" in value && !NUMBER_PATTERN.test(value.N)) {
      return fail(`One or more parameter values were invalid: The value for ${name} isn't a valid number.`);
    }
  }
  const keyError = checkKey(item, table.partitionKey) ?? (table.sortKey ? checkKey(item, table.sortKey) : null);
  if (keyError) {
    return fail(keyError);
  }
  const key = itemKey(table, item);
  const exists = table.items.some((existing) => itemKey(table, existing) === key);
  if (mode === "create" && exists) {
    return fail("The conditional request failed");
  }
  return ok(
    updateTable(state, tableName, (current) => ({
      ...current,
      items: exists ? current.items.map((existing) => (itemKey(current, existing) === key ? item : existing)) : [...current.items, item],
    })),
  );
}

export function deleteItems(state: DynamoState, tableName: string, keys: string[]): DynamoResult {
  const table = findTable(state, tableName);
  if (!table) {
    return fail("Requested resource not found");
  }
  return ok(updateTable(state, tableName, (current) => ({ ...current, items: current.items.filter((item) => !keys.includes(itemKey(current, item))) })));
}

/** Items in a stable order: by partition key, then sort key. */
export function sortedItems(table: Table): Item[] {
  return [...table.items].sort((a, b) => {
    const byPartition = compareValues(table.partitionKey.type, a[table.partitionKey.name], b[table.partitionKey.name]);
    if (byPartition !== 0 || !table.sortKey) return byPartition;
    return compareValues(table.sortKey.type, a[table.sortKey.name], b[table.sortKey.name]);
  });
}

function compareValues(type: KeyType, a: AttributeValue | undefined, b: AttributeValue | undefined): number {
  const left = displayValue(a);
  const right = displayValue(b);
  if (type === "N") return Number(left) - Number(right);
  return left < right ? -1 : left > right ? 1 : 0;
}

/* ---------------------------------------------------------------------- */
/* Query and scan                                                         */
/* ---------------------------------------------------------------------- */

/** Eventually consistent reads: 0.5 RCU per 4 KB read, rounded up, at least 0.5. */
export function readCapacityUnits(bytes: number): number {
  return Math.max(1, Math.ceil(bytes / 4096)) * 0.5;
}

function matchesSort(type: KeyType, value: AttributeValue | undefined, condition: NonNullable<ReadRequest["sortCondition"]>): boolean {
  if (!value) return false;
  const raw = displayValue(value);
  const cmp = (other: string) => (type === "N" ? Number(raw) - Number(other) : raw < other ? -1 : raw > other ? 1 : 0);
  switch (condition.operator) {
    case "=":
      return cmp(condition.value) === 0;
    case "<":
      return cmp(condition.value) < 0;
    case "<=":
      return cmp(condition.value) <= 0;
    case ">":
      return cmp(condition.value) > 0;
    case ">=":
      return cmp(condition.value) >= 0;
    case "between":
      return cmp(condition.value) >= 0 && cmp(condition.value2) <= 0;
    case "begins_with":
      return raw.startsWith(condition.value);
  }
}

function matchesFilter(item: Item, filter: ReadFilter): boolean {
  const value = item[filter.attribute.trim()];
  if (filter.condition === "exists") return Boolean(value);
  if (!value) return filter.condition === "<>";
  const raw = displayValue(value);
  const target = filter.type === "BOOL" ? String(filter.value.trim().toLowerCase() === "true") : filter.value;
  const equal = filter.type === "N" ? Number(raw) === Number(target) && typeOf(value) === "N" : raw === target;
  switch (filter.condition) {
    case "=":
      return equal;
    case "<>":
      return !equal;
    case "begins_with":
      return raw.startsWith(target);
    case "contains":
      return raw.includes(target);
  }
}

/** Runs a Query or Scan from Explore items and records the result. */
export function readItems(state: DynamoState, tableName: string, request: ReadRequest): DynamoResult {
  const table = findTable(state, tableName);
  if (!table) {
    return fail("Requested resource not found");
  }
  const filters = request.filters.filter((filter) => filter.attribute.trim() || filter.value.trim());
  if (filters.some((filter) => !filter.attribute.trim())) {
    return fail("Enter an attribute name for each filter.");
  }
  if (filters.some((filter) => filter.type === "N" && filter.condition !== "exists" && !NUMBER_PATTERN.test(filter.value.trim()))) {
    return fail("One or more parameter values were invalid: A filter value of type Number must be a number.");
  }

  let candidates: Item[];
  if (request.mode === "query") {
    const value = request.partitionValue.trim();
    if (!value) {
      return fail(`Enter a value for the partition key ${table.partitionKey.name}.`);
    }
    if (table.partitionKey.type === "N" && !NUMBER_PATTERN.test(value)) {
      return fail("One or more parameter values were invalid: Condition parameter type does not match schema type");
    }
    const keyNames = [table.partitionKey.name, table.sortKey?.name].filter(Boolean);
    const keyFilter = filters.find((filter) => keyNames.includes(filter.attribute.trim()));
    if (keyFilter) {
      return fail(`Filter Expression can only contain non-primary key attributes: Primary key attribute: ${keyFilter.attribute.trim()}`);
    }
    const sort = request.sortCondition && table.sortKey && request.sortCondition.value.trim() ? request.sortCondition : null;
    if (sort && table.sortKey) {
      if (sort.operator === "between" && !sort.value2.trim()) {
        return fail("Enter both values for Between.");
      }
      if (table.sortKey.type === "N" && [sort.value, sort.operator === "between" ? sort.value2 : "0"].some((entry) => !NUMBER_PATTERN.test(entry.trim()))) {
        return fail("One or more parameter values were invalid: Condition parameter type does not match schema type");
      }
      if (sort.operator === "begins_with" && table.sortKey.type === "N") {
        return fail("Invalid KeyConditionExpression: Incorrect operand type for operator or function; operator or function: begins_with, operand type: N");
      }
      const lower = { [table.sortKey.type]: sort.value } as AttributeValue;
      if (sort.operator === "between" && matchesSort(table.sortKey.type, lower, { operator: ">", value: sort.value2, value2: "" })) {
        return fail(
          `Invalid KeyConditionExpression: The BETWEEN operator requires upper bound to be greater than or equal to lower bound; lower bound operand: AttributeValue: {${table.sortKey.type}:${sort.value}}, upper bound operand: AttributeValue: {${table.sortKey.type}:${sort.value2}}`,
        );
      }
    }
    candidates = sortedItems(table).filter(
      (item) =>
        displayValue(item[table.partitionKey.name]) === value &&
        (!sort || !table.sortKey || matchesSort(table.sortKey.type, item[table.sortKey.name], sort)),
    );
  } else {
    candidates = sortedItems(table);
  }

  const items = candidates.filter((item) => filters.every((filter) => matchesFilter(item, filter)));
  const bytesRead = candidates.reduce((sum, item) => sum + itemSize(item), 0);
  const run: ReadRun = {
    tableId: table.id,
    table: table.name,
    mode: request.mode,
    partitionValue: request.mode === "query" ? request.partitionValue.trim() : null,
    filterCount: filters.length,
    items,
    scanned: candidates.length,
    returned: items.length,
    bytesRead,
    rcu: readCapacityUnits(bytesRead),
  };
  return ok({ ...state, runs: [...state.runs, run] });
}

export function efficiency(run: ReadRun): number {
  return run.scanned === 0 ? 100 : Math.round((run.returned / run.scanned) * 100);
}

/** Simulated table size used to show how read cost grows. */
export const AT_SCALE_ITEMS = 100000;

/** RCUs the same read would use if the table held AT_SCALE_ITEMS items of the same size. */
export function rcuAtScale(table: Table, run: ReadRun): number {
  const average = table.items.length ? table.items.reduce((sum, item) => sum + itemSize(item), 0) / table.items.length : 100;
  const itemsRead = run.mode === "scan" ? AT_SCALE_ITEMS : Math.max(run.scanned, 1);
  return readCapacityUnits(average * itemsRead);
}

export const lastRun = (state: DynamoState, tableName: string) =>
  [...state.runs].reverse().find((run) => run.table === tableName && findTable(state, tableName)?.id === run.tableId) ?? null;

/* ---------------------------------------------------------------------- */
/* Lab tasks                                                              */
/* ---------------------------------------------------------------------- */

export function isLabTable(table: Table): boolean {
  return (
    table.name === LAB_TABLE &&
    table.partitionKey.name === LAB_PARTITION_KEY &&
    table.partitionKey.type === "S" &&
    table.sortKey?.name === LAB_SORT_KEY &&
    table.sortKey.type === "S" &&
    table.capacityMode === "on-demand"
  );
}

export const labTable = (state: DynamoState) => state.tables.find(isLabTable);

const RECREATE = " Key settings can't be changed after a table is created: delete the table and create it again.";

function tableHint(state: DynamoState): string | null {
  const table = findTable(state, LAB_TABLE) ?? state.tables.find((item) => item.name.toLowerCase() === "orders") ?? state.tables[0];
  if (!table) {
    return null;
  }
  if (table.name !== LAB_TABLE) {
    return `Name the table ${dyn(LAB_TABLE)}. Table names are case-sensitive, so "${dyn(table.name)}" doesn't count.`;
  }
  const pk = table.partitionKey;
  const sk = table.sortKey;
  if (pk.name.toLowerCase() === LAB_SORT_KEY.toLowerCase()) {
    return `orderDate is the partition key. The app looks up orders by customer, so customerId should be the partition key and orderDate the sort key.${RECREATE}`;
  }
  if (pk.name !== LAB_PARTITION_KEY) {
    return pk.name.toLowerCase() === LAB_PARTITION_KEY.toLowerCase()
      ? `Key names are case-sensitive. The partition key is "${dyn(pk.name)}", but the app uses customerId.${RECREATE}`
      : `The partition key is ${dyn(pk.name)}. Use customerId, so each customer's orders are stored together.${RECREATE}`;
  }
  if (pk.type !== "S") {
    return `customerId is a ${dyn(KEY_TYPE_LABELS[pk.type])}. Customer IDs like cust-001 are text, so use the String type.${RECREATE}`;
  }
  if (!sk) {
    return `The table has no sort key, so each customer could only have one order. Add a sort key named orderDate.${RECREATE}`;
  }
  if (sk.name !== LAB_SORT_KEY) {
    return `The sort key is ${dyn(sk.name)}. Use orderDate, so a customer's orders are sorted by date.${RECREATE}`;
  }
  if (sk.type !== "S") {
    return `orderDate is a ${dyn(KEY_TYPE_LABELS[sk.type])}. Store dates as ISO 8601 strings like 2025-06-01 and use the String type, so they sort by date.${RECREATE}`;
  }
  if (table.capacityMode !== "on-demand") {
    return "The table uses provisioned capacity. A new app with unknown traffic fits on-demand, which bills per request. Delete the table and create it again with Default settings.";
  }
  return null;
}

/** The customerId with the most orders, and how many it has. */
export function busiestCustomer(table: Table): { customerId: string; count: number } | null {
  const counts = new Map<string, number>();
  for (const item of table.items) {
    const id = displayValue(item[table.partitionKey.name]);
    counts.set(id, (counts.get(id) ?? 0) + 1);
  }
  let best: { customerId: string; count: number } | null = null;
  for (const [customerId, count] of counts) {
    if (!best || count > best.count) best = { customerId, count };
  }
  return best;
}

function labRuns(state: DynamoState) {
  const table = labTable(state);
  return table ? state.runs.filter((run) => run.tableId === table.id) : [];
}

export function dynamoLabTasks(state: DynamoState): LabTask[] {
  const table = labTable(state);
  const busiest = table ? busiestCustomer(table) : null;
  const itemsDone = Boolean(table && table.items.length >= 3 && busiest && busiest.count >= 2);
  const runs = labRuns(state);
  const queries = runs.filter((run) => run.mode === "query");
  const scans = runs.filter((run) => run.mode === "scan");
  const queryDone = queries.some((run) => run.returned >= 2);
  const scanDone = scans.some((run) => run.scanned >= 3);
  const lastQuery = queries[queries.length - 1];
  const lastScan = scans[scans.length - 1];

  let itemsHint: string | null = null;
  if (table && !itemsDone && table.items.length > 0) {
    itemsHint =
      table.items.length >= 3
        ? "Every item has a different customerId. Add a second order for one customer, with a different orderDate."
        : `The table has ${dyn(table.items.length)} item(s). Add at least three orders, two of them for the same customer.`;
  }

  return [
    {
      id: "create-table",
      title: "Create the Orders table",
      detail: "Create a table named Orders with partition key customerId (String), sort key orderDate (String) and on-demand capacity (the default settings).",
      done: Boolean(table),
      hint: table ? null : tableHint(state),
    },
    {
      id: "add-items",
      title: "Add orders to the table",
      detail: "In Explore items, create at least three orders. Give one customer two orders on different dates, and add attributes like item and total.",
      done: itemsDone,
      hint: itemsHint,
    },
    {
      id: "query-items",
      title: "Query one customer's orders",
      detail: "Run a Query on Orders with the customerId of a customer who has two or more orders.",
      done: queryDone,
      hint:
        !queryDone && lastQuery
          ? `Your last query returned ${dyn(lastQuery.returned)} item(s). Query a customerId that has two or more orders${dyn(busiest && busiest.count >= 2 ? `, like ${busiest.customerId}` : "")}.`
          : null,
    },
    {
      id: "scan-items",
      title: "Scan the whole table",
      detail: "Switch to Scan and run it. Compare items scanned and RCUs consumed with your query.",
      done: scanDone,
      hint: !scanDone && lastScan ? "The table had fewer than three items when you scanned. Add items, then run the scan again." : null,
    },
    {
      id: "enable-pitr",
      title: "Turn on point-in-time recovery",
      detail: "Open the Orders table, go to the Backups tab and turn on point-in-time recovery.",
      done: Boolean(table?.pitr),
      hint: null,
    },
  ];
}

export function dynamoProjectResources(state: DynamoState): ProjectResource[] {
  const table = labTable(state);
  const runs = labRuns(state);
  const query = [...runs].reverse().find((run) => run.mode === "query" && run.returned >= 2);
  const scan = [...runs].reverse().find((run) => run.mode === "scan");
  const customers = table ? new Set(table.items.map((item) => displayValue(item[LAB_PARTITION_KEY]))).size : 0;
  return [
    {
      label: "DynamoDB table",
      value: table ? `${table.name}: partition key customerId (String), sort key orderDate (String)` : "Not created",
    },
    { label: "Capacity mode", value: "On-demand, DynamoDB Standard table class" },
    { label: "Items", value: table ? `${table.items.length} orders for ${customers} customers` : "None" },
    {
      label: "Query",
      value: query
        ? `customerId = ${query.partitionValue}: ${query.returned} items returned, ${query.scanned} scanned, ${query.rcu} RCUs`
        : "Not run",
    },
    { label: "Scan", value: scan ? `${scan.returned} items returned, ${scan.scanned} scanned, ${scan.rcu} RCUs` : "Not run" },
    {
      label: "Point-in-time recovery",
      value: table?.pitr ? `On, ${table.pitr.recoveryPeriodDays}-day recovery period` : "Off",
    },
  ];
}
