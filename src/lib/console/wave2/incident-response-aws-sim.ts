import { dyn } from "../../labs/guide-text";
/**
 * Lab 11 on AWS: a production incident on the checkout API, simulated.
 *
 * API Gateway (checkout-api) sends each checkout to the Lambda function
 * checkout-api through its live alias, and the function charges the card on
 * payments.example.com. 40 minutes before the lab starts, version 8 was
 * published and live moved from version 7 to 8. Version 8 lowered the payment
 * client timeout from 3000 ms to 300 ms, so the slow charges (about 22%) time
 * out three times and fail with PaymentGatewayTimeout.
 *
 * Everything comes from one seeded dataset: one request record per checkout,
 * per minute, for the last three hours. Metrics, log events and traces are all
 * derived from those records, so the dashboard, the alarm, Logs Insights and
 * the trace map agree with each other. Time only moves when the learner
 * chooses Refresh (10 simulated minutes), so tests are deterministic.
 */

import type { LabTask } from "@/lib/labs/project";
import type { ProjectResource } from "@/lib/labs/types";

export const ACCOUNT_ID = "123456789012";
export const REGION = "us-east-1";
export const REGION_LABEL = "US East (N. Virginia)";

export const LAB_API = "checkout-api";
export const LAB_FUNCTION = "checkout-api";
export const LAB_ALIAS = "live";
export const LAB_DASHBOARD = "checkout-ops";
export const LAB_ALARM = "checkout-error-rate";
export const LAB_TOPIC = "checkout-oncall";
export const LAB_LOG_GROUP = "/aws/lambda/checkout-api";
export const PAYMENTS_HOST = "payments.example.com";
export const API_ID = "k7r2m9x4qa";
export const API_LOG_GROUP = `API-Gateway-Execution-Logs_${API_ID}/prod`;
export const CATALOG_LOG_GROUP = "/aws/lambda/catalog-api";
export const CHECKOUT_URL = `https://${API_ID}.execute-api.${REGION}.amazonaws.com/prod/checkout`;

/** Minute 0 of the dataset. The lab starts 180 minutes later, at 15:00 UTC. */
export const START_MS = Date.UTC(2025, 2, 14, 12, 0, 0);
/** Version 8 went live at 14:20 UTC. */
export const DEPLOY_MINUTE = 140;
export const INITIAL_CLOCK = 180;
export const REFRESH_MINUTES = 10;
/** The healthy version the learner rolls back to. */
export const GOOD_VERSION = "7";
export const BAD_VERSION = "8";

/* ------------------------------------------------------------------------ */
/* Time                                                                      */
/* ------------------------------------------------------------------------ */

const pad = (value: number, size = 2) => String(value).padStart(size, "0");

export function minuteMs(minute: number): number {
  return START_MS + minute * 60_000;
}

/** "14:20" */
export function formatMinute(minute: number): string {
  const date = new Date(minuteMs(minute));
  return `${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())}`;
}

/** "2025-03-14 14:20 UTC" */
export function formatMinuteFull(minute: number): string {
  const date = new Date(minuteMs(minute));
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())} ${formatMinute(minute)} UTC`;
}

/** "2025-03-14 14:59:12.345", like Logs Insights shows @timestamp. */
export function formatTimestamp(ms: number): string {
  const date = new Date(ms);
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())} ${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())}:${pad(date.getUTCSeconds())}.${pad(date.getUTCMilliseconds(), 3)}`;
}

/** "14/03/25 14:59:00", the datapoint format in alarm state reasons. */
function formatDatapointTime(minute: number): string {
  const date = new Date(minuteMs(minute));
  return `${pad(date.getUTCDate())}/${pad(date.getUTCMonth() + 1)}/${String(date.getUTCFullYear()).slice(2)} ${formatMinute(minute)}:00`;
}

/* ------------------------------------------------------------------------ */
/* Deterministic randomness                                                  */
/* ------------------------------------------------------------------------ */

function fmix(value: number): number {
  let h = value;
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return h >>> 0;
}

/** A number in [0, 1) that only depends on the parts. */
export function seeded(...parts: number[]): number {
  let h = 0x9747b28c;
  for (const part of parts) {
    h = fmix(h ^ Math.imul(Math.round(part) | 0, 0xcc9e2d51));
    h = (Math.imul(h ^ (h >>> 15), 0x1b873593) + 0xe6546b64) | 0;
  }
  return fmix(h) / 4294967296;
}

function seededHex(length: number, ...parts: number[]): string {
  let out = "";
  let index = 0;
  while (out.length < length) {
    out += Math.floor(seeded(...parts, index) * 0x10000)
      .toString(16)
      .padStart(4, "0");
    index += 1;
  }
  return out.slice(0, length);
}

/* ------------------------------------------------------------------------ */
/* State                                                                     */
/* ------------------------------------------------------------------------ */

export type ServiceName = "checkout-api" | "catalog-api";
export const SERVICES: ServiceName[] = ["checkout-api", "catalog-api"];
const SERVICE_SEED: Record<ServiceName, number> = { "checkout-api": 101, "catalog-api": 202 };

export interface AliasRouting {
  version: string;
  additionalVersion: string | null;
  /** Percent of traffic on the additional version. */
  additionalWeight: number;
}

export interface AliasChange {
  minute: number;
  routing: AliasRouting;
}

export interface FunctionAlias {
  name: string;
  description: string;
  routing: AliasRouting;
  /** Every routing the alias had, oldest first. Requests use the one active at their minute. */
  history: AliasChange[];
}

export interface FunctionVersion {
  version: string;
  description: string;
  publishedMinute: number;
  paymentTimeoutMs: number;
  codeSha: string;
}

export interface LambdaFunction {
  name: ServiceName;
  description: string;
  runtime: string;
  handler: string;
  memoryMb: number;
  timeoutSec: number;
  lastModifiedMinute: number;
  /** The unpublished code's payment client timeout ($LATEST). */
  latestPaymentTimeoutMs: number;
  versions: FunctionVersion[];
  aliases: FunctionAlias[];
}

export type Namespace = "AWS/ApiGateway" | "AWS/Lambda";
export type DimensionName = "ApiName" | "FunctionName";
export interface MetricRef {
  namespace: Namespace;
  metricName: string;
  dimensionName: DimensionName;
  dimensionValue: string;
}
export type Statistic = "Average" | "Sum" | "SampleCount" | "Minimum" | "Maximum" | "p50" | "p90" | "p99";
export const STATISTICS: Statistic[] = ["Average", "Sum", "SampleCount", "Minimum", "Maximum", "p50", "p90", "p99"];
export const PERIODS: Array<{ minutes: number; label: string }> = [
  { minutes: 1, label: "1 minute" },
  { minutes: 5, label: "5 minutes" },
  { minutes: 15, label: "15 minutes" },
  { minutes: 60, label: "1 hour" },
];
export const periodLabel = (minutes: number) => PERIODS.find((period) => period.minutes === minutes)?.label ?? `${minutes} minutes`;

export interface WidgetMetric {
  ref: MetricRef;
  stat: Statistic;
}

export type WidgetType = "line" | "stacked" | "number" | "bar";
export const WIDGET_TYPES: Array<{ value: WidgetType; label: string; description: string }> = [
  { value: "line", label: "Line", description: "Compare metrics over time" },
  { value: "stacked", label: "Stacked area", description: "Compare the total over time" },
  { value: "number", label: "Number", description: "Instantly see the latest value for a metric" },
  { value: "bar", label: "Bar", description: "Compare categories of data" },
];

export interface Widget {
  id: string;
  type: WidgetType;
  title: string;
  period: number;
  metrics: WidgetMetric[];
}

export interface Dashboard {
  name: string;
  widgets: Widget[];
  createdMinute: number;
  savedMinute: number | null;
  unsaved: boolean;
}

export interface AlarmQueryMetric {
  id: string;
  ref: MetricRef;
  stat: Statistic;
}

export interface AlarmMetricSpec {
  metrics: AlarmQueryMetric[];
  expression: { id: string; expression: string; label: string } | null;
  /** The metric or expression id the alarm watches. */
  returnId: string;
  period: number;
}

export type Comparison = "GreaterThanThreshold" | "GreaterThanOrEqualToThreshold" | "LessThanOrEqualToThreshold" | "LessThanThreshold";
export const COMPARISONS: Array<{ value: Comparison; label: string; symbol: string; word: string }> = [
  { value: "GreaterThanThreshold", label: "Greater", symbol: ">", word: "greater than" },
  { value: "GreaterThanOrEqualToThreshold", label: "Greater/Equal", symbol: ">=", word: "greater than or equal to" },
  { value: "LessThanOrEqualToThreshold", label: "Lower/Equal", symbol: "<=", word: "less than or equal to" },
  { value: "LessThanThreshold", label: "Lower", symbol: "<", word: "less than" },
];
export type MissingData = "missing" | "notBreaching" | "breaching" | "ignore";
export const MISSING_DATA: Array<{ value: MissingData; label: string }> = [
  { value: "missing", label: "Treat missing data as missing" },
  { value: "notBreaching", label: "Treat missing data as good (not breaching threshold)" },
  { value: "breaching", label: "Treat missing data as bad (breaching threshold)" },
  { value: "ignore", label: "Ignore (maintain the alarm state)" },
];

export type AlarmStateValue = "OK" | "ALARM" | "INSUFFICIENT_DATA";
export const ALARM_STATE_LABEL: Record<AlarmStateValue, string> = { OK: "OK", ALARM: "In alarm", INSUFFICIENT_DATA: "Insufficient data" };

export interface AlarmAction {
  trigger: AlarmStateValue;
  topic: string;
}

export interface AlarmHistoryItem {
  minute: number;
  type: "Configuration update" | "State update" | "Action";
  summary: string;
  from?: AlarmStateValue;
  to?: AlarmStateValue;
}

export interface Alarm {
  name: string;
  description: string;
  spec: AlarmMetricSpec;
  comparison: Comparison;
  threshold: number;
  datapoints: number;
  evaluationPeriods: number;
  missingData: MissingData;
  actions: AlarmAction[];
  state: AlarmStateValue;
  stateReason: string;
  stateMinute: number;
  createdMinute: number;
  history: AlarmHistoryItem[];
}

export interface Topic {
  name: string;
  emails: string[];
}

export interface QueryRun {
  id: number;
  logGroups: string[];
  query: string;
  rangeMinutes: number;
  endMinute: number;
  matched: number;
  scanned: number;
  filtersErrors: boolean;
  groupBy: string[];
  findsTimeout: boolean;
}

export interface TestInvocation {
  status: "Succeeded" | "Failed";
  response: string;
  logs: string;
  durationMs: number;
  requestId: string;
}

export interface IncidentState {
  clock: number;
  dashboards: Dashboard[];
  alarms: Alarm[];
  topics: Topic[];
  functions: LambdaFunction[];
  queries: QueryRun[];
  openedTraces: string[];
  /** The first trace the learner opened that shows the payments timeout. */
  timeoutTrace: string | null;
  /** The last failing trace the learner opened, for hints. */
  lastFailingTrace: string | null;
  observedRecovery: { alarm: string; minute: number } | null;
  latestConfigEdited: boolean;
  testInvocations: number;
  lastTest: TestInvocation | null;
  widgetCounter: number;
}

export type SimResult = { ok: true; state: IncidentState } | { ok: false; error: string };
const ok = (state: IncidentState): SimResult => ({ ok: true, state });
const fail = (error: string): SimResult => ({ ok: false, error });

export const functionArn = (name: string, qualifier?: string) => `arn:aws:lambda:${REGION}:${ACCOUNT_ID}:function:${name}${qualifier ? `:${qualifier}` : ""}`;
export const topicArn = (name: string) => `arn:aws:sns:${REGION}:${ACCOUNT_ID}:${name}`;
export const alarmArn = (name: string) => `arn:aws:cloudwatch:${REGION}:${ACCOUNT_ID}:alarm:${name}`;
export const logGroupArn = (name: string) => `arn:aws:logs:${REGION}:${ACCOUNT_ID}:log-group:${name}:*`;

/* ------------------------------------------------------------------------ */
/* Lambda code                                                               */
/* ------------------------------------------------------------------------ */

export function handlerCode(paymentTimeoutMs: number): string {
  return `import { PaymentsClient } from "./payments-client.mjs";

// Charges the card for each checkout on the payments service.
const payments = new PaymentsClient({
  baseUrl: "https://${PAYMENTS_HOST}",
  timeoutMs: ${paymentTimeoutMs},
  maxAttempts: 3,
  backoffMs: 100,
});

const VERSION = process.env.AWS_LAMBDA_FUNCTION_VERSION;

export const handler = async (event) => {
  const order = JSON.parse(event.body ?? "{}");
  const started = Date.now();
  try {
    const charge = await payments.post("/charge", {
      orderId: order.orderId,
      amount: order.amount,
      idempotencyKey: order.orderId,
    });
    log("INFO", "Charge succeeded", { statusCode: 200, started });
    return { statusCode: 200, body: JSON.stringify({ chargeId: charge.id }) };
  } catch (error) {
    // PaymentGatewayTimeout or PaymentGatewayError from the client.
    log("ERROR", error.message, { errorType: error.name, statusCode: 502, started });
    throw error;
  }
};

function log(level, message, { started, ...fields }) {
  console.log(JSON.stringify({
    level,
    message,
    version: VERSION,
    durationMs: Date.now() - started,
    requestId: globalThis.awslambda?.requestId,
    ...fields,
  }));
}
`;
}

/* ------------------------------------------------------------------------ */
/* Initial state                                                             */
/* ------------------------------------------------------------------------ */

const DAY = 1440;

