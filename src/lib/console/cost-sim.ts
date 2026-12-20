import { dyn } from "../labs/guide-text";
/**
 * A pure, in-memory model of the parts of Microsoft Cost Management and Azure
 * Resource Manager that Lab 3 uses: budgets with alert conditions, Cost
 * analysis, tags on resources and resource groups, and resource locks. Costs
 * are simulated and deterministic: the subscription was created in April 2026
 * and "today" is June 21, 2026.
 */

import type { LabTask } from "@/lib/labs/project";
import type { ProjectResource } from "@/lib/labs/types";

export const SUBSCRIPTION_NAME = "Sandbox subscription";
export const SUBSCRIPTION_ID = "8f3c2a71-5b2e-4d9a-9c41-2e7f6b0d1a35";
export const RESOURCE_GROUP = "rg-portfolio";
export const LOCATION = "East US";
export const LAB_TAG = "Project";
export const LAB_BUDGET_AMOUNT = 50;
export const LAB_STORAGE = "stportfolio01";

/* ---------------------------------------------------------------------- */
/* Simulated calendar and costs                                           */
/* ---------------------------------------------------------------------- */

export interface CostMonth {
  id: string;
  label: string;
  short: string;
  days: number;
  elapsed: number;
  level: number;
}

export const MONTHS: CostMonth[] = [
  { id: "2026-04", label: "April 2026", short: "Apr", days: 30, elapsed: 30, level: 0.86 },
  { id: "2026-05", label: "May 2026", short: "May", days: 31, elapsed: 31, level: 0.94 },
  { id: "2026-06", label: "June 2026", short: "Jun", days: 30, elapsed: 21, level: 1 },
];
export const CURRENT_MONTH = MONTHS[MONTHS.length - 1];
export const TODAY = "2026-06-21";

export interface AzureResource {
  name: string;
  /** Display type, like "Storage account". */
  type: string;
  /** Lowercase resource type, as Cost analysis shows it. */
  resourceType: string;
  /** Resource provider path used in resource IDs. */
  provider: string;
  service: string;
  detail: string;
  daily: number;
  variable: boolean;
  tags: Record<string, string>;
}

export const resourceId = (resource: Pick<AzureResource, "provider" | "name">) =>
  `/subscriptions/${SUBSCRIPTION_ID}/resourceGroups/${RESOURCE_GROUP}/providers/${resource.provider}/${resource.name}`;
export const resourceGroupId = () => `/subscriptions/${SUBSCRIPTION_ID}/resourceGroups/${RESOURCE_GROUP}`;

const wobble = (day: number) => (((day * 37) % 11) - 5) / 100;
const round2 = (value: number) => Math.round(value * 100) / 100;

export function dailyCost(resource: AzureResource, month: CostMonth, day: number): number {
  return resource.daily * month.level * (resource.variable ? 1 + wobble(day) : 1);
}

