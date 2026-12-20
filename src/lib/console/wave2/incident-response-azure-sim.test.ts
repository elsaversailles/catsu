import { hintMatching } from "@/lib/labs/guide-text-matchers";
import { plainGuideText } from "@/lib/labs/guide-text";
import { describe, expect, it } from "vitest";
import {
  AI_NAME,
  createActionGroup,
  createAlertRule,
  createInitialIncidentState,
  currentFix,
  evaluateRule,
  failureRate,
  formatValue,
  incidentResponseAzureProjectResources,
  incidentResponseAzureTasks,
  LAB_ACTION_GROUP,
  LAB_ALERT,
  openTransaction,
  productionTimeout,
  refreshData,
  RESOURCE_GROUP,
  runKql,
  runLogQuery,
  saveAppSettings,
  saveWorkbook,
  searchTelemetry,
  defaultSearchFilter,
  swapSlots,
  telemetryFor,
  viewAlerts,
  type AlertRuleInput,
  type IncidentState,
  type SimResult,
  type WorkbookItem,
} from "./incident-response-azure-sim";

const RATE_QUERY = "requests | summarize failRate = 100.0 * countif(success == false) / count() by bin(timestamp, 5m)";

function ok(result: SimResult): IncidentState {
  if (!result.ok) {
    throw new Error(result.error);
  }
  return result.state;
}

const task = (state: IncidentState, id: string) => incidentResponseAzureTasks(state).find((item) => item.id === id)!;
const table = (query: string, state = createInitialIncidentState()) => {
  const result = runKql(query, telemetryFor(state), { fromMinute: -180 });
  if (!result.ok) {
    throw new Error(result.error);
  }
  return { ...result, text: result.rows.map((row) => row.map(formatValue).join(" | ")) };
};
const kqlError = (query: string) => {
  const result = runKql(query, telemetryFor(createInitialIncidentState()), { fromMinute: -180 });
  return result.ok ? null : result.error;
};

const metric = (id: string, metricId: "requests/count" | "requests/failed" | "requests/duration", aggregation: "Count" | "Average"): WorkbookItem => ({
  kind: "metric",
  id,
  title: "",
  metric: metricId,
  aggregation,
  visualization: "line",
});
const fullWorkbook = [metric("a", "requests/count", "Count"), metric("b", "requests/failed", "Count"), metric("c", "requests/duration", "Average")];

function withActionGroup(state: IncidentState, email = "oncall@example.com") {
  return ok(createActionGroup(state, { name: LAB_ACTION_GROUP, displayName: "Checkout OC", resourceGroup: RESOURCE_GROUP, notifications: [{ name: "email-oncall", email }] }));
}

function ruleInput(overrides: Partial<AlertRuleInput> = {}): AlertRuleInput {
  return {
    scope: AI_NAME,
    condition: { kind: "log", query: RATE_QUERY, measure: "failRate", aggregation: "Average", operator: "GreaterThan", threshold: 5 },
    frequency: 5,
    lookback: 15,
    actionGroups: [LAB_ACTION_GROUP],
    severity: 1,
    name: LAB_ALERT,
    description: "",
    resourceGroup: RESOURCE_GROUP,
    enabled: true,
    autoResolve: true,
    ...overrides,
  };
}

const withRule = (state = createInitialIncidentState()) => ok(createAlertRule(withActionGroup(state), ruleInput()));

describe("seeded telemetry", () => {
  it("is deterministic and shows the incident after the swap", () => {
    const state = createInitialIncidentState();
    const telemetry = telemetryFor(state);
    expect(telemetryFor({ ...state, history: [...state.history] }).requests).toEqual(telemetry.requests);
    expect(state.production.version).toBe("2.5.0");
    expect(state.staging.version).toBe("2.4.0");
    expect(productionTimeout(state)).toBe(300);
    expect(failureRate(telemetry, -180, -40)).toBeLessThan(4);
    expect(failureRate(telemetry, -40, 0)).toBeGreaterThan(15);
    const first = table('exceptions | where type contains "PaymentGateway" | summarize min(timestamp)').text[0];
    expect(first.startsWith("2025-06-12T14:2")).toBe(true);
  });
});

