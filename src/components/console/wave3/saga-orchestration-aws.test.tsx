import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { CloudLab } from "@/components/cloud/cloud-console";
import {
  answerQuestions,
  completedCount,
  finishLab,
  guide,
  renderConsole,
  savedProjects,
  type User,
} from "../test-helpers";
import { SagaOrchestrationAwsConsole } from "./saga-orchestration-aws";

vi.mock("@/lib/capture", () => ({
  captureTarget: () => document.body,
  captureElement: vi.fn(async () => "data:image/jpeg;base64,SCREENSHOT"),
}));

const EVENT_TYPE = "Step Functions Execution Status Change";
const nav = (title: string) => within(screen.getByRole("navigation", { name: `${title} navigation` }));
const dialog = () => within(screen.getByRole("dialog"));
const shown = (text: RegExp | string) => screen.getAllByText(text, { ignore: "script, style, [hidden]" })[0];

async function openService(user: User, query: string, name: RegExp) {
  const search = screen.getByRole("combobox", { name: "Search services" });
  await user.clear(search);
  await user.type(search, query);
  const match = screen.getAllByRole("option").find((element) => name.test(element.textContent ?? ""));
  if (!match) throw new Error(`No search result matches ${name}`);
  await user.click(match);
}

async function choose(
  user: User,
  label: string,
  option: string | RegExp,
  scope: Pick<typeof screen, "getByRole"> = screen,
) {
  await user.click(scope.getByRole("button", { name: new RegExp(`^${label.replace(/[*()]/g, "\\$&")}`) }));
  await user.click(scope.getByRole("option", { name: option }));
}

/** Clicks the last button with this name: the form's submit follows the page header action. */
async function submitButton(user: User, name: string) {
  const buttons = screen.getAllByRole("button", { name });
  await user.click(buttons[buttons.length - 1]);
}

async function openMachine(user: User) {
  await openService(user, "step functions", /Step Functions/);
  await user.click(nav("Step Functions").getByRole("link", { name: "State machines" }));
  await user.click(screen.getByRole("button", { name: "order-fulfillment" }));
}

async function startExecution(user: User, scenario: RegExp) {
  await user.click(screen.getAllByRole("button", { name: "Start execution" })[0]);
  await choose(user, "Test scenario (simulated)", scenario, dialog());
  await user.click(dialog().getByRole("button", { name: "Start execution" }));
}

async function createQueue(user: User, name: string) {
  await openService(user, "sqs", /Simple Queue Service/);
  await user.click(screen.getAllByRole("button", { name: "Create queue" })[0]);
  await user.type(screen.getByRole("textbox", { name: "Name" }), name);
  await submitButton(user, "Create queue");
  expect(shown(`Queue ${name} created successfully.`)).toBeInTheDocument();
}

