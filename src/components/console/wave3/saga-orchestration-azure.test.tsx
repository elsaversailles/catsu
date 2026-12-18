import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { CloudLab } from "@/components/cloud/cloud-console";
import { answerQuestions, completedCount, finishLab, renderConsole, savedProjects, type User } from "../test-helpers";
import { SagaOrchestrationAzureConsole } from "./saga-orchestration-azure";

vi.mock("@/lib/capture", () => ({
  captureTarget: () => document.body,
  captureElement: vi.fn(async () => "data:image/jpeg;base64,SCREENSHOT"),
}));

const nav = () => within(screen.getByRole("navigation", { name: / navigation$/ }));
const commands = () => within(screen.getByRole("toolbar", { name: "Commands" }));
const dialog = () => within(screen.getByRole("dialog"));

async function openService(user: User, query: string, name: RegExp) {
  const search = screen.getByRole("combobox", { name: "Search services" });
  await user.clear(search);
  await user.type(search, query);
  const list = screen.getByRole("listbox", { name: "Services" });
  const option = within(list).getByRole("option", { name });
  await user.click(within(option).getByRole("button"));
}

async function reviewAndCreate(user: User) {
  await user.click(screen.getByRole("button", { name: "Review + create" }));
  expect(screen.getByText("Validation passed")).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "Create" }));
  expect(screen.getByText("Your deployment is complete")).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "Go to resource" }));
}

async function replace(user: User, field: HTMLElement, text: string) {
  await user.clear(field);
  await user.type(field, text);
}

async function openFunctionApp(user: User, page: "Durable Functions" | "Orchestrations") {
  await openService(user, "Function App", /^Function App/);
  await user.click(screen.getByRole("button", { name: "func-orders-jd" }));
  await user.click(nav().getByRole("button", { name: page }));
}

async function openNamespace(user: User, page: "Queues" | "Topics") {
  await openService(user, "Service Bus", /^Service Bus/);
  await user.click(screen.getByRole("button", { name: "sb-orders-jd" }));
  await user.click(nav().getByRole("button", { name: page }));
}

async function startScenario(user: User, scenario: string) {
  await user.click(commands().getByRole("button", { name: "Start orchestration" }));
  await user.selectOptions(dialog().getByLabelText("Scenario (simulated)"), scenario);
  await user.click(dialog().getByRole("button", { name: "Start" }));
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
}

async function createQueue(user: User, name: string, options: { duplicate?: boolean; deadLetter?: boolean }) {
  await user.click(commands().getByRole("button", { name: "+ Queue" }));
  await user.type(dialog().getByLabelText("Name"), name);
  if (options.duplicate) await user.click(dialog().getByRole("checkbox", { name: /Enable duplicate detection/ }));
  if (options.deadLetter) await user.click(dialog().getByRole("checkbox", { name: /Enable dead lettering on message expiration/ }));
  await user.click(dialog().getByRole("button", { name: "Create" }));
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
}

