import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { IncidentResponseAzureConsole } from "./incident-response-azure";
import { answerQuestions, completedCount, finishLab, guide, renderConsole, savedProjects, type User } from "../test-helpers";

vi.mock("@/lib/capture", () => ({
  captureTarget: () => document.body,
  captureElement: vi.fn(async () => "data:image/jpeg;base64,SCREENSHOT"),
}));

const nav = () => within(screen.getByRole("navigation", { name: / navigation$/ }));
const dialog = () => within(screen.getByRole("dialog"));
const RATE_QUERY = "requests | summarize failRate = 100.0 * countif(success == false) / count() by bin(timestamp, 5m)";

async function addMetric(user: User, metric: string) {
  await user.click(screen.getByRole("button", { name: "Add" }));
  await user.click(screen.getByRole("menuitem", { name: "Add metric" }));
  await user.selectOptions(screen.getByLabelText("Metric"), metric);
  await user.click(screen.getByRole("button", { name: "Done Editing" }));
}

async function typeInto(user: User, field: HTMLElement, text: string) {
  await user.clear(field);
  await user.click(field);
  await user.paste(text);
}

describe("IncidentResponseAzureConsole", () => {
  it("walks through the incident response lab and saves the project", async () => {
    const user = userEvent.setup();
    renderConsole(<IncidentResponseAzureConsole />);
    expect(screen.getByRole("heading", { level: 1, name: "appi-checkout" })).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "Failed requests chart" })).toBeInTheDocument();

    // 1. Workbook with requests, failures and response time.
    await user.click(nav().getByRole("button", { name: "Workbooks" }));
    await user.click(screen.getByRole("button", { name: "+ New" }));
    expect(screen.getByRole("heading", { level: 1, name: "New Workbook (editing)" })).toBeInTheDocument();
    await addMetric(user, "Server requests");
    await addMetric(user, "Failed requests");
    await addMetric(user, "Server response time");
    expect(screen.getByRole("img", { name: "Server response time (Average) chart" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Done editing" }));
    await user.click(screen.getByRole("button", { name: "Save" }));
    await user.click(dialog().getByRole("button", { name: "Save" }));
    expect(dialog().getByText("Title: The value must not be empty.")).toBeInTheDocument();
    await user.type(dialog().getByLabelText("Title"), "Checkout operations");
    await user.click(dialog().getByRole("button", { name: "Save" }));
    expect(screen.getByText("Saved workbook 'Checkout operations' in rg-checkout.")).toBeInTheDocument();
    await answerQuestions(user, 1);
    expect(completedCount()).toBe(1);

    // 2. Alert rule on the failure rate, with an action group.
    await user.click(nav().getByRole("button", { name: "Alerts" }));
    expect(screen.getByText("No alerts")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "+ Create" }));
    await user.click(screen.getByRole("menuitem", { name: "Alert rule" }));
    expect(screen.getByRole("heading", { level: 1, name: "Create an alert rule" })).toBeInTheDocument();
    expect(screen.getByLabelText("Resource")).toHaveValue("appi-checkout");
    await user.click(screen.getByRole("tab", { name: "Condition" }));
    await user.selectOptions(screen.getByLabelText("Signal name"), "Custom log search");
    await typeInto(user, screen.getByLabelText("Search query"), RATE_QUERY);
    expect(screen.getByLabelText("Measure")).toHaveValue("failRate");
    await user.type(screen.getByLabelText("Threshold value"), "5");
    await user.selectOptions(screen.getByLabelText("Lookback period"), "15 minutes");
    expect(screen.getByText(/The alert would fire now/)).toBeInTheDocument();
    await user.click(screen.getByRole("tab", { name: "Actions" }));
    await user.click(screen.getByRole("button", { name: "+ Create action group" }));
    await user.type(dialog().getByLabelText("Action group name"), "ag-checkout-oncall");
    await user.type(dialog().getByLabelText("Display name"), "Checkout on-call");
    await user.click(dialog().getByRole("button", { name: "Create" }));
    expect(dialog().getByText(/must be 12 characters or fewer/)).toBeInTheDocument();
    await user.clear(dialog().getByLabelText("Display name"));
    await user.type(dialog().getByLabelText("Display name"), "Checkout OC");
    await user.selectOptions(dialog().getByLabelText("Notification type"), "Email/SMS message/Push/Voice");
    await user.type(dialog().getByLabelText("Name"), "email-oncall");
    await user.type(dialog().getByLabelText("Email"), "oncall@example.com");
    await user.click(dialog().getByRole("button", { name: "Create" }));
    expect(screen.getByRole("checkbox", { name: /ag-checkout-oncall/ })).toBeChecked();
    await user.click(screen.getByRole("tab", { name: "Details" }));
    await user.selectOptions(screen.getByLabelText("Severity"), "1 - Error");
    await user.type(screen.getByLabelText("Alert rule name"), "checkout-failure-rate");
    await user.click(screen.getByRole("button", { name: "Review + create" }));
    expect(screen.getByText("Validation passed")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Create" }));
    expect(screen.getByText("Successfully created alert rule 'checkout-failure-rate'. It fired on its first evaluation.")).toBeInTheDocument();
    const alerts = within(screen.getByRole("table", { name: "Alerts" }));
    expect(alerts.getByText("Fired")).toBeInTheDocument();
    expect(alerts.getByText("Sev1")).toBeInTheDocument();
    await answerQuestions(user, 1);
    expect(completedCount()).toBe(2);

    // 3. KQL: a typo first, then the exceptions grouped by type and version.
    await user.click(nav().getByRole("button", { name: "Logs" }));
    const editor = screen.getByLabelText("Query");
    await typeInto(user, editor, "exceptions | summarize count() by Type");
    await user.click(screen.getByRole("button", { name: "Run" }));
    expect(screen.getByText(/Did you mean 'type'\? Column names are case-sensitive/)).toBeInTheDocument();
    await typeInto(user, editor, "exceptions | summarize count() by type, application_Version");
    await user.click(screen.getByRole("button", { name: "Run" }));
    const results = within(screen.getByRole("table", { name: "Query results" }));
    expect(results.getByText("Checkout.Payments.PaymentGatewayTimeoutException")).toBeInTheDocument();
    expect(results.getAllByText("2.5.0").length).toBeGreaterThan(0);
    await answerQuestions(user, 1);
    expect(completedCount()).toBe(3);

    // 4. Application map, then the failing request's end-to-end details.
    await user.click(nav().getByRole("button", { name: "Application map" }));
    await user.click(screen.getByRole("button", { name: /^payments\.example\.com/ }));
    expect(screen.getByText("Failed calls")).toBeInTheDocument();
    await user.click(nav().getByRole("button", { name: "Transaction search" }));
    await user.selectOptions(screen.getByLabelText("Result code"), "404");
    await user.click(within(screen.getByRole("table", { name: "Search results" })).getAllByRole("button")[0]);
    expect(screen.getByRole("heading", { level: 1, name: "End-to-end transaction details" })).toBeInTheDocument();
    expect(guide().getByText(/returned 404 because the product doesn't exist/)).toBeInTheDocument();
    await user.click(within(screen.getByRole("navigation", { name: "Breadcrumb" })).getByRole("button", { name: "Transaction search" }));
    await user.selectOptions(screen.getByLabelText("Result code"), "500");
    await user.selectOptions(screen.getByLabelText("Operation name"), "POST /api/checkout");
    await user.click(screen.getByRole("checkbox", { name: "Trace" }));
    await user.click(within(screen.getByRole("table", { name: "Search results" })).getAllByRole("button", { name: "POST /api/checkout" })[0]);
    expect(screen.getByText("The payment gateway did not respond within 300 ms.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "HTTP · POST /charge (payments.example.com)" })).toBeInTheDocument();
    expect(screen.getByText("2.5.0")).toBeInTheDocument();
    await answerQuestions(user, 1);
    expect(completedCount()).toBe(4);

    // 5. Swap the slots back, then refresh until the alert resolves.
    await user.click(nav().getByRole("button", { name: "Home" }));
    await user.click(nav().getByRole("button", { name: "App Services" }));
    await user.click(screen.getByRole("button", { name: "app-checkout" }));
    expect(screen.getByRole("heading", { level: 1, name: "app-checkout" })).toBeInTheDocument();
    await user.click(nav().getByRole("button", { name: "Deployment slots" }));
    expect(within(screen.getByRole("table", { name: "Deployment slots" })).getByText("2.4.0")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Swap" }));
    expect(dialog().getByLabelText("Source")).toHaveValue("app-checkout-staging");
    await user.click(dialog().getByRole("button", { name: "Start Swap" }));
    expect(screen.getByText(/Production now runs build 2\.4\.0/)).toBeInTheDocument();
    await user.click(nav().getByRole("button", { name: "Home" }));
    await user.click(nav().getByRole("button", { name: "Application Insights" }));
    await user.click(screen.getByRole("button", { name: "appi-checkout" }));
    await user.click(nav().getByRole("button", { name: "Alerts" }));
    await user.click(screen.getByRole("button", { name: "Refresh (simulated, +10 min)" }));
    expect(screen.getByText(/Alert 'checkout-failure-rate' is still fired/)).toBeInTheDocument();
    expect(completedCount()).toBe(4);
    await user.click(screen.getByRole("button", { name: "Refresh (simulated, +10 min)" }));
    expect(screen.getByText(/Alert 'checkout-failure-rate' resolved/)).toBeInTheDocument();
    expect(within(screen.getByRole("table", { name: "Alerts" })).getByText("Resolved")).toBeInTheDocument();
    await answerQuestions(user, 1);
    expect(completedCount()).toBe(5);

    await finishLab(user);
    const [project] = savedProjects();
    expect(project).toMatchObject({ id: "incident-response-azure", labId: "incident-response", labNumber: 11, provider: "azure", serviceName: "Application Insights" });
    expect(project.writeUp?.sections).toHaveLength(5);
    const value = (label: string) => project.resources.find((item) => item.label === label)?.value;
    expect(value("Workbook")).toBe("Checkout operations (rg-checkout): Server requests (Count), Failed requests (Count), Server response time (Average)");
    expect(value("Alert rule")).toBe(
      "checkout-failure-rate (Sev 1) on appi-checkout: Custom log search: Average of failRate > 5, every 5 minutes over 15 minutes",
    );
    expect(value("Action group")).toBe("ag-checkout-oncall (Checkout OC): email oncall@example.com");
    expect(value("Key KQL query")).toBe("exceptions | summarize count() by type, application_Version");
    expect(value("Root cause")).toMatch(/^Build 2\.5\.0, swapped into production at 14:20 UTC, lowered the payment client timeout from 3000 ms to 300 ms/);
    expect(value("Fix")).toBe("Swapped app-checkout-staging (2.4.0) back into production at 15:00 UTC");
    expect(value("Recovery")).toMatch(/^Failed requests fell from \d+\.\d% to \d+\.\d%\. checkout-failure-rate resolved at 15:20 UTC\.$/);
  });
});
