import { describe, expect, it } from "vitest";
import {
  applyIdempotency,
  BLANK_TEMPLATE,
  buildSagaDefinition,
  chargesFor,
  configureErrorHandling,
  createInitialSagaState,
  createQueue,
  createRule,
  createStateMachine,
  createTable,
  DEFAULT_ERROR_HANDLING,
  defaultExecutionInput,
  DLQ_QUEUE,
  EVENT_DETAIL_TYPE,
  EVENT_SOURCE,
  EVENTS_QUEUE,
  findQueue,
  findTable,
  labMachine,
  lastExecution,
  LAB_CONDITION,
  nextOrderId,
  parseDefinition,
  sagaOrchestrationAwsResources,
  sagaOrchestrationAwsTasks,
  scenarioProgress,
  stateMachineArn,
  startExecution,
  STARTER_TEMPLATE,
  type CreateRuleInput,
  type ErrorHandlingInput,
  type SagaState,
  type Scenario,
  type SimResult,
} from "./saga-orchestration-aws-sim";

const NOW = "2025-03-01T12:00:00.000Z";

function must(result: SimResult): SagaState {
  if (!result.ok) throw new Error(result.error);
  return result.state;
}
function error(result: SimResult): string {
  if (result.ok) throw new Error("Expected the action to fail");
  return result.error;
}
const done = (state: SagaState, id: string) => sagaOrchestrationAwsTasks(state).find((task) => task.id === id)!.done;

const withMachine = () =>
  must(createStateMachine(createInitialSagaState(), { name: "order-fulfillment", type: "STANDARD", definition: STARTER_TEMPLATE }, NOW));

const run = (state: SagaState, scenario: Scenario, orderId = nextOrderId(state)) =>
  must(startExecution(state, { stateMachine: "order-fulfillment", name: "", input: defaultExecutionInput(orderId), scenario }, NOW));

const withIdempotency = (state: SagaState) =>
  must(
    applyIdempotency(
      must(createTable(state, { name: "OrderIdempotency", partitionKey: "orderId", keyType: "S" }, NOW)),
      "order-fulfillment",
      { table: "OrderIdempotency", keyAttribute: "orderId", condition: LAB_CONDITION },
      NOW,
    ),
  );

const LAB_ERRORS: ErrorHandlingInput = {
  retryErrors: ["Lambda.ServiceException", "Lambda.TooManyRequestsException", "States.Timeout"],
  intervalSeconds: "1",
  maxAttempts: "3",
  backoffRate: "2",
  jitter: "FULL",
  timeoutSeconds: "30",
  chargeCatch: ["ReleaseInventory"],
  shipCatch: ["RefundPayment", "ReleaseInventory"],
  dlq: DLQ_QUEUE,
};

const withErrors = (state: SagaState) =>
  must(
    configureErrorHandling(must(createQueue(state, { name: DLQ_QUEUE, type: "Standard" }, NOW)), "order-fulfillment", LAB_ERRORS, NOW),
  );

const ruleInput = (): CreateRuleInput => ({
  name: "order-status",
  description: "",
  source: EVENT_SOURCE,
  detailType: EVENT_DETAIL_TYPE,
  stateMachineArn: stateMachineArn("order-fulfillment"),
  statuses: ["SUCCEEDED", "FAILED"],
  targetQueue: EVENTS_QUEUE,
});

const withRule = (state: SagaState) =>
  must(createRule(must(createQueue(state, { name: EVENTS_QUEUE, type: "Standard" }, NOW)), ruleInput(), NOW));

const configured = () => withRule(withErrors(withIdempotency(withMachine())));