function checkoutVersions(): FunctionVersion[] {
  const descriptions = [
    "Initial checkout handler",
    "Send order confirmation events",
    "Retry payments up to 3 times",
    "Add tax calculation",
    "Structured JSON logs",
    "Upgrade to Node.js 22.x",
    "Add idempotency keys to charges",
    "Payment client: fail fast on slow charges",
  ];
  return descriptions.map((description, index) => {
    const number = index + 1;
    return {
      version: String(number),
      description,
      publishedMinute: number === 8 ? DEPLOY_MINUTE : -DAY * (2 + (7 - number) * 6) + 95,
      paymentTimeoutMs: number === 8 ? 300 : 3000,
      codeSha: `${seededHex(8, 7, number)}${seededHex(8, 8, number)}`,
    };
  });
}

const ROUTE_TO = (version: string): AliasRouting => ({ version, additionalVersion: null, additionalWeight: 0 });

export function createInitialIncidentState(): IncidentState {
  const checkoutVersionsList = checkoutVersions();
  const catalogVersions: FunctionVersion[] = ["1", "2"].map((version, index) => ({
    version,
    description: index === 0 ? "Product listing" : "Cache product images",
    publishedMinute: -DAY * (20 - index * 9),
    paymentTimeoutMs: 3000,
    codeSha: `${seededHex(8, 9, index)}${seededHex(8, 10, index)}`,
  }));
  const catalogAlarmSpec: AlarmMetricSpec = {
    metrics: [{ id: "m1", ref: { namespace: "AWS/ApiGateway", metricName: "Latency", dimensionName: "ApiName", dimensionValue: "catalog-api" }, stat: "p99" }],
    expression: null,
    returnId: "m1",
    period: 5,
  };
  const state: IncidentState = {
    clock: INITIAL_CLOCK,
    dashboards: [],
    alarms: [],
    topics: [{ name: "platform-alerts", emails: ["platform-team@example.com"] }],
    functions: [
      {
        name: "checkout-api",
        description: "Charges the card for each checkout",
        runtime: "Node.js 22.x",
        handler: "index.handler",
        memoryMb: 512,
        timeoutSec: 10,
        lastModifiedMinute: DEPLOY_MINUTE - 6,
        latestPaymentTimeoutMs: 300,
        versions: checkoutVersionsList,
        aliases: [
          {
            name: LAB_ALIAS,
            description: "Production traffic from API Gateway",
            routing: ROUTE_TO(BAD_VERSION),
            history: [
              { minute: checkoutVersionsList[6].publishedMinute, routing: ROUTE_TO(GOOD_VERSION) },
              { minute: DEPLOY_MINUTE, routing: ROUTE_TO(BAD_VERSION) },
            ],
          },
        ],
      },
      {
        name: "catalog-api",
        description: "Lists products for the shop",
        runtime: "Node.js 22.x",
        handler: "index.handler",
        memoryMb: 256,
        timeoutSec: 6,
        lastModifiedMinute: catalogVersions[1].publishedMinute,
        latestPaymentTimeoutMs: 3000,
        versions: catalogVersions,
        aliases: [{ name: LAB_ALIAS, description: "Production traffic", routing: ROUTE_TO("2"), history: [{ minute: catalogVersions[1].publishedMinute, routing: ROUTE_TO("2") }] }],
      },
    ],
    queries: [],
    openedTraces: [],
    timeoutTrace: null,
    lastFailingTrace: null,
    observedRecovery: null,
    latestConfigEdited: false,
    testInvocations: 0,
    lastTest: null,
    widgetCounter: 0,
  };
  // An existing, healthy alarm, so the alarms list isn't empty.
  const catalogAlarm: Alarm = {
    name: "catalog-api-latency",
    description: "p99 latency of the catalog API",
    spec: catalogAlarmSpec,
    comparison: "GreaterThanThreshold",
    threshold: 500,
    datapoints: 3,
    evaluationPeriods: 3,
    missingData: "missing",
    actions: [{ trigger: "ALARM", topic: "platform-alerts" }],
    state: "OK",
    stateReason: "",
    stateMinute: 12,
    createdMinute: -DAY * 30,
    history: [{ minute: -DAY * 30, type: "Configuration update", summary: 'Alarm "catalog-api-latency" created' }],
  };
  const evaluation = evaluateAlarm(state, catalogAlarm, INITIAL_CLOCK);
  catalogAlarm.state = evaluation.value;
  catalogAlarm.stateReason = evaluation.reason;
  state.alarms = [catalogAlarm];
  return state;
}

/* ------------------------------------------------------------------------ */
/* Lookups                                                                   */
/* ------------------------------------------------------------------------ */

export const findFunction = (state: IncidentState, name: string) => state.functions.find((fn) => fn.name === name);
export const findAlias = (fn: LambdaFunction, name: string) => fn.aliases.find((alias) => alias.name === name);
export const findDashboard = (state: IncidentState, name: string) => state.dashboards.find((dashboard) => dashboard.name === name);
export const findAlarm = (state: IncidentState, name: string) => state.alarms.find((alarm) => alarm.name === name);
export const findTopic = (state: IncidentState, name: string) => state.topics.find((topic) => topic.name === name);

function liveAlias(state: IncidentState, service: ServiceName = "checkout-api"): FunctionAlias | undefined {
  const fn = findFunction(state, service);
  return fn ? findAlias(fn, LAB_ALIAS) : undefined;
}

export function routingAt(alias: FunctionAlias, minute: number): AliasRouting {
  let routing = alias.history[0]?.routing ?? alias.routing;
  for (const change of alias.history) {
    if (change.minute <= minute) {
      routing = change.routing;
    }
  }
  return routing;
}

export function routingLabel(routing: AliasRouting): string {
  if (routing.additionalVersion && routing.additionalWeight > 0) {
    return `version ${routing.version} (${100 - routing.additionalWeight}%) and version ${routing.additionalVersion} (${routing.additionalWeight}%)`;
  }
  return `version ${routing.version}`;
}

function versionTimeout(fn: LambdaFunction, version: string): number {
  if (version === "$LATEST") {
    return fn.latestPaymentTimeoutMs;
  }
  return fn.versions.find((entry) => entry.version === version)?.paymentTimeoutMs ?? 3000;
}

/** Share of traffic, from 0 to 1, that runs code with the 300 ms payment timeout. */
function brokenShare(fn: LambdaFunction, routing: AliasRouting): number {
  const primaryBroken = versionTimeout(fn, routing.version) < 1000 ? 1 : 0;
  if (!routing.additionalVersion || routing.additionalWeight <= 0) {
    return primaryBroken;
  }
  const extraBroken = versionTimeout(fn, routing.additionalVersion) < 1000 ? 1 : 0;
  const weight = routing.additionalWeight / 100;
  return primaryBroken * (1 - weight) + extraBroken * weight;
}

/* ------------------------------------------------------------------------ */
/* The seeded requests                                                       */
/* ------------------------------------------------------------------------ */

export type ChargeOutcome = "ok" | "timeout" | "unavailable" | "declined";

export interface ChargeCall {
  attempt: number;
  startMs: number;
  durationMs: number;
  outcome: ChargeOutcome;
}

export interface RequestRecord {
  service: ServiceName;
  minute: number;
  index: number;
  timestampMs: number;
  requestId: string;
  version: string;
  status: number;
  level: "INFO" | "ERROR";
  message: string;
  errorType: string | null;
  /** Lambda duration. */
  durationMs: number;
  /** API Gateway latency (the function plus the gateway's own time). */
  latencyMs: number;
  charges: ChargeCall[];
}

export function requestCount(service: ServiceName, minute: number): number {
  const seed = SERVICE_SEED[service];
  const jitter = (seeded(seed, minute, 0, 9) - 0.5) * 16;
  if (service === "checkout-api") {
    return Math.max(60, Math.round(120 + 25 * Math.sin((2 * Math.PI * (minute + 30)) / 180) + jitter));
  }
  return Math.max(30, Math.round(60 + 10 * Math.sin((2 * Math.PI * minute) / 240) + jitter / 2));
}

function requestId(seed: number, minute: number, index: number): string {
  const raw = seededHex(32, seed, minute, index, 11);
  return `${raw.slice(0, 8)}-${raw.slice(8, 12)}-4${raw.slice(13, 16)}-a${raw.slice(17, 20)}-${raw.slice(20, 32)}`;
}

/** One checkout or catalog request, from its seed. Pure: the same inputs give the same request. */
export function buildRequest(fn: LambdaFunction, routing: AliasRouting, minute: number, index: number, count: number, seedOverride?: number): RequestRecord {
  const service = fn.name;
  const seed = seedOverride ?? SERVICE_SEED[service];
  // Requests start early enough in their minute to finish (and log) before it ends.
  const offset = Math.floor((index * 58_000) / Math.max(count, 1)) + Math.floor(seeded(seed, minute, index, 8) * 400);
  const timestampMs = minuteMs(minute) + offset;
  const version =
    routing.additionalVersion && routing.additionalWeight > 0 && seeded(seed, minute, index, 5) * 100 < routing.additionalWeight
      ? routing.additionalVersion
      : routing.version;
  const id = requestId(seed, minute, index);
  const overhead = 28 + Math.round(seeded(seed, minute, index, 6) * 18);
  const gateway = 10 + Math.round(seeded(seed, minute, index, 7) * 8);

  if (service === "catalog-api") {
    const duration = 30 + Math.round(seeded(seed, minute, index, 2) ** 2 * 90);
    const missing = seeded(seed, minute, index, 4) < 0.01;
    return {
      service,
      minute,
      index,
      timestampMs,
      requestId: id,
      version,
      status: missing ? 404 : 200,
      level: "INFO",
      message: missing ? "Product not found" : "Listed products",
      errorType: null,
      durationMs: duration,
      latencyMs: duration + gateway,
      charges: [],
    };
  }

  const slow = seeded(seed, minute, index, 1) < 0.22;
  const spread = seeded(seed, minute, index, 2);
  const chargeMs = slow ? 330 + Math.round(spread * 230) : 85 + Math.round(spread * spread * 175);
  const timeout = versionTimeout(fn, version);
  let status = 200;
  let level: "INFO" | "ERROR" = "INFO";
  let message = "Charge succeeded";
  let errorType: string | null = null;
  let charges: ChargeCall[];

  if (seeded(seed, minute, index, 3) < 0.003) {
    charges = [{ attempt: 1, startMs: 20, durationMs: 40 + Math.round(spread * 50), outcome: "unavailable" }];
    status = 502;
    level = "ERROR";
    message = "Payments service returned 503 Service Unavailable";
    errorType = "PaymentGatewayError";
  } else if (chargeMs > timeout) {
    charges = [0, 1, 2].map((attempt) => ({ attempt: attempt + 1, startMs: 20 + attempt * (timeout + 100), durationMs: timeout, outcome: "timeout" as const }));
    status = 502;
    level = "ERROR";
    message = `Payment request timed out after ${timeout} ms (3 attempts)`;
    errorType = "PaymentGatewayTimeout";
  } else if (seeded(seed, minute, index, 4) < 0.012) {
    charges = [{ attempt: 1, startMs: 20, durationMs: chargeMs, outcome: "declined" }];
    status = 402;
    message = "Card declined by issuer";
  } else {
    charges = [{ attempt: 1, startMs: 20, durationMs: chargeMs, outcome: "ok" }];
  }
  const last = charges[charges.length - 1];
  const durationMs = last.startMs + last.durationMs + overhead;
  return {
    service,
    minute,
    index,
    timestampMs,
    requestId: id,
    version,
    status,
    level,
    message,
    errorType,
    durationMs,
    latencyMs: durationMs + gateway,
    charges,
  };
}

const requestCache = new Map<string, RequestRecord[]>();

/** Every request a service handled in one minute. Minutes outside the dataset have none. */
export function minuteRequests(state: IncidentState, service: ServiceName, minute: number): RequestRecord[] {
  if (minute < 0 || minute >= state.clock) {
    return [];
  }
  const fn = findFunction(state, service);
  const alias = fn && findAlias(fn, LAB_ALIAS);
  if (!fn || !alias) {
    return [];
  }
  const routing = routingAt(alias, minute);
  const key = `${service}|${minute}|${routing.version}|${routing.additionalVersion}|${routing.additionalWeight}|${versionTimeout(fn, routing.version)}`;
  const cached = requestCache.get(key);
  if (cached) {
    return cached;
  }
  const count = requestCount(service, minute);
  const records = Array.from({ length: count }, (_, index) => buildRequest(fn, routing, minute, index, count));
  if (requestCache.size > 4000) {
    requestCache.clear();
  }
  requestCache.set(key, records);
  return records;
}

/** Percent of checkout requests that failed with a 5xx between two minutes. */
export function errorRateBetween(state: IncidentState, from: number, to: number): number {
  let total = 0;
  let errors = 0;
  for (let minute = Math.max(0, from); minute < Math.min(to, state.clock); minute += 1) {
    for (const request of minuteRequests(state, "checkout-api", minute)) {
      total += 1;
      if (request.status >= 500) {
        errors += 1;
      }
    }
  }
  return total === 0 ? 0 : (100 * errors) / total;
}

/* ------------------------------------------------------------------------ */
/* Metrics                                                                   */
/* ------------------------------------------------------------------------ */

export const METRICS: Record<Namespace, { dimension: DimensionName; metrics: Array<{ name: string; unit: string }> }> = {
  "AWS/ApiGateway": {
    dimension: "ApiName",
    metrics: [
      { name: "Count", unit: "Count" },
      { name: "5XXError", unit: "Count" },
      { name: "4XXError", unit: "Count" },
      { name: "Latency", unit: "Milliseconds" },
      { name: "IntegrationLatency", unit: "Milliseconds" },
    ],
  },
  "AWS/Lambda": {
    dimension: "FunctionName",
    metrics: [
      { name: "Invocations", unit: "Count" },
      { name: "Errors", unit: "Count" },
      { name: "Duration", unit: "Milliseconds" },
      { name: "Throttles", unit: "Count" },
      { name: "ConcurrentExecutions", unit: "Count" },
    ],
  },
};
export const NAMESPACES: Namespace[] = ["AWS/ApiGateway", "AWS/Lambda"];

