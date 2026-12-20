import { dyn } from "../labs/guide-text";
/**
 * A pure, in-memory model of the parts of AWS Billing and Cost Management that
 * Lab 3 uses: AWS Budgets, Tag Editor, cost allocation tags and Cost Explorer.
 * Costs are simulated and deterministic: the account was opened in April 2026
 * and "today" is June 21, 2026.
 */

import type { LabTask } from "@/lib/labs/project";
import type { ProjectResource } from "@/lib/labs/types";

export const ACCOUNT_ID = "123456789012";
export const REGION = "us-east-1";
export const LAB_TAG_KEY = "Project";
export const LAB_BUDGET_AMOUNT = 50;

/* ---------------------------------------------------------------------- */
/* Simulated calendar and costs                                           */
/* ---------------------------------------------------------------------- */

export interface BillingMonth {
  id: string;
  label: string;
  short: string;
  days: number;
  /** Days with cost data. Only the current month is partial. */
  elapsed: number;
  /** Usage level relative to June, so earlier months look a little lower. */
  level: number;
}

export const MONTHS: BillingMonth[] = [
  { id: "2026-04", label: "April 2026", short: "Apr", days: 30, elapsed: 30, level: 0.86 },
  { id: "2026-05", label: "May 2026", short: "May", days: 31, elapsed: 31, level: 0.94 },
  { id: "2026-06", label: "June 2026", short: "Jun", days: 30, elapsed: 21, level: 1 },
];
export const CURRENT_MONTH = MONTHS[MONTHS.length - 1];
export const TODAY_LABEL = "June 21, 2026";

export type CostService = "EC2-Instances" | "EC2-Other" | "DynamoDB" | "S3" | "CloudWatch";

export interface CostLine {
  service: CostService;
  usageType: string;
  /** Tag Editor identifier of the resource the cost belongs to, or null for usage that can't be tagged. */
  resourceId: string | null;
  daily: number;
  /** Whether the cost moves a little from day to day. */
  variable: boolean;
}

export const COST_LINES: CostLine[] = [
  { service: "EC2-Instances", usageType: "BoxUsage:t3.small", resourceId: "i-0f3a9c2b7d18e4a61", daily: 0.0208 * 24, variable: false },
  { service: "EC2-Other", usageType: "EBS:VolumeUsage.gp3", resourceId: "vol-04b7e2d9c1a8f3e52", daily: 0.0267, variable: false },
  { service: "DynamoDB", usageType: "TimedStorage-ByteHrs", resourceId: "orders", daily: 0.52, variable: true },
  { service: "S3", usageType: "Requests-Tier1", resourceId: "team-website-assets", daily: 0.12, variable: true },
  { service: "CloudWatch", usageType: "CW:MetricMonitorUsage", resourceId: null, daily: 0.36, variable: false },
];

/** A fixed day-to-day wobble between -5% and +5%. */
const wobble = (day: number) => (((day * 37) % 11) - 5) / 100;

export function lineCost(line: CostLine, month: BillingMonth, day: number): number {
  return line.daily * month.level * (line.variable ? 1 + wobble(day) : 1);
}

const round2 = (value: number) => Math.round(value * 100) / 100;

export function monthToDate(month: BillingMonth = CURRENT_MONTH, lines: CostLine[] = COST_LINES): number {
  let total = 0;
  for (const line of lines) {
    for (let day = 1; day <= month.elapsed; day += 1) {
      total += lineCost(line, month, day);
    }
  }
  return round2(total);
}

/** Month-to-date spend plus the remaining days at the average daily rate. */
export function forecastMonth(lines: CostLine[] = COST_LINES): number {
  const remaining = CURRENT_MONTH.days - CURRENT_MONTH.elapsed;
  return round2(monthToDate(CURRENT_MONTH, lines) + remaining * lines.reduce((sum, line) => sum + line.daily, 0));
}

