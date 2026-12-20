import { dyn } from "../../labs/guide-text";
/**
 * Simulator for Lab 11 on Azure: troubleshoot a production incident with
 * Application Insights, Azure Monitor and App Service deployment slots.
 *
 * The story: checkout is failing on the web app app-checkout. Forty minutes
 * before the lab starts, a release pipeline swapped build 2.5.0 from the
 * staging slot into production. That build lowered the payment HTTP client
 * timeout from 3000 ms to 300 ms, so every payment call that takes longer
 * than 300 ms is cancelled and the checkout returns 500 with a
 * PaymentGatewayTimeoutException.
 *
 * All telemetry (requests, dependencies, exceptions, traces) is generated
 * deterministically from the production history and the simulated clock,
 * so the same state always shows the same data. "Refresh" advances the
 * clock by 10 minutes and evaluates alert rules. A small KQL interpreter
 * answers queries in Logs, workbooks and log search alerts.
 */

import type { LabTask } from "@/lib/labs/project";
import type { ProjectResource } from "@/lib/labs/types";

/* ---------------------------------------------------------------------- */
/* Constants                                                              */
/* ---------------------------------------------------------------------- */

export const SUBSCRIPTION = "Sandbox subscription";
export const SUBSCRIPTION_ID = "8f3c2a61-5d4e-4b7a-9c10-2e6f8a9b4d73";
export const RESOURCE_GROUP = "rg-checkout";
export const RESOURCE_GROUPS = [RESOURCE_GROUP, "rg-shared-dashboards"] as const;
export const REGION_LABEL = "East US";
export const APP_NAME = "app-checkout";
export const STAGING_NAME = "app-checkout-staging";
export const PLAN_NAME = "asp-checkout";
export const AI_NAME = "appi-checkout";
export const WORKSPACE_NAME = "log-checkout";
export const PAYMENTS_HOST = "payments.example.com";
export const SQL_TARGET = "sqlsrv-checkout.database.windows.net | checkoutdb";
export const LAB_WORKBOOK = "Checkout operations";
export const LAB_ACTION_GROUP = "ag-checkout-oncall";
export const LAB_ALERT = "checkout-failure-rate";
export const TIMEOUT_SETTING = "PAYMENT_TIMEOUT_MS";
export const GOOD_VERSION = "2.4.0";
export const BAD_VERSION = "2.5.0";
export const GOOD_TIMEOUT_MS = 3000;
export const BAD_TIMEOUT_MS = 300;
export const INSTRUMENTATION_KEY = "5d2f8c1a-7e4b-4a93-b6d0-91c3e8f27a45";
export const CONNECTION_STRING = `InstrumentationKey=${INSTRUMENTATION_KEY};IngestionEndpoint=https://eastus-8.in.applicationinsights.azure.com/;LiveEndpoint=https://eastus.livediagnostics.monitor.azure.com/`;
export const INSTANCES = ["RD0003FF4A21B7", "RD0003FF4A3C90"] as const;

/** Minute 0 is "now" when the lab starts. Telemetry starts 3 hours earlier. */
export const LAB_EPOCH_MS = Date.UTC(2025, 5, 12, 15, 0, 0);
export const DATA_START_MINUTE = -180;
export const SWAP_MINUTE = -40;
export const BIN_MINUTES = 5;
export const REFRESH_MINUTES = 10;
const MINUTE_MS = 60_000;

export const minuteToMs = (minute: number) => LAB_EPOCH_MS + minute * MINUTE_MS;
const two = (value: number) => String(value).padStart(2, "0");
/** "14:20 UTC" for a lab minute. */
export function formatClock(minute: number): string {
  const date = new Date(minuteToMs(minute));
  return `${two(date.getUTCHours())}:${two(date.getUTCMinutes())} UTC`;
}
/** "6/12/2025, 14:20:13 UTC" for a timestamp in ms. */
export function formatTime(ms: number): string {
  const date = new Date(ms);
  return `${date.getUTCMonth() + 1}/${date.getUTCDate()}/${date.getUTCFullYear()}, ${two(date.getUTCHours())}:${two(date.getUTCMinutes())}:${two(date.getUTCSeconds())} UTC`;
}

/* ---------------------------------------------------------------------- */
/* Deterministic randomness                                               */
/* ---------------------------------------------------------------------- */