/** Every metric in the metrics browser, for both services. */
export function metricCatalog(namespace: Namespace): MetricRef[] {
  const entry = METRICS[namespace];
  return SERVICES.flatMap((service) =>
    entry.metrics.map((metric) => ({ namespace, metricName: metric.name, dimensionName: entry.dimension, dimensionValue: service })),
  );
}

export const metricKey = (ref: MetricRef) => `${ref.namespace}|${ref.metricName}|${ref.dimensionName}|${ref.dimensionValue}`;
export const metricUnit = (ref: MetricRef) => METRICS[ref.namespace].metrics.find((metric) => metric.name === ref.metricName)?.unit ?? "None";

function metricSamples(state: IncidentState, ref: MetricRef, minute: number): number[] {
  const service = SERVICES.find((name) => name === ref.dimensionValue);
  if (!service) {
    return [];
  }
  const requests = minuteRequests(state, service, minute);
  switch (ref.metricName) {
    case "Count":
    case "Invocations":
      return requests.map(() => 1);
    case "5XXError":
    case "Errors":
      return requests.map((request) => (request.status >= 500 ? 1 : 0));
    case "4XXError":
      return requests.map((request) => (request.status >= 400 && request.status < 500 ? 1 : 0));
    case "Latency":
      return requests.map((request) => request.latencyMs);
    case "IntegrationLatency":
    case "Duration":
      return requests.map((request) => request.durationMs);
    case "Throttles":
      return requests.map(() => 0);
    case "ConcurrentExecutions": {
      if (requests.length === 0) return [];
      const busy = requests.reduce((sum, request) => sum + request.durationMs, 0);
      return [Math.max(1, Math.round((busy / 60_000) * 1.6))];
    }
    default:
      return [];
  }
}

export function statValue(values: number[], stat: Statistic): number | null {
  if (values.length === 0) {
    return null;
  }
  switch (stat) {
    case "Sum":
      return values.reduce((sum, value) => sum + value, 0);
    case "Average":
      return values.reduce((sum, value) => sum + value, 0) / values.length;
    case "SampleCount":
      return values.length;
    case "Minimum":
      return Math.min(...values);
    case "Maximum":
      return Math.max(...values);
    default: {
      const percent = Number(stat.slice(1));
      const sorted = [...values].sort((a, b) => a - b);
      return sorted[Math.max(0, Math.ceil((percent / 100) * sorted.length) - 1)];
    }
  }
}

export interface Datapoint {
  minute: number;
  value: number | null;
}

/** One value per period, from `from` (rounded down to the period) to `to`, exclusive. */
export function metricSeries(state: IncidentState, ref: MetricRef, stat: Statistic, period: number, from: number, to: number): Datapoint[] {
  const points: Datapoint[] = [];
  const start = Math.floor(from / period) * period;
  for (let bucket = start; bucket < to; bucket += period) {
    const values: number[] = [];
    for (let minute = bucket; minute < Math.min(bucket + period, to); minute += 1) {
      values.push(...metricSamples(state, ref, minute));
    }
    points.push({ minute: bucket, value: statValue(values, stat) });
  }
  return points;
}

/* ------------------------------------------------------------------------ */
/* Tokenizer and condition parser, shared by Logs Insights and X-Ray         */
/* ------------------------------------------------------------------------ */

type Token =
  | { type: "word"; value: string }
  | { type: "num"; value: number }
  | { type: "str"; value: string }
  | { type: "regex"; value: string; flags: string }
  | { type: "op"; value: string };

class QueryError extends Error {}

function tokenize(text: string): Token[] {
  const tokens: Token[] = [];
  let index = 0;
  while (index < text.length) {
    const char = text[index];
    if (/\s/.test(char)) {
      index += 1;
      continue;
    }
    if (char === '"' || char === "'") {
      let value = "";
      index += 1;
      while (index < text.length && text[index] !== char) {
        if (text[index] === "\\" && index + 1 < text.length) {
          index += 1;
        }
        value += text[index];
        index += 1;
      }
      if (index >= text.length) {
        throw new QueryError(`There's a ${char} with no closing ${char}.`);
      }
      index += 1;
      tokens.push({ type: "str", value });
      continue;
    }
    const previous = tokens[tokens.length - 1];
    if (char === "/" && ((previous?.type === "word" && previous.value.toLowerCase() === "like") || (previous?.type === "op" && previous.value === "=~"))) {
      let value = "";
      index += 1;
      while (index < text.length && text[index] !== "/") {
        if (text[index] === "\\" && index + 1 < text.length) {
          value += text[index];
          index += 1;
        }
        value += text[index];
        index += 1;
      }
      if (index >= text.length) {
        throw new QueryError("A regular expression after like needs a closing /, like /Timeout/.");
      }
      index += 1;
      let flags = "";
      while (index < text.length && /[a-z]/.test(text[index])) {
        flags += text[index];
        index += 1;
      }
      tokens.push({ type: "regex", value, flags });
      continue;
    }
    const number = /^\d+(\.\d+)?/.exec(text.slice(index));
    if (number) {
      tokens.push({ type: "num", value: Number(number[0]) });
      index += number[0].length;
      continue;
    }
    const word = /^@?[A-Za-z_][\w.]*/.exec(text.slice(index));
    if (word) {
      tokens.push({ type: "word", value: word[0] });
      index += word[0].length;
      continue;
    }
    const op = /^(!=|<=|>=|=~|&&|\|\||[=<>(),{}!*])/.exec(text.slice(index));
    if (op) {
      tokens.push({ type: "op", value: op[0] });
      index += op[0].length;
      continue;
    }
    throw new QueryError(`Unexpected character "${char}".`);
  }
  return tokens;
}

type Row = Record<string, unknown>;
type Predicate = (row: Row) => boolean;

interface ConditionOptions {
  /** Field names the expression may use. Omit to allow any field. */
  fields?: Set<string>;
  unknownField?: (name: string) => string;
  /** Example shown when the condition can't be read. */
  example: string;
}

const COMPARE_OPS = new Set(["=", "!=", "<", "<=", ">", ">="]);

function compareValues(left: unknown, op: string, right: unknown): boolean {
  if (left === undefined || left === null) {
    return false;
  }
  const leftNumber = typeof left === "number" ? left : Number(left);
  const rightNumber = typeof right === "number" ? right : Number(right);
  const numeric = typeof left !== "boolean" && typeof right !== "boolean" && !Number.isNaN(leftNumber) && !Number.isNaN(rightNumber) && String(left).trim() !== "" && String(right).trim() !== "";
  const a: number | string = numeric ? leftNumber : String(left);
  const b: number | string = numeric ? rightNumber : String(right);
  switch (op) {
    case "=":
      return a === b;
    case "!=":
      return a !== b;
    case "<":
      return a < b;
    case "<=":
      return a <= b;
    case ">":
      return a > b;
    default:
      return a >= b;
  }
}

function parseCondition(tokens: Token[], options: ConditionOptions): Predicate {
  let pos = 0;
  const peek = () => tokens[pos];
  const isWord = (token: Token | undefined, value: string) => token?.type === "word" && token.value.toLowerCase() === value;
  const isOp = (token: Token | undefined, value: string) => token?.type === "op" && token.value === value;
  const describe = (token: Token | undefined) =>
    !token ? "the end" : token.type === "regex" ? `/${token.value}/` : token.type === "str" ? `"${token.value}"` : `"${token.value}"`;
  const unexpected = (token: Token | undefined): never => {
    throw new QueryError(`Unexpected ${describe(token)}. Write a condition like ${options.example}.`);
  };
  const checkField = (name: string) => {
    if (options.fields && !options.fields.has(name.toLowerCase())) {
      throw new QueryError(options.unknownField ? options.unknownField(name) : `Unknown field "${name}".`);
    }
  };
  const fieldValue = (row: Row, name: string) => {
    if (name in row) return row[name];
    const lower = name.toLowerCase();
    const key = Object.keys(row).find((entry) => entry.toLowerCase() === lower);
    return key ? row[key] : undefined;
  };

  function value(): unknown {
    const token = peek();
    if (!token) return unexpected(token);
    pos += 1;
    if (token.type === "num" || token.type === "str") return token.value;
    if (token.type === "word" && (token.value === "true" || token.value === "false")) return token.value === "true";
    return unexpected(token);
  }

  function primary(): Predicate {
    const token = peek();
    if (isOp(token, "(") || isOp(token, "{")) {
      const close = token?.type === "op" && token.value === "(" ? ")" : "}";
      pos += 1;
      const inner = or();
      if (!isOp(peek(), close)) unexpected(peek());
      pos += 1;
      return inner;
    }
    if (token?.type !== "word") return unexpected(token);
    pos += 1;
    const name = token.value;
    // Functions: ispresent(field) and service("name").
    if (isOp(peek(), "(")) {
      pos += 1;
      const arg = peek();
      pos += 1;
      if (!isOp(peek(), ")")) unexpected(peek());
      pos += 1;
      const fnName = name.toLowerCase();
      if (fnName === "ispresent" && arg?.type === "word") {
        return (row) => fieldValue(row, arg.value) !== undefined && fieldValue(row, arg.value) !== null;
      }
      if (fnName === "service" && arg?.type === "str" && (!options.fields || options.fields.has("service"))) {
        const service: Predicate = (row) => Array.isArray(row.__services) && (row.__services as string[]).includes(arg.value);
        if (isOp(peek(), "{")) {
          const inner = primary();
          return (row) => service(row) && inner(row);
        }
        return service;
      }
      throw new QueryError(`The function ${name}() isn't available here. Write a condition like ${options.example}.`);
    }
    checkField(name);
    const next = peek();
    if (isWord(next, "not") && isWord(tokens[pos + 1], "like")) {
      pos += 2;
      const match = likeMatcher();
      return (row) => !match(fieldValue(row, name));
    }
    if (isWord(next, "like") || isOp(next, "=~")) {
      pos += 1;
      const match = likeMatcher();
      return (row) => match(fieldValue(row, name));
    }
    if (next?.type === "op" && COMPARE_OPS.has(next.value)) {
      pos += 1;
      const right = value();
      return (row) => compareValues(fieldValue(row, name), next.value, right);
    }
    // A bare field, like "fault", is true when the field is set.
    return (row) => {
      const found = fieldValue(row, name);
      return found !== undefined && found !== null && found !== false && found !== "";
    };
  }

  function likeMatcher(): (value: unknown) => boolean {
    const token = peek();
    pos += 1;
    if (token?.type === "regex") {
      let pattern: RegExp;
      try {
        pattern = new RegExp(token.value, token.flags.replace(/[^gimsuy]/g, "").replace("g", ""));
      } catch {
        throw new QueryError(`/${token.value}/ isn't a valid regular expression.`);
      }
      return (found) => typeof found === "string" && pattern.test(found);
    }
    if (token?.type === "str") {
      return (found) => typeof found === "string" && found.includes(token.value);
    }
    return unexpected(token);
  }

  function not(): Predicate {
    if (isWord(peek(), "not") || isOp(peek(), "!")) {
      pos += 1;
      const inner = not();
      return (row) => !inner(row);
    }
    return primary();
  }

  function and(): Predicate {
    let left = not();
    while (isWord(peek(), "and") || isOp(peek(), "&&")) {
      pos += 1;
      const right = not();
      const previous = left;
      left = (row) => previous(row) && right(row);
    }
    return left;
  }

  function or(): Predicate {
    let left = and();
    while (isWord(peek(), "or") || isOp(peek(), "||")) {
      pos += 1;
      const right = and();
      const previous = left;
      left = (row) => previous(row) || right(row);
    }
    return left;
  }

  if (tokens.length === 0) {
    throw new QueryError(`The condition is empty. Write a condition like ${options.example}.`);
  }
  const predicate = or();
  if (pos < tokens.length) {
    unexpected(peek());
  }
  return predicate;
}

/* ------------------------------------------------------------------------ */
/* Logs                                                                      */
/* ------------------------------------------------------------------------ */

export interface LogGroup {
  name: string;
  retention: string;
  service: ServiceName | "gateway";
  storedBytes: number;
}

export const LOG_GROUPS: LogGroup[] = [
  { name: LAB_LOG_GROUP, retention: "1 month", service: "checkout-api", storedBytes: 812_400_000 },
  { name: CATALOG_LOG_GROUP, retention: "1 month", service: "catalog-api", storedBytes: 204_100_000 },
  { name: API_LOG_GROUP, retention: "2 weeks", service: "gateway", storedBytes: 96_500_000 },
];

export const findLogGroup = (name: string) => LOG_GROUPS.find((group) => group.name === name);

function logStreamName(version: string, minute: number): string {
  const date = new Date(minuteMs(minute));
  const number = version === "$LATEST" ? 99 : Number(version) || 0;
  return `${date.getUTCFullYear()}/${pad(date.getUTCMonth() + 1)}/${pad(date.getUTCDate())}/[${version}]${seededHex(32, number, Math.floor(minute / 45))}`;
}

