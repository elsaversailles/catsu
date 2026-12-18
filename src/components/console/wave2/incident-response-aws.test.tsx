import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { CloudLab } from "@/components/cloud/cloud-console";
import { answerQuestions, completedCount, finishLab, guide, renderConsole, savedProjects, type User } from "../test-helpers";
import { IncidentResponseAwsConsole } from "./incident-response-aws";

vi.mock("@/lib/capture", () => ({
  captureTarget: () => document.body,
  captureElement: vi.fn(async () => "data:image/jpeg;base64,SCREENSHOT"),
}));

const nav = (title: string) => within(screen.getByRole("navigation", { name: `${title} navigation` }));
const dialog = () => within(screen.getByRole("dialog"));
/** Text on screen, skipping the hidden copies Cloudscape keeps for screen reader announcements. */
const shown = (text: RegExp | string) => screen.getAllByText(text, { ignore: "script, style, [hidden]" })[0];

/** Opens a service from the console's search bar, like a learner would. */
async function openService(user: User, query: string, name: RegExp) {
  const search = screen.getByRole("combobox", { name: "Search services" });
  await user.clear(search);
  await user.type(search, query);
  const match = screen.getAllByRole("option").find((element) => name.test(element.textContent ?? ""));
  if (!match) throw new Error(`No search result matches ${name}`);
  await user.click(match);
}

/** Opens a Cloudscape select by its label (inside `scope`) and picks an option. */
async function choose(user: User, label: string | RegExp, option: string | RegExp, scope: Pick<typeof screen, "getByRole"> = screen) {
  const name = typeof label === "string" ? new RegExp(`^${label.replace(/[*()./]/g, "\\$&")}`) : label;
  await user.click(scope.getByRole("button", { name }));
  // Dropdowns can render outside the dialog (expandToViewport), so the option is found on the whole page.
  await user.click(screen.getByRole("option", { name: option }));
}

async function setText(user: User, field: HTMLElement, value: string) {
  await user.clear(field);
  if (value) {
    await user.click(field);
    await user.paste(value);
  }
}

/** The metrics browser: pick a namespace, tick metrics, then set each statistic in Graphed metrics. */
async function graphMetrics(user: User, scope: Pick<typeof screen, "getByRole">, metrics: Array<[string, string]>) {
  await choose(user, "Namespace", /^AWS\/ApiGateway/, scope);
  for (const [name] of metrics) {
    await user.click(scope.getByRole("checkbox", { name: `Select checkout-api ${name}` }));
  }
  await user.click(scope.getByRole("tab", { name: `Graphed metrics (${metrics.length})` }));
  for (const [index, [, stat]] of metrics.entries()) {
    await choose(user, `Statistic for m${index + 1}`, stat, scope);
  }
}

async function addWidget(user: User, metrics: Array<[string, string]>) {
  await user.click(dialog().getByRole("radio", { name: /^Line/ }));
  await user.click(dialog().getByRole("button", { name: "Next" }));
  expect(screen.getByRole("heading", { level: 1, name: "Add metric graph" })).toBeInTheDocument();
  await graphMetrics(user, screen, metrics);
  await user.click(screen.getByRole("button", { name: "Create widget" }));
}