export const formatUsd = (value: number) =>
  `$${value.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/* ---------------------------------------------------------------------- */
/* State                                                                  */
/* ---------------------------------------------------------------------- */

export type BudgetPeriod = "Daily" | "Monthly" | "Quarterly" | "Annually";
export type ThresholdType = "PERCENTAGE" | "ABSOLUTE_VALUE";
export type AlertTrigger = "ACTUAL" | "FORECASTED";

export interface BudgetAlert {
  threshold: number;
  thresholdType: ThresholdType;
  trigger: AlertTrigger;
  emails: string[];
}

export interface Budget {
  name: string;
  period: BudgetPeriod;
  renewal: "Recurring" | "Expiring";
  startMonth: string;
  method: "Fixed";
  amount: number;
  scope: "All AWS services";
  alerts: BudgetAlert[];
  template: "Zero spend budget" | "Monthly cost budget" | null;
  createdAt: string;
}

export interface TaggableResource {
  id: string;
  arn: string;
  service: "EC2" | "S3" | "DynamoDB";
  type: "Instance" | "Volume" | "Bucket" | "Table";
  resourceType: string;
  region: string;
  tags: Record<string, string>;
}

export interface CostTagStatus {
  active: boolean;
  updatedAt: string | null;
}

export type GroupByDimension = "Service" | "Linked account" | "Region" | "Usage type" | "Tag";
export type Granularity = "Monthly" | "Daily";
export type DateRange = "last-3-months" | "month-to-date";

export interface ReportParameters {
  dateRange: DateRange;
  granularity: Granularity;
  groupBy: GroupByDimension;
  /** Only used when grouping by Tag. */
  tagKey: string | null;
}

export const DEFAULT_REPORT: ReportParameters = {
  dateRange: "last-3-months",
  granularity: "Monthly",
  groupBy: "Service",
  tagKey: null,
};

export interface BudgetsState {
  budgets: Budget[];
  resources: TaggableResource[];
  costTags: Record<string, CostTagStatus>;
  report: ReportParameters;
}

export type BudgetsResult = { ok: true; state: BudgetsState } | { ok: false; error: string };

export function createInitialBudgetsState(): BudgetsState {
  return {
    budgets: [],
    resources: [
      {
        id: "i-0f3a9c2b7d18e4a61",
        arn: `arn:aws:ec2:${REGION}:${ACCOUNT_ID}:instance/i-0f3a9c2b7d18e4a61`,
        service: "EC2",
        type: "Instance",
        resourceType: "AWS::EC2::Instance",
        region: REGION,
        tags: { Name: "web-server" },
      },
      {
        id: "vol-04b7e2d9c1a8f3e52",
        arn: `arn:aws:ec2:${REGION}:${ACCOUNT_ID}:volume/vol-04b7e2d9c1a8f3e52`,
        service: "EC2",
        type: "Volume",
        resourceType: "AWS::EC2::Volume",
        region: REGION,
        tags: { Name: "web-server-root" },
      },
      {
        id: "team-website-assets",
        arn: "arn:aws:s3:::team-website-assets",
        service: "S3",
        type: "Bucket",
        resourceType: "AWS::S3::Bucket",
        region: REGION,
        tags: {},
      },
      {
        id: "orders",
        arn: `arn:aws:dynamodb:${REGION}:${ACCOUNT_ID}:table/orders`,
        service: "DynamoDB",
        type: "Table",
        resourceType: "AWS::DynamoDB::Table",
        region: REGION,
        tags: {},
      },
    ],
    costTags: {},
    report: { ...DEFAULT_REPORT },
  };
}

const ok = (state: BudgetsState): BudgetsResult => ({ ok: true, state });
const fail = (error: string): BudgetsResult => ({ ok: false, error });

export const findBudget = (state: BudgetsState, name: string) => state.budgets.find((budget) => budget.name === name.trim());

/* ---------------------------------------------------------------------- */
/* Budgets                                                                */
/* ---------------------------------------------------------------------- */

const EMAIL_PATTERN = /^[^\s@,]+@[^\s@,]+\.[^\s@,]+$/;

/** Splits a comma-separated recipient list. */
export function parseEmails(value: string): string[] {
  return value
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

export function validateEmails(emails: string[]): string | null {
  const bad = emails.find((email) => !EMAIL_PATTERN.test(email));
  if (bad) {
    return `${bad} isn't a valid email address. Enter email addresses separated by commas.`;
  }
  if (emails.length > 10) {
    return "You can add up to 10 email recipients for each alert.";
  }
  return null;
}