/** A log event as Logs Insights sees it: discovered JSON fields plus the @ fields. */
function eventRows(state: IncidentState, group: LogGroup, minute: number): Row[] {
  const service: ServiceName = group.service === "gateway" ? "checkout-api" : group.service;
  return minuteRequests(state, service, minute).map((request) => {
    if (group.service === "gateway") {
      return {
        "@timestamp": request.timestampMs + request.latencyMs,
        "@message": `(${request.requestId}) Method completed with status: ${request.status}`,
        "@logStream": `${seededHex(32, 55, Math.floor(minute / 60))}`,
        "@log": `${ACCOUNT_ID}:${group.name}`,
      };
    }
    const fields: Record<string, string | number> = { level: request.level, message: request.message };
    if (request.errorType) fields.errorType = request.errorType;
    fields.version = request.version;
    fields.durationMs = request.durationMs;
    fields.statusCode = request.status;
    fields.requestId = request.requestId;
    return {
      "@timestamp": request.timestampMs + request.durationMs,
      "@message": JSON.stringify({ timestamp: new Date(request.timestampMs + request.durationMs).toISOString(), ...fields }),
      "@logStream": logStreamName(request.version, minute),
      "@log": `${ACCOUNT_ID}:${group.name}`,
      ...fields,
    };
  });
}

export interface LogStream {
  name: string;
  lastEventMinute: number;
}

export function logStreams(state: IncidentState, groupName: string): LogStream[] {
  const group = findLogGroup(groupName);
  if (!group) return [];
  const streams = new Map<string, number>();
  for (let minute = Math.max(0, state.clock - 180); minute < state.clock; minute += 1) {
    for (const row of eventRows(state, group, minute)) {
      streams.set(String(row["@logStream"]), minute);
    }
  }
  return [...streams.entries()].map(([name, lastEventMinute]) => ({ name, lastEventMinute })).sort((a, b) => b.lastEventMinute - a.lastEventMinute);
}

export const DEFAULT_QUERY = "fields @timestamp, @message, @logStream, @log\n| sort @timestamp desc\n| limit 10000";

export const INSIGHTS_RANGES: Array<{ minutes: number; label: string }> = [
  { minutes: 5, label: "5m" },
  { minutes: 30, label: "30m" },
  { minutes: 60, label: "1h" },
  { minutes: 180, label: "3h" },
  { minutes: 720, label: "12h" },
];

export type CellValue = string | number | null;

export interface InsightsResult {
  columns: string[];
  rows: Array<Record<string, CellValue>>;
  matched: number;
  scanned: number;
  bytesScanned: number;
  /** Series per group for queries that use bin(). */
  visualization: { column: string; series: Array<{ title: string; points: Array<{ minute: number; value: number }> }> } | null;
  /** The log events the filters kept (the rows that reached stats), for checking the query. */
  eventsKept: Row[];
  groupBy: string[];
}

const SUPPORTED_COMMANDS = "fields, filter, stats, sort and limit";
const AGGREGATES = new Set(["count", "count_distinct", "sum", "avg", "min", "max", "pct"]);

/** Splits a query into commands at the top-level pipes (not inside strings or regexes). */
function splitCommands(query: string): string[] {
  const commands: string[] = [];
  let current = "";
  let quote: string | null = null;
  let regex = false;
  for (let index = 0; index < query.length; index += 1) {
    const char = query[index];
    if (quote) {
      current += char;
      if (char === "\\" && index + 1 < query.length) {
        current += query[index + 1];
        index += 1;
      } else if (char === quote) {
        quote = null;
      }
      continue;
    }
    if (regex) {
      current += char;
      if (char === "\\" && index + 1 < query.length) {
        current += query[index + 1];
        index += 1;
      } else if (char === "/") {
        regex = false;
      }
      continue;
    }
    if (char === '"' || char === "'") {
      quote = char;
      current += char;
      continue;
    }
    if (char === "/" && /\blike\s*$/i.test(current)) {
      regex = true;
      current += char;
      continue;
    }
    if (char === "#") {
      // Comment to the end of the line.
      while (index < query.length && query[index] !== "\n") index += 1;
      current += "\n";
      continue;
    }
    if (char === "|") {
      commands.push(current);
      current = "";
      continue;
    }
    current += char;
  }
  commands.push(current);
  return commands.map((command) => command.trim()).filter((command, index, all) => command !== "" || (index > 0 && index < all.length - 1));
}

/** Splits on commas that aren't inside parentheses. */
function splitTopLevel(text: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let current = "";
  for (const char of text) {
    if (char === "(") depth += 1;
    if (char === ")") depth -= 1;
    if (char === "," && depth === 0) {
      parts.push(current.trim());
      current = "";
      continue;
    }
    current += char;
  }
  if (current.trim()) parts.push(current.trim());
  return parts;
}

interface Aggregate {
  name: string;
  fn: string;
  field: string | null;
  percent: number;
}

interface GroupKey {
  name: string;
  field: string | null;
  binMinutes: number | null;
}

const FIELD_NAME = /^@?[A-Za-z_][\w.]*$/;

function parseStats(body: string): { aggregates: Aggregate[]; groups: GroupKey[] } {
  const byMatch = /\s+by\s+/i.exec(body);
  const aggText = byMatch ? body.slice(0, byMatch.index) : body;
  const groupText = byMatch ? body.slice(byMatch.index + byMatch[0].length) : "";
  const aggregates = splitTopLevel(aggText).map((part): Aggregate => {
    const match = /^([a-z_]+)\s*\(\s*([^)]*?)\s*\)\s*(?:as\s+([A-Za-z_]\w*))?$/i.exec(part);
    if (!match || !AGGREGATES.has(match[1].toLowerCase())) {
      throw new QueryError(`stats needs a function like count(*), avg(durationMs) or pct(durationMs, 99), not "${part}".`);
    }
    const fn = match[1].toLowerCase();
    const args = match[2].split(",").map((arg) => arg.trim());
    const field = args[0] === "*" || args[0] === "" ? null : args[0];
    if (field && !FIELD_NAME.test(field)) {
      throw new QueryError(`"${field}" isn't a field name.`);
    }
    if (fn !== "count" && !field) {
      throw new QueryError(`${fn}() needs a field, like ${fn}(durationMs).`);
    }
    const percent = fn === "pct" ? Number(args[1]) : 0;
    if (fn === "pct" && !(percent > 0 && percent <= 100)) {
      throw new QueryError("pct() needs a field and a percentile, like pct(durationMs, 99).");
    }
    return { name: match[3] ?? `${match[1]}(${match[2].replace(/\s+/g, " ")})`, fn, field, percent };
  });
  if (aggregates.length === 0) {
    throw new QueryError("stats needs a function, like stats count(*) by errorType.");
  }
  const groups = groupText
    ? splitTopLevel(groupText).map((part): GroupKey => {
        const bin = /^bin\s*\(\s*(\d+)\s*([smhd])\s*\)(?:\s+as\s+([A-Za-z_]\w*))?$/i.exec(part);
        if (bin) {
          const unit = bin[2].toLowerCase();
          const minutes = Number(bin[1]) * (unit === "h" ? 60 : unit === "d" ? 1440 : unit === "s" ? 1 / 60 : 1);
          return { name: bin[3] ?? `bin(${bin[1]}${bin[2]})`, field: null, binMinutes: Math.max(1, Math.round(minutes)) };
        }
        const field = /^(@?[A-Za-z_][\w.]*)(?:\s+as\s+([A-Za-z_]\w*))?$/.exec(part);
        if (!field) {
          throw new QueryError(`Group stats by field names or bin(5m), not "${part}".`);
        }
        return { name: field[2] ?? field[1], field: field[1], binMinutes: null };
      })
    : [];
  return { aggregates, groups };
}

function aggregateValue(rows: Row[], aggregate: Aggregate): number | null {
  if (aggregate.fn === "count") {
    return aggregate.field ? rows.filter((row) => row[aggregate.field!] !== undefined && row[aggregate.field!] !== null).length : rows.length;
  }
  const raw = rows.map((row) => row[aggregate.field!]).filter((value) => value !== undefined && value !== null);
  if (aggregate.fn === "count_distinct") {
    return new Set(raw.map(String)).size;
  }
  const numbers = raw.map(Number).filter((value) => !Number.isNaN(value));
  if (numbers.length === 0) return null;
  switch (aggregate.fn) {
    case "sum":
      return numbers.reduce((sum, value) => sum + value, 0);
    case "avg":
      return Math.round((numbers.reduce((sum, value) => sum + value, 0) / numbers.length) * 1000) / 1000;
    case "min":
      return Math.min(...numbers);
    case "max":
      return Math.max(...numbers);
    default:
      return statValue(numbers, `p${aggregate.percent}` as Statistic) ?? null;
  }
}

function displayValue(column: string, value: unknown): CellValue {
  if (value === undefined || value === null) return null;
  if (column === "@timestamp" && typeof value === "number") return formatTimestamp(value);
  if (typeof value === "number" || typeof value === "string") return value;
  return String(value);
}

/**
 * Runs a Logs Insights query over the seeded log events. Supports fields,
 * display, filter, stats (count, count_distinct, sum, avg, min, max, pct,
 * grouped by fields and bin()), sort and limit. Throws QueryError for the rest.
 */
export function runInsights(state: IncidentState, logGroups: string[], query: string, rangeMinutes: number): InsightsResult {
  const commands = splitCommands(query);
  if (commands.length === 0 || commands.every((command) => command === "")) {
    throw new QueryError("Enter a query to run, like fields @timestamp, @message.");
  }
  const groups = logGroups.map((name) => findLogGroup(name)).filter((group): group is LogGroup => Boolean(group));
  let rows: Row[] = [];
  const from = Math.max(0, state.clock - rangeMinutes);
  for (const group of groups) {
    for (let minute = from; minute < state.clock; minute += 1) {
      rows.push(...eventRows(state, group, minute));
    }
  }
  rows.sort((a, b) => Number(a["@timestamp"]) - Number(b["@timestamp"]));
  const scanned = rows.length;
  const bytesScanned = rows.reduce((sum, row) => sum + String(row["@message"]).length + 120, 0);

  let columns: string[] | null = null;
  let statsInput: Row[] | null = null;
  let groupBy: string[] = [];
  let visualization: InsightsResult["visualization"] = null;
  let limit = 10000;
  let matchedBeforeLimit: number | null = null;

  for (const command of commands) {
    if (command === "") {
      throw new QueryError("There's an empty command between two pipes (|). Remove the extra |.");
    }
    const match = /^([A-Za-z_]+)\s*([\s\S]*)$/.exec(command);
    const keyword = match ? match[1].toLowerCase() : command.split(/\s+/)[0];
    const body = match ? match[2].trim() : "";
    switch (keyword) {
      case "fields":
      case "display": {
        const names = splitTopLevel(body);
        if (names.length === 0 || names.some((name) => !FIELD_NAME.test(name))) {
          throw new QueryError(`${keyword} needs a list of field names, like fields @timestamp, @message.`);
        }
        columns = names;
        break;
      }
      case "filter": {
        const predicate = parseCondition(tokenize(body), { example: 'level = "ERROR" or @message like /Timeout/' });
        rows = rows.filter(predicate);
        break;
      }
      case "stats": {
        const { aggregates, groups: keys } = parseStats(body);
        statsInput = rows;
        groupBy = keys.map((key) => key.field ?? key.name);
        const buckets = new Map<string, { key: Record<string, unknown>; rows: Row[]; bin: number | null }>();
        for (const row of rows) {
          const key: Record<string, unknown> = {};
          let bin: number | null = null;
          for (const group of keys) {
            if (group.binMinutes) {
              const minute = Math.floor((Number(row["@timestamp"]) - START_MS) / 60_000);
              bin = Math.floor(minute / group.binMinutes) * group.binMinutes;
              key[group.name] = minuteMs(bin);
            } else {
              key[group.name] = row[group.field!] ?? null;
            }
          }
          const id = JSON.stringify(key);
          const bucket = buckets.get(id) ?? { key, rows: [], bin };
          bucket.rows.push(row);
          buckets.set(id, bucket);
        }
        if (keys.length === 0 && buckets.size === 0) {
          buckets.set("{}", { key: {}, rows: [], bin: null });
        }
        const binKey = keys.find((key) => key.binMinutes);
        rows = [...buckets.values()].map((bucket) => {
          const row: Row = {};
          for (const key of keys) {
            row[key.name] = bucket.key[key.name];
          }
          for (const aggregate of aggregates) {
            row[aggregate.name] = aggregateValue(bucket.rows, aggregate);
          }
          if (binKey) row.__bin = bucket.bin;
          return row;
        });
        columns = [...keys.map((key) => key.name), ...aggregates.map((aggregate) => aggregate.name)];
        if (binKey) {
          const others = keys.filter((key) => !key.binMinutes);
          const seriesMap = new Map<string, Array<{ minute: number; value: number }>>();
          for (const row of rows) {
            const title = others.length > 0 ? others.map((key) => String(row[key.name] ?? "(null)")).join(", ") : aggregates[0].name;
            const points = seriesMap.get(title) ?? [];
            points.push({ minute: Number(row.__bin), value: Number(row[aggregates[0].name] ?? 0) });
            seriesMap.set(title, points);
          }
          visualization = {
            column: aggregates[0].name,
            series: [...seriesMap.entries()].slice(0, 6).map(([title, points]) => ({ title, points: points.sort((a, b) => a.minute - b.minute) })),
          };
          rows.sort((a, b) => Number(a.__bin) - Number(b.__bin));
          // Logs Insights shows bin() values as timestamps.
          for (const row of rows) {
            row[binKey.name] = formatTimestamp(Number(row[binKey.name]));
          }
        }
        break;
      }
      case "sort": {
        const keys = splitTopLevel(body).map((part) => {
          const sortMatch = /^(@?[A-Za-z_][\w.()* ,]*?)(?:\s+(asc|desc))?$/i.exec(part);
          if (!sortMatch) throw new QueryError(`sort needs a field and an optional asc or desc, like sort @timestamp desc.`);
          return { field: sortMatch[1].trim(), desc: sortMatch[2]?.toLowerCase() === "desc" };
        });
        if (keys.length === 0) throw new QueryError("sort needs a field, like sort @timestamp desc.");
        rows = [...rows].sort((a, b) => {
          for (const key of keys) {
            const left = a[key.field];
            const right = b[key.field];
            if (left === right) continue;
            if (left === undefined || left === null) return 1;
            if (right === undefined || right === null) return -1;
            const order = typeof left === "number" && typeof right === "number" ? left - right : String(left).localeCompare(String(right));
            return key.desc ? -order : order;
          }
          return 0;
        });
        break;
      }
      case "limit": {
        const count = Number(body);
        if (!/^\d+$/.test(body) || count < 1 || count > 10000) {
          throw new QueryError("limit needs a whole number from 1 to 10000, like limit 20.");
        }
        limit = Math.min(limit, count);
        matchedBeforeLimit ??= rows.length;
        rows = rows.slice(0, count);
        break;
      }
      case "parse":
      case "dedup":
      case "unmask":
      case "pattern":
      case "diff":
      case "anomaly":
      case "unnest":
        throw new QueryError(`The ${keyword} command works in real Logs Insights, but this lab's query editor supports ${SUPPORTED_COMMANDS}.`);
      default:
        throw new QueryError(`Unrecognized command "${keyword}". This lab's query editor supports ${SUPPORTED_COMMANDS}, separated by |.`);
    }
  }

  const finalColumns = columns ?? ["@timestamp", "@message"];
  const matched = matchedBeforeLimit ?? rows.length;
  const shown = rows.slice(0, limit).map((row) => Object.fromEntries(finalColumns.map((column) => [column, displayValue(column, row[column])])));
  // Without stats, the rows left are the log events the filters kept.
  return { columns: finalColumns, rows: shown, matched, scanned, bytesScanned, visualization, eventsKept: statsInput ?? rows, groupBy };
}

