import { plainGuideText } from "@/lib/labs/guide-text";
import { describe, expect, it } from "vitest";
import {
  addWidget,
  createAlarm,
  createDashboard,
  createInitialIncidentState,
  createTopic,
  DEPLOY_MINUTE,
  errorRateBetween,
  filterTraces,
  findAlarm,
  findTrace,
  incidentResponseAwsResources,
  incidentResponseAwsTasks,
  invokeTest,
  isTimeoutTrace,
  LAB_LOG_GROUP,
  listTraces,
  metricSeries,
  observeAlarm,
  openTrace,
  parseExpression,
  refresh,
  removeWidget,
  runQuery,
  saveDashboard,
  traceMap,
  traceSegments,
  updateAlias,
  updateGeneralConfig,
  validateAlarmStep,
  type AlarmInput,
  type AlarmMetricSpec,
  type IncidentState,
  type MetricRef,
  type SimResult,
  type Statistic,
} from "./incident-response-aws-sim";

const api = (metricName: string): MetricRef => ({ namespace: "AWS/ApiGateway", metricName, dimensionName: "ApiName", dimensionValue: "checkout-api" });
const metric = (metricName: string, stat: Statistic) => ({ ref: api(metricName), stat });

function expectOk(result: SimResult): IncidentState {
  if (!result.ok) throw new Error(`Expected success, got: ${result.error}`);
  return result.state;
}
function expectError(result: SimResult, pattern: RegExp) {
  expect(result.ok).toBe(false);
  if (!result.ok) expect(result.error).toMatch(pattern);
}
const task = (state: IncidentState, id: string) => incidentResponseAwsTasks(state).find((entry) => entry.id === id)!;

const RATE_SPEC: AlarmMetricSpec = {
  metrics: [
    { id: "m1", ref: api("Count"), stat: "Sum" },
    { id: "m2", ref: api("5XXError"), stat: "Sum" },
  ],
  expression: { id: "e1", expression: "100 * m2 / m1", label: "Error rate (%)" },
  returnId: "e1",
  period: 1,
};

function alarmInput(overrides: Partial<AlarmInput> = {}): AlarmInput {
  return {
    name: "checkout-error-rate",
    description: "",
    spec: RATE_SPEC,
    comparison: "GreaterThanThreshold",
    threshold: "5",
    datapoints: "3",
    evaluationPeriods: "5",
    missingData: "notBreaching",
    actions: [{ trigger: "ALARM", topic: "checkout-oncall" }],
    ...overrides,
  };
}

function withTopic(state: IncidentState) {
  return expectOk(createTopic(state, "checkout-oncall", "oncall@example.com"));
}

function withDashboard(state: IncidentState) {
  let next = expectOk(createDashboard(state, "checkout-ops"));
  next = expectOk(addWidget(next, "checkout-ops", { type: "line", title: "Requests and errors", period: 5, metrics: [metric("Count", "Sum"), metric("5XXError", "Sum")] }));
  next = expectOk(addWidget(next, "checkout-ops", { type: "line", title: "", period: 5, metrics: [metric("Latency", "p99")] }));
  return expectOk(saveDashboard(next, "checkout-ops"));
}

const ERROR_QUERY = 'fields @timestamp, @message\n| filter level = "ERROR"\n| stats count(*) by errorType\n| sort count(*) desc';

describe("incident response on AWS: the seeded data", () => {
  it("starts 40 minutes after version 8 went live, with checkout failing about 22% of the time", () => {
    const state = createInitialIncidentState();
    expect(state.clock - DEPLOY_MINUTE).toBe(40);
    expect(errorRateBetween(state, 0, DEPLOY_MINUTE)).toBeLessThan(1);
    const rate = errorRateBetween(state, DEPLOY_MINUTE, state.clock);
    expect(rate).toBeGreaterThan(18);
    expect(rate).toBeLessThan(26);
    expect(incidentResponseAwsTasks(state).every((entry) => !entry.done)).toBe(true);
  });

  it("is deterministic and the p99 latency spikes at the deploy", () => {
    const one = createInitialIncidentState();
    const two = createInitialIncidentState();
    const before = metricSeries(one, api("Latency"), "p99", 20, 100, 140).map((point) => point.value!);
    const after = metricSeries(one, api("Latency"), "p99", 20, 140, 180).map((point) => point.value!);
    expect(Math.max(...before)).toBeLessThan(700);
    expect(Math.min(...after)).toBeGreaterThan(1000);
    expect(metricSeries(two, api("Latency"), "p99", 20, 140, 180).map((point) => point.value)).toEqual(after);
    // Every request adds a 1 to Count, so its average is always 1.
    expect(metricSeries(one, api("Count"), "Average", 5, 0, 30).every((point) => point.value === 1)).toBe(true);
  });
});