export const formatUsd = (value: number) =>
  `$${value.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/* ---------------------------------------------------------------------- */
/* State                                                                  */
/* ---------------------------------------------------------------------- */

export type ResetPeriod = "Monthly" | "Quarterly" | "Annually";
export type ConditionType = "Actual" | "Forecasted";

export interface AlertCondition {
  type: ConditionType;
  percent: number;
}

export interface AzureBudget {
  name: string;
  scope: "subscription" | "resource-group";
  resetPeriod: ResetPeriod;
  startDate: string;
  endDate: string;
  amount: number;
  conditions: AlertCondition[];
  emails: string[];
  language: string;
  createdAt: string;
}

export type LockLevel = "CanNotDelete" | "ReadOnly";

export interface ResourceLock {
  name: string;
  level: LockLevel;
  notes: string;
  /** A resource name, or the resource group name. */
  scope: string;
}

export type AnalysisView = "accumulated" | "daily" | "service";
export type AnalysisRange = "this-month" | "last-3-months";
/** "none", a dimension, or "tag:<key>". */
export type GroupBy = "none" | "Resource group name" | "Service name" | "Resource type" | "Resource" | `tag:${string}`;

export interface AnalysisSettings {
  view: AnalysisView;
  range: AnalysisRange;
  groupBy: GroupBy;
}

export interface CostState {
  budgets: AzureBudget[];
  resources: AzureResource[];
  groupTags: Record<string, string>;
  locks: ResourceLock[];
  analysis: AnalysisSettings;
}

export type CostResult = { ok: true; state: CostState } | { ok: false; error: string };

export function createInitialCostState(): CostState {
  return {
    budgets: [],
    resources: [
      {
        name: LAB_STORAGE,
        type: "Storage account",
        resourceType: "microsoft.storage/storageaccounts",
        provider: "Microsoft.Storage/storageAccounts",
        service: "Storage",
        detail: "StorageV2, Standard LRS",
        daily: 0.12,
        variable: true,
        tags: {},
      },
      {
        name: "vm-portfolio-web",
        type: "Virtual machine",
        resourceType: "microsoft.compute/virtualmachines",
        provider: "Microsoft.Compute/virtualMachines",
        service: "Virtual Machines",
        detail: "Standard B1ms (simulated $0.0207 per hour)",
        daily: 0.0207 * 24,
        variable: false,
        tags: {},
      },
      {
        name: "cosmos-portfolio",
        type: "Azure Cosmos DB account",
        resourceType: "microsoft.documentdb/databaseaccounts",
        provider: "Microsoft.DocumentDB/databaseAccounts",
        service: "Azure Cosmos DB",
        detail: "NoSQL API, 400 RU/s provisioned",
        daily: 0.768,
        variable: true,
        tags: {},
      },
      {
        name: "pip-portfolio-web",
        type: "Public IP address",
        resourceType: "microsoft.network/publicipaddresses",
        provider: "Microsoft.Network/publicIPAddresses",
        service: "Virtual Network",
        detail: "Standard SKU, static",
        daily: 0.005 * 24,
        variable: false,
        tags: {},
      },
    ],
    groupTags: {},
    locks: [],
    analysis: { view: "accumulated", range: "this-month", groupBy: "none" },
  };
}

const ok = (state: CostState): CostResult => ({ ok: true, state });
const fail = (error: string): CostResult => ({ ok: false, error });

export const findResource = (state: CostState, name: string) => state.resources.find((resource) => resource.name === name);
export const findBudget = (state: CostState, name: string) =>
  state.budgets.find((budget) => budget.name.toLowerCase() === name.trim().toLowerCase());

/* ---------------------------------------------------------------------- */
/* Spend                                                                  */
/* ---------------------------------------------------------------------- */

export function monthCost(month: CostMonth, resources: AzureResource[]): number {
  let total = 0;
  for (const resource of resources) {
    for (let day = 1; day <= month.elapsed; day += 1) total += dailyCost(resource, month, day);
  }
  return round2(total);
}

export function monthToDate(state: CostState): number {
  return monthCost(CURRENT_MONTH, state.resources);
}

export function forecastMonth(state: CostState): number {
  const rate = state.resources.reduce((sum, resource) => sum + resource.daily, 0);
  return round2(monthToDate(state) + (CURRENT_MONTH.days - CURRENT_MONTH.elapsed) * rate);
}

/** Cumulative cost for each day of the current month so far. */
export function accumulatedSeries(state: CostState): number[] {
  const series: number[] = [];
  let total = 0;
  for (let day = 1; day <= CURRENT_MONTH.elapsed; day += 1) {
    total += state.resources.reduce((sum, resource) => sum + dailyCost(resource, CURRENT_MONTH, day), 0);
    series.push(round2(total));
  }
  return series;
}

const pastMonths = (state: CostState) => MONTHS.slice(0, -1).reduce((sum, month) => sum + monthCost(month, state.resources), 0);

/** Spend in the budget's current reset period. The subscription opened in April, so the quarter and year match. */
export function evaluatedSpend(state: CostState, budget: AzureBudget): number {
  return budget.resetPeriod === "Monthly" ? monthToDate(state) : round2(pastMonths(state) + monthToDate(state));
}

export function forecastSpend(state: CostState, budget: AzureBudget): number {
  if (budget.resetPeriod === "Monthly") return forecastMonth(state);
  const rate = state.resources.reduce((sum, resource) => sum + resource.daily, 0);
  const rest = budget.resetPeriod === "Annually" ? 6 * 30.4 * rate : 0;
  return round2(pastMonths(state) + forecastMonth(state) + rest);
}

export interface AlertStatus {
  budget: string;
  condition: AlertCondition;
  amount: number;
  triggered: boolean;
  /** Simulated date the alert fired, for actual alerts in the current month. */
  date: string | null;
}

export function alertStatuses(state: CostState): AlertStatus[] {
  const series = accumulatedSeries(state);
  return state.budgets.flatMap((budget) =>
    budget.conditions.map((condition) => {
      const amount = round2((budget.amount * condition.percent) / 100);
      if (condition.type === "Forecasted") {
        const triggered = forecastSpend(state, budget) >= amount;
        return { budget: budget.name, condition, amount, triggered, date: triggered ? TODAY : null };
      }
      const triggered = evaluatedSpend(state, budget) >= amount;
      let date: string | null = null;
      if (triggered && budget.resetPeriod === "Monthly") {
        const day = series.findIndex((value) => value >= amount) + 1;
        date = `2026-06-${String(day).padStart(2, "0")}`;
      } else if (triggered) {
        date = TODAY;
      }
      return { budget: budget.name, condition, amount, triggered, date };
    }),
  );
}

/* ---------------------------------------------------------------------- */
/* Budgets                                                                */
/* ---------------------------------------------------------------------- */

const EMAIL_PATTERN = /^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/;

export function validateBudgetName(state: CostState, name: string, editing?: string): string | null {
  const value = name.trim();
  if (!value) {
    return "Budget name is required.";
  }
  if (value.length > 63) {
    return "Budget name can have up to 63 characters.";
  }
  if (!/^[A-Za-z0-9_-]+$/.test(value)) {
    return "Budget name can only contain letters, numbers, underscores, and hyphens.";
  }
  if (findBudget(state, value) && value.toLowerCase() !== editing?.toLowerCase()) {
    return "A budget with this name already exists in this scope.";
  }
  return null;
}

export function parseAmount(value: string): number | null {
  const trimmed = value.trim().replace(/^\$/, "").replace(/,/g, "");
  return /^\d+(\.\d{1,2})?$/.test(trimmed) ? Number(trimmed) : null;
}

export function validateAmount(value: string): string | null {
  const amount = parseAmount(value);
  if (amount === null) {
    return "Amount is required. Enter a number, like 50.";
  }
  if (amount <= 0) {
    return "Amount must be greater than 0.";
  }
  return null;
}

export function validateDates(start: string, end: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(end)) {
    return "Expiration date is required.";
  }
  if (end <= start) {
    return "Expiration date must be after the creation date.";
  }
  return null;
}

export function validateAlerts(conditions: AlertCondition[], emails: string[]): string | null {
  if (conditions.length > 5) {
    return "You can add up to 5 alert conditions.";
  }
  for (const condition of conditions) {
    if (!Number.isFinite(condition.percent) || condition.percent < 0.01 || condition.percent > 1000) {
      return "% of budget must be a number from 0.01 to 1000.";
    }
  }
  const keys = conditions.map((condition) => `${condition.type}-${condition.percent}`);
  if (new Set(keys).size !== keys.length) {
    return "Alert conditions must be unique. Two conditions have the same type and % of budget.";
  }
  const bad = emails.find((email) => !EMAIL_PATTERN.test(email));
  if (bad) {
    return `"${bad}" isn't a valid email address.`;
  }
  if (conditions.length > 0 && emails.length === 0) {
    return "Specify at least one alert recipient email or an action group for the alert conditions.";
  }
  return null;
}