export type QueryOutcome = { ok: true; state: IncidentState; result: InsightsResult } | { ok: false; error: string };

/** Runs a query from the Logs Insights page and records it for the task. */
export function runQuery(state: IncidentState, input: { logGroups: string[]; query: string; rangeMinutes: number }): QueryOutcome {
  if (input.logGroups.length === 0) {
    return { ok: false, error: "Select at least one log group to query." };
  }
  let result: InsightsResult;
  try {
    result = runInsights(state, input.logGroups, input.query, input.rangeMinutes);
  } catch (error) {
    if (error instanceof QueryError) {
      return { ok: false, error: `Query failed: ${error.message}` };
    }
    throw error;
  }
  const kept = result.eventsKept;
  const filtersErrors = kept.length > 0 && kept.length < result.scanned && kept.every((row) => row.level === "ERROR" || Number(row.statusCode) >= 500);
  const groupBy = result.groupBy.filter((name) => ["errortype", "message", "version", "statuscode"].includes(name.toLowerCase()));
  const findsTimeout = result.rows.some((row) =>
    Object.entries(row).some(([column, value]) => {
      const text = String(value ?? "");
      return text.includes("PaymentGatewayTimeout") || /timed out/.test(text) || (column.toLowerCase() === "version" && text === BAD_VERSION);
    }),
  );
  const run: QueryRun = {
    id: state.queries.length + 1,
    logGroups: [...input.logGroups],
    query: input.query.trim(),
    rangeMinutes: input.rangeMinutes,
    endMinute: state.clock,
    matched: result.matched,
    scanned: result.scanned,
    filtersErrors,
    groupBy,
    findsTimeout,
  };
  return { ok: true, state: { ...state, queries: [...state.queries, run] }, result };
}

/* ------------------------------------------------------------------------ */
/* Traces                                                                    */
/* ------------------------------------------------------------------------ */

export interface TraceSummary {
  id: string;
  minute: number;
  timestampMs: number;
  status: number;
  responseTimeMs: number;
  method: string;
  url: string;
  clientIp: string;
  version: string;
  fault: boolean;
  error: boolean;
  request: RequestRecord;
}

/** X-Ray samples about two checkouts a minute. */
const SAMPLED = [7, 67];

function traceId(request: RequestRecord): string {
  return `1-${Math.floor(request.timestampMs / 1000).toString(16)}-${seededHex(24, 77, request.minute, request.index)}`;
}

function toTrace(request: RequestRecord): TraceSummary {
  return {
    id: traceId(request),
    minute: request.minute,
    timestampMs: request.timestampMs,
    status: request.status,
    responseTimeMs: request.latencyMs,
    method: "POST",
    url: CHECKOUT_URL,
    clientIp: `203.0.113.${1 + Math.floor(seeded(88, request.minute, request.index) * 250)}`,
    version: request.version,
    fault: request.status >= 500,
    error: request.status >= 400 && request.status < 500,
    request,
  };
}

/** Sampled checkout traces between two minutes, newest first. */
export function listTraces(state: IncidentState, rangeMinutes: number): TraceSummary[] {
  const traces: TraceSummary[] = [];
  for (let minute = Math.max(0, state.clock - rangeMinutes); minute < state.clock; minute += 1) {
    const requests = minuteRequests(state, "checkout-api", minute);
    for (const index of SAMPLED) {
      if (requests[index]) traces.push(toTrace(requests[index]));
    }
  }
  return traces.sort((a, b) => b.timestampMs - a.timestampMs);
}

export function findTrace(state: IncidentState, id: string): TraceSummary | undefined {
  const seconds = parseInt(id.split("-")[1] ?? "", 16);
  if (Number.isNaN(seconds)) return undefined;
  const minute = Math.floor((seconds * 1000 - START_MS) / 60_000);
  for (const candidate of [minute, minute - 1]) {
    const requests = minuteRequests(state, "checkout-api", candidate);
    for (const index of SAMPLED) {
      if (requests[index] && traceId(requests[index]) === id) return toTrace(requests[index]);
    }
  }
  return undefined;
}

const TRACE_FIELDS = new Set(["responsetime", "duration", "http.status", "http.method", "http.url", "fault", "error", "ok", "throttle", "annotation.version", "annotation.alias", "service"]);

function traceRow(trace: TraceSummary): Row {
  return {
    responsetime: trace.responseTimeMs / 1000,
    duration: trace.responseTimeMs / 1000,
    "http.status": trace.status,
    "http.method": trace.method,
    "http.url": trace.url,
    fault: trace.fault,
    error: trace.error,
    ok: !trace.fault && !trace.error,
    throttle: false,
    "annotation.version": trace.version,
    "annotation.alias": LAB_ALIAS,
    __services: ["client", "checkout-api/prod", "checkout-api", PAYMENTS_HOST],
  };
}

export const TRACE_FILTER_EXAMPLE = 'responsetime > 1, fault, http.status = 502 or annotation.version = "8"';

/** Filters traces with an X-Ray filter expression. Returns an error message for expressions it can't read. */
export function filterTraces(traces: TraceSummary[], expression: string): { ok: true; traces: TraceSummary[] } | { ok: false; error: string } {
  if (!expression.trim()) {
    return { ok: true, traces };
  }
  try {
    const predicate = parseCondition(tokenize(expression), {
      fields: TRACE_FIELDS,
      example: TRACE_FILTER_EXAMPLE,
      unknownField: (name) => `"${name}" isn't a filter expression keyword. Try ${TRACE_FILTER_EXAMPLE}.`,
    });
    return { ok: true, traces: traces.filter((trace) => predicate(traceRow(trace))) };
  } catch (error) {
    if (error instanceof QueryError) {
      return { ok: false, error: `Invalid filter expression. ${error.message}` };
    }
    throw error;
  }
}

export interface Segment {
  id: string;
  name: string;
  origin: string;
  depth: number;
  startMs: number;
  durationMs: number;
  status: "OK" | "Error" | "Fault";
  responseCode: number | null;
  annotations: Record<string, string>;
  exception: string | null;
  url: string | null;
}

/** The segments timeline of one trace: API Gateway, Lambda, the function, and the calls to payments. */
export function traceSegments(trace: TraceSummary): Segment[] {
  const request = trace.request;
  const fault = request.status >= 500;
  const statusOf = (code: number): Segment["status"] => (code >= 500 ? "Fault" : code >= 400 ? "Error" : "OK");
  const exception = request.errorType ? `${request.errorType}: ${request.message}` : null;
  const segments: Segment[] = [
    {
      id: "gateway",
      name: "checkout-api/prod",
      origin: "AWS::ApiGateway::Stage",
      depth: 0,
      startMs: 0,
      durationMs: request.latencyMs,
      status: statusOf(request.status),
      responseCode: request.status,
      annotations: {},
      exception: null,
      url: CHECKOUT_URL,
    },
    {
      id: "lambda",
      name: "checkout-api",
      origin: "AWS::Lambda",
      depth: 1,
      startMs: 4,
      durationMs: request.durationMs + 3,
      status: fault ? "Fault" : "OK",
      responseCode: fault ? 200 : 200,
      annotations: {},
      exception: null,
      url: null,
    },
    {
      id: "function",
      name: "checkout-api",
      origin: "AWS::Lambda::Function",
      depth: 2,
      startMs: 6,
      durationMs: request.durationMs,
      status: fault ? "Fault" : "OK",
      responseCode: null,
      annotations: { version: request.version, alias: LAB_ALIAS },
      exception,
      url: null,
    },
    {
      id: "invocation",
      name: "Invocation",
      origin: "Subsegment",
      depth: 3,
      startMs: 7,
      durationMs: request.durationMs - 4,
      status: fault ? "Fault" : "OK",
      responseCode: null,
      annotations: {},
      exception,
      url: null,
    },
  ];
  for (const charge of request.charges) {
    const code = charge.outcome === "unavailable" ? 503 : charge.outcome === "declined" ? 402 : charge.outcome === "ok" ? 200 : null;
    segments.push({
      id: `charge-${charge.attempt}`,
      name: "POST /charge",
      origin: `Remote: ${PAYMENTS_HOST}`,
      depth: 4,
      startMs: 7 + charge.startMs,
      durationMs: charge.durationMs,
      status: charge.outcome === "timeout" || charge.outcome === "unavailable" ? "Fault" : charge.outcome === "declined" ? "Error" : "OK",
      responseCode: code,
      annotations: { attempt: String(charge.attempt) },
      exception:
        charge.outcome === "timeout"
          ? `PaymentGatewayTimeout: Request to https://${PAYMENTS_HOST}/charge timed out after ${charge.durationMs} ms`
          : charge.outcome === "unavailable"
            ? "PaymentGatewayError: Payments service returned 503 Service Unavailable"
            : null,
      url: `https://${PAYMENTS_HOST}/charge`,
    });
  }
  segments.push({
    id: "overhead",
    name: "Overhead",
    origin: "Subsegment",
    depth: 3,
    startMs: request.durationMs + 3,
    durationMs: 3,
    status: "OK",
    responseCode: null,
    annotations: {},
    exception: null,
    url: null,
  });
  return segments;
}

export const isTimeoutTrace = (trace: TraceSummary) => trace.request.charges.some((charge) => charge.outcome === "timeout");

/** Opening a trace's details. A failing trace with the payments timeout completes the task. */
export function openTrace(state: IncidentState, id: string): SimResult {
  const trace = findTrace(state, id);
  if (!trace) {
    return fail(`Trace ${id} wasn't found in the selected time range.`);
  }
  const next: IncidentState = {
    ...state,
    openedTraces: state.openedTraces.includes(id) ? state.openedTraces : [...state.openedTraces, id],
    lastFailingTrace: trace.fault ? id : state.lastFailingTrace,
  };
  if (trace.fault && isTimeoutTrace(trace) && !state.timeoutTrace) {
    next.timeoutTrace = id;
  }
  return ok(next);
}

export interface MapNode {
  id: string;
  name: string;
  type: string;
  requests: number;
  avgLatencyMs: number;
  faultPercent: number;
  errorPercent: number;
}

/** Trace map statistics from the sampled traces in the time range. */
export function traceMap(state: IncidentState, rangeMinutes: number): { nodes: MapNode[]; perMinute: number } {
  const traces = listTraces(state, rangeMinutes);
  const count = traces.length || 1;
  const average = (values: number[]) => (values.length === 0 ? 0 : Math.round(values.reduce((sum, value) => sum + value, 0) / values.length));
  const percent = (part: number, whole: number) => (whole === 0 ? 0 : Math.round((1000 * part) / whole) / 10);
  const faults = traces.filter((trace) => trace.fault).length;
  const errors = traces.filter((trace) => trace.error).length;
  const charges = traces.flatMap((trace) => trace.request.charges);
  const chargeFaults = charges.filter((charge) => charge.outcome === "timeout" || charge.outcome === "unavailable").length;
  const chargeErrors = charges.filter((charge) => charge.outcome === "declined").length;
  const nodes: MapNode[] = [
    { id: "client", name: "Client", type: "client", requests: traces.length, avgLatencyMs: average(traces.map((trace) => trace.responseTimeMs)), faultPercent: percent(faults, count), errorPercent: percent(errors, count) },
    {
      id: "gateway",
      name: "checkout-api/prod",
      type: "AWS::ApiGateway::Stage",
      requests: traces.length,
      avgLatencyMs: average(traces.map((trace) => trace.responseTimeMs)),
      faultPercent: percent(faults, count),
      errorPercent: percent(errors, count),
    },
    {
      id: "function",
      name: "checkout-api",
      type: "AWS::Lambda::Function",
      requests: traces.length,
      avgLatencyMs: average(traces.map((trace) => trace.request.durationMs)),
      faultPercent: percent(faults, count),
      errorPercent: 0,
    },
    {
      id: "payments",
      name: PAYMENTS_HOST,
      type: "remote",
      requests: charges.length,
      avgLatencyMs: average(charges.map((charge) => charge.durationMs)),
      faultPercent: percent(chargeFaults, charges.length),
      errorPercent: percent(chargeErrors, charges.length),
    },
  ];
  return { nodes, perMinute: Math.round((traces.length / Math.max(1, Math.min(rangeMinutes, state.clock))) * 10) / 10 };
}