describe("IncidentResponseAwsConsole", () => {
  it("starts on CloudWatch Dashboards when rendered on its own", () => {
    renderConsole(<IncidentResponseAwsConsole />);
    expect(screen.getByRole("heading", { level: 1, name: /Custom dashboards/ })).toBeInTheDocument();
    for (const link of ["Dashboards", "All alarms", "Log groups", "Logs Insights", "Trace Map", "Traces"]) {
      expect(nav("CloudWatch").getByRole("link", { name: link })).toBeInTheDocument();
    }
    expect(screen.getByRole("button", { name: "Create dashboard" })).toBeInTheDocument();
  });

  it("walks through the incident and saves the project", async () => {
    const user = userEvent.setup();
    renderConsole(<CloudLab labId="incident-response" provider="aws" tour={false} console={IncidentResponseAwsConsole} />);

    // 1. The operations dashboard.
    await openService(user, "cloudwatch", /CloudWatch/);
    await user.click(nav("CloudWatch").getByRole("link", { name: "Dashboards" }));
    await user.click(screen.getByRole("button", { name: "Create dashboard" }));
    await user.type(dialog().getByRole("textbox", { name: "Dashboard name" }), "checkout-ops");
    await user.click(dialog().getByRole("button", { name: "Create dashboard" }));
    expect(screen.getByRole("dialog", { name: "Add widget" })).toBeInTheDocument();
    await addWidget(user, [
      ["Count", "Average"],
      ["5XXError", "Sum"],
    ]);
    expect(screen.getByRole("heading", { level: 1, name: "checkout-ops" })).toBeInTheDocument();
    expect(guide().getByText(/Count with the Average statistic is always 1/)).toBeInTheDocument();
    // Fix the statistic: delete the widget and graph Count with Sum.
    await user.click(screen.getByRole("button", { name: "Widget actions for Count, 5XXError" }));
    await user.click(screen.getByRole("menuitem", { name: "Delete" }));
    await user.click(screen.getAllByRole("button", { name: "Add widget" })[0]);
    await addWidget(user, [
      ["Count", "Sum"],
      ["5XXError", "Sum"],
    ]);
    await user.click(screen.getAllByRole("button", { name: "Add widget" })[0]);
    await addWidget(user, [["Latency", "p99"]]);
    expect(screen.getByRole("heading", { name: "Latency" })).toBeInTheDocument();
    expect(screen.getByText("Latency (p99) • 5 minutes")).toBeInTheDocument();
    expect(completedCount()).toBe(0);
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(shown("Dashboard checkout-ops saved.")).toBeInTheDocument();
    await answerQuestions(user, 1);
    expect(completedCount()).toBe(1);

    // 2. The error-rate alarm, with metric math and a new SNS topic.
    await user.click(nav("CloudWatch").getByRole("link", { name: "All alarms" }));
    await user.click(screen.getByRole("button", { name: "Create alarm" }));
    await user.click(screen.getByRole("button", { name: "Next" }));
    expect(shown("Select a metric for the alarm. Choose Select metric.")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Select metric" }));
    await graphMetrics(user, dialog(), [
      ["Count", "Sum"],
      ["5XXError", "Sum"],
    ]);
    await user.click(dialog().getByRole("button", { name: "Add math" }));
    await user.type(dialog().getByRole("textbox", { name: "Expression for e1" }), "100 * m3 / m1");
    await user.click(dialog().getByRole("button", { name: "Select metric" }));
    await choose(user, "Period", "1 minute");
    await user.type(screen.getByRole("textbox", { name: /^than/ }), "5");
    await user.click(screen.getByRole("button", { name: "Additional configuration" }));
    await setText(user, screen.getByRole("textbox", { name: "Datapoints to alarm" }), "3");
    await setText(user, screen.getByRole("textbox", { name: "Evaluation periods" }), "5");
    await choose(user, "Missing data treatment", /not breaching/);
    await user.click(screen.getByRole("button", { name: "Next" }));
    expect(shown("The expression e1 uses m3, but there's no metric with the id m3.")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Edit" }));
    await user.click(dialog().getByRole("tab", { name: "Graphed metrics (2)" }));
    await setText(user, dialog().getByRole("textbox", { name: "Expression for e1" }), "100 * m2 / m1");
    await user.click(dialog().getByRole("button", { name: "Select metric" }));
    await user.click(screen.getByRole("button", { name: "Next" }));
    expect(screen.getByRole("heading", { name: "Notification" })).toBeInTheDocument();
    await user.click(screen.getByRole("radio", { name: "Create new topic" }));
    await setText(user, screen.getByRole("textbox", { name: "Create a new topic..." }), "checkout-oncall");
    await user.click(screen.getByRole("button", { name: "Next" }));
    expect(shown(/The topic checkout-oncall doesn't exist yet. Choose Create topic first./)).toBeInTheDocument();
    await user.type(screen.getByRole("textbox", { name: /^Email endpoints/ }), "oncall@example.com");
    await user.click(screen.getByRole("button", { name: "Create topic" }));
    expect(shown(/Email endpoints: oncall@example.com/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Next" }));
    await user.type(screen.getByRole("textbox", { name: "Alarm name" }), "checkout-error-rate");
    await user.click(screen.getByRole("button", { name: "Next" }));
    expect(shown("e1 = 100 * m2 / m1 (m1 = Count Sum, m2 = 5XXError Sum)")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Create alarm" }));
    expect(shown("Successfully created alarm checkout-error-rate.")).toBeInTheDocument();
    const alarms = within(screen.getByRole("table", { name: "Alarms" }));
    const row = alarms.getByRole("rowheader", { name: "checkout-error-rate" }).closest("tr")!;
    expect(within(row).getByText("In alarm")).toBeInTheDocument();
    expect(within(row).getByText("e1 > 5 for 3 datapoints within 5 minutes")).toBeInTheDocument();
    await answerQuestions(user, 1);
    expect(completedCount()).toBe(2);

    // 3. Logs Insights: the errors, grouped by type.
    await user.click(nav("CloudWatch").getByRole("link", { name: "Logs Insights" }));
    await user.click(screen.getByRole("button", { name: "Run query" }));
    expect(shown("Select at least one log group to query.")).toBeInTheDocument();
    await choose(user, "Log group selection", "/aws/lambda/checkout-api");
    await user.keyboard("{Escape}");
    await user.click(screen.getByRole("button", { name: "Run query" }));
    expect(shown(/Showing \d,\d{3} of \d,\d{3} records matched/)).toBeInTheDocument();
    expect(guide().getByText(/Add filter level = "ERROR"/)).toBeInTheDocument();
    await setText(user, screen.getByRole("textbox", { name: /^Query/ }), 'filter level = "ERROR"\n| stats count(*) by errorType\n| sort count(*) desc');
    await user.click(screen.getByRole("button", { name: "Run query" }));
    const results = within(screen.getByRole("table", { name: "Query results" }));
    expect(results.getByRole("rowheader", { name: "PaymentGatewayTimeout" })).toBeInTheDocument();
    await answerQuestions(user, 1);
    expect(completedCount()).toBe(3);
    // A bin() query adds the Visualization tab.
    await setText(user, screen.getByRole("textbox", { name: /^Query/ }), 'filter level = "ERROR" | stats count(*) by bin(5m)');
    await user.click(screen.getByRole("button", { name: "Run query" }));
    await user.click(screen.getByRole("tab", { name: "Visualization" }));
    expect(screen.getAllByRole("heading", { name: "count(*)" }).length).toBeGreaterThan(0);

    // 4. X-Ray: the trace map, then the slowest failing trace.
    await user.click(nav("CloudWatch").getByRole("link", { name: "Trace Map" }));
    const nodes = within(screen.getByRole("table", { name: "Nodes" }));
    expect(nodes.getByRole("rowheader", { name: "payments.example.com" }).closest("tr")).toHaveTextContent(/Faults \(5xx\)|\d+(\.\d)?%/);
    await user.click(nav("CloudWatch").getByRole("link", { name: "Traces" }));
    await user.type(screen.getByRole("textbox", { name: /^Filter expression/ }), "latency > 1");
    await user.click(screen.getByRole("button", { name: "Run query" }));
    expect(shown(/"latency" isn't a filter expression keyword/)).toBeInTheDocument();
    await setText(user, screen.getByRole("textbox", { name: /^Filter expression/ }), "fault AND responsetime > 1");
    await user.click(screen.getByRole("button", { name: "Run query" }));
    const list = within(screen.getByRole("table", { name: "Trace list" }));
    await user.click(list.getAllByRole("button", { name: /^1-/ })[0]);
    expect(screen.getByRole("heading", { level: 1, name: /^Trace 1-/ })).toBeInTheDocument();
    const timeline = within(screen.getByRole("table", { name: "Segments timeline" }));
    expect(timeline.getAllByRole("button", { name: "POST /charge" })).toHaveLength(3);
    expect(shown(/PaymentGatewayTimeout: Request to https:\/\/payments.example.com\/charge timed out after 300 ms/)).toBeInTheDocument();
    expect(shown("version = 8, alias = live")).toBeInTheDocument();
    await answerQuestions(user, 1);
    expect(completedCount()).toBe(4);

    // 5. Roll back: the function's timeout isn't the fix, the live alias is.
    await openService(user, "lambda", /Lambda/);
    await user.click(nav("Lambda").getByRole("link", { name: "Functions" }));
    await user.click(screen.getByRole("button", { name: "checkout-api" }));
    expect((screen.getByRole("textbox", { name: "index.mjs" }) as HTMLTextAreaElement).value).toContain("timeoutMs: 300,");
    await user.click(screen.getByRole("tab", { name: "Configuration" }));
    await user.click(screen.getByRole("button", { name: "Edit" }));
    await setText(user, screen.getByRole("textbox", { name: "Timeout seconds" }), "30");
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(shown(/This changed \$LATEST only/)).toBeInTheDocument();
    expect(guide().getByText(/published versions are immutable/)).toBeInTheDocument();
    await user.click(screen.getByRole("tab", { name: "Aliases" }));
    await user.click(screen.getByRole("button", { name: "live" }));
    expect(screen.getByRole("heading", { level: 1, name: "checkout-api:live" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Edit" }));
    await choose(user, "Version", /^7/);
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(shown(/Successfully updated alias live. It now routes to version 7./)).toBeInTheDocument();
    expect(guide().getByText(/choose Refresh to let 10 minutes pass/)).toBeInTheDocument();

    await openService(user, "cloudwatch", /CloudWatch/);
    await user.click(nav("CloudWatch").getByRole("link", { name: "All alarms" }));
    await user.click(screen.getByRole("button", { name: "Refresh" }));
    expect(shown(/The simulated clock moved forward 10 minutes to 15:10 UTC/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "checkout-error-rate" }));
    expect(screen.getAllByText("OK").length).toBeGreaterThan(0);
    await user.click(screen.getByRole("tab", { name: "History" }));
    expect(shown("Alarm updated from In alarm to OK")).toBeInTheDocument();
    await answerQuestions(user, 1);
    expect(completedCount()).toBe(5);

    await finishLab(user);
    await waitFor(() => expect(savedProjects()).toHaveLength(1));
    const project = savedProjects()[0];
    expect(project.labId).toBe("incident-response");
    expect(project.provider).toBe("aws");
    const resources = Object.fromEntries(project.resources.map((entry) => [entry.label, entry.value]));
    expect(resources["CloudWatch dashboard"]).toBe("checkout-ops (2 widgets: Count (Sum), 5XXError (Sum), Latency (p99))");
    expect(resources["Error-rate alarm"]).toMatch(/^checkout-error-rate: e1 = 100 \* m2 \/ m1 .* > 5 for 3 of 5 1 minute periods, notifies checkout-oncall$/);
    expect(resources["Key log query"]).toMatch(/^filter level = "ERROR" \| stats count\(\*\) by errorType/);
    expect(resources["Root cause"]).toMatch(/^PaymentGatewayTimeout after version 8 lowered the payment client timeout from 3000 ms to 300 ms/);
    expect(resources["Fix"]).toBe("live alias moved from version 8 back to version 7 at 15:00 UTC");
    expect(resources["Recovery"]).toBe("checkout-error-rate returned to OK at 15:03 UTC, 3 minutes after the rollback");
    expect(project.writeUp?.sections.map((section) => section.taskId)).toEqual(["build-dashboard", "create-alarm", "investigate-logs", "trace-request", "fix-and-verify"]);
  }, 180_000);
});