export interface BudgetInput {
  name: string;
  scope: AzureBudget["scope"];
  resetPeriod: ResetPeriod;
  startDate: string;
  endDate: string;
  amount: string;
  conditions: AlertCondition[];
  emails: string[];
  language: string;
}

function validateBudget(state: CostState, input: BudgetInput, editing?: string): string | null {
  return (
    validateBudgetName(state, input.name, editing) ??
    validateDates(input.startDate, input.endDate) ??
    validateAmount(input.amount) ??
    validateAlerts(input.conditions, input.emails)
  );
}

const toBudget = (input: BudgetInput, createdAt: string): AzureBudget => ({
  name: input.name.trim(),
  scope: input.scope,
  resetPeriod: input.resetPeriod,
  startDate: input.startDate,
  endDate: input.endDate,
  amount: parseAmount(input.amount)!,
  conditions: input.conditions.map((condition) => ({ ...condition })),
  emails: [...input.emails],
  language: input.language,
  createdAt,
});

export function createBudget(state: CostState, input: BudgetInput, now: string): CostResult {
  const error = validateBudget(state, input);
  return error ? fail(error) : ok({ ...state, budgets: [...state.budgets, toBudget(input, now)] });
}

export function updateBudget(state: CostState, name: string, input: BudgetInput): CostResult {
  const existing = findBudget(state, name);
  if (!existing) {
    return fail(`The budget ${name} wasn't found.`);
  }
  const error = validateBudget(state, input, existing.name);
  if (error) {
    return fail(error);
  }
  return ok({
    ...state,
    budgets: state.budgets.map((budget) => (budget === existing ? toBudget(input, existing.createdAt) : budget)),
  });
}