/* ------------------------------------------------------------------------ */
/* Dashboards                                                                */
/* ------------------------------------------------------------------------ */

const DASHBOARD_NAME = /^[A-Za-z0-9_-]{1,255}$/;

export function createDashboard(state: IncidentState, rawName: string): SimResult {
  const name = rawName.trim();
  if (!name) {
    return fail("Enter a dashboard name.");
  }
  if (!DASHBOARD_NAME.test(name)) {
    return fail("Dashboard names can contain only letters, numbers, hyphens (-) and underscores (_), up to 255 characters.");
  }
  if (findDashboard(state, name)) {
    return fail(`A dashboard named ${name} already exists. Choose a different name.`);
  }
  return ok({ ...state, dashboards: [...state.dashboards, { name, widgets: [], createdMinute: state.clock, savedMinute: null, unsaved: true }] });
}

export function defaultWidgetTitle(metrics: WidgetMetric[]): string {
  if (metrics.length === 0) return "Untitled graph";
  const names = [...new Set(metrics.map((metric) => metric.ref.metricName))];
  return names.join(", ");
}

export function addWidget(state: IncidentState, dashboardName: string, input: { type: WidgetType; title: string; period: number; metrics: WidgetMetric[] }): SimResult {
  const dashboard = findDashboard(state, dashboardName);
  if (!dashboard) {
    return fail(`The dashboard ${dashboardName} doesn't exist.`);
  }
  if (input.metrics.length === 0) {
    return fail("Select at least one metric to graph. Choose a namespace in Browse, then select the metrics.");
  }
  const widget: Widget = {
    id: `widget-${state.widgetCounter + 1}`,
    type: input.type,
    title: input.title.trim() || defaultWidgetTitle(input.metrics),
    period: input.period,
    metrics: input.metrics.map((metric) => ({ ref: { ...metric.ref }, stat: metric.stat })),
  };
  return ok({
    ...state,
    widgetCounter: state.widgetCounter + 1,
    dashboards: state.dashboards.map((entry) => (entry.name === dashboard.name ? { ...entry, widgets: [...entry.widgets, widget], unsaved: true } : entry)),
  });
}

export function removeWidget(state: IncidentState, dashboardName: string, widgetId: string): SimResult {
  const dashboard = findDashboard(state, dashboardName);
  if (!dashboard) return fail(`The dashboard ${dashboardName} doesn't exist.`);
  return ok({
    ...state,
    dashboards: state.dashboards.map((entry) => (entry.name === dashboard.name ? { ...entry, widgets: entry.widgets.filter((widget) => widget.id !== widgetId), unsaved: true } : entry)),
  });
}

export function saveDashboard(state: IncidentState, dashboardName: string): SimResult {
  const dashboard = findDashboard(state, dashboardName);
  if (!dashboard) return fail(`The dashboard ${dashboardName} doesn't exist.`);
  return ok({ ...state, dashboards: state.dashboards.map((entry) => (entry.name === dashboard.name ? { ...entry, unsaved: false, savedMinute: state.clock } : entry)) });
}

export function deleteDashboard(state: IncidentState, dashboardName: string): SimResult {
  if (!findDashboard(state, dashboardName)) return fail(`The dashboard ${dashboardName} doesn't exist.`);
  return ok({ ...state, dashboards: state.dashboards.filter((entry) => entry.name !== dashboardName) });
}

export function widgetLabel(metric: WidgetMetric): string {
  return `${metric.ref.metricName} (${metric.stat})`;
}

interface Coverage {
  requests: boolean;
  errors: boolean;
  latency: boolean;
  countAverage: boolean;
  latencyAverage: boolean;
  wrongResource: boolean;
}

function dashboardCoverage(dashboard: Dashboard): Coverage {
  const coverage: Coverage = { requests: false, errors: false, latency: false, countAverage: false, latencyAverage: false, wrongResource: false };
  for (const widget of dashboard.widgets) {
    for (const metric of widget.metrics) {
      if (metric.ref.dimensionValue !== LAB_API) {
        coverage.wrongResource = true;
        continue;
      }
      const name = metric.ref.metricName;
      if (name === "Count" || name === "Invocations") {
        if (metric.stat === "Sum" || metric.stat === "SampleCount") coverage.requests = true;
        else coverage.countAverage = true;
      }
      if ((name === "5XXError" || name === "Errors") && (metric.stat === "Sum" || metric.stat === "Average")) {
        coverage.errors = true;
      }
      if (name === "Latency" || name === "Duration" || name === "IntegrationLatency") {
        if (metric.stat === "p99") coverage.latency = true;
        else coverage.latencyAverage = true;
      }
    }
  }
  return coverage;
}

/* ------------------------------------------------------------------------ */
/* Metric math and alarms                                                    */
/* ------------------------------------------------------------------------ */

type Expr = { kind: "num"; value: number } | { kind: "id"; id: string } | { kind: "neg"; arg: Expr } | { kind: "bin"; op: string; left: Expr; right: Expr };

export function parseExpression(text: string): { ok: true; expr: Expr; ids: string[] } | { ok: false; error: string } {
  const source = text.trim();
  if (!source) {
    return { ok: false, error: "Enter a math expression, like 100 * m2 / m1." };
  }
  const tokens: string[] = [];
  const pattern = /\s*(\d+(?:\.\d+)?|[A-Za-z_]\w*|[-+*/()])/y;
  let index = 0;
  while (index < source.length) {
    pattern.lastIndex = index;
    const match = pattern.exec(source);
    if (!match) {
      const char = source.slice(index).trim()[0];
      return { ok: false, error: `The expression has a character this lab doesn't support: "${char}". Use metric ids, numbers and + - * / ( ).` };
    }
    tokens.push(match[1]);
    index = pattern.lastIndex;
    while (index < source.length && /\s/.test(source[index])) index += 1;
  }
  let pos = 0;
  const ids = new Set<string>();
  const failWith = (error: string): never => {
    throw new QueryError(error);
  };
  function primary(): Expr {
    const token = tokens[pos];
    if (token === undefined) return failWith("The expression ends too early. Finish it with a metric id or a number.");
    pos += 1;
    if (token === "(") {
      const inner = sum();
      if (tokens[pos] !== ")") failWith("A ( in the expression has no matching ).");
      pos += 1;
      return inner;
    }
    if (token === "-") return { kind: "neg", arg: primary() };
    if (/^\d/.test(token)) return { kind: "num", value: Number(token) };
    if (/^[A-Za-z_]/.test(token)) {
      if (tokens[pos] === "(") {
        failWith(`Functions like ${token.toUpperCase()}() aren't available in this lab. Use arithmetic, like 100 * m2 / m1.`);
      }
      if (!/^[a-z][a-zA-Z0-9_]*$/.test(token)) {
        failWith(`"${token}" isn't a valid metric id. Ids start with a lowercase letter, like m1.`);
      }
      ids.add(token);
      return { kind: "id", id: token };
    }
    return failWith(`Unexpected "${token}" in the expression.`);
  }
  function product(): Expr {
    let left = primary();
    while (tokens[pos] === "*" || tokens[pos] === "/") {
      const op = tokens[pos];
      pos += 1;
      left = { kind: "bin", op, left, right: primary() };
    }
    return left;
  }
  function sum(): Expr {
    let left = product();
    while (tokens[pos] === "+" || tokens[pos] === "-") {
      const op = tokens[pos];
      pos += 1;
      left = { kind: "bin", op, left, right: product() };
    }
    return left;
  }
  try {
    const expr = sum();
    if (pos < tokens.length) failWith(`Unexpected "${tokens[pos]}" in the expression.`);
    return { ok: true, expr, ids: [...ids] };
  } catch (error) {
    if (error instanceof QueryError) return { ok: false, error: error.message };
    throw error;
  }
}

function evaluateExpr(expr: Expr, values: Record<string, number | null>): number | null {
  switch (expr.kind) {
    case "num":
      return expr.value;
    case "id":
      return values[expr.id] ?? null;
    case "neg": {
      const arg = evaluateExpr(expr.arg, values);
      return arg === null ? null : -arg;
    }
    default: {
      const left = evaluateExpr(expr.left, values);
      const right = evaluateExpr(expr.right, values);
      if (left === null || right === null) return null;
      if (expr.op === "+") return left + right;
      if (expr.op === "-") return left - right;
      if (expr.op === "*") return left * right;
      return right === 0 ? null : left / right;
    }
  }
}

/** Checks a metric selection: ids, the expression and what the alarm watches. */
export function validateSpec(spec: AlarmMetricSpec | null): string | null {
  if (!spec || spec.metrics.length === 0) {
    return "Select a metric for the alarm. Choose Select metric.";
  }
  const ids = new Set<string>();
  for (const metric of spec.metrics) {
    if (!/^[a-z][a-zA-Z0-9_]*$/.test(metric.id)) return `"${metric.id}" isn't a valid id. Ids start with a lowercase letter, like m1.`;
    if (ids.has(metric.id)) return `The id ${metric.id} is used twice. Each metric needs its own id.`;
    ids.add(metric.id);
  }
  if (spec.expression) {
    if (ids.has(spec.expression.id)) return `The id ${spec.expression.id} is used twice. Each metric and expression needs its own id.`;
    const parsed = parseExpression(spec.expression.expression);
    if (!parsed.ok) return `${spec.expression.id}: ${parsed.error}`;
    const missing = parsed.ids.find((id) => !ids.has(id));
    if (missing) {
      return `The expression ${spec.expression.id} uses ${missing}, but there's no metric with the id ${missing}.`;
    }
    ids.add(spec.expression.id);
  }
  if (!ids.has(spec.returnId)) {
    return "Choose the one metric or expression the alarm watches.";
  }
  return null;
}

/** The series an alarm watches (its metric or its expression), one value per period. */
export function specSeries(state: IncidentState, spec: AlarmMetricSpec, from: number, to: number): Datapoint[] {
  const byId = new Map(spec.metrics.map((metric) => [metric.id, metricSeries(state, metric.ref, metric.stat, spec.period, from, to)]));
  const returned = byId.get(spec.returnId);
  if (returned) return returned;
  if (!spec.expression || spec.expression.id !== spec.returnId) return [];
  const parsed = parseExpression(spec.expression.expression);
  if (!parsed.ok) return [];
  const base = byId.values().next().value ?? metricSeries(state, spec.metrics[0].ref, spec.metrics[0].stat, spec.period, from, to);
  return base.map((point, index) => {
    const values: Record<string, number | null> = {};
    for (const [id, series] of byId) values[id] = series[index]?.value ?? null;
    const value = evaluateExpr(parsed.expr, values);
    return { minute: point.minute, value: value === null ? null : Math.round(value * 1000) / 1000 };
  });
}

export function specLabel(spec: AlarmMetricSpec): string {
  if (spec.expression && spec.expression.id === spec.returnId) {
    return spec.expression.label || spec.expression.id;
  }
  const metric = spec.metrics.find((entry) => entry.id === spec.returnId);
  return metric ? metric.ref.metricName : spec.returnId;
}

/** "e1 = 100 * m2 / m1 (m1 = Count Sum, m2 = 5XXError Sum)" or "5XXError (Sum)". */
export function specSummary(spec: AlarmMetricSpec): string {
  const metrics = spec.metrics.map((metric) => `${metric.id} = ${metric.ref.metricName} ${metric.stat}`).join(", ");
  if (spec.expression && spec.expression.id === spec.returnId) {
    return `${spec.expression.id} = ${spec.expression.expression.trim()} (${metrics})`;
  }
  const metric = spec.metrics.find((entry) => entry.id === spec.returnId);
  return metric ? `${metric.ref.metricName} (${metric.stat}) for ${metric.ref.dimensionValue}` : spec.returnId;
}

function breaches(value: number, comparison: Comparison, threshold: number): boolean {
  switch (comparison) {
    case "GreaterThanThreshold":
      return value > threshold;
    case "GreaterThanOrEqualToThreshold":
      return value >= threshold;
    case "LessThanThreshold":
      return value < threshold;
    default:
      return value <= threshold;
  }
}

const formatNumber = (value: number) => (Number.isInteger(value) ? value.toFixed(1) : String(Math.round(value * 1000) / 1000));

export function evaluateAlarm(state: IncidentState, alarm: Alarm, atMinute: number): { value: AlarmStateValue; reason: string } {
  const period = alarm.spec.period;
  const end = Math.floor(atMinute / period) * period;
  const start = end - alarm.evaluationPeriods * period;
  const points = specSeries(state, alarm.spec, start, end).slice(-alarm.evaluationPeriods);
  const word = COMPARISONS.find((entry) => entry.value === alarm.comparison)?.word ?? "greater than";
  let breaching = 0;
  let present = 0;
  for (const point of points) {
    if (point.value === null) {
      if (alarm.missingData === "breaching") breaching += 1;
      if (alarm.missingData === "breaching" || alarm.missingData === "notBreaching") present += 1;
      continue;
    }
    present += 1;
    if (breaches(point.value, alarm.comparison, alarm.threshold)) breaching += 1;
  }
  if (present === 0) {
    if (alarm.missingData === "ignore") {
      return { value: alarm.state, reason: alarm.stateReason };
    }
    return { value: "INSUFFICIENT_DATA", reason: `Insufficient Data: ${alarm.evaluationPeriods} datapoints were unknown.` };
  }
  const list = points
    .filter((point) => point.value !== null)
    .reverse()
    .map((point) => `${formatNumber(point.value!)} (${formatDatapointTime(point.minute)})`)
    .join(", ");
  if (breaching >= alarm.datapoints) {
    return {
      value: "ALARM",
      reason: `Threshold Crossed: ${breaching} out of the last ${alarm.evaluationPeriods} datapoints [${list}] were ${word} the threshold (${formatNumber(alarm.threshold)}) (minimum ${alarm.datapoints} datapoints for OK -> ALARM transition).`,
    };
  }
  return {
    value: "OK",
    reason: `Threshold Crossed: ${present - breaching} out of the last ${alarm.evaluationPeriods} datapoints [${list}] were not ${word} the threshold (${formatNumber(alarm.threshold)}) (minimum ${alarm.evaluationPeriods - alarm.datapoints + 1} datapoints for ALARM -> OK transition).`,
  };
}