describe("dashboards", () => {
  it("validates names and widgets", () => {
    const state = createInitialIncidentState();
    expectError(createDashboard(state, "checkout ops"), /only letters, numbers, hyphens/);
    const next = expectOk(createDashboard(state, "checkout-ops"));
    expectError(createDashboard(next, "checkout-ops"), /already exists/);
    expectError(addWidget(next, "checkout-ops", { type: "line", title: "", period: 5, metrics: [] }), /Select at least one metric/);
  });

  it("teaches the right statistics and completes when saved", () => {
    let state = expectOk(createDashboard(createInitialIncidentState(), "checkout-ops"));
    state = expectOk(addWidget(state, "checkout-ops", { type: "line", title: "", period: 5, metrics: [metric("Count", "Average")] }));
    expect(plainGuideText(task(state, "build-dashboard").hint ?? "")).toMatch(/Count with the Average statistic is always 1/);
    state = expectOk(removeWidget(state, "checkout-ops", "widget-1"));
    state = expectOk(addWidget(state, "checkout-ops", { type: "line", title: "", period: 5, metrics: [metric("Count", "Sum"), metric("5XXError", "Sum"), metric("Latency", "Average")] }));
    expect(plainGuideText(task(state, "build-dashboard").hint ?? "")).toMatch(/average, which hides the slow requests/);
    state = expectOk(addWidget(state, "checkout-ops", { type: "number", title: "", period: 5, metrics: [metric("Latency", "p99")] }));
    expect(state.dashboards[0].widgets[1].title).toBe("Latency");
    expect(plainGuideText(task(state, "build-dashboard").hint ?? "")).toMatch(/unsaved changes/);
    state = expectOk(saveDashboard(state, "checkout-ops"));
    expect(task(state, "build-dashboard").done).toBe(true);
  });
});