describe("saga orchestration simulator: state machine definition", () => {
  it("starts with the five Lambda functions and nothing else", () => {
    const state = createInitialSagaState();
    expect(state.functions.map((fn) => fn.name)).toEqual([
      "ReserveInventory",
      "ChargePayment",
      "ShipOrder",
      "ReleaseInventory",
      "RefundPayment",
    ]);
    expect(state.stateMachines).toHaveLength(0);
    expect(sagaOrchestrationAwsTasks(state).every((task) => !task.done)).toBe(true);
  });

  it("parses the starter template into the saga steps", () => {
    const parsed = parseDefinition(STARTER_TEMPLATE);
    expect(parsed).toMatchObject({ ok: true, steps: ["ReserveInventory", "ChargePayment", "ShipOrder"] });
  });

  it("teaches about broken definitions", () => {
    expect(parseDefinition("{ nope")).toMatchObject({ ok: false, error: expect.stringContaining("isn't valid JSON") });
    expect(parseDefinition(BLANK_TEMPLATE)).toMatchObject({ ok: false, error: expect.stringContaining("needs Task states") });
    const doc = JSON.parse(STARTER_TEMPLATE);
    doc.StartAt = "Reserve";
    expect(parseDefinition(JSON.stringify(doc))).toMatchObject({ ok: false, error: expect.stringContaining('StartAt points to "Reserve"') });
    const badNext = JSON.parse(STARTER_TEMPLATE);
    badNext.States.ChargePayment.Next = "Ship";
    expect(parseDefinition(JSON.stringify(badNext))).toMatchObject({ ok: false, error: expect.stringContaining("doesn't exist") });
    const both = JSON.parse(STARTER_TEMPLATE);
    both.States.ShipOrder.Next = "ReserveInventory";
    expect(parseDefinition(JSON.stringify(both))).toMatchObject({ ok: false, error: expect.stringContaining("both Next and End") });
    const order = JSON.parse(STARTER_TEMPLATE);
    order.StartAt = "ChargePayment";
    order.States.ChargePayment.Next = "ReserveInventory";
    order.States.ReserveInventory.Next = "ShipOrder";
    expect(parseDefinition(JSON.stringify(order))).toMatchObject({
      ok: false,
      error: expect.stringContaining("ChargePayment → ReserveInventory → ShipOrder"),
    });
    const unknown = JSON.parse(STARTER_TEMPLATE);
    unknown.States.ShipOrder.Parameters.FunctionName = "arn:aws:lambda:us-east-1:123456789012:function:Ship";
    expect(parseDefinition(JSON.stringify(unknown))).toMatchObject({ ok: false, error: expect.stringContaining("no Lambda function") });
  });

  it("creates a Standard order-fulfillment state machine only", () => {
    const state = createInitialSagaState();
    expect(error(createStateMachine(state, { name: "order-fulfillment", type: "EXPRESS", definition: STARTER_TEMPLATE }, NOW))).toMatch(
      /Choose Standard/,
    );
    expect(error(createStateMachine(state, { name: "MyStateMachine", type: "STANDARD", definition: STARTER_TEMPLATE }, NOW))).toMatch(
      /order-fulfillment/,
    );
    expect(error(createStateMachine(state, { name: "order-fulfillment", type: "STANDARD", definition: BLANK_TEMPLATE }, NOW))).toMatch(
      /needs Task states/,
    );
    const next = withMachine();
    expect(labMachine(next)?.steps).toEqual(["ReserveInventory", "ChargePayment", "ShipOrder"]);
    expect(error(createStateMachine(next, { name: "order-fulfillment", type: "STANDARD", definition: STARTER_TEMPLATE }, NOW))).toMatch(
      /already exists/,
    );
  });

  it("completes the first task after a successful execution with a ledger", () => {
    const state = withMachine();
    expect(done(state, "create-workflow")).toBe(false);
    const next = run(state, "happy");
    const execution = lastExecution(next);
    expect(execution.status).toBe("SUCCEEDED");
    expect(execution.path.map((step) => step.state)).toEqual(["ReserveInventory", "ChargePayment", "ShipOrder", "End"]);
    expect(execution.ledger.map((entry) => entry.action)).toEqual(["Reserve inventory", "Charge payment", "Ship order"]);
    expect(done(next, "create-workflow")).toBe(true);
  });

  it("rejects bad execution input", () => {
    const state = withMachine();
    const start = (input: string, name = "") =>
      startExecution(state, { stateMachine: "order-fulfillment", name, input, scenario: "happy" }, NOW);
    expect(error(start("{"))).toMatch(/isn't valid JSON/);
    expect(error(start("{}"))).toMatch(/needs an orderId/);
    const named = must(start(defaultExecutionInput("order-1"), "first-run"));
    expect(
      error(startExecution(named, { stateMachine: "order-fulfillment", name: "first-run", input: defaultExecutionInput("order-2"), scenario: "happy" }, NOW)),
    ).toMatch(/ExecutionAlreadyExists/);
  });
});

describe("saga orchestration simulator: idempotency", () => {
  it("teaches table and condition mistakes", () => {
    const state = withMachine();
    const apply = (s: SagaState, table: string, key: string, condition: string) =>
      applyIdempotency(s, "order-fulfillment", { table, keyAttribute: key, condition }, NOW);
    expect(error(apply(state, "OrderIdempotency", "orderId", LAB_CONDITION))).toMatch(/no DynamoDB table/);
    const numeric = must(createTable(state, { name: "OrderIdempotency", partitionKey: "orderId", keyType: "N" }, NOW));
    expect(error(apply(numeric, "OrderIdempotency", "orderId", LAB_CONDITION))).toMatch(/are strings/);
    const table = must(createTable(state, { name: "OrderIdempotency", partitionKey: "orderId", keyType: "S" }, NOW));
    expect(error(createTable(table, { name: "OrderIdempotency", partitionKey: "orderId", keyType: "S" }, NOW))).toMatch(/already exists/);
    expect(error(apply(table, "OrderIdempotency", "id", LAB_CONDITION))).toMatch(/partition key/);
    expect(error(apply(table, "OrderIdempotency", "orderId", ""))).toMatch(/overwrites the record/);
    expect(error(apply(table, "OrderIdempotency", "orderId", "attribute_exists(orderId)"))).toMatch(/attribute_not_exists/);
  });

  it("adds a conditional PutItem guard to the definition", () => {
    const state = withIdempotency(withMachine());
    const definition = JSON.parse(labMachine(state)!.definition);
    expect(definition.StartAt).toBe("RecordOrder");
    expect(definition.States.RecordOrder.Parameters.ConditionExpression).toBe("attribute_not_exists(orderId)");
    expect(definition.States.RecordOrder.Catch[0].Next).toBe("AlreadyProcessed");
  });

  it("charges twice without the guard and once with it", () => {
    const unguarded = run(withMachine(), "duplicate-order", "order-7");
    expect(chargesFor(unguarded, "order-7")).toBe(2);
    expect(lastExecution(unguarded).check?.matched).toBe(false);
    const guarded = run(withIdempotency(withMachine()), "duplicate-order", "order-7");
    expect(guarded.executions).toHaveLength(2);
    expect(chargesFor(guarded, "order-7")).toBe(1);
    expect(lastExecution(guarded).duplicateSkipped).toBe(true);
    expect(lastExecution(guarded).path.map((step) => step.state)).toEqual(["RecordOrder", "AlreadyProcessed"]);
    expect(findTable(guarded, "OrderIdempotency")?.items.map((item) => item.orderId)).toEqual(["order-7"]);
    expect(done(guarded, "add-idempotency")).toBe(true);
  });
});

describe("saga orchestration simulator: error handling", () => {
  it("teaches retry, timeout, catch and DLQ mistakes", () => {
    const state = must(createQueue(withMachine(), { name: DLQ_QUEUE, type: "Standard" }, NOW));
    const configure = (patch: Partial<ErrorHandlingInput>) =>
      error(configureErrorHandling(state, "order-fulfillment", { ...LAB_ERRORS, ...patch }, NOW));
    expect(configure({ retryErrors: ["States.ALL"] })).toMatch(/Don't retry States.ALL/);
    expect(configure({ retryErrors: [...LAB_ERRORS.retryErrors, "PaymentDeclined"] })).toMatch(/business answer/);
    expect(configure({ retryErrors: DEFAULT_ERROR_HANDLING.retryErrors })).toMatch(/States.Timeout/);
    expect(configure({ maxAttempts: "10" })).toMatch(/Use 3 retries/);
    expect(configure({ backoffRate: "0.5" })).toMatch(/at least 1.0/);
    expect(configure({ jitter: "NONE" })).toMatch(/FULL jitter/);
    expect(configure({ timeoutSeconds: "" })).toMatch(/Set TimeoutSeconds/);
    expect(configure({ chargeCatch: [] })).toMatch(/Add a Catch to ChargePayment/);
    expect(configure({ chargeCatch: ["RefundPayment"] })).toMatch(/nothing to refund/);
    expect(configure({ shipCatch: ["ReleaseInventory", "RefundPayment"] })).toMatch(/reverse order/);
    expect(configure({ shipCatch: ["RefundPayment"] })).toMatch(/undo both/);
    expect(configure({ dlq: "" })).toMatch(/Choose a dead-letter queue/);
    expect(configure({ dlq: "missing" })).toMatch(/no SQS queue/);
    expect(error(configureErrorHandling(withMachine(), "order-fulfillment", LAB_ERRORS, NOW))).toMatch(/no SQS queue/);
  });

  it("writes Retry, TimeoutSeconds and Catch into the definition", () => {
    const state = withErrors(withMachine());
    expect(done(state, "handle-failures")).toBe(true);
    const definition = JSON.parse(labMachine(state)!.definition);
    expect(definition.States.ShipOrder.TimeoutSeconds).toBe(30);
    expect(definition.States.ShipOrder.Retry[0]).toMatchObject({ IntervalSeconds: 1, MaxAttempts: 3, BackoffRate: 2, JitterStrategy: "FULL" });
    expect(definition.States.ChargePayment.Catch[0].Next).toBe("ReleaseInventory");
    expect(definition.States.ShipOrder.Catch[0].Next).toBe("RefundPayment");
    expect(definition.States.RefundPayment.Next).toBe("ReleaseInventoryAfterRefund");
    expect(JSON.parse(buildSagaDefinition({ idempotency: null, errorHandling: null })).StartAt).toBe("ReserveInventory");
  });

  it("compensates a declined payment and a shipping timeout", () => {
    const state = withErrors(withMachine());
    const declined = run(state, "payment-declined");
    expect(lastExecution(declined).ledger.map((entry) => entry.action)).toEqual(["Reserve inventory", "Release inventory"]);
    const timeout = run(state, "shipping-timeout");
    const execution = lastExecution(timeout);
    expect(execution.path.filter((step) => step.status === "Retrying")).toHaveLength(3);
    expect(execution.ledger.map((entry) => entry.action)).toEqual([
      "Reserve inventory",
      "Charge payment",
      "Refund payment",
      "Release inventory",
      "Send to DLQ",
    ]);
    expect(findQueue(timeout, DLQ_QUEUE)?.messages).toHaveLength(1);
    expect(execution.check?.matched).toBe(true);
  });

  it("leaves stock reserved without compensation", () => {
    const declined = run(withMachine(), "payment-declined");
    expect(lastExecution(declined).check?.matched).toBe(false);
    const timeout = run(withMachine(), "shipping-timeout");
    expect(lastExecution(timeout).error).toBe("Lambda.Unknown");
    expect(lastExecution(timeout).check?.matched).toBe(false);
  });
});

describe("saga orchestration simulator: events", () => {
  it("teaches rule mistakes", () => {
    const state = must(createQueue(must(createQueue(withMachine(), { name: EVENTS_QUEUE, type: "Standard" }, NOW)), { name: DLQ_QUEUE, type: "Standard" }, NOW));
    const create = (patch: Partial<CreateRuleInput>) => error(createRule(state, { ...ruleInput(), ...patch }, NOW));
    expect(create({ source: "aws.lambda" })).toMatch(/aws.states/);
    expect(create({ detailType: "AWS API Call via CloudTrail" })).toMatch(/Execution Status Change/);
    expect(create({ statuses: ["SUCCEEDED"] })).toMatch(/both SUCCEEDED and FAILED/);
    expect(create({ statuses: ["SUCCEEDED", "FAILED", "RUNNING"] })).toMatch(/Leave RUNNING out/);
    expect(create({ statuses: ["SUCCEEDED", "FAILED", "ABORTED"] })).toMatch(/only SUCCEEDED and FAILED/);
    expect(create({ stateMachineArn: "" })).toMatch(/every state machine/);
    expect(create({ targetQueue: DLQ_QUEUE })).toMatch(/dead-letter queue/);
    expect(create({ targetQueue: "" })).toMatch(/Choose a target queue/);
    expect(error(createQueue(state, { name: "orders.fifo", type: "FIFO" }, NOW))).toMatch(/Standard queue/);
    expect(error(createQueue(state, { name: "orders", type: "FIFO" }, NOW))).toMatch(/\.fifo/);
  });

  it("delivers a SUCCEEDED and a FAILED event to order-events", () => {
    const state = withRule(withMachine());
    expect(done(state, "publish-events")).toBe(false);
    const next = run(run(state, "happy"), "payment-declined");
    const messages = findQueue(next, EVENTS_QUEUE)!.messages;
    expect(messages).toHaveLength(2);
    expect(JSON.parse(messages[0].body)).toMatchObject({ source: "aws.states", "detail-type": EVENT_DETAIL_TYPE, detail: { status: "SUCCEEDED" } });
    expect(JSON.parse(messages[1].body).detail.status).toBe("FAILED");
    expect(done(next, "publish-events")).toBe(true);
  });
});

describe("saga orchestration simulator: scenarios", () => {
  it("only counts scenarios once the saga is fully configured", () => {
    const early = run(withMachine(), "happy");
    expect(lastExecution(early).check?.matched).toBe(true);
    expect(scenarioProgress(early).happy).toBeNull();
  });

  it("proves all five scenarios and completes every task", () => {
    let state = configured();
    for (const scenario of ["happy", "out-of-stock", "payment-declined", "shipping-timeout", "duplicate-order"] as Scenario[]) {
      state = run(state, scenario);
      expect(lastExecution(state).check?.matched, scenario).toBe(true);
    }
    const outOfStock = state.executions.find((execution) => execution.scenario === "out-of-stock")!;
    expect(chargesFor(state, outOfStock.orderId)).toBe(0);
    expect(sagaOrchestrationAwsTasks(state).map((task) => task.done)).toEqual([true, true, true, true, true]);
    const resources = sagaOrchestrationAwsResources(state);
    expect(resources.length).toBeGreaterThanOrEqual(5);
    expect(resources.length).toBeLessThanOrEqual(7);
    expect(Object.fromEntries(resources.map((row) => [row.label, row.value]))).toMatchObject({
      "State machine": "order-fulfillment (Standard, ReserveInventory → ChargePayment → ShipOrder)",
      "Scenarios proven": expect.stringMatching(/^5 of 5/),
    });
  });
});