export function validateBudgetName(state: BudgetsState, name: string, editing?: string): string | null {
  const value = name.trim();
  if (!value) {
    return "Budget name is required.";
  }
  if (value.length > 100) {
    return "Budget name can have up to 100 characters.";
  }
  if (/[:\\]/.test(value)) {
    return "Budget name can't contain the characters : (colon) or \\ (backslash).";
  }
  if (value !== editing && findBudget(state, value)) {
    return `A budget with the name ${value} already exists. Enter a different name.`;
  }
  return null;
}

export function parseAmount(value: string): number | null {
  const trimmed = value.trim().replace(/^\$/, "").replace(/,/g, "");
  if (!/^\d+(\.\d{1,2})?$/.test(trimmed)) {
    return null;
  }
  return Number(trimmed);
}

export function validateAmount(value: string): string | null {
  const amount = parseAmount(value);
  if (amount === null || amount <= 0) {
    return "Enter a budgeted amount greater than 0, with up to 2 decimal places.";
  }
  return null;
}

export function validateAlerts(alerts: BudgetAlert[]): string | null {
  if (alerts.length > 5) {
    return "You can add up to 5 alert thresholds to a budget.";
  }
  for (const [index, alert] of alerts.entries()) {
    const label = `Alert #${index + 1}`;
    if (!Number.isFinite(alert.threshold) || alert.threshold <= 0) {
      return `${label}: enter a threshold greater than 0.`;
    }
    if (alert.thresholdType === "PERCENTAGE" && alert.threshold > 1000) {
      return `${label}: a percentage threshold can be up to 1000%.`;
    }
    if (alert.emails.length === 0) {
      return `${label}: add at least one email recipient so someone receives the alert.`;
    }
    const emailError = validateEmails(alert.emails);
    if (emailError) {
      return `${label}: ${emailError}`;
    }
  }
  const seen = new Set<string>();
  for (const alert of alerts) {
    const key = `${alert.trigger}-${alert.thresholdType}-${alert.threshold}`;
    if (seen.has(key)) {
      return "Two alerts have the same threshold and trigger. Change or remove one of them.";
    }
    seen.add(key);
  }
  return null;
}

export interface BudgetInput {
  name: string;
  period: BudgetPeriod;
  renewal: "Recurring" | "Expiring";
  startMonth: string;
  amount: string;
  alerts: BudgetAlert[];
  template: Budget["template"];
}

export function createBudget(state: BudgetsState, input: BudgetInput, now: string): BudgetsResult {
  const error = validateBudgetName(state, input.name) ?? validateAmount(input.amount) ?? validateAlerts(input.alerts);
  if (error) {
    return fail(error);
  }
  const budget: Budget = {
    name: input.name.trim(),
    period: input.period,
    renewal: input.renewal,
    startMonth: input.startMonth,
    method: "Fixed",
    amount: parseAmount(input.amount)!,
    scope: "All AWS services",
    alerts: input.alerts.map((alert) => ({ ...alert, emails: [...alert.emails] })),
    template: input.template,
    createdAt: now,
  };
  return ok({ ...state, budgets: [...state.budgets, budget] });
}

export function updateBudget(state: BudgetsState, name: string, input: BudgetInput): BudgetsResult {
  const existing = findBudget(state, name);
  if (!existing) {
    return fail(`The budget ${name} doesn't exist.`);
  }
  const error = validateBudgetName(state, input.name, existing.name) ?? validateAmount(input.amount) ?? validateAlerts(input.alerts);
  if (error) {
    return fail(error);
  }
  const updated: Budget = {
    ...existing,
    name: input.name.trim(),
    period: input.period,
    renewal: input.renewal,
    startMonth: input.startMonth,
    amount: parseAmount(input.amount)!,
    alerts: input.alerts.map((alert) => ({ ...alert, emails: [...alert.emails] })),
  };
  return ok({ ...state, budgets: state.budgets.map((budget) => (budget.name === existing.name ? updated : budget)) });
}

export function deleteBudget(state: BudgetsState, name: string): BudgetsResult {
  if (!findBudget(state, name)) {
    return fail(`The budget ${name} doesn't exist.`);
  }
  return ok({ ...state, budgets: state.budgets.filter((budget) => budget.name !== name) });
}