describe("SagaOrchestrationAwsConsole", () => {
  it("opens Step Functions state machines when rendered on its own", () => {
    renderConsole(<SagaOrchestrationAwsConsole />);
    expect(screen.getByRole("heading", { level: 1, name: "State machines" })).toBeInTheDocument();
    expect(nav("Step Functions").getByRole("link", { name: "State machines" })).toBeInTheDocument();
    expect(nav("Step Functions").getByRole("link", { name: "Executions" })).toBeInTheDocument();
    for (const name of ["Create state machine", "Apply idempotency", "Configure error handling"]) {
      expect(screen.getAllByRole("button", { name })[0]).toBeInTheDocument();
    }
  });

  it("walks through the order saga lab and saves the project", async () => {
    const user = userEvent.setup();
    renderConsole(<CloudLab labId="saga-orchestration" provider="aws" tour={false} console={SagaOrchestrationAwsConsole} />);

    // 1. Create the Standard state machine from the starter template and run it.
    await openService(user, "step functions", /Step Functions/);
    await user.click(nav("Step Functions").getByRole("link", { name: "State machines" }));
    await user.click(screen.getAllByRole("button", { name: "Create state machine" })[0]);
    const name = screen.getByRole("textbox", { name: "State machine name" });
    await user.clear(name);
    await user.type(name, "order-fulfillment");
    await user.click(screen.getByRole("button", { name: "Create" }));
    expect(shown(/needs Task states/)).toBeInTheDocument();
    await user.click(screen.getByRole("radio", { name: /Order saga starter/ }));
    await user.click(screen.getByRole("button", { name: "Create" }));
    expect(shown("Successfully created state machine order-fulfillment.")).toBeInTheDocument();
    await startExecution(user, /Happy path/);
    expect(shown(/succeeded\./)).toBeInTheDocument();
    expect(screen.getByRole("table", { name: /Side-effect ledger/ })).toHaveTextContent("Charge payment");
    await answerQuestions(user, 1);
    expect(completedCount()).toBe(1);

    // 2. Idempotency table, conditional PutItem guard, and a duplicate start.
    await openService(user, "dynamodb", /DynamoDB/);
    await user.click(nav("DynamoDB").getByRole("link", { name: "Tables" }));
    await user.click(screen.getAllByRole("button", { name: "Create table" })[0]);
    await user.type(screen.getByRole("textbox", { name: "Table name" }), "OrderIdempotency");
    await user.type(screen.getByRole("textbox", { name: "Partition key" }), "orderId");
    await submitButton(user, "Create table");
    expect(shown("The OrderIdempotency table was created successfully.")).toBeInTheDocument();
    await openMachine(user);
    await user.click(screen.getAllByRole("button", { name: "Apply idempotency" })[0]);
    await choose(user, "Idempotency table", /OrderIdempotency/);
    await user.type(screen.getByRole("textbox", { name: "Condition expression" }), "attribute_exists(orderId)");
    await submitButton(user, "Apply idempotency");
    expect(shown(/only writes when the record is already there/)).toBeInTheDocument();
    const condition = screen.getByRole("textbox", { name: "Condition expression" });
    await user.clear(condition);
    await user.type(condition, "attribute_not_exists(orderId)");
    await submitButton(user, "Apply idempotency");
    expect(shown(/Idempotency applied to order-fulfillment/)).toBeInTheDocument();
    await startExecution(user, /Duplicate order/);
    expect(shown("Duplicate order: matches the expected result")).toBeInTheDocument();
    await answerQuestions(user, 1);
    expect(completedCount()).toBe(2);

    // 3. DLQ, retries, timeout and compensation.
    await createQueue(user, "order-failures");
    await openMachine(user);
    await user.click(screen.getAllByRole("button", { name: "Configure error handling" })[0]);
    await user.click(screen.getByRole("checkbox", { name: "States.Timeout" }));
    await user.click(screen.getByRole("radio", { name: /^FULL/ }));
    await user.type(screen.getByRole("textbox", { name: "TimeoutSeconds" }), "30");
    await choose(user, "ChargePayment fallback", "ReleaseInventory");
    await choose(user, "ShipOrder first compensation", "ReleaseInventory");
    await choose(user, "ShipOrder second compensation", "RefundPayment");
    await choose(user, "Dead-letter queue", "order-failures");
    await user.click(screen.getByRole("button", { name: "Save error handling" }));
    expect(shown(/Compensate in reverse order/)).toBeInTheDocument();
    await choose(user, "ShipOrder first compensation", "RefundPayment");
    await choose(user, "ShipOrder second compensation", "ReleaseInventory");
    await user.click(screen.getByRole("button", { name: "Save error handling" }));
    expect(shown(/Error handling saved for order-fulfillment/)).toBeInTheDocument();
    await answerQuestions(user, 1);
    expect(completedCount()).toBe(3);

    // 4. order-events queue, EventBridge rule, one success and one failure.
    await createQueue(user, "order-events");
    await openService(user, "eventbridge", /EventBridge/);
    await user.click(nav("Amazon EventBridge").getByRole("link", { name: "Rules" }));
    await user.click(screen.getAllByRole("button", { name: "Create rule" })[0]);
    await user.type(screen.getByRole("textbox", { name: "Name" }), "order-status");
    await choose(user, "AWS service", "Step Functions");
    await choose(user, "Event type", EVENT_TYPE);
    await user.click(screen.getByRole("checkbox", { name: "SUCCEEDED" }));
    await user.click(screen.getByRole("checkbox", { name: "FAILED" }));
    await choose(user, "Queue", "order-events");
    await submitButton(user, "Create rule");
    expect(shown(/Choose the order-fulfillment state machine ARN/)).toBeInTheDocument();
    await choose(user, "Specific state machine ARN(s)", "order-fulfillment");
    await submitButton(user, "Create rule");
    expect(shown("Rule order-status was created successfully.")).toBeInTheDocument();
    await openService(user, "step functions", /Step Functions/);
    await user.click(nav("Step Functions").getByRole("link", { name: "Executions" }));
    await startExecution(user, /Happy path/);
    expect(shown(/succeeded\./)).toBeInTheDocument();
    await user.click(nav("Step Functions").getByRole("link", { name: "Executions" }));
    await startExecution(user, /Payment declined/);
    expect(shown("Payment declined: matches the expected result")).toBeInTheDocument();
    await openService(user, "sqs", /Simple Queue Service/);
    await user.click(screen.getByRole("button", { name: "order-events" }));
    await user.click(screen.getByRole("button", { name: "Poll for messages" }));
    expect(screen.getByRole("table", { name: /Messages/ })).toHaveTextContent("SUCCEEDED");
    expect(screen.getByRole("table", { name: /Messages/ })).toHaveTextContent("FAILED");
    await answerQuestions(user, 1);
    expect(completedCount()).toBe(4);

    // 5. Prove the remaining scenarios from Executions.
    await openService(user, "step functions", /Step Functions/);
    for (const [scenario, label] of [
      [/Out of stock/, "Out of stock"],
      [/Shipping timeout/, "Shipping timeout"],
      [/Duplicate order/, "Duplicate order"],
    ] as const) {
      await user.click(nav("Step Functions").getByRole("link", { name: "Executions" }));
      await startExecution(user, scenario);
      expect(shown(`${label}: matches the expected result`)).toBeInTheDocument();
    }
    expect(screen.getByRole("table", { name: /Execution path/ })).toHaveTextContent("AlreadyProcessed");
    await user.click(nav("Step Functions").getByRole("link", { name: "Executions" }));
    expect(within(screen.getByRole("table", { name: /Scenario checklist/ })).getAllByText(/^Matched/)).toHaveLength(5);
    await answerQuestions(user, 1);
    expect(completedCount()).toBe(5);

    await finishLab(user);
    await waitFor(() => expect(savedProjects()).toHaveLength(1));
    const project = savedProjects()[0];
    expect(project.labId).toBe("saga-orchestration");
    expect(project.provider).toBe("aws");
    const resources = Object.fromEntries(project.resources.map((row) => [row.label, row.value]));
    expect(resources["State machine"]).toBe("order-fulfillment (Standard, ReserveInventory → ChargePayment → ShipOrder)");
    expect(resources["Idempotency"]).toBe("OrderIdempotency (orderId String), PutItem attribute_not_exists(orderId)");
    expect(resources["Retries and timeout"]).toMatch(/interval 1 s, max 3, backoff 2, FULL jitter; TimeoutSeconds 30/);
    expect(resources["Compensation"]).toMatch(/ShipOrder → RefundPayment → ReleaseInventory; DLQ order-failures \(1 message\)/);
    expect(resources["Order events"]).toMatch(/^order-status: aws.states FAILED\/SUCCEEDED → order-events/);
    expect(resources["Scenarios proven"]).toMatch(/^5 of 5/);
    expect(project.writeUp?.sections.map((section) => section.taskId)).toEqual([
      "create-workflow",
      "add-idempotency",
      "handle-failures",
      "publish-events",
      "run-scenarios",
    ]);
    expect(guide().getByText(/5 of 5 tasks complete/)).toBeInTheDocument();
  }, 180_000);
});