describe("alarms", () => {
  it("checks the metric math and each wizard step", () => {
    const state = createInitialIncidentState();
    expect(parseExpression("100 * m2 / m1").ok).toBe(true);
    const fn = parseExpression("SUM(METRICS())");
    expect(fn.ok === false && fn.error).toMatch(/Functions like SUM\(\) aren't available/);
    expect(validateAlarmStep(state, alarmInput({ spec: null }), 0)).toMatch(/Select a metric/);
    expect(validateAlarmStep(state, alarmInput({ spec: { ...RATE_SPEC, expression: { id: "e1", expression: "100 * m3 / m1", label: "" } } }), 0)).toMatch(
      /uses m3, but there's no metric with the id m3/,
    );
    expect(validateAlarmStep(state, alarmInput({ threshold: "five" }), 0)).toMatch(/must be a number/);
    expect(validateAlarmStep(state, alarmInput({ datapoints: "6" }), 0)).toMatch(/less than or equal to the evaluation period/);
    expect(validateAlarmStep(state, alarmInput(), 1)).toMatch(/doesn't exist yet. Choose Create topic/);
    expect(validateAlarmStep(state, alarmInput({ name: " " }), 2)).toMatch(/Enter an alarm name/);
  });

  it("validates the new SNS topic", () => {
    const state = createInitialIncidentState();
    expectError(createTopic(state, "checkout oncall", "a@example.com"), /only letters, numbers/);
    expectError(createTopic(state, "checkout-oncall", ""), /at least one email/);
    expectError(createTopic(state, "checkout-oncall", "oncall"), /isn't a valid email/);
    expectError(createTopic(state, "platform-alerts", "a@example.com"), /already exists/);
  });

  it("accepts a raw error count alarm but explains why the rate is better", () => {
    const state = withTopic(createInitialIncidentState());
    const raw = expectOk(
      createAlarm(state, alarmInput({ name: "checkout-5xx", spec: { metrics: [{ id: "m1", ref: api("5XXError"), stat: "Sum" }], expression: null, returnId: "m1", period: 1 } })),
    );
    expect(findAlarm(raw, "checkout-5xx")?.state).toBe("ALARM");
    expect(task(raw, "create-alarm").done).toBe(false);
    expect(plainGuideText(task(raw, "create-alarm").hint ?? "")).toMatch(/raw 5XXError count. Traffic rises and falls/);
  });

  it("creates the error-rate alarm, which goes straight to In alarm", () => {
    let state = withTopic(createInitialIncidentState());
    state = expectOk(createAlarm(state, alarmInput({ name: "rate-1", threshold: "15" })));
    expect(plainGuideText(task(state, "create-alarm").hint ?? "")).toMatch(/threshold of 15%/);
    state = expectOk(createAlarm(state, alarmInput({ name: "rate-2", datapoints: "1", evaluationPeriods: "1" })));
    expect(plainGuideText(task(state, "create-alarm").hint ?? "")).toMatch(/1 out of 1 datapoints/);
    state = expectOk(createAlarm(state, alarmInput({ name: "rate-3", actions: [] })));
    expect(plainGuideText(task(state, "create-alarm").hint ?? "")).toMatch(/doesn't notify anyone/);
    state = expectOk(createAlarm(state, alarmInput()));
    const alarm = findAlarm(state, "checkout-error-rate")!;
    expect(alarm.state).toBe("ALARM");
    expect(alarm.stateReason).toMatch(/^Threshold Crossed: 5 out of the last 5 datapoints/);
    expect(alarm.history.map((item) => item.summary)).toEqual([
      'Alarm "checkout-error-rate" created',
      "Alarm updated from Insufficient data to In alarm",
      expect.stringMatching(/Successfully executed action arn:aws:sns:us-east-1:123456789012:checkout-oncall/),
    ]);
    expect(task(state, "create-alarm").done).toBe(true);
    expectError(createAlarm(state, alarmInput()), /already exists/);
  });
});

describe("Logs Insights", () => {
  it("explains what it can't run", () => {
    const state = createInitialIncidentState();
    expect(runQuery(state, { logGroups: [], query: "fields @message", rangeMinutes: 60 })).toEqual({ ok: false, error: "Select at least one log group to query." });
    const parse = runQuery(state, { logGroups: [LAB_LOG_GROUP], query: "parse @message 'x'", rangeMinutes: 60 });
    expect(parse.ok === false && parse.error).toMatch(/The parse command works in real Logs Insights/);
    const unknown = runQuery(state, { logGroups: [LAB_LOG_GROUP], query: "fields @message | grep error", rangeMinutes: 60 });
    expect(unknown.ok === false && unknown.error).toMatch(/Unrecognized command "grep"/);
    const unquoted = runQuery(state, { logGroups: [LAB_LOG_GROUP], query: "filter level = ERROR", rangeMinutes: 60 });
    expect(unquoted.ok === false && unquoted.error).toMatch(/Write a condition like level = "ERROR"/);
  });

  it("runs the default query newest first", () => {
    const outcome = runQuery(createInitialIncidentState(), { logGroups: [LAB_LOG_GROUP], query: "fields @timestamp, @message\n| sort @timestamp desc\n| limit 20", rangeMinutes: 60 });
    if (!outcome.ok) throw new Error(outcome.error);
    expect(outcome.result.rows).toHaveLength(20);
    expect(outcome.result.matched).toBeGreaterThan(5000);
    expect(String(outcome.result.rows[0]["@timestamp"])).toMatch(/^2025-03-14 14:59:/);
    expect(plainGuideText(task(outcome.state, "investigate-logs").hint ?? "")).toMatch(/Add filter level = "ERROR"/);
  });

  it("groups the errors by type, which finds PaymentGatewayTimeout", () => {
    let state = createInitialIncidentState();
    const filterOnly = runQuery(state, { logGroups: [LAB_LOG_GROUP], query: "filter @message like /Timeout/", rangeMinutes: 60 });
    if (!filterOnly.ok) throw new Error(filterOnly.error);
    expect(plainGuideText(task(filterOnly.state, "investigate-logs").hint ?? "")).toMatch(/stats count\(\*\) by errorType/);
    const outcome = runQuery(state, { logGroups: [LAB_LOG_GROUP], query: ERROR_QUERY, rangeMinutes: 60 });
    if (!outcome.ok) throw new Error(outcome.error);
    state = outcome.state;
    expect(outcome.result.columns).toEqual(["errorType", "count(*)"]);
    expect(outcome.result.rows[0].errorType).toBe("PaymentGatewayTimeout");
    expect(Number(outcome.result.rows[0]["count(*)"])).toBeGreaterThan(800);
    expect(task(state, "investigate-logs").done).toBe(true);
  });

  it("charts errors over time with bin()", () => {
    const outcome = runQuery(createInitialIncidentState(), {
      logGroups: [LAB_LOG_GROUP],
      query: 'filter level = "ERROR" | stats count(*) as errors by bin(5m)',
      rangeMinutes: 60,
    });
    if (!outcome.ok) throw new Error(outcome.error);
    const points = outcome.result.visualization!.series[0].points;
    expect(points.length).toBeGreaterThan(8);
    const beforeDeploy = points.filter((point) => point.minute < DEPLOY_MINUTE).map((point) => point.value);
    const afterDeploy = points.filter((point) => point.minute >= DEPLOY_MINUTE).map((point) => point.value);
    expect(Math.max(...beforeDeploy, 0)).toBeLessThan(10);
    expect(Math.min(...afterDeploy)).toBeGreaterThan(80);
    expect(String(outcome.result.rows.at(-1)!["bin(5m)"])).toBe("2025-03-14 14:55:00.000");
  });
});

describe("traces", () => {
  it("filters traces and shows the payments timeouts", () => {
    const state = createInitialIncidentState();
    const traces = listTraces(state, 30);
    expect(traces.length).toBeGreaterThan(50);
    const bad = filterTraces(traces, "fault AND responsetime > 1");
    if (!bad.ok) throw new Error(bad.error);
    expect(bad.traces.length).toBeGreaterThan(5);
    expect(bad.traces.every((trace) => trace.status === 502 && trace.version === "8")).toBe(true);
    const invalid = filterTraces(traces, "latency > 1");
    expect(invalid.ok === false && invalid.error).toMatch(/"latency" isn't a filter expression keyword/);
    const service = filterTraces(traces, 'service("payments.example.com") { fault }');
    expect(service.ok && service.traces.length).toBe(bad.traces.length);
    const segments = traceSegments(bad.traces[0]);
    const charges = segments.filter((segment) => segment.name === "POST /charge");
    expect(charges).toHaveLength(3);
    expect(charges.every((segment) => segment.status === "Fault" && segment.durationMs === 300)).toBe(true);
    expect(segments.find((segment) => segment.origin === "AWS::Lambda::Function")?.annotations.version).toBe("8");
    const map = traceMap(state, 30).nodes.find((node) => node.id === "payments")!;
    expect(map.faultPercent).toBeGreaterThan(30);
  });

  it("completes the task when a failing trace with the timeout is opened", () => {
    let state = createInitialIncidentState();
    const traces = listTraces(state, 180);
    const healthy = traces.find((trace) => !trace.fault)!;
    state = expectOk(openTrace(state, healthy.id));
    expect(task(state, "trace-request").done).toBe(false);
    const other = traces.find((trace) => trace.fault && !isTimeoutTrace(trace));
    if (other) {
      state = expectOk(openTrace(state, other.id));
      expect(plainGuideText(task(state, "trace-request").hint ?? "")).toMatch(/occasional 503/);
    }
    const timeout = traces.find((trace) => trace.fault && isTimeoutTrace(trace))!;
    expect(findTrace(state, timeout.id)?.id).toBe(timeout.id);
    state = expectOk(openTrace(state, timeout.id));
    expect(task(state, "trace-request").done).toBe(true);
    expectError(openTrace(state, "1-00000000-000000000000000000000000"), /wasn't found/);
  });
});

describe("the fix", () => {
  function readyState() {
    let state = withDashboard(withTopic(createInitialIncidentState()));
    state = expectOk(createAlarm(state, alarmInput()));
    return state;
  }

  it("explains that changing $LATEST doesn't change version 8", () => {
    let state = readyState();
    expectError(updateGeneralConfig(state, "checkout-api", { description: "", memoryMb: "512", timeoutSec: "0" }), /from 1 to 900/);
    state = expectOk(updateGeneralConfig(state, "checkout-api", { description: "Charges the card", memoryMb: "512", timeoutSec: "30" }));
    expect(plainGuideText(task(state, "fix-and-verify").hint ?? "")).toMatch(/only updates \$LATEST.*immutable/);
    const tested = expectOk(invokeTest(state, "checkout-api", "{}"));
    expect(tested.lastTest?.logs).toMatch(/Version: \$LATEST/);
    expectError(invokeTest(state, "checkout-api", "{oops"), /event JSON isn't valid/);
  });

  it("validates weighted routing", () => {
    const state = readyState();
    expectError(updateAlias(state, "checkout-api", "live", { description: "", version: "7", additionalVersion: "7", weight: "10" }), /must be different/);
    expectError(updateAlias(state, "checkout-api", "live", { description: "", version: "$LATEST", additionalVersion: "7", weight: "10" }), /can't route traffic to \$LATEST/);
    expectError(updateAlias(state, "checkout-api", "live", { description: "", version: "7", additionalVersion: "8", weight: "120" }), /from 0 to 100/);
    const weighted = expectOk(updateAlias(state, "checkout-api", "live", { description: "", version: "7", additionalVersion: "8", weight: "50" }));
    expect(plainGuideText(task(weighted, "fix-and-verify").hint ?? "")).toMatch(/splits traffic/);
    const older = expectOk(updateAlias(state, "checkout-api", "live", { description: "", version: "6", additionalVersion: null, weight: "" }));
    expect(plainGuideText(task(older, "fix-and-verify").hint ?? "")).toMatch(/points to version 6/);
  });

  it("rolls back to version 7, the alarm recovers, and every task is done", () => {
    let state = readyState();
    state = expectOk(updateAlias(state, "checkout-api", "live", { description: "Production traffic", version: "7", additionalVersion: null, weight: "" }));
    expect(plainGuideText(task(state, "fix-and-verify").hint ?? "")).toMatch(/choose Refresh/);
    // Viewing the alarm before time passes doesn't count: it's still In alarm.
    state = observeAlarm(state, "checkout-error-rate");
    expect(state.observedRecovery).toBeNull();
    state = refresh(state, "*");
    const alarm = findAlarm(state, "checkout-error-rate")!;
    expect(alarm.state).toBe("OK");
    expect(alarm.history.filter((item) => item.type === "State update").map((item) => item.summary)).toEqual([
      "Alarm updated from Insufficient data to In alarm",
      "Alarm updated from In alarm to OK",
    ]);
    expect(state.observedRecovery).toEqual({ alarm: "checkout-error-rate", minute: 183 });
    expect(errorRateBetween(state, 180, 190)).toBeLessThan(2);

    // Logs and traces for the last two tasks.
    const outcome = runQuery(state, { logGroups: [LAB_LOG_GROUP], query: ERROR_QUERY, rangeMinutes: 180 });
    if (!outcome.ok) throw new Error(outcome.error);
    state = outcome.state;
    const timeout = listTraces(state, 180).find((trace) => isTimeoutTrace(trace))!;
    state = expectOk(openTrace(state, timeout.id));
    expect(incidentResponseAwsTasks(state).map((entry) => [entry.id, entry.done])).toEqual([
      ["build-dashboard", true],
      ["create-alarm", true],
      ["investigate-logs", true],
      ["trace-request", true],
      ["fix-and-verify", true],
    ]);
    const resources = Object.fromEntries(incidentResponseAwsResources(state).map((row) => [row.label, row.value]));
    expect(resources["CloudWatch dashboard"]).toBe("checkout-ops (2 widgets: Count (Sum), 5XXError (Sum), Latency (p99))");
    expect(resources["Error-rate alarm"]).toBe(
      "checkout-error-rate: e1 = 100 * m2 / m1 (m1 = Count Sum, m2 = 5XXError Sum) > 5 for 3 of 5 1 minute periods, notifies checkout-oncall",
    );
    expect(resources["Key log query"]).toMatch(/^fields @timestamp, @message \| filter level = "ERROR" \| stats count\(\*\) by errorType/);
    expect(resources["Root cause"]).toMatch(/PaymentGatewayTimeout after version 8 lowered the payment client timeout from 3000 ms to 300 ms at 14:20 UTC \(about 2\d% of checkouts failed\)/);
    expect(resources["Fix"]).toBe("live alias moved from version 8 back to version 7 at 15:00 UTC");
    expect(resources["Recovery"]).toBe("checkout-error-rate returned to OK at 15:03 UTC, 3 minutes after the rollback");
  });
});