/** The alerts the "Monthly cost budget" template creates. */
export function monthlyTemplateAlerts(emails: string[]): BudgetAlert[] {
  return [
    { threshold: 85, thresholdType: "PERCENTAGE", trigger: "ACTUAL", emails },
    { threshold: 100, thresholdType: "PERCENTAGE", trigger: "ACTUAL", emails },
    { threshold: 100, thresholdType: "PERCENTAGE", trigger: "FORECASTED", emails },
  ];
}

/** The zero spend template: a $1.00 budget that alerts once spend passes $0.01. */
export function zeroSpendAlerts(emails: string[]): BudgetAlert[] {
  return [{ threshold: 0.01, thresholdType: "ABSOLUTE_VALUE", trigger: "ACTUAL", emails }];
}

const pastMonthsTotal = () => MONTHS.slice(0, -1).reduce((sum, month) => sum + monthToDate(month), 0);
const dailyRate = () => COST_LINES.reduce((sum, line) => sum + line.daily, 0);

/** Actual spend for the budget's current period. */
export function amountUsed(budget: Budget): number {
  switch (budget.period) {
    case "Daily":
      return round2(COST_LINES.reduce((sum, line) => sum + lineCost(line, CURRENT_MONTH, CURRENT_MONTH.elapsed), 0));
    case "Monthly":
      return monthToDate();
    // The account opened in April 2026, so Q2 and the year so far cover the same months.
    case "Quarterly":
    case "Annually":
      return round2(pastMonthsTotal() + monthToDate());
  }
}

export function forecastedAmount(budget: Budget): number {
  switch (budget.period) {
    case "Daily":
      return round2(dailyRate());
    case "Monthly":
      return forecastMonth();
    case "Quarterly":
      return round2(pastMonthsTotal() + forecastMonth());
    case "Annually":
      return round2(pastMonthsTotal() + forecastMonth() + 6 * 30.4 * dailyRate());
  }
}

export const alertAmount = (budget: Budget, alert: BudgetAlert) =>
  alert.thresholdType === "PERCENTAGE" ? (budget.amount * alert.threshold) / 100 : alert.threshold;

export function alertExceeded(budget: Budget, alert: BudgetAlert): boolean {
  const value = alert.trigger === "ACTUAL" ? amountUsed(budget) : forecastedAmount(budget);
  return value >= alertAmount(budget, alert);
}

export function describeAlert(alert: BudgetAlert): string {
  const threshold = alert.thresholdType === "PERCENTAGE" ? `${alert.threshold}%` : formatUsd(alert.threshold);
  return `${alert.trigger === "ACTUAL" ? "Actual" : "Forecasted"} > ${threshold}`;
}

/* ---------------------------------------------------------------------- */
/* Tag Editor                                                             */
/* ---------------------------------------------------------------------- */

export const RESOURCE_TYPES = ["AWS::EC2::Instance", "AWS::EC2::Volume", "AWS::S3::Bucket", "AWS::DynamoDB::Table"];

export interface ResourceSearch {
  region: string;
  resourceType: string;
  tagKey: string;
  tagValue: string;
}

export function searchResources(state: BudgetsState, query: ResourceSearch): TaggableResource[] {
  const key = query.tagKey.trim();
  const value = query.tagValue.trim();
  return state.resources.filter(
    (resource) =>
      resource.region === query.region &&
      (query.resourceType === "all" || resource.resourceType === query.resourceType) &&
      (!key || (key in resource.tags && (!value || resource.tags[key] === value))),
  );
}

const TAG_KEY_PATTERN = /^[\p{L}\p{Z}\p{N}_.:/=+\-@]*$/u;