/** Evaluates one alarm at a minute and records the transition and its actions. */
function applyEvaluation(state: IncidentState, alarm: Alarm, minute: number): Alarm {
  const result = evaluateAlarm(state, alarm, minute);
  if (result.value === alarm.state) {
    return { ...alarm, stateReason: result.reason };
  }
  const history: AlarmHistoryItem[] = [
    ...alarm.history,
    {
      minute,
      type: "State update",
      summary: `Alarm updated from ${ALARM_STATE_LABEL[alarm.state]} to ${ALARM_STATE_LABEL[result.value]}`,
      from: alarm.state,
      to: result.value,
    },
  ];
  for (const action of alarm.actions.filter((entry) => entry.trigger === result.value)) {
    const topic = findTopic(state, action.topic);
    history.push({
      minute,
      type: "Action",
      summary: `Successfully executed action ${topicArn(action.topic)}${topic && topic.emails.length > 0 ? ` (email to ${topic.emails.join(", ")}, simulated)` : ""}`,
    });
  }
  return { ...alarm, state: result.value, stateReason: result.reason, stateMinute: minute, history };
}

export interface AlarmInput {
  name: string;
  description: string;
  spec: AlarmMetricSpec | null;
  comparison: Comparison;
  threshold: string;
  datapoints: string;
  evaluationPeriods: string;
  missingData: MissingData;
  actions: AlarmAction[];
}

/** Checks one step of the Create alarm wizard. 0: metric and conditions, 1: actions, 2: name. */
export function validateAlarmStep(state: IncidentState, input: AlarmInput, step: number): string | null {
  if (step === 0) {
    const specError = validateSpec(input.spec);
    if (specError) return specError;
    if (input.threshold.trim() === "" || Number.isNaN(Number(input.threshold))) {
      return "Enter a threshold value. It must be a number.";
    }
    const datapoints = Number(input.datapoints);
    const periods = Number(input.evaluationPeriods);
    if (!Number.isInteger(periods) || periods < 1) return "The evaluation period must be a whole number of at least 1.";
    if (!Number.isInteger(datapoints) || datapoints < 1) return "Datapoints to alarm must be a whole number of at least 1.";
    if (datapoints > periods) return `Datapoints to alarm (${datapoints}) must be less than or equal to the evaluation period (${periods}).`;
    if (periods * (input.spec?.period ?? 1) > 1440) return "The evaluation range (periods x period) can't be longer than one day.";
    return null;
  }
  if (step === 1) {
    for (const action of input.actions) {
      if (!action.topic) return "Select an SNS topic for the notification, or choose Remove.";
      if (!findTopic(state, action.topic)) return `The topic ${action.topic} doesn't exist yet. Choose Create topic first.`;
    }
    return null;
  }
  if (step === 2) {
    const name = input.name.trim();
    if (!name) return "Enter an alarm name.";
    if (name.length > 255) return "The alarm name can be up to 255 characters.";
    if (/[\u0000-\u001f]/.test(name)) return "The alarm name can't contain control characters.";
    if (findAlarm(state, name)) return `An alarm named ${name} already exists. Choose a different name.`;
    return null;
  }
  return null;
}

export function createAlarm(state: IncidentState, input: AlarmInput): SimResult {
  for (const step of [0, 1, 2]) {
    const error = validateAlarmStep(state, input, step);
    if (error) return fail(error);
  }
  const spec = input.spec!;
  const name = input.name.trim();
  const draft: Alarm = {
    name,
    description: input.description.trim(),
    spec: { ...spec, metrics: spec.metrics.map((metric) => ({ ...metric, ref: { ...metric.ref } })), expression: spec.expression ? { ...spec.expression, expression: spec.expression.expression.trim() } : null },
    comparison: input.comparison,
    threshold: Number(input.threshold),
    datapoints: Number(input.datapoints),
    evaluationPeriods: Number(input.evaluationPeriods),
    missingData: input.missingData,
    actions: input.actions.map((action) => ({ ...action })),
    state: "INSUFFICIENT_DATA",
    stateReason: "Unchecked: Initial alarm creation",
    stateMinute: state.clock,
    createdMinute: state.clock,
    history: [{ minute: state.clock, type: "Configuration update", summary: `Alarm "${name}" created` }],
  };
  const alarm = applyEvaluation(state, draft, state.clock);
  return ok({ ...state, alarms: [...state.alarms, alarm] });
}

export function deleteAlarm(state: IncidentState, name: string): SimResult {
  if (!findAlarm(state, name)) return fail(`The alarm ${name} doesn't exist.`);
  return ok({ ...state, alarms: state.alarms.filter((alarm) => alarm.name !== name) });
}

const TOPIC_NAME = /^[A-Za-z0-9_-]{1,256}$/;
const EMAIL = /^[^\s@,]+@[^\s@,]+\.[^\s@,]+$/;

export function createTopic(state: IncidentState, rawName: string, rawEmails: string): SimResult {
  const name = rawName.trim();
  if (!TOPIC_NAME.test(name)) {
    return fail("Topic names can contain only letters, numbers, hyphens (-) and underscores (_), up to 256 characters.");
  }
  if (findTopic(state, name)) {
    return fail(`A topic named ${name} already exists. Choose Select an existing SNS topic to use it.`);
  }
  const emails = rawEmails
    .split(",")
    .map((email) => email.trim())
    .filter(Boolean);
  if (emails.length === 0) {
    return fail("Enter at least one email endpoint that receives the notification, like oncall@example.com.");
  }
  const invalid = emails.find((email) => !EMAIL.test(email));
  if (invalid) {
    return fail(`${invalid} isn't a valid email address. Use the format name@example.com.`);
  }
  return ok({ ...state, topics: [...state.topics, { name, emails }] });
}

/** Moves simulated time forward 10 minutes and evaluates every alarm minute by minute. */
export function refresh(state: IncidentState, observe?: string): IncidentState {
  let next = state;
  for (let step = 0; step < REFRESH_MINUTES; step += 1) {
    const minute = next.clock + 1;
    const moved: IncidentState = { ...next, clock: minute };
    next = { ...moved, alarms: moved.alarms.map((alarm) => applyEvaluation(moved, alarm, minute)) };
  }
  return observe ? observeAlarm(next, observe) : next;
}

function healthyRouting(fn: LambdaFunction, routing: AliasRouting): boolean {
  return brokenShare(fn, routing) === 0;
}

/** The last ALARM -> OK transition after version 8 went live, if any. */
function recoveryMinute(alarm: Alarm): number | null {
  const recoveries = alarm.history.filter((item) => item.type === "State update" && item.from === "ALARM" && item.to === "OK" && item.minute > DEPLOY_MINUTE);
  return recoveries.length > 0 ? recoveries[recoveries.length - 1].minute : null;
}

/** The learner looks at an alarm (its page, or the list after Refresh). Seeing the recovery counts for the last task. */
export function observeAlarm(state: IncidentState, name: string): IncidentState {
  const fn = findFunction(state, LAB_FUNCTION);
  const alias = liveAlias(state);
  const candidates = name === "*" ? state.alarms.filter(isLabAlarm) : state.alarms.filter((alarm) => alarm.name === name && isLabAlarm(alarm));
  if (!fn || !alias || !healthyRouting(fn, alias.routing)) {
    return state;
  }
  for (const alarm of candidates) {
    const minute = recoveryMinute(alarm);
    if (alarm.state === "OK" && minute !== null) {
      return { ...state, observedRecovery: { alarm: alarm.name, minute } };
    }
  }
  return state;
}

/* ------------------------------------------------------------------------ */
/* Lambda actions                                                            */
/* ------------------------------------------------------------------------ */

export interface AliasInput {
  description: string;
  version: string;
  additionalVersion: string | null;
  weight: string;
}

export function updateAlias(state: IncidentState, fnName: string, aliasName: string, input: AliasInput): SimResult {
  const fn = findFunction(state, fnName);
  const alias = fn && findAlias(fn, aliasName);
  if (!fn || !alias) {
    return fail(`The alias ${aliasName} doesn't exist.`);
  }
  const versions = ["$LATEST", ...fn.versions.map((version) => version.version)];
  if (!versions.includes(input.version)) {
    return fail("Choose a version for the alias.");
  }
  let routing: AliasRouting = ROUTE_TO(input.version);
  if (input.additionalVersion) {
    const weight = Number(input.weight);
    if (input.version === "$LATEST" || input.additionalVersion === "$LATEST") {
      return fail("A weighted alias can't route traffic to $LATEST. Choose published versions for both.");
    }
    if (input.additionalVersion === input.version) {
      return fail("The additional version must be different from the alias version.");
    }
    if (!versions.includes(input.additionalVersion)) {
      return fail("Choose an additional version that exists.");
    }
    if (input.weight.trim() === "" || Number.isNaN(weight) || weight < 0 || weight > 100) {
      return fail("Enter a weight from 0 to 100 percent for the additional version.");
    }
    routing = { version: input.version, additionalVersion: input.additionalVersion, additionalWeight: weight };
  }
  const updated: FunctionAlias = {
    ...alias,
    description: input.description.trim(),
    routing,
    history: [...alias.history.filter((change) => change.minute < state.clock), { minute: state.clock, routing }],
  };
  return ok({
    ...state,
    functions: state.functions.map((entry) => (entry.name === fn.name ? { ...entry, aliases: entry.aliases.map((item) => (item.name === alias.name ? updated : item)) } : entry)),
  });
}

export function updateGeneralConfig(state: IncidentState, fnName: string, input: { description: string; memoryMb: string; timeoutSec: string }): SimResult {
  const fn = findFunction(state, fnName);
  if (!fn) return fail(`The function ${fnName} doesn't exist.`);
  const memory = Number(input.memoryMb);
  const timeout = Number(input.timeoutSec);
  if (!Number.isInteger(memory) || memory < 128 || memory > 10240) {
    return fail("Memory must be a whole number of MB from 128 to 10240.");
  }
  if (!Number.isInteger(timeout) || timeout < 1 || timeout > 900) {
    return fail("Timeout must be a whole number of seconds from 1 to 900 (15 minutes).");
  }
  return ok({
    ...state,
    latestConfigEdited: state.latestConfigEdited || fn.name === LAB_FUNCTION,
    functions: state.functions.map((entry) =>
      entry.name === fn.name ? { ...entry, description: input.description.trim(), memoryMb: memory, timeoutSec: timeout, lastModifiedMinute: state.clock } : entry,
    ),
  });
}

/** Runs the function's $LATEST code once with a test event. */
export function invokeTest(state: IncidentState, fnName: string, eventJson: string): SimResult {
  const fn = findFunction(state, fnName);
  if (!fn) return fail(`The function ${fnName} doesn't exist.`);
  try {
    JSON.parse(eventJson);
  } catch (error) {
    return fail(`The event JSON isn't valid: ${(error as Error).message}`);
  }
  const count = state.testInvocations;
  const request = buildRequest(fn, ROUTE_TO("$LATEST"), Math.max(0, state.clock - 1), count, 60, 900 + (fn.name === "catalog-api" ? 1 : 0));
  const failed = request.status >= 500;
  const response = failed
    ? JSON.stringify({ errorType: request.errorType, errorMessage: request.message, trace: [`${request.errorType}: ${request.message}`, "    at PaymentsClient.post (/var/task/payments-client.mjs:48:13)"] }, null, 2)
    : JSON.stringify({ statusCode: request.status, body: JSON.stringify(request.status === 200 ? { chargeId: `ch_${request.requestId.slice(0, 12)}` } : { message: request.message }) }, null, 2);
  const logs = [
    `START RequestId: ${request.requestId} Version: $LATEST`,
    `${new Date(request.timestampMs).toISOString()}\t${request.requestId}\t${request.level}\t${JSON.stringify({ level: request.level, message: request.message, ...(request.errorType ? { errorType: request.errorType } : {}), version: "$LATEST", durationMs: request.durationMs })}`,
    `END RequestId: ${request.requestId}`,
    `REPORT RequestId: ${request.requestId}\tDuration: ${request.durationMs}.00 ms\tBilled Duration: ${request.durationMs + 1} ms\tMemory Size: ${fn.memoryMb} MB\tMax Memory Used: 94 MB`,
  ].join("\n");
  return ok({
    ...state,
    testInvocations: count + 1,
    lastTest: { status: failed ? "Failed" : "Succeeded", response, logs, durationMs: request.durationMs, requestId: request.requestId },
  });
}

/* ------------------------------------------------------------------------ */
/* Tasks                                                                     */
/* ------------------------------------------------------------------------ */

const PERIOD_OK = 1;

/** True when the alarm's series is the checkout error rate in percent (100 * 5xx / requests). */
function watchesErrorRate(state: IncidentState, spec: AlarmMetricSpec): boolean {
  if (!spec.expression || spec.expression.id !== spec.returnId || validateSpec(spec)) {
    return false;
  }
  const from = DEPLOY_MINUTE - 20;
  const to = DEPLOY_MINUTE + 20;
  const series = specSeries(state, { ...spec, period: 1 }, from, to);
  const count = metricSeries(state, { namespace: "AWS/ApiGateway", metricName: "Count", dimensionName: "ApiName", dimensionValue: LAB_API }, "Sum", 1, from, to);
  const errors = metricSeries(state, { namespace: "AWS/ApiGateway", metricName: "5XXError", dimensionName: "ApiName", dimensionValue: LAB_API }, "Sum", 1, from, to);
  return series.length > 0 && series.every((point, index) => {
    const total = count[index]?.value;
    const failed = errors[index]?.value;
    if (point.value === null || !total || failed === null || failed === undefined) return false;
    return Math.abs(point.value - (100 * failed) / total) < 0.01;
  });
}