describe("SagaOrchestrationAzureConsole", () => {
  it("builds the order saga, proves every scenario and saves the project", async () => {
    const user = userEvent.setup();
    renderConsole(<CloudLab labId="saga-orchestration" provider="azure" tour={false} console={SagaOrchestrationAzureConsole} />);

    // 1. Function App, orchestrator, and one completed order.
    await openService(user, "Function App", /^Function App/);
    expect(screen.getByRole("heading", { level: 1, name: "Function App" })).toBeInTheDocument();
    await user.click(commands().getByRole("button", { name: "+ Create" }));
    await user.type(screen.getByLabelText("Function App name"), "orders");
    expect(screen.getAllByText(/already taken by another customer/)[0]).toBeInTheDocument();
    expect(screen.getByText(/keeps instances warm and bills per hour/)).toBeInTheDocument();
    await replace(user, screen.getByLabelText("Function App name"), "func-orders-jd");
    await user.click(screen.getByRole("radio", { name: /Flex Consumption/ }));
    await reviewAndCreate(user);
    expect(screen.getByRole("heading", { level: 1, name: "func-orders-jd" })).toBeInTheDocument();
    await user.click(nav().getByRole("button", { name: "Durable Functions" }));
    expect(screen.getByRole("heading", { level: 1, name: "func-orders-jd | Durable Functions" })).toBeInTheDocument();
    await replace(user, screen.getByLabelText("Task hub name"), "OrderTaskHub");
    await user.selectOptions(screen.getByLabelText("Step 1 activity"), "ChargePayment");
    await user.selectOptions(screen.getByLabelText("Step 2 activity"), "ReserveInventory");
    await user.selectOptions(screen.getByLabelText("Step 3 activity"), "ShipOrder");
    await user.click(commands().getByRole("button", { name: "Deploy (simulated)" }));
    expect(screen.getByText(/Reserve the stock first/)).toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText("Step 1 activity"), "ReserveInventory");
    await user.selectOptions(screen.getByLabelText("Step 2 activity"), "ChargePayment");
    await user.click(commands().getByRole("button", { name: "Deploy (simulated)" }));
    expect(screen.getByText(/Deployed OrderSagaOrchestrator and its activities to task hub OrderTaskHub/)).toBeInTheDocument();
    await user.click(nav().getByRole("button", { name: "Orchestrations" }));
    await startScenario(user, "happy");
    expect(screen.getByRole("table", { name: "Orchestration instances" })).toHaveTextContent("Completed");
    await answerQuestions(user, 1);
    expect(completedCount()).toBe(1);

    // 2. Cosmos idempotency container, duplicate detection, idempotency settings.
    await openService(user, "Cosmos", /^Azure Cosmos DB/);
    await user.click(commands().getByRole("button", { name: "+ Create" }));
    await user.type(screen.getByLabelText("Account Name"), "cosmos-orders-jd");
    await reviewAndCreate(user);
    await user.click(nav().getByRole("button", { name: "Data Explorer" }));
    await user.click(commands().getByRole("button", { name: "New container" }));
    await user.type(dialog().getByLabelText("Container id"), "Idempotency");
    await user.type(dialog().getByLabelText("Partition key"), "/id");
    await user.click(dialog().getByRole("button", { name: "OK" }));
    await user.click(screen.getByRole("radio", { name: "Select orders/Idempotency" }));
    await user.click(commands().getByRole("button", { name: "Delete container" }));
    expect(screen.getByRole("table", { name: "Containers" })).not.toHaveTextContent("/id");
    await user.click(commands().getByRole("button", { name: "New container" }));
    await user.type(dialog().getByLabelText("Container id"), "Idempotency");
    await user.type(dialog().getByLabelText("Partition key"), "/orderId");
    await user.click(dialog().getByRole("button", { name: "OK" }));
    expect(screen.getByRole("table", { name: "Containers" })).toHaveTextContent("/orderId");

    await openService(user, "Service Bus", /^Service Bus/);
    await user.click(commands().getByRole("button", { name: "+ Create" }));
    await user.type(screen.getByLabelText("Namespace name"), "sb-orders-jd");
    expect(screen.getByText(/Basic can.t host the order-events topic/)).toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText("Pricing tier"), "Standard");
    await reviewAndCreate(user);
    await user.click(nav().getByRole("button", { name: "Queues" }));
    await createQueue(user, "order-requests", { duplicate: true });
    expect(screen.getByRole("table", { name: "Queues" })).toHaveTextContent("On (10 min)");

    await openFunctionApp(user, "Durable Functions");
    await user.click(commands().getByRole("button", { name: "Configure idempotency" }));
    await user.click(dialog().getByRole("button", { name: "Save" }));
    expect(dialog().getByText(/A random instance ID gives every retried request/)).toBeInTheDocument();
    await user.click(dialog().getByRole("radio", { name: /orderId from the request/ }));
    await user.click(dialog().getByRole("button", { name: "Save" }));
    expect(dialog().getByText(/Add the CheckIdempotency guard activity, so ChargePayment/)).toBeInTheDocument();
    await user.click(dialog().getByRole("checkbox", { name: /Add the CheckIdempotency guard activity/ }));
    await user.click(dialog().getByRole("button", { name: "Save" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    await user.click(nav().getByRole("button", { name: "Orchestrations" }));
    await startScenario(user, "duplicate-order");
    expect(screen.getByText(/Result matches the expected outcome: Two starts, one charge/)).toBeInTheDocument();
    await answerQuestions(user, 1);
    expect(completedCount()).toBe(2);

    // 3. Retry policy, timer, compensation, failure queue and the exception workflow.
    await openNamespace(user, "Queues");
    await createQueue(user, "order-failures", { deadLetter: true });
    await openFunctionApp(user, "Durable Functions");
    await replace(user, screen.getByLabelText("Max number of attempts"), "3");
    await replace(user, screen.getByLabelText("First retry interval (seconds)"), "1");
    await replace(user, screen.getByLabelText("Backoff coefficient"), "2");
    await replace(user, screen.getByLabelText("Shipping timer (seconds)"), "30");
    await user.selectOptions(screen.getByLabelText("Compensation when payment is declined"), "ReleaseInventory");
    await user.selectOptions(screen.getByLabelText("Compensation when shipping times out"), "ReleaseInventory,RefundPayment");
    await user.selectOptions(screen.getByLabelText("Failure queue"), "sb-orders-jd/order-failures");
    await user.click(screen.getByRole("button", { name: "Save error handling" }));
    expect(screen.getAllByText(/Compensate in the reverse order/)[0]).toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText("Compensation when shipping times out"), "RefundPayment,ReleaseInventory");
    await user.click(screen.getByRole("button", { name: "Save error handling" }));
    expect(screen.getByText(/Saved the retry policy, shipping timer and compensation/)).toBeInTheDocument();

    await openService(user, "Logic Apps", /Logic Apps/);
    expect(screen.getByRole("heading", { level: 1, name: "Logic Apps" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "+ Create" }));
    await user.type(screen.getByLabelText("Logic App name"), "order-exceptions");
    expect(screen.getByText(/Use Consumption for order-exceptions/)).toBeInTheDocument();
    await user.click(screen.getByRole("radio", { name: /^Consumption/ }));
    await reviewAndCreate(user);
    await user.click(nav().getByRole("button", { name: "Designer" }));
    await user.selectOptions(screen.getByLabelText("Queue name"), "sb-orders-jd/order-failures");
    await user.click(screen.getByRole("checkbox", { name: /Add the Compensate scope/ }));
    await user.click(screen.getByRole("checkbox", { name: "has failed" }));
    await user.click(screen.getByRole("checkbox", { name: "has timed out" }));
    await user.click(commands().getByRole("button", { name: "Save" }));
    await user.click(nav().getByRole("button", { name: "Logic Apps" }));
    await user.click(commands().getByRole("button", { name: "Configure error handling" }));
    await user.click(dialog().getByRole("button", { name: "Validate error path" }));
    expect(dialog().getByText(/must not run after Succeeded/)).toBeInTheDocument();
    await user.click(dialog().getByRole("button", { name: "Cancel" }));
    await user.click(screen.getByRole("button", { name: "order-exceptions" }));
    await user.click(nav().getByRole("button", { name: "Designer" }));
    await user.click(screen.getByRole("checkbox", { name: "is successful" }));
    await user.click(commands().getByRole("button", { name: "Save" }));
    await user.click(nav().getByRole("button", { name: "Overview" }));
    await user.click(commands().getByRole("button", { name: "Configure error handling" }));
    await user.click(dialog().getByRole("button", { name: "Validate error path" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByText(/Error path validated/)).toBeInTheDocument();
    await answerQuestions(user, 1);
    expect(completedCount()).toBe(3);

    // 4. order-events topic, two subscriptions, a success and a failure in both.
    await openNamespace(user, "Topics");
    await user.click(commands().getByRole("button", { name: "+ Topic" }));
    await user.type(dialog().getByLabelText("Name"), "order-events");
    await user.click(dialog().getByRole("checkbox", { name: /Enable duplicate detection/ }));
    await user.click(dialog().getByRole("button", { name: "Create" }));
    await user.click(screen.getByRole("button", { name: "order-events" }));
    for (const name of ["Notifications", "Audit"]) {
      await user.click(commands().getByRole("button", { name: "+ Subscription" }));
      await user.type(dialog().getByLabelText("Name"), name);
      await user.click(dialog().getByRole("button", { name: "Create" }));
    }
    expect(screen.getByRole("table", { name: "Subscriptions" })).toHaveTextContent("Audit");
    await openFunctionApp(user, "Orchestrations");
    await startScenario(user, "happy");
    await startScenario(user, "out-of-stock");
    for (const name of ["Notifications", "Audit"]) {
      await openNamespace(user, "Topics");
      await user.click(screen.getByRole("button", { name: "order-events" }));
      await user.click(screen.getByRole("button", { name }));
      await user.click(commands().getByRole("button", { name: "Peek from start" }));
      const messages = screen.getByRole("table", { name: "Peeked messages" });
      expect(messages).toHaveTextContent("OrderCompleted");
      expect(messages).toHaveTextContent("OrderFailed");
    }
    await answerQuestions(user, 1);
    expect(completedCount()).toBe(4);

    // 5. The remaining failure scenarios.
    await openFunctionApp(user, "Orchestrations");
    await startScenario(user, "payment-declined");
    await startScenario(user, "shipping-timeout");
    const results = screen.getByRole("table", { name: "Scenario results" });
    expect(within(results).getAllByText("Matches")).toHaveLength(5);
    await user.click(screen.getByRole("button", { name: "ORD-1006" }));
    const history = screen.getByRole("table", { name: "Orchestration history" });
    expect(history).toHaveTextContent("TimerFired");
    expect(history).toHaveTextContent("RefundPayment");
    await openService(user, "Logic Apps", /Logic Apps/);
    await user.click(screen.getByRole("button", { name: "order-exceptions" }));
    await user.click(nav().getByRole("button", { name: "Runs" }));
    expect(screen.getByRole("table", { name: "Runs history" })).toHaveTextContent("ORD-1006");
    await answerQuestions(user, 1);
    expect(completedCount()).toBe(5);

    await finishLab(user);
    await waitFor(() => {
      const [project] = savedProjects();
      expect(project).toMatchObject({ id: "saga-orchestration-azure", labId: "saga-orchestration", provider: "azure" });
      expect(project.writeUp?.sections).toHaveLength(5);
      const value = (label: string) => project.resources.find((item) => item.label === label)?.value;
      expect(project.resources).toHaveLength(7);
      expect(value("Function App")).toBe("func-orders-jd.azurewebsites.net (Flex Consumption, .NET 8 (isolated))");
      expect(value("Durable orchestration")).toMatch(/OrderTaskHub: ReserveInventory -> ChargePayment -> ShipOrder; instance ID = orderId/);
      expect(value("Idempotency store")).toBe("cosmos-orders-jd/orders/Idempotency (partition key /orderId)");
      expect(value("Exception workflow")).toBe("order-exceptions (Consumption), 1 run");
      expect(value("Order events")).toMatch(/order-events with duplicate detection -> Notifications, Audit/);
      expect(value("Scenarios proven")).toMatch(/^5 of 5/);
    });
  });
});