export function deleteBudget(state: CostState, name: string): CostResult {
  const existing = findBudget(state, name);
  return existing ? ok({ ...state, budgets: state.budgets.filter((budget) => budget !== existing) }) : fail(`The budget ${name} wasn't found.`);
}

/* ---------------------------------------------------------------------- */
/* Locks                                                                  */
/* ---------------------------------------------------------------------- */

const scopeId = (state: CostState, scope: string) => {
  const resource = findResource(state, scope);
  return resource ? resourceId(resource) : resourceGroupId();
};

/** Locks that apply to a scope: its own, plus the resource group's for a resource. */
export function effectiveLocks(state: CostState, scope: string): ResourceLock[] {
  return state.locks.filter((lock) => lock.scope === scope || (scope !== RESOURCE_GROUP && lock.scope === RESOURCE_GROUP));
}

function lockedError(state: CostState, scope: string, operation: "write" | "delete", levels: LockLevel[]): string | null {
  const locks = effectiveLocks(state, scope).filter((lock) => levels.includes(lock.level));
  if (locks.length === 0) {
    return null;
  }
  const scopes = [...new Set(locks.map((lock) => `'${scopeId(state, lock.scope)}'`))].join(", ");
  return `The scope '${scopeId(state, scope)}' cannot perform ${operation} operation because following scope(s) are locked: ${scopes}. Please remove the lock and try again.`;
}

export function addLock(state: CostState, scope: string, input: { name: string; level: LockLevel; notes: string }): CostResult {
  const name = input.name.trim();
  if (scope !== RESOURCE_GROUP && !findResource(state, scope)) {
    return fail(`The resource ${scope} wasn't found.`);
  }
  if (!name) {
    return fail("Lock name is required.");
  }
  if (name.length > 260 || /[<>%&\\?/]/.test(name)) {
    return fail("Lock name can have up to 260 characters and can't contain < > % & \\ ? /");
  }
  if (state.locks.some((lock) => lock.scope === scope && lock.name.toLowerCase() === name.toLowerCase())) {
    return fail(`A lock named ${name} already exists at this scope.`);
  }
  if (input.notes.length > 512) {
    return fail("Notes can have up to 512 characters.");
  }
  return ok({ ...state, locks: [...state.locks, { name, level: input.level, notes: input.notes.trim(), scope }] });
}

export function deleteLock(state: CostState, scope: string, name: string): CostResult {
  if (!state.locks.some((lock) => lock.scope === scope && lock.name === name)) {
    return fail(`The lock ${name} wasn't found.`);
  }
  return ok({ ...state, locks: state.locks.filter((lock) => !(lock.scope === scope && lock.name === name)) });
}

/** Any lock blocks delete. The lab keeps its resources even when nothing is locked. */
export function deleteResource(state: CostState, name: string): CostResult {
  const resource = findResource(state, name);
  if (!resource) {
    return fail(`The resource ${name} wasn't found.`);
  }
  const locked = lockedError(state, name, "delete", ["CanNotDelete", "ReadOnly"]);
  if (locked) {
    return fail(`Failed to delete ${resource.type.toLowerCase()} '${name}'. Error: ${locked}`);
  }
  return fail(
    `Nothing stopped this delete. In a real subscription ${name} and its data would now be gone. The lab keeps it so you can add a Delete lock and try again.`,
  );
}

/** Listing storage account keys is a POST action, so a Read-only lock blocks it. */
export function listKeys(state: CostState, name: string): CostResult {
  const locked = lockedError(state, name, "write", ["ReadOnly"]);
  if (locked) {
    return fail(`Failed to list keys for storage account '${name}'. ${locked.replace("write operation", "action 'Microsoft.Storage/storageAccounts/listKeys/action'")}`);
  }
  return ok(state);
}