export function validateTags(tags: Array<{ key: string; value: string }>): string | null {
  const seen = new Set<string>();
  for (const tag of tags) {
    const key = tag.key.trim();
    if (!key) {
      return "Tag key can't be empty.";
    }
    if (key.length > 128) {
      return "Tag keys can have up to 128 characters.";
    }
    if (tag.value.length > 256) {
      return "Tag values can have up to 256 characters.";
    }
    if (key.toLowerCase().startsWith("aws:")) {
      return "Tag keys can't start with aws:. That prefix is reserved for AWS.";
    }
    if (!TAG_KEY_PATTERN.test(key) || !TAG_KEY_PATTERN.test(tag.value)) {
      return "Tags can use letters, numbers, spaces, and these characters: _ . : / = + - @";
    }
    if (seen.has(key)) {
      return `Tag keys must be unique. You entered ${key} more than once.`;
    }
    seen.add(key);
  }
  return null;
}

export interface TagChanges {
  /** Tags to add or overwrite. A null value keeps each resource's current value. */
  set: Array<{ key: string; value: string | null }>;
  remove: string[];
}

export function applyTagChanges(state: BudgetsState, ids: string[], changes: TagChanges): BudgetsResult {
  if (ids.length === 0) {
    return fail("Select at least one resource.");
  }
  const error = validateTags(changes.set.map((tag) => ({ key: tag.key, value: tag.value ?? "" })));
  if (error) {
    return fail(error);
  }
  const resources = state.resources.map((resource) => {
    if (!ids.includes(resource.id)) {
      return resource;
    }
    const tags = { ...resource.tags };
    for (const key of changes.remove) {
      delete tags[key];
    }
    for (const tag of changes.set) {
      const key = tag.key.trim();
      if (tag.value !== null) {
        tags[key] = tag.value.trim();
      }
    }
    return { ...resource, tags };
  });
  if (resources.some((resource) => Object.keys(resource.tags).length > 50)) {
    return fail("A resource can have up to 50 tags.");
  }
  return ok({ ...state, resources });
}

/* ---------------------------------------------------------------------- */
/* Cost allocation tags                                                   */
/* ---------------------------------------------------------------------- */

/** User-defined tag keys appear only after at least one resource carries them. */
export function userTagKeys(state: BudgetsState): string[] {
  return [...new Set(state.resources.flatMap((resource) => Object.keys(resource.tags)))].sort((a, b) => a.localeCompare(b));
}

export const isTagActive = (state: BudgetsState, key: string) => Boolean(state.costTags[key]?.active);

export function setCostTagsActive(state: BudgetsState, keys: string[], active: boolean, now: string): BudgetsResult {
  if (keys.length === 0) {
    return fail("Select at least one tag key.");
  }
  const known = userTagKeys(state);
  const missing = keys.find((key) => !known.includes(key));
  if (missing) {
    return fail(`The tag key ${missing} isn't on any resource yet.`);
  }
  const costTags = { ...state.costTags };
  for (const key of keys) {
    costTags[key] = { active, updatedAt: now };
  }
  // A deactivated tag can't stay in the Cost Explorer grouping.
  const report = !active && state.report.tagKey && keys.includes(state.report.tagKey) ? { ...DEFAULT_REPORT } : state.report;
  return ok({ ...state, costTags, report });
}

/* ---------------------------------------------------------------------- */
/* Cost Explorer                                                          */
/* ---------------------------------------------------------------------- */

export function setReportParameters(state: BudgetsState, params: ReportParameters): BudgetsResult {
  if (params.groupBy === "Tag") {
    if (!params.tagKey) {
      return fail("Choose a tag key to group by.");
    }
    if (!isTagActive(state, params.tagKey)) {
      return fail(`${params.tagKey} isn't an active cost allocation tag. Activate it in Cost allocation tags first.`);
    }
  }
  return ok({ ...state, report: { ...params, tagKey: params.groupBy === "Tag" ? params.tagKey : null } });
}

export interface CostReport {
  periods: string[];
  groups: Array<{ name: string; values: number[]; total: number }>;
  totals: number[];
  total: number;
}

function groupName(state: BudgetsState, line: CostLine, params: ReportParameters, month: BillingMonth): string {
  switch (params.groupBy) {
    case "Service":
      return line.service;
    case "Linked account":
      return ACCOUNT_ID;
    case "Region":
      return REGION;
    case "Usage type":
      return line.usageType;
    case "Tag": {
      const key = params.tagKey ?? "";
      const resource = state.resources.find((item) => item.id === line.resourceId);
      // Tags only label costs from the month they were activated in.
      if (month !== CURRENT_MONTH || !resource || !(key in resource.tags)) {
        return `No tag key: ${key}`;
      }
      return `${key}: ${resource.tags[key] || "(empty value)"}`;
    }
  }
}