function hasEmailAction(state: IncidentState, alarm: Alarm): boolean {
  return alarm.actions.some((action) => action.trigger === "ALARM" && (findTopic(state, action.topic)?.emails.length ?? 0) > 0);
}

function alarmProblem(state: IncidentState, alarm: Alarm): string | null {
  if (!watchesErrorRate(state, alarm.spec)) {
    const single = !alarm.spec.expression || alarm.spec.expression.id !== alarm.spec.returnId ? alarm.spec.metrics.find((metric) => metric.id === alarm.spec.returnId) : undefined;
    if (single && (single.ref.metricName === "5XXError" || single.ref.metricName === "Errors")) {
      return `${alarm.name} watches the raw ${single.ref.metricName} count. Traffic rises and falls during the day, so a fixed count fires at busy times and misses failures when traffic is quiet. Alarm on the rate instead: add Count (m1) and 5XXError (m2) with Sum, then the math expression e1 = 100 * m2 / m1.`;
    }
    return `${alarm.name} doesn't watch the error rate. In Select metric, add checkout-api Count (m1) and 5XXError (m2) with the Sum statistic, choose Add math and enter e1 = 100 * m2 / m1, then alarm on e1.`;
  }
  if (alarm.spec.period !== PERIOD_OK) return `${alarm.name} uses a ${periodLabel(alarm.spec.period)} period. Use 1 minute so the alarm reacts quickly.`;
  if (alarm.comparison !== "GreaterThanThreshold" && alarm.comparison !== "GreaterThanOrEqualToThreshold") {
    return `${alarm.name} fires when the error rate is low. Choose Greater, so it fires when the rate goes above the threshold.`;
  }
  if (alarm.threshold > 10 || alarm.threshold <= 0) {
    return `${alarm.name} has a threshold of ${alarm.threshold}%. Use a threshold from above 0 to 10%, like 5, so a real incident trips it.`;
  }
  if (alarm.datapoints !== 3 || alarm.evaluationPeriods !== 5) {
    return `${alarm.name} uses ${alarm.datapoints} out of ${alarm.evaluationPeriods} datapoints. Use 3 out of 5, so one noisy minute doesn't page anyone.`;
  }
  if (!hasEmailAction(state, alarm)) {
    return `${alarm.name} doesn't notify anyone. Add an In alarm notification to an SNS topic with an email endpoint, like ${LAB_TOPIC}.`;
  }
  return null;
}

export const isLabAlarm = (alarm: Alarm) => alarm.name !== "catalog-api-latency";

function labAlarm(state: IncidentState): Alarm | undefined {
  return state.alarms.find((alarm) => isLabAlarm(alarm) && alarmProblem(state, alarm) === null);
}

function labDashboard(state: IncidentState): Dashboard | undefined {
  const dashboard = findDashboard(state, LAB_DASHBOARD);
  if (!dashboard || dashboard.unsaved) return undefined;
  const coverage = dashboardCoverage(dashboard);
  return coverage.requests && coverage.errors && coverage.latency ? dashboard : undefined;
}

function dashboardHint(state: IncidentState): string {
  const dashboard = findDashboard(state, LAB_DASHBOARD);
  if (!dashboard) {
    const other = state.dashboards[0];
    return other ? `Your dashboard is named ${dyn(other.name)}. Create one named ${dyn(LAB_DASHBOARD)}.` : `In CloudWatch, open Dashboards and choose Create dashboard. Name it ${dyn(LAB_DASHBOARD)}.`;
  }
  const coverage = dashboardCoverage(dashboard);
  if (dashboard.widgets.length === 0) return "Choose Add widget, pick Line, and graph metrics from AWS/ApiGateway for checkout-api.";
  if (coverage.countAverage && !coverage.requests) {
    return "Count with the Average statistic is always 1, because every request adds a 1. In Graphed metrics, change Count to Sum to see requests per period.";
  }
  if (!coverage.requests) return `Add the request count: AWS/ApiGateway Count for ${dyn(LAB_API)} with the Sum statistic.`;
  if (!coverage.errors) return `Add the errors: 5XXError for ${dyn(LAB_API)} (Sum), or Lambda Errors for the function.`;
  if (coverage.latencyAverage && !coverage.latency) {
    return "Your latency widget uses an average, which hides the slow requests customers complain about. Change Latency to p99.";
  }
  if (!coverage.latency) return `Add the latency: AWS/ApiGateway Latency for ${dyn(LAB_API)} with the p99 statistic.`;
  if (coverage.wrongResource && !coverage.requests) return `Some widgets graph catalog-api. The incident is in ${dyn(LAB_API)}.`;
  return "You have unsaved changes. Choose Save on the dashboard.";
}

function alarmHint(state: IncidentState): string {
  const mine = state.alarms.filter(isLabAlarm);
  if (mine.length === 0) {
    return `Open All alarms and choose Create alarm. Alarm on the error rate e1 = 100 * m2 / m1 (m1 = Count, m2 = 5XXError, both Sum, 1 minute), Greater than 5 for 3 out of 5 datapoints, notify ${dyn(LAB_TOPIC)}, and name it ${dyn(LAB_ALARM)}.`;
  }
  return alarmProblem(state, mine[mine.length - 1]) ?? "";
}

function logsHint(state: IncidentState): string {
  const last = state.queries[state.queries.length - 1];
  if (!last) return `Open Logs Insights, select ${dyn(LAB_LOG_GROUP)}, and run a query.`;
  if (!last.logGroups.includes(LAB_LOG_GROUP)) return `Your last query ran on ${dyn(last.logGroups.join(", "))}. Select ${dyn(LAB_LOG_GROUP)}, the function's log group.`;
  if (!last.filtersErrors) return 'Your query looks at every log event. Add filter level = "ERROR" to keep only the failures.';
  if (last.groupBy.length === 0) return "Now group the errors: add | stats count(*) by errorType to see which error is behind the failures.";
  if (!last.findsTimeout) return "The results don't show the errors since 14:20. Pick a time range of 1h or 3h and run the query again.";
  return "";
}

function traceHint(state: IncidentState): string {
  if (state.lastFailingTrace) {
    return "That failure is the occasional 503 from the payments service, which happened before the deploy too. Open one of the slow failures since 14:20 (filter with fault AND responsetime > 1).";
  }
  return "Open Trace Map to see where the faults are, then open Traces, filter with fault, and open the slowest failing trace.";
}

function liveRouting(state: IncidentState): AliasRouting | undefined {
  return liveAlias(state)?.routing;
}

function onGoodVersion(routing: AliasRouting | undefined): boolean {
  return Boolean(routing && routing.version === GOOD_VERSION && (!routing.additionalVersion || routing.additionalWeight === 0));
}

function fixHint(state: IncidentState): string {
  const routing = liveRouting(state);
  if (!onGoodVersion(routing)) {
    if (routing?.additionalVersion && routing.additionalWeight > 0) {
      return `The live alias splits traffic between ${dyn(routingLabel(routing))}. Remove the additional version so 100% of checkouts go to version 7.`;
    }
    if (state.latestConfigEdited && routing?.version === BAD_VERSION) {
      return "You changed the function's configuration, which only updates $LATEST. The live alias still points to version 8, and published versions are immutable, so v8 keeps its 300 ms payment timeout in code. Edit the live alias and choose version 7.";
    }
    if (routing && routing.version !== BAD_VERSION) {
      return `The live alias points to version ${dyn(routing.version)}. Version 7 was the last good version before the deploy. Point live at version 7.`;
    }
    return "In Lambda, open checkout-api, then Aliases, then live. Choose Edit and change the version from 8 to 7.";
  }
  const alarm = labAlarm(state);
  if (!alarm) return "Create the error-rate alarm first (task 2), so you can watch it recover.";
  if (!state.observedRecovery) {
    if (alarm.state === "ALARM" || recoveryMinute(alarm) === null) {
      return `Version 7 is live. In CloudWatch, open All alarms and choose Refresh to let 10 minutes pass, until ${dyn(alarm.name)} returns to OK.`;
    }
    return `Open ${dyn(alarm.name)} in All alarms to confirm it's back to OK.`;
  }
  return "";
}

export function incidentResponseAwsTasks(state: IncidentState): LabTask[] {
  const dashboardDone = Boolean(labDashboard(state));
  const alarmDone = Boolean(labAlarm(state));
  const logsDone = state.queries.some((run) => run.logGroups.includes(LAB_LOG_GROUP) && run.filtersErrors && run.groupBy.length > 0 && run.findsTimeout);
  const traceDone = Boolean(state.timeoutTrace);
  const fixDone = onGoodVersion(liveRouting(state)) && Boolean(state.observedRecovery);
  return [
    {
      id: "build-dashboard",
      title: "Build an operations dashboard",
      detail: `In CloudWatch, create a dashboard named ${LAB_DASHBOARD}. Add line widgets for ${LAB_API}: requests (Count, Sum), errors (5XXError, Sum) and latency (Latency, p99). Then save the dashboard.`,
      done: dashboardDone,
      hint: dashboardDone ? null : dashboardHint(state),
    },
    {
      id: "create-alarm",
      title: "Alarm on the error rate",
      detail: `From All alarms, create an alarm on e1 = 100 * m2 / m1, where m1 is Count and m2 is 5XXError for ${LAB_API} (Sum, 1 minute). Alarm when it's greater than 5 for 3 out of 5 datapoints, notify a new SNS topic ${LAB_TOPIC} with your email, and name it ${LAB_ALARM}.`,
      done: alarmDone,
      hint: alarmDone ? null : alarmHint(state),
    },
    {
      id: "investigate-logs",
      title: "Find the errors in the logs",
      detail: `In Logs Insights, select ${LAB_LOG_GROUP} and a 1h range. Filter to the errors and group them, for example: filter level = "ERROR" | stats count(*) by errorType. Try by bin(5m) to see when they started.`,
      done: logsDone,
      hint: logsDone ? null : logsHint(state),
    },
    {
      id: "trace-request",
      title: "Trace a slow request",
      detail: "Open Trace Map under X-Ray traces and check which node is red. Then open Traces, filter to failing requests (fault), and open the slowest one to see the calls to the payments service.",
      done: traceDone,
      hint: traceDone ? null : traceHint(state),
    },
    {
      id: "fix-and-verify",
      title: "Fix the problem and verify recovery",
      detail: `In Lambda, open ${LAB_FUNCTION}, then Aliases, then ${LAB_ALIAS}. Choose Edit and point it back to version ${GOOD_VERSION}. Then, in CloudWatch, Refresh All alarms until ${LAB_ALARM} returns to OK.`,
      done: fixDone,
      hint: fixDone ? null : fixHint(state),
    },
  ];
}

/* ------------------------------------------------------------------------ */
/* Project resources                                                         */
/* ------------------------------------------------------------------------ */

export function incidentResponseAwsResources(state: IncidentState): ProjectResource[] {
  const dashboard = labDashboard(state) ?? findDashboard(state, LAB_DASHBOARD);
  const alarm = labAlarm(state) ?? state.alarms.filter(isLabAlarm).at(-1);
  const query = [...state.queries].reverse().find((run) => run.filtersErrors && run.groupBy.length > 0 && run.findsTimeout) ?? state.queries.at(-1);
  const alias = liveAlias(state);
  const lastChange = alias?.history[alias.history.length - 1];
  const fixed = onGoodVersion(alias?.routing) && lastChange && lastChange.minute > DEPLOY_MINUTE;
  const incidentRate = Math.round(errorRateBetween(state, DEPLOY_MINUTE, lastChange && fixed ? lastChange.minute : state.clock));
  const comparison = alarm ? (COMPARISONS.find((entry) => entry.value === alarm.comparison)?.symbol ?? ">") : ">";
  const recovery = state.observedRecovery;
  return [
    {
      label: "CloudWatch dashboard",
      value: dashboard
        ? `${dashboard.name} (${dashboard.widgets.length} widget${dashboard.widgets.length === 1 ? "" : "s"}: ${dashboard.widgets.flatMap((widget) => widget.metrics.map(widgetLabel)).join(", ")})`
        : "Not created",
    },
    {
      label: "Error-rate alarm",
      value: alarm
        ? `${alarm.name}: ${specSummary(alarm.spec)} ${comparison} ${alarm.threshold} for ${alarm.datapoints} of ${alarm.evaluationPeriods} ${periodLabel(alarm.spec.period)} periods${alarm.actions[0] ? `, notifies ${alarm.actions.map((action) => action.topic).join(", ")}` : ""}`
        : "Not created",
    },
    { label: "Key log query", value: query ? `${query.query.replace(/\s*\n\s*/g, " ")} (on ${query.logGroups.join(", ")})` : "Not run" },
    {
      label: "Root cause",
      value: `PaymentGatewayTimeout after version ${BAD_VERSION} lowered the payment client timeout from 3000 ms to 300 ms at ${formatMinute(DEPLOY_MINUTE)} UTC (about ${incidentRate}% of checkouts failed)`,
    },
    {
      label: "Fix",
      value: fixed && lastChange ? `${LAB_ALIAS} alias moved from version ${BAD_VERSION} back to version ${GOOD_VERSION} at ${formatMinute(lastChange.minute)} UTC` : `${LAB_ALIAS} alias still on ${alias ? routingLabel(alias.routing) : "version 8"}`,
    },
    {
      label: "Recovery",
      value:
        recovery && lastChange
          ? `${recovery.alarm} returned to OK at ${formatMinute(recovery.minute)} UTC, ${Math.max(0, recovery.minute - lastChange.minute)} minutes after the rollback`
          : "Not confirmed",
    },
  ];
}