/* ---------------------------------------------------------------------- */
/* Tags                                                                   */
/* ---------------------------------------------------------------------- */

export function validateTags(tags: Array<{ name: string; value: string }>): string | null {
  const seen = new Set<string>();
  for (const tag of tags) {
    const name = tag.name.trim();
    if (!name) {
      return "Tag name can't be empty.";
    }
    if (name.length > 512) {
      return "Tag names can have up to 512 characters.";
    }
    if (tag.value.length > 256) {
      return "Tag values can have up to 256 characters.";
    }
    if (/[<>%&\\?/]/.test(name)) {
      return "Tag names can't contain these characters: <, >, %, &, \\, ?, /";
    }
    if (/^(microsoft|azure|windows)/i.test(name)) {
      return "Tag names can't start with microsoft, azure or windows. Those prefixes are reserved.";
    }
    if (seen.has(name.toLowerCase())) {
      return `Tag names must be unique, and they aren't case-sensitive. ${name} is used more than once.`;
    }
    seen.add(name.toLowerCase());
  }
  if (tags.length > 50) {
    return "A resource or resource group can have up to 50 tags.";
  }
  return null;
}

const toRecord = (tags: Array<{ name: string; value: string }>) =>
  Object.fromEntries(tags.map((tag) => [tag.name.trim(), tag.value.trim()]));

/** Replaces all tags on a resource, or on the resource group. */
export function setTags(state: CostState, target: string, tags: Array<{ name: string; value: string }>): CostResult {
  const error = validateTags(tags);
  if (error) {
    return fail(error);
  }
  const locked = lockedError(state, target, "write", ["ReadOnly"]);
  if (locked) {
    return fail(`Failed to save tags. ${locked}`);
  }
  if (target === RESOURCE_GROUP) {
    return ok({ ...state, groupTags: toRecord(tags) });
  }
  if (!findResource(state, target)) {
    return fail(`The resource ${target} wasn't found.`);
  }
  return ok({
    ...state,
    resources: state.resources.map((resource) => (resource.name === target ? { ...resource, tags: toRecord(tags) } : resource)),
  });
}

/** The resource group's "Assign tags": merges tags into each selected resource. */
export function assignTags(state: CostState, names: string[], tags: Array<{ name: string; value: string }>): CostResult {
  if (names.length === 0) {
    return fail("Select at least one resource.");
  }
  if (tags.length === 0) {
    return fail("Enter at least one tag.");
  }
  const error = validateTags(tags);
  if (error) {
    return fail(error);
  }
  for (const name of names) {
    const locked = lockedError(state, name, "write", ["ReadOnly"]);
    if (locked) {
      return fail(`Failed to assign tags to ${name}. ${locked}`);
    }
  }
  return ok({
    ...state,
    resources: state.resources.map((resource) => {
      if (!names.includes(resource.name)) return resource;
      const merged = { ...resource.tags };
      for (const tag of tags) {
        // Tag names aren't case-sensitive, so replace an existing key with different casing.
        const existing = Object.keys(merged).find((key) => key.toLowerCase() === tag.name.trim().toLowerCase());
        if (existing) delete merged[existing];
        merged[tag.name.trim()] = tag.value.trim();
      }
      return { ...resource, tags: merged };
    }),
  });
}

export const tagValue = (tags: Record<string, string>, name: string) =>
  Object.entries(tags).find(([key]) => key.toLowerCase() === name.toLowerCase())?.[1];

/** Tag keys Cost analysis can group by: only those on resources. Resource group tags aren't inherited. */
export function costTagKeys(state: CostState): string[] {
  const keys = new Map<string, string>();
  for (const resource of state.resources) {
    for (const key of Object.keys(resource.tags)) {
      if (!keys.has(key.toLowerCase())) keys.set(key.toLowerCase(), key);
    }
  }
  return [...keys.values()].sort((a, b) => a.localeCompare(b));
}

/* ---------------------------------------------------------------------- */
/* Cost analysis                                                          */
/* ---------------------------------------------------------------------- */