describe("KQL interpreter", () => {
  it("summarizes, joins, sorts and projects", () => {
    const byType = table("exceptions | summarize count() by type, application_Version");
    expect(byType.columns).toEqual(["type", "application_Version", "count_"]);
    expect(byType.text.some((row) => row.startsWith("Checkout.Payments.PaymentGatewayTimeoutException | 2.5.0 |"))).toBe(true);

    const joined = table("requests | where success == false | join kind=inner (exceptions) on operation_Id | summarize count() by type");
    expect(joined.text.map((row) => row.split(" | ")[0])).toContain("Checkout.Payments.PaymentGatewayTimeoutException");

    const rate = table(`${RATE_QUERY} | top 3 by timestamp desc`);
    expect(rate.columns).toEqual(["timestamp", "failRate"]);
    expect(rate.rows).toHaveLength(3);
    expect(rate.text[0].startsWith("2025-06-12T14:55:00.000Z")).toBe(true);

    const slow = table('requests | where name == "POST /api/checkout" and timestamp > ago(1h) | project name, duration, ms = round(duration) | order by duration desc | take 2');
    expect(slow.columns).toEqual(["name", "duration", "ms"]);
    expect(Number(slow.text[0].split(" | ")[1])).toBeGreaterThanOrEqual(Number(slow.text[1].split(" | ")[1]));

    expect(table("dependencies | distinct target").rows).toHaveLength(2);
    expect(table('traces | where message has "timeout" | count').columns).toEqual(["Count"]);
    expect(table("requests | summarize percentile(duration, 95), avg(duration) by name").columns).toEqual(["name", "percentile_duration_95", "avg_duration"]);
    expect(table('requests | where resultCode in ("404", "500") | summarize count()').rows[0][0]).toBeGreaterThan(0);
    expect(table("requests | summarize count() by bin(timestamp, 5m) | render timechart").render).toBe("timechart");
  });

  it("explains mistakes", () => {
    expect(kqlError("")).toMatch(/The query is empty/);
    expect(kqlError("requestz")).toMatch(/'requestz' isn't a table in appi-checkout/);
    expect(kqlError("Requests | take 1")).toMatch(/case-sensitive: use 'requests'/);
    expect(kqlError("AppRequests | take 1")).toMatch(/Log Analytics workspace name/);
    expect(kqlError("exceptions | summarize count() by Type")).toMatch(/Did you mean 'type'\? Column names are case-sensitive/);
    expect(kqlError("requests | where resultCode == 500")).toMatch(/put the value in quotes, like resultCode == "500"/);
    expect(kqlError("requests | where success = false")).toMatch(/use '==' to compare/);
    expect(kqlError("requests | sumarize count()")).toMatch(/'sumarize' isn't a query operator/);
    expect(kqlError("requests | where count() > 1")).toMatch(/count\(\) is an aggregation/);
    expect(kqlError("requests | summarize name")).toMatch(/isn't inside an aggregation/);
    expect(kqlError("requests | take 5 | render timechart | take 1")).toMatch(/'render' must be the last operator/);
    expect(kqlError("requests take 5")).toMatch(/expected '\|'/);
    expect(kqlError("requests | summarize foo(duration)")).toMatch(/Unknown function 'foo'/);
  });
});

describe("task 1: workbook", () => {
  it("validates the save and teaches what's missing", () => {
    const state = createInitialIncidentState();
    expect(saveWorkbook(state, { title: " ", resourceGroup: RESOURCE_GROUP, items: fullWorkbook })).toEqual({ ok: false, error: "Title: The value must not be empty." });
    expect(saveWorkbook(state, { title: "Checkout operations", resourceGroup: RESOURCE_GROUP, items: [] })).toMatchObject({ ok: false, error: expect.stringMatching(/no charts yet/) });
    const badQuery: WorkbookItem = { kind: "query", id: "q", title: "Broken", query: "requests | where Success == false", visualization: "table" };
    expect(saveWorkbook(state, { title: "Checkout operations", resourceGroup: RESOURCE_GROUP, items: [badQuery] })).toMatchObject({
      ok: false,
      error: expect.stringMatching(/^'Broken' has a query error: .*Did you mean 'success'/),
    });

    const wrongGroup = ok(saveWorkbook(state, { title: "Checkout operations", resourceGroup: "rg-shared-dashboards", items: fullWorkbook }));
    expect(task(wrongGroup, "build-workbook")).toMatchObject({ done: false, hint: hintMatching(/saved in rg-shared-dashboards/) });

    const partial = ok(saveWorkbook(state, { title: "Checkout operations", resourceGroup: RESOURCE_GROUP, items: fullWorkbook.slice(0, 2) }));
    expect(task(partial, "build-workbook")).toMatchObject({ done: false, hint: hintMatching(/missing: response time/) });

    const fixed = ok(saveWorkbook(partial, { id: partial.workbooks[0].id, title: "Checkout operations", resourceGroup: RESOURCE_GROUP, items: fullWorkbook }));
    expect(fixed.workbooks).toHaveLength(1);
    expect(task(fixed, "build-workbook").done).toBe(true);
  });

  it("accepts KQL query items for the charts", () => {
    const query: WorkbookItem = {
      kind: "query",
      id: "q",
      title: "Traffic",
      query: "requests | summarize count(), countif(success == false), percentile(duration, 95) by bin(timestamp, 5m)",
      visualization: "timechart",
    };
    const state = ok(saveWorkbook(createInitialIncidentState(), { title: "Checkout operations", resourceGroup: RESOURCE_GROUP, items: [query] }));
    expect(task(state, "build-workbook").done).toBe(true);
  });
});

describe("task 2: alert rule and action group", () => {
  it("validates the action group", () => {
    const state = createInitialIncidentState();
    const input = { name: LAB_ACTION_GROUP, displayName: "Checkout on-call", resourceGroup: RESOURCE_GROUP, notifications: [{ name: "email", email: "oncall@example.com" }] };
    expect(createActionGroup(state, input)).toMatchObject({ ok: false, error: expect.stringMatching(/12 characters or fewer \(it has 16\)/) });
    expect(createActionGroup(state, { ...input, displayName: "OC", notifications: [{ name: "email", email: "oncall" }] })).toMatchObject({
      ok: false,
      error: expect.stringMatching(/isn't a valid email address/),
    });
    const created = withActionGroup(state);
    expect(createActionGroup(created, { ...input, displayName: "OC" })).toMatchObject({ ok: false, error: expect.stringMatching(/already exists/) });
  });

  it("rejects broken rules", () => {
    const state = withActionGroup(createInitialIncidentState());
    expect(createAlertRule(state, ruleInput({ condition: null }))).toMatchObject({ ok: false, error: expect.stringMatching(/Add a condition/) });
    expect(createAlertRule(state, ruleInput({ frequency: 15, lookback: 5 }))).toMatchObject({ ok: false, error: expect.stringMatching(/lookback period \(5 minutes\) must be at least/) });
    expect(createAlertRule(state, ruleInput({ condition: { kind: "log", query: "requests | where Success", measure: "x", aggregation: "Average", operator: "GreaterThan", threshold: 5 } }))).toMatchObject({
      ok: false,
      error: expect.stringMatching(/search query has an error/),
    });
    expect(createAlertRule(state, ruleInput({ name: "checkout/failures" }))).toMatchObject({ ok: false, error: expect.stringMatching(/can't contain/) });
  });

  it("explains why a failed request count is the wrong signal", () => {
    const state = ok(
      createAlertRule(
        withActionGroup(createInitialIncidentState()),
        ruleInput({ condition: { kind: "metric", metric: "requests/failed", thresholdType: "static", aggregation: "Count", operator: "GreaterThan", threshold: 10, sensitivity: "Medium" } }),
      ),
    );
    expect(task(state, "create-alert")).toMatchObject({ done: false, hint: hintMatching(/static threshold on the failed request count/) });
  });

  it("teaches the threshold for a fraction", () => {
    const fraction = "requests | summarize rate = 1.0 * countif(success == false) / count() by bin(timestamp, 5m)";
    const state = ok(
      createAlertRule(withActionGroup(createInitialIncidentState()), ruleInput({ condition: { kind: "log", query: fraction, measure: "rate", aggregation: "Average", operator: "GreaterThan", threshold: 5 } })),
    );
    expect(task(state, "create-alert")).toMatchObject({ done: false, hint: hintMatching(/fraction between 0 and 1, so 5% is 0.05/) });
  });

  it("is done with a failure rate rule, which fires right away", () => {
    const state = withRule();
    expect(task(state, "create-alert").done).toBe(true);
    expect(state.alerts).toHaveLength(1);
    expect(state.alerts[0]).toMatchObject({ rule: LAB_ALERT, severity: 1, resolvedAt: null, notified: ["oncall@example.com"] });
    expect(evaluateRule(state.rules[0], telemetryFor(state)).breached).toBe(true);
  });

  it("accepts a dynamic threshold on failed requests", () => {
    const state = ok(
      createAlertRule(
        withActionGroup(createInitialIncidentState()),
        ruleInput({ condition: { kind: "metric", metric: "requests/failed", thresholdType: "dynamic", aggregation: "Count", operator: "GreaterThan", threshold: 0, sensitivity: "Medium" } }),
      ),
    );
    expect(task(state, "create-alert").done).toBe(true);
    expect(state.alerts).toHaveLength(1);
  });
});

describe("task 3: KQL investigation", () => {
  it("needs the exceptions grouped so the type shows", () => {
    let state = createInitialIncidentState();
    state = runLogQuery(state, "requests | where success == false | summarize count() by name", 1440).state;
    expect(task(state, "investigate-logs")).toMatchObject({ done: false, hint: hintMatching(/not why\. Query the exceptions table/) });
    state = runLogQuery(state, "exceptions | take 5", 1440).state;
    expect(plainGuideText(task(state, "investigate-logs").hint ?? "")).toMatch(/Group the exceptions/);
    state = runLogQuery(state, "exceptions | summarize count() by application_Version", 1440).state;
    expect(plainGuideText(task(state, "investigate-logs").hint ?? "")).toMatch(/Add type/);
    const result = runLogQuery(state, "exceptions | summarize count() by type, outerMessage", 1440);
    expect(result.result.ok).toBe(true);
    expect(task(result.state, "investigate-logs").done).toBe(true);
  });

  it("accepts failed requests joined to exceptions", () => {
    const state = runLogQuery(createInitialIncidentState(), "requests | where success == false | join kind=inner exceptions on operation_Id | summarize count() by type", 60).state;
    expect(task(state, "investigate-logs").done).toBe(true);
  });
});

describe("task 4: tracing", () => {
  it("is done after opening a failing checkout, not a 404", () => {
    const state = createInitialIncidentState();
    const telemetry = telemetryFor(state);
    const notFound = searchTelemetry(telemetry, { ...defaultSearchFilter(), types: ["request"], resultCode: "404" })[0];
    const afterNotFound = ok(openTransaction(state, notFound.operation_Id as string));
    expect(task(afterNotFound, "trace-request")).toMatchObject({ done: false, hint: hintMatching(/returned 404/) });
    const failing = searchTelemetry(telemetry, { ...defaultSearchFilter(), types: ["request"], resultCode: "500", operationName: "POST /api/checkout" })[0];
    expect(task(ok(openTransaction(afterNotFound, failing.operation_Id as string)), "trace-request").done).toBe(true);
    expect(openTransaction(state, "missing")).toMatchObject({ ok: false });
  });
});

describe("task 5: fix and verify", () => {
  it("rolls back with a slot swap and watches the alert resolve", () => {
    let state = ok(swapSlots(withRule(), "app-checkout-staging", "app-checkout"));
    expect(state.production.version).toBe("2.4.0");
    expect(state.staging.version).toBe("2.5.0");
    expect(currentFix(state)).toBe("rollback");
    expect(plainGuideText(task(state, "fix-and-verify").hint ?? "")).toMatch(/Select Refresh/);

    let refreshed = refreshData(state, true);
    expect(refreshed.message).toMatch(/is still fired/);
    state = refreshed.state;
    refreshed = refreshData(state, false);
    expect(refreshed.message).toMatch(/Alert 'checkout-failure-rate' resolved/);
    state = refreshed.state;
    expect(failureRate(telemetryFor(state), 0, 20)).toBeLessThan(5);
    expect(task(state, "fix-and-verify")).toMatchObject({ done: false, hint: hintMatching(/Open Alerts/) });
    state = viewAlerts(state);
    expect(task(state, "fix-and-verify").done).toBe(true);
  });

  it("accepts PAYMENT_TIMEOUT_MS = 3000 as a config fix, and explains other values", () => {
    const base = withRule();
    const settings = (value: string) => [...base.production.settings, { name: "PAYMENT_TIMEOUT_MS", value }];
    const short = ok(saveAppSettings(base, settings("1000")));
    expect(currentFix(short)).toBeNull();
    expect(plainGuideText(task(short, "fix-and-verify").hint ?? "")).toMatch(/is '1000', so payments that take longer still time out/);
    const long = ok(saveAppSettings(base, settings("10000")));
    expect(plainGuideText(task(long, "fix-and-verify").hint ?? "")).toMatch(/ties up worker threads/);

    let state = ok(saveAppSettings(base, settings("3000")));
    expect(currentFix(state)).toBe("setting");
    expect(productionTimeout(state)).toBe(3000);
    state = refreshData(refreshData(state).state, true).state;
    expect(task(state, "fix-and-verify").done).toBe(true);
    const fix = incidentResponseAzureProjectResources(state).find((item) => item.label === "Fix");
    expect(fix?.value).toBe("Set PAYMENT_TIMEOUT_MS = 3000 on production at 15:00 UTC (kept 2.5.0)");
    expect(saveAppSettings(base, [{ name: "BAD-NAME", value: "1" }])).toMatchObject({ ok: false, error: expect.stringMatching(/isn't a valid application setting name/) });
  });

  it("explains an alert that can't resolve", () => {
    const state = ok(createAlertRule(withActionGroup(createInitialIncidentState()), ruleInput({ autoResolve: false })));
    const swapped = ok(swapSlots(state, "app-checkout-staging", "app-checkout"));
    const later = refreshData(refreshData(swapped).state).state;
    expect(plainGuideText(task(later, "fix-and-verify").hint ?? "")).toMatch(/Automatically resolve alerts turned off/);
  });

  it("asks for an alert rule before the fix can be verified", () => {
    const state = ok(swapSlots(createInitialIncidentState(), "app-checkout-staging", "app-checkout"));
    expect(plainGuideText(task(state, "fix-and-verify").hint ?? "")).toMatch(/no alert rule to watch recover/);
    expect(swapSlots(state, "app-checkout", "app-checkout")).toMatchObject({ ok: false });
  });
});

describe("project", () => {
  it("turns every task done and describes what was built", () => {
    let state = ok(saveWorkbook(createInitialIncidentState(), { title: "Checkout operations", resourceGroup: RESOURCE_GROUP, items: fullWorkbook }));
    state = ok(createAlertRule(withActionGroup(state), ruleInput()));
    state = runLogQuery(state, "exceptions\n| summarize count() by type, application_Version", 1440).state;
    const failing = searchTelemetry(telemetryFor(state), { ...defaultSearchFilter(), types: ["request"], resultCode: "500", operationName: "POST /api/checkout" })[0];
    state = ok(openTransaction(state, failing.operation_Id as string));
    state = ok(swapSlots(state, "app-checkout-staging", "app-checkout"));
    state = refreshData(refreshData(state).state, true).state;
    expect(incidentResponseAzureTasks(state).map((item) => item.done)).toEqual([true, true, true, true, true]);
    const resources = incidentResponseAzureProjectResources(state);
    expect(resources.map((item) => item.label)).toEqual(["Workbook", "Alert rule", "Action group", "Key KQL query", "Root cause", "Fix", "Recovery"]);
    const value = (label: string) => resources.find((item) => item.label === label)?.value;
    expect(value("Key KQL query")).toBe("exceptions | summarize count() by type, application_Version");
    expect(value("Alert rule")).toMatch(/^checkout-failure-rate \(Sev 1\) on appi-checkout: Custom log search: Average of failRate > 5/);
    expect(value("Recovery")).toMatch(/resolved at 15:20 UTC/);
  });
});