export function costReport(state: BudgetsState, params: ReportParameters = state.report): CostReport {
  const months = params.dateRange === "month-to-date" ? [CURRENT_MONTH] : MONTHS;
  const buckets: Array<{ label: string; month: BillingMonth; days: number[] }> = [];
  for (const month of months) {
    const days = Array.from({ length: month.elapsed }, (_, index) => index + 1);
    if (params.granularity === "Monthly") {
      buckets.push({ label: month.id === CURRENT_MONTH.id ? `${month.short} 2026*` : `${month.short} 2026`, month, days });
    } else {
      for (const day of days) {
        buckets.push({ label: `${month.short} ${day}`, month, days: [day] });
      }
    }
  }
  const groups = new Map<string, number[]>();
  buckets.forEach((bucket, index) => {
    for (const line of COST_LINES) {
      const name = groupName(state, line, params, bucket.month);
      const values = groups.get(name) ?? new Array<number>(buckets.length).fill(0);
      values[index] += bucket.days.reduce((sum, day) => sum + lineCost(line, bucket.month, day), 0);
      groups.set(name, values);
    }
  });
  const rows = [...groups.entries()]
    .map(([name, values]) => {
      const rounded = values.map(round2);
      return { name, values: rounded, total: round2(values.reduce((sum, value) => sum + value, 0)) };
    })
    .sort((a, b) => b.total - a.total);
  const totals = buckets.map((_, index) => round2(rows.reduce((sum, row) => sum + row.values[index], 0)));
  return { periods: buckets.map((bucket) => bucket.label), groups: rows, totals, total: round2(totals.reduce((a, b) => a + b, 0)) };
}

/** Month-to-date cost per service, highest first. */
export function costByService(): Array<{ service: CostService; cost: number }> {
  return COST_LINES.map((line) => ({ service: line.service, cost: monthToDate(CURRENT_MONTH, [line]) })).sort((a, b) => b.cost - a.cost);
}

/* ---------------------------------------------------------------------- */
/* Lab tasks                                                              */
/* ---------------------------------------------------------------------- */

export const isLabBudget = (budget: Budget) => budget.period === "Monthly" && budget.amount === LAB_BUDGET_AMOUNT;

export function labBudget(state: BudgetsState): Budget | undefined {
  return state.budgets.find(isLabBudget);
}

const hasEmail = (alert: BudgetAlert) => alert.emails.length > 0;

/** An actual alert that fires at or before 90% of the budget. */
export function isEarlyActualAlert(budget: Budget, alert: BudgetAlert): boolean {
  return alert.trigger === "ACTUAL" && hasEmail(alert) && alertAmount(budget, alert) <= budget.amount * 0.9 + 1e-9;
}

export function budgetAlertsDone(budget: Budget | undefined): boolean {
  return Boolean(
    budget &&
      budget.alerts.some((alert) => isEarlyActualAlert(budget, alert)) &&
      budget.alerts.some((alert) => alert.trigger === "FORECASTED" && hasEmail(alert)),
  );
}