export function setAnalysis(state: CostState, settings: AnalysisSettings): CostResult {
  if (settings.groupBy.startsWith("tag:")) {
    const key = settings.groupBy.slice(4);
    if (!costTagKeys(state).some((item) => item.toLowerCase() === key.toLowerCase())) {
      return fail(`No costs have the tag ${key} yet. Tag resources first.`);
    }
  }
  return ok({ ...state, analysis: { ...settings } });
}

export const groupByLabel = (groupBy: GroupBy) => (groupBy === "none" ? "None" : groupBy.startsWith("tag:") ? `Tag: ${groupBy.slice(4)}` : groupBy);

function groupName(resource: AzureResource, groupBy: GroupBy, month: CostMonth): string {
  if (groupBy === "none") return "Total";
  if (groupBy === "Resource group name") return RESOURCE_GROUP;
  if (groupBy === "Service name") return resource.service;
  if (groupBy === "Resource type") return resource.resourceType;
  if (groupBy === "Resource") return resource.name;
  // Tags only label usage from when they were applied.
  const value = month === CURRENT_MONTH ? tagValue(resource.tags, groupBy.slice(4)) : undefined;
  return value === undefined ? "Untagged" : value || "(empty value)";
}

export interface CostBreakdown {
  periods: string[];
  groups: Array<{ name: string; values: number[]; total: number }>;
  totals: number[];
  total: number;
}

export function costBreakdown(state: CostState, settings: AnalysisSettings = state.analysis): CostBreakdown {
  const months = settings.range === "this-month" ? [CURRENT_MONTH] : MONTHS;
  const groupBy: GroupBy = settings.view === "service" ? "Service name" : settings.groupBy;
  const buckets: Array<{ label: string; month: CostMonth; days: number[] }> = [];
  for (const month of months) {
    const days = Array.from({ length: month.elapsed }, (_, index) => index + 1);
    if (settings.view === "daily" || (settings.view === "accumulated" && settings.range === "this-month")) {
      days.forEach((day) => buckets.push({ label: `${month.short} ${day}`, month, days: [day] }));
    } else {
      buckets.push({ label: month.label, month, days });
    }
  }
  const groups = new Map<string, number[]>();
  buckets.forEach((bucket, index) => {
    for (const resource of state.resources) {
      const name = groupName(resource, groupBy, bucket.month);
      const values = groups.get(name) ?? new Array<number>(buckets.length).fill(0);
      values[index] += bucket.days.reduce((sum, day) => sum + dailyCost(resource, bucket.month, day), 0);
      groups.set(name, values);
    }
  });
  const rows = [...groups.entries()]
    .map(([name, values]) => ({ name, values: values.map(round2), total: round2(values.reduce((a, b) => a + b, 0)) }))
    .sort((a, b) => b.total - a.total);
  const totals = buckets.map((_, index) => round2(rows.reduce((sum, row) => sum + row.values[index], 0)));
  return { periods: buckets.map((bucket) => bucket.label), groups: rows, totals, total: round2(totals.reduce((a, b) => a + b, 0)) };
}

/* ---------------------------------------------------------------------- */
/* Lab tasks                                                              */
/* ---------------------------------------------------------------------- */

export const isLabBudget = (budget: AzureBudget) => budget.resetPeriod === "Monthly" && budget.amount === LAB_BUDGET_AMOUNT;
export const labBudget = (state: CostState) => state.budgets.find(isLabBudget);

export function alertsDone(budget: AzureBudget | undefined): boolean {
  return Boolean(
    budget &&
      budget.emails.length > 0 &&
      budget.conditions.some((condition) => condition.type === "Actual" && condition.percent <= 90) &&
      budget.conditions.some((condition) => condition.type === "Forecasted"),
  );
}

export function storageLockLevels(state: CostState): LockLevel[] {
  return effectiveLocks(state, LAB_STORAGE).map((lock) => lock.level);
}