function hashString(value: string): number {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function rng(seed: string): () => number {
  let a = hashString(seed);
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Deterministic lowercase hex string of `length` characters. */
export function hexFrom(seed: string, length: number): string {
  let out = "";
  let index = 0;
  while (out.length < length) {
    out += hashString(`${seed}:${index}`).toString(16).padStart(8, "0");
    index += 1;
  }
  return out.slice(0, length);
}

const round1 = (value: number) => Math.round(value * 10) / 10;

/* ---------------------------------------------------------------------- */
/* State                                                                  */
/* ---------------------------------------------------------------------- */

export interface AppSetting {
  name: string;
  value: string;
}

export interface Slot {
  name: string;
  version: string;
  settings: AppSetting[];
}

/** What production ran from a minute on. Telemetry is generated from this. */
export interface ProdChange {
  atMinute: number;
  version: string;
  timeoutSetting: string | null;
  reason: "seed" | "swap" | "settings";
}

export interface ActivityEntry {
  atMinute: number;
  operation: string;
  status: "Succeeded" | "Failed";
  initiatedBy: string;
  detail: string;
}

export type MetricId = "requests/count" | "requests/failed" | "requests/duration" | "exceptions/count" | "dependencies/failed";
export type Aggregation = "Count" | "Sum" | "Average" | "Max" | "Min";

export const METRICS: Array<{ id: MetricId; label: string; aggregations: Aggregation[]; unit: string; description: string }> = [
  { id: "requests/count", label: "Server requests", aggregations: ["Count", "Sum"], unit: "", description: "Requests the app received" },
  { id: "requests/failed", label: "Failed requests", aggregations: ["Count", "Sum"], unit: "", description: "Requests marked as failed (HTTP 4xx and 5xx)" },
  { id: "requests/duration", label: "Server response time", aggregations: ["Average", "Max", "Min"], unit: " ms", description: "Time to process a request" },
  { id: "exceptions/count", label: "Exceptions", aggregations: ["Count", "Sum"], unit: "", description: "Exceptions the app reported" },
  { id: "dependencies/failed", label: "Dependency failures", aggregations: ["Count", "Sum"], unit: "", description: "Failed calls to HTTP and SQL dependencies" },
];
export const metricInfo = (id: MetricId) => METRICS.find((item) => item.id === id)!;

export type WorkbookItem =
  | { kind: "text"; id: string; markdown: string }
  | { kind: "metric"; id: string; title: string; metric: MetricId; aggregation: Aggregation; visualization: "line" | "bar" }
  | { kind: "query"; id: string; title: string; query: string; visualization: "timechart" | "barchart" | "table" };

export interface Workbook {
  id: string;
  title: string;
  resourceGroup: string;
  items: WorkbookItem[];
  savedAtMinute: number;
}

export interface EmailNotification {
  name: string;
  email: string;
}

export interface ActionGroup {
  name: string;
  displayName: string;
  resourceGroup: string;
  notifications: EmailNotification[];
}

export type Operator = "GreaterThan" | "GreaterThanOrEqual" | "LessThan" | "LessThanOrEqual";
export const OPERATORS: Array<{ value: Operator; label: string; symbol: string }> = [
  { value: "GreaterThan", label: "Greater than", symbol: ">" },
  { value: "GreaterThanOrEqual", label: "Greater than or equal to", symbol: ">=" },
  { value: "LessThan", label: "Less than", symbol: "<" },
  { value: "LessThanOrEqual", label: "Less than or equal to", symbol: "<=" },
];
export type Sensitivity = "High" | "Medium" | "Low";
export type LogAggregation = "Average" | "Maximum" | "Minimum" | "Total" | "Count";

export type AlertCondition =
  | {
      kind: "metric";
      metric: MetricId;
      thresholdType: "static" | "dynamic";
      aggregation: Aggregation;
      operator: Operator;
      threshold: number;
      sensitivity: Sensitivity;
    }
  | { kind: "log"; query: string; measure: string; aggregation: LogAggregation; operator: Operator; threshold: number };

export const SEVERITIES = [
  { value: 0, label: "0 - Critical" },
  { value: 1, label: "1 - Error" },
  { value: 2, label: "2 - Warning" },
  { value: 3, label: "3 - Informational" },
  { value: 4, label: "4 - Verbose" },
] as const;
export const FREQUENCIES = [1, 5, 10, 15, 30, 60] as const;
export const LOOKBACKS = [5, 10, 15, 30, 60] as const;

export interface AlertRule {
  name: string;
  description: string;
  scope: string;
  resourceGroup: string;
  condition: AlertCondition;
  frequency: number;
  lookback: number;
  actionGroups: string[];
  severity: number;
  enabled: boolean;
  autoResolve: boolean;
  createdAtMinute: number;
}

export interface AlertInstance {
  id: string;
  rule: string;
  severity: number;
  firedAt: number;
  firedValue: number;
  resolvedAt: number | null;
  resolvedValue: number | null;
  notified: string[];
}

export interface QueryRecord {
  query: string;
  ok: boolean;
  tables: string[];
  by: string[];
  rowCount: number;
  foundPayment: boolean;
  failureFilter: boolean;
}

export interface TransactionVisit {
  operationId: string;
  name: string;
  resultCode: string;
  failedPayment: boolean;
}

export interface IncidentState {
  clock: number;
  production: Slot;
  staging: Slot;
  history: ProdChange[];
  activity: ActivityEntry[];
  workbooks: Workbook[];
  actionGroups: ActionGroup[];
  rules: AlertRule[];
  alerts: AlertInstance[];
  queries: QueryRecord[];
  mapViewed: boolean;
  transactions: TransactionVisit[];
  resolvedSeen: boolean;
  counter: number;
}

export type SimResult = { ok: true; state: IncidentState } | { ok: false; error: string };
const fail = (error: string): SimResult => ({ ok: false, error });

function baseSettings(): AppSetting[] {
  return [
    { name: "APPLICATIONINSIGHTS_CONNECTION_STRING", value: CONNECTION_STRING },
    { name: "ApplicationInsightsAgent_EXTENSION_VERSION", value: "~3" },
    { name: "PAYMENTS_BASE_URL", value: `https://${PAYMENTS_HOST}` },
    { name: "SQL_DATABASE", value: "checkoutdb" },
  ];
}

export function createInitialIncidentState(): IncidentState {
  return {
    clock: 0,
    production: { name: APP_NAME, version: BAD_VERSION, settings: baseSettings() },
    staging: { name: STAGING_NAME, version: GOOD_VERSION, settings: baseSettings() },
    history: [
      { atMinute: -100_000, version: GOOD_VERSION, timeoutSetting: null, reason: "seed" },
      { atMinute: SWAP_MINUTE, version: BAD_VERSION, timeoutSetting: null, reason: "swap" },
    ],
    activity: [
      {
        atMinute: -55,
        operation: "Deploy web app (staging slot)",
        status: "Succeeded",
        initiatedBy: "release-pipeline (service principal)",
        detail: `Deployed build ${BAD_VERSION} to ${STAGING_NAME}.`,
      },
      {
        atMinute: SWAP_MINUTE,
        operation: "Swap Web App Slots",
        status: "Succeeded",
        initiatedBy: "release-pipeline (service principal)",
        detail: `Swapped ${STAGING_NAME} (${BAD_VERSION}) into production. Production's previous build ${GOOD_VERSION} is now in ${STAGING_NAME}.`,
      },
    ],
    workbooks: [],
    actionGroups: [],
    rules: [],
    alerts: [],
    queries: [],
    mapViewed: false,
    transactions: [],
    resolvedSeen: false,
    counter: 1,
  };
}

const settingValue = (slot: Slot, name: string) => slot.settings.find((item) => item.name === name)?.value ?? null;

/** The payment client timeout a build uses: the app setting when valid, else the build's default. */
export function timeoutFor(version: string, setting: string | null): number {
  if (setting !== null && /^\d+$/.test(setting.trim()) && Number(setting.trim()) > 0) {
    return Number(setting.trim());
  }
  return version === BAD_VERSION ? BAD_TIMEOUT_MS : GOOD_TIMEOUT_MS;
}

export const slotTimeout = (slot: Slot) => timeoutFor(slot.version, settingValue(slot, TIMEOUT_SETTING));
export const productionTimeout = (state: IncidentState) => slotTimeout(state.production);

function configAt(history: ProdChange[], minute: number): ProdChange {
  let current = history[0];
  for (const entry of history) {
    if (entry.atMinute <= minute) {
      current = entry;
    }
  }
  return current;
}

/* ---------------------------------------------------------------------- */
/* KQL values                                                             */
/* ---------------------------------------------------------------------- */

export interface KqlDate {
  kind: "datetime";
  ms: number;
}
export interface KqlSpan {
  kind: "timespan";
  ms: number;
}
export type KqlValue = string | number | boolean | null | KqlDate | KqlSpan;
export type Row = Record<string, KqlValue>;

const dt = (ms: number): KqlDate => ({ kind: "datetime", ms });
const span = (ms: number): KqlSpan => ({ kind: "timespan", ms });
const isDate = (value: KqlValue): value is KqlDate => typeof value === "object" && value !== null && value.kind === "datetime";
const isSpan = (value: KqlValue): value is KqlSpan => typeof value === "object" && value !== null && value.kind === "timespan";

function formatSpan(ms: number): string {
  const sign = ms < 0 ? "-" : "";
  const abs = Math.abs(ms);
  const days = Math.floor(abs / 86_400_000);
  const hours = Math.floor((abs % 86_400_000) / 3_600_000);
  const minutes = Math.floor((abs % 3_600_000) / 60_000);
  const seconds = Math.floor((abs % 60_000) / 1000);
  const fraction = abs % 1000;
  const base = `${days ? `${days}.` : ""}${two(hours)}:${two(minutes)}:${two(seconds)}`;
  return `${sign}${base}${fraction ? `.${String(fraction).padStart(3, "0")}` : ""}`;
}

/** How a value shows in a results grid. */
export function formatValue(value: KqlValue): string {
  if (value === null) {
    return "";
  }
  if (isDate(value)) {
    return new Date(value.ms).toISOString();
  }
  if (isSpan(value)) {
    return formatSpan(value.ms);
  }
  if (typeof value === "number") {
    return Number.isInteger(value) ? String(value) : String(Number(value.toFixed(4)));
  }
  return String(value);
}

/* ---------------------------------------------------------------------- */
/* Telemetry                                                              */
/* ---------------------------------------------------------------------- */

export interface BinStat {
  minute: number;
  requests: number;
  failed: number;
  durations: number[];
  exceptions: number;
  depFailed: number;
}

export interface Telemetry {
  clock: number;
  requests: Row[];
  dependencies: Row[];
  exceptions: Row[];
  traces: Row[];
  bins: BinStat[];
}

const PAYMENT_EXCEPTION = "Checkout.Payments.PaymentGatewayTimeoutException";
const SQL_EXCEPTION = "Microsoft.Data.SqlClient.SqlException";

function generateTelemetry(history: ProdChange[], clock: number): Telemetry {
  const requests: Row[] = [];
  const dependencies: Row[] = [];
  const exceptions: Row[] = [];
  const traces: Row[] = [];
  const bins: BinStat[] = [];

  // Startup traces whenever production's build or timeout changed.
  let previousTimeout: number | null = null;
  let previousVersion: string | null = null;
  for (const entry of history) {
    const timeout = timeoutFor(entry.version, entry.timeoutSetting);
    const changed = entry.version !== previousVersion || timeout !== previousTimeout;
    previousTimeout = timeout;
    previousVersion = entry.version;
    if (!changed || entry.atMinute < DATA_START_MINUTE || entry.atMinute >= clock) {
      continue;
    }
    const at = minuteToMs(entry.atMinute) + 1500;
    const source =
      entry.timeoutSetting !== null && timeoutFor(entry.version, entry.timeoutSetting) === Number(entry.timeoutSetting.trim())
        ? `from app setting ${TIMEOUT_SETTING}`
        : `built-in default for ${entry.version}; ${TIMEOUT_SETTING} is not set`;
    INSTANCES.forEach((instance, index) => {
      const base = {
        operation_Id: "",
        operation_Name: "",
        cloud_RoleName: APP_NAME,
        cloud_RoleInstance: instance,
        application_Version: entry.version,
        itemType: "trace",
      };
      traces.push({ ...base, timestamp: dt(at + index * 400), message: `Application started. Version ${entry.version}.`, severityLevel: 1 });
      traces.push({ ...base, timestamp: dt(at + index * 400 + 120), message: `PaymentClient timeout is ${timeout} ms (${source}).`, severityLevel: 1 });
    });
  }

  for (let minute = DATA_START_MINUTE; minute < clock; minute += BIN_MINUTES) {
    const config = configAt(history, minute);
    const version = config.version;
    const timeout = timeoutFor(config.version, config.timeoutSetting);
    const binRandom = rng(`bin:${minute}`);
    const count = 20 + Math.floor(binRandom() * 9);
    const bin: BinStat = { minute, requests: 0, failed: 0, durations: [], exceptions: 0, depFailed: 0 };
    const planned = Array.from({ length: count }, (_, index) => {
      const random = rng(`req:${minute}:${index}`);
      return { index, draws: Array.from({ length: 9 }, () => random()) };
    }).sort((a, b) => a.draws[0] - b.draws[0]);

    for (const { index, draws } of planned) {
      const [offset, pick, instancePick, sqlPick, workPick, latencyPick, extraPick, notFoundPick, deadlockPick] = draws;
      const at = minuteToMs(minute) + Math.floor(offset * 300_000);
      const instance = instancePick < 0.5 ? INSTANCES[0] : INSTANCES[1];
      const operationId = hexFrom(`op:${minute}:${index}`, 32);
      const requestId = hexFrom(`rq:${minute}:${index}`, 16);
      const common = { operation_Id: operationId, cloud_RoleName: APP_NAME, cloud_RoleInstance: instance, application_Version: version };
      const sqlDuration = round1(4 + sqlPick * 18);
      let name: string;
      let path: string;
      let resultCode = "200";
      let success = true;
      let duration: number;
      let sqlFailed = false;
      let sqlText = "SELECT Id, Name, Price FROM Products";
      let payment: { duration: number; failed: boolean } | null = null;

      if (pick < 0.38) {
        name = "GET /api/products";
        path = "/api/products";
        duration = round1(sqlDuration + 20 + workPick * 50);
      } else if (pick < 0.6) {
        name = "GET /api/cart";
        path = "/api/cart";
        sqlText = "SELECT * FROM CartItems WHERE CartId = @cartId";
        sqlFailed = deadlockPick < 0.015;
        duration = round1(sqlDuration + 15 + workPick * 45);
        if (sqlFailed) {
          resultCode = "500";
          success = false;
        }
      } else if (pick < 0.96) {
        name = "POST /api/checkout";
        path = "/api/checkout";
        sqlText = "INSERT INTO Orders (Id, CartId, Total) VALUES (@id, @cartId, @total)";
        const latency = round1(120 + Math.pow(latencyPick, 3) * 2300);
        const failed = latency > timeout;
        payment = { duration: failed ? round1(timeout + extraPick * 3) : latency, failed };
        duration = round1(sqlDuration + payment.duration + 15 + workPick * 12);
        if (failed) {
          resultCode = "500";
          success = false;
        }
      } else {
        name = "GET /api/products/{id}";
        const productId = 1000 + Math.floor(workPick * 900);
        path = `/api/products/${productId}`;
        sqlText = "SELECT Id, Name, Price FROM Products WHERE Id = @id";
        duration = round1(sqlDuration + 12 + workPick * 20);
        if (notFoundPick < 0.5) {
          resultCode = "404";
          success = false;
        }
      }

      const bucket = duration < 250 ? "<250ms" : duration < 500 ? "250ms-500ms" : duration < 1000 ? "500ms-1sec" : duration < 3000 ? "1sec-3sec" : "3sec-7sec";
      requests.push({
        timestamp: dt(at),
        id: requestId,
        name,
        url: `https://${APP_NAME}.azurewebsites.net${path}`,
        resultCode,
        success,
        duration,
        performanceBucket: bucket,
        operation_Name: name,
        ...common,
        itemType: "request",
      });
      bin.requests += 1;
      bin.durations.push(duration);
      if (!success) {
        bin.failed += 1;
      }

      dependencies.push({
        timestamp: dt(at + 2),
        id: hexFrom(`sql:${minute}:${index}`, 16),
        target: SQL_TARGET,
        type: "SQL",
        name: SQL_TARGET,
        data: sqlText,
        resultCode: sqlFailed ? "1205" : "0",
        success: !sqlFailed,
        duration: sqlDuration,
        operation_ParentId: requestId,
        operation_Name: name,
        ...common,
        itemType: "dependency",
      });
      if (sqlFailed) {
        bin.depFailed += 1;
        bin.exceptions += 1;
        exceptions.push({
          timestamp: dt(at + 2 + Math.round(sqlDuration)),
          problemId: `${SQL_EXCEPTION} at Checkout.Data.CartRepository.GetCartAsync`,
          type: SQL_EXCEPTION,
          outerType: SQL_EXCEPTION,
          outerMessage:
            "Transaction (Process ID 61) was deadlocked on lock resources with another process and has been chosen as the deadlock victim. Rerun the transaction.",
          innermostType: SQL_EXCEPTION,
          innermostMessage: "Transaction (Process ID 61) was deadlocked on lock resources with another process.",
          method: "Checkout.Data.CartRepository.GetCartAsync",
          severityLevel: 3,
          operation_Name: name,
          ...common,
          itemType: "exception",
        });
      }

      if (payment) {
        const start = at + 4 + Math.round(sqlDuration);
        dependencies.push({
          timestamp: dt(start),
          id: hexFrom(`pay:${minute}:${index}`, 16),
          target: PAYMENTS_HOST,
          type: "HTTP",
          name: "POST /charge",
          data: `https://${PAYMENTS_HOST}/charge`,
          resultCode: payment.failed ? "Canceled" : "200",
          success: !payment.failed,
          duration: payment.duration,
          operation_ParentId: requestId,
          operation_Name: name,
          ...common,
          itemType: "dependency",
        });
        const orderId = `ord-${hexFrom(`order:${minute}:${index}`, 6)}`;
        if (payment.failed) {
          bin.depFailed += 1;
          bin.exceptions += 1;
          const end = start + Math.round(payment.duration);
          exceptions.push({
            timestamp: dt(end + 1),
            problemId: `${PAYMENT_EXCEPTION} at Checkout.Payments.PaymentClient.ChargeAsync`,
            type: PAYMENT_EXCEPTION,
            outerType: PAYMENT_EXCEPTION,
            outerMessage: `The payment gateway did not respond within ${timeout} ms.`,
            innermostType: "System.Threading.Tasks.TaskCanceledException",
            innermostMessage: `The request was canceled due to the configured HttpClient.Timeout of ${timeout / 1000} seconds elapsing.`,
            method: "Checkout.Payments.PaymentClient.ChargeAsync",
            severityLevel: 3,
            operation_Name: name,
            ...common,
            itemType: "exception",
          });
          traces.push({
            timestamp: dt(end + 2),
            message: `Payment charge for order ${orderId} timed out after ${timeout} ms.`,
            severityLevel: 2,
            operation_Name: name,
            ...common,
            itemType: "trace",
          });
        } else {
          traces.push({
            timestamp: dt(start + Math.round(payment.duration) + 2),
            message: `Order ${orderId} placed. Payment authorized in ${Math.round(payment.duration)} ms.`,
            severityLevel: 1,
            operation_Name: name,
            ...common,
            itemType: "trace",
          });
        }
      }
    }
    bins.push(bin);
  }

  const byTime = (a: Row, b: Row) => (a.timestamp as KqlDate).ms - (b.timestamp as KqlDate).ms;
  return {
    clock,
    requests,
    dependencies: dependencies.sort(byTime),
    exceptions: exceptions.sort(byTime),
    traces: traces.sort(byTime),
    bins,
  };
}

const telemetryCache = new Map<string, Telemetry>();

/** The telemetry for a state. Cached, because it only depends on the history and the clock. */
export function telemetryFor(state: Pick<IncidentState, "history" | "clock">): Telemetry {
  const key = `${state.clock}|${state.history.map((item) => `${item.atMinute}:${item.version}:${item.timeoutSetting}`).join(",")}`;
  const cached = telemetryCache.get(key);
  if (cached) {
    return cached;
  }
  const telemetry = generateTelemetry(state.history, state.clock);
  if (telemetryCache.size > 12) {
    telemetryCache.delete(telemetryCache.keys().next().value!);
  }
  telemetryCache.set(key, telemetry);
  return telemetry;
}

const percentile = (values: number[], p: number) => {
  if (values.length === 0) {
    return 0;
  }
  const sorted = [...values].sort((a, b) => a - b);
  const rank = Math.max(0, Math.ceil((p / 100) * sorted.length) - 1);
  return sorted[rank];
};

export function binsBetween(telemetry: Telemetry, fromMinute: number, toMinute: number): BinStat[] {
  return telemetry.bins.filter((bin) => bin.minute >= fromMinute && bin.minute < toMinute);
}

/** One value per 5-minute bin for a metric chart. */
export function metricSeries(telemetry: Telemetry, metric: MetricId, aggregation: Aggregation, fromMinute: number, toMinute: number) {
  const bins = binsBetween(telemetry, fromMinute, toMinute);
  const points = bins.map((bin) => {
    switch (metric) {
      case "requests/count":
        return bin.requests;
      case "requests/failed":
        return bin.failed;
      case "exceptions/count":
        return bin.exceptions;
      case "dependencies/failed":
        return bin.depFailed;
      case "requests/duration": {
        if (bin.durations.length === 0) {
          return 0;
        }
        if (aggregation === "Max") {
          return Math.round(Math.max(...bin.durations));
        }
        if (aggregation === "Min") {
          return Math.round(Math.min(...bin.durations));
        }
        return Math.round(bin.durations.reduce((sum, value) => sum + value, 0) / bin.durations.length);
      }
    }
  });
  return { minutes: bins.map((bin) => bin.minute), points };
}

/** Failure rate in percent over a window. */
export function failureRate(telemetry: Telemetry, fromMinute: number, toMinute: number): number {
  const bins = binsBetween(telemetry, fromMinute, toMinute);
  const total = bins.reduce((sum, bin) => sum + bin.requests, 0);
  const failed = bins.reduce((sum, bin) => sum + bin.failed, 0);
  return total === 0 ? 0 : (100 * failed) / total;
}

const rowMinute = (row: Row) => ((row.timestamp as KqlDate).ms - LAB_EPOCH_MS) / MINUTE_MS;
export const rowsBetween = (rows: Row[], fromMinute: number, toMinute: number) =>
  rows.filter((row) => {
    const minute = rowMinute(row);
    return minute >= fromMinute && minute < toMinute;
  });

export interface Operation {
  request: Row;
  dependencies: Row[];
  exceptions: Row[];
  traces: Row[];
}

export function findOperation(telemetry: Telemetry, operationId: string): Operation | null {
  const request = telemetry.requests.find((row) => row.operation_Id === operationId);
  if (!request) {
    return null;
  }
  const match = (row: Row) => row.operation_Id === operationId;
  return {
    request,
    dependencies: telemetry.dependencies.filter(match),
    exceptions: telemetry.exceptions.filter(match),
    traces: telemetry.traces.filter(match),
  };
}

export interface MapStats {
  requests: number;
  failedPct: number;
  avgMs: number;
  edges: Array<{ target: string; type: string; label: string; calls: number; failed: number; failedPct: number; avgMs: number }>;
}

export function mapStats(telemetry: Telemetry, fromMinute: number, toMinute: number): MapStats {
  const requests = rowsBetween(telemetry.requests, fromMinute, toMinute);
  const failed = requests.filter((row) => row.success === false).length;
  const avg = (rows: Row[]) => (rows.length ? rows.reduce((sum, row) => sum + (row.duration as number), 0) / rows.length : 0);
  const deps = rowsBetween(telemetry.dependencies, fromMinute, toMinute);
  const edges = [
    { target: PAYMENTS_HOST, type: "HTTP", label: PAYMENTS_HOST },
    { target: SQL_TARGET, type: "SQL", label: "checkoutdb" },
  ].map((edge) => {
    const calls = deps.filter((row) => row.target === edge.target);
    const failedCalls = calls.filter((row) => row.success === false).length;
    return {
      ...edge,
      calls: calls.length,
      failed: failedCalls,
      failedPct: calls.length ? (100 * failedCalls) / calls.length : 0,
      avgMs: Math.round(avg(calls)),
    };
  });
  return {
    requests: requests.length,
    failedPct: requests.length ? (100 * failed) / requests.length : 0,
    avgMs: Math.round(avg(requests)),
    edges,
  };
}

/** Operation, dependency and exception breakdowns for the Failures and Performance pages. */
export function operationSummary(telemetry: Telemetry, fromMinute: number, toMinute: number) {
  const requests = rowsBetween(telemetry.requests, fromMinute, toMinute);
  const names = [...new Set(requests.map((row) => row.name as string))].sort();
  const operations = names.map((name) => {
    const rows = requests.filter((row) => row.name === name);
    const durations = rows.map((row) => row.duration as number);
    return {
      name,
      count: rows.length,
      failed: rows.filter((row) => row.success === false).length,
      avgMs: Math.round(durations.reduce((sum, value) => sum + value, 0) / Math.max(rows.length, 1)),
      p50Ms: Math.round(percentile(durations, 50)),
      p95Ms: Math.round(percentile(durations, 95)),
    };
  });
  const deps = rowsBetween(telemetry.dependencies, fromMinute, toMinute);
  const dependencies = [PAYMENTS_HOST, SQL_TARGET].map((target) => {
    const rows = deps.filter((row) => row.target === target);
    return {
      target,
      name: target === PAYMENTS_HOST ? "POST /charge" : "checkoutdb",
      type: target === PAYMENTS_HOST ? "HTTP" : "SQL",
      count: rows.length,
      failed: rows.filter((row) => row.success === false).length,
      avgMs: Math.round(rows.reduce((sum, row) => sum + (row.duration as number), 0) / Math.max(rows.length, 1)),
    };
  });
  const errors = rowsBetween(telemetry.exceptions, fromMinute, toMinute);
  const types = [...new Set(errors.map((row) => row.type as string))];
  const exceptionTypes = types
    .map((type) => ({ type, count: errors.filter((row) => row.type === type).length }))
    .sort((a, b) => b.count - a.count);
  return { operations, dependencies, exceptionTypes };
}

export type SearchEventType = "request" | "dependency" | "exception" | "trace";
export interface SearchFilter {
  rangeMinutes: number;
  types: SearchEventType[];
  resultCode: string;
  operationName: string;
  text: string;
}
export const defaultSearchFilter = (): SearchFilter => ({
  rangeMinutes: 60,
  types: ["request", "dependency", "exception", "trace"],
  resultCode: "",
  operationName: "",
  text: "",
});

/** Transaction search: newest first, at most `limit` items. */
export function searchTelemetry(telemetry: Telemetry, filter: SearchFilter, limit = 50): Row[] {
  const from = telemetry.clock - filter.rangeMinutes;
  const pools: Array<[SearchEventType, Row[]]> = [
    ["request", telemetry.requests],
    ["dependency", telemetry.dependencies],
    ["exception", telemetry.exceptions],
    ["trace", telemetry.traces],
  ];
  const text = filter.text.trim().toLowerCase();
  const rows = pools
    .filter(([type]) => filter.types.includes(type))
    .flatMap(([, pool]) => rowsBetween(pool, from, telemetry.clock))
    .filter((row) => !filter.resultCode || row.resultCode === filter.resultCode)
    .filter((row) => !filter.operationName || row.operation_Name === filter.operationName)
    .filter(
      (row) =>
        !text ||
        Object.values(row).some((value) => typeof value === "string" && value.toLowerCase().includes(text)),
    )
    .filter((row) => row.operation_Id !== "");
  return rows.sort((a, b) => (b.timestamp as KqlDate).ms - (a.timestamp as KqlDate).ms).slice(0, limit);
}

/* ---------------------------------------------------------------------- */
/* KQL interpreter                                                        */
/* ---------------------------------------------------------------------- */

class KqlError extends Error {}

type Token = { t: "id" | "num" | "str" | "span" | "op" | "eof"; v: string; n: number; pos: number };

const SPAN_UNITS: Record<string, number> = {
  ms: 1,
  s: 1000,
  sec: 1000,
  m: 60_000,
  min: 60_000,
  h: 3_600_000,
  hr: 3_600_000,
  d: 86_400_000,
};

function tokenize(text: string): Token[] {
  const tokens: Token[] = [];
  let index = 0;
  const twoChar = ["==", "!=", "=~", "!~", "<=", ">="];
  while (index < text.length) {
    const char = text[index];
    if (/\s/.test(char)) {
      index += 1;
      continue;
    }
    if (char === "/" && text[index + 1] === "/") {
      while (index < text.length && text[index] !== "\n") {
        index += 1;
      }
      continue;
    }
    const start = index;
    if (/[A-Za-z_$]/.test(char)) {
      while (index < text.length && /[A-Za-z0-9_$]/.test(text[index])) {
        index += 1;
      }
      tokens.push({ t: "id", v: text.slice(start, index), n: 0, pos: start });
      continue;
    }
    if (/[0-9]/.test(char) || (char === "." && /[0-9]/.test(text[index + 1] ?? ""))) {
      while (index < text.length && /[0-9.]/.test(text[index])) {
        index += 1;
      }
      const number = Number(text.slice(start, index));
      const unitMatch = /^(ms|min|sec|hr|s|m|h|d)(?![A-Za-z0-9_])/.exec(text.slice(index));
      if (unitMatch) {
        index += unitMatch[1].length;
        tokens.push({ t: "span", v: text.slice(start, index), n: number * SPAN_UNITS[unitMatch[1]], pos: start });
      } else {
        if (Number.isNaN(number)) {
          throw new KqlError(`'${text.slice(start, index)}' isn't a valid number.`);
        }
        tokens.push({ t: "num", v: text.slice(start, index), n: number, pos: start });
      }
      continue;
    }
    if (char === '"' || char === "'") {
      index += 1;
      let value = "";
      while (index < text.length && text[index] !== char) {
        if (text[index] === "\\" && index + 1 < text.length) {
          index += 1;
        }
        value += text[index];
        index += 1;
      }
      if (index >= text.length) {
        throw new KqlError("A string literal isn't closed. Check that every quote has a matching closing quote.");
      }
      index += 1;
      tokens.push({ t: "str", v: value, n: 0, pos: start });
      continue;
    }
    const pair = text.slice(index, index + 2);
    if (twoChar.includes(pair)) {
      tokens.push({ t: "op", v: pair, n: 0, pos: start });
      index += 2;
      continue;
    }
    if ("|,()=<>+-*/%!.".includes(char)) {
      tokens.push({ t: "op", v: char, n: 0, pos: start });
      index += 1;
      continue;
    }
    throw new KqlError(`Unexpected character '${char}' at position ${index + 1}.`);
  }
  tokens.push({ t: "eof", v: "", n: 0, pos: text.length });
  return tokens;
}

type Expr =
  | { k: "lit"; value: KqlValue }
  | { k: "col"; name: string }
  | { k: "call"; name: string; args: Expr[] }
  | { k: "bin"; op: string; left: Expr; right: Expr }
  | { k: "neg"; expr: Expr }
  | { k: "in"; expr: Expr; list: Expr[]; negate: boolean };

interface NamedExpr {
  name: string | null;
  expr: Expr;
}

type Stage =
  | { op: "where"; expr: Expr }
  | { op: "summarize"; aggs: NamedExpr[]; by: NamedExpr[] }
  | { op: "project"; items: NamedExpr[] }
  | { op: "extend"; items: NamedExpr[] }
  | { op: "order"; keys: Array<{ expr: Expr; desc: boolean }> }
  | { op: "take"; count: number }
  | { op: "top"; count: number; expr: Expr; desc: boolean }
  | { op: "count" }
  | { op: "distinct"; columns: string[] }
  | { op: "join"; kind: "inner" | "innerunique" | "leftouter"; right: Pipeline; on: string[] }
  | { op: "render"; chart: string };

interface Pipeline {
  table: string;
  stages: Stage[];
}

export const KQL_TABLES = ["requests", "dependencies", "exceptions", "traces"] as const;
export type KqlTable = (typeof KQL_TABLES)[number];
const WORKSPACE_TABLES: Record<string, KqlTable> = {
  apprequests: "requests",
  appdependencies: "dependencies",
  appexceptions: "exceptions",
  apptraces: "traces",
};
const AGGREGATES = ["count", "countif", "sum", "sumif", "avg", "avgif", "min", "max", "dcount", "percentile", "any", "make_set"];
const SCALARS = ["ago", "now", "bin", "floor", "tostring", "toint", "tolong", "todouble", "toreal", "round", "isempty", "isnotempty", "iff", "iif", "tolower", "toupper", "strcat", "not", "strlen"];
const SUPPORTED_OPERATORS = "where, summarize, project, extend, order by, sort by, top, take, limit, count, distinct, join and render";

class Parser {
  private index = 0;
  constructor(private readonly tokens: Token[]) {}

  private peek(offset = 0): Token {
    return this.tokens[Math.min(this.index + offset, this.tokens.length - 1)];
  }
  private next(): Token {
    const token = this.peek();
    this.index += 1;
    return token;
  }
  private isOp(value: string) {
    const token = this.peek();
    return token.t === "op" && token.v === value;
  }
  private isWord(value: string, offset = 0) {
    const token = this.peek(offset);
    return token.t === "id" && token.v.toLowerCase() === value;
  }
  private expectOp(value: string, context: string) {
    if (!this.isOp(value)) {
      throw new KqlError(`Syntax error: expected '${value}' ${context}, found ${this.describe(this.peek())}.`);
    }
    this.next();
  }
  private describe(token: Token) {
    return token.t === "eof" ? "the end of the query" : `'${token.t === "str" ? `"${token.v}"` : token.v}'`;
  }

  parseQuery(): Pipeline {
    const pipeline = this.parsePipeline();
    if (this.peek().t !== "eof") {
      throw new KqlError(`Syntax error: expected '|' before ${this.describe(this.peek())}. Each operator starts with a pipe, like "| where ...".`);
    }
    return pipeline;
  }

  private parsePipeline(): Pipeline {
    const first = this.peek();
    if (first.t !== "id") {
      throw new KqlError("A query starts with a table name, like requests or exceptions.");
    }
    const word = first.v.toLowerCase();
    if (word === "let" || word === "union" || word === "search") {
      throw new KqlError(`'${first.v}' isn't supported in this simulator. Start the query with a table name: ${KQL_TABLES.join(", ")}.`);
    }
    if (["where", "summarize", "project", "extend", "order", "sort", "take", "limit", "top", "count", "render"].includes(word)) {
      throw new KqlError(`A query starts with a table name, like requests or exceptions, then "| ${first.v} ...".`);
    }
    this.next();
    const stages: Stage[] = [];
    while (this.isOp("|")) {
      this.next();
      stages.push(this.parseStage());
    }
    return { table: first.v, stages };
  }

  private parseStage(): Stage {
    const token = this.next();
    if (token.t !== "id") {
      throw new KqlError(`Syntax error: expected an operator name after '|', found ${this.describe(token)}.`);
    }
    const word = token.v.toLowerCase();
    switch (word) {
      case "where":
      case "filter":
        return { op: "where", expr: this.parseExpr() };
      case "summarize": {
        const aggs = this.parseNamedList(() => this.isWord("by"));
        let by: NamedExpr[] = [];
        if (this.isWord("by")) {
          this.next();
          by = this.parseNamedList(() => false);
        }
        if (aggs.length === 0 && by.length === 0) {
          throw new KqlError("'summarize' needs an aggregation, like summarize count() by type.");
        }
        return { op: "summarize", aggs, by };
      }
      case "project":
        return { op: "project", items: this.parseNamedList(() => false) };
      case "extend":
        return { op: "extend", items: this.parseNamedList(() => false) };
      case "order":
      case "sort": {
        if (!this.isWord("by")) {
          throw new KqlError(`Syntax error: expected 'by' after '${token.v}', like "| ${word} by timestamp desc".`);
        }
        this.next();
        const keys: Array<{ expr: Expr; desc: boolean }> = [];
        do {
          if (this.isOp(",")) {
            this.next();
          }
          const expr = this.parseExpr();
          keys.push({ expr, desc: this.parseDirection() });
        } while (this.isOp(","));
        return { op: "order", keys };
      }
      case "take":
      case "limit":
        return { op: "take", count: this.parseCount(word) };
      case "top": {
        const count = this.parseCount("top");
        if (!this.isWord("by")) {
          throw new KqlError('Syntax error: expected \'by\' after the number in top, like "| top 10 by duration desc".');
        }
        this.next();
        const expr = this.parseExpr();
        return { op: "top", count, expr, desc: this.parseDirection() };
      }
      case "count":
        return { op: "count" };
      case "distinct": {
        const columns: string[] = [];
        do {
          if (this.isOp(",")) {
            this.next();
          }
          const column = this.next();
          if (column.t !== "id") {
            throw new KqlError("'distinct' takes column names, like distinct type, application_Version.");
          }
          columns.push(column.v);
        } while (this.isOp(","));
        return { op: "distinct", columns };
      }
      case "join":
        return this.parseJoin();
      case "render": {
        const chart = this.next();
        if (chart.t !== "id") {
          throw new KqlError("'render' needs a chart type, like render timechart.");
        }
        while (this.peek().t !== "eof" && !this.isOp("|")) {
          this.next();
        }
        return { op: "render", chart: chart.v.toLowerCase() };
      }
      default:
        throw new KqlError(`'${token.v}' isn't a query operator this simulator supports. Use ${SUPPORTED_OPERATORS}.`);
    }
  }

  private parseJoin(): Stage {
    let kind: "inner" | "innerunique" | "leftouter" = "innerunique";
    if (this.isWord("kind")) {
      this.next();
      this.expectOp("=", "after 'kind'");
      const value = this.next();
      const lower = value.v.toLowerCase();
      if (lower !== "inner" && lower !== "innerunique" && lower !== "leftouter") {
        throw new KqlError(`join kind '${value.v}' isn't supported here. Use kind=inner, kind=innerunique or kind=leftouter.`);
      }
      kind = lower;
    }
    let right: Pipeline;
    if (this.isOp("(")) {
      this.next();
      right = this.parsePipeline();
      this.expectOp(")", "to close the joined query");
    } else {
      const table = this.next();
      if (table.t !== "id") {
        throw new KqlError("'join' needs a table or a query in parentheses, like join kind=inner (exceptions) on operation_Id.");
      }
      right = { table: table.v, stages: [] };
    }
    if (!this.isWord("on")) {
      throw new KqlError("'join' needs 'on' and a column both sides share, like ... on operation_Id.");
    }
    this.next();
    const on: string[] = [];
    do {
      if (this.isOp(",")) {
        this.next();
      }
      const column = this.next();
      if (column.t !== "id" || column.v.startsWith("$")) {
        throw new KqlError("This simulator joins on column names both tables share, like on operation_Id.");
      }
      on.push(column.v);
    } while (this.isOp(","));
    return { op: "join", kind, right, on };
  }

  private parseCount(word: string): number {
    const token = this.next();
    if (token.t !== "num" || !Number.isInteger(token.n) || token.n < 0) {
      throw new KqlError(`'${word}' needs a whole number, like "| ${word} 10".`);
    }
    return token.n;
  }

  private parseDirection(): boolean {
    if (this.isWord("asc")) {
      this.next();
      return false;
    }
    if (this.isWord("desc")) {
      this.next();
      return true;
    }
    return true;
  }

  private parseNamedList(stop: () => boolean): NamedExpr[] {
    const items: NamedExpr[] = [];
    if (stop() || this.isOp("|") || this.peek().t === "eof") {
      return items;
    }
    do {
      if (this.isOp(",")) {
        this.next();
      }
      let name: string | null = null;
      if (this.peek().t === "id" && this.peek(1).t === "op" && this.peek(1).v === "=") {
        name = this.next().v;
        this.next();
      }
      items.push({ name, expr: this.parseExpr() });
    } while (this.isOp(","));
    return items;
  }

  parseExpr(): Expr {
    return this.parseOr();
  }

  private parseOr(): Expr {
    let left = this.parseAnd();
    while (this.isWord("or")) {
      this.next();
      left = { k: "bin", op: "or", left, right: this.parseAnd() };
    }
    return left;
  }

  private parseAnd(): Expr {
    let left = this.parseCompare();
    while (this.isWord("and")) {
      this.next();
      left = { k: "bin", op: "and", left, right: this.parseCompare() };
    }
    return left;
  }

  private parseCompare(): Expr {
    const left = this.parseAdd();
    const token = this.peek();
    if (token.t === "op" && ["==", "!=", "=~", "!~", "<", "<=", ">", ">="].includes(token.v)) {
      this.next();
      return { k: "bin", op: token.v, left, right: this.parseAdd() };
    }
    if (token.t === "op" && token.v === "=") {
      throw new KqlError("Syntax error: use '==' to compare values. A single '=' names a column, like count_ = count().");
    }
    let negate = false;
    if (token.t === "op" && token.v === "!" && this.peek(1).t === "id") {
      negate = true;
    }
    const wordToken = this.peek(negate ? 1 : 0);
    const word = wordToken.t === "id" ? wordToken.v.toLowerCase() : "";
    if (["contains", "has", "startswith", "endswith", "in"].includes(word)) {
      if (negate) {
        this.next();
      }
      this.next();
      if (word === "in") {
        this.expectOp("(", "after 'in'");
        const list: Expr[] = [];
        while (!this.isOp(")")) {
          list.push(this.parseAdd());
          if (this.isOp(",")) {
            this.next();
          } else if (!this.isOp(")")) {
            throw new KqlError("Syntax error in the 'in' list. Separate values with commas, like in (\"404\", \"500\").");
          }
        }
        this.next();
        return { k: "in", expr: left, list, negate };
      }
      const right = this.parseAdd();
      const expr: Expr = { k: "bin", op: word, left, right };
      return negate ? { k: "call", name: "not", args: [expr] } : expr;
    }
    return left;
  }

  private parseAdd(): Expr {
    let left = this.parseMul();
    while (this.isOp("+") || this.isOp("-")) {
      const op = this.next().v;
      left = { k: "bin", op, left, right: this.parseMul() };
    }
    return left;
  }

  private parseMul(): Expr {
    let left = this.parseUnary();
    while (this.isOp("*") || this.isOp("/") || this.isOp("%")) {
      const op = this.next().v;
      left = { k: "bin", op, left, right: this.parseUnary() };
    }
    return left;
  }

  private parseUnary(): Expr {
    if (this.isOp("-")) {
      this.next();
      return { k: "neg", expr: this.parseUnary() };
    }
    return this.parsePrimary();
  }

  private parsePrimary(): Expr {
    const token = this.next();
    switch (token.t) {
      case "num":
        return { k: "lit", value: token.n };
      case "span":
        return { k: "lit", value: span(token.n) };
      case "str":
        return { k: "lit", value: token.v };
      case "op":
        if (token.v === "(") {
          const expr = this.parseExpr();
          this.expectOp(")", "to close the parenthesis");
          return expr;
        }
        throw new KqlError(`Syntax error: unexpected ${this.describe(token)}.`);
      case "id": {
        const lower = token.v.toLowerCase();
        if (lower === "true" || lower === "false") {
          return { k: "lit", value: lower === "true" };
        }
        if (this.isOp("(")) {
          this.next();
          const args: Expr[] = [];
          while (!this.isOp(")")) {
            if (this.peek().t === "eof") {
              throw new KqlError(`Syntax error: '${token.v}(' isn't closed with ')'.`);
            }
            args.push(this.parseExpr());
            if (this.isOp(",")) {
              this.next();
            } else if (!this.isOp(")")) {
              throw new KqlError(`Syntax error in ${token.v}(): separate arguments with commas.`);
            }
          }
          this.next();
          if (!AGGREGATES.includes(lower) && !SCALARS.includes(lower)) {
            throw new KqlError(
              `Unknown function '${token.v}'. This simulator supports ${[...AGGREGATES, ...SCALARS.filter((name) => name !== "not")].join(", ")}.`,
            );
          }
          return { k: "call", name: lower, args };
        }
        return { k: "col", name: token.v };
      }
      default:
        throw new KqlError(`Syntax error: expected a value or column, found ${this.describe(token)}.`);
    }
  }
}

interface Dataset {
  columns: string[];
  rows: Row[];
}

interface EvalContext {
  nowMs: number;
  stage: string;
}

function typeName(value: KqlValue): string {
  if (value === null) {
    return "null";
  }
  if (isDate(value)) {
    return "datetime";
  }
  if (isSpan(value)) {
    return "timespan";
  }
  if (typeof value === "number") {
    return Number.isInteger(value) ? "long" : "real";
  }
  return typeof value === "boolean" ? "bool" : "string";
}

function checkColumns(expr: Expr, columns: string[], ctx: EvalContext, allowAggregates: boolean) {
  switch (expr.k) {
    case "col":
      if (!columns.includes(expr.name)) {
        const near = columns.find((column) => column.toLowerCase() === expr.name.toLowerCase());
        throw new KqlError(
          near
            ? `'${ctx.stage}' operator: Failed to resolve column named '${expr.name}'. Did you mean '${near}'? Column names are case-sensitive.`
            : `'${ctx.stage}' operator: Failed to resolve column or scalar expression named '${expr.name}'. Columns here: ${columns.join(", ")}.`,
        );
      }
      return;
    case "call": {
      const aggregate = AGGREGATES.includes(expr.name);
      if (aggregate && !allowAggregates) {
        throw new KqlError(`'${ctx.stage}' operator: ${expr.name}() is an aggregation. Use it in summarize, like summarize ${expr.name}(...) by ...`);
      }
      expr.args.forEach((arg) => checkColumns(arg, columns, ctx, aggregate ? false : allowAggregates));
      return;
    }
    case "bin":
      checkColumns(expr.left, columns, ctx, allowAggregates);
      checkColumns(expr.right, columns, ctx, allowAggregates);
      return;
    case "neg":
      checkColumns(expr.expr, columns, ctx, allowAggregates);
      return;
    case "in":
      checkColumns(expr.expr, columns, ctx, allowAggregates);
      expr.list.forEach((item) => checkColumns(item, columns, ctx, allowAggregates));
      return;
    case "lit":
      return;
  }
}

const truthy = (value: KqlValue) => value === true;

function toNumber(value: KqlValue): number | null {
  if (typeof value === "number") {
    return value;
  }
  if (typeof value === "boolean") {
    return value ? 1 : 0;
  }
  if (typeof value === "string" && value.trim() !== "" && !Number.isNaN(Number(value))) {
    return Number(value);
  }
  if (isDate(value) || isSpan(value)) {
    return value.ms;
  }
  return null;
}

function compareValues(a: KqlValue, b: KqlValue): number {
  if (a === null && b === null) {
    return 0;
  }
  if (a === null) {
    return -1;
  }
  if (b === null) {
    return 1;
  }
  if ((isDate(a) && isDate(b)) || (isSpan(a) && isSpan(b))) {
    return a.ms - b.ms;
  }
  if (typeof a === "number" && typeof b === "number") {
    return a - b;
  }
  if (typeof a === "boolean" && typeof b === "boolean") {
    return Number(a) - Number(b);
  }
  return String(formatValue(a)).localeCompare(String(formatValue(b)));
}

function compareTyped(op: string, a: KqlValue, b: KqlValue): boolean {
  if (a === null || b === null) {
    return op === "!=" ? a !== b : op === "==" ? a === b : false;
  }
  const ta = typeName(a);
  const tb = typeName(b);
  const numeric = (t: string) => t === "long" || t === "real";
  const same = ta === tb || (numeric(ta) && numeric(tb));
  if (!same) {
    if ((ta === "bool" && tb === "string") || (ta === "string" && tb === "bool")) {
      const result = String(a).toLowerCase() === String(b).toLowerCase();
      return op === "!=" ? !result : result;
    }
    if ((ta === "string" && numeric(tb)) || (numeric(ta) && tb === "string")) {
      throw new KqlError(
        `Cannot compare values of types ${ta} and ${tb}. Columns like resultCode are strings in Application Insights: put the value in quotes, like resultCode == "500".`,
      );
    }
    throw new KqlError(`Cannot compare values of types ${ta} and ${tb}.`);
  }
  if (op === "=~" || op === "!~") {
    const result = String(formatValue(a)).toLowerCase() === String(formatValue(b)).toLowerCase();
    return op === "=~" ? result : !result;
  }
  const diff = compareValues(a, b);
  switch (op) {
    case "==":
      return diff === 0;
    case "!=":
      return diff !== 0;
    case "<":
      return diff < 0;
    case "<=":
      return diff <= 0;
    case ">":
      return diff > 0;
    default:
      return diff >= 0;
  }
}

function arithmetic(op: string, a: KqlValue, b: KqlValue): KqlValue {
  if (a === null || b === null) {
    return null;
  }
  if (isDate(a) && isSpan(b)) {
    return op === "+" ? dt(a.ms + b.ms) : op === "-" ? dt(a.ms - b.ms) : null;
  }
  if (isDate(a) && isDate(b) && op === "-") {
    return span(a.ms - b.ms);
  }
  if (isSpan(a) && isSpan(b)) {
    return op === "+" ? span(a.ms + b.ms) : op === "-" ? span(a.ms - b.ms) : op === "/" ? a.ms / b.ms : null;
  }
  if (typeof a === "string" || typeof b === "string") {
    throw new KqlError(`Can't use '${op}' on a string. Use strcat() to join strings.`);
  }
  const x = toNumber(a);
  const y = toNumber(b);
  if (x === null || y === null) {
    return null;
  }
  switch (op) {
    case "+":
      return x + y;
    case "-":
      return x - y;
    case "*":
      return x * y;
    case "/":
      return y === 0 ? null : x / y;
    default:
      return y === 0 ? null : x % y;
  }
}

function binValue(value: KqlValue, size: KqlValue): KqlValue {
  if (isDate(value) && isSpan(size) && size.ms > 0) {
    return dt(Math.floor(value.ms / size.ms) * size.ms);
  }
  const x = toNumber(value);
  const y = toNumber(size);
  if (x === null || y === null || y <= 0) {
    return null;
  }
  return Math.floor(x / y) * y;
}

function applyScalar(name: string, args: KqlValue[], ctx: EvalContext): KqlValue {
  const need = (count: number) => {
    if (args.length < count) {
      throw new KqlError(`${name}() needs ${count} argument${count === 1 ? "" : "s"}.`);
    }
  };
  switch (name) {
    case "ago":
      need(1);
      if (!isSpan(args[0])) {
        throw new KqlError("ago() needs a time span, like ago(1h) or ago(30m).");
      }
      return dt(ctx.nowMs - args[0].ms);
    case "now":
      return dt(ctx.nowMs);
    case "bin":
    case "floor":
      need(2);
      return binValue(args[0], args[1]);
    case "tostring":
      need(1);
      return args[0] === null ? "" : formatValue(args[0]);
    case "toint":
    case "tolong": {
      need(1);
      const value = toNumber(args[0]);
      return value === null ? null : Math.trunc(value);
    }
    case "todouble":
    case "toreal":
      need(1);
      return toNumber(args[0]);
    case "round": {
      need(1);
      const value = toNumber(args[0]);
      const digits = args.length > 1 ? (toNumber(args[1]) ?? 0) : 0;
      return value === null ? null : Number(value.toFixed(digits));
    }
    case "isempty":
      need(1);
      return args[0] === null || args[0] === "";
    case "isnotempty":
      need(1);
      return !(args[0] === null || args[0] === "");
    case "iff":
    case "iif":
      need(3);
      return truthy(args[0]) ? args[1] : args[2];
    case "tolower":
      need(1);
      return args[0] === null ? null : formatValue(args[0]).toLowerCase();
    case "toupper":
      need(1);
      return args[0] === null ? null : formatValue(args[0]).toUpperCase();
    case "strlen":
      need(1);
      return formatValue(args[0]).length;
    case "strcat":
      return args.map((value) => formatValue(value)).join("");
    case "not":
      need(1);
      return !truthy(args[0]);
    default:
      throw new KqlError(`Unknown function '${name}'.`);
  }
}

function evalExpr(expr: Expr, row: Row, ctx: EvalContext): KqlValue {
  switch (expr.k) {
    case "lit":
      return expr.value;
    case "col":
      return row[expr.name] ?? null;
    case "neg": {
      const value = evalExpr(expr.expr, row, ctx);
      if (isSpan(value)) {
        return span(-value.ms);
      }
      const number = toNumber(value);
      return number === null ? null : -number;
    }
    case "in": {
      const value = evalExpr(expr.expr, row, ctx);
      const found = expr.list.some((item) => {
        const other = evalExpr(item, row, ctx);
        return value !== null && other !== null && typeName(value) === typeName(other) && compareValues(value, other) === 0;
      });
      return expr.negate ? !found : found;
    }
    case "call":
      if (AGGREGATES.includes(expr.name)) {
        throw new KqlError(`'${ctx.stage}' operator: ${expr.name}() can only be used in summarize.`);
      }
      return applyScalar(
        expr.name,
        expr.args.map((arg) => evalExpr(arg, row, ctx)),
        ctx,
      );
    case "bin": {
      if (expr.op === "and") {
        return truthy(evalExpr(expr.left, row, ctx)) && truthy(evalExpr(expr.right, row, ctx));
      }
      if (expr.op === "or") {
        return truthy(evalExpr(expr.left, row, ctx)) || truthy(evalExpr(expr.right, row, ctx));
      }
      const left = evalExpr(expr.left, row, ctx);
      const right = evalExpr(expr.right, row, ctx);
      switch (expr.op) {
        case "==":
        case "!=":
        case "=~":
        case "!~":
        case "<":
        case "<=":
        case ">":
        case ">=":
          return compareTyped(expr.op, left, right);
        case "contains":
        case "has":
          return left !== null && right !== null && formatValue(left).toLowerCase().includes(formatValue(right).toLowerCase());
        case "startswith":
          return left !== null && right !== null && formatValue(left).toLowerCase().startsWith(formatValue(right).toLowerCase());
        case "endswith":
          return left !== null && right !== null && formatValue(left).toLowerCase().endsWith(formatValue(right).toLowerCase());
        default:
          return arithmetic(expr.op, left, right);
      }
    }
  }
}

function hasAggregate(expr: Expr): boolean {
  switch (expr.k) {
    case "call":
      return AGGREGATES.includes(expr.name) || expr.args.some(hasAggregate);
    case "bin":
      return hasAggregate(expr.left) || hasAggregate(expr.right);
    case "neg":
      return hasAggregate(expr.expr);
    case "in":
      return hasAggregate(expr.expr);
    default:
      return false;
  }
}

function evalAggregate(expr: Expr, rows: Row[], ctx: EvalContext): KqlValue {
  switch (expr.k) {
    case "lit":
      return expr.value;
    case "col":
      throw new KqlError(
        `'summarize' operator: '${expr.name}' isn't inside an aggregation like count() or avg(). Add it after 'by', or wrap it in an aggregation.`,
      );
    case "neg": {
      const value = toNumber(evalAggregate(expr.expr, rows, ctx));
      return value === null ? null : -value;
    }
    case "in":
      throw new KqlError("'summarize' operator: 'in' can't be used on an aggregation result.");
    case "bin":
      if (["==", "!=", "<", "<=", ">", ">=", "and", "or"].includes(expr.op)) {
        const left = evalAggregate(expr.left, rows, ctx);
        const right = evalAggregate(expr.right, rows, ctx);
        if (expr.op === "and") {
          return truthy(left) && truthy(right);
        }
        if (expr.op === "or") {
          return truthy(left) || truthy(right);
        }
        return compareTyped(expr.op, left, right);
      }
      return arithmetic(expr.op, evalAggregate(expr.left, rows, ctx), evalAggregate(expr.right, rows, ctx));
    case "call": {
      if (!AGGREGATES.includes(expr.name)) {
        return applyScalar(
          expr.name,
          expr.args.map((arg) => evalAggregate(arg, rows, ctx)),
          ctx,
        );
      }
      const values = (arg: Expr | undefined) => {
        if (!arg) {
          throw new KqlError(`${expr.name}() needs a column, like ${expr.name}(duration).`);
        }
        return rows.map((row) => evalExpr(arg, row, ctx));
      };
      const numbers = (arg: Expr | undefined) => values(arg).map(toNumber).filter((value): value is number => value !== null);
      const where = (arg: Expr | undefined) => {
        if (!arg) {
          throw new KqlError(`${expr.name}() needs a condition, like countif(success == false).`);
        }
        return rows.filter((row) => truthy(evalExpr(arg, row, ctx)));
      };
      switch (expr.name) {
        case "count":
          return rows.length;
        case "countif":
          return where(expr.args[0]).length;
        case "sum":
          return numbers(expr.args[0]).reduce((sum, value) => sum + value, 0);
        case "sumif":
          return where(expr.args[1])
            .map((row) => toNumber(evalExpr(expr.args[0], row, ctx)) ?? 0)
            .reduce((sum, value) => sum + value, 0);
        case "avg": {
          const list = numbers(expr.args[0]);
          return list.length ? list.reduce((sum, value) => sum + value, 0) / list.length : null;
        }
        case "avgif": {
          const list = where(expr.args[1]).map((row) => toNumber(evalExpr(expr.args[0], row, ctx)) ?? 0);
          return list.length ? list.reduce((sum, value) => sum + value, 0) / list.length : null;
        }
        case "min":
        case "max": {
          const list = values(expr.args[0]).filter((value) => value !== null);
          if (list.length === 0) {
            return null;
          }
          return list.reduce((best, value) => (compareValues(value, best) * (expr.name === "min" ? -1 : 1) > 0 ? value : best));
        }
        case "dcount":
          return new Set(values(expr.args[0]).map((value) => formatValue(value))).size;
        case "percentile": {
          const p = expr.args[1] ? toNumber(evalExpr(expr.args[1], {}, ctx)) : null;
          if (p === null) {
            throw new KqlError("percentile() needs a column and a percentage, like percentile(duration, 95).");
          }
          return percentile(numbers(expr.args[0]), p);
        }
        case "any":
          return rows.length ? evalExpr(expr.args[0], rows[0], ctx) : null;
        case "make_set":
          return JSON.stringify([...new Set(values(expr.args[0]).map((value) => formatValue(value)))]);
        default:
          throw new KqlError(`Unknown aggregation '${expr.name}'.`);
      }
    }
  }
}

function defaultAggName(expr: Expr, used: Set<string>): string {
  let name = "Column1";
  if (expr.k === "call" && AGGREGATES.includes(expr.name)) {
    const arg = expr.args[0];
    const column = arg && arg.k === "col" ? arg.name : "";
    switch (expr.name) {
      case "count":
        name = "count_";
        break;
      case "countif":
        name = "countif_";
        break;
      case "percentile":
        name = `percentile_${column}_${expr.args[1]?.k === "lit" ? formatValue(expr.args[1].value) : ""}`;
        break;
      default:
        name = column ? `${expr.name}_${column}` : `${expr.name}_`;
    }
  } else if (expr.k === "col") {
    name = expr.name;
  } else if (expr.k === "call" && (expr.name === "bin" || expr.name === "floor") && expr.args[0]?.k === "col") {
    name = expr.args[0].name;
  }
  let candidate = name;
  let counter = 1;
  while (used.has(candidate)) {
    counter += 1;
    candidate = name === "Column1" ? `Column${counter}` : `${name}${counter - 1}`;
  }
  used.add(candidate);
  return candidate;
}

/** The source column an item reads, like 'timestamp' for bin(timestamp, 5m). */
function sourceColumn(expr: Expr): string | null {
  if (expr.k === "col") {
    return expr.name;
  }
  if (expr.k === "call" && expr.args[0]) {
    return sourceColumn(expr.args[0]);
  }
  return null;
}

interface RunMeta {
  tables: string[];
  by: string[];
  render: string | null;
}

function resolveTable(name: string): KqlTable {
  const lower = name.toLowerCase();
  if ((KQL_TABLES as readonly string[]).includes(name)) {
    return name as KqlTable;
  }
  if ((KQL_TABLES as readonly string[]).includes(lower)) {
    throw new KqlError(`'${name}' isn't a table here. Table names are case-sensitive: use '${lower}'.`);
  }
  if (WORKSPACE_TABLES[lower]) {
    throw new KqlError(
      `${name} is the Log Analytics workspace name for this data. In Application Insights Logs, query '${WORKSPACE_TABLES[lower]}' instead.`,
    );
  }
  throw new KqlError(`'${name}' isn't a table in ${AI_NAME}. Tables: ${KQL_TABLES.join(", ")}.`);
}

function columnsOf(rows: Row[], fallback: KqlTable): string[] {
  return rows[0] ? Object.keys(rows[0]) : TABLE_COLUMNS[fallback];
}

export const TABLE_COLUMNS: Record<KqlTable, string[]> = {
  requests: [
    "timestamp",
    "id",
    "name",
    "url",
    "resultCode",
    "success",
    "duration",
    "performanceBucket",
    "operation_Name",
    "operation_Id",
    "cloud_RoleName",
    "cloud_RoleInstance",
    "application_Version",
    "itemType",
  ],
  dependencies: [
    "timestamp",
    "id",
    "target",
    "type",
    "name",
    "data",
    "resultCode",
    "success",
    "duration",
    "operation_ParentId",
    "operation_Name",
    "operation_Id",
    "cloud_RoleName",
    "cloud_RoleInstance",
    "application_Version",
    "itemType",
  ],
  exceptions: [
    "timestamp",
    "problemId",
    "type",
    "outerType",
    "outerMessage",
    "innermostType",
    "innermostMessage",
    "method",
    "severityLevel",
    "operation_Name",
    "operation_Id",
    "cloud_RoleName",
    "cloud_RoleInstance",
    "application_Version",
    "itemType",
  ],
  traces: ["timestamp", "message", "severityLevel", "operation_Name", "operation_Id", "cloud_RoleName", "cloud_RoleInstance", "application_Version", "itemType"],
};

function orderColumns(row: Row, table: KqlTable): Row {
  const ordered: Row = {};
  for (const column of TABLE_COLUMNS[table]) {
    ordered[column] = row[column] ?? null;
  }
  return ordered;
}

function runPipeline(pipeline: Pipeline, source: (table: KqlTable) => Row[], ctx: EvalContext, meta: RunMeta): Dataset {
  const table = resolveTable(pipeline.table);
  meta.tables.push(table);
  const baseRows = source(table).map((row) => orderColumns(row, table));
  let data: Dataset = { columns: columnsOf(baseRows, table), rows: baseRows };
  pipeline.stages.forEach((stage, index) => {
    if (meta.render !== null) {
      throw new KqlError("'render' must be the last operator in the query.");
    }
    const stageCtx = { ...ctx, stage: stage.op === "order" ? "order by" : stage.op };
    switch (stage.op) {
      case "where":
        checkColumns(stage.expr, data.columns, stageCtx, false);
        data = { columns: data.columns, rows: data.rows.filter((row) => truthy(evalExpr(stage.expr, row, stageCtx))) };
        return;
      case "summarize": {
        const used = new Set<string>();
        stage.by.forEach((item) => checkColumns(item.expr, data.columns, stageCtx, false));
        stage.aggs.forEach((item) => {
          checkColumns(item.expr, data.columns, stageCtx, true);
          if (!hasAggregate(item.expr) && item.expr.k !== "lit") {
            evalAggregate(item.expr, [], stageCtx);
          }
        });
        const nameOf = (item: NamedExpr) => {
          if (item.name) {
            used.add(item.name);
            return item.name;
          }
          return defaultAggName(item.expr, used);
        };
        const byNames = stage.by.map(nameOf);
        const aggNames = stage.aggs.map(nameOf);
        for (const item of stage.by) {
          const column = sourceColumn(item.expr);
          if (column) {
            meta.by.push(column);
          }
        }
        const groups = new Map<string, { keys: KqlValue[]; rows: Row[] }>();
        for (const row of data.rows) {
          const keys = stage.by.map((item) => evalExpr(item.expr, row, stageCtx));
          const key = JSON.stringify(keys.map((value) => (isDate(value) || isSpan(value) ? value.ms : value)));
          const group = groups.get(key);
          if (group) {
            group.rows.push(row);
          } else {
            groups.set(key, { keys, rows: [row] });
          }
        }
        if (stage.by.length === 0 && groups.size === 0) {
          groups.set("[]", { keys: [], rows: [] });
        }
        const rows: Row[] = [...groups.values()].map((group) => {
          const out: Row = {};
          byNames.forEach((name, position) => {
            out[name] = group.keys[position];
          });
          stage.aggs.forEach((item, position) => {
            out[aggNames[position]] = evalAggregate(item.expr, group.rows, stageCtx);
          });
          return out;
        });
        data = { columns: [...byNames, ...aggNames], rows };
        return;
      }
      case "project":
      case "extend": {
        const used = new Set<string>(stage.op === "extend" ? data.columns : []);
        const names = stage.items.map((item) => {
          checkColumns(item.expr, data.columns, stageCtx, false);
          if (item.name) {
            used.add(item.name);
            return item.name;
          }
          if (item.expr.k === "col" && stage.op === "project") {
            used.add(item.expr.name);
            return item.expr.name;
          }
          return defaultAggName(item.expr, used);
        });
        const rows = data.rows.map((row) => {
          const out: Row = stage.op === "extend" ? { ...row } : {};
          stage.items.forEach((item, position) => {
            out[names[position]] = evalExpr(item.expr, row, stageCtx);
          });
          return out;
        });
        const columns = stage.op === "extend" ? [...data.columns, ...names.filter((name) => !data.columns.includes(name))] : names;
        data = { columns, rows };
        return;
      }
      case "order": {
        stage.keys.forEach((key) => checkColumns(key.expr, data.columns, stageCtx, false));
        const rows = [...data.rows].sort((a, b) => {
          for (const key of stage.keys) {
            const diff = compareValues(evalExpr(key.expr, a, stageCtx), evalExpr(key.expr, b, stageCtx));
            if (diff !== 0) {
              return key.desc ? -diff : diff;
            }
          }
          return 0;
        });
        data = { columns: data.columns, rows };
        return;
      }
      case "take":
        data = { columns: data.columns, rows: data.rows.slice(0, stage.count) };
        return;
      case "top": {
        checkColumns(stage.expr, data.columns, stageCtx, false);
        const rows = [...data.rows].sort((a, b) => {
          const diff = compareValues(evalExpr(stage.expr, a, stageCtx), evalExpr(stage.expr, b, stageCtx));
          return stage.desc ? -diff : diff;
        });
        data = { columns: data.columns, rows: rows.slice(0, stage.count) };
        return;
      }
      case "count":
        data = { columns: ["Count"], rows: [{ Count: data.rows.length }] };
        return;
      case "distinct": {
        stage.columns.forEach((column) => checkColumns({ k: "col", name: column }, data.columns, stageCtx, false));
        const seen = new Set<string>();
        const rows: Row[] = [];
        for (const row of data.rows) {
          const out: Row = {};
          stage.columns.forEach((column) => {
            out[column] = row[column];
          });
          const key = JSON.stringify(stage.columns.map((column) => formatValue(row[column])));
          if (!seen.has(key)) {
            seen.add(key);
            rows.push(out);
          }
        }
        data = { columns: stage.columns, rows };
        meta.by.push(...stage.columns);
        return;
      }
      case "join": {
        const right = runPipeline(stage.right, source, ctx, meta);
        for (const column of stage.on) {
          if (!data.columns.includes(column) || !right.columns.includes(column)) {
            throw new KqlError(`'join' operator: both sides need the column '${column}'.`);
          }
        }
        const rename = new Map<string, string>();
        const columns = [...data.columns];
        for (const column of right.columns) {
          let name = column;
          let counter = 1;
          while (columns.includes(name)) {
            name = `${column}${counter}`;
            counter += 1;
          }
          rename.set(column, name);
          columns.push(name);
        }
        const keyOf = (row: Row) => JSON.stringify(stage.on.map((column) => formatValue(row[column])));
        let left = data.rows;
        if (stage.kind === "innerunique") {
          const seen = new Set<string>();
          left = left.filter((row) => {
            const key = keyOf(row);
            if (seen.has(key)) {
              return false;
            }
            seen.add(key);
            return true;
          });
        }
        const index = new Map<string, Row[]>();
        for (const row of right.rows) {
          const key = keyOf(row);
          index.set(key, [...(index.get(key) ?? []), row]);
        }
        const rows: Row[] = [];
        for (const row of left) {
          const matches = index.get(keyOf(row)) ?? [];
          if (matches.length === 0 && stage.kind === "leftouter") {
            const out: Row = { ...row };
            right.columns.forEach((column) => {
              out[rename.get(column)!] = null;
            });
            rows.push(out);
          }
          for (const match of matches) {
            const out: Row = { ...row };
            right.columns.forEach((column) => {
              out[rename.get(column)!] = match[column];
            });
            rows.push(out);
          }
        }
        data = { columns, rows };
        return;
      }
      case "render":
        if (index !== pipeline.stages.length - 1) {
          throw new KqlError("'render' must be the last operator in the query.");
        }
        meta.render = stage.chart;
        return;
    }
  });
  return data;
}

export type KqlResult =
  | { ok: true; columns: string[]; rows: KqlValue[][]; render: string | null; tables: string[]; by: string[] }
  | { ok: false; error: string };

/**
 * Runs a KQL query over the telemetry. `fromMinute`/`toMinute` is the time
 * range from the picker (or an alert's lookback window).
 */
export function runKql(query: string, telemetry: Telemetry, range: { fromMinute: number; toMinute?: number }): KqlResult {
  const text = query.trim();
  if (!text) {
    return { ok: false, error: "The query is empty. Try: exceptions | summarize count() by type" };
  }
  const toMinute = range.toMinute ?? telemetry.clock;
  try {
    const pipeline = new Parser(tokenize(text)).parseQuery();
    const meta: RunMeta = { tables: [], by: [], render: null };
    const source = (table: KqlTable) => rowsBetween(telemetry[table], range.fromMinute, toMinute);
    const data = runPipeline(pipeline, source, { nowMs: minuteToMs(telemetry.clock), stage: "" }, meta);
    return {
      ok: true,
      columns: data.columns,
      rows: data.rows.map((row) => data.columns.map((column) => row[column] ?? null)),
      render: meta.render,
      tables: [...new Set(meta.tables)],
      by: [...new Set(meta.by)],
    };
  } catch (error) {
    if (error instanceof KqlError) {
      return { ok: false, error: error.message };
    }
    throw error;
  }
}

export const isNumericValue = (value: KqlValue) => typeof value === "number";
export const isDateValue = isDate;

/* ---------------------------------------------------------------------- */
/* Actions: clock, logs, map, transactions                                */
/* ---------------------------------------------------------------------- */

const INVESTIGATION_COLUMNS = ["type", "outerMessage", "outerType", "problemId", "innermostType", "application_Version"];
const failureFilterPattern = /success\s*(==\s*false|!=\s*true|==\s*["']false["'])|resultcode\s*(==|!=|in|startswith)/i;

function recordFor(query: string, result: KqlResult): QueryRecord {
  if (!result.ok) {
    return { query, ok: false, tables: [], by: [], rowCount: 0, foundPayment: false, failureFilter: false };
  }
  const text = result.rows.flat().map((value) => formatValue(value)).join("\n");
  return {
    query,
    ok: true,
    tables: result.tables,
    by: result.by,
    rowCount: result.rows.length,
    foundPayment: /PaymentGatewayTimeoutException|payment gateway did not respond/i.test(text),
    failureFilter: failureFilterPattern.test(query),
  };
}

export function isInvestigation(record: QueryRecord): boolean {
  return (
    record.ok &&
    (record.tables.includes("exceptions") || (record.tables.includes("requests") && record.failureFilter)) &&
    record.by.some((column) => INVESTIGATION_COLUMNS.includes(column)) &&
    record.foundPayment
  );
}

/** Runs a query from the Logs page and remembers it for the lab guide. */
export function runLogQuery(state: IncidentState, query: string, rangeMinutes: number): { state: IncidentState; result: KqlResult } {
  const telemetry = telemetryFor(state);
  const result = runKql(query, telemetry, { fromMinute: state.clock - rangeMinutes });
  const record = recordFor(query.trim(), result);
  return { state: { ...state, queries: [...state.queries, record].slice(-25) }, result };
}

export function viewApplicationMap(state: IncidentState): IncidentState {
  return state.mapViewed ? state : { ...state, mapViewed: true };
}

export function openTransaction(state: IncidentState, operationId: string): SimResult {
  const operation = findOperation(telemetryFor(state), operationId);
  if (!operation) {
    return fail(`No telemetry found for operation ${operationId}. It may be outside the time range.`);
  }
  const failedPayment = operation.dependencies.some((row) => row.target === PAYMENTS_HOST && row.success === false);
  const visit: TransactionVisit = {
    operationId,
    name: operation.request.name as string,
    resultCode: operation.request.resultCode as string,
    failedPayment,
  };
  const others = state.transactions.filter((item) => item.operationId !== operationId);
  return { ok: true, state: { ...state, transactions: [...others, visit].slice(-20) } };
}

/* ---------------------------------------------------------------------- */
/* Workbooks                                                              */
/* ---------------------------------------------------------------------- */

export interface WorkbookInput {
  id?: string;
  title: string;
  resourceGroup: string;
  items: WorkbookItem[];
}

export function workbookItemTitle(item: WorkbookItem, position: number): string {
  if (item.kind === "text") {
    return `text - ${position + 1}`;
  }
  if (item.title.trim()) {
    return item.title.trim();
  }
  return item.kind === "metric" ? `${metricInfo(item.metric).label} (${item.aggregation})` : `query - ${position + 1}`;
}

export function saveWorkbook(state: IncidentState, input: WorkbookInput): SimResult {
  const title = input.title.trim();
  if (!title) {
    return fail("Title: The value must not be empty.");
  }
  if (!(RESOURCE_GROUPS as readonly string[]).includes(input.resourceGroup)) {
    return fail("Resource group: Select a resource group.");
  }
  if (!input.items.some((item) => item.kind !== "text")) {
    return fail("This workbook has no charts yet. Use Add > Add metric or Add query before you save.");
  }
  const telemetry = telemetryFor(state);
  for (const [position, item] of input.items.entries()) {
    if (item.kind === "query") {
      const result = runKql(item.query, telemetry, { fromMinute: DATA_START_MINUTE });
      if (!result.ok) {
        return fail(`'${workbookItemTitle(item, position)}' has a query error: ${result.error}`);
      }
    }
    if (item.kind === "metric" && !metricInfo(item.metric).aggregations.includes(item.aggregation)) {
      return fail(`'${workbookItemTitle(item, position)}': ${item.aggregation} isn't available for ${metricInfo(item.metric).label}.`);
    }
  }
  const existing = input.id ? state.workbooks.find((item) => item.id === input.id) : undefined;
  const workbook: Workbook = {
    id: existing?.id ?? `wb-${state.counter}`,
    title,
    resourceGroup: input.resourceGroup,
    items: input.items,
    savedAtMinute: state.clock,
  };
  return {
    ok: true,
    state: {
      ...state,
      counter: existing ? state.counter : state.counter + 1,
      workbooks: existing ? state.workbooks.map((item) => (item.id === existing.id ? workbook : item)) : [...state.workbooks, workbook],
    },
  };
}

export interface Coverage {
  requests: boolean;
  failures: boolean;
  responseTime: boolean;
}

export function workbookCoverage(workbook: Pick<Workbook, "items">, telemetry: Telemetry): Coverage {
  const coverage: Coverage = { requests: false, failures: false, responseTime: false };
  for (const item of workbook.items) {
    if (item.kind === "metric") {
      coverage.requests ||= item.metric === "requests/count";
      coverage.failures ||= item.metric === "requests/failed";
      coverage.responseTime ||= item.metric === "requests/duration";
    }
    if (item.kind === "query") {
      const result = runKql(item.query, telemetry, { fromMinute: DATA_START_MINUTE });
      if (!result.ok || !result.tables.includes("requests")) {
        continue;
      }
      const text = item.query.toLowerCase();
      coverage.requests ||= /\bcount\s*\(\s*\)/.test(text);
      coverage.failures ||= /countif\s*\(|success\s*(==|!=)|resultcode/.test(text);
      coverage.responseTime ||= /\bduration\b/.test(text);
    }
  }
  return coverage;
}

/* ---------------------------------------------------------------------- */
/* Action groups and alert rules                                          */
/* ---------------------------------------------------------------------- */

export interface ActionGroupInput {
  name: string;
  displayName: string;
  resourceGroup: string;
  notifications: EmailNotification[];
}

const emailPattern = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const namePattern = /^[A-Za-z0-9][A-Za-z0-9_.-]*$/;

export function validateActionGroup(state: IncidentState, input: ActionGroupInput): string | null {
  const name = input.name.trim();
  if (!name) {
    return "Action group name: The value must not be empty.";
  }
  if (!namePattern.test(name) || name.length > 260) {
    return "Action group name: Use letters, numbers, periods, underscores and hyphens, starting with a letter or number.";
  }
  if (state.actionGroups.some((item) => item.name.toLowerCase() === name.toLowerCase())) {
    return `Action group name: An action group named '${name}' already exists in ${input.resourceGroup}.`;
  }
  const display = input.displayName.trim();
  if (!display) {
    return "Display name: The value must not be empty.";
  }
  if (display.length > 12) {
    return `Display name: The value must be 12 characters or fewer (it has ${display.length}). It is shown in email and SMS notifications.`;
  }
  const seen = new Set<string>();
  for (const notification of input.notifications) {
    if (!notification.name.trim()) {
      return "Notifications: Each notification needs a name.";
    }
    if (seen.has(notification.name.trim().toLowerCase())) {
      return `Notifications: The name '${notification.name.trim()}' is used twice.`;
    }
    seen.add(notification.name.trim().toLowerCase());
    if (!emailPattern.test(notification.email.trim())) {
      return `Notifications: '${notification.email.trim() || "(empty)"}' isn't a valid email address.`;
    }
  }
  return null;
}

export function createActionGroup(state: IncidentState, input: ActionGroupInput): SimResult {
  const error = validateActionGroup(state, input);
  if (error) {
    return fail(error);
  }
  const group: ActionGroup = {
    name: input.name.trim(),
    displayName: input.displayName.trim(),
    resourceGroup: input.resourceGroup,
    notifications: input.notifications.map((item) => ({ name: item.name.trim(), email: item.email.trim() })),
  };
  return { ok: true, state: { ...state, actionGroups: [...state.actionGroups, group] } };
}

export interface AlertRuleInput {
  scope: string;
  condition: AlertCondition | null;
  frequency: number;
  lookback: number;
  actionGroups: string[];
  severity: number;
  name: string;
  description: string;
  resourceGroup: string;
  enabled: boolean;
  autoResolve: boolean;
}

/** Numeric columns a log search query returns, for the Measure list. */
export function measureOptions(query: string, telemetry: Telemetry): { ok: true; columns: string[] } | { ok: false; error: string } {
  const result = runKql(query, telemetry, { fromMinute: DATA_START_MINUTE });
  if (!result.ok) {
    return result;
  }
  const numeric = result.columns.filter((column, position) => result.rows.some((row) => typeof row[position] === "number"));
  return { ok: true, columns: [...numeric, "Table rows"] };
}

export function validateAlertRule(state: IncidentState, input: AlertRuleInput): string[] {
  const errors: string[] = [];
  if (input.scope !== AI_NAME) {
    errors.push("Scope: Select a resource to monitor.");
  }
  const condition = input.condition;
  if (!condition) {
    errors.push("Condition: Add a condition. Choose a signal on the Condition tab.");
  } else if (condition.kind === "metric") {
    if (condition.thresholdType === "static" && (!Number.isFinite(condition.threshold) || condition.threshold < 0)) {
      errors.push("Condition: Threshold value must be a number of 0 or more.");
    }
    if (!metricInfo(condition.metric).aggregations.includes(condition.aggregation)) {
      errors.push(`Condition: ${condition.aggregation} isn't available for ${metricInfo(condition.metric).label}.`);
    }
  } else {
    const measures = measureOptions(condition.query, telemetryFor(state));
    if (!measures.ok) {
      errors.push(`Condition: The search query has an error: ${measures.error}`);
    } else if (!measures.columns.includes(condition.measure)) {
      errors.push(`Condition: The query doesn't return the column '${condition.measure}'. Choose a measure from: ${measures.columns.join(", ")}.`);
    }
    if (!Number.isFinite(condition.threshold)) {
      errors.push("Condition: Threshold value must be a number.");
    }
  }
  if (input.lookback < input.frequency) {
    errors.push(
      `Condition: The lookback period (${input.lookback} minutes) must be at least the evaluation frequency (${input.frequency} minutes), otherwise data between evaluations is never checked.`,
    );
  }
  for (const group of input.actionGroups) {
    if (!state.actionGroups.some((item) => item.name === group)) {
      errors.push(`Actions: The action group '${group}' doesn't exist.`);
    }
  }
  const name = input.name.trim();
  if (!name) {
    errors.push("Details: Alert rule name must not be empty.");
  } else if (/[<>*%{}&:\\?+/#|]/.test(name)) {
    errors.push("Details: Alert rule name can't contain these characters: < > * % { } & : \\ ? + / # |");
  } else if (state.rules.some((rule) => rule.name.toLowerCase() === name.toLowerCase())) {
    errors.push(`Details: An alert rule named '${name}' already exists in ${input.resourceGroup}.`);
  }
  if (!SEVERITIES.some((item) => item.value === input.severity)) {
    errors.push("Details: Select a severity.");
  }
  return errors;
}

const breach = (value: number, operator: Operator, threshold: number) =>
  operator === "GreaterThan"
    ? value > threshold
    : operator === "GreaterThanOrEqual"
      ? value >= threshold
      : operator === "LessThan"
        ? value < threshold
        : value <= threshold;

export interface RuleEvaluation {
  value: number;
  threshold: number;
  breached: boolean;
  description: string;
}

/** Evaluates a rule over its lookback window ending at the current clock. */
export function evaluateRule(rule: Pick<AlertRule, "condition" | "lookback">, telemetry: Telemetry): RuleEvaluation {
  const to = telemetry.clock;
  const from = to - rule.lookback;
  const condition = rule.condition;
  if (condition.kind === "metric") {
    const series = metricSeries(telemetry, condition.metric, condition.aggregation, from, to).points;
    const total = series.reduce((sum, value) => sum + value, 0);
    const value =
      condition.aggregation === "Average"
        ? series.length
          ? total / series.length
          : 0
        : condition.aggregation === "Max"
          ? Math.max(0, ...series)
          : condition.aggregation === "Min"
            ? Math.min(...series, Number.POSITIVE_INFINITY)
            : total;
    if (condition.thresholdType === "dynamic") {
      // The learned pattern: the metric's normal share of traffic in the first two hours.
      const history = binsBetween(telemetry, DATA_START_MINUTE, DATA_START_MINUTE + 120);
      const traffic = binsBetween(telemetry, from, to).reduce((sum, bin) => sum + bin.requests, 0);
      const historyTraffic = history.reduce((sum, bin) => sum + bin.requests, 0) || 1;
      const historyValue = metricSeries(telemetry, condition.metric, condition.aggregation, DATA_START_MINUTE, DATA_START_MINUTE + 120).points.reduce(
        (sum, item) => sum + item,
        0,
      );
      const factor = condition.sensitivity === "High" ? 2 : condition.sensitivity === "Medium" ? 3 : 4;
      const bound = Math.round(((historyValue / historyTraffic) * traffic * factor + 2) * 10) / 10;
      return {
        value,
        threshold: bound,
        breached: value > bound,
        description: `${metricInfo(condition.metric).label} (${condition.aggregation}) was ${Math.round(value * 10) / 10}; the dynamic upper bound for this traffic was ${bound}.`,
      };
    }
    return {
      value,
      threshold: condition.threshold,
      breached: breach(value, condition.operator, condition.threshold),
      description: `${metricInfo(condition.metric).label} (${condition.aggregation}) was ${Math.round(value * 10) / 10}; threshold ${condition.threshold}.`,
    };
  }
  const result = runKql(condition.query, telemetry, { fromMinute: from, toMinute: to });
  if (!result.ok) {
    return { value: 0, threshold: condition.threshold, breached: false, description: `The query failed: ${result.error}` };
  }
  let values: number[];
  if (condition.measure === "Table rows") {
    values = [result.rows.length];
  } else {
    const position = result.columns.indexOf(condition.measure);
    values = result.rows.map((row) => row[position]).filter((value): value is number => typeof value === "number");
  }
  let value: number;
  switch (condition.aggregation) {
    case "Average":
      value = values.length ? values.reduce((sum, item) => sum + item, 0) / values.length : 0;
      break;
    case "Maximum":
      value = values.length ? Math.max(...values) : 0;
      break;
    case "Minimum":
      value = values.length ? Math.min(...values) : 0;
      break;
    case "Count":
      value = values.length;
      break;
    default:
      value = values.reduce((sum, item) => sum + item, 0);
  }
  const rounded = Math.round(value * 100) / 100;
  return {
    value: rounded,
    threshold: condition.threshold,
    breached: breach(value, condition.operator, condition.threshold),
    description: `${condition.aggregation} of ${condition.measure} over the last ${rule.lookback} minutes was ${rounded}; threshold ${condition.threshold}.`,
  };
}

function evaluateAlerts(state: IncidentState): IncidentState {
  const telemetry = telemetryFor(state);
  let alerts = state.alerts;
  let counter = state.counter;
  for (const rule of state.rules) {
    if (!rule.enabled) {
      continue;
    }
    const evaluation = evaluateRule(rule, telemetry);
    const active = alerts.find((alert) => alert.rule === rule.name && alert.resolvedAt === null);
    if (evaluation.breached && !active) {
      const emails = rule.actionGroups.flatMap(
        (group) => state.actionGroups.find((item) => item.name === group)?.notifications.map((item) => item.email) ?? [],
      );
      alerts = [
        ...alerts,
        {
          id: guidFrom(`alert:${rule.name}:${counter}`),
          rule: rule.name,
          severity: rule.severity,
          firedAt: state.clock,
          firedValue: evaluation.value,
          resolvedAt: null,
          resolvedValue: null,
          notified: emails,
        },
      ];
      counter += 1;
    } else if (!evaluation.breached && active && rule.autoResolve) {
      alerts = alerts.map((alert) => (alert === active ? { ...alert, resolvedAt: state.clock, resolvedValue: evaluation.value } : alert));
    }
  }
  return { ...state, alerts, counter };
}

export function guidFrom(seed: string): string {
  const hex = hexFrom(seed, 32);
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

export function createAlertRule(state: IncidentState, input: AlertRuleInput): SimResult {
  const errors = validateAlertRule(state, input);
  if (errors.length > 0) {
    return fail(errors[0]);
  }
  const rule: AlertRule = {
    name: input.name.trim(),
    description: input.description.trim(),
    scope: input.scope,
    resourceGroup: input.resourceGroup,
    condition: input.condition!.kind === "log" ? { ...input.condition!, query: input.condition!.query.trim() } : input.condition!,
    frequency: input.frequency,
    lookback: input.lookback,
    actionGroups: input.actionGroups,
    severity: input.severity,
    enabled: input.enabled,
    autoResolve: input.autoResolve,
    createdAtMinute: state.clock,
  };
  return { ok: true, state: evaluateAlerts({ ...state, rules: [...state.rules, rule] }) };
}

export function deleteAlertRule(state: IncidentState, name: string): SimResult {
  if (!state.rules.some((rule) => rule.name === name)) {
    return fail(`Alert rule '${name}' doesn't exist.`);
  }
  return {
    ok: true,
    state: {
      ...state,
      rules: state.rules.filter((rule) => rule.name !== name),
      alerts: state.alerts.map((alert) => (alert.rule === name && alert.resolvedAt === null ? { ...alert, resolvedAt: state.clock, resolvedValue: null } : alert)),
    },
  };
}

/** A failure-rate condition: a ratio of failed requests (log search) or a dynamic threshold. */
export function rateProblem(condition: AlertCondition, telemetry: Telemetry): string | null {
  if (condition.kind === "metric") {
    if (condition.metric !== "requests/failed") {
      return `The rule watches ${metricInfo(condition.metric).label}. Watch failed requests.`;
    }
    if (condition.thresholdType === "static") {
      return "A static threshold on the failed request count fires when traffic is high even if nothing is wrong, and stays quiet at night when a few failures are a big share. Use a failure rate: a custom log search that divides failed requests by all requests (or a dynamic threshold).";
    }
    return null;
  }
  const text = condition.query.toLowerCase();
  const isRatio = /\//.test(text) && /count/.test(text) && /success|resultcode/.test(text) && /\brequests\b/.test(text);
  if (!isRatio || condition.measure === "Table rows") {
    return "The log search doesn't measure a rate. Use a query that divides failed requests by all requests, like: requests | summarize failRate = 100.0 * countif(success == false) / count() by bin(timestamp, 5m), with failRate as the measure.";
  }
  const all = runKql(condition.query, telemetry, { fromMinute: DATA_START_MINUTE });
  const position = all.ok ? all.columns.indexOf(condition.measure) : -1;
  const values = all.ok ? all.rows.map((row) => row[position]).filter((value): value is number => typeof value === "number") : [];
  const fraction = values.length > 0 && Math.max(...values) <= 1;
  const [low, high] = fraction ? [0.03, 0.1] : [3, 10];
  if (condition.operator !== "GreaterThan" && condition.operator !== "GreaterThanOrEqual") {
    return "The alert should fire when the failure rate goes above the threshold. Set the operator to Greater than.";
  }
  if (condition.threshold < low) {
    return `A threshold of ${condition.threshold} is at or below the normal failure rate (about ${fraction ? "0.02" : "2"}, from 404s), so the alert would fire all the time. Use ${fraction ? "0.05" : "5"}.`;
  }
  if (condition.threshold > high) {
    return `A threshold of ${condition.threshold} only fires on a huge outage. ${fraction ? "Your query returns a fraction between 0 and 1, so 5% is 0.05." : "Use 5 (percent)."}`;
  }
  return null;
}

function ruleProblem(state: IncidentState, rule: AlertRule): string | null {
  const telemetry = telemetryFor(state);
  if (rule.name !== LAB_ALERT) {
    return `Name the rule ${LAB_ALERT} so on-call engineers recognize it (the rule is '${rule.name}'). Names can't be changed: create the rule again.`;
  }
  const rate = rateProblem(rule.condition, telemetry);
  if (rate) {
    return rate;
  }
  if (rule.frequency !== 5 || rule.lookback !== 15) {
    return `The rule checks every ${rule.frequency} minutes over ${rule.lookback} minutes. Check every 5 minutes with a 15-minute lookback, so one noisy 5-minute bin doesn't page anyone but a real outage does within minutes.`;
  }
  if (rule.severity !== 1) {
    return `Severity is ${SEVERITIES[rule.severity].label}. Failing checkouts lose money, so use 1 - Error.`;
  }
  const group = rule.actionGroups.map((name) => state.actionGroups.find((item) => item.name === name)).find((item) => item?.name === LAB_ACTION_GROUP);
  if (!group) {
    return `Attach the action group ${LAB_ACTION_GROUP} on the Actions tab, so someone is notified when the alert fires.`;
  }
  if (group.notifications.length === 0) {
    return `${LAB_ACTION_GROUP} has no notifications. Create it with an Email/SMS message/Push/Voice notification that emails the on-call engineer.`;
  }
  if (!rule.enabled) {
    return "The rule is disabled. Enable it so it is evaluated.";
  }
  return null;
}

/** The lab's alert rule, if it meets every requirement. */
export function labRule(state: IncidentState): AlertRule | undefined {
  return state.rules.find((rule) => ruleProblem(state, rule) === null);
}

/* ---------------------------------------------------------------------- */
/* App Service: slots and settings                                        */
/* ---------------------------------------------------------------------- */

export function swapSlots(state: IncidentState, source: string, target: string): SimResult {
  if (source === target) {
    return fail("Source and target slots must be different.");
  }
  const names = [APP_NAME, STAGING_NAME];
  if (!names.includes(source) || !names.includes(target)) {
    return fail("Select a source and a target slot.");
  }
  const production = { ...state.staging, name: APP_NAME };
  const staging = { ...state.production, name: STAGING_NAME };
  const change: ProdChange = {
    atMinute: state.clock,
    version: production.version,
    timeoutSetting: settingValue(production, TIMEOUT_SETTING),
    reason: "swap",
  };
  return {
    ok: true,
    state: {
      ...state,
      production,
      staging,
      history: [...state.history, change],
      activity: [
        ...state.activity,
        {
          atMinute: state.clock,
          operation: "Swap Web App Slots",
          status: "Succeeded",
          initiatedBy: "you@example.com",
          detail: `Swapped ${STAGING_NAME} (${production.version}) into production. ${STAGING_NAME} now runs ${staging.version}.`,
        },
      ],
    },
  };
}

const settingNamePattern = /^[A-Za-z0-9_.]+$/;

export function saveAppSettings(state: IncidentState, settings: AppSetting[]): SimResult {
  const seen = new Set<string>();
  for (const setting of settings) {
    const name = setting.name.trim();
    if (!name) {
      return fail("Application setting names must not be empty.");
    }
    if (!settingNamePattern.test(name)) {
      return fail(`'${name}' isn't a valid application setting name. Use letters, numbers, periods and underscores.`);
    }
    if (seen.has(name.toLowerCase())) {
      return fail(`The application setting '${name}' is listed twice. Setting names are not case-sensitive.`);
    }
    seen.add(name.toLowerCase());
  }
  const cleaned = settings.map((item) => ({ name: item.name.trim(), value: item.value }));
  const production = { ...state.production, settings: cleaned };
  const change: ProdChange = {
    atMinute: state.clock,
    version: production.version,
    timeoutSetting: settingValue(production, TIMEOUT_SETTING),
    reason: "settings",
  };
  return {
    ok: true,
    state: {
      ...state,
      production,
      history: [...state.history, change],
      activity: [
        ...state.activity,
        {
          atMinute: state.clock,
          operation: "Update web app configuration",
          status: "Succeeded",
          initiatedBy: "you@example.com",
          detail: "Saved application settings. The app restarted to apply them.",
        },
      ],
    },
  };
}

/** How production is fixed right now, if it is. */
export function currentFix(state: IncidentState): "rollback" | "setting" | null {
  if (state.production.version === GOOD_VERSION && productionTimeout(state) >= GOOD_TIMEOUT_MS) {
    return "rollback";
  }
  if (state.production.version === BAD_VERSION && settingValue(state.production, TIMEOUT_SETTING)?.trim() === String(GOOD_TIMEOUT_MS)) {
    return "setting";
  }
  return null;
}

/** The minute production became (and stayed) healthy. */
export function fixedSince(state: IncidentState): number | null {
  if (!currentFix(state)) {
    return null;
  }
  let since = state.history[state.history.length - 1].atMinute;
  for (let index = state.history.length - 1; index >= 0; index -= 1) {
    const entry = state.history[index];
    if (timeoutFor(entry.version, entry.timeoutSetting) < GOOD_TIMEOUT_MS) {
      break;
    }
    since = entry.atMinute;
  }
  return since;
}

const resolvedAfterFix = (state: IncidentState) => {
  const since = fixedSince(state);
  return since === null ? undefined : state.alerts.find((alert) => alert.resolvedAt !== null && alert.resolvedAt > since);
};

/** The learner looked at the Alerts list. */
export function viewAlerts(state: IncidentState): IncidentState {
  if (state.resolvedSeen || !resolvedAfterFix(state)) {
    return state;
  }
  return { ...state, resolvedSeen: true };
}

/** Advances the simulated clock by 10 minutes and evaluates alert rules. */
export function refreshData(state: IncidentState, viewingAlerts = false): { state: IncidentState; message: string } {
  const advanced = evaluateAlerts({ ...state, clock: state.clock + REFRESH_MINUTES });
  const next = viewingAlerts ? viewAlerts(advanced) : advanced;
  const telemetry = telemetryFor(next);
  const rate = failureRate(telemetry, next.clock - 10, next.clock);
  const fired = next.alerts.filter((alert) => alert.firedAt === next.clock);
  const resolved = next.alerts.filter((alert) => alert.resolvedAt === next.clock);
  const parts = [`Simulated time is now ${formatClock(next.clock)}. Failed requests in the last 10 minutes: ${rate.toFixed(1)}%.`];
  for (const alert of fired) {
    parts.push(`Alert '${alert.rule}' fired.`);
  }
  for (const alert of resolved) {
    parts.push(`Alert '${alert.rule}' resolved.`);
  }
  const stillFired = next.alerts.filter((alert) => alert.resolvedAt === null && alert.firedAt !== next.clock);
  for (const alert of stillFired) {
    parts.push(`Alert '${alert.rule}' is still fired.`);
  }
  return { state: next, message: parts.join(" ") };
}

/* ---------------------------------------------------------------------- */
/* Tasks and project                                                      */
/* ---------------------------------------------------------------------- */

function labWorkbook(state: IncidentState): Workbook | undefined {
  const telemetry = telemetryFor(state);
  return state.workbooks.find((workbook) => {
    const coverage = workbookCoverage(workbook, telemetry);
    return (
      workbook.title.toLowerCase() === LAB_WORKBOOK.toLowerCase() &&
      workbook.resourceGroup === RESOURCE_GROUP &&
      coverage.requests &&
      coverage.failures &&
      coverage.responseTime
    );
  });
}

function workbookHint(state: IncidentState): string | null {
  const telemetry = telemetryFor(state);
  const named = state.workbooks.filter((workbook) => workbook.title.toLowerCase() === LAB_WORKBOOK.toLowerCase());
  if (named.length === 0) {
    if (state.workbooks.length > 0) {
      return `The workbook is saved as '${dyn(state.workbooks[state.workbooks.length - 1].title)}'. Save it with the title ${dyn(LAB_WORKBOOK)}.`;
    }
    return null;
  }
  const workbook = named[named.length - 1];
  if (workbook.resourceGroup !== RESOURCE_GROUP) {
    return `${dyn(LAB_WORKBOOK)} is saved in ${dyn(workbook.resourceGroup)}. Save it in ${dyn(RESOURCE_GROUP)} with the app's other resources, so access and cleanup follow the app.`;
  }
  const coverage = workbookCoverage(workbook, telemetry);
  const missing = [
    !coverage.requests && "request count (metric Server requests)",
    !coverage.failures && "failed requests (metric Failed requests)",
    !coverage.responseTime && "response time (metric Server response time)",
  ].filter(Boolean);
  return `${dyn(LAB_WORKBOOK)} is missing: ${dyn(missing.join(", "))}. Open it, choose Edit, add the chart and save again.`;
}

function alertHint(state: IncidentState): string | null {
  if (state.rules.length === 0) {
    if (state.actionGroups.length > 0 && !state.actionGroups.some((item) => item.name === LAB_ACTION_GROUP)) {
      return `Name the action group ${dyn(LAB_ACTION_GROUP)}.`;
    }
    return null;
  }
  return ruleProblem(state, state.rules[state.rules.length - 1]);
}

function logsHint(state: IncidentState): string | null {
  const last = state.queries[state.queries.length - 1];
  if (!last) {
    return null;
  }
  if (!last.ok) {
    return "The last query has an error. Read the message under the editor, fix it and select Run.";
  }
  if (last.tables.includes("requests") && !last.tables.includes("exceptions")) {
    return "Requests show where checkout fails (POST /api/checkout returns 500) but not why. Query the exceptions table, like: exceptions | summarize count() by type, outerMessage, application_Version";
  }
  if (!last.tables.includes("exceptions")) {
    return "Query the exceptions table: exceptions | summarize count() by type, outerMessage, application_Version";
  }
  if (!last.by.some((column) => INVESTIGATION_COLUMNS.includes(column))) {
    return "Group the exceptions so the pattern stands out: add | summarize count() by type, application_Version";
  }
  if (!last.foundPayment) {
    return last.rowCount === 0
      ? "The query returned no rows. Widen the time range, or remove filters that exclude the errors."
      : "Add type (or outerMessage) to the by clause, so the results name the exception.";
  }
  return null;
}

function traceHint(state: IncidentState): string | null {
  const last = state.transactions[state.transactions.length - 1];
  if (!last) {
    return state.mapViewed ? "Now open Transaction search, filter on result code 500 and open a POST /api/checkout request." : null;
  }
  if (last.resultCode === "404") {
    return `${dyn(last.name)} returned 404 because the product doesn't exist. That's normal noise. Filter on result code 500 and open a POST /api/checkout.`;
  }
  if (last.resultCode === "500") {
    return `That ${dyn(last.name)} failed on a SQL deadlock, a rare error that existed before the release. Open a failing POST /api/checkout instead.`;
  }
  return `That ${dyn(last.name)} succeeded. Filter on result code 500 and open a failing POST /api/checkout.`;
}

function fixHint(state: IncidentState): string | null {
  const fix = currentFix(state);
  const timeoutSetting = settingValue(state.production, TIMEOUT_SETTING);
  if (!fix) {
    if (timeoutSetting !== null && state.production.version === BAD_VERSION) {
      const value = timeoutSetting.trim();
      return /^\d+$/.test(value) && Number(value) > GOOD_TIMEOUT_MS
        ? `${dyn(TIMEOUT_SETTING)} is ${dyn(value)}. Use ${dyn(GOOD_TIMEOUT_MS)}, the value 2.4.0 ran with for weeks. A longer timeout keeps requests waiting and ties up worker threads when the gateway is slow.`
        : `${dyn(TIMEOUT_SETTING)} is '${dyn(value)}', so payments that take longer still time out. Use ${dyn(GOOD_TIMEOUT_MS)} (what 2.4.0 used), or swap the slots back to 2.4.0.`;
    }
    if (state.production.version === GOOD_VERSION) {
      return `Production runs ${dyn(GOOD_VERSION)} but its payment timeout is ${dyn(productionTimeout(state))} ms. Remove ${dyn(TIMEOUT_SETTING)} or set it to ${dyn(GOOD_TIMEOUT_MS)}.`;
    }
    return null;
  }
  if (state.rules.length === 0) {
    return "Production is fixed, but there's no alert rule to watch recover. Create the alert rule (task 2), then select Refresh until it resolves.";
  }
  const since = fixedSince(state) ?? state.clock;
  const firedAfterFix = state.alerts.some((alert) => alert.resolvedAt === null || alert.resolvedAt > since);
  if (!firedAfterFix) {
    return "The alert wasn't firing when you fixed production, so there's nothing to resolve. To watch a recovery, swap 2.5.0 back in, select Refresh until the alert fires, then swap again.";
  }
  const active = state.alerts.find((alert) => alert.resolvedAt === null);
  if (active) {
    const rule = state.rules.find((item) => item.name === active.rule);
    if (rule && !rule.autoResolve) {
      return `'${dyn(rule.name)}' has Automatically resolve alerts turned off, so it stays fired. Create the rule with it turned on.`;
    }
    return `Production is fixed. Select Refresh (simulated, +10 min) in Application Insights until '${dyn(active.rule)}' shows Resolved. The rule looks back ${dyn(rule?.lookback ?? 15)} minutes, so it needs that much healthy data.`;
  }
  return "The alert resolved. Open Alerts in Application Insights or Monitor to confirm it shows Resolved.";
}

export function incidentResponseAzureTasks(state: IncidentState): LabTask[] {
  const fix = currentFix(state);
  return [
    {
      id: "build-workbook",
      title: "Build an operations workbook",
      detail: `In ${AI_NAME}, open Workbooks and select + New. Use Add > Add metric (or Add query) for Server requests, Failed requests and Server response time. Select Done editing, then Save it as ${LAB_WORKBOOK} in ${RESOURCE_GROUP}.`,
      done: Boolean(labWorkbook(state)),
      hint: labWorkbook(state) ? null : workbookHint(state),
    },
    {
      id: "create-alert",
      title: "Alert on failed requests",
      detail: `Open Alerts and select + Create > Alert rule. Scope ${AI_NAME}; condition Custom log search with requests | summarize failRate = 100.0 * countif(success == false) / count() by bin(timestamp, 5m), measure failRate, Average, Greater than 5, every 5 minutes with a 15-minute lookback. Create action group ${LAB_ACTION_GROUP} that emails on-call. Severity 1 - Error, name ${LAB_ALERT}.`,
      done: Boolean(labRule(state)),
      hint: labRule(state) ? null : alertHint(state),
    },
    {
      id: "investigate-logs",
      title: "Find the errors with KQL",
      detail: "Open Logs and query the exceptions, grouped so the pattern shows, for example exceptions | summarize count() by type, outerMessage, application_Version. Then try | summarize count() by bin(timestamp, 5m) to see when they started.",
      done: state.queries.some(isInvestigation),
      hint: state.queries.some(isInvestigation) ? null : logsHint(state),
    },
    {
      id: "trace-request",
      title: "Trace a slow request",
      detail: `Open Application map and select the ${PAYMENTS_HOST} dependency. Then open Transaction search, filter on result code 500 and open a failing POST /api/checkout to see its end-to-end transaction details.`,
      done: state.transactions.some((item) => item.failedPayment),
      hint: state.transactions.some((item) => item.failedPayment) ? null : traceHint(state),
    },
    {
      id: "fix-and-verify",
      title: "Fix the problem and verify recovery",
      detail: `In App Services, open ${APP_NAME} > Deployment slots and swap ${STAGING_NAME} (${GOOD_VERSION}) back into production. Then select Refresh (simulated, +10 min) in Application Insights until the alert shows Resolved in Alerts.`,
      done: Boolean(fix) && state.resolvedSeen && Boolean(resolvedAfterFix(state)),
      hint: Boolean(fix) && state.resolvedSeen && resolvedAfterFix(state) ? null : fixHint(state),
    },
  ];
}

export function conditionSummary(condition: AlertCondition): string {
  const symbol = (operator: Operator) => OPERATORS.find((item) => item.value === operator)!.symbol;
  if (condition.kind === "metric") {
    const label = `${metricInfo(condition.metric).label} (${condition.aggregation})`;
    return condition.thresholdType === "dynamic"
      ? `${label}, dynamic threshold, ${condition.sensitivity.toLowerCase()} sensitivity`
      : `${label} ${symbol(condition.operator)} ${condition.threshold}`;
  }
  return `Custom log search: ${condition.aggregation} of ${condition.measure} ${symbol(condition.operator)} ${condition.threshold}`;
}

export function incidentResponseAzureProjectResources(state: IncidentState): ProjectResource[] {
  const telemetry = telemetryFor(state);
  const workbook = labWorkbook(state) ?? state.workbooks[state.workbooks.length - 1];
  const rule = labRule(state) ?? state.rules[state.rules.length - 1];
  const group = state.actionGroups.find((item) => item.name === LAB_ACTION_GROUP) ?? state.actionGroups[0];
  const query = [...state.queries].reverse().find(isInvestigation);
  const incidentRate = failureRate(telemetry, SWAP_MINUTE, 0);
  const fix = currentFix(state);
  const since = fixedSince(state);
  const resolved = resolvedAfterFix(state);
  const recoveredRate = since !== null ? failureRate(telemetry, Math.max(since, telemetry.clock - 20), telemetry.clock) : null;
  return [
    {
      label: "Workbook",
      value: workbook
        ? `${workbook.title} (${workbook.resourceGroup}): ${workbook.items
            .filter((item) => item.kind !== "text")
            .map((item, position) => workbookItemTitle(item, position))
            .join(", ")}`
        : "Not created",
    },
    {
      label: "Alert rule",
      value: rule
        ? `${rule.name} (Sev ${rule.severity}) on ${rule.scope}: ${conditionSummary(rule.condition)}, every ${rule.frequency} minutes over ${rule.lookback} minutes`
        : "Not created",
    },
    {
      label: "Action group",
      value: group ? `${group.name} (${group.displayName}): email ${group.notifications.map((item) => item.email).join(", ") || "none"}` : "Not created",
    },
    { label: "Key KQL query", value: query ? query.query.replace(/\s+/g, " ") : "Not run" },
    {
      label: "Root cause",
      value: `Build ${BAD_VERSION}, swapped into production at ${formatClock(SWAP_MINUTE)}, lowered the payment client timeout from ${GOOD_TIMEOUT_MS} ms to ${BAD_TIMEOUT_MS} ms. ${incidentRate.toFixed(1)}% of requests failed with PaymentGatewayTimeoutException on POST /charge to ${PAYMENTS_HOST}.`,
    },
    {
      label: "Fix",
      value:
        fix === "rollback"
          ? `Swapped ${STAGING_NAME} (${GOOD_VERSION}) back into production at ${formatClock(since ?? state.clock)}`
          : fix === "setting"
            ? `Set ${TIMEOUT_SETTING} = ${GOOD_TIMEOUT_MS} on production at ${formatClock(since ?? state.clock)} (kept ${BAD_VERSION})`
            : "Not fixed",
    },
    {
      label: "Recovery",
      value:
        resolved && recoveredRate !== null
          ? `Failed requests fell from ${incidentRate.toFixed(1)}% to ${recoveredRate.toFixed(1)}%. ${resolved.rule} resolved at ${formatClock(resolved.resolvedAt!)}.`
          : "Not verified",
    },
  ];
}