export function budgetsLabTasks(state: BudgetsState): LabTask[] {
  const budget = labBudget(state);
  const other = state.budgets[0];
  const alertsDone = budgetAlertsDone(budget);
  const tagged = state.resources.filter((resource) => LAB_TAG_KEY in resource.tags);
  const wrongCase = state.resources.some((resource) =>
    Object.keys(resource.tags).some((key) => key !== LAB_TAG_KEY && key.toLowerCase() === LAB_TAG_KEY.toLowerCase()),
  );
  const tagsDone = tagged.length === state.resources.length;
  const activeDone = isTagActive(state, LAB_TAG_KEY);
  const wrongActive = Object.entries(state.costTags).some(
    ([key, status]) => status.active && key !== LAB_TAG_KEY && key.toLowerCase() === LAB_TAG_KEY.toLowerCase(),
  );
  const reportDone = state.report.groupBy === "Tag" && state.report.tagKey === LAB_TAG_KEY && activeDone;

  let budgetHint: string | null = null;
  if (!budget && other) {
    budgetHint =
      other.template === "Zero spend budget"
        ? "A zero spend budget alerts on the first cent. The team needs a monthly cost budget of $50."
        : other.period !== "Monthly"
          ? `${dyn(other.name)} resets ${dyn(other.period.toLowerCase())}. Create a Monthly budget of $50.`
          : `${dyn(other.name)} is set to ${dyn(formatUsd(other.amount))}. The team's budget is exactly $50.00.`;
  }

  let alertsHint: string | null = null;
  if (budget && !alertsDone) {
    const actual = budget.alerts.filter((alert) => alert.trigger === "ACTUAL");
    const forecasted = budget.alerts.filter((alert) => alert.trigger === "FORECASTED");
    if (budget.alerts.length === 0) {
      alertsHint = "The budget has no alerts yet. Edit it and add an actual and a forecasted alert threshold.";
    } else if (budget.alerts.some((alert) => !hasEmail(alert))) {
      alertsHint = "Every alert needs at least one email recipient.";
    } else if (forecasted.length === 0) {
      alertsHint = "You only have actual alerts. Add a Forecasted alert so you hear about overspending before it happens.";
    } else if (actual.length === 0 || !actual.some((alert) => isEarlyActualAlert(budget, alert))) {
      alertsHint = "Add an Actual alert at 90% or lower, like 80%, so there's still budget left when the email arrives.";
    }
  }

  let tagHint: string | null = null;
  if (!tagsDone) {
    if (wrongCase) {
      tagHint = "Tag keys are case-sensitive. Use Project with a capital P, exactly as the team's tagging policy says.";
    } else if (tagged.length > 0) {
      tagHint = `${dyn(tagged.length)} of ${dyn(state.resources.length)} resources have the Project tag. Search all supported resource types and select every resource.`;
    }
  }

  return [
    {
      id: "create-budget",
      title: "Create a $50 monthly cost budget",
      detail: "In Budgets, create a monthly cost budget of $50.00 for the team's account. Spend so far this month is about $32.",
      done: Boolean(budget),
      hint: budgetHint,
    },
    {
      id: "budget-alerts",
      title: "Get warned before the budget runs out",
      detail: "The budget needs an Actual alert at 90% or lower and a Forecasted alert, each with an email recipient.",
      done: alertsDone,
      hint: alertsHint,
    },
    {
      id: "tag-resources",
      title: "Tag every resource with Project",
      detail: "In Tag Editor, find all resources in us-east-1 and add the tag key Project (for example Project = portfolio) to every one.",
      done: tagsDone,
      hint: tagHint,
    },
    {
      id: "activate-tag",
      title: "Activate Project as a cost allocation tag",
      detail: "In Cost allocation tags, activate the user-defined tag Project so billing reports can use it.",
      done: activeDone,
      hint: !activeDone && wrongActive ? "You activated a tag with different capitalization. Activate Project." : null,
    },
    {
      id: "cost-by-tag",
      title: "Group costs by Project in Cost Explorer",
      detail: "In Cost Explorer, set Group by to the Tag dimension and choose the Project tag key.",
      done: reportDone,
      hint: null,
    },
  ];
}

export function budgetsProjectResources(state: BudgetsState): ProjectResource[] {
  const budget = labBudget(state);
  const tagValues = [...new Set(state.resources.map((resource) => resource.tags[LAB_TAG_KEY]).filter(Boolean))];
  return [
    {
      label: "Budget",
      value: budget ? `${budget.name}: ${formatUsd(budget.amount)} per month, all AWS services` : "None",
    },
    { label: "Budget alerts", value: budget ? budget.alerts.map(describeAlert).join(", ") : "None" },
    { label: "Tagged resources", value: `${state.resources.length} resources tagged Project = ${tagValues.join(", ") || "-"}` },
    { label: "Cost allocation tag", value: `${LAB_TAG_KEY} (Active)` },
    {
      label: "Simulated spend",
      value: `${formatUsd(monthToDate())} month to date, ${formatUsd(forecastMonth())} forecast for ${CURRENT_MONTH.label}`,
    },
  ];
}