export function costLabTasks(state: CostState): LabTask[] {
  const budget = labBudget(state);
  const other = state.budgets[0];
  const alertsComplete = alertsDone(budget);
  const tagged = state.resources.filter((resource) => tagValue(resource.tags, LAB_TAG) !== undefined);
  const tagsDone = tagged.length === state.resources.length;
  const levels = storageLockLevels(state);
  const lockDone = levels.includes("CanNotDelete") && !levels.includes("ReadOnly");
  const groupKey = state.analysis.groupBy.startsWith("tag:") ? state.analysis.groupBy.slice(4) : null;
  const analysisDone = groupKey?.toLowerCase() === LAB_TAG.toLowerCase();

  let budgetHint: string | null = null;
  if (!budget && other) {
    budgetHint =
      other.resetPeriod !== "Monthly"
        ? `${dyn(other.name)} resets ${dyn(other.resetPeriod.toLowerCase())}. The team needs a Monthly budget of $50.`
        : `${dyn(other.name)} is set to ${dyn(formatUsd(other.amount))}. Set the budget amount to exactly $50.`;
  }

  let alertsHint: string | null = null;
  if (budget && !alertsComplete) {
    const types = budget.conditions.map((condition) => condition.type);
    if (budget.conditions.length === 0) {
      alertsHint = "The budget has no alert conditions. Open it and add an Actual and a Forecasted condition.";
    } else if (budget.emails.length === 0) {
      alertsHint = "Add an alert recipient email so someone hears about it.";
    } else if (!types.includes("Forecasted")) {
      alertsHint = "You only have Actual alerts. Add a Forecasted condition to hear about overspending before it happens.";
    } else {
      alertsHint = "Add an Actual condition at 90% of the budget or lower, so there's still money left when the email arrives.";
    }
  }

  let tagHint: string | null = null;
  if (!tagsDone) {
    if (tagged.length === 0 && tagValue(state.groupTags, LAB_TAG) !== undefined) {
      tagHint = "You tagged the resource group. Resource group tags aren't inherited by its resources, so tag each resource too.";
    } else if (tagged.length > 0) {
      tagHint = `${dyn(tagged.length)} of ${dyn(state.resources.length)} resources in ${dyn(RESOURCE_GROUP)} have the Project tag. Tag the rest.`;
    }
  }

  let lockHint: string | null = null;
  if (!lockDone && levels.includes("ReadOnly")) {
    lockHint =
      "A Read-only lock also blocks changes, like editing tags or settings, and even listing the storage account keys. Use a Delete lock instead.";
  }

  return [
    {
      id: "create-budget",
      title: "Create a $50 monthly budget",
      detail: `In Cost Management > Budgets, create a budget for ${SUBSCRIPTION_NAME} with a Monthly reset period and an amount of $50.`,
      done: Boolean(budget),
      hint: budgetHint,
    },
    {
      id: "budget-alerts",
      title: "Add actual and forecasted alerts",
      detail: "On Set alerts, add an Actual condition at 90% or lower and a Forecasted condition, plus an alert recipient email.",
      done: alertsComplete,
      hint: alertsHint,
    },
    {
      id: "tag-resources",
      title: "Tag every resource with Project",
      detail: `Add the tag Project (for example Project : portfolio) to every resource in ${RESOURCE_GROUP}.`,
      done: tagsDone,
      hint: tagHint,
    },
    {
      id: "resource-lock",
      title: "Protect the storage account from deletion",
      detail: `On ${LAB_STORAGE} > Locks, add a lock that stops anyone deleting it but still allows changes. Then try deleting it.`,
      done: lockDone,
      hint: lockHint,
    },
    {
      id: "cost-by-tag",
      title: "Group costs by Project in Cost analysis",
      detail: "In Cost analysis, set Group by to the Project tag.",
      done: analysisDone,
      hint: null,
    },
  ];
}

export function costProjectResources(state: CostState): ProjectResource[] {
  const budget = labBudget(state);
  const values = [...new Set(state.resources.map((resource) => tagValue(resource.tags, LAB_TAG)).filter(Boolean))];
  return [
    { label: "Budget", value: budget ? `${budget.name}: ${formatUsd(budget.amount)}, Monthly, ${SUBSCRIPTION_NAME}` : "None" },
    {
      label: "Alert conditions",
      value: budget ? `${budget.conditions.map((condition) => `${condition.type} ${condition.percent}%`).join(", ")} to ${budget.emails.length} recipient(s)` : "None",
    },
    { label: "Tags", value: `${state.resources.length} resources in ${RESOURCE_GROUP} tagged Project : ${values.join(", ") || "-"}` },
    { label: "Resource lock", value: `Delete lock on ${LAB_STORAGE}` },
    { label: "Simulated spend", value: `${formatUsd(monthToDate(state))} month to date, ${formatUsd(forecastMonth(state))} forecast` },
  ];
}
